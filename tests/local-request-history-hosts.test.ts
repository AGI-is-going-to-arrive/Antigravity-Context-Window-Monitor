import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createSidecarRuntimeProvider, type SidecarRuntimeDeps } from '../src/app/sidecar-runtime';
import { actionSubject, inPanelScope, projectionWindowId } from '../src/app/sidecar-types';
import type { RequestHistory } from '../src/core/request-history';
import { DurableState } from '../src/durable-state';
import { GMTracker } from '../src/gm/tracker';
import { getIdePanelHostBridge, registerIdePanelHostBridge } from '../src/ide-panel-types';
import { showMonitorPanel, updateMonitorPanel } from '../src/webview-panel';
import { decodeRequestRows } from '../src/webview-requests-tab';
import * as tracker from '../src/tracker';
import * as rpc from '../src/rpc-client';
import { createTempDirTracker, makeGMCall, makeUserStatusInfo } from './helpers/factories';

const tmp = createTempDirTracker();
const subject = inPanelScope({ verifiedPrincipalId: 'fixture', sessionId: 'bound', boundWindowId: 'pane' }, 'sdk');
const sdk = { subject, authScope: 'sdk' };
const windowId = projectionWindowId(subject);
const history = (tokens: number): RequestHistory => [{
    cascadeId: 'private-cascade', trajectoryId: 'private-trajectory',
    calls: [makeGMCall({ executionId: 'private-execution', inputTokens: tokens, hasError: false, accountEmail: 'private@fixture.invalid' })],
}];
const empty = { currentUsage: null, allTrajectoryUsages: [], allTrajectories: [], modelConfigs: [], userInfo: null };

function rows(html: unknown) {
    const island = /<template id="acmRequestsRowsJson"[^>]*>([\s\S]*?)<\/template>/.exec(String(html));
    if (!island) { throw new Error('No request island'); }
    return decodeRequestRows(JSON.parse(island[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')));
}

function runtime(deps: Partial<SidecarRuntimeDeps> = {}, dir = tmp.make()) {
    return createSidecarRuntimeProvider({
        statePath: join(dir, 'state-v1.json'), autoStart: false, disableCliScan: true,
        enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: {
            homedir: () => dir, discoverLS: async () => null,
            fetchFullUserStatus: async () => ({ configs: [], userInfo: makeUserStatusInfo() }),
            fetchOrchestratorSettings: async () => null, fetchUserQuotaSummary: async () => null,
            fetchAvailableModels: async () => null, processActivity: async () => false,
            ...deps,
        },
    });
}

afterEach(() => { vi.restoreAllMocks(); tmp.cleanup(); });

describe('host-only request history', () => {
    it('renders one verified call from duplicate legacy buckets without writing during the read', async () => {
        const dir = tmp.make(), file = join(dir, 'state-v1.json');
        const conv = { ...history(271)[0], title: 'private-title', totalSteps: 4, coveredSteps: 1,
            coverageRate: 0.25, checkpointSummaries: [] };
        const bucket = { monitorSnapshotState: { version: 1, snapshots: {}, gmConversations: { [conv.cascadeId]: conv } } };
        writeFileSync(file, JSON.stringify({ version: 1, global: {}, workspaces: { '/one': bucket, '/two': bucket } }));
        const seed = new DurableState(file);
        try {
            void seed.globalBucket().update('languagePreference', 'zh');
            expect((await seed.flush()).committed).toBe(true);
            expect(seed.getRequestHistory()).toHaveLength(1);
        } finally { seed.dispose(); }
        const provider = runtime({}, dir);
        try {
            const before = readFileSync(file);
            expect(provider.getDurableState().getRequestHistory()).toHaveLength(1);
            const snapshot = await provider.getSnapshot(sdk);
            expect(rows(snapshot.tabs?.requests)).toMatchObject([{ source: 'history', uncachedInput: 271 }]);
            expect(JSON.stringify(snapshot)).not.toMatch(/private-(cascade|trajectory|title|execution)|private@fixture/);
            expect(provider.getState().allTrajectories).toEqual([]);
            expect(readFileSync(file)).toEqual(before);
        } finally { await provider.dispose(); }
    });

    it('reads after IDE sync, repaints while strict, and forgets cleared history without live usage', async () => {
        const bridge = getIdePanelHostBridge();
        let calls: RequestHistory = [];
        const read = vi.fn(() => calls);
        registerIdePanelHostBridge({ ...bridge, getRequestHistory: read,
            syncDurableStateFromDisk: vi.fn(() => false).mockImplementationOnce(() => { calls = history(411); return true; }) });
        let send!: (msg: object) => Promise<void>;
        let close!: () => void;
        const postMessage = vi.fn().mockResolvedValue(true);
        const panel = {
            visible: true, webview: { html: '', postMessage, onDidReceiveMessage: (cb: typeof send) => { send = cb; } },
            onDidChangeViewState: vi.fn(), onDidDispose: (cb: typeof close) => { close = cb; },
        };
        vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue(panel as unknown as vscode.WebviewPanel);
        const latest = () => postMessage.mock.calls.map(([msg]) => msg).filter(m => m.command === 'updateTabs').at(-1);
        try {
            updateMonitorPanel(empty);
            expect(read).not.toHaveBeenCalled();
            showMonitorPanel(empty);
            expect(rows(panel.webview.html)).toMatchObject([{ source: 'history', uncachedInput: 411, tariff: null }]);
            await send({ command: 'setPrivacyMask', masked: true, displayPolicy: 'strict' });
            calls = history(412);
            updateMonitorPanel(empty);
            expect(latest().displayPolicy).toBe('strict');
            expect(rows(latest().tabs.requests)).toMatchObject([{ source: 'history', uncachedInput: 412 }]);
            expect(JSON.stringify(latest())).not.toMatch(/private-(cascade|execution|trajectory)|private@fixture|requestHistory/);
            calls = [];
            updateMonitorPanel(empty);
            expect(rows(latest().tabs.requests)).toEqual([]);
        } finally { close?.(); registerIdePanelHostBridge(bridge); }
    });

    it('refreshes SDK history on replacement and clear without polling, retaining strict and no live subject', async () => {
        const read = vi.spyOn(DurableState.prototype, 'getRequestHistory').mockReturnValue(history(107));
        const provider = runtime();
        try {
            const first = await provider.getSnapshot(sdk);
            expect(rows(first.tabs?.requests)).toMatchObject([{ source: 'history', uncachedInput: 107, tariff: null }]);
            expect(first.activeConversationId).toBeNull();
            expect(first.conversations).toEqual([]);
            expect(JSON.stringify(first)).not.toMatch(/private-(cascade|execution|trajectory)|private@fixture|requestHistory/);
            await provider.handleAction({ command: 'setPrivacyMask', masked: true, displayPolicy: 'strict',
                windowId, [actionSubject]: sdk });
            const strict = await provider.getSnapshot(sdk);
            expect(strict.displayPolicy).toBe('strict');
            expect(rows(strict.tabs?.requests)).toHaveLength(1);
            read.mockReturnValue(history(108));
            const next = await provider.getSnapshot(sdk);
            expect(rows(next.tabs?.requests)).toMatchObject([{ source: 'history', uncachedInput: 108 }]);
            expect(next.meta?.dataRevision).toBe(strict.meta?.dataRevision);
            read.mockReturnValue([]);
            expect(rows((await provider.getSnapshot(sdk)).tabs?.requests)).toEqual([]);
            expect(provider.getState().pollCount).toBe(0);
        } finally { await provider.dispose(); }
    });

    it('denies the getter itself for bootstrap, standalone, CDP, forced masking, and unbound views', async () => {
        const read = vi.spyOn(DurableState.prototype, 'getRequestHistory').mockReturnValue(history(109));
        const provider = runtime();
        const page = { ...sdk, viewMode: 'aux' as const, windowId, pathname: '/', version: '2.0.0', isSidecarEnv: true };
        try {
            expect(rows(await provider.renderHtml(page))).toHaveLength(1);
            read.mockClear();
            expect(rows(await provider.renderHtml({ ...page, windowId: 'wrong' }))).toEqual([]);
            expect(rows(await provider.renderHtml({ ...page, subject: undefined }))).toEqual([]);
            for (const query of [
                { ...sdk, viewMode: 'standalone' as const }, { ...sdk, authScope: 'cdp' },
                { ...sdk, authScope: 'standalone' }, { ...sdk, privacyMasked: true },
                { ...sdk, subject: inPanelScope(subject, 'standalone') },
                ...['sdk-boot-', 'sdk-default-', 'sdk-win-'].map(sessionId => ({ ...sdk, subject: { ...subject, sessionId: sessionId + 'fixture' } })),
            ]) {
                expect(rows((await provider.getSnapshot(query)).tabs?.requests)).toEqual([]);
            }
            await provider.getSnapshot({ ...sdk, includeTabs: false });
            expect(read).not.toHaveBeenCalled();
        } finally { await provider.dispose(); }
    });
});

describe('App live GM inventory', () => {
    it.each([false, true])('hydrates real calls from 49 listed sessions without workspace (pending focus: %s)', async pending => {
        vi.spyOn(rpc, 'rpcCall').mockResolvedValue({});
        const full = vi.spyOn(GMTracker.prototype, 'getUiFullSummary');
        const fetch = vi.spyOn(GMTracker.prototype, 'fetchAll');
        const call = (step: number, inputTokens: number) => ({
            executionId: 'live-exec-' + step, stepIndices: [step], chatModel: {
                model: 'gemini-4-carbon', usage: { inputTokens, outputTokens: 12 },
                chatStartMetadata: { createdAt: new Date().toISOString() },
            },
        });
        const baseline = call(1, 210);
        const gm = vi.spyOn(tracker, 'fetchTrajectoryGeneratorMetadataResult')
            .mockResolvedValueOnce({ ok: true, metadata: [baseline] })
            .mockResolvedValue({ ok: true, metadata: [baseline, call(2, 314)] });
        const trajectories: tracker.TrajectorySummary[] = Array.from({ length: 49 }, (_, i) => ({
            cascadeId: 'live-' + i, trajectoryId: 'rev-' + i, summary: 'Example', stepCount: i ? 0 : 2,
            status: i ? 'CASCADE_RUN_STATUS_IDLE' : 'CASCADE_RUN_STATUS_RUNNING', lastModifiedTime: '', createdTime: '',
            requestedModel: '', generatorModel: '', workspaceUris: [], repositoryName: '', gitOriginUrl: '', gitRootUri: '',
            branchName: '', lastUserInputTime: '', lastUserInputStepIndex: 0,
        }));
        const provider = runtime({
            discoverLS: async () => ({ pid: 1, port: 1, csrfToken: 'fixture', useTls: false }),
            getAllTrajectories: async () => trajectories,
            getContextUsage: async () => { throw new Error('steps unavailable'); },
        });
        try {
            if (pending) {
                const focus = await provider.handleAction({ command: 'syncHostFocus', conversationId: 'not-yet-listed',
                    focusRevision: 1, windowId, [actionSubject]: sdk });
                expect(focus.result).toMatchObject({ accepted: true });
            }
            await provider.pollNow(true);
            expect(provider.getState().allTrajectories).toHaveLength(49);
            const first = await provider.getSnapshot(sdk);
            expect(Boolean(first.meta?.hostPending)).toBe(pending);
            expect(gm).toHaveBeenCalledOnce();
            expect(fetch).toHaveBeenCalledOnce();
            // Cold hydration establishes the accounting baseline. It is not a live call.
            expect(full.mock.results.at(-1)?.value?.conversations).toMatchObject([{ hydrated: true, lifetimeCalls: 1, calls: [] }]);
            expect(rows(first.tabs?.requests)).toEqual([]);
            trajectories[0].stepCount++;
            await provider.pollNow(true);
            const snap = await provider.getSnapshot(sdk);
            expect(gm).toHaveBeenCalledTimes(2);
            expect(rows(snap.tabs?.requests)).toMatchObject([{ source: 'app', uncachedInput: 314 }]);
            expect(provider.getState().currentUsage).toBeNull();
            if (pending) { expect(snap.activeConversationId).toBe('not-yet-listed'); }
        } finally { await provider.dispose(); }
    });
});

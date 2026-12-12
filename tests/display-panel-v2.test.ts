import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createSidecarHandler } from '../src/app/sidecar-server';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import type { SidecarSnapshotPayload } from '../src/app/sidecar-types';
import { getCurrentIdePanelHostNonce, refreshMonitorPanelLanguage, showMonitorPanel } from '../src/webview-panel';
import type { ContextUsage, TrajectorySummary } from '../src/tracker';
import { createTempDirTracker, makeUserStatusInfo } from './helpers/factories';

const tmp = createTempDirTracker();
afterEach(() => { vi.restoreAllMocks(); tmp.cleanup(); });
const trajectory: TrajectorySummary = {
    cascadeId: 'session-a', trajectoryId: 'revision-a', summary: 'Release checklist',
    stepCount: 2, status: 'CASCADE_RUN_STATUS_IDLE', lastModifiedTime: '2026-11-20T15:30:00Z',
    createdTime: '2026-11-20T15:20:00Z', requestedModel: 'gemini-4-carbon', generatorModel: 'gemini-4-carbon',
    workspaceUris: ['file:///data/team/Example'], repositoryName: 'org/Example', gitOriginUrl: '',
    gitRootUri: 'file:///data/team/Example', branchName: 'main', lastUserInputTime: '', lastUserInputStepIndex: 1,
};
const usage: ContextUsage = {
    ...trajectory, title: trajectory.summary, model: trajectory.requestedModel, modelDisplayName: 'Gemini',
    contextUsed: 50, totalOutputTokens: 10, totalToolCallOutputTokens: 0, contextLimit: 100, usagePercent: 50,
    isEstimated: false, lastModelUsage: null, estimatedDeltaSinceCheckpoint: 0, imageGenStepCount: 0,
    compressionDetected: false, checkpointCompressionDrop: 0, hasGaps: false, checkpointModel: '',
};
const userInfo = makeUserStatusInfo({ email: 'account@private.test', name: 'Owner' });
type Action = Record<string, unknown>;
type Handler = ReturnType<typeof createSidecarHandler>;

// Run the actual inline bridge and server in memory. No sockets, real SDK or host clipboard.
async function openSdk(handler: Handler, storage: Map<string, string>, view: 'aux' | 'sidebar' = 'aux') {
    const path = view === 'aux' ? '/' : '/full';
    const page = await handler.renderPage(view, path, undefined, 'sdk');
    const bridgeJs = page.body.match(/<script data-acm-host-bridge="true">([\s\S]*?)<\/script>/)?.[1];
    if (!bridgeJs) { throw new Error('Missing SDK bridge'); }
    const events: string[] = [];
    const snapshots: SidecarSnapshotPayload[] = [];
    const clipboard: string[] = [];
    const reload = vi.fn();
    const sidecar = {
        conversationId: trajectory.cascadeId,
        fetch: async (url: string, opts: { body?: string }) => {
            const fields = opts.body ? JSON.parse(opts.body) : Object.fromEntries(new URL(url, 'https://fixture.invalid').searchParams);
            events.push(fields.command ?? 'GET');
            const binding = handler.resolveSdkRequestSubject(fields);
            if (!binding.ok) { throw new Error('Missing SDK session'); }
            const ctx = { transport: 'sdk', authScope: 'sdk', subject: binding.subject } as const;
            const reply = opts.body ? await handler.handleActionPayload(fields, ctx)
                : await handler.handleSnapshotQuery(fields, undefined, ctx);
            return { ok: reply.status === 200, status: reply.status, json: async () => reply.body };
        },
    };
    const window = {
        sidecar, location: { pathname: path, search: '', reload }, addEventListener: vi.fn(), dispatchEvent: vi.fn(),
        sessionStorage: {
            getItem: (k: string) => storage.get(k) ?? null,
            setItem: (k: string, value: string) => storage.set(k, value),
            removeItem: (k: string) => storage.delete(k),
        },
    };
    const element = { getAttribute: () => null, setAttribute: vi.fn(), removeAttribute: vi.fn(),
        style: { setProperty: vi.fn(), getPropertyValue: () => '', removeProperty: vi.fn() } };
    const document = {
        hidden: false, body: element, documentElement: element, addEventListener: vi.fn(),
        getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    };
    const bridge = runInNewContext(bridgeJs + '\nwindow.__ACM_BRIDGE__', {
        window, document, URL, URLSearchParams, setTimeout, clearTimeout,
        navigator: { clipboard: { writeText: async (text: string) => { clipboard.push(text); } } },
    }) as {
        windowId: string;
        sendAction(action: Action): Promise<{ ok: boolean }>;
        pollNow(): Promise<unknown>;
        onSnapshot(cb: (snapshot: SidecarSnapshotPayload) => void): void;
    };
    bridge.onSnapshot(snapshot => snapshots.push(snapshot));
    await bridge.sendAction({ command: 'panelReady' });
    await bridge.pollNow();
    return { bridge, snapshots, events, clipboard, reload };
}

describe('v2 panel privacy lifetime', () => {
    it('reasserts strict before SDK focus and polling after language reload, isolated by window and pane', async () => {
        const dir = tmp.make();
        const provider = createSidecarRuntimeProvider({
            statePath: join(dir, 'state-v1.json'), autoStart: false, disableCliScan: true, enableAutoUpdateCheck: false,
            deps: {
                homedir: () => dir, discoverLS: async () => ({ pid: 1, port: 1, csrfToken: 'fixture', useTls: false }),
                fetchFullUserStatus: async () => ({ configs: [], userInfo }), getAllTrajectories: async () => [trajectory],
                getContextUsage: async () => usage, refreshWorkflowImageUsage: async () => usage,
                fetchTrajectoryGeneratorMetadata: async () => [], fetchTrajectorySteps: async () => ({ steps: [], hasGaps: false }),
                fetchOrchestratorSettings: async () => null, fetchUserQuotaSummary: async () => null,
                fetchAvailableModels: async () => null, processActivity: async () => false, fetchGM: async () => null,
            },
        });
        try {
            await provider.pollNow(true);
            const handler = createSidecarHandler(provider, { isSidecarEnv: true, hostBridgeOptions: { autoPoll: false } });
            const tab = new Map<string, string>();
            const first = await openSdk(handler, tab);
            expect(first.snapshots.at(-1)).toMatchObject({ displayPolicy: 'local', privacyMasked: true });
            expect(JSON.stringify(first.snapshots)).toContain(trajectory.summary);
            expect(JSON.stringify(first.snapshots).match(/.{0,45}(?:account@private|\/data\/team).{0,45}/g)).toBeNull();
            await first.bridge.sendAction({ command: 'setPrivacyMask', masked: true, displayPolicy: 'strict' });
            await first.bridge.sendAction({ command: 'switchLanguage', lang: 'zh' });
            expect(first.reload).toHaveBeenCalledOnce();
            const again = await openSdk(handler, tab);
            expect(again.bridge.windowId).not.toBe(first.bridge.windowId);
            expect(again.events.slice(0, 2)).toEqual(['exchangeLaunchNonce', 'setPrivacyMask']);
            expect(again.snapshots.length).toBeGreaterThan(0);
            expect(again.snapshots.every(s => s.displayPolicy === 'strict' && s.privacyMasked)).toBe(true);
            expect(JSON.stringify(again.snapshots)).not.toContain(trajectory.summary);
            await again.bridge.sendAction({ command: 'copyContextReport' });
            expect(again.clipboard[0]).toContain('报告');
            expect(again.clipboard[0]).not.toContain(trajectory.summary);
            expect((await openSdk(handler, tab, 'sidebar')).snapshots.at(-1)?.displayPolicy).toBe('local');
            expect((await openSdk(handler, new Map())).snapshots.at(-1)?.displayPolicy).toBe('local');
            await again.bridge.sendAction({ command: 'setPrivacyMask', masked: true, displayPolicy: 'local' });
            expect((await openSdk(handler, tab)).snapshots.at(-1)).toMatchObject({ displayPolicy: 'local', privacyMasked: true });
        } finally { await provider.dispose(); }
    });

    it('keeps IDE strict on language repaint and reopen, rotates the nonce and never persists account unlock', async () => {
        const write = vi.spyOn(vscode.env.clipboard, 'writeText').mockResolvedValue(undefined);
        let send!: (msg: Action) => Promise<void>;
        let dispose!: () => void;
        const panel = {
            webview: { html: '', postMessage: vi.fn().mockResolvedValue(true), onDidReceiveMessage: (cb: typeof send) => { send = cb; } },
            onDidChangeViewState: vi.fn(), onDidDispose: (cb: () => void) => { dispose = cb; },
        };
        vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue(panel as unknown as vscode.WebviewPanel);
        const open = () => showMonitorPanel({
            currentUsage: usage, allTrajectoryUsages: [usage], allTrajectories: [trajectory], workspaceUri: trajectory.workspaceUris[0],
            activeConversationId: trajectory.cascadeId, modelConfigs: [], userInfo,
        });
        try {
            open();
            const nonce = getCurrentIdePanelHostNonce();
            expect(panel.webview.html).toContain(trajectory.summary);
            expect(panel.webview.html).toContain('"here":true,"repo":true');
            await send({ command: 'setPrivacyMask', masked: true, displayPolicy: 'strict' });
            await send({ command: 'copyContextReport' });
            expect(write).toHaveBeenCalledOnce();
            expect(write.mock.calls[0][0]).not.toContain(trajectory.summary);
            refreshMonitorPanelLanguage();
            expect(panel.webview.html).not.toContain(trajectory.summary);
            dispose();
            open();
            expect(getCurrentIdePanelHostNonce()).not.toBe(nonce);
            expect(panel.webview.html).toContain('data-display-policy="strict"');
            expect(panel.webview.html).not.toContain(trajectory.summary);
            await send({ command: 'setPrivacyMask', masked: false });
            await send({ command: 'copyContextReport' });
            expect(write.mock.calls.at(-1)?.[0]).toContain(trajectory.summary);
            dispose();
            open();
            expect(panel.webview.html).toContain('data-privacy-masked="true"');
            expect(panel.webview.html).not.toContain(userInfo.email);
        } finally { dispose?.(); }
    });
});

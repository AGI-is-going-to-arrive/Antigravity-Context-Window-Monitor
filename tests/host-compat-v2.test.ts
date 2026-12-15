import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { createFallbackSidecarProvider, createSidecarHandler, MAX_SDK_SESSIONS } from '../src/app/sidecar-server';
import { projectionWindowId } from '../src/app/sidecar-types';
import * as backend from '../src/backend-connection';
import { backendPollBreaker, hasPollBackend, PollRpcFailure } from '../src/core/poll-coordinator';
import { selectMatchingProcessLine, type LSInfo } from '../src/discovery';
import { activate, deactivate, getLegacyMigrationPromise } from '../src/extension';
import * as legacy from '../src/legacy-migration';
import * as rpc from '../src/rpc-client';
import * as tracker from '../src/tracker';
import { createTempDirTracker, InMemoryStateBucket } from './helpers/factories';

it('keeps legacy SDK snapshots read-only until a panel exchanges its launch nonce', async () => {
    const provider = { ...createFallbackSidecarProvider(), releasePanel: vi.fn() };
    const actions = vi.spyOn(provider, 'handleAction');
    const handler = createSidecarHandler(provider, { isSidecarEnv: true });
    const { nonce, windowHint } = handler.mintLaunchNonce({ scope: 'sdk' });
    const ctx = (payload: Record<string, string>) => {
        const session = handler.resolveSdkRequestSubject(payload);
        if (!session.ok) { throw new Error(session.error); }
        return { authScope: 'sdk', transport: 'sdk', subject: session.subject } as const;
    };
    const action = { command: 'togglePause' };
    for (const scope of [ctx({}), ctx({ windowId: windowHint })]) {
        expect((await handler.handleSnapshotQuery({}, undefined, scope)).status).toBe(200);
        expect(provider.releasePanel).toHaveBeenCalledWith(projectionWindowId(scope.subject));
        expect((await handler.handleActionPayload(action, scope)).status).toBe(403);
    }
    expect(actions).not.toHaveBeenCalled();
    const paired = await handler.handleActionPayload({ command: 'exchangeLaunchNonce', launchNonce: nonce });
    const { sessionToken } = paired.body.result as { sessionToken: string };
    const scope = ctx({ sdkSessionToken: sessionToken, windowId: windowHint });
    expect((await handler.handleActionPayload(action, scope)).status).toBe(200);
    expect(actions).toHaveBeenCalledOnce();
});

describe('simultaneous App, IDE and CLI discovery', () => {
    it.each([
        ['macOS', '/Applications/Antigravity.app/Contents/Resources/bin/language_server'],
        ['Ubuntu', '/opt/Antigravity/resources/bin/language_server'],
        ['Windows', 'C:\\Program Files\\Antigravity\\resources\\bin\\language_server.exe'],
    ])('uses the correct standalone hub regardless of process order on %s', (platform, exe) => {
        const row = (pid: number, dataDir: string) => {
            const args = `--standalone --subclient_type=hub --app_data_dir=${dataDir}`;
            return platform === 'Windows' ? `"${pid}","""${exe}"" ${args}"` : `${pid} ${exe} ${args}`;
        };
        const app = row(123, 'antigravity');
        const ide = row(124, 'antigravity-ide');
        const cli = platform === 'Windows'
            ? '"125","agy.exe --hub --app_data_dir=antigravity --subclient_type=cli"'
            : '125 agy --hub --app_data_dir=antigravity --subclient_type=cli';
        expect(selectMatchingProcessLine([ide, app], undefined, 'app')).toBe(app);
        expect(selectMatchingProcessLine([cli, app, ide], undefined, 'ide')).toBe(ide);
    });
});

describe('host polling lifecycle', () => {
    const dirs = createTempDirTracker('acm-host-');
    let home: string;
    let statePath: string;

    beforeEach(() => {
        home = dirs.make();
        statePath = join(home, 'state-v1.json');
        vi.stubEnv('HOME', home);
        vi.stubEnv('USERPROFILE', home);
        vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', statePath);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        dirs.cleanup();
    });

    it('reuses the committed settings snapshot on the next SDK poll, scoped to its panel', async () => {
        vi.useRealTimers();
        const render = vi.fn(({ settings }: { settings: { displayCurrency?: string } }) => ({
            overview: settings.displayCurrency ?? 'USD',
        }));
        const provider = createSidecarRuntimeProvider({
            statePath, disableCliScan: true, autoStart: false, deps: { homedir: () => home }, renderTabs: render,
        });
        const handler = createSidecarHandler(provider, { isSidecarEnv: true });
        const panel = async () => {
            const { nonce } = handler.mintLaunchNonce();
            const reply = await handler.handleActionPayload({ command: 'exchangeLaunchNonce', launchNonce: nonce });
            const { sessionToken } = reply.body.result as { sessionToken: string };
            const binding = handler.resolveSdkRequestSubject({ sdkSessionToken: sessionToken });
            if (!binding.ok) { throw new Error(binding.error); }
            return { subject: binding.subject };
        };
        try {
            const a = await panel(), b = await panel();
            for (const ctx of [a, b]) { await handler.handleSnapshotQuery({}, undefined, ctx); }
            const patch = { displayCurrency: 'CAD', showPanelHoverTooltips: false, pollingInterval: 10 };
            const saved = await handler.handleActionPayload({ command: 'updateSettings', settings: patch }, a);
            expect(saved.body.snapshot).toMatchObject({ tabs: { overview: 'CAD' }, data: { settings: patch } });
            const afterSave = render.mock.calls.length;
            const same = await handler.handleSnapshotQuery({}, saved.body.hash, a);
            expect(same.body?.unchanged).toBe(true);
            expect(render).toHaveBeenCalledTimes(afterSave);
            const other = await handler.handleSnapshotQuery({}, saved.body.hash, b);
            expect(other.body).toMatchObject({ unchanged: false, snapshot: { tabs: { overview: 'CAD' } } });
            const beforeLocal = render.mock.calls.length;
            const local = await handler.handleActionPayload({ command: 'calendarSelectDate', detailRendered: true, date: '2026-11-22' }, a);
            expect(local.status).toBe(200);
            expect(local.body.snapshot).toBeUndefined();
            expect(render).toHaveBeenCalledTimes(beforeLocal);
        } finally {
            await provider.dispose();
        }
    });

    it('retains a polling SDK panel and releases the least recently used window after many reloads', async () => {
        const provider = createSidecarRuntimeProvider({
            statePath, disableCliScan: true, autoStart: false, deps: { homedir: () => home },
        });
        const handler = createSidecarHandler(provider, { isSidecarEnv: true });
        const open = async () => {
            const { nonce } = handler.mintLaunchNonce();
            const response = await handler.handleActionPayload({ command: 'exchangeLaunchNonce', launchNonce: nonce });
            const { sessionToken } = response.body.result as { sessionToken: string };
            return { sdkSessionToken: sessionToken };
        };
        try {
            const live = await open();
            const stale = await open();
            const ctx = handler.resolveSdkRequestSubject(stale);
            if (!ctx.ok) { throw new Error(ctx.error); }
            const projected = projectionWindowId(ctx.subject);
            await handler.handleActionPayload({
                command: 'syncHostFocus', viewMode: 'aux', focusRevision: 1,
                conversationId: 'stale-panel', isFocusedPane: false,
            }, { subject: ctx.subject });
            expect(provider.getWindowSelectionState(projected).observedHostFocus?.cascadeId).toBe('stale-panel');
            for (let i = 2; i < MAX_SDK_SESSIONS; i++) { await open(); }
            expect(handler.resolveSdkRequestSubject(live).ok).toBe(true);
            await open();
            expect(handler.resolveSdkRequestSubject(live).ok).toBe(true);
            expect(handler.resolveSdkRequestSubject(stale).ok).toBe(false);
            expect(provider.getWindowSelectionState(projected).observedHostFocus).toBeFalsy();
        } finally {
            vi.useRealTimers();
            await provider.dispose();
        }
    });

    it('keeps the App alive and retries after discovery rejects on wake and on a timer', async () => {
        const discoverLS = vi.fn<() => Promise<LSInfo | null>>()
            .mockRejectedValueOnce(new Error('transient failure'))
            .mockRejectedValueOnce(new Error('transient failure'))
            .mockResolvedValue(null);
        const provider = createSidecarRuntimeProvider({
            statePath, disableCliScan: true, enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
            deps: { discoverLS, homedir: () => home },
        });
        try {
            await provider.getSnapshot({
                subject: { verifiedPrincipalId: 'test', sessionId: 'panel', boundWindowId: 'one' },
                userActive: true, includeTabs: false,
            });
            await vi.waitFor(() => expect(provider.getState().pollCount).toBe(1), { timeout: 5_000 });
            expect(provider.getState().monitorStatus.state).toBe('disconnected');
            await vi.advanceTimersByTimeAsync(5_000);
            await vi.waitFor(() => expect(provider.getState().pollCount).toBe(2), { timeout: 5_000 });
            await vi.advanceTimersByTimeAsync(10_000);
            await vi.waitFor(() => expect(discoverLS).toHaveBeenCalledTimes(3), { timeout: 5_000 });
        } finally {
            vi.useRealTimers();
            await provider.dispose();
        }
    });

    it('rediscovers an expired IDE backend before sending another poll', async () => {
        const old: LSInfo = { pid: 0, port: 4567, csrfToken: 'old', useTls: false };
        const next = { ...old, csrfToken: 'next' };
        vi.spyOn(legacy, 'extractLegacyDataAsync').mockResolvedValue({ status: 'not_found' });
        const ws = Object.getOwnPropertyDescriptor(vscode.workspace, 'onDidChangeWorkspaceFolders');
        Object.defineProperty(vscode.workspace, 'onDidChangeWorkspaceFolders', {
            configurable: true, value: () => ({ dispose() {} }),
        });
        const discover = vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValueOnce(old).mockResolvedValue(next);
        const status = vi.spyOn(tracker, 'fetchFullUserStatus').mockResolvedValue({ ok: true, configs: [], userInfo: null });
        const list = vi.spyOn(tracker, 'getAllTrajectories').mockResolvedValue([]);
        vi.spyOn(rpc, 'rpcCall').mockResolvedValue({});
        try {
            activate({
                subscriptions: [], extension: { packageJSON: { version: '2.0.0' } },
                globalState: new InMemoryStateBucket(), workspaceState: new InMemoryStateBucket(),
            } as unknown as vscode.ExtensionContext);
            await getLegacyMigrationPromise();
            await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(1), { timeout: 5_000 });
            await expect(backendPollBreaker(old).run(null, undefined, undefined, async () => {
                throw new PollRpcFailure('UNAUTHENTICATED', 'expired');
            })).rejects.toThrow('expired');
            await vi.advanceTimersByTimeAsync(5_000);
            await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(2), { timeout: 5_000 });
            expect(discover).toHaveBeenCalledTimes(2);
            expect(list.mock.calls.map(([ls]) => ls)).toEqual([old, next]);
            expect(status.mock.calls.map(([ls]) => ls)).toEqual([old, next]);
            expect(hasPollBackend(old)).toBe(false);
        } finally {
            vi.useRealTimers();
            await deactivate();
            if (ws) { Object.defineProperty(vscode.workspace, 'onDidChangeWorkspaceFolders', ws); }
            else { Reflect.deleteProperty(vscode.workspace, 'onDidChangeWorkspaceFolders'); }
        }
        expect(hasPollBackend(next)).toBe(false);
    });
});

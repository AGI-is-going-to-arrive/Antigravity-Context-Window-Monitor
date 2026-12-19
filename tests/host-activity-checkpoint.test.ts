import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { ActivityTracker, type ActivityTrackerState } from '../src/activity';
import * as backend from '../src/backend-connection';
import { toLocalDateKey } from '../src/daily-ledger';
import { DurableState } from '../src/durable-state';
import { activate, deactivate, flushDurableState } from '../src/extension';
import { getIdePanelHostBridge, resetIdePanelHostBridge } from '../src/ide-panel-types';
import * as rpc from '../src/rpc-client';
import * as tracker from '../src/tracker';
import * as panel from '../src/webview-panel';
import { createTempDirTracker, InMemoryStateBucket } from './helpers/factories';
import { makeMockLS, makeMockUserStatus, makeTrajectory, makeUsage } from './helpers/host-sync';

it.each(['success', 'rejected', 'uncommitted', 'disconnected', 'workspace change'])('checkpoints trailing IDE activity before shutdown (%s)', async result => {
    const temp = createTempDirTracker();
    const dir = temp.make();
    const file = join(dir, 'state-v1.json');
    const start = new Date(2026, 5, 6, 12).getTime();
    const trajectory = makeTrajectory();
    const steps = [0, 1].map(offset => ({
        type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt: new Date(start + offset * 1000).toISOString() },
    }));
    const subscriptions: vscode.Disposable[] = [];
    const { workspaceFolders, onDidChangeWorkspaceFolders } = vscode.workspace;
    let offset = 0;
    try {
        for (const key of ['HOME', 'USERPROFILE', 'ANTIGRAVITY_CLI_DATA_DIR', 'ANTIGRAVITY_BRAIN_DIR']) {
            vi.stubEnv(key, dir);
        }
        vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', file);
        const interrupt = result === 'disconnected' || result === 'workspace change';
        vi.useFakeTimers({ toFake: interrupt ? ['Date', 'setTimeout', 'clearTimeout'] : ['Date'] });
        vi.setSystemTime(start);
        const clock = performance.now.bind(performance);
        vi.spyOn(performance, 'now').mockImplementation(() => clock() + offset);
        const initial = new DurableState(file);
        void initial.globalBucket().update('legacyMigrationDone', true);
        void initial.globalBucket().update('lastArchivalDateKey', toLocalDateKey());
        await initial.flush();
        initial.dispose();

        let changeWorkspace!: () => void;
        Object.assign(vscode.workspace, {
            onDidChangeWorkspaceFolders: (handler: () => void) => { changeWorkspace = handler; return { dispose() {} }; },
            workspaceFolders: [{ uri: { toString: () => trajectory.workspaceUris[0] } }] });
        vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValue({ ...makeMockLS(), surface: 'ide' });
        vi.spyOn(rpc, 'rpcCall').mockImplementation(async (_ls, method, body) =>
            method === 'GetCascadeTrajectorySteps' ? { steps: steps.slice(Number(body?.stepOffset ?? 0), trajectory.stepCount) } : {});
        vi.spyOn(rpc, 'rpcStreamFirstFrame').mockResolvedValue({});
        vi.spyOn(tracker, 'fetchFullUserStatus').mockResolvedValue({ ok: true, ...makeMockUserStatus() });
        vi.spyOn(tracker, 'fetchUserQuotaSummary').mockResolvedValue(null);
        vi.spyOn(tracker, 'fetchOrchestratorSettings').mockResolvedValue(null);
        vi.spyOn(tracker, 'getAllTrajectories').mockImplementation(async () => [{ ...trajectory }]);
        vi.spyOn(tracker, 'getContextUsage').mockImplementation(async () => makeUsage(trajectory));
        vi.spyOn(tracker, 'fetchTrajectoryGeneratorMetadataResult').mockResolvedValue({ ok: true, metadata: [] });
        vi.spyOn(tracker, 'fetchTrajectorySteps').mockResolvedValue({ ok: true, steps: [], hasGaps: false });
        vi.spyOn(panel, 'isMonitorPanelVisible').mockReturnValue(true);
        const visibleCounts: number[] = [];
        vi.spyOn(panel, 'updateMonitorPanel').mockImplementation(value => {
            const payload = typeof value === 'function' ? value() : value;
            visibleCounts.push(payload.activitySummary?.recentSteps.length ?? 0);
        });
        const check = async (elapsed: number, count: number, persisted: number) => {
            visibleCounts.length = 0;
            offset = elapsed;
            vi.setSystemTime(start + elapsed);
            trajectory.stepCount = count;
            if (elapsed === 0) {
                activate({ subscriptions, globalState: new InMemoryStateBucket(), workspaceState: new InMemoryStateBucket(),
                    extension: { packageJSON: { version: '2.0.2' } } } as unknown as vscode.ExtensionContext);
            } else {
                getIdePanelHostBridge().refreshSelection?.();
            }
            await vi.waitFor(() => expect(visibleCounts).toContain(count), { timeout: 5000 });
            expect((await flushDurableState()).committed).toBe(true);
            const reader = new DurableState(file);
            try {
                const state = reader.globalBucket().get<ActivityTrackerState | null>('activityTrackerState', null);
                expect(state?.summary.recentSteps).toHaveLength(persisted);
            } finally { reader.dispose(); }
        };
        await check(0, 1, 1);
        await check(5000, 2, 1);
        const save = DurableState.prototype.updateGlobalWithReceipt;
        let attempts = 0;
        vi.spyOn(DurableState.prototype, 'updateGlobalWithReceipt').mockImplementation(function (this: DurableState, key, value) {
            if (key === 'activityTrackerState' && ++attempts === 1) {
                if (result === 'rejected') { return Promise.reject(new Error('fixture')); }
                if (result === 'uncommitted') {
                    return Promise.resolve({ committed: false, revision: 0, pendingRevision: 1, status: 'failed', retryScheduled: false });
                }
            }
            return save.call(this, key, value);
        });
        if (interrupt) {
            if (result === 'workspace change') {
                let finish!: (changed: boolean) => void;
                const blocked = new Promise<boolean>(resolve => { finish = resolve; });
                const process = vi.spyOn(ActivityTracker.prototype, 'processTrajectories').mockReturnValueOnce(blocked);
                offset = 10_000;
                vi.setSystemTime(start + offset);
                getIdePanelHostBridge().refreshSelection?.();
                await vi.waitFor(() => expect(process).toHaveBeenCalled(), { timeout: 5000 });
                await vi.advanceTimersByTimeAsync(26_000);
                expect(attempts).toBe(0);
                vi.mocked(tracker.getAllTrajectories).mockResolvedValue([]);
                Object.assign(vscode.workspace, { workspaceFolders: [{ uri: { toString: () => 'file:///different' } }] });
                changeWorkspace();
                finish(false);
                await vi.advanceTimersByTimeAsync(45_000);
            } else {
                vi.mocked(tracker.getAllTrajectories).mockResolvedValue([]);
                await vi.advanceTimersByTimeAsync(26_000);
            }
            expect((await flushDurableState()).committed).toBe(true);
            const reader = new DurableState(file);
            try {
                expect(reader.globalBucket().get<ActivityTrackerState | null>('activityTrackerState', null)?.summary.recentSteps).toHaveLength(2);
            } finally { reader.dispose(); }
            expect(attempts).toBe(1);
            return;
        }
        await check(40000, 2, result === 'success' ? 2 : 1);
        await check(75000, 2, 2);
        await check(110000, 2, 2);
        expect(attempts).toBe(result === 'success' ? 1 : 2);
    } finally {
        for (const item of subscriptions) { item.dispose(); }
        await deactivate();
        Object.assign(vscode.workspace, { workspaceFolders, onDidChangeWorkspaceFolders });
        resetIdePanelHostBridge();
        vi.restoreAllMocks();
        vi.useRealTimers();
        vi.unstubAllEnvs();
        temp.cleanup();
    }
});

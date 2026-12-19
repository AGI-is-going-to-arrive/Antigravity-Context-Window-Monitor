import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createSidecarRuntimeProvider, type SidecarDocumentParams } from '../src/app/sidecar-runtime';
import * as backend from '../src/backend-connection';
import { DailyLedger, type DailyLedgerState } from '../src/daily-ledger';
import { DurableState } from '../src/durable-state';
import { activate, deactivate, flushDurableState, syncFromDurableStateIfChanged } from '../src/extension';
import { resetIdePanelHostBridge } from '../src/ide-panel-types';
import * as panel from '../src/webview-panel';
import { createTempDirTracker, InMemoryStateBucket, makeGMCall } from './helpers/factories';

const temp = createTempDirTracker();
const call = (id: string, at = new Date()) => ({
    call: makeGMCall({ executionId: id, model: 'MODEL_PLACEHOLDER_M26', createdAt: at.toISOString(), accountEmail: 'fixture@example.invalid' }),
    dedupKey: 'main|exec:' + id + '|step:2',
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    temp.cleanup();
});

it('publishes a peer settlement to both hosts when the last active bucket disappears', async () => {
    const dir = temp.make();
    const file = join(dir, 'state-v1.json');
    for (const key of ['HOME', 'USERPROFILE', 'ANTIGRAVITY_CLI_DATA_DIR', 'ANTIGRAVITY_BRAIN_DIR']) {
        vi.stubEnv(key, dir);
    }
    vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', file);
    const ledger = new DailyLedger();
    const first = call('first');
    expect(ledger.recordCalls([first], 'ide')).toBe(1);
    const writer = new DurableState(file);
    const save = async () => {
        void writer.globalBucket().update('dailyLedgerState', ledger.serialize());
        expect((await writer.flush()).committed).toBe(true);
    };
    void writer.globalBucket().update('lastArchivalDateKey', ledger.dateKey);
    void writer.globalBucket().update('legacyMigrationDone', true);
    await save();

    const subscriptions: vscode.Disposable[] = [];
    const prior = vscode.workspace.onDidChangeWorkspaceFolders;
    Object.assign(vscode.workspace, { onDidChangeWorkspaceFolders: () => ({ dispose() {} }) });
    vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValue(null);
    const commands = vi.spyOn(vscode.commands, 'registerCommand');
    const show = vi.spyOn(panel, 'showMonitorPanel').mockImplementation(() => {});
    let displayed: SidecarDocumentParams | undefined;
    const provider = createSidecarRuntimeProvider({
        statePath: file, autoStart: false, disableCliScan: true, enableAutoUpdateCheck: false,
        enableAgyUsageAutoFallback: false, deps: { homedir: () => dir, discoverLS: async () => null },
        renderTabs: params => { displayed = params; return {}; },
    });
    try {
        activate({ subscriptions, globalState: new InMemoryStateBucket(), workspaceState: new InMemoryStateBucket(),
            extension: { packageJSON: { version: '2.0.2' } } } as unknown as vscode.ExtensionContext);
        const open = commands.mock.calls.find(([name]) => name === 'antigravity-context-monitor.showDetails')![1];
        const checkBoth = async (activeCalls: number, settledCalls: number) => {
            syncFromDurableStateIfChanged(false);
            open();
            await provider.pollNow(true);
            await provider.getSnapshot({ viewMode: 'aux',
                subject: { verifiedPrincipalId: 'fixture', sessionId: 'panel', boundWindowId: 'window' } });
            const expected = {
                todayLedgerActive: activeCalls ? [{ totalCalls: activeCalls }] : [],
                ledgerSettled: settledCalls ? [{ totalCalls: settledCalls }] : [],
            };
            expect([show.mock.calls.at(-1)?.[0], displayed]).toMatchObject([expected, expected]);
        };
        await checkBoth(1, 0);
        expect((await flushDurableState()).committed).toBe(true);
        expect(ledger.recordCalls([call('second')], 'app')).toBe(1);
        await save();
        await checkBoth(2, 0);
        expect(ledger.settleForQuotaReset([first.call.model], first.call.accountEmail)?.totalCalls).toBe(2);
        await save();
        await checkBoth(0, 2);
    } finally {
        for (const item of subscriptions) { item.dispose(); }
        await deactivate();
        resetIdePanelHostBridge();
        Object.assign(vscode.workspace, { onDidChangeWorkspaceFolders: prior });
        await provider.dispose();
        writer.dispose();
    }
});

it('keeps a staged local call across a peer settlement and commits both exactly once', async () => {
    const file = join(temp.make(), 'state-v1.json');
    const ledger = new DailyLedger(undefined, 'app');
    const first = call('first');
    const second = call('second');
    ledger.recordCalls([first]);
    const app = new DurableState(file, { debounceMs: 60_000 });
    const read = (state: DurableState) => state.globalBucket().get<DailyLedgerState | undefined>('dailyLedgerState', undefined);
    void app.globalBucket().update('dailyLedgerState', ledger.serialize());
    expect((await app.flush()).committed).toBe(true);
    const ide = new DurableState(file);
    try {
        const peer = DailyLedger.restore(read(ide));
        expect(peer.settleForQuotaReset([first.call.model], peer.getTodayActive()[0].accountEmail)?.totalCalls).toBe(1);
        void ide.globalBucket().update('dailyLedgerState', peer.serialize());
        expect((await ide.flush()).committed).toBe(true);
        expect(ledger.recordCalls([second])).toBe(1);
        void app.globalBucket().update('dailyLedgerState', ledger.serialize());
        expect(app.reloadIfChanged()).toBe(true);
        const refreshed = ledger.withMergedState(read(app));
        expect(refreshed.getTodayActive()).toMatchObject([{ totalCalls: 1 }]);
        expect(refreshed.getSettledEntries()).toMatchObject([{ totalCalls: 1 }]);
        expect(refreshed.recordCalls([first, second])).toBe(0);
        expect((await app.flush()).committed).toBe(true);
        expect(ide.reloadIfChanged()).toBe(true);
        expect(DailyLedger.restore(read(ide)).getTodayTotals().totalCalls).toBe(2);
    } finally { app.dispose(); ide.dispose(); }
});

it('preserves clock retries and drained late-call IDs across same-count refreshes and rollover', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = new Date(2026, 5, 6, 23, 58).getTime();
    vi.setSystemTime(now);
    const previous = call('late', new Date(now - 86400000));
    const future = call('future', new Date(now + 240000));
    const local = new DailyLedger(undefined, 'ide');
    expect(local.recordCallsDetailed([previous, future]).statuses).toEqual(['added', 'retryable']);
    const [late] = local.getLateDaySnapshots();
    expect(local.acknowledgeLateDayCalls(late.dateKey)).toBe(1);
    const refreshed = local.withMergedState(new DailyLedger().serialize());
    expect(refreshed.pendingClockSkewCalls).toHaveLength(1);
    expect(refreshed.recordCalls([previous])).toBe(0);
    vi.setSystemTime(now + 300000);
    const tomorrow = refreshed.withMergedState(new DailyLedger().serialize());
    expect(tomorrow.surface).toBe('ide');
    expect(tomorrow.reconcilePendingClockSkewCalls()).toBe(1);
    expect(tomorrow.getTodayTotals().totalCalls).toBe(1);
    expect(tomorrow.withMergedState(local.serialize())).toBe(tomorrow);
});

it.each(['retried', 'no new calls', 'peer already recorded'])('persists a call released by the midnight clock queue once (%s)', async scenario => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const before = new Date(2026, 5, 6, 23, 58).getTime();
    vi.setSystemTime(before);
    const item = call('next-day', new Date(before + 240000));
    let local = new DailyLedger(undefined, 'ide');
    const file = join(temp.make(), 'state-v1.json');
    const peer = new DurableState(file, { debounceMs: 0 });
    const host = new DurableState(file, { debounceMs: 0 });
    const refresh = () => {
        expect(host.reloadIfChanged()).toBe(true);
        local = local.withMergedState(host.globalBucket().get<DailyLedgerState | undefined>('dailyLedgerState', undefined));
    };
    try {
        expect(local.recordCallsDetailed([item]).statuses).toEqual(['retryable']);
        vi.setSystemTime(before + 300000);
        const nextDay = new DailyLedger();
        if (scenario === 'peer already recorded') { nextDay.recordCalls([item], 'app'); }
        expect((await peer.updateGlobalWithReceipt('dailyLedgerState', nextDay.serialize())).committed).toBe(true);
        refresh();
        const replay = local.recordCallsDetailed(scenario === 'no new calls' ? [] : [item]);
        expect(replay.statuses).toEqual(scenario === 'no new calls' ? [] : ['duplicate']);
        expect(replay.added).toBe(0);
        expect(replay.stagedAdded ?? 0).toBe(scenario === 'peer already recorded' ? 0 : 1);
        if (replay.stagedAdded) {
            expect((await host.updateGlobalWithReceipt('dailyLedgerState', local.serialize())).committed).toBe(true);
        }
        expect((await peer.updateGlobalWithReceipt('languagePreference', 'en')).committed).toBe(true);
        refresh();
        expect(local.getTodayTotals().totalCalls).toBe(1);
        expect(local.pendingClockSkewCalls).toHaveLength(0);
    } finally { peer.dispose(); host.dispose(); }
});

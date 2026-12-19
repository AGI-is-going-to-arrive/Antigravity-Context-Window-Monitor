import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createSidecarRuntimeProvider, type SidecarDocumentParams } from '../src/app/sidecar-runtime';
import * as backend from '../src/backend-connection';
import { flushLateDaysToDailyStoreAsync } from '../src/daily-archival';
import { DailyLedger, toLocalDateKey, type DailyLedgerState } from '../src/daily-ledger';
import { DailyStore } from '../src/daily-store';
import { clearLiveAccountEmailsForTesting, DurableState } from '../src/durable-state';
import { activate, deactivate, flushDurableState, getBillingDaysMap, getWindowSelectionState } from '../src/extension';
import { GMTracker, type GMTrackerState } from '../src/gm-tracker';
import { getIdePanelHostBridge, registerIdePanelHostBridge } from '../src/ide-panel-types';
import { QuotaRunwayTracker, type SerializedQuotaRunwayState } from '../src/quota-runway';
import * as rpc from '../src/rpc-client';
import { StatusBarManager } from '../src/statusbar';
import * as tracker from '../src/tracker';
import * as panel from '../src/webview-panel';
import { createTempDirTracker, InMemoryStateBucket, makeModelConfig, makeUserStatusInfo } from './helpers/factories';

const temporary = createTempDirTracker();
const first = 'first@fixture.invalid';
const second = 'second@fixture.invalid';
const server = { pid: 43, port: 12345, csrfToken: 'fixture', useTls: false };
const subject = { verifiedPrincipalId: 'fixture', sessionId: 'panel', boundWindowId: 'window' };
const model = 'MODEL_PLACEHOLDER_M37';
const start = new Date(2026, 10, 27, 1).getTime();
let directory: string;
let file: string;
let email: string;
let calls: tracker.RawGeneratorMetadataEntry[];

function rawCall(index: number): tracker.RawGeneratorMetadataEntry {
    return {
        executionId: `execution-${index}`, stepIndices: [index],
        chatModel: {
            model, responseModel: 'gemini-3.1-pro-high', streamingDuration: '3s', timeToFirstToken: '2s',
            usage: { inputTokens: '4000', outputTokens: '500', responseOutputTokens: '500' },
            chatStartMetadata: { createdAt: new Date().toISOString(), startStepIndex: index },
        },
    };
}

function conversation(): tracker.TrajectorySummary {
    const time = new Date().toISOString();
    return {
        cascadeId: 'main', trajectoryId: 'revision', summary: 'Fixture', stepCount: calls.length + 1,
        status: 'CASCADE_RUN_STATUS_RUNNING', lastModifiedTime: time, createdTime: time, lastUserInputTime: time,
        lastUserInputStepIndex: 0, requestedModel: model, generatorModel: model, workspaceUris: ['file:///fixture'],
        gitOriginUrl: '', gitRootUri: '', repositoryName: '', branchName: '',
    };
}

async function usage(): Promise<tracker.ContextUsage> {
    return {
        ...conversation(), title: 'Fixture', model, modelDisplayName: 'Gemini 3.1 Pro (High)', contextUsed: 4500,
        contextLimit: 200000, usagePercent: 2.25, totalOutputTokens: 500, totalToolCallOutputTokens: 0,
        isEstimated: false, lastModelUsage: null, estimatedDeltaSinceCheckpoint: 0, imageGenStepCount: 0,
        compressionDetected: false, checkpointCompressionDrop: 0, checkpointModel: '', hasGaps: false,
    };
}

async function seed(withLateCall = false) {
    const state = new DurableState(file);
    const gm = new GMTracker();
    const ledger = new DailyLedger();
    gm.setCurrentAccount(first);
    await gm.fetchAll(server, []);
    await gm.fetchAll(server, [{ ...conversation(), title: 'Fixture' }]);
    const { entries } = gm.getNewCallsSinceLastRecord();
    const recorded = ledger.recordCallsDetailed(entries, 'app');
    expect(recorded.added).toBe(1);
    gm.markLedgerEntriesRecorded(entries, recorded.statuses);
    if (withLateCall) {
        const lateCall = { ...entries[0].call, executionId: 'late', stepIndices: [5], createdAt: new Date(start - 7200000).toISOString() };
        ledger.recordCallsDetailed([{ dedupKey: 'main|exec:late|step:5', call: lateCall }], 'app');
        expect(ledger.getLateDaySnapshots()).toHaveLength(1);
    }
    const values = {
        gmTrackerState: gm.serialize(), dailyLedgerState: ledger.serialize(),
        accountBillingDays: { [first]: 13 }, accountSnapshots: [{ email: first, isActive: true, resetPools: [],
            planName: 'Pro', tierName: '', allResetTimes: [], earliestResetTime: '', lastSeen: new Date().toISOString() }],
        lastArchivalDateKey: toLocalDateKey(), legacyMigrationDone: true,
    };
    for (const [key, value] of Object.entries(values)) { void state.globalBucket().update(key, value); }
    expect((await state.flush()).committed).toBe(true);
    state.dispose();
    clearLiveAccountEmailsForTesting();
    vi.setSystemTime(start + 120000);
    return ledger.getTodayTotals().totalCost;
}

beforeEach(() => {
    directory = temporary.make('acm-account-rebind-');
    file = join(directory, 'state-v1.json');
    vi.stubEnv('HOME', directory);
    vi.stubEnv('USERPROFILE', directory);
    vi.stubEnv('ANTIGRAVITY_BRAIN_DIR', join(directory, 'brain'));
    vi.stubEnv('ANTIGRAVITY_CLI_DATA_DIR', directory);
    vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', file);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start);
    email = first;
    calls = [rawCall(1)];
    vi.spyOn(rpc, 'rpcCall').mockImplementation(async (_server, endpoint) => {
        if (endpoint === 'GetUserStatus') { return { userStatus: { email, planStatus: { planInfo: { planName: 'Pro' } } } }; }
        if (endpoint === 'GetCascadeTrajectoryGeneratorMetadata') { return { generatorMetadata: calls }; }
        if (endpoint === 'GetCascadeTrajectory') { return { trajectory: { generatorMetadata: calls, steps: [] } }; }
        return {};
    });
    vi.spyOn(rpc, 'rpcStreamFirstFrame').mockResolvedValue({});
});

afterEach(() => {
    clearLiveAccountEmailsForTesting();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    temporary.cleanup();
});

function app() {
    let displayed: SidecarDocumentParams | undefined;
    const provider = createSidecarRuntimeProvider({
        statePath: file, autoStart: false, disableCliScan: true, enableAutoUpdateCheck: false,
        enableAgyUsageAutoFallback: false, initialWorkspaceUris: conversation().workspaceUris,
        renderTabs: params => { displayed = params; return {}; },
        deps: {
            homedir: () => directory, discoverLS: async () => server, getAllTrajectories: async () => [conversation()],
            getContextUsage: usage, fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
            fetchOrchestratorSettings: async () => null, fetchUserQuotaSummary: async () => null,
            fetchAvailableModels: async () => null, processActivity: async () => false,
        },
    });
    return {
        provider,
        poll: async () => {
            await provider.pollNow(true);
            await provider.getSnapshot({ subject, viewMode: 'aux' });
            expect((await provider.getDurableState().flush()).committed).toBe(true);
            return displayed!;
        },
    };
}

describe('live account binding after cold startup', () => {
    it('never treats a switch to a lower quota balance as consumption', async () => {
        let remainingFraction = 1;
        const resetTime = new Date(start + 5 * 3_600_000).toISOString();
        const provider = createSidecarRuntimeProvider({
            statePath: file, autoStart: false, disableCliScan: true, enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
            deps: {
                homedir: () => directory, discoverLS: async () => server, getAllTrajectories: async () => [],
                fetchFullUserStatus: async () => ({
                    configs: [makeModelConfig(model, { quotaInfo: { remainingFraction, resetTime } })],
                    userInfo: email ? makeUserStatusInfo({ email }) : null,
                }),
                fetchOrchestratorSettings: async () => null, fetchUserQuotaSummary: async () => null,
                fetchAvailableModels: async () => null, processActivity: async () => false,
            },
        });
        const poll = async (owner: string, minute: number, fraction: number) => {
            vi.setSystemTime(start + minute * 60_000);
            email = owner;
            remainingFraction = fraction;
            await provider.pollNow(true);
            const state = provider.getState();
            expect(state.userInfo?.email).toBe(owner);
            expect(Object.keys(state.quotaRunways)).toEqual(['gemini']);
            return state.quotaRunways.gemini;
        };
        try {
            expect((await poll(first, 0, 1)).burnRatePctPerHour).toBeNull();
            expect((await poll(first, 5, 0.95)).burnRatePctPerHour).toBe(60);
            email = '';
            vi.setSystemTime(start + 7 * 60_000);
            await provider.pollNow(true);
            expect(provider.getState().quotaRunways).toEqual({});
            expect(await poll(second, 10, 0.2)).toMatchObject({ status: 'insufficient_data', estExhaustMs: null });
            expect((await poll(second, 15, 0.2)).burnRatePctPerHour).toBe(0);
            expect((await poll(first, 20, 0.9)).burnRatePctPerHour).toBe(30);
        } finally { await provider.dispose(); }
    });

    it('keeps a stale peer from restoring the old burn rate after recovery or rollover', () => {
        const before = new QuotaRunwayTracker();
        const reset = start + 5 * 3_600_000;
        before.record('gemini', 1, start, reset, first);
        before.record('gemini', 0.5, start + 300_000, reset, first);
        const now = start + 600_000;
        for (const [fraction, next] of [[0.8, reset], [0.4, reset + 3_600_000]]) {
            const fresh = QuotaRunwayTracker.deserialize(before.serialize());
            fresh.record('gemini', fraction, now, next, first);
            for (const [a, b] of [[before, fresh], [fresh, before]]) {
                const result = QuotaRunwayTracker.deserialize(a.serialize());
                result.mergeFrom(b);
                expect(result.estimate('gemini', now, { account: first }).burnRatePctPerHour).toBeNull();
                expect(result.getPoolHistory('gemini', first)?.samples.map(sample => sample.remainingFraction)).toEqual([fraction]);
            }
        }
    });

    it('merges scoped App and IDE samples across restarts without assigning legacy data to an account', async () => {
        const key = 'quotaRunwayState';
        const open = () => new DurableState(file, { debounceMs: 0 });
        const read = (store: DurableState) => store.globalBucket().get<SerializedQuotaRunwayState | null>(key, null)!;
        const write = (store: DurableState, tracker: QuotaRunwayTracker) => store.updateGlobalWithReceipt(key, tracker.serialize());
        const reset = start + 5 * 3_600_000;
        const initial = new QuotaRunwayTracker();
        initial.record('gemini', 0.5, start, reset);
        initial.record('gemini', 1, start, reset, first);
        initial.record('gemini', 0.25, start, reset, second);
        const seed = open();
        expect((await write(seed, initial)).committed).toBe(true);
        seed.dispose();
        clearLiveAccountEmailsForTesting();

        const app = open(), ide = open();
        const cold = read(app);
        expect(JSON.stringify(cold)).not.toContain('@fixture.invalid');
        const capture = (store: DurableState, account: string, remaining: number) => {
            const tracker = QuotaRunwayTracker.deserialize(read(store));
            expect(tracker.estimateAll(start, { account })).toEqual({});
            expect(store.restoredAccountId(account, tracker)).toBeTruthy();
            tracker.record('gemini', remaining, start + 600_000, reset, account);
            tracker.mergeFrom(cold);
            return tracker;
        };
        const left = capture(app, first.toUpperCase(), 0.9), right = capture(ide, second, 0.24);
        const receipts = await Promise.all([write(app, left), write(ide, right)]);
        expect(receipts.every(receipt => receipt.committed)).toBe(true);
        app.dispose();
        ide.dispose();
        clearLiveAccountEmailsForTesting();

        const reader = open();
        const saved = read(reader);
        expect(Object.keys(saved.pools)).toHaveLength(3);
        expect(JSON.stringify(saved)).not.toContain('@fixture.invalid');
        const tracker = QuotaRunwayTracker.deserialize(saved);
        for (const account of [first, second.toUpperCase()]) { reader.restoredAccountId(account, tracker); }
        const fractions = (account?: string) => tracker.getPoolHistory('gemini', account)?.samples.map(s => s.remainingFraction);
        expect(fractions(first)).toEqual([1, 0.9]);
        expect(fractions(second)).toEqual([0.25, 0.24]);
        expect(fractions()).toEqual([0.5]);
        expect(tracker.estimateAll(start, { account: '' })).toEqual({});
        reader.dispose();
    });

    it('does not resurrect acknowledged late calls on the first real App write after identity binding', async () => {
        const cost = await seed(true);
        calls.push(rawCall(2));
        for (let attempt = 0; attempt < 2; attempt++) {
            const runtime = app();
            try { await runtime.poll(); } finally { await runtime.provider.dispose(); }
            clearLiveAccountEmailsForTesting();
            const cold = new DurableState(file);
            const daily = new DailyStore();
            daily.init(cold.globalBucket());
            const ledger = DailyLedger.restore(cold.globalBucket().get<DailyLedgerState | undefined>('dailyLedgerState', undefined));
            expect(ledger.getLateDaySnapshots()).toEqual([]);
            expect(ledger.getTodayTotals()).toEqual({ totalCalls: 2, totalCost: expect.closeTo(cost * 2, 8) });
            expect(daily.getRecord(toLocalDateKey(new Date(start - 7200000)))?.cycles).toMatchObject([
                { gmTotalCalls: 1, estimatedCost: expect.closeTo(cost, 8) },
            ]);
            cold.dispose();
        }
    });

    it('aligns the late queue base without scheduling writes or swallowing another host’s addition', async () => {
        const cost = await seed(true);
        const cold = new DurableState(file);
        const daily = new DailyStore();
        daily.init(cold.globalBucket());
        const ledger = DailyLedger.restore(cold.globalBucket().get<DailyLedgerState | undefined>('dailyLedgerState', undefined));
        const before = cold.historyPublication.generation;
        const owner = ledger.getTodayActive()[0].accountEmail;
        expect(cold.restoredAccountId(second)).not.toBe(owner);
        expect(cold.globalBucket().get('dailyLedgerState', null)).toEqual(ledger.serialize());
        ledger.rebindRestoredAccount(cold.restoredAccountId(first)!, first);
        expect(cold.hasPendingWrites()).toBe(false);
        expect(cold.historyPublication.generation).toBe(before);
        const peer = new DurableState(file);
        const other = DailyLedger.restore(peer.globalBucket().get<DailyLedgerState | undefined>('dailyLedgerState', undefined));
        const peerTracker = new GMTracker();
        peerTracker.setCurrentAccount(first);
        await peerTracker.fetchAll(server, []);
        calls.push(rawCall(2));
        await peerTracker.fetchAll(server, [{ ...conversation(), title: 'Fixture' }]);
        expect(other.recordCallsDetailed(peerTracker.getNewCallsSinceLastRecord().entries, 'ide').added).toBe(1);
        void peer.globalBucket().update('dailyLedgerState', other.serialize());
        expect((await peer.flush()).committed).toBe(true);
        peer.dispose();
        expect(await flushLateDaysToDailyStoreAsync(ledger, daily, undefined, 'app', undefined, undefined,
            async () => (await cold.flush()).committed)).toBe(1);
        void cold.globalBucket().update('dailyLedgerState', ledger.serialize());
        expect((await cold.flush()).committed).toBe(true);
        cold.dispose();
        clearLiveAccountEmailsForTesting();
        const reopened = new DurableState(file);
        const result = DailyLedger.restore(reopened.globalBucket().get<DailyLedgerState | undefined>('dailyLedgerState', undefined));
        expect(result.getLateDaySnapshots()).toEqual([]);
        expect(result.getTodayTotals()).toEqual({ totalCalls: 2, totalCost: expect.closeTo(cost * 2, 8) });
        reopened.dispose();
    });

    it('keeps App calls and costs once, preserving true switches across a second restart', async () => {
        const originalCost = await seed();
        expect(originalCost).toBeGreaterThan(0);
        const runtime = app();
        const epoch = runtime.provider.getWindowSelectionState().backendEpoch;
        try {
            const firstView = await runtime.poll();
            expect(firstView.gmSummary?.totalCalls).toBe(1);
            expect(firstView.accountSnapshots).toHaveLength(1);
            expect(firstView.billingDays[firstView.activeAccountKey]).toBe(13);
            expect(runtime.provider.getWindowSelectionState().backendEpoch).toBe(epoch);
            calls.push(rawCall(2));
            for (let count = 0; count < 2; count++) {
                const updated = await runtime.poll();
                expect(updated.gmSummary?.totalCalls).toBe(2);
                expect(updated.todayLedgerActive).toMatchObject([{ totalCalls: 2, totalEstimatedCost: expect.closeTo(originalCost * 2, 8) }]);
            }
            email = second;
            vi.setSystemTime(start + 240000);
            const otherView = await runtime.poll();
            expect(otherView.gmSummary?.totalCalls).toBe(0);
            expect(otherView.gmFullSummary?.totalCalls).toBe(2);
            expect(otherView.billingDays[otherView.activeAccountKey]).toBeUndefined();
            expect(runtime.provider.getWindowSelectionState().backendEpoch).toBe(epoch + 1);
            vi.setSystemTime(start + 300000);
            calls.push(rawCall(3));
            expect((await runtime.poll()).gmSummary?.totalCalls).toBe(1);
            email = first;
            vi.setSystemTime(start + 420000);
            expect((await runtime.poll()).gmSummary?.totalCalls).toBe(2);
            expect(runtime.provider.getWindowSelectionState().backendEpoch).toBe(epoch + 2);
        } finally { await runtime.provider.dispose(); }

        clearLiveAccountEmailsForTesting();
        const reopened = app();
        try {
            const view = await reopened.poll();
            expect(view.gmSummary?.totalCalls).toBe(2);
            expect(view.gmFullSummary?.totalCalls).toBe(3);
            expect(view.todayLedgerActive.map(bucket => bucket.totalCalls).sort()).toEqual([1, 2]);
            const stored = reopened.provider.getDurableState().globalBucket().get<GMTrackerState | null>('gmTrackerState', null);
            expect(stored?.hasSwitchedAccount).toBe(true);
            email = second;
            vi.setSystemTime(start + 540000);
            expect((await reopened.poll()).gmSummary?.totalCalls).toBe(1);
        } finally { await reopened.provider.dispose(); }
    });

    it('does not claim an owner without a live email or on a different installation', async () => {
        await seed();
        email = '';
        const runtime = app();
        try {
            const state = runtime.provider.getDurableState();
            const restored = state.globalBucket().get<GMTrackerState | null>('gmTrackerState', null);
            expect(restored?.currentAccountEmail).toMatch(/^acct-/);
            const empty = await runtime.poll();
            expect(empty.gmSummary).toBeNull();
            expect(state.restoredAccountId('')).toBeNull();
            expect(state.restoredAccountId(restored!.currentAccountEmail!)).toBeNull();
            const other = new DurableState(join(temporary.make(), 'state-v1.json'));
            void other.globalBucket().update('legacyMigrationDone', true);
            expect((await other.flush()).committed).toBe(true);
            expect(other.restoredAccountId(first)).not.toBe(restored?.currentAccountEmail);
            other.dispose();
            email = first;
            vi.setSystemTime(start + 240000);
            expect((await runtime.poll()).gmSummary?.totalCalls).toBe(1);
        } finally { await runtime.provider.dispose(); }
    });

    it('retains both buckets rather than overwriting an existing ledger destination', async () => {
        await seed();
        const state = new DurableState(file);
        const ledger = DailyLedger.restore(state.globalBucket().get<DailyLedgerState | undefined>('dailyLedgerState', undefined));
        const ownerId = ledger.getTodayActive()[0].accountEmail;
        expect(ownerId).toMatch(/^acct-/);
        const gm = new GMTracker();
        gm.setCurrentAccount(first);
        await gm.fetchAll(server, []);
        calls.push(rawCall(2));
        await gm.fetchAll(server, [{ ...conversation(), title: 'Fixture' }]);
        expect(ledger.recordCallsDetailed(gm.getNewCallsSinceLastRecord().entries).added).toBe(1);
        const before = ledger.serialize();
        expect(Object.keys(before.accounts)).toHaveLength(2);
        ledger.rebindRestoredAccount(ownerId, first);
        expect(ledger.serialize()).toEqual(before);
        expect(ledger.getAccountActive(first)?.totalCalls).toBe(1);
        state.dispose();
    });

    function ideFixture() {
        const previous = getIdePanelHostBridge();
        const { workspaceFolders, onDidChangeWorkspaceFolders } = vscode.workspace;
        Object.assign(vscode.workspace, {
            workspaceFolders: [{ uri: { toString: () => conversation().workspaceUris[0] } }],
            onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
        });
        vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValue(server);
        vi.spyOn(tracker, 'fetchUserQuotaSummary').mockResolvedValue(null);
        vi.spyOn(tracker, 'fetchOrchestratorSettings').mockResolvedValue(null);
        vi.spyOn(tracker, 'getAllTrajectories').mockImplementation(async () => [conversation()]);
        vi.spyOn(tracker, 'getContextUsage').mockImplementation(usage);
        vi.spyOn(tracker, 'fetchTrajectorySteps').mockResolvedValue({ ok: true, steps: [], hasGaps: false });
        vi.spyOn(panel, 'isMonitorPanelVisible').mockReturnValue(true);
        const publish = vi.fn<(payload: panel.PanelPayload) => void>();
        vi.spyOn(panel, 'updateMonitorPanel').mockImplementation(source => {
            publish(typeof source === 'function' ? source() : source);
        });
        return {
            publish,
            start: () => {
                const memory = new InMemoryStateBucket();
                activate({ subscriptions: [], globalState: memory, workspaceState: memory,
                    extension: { packageJSON: { version: '2.0.0' } } } as unknown as vscode.ExtensionContext);
            },
            close: async () => {
                await deactivate();
                registerIdePanelHostBridge(previous);
                Object.assign(vscode.workspace, { workspaceFolders, onDidChangeWorkspaceFolders });
            },
        };
    }

    it('binds IDE GM and ledger before the first new call without a spurious account switch', async () => {
        const originalCost = await seed();
        calls.push(rawCall(2));
        const { start: launch, publish, close } = ideFixture();
        try {
            launch();
            const epoch = getWindowSelectionState().backendEpoch;
            await vi.waitFor(() => expect(publish.mock.calls.at(-1)?.[0].gmFullSummary?.totalCalls).toBe(2));
            const displayed = publish.mock.calls.at(-1)![0];
            expect(displayed.gmSummary?.totalCalls).toBe(2);
            expect(displayed.accountSnapshots).toHaveLength(1);
            expect(displayed.todayLedgerActive).toMatchObject([{ totalCalls: 2, totalEstimatedCost: expect.closeTo(originalCost * 2, 8) }]);
            expect(getWindowSelectionState().backendEpoch).toBe(epoch);
            expect(getBillingDaysMap()[first]).toBe(13);
            expect((await flushDurableState()).committed).toBe(true);
        } finally { await close(); }
        clearLiveAccountEmailsForTesting();
        const reopened = new DurableState(file);
        const saved = reopened.globalBucket().get<GMTrackerState | null>('gmTrackerState', null);
        expect(saved?.currentAccountEmail).toMatch(/^acct-/);
        expect(saved?.hasSwitchedAccount).not.toBe(true);
        expect(new Set(Object.values(saved?.callAccountMap ?? {}))).toEqual(new Set([saved?.currentAccountEmail]));
        const ledger = DailyLedger.restore(reopened.globalBucket().get<DailyLedgerState | undefined>('dailyLedgerState', undefined));
        expect(ledger.getTodayTotals()).toEqual({ totalCalls: 2, totalCost: expect.closeTo(originalCost * 2, 8) });
        reopened.dispose();
    });

    it.each(['pin', 'unpin', 'return', 'inspect and clear'])('fences stale IDE measurements during an in-flight %s', async action => {
        await seed();
        const fixture = ideFixture();
        const other = { ...conversation(), cascadeId: 'other', trajectoryId: 'other-revision', status: 'CASCADE_RUN_STATUS_IDLE' };
        vi.mocked(tracker.getAllTrajectories).mockResolvedValue([conversation(), other]);
        let nextReading = 4500;
        vi.mocked(tracker.getContextUsage).mockImplementation(async (_server, target) => ({
            ...await usage(), cascadeId: target.cascadeId, trajectoryId: target.trajectoryId, contextUsed: nextReading,
        }));
        const otherCall = rawCall(2);
        otherCall.chatModel!.chatStartMetadata = {
            createdAt: new Date().toISOString(), startStepIndex: 1, contextWindowMetadata: { estimatedTokensUsed: 95000 },
        };
        let release: (() => void) | undefined;
        const originalFetch = GMTracker.prototype.fetchAll;
        vi.spyOn(GMTracker.prototype, 'fetchAll').mockImplementationOnce(async function (this: GMTracker, ...args) {
            await new Promise<void>(resolve => { release = resolve; });
            return originalFetch.apply(this, args);
        });
        vi.spyOn(tracker, 'fetchTrajectoryGeneratorMetadataResult').mockImplementation(async (_server, id) => ({
            ok: true, metadata: id === 'other' ? [otherCall] : calls,
        }));
        const updates = vi.spyOn(StatusBarManager.prototype, 'update');
        try {
            fixture.start();
            const bridge = getIdePanelHostBridge();
            if (action === 'return') { bridge.selectPinnedConversation('main'); }
            await vi.waitFor(() => expect(release).toBeDefined());
            expect(updates.mock.calls.at(-1)?.[0]).toMatchObject({ cascadeId: 'main', contextUsed: 4500 });
            updates.mockClear();
            fixture.publish.mockClear();
            nextReading = 6800;
            if (action === 'inspect and clear') {
                bridge.inspectSwarmMember?.('other');
                bridge.refreshSelection?.();
                bridge.clearInspectedSwarmMember?.();
            } else {
                bridge.selectPinnedConversation('other');
                if (action !== 'pin') {
                    bridge.refreshSelection?.();
                    bridge.selectPinnedConversation(action === 'return' ? 'main' : null);
                }
            }
            bridge.refreshSelection?.();
            release!();
            const expected = action === 'pin' ? 'other' : 'main';
            await vi.waitFor(() => expect(fixture.publish.mock.calls.at(-1)?.[0].currentUsage?.cascadeId).toBe(expected));
            expect(fixture.publish.mock.calls.map(([payload]) => payload.currentUsage?.cascadeId)).toEqual([expected]);
            const readings = updates.mock.calls.map(([observed]) => [observed.cascadeId, observed.contextUsed]);
            expect(readings).not.toContainEqual(['main', 95000]);
            expect(readings).not.toContainEqual(['main', 4500]);
            expect(readings).toContainEqual([expected, action === 'pin' ? 95000 : 6800]);
        } finally {
            release?.();
            await fixture.close();
        }
    });
});

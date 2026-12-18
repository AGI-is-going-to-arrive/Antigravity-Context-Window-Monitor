import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityTracker, type ActivityTrackerState, type StepEvent } from '../src/activity';
import { buildRawStepFingerprint, projectStepEvent } from '../src/activity/helpers';
import { loadActivityHistory } from '../src/activity/persistence';
import {
    commitGeneration, digest, installationKey, loadGeneration, privateDirectory, readInstallationKey,
} from '../src/core/sharded-json-store';
import { mergeConversationCallsLossless, projectV1State, restoreV1Projection } from '../src/core/v2-state-projection';
import { DurableState, mergeDailyLedgerState3Way, mergeSettledEntries } from '../src/durable-state';
import { createTempDirTracker, InMemoryStateBucket } from './helpers/factories';

const activity = 'activityTrackerState';
const marker: StepEvent = {
    timestamp: '2026-01-02T03:04:05.123456789Z', icon: '❌', category: 'system', model: 'unknown',
    detail: 'error', durationMs: 0, stepIndex: 2, cascadeId: 'first', source: 'step', modelBasis: 'step',
};
const other = { ...marker, cascadeId: 'second' };
const forged = { ...marker, activityId: 'v2:' + 'a'.repeat(64), activityProof: 'b'.repeat(64) };

function history(...events: StepEvent[]) {
    const saved = new ActivityTracker().serialize();
    saved.summary.recentSteps = events;
    return saved;
}

function local(...events: StepEvent[]) {
    return ActivityTracker.restore(history(...events)).serialize();
}

const dirs = createTempDirTracker('acm-activity-conflict-');
const stores: DurableState[] = [];
let file: string;
let root: string;

function open(debounceMs = 0) {
    const state = new DurableState(file, { debounceMs });
    stores.push(state);
    return state;
}

function checkTimeline(...events: StepEvent[]) {
    const bucket = open().globalBucket();
    expect(loadActivityHistory(bucket).restored).toBe(true);
    const saved = bucket.get<ActivityTrackerState | null>(activity, null)!;
    const key = readInstallationKey(root);
    expect(saved.summary.recentSteps).toEqual(events.map(event => projectStepEvent(event, key)));
}

beforeEach(() => {
    const dir = dirs.make();
    file = join(dir, 'state-v1.json');
    root = join(dir, 'telemetry-v2');
});

afterEach(() => {
    for (const state of stores.splice(0)) { state.dispose(); }
    vi.restoreAllMocks();
    dirs.cleanup();
});

describe('activity identity across writers (#100)', () => {
    it.each([
        ['identical error', marker],
        ['different session', other],
        ['different step', { ...marker, stepIndex: 3 }],
    ] as const)('commits a concurrent %s and unrelated fields together', async (_, event) => {
        const first = open();
        const second = open(10_000);
        const pending = second.updateGlobalWithReceipt(activity, local(event));
        const preference = second.updateGlobalWithReceipt('languagePreference', 'zh');
        expect((await first.updateGlobalWithReceipt(activity, local(marker))).committed).toBe(true);
        expect(await second.flush()).toMatchObject({ committed: true, retryScheduled: false });
        expect((await pending).committed && (await preference).committed).toBe(true);
        expect(open().globalBucket().get('languagePreference', '')).toBe('zh');
        checkTimeline(...(event === marker ? [marker] : [marker, event]));
    });

    it.each(['reload', 'unrelated commit', 'reload while dirty'])('retains the unseen peer across %s', async mode => {
        const a = open(10_000);
        const b = open();
        expect(a.globalBucket().get(activity, null)).toBeNull();
        expect((await b.updateGlobalWithReceipt(activity, local(marker))).committed).toBe(true);
        const queued = mode === 'reload while dirty' ? a.updateGlobalWithReceipt(activity, local(other)) : undefined;
        if (mode === 'unrelated commit') {
            void a.updateGlobalWithReceipt('displayLanguage', 'both');
            expect((await a.flush()).committed).toBe(true);
        } else {
            expect(a.reloadIfChanged()).toBe(true);
        }
        const receipt = queued ?? a.updateGlobalWithReceipt(activity, local(other));
        expect((await a.flush()).committed).toBe(true);
        expect((await receipt).committed).toBe(true);
        checkTimeline(marker, other);
    });

    it('keeps the original base across reloads and preserves independent deep keys', async () => {
        const a = open();
        const b = open();
        await b.updateGlobalWithReceipt('customPricing', { peer: { price: 10 } });
        await b.updateGlobalWithReceipt(activity, local(marker));
        expect(a.reloadIfChanged()).toBe(true);
        await b.updateGlobalWithReceipt(activity, local(marker, other));
        expect(a.reloadIfChanged()).toBe(true);
        const third = { ...marker, cascadeId: 'third' };
        expect((await a.updateGlobalWithReceipt(activity, local(third))).committed).toBe(true);
        expect((await a.updateGlobalWithReceipt('customPricing', { local: { price: 5 } })).committed).toBe(true);
        expect(open().globalBucket().get('customPricing', null)).toEqual({ peer: { price: 10 }, local: { price: 5 } });
        checkTimeline(marker, other, third);
    });

    it('retains the peer across subsequent saves by a tracker that has not read the merged snapshot', async () => {
        const a = open();
        const b = open();
        const user: StepEvent = {
            ...marker, category: 'user', icon: '💬', model: '', detail: 'private', stepIndex: 1,
            stepFingerprint: buildRawStepFingerprint({
                type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: marker.timestamp },
            }, marker.cascadeId),
        };
        await b.updateGlobalWithReceipt(activity, local(user));
        expect((await a.updateGlobalWithReceipt(activity, local(marker))).committed).toBe(true);
        expect((await a.updateGlobalWithReceipt(activity, local(marker, other))).committed).toBe(true);
        checkTimeline(user, marker, other);
    });

    it('merges both timeline copies for a shared archival period', async () => {
        const archived = (event: StepEvent) => {
            const tracker = ActivityTracker.restore(history(event));
            tracker.archiveAndReset({ startTime: '2026-01-02T00:00:00Z', endTime: '2026-01-02T04:00:00Z' });
            return tracker.serialize();
        };
        const a = open(), b = open();
        expect((await a.updateGlobalWithReceipt(activity, archived(marker))).committed).toBe(true);
        expect((await b.updateGlobalWithReceipt(activity, archived(other))).committed).toBe(true);
        const archives = open().globalBucket().get<ActivityTrackerState | null>(activity, null)!.archives!;
        expect(archives).toHaveLength(1);
        const expected = [marker, other].map(event => projectStepEvent(event, readInstallationKey(root)));
        expect(archives[0].summary.recentSteps).toEqual(expected);
        expect(archives[0].recentSteps).toEqual(expected);
    });

    it('never strips contradictory credentials from a writer to make a conflict pass', async () => {
        const a = open();
        const b = open();
        await b.updateGlobalWithReceipt(activity, local(marker));
        const original = readFileSync(file);
        const mixed = { ...projectStepEvent(marker, readInstallationKey(root)), ...projectStepEvent(marker) };
        expect(await a.updateGlobalWithReceipt(activity, history(mixed))).toMatchObject({
            committed: false, errorCode: 'EUNSAFEPROJECTION', retryScheduled: false,
        });
        expect(readFileSync(file)).toEqual(original);
        checkTimeline(marker);
    });
});

describe('untrusted activity on startup (#100)', () => {
    it.each(['malformed', 'forged', 'archive'])('rejects %s v1 history before restore and preserves the source', async mode => {
        const bad = history(mode === 'forged' ? forged : { ...marker, detail: 'private' });
        if (mode === 'archive') {
            bad.summary.recentSteps = [marker];
            bad.archives = [{ startTime: marker.timestamp, endTime: marker.timestamp, summary: bad.summary, recentSteps: [forged] }];
        }
        const bytes = JSON.stringify({ version: 1, global: { [activity]: bad, displayLanguage: 'en' }, workspaces: {} });
        writeFileSync(file, bytes);
        const state = open();
        expect(loadActivityHistory(state.globalBucket()).writer).toBeUndefined();
        expect(state.globalBucket().get('displayLanguage', '')).toBe('en');
        expect(state.historyPublication.status).toBe('blocked');
        expect(await state.updateGlobalWithReceipt('displayLanguage', 'zh')).toMatchObject({
            committed: false, errorCode: 'EUNSAFEPROJECTION', retryScheduled: false,
        });
        expect((await state.updateGlobalWithReceipt(activity, local(other))).committed).toBe(false);
        expect(readFileSync(file, 'utf8')).toBe(bytes);
        expect(existsSync(join(root, 'manifest.json'))).toBe(false);
        expect(existsSync(join(root, 'v1-rollback.json.gz'))).toBe(false);
    });

    it.each(['malformed', 'forged'])('isolates %s old-writer input even after the legacy timeout', async mode => {
        const originalWriter = open();
        expect((await originalWriter.updateGlobalWithReceipt(activity, local(marker))).committed).toBe(true);
        const control = JSON.parse(readFileSync(file, 'utf8'));
        const before = loadGeneration(root)!;
        const shard = 'telemetry-v2/activity-recent.json';
        const rollback = readFileSync(join(root, 'v1-rollback.json.gz'));
        control.global[activity] = history(mode === 'forged' ? forged : { ...other, detail: 'private' });
        const bytes = JSON.stringify(control, null, 2);
        writeFileSync(file, bytes);
        expect(originalWriter.reloadIfChanged()).toBe(true);
        expect(loadActivityHistory(originalWriter.globalBucket()).writer).toBeUndefined();
        const reader = open();
        const fallback = new InMemoryStateBucket();
        await fallback.update(activity, local(other));
        expect(loadActivityHistory(reader.globalBucket(fallback)).writer).toBeUndefined();
        expect((await reader.updateGlobalWithReceipt(activity, local(other))).committed).toBe(false);
        expect((await reader.updateGlobalWithReceipt('languagePreference', 'zh')).committed).toBe(true);
        expect(readFileSync(file, 'utf8')).toBe(bytes);
        const future = Date.now() + 600_000;
        vi.spyOn(Date, 'now').mockReturnValue(future);
        const later = open();
        expect(loadActivityHistory(later.globalBucket()).writer).toBeUndefined();
        expect(later.globalBucket().get('languagePreference', '')).toBe('zh');
        expect((await later.updateGlobalWithReceipt('panelZoomLevel', 115)).committed).toBe(true);
        expect(readFileSync(file, 'utf8')).toBe(bytes);
        expect(loadGeneration(root)!.manifest.shardPaths[shard]).toBe(before.manifest.shardPaths[shard]);
        expect(readFileSync(join(root, 'v1-rollback.json.gz'))).toEqual(rollback);
        delete control.global[activity];
        writeFileSync(file, JSON.stringify(control));
        expect(later.reloadIfChanged()).toBe(true);
        expect(loadActivityHistory(later.globalBucket()).restored).toBe(true);
        checkTimeline(marker);
    });

    it('does not grant a checksummed generation with an invalid marker proof', async () => {
        privateDirectory(root);
        const fence = async () => {};
        const key = await installationKey(root, fence);
        const projected = projectV1State({ version: 1, global: { [activity]: history(marker) }, workspaces: {} }, key);
        const shard = projected.shards['telemetry-v2/activity-recent.json'] as {
            activityTrackerState: { summary: { recentSteps: { activityProof: string }[] } };
        };
        shard.activityTrackerState.summary.recentSteps[0].activityProof = forged.activityProof;
        await commitGeneration(root, null, projected, digest(''), {}, fence, () => {}, 0, undefined, '', digest(key));
        const state = open();
        expect(loadActivityHistory(state.globalBucket()).writer).toBeUndefined();
        expect(state.historyPublication.status).toBe('blocked');
        expect(() => restoreV1Projection(projected.control, projected.shards, key)).toThrow();
        expect((await state.updateGlobalWithReceipt(activity, local(other))).committed).toBe(false);
        expect(loadGeneration(root)!.receipt.generation).toBe(1);
    });
});

describe('cache creation counts across ledger writers', () => {
    const plain = { callId: 'first', modelKey: 'M', cacheCreationTokens: 10, inputTokens: 7, surface: 'app', workspace: '/first' };
    const split = { ...plain, cacheCreation5mTokens: 0, cacheCreation1hTokens: 8 };
    const second = { ...plain, callId: 'second', cacheCreation5mTokens: 4 };
    const bucket = (...recordedCalls: (typeof plain)[]) => ({
        accounts: { owner: { accountEmail: 'owner', recordedCalls } },
    });
    const settlement = { accountEmail: 'owner', settledAt: marker.timestamp, poolModelIds: ['M'] };

    it.each([true, false])('keeps measured zero and counts each lifetime once (split first: %s)', splitFirst => {
        const [left, right] = splitFirst ? [split, plain] : [plain, split];
        const merged = mergeDailyLedgerState3Way(undefined, bucket(left), bucket(right, second));
        expect(merged.accounts).toMatchObject({ owner: {
            totalCalls: 2, totalCacheCreation: 20, totalCacheCreation5m: 4, totalCacheCreation1h: 8,
            recordedCalls: [split, second],
            modelStats: { M: { cacheCreationTokens: 20, cacheCreation5mTokens: 4, cacheCreation1hTokens: 8 } },
            surfaceBreakdown: { app: { cacheCreationTokens: 20, cacheCreation5mTokens: 4, cacheCreation1hTokens: 8 } },
            workspaceBreakdown: { '/first': {
                cacheCreation5mTokens: 4, cacheCreation1hTokens: 8,
                bySurface: { app: { cacheCreation5mTokens: 4, cacheCreation1hTokens: 8 } },
            } },
        } });
    });

    it('subtracts represented calls before adding legacy model residuals to settlement', () => {
        const legacy = { ...settlement, settledCalls: [split], modelStats: {
            M: { calls: 2, cacheCreationTokens: 25, cacheCreation5mTokens: 6, cacheCreation1hTokens: 10 },
        } };
        expect(mergeSettledEntries([legacy], [{ ...settlement, settledCalls: [split, second] }])).toMatchObject([{
            totalCalls: 3, totalCacheCreation: 35, totalCacheCreation5m: 10, totalCacheCreation1h: 10,
            modelStats: { M: { cacheCreationTokens: 35, cacheCreation5mTokens: 10, cacheCreation1hTokens: 10 } },
            workspaceBreakdown: { __unattributed__: { cacheCreationTokens: 15, cacheCreation5mTokens: 6, cacheCreation1hTokens: 2 } },
        }]);
    });

    it('adds residual writes exactly once to an existing unattributed workspace and surface', () => {
        const call = { ...split, workspace: '__unattributed__', surface: 'unknown' };
        const old = { ...settlement, settledCalls: [call], modelStats: {
            M: { calls: 2, cacheCreationTokens: 25, cacheCreation5mTokens: 6, cacheCreation1hTokens: 10 },
        } };
        const expected = { calls: 2, cacheCreationTokens: 25, cacheCreation5mTokens: 6, cacheCreation1hTokens: 10 };
        expect(mergeSettledEntries([old], [{ ...settlement, settledCalls: [call] }])).toMatchObject([{
            workspaceBreakdown: { __unattributed__: { ...expected, bySurface: { unknown: expected } } },
        }]);
    });

    it('combines disjoint aggregate-only totals without double-counting matching GM rows', () => {
        const old = { ...settlement, totalCalls: 1, totalCacheCreation: 10 };
        expect(mergeSettledEntries(
            [{ ...old, recordedCallIds: ['a'], totalCacheCreation1h: 8 }],
            [{ ...old, recordedCallIds: ['b'], totalCacheCreation5m: 5, totalCacheCreation1h: 2 }],
        )).toMatchObject([{ totalCalls: 2, totalCacheCreation: 20, totalCacheCreation5m: 5, totalCacheCreation1h: 10 }]);
        const gm = { executionId: 'first', stepIndices: [2], cacheCreationTokens: 10 };
        expect(mergeConversationCallsLossless([
            { calls: [gm] }, { calls: [{ ...gm, cacheCreation5mTokens: 0, cacheCreation1hTokens: 8 }] },
        ])).toMatchObject([{ ...gm, cacheCreation5mTokens: 0, cacheCreation1hTokens: 8 }]);
    });

    it('round-trips a concurrent ledger rebuild through the existing v1 schema and v2 shards', async () => {
        const a = open(), b = open();
        const ledger = (...calls: (typeof plain)[]) => ({
            version: 1, dateKey: '2026-01-02', accounts: { '': { ...bucket(...calls).accounts.owner, accountEmail: '' } },
        });
        expect((await a.updateGlobalWithReceipt('dailyLedgerState', ledger(plain))).committed).toBe(true);
        expect((await b.updateGlobalWithReceipt('dailyLedgerState', ledger(split, second))).committed).toBe(true);
        expect(open().globalBucket().get('dailyLedgerState', null)).toMatchObject({
            version: 1, accounts: { '': {
                totalCacheCreation: 20, totalCacheCreation5m: 4, totalCacheCreation1h: 8, recordedCalls: [split, second],
            } },
        });
    });

    it('does not fabricate lifetime counts or retain incompatible evidence when a richer call wins', () => {
        const newer = { ...plain, inputTokens: 100, cacheCreationTokens: 3 };
        for (const old of [plain, split]) {
            const merged = mergeDailyLedgerState3Way(undefined, bucket(old), bucket(newer));
            expect(merged.accounts).toMatchObject({ owner: { totalCacheCreation: 3, totalInputTokens: 100 } });
            expect(JSON.stringify(merged)).not.toMatch(/cacheCreation(5m|1h)/i);
        }
    });
});

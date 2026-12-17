import { describe, expect, it, vi } from 'vitest';
import type { DurableStateCommitReceipt } from '../src/durable-state';
import {
    LIVENESS_HEARTBEAT_INTERVAL_MS, OFFLINE_GAP_MS, resolveCacheLagGraceMs, type QuotaCapPersistedState,
} from '../src/core/quota-cap-estimator';
import { countDistinctKnownAccounts, observeQuotaCapFromTelemetry, QuotaCapStateCoordinator } from '../src/core/quota-cap-runtime';

const start = Date.UTC(2026, 10, 27);
const key = { account: 'reader', pool: 'gemini', window: '5h' as const };
const initial = { ...key, observedAtMs: start, resetEpoch: start + 18_000_000, remainingFraction: 0.9 };

describe('Quota checkpoints', () => {
    it.each([1, 0.9, 0])('skips unchanged polls at fraction %s but persists the heartbeat and shutdown', fraction => {
        const coordinator = new QuotaCapStateCoordinator();
        const estimator = coordinator.estimator;
        const read = (offset: number) => estimator.recordObservation({
            ...initial, observedAtMs: start + offset, remainingFraction: fraction,
        });
        read(0);
        expect(coordinator.persistIfDirty()).toBe(true);
        const serialize = vi.spyOn(estimator, 'serialize');
        for (const offset of [5_000, 10_000, LIVENESS_HEARTBEAT_INTERVAL_MS - 1]) {
            read(offset);
            expect(coordinator.persistIfDirty()).toBe(false);
        }
        expect(serialize).not.toHaveBeenCalled();
        read(LIVENESS_HEARTBEAT_INTERVAL_MS);
        expect(coordinator.persistIfDirty()).toBe(true);
        read(LIVENESS_HEARTBEAT_INTERVAL_MS + 5_000);
        expect(coordinator.persistIfDirty()).toBe(false);
        expect(coordinator.checkpointForShutdown()).toBe(true);
        expect(estimator.getActiveCycle(key)?.lastObservedAtMs).toBe(start + LIVENESS_HEARTBEAT_INTERVAL_MS + 5_000);
        expect(coordinator.checkpointForShutdown()).toBe(false);
    });

    it('observes telemetry and reads panel and account data without cloning the history', () => {
        const coordinator = new QuotaCapStateCoordinator();
        const estimator = coordinator.estimator;
        const poll = (nowMs: number) => observeQuotaCapFromTelemetry({
            estimator, account: key.account, nowMs, configs: [{
                model: 'MODEL_PLACEHOLDER_M532', label: 'Gemini 4 Neon (High)',
                quotaInfo: { remainingFraction: 0.9, resetTime: new Date(initial.resetEpoch).toISOString() },
                supportsImages: true, allowedTiers: [], mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [],
            }],
        });
        expect(poll(start)).toBe(true);
        estimator.pinBaseline({ ...key, account: 'peer' }, { impliedCapUsd: 100 }, start);
        estimator.unpinBaseline({ ...key, account: 'removed' }, start);
        expect(coordinator.persistIfDirty()).toBe(true);
        const stored = estimator.serialize();
        const serialize = vi.spyOn(estimator, 'serialize');
        const clone = vi.spyOn(estimator, 'getActiveCycle');
        const parts = estimator.getSignatureParts();
        expect(poll(start + 5_000)).toBe(true);
        expect(coordinator.persistIfDirty()).toBe(false);
        expect(estimator.getSignatureParts()).toEqual(parts);
        expect(countDistinctKnownAccounts({ estimatorSeriesKeys: estimator.getKnownSeriesKeys() })).toBe(2);
        expect(countDistinctKnownAccounts({ estimatorState: stored })).toBe(2);
        expect(serialize).not.toHaveBeenCalled();
        expect(clone).not.toHaveBeenCalled();
    });

    it('keeps cached signature fields private and invalidates them on subsequent changes', () => {
        const estimator = new QuotaCapStateCoordinator().estimator;
        estimator.recordObservation(initial);
        estimator.unpinBaseline(key, start);
        const original = estimator.getSignatureParts();
        const edit = estimator.getSignatureParts();
        edit[0].length = 0;
        edit[3][0][1]++;
        expect(estimator.getSignatureParts()).toEqual(original);
        estimator.recordObservation({ ...initial, remainingFraction: 0.8 });
        const changed = estimator.getSignatureParts();
        expect(changed[0]).not.toEqual(original[0]);
        estimator.pinBaseline(key, { impliedCapUsd: 100 }, start);
        const pinned = estimator.getSignatureParts();
        expect(pinned[2]).toHaveLength(1);
        expect(pinned[3]).toEqual([]);
        estimator.restore();
        expect(estimator.getSignatureParts()).toEqual([[], [], [], []]);
    });

    it('tracks same-timestamp call growth and expiry, and isolates returned snapshots', () => {
        const coordinator = new QuotaCapStateCoordinator();
        const estimator = coordinator.estimator;
        const observe = (costUsd: number) => estimator.observe({
            ...initial, calls: [{ callId: 'sample', timestampMs: start, costUsd }],
        })!;
        estimator.recordObservation(initial);
        const first = observe(1);
        expect(coordinator.persistIfDirty()).toBe(true);
        first.ledgerEntries['call:sample'].costUsd = 90;
        expect(estimator.getActiveCycle(key)?.ledgerEntries['call:sample'].costUsd).toBe(1);
        observe(2);
        expect(coordinator.persistIfDirty()).toBe(true);
        observe(2);
        expect(coordinator.persistIfDirty()).toBe(false);
        estimator.recordObservation({ ...initial, observedAtMs: start + 11 * 60_000 });
        expect(coordinator.persistIfDirty()).toBe(true);
        expect(estimator.getActiveCycle(key)?.ledgerEntries).toEqual({});
    });

    it('invalidates an empty pending set on insertion, restoration and expiry', () => {
        const coordinator = new QuotaCapStateCoordinator();
        const estimator = coordinator.estimator;
        const tick = (delta: number) => estimator.recordObservation({ ...initial, observedAtMs: start + delta });
        tick(0);
        tick(1);
        tick(2);
        const empty = estimator.serialize();
        const add = (callId: string, delta: number) => estimator.recordObservation({
            ...initial, observedAtMs: start + delta,
            calls: [{ callId, timestampMs: start + delta, costUsd: 0.5 }],
        });
        add('first', 100);
        const pending = estimator.serialize();
        const ids = () => Object.keys(estimator.getActiveCycle(key)!.ledgerEntries);
        expect(ids()).toEqual(['call:first']);
        estimator.restore(empty);
        tick(5);
        expect(ids()).toEqual([]);
        estimator.restore(pending);
        tick(600_100);
        expect(ids()).toEqual(['call:first']);
        tick(600_101);
        expect(ids()).toEqual([]);
        add('second', 601_000);
        expect(ids()).toEqual(['call:second']);
        tick(1_201_001);
        expect(ids()).toEqual([]);
    });

    it('tracks pin rollback, tombstones, settlement and restoration', () => {
        const coordinator = new QuotaCapStateCoordinator();
        const estimator = coordinator.estimator;
        estimator.recordObservation(initial);
        const state = estimator.serialize();
        expect(coordinator.persistIfDirty()).toBe(true);
        const snapshot = estimator.getPinSnapshot(key);
        estimator.pinBaseline(key, { impliedCapUsd: 80 }, start);
        expect(coordinator.persistIfDirty()).toBe(true);
        estimator.restorePinSnapshot(snapshot);
        expect(coordinator.persistIfDirty()).toBe(true);
        expect(estimator.unpinBaseline(key, start)).toBe(false);
        expect(coordinator.persistIfDirty()).toBe(true);
        estimator.settleCycle(key, start + 10_000);
        expect(coordinator.persistIfDirty()).toBe(true);
        estimator.restore(state);
        expect(coordinator.persistIfDirty()).toBe(true);
        estimator.restore(state);
        expect(coordinator.persistIfDirty()).toBe(false);
    });

    it('does not overwrite newer observations when an earlier write completes', async () => {
        const coordinator = new QuotaCapStateCoordinator();
        const estimator = coordinator.estimator;
        estimator.recordObservation(initial);
        const original = estimator.serialize();
        const store = { updateQuotaCapState: async () => original };
        expect(coordinator.persistIfDirty(store)).toBe(true);
        estimator.recordObservation({ ...initial, remainingFraction: 0.8 });
        await Promise.resolve();
        expect(estimator.getActiveCycle(key)?.monotonicFraction).toBe(0.8);
        expect(coordinator.persistIfDirty()).toBe(true);
    });
});

const ok: DurableStateCommitReceipt = { committed: true, revision: 1, pendingRevision: 1, status: 'committed', retryScheduled: false };
const failed: DurableStateCommitReceipt = { ...ok, committed: false, status: 'failed' };
const peer = { ...key, account: 'peer' };

describe('Quota write ordering', () => {
    it('keeps a transition to an untouched window while its previous epoch is committing', async () => {
        const c = new QuotaCapStateCoordinator();
        c.estimator.recordObservation(initial);
        const sent = c.estimator.serialize();
        const writer = { updateQuotaCapState: async () => sent };
        c.persistIfDirty(writer);
        c.estimator.recordObservation({ ...initial, resetEpoch: null, remainingFraction: 1, observedAtMs: start + 61_000 });
        expect(c.estimator.getActiveCycle(key)?.resetEpoch).toBeNull();
        await Promise.resolve();
        expect(c.estimator.getActiveCycle(key)?.resetEpoch).toBeNull();
        expect(c.persistIfDirty()).toBe(true);
    });

    it.each(['receipt', 'reject'])('rolls back a failed pin (%s) despite a later successful flush, keeping peer pins', async kind => {
        const c = new QuotaCapStateCoordinator();
        const previous = c.estimator.getPinSnapshot(key);
        c.estimator.pinBaseline(key, { impliedCapUsd: 30 }, start);
        const staged = c.estimator.serialize();
        staged.pinnedBaselines['peer|gemini|5h'] = { impliedCapUsd: 20, pinnedAtMs: start };
        const store = {
            updateQuotaCapStateWithReceipt: async () => {
                if (kind === 'reject') { throw Error('failed write'); }
                return { state: staged, receipt: failed };
            },
            flush: async () => ok,
            getQuotaCapState: () => staged,
            updateQuotaCapState: async () => staged,
        };
        expect((await c.persistAndFlush(store, previous)).committed).toBe(false);
        expect(c.estimator.getPinnedBaseline(key)).toBeNull();
        expect(c.estimator.getPinnedBaseline(peer)?.impliedCapUsd).toBe(20);
    });

    it('does not resurrect expired pending rows when a peer added another call', () => {
        const c = new QuotaCapStateCoordinator();
        const e = c.estimator;
        e.recordObservation(initial);
        e.recordObservation({ ...initial, calls: [{ callId: 'expired', timestampMs: start, costUsd: 1 }] });
        const other = new QuotaCapStateCoordinator();
        other.estimator.restore(e.serialize());
        c.persistIfDirty();
        other.estimator.recordObservation({ ...initial, observedAtMs: start + 1, calls: [{ callId: 'live', timestampMs: start + 1, costUsd: 2 }] });
        e.recordObservation({ ...initial, observedAtMs: start + resolveCacheLagGraceMs('5h') + 1 });
        c.reconcileFromDurableState({ getQuotaCapState: () => other.estimator.serialize() });
        expect(Object.keys(e.getActiveCycle(key)!.ledgerEntries)).toEqual(['call:live']);
        expect(c.persistIfDirty()).toBe(true);
    });

    it.each(['reject', 'receipt', 'shutdown'])('retries an uncommitted checkpoint on %s', async kind => {
        const c = new QuotaCapStateCoordinator();
        c.estimator.recordObservation(initial);
        const store = {
            updateQuotaCapState: async () => {
                if (kind === 'receipt') { return c.estimator.serialize(); }
                throw Error('offline');
            },
            updateQuotaCapStateWithReceipt: kind === 'receipt' ? async () => ({ state: c.estimator.serialize(), receipt: failed }) : undefined,
        };
        expect(c.persistIfDirty(store)).toBe(true);
        expect(c.persistIfDirty(store)).toBe(false);
        await Promise.resolve();
        await Promise.resolve();
        const retry = { updateQuotaCapState: vi.fn(async () => c.estimator.serialize()) };
        expect(kind === 'shutdown' ? c.checkpointForShutdown(retry) : c.persistIfDirty(retry)).toBe(true);
        expect(retry.updateQuotaCapState).toHaveBeenCalledWith(c.estimator.serialize());
        expect(c.persistIfDirty()).toBe(false);
    });

    it('keeps local edits dirty after reconciling a peer snapshot', () => {
        const c = new QuotaCapStateCoordinator();
        const other = new QuotaCapStateCoordinator();
        c.estimator.recordObservation(initial);
        other.estimator.pinBaseline(peer, { impliedCapUsd: 20 }, start);
        c.reconcileFromDurableState({ getQuotaCapState: () => other.estimator.serialize() });
        expect(c.estimator.getPinnedBaseline(peer)?.impliedCapUsd).toBe(20);
        expect(c.estimator.getActiveCycle(key)?.monotonicFraction).toBe(0.9);
        expect(c.persistIfDirty()).toBe(true);
        expect(c.persistIfDirty()).toBe(false);
    });

    it('ignores an old completion after a newer checkpoint with identical local content', async () => {
        const c = new QuotaCapStateCoordinator();
        c.estimator.recordObservation(initial);
        const stale = c.estimator.serialize();
        const pending = Promise.withResolvers<QuotaCapPersistedState>();
        c.persistIfDirty({ updateQuotaCapState: () => pending.promise });
        c.estimator.restore();
        expect(c.persistIfDirty()).toBe(true);
        c.estimator.restore(stale);
        const latest = c.estimator.serialize();
        stale.pinnedBaselines['peer|gemini|5h'] = { impliedCapUsd: 20, pinnedAtMs: start };
        c.persistIfDirty({ updateQuotaCapState: async () => latest });
        await Promise.resolve();
        pending.resolve(stale);
        await pending.promise;
        expect(c.estimator.getPinnedBaseline(peer)).toBeNull();
    });

    it('keeps a reset during a pin flush and imports unrelated peer pins', async () => {
        const c = new QuotaCapStateCoordinator();
        c.estimator.recordObservation(initial);
        c.estimator.pinBaseline(key, { impliedCapUsd: 30 }, start);
        const merged = c.estimator.serialize();
        merged.pinnedBaselines['peer|gemini|5h'] = { impliedCapUsd: 20, pinnedAtMs: start };
        const store = {
            updateQuotaCapStateWithReceipt: async () => ({ state: merged, receipt: ok }),
            flush: async () => {
                c.estimator.recordObservation({ ...initial, observedAtMs: start + 1, remainingFraction: 1, resetEpoch: initial.resetEpoch + 60_001 });
                return ok;
            },
            getQuotaCapState: () => merged,
            updateQuotaCapState: async () => merged,
        };
        expect((await c.persistAndFlush(store)).committed).toBe(true);
        expect(c.estimator.getPinnedBaseline(peer)?.impliedCapUsd).toBe(20);
        expect(c.estimator.getActiveCycle(key)?.resetEpoch).toBe(initial.resetEpoch + 60_001);
        expect(c.persistIfDirty()).toBe(true);
    });
});

describe('Quota boundaries', () => {
    it('counts distinct accounts containing a pipe in either source of series keys', () => {
        const e = new QuotaCapStateCoordinator().estimator;
        for (const account of ['reader|one@example.invalid', 'reader|two@example.invalid']) {
            e.recordObservation({ ...initial, account });
        }
        expect(countDistinctKnownAccounts({ estimatorSeriesKeys: e.getKnownSeriesKeys() })).toBe(2);
        expect(countDistinctKnownAccounts({ estimatorState: e.serialize() })).toBe(2);
    });

    it.each(['5h', '7d'] as const)('pairs pending at the exact %s deadline, expiring only older rows after a snapshot swap', window => {
        const c = new QuotaCapStateCoordinator();
        const e = c.estimator;
        const reading = { ...initial, window };
        e.recordObservation(reading);
        const empty = e.serialize();
        const call = { callId: 'shared', timestampMs: start, costUsd: 1 };
        e.recordObservation({ ...reading, calls: [call, { ...call, callId: 'later', timestampMs: start + 1, costUsd: 2 }], observedAtMs: start + 1 });
        const pending = e.serialize();
        e.restore(empty);
        e.recordObservation(reading);
        e.recordObservation({ ...reading, account: peer.account, remainingFraction: 1, isFreshReset: true });
        e.recordObservation({ ...reading, account: peer.account, calls: [call] });
        expect(e.getActiveCycle({ ...peer, window })?.pairedCostUsd).toBe(1);
        expect(countDistinctKnownAccounts({ estimatorSeriesKeys: e.getKnownSeriesKeys() })).toBe(2);
        e.restore(pending);
        expect(countDistinctKnownAccounts({ estimatorSeriesKeys: e.getKnownSeriesKeys() })).toBe(1);
        expect(e.getActiveCycle({ ...peer, window })).toBeNull();
        e.recordObservation({ ...reading, observedAtMs: start + resolveCacheLagGraceMs(window) + 1, remainingFraction: 0.8 });
        const cycle = e.getActiveCycle({ ...key, window })!;
        expect(cycle.pairedCostUsd).toBe(2);
        expect(Object.keys(cycle.ledgerEntries)).toEqual(['call:later']);
        expect(c.persistIfDirty()).toBe(true);
    });

    it.each([0, 1])('distinguishes jitter, stale epochs, and a rollover at the offline threshold + %i ms', extra => {
        const c = new QuotaCapStateCoordinator();
        const e = c.estimator;
        e.recordObservation(initial);
        e.recordObservation({ ...initial, resetEpoch: initial.resetEpoch + 60_000, remainingFraction: 1 });
        expect(e.getActiveCycle(key)?.monotonicFraction).toBe(0.9);
        c.persistIfDirty();
        e.recordObservation({ ...initial, observedAtMs: start + 1, resetEpoch: initial.resetEpoch - 1, remainingFraction: 0 });
        expect(c.persistIfDirty()).toBe(false);
        e.recordObservation({ ...initial, observedAtMs: start + OFFLINE_GAP_MS + extra, resetEpoch: initial.resetEpoch + 120_001, remainingFraction: 1 });
        expect(e.getActiveCycle(key)?.anchoredFromFreshReset).toBe(extra === 0);
        expect(c.persistIfDirty()).toBe(true);
    });

    it('deduplicates unseen calls inside a mixed batch and retains same-id pending price corrections', () => {
        const c = new QuotaCapStateCoordinator();
        const e = c.estimator;
        e.recordObservation(initial);
        const first = { callId: 'a', timestampMs: start, costUsd: 1 };
        const second = { ...first, callId: 'b', costUsd: 2 };
        e.recordObservation({ ...initial, calls: [first] });
        e.recordObservation({ ...initial, calls: [first, second, second] });
        expect(e.getActiveCycle(key)?.seenCallIds).toEqual(['a', 'b']);
        expect(c.persistIfDirty()).toBe(true);
        e.recordObservation({ ...initial, calls: [first, { ...second, isPriced: false }] });
        expect(c.persistIfDirty()).toBe(true);
        e.recordObservation({ ...initial, calls: [first, second] });
        expect(c.persistIfDirty()).toBe(true);
        e.recordObservation({ ...initial, calls: [first, second], remainingFraction: 0.8 });
        expect(e.getActiveCycle(key)?.pairedCostUsd).toBe(3);
        expect(c.persistIfDirty()).toBe(true);
        const checkpoint = e.serialize();
        e.recordObservation({ ...initial, remainingFraction: 0.7 });
        e.restore(checkpoint);
        expect(c.persistIfDirty()).toBe(false);
    });
});

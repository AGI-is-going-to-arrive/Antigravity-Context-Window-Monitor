import { describe, expect, it, vi } from 'vitest';
import { LIVENESS_HEARTBEAT_INTERVAL_MS } from '../src/core/quota-cap-estimator';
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

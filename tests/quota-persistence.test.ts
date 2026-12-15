import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { LIVENESS_HEARTBEAT_INTERVAL_MS, QuotaCapEstimator } from '../src/core/quota-cap-estimator';
import { QuotaCapStateCoordinator } from '../src/core/quota-cap-runtime';
import { loadGeneration } from '../src/core/sharded-json-store';
import { clearLiveAccountEmailsForTesting, DurableState } from '../src/durable-state';

const start = Date.UTC(2026, 10, 27, 1);
const resetEpoch = start + 18_000_000;
const key = { account: 'quota@fixture.invalid', pool: 'gemini', window: '5h' as const };
const writers: DurableState[] = [];
let dir: string | undefined;
function open() {
    dir ??= mkdtempSync(join(tmpdir(), 'acm-quota-'));
    const store = new DurableState(join(dir, 'state-v1.json'), { debounceMs: 0, maxRetryAttempts: 0 });
    writers.push(store);
    return store;
}
afterEach(() => {
    for (const writer of writers.splice(0)) { writer.dispose(); }
    if (dir) { rmSync(dir, { recursive: true, force: true }); }
    dir = undefined;
    clearLiveAccountEmailsForTesting();
});

it('checkpoints staggered quota heartbeats together without advancing a disconnected pool', async () => {
    const store = open();
    const coordinator = new QuotaCapStateCoordinator(store);
    const read = (pool: string, offset: number) => coordinator.estimator.observe({
        ...key, pool, resetEpoch, remainingFraction: 0.9, observedAtMs: start + offset,
    });
    read('first', 0);
    read('second', 40_000);
    read('offline', 0);
    expect(coordinator.persistIfDirty(store)).toBe(true);
    expect((await store.flush()).committed).toBe(true);
    const tick = LIVENESS_HEARTBEAT_INTERVAL_MS;
    read('first', tick);
    read('second', tick);
    expect(coordinator.persistIfDirty(store)).toBe(true);
    expect((await store.flush()).committed).toBe(true);
    read('second', tick + 40_000);
    expect(coordinator.persistIfDirty(store)).toBe(false);
    const saved = open().getQuotaCapState().activeCycles;
    expect(saved[key.account + '|second|5h'].lastObservedAtMs).toBe(start + tick);
    expect(saved[key.account + '|offline|5h'].lastObservedAtMs).toBe(start);
    expect(coordinator.checkpointForShutdown(store)).toBe(true);
    expect((await store.flush()).committed).toBe(true);
    expect(open().getQuotaCapState().activeCycles[key.account + '|second|5h'].lastObservedAtMs).toBe(start + tick + 40_000);
});

it('reuses large call ledgers during runway and heartbeat writes without losing a peer reset', async () => {
    const writer = open();
    const estimator = new QuotaCapEstimator();
    const calls = Array.from({ length: 800 }, (_, i) => ({
        callId: 'quota-fixture-execution-id-0123456789abcdef-' + i, timestampMs: start + i,
        inputTokens: 2000, outputTokens: 100, costUsd: 0.01, isPriced: true,
    }));
    for (const pool of ['gemini', 'archived']) {
        estimator.observe({ ...key, pool, resetEpoch, remainingFraction: 1, observedAtMs: start, isFreshReset: true });
        estimator.observe({ ...key, pool, resetEpoch, remainingFraction: 0.8, observedAtMs: start + 1_000, calls });
    }
    estimator.settleCycle({ ...key, pool: 'archived' }, start + 2_000);
    const small = { ...key, pool: 'small' };
    estimator.observe({ ...small, resetEpoch, remainingFraction: 1, observedAtMs: start });
    expect((await writer.updateGlobalWithReceipt('quotaCapState', estimator.serialize())).committed).toBe(true);
    const root = join(dir!, 'telemetry-v2');
    const parts = () => Object.entries(loadGeneration(root)!.manifest.shardPaths)
        .filter(([name]) => name.startsWith('telemetry-v2/quota-details/')).map(([, path]) => path).sort();
    const initial = parts();
    expect(initial).toHaveLength(2);
    const peer = open();
    const before = peer.getQuotaCapState();
    const heartbeat = QuotaCapEstimator.deserialize(before);
    heartbeat.observe({ ...key, resetEpoch, remainingFraction: 0.8,
        observedAtMs: start + 1_000 + LIVENESS_HEARTBEAT_INTERVAL_MS });
    estimator.observe({ ...small, resetEpoch: resetEpoch + 18_000_000, remainingFraction: 1, observedAtMs: resetEpoch });
    expect((await writer.updateGlobalWithReceipt('quotaCapState', estimator.serialize())).committed).toBe(true);
    expect((await peer.updateGlobalWithReceipt('quotaCapState', heartbeat.serialize())).committed).toBe(true);
    expect((await peer.updateGlobalWithReceipt('quotaRunwayState', { version: 1, pools: {} })).committed).toBe(true);
    expect(parts()).toEqual(initial);
    const reopened = open().getQuotaCapState();
    expect(reopened.activeCycles[key.account + '|small|5h'].resetEpoch).toBe(resetEpoch + 18_000_000);
    expect(reopened.activeCycles[key.account + '|gemini|5h']).toEqual(heartbeat.getActiveCycle(key));
    expect(reopened.settledCycles).toEqual(before.settledCycles);
    const file = join(root, initial[0]);
    const bytes = readFileSync(file);
    expect(bytes.includes(key.account)).toBe(false);
    writeFileSync(file, 'corrupt');
    expect(open).toThrow();
    writeFileSync(file, bytes);
    expect(open().getQuotaCapState()).toEqual(reopened);
});

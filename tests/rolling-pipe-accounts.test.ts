import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { DurableState } from '../src/durable-state';
import { loadGeneration } from '../src/core/sharded-json-store';
import { clearLiveAccountEmailsForTesting } from '../src/core/v2-state-projection';
import { QuotaRunwayTracker, type SerializedQuotaRunwayState } from '../src/quota-runway';

const start = Date.UTC(2026, 10, 18, 12);
const end = start + 600_000;
const reset = start + 18_000_000;
const accounts = ['same|tag@pipe.invalid', 'same|5h|tag@pipe.invalid'];
const pool = 'gemini|5h|tier';

afterEach(clearLiveAccountEmailsForTesting);

it('forecasts pipe owners separately, including a literal separator in the address and pool', () => {
    const t = new QuotaRunwayTracker();
    for (const [i, account] of accounts.entries()) {
        t.record(pool, 1, start, reset, account.toUpperCase());
        t.record(pool, 0.9 - i * 0.1, end, reset, account);
    }
    const restored = QuotaRunwayTracker.deserialize(t.serialize());
    expect(restored.getPoolHistory('tag@pipe.invalid|5h|' + pool, 'same')).toBeNull();
    for (const [i, account] of accounts.entries()) {
        const all = restored.estimateAll(end, { account });
        expect(Object.keys(all)).toEqual([pool]);
        expect(all[pool].burnRatePctPerHour).toBeCloseTo(60 * (i + 1));
    }
});

it('retains exact legacy and ordinary keys and rejects non-email pipe owners', () => {
    const t = new QuotaRunwayTracker();
    t.record(pool, 0.8, start, reset, 'plain@example.test');
    t.record('gemini', 0.6, start, reset);
    for (const owner of ['default', 'unverified_cli', 'bad|id', 'pipe|@bad..host', 'a@b|c.test',
        '.bad|tag@pipe.invalid', 'a|b@@pipe.invalid', 'a|b@-bad.invalid', 'a|b c@pipe.invalid']) {
        t.record('gemini', 0.4, start, reset, owner);
    }
    expect(Object.keys(t.serialize().pools).sort()).toEqual(['gemini', 'plain@example.test|5h|' + pool]);
    expect(t.getPoolHistory('gemini')?.samples[0].remainingFraction).toBe(0.6);
    expect(t.getPoolHistory('gemini', accounts[0])).toBeNull();
});

it('stores only the original account HMAC and rebinds cold pools without leaking owner fragments', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acm-rolling-pipe-'));
    const open = () => new DurableState(join(dir, 'state-v1.json'), { debounceMs: 0, maxRetryAttempts: 0 });
    let store: DurableState | undefined;
    try {
        const t = new QuotaRunwayTracker();
        accounts.forEach((a, i) => t.record(pool, 1 - i * 0.2, start, reset, a));
        store = open();
        expect((await store.updateGlobalWithReceipt('quotaRunwayState', t.serialize())).committed).toBe(true);
        store.dispose();
        const generation = loadGeneration(join(dir, 'telemetry-v2'))!;
        const persisted = readFileSync(join(dir, 'state-v1.json'), 'utf8') + JSON.stringify(generation.shards);
        expect(persisted).not.toMatch(/pipe\.invalid|same%7c|tag@/i);
        const read = (s: DurableState) => s.globalBucket().get<SerializedQuotaRunwayState | null>('quotaRunwayState', null)!;
        store = open();
        expect(QuotaRunwayTracker.deserialize(read(store)).getPoolHistory(pool, accounts[0])).not.toBeNull();
        store.dispose();
        clearLiveAccountEmailsForTesting();
        store = open();
        const saved = read(store);
        const restored = QuotaRunwayTracker.deserialize(saved);
        for (const [i, account] of accounts.entries()) {
            expect(restored.getPoolHistory(pool, account)).toBeNull();
            const id = store.restoredAccountId(account, restored);
            expect(Object.keys(saved.pools)).toContain(id + '|5h|' + pool);
            restored.mergeFrom(saved);
            expect(restored.getPoolHistory(pool, account)?.samples.map(s => s.remainingFraction)).toEqual([1 - i * 0.2]);
        }
        expect(Object.keys(restored.serialize().pools)).toHaveLength(2);
    } finally {
        store?.dispose();
        rmSync(dir, { recursive: true, force: true });
    }
});

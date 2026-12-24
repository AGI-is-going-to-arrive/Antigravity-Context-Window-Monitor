import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DurableState } from '../src/durable-state';
import { QuotaCapEstimator, parseQuotaCapSeriesKey } from '../src/core/quota-cap-estimator';
import { loadGeneration } from '../src/core/sharded-json-store';
import {
    clearLiveAccountEmailsForTesting, computeAccountHmacId, getLiveAccountEmails,
    projectV1State, registerLiveAccountEmail, registerLiveAccountEmailsFromValue, restoreV1Projection,
} from '../src/core/v2-state-projection';
import { buildWeeklyQuotaSeriesKey } from '../src/quota-runway';

const accounts = ['same|one@pipe.invalid', 'same|two@pipe.invalid'];
const key = Buffer.alloc(32, 17);
const now = Date.UTC(2026, 10, 20, 10);
const resetEpoch = now + 18_000_000;
const owner = (email: string) => computeAccountHmacId(email, key);

describe('v2 composite account projection', () => {
    afterEach(() => clearLiveAccountEmailsForTesting());

    it('redacts both suffixes in real shards and restores independent cap cycles on reopen', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'acm-pipe-accounts-'));
        const state = join(dir, 'state-v1.json');
        const root = join(dir, 'telemetry-v2');
        let store: DurableState | undefined;
        try {
            const estimator = new QuotaCapEstimator();
            accounts.forEach((account, i) => estimator.observe({
                account, pool: 'gemini', window: '5h', resetEpoch, remainingFraction: 0.9 - i * 0.1, observedAtMs: now + i,
            }));
            const expected = estimator.serialize().activeCycles;
            expect(Object.keys(expected)).toHaveLength(2);
            store = new DurableState(state, { debounceMs: 0, maxRetryAttempts: 0 });
            expect((await store.updateQuotaCapStateWithReceipt(estimator.serialize())).receipt.committed).toBe(true);
            store.dispose();
            store = undefined;
            const generation = loadGeneration(root)!;
            const files = [state, ...Object.values(generation.manifest.shardPaths).map(path => join(root, path))];
            expect.soft(files.some(file => readFileSync(file).includes('@pipe.invalid'))).toBe(false);
            expect.soft(getLiveAccountEmails()).toEqual(expect.arrayContaining(accounts));
            clearLiveAccountEmailsForTesting();
            accounts.forEach(registerLiveAccountEmail);
            store = new DurableState(state, { debounceMs: 0, maxRetryAttempts: 0 });
            const restored = store.getQuotaCapState().activeCycles;
            expect(Object.keys(expected).filter(id => restored[id])).toHaveLength(2);
            expect(restored).toEqual(expected);
        } finally {
            store?.dispose();
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('preserves cap suffixes, GM cutoffs, weekly keys and pool names without storing emails', () => {
        const email = 'left|middle|right@pipe.invalid';
        const cap = email + '|premium|7d';
        const weeklyKey = { account: email, pool: 'custom|tier', window: 'custom' as const, resetEpoch };
        const seriesKey = buildWeeklyQuotaSeriesKey(weeklyKey);
        const weekly = { [seriesKey]: { key: weeklyKey, seriesKey, buckets: [] } };
        const gmKey = email + '|MODEL|variant';
        const quotaCapState = {
            version: 1,
            activeCycles: { [cap]: { resetEpoch }, [email + '|gemini|5h|2026-11-20T00:00:00Z']: {} },
            settledCycles: { [email + '|premium|weekly']: [] },
            pinnedBaselines: { [cap]: { capUsd: 12, label: '' } },
            unpinnedTombstones: { [email + '|gemini|5h']: now },
        };
        const global = {
            quotaCapState, quotaRunwayWeeklyBuckets: weekly,
            quotaRunwayState: { version: 1, pools: { gemini: { poolKey: 'gemini' } }, weeklyBuckets: weekly },
            gmTrackerState: { version: 1, summary: { conversations: [], latestTokenBreakdown: [], contextGrowth: [], modelBreakdown: {} },
                exactArchivedAccountModels: [gmKey], archivedAccountModelCutoffs: { [gmKey]: '2026-11-20T00:00:00Z' } },
        };
        expect(parseQuotaCapSeriesKey(cap)?.account).toBe(email);
        registerLiveAccountEmailsFromValue(quotaCapState);
        expect(getLiveAccountEmails()).toEqual([email]);
        const projected = projectV1State({ version: 1, global, workspaces: {} }, key);
        expect(JSON.stringify(projected)).not.toContain('@pipe.invalid');
        expect(JSON.stringify(projected.shards)).toContain(owner(email) + '|custom|tier|custom|' + resetEpoch);
        expect(JSON.stringify(projected.shards)).toContain(owner(email) + '|MODEL|variant');
        const restored = restoreV1Projection(projected.control, projected.shards, key);
        expect(restored.global).toMatchObject({
            quotaCapState, quotaRunwayWeeklyBuckets: weekly, quotaRunwayState: global.quotaRunwayState,
            gmTrackerState: { exactArchivedAccountModels: [gmKey], archivedAccountModelCutoffs: { [gmKey]: '2026-11-20T00:00:00Z' } },
        });
    });

    it('only folds an identical auxiliary weekly map and restores independent copies', () => {
        const series = { account: accounts[0], pool: 'gemini', window: '7d' as const, resetEpoch };
        const id = buildWeeklyQuotaSeriesKey(series);
        const weekly = { [id]: { key: series, seriesKey: id, buckets: [] } };
        const runway = { version: 1, pools: {}, weeklyBuckets: weekly };
        const project = (extra: object) => projectV1State({
            version: 1, workspaces: {}, global: { quotaRunwayState: runway, ...extra },
        }, key);
        const shard = 'telemetry-v2/quota-history.json';
        registerLiveAccountEmail(accounts[0]);
        const image = project({ quotaRunwayWeeklyBuckets: structuredClone(weekly) });
        expect(image.shards[shard]).not.toHaveProperty('quotaRunwayWeeklyBuckets');
        expect(image.shards[shard]).toHaveProperty('quotaRunwayState.weeklyBuckets');
        expect(image.rollback.global).toHaveProperty('quotaRunwayWeeklyBuckets');
        const read = (p: typeof image) => restoreV1Projection(p.control, p.shards, key).global;
        const restored = read(image) as { quotaRunwayState: typeof runway; quotaRunwayWeeklyBuckets: typeof weekly };
        expect(restored.quotaRunwayWeeklyBuckets).toEqual(weekly);
        expect(restored.quotaRunwayWeeklyBuckets[id]).not.toBe(restored.quotaRunwayState.weeklyBuckets[id]);
        expect(read(project({}))).not.toHaveProperty('quotaRunwayWeeklyBuckets');
        const other = { [id]: { ...weekly[id], observationCount: 2 } };
        const distinct = project({ quotaRunwayWeeklyBuckets: other });
        expect(read(distinct)).toMatchObject({ quotaRunwayWeeklyBuckets: other, quotaRunwayState: runway });
        expect(() => restoreV1Projection(image.control, distinct.shards, key)).toThrow();
        expect(() => restoreV1Projection(image.control, { ...image.shards, [shard]: {} }, key)).toThrow();
    });

    it('recovers legacy partially masked series only for a matching live account and installation', () => {
        const old = projectV1State({ version: 1, global: {}, workspaces: {} }, key);
        // Emulate a pre-fix shard where only the shared local prefix was hashed.
        const partial = (email: string) => owner('same') + email.slice(4) + '|gemini|5h';
        const cycles = { [partial(accounts[0])]: { resetEpoch }, [partial(accounts[1])]: { resetEpoch: resetEpoch + 1 } };
        old.shards['telemetry-v2/quota-history.json'] = { quotaCapState: {
            version: 1, activeCycles: cycles, settledCycles: {}, pinnedBaselines: {},
        } };
        const cold = restoreV1Projection(old.control, old.shards, key);
        expect(JSON.stringify(cold)).not.toContain('@pipe.invalid');
        const resaved = projectV1State(cold, key);
        expect(JSON.stringify(resaved)).not.toContain('@pipe.invalid');
        registerLiveAccountEmail(accounts[0]);
        for (const image of [old, resaved]) {
            const one = restoreV1Projection(image.control, image.shards, key);
            expect(JSON.stringify(one)).toContain(accounts[0] + '|gemini|5h');
            expect(JSON.stringify(one)).not.toContain('two@pipe.invalid');
        }
        registerLiveAccountEmail(accounts[1]);
        for (const image of [old, resaved]) {
            const both = restoreV1Projection(image.control, image.shards, key);
            expect(both.global).toMatchObject({ quotaCapState: { activeCycles: {
                [accounts[0] + '|gemini|5h']: { resetEpoch },
                [accounts[1] + '|gemini|5h']: { resetEpoch: resetEpoch + 1 },
            } } });
            expect(JSON.stringify(restoreV1Projection(image.control, image.shards, Buffer.alloc(32, 18)))).not.toContain('@pipe.invalid');
            expect(JSON.stringify(projectV1State(both, key).shards)).toContain(owner(accounts[0]) + '|gemini|5h');
        }
    });

    it('does not bind a different account whose local part looks like a legacy projection', () => {
        const separate = owner('same') + '|one@pipe.invalid';
        const global = { quotaCapState: {
            version: 1, activeCycles: { [accounts[0] + '|premium|5h']: { resetEpoch },
                [separate + '|premium|5h']: { resetEpoch: resetEpoch + 1 } },
        } };
        const p = projectV1State({ version: 1, global, workspaces: {} }, key);
        registerLiveAccountEmail(accounts[0]);
        const live = restoreV1Projection(p.control, p.shards, key);
        expect(live.global).toMatchObject({ quotaCapState: { activeCycles: {
            [accounts[0] + '|premium|5h']: { resetEpoch },
            [owner(separate) + '|premium|5h']: { resetEpoch: resetEpoch + 1 },
        } } });
    });

    it('keeps default weekly pools containing pipes and unscoped rolling pools intact', () => {
        const weekly = { account: 'default', pool: 'model|tier', window: '7d' as const, resetEpoch };
        const seriesKey = buildWeeklyQuotaSeriesKey(weekly);
        const global = { quotaRunwayState: { version: 1, pools: { 'local|pool': { poolKey: 'local|pool' } },
            weeklyBuckets: { [seriesKey]: { seriesKey, key: weekly, buckets: [] } } } };
        const p = projectV1State({ version: 1, global, workspaces: {} }, key);
        expect(restoreV1Projection(p.control, p.shards, key).global).toMatchObject(global);
    });

    it('recognizes a leading pipe and does not register unrelated composite fields as emails', () => {
        const email = '|start@pipe.invalid';
        registerLiveAccountEmailsFromValue([
            email + '|gemini|5h', accounts[0] + ':premium', 'trace|acct:not-a-live-user@pipe.invalid', 'acct-bad|not-an-email',
        ]);
        expect([...getLiveAccountEmails()].sort()).toEqual([email, accounts[0]].sort());
        const cap = { version: 1, activeCycles: { [email + '|gemini|5h']: { resetEpoch } } };
        const p = projectV1State({ version: 1, global: { quotaCapState: cap }, workspaces: {} }, key);
        expect(JSON.stringify(p.shards)).not.toContain('@pipe.invalid');
        expect(restoreV1Projection(p.control, p.shards, key).global).toMatchObject({ quotaCapState: cap });
    });

});

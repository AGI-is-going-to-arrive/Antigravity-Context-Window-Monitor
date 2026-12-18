import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityTracker } from '../src/activity-tracker';
import {
    buildGMSummaryFromLedger, buildLiveDailyCycleFromLedger, calculateSettledEntryCosts,
    flushLateDaysToDailyStore, mergeArchivedAndLiveRecords, performDailyArchival,
} from '../src/daily-archival';
import { DailyLedger, toLocalDateKey } from '../src/daily-ledger';
import { DailyStore } from '../src/daily-store';
import { maybeEnrichCallsFromTrajectory, mergeGMCallEntries, parseGMEntry } from '../src/gm/parser';
import { buildSummaryFromConversations, filterGMSummaryByModels } from '../src/gm/summary';
import { GMTracker, ledgerDedupKey } from '../src/gm/tracker';
import { slimCallForPersistence, type GMCallEntry, type GMConversationData } from '../src/gm/types';
import { calculateCosts, PricingStore } from '../src/pricing-store';

// Synthetic counts exercise the conditional pricing path without assuming a
// particular host sends any lifetime fields or a precomputed price.
const million = 1_000_000;
const five = { cacheCreationTokens: million, cacheCreation5mTokens: million };
const hour = { cacheCreationTokens: million, cacheCreation1hTokens: million };
const noon = new Date(2027, 0, 14, 12);
const day = toLocalDateKey(noon);
const model = 'MODEL_PLACEHOLDER_M532';
const custom = { 'gemini-4-neon-high': {
    input: 2, output: 4, thinking: 4, cacheRead: 1, cacheWrite: 7, cacheWrite5m: 8, cacheWrite1h: 12,
} };

function row(usage: Record<string, unknown>, step = 1, createdAt = new Date(noon.getTime() + step).toISOString()) {
    return parseGMEntry({
        executionId: 'turn', stepIndices: [step],
        chatModel: { model, responseModel: 'gemini-4-neon-high', usage, chatStartMetadata: { createdAt } },
    });
}

function entry(call: GMCallEntry) {
    return { call, dedupKey: ledgerDedupKey('fixture', call), workspace: '/synthetic', surface: 'app' as const };
}

function conversation(calls: GMCallEntry[]): GMConversationData {
    return {
        cascadeId: 'fixture', title: '', totalSteps: calls.length, calls, coveredSteps: calls.length,
        coverageRate: 1, checkpointSummaries: [], hydrated: true,
    };
}

const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value));
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(noon.getTime() + 60_000); });
afterEach(() => { vi.useRealTimers(); });

describe('explicit GM cache write lifetimes', () => {
    it('keeps only explicit integer counts, counts aliases once and leaves unclassified writes alone', () => {
        const legacy = row({ cacheCreationTokens: 500, cacheWrite5m: 99, ttlSeconds: 300, cost: 123 });
        expect(legacy).not.toHaveProperty('cacheCreation5mTokens');
        expect(slimCallForPersistence(legacy)).not.toHaveProperty('cacheCreation1hTokens');
        expect(row({ cacheCreation5mTokens: '0', cache_creation_5m_tokens: 50, cache_creation_1h_tokens: '12' }))
            .toMatchObject({ cacheCreationTokens: 12, cacheCreation5mTokens: 0, cacheCreation1hTokens: 12, cacheTelemetryAvailable: true });
        expect(row({ cacheCreationTokens5m: 3, cacheWrite1hTokens: 4, cacheCreationTokens: 20 }))
            .toMatchObject({ cacheCreationTokens: 20, cacheCreation5mTokens: 3, cacheCreation1hTokens: 4 });
        for (const value of [undefined, null, '', '3.3', '2s', -1, 4.7, false, Infinity, NaN, 2 ** 53, {}]) {
            expect(row({ cacheCreation5mTokens: value })).not.toHaveProperty('cacheCreation5mTokens');
        }
        expect(mergeGMCallEntries(row({ cacheCreationTokens: 0 }), row(five))).not.toHaveProperty('cacheCreation5mTokens');
        expect(mergeGMCallEntries(row({ cacheCreation5mTokens: 0 }), row(five)).cacheCreation5mTokens).toBe(0);
        const changed = mergeGMCallEntries(row({ cacheCreation5mTokens: million }), row(hour));
        expect(changed).toMatchObject(five);
        expect(changed).not.toHaveProperty('cacheCreation1hTokens');
        const [enriched] = maybeEnrichCallsFromTrajectory([legacy], [row({ cacheCreation5mTokens: 200 })]);
        expect(slimCallForPersistence(enriched)).toMatchObject({ cacheCreationTokens: 500, cacheCreation5mTokens: 200 });
        expect(enriched).not.toHaveProperty('cacheCreation1hTokens');
    });

    it('prices by UTC call time and retains totals in both summary paths and the stripped tracker snapshot', () => {
        const calls = [row(five, 1, '2027-01-12T10:59:59.999+11:00'), row(five, 2, '2027-01-12T11:00:00+11:00')];
        const conv = conversation(calls);
        const tracker = new GMTracker();
        (tracker as unknown as { _cache: Map<string, GMConversationData> })._cache.set(conv.cascadeId,
            conversation([row(five), row(five, 2)]));
        const built = buildSummaryFromConversations([conv], noon.toISOString())!;
        const totals = { totalCacheCreation: 2 * million, totalCacheCreation5m: 2 * million };
        for (const summary of [built, filterGMSummaryByModels(built, [model])!]) {
            expect(summary).toMatchObject(totals);
            expect(Object.values(summary.modelBreakdown)[0]).toMatchObject(totals);
            expect(calculateCosts(summary, {}).grandTotal).toBe(3.75);
            expect(calculateCosts(summary, custom).grandTotal).toBe(16);
        }
        const archive = tracker.getArchivalSummary('readonly')!;
        expect(archive).toMatchObject(totals);
        expect(calculateCosts(archive, {}).grandTotal).toBe(7.5);
        const restored = GMTracker.restore(roundTrip(tracker.serialize())).getCachedSummary()!;
        expect(restored.conversations[0].calls).toEqual([]);
        expect(restored).toMatchObject(totals);
        expect(Object.values(restored.modelBreakdown)[0]).toMatchObject(totals);
        expect(calculateCosts(restored, custom).grandTotal).toBe(16);
    });
});

describe('cache write ledger lifecycle', () => {
    it('preserves a priced zero before the UTC cutover, even if the local day has changed', () => {
        const at = '2027-01-12T10:59:59.999+11:00';
        vi.setSystemTime(new Date(at));
        const ledger = new DailyLedger();
        expect(ledger.recordCalls([entry(row(five, 1, at))])).toBe(1);
        const result = buildGMSummaryFromLedger(ledger.getLiveDaySnapshot());
        expect(result.totalCost).toBe(0);
        expect(Object.values(result.costPerModel)).toEqual([0]);
        expect(ledger.getTodayActive()[0].recordedCalls[0].unpriced).toBeUndefined();
        const store = new DailyStore();
        const { archived, archiveDateKey } = performDailyArchival({
            activityTracker: new ActivityTracker(), gmTracker: new GMTracker(), dailyLedger: ledger,
            dailyStore: store, pricingStore: new PricingStore(), lastGMSummary: null, persistedModelDNA: {},
            lastArchivalDateKey: ledger.dateKey, persist: () => {}, log: () => {},
        }, true);
        expect(archived).toBe(true);
        const copy = new DailyStore();
        copy.restoreSnapshot(roundTrip(store.serialize()));
        expect(copy.backfillMissingCosts()).toBe(0);
        const cycle = copy.getRecord(archiveDateKey)!.cycles[0];
        expect(Object.values(cycle.gmModelStats!)[0]).toMatchObject({ ...five, estimatedCost: 0 });
        expect(Object.values(cycle.lateMergedCalls!)[0]).toMatchObject({ ...five, estimatedCost: 0, fromDaySnapshot: true });
    });

    it('keeps per-surface prices when a previously unsupported lifetime has a custom rate', () => {
        const ledger = new DailyLedger();
        expect(ledger.recordCalls([entry(row(five)), { ...entry(row(hour, 2)), surface: 'ide' }])).toBe(2);
        const check = () => {
            const result = buildGMSummaryFromLedger(ledger.getLiveDaySnapshot(), custom);
            expect(result.surfaceBreakdown).toMatchObject({
                app: { ...five, estimatedCost: 8 }, ide: { ...hour, estimatedCost: 12 },
            });
            expect(Object.values(result.workspaceBreakdown!)[0]).toMatchObject({
                knownCostUsd: 20, cacheCreation5mTokens: million, cacheCreation1hTokens: million,
            });
        };
        check();
        ledger.settleForQuotaReset([model]);
        check();
    });

    it('retains only explicit evidence through partial settlement, reload, custom repricing and deduplication', () => {
        const ledger = new DailyLedger();
        const a = entry(row(five)), b = entry(row(hour, 2)), c = entry(row({ cacheCreationTokens: million }, 3));
        expect(ledger.recordCalls([a, b, c])).toBe(3);
        const settled = ledger.settleForQuotaReset([model], '', Date.parse(a.call.createdAt))!;
        expect(settled).toMatchObject({ totalCalls: 1, totalCacheCreation5m: million, totalEstimatedCost: 3.75 });
        expect(settled.settledCalls![0]).toMatchObject(five);
        expect(ledger.getTodayActive()[0]).not.toHaveProperty('totalCacheCreation5m');
        const restored = DailyLedger.restore(roundTrip(ledger.serialize()));
        expect(restored.recordCalls([a, b, c])).toBe(0);
        expect(restored.getTodayDetailedTotals()).toMatchObject({
            totalCalls: 3, totalCacheCreation: 3 * million, totalAdditiveTokens: 3 * million,
            totalCacheCreation5m: million, totalCacheCreation1h: million, totalCost: 3.75,
        });
        const snapshot = restored.getLiveDaySnapshot();
        expect(snapshot.accounts[''].recordedCalls[0]).toMatchObject({ ...hour, unpriced: true });
        expect(calculateSettledEntryCosts(snapshot.settled[0], day, custom).totalCost).toBe(8);
        expect(buildGMSummaryFromLedger(snapshot).totalCost).toBe(3.75);
        const priced = buildGMSummaryFromLedger(snapshot, custom);
        expect(priced.totalCost).toBe(20);
        expect(priced.summary).toMatchObject({ totalCacheCreation5m: million, totalCacheCreation1h: million });
        expect(calculateCosts(priced.summary, custom).grandTotal).toBe(20);
        expect(Object.values(priced.workspaceBreakdown!)[0].knownCostUsd).toBe(20);
        const cycle = buildLiveDailyCycleFromLedger(snapshot, custom)!;
        expect(Object.values(cycle.gmModelStats!)[0]).toMatchObject({
            cacheCreation5mTokens: million, cacheCreation1hTokens: million, estimatedCost: 20,
        });
    });

    it.each([false, true])('classifies a recorded total once on a strict step replay (settled %s)', settled => {
        const ledger = new DailyLedger();
        const initial = entry(row({ cacheCreationTokens: million }));
        expect(ledger.recordCalls([initial])).toBe(1);
        expect(JSON.stringify(ledger.serialize())).not.toMatch(/cacheCreation[51]|totalCacheCreation[51]/);
        if (settled) { ledger.settleForQuotaReset([model]); }
        const enriched = entry(row(five));
        expect(ledger.reconcileRecordedCalls([entry(row(five, 2))])).toBe(0);
        expect(ledger.reconcileRecordedCalls([enriched])).toBe(1);
        const restored = DailyLedger.restore(roundTrip(ledger.serialize()));
        expect(restored.reconcileRecordedCalls([enriched, initial])).toBe(0);
        expect(restored.getTodayDetailedTotals()).toMatchObject({ totalCalls: 1, totalCacheCreation: million,
            totalCacheCreation5m: million, totalCost: 3.75 });
        expect(buildGMSummaryFromLedger(restored.getLiveDaySnapshot(), custom).totalCost).toBe(8);
    });

    it.each([false, true])('waits for a valid call date before pricing a scheduled write (settled %s)', settled => {
        const ledger = new DailyLedger();
        expect(ledger.recordCalls([entry(row(five, 1, ''))])).toBe(1);
        expect(ledger.getTodayActive()[0].recordedCalls[0]).toMatchObject({ ...five, unpriced: true, estimatedCost: 0 });
        if (settled) { ledger.settleForQuotaReset([model]); }
        const before = ledger.getLiveDaySnapshot();
        expect(buildGMSummaryFromLedger(before).totalCost).toBe(0);
        const dated = entry(row(five));
        expect(ledger.reconcileRecordedCalls([dated])).toBe(1);
        expect(ledger.reconcileRecordedCalls([dated])).toBe(0);
        expect(ledger.getTodayDetailedTotals()).toMatchObject({ totalCalls: 1, totalCost: 3.75 });
    });

    it('does not backfill a scheduled write from a synthetic date or assign the 5m rate to a missing 1h rate', () => {
        const ledger = new DailyLedger();
        expect(ledger.recordCalls([entry(row(five, 1, '')), entry(row(hour, 2))])).toBe(2);
        const store = new DailyStore();
        const { summary } = buildGMSummaryFromLedger(ledger.getLiveDaySnapshot());
        store.addDailySnapshot(day, new ActivityTracker().getSummary(), summary, undefined, undefined, false,
            { snapshotCalls: ledger.getTodayActive()[0].recordedCalls });
        const copy = new DailyStore();
        copy.restoreSnapshot(roundTrip(store.serialize()));
        const cycle = copy.getRecord(day)!.cycles[0];
        expect(Object.values(cycle.lateMergedCalls!)[0].createdAt).toBe('');
        expect(copy.backfillMissingCosts()).toBe(0);
        expect(copy.backfillMissingCosts(custom)).toBe(1);
        expect(copy.getRecord(day)!.cycles[0].estimatedCost).toBe(20);
        expect(copy.backfillMissingCosts(custom)).toBe(0);
    });

    it('rebuilds only unseen late calls, acknowledges a subset and persists both classes independently', () => {
        vi.setSystemTime(new Date(2027, 0, 15, 1));
        const ledger = new DailyLedger();
        const a = entry(row(five)), b = entry(row(hour, 2));
        expect(ledger.recordCalls([a])).toBe(1);
        const store = new DailyStore();
        expect(flushLateDaysToDailyStore(DailyLedger.restore(roundTrip(ledger.serialize())), store, custom)).toBe(1);
        expect(ledger.recordCalls([b])).toBe(1);
        const pending = mergeArchivedAndLiveRecords({ store, liveLedger: ledger, customPricing: custom }).get(day)!;
        expect(pending.cycles.reduce((sum, cycle) => sum + (cycle.estimatedCost ?? 0), 0)).toBe(20);
        expect(ledger.acknowledgeLateDayCalls(day, [a.dedupKey])).toBe(1);
        const remaining = ledger.getLateDaySnapshots()[0].accounts[''];
        expect(remaining).toMatchObject({ totalCalls: 1, totalCacheCreation1h: million });
        expect(remaining).not.toHaveProperty('totalCacheCreation5m');
        expect(flushLateDaysToDailyStore(ledger, store, custom)).toBe(1);
        const restored = new DailyStore();
        restored.restoreSnapshot(roundTrip(store.serialize()));
        const cycle = restored.getRecord(day)!.cycles[0];
        expect(cycle).toMatchObject({ gmTotalCalls: 2, gmTotalAllTokens: 2 * million, estimatedCost: 20 });
        expect(Object.values(cycle.gmModelStats!)[0]).toMatchObject({
            cacheCreation5mTokens: million, cacheCreation1hTokens: million, estimatedCost: 20,
        });
        expect(Object.values(cycle.lateMergedCalls!)).toEqual(expect.arrayContaining([
            expect.objectContaining(five), expect.objectContaining(hour),
        ]));
        expect(restored.mergeLateDayCalls(day, Object.values(cycle.lateMergedCalls!)).appliedCalls).toBe(0);
    });
});

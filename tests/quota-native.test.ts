import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    LIVENESS_HEARTBEAT_INTERVAL_MS, OFFLINE_GAP_MS, QuotaCapEstimator, RESET_EPOCH_JITTER_TOLERANCE_MS,
} from '../src/core/quota-cap-estimator';
import { collectPoolCallsForQuotaCap, observeQuotaCapFromTelemetry } from '../src/core/quota-cap-runtime';
import { DailyLedger } from '../src/daily-ledger';
import { buildSummaryFromConversations, normalizeGMSummary } from '../src/gm/summary';
import { ledgerDedupKey } from '../src/gm/tracker';
import {
    memoizeCatalogLookup, registerResponseModelAlias, resolveModelId, updateModelDisplayNames, type ModelConfig,
} from '../src/models';
import { DEFAULT_PRICING, ORCHESTRATOR_BASE_PRICE_MAP, type ModelPricing } from '../src/pricing-store';
import { makeGMCall } from './helpers/factories';

const account = 'reader';
const start = new Date(2026, 11, 4, 9).getTime();
const iso = (ms: number) => new Date(ms).toISOString();
const config = (model: string, label: string): ModelConfig => ({
    model, label, supportsImages: false, allowedTiers: [], mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [],
});
const call = (i: number, model = 'MODEL_PLACEHOLDER_M532') => makeGMCall({
    accountEmail: account, executionId: 'turn', stepIndices: [i], createdAt: iso(start + i),
    model, modelDisplay: model, responseModel: '',
});

function fixture() {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start);
    const window = (window: string, hours: number) => ({
        window, remainingFraction: 0.95, bucketId: window, displayName: window,
        resetAt: start + hours * 3_600_000, resetTime: iso(start + hours * 3_600_000),
    });
    const groups = (['gemini', 'premium'] as const).map(pool => ({
        pool, displayName: pool, fiveHour: window('5h', 5), weekly: window('weekly', 168), buckets: [],
    }));
    const estimator = new QuotaCapEstimator();
    const reference = new QuotaCapEstimator();
    const dailyLedger = new DailyLedger();
    const calls = [call(1), call(2, 'MODEL_PLACEHOLDER_M402'), call(3, 'MODEL_PLACEHOLDER_M667')];
    const gmSummary = buildSummaryFromConversations([{
        cascadeId: 'a', calls, title: '', totalSteps: 3, coveredSteps: 3, coverageRate: 1, checkpointSummaries: [],
    }], iso(start))!;
    const params = {
        estimator, account, dailyLedger, gmSummary, quotaSummary: { groups }, includeAccountCalls: true,
        customPricing: {} as Record<string, ModelPricing>, orchestratorPricingMode: 'mapped' as 'mapped' | 'strict',
    };
    const seen = vi.spyOn(estimator, 'recordObservation');

    // Deliberately replay every row to both windows in the reference estimator.
    function tick(delta: number) {
        seen.mockClear();
        const nowMs = start + delta;
        expect(observeQuotaCapFromTelemetry({ ...params, nowMs })).toBe(true);
        const rows = collectPoolCallsForQuotaCap({ ...params, accountEmail: params.account });
        for (const group of groups) {
            for (const window of ['5h', '7d'] as const) {
                const key = { account: params.account, pool: group.pool, window };
                const lower = (reference.getActiveCycleStart(key) ?? 0) - RESET_EPOCH_JITTER_TOLERANCE_MS;
                const reading = window === '5h' ? group.fiveHour : group.weekly;
                reference.recordObservation({
                    ...key, ...reading, window, resetEpoch: reading.resetAt, observedAtMs: nowMs,
                    calls: params.includeAccountCalls ? rows.get(group.pool)?.filter(c => c.timestampMs! >= lower) : [],
                });
            }
        }
        expect(estimator.serialize()).toStrictEqual(reference.serialize());
        expect(estimator.revision).toBe(reference.revision);
        return seen.mock.calls.flatMap(([input]) => input.calls ?? []).length;
    }
    params.includeAccountCalls = false;
    tick(0);
    params.includeAccountCalls = true;
    const more = [call(4), call(5, 'MODEL_PLACEHOLDER_M402')];
    dailyLedger.recordCalls(more.map(c => ({ call: c, dedupKey: ledgerDedupKey('a', c) })));
    tick(500);
    tick(1000);
    expect(tick(1500)).toBe(0);
    return { tick, groups, params, estimator, reference, conv: gmSummary.conversations[0] };
}

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe('quota telemetry with full history on every poll', () => {
    it('observes in-place changes in empty windows and the first calls after an idle period', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(start);
        const estimator = new QuotaCapEstimator();
        const reference = new QuotaCapEstimator();
        const first = { ...config('MODEL_PLACEHOLDER_M532', 'First'), quotaInfo: {
            remainingFraction: 0.85, resetTime: iso(start + 5 * 3600_000),
        } };
        const second = { ...config('MODEL_PLACEHOLDER_M402', 'Second'), quotaInfo: { ...first.quotaInfo } };
        const params = {
            account, configs: [first, second], activeModelId: first.model, dailyLedger: new DailyLedger(),
        };
        let nowMs = start;
        function poll() {
            for (let i = 0; i < 4; i++, nowMs += 5000) {
                // Remove the reference's optimization evidence without changing its state.
                expect(observeQuotaCapFromTelemetry({ estimator: reference, nowMs })).toBe(false);
                const expected = observeQuotaCapFromTelemetry({ ...params, estimator: reference, nowMs });
                expect(expected).toBe(true);
                expect(observeQuotaCapFromTelemetry({ ...params, estimator, nowMs })).toBe(expected);
                expect(estimator.serialize()).toStrictEqual(reference.serialize());
                expect(estimator.revision).toBe(reference.revision);
            }
        }
        poll();
        first.quotaInfo.remainingFraction -= 0.1;
        poll();
        first.quotaInfo.resetTime = iso(start + 6 * 3600_000);
        params.activeModelId = second.model;
        params.configs.reverse();
        poll();
        params.account = 'other';
        poll();
        params.account = account;
        vi.setSystemTime(nowMs);
        const row = { ...call(5), createdAt: iso(nowMs - 1) };
        expect(params.dailyLedger.recordCalls([{ call: row, dedupKey: ledgerDedupKey('a', row) }])).toBe(1);
        poll();
        params.dailyLedger = new DailyLedger();
        nowMs += OFFLINE_GAP_MS;
        poll();
    });

    it('reuses exact live catalog updates without conflating accounts sharing the same models', () => {
        const configs = [config('MODEL_PLACEHOLDER_M532', 'Shared catalog')];
        const refresh = () => updateModelDisplayNames(configs.map(c => ({ ...c })), { authoritative: true });
        try {
            refresh();
            const { tick, params, estimator } = fixture();
            refresh();
            expect(tick(2000)).toBe(0);
            params.account = 'another';
            refresh();
            tick(3000);
            const key = { account: 'another', pool: 'gemini', window: '5h' as const };
            expect(estimator.getActiveCycle(key)?.seenCallIds).toEqual([]);
            params.account = account;
            refresh();
            expect(tick(4000)).toBeGreaterThan(0);
            expect(tick(5000)).toBe(0);
            configs[0].label = 'Renamed catalog';
            refresh();
            expect(tick(6000)).toBeGreaterThan(0);
        } finally {
            updateModelDisplayNames([], { authoritative: true });
        }
    });

    it('invalidates reverse lookups on duplicate-label reordering, renaming and explicit resets', () => {
        const first = config('MODEL_PLACEHOLDER_M532', 'Identical label');
        const second = config('MODEL_PLACEHOLDER_M525', first.label);
        const replace = (...configs: ModelConfig[]) => updateModelDisplayNames(configs, { authoritative: true });
        const revision = memoizeCatalogLookup(() => ({}));
        try {
            replace(first, second);
            expect(resolveModelId(first.label)).toBe(first.model);
            replace(second, first);
            expect(resolveModelId(first.label)).toBe(second.model);
            second.label = 'Updated label';
            replace(second, first);
            expect(resolveModelId(first.label)).toBe(first.model);
            expect(resolveModelId(second.label)).toBe(second.model);
            const original = revision('');
            updateModelDisplayNames([second, first]);
            expect(revision('')).not.toBe(original);
            replace();
            expect(resolveModelId(first.label)).toBeUndefined();
            const empty = revision('');
            replace();
            expect(revision('')).not.toBe(empty);
        } finally {
            replace();
        }
    });

    it('advances pending expiry, liveness, shutdown and offline gaps through the original state machine', () => {
        const { tick, groups, estimator, reference } = fixture();
        for (const delta of [600_000, 600_005, LIVENESS_HEARTBEAT_INTERVAL_MS, 3_600_005]) { tick(delta); }
        const weekly = { account, pool: 'premium', window: '7d' as const };
        expect(Object.keys(estimator.getActiveCycle(weekly)!.ledgerEntries)).toHaveLength(1);
        tick(3_600_010);
        expect(estimator.getActiveCycle(weekly)!.ledgerEntries).toStrictEqual({});
        tick(3_600_015);
        expect(tick(3_600_020)).toBe(0);
        expect(tick(3_600_020 + OFFLINE_GAP_MS + 1)).toBeGreaterThan(0);
        groups[0].fiveHour.resetAt += 18_000_000;
        groups[1].weekly.remainingFraction = 0;
        tick(11_000_000);
        tick(11_005_000);
        expect(tick(11_001_000)).toBeGreaterThan(0);
        expect(estimator.flushRuntimeLiveness()).toBe(reference.flushRuntimeLiveness());
        expect(estimator.serialize()).toStrictEqual(reference.serialize());
    });

    it('detects in-place changes to streaming calls, steps, prices, reset epochs, accounts and restored state', () => {
        const { tick, conv, params, groups, estimator, reference } = fixture();
        const live = conv.calls[0];
        const recorded = params.dailyLedger.getTodayActive()[0].recordedCalls[0];
        let delta = 1500;
        function change(mutate: () => void) {
            mutate();
            expect(tick(++delta)).toBeGreaterThan(0);
            tick(++delta);
            expect(tick(++delta)).toBe(0);
        }
        change(() => live.outputTokens++);
        change(() => live.stepIndices[0]++);
        change(() => recorded.cacheReadTokens++);
        change(() => recorded.callId = 'replacement');
        change(() => conv.calls.reverse());
        change(() => params.orchestratorPricingMode = 'strict');
        change(() => params.customPricing[live.model] = { ...DEFAULT_PRICING['gemini-4-neon'] });
        change(() => params.customPricing[live.model].input *= 5);
        change(() => groups[1].weekly.remainingFraction = 0.75);
        change(() => { estimator.restore(estimator.serialize()); reference.restore(reference.serialize()); });
        change(() => registerResponseModelAlias('quota-native-alias', 'MODEL_PLACEHOLDER_M532'));
        change(() => groups[0].fiveHour.resetAt += 10_000);
        change(() => live.accountInferred = true);
        params.account = 'another';
        tick(++delta);
        params.account = account;
        tick(++delta);
        params.includeAccountCalls = false;
        tick(++delta);
        params.includeAccountCalls = true;
        expect(tick(++delta)).toBeGreaterThan(0);
    });

    it('rechecks mutable routing and default rates independently of catalog updates', () => {
        const { tick } = fixture();
        const route = ORCHESTRATOR_BASE_PRICE_MAP.MODEL_PLACEHOLDER_M667;
        const previous = route.baseKey;
        const rate = DEFAULT_PRICING['gemini-4-neon'];
        const original = rate.input;
        try {
            route.baseKey = 'gemini-4-hydrogen';
            expect(tick(2000)).toBeGreaterThan(0);
            tick(3000);
            expect(tick(4000)).toBe(0);
            rate.input *= 3;
            expect(tick(5000)).toBeGreaterThan(0);
        } finally {
            route.baseKey = previous;
            rate.input = original;
        }
    });

    it('uses all timestamp evidence, including another account and an unfinished tail', () => {
        const { conv, params } = fixture();
        conv.isRunning = true;
        const left = Object.assign(call(1), { accountEmail: 'other' });
        const middle = Object.assign(call(2), { createdAt: '' });
        const tail = Object.assign(call(3), { executionId: '', stopReason: '', streamingSeconds: 0 });
        conv.calls = [left, middle, tail];
        const collect = () => collectPoolCallsForQuotaCap({ accountEmail: account, gmSummary: params.gmSummary });
        expect(collect().get('gemini')?.map(row => row.timestampMs)).toEqual([start + 1]);
        tail.createdAt = iso(start);
        expect(collect().size).toBe(0);
        left.createdAt = '2026-11-31T00:00:00Z';
        tail.createdAt = iso(start + 4);
        expect(collect().size).toBe(0);
    });

    it('accepts an undated call after timestamp hydration and a deferred call after completion', () => {
        const { tick, conv, estimator } = fixture();
        const undated = Object.assign(call(7), { createdAt: '' });
        const unfinished = Object.assign(call(8), { stopReason: '', streamingSeconds: 0, executionId: '' });
        conv.isRunning = true;
        conv.calls.unshift(undated);
        conv.calls.push(unfinished);
        const count = () => estimator.getActiveCycle({ account, pool: 'gemini', window: '5h' })!.seenCallIds.length;
        const before = count();
        tick(2000);
        expect(tick(3000)).toBe(0);
        expect(count()).toBe(before);
        undated.createdAt = iso(start + 4000);
        tick(5000);
        expect(count()).toBe(before + 1);
        tick(6000);
        expect(tick(7000)).toBe(0);
        unfinished.stopReason = 'STOP_REASON_STOP_PATTERN';
        tick(8000);
        expect(count()).toBe(before + 2);
    });

    it('sees a clock-skewed entry once the ledger accepts it after midnight', () => {
        const { tick, params, estimator } = fixture();
        const midnight = new Date(2026, 11, 5).getTime();
        vi.setSystemTime(midnight - 5000);
        params.dailyLedger = new DailyLedger();
        const row = Object.assign(call(9), { createdAt: iso(midnight + 500) });
        const id = ledgerDedupKey('a', row);
        const queued = params.dailyLedger.recordCallsDetailed([{ call: row, dedupKey: id }]);
        expect(queued.statuses).toEqual(['retryable']);
        tick(midnight - start - 5000);
        tick(midnight - start - 3000);
        expect(tick(midnight - start - 1000)).toBe(0);
        vi.setSystemTime(midnight + 1000);
        expect(params.dailyLedger.reconcilePendingClockSkewCalls()).toBe(1);
        tick(midnight - start + 1000);
        const state = estimator.getActiveCycle({ account, pool: 'gemini', window: '5h' })!;
        expect(state.seenCallIds).toContain(id);
        expect(state.ledgerEntries['call:' + id]?.phase).toBe('pending');
    });

    it('falls back to complete collection for oversized or non-finite input values', () => {
        const { tick, conv } = fixture();
        conv.calls[0].ttftSeconds = Number.NaN;
        tick(2000);
        expect(tick(3000)).toBeGreaterThan(0);
        conv.calls[0].ttftSeconds = 0.7;
        conv.calls[0].stepIndices = Array.from({ length: 160_001 }, (_, i) => i + 1);
        tick(4000);
        expect(tick(5000)).toBeGreaterThan(0);
    });

    it('normalizes tracker labels on demand and prices each instant across the UTC tariff change', () => {
        const { conv, params } = fixture();
        const cutover = Date.parse('2026-12-01T00:00:00Z');
        conv.calls = [-1, 0].map((offset, index) => ({
            ...call(index, 'MODEL_PLACEHOLDER_M667'), createdAt: iso(cutover + offset),
            inputTokens: 1_000_000, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0,
        }));
        const collect = (gmSummary: Parameters<typeof collectPoolCallsForQuotaCap>[0]['gmSummary']) =>
            collectPoolCallsForQuotaCap({ accountEmail: account, gmSummary, orchestratorPricingMode: 'mapped' });
        const view = collect({ conversations: [conv], normalizeQuotaModels: true });
        expect(view).toStrictEqual(collect(normalizeGMSummary(params.gmSummary)));
        expect(view.get('gemini')?.map(row => row.costUsd)).toEqual([2, 4]);
    });
});

import { describe, expect, it, vi } from 'vitest';
import type { GMCallEntry, GMSummary } from '../src/gm/types';
import { calculateUsageCosts, createBatchPricingLookup, type ModelPricing } from '../src/pricing-store';
import { computeCallTelemetry, computeTelemetryAggregate, computeTelemetrySummary, filterGmAnomalies } from '../src/telemetry-metrics';

const before = '2026-12-01T00:59:59.999+01:00';
const after = '2026-12-01T01:00:00.000+01:00';

function call(createdAt: string, overrides: Partial<GMCallEntry> = {}): GMCallEntry {
    return {
        createdAt, model: 'gemini-4-carbon', modelDisplay: 'Gemini 4 Carbon', responseModel: 'gemini-4-carbon',
        inputTokens: 1000, outputTokens: 200, thinkingTokens: 10, cacheReadTokens: 1_000_000,
        stepIndices: [1], streamingSeconds: 2, ttftSeconds: 0.5, ...overrides,
    } as GMCallEntry;
}

function summary(one: GMCallEntry[], two: GMCallEntry[] = []): GMSummary {
    return { conversations: [{ cascadeId: 'a', calls: one }, { cascadeId: 'b', calls: two }], modelBreakdown: {} } as GMSummary;
}

describe('Pricing within one telemetry projection', () => {
    it('keeps exact UTC cutovers inside one local date, including promo start/end and split cache writes', () => {
        const lookup = createBatchPricingLookup();
        for (const model of ['gemini-4-carbon', 'gemini-4-argon', 'MODEL_PLACEHOLDER_M667']) {
            expect([after, before, '2026-11-31', '', before, after].map(at => lookup(model, at)?.input))
                .toEqual([4, 2, undefined, undefined, 2, 4]);
        }
        expect(lookup('gemini-3.6-flash', new Date('2026-08-12T23:59:59.999Z'))?.input).toBe(1.5);
        expect(lookup('gemini-3.6-flash', Date.parse('2026-08-13T00:00:00Z'))?.input).toBe(0.75);
        expect(lookup('gemini-3.6-flash', '2027-01-01')?.input).toBe(1.5);
        expect(lookup('claude-opus-5-5', '2026-10-07T00:59:59+01:00')?.cacheWrite1h).toBeUndefined();
        expect(lookup('claude-opus-5-5', '2026-10-07T01:00:00+01:00')?.cacheWrite1h).toBe(8);
        expect(lookup('unlisted', after)).toBeNull();
        expect(lookup('unlisted', before)).toBeNull();
    });

    it('resolves a repeated model once, preserves ordering and filters compactions without combining subjects', () => {
        const calls = Array.from({ length: 250 }, (_, i) => call(i % 2 ? before : after, { executionId: 'e' + i }));
        const price = { input: 7, output: 4, cacheRead: 1, thinking: 4, cacheWrite: 1 };
        const read = vi.fn(() => price);
        const custom: Record<string, ModelPricing> = { get 'gemini-4-carbon'() { return read(); } };
        const gm = summary([...calls, call(after, { executionId: 'compaction:1' })], [call(after, { executionId: 'other' })]);
        const result = computeTelemetrySummary(gm, { activeCascadeId: 'a', customPricing: custom });
        expect(read.mock.calls.length).toBeLessThan(10);
        expect(result.primary.totalCalls).toBe(250);
        expect(result.primary.latestCall).toMatchObject({ callId: 'e248', cascadeId: 'a' });
        expect(result.overall.latestCall).toMatchObject({ callId: 'other', cascadeId: 'b' });
        expect(result.primary.estCacheSavingsUsd).toBe(1500);
        expect(result.overall.estCacheSavingsUsd).toBe(1506);
        expect(Object.values(result.byModel)).toEqual([result.overall]);
        expect(result.primary).toEqual(computeTelemetryAggregate(calls.map(c => ({ ...c, cascadeId: 'a' })), custom));
        price.input = 2;
        expect(computeTelemetrySummary(gm, { customPricing: custom }).overall.estCacheSavingsUsd).toBe(251);
        expect(computeTelemetrySummary(gm, { activeCascadeId: 'fresh' }).primary.totalCalls).toBe(0);
    });

    it('keeps display/response fallback identities and strict vs mapped batches separate', () => {
        const route = call(after, { model: 'MODEL_PLACEHOLDER_M667' });
        const gm = summary([route]);
        const savings = (mode: 'strict' | 'mapped') => computeTelemetrySummary(gm, { orchestratorPricingMode: mode }).overall.estCacheSavingsUsd;
        expect(savings('strict')).toBeNull();
        expect(savings('mapped')).toBeCloseTo(3.8);
        expect(savings('strict')).toBeNull();
        const fallback = ['gemini-4-neon', 'gemini-4-carbon'].map(responseModel =>
            call(before, { model: '', modelDisplay: '', responseModel }));
        expect(computeTelemetryAggregate(fallback).estCacheSavingsUsd).toBeCloseTo(2.85 + 1.9);
        expect(computeCallTelemetry(call('2026-11-31')).estCacheSavingsUsd).toBeNull();
    });

    it('uses the same dated rates for telemetry, anomaly costs and mixed-era usage', () => {
        const calls = [call(before), call(after)];
        const sum = computeTelemetrySummary(summary(calls), { activeCascadeId: 'a' });
        expect(sum.primary.estCacheSavingsUsd).toBeCloseTo(1.9 + 3.8);
        const anomalies = filterGmAnomalies(calls, { kinds: ['high_cost'], highCostUsd: 0.15 });
        expect(anomalies.matches.map(m => m.call.createdAt)).toEqual([after]);
        const costs = calculateUsageCosts('gemini-4-carbon', {
            inputTokens: 2000, outputTokens: 400, thinkingTokens: 20, cacheReadTokens: 2_000_000,
        }, {}, { calls });
        expect(costs.totalCost).toBeCloseTo(0.104 + 0.208);
        expect(costs.usesHistoricalRates).toBe(true);
    });
});

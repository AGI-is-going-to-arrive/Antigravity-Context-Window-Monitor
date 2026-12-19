import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QuotaCapEstimator } from '../src/core/quota-cap-estimator';
import { collectPoolCallsForQuotaCap, observeQuotaCapFromTelemetry } from '../src/core/quota-cap-runtime';
import { DailyLedger } from '../src/daily-ledger';
import { buildSummaryFromConversations } from '../src/gm/summary';
import { ledgerDedupKey } from '../src/gm/tracker';
import { getOrchestratorPricingMode, setOrchestratorPricingMode } from '../src/pricing-store';
import { classifyGmCallAnomalies } from '../src/telemetry-metrics';
import { makeGMCall, makeModelConfig } from './helpers/factories';

const model = 'MODEL_PLACEHOLDER_M532';
const accountEmail = 'alice@example.com';
const million = 1_000_000;
const instant = '2027-01-12T00:00:00Z';
const customPricing = { [model]: { input: 3, output: 15, thinking: 15, cacheRead: 1, cacheWrite: 7, cacheWrite1h: 0 } };
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(instant)); });
afterEach(() => { vi.useRealTimers(); });

function write(tier: '5m' | '1h' | 'unknown') {
    return makeGMCall({
        model, modelDisplay: 'Gemini 4 Neon (High)', responseModel: 'gemini-4-neon-high', accountEmail,
        createdAt: instant, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0,
        cacheCreationTokens: million,
        ...(tier === '5m' ? { cacheCreation5mTokens: million } : tier === '1h' ? { cacheCreation1hTokens: million } : {}),
    });
}

it('records the weekly window on an idle poll without inventing a 5h reading from the picker', () => {
    const estimator = new QuotaCapEstimator();
    const resetTime = '2027-01-18T23:59:00Z';
    const weekly = { window: 'weekly', bucketId: 'weekly', displayName: 'Week',
        remainingFraction: 0.68, resetTime, resetAt: Date.parse(resetTime) };
    const key = { account: accountEmail, pool: 'gemini' };
    observeQuotaCapFromTelemetry({
        estimator, account: accountEmail,
        configs: [makeModelConfig(model, { quotaInfo: { remainingFraction: 0.12, resetTime } })],
        quotaSummary: { groups: [{ pool: 'gemini', displayName: 'Gemini', weekly, buckets: [weekly] }] },
    });
    expect(estimator.getActiveCycle({ ...key, window: '7d' })?.monotonicFraction).toBe(0.68);
    expect(estimator.getActiveCycle({ ...key, window: '5h' })).toBeNull();
});

it('uses measured write tiers for cost alerts and preserves evidenced zero at a UTC rate boundary', () => {
    const call = write('5m');
    const before = { ...call, createdAt: '2027-01-11T23:59:59.999Z' };
    expect(classifyGmCallAnomalies(before).estimatedCostUsd).toBe(0);
    const current = classifyGmCallAnomalies(call);
    expect(current.estimatedCostUsd).toBe(3.75);
    expect(current.anomalies).toContain('high_cost');
    expect(classifyGmCallAnomalies(write('1h')).estimatedCostUsd).toBeNull();
    expect(classifyGmCallAnomalies(write('unknown')).estimatedCostUsd).toBeNull();
    expect(classifyGmCallAnomalies(write('1h'), { customPricing }).estimatedCostUsd).toBe(0);
});

it('checks call dates and BYOK labels independently while replaying the same model', () => {
    const call = write('5m');
    const calls = [
        { ...call, stepIndices: [0], createdAt: '2027-01-11T23:59:59.999Z' },
        { ...call, stepIndices: [1] },
        { ...call, stepIndices: [2], modelDisplay: 'Neon BYOK' },
    ];
    const gmSummary = buildSummaryFromConversations([{
        cascadeId: 'c', calls, title: '', totalSteps: 3, coveredSteps: 3, coverageRate: 1, checkpointSummaries: [],
    }], instant);
    expect(collectPoolCallsForQuotaCap({ accountEmail, gmSummary }).get('gemini')).toMatchObject([
        { costUsd: 0, isCustomModel: false }, { costUsd: 3.75, isCustomModel: false }, { isCustomModel: true },
    ]);
});

it.each(['live', 'active', 'settled'] as const)('distinguishes unsupported and free writes in %s quota observations', origin => {
    const call = write('1h');
    const ledger = new DailyLedger();
    const summary = buildSummaryFromConversations([{
        cascadeId: 'c', calls: [call], title: '', totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
    }], instant);
    if (origin !== 'live') {
        expect(ledger.recordCalls([{ call, dedupKey: ledgerDedupKey('c', call) }])).toBe(1);
        if (origin === 'settled') {
            ledger.settleForQuotaReset([model], accountEmail);
            expect(ledger.getSettledEntries()).toHaveLength(1);
        }
    }
    const input = origin === 'live' ? { gmSummary: summary } : { dailyLedger: ledger };
    const observe = (prices = {}) => collectPoolCallsForQuotaCap({ ...input, accountEmail, customPricing: prices }).get('gemini');
    expect(observe()).toMatchObject([{ isPriced: false, costUsd: null }]);
    expect(observe(customPricing)).toMatchObject([{ isPriced: true, costUsd: 0 }]);
});

it('does not fall back to an old mapped ledger cost under inherited strict pricing', () => {
    const previous = getOrchestratorPricingMode();
    try {
        setOrchestratorPricingMode('mapped');
        const call = makeGMCall({ model: 'MODEL_PLACEHOLDER_M537', modelDisplay: '', responseModel: '', accountEmail });
        const dailyLedger = new DailyLedger();
        expect(dailyLedger.recordCalls([{ call, dedupKey: ledgerDedupKey('c', call) }])).toBe(1);
        expect(dailyLedger.getTodayActive()[0].recordedCalls[0].estimatedCost).toBeGreaterThan(0);
        setOrchestratorPricingMode('strict');
        const collect = () => collectPoolCallsForQuotaCap({ dailyLedger, accountEmail }).get('gemini');
        expect(collect()).toMatchObject([{ isPriced: false, costUsd: null }]);
        setOrchestratorPricingMode('mapped');
        expect(collect()).toMatchObject([{ isPriced: true }]);
    } finally {
        setOrchestratorPricingMode(previous);
    }
});

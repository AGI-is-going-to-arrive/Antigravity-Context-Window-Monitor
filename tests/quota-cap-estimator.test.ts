import { afterEach, describe, expect, it } from 'vitest';
import { CURRENCY_CODES } from '../src/core/currency';
import {
    CALIBRATED_BURN_THRESHOLD,
    computeModelShareL1Distance,
    evaluateQuotaCapBaselineComparison,
    isCustomModelForQuotaCap,
    L1_MIX_SHIFT_EPS,
    L1_MIX_SHIFT_THRESHOLD,
    LS_CACHE_LAG_GRACE_5H_MS,
    LS_CACHE_LAG_GRACE_7D_MS,
    MAX_5H_CYCLE_HISTORY,
    MAX_7D_CYCLE_HISTORY,
    mergeQuotaCapState3Way,
    OFFLINE_GAP_MS,
    PRELIMINARY_BURN_THRESHOLD,
    QUOTA_CAP_DISCLAIMER_EN,
    QUOTA_CAP_DISCLAIMER_ZH,
    QuotaCapEstimator,
    resolveCacheLagGraceMs,
    resolveQuotaCapSeriesKey,
} from '../src/core/quota-cap-estimator';
import { collectPoolCallsForQuotaCap } from '../src/core/quota-cap-runtime';
import {
    buildQuotaBurnCurveSvg,
    evaluateOlsQuotaRunway,
    evaluateQuotaPaceDelta,
    extractActiveBurnSegment,
} from '../src/core/quota-curve';
import { buildWeeklyQuotaSeriesKey } from '../src/quota-runway';
import { DailyLedger } from '../src/daily-ledger';
import {
    formatQuotaCapBaselineBadge,
    formatQuotaCapMixShiftNote,
    formatQuotaCapProvenanceLabel,
    formatQuotaCapValueText,
    formatRecentCallsScopeLabel,
    getLanguage,
    setLanguageInMemory,
    V1184_TRANSLATION_KEYS,
} from '../src/i18n-core';
import { resolveIdePerViewLanguage } from '../src/i18n';

describe('[quota-cap-estimator] Dual-track estimation, 6 guards, shrinkage/mix attribution & 3-way merge', () => {
    const initialLang = getLanguage();

    afterEach(() => {
        setLanguageInMemory(initialLang);
    });

    describe('1. Dual-Track Estimation (A1) & 10-Currency / Direction / Privacy Projection', () => {
        it('transitions from calibrating -> preliminary (1%..5%) -> calibrated (>=5%) on live cycle burn', () => {
            const est = new QuotaCapEstimator();
            const t0 = Date.parse('2026-12-04T00:00:00Z');
            const resetIso = '2026-12-04T05:00:00Z';

            // Mid-cycle anchor at 0.90
            est.observe({
                account: 'Alice@Example.com',
                pool: 'gemini',
                window: '5h',
                remainingFraction: 0.90,
                resetTime: resetIso,
                observedAtMs: t0,
            });

            // 0.5% burn (< 1% threshold) -> still calibrating
            est.observe({
                account: 'alice@example.com',
                pool: 'gemini',
                window: '5h',
                remainingFraction: 0.895,
                resetTime: resetIso,
                observedAtMs: t0 + 10_000,
                costUsdDelta: 0.25,
                localCallCount: 1,
            });
            const pCalib = est.project({ account: 'alice@example.com', pool: 'gemini', window: '5h' });
            expect(pCalib.provenance).toBe('calibrating');
            expect(pCalib.confidence).toBe('calibrating');
            expect(pCalib.isEstimated).toBe(false);
            expect(pCalib.impliedCapUsd).toBeNull();
            expect(pCalib.formattedCap).toBe('—');
            expect(pCalib.displayAccount).toBe('a***@***.com');

            // Additional 1.5% burn -> total paired burn = 2.0% ($1.00 / 0.02 = $50.00), preliminary
            est.observe({
                account: 'alice@example.com',
                pool: 'gemini',
                window: '5h',
                remainingFraction: 0.88,
                resetTime: resetIso,
                observedAtMs: t0 + 20_000,
                costUsdDelta: 0.75,
                localCallCount: 2,
            });
            const pPrelim = est.project({ account: 'alice@example.com', pool: 'gemini', window: '5h' });
            expect(pPrelim.pairedBurnFraction).toBeCloseTo(0.02, 6);
            expect(pPrelim.pairedBurnFraction).toBeGreaterThanOrEqual(PRELIMINARY_BURN_THRESHOLD);
            expect(pPrelim.pairedBurnFraction).toBeLessThan(CALIBRATED_BURN_THRESHOLD);
            expect(pPrelim.provenance).toBe('live_cycle');
            expect(pPrelim.confidence).toBe('preliminary');
            expect(pPrelim.isPreliminary).toBe(true);
            expect(pPrelim.impliedCapUsd).toBeCloseTo(50, 5);
            expect(pPrelim.impliedRemainingUsd).toBeCloseTo(44, 5);
            expect(pPrelim.impliedUsedUsd).toBeCloseTo(6, 5);
            expect(pPrelim.formattedCap).toBe('~$50.00');
            expect(pPrelim.formattedPrimary).toBe('~$44.00');

            // Additional 4.0% burn -> total paired burn = 6.0% ($3.00 / 0.06 = $50.00), calibrated
            est.observe({
                account: 'alice@example.com',
                pool: 'gemini',
                window: '5h',
                remainingFraction: 0.84,
                resetTime: resetIso,
                observedAtMs: t0 + 35_000,
                costUsdDelta: 2.0,
                localCallCount: 4,
            });
            const pCalibrated = est.project(
                { account: 'alice@example.com', pool: 'gemini', window: '5h' },
                { quotaDirectionMode: 'used', privacyMasked: false },
            );
            expect(pCalibrated.provenance).toBe('live_cycle');
            expect(pCalibrated.confidence).toBe('calibrated');
            expect(pCalibrated.isPreliminary).toBe(false);
            expect(pCalibrated.impliedCapUsd).toBeCloseTo(50, 5);
            expect(pCalibrated.primaryDirectionUsd).toBeCloseTo(8, 5);
            expect(pCalibrated.formattedPrimary).toBe('~$8.00');
            expect(pCalibrated.displayAccount).toBe('alice@example.com');
            expect(pCalibrated.disclaimerEn).toBe(QUOTA_CAP_DISCLAIMER_EN);
            expect(pCalibrated.disclaimerZh).toBe(QUOTA_CAP_DISCLAIMER_ZH);
        });

        it('falls back to rolling historical median or pinned baseline when untouched at 100% or <1% burn', () => {
            const est = new QuotaCapEstimator();
            const key = { account: 'dev@team.io', pool: 'Claude / GPT', window: '5h' as const };
            const baseMs = Date.parse('2026-12-01T00:00:00Z');

            // Before any history, pin a manual baseline ($40) while untouched at 100%
            est.observe({
                ...key,
                remainingFraction: 1,
                resetTime: null,
                observedAtMs: baseMs,
            });
            est.pinBaseline(key, { impliedCapUsd: 40 }, baseMs);
            const fromPin = est.project(key);
            expect(fromPin.provenance).toBe('pinned_baseline');
            expect(fromPin.impliedCapUsd).toBe(40);
            expect(fromPin.impliedRemainingUsd).toBe(40);
            expect(fromPin.impliedUsedUsd).toBe(0);

            // Settle 4 historical cycles ($36, $44, $48, $80) -> even-N median of sorted [36,44,48,80] = 46
            const caps = [36, 44, 48, 80];
            for (let i = 0; i < caps.length; i++) {
                const cycleStart = baseMs + (i + 1) * 6 * 3600_000;
                const resetMs = cycleStart + 5 * 3600_000;
                est.observe({
                    ...key,
                    remainingFraction: 1,
                    resetEpoch: resetMs,
                    isFreshReset: true,
                    observedAtMs: cycleStart,
                });
                est.observe({
                    ...key,
                    remainingFraction: 0.90, // 10% burn
                    resetEpoch: resetMs,
                    observedAtMs: cycleStart + 60_000,
                    costUsdDelta: caps[i] * 0.10,
                    localCallCount: 3,
                });
                est.settleCycle(key, cycleStart + 120_000);
            }

            // Fresh untouched 100% cycle now uses rolling historical median ($46) over pinned baseline
            est.observe({
                ...key,
                remainingFraction: 1,
                resetTime: null,
                observedAtMs: baseMs + 40 * 3600_000,
            });
            const fromMedian = est.project(key);
            expect(fromMedian.provenance).toBe('historical_median');
            expect(fromMedian.confidence).toBe('calibrated');
            expect(fromMedian.rollingMedianCapUsd).toBeCloseTo(46, 5);
            expect(fromMedian.impliedCapUsd).toBeCloseTo(46, 5);
            expect(fromMedian.impliedRemainingUsd).toBeCloseTo(46, 5);
        });

        it('supports all 10 CURRENCY_CODES, bound custom FX safety, and dynamic micro-cost thresholds', () => {
            const est = new QuotaCapEstimator();
            const key = { account: 'fx@user.dev', pool: 'gemini', window: '7d' as const };
            const t0 = Date.parse('2026-12-04T00:00:00Z');
            const resetEpoch = t0 + 7 * 86_400_000;

            est.observe({ ...key, remainingFraction: 0.90, resetEpoch, observedAtMs: t0 });
            est.observe({
                ...key,
                remainingFraction: 0.80,
                resetEpoch,
                observedAtMs: t0 + 30_000,
                costUsdDelta: 20, // $20 / 0.10 = $200 cap
                localCallCount: 5,
            });

            for (const code of CURRENCY_CODES) {
                const proj = est.project(key, { currency: code, remainingFraction: 0.99999 });
                expect(proj.currency).toBe(code);
                expect(proj.formattedCap).not.toBe('—');
                // Remaining = $200 * 0.00001? Wait: remainingFraction = 0.00001 -> $0.002 (< $0.01 micro-cost!)
                const microProj = est.project(key, { currency: code, remainingFraction: 0.00001 });
                expect(microProj.formattedRemaining.startsWith('<')).toBe(true);
            }

            // Bound custom FX rate applied when matching CAD, ignored when mismatched against JPY
            const cadCustom = est.project(key, {
                currency: { code: 'CAD', customRatePerUsd: 1.5, customFxCurrency: 'CAD' },
            });
            expect(cadCustom.isCustomFxRate).toBe(true);
            expect(cadCustom.fxRatePerUsd).toBe(1.5);
            expect(cadCustom.formattedCap).toBe('~CA$300.00');
            expect(cadCustom.formattedCapDual).toBe('~CA$300.00 ($200.00)');

            const jpyMismatch = est.project(key, {
                currency: { code: 'JPY', customRatePerUsd: 1.5, customFxCurrency: 'CAD' },
            });
            expect(jpyMismatch.isCustomFxRate).toBe(false);
            expect(jpyMismatch.fxRatePerUsd).toBe(154);
            expect(jpyMismatch.formattedCap).toBe('~JP¥30,800');
        });
    });

    describe('2. Six Statistical & Multi-Host Corner-Case Guards', () => {
        it('Guard #1: enforces monotonic min(remainingFraction) under App LS vs idle IDE Hub LS float oscillation', () => {
            const est = new QuotaCapEstimator();
            const key = { account: 'u@x.com', pool: 'gemini', window: '5h' as const };
            const t0 = 1_700_000_000_000;
            const resetEpoch = t0 + 18_000_000;

            est.observe({ ...key, remainingFraction: 0.9984048, resetEpoch, observedAtMs: t0 });
            // Active App LS reports 0.9966176 after a local call ($0.08936)
            est.observe({
                ...key,
                remainingFraction: 0.9966176,
                resetEpoch,
                observedAtMs: t0 + 5_000,
                costUsdDelta: 0.08936,
                localCallCount: 1,
            });
            const burnAfterFirstDrop = est.getActiveCycle(key)!.pairedBurnFraction;
            expect(burnAfterFirstDrop).toBeCloseTo(0.9984048 - 0.9966176, 7);

            // Idle IDE Hub LS polls 5s later with stale higher float 0.9984048, then App LS repeats 0.9966176
            est.observe({ ...key, remainingFraction: 0.9984048, resetEpoch, observedAtMs: t0 + 10_000 });
            est.observe({ ...key, remainingFraction: 0.9966176, resetEpoch, observedAtMs: t0 + 15_000 });

            const afterOscillation = est.getActiveCycle(key)!;
            expect(afterOscillation.monotonicFraction).toBeCloseTo(0.9966176, 7);
            expect(afterOscillation.pairedBurnFraction).toBeCloseTo(burnAfterFirstDrop, 7);
            expect(afterOscillation.pairedCostUsd).toBeCloseTo(0.08936, 6);
        });

        it('Guard #2: buffers 100% plateau spend on fresh reset, but anchors at first <1.0 on unverified mid-cycle 100% attach', () => {
            const t0 = 1_700_000_000_000;

            // Case A: Fresh reset proof (untouched null resetTime at 1.0) -> folds plateau spend once <1.0
            const freshEst = new QuotaCapEstimator();
            const keyA = { account: 'a@x.com', pool: 'premium', window: '5h' as const };
            freshEst.observe({ ...keyA, remainingFraction: 1, resetTime: null, observedAtMs: t0 });
            freshEst.observe({
                ...keyA,
                remainingFraction: 1,
                resetEpoch: t0 + 18_000_000,
                observedAtMs: t0 + 15_000,
                costUsdDelta: 1.0,
                localCallCount: 1,
            });
            freshEst.observe({
                ...keyA,
                remainingFraction: 0.95,
                resetEpoch: t0 + 18_000_000,
                observedAtMs: t0 + 30_000,
                costUsdDelta: 1.5,
                localCallCount: 2,
            });
            expect(freshEst.project(keyA).impliedCapUsd).toBeCloseTo(50, 5); // ($1.0 + $1.5) / 0.05 = $50

            // Case B: Mid-cycle attach at 1.0 with already-ticking resetEpoch and no fresh proof -> ignores plateau spend
            const midEst = new QuotaCapEstimator();
            const keyB = { account: 'b@x.com', pool: 'premium', window: '5h' as const };
            const existingReset = t0 + 9_000_000;
            midEst.observe({ ...keyB, remainingFraction: 1, resetEpoch: existingReset, observedAtMs: t0 });
            midEst.observe({
                ...keyB,
                remainingFraction: 1,
                resetEpoch: existingReset,
                observedAtMs: t0 + 15_000,
                costUsdDelta: 3.0, // unknown plateau grace spend — must NOT inflate cap
                localCallCount: 2,
            });
            // First <1.0 observation sets post-plateau anchor at 0.99
            midEst.observe({
                ...keyB,
                remainingFraction: 0.99,
                resetEpoch: existingReset,
                observedAtMs: t0 + 30_000,
                costUsdDelta: 0.5,
                localCallCount: 1,
            });
            // Next 5% drop (0.99 -> 0.94) with $2.50 spend -> clean $50 cap
            midEst.observe({
                ...keyB,
                remainingFraction: 0.94,
                resetEpoch: existingReset,
                observedAtMs: t0 + 60_000,
                costUsdDelta: 2.5,
                localCallCount: 3,
            });
            expect(midEst.project(keyB).impliedCapUsd).toBeCloseTo(50, 5);
        });

        it('Guard #3: freezes paired accumulation immediately at remainingFraction <= 0 so AI-Credit overages never inflate cap', () => {
            const est = new QuotaCapEstimator();
            const key = { account: 'overage@x.com', pool: 'premium', window: '5h' as const };
            const t0 = 1_700_000_000_000;
            const resetEpoch = t0 + 18_000_000;

            est.observe({ ...key, remainingFraction: 0.50, resetEpoch, observedAtMs: t0 });
            est.observe({
                ...key,
                remainingFraction: 0.10, // 40% burn, $16 spend -> $40 cap
                resetEpoch,
                observedAtMs: t0 + 60_000,
                costUsdDelta: 16,
                localCallCount: 8,
            });
            expect(est.project(key).impliedCapUsd).toBeCloseTo(40, 5);

            // Hits 0% with boundary overshoot + keeps spending $25 on AI-Credit Overages
            est.observe({
                ...key,
                remainingFraction: 0,
                resetEpoch,
                observedAtMs: t0 + 120_000,
                costUsdDelta: 10,
                localCallCount: 3,
            });
            est.observe({
                ...key,
                remainingFraction: 0,
                resetEpoch,
                observedAtMs: t0 + 180_000,
                costUsdDelta: 15,
                localCallCount: 5,
            });

            const proj = est.project(key);
            expect(proj.frozenAtZero).toBe(true);
            expect(proj.impliedCapUsd).toBeCloseTo(40, 5);
            expect(proj.impliedRemainingUsd).toBe(0);
            expect(proj.impliedUsedUsd).toBeCloseTo(40, 5);
            expect(est.getActiveCycle(key)!.overageIgnoredCostUsd).toBeCloseTo(25, 5);
        });

        it('Guard #4: excludes >2h offline gaps and >=2% unattributed other-device drops while pairing LS-lagged local spend', () => {
            const est = new QuotaCapEstimator();
            const key = { account: 'multi@x.com', pool: 'gemini', window: '7d' as const };
            const t0 = 1_700_000_000_000;
            const resetEpoch = t0 + 7 * 86_400_000;

            est.observe({ ...key, remainingFraction: 0.90, resetEpoch, observedAtMs: t0 });
            // Local turn finishes at t+10s ($5.00), LS cache still says 0.90; LS drops to 0.85 at t+35s
            est.observe({
                ...key,
                remainingFraction: 0.90,
                resetEpoch,
                observedAtMs: t0 + 10_000,
                costUsdDelta: 5.0,
                localCallCount: 2,
            });
            est.observe({
                ...key,
                remainingFraction: 0.85,
                resetEpoch,
                observedAtMs: t0 + 35_000,
            });
            expect(est.project(key).impliedCapUsd).toBeCloseTo(100, 5);

            // Other device consumes 15% quota (0.85 -> 0.70) while this machine is idle (0 calls, $0)
            est.observe({
                ...key,
                remainingFraction: 0.70,
                resetEpoch,
                observedAtMs: t0 + 600_000,
                costUsdDelta: 0,
                localCallCount: 0,
            });
            const afterOtherDevice = est.project(key);
            expect(afterOtherDevice.impliedCapUsd).toBeCloseTo(100, 5); // NOT shrunk to $5 / 0.20 = $25!
            expect(afterOtherDevice.unattributedBurnFraction).toBeCloseTo(0.15, 5);
            expect(afterOtherDevice.impliedRemainingUsd).toBeCloseTo(70, 5);

            // Laptop sleeps for 3 hours (> OFFLINE_GAP_MS) and wakes up at 0.50
            const wakeTime = t0 + 600_000 + OFFLINE_GAP_MS + 3_600_000;
            est.observe({
                ...key,
                remainingFraction: 0.50,
                resetEpoch,
                observedAtMs: wakeTime,
            });
            // Subsequent local turn (0.50 -> 0.45, $5.00) pairs cleanly
            est.observe({
                ...key,
                remainingFraction: 0.45,
                resetEpoch,
                observedAtMs: wakeTime + 30_000,
                costUsdDelta: 5.0,
                localCallCount: 2,
            });
            expect(est.project(key).impliedCapUsd).toBeCloseTo(100, 5);
        });

        it('Guard #5: isolates BYOK/custom models, deduplicates callIds, and marks unpriced cycles partial_unpriced', () => {
            expect(isCustomModelForQuotaCap('custom-deepseek-r1')).toBe(true);
            expect(isCustomModelForQuotaCap('ollama/qwen3')).toBe(true);
            expect(isCustomModelForQuotaCap('MODEL_PLACEHOLDER_M535', 'Gemini 4 Neon')).toBe(false);
            expect(isCustomModelForQuotaCap('', 'Orchestrator (Custom)')).toBe(false);

            const est = new QuotaCapEstimator();
            const key = { account: 'u@x.com', pool: 'gemini', window: '5h' as const };
            const t0 = 1_700_000_000_000;
            const resetEpoch = t0 + 18_000_000;

            est.observe({ ...key, remainingFraction: 0.90, resetEpoch, observedAtMs: t0 });
            // Pass duplicate callIds + BYOK call + 1 unpriced call alongside 3 priced calls (1/4 = 25% >= 5% unpriced)
            const calls = [
                { callId: 'c1', model: 'gemini-4-neon', costUsd: 1.0, inputTokens: 1000, outputTokens: 200 },
                { callId: 'c1', model: 'gemini-4-neon', costUsd: 1.0, inputTokens: 1000, outputTokens: 200 }, // duplicate!
                { callId: 'c2', model: 'gemini-4-neon', costUsd: 1.0, inputTokens: 1000, outputTokens: 200 },
                { callId: 'c3', model: 'gemini-4-neon', costUsd: 1.0, inputTokens: 1000, outputTokens: 200 },
                { callId: 'c-byok', model: 'custom-local-llm', costUsd: 99.0 }, // BYOK ignored!
                { callId: 'c-unpriced', model: 'orchestrator-strict', costUsd: null, isPriced: false }, // unpriced!
            ];
            est.observe({
                ...key,
                remainingFraction: 0.80,
                resetEpoch,
                observedAtMs: t0 + 30_000,
                calls,
            });

            const active = est.getActiveCycle(key)!;
            expect(active.pairedCostUsd).toBeCloseTo(3.0, 5); // c1 deduped, c-byok ignored
            expect(active.pricedCallCount).toBe(3);
            expect(active.unpricedCallCount).toBe(1);
            expect(active.contaminated).toBe('partial_unpriced');

            // Custom-model active session projection returns custom_model_isolated
            const byokProj = est.project(key, { isCustomModelActive: true });
            expect(byokProj.provenance).toBe('custom_model_isolated');
            expect(byokProj.isEstimated).toBe(false);

            // Settled contaminated cycle does NOT pollute rolling median
            est.settleCycle(key, t0 + 60_000);
            expect(est.project(key).rollingMedianCapUsd).toBeNull();
        });

        it('Guard #6: bounds settled cycle history to 30 (5h) and 16 (7d) and tolerates <=60s resetEpoch jitter', () => {
            const est = new QuotaCapEstimator();
            const key5h = { account: 'cap@x.com', pool: 'gemini', window: '5h' as const };
            const key7d = { account: 'cap@x.com', pool: 'gemini', window: '7d' as const };
            const base = 1_700_000_000_000;

            // Jitter test (30s resetTime shift within 60s tolerance does NOT split cycle)
            est.observe({ ...key5h, remainingFraction: 0.90, resetEpoch: base + 18_000_000, observedAtMs: base });
            est.observe({
                ...key5h,
                remainingFraction: 0.85,
                resetEpoch: base + 18_030_000, // +30s jitter
                observedAtMs: base + 10_000,
                costUsdDelta: 2.5,
                localCallCount: 2,
            });
            expect(est.getSettledHistory(key5h).length).toBe(0);

            // Push 35 5h cycles & 20 7d cycles across reset rollovers
            for (let i = 1; i <= 35; i++) {
                const start = base + i * 20_000_000;
                const reset = start + 18_000_000;
                est.observe({ ...key5h, remainingFraction: 1, resetEpoch: reset, isFreshReset: true, observedAtMs: start });
                est.observe({
                    ...key5h,
                    remainingFraction: 0.90,
                    resetEpoch: reset,
                    observedAtMs: start + 10_000,
                    costUsdDelta: 4.0 + i * 0.1,
                    localCallCount: 2,
                });
                est.settleCycle(key5h, start + 20_000);
            }
            for (let i = 1; i <= 20; i++) {
                const start = base + i * 700_000_000;
                const reset = start + 604_800_000;
                est.observe({ ...key7d, remainingFraction: 1, resetEpoch: reset, isFreshReset: true, observedAtMs: start });
                est.observe({
                    ...key7d,
                    remainingFraction: 0.90,
                    resetEpoch: reset,
                    observedAtMs: start + 10_000,
                    costUsdDelta: 15.0 + i * 0.5,
                    localCallCount: 5,
                });
                est.settleCycle(key7d, start + 20_000);
            }

            expect(est.getSettledHistory(key5h).length).toBe(MAX_5H_CYCLE_HISTORY);
            expect(est.getSettledHistory(key7d).length).toBe(MAX_7D_CYCLE_HISTORY);
        });
    });

    describe('3. Shrinkage / Expansion Detection, Pin Baseline & Workload-Mix Attribution (A2)', () => {
        const makeCycle = (
            resetEpoch: number,
            impliedCapUsd: number,
            cacheHitPct: number | null,
            dominantModel: string | null,
        ) => ({
            resetEpoch,
            settledAtMs: resetEpoch,
            pairedCostUsd: impliedCapUsd * 0.1,
            pairedBurnFraction: 0.1,
            impliedCapUsd,
            confidence: 'calibrated' as const,
            cacheHitPct,
            outputSharePct: 0.1,
            dominantModel,
            contaminated: null,
        });

        it('distinguishes stable, shrunk, expanded, cache_shift, and model_shift accurately', () => {
            const history = [
                makeCycle(1000, 50, 0.85, 'gemini-4-neon'),
                makeCycle(2000, 52, 0.83, 'gemini-4-neon'),
                makeCycle(3000, 48, 0.87, 'gemini-4-neon'),
            ];

            // 1. Within ±15% -> stable
            const stable = evaluateQuotaCapBaselineComparison({
                subject: { impliedCapUsd: 46, pairedBurnFraction: 0.1, cacheHitPct: 0.84, dominantModel: 'gemini-4-neon' },
                history,
            });
            expect(stable.status).toBe('stable');
            expect(stable.baselineSource).toBe('rolling_median');
            expect(stable.baselineCapUsd).toBe(50);

            // 2. -30% drop with SAME model & SAME cache hit -> shrunk!
            const shrunk = evaluateQuotaCapBaselineComparison({
                subject: { impliedCapUsd: 35, pairedBurnFraction: 0.1, cacheHitPct: 0.82, dominantModel: 'gemini-4-neon' },
                history,
            });
            expect(shrunk.status).toBe('shrunk');
            expect(shrunk.deltaPct).toBeCloseTo(-0.30, 5);

            // 3. -30% drop accompanied by >=20% cache hit drop (0.85 -> 0.45) -> mix_shift_likely (cache_shift)!
            const cacheShift = evaluateQuotaCapBaselineComparison({
                subject: { impliedCapUsd: 35, pairedBurnFraction: 0.1, cacheHitPct: 0.45, dominantModel: 'gemini-4-neon' },
                history,
            });
            expect(cacheShift.status).toBe('mix_shift_likely');
            expect(cacheShift.mixNoteReason).toBe('cache_shift');

            // 4. +40% jump accompanied by model switch -> mix_shift_likely (model_shift)!
            const modelShift = evaluateQuotaCapBaselineComparison({
                subject: { impliedCapUsd: 70, pairedBurnFraction: 0.1, cacheHitPct: 0.85, dominantModel: 'gemini-4-hydrogen' },
                history,
            });
            expect(modelShift.status).toBe('mix_shift_likely');
            expect(modelShift.mixNoteReason).toBe('model_shift');

            // 5. +25% jump with same model & cache -> expanded!
            const expanded = evaluateQuotaCapBaselineComparison({
                subject: { impliedCapUsd: 62.5, pairedBurnFraction: 0.1, cacheHitPct: 0.85, dominantModel: 'gemini-4-neon' },
                history,
            });
            expect(expanded.status).toBe('expanded');
        });

        it('supports pinBaseline and unpinBaseline overriding rolling_median', () => {
            const est = new QuotaCapEstimator();
            const key = { account: 'pin@x.com', pool: 'premium', window: '5h' as const };
            const t0 = 1_700_000_000_000;

            est.observe({ ...key, remainingFraction: 0.90, resetEpoch: t0 + 18_000_000, observedAtMs: t0 });
            est.observe({
                ...key,
                remainingFraction: 0.80,
                resetEpoch: t0 + 18_000_000,
                observedAtMs: t0 + 20_000,
                costUsdDelta: 6.0, // $60 cap
                localCallCount: 4,
                cacheHitPct: 80, // 0..100 input normalized to 0.80
                dominantModelHint: 'claude-opus-5-5',
            });

            const pinned = est.pinBaseline(key, { impliedCapUsd: 80, cacheHitPct: 0.80, dominantModel: 'claude-opus-5-5' }, t0 + 25_000);
            expect(pinned?.impliedCapUsd).toBe(80);

            const projPinned = est.project(key);
            expect(projPinned.comparison.baselineSource).toBe('pinned');
            expect(projPinned.comparison.status).toBe('shrunk'); // 60 vs 80 = -25%
            expect(projPinned.comparison.deltaPct).toBeCloseTo(-0.25, 5);

            expect(est.unpinBaseline(key, t0 + 30_000)).toBe(true);
            expect(est.getPinnedBaseline(key)).toBeNull();
            expect(est.project(key).comparison.status).toBe('insufficient_history');
        });
    });

    describe('4. Lossless Idempotent 3-Way State Merge (mergeQuotaCapState3Way)', () => {
        it('deduplicates shared callIds across App + IDE, sums disjoint calls, auto-settles superseded epochs, and is strictly idempotent', () => {
            const key = { account: 'sync@x.com', pool: 'gemini', window: '5h' as const };
            const t0 = 1_700_000_000_000;
            const epoch1 = t0 + 18_000_000;

            const baseEst = new QuotaCapEstimator();
            baseEst.observe({ ...key, remainingFraction: 1, resetEpoch: epoch1, isFreshReset: true, observedAtMs: t0 });
            baseEst.observe({
                ...key,
                remainingFraction: 0.96,
                resetEpoch: epoch1,
                observedAtMs: t0 + 10_000,
                calls: [{ callId: 'shared-1', model: 'gemini-4-neon', costUsd: 2.0 }],
            });
            const baseState = baseEst.serialize();

            // App host observes shared-1 (dedup) + app-only-2 ($1.50) at fraction 0.93
            const appEst = QuotaCapEstimator.deserialize(baseState);
            appEst.observe({
                ...key,
                remainingFraction: 0.93,
                resetEpoch: epoch1,
                observedAtMs: t0 + 20_000,
                calls: [
                    { callId: 'shared-1', model: 'gemini-4-neon', costUsd: 2.0 },
                    { callId: 'app-only-2', model: 'gemini-4-neon', costUsd: 1.5 },
                ],
            });
            appEst.pinBaseline(key, { impliedCapUsd: 50 }, t0 + 21_000);

            // IDE host observes ide-only-3 ($1.50) at fraction 0.90 (total true spend = $5.00, burn = 0.10 -> $50 cap)
            const ideEst = QuotaCapEstimator.deserialize(baseState);
            ideEst.observe({
                ...key,
                remainingFraction: 0.90,
                resetEpoch: epoch1,
                observedAtMs: t0 + 25_000,
                calls: [{ callId: 'ide-only-3', model: 'gemini-4-neon', costUsd: 1.5 }],
            });

            const merged = mergeQuotaCapState3Way(baseState, appEst.serialize(), ideEst.serialize());
            const replayApp = mergeQuotaCapState3Way(baseState, merged, appEst.serialize());
            const replayIde = mergeQuotaCapState3Way(baseState, merged, ideEst.serialize());

            // Strict idempotency
            expect(replayApp).toEqual(merged);
            expect(replayIde).toEqual(merged);

            const restored = QuotaCapEstimator.deserialize(merged);
            const proj = restored.project(key);
            expect(proj.pairedCostUsd).toBeCloseTo(5.0, 5);
            expect(proj.pairedBurnFraction).toBeCloseTo(0.10, 5);
            expect(proj.impliedCapUsd).toBeCloseTo(50, 5);
            expect(proj.pinnedBaseline?.impliedCapUsd).toBe(50);

            // Peer host advances to epoch2 -> merge auto-settles epoch1 into settledCycles!
            const epoch2 = epoch1 + 18_000_000;
            const nextHost = QuotaCapEstimator.deserialize(merged);
            nextHost.observe({ ...key, remainingFraction: 1, resetEpoch: epoch2, observedAtMs: epoch1 + 5_000 });
            nextHost.unpinBaseline(key, epoch1 + 6_000);

            const afterRollover = mergeQuotaCapState3Way(merged, merged, nextHost.serialize());
            const finalEst = QuotaCapEstimator.deserialize(afterRollover);
            expect(finalEst.getSettledHistory(key).length).toBe(1);
            expect(finalEst.getSettledHistory(key)[0].impliedCapUsd).toBeCloseTo(50, 5);
            expect(finalEst.getPinnedBaseline(key)).toBeNull();
        });

        it('reconciles active App spend against concurrent idle IDE unattributed drop with exact conservation', () => {
            const key = { account: 'dual@x.com', pool: 'gemini', window: '5h' as const };
            const t0 = 1_700_000_000_000;
            const epoch = t0 + 18_000_000;

            const base = new QuotaCapEstimator();
            base.observe({ ...key, remainingFraction: 0.90, resetEpoch: epoch, observedAtMs: t0 });
            const baseSnap = base.serialize();

            // Active App runs $2.50 turn (0.90 -> 0.85)
            const activeApp = QuotaCapEstimator.deserialize(baseSnap);
            activeApp.observe({
                ...key,
                remainingFraction: 0.85,
                resetEpoch: epoch,
                observedAtMs: t0 + 15_000,
                calls: [{ callId: 'app-turn-1', model: 'gemini-4-neon', costUsd: 2.5 }],
            });

            // Idle IDE polls the same 0.90 -> 0.85 drop with 0 IDE calls (locally marked unattributed = 0.05)
            const idleIde = QuotaCapEstimator.deserialize(baseSnap);
            idleIde.observe({
                ...key,
                remainingFraction: 0.85,
                resetEpoch: epoch,
                observedAtMs: t0 + 16_000,
            });
            expect(idleIde.getActiveCycle(key)!.unattributedBurnFraction).toBeCloseTo(0.05, 6);

            const merged = mergeQuotaCapState3Way(baseSnap, activeApp.serialize(), idleIde.serialize());
            const replayIde = mergeQuotaCapState3Way(baseSnap, merged, idleIde.serialize());
            expect(replayIde).toEqual(merged);

            const proj = QuotaCapEstimator.deserialize(merged).project(key);
            expect(proj.pairedBurnFraction).toBeCloseTo(0.05, 6);
            expect(proj.unattributedBurnFraction).toBe(0);
            expect(proj.impliedCapUsd).toBeCloseTo(50, 5);
        });
    });

    describe('5. v1.18.4 Bilingual i18n Formatters & Narrow-Pane Compacting', () => {
        it('formats EN, ZH, Both, narrow <=480px compacting, provenance, baseline badges, and call-log scopes', () => {
            expect(V1184_TRANSLATION_KEYS.size).toBeGreaterThanOrEqual(30);
            expect(resolveQuotaCapSeriesKey({ account: 'U@X.COM', pool: '3p', window: 'weekly' }).seriesKey).toBe('u@x.com|premium|7d');

            const est = new QuotaCapEstimator();
            const key = { account: 'u@x.com', pool: 'gemini', window: '5h' as const };
            est.observe({ ...key, remainingFraction: 0.90, resetEpoch: 1_800_000_000_000, observedAtMs: 1_799_990_000_000 });
            est.observe({
                ...key,
                remainingFraction: 0.80,
                resetEpoch: 1_800_000_000_000,
                observedAtMs: 1_799_990_030_000,
                costUsdDelta: 5.0,
                localCallCount: 3,
            });
            const proj = est.project(key);

            expect(formatQuotaCapValueText(proj, { lang: 'en' })).toBe('~$40.00 left / ~$50.00 est.');
            expect(formatQuotaCapValueText(proj, { lang: 'zh' })).toBe('约剩 $40.00 / 总配额 ~$50.00');
            expect(formatQuotaCapValueText(proj, { lang: 'both', viewportWidthPx: 960, hostLocale: 'zh-CN' })).toContain('~$40.00 left / ~$50.00 est.');
            expect(formatQuotaCapValueText(proj, { lang: 'both', viewportWidthPx: 960, hostLocale: 'zh-CN' })).toContain('约剩 $40.00 / 总配额 ~$50.00');
            // Narrow AUX_PANE (<=480px) compacts 'both' to primary host language ('zh')
            expect(formatQuotaCapValueText(proj, { lang: 'both', viewportWidthPx: 360, hostLocale: 'zh-CN' })).toBe('约剩 $40.00 / 总配额 ~$50.00');
            expect(formatQuotaCapValueText(proj, { lang: 'en', compact: true })).toBe('~$40.00 / ~$50.00');

            expect(formatQuotaCapProvenanceLabel('live_cycle', 'preliminary', 'en')).toBe('Preliminary (<5% used)');
            expect(formatQuotaCapProvenanceLabel('historical_median', 'calibrated', 'zh')).toBe('按以往周期估算');
            expect(formatQuotaCapProvenanceLabel('historical_median', 'calibrated', 'en')).toBe('Estimated from past cycles');
            expect(formatQuotaCapBaselineBadge({ status: 'shrunk', deltaPct: -0.25 }, 'en')).toBe('Lower vs Baseline (-25%)');
            expect(formatQuotaCapMixShiftNote({ status: 'mix_shift_likely', mixNoteReason: 'cache_shift' }, 'zh')).toContain('提示词缓存');
            expect(formatRecentCallsScopeLabel('current_cycle', 'zh')).toBe('当前周期 / 今日');
            expect(formatRecentCallsScopeLabel('active_session', 'en')).toBe('Active Session');
            expect(formatRecentCallsScopeLabel('all_retained', 'en')).toBe('All Retained History');

            setLanguageInMemory('both');
            expect(resolveIdePerViewLanguage(420, { vscodeLanguage: 'zh-CN' })).toBe('zh');
            expect(resolveIdePerViewLanguage(1024, { vscodeLanguage: 'zh-CN' })).toBe('both');
        });
    });

    describe('6. v2 Pool-Weighted Valuation (CC-32), 7-State OLS (CC-33 / D05) & Custom 4-Part Keys (CC-35 / D06)', () => {
        it('CC-32: keeps pool_baseline_weighted C_pool invariant across Neon (w=1) and Carbon (w=3), pre-resolves M537/M667, and excludes unattributable intervals', () => {
            const est = new QuotaCapEstimator();
            const key = { account: 'pool@x.com', pool: 'gemini', window: '5h' as const };
            const t0 = Date.parse('2026-12-08T00:00:00Z');
            const resetEpoch = t0 + 5 * 3600_000;

            est.observe({ ...key, remainingFraction: 1, resetTime: null, observedAtMs: t0 });
            // Turn 1: Neon (w=1) spends $3.00 for 5% drop (1.00 -> 0.95) => C_pool = $60
            est.observe({
                ...key,
                remainingFraction: 0.95,
                resetEpoch,
                observedAtMs: t0 + 20_000,
                calls: [{ callId: 'n1', timestampMs: t0 + 15_000, model: 'MODEL_PLACEHOLDER_M537', costUsd: 3.0, isPriced: true }],
            });
            // Turn 2: Carbon (w=3) spends $1.00 for 5% drop (0.95 -> 0.90) => weighted = $3.00, C_pool stays $60!
            est.observe({
                ...key,
                remainingFraction: 0.90,
                resetEpoch,
                observedAtMs: t0 + 40_000,
                calls: [{ callId: 'c1', timestampMs: t0 + 35_000, model: 'MODEL_PLACEHOLDER_M427', costUsd: 1.0, isPriced: true }],
            });
            // Turn 3: Unpriced strict call across 10% drop (0.90 -> 0.80) => excluded from BOTH numerator and denominator!
            est.observe({
                ...key,
                remainingFraction: 0.80,
                resetEpoch,
                observedAtMs: t0 + 60_000,
                calls: [{ callId: 'strict-u1', timestampMs: t0 + 55_000, model: 'MODEL_PLACEHOLDER_M537', costUsd: null, isPriced: false }],
            });

            const rawProj = est.project(key, { valuationBasis: 'actual_api_1x' });
            expect(rawProj.pairedCostUsd).toBeCloseTo(4.0, 5);
            expect(rawProj.pairedBurnFraction).toBeCloseTo(0.10, 5); // 0.10 unpriced drop excluded from denominator!
            expect(rawProj.impliedCapUsd).toBeCloseTo(40, 5);
            expect(rawProj.impliedPoolBaselineCapUsd).toBeCloseTo(60, 5);

            const weightedNeon = est.project(key, {
                valuationBasis: 'pool_baseline_weighted',
                activeModel: 'MODEL_PLACEHOLDER_M537',
                orchestratorPricingMode: 'mapped',
            });
            expect(weightedNeon.impliedCapUsd).toBeCloseTo(60, 5);
            expect(weightedNeon.activeModelWeight).toBe(1.0);
            expect(weightedNeon.activeModelRemainingUsd).toBeCloseTo(0.80 * 60, 5);
            expect(weightedNeon.activeModelUnavailableReason).toBeNull();

            const weightedCarbon = est.project(key, {
                valuationBasis: 'pool_baseline_weighted',
                activeModel: 'MODEL_PLACEHOLDER_M667',
                orchestratorPricingMode: 'mapped',
            });
            expect(weightedCarbon.activeModelWeight).toBe(3.0);
            expect(weightedCarbon.activeModelRemainingUsd).toBeCloseTo((0.80 * 60) / 3, 5);

            const strictOrch = est.project(key, {
                valuationBasis: 'pool_baseline_weighted',
                activeModel: 'MODEL_PLACEHOLDER_M537',
                orchestratorPricingMode: 'strict',
            });
            expect(strictOrch.activeModelRemainingUsd).toBeNull();
            expect(strictOrch.activeModelUnavailableReason).toBe('unpriced_strict_route');

            const unknownModel = est.project(key, {
                valuationBasis: 'pool_baseline_weighted',
                activeModel: 'mystery-unverified-model',
            });
            expect(unknownModel.activeModelRemainingUsd).toBeNull();
            expect(unknownModel.activeModelUnavailableReason).toBe('unknown_model_weight');
            expect(QUOTA_CAP_DISCLAIMER_EN).toContain('<= 0% overage');
            expect(QUOTA_CAP_DISCLAIMER_ZH).toContain('<= 0% 超额');
        });

        it('CC-32: enforces float-tolerant unhalved L1 >= 0.15 - 1e-9 boundary (0.149 normal vs exact 0.15 & 0.151 mix_shift_likely)', () => {
            expect(L1_MIX_SHIFT_THRESHOLD).toBe(0.15);
            expect(L1_MIX_SHIFT_EPS).toBe(1e-9);

            const baseHistory = [
                {
                    resetEpoch: 1000,
                    settledAtMs: 1000,
                    pairedCostUsd: 10,
                    pairedBurnFraction: 0.2,
                    impliedCapUsd: 50,
                    confidence: 'calibrated' as const,
                    cacheHitPct: 0.80,
                    outputSharePct: 0.1,
                    dominantModel: 'gemini-4-neon',
                    modelCosts: { 'gemini-4-neon': 5.0, 'gemini-4-carbon': 5.0 },
                    contaminated: null,
                },
                {
                    resetEpoch: 2000,
                    settledAtMs: 2000,
                    pairedCostUsd: 10,
                    pairedBurnFraction: 0.2,
                    impliedCapUsd: 50,
                    confidence: 'calibrated' as const,
                    cacheHitPct: 0.80,
                    outputSharePct: 0.1,
                    dominantModel: 'gemini-4-neon',
                    modelCosts: { 'gemini-4-neon': 5.0, 'gemini-4-carbon': 5.0 },
                    contaminated: null,
                },
            ];

            // 1. L1 = |0.5745 - 0.5| + |0.4255 - 0.5| = 0.149 < 0.15 - 1e-9 -> 'shrunk' (not mix_shift_likely)
            const l1_149 = computeModelShareL1Distance(
                { 'gemini-4-neon': 57.45, 'gemini-4-carbon': 42.55 },
                { 'gemini-4-neon': 50, 'gemini-4-carbon': 50 },
            )!;
            expect(l1_149).toBeCloseTo(0.149, 12);
            const cmp149 = evaluateQuotaCapBaselineComparison({
                subject: {
                    impliedCapUsd: 35,
                    pairedBurnFraction: 0.2,
                    cacheHitPct: 0.80,
                    dominantModel: 'gemini-4-carbon',
                    modelCosts: { 'gemini-4-neon': 57.45, 'gemini-4-carbon': 42.55 },
                },
                history: baseHistory,
            });
            expect(cmp149.status).toBe('shrunk');

            // 2. Exact mathematical L1 = 0.15 (IEEE-754 0.14999999999999997) >= 0.15 - 1e-9 -> 'mix_shift_likely'!
            const cmp150 = evaluateQuotaCapBaselineComparison({
                subject: {
                    impliedCapUsd: 35,
                    pairedBurnFraction: 0.2,
                    cacheHitPct: 0.80,
                    dominantModel: 'gemini-4-neon',
                    modelCosts: { 'gemini-4-neon': 57.5, 'gemini-4-carbon': 42.5 },
                },
                history: baseHistory,
            });
            expect(cmp150.status).toBe('mix_shift_likely');
            expect(cmp150.mixNoteReason).toBe('model_shift');

            // 3. L1 = 0.151 -> 'mix_shift_likely'
            const cmp151 = evaluateQuotaCapBaselineComparison({
                subject: {
                    impliedCapUsd: 35,
                    pairedBurnFraction: 0.2,
                    cacheHitPct: 0.80,
                    dominantModel: 'gemini-4-neon',
                    modelCosts: { 'gemini-4-neon': 57.55, 'gemini-4-carbon': 42.45 },
                },
                history: baseHistory,
            });
            expect(cmp151.status).toBe('mix_shift_likely');
        });

        it('CC-32: applies 60m 7d cache-lag grace at BOTH pending expiry and late ingestion, plus single-account CLI pairing', () => {
            expect(resolveCacheLagGraceMs('5h')).toBe(LS_CACHE_LAG_GRACE_5H_MS);
            expect(resolveCacheLagGraceMs('7d')).toBe(LS_CACHE_LAG_GRACE_7D_MS);
            expect(resolveCacheLagGraceMs('weekly')).toBe(3_600_000);

            const est = new QuotaCapEstimator();
            const key7d = { account: 'lag@x.com', pool: 'gemini', window: '7d' as const };
            const t0 = 1_750_000_000_000;
            const reset7d = t0 + 7 * 86_400_000;

            est.observe({ ...key7d, remainingFraction: 0.90, resetEpoch: reset7d, observedAtMs: t0 });
            // Late-ingested call stamped 35m earlier (>10m 5h grace, <=60m 7d grace) -> accepted on 7d!
            est.observe({
                ...key7d,
                remainingFraction: 0.90,
                resetEpoch: reset7d,
                observedAtMs: t0 + 40 * 60_000,
                calls: [{ callId: 'late-35m', timestampMs: t0 + 5 * 60_000, model: 'gemini-4-neon', costUsd: 4.0, isPriced: true }],
            });
            // Still alive after another 20m (total age 55m <= 60m) when LS finally drops 0.90 -> 0.88!
            est.observe({
                ...key7d,
                remainingFraction: 0.88,
                resetEpoch: reset7d,
                observedAtMs: t0 + 60 * 60_000,
            });
            expect(est.project(key7d).impliedCapUsd).toBeCloseTo(200, 5);

            // Single-account CLI spend pairing (`knownAccountCount === 1`) vs multi-account quarantine
            const nowDate = new Date();
            const todayKey = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
            const ledger = new DailyLedger(todayKey, 'cli');
            ledger.recordCalls([
                {
                    dedupKey: 'cli-conv:1',
                    cascadeId: 'cli-conv',
                    call: {
                        stepIndices: [1],
                        executionId: 'cli-exec-1',
                        model: 'MODEL_PLACEHOLDER_M535',
                        modelDisplay: 'Gemini 4 Neon (XHigh)',
                        responseModel: 'gemini-4-neon-xhigh',
                        modelAccuracy: 'exact',
                        inputTokens: 100_000,
                        outputTokens: 10_000,
                        thinkingTokens: 0,
                        responseTokens: 10_000,
                        cacheReadTokens: 0,
                        cacheCreationTokens: 0,
                        apiProvider: 'GOOGLE_GEMINI',
                        ttftSeconds: 0.5,
                        streamingSeconds: 2.0,
                        credits: 0,
                        creditType: '',
                        hasError: false,
                        errorMessage: '',
                        contextTokensUsed: 110_000,
                        completionConfig: null,
                        systemPromptSnippet: '',
                        toolCount: 0,
                        toolNames: [],
                        promptSectionTitles: [],
                        promptSnippet: '',
                        promptSource: 'none',
                        messagePromptCount: 0,
                        messageMetadataKeys: [],
                        responseHeaderKeys: [],
                        userMessageAnchors: [],
                        aiSnippetsByStep: {},
                        retries: 0,
                        stopReason: '',
                        retryTokensIn: 0,
                        retryTokensOut: 0,
                        retryCredits: 0,
                        retryErrors: [],
                        timeSinceLastInvocation: 0,
                        tokenBreakdownGroups: [],
                        createdAt: nowDate.toISOString(),
                        latestStableMessageIndex: 0,
                        startStepIndex: 0,
                        checkpointIndex: 0,
                        checkpointSummaries: [],
                        systemContextItems: [],
                        toolCallsByStep: {},
                        contextWindowCapacity: 512_000,
                        accountEmail: 'unverified_cli',
                    },
                    account: 'unverified_cli',
                    surface: 'cli',
                },
            ]);

            const multiAcct = collectPoolCallsForQuotaCap({
                accountEmail: 'solo@user.dev',
                dailyLedger: ledger,
                knownAccountCount: 2,
            });
            expect(multiAcct.get('gemini') ?? []).toHaveLength(0);

            const singleAcct = collectPoolCallsForQuotaCap({
                accountEmail: 'solo@user.dev',
                dailyLedger: ledger,
                knownAccountCount: 1,
                concurrentUnpairedCliActivity: false,
            });
            expect(singleAcct.get('gemini') ?? []).toHaveLength(1);
        });

        it('CC-33 & CC-35 (D05 & D06): enforces 7-state strict-precedence OLS, stepDropE8 >= dtMs, [-5%, +5%] pace deadband, quoted SVG, and custom 4-part keys', () => {
            // D06: 4-part key preserves 'custom' verbatim
            expect(buildWeeklyQuotaSeriesKey({ account: 'A', pool: 'gem', window: '5h', resetEpoch: 123 })).toBe('a|gem|5h|123');
            expect(buildWeeklyQuotaSeriesKey({ account: 'A', pool: 'gem', window: '7d', resetEpoch: 123 })).toBe('a|gem|7d|123');
            expect(buildWeeklyQuotaSeriesKey({ account: 'A', pool: 'gem', window: 'custom', resetEpoch: 123 })).toBe('a|gem|custom|123');

            const H = 3_600_000;
            const t0 = 1_750_000_000_000;

            // 1. reset_pending (wins even over exhausted/flat when nowMs >= resetAtMs)
            expect(evaluateOlsQuotaRunway({
                samples: [{ timestampMs: t0, remainingPct: 0 }],
                nowMs: t0 + 5 * H,
                resetAtMs: t0 + 5 * H,
            }).state).toBe('reset_pending');

            // 2. exhausted (remainingPct <= 0 before resetAtMs)
            expect(evaluateOlsQuotaRunway({
                samples: [{ timestampMs: t0, remainingPct: 0 }],
                nowMs: t0 + H,
                resetAtMs: t0 + 5 * H,
            }).state).toBe('exhausted');

            // 3. insufficient_samples (< 3 points)
            expect(evaluateOlsQuotaRunway({
                samples: [{ timestampMs: t0, remainingPct: 90 }, { timestampMs: t0 + H, remainingPct: 80 }],
                nowMs: t0 + H,
                resetAtMs: t0 + 5 * H,
                windowKind: '5h',
            }).state).toBe('insufficient_samples');

            // 4. reset_time_unknown (missing/zero resetAtMs NEVER falls through to safe_until_reset!)
            const unknownReset = evaluateOlsQuotaRunway({
                samples: [
                    { timestampMs: t0, remainingPct: 90 },
                    { timestampMs: t0 + H, remainingPct: 80 },
                    { timestampMs: t0 + 2 * H, remainingPct: 70 },
                ],
                nowMs: t0 + 2 * H,
                resetAtMs: null,
                windowKind: '5h',
            });
            expect(unknownReset.state).toBe('reset_time_unknown');
            expect(unknownReset.burnRatePctPerHour).toBeCloseTo(10, 4);

            // 5. depletes_before_reset (including 1% remaining with future tZero < resetAtMs!)
            const onePctFutureDeplete = evaluateOlsQuotaRunway({
                samples: [
                    { timestampMs: t0, remainingPct: 21 },
                    { timestampMs: t0 + H, remainingPct: 11 },
                    { timestampMs: t0 + 2 * H, remainingPct: 1 },
                ],
                nowMs: t0 + 2 * H,
                resetAtMs: t0 + 5 * H,
                windowKind: '5h',
            });
            expect(onePctFutureDeplete.state).toBe('depletes_before_reset');
            expect(onePctFutureDeplete.tZeroMs).toBeGreaterThan(t0 + 2 * H);

            // 6. stale_projection_reanchoring (tZero <= nowMs while 0 < remainingPct <= 5 survived past projected zero)
            const staleReanchor = evaluateOlsQuotaRunway({
                samples: [
                    { timestampMs: t0, remainingPct: 21 },
                    { timestampMs: t0 + H, remainingPct: 11 },
                    { timestampMs: t0 + 2 * H, remainingPct: 1 },
                ],
                nowMs: t0 + 2 * H + 15 * 60_000, // 15m past tZero (t0 + 2.1h), within 30m staleness window
                resetAtMs: t0 + 5 * H,
                windowKind: '5h',
            });
            expect(staleReanchor.state).toBe('stale_projection_reanchoring');

            // 7. safe_until_reset + exact stepDropE8 >= dtMs boundary ([144h: 40 -> 148h: 39.856] vs 39.98)
            const weeklyBase = [
                { timestampMs: t0 + 0 * H, remainingPct: 100 },
                { timestampMs: t0 + 44 * H, remainingPct: 100 },
                { timestampMs: t0 + 88 * H, remainingPct: 100 },
                { timestampMs: t0 + 132 * H, remainingPct: 100 },
                { timestampMs: t0 + 136 * H, remainingPct: 80 },
                { timestampMs: t0 + 140 * H, remainingPct: 60 },
                { timestampMs: t0 + 144 * H, remainingPct: 40 },
            ];
            expect(extractActiveBurnSegment([...weeklyBase, { timestampMs: t0 + 148 * H, remainingPct: 39.856 }])).toHaveLength(5);
            expect(evaluateOlsQuotaRunway({
                samples: [...weeklyBase, { timestampMs: t0 + 148 * H, remainingPct: 39.856 }],
                nowMs: t0 + 148 * H,
                resetAtMs: t0 + 168 * H,
                windowKind: '7d',
            }).state).toBe('depletes_before_reset');

            expect(extractActiveBurnSegment([...weeklyBase, { timestampMs: t0 + 148 * H, remainingPct: 39.98 }])).toHaveLength(2);
            expect(evaluateOlsQuotaRunway({
                samples: [...weeklyBase, { timestampMs: t0 + 148 * H, remainingPct: 39.98 }],
                nowMs: t0 + 148 * H,
                resetAtMs: t0 + 168 * H,
                windowKind: '7d',
            }).state).toBe('safe_until_reset');

            // Exact decimal [-5%, +5%] pace deadband
            expect(evaluateQuotaPaceDelta({ usedPct: 32.2, elapsedPct: 27.2 }).paceStatus).toBe('on_pace');
            expect(evaluateQuotaPaceDelta({ usedPct: 3.3, elapsedPct: 8.3 }).paceStatus).toBe('on_pace');
            expect(evaluateQuotaPaceDelta({ usedPct: 32.3, elapsedPct: 27.2 }).paceStatus).toBe('ahead_of_pace');
            expect(evaluateQuotaPaceDelta({ usedPct: 3.1, elapsedPct: 8.3 }).paceStatus).toBe('behind_pace');

            // Quoted SVG builder check
            const { svg } = buildQuotaBurnCurveSvg({
                samples: [
                    { timestampMs: t0, remainingPct: 100 },
                    { timestampMs: t0 + H, remainingPct: 85 },
                    { timestampMs: t0 + 2 * H, remainingPct: 70 },
                ],
                nowMs: t0 + 2 * H,
                resetAtMs: t0 + 5 * H,
                windowKind: '5h',
                impliedCapFormatted: '~$60.00',
                poolLabel: 'Gemini',
            });
            expect(svg).toContain('viewBox="0 0 360 132"');
            expect(svg).toContain('100%</text>');
            expect(svg).toContain('Reset</text>');
            expect(svg).toContain('~$60.00</text>');
            expect(svg).not.toMatch(/NaN|Infinity|令牌/);
        });
    });
});

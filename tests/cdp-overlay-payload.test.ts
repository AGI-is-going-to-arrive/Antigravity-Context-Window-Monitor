import { describe, expect, it } from 'vitest';
import { serializeBoundedOverlayEnvelope, validateCompactFallbackEnvelope, type CdpOverlayExtendedPayload } from '../src/app/cdp-injector';
import { overlayPaint } from '../src/app/cdp-overlay-assets';
import { decodeCompactFallbackEnvelope, selectOverlayQuota, validOverlayPaint } from '../src/client/browser/cdp-overlay-types';
import { makeSwarmOverlayPayload } from './helpers/cdp-overlay-payload';

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

function readings(payload: CdpOverlayExtendedPayload) {
    const envelope = serializeBoundedOverlayEnvelope(payload);
    expect(bytes(envelope)).toBeLessThanOrEqual(1842);
    expect(envelope).not.toHaveProperty('compactFallback');
    if ('compactFallback' in envelope) { throw new Error('Expected full overlay readings'); }
    return JSON.parse(JSON.stringify(envelope)) as CdpOverlayExtendedPayload;
}

describe('Bounded per-window CDP readings', () => {
    it('keeps the actual sidecar fields used by both popovers ahead of duplicate workers and quota details', () => {
        const source = makeSwarmOverlayPayload();
        const original = structuredClone(source);
        expect(bytes(source)).toBeGreaterThan(4000);
        const wire = readings(source);
        expect(wire).toMatchObject({
            modelName: 'Gemini 4 Pro (Orchestrator)', primaryPct: 45.3, primaryPctText: '45.3%',
            contextUsedTokens: 116000, contextEffectiveLimit: 256000, contextNativeLimit: 1000000,
            speedMode: 'decode', outputSpeedTps: 248.3, avgOutputSpeedTps: 156.8, peakOutputSpeedTps: 309.5,
            recentCallCount: 19, ttftMs: 5550, recentCacheHitPct: 97.1, avgCacheHitPct: 96.2, turnCacheState: 'warm',
            estCostUsd: 13.52, estCostFormatted: '$13.52', localCostFormatted: 'A$20.17',
            inputTokens: 18034, outputTokens: 6382, cacheReadTokens: 776820, totalTokens: 801236,
            cumulativeRecordedTokens: 913582194, todayTokens: 12160321, todayCostFormatted: 'A$39.14',
            cumulativeCostFormatted: 'A$2029.56', compactionCount: 2, quotaPoolsTrimmed: true,
            quotaWindowMode: '5h', quotaDirectionMode: 'remaining', showQuotaValue: true, primaryCompactValueText: '$19',
            sessionQuota5hPct: 84, sessionQuotaWeeklyPct: 75, sessionQuota5hReset: '3h 42m', sessionQuotaWeeklyReset: '4d 6h',
            swarmSummary: { activeCount: 7, totalCount: 9 },
            bridgeBinding: source.bridgeBinding, bridgeUrl: source.bridgeUrl, bridgeToken: source.bridgeToken,
        });
        expect(selectOverlayQuota(wire, '5h')).toMatchObject({ win: '5h', rem: 84 });
        expect(selectOverlayQuota(wire, 'tightest')).toMatchObject({ win: '7d', rem: 64 });
        expect(JSON.stringify(wire)).not.toMatch(/swarmWorkers|Member #|synthetic-call|Masked account|synthetic-orchestrator/);
        expect(source).toEqual(original);
    });

    it('preserves preferences, distinct quota owners and telemetry with extreme multilingual details', () => {
        const huge = '组合👩🏽‍💻e\u0301'.repeat(500);
        const source = makeSwarmOverlayPayload({
            language: 'both', modelName: `Orchestrator ${huge}`, measuredModel: huge, subscriptionRoiSummary: huge,
            paletteView: { activeId: 'u-abc12345', base: 'neon', rev: 2, light: { ring: '#562790' }, dark: {} },
            quotaDirectionMode: 'used', quotaWindowMode: '7d', sessionQuotaWeeklyPct: null,
            tightestQuotaPct: 11, tightestQuotaWindowTag: '5h', primaryCompactWindow: '7d',
            primaryCompactPoolKey: 'premium', primaryCompactValueText: '$31',
            quotaPools: [
                { poolKey: 'gemini', label: huge, modelChips: [huge], remainingPct: 84, isCurrentSessionModel: true },
                { poolKey: 'premium', label: huge, modelChips: [huge], remainingPct: 11, weeklyRemainingPct: 31 },
            ],
            swarmSummary: { rootTitle: huge, activeCount: 0, totalCount: 23, members: [{ name: huge }] },
        });
        const wire = readings(source);
        expect(validOverlayPaint(overlayPaint(source))).toBe(true);
        expect(wire).toMatchObject({
            language: 'both', autoThemePair: 'paper-ink', highContrast: true, a11yPatternOverlay: true,
            copyRegister: 'technical', showPanelHoverTooltips: false, privacyMasked: true, fontSizePreset: 'large',
            quotaWindowMode: '7d', quotaDirectionMode: 'used', primaryCompactValueText: '$31',
            swarmSummary: { activeCount: 0, totalCount: 23 }, outputSpeedTps: 248.3, ttftMs: 5550, recentCacheHitPct: 97.1,
            contextUsedTokens: 116000, totalTokens: 801236, estCostUsd: 13.52,
        });
        expect(wire.modelName).toMatch(/^Orchestrator (组合👩🏽‍💻e\u0301)*(组|组合|组合👩🏽‍💻)?…$/u);
        expect(selectOverlayQuota(wire, '7d')).toMatchObject({ win: '7d', rem: 31 });
        expect(selectOverlayQuota(wire, 'tightest')).toMatchObject({ win: '5h', rem: 11 });
        expect(JSON.stringify(wire)).not.toMatch(/palette|paint|u-abc12345|#562790/);
    });

    it('does not borrow readings between targets or replace missing data with zero', () => {
        const idle = makeSwarmOverlayPayload({
            subjectCascadeId: 'idle', isIncomplete: true, primaryPct: null, primaryPctText: '—', contextPct: 0,
            modelName: '', displaySpeedTps: null, outputSpeedTps: null, avgOutputSpeedTps: null, peakOutputSpeedTps: null,
            inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, totalTokens: 0,
            ttftMs: null, recentCacheHitPct: null, avgCacheHitPct: null, estCostUsd: null, estCostFormatted: '—',
            localCostFormatted: null, tightestQuotaPct: null, sessionQuota5hPct: null, sessionQuotaWeeklyPct: null,
            tightestQuotaWindowTag: undefined, quotaPools: [], swarmSummary: null, bridgeToken: 'b'.repeat(64),
        });
        const active = makeSwarmOverlayPayload({
            modelName: 'Zero', primaryPct: 0, contextPct: 0, primaryPctRaw: 0, primaryPctText: '0%', contextUsedTokens: 0,
            displaySpeedTps: 0, outputSpeedTps: 0, ttftMs: 0, avgCacheHitPct: 0, recentCacheHitPct: 0,
            inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, totalTokens: 0, estCostUsd: 0,
            tightestQuotaPct: 0, sessionQuota5hPct: 0, sessionQuotaWeeklyPct: 0,
        });
        const first = readings(active);
        expect(first).toMatchObject({
            modelName: 'Zero', primaryPct: 0, contextUsedTokens: 0, outputSpeedTps: 0, ttftMs: 0, recentCacheHitPct: 0,
            avgCacheHitPct: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, totalTokens: 0, estCostUsd: 0,
            sessionQuota5hPct: 0, sessionQuotaWeeklyPct: 0, tightestQuotaPct: 0, bridgeToken: active.bridgeToken,
        });
        const second = readings(idle);
        expect(second).toMatchObject({ isIncomplete: true, primaryPct: null, modelName: '', bridgeToken: idle.bridgeToken });
        for (const key of ['outputSpeedTps', 'ttftMs', 'recentCacheHitPct', 'estCostUsd', 'swarmSummary',
            'inputTokens', 'outputTokens', 'cacheReadTokens', 'totalTokens'] as const) {
            expect(second[key] == null).toBe(true);
        }
        expect(selectOverlayQuota(second, '5h').rem).toBeNull();
        expect(selectOverlayQuota(second, 'tightest').rem).toBeNull();
        expect(readings(active)).toEqual(first);
    });

    it('prioritizes the selected costs and quota over secondary details for a long bilingual native reading', () => {
        const source = makeSwarmOverlayPayload({
            subjectCascadeId: '11111111-2222-3333-4444-555555555555', language: 'both', actualBasis: 'native',
            modelName: 'Gemini 4 高速（多智能体协调器 Orchestrator）', isWaitingTtft: true,
            speedSampleScope: 'conversation_weighted', speedMode: 'e2e', topBarCostScope: 'today', topBarDensity: 'minimal',
            tightestQuotaPct: 0.23455562998, sessionQuota5hPct: 22.980000000004, sessionQuotaWeeklyPct: 57.5552294,
            compactionWarningActive: true, compactionWarningLevel: 'critical', compactionPct: 133.5286535221,
            estCostUsd: 137.97000599999999, estCostFormatted: '$137.97', localCostFormatted: 'A$205.79',
            todayCostFormatted: 'A$1275.24', cumulativeCostFormatted: 'A$31,222.78', effectiveTheme: 'ink',
            inputTokens: 8013820, outputTokens: 247042, cacheReadTokens: 64963921, totalTokens: 73224783,
            todayTokens: 222343234, cumulativeRecordedTokens: 29845627618, peakOutputSpeedTps: 488.99,
            avgOutputSpeedTps: 245.9886108835, avgCacheHitPct: 73.61258620412014,
        });
        const wire = readings(source);
        for (const key of [
            'subjectCascadeId', 'dataRevision', 'language', 'actualBasis', 'modelName', 'isWaitingTtft', 'speedMode',
            'speedSampleScope', 'topBarCostScope', 'topBarDensity', 'tightestQuotaPct', 'sessionQuota5hPct', 'sessionQuotaWeeklyPct',
            'compactionWarningLevel', 'compactionPct', 'estCostUsd', 'estCostFormatted', 'localCostFormatted', 'todayCostFormatted',
            'cumulativeCostFormatted', 'primaryCompactValueText', 'todayTokens', 'cumulativeRecordedTokens', 'effectiveTheme',
            'bridgeToken', 'bridgeUrl', 'bridgeBinding', 'avgCacheHitPct', 'avgOutputSpeedTps', 'peakOutputSpeedTps', 'sessionQuota5hReset',
        ] as const) {
            expect(wire[key], key).toEqual(source[key]);
        }
        const longValue = readings({ ...source, estCostFormatted: '巨'.repeat(4096) });
        expect(longValue).toMatchObject({ estCostUsd: source.estCostUsd, localCostFormatted: 'A$205.79',
            todayCostFormatted: 'A$1275.24', cumulativeCostFormatted: 'A$31,222.78', primaryCompactValueText: '$19' });
    });

    it('counts workers before trimming v2 detail without inventing activity for an incomplete list', () => {
        const workers = Array.from({ length: 12 }, (_, index) => ({
            memberHandle: `w${index}`, name: '研究助理'.repeat(10), modelShort: 'Model', ctxPct: 5,
            state: index % 2 ? 'working' as const : 'waiting' as const,
        }));
        const source = makeSwarmOverlayPayload({ swarmSummary: null, v2: {
            handleGen: 2, topBarDensity: 'minimal', topBarCostScope: 'today', effectiveTheme: 'paper',
            a11yPatternOverlay: true, copyRegister: 'technical', contextWarnPct: 65, contextCriticalPct: 85,
            cacheState: { providerModel: 'unreported', band: 'unknown', lastHitPct: null, idleSec: null, remSec: null },
            contextMini: null, quotaPace: null, recentCallsSparkline: [], swarmWorkers: workers, omittedWorkerCount: 0,
        } });
        expect(readings(source)).toMatchObject({ swarmSummary: { activeCount: 6, totalCount: 12 },
            topBarDensity: 'minimal', topBarCostScope: 'today', effectiveTheme: 'paper' });
        const partlyKnown = { ...source, v2: { ...source.v2!, omittedWorkerCount: 3 } };
        expect(readings(partlyKnown)).toMatchObject({ swarmSummary: { activeCount: null, totalCount: 15 } });
        const wire = serializeBoundedOverlayEnvelope(partlyKnown, 700);
        expect(decodeCompactFallbackEnvelope(wire)).toMatchObject({ activeWorkerCount: null, totalWorkerCount: 15 });
        expect(workers).toHaveLength(12);
    });

    it('preserves true counts in emergency mode and rejects an impossible total in either decoder', () => {
        const source = makeSwarmOverlayPayload();
        const wire = serializeBoundedOverlayEnvelope(source, 700);
        expect(bytes(wire)).toBeLessThanOrEqual(640);
        expect(validateCompactFallbackEnvelope(wire)).toMatchObject({
            activeWorkerCount: 7, totalWorkerCount: 9, authMode: 'bridge', bridgeBinding: source.bridgeBinding,
            contextPct: 45.3, quotaPrimaryPct: 84, quotaUsedPct: 36, tightestWin: '7d', pair: 'paper-ink', hc: true,
        });
        expect(decodeCompactFallbackEnvelope(wire)).toEqual(wire);
        for (const totalWorkerCount of [-1, 6, 7.5]) {
            const invalid = { ...wire, totalWorkerCount };
            expect(() => validateCompactFallbackEnvelope(invalid)).toThrow();
            expect(decodeCompactFallbackEnvelope(invalid)).toBeNull();
        }
    });
});

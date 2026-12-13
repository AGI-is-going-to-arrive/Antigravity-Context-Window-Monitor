import type { CdpOverlayExtendedPayload } from '../../src/app/cdp-injector';
import { CDP_ACTION_BINDING_NAME } from '../../src/client/browser/cdp-overlay-bridge';

export function makeSwarmOverlayPayload(patch: Partial<CdpOverlayExtendedPayload> = {}) {
    const members = Array.from({ length: 8 }, (_, index) => ({
        name: index === 0 ? 'Root' : `Member #${index + 1}`,
        pct: index === 0 ? 45.3 : 20 + index,
        phase: index < 7 ? 'running' : 'idle',
        isInspected: false,
    }));
    const observation: CdpOverlayExtendedPayload = {
        updatedAt: '2026-01-02T03:04:05.000Z', nextRefreshSec: 5, language: 'en', theme: 'auto',
        autoThemePair: 'paper-ink', a11yPatternOverlay: true, copyRegister: 'technical', showPanelHoverTooltips: false,
        privacyMask: true, privacyMasked: true, accountLabel: 'Masked account',
        cascadeId: 'synthetic-root', subjectCascadeId: 'synthetic-root', rootCascadeId: 'synthetic-root',
        subjectKind: 'main', selectionRevision: 4, dataRevision: 32, actualBasis: 'compaction', requestedBasis: 'compaction',
        primaryPct: 45.3, primaryPctRaw: 45.3125, primaryPctText: '45.3%', geometryFillPct: 45.3125,
        healthStatus: 'healthy', isZeroStepFresh: false, isIncomplete: false,
        compactionWarningActive: false, compactionWarningLevel: 'none', compactionPct: 45.3125,
        measuredModel: 'synthetic-orchestrator', speedMode: 'decode', speedMetricMode: 'decode',
        speedCoverage: { measuredCount: 18, totalCount: 19 }, speedSampleScope: 'latest_call', speedCallId: 'synthetic-call',
        displaySpeedTps: 248.3,
        markers: [{ id: 'tier_200k', label: '200k', tokens: 200000, axis: 'compaction', positionPct: 78.125, exceeded: false }],
        fontSizePreset: 'large', overlayFontSize: 'large', cdpOverlayFontSize: 'large',
        highContrast: true, overlayHighContrast: true, cdpOverlayHighContrast: true,
        compactionDetected: true, compactionCount: 2, checkpointCompressionDrop: 81623, promptCacheTtlState: 'warm',
        swarmSummary: { rootTitle: 'Swarm Session', activeCount: 7, totalCount: 9, members },
        modelName: 'Gemini 4 Pro (Orchestrator)', contextUsedTokens: 116000, contextEffectiveLimit: 256000,
        contextNativeLimit: 1000000, contextPct: 45.3, compactionThresholdPct: null, tier200kMarkerPct: 78.125,
        outputSpeedTps: 248.3, avgOutputSpeedTps: 156.8, peakOutputSpeedTps: 309.5, recentCallCount: 19,
        isShortSample: false, isWaitingTtft: false, ttftMs: 5550, recentCacheHitPct: 97.1, avgCacheHitPct: 96.2,
        turnCacheState: 'warm', estCostUsd: 13.52, estCostFormatted: '$13.52', localCostFormatted: 'A$20.17',
        inputTokens: 18034, outputTokens: 6382, cacheReadTokens: 776820, totalTokens: 801236,
        cumulativeRecordedTokens: 913582194, todayTokens: 12160321, todayCostFormatted: 'A$39.14',
        cumulativeCostFormatted: 'A$2029.56', recordedDaysCount: 98, sessionCount: 235, subscriptionRoiSummary: null,
        quotaWindowMode: '5h', quotaDirectionMode: 'remaining', showQuotaValue: true,
        primaryCompactValueText: '$19', primaryCompactPoolKey: 'gemini', primaryCompactWindow: '5h',
        fiveHourValueText: '$19.02', sessionQuota5hValueText: '$19.02', weeklyValueText: '$78.80', sessionQuotaWeeklyValueText: '$78.80',
        tightestQuotaPct: 64, tightestQuotaWindowTag: '7d', tightestQuotaPoolKey: 'premium',
        sessionQuota5hPct: 84, sessionQuota5hReset: '3h 42m', sessionQuotaWeeklyPct: 75, sessionQuotaWeeklyReset: '4d 6h',
        quotaPools: [
            { poolKey: 'gemini', label: 'Gemini', modelChips: ['Gemini 4 Pro (Orchestrator)', 'Gemini 4 Flash'],
                remainingPct: 84, windowTag: '5h', resetCountdown: '3h 42m', weeklyRemainingPct: 75, weeklyResetCountdown: '4d 6h',
                isCurrentSessionModel: true, health: 'good', fiveHourValueText: '$19.02', weeklyValueText: '$78.80',
                fiveHourCompactValueText: '$19', weeklyCompactValueText: '$79', primaryWindow: '5h', primaryCompactValueText: '$19' },
            { poolKey: 'premium', label: 'Premium', modelChips: ['Premium Pro'], remainingPct: 80, windowTag: '5h',
                resetCountdown: '2h 51m', weeklyRemainingPct: 64, weeklyResetCountdown: '5d 3h', isCurrentSessionModel: false, health: 'good' },
        ],
        bridgeUrl: 'http://127.0.0.1:54321', bridgeBinding: CDP_ACTION_BINDING_NAME, bridgeToken: 'a'.repeat(64),
        ...patch,
    };
    return {
        ...observation, handleGen: 3, omittedWorkerCount: 3,
        swarmWorkers: members.slice(0, 6).map((member, index) => ({
            memberHandle: `w${index}`, name: member.name, modelShort: '[Masked]', state: 'working' as const, ctxPct: member.pct,
        })),
    };
}

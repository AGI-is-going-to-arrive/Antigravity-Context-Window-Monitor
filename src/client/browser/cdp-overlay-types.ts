/**
 * Strict browser/DOM interfaces for the independent CDP Shadow DOM overlay bundle.
 */

export type CdpOverlayFontSizePreset = 'compact' | 'normal' | 'large' | 'xlarge';
export type CdpOverlayBaselineTone = 'good' | 'warn' | 'danger' | 'neutral';

export type OverlayEffectiveThemeId = 'light' | 'dark' | 'paper' | 'ink' | 'hc-dark' | 'hc-light';
export type OverlayCopyRegister = 'plain' | 'technical';
export type OverlayCacheProviderModel =
    | 'gemini_implicit_lru'
    | 'anthropic_ephemeral_1h'
    | 'anthropic_ephemeral_5m'
    | 'unreported';
export type OverlayEmpiricalCacheBand =
    | 'high'
    | 'moderate'
    | 'aging'
    | 'low_residual'
    | 'likely_cold'
    | 'unknown';
export type OverlayContextSeverity =
    | 'normal'
    | 'warning'
    | 'critical'
    | 'overflow'
    | 'unavailable';

export const CDP_OVERLAY_ENVELOPE_HARD_LIMIT_EXCLUSIVE = 1843;
export const CDP_OVERLAY_ENVELOPE_SOFT_TARGET_BYTES = 1800;
export const CDP_COMPACT_FALLBACK_MAX_BYTES = 640;

export interface CdpOverlaySwarmMemberItem {
    name: string;
    pct?: number | null;
    phase?: string;
    isInspected?: boolean;
}

export interface CdpOverlaySwarmSummary {
    rootTitle?: string;
    activeCount: number;
    totalCount: number;
    members: CdpOverlaySwarmMemberItem[];
}

export interface CdpOverlaySwarmWorkerV2 {
    readonly memberHandle: string;
    readonly name: string;
    readonly modelShort: string;
    readonly state: 'working' | 'waiting' | 'stopped' | 'killed' | 'error';
    readonly ctxPct: number | null;
    readonly costText?: string;
    readonly isInspected?: boolean;
}

export interface CdpOverlayContextMiniTopItem {
    readonly label: string;
    readonly slot: 1 | 2 | 3 | 4 | 5 | 6 | 7;
    readonly tokK: number;
}

export interface CdpOverlayContextMiniV2 {
    readonly basis: 'compaction' | 'native';
    readonly headroomTurns: number | null;
    readonly longCtx200kRefPct: number | null;
    readonly billingTierPct: number | null;
    readonly compactionPct: number | null;
    readonly partsPct: readonly [number, number, number, number, number, number, number, number];
    readonly top3: readonly CdpOverlayContextMiniTopItem[];
}

export interface CdpOverlayQuotaPaceV2 {
    readonly dir: 'remaining' | 'used';
    readonly primaryPct: number;
    readonly usedPct: number;
    readonly elapsedPct: number;
    readonly paceDeltaPct: number;
    readonly win: '5h' | '7d';
    readonly resetText: string;
    readonly wholeText?: string;
}

export interface CdpOverlayCacheStateV2 {
    readonly providerModel: OverlayCacheProviderModel;
    readonly band: OverlayEmpiricalCacheBand;
    readonly lastHitPct: number | null;
    readonly idleSec: number | null;
    readonly remSec: number | null;
}

export interface CdpOverlayV2Extension {
    readonly handleGen: number;
    readonly topBarDensity: 'detailed' | 'minimal';
    readonly topBarCostScope: 'today' | 'session';
    readonly effectiveTheme: OverlayEffectiveThemeId;
    readonly a11yPatternOverlay: boolean;
    readonly copyRegister: OverlayCopyRegister;
    readonly contextWarnPct: number;
    readonly contextCriticalPct: number;
    readonly cacheState: CdpOverlayCacheStateV2;
    readonly contextMini: CdpOverlayContextMiniV2 | null;
    readonly quotaPace: CdpOverlayQuotaPaceV2 | null;
    readonly recentCallsSparkline: readonly (readonly [number | null, number | null, number | null, 0 | 1])[];
    readonly swarmWorkers: readonly CdpOverlaySwarmWorkerV2[];
    readonly omittedWorkerCount: number;
    readonly lastWaterfallMs?: readonly [number | null, number | null, number | null, number | null, number | null] | null;
    readonly handoffBriefText?: string;
}

export interface CdpOverlayCompactBaseFields {
    readonly compactFallback: true;
    readonly effectiveTheme: OverlayEffectiveThemeId;
    readonly a11yPatternOverlay: boolean;
    readonly privacyMasked: boolean;
    readonly contextPct: number | null;
    readonly contextSeverity: OverlayContextSeverity;
    readonly quotaPrimaryPct: number | null;
    readonly quotaUsedPct: number | null;
    readonly quotaDir: 'remaining' | 'used';
    readonly activeWorkerCount: number;
    readonly language?: 'en' | 'zh' | 'both' | string;
    readonly copyRegister?: OverlayCopyRegister;
}

/**
 * Discriminated compact fallback union (<= 640 UTF-8 bytes):
 * - authMode: 'bridge' REQUIRES non-empty loopback bridgeUrl AND non-empty 64-char bridgeToken
 * - authMode: 'inert' OMITS both bridgeUrl and bridgeToken
 * - Partial credential pairs are rejected fail-closed!
 */
export type CdpOverlayCompactFallbackEnvelope =
    | (CdpOverlayCompactBaseFields & {
        readonly authMode: 'bridge';
        readonly bridgeUrl: string;
        readonly bridgeToken: string;
    })
    | (CdpOverlayCompactBaseFields & {
        readonly authMode: 'inert';
        readonly bridgeUrl?: undefined;
        readonly bridgeToken?: undefined;
    });

export interface CdpOverlayQuotaPoolItem {
    poolKey?: string;
    label?: string;
    remainingPct?: number | null;
    health?: 'good' | 'warn' | 'danger' | 'unknown' | string;
    windowTag?: string;
    resetCountdown?: string;
    weeklyRemainingPct?: number | null;
    weeklyResetCountdown?: string;
    isCurrentSessionModel?: boolean;
    modelChips?: string[];
    fiveHourValueText?: string;
    weeklyValueText?: string;
    primaryCompactValueText?: string;
    provenanceText?: string;
    baselineBadgeText?: string;
    baselineTone?: CdpOverlayBaselineTone;
    mixNoteText?: string;
    elapsedPct?: number | null;
    weeklyElapsedPct?: number | null;
}

export interface CdpOverlayRuntimePayload {
    compactFallback?: false;
    language?: 'en' | 'zh' | 'both' | string;
    copyRegister?: OverlayCopyRegister;
    theme?: 'light' | 'dark' | 'paper' | 'ink' | 'auto' | string;
    effectiveTheme?: OverlayEffectiveThemeId;
    a11yPatternOverlay?: boolean;
    topBarDensity?: 'detailed' | 'minimal' | string;
    cdpTopBarDensity?: 'detailed' | 'minimal' | string;
    topBarCostScope?: 'today' | 'session' | string;
    composerRingSize?: CdpOverlayFontSizePreset | string;
    overlayFontSize?: CdpOverlayFontSizePreset | string;
    cdpOverlayFontSize?: CdpOverlayFontSizePreset | string;
    fontSizePreset?: CdpOverlayFontSizePreset | string;
    highContrast?: boolean | 'auto' | 'high' | 'normal' | string;
    overlayHighContrast?: boolean | 'auto' | 'high' | 'normal' | string;
    cdpOverlayHighContrast?: boolean | 'auto' | 'high' | 'normal' | string;
    privacyMask?: boolean;
    privacyMasked?: boolean;
    accountLabel?: string | null;
    modelName?: string;
    contextPct?: number;
    contextUsedTokens?: number;
    contextEffectiveLimit?: number;
    contextNativeLimit?: number;
    compactionThresholdPct?: number | null;
    tier200kMarkerPct?: number | null;
    compactionState?: 'idle' | 'recommended' | 'active' | 'compacted' | string;
    compactionDetected?: boolean;
    checkpointCompressionDrop?: number | null;
    lastCompactionAt?: string | number | null;
    outputSpeedTps?: number | null;
    avgOutputSpeedTps?: number | null;
    peakOutputSpeedTps?: number | null;
    speedMode?: 'decode' | 'e2e' | string;
    speedMetricMode?: 'decode' | 'e2e' | string;
    ttftMs?: number | null;
    isWaitingTtft?: boolean;
    isShortSample?: boolean;
    recentCacheHitPct?: number | null;
    avgCacheHitPct?: number | null;
    turnCacheState?: 'warm' | 'partial' | 'cold' | 'unknown' | string;
    estCostUsd?: number | null;
    estCostFormatted?: string;
    localCostFormatted?: string;
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    totalTokens?: number;
    cumulativeRecordedTokens?: number;
    cumulativeCostFormatted?: string;
    todayTokens?: number | null;
    todayCostFormatted?: string;
    recordedDaysCount?: number | null;
    sessionCount?: number | null;
    recentCallCount?: number | null;
    subscriptionRoiSummary?: string | null;
    estQuotaCapSummary?: string;
    showQuotaValue?: boolean;
    primaryCompactValueText?: string;
    fiveHourValueText?: string;
    weeklyValueText?: string;
    provenanceText?: string;
    baselineBadgeText?: string;
    baselineTone?: CdpOverlayBaselineTone;
    mixNoteText?: string;
    tightestQuotaPct?: number | null;
    tightestQuotaWindowTag?: string;
    quotaWindowMode?: 'tightest' | '5h' | '7d' | string;
    quotaDirectionMode?: 'remaining' | 'used' | string;
    sessionQuota5hPct?: number | null;
    sessionQuota5hReset?: string;
    sessionQuota5hValueText?: string;
    sessionQuotaWeeklyPct?: number | null;
    sessionQuotaWeeklyReset?: string;
    sessionQuotaWeeklyValueText?: string;
    sessionQuotaProvenanceText?: string;
    sessionQuotaBaselineBadgeText?: string;
    sessionQuotaBaselineTone?: CdpOverlayBaselineTone;
    sessionQuotaMixNoteText?: string;
    quotaPools?: CdpOverlayQuotaPoolItem[];
    swarmSummary?: CdpOverlaySwarmSummary | null;
    updatedAt?: string | number | null;
    nextRefreshSec?: number | null;
    bridgeUrl?: string;
    bridgeToken?: string;
    v2?: CdpOverlayV2Extension;
}

export type CdpOverlayWireEnvelope = CdpOverlayRuntimePayload | CdpOverlayCompactFallbackEnvelope;
export type CdpOverlayPayload = CdpOverlayRuntimePayload;

export interface CdpOverlayRuntimeToggles {
    appComposerRingEnabled?: boolean;
    appTopBarEnabled?: boolean;
}

export interface CdpOverlayMountConfig {
    globalKey: string;
    scriptVersion: string;
    buildId: string;
    composerHostId: string;
    topBarHostId: string;
    composerCss: string;
    topBarCss: string;
}

export type CdpTopBarViewKey = 'quota' | 'context' | 'speed' | 'cost' | 'team' | 'total';
export type CdpOverlaySlot = 'composer' | 'topbar' | 'all';

export interface CdpOverlayMountResult {
    installed: boolean;
    reused: boolean;
    version: string;
    buildId: string;
}

export interface CdpOverlayApplyResult {
    ok: boolean;
    version: string;
    buildId: string;
    origin: string;
    href: string;
    composerMounted: boolean;
    topBarMounted: boolean;
    compactFallback?: boolean;
    rejectedReason?: string;
}

export interface CdpOverlayStatus {
    version: string;
    buildId: string;
    composerEnabled: boolean;
    topBarEnabled: boolean;
    composerMounted: boolean;
    topBarMounted: boolean;
    topBarAnchorMode: string;
    topBarAnchorTier: string;
    topBarActiveView: CdpTopBarViewKey | null;
    topBarPinned?: boolean;
    topBarDensity?: 'detailed' | 'minimal';
    fontSizePreset?: CdpOverlayFontSizePreset;
    effectiveTheme?: OverlayEffectiveThemeId;
    a11yPatternOverlay?: boolean;
    highContrast?: boolean;
    compactFallbackActive?: boolean;
}

export interface CdpOverlayGlobalHandle {
    version: string;
    buildId: string;
    applyState(
        payload: CdpOverlayWireEnvelope | null | undefined,
        toggles: CdpOverlayRuntimeToggles | null | undefined,
    ): CdpOverlayApplyResult;
    unmount(slot?: CdpOverlaySlot): { unmounted: CdpOverlaySlot };
    getStatus(): CdpOverlayStatus;
}

export interface WindowControlsOverlayLike {
    visible?: boolean;
    getTitlebarAreaRect(): DOMRectReadOnly;
    addEventListener?(type: string, listener: EventListener): void;
    removeEventListener?(type: string, listener: EventListener): void;
}

export interface NavigatorWithWco extends Navigator {
    windowControlsOverlay?: WindowControlsOverlayLike;
}

export type PopoverCapableElement = HTMLElement & {
    showPopover?: () => void;
    hidePopover?: () => void;
};

const VALID_EFFECTIVE_THEMES: ReadonlySet<string> = new Set([
    'light',
    'dark',
    'paper',
    'ink',
    'hc-dark',
    'hc-light',
]);

const VALID_CONTEXT_SEVERITIES: ReadonlySet<string> = new Set([
    'normal',
    'warning',
    'critical',
    'overflow',
    'unavailable',
]);

const LOOPBACK_BRIDGE_URL_RE = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?(?:\/.*)?$/i;
const BRIDGE_TOKEN_64_RE = /^[a-fA-F0-9]{64}$/;

function measureUtf8ByteLengthBrowserSafe(json: string): number {
    if (typeof TextEncoder !== 'undefined') {
        return new TextEncoder().encode(json).length;
    }
    let bytes = 0;
    for (let i = 0; i < json.length; i++) {
        const code = json.charCodeAt(i);
        if (code <= 0x7f) {
            bytes += 1;
        } else if (code <= 0x7ff) {
            bytes += 2;
        } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < json.length) {
            const low = json.charCodeAt(i + 1);
            if (low >= 0xdc00 && low <= 0xdfff) {
                bytes += 4;
                i += 1;
            } else {
                bytes += 3;
            }
        } else {
            bytes += 3;
        }
    }
    return bytes;
}

/**
 * Client-side fail-closed validator for `CdpOverlayCompactFallbackEnvelope`.
 * Enforces `<= 640` UTF-8 bytes and strict discriminated `authMode: 'bridge' | 'inert'`
 * credential pairing (rejects any partial or malformed credential pair!).
 */
export function decodeCompactFallbackEnvelope(
    candidate: unknown,
    maxBytes = CDP_COMPACT_FALLBACK_MAX_BYTES,
): CdpOverlayCompactFallbackEnvelope | null {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        return null;
    }
    const rec = candidate as Record<string, unknown>;
    if (rec.compactFallback !== true) {
        return null;
    }
    if (typeof rec.effectiveTheme !== 'string' || !VALID_EFFECTIVE_THEMES.has(rec.effectiveTheme)) {
        return null;
    }
    if (typeof rec.a11yPatternOverlay !== 'boolean' || typeof rec.privacyMasked !== 'boolean') {
        return null;
    }
    if (rec.contextPct !== null && (typeof rec.contextPct !== 'number' || !Number.isFinite(rec.contextPct))) {
        return null;
    }
    if (typeof rec.contextSeverity !== 'string' || !VALID_CONTEXT_SEVERITIES.has(rec.contextSeverity)) {
        return null;
    }
    if (rec.quotaPrimaryPct !== null && (typeof rec.quotaPrimaryPct !== 'number' || !Number.isFinite(rec.quotaPrimaryPct))) {
        return null;
    }
    if (rec.quotaUsedPct !== null && (typeof rec.quotaUsedPct !== 'number' || !Number.isFinite(rec.quotaUsedPct))) {
        return null;
    }
    if (rec.quotaDir !== 'remaining' && rec.quotaDir !== 'used') {
        return null;
    }
    if (typeof rec.activeWorkerCount !== 'number' || !Number.isSafeInteger(rec.activeWorkerCount) || rec.activeWorkerCount < 0) {
        return null;
    }

    const authMode = rec.authMode;
    const rawUrl = rec.bridgeUrl;
    const rawTok = rec.bridgeToken;
    if (authMode === 'bridge') {
        if (
            typeof rawUrl !== 'string'
            || !rawUrl.trim()
            || !LOOPBACK_BRIDGE_URL_RE.test(rawUrl.trim())
            || typeof rawTok !== 'string'
            || !BRIDGE_TOKEN_64_RE.test(rawTok)
        ) {
            return null;
        }
    } else if (authMode === 'inert') {
        if (rawUrl !== undefined || rawTok !== undefined) {
            return null;
        }
    } else {
        return null;
    }

    try {
        const serialized = JSON.stringify(rec);
        if (!serialized || measureUtf8ByteLengthBrowserSafe(serialized) > maxBytes) {
            return null;
        }
    } catch {
        return null;
    }

    return rec as unknown as CdpOverlayCompactFallbackEnvelope;
}

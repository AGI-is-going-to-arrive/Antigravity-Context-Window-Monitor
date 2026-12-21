/**
 * Shared wire types and pure quota selection. Keep DOM-only types in the renderer.
 */

import { CDP_ACTION_BINDING_NAME, type CdpOverlayActionReceipt, type CdpOverlayBridgeAuth } from './cdp-overlay-bridge';
import { isTopBarQuotaValue, type TopBarQuotaSettings } from '../../core/topbar-quota-settings';
export { CDP_ACTION_BINDING_NAME, type CdpOverlayActionReceipt } from './cdp-overlay-bridge';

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

// Version 1: light, then dark. Each RGB occupies exactly four base64 characters.
// An all-zero half (impossible with locked status colours) means native defaults.
// The wire never carries CSS property names, IDs or a palette library.
export const CDP_PAINT_SLOTS = Object.freeze({
    surface: 'paper', 'surface-well': 'pane', 'surface-active': 'soft', border: 'line',
    ink: 'ink', 'ink-secondary': 'sub', 'ink-muted': 'muted', accent: 'accent', highlight: 'highlight',
    'control-border': 'stripe', focus: 'focus', track: 'track', meter: 'meter', short: 'short', week: 'week',
    ring: 'ring', inner: 'inner', outer: 'outer', 'outer-week': 'outerWeek',
    c1: 'c1', c2: 'c2', c3: 'c3', c4: 'c4', c5: 'c5', c6: 'c6',
    'good-text': 'ok', 'warn-text': 'retry', warn: 'warning', danger: 'critical', unknown: 'unknown',
} as const);
export const CDP_PAINT_MAX_BYTES = 256;

export function validOverlayPaint(value: unknown): value is string {
    return typeof value === 'string' && value.length === 241
        && value.length + ',"paint":""'.length <= CDP_PAINT_MAX_BYTES
        && /^1[A-Za-z0-9+/]{240}$/.test(value);
}

export interface CdpOverlaySwarmMemberItem {
    name: string;
    pct?: number | null;
    phase?: string;
    isInspected?: boolean;
}

export interface CdpOverlaySwarmSummary {
    rootTitle?: string;
    activeCount: number | null;
    totalCount?: number;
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

type QuotaWindow = '5h' | '7d';
type QuotaMode = QuotaWindow | 'tightest';
export type TopBarQuotaScope = TopBarQuotaSettings['cdpOverlayTopBarQuotaScope'];
type NamedPool = 'gemini' | 'premium';

/** Only used when dropping pool rows. Keep unrounded readings so warning thresholds
 * and the limiting window stay stable. Never send model IDs or labels as owners. */
export type TopBarQuotaWire = readonly [
    scope: TopBarQuotaScope, dual: 0 | 1, short: number | null, week: number | null,
    shortOwner?: NamedPool | null, weekOwner?: NamedPool | null,
];

export function validTopBarQuotaWire(q: unknown): q is TopBarQuotaWire {
    if (!Array.isArray(q) || (q.length !== 4 && q.length !== 6)) { return false; }
    const [scope, dual, short, week, a, b] = q;
    return isTopBarQuotaValue('cdpOverlayTopBarQuotaScope', scope)
        && (dual === 1 || (dual === 0 && scope !== 'all' && (short === null || week === null)))
        && (short === null || validQuotaPct(short)) && (week === null || validQuotaPct(week))
        && (q.length === 4 || ((scope === 'current' || scope === 'all')
            && (a === null || (short !== null && (a === 'gemini' || a === 'premium')))
            && (b === null || (week !== null && (b === 'gemini' || b === 'premium')))
            && (scope === 'all' || !a || !b || a === b)));
}

export interface CompactOverlayOptions {
    /** Display preference and origin of quotaUsedPct. Never infer a window from the percentage. */
    readonly quotaMode?: QuotaMode;
    readonly tightestWin?: QuotaWindow;
    readonly tq?: TopBarQuotaWire;
    readonly pair?: 'light-dark' | 'paper-ink';
    readonly noHover?: true;
    readonly size?: CdpOverlayFontSizePreset;
    readonly hc?: true;
    readonly activeWorkerCount: number | null;
    readonly totalWorkerCount?: number;
}

export function validOverlayOptions(rec: Record<string, unknown>): boolean {
    const active = rec.activeWorkerCount;
    const total = rec.totalWorkerCount;
    return !('paletteView' in rec || 'paletteProfile' in rec || 'paint' in rec)
        && (active === null ? typeof total === 'number' && total > 0 : typeof active === 'number' && Number.isSafeInteger(active) && active >= 0)
        && (total === undefined || (typeof total === 'number' && Number.isSafeInteger(total) && total >= (typeof active === 'number' ? active : 0)))
        && (rec.quotaMode === undefined || rec.quotaMode === '5h' || rec.quotaMode === '7d' || rec.quotaMode === 'tightest')
        && (rec.tightestWin === undefined || rec.tightestWin === '5h' || rec.tightestWin === '7d')
        && (rec.tq === undefined || validTopBarQuotaWire(rec.tq))
        && (rec.pair === undefined || rec.pair === 'light-dark' || rec.pair === 'paper-ink')
        && (rec.noHover === undefined || rec.noHover === true)
        && (rec.hc === undefined || rec.hc === true)
        && (rec.size === undefined || ['compact', 'normal', 'large', 'xlarge'].includes(rec.size as string));
}

export interface CdpOverlayCompactBaseFields extends CompactOverlayOptions {
    readonly compactFallback: true;
    readonly effectiveTheme: OverlayEffectiveThemeId;
    readonly a11yPatternOverlay: boolean;
    readonly privacyMasked: boolean;
    readonly contextPct: number | null;
    readonly contextSeverity: OverlayContextSeverity;
    readonly quotaPrimaryPct: number | null;
    readonly quotaUsedPct: number | null;
    readonly quotaDir: 'remaining' | 'used';
    readonly compactionCount?: number;
    readonly language?: 'en' | 'zh' | 'both' | string;
    readonly copyRegister?: OverlayCopyRegister;
}

/**
 * Discriminated compact fallback union (<= 640 UTF-8 bytes):
 * - authMode: 'bridge' requires the fixed binding and/or loopback URL plus a 64-char token.
 * - authMode: 'inert' omits all three fields.
 * - Partial credential pairs are rejected fail-closed!
 */
export type CdpOverlayCompactFallbackEnvelope = CdpOverlayCompactBaseFields & Readonly<CdpOverlayBridgeAuth>;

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
    fiveHourCompactValueText?: string;
    weeklyCompactValueText?: string;
    primaryCompactValueText?: string;
    provenanceText?: string;
    baselineBadgeText?: string;
    baselineTone?: CdpOverlayBaselineTone;
    mixNoteText?: string;
    elapsedPct?: number | null;
    weeklyElapsedPct?: number | null;
}

export function validQuotaPct(value: unknown): value is number {
    return typeof value === 'number' && value >= 0 && value <= 100;
}

export function quotaHealth(used: number | null) {
    return used === null ? 'unknown' : used >= 85 ? 'danger' : used >= 65 ? 'warn' : 'good';
}

export function weeklyTag(tag?: string): boolean {
    return tag === 'wk' || tag === '7d' || tag === 'weekly';
}

/** Old single-window pools can put the weekly measurement in remainingPct.
 * Only the untagged legacy slot or an explicit short tag can serve as 5h. */
export function poolQuotaPct(pool: CdpOverlayQuotaPoolItem, win: QuotaWindow): number | null {
    const pct = win === '7d'
        ? (weeklyTag(pool.windowTag) && pool.weeklyRemainingPct === undefined ? pool.remainingPct : pool.weeklyRemainingPct)
        : (!pool.windowTag || pool.windowTag === '5h' ? pool.remainingPct : null);
    return validQuotaPct(pct) ? pct : null;
}

/** Shared by the renderer and the final, bounded wire fallback. Fixed windows prefer
 * the active model. The composer always asks for the lowest remaining across pools. */
export function selectOverlayQuota(
    p: Pick<CdpOverlayRuntimePayload, 'quotaPools' | 'fixedQuota' | 'sessionQuota5hPct' | 'sessionQuotaWeeklyPct'
        | 'tightestQuotaPct' | 'tightestQuotaWindowTag' | 'tightestQuotaPoolKey'>,
    mode: QuotaMode,
) {
    if (p.fixedQuota?.win === mode && validQuotaPct(p.fixedQuota.rem)) {
        return { win: mode, rem: p.fixedQuota.rem, pool: null };
    }
    const pools = Array.isArray(p.quotaPools) ? p.quotaPools : [];
    const current = pools.find(pool => pool?.isCurrentSessionModel) ?? null;
    const tag = p.tightestQuotaWindowTag;
    const source = weeklyTag(tag) ? '7d' : tag === '5h' ? '5h' : null;
    const key = (v?: string) => typeof v === 'string' ? v.trim().toLowerCase() : '';
    if (mode === 'tightest' && validQuotaPct(p.tightestQuotaPct)) {
        const owner = key(p.tightestQuotaPoolKey);
        const pool = source && pools.find(row => row && (!owner || key(row.poolKey) === owner)
            && poolQuotaPct(row, source) === p.tightestQuotaPct);
        return { win: source, rem: p.tightestQuotaPct, pool: pool ?? null } as const;
    }
    let rem: number | null = null;
    let pool: CdpOverlayQuotaPoolItem | null = null;
    let win: QuotaWindow | null = null;
    for (const w of ['5h', '7d'] as const) {
        if (mode !== 'tightest' && mode !== w) { continue; }
        const session = w === '5h' ? p.sessionQuota5hPct : p.sessionQuotaWeeklyPct;
        const value = session === undefined && current ? poolQuotaPct(current, w) : session;
        if (validQuotaPct(value) && (rem === null || value < rem)) {
            rem = value;
            pool = current;
            win = w;
            if (mode !== 'tightest') { break; }
        }
        for (const row of pools) {
            const pct = row && poolQuotaPct(row, w);
            if (validQuotaPct(pct) && (rem === null || pct < rem)) {
                rem = pct;
                pool = row;
                win = w;
            }
        }
    }
    if (rem === null && mode === source && validQuotaPct(p.tightestQuotaPct)) {
        win = source;
        rem = p.tightestQuotaPct;
    }
    return { win, rem, pool };
}

export interface TopBarQuotaReading {
    rem: number;
    win: QuotaWindow | null;
    pool: CdpOverlayQuotaPoolItem | null;
    poolKey?: NamedPool;
    valueText?: string;
}

export interface TopBarQuotaSelection {
    dual: boolean;
    scope: TopBarQuotaScope;
    fiveHour: TopBarQuotaReading | null;
    weekly: TopBarQuotaReading | null;
    primary: TopBarQuotaReading | null;
}

type TopBarQuotaInput = Parameters<typeof selectOverlayQuota>[0] & Partial<TopBarQuotaSettings> & {
    tq?: TopBarQuotaWire;
    tqv?: string;
};

/** Top bar only. The composer and the quota board keep their unfiltered data.
 * The legacy session and tightest fields can both contain untagged picker
 * readings, so they cannot prove a time period or owner for a filtered pill. */
export function selectTopBarQuota(p: TopBarQuotaInput, mode: QuotaMode): TopBarQuotaSelection {
    const wire = p.tq;
    const scope = p.cdpOverlayTopBarQuotaScope ?? wire?.[0] ?? 'all';
    const dual = p.cdpOverlayTopBarQuotaMode === undefined ? wire?.[1] === 1 : p.cdpOverlayTopBarQuotaMode === 'dual';
    const result: TopBarQuotaSelection = { scope, dual, fiveHour: null, weekly: null, primary: null };
    if (!isTopBarQuotaValue('cdpOverlayTopBarQuotaScope', scope)
        || (wire !== undefined && (!validTopBarQuotaWire(wire) || scope !== wire[0] || dual !== !!wire[1]))) {
        return { ...result, scope: 'all' };
    }
    if (!dual && scope === 'all') {
        const { rem, win, pool } = selectOverlayQuota(p, mode);
        if (rem !== null) { result.primary = { rem, win, pool }; }
        return result;
    }
    const pools = Array.isArray(p.quotaPools) ? p.quotaPools : [];
    const current = scope === 'current' ? pools.filter(row => row?.isCurrentSessionModel === true) : null;
    if (!wire && current && current.length !== 1) { return result; }
    for (const win of ['5h', '7d'] as const) {
        if (!dual && mode !== 'tightest' && mode !== win) { continue; }
        const short = win === '5h';
        let reading: TopBarQuotaReading | null = null;
        if (wire) {
            const rem = short ? wire[2] : wire[3];
            const owner = scope === 'gemini' || scope === 'premium' ? scope : (short ? wire[4] : wire[5]);
            if (rem !== null) { reading = { rem, win, pool: null, poolKey: owner ?? undefined }; }
        } else {
            for (const pool of current ?? pools) {
                if (!pool || (short && pool.windowTag !== '5h')) { continue; }
                const key = typeof pool.poolKey === 'string' ? pool.poolKey.trim().toLowerCase() : '';
                if (scope !== 'all' && scope !== 'current' && key !== scope) { continue; }
                const rem = poolQuotaPct(pool, win);
                if (rem === null || (reading && rem >= reading.rem)) { continue; }
                const poolKey = key === 'gemini' || key === 'premium' ? key : undefined;
                const value = short ? pool.fiveHourCompactValueText : pool.weeklyCompactValueText;
                reading = { rem, win, pool, poolKey, valueText: poolKey && typeof value === 'string' ? value.trim() : undefined };
            }
        }
        if (dual) { result[short ? 'fiveHour' : 'weekly'] = reading; }
        if (reading && (!result.primary || reading.rem < result.primary.rem)) { result.primary = reading; }
    }
    if (wire && result.primary?.poolKey && typeof p.tqv === 'string') { result.primary.valueText = p.tqv; }
    return result;
}

export interface CdpOverlayRuntimePayload extends Partial<TopBarQuotaSettings> {
    compactFallback?: false;
    tq?: TopBarQuotaWire;
    tqv?: string;
    autoThemePair?: 'light-dark' | 'paper-ink';
    showPanelHoverTooltips?: boolean;
    tightestQuotaPoolKey?: string;
    quotaPoolsTrimmed?: boolean;
    /** Compact selection may come from a different pool than the current session. */
    fixedQuota?: { win: QuotaWindow; rem: number };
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
    compactionCount?: number | null;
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
    bridgeBinding?: string;
    bridgeToken?: string;
    v2?: CdpOverlayV2Extension;
}

export type CdpOverlayWireEnvelope = CdpOverlayRuntimePayload | CdpOverlayCompactFallbackEnvelope;
export type CdpOverlayPayload = CdpOverlayRuntimePayload;

export interface CdpOverlayRuntimeToggles {
    appComposerRingEnabled?: boolean;
    appTopBarEnabled?: boolean;
    /** Omitted on unchanged ticks. Null explicitly restores the built-in stylesheet. */
    paint?: string | null;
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
    deliverActionResult?(receipt: CdpOverlayActionReceipt): boolean;
    unmount(slot?: CdpOverlaySlot): { unmounted: CdpOverlaySlot };
    getStatus(): CdpOverlayStatus;
}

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
    if (rec.compactFallback !== true || !validOverlayOptions(rec)) {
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
    if (rec.quotaPrimaryPct !== null && !validQuotaPct(rec.quotaPrimaryPct)) {
        return null;
    }
    if (rec.quotaUsedPct !== null && !validQuotaPct(rec.quotaUsedPct)) {
        return null;
    }
    if (rec.quotaDir !== 'remaining' && rec.quotaDir !== 'used') {
        return null;
    }
    if (rec.compactionCount !== undefined
        && (typeof rec.compactionCount !== 'number' || !Number.isSafeInteger(rec.compactionCount) || rec.compactionCount < 0)) {
        return null;
    }
    const authMode = rec.authMode;
    const rawUrl = rec.bridgeUrl;
    const rawTok = rec.bridgeToken;
    if (authMode === 'bridge') {
        if (
            (rec.bridgeBinding !== undefined && rec.bridgeBinding !== CDP_ACTION_BINDING_NAME)
            || (rawUrl === undefined && rec.bridgeBinding === undefined)
            || (rawUrl !== undefined && (typeof rawUrl !== 'string' || !LOOPBACK_BRIDGE_URL_RE.test(rawUrl.trim())))
            || typeof rawTok !== 'string'
            || !BRIDGE_TOKEN_64_RE.test(rawTok)
        ) {
            return null;
        }
    } else if (authMode === 'inert') {
        if (rawUrl !== undefined || rawTok !== undefined || rec.bridgeBinding !== undefined) {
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

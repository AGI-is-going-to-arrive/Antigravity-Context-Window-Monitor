import {
    projectForOverview,
    type PublishedMonitorObservation,
    type SurfaceObservationProjection,
} from './core/context-display';
import {
    classifyCurrencyAmount,
    convertUsdToCurrency,
    formatCurrencyAmount,
    normalizeCurrencyCode,
    resolveCurrencyConfig,
    type CurrencyCode,
    type CurrencyInput,
} from './core/currency';
import type { AgyUsageRunnerStatus, AgyUsageStatusCode } from './core/agy-usage-cli';
import { parsePositivePoolResetMs } from './pool-utils';
import {
    QUOTA_CAP_DISCLAIMER_EN,
    QUOTA_CAP_DISCLAIMER_ZH,
    QuotaCapEstimator,
    RESET_EPOCH_JITTER_TOLERANCE_MS,
    maskQuotaCapAccountLabel,
    normalizeQuotaCapAccount,
    parseQuotaCapSeriesKey,
    type PinnedQuotaCapBaseline,
    type QuotaCapActiveCycle,
    type QuotaCapBaselineComparison,
    type QuotaCapPersistedState,
    type QuotaCapProjection,
    type QuotaCapSettledCycle,
    type QuotaCapWindow,
} from './core/quota-cap-estimator';
import type { GMSummary } from './gm/types';
import {
    formatQuotaCapBaselineBadge,
    formatQuotaCapMixShiftNote,
    formatQuotaCapProvenanceLabel,
    formatQuotaCapValueText,
    getLanguage,
    resolveEffectiveQuotaLanguage,
    t,
    tBi,
    type EffectiveDisplayLanguage,
    type Language,
    type LanguagePreference,
    type PrimaryLanguage,
} from './i18n-core';
import { groupModelQuotas, type QuotaEffort, type QuotaReadingSummary, type ModelQuotaGroup } from './model-quota';
import {
    getQuotaPoolKey,
    localizePickerEffortLabel,
    normalizeModelDisplayName,
    resolveModelId,
    type ModelConfig,
    type OrchestratorSettings,
    type UserQuotaSummary,
} from './models';
import { formatUsdCost, type ModelPricing, type OrchestratorPricingMode } from './pricing-store';
import type { QuotaDirectionMode, QuotaWindowMode } from './quota-runway';
import { formatResetAbsolute } from './reset-time';
import {
    computeTelemetrySummary,
    computeLiveTelemetry,
    type SessionTelemetrySummary,
    type TelemetryAggregate,
} from './telemetry-metrics';
import type { ContextUsage } from './tracker';
import { formatFullDateMinute } from './webview-helpers';

export type MonitorState = 'connecting' | 'disconnected' | 'empty' | 'idle' | 'active';

export interface MonitorStatus {
    state: MonitorState;
    backendIssue?: 'notFound' | 'lost' | 'other';
}

export const MONITOR_COMMAND = 'antigravity-context-monitor.showDetails';
export type OverviewDestination =
    | 'overview'
    | 'requests'
    | 'sessions'
    | 'context'
    | 'usage'
    | 'quotas'
    | 'settings'
    | 'about'
    | 'gmdata'
    | 'pricing'
    | 'models';

export function monitorStatusLabel(state: MonitorState): string {
    switch (state) {
        case 'connecting': return tBi('Connecting to Antigravity', '正在连接 Antigravity');
        case 'disconnected': return tBi('Backend disconnected', '后端连接已断开');
        case 'empty': return t('statusBar.noConversationTooltip');
        case 'idle': return tBi('Conversation idle', '会话空闲');
        case 'active': return tBi('Active conversation', '会话进行中');
    }
}

export function monitorBackendMessage(issue: MonitorStatus['backendIssue']): string {
    if (issue === 'notFound') { return t('statusBar.backendNotFound'); }
    if (issue === 'lost') { return t('statusBar.backendConnectionLost'); }
    return tBi('Unable to read the local backend. Refresh to try again.', '无法读取本地后端，请刷新后重试。');
}

export function usableCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function getContextReading(usage: ContextUsage) {
    const used = usableCount(usage.contextUsed) ? usage.contextUsed : null;
    const limit = usableCount(usage.contextLimit) && usage.contextLimit > 0 ? usage.contextLimit : null;
    const ratio = used !== null && limit !== null ? used / limit * 100 : NaN;
    return { used, limit, percent: Number.isFinite(ratio) ? ratio : null };
}

/**
 * Project canonical D9 context reading fields directly from a frozen
 * `PublishedMonitorObservation` so Overview shares exact parity with Native HUD
 * and CDP overlays.
 */
export function getContextReadingFromObservation(obs: PublishedMonitorObservation): {
    used: number | null;
    limit: number | null;
    percent: number | null;
    projection: SurfaceObservationProjection;
} {
    const projection = projectForOverview(obs);
    return {
        used: projection.usedTokens,
        limit: projection.denominatorTokens,
        percent: projection.primaryPct,
        projection,
    };
}

export function getContextRemaining(used: number | null, limit: number | null): { tokens: number; percent: number } | null {
    if (used === null || limit === null || !Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) {
        return null;
    }
    const tokens = Math.max(0, limit - used);
    const percent = Math.max(0, Math.min(100, (tokens / limit) * 100));
    return { tokens, percent };
}

export function selectMonitorQuotaGroups(
    configs: readonly ModelConfig[],
    currentModel = '',
    quotaSummary?: UserQuotaSummary | null,
): ModelQuotaGroup[] {
    const id = resolveModelId(currentModel) || currentModel;
    return groupModelQuotas(configs, quotaSummary).sort((a, b) => {
        const active = (group: ModelQuotaGroup) => id !== '' && group.readings.some(reading => reading.model === id);
        return Number(active(b)) - Number(active(a))
            || (a.minimum ?? Infinity) - (b.minimum ?? Infinity)
            || a.label.localeCompare(b.label);
    });
}

// Picker values describe the legacy single window only. A dedicated short
// window owns its reset too, even when the server omitted that timestamp.
export function resolveShortQuotaWindow(group: ModelQuotaGroup) {
    return group.fiveHourQuota ?? (group.weeklyQuota ? undefined
        : { remainingFraction: group.minimum, resetTime: group.resetTime });
}

export function modelFamilyCountLabel(count: number): string {
    return tBi(count === 1 ? '1 model' : `${count} models`, `${count} 个模型`);
}

const EFFORT_LABELS: Record<QuotaEffort, readonly [string, string]> = {
    low: ['Low', '低'],
    medium: ['Medium', '中'],
    high: ['High', '高'],
    xhigh: ['Extra High', '超高'],
};

export function formatQuotaEffort(effort: QuotaEffort): string {
    const [en, zh] = EFFORT_LABELS[effort];
    return tBi(en, zh);
}

export function formatQuotaEfforts(efforts: readonly QuotaEffort[]): string {
    if (!efforts.length) { return ''; }
    return tBi(
        efforts.map(e => EFFORT_LABELS[e][0]).join(' · '),
        efforts.map(e => EFFORT_LABELS[e][1]).join(' · '),
    );
}

export function quotaPercentage(group: Pick<QuotaReadingSummary, 'minimum' | 'maximum'>): string {
    if (group.minimum === null || group.maximum === null) { return '—'; }
    const lo = Math.round(group.minimum * 100);
    const hi = Math.round(group.maximum * 100);
    if (lo !== hi) { return `${lo}–${hi}%`; }
    if (group.minimum !== group.maximum) {
        const lower = Number((group.minimum * 100).toFixed(1));
        const upper = Number((group.maximum * 100).toFixed(1));
        if (lower !== upper) { return `${lower}–${upper}%`; }
    }
    return `${lo}%`;
}

export function resetCountdown(at: number, now: number): string {
    if (!Number.isFinite(at) || at <= 0 || !Number.isFinite(now)) {
        return tBi('Reset time unavailable', '暂无重置时间');
    }
    const minutes = Math.ceil((at - now) / 60_000);
    if (minutes <= 0) { return tBi('Reset time passed', '已到重置时间'); }
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    const remMinutes = minutes % 60;
    if (days > 0) {
        return remHours > 0
            ? tBi(`${days}d ${remHours}h`, `${days} 天 ${remHours} 小时`)
            : tBi(`${days}d`, `${days} 天`);
    }
    if (hours > 0) {
        return remMinutes > 0
            ? tBi(`${hours}h ${remMinutes}m`, `${hours} 小时 ${remMinutes} 分钟`)
            : tBi(`${hours}h`, `${hours} 小时`);
    }
    return tBi(`${minutes}m`, `${minutes} 分钟`);
}

export function quotaResetLabel(group: Pick<QuotaReadingSummary, 'resetDiffers' | 'resetTime'>, now: number, showAbsolute = false): string {
    if (group.resetDiffers) { return tBi('Reset times vary', '重置时间不同'); }
    if (!group.resetTime) { return tBi('Reset time unavailable', '暂无重置时间'); }
    const remaining = resetCountdown(Date.parse(group.resetTime), now);
    return showAbsolute ? `${remaining} · ${formatResetAbsolute(group.resetTime)}` : remaining;
}

export function formatCreditExpiry(days: number | null): string {
    if (days === null || !Number.isFinite(days) || days < 0) { return tBi('Expiry date not set', '未设置到期日'); }
    if (days === 0) { return tBi('Expires today', '今日到期'); }
    return tBi(days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`, `${days} 天后到期`);
}

export interface OverviewTelemetryInput {
    gmSummary?: GMSummary | null;
    customPricing?: Record<string, ModelPricing>;
    activeCascadeId?: string;
    orchestratorSettings?: OrchestratorSettings | null;
    quotaSummary?: UserQuotaSummary | null;
    todayCostUsd?: number;
    sessionCostUsd?: number;
}

export interface ActiveOrchestratorRoute {
    plannerModel: string;
    executorModel: string;
    plannerLabel: string;
    executorLabel: string;
    plannerPool?: 'gemini' | 'premium';
    executorPool?: 'gemini' | 'premium';
    isCrossPool: boolean;
}

/** Resolve the active conversation's Planner -> Executor pair for Overview / Tooltip display. */
export function resolveActiveOrchestratorRoute(usage: ContextUsage | null): ActiveOrchestratorRoute | null {
    const cfg = usage?.orchestratorConfig;
    if (!cfg?.planModel || !cfg?.executionModel) { return null; }
    const plannerId = resolveModelId(cfg.planModel) || cfg.planModel;
    const executorId = resolveModelId(cfg.executionModel) || cfg.executionModel;
    const lang = getLanguage();
    const plannerLabel = localizePickerEffortLabel(plannerId, normalizeModelDisplayName(plannerId), lang);
    const executorLabel = localizePickerEffortLabel(executorId, normalizeModelDisplayName(executorId), lang);
    const rawPlannerPool = getQuotaPoolKey(plannerId);
    const rawExecutorPool = getQuotaPoolKey(executorId);
    const plannerPool = rawPlannerPool === 'gemini' || rawPlannerPool === 'premium' ? rawPlannerPool : undefined;
    const executorPool = rawExecutorPool === 'gemini' || rawExecutorPool === 'premium' ? rawExecutorPool : undefined;
    return {
        plannerModel: plannerId,
        executorModel: executorId,
        plannerLabel,
        executorLabel,
        plannerPool,
        executorPool,
        isCrossPool: Boolean(plannerPool && executorPool && plannerPool !== executorPool),
    };
}

export { formatQuotaLevelPercent, formatQuotaWindowPercent } from './quota-runway';

export interface OverviewTelemetrySnapshot {
    summary: SessionTelemetrySummary;
    primary: TelemetryAggregate;
    primaryScope: 'active' | 'session';
    speedPrimary: number | null;
    ttftPrimary: number | null;
}

/**
 * Pure telemetry extractor for the Overview tab.
 * Delegates to computeTelemetrySummary() and returns null when there are no calls
 * or no valid speed/TTFT/cache readings (preventing fabricated 0 tok/s or 0%).
 */
export function extractOverviewTelemetry(
    gmSummary?: GMSummary | null,
    activeCascadeId?: string,
    customPricing?: Record<string, ModelPricing>,
    orchestratorPricingMode?: OrchestratorPricingMode,
): OverviewTelemetrySnapshot | null {
    if (!gmSummary) { return null; }
    const summary = computeTelemetrySummary(gmSummary, { activeCascadeId, customPricing, orchestratorPricingMode });
    const readings = overviewReadings(summary);
    return readings && { summary, ...readings };
}

export function extractPrimaryOverviewTelemetry(
    gmSummary?: GMSummary | null,
    activeCascadeId?: string,
    customPricing?: Record<string, ModelPricing>,
    orchestratorPricingMode?: OrchestratorPricingMode,
) {
    return gmSummary ? overviewReadings(computeLiveTelemetry(gmSummary, {
        activeCascadeId, customPricing, orchestratorPricingMode,
    })) : null;
}

function overviewReadings<T extends ReturnType<typeof computeLiveTelemetry>['primary']>(
    { primary, primaryScope }: { primary: T; primaryScope: SessionTelemetrySummary['primaryScope'] },
) {
    const speedPrimary = primary.latestGenTokPerSec ?? primary.weightedGenTokPerSec;
    const ttftPrimary = primary.latestTtftSeconds ?? primary.avgTtftSeconds;
    const hasReading = speedPrimary !== null
        || ttftPrimary !== null
        || primary.tokenCacheHitRate !== null;
    if (primary.totalCalls <= 0 || !hasReading) {
        return null;
    }
    return {
        primary,
        primaryScope,
        speedPrimary,
        ttftPrimary,
    };
}

/** Compact token count formatter for tight telemetry cells (e.g. 142k, 14.5k, 1.2M). */
export function formatCompactTokens(tokens: number): string {
    if (!Number.isFinite(tokens) || tokens <= 0) { return '0'; }
    if (tokens >= 1_000_000) {
        return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (tokens >= 1_000) {
        const digits = tokens >= 100_000 ? 0 : 1;
        return `${(tokens / 1_000).toFixed(digits).replace(/\.0$/, '')}k`;
    }
    return String(Math.round(tokens));
}

/** Format positive USD cache savings without ever emitting fake $0.00. */
export function formatSavingsUsd(usd: number | null | undefined): string | null {
    if (usd === null || usd === undefined || !Number.isFinite(usd) || usd <= 0) {
        return null;
    }
    if (usd >= 0.01) { return `$${usd.toFixed(2)}`; }
    if (usd >= 0.001) { return `$${usd.toFixed(3)}`; }
    if (usd >= 0.0001) { return `$${usd.toFixed(4)}`; }
    return '<$0.0001';
}

/** USD cache savings formatter for Overview telemetry; avoids fake zero strings. */
export function formatOverviewSavings(usd: number | null | undefined): string | null {
    return formatSavingsUsd(usd);
}

/** Cost formatter for Session / Today cost pills; omits non-finite or negative inputs. */
export function formatOverviewCost(
    usd: number | null | undefined,
    displayCurrency?: CurrencyInput,
): string | null {
    if (usd === null || usd === undefined || !Number.isFinite(usd) || usd < 0) {
        return null;
    }
    if (displayCurrency) {
        const { preset } = resolveCurrencyConfig(displayCurrency);
        if (preset.code !== 'USD') {
            const converted = formatCurrencyAmount(usd, displayCurrency, { mode: 'standard' });
            return converted === '—' ? null : converted;
        }
    }
    const formatted = formatUsdCost(usd, { precision: 'standard' });
    return formatted === '—' ? null : formatted;
}

// ─── v1.18.4 Shared Quota Cap UI Projection View-Model ───────────────────────

export interface AgyUsageCliUiStatus {
    lastRunAtMs: number | null;
    lastSuccessAtMs: number | null;
    inFlight: boolean;
    cooldownRemainingMs: number;
    lastStatus?: AgyUsageStatusCode | string | null;
    lastError?: string | null;
    source?: 'manual' | 'auto_fallback' | string | null;
    accountVerified?: boolean;
    statusText?: string;
    /** Concise isolated CLI quota reading (e.g. `Gemini 5h 84% · 7d 92%`) when `accountVerified === false`. */
    isolatedQuotaText?: string | null;
}

const STANDARD_SAFE_QUOTA_DISPLAY_NAMES = new Set([
    'gemini',
    'gemini models',
    'claude / gpt',
    'claude and gpt models',
    'imagen',
    'image models',
    'quota',
    '5-hour',
    '5h',
    'five hour limit remaining',
    'weekly',
    '7d',
    'weekly limit remaining',
]);

function sanitizeQuotaDisplayName(raw: string | undefined, _scrub: (text: string) => string, fallback: string): string {
    const clean = (raw || '').trim();
    if (!clean) { return fallback; }
    if (STANDARD_SAFE_QUOTA_DISPLAY_NAMES.has(clean.toLowerCase())) {
        return clean;
    }
    // Any unrecognized / custom tenant or account displayName is replaced with generic fallback when masked
    return fallback;
}

export function sanitizeQuotaSummaryForPrivacy(
    summary: UserQuotaSummary | null | undefined,
    scrub: (text: string) => string,
): UserQuotaSummary | null {
    if (!summary) { return null; }
    const sanitizeWindow = <T extends { bucketId: string; displayName: string; description?: string; window?: string }>(
        win: T,
        fallbackLabel: string,
    ): T => {
        const { description: _desc, ...restWin } = win;
        return {
            ...restWin,
            bucketId: scrub(win.bucketId || ''),
            displayName: sanitizeQuotaDisplayName(win.displayName, scrub, fallbackLabel),
        } as T;
    };
    const groups = Array.isArray(summary.groups)
        ? summary.groups.map((grp) => {
            const defaultGroupLabel = grp.pool === 'gemini'
                ? 'Gemini Models'
                : (grp.pool === 'premium' ? 'Claude and GPT models' : 'Quota');
            const { description: _grpDesc, ...restGrp } = grp;
            return {
                ...restGrp,
                displayName: sanitizeQuotaDisplayName(grp.displayName, scrub, defaultGroupLabel),
                ...(grp.fiveHour ? { fiveHour: sanitizeWindow(grp.fiveHour, '5-Hour') } : {}),
                ...(grp.weekly ? { weekly: sanitizeWindow(grp.weekly, 'Weekly') } : {}),
                buckets: Array.isArray(grp.buckets)
                    ? grp.buckets.map((b) => sanitizeWindow(b, b.window === 'weekly' ? 'Weekly' : '5-Hour'))
                    : [],
            };
        })
        : [];
    // Omit free-form `description` fields completely in masked payloads so account/tenant notes never leak
    return { groups };
}

export function formatIsolatedAgyQuotaSummaryText(
    summary: UserQuotaSummary | null | undefined,
    directionMode: QuotaDirectionMode = 'remaining',
    options?: { privacyMasked?: boolean; redactFn?: (text: string) => string },
): string | null {
    if (!summary || !Array.isArray(summary.groups) || summary.groups.length === 0) {
        return null;
    }
    const masked = Boolean(options?.privacyMasked);
    const scrub = options?.redactFn ?? ((s: string) => s);
    const groupParts: string[] = [];
    for (const grp of summary.groups.slice(0, 3)) {
        const winParts: string[] = [];
        const f5 = grp.fiveHour?.remainingFraction;
        if (typeof f5 === 'number' && Number.isFinite(f5) && f5 >= 0 && f5 <= 1) {
            const pct5 = Math.round((directionMode === 'used' ? 1 - f5 : f5) * 100);
            winParts.push(`5h ${pct5}%`);
        }
        const f7 = grp.weekly?.remainingFraction;
        if (typeof f7 === 'number' && Number.isFinite(f7) && f7 >= 0 && f7 <= 1) {
            const pct7 = Math.round((directionMode === 'used' ? 1 - f7 : f7) * 100);
            winParts.push(`7d ${pct7}%`);
        }
        if (winParts.length > 0) {
            const rawFallback = grp.displayName || grp.pool || 'Quota';
            const name = grp.pool === 'gemini'
                ? 'Gemini'
                : (grp.pool === 'premium'
                    ? 'Claude / GPT'
                    : (masked ? sanitizeQuotaDisplayName(rawFallback, scrub, 'Quota') : rawFallback));
            groupParts.push(`${name} ${winParts.join(' · ')}`);
        }
    }
    return groupParts.length > 0 ? groupParts.join(' | ') : null;
}

export interface QuotaCapCycleHistoryItem {
    resetEpoch: number;
    settledAtMs: number;
    settledTimeText: string;
    pairedCostUsd: number;
    pairedBurnFraction: number;
    burnPctText: string;
    impliedCapUsd: number;
    formattedCap: string;
    formattedPairedCost: string;
    confidence: 'preliminary' | 'calibrated';
    cacheHitPct: number | null;
    cacheHitText: string;
    outputSharePct: number | null;
    dominantModel: string | null;
    dominantModelLabel: string;
    contaminated: 'partial_unpriced' | null;
}

export interface QuotaCapWindowUiSummary {
    window: QuotaCapWindow;
    projection: QuotaCapProjection;
    activeCycle: QuotaCapActiveCycle | null;
    valueText: string;
    compactValueText: string;
    compactChipValueText: string;
    provenanceLabel: string;
    provenanceTone: 'good' | 'warn' | 'accent' | 'muted';
    baselineBadgeText: string;
    compactBaselineBadgeText: string;
    baselineTone: 'good' | 'warn' | 'danger' | 'neutral';
    mixShiftNote: string;
    isPinned: boolean;
    canPin: boolean;
    pinnedBaseline: PinnedQuotaCapBaseline | null;
    pinnedBaselineFormatted: string | null;
    rollingMedianFormatted: string | null;
    pairedCostFormatted: string;
    pairedBurnPctText: string;
    activeCacheHitPct: number | null;
    activeCacheHitText: string | null;
    activeDominantModelLabel: string | null;
    partialUnpricedNote: string;
    overageFrozenNote: string;
    settledCycles: QuotaCapCycleHistoryItem[];
}

export interface QuotaCapPoolUiSummary {
    pool: string;
    label: string;
    fiveHour: QuotaCapWindowUiSummary;
    weekly: QuotaCapWindowUiSummary;
    primaryWindow: QuotaCapWindow;
    primary: QuotaCapWindowUiSummary;
    disclaimerText: string;
    fullDisclaimerText: string;
}

export interface QuotaCapUiSummary {
    account: string;
    displayAccount: string;
    effectiveLanguage: EffectiveDisplayLanguage;
    isNarrow360: boolean;
    currency: CurrencyCode;
    currencyInput: CurrencyInput;
    fxRatePerUsd: number;
    isCustomFxRate: boolean;
    quotaWindowMode: QuotaWindowMode;
    quotaDirectionMode: QuotaDirectionMode;
    privacyMasked: boolean;
    showQuotaValue: boolean;
    isCustomModelActive: boolean;
    pools: Record<string, QuotaCapPoolUiSummary>;
    tightestPool: QuotaCapPoolUiSummary | null;
    agyUsageCliStatus: AgyUsageCliUiStatus | null;
    disclaimerText: string;
    fullDisclaimerText: string;
}

export interface BuildQuotaCapUiSummaryOptions {
    account?: string | null;
    pools?: readonly string[];
    poolFractions?: Readonly<Record<string, { fiveHour?: number | null; weekly?: number | null }>>;
    configs?: readonly ModelConfig[];
    quotaSummary?: UserQuotaSummary | null;
    quotaGroups?: readonly ModelQuotaGroup[];
    displayCurrency?: CurrencyInput;
    customFxRate?: number | null;
    customFxCurrency?: CurrencyCode | string | null;
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
    privacyMask?: boolean;
    privacyMasked?: boolean;
    showQuotaValue?: boolean;
    isCustomModelActive?: boolean;
    language?: LanguagePreference | Language | null;
    primaryCompactLang?: PrimaryLanguage;
    viewportWidthPx?: number | null;
    agyUsageCliStatus?: Partial<AgyUsageCliUiStatus> | AgyUsageRunnerStatus | null;
}

function formatApproxAmount(usd: number | null | undefined, currency: CurrencyInput): string {
    if (usd === null || usd === undefined || !Number.isFinite(usd)) { return '—'; }
    const classified = classifyCurrencyAmount(usd, currency, { mode: 'standard' });
    if (classified.kind === 'unknown') { return '—'; }
    const base = formatCurrencyAmount(usd, currency, { mode: 'standard' });
    if (base === '—' || base.startsWith('<') || base.startsWith('>') || base.startsWith('~')) {
        return base;
    }
    return `~${base}`;
}

export function formatCompactQuotaChipValue(
    usd: number | null | undefined,
    currency?: CurrencyInput,
): string {
    if (usd === null || usd === undefined || !Number.isFinite(usd) || usd < 0) {
        return '';
    }
    const classified = classifyCurrencyAmount(usd, currency, { mode: 'compact' });
    if (classified.kind === 'unknown') {
        return '';
    }
    if (classified.kind === 'micro_positive' || classified.kind === 'zero') {
        const micro = formatCurrencyAmount(usd, currency, { mode: 'compact' });
        if (micro === '—') { return ''; }
        return micro.startsWith('<') || micro.startsWith('~') ? micro : `~${micro}`;
    }
    const { preset } = resolveCurrencyConfig(currency);
    const converted = convertUsdToCurrency(usd, currency);
    if (Number.isFinite(converted) && Math.abs(converted) >= 10) {
        const rounded = Math.round(converted);
        return `~${preset.symbol}${rounded.toLocaleString('en-US')}`;
    }
    const compact = formatCurrencyAmount(usd, currency, { mode: 'compact' });
    if (compact === '—') { return ''; }
    return compact.startsWith('<') || compact.startsWith('~') ? compact : `~${compact}`;
}

function deriveActiveMix(active: QuotaCapActiveCycle | null, comparison: QuotaCapBaselineComparison): {
    cacheHitPct: number | null;
    dominantModel: string | null;
} {
    let cacheHitPct: number | null = comparison.subjectCacheHitPct;
    let dominantModel: string | null = comparison.subjectDominantModel;
    if (active) {
        const promptTok = active.inputTokens + active.cacheReadTokens + active.cacheCreationTokens;
        if (cacheHitPct === null) {
            if (active.explicitCacheHitPct !== null) {
                cacheHitPct = active.explicitCacheHitPct;
            } else if (promptTok > 0) {
                cacheHitPct = active.cacheReadTokens / promptTok;
            }
        }
        if (!dominantModel) {
            let bestScore = -1;
            for (const [m, c] of Object.entries(active.modelCosts)) {
                if (m && Number.isFinite(c) && c > bestScore) {
                    bestScore = c;
                    dominantModel = m;
                }
            }
            if (!dominantModel && active.dominantModelHint) {
                dominantModel = active.dominantModelHint;
            }
        }
    }
    return { cacheHitPct, dominantModel };
}

function normalizeAgyUsageCliUiStatus(
    raw: Partial<AgyUsageCliUiStatus> | AgyUsageRunnerStatus | null | undefined,
    lang: EffectiveDisplayLanguage,
): AgyUsageCliUiStatus | null {
    if (!raw || typeof raw !== 'object') {
        return null;
    }
    const asRunner = raw as Partial<AgyUsageRunnerStatus>;
    const asUi = raw as Partial<AgyUsageCliUiStatus>;
    const inFlight = Boolean(raw.inFlight);
    const lastSuccessAtMs = typeof raw.lastSuccessAtMs === 'number' && Number.isFinite(raw.lastSuccessAtMs)
        ? raw.lastSuccessAtMs
        : null;
    const lastRunAtMs = typeof asUi.lastRunAtMs === 'number' && Number.isFinite(asUi.lastRunAtMs)
        ? asUi.lastRunAtMs
        : Math.max(asRunner.lastManualAttemptAtMs ?? 0, asRunner.lastAutoAttemptAtMs ?? 0) || lastSuccessAtMs;
    const cooldownRemainingMs = typeof asUi.cooldownRemainingMs === 'number' && Number.isFinite(asUi.cooldownRemainingMs)
        ? Math.max(0, Math.round(asUi.cooldownRemainingMs))
        : Math.max(0, Math.round(asRunner.manualCooldownRemainingMs ?? 0));
    const lastStatus = (asUi.lastStatus ?? asRunner.lastStatus ?? null) as AgyUsageStatusCode | string | null;
    const lastError = typeof asUi.lastError === 'string'
        ? asUi.lastError
        : (typeof asRunner.lastErrorMessage === 'string' ? asRunner.lastErrorMessage : null);
    const source = asUi.source ?? (asRunner.lastManualAttemptAtMs && (!asRunner.lastAutoAttemptAtMs || asRunner.lastManualAttemptAtMs >= asRunner.lastAutoAttemptAtMs) ? 'manual' : (asRunner.lastAutoAttemptAtMs ? 'auto_fallback' : null));
    const accountVerified = asUi.accountVerified;

    let statusText = asUi.statusText || '';
    if (!statusText) {
        if (inFlight) {
            statusText = t('quota.agyUsage.calibrating', lang);
        } else if (lastStatus === 'binary_not_found') {
            statusText = t('quota.agyUsage.notFound', lang);
        } else if (lastStatus === 'cooldown' || cooldownRemainingMs > 0) {
            const sec = Math.max(1, Math.ceil(cooldownRemainingMs / 1000));
            statusText = `${t('quota.agyUsage.cooldown', lang)}${cooldownRemainingMs > 0 ? ` (${sec}s)` : ''}`;
        } else if (lastStatus === 'ok' || lastSuccessAtMs !== null) {
            statusText = accountVerified === false
                ? `${t('quota.agyUsage.calibrated', lang)} · ${t('quota.agyUsage.unverifiedAccount', lang)}`
                : t('quota.agyUsage.calibrated', lang);
        } else if (lastError) {
            statusText = lastError;
        }
    }

    const isolatedQuotaText = typeof asUi.isolatedQuotaText === 'string' && asUi.isolatedQuotaText.trim()
        ? asUi.isolatedQuotaText.trim()
        : null;

    return {
        lastRunAtMs: lastRunAtMs || null,
        lastSuccessAtMs,
        inFlight,
        cooldownRemainingMs,
        lastStatus,
        lastError,
        source,
        accountVerified,
        statusText,
        ...(isolatedQuotaText ? { isolatedQuotaText } : {}),
    };
}

function poolDisplayName(pool: string, groupLabel?: string): string {
    if (groupLabel && groupLabel.trim()) { return groupLabel.trim(); }
    const norm = pool.trim().toLowerCase();
    if (norm === 'gemini') { return 'Gemini'; }
    if (norm === 'premium') { return 'Claude / GPT'; }
    return pool;
}

export function buildQuotaCapUiSummary(
    estimatorInput?: QuotaCapEstimator | QuotaCapPersistedState | Record<string, unknown> | null,
    options: BuildQuotaCapUiSummaryOptions = {},
): QuotaCapUiSummary {
    const estimator = estimatorInput instanceof QuotaCapEstimator
        ? estimatorInput
        : QuotaCapEstimator.deserialize(estimatorInput ?? undefined);

    const effLang = resolveEffectiveQuotaLanguage(options.language, {
        ...(options.primaryCompactLang ? { hostLocale: options.primaryCompactLang === 'zh' ? 'zh-CN' : 'en-US' } : {}),
        viewportWidthPx: options.viewportWidthPx,
    });
    const isNarrow360 = typeof options.viewportWidthPx === 'number'
        && Number.isFinite(options.viewportWidthPx)
        && options.viewportWidthPx > 0
        && options.viewportWidthPx <= 360;

    let currencyInput: CurrencyInput = options.displayCurrency;
    if (options.customFxRate !== undefined || Object.prototype.hasOwnProperty.call(options, 'customFxCurrency')) {
        const baseCode = typeof options.displayCurrency === 'object' && options.displayCurrency !== null && options.displayCurrency.code
            ? normalizeCurrencyCode(options.displayCurrency.code, 'USD')
            : normalizeCurrencyCode(options.displayCurrency, 'USD');
        currencyInput = {
            code: baseCode,
            customRatePerUsd: options.customFxRate ?? (typeof options.displayCurrency === 'object' && options.displayCurrency !== null ? options.displayCurrency.customRatePerUsd : null),
            ...(Object.prototype.hasOwnProperty.call(options, 'customFxCurrency') && options.customFxCurrency !== undefined
                ? { customFxCurrency: options.customFxCurrency }
                : (typeof options.displayCurrency === 'object' && options.displayCurrency !== null && options.displayCurrency.customFxCurrency !== undefined
                    ? { customFxCurrency: options.displayCurrency.customFxCurrency }
                    : {})),
        };
    }
    const resolvedCurrency = resolveCurrencyConfig(currencyInput);
    const account = normalizeQuotaCapAccount(options.account ?? 'default');
    const privacyMasked = options.privacyMask !== undefined
        ? Boolean(options.privacyMask)
        : (options.privacyMasked !== false);
    const displayAccount = maskQuotaCapAccountLabel(account, privacyMasked);
    const quotaWindowMode: QuotaWindowMode = options.quotaWindowMode === '7d' || options.quotaWindowMode === 'tightest'
        ? options.quotaWindowMode
        : '5h';
    const quotaDirectionMode: QuotaDirectionMode = options.quotaDirectionMode === 'used' ? 'used' : 'remaining';
    const isCustomModelActive = Boolean(options.isCustomModelActive);
    const showQuotaValue = Boolean(options.showQuotaValue);

    const groups = options.quotaGroups
        ?? ((options.configs && options.configs.length > 0) || options.quotaSummary
            ? selectMonitorQuotaGroups(options.configs ?? [], '', options.quotaSummary)
            : []);

    const fractionsByPool = new Map<string, {
        fiveHour?: number | null;
        weekly?: number | null;
        fiveHourResetEpoch?: number | null;
        weeklyResetEpoch?: number | null;
        label?: string;
    }>();
    for (const g of groups) {
        const pKey = (g.pool || g.key || '').trim().toLowerCase();
        if (!pKey) { continue; }
        const short = resolveShortQuotaWindow(g);
        fractionsByPool.set(pKey, {
            fiveHour: short?.remainingFraction ?? null,
            weekly: g.weeklyQuota ? g.weeklyQuota.remainingFraction : undefined,
            fiveHourResetEpoch: parsePositivePoolResetMs(short?.resetTime),
            weeklyResetEpoch: parsePositivePoolResetMs(g.weeklyQuota?.resetTime),
            label: g.label,
        });
    }
    if (options.poolFractions) {
        for (const [rawPool, fracs] of Object.entries(options.poolFractions)) {
            const pKey = rawPool.trim().toLowerCase();
            if (!pKey) { continue; }
            const prev = fractionsByPool.get(pKey);
            fractionsByPool.set(pKey, {
                fiveHour: fracs.fiveHour !== undefined ? fracs.fiveHour : prev?.fiveHour,
                weekly: fracs.weekly !== undefined ? fracs.weekly : prev?.weekly,
                fiveHourResetEpoch: prev?.fiveHourResetEpoch,
                weeklyResetEpoch: prev?.weeklyResetEpoch,
                label: prev?.label,
            });
        }
    }

    const orderedPools: string[] = [];
    const addPool = (raw: string) => {
        const clean = raw.trim().toLowerCase();
        if (clean && !orderedPools.includes(clean)) {
            orderedPools.push(clean);
        }
    };
    if (options.pools && options.pools.length > 0) {
        for (const p of options.pools) { addPool(p); }
    }
    for (const p of fractionsByPool.keys()) { addPool(p); }
    const serialized = estimator.serialize();
    for (const seriesKey of [
        ...Object.keys(serialized.activeCycles),
        ...Object.keys(serialized.settledCycles),
        ...Object.keys(serialized.pinnedBaselines),
    ]) {
        const parsed = parseQuotaCapSeriesKey(seriesKey);
        if (parsed && parsed.account === account) {
            addPool(parsed.pool);
        }
    }
    if (orderedPools.length === 0) {
        addPool('gemini');
        addPool('premium');
    }

    const disclaimerText = t('quota.capDisclaimer', effLang);
    const fullDisclaimerText = tBi(QUOTA_CAP_DISCLAIMER_EN, QUOTA_CAP_DISCLAIMER_ZH, ' / ', effLang);

    const buildWindowSummary = (
        pool: string,
        win: QuotaCapWindow,
        overrideFrac: number | null | undefined,
        overrideResetEpoch?: number | null,
    ): QuotaCapWindowUiSummary => {
        const activeCycle = estimator.getActiveCycle({ account, pool, window: win });
        const isStaleOverrideEpoch = Boolean(
            activeCycle?.resetEpoch != null
            && overrideResetEpoch != null
            && overrideResetEpoch > 0
            && overrideResetEpoch < activeCycle.resetEpoch - RESET_EPOCH_JITTER_TOLERANCE_MS,
        );
        const effectiveOverrideFrac = activeCycle?.frozenAtZero
            ? 0
            : (isStaleOverrideEpoch ? undefined : overrideFrac);
        const projection = estimator.project(
            { account, pool, window: win },
            {
                ...(effectiveOverrideFrac !== undefined ? { remainingFraction: effectiveOverrideFrac } : {}),
                ...(overrideResetEpoch !== undefined ? { resetEpoch: overrideResetEpoch } : {}),
                quotaDirectionMode,
                currency: currencyInput,
                privacyMasked,
                isCustomModelActive,
            } as Parameters<typeof estimator.project>[1],
        );
        const rawHistory: QuotaCapSettledCycle[] = estimator.getSettledHistory({ account, pool, window: win });

        const valueText = formatQuotaCapValueText(projection, {
            lang: effLang,
            viewportWidthPx: options.viewportWidthPx,
            compact: isNarrow360,
        });
        const compactValueText = formatQuotaCapValueText(projection, {
            lang: effLang,
            viewportWidthPx: options.viewportWidthPx,
            compact: true,
        });
        const compactChipValueText = projection.isEstimated
            ? formatCompactQuotaChipValue(projection.primaryDirectionUsd, currencyInput)
            : '';

        const provenanceLabel = formatQuotaCapProvenanceLabel(projection.provenance, projection.confidence, effLang);
        const provenanceTone: QuotaCapWindowUiSummary['provenanceTone'] = projection.provenance === 'live_cycle'
            ? (projection.confidence === 'preliminary' ? 'warn' : 'good')
            : (projection.provenance === 'pinned_baseline' ? 'accent' : 'muted');

        const comp = projection.comparison;
        const baselineBadgeText = comp.status === 'insufficient_history'
            ? ''
            : formatQuotaCapBaselineBadge(comp, effLang);
        const pctNum = typeof comp.deltaPct === 'number' && Number.isFinite(comp.deltaPct)
            ? Math.round(comp.deltaPct * 100)
            : null;
        let compactBaselineBadgeText = '';
        if (comp.status === 'shrunk') {
            compactBaselineBadgeText = pctNum !== null ? `${pctNum}% ↓` : t('quota.baseline.shrunk', effLang);
        } else if (comp.status === 'expanded') {
            compactBaselineBadgeText = pctNum !== null ? `+${pctNum}% ↑` : t('quota.baseline.expanded', effLang);
        } else if (comp.status === 'mix_shift_likely') {
            compactBaselineBadgeText = t('quota.baseline.mixShift', effLang);
        } else if (comp.status === 'stable') {
            compactBaselineBadgeText = t('quota.baseline.stable', effLang);
        }
        const baselineTone: QuotaCapWindowUiSummary['baselineTone'] = comp.status === 'shrunk'
            ? 'danger'
            : (comp.status === 'expanded'
                ? 'good'
                : (comp.status === 'mix_shift_likely' ? 'warn' : 'neutral'));

        const mixShiftNote = formatQuotaCapMixShiftNote(comp, effLang);
        const activeMix = deriveActiveMix(activeCycle, comp);
        const activeCacheHitText = activeMix.cacheHitPct !== null
            ? `${(activeMix.cacheHitPct * 100).toFixed(0)}%`
            : null;
        const activeDominantModelLabel = activeMix.dominantModel
            ? (normalizeModelDisplayName(activeMix.dominantModel) || activeMix.dominantModel)
            : null;

        const settledCycles: QuotaCapCycleHistoryItem[] = [...rawHistory]
            .reverse()
            .slice(0, 12)
            .map((c) => {
                const tsMs = Number.isFinite(c.settledAtMs) && c.settledAtMs > 0
                    ? c.settledAtMs
                    : (Number.isFinite(c.resetEpoch) && c.resetEpoch > 0 ? c.resetEpoch : 0);
                let settledTimeText = '—';
                if (Number.isFinite(tsMs) && tsMs > 0) {
                    const d = new Date(tsMs);
                    if (!Number.isNaN(d.getTime())) {
                        settledTimeText = formatFullDateMinute(d.toISOString()) || '—';
                    }
                }
                const domLabel = c.dominantModel
                    ? (normalizeModelDisplayName(c.dominantModel) || c.dominantModel)
                    : '—';
                return {
                    resetEpoch: c.resetEpoch,
                    settledAtMs: c.settledAtMs,
                    settledTimeText,
                    pairedCostUsd: c.pairedCostUsd,
                    pairedBurnFraction: c.pairedBurnFraction,
                    burnPctText: `${(c.pairedBurnFraction * 100).toFixed(1)}%`,
                    impliedCapUsd: c.impliedCapUsd,
                    formattedCap: formatApproxAmount(c.impliedCapUsd, currencyInput),
                    formattedPairedCost: formatCurrencyAmount(c.pairedCostUsd, currencyInput, { mode: 'standard' }),
                    confidence: c.confidence,
                    cacheHitPct: c.cacheHitPct,
                    cacheHitText: c.cacheHitPct !== null ? `${Math.round(c.cacheHitPct * 100)}%` : '—',
                    outputSharePct: c.outputSharePct,
                    dominantModel: c.dominantModel,
                    dominantModelLabel: domLabel,
                    contaminated: c.contaminated,
                };
            });

        return {
            window: win,
            projection,
            activeCycle,
            valueText,
            compactValueText,
            compactChipValueText,
            provenanceLabel,
            provenanceTone,
            baselineBadgeText,
            compactBaselineBadgeText,
            baselineTone,
            mixShiftNote,
            isPinned: projection.pinnedBaseline !== null,
            canPin: Boolean(projection.isEstimated && projection.impliedCapUsd !== null && projection.impliedCapUsd > 0),
            pinnedBaseline: projection.pinnedBaseline,
            pinnedBaselineFormatted: projection.pinnedBaseline
                ? formatApproxAmount(projection.pinnedBaseline.impliedCapUsd, currencyInput)
                : null,
            rollingMedianFormatted: projection.rollingMedianCapUsd !== null
                ? formatApproxAmount(projection.rollingMedianCapUsd, currencyInput)
                : null,
            pairedCostFormatted: formatCurrencyAmount(projection.pairedCostUsd, currencyInput, { mode: 'standard' }),
            pairedBurnPctText: `${(projection.pairedBurnFraction * 100).toFixed(1)}%`,
            activeCacheHitPct: activeMix.cacheHitPct,
            activeCacheHitText,
            activeDominantModelLabel,
            partialUnpricedNote: projection.contaminated === 'partial_unpriced' ? t('quota.partialUnpricedNote', effLang) : '',
            overageFrozenNote: projection.frozenAtZero ? t('quota.overageFrozenNote', effLang) : '',
            settledCycles,
        };
    };

    const pools: Record<string, QuotaCapPoolUiSummary> = {};
    let tightestPool: QuotaCapPoolUiSummary | null = null;
    let tightestRem = Infinity;

    for (const pool of orderedPools) {
        const fracEntry = fractionsByPool.get(pool);
        const fiveHour = buildWindowSummary(pool, '5h', fracEntry?.fiveHour, fracEntry?.fiveHourResetEpoch);
        const weekly = buildWindowSummary(pool, '7d', fracEntry?.weekly, fracEntry?.weeklyResetEpoch);

        let primaryWindow: QuotaCapWindow = '5h';
        if (quotaWindowMode === '7d') {
            primaryWindow = '7d';
        } else if (quotaWindowMode === 'tightest') {
            const r5 = fiveHour.projection.remainingFraction;
            const r7 = weekly.projection.remainingFraction;
            if (r7 !== null && (r5 === null || r7 < r5)) {
                primaryWindow = '7d';
            }
        }
        const primary = primaryWindow === '7d' ? weekly : fiveHour;
        const poolSummary: QuotaCapPoolUiSummary = {
            pool,
            label: poolDisplayName(pool, fracEntry?.label),
            fiveHour,
            weekly,
            primaryWindow,
            primary,
            disclaimerText,
            fullDisclaimerText,
        };
        pools[pool] = poolSummary;

        const candidateRem = primary.projection.remainingFraction;
        if (candidateRem !== null && candidateRem < tightestRem) {
            tightestRem = candidateRem;
            tightestPool = poolSummary;
        } else if (tightestPool === null && (fiveHour.projection.isEstimated || weekly.projection.isEstimated)) {
            tightestPool = poolSummary;
        }
    }

    return {
        account,
        displayAccount,
        effectiveLanguage: effLang,
        isNarrow360,
        currency: resolvedCurrency.preset.code,
        currencyInput,
        fxRatePerUsd: resolvedCurrency.ratePerUsd,
        isCustomFxRate: resolvedCurrency.isCustomRate,
        quotaWindowMode,
        quotaDirectionMode,
        privacyMasked,
        showQuotaValue,
        isCustomModelActive,
        pools,
        tightestPool,
        agyUsageCliStatus: normalizeAgyUsageCliUiStatus(options.agyUsageCliStatus, effLang),
        disclaimerText,
        fullDisclaimerText,
    };
}

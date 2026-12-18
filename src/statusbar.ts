import * as vscode from 'vscode';
import { parseStrictResetTimestamp, type ContextUsage } from './tracker';
import type { GMCallEntry, GMSummary } from './gm/types';
import {
    computeOrchestratorSplit,
    type OrchestratorSplitSummary,
} from './orchestrator-attribution';
import {
    costFromTokens,
    findPricingForDate,
    formatUsdCost,
    formatUsdPerMillion,
    formatUsdSavings,
    getUpcomingRateChangeForModel,
    selectPricingModel,
    type ModelPricing,
} from './pricing-store';
import {
    classifyCurrencyAmount,
    formatCurrencyAmount,
    resolveCurrencyConfig,
    type CurrencyConfig,
    type CurrencyInput,
} from './core/currency';
import type { QuotaCapProjection } from './core/quota-cap-estimator';
import {
    projectForIdeStatusBar,
    type ContextHealthStatus,
    type PublishedMonitorObservation,
    type SurfaceObservationProjection,
} from './core/context-display';
import {
    getModelDisplayName,
    getQuotaPoolKey,
    localizePickerEffortLabel,
    normalizeModelDisplayName,
    resolveModelId,
    type ModelConfig,
    type OrchestratorSettings,
    type UserQuotaSummary,
} from './models';
import {
    t,
    tBi,
    tReg,
    getLanguage,
    getCopyRegister,
    isCopyRegister,
    isLanguage,
    isLanguagePreference,
    getIdeLocaleSources,
    resolvePerViewEffectiveLanguage,
    formatNumber,
    formatQuotaCapBaselineBadge,
    formatQuotaCapMixShiftNote,
    formatQuotaCapProvenanceLabel,
    formatQuotaCapValueText,
    type CopyRegister,
    type Language,
    type LanguagePreference,
} from './i18n';
import type { CanonicalTabId } from './core/tab-routes';
import {
    buildContextAnatomyBarSvg,
    buildPrimaryQuotaBarSvg,
    buildStatusBarHoverSvgs,
    classifyQuotaBarToneByUsedPct,
    resolveContextSvgWatermarks,
    resolveStatusBarTheme,
    STATUSBAR_SVG_MAX_DATA_URI,
    STATUSBAR_SVG_MAX_RAW_B64,
    type ContextAnatomySvgInput,
    type ContextSvgPartitionKey,
    type PrimaryQuotaSvgInput,
    type ResolvedStatusBarTheme,
    type StatusBarHoverSvgBundle,
    type StatusBarThemeOptions,
} from './core/statusbar-svg';
import { contrastRatio } from './core/palette-resolver';
import type { ModelQuotaGroup } from './model-quota';
import { quotaGroupAt } from './webview-profile-tab';
import { formatResetCountdownFromMs } from './reset-time';
import { getDaysUntilBillingDay } from './billing-day';
import {
    computeCallTelemetry,
    computePrimaryTelemetry,
    formatCachePercent,
    formatLatency,
    formatSpeed,
    selectAggregateSpeedMetric,
    type CacheState,
    type PromptCacheTtlEvaluation,
    type SessionTelemetrySummary,
    type SpeedMetricMode,
    type TelemetryAggregate,
} from './telemetry-metrics';
import {
    applySectionBudget,
    budgetTooltipSections,
    getMaxQuotaRows,
    getSectionLineBudget,
    isAtomicCommandLinkLine,
    isAtomicDataUriLine,
    isAtomicHoverLine,
    measureMarkdownSvgBudgets,
    parseTooltipDensity,
    renderHoverSections,
    resolveEffectiveMode,
    SECTION_FULL_MAX_LINES,
    TOOLTIP_MAX_CHARS,
    TOOLTIP_MAX_CHARS_SVG,
    TOOLTIP_MAX_LINES,
    truncateByDisplayWidth,
    type EffectiveMode,
    type HoverSection,
    type TooltipBudgetOptions,
    type TooltipBudgetRenderedResult,
    type TooltipDensity,
} from './tooltip-budget';
import {
    formatCreditExpiry,
    getContextReading,
    getContextRemaining,
    monitorBackendMessage,
    monitorStatusLabel,
    MONITOR_COMMAND,
    quotaResetLabel,
    resetCountdown,
    resolveShortQuotaWindow,
    selectMonitorQuotaGroups,
    usableCount,
    type MonitorState,
    type MonitorStatus,
    type OverviewDestination,
} from './monitor-overview';
import {
    calculateCompressionStats,
    type CompressionStats,
    type MonitorStaleState,
} from './webview-overview-tab';
import {
    formatQuotaLevelPercent,
    projectQuotaDisplay,
    type QuotaDirectionMode,
    type QuotaRunwayEstimate,
    type QuotaWindowMode,
    type WeeklyQuotaRunwayEstimate,
} from './quota-runway';

export { calculateCompressionStats, computeOrchestratorSplit };
export type { CompressionStats, OrchestratorSplitSummary };

// Re-export pure helpers for tests / external callers
export {
    resolveEffectiveMode,
    selectQuotaRows,
    getMaxQuotaRows,
    getLineBudget,
    applyLineBudget,
    ensureCtaLast,
    parseTooltipDensity,
    truncateByDisplayWidth,
    getSectionLineBudget,
    applySectionBudget,
    budgetTooltipSections,
    renderHoverSections,
    isAtomicDataUriLine,
    isAtomicCommandLinkLine,
    isAtomicHoverLine,
    measureMarkdownSvgBudgets,
    COMPACT_MAX_QUOTA_ROWS,
    NORMAL_MAX_QUOTA_ROWS,
    COMPACT_MAX_LINES,
    NORMAL_MAX_LINES,
    SECTION_COMPACT_MAX_LINES,
    SECTION_NORMAL_MAX_LINES,
    SECTION_FULL_MAX_LINES,
    TOOLTIP_MAX_LINES,
    TOOLTIP_MAX_CHARS,
    TOOLTIP_MAX_CHARS_SVG,
    STATUSBAR_SVG_MAX_RAW_B64,
    STATUSBAR_SVG_MAX_DATA_URI,
} from './tooltip-budget';
export {
    buildContextAnatomyBarSvg,
    buildPrimaryQuotaBarSvg,
    buildStatusBarHoverSvgs,
    classifyQuotaBarToneByUsedPct,
    resolveContextSvgWatermarks,
    resolveStatusBarTheme,
} from './core/statusbar-svg';
export type {
    TooltipDensity,
    EffectiveMode,
    QuotaSelectable,
    HoverSection,
    TooltipBudgetOptions,
    TooltipBudgetRenderedResult,
} from './tooltip-budget';
export type {
    ContextAnatomySvgInput,
    ContextSvgPartitionKey,
    PrimaryQuotaSvgInput,
    ResolvedStatusBarTheme,
    StatusBarHoverSvgBundle,
    StatusBarThemeOptions,
} from './core/statusbar-svg';

const REFRESH_COMMAND = 'antigravity-context-monitor.refresh';
type HoverDestination = OverviewDestination | CanonicalTabId | 'gmdata' | 'pricing';

// ─── Snapshot Types ───────────────────────────────────────────────────────────

export interface LatestCallSnapshot {
    modelLabel: string;
    rawModel: string;
    responseModel?: string;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheHitRate: number | null;
    costUsd: number | null;
    isUnpriced: boolean;
    ttftSeconds: number | null;
    streamingSeconds: number | null;
    totalSeconds: number | null;
    speedTokPerSec: number | null;
    endToEndTokPerSec: number | null;
    status: 'ok' | 'retried' | 'error';
    retries: number;
}

export interface StatusBarPoolQuotaCapInput {
    fiveHour?: QuotaCapProjection | null;
    weekly?: QuotaCapProjection | null;
    fiveHourValueText?: string;
    weeklyValueText?: string;
    compact5hValue?: string;
    compact7dValue?: string;
    primaryCompactValueText?: string;
    provenanceText?: string;
    baselineBadgeText?: string;
    mixNoteText?: string;
}

export interface RetryWasteSummary {
    retryCount: number;
    retryTokens: number;
    estWasteCostUsd: number | null;
    topErrorCode: string;
}

export interface HoverCostSnapshot {
    todayCostUsd?: number | null;
    todayHasUnpriced?: boolean;
    sessionCostUsd?: number | null;
    sessionHasUnpriced?: boolean;
}

interface ComputedHoverExtras {
    latestCall: LatestCallSnapshot | null;
    sessionCostUsd: number | null;
    sessionHasUnpriced: boolean;
    blendedInputUsdPerMillion: number | null;
    retryWaste: RetryWasteSummary | null;
    primaryCalls: GMCallEntry[];
}

// ─── Token & Gauge Formatting ─────────────────────────────────────────────────

/**
 * Format a token count for display (e.g. 45231 → "45.2k", 1500000 → "1.5M").
 */
export function formatTokenCount(count: number): string {
    return formatTokenValue(count);
}

/**
 * Format a context limit for display (e.g. 2000000 → "2M").
 */
export function formatContextLimit(limit: number): string {
    return formatTokenValue(limit);
}

function formatTokenValue(value: number): string {
    const safe = Math.max(0, value);
    if (safe >= 1_000_000) {
        return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (safe >= 1_000) {
        return `${(safe / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
    }
    return safe.toString();
}

/**
 * Build a theme-neutral Unicode capsule progress meter (crisp in Dark, Light, and High Contrast).
 */
export function buildUnicodeGauge(percent: number, slots = 8): string {
    const clampedSlots = Math.max(2, Math.floor(slots));
    if (!Number.isFinite(percent)) {
        return '▱'.repeat(clampedSlots);
    }
    const clampedPct = Math.max(0, Math.min(100, percent));
    const filled = Math.round((clampedPct / 100) * clampedSlots);
    return '▰'.repeat(filled) + '▱'.repeat(clampedSlots - filled);
}

/**
 * Escape Markdown special characters in dynamic content to prevent
 * broken rendering in VS Code tooltip MarkdownStrings.
 */
export function escapeMarkdown(text: string): string {
    return text.replace(/[\x00-\x1F\x7F\u2028\u2029\u202A-\u202E\u2066-\u2069]+/g, ' ').replace(/[&|*_~`\[\]\\#<>!$()]/g, '\\$&');
}

function normalizeHoverLine(text: string): string {
    return text.replace(/[\x00-\x1F\x7F\u2028\u2029\u202A-\u202E\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function formatHoverText(text: string, maxWidth: number): string {
    return escapeMarkdown(truncateByDisplayWidth(normalizeHoverLine(text), maxWidth));
}

function formatInlineCode(text: string, maxWidth: number): string {
    const safe = truncateByDisplayWidth(normalizeHoverLine(text), maxWidth).replace(/`/g, "'").replace(/\|/g, '/');
    return `\`${safe}\``;
}

function resolveConfiguredDensity(value: unknown): TooltipDensity {
    if (value === 'detailed') { return 'full'; }
    return parseTooltipDensity(value);
}

function monitorStateIcon(state: MonitorState): string {
    switch (state) {
        case 'connecting': return '$(sync~spin)';
        case 'disconnected': return '$(debug-disconnect)';
        case 'empty': return '$(comment-discussion)';
        case 'idle': return '$(clock)';
        case 'active': return '$(pulse)';
    }
}

function suppressSessionTelemetry(projection?: SurfaceObservationProjection | null): boolean {
    return Boolean(projection?.isZeroStepFresh || projection?.isIncomplete);
}

function hasTelemetryReading(agg: TelemetryAggregate): boolean {
    return agg.totalCalls > 0 && (
        (agg.latestGenTokPerSec ?? agg.weightedGenTokPerSec) !== null
        || (agg.avgTtftSeconds ?? agg.latestTtftSeconds) !== null
        || agg.tokenCacheHitRate !== null
    );
}

function validQuotaFraction(value: number | null | undefined): number | null {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
        ? value
        : null;
}

// A model-list sample is a legacy short-window reading only when neither
// dedicated window exists. Never borrow the picker's reset for a reported window.
function statusBarWindows(group: ModelQuotaGroup | undefined, nowMs: number, picker?: ModelConfig) {
    const legacy = !group?.fiveHourQuota && !group?.weeklyQuota;
    const reading = (fraction: number | null | undefined, reset?: string | null) => {
        const resetTimeMs = validResetTimestamp(reset);
        return {
            remainingFraction: resetTimeMs !== null && resetTimeMs <= nowMs ? null : validQuotaFraction(fraction),
            resetTimeMs,
        };
    };
    const window = group && resolveShortQuotaWindow(group);
    const picked = legacy ? picker?.quotaInfo : undefined;
    const short = reading(validQuotaFraction(picked?.remainingFraction) ?? window?.remainingFraction,
        picked?.resetTime || window?.resetTime);
    const week = reading(group?.weeklyQuota?.remainingFraction, group?.weeklyQuota?.resetTime);
    return { short, week, legacy };
}

function quotaLabel(fraction: number | null, used: boolean): string {
    return formatQuotaLevelPercent(fraction === null ? null : used ? 100 - fraction * 100 : fraction * 100, used);
}

function validResetTimestamp(iso: string | null | undefined): number | null {
    const parsed = parseStrictResetTimestamp(iso);
    return parsed !== null && parsed > 0 ? parsed : null;
}

function formatSignedPercentDelta(deltaPct: number | null | undefined): string {
    if (deltaPct === null || deltaPct === undefined || !Number.isFinite(deltaPct)) {
        return '';
    }
    const rounded = Math.round(deltaPct);
    const normalized = Object.is(rounded, -0) ? 0 : rounded;
    return `${normalized > 0 ? '+' : ''}${normalized}%`;
}

function formatCacheWarmthShort(state: CacheState): string {
    switch (state) {
        case 'warm': return t('telemetry.cacheState.warm');
        case 'warming': return t('telemetry.cacheState.warming');
        case 'cold': return t('telemetry.cacheState.cold');
        default: return '';
    }
}

export function buildLatestCallSnapshot(
    call: GMCallEntry,
    customPricing: Record<string, ModelPricing> = {},
): LatestCallSnapshot {
    const normalizedPrimary = normalizeModelDisplayName(call.modelDisplay || call.model);
    const normalizedResponse = call.responseModel ? normalizeModelDisplayName(call.responseModel) : '';
    const isRawPlaceholder = (s: string) => /^MODEL_PLACEHOLDER_M\d+$/i.test(s.trim());
    const modelLabel = (normalizedPrimary && !isRawPlaceholder(normalizedPrimary) ? normalizedPrimary : '')
        || (normalizedResponse && !isRawPlaceholder(normalizedResponse) ? normalizedResponse : '')
        || normalizedPrimary
        || normalizedResponse
        || call.modelDisplay
        || call.model
        || call.responseModel
        || '—';
    const rawModel = call.model || call.responseModel || call.modelDisplay || '';
    const pricingModel = selectPricingModel(call.model || call.modelDisplay, call.responseModel, customPricing);
    const pricing = findPricingForDate(pricingModel, customPricing, call.createdAt || '');
    const costUsd = pricing ? costFromTokens(call, pricing) : null;

    const telemetry = computeCallTelemetry(call, customPricing);
    const { ttftSeconds, streamingSeconds } = telemetry;
    const totalSeconds = ttftSeconds !== null && streamingSeconds !== null ? ttftSeconds + streamingSeconds : null;

    const status: LatestCallSnapshot['status'] = call.hasError
        ? 'error'
        : call.retries > 0
            ? 'retried'
            : 'ok';

    return {
        modelLabel,
        rawModel,
        ...(call.responseModel ? { responseModel: call.responseModel } : {}),
        inputTokens: Math.max(0, call.inputTokens || 0),
        outputTokens: Math.max(0, call.outputTokens || 0),
        thinkingTokens: Math.max(0, call.thinkingTokens || 0),
        cacheReadTokens: Math.max(0, call.cacheReadTokens || 0),
        cacheHitRate: telemetry.promptCacheHitRate,
        costUsd,
        isUnpriced: !pricing,
        ttftSeconds,
        streamingSeconds,
        totalSeconds,
        speedTokPerSec: telemetry.totalGenTokPerSec,
        endToEndTokPerSec: telemetry.endToEndTokPerSec,
        status,
        retries: Math.max(0, call.retries || 0),
    };
}

function computeHoverExtras(
    gmSummary: GMSummary,
    activeCascadeId: string | undefined,
    customPricing: Record<string, ModelPricing>,
): ComputedHoverExtras {
    const activeId = activeCascadeId?.trim();
    const activeConv = activeId
        ? gmSummary.conversations.find(conversation => conversation.cascadeId === activeId)
        : undefined;
    const primaryCalls = activeId ? activeConv?.calls ?? [] : gmSummary.conversations.flatMap(conversation => conversation.calls);

    // Pick newest call by createdAt (fallback to array order)
    let latestCallEntry: GMCallEntry | null = null;
    let latestTs = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < primaryCalls.length; i++) {
        const c = primaryCalls[i];
        const ts = c.createdAt ? Date.parse(c.createdAt) : Number.NaN;
        if (Number.isFinite(ts)) {
            if (ts >= latestTs) {
                latestTs = ts;
                latestCallEntry = c;
            }
        } else if (latestCallEntry === null || latestTs === Number.NEGATIVE_INFINITY) {
            latestCallEntry = c;
        }
    }

    let sessionCostSum = 0;
    let pricedCallCount = 0;
    let sessionHasUnpriced = false;
    let weightedInputDollars = 0;
    let weightedInputTokens = 0;

    for (const c of primaryCalls) {
        const pricingModel = selectPricingModel(c.model || c.modelDisplay, c.responseModel, customPricing);
        const pricing = findPricingForDate(pricingModel, customPricing, c.createdAt || '');
        if (pricing) {
            pricedCallCount++;
            sessionCostSum += costFromTokens(c, pricing);
            const freshIn = Math.max(0, c.inputTokens || 0);
            const cacheIn = Math.max(0, c.cacheReadTokens || 0);
            const totalIn = freshIn + cacheIn;
            if (totalIn > 0) {
                weightedInputDollars += freshIn * pricing.input + cacheIn * pricing.cacheRead;
                weightedInputTokens += totalIn;
            }
        } else {
            sessionHasUnpriced = true;
        }
    }

    const sessionCostUsd = pricedCallCount > 0 ? sessionCostSum : null;
    const blendedInputUsdPerMillion = weightedInputTokens > 0
        ? weightedInputDollars / weightedInputTokens
        : null;

    // Retry waste across session
    let retryWaste: RetryWasteSummary | null = null;
    const useSummaryTotals = !activeId || (activeConv && gmSummary.conversations.length === 1);
    const totalRetryCount = useSummaryTotals
        ? Math.max(0, gmSummary.totalRetryCount || 0)
        : primaryCalls.reduce((count, call) => count + Math.max(0, call.retries || 0), 0);
    if (totalRetryCount > 0) {
        let wasteCost = 0;
        let hasWasteCost = false;
        let retryTokSum = 0;
        for (const c of primaryCalls) {
            const rIn = Math.max(0, c.retryTokensIn || 0);
            const rOut = Math.max(0, c.retryTokensOut || 0);
            if (rIn + rOut <= 0) { continue; }
            retryTokSum += rIn + rOut;
            const pricingModel = selectPricingModel(c.model || c.modelDisplay, c.responseModel, customPricing);
            const pricing = findPricingForDate(pricingModel, customPricing, c.createdAt || '');
            if (pricing) {
                wasteCost += (rIn * pricing.input + rOut * pricing.output) / 1_000_000;
                hasWasteCost = true;
            }
        }
        const errorCodes = useSummaryTotals ? gmSummary.retryErrorCodes : gmSummary.retryErrorCodesByConv?.[activeId];
        const errEntries = Object.entries(errorCodes || {})
            .sort((a, b) => b[1] - a[1]);
        retryWaste = {
            retryCount: totalRetryCount,
            retryTokens: useSummaryTotals ? Math.max(retryTokSum, gmSummary.totalRetryTokens || 0) : retryTokSum,
            estWasteCostUsd: hasWasteCost && wasteCost > 0 ? wasteCost : null,
            topErrorCode: errEntries[0]?.[0] || '',
        };
    }

    return {
        latestCall: latestCallEntry ? buildLatestCallSnapshot(latestCallEntry, customPricing) : null,
        sessionCostUsd,
        sessionHasUnpriced,
        blendedInputUsdPerMillion,
        retryWaste,
        primaryCalls,
    };
}

// ─── Status Bar Colors & v2 Unified Thresholds (65% / 85% / 100%) ────────────

export type StatusBarSeverity = 'ok' | 'warning' | 'error' | 'critical';

export const DEFAULT_CONTEXT_WARN_PCT = 65;
export const DEFAULT_CONTEXT_CRITICAL_PCT = 85;
export const DEFAULT_CONTEXT_OVERFLOW_PCT = 100;

export function normalizeContextThresholds(
    warnPct?: number | null,
    criticalPct?: number | null,
): { warnPct: number; criticalPct: number } {
    const w = typeof warnPct === 'number' && Number.isFinite(warnPct) ? warnPct : DEFAULT_CONTEXT_WARN_PCT;
    const c = typeof criticalPct === 'number' && Number.isFinite(criticalPct) ? criticalPct : DEFAULT_CONTEXT_CRITICAL_PCT;
    if (w >= 40 && w < c && c <= 99) {
        return { warnPct: w, criticalPct: c };
    }
    return { warnPct: DEFAULT_CONTEXT_WARN_PCT, criticalPct: DEFAULT_CONTEXT_CRITICAL_PCT };
}

export function classifyStatusBarContextSeverity(
    rawUsagePercent: number | null | undefined,
    warnPct = DEFAULT_CONTEXT_WARN_PCT,
    criticalPct = DEFAULT_CONTEXT_CRITICAL_PCT,
): StatusBarSeverity {
    if (rawUsagePercent === null || rawUsagePercent === undefined || !Number.isFinite(rawUsagePercent) || rawUsagePercent < 0) {
        return 'ok';
    }
    const thresholds = normalizeContextThresholds(warnPct, criticalPct);
    if (rawUsagePercent >= DEFAULT_CONTEXT_OVERFLOW_PCT) { return 'critical'; }
    if (rawUsagePercent >= thresholds.criticalPct) { return 'error'; }
    if (rawUsagePercent >= thresholds.warnPct) { return 'warning'; }
    return 'ok';
}

function getSeverity(
    usagePercent: number,
    warnPct = DEFAULT_CONTEXT_WARN_PCT,
    criticalPct = DEFAULT_CONTEXT_CRITICAL_PCT,
): StatusBarSeverity {
    return classifyStatusBarContextSeverity(usagePercent, warnPct, criticalPct);
}

function formatSpeedForRegister(
    tokPerSec: number | null | undefined,
    lang: Language,
    register: CopyRegister,
): string {
    if (tokPerSec === null || tokPerSec === undefined || !Number.isFinite(tokPerSec) || tokPerSec <= 0) {
        return '—';
    }
    if (lang === 'zh' && register === 'plain') {
        const v = tokPerSec >= 999.95
            ? `${(tokPerSec / 1000).toFixed(1)}k`
            : tokPerSec.toFixed(1);
        return tReg('perf.speedUnit', { v }, 'plain', 'zh');
    }
    return formatSpeed(tokPerSec);
}

function getSeverityColor(severity: StatusBarSeverity): vscode.ThemeColor | undefined {
    switch (severity) {
        case 'critical': return new vscode.ThemeColor('statusBarItem.errorBackground');
        case 'error': return new vscode.ThemeColor('statusBarItem.errorBackground');
        case 'warning': return new vscode.ThemeColor('statusBarItem.warningBackground');
        default: return undefined;
    }
}

function getSeverityIcon(severity: StatusBarSeverity): string {
    switch (severity) {
        case 'critical': return '$(zap)';
        case 'error': return '$(warning)';
        case 'warning': return '$(info)';
        default: return '$(pulse)';
    }
}

function severityFromHealthStatus(status: ContextHealthStatus): StatusBarSeverity {
    switch (status) {
        case 'overflow': return 'critical';
        case 'high_pressure': return 'error';
        case 'elevated': return 'warning';
        case 'fresh':
        case 'healthy':
        case 'incomplete':
        default:
            return 'ok';
    }
}

// ─── Tooltip density diagnostics (one-shot per signature, PATH-check style) ───

let lastDensityDiagKey = '';
let densityDiagLogger: ((message: string) => void) | null = null;

/** Inject the extension's OutputChannel logger (called once from activate()). */
export function setTooltipDiagLogger(logger: (message: string) => void): void {
    densityDiagLogger = logger;
}

function logDensityDiagOnce(
    zoomLevel: number,
    density: TooltipDensity,
    effective: EffectiveMode,
    quotaRows: number,
    lang: string,
): void {
    const key = `${zoomLevel}|${density}|${effective}|${quotaRows}|${lang}`;
    if (key === lastDensityDiagKey) {
        return;
    }
    lastDensityDiagKey = key;
    const line = `Tooltip density: zoomLevel=${zoomLevel} density=${density} effective=${effective} quotaRows=${quotaRows} lang=${lang}`;
    if (densityDiagLogger) {
        densityDiagLogger(line);
    } else {
        console.log(`[Antigravity Context Monitor] ${line}`);
    }
}

/** Reset density diagnostic gate (exported for tests). */
export function resetTooltipDensityDiag(): void {
    lastDensityDiagKey = '';
}

// ─── Status Bar Manager ───────────────────────────────────────────────────────

type LastRender =
    | { kind: 'update'; usage: ContextUsage }
    | { kind: 'idle'; limitStr: string; modelId?: string }
    | { kind: 'noConversation'; limitStr: string; modelId?: string }
    | { kind: 'disconnected'; message: string }
    | { kind: 'initializing' };

/** The quota value is the only folder-scoped monitor preference. */
export function quotaStatusBarConfiguration(): vscode.WorkspaceConfiguration {
    const resource = vscode.window.activeTextEditor?.document?.uri ?? vscode.workspace.workspaceFolders?.[0]?.uri ?? null;
    return vscode.workspace.getConfiguration('antigravityContextMonitor', resource);
}

export class StatusBarManager {
    private static readonly RESET_JITTER_HYSTERESIS_MS = 45_000;
    private statusBarItem: vscode.StatusBarItem;
    private cachedConfigs: ModelConfig[] = [];
    private cachedOrchestratorSettings: OrchestratorSettings | null = null;
    private cachedQuotaSummary: UserQuotaSummary | null = null;
    private cachedPlanName: string = '';
    private cachedTierName: string = '';
    private resetCountdownTimer: NodeJS.Timeout | undefined;
    private displayPrefs = {
        showContext: true,
        showQuota: true,
        showResetCountdown: true,
        showAiCredits: true,
        showSpeed: false,
        showCacheHit: false,
        showSessionCost: false,
        showQuotaValue: false,
    };
    private explicitShowQuotaValue: boolean | undefined;
    private pinnedQuotaPool: string | null = null;
    private cachedQuotaCapProjections: Record<string, StatusBarPoolQuotaCapInput> = {};
    private cachedCreditsTotal: number | null = null;
    private cachedBillingDay: number = 0;
    private cachedTelemetry: Pick<SessionTelemetrySummary, 'primary'> | null = null;
    private cachedCustomPricing: Record<string, ModelPricing> = {};
    private cachedExtras: ComputedHoverExtras | null = null;
    private cachedCostSnapshot: HoverCostSnapshot = {};
    private cachedStaleState: MonitorStaleState | null = null;
    private cachedQuotaRunways: Record<string, QuotaRunwayEstimate> = {};
    private cachedWeeklyQuotaRunways: Record<string, WeeklyQuotaRunwayEstimate> = {};
    private cachedPromptCacheTtl: PromptCacheTtlEvaluation | null = null;
    private quotaWindowMode: QuotaWindowMode = '5h';
    private quotaDirectionMode: QuotaDirectionMode = 'remaining';
    private speedMetricMode: SpeedMetricMode = 'decode';
    private cachedCurrency: CurrencyConfig = { code: 'USD' };
    private cachedObservation: PublishedMonitorObservation | null = null;
    private cachedContextPartitions: Partial<Record<ContextSvgPartitionKey, number>> | null = null;
    private explicitThemePrefs: StatusBarThemeOptions = {};
    private statusBarSurface: string | undefined;
    private resolvedTheme?: { key: string; value: ResolvedStatusBarTheme };
    private explicitCopyRegister: CopyRegister | undefined;
    private explicitLanguagePref: LanguagePreference | undefined;
    private explicitContextWarnPct: number | undefined;
    private explicitContextCriticalPct: number | undefined;
    private lastEventHostThemeKind: number | undefined;
    private themeChangeDisposable: { dispose(): void } | undefined;
    private lastRender: LastRender = { kind: 'initializing' };

    // Last committed StatusBarItem property values — prevents redundant setter
    // writes that trigger VS Code IPC $setEntry -> markdownStringEqual object
    // identity failure on isTrusted -> ManagedHoverWidget dispose/recreate flicker.
    private committedName: string | undefined;
    private hasCommittedBackgroundColor = false;
    private committedBackgroundColorId: string | undefined;
    private committedForeground: string | undefined;
    private committedText: string | undefined;
    private committedAriaLabel: string | undefined;
    private committedAriaRole: string | undefined;
    private committedTooltipValue: string | undefined;
    private stabilizedResetMinutes = new Map<string, number>();

    constructor() {
        this.statusBarItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Right,
            100
        );
        this.statusBarItem.command = MONITOR_COMMAND;
        this.themeChangeDisposable = (
            vscode.window as unknown as {
                activeColorTheme?: { kind?: number };
                onDidChangeActiveColorTheme?: (listener: (theme?: { kind?: number }) => void) => { dispose(): void };
            }
        ).onDidChangeActiveColorTheme?.((theme) => {
            this.statusBarSurface = undefined;
            const win = vscode.window as unknown as { activeColorTheme?: { kind?: number } };
            this.lastEventHostThemeKind = (
                typeof theme?.kind === 'number' && theme.kind !== win.activeColorTheme?.kind
            )
                ? theme.kind
                : undefined;
            this.refreshFromConfig();
        });
        this.commitName(t('statusBar.name'));
        this.showInitializing();
        this.statusBarItem.show();
    }

    /** Optional programmatic override for 7-partition context anatomy token slices used in the hover SVG bar. */
    setContextAnatomyPartitions(partitions: Partial<Record<ContextSvgPartitionKey, number>> | null): void {
        this.cachedContextPartitions = partitions ? { ...partitions } : null;
    }

    /** Optional programmatic override for 8-state theme / `+CB` pattern overlay settings. */
    setThemePreferences(prefs: StatusBarThemeOptions | null): boolean {
        if (JSON.stringify(this.explicitThemePrefs) === JSON.stringify(prefs ?? {})) { return false; }
        this.explicitThemePrefs = prefs ? { ...prefs } : {};
        this.resolvedTheme = undefined;
        this.refreshFromConfig();
        return true;
    }

    setStatusBarSurface(value: unknown, force = false): void {
        const color = typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
        if (!force && color === this.statusBarSurface) { return; }
        this.statusBarSurface = color;
        this.refreshFromConfig();
    }

    // Host polarity alone cannot distinguish a light bar from a blue or
    // dark bar. Leave the native foreground intact without an opaque ground.
    private readableForeground(theme: ResolvedStatusBarTheme): string | undefined {
        if (!theme.colors || this.lastRender.kind === 'initializing' || this.lastRender.kind === 'disconnected') {
            return;
        }
        let bg = this.statusBarSurface;
        if (!bg) {
            const custom = vscode.workspace.getConfiguration('workbench').get<Record<string, unknown>>('colorCustomizations');
            if (!custom || Object.keys(custom).some(k => k.startsWith('['))) { return; }
            const color = custom[vscode.workspace.workspaceFolders?.length ? 'statusBar.background' : 'statusBar.noFolderBackground'];
            if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) { return; }
            bg = color;
        }
        return contrastRatio(theme.colors.highlight, bg) >= 4.5 ? theme.colors.highlight : undefined;
    }

    /** Optional programmatic override for `copyRegister: 'plain' | 'technical'`. */
    setCopyRegister(register: CopyRegister | undefined): void {
        this.explicitCopyRegister = register && isCopyRegister(register) ? register : undefined;
    }

    /** Optional programmatic override for `languagePreference: 'auto' | 'zh' | 'en' | 'both'`. */
    setLanguagePreferenceOverride(pref: LanguagePreference | undefined): void {
        this.explicitLanguagePref = pref && isLanguagePreference(pref) ? pref : undefined;
    }

    /** Optional programmatic override for context warning/critical thresholds (`40 <= warnPct < criticalPct <= 99`). */
    setContextThresholds(opts: { warnPct?: number | null; criticalPct?: number | null } | null): void {
        if (!opts) {
            this.explicitContextWarnPct = undefined;
            this.explicitContextCriticalPct = undefined;
            return;
        }
        const normalized = normalizeContextThresholds(opts.warnPct, opts.criticalPct);
        this.explicitContextWarnPct = normalized.warnPct;
        this.explicitContextCriticalPct = normalized.criticalPct;
    }

    /** Resolve live VS Code `activeColorTheme.kind` (`HighContrast` -> `'hc-dark'`, `HighContrastLight` -> `'hc-light'`, `Dark` -> `'dark'`, `Light` -> `'light'`) merged with user `paper`/`ink`/`auto` + `a11yPatternOverlay`. */
    getResolvedTheme(): ResolvedStatusBarTheme {
        const cfg = vscode.workspace.getConfiguration('antigravityContextMonitor');
        const liveActiveKind = (vscode.window as unknown as { activeColorTheme?: { kind?: number } }).activeColorTheme?.kind;
        const hostKind = this.explicitThemePrefs.hostThemeKind !== undefined
            ? this.explicitThemePrefs.hostThemeKind
            : (this.lastEventHostThemeKind ?? liveActiveKind);
        const themeMode = this.explicitThemePrefs.themeMode
            ?? cfg.get<string | undefined>('themeMode', undefined);
        const autoThemePair = this.explicitThemePrefs.autoThemePair
            ?? cfg.get<string | undefined>('autoThemePair', undefined)
            ?? 'light-dark';
        const cfgCb = cfg.get<boolean | undefined>('a11yPatternOverlay', undefined);
        const a11yPatternOverlay = this.explicitThemePrefs.a11yPatternOverlay !== undefined
            ? this.explicitThemePrefs.a11yPatternOverlay
            : (typeof cfgCb === 'boolean' ? cfgCb : false);
        const key = JSON.stringify([hostKind, themeMode, autoThemePair, a11yPatternOverlay]);
        if (this.resolvedTheme?.key === key) { return this.resolvedTheme.value; }
        const value = resolveStatusBarTheme({
            hostThemeKind: hostKind,
            themeMode,
            autoThemePair,
            a11yPatternOverlay,
            explicitTheme: this.explicitThemePrefs.explicitTheme,
            paletteView: this.explicitThemePrefs.paletteView,
        });
        this.resolvedTheme = { key, value };
        return value;
    }

    private resolveActiveLanguage(): Language {
        if (this.explicitLanguagePref) {
            if (isLanguage(this.explicitLanguagePref)) {
                return this.explicitLanguagePref;
            }
            return resolvePerViewEffectiveLanguage('auto', getIdeLocaleSources());
        }
        const cfg = vscode.workspace.getConfiguration('antigravityContextMonitor');
        const cfgPref = cfg.get<string | undefined>('languagePreference', undefined);
        if (cfgPref && isLanguage(cfgPref)) {
            return cfgPref;
        }
        if (cfgPref === 'auto') {
            return resolvePerViewEffectiveLanguage('auto', getIdeLocaleSources());
        }
        return getLanguage();
    }

    private resolveActiveCopyRegister(): CopyRegister {
        if (this.explicitCopyRegister) {
            return this.explicitCopyRegister;
        }
        const cfg = vscode.workspace.getConfiguration('antigravityContextMonitor');
        const cfgReg = cfg.get<string | undefined>('copyRegister', undefined);
        if (cfgReg && isCopyRegister(cfgReg)) {
            return cfgReg;
        }
        return getCopyRegister();
    }

    private resolveContextThresholds(): { warnPct: number; criticalPct: number } {
        const cfg = vscode.workspace.getConfiguration('antigravityContextMonitor');
        const warnRaw = this.explicitContextWarnPct ?? cfg.get<number | undefined>('contextWarnPct', undefined);
        const critRaw = this.explicitContextCriticalPct ?? cfg.get<number | undefined>('contextCriticalPct', undefined);
        return normalizeContextThresholds(warnRaw, critRaw);
    }

    private commitName(name: string): void {
        if (this.committedName === name) { return; }
        this.committedName = name;
        this.statusBarItem.name = name;
    }

    private clearStabilizedResetKeys(prefix?: string): void {
        if (!prefix) {
            this.stabilizedResetMinutes.clear();
            return;
        }
        for (const key of this.stabilizedResetMinutes.keys()) {
            if (key.startsWith(prefix)) {
                this.stabilizedResetMinutes.delete(key);
            }
        }
    }

    private pruneStabilizedResetKeys(prefix: string, activeKeys: ReadonlySet<string>): void {
        for (const key of this.stabilizedResetMinutes.keys()) {
            if (key.startsWith(prefix) && !activeKeys.has(key)) {
                this.stabilizedResetMinutes.delete(key);
            }
        }
    }

    /** Clear all cached reset-minute stabilization entries (e.g., on account switch or reconnect). */
    clearStabilizedResetTimes(): void {
        this.stabilizedResetMinutes.clear();
    }

    /** Record optional stale-cache status for compact tooltip notice (does not trigger redundant re-renders). */
    setStaleState(stale: MonitorStaleState | null): void {
        this.cachedStaleState = stale;
    }

    /** Record optional quota runway estimates for compact at-risk tooltip notice. */
    setQuotaRunways(runways: Record<string, QuotaRunwayEstimate> | null): void {
        this.cachedQuotaRunways = runways ?? {};
    }

    /** Record optional weekly active-hours quota runway estimates for at-risk tooltip notice. */
    setWeeklyQuotaRunways(runways: Record<string, WeeklyQuotaRunwayEstimate> | null): void {
        this.cachedWeeklyQuotaRunways = runways ?? {};
    }

    /** Record optional 5-minute idle prompt cache TTL heuristic state. */
    setPromptCacheTtl(ttl: PromptCacheTtlEvaluation | null): void {
        this.cachedPromptCacheTtl = ttl ?? null;
    }

    /** Record optional v1.18.4 per-pool/model implied quota cap projections & baseline comparisons. */
    setQuotaCapProjections(projections: Record<string, StatusBarPoolQuotaCapInput> | null): void {
        this.cachedQuotaCapProjections = projections ? { ...projections } : {};
    }

    getQuotaCapProjections(): Record<string, StatusBarPoolQuotaCapInput> {
        return { ...this.cachedQuotaCapProjections };
    }

    /** Configure v1.18 quota window (`5h`/`7d`/`tightest`), direction (`remaining`/`used`), speed mode (`decode`/`e2e`), and optional `showQuotaValue`. */
    setQuotaDisplayModes(opts: {
        quotaWindowMode?: QuotaWindowMode;
        quotaDirectionMode?: QuotaDirectionMode;
        speedMetricMode?: SpeedMetricMode;
        showQuotaValue?: boolean;
    }): void {
        if (opts.quotaWindowMode === '5h' || opts.quotaWindowMode === '7d' || opts.quotaWindowMode === 'tightest') {
            this.quotaWindowMode = opts.quotaWindowMode;
        }
        if (opts.quotaDirectionMode === 'remaining' || opts.quotaDirectionMode === 'used') {
            this.quotaDirectionMode = opts.quotaDirectionMode;
        }
        if (opts.speedMetricMode === 'decode' || opts.speedMetricMode === 'e2e') {
            this.speedMetricMode = opts.speedMetricMode;
        }
        if (opts.showQuotaValue !== undefined) {
            this.explicitShowQuotaValue = opts.showQuotaValue;
            this.displayPrefs.showQuotaValue = opts.showQuotaValue;
        }
    }

    getQuotaDisplayModes(): {
        quotaWindowMode: QuotaWindowMode;
        quotaDirectionMode: QuotaDirectionMode;
        speedMetricMode: SpeedMetricMode;
    } {
        return {
            quotaWindowMode: this.quotaWindowMode,
            quotaDirectionMode: this.quotaDirectionMode,
            speedMetricMode: this.speedMetricMode,
        };
    }

    private stabilizeResetMinute(key: string, rawResetMs: number): number {
        const prevMinuteMs = this.stabilizedResetMinutes.get(key);
        if (
            prevMinuteMs !== undefined
            && Math.abs(rawResetMs - prevMinuteMs) < StatusBarManager.RESET_JITTER_HYSTERESIS_MS
        ) {
            return prevMinuteMs;
        }
        const snapped = Math.round(rawResetMs / 60_000) * 60_000;
        this.stabilizedResetMinutes.set(key, snapped);
        return snapped;
    }

    private formatStabilizedQuotaCountdown(key: string, rawResetMs: number, nowMs: number): string {
        const alignedNow = Math.floor(nowMs / 60_000) * 60_000;
        const stabilizedReset = this.stabilizeResetMinute(key, rawResetMs);
        const effectiveReset = stabilizedReset > alignedNow ? stabilizedReset : alignedNow + 60_000;
        return resetCountdown(effectiveReset, alignedNow);
    }

    setModelConfigs(configs: ModelConfig[]): void {
        this.cachedConfigs = configs;
        if (configs.length === 0) {
            this.clearStabilizedResetKeys('bar:');
            this.clearStabilizedResetKeys('fb:');
        }
        this.scheduleResetRefresh();
    }

    setOrchestratorSettings(settings: OrchestratorSettings | null): void {
        this.cachedOrchestratorSettings = settings;
    }

    getOrchestratorSettings(): OrchestratorSettings | null {
        return this.cachedOrchestratorSettings;
    }

    setQuotaSummary(summary: UserQuotaSummary | null): void {
        this.cachedQuotaSummary = summary;
        if (!summary) {
            this.clearStabilizedResetKeys('5h:');
            this.clearStabilizedResetKeys('wk:');
        }
    }

    getQuotaSummary(): UserQuotaSummary | null {
        return this.cachedQuotaSummary;
    }

    setCostSnapshot(snapshot: HoverCostSnapshot): void {
        this.cachedCostSnapshot = { ...snapshot };
    }

    /** Configure display currency & bound custom FX rate (all 10 D5 currencies incl. CAD). */
    setCurrencyConfig(currency: CurrencyInput): void {
        const resolved = resolveCurrencyConfig(currency);
        this.cachedCurrency = {
            code: resolved.preset.code,
            ...(resolved.isCustomRate
                ? { customRatePerUsd: resolved.ratePerUsd, customFxCurrency: resolved.customFxCurrency }
                : {}),
        };
    }

    getCurrencyConfig(): CurrencyConfig {
        return { ...this.cachedCurrency };
    }

    /** Publish the single immutable D9 observation shared across IDE Status Bar & Webview. */
    setPublishedObservation(observation: PublishedMonitorObservation | null): void {
        this.cachedObservation = observation;
    }

    getPublishedObservation(): PublishedMonitorObservation | null {
        return this.cachedObservation;
    }

    getObservationProjection(): SurfaceObservationProjection | null {
        return this.cachedObservation ? projectForIdeStatusBar(this.cachedObservation) : null;
    }

    private getActiveObservationProjection(usage: ContextUsage | null): SurfaceObservationProjection | null {
        const obs = this.cachedObservation;
        if (!obs) { return null; }
        if (usage && obs.subjectCascadeId && obs.subjectCascadeId !== usage.cascadeId) {
            return null;
        }
        return projectForIdeStatusBar(obs);
    }

    private formatDisplayCost(usd: number, precision: 'standard' | 'call' = 'standard'): string {
        if (this.cachedCurrency.code === 'USD') {
            return formatUsdCost(usd, { precision });
        }
        return formatCurrencyAmount(usd, this.cachedCurrency, {
            mode: precision === 'call' ? 'call' : 'standard',
        });
    }

    private formatDisplaySavings(usdSaved: number): string {
        if (!Number.isFinite(usdSaved) || usdSaved <= 0) { return '—'; }
        if (this.cachedCurrency.code === 'USD') {
            return formatUsdSavings(usdSaved);
        }
        const formatted = formatCurrencyAmount(-usdSaved, this.cachedCurrency, {
            mode: 'standard',
            allowNegative: true,
        });
        return formatted.startsWith('-') || formatted.startsWith('>-') ? formatted : '—';
    }

    private formatDisplayPerMillion(usdPerMillion: number): string {
        if (this.cachedCurrency.code === 'USD') {
            return formatUsdPerMillion(usdPerMillion);
        }
        const formatted = formatCurrencyAmount(usdPerMillion, this.cachedCurrency, { mode: 'rate' });
        return formatted === '—' ? '—' : `${formatted}/M`;
    }

    /**
     * Compute and cache session/active telemetry summary + latest-call/cost extras.
     * Pass `null` to clear cleanly (e.g., on account switch or cold start).
     */
    setTelemetry(
        gmSummary: GMSummary | null,
        activeCascadeId?: string,
        customPricing?: Record<string, ModelPricing>,
    ): void {
        this.cachedCustomPricing = customPricing ? { ...customPricing } : {};
        if (!gmSummary) {
            this.cachedTelemetry = null;
            this.cachedExtras = null;
            return;
        }
        const summary = computePrimaryTelemetry(gmSummary, { activeCascadeId, customPricing });
        const hasReading = hasTelemetryReading(summary.primary);
        this.cachedTelemetry = hasReading ? summary : null;
        const hasActivity = hasReading || gmSummary.totalCalls > 0 || (gmSummary.totalRetryCount || 0) > 0;
        this.cachedExtras = hasActivity
            ? computeHoverExtras(gmSummary, activeCascadeId, this.cachedCustomPricing)
            : null;
    }

    setDisplayPrefs(prefs: {
        showContext?: boolean;
        showQuota?: boolean;
        showResetCountdown?: boolean;
        showAiCredits?: boolean;
        showSpeed?: boolean;
        showCacheHit?: boolean;
        showSessionCost?: boolean;
        showQuotaValue?: boolean;
        pinnedQuotaPool?: string | null;
    }): void {
        if (prefs.showContext !== undefined) { this.displayPrefs.showContext = prefs.showContext; }
        if (prefs.showQuota !== undefined) { this.displayPrefs.showQuota = prefs.showQuota; }
        if (prefs.showResetCountdown !== undefined) { this.displayPrefs.showResetCountdown = prefs.showResetCountdown; }
        if (prefs.showAiCredits !== undefined) { this.displayPrefs.showAiCredits = prefs.showAiCredits; }
        if (prefs.showSpeed !== undefined) { this.displayPrefs.showSpeed = prefs.showSpeed; }
        if (prefs.showCacheHit !== undefined) { this.displayPrefs.showCacheHit = prefs.showCacheHit; }
        if (prefs.showSessionCost !== undefined) { this.displayPrefs.showSessionCost = prefs.showSessionCost; }
        if (prefs.showQuotaValue !== undefined) {
            this.explicitShowQuotaValue = prefs.showQuotaValue;
            this.displayPrefs.showQuotaValue = prefs.showQuotaValue;
        }
        if (prefs.pinnedQuotaPool !== undefined) {
            this.pinnedQuotaPool = prefs.pinnedQuotaPool ? prefs.pinnedQuotaPool.trim() || null : null;
        }
    }

    private isShowQuotaValueEnabled(): boolean {
        if (this.explicitShowQuotaValue !== undefined) {
            return this.explicitShowQuotaValue;
        }
        const barSetting = quotaStatusBarConfiguration().get<boolean | undefined>('statusBar.showQuotaValue', undefined);
        if (typeof barSetting === 'boolean') {
            return barSetting;
        }
        const rootSetting = vscode.workspace.getConfiguration('antigravityContextMonitor').get<boolean | undefined>('showQuotaValue', undefined);
        if (typeof rootSetting === 'boolean') {
            return rootSetting;
        }
        return this.displayPrefs.showQuotaValue;
    }

    private formatApproxCurrencyValue(usd: number | null | undefined, mode: 'standard' | 'compact' = 'compact'): string {
        if (usd === null || usd === undefined || !Number.isFinite(usd)) {
            return '—';
        }
        const classified = classifyCurrencyAmount(usd, this.cachedCurrency, { mode });
        if (classified.kind === 'unknown') {
            return '—';
        }
        const formatted = formatCurrencyAmount(usd, this.cachedCurrency, { mode });
        if (formatted === '—' || formatted.startsWith('<') || formatted.startsWith('>') || formatted.startsWith('~')) {
            return formatted;
        }
        return `~${formatted}`;
    }

    private findQuotaCapEntryForGroup(
        group: ModelQuotaGroup | undefined,
        fallbackKey?: string,
    ): StatusBarPoolQuotaCapInput | undefined {
        if (group?.pool && this.cachedQuotaCapProjections[group.pool]) {
            return this.cachedQuotaCapProjections[group.pool];
        }
        if (group?.key && this.cachedQuotaCapProjections[group.key]) {
            return this.cachedQuotaCapProjections[group.key];
        }
        if (fallbackKey && this.cachedQuotaCapProjections[fallbackKey]) {
            return this.cachedQuotaCapProjections[fallbackKey];
        }
        if (group?.readings) {
            for (const reading of group.readings) {
                if (this.cachedQuotaCapProjections[reading.model]) {
                    return this.cachedQuotaCapProjections[reading.model];
                }
            }
        }
        return undefined;
    }

    private resolveCompactBarQuotaValue(
        group: ModelQuotaGroup | undefined,
        fallbackKey: string | undefined,
        effectiveWindow: '5h' | '7d' | null,
        remainingFraction: number | null,
    ): string {
        const entry = this.findQuotaCapEntryForGroup(group, fallbackKey);
        if (!entry) { return ''; }
        const explicit = effectiveWindow === '7d'
            ? (entry.compact7dValue || entry.primaryCompactValueText)
            : (entry.compact5hValue || entry.primaryCompactValueText);
        if (typeof explicit === 'string' && explicit.trim()) {
            return explicit.trim();
        }
        const proj = effectiveWindow === '7d' ? entry.weekly : entry.fiveHour;
        if (!proj || !proj.isEstimated) {
            return '';
        }
        const capUsd = proj.impliedCapUsd;
        const frac = remainingFraction !== null
            ? remainingFraction
            : proj.remainingFraction;
        if (capUsd !== null && Number.isFinite(capUsd) && capUsd > 0 && frac !== null && Number.isFinite(frac)) {
            const clampedFrac = Math.max(0, Math.min(1, frac));
            const targetUsd = this.quotaDirectionMode === 'used'
                ? (1 - clampedFrac) * capUsd
                : clampedFrac * capUsd;
            const formatted = this.formatApproxCurrencyValue(targetUsd, 'compact');
            return formatted !== '—' ? formatted : '';
        }
        const fallbackPrimary = proj.formattedPrimary;
        return fallbackPrimary && fallbackPrimary !== '—' ? fallbackPrimary : '';
    }

    setCredits(total: number | null): void {
        this.cachedCreditsTotal = total !== null && usableCount(total) ? total : null;
    }

    setBillingDay(day: number): void {
        this.cachedBillingDay = (day >= 1 && day <= 31) ? day : 0;
    }

    getDaysUntilRefresh(nowMs?: number): number | null {
        return getDaysUntilBillingDay(this.cachedBillingDay, nowMs !== undefined ? new Date(nowMs) : undefined);
    }

    getEarliestResetTime(): Date | null {
        let earliest: Date | null = null;
        const now = Date.now();
        for (const c of this.cachedConfigs) {
            const resetMs = validResetTimestamp(c.quotaInfo?.resetTime);
            if (resetMs !== null && resetMs > now) {
                const resetDate = new Date(resetMs);
                if (!earliest || resetDate < earliest) {
                    earliest = resetDate;
                }
            }
        }
        return earliest;
    }

    private scheduleResetRefresh(): void {
        if (this.resetCountdownTimer) {
            clearTimeout(this.resetCountdownTimer);
            this.resetCountdownTimer = undefined;
        }
        const earliest = this.getEarliestResetTime();
        if (!earliest) { return; }
        const delayMs = earliest.getTime() - Date.now() + 3000;
        if (delayMs > 0 && delayMs < 24 * 3600_000) {
            this.resetCountdownTimer = setTimeout(() => {
                vscode.commands.executeCommand(REFRESH_COMMAND);
            }, delayMs);
        }
    }

    setPlanName(planName: string, tierName?: string): void {
        this.cachedPlanName = planName;
        this.cachedTierName = tierName || '';
    }

    refreshFromConfig(): void {
        switch (this.lastRender.kind) {
            case 'update':
                this.update(this.lastRender.usage);
                break;
            case 'idle':
                this.showIdle(this.lastRender.limitStr, this.lastRender.modelId);
                break;
            case 'noConversation':
                this.showNoConversation(this.lastRender.limitStr, this.lastRender.modelId);
                break;
            case 'disconnected':
                this.showDisconnected(this.lastRender.message);
                break;
            case 'initializing':
                this.showInitializing();
                break;
            default:
                break;
        }
    }

    get monitorStatus(): MonitorStatus {
        switch (this.lastRender.kind) {
            case 'initializing': return { state: 'connecting' };
            case 'disconnected': return {
                state: 'disconnected',
                backendIssue: this.lastRender.message === 'LS not found' ? 'notFound'
                    : this.lastRender.message === 'LS connection lost' ? 'lost' : 'other',
            };
            case 'noConversation': return { state: 'empty' };
            case 'idle': return { state: 'idle' };
            case 'update': return { state: 'active' };
        }
    }

    showInitializing(): void {
        this.lastRender = { kind: 'initializing' };
        this.clearStabilizedResetKeys('bar:');
        this.renderStatus('$(sync~spin)', [t('statusBar.initializing')], undefined, Date.now());
    }

    showDisconnected(message: string): void {
        this.lastRender = { kind: 'disconnected', message };
        this.clearStabilizedResetKeys('bar:');
        this.renderStatus('$(debug-disconnect)', [t('statusBar.disconnectedLabel')], undefined, Date.now());
    }

    showNoConversation(limitStr: string = '1M', modelId?: string): void {
        this.lastRender = { kind: 'noConversation', limitStr, modelId };
        const nowMs = Date.now();
        this.renderStatus('$(comment-discussion)', [
            this.displayPrefs.showContext ? t('statusBar.noConversationTooltip') : '',
            ...this.indicators(modelId, nowMs),
        ], undefined, nowMs);
    }

    showIdle(limitStr: string = '1M', modelId?: string): void {
        this.lastRender = { kind: 'idle', limitStr, modelId };
        const nowMs = Date.now();
        this.renderStatus('$(clock)', [
            this.displayPrefs.showContext ? t('statusBar.idle') : '',
            ...this.indicators(modelId, nowMs),
        ], undefined, nowMs);
    }

    update(usage: ContextUsage, observation?: PublishedMonitorObservation | null): void {
        if (observation !== undefined) {
            this.cachedObservation = observation;
        }
        this.lastRender = { kind: 'update', usage };
        const nowMs = Date.now();
        const projection = this.getActiveObservationProjection(usage);
        const { warnPct, criticalPct } = this.resolveContextThresholds();
        let used: number | null;
        let limit: number | null;
        let percent: number | null;
        let severity: StatusBarSeverity;
        let isOverflow: boolean;

        if (projection) {
            used = projection.isIncomplete ? null : projection.usedTokens;
            limit = projection.isIncomplete ? null : projection.denominatorTokens;
            percent = projection.isIncomplete ? null : projection.primaryPct;
            const rawEvalPct = projection.isIncomplete
                ? null
                : Math.max(projection.primaryPctRaw ?? 0, projection.compactionPct ?? 0);
            isOverflow = !projection.isIncomplete && (
                projection.isOverflow
                || (projection.primaryPctRaw !== null && projection.primaryPctRaw >= DEFAULT_CONTEXT_OVERFLOW_PCT)
            );
            severity = projection.isIncomplete
                ? 'ok'
                : isOverflow
                    ? 'critical'
                    : (rawEvalPct !== null
                        ? classifyStatusBarContextSeverity(rawEvalPct, warnPct, criticalPct)
                        : severityFromHealthStatus(projection.healthStatus));
        } else {
            const reading = getContextReading(usage);
            used = reading.used;
            limit = reading.limit;
            percent = reading.percent;
            const unroundedPct = used !== null && limit !== null && limit > 0
                ? (used / limit) * 100
                : percent;
            severity = getSeverity(unroundedPct ?? 0, warnPct, criticalPct);
            isOverflow = unroundedPct !== null && unroundedPct >= DEFAULT_CONTEXT_OVERFLOW_PCT;
        }

        const backgroundColor = this.displayPrefs.showContext ? getSeverityColor(severity) : undefined;
        const context = used !== null && limit !== null ? `${formatTokenCount(used)}/${formatContextLimit(limit)}` : '—';
        const flags = usage.hasGaps ? ' $(warning)' : isOverflow ? ' $(fold)' : '';
        this.renderStatus(this.displayPrefs.showContext ? getSeverityIcon(severity) : '$(pulse)', [
            this.displayPrefs.showContext ? `${context}${flags}` : '',
            ...this.indicators(usage.model, nowMs, projection),
        ], backgroundColor, nowMs);
    }

    private effectiveSessionCost(projection?: SurfaceObservationProjection | null): number | null {
        if (projection) {
            if (suppressSessionTelemetry(projection)) {
                return null;
            }
            if (projection.sessionCostUsd !== null && Number.isFinite(projection.sessionCostUsd) && projection.sessionCostUsd > 0) {
                return projection.sessionCostUsd;
            }
        }
        const override = this.cachedCostSnapshot.sessionCostUsd;
        if (override !== undefined && override !== null && Number.isFinite(override) && override > 0) {
            return override;
        }
        const computed = this.cachedExtras?.sessionCostUsd ?? null;
        return computed !== null && Number.isFinite(computed) && computed > 0 ? computed : null;
    }

    private indicators(
        modelId: string | undefined,
        nowMs: number,
        projection?: SurfaceObservationProjection | null,
    ): string[] {
        const id = modelId ? resolveModelId(modelId) || modelId : undefined;
        const config = id ? this.cachedConfigs.find(c => (resolveModelId(c.model) || c.model) === id) : undefined;
        let quota = '';
        let reset = '';
        const activeBarKeys = new Set<string>();
        const canonicalPool = id ? getQuotaPoolKey(id) : undefined;
        const sharedPool = canonicalPool !== id && (canonicalPool === 'gemini' || canonicalPool === 'premium')
            ? canonicalPool : undefined;
        const allGroups = (id || this.pinnedQuotaPool) ? this.selectQuotaGroupsWithWindows(id, nowMs) : [];
        const matchedGroup = this.pinnedQuotaPool
            ? (allGroups.find(group => group.pool === this.pinnedQuotaPool || group.key === this.pinnedQuotaPool) ?? allGroups[0])
            : (id
                ? allGroups.find(group => sharedPool ? group.pool === sharedPool : group.readings.some(reading => reading.model === id))
                : undefined);
        const { short, week } = statusBarWindows(matchedGroup, nowMs, this.pinnedQuotaPool ? undefined : config);
        const quotaProj = projectQuotaDisplay({
            windowMode: this.quotaWindowMode,
            directionMode: this.quotaDirectionMode,
            window5h: short,
            window7d: week,
            nowMs,
        });
        const selected = quotaProj.effectiveWindow === '7d' ? week : quotaProj.effectiveWindow === '5h' ? short : null;
        const remFrac = selected?.remainingFraction ?? null;

        if (this.displayPrefs.showQuota && remFrac !== null) {
            const pctStr = quotaLabel(remFrac, this.quotaDirectionMode === 'used');
            const compactVal = this.isShowQuotaValueEnabled()
                ? this.resolveCompactBarQuotaValue(matchedGroup, sharedPool ?? id, quotaProj.effectiveWindow, remFrac)
                : '';
            const value = compactVal ? `Q${pctStr}·${compactVal}` : pctStr;
            quota = this.quotaWindowMode === '5h' && this.quotaDirectionMode === 'remaining'
                ? `$(layers) ${value} ${tBi('left', '剩余')}`
                : `$(layers) ${tBi(quotaProj.metricLabelEn, quotaProj.metricLabelZh)} ${value}`;
        }
        if (this.displayPrefs.showResetCountdown && id) {
            const resetTimeMs = selected?.resetTimeMs;
            const targetResetIso = resetTimeMs ? new Date(resetTimeMs).toISOString() : undefined;
            const barKey = `bar:${matchedGroup?.key ?? id}:${quotaProj.effectiveWindow}`;
            reset = this.formatResetCountdown(targetResetIso, nowMs, barKey);
            if (reset) { activeBarKeys.add(barKey); }
        }
        this.pruneStabilizedResetKeys('bar:', activeBarKeys);
        const credits = this.displayPrefs.showAiCredits && this.cachedCreditsTotal !== null
            ? `$(zap) ${formatNumber(this.cachedCreditsTotal)}` : '';
        const primary = suppressSessionTelemetry(projection) ? undefined : this.cachedTelemetry?.primary;
        const aggSpeed = primary ? selectAggregateSpeedMetric(primary, this.speedMetricMode) : null;
        const fallbackSpeed = aggSpeed ? (aggSpeed.latestTokPerSec ?? aggSpeed.weightedTokPerSec) : null;
        const publishedSpeed = projection?.speedMode === this.speedMetricMode ? projection.displaySpeedTps : null;
        const speed = publishedSpeed ?? fallbackSpeed;
        const activeLang = this.resolveActiveLanguage();
        const activeRegister = this.resolveActiveCopyRegister();
        const speedModeSuffix = this.speedMetricMode === 'e2e' ? ' E2E' : '';
        const speedSegment = this.displayPrefs.showSpeed && speed !== null && speed > 0
            ? `$(pulse) ${formatSpeedForRegister(speed, activeLang, activeRegister)}${speedModeSuffix}` : '';
        const cacheLabel = activeLang === 'zh' ? '缓存' : 'Cache';
        const cacheSegment = this.displayPrefs.showCacheHit
            && primary
            && primary.totalPromptTokens > 0
            && primary.tokenCacheHitRate !== null
            ? `${cacheLabel} ${formatCachePercent(primary.tokenCacheHitRate)}` : '';
        const sessionCost = this.effectiveSessionCost(projection);
        const costSegment = this.displayPrefs.showSessionCost && sessionCost !== null
            ? `$(credit-card) ${this.formatDisplayCost(sessionCost, 'standard')}`
            : '';
        return [quota, reset, credits, speedSegment, cacheSegment, costSegment];
    }

    private renderStatus(
        icon: string,
        segments: string[],
        backgroundColor?: vscode.ThemeColor,
        nowMs: number = Date.now(),
    ): void {
        this.commitName(t('statusBar.name'));

        const nextBgId = backgroundColor?.id;
        const theme = this.getResolvedTheme();
        const foreground = backgroundColor ? undefined : this.readableForeground(theme);
        if (this.committedForeground !== foreground) {
            this.committedForeground = foreground;
            this.statusBarItem.color = foreground;
        }
        if (!this.hasCommittedBackgroundColor || this.committedBackgroundColorId !== nextBgId) {
            this.hasCommittedBackgroundColor = true;
            this.committedBackgroundColorId = nextBgId;
            this.statusBarItem.backgroundColor = backgroundColor;
        }

        const text = segments.filter(Boolean);
        const nextText = text.length ? `${icon} ${text.join('  ·  ')}` : icon;
        if (this.committedText !== nextText) {
            this.committedText = nextText;
            this.statusBarItem.text = nextText;
        }

        const state = monitorStatusLabel(this.monitorStatus.state);
        const spoken = text.filter(part => part !== state)
            .map(part => part
                .replace('$(layers)', () => this.quotaWindowMode === '5h' && this.quotaDirectionMode === 'remaining'
                    ? tBi('5-hour quota', '5 小时配额') : '')
                .replace('$(clock)', () => tBi('Reset in', '距离重置还有'))
                .replace('$(zap)', () => tBi('AI credits', 'AI 积分'))
                .replace('$(pulse)', () => tBi('Speed', '生成速度'))
                .replace('$(credit-card)', () => t('telemetry.cost'))
                .replace(/\$\([^)]*\)\s*/g, '').trim());
        const nextAriaLabel = [t('statusBar.name'), state, ...spoken].join(' · ');
        const nextAriaRole = 'button';
        if (this.committedAriaLabel !== nextAriaLabel || this.committedAriaRole !== nextAriaRole) {
            this.committedAriaLabel = nextAriaLabel;
            this.committedAriaRole = nextAriaRole;
            this.statusBarItem.accessibilityInformation = {
                label: nextAriaLabel,
                role: nextAriaRole,
            };
        }

        const nextTooltipValue = this.buildHoverMarkdown(nowMs, theme);
        if (this.committedTooltipValue !== nextTooltipValue) {
            this.committedTooltipValue = nextTooltipValue;
            const tooltip = new vscode.MarkdownString(nextTooltipValue);
            tooltip.supportThemeIcons = true;
            tooltip.isTrusted = { enabledCommands: [MONITOR_COMMAND, REFRESH_COMMAND] };
            this.statusBarItem.tooltip = tooltip;
        }
    }

    private selectQuotaGroupsWithWindows(currentModel: string | undefined, nowMs: number): ModelQuotaGroup[] {
        return selectMonitorQuotaGroups(this.cachedConfigs, currentModel, this.cachedQuotaSummary)
            .filter(g => g.minimum !== null || g.resetTime || g.resetDiffers || g.fiveHourQuota || g.weeklyQuota)
            .map(group => quotaGroupAt(group, nowMs));
    }

    /** Render the budgeted Markdown hover tooltip (<= 20 content lines, <= 3500 chars). */
    buildRichTooltip(nowMs: number = Date.now()): string {
        return this.buildHoverMarkdown(nowMs);
    }

    private buildHoverMarkdown(nowMs: number, resolvedTheme = this.getResolvedTheme()): string {
        const status = this.monitorStatus;
        const usage = this.lastRender.kind === 'update' ? this.lastRender.usage : null;
        const connected = status.state !== 'connecting' && status.state !== 'disconnected';
        const currentModel = this.lastRender.kind === 'idle' || this.lastRender.kind === 'noConversation'
            ? this.lastRender.modelId : usage?.model;
        const groups = connected ? this.selectQuotaGroupsWithWindows(currentModel, nowMs) : [];

        const cfg = vscode.workspace.getConfiguration('antigravityContextMonitor');
        const density = resolveConfiguredDensity(cfg.get<string>('statusBar.tooltipDensity', 'auto'));
        const rawZoom = vscode.workspace.getConfiguration('window').get<number>('zoomLevel', 0);
        const zoom = Number.isFinite(rawZoom) ? rawZoom : 0;
        const lang = this.resolveActiveLanguage();
        const copyRegister = this.resolveActiveCopyRegister();
        const mode = resolveEffectiveMode(density, zoom, groups.length, lang);
        const full = density === 'full';
        logDensityDiagOnce(zoom, density, mode, groups.length, lang);

        const svgBundle = connected
            ? this.buildHoverSvgBundle(usage, groups, resolvedTheme, nowMs, cfg)
            : null;

        const sections: HoverSection[] = [];

        // P0: Header + Active Model / Orchestrator Route (+ Context Window Gauge & Hex Base64 SVG)
        const headerSection = this.buildHeaderSection(status, usage, connected, mode, full, lang);
        if (status.state === 'disconnected') {
            sections.push(headerSection);
            sections.push({
                id: 'disconnected',
                priority: 0,
                lines: [monitorBackendMessage(status.backendIssue)],
            });
        } else if (usage) {
            const contextSection = this.buildContextSection(
                usage,
                mode,
                full,
                lang,
                svgBundle?.withinBudget ? svgBundle.context.dataUri : undefined,
            );
            const heroNonSvgLines = contextSection.nonSvgLines
                ? [...headerSection.lines, ...contextSection.nonSvgLines]
                : undefined;
            sections.push({
                id: 'hero',
                priority: 0,
                lines: [...headerSection.lines, ...contextSection.lines],
                ...(heroNonSvgLines ? { nonSvgLines: heroNonSvgLines } : {}),
                compactLines: [
                    headerSection.lines[0],
                    ...(contextSection.compactLines ?? contextSection.nonSvgLines ?? contextSection.lines),
                ],
            });
        } else {
            sections.push(headerSection);
        }

        if (connected) {
            // P3: Latest Call (1-line summary in auto; full 4-col table in full)
            const projection = usage ? this.getActiveObservationProjection(usage) : null;
            const extras = suppressSessionTelemetry(projection) ? null : this.cachedExtras;
            const latestSection = this.buildLatestCallSection(extras?.latestCall, mode, full, lang, copyRegister);
            if (latestSection) {
                sections.push(latestSection);
            }

            // P1: Session & Today Cost + Cache + Speed Ledger (+ Orchestrator Split)
            const kpiSection = this.buildSessionKpiSection(usage, projection, extras, mode, full, lang, copyRegister);
            if (kpiSection) {
                sections.push(kpiSection);
            }

            // P0 (Protected): Dual-Window Quota Table + Hex Base64 Quota Bar SVG (graceful ▰▱ fallback)
            sections.push(
                this.buildQuotaSection(
                    groups,
                    usage,
                    mode,
                    full,
                    nowMs,
                    lang,
                    groups.length > 0 && svgBundle?.withinBudget ? svgBundle.quota : undefined,
                ),
            );

            // P4: Smart Event-Driven Alerts + AI Credits
            const alertsSection = this.buildAlertsSection(usage, extras?.retryWaste, mode, full, nowMs);
            if (alertsSection) {
                sections.push(alertsSection);
            }
        } else {
            this.clearStabilizedResetKeys('5h:');
            this.clearStabilizedResetKeys('fb:');
            this.clearStabilizedResetKeys('wk:');
        }

        // P0: Pinned 1-Click 7-Tab + Refresh Footer Action Bar
        sections.push(this.buildFooterSection(lang));

        const hasEmbeddedSvg = sections.some(s => s.lines.some(isAtomicDataUriLine));
        const budget = getSectionLineBudget(density, mode, zoom);
        const budgeted = budgetTooltipSections(sections, {
            lineBudget: budget,
            maxContentLines: TOOLTIP_MAX_LINES,
            maxChars: hasEmbeddedSvg ? TOOLTIP_MAX_CHARS_SVG : TOOLTIP_MAX_CHARS,
            maxRawB64Chars: STATUSBAR_SVG_MAX_RAW_B64,
            maxDataUriChars: STATUSBAR_SVG_MAX_DATA_URI,
        });
        return budgeted.markdown;
    }

    private buildHoverSvgBundle(
        usage: ContextUsage | null,
        groups: readonly ModelQuotaGroup[],
        resolvedTheme: ResolvedStatusBarTheme,
        nowMs: number,
        cfg: vscode.WorkspaceConfiguration,
    ): StatusBarHoverSvgBundle | null {
        const projection = usage ? this.getActiveObservationProjection(usage) : null;
        const fallbackReading = !projection && usage ? getContextReading(usage) : null;
        const used = projection
            ? (projection.isIncomplete ? null : projection.usedTokens)
            : (fallbackReading?.used ?? null);
        const limit = projection
            ? (projection.isIncomplete ? null : projection.denominatorTokens)
            : (fallbackReading?.limit ?? null);
        const basis: 'compaction' | 'native' = projection
            ? projection.actualBasis
            : (cfg.get<string>('contextPctBasis', 'compaction') === 'native' ? 'native' : 'compaction');
        const compactionLimit = projection
            ? (projection.actualBasis === 'native' ? projection.secondaryDenominatorTokens : projection.denominatorTokens)
            : (basis === 'compaction' ? limit : null);

        const totalThinkingHint = this.cachedExtras
            ? this.cachedExtras.primaryCalls.reduce((sum, c) => sum + Math.max(0, c.thinkingTokens || 0), 0)
            : null;

        const contextInput: ContextAnatomySvgInput = {
            usedTokens: used,
            limitTokens: limit,
            basis,
            compactionLimit,
            partitions: this.cachedContextPartitions ?? undefined,
            fallbackHints: {
                outputTokens: usage?.totalOutputTokens ?? null,
                toolResultsTokens: usage?.totalToolCallOutputTokens ?? null,
                thinkingTokens: totalThinkingHint,
            },
            watermarks: projection && projection.markers.length > 0
                ? projection.markers.map(m => ({ kind: m.id, tokens: m.tokens, pctOfBar: m.positionPct }))
                : undefined,
            width: 96,
            height: 10,
        };

        // Derive stabilized minute-aligned elapsed % for Primary (and optional 7d) Quota SVG so sub-minute polls never flicker
        const alignedNow = Math.floor(nowMs / 60_000) * 60_000;
        const primaryGroup = groups[0];
        let rem5hPct: number | null = null;
        let elapsed5hPct: number | null = null;
        let rem7dPct: number | null = null;
        let elapsed7dPct: number | null = null;

        if (primaryGroup) {
            const { short, week, legacy } = statusBarWindows(primaryGroup, nowMs);
            rem5hPct = short.remainingFraction === null ? null : short.remainingFraction * 100;
            const rawReset5h = short.resetTimeMs;
            if (rem5hPct !== null && rawReset5h !== null && rawReset5h > nowMs) {
                const stabKey = `${legacy ? 'fb' : '5h'}:${primaryGroup.key}`;
                const stabilizedReset = this.stabilizeResetMinute(stabKey, rawReset5h);
                const FIVE_HOUR_MS = 5 * 3_600_000;
                const remMs = Math.max(0, Math.min(FIVE_HOUR_MS, stabilizedReset - alignedNow));
                elapsed5hPct = ((FIVE_HOUR_MS - remMs) / FIVE_HOUR_MS) * 100;
            }

            const weeklyValid = week.remainingFraction;
            if (weeklyValid !== null) {
                rem7dPct = weeklyValid * 100;
                const rawReset7d = week.resetTimeMs;
                if (rawReset7d !== null && rawReset7d > nowMs) {
                    const stabilized7d = this.stabilizeResetMinute(`wk:${primaryGroup.key}`, rawReset7d);
                    const SEVEN_DAY_MS = 7 * 24 * 3_600_000;
                    const remMs = Math.max(0, Math.min(SEVEN_DAY_MS, stabilized7d - alignedNow));
                    elapsed7dPct = ((SEVEN_DAY_MS - remMs) / SEVEN_DAY_MS) * 100;
                }
            }
        }

        const quotaInput: PrimaryQuotaSvgInput = {
            primary: { remainingPct: rem5hPct, elapsedPct: elapsed5hPct },
            secondary: rem7dPct !== null ? { remainingPct: rem7dPct, elapsedPct: elapsed7dPct } : null,
            directionMode: this.quotaDirectionMode,
            width: 88,
        };

        return buildStatusBarHoverSvgs(contextInput, quotaInput, resolvedTheme);
    }

    private buildHeaderSection(
        status: MonitorStatus,
        usage: ContextUsage | null,
        connected: boolean,
        mode: EffectiveMode,
        _full: boolean,
        lang: Language = this.resolveActiveLanguage(),
    ): HoverSection {
        const stateIcon = monitorStateIcon(status.state);
        const stateLabel = monitorStatusLabel(status.state);
        const plan = connected
            ? [this.cachedPlanName, this.cachedTierName]
                .map(label => normalizeHoverLine(label))
                .filter((label, index, all) => label && all.indexOf(label) === index)
                .map(label => truncateByDisplayWidth(label, mode === 'compact' ? 22 : 28))
                .join(' · ')
            : '';
        const planBadge = plan ? ` · ${formatInlineCode(plan, 30)}` : '';

        if (!usage) {
            return {
                id: 'header',
                priority: 0,
                lines: [
                    `**${t('statusBar.name')}**${planBadge} · ${stateIcon} ${stateLabel}`,
                ],
            };
        }

        const rawTitle = normalizeHoverLine(usage.title || '') || t('panel.currentSessionLabel');
        const title = formatHoverText(rawTitle, mode === 'compact' ? 30 : 44);
        const stepsSuffix = usableCount(usage.stepCount) && usage.stepCount > 0
            ? ` · ${formatNumber(usage.stepCount)} ${tBi(usage.stepCount === 1 ? 'step' : 'steps', '步')}`
            : '';

        let modelOrOrchSegment: string;
        const orch = usage.orchestratorConfig;
        if (orch?.planModel && orch?.executionModel) {
            const planId = resolveModelId(orch.planModel) || orch.planModel;
            const execId = resolveModelId(orch.executionModel) || orch.executionModel;
            const planName = localizePickerEffortLabel(planId, getModelDisplayName(planId), lang);
            const execName = localizePickerEffortLabel(execId, getModelDisplayName(execId), lang);
            const isCrossPool = getQuotaPoolKey(planId) !== getQuotaPoolKey(execId);
            const crossBadge = isCrossPool ? ` *(${t('orchestrator.crossPool')})*` : '';
            modelOrOrchSegment = `$(git-branch) **${tBi('Orchestrator', '编排')}** · ${formatInlineCode(planName, 34)} → ${formatInlineCode(execName, 34)}${crossBadge}`;
        } else {
            const id = resolveModelId(usage.model) || usage.model;
            const name = localizePickerEffortLabel(id, usage.modelDisplayName, lang);
            const model = formatHoverText(name, mode === 'compact' ? 32 : 46);
            const accuracy = usage.isEstimated ? tBi('Estimated', '估算') : tBi('Measured', '实测');
            modelOrOrchSegment = `$(hubot) ${model} · ${accuracy}`;
        }

        const lines: string[] = mode === 'compact'
            ? [
                `**${title}** · ${stateIcon} ${stateLabel}${stepsSuffix}${planBadge}`,
                modelOrOrchSegment,
            ]
            : [
                `**${title}** · ${stateIcon} ${stateLabel}${stepsSuffix}${planBadge} · ${modelOrOrchSegment}`,
            ];

        return {
            id: 'header',
            priority: 0,
            lines,
        };
    }

    private buildContextSection(
        usage: ContextUsage,
        mode: EffectiveMode,
        full: boolean,
        lang: Language = this.resolveActiveLanguage(),
        contextSvgDataUri?: string,
    ): HoverSection {
        const projection = this.getActiveObservationProjection(usage);
        const { criticalPct } = this.resolveContextThresholds();
        const fallbackReading = projection ? null : getContextReading(usage);
        const used = projection
            ? (projection.isIncomplete ? null : projection.usedTokens)
            : fallbackReading!.used;
        const limit = projection
            ? (projection.isIncomplete ? null : projection.denominatorTokens)
            : fallbackReading!.limit;
        const percent = projection
            ? (projection.isIncomplete ? null : projection.primaryPct)
            : fallbackReading!.percent;
        const unroundedPct = projection
            ? projection.primaryPctRaw
            : (used !== null && limit !== null && limit > 0 ? (used / limit) * 100 : percent);
        const pctLabel = projection
            ? projection.primaryPctText
            : (percent !== null ? `${percent.toFixed(1)}%` : '—');
        const gaugePct = projection ? projection.geometryFillPct : (percent ?? 0);
        const compactionWarn = projection
            ? (projection.compactionWarningActive || (unroundedPct !== null && unroundedPct >= criticalPct))
            : (unroundedPct !== null && unroundedPct >= criticalPct);
        const isOverflow = projection
            ? (projection.isOverflow || (unroundedPct !== null && unroundedPct >= DEFAULT_CONTEXT_OVERFLOW_PCT))
            : (unroundedPct !== null && unroundedPct >= DEFAULT_CONTEXT_OVERFLOW_PCT);
        const basisSuffix = projection && projection.actualBasis === 'native' && projection.hasDualCap
            ? ` *(${tBi('Native', '原生窗口')})*`
            : '';
        const remaining = getContextRemaining(used, limit);
        const lines: string[] = [];
        const nonSvgLines: string[] = [];
        const compactLines: string[] = [];

        if (used !== null && limit !== null && percent !== null) {
            const number = full ? (n: number) => formatNumber(n) : formatTokenCount;
            const unicodeGauge = `\`${buildUnicodeGauge(gaugePct, 8)}\``;
            const svgAlt = lang === 'zh' ? '上下文构成' : 'Context';
            const activeGauge = contextSvgDataUri
                ? `![${svgAlt}](${contextSvgDataUri})`
                : unicodeGauge;
            const buildLead = (gaugeToken: string) =>
                `$(dashboard) **${tBi('Context', '上下文')}** ${gaugeToken} **${pctLabel}**${basisSuffix} · **${number(used)}** / ${number(limit)} tokens`;
            const unicodeLead = buildLead(unicodeGauge);
            const primaryLead = buildLead(activeGauge);
            compactLines.push(unicodeLead);
            if (mode === 'compact') {
                lines.push(primaryLead);
                nonSvgLines.push(unicodeLead);
            } else {
                const nearWarn = compactionWarn
                    ? ` · $(warning) ${tBi('Near compression', '接近自动压缩')}`
                    : '';
                if (!full) {
                    const remInline = remaining
                        ? ` · ${tBi('Remaining', '剩余')} **${number(remaining.tokens)}** (${remaining.percent.toFixed(1)}%)`
                        : '';
                    lines.push(`${primaryLead}${remInline}${nearWarn}`);
                    nonSvgLines.push(`${unicodeLead}${remInline}${nearWarn}`);
                } else {
                    const buildFullLead = (leadStr: string): string => {
                        const subParts: string[] = [leadStr];
                        if (remaining) {
                            subParts.push(`· ${tBi('Remaining', '剩余')} **${number(remaining.tokens)}** (${remaining.percent.toFixed(1)}%)`);
                            const detailParts: string[] = [];
                            if (usableCount(usage.totalOutputTokens) && usage.totalOutputTokens > 0) {
                                detailParts.push(`${t('tooltip.modelOutput')} ${formatTokenCount(usage.totalOutputTokens)}`);
                            }
                            if (usableCount(usage.totalToolCallOutputTokens) && usage.totalToolCallOutputTokens > 0) {
                                detailParts.push(`${t('tooltip.toolResults')} ${formatTokenCount(usage.totalToolCallOutputTokens)}`);
                            }
                            if (usableCount(usage.imageGenStepCount) && usage.imageGenStepCount > 0) {
                                detailParts.push(`${t('tooltip.imageGen')} ${usage.imageGenStepCount}`);
                            }
                            if (detailParts.length > 0) {
                                subParts.push(`*(${detailParts.join(' · ')})*`);
                            }
                        }
                        return `${subParts.join(' ')}${nearWarn}`;
                    };
                    lines.push(buildFullLead(primaryLead));
                    nonSvgLines.push(buildFullLead(unicodeLead));
                }
            }
        } else {
            const unavail = tBi('Context measurement unavailable', '暂无上下文计量');
            lines.push(unavail);
            nonSvgLines.push(unavail);
            compactLines.push(unavail);
        }

        const criticalAlerts: string[] = [];
        if (usage.compressionDetected) {
            const compression = calculateCompressionStats(usage);
            const label = t(usage.checkpointCompressionDrop > 0 ? 'tooltip.compressed' : 'tooltip.contextDecreased');
            const detail = compression
                ? ` · −${formatTokenCount(compression.dropTokens)}${mode !== 'compact' ? ` (${compression.dropPercent.toFixed(0)}%)` : ''}`
                : '';
            criticalAlerts.push(`$(fold) ${label}${detail}`);
        }
        if (usage.hasGaps) {
            criticalAlerts.push(`$(warning) ${tBi('Some steps are missing', '部分步骤缺失')}`);
        }
        if (isOverflow) {
            criticalAlerts.push(`$(fold) ${tBi('Above the context limit', '已超过上下文上限')}`);
        }
        if (usage.imageGenerationIncomplete) {
            criticalAlerts.push(`$(warning) ${tBi('Image workflow data is incomplete', '图片工作流数据不完整')}`);
        }

        lines.push(...criticalAlerts);
        nonSvgLines.push(...criticalAlerts);
        compactLines.push(...criticalAlerts);

        return {
            id: 'context',
            priority: 0,
            lines,
            nonSvgLines,
            compactLines,
        };
    }

    private buildLatestCallSection(
        latest: LatestCallSnapshot | null | undefined,
        mode: EffectiveMode,
        full: boolean,
        lang: Language = this.resolveActiveLanguage(),
        copyRegister: CopyRegister = this.resolveActiveCopyRegister(),
    ): HoverSection | null {
        if (!latest || mode === 'compact') { return null; }

        const canonicalId = resolveModelId(latest.rawModel) || latest.rawModel;
        const localizedModelLabel = localizePickerEffortLabel(canonicalId, latest.modelLabel, lang);
        const rawSlugSuffix = full && latest.responseModel && latest.responseModel !== latest.modelLabel
            ? ` *(${formatInlineCode(latest.responseModel, 32)})*`
            : '';

        const statusBadge = latest.status === 'error'
            ? `$(error) ${tBi('Error', '失败')}`
            : latest.status === 'retried'
                ? `$(warning) ${tBi(`Retry ×${latest.retries}`, `重试 ×${latest.retries}`)}`
                : `$(pass-filled) ${tBi('OK', '成功')}`;

        const header = `$(history) **${t('telemetry.latestCall')}** · ${formatInlineCode(localizedModelLabel, 44)}${rawSlugSuffix} · ${statusBadge}`;
        const thinkSuffix = latest.thinkingTokens > 0
            ? ` *(${tBi('think', '思考')} ${formatTokenCount(latest.thinkingTokens)})*`
            : '';
        const inOutCell = `${formatNumber(latest.inputTokens)} / ${formatNumber(latest.outputTokens)}${thinkSuffix}`;
        const cacheCell = latest.cacheHitRate !== null
            ? `**${(latest.cacheHitRate * 100).toFixed(2)}%**`
            : '—';
        const costCell = latest.costUsd !== null
            ? `**${this.formatDisplayCost(latest.costUsd, 'call')}**`
            : t('telemetry.unpriced');
        const ttftStr = latest.ttftSeconds !== null ? formatLatency(latest.ttftSeconds) : '—';
        const totalStr = latest.totalSeconds !== null ? formatLatency(latest.totalSeconds) : '—';
        const isEndToEnd = this.speedMetricMode === 'e2e';
        const speed = isEndToEnd ? latest.endToEndTokPerSec : latest.speedTokPerSec;
        const speedStr = speed !== null
            ? `**${formatSpeedForRegister(speed, lang, copyRegister)}**${isEndToEnd ? ' E2E' : ''}`
            : '—';
        const timingSpeedCell = `${ttftStr} / ${totalStr} · ${speedStr}`;

        const compactStatus = latest.status !== 'ok' ? ` · ${statusBadge}` : '';
        const compactLine = `$(history) **${t('telemetry.latestCall')}** · ${formatInlineCode(localizedModelLabel, 44)}${rawSlugSuffix}${compactStatus} · ${cacheCell} · ${costCell} · ${timingSpeedCell}`;

        if (!full) {
            return {
                id: 'latest-call',
                priority: 3,
                lines: [compactLine],
            };
        }

        return {
            id: 'latest-call',
            priority: full ? 1 : 3,
            lines: [
                header,
                `| ${tBi('In / Out', '输入 / 输出')} | ${tBi('Cache', '缓存命中')} | ${t('telemetry.cost')} | ${tBi('TTFT / Total · Speed', '首字 / 总耗时 · 速度')} |`,
                '| :--- | ---: | ---: | ---: |',
                `| ${inOutCell} | ${cacheCell} | ${costCell} | ${timingSpeedCell} |`,
            ],
            compactLines: [compactLine],
        };
    }

    private buildSessionKpiSection(
        usage: ContextUsage | null,
        projection: SurfaceObservationProjection | null,
        extras: ComputedHoverExtras | null,
        mode: EffectiveMode,
        full: boolean,
        lang: Language = this.resolveActiveLanguage(),
        copyRegister: CopyRegister = this.resolveActiveCopyRegister(),
    ): HoverSection | null {
        const fmtSpd = (val: number) => formatSpeedForRegister(val, lang, copyRegister);
        const telemetry = suppressSessionTelemetry(projection) ? null : this.cachedTelemetry;
        const primary = telemetry?.primary;
        const hasTel = !!(primary && hasTelemetryReading(primary));
        const sessionCost = this.effectiveSessionCost(projection);
        const sessionUnpriced = !suppressSessionTelemetry(projection) && !!(this.cachedCostSnapshot.sessionHasUnpriced || extras?.sessionHasUnpriced);
        const todayCostRaw = this.cachedCostSnapshot.todayCostUsd;
        const todayCost = todayCostRaw !== undefined && todayCostRaw !== null && Number.isFinite(todayCostRaw) && todayCostRaw > 0
            ? todayCostRaw
            : null;
        const todayUnpriced = !!this.cachedCostSnapshot.todayHasUnpriced;

        if (!hasTel && sessionCost === null && todayCost === null) { return null; }

        const aggSpeed = primary ? selectAggregateSpeedMetric(primary, this.speedMetricMode) : null;
        const speed = aggSpeed ? (aggSpeed.latestTokPerSec ?? aggSpeed.weightedTokPerSec) : null;
        const ttft = primary ? (primary.avgTtftSeconds ?? primary.latestTtftSeconds) : null;
        const cacheRate = primary ? primary.tokenCacheHitRate : null;

        // Compact 1–2 line summary (used directly in compact mode AND as compactLines fallback)
        const compactParts: string[] = [];
        if (speed !== null) {
            compactParts.push(`**${fmtSpd(speed)}**${this.speedMetricMode === 'e2e' ? ' E2E' : ''}`);
        }
        if (ttft !== null) { compactParts.push(`${tBi('TTFT', '首字')} ${formatLatency(ttft)}`); }
        if (cacheRate !== null) { compactParts.push(`${tBi('Cache', '缓存')} ${formatCachePercent(cacheRate)}`); }
        const compactCostParts: string[] = [];
        if (sessionCost !== null) {
            compactCostParts.push(`${t('telemetry.sessionCost')} **${this.formatDisplayCost(sessionCost)}**`);
        } else if (sessionUnpriced && hasTel) {
            compactCostParts.push(`${t('telemetry.sessionCost')} ${t('telemetry.unpriced')}`);
        }
        if (todayCost !== null) {
            compactCostParts.push(`${t('telemetry.todayCost')} **${this.formatDisplayCost(todayCost)}**`);
        }
        const compactLines: string[] = [];
        if (compactParts.length > 0 && compactCostParts.length > 0) {
            compactLines.push(`$(pulse) **${tBi('Speed & Prompt Cache', '速度与提示词缓存')}** · ${compactParts.join(' · ')} · ${compactCostParts.join(' · ')}`);
        } else if (compactParts.length > 0) {
            compactLines.push(`$(pulse) **${tBi('Speed & Prompt Cache', '速度与提示词缓存')}** · ${compactParts.join(' · ')}`);
        } else if (compactCostParts.length > 0) {
            compactLines.push(`$(credit-card) **${t('telemetry.cost')}** · ${compactCostParts.join(' · ')}`);
        }
        if (mode === 'compact') {
            return compactLines.length > 0 ? { id: 'session-kpi', priority: 1, lines: compactLines } : null;
        }

        const scopeMeta: string[] = [];
        if (primary && primary.totalCalls > 0) {
            scopeMeta.push(`${primary.totalCalls} ${tBi(primary.totalCalls === 1 ? 'call' : 'calls', '次调用')}`);
            const warmth = formatCacheWarmthShort(primary.latestCacheState);
            if (warmth) { scopeMeta.push(warmth); }
        }
        const metaSuffix = scopeMeta.length > 0 ? ` *(${scopeMeta.join(' · ')})*` : '';
        const title = `$(graph) **${tBi('Speed & Prompt Cache', '速度与提示词缓存')}**${metaSuffix}`;

        const rows: string[] = [];

        // Row 1: Cost (Session / Today / Savings or Unpriced)
        if (sessionCost !== null || todayCost !== null || sessionUnpriced) {
            const sessionCell = sessionCost !== null
                ? `**${this.formatDisplayCost(sessionCost)}**${sessionUnpriced ? ` *(${tBi('partial', '部分')})*` : ''}`
                : (sessionUnpriced ? t('telemetry.unpriced') : '—');
            const todayCell = todayCost !== null
                ? `**${this.formatDisplayCost(todayCost)}**${todayUnpriced ? ` *(${tBi('partial', '部分')})*` : ''}`
                : '—';
            let costNote = '—';
            if (primary?.estCacheSavingsUsd !== null && primary?.estCacheSavingsUsd !== undefined && primary.estCacheSavingsUsd >= 0.0001) {
                const savedSigned = this.formatDisplaySavings(primary.estCacheSavingsUsd);
                if (savedSigned !== '—') {
                    const savedPositive = savedSigned.replace(/^>?-/, '');
                    costNote = tBi(`est. ${savedSigned}`, `缓存省 ${savedPositive}`);
                }
            } else if (sessionCost !== null && sessionUnpriced) {
                costNote = t('telemetry.unpriced');
            }
            rows.push(`| ${t('telemetry.cost')} | ${sessionCell} | ${todayCell} | ${costNote} |`);
        }

        // Row 2: Prompt Cache
        if (primary && cacheRate !== null) {
            const ratioCell = `${primary.cachedCallCount}/${primary.totalCalls} ${tBi(primary.totalCalls === 1 ? 'call' : 'calls', '次')}`;
            const detailParts: string[] = [
                `${formatTokenCount(primary.totalCacheReadTokens)}/${formatTokenCount(primary.totalPromptTokens)} tokens`,
            ];
            if (extras?.blendedInputUsdPerMillion !== null && extras?.blendedInputUsdPerMillion !== undefined) {
                detailParts.push(`${t('telemetry.blendedInput')} ${this.formatDisplayPerMillion(extras.blendedInputUsdPerMillion)}`);
            }
            if (full && primary.totalCacheCreationTokens > 0) {
                detailParts.push(`${tBi('write', '写入')} ${formatTokenCount(primary.totalCacheCreationTokens)}`);
            }
            if (this.cachedPromptCacheTtl && this.cachedPromptCacheTtl.ttlEstimateState !== 'unknown') {
                const ttlBadge = this.cachedPromptCacheTtl.ttlEstimateState === 'warm'
                    ? tBi('5m TTL warm', '5m TTL 热')
                    : this.cachedPromptCacheTtl.ttlEstimateState === 'cooling'
                        ? tBi('5m TTL cooling', '5m TTL 冷却中')
                        : tBi('5m TTL cold', '5m TTL 已过期');
                detailParts.push(ttlBadge);
            }
            rows.push(`| ${t('telemetry.promptCache')} | **${formatCachePercent(cacheRate)}** | ${ratioCell} | ${detailParts.join(' · ')} |`);
        }

        // Row 3: Speed / TTFT
        if (primary && (speed !== null || ttft !== null)) {
            const speedParts: string[] = [];
            const modeLatest = aggSpeed?.latestTokPerSec ?? null;
            const modeWeighted = aggSpeed?.weightedTokPerSec ?? null;
            const measuredCount = aggSpeed?.coverage.measuredCount ?? primary.speedSampleCount;
            const totalCount = aggSpeed?.coverage.totalCount ?? primary.totalCalls;
            if (modeLatest !== null && modeWeighted !== null && measuredCount > 1) {
                speedParts.push(`**${fmtSpd(modeLatest)}**`);
                speedParts.push(`${tBi('avg', '均')} ${fmtSpd(modeWeighted)}`);
            } else if (speed !== null) {
                speedParts.push(`**${fmtSpd(speed)}**`);
            }
            if (this.speedMetricMode === 'decode' && primary.hasThinking && primary.weightedVisibleTokPerSec !== null) {
                speedParts.push(`${tBi('resp', '可见')} ${fmtSpd(primary.weightedVisibleTokPerSec)}`);
            }
            const speedCell = speedParts.length > 0 ? speedParts.join(' · ') : '—';
            const ttftCell = ttft !== null ? `TTFT **${formatLatency(ttft)}**` : '—';

            const timingNotes: string[] = [];
            if (this.speedMetricMode === 'e2e' && totalCount > 0) {
                timingNotes.push(`${tBi('model-call E2E', '模型调用 E2E')} ${measuredCount}/${totalCount}`);
            }
            if (
                primary.cachedTtftCount >= 1
                && primary.uncachedTtftCount >= 1
                && primary.cachedAvgTtftSeconds !== null
                && primary.uncachedAvgTtftSeconds !== null
            ) {
                const delta = formatSignedPercentDelta(primary.ttftCacheDeltaPct);
                timingNotes.push(`${formatLatency(primary.cachedAvgTtftSeconds)} ${tBi('cached', '命中')} vs ${formatLatency(primary.uncachedAvgTtftSeconds)} ${tBi('uncached', '未命中')}${delta ? ` ${delta}` : ''}`);
            }
            if (full && this.speedMetricMode === 'decode' && primary.medianGenTokPerSec !== null && primary.speedSampleCount >= 2) {
                timingNotes.push(`p50 ${fmtSpd(primary.medianGenTokPerSec)}`);
            }
            if (full && primary.medianTtftSeconds !== null && primary.ttftSampleCount >= 2) {
                timingNotes.push(`p50 ${formatLatency(primary.medianTtftSeconds)}`);
            }
            const speedRowLabel = this.speedMetricMode === 'e2e'
                ? tBi('Speed (E2E) / TTFT', '端到端速度 / 首字')
                : tBi('Speed / TTFT', '速度 / 首字');
            rows.push(`| ${speedRowLabel} | ${speedCell} | ${ttftCell} | ${timingNotes.length > 0 ? timingNotes.join(' · ') : '—'} |`);
        }

        if (rows.length === 0) { return null; }

        // Optional Orchestrator Planner vs Executor Split (as a GFM table row so zero extra blank lines are emitted)
        if (extras && extras.primaryCalls.length > 0) {
            const split = computeOrchestratorSplit(
                extras.primaryCalls,
                {
                    orchestratorConfig: usage?.orchestratorConfig,
                    orchestratorHistory: usage?.orchestratorHistory,
                },
                this.cachedCustomPricing,
            );
            if (split) {
                const planCost = split.plannerCostUsd !== null
                    ? ` **${this.formatDisplayCost(split.plannerCostUsd)}**`
                    : '';
                const execCost = split.executorCostUsd !== null
                    ? ` **${this.formatDisplayCost(split.executorCostUsd)}**`
                    : '';
                const coldCell = split.coldCacheSwitchCount > 0
                    ? `${split.coldCacheSwitchCount}× ${tBi('cold switch', '切换冷启动')}`
                    : '—';
                const planSummary = `${t('orchestrator.planner')} ${formatHoverText(split.plannerLabel, 32)} ${split.plannerCalls}×${planCost}`;
                const execSummary = `${t('orchestrator.worker')} ${formatHoverText(split.executorLabel, 32)} ${split.executorCalls}×${execCost}`;
                rows.push(`| $(git-branch) **${tBi('Split', '编排拆分')}** | ${planSummary} | ${execSummary} | ${coldCell} |`);
                if (compactLines.length > 0) {
                    compactLines[0] = `${compactLines[0]} · $(git-branch) **${tBi('Split', '编排拆分')}** ${planSummary} ｜ ${execSummary}`;
                }
            }
        }

        const lines: string[] = [
            `| ${title} | ${t('telemetry.sessionCost')} | ${tBi('Today / Ratio', '今日 / 占比')} | ${tBi('Detail', '详情')} |`,
            '|:---|---:|---:|:---|',
            ...rows,
        ];

        return {
            id: 'session-kpi',
            priority: 1,
            lines,
            compactLines: compactLines.length > 0 ? compactLines : undefined,
        };
    }

    private buildQuotaSection(
        groups: readonly ModelQuotaGroup[],
        usage: ContextUsage | null,
        mode: EffectiveMode,
        full: boolean,
        nowMs: number,
        lang: Language = this.resolveActiveLanguage(),
        quotaSvg?: StatusBarHoverSvgBundle['quota'],
    ): HoverSection {
        const maxPools = getMaxQuotaRows(full ? 'full' : 'auto', mode);
        const shown = groups.slice(0, maxPools);
        const isUsedDir = this.quotaDirectionMode === 'used';
        const winBadge = this.quotaWindowMode === '7d'
            ? ` · ${tBi('7d', '7天')}`
            : this.quotaWindowMode === 'tightest'
                ? ` · ${t('quota.windowTightest')}`
                : '';
        const title = isUsedDir
            ? `$(shield) **${tBi('Quota used', '已用配额')}**${winBadge}`
            : `$(shield) **${tBi('Quota remaining', '剩余配额')}**${winBadge}`;

        if (groups.length === 0) {
            this.clearStabilizedResetKeys('5h:');
            this.clearStabilizedResetKeys('fb:');
            this.clearStabilizedResetKeys('wk:');
            return {
                id: 'quota',
                priority: 0,
                lines: [`${title} · ${tBi('Waiting for quota data', '等待配额数据')}`],
                compactLines: [`${title} · ${tBi('Waiting for quota data', '等待配额数据')}`],
            };
        }

        const orch = usage?.orchestratorConfig;
        const plannerPool = orch?.planModel ? getQuotaPoolKey(resolveModelId(orch.planModel) || orch.planModel) : undefined;
        const executorPool = orch?.executionModel ? getQuotaPoolKey(resolveModelId(orch.executionModel) || orch.executionModel) : undefined;
        const activePool = usage?.model ? getQuotaPoolKey(resolveModelId(usage.model) || usage.model) : undefined;

        const roleSuffix = (group: ModelQuotaGroup): string => {
            if (!group.pool) { return ''; }
            if (plannerPool && executorPool && plannerPool !== executorPool) {
                if (group.pool === plannerPool) { return ` *(${t('orchestrator.planner')})*`; }
                if (group.pool === executorPool) { return ` *(${t('orchestrator.worker')})*`; }
                return '';
            }
            if (activePool && group.pool === activePool) {
                return ` *(${tBi('Active', '当前')})*`;
            }
            return '';
        };

        const rows = shown.map(group => {
            const windows = statusBarWindows(group, nowMs);
            const active = projectQuotaDisplay({
                windowMode: this.quotaWindowMode, directionMode: this.quotaDirectionMode,
                window5h: windows.short, window7d: windows.week,
            }).effectiveWindow;
            const capEntry = this.findQuotaCapEntryForGroup(group, group.pool || group.key);
            const activeProj = active === '7d' ? capEntry?.weekly : active === '5h' ? capEntry?.fiveHour : null;
            const source = capEntry?.provenanceText?.trim()
                || (activeProj ? formatQuotaCapProvenanceLabel(activeProj.provenance, activeProj.confidence, lang) : '');
            return { group, capEntry, activeProj, source, ...windows };
        });
        // Compare the original labels, never the shortened Markdown. A missing or
        // different source must stay distinguishable from every other pool.
        const sharedSource = rows.length > 1 && rows[0].source && rows.every(row => row.source === rows[0].source)
            ? ` · ${formatInlineCode(rows[0].source, 44)}` : '';
        const hasWeekly = shown.some(g => g.weeklyQuota !== undefined);
        const dual = rows[0]?.week.remainingFraction != null;
        const quotaSvgAlt = dual ? '5h/7d' : '5h';
        const tick = isUsedDir ? tBi('Elapsed time', '短线为已过时间', '/') : tBi('Time left', '短线为剩余时间', '/');
        const key = quotaSvgAlt + (quotaSvg?.hasTimeMark ? ' · ' + (lang === 'zh' ? '' : 'Mark = ') + tick : '');
        const quotaSvgInline = quotaSvg ? `![${quotaSvgAlt}](${quotaSvg.dataUri}) ` : '';
        const listTitle = title + sharedSource;
        const compactListLines: string[] = [quotaSvgInline ? `${listTitle} ${quotaSvgInline}*${key}*` : listTitle];
        const nonSvgCompactListLines: string[] = [listTitle];
        const singleLineItems: string[] = [];
        const tableRows: string[] = [];
        const nonSvgTableRows: string[] = [];
        const activeQuotaKeys = new Set<string>();

        const formatProjectedWindowValue = (
            proj: QuotaCapProjection | null | undefined,
            explicitText: string | undefined,
            liveRemFraction: number | null,
            compactValue: boolean,
        ): string => {
            if (liveRemFraction === null && proj?.provenance !== 'custom_model_isolated') { return ''; }
            if (typeof explicitText === 'string' && explicitText.trim()) {
                return formatHoverText(explicitText.trim(), compactValue ? 28 : 48);
            }
            if (!proj) {
                return '';
            }
            if (!proj.isEstimated) {
                if (proj.provenance === 'custom_model_isolated') {
                    return formatHoverText(formatQuotaCapValueText(proj, { lang, compact: compactValue }), 36);
                }
                return '';
            }
            const capUsd = proj.impliedCapUsd;
            const frac = liveRemFraction !== null ? liveRemFraction : proj.remainingFraction;
            const formattedCap = capUsd !== null
                ? this.formatApproxCurrencyValue(capUsd, 'standard')
                : proj.formattedCap;
            let formattedPrimary = proj.formattedPrimary;
            if (capUsd !== null && Number.isFinite(capUsd) && capUsd > 0 && frac !== null && Number.isFinite(frac)) {
                const clampedFrac = Math.max(0, Math.min(1, frac));
                const dirUsd = isUsedDir ? (1 - clampedFrac) * capUsd : clampedFrac * capUsd;
                formattedPrimary = this.formatApproxCurrencyValue(dirUsd, 'standard');
            }
            const rendered = formatQuotaCapValueText({
                isEstimated: proj.isEstimated,
                provenance: proj.provenance,
                directionMode: isUsedDir ? 'used' : 'remaining',
                formattedPrimary,
                formattedCap,
            }, { lang, compact: compactValue });
            return formatHoverText(rendered, compactValue ? 28 : 54);
        };

        for (const [groupIdx, { group, capEntry, activeProj, source, short, week, legacy }] of rows.entries()) {
            const label = formatHoverText(group.label, mode === 'compact' ? 20 : 24);
            const role = roleSuffix(group);
            const isHighlighted = role.length > 0;
            const rawBaseBadge = capEntry?.baselineBadgeText?.trim()
                || (activeProj && activeProj.comparison.status !== 'insufficient_history'
                    ? formatQuotaCapBaselineBadge(activeProj.comparison, lang)
                    : '');
            const rawMixNote = capEntry?.mixNoteText?.trim()
                || (activeProj ? formatQuotaCapMixShiftNote(activeProj.comparison, lang) : '');
            const provSuffix = source && !sharedSource ? ` · ${formatInlineCode(source, 44)}` : '';
            const baseSuffix = rawBaseBadge ? ` · ${formatInlineCode(rawBaseBadge, 56)}` : '';
            const fiveHourFraction = short.remainingFraction;
            const weeklyValid = week.remainingFraction;
            // Keep a valid independent source visible if the server reports malformed
            // windows, but never put that reading or its reset under a window label.
            const malformed = [group.fiveHourQuota, group.weeklyQuota].some(w =>
                w?.remainingFraction != null && validQuotaFraction(w.remainingFraction) === null);
            const picker = malformed && fiveHourFraction === null && weeklyValid === null && group.minimum !== null
                ? ` · ${tBi('Model list (window unknown)', '模型列表（时段未知）')} **${quotaLabel(group.minimum, isUsedDir)}**` : '';
            const poolCell = `${isHighlighted ? `**${label}**` : label}${role}${provSuffix}${baseSuffix}${picker}`;
            const fiveHourDisplayNum = fiveHourFraction === null ? null
                : isUsedDir ? 100 - fiveHourFraction * 100 : fiveHourFraction * 100;
            let fiveHourPct = quotaLabel(fiveHourFraction, isUsedDir);
            if (legacy && group.quotaDiffers && group.maximum !== null && fiveHourFraction !== null) {
                const other = quotaLabel(group.maximum, isUsedDir);
                if (other !== fiveHourPct) {
                    const [low, high] = isUsedDir ? [other, fiveHourPct] : [fiveHourPct, other];
                    fiveHourPct = low.slice(0, -1) + '–' + high;
                }
            }
            const unicodeGauge = fiveHourDisplayNum !== null
                ? `\`${buildUnicodeGauge(fiveHourDisplayNum, 6)}\` `
                : '';
            const firstSvg = groupIdx === 0 && quotaSvgInline;
            const primaryRowGauge = firstSvg || unicodeGauge;
            const direction = isUsedDir ? tBi('Used', '已用') : tBi('Remaining', '剩余');
            const legend = firstSvg ? ` · *${full && hasWeekly ? direction + ' · ' : ''}${key}*` : '';

            const fiveHourResetTs = short.resetTimeMs;
            let reset5h = legacy ? quotaResetLabel(group, nowMs, false) : '—';
            if (fiveHourResetTs !== null && fiveHourResetTs <= nowMs) {
                reset5h = tBi('Ready', '就绪');
            } else if (fiveHourResetTs !== null && fiveHourFraction !== null) {
                const key5h = `${legacy ? 'fb' : '5h'}:${group.key}`;
                activeQuotaKeys.add(key5h);
                reset5h = this.formatStabilizedQuotaCountdown(key5h, fiveHourResetTs, nowMs);
            }
            const weeklyDisplay = quotaLabel(weeklyValid, isUsedDir);
            const tableCompactVal = lang === 'both' && !full;
            const val5hTable = formatProjectedWindowValue(capEntry?.fiveHour, capEntry?.fiveHourValueText, fiveHourFraction, tableCompactVal);
            const val7dTable = formatProjectedWindowValue(capEntry?.weekly, capEntry?.weeklyValueText, weeklyValid, tableCompactVal);
            const val5hCompact = formatProjectedWindowValue(capEntry?.fiveHour, capEntry?.fiveHourValueText, fiveHourFraction, true);
            const val7dCompact = formatProjectedWindowValue(capEntry?.weekly, capEntry?.weeklyValueText, weeklyValid, true);
            const shortLabel = formatHoverText(group.label, 14);
            const short5hVal = val5hCompact ? ` (${val5hCompact})` : '';
            const shortWeekly = hasWeekly && weeklyValid !== null
                ? ` (${t('quota.weekly')} ${weeklyDisplay}${val7dCompact ? ` ${val7dCompact}` : ''})`
                : '';
            const shortReset = shown.length <= 2 && reset5h ? ` · ${reset5h}` : '';
            singleLineItems.push(`${isHighlighted ? `**${shortLabel}**` : shortLabel} **${fiveHourPct}**${short5hVal}${shortWeekly}${shortReset}`);

            const mixCellSuffix = rawMixNote && full
                ? ` · *${formatHoverText(rawMixNote, 42)}*`
                : '';

            if (hasWeekly) {
                const weeklyPct = weeklyValid !== null
                    ? `**${weeklyDisplay}**`
                    : '—';
                const weeklyResetTs = week.resetTimeMs;
                let weeklyReset = '';
                if (weeklyValid !== null && weeklyResetTs !== null && weeklyResetTs > nowMs) {
                    const keyWk = `wk:${group.key}`;
                    activeQuotaKeys.add(keyWk);
                    weeklyReset = this.formatStabilizedQuotaCountdown(keyWk, weeklyResetTs, nowMs);
                }
                const resetCell = (weeklyReset
                    ? `${t('quota.fiveHour')}: ${reset5h} · ${t('quota.weekly')}: ${weeklyReset}`
                    : reset5h) + mixCellSuffix;
                const cell5h = `${primaryRowGauge}**${fiveHourPct}**${val5hTable ? ` *(${val5hTable})*` : ''}`;
                const nonSvgCell5h = `${unicodeGauge}**${fiveHourPct}**${val5hTable ? ` *(${val5hTable})*` : ''}`;
                const cell7d = `${weeklyPct}${val7dTable ? ` *(${val7dTable})*` : ''}`;
                tableRows.push(`| ${poolCell} | ${cell5h}${legend} | ${cell7d} | ${resetCell} |`);
                nonSvgTableRows.push(`| ${poolCell} | ${nonSvgCell5h} | ${cell7d} | ${resetCell} |`);
                const listRow = `$(layers) ${poolCell} · ${t('quota.fiveHour')} **${fiveHourPct}**${val5hCompact ? ` (${val5hCompact})` : ''}${weeklyValid !== null ? ` · ${t('quota.weekly')} ${weeklyPct}${val7dCompact ? ` (${val7dCompact})` : ''}` : ''} · ${reset5h}`;
                compactListLines.push(listRow);
                nonSvgCompactListLines.push(listRow);
            } else {
                const cell5h = `${primaryRowGauge}**${fiveHourPct}**${val5hTable ? ` *(${val5hTable})*` : ''}`;
                const nonSvgCell5h = `${unicodeGauge}**${fiveHourPct}**${val5hTable ? ` *(${val5hTable})*` : ''}`;
                tableRows.push(`| ${poolCell} | ${cell5h}${legend} | ${reset5h}${mixCellSuffix} |`);
                nonSvgTableRows.push(`| ${poolCell} | ${nonSvgCell5h} | ${reset5h}${mixCellSuffix} |`);
                const listRow = `$(layers) ${poolCell} · **${fiveHourPct}**${val5hCompact ? ` (${val5hCompact})` : ''} · ${reset5h}`;
                compactListLines.push(listRow);
                nonSvgCompactListLines.push(listRow);
            }
        }

        this.pruneStabilizedResetKeys('5h:', activeQuotaKeys);
        this.pruneStabilizedResetKeys('fb:', activeQuotaKeys);
        this.pruneStabilizedResetKeys('wk:', activeQuotaKeys);

        const extraNote = groups.length > shown.length
            ? tBi(`+${groups.length - shown.length} more in Models`, `模型页另有 ${groups.length - shown.length} 个配额池`)
            : '';
        if (extraNote) {
            compactListLines.push(extraNote);
            nonSvgCompactListLines.push(extraNote);
        }
        const singleLineCompact = [
            `${title} · ${singleLineItems.join(' ｜ ')}${extraNote ? ` · ${extraNote}` : ''}`,
        ];

        if (mode === 'compact') {
            return {
                id: 'quota',
                priority: 0,
                lines: compactListLines,
                nonSvgLines: nonSvgCompactListLines,
                compactLines: singleLineCompact,
            };
        }

        const firstColHeader = (full ? tBi('Pool', '配额池') : title) + sharedSource;
        const headerRow = hasWeekly
            ? `| ${firstColHeader} | ${t('quota.fiveHour')} | ${t('quota.weekly')} | ${tBi('Reset', '重置')} |`
            : `| ${firstColHeader} | ${isUsedDir ? tBi('Used', '已用') : tBi('Remaining', '剩余')} | ${tBi('Reset', '重置')} |`;
        const alignRow = hasWeekly ? '|:---|:---|---:|:---|' : '|:---|:---|:---|';

        const lines = [headerRow, alignRow, ...tableRows];
        const nonSvgLines = [headerRow, alignRow, ...nonSvgTableRows];
        if (extraNote) {
            lines.push(extraNote);
            nonSvgLines.push(extraNote);
        }

        return {
            id: 'quota',
            priority: 0,
            lines,
            nonSvgLines,
            compactLines: singleLineCompact,
        };
    }

    private buildAlertsSection(
        usage: ContextUsage | null,
        retry: RetryWasteSummary | null | undefined,
        mode: EffectiveMode,
        full: boolean,
        nowMs: number,
    ): HoverSection | null {
        const lines: string[] = [];

        // 0. Compact Stale / At-Risk Runway Hint (strictly within existing priority-3 alerts budget)
        if (this.cachedStaleState?.isStale) {
            lines.push(`$(history) **${t('quota.cachedStale')}**`);
        }
        let emittedRunwayAlert = false;
        for (const [poolKey, runway] of Object.entries(this.cachedQuotaRunways)) {
            if (runway.status === 'at_risk' && runway.estExhaustMs !== null && Number.isFinite(runway.estExhaustMs)) {
                const mins = Math.max(1, Math.ceil(runway.estExhaustMs / 60_000));
                const hrs = Math.floor(mins / 60);
                const remM = mins % 60;
                const dur = hrs > 0 ? (remM > 0 ? `${hrs}h ${remM}m` : `${hrs}h`) : `${mins}m`;
                const poolLabel = poolKey === 'gemini' ? 'Gemini' : poolKey === 'premium' ? 'Claude / GPT' : poolKey;
                lines.push(`$(flame) **${t('quota.runway')}** · ${escapeMarkdown(poolLabel)} ${t('quota.exhaustsIn')} ~${dur}`);
                emittedRunwayAlert = true;
                break;
            }
        }
        if (!emittedRunwayAlert) {
            for (const [poolKey, wk] of Object.entries(this.cachedWeeklyQuotaRunways)) {
                if (wk.status === 'at_risk' && wk.estExhaustMs !== null && Number.isFinite(wk.estExhaustMs)) {
                    const hrs = Math.max(1, Math.ceil(wk.estExhaustMs / 3_600_000));
                    const days = Math.floor(hrs / 24);
                    const remH = hrs % 24;
                    const dur = days > 0 ? (remH > 0 ? `${days}d ${remH}h` : `${days}d`) : `${hrs}h`;
                    const poolLabel = poolKey === 'gemini' ? 'Gemini' : poolKey === 'premium' ? 'Claude / GPT' : poolKey;
                    lines.push(`$(flame) **${t('quota.runway')} (${t('quota.weekly')})** · ${escapeMarkdown(poolLabel)} ${t('quota.exhaustsIn')} ~${dur}`);
                    break;
                }
            }
        }

        // 1. Scheduled Rate-Cutover Countdown (within 14 days for active / orchestrator models)
        const candidateModels = new Set<string>();
        if (usage?.model) { candidateModels.add(usage.model); }
        if (usage?.orchestratorConfig?.planModel) { candidateModels.add(usage.orchestratorConfig.planModel); }
        if (usage?.orchestratorConfig?.executionModel) { candidateModels.add(usage.orchestratorConfig.executionModel); }
        const seenCutoverKeys = new Set<string>();
        for (const candidate of candidateModels) {
            const change = getUpcomingRateChangeForModel(candidate, this.cachedCustomPricing, nowMs, 14);
            if (change && !seenCutoverKeys.has(change.modelKey)) {
                seenCutoverKeys.add(change.modelKey);
                lines.push(`$(clock) **${t('telemetry.rateChange')}** · ${escapeMarkdown(change.familyLabel)} ${tBi(
                    `intro rate ends ${change.effectiveDate} (${change.daysRemaining}d → ${change.multiplier}×)`,
                    `优惠价将于 ${change.effectiveDate} 结束（${change.daysRemaining} 天后 ${change.multiplier}×）`,
                )}`);
            }
        }

        // 2. Model Sunset / Notice Tag (e.g. GPT-OSS 120B)
        const seenNoticeIds = new Set<string>();
        for (const candidate of candidateModels) {
            const activeId = resolveModelId(candidate) || candidate;
            if (seenNoticeIds.has(activeId)) { continue; }
            const cfg = this.cachedConfigs.find(c => (resolveModelId(c.model) || c.model) === activeId);
            if (cfg && cfg.tagTitle && /^notice$/i.test(cfg.tagTitle.trim())) {
                seenNoticeIds.add(activeId);
                const desc = cfg.tagDescription
                    ? formatHoverText(cfg.tagDescription, 48)
                    : tBi('Scheduled for deprecation', '即将下线');
                lines.push(`$(info) **${t('quota.notice')}** · ${formatHoverText(cfg.label, 28)} — ${desc}`);
            }
        }

        // 3. Retry / Error Waste Alert (only when retries occurred)
        if (retry && retry.retryCount > 0) {
            const wasteCostStr = retry.estWasteCostUsd !== null
                ? ` (${this.formatDisplayCost(retry.estWasteCostUsd)})`
                : '';
            const codeStr = retry.topErrorCode ? ` · ${formatInlineCode(retry.topErrorCode, 16)}` : '';
            lines.push(`$(warning) **${t('telemetry.retryWaste')}** · ${retry.retryCount}× · ${formatTokenCount(retry.retryTokens)} tokens${wasteCostStr}${codeStr}`);
        }

        const hasActionableAlert = lines.length > 0;
        // 4. AI Credits balance & billing cycle countdown
        if (this.cachedCreditsTotal !== null) {
            const expiry = mode === 'compact' ? '' : ` · ${formatCreditExpiry(this.getDaysUntilRefresh(nowMs))}`;
            lines.push(`$(sparkle) **${tBi('AI credits', 'AI 积分')}** · **${formatNumber(this.cachedCreditsTotal)}**${expiry}`);
        } else if (this.cachedBillingDay > 0 && (mode !== 'compact' || full)) {
            lines.push(`$(sparkle) **${tBi('AI credits', 'AI 积分')}** · ${tBi('Not reported', '未上报')} · ${formatCreditExpiry(this.getDaysUntilRefresh(nowMs))}`);
        }

        if (lines.length === 0) { return null; }
        return {
            id: 'alerts',
            priority: hasActionableAlert ? 1 : 4,
            lines,
            compactLines: [lines.slice(0, 2).join(' ｜ ')],
        };
    }

    private buildFooterSection(lang: Language = this.resolveActiveLanguage()): HoverSection {
        const isZh = lang === 'zh';
        const navItems: ReadonlyArray<readonly [CanonicalTabId, string]> = isZh
            ? [
                ['overview', '1.概览'],
                ['requests', '2.请求'],
                ['sessions', '3.会话'],
                ['context', '4.上下文'],
                ['usage', '5.用量'],
                ['quotas', '6.配额'],
                ['settings', '7.设置'],
            ]
            : [
                ['overview', '1.Overview'],
                ['requests', '2.Requests'],
                ['sessions', '3.Sessions'],
                ['context', '4.Context'],
                ['usage', '5.Usage'],
                ['quotas', '6.Quotas'],
                ['settings', '7.Settings'],
            ];
        const link = (destination: HoverDestination, label: string) => {
            const query = encodeURIComponent(JSON.stringify([destination]));
            return `[${label}](command:${MONITOR_COMMAND}?${query})`;
        };
        const refreshLink = `[${isZh ? '刷新' : 'Refresh'}](command:${REFRESH_COMMAND})`;
        const links = [
            ...navItems.map(([dest, label]) => link(dest, label)),
            refreshLink,
        ];
        return {
            id: 'footer',
            priority: 0,
            pinBottom: true,
            lines: [links.join(' · ')],
        };
    }

    private formatResetCountdown(resetTime: string | undefined, nowMs: number, key: string): string {
        const reset = validResetTimestamp(resetTime);
        if (reset === null || reset <= nowMs) {
            this.stabilizedResetMinutes.delete(key);
            return '';
        }
        const alignedNow = Math.floor(nowMs / 60_000) * 60_000;
        const stabilizedReset = this.stabilizeResetMinute(key, reset);
        const effectiveReset = stabilizedReset > alignedNow ? stabilizedReset : alignedNow + 60_000;
        return `$(clock) ${formatResetCountdownFromMs(effectiveReset - alignedNow)}`;
    }

    dispose(): void {
        if (this.resetCountdownTimer) {
            clearTimeout(this.resetCountdownTimer);
        }
        this.themeChangeDisposable?.dispose();
        this.themeChangeDisposable = undefined;
        this.stabilizedResetMinutes.clear();
        this.statusBarItem.dispose();
    }
}

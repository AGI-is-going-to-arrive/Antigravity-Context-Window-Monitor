/**
 * Pure TypeScript Implied Quota Cap Estimator & 3-Way State Merge Engine (v1.18.4 — A1 & A2).
 *
 * Strictly 100% passive local client-side arithmetic (`Σ ΔcostUsd_paired / Σ ΔquotaFrac_paired`)
 * with ZERO `vscode`, Node I/O, network, or external npm dependencies so Antigravity App Sidecar,
 * Antigravity IDE VSIX, CDP overlays, Native HUD, StatusBar tooltips, and export pipelines share
 * one deterministic, clean-room MIT engine.
 *
 * Core Guarantees:
 * 1. Dual-Track Estimation (A1):
 *    - Live current-cycle estimate once `pairedBurnFraction >= 0.01` (`0.01..0.05` -> `'preliminary'`,
 *      `>= 0.05` -> `'calibrated'`).
 *    - Automatic fallback when current cycle has `< 0.01` burn or `remainingFraction === 1.0`
 *      (untouched / freshly reset) to rolling median of uncontaminated calibrated historical cycles
 *      (`'historical_median'`), then user `'pinned_baseline'`, then `'calibrating'`.
 * 2. Six Statistical & Multi-Host Corner-Case Guards:
 *    - Guard #1: Monotonic `min(remainingFraction)` within `(account, pool, window, resetEpoch)`
 *      neutralizing cross-host App LS vs idle IDE Hub LS float cache oscillation.
 *    - Guard #2: `100%` Initial Plateau Buffer (folds pre-drop spend when anchored from fresh reset;
 *      starts paired accumulation at first `< 1.0` anchor when attaching mid-cycle without proof).
 *    - Guard #3: `0%` AI-Credit Overage Hard Freeze (freezes accumulation immediately at `<= 0`).
 *    - Guard #4: Offline Gap (`> 2h`) & Other-Device Unattributed Drop (`>= 0.02` with `0` local calls
 *      and `$0` spend) exclusion preventing false quota shrinkage.
 *    - Guard #5: BYOK (`isCustomModel`) isolation & unpriced-call contamination tracking (`'partial_unpriced'`).
 *    - Guard #6: Reset transition settlement into bounded history (`30` `5h` + `16` `7d` cycles per `{account,pool}`).
 * 3. Shrinkage / Expansion Detection + Manual Pin Baseline + Mix Attribution (A2):
 *    - Distinguishes true sustained shifts (`'shrunk'` / `'expanded'`) from workload shifts
 *      (`'mix_shift_likely'` with `'cache_shift' | 'model_shift'`) when prompt cache reuse (`|ΔcacheHitPct| >= 0.20`)
 *      or `dominantModel` changes alongside `|deltaPct| >= 0.15`.
 * 4. Lossless Idempotent 3-Way State Merge (`mergeQuotaCapState3Way(base, ours, theirs)`).
 */

import {
    classifyCurrencyAmount,
    type CurrencyCode,
    type CurrencyDisplayMode,
    type CurrencyInput,
    type CurrencySymbolStyle,
    formatCurrencyAmount,
    formatDualCurrencyAmount,
    normalizeZero,
    resolveCurrencyConfig,
} from './currency';

// ─── Public Constants ────────────────────────────────────────────────────────

export const QUOTA_CAP_SCHEMA_VERSION = 1;

/** Minimum paired quota burn fraction (`1%`) required to emit a live-cycle preliminary cap. */
export const PRELIMINARY_BURN_THRESHOLD = 0.01;

/** Minimum paired quota burn fraction (`5%`) required for high-confidence `'calibrated'` status & history median. */
export const CALIBRATED_BURN_THRESHOLD = 0.05;

/** Observation gap (`2 hours`) beyond which pre-gap buffers are cleared and fraction watermark re-anchors. */
export const OFFLINE_GAP_MS = 2 * 60 * 60 * 1000;

/** Grace window (`10 minutes`) allowing local call spend to pair with slightly delayed LS quota cache updates. */
export const LS_CACHE_LAG_GRACE_MS = 10 * 60 * 1000;

/** Short tail-settle window (`2 minutes`) after a paired local turn for tiny (`< 2%`) trailing LS fraction updates. */
export const LOCAL_TAIL_SETTLE_MS = 2 * 60 * 1000;

/** Unattributed quota drop (`2%`) with zero local calls/spend treated as other-device usage (Guard #4). */
export const OTHER_DEVICE_DROP_THRESHOLD = 0.02;

/** Upward jump in `remainingFraction` (`5%`) indicating a quota window reset when `resetEpoch` did not advance. */
export const RESET_RECOVERY_JUMP_THRESHOLD = 0.05;

/** Server `resetTime` jitter tolerance (`60s`) within the same reset cycle before treating as a new cycle. */
export const RESET_EPOCH_JITTER_TOLERANCE_MS = 60_000;

/** Share of unpriced calls (`>= 5%`) that marks a cycle `'partial_unpriced'` so it never skews rolling medians. */
export const UNPRICED_CONTAMINATION_SHARE_THRESHOLD = 0.05;

/** Bounded settled-cycle retention per `{ account, pool }` for `5h` windows. */
export const MAX_5H_CYCLE_HISTORY = 30;

/** Bounded settled-cycle retention per `{ account, pool }` for `7d` weekly windows. */
export const MAX_7D_CYCLE_HISTORY = 16;

/** Maximum recent uncontaminated calibrated cycles included in rolling median calculation. */
export const ROLLING_MEDIAN_WINDOW_SIZE = 10;

/** Minimum high-confidence historical cycles required to evaluate rolling-median shrinkage/expansion. */
export const MIN_BASELINE_HISTORY_CYCLES = 2;

/** Relative cap divergence (`±15%`) required before flagging shrinkage, expansion, or mix-shift attribution. */
export const BASELINE_CHANGE_THRESHOLD_PCT = 0.15;

/** Prompt cache hit-rate shift (`±20` percentage points on `0..1` scale) attributing cap variance to cache mix. */
export const CACHE_SHIFT_THRESHOLD = 0.20;

/** Maximum deduplicated call IDs retained on an in-progress active cycle. */
const MAX_ACTIVE_SEEN_CALL_IDS = 500;

/** Maximum compact ledger entries retained on an in-progress active cycle for 3-way merge idempotency. */
const MAX_ACTIVE_LEDGER_ENTRIES = 500;

export const QUOTA_CAP_DISCLAIMER_EN =
    'Reference API-equivalent estimate only: derived from local public/custom token rates divided by observed quota fraction burn; Google internal model/cache weights, dynamic capacity adjustments, or uncaptured multi-device usage may differ — not an official dollar limit or actual bill.';

export const QUOTA_CAP_DISCLAIMER_ZH =
    '仅为 API 等效配额参考估值：按本地公开/自定义 Token 单价除以实测配额消耗比例推算；Google 内部模型与缓存折算权重、动态容量调整或其他设备未捕获用量均可能存在差异，并非官方美元上限或实际账单。';

// ─── Core Types & Contracts ──────────────────────────────────────────────────

export type QuotaCapWindow = '5h' | '7d';
export type QuotaCapWindowInput = QuotaCapWindow | 'weekly';
export type QuotaCapPool = 'gemini' | 'premium' | string;
export type QuotaCapDirectionMode = 'remaining' | 'used';

export type QuotaCapConfidence = 'calibrating' | 'preliminary' | 'calibrated';

export type QuotaCapProvenance =
    | 'live_cycle'
    | 'historical_median'
    | 'pinned_baseline'
    | 'calibrating'
    | 'custom_model_isolated';

export type QuotaCapContamination = 'partial_unpriced' | null;

export type QuotaCapBaselineStatus =
    | 'shrunk'
    | 'expanded'
    | 'stable'
    | 'mix_shift_likely'
    | 'insufficient_history';

export type QuotaCapMixNoteReason = 'cache_shift' | 'model_shift';

export interface QuotaCapSeriesKey {
    account: string;
    pool: QuotaCapPool;
    window: QuotaCapWindowInput;
}

export interface NormalizedQuotaCapSeriesKey {
    account: string;
    pool: string;
    window: QuotaCapWindow;
    seriesKey: string;
}

export interface QuotaCapSettledCycle {
    resetEpoch: number;
    settledAtMs: number;
    pairedCostUsd: number;
    pairedBurnFraction: number;
    impliedCapUsd: number;
    confidence: 'preliminary' | 'calibrated';
    /** Prompt cache hit ratio in `[0, 1]` (or `null` when token breakdown was unavailable). */
    cacheHitPct: number | null;
    /** Output token share (`outputTokens / totalTokens`) in `[0, 1]` (or `null` when unavailable). */
    outputSharePct: number | null;
    dominantModel: string | null;
    contaminated: QuotaCapContamination;
}

export interface PinnedQuotaCapBaseline {
    impliedCapUsd: number;
    pinnedAtMs: number;
    resetEpoch?: number | null;
    cacheHitPct?: number | null;
    outputSharePct?: number | null;
    dominantModel?: string | null;
    label?: string;
}

export interface QuotaCapLedgerEntry {
    id: string;
    timestampMs: number;
    costUsd: number;
    pricedCalls: number;
    unpricedCalls: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    modelCosts?: Record<string, number>;
    dominantModel?: string | null;
    cacheHitPctHint?: number | null;
    outputSharePctHint?: number | null;
    phase: 'paired' | 'pending' | 'plateau';
}

export interface QuotaCapActiveCycle {
    resetEpoch: number | null;
    startedAtMs: number;
    lastObservedAtMs: number;
    lastLocalActivityAtMs: number | null;
    lastPairedAtMs: number | null;
    anchorFraction: number;
    monotonicFraction: number;
    anchoredFromFreshReset: boolean;
    postPlateauAnchored: boolean;
    frozenAtZero: boolean;
    pairedCostUsd: number;
    pairedBurnFraction: number;
    unattributedBurnFraction: number;
    offlineGapCount: number;
    overageIgnoredCostUsd: number;
    pricedCallCount: number;
    unpricedCallCount: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    modelCosts: Record<string, number>;
    dominantModelHint: string | null;
    explicitCacheHitPct: number | null;
    explicitOutputSharePct: number | null;
    contaminated: QuotaCapContamination;
    seenCallIds: string[];
    ledgerEntries: Record<string, QuotaCapLedgerEntry>;
    nextSeq: number;
}

export interface QuotaCapPersistedState {
    version: number;
    /** Active in-progress cycle keyed by `<account>|<pool>|<5h|7d>`. */
    activeCycles: Record<string, QuotaCapActiveCycle>;
    /** Bounded settled-cycle history keyed by `<account>|<pool>|<5h|7d>`. */
    settledCycles: Record<string, QuotaCapSettledCycle[]>;
    /** Optional user-pinned baseline keyed by `<account>|<pool>|<5h|7d>`. */
    pinnedBaselines: Record<string, PinnedQuotaCapBaseline>;
    /** Tombstone timestamps (`unpinnedAtMs`) for 3-way merge deletion fidelity across concurrent hosts. */
    unpinnedTombstones?: Record<string, number>;
}

export interface QuotaCapCallInput {
    callId?: string;
    timestampMs?: number;
    model?: string;
    label?: string;
    costUsd?: number | null;
    isPriced?: boolean;
    isCustomModel?: boolean;
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    cacheCreationTokens?: number;
}

export interface QuotaCapObservationInput {
    account?: string | null;
    pool: QuotaCapPool;
    window: QuotaCapWindowInput;
    remainingFraction: number | null | undefined;
    resetTime?: string | null;
    resetEpoch?: number | null;
    observedAtMs?: number;
    /** Explicit proof that this cycle started from a fresh 100% reset. */
    isFreshReset?: boolean;
    /** Optional per-call telemetry items (deduplicated by `callId`). */
    calls?: readonly QuotaCapCallInput[];
    /** Optional pre-aggregated spend delta for this interval. */
    costUsdDelta?: number;
    localCallCount?: number;
    unpricedCallCount?: number;
    inputTokensDelta?: number;
    outputTokensDelta?: number;
    cacheReadTokensDelta?: number;
    cacheCreationTokensDelta?: number;
    modelCostsDelta?: Readonly<Record<string, number>>;
    dominantModelHint?: string | null;
    cacheHitPct?: number | null;
    outputSharePct?: number | null;
    /** True when the active session model on this interval is a BYOK / custom model. */
    isCustomModel?: boolean;
    /** Optional deterministic ID for interval-level 3-way merge deduplication. */
    observationId?: string;
}

export interface QuotaCapBaselineComparison {
    deltaUsd: number | null;
    deltaPct: number | null;
    baselineCapUsd: number | null;
    subjectCapUsd: number | null;
    baselineSource: 'pinned' | 'rolling_median' | null;
    status: QuotaCapBaselineStatus;
    mixNoteReason?: QuotaCapMixNoteReason;
    subjectCacheHitPct: number | null;
    baselineCacheHitPct: number | null;
    subjectDominantModel: string | null;
    baselineDominantModel: string | null;
    eligibleHistoryCount: number;
}

export interface QuotaCapProjectionOptions {
    /** Override current remaining fraction (`0..1`); defaults to active cycle's `monotonicFraction`. */
    remainingFraction?: number | null;
    quotaDirectionMode?: QuotaCapDirectionMode;
    currency?: CurrencyInput;
    currencyMode?: CurrencyDisplayMode;
    symbolStyle?: CurrencySymbolStyle;
    privacyMasked?: boolean;
    isCustomModelActive?: boolean;
    baselineChangeThresholdPct?: number;
    cacheShiftThreshold?: number;
}

export interface QuotaCapProjection {
    account: string;
    displayAccount: string;
    pool: string;
    window: QuotaCapWindow;
    seriesKey: string;
    provenance: QuotaCapProvenance;
    confidence: QuotaCapConfidence;
    /** True when estimate is available (`impliedCapUsd !== null` and not BYOK-isolated). */
    isEstimated: boolean;
    /** True when live cycle has `0.01 <= burn < 0.05` (`'preliminary'`). */
    isPreliminary: boolean;
    remainingFraction: number | null;
    usedFraction: number | null;
    directionMode: QuotaCapDirectionMode;
    impliedCapUsd: number | null;
    impliedRemainingUsd: number | null;
    impliedUsedUsd: number | null;
    primaryDirectionUsd: number | null;
    pairedCostUsd: number;
    pairedBurnFraction: number;
    unattributedBurnFraction: number;
    contaminated: QuotaCapContamination;
    frozenAtZero: boolean;
    currency: CurrencyCode;
    fxRatePerUsd: number;
    isCustomFxRate: boolean;
    /** Approximate formatted strings in target currency (e.g. `~$45.00`, `<$0.01`, or `'—'`). */
    formattedCap: string;
    formattedRemaining: string;
    formattedUsed: string;
    formattedPrimary: string;
    /** Dual-currency tooltip strings (`CA$62.10 ($45.00)` when non-USD). */
    formattedCapDual: string;
    formattedPrimaryDual: string;
    rollingMedianCapUsd: number | null;
    eligibleHistoryCount: number;
    totalHistoryCount: number;
    pinnedBaseline: PinnedQuotaCapBaseline | null;
    comparison: QuotaCapBaselineComparison;
    disclaimerEn: string;
    disclaimerZh: string;
}

// ─── Normalization, BYOK & Privacy Helpers ───────────────────────────────────

const CUSTOM_MODEL_ID_PATTERNS: readonly RegExp[] = [
    /^custom(?:[-_/:.]|$)/i,
    /(?:^|[-_/:.])byok(?:[-_/:.]|$)/i,
    /^(?:ollama|lmstudio|vllm|localai|openai-compatible|custom-openai)(?:[-_/:.]|$)/i,
];

const BUILTIN_MODEL_ID_PATTERNS: readonly RegExp[] = [
    /^MODEL_PLACEHOLDER_M\d+$/i,
    /^MODEL_(?:CLAUDE|GEMINI|GPT|GOOGLE|ANTHROPIC|OPENAI|CODEX)_/i,
    /^(?:gemini|claude|gpt-oss|orchestrator)(?:[-_.]|$)/i,
];

const CUSTOM_LABEL_PATTERNS: readonly RegExp[] = [
    /^custom\b/i,
    /\bbyok\b/i,
    /(?:\(|\[)\s*(?:custom|byok|local)\s*(?:\)|\])/i,
    /\b(?:ollama|lm\s*studio|vllm|local\s+model|self[- ]hosted)\b/i,
];

const ORCHESTRATOR_LABEL_PATTERN = /\b(?:orchestrator|编排器|协调器)\b/i;

const STRICT_ISO_RESET_RE =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Pure BYOK / custom model detector (mirrors `src/quota-runway.ts:isCustomModel` without
 * pulling runtime dependencies so `src/core/quota-cap-estimator.ts` stays standalone).
 */
export function isCustomModelForQuotaCap(modelId?: string | null, label?: string | null): boolean {
    const cleanId = (modelId || '').trim();
    const cleanLabel = (label || '').trim();

    if (cleanId) {
        if (CUSTOM_MODEL_ID_PATTERNS.some(re => re.test(cleanId))) {
            return true;
        }
        if (BUILTIN_MODEL_ID_PATTERNS.some(re => re.test(cleanId))) {
            return /\bbyok\b/i.test(cleanLabel);
        }
    }

    if (cleanLabel) {
        if (ORCHESTRATOR_LABEL_PATTERN.test(cleanLabel) && !/\bbyok\b/i.test(cleanLabel)) {
            return false;
        }
        if (CUSTOM_LABEL_PATTERNS.some(re => re.test(cleanLabel))) {
            return true;
        }
    }

    return false;
}

export function normalizeQuotaCapWindow(window: QuotaCapWindowInput | string): QuotaCapWindow {
    const raw = String(window || '').trim().toLowerCase();
    if (raw === '7d' || raw === 'weekly') {
        return '7d';
    }
    return '5h';
}

export function normalizeQuotaCapAccount(account?: string | null): string {
    const clean = typeof account === 'string' ? account.trim().toLowerCase() : '';
    return clean || 'default';
}

export function normalizeQuotaCapPool(pool: QuotaCapPool): string {
    const clean = typeof pool === 'string' ? pool.trim().toLowerCase() : '';
    if (!clean) { return 'gemini'; }
    if (clean === 'claude' || clean === 'gpt' || clean === '3p' || clean === 'claude / gpt') {
        return 'premium';
    }
    return clean;
}

export function resolveQuotaCapSeriesKey(key: QuotaCapSeriesKey): NormalizedQuotaCapSeriesKey {
    const account = normalizeQuotaCapAccount(key.account);
    const pool = normalizeQuotaCapPool(key.pool);
    const window = normalizeQuotaCapWindow(key.window);
    return {
        account,
        pool,
        window,
        seriesKey: `${account}|${pool}|${window}`,
    };
}

export function parseQuotaCapSeriesKey(seriesKey: string): NormalizedQuotaCapSeriesKey | null {
    if (typeof seriesKey !== 'string') { return null; }
    const parts = seriesKey.split('|');
    if (parts.length < 3) { return null; }
    const windowPart = parts[parts.length - 1];
    const poolPart = parts[parts.length - 2];
    const accountPart = parts.slice(0, parts.length - 2).join('|');
    if (windowPart !== '5h' && windowPart !== '7d' && windowPart !== 'weekly') {
        return null;
    }
    return resolveQuotaCapSeriesKey({
        account: accountPart,
        pool: poolPart,
        window: windowPart,
    });
}

export function maskQuotaCapAccountLabel(account: string, privacyMasked = true): string {
    const trimmed = (account || '').trim();
    if (!trimmed || trimmed === 'default') {
        return 'Account';
    }
    if (trimmed === 'unverified_cli') {
        return 'CLI (Unverified)';
    }
    if (!privacyMasked) {
        return trimmed;
    }
    const atIdx = trimmed.indexOf('@');
    if (atIdx > 0) {
        const local = trimmed.slice(0, atIdx);
        const domain = trimmed.slice(atIdx + 1);
        const dotIdx = domain.lastIndexOf('.');
        const maskedDomain = dotIdx > 0 ? `***${domain.slice(dotIdx)}` : '***';
        return `${local[0]}***@${maskedDomain}`;
    }
    if (trimmed.length <= 4) {
        return '***';
    }
    return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}

export function parsePositiveResetEpochMs(
    resetTime?: string | null,
    resetEpoch?: number | null,
): number | null {
    if (typeof resetEpoch === 'number' && Number.isFinite(resetEpoch) && resetEpoch > 0) {
        return Math.round(resetEpoch);
    }
    if (typeof resetTime !== 'string') {
        return null;
    }
    const trimmed = resetTime.trim();
    if (!trimmed || !STRICT_ISO_RESET_RE.test(trimmed)) {
        return null;
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return null;
    }
    return Math.round(parsed);
}

function clamp01(value: number): number {
    if (!Number.isFinite(value)) { return 0; }
    if (value <= 0) { return 0; }
    if (value >= 1) { return 1; }
    return value;
}

function normalizeRatio01(value: number | null | undefined): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        return null;
    }
    if (value <= 1) {
        return normalizeZero(value);
    }
    if (value <= 100) {
        return normalizeZero(value / 100);
    }
    return null;
}

function computeMedian(values: readonly number[]): number | null {
    const valid = values.filter(v => typeof v === 'number' && Number.isFinite(v));
    if (valid.length === 0) {
        return null;
    }
    const sorted = [...valid].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) {
        return normalizeZero(sorted[mid]);
    }
    return normalizeZero((sorted[mid - 1] + sorted[mid]) / 2);
}

function computeDominantMajorityModel(models: ReadonlyArray<string | null | undefined>): string | null {
    const counts = new Map<string, number>();
    let nonNullTotal = 0;
    for (const raw of models) {
        const clean = typeof raw === 'string' ? raw.trim() : '';
        if (!clean) { continue; }
        nonNullTotal++;
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
    if (nonNullTotal === 0) {
        return null;
    }
    let bestModel: string | null = null;
    let bestCount = 0;
    for (const [model, count] of counts) {
        if (count > bestCount) {
            bestModel = model;
            bestCount = count;
        }
    }
    return bestModel && bestCount / nonNullTotal >= 0.5 ? bestModel : null;
}

function formatApproximateCurrency(
    usdAmount: number | null,
    currency?: CurrencyInput,
    options: { mode?: CurrencyDisplayMode; symbolStyle?: CurrencySymbolStyle; dual?: boolean } = {},
): string {
    if (usdAmount === null || !Number.isFinite(usdAmount)) {
        return '—';
    }
    const fmtOpts = {
        mode: options.mode ?? 'standard',
        symbolStyle: options.symbolStyle ?? 'standard',
    };
    const classified = classifyCurrencyAmount(usdAmount, currency, fmtOpts);
    if (classified.kind === 'unknown') {
        return '—';
    }
    const base = options.dual
        ? formatDualCurrencyAmount(usdAmount, currency, fmtOpts)
        : formatCurrencyAmount(usdAmount, currency, fmtOpts);
    if (base === '—' || base.startsWith('<') || base.startsWith('>') || base.startsWith('~')) {
        return base;
    }
    return `~${base}`;
}

// ─── Cycle Metric Derivation ─────────────────────────────────────────────────

function computeContamination(pricedCalls: number, unpricedCalls: number): QuotaCapContamination {
    if (unpricedCalls <= 0) {
        return null;
    }
    const total = pricedCalls + unpricedCalls;
    if (total <= 0) {
        return 'partial_unpriced';
    }
    return unpricedCalls / total >= UNPRICED_CONTAMINATION_SHARE_THRESHOLD
        ? 'partial_unpriced'
        : null;
}

function resolveDominantModelFromMap(
    modelCosts: Readonly<Record<string, number>>,
    fallbackHint?: string | null,
): string | null {
    let bestModel: string | null = null;
    let bestScore = -1;
    for (const [model, score] of Object.entries(modelCosts)) {
        if (!model || typeof score !== 'number' || !Number.isFinite(score) || score < 0) {
            continue;
        }
        if (score > bestScore) {
            bestScore = score;
            bestModel = model;
        }
    }
    if (bestModel) {
        return bestModel;
    }
    const cleanHint = typeof fallbackHint === 'string' ? fallbackHint.trim() : '';
    return cleanHint || null;
}

function computeCycleMixMetrics(cycle: Pick<
    QuotaCapActiveCycle,
    | 'inputTokens'
    | 'outputTokens'
    | 'cacheReadTokens'
    | 'cacheCreationTokens'
    | 'modelCosts'
    | 'dominantModelHint'
    | 'explicitCacheHitPct'
    | 'explicitOutputSharePct'
>): {
    cacheHitPct: number | null;
    outputSharePct: number | null;
    dominantModel: string | null;
} {
    const promptTotal = cycle.inputTokens + cycle.cacheReadTokens + cycle.cacheCreationTokens;
    const totalTokens = promptTotal + cycle.outputTokens;

    const cacheHitPct = promptTotal > 0
        ? normalizeZero(clamp01(cycle.cacheReadTokens / promptTotal))
        : cycle.explicitCacheHitPct;

    const outputSharePct = totalTokens > 0
        ? normalizeZero(clamp01(cycle.outputTokens / totalTokens))
        : cycle.explicitOutputSharePct;

    const dominantModel = resolveDominantModelFromMap(cycle.modelCosts, cycle.dominantModelHint);
    return { cacheHitPct, outputSharePct, dominantModel };
}

function recomputeActiveAggregatesFromLedger(active: QuotaCapActiveCycle): void {
    let pairedCostUsd = 0;
    let pricedCallCount = 0;
    let unpricedCallCount = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheCreationTokens = 0;
    const modelCosts: Record<string, number> = {};
    let latestCacheHint: number | null = active.explicitCacheHitPct;
    let latestOutputHint: number | null = active.explicitOutputSharePct;
    let latestModelHint: string | null = active.dominantModelHint;
    let latestHintTs = -1;

    for (const entry of Object.values(active.ledgerEntries)) {
        if (entry.phase !== 'paired') {
            continue;
        }
        pairedCostUsd += entry.costUsd;
        pricedCallCount += entry.pricedCalls;
        unpricedCallCount += entry.unpricedCalls;
        inputTokens += entry.inputTokens;
        outputTokens += entry.outputTokens;
        cacheReadTokens += entry.cacheReadTokens;
        cacheCreationTokens += entry.cacheCreationTokens;
        if (entry.modelCosts) {
            for (const [m, c] of Object.entries(entry.modelCosts)) {
                if (m && Number.isFinite(c) && c >= 0) {
                    modelCosts[m] = (modelCosts[m] ?? 0) + c;
                }
            }
        }
        if (entry.timestampMs >= latestHintTs) {
            if (entry.cacheHitPctHint != null) { latestCacheHint = entry.cacheHitPctHint; }
            if (entry.outputSharePctHint != null) { latestOutputHint = entry.outputSharePctHint; }
            if (entry.dominantModel) { latestModelHint = entry.dominantModel; }
            latestHintTs = entry.timestampMs;
        }
    }

    active.pairedCostUsd = normalizeZero(pairedCostUsd);
    active.pricedCallCount = pricedCallCount;
    active.unpricedCallCount = unpricedCallCount;
    active.inputTokens = inputTokens;
    active.outputTokens = outputTokens;
    active.cacheReadTokens = cacheReadTokens;
    active.cacheCreationTokens = cacheCreationTokens;
    active.modelCosts = modelCosts;
    active.explicitCacheHitPct = latestCacheHint;
    active.explicitOutputSharePct = latestOutputHint;
    active.dominantModelHint = latestModelHint;
    active.contaminated = computeContamination(pricedCallCount, unpricedCallCount);
}

function sumLedgerEntriesByPhase(
    active: QuotaCapActiveCycle,
    phase: 'pending' | 'plateau',
): {
    costUsd: number;
    pricedCalls: number;
    unpricedCalls: number;
    totalCalls: number;
    latestTs: number | null;
} {
    let costUsd = 0;
    let pricedCalls = 0;
    let unpricedCalls = 0;
    let latestTs: number | null = null;
    for (const entry of Object.values(active.ledgerEntries)) {
        if (entry.phase !== phase) { continue; }
        costUsd += entry.costUsd;
        pricedCalls += entry.pricedCalls;
        unpricedCalls += entry.unpricedCalls;
        if (latestTs === null || entry.timestampMs > latestTs) {
            latestTs = entry.timestampMs;
        }
    }
    return {
        costUsd: normalizeZero(costUsd),
        pricedCalls,
        unpricedCalls,
        totalCalls: pricedCalls + unpricedCalls,
        latestTs,
    };
}

function clearLedgerPhase(active: QuotaCapActiveCycle, phase: 'pending' | 'plateau'): void {
    for (const [id, entry] of Object.entries(active.ledgerEntries)) {
        if (entry.phase === phase) {
            delete active.ledgerEntries[id];
        }
    }
}

function promoteLedgerPhaseToPaired(active: QuotaCapActiveCycle, phase: 'pending' | 'plateau'): void {
    for (const entry of Object.values(active.ledgerEntries)) {
        if (entry.phase === phase) {
            entry.phase = 'paired';
        }
    }
}

function compactLedgerIfNeeded(active: QuotaCapActiveCycle): void {
    const keys = Object.keys(active.ledgerEntries);
    if (keys.length <= MAX_ACTIVE_LEDGER_ENTRIES) {
        return;
    }
    const pairedKeys = keys
        .filter(k => active.ledgerEntries[k]?.phase === 'paired' && k !== '__rollup__')
        .sort((a, b) => (active.ledgerEntries[a].timestampMs - active.ledgerEntries[b].timestampMs));
    const excess = keys.length - MAX_ACTIVE_LEDGER_ENTRIES + 1;
    const toFold = pairedKeys.slice(0, Math.max(0, excess));
    if (toFold.length === 0) {
        return;
    }
    const rollup: QuotaCapLedgerEntry = active.ledgerEntries.__rollup__ ?? {
        id: '__rollup__',
        timestampMs: 0,
        costUsd: 0,
        pricedCalls: 0,
        unpricedCalls: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        modelCosts: {},
        phase: 'paired',
    };
    rollup.modelCosts = rollup.modelCosts ?? {};
    for (const k of toFold) {
        const e = active.ledgerEntries[k];
        rollup.timestampMs = Math.max(rollup.timestampMs, e.timestampMs);
        rollup.costUsd = normalizeZero(rollup.costUsd + e.costUsd);
        rollup.pricedCalls += e.pricedCalls;
        rollup.unpricedCalls += e.unpricedCalls;
        rollup.inputTokens += e.inputTokens;
        rollup.outputTokens += e.outputTokens;
        rollup.cacheReadTokens += e.cacheReadTokens;
        rollup.cacheCreationTokens += e.cacheCreationTokens;
        if (e.modelCosts) {
            for (const [m, c] of Object.entries(e.modelCosts)) {
                rollup.modelCosts[m] = (rollup.modelCosts[m] ?? 0) + c;
            }
        }
        if (e.dominantModel) { rollup.dominantModel = e.dominantModel; }
        if (e.cacheHitPctHint != null) { rollup.cacheHitPctHint = e.cacheHitPctHint; }
        if (e.outputSharePctHint != null) { rollup.outputSharePctHint = e.outputSharePctHint; }
        delete active.ledgerEntries[k];
    }
    active.ledgerEntries.__rollup__ = rollup;
}

function appendSeenCallId(active: QuotaCapActiveCycle, callId: string): void {
    if (!callId || active.seenCallIds.includes(callId)) {
        return;
    }
    active.seenCallIds.push(callId);
    if (active.seenCallIds.length > MAX_ACTIVE_SEEN_CALL_IDS) {
        active.seenCallIds.splice(0, active.seenCallIds.length - MAX_ACTIVE_SEEN_CALL_IDS);
    }
}

function buildSettledCycleFromActive(
    active: QuotaCapActiveCycle,
    settledAtMs: number,
): QuotaCapSettledCycle | null {
    if (
        !Number.isFinite(active.pairedBurnFraction)
        || active.pairedBurnFraction < PRELIMINARY_BURN_THRESHOLD
        || !Number.isFinite(active.pairedCostUsd)
        || active.pairedCostUsd <= 0
    ) {
        return null;
    }
    const impliedCapUsd = normalizeZero(active.pairedCostUsd / active.pairedBurnFraction);
    if (!Number.isFinite(impliedCapUsd) || impliedCapUsd <= 0) {
        return null;
    }
    const mix = computeCycleMixMetrics(active);
    const confidence: 'preliminary' | 'calibrated' =
        active.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD ? 'calibrated' : 'preliminary';
    return {
        resetEpoch: active.resetEpoch ?? settledAtMs,
        settledAtMs,
        pairedCostUsd: normalizeZero(active.pairedCostUsd),
        pairedBurnFraction: normalizeZero(active.pairedBurnFraction),
        impliedCapUsd,
        confidence,
        cacheHitPct: mix.cacheHitPct,
        outputSharePct: mix.outputSharePct,
        dominantModel: mix.dominantModel,
        contaminated: active.contaminated,
    };
}

function getHistoryLimitForWindow(window: QuotaCapWindow): number {
    return window === '7d' ? MAX_7D_CYCLE_HISTORY : MAX_5H_CYCLE_HISTORY;
}

function mergeAndBoundSettledCycles(
    cycles: readonly QuotaCapSettledCycle[],
    window: QuotaCapWindow,
): QuotaCapSettledCycle[] {
    const byEpoch = new Map<number, QuotaCapSettledCycle>();
    for (const c of cycles) {
        if (
            !c
            || typeof c.resetEpoch !== 'number'
            || !Number.isFinite(c.resetEpoch)
            || typeof c.pairedBurnFraction !== 'number'
            || c.pairedBurnFraction < PRELIMINARY_BURN_THRESHOLD
            || typeof c.pairedCostUsd !== 'number'
            || c.pairedCostUsd <= 0
            || typeof c.impliedCapUsd !== 'number'
            || !Number.isFinite(c.impliedCapUsd)
            || c.impliedCapUsd <= 0
        ) {
            continue;
        }
        const prev = byEpoch.get(c.resetEpoch);
        if (!prev) {
            byEpoch.set(c.resetEpoch, cloneSettledCycle(c));
            continue;
        }
        const preferCandidate =
            c.pairedBurnFraction > prev.pairedBurnFraction
            || (c.pairedBurnFraction === prev.pairedBurnFraction && c.pairedCostUsd > prev.pairedCostUsd)
            || (c.pairedBurnFraction === prev.pairedBurnFraction
                && c.pairedCostUsd === prev.pairedCostUsd
                && c.settledAtMs > prev.settledAtMs);
        if (preferCandidate) {
            byEpoch.set(c.resetEpoch, cloneSettledCycle(c));
        }
    }
    const sorted = [...byEpoch.values()].sort(
        (a, b) => a.resetEpoch - b.resetEpoch || a.settledAtMs - b.settledAtMs,
    );
    const limit = getHistoryLimitForWindow(window);
    return sorted.length > limit ? sorted.slice(sorted.length - limit) : sorted;
}

// ─── Baseline & Mix-Shift Comparison (A2) ────────────────────────────────────

export interface BaselineSubjectCycle {
    impliedCapUsd: number;
    pairedBurnFraction: number;
    cacheHitPct: number | null;
    outputSharePct?: number | null;
    dominantModel: string | null;
    contaminated?: QuotaCapContamination;
    resetEpoch?: number | null;
}

/**
 * Pure baseline comparator evaluating shrinkage, expansion, stability, or workload-mix shift
 * against either a user-pinned baseline or rolling median of `>= 2` high-confidence historical cycles.
 */
export function evaluateQuotaCapBaselineComparison(args: {
    subject: BaselineSubjectCycle | null;
    history: readonly QuotaCapSettledCycle[];
    pinnedBaseline?: PinnedQuotaCapBaseline | null;
    changeThresholdPct?: number;
    cacheShiftThreshold?: number;
}): QuotaCapBaselineComparison {
    const changeThreshold = typeof args.changeThresholdPct === 'number' && args.changeThresholdPct > 0
        ? args.changeThresholdPct
        : BASELINE_CHANGE_THRESHOLD_PCT;
    const cacheThreshold = typeof args.cacheShiftThreshold === 'number' && args.cacheShiftThreshold > 0
        ? args.cacheShiftThreshold
        : CACHE_SHIFT_THRESHOLD;

    const eligibleHistory = args.history.filter(
        c => c.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD && !c.contaminated && c.impliedCapUsd > 0,
    );
    const pinned = args.pinnedBaseline && args.pinnedBaseline.impliedCapUsd > 0
        ? args.pinnedBaseline
        : null;

    // Resolve subject cycle: live calibrated uncontaminated cycle if provided, else latest eligible settled cycle
    let subject: BaselineSubjectCycle | null = null;
    let baselinePool: QuotaCapSettledCycle[] = eligibleHistory;

    if (
        args.subject
        && args.subject.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD
        && !args.subject.contaminated
        && args.subject.impliedCapUsd > 0
    ) {
        subject = args.subject;
        baselinePool = eligibleHistory.filter(
            c => args.subject?.resetEpoch == null || c.resetEpoch !== args.subject.resetEpoch,
        );
    } else if (eligibleHistory.length > 0) {
        const latest = eligibleHistory[eligibleHistory.length - 1];
        if (pinned) {
            if (pinned.resetEpoch == null || latest.resetEpoch !== pinned.resetEpoch) {
                subject = latest;
            }
        } else if (eligibleHistory.length >= MIN_BASELINE_HISTORY_CYCLES + 1) {
            subject = latest;
            baselinePool = eligibleHistory.slice(0, -1);
        }
    }

    if (pinned) {
        const baselineCapUsd = normalizeZero(pinned.impliedCapUsd);
        const baselineCache = normalizeRatio01(pinned.cacheHitPct ?? null);
        const baselineModel = typeof pinned.dominantModel === 'string' && pinned.dominantModel.trim()
            ? pinned.dominantModel.trim()
            : null;

        if (!subject) {
            return {
                deltaUsd: null,
                deltaPct: null,
                baselineCapUsd,
                subjectCapUsd: null,
                baselineSource: 'pinned',
                status: 'insufficient_history',
                subjectCacheHitPct: null,
                baselineCacheHitPct: baselineCache,
                subjectDominantModel: null,
                baselineDominantModel: baselineModel,
                eligibleHistoryCount: eligibleHistory.length,
            };
        }

        return buildComparisonResult({
            subject,
            baselineCapUsd,
            baselineSource: 'pinned',
            baselineCacheHitPct: baselineCache,
            baselineDominantModel: baselineModel,
            eligibleHistoryCount: eligibleHistory.length,
            changeThreshold,
            cacheThreshold,
        });
    }

    const recentPool = baselinePool.slice(-ROLLING_MEDIAN_WINDOW_SIZE);
    if (!subject || recentPool.length < MIN_BASELINE_HISTORY_CYCLES) {
        const preliminaryMedian = recentPool.length >= MIN_BASELINE_HISTORY_CYCLES
            ? computeMedian(recentPool.map(c => c.impliedCapUsd))
            : null;
        return {
            deltaUsd: null,
            deltaPct: null,
            baselineCapUsd: preliminaryMedian,
            subjectCapUsd: subject ? normalizeZero(subject.impliedCapUsd) : null,
            baselineSource: preliminaryMedian !== null ? 'rolling_median' : null,
            status: 'insufficient_history',
            subjectCacheHitPct: subject ? normalizeRatio01(subject.cacheHitPct) : null,
            baselineCacheHitPct: null,
            subjectDominantModel: subject?.dominantModel ?? null,
            baselineDominantModel: null,
            eligibleHistoryCount: eligibleHistory.length,
        };
    }

    const baselineCapUsd = computeMedian(recentPool.map(c => c.impliedCapUsd));
    if (baselineCapUsd === null || baselineCapUsd <= 0) {
        return {
            deltaUsd: null,
            deltaPct: null,
            baselineCapUsd: null,
            subjectCapUsd: normalizeZero(subject.impliedCapUsd),
            baselineSource: null,
            status: 'insufficient_history',
            subjectCacheHitPct: normalizeRatio01(subject.cacheHitPct),
            baselineCacheHitPct: null,
            subjectDominantModel: subject.dominantModel,
            baselineDominantModel: null,
            eligibleHistoryCount: eligibleHistory.length,
        };
    }

    const cacheVals = recentPool
        .map(c => normalizeRatio01(c.cacheHitPct))
        .filter((v): v is number => v !== null);
    const baselineCacheHitPct = computeMedian(cacheVals);
    const baselineDominantModel = computeDominantMajorityModel(recentPool.map(c => c.dominantModel));

    return buildComparisonResult({
        subject,
        baselineCapUsd,
        baselineSource: 'rolling_median',
        baselineCacheHitPct,
        baselineDominantModel,
        eligibleHistoryCount: eligibleHistory.length,
        changeThreshold,
        cacheThreshold,
    });
}

function buildComparisonResult(args: {
    subject: BaselineSubjectCycle;
    baselineCapUsd: number;
    baselineSource: 'pinned' | 'rolling_median';
    baselineCacheHitPct: number | null;
    baselineDominantModel: string | null;
    eligibleHistoryCount: number;
    changeThreshold: number;
    cacheThreshold: number;
}): QuotaCapBaselineComparison {
    const subjectCapUsd = normalizeZero(args.subject.impliedCapUsd);
    const baselineCapUsd = normalizeZero(args.baselineCapUsd);
    const deltaUsd = normalizeZero(subjectCapUsd - baselineCapUsd);
    const deltaPct = normalizeZero(deltaUsd / baselineCapUsd);
    const subjectCache = normalizeRatio01(args.subject.cacheHitPct);
    const subjectModel = typeof args.subject.dominantModel === 'string' && args.subject.dominantModel.trim()
        ? args.subject.dominantModel.trim()
        : null;

    if (Math.abs(deltaPct) < args.changeThreshold) {
        return {
            deltaUsd,
            deltaPct,
            baselineCapUsd,
            subjectCapUsd,
            baselineSource: args.baselineSource,
            status: 'stable',
            subjectCacheHitPct: subjectCache,
            baselineCacheHitPct: args.baselineCacheHitPct,
            subjectDominantModel: subjectModel,
            baselineDominantModel: args.baselineDominantModel,
            eligibleHistoryCount: args.eligibleHistoryCount,
        };
    }

    // Workload mix attribution check BEFORE declaring quota shrinkage / expansion
    if (
        subjectModel
        && args.baselineDominantModel
        && subjectModel.toLowerCase() !== args.baselineDominantModel.toLowerCase()
    ) {
        return {
            deltaUsd,
            deltaPct,
            baselineCapUsd,
            subjectCapUsd,
            baselineSource: args.baselineSource,
            status: 'mix_shift_likely',
            mixNoteReason: 'model_shift',
            subjectCacheHitPct: subjectCache,
            baselineCacheHitPct: args.baselineCacheHitPct,
            subjectDominantModel: subjectModel,
            baselineDominantModel: args.baselineDominantModel,
            eligibleHistoryCount: args.eligibleHistoryCount,
        };
    }

    if (
        subjectCache !== null
        && args.baselineCacheHitPct !== null
        && Math.abs(subjectCache - args.baselineCacheHitPct) >= args.cacheThreshold
    ) {
        return {
            deltaUsd,
            deltaPct,
            baselineCapUsd,
            subjectCapUsd,
            baselineSource: args.baselineSource,
            status: 'mix_shift_likely',
            mixNoteReason: 'cache_shift',
            subjectCacheHitPct: subjectCache,
            baselineCacheHitPct: args.baselineCacheHitPct,
            subjectDominantModel: subjectModel,
            baselineDominantModel: args.baselineDominantModel,
            eligibleHistoryCount: args.eligibleHistoryCount,
        };
    }

    return {
        deltaUsd,
        deltaPct,
        baselineCapUsd,
        subjectCapUsd,
        baselineSource: args.baselineSource,
        status: deltaPct < 0 ? 'shrunk' : 'expanded',
        subjectCacheHitPct: subjectCache,
        baselineCacheHitPct: args.baselineCacheHitPct,
        subjectDominantModel: subjectModel,
        baselineDominantModel: args.baselineDominantModel,
        eligibleHistoryCount: args.eligibleHistoryCount,
    };
}

// ─── Estimator Class ─────────────────────────────────────────────────────────

interface ExtractedIntervalActivity {
    entries: QuotaCapLedgerEntry[];
    totalCostUsd: number;
    pricedCalls: number;
    unpricedCalls: number;
    totalLocalCalls: number;
}

function createFreshActiveCycle(params: {
    resetEpoch: number | null;
    nowMs: number;
    anchorFraction: number;
    monotonicFraction: number;
    anchoredFromFreshReset: boolean;
    frozenAtZero?: boolean;
}): QuotaCapActiveCycle {
    return {
        resetEpoch: params.resetEpoch,
        startedAtMs: params.nowMs,
        lastObservedAtMs: params.nowMs,
        lastLocalActivityAtMs: null,
        lastPairedAtMs: null,
        anchorFraction: params.anchorFraction,
        monotonicFraction: params.monotonicFraction,
        anchoredFromFreshReset: params.anchoredFromFreshReset,
        postPlateauAnchored: false,
        frozenAtZero: Boolean(params.frozenAtZero),
        pairedCostUsd: 0,
        pairedBurnFraction: 0,
        unattributedBurnFraction: 0,
        offlineGapCount: 0,
        overageIgnoredCostUsd: 0,
        pricedCallCount: 0,
        unpricedCallCount: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        modelCosts: {},
        dominantModelHint: null,
        explicitCacheHitPct: null,
        explicitOutputSharePct: null,
        contaminated: null,
        seenCallIds: [],
        ledgerEntries: {},
        nextSeq: 1,
    };
}

export class QuotaCapEstimator {
    private activeCycles = new Map<string, QuotaCapActiveCycle>();
    private settledCycles = new Map<string, QuotaCapSettledCycle[]>();
    private pinnedBaselines = new Map<string, PinnedQuotaCapBaseline>();
    private unpinnedTombstones = new Map<string, number>();

    constructor(initialState?: QuotaCapPersistedState | Record<string, unknown> | null) {
        if (initialState) {
            this.restore(initialState);
        }
    }

    static deserialize(raw?: QuotaCapPersistedState | Record<string, unknown> | null): QuotaCapEstimator {
        return new QuotaCapEstimator(raw);
    }

    /**
     * Record a passive quota & local spend observation for `{ account, pool, window }`.
     * Enforces all 6 statistical & multi-host corner-case guards deterministically.
     */
    observe(input: QuotaCapObservationInput): QuotaCapActiveCycle | null {
        const resolvedKey = resolveQuotaCapSeriesKey({
            account: input.account ?? 'default',
            pool: input.pool,
            window: input.window,
        });
        const { seriesKey, window } = resolvedKey;
        const nowMs = typeof input.observedAtMs === 'number' && Number.isFinite(input.observedAtMs)
            ? Math.round(input.observedAtMs)
            : Date.now();

        if (
            typeof input.remainingFraction !== 'number'
            || !Number.isFinite(input.remainingFraction)
            || input.remainingFraction < 0
            || input.remainingFraction > 1
        ) {
            return this.activeCycles.get(seriesKey) ?? null;
        }

        const observedFraction = clamp01(input.remainingFraction);
        const resetEpoch = parsePositiveResetEpochMs(input.resetTime, input.resetEpoch);
        let active = this.activeCycles.get(seriesKey);

        // Guard #6: Detect quota window reset rollover before extracting new-cycle calls
        if (active) {
            const resetAdvanced =
                resetEpoch !== null
                && active.resetEpoch !== null
                && (resetEpoch - active.resetEpoch) > RESET_EPOCH_JITTER_TOLERANCE_MS;
            const fractionJumpedUp =
                (observedFraction - active.monotonicFraction) >= RESET_RECOVERY_JUMP_THRESHOLD;
            const returnedToUntouchedPreWindow =
                active.monotonicFraction < 1
                && observedFraction === 1
                && resetEpoch === null
                && active.resetEpoch !== null;

            if (resetAdvanced || fractionJumpedUp || returnedToUntouchedPreWindow) {
                this.settleActiveCycleInternal(seriesKey, window, active, nowMs);
                active = undefined;
                return this.initializeCycleOnObservation({
                    seriesKey,
                    observedFraction,
                    resetEpoch,
                    nowMs,
                    input,
                    knownFreshResetTransition: true,
                });
            }
        }

        if (!active) {
            return this.initializeCycleOnObservation({
                seriesKey,
                observedFraction,
                resetEpoch,
                nowMs,
                input,
                knownFreshResetTransition: false,
            });
        }

        // Update resetEpoch when an untouched 1.0 window starts ticking or experiences tiny (<60s) server jitter
        if (resetEpoch !== null) {
            if (active.resetEpoch === null) {
                active.resetEpoch = resetEpoch;
            } else if (Math.abs(resetEpoch - active.resetEpoch) <= RESET_EPOCH_JITTER_TOLERANCE_MS) {
                active.resetEpoch = Math.max(active.resetEpoch, resetEpoch);
            }
        }

        const gapMs = nowMs - active.lastObservedAtMs;
        active.lastObservedAtMs = Math.max(active.lastObservedAtMs, nowMs);

        // Guard #4a: Offline gap (> 2h) — re-anchor watermark and discard pre-gap pending buffers
        if (gapMs > OFFLINE_GAP_MS) {
            const nextMonotonic = Math.min(active.monotonicFraction, observedFraction);
            const gapDrop = Math.max(0, active.monotonicFraction - nextMonotonic);
            active.unattributedBurnFraction = normalizeZero(active.unattributedBurnFraction + gapDrop);
            active.monotonicFraction = nextMonotonic;
            active.offlineGapCount += 1;
            clearLedgerPhase(active, 'pending');
            clearLedgerPhase(active, 'plateau');
            if (nextMonotonic <= 0) {
                active.frozenAtZero = true;
            }
            // Record call IDs seen on the wakeup tick so they aren't re-processed later, without mis-pairing across >2h gap
            if (Array.isArray(input.calls)) {
                for (const c of input.calls) {
                    if (c.callId) { appendSeenCallId(active, c.callId); }
                }
            }
            return active;
        }

        const activity = this.extractActivityForActive(active, input, nowMs);
        if (activity.totalLocalCalls > 0 || activity.totalCostUsd > 0) {
            active.lastLocalActivityAtMs = nowMs;
        }

        // Guard #3: 0% AI-Credit Overage Hard Freeze — freeze immediately when remainingFraction <= 0
        if (active.frozenAtZero || observedFraction <= 0) {
            active.monotonicFraction = 0;
            active.frozenAtZero = true;
            clearLedgerPhase(active, 'pending');
            clearLedgerPhase(active, 'plateau');
            active.overageIgnoredCostUsd = normalizeZero(active.overageIgnoredCostUsd + activity.totalCostUsd);
            return active;
        }

        // Guard #1: Monotonic min(remainingFraction) within (account, pool, window, resetEpoch)
        const effectiveFraction = Math.min(active.monotonicFraction, observedFraction);
        const rawDrop = normalizeZero(Math.max(0, active.monotonicFraction - effectiveFraction));

        // Guard #2: 100% Initial Plateau handling
        if (active.monotonicFraction === 1 && !active.postPlateauAnchored) {
            if (effectiveFraction === 1) {
                if (active.anchoredFromFreshReset) {
                    this.insertLedgerEntries(active, activity.entries, 'plateau');
                }
                return active;
            }

            // Leaving 1.0 plateau (`effectiveFraction < 1`)
            if (active.anchoredFromFreshReset) {
                const plateau = sumLedgerEntriesByPhase(active, 'plateau');
                const combinedCost = normalizeZero(plateau.costUsd + activity.totalCostUsd);
                const combinedCalls = plateau.totalCalls + activity.totalLocalCalls;

                if (combinedCalls === 0 && combinedCost === 0) {
                    // Guard #4b: Unattributed drop from 1.0 with zero local activity
                    active.monotonicFraction = effectiveFraction;
                    if (rawDrop >= OTHER_DEVICE_DROP_THRESHOLD) {
                        active.unattributedBurnFraction = normalizeZero(active.unattributedBurnFraction + rawDrop);
                    }
                    return active;
                }

                promoteLedgerPhaseToPaired(active, 'plateau');
                this.insertLedgerEntries(active, activity.entries, 'paired');
                active.monotonicFraction = effectiveFraction;
                active.pairedBurnFraction = normalizeZero(active.pairedBurnFraction + rawDrop);
                active.lastPairedAtMs = nowMs;
                recomputeActiveAggregatesFromLedger(active);
                return active;
            }

            // Attached mid-cycle at 1.0 without fresh-reset proof -> anchor at first `< 1.0` reading
            clearLedgerPhase(active, 'plateau');
            clearLedgerPhase(active, 'pending');
            active.anchorFraction = effectiveFraction;
            active.monotonicFraction = effectiveFraction;
            active.postPlateauAnchored = true;
            return active;
        }

        // Steady-state active window (`0 < monotonicFraction < 1` or `postPlateauAnchored`)
        if (rawDrop === 0) {
            this.insertLedgerEntries(active, activity.entries, 'pending');
            return active;
        }

        // `rawDrop > 0`: expire stale pending buffer if older than LS_CACHE_LAG_GRACE_MS
        const pendingBefore = sumLedgerEntriesByPhase(active, 'pending');
        if (pendingBefore.latestTs !== null && (nowMs - pendingBefore.latestTs) > LS_CACHE_LAG_GRACE_MS) {
            clearLedgerPhase(active, 'pending');
        }
        const pending = sumLedgerEntriesByPhase(active, 'pending');
        const combinedCost = normalizeZero(pending.costUsd + activity.totalCostUsd);
        const combinedCalls = pending.totalCalls + activity.totalLocalCalls;

        if (combinedCalls === 0 && combinedCost === 0) {
            // Guard #4b: Other-device drop (`>= 0.02`) or idle drop without recent local turn
            const withinLocalTailSettle =
                rawDrop < OTHER_DEVICE_DROP_THRESHOLD
                && active.pairedBurnFraction > 0
                && active.lastLocalActivityAtMs !== null
                && (nowMs - active.lastLocalActivityAtMs) <= LOCAL_TAIL_SETTLE_MS;

            active.monotonicFraction = effectiveFraction;
            if (withinLocalTailSettle) {
                active.pairedBurnFraction = normalizeZero(active.pairedBurnFraction + rawDrop);
            } else {
                active.unattributedBurnFraction = normalizeZero(active.unattributedBurnFraction + rawDrop);
            }
            return active;
        }

        promoteLedgerPhaseToPaired(active, 'pending');
        this.insertLedgerEntries(active, activity.entries, 'paired');
        active.monotonicFraction = effectiveFraction;
        active.pairedBurnFraction = normalizeZero(active.pairedBurnFraction + rawDrop);
        active.lastPairedAtMs = nowMs;
        recomputeActiveAggregatesFromLedger(active);
        return active;
    }

    /**
     * Explicitly settle an active cycle into bounded history (e.g. on manual reset / test boundary).
     */
    settleCycle(key: QuotaCapSeriesKey, settledAtMs = Date.now()): QuotaCapSettledCycle | null {
        const { seriesKey, window } = resolveQuotaCapSeriesKey(key);
        const active = this.activeCycles.get(seriesKey);
        if (!active) {
            return null;
        }
        const settled = this.settleActiveCycleInternal(seriesKey, window, active, settledAtMs);
        this.activeCycles.delete(seriesKey);
        return settled;
    }

    /**
     * Pin an explicit baseline for `{ account, pool, window }` from either a settled cycle,
     * an explicit cap configuration, or the currently projected cap.
     */
    pinBaseline(
        key: QuotaCapSeriesKey,
        source?: Partial<PinnedQuotaCapBaseline> | QuotaCapSettledCycle | null,
        nowMs = Date.now(),
    ): PinnedQuotaCapBaseline | null {
        const { seriesKey } = resolveQuotaCapSeriesKey(key);
        let impliedCapUsd: number | null = null;
        let resetEpoch: number | null | undefined;
        let cacheHitPct: number | null | undefined;
        let outputSharePct: number | null | undefined;
        let dominantModel: string | null | undefined;
        let label: string | undefined;

        if (source && typeof source.impliedCapUsd === 'number' && Number.isFinite(source.impliedCapUsd) && source.impliedCapUsd > 0) {
            impliedCapUsd = normalizeZero(source.impliedCapUsd);
            resetEpoch = source.resetEpoch ?? null;
            cacheHitPct = normalizeRatio01(source.cacheHitPct ?? null);
            outputSharePct = normalizeRatio01(source.outputSharePct ?? null);
            dominantModel = typeof source.dominantModel === 'string' && source.dominantModel.trim()
                ? source.dominantModel.trim()
                : null;
            if ('label' in source && typeof source.label === 'string' && source.label.trim()) {
                label = source.label.trim();
            }
        } else {
            const current = this.project(key);
            if (current.impliedCapUsd !== null && current.impliedCapUsd > 0) {
                impliedCapUsd = current.impliedCapUsd;
                const active = this.activeCycles.get(seriesKey);
                if (active && current.provenance === 'live_cycle') {
                    const mix = computeCycleMixMetrics(active);
                    resetEpoch = active.resetEpoch;
                    cacheHitPct = mix.cacheHitPct;
                    outputSharePct = mix.outputSharePct;
                    dominantModel = mix.dominantModel;
                } else {
                    const history = this.getSettledHistory(key);
                    const eligible = history.filter(
                        c => c.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD && !c.contaminated,
                    );
                    const latest = eligible[eligible.length - 1];
                    if (latest) {
                        resetEpoch = latest.resetEpoch;
                        cacheHitPct = latest.cacheHitPct;
                        outputSharePct = latest.outputSharePct;
                        dominantModel = latest.dominantModel;
                    }
                }
            }
        }

        if (impliedCapUsd === null || impliedCapUsd <= 0) {
            return null;
        }

        const pinned: PinnedQuotaCapBaseline = {
            impliedCapUsd,
            pinnedAtMs: Math.round(nowMs),
            ...(resetEpoch !== undefined ? { resetEpoch } : {}),
            ...(cacheHitPct !== undefined ? { cacheHitPct } : {}),
            ...(outputSharePct !== undefined ? { outputSharePct } : {}),
            ...(dominantModel !== undefined ? { dominantModel } : {}),
            ...(label ? { label } : {}),
        };
        this.pinnedBaselines.set(seriesKey, pinned);
        this.unpinnedTombstones.delete(seriesKey);
        return { ...pinned };
    }

    /** Remove a pinned baseline for `{ account, pool, window }`. */
    unpinBaseline(key: QuotaCapSeriesKey, nowMs = Date.now()): boolean {
        const { seriesKey } = resolveQuotaCapSeriesKey(key);
        const existed = this.pinnedBaselines.delete(seriesKey);
        this.unpinnedTombstones.set(seriesKey, Math.round(nowMs));
        return existed;
    }

    getPinnedBaseline(key: QuotaCapSeriesKey): PinnedQuotaCapBaseline | null {
        const { seriesKey } = resolveQuotaCapSeriesKey(key);
        const pinned = this.pinnedBaselines.get(seriesKey);
        return pinned ? { ...pinned } : null;
    }

    getSettledHistory(key: QuotaCapSeriesKey): QuotaCapSettledCycle[] {
        const { seriesKey } = resolveQuotaCapSeriesKey(key);
        return (this.settledCycles.get(seriesKey) ?? []).map(cloneSettledCycle);
    }

    getActiveCycle(key: QuotaCapSeriesKey): QuotaCapActiveCycle | null {
        const { seriesKey } = resolveQuotaCapSeriesKey(key);
        const active = this.activeCycles.get(seriesKey);
        return active ? cloneActiveCycle(active) : null;
    }

    /**
     * Dual-Track Projection (A1 + A2):
     * Computes live-cycle or historical/pinned fallback implied cap, remaining & used values,
     * 10-currency conversions with bound FX & micro-cost thresholds, privacy-masked account label,
     * and baseline shrinkage / expansion / mix-shift attribution.
     */
    project(key: QuotaCapSeriesKey, options: QuotaCapProjectionOptions = {}): QuotaCapProjection {
        const { account, pool, window, seriesKey } = resolveQuotaCapSeriesKey(key);
        const privacyMasked = options.privacyMasked !== false;
        const displayAccount = maskQuotaCapAccountLabel(account, privacyMasked);
        const directionMode: QuotaCapDirectionMode = options.quotaDirectionMode === 'used' ? 'used' : 'remaining';
        const resolvedCurrency = resolveCurrencyConfig(options.currency);
        const active = this.activeCycles.get(seriesKey) ?? null;
        const history = this.settledCycles.get(seriesKey) ?? [];
        const pinned = this.pinnedBaselines.get(seriesKey) ?? null;

        const eligibleHistory = history.filter(
            c => c.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD && !c.contaminated && c.impliedCapUsd > 0,
        );
        const rollingMedianCapUsd = computeMedian(
            eligibleHistory.slice(-ROLLING_MEDIAN_WINDOW_SIZE).map(c => c.impliedCapUsd),
        );

        const rawRem = options.remainingFraction !== undefined
            ? options.remainingFraction
            : (active ? active.monotonicFraction : null);
        const remainingFraction = typeof rawRem === 'number' && Number.isFinite(rawRem) && rawRem >= 0 && rawRem <= 1
            ? clamp01(rawRem)
            : null;
        const usedFraction = remainingFraction !== null ? normalizeZero(1 - remainingFraction) : null;

        // BYOK / Custom model isolation
        if (options.isCustomModelActive) {
            const emptyComparison = evaluateQuotaCapBaselineComparison({
                subject: null,
                history,
                pinnedBaseline: pinned,
                changeThresholdPct: options.baselineChangeThresholdPct,
                cacheShiftThreshold: options.cacheShiftThreshold,
            });
            return {
                account,
                displayAccount,
                pool,
                window,
                seriesKey,
                provenance: 'custom_model_isolated',
                confidence: 'calibrating',
                isEstimated: false,
                isPreliminary: false,
                remainingFraction,
                usedFraction,
                directionMode,
                impliedCapUsd: null,
                impliedRemainingUsd: null,
                impliedUsedUsd: null,
                primaryDirectionUsd: null,
                pairedCostUsd: active?.pairedCostUsd ?? 0,
                pairedBurnFraction: active?.pairedBurnFraction ?? 0,
                unattributedBurnFraction: active?.unattributedBurnFraction ?? 0,
                contaminated: active?.contaminated ?? null,
                frozenAtZero: active?.frozenAtZero ?? false,
                currency: resolvedCurrency.preset.code,
                fxRatePerUsd: resolvedCurrency.ratePerUsd,
                isCustomFxRate: resolvedCurrency.isCustomRate,
                formattedCap: '—',
                formattedRemaining: '—',
                formattedUsed: '—',
                formattedPrimary: '—',
                formattedCapDual: '—',
                formattedPrimaryDual: '—',
                rollingMedianCapUsd,
                eligibleHistoryCount: eligibleHistory.length,
                totalHistoryCount: history.length,
                pinnedBaseline: pinned ? { ...pinned } : null,
                comparison: emptyComparison,
                disclaimerEn: QUOTA_CAP_DISCLAIMER_EN,
                disclaimerZh: QUOTA_CAP_DISCLAIMER_ZH,
            };
        }

        // Dual-Track selection (A1)
        let provenance: QuotaCapProvenance = 'calibrating';
        let confidence: QuotaCapConfidence = 'calibrating';
        let impliedCapUsd: number | null = null;

        const canUseLiveCycle =
            active !== null
            && remainingFraction !== 1
            && active.pairedBurnFraction >= PRELIMINARY_BURN_THRESHOLD
            && active.pairedCostUsd > 0;

        if (canUseLiveCycle && active) {
            const liveCap = normalizeZero(active.pairedCostUsd / active.pairedBurnFraction);
            if (Number.isFinite(liveCap) && liveCap > 0) {
                impliedCapUsd = liveCap;
                provenance = 'live_cycle';
                confidence = active.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD
                    ? 'calibrated'
                    : 'preliminary';
            }
        }

        if (impliedCapUsd === null) {
            if (rollingMedianCapUsd !== null && rollingMedianCapUsd > 0) {
                impliedCapUsd = rollingMedianCapUsd;
                provenance = 'historical_median';
                confidence = 'calibrated';
            } else if (pinned && pinned.impliedCapUsd > 0) {
                impliedCapUsd = normalizeZero(pinned.impliedCapUsd);
                provenance = 'pinned_baseline';
                confidence = 'calibrated';
            }
        }

        const impliedRemainingUsd = impliedCapUsd !== null && remainingFraction !== null
            ? normalizeZero(impliedCapUsd * remainingFraction)
            : null;
        const impliedUsedUsd = impliedCapUsd !== null && usedFraction !== null
            ? normalizeZero(impliedCapUsd * usedFraction)
            : null;
        const primaryDirectionUsd = directionMode === 'used' ? impliedUsedUsd : impliedRemainingUsd;

        // Baseline comparison subject: live cycle when calibrated & uncontaminated, else latest history
        let baselineSubject: BaselineSubjectCycle | null = null;
        if (
            active
            && active.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD
            && active.pairedCostUsd > 0
            && !active.contaminated
        ) {
            const mix = computeCycleMixMetrics(active);
            baselineSubject = {
                impliedCapUsd: normalizeZero(active.pairedCostUsd / active.pairedBurnFraction),
                pairedBurnFraction: active.pairedBurnFraction,
                cacheHitPct: mix.cacheHitPct,
                outputSharePct: mix.outputSharePct,
                dominantModel: mix.dominantModel,
                contaminated: active.contaminated,
                resetEpoch: active.resetEpoch,
            };
        }

        const comparison = evaluateQuotaCapBaselineComparison({
            subject: baselineSubject,
            history,
            pinnedBaseline: pinned,
            changeThresholdPct: options.baselineChangeThresholdPct,
            cacheShiftThreshold: options.cacheShiftThreshold,
        });

        const fmtOpts = {
            mode: options.currencyMode,
            symbolStyle: options.symbolStyle,
        };

        return {
            account,
            displayAccount,
            pool,
            window,
            seriesKey,
            provenance,
            confidence,
            isEstimated: impliedCapUsd !== null,
            isPreliminary: confidence === 'preliminary',
            remainingFraction,
            usedFraction,
            directionMode,
            impliedCapUsd,
            impliedRemainingUsd,
            impliedUsedUsd,
            primaryDirectionUsd,
            pairedCostUsd: active?.pairedCostUsd ?? 0,
            pairedBurnFraction: active?.pairedBurnFraction ?? 0,
            unattributedBurnFraction: active?.unattributedBurnFraction ?? 0,
            contaminated: active?.contaminated ?? null,
            frozenAtZero: active?.frozenAtZero ?? false,
            currency: resolvedCurrency.preset.code,
            fxRatePerUsd: resolvedCurrency.ratePerUsd,
            isCustomFxRate: resolvedCurrency.isCustomRate,
            formattedCap: formatApproximateCurrency(impliedCapUsd, options.currency, fmtOpts),
            formattedRemaining: formatApproximateCurrency(impliedRemainingUsd, options.currency, fmtOpts),
            formattedUsed: formatApproximateCurrency(impliedUsedUsd, options.currency, fmtOpts),
            formattedPrimary: formatApproximateCurrency(primaryDirectionUsd, options.currency, fmtOpts),
            formattedCapDual: formatApproximateCurrency(impliedCapUsd, options.currency, { ...fmtOpts, dual: true }),
            formattedPrimaryDual: formatApproximateCurrency(primaryDirectionUsd, options.currency, { ...fmtOpts, dual: true }),
            rollingMedianCapUsd,
            eligibleHistoryCount: eligibleHistory.length,
            totalHistoryCount: history.length,
            pinnedBaseline: pinned ? { ...pinned } : null,
            comparison,
            disclaimerEn: QUOTA_CAP_DISCLAIMER_EN,
            disclaimerZh: QUOTA_CAP_DISCLAIMER_ZH,
        };
    }

    serialize(): QuotaCapPersistedState {
        const activeCycles: Record<string, QuotaCapActiveCycle> = {};
        for (const [k, v] of this.activeCycles) {
            activeCycles[k] = cloneActiveCycle(v);
        }
        const settledCycles: Record<string, QuotaCapSettledCycle[]> = {};
        for (const [k, list] of this.settledCycles) {
            if (list.length > 0) {
                settledCycles[k] = list.map(cloneSettledCycle);
            }
        }
        const pinnedBaselines: Record<string, PinnedQuotaCapBaseline> = {};
        for (const [k, pin] of this.pinnedBaselines) {
            pinnedBaselines[k] = { ...pin };
        }
        const unpinnedTombstones: Record<string, number> = {};
        for (const [k, ts] of this.unpinnedTombstones) {
            unpinnedTombstones[k] = ts;
        }
        return {
            version: QUOTA_CAP_SCHEMA_VERSION,
            activeCycles,
            settledCycles,
            pinnedBaselines,
            ...(Object.keys(unpinnedTombstones).length > 0 ? { unpinnedTombstones } : {}),
        };
    }

    restore(raw?: QuotaCapPersistedState | Record<string, unknown> | null): void {
        this.activeCycles.clear();
        this.settledCycles.clear();
        this.pinnedBaselines.clear();
        this.unpinnedTombstones.clear();
        const normalized = normalizePersistedState(raw);
        for (const [k, v] of Object.entries(normalized.activeCycles)) {
            this.activeCycles.set(k, v);
        }
        for (const [k, list] of Object.entries(normalized.settledCycles)) {
            if (list.length > 0) {
                this.settledCycles.set(k, list);
            }
        }
        for (const [k, pin] of Object.entries(normalized.pinnedBaselines)) {
            this.pinnedBaselines.set(k, pin);
        }
        if (normalized.unpinnedTombstones) {
            for (const [k, ts] of Object.entries(normalized.unpinnedTombstones)) {
                this.unpinnedTombstones.set(k, ts);
            }
        }
    }

    // ─── Internal Helpers ────────────────────────────────────────────────────

    private initializeCycleOnObservation(params: {
        seriesKey: string;
        observedFraction: number;
        resetEpoch: number | null;
        nowMs: number;
        input: QuotaCapObservationInput;
        knownFreshResetTransition: boolean;
    }): QuotaCapActiveCycle {
        const { seriesKey, observedFraction, resetEpoch, nowMs, input, knownFreshResetTransition } = params;

        // Guard #3: Attached at <= 0 -> immediate freeze
        if (observedFraction <= 0) {
            const frozen = createFreshActiveCycle({
                resetEpoch,
                nowMs,
                anchorFraction: 0,
                monotonicFraction: 0,
                anchoredFromFreshReset: false,
                frozenAtZero: true,
            });
            const act = this.extractActivityForActive(frozen, input, nowMs);
            frozen.overageIgnoredCostUsd = act.totalCostUsd;
            this.activeCycles.set(seriesKey, frozen);
            return frozen;
        }

        // Attached or transitioned onto 1.0 plateau
        if (observedFraction === 1) {
            // Fresh-reset proof holds when we observed the rollover, caller explicitly set isFreshReset,
            // or resetEpoch is null/epoch-0 (untouched pre-window where timer has not started ticking yet).
            const freshProof = knownFreshResetTransition || Boolean(input.isFreshReset) || resetEpoch === null;
            const cycle = createFreshActiveCycle({
                resetEpoch,
                nowMs,
                anchorFraction: 1,
                monotonicFraction: 1,
                anchoredFromFreshReset: freshProof,
            });
            const act = this.extractActivityForActive(cycle, input, nowMs);
            if (act.totalLocalCalls > 0 || act.totalCostUsd > 0) {
                cycle.lastLocalActivityAtMs = nowMs;
            }
            if (freshProof) {
                this.insertLedgerEntries(cycle, act.entries, 'plateau');
            }
            this.activeCycles.set(seriesKey, cycle);
            return cycle;
        }

        // `0 < observedFraction < 1`:
        // If we JUST rolled over from a previous cycle (or caller explicitly attested `isFreshReset: true`),
        // any drop from 1.0 accompanied by local spend pairs immediately; otherwise establish mid-cycle anchor.
        const freshTransition = knownFreshResetTransition || Boolean(input.isFreshReset);
        const cycle = createFreshActiveCycle({
            resetEpoch,
            nowMs,
            anchorFraction: freshTransition ? 1 : observedFraction,
            monotonicFraction: observedFraction,
            anchoredFromFreshReset: freshTransition,
        });
        const act = this.extractActivityForActive(cycle, input, nowMs);
        if (act.totalLocalCalls > 0 || act.totalCostUsd > 0) {
            cycle.lastLocalActivityAtMs = nowMs;
        }

        if (freshTransition) {
            const initialDrop = normalizeZero(1 - observedFraction);
            if (act.totalLocalCalls > 0 || act.totalCostUsd > 0) {
                this.insertLedgerEntries(cycle, act.entries, 'paired');
                cycle.pairedBurnFraction = initialDrop;
                cycle.lastPairedAtMs = nowMs;
                recomputeActiveAggregatesFromLedger(cycle);
            } else if (initialDrop >= OTHER_DEVICE_DROP_THRESHOLD) {
                cycle.anchorFraction = observedFraction;
                cycle.unattributedBurnFraction = initialDrop;
            }
        }

        this.activeCycles.set(seriesKey, cycle);
        return cycle;
    }

    private settleActiveCycleInternal(
        seriesKey: string,
        window: QuotaCapWindow,
        active: QuotaCapActiveCycle,
        settledAtMs: number,
    ): QuotaCapSettledCycle | null {
        const settled = buildSettledCycleFromActive(active, settledAtMs);
        if (!settled) {
            return null;
        }
        const prev = this.settledCycles.get(seriesKey) ?? [];
        const next = mergeAndBoundSettledCycles([...prev, settled], window);
        this.settledCycles.set(seriesKey, next);
        return settled;
    }

    private insertLedgerEntries(
        active: QuotaCapActiveCycle,
        entries: readonly QuotaCapLedgerEntry[],
        phase: 'paired' | 'pending' | 'plateau',
    ): void {
        for (const entry of entries) {
            if (active.ledgerEntries[entry.id]) {
                continue;
            }
            active.ledgerEntries[entry.id] = {
                ...entry,
                phase,
            };
        }
        compactLedgerIfNeeded(active);
    }

    private extractActivityForActive(
        active: QuotaCapActiveCycle,
        input: QuotaCapObservationInput,
        nowMs: number,
    ): ExtractedIntervalActivity {
        // Guard #5: Whole-interval BYOK / custom model exclusion
        if (input.isCustomModel || isCustomModelForQuotaCap(input.dominantModelHint)) {
            if (Array.isArray(input.calls)) {
                for (const c of input.calls) {
                    if (c.callId) { appendSeenCallId(active, c.callId); }
                }
            }
            return { entries: [], totalCostUsd: 0, pricedCalls: 0, unpricedCalls: 0, totalLocalCalls: 0 };
        }

        const entries: QuotaCapLedgerEntry[] = [];
        let totalCostUsd = 0;
        let pricedCalls = 0;
        let unpricedCalls = 0;

        // 1. Per-call items (idempotently deduplicated via `callId`)
        if (Array.isArray(input.calls)) {
            for (let i = 0; i < input.calls.length; i++) {
                const call = input.calls[i];
                if (!call) { continue; }
                if (call.isCustomModel || isCustomModelForQuotaCap(call.model, call.label)) {
                    if (call.callId) { appendSeenCallId(active, call.callId); }
                    continue;
                }
                if (typeof call.timestampMs === 'number' && Number.isFinite(call.timestampMs)) {
                    if (call.timestampMs < active.startedAtMs - RESET_EPOCH_JITTER_TOLERANCE_MS) {
                        continue;
                    }
                }
                const cleanCallId = typeof call.callId === 'string' ? call.callId.trim() : '';
                if (cleanCallId) {
                    if (active.seenCallIds.includes(cleanCallId) || active.ledgerEntries[`call:${cleanCallId}`]) {
                        continue;
                    }
                    appendSeenCallId(active, cleanCallId);
                }

                const hasFiniteCost = typeof call.costUsd === 'number' && Number.isFinite(call.costUsd) && call.costUsd >= 0;
                const isUnpriced = call.isPriced === false || (!hasFiniteCost && call.costUsd === null);
                const cost = !isUnpriced && hasFiniteCost ? normalizeZero(call.costUsd!) : 0;
                const pCalls = isUnpriced ? 0 : 1;
                const uCalls = isUnpriced ? 1 : 0;
                const inTok = safeNonNegInt(call.inputTokens);
                const outTok = safeNonNegInt(call.outputTokens);
                const crTok = safeNonNegInt(call.cacheReadTokens);
                const cwTok = safeNonNegInt(call.cacheCreationTokens);
                const modelName = typeof call.model === 'string' && call.model.trim() ? call.model.trim() : null;
                const entryId = cleanCallId ? `call:${cleanCallId}` : `auto:${nowMs}:${active.nextSeq++}:${i}`;

                entries.push({
                    id: entryId,
                    timestampMs: typeof call.timestampMs === 'number' && Number.isFinite(call.timestampMs)
                        ? Math.round(call.timestampMs)
                        : nowMs,
                    costUsd: cost,
                    pricedCalls: pCalls,
                    unpricedCalls: uCalls,
                    inputTokens: inTok,
                    outputTokens: outTok,
                    cacheReadTokens: crTok,
                    cacheCreationTokens: cwTok,
                    ...(modelName ? { modelCosts: { [modelName]: cost > 0 ? cost : 1e-6 }, dominantModel: modelName } : {}),
                    phase: 'pending',
                });
                totalCostUsd += cost;
                pricedCalls += pCalls;
                unpricedCalls += uCalls;
            }
        }

        // 2. Direct interval delta fields
        const rawDeltaCost = typeof input.costUsdDelta === 'number' && Number.isFinite(input.costUsdDelta) && input.costUsdDelta > 0
            ? normalizeZero(input.costUsdDelta)
            : 0;
        const rawUnpriced = safeNonNegInt(input.unpricedCallCount);
        const rawLocalCalls = safeNonNegInt(input.localCallCount);
        const derivedPricedCalls = rawLocalCalls > rawUnpriced
            ? rawLocalCalls - rawUnpriced
            : (rawDeltaCost > 0 && rawLocalCalls === 0 ? 1 : 0);
        const inTokDelta = safeNonNegInt(input.inputTokensDelta);
        const outTokDelta = safeNonNegInt(input.outputTokensDelta);
        const crTokDelta = safeNonNegInt(input.cacheReadTokensDelta);
        const cwTokDelta = safeNonNegInt(input.cacheCreationTokensDelta);
        const cacheHint = normalizeRatio01(input.cacheHitPct);
        const outputHint = normalizeRatio01(input.outputSharePct);
        const modelHint = typeof input.dominantModelHint === 'string' && input.dominantModelHint.trim()
            ? input.dominantModelHint.trim()
            : null;

        const hasIntervalPayload =
            rawDeltaCost > 0
            || derivedPricedCalls > 0
            || rawUnpriced > 0
            || inTokDelta > 0
            || outTokDelta > 0
            || crTokDelta > 0
            || cwTokDelta > 0;

        if (hasIntervalPayload) {
            const obsId = typeof input.observationId === 'string' && input.observationId.trim()
                ? `obs:${input.observationId.trim()}`
                : `int:${nowMs}:${active.nextSeq++}`;
            if (!active.ledgerEntries[obsId]) {
                const modelCosts: Record<string, number> = {};
                if (input.modelCostsDelta) {
                    for (const [m, c] of Object.entries(input.modelCostsDelta)) {
                        if (m && typeof c === 'number' && Number.isFinite(c) && c >= 0 && !isCustomModelForQuotaCap(m)) {
                            modelCosts[m] = c;
                        }
                    }
                } else if (modelHint) {
                    modelCosts[modelHint] = rawDeltaCost > 0 ? rawDeltaCost : 1e-6;
                }
                entries.push({
                    id: obsId,
                    timestampMs: nowMs,
                    costUsd: rawDeltaCost,
                    pricedCalls: derivedPricedCalls,
                    unpricedCalls: rawUnpriced,
                    inputTokens: inTokDelta,
                    outputTokens: outTokDelta,
                    cacheReadTokens: crTokDelta,
                    cacheCreationTokens: cwTokDelta,
                    ...(Object.keys(modelCosts).length > 0 ? { modelCosts } : {}),
                    ...(modelHint ? { dominantModel: modelHint } : {}),
                    ...(cacheHint !== null ? { cacheHitPctHint: cacheHint } : {}),
                    ...(outputHint !== null ? { outputSharePctHint: outputHint } : {}),
                    phase: 'pending',
                });
                totalCostUsd += rawDeltaCost;
                pricedCalls += derivedPricedCalls;
                unpricedCalls += rawUnpriced;
            }
        } else {
            // Still record standalone mix hints if passed on an observation without separate spend delta
            if (cacheHint !== null) { active.explicitCacheHitPct = cacheHint; }
            if (outputHint !== null) { active.explicitOutputSharePct = outputHint; }
            if (modelHint) { active.dominantModelHint = modelHint; }
        }

        return {
            entries,
            totalCostUsd: normalizeZero(totalCostUsd),
            pricedCalls,
            unpricedCalls,
            totalLocalCalls: pricedCalls + unpricedCalls,
        };
    }
}

// ─── Serialization Cloning, Normalization & Lossless 3-Way Merge ─────────────

function safeNonNegInt(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
}

function safeNonNegFloat(v: unknown, fallback = 0): number {
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? normalizeZero(v) : fallback;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function cloneSettledCycle(c: QuotaCapSettledCycle): QuotaCapSettledCycle {
    return {
        resetEpoch: c.resetEpoch,
        settledAtMs: c.settledAtMs,
        pairedCostUsd: normalizeZero(c.pairedCostUsd),
        pairedBurnFraction: normalizeZero(c.pairedBurnFraction),
        impliedCapUsd: normalizeZero(c.impliedCapUsd),
        confidence: c.confidence === 'calibrated' ? 'calibrated' : 'preliminary',
        cacheHitPct: normalizeRatio01(c.cacheHitPct),
        outputSharePct: normalizeRatio01(c.outputSharePct),
        dominantModel: typeof c.dominantModel === 'string' && c.dominantModel.trim() ? c.dominantModel.trim() : null,
        contaminated: c.contaminated === 'partial_unpriced' ? 'partial_unpriced' : null,
    };
}

function cloneActiveCycle(a: QuotaCapActiveCycle): QuotaCapActiveCycle {
    const ledgerEntries: Record<string, QuotaCapLedgerEntry> = {};
    for (const [id, e] of Object.entries(a.ledgerEntries ?? {})) {
        ledgerEntries[id] = {
            ...e,
            ...(e.modelCosts ? { modelCosts: { ...e.modelCosts } } : {}),
        };
    }
    return {
        ...a,
        modelCosts: { ...(a.modelCosts ?? {}) },
        seenCallIds: [...(a.seenCallIds ?? [])],
        ledgerEntries,
    };
}

function normalizeActiveCycleRecord(raw: unknown): QuotaCapActiveCycle | null {
    if (!isPlainObject(raw)) { return null; }
    const anchor = typeof raw.anchorFraction === 'number' && Number.isFinite(raw.anchorFraction)
        ? clamp01(raw.anchorFraction)
        : 1;
    const monotonic = typeof raw.monotonicFraction === 'number' && Number.isFinite(raw.monotonicFraction)
        ? clamp01(raw.monotonicFraction)
        : anchor;
    const resetEpoch = typeof raw.resetEpoch === 'number' && Number.isFinite(raw.resetEpoch) && raw.resetEpoch > 0
        ? Math.round(raw.resetEpoch)
        : null;
    const startedAtMs = typeof raw.startedAtMs === 'number' && Number.isFinite(raw.startedAtMs)
        ? Math.round(raw.startedAtMs)
        : 0;
    const lastObservedAtMs = typeof raw.lastObservedAtMs === 'number' && Number.isFinite(raw.lastObservedAtMs)
        ? Math.round(raw.lastObservedAtMs)
        : startedAtMs;

    const ledgerEntries: Record<string, QuotaCapLedgerEntry> = {};
    if (isPlainObject(raw.ledgerEntries)) {
        for (const [id, val] of Object.entries(raw.ledgerEntries)) {
            if (!id || !isPlainObject(val)) { continue; }
            const phase = val.phase === 'paired' || val.phase === 'plateau' ? val.phase : 'pending';
            const modelCosts: Record<string, number> = {};
            if (isPlainObject(val.modelCosts)) {
                for (const [m, c] of Object.entries(val.modelCosts)) {
                    if (m && typeof c === 'number' && Number.isFinite(c) && c >= 0) {
                        modelCosts[m] = c;
                    }
                }
            }
            ledgerEntries[id] = {
                id,
                timestampMs: typeof val.timestampMs === 'number' && Number.isFinite(val.timestampMs) ? Math.round(val.timestampMs) : startedAtMs,
                costUsd: safeNonNegFloat(val.costUsd),
                pricedCalls: safeNonNegInt(val.pricedCalls),
                unpricedCalls: safeNonNegInt(val.unpricedCalls),
                inputTokens: safeNonNegInt(val.inputTokens),
                outputTokens: safeNonNegInt(val.outputTokens),
                cacheReadTokens: safeNonNegInt(val.cacheReadTokens),
                cacheCreationTokens: safeNonNegInt(val.cacheCreationTokens),
                ...(Object.keys(modelCosts).length > 0 ? { modelCosts } : {}),
                ...(typeof val.dominantModel === 'string' && val.dominantModel.trim() ? { dominantModel: val.dominantModel.trim() } : {}),
                ...(val.cacheHitPctHint != null ? { cacheHitPctHint: normalizeRatio01(val.cacheHitPctHint as number) } : {}),
                ...(val.outputSharePctHint != null ? { outputSharePctHint: normalizeRatio01(val.outputSharePctHint as number) } : {}),
                phase,
            };
        }
    }

    const modelCosts: Record<string, number> = {};
    if (isPlainObject(raw.modelCosts)) {
        for (const [m, c] of Object.entries(raw.modelCosts)) {
            if (m && typeof c === 'number' && Number.isFinite(c) && c >= 0) {
                modelCosts[m] = c;
            }
        }
    }

    const seenCallIds = Array.isArray(raw.seenCallIds)
        ? raw.seenCallIds.filter((s): s is string => typeof s === 'string' && s.length > 0).slice(-MAX_ACTIVE_SEEN_CALL_IDS)
        : [];

    const cycle: QuotaCapActiveCycle = {
        resetEpoch,
        startedAtMs,
        lastObservedAtMs,
        lastLocalActivityAtMs: typeof raw.lastLocalActivityAtMs === 'number' && Number.isFinite(raw.lastLocalActivityAtMs)
            ? Math.round(raw.lastLocalActivityAtMs)
            : null,
        lastPairedAtMs: typeof raw.lastPairedAtMs === 'number' && Number.isFinite(raw.lastPairedAtMs)
            ? Math.round(raw.lastPairedAtMs)
            : null,
        anchorFraction: anchor,
        monotonicFraction: monotonic,
        anchoredFromFreshReset: Boolean(raw.anchoredFromFreshReset),
        postPlateauAnchored: Boolean(raw.postPlateauAnchored),
        frozenAtZero: Boolean(raw.frozenAtZero) || monotonic <= 0,
        pairedCostUsd: safeNonNegFloat(raw.pairedCostUsd),
        pairedBurnFraction: clamp01(safeNonNegFloat(raw.pairedBurnFraction)),
        unattributedBurnFraction: clamp01(safeNonNegFloat(raw.unattributedBurnFraction)),
        offlineGapCount: safeNonNegInt(raw.offlineGapCount),
        overageIgnoredCostUsd: safeNonNegFloat(raw.overageIgnoredCostUsd),
        pricedCallCount: safeNonNegInt(raw.pricedCallCount),
        unpricedCallCount: safeNonNegInt(raw.unpricedCallCount),
        inputTokens: safeNonNegInt(raw.inputTokens),
        outputTokens: safeNonNegInt(raw.outputTokens),
        cacheReadTokens: safeNonNegInt(raw.cacheReadTokens),
        cacheCreationTokens: safeNonNegInt(raw.cacheCreationTokens),
        modelCosts,
        dominantModelHint: typeof raw.dominantModelHint === 'string' && raw.dominantModelHint.trim() ? raw.dominantModelHint.trim() : null,
        explicitCacheHitPct: normalizeRatio01(raw.explicitCacheHitPct as number | null | undefined),
        explicitOutputSharePct: normalizeRatio01(raw.explicitOutputSharePct as number | null | undefined),
        contaminated: raw.contaminated === 'partial_unpriced' ? 'partial_unpriced' : null,
        seenCallIds,
        ledgerEntries,
        nextSeq: Math.max(1, safeNonNegInt(raw.nextSeq) || 1),
    };

    if (Object.keys(ledgerEntries).length > 0) {
        recomputeActiveAggregatesFromLedger(cycle);
    }
    return cycle;
}

function normalizePinnedBaselineRecord(raw: unknown): PinnedQuotaCapBaseline | null {
    if (!isPlainObject(raw)) { return null; }
    if (typeof raw.impliedCapUsd !== 'number' || !Number.isFinite(raw.impliedCapUsd) || raw.impliedCapUsd <= 0) {
        return null;
    }
    const pinnedAtMs = typeof raw.pinnedAtMs === 'number' && Number.isFinite(raw.pinnedAtMs)
        ? Math.round(raw.pinnedAtMs)
        : 0;
    return {
        impliedCapUsd: normalizeZero(raw.impliedCapUsd),
        pinnedAtMs,
        ...(typeof raw.resetEpoch === 'number' && Number.isFinite(raw.resetEpoch) ? { resetEpoch: Math.round(raw.resetEpoch) } : {}),
        ...(raw.cacheHitPct != null ? { cacheHitPct: normalizeRatio01(raw.cacheHitPct as number) } : {}),
        ...(raw.outputSharePct != null ? { outputSharePct: normalizeRatio01(raw.outputSharePct as number) } : {}),
        ...(typeof raw.dominantModel === 'string' && raw.dominantModel.trim() ? { dominantModel: raw.dominantModel.trim() } : {}),
        ...(typeof raw.label === 'string' && raw.label.trim() ? { label: raw.label.trim() } : {}),
    };
}

export function normalizePersistedState(
    raw?: QuotaCapPersistedState | Record<string, unknown> | null,
): QuotaCapPersistedState {
    if (!isPlainObject(raw)) {
        return {
            version: QUOTA_CAP_SCHEMA_VERSION,
            activeCycles: {},
            settledCycles: {},
            pinnedBaselines: {},
        };
    }
    const activeCycles: Record<string, QuotaCapActiveCycle> = {};
    if (isPlainObject(raw.activeCycles)) {
        for (const [k, v] of Object.entries(raw.activeCycles)) {
            const parsedKey = parseQuotaCapSeriesKey(k);
            const norm = normalizeActiveCycleRecord(v);
            if (parsedKey && norm) {
                activeCycles[parsedKey.seriesKey] = norm;
            }
        }
    }

    const settledCycles: Record<string, QuotaCapSettledCycle[]> = {};
    if (isPlainObject(raw.settledCycles)) {
        for (const [k, list] of Object.entries(raw.settledCycles)) {
            const parsedKey = parseQuotaCapSeriesKey(k);
            if (!parsedKey || !Array.isArray(list)) { continue; }
            const validList = list
                .filter(isPlainObject)
                .map((item): QuotaCapSettledCycle => ({
                    resetEpoch: typeof item.resetEpoch === 'number' && Number.isFinite(item.resetEpoch) ? Math.round(item.resetEpoch) : 0,
                    settledAtMs: typeof item.settledAtMs === 'number' && Number.isFinite(item.settledAtMs) ? Math.round(item.settledAtMs) : 0,
                    pairedCostUsd: safeNonNegFloat(item.pairedCostUsd),
                    pairedBurnFraction: safeNonNegFloat(item.pairedBurnFraction),
                    impliedCapUsd: safeNonNegFloat(item.impliedCapUsd),
                    confidence: item.confidence === 'calibrated' ? 'calibrated' : 'preliminary',
                    cacheHitPct: normalizeRatio01(item.cacheHitPct as number | null | undefined),
                    outputSharePct: normalizeRatio01(item.outputSharePct as number | null | undefined),
                    dominantModel: typeof item.dominantModel === 'string' && item.dominantModel.trim() ? item.dominantModel.trim() : null,
                    contaminated: item.contaminated === 'partial_unpriced' ? 'partial_unpriced' : null,
                }));
            const bounded = mergeAndBoundSettledCycles(validList, parsedKey.window);
            if (bounded.length > 0) {
                settledCycles[parsedKey.seriesKey] = bounded;
            }
        }
    }

    const pinnedBaselines: Record<string, PinnedQuotaCapBaseline> = {};
    if (isPlainObject(raw.pinnedBaselines)) {
        for (const [k, v] of Object.entries(raw.pinnedBaselines)) {
            const parsedKey = parseQuotaCapSeriesKey(k);
            const norm = normalizePinnedBaselineRecord(v);
            if (parsedKey && norm) {
                pinnedBaselines[parsedKey.seriesKey] = norm;
            }
        }
    }

    const unpinnedTombstones: Record<string, number> = {};
    if (isPlainObject(raw.unpinnedTombstones)) {
        for (const [k, ts] of Object.entries(raw.unpinnedTombstones)) {
            const parsedKey = parseQuotaCapSeriesKey(k);
            if (parsedKey && typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
                unpinnedTombstones[parsedKey.seriesKey] = Math.round(ts);
            }
        }
    }

    return {
        version: QUOTA_CAP_SCHEMA_VERSION,
        activeCycles,
        settledCycles,
        pinnedBaselines,
        ...(Object.keys(unpinnedTombstones).length > 0 ? { unpinnedTombstones } : {}),
    };
}

function sameEpochCycle(a: QuotaCapActiveCycle, b: QuotaCapActiveCycle): boolean {
    if (a.resetEpoch !== null && b.resetEpoch !== null) {
        return Math.abs(a.resetEpoch - b.resetEpoch) <= RESET_EPOCH_JITTER_TOLERANCE_MS;
    }
    if (a.resetEpoch === null && b.resetEpoch === null) {
        return true;
    }
    return Math.abs(a.startedAtMs - b.startedAtMs) <= RESET_EPOCH_JITTER_TOLERANCE_MS;
}

function phaseRank(phase: 'paired' | 'pending' | 'plateau'): number {
    if (phase === 'paired') { return 3; }
    if (phase === 'pending') { return 2; }
    return 1;
}

function mergeSameEpochActiveCycles(
    base: QuotaCapActiveCycle | undefined,
    ours: QuotaCapActiveCycle,
    theirs: QuotaCapActiveCycle,
): QuotaCapActiveCycle {
    const frozenAtZero = ours.frozenAtZero || theirs.frozenAtZero || Math.min(ours.monotonicFraction, theirs.monotonicFraction) <= 0;
    const monotonicFraction = frozenAtZero ? 0 : Math.min(ours.monotonicFraction, theirs.monotonicFraction);
    const anchorFraction = (ours.anchoredFromFreshReset || theirs.anchoredFromFreshReset)
        ? Math.max(ours.anchorFraction, theirs.anchorFraction)
        : Math.min(ours.anchorFraction, theirs.anchorFraction);

    const mergedLedger: Record<string, QuotaCapLedgerEntry> = {};
    const allEntryIds = new Set([
        ...Object.keys(ours.ledgerEntries),
        ...Object.keys(theirs.ledgerEntries),
    ]);
    for (const id of allEntryIds) {
        const oEntry = ours.ledgerEntries[id];
        const tEntry = theirs.ledgerEntries[id];
        const bEntry = base?.ledgerEntries[id];
        if (oEntry && tEntry) {
            const bestPhase = phaseRank(oEntry.phase) >= phaseRank(tEntry.phase) ? oEntry.phase : tEntry.phase;
            mergedLedger[id] = {
                ...(oEntry.costUsd >= tEntry.costUsd ? oEntry : tEntry),
                phase: bestPhase,
            };
        } else if (oEntry && !tEntry) {
            // If entry existed in base as pending/plateau and theirs cleared it (e.g. freeze/gap) without pairing, respect deletion
            if (bEntry && bEntry.phase !== 'paired' && oEntry.phase === bEntry.phase && (theirs.frozenAtZero || theirs.offlineGapCount > (base?.offlineGapCount ?? 0))) {
                continue;
            }
            mergedLedger[id] = { ...oEntry, ...(oEntry.modelCosts ? { modelCosts: { ...oEntry.modelCosts } } : {}) };
        } else if (!oEntry && tEntry) {
            if (bEntry && bEntry.phase !== 'paired' && tEntry.phase === bEntry.phase && (ours.frozenAtZero || ours.offlineGapCount > (base?.offlineGapCount ?? 0))) {
                continue;
            }
            mergedLedger[id] = { ...tEntry, ...(tEntry.modelCosts ? { modelCosts: { ...tEntry.modelCosts } } : {}) };
        }
    }

    // If monotonicFraction already dropped below 1.0 on one host while the other host still had fresh-reset plateau entries,
    // promote plateau entries only if the merged cycle was anchored from fresh reset and not frozen at zero.
    const anchoredFromFreshReset = ours.anchoredFromFreshReset || theirs.anchoredFromFreshReset;
    if (monotonicFraction < 1 && !frozenAtZero) {
        for (const [id, entry] of Object.entries(mergedLedger)) {
            if (entry.phase === 'plateau') {
                if (anchoredFromFreshReset) {
                    entry.phase = 'paired';
                } else {
                    delete mergedLedger[id];
                }
            }
        }
    }
    if (frozenAtZero) {
        for (const [id, entry] of Object.entries(mergedLedger)) {
            if (entry.phase !== 'paired') {
                delete mergedLedger[id];
            }
        }
    }

    const seenSet = new Set<string>([...ours.seenCallIds, ...theirs.seenCallIds]);
    const seenCallIds = [...seenSet].slice(-MAX_ACTIVE_SEEN_CALL_IDS);

    // Compute pairedBurnFraction & unattributedBurnFraction with exact conservation:
    // Proven paired burn on an active host (e.g. App) always supersedes unattributed burn
    // recorded by a concurrent idle sibling host (e.g. idle IDE) for the same quota drop.
    const totalDropFromAnchor = Math.max(0, normalizeZero(anchorFraction - monotonicFraction));
    const maxUnattributed = Math.max(ours.unattributedBurnFraction, theirs.unattributedBurnFraction);
    const maxPairedBurn = Math.max(ours.pairedCostUsd > 0 || ours.pricedCallCount > 0 || ours.unpricedCallCount > 0 ? ours.pairedBurnFraction : 0,
        theirs.pairedCostUsd > 0 || theirs.pricedCallCount > 0 || theirs.unpricedCallCount > 0 ? theirs.pairedBurnFraction : 0,
        ours.pairedBurnFraction,
        theirs.pairedBurnFraction);
    const conservedUnattributed = clamp01(Math.min(maxUnattributed, Math.max(0, totalDropFromAnchor - maxPairedBurn)));
    const mergedPairedBurn = clamp01(
        Math.max(
            maxPairedBurn,
            (ours.pairedCostUsd > 0 && theirs.pairedCostUsd > 0)
                ? Math.max(0, totalDropFromAnchor - conservedUnattributed)
                : maxPairedBurn,
        ),
    );

    const merged: QuotaCapActiveCycle = {
        resetEpoch: ours.resetEpoch !== null && theirs.resetEpoch !== null
            ? Math.max(ours.resetEpoch, theirs.resetEpoch)
            : (ours.resetEpoch ?? theirs.resetEpoch),
        startedAtMs: Math.min(ours.startedAtMs || theirs.startedAtMs, theirs.startedAtMs || ours.startedAtMs),
        lastObservedAtMs: Math.max(ours.lastObservedAtMs, theirs.lastObservedAtMs),
        lastLocalActivityAtMs: maxNullable(ours.lastLocalActivityAtMs, theirs.lastLocalActivityAtMs),
        lastPairedAtMs: maxNullable(ours.lastPairedAtMs, theirs.lastPairedAtMs),
        anchorFraction,
        monotonicFraction,
        anchoredFromFreshReset,
        postPlateauAnchored: ours.postPlateauAnchored || theirs.postPlateauAnchored,
        frozenAtZero,
        pairedCostUsd: Math.max(ours.pairedCostUsd, theirs.pairedCostUsd),
        pairedBurnFraction: mergedPairedBurn,
        unattributedBurnFraction: clamp01(Math.min(maxUnattributed, Math.max(0, totalDropFromAnchor - mergedPairedBurn))),
        offlineGapCount: Math.max(ours.offlineGapCount, theirs.offlineGapCount),
        overageIgnoredCostUsd: Math.max(ours.overageIgnoredCostUsd, theirs.overageIgnoredCostUsd),
        pricedCallCount: Math.max(ours.pricedCallCount, theirs.pricedCallCount),
        unpricedCallCount: Math.max(ours.unpricedCallCount, theirs.unpricedCallCount),
        inputTokens: Math.max(ours.inputTokens, theirs.inputTokens),
        outputTokens: Math.max(ours.outputTokens, theirs.outputTokens),
        cacheReadTokens: Math.max(ours.cacheReadTokens, theirs.cacheReadTokens),
        cacheCreationTokens: Math.max(ours.cacheCreationTokens, theirs.cacheCreationTokens),
        modelCosts: { ...ours.modelCosts, ...theirs.modelCosts },
        dominantModelHint: ours.lastObservedAtMs >= theirs.lastObservedAtMs
            ? (ours.dominantModelHint ?? theirs.dominantModelHint)
            : (theirs.dominantModelHint ?? ours.dominantModelHint),
        explicitCacheHitPct: ours.lastObservedAtMs >= theirs.lastObservedAtMs
            ? (ours.explicitCacheHitPct ?? theirs.explicitCacheHitPct)
            : (theirs.explicitCacheHitPct ?? ours.explicitCacheHitPct),
        explicitOutputSharePct: ours.lastObservedAtMs >= theirs.lastObservedAtMs
            ? (ours.explicitOutputSharePct ?? theirs.explicitOutputSharePct)
            : (theirs.explicitOutputSharePct ?? ours.explicitOutputSharePct),
        contaminated: ours.contaminated || theirs.contaminated,
        seenCallIds,
        ledgerEntries: mergedLedger,
        nextSeq: Math.max(ours.nextSeq, theirs.nextSeq),
    };

    if (Object.keys(mergedLedger).length > 0) {
        recomputeActiveAggregatesFromLedger(merged);
        compactLedgerIfNeeded(merged);
    }
    return merged;
}

function maxNullable(a: number | null, b: number | null): number | null {
    if (a === null) { return b; }
    if (b === null) { return a; }
    return Math.max(a, b);
}

function deepEqualJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Lossless, associative, idempotent 3-way merge for `QuotaCapPersistedState` across
 * concurrent Antigravity App Sidecar + Antigravity IDE processes sharing `state-v1.json`.
 */
export function mergeQuotaCapState3Way(
    base?: QuotaCapPersistedState | Record<string, unknown> | null,
    ours?: QuotaCapPersistedState | Record<string, unknown> | null,
    theirs?: QuotaCapPersistedState | Record<string, unknown> | null,
): QuotaCapPersistedState {
    const bState = base ? normalizePersistedState(base) : undefined;
    const oState = normalizePersistedState(ours);
    const tState = normalizePersistedState(theirs);

    const mergedSettled: Record<string, QuotaCapSettledCycle[]> = {};
    const mergedActive: Record<string, QuotaCapActiveCycle> = {};
    const extraSettledFromRollover: Record<string, QuotaCapSettledCycle[]> = {};

    // 1. Merge active cycles & auto-settle older-epoch cycles superseded by newer resetEpoch on peer host
    const activeKeys = new Set([
        ...Object.keys(bState?.activeCycles ?? {}),
        ...Object.keys(oState.activeCycles),
        ...Object.keys(tState.activeCycles),
    ]);

    for (const k of activeKeys) {
        const parsed = parseQuotaCapSeriesKey(k);
        if (!parsed) { continue; }
        const bAct = bState?.activeCycles[k];
        const oAct = oState.activeCycles[k];
        const tAct = tState.activeCycles[k];

        if (oAct && tAct) {
            if (sameEpochCycle(oAct, tAct)) {
                mergedActive[k] = mergeSameEpochActiveCycles(bAct, oAct, tAct);
            } else {
                const oEpoch = oAct.resetEpoch ?? oAct.startedAtMs;
                const tEpoch = tAct.resetEpoch ?? tAct.startedAtMs;
                const [older, newer] = oEpoch <= tEpoch ? [oAct, tAct] : [tAct, oAct];
                const autoSettled = buildSettledCycleFromActive(older, newer.startedAtMs || older.lastObservedAtMs);
                if (autoSettled) {
                    extraSettledFromRollover[k] = [...(extraSettledFromRollover[k] ?? []), autoSettled];
                }
                mergedActive[k] = cloneActiveCycle(newer);
            }
        } else if (oAct && !tAct) {
            if (bAct && deepEqualJson(bAct, oAct)) {
                // Explicitly settled/cleared by `theirs` while unchanged in `ours`
                continue;
            }
            mergedActive[k] = cloneActiveCycle(oAct);
        } else if (!oAct && tAct) {
            if (bAct && deepEqualJson(bAct, tAct)) {
                // Explicitly settled/cleared by `ours` while unchanged in `theirs`
                continue;
            }
            mergedActive[k] = cloneActiveCycle(tAct);
        }
    }

    // 2. Merge settled cycle histories (bounded to 30 `5h` / 16 `7d`, respecting explicit clear)
    const settledKeys = new Set([
        ...Object.keys(bState?.settledCycles ?? {}),
        ...Object.keys(oState.settledCycles),
        ...Object.keys(tState.settledCycles),
        ...Object.keys(extraSettledFromRollover),
    ]);

    for (const k of settledKeys) {
        const parsed = parseQuotaCapSeriesKey(k);
        if (!parsed) { continue; }
        const bList = bState?.settledCycles[k];
        const oList = oState.settledCycles[k];
        const tList = tState.settledCycles[k];
        const rolloverList = extraSettledFromRollover[k] ?? [];

        let combined: QuotaCapSettledCycle[] = [];
        if (bList && bList.length > 0) {
            const oCleared = !oList || oList.length === 0;
            const tCleared = !tList || tList.length === 0;
            if (oCleared && tList && deepEqualJson(bList, tList)) {
                combined = [...rolloverList];
            } else if (tCleared && oList && deepEqualJson(bList, oList)) {
                combined = [...rolloverList];
            } else {
                const bByEpoch = new Map(bList.map(c => [c.resetEpoch, c]));
                const oEpochs = new Set((oList ?? []).map(c => c.resetEpoch));
                const tEpochs = new Set((tList ?? []).map(c => c.resetEpoch));
                for (const c of oList ?? []) {
                    if (!tEpochs.has(c.resetEpoch) && bByEpoch.has(c.resetEpoch) && deepEqualJson(bByEpoch.get(c.resetEpoch), c)) {
                        continue;
                    }
                    combined.push(c);
                }
                for (const c of tList ?? []) {
                    if (!oEpochs.has(c.resetEpoch) && bByEpoch.has(c.resetEpoch) && deepEqualJson(bByEpoch.get(c.resetEpoch), c)) {
                        continue;
                    }
                    combined.push(c);
                }
                combined.push(...rolloverList);
            }
        } else {
            combined = [...(oList ?? []), ...(tList ?? []), ...rolloverList];
        }

        const bounded = mergeAndBoundSettledCycles(combined, parsed.window);
        if (bounded.length > 0) {
            mergedSettled[k] = bounded;
        }
    }

    // 3. Merge pinned baselines + unpin tombstones
    const mergedPinned: Record<string, PinnedQuotaCapBaseline> = {};
    const mergedTombstones: Record<string, number> = {};
    const pinKeys = new Set([
        ...Object.keys(bState?.pinnedBaselines ?? {}),
        ...Object.keys(oState.pinnedBaselines),
        ...Object.keys(tState.pinnedBaselines),
        ...Object.keys(oState.unpinnedTombstones ?? {}),
        ...Object.keys(tState.unpinnedTombstones ?? {}),
    ]);

    for (const k of pinKeys) {
        const parsed = parseQuotaCapSeriesKey(k);
        if (!parsed) { continue; }
        const bPin = bState?.pinnedBaselines[k];
        const oPin = oState.pinnedBaselines[k];
        const tPin = tState.pinnedBaselines[k];
        const oTomb = oState.unpinnedTombstones?.[k] ?? 0;
        const tTomb = tState.unpinnedTombstones?.[k] ?? 0;
        const maxTomb = Math.max(oTomb, tTomb);

        if (oPin && tPin) {
            const candidate = oPin.pinnedAtMs > tPin.pinnedAtMs
                ? oPin
                : (tPin.pinnedAtMs > oPin.pinnedAtMs
                    ? tPin
                    : (oPin.impliedCapUsd >= tPin.impliedCapUsd ? oPin : tPin));
            if (maxTomb > candidate.pinnedAtMs) {
                mergedTombstones[k] = maxTomb;
            } else {
                mergedPinned[k] = { ...candidate };
            }
        } else if (oPin && !tPin) {
            if (maxTomb >= oPin.pinnedAtMs || (bPin && deepEqualJson(bPin, oPin))) {
                if (maxTomb > 0) { mergedTombstones[k] = maxTomb; }
            } else {
                mergedPinned[k] = { ...oPin };
            }
        } else if (!oPin && tPin) {
            if (maxTomb >= tPin.pinnedAtMs || (bPin && deepEqualJson(bPin, tPin))) {
                if (maxTomb > 0) { mergedTombstones[k] = maxTomb; }
            } else {
                mergedPinned[k] = { ...tPin };
            }
        } else if (maxTomb > 0) {
            mergedTombstones[k] = maxTomb;
        }
    }

    return {
        version: QUOTA_CAP_SCHEMA_VERSION,
        activeCycles: mergedActive,
        settledCycles: mergedSettled,
        pinnedBaselines: mergedPinned,
        ...(Object.keys(mergedTombstones).length > 0 ? { unpinnedTombstones: mergedTombstones } : {}),
    };
}

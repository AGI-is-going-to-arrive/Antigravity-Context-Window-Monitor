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
import {
    EMPIRICAL_POOL_WEIGHTS,
    GEMINI_7D_TO_5H_RATIO,
    resolveModelPoolWeight,
    type ModelPoolWeightUnavailableReason,
    type ModelPricing,
    type OrchestratorPricingMode,
} from '../pricing-store';

// ─── Public Constants ────────────────────────────────────────────────────────

export const QUOTA_CAP_SCHEMA_VERSION = 1;

/** Minimum paired quota burn fraction (`1%`) required to emit a live-cycle preliminary cap. */
export const PRELIMINARY_BURN_THRESHOLD = 0.01;

/** Minimum paired quota burn fraction (`5%`) required for high-confidence `'calibrated'` status & history median. */
export const CALIBRATED_BURN_THRESHOLD = 0.05;

/** Observation gap (`2 hours`) beyond which pre-gap buffers are cleared and fraction watermark re-anchors. */
export const OFFLINE_GAP_MS = 2 * 60 * 60 * 1000;

/** Grace window (`10 minutes`) allowing 5h local call spend to pair with slightly delayed LS quota cache updates. */
export const LS_CACHE_LAG_GRACE_MS = 10 * 60 * 1000;
export const LS_CACHE_LAG_GRACE_5H_MS = LS_CACHE_LAG_GRACE_MS;

/** Extended grace window (`60 minutes`) for 7d weekly quota cache lag so light turns (<0.3% weekly burn) pair cleanly. */
export const LS_CACHE_LAG_GRACE_7D_MS = 60 * 60 * 1000;

/** Unhalved L1 model-share shift threshold (`0.15`) and IEEE-754 float tolerance (`1e-9` for exact `50/50 -> 57.5/42.5`). */
export const L1_MIX_SHIFT_THRESHOLD = 0.15;
export const L1_MIX_SHIFT_EPS = 1e-9;

export function resolveCacheLagGraceMs(window?: QuotaCapWindowInput | string | null): number {
    const clean = typeof window === 'string' ? window.trim().toLowerCase() : '';
    return clean === '7d' || clean === 'weekly' ? LS_CACHE_LAG_GRACE_7D_MS : LS_CACHE_LAG_GRACE_5H_MS;
}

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

/** Coarse liveness checkpoint cadence (`30m`) keeping 5s idle polls write-free while preventing false >2h offline gaps across restarts. */
export const LIVENESS_HEARTBEAT_INTERVAL_MS = 30 * 60 * 1000;

/** Maximum deduplicated call IDs retained on an in-progress active cycle. */
export const MAX_ACTIVE_SEEN_CALL_IDS = 10_000;

/** Maximum compact ledger entries retained on an in-progress active cycle for 3-way merge idempotency. */
const MAX_ACTIVE_LEDGER_ENTRIES = 500;

/** Maximum folded call/entry IDs retained across `__rollup__` compactions on an active cycle. */
const MAX_COMPACTED_CALL_IDS = 20_000;

/** Maximum call IDs & per-ID costs retained on a settled cycle for cross-host settlement merge. */
const MAX_SETTLED_CALL_IDS = MAX_COMPACTED_CALL_IDS;

/** Maximum valid ECMAScript `Date` epoch timestamp (`±8.64e15` ms). */
const MAX_VALID_DATE_EPOCH_MS = 8_640_000_000_000_000;

export const QUOTA_CAP_DISCLAIMER_EN =
    'Reference API-equivalent estimate only: derived from local public/custom token rates divided by observed quota fraction burn; empirical shared-pool weights (e.g. Carbon/Argon ~3x Neon, 7d ~4.000x 5h) are client-side calibrations rather than official Google published guarantees, and AI-credit (<= 0% overage) deduction multipliers remain unverified until an overage sample is observed — not an official dollar limit or actual bill.';

export const QUOTA_CAP_DISCLAIMER_ZH =
    '仅为 API 等效配额参考估值：按本地公开/自定义 Token 单价除以实测配额消耗比例推算；共享池经验折算权重（如 Carbon/Argon 约 3× Neon、7d 约 4.000× 5h）属于客户端实测校准而非 Google 官方公布承诺，且 AI 积分（<= 0% 超额）扣减倍率在观测到超额样本前仍属未验证状态，并非官方美元上限或实际账单。';

// ─── Core Types & Contracts ──────────────────────────────────────────────────

export type QuotaValuationBasis = 'actual_api_1x' | 'pool_baseline_weighted';
export type ActiveModelValuationUnavailableReason =
    | ModelPoolWeightUnavailableReason
    | 'insufficient_paired_burn'
    | 'custom_model_isolated';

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
    /** Per-model paired API 1x USD spend retained for pure-L1 mix-shift & pool-weighted cap valuation. */
    modelCosts?: Record<string, number>;
    /** Pool-baseline-weighted paired spend (`Σ w_m * cost_m`) across attributable intervals. */
    weightedPairedCostUsd?: number;
    /** Implied pool baseline capacity in Neon 1x equivalent USD (`weightedPairedCostUsd / pairedBurnFraction`). */
    impliedPoolBaselineCapUsd?: number;
    /** Normalized `[lowFrac, highFrac]` paired burn intervals for lossless cross-host disjoint merge. */
    pairedIntervals?: Array<[number, number]>;
    /** Deduplicated paired call/entry IDs retained for cross-host settlement deduplication. */
    callIds?: string[];
    /** Per-entry paired USD cost map for exact partial/disjoint cross-host settled merges. */
    callCosts?: Record<string, number>;
    /** True when `callIds`/`callCosts` exceeded retention cap or omitted older evicted calls. */
    callIdsTruncated?: boolean;
}

export interface QuotaCapCompactedCallMeta {
    costUsd: number;
    pricedCalls: number;
    unpricedCalls: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    timestampMs: number;
    dominantModel?: string;
    strictUnpriced?: boolean;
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
    /** Set when a buffered entry was explicitly downgraded mapped -> strict (`$0`, unpriced) so peer merges respect it (#53.9). */
    strictUnpriced?: boolean;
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
    /** Normalized `[lowFrac, highFrac]` quota intervals paired with local spend on this cycle. */
    pairedIntervals?: Array<[number, number]>;
    /** Normalized `[lowFrac, highFrac]` quota intervals attributed to offline/other-device/0%-freeze drops. */
    unattributedIntervals?: Array<[number, number]>;
    /** Deduplicated call/entry IDs folded into `ledgerEntries.__rollup__` so full-day replays never re-pair. */
    compactedCallIds?: string[];
    /** Per-ID folded metrics retained up to `MAX_COMPACTED_CALL_IDS` for exact cross-host `__rollup__` & settlement merges. */
    compactedCallMeta?: Record<string, QuotaCapCompactedCallMeta>;
    /** Highest `timestampMs` folded into `ledgerEntries.__rollup__`. */
    compactedMaxTimestampMs?: number;
    /** Strict eviction watermark (`minEvictedTs - 1`) set ONLY when IDs exceed `MAX_COMPACTED_CALL_IDS`. */
    evictedCallTimestampWatermarkMs?: number;
    /** Residual pre-upgrade paired burn outside `[monotonicFraction, anchorFraction]` (#R3.18b). */
    legacyPairedBurnFloor?: number;
    /** First observed fraction `< 1.0` after leaving a fresh-reset `1.0` plateau (#R3.18c). */
    firstPostPlateauFraction?: number;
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
    /** Unhalved L1 distance `Σ_m |s_{m,cur} - s_{m,base}|` when per-model spend breakdown is available. */
    modelMixL1Distance?: number | null;
    subjectCacheHitPct: number | null;
    baselineCacheHitPct: number | null;
    subjectDominantModel: string | null;
    baselineDominantModel: string | null;
    eligibleHistoryCount: number;
}

export interface QuotaCapProjectionOptions {
    /** Override current remaining fraction (`0..1`); defaults to active cycle's `monotonicFraction`. */
    remainingFraction?: number | null;
    /** Optional resetEpoch (ms) of `remainingFraction` override so stale pre-rollover readings are rejected (#R3.14). */
    resetEpoch?: number | null;
    quotaDirectionMode?: QuotaCapDirectionMode;
    valuationBasis?: QuotaValuationBasis;
    /** Active model ID / slug for `activeModelRemainingUsd = q_rem * C_pool / w_active`. */
    activeModel?: string | null;
    customPricing?: Record<string, ModelPricing>;
    orchestratorPricingMode?: OrchestratorPricingMode;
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
    valuationBasis: QuotaValuationBasis;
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
    /** Pool-weighted capacity (`C_pool` in Neon 1x equivalent USD; equals `impliedCapUsd` on 1x pools). */
    impliedPoolBaselineCapUsd: number | null;
    /** Pre-resolved empirical pool weight `w_active` for `options.activeModel` (`null` if unknown/strict-unpriced). */
    activeModelWeight: number | null;
    /** Active-model remaining API-equivalent USD (`q_rem * C_pool / w_active`, or `null` when unavailable). */
    activeModelRemainingUsd: number | null;
    activeModelUnavailableReason: ActiveModelValuationUnavailableReason | null;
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
    formattedPoolBaselineCap: string;
    formattedActiveModelRemaining: string;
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

function sanitizeValidTimestampMs(value: unknown, fallback = 0): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return fallback;
    }
    const rounded = Math.round(value);
    if (rounded <= 0 || rounded > MAX_VALID_DATE_EPOCH_MS) {
        return fallback;
    }
    return Number.isNaN(new Date(rounded).getTime()) ? fallback : rounded;
}

export function parsePositiveResetEpochMs(
    resetTime?: string | null,
    resetEpoch?: number | null,
): number | null {
    if (typeof resetEpoch === 'number' && Number.isFinite(resetEpoch) && resetEpoch > 0) {
        const validEpoch = sanitizeValidTimestampMs(resetEpoch, 0);
        return validEpoch > 0 ? validEpoch : null;
    }
    if (typeof resetTime !== 'string') {
        return null;
    }
    const trimmed = resetTime.trim();
    if (!trimmed || !STRICT_ISO_RESET_RE.test(trimmed)) {
        return null;
    }
    const parsed = Date.parse(trimmed);
    const validParsed = sanitizeValidTimestampMs(parsed, 0);
    return validParsed > 0 ? validParsed : null;
}

function clamp01(value: number): number {
    if (!Number.isFinite(value)) { return 0; }
    if (value <= 0) { return 0; }
    if (value >= 1) { return 1; }
    return value;
}

function mergeBurnIntervals(
    intervals: ReadonlyArray<readonly [number, number]>,
): Array<[number, number]> {
    const cleaned: Array<[number, number]> = [];
    for (const item of intervals) {
        if (!Array.isArray(item) || item.length < 2) { continue; }
        const a = item[0];
        const b = item[1];
        if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) {
            continue;
        }
        const lo = clamp01(Math.min(a, b));
        const hi = clamp01(Math.max(a, b));
        if (hi - lo > 1e-12) {
            cleaned.push([normalizeZero(lo), normalizeZero(hi)]);
        }
    }
    if (cleaned.length <= 1) {
        return cleaned;
    }
    cleaned.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const out: Array<[number, number]> = [cleaned[0]];
    for (let i = 1; i < cleaned.length; i++) {
        const cur = out[out.length - 1];
        const next = cleaned[i];
        if (next[0] <= cur[1] + 1e-12) {
            cur[1] = normalizeZero(Math.max(cur[1], next[1]));
        } else {
            out.push([next[0], next[1]]);
        }
    }
    return out;
}

function subtractBurnIntervals(
    source: ReadonlyArray<readonly [number, number]>,
    subtract: ReadonlyArray<readonly [number, number]>,
): Array<[number, number]> {
    let remaining = mergeBurnIntervals(source);
    const cuts = mergeBurnIntervals(subtract);
    if (remaining.length === 0 || cuts.length === 0) {
        return remaining;
    }
    for (const [cutLo, cutHi] of cuts) {
        const next: Array<[number, number]> = [];
        for (const [lo, hi] of remaining) {
            if (cutHi <= lo + 1e-12 || cutLo >= hi - 1e-12) {
                next.push([lo, hi]);
                continue;
            }
            if (cutLo > lo + 1e-12) {
                next.push([lo, normalizeZero(cutLo)]);
            }
            if (cutHi < hi - 1e-12) {
                next.push([normalizeZero(cutHi), hi]);
            }
        }
        remaining = next;
        if (remaining.length === 0) { break; }
    }
    return mergeBurnIntervals(remaining);
}

function sumBurnIntervals(intervals: ReadonlyArray<readonly [number, number]>): number {
    let sum = 0;
    for (const [lo, hi] of mergeBurnIntervals(intervals)) {
        if (hi > lo) {
            sum += hi - lo;
        }
    }
    return clamp01(normalizeZero(sum));
}

function normalizeBurnIntervalsField(raw: unknown): Array<[number, number]> | undefined {
    if (!Array.isArray(raw)) {
        return undefined;
    }
    const tuples: Array<[number, number]> = [];
    for (const item of raw) {
        if (Array.isArray(item) && item.length >= 2 && typeof item[0] === 'number' && typeof item[1] === 'number') {
            tuples.push([item[0], item[1]]);
        }
    }
    return mergeBurnIntervals(tuples);
}

function ensureLegacyBurnIntervalsSeeded(active: QuotaCapActiveCycle): void {
    if (active.pairedIntervals === undefined && active.pairedBurnFraction > 0) {
        active.pairedIntervals = resolveEffectivePairedIntervals(active);
    }
    if (active.pairedBurnFraction > 0) {
        const intervalSum = sumBurnIntervals(active.pairedIntervals ?? []);
        if (active.pairedBurnFraction > intervalSum + 1e-9) {
            active.legacyPairedBurnFloor = clamp01(normalizeZero(
                Math.max(active.legacyPairedBurnFloor ?? 0, active.pairedBurnFraction),
            ));
        }
    }
    if (active.unattributedIntervals === undefined && active.unattributedBurnFraction > 0) {
        active.unattributedIntervals = resolveEffectiveUnattributedIntervals(active, active.pairedIntervals ?? []);
    }
}

function resolveEffectivePairedIntervals(cycle: QuotaCapActiveCycle): Array<[number, number]> {
    if (cycle.pairedIntervals !== undefined) {
        return mergeBurnIntervals(cycle.pairedIntervals);
    }
    if (cycle.pairedBurnFraction > 0) {
        const hi = clamp01(cycle.anchorFraction);
        const lo = clamp01(Math.max(cycle.monotonicFraction, hi - cycle.pairedBurnFraction));
        if (hi - lo > 1e-12) {
            return [[lo, hi]];
        }
    }
    return [];
}

function resolveEffectiveUnattributedIntervals(
    cycle: QuotaCapActiveCycle,
    effectivePaired: ReadonlyArray<readonly [number, number]>,
): Array<[number, number]> {
    if (cycle.unattributedIntervals !== undefined) {
        return mergeBurnIntervals(cycle.unattributedIntervals);
    }
    if (cycle.unattributedBurnFraction > 0 && cycle.anchorFraction > cycle.monotonicFraction) {
        const available = subtractBurnIntervals(
            [[clamp01(cycle.monotonicFraction), clamp01(cycle.anchorFraction)]],
            effectivePaired,
        );
        let needed = clamp01(cycle.unattributedBurnFraction);
        const seeded: Array<[number, number]> = [];
        for (const [lo, hi] of available) {
            if (needed <= 1e-12) { break; }
            const span = hi - lo;
            if (span <= needed + 1e-12) {
                seeded.push([lo, hi]);
                needed = Math.max(0, needed - span);
            } else {
                seeded.push([lo, clamp01(lo + needed)]);
                needed = 0;
            }
        }
        return mergeBurnIntervals(seeded);
    }
    return [];
}

function appendPairedBurnInterval(active: QuotaCapActiveCycle, fromFrac: number, toFrac: number): void {
    ensureLegacyBurnIntervalsSeeded(active);
    const lo = clamp01(Math.min(fromFrac, toFrac));
    const hi = clamp01(Math.max(fromFrac, toFrac));
    if (hi - lo <= 1e-12) { return; }
    active.pairedIntervals = mergeBurnIntervals([...(active.pairedIntervals ?? []), [lo, hi]]);
}

function appendUnattributedBurnInterval(active: QuotaCapActiveCycle, fromFrac: number, toFrac: number): void {
    ensureLegacyBurnIntervalsSeeded(active);
    const lo = clamp01(Math.min(fromFrac, toFrac));
    const hi = clamp01(Math.max(fromFrac, toFrac));
    if (hi - lo <= 1e-12) { return; }
    active.unattributedIntervals = mergeBurnIntervals([...(active.unattributedIntervals ?? []), [lo, hi]]);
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

// A settled cycle can retain hundreds of paired rows across many idle
// polls. Only insertLedgerEntries can add a pending row to a live cycle.
// Restored cycles are new objects, so their first poll always inspects them.
const noPending = new WeakSet<QuotaCapActiveCycle>();

function clearLedgerPhase(
    active: QuotaCapActiveCycle, phase: 'pending' | 'plateau', nowMs?: number, graceMs = LS_CACHE_LAG_GRACE_MS,
): boolean {
    if (phase === 'pending' && noPending.has(active)) { return false; }
    let removed = false;
    let pending = false;
    for (const id of Object.keys(active.ledgerEntries)) {
        const entry = active.ledgerEntries[id];
        if (entry.phase !== phase) { continue; }
        if (nowMs === undefined || nowMs - entry.timestampMs > graceMs) {
            delete active.ledgerEntries[id];
            removed = true;
        } else {
            pending = true;
        }
    }
    if (phase === 'pending' && !pending) { noPending.add(active); }
    return removed;
}

function promoteLedgerPhaseToPaired(active: QuotaCapActiveCycle, phase: 'pending' | 'plateau'): void {
    for (const entry of Object.values(active.ledgerEntries)) {
        if (entry.phase === phase) {
            entry.phase = 'paired';
        }
    }
}

function normalizeFoldedEntryKey(entryKey: string): string {
    return entryKey.startsWith('call:') ? entryKey.slice(5) : entryKey;
}

function applyMonotonicDeltaToCompactedCall(
    rollup: QuotaCapLedgerEntry | undefined,
    metaMap: Record<string, QuotaCapCompactedCallMeta> | undefined,
    callId: string,
    cand: {
        costUsd: number;
        pricedCalls: number;
        unpricedCalls: number;
        inputTokens: number;
        outputTokens: number;
        cacheReadTokens: number;
        cacheCreationTokens: number;
        timestampMs: number;
        dominantModel?: string | null;
    },
): boolean {
    if (!rollup || !metaMap) { return false; }
    const prev = metaMap[callId];
    if (!prev) { return false; }
    const dCost = Math.max(0, normalizeZero(cand.costUsd - prev.costUsd));
    const dIn = Math.max(0, cand.inputTokens - prev.inputTokens);
    const dOut = Math.max(0, cand.outputTokens - prev.outputTokens);
    const dCr = Math.max(0, cand.cacheReadTokens - prev.cacheReadTokens);
    const dCw = Math.max(0, cand.cacheCreationTokens - prev.cacheCreationTokens);
    const upgradeUnpriced = prev.pricedCalls === 0 && cand.pricedCalls > 0;
    if (dCost <= 0 && dIn <= 0 && dOut <= 0 && dCr <= 0 && dCw <= 0 && !upgradeUnpriced && cand.timestampMs <= prev.timestampMs) {
        return false;
    }
    prev.costUsd = Math.max(prev.costUsd, normalizeZero(cand.costUsd));
    prev.inputTokens = Math.max(prev.inputTokens, cand.inputTokens);
    prev.outputTokens = Math.max(prev.outputTokens, cand.outputTokens);
    prev.cacheReadTokens = Math.max(prev.cacheReadTokens, cand.cacheReadTokens);
    prev.cacheCreationTokens = Math.max(prev.cacheCreationTokens, cand.cacheCreationTokens);
    prev.timestampMs = Math.max(prev.timestampMs, cand.timestampMs);
    if (upgradeUnpriced) {
        prev.pricedCalls = cand.pricedCalls;
        prev.unpricedCalls = 0;
        delete prev.strictUnpriced;
    }
    if (cand.dominantModel) {
        prev.dominantModel = cand.dominantModel;
    }

    rollup.costUsd = normalizeZero(rollup.costUsd + dCost);
    rollup.inputTokens += dIn;
    rollup.outputTokens += dOut;
    rollup.cacheReadTokens += dCr;
    rollup.cacheCreationTokens += dCw;
    rollup.timestampMs = Math.max(rollup.timestampMs, prev.timestampMs);
    if (upgradeUnpriced) {
        rollup.pricedCalls += cand.pricedCalls;
        rollup.unpricedCalls = Math.max(0, rollup.unpricedCalls - 1);
    }
    const modelKey = cand.dominantModel ?? prev.dominantModel;
    if (modelKey && dCost > 0) {
        rollup.modelCosts = rollup.modelCosts ?? {};
        rollup.modelCosts[modelKey] = normalizeZero((rollup.modelCosts[modelKey] ?? 0) + dCost);
        rollup.dominantModel = modelKey;
    }
    return true;
}

function resolveStrictUnpriced3Way(baseStrict: boolean, oStrict: boolean, tStrict: boolean): boolean {
    if (oStrict === tStrict) { return oStrict; }
    return !baseStrict;
}

function downgradeCompactedCallToStrictUnpriced(
    rollup: QuotaCapLedgerEntry | undefined,
    metaMap: Record<string, QuotaCapCompactedCallMeta> | undefined,
    callId: string,
): boolean {
    if (!rollup || !metaMap) { return false; }
    const prev = metaMap[callId];
    if (!prev || prev.strictUnpriced) { return false; }
    const removedCost = Math.max(0, prev.costUsd);
    const removedPriced = prev.pricedCalls;
    prev.costUsd = 0;
    prev.pricedCalls = 0;
    prev.unpricedCalls = Math.max(1, prev.unpricedCalls || removedPriced);
    prev.strictUnpriced = true;
    rollup.costUsd = normalizeZero(Math.max(0, rollup.costUsd - removedCost));
    if (removedPriced > 0) {
        rollup.pricedCalls = Math.max(0, rollup.pricedCalls - removedPriced);
        rollup.unpricedCalls += 1;
    }
    const modelDecrement = removedCost > 0 ? removedCost : (removedPriced > 0 ? 1e-6 : 0);
    if (prev.dominantModel && modelDecrement > 0 && rollup.modelCosts?.[prev.dominantModel] !== undefined) {
        const nextModelCost = normalizeZero(Math.max(0, rollup.modelCosts[prev.dominantModel] - modelDecrement));
        if (nextModelCost > 0) {
            rollup.modelCosts[prev.dominantModel] = nextModelCost;
        } else {
            delete rollup.modelCosts[prev.dominantModel];
        }
    }
    return true;
}

function recordCompactedEntries(
    active: QuotaCapActiveCycle,
    foldedEntries: ReadonlyArray<{ key: string; entry: QuotaCapLedgerEntry }>,
    maxFoldedTs: number,
): void {
    if (foldedEntries.length === 0) { return; }
    const existing = active.compactedCallIds ?? [];
    const set = new Set<string>(existing);
    const metaMap: Record<string, QuotaCapCompactedCallMeta> = { ...(active.compactedCallMeta ?? {}) };
    for (const { key, entry } of foldedEntries) {
        const clean = normalizeFoldedEntryKey(key).trim();
        if (!clean) { continue; }
        set.add(clean);
        metaMap[clean] = {
            costUsd: normalizeZero(entry.costUsd),
            pricedCalls: entry.pricedCalls,
            unpricedCalls: entry.unpricedCalls,
            inputTokens: entry.inputTokens,
            outputTokens: entry.outputTokens,
            cacheReadTokens: entry.cacheReadTokens,
            cacheCreationTokens: entry.cacheCreationTokens,
            timestampMs: entry.timestampMs,
            ...(entry.dominantModel ? { dominantModel: entry.dominantModel } : {}),
            ...(entry.strictUnpriced ? { strictUnpriced: true } : {}),
        };
    }
    let next = [...set];
    if (maxFoldedTs > 0) {
        active.compactedMaxTimestampMs = Math.max(active.compactedMaxTimestampMs ?? 0, maxFoldedTs);
    }
    if (next.length > MAX_COMPACTED_CALL_IDS) {
        const excess = next.length - MAX_COMPACTED_CALL_IDS;
        const evicted = next.slice(0, excess);
        next = next.slice(excess);
        let minEvictedTs = Infinity;
        for (const evId of evicted) {
            const evTs = metaMap[evId]?.timestampMs ?? 0;
            if (evTs > 0 && evTs < minEvictedTs) {
                minEvictedTs = evTs;
            }
            delete metaMap[evId];
        }
        if (Number.isFinite(minEvictedTs) && minEvictedTs > 1) {
            // Advance watermark strictly to `minEvictedTs - 1` so out-of-order or equal-ms surviving/unseen
            // sibling calls are NEVER dropped (#39.13 / #R3.18a).
            active.evictedCallTimestampWatermarkMs = Math.max(
                active.evictedCallTimestampWatermarkMs ?? 0,
                minEvictedTs - 1,
            );
        }
    }
    active.compactedCallIds = next;
    if (Object.keys(metaMap).length > 0) {
        active.compactedCallMeta = metaMap;
    }
}

function compactLedgerIfNeeded(active: QuotaCapActiveCycle): void {
    const keys = Object.keys(active.ledgerEntries);
    if (keys.length <= MAX_ACTIVE_LEDGER_ENTRIES) {
        return;
    }
    const pairedKeys = keys
        .filter(k => active.ledgerEntries[k]?.phase === 'paired' && k !== '__rollup__')
        .sort((a, b) => (active.ledgerEntries[a].timestampMs - active.ledgerEntries[b].timestampMs) || a.localeCompare(b));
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
    let maxFoldedTs = 0;
    const foldedRecords: Array<{ key: string; entry: QuotaCapLedgerEntry }> = [];
    for (const k of toFold) {
        const e = active.ledgerEntries[k];
        foldedRecords.push({ key: k, entry: e });
        maxFoldedTs = Math.max(maxFoldedTs, e.timestampMs);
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
    recordCompactedEntries(active, foldedRecords, maxFoldedTs);
}

function appendSeenCallId(
    active: QuotaCapActiveCycle,
    callId: string,
    seenLookup?: Set<string>,
): boolean {
    const clean = callId.trim();
    if (!clean) {
        return false;
    }
    if (seenLookup ? seenLookup.has(clean) : active.seenCallIds.includes(clean)) {
        return false;
    }
    active.seenCallIds.push(clean);
    seenLookup?.add(clean);
    if (active.seenCallIds.length > MAX_ACTIVE_SEEN_CALL_IDS) {
        // Do NOT advance `evictedCallTimestampWatermarkMs` to the NEW incoming call's timestamp!
        // Compacted paired calls remain protected by `compactedCallIds` (20,000 cap).
        active.seenCallIds.splice(0, active.seenCallIds.length - MAX_ACTIVE_SEEN_CALL_IDS);
    }
    return true;
}

function collectSettledCallMetadata(active: QuotaCapActiveCycle): {
    pairedIntervals?: Array<[number, number]>;
    callIds?: string[];
    callCosts?: Record<string, number>;
    callIdsTruncated?: boolean;
} {
    ensureLegacyBurnIntervalsSeeded(active);
    const pairedIntervals = active.pairedIntervals && active.pairedIntervals.length > 0
        ? mergeBurnIntervals(active.pairedIntervals)
        : undefined;
    const callIdsSet = new Set<string>();
    const callCosts: Record<string, number> = {};
    let truncated = active.evictedCallTimestampWatermarkMs !== undefined;
    const compactedIds = active.compactedCallIds ?? [];
    const compactedMeta = active.compactedCallMeta ?? {};
    let allCompactedHaveMeta = true;
    for (const id of compactedIds) {
        if (!id) { continue; }
        callIdsSet.add(id);
        const meta = compactedMeta[id];
        if (meta && typeof meta.costUsd === 'number' && Number.isFinite(meta.costUsd) && meta.costUsd >= 0) {
            callCosts[id] = normalizeZero(meta.costUsd);
        } else {
            allCompactedHaveMeta = false;
        }
    }
    for (const [entryKey, entry] of Object.entries(active.ledgerEntries)) {
        if (entry.phase !== 'paired') { continue; }
        if (entryKey === '__rollup__') {
            if (entry.costUsd > 0 && (!allCompactedHaveMeta || compactedIds.length === 0)) {
                callCosts.__rollup__ = normalizeZero(entry.costUsd);
                truncated = true;
            }
            continue;
        }
        const normId = normalizeFoldedEntryKey(entryKey);
        if (normId) {
            callIdsSet.add(normId);
            callCosts[normId] = normalizeZero(entry.costUsd);
        }
    }
    const fullIds = [...callIdsSet];
    if (fullIds.length > MAX_SETTLED_CALL_IDS) {
        truncated = true;
    }
    const callIds = fullIds.slice(-MAX_SETTLED_CALL_IDS);
    if (Object.keys(callCosts).length > MAX_SETTLED_CALL_IDS) {
        const keep = new Set(callIds);
        for (const k of Object.keys(callCosts)) {
            if (k !== '__rollup__' && !keep.has(k)) {
                delete callCosts[k];
            }
        }
        truncated = true;
    }
    const includePairedIntervals = Boolean(
        pairedIntervals && pairedIntervals.length > 0 && !(active.legacyPairedBurnFloor && active.legacyPairedBurnFloor > 1e-9),
    );
    return {
        ...(includePairedIntervals ? { pairedIntervals } : {}),
        ...(callIds.length > 0 ? { callIds } : {}),
        ...(Object.keys(callCosts).length > 0 ? { callCosts } : {}),
        ...(truncated ? { callIdsTruncated: true } : {}),
    };
}

function computeWeightedPoolCostFromModelMap(
    modelCosts: Readonly<Record<string, number>> | undefined,
    fallbackCostUsd: number,
    dominantModel: string | null | undefined,
    options?: {
        customPricing?: Record<string, ModelPricing>;
        orchestratorPricingMode?: OrchestratorPricingMode;
    },
): {
    weightedCostUsd: number | null;
    attributableRawCostUsd: number;
    hasUnattributableModel: boolean;
} {
    const entries = modelCosts ? Object.entries(modelCosts).filter(([, c]) => Number.isFinite(c) && c > 0) : [];
    if (entries.length > 0) {
        let weightedSum = 0;
        let attributableSum = 0;
        let hasUnattributable = false;
        for (const [m, rawCost] of entries) {
            const res = resolveModelPoolWeight(m, {
                custom: options?.customPricing,
                orchestratorPricingMode: options?.orchestratorPricingMode,
            });
            if (res.weight !== null && res.weight > 0) {
                weightedSum += rawCost * res.weight;
                attributableSum += rawCost;
            } else {
                hasUnattributable = true;
            }
        }
        return {
            weightedCostUsd: attributableSum > 0 && !hasUnattributable ? normalizeZero(weightedSum) : null,
            attributableRawCostUsd: normalizeZero(attributableSum),
            hasUnattributableModel: hasUnattributable,
        };
    }

    if (fallbackCostUsd > 0) {
        if (dominantModel) {
            const res = resolveModelPoolWeight(dominantModel, {
                custom: options?.customPricing,
                orchestratorPricingMode: options?.orchestratorPricingMode,
            });
            if (res.weight !== null && res.weight > 0) {
                return {
                    weightedCostUsd: normalizeZero(fallbackCostUsd * res.weight),
                    attributableRawCostUsd: normalizeZero(fallbackCostUsd),
                    hasUnattributableModel: false,
                };
            }
            return {
                weightedCostUsd: null,
                attributableRawCostUsd: 0,
                hasUnattributableModel: true,
            };
        }
        // Raw costUsdDelta observation without per-model breakdown defaults to 1.0x baseline unit
        return {
            weightedCostUsd: normalizeZero(fallbackCostUsd),
            attributableRawCostUsd: normalizeZero(fallbackCostUsd),
            hasUnattributableModel: false,
        };
    }

    return {
        weightedCostUsd: null,
        attributableRawCostUsd: 0,
        hasUnattributableModel: false,
    };
}

function canonicalizeModelShareKey(rawModel: string): string {
    const res = resolveModelPoolWeight(rawModel);
    return res.baseKey || res.resolvedModelId.toLowerCase() || rawModel.trim().toLowerCase();
}

/**
 * Compute unhalved L1 distance `Σ_m |s_{m,cur} - s_{m,base}|` across canonicalized model cost shares.
 * Returns `null` when either side lacks positive per-model cost totals.
 */
export function computeModelShareL1Distance(
    subjectCosts: Readonly<Record<string, number>> | undefined,
    baselineCosts: Readonly<Record<string, number>> | undefined,
): number | null {
    if (!subjectCosts || !baselineCosts) { return null; }
    const normMap = (src: Readonly<Record<string, number>>): { map: Map<string, number>; sum: number } => {
        const map = new Map<string, number>();
        let sum = 0;
        for (const [m, c] of Object.entries(src)) {
            if (!m || typeof c !== 'number' || !Number.isFinite(c) || c <= 0) { continue; }
            const k = canonicalizeModelShareKey(m);
            map.set(k, (map.get(k) ?? 0) + c);
            sum += c;
        }
        return { map, sum };
    };
    const sub = normMap(subjectCosts);
    const base = normMap(baselineCosts);
    if (sub.sum <= 0 || base.sum <= 0) { return null; }

    const allKeys = new Set<string>([...sub.map.keys(), ...base.map.keys()]);
    let l1 = 0;
    for (const k of allKeys) {
        const sCur = (sub.map.get(k) ?? 0) / sub.sum;
        const sBase = (base.map.get(k) ?? 0) / base.sum;
        l1 += Math.abs(sCur - sBase);
    }
    return l1;
}

function cloneModelCostsRecord(raw: Readonly<Record<string, number>> | undefined): Record<string, number> | undefined {
    if (!raw) { return undefined; }
    const out: Record<string, number> = {};
    for (const [m, c] of Object.entries(raw)) {
        if (m && typeof c === 'number' && Number.isFinite(c) && c > 0) {
            out[m] = normalizeZero(c);
        }
    }
    return Object.keys(out).length > 0 ? out : undefined;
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
    const safeSettledAt = sanitizeValidTimestampMs(
        settledAtMs,
        sanitizeValidTimestampMs(active.lastObservedAtMs, sanitizeValidTimestampMs(active.startedAtMs, Date.now())),
    );
    const safeResetEpoch = sanitizeValidTimestampMs(active.resetEpoch, safeSettledAt);
    if (safeResetEpoch <= 0) {
        return null;
    }
    const mix = computeCycleMixMetrics(active);
    const confidence: 'preliminary' | 'calibrated' =
        active.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD ? 'calibrated' : 'preliminary';
    const meta = collectSettledCallMetadata(active);
    const modelCosts = cloneModelCostsRecord(active.modelCosts);
    const weightedInfo = computeWeightedPoolCostFromModelMap(modelCosts, active.pairedCostUsd, mix.dominantModel);
    const weightedPairedCostUsd = weightedInfo.weightedCostUsd ?? undefined;
    const impliedPoolBaselineCapUsd = weightedPairedCostUsd !== undefined && active.pairedBurnFraction > 0
        ? normalizeZero(weightedPairedCostUsd / active.pairedBurnFraction)
        : undefined;
    return {
        resetEpoch: safeResetEpoch,
        settledAtMs: safeSettledAt,
        pairedCostUsd: normalizeZero(active.pairedCostUsd),
        pairedBurnFraction: normalizeZero(active.pairedBurnFraction),
        impliedCapUsd,
        confidence,
        cacheHitPct: mix.cacheHitPct,
        outputSharePct: mix.outputSharePct,
        dominantModel: mix.dominantModel,
        contaminated: active.contaminated,
        ...(modelCosts ? { modelCosts } : {}),
        ...(weightedPairedCostUsd !== undefined ? { weightedPairedCostUsd } : {}),
        ...(impliedPoolBaselineCapUsd !== undefined ? { impliedPoolBaselineCapUsd } : {}),
        ...meta,
    };
}

function getHistoryLimitForWindow(window: QuotaCapWindow): number {
    return window === '7d' ? MAX_7D_CYCLE_HISTORY : MAX_5H_CYCLE_HISTORY;
}

const LEGACY_MAX_SETTLED_CALL_IDS = 2_000;

function mergeTwoSameEpochSettledCycles(
    prev: QuotaCapSettledCycle,
    cand: QuotaCapSettledCycle,
): QuotaCapSettledCycle {
    if (JSON.stringify(prev) === JSON.stringify(cand)) {
        return cloneSettledCycle(prev);
    }
    const prevIntervals = prev.pairedIntervals && prev.pairedIntervals.length > 0 ? prev.pairedIntervals : null;
    const candIntervals = cand.pairedIntervals && cand.pairedIntervals.length > 0 ? cand.pairedIntervals : null;
    const prevIds = prev.callIds && prev.callIds.length > 0 ? prev.callIds : null;
    const candIds = cand.callIds && cand.callIds.length > 0 ? cand.callIds : null;

    const prevTruncated = Boolean(prev.callIdsTruncated);
    const candTruncated = Boolean(cand.callIdsTruncated);

    if (prevIntervals && candIntervals && prevIds && candIds) {
        const unionIntervals = mergeBurnIntervals([...prevIntervals, ...candIntervals]);
        const unionBurn = sumBurnIntervals(unionIntervals);
        const prevSet = new Set(prevIds);
        const candSet = new Set(candIds);
        const allIds = [...new Set([...prevIds, ...candIds])];
        const prevHasFullCosts = Boolean(prev.callCosts && !prev.callCosts.__rollup__);
        const candHasFullCosts = Boolean(cand.callCosts && !cand.callCosts.__rollup__);
        const prevUntruncatedGuaranteed = !prevTruncated && (prevHasFullCosts || prevIds.length < LEGACY_MAX_SETTLED_CALL_IDS);
        const candUntruncatedGuaranteed = !candTruncated && (candHasFullCosts || candIds.length < LEGACY_MAX_SETTLED_CALL_IDS);
        const bothUntruncatedGuaranteed = prevUntruncatedGuaranteed && candUntruncatedGuaranteed;
        const strictlyDisjoint = bothUntruncatedGuaranteed && prevIds.every(id => !candSet.has(id));

        let mergedCostUsd: number | null = null;
        let mergedCosts: Record<string, number> | undefined;
        let mergedTruncated = prevTruncated || candTruncated || !bothUntruncatedGuaranteed || allIds.length > MAX_SETTLED_CALL_IDS;
        if (
            !prevTruncated
            && !candTruncated
            && prevHasFullCosts
            && candHasFullCosts
            && prev.callCosts
            && cand.callCosts
        ) {
            mergedCosts = {};
            let sum = 0;
            const retainedIds = allIds.slice(-MAX_SETTLED_CALL_IDS);
            const retainedSet = new Set(retainedIds);
            for (const id of allIds) {
                const c = Math.max(prev.callCosts[id] ?? 0, cand.callCosts[id] ?? 0);
                if (retainedSet.has(id)) {
                    mergedCosts[id] = normalizeZero(c);
                } else {
                    mergedTruncated = true;
                }
                sum += c;
            }
            mergedCostUsd = normalizeZero(sum);
        } else if (strictlyDisjoint) {
            mergedCostUsd = normalizeZero(prev.pairedCostUsd + cand.pairedCostUsd);
        } else if (bothUntruncatedGuaranteed && prevIds.every(id => candSet.has(id))) {
            mergedCostUsd = normalizeZero(cand.pairedCostUsd);
            mergedCosts = cand.callCosts ? { ...cand.callCosts } : undefined;
        } else if (bothUntruncatedGuaranteed && candIds.every(id => prevSet.has(id))) {
            mergedCostUsd = normalizeZero(prev.pairedCostUsd);
            mergedCosts = prev.callCosts ? { ...prev.callCosts } : undefined;
        }

        if (mergedCostUsd !== null && mergedCostUsd > 0 && unionBurn >= PRELIMINARY_BURN_THRESHOLD) {
            const impliedCapUsd = normalizeZero(mergedCostUsd / unionBurn);
            if (Number.isFinite(impliedCapUsd) && impliedCapUsd > 0) {
                const primary = cand.pairedCostUsd >= prev.pairedCostUsd ? cand : prev;
                const secondary = primary === cand ? prev : cand;
                return cloneSettledCycle({
                    resetEpoch: Math.max(prev.resetEpoch, cand.resetEpoch),
                    settledAtMs: Math.max(prev.settledAtMs, cand.settledAtMs),
                    pairedCostUsd: mergedCostUsd,
                    pairedBurnFraction: unionBurn,
                    impliedCapUsd,
                    confidence: unionBurn >= CALIBRATED_BURN_THRESHOLD ? 'calibrated' : 'preliminary',
                    cacheHitPct: primary.cacheHitPct ?? secondary.cacheHitPct,
                    outputSharePct: primary.outputSharePct ?? secondary.outputSharePct,
                    dominantModel: primary.dominantModel ?? secondary.dominantModel,
                    contaminated: prev.contaminated || cand.contaminated,
                    pairedIntervals: unionIntervals,
                    callIds: allIds.slice(-MAX_SETTLED_CALL_IDS),
                    ...(mergedCosts ? { callCosts: mergedCosts } : {}),
                    ...(mergedTruncated ? { callIdsTruncated: true } : {}),
                });
            }
        }
    }

    const preferCandidate =
        cand.pairedBurnFraction > prev.pairedBurnFraction
        || (cand.pairedBurnFraction === prev.pairedBurnFraction && cand.pairedCostUsd > prev.pairedCostUsd)
        || (cand.pairedBurnFraction === prev.pairedBurnFraction
            && cand.pairedCostUsd === prev.pairedCostUsd
            && cand.settledAtMs > prev.settledAtMs);
    return cloneSettledCycle(preferCandidate ? cand : prev);
}

function mergeAndBoundSettledCycles(
    cycles: readonly QuotaCapSettledCycle[],
    window: QuotaCapWindow,
): QuotaCapSettledCycle[] {
    const byEpoch = new Map<number, QuotaCapSettledCycle>();
    for (const c of cycles) {
        if (!c) { continue; }
        const safeEpoch = sanitizeValidTimestampMs(c.resetEpoch, 0);
        const safeSettledAt = sanitizeValidTimestampMs(c.settledAtMs, safeEpoch);
        if (
            safeEpoch <= 0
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
        const normalizedCand: QuotaCapSettledCycle = {
            ...c,
            resetEpoch: safeEpoch,
            settledAtMs: safeSettledAt,
        };
        let matchedKey: number | null = byEpoch.has(safeEpoch) ? safeEpoch : null;
        if (matchedKey === null) {
            for (const existingEpoch of byEpoch.keys()) {
                if (Math.abs(existingEpoch - safeEpoch) <= RESET_EPOCH_JITTER_TOLERANCE_MS) {
                    matchedKey = existingEpoch;
                    break;
                }
            }
        }
        if (matchedKey === null) {
            byEpoch.set(safeEpoch, cloneSettledCycle(normalizedCand));
            continue;
        }
        const prev = byEpoch.get(matchedKey)!;
        const merged = mergeTwoSameEpochSettledCycles(prev, normalizedCand);
        if (merged.resetEpoch !== matchedKey) {
            byEpoch.delete(matchedKey);
        }
        byEpoch.set(merged.resetEpoch, merged);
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
    modelCosts?: Readonly<Record<string, number>>;
    weightedPairedCostUsd?: number;
    impliedPoolBaselineCapUsd?: number;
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
    const aggregatedBaselineModelCosts: Record<string, number> = {};
    for (const cyc of recentPool) {
        if (!cyc.modelCosts) { continue; }
        for (const [m, cost] of Object.entries(cyc.modelCosts)) {
            if (m && Number.isFinite(cost) && cost > 0) {
                aggregatedBaselineModelCosts[m] = (aggregatedBaselineModelCosts[m] ?? 0) + cost;
            }
        }
    }

    return buildComparisonResult({
        subject,
        baselineCapUsd,
        baselineSource: 'rolling_median',
        baselineCacheHitPct,
        baselineDominantModel,
        baselineModelCosts: Object.keys(aggregatedBaselineModelCosts).length > 0 ? aggregatedBaselineModelCosts : undefined,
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
    baselineModelCosts?: Readonly<Record<string, number>>;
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
    const l1Distance = computeModelShareL1Distance(args.subject.modelCosts, args.baselineModelCosts);

    if (Math.abs(deltaPct) < args.changeThreshold - L1_MIX_SHIFT_EPS) {
        return {
            deltaUsd,
            deltaPct,
            baselineCapUsd,
            subjectCapUsd,
            baselineSource: args.baselineSource,
            status: 'stable',
            ...(l1Distance !== null ? { modelMixL1Distance: l1Distance } : {}),
            subjectCacheHitPct: subjectCache,
            baselineCacheHitPct: args.baselineCacheHitPct,
            subjectDominantModel: subjectModel,
            baselineDominantModel: args.baselineDominantModel,
            eligibleHistoryCount: args.eligibleHistoryCount,
        };
    }

    // Workload mix attribution check BEFORE declaring quota shrinkage / expansion:
    // 1. When per-model spend breakdown exists on both subject & baseline, enforce float-tolerant
    //    unhalved L1 share distance `L1 >= 0.15 - 1e-9` (`0.149` -> normal, exact `0.15` & `0.151` -> mix_shift_likely)!
    if (l1Distance !== null) {
        if (l1Distance >= L1_MIX_SHIFT_THRESHOLD - L1_MIX_SHIFT_EPS) {
            return {
                deltaUsd,
                deltaPct,
                baselineCapUsd,
                subjectCapUsd,
                baselineSource: args.baselineSource,
                status: 'mix_shift_likely',
                mixNoteReason: 'model_shift',
                modelMixL1Distance: l1Distance,
                subjectCacheHitPct: subjectCache,
                baselineCacheHitPct: args.baselineCacheHitPct,
                subjectDominantModel: subjectModel,
                baselineDominantModel: args.baselineDominantModel,
                eligibleHistoryCount: args.eligibleHistoryCount,
            };
        }
    } else if (
        subjectModel
        && args.baselineDominantModel
        && canonicalizeModelShareKey(subjectModel) !== canonicalizeModelShareKey(args.baselineDominantModel)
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
    stateMutated: boolean;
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
        pairedIntervals: [],
        unattributedIntervals: [],
    };
}

type QuotaSignatureParts = [string[], string[], string[], [string, number][]];

export class QuotaCapEstimator {
    // Only changes that can affect serialize() advance this counter. Runtime
    // liveness alone is folded in at the existing heartbeat or at shutdown.
    private persistenceRevision = 0;
    get revision(): number { return this.persistenceRevision; }

    private activeCycles = new Map<string, QuotaCapActiveCycle>();
    private settledCycles = new Map<string, QuotaCapSettledCycle[]>();
    private pinnedBaselines = new Map<string, PinnedQuotaCapBaseline>();
    private unpinnedTombstones = new Map<string, number>();
    /** In-memory live observation watermark per series so no-op 5s polls never dirty persisted state. */
    private runtimeLastObservedAtMs = new Map<string, number>();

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
        const cycle = this.applyObservation(input);
        return cycle ? cloneActiveCycle(cycle) : null;
    }

    /** The poller needs no result. Keep internal cycles private without copying their ledgers. */
    recordObservation(input: QuotaCapObservationInput): void {
        this.applyObservation(input);
    }

    private markObserved(active: QuotaCapActiveCycle, nowMs: number): void {
        this.persistenceRevision++;
        active.lastObservedAtMs = Math.max(active.lastObservedAtMs, nowMs);
    }

    private applyObservation(input: QuotaCapObservationInput): QuotaCapActiveCycle | null {
        const resolvedKey = resolveQuotaCapSeriesKey({
            account: input.account ?? 'default',
            pool: input.pool,
            window: input.window,
        });
        const { seriesKey, window } = resolvedKey;
        const rawNowMs = typeof input.observedAtMs === 'number' && Number.isFinite(input.observedAtMs)
            ? Math.round(input.observedAtMs)
            : Date.now();
        const nowMs = sanitizeValidTimestampMs(rawNowMs, Date.now());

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
            // Ignore out-of-order observations belonging to an already-superseded older reset epoch
            if (
                resetEpoch !== null
                && active.resetEpoch !== null
                && (active.resetEpoch - resetEpoch) > RESET_EPOCH_JITTER_TOLERANCE_MS
            ) {
                return active;
            }

            const resetAdvanced =
                resetEpoch !== null
                && active.resetEpoch !== null
                && (resetEpoch - active.resetEpoch) > RESET_EPOCH_JITTER_TOLERANCE_MS;
            // Gate `fractionJumpedUp` strictly on missing `resetEpoch` on at least one side so a stale
            // peer LS reading with the SAME `resetEpoch` never settles the active cycle or unfreezes 0%.
            const fractionJumpedUp =
                (resetEpoch === null || active.resetEpoch === null)
                && (observedFraction - active.monotonicFraction) >= RESET_RECOVERY_JUMP_THRESHOLD;
            const returnedToUntouchedPreWindow =
                active.monotonicFraction < 1
                && observedFraction === 1
                && resetEpoch === null
                && active.resetEpoch !== null;

            if (resetAdvanced || fractionJumpedUp || returnedToUntouchedPreWindow) {
                const prevLiveObs = this.runtimeLastObservedAtMs.get(seriesKey) ?? active.lastObservedAtMs;
                const rolloverGapMs = nowMs - prevLiveObs;
                const carryoverSeenIds = [
                    ...new Set([...(active.compactedCallIds ?? []), ...active.seenCallIds]),
                ].slice(-MAX_ACTIVE_SEEN_CALL_IDS);
                this.settleActiveCycleInternal(seriesKey, window, active, nowMs);
                active = undefined;
                return this.initializeCycleOnObservation({
                    seriesKey,
                    observedFraction,
                    resetEpoch,
                    nowMs,
                    input,
                    // Do not pair `1 - observedFraction` across a >2h offline sleep spanning a rollover
                    knownFreshResetTransition: rolloverGapMs <= OFFLINE_GAP_MS,
                    carryoverSeenCallIds: carryoverSeenIds,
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

        const prevLiveObs = this.runtimeLastObservedAtMs.get(seriesKey) ?? active.lastObservedAtMs;
        const gapMs = nowMs - prevLiveObs;
        this.runtimeLastObservedAtMs.set(seriesKey, Math.max(prevLiveObs, nowMs));
        const heartbeatDue = (nowMs - active.lastObservedAtMs) >= LIVENESS_HEARTBEAT_INTERVAL_MS;

        let epochMutated = false;
        // Update resetEpoch when an untouched 1.0 window starts ticking or experiences tiny (<60s) server jitter
        if (resetEpoch !== null) {
            if (active.resetEpoch === null) {
                active.resetEpoch = resetEpoch;
                epochMutated = true;
            } else if (
                Math.abs(resetEpoch - active.resetEpoch) <= RESET_EPOCH_JITTER_TOLERANCE_MS
                && resetEpoch > active.resetEpoch
            ) {
                active.resetEpoch = resetEpoch;
                epochMutated = true;
            }
        }

        // Guard #4a: Offline gap (> 2h) — re-anchor watermark and discard pre-gap pending buffers
        if (gapMs > OFFLINE_GAP_MS) {
            const prevMonotonic = active.monotonicFraction;
            const nextMonotonic = Math.min(prevMonotonic, observedFraction);
            if (prevMonotonic === 1 && nextMonotonic < 1) {
                active.firstPostPlateauFraction ??= nextMonotonic;
            }
            const gapDrop = Math.max(0, prevMonotonic - nextMonotonic);
            if (gapDrop > 0) {
                active.unattributedBurnFraction = clamp01(normalizeZero(active.unattributedBurnFraction + gapDrop));
                appendUnattributedBurnInterval(active, nextMonotonic, prevMonotonic);
            }
            active.monotonicFraction = nextMonotonic;
            active.offlineGapCount += 1;
            this.markObserved(active, nowMs);
            clearLedgerPhase(active, 'pending');
            clearLedgerPhase(active, 'plateau');
            if (nextMonotonic <= 0) {
                active.frozenAtZero = true;
            }
            // Record call IDs seen on the wakeup tick so they aren't re-processed later, without mis-pairing across >2h gap
            if (Array.isArray(input.calls)) {
                const seenSet = new Set<string>(active.seenCallIds);
                for (const c of input.calls) {
                    if (c?.callId) { appendSeenCallId(active, c.callId, seenSet); }
                }
            }
            return active;
        }

        const isSteadyStateNonPlateau = !(active.monotonicFraction === 1 && !active.postPlateauAnchored);
        const activity = this.extractActivityForActive(active, input, nowMs, {
            enforcePendingMaxAge: isSteadyStateNonPlateau,
        });
        const hasNewLocalActivity = activity.totalLocalCalls > 0 || activity.totalCostUsd > 0;
        if (hasNewLocalActivity) {
            active.lastLocalActivityAtMs = nowMs;
        }

        // Guard #3: 0% AI-Credit Overage Hard Freeze — freeze immediately when remainingFraction <= 0
        if (active.frozenAtZero || observedFraction <= 0) {
            const wasFrozen = active.frozenAtZero;
            if (wasFrozen && active.monotonicFraction !== 0) { this.persistenceRevision++; }
            if (!wasFrozen && active.monotonicFraction > 0) {
                const unpaidZeroDrop = normalizeZero(active.monotonicFraction);
                active.unattributedBurnFraction = clamp01(normalizeZero(active.unattributedBurnFraction + unpaidZeroDrop));
                appendUnattributedBurnInterval(active, 0, active.monotonicFraction);
            }
            active.monotonicFraction = 0;
            active.frozenAtZero = true;
            const clearedPending = clearLedgerPhase(active, 'pending');
            const clearedPlateau = clearLedgerPhase(active, 'plateau');
            if (activity.totalCostUsd > 0) {
                active.overageIgnoredCostUsd = normalizeZero(active.overageIgnoredCostUsd + activity.totalCostUsd);
            }
            if (!wasFrozen || epochMutated || heartbeatDue || activity.stateMutated || hasNewLocalActivity || clearedPending || clearedPlateau) {
                this.markObserved(active, nowMs);
            }
            return active;
        }

        // Guard #1: Monotonic min(remainingFraction) within (account, pool, window, resetEpoch)
        const prevMonotonic = active.monotonicFraction;
        const effectiveFraction = Math.min(prevMonotonic, observedFraction);
        const rawDrop = normalizeZero(Math.max(0, prevMonotonic - effectiveFraction));

        // Guard #2: 100% Initial Plateau handling
        if (prevMonotonic === 1 && !active.postPlateauAnchored) {
            if (effectiveFraction === 1) {
                let insertedAny = false;
                if (active.anchoredFromFreshReset && activity.entries.length > 0) {
                    this.insertLedgerEntries(active, activity.entries, 'plateau');
                    insertedAny = true;
                }
                if (epochMutated || heartbeatDue || activity.stateMutated || hasNewLocalActivity || insertedAny) {
                    this.markObserved(active, nowMs);
                }
                return active;
            }

            // Leaving 1.0 plateau (`effectiveFraction < 1`)
            this.markObserved(active, nowMs);
            if (active.anchoredFromFreshReset) {
                if (active.firstPostPlateauFraction === undefined) {
                    active.firstPostPlateauFraction = effectiveFraction;
                }
                const plateau = sumLedgerEntriesByPhase(active, 'plateau');
                const combinedCost = normalizeZero(plateau.costUsd + activity.totalCostUsd);
                const combinedPricedCalls = plateau.pricedCalls + activity.pricedCalls;
                const combinedUnpricedCalls = plateau.unpricedCalls + activity.unpricedCalls;

                if (combinedPricedCalls === 0 && combinedCost === 0) {
                    // Guard #4b & CC-32: Unattributed or strictly unpriced drop from 1.0 — exclude from BOTH
                    // pairedCostUsd (numerator) AND pairedBurnFraction (denominator)!
                    if (combinedUnpricedCalls > 0) {
                        promoteLedgerPhaseToPaired(active, 'plateau');
                        this.insertLedgerEntries(active, activity.entries, 'paired');
                        recomputeActiveAggregatesFromLedger(active);
                    }
                    active.monotonicFraction = effectiveFraction;
                    if (rawDrop >= OTHER_DEVICE_DROP_THRESHOLD || combinedUnpricedCalls > 0) {
                        active.unattributedBurnFraction = clamp01(normalizeZero(active.unattributedBurnFraction + rawDrop));
                        appendUnattributedBurnInterval(active, effectiveFraction, 1);
                    }
                    return active;
                }

                promoteLedgerPhaseToPaired(active, 'plateau');
                this.insertLedgerEntries(active, activity.entries, 'paired');
                active.monotonicFraction = effectiveFraction;
                appendPairedBurnInterval(active, effectiveFraction, 1);
                active.pairedBurnFraction = clamp01(normalizeZero(active.pairedBurnFraction + rawDrop));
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
        const graceMs = resolveCacheLagGraceMs(window);
        const expiredPending = clearLedgerPhase(active, 'pending', nowMs, graceMs);
        if (rawDrop === 0) {
            if (activity.entries.length > 0) {
                this.insertLedgerEntries(active, activity.entries, 'pending');
            }
            if (epochMutated || heartbeatDue || activity.stateMutated || hasNewLocalActivity || expiredPending || activity.entries.length > 0) {
                this.markObserved(active, nowMs);
            }
            return active;
        }

        this.markObserved(active, nowMs);
        const pending = sumLedgerEntriesByPhase(active, 'pending');
        const combinedCost = normalizeZero(pending.costUsd + activity.totalCostUsd);
        const combinedPricedCalls = pending.pricedCalls + activity.pricedCalls;
        const combinedUnpricedCalls = pending.unpricedCalls + activity.unpricedCalls;

        if (combinedPricedCalls === 0 && combinedCost === 0) {
            // CC-32: Interval with ONLY unpriced calls (e.g. strict Orchestrator without custom rate)
            // records unpriced contamination metadata while excluding drop from BOTH numerator & denominator!
            if (combinedUnpricedCalls > 0) {
                promoteLedgerPhaseToPaired(active, 'pending');
                this.insertLedgerEntries(active, activity.entries, 'paired');
                recomputeActiveAggregatesFromLedger(active);
                active.monotonicFraction = effectiveFraction;
                appendUnattributedBurnInterval(active, effectiveFraction, prevMonotonic);
                active.unattributedBurnFraction = clamp01(normalizeZero(active.unattributedBurnFraction + rawDrop));
                return active;
            }
            // Guard #4b: Other-device drop (`>= 0.02`) or idle drop without recent local turn
            const withinLocalTailSettle =
                rawDrop < OTHER_DEVICE_DROP_THRESHOLD
                && active.pairedBurnFraction > 0
                && active.lastLocalActivityAtMs !== null
                && (nowMs - active.lastLocalActivityAtMs) <= LOCAL_TAIL_SETTLE_MS;

            active.monotonicFraction = effectiveFraction;
            if (withinLocalTailSettle) {
                appendPairedBurnInterval(active, effectiveFraction, prevMonotonic);
                active.pairedBurnFraction = clamp01(normalizeZero(active.pairedBurnFraction + rawDrop));
            } else {
                appendUnattributedBurnInterval(active, effectiveFraction, prevMonotonic);
                active.unattributedBurnFraction = clamp01(normalizeZero(active.unattributedBurnFraction + rawDrop));
            }
            return active;
        }

        promoteLedgerPhaseToPaired(active, 'pending');
        this.insertLedgerEntries(active, activity.entries, 'paired');
        active.monotonicFraction = effectiveFraction;
        appendPairedBurnInterval(active, effectiveFraction, prevMonotonic);
        active.pairedBurnFraction = clamp01(normalizeZero(active.pairedBurnFraction + rawDrop));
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
        this.persistenceRevision++;
        this.activeCycles.delete(seriesKey);
        this.runtimeLastObservedAtMs.delete(seriesKey);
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
        this.persistenceRevision++;
        this.pinnedBaselines.set(seriesKey, pinned);
        this.unpinnedTombstones.delete(seriesKey);
        return { ...pinned };
    }

    /** Remove a pinned baseline for `{ account, pool, window }`. */
    unpinBaseline(key: QuotaCapSeriesKey, nowMs = Date.now()): boolean {
        const { seriesKey } = resolveQuotaCapSeriesKey(key);
        this.persistenceRevision++;
        const existed = this.pinnedBaselines.delete(seriesKey);
        this.unpinnedTombstones.set(seriesKey, Math.round(nowMs));
        return existed;
    }

    getPinnedBaseline(key: QuotaCapSeriesKey): PinnedQuotaCapBaseline | null {
        const { seriesKey } = resolveQuotaCapSeriesKey(key);
        const pinned = this.pinnedBaselines.get(seriesKey);
        return pinned ? { ...pinned } : null;
    }

    /** Capture single-series pin/tombstone state for atomic targeted rollback (#R3.11). */
    getPinSnapshot(key: QuotaCapSeriesKey | string): {
        seriesKey: string;
        prevPin: PinnedQuotaCapBaseline | null;
        prevTombstone?: number;
    } {
        const resolved = typeof key === 'string'
            ? parseQuotaCapSeriesKey(key)
            : resolveQuotaCapSeriesKey(key);
        const seriesKey = resolved ? resolved.seriesKey : String(key);
        const pinned = this.pinnedBaselines.get(seriesKey);
        const tomb = this.unpinnedTombstones.get(seriesKey);
        return {
            seriesKey,
            prevPin: pinned ? { ...pinned } : null,
            ...(tomb !== undefined ? { prevTombstone: tomb } : {}),
        };
    }

    /** Restore ONLY the target series's `pinnedBaseline` & `unpinnedTombstone` without clobbering active/peer state (#R3.11). */
    restorePinSnapshot(snapshot: {
        seriesKey: string;
        prevPin: PinnedQuotaCapBaseline | null;
        prevTombstone?: number;
    }): void {
        const parsed = parseQuotaCapSeriesKey(snapshot.seriesKey);
        const seriesKey = parsed ? parsed.seriesKey : snapshot.seriesKey;
        if (!seriesKey) { return; }
        this.persistenceRevision++;
        if (snapshot.prevPin) {
            this.pinnedBaselines.set(seriesKey, { ...snapshot.prevPin });
        } else {
            this.pinnedBaselines.delete(seriesKey);
        }
        if (typeof snapshot.prevTombstone === 'number' && Number.isFinite(snapshot.prevTombstone) && snapshot.prevTombstone > 0) {
            this.unpinnedTombstones.set(seriesKey, Math.round(snapshot.prevTombstone));
        } else {
            this.unpinnedTombstones.delete(seriesKey);
        }
    }

    getSettledHistory(key: QuotaCapSeriesKey): QuotaCapSettledCycle[] {
        const { seriesKey } = resolveQuotaCapSeriesKey(key);
        return (this.settledCycles.get(seriesKey) ?? []).map(cloneSettledCycle);
    }

    getActiveCycleStart(key: QuotaCapSeriesKey): number | undefined {
        return this.activeCycles.get(resolveQuotaCapSeriesKey(key).seriesKey)?.startedAtMs;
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

        const overrideEpochStale = Boolean(
            options.remainingFraction !== undefined
            && active?.resetEpoch != null
            && options.resetEpoch != null
            && typeof options.resetEpoch === 'number'
            && Number.isFinite(options.resetEpoch)
            && options.resetEpoch > 0
            && options.resetEpoch < active.resetEpoch - RESET_EPOCH_JITTER_TOLERANCE_MS,
        );
        const rawRem = (options.remainingFraction !== undefined && !overrideEpochStale)
            ? options.remainingFraction
            : (active ? active.monotonicFraction : null);
        let remainingFraction = typeof rawRem === 'number' && Number.isFinite(rawRem) && rawRem >= 0 && rawRem <= 1
            ? clamp01(rawRem)
            : null;
        if (active) {
            if (active.frozenAtZero) {
                remainingFraction = 0;
            } else if (remainingFraction !== null) {
                remainingFraction = Math.min(active.monotonicFraction, remainingFraction);
            }
        }
        const usedFraction = remainingFraction !== null ? normalizeZero(1 - remainingFraction) : null;

        // BYOK / Custom model isolation
        const valuationBasis: QuotaValuationBasis = options.valuationBasis === 'pool_baseline_weighted'
            ? 'pool_baseline_weighted'
            : 'actual_api_1x';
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
                valuationBasis,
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
                impliedPoolBaselineCapUsd: null,
                activeModelWeight: null,
                activeModelRemainingUsd: null,
                activeModelUnavailableReason: 'custom_model_isolated',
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
                formattedPoolBaselineCap: '—',
                formattedActiveModelRemaining: '—',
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

        // Dual-Track selection (A1) + v2 Pool-Baseline-Weighted Valuation (`C_raw` vs `C_pool`)
        let provenance: QuotaCapProvenance = 'calibrating';
        let confidence: QuotaCapConfidence = 'calibrating';
        let rawImpliedCapUsd: number | null = null;
        let impliedPoolBaselineCapUsd: number | null = null;

        const rollingMedianPoolCapUsd = computeMedian(
            eligibleHistory
                .slice(-ROLLING_MEDIAN_WINDOW_SIZE)
                .map(c => (typeof c.impliedPoolBaselineCapUsd === 'number' && c.impliedPoolBaselineCapUsd > 0
                    ? c.impliedPoolBaselineCapUsd
                    : c.impliedCapUsd)),
        );

        const canUseLiveCycle =
            active !== null
            && remainingFraction !== 1
            && active.pairedBurnFraction >= PRELIMINARY_BURN_THRESHOLD
            && active.pairedCostUsd > 0;

        if (canUseLiveCycle && active) {
            const liveCap = normalizeZero(active.pairedCostUsd / active.pairedBurnFraction);
            if (Number.isFinite(liveCap) && liveCap > 0) {
                rawImpliedCapUsd = liveCap;
                provenance = 'live_cycle';
                confidence = active.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD
                    ? 'calibrated'
                    : 'preliminary';
                const mix = computeCycleMixMetrics(active);
                const weightedInfo = computeWeightedPoolCostFromModelMap(
                    active.modelCosts,
                    active.pairedCostUsd,
                    mix.dominantModel,
                    {
                        customPricing: options.customPricing,
                        orchestratorPricingMode: options.orchestratorPricingMode,
                    },
                );
                if (weightedInfo.weightedCostUsd !== null && weightedInfo.weightedCostUsd > 0) {
                    const livePoolCap = normalizeZero(weightedInfo.weightedCostUsd / active.pairedBurnFraction);
                    if (Number.isFinite(livePoolCap) && livePoolCap > 0) {
                        impliedPoolBaselineCapUsd = livePoolCap;
                    }
                }
            }
        }

        if (rawImpliedCapUsd === null) {
            if (rollingMedianCapUsd !== null && rollingMedianCapUsd > 0) {
                rawImpliedCapUsd = rollingMedianCapUsd;
                impliedPoolBaselineCapUsd = rollingMedianPoolCapUsd ?? rollingMedianCapUsd;
                provenance = 'historical_median';
                confidence = 'calibrated';
            } else if (pinned && pinned.impliedCapUsd > 0) {
                rawImpliedCapUsd = normalizeZero(pinned.impliedCapUsd);
                impliedPoolBaselineCapUsd = rawImpliedCapUsd;
                provenance = 'pinned_baseline';
                confidence = 'calibrated';
            }
        }

        const impliedCapUsd = valuationBasis === 'pool_baseline_weighted'
            ? impliedPoolBaselineCapUsd
            : rawImpliedCapUsd;
        if (impliedCapUsd === null && valuationBasis === 'pool_baseline_weighted') {
            provenance = 'calibrating';
            confidence = 'calibrating';
        }

        const impliedRemainingUsd = impliedCapUsd !== null && remainingFraction !== null
            ? normalizeZero(impliedCapUsd * remainingFraction)
            : null;
        const impliedUsedUsd = impliedCapUsd !== null && usedFraction !== null
            ? normalizeZero(impliedCapUsd * usedFraction)
            : null;
        const primaryDirectionUsd = directionMode === 'used' ? impliedUsedUsd : impliedRemainingUsd;

        // Active-model remaining valuation: `activeModelRemainingUsd = (q_rem * C_pool) / w_active`
        let activeModelWeight: number | null = 1.0;
        let activeModelRemainingUsd: number | null = null;
        let activeModelUnavailableReason: ActiveModelValuationUnavailableReason | null = null;

        if (typeof options.activeModel === 'string' && options.activeModel.trim()) {
            const wRes = resolveModelPoolWeight(options.activeModel.trim(), {
                custom: options.customPricing,
                orchestratorPricingMode: options.orchestratorPricingMode,
            });
            if (wRes.weight === null || wRes.weight <= 0) {
                activeModelWeight = null;
                activeModelRemainingUsd = null;
                activeModelUnavailableReason = wRes.unavailableReason ?? 'unknown_model_weight';
            } else {
                activeModelWeight = wRes.weight;
                if (impliedPoolBaselineCapUsd !== null && remainingFraction !== null) {
                    activeModelRemainingUsd = normalizeZero((remainingFraction * impliedPoolBaselineCapUsd) / wRes.weight);
                } else {
                    activeModelUnavailableReason = 'insufficient_paired_burn';
                }
            }
        } else if (impliedPoolBaselineCapUsd !== null && remainingFraction !== null) {
            activeModelRemainingUsd = normalizeZero(remainingFraction * impliedPoolBaselineCapUsd);
        } else {
            activeModelUnavailableReason = 'insufficient_paired_burn';
        }

        // Baseline comparison subject: live cycle when calibrated & uncontaminated, else latest history
        let baselineSubject: BaselineSubjectCycle | null = null;
        if (
            active
            && active.pairedBurnFraction >= CALIBRATED_BURN_THRESHOLD
            && active.pairedCostUsd > 0
            && !active.contaminated
        ) {
            const mix = computeCycleMixMetrics(active);
            const subjModelCosts = cloneModelCostsRecord(active.modelCosts);
            baselineSubject = {
                impliedCapUsd: normalizeZero(active.pairedCostUsd / active.pairedBurnFraction),
                pairedBurnFraction: active.pairedBurnFraction,
                cacheHitPct: mix.cacheHitPct,
                outputSharePct: mix.outputSharePct,
                dominantModel: mix.dominantModel,
                ...(subjModelCosts ? { modelCosts: subjModelCosts } : {}),
                ...(impliedPoolBaselineCapUsd !== null ? { impliedPoolBaselineCapUsd } : {}),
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
            valuationBasis,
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
            impliedPoolBaselineCapUsd,
            activeModelWeight,
            activeModelRemainingUsd,
            activeModelUnavailableReason,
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
            formattedPoolBaselineCap: formatApproximateCurrency(impliedPoolBaselineCapUsd, options.currency, fmtOpts),
            formattedActiveModelRemaining: formatApproximateCurrency(activeModelRemainingUsd, options.currency, fmtOpts),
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

    *getKnownSeriesKeys(): Iterable<string> {
        yield* this.activeCycles.keys();
        yield* this.settledCycles.keys();
        yield* this.pinnedBaselines.keys();
    }

    private signature?: { revision: number; parts: QuotaSignatureParts };

    /** Keep only the current panel summary, never a copy of the call history. */
    getSignatureParts(): QuotaSignatureParts {
        if (this.signature?.revision !== this.revision) {
            this.signature = { revision: this.revision, parts: this.buildSignatureParts() };
        }
        const [active, settled, pinned, unpinned] = this.signature.parts;
        return [active.slice(), settled.slice(), pinned.slice(), unpinned.map(([k, t]) => [k, t])];
    }

    private buildSignatureParts(): QuotaSignatureParts {
        const ordered = <T>(items: Map<string, T>) => [...items].sort(([a], [b]) => a.localeCompare(b));
        return [
            ordered(this.activeCycles).map(([k, c]) => (
                `${k}:${c.resetEpoch ?? ''}:${c.anchorFraction.toFixed(6)}:${c.monotonicFraction.toFixed(6)}:`
                + `${c.anchoredFromFreshReset ? 1 : 0}:${c.postPlateauAnchored ? 1 : 0}:${c.frozenAtZero ? 1 : 0}:`
                + `${c.pairedCostUsd.toFixed(6)}:${c.pairedBurnFraction.toFixed(6)}:${c.unattributedBurnFraction.toFixed(6)}:`
                + `${c.offlineGapCount}:${c.overageIgnoredCostUsd.toFixed(6)}:${c.pricedCallCount}:${c.unpricedCallCount}:`
                + `${c.inputTokens}:${c.outputTokens}:${c.cacheReadTokens}:${c.cacheCreationTokens}:`
                + `${c.dominantModelHint ?? ''}:${c.contaminated ?? ''}:${Object.keys(c.ledgerEntries).length}`
            )),
            ordered(this.settledCycles).map(([k, arr]) => (
                `${k}:${arr.map(s => `${s.resetEpoch}:${s.settledAtMs}:${s.impliedCapUsd.toFixed(6)}:${s.confidence}:${s.contaminated ?? ''}`).join(',')}`
            )),
            ordered(this.pinnedBaselines).map(([k, p]) => `${k}:${p.impliedCapUsd.toFixed(6)}:${p.pinnedAtMs}`),
            ordered(this.unpinnedTombstones),
        ];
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

    /** Copy latest in-memory poll liveness timestamps onto active cycles prior to shutdown persistence. */
    flushRuntimeLiveness(): boolean {
        let changed = false;
        for (const [k, active] of this.activeCycles.entries()) {
            const rt = this.runtimeLastObservedAtMs.get(k);
            if (typeof rt === 'number' && Number.isFinite(rt) && rt > active.lastObservedAtMs) {
                active.lastObservedAtMs = rt;
                changed = true;
            }
        }
        if (changed) { this.persistenceRevision++; }
        return changed;
    }

    restore(raw?: QuotaCapPersistedState | Record<string, unknown> | null): void {
        this.persistenceRevision++;
        const prevActive = new Map(this.activeCycles);
        const prevRuntimeObs = new Map(this.runtimeLastObservedAtMs);
        this.activeCycles.clear();
        this.settledCycles.clear();
        this.pinnedBaselines.clear();
        this.unpinnedTombstones.clear();
        this.runtimeLastObservedAtMs.clear();
        const normalized = normalizePersistedState(raw);
        for (const [k, v] of Object.entries(normalized.activeCycles)) {
            this.activeCycles.set(k, v);
            const prev = prevActive.get(k);
            const prevObs = prevRuntimeObs.get(k) ?? 0;
            // Preserve in-memory liveness across same-cycle reloads so >2h of write-free 5s polls
            // followed by an external state reload never trigger a false OFFLINE_GAP_MS (#39.21)!
            const sameCycle = Boolean(prev && sameEpochCycle(prev, v));
            this.runtimeLastObservedAtMs.set(
                k,
                sameCycle ? Math.max(prevObs, v.lastObservedAtMs) : v.lastObservedAtMs,
            );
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
        carryoverSeenCallIds?: readonly string[];
    }): QuotaCapActiveCycle {
        this.persistenceRevision++;
        const { seriesKey, observedFraction, resetEpoch, nowMs, input, knownFreshResetTransition, carryoverSeenCallIds } = params;
        this.runtimeLastObservedAtMs.set(seriesKey, nowMs);
        const seedCarryoverIds = (target: QuotaCapActiveCycle): void => {
            if (!carryoverSeenCallIds || carryoverSeenCallIds.length === 0) { return; }
            const seen = new Set<string>(target.seenCallIds);
            for (const id of carryoverSeenCallIds) {
                appendSeenCallId(target, id, seen);
            }
        };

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
            seedCarryoverIds(frozen);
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
            seedCarryoverIds(cycle);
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
        seedCarryoverIds(cycle);
        const act = this.extractActivityForActive(cycle, input, nowMs, {
            enforcePendingMaxAge: !freshTransition,
        });
        if (act.totalLocalCalls > 0 || act.totalCostUsd > 0) {
            cycle.lastLocalActivityAtMs = nowMs;
        }

        if (freshTransition) {
            cycle.firstPostPlateauFraction = observedFraction;
            const initialDrop = normalizeZero(1 - observedFraction);
            if (act.totalLocalCalls > 0 || act.totalCostUsd > 0) {
                this.insertLedgerEntries(cycle, act.entries, 'paired');
                appendPairedBurnInterval(cycle, observedFraction, 1);
                cycle.pairedBurnFraction = initialDrop;
                cycle.lastPairedAtMs = nowMs;
                recomputeActiveAggregatesFromLedger(cycle);
            } else if (initialDrop >= OTHER_DEVICE_DROP_THRESHOLD) {
                cycle.anchorFraction = observedFraction;
                appendUnattributedBurnInterval(cycle, observedFraction, 1);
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
        const compactedSet = active.compactedCallIds && active.compactedCallIds.length > 0
            ? new Set(active.compactedCallIds)
            : null;
        for (const entry of entries) {
            const normKey = normalizeFoldedEntryKey(entry.id);
            if (active.ledgerEntries[entry.id] || compactedSet?.has(normKey) || compactedSet?.has(entry.id)) {
                continue;
            }
            if (phase === 'pending') { noPending.delete(active); }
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
        options?: { enforcePendingMaxAge?: boolean },
    ): ExtractedIntervalActivity {
        // Replayed calls and streaming updates usually hit the live ledger.
        // Only index history on the first lookup that actually needs it.
        let seenLookup: Set<string> | undefined;
        let compactedLookup: Set<string> | undefined;
        const seen = () => seenLookup ??= new Set(active.seenCallIds);
        let stateMutated = false;
        let updatedExistingPaired = false;

        // Guard #5: Whole-interval BYOK / custom model exclusion
        if (input.isCustomModel || isCustomModelForQuotaCap(input.dominantModelHint)) {
            if (Array.isArray(input.calls)) {
                for (const c of input.calls) {
                    if (c?.callId && appendSeenCallId(active, c.callId, seen())) {
                        stateMutated = true;
                    }
                }
            }
            return { entries: [], totalCostUsd: 0, pricedCalls: 0, unpricedCalls: 0, totalLocalCalls: 0, stateMutated };
        }

        const entries: QuotaCapLedgerEntry[] = [];
        let totalCostUsd = 0;
        let pricedCalls = 0;
        let unpricedCalls = 0;

        // 1. Per-call items (idempotently deduplicated via `callId` + compactedCallIds + eviction watermark)
        if (Array.isArray(input.calls)) {
            for (let i = 0; i < input.calls.length; i++) {
                const call = input.calls[i];
                if (!call) { continue; }
                if (call.isCustomModel || isCustomModelForQuotaCap(call.model, call.label)) {
                    if (call.callId && appendSeenCallId(active, call.callId, seen())) {
                        stateMutated = true;
                    }
                    continue;
                }
                const hasValidCallTs = typeof call.timestampMs === 'number' && Number.isFinite(call.timestampMs);
                if (hasValidCallTs) {
                    if (call.timestampMs! < active.startedAtMs - RESET_EPOCH_JITTER_TOLERANCE_MS) {
                        continue;
                    }
                    if (
                        active.evictedCallTimestampWatermarkMs !== undefined
                        && call.timestampMs! <= active.evictedCallTimestampWatermarkMs
                    ) {
                        continue;
                    }
                }
                const cleanCallId = typeof call.callId === 'string' ? call.callId.trim() : '';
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

                if (cleanCallId) {
                    const existingEntry = active.ledgerEntries[`call:${cleanCallId}`];
                    if (existingEntry) {
                        // If caller switched `orchestratorPricingMode` mapped -> strict while entry is still buffered
                        // in `'pending'` or `'plateau'`, downgrade its buffered pricing state in place (#R3.18d / #53.9).
                        if (existingEntry.phase !== 'paired' && isUnpriced && existingEntry.pricedCalls > 0) {
                            existingEntry.costUsd = 0;
                            existingEntry.pricedCalls = 0;
                            existingEntry.unpricedCalls = 1;
                            existingEntry.strictUnpriced = true;
                            delete existingEntry.modelCosts;
                            stateMutated = true;
                            continue;
                        }
                        if (!isUnpriced && existingEntry.strictUnpriced) {
                            delete existingEntry.strictUnpriced;
                            this.persistenceRevision++;
                        }
                        // Allow monotonic upward streaming token/cost reconciliation on an already-buffered/paired call (#39.17b)
                        const grew =
                            cost > existingEntry.costUsd
                            || inTok > existingEntry.inputTokens
                            || outTok > existingEntry.outputTokens
                            || crTok > existingEntry.cacheReadTokens
                            || cwTok > existingEntry.cacheCreationTokens
                            || (!existingEntry.pricedCalls && pCalls > 0);
                        if (grew) {
                            existingEntry.costUsd = Math.max(existingEntry.costUsd, cost);
                            existingEntry.inputTokens = Math.max(existingEntry.inputTokens, inTok);
                            existingEntry.outputTokens = Math.max(existingEntry.outputTokens, outTok);
                            existingEntry.cacheReadTokens = Math.max(existingEntry.cacheReadTokens, crTok);
                            existingEntry.cacheCreationTokens = Math.max(existingEntry.cacheCreationTokens, cwTok);
                            if (!existingEntry.pricedCalls && pCalls > 0) {
                                existingEntry.pricedCalls = pCalls;
                                existingEntry.unpricedCalls = 0;
                            }
                            if (modelName) {
                                existingEntry.dominantModel = modelName;
                                if (!existingEntry.strictUnpriced) {
                                    existingEntry.modelCosts = {
                                        ...(existingEntry.modelCosts ?? {}),
                                        [modelName]: Math.max(existingEntry.modelCosts?.[modelName] ?? 0, existingEntry.costUsd > 0 ? existingEntry.costUsd : 1e-6),
                                    };
                                }
                            }
                            if (existingEntry.phase === 'paired') {
                                updatedExistingPaired = true;
                            }
                            stateMutated = true;
                        }
                        continue;
                    }
                    if (active.compactedCallIds?.length && (compactedLookup ??= new Set(active.compactedCallIds)).has(cleanCallId)) {
                        if (applyMonotonicDeltaToCompactedCall(
                            active.ledgerEntries.__rollup__,
                            active.compactedCallMeta,
                            cleanCallId,
                            {
                                costUsd: cost,
                                pricedCalls: pCalls,
                                unpricedCalls: uCalls,
                                inputTokens: inTok,
                                outputTokens: outTok,
                                cacheReadTokens: crTok,
                                cacheCreationTokens: cwTok,
                                timestampMs: hasValidCallTs ? Math.round(call.timestampMs!) : 0,
                                dominantModel: modelName,
                            },
                        )) {
                            updatedExistingPaired = true;
                            stateMutated = true;
                        }
                        continue;
                    }
                    if (seen().has(cleanCallId)) {
                        continue;
                    }
                }

                // Steady-state calls arriving past window cache-lag grace (`10m` for 5h, `60m` for 7d) after they ran
                // must be marked seen without pairing against unrelated later quota drops (#39.22 / CC-32)!
                const maxPendingAgeMs = resolveCacheLagGraceMs(input.window);
                if (options?.enforcePendingMaxAge && hasValidCallTs && (nowMs - call.timestampMs!) > maxPendingAgeMs) {
                    if (cleanCallId && appendSeenCallId(active, cleanCallId, seen())) {
                        stateMutated = true;
                    }
                    continue;
                }

                if (cleanCallId) {
                    if (appendSeenCallId(active, cleanCallId, seen())) {
                        stateMutated = true;
                    }
                }

                const entryId = cleanCallId ? `call:${cleanCallId}` : `auto:${nowMs}:${active.nextSeq++}:${i}`;

                entries.push({
                    id: entryId,
                    timestampMs: hasValidCallTs ? Math.round(call.timestampMs!) : nowMs,
                    costUsd: cost,
                    pricedCalls: pCalls,
                    unpricedCalls: uCalls,
                    inputTokens: inTok,
                    outputTokens: outTok,
                    cacheReadTokens: crTok,
                    cacheCreationTokens: cwTok,
                    ...(isUnpriced ? { strictUnpriced: true } : {}),
                    ...(modelName
                        ? {
                            ...(!isUnpriced ? { modelCosts: { [modelName]: cost > 0 ? cost : 1e-6 } } : {}),
                            dominantModel: modelName,
                        }
                        : {}),
                    phase: 'pending',
                });
                totalCostUsd += cost;
                pricedCalls += pCalls;
                unpricedCalls += uCalls;
                stateMutated = true;
            }
        }
        if (updatedExistingPaired) {
            recomputeActiveAggregatesFromLedger(active);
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
            if (!active.ledgerEntries[obsId] && !active.compactedCallIds?.includes(obsId)) {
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
                stateMutated = true;
            } else if (obsId.startsWith('int:')) {
                // A restored sequence can collide with a previously used ID.
                // nextSeq still advanced even though no entry was appended.
                this.persistenceRevision++;
            }
        } else {
            // Still record standalone mix hints if passed on an observation without separate spend delta
            if (cacheHint !== null && active.explicitCacheHitPct !== cacheHint) {
                active.explicitCacheHitPct = cacheHint;
                stateMutated = true;
            }
            if (outputHint !== null && active.explicitOutputSharePct !== outputHint) {
                active.explicitOutputSharePct = outputHint;
                stateMutated = true;
            }
            if (modelHint && active.dominantModelHint !== modelHint) {
                active.dominantModelHint = modelHint;
                stateMutated = true;
            }
        }

        return {
            entries,
            totalCostUsd: normalizeZero(totalCostUsd),
            pricedCalls,
            unpricedCalls,
            totalLocalCalls: pricedCalls + unpricedCalls,
            stateMutated,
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
    const safeEpoch = sanitizeValidTimestampMs(c.resetEpoch, 0);
    const safeSettledAt = sanitizeValidTimestampMs(c.settledAtMs, safeEpoch);
    const pairedIntervals = c.pairedIntervals && c.pairedIntervals.length > 0
        ? mergeBurnIntervals(c.pairedIntervals)
        : undefined;
    const callIds = Array.isArray(c.callIds) && c.callIds.length > 0
        ? c.callIds.filter((s): s is string => typeof s === 'string' && s.length > 0).slice(-MAX_SETTLED_CALL_IDS)
        : undefined;
    let callCosts: Record<string, number> | undefined;
    if (isPlainObject(c.callCosts)) {
        const cleaned: Record<string, number> = {};
        for (const [id, val] of Object.entries(c.callCosts)) {
            if (id && typeof val === 'number' && Number.isFinite(val) && val >= 0) {
                cleaned[id] = normalizeZero(val);
            }
        }
        if (Object.keys(cleaned).length > 0) {
            callCosts = cleaned;
        }
    }
    const modelCosts = cloneModelCostsRecord(c.modelCosts);
    return {
        resetEpoch: safeEpoch,
        settledAtMs: safeSettledAt,
        pairedCostUsd: normalizeZero(c.pairedCostUsd),
        pairedBurnFraction: normalizeZero(c.pairedBurnFraction),
        impliedCapUsd: normalizeZero(c.impliedCapUsd),
        confidence: c.confidence === 'calibrated' ? 'calibrated' : 'preliminary',
        cacheHitPct: normalizeRatio01(c.cacheHitPct),
        outputSharePct: normalizeRatio01(c.outputSharePct),
        dominantModel: typeof c.dominantModel === 'string' && c.dominantModel.trim() ? c.dominantModel.trim() : null,
        contaminated: c.contaminated === 'partial_unpriced' ? 'partial_unpriced' : null,
        ...(modelCosts ? { modelCosts } : {}),
        ...(typeof c.weightedPairedCostUsd === 'number' && Number.isFinite(c.weightedPairedCostUsd) && c.weightedPairedCostUsd > 0
            ? { weightedPairedCostUsd: normalizeZero(c.weightedPairedCostUsd) }
            : {}),
        ...(typeof c.impliedPoolBaselineCapUsd === 'number' && Number.isFinite(c.impliedPoolBaselineCapUsd) && c.impliedPoolBaselineCapUsd > 0
            ? { impliedPoolBaselineCapUsd: normalizeZero(c.impliedPoolBaselineCapUsd) }
            : {}),
        ...(pairedIntervals && pairedIntervals.length > 0 ? { pairedIntervals } : {}),
        ...(callIds && callIds.length > 0 ? { callIds } : {}),
        ...(callCosts ? { callCosts } : {}),
        ...(c.callIdsTruncated ? { callIdsTruncated: true } : {}),
    };
}

function cloneCompactedCallMetaMap(
    raw?: Record<string, QuotaCapCompactedCallMeta>,
): Record<string, QuotaCapCompactedCallMeta> | undefined {
    if (!raw || typeof raw !== 'object') { return undefined; }
    const out: Record<string, QuotaCapCompactedCallMeta> = {};
    for (const [k, v] of Object.entries(raw)) {
        if (!k || !v) { continue; }
        out[k] = { ...v };
    }
    return Object.keys(out).length > 0 ? out : undefined;
}

function cloneActiveCycle(a: QuotaCapActiveCycle): QuotaCapActiveCycle {
    const ledgerEntries: Record<string, QuotaCapLedgerEntry> = {};
    for (const [id, e] of Object.entries(a.ledgerEntries ?? {})) {
        ledgerEntries[id] = {
            ...e,
            ...(e.modelCosts ? { modelCosts: { ...e.modelCosts } } : {}),
        };
    }
    const compactedMeta = cloneCompactedCallMetaMap(a.compactedCallMeta);
    return {
        ...a,
        modelCosts: { ...(a.modelCosts ?? {}) },
        seenCallIds: [...(a.seenCallIds ?? [])],
        ledgerEntries,
        ...(a.pairedIntervals ? { pairedIntervals: a.pairedIntervals.map(([lo, hi]): [number, number] => [lo, hi]) } : {}),
        ...(a.unattributedIntervals ? { unattributedIntervals: a.unattributedIntervals.map(([lo, hi]): [number, number] => [lo, hi]) } : {}),
        ...(a.compactedCallIds ? { compactedCallIds: [...a.compactedCallIds] } : {}),
        ...(a.compactedCallMeta ? { compactedCallMeta: compactedMeta ?? {} } : {}),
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
    const rawEpoch = typeof raw.resetEpoch === 'number' ? sanitizeValidTimestampMs(raw.resetEpoch, 0) : 0;
    const resetEpoch = rawEpoch > 0 ? rawEpoch : null;
    const startedAtMs = sanitizeValidTimestampMs(raw.startedAtMs, 0);
    const lastObservedAtMs = sanitizeValidTimestampMs(raw.lastObservedAtMs, startedAtMs);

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
                timestampMs: sanitizeValidTimestampMs(val.timestampMs, startedAtMs),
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
                ...(val.strictUnpriced === true ? { strictUnpriced: true } : {}),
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
    const compactedCallIds = Array.isArray(raw.compactedCallIds)
        ? [...new Set(raw.compactedCallIds.filter((s): s is string => typeof s === 'string' && s.length > 0))].slice(-MAX_COMPACTED_CALL_IDS)
        : undefined;
    let compactedCallMeta: Record<string, QuotaCapCompactedCallMeta> | undefined;
    if (isPlainObject(raw.compactedCallMeta)) {
        const keepIds = compactedCallIds ? new Set(compactedCallIds) : null;
        const cleanedMeta: Record<string, QuotaCapCompactedCallMeta> = {};
        for (const [cid, mv] of Object.entries(raw.compactedCallMeta)) {
            if (!cid || !isPlainObject(mv) || (keepIds && !keepIds.has(cid))) { continue; }
            cleanedMeta[cid] = {
                costUsd: safeNonNegFloat(mv.costUsd),
                pricedCalls: safeNonNegInt(mv.pricedCalls),
                unpricedCalls: safeNonNegInt(mv.unpricedCalls),
                inputTokens: safeNonNegInt(mv.inputTokens),
                outputTokens: safeNonNegInt(mv.outputTokens),
                cacheReadTokens: safeNonNegInt(mv.cacheReadTokens),
                cacheCreationTokens: safeNonNegInt(mv.cacheCreationTokens),
                timestampMs: sanitizeValidTimestampMs(mv.timestampMs, startedAtMs),
                ...(typeof mv.dominantModel === 'string' && mv.dominantModel.trim() ? { dominantModel: mv.dominantModel.trim() } : {}),
                ...(mv.strictUnpriced === true ? { strictUnpriced: true } : {}),
            };
        }
        if (Object.keys(cleanedMeta).length > 0) {
            compactedCallMeta = cleanedMeta;
        }
    }
    const compactedMaxTs = sanitizeValidTimestampMs(raw.compactedMaxTimestampMs, 0);
    const evictedWatermarkTs = sanitizeValidTimestampMs(raw.evictedCallTimestampWatermarkMs, 0);
    const pairedIntervals = normalizeBurnIntervalsField(raw.pairedIntervals);
    const unattributedIntervals = normalizeBurnIntervalsField(raw.unattributedIntervals);
    const legacyPairedBurnFloor = typeof raw.legacyPairedBurnFloor === 'number' && Number.isFinite(raw.legacyPairedBurnFloor) && raw.legacyPairedBurnFloor > 0
        ? clamp01(normalizeZero(raw.legacyPairedBurnFloor))
        : undefined;
    const firstPostPlateauFraction = typeof raw.firstPostPlateauFraction === 'number'
        && Number.isFinite(raw.firstPostPlateauFraction)
        && raw.firstPostPlateauFraction > 0
        && raw.firstPostPlateauFraction < 1
        ? clamp01(normalizeZero(raw.firstPostPlateauFraction))
        : undefined;

    const localActTs = sanitizeValidTimestampMs(raw.lastLocalActivityAtMs, -1);
    const pairedAtTs = sanitizeValidTimestampMs(raw.lastPairedAtMs, -1);

    const cycle: QuotaCapActiveCycle = {
        resetEpoch,
        startedAtMs,
        lastObservedAtMs,
        lastLocalActivityAtMs: localActTs > 0 ? localActTs : null,
        lastPairedAtMs: pairedAtTs > 0 ? pairedAtTs : null,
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
        ...(pairedIntervals !== undefined ? { pairedIntervals } : {}),
        ...(unattributedIntervals !== undefined ? { unattributedIntervals } : {}),
        ...(compactedCallIds && compactedCallIds.length > 0 ? { compactedCallIds } : {}),
        ...(compactedCallMeta ? { compactedCallMeta } : {}),
        ...(compactedMaxTs > 0 ? { compactedMaxTimestampMs: compactedMaxTs } : {}),
        ...(evictedWatermarkTs > 0 ? { evictedCallTimestampWatermarkMs: evictedWatermarkTs } : {}),
        ...(legacyPairedBurnFloor !== undefined ? { legacyPairedBurnFloor } : {}),
        ...(firstPostPlateauFraction !== undefined ? { firstPostPlateauFraction } : {}),
    };

    ensureLegacyBurnIntervalsSeeded(cycle);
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
    const pinnedAtMs = sanitizeValidTimestampMs(raw.pinnedAtMs, 0);
    const resetEpochVal = sanitizeValidTimestampMs(raw.resetEpoch, 0);
    return {
        impliedCapUsd: normalizeZero(raw.impliedCapUsd),
        pinnedAtMs,
        ...(resetEpochVal > 0 ? { resetEpoch: resetEpochVal } : {}),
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
                .map((item): QuotaCapSettledCycle => {
                    const pairedIntervals = normalizeBurnIntervalsField(item.pairedIntervals);
                    const rawIds = Array.isArray(item.callIds)
                        ? item.callIds.filter((s): s is string => typeof s === 'string' && s.length > 0)
                        : undefined;
                    const callIds = rawIds ? rawIds.slice(-MAX_SETTLED_CALL_IDS) : undefined;
                    let callIdsTruncated = Boolean(item.callIdsTruncated) || Boolean(rawIds && rawIds.length > MAX_SETTLED_CALL_IDS);
                    let callCosts: Record<string, number> | undefined;
                    if (isPlainObject(item.callCosts)) {
                        const cleaned: Record<string, number> = {};
                        for (const [cid, cv] of Object.entries(item.callCosts)) {
                            if (cid && typeof cv === 'number' && Number.isFinite(cv) && cv >= 0) {
                                cleaned[cid] = normalizeZero(cv);
                            }
                        }
                        if (cleaned.__rollup__ !== undefined) {
                            callIdsTruncated = true;
                        }
                        if (Object.keys(cleaned).length > 0) { callCosts = cleaned; }
                    } else if (rawIds && rawIds.length >= LEGACY_MAX_SETTLED_CALL_IDS) {
                        // Pre-94ab87e settled cycles without `callCosts` capped `callIds` at 2,000 (#R3.8)
                        callIdsTruncated = true;
                    }
                    const safeEpoch = sanitizeValidTimestampMs(item.resetEpoch, 0);
                    const modelCosts = isPlainObject(item.modelCosts)
                        ? cloneModelCostsRecord(item.modelCosts as Record<string, number>)
                        : undefined;
                    return {
                        resetEpoch: safeEpoch,
                        settledAtMs: sanitizeValidTimestampMs(item.settledAtMs, safeEpoch),
                        pairedCostUsd: safeNonNegFloat(item.pairedCostUsd),
                        pairedBurnFraction: safeNonNegFloat(item.pairedBurnFraction),
                        impliedCapUsd: safeNonNegFloat(item.impliedCapUsd),
                        confidence: item.confidence === 'calibrated' ? 'calibrated' : 'preliminary',
                        cacheHitPct: normalizeRatio01(item.cacheHitPct as number | null | undefined),
                        outputSharePct: normalizeRatio01(item.outputSharePct as number | null | undefined),
                        dominantModel: typeof item.dominantModel === 'string' && item.dominantModel.trim() ? item.dominantModel.trim() : null,
                        contaminated: item.contaminated === 'partial_unpriced' ? 'partial_unpriced' : null,
                        ...(modelCosts ? { modelCosts } : {}),
                        ...(typeof item.weightedPairedCostUsd === 'number' && Number.isFinite(item.weightedPairedCostUsd) && item.weightedPairedCostUsd > 0
                            ? { weightedPairedCostUsd: safeNonNegFloat(item.weightedPairedCostUsd) }
                            : {}),
                        ...(typeof item.impliedPoolBaselineCapUsd === 'number' && Number.isFinite(item.impliedPoolBaselineCapUsd) && item.impliedPoolBaselineCapUsd > 0
                            ? { impliedPoolBaselineCapUsd: safeNonNegFloat(item.impliedPoolBaselineCapUsd) }
                            : {}),
                        ...(pairedIntervals && pairedIntervals.length > 0 ? { pairedIntervals } : {}),
                        ...(callIds && callIds.length > 0 ? { callIds } : {}),
                        ...(callCosts ? { callCosts } : {}),
                        ...(callIdsTruncated ? { callIdsTruncated: true } : {}),
                    };
                });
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
            const validTomb = sanitizeValidTimestampMs(ts, 0);
            if (parsedKey && validTomb > 0) {
                unpinnedTombstones[parsedKey.seriesKey] = validTomb;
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
    window: QuotaCapWindow,
    base: QuotaCapActiveCycle | undefined,
    ours: QuotaCapActiveCycle,
    theirs: QuotaCapActiveCycle,
): QuotaCapActiveCycle {
    if (deepEqualJson(ours, theirs)) {
        return cloneActiveCycle(ours);
    }
    if (base && deepEqualJson(base, ours)) {
        return cloneActiveCycle(theirs);
    }
    if (base && deepEqualJson(base, theirs)) {
        return cloneActiveCycle(ours);
    }

    const frozenAtZero = ours.frozenAtZero || theirs.frozenAtZero || Math.min(ours.monotonicFraction, theirs.monotonicFraction) <= 0;
    const monotonicFraction = frozenAtZero ? 0 : Math.min(ours.monotonicFraction, theirs.monotonicFraction);
    const anchorFraction = (ours.anchoredFromFreshReset || theirs.anchoredFromFreshReset)
        ? Math.max(ours.anchorFraction, theirs.anchorFraction)
        : Math.min(ours.anchorFraction, theirs.anchorFraction);

    // Reconcile `__rollup__` + `compactedCallIds` before merging `ledgerEntries` so compacted
    // entries on one host are NEVER double-counted alongside uncompacted `call:<id>` rows on a peer!
    const oCompacted = new Set<string>(ours.compactedCallIds ?? []);
    const tCompacted = new Set<string>(theirs.compactedCallIds ?? []);
    const oRollup = ours.ledgerEntries.__rollup__;
    const tRollup = theirs.ledgerEntries.__rollup__;
    const mergedCompactedSet = new Set<string>();
    const mergedCompactedMeta: Record<string, QuotaCapCompactedCallMeta> = {};
    const mergedLedger: Record<string, QuotaCapLedgerEntry> = {};

    if (oRollup && tRollup) {
        const oTotalCalls = oRollup.pricedCalls + oRollup.unpricedCalls;
        const tTotalCalls = tRollup.pricedCalls + tRollup.unpricedCalls;
        const [winAct, winRollup, winFolded, otherAct, otherRollup, otherFolded] =
            (oTotalCalls > tTotalCalls || (oTotalCalls === tTotalCalls && oRollup.costUsd >= tRollup.costUsd))
                ? [ours, oRollup, oCompacted, theirs, tRollup, tCompacted]
                : [theirs, tRollup, tCompacted, ours, oRollup, oCompacted];

        const rollupCopy: QuotaCapLedgerEntry = {
            ...winRollup,
            modelCosts: { ...(winRollup.modelCosts ?? {}) },
        };
        const winMeta = winAct.compactedCallMeta ?? {};
        const otherMeta = otherAct.compactedCallMeta ?? {};
        const baseMeta = base?.compactedCallMeta ?? {};
        for (const fid of winFolded) {
            mergedCompactedSet.add(fid);
            const wm = winMeta[fid] ?? baseMeta[fid];
            if (wm) {
                mergedCompactedMeta[fid] = { ...wm };
            }
        }
        // Reconcile upward finalized cost/token deltas & 3-way `strictUnpriced` on shared folded IDs across both rollups (#R3.7 / #62.3)
        for (const fid of otherFolded) {
            if (!mergedCompactedSet.has(fid)) { continue; }
            const om = otherMeta[fid];
            const wm = mergedCompactedMeta[fid];
            if (om && wm) {
                const bFoldStrict = Boolean(
                    baseMeta[fid]?.strictUnpriced
                    ?? base?.ledgerEntries[`call:${fid}`]?.strictUnpriced
                    ?? base?.ledgerEntries[fid]?.strictUnpriced,
                );
                const resolvedStrict = resolveStrictUnpriced3Way(bFoldStrict, Boolean(wm.strictUnpriced), Boolean(om.strictUnpriced));
                if (resolvedStrict) {
                    downgradeCompactedCallToStrictUnpriced(rollupCopy, mergedCompactedMeta, fid);
                    applyMonotonicDeltaToCompactedCall(rollupCopy, mergedCompactedMeta, fid, {
                        ...om,
                        costUsd: 0,
                        pricedCalls: 0,
                        unpricedCalls: Math.max(1, om.unpricedCalls),
                        dominantModel: undefined,
                    });
                } else {
                    delete wm.strictUnpriced;
                    applyMonotonicDeltaToCompactedCall(rollupCopy, mergedCompactedMeta, fid, om);
                }
            } else if (om) {
                applyMonotonicDeltaToCompactedCall(rollupCopy, mergedCompactedMeta, fid, om);
            }
        }

        // Identify IDs folded only in `otherFolded` that `winAct` does not still hold uncompacted
        const extraOnlyInOtherRollup = [...otherFolded].filter(fid =>
            !mergedCompactedSet.has(fid)
            && !winAct.ledgerEntries[`call:${fid}`]
            && !winAct.ledgerEntries[fid],
        );
        if (extraOnlyInOtherRollup.length > 0) {
            const allExtraHaveMeta = extraOnlyInOtherRollup.every(fid => Boolean(otherMeta[fid] || baseMeta[fid]));

            if (allExtraHaveMeta) {
                for (const fid of extraOnlyInOtherRollup) {
                    const m = otherMeta[fid] ?? baseMeta[fid]!;
                    rollupCopy.costUsd = normalizeZero(rollupCopy.costUsd + m.costUsd);
                    rollupCopy.pricedCalls += m.pricedCalls;
                    rollupCopy.unpricedCalls += m.unpricedCalls;
                    rollupCopy.inputTokens += m.inputTokens;
                    rollupCopy.outputTokens += m.outputTokens;
                    rollupCopy.cacheReadTokens += m.cacheReadTokens;
                    rollupCopy.cacheCreationTokens += m.cacheCreationTokens;
                    rollupCopy.timestampMs = Math.max(rollupCopy.timestampMs, m.timestampMs);
                    if (m.dominantModel) {
                        rollupCopy.dominantModel = m.dominantModel;
                        rollupCopy.modelCosts![m.dominantModel] = (rollupCopy.modelCosts![m.dominantModel] ?? 0) + (m.costUsd > 0 ? m.costUsd : 1e-6);
                    }
                    mergedCompactedMeta[fid] = { ...m };
                    mergedCompactedSet.add(fid);
                }
            } else {
                const completelyDisjointRollups =
                    extraOnlyInOtherRollup.length === otherFolded.size
                    && [...otherFolded].every(fid => !mergedCompactedSet.has(fid) && !winAct.ledgerEntries[`call:${fid}`] && !winAct.ledgerEntries[fid]);
                const bRollup = base?.ledgerEntries.__rollup__;
                const bFolded = new Set<string>(base?.compactedCallIds ?? []);
                const otherMinusExtraMatchesBase = bRollup
                    && bFolded.size > 0
                    && [...otherFolded].filter(fid => !extraOnlyInOtherRollup.includes(fid)).every(fid => bFolded.has(fid))
                    && [...bFolded].every(fid => otherFolded.has(fid) && !extraOnlyInOtherRollup.includes(fid));

                if (completelyDisjointRollups) {
                    rollupCopy.costUsd = normalizeZero(rollupCopy.costUsd + otherRollup.costUsd);
                    rollupCopy.pricedCalls += otherRollup.pricedCalls;
                    rollupCopy.unpricedCalls += otherRollup.unpricedCalls;
                    rollupCopy.inputTokens += otherRollup.inputTokens;
                    rollupCopy.outputTokens += otherRollup.outputTokens;
                    rollupCopy.cacheReadTokens += otherRollup.cacheReadTokens;
                    rollupCopy.cacheCreationTokens += otherRollup.cacheCreationTokens;
                    rollupCopy.timestampMs = Math.max(rollupCopy.timestampMs, otherRollup.timestampMs);
                    if (otherRollup.modelCosts) {
                        for (const [m, c] of Object.entries(otherRollup.modelCosts)) {
                            rollupCopy.modelCosts![m] = (rollupCopy.modelCosts![m] ?? 0) + c;
                        }
                    }
                    for (const fid of extraOnlyInOtherRollup) { mergedCompactedSet.add(fid); }
                } else if (otherMinusExtraMatchesBase && bRollup) {
                    rollupCopy.costUsd = normalizeZero(rollupCopy.costUsd + Math.max(0, otherRollup.costUsd - bRollup.costUsd));
                    rollupCopy.pricedCalls += Math.max(0, otherRollup.pricedCalls - bRollup.pricedCalls);
                    rollupCopy.unpricedCalls += Math.max(0, otherRollup.unpricedCalls - bRollup.unpricedCalls);
                    rollupCopy.inputTokens += Math.max(0, otherRollup.inputTokens - bRollup.inputTokens);
                    rollupCopy.outputTokens += Math.max(0, otherRollup.outputTokens - bRollup.outputTokens);
                    rollupCopy.cacheReadTokens += Math.max(0, otherRollup.cacheReadTokens - bRollup.cacheReadTokens);
                    rollupCopy.cacheCreationTokens += Math.max(0, otherRollup.cacheCreationTokens - bRollup.cacheCreationTokens);
                    rollupCopy.timestampMs = Math.max(rollupCopy.timestampMs, otherRollup.timestampMs);
                    for (const fid of extraOnlyInOtherRollup) { mergedCompactedSet.add(fid); }
                } else {
                    for (const fid of extraOnlyInOtherRollup) {
                        const fromBase = base?.ledgerEntries[`call:${fid}`] ?? base?.ledgerEntries[fid];
                        if (fromBase && fromBase.phase === 'paired') {
                            rollupCopy.costUsd = normalizeZero(rollupCopy.costUsd + fromBase.costUsd);
                            rollupCopy.pricedCalls += fromBase.pricedCalls;
                            rollupCopy.unpricedCalls += fromBase.unpricedCalls;
                            rollupCopy.inputTokens += fromBase.inputTokens;
                            rollupCopy.outputTokens += fromBase.outputTokens;
                            rollupCopy.cacheReadTokens += fromBase.cacheReadTokens;
                            rollupCopy.cacheCreationTokens += fromBase.cacheCreationTokens;
                            rollupCopy.timestampMs = Math.max(rollupCopy.timestampMs, fromBase.timestampMs);
                            mergedCompactedSet.add(fid);
                        }
                    }
                }
            }
        }
        mergedLedger.__rollup__ = rollupCopy;
    } else if (oRollup) {
        mergedLedger.__rollup__ = { ...oRollup, ...(oRollup.modelCosts ? { modelCosts: { ...oRollup.modelCosts } } : {}) };
        for (const fid of oCompacted) {
            mergedCompactedSet.add(fid);
            const om = ours.compactedCallMeta?.[fid] ?? base?.compactedCallMeta?.[fid];
            if (om) { mergedCompactedMeta[fid] = { ...om }; }
        }
    } else if (tRollup) {
        mergedLedger.__rollup__ = { ...tRollup, ...(tRollup.modelCosts ? { modelCosts: { ...tRollup.modelCosts } } : {}) };
        for (const fid of tCompacted) {
            mergedCompactedSet.add(fid);
            const tm = theirs.compactedCallMeta?.[fid] ?? base?.compactedCallMeta?.[fid];
            if (tm) { mergedCompactedMeta[fid] = { ...tm }; }
        }
    }

    const graceMs = resolveCacheLagGraceMs(window);
    // A peer can retain an old pending row while adding a new one. Respect
    // expiry on the clearing side without discarding a peer's paired row.
    function clearedOnPeer(entry: QuotaCapLedgerEntry, prior: QuotaCapLedgerEntry | undefined, peer: QuotaCapActiveCycle): boolean {
        if (!prior || entry.phase === 'paired' || prior.phase !== entry.phase) { return false; }
        return peer.frozenAtZero || peer.offlineGapCount > (base?.offlineGapCount ?? 0)
            || (entry.phase === 'pending' && peer.lastObservedAtMs - entry.timestampMs > graceMs);
    }

    const allEntryIds = new Set([
        ...Object.keys(ours.ledgerEntries),
        ...Object.keys(theirs.ledgerEntries),
    ]);
    for (const id of allEntryIds) {
        if (id === '__rollup__') { continue; }
        const normFoldKey = normalizeFoldedEntryKey(id);
        const oEntry = ours.ledgerEntries[id];
        const tEntry = theirs.ledgerEntries[id];
        const bEntry = base?.ledgerEntries[id];
        const bStrict = Boolean(bEntry?.strictUnpriced ?? base?.compactedCallMeta?.[normFoldKey]?.strictUnpriced);
        if (mergedCompactedSet.has(normFoldKey) || mergedCompactedSet.has(id)) {
            // Reconcile 3-way `strictUnpriced` & upward finalized cost/token deltas between folded `compactedCallMeta`
            // on one peer and unfolded `call:X` on the other peer (#R3.7 / #62.3)!
            const cm = mergedCompactedMeta[normFoldKey];
            const peerCand = oEntry && tEntry
                ? (resolveStrictUnpriced3Way(bStrict, Boolean(oEntry.strictUnpriced), Boolean(tEntry.strictUnpriced))
                    ? (oEntry.strictUnpriced ? oEntry : tEntry)
                    : (!oEntry.strictUnpriced && tEntry.strictUnpriced
                        ? oEntry
                        : (!tEntry.strictUnpriced && oEntry.strictUnpriced
                            ? tEntry
                            : (oEntry.costUsd >= tEntry.costUsd ? oEntry : tEntry))))
                : (oEntry ?? tEntry);
            if (cm && peerCand) {
                const resolvedStrict = resolveStrictUnpriced3Way(bStrict, Boolean(cm.strictUnpriced), Boolean(peerCand.strictUnpriced));
                if (resolvedStrict) {
                    downgradeCompactedCallToStrictUnpriced(mergedLedger.__rollup__, mergedCompactedMeta, normFoldKey);
                    applyMonotonicDeltaToCompactedCall(mergedLedger.__rollup__, mergedCompactedMeta, normFoldKey, {
                        ...peerCand,
                        costUsd: 0,
                        pricedCalls: 0,
                        unpricedCalls: Math.max(1, peerCand.unpricedCalls),
                        inputTokens: Math.max(oEntry?.inputTokens ?? 0, tEntry?.inputTokens ?? 0, peerCand.inputTokens),
                        outputTokens: Math.max(oEntry?.outputTokens ?? 0, tEntry?.outputTokens ?? 0, peerCand.outputTokens),
                        cacheReadTokens: Math.max(oEntry?.cacheReadTokens ?? 0, tEntry?.cacheReadTokens ?? 0, peerCand.cacheReadTokens),
                        cacheCreationTokens: Math.max(oEntry?.cacheCreationTokens ?? 0, tEntry?.cacheCreationTokens ?? 0, peerCand.cacheCreationTokens),
                        timestampMs: Math.max(oEntry?.timestampMs ?? 0, tEntry?.timestampMs ?? 0, peerCand.timestampMs),
                        dominantModel: undefined,
                    });
                } else {
                    delete cm.strictUnpriced;
                    applyMonotonicDeltaToCompactedCall(mergedLedger.__rollup__, mergedCompactedMeta, normFoldKey, peerCand);
                }
            } else if (peerCand && !cm?.strictUnpriced) {
                applyMonotonicDeltaToCompactedCall(mergedLedger.__rollup__, mergedCompactedMeta, normFoldKey, peerCand);
            }
            continue;
        }
        if (oEntry && tEntry) {
            const bestPhase = phaseRank(oEntry.phase) >= phaseRank(tEntry.phase) ? oEntry.phase : tEntry.phase;
            const resolvedStrict = resolveStrictUnpriced3Way(bStrict, Boolean(oEntry.strictUnpriced), Boolean(tEntry.strictUnpriced));
            const strictEntry = resolvedStrict ? (oEntry.strictUnpriced ? oEntry : tEntry) : null;
            if (strictEntry) {
                mergedLedger[id] = {
                    ...strictEntry,
                    costUsd: 0,
                    pricedCalls: 0,
                    unpricedCalls: Math.max(1, strictEntry.unpricedCalls),
                    strictUnpriced: true,
                    inputTokens: Math.max(oEntry.inputTokens, tEntry.inputTokens),
                    outputTokens: Math.max(oEntry.outputTokens, tEntry.outputTokens),
                    cacheReadTokens: Math.max(oEntry.cacheReadTokens, tEntry.cacheReadTokens),
                    cacheCreationTokens: Math.max(oEntry.cacheCreationTokens, tEntry.cacheCreationTokens),
                    timestampMs: Math.max(oEntry.timestampMs, tEntry.timestampMs),
                    phase: bestPhase,
                };
                delete mergedLedger[id].modelCosts;
            } else {
                const chosen = !oEntry.strictUnpriced && tEntry.strictUnpriced
                    ? oEntry
                    : (!tEntry.strictUnpriced && oEntry.strictUnpriced
                        ? tEntry
                        : (oEntry.costUsd >= tEntry.costUsd ? oEntry : tEntry));
                mergedLedger[id] = {
                    ...chosen,
                    ...(chosen.modelCosts ? { modelCosts: { ...chosen.modelCosts } } : {}),
                    inputTokens: Math.max(oEntry.inputTokens, tEntry.inputTokens),
                    outputTokens: Math.max(oEntry.outputTokens, tEntry.outputTokens),
                    cacheReadTokens: Math.max(oEntry.cacheReadTokens, tEntry.cacheReadTokens),
                    cacheCreationTokens: Math.max(oEntry.cacheCreationTokens, tEntry.cacheCreationTokens),
                    timestampMs: Math.max(oEntry.timestampMs, tEntry.timestampMs),
                    phase: bestPhase,
                };
                delete mergedLedger[id].strictUnpriced;
            }
        } else if (oEntry && !tEntry) {
            if (clearedOnPeer(oEntry, bEntry, theirs)) { continue; }
            mergedLedger[id] = { ...oEntry, ...(oEntry.modelCosts ? { modelCosts: { ...oEntry.modelCosts } } : {}) };
        } else if (!oEntry && tEntry) {
            if (clearedOnPeer(tEntry, bEntry, ours)) { continue; }
            mergedLedger[id] = { ...tEntry, ...(tEntry.modelCosts ? { modelCosts: { ...tEntry.modelCosts } } : {}) };
        }
        // If `winAct` kept `id` uncompacted at `$1` while the other peer folded `normFoldKey` at `$5`
        // (skipped by `extraOnlyInOtherRollup` because `winAct` still held `id`), upgrade `mergedLedger[id]` (#53.2 / #62.3)!
        const targetUncompacted = mergedLedger[id];
        if (targetUncompacted) {
            const origUncompactedStrict = Boolean(targetUncompacted.strictUnpriced);
            for (const fm of [ours.compactedCallMeta?.[normFoldKey], theirs.compactedCallMeta?.[normFoldKey]]) {
                if (!fm) { continue; }
                const resolvedStrict = resolveStrictUnpriced3Way(bStrict, origUncompactedStrict, Boolean(fm.strictUnpriced));
                if (resolvedStrict) {
                    targetUncompacted.costUsd = 0;
                    targetUncompacted.pricedCalls = 0;
                    targetUncompacted.unpricedCalls = Math.max(1, targetUncompacted.unpricedCalls || 1);
                    targetUncompacted.strictUnpriced = true;
                    targetUncompacted.inputTokens = Math.max(targetUncompacted.inputTokens, fm.inputTokens);
                    targetUncompacted.outputTokens = Math.max(targetUncompacted.outputTokens, fm.outputTokens);
                    targetUncompacted.cacheReadTokens = Math.max(targetUncompacted.cacheReadTokens, fm.cacheReadTokens);
                    targetUncompacted.cacheCreationTokens = Math.max(targetUncompacted.cacheCreationTokens, fm.cacheCreationTokens);
                    targetUncompacted.timestampMs = Math.max(targetUncompacted.timestampMs, fm.timestampMs);
                    targetUncompacted.phase = 'paired';
                    delete targetUncompacted.modelCosts;
                    continue;
                }
                delete targetUncompacted.strictUnpriced;
                targetUncompacted.costUsd = Math.max(targetUncompacted.costUsd, normalizeZero(fm.costUsd));
                targetUncompacted.inputTokens = Math.max(targetUncompacted.inputTokens, fm.inputTokens);
                targetUncompacted.outputTokens = Math.max(targetUncompacted.outputTokens, fm.outputTokens);
                targetUncompacted.cacheReadTokens = Math.max(targetUncompacted.cacheReadTokens, fm.cacheReadTokens);
                targetUncompacted.cacheCreationTokens = Math.max(targetUncompacted.cacheCreationTokens, fm.cacheCreationTokens);
                targetUncompacted.timestampMs = Math.max(targetUncompacted.timestampMs, fm.timestampMs);
                targetUncompacted.phase = 'paired';
                if (!targetUncompacted.pricedCalls && fm.pricedCalls > 0) {
                    targetUncompacted.pricedCalls = fm.pricedCalls;
                    targetUncompacted.unpricedCalls = 0;
                }
                if (fm.dominantModel) {
                    targetUncompacted.dominantModel = fm.dominantModel;
                    targetUncompacted.modelCosts = {
                        ...(targetUncompacted.modelCosts ?? {}),
                        [fm.dominantModel]: Math.max(
                            targetUncompacted.modelCosts?.[fm.dominantModel] ?? 0,
                            targetUncompacted.costUsd > 0 ? targetUncompacted.costUsd : 1e-6,
                        ),
                    };
                }
            }
        }
    }

    // If monotonicFraction already dropped below 1.0 on one host while the other host still had fresh-reset plateau entries,
    // promote plateau entries only if the merged cycle was anchored from fresh reset and not frozen at zero.
    const anchoredFromFreshReset = ours.anchoredFromFreshReset || theirs.anchoredFromFreshReset;
    let promotedPlateauToPaired = false;
    if (monotonicFraction < 1 && !frozenAtZero) {
        for (const [id, entry] of Object.entries(mergedLedger)) {
            if (entry.phase === 'plateau') {
                if (anchoredFromFreshReset) {
                    entry.phase = 'paired';
                    promotedPlateauToPaired = true;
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
    const mergedCompactedSorted = [...mergedCompactedSet].sort(
        (a, b) => ((mergedCompactedMeta[a]?.timestampMs ?? 0) - (mergedCompactedMeta[b]?.timestampMs ?? 0)) || a.localeCompare(b),
    );
    let mergeSliceMinEvictedTs = Infinity;
    if (mergedCompactedSorted.length > MAX_COMPACTED_CALL_IDS) {
        const sliceExcess = mergedCompactedSorted.length - MAX_COMPACTED_CALL_IDS;
        for (let i = 0; i < sliceExcess; i++) {
            const evTs = mergedCompactedMeta[mergedCompactedSorted[i]]?.timestampMs ?? 0;
            if (evTs > 0 && evTs < mergeSliceMinEvictedTs) {
                mergeSliceMinEvictedTs = evTs;
            }
        }
    }
    const mergedCompactedList = mergedCompactedSorted.slice(-MAX_COMPACTED_CALL_IDS);
    const mergedCompactedKeep = new Set(mergedCompactedList);
    for (const k of Object.keys(mergedCompactedMeta)) {
        if (!mergedCompactedKeep.has(k)) {
            delete mergedCompactedMeta[k];
        }
    }
    const mergedCompactedMaxTs = Math.max(ours.compactedMaxTimestampMs ?? 0, theirs.compactedMaxTimestampMs ?? 0);
    const mergedEvictedWatermarkTs = Math.max(
        ours.evictedCallTimestampWatermarkMs ?? 0,
        theirs.evictedCallTimestampWatermarkMs ?? 0,
        Number.isFinite(mergeSliceMinEvictedTs) && mergeSliceMinEvictedTs > 1 ? mergeSliceMinEvictedTs - 1 : 0,
    );

    // Compute pairedBurnFraction & unattributedBurnFraction with exact interval conservation (#39.15, #39.16, #R3.18b/c, #62.2)
    const oPairedEff = resolveEffectivePairedIntervals(ours);
    const tPairedEff = resolveEffectivePairedIntervals(theirs);
    const oUnattribEff = resolveEffectiveUnattributedIntervals(ours, oPairedEff);
    const tUnattribEff = resolveEffectiveUnattributedIntervals(theirs, tPairedEff);

    const augmentWithUnrepresentedPreIntervals = (
        h: QuotaCapActiveCycle,
        pairedBase: Array<[number, number]>,
        unattribBase: Array<[number, number]>,
    ): { intervals: Array<[number, number]>; excessAboveOne: number } => {
        const unrep = Math.max(0, h.pairedBurnFraction - sumBurnIntervals(pairedBase));
        if (unrep <= 1e-9) {
            return { intervals: pairedBase, excessAboveOne: 0 };
        }
        let maxHi = h.monotonicFraction;
        for (const [, hi] of pairedBase) {
            if (hi > maxHi) { maxHi = hi; }
        }
        for (const [, hi] of unattribBase) {
            if (hi > maxHi) { maxHi = hi; }
        }
        for (const [, hi] of h.unattributedIntervals ?? []) {
            if (hi > maxHi) { maxHi = hi; }
        }
        const synthHi = Math.min(1, maxHi + unrep);
        const nextIntervals = synthHi > maxHi + 1e-9
            ? mergeBurnIntervals([...pairedBase, [maxHi, synthHi]])
            : pairedBase;
        const excessAboveOne = Math.max(0, maxHi + unrep - 1);
        return { intervals: nextIntervals, excessAboveOne };
    };

    const oAug = augmentWithUnrepresentedPreIntervals(ours, oPairedEff, oUnattribEff);
    const tAug = augmentWithUnrepresentedPreIntervals(theirs, tPairedEff, tUnattribEff);

    let mergedPairedIntervals = mergeBurnIntervals([...oAug.intervals, ...tAug.intervals]);
    let rawUnattrib = mergeBurnIntervals([...oUnattribEff, ...tUnattribEff]);

    const mergedFirstPostPlateau = ours.firstPostPlateauFraction !== undefined && theirs.firstPostPlateauFraction !== undefined
        ? Math.max(ours.firstPostPlateauFraction, theirs.firstPostPlateauFraction)
        : (ours.firstPostPlateauFraction ?? theirs.firstPostPlateauFraction);

    // When a fresh-reset `'plateau'` entry on one host is promoted to `'paired'` because the peer observed
    // the initial drop below `1.0`, transfer ONLY `[firstPostPlateauFraction, 1]` (#39.15 / #R3.18c)!
    if (promotedPlateauToPaired && monotonicFraction < 1) {
        const alreadyCoversOne = mergedPairedIntervals.some(([, hi]) => hi >= 1 - 1e-9);
        if (!alreadyCoversOne) {
            const topUnattrib = rawUnattrib.find(([, hi]) => hi >= 1 - 1e-9);
            const transferLo = mergedFirstPostPlateau !== undefined && mergedFirstPostPlateau >= monotonicFraction && mergedFirstPostPlateau < 1
                ? mergedFirstPostPlateau
                : (topUnattrib ? topUnattrib[0] : monotonicFraction);
            mergedPairedIntervals = mergeBurnIntervals([...mergedPairedIntervals, [transferLo, 1]]);
        }
    }

    const mergedUnattributedIntervals = subtractBurnIntervals(rawUnattrib, mergedPairedIntervals);
    const oImplicitFloor = Math.max(0, ours.pairedBurnFraction - sumBurnIntervals(oPairedEff)) > 1e-9 ? ours.pairedBurnFraction : 0;
    const tImplicitFloor = Math.max(0, theirs.pairedBurnFraction - sumBurnIntervals(tPairedEff)) > 1e-9 ? theirs.pairedBurnFraction : 0;
    const mergedLegacyBurnFloor = clamp01(normalizeZero(
        Math.max(ours.legacyPairedBurnFloor ?? 0, theirs.legacyPairedBurnFloor ?? 0, oImplicitFloor, tImplicitFloor),
    ));
    const mergedPairedBurn = clamp01(normalizeZero(
        Math.max(
            sumBurnIntervals(mergedPairedIntervals) + Math.max(oAug.excessAboveOne, tAug.excessAboveOne),
            mergedLegacyBurnFloor,
        ),
    ));
    const mergedUnattributedBurn = sumBurnIntervals(mergedUnattributedIntervals);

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
        unattributedBurnFraction: mergedUnattributedBurn,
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
        pairedIntervals: mergedPairedIntervals,
        unattributedIntervals: mergedUnattributedIntervals,
        ...(mergedCompactedList.length > 0 ? { compactedCallIds: mergedCompactedList } : {}),
        ...(Object.keys(mergedCompactedMeta).length > 0 ? { compactedCallMeta: mergedCompactedMeta } : {}),
        ...(mergedCompactedMaxTs > 0 ? { compactedMaxTimestampMs: mergedCompactedMaxTs } : {}),
        ...(mergedEvictedWatermarkTs > 0 ? { evictedCallTimestampWatermarkMs: mergedEvictedWatermarkTs } : {}),
        ...(mergedLegacyBurnFloor > 1e-9 ? { legacyPairedBurnFloor: mergedLegacyBurnFloor } : {}),
        ...(mergedFirstPostPlateau !== undefined ? { firstPostPlateauFraction: mergedFirstPostPlateau } : {}),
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

// A reset to an untouched window has no deadline yet. A late receipt can
// include new calls in the base window, so compare its epoch, not its ledger.
function restartedWithoutDeadline(
    base: QuotaCapActiveCycle | undefined, next: QuotaCapActiveCycle, peer: QuotaCapActiveCycle,
): boolean {
    if (!base || next.resetEpoch !== null || next.startedAtMs <= Math.max(base.startedAtMs, peer.startedAtMs)) {
        return false;
    }
    if (base.resetEpoch === null) { return peer.resetEpoch === null && peer.startedAtMs === base.startedAtMs; }
    return peer.resetEpoch !== null && sameEpochCycle(base, peer);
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

    if (deepEqualJson(oState, tState)) {
        return oState;
    }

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
            // Check the common ancestor first, even when the restart was
            // inside the clock jitter tolerance of the previous window.
            const oursRestarted = restartedWithoutDeadline(bAct, oAct, tAct);
            const theirsRestarted = restartedWithoutDeadline(bAct, tAct, oAct);
            if (!oursRestarted && !theirsRestarted && sameEpochCycle(oAct, tAct)) {
                mergedActive[k] = mergeSameEpochActiveCycles(parsed.window, bAct, oAct, tAct);
            } else {
                const oEpoch = oAct.resetEpoch ?? oAct.startedAtMs;
                const tEpoch = tAct.resetEpoch ?? tAct.startedAtMs;
                const preferOurs = oursRestarted || (!theirsRestarted && oEpoch > tEpoch);
                const [older, newer] = preferOurs ? [tAct, oAct] : [oAct, tAct];
                const autoSettled = buildSettledCycleFromActive(older, newer.startedAtMs || older.lastObservedAtMs);
                if (autoSettled) {
                    extraSettledFromRollover[k] = [...(extraSettledFromRollover[k] ?? []), autoSettled];
                }
                const active = cloneActiveCycle(newer);
                if (oursRestarted || theirsRestarted) {
                    // Carry only replay protection, never pending spend, across the reset.
                    const carry = new Set([...(older.compactedCallIds ?? []), ...older.seenCallIds]);
                    for (const id of active.seenCallIds) { carry.delete(id); }
                    active.seenCallIds = [...carry, ...active.seenCallIds].slice(-MAX_ACTIVE_SEEN_CALL_IDS);
                }
                mergedActive[k] = active;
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

// ─── Empirical Cache Warmth, 32-Case Truth Table & D15 Spend Engine ──────────
// Pure TypeScript math — zero VS Code, DOM, or external npm dependencies.
//
// Enforces:
// - 32-case cache eligibility truth table (`(read > 0 || totalWrite > 0)` checked FIRST regardless
//   of `cacheTelemetryAvailable`; `(0, 0)` with `cacheTelemetryAvailable === true && totalPrompt > 0`
//   -> `0%` `'cold_miss'`; else `'unreported'` `tokenReusePct: null`)
// - `D15` thinking-token independent spend (`(totalPrompt > 0 || outTotal > 0 || thinking > 0)`,
//   `responseOut = Math.max(0, outTotal - thinking)`, `T_think * r_think / 1_000_000` once)
// - `'unclassified'` residual `cacheCreation` preservation (`unclassifiedWrite = max(0, writeTotal - splitSum)`)
// - `costNoCache > 1e-12` guard against `1e-310` underflow/NaN + negative net savings on high write surcharges
// - Decoupled Token Reuse % vs Prefix Retention % vs Net Cost Savings % + short-idle `prefix_invalidated`
// - Contiguous `modelFamilyEpochId` (`Claude[1] -> Gemini[2] -> Claude[3]`) & Gemini 4 4-band implicit warmth
//   (`<1h` [`<15m` high / `15–60m` moderate], `1–2h` aging, `2–6h` low_residual, `>=6h` likely_cold)
//   vs Anthropic Claude ephemeral `~5m` (`180s/300s`) and `1h` (`2700s/3600s`) TTL countdowns.

import { getModelBaseName, getModelEffortFamily, getQuotaPoolKey, resolveModelId } from '../models';
import {
    cacheWriteRates,
    DEFAULT_PRICING,
    findPricingForDate,
    type ModelPricing,
    type OrchestratorPricingMode,
} from '../pricing-store';

// ─── Constants & Types ───────────────────────────────────────────────────────

export const SAFE_EMPIRICAL_TOK_CAP = 1e12;
export const TINY_COST_DENOMINATOR_FLOOR_USD = 1e-12;

export const GEMINI_WARM_HIGH_SECONDS = 15 * 60;          // 900s (15m)
export const GEMINI_WARM_MODERATE_SECONDS = 60 * 60;      // 3600s (1h)
export const GEMINI_AGING_SECONDS = 2 * 60 * 60;          // 7200s (2h)
export const GEMINI_LOW_RESIDUAL_SECONDS = 6 * 60 * 60;   // 21600s (6h)

export const CLAUDE_5M_COOLING_SECONDS = 180;             // 3m warning
export const CLAUDE_5M_EXPIRE_SECONDS = 300;              // 5m cold
export const CLAUDE_1H_COOLING_SECONDS = 2700;            // 45m cooling boundary
export const CLAUDE_1H_EXPIRE_SECONDS = 3600;             // 60m cold

export type CacheReadoutState = 'warm_hit' | 'warming_write' | 'cold_miss' | 'unreported';
export type CacheWriteTtlAttribution = 'none' | 'exact_split' | 'unclassified';
export type CacheInvalidationReason =
    | 'none'
    | 'model_family_switch'
    | 'compaction_reset'
    | 'branch_rewind'
    | 'idle_timeout'
    | 'prefix_invalidated';

export type CacheWarmthFamilyKind = 'gemini_implicit' | 'claude_ephemeral' | 'other_provider';
export type GeminiWarmthBand = 'under_1h' | '1h_to_2h' | '2h_to_6h' | 'over_6h';
export type EmpiricalWarmthState =
    | 'warm_high'
    | 'warm_moderate'
    | 'aging'
    | 'cooling'
    | 'low_residual'
    | 'likely_cold'
    | 'unknown';

export interface PromptCacheMetricsInput {
    inputTokens?: number | null;
    cacheReadTokens?: number | null;
    cacheCreationTokens?: number | null;
    cacheCreation5mTokens?: number | null;
    cacheCreation1hTokens?: number | null;
    outputTokens?: number | null;
    thinkingTokens?: number | null;
    responseTokens?: number | null;
    cacheTelemetryAvailable?: boolean | null;

    /** Previous turn's cached/total context tokens for decoupled Prefix Retention % & short-idle invalidation. */
    previousContextTokens?: number | null;
    idleSeconds?: number | null;
    previousModelFamilyEpochId?: number | null;
    currentModelFamilyEpochId?: number | null;
    compactionOccurred?: boolean;
    branchRewound?: boolean;
    claudeTtlMode?: '5m' | '1h';

    /** Optional pricing lookup inputs (or direct `pricing` object). */
    pricing?: ModelPricing | null;
    model?: string;
    createdAt?: string | number | Date;
    customPricing?: Record<string, ModelPricing>;
    orchestratorPricingMode?: OrchestratorPricingMode;
}

export interface PromptCacheMetricsResult {
    cacheEligible: boolean;
    readoutState: CacheReadoutState;
    uncachedInputTokens: number;
    cacheReadTokens: number;
    totalCacheWriteTokens: number;
    effectiveWrite5mTokens: number;
    effectiveWrite1hTokens: number;
    unclassifiedWriteTokens: number;
    writeTtlAttribution: CacheWriteTtlAttribution;
    totalPromptTokens: number;
    effectiveOutputTokens: number;
    responseOutputTokens: number;
    thinkingTokens: number;

    /** `cacheRead / totalPrompt * 100` (`null` when `cacheEligible === false`). */
    tokenReusePct: number | null;
    tokenReuseDisplayText: string;
    /** `min(100, cacheRead / previousContextTokens * 100)` (`null` when no prior turn baseline). */
    prefixRetentionPct: number | null;
    invalidationReason: CacheInvalidationReason;

    // ── D15 Priced Spend & Savings (`null` when model is unpriced or 0 billable tokens) ──
    isPriced: boolean;
    inputActualCostUsd: number | null;
    inputBaselineNoCacheCostUsd: number | null;
    outputResponseCostUsd: number | null;
    thinkingCostUsd: number | null;
    actualTotalCostUsd: number | null;
    baselineNoCacheTotalCostUsd: number | null;
    /** Positive when cache saved money; negative when cache-write surcharge exceeded read savings. */
    netCacheSavingsUsd: number | null;
    /** Guarded by `inputBaselineNoCacheCostUsd > 1e-12` (`null` on tiny/zero denominator). */
    netPromptCostSavingsPct: number | null;
    /** Guarded by `baselineNoCacheTotalCostUsd > 1e-12` (`null` on tiny/zero denominator). */
    netTotalCostSavingsPct: number | null;
    /** Uncached-to-cached input tariff ratio (e.g. `20` on Carbon `$4.00 / $0.20` when cold!). */
    uncachedVsCachedInputPriceRatio: number | null;
}

export interface EmpiricalWarmthInput {
    model: string;
    lastEventMs: number | null | undefined;
    nowMs: number;
    anchorModelFamilyEpochId?: number | null;
    currentModelFamilyEpochId?: number | null;
    claudeTtlMode?: '5m' | '1h';
}

export interface EmpiricalWarmthEvaluation {
    familyKind: CacheWarmthFamilyKind;
    canonicalFamilyKey: string;
    warmthState: EmpiricalWarmthState;
    geminiBand: GeminiWarmthBand | null;
    geminiSubBand: 'high_under_15m' | 'moderate_15m_60m' | 'aging_1h_2h' | 'low_residual_2h_6h' | 'likely_cold_over_6h' | null;
    idleSeconds: number | null;
    /** Non-null countdown ONLY on explicit TTL providers (Claude 5m/1h) or `0` when cold (`>= 6h` Gemini / expired Claude). */
    countdownSeconds: number | null;
    epochMismatchInvalidated: boolean;
}

export interface ContiguousFamilyEpochEntry {
    callIndex: number;
    canonicalFamilyKey: string;
    modelFamilyEpochId: number;
}

// ─── Safe Token & Display Clamping ───────────────────────────────────────────

export function safeEmpiricalTok(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        return 0;
    }
    return Math.min(SAFE_EMPIRICAL_TOK_CAP, Math.round(value));
}

/**
 * Endpoint-preserving percentage display formatter:
 * - `null` / non-finite -> `'—'`
 * - Exact `0` -> `'0%'`, exact `100` -> `'100%'`
 * - Positive `(0, 0.1)` -> `'<0.1%'` (or `'<0.01%'` in `highPrecision` mode)
 * - Near-100 `(99.9, 100)` -> `'99.9%'` (or `'99.99%'` in `highPrecision` mode, NEVER rounding `99.99%` to `'100%'`!)
 */
export function formatBoundedCachePct(
    pct: number | null | undefined,
    options: { highPrecision?: boolean } = {},
): string {
    if (pct === null || pct === undefined || !Number.isFinite(pct) || pct < 0) {
        return '—';
    }
    if (pct === 0) { return '0%'; }
    if (pct >= 100) { return '100%'; }
    if (options.highPrecision) {
        if (pct < 0.01) { return '<0.01%'; }
        if (pct > 99.99) { return '99.99%'; }
        return `${(Math.round(pct * 100) / 100).toFixed(2).replace(/\.?0+$/, '')}%`;
    }
    if (pct < 0.1) { return '<0.1%'; }
    if (pct > 99.9) { return '99.9%'; }
    return `${(Math.round(pct * 10) / 10).toFixed(1).replace(/\.0$/, '')}%`;
}

// ─── Canonical Model Family & Contiguous `modelFamilyEpochId` ────────────────

export function resolveCacheModelFamily(model: string): {
    familyKind: CacheWarmthFamilyKind;
    canonicalFamilyKey: string;
} {
    const clean = (model || '').trim();
    if (!clean) {
        return { familyKind: 'other_provider', canonicalFamilyKey: 'unknown' };
    }
    const resolved = (resolveModelId(clean) || clean).toLowerCase();
    if (resolved === 'model_placeholder_m669') {
        const label = getModelBaseName(clean);
        const family = /^gemini helium \(orchestrator\)$/i.test(label) ? 'gemini-helium'
            : /^gemini 4 hydrogen \(orchestrator\)$/i.test(label) ? 'gemini-4-hydrogen' : resolved;
        return { familyKind: 'gemini_implicit', canonicalFamilyKey: family };
    }
    const tier = getModelEffortFamily(clean);
    if (tier && getQuotaPoolKey(clean) === 'gemini' && !/^gemini-[23][.-]/.test(tier.stem)) {
        return { familyKind: 'gemini_implicit', canonicalFamilyKey: tier.stem.replace(/-tiered$/, '') };
    }
    if (/^gemini[-_ ]helium(?:[-_ ]tiered)?$/i.test(clean)) {
        return { familyKind: 'gemini_implicit', canonicalFamilyKey: 'gemini-helium' };
    }
    if (tier?.stem.startsWith('claude-') && getQuotaPoolKey(clean) === 'premium') {
        return { familyKind: 'claude_ephemeral', canonicalFamilyKey: tier.stem.replace(/-(\d+)-(\d+)$/, '-$1.$2') };
    }

    if (
        resolved.includes('claude')
        || /^model_placeholder_m(?:26|35|400|401|402|403|404|405)$/i.test(resolved)
    ) {
        if (resolved.includes('opus-5') || /^model_placeholder_m40[012]$/i.test(resolved)) {
            return { familyKind: 'claude_ephemeral', canonicalFamilyKey: 'claude-opus-5.5' };
        }
        if (resolved.includes('sonnet-5') || /^model_placeholder_m40[345]$/i.test(resolved)) {
            return { familyKind: 'claude_ephemeral', canonicalFamilyKey: 'claude-sonnet-5.5' };
        }
        if (resolved.includes('opus-4') || resolved === 'model_placeholder_m26') {
            return { familyKind: 'claude_ephemeral', canonicalFamilyKey: 'claude-opus-4.6' };
        }
        return { familyKind: 'claude_ephemeral', canonicalFamilyKey: 'claude-sonnet-4.6' };
    }

    if (
        /^gemini[-_ ](?:4[-_ ])?(?:neon|carbon|hydrogen|argon)$|^gemini[-_ ][23](?:[. _-]|$)/i.test(resolved)
        || /^model_placeholder_m(?:53[0-57]|52[5-8]|578|667|681|427|437|438|417|418|419|31[89]|32[02]|29[89]|300|7[123]|84|133|20|187|198|50|18|16|36)$/i.test(resolved)
        || resolved.startsWith('model_google_gemini_')
    ) {
        if (/neon|m53[23457]/i.test(resolved)) {
            return { familyKind: 'gemini_implicit', canonicalFamilyKey: 'gemini-4-neon' };
        }
        if (/hydrogen|m52[5-8]|m53[01]|m578/i.test(resolved)) {
            return { familyKind: 'gemini_implicit', canonicalFamilyKey: 'gemini-4-hydrogen' };
        }
        if (/carbon|m427|m43[78]|m667/i.test(resolved)) {
            return { familyKind: 'gemini_implicit', canonicalFamilyKey: 'gemini-4-carbon' };
        }
        if (/argon|m41[789]|m681/i.test(resolved)) {
            return { familyKind: 'gemini_implicit', canonicalFamilyKey: 'gemini-4-argon' };
        }
        return { familyKind: 'gemini_implicit', canonicalFamilyKey: 'gemini-3-family' };
    }

    if (resolved.includes('gpt-oss') || resolved.includes('openai')) {
        return { familyKind: 'other_provider', canonicalFamilyKey: 'gpt-oss-120b' };
    }

    return { familyKind: 'other_provider', canonicalFamilyKey: resolved };
}

/**
 * Assign contiguous `modelFamilyEpochId` (`1 -> 2 -> 3 ...`) across chronological calls.
 * Switching `Claude (1) -> Gemini (2) -> Claude (3)` assigns epoch `3` (NEVER reusing `1`!)
 * so post-switch Claude warmth never inherits pre-switch timestamps.
 */
export function buildContiguousFamilyEpochs(
    models: readonly string[],
): ContiguousFamilyEpochEntry[] {
    const out: ContiguousFamilyEpochEntry[] = [];
    let currentFamily = '';
    let epochId = 0;

    for (let i = 0; i < models.length; i++) {
        const { canonicalFamilyKey } = resolveCacheModelFamily(models[i]);
        if (i === 0 || canonicalFamilyKey !== currentFamily) {
            epochId += 1;
            currentFamily = canonicalFamilyKey;
        }
        out.push({
            callIndex: i,
            canonicalFamilyKey,
            modelFamilyEpochId: epochId,
        });
    }
    return out;
}

export class ModelFamilyEpochTracker {
    private currentFamilyKey: string | null = null;
    private currentEpochId = 0;

    public observeModel(model: string): { canonicalFamilyKey: string; modelFamilyEpochId: number; switched: boolean } {
        const { canonicalFamilyKey } = resolveCacheModelFamily(model);
        if (this.currentFamilyKey === null || this.currentFamilyKey !== canonicalFamilyKey) {
            const switched = this.currentFamilyKey !== null;
            this.currentFamilyKey = canonicalFamilyKey;
            this.currentEpochId += 1;
            return { canonicalFamilyKey, modelFamilyEpochId: this.currentEpochId, switched };
        }
        return { canonicalFamilyKey, modelFamilyEpochId: this.currentEpochId, switched: false };
    }

    public getState(): { canonicalFamilyKey: string | null; modelFamilyEpochId: number } {
        return { canonicalFamilyKey: this.currentFamilyKey, modelFamilyEpochId: this.currentEpochId };
    }

    public reset(): void {
        this.currentFamilyKey = null;
        this.currentEpochId = 0;
    }
}

// ─── Empirical Warmth Band Evaluator (Gemini 4 4-Band vs Claude 5m/1h) ───────

export function evaluateEmpiricalCacheWarmth(input: EmpiricalWarmthInput): EmpiricalWarmthEvaluation {
    const { familyKind, canonicalFamilyKey } = resolveCacheModelFamily(input.model);

    // Contiguous epoch mismatch (e.g. switched away and back) -> immediately cold/invalidated!
    if (
        typeof input.anchorModelFamilyEpochId === 'number'
        && typeof input.currentModelFamilyEpochId === 'number'
        && input.anchorModelFamilyEpochId !== input.currentModelFamilyEpochId
    ) {
        return {
            familyKind,
            canonicalFamilyKey,
            warmthState: 'likely_cold',
            geminiBand: familyKind === 'gemini_implicit' ? 'over_6h' : null,
            geminiSubBand: familyKind === 'gemini_implicit' ? 'likely_cold_over_6h' : null,
            idleSeconds: null,
            countdownSeconds: 0,
            epochMismatchInvalidated: true,
        };
    }

    if (
        typeof input.lastEventMs !== 'number'
        || !Number.isFinite(input.lastEventMs)
        || !Number.isFinite(input.nowMs)
        || input.nowMs < input.lastEventMs
    ) {
        return {
            familyKind,
            canonicalFamilyKey,
            warmthState: 'unknown',
            geminiBand: null,
            geminiSubBand: null,
            idleSeconds: null,
            countdownSeconds: null,
            epochMismatchInvalidated: false,
        };
    }

    const idleSeconds = (input.nowMs - input.lastEventMs) / 1000;

    if (familyKind === 'gemini_implicit') {
        if (idleSeconds < GEMINI_WARM_HIGH_SECONDS) {
            return {
                familyKind,
                canonicalFamilyKey,
                warmthState: 'warm_high',
                geminiBand: 'under_1h',
                geminiSubBand: 'high_under_15m',
                idleSeconds,
                countdownSeconds: null,
                epochMismatchInvalidated: false,
            };
        }
        if (idleSeconds < GEMINI_WARM_MODERATE_SECONDS) {
            return {
                familyKind,
                canonicalFamilyKey,
                warmthState: 'warm_moderate',
                geminiBand: 'under_1h',
                geminiSubBand: 'moderate_15m_60m',
                idleSeconds,
                countdownSeconds: null,
                epochMismatchInvalidated: false,
            };
        }
        if (idleSeconds < GEMINI_AGING_SECONDS) {
            return {
                familyKind,
                canonicalFamilyKey,
                warmthState: 'aging',
                geminiBand: '1h_to_2h',
                geminiSubBand: 'aging_1h_2h',
                idleSeconds,
                countdownSeconds: null,
                epochMismatchInvalidated: false,
            };
        }
        if (idleSeconds < GEMINI_LOW_RESIDUAL_SECONDS) {
            return {
                familyKind,
                canonicalFamilyKey,
                warmthState: 'low_residual',
                geminiBand: '2h_to_6h',
                geminiSubBand: 'low_residual_2h_6h',
                idleSeconds,
                countdownSeconds: null,
                epochMismatchInvalidated: false,
            };
        }
        return {
            familyKind,
            canonicalFamilyKey,
            warmthState: 'likely_cold',
            geminiBand: 'over_6h',
            geminiSubBand: 'likely_cold_over_6h',
            idleSeconds,
            countdownSeconds: 0,
            epochMismatchInvalidated: false,
        };
    }

    if (familyKind === 'claude_ephemeral') {
        const is1h = input.claudeTtlMode === '1h';
        const coolingSec = is1h ? CLAUDE_1H_COOLING_SECONDS : CLAUDE_5M_COOLING_SECONDS;
        const expireSec = is1h ? CLAUDE_1H_EXPIRE_SECONDS : CLAUDE_5M_EXPIRE_SECONDS;
        if (idleSeconds >= expireSec) {
            return {
                familyKind,
                canonicalFamilyKey,
                warmthState: 'likely_cold',
                geminiBand: null,
                geminiSubBand: null,
                idleSeconds,
                countdownSeconds: 0,
                epochMismatchInvalidated: false,
            };
        }
        const remaining = Math.max(0, Math.ceil(expireSec - idleSeconds));
        return {
            familyKind,
            canonicalFamilyKey,
            warmthState: idleSeconds >= coolingSec ? 'cooling' : 'warm_high',
            geminiBand: null,
            geminiSubBand: null,
            idleSeconds,
            countdownSeconds: remaining,
            epochMismatchInvalidated: false,
        };
    }

    return {
        familyKind,
        canonicalFamilyKey,
        warmthState: 'unknown',
        geminiBand: null,
        geminiSubBand: null,
        idleSeconds,
        countdownSeconds: null,
        epochMismatchInvalidated: false,
    };
}

// ─── 32-Case Truth Table & D15 Spend / Savings Calculator ────────────────────

export function computePromptCacheMetrics(input: PromptCacheMetricsInput): PromptCacheMetricsResult {
    const uncachedInputTokens = safeEmpiricalTok(input.inputTokens);
    const cacheReadTokens = safeEmpiricalTok(input.cacheReadTokens);
    const rawWriteTotal = safeEmpiricalTok(input.cacheCreationTokens);
    const effectiveWrite5mTokens = safeEmpiricalTok(input.cacheCreation5mTokens);
    const effectiveWrite1hTokens = safeEmpiricalTok(input.cacheCreation1hTokens);

    const explicitSplitSum = Math.min(SAFE_EMPIRICAL_TOK_CAP, effectiveWrite5mTokens + effectiveWrite1hTokens);
    const totalCacheWriteTokens = Math.max(rawWriteTotal, explicitSplitSum);
    const unclassifiedWriteTokens = totalCacheWriteTokens - explicitSplitSum;

    const writeTtlAttribution: CacheWriteTtlAttribution = totalCacheWriteTokens === 0
        ? 'none'
        : (unclassifiedWriteTokens === 0 && explicitSplitSum > 0 ? 'exact_split' : 'unclassified');

    const totalPromptTokens = Math.min(
        SAFE_EMPIRICAL_TOK_CAP,
        uncachedInputTokens + cacheReadTokens + totalCacheWriteTokens,
    );

    const rawOutTotal = safeEmpiricalTok(input.outputTokens);
    const thinkingTokens = safeEmpiricalTok(input.thinkingTokens);
    const explicitResponse = safeEmpiricalTok(input.responseTokens);
    const effectiveOutputTokens = rawOutTotal > 0
        ? rawOutTotal
        : Math.min(SAFE_EMPIRICAL_TOK_CAP, thinkingTokens + explicitResponse);
    // D15: thinkingTokens is a subset of outputTokens; when outputTokens === 0 & thinkingTokens > 0,
    // responseOutputTokens stays 0 and thinkingTokens is priced independently!
    const responseOutputTokens = Math.max(0, effectiveOutputTokens - thinkingTokens);

    // ── 32-Case Cache Eligibility Truth Table ──
    let cacheEligible: boolean;
    let readoutState: CacheReadoutState;
    let tokenReusePct: number | null;

    if (cacheReadTokens > 0 || totalCacheWriteTokens > 0) {
        // Observed cache tokens ALWAYS prove cache eligibility regardless of `cacheTelemetryAvailable`!
        cacheEligible = true;
        readoutState = cacheReadTokens > 0 ? 'warm_hit' : 'warming_write';
        tokenReusePct = totalPromptTokens > 0 ? (cacheReadTokens / totalPromptTokens) * 100 : 0;
    } else if (input.cacheTelemetryAvailable === true && totalPromptTokens > 0) {
        cacheEligible = true;
        readoutState = 'cold_miss';
        tokenReusePct = 0;
    } else {
        cacheEligible = false;
        readoutState = 'unreported';
        tokenReusePct = null;
    }

    const tokenReuseDisplayText = formatBoundedCachePct(tokenReusePct);

    // ── Decoupled Prefix Retention % & Short-Idle Invalidation ──
    const hasPrevCtx = typeof input.previousContextTokens === 'number'
        && Number.isFinite(input.previousContextTokens)
        && input.previousContextTokens > 0;
    const prevCtx = hasPrevCtx ? safeEmpiricalTok(input.previousContextTokens) : 0;
    const prefixRetentionPct = cacheEligible && prevCtx > 0
        ? Math.min(100, (cacheReadTokens / prevCtx) * 100)
        : null;

    let invalidationReason: CacheInvalidationReason = 'none';
    const retentionDropped = cacheEligible && prevCtx > 0 && (prefixRetentionPct !== null && prefixRetentionPct < 15);
    if (retentionDropped || readoutState === 'cold_miss') {
        if (
            typeof input.previousModelFamilyEpochId === 'number'
            && typeof input.currentModelFamilyEpochId === 'number'
            && input.previousModelFamilyEpochId !== input.currentModelFamilyEpochId
        ) {
            invalidationReason = 'model_family_switch';
        } else if (input.compactionOccurred === true) {
            invalidationReason = 'compaction_reset';
        } else if (input.branchRewound === true) {
            invalidationReason = 'branch_rewind';
        } else {
            const ttlSec = input.claudeTtlMode === '1h' ? CLAUDE_1H_EXPIRE_SECONDS : CLAUDE_5M_EXPIRE_SECONDS;
            const fam = input.model ? resolveCacheModelFamily(input.model).familyKind : 'other_provider';
            const expireThreshold = fam === 'gemini_implicit' ? GEMINI_WARM_MODERATE_SECONDS : ttlSec;
            if (typeof input.idleSeconds === 'number' && Number.isFinite(input.idleSeconds)) {
                invalidationReason = input.idleSeconds >= expireThreshold ? 'idle_timeout' : 'prefix_invalidated';
            } else if (prevCtx > 0) {
                invalidationReason = 'prefix_invalidated';
            }
        }
    }

    // ── D15 Spend & Net Cost Savings Calculation ──
    const resolvedPricing = input.pricing !== undefined
        ? input.pricing
        : (input.model
            ? findPricingForDate(
                input.model,
                input.customPricing ?? {},
                input.createdAt ?? '',
                DEFAULT_PRICING,
                input.orchestratorPricingMode,
            )
            : null);

    // Match request history: a write without a TTL counts toward occupancy
    // and reuse only. Include the same classified tokens on both cost sides.
    const pricedPromptTokens = Math.min(SAFE_EMPIRICAL_TOK_CAP, uncachedInputTokens + cacheReadTokens + explicitSplitSum);
    const hasBillableTokens = pricedPromptTokens > 0 || effectiveOutputTokens > 0 || thinkingTokens > 0;
    // A dated rate can establish the input price while leaving writes unknown.
    const rates = resolvedPricing && explicitSplitSum ? cacheWriteRates(resolvedPricing) : {};
    const missingWriteRate = (effectiveWrite5mTokens > 0 && rates.cacheWrite5m === undefined)
        || (effectiveWrite1hTokens > 0 && rates.cacheWrite1h === undefined);
    if (!resolvedPricing || !hasBillableTokens || missingWriteRate) {
        const uncachedVsCachedInputPriceRatio = resolvedPricing
            && resolvedPricing.cacheRead > 0
            && resolvedPricing.input > resolvedPricing.cacheRead
            && uncachedInputTokens > 0
            && cacheReadTokens === 0
            ? resolvedPricing.input / resolvedPricing.cacheRead
            : null;

        return {
            cacheEligible,
            readoutState,
            uncachedInputTokens,
            cacheReadTokens,
            totalCacheWriteTokens,
            effectiveWrite5mTokens,
            effectiveWrite1hTokens,
            unclassifiedWriteTokens,
            writeTtlAttribution,
            totalPromptTokens,
            effectiveOutputTokens,
            responseOutputTokens,
            thinkingTokens,
            tokenReusePct,
            tokenReuseDisplayText,
            prefixRetentionPct,
            invalidationReason,
            isPriced: Boolean(resolvedPricing) && totalCacheWriteTokens === 0,
            inputActualCostUsd: null,
            inputBaselineNoCacheCostUsd: null,
            outputResponseCostUsd: null,
            thinkingCostUsd: null,
            actualTotalCostUsd: null,
            baselineNoCacheTotalCostUsd: null,
            netCacheSavingsUsd: null,
            netPromptCostSavingsPct: null,
            netTotalCostSavingsPct: null,
            uncachedVsCachedInputPriceRatio,
        };
    }

    const rIn = resolvedPricing.input;
    const rRead = resolvedPricing.cacheRead;
    const rOut = resolvedPricing.output;
    const rThink = resolvedPricing.thinking;
    // Divide by 1_000_000 ONCE per component (D15 invariant!)
    const inputActualCostUsd = (
        uncachedInputTokens * rIn
        + cacheReadTokens * rRead
        + effectiveWrite5mTokens * (rates.cacheWrite5m ?? 0)
        + effectiveWrite1hTokens * (rates.cacheWrite1h ?? 0)
    ) / 1_000_000;
    const inputBaselineNoCacheCostUsd = (pricedPromptTokens * rIn) / 1_000_000;
    const outputResponseCostUsd = (responseOutputTokens * rOut) / 1_000_000;
    const thinkingCostUsd = (thinkingTokens * rThink) / 1_000_000;

    const actualTotalCostUsd = inputActualCostUsd + outputResponseCostUsd + thinkingCostUsd;
    const baselineNoCacheTotalCostUsd = inputBaselineNoCacheCostUsd + outputResponseCostUsd + thinkingCostUsd;
    const netCacheSavingsUsd = pricedPromptTokens > 0
        ? (inputBaselineNoCacheCostUsd - inputActualCostUsd)
        : 0;

    const netPromptCostSavingsPct = inputBaselineNoCacheCostUsd > TINY_COST_DENOMINATOR_FLOOR_USD
        ? ((inputBaselineNoCacheCostUsd - inputActualCostUsd) / inputBaselineNoCacheCostUsd) * 100
        : null;
    const netTotalCostSavingsPct = baselineNoCacheTotalCostUsd > TINY_COST_DENOMINATOR_FLOOR_USD
        ? ((baselineNoCacheTotalCostUsd - actualTotalCostUsd) / baselineNoCacheTotalCostUsd) * 100
        : null;

    const uncachedVsCachedInputPriceRatio = rRead > 0 && rIn > rRead && uncachedInputTokens > 0 && cacheReadTokens === 0
        ? rIn / rRead
        : null;

    return {
        cacheEligible,
        readoutState,
        uncachedInputTokens,
        cacheReadTokens,
        totalCacheWriteTokens,
        effectiveWrite5mTokens,
        effectiveWrite1hTokens,
        unclassifiedWriteTokens,
        writeTtlAttribution,
        totalPromptTokens,
        effectiveOutputTokens,
        responseOutputTokens,
        thinkingTokens,
        tokenReusePct,
        tokenReuseDisplayText,
        prefixRetentionPct,
        invalidationReason,
        isPriced: true,
        inputActualCostUsd,
        inputBaselineNoCacheCostUsd,
        outputResponseCostUsd,
        thinkingCostUsd,
        actualTotalCostUsd,
        baselineNoCacheTotalCostUsd,
        netCacheSavingsUsd,
        netPromptCostSavingsPct,
        netTotalCostSavingsPct,
        uncachedVsCachedInputPriceRatio,
    };
}

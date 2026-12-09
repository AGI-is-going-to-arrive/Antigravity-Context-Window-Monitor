// ─── 400-Cell Waffle Allocator (D16) & Compaction / Tool-Trim Simulator ──────
// Pure TypeScript math — zero VS Code, DOM, or external npm dependencies.
//
// Enforces:
// - D16 `allocateWaffle400`: `SAFE_WAFFLE_TOK_CAP = 1e12` clamped per merged partition key AND
//   `usedTokens` / `limitTokens`; `null` on negative / `NaN` / `Infinity` or `(usedTokens == null && partSum === 0)`;
//   literal `0 -> { free: 400 }`; positive fractional `(0, 0.5) -> min 1 token`; unclassified positive
//   residual `safeUsed - partSum > 0 -> 'system'`; divide-before-multiply `(tokens / denom) * 400`;
//   exact `400` Hamilton cells across `0%..105%+` overflow!
// - Space-Saving Simulator anchored strictly to `compactionLimit` (`0.45 / 0.65 / 0.80 / 0.92` invariant
//   across `512K ↔ 1M` display basis toggle), 5 tool-output trim presets (`'off' | 32000 | 16000 | 8000 | 4000`),
//   real dated `pricing-store.ts` tariffs, and conditional `>= 50`-call Claude `5m vs 1h` breakeven analysis.

import { guessContextLimitSpec, resolveModelId } from '../models';
import {
    DEFAULT_PRICING,
    findPricingForDate,
    type ModelPricing,
    type OrchestratorPricingMode,
} from '../pricing-store';
import {
    ALL_CONTEXT_PARTITION_KEYS,
    type ContextPartitionKey,
    USED_CONTEXT_PARTITION_KEYS,
    type UsedContextPartitionKey,
} from './context-anatomy';

// ─── Constants & Types ───────────────────────────────────────────────────────

export const WAFFLE_TOTAL_CELLS = 400;
export const SAFE_WAFFLE_TOK_CAP = 1e12;

export const COMPACTION_SIMULATOR_RATIOS = [0.45, 0.65, 0.80, 0.92] as const;
export type ToolTrimPreset = 'off' | 32_000 | 16_000 | 8_000 | 4_000;
export const TOOL_TRIM_PRESETS: readonly ToolTrimPreset[] = ['off', 32_000, 16_000, 8_000, 4_000] as const;
export const MIN_CALLS_FOR_CLAUDE_TTL_SIMULATOR = 50;

export type Waffle400Allocation = Record<ContextPartitionKey, number>;

export interface WafflePartitionInput {
    key: ContextPartitionKey;
    tokens: number;
}

export interface AllocateWaffle400Input {
    usedTokens: number | null | undefined;
    limitTokens: number | null | undefined;
    partitions?: readonly WafflePartitionInput[] | null;
}

export interface ToolResultCallSample {
    toolName?: string;
    tokens: number;
}

export interface CompactionThresholdScenario {
    ratio: number;
    thresholdTokens: number;
    wouldTriggerNow: boolean;
    projectedPostTriggerTokens: number;
    savedPeakTokensPerTurn: number;
    estSavedUsdPer10Turns: number | null;
}

export interface ToolTrimScenario {
    preset: ToolTrimPreset;
    capTokensPerToolOutput: number | null;
    originalToolResultsTokens: number;
    projectedToolResultsTokens: number;
    savedTokens: number;
    projectedUsedTokens: number;
    projectedCompactionPct: number | null;
    estSavedUsdPerTurn: number | null;
}

export interface ClaudeTtlBreakevenAnalysis {
    observedCallCount: number;
    gapsBetween5mAnd60mCount: number;
    observed5mTo60mMissRate: number;
    write5mUsdPerMillion: number;
    write1hUsdPerMillion: number;
    breakevenMissRate: number;
    recommendedTtl: '5m' | '1h';
    estNetDeltaUsdUsing1h: number;
}

export interface ContextTuningSimulationInput {
    model: string;
    usedTokens: number | null | undefined;
    /** Authoritative compaction ceiling (`512,000` on Gemini 4, `200,000`/`256,000` on Claude). */
    compactionLimit?: number | null;
    /** Display basis toggle (`'compaction'` vs `'native'`); simulator thresholds MUST stay invariant on `compactionLimit`! */
    displayBasis?: 'compaction' | 'native';
    nativeLimit?: number | null;
    fixedBaselineTokens?: number;
    toolResultsTokens?: number;
    toolOutputs?: readonly ToolResultCallSample[];
    /** Inter-call idle gaps in seconds (chronological) for conditional >= 50-call Claude 5m vs 1h breakeven. */
    callIdleGapsSeconds?: readonly number[];
    observedCallCount?: number;
    avgCachedPrefixTokens?: number;
    pricingAt?: string | number | Date;
    customPricing?: Record<string, ModelPricing>;
    orchestratorPricingMode?: OrchestratorPricingMode;
}

export interface ContextTuningSimulationResult {
    anchorCompactionLimit: number | null;
    compactionScenarios: CompactionThresholdScenario[];
    toolTrimScenarios: ToolTrimScenario[];
    /** Present ONLY on Claude models with split 5m/1h write tariffs AND `observedCallCount >= 50`; `null` otherwise. */
    claudeTtlComparison: ClaudeTtlBreakevenAnalysis | null;
}

// ─── D16 `allocateWaffle400` ─────────────────────────────────────────────────

export function allocateWaffle400(input: AllocateWaffle400Input): Waffle400Allocation | null {
    const rawUsed = input.usedTokens;
    // Reject negative, NaN, Infinity, -Infinity immediately with `null`
    if (rawUsed !== null && rawUsed !== undefined && (!Number.isFinite(rawUsed) || rawUsed < 0)) {
        return null;
    }

    // Merge duplicate partition keys (excluding 'free') and clamp EACH merged key to SAFE_WAFFLE_TOK_CAP (1e12)
    const merged: Record<UsedContextPartitionKey, number> = {
        system: 0,
        rules: 0,
        skills: 0,
        tool_calls: 0,
        tool_results: 0,
        chat: 0,
        thinking: 0,
    };

    for (const entry of input.partitions ?? []) {
        if (!entry || entry.key === 'free') { continue; }
        if (!USED_CONTEXT_PARTITION_KEYS.includes(entry.key)) { continue; }
        if (typeof entry.tokens !== 'number' || !Number.isFinite(entry.tokens) || entry.tokens <= 0) {
            continue;
        }
        const nextVal = merged[entry.key] + entry.tokens;
        merged[entry.key] = Math.min(SAFE_WAFFLE_TOK_CAP, nextVal);
    }

    let partSum = 0;
    for (const k of USED_CONTEXT_PARTITION_KEYS) {
        partSum += merged[k];
    }

    // Literal 0 usedTokens -> 400 free cells
    if (rawUsed === 0) {
        return {
            chat: 0,
            skills: 0,
            rules: 0,
            tool_results: 0,
            tool_calls: 0,
            system: 0,
            thinking: 0,
            free: WAFFLE_TOTAL_CELLS,
        };
    }

    let safeUsed: number;
    if (rawUsed === null || rawUsed === undefined) {
        if (partSum <= 0) {
            // Zero evidence -> fail closed (`null`), NEVER fabricate 400 free cells!
            return null;
        }
        safeUsed = Math.min(SAFE_WAFFLE_TOK_CAP, partSum);
    } else {
        // Positive fractional usedTokens in (0, 0.5) MUST floor to at least 1 token so positive occupancy is never erased to 0!
        safeUsed = Math.min(SAFE_WAFFLE_TOK_CAP, Math.max(1, Math.round(rawUsed)));
    }

    // Fold unclassified positive residual (`safeUsed - partSum > 0`) into `'system'`!
    if (safeUsed > partSum) {
        const residual = safeUsed - partSum;
        merged.system = Math.min(SAFE_WAFFLE_TOK_CAP, merged.system + residual);
        partSum = USED_CONTEXT_PARTITION_KEYS.reduce((s, k) => s + merged[k], 0);
    } else if (partSum > safeUsed && partSum > 0) {
        // Scale down over-attributed partitions proportionally to `safeUsed`
        const scale = safeUsed / partSum;
        for (const k of USED_CONTEXT_PARTITION_KEYS) {
            merged[k] = merged[k] * scale;
        }
        partSum = USED_CONTEXT_PARTITION_KEYS.reduce((s, k) => s + merged[k], 0);
    }

    const rawLimit = input.limitTokens;
    const hasValidLimit = typeof rawLimit === 'number' && Number.isFinite(rawLimit) && rawLimit > 0;
    const safeLimit = hasValidLimit
        ? Math.min(SAFE_WAFFLE_TOK_CAP, Math.max(1, Math.round(rawLimit!)))
        : safeUsed;

    const freeTokens = hasValidLimit ? Math.max(0, safeLimit - safeUsed) : 0;
    const denom = partSum + freeTokens;
    if (denom <= 0) {
        return null;
    }

    const values: Record<ContextPartitionKey, number> = {
        ...merged,
        free: freeTokens,
    };

    const alloc = {} as Waffle400Allocation;
    const remainders: Array<{ key: ContextPartitionKey; rem: number; order: number }> = [];
    let floorSum = 0;

    for (let i = 0; i < ALL_CONTEXT_PARTITION_KEYS.length; i++) {
        const key = ALL_CONTEXT_PARTITION_KEYS[i];
        const tok = values[key];
        if (tok <= 0) {
            alloc[key] = 0;
            remainders.push({ key, rem: -1, order: i });
            continue;
        }
        // Divide-before-multiply prevents overflow near 1e12!
        const exactCells = (tok / denom) * WAFFLE_TOTAL_CELLS;
        const fl = Math.floor(exactCells);
        alloc[key] = fl;
        floorSum += fl;
        remainders.push({ key, rem: exactCells - fl, order: i });
    }

    let left = WAFFLE_TOTAL_CELLS - floorSum;
    if (left > 0) {
        remainders.sort((a, b) => (b.rem - a.rem) || (a.order - b.order));
        for (let i = 0; i < remainders.length && left > 0; i++) {
            if (remainders[i].rem < 0) { continue; }
            alloc[remainders[i].key] += 1;
            left -= 1;
        }
    }

    return alloc;
}

// ─── Space-Saving Simulator (Compaction Thresholds, Tool Trim & Claude TTL) ──

function resolveAnchorCompactionLimit(
    model: string,
    explicitCompactionLimit: number | null | undefined,
): number | null {
    if (typeof explicitCompactionLimit === 'number' && Number.isFinite(explicitCompactionLimit) && explicitCompactionLimit > 0) {
        return Math.round(explicitCompactionLimit);
    }
    const cleanModel = (model || '').trim();
    if (!cleanModel) { return null; }
    const guessed = guessContextLimitSpec(cleanModel);
    if (guessed.cpLimit > 0) { return guessed.cpLimit; }
    if (guessed.maxTokens > 0) { return guessed.maxTokens; }
    return null;
}

function isAnthropicClaudeModel(model: string): boolean {
    const clean = (model || '').trim();
    if (!clean) { return false; }
    const resolved = (resolveModelId(clean) || clean).toLowerCase();
    if (resolved.includes('claude')) { return true; }
    return /^model_placeholder_m(?:26|35|400|401|402|403|404|405)$/i.test(resolved);
}

export function simulateContextTuning(input: ContextTuningSimulationInput): ContextTuningSimulationResult {
    // Anchor strictly to `compactionLimit` — invariant across `512K ↔ 1M` `displayBasis` toggle!
    const anchorCompactionLimit = resolveAnchorCompactionLimit(input.model, input.compactionLimit);
    const hasUsed = typeof input.usedTokens === 'number' && Number.isFinite(input.usedTokens) && input.usedTokens >= 0;
    const usedTokens = hasUsed ? Math.round(input.usedTokens!) : 0;
    const fixedBaseline = typeof input.fixedBaselineTokens === 'number' && Number.isFinite(input.fixedBaselineTokens) && input.fixedBaselineTokens >= 0
        ? Math.round(input.fixedBaselineTokens)
        : Math.min(usedTokens, 12_000);

    const pricing = input.pricingAt !== undefined
        ? findPricingForDate(
            input.model,
            input.customPricing ?? {},
            input.pricingAt,
            DEFAULT_PRICING,
            input.orchestratorPricingMode,
        )
        : findPricingForDate(
            input.model,
            input.customPricing ?? {},
            new Date(),
            DEFAULT_PRICING,
            input.orchestratorPricingMode,
        );

    // Effective blended per-turn prompt rate (assuming ~80% warm cache reuse + 20% uncached on active sessions)
    const blendedPromptUsdPerMillion = pricing
        ? (0.8 * pricing.cacheRead + 0.2 * pricing.input)
        : null;

    // 1. Compaction Trigger Ratio Scenarios (`0.45 / 0.65 / 0.80 / 0.92 × compactionLimit`)
    const compactionScenarios: CompactionThresholdScenario[] = anchorCompactionLimit !== null
        ? COMPACTION_SIMULATOR_RATIOS.map(ratio => {
            const thresholdTokens = Math.round(anchorCompactionLimit * ratio);
            const wouldTriggerNow = hasUsed && usedTokens >= thresholdTokens;
            // Post-compaction retains fixed baseline + ~18% summary of compressed dynamic history
            const dynamicAtTrigger = Math.max(0, Math.min(usedTokens || thresholdTokens, thresholdTokens) - fixedBaseline);
            const projectedPostTriggerTokens = Math.min(
                thresholdTokens,
                fixedBaseline + Math.round(dynamicAtTrigger * 0.18),
            );
            const referencePeak = Math.max(usedTokens, Math.round(anchorCompactionLimit * 0.92));
            const savedPeakTokensPerTurn = Math.max(0, referencePeak - thresholdTokens);
            const estSavedUsdPer10Turns = blendedPromptUsdPerMillion !== null
                ? (savedPeakTokensPerTurn * 10 * blendedPromptUsdPerMillion) / 1_000_000
                : null;
            return {
                ratio,
                thresholdTokens,
                wouldTriggerNow,
                projectedPostTriggerTokens,
                savedPeakTokensPerTurn,
                estSavedUsdPer10Turns,
            };
        })
        : [];

    // 2. Tool-Output Trim Presets (`'off' | 32000 | 16000 | 8000 | 4000`)
    const rawToolOutputs = (input.toolOutputs ?? []).filter(t => Number.isFinite(t.tokens) && t.tokens > 0);
    const totalToolResultsTokens = rawToolOutputs.length > 0
        ? rawToolOutputs.reduce((s, t) => s + Math.round(t.tokens), 0)
        : (typeof input.toolResultsTokens === 'number' && Number.isFinite(input.toolResultsTokens) && input.toolResultsTokens > 0
            ? Math.round(input.toolResultsTokens)
            : 0);

    const toolTrimScenarios: ToolTrimScenario[] = TOOL_TRIM_PRESETS.map(preset => {
        const cap = preset === 'off' ? null : preset;
        let projectedToolTokens = totalToolResultsTokens;
        if (cap !== null && totalToolResultsTokens > 0) {
            if (rawToolOutputs.length > 0) {
                projectedToolTokens = rawToolOutputs.reduce((s, t) => s + Math.min(Math.round(t.tokens), cap), 0);
            } else {
                // Aggregate heuristic when per-call list is absent: cap single/dual heavy outputs cleanly
                projectedToolTokens = Math.min(totalToolResultsTokens, cap * 2);
            }
        }
        const savedTokens = Math.max(0, totalToolResultsTokens - projectedToolTokens);
        const projectedUsedTokens = Math.max(0, usedTokens - savedTokens);
        const projectedCompactionPct = anchorCompactionLimit !== null && anchorCompactionLimit > 0 && hasUsed
            ? (projectedUsedTokens / anchorCompactionLimit) * 100
            : null;
        const estSavedUsdPerTurn = blendedPromptUsdPerMillion !== null
            ? (savedTokens * blendedPromptUsdPerMillion) / 1_000_000
            : null;

        return {
            preset,
            capTokensPerToolOutput: cap,
            originalToolResultsTokens: totalToolResultsTokens,
            projectedToolResultsTokens: projectedToolTokens,
            savedTokens,
            projectedUsedTokens,
            projectedCompactionPct,
            estSavedUsdPerTurn,
        };
    });

    // 3. Conditional Claude `5m vs 1h` TTL Breakeven (`observedCallCount >= 50` & Claude split write tariffs ONLY!)
    const gaps = (input.callIdleGapsSeconds ?? []).filter(g => Number.isFinite(g) && g >= 0);
    const callCount = typeof input.observedCallCount === 'number' && Number.isFinite(input.observedCallCount)
        ? Math.floor(input.observedCallCount)
        : (gaps.length > 0 ? gaps.length + 1 : 0);

    let claudeTtlComparison: ClaudeTtlBreakevenAnalysis | null = null;
    if (
        callCount >= MIN_CALLS_FOR_CLAUDE_TTL_SIMULATOR
        && isAnthropicClaudeModel(input.model)
        && pricing
        && typeof pricing.cacheWrite5m === 'number'
        && typeof pricing.cacheWrite1h === 'number'
        && pricing.cacheWrite1h > pricing.cacheWrite5m
    ) {
        const write5m = pricing.cacheWrite5m;
        const write1h = pricing.cacheWrite1h;
        const readRate = pricing.cacheRead;
        // Upgrading initial write from 5m (`1.25x`) to 1h (`2.0x`) costs `+(write1h - write5m)` upfront,
        // and saves `(write5m - readRate)` each time an idle gap falls in `(300s, 3600s]`!
        const upfrontPremium = write1h - write5m;
        const perAvoidedMissSaving = Math.max(0.01, write5m - readRate);
        const breakevenMissesPerInitialWrite = upfrontPremium / perAvoidedMissSaving;

        const gapsIn5mTo60m = gaps.filter(g => g > 300 && g <= 3600).length;
        const gapsOver60m = gaps.filter(g => g > 3600).length;
        const initialWrites1h = 1 + gapsOver60m;
        const totalEvaluatedGaps = Math.max(1, gaps.length);
        const observed5mTo60mMissRate = gapsIn5mTo60m / totalEvaluatedGaps;
        const breakevenMissRate = (breakevenMissesPerInitialWrite * initialWrites1h) / totalEvaluatedGaps;

        const avgPrefix = typeof input.avgCachedPrefixTokens === 'number' && input.avgCachedPrefixTokens > 0
            ? input.avgCachedPrefixTokens
            : Math.max(20_000, usedTokens);
        const cost5mUsd = ((initialWrites1h + gapsIn5mTo60m) * avgPrefix * write5m
            + Math.max(0, totalEvaluatedGaps - gapsIn5mTo60m - gapsOver60m) * avgPrefix * readRate) / 1_000_000;
        const cost1hUsd = (initialWrites1h * avgPrefix * write1h
            + Math.max(0, totalEvaluatedGaps - gapsOver60m) * avgPrefix * readRate) / 1_000_000;
        const estNetDeltaUsdUsing1h = cost5mUsd - cost1hUsd; // positive => 1h saves money

        claudeTtlComparison = {
            observedCallCount: callCount,
            gapsBetween5mAnd60mCount: gapsIn5mTo60m,
            observed5mTo60mMissRate,
            write5mUsdPerMillion: write5m,
            write1hUsdPerMillion: write1h,
            breakevenMissRate,
            recommendedTtl: estNetDeltaUsdUsing1h > 0 ? '1h' : '5m',
            estNetDeltaUsdUsing1h,
        };
    }

    return {
        anchorCompactionLimit,
        compactionScenarios,
        toolTrimScenarios,
        claudeTtlComparison,
    };
}

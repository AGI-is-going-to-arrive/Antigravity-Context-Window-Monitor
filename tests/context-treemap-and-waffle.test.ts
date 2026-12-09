import { describe, expect, it } from 'vitest';
import {
    ALL_CONTEXT_PARTITION_KEYS,
    TREEMAP_AREA_GAMMA,
    TREEMAP_COMPACT_BREAKPOINT_PX,
    USED_CONTEXT_PARTITION_KEYS,
    buildContextTreemapLayout,
    reconcileContextAnatomy,
} from '../src/core/context-anatomy';
import {
    SAFE_WAFFLE_TOK_CAP,
    WAFFLE_TOTAL_CELLS,
    allocateWaffle400,
    simulateContextTuning,
} from '../src/core/context-tuning';
import { projectSessionDisplay } from '../src/core/context-display';

function sumRecordValues(rec: Record<string, number>): number {
    return Object.values(rec).reduce((acc, v) => acc + v, 0);
}

describe('Zero-NaN 7+1 Context Anatomy & 2-Level Squarified Treemap (`context-anatomy.ts`)', () => {
    it('preserves null/unavailable when usedTokens is null while keeping transcript-derived rawTurn1Measured independent', () => {
        const anatomy = reconcileContextAnatomy({
            usedTokens: null,
            usedTokensSource: 'unavailable',
            limitTokens: 512_000,
            limitTokensSource: 'exact_config',
            turn1RawPromptTokens: 14_200,
            staticSystemTokens: 1_800,
            staticRulesTokens: 2_400,
        });

        expect(anatomy.usedTokens).toBeNull();
        expect(anatomy.freeTokens).toBeNull();
        expect(anatomy.usedTokensProvenance).toBe('unavailable');
        expect(anatomy.limitTokensProvenance).toBe('exact');
        expect(anatomy.freeTokensProvenance).toBe('unavailable');
        // Crucial invariant: rawTurn1Measured MUST remain true from transcript even when current usedTokens is null!
        expect(anatomy.rawTurn1Measured).toBe(true);
        expect(anatomy.effectiveBaselineStatus).toBe('measured_turn1');
        for (const k of ALL_CONTEXT_PARTITION_KEYS) {
            expect(anatomy.partitions[k].tokens).toBeNull();
            expect(anatomy.partitions[k].provenance).toBe('unavailable');
        }
    });

    it('enforces exact free provenance rules, B_fixed_eff clamp when static > T_used, and W_sum <= 0 fallback to chat with exact Hamilton sum', () => {
        // Case A: static baseline (30,000) exceeds T_used (12,000) -> B_fixed_eff clamped to 12,000, zero negative dynamic tokens!
        const clamped = reconcileContextAnatomy({
            usedTokens: 12_000,
            usedTokensSource: 'estimated_tokens_used',
            limitTokens: 512_000,
            limitTokensSource: 'exact_config',
            staticSystemTokens: 10_000,
            staticRulesTokens: 10_000,
            staticSkillsTokens: 5_000,
            staticMcpToolsTokens: 5_000,
        });
        expect(clamped.usedTokensProvenance).toBe('step_estimated');
        // Free is 'exact' ONLY when BOTH used and limit are 'exact'
        expect(clamped.freeTokensProvenance).toBe('reconciled_estimated');
        expect(clamped.effectiveBaselineStatus).toBe('static_fallback_estimated');
        expect(clamped.fixedBaselineEffectiveTokens).toBe(12_000);
        expect(clamped.dynamicTokens).toBe(0);
        const clampedSum = USED_CONTEXT_PARTITION_KEYS.reduce((s, k) => s + (clamped.partitions[k].tokens ?? 0), 0);
        expect(clampedSum).toBe(12_000);

        // Case B: W_sum <= 0 with positive dynamic tokens -> 100% of T_dynamic assigned cleanly to 'chat' (zero NaN!)
        const zeroDynamicWeights = reconcileContextAnatomy({
            usedTokens: 50_000,
            usedTokensSource: 'exact_usage',
            limitTokens: 512_000,
            limitTokensSource: 'exact_config',
            staticSystemTokens: 5_000,
            staticRulesTokens: 5_000,
        });
        expect(zeroDynamicWeights.freeTokensProvenance).toBe('exact');
        expect(zeroDynamicWeights.dynamicTokens).toBe(40_000);
        expect(zeroDynamicWeights.partitions.chat.tokens).toBe(40_000);
        expect(zeroDynamicWeights.semanticPartitions.user_messages.tokens).toBe(40_000);
        const exactSum = USED_CONTEXT_PARTITION_KEYS.reduce(
            (s, k) => s + (zeroDynamicWeights.partitions[k].tokens ?? 0),
            0,
        );
        expect(exactSum).toBe(50_000);
        for (const slice of zeroDynamicWeights.partitionList) {
            expect(Number.isNaN(slice.tokens ?? 0)).toBe(false);
            expect(Number.isNaN(slice.shareOfLimitPct ?? 0)).toBe(false);
        }
    });

    it('builds 2-level share^0.35 Squarified Treemap keeping 0.5% categories visible, hiding free on >=100% overflow, and switching <=420px to compactMode', () => {
        expect(TREEMAP_AREA_GAMMA).toBe(0.35);
        expect(TREEMAP_COMPACT_BREAKPOINT_PX).toBe(420);

        const anatomy = reconcileContextAnatomy({
            usedTokens: 256_000,
            limitTokens: 512_000,
            staticSystemTokens: 2_560, // 0.5% of 512K limit
            staticRulesTokens: 10_000,
            staticSkillsTokens: 7_440,
            userMessagesTokens: 36_000,
            assistantTextTokens: 50_000,
            thinkingTokens: 30_000,
            toolResultsTokens: 120_000,
        });

        const wideLayout = buildContextTreemapLayout(anatomy, {
            width: 800,
            height: 360,
            containerWidthPx: 800,
            childrenByPartition: {
                tool_results: [
                    { id: 'tr-1', label: 'read_file(models.ts)', partitionKey: 'tool_results', tokens: 80_000 },
                    { id: 'tr-2', label: 'grep_search', partitionKey: 'tool_results', tokens: 40_000 },
                ],
            },
        });
        expect(wideLayout.compactMode).toBe(false);
        expect(wideLayout.isOverflow).toBe(false);
        const sysTile = wideLayout.tiles.find(t => t.key === 'system')!;
        expect(sysTile).toBeDefined();
        // 0.5% raw share compressed with gamma=0.35 gets > 4% visual area so it remains clickable/legible!
        expect(sysTile.rawSharePct).toBeCloseTo(0.5, 2);
        expect(sysTile.compressedAreaSharePct).toBeGreaterThan(3.5);
        const trTile = wideLayout.tiles.find(t => t.key === 'tool_results')!;
        expect(trTile.children).toHaveLength(2);

        // Narrow <= 420px container -> compactMode: true, suppresses Level-2 child sub-tiles
        const narrowLayout = buildContextTreemapLayout(anatomy, {
            width: 380,
            height: 260,
            containerWidthPx: 420,
            childrenByPartition: {
                tool_results: [
                    { id: 'tr-1', label: 'read_file(models.ts)', partitionKey: 'tool_results', tokens: 80_000 },
                ],
            },
        });
        expect(narrowLayout.compactMode).toBe(true);
        expect(narrowLayout.tiles.every(t => t.compactTile && t.children.length === 0)).toBe(true);

        // >= 100% overflow -> usedFraction clamped to 1 and 'free' tile omitted
        const overflowAnatomy = reconcileContextAnatomy({
            usedTokens: 540_000,
            limitTokens: 512_000,
            userMessagesTokens: 540_000,
        });
        const overflowLayout = buildContextTreemapLayout(overflowAnatomy);
        expect(overflowLayout.isOverflow).toBe(true);
        expect(overflowLayout.usedFraction).toBe(1);
        expect(overflowLayout.tiles.some(t => t.key === 'free')).toBe(false);
    });
});

describe('D16 400-Cell Waffle Allocator & Space-Saving Simulator (`context-tuning.ts`)', () => {
    it('enforces all D16 allocateWaffle400 invariants: null on negative/zero-evidence, 0 -> 400 free, (0,0.5) -> min 1, 1e12 multi-key safety, system residual, and 105% overflow', () => {
        expect(WAFFLE_TOTAL_CELLS).toBe(400);
        expect(SAFE_WAFFLE_TOK_CAP).toBe(1e12);

        // 1. Negative, NaN, Infinity, or null with 0 partitions -> null (fail closed)
        expect(allocateWaffle400({ usedTokens: -1, limitTokens: 512_000 })).toBeNull();
        expect(allocateWaffle400({ usedTokens: Number.NaN, limitTokens: 512_000 })).toBeNull();
        expect(allocateWaffle400({ usedTokens: Number.POSITIVE_INFINITY, limitTokens: 512_000 })).toBeNull();
        expect(allocateWaffle400({ usedTokens: null, limitTokens: 512_000, partitions: [] })).toBeNull();

        // 2. Literal 0 usedTokens -> { free: 400 }
        const zeroAlloc = allocateWaffle400({ usedTokens: 0, limitTokens: 512_000 })!;
        expect(zeroAlloc.free).toBe(400);
        expect(sumRecordValues(zeroAlloc)).toBe(400);

        // 3. Fractional positive usedTokens in (0, 0.5) -> min 1 token (never rounded down to 400 free when limit is small, and exact sum 400)
        const tinyFrac = allocateWaffle400({ usedTokens: 0.25, limitTokens: 100 })!;
        expect(tinyFrac.system).toBeGreaterThanOrEqual(1);
        expect(sumRecordValues(tinyFrac)).toBe(400);

        // 4. Two 1e12 keys with usedTokens: null -> 200 / 200 (sum === 400, zero MAX_SAFE_INTEGER * 400 overflow!)
        const hugeDual = allocateWaffle400({
            usedTokens: null,
            limitTokens: null,
            partitions: [
                { key: 'chat', tokens: 2e12 },
                { key: 'tool_results', tokens: 5e12 },
            ],
        })!;
        expect(hugeDual.chat).toBe(200);
        expect(hugeDual.tool_results).toBe(200);
        expect(hugeDual.free).toBe(0);
        expect(sumRecordValues(hugeDual)).toBe(400);

        // 5. Unclassified positive residual (safeUsed - partSum > 0) folds into 'system'
        const withResidual = allocateWaffle400({
            usedTokens: 256_000,
            limitTokens: 512_000,
            partitions: [{ key: 'chat', tokens: 128_000 }],
        })!;
        expect(withResidual.chat).toBe(100);
        expect(withResidual.system).toBe(100);
        expect(withResidual.free).toBe(200);
        expect(sumRecordValues(withResidual)).toBe(400);

        // 6. >= 100% overflow (105%) -> free === 0 and sum === 400
        const overflowAlloc = allocateWaffle400({
            usedTokens: 537_600,
            limitTokens: 512_000,
            partitions: [
                { key: 'tool_results', tokens: 403_200 },
                { key: 'chat', tokens: 134_400 },
            ],
        })!;
        expect(overflowAlloc.free).toBe(0);
        expect(overflowAlloc.tool_results).toBe(300);
        expect(overflowAlloc.chat).toBe(100);
        expect(sumRecordValues(overflowAlloc)).toBe(400);
    });

    it('anchors simulateContextTuning strictly to compactionLimit across 512K <-> 1M basis toggle and gates Claude 5m vs 1h on >= 50 calls', () => {
        const simCompaction = simulateContextTuning({
            model: 'MODEL_PLACEHOLDER_M667', // Gemini 4 Carbon (512K compaction, 1M native)
            usedTokens: 420_000,
            compactionLimit: 512_000,
            nativeLimit: 1_048_576,
            displayBasis: 'compaction',
            toolOutputs: [
                { toolName: 'read_file', tokens: 48_000 },
                { toolName: 'run_command', tokens: 20_000 },
                { toolName: 'grep_search', tokens: 5_000 },
            ],
            observedCallCount: 80,
            pricingAt: '2026-12-08T00:00:00Z',
        });

        const simNative = simulateContextTuning({
            model: 'MODEL_PLACEHOLDER_M667',
            usedTokens: 420_000,
            compactionLimit: 512_000,
            nativeLimit: 1_048_576,
            displayBasis: 'native',
            toolOutputs: [
                { toolName: 'read_file', tokens: 48_000 },
                { toolName: 'run_command', tokens: 20_000 },
                { toolName: 'grep_search', tokens: 5_000 },
            ],
            observedCallCount: 80,
            pricingAt: '2026-12-08T00:00:00Z',
        });

        // Invariant across 512K <-> 1M display toggle: 0.45/0.65/0.80/0.92 * 512,000 = 230,400 / 332,800 / 409,600 / 471,040
        expect(simCompaction.compactionScenarios.map(s => s.thresholdTokens)).toEqual([
            230_400,
            332_800,
            409_600,
            471_040,
        ]);
        expect(simNative.compactionScenarios.map(s => s.thresholdTokens)).toEqual(
            simCompaction.compactionScenarios.map(s => s.thresholdTokens),
        );
        // Gemini NEVER shows Claude 5m vs 1h TTL card even with >= 50 calls
        expect(simCompaction.claudeTtlComparison).toBeNull();
        // 5 tool trim presets: 'off', 32K, 16K, 8K, 4K
        expect(simCompaction.toolTrimScenarios.map(s => s.preset)).toEqual(['off', 32_000, 16_000, 8_000, 4_000]);
        expect(simCompaction.toolTrimScenarios[2].savedTokens).toBe((48_000 - 16_000) + (20_000 - 16_000)); // 36,000 saved at 16K cap

        // Claude Opus 5.5 (< 50 calls -> null; >= 50 calls post-2026-10-07 -> populated with $5/$8 tariffs)
        const claudeUnder50 = simulateContextTuning({
            model: 'claude-opus-5-5',
            usedTokens: 150_000,
            compactionLimit: 200_000,
            observedCallCount: 49,
            pricingAt: '2026-12-08T00:00:00Z',
        });
        expect(claudeUnder50.compactionScenarios.map(s => s.thresholdTokens)).toEqual([90_000, 130_000, 160_000, 184_000]);
        expect(claudeUnder50.claudeTtlComparison).toBeNull();

        const gapsWithFrequent15mPauses = Array.from({ length: 55 }, (_, i) => (i % 4 === 0 ? 900 : 45));
        const claudeOver50 = simulateContextTuning({
            model: 'claude-opus-5-5',
            usedTokens: 150_000,
            compactionLimit: 200_000,
            observedCallCount: 56,
            callIdleGapsSeconds: gapsWithFrequent15mPauses,
            avgCachedPrefixTokens: 120_000,
            pricingAt: '2026-12-08T00:00:00Z',
        });
        expect(claudeOver50.claudeTtlComparison).not.toBeNull();
        expect(claudeOver50.claudeTtlComparison?.write5mUsdPerMillion).toBe(5.0);
        expect(claudeOver50.claudeTtlComparison?.write1hUsdPerMillion).toBe(8.0);
        expect(claudeOver50.claudeTtlComparison?.recommendedTtl).toBe('1h');
    });
});

describe('Single-Source Session Display Projection (`projectSessionDisplay` in `context-display.ts`)', () => {
    it('projects 512K <-> 1M watermarks (flat-1M long_ctx_200k_ref vs tiered billing_tier + compaction_line) and 4-facet weighted Health', () => {
        // Fresh 0-call session -> healthScore MUST be null (never fabricated 100/100)
        const fresh = projectSessionDisplay({
            model: 'gemini-4-neon',
            usedTokens: 0,
            compactionLimit: 512_000,
            nativeLimit: 1_048_576,
            callCount: 0,
        });
        expect(fresh.healthScore).toBeNull();
        expect(fresh.watermarks.map(w => w.kind)).toEqual(['long_ctx_200k_ref']);

        // Active Gemini 4 Carbon on Native 1M basis -> shows BOTH 200K Billing Tier AND 512K Auto-Compaction Line
        const carbonNative = projectSessionDisplay({
            model: 'MODEL_PLACEHOLDER_M667',
            usedTokens: 312_000,
            compactionLimit: 512_000,
            nativeLimit: 1_048_576,
            displayBasis: 'native',
            callCount: 12,
            tokenCacheHitPct: 85,
            errorCallCount: 0,
            retryCount: 0,
            turnContextDeltas: [8_000, 10_000, 12_000],
        });
        expect(carbonNative.displayBasis).toBe('native');
        expect(carbonNative.hasDualCap).toBe(true);
        expect(carbonNative.watermarks.map(w => w.kind)).toEqual(['billing_tier', 'compaction_line']);
        expect(carbonNative.medianPositiveTurnDeltaTokens).toBe(10_000);
        expect(carbonNative.estTurnsToCompaction).toBe(20); // (512,000 - 312,000) / 10,000
        expect(carbonNative.healthScore).not.toBeNull();
        expect(carbonNative.healthScore!).toBeGreaterThanOrEqual(80);
        expect(carbonNative.healthFacets?.cacheEfficiencyScore).toBe(100);
        expect(carbonNative.healthFacets?.reliabilityScore).toBe(100);
    });
});

// ─── Zero-NaN 7+1 Context Anatomy & 2-Level Squarified Treemap Engine ────────
// Pure TypeScript math — zero VS Code, DOM, or external npm dependencies.
//
// Enforces:
// - Zero-NaN 7+1 context partition reconciliation across canonical keys
//   (`system`, `rules`, `skills`, `tool_calls`, `tool_results`, `chat`, `thinking`, `free`)
//   AND semantic keys (`system_rules`, `tools_mcp`, `user_messages`, `assistant_text`,
//   `thinking`, `tool_results`, `media_unattributed`, `free`)
// - Independent `usedTokensProvenance` & `limitTokensProvenance` (`null` stays `'unavailable'`,
//   `'free'` is `'exact'` ONLY when both `used` and `limit` are `'exact'`,
//   `estimatedTokensUsed` -> `'step_estimated'`)
// - Transcript-derived `rawTurn1Measured` strictly independent of whether `usedTokens` is `null`
// - 3-state `effectiveBaselineStatus`: `'measured_turn1' | 'static_fallback_estimated' | 'unavailable'`
// - `B_fixed_eff = min(T_used, max(0, B_fixed_raw))` clamp & `W_sum <= 0 -> 100% T_dynamic to chat`
// - 2-level `share^0.35` Bruls-Huizing-van Wijk Squarified Treemap layout with `<= 420px` compact mode

// ─── Types ───────────────────────────────────────────────────────────────────

export type DataProvenance =
    | 'exact'
    | 'step_estimated'
    | 'static_estimated'
    | 'reconciled_estimated'
    | 'unavailable';

export type ContextPartitionKey =
    | 'chat'
    | 'skills'
    | 'rules'
    | 'tool_results'
    | 'tool_calls'
    | 'system'
    | 'thinking'
    | 'free';

export type UsedContextPartitionKey = Exclude<ContextPartitionKey, 'free'>;

export type SemanticAnatomyPartitionKey =
    | 'system_rules'
    | 'tools_mcp'
    | 'user_messages'
    | 'assistant_text'
    | 'thinking'
    | 'tool_results'
    | 'media_unattributed'
    | 'free';

export type UsedSemanticAnatomyKey = Exclude<SemanticAnatomyPartitionKey, 'free'>;

export type EffectiveBaselineStatus =
    | 'measured_turn1'
    | 'static_fallback_estimated'
    | 'unavailable';

export const USED_CONTEXT_PARTITION_KEYS: readonly UsedContextPartitionKey[] = [
    'system',
    'rules',
    'skills',
    'tool_calls',
    'tool_results',
    'chat',
    'thinking',
] as const;

export const ALL_CONTEXT_PARTITION_KEYS: readonly ContextPartitionKey[] = [
    ...USED_CONTEXT_PARTITION_KEYS,
    'free',
] as const;

export const USED_SEMANTIC_ANATOMY_KEYS: readonly UsedSemanticAnatomyKey[] = [
    'system_rules',
    'tools_mcp',
    'user_messages',
    'assistant_text',
    'thinking',
    'tool_results',
    'media_unattributed',
] as const;

export interface ContextPartitionSlice<K extends string = ContextPartitionKey> {
    key: K;
    tokens: number | null;
    shareOfUsedPct: number | null;
    shareOfLimitPct: number | null;
    provenance: DataProvenance;
}

export interface ContextAnatomyChildItem {
    id: string;
    label: string;
    partitionKey: UsedContextPartitionKey;
    tokens: number;
    inspectablePath?: string | null;
    stepIndex?: number | null;
}

export interface ContextAnatomyInput {
    /** Total context tokens currently occupied (`null` when unavailable; NEVER coerced to `0`). */
    usedTokens: number | null | undefined;
    usedTokensSource?: 'exact_usage' | 'estimated_tokens_used' | 'step_estimated' | 'unavailable';
    /** Active denominator limit (`compactionLimit` or `nativeLimit`; `null` when unavailable). */
    limitTokens: number | null | undefined;
    limitTokensSource?: 'exact_config' | 'catalog_default' | 'guessed' | 'unavailable';

    /** Turn-1 measured prompt baseline from transcript/GM (evaluated independently of `usedTokens`). */
    turn1RawPromptTokens?: number | null;
    hasTurn1PromptMeasurement?: boolean;

    /** Static context sizer fixed baseline components (tokens). */
    staticSystemTokens?: number | null;
    staticRulesTokens?: number | null;
    staticSkillsTokens?: number | null;
    staticMcpToolsTokens?: number | null;

    /** Dynamic post-compaction transcript/step weights (tokens). */
    userMessagesTokens?: number | null;
    assistantTextTokens?: number | null;
    thinkingTokens?: number | null;
    dynamicToolCallsTokens?: number | null;
    toolResultsTokens?: number | null;
    mediaUnattributedTokens?: number | null;

    /** Optional item-level children for Level-2 Treemap drilldown. */
    items?: readonly ContextAnatomyChildItem[];
}

export interface ReconciledContextAnatomy {
    usedTokens: number | null;
    limitTokens: number | null;
    freeTokens: number | null;
    overflowTokens: number;
    isOverflow: boolean;
    usedTokensProvenance: DataProvenance;
    limitTokensProvenance: DataProvenance;
    freeTokensProvenance: DataProvenance;
    /** Strictly transcript-derived; remains `true` even if current `usedTokens` is `null`. */
    rawTurn1Measured: boolean;
    effectiveBaselineStatus: EffectiveBaselineStatus;
    fixedBaselineRawTokens: number;
    fixedBaselineEffectiveTokens: number | null;
    dynamicTokens: number | null;
    partitions: Record<ContextPartitionKey, ContextPartitionSlice<ContextPartitionKey>>;
    partitionList: ContextPartitionSlice<ContextPartitionKey>[];
    semanticPartitions: Record<SemanticAnatomyPartitionKey, ContextPartitionSlice<SemanticAnatomyPartitionKey>>;
}

// ─── Hamilton Largest-Remainder Integer Allocator ────────────────────────────

function safeNonNeg(v: number | null | undefined): number {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) { return 0; }
    return Math.min(1e12, v);
}

/**
 * Distribute exact integer `targetTotal >= 0` proportionally across `keys` by `weights`.
 * Guarantees zero `NaN`, non-negative integers, and exact `sum === targetTotal`.
 */
export function allocateProportionalHamilton<K extends string>(
    targetTotal: number,
    keys: readonly K[],
    weights: Readonly<Record<K, number>>,
    fallbackKey: K,
): Record<K, number> {
    const out = {} as Record<K, number>;
    for (const k of keys) { out[k] = 0; }

    const cleanTarget = Number.isFinite(targetTotal) && targetTotal > 0 ? Math.round(targetTotal) : 0;
    if (cleanTarget <= 0 || keys.length === 0) {
        return out;
    }

    let weightSum = 0;
    for (const k of keys) {
        weightSum += safeNonNeg(weights[k]);
    }

    if (weightSum <= 0) {
        out[fallbackKey] = cleanTarget;
        return out;
    }

    const remainders: Array<{ key: K; rem: number; order: number }> = [];
    let floorSum = 0;
    for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const w = safeNonNeg(weights[k]);
        if (w <= 0) {
            remainders.push({ key: k, rem: -1, order: i });
            continue;
        }
        const exact = (w / weightSum) * cleanTarget;
        const fl = Math.floor(exact);
        out[k] = fl;
        floorSum += fl;
        remainders.push({ key: k, rem: exact - fl, order: i });
    }

    let left = cleanTarget - floorSum;
    if (left > 0) {
        remainders.sort((a, b) => (b.rem - a.rem) || (a.order - b.order));
        for (let i = 0; i < remainders.length && left > 0; i++) {
            if (remainders[i].rem < 0) { continue; }
            out[remainders[i].key] += 1;
            left -= 1;
        }
        if (left > 0) {
            out[fallbackKey] += left;
        }
    }

    return out;
}

// ─── Core 7+1 Context Anatomy Reconciliation ─────────────────────────────────

function resolveUsedProvenance(
    usedTokens: number | null,
    source: ContextAnatomyInput['usedTokensSource'],
): DataProvenance {
    if (usedTokens === null) { return 'unavailable'; }
    if (source === 'exact_usage') { return 'exact'; }
    if (source === 'estimated_tokens_used' || source === 'step_estimated') { return 'step_estimated'; }
    if (source === 'unavailable') { return 'unavailable'; }
    return 'exact';
}

function resolveLimitProvenance(
    limitTokens: number | null,
    source: ContextAnatomyInput['limitTokensSource'],
): DataProvenance {
    if (limitTokens === null) { return 'unavailable'; }
    if (source === 'exact_config' || source === 'catalog_default' || source === undefined) { return 'exact'; }
    if (source === 'guessed') { return 'static_estimated'; }
    return 'unavailable';
}

export function reconcileContextAnatomy(input: ContextAnatomyInput): ReconciledContextAnatomy {
    const hasValidUsed = typeof input.usedTokens === 'number'
        && Number.isFinite(input.usedTokens)
        && input.usedTokens >= 0;
    const usedTokens = hasValidUsed ? Math.min(1e12, Math.round(input.usedTokens!)) : null;

    const hasValidLimit = typeof input.limitTokens === 'number'
        && Number.isFinite(input.limitTokens)
        && input.limitTokens > 0;
    const limitTokens = hasValidLimit ? Math.min(1e12, Math.round(input.limitTokens!)) : null;

    const usedTokensProvenance = resolveUsedProvenance(usedTokens, input.usedTokensSource);
    const limitTokensProvenance = resolveLimitProvenance(limitTokens, input.limitTokensSource);

    // Strictly transcript-derived Turn-1 measurement flag — NEVER gated on `usedTokens !== null`!
    const rawTurn1Measured = input.hasTurn1PromptMeasurement === true
        || (typeof input.turn1RawPromptTokens === 'number'
            && Number.isFinite(input.turn1RawPromptTokens)
            && input.turn1RawPromptTokens > 0);

    const rawSys = Math.round(safeNonNeg(input.staticSystemTokens));
    const rawRules = Math.round(safeNonNeg(input.staticRulesTokens));
    const rawSkills = Math.round(safeNonNeg(input.staticSkillsTokens));
    const rawMcp = Math.round(safeNonNeg(input.staticMcpToolsTokens));
    const staticSum = rawSys + rawRules + rawSkills + rawMcp;

    const turn1Baseline = rawTurn1Measured && typeof input.turn1RawPromptTokens === 'number' && input.turn1RawPromptTokens > 0
        ? Math.round(safeNonNeg(input.turn1RawPromptTokens))
        : 0;
    const fixedBaselineRawTokens = staticSum > 0 ? staticSum : turn1Baseline;

    const effectiveBaselineStatus: EffectiveBaselineStatus = rawTurn1Measured
        ? 'measured_turn1'
        : (fixedBaselineRawTokens > 0 ? 'static_fallback_estimated' : 'unavailable');

    if (usedTokens === null) {
        const makeNullSlice = <K extends string>(key: K): ContextPartitionSlice<K> => ({
            key,
            tokens: null,
            shareOfUsedPct: null,
            shareOfLimitPct: null,
            provenance: 'unavailable',
        });

        const partitions = {} as Record<ContextPartitionKey, ContextPartitionSlice<ContextPartitionKey>>;
        for (const k of ALL_CONTEXT_PARTITION_KEYS) {
            partitions[k] = makeNullSlice(k);
        }
        const semanticPartitions = {} as Record<SemanticAnatomyPartitionKey, ContextPartitionSlice<SemanticAnatomyPartitionKey>>;
        for (const k of [...USED_SEMANTIC_ANATOMY_KEYS, 'free' as const]) {
            semanticPartitions[k] = makeNullSlice(k);
        }

        return {
            usedTokens: null,
            limitTokens,
            freeTokens: null,
            overflowTokens: 0,
            isOverflow: false,
            usedTokensProvenance: 'unavailable',
            limitTokensProvenance,
            freeTokensProvenance: 'unavailable',
            rawTurn1Measured,
            effectiveBaselineStatus,
            fixedBaselineRawTokens,
            fixedBaselineEffectiveTokens: null,
            dynamicTokens: null,
            partitions,
            partitionList: ALL_CONTEXT_PARTITION_KEYS.map(k => partitions[k]),
            semanticPartitions,
        };
    }

    // Clamp fixed baseline to `T_used` (`B_fixed_eff = min(T_used, max(0, B_fixed_raw))`)
    const bFixedEff = Math.min(usedTokens, Math.max(0, fixedBaselineRawTokens));
    const tDynamic = Math.max(0, usedTokens - bFixedEff);

    const fixedAlloc = allocateProportionalHamilton(
        bFixedEff,
        ['system', 'rules', 'skills', 'mcp'] as const,
        {
            system: rawSys > 0 ? rawSys : (staticSum === 0 && turn1Baseline > 0 ? turn1Baseline : 0),
            rules: rawRules,
            skills: rawSkills,
            mcp: rawMcp,
        },
        'system',
    );

    const wUser = safeNonNeg(input.userMessagesTokens);
    const wAssistant = safeNonNeg(input.assistantTextTokens);
    const wThinking = safeNonNeg(input.thinkingTokens);
    const wToolCalls = safeNonNeg(input.dynamicToolCallsTokens);
    const wToolResults = safeNonNeg(input.toolResultsTokens);
    const wMedia = safeNonNeg(input.mediaUnattributedTokens);

    // When `W_sum <= 0`, `allocateProportionalHamilton` sends 100% of `T_dynamic` cleanly to `'user'` (`'chat'`)
    const dynAlloc = allocateProportionalHamilton(
        tDynamic,
        ['user', 'assistant', 'thinking', 'tool_calls', 'tool_results', 'media'] as const,
        {
            user: wUser,
            assistant: wAssistant,
            thinking: wThinking,
            tool_calls: wToolCalls,
            tool_results: wToolResults,
            media: wMedia,
        },
        'user',
    );

    const canonicalTokens: Record<UsedContextPartitionKey, number> = {
        system: fixedAlloc.system + dynAlloc.media,
        rules: fixedAlloc.rules,
        skills: fixedAlloc.skills,
        tool_calls: fixedAlloc.mcp + dynAlloc.tool_calls,
        tool_results: dynAlloc.tool_results,
        chat: dynAlloc.user + dynAlloc.assistant,
        thinking: dynAlloc.thinking,
    };

    const semanticTokens: Record<UsedSemanticAnatomyKey, number> = {
        system_rules: fixedAlloc.system + fixedAlloc.rules + fixedAlloc.skills,
        tools_mcp: fixedAlloc.mcp + dynAlloc.tool_calls,
        user_messages: dynAlloc.user,
        assistant_text: dynAlloc.assistant,
        thinking: dynAlloc.thinking,
        tool_results: dynAlloc.tool_results,
        media_unattributed: dynAlloc.media,
    };

    const freeTokens = limitTokens !== null ? Math.max(0, limitTokens - usedTokens) : null;
    const overflowTokens = limitTokens !== null && usedTokens > limitTokens ? usedTokens - limitTokens : 0;
    const isOverflow = overflowTokens > 0;
    const freeTokensProvenance: DataProvenance = freeTokens === null
        ? 'unavailable'
        : (usedTokensProvenance === 'exact' && limitTokensProvenance === 'exact' ? 'exact' : 'reconciled_estimated');

    const sliceProvenance: DataProvenance = usedTokens === 0
        ? (usedTokensProvenance === 'exact' ? 'exact' : 'reconciled_estimated')
        : 'reconciled_estimated';

    const buildSlice = <K extends string>(key: K, tok: number | null, prov: DataProvenance): ContextPartitionSlice<K> => ({
        key,
        tokens: tok,
        shareOfUsedPct: tok === null ? null : (usedTokens > 0 ? (tok / usedTokens) * 100 : 0),
        shareOfLimitPct: tok === null || limitTokens === null || limitTokens <= 0
            ? null
            : (tok / limitTokens) * 100,
        provenance: prov,
    });

    const partitions = {} as Record<ContextPartitionKey, ContextPartitionSlice<ContextPartitionKey>>;
    for (const k of USED_CONTEXT_PARTITION_KEYS) {
        partitions[k] = buildSlice(k, canonicalTokens[k], sliceProvenance);
    }
    partitions.free = {
        key: 'free',
        tokens: freeTokens,
        shareOfUsedPct: null,
        shareOfLimitPct: freeTokens !== null && limitTokens !== null && limitTokens > 0
            ? (freeTokens / limitTokens) * 100
            : null,
        provenance: freeTokensProvenance,
    };

    const semanticPartitions = {} as Record<SemanticAnatomyPartitionKey, ContextPartitionSlice<SemanticAnatomyPartitionKey>>;
    for (const k of USED_SEMANTIC_ANATOMY_KEYS) {
        semanticPartitions[k] = buildSlice(k, semanticTokens[k], sliceProvenance);
    }
    semanticPartitions.free = {
        key: 'free',
        tokens: freeTokens,
        shareOfUsedPct: null,
        shareOfLimitPct: partitions.free.shareOfLimitPct,
        provenance: freeTokensProvenance,
    };

    return {
        usedTokens,
        limitTokens,
        freeTokens,
        overflowTokens,
        isOverflow,
        usedTokensProvenance,
        limitTokensProvenance,
        freeTokensProvenance,
        rawTurn1Measured,
        effectiveBaselineStatus,
        fixedBaselineRawTokens,
        fixedBaselineEffectiveTokens: bFixedEff,
        dynamicTokens: tDynamic,
        partitions,
        partitionList: ALL_CONTEXT_PARTITION_KEYS.map(k => partitions[k]),
        semanticPartitions,
    };
}

// ─── 2-Level `share^0.35` Bruls-Huizing-van Wijk Squarified Treemap ──────────

export const TREEMAP_AREA_GAMMA = 0.35;
export const TREEMAP_COMPACT_BREAKPOINT_PX = 420;

export interface TreemapRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface ContextTreemapChildTile extends TreemapRect {
    id: string;
    label: string;
    tokens: number;
    shareOfParentPct: number;
    inspectablePath: string | null;
}

export interface ContextTreemapTile extends TreemapRect {
    key: ContextPartitionKey;
    tokens: number;
    rawSharePct: number;
    compressedAreaSharePct: number;
    isFree: boolean;
    compactTile: boolean;
    children: ContextTreemapChildTile[];
}

export interface ContextTreemapLayout {
    width: number;
    height: number;
    compactMode: boolean;
    isOverflow: boolean;
    overflowTokens: number;
    usedFraction: number;
    tiles: ContextTreemapTile[];
}

interface WeightedNode<T> {
    item: T;
    area: number;
}

function worstAspectRatio(rowAreas: readonly number[], sideLength: number): number {
    if (rowAreas.length === 0 || sideLength <= 0) { return Number.POSITIVE_INFINITY; }
    let sum = 0;
    let minA = Number.POSITIVE_INFINITY;
    let maxA = 0;
    for (const a of rowAreas) {
        sum += a;
        if (a < minA) { minA = a; }
        if (a > maxA) { maxA = a; }
    }
    if (sum <= 0 || minA <= 0) { return Number.POSITIVE_INFINITY; }
    const s2 = sum * sum;
    const w2 = sideLength * sideLength;
    return Math.max((w2 * maxA) / s2, s2 / (w2 * minA));
}

export function squarifyNodes<T>(
    items: ReadonlyArray<{ item: T; weight: number }>,
    bounds: TreemapRect,
): Array<{ item: T; rect: TreemapRect }> {
    const positive = items.filter(e => Number.isFinite(e.weight) && e.weight > 0);
    if (positive.length === 0 || bounds.width <= 0 || bounds.height <= 0) {
        return [];
    }

    const totalWeight = positive.reduce((s, e) => s + e.weight, 0);
    const totalArea = bounds.width * bounds.height;
    const sorted: WeightedNode<T>[] = positive
        .map(e => ({ item: e.item, area: (e.weight / totalWeight) * totalArea }))
        .sort((a, b) => b.area - a.area);

    const results: Array<{ item: T; rect: TreemapRect }> = [];
    let rect: TreemapRect = { ...bounds };
    let row: WeightedNode<T>[] = [];

    const layoutRow = (currentRow: readonly WeightedNode<T>[]): void => {
        if (currentRow.length === 0) { return; }
        const rowArea = currentRow.reduce((s, n) => s + n.area, 0);
        const horizontalSplit = rect.width >= rect.height;
        if (horizontalSplit) {
            const stripWidth = rect.height > 0 ? rowArea / rect.height : 0;
            let cursorY = rect.y;
            for (let i = 0; i < currentRow.length; i++) {
                const n = currentRow[i];
                const h = i === currentRow.length - 1
                    ? Math.max(0, rect.y + rect.height - cursorY)
                    : (stripWidth > 0 ? n.area / stripWidth : 0);
                results.push({
                    item: n.item,
                    rect: { x: rect.x, y: cursorY, width: stripWidth, height: h },
                });
                cursorY += h;
            }
            rect = {
                x: rect.x + stripWidth,
                y: rect.y,
                width: Math.max(0, rect.width - stripWidth),
                height: rect.height,
            };
        } else {
            const stripHeight = rect.width > 0 ? rowArea / rect.width : 0;
            let cursorX = rect.x;
            for (let i = 0; i < currentRow.length; i++) {
                const n = currentRow[i];
                const w = i === currentRow.length - 1
                    ? Math.max(0, rect.x + rect.width - cursorX)
                    : (stripHeight > 0 ? n.area / stripHeight : 0);
                results.push({
                    item: n.item,
                    rect: { x: cursorX, y: rect.y, width: w, height: stripHeight },
                });
                cursorX += w;
            }
            rect = {
                x: rect.x,
                y: rect.y + stripHeight,
                width: rect.width,
                height: Math.max(0, rect.height - stripHeight),
            };
        }
    };

    for (const node of sorted) {
        if (row.length === 0) {
            row.push(node);
            continue;
        }
        const shortSide = Math.min(rect.width, rect.height);
        const currentAreas = row.map(r => r.area);
        const nextAreas = [...currentAreas, node.area];
        if (worstAspectRatio(nextAreas, shortSide) <= worstAspectRatio(currentAreas, shortSide)) {
            row.push(node);
        } else {
            layoutRow(row);
            row = [node];
        }
    }
    if (row.length > 0) {
        layoutRow(row);
    }

    return results;
}

export function buildContextTreemapLayout(
    anatomy: ReconciledContextAnatomy,
    options: {
        width?: number;
        height?: number;
        containerWidthPx?: number;
        gamma?: number;
        childrenByPartition?: Partial<Record<UsedContextPartitionKey, readonly ContextAnatomyChildItem[]>>;
        maxChildrenPerTile?: number;
    } = {},
): ContextTreemapLayout {
    const width = typeof options.width === 'number' && options.width > 0 ? options.width : 100;
    const height = typeof options.height === 'number' && options.height > 0 ? options.height : 100;
    const containerPx = typeof options.containerWidthPx === 'number' && options.containerWidthPx > 0
        ? options.containerWidthPx
        : 800;
    const compactMode = containerPx <= TREEMAP_COMPACT_BREAKPOINT_PX;
    const gamma = typeof options.gamma === 'number' && options.gamma > 0 && options.gamma <= 1
        ? options.gamma
        : TREEMAP_AREA_GAMMA;
    const maxChildren = Math.max(1, Math.floor(options.maxChildrenPerTile ?? 5));

    if (anatomy.usedTokens === null) {
        return {
            width,
            height,
            compactMode,
            isOverflow: false,
            overflowTokens: 0,
            usedFraction: 0,
            tiles: [],
        };
    }

    const usedTokens = anatomy.usedTokens;
    const limitTokens = anatomy.limitTokens && anatomy.limitTokens > 0 ? anatomy.limitTokens : usedTokens;
    const denom = Math.max(1, Math.max(limitTokens, usedTokens));
    // Overflow >= 100%: clamp `usedFraction = 1` and omit `free` tile!
    const isOverflow = anatomy.isOverflow || (anatomy.limitTokens !== null && usedTokens >= anatomy.limitTokens);
    const usedFraction = anatomy.limitTokens !== null && anatomy.limitTokens > 0
        ? Math.min(1, usedTokens / anatomy.limitTokens)
        : (usedTokens > 0 ? 1 : 0);

    const entries: Array<{ key: ContextPartitionKey; tokens: number; rawShare: number; weight: number }> = [];
    for (const key of USED_CONTEXT_PARTITION_KEYS) {
        const tok = anatomy.partitions[key].tokens ?? 0;
        if (tok <= 0) { continue; }
        const rawShare = tok / denom;
        entries.push({
            key,
            tokens: tok,
            rawShare,
            weight: Math.pow(rawShare, gamma),
        });
    }

    if (!isOverflow && anatomy.freeTokens !== null && anatomy.freeTokens > 0) {
        const rawShare = anatomy.freeTokens / denom;
        entries.push({
            key: 'free',
            tokens: anatomy.freeTokens,
            rawShare,
            weight: Math.pow(rawShare, gamma),
        });
    }

    const totalCompressed = entries.reduce((s, e) => s + e.weight, 0);
    const laidOut = squarifyNodes(
        entries.map(e => ({ item: e, weight: e.weight })),
        { x: 0, y: 0, width, height },
    );

    const tiles: ContextTreemapTile[] = laidOut.map(({ item, rect }) => {
        const isFree = item.key === 'free';
        const rawChildren = !isFree
            ? (options.childrenByPartition?.[item.key as UsedContextPartitionKey] ?? [])
            : [];
        const topChildren = [...rawChildren]
            .filter(c => Number.isFinite(c.tokens) && c.tokens > 0)
            .sort((a, b) => b.tokens - a.tokens)
            .slice(0, maxChildren);

        const childRects = !compactMode && topChildren.length > 0 && rect.width > 0 && rect.height > 0
            ? squarifyNodes(
                topChildren.map(c => ({
                    item: c,
                    weight: Math.pow(c.tokens / Math.max(1, item.tokens), gamma),
                })),
                rect,
            )
            : [];

        const children: ContextTreemapChildTile[] = childRects.map(cr => ({
            id: cr.item.id,
            label: cr.item.label,
            tokens: cr.item.tokens,
            shareOfParentPct: item.tokens > 0 ? (cr.item.tokens / item.tokens) * 100 : 0,
            inspectablePath: cr.item.inspectablePath ?? null,
            ...cr.rect,
        }));

        const compactTile = compactMode || (rect.width * rect.height < (width * height) * 0.045);

        return {
            key: item.key,
            tokens: item.tokens,
            rawSharePct: item.rawShare * 100,
            compressedAreaSharePct: totalCompressed > 0 ? (item.weight / totalCompressed) * 100 : 0,
            isFree,
            compactTile,
            children,
            ...rect,
        };
    });

    return {
        width,
        height,
        compactMode,
        isOverflow,
        overflowTokens: anatomy.overflowTokens,
        usedFraction,
        tiles,
    };
}

/** Context window, request history and the current attribution snapshot. */
import {
    PARTITION_VISUAL_META,
    TOOL_CATEGORY_PATTERN_IDS,
    renderPatternOverlaySvgHtml,
    type AcmPatternId,
    type ContextPartitionVisualKey,
} from './core/svg-print-patterns';
import type { CurrencyInput } from './core/currency';
import type { DisplayIdentity, DisplayPolicy } from './core/display-identity';
import { getCatalogModelSpec, getModelDisplayName, localizePickerEffortLabel } from './models';
import { resolvePricingDetail, type ModelPricing, type OrchestratorPricingMode } from './pricing-store';
import type { ContextLimitProvenance, PublishedMonitorObservation } from './core/context-display';
import { formatNumber, getCopyRegister, getLanguage, tBi, tRegHtml, type CopyRegister } from './i18n-core';
import { esc, richTipAttrs, tBiHtml } from './webview-helpers';
import { contextPoints, displayCount, recentCache, renderHistory } from './webview-context-history';
import type { RequestLedgerRow } from './webview-requests-tab';
import { stableSession } from './webview-sessions-data';
export { getContextTabStyles } from './webview-context-styles';

/** Structural adapter for v1.17.5 `ContextBreakdownSnapshot` (keeps client bundle isolated from `tracker.ts`). */
export interface LegacyContextBreakdownLike {
    readonly usedTokens: number;
    readonly effectiveBudgetTokens: number;
    readonly nativeLimitTokens: number;
    readonly measurementState?: string;
    readonly attributionSource?: string;
    readonly compactionCheckpoints?: readonly {
        readonly beforeTokens: number;
        readonly afterTokens: number;
        readonly stepIndex: number;
    }[];
    readonly segments: ReadonlyArray<{
        readonly topItems?: LegacyContextBreakdownLike['largestItems'];
        readonly key: string;
        readonly tokens: number;
    }>;
    readonly largestItems?: ReadonlyArray<{
        readonly category: string;
        readonly title: string;
        readonly tokens: number;
        readonly stepIndex?: number;
    }>;
}

export const SAFE_TOK_CAP = 1_000_000_000_000; // 1e12 (`D16`)

export type ContentPartitionKey = Exclude<ContextPartitionVisualKey, 'free'>;

export const CONTENT_PARTITION_ORDER: readonly ContentPartitionKey[] = [
    'chat',
    'skills',
    'rules',
    'tool_results',
    'tool_calls',
    'system',
    'thinking',
] as const;

export function safeClampTokens(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        return 0;
    }
    return Math.min(SAFE_TOK_CAP, Math.floor(value));
}

function fmtCompactTok(n: number): string {
    const v = safeClampTokens(n);
    if (v >= 1_000_000) {
        return `${(v / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
    }
    if (v >= 1_000) {
        return `${(v / 1_000).toFixed(v >= 100_000 ? 0 : 1).replace(/\.0$/, '')}K`;
    }
    return String(v);
}

function fmtDiskKb(bytes: number | null | undefined): string {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
        return '—';
    }
    if (bytes === 0) {
        return '0 KB';
    }
    if (bytes < 1024) {
        return `${bytes} B`;
    }
    const kb = bytes / 1024;
    if (kb >= 1024) {
        return `${(kb / 1024).toFixed(2)} MB`;
    }
    return `${kb.toFixed(1)} KB`;
}

/** Retain the native keys. The seven-slot inline widget cannot express the full breakdown. */
export function mapCategoryToPartitionKey(rawKey: string) {
    if (Object.hasOwn(sourceLabels, rawKey)) { return rawKey as keyof typeof sourceLabels; }
    if (CONTENT_PARTITION_ORDER.includes(rawKey as ContentPartitionKey)) { return rawKey as ContentPartitionKey; }
    if (rawKey === 'assistant') { return 'assistant_thinking'; }
    return rawKey === 'media' ? 'media_files' : 'other';
}

export interface WafflePartitionInput {
    readonly key: string;
    readonly tokens: number;
}

type CellKey = ContextPartitionVisualKey | keyof typeof sourceLabels;
type Totals = Record<ContextPartitionVisualKey, number> & Partial<Record<CellKey, number>>;

export interface Waffle400Allocation<K extends CellKey = CellKey> {
    readonly totalCells: 400;
    readonly usedTokens: number;
    readonly limitTokens: number;
    readonly freeTokens: number;
    readonly isOverflow: boolean;
    /** Original attribution, never scaled to the window or padded with system tokens. */
    readonly categories: readonly Category[];
    readonly reconciledTokens: Readonly<Totals>;
    readonly counts: Readonly<Totals>;
    readonly cells: readonly K[];
}

type Partitions = readonly WafflePartitionInput[] | Readonly<Partial<Record<string, number>>> | null | undefined;

function collectCategories(raw: Partitions, reg: CopyRegister) {
    const byKey = new Map<string, Category>();
    const entries: readonly WafflePartitionInput[] = Array.isArray(raw)
        ? raw : Object.entries(raw ?? {}).map(([key, tokens]) => ({ key, tokens }));
    for (const part of entries) {
        if (!part || !safeClampTokens(part.tokens) || part.key === 'free') { continue; }
        const c = contextCategory(part.key, reg);
        c.tokens = safeClampTokens((byKey.get(c.key)?.tokens ?? 0) + part.tokens);
        byKey.set(c.key, c);
    }
    return byKey;
}

/** A fixed seven-key inline preview still gets only the keys it can render. */
export function allocateWaffle400<P extends Partitions>(
    partitions: P, usedTokens: number | null | undefined, limitTokens: number | null | undefined,
): Waffle400Allocation<keyof P extends ContentPartitionKey ? ContextPartitionVisualKey : CellKey> | null;
export function allocateWaffle400(
    partitions: Partitions,
    usedTokens: number | null | undefined,
    limitTokens: number | null | undefined,
): Waffle400Allocation | null {
    if (typeof usedTokens !== 'number' || !Number.isFinite(usedTokens) || usedTokens < 0 ||
        typeof limitTokens !== 'number' || !Number.isFinite(limitTokens) || limitTokens <= 0) { return null; }
    const used = safeClampTokens(usedTokens);
    const limit = Math.max(1, safeClampTokens(limitTokens));
    const free = Math.max(0, limit - used);
    const categories = used ? [...collectCategories(partitions, getCopyRegister()).values()] : [];
    const tokens: Totals = { chat: 0, skills: 0, rules: 0, tool_results: 0, tool_calls: 0, system: 0, thinking: 0, free };
    // Keep D16's residual convention only for the fixed legacy preview. Native
    // categories retain their own counters, and unattributed space stays unknown.
    const residual = categories.some(c => !CONTENT_PARTITION_ORDER.includes(c.key as ContentPartitionKey)) ? 'other' : 'system';
    const sum = categories.reduce((n, c) => n + c.tokens, 0);
    let gap = used;
    for (const c of categories) {
        const n = sum > used ? Math.floor(c.tokens * (used / sum)) : c.tokens;
        tokens[c.key] = n;
        gap -= n;
    }
    if (gap) { tokens[residual] = (tokens[residual] ?? 0) + gap; }
    const order = Object.keys(tokens) as CellKey[];
    const counts = { ...tokens };
    const cells: CellKey[] = [];
    for (const q of allocateCells(order, k => tokens[k] ?? 0, used + free)) {
        counts[q.key] = q.flo;
        for (let i = 0; i < q.flo; i++) { cells.push(q.key); }
    }
    return {
        totalCells: 400, usedTokens: used, limitTokens: limit, freeTokens: free, isOverflow: used > limit,
        categories, reconciledTokens: tokens, counts, cells,
    };
}

// ─── 2-Level Squarified Treemap Layout ──────────────────────────────────────

export interface TreemapInputNode {
    readonly id: string;
    readonly partitionKey: ContextPartitionVisualKey;
    readonly label: string;
    readonly tokens: number;
    readonly diskBytes?: number | null;
    readonly provenance?: 'exact' | 'reconciled_estimate';
    readonly children?: readonly {
        readonly id: string;
        readonly label: string;
        readonly tokens: number;
        readonly diskBytes?: number | null;
    }[];
}

export interface TreemapRect {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

export interface TreemapChildTile extends TreemapRect {
    readonly id: string;
    readonly parentPartition: ContextPartitionVisualKey;
    readonly label: string;
    readonly tokens: number;
    readonly shareOfLimitPct: number;
}

export interface TreemapPartitionTile extends TreemapRect {
    readonly id: string;
    readonly partitionKey: ContextPartitionVisualKey;
    readonly label: string;
    readonly tokens: number;
    readonly shareOfLimitPct: number;
    readonly shareOfUsedPct: number;
    readonly patternId: AcmPatternId;
    readonly colorVar: string;
    readonly provenance: 'exact' | 'reconciled_estimate';
    readonly children: readonly TreemapChildTile[];
}

/** Largest first. Extend each strip while doing so improves its worst aspect ratio. */
function squarifyBoxes<T extends { readonly tokens: number }>(nodes: readonly T[], bounds: TreemapRect) {
    const ordered = nodes.filter(n => Number.isFinite(n.tokens) && n.tokens > 0).sort((a, b) => b.tokens - a.tokens);
    const out: Array<{ rect: TreemapRect; payload: T }> = [];
    let { x, y, w, h } = bounds;
    if (!ordered.length) { return out; }
    const unit = w * h / ordered.reduce((n, c) => n + c.tokens, 0);
    for (let i = 0; i < ordered.length && w > 0 && h > 0;) {
        const side = Math.min(w, h);
        const largest = ordered[i].tokens * unit;
        let area = 0;
        let worst = Infinity;
        let end = i;
        for (; end < ordered.length; end++) {
            const smallest = ordered[end].tokens * unit;
            const square = ((area + smallest) / side) ** 2;
            const ratio = Math.max(largest / square, square / smallest);
            if (ratio > worst) { break; }
            worst = ratio;
            area += smallest;
        }
        const thickness = area / side;
        const across = w >= h;
        let offset = 0;
        for (; i < end; i++) {
            const payload = ordered[i];
            const size = payload.tokens * unit / thickness;
            const rect = across ? { x, y: y + offset, w: thickness, h: size }
                : { x: x + offset, y, w: size, h: thickness };
            out.push({ rect, payload });
            offset += size;
        }
        if (across) { x += thickness; w -= thickness; }
        else { y += thickness; h -= thickness; }
    }
    return out;
}

/**
 * Both levels use token counts as linear area weights.
 * When `usedTokens >= limitTokens` (`>= 100%` overflow), `free` slice is `0`.
 */
export function squarifyLayout(
    nodes: readonly TreemapInputNode[],
    usedTokens: number,
    limitTokens: number,
    bounds: TreemapRect = { x: 0, y: 0, w: 100, h: 100 },
): readonly TreemapPartitionTile[] {
    const safeUsed = safeClampTokens(usedTokens);
    const safeLimit = Math.max(1, safeClampTokens(limitTokens));
    const isOverflowOrFull = safeUsed >= safeLimit;
    const filtered = nodes.filter(
        (n) => n.tokens > 0 && !(isOverflowOrFull && n.partitionKey === 'free'),
    );
    if (filtered.length === 0) {
        return [];
    }

    const topBoxes = squarifyBoxes(filtered, bounds);
    return topBoxes.map(({ rect, payload }) => {
        const meta = PARTITION_VISUAL_META[payload.partitionKey];
        const shareLimit = (payload.tokens / safeLimit) * 100;
        const shareUsed = safeUsed > 0 ? (payload.tokens / safeUsed) * 100 : 0;

        let childTiles: TreemapChildTile[] = [];
        if (payload.children && payload.children.length > 1 && rect.w >= 18 && rect.h >= 22) {
            // A partial child list may cover only its own fraction of the parent.
            const children = payload.children.filter(c => c.tokens > 0).slice(0, 6);
            const fraction = Math.min(1, children.reduce((n, c) => n + c.tokens, 0) / payload.tokens);
            childTiles = squarifyBoxes(children, { ...rect, w: rect.w * fraction }).map((cb) => ({
                id: cb.payload.id,
                parentPartition: payload.partitionKey,
                label: cb.payload.label,
                tokens: cb.payload.tokens,
                shareOfLimitPct: (cb.payload.tokens / safeLimit) * 100,
                ...cb.rect,
            }));
        }

        return {
            id: payload.id,
            partitionKey: payload.partitionKey,
            label: payload.label,
            tokens: payload.tokens,
            shareOfLimitPct: shareLimit,
            shareOfUsedPct: shareUsed,
            patternId: meta.patternId,
            colorVar: meta.colorVar,
            provenance: payload.provenance ?? meta.defaultProvenance,
            children: childTiles,
            ...rect,
        };
    });
}

// ─── 4-Facet Weighted Session Health Check (`0.30 / 0.20 / 0.25 / 0.25`) ────

export interface ContextHealthInput {
    readonly hasActiveSession: boolean;
    readonly callCount?: number;
    /** 0..100 prompt cache reuse rate (`null` when unreported — falls back to neutral 75). */
    readonly cacheHitPct?: number | null;
    /** Initial fixed overhead share (`(system + rules + skills) / compactionLimit * 100`). */
    readonly baselineOverheadPct?: number | null;
    /** Average per-turn context delta tokens (`<= 4K` optimal, `>= 28K` heavy). */
    readonly avgDeltaTokensPerTurn?: number | null;
    /** Failed or retried calls count in this session. */
    readonly errorOrRetryCount?: number;
}

export interface ContextHealthResult {
    readonly status: 'scored' | 'no_data';
    readonly score: number | null;
    readonly displayText: string;
    readonly cacheScore: number;
    readonly leanStartScore: number;
    readonly paceScore: number;
    readonly reliabilityScore: number;
}

function clamp100(n: number): number {
    return Math.max(0, Math.min(100, Math.round(n)));
}

/**
 * Computes the 4-facet weighted Session Health Score (`round(0.30*cache + 0.20*lean + 0.25*pace + 0.25*rel)`).
 * Returns `{ status: 'no_data', score: null, displayText: '—' }` on `0`-session empty states
 * so the UI never fabricates `100/100` (`CC-43`).
 */
export function computeContextHealthScore(input: ContextHealthInput): ContextHealthResult {
    if (!input.hasActiveSession) {
        return {
            status: 'no_data',
            score: null,
            displayText: '—',
            cacheScore: 0,
            leanStartScore: 0,
            paceScore: 0,
            reliabilityScore: 0,
        };
    }

    const cacheScore =
        typeof input.cacheHitPct === 'number' && Number.isFinite(input.cacheHitPct)
            ? clamp100(Math.min(100, input.cacheHitPct * 1.08))
            : 78;

    const overhead =
        typeof input.baselineOverheadPct === 'number' && Number.isFinite(input.baselineOverheadPct)
            ? Math.max(0, input.baselineOverheadPct)
            : 8;
    const leanStartScore = clamp100(100 - Math.max(0, overhead - 6) * 2.2);

    const delta =
        typeof input.avgDeltaTokensPerTurn === 'number' && Number.isFinite(input.avgDeltaTokensPerTurn)
            ? Math.max(0, input.avgDeltaTokensPerTurn)
            : 4500;
    const paceScore = clamp100(100 - Math.max(0, delta - 3500) / 380);

    const calls = Math.max(1, input.callCount ?? 1);
    const errs = Math.max(0, input.errorOrRetryCount ?? 0);
    const errRate = errs / calls;
    const reliabilityScore = clamp100(100 - errRate * 220);

    const weighted = clamp100(
        0.30 * cacheScore +
            0.20 * leanStartScore +
            0.25 * paceScore +
            0.25 * reliabilityScore,
    );

    return {
        status: 'scored',
        score: weighted,
        displayText: `${weighted}/100`,
        cacheScore,
        leanStartScore,
        paceScore,
        reliabilityScore,
    };
}

// ─── `compactionLimit`-Anchored Space-Saving Simulator & Fritsch-Carlson SVG ─

export type ToolOutputTrimLevel = 'off' | 32000 | 16000 | 8000 | 4000;

export const TOOL_OUTPUT_TRIM_LEVELS: readonly ToolOutputTrimLevel[] = [
    'off',
    32000,
    16000,
    8000,
    4000,
] as const;

export interface SimulatorCandidatePoint {
    readonly ratioOfCompaction: number;
    readonly thresholdTokens: number;
    readonly thresholdLabel: string;
    readonly projectedCostUsd: number | null;
    readonly projectedWaitSeconds: number;
    readonly savingsPct: number | null;
    readonly isRecommended: boolean;
}

export interface ClaudeCacheTtlComparison {
    readonly visible: true;
    readonly fiveMinCostUsd: number;
    readonly oneHourCostUsd: number;
    readonly recommendedWindow: '5m' | '1h';
    readonly deltaPct: number;
}

export interface SpaceSavingSimulationResult {
    readonly activeCompactionLimit: number;
    readonly minThresholdTokens: number;
    readonly maxThresholdTokens: number;
    readonly selectedTrimLevel: ToolOutputTrimLevel;
    readonly points: readonly SimulatorCandidatePoint[];
    readonly recommendedPoint: SimulatorCandidatePoint | null;
    readonly claudeTtlComparison: ClaudeCacheTtlComparison | null;
}

export interface SpaceSavingSimulationInput {
    readonly compactionLimitTokens: number;
    readonly usedTokens: number;
    readonly toolResultsTokens: number;
    readonly sessionCallCount: number;
    readonly modelId?: string | null;
    readonly selectedTrimLevel?: ToolOutputTrimLevel;
    readonly customPricing?: Record<string, ModelPricing>;
    readonly orchestratorPricingMode?: OrchestratorPricingMode;
    /** Explicit simulation inputs otherwise come from the same rate as the model card. */
    readonly inputPricePer1MUsd?: number;
    readonly cacheReadMultiplier?: number;
}

const SIMULATOR_RATIOS = [0.45, 0.55, 0.65, 0.75, 0.85, 0.92] as const;

export function isClaudeFamilyModel(modelId: string | null | undefined): boolean {
    if (!modelId) {
        return false;
    }
    const lower = (getCatalogModelSpec(modelId)?.modelId || modelId).toLowerCase();
    return lower.includes('claude') || lower.includes('sonnet') || lower.includes('opus') || lower.includes('haiku');
}

/**
 * Dynamically scales compaction candidate thresholds to `0.45..0.92 × compactionLimit`
 * and evaluates tool-output pruning. Compare Claude cache writes only when both tariffs are known.
 */
export function computeSpaceSavingSimulation(
    input: SpaceSavingSimulationInput,
): SpaceSavingSimulationResult {
    const cap = safeClampTokens(input.compactionLimitTokens);
    const trimLevel: ToolOutputTrimLevel = input.selectedTrimLevel ?? 8000;
    const { pricing } = resolvePricingDetail(input.modelId ?? '', input.customPricing,
        { orchestratorPricingMode: input.orchestratorPricingMode });
    const rate = input.inputPricePer1MUsd ?? pricing?.input;
    const cacheRate = input.cacheReadMultiplier === undefined ? pricing?.cacheRead
        : rate !== undefined ? rate * input.cacheReadMultiplier : undefined;
    const calls = safeClampTokens(input.sessionCallCount);
    const toolTok = safeClampTokens(input.toolResultsTokens);

    const trimFactor =
        trimLevel === 'off'
            ? 1.0
            : trimLevel === 32000
              ? 0.86
              : trimLevel === 16000
                ? 0.72
                : trimLevel === 8000
                  ? 0.56
                  : 0.42;
    const trimmedToolSavings = Math.max(0, toolTok * (1 - trimFactor));

    const rawPoints = (cap ? SIMULATOR_RATIOS : []).map((ratio) => {
        const thresholdTokens = Math.round(cap * ratio);
        const effectiveAvgCtx = Math.max(0, thresholdTokens * 0.62 - trimmedToolSavings * 0.45);
        // Compaction rebuilds prefix more often when ratio is too low (0.45), while very high ratios (0.92) carry heavy tail tokens
        const compactionRebuildCount = Math.max(1, (1.05 - ratio) * (calls / 9));
        const warmTurnTokens = effectiveAvgCtx * calls;
        const rebuildFreshTokens = compactionRebuildCount * thresholdTokens * 0.85;
        const projectedCostUsd = calls > 0 && rate !== undefined && Number.isFinite(rate) && rate >= 0
            && cacheRate !== undefined && Number.isFinite(cacheRate) && cacheRate >= 0
            ? Math.round((warmTurnTokens * cacheRate + rebuildFreshTokens * rate) * 10_000 / 1_000_000) / 10_000
            : null;
        const projectedWaitSeconds = Number(
            (0.85 + (effectiveAvgCtx / 200_000) * 0.55 + compactionRebuildCount * 0.42).toFixed(2),
        );
        return {
            ratioOfCompaction: ratio,
            thresholdTokens,
            thresholdLabel: fmtCompactTok(thresholdTokens),
            projectedCostUsd,
            projectedWaitSeconds,
        };
    });

    const baselineCost = rawPoints.at(-1)?.projectedCostUsd;
    const minCost = Math.min(...rawPoints.map(point => point.projectedCostUsd ?? Infinity));
    const minCostIdx = baselineCost ? rawPoints.findIndex(point => point.projectedCostUsd === minCost) : -1;
    const points: SimulatorCandidatePoint[] = rawPoints.map((pt, idx) => ({
        ...pt,
        savingsPct: baselineCost && pt.projectedCostUsd !== null
            ? Math.round(((baselineCost - pt.projectedCostUsd) / baselineCost) * 100) : null,
        isRecommended: idx === minCostIdx,
    }));

    let claudeTtlComparison: ClaudeCacheTtlComparison | null = null;
    // Compare the same prefix write at both published tariffs. No assumed reuse after a pause.
    if (isClaudeFamilyModel(input.modelId) && input.sessionCallCount >= 50 && minCostIdx >= 0
        && pricing?.cacheWrite5m && pricing.cacheWrite1h) {
        const prefix = Math.min(safeClampTokens(input.usedTokens), points[minCostIdx].thresholdTokens);
        const fiveMinCostUsd = prefix * pricing.cacheWrite5m / 1_000_000;
        const oneHourCostUsd = prefix * pricing.cacheWrite1h / 1_000_000;
        const deltaPct = fiveMinCostUsd ? Math.round((fiveMinCostUsd - oneHourCostUsd) / fiveMinCostUsd * 100) : 0;
        claudeTtlComparison = {
            visible: true,
            fiveMinCostUsd,
            oneHourCostUsd,
            recommendedWindow: oneHourCostUsd <= fiveMinCostUsd ? '1h' : '5m',
            deltaPct,
        };
    }

    return {
        activeCompactionLimit: cap,
        minThresholdTokens: points[0]?.thresholdTokens ?? 0,
        maxThresholdTokens: points.at(-1)?.thresholdTokens ?? 0,
        selectedTrimLevel: trimLevel,
        points,
        recommendedPoint: points[minCostIdx] ?? null,
        claudeTtlComparison,
    };
}

/**
 * Fritsch–Carlson monotone cubic Hermite SVG path builder (`0` overshoot, `0` `<linearGradient>`).
 */
export function buildFritschCarlsonSvgPath(
    pts: ReadonlyArray<{ readonly x: number; readonly y: number }>,
): string {
    if (pts.length === 0) {
        return '';
    }
    if (pts.length === 1) {
        return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    }
    if (pts.length === 2) {
        return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} L${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`;
    }

    const n = pts.length;
    const dx: number[] = [];
    const dy: number[] = [];
    const slopes: number[] = [];
    for (let i = 0; i < n - 1; i += 1) {
        const dxi = Math.max(0.0001, pts[i + 1].x - pts[i].x);
        const dyi = pts[i + 1].y - pts[i].y;
        dx.push(dxi);
        dy.push(dyi);
        slopes.push(dyi / dxi);
    }

    const m: number[] = new Array<number>(n);
    m[0] = slopes[0];
    for (let i = 1; i < n - 1; i += 1) {
        if (slopes[i - 1] * slopes[i] <= 0) {
            m[i] = 0;
        } else {
            m[i] = (slopes[i - 1] + slopes[i]) / 2;
        }
    }
    m[n - 1] = slopes[n - 2];

    for (let i = 0; i < n - 1; i += 1) {
        if (slopes[i] === 0) {
            m[i] = 0;
            m[i + 1] = 0;
        } else {
            const a = m[i] / slopes[i];
            const b = m[i + 1] / slopes[i];
            const hypot = Math.hypot(a, b);
            if (hypot > 3) {
                const tau = 3 / hypot;
                m[i] = tau * a * slopes[i];
                m[i + 1] = tau * b * slopes[i];
            }
        }
    }

    let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i += 1) {
        const h = dx[i] / 3;
        const c1x = pts[i].x + h;
        const c1y = pts[i].y + m[i] * h;
        const c2x = pts[i + 1].x - h;
        const c2y = pts[i + 1].y - m[i + 1] * h;
        d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${pts[i + 1].x.toFixed(1)},${pts[i + 1].y.toFixed(1)}`;
    }
    return d;
}

// ─── Grapheme-Safe `<= 20,000`-Unit Pager & Drawer 3 (`ctxtext` Inspector) ───

export {
    buildCtxInspectorDrawerHtml,
    MAX_TRANSIENT_IMAGE_BYTES,
    paginateGraphemeSafe,
    type CtxInspectorDrawerData,
    type GraphemeSafePage,
    type McpConfigSafeMetadata,
} from './core/ctx-inspector-drawer';

// ─── Compact 7+1 Partition Bar SVG (shared with Tab 1 Overview) ──────────────

// Keep the same category order and denominator on the Overview strip and ring.
function orderedParts(categories: readonly Category[]) {
    return [...categories].sort((a, b) => (a.slot || 10) - (b.slot || 10));
}

function stripe(id: string) {
    return `<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(30)">
        <rect width="9" height="9" fill="var(--ed-other)"/><rect width="2" height="9" fill="var(--ed-stripe)"/></pattern></defs>`;
}

function paint(c: Category, other = 'cx-stripe') {
    const color = c.slot ? c.color : `url(#${other})`;
    return `style="--cx-color:${color};--cx-pattern:${c.slot ? 'url(#' + c.pattern + ')' : color}"`;
}

export function renderPartition7BarSvgHtml(options: {
    readonly allocation?: Waffle400Allocation;
    readonly partitions?: Partitions;
    readonly a11yPatternOverlay?: boolean;
    readonly heightPx?: number;
}): string {
    const categories = options.allocation?.categories ?? [...collectCategories(options.partitions, getCopyRegister()).values()];
    const total = categories.reduce((n, c) => n + c.tokens, 0);
    if (!total) { return ''; }
    const h = options.heightPx ?? 14;
    let x = 0;
    const rects = orderedParts(categories).map(c => {
        const start = x;
        x += c.tokens;
        return `<rect data-partition-slice="${c.key}" x="${360 * start / total}" width="${360 * c.tokens / total}" height="${h}" ${paint(c, 'cx-strip-stripe')} fill="var(--cx-${options.a11yPatternOverlay ? 'pattern' : 'color'})"/>`;
    });
    return `<svg class="ctx-7bar-svg" viewBox="0 0 360 ${h}" width="100%" height="${h}" preserveAspectRatio="none" role="img" aria-label="${esc(tBi('Shares of the category total', '各类占分项合计的比例'))}">${stripe('cx-strip-stripe')}${rects.join('')}</svg>`;
}

// ─── Tab 4 `Context` Full Content Builder ────────────────────────────────────

export interface ContextExplorerItem {
    readonly id: string;
    readonly title: string;
    readonly partitionKey: ContentPartitionKey;
    readonly tokens: number;
    readonly diskBytes?: number | null;
    readonly stepIndex?: number | null;
    readonly provenance?: 'exact' | 'reconciled_estimate';
}

export interface ContextTabBuildInput {
    readonly activeIdentity?: DisplayIdentity;
    readonly requests?: readonly RequestLedgerRow[];
    readonly observation?: PublishedMonitorObservation | null;
    readonly displayPolicy?: DisplayPolicy;
    readonly usedTokens: number | null;
    readonly compactionLimitTokens: number | null;
    readonly nativeLimitTokens?: number | null;
    readonly basis?: 'compaction' | 'native';
    readonly vizMode?: 'ring' | 'map' | 'grid';
    readonly partitions?: Partitions;
    readonly items?: readonly ContextExplorerItem[];
    /** Optional legacy v1.17.5 `ContextBreakdownSnapshot` auto-adapted if `partitions`/`items` omitted. */
    readonly legacyBreakdown?: LegacyContextBreakdownLike | null;
    readonly modelId?: string | null;
    readonly modelLabel?: string | null;
    readonly sessionCallCount?: number;
    readonly cacheHitPct?: number | null;
    readonly avgDeltaTokensPerTurn?: number | null;
    readonly errorOrRetryCount?: number;
    readonly selectedTrimLevel?: ToolOutputTrimLevel;
    readonly displayCurrency?: CurrencyInput;
    readonly a11yPatternOverlay?: boolean;
    readonly privacyMasked?: boolean;
    readonly copyRegister?: CopyRegister;
    /** Only selects an observed request, never changes the snapshot. */
    readonly inspectedTurnIndex?: number | null;
}

function allocateCells<T>(keys: readonly T[], tokens: (key: T) => number, denom: number) {
    const rawQuotas = keys.map((key, orderIndex) => {
        const tok = tokens(key);
        const exact = denom > 0 && tok > 0 ? (tok / denom) * 400 : 0;
        const flo = Math.floor(exact);
        return {
            key,
            orderIndex,
            tok,
            flo,
            rem: exact - flo,
        };
    });

    const assigned = rawQuotas.reduce((acc, q) => acc + q.flo, 0);
    let remainingCells = 400 - assigned;

    const byRemainder = [...rawQuotas].sort(
        (a, b) => b.rem - a.rem || b.tok - a.tok || a.orderIndex - b.orderIndex,
    );
    for (let i = 0; i < byRemainder.length && remainingCells > 0; i += 1) {
        if (byRemainder[i].tok > 0 || i === byRemainder.length - 1) {
            byRemainder[i].flo += 1;
            remainingCells -= 1;
        }
    }
    if (remainingCells > 0) {
        byRemainder[0].flo += remainingCells;
    }

    return rawQuotas;
}

// Stable visual identities independent of rank, missing groups and display basis.
const sourceLabels = {
    other: ['Unclassified', '暂时无法细分', 0],
    rules_skills: ['Rules & skills', '规则与技能', 1],
    tools: ['Tools & results', '工具与结果', 2],
    system: ['System prompt', '系统提示', 3],
    assistant_thinking: ['Replies & reasoning', '回复与思考', 4],
    subagents: ['Subagents', '子助手', 5],
    plugins_mcp: ['Plugins & external tools', '插件与外部工具', 6],
    user: ['User messages', '用户消息', 7],
    media_files: ['Files & media', '文件与媒体', 9],
} as const;

interface Category {
    key: ReturnType<typeof mapCategoryToPartitionKey>;
    label: string;
    color: string;
    pattern: AcmPatternId;
    slot: number;
    tokens: number;
}

export function contextCategory(raw: string, reg: CopyRegister = getCopyRegister()): Category {
    const key = mapCategoryToPartitionKey(raw);
    if (Object.hasOwn(sourceLabels, key)) {
        const [en, zh, slot] = sourceLabels[key as keyof typeof sourceLabels];
        const label = reg === 'technical' && key === 'plugins_mcp' ? tBi('Plugins & MCP', '插件与 MCP')
            : reg === 'technical' && key === 'subagents' ? tBi('Subagents', '子智能体') : tBi(en, zh);
        return { key, label, slot, tokens: 0, color: slot ? `var(--c${slot})` : 'var(--ed-other)',
            pattern: slot ? TOOL_CATEGORY_PATTERN_IDS[slot - 1] : 'acm-pat-free' };
    }
    // Legacy labels remain distinct. In particular rules and the native
    // system prompt must not both inherit the old third color slot.
    const slot = { rules: 1, tool_results: 2, system: 3, thinking: 4, tool_calls: 5, skills: 6, chat: 7 }[key as ContentPartitionKey];
    const meta = PARTITION_VISUAL_META[key as ContentPartitionKey];
    const label = reg === 'technical' ? tBi(meta.techEn, meta.techZh) : tBi(meta.plainEn, meta.plainZh);
    return { key, label, slot, color: `var(--c${slot})`, pattern: TOOL_CATEGORY_PATTERN_IDS[slot - 1], tokens: 0 };
}

interface Detail {
    category: Category;
    id: string;
    title: string;
    tokens: number;
    step: number | null;
    bytes: number | null;
    exact: boolean;
}

function snapshot(input: ContextTabBuildInput, reg: CopyRegister) {
    const cb = input.legacyBreakdown;
    const byKey = collectCategories(input.partitions ?? cb?.segments, reg);
    // Per-category top items and the global top five overlap. Keep duplicate
    // occurrences *within* a source, e.g. two same-sized tool outputs.
    const candidates = [...(cb?.largestItems ?? [])];
    const unmatched = [...candidates];
    for (const seg of cb?.segments ?? []) {
        for (const item of seg.topItems ?? []) {
            const i = unmatched.findIndex(x => x.category === item.category && x.stepIndex === item.stepIndex
                && x.tokens === item.tokens && x.title === item.title);
            if (i < 0) { candidates.push(item); } else { unmatched.splice(i, 1); }
        }
    }
    const rawItems: readonly (Omit<ContextExplorerItem, 'partitionKey' | 'id'> & { partitionKey: string })[] =
        input.items ?? candidates.map(it => ({ ...it, partitionKey: it.category }));
    const details: Detail[] = [];
    // The parser can report only a prompt total and the last reply, with no
    // prompt sections. Do not reclassify that prompt as tools or system.
    const totalsOnly = cb?.measurementState === 'measured' && cb.attributionSource === 'steps'
        && !input.items && !input.partitions && candidates.length > 0 && candidates.every(it =>
            (it.category === 'other' && it.title === 'Measured prompt context'
                || it.category === 'assistant_thinking' && it.title === 'Latest assistant output')
            && byKey.has(it.category));
    if (totalsOnly) {
        const prompt = byKey.get('other');
        if (prompt) { prompt.label = tBi('Prompt (unsplit)', '提示词（未细分）'); }
        const output = byKey.get('assistant_thinking');
        if (output) { output.label = tBi('Last reply', '最近回复'); }
    }
    const sequence = new Map<string, number>();
    for (const item of rawItems) {
        const cat = byKey.get(mapCategoryToPartitionKey(item.partitionKey));
        const tokens = safeClampTokens(item.tokens);
        if (!cat || !tokens) { continue; }
        const step = typeof item.stepIndex === 'number' && Number.isSafeInteger(item.stepIndex) && item.stepIndex >= 0 ? item.stepIndex : null;
        const stem = `${cat.key}-${step ?? 'n'}`;
        const ordinal = 1 + (sequence.get(stem) ?? 0);
        sequence.set(stem, ordinal);
        const named = !totalsOnly && input.privacyMasked === false && input.displayPolicy === 'local';
        const place = step === null ? '' : ' · ' + tBi(`Step ${step}`, `步骤 ${step}`);
        const alias = cat.label + place + (!totalsOnly && (ordinal > 1 || step === null) ? ` #${ordinal}` : '');
        details.push({
            category: cat, id: `ctx-${stem}-${ordinal}`, tokens, step, exact: (totalsOnly && cat.tokens === tokens) || item.provenance === 'exact',
            title: named && item.title ? item.title : alias,
            bytes: typeof item.diskBytes === 'number' && Number.isSafeInteger(item.diskBytes) && item.diskBytes >= 0 ? item.diskBytes : null,
        });
    }
    const categories = [...byKey.values()].sort((a, b) => b.tokens - a.tokens);
    const total = categories.reduce((sum, c) => sum + c.tokens, 0);
    return { categories, total, totalsOnly, details: details.sort((a, b) => b.tokens - a.tokens) };
}

function percent(n: number, d: number): string {
    const p = n * 100 / d;
    if (p > 0 && p < 0.1) { return '<0.1%'; }
    if (p < 100 && p > 99.9) { return '>99.9%'; }
    return (p > 0 && p < 100 ? p.toFixed(1) : p.toFixed(1).replace(/\.0$/, '')) + '%';
}

function composition(input: ContextTabBuildInput, data: ReturnType<typeof snapshot>, used: number, limit: number) {
    const { categories, total, details, totalsOnly } = data;
    const largest = categories[0];
    const sorted = orderedParts(categories);
    const viz = input.vizMode ?? 'ring';
    const patterns = !!input.a11yPatternOverlay;
    const paintVar = patterns ? 'var(--cx-pattern)' : 'var(--cx-color)';
    const swatch = (c: Category) =>
        `<svg width="12" height="12" aria-hidden="true"><rect width="12" height="12" rx="3" ${paint(c)} fill="${paintVar}"/></svg>`;
    const mode = (key: typeof viz, title: string) =>
        `<button type="button" data-action="setContextVizMode" data-ctx-viz-mode="${key}" aria-pressed="${key === viz}">${esc(title)}</button>`;
    const action = (c: Category) =>
        `data-action="filterContextPartition" data-partition-key="${c.key}" aria-pressed="false"`;
    // Draw actual arcs, including a complete circle for a single reported category.
    // The list provides a full-size keyboard/touch target even for subpixel segments.
    const point = (v: number) => {
        const angle = Math.PI * 2 * v / total;
        return `${150 + 136 * Math.sin(angle)} ${150 - 136 * Math.cos(angle)}`;
    };
    let cursor = 0;
    const arcs = sorted.map(c => {
        const start = point(cursor);
        cursor += c.tokens;
        const shape = c.tokens === total ? 'circle cx="150" cy="150" r="136"'
            : `path d="M${start} A136 136 0 ${c.tokens > total / 2 ? 1 : 0} 1 ${point(cursor)}"`;
        return `<${shape} data-partition-key="${c.key}" ${paint(c)} stroke="${paintVar}"/>`;
    }).join('');
    const boxes = squarifyBoxes(categories, { x: 0, y: 0, w: 300, h: 240 });
    const tiles = boxes.map(({ rect: r, payload: c }) =>
        `<rect class="tm-tile" data-compact-tile="1" data-partition-key="${c.key}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" ${paint(c)} fill="${paintVar}"/>`).join('');
    // Unclassified usage always keeps its own CSS stripes, including on first paint.
    const cells = allocateCells(categories, c => c.tokens, total).map(({ key: c, flo }) =>
        `<span class="wf-cell" data-partition-key="${c.key}" style="--cx-color:${c.color}">${patterns && c.slot ? renderPatternOverlaySvgHtml(c.pattern, c.color, true) : ''}</span>`.repeat(flo)).join('');
    const other = categories.find(c => !c.slot);
    const note = totalsOnly && total !== used && other?.tokens === used
        ? tBi('Includes the last reply. Window usage above counts only the prompt.', '此处含最近回复，上方占用仅计提示词。')
        : total !== used ? tBi('Shares use the category sum, which differs from usage.', '分项合计与当前占用不同，占比按分项合计计算。')
        : tBi('Shares exclude remaining space.', '占比不含剩余空间。');
    const caption = total === used && other && !totalsOnly
        ? `<b>${formatNumber(other.tokens)}</b> ${tBiHtml('tokens are unclassified and included in the total.', '词元暂时无法细分，已计入总量。')}`
        : `${tBiHtml('Shares of', '占比按')} <b>${formatNumber(total)}</b> ${tBiHtml('tokens', '词元计算')}<br>${esc(note)}`;
    const source = input.legacyBreakdown?.attributionSource;
    const technical = (input.copyRegister ?? getCopyRegister()) === 'technical';
    let basis = tBi('Category counts', '分类计数');
    if (totalsOnly) { basis = tBi('Reported', '已上报'); }
    else if (source === 'steps' || source === 'prompt_sections' || source === 'token_breakdown') {
        basis = !technical ? tBi('Estimate', '估算')
            : source === 'steps' ? tBi('Estimated from steps', '按步骤估算')
            : source === 'token_breakdown' ? tBi('Group estimate', '按分组估算')
            : tBi('Estimated from prompt sections', '按提示词分段估算');
    }
    const lead = details[0];
    const locate = lead
        ? `<button type="button" id="ctxLocateLargestBtn" data-action="inspectContextItem" data-ctx-item-id="${lead.id}">${tBiHtml('Largest item', '最大条目')} · ${formatNumber(lead.tokens)}</button>`
        : `<button type="button" id="ctxLocateLargestBtn" ${action(largest)}>${tBiHtml('Largest category', '最大类别')} · ${esc(largest.label)}</button>`;
    const legend = [...categories].sort((a, b) => a.slot - b.slot).map(c => {
        const amount = formatNumber(c.tokens);
        const share = percent(c.tokens, total);
        const hasItems = details.some(d => d.category === c);
        return `<button type="button" class="ctx-v2-legend-btn" id="cx-choice-${c.key}" ${action(c)} data-ctx-filter="${c.key}"
            aria-label="${esc([c.label, amount, share].join(' · '))}" aria-expanded="false" aria-controls="cx-part-${c.key}">
            ${swatch(c)}<span>${esc(c.label)}</span><b>${amount}</b><span>${esc(share)}</span></button>
            <div class="cx-part" id="cx-part-${c.key}">
            ${limit ? `${tBiHtml('Share of limit', '占所选上限')} ${esc(percent(c.tokens, limit))} · ` : ''}
            ${hasItems
                ? `<button type="button" data-action="showContextItems" id="cx-show-${c.key}">${tBiHtml('View items', '查看条目')}</button>`
                : tBiHtml('No items reported', '暂无条目')}</div>`;
    }).join('');
    const visual = `<section class="cx-panel ctx-v2-viz-card" data-ctx-viz-active="${viz}">
        <div class="cx-line"><div class="cx-group"><h3>${tBiHtml('Current breakdown', '占用构成')}</h3><small>${esc(basis)}</small></div>
        <div class="cx-group" role="group" aria-label="${tBi('Breakdown view', '构成视图')}">
        ${mode('ring', tBi('Ring', '环图'))}${mode('map', tBi('Map', '地图'))}${mode('grid', tBi('400 cells', '400 格'))}</div></div>
        <svg width="0" height="0" aria-hidden="true" style="position:absolute">${stripe('cx-stripe')}</svg>
        <div class="cx-visual">
        <div class="cx-figure">
        <div id="ctxRingStage" aria-hidden="true" data-largest="${largest.key}"${viz === 'ring' ? '' : ' hidden'}>
            <svg viewBox="0 0 300 300" fill="none" stroke-width="26" stroke-linecap="butt">${arcs}</svg>
            <div class="cx-center"><span>${esc(largest.label)}</span><b>${esc(percent(largest.tokens, total))}</b></div></div>
        <div id="ctxTreemapStage"${viz === 'map' ? '' : ' hidden'}><svg viewBox="0 0 300 240" class="cx-map" aria-hidden="true">${tiles}</svg></div>
        <div id="ctxWaffleStage"${viz === 'grid' ? '' : ' hidden'}><div class="ctx-waffle-400" aria-hidden="true" data-cell-count="400">${cells}</div>
        <div class="cx-note">${tBiHtml('0.25% per cell, rounded by category. Tiny shares may have no cells.', '每格 0.25%，按类别取整。小项可能不足一格。')}</div></div>
        <div class="cx-caption">${caption}</div></div>
        <div class="cx-legend" role="group" aria-label="${tBi('Filter item details by category', '按类别筛选条目')}">${legend}</div>
        </div>
        ${lead ? '' : `<div class="cx-line cx-note">${tBiHtml('Category totals only', '仅提供分类合计')}${locate}</div>`}
    </section>`;
    const items = lead ? `<div class="cx-line cx-explore"><h3>${tBiHtml('Current items', '当前条目明细')}</h3>${locate}</div>
        ${explorer(details, limit, swatch)}` : '';
    return { visual, items };
}

function explorer(details: Detail[], limit: number, swatch: (c: Category) => string) {
    const rows = details.map((it, i) => {
        const title = esc(it.title);
        const category = esc(it.category.label);
        const share = limit > 0 ? esc(percent(it.tokens, limit)) : '—';
        return `<tr data-ctx-explorer-row="true" data-partition-key="${it.category.key}" data-ctx-item-id="${it.id}"
            data-title="${title}" data-category-tokens="${it.category.tokens}" data-tokens="${it.tokens}" data-step="${it.step ?? ''}" data-bytes="${it.bytes ?? ''}"
            data-measure="${it.exact ? 'exact' : 'estimate'}"${i >= 8 ? ' hidden' : ''}>
            <td><button type="button" class="ctx-item-open-btn" id="open-${it.id}" data-action="inspectContextItem"
              data-ctx-item-id="${it.id}">${swatch(it.category)}<span>${title}</span></button></td>
            <td class="cx-cat-name">${category}</td>
            <td>${it.exact ? '' : '≈ ' }${formatNumber(it.tokens)}</td><td>${share}</td>
            <td class="cx-bytes">${fmtDiskKb(it.bytes)}</td></tr>`;
    }).join('');
    const sort = (key: string, name: string) =>
        `<option value="${key}">${esc(name)}</option>`;
    const hint = tBi('Search item or category', '搜索条目或类别');
    return `<div class="cx-line cx-tools">
        <input id="ctxItemSearchInput" type="search" autocomplete="off" aria-label="${esc(hint)}" placeholder="${esc(hint)}">
        <select id="ctxItemSort" aria-label="${tBi('Sort items', '排序方式')}">
        ${sort('desc', tBi('Largest first', '占用从大到小'))}${sort('asc', tBi('Smallest first', '占用从小到大'))}
        ${sort('title', tBi('Name', '按名称'))}${sort('category', tBi('Category', '按类别'))}
        ${details.some(it => it.step !== null) ? sort('step', tBi('Step', '按步骤')) : ''}
        ${details.some(it => it.bytes !== null) ? sort('bytes', tBi('Disk size', '按文件大小')) : ''}</select>
        <button type="button" data-action="clearContextFilter" hidden>${tBiHtml('Clear filters', '清除筛选')}</button></div>
        <div class="cx-line cx-note"><span>${tBiHtml('Reported items only', '仅列已提供的条目')}${details.some(it => !it.exact) ? tBiHtml(' · ≈ estimate', ' · ≈ 估算') : ''}</span><span id="ctxMatchCount" aria-live="polite">${Math.min(8, details.length)} / ${details.length}</span></div>
        <div class="cx-table" data-scroll-key="ctx-items-table"><table>
        <thead><tr><th>${tBiHtml('Item', '条目')}</th><th class="cx-cat-name">${tBiHtml('Category', '类别')}</th>
        <th>${tBiHtml('Tokens', '占用')}</th><th>${tBiHtml('% of limit', '占上限')}</th><th class="cx-bytes">${tBiHtml('Disk', '本地大小')}</th></tr></thead>
        <tbody id="ctxExplorerTableBody">${rows}</tbody></table></div>
        <p class="cx-note" id="ctxNoMatch" hidden>${tBiHtml('No matching reported items.', '已提供的条目中无匹配项。')}</p>
        <button type="button" id="ctxShowAll" aria-controls="ctxExplorerTableBody" aria-expanded="false"${details.length > 8 ? '' : ' hidden'}>
        <span>${tBiHtml('Show all', '显示全部')} <b>${details.length}</b></span><span hidden>${tBiHtml('Show first 8', '收起至前 8 条')}</span></button>`;
}

function compressionSummary(cb: LegacyContextBreakdownLike | null | undefined) {
    const records = cb?.compactionCheckpoints ?? [];
    const cp = records[records.length - 1];
    if (!cp) { return ''; }
    const before = safeClampTokens(cp.beforeTokens);
    const after = safeClampTokens(cp.afterTokens);
    const change = after - before;
    const approximate = cb?.measurementState === 'estimated_post_compaction' ? '≈ ' : '';
    const text = [cp.beforeTokens, cp.afterTokens].every(n => Number.isSafeInteger(n) && n >= 0) ? `${formatNumber(before)} → ${approximate}${formatNumber(after)} (${approximate}${change > 0 ? '+' : ''}${formatNumber(change)})`
        : tBi('Before/after counts unavailable', '前后计数不完整');
    return `<div class="cx-compression"><b>${tBiHtml('Last compression', '最近压缩')}</b> ${esc(text)}
        · ${tBiHtml(records.length === 1 ? '1 checkpoint' : `${records.length} checkpoints`, `共 ${records.length} 个检查点`)}</div>`;
}

function readingLabel(input: ContextTabBuildInput): string {
    const state = input.legacyBreakdown?.measurementState;
    const source = input.observation?.tokenSource;
    if (source === 'zero_step_fresh') { return tBi('New session', '新会话'); }
    if (state === 'estimated_post_compaction') { return tBi('Post-compression estimate', '压缩后估算'); }
    if (state === 'estimated_rewind') { return tBi('Rewind estimate', '回退后估算'); }
    if (source === 'step_estimate') { return tBi('Step estimate', '步骤估算'); }
    if (source === 'breakdown_buckets') { return tBi('Category sum', '分项合计'); }
    if (source === 'gm_usage' || state === 'measured') { return tBi('Measured', '实测'); }
    return tBi('Session reading', '会话读数');
}

function limitSource(source?: ContextLimitProvenance): string {
    switch (source) {
        case 'model_guess': return tBi('Model estimate', '模型估算');
        case 'model_catalog': return tBi('Model catalog', '模型目录');
        case 'ls_metadata': return tBi('Host metadata', '宿主元数据');
        case 'planner_config': return tBi('Planner settings', '规划设置');
        case 'explicit_override': return tBi('Manual override', '手动设置');
        default: return '';
    }
}

export function buildContextTabContent(input: ContextTabBuildInput): string {
    const reg = input.copyRegister ?? getCopyRegister();
    const obs = input.observation;
    const cb = obs?.isZeroStepFresh ? null : input.legacyBreakdown;
    const rawUsed = obs ? (obs.isIncomplete ? null : obs.usedTokens) : input.usedTokens;
    const used = typeof rawUsed === 'number' && Number.isFinite(rawUsed) && rawUsed >= 0 ? safeClampTokens(rawUsed) : null;
    const compact = safeClampTokens(obs ? obs.compactionLimit : input.compactionLimitTokens ?? cb?.effectiveBudgetTokens);
    const native = safeClampTokens(obs ? obs.nativeLimit : input.nativeLimitTokens ?? cb?.nativeLimitTokens);
    const requested = obs?.actualBasis ?? input.basis;
    const basis = native && (!compact || requested === 'native') ? 'native' : 'compaction';
    const limit = basis === 'native' ? native : compact;
    const dual = compact && native && compact !== native;
    const identity = input.activeIdentity;
    const handle = stableSession(identity?.sessionHandle) ? identity.sessionHandle : '';
    const local = input.displayPolicy === 'local';
    const sessionLabel = handle && local ? identity?.sessionLabel : undefined;
    const points = !obs?.isZeroStepFresh ? contextPoints(input.requests ?? [], handle) : [];
    const latest = points[points.length - 1];
    const selected = input.inspectedTurnIndex != null ? points.find(p => p.turn === input.inspectedTurnIndex) : undefined;
    const free = used !== null && limit ? Math.max(0, limit - used) : null;
    const over = used !== null && limit ? Math.max(0, used - limit) : 0;
    const provenance = basis === 'native' ? obs?.nativeLimitProvenance : obs?.compactionLimitProvenance;
    const estimate = provenance === 'model_guess' ? '≈ ' : '';
    const technical = reg === 'technical';
    // A selected or assigned model can differ from the one supplying this measurement.
    const measured = obs ? obs.measuredModel : input.modelId;
    const spec = measured && !obs?.isZeroStepFresh ? getCatalogModelSpec(measured) : undefined;
    const label = spec && getModelDisplayName(spec.placeholderId);
    const name = spec && label && label !== spec.placeholderId && !label.includes('@')
        ? localizePickerEffortLabel(spec.placeholderId, label, getLanguage()) : '';
    const source = limitSource(provenance);
    const model = basis === 'native';
    const scale = model ? tBi('Capacity', '总容量') : dual ? tBi('Guide', '参考线') : tBi('Auto-summary guide', '自动整理参考线');
    const limitTip = limit ? richTipAttrs({
        key: 'context:limit', title: name || scale,
        body: model ? tBi('Model capacity is the full context window. The app may summarize earlier.', '模型总容量是完整上下文窗口，应用可能提前整理。')
            : tBi('This guide estimates when the app may summarize older messages.', '参考线用于估算应用何时可能整理较早的消息。'),
        meta: [scale, estimate + formatNumber(limit), source].filter(Boolean).join(' · '), focusable: true,
    }) : '';
    const capButton = (key: 'compaction' | 'native', label: string) =>
        `<button type="button" data-action="setOverviewSetting" data-setting-key="contextPctBasis" data-setting-value="${key}" aria-pressed="${basis === key}">${esc(label)}</button>`;
    const switcher = dual ? `<div class="cx-group" role="group" aria-label="${tBi('Compare against', '查看依据')}" data-setting-switch="contextPctBasis">
        ${capButton('compaction', technical ? tBi('Compaction limit', '压缩上限') : tBi('Auto-summary', '自动整理前'))}
        ${capButton('native', technical ? tBi('Native window', '原生窗口') : tBi('Model capacity', '模型总容量'))}</div>` : '';
    const empty = used === null && !points.length && !handle && !obs?.subjectCascadeId;
    const header = `<header class="cx-line"><h2 id="tab-context-heading" tabindex="-1">${sessionLabel ? esc(sessionLabel) : tRegHtml('nav.context', undefined, reg)}</h2>${switcher}</header>`;
    const warning = obs?.compactionWarningLevel;
    const tone = over || warning === 'critical' || warning === 'overflow' ? 'danger' : warning === 'elevated' ? 'warn' : '';
    const message = over ? `<b data-ctx-overflow="true">${tBiHtml('Over by', '已超出')} ${formatNumber(over)}</b> `
        : tone ? `<b>${warning === 'overflow' ? tBiHtml('Past the auto-summary guide.', '已超过自动整理参考线。')
            : tBiHtml('Near the auto-summary guide.', '已接近自动整理参考线。')}</b> ` : '';
    const note = used === null ? tBi('Current usage unavailable.', '当前用量未知。')
        : !limit ? ''
        : model ? tBi('The app may summarize before this window fills.', '应用可能在用满前自动整理。')
        : tBi('The app decides when to summarize.', '自动整理的时机由应用决定。');
    const summary = `<section class="cx-summary" data-tone="${tone}">
        <div class="cx-capacity">
            <div class="cx-remaining">${model ? tBiHtml('Capacity left', '按总容量还剩') : tBiHtml('Est. remaining', '预计还可用')}
            <strong>${displayCount(free)}</strong> ${tBiHtml('tokens', '词元')}</div>
            <div class="cx-meter">
            ${used !== null && limit ? `<div class="cx-track" aria-hidden="true"><i style="width:${Math.min(100, used / limit * 100)}%"></i></div>` : ''}
            <div class="cx-line"><span>${tBiHtml('Used', '已用')} <b>${displayCount(used)}${used !== null && limit ? ' · ' + esc(percent(used, limit)) : ''}</b>
            ${used !== null ? `<small>${esc(readingLabel(input))}</small>` : ''}</span>
            <span${limitTip}>${limit ? `${esc(scale)} <b>${estimate}${formatNumber(limit)}</b>` : tBiHtml('Limit unknown', '上限未知')}</span></div></div>
        </div>
        <div class="cx-note">${message}${esc(note)}</div>
        <details id="ctxBasisHelp"><summary id="ctxBasisInfo">${tBiHtml('How it works', '计算说明')}</summary>
        ${name || source ? `<div>${esc([name, scale, source].filter(Boolean).join(' · '))}</div>` : ''}
        ${tBiHtml('Tokens are units of content. Space left = limit − usage, down to zero. Switching limits only changes the comparison. Shares use the sum of categories.',
            '词元与字数不一一对应。余量为上限减已用量，最低为零。切换只改变余量和占用比例。构成按分类合计计算。')}
        ${dual ? `<div>${tBiHtml('Auto-summary guide', '自动整理参考线')} ${obs?.compactionLimitProvenance === 'model_guess' ? '≈ ' : ''}${formatNumber(compact)}
        · ${tBiHtml('Model capacity', '模型总容量')} ${obs?.nativeLimitProvenance === 'model_guess' ? '≈ ' : ''}${formatNumber(native)}</div>` : ''}
        </details>
        ${latest ? `<button type="button" id="ctxHistoryLink" data-scroll-to="ctxHistory">${points.some(p => p.delta !== null)
            ? tBiHtml('View changes by request', '查看每次变化') : tBiHtml('View request readings', '查看请求读数')}</button>` : ''}</section>`;
    const data = used ? snapshot(input, reg) : null;
    const breakdown = data?.total && used ? composition(input, data, used, limit) : null;
    const visual = breakdown?.visual ?? (used === null ? '' : `<div class="cx-panel cx-note">${used === 0 ? tBiHtml('No context used yet.', '当前会话尚未占用上下文。')
        : tBiHtml('Only the total is available. Category counts were not reported.', '只有当前用量，暂无分类数据。')}</div>`);
    const history = `<template id="ctxRequestPoints">${esc(JSON.stringify(points))}</template>
        <div id="ctxHistory"${latest ? ' tabindex="-1" role="region" aria-labelledby="ctxHistoryHeading"' : ''}>${renderHistory(points, selected?.id)}</div>
        ${recentCache(latest, reg)}${compressionSummary(cb)}`;
    const body = empty
        ? `<div class="cx-panel">${tBiHtml('Open an Antigravity conversation to see its context window.', '打开 Antigravity 会话后，即可查看上下文窗口。')}</div>`
        : summary + visual + history + (breakdown?.items ?? '');
    return `<section class="ctx-v2-tab" data-ctx-tab="true" data-ctx-empty="${empty}" data-session-handle="${handle}"
        data-ctx-basis="${basis}" data-ctx-limit="${limit}" data-ctx-viz="${input.vizMode ?? 'ring'}"
        data-ctx-local="${local}" data-ctx-masked="${input.privacyMasked !== false}" aria-labelledby="tab-context-heading">${header}${body}</section>`;
}

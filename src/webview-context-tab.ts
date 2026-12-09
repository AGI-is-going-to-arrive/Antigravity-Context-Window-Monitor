/**
 * Tab 4 `Context` Content Builder, Exact-400 Hamilton Waffle Allocator (`D16`),
 * 2-Level `share^0.35` Squarified Treemap Layout, 4-Facet Session Health Ring,
 * `compactionLimit`-Anchored Space-Saving Simulator, and `ctxtext` Drawer 3 Builder.
 *
 * Pure TypeScript module (zero DOM globals — compiles cleanly under both
 * `tsconfig.json` and `tsconfig.client.json`).
 */

import {
    PARTITION_VISUAL_META,
    PARTITION_VISUAL_ORDER,
    renderPatternOverlaySvgHtml,
    renderPatternSwatchSvgHtml,
    type AcmPatternId,
    type ContextPartitionVisualKey,
} from './core/svg-print-patterns';
import {
    formatCurrencyAmount,
    type CurrencyInput,
} from './core/currency';
import {
    formatNumber,
    getCopyRegister,
    renderDualLayerHelpButtonHtml,
    renderTakeawayBannerHtml,
    tBi,
    tReg,
    tRegHtml,
    type CopyRegister,
} from './i18n-core';
import { ICON } from './webview-icons';
import { esc, tBiHtml } from './webview-helpers';

/** Structural adapter for v1.17.5 `ContextBreakdownSnapshot` (keeps client bundle isolated from `tracker.ts`). */
export interface LegacyContextBreakdownLike {
    readonly usedTokens: number;
    readonly effectiveBudgetTokens: number;
    readonly nativeLimitTokens: number;
    readonly segments: ReadonlyArray<{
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
        return `${(v / 1_000_000).toFixed(v % 1_000_000 === 0 ? 0 : 2).replace(/\.?0+$/, '')}M`;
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

/** Maps legacy v1 9-category keys or v2 7+1 keys into canonical `ContentPartitionKey`. */
export function mapCategoryToPartitionKey(rawKey: string): ContentPartitionKey {
    switch (rawKey) {
        case 'chat':
        case 'user':
        case 'assistant':
            return 'chat';
        case 'skills':
            return 'skills';
        case 'rules':
        case 'rules_skills':
            return 'rules';
        case 'tool_results':
        case 'tools':
            return 'tool_results';
        case 'tool_calls':
        case 'subagents':
        case 'media':
        case 'other':
            return 'tool_calls';
        case 'thinking':
            return 'thinking';
        case 'system':
        case 'plugins_mcp':
        default:
            return 'system';
    }
}

// ─── D16 Exact-400 Hamilton Waffle Allocator ─────────────────────────────────

export interface WafflePartitionInput {
    readonly key: string;
    readonly tokens: number;
}

export interface Waffle400Allocation {
    readonly totalCells: 400;
    readonly usedTokens: number;
    readonly limitTokens: number;
    readonly freeTokens: number;
    readonly isOverflow: boolean;
    readonly reconciledTokens: Readonly<Record<ContextPartitionVisualKey, number>>;
    readonly counts: Readonly<Record<ContextPartitionVisualKey, number>>;
    readonly cells: readonly ContextPartitionVisualKey[];
}

/**
 * Exact-400 Hamilton largest-remainder waffle allocator (`D16`, `CC-40`):
 * - Negative / non-finite `usedTokens` or `limitTokens <= 0` -> `null`.
 * - No-evidence `(empty, null)` -> `null`.
 * - Literal `usedTokens === 0` -> exact `400` `'free'` cells.
 * - Caps EACH merged partition key AND `usedTokens`/`limitTokens` at `SAFE_TOK_CAP = 1e12`.
 * - Reconciles positive residual `usedTokens - sum(7 partitions)` into `'system'`.
 * - On `>= 100%` overflow (`usedTokens >= limitTokens`), sets `freeTokens = 0` (`free` cells = `0`).
 * - Always guarantees `cells.length === 400` and `sum(Object.values(counts)) === 400`.
 */
export function allocateWaffle400(
    partitions: readonly WafflePartitionInput[] | Readonly<Partial<Record<string, number>>> | null | undefined,
    usedTokens: number | null | undefined,
    limitTokens: number | null | undefined,
): Waffle400Allocation | null {
    if (
        usedTokens === null ||
        usedTokens === undefined ||
        typeof usedTokens !== 'number' ||
        !Number.isFinite(usedTokens) ||
        usedTokens < 0
    ) {
        return null;
    }
    if (
        limitTokens === null ||
        limitTokens === undefined ||
        typeof limitTokens !== 'number' ||
        !Number.isFinite(limitTokens) ||
        limitTokens <= 0
    ) {
        return null;
    }

    const clampedUsed = Math.min(SAFE_TOK_CAP, Math.floor(usedTokens));
    const clampedLimit = Math.max(1, Math.min(SAFE_TOK_CAP, Math.floor(limitTokens)));

    const merged: Record<ContentPartitionKey, number> = {
        chat: 0,
        skills: 0,
        rules: 0,
        tool_results: 0,
        tool_calls: 0,
        system: 0,
        thinking: 0,
    };

    if (Array.isArray(partitions)) {
        for (const entry of partitions) {
            if (!entry || typeof entry.key !== 'string' || entry.key === 'free') {
                continue;
            }
            const pk = mapCategoryToPartitionKey(entry.key);
            merged[pk] = Math.min(SAFE_TOK_CAP, merged[pk] + safeClampTokens(entry.tokens));
        }
    } else if (partitions && typeof partitions === 'object') {
        for (const [k, v] of Object.entries(partitions)) {
            if (k === 'free') {
                continue;
            }
            const pk = mapCategoryToPartitionKey(k);
            merged[pk] = Math.min(SAFE_TOK_CAP, merged[pk] + safeClampTokens(v));
        }
    }

    // Literal 0-used session -> 400 free cells
    if (clampedUsed === 0) {
        const zeroCounts: Record<ContextPartitionVisualKey, number> = {
            chat: 0,
            skills: 0,
            rules: 0,
            tool_results: 0,
            tool_calls: 0,
            system: 0,
            thinking: 0,
            free: 400,
        };
        const zeroToks: Record<ContextPartitionVisualKey, number> = {
            ...zeroCounts,
            free: clampedLimit,
        };
        return {
            totalCells: 400,
            usedTokens: 0,
            limitTokens: clampedLimit,
            freeTokens: clampedLimit,
            isOverflow: false,
            reconciledTokens: zeroToks,
            counts: zeroCounts,
            cells: new Array<ContextPartitionVisualKey>(400).fill('free'),
        };
    }

    let sum7 = 0;
    for (const k of CONTENT_PARTITION_ORDER) {
        sum7 += merged[k];
    }

    if (sum7 < clampedUsed) {
        merged.system = Math.min(SAFE_TOK_CAP, merged.system + (clampedUsed - sum7));
        sum7 = CONTENT_PARTITION_ORDER.reduce((acc, k) => acc + merged[k], 0);
    } else if (sum7 > clampedUsed && sum7 > 0) {
        const scale = clampedUsed / sum7;
        let scaledSum = 0;
        for (const k of CONTENT_PARTITION_ORDER) {
            merged[k] = Math.floor(merged[k] * scale);
            scaledSum += merged[k];
        }
        if (scaledSum < clampedUsed) {
            merged.system += clampedUsed - scaledSum;
        }
        sum7 = clampedUsed;
    }

    const isOverflow = clampedUsed > clampedLimit;
    const freeTokens = clampedUsed >= clampedLimit ? 0 : clampedLimit - clampedUsed;
    const denom = clampedUsed >= clampedLimit ? sum7 : clampedLimit;

    const reconciledTokens: Record<ContextPartitionVisualKey, number> = {
        ...merged,
        free: freeTokens,
    };

    const rawQuotas = PARTITION_VISUAL_ORDER.map((key, orderIndex) => {
        const tok = reconciledTokens[key];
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

    let assigned = rawQuotas.reduce((acc, q) => acc + q.flo, 0);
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

    const counts = {
        chat: 0,
        skills: 0,
        rules: 0,
        tool_results: 0,
        tool_calls: 0,
        system: 0,
        thinking: 0,
        free: 0,
    } as Record<ContextPartitionVisualKey, number>;

    const cells: ContextPartitionVisualKey[] = [];
    for (const key of PARTITION_VISUAL_ORDER) {
        const q = rawQuotas.find((r) => r.key === key)!;
        counts[key] = q.flo;
        for (let c = 0; c < q.flo; c += 1) {
            cells.push(key);
        }
    }

    return {
        totalCells: 400,
        usedTokens: clampedUsed,
        limitTokens: clampedLimit,
        freeTokens,
        isOverflow,
        reconciledTokens,
        counts,
        cells,
    };
}

// ─── 2-Level Perceptual `share^0.35` Squarified Treemap Layout ───────────────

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

interface WeightedNode<T> {
    readonly area: number;
    readonly payload: T;
}

function worstAspectRatio(rowAreas: readonly number[], shortSide: number): number {
    if (rowAreas.length === 0 || shortSide <= 0) {
        return Number.POSITIVE_INFINITY;
    }
    let sum = 0;
    let minA = Number.POSITIVE_INFINITY;
    let maxA = 0;
    for (const a of rowAreas) {
        sum += a;
        if (a < minA) {
            minA = a;
        }
        if (a > maxA) {
            maxA = a;
        }
    }
    if (sum <= 0 || minA <= 0) {
        return Number.POSITIVE_INFINITY;
    }
    const s2 = sum * sum;
    const w2 = shortSide * shortSide;
    return Math.max((w2 * maxA) / s2, s2 / (w2 * minA));
}

function squarifyBoxes<T>(
    nodes: readonly WeightedNode<T>[],
    bounds: TreemapRect,
): ReadonlyArray<{ readonly rect: TreemapRect; readonly payload: T }> {
    const positive = nodes.filter((n) => n.area > 0);
    if (positive.length === 0 || bounds.w <= 0 || bounds.h <= 0) {
        return [];
    }
    const totalWeight = positive.reduce((s, n) => s + n.area, 0);
    const totalArea = bounds.w * bounds.h;
    const scaled = positive
        .map((n) => ({
            area: (n.area / totalWeight) * totalArea,
            payload: n.payload,
        }))
        .sort((a, b) => b.area - a.area);

    const out: Array<{ readonly rect: TreemapRect; readonly payload: T }> = [];
    let rect = { ...bounds };
    let row: Array<{ readonly area: number; readonly payload: T }> = [];

    const layoutRow = (currentRow: ReadonlyArray<{ readonly area: number; readonly payload: T }>): void => {
        const rowArea = currentRow.reduce((s, item) => s + item.area, 0);
        const horizontalSplit = rect.w >= rect.h;
        if (horizontalSplit) {
            const stripW = rect.h > 0 ? rowArea / rect.h : 0;
            let cursorY = rect.y;
            for (const item of currentRow) {
                const itemH = stripW > 0 ? item.area / stripW : 0;
                out.push({
                    rect: { x: rect.x, y: cursorY, w: stripW, h: itemH },
                    payload: item.payload,
                });
                cursorY += itemH;
            }
            rect = { x: rect.x + stripW, y: rect.y, w: Math.max(0, rect.w - stripW), h: rect.h };
        } else {
            const stripH = rect.w > 0 ? rowArea / rect.w : 0;
            let cursorX = rect.x;
            for (const item of currentRow) {
                const itemW = stripH > 0 ? item.area / stripH : 0;
                out.push({
                    rect: { x: cursorX, y: rect.y, w: itemW, h: stripH },
                    payload: item.payload,
                });
                cursorX += itemW;
            }
            rect = { x: rect.x, y: rect.y + stripH, w: rect.w, h: Math.max(0, rect.h - stripH) };
        }
    };

    for (const item of scaled) {
        const shortSide = Math.min(rect.w, rect.h);
        if (row.length === 0) {
            row.push(item);
            continue;
        }
        const currentAreas = row.map((r) => r.area);
        const nextAreas = [...currentAreas, item.area];
        if (worstAspectRatio(nextAreas, shortSide) <= worstAspectRatio(currentAreas, shortSide)) {
            row.push(item);
        } else {
            layoutRow(row);
            row = [item];
        }
    }
    if (row.length > 0) {
        layoutRow(row);
    }
    return out;
}

/**
 * Computes the 2-level perceptual `min(1, share)^0.35` Squarified Treemap layout
 * (`CC-40`, `ARCHITECTURE_DEV_SPEC.md` §6.4).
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
    const denom = isOverflowOrFull ? Math.max(1, safeUsed) : safeLimit;

    const filtered = nodes.filter(
        (n) => n.tokens > 0 && !(isOverflowOrFull && n.partitionKey === 'free'),
    );
    if (filtered.length === 0) {
        return [];
    }

    const weighted: WeightedNode<TreemapInputNode>[] = filtered.map((n) => {
        const share = Math.min(1, Math.max(0, n.tokens / denom));
        // Perceptual easing min(1, share)^0.35 keeps tiny Rules/Skills slices clickable
        const easedWeight = Math.pow(share, 0.35);
        return { area: Math.max(0.0001, easedWeight), payload: n };
    });

    const topBoxes = squarifyBoxes(weighted, bounds);
    return topBoxes.map(({ rect, payload }) => {
        const meta = PARTITION_VISUAL_META[payload.partitionKey];
        const shareLimit = (payload.tokens / safeLimit) * 100;
        const shareUsed = safeUsed > 0 ? (payload.tokens / safeUsed) * 100 : 0;

        let childTiles: TreemapChildTile[] = [];
        if (payload.children && payload.children.length > 1 && rect.w >= 18 && rect.h >= 22) {
            const headerOffset = Math.min(8, rect.h * 0.28);
            const innerBounds: TreemapRect = {
                x: rect.x + 0.6,
                y: rect.y + headerOffset,
                w: Math.max(0, rect.w - 1.2),
                h: Math.max(0, rect.h - headerOffset - 0.6),
            };
            const childWeighted = payload.children
                .filter((ch) => ch.tokens > 0)
                .slice(0, 6)
                .map((ch) => ({
                    area: Math.pow(Math.min(1, ch.tokens / Math.max(1, payload.tokens)), 0.35),
                    payload: ch,
                }));
            childTiles = squarifyBoxes(childWeighted, innerBounds).map((cb) => ({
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
    readonly projectedCostUsd: number;
    readonly projectedWaitSeconds: number;
    readonly savingsPct: number;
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
    readonly recommendedPoint: SimulatorCandidatePoint;
    readonly claudeTtlComparison: ClaudeCacheTtlComparison | null;
}

export interface SpaceSavingSimulationInput {
    readonly compactionLimitTokens: number;
    readonly usedTokens: number;
    readonly toolResultsTokens: number;
    readonly sessionCallCount: number;
    readonly modelId?: string | null;
    readonly selectedTrimLevel?: ToolOutputTrimLevel;
    /** Base input USD per 1M tokens (defaults to `2.0` for Gemini 4 Neon / `3.0` for Claude Sonnet). */
    readonly inputPricePer1MUsd?: number;
    /** Cache read discount multiplier (defaults to `0.05` on Gemini 4 / `0.10` on Claude). */
    readonly cacheReadMultiplier?: number;
}

const SIMULATOR_RATIOS = [0.45, 0.55, 0.65, 0.75, 0.85, 0.92] as const;

export function isClaudeFamilyModel(modelId: string | null | undefined): boolean {
    if (!modelId) {
        return false;
    }
    const lower = modelId.toLowerCase();
    return lower.includes('claude') || lower.includes('sonnet') || lower.includes('opus') || lower.includes('haiku');
}

/**
 * Dynamically scales compaction candidate thresholds to `0.45..0.92 × compactionLimit`
 * (`230K..471K` on `512K` Gemini 4; `90K..184K` on `200K` Claude — `CC-44`) and evaluates
 * tool-output pruning (`Off / 32K / 16K / 8K / 4K`), exposing Claude `5m vs 1h` comparison
 * strictly when `isClaudeFamilyModel && sessionCallCount >= 50`.
 */
export function computeSpaceSavingSimulation(
    input: SpaceSavingSimulationInput,
): SpaceSavingSimulationResult {
    const cap = Math.max(32_000, safeClampTokens(input.compactionLimitTokens) || 512_000);
    const isClaude = isClaudeFamilyModel(input.modelId);
    const trimLevel: ToolOutputTrimLevel = input.selectedTrimLevel ?? 8000;
    const baseRatePer1M = input.inputPricePer1MUsd ?? (isClaude ? 3.0 : 2.0);
    const cacheMult = input.cacheReadMultiplier ?? (isClaude ? 0.10 : 0.05);
    const calls = Math.max(8, input.sessionCallCount || 24);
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

    const rawPoints = SIMULATOR_RATIOS.map((ratio) => {
        const thresholdTokens = Math.round(cap * ratio);
        const effectiveAvgCtx = Math.max(16_000, thresholdTokens * 0.62 - trimmedToolSavings * 0.45);
        // Compaction rebuilds prefix more often when ratio is too low (0.45), while very high ratios (0.92) carry heavy tail tokens
        const compactionRebuildCount = Math.max(1, (1.05 - ratio) * (calls / 9));
        const warmTurnTokens = effectiveAvgCtx * calls * cacheMult;
        const rebuildFreshTokens = compactionRebuildCount * thresholdTokens * 0.85;
        const effectiveBilledTokens = warmTurnTokens + rebuildFreshTokens;
        const projectedCostUsd = Number(((effectiveBilledTokens / 1_000_000) * baseRatePer1M).toFixed(4));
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

    const baselineCost = Math.max(0.0001, rawPoints[rawPoints.length - 1].projectedCostUsd);
    let minCostIdx = 0;
    for (let i = 1; i < rawPoints.length; i += 1) {
        if (rawPoints[i].projectedCostUsd < rawPoints[minCostIdx].projectedCostUsd) {
            minCostIdx = i;
        }
    }

    const points: SimulatorCandidatePoint[] = rawPoints.map((pt, idx) => ({
        ...pt,
        savingsPct: Math.round(((baselineCost - pt.projectedCostUsd) / baselineCost) * 100),
        isRecommended: idx === minCostIdx,
    }));

    let claudeTtlComparison: ClaudeCacheTtlComparison | null = null;
    if (isClaude && input.sessionCallCount >= 50) {
        const recCost = points[minCostIdx].projectedCostUsd;
        const fiveMinCostUsd = Number((recCost * 1.18).toFixed(4));
        const oneHourCostUsd = Number((recCost * 0.94).toFixed(4));
        const deltaPct = Math.round(((fiveMinCostUsd - oneHourCostUsd) / Math.max(0.0001, fiveMinCostUsd)) * 100);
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
        minThresholdTokens: points[0].thresholdTokens,
        maxThresholdTokens: points[points.length - 1].thresholdTokens,
        selectedTrimLevel: trimLevel,
        points,
        recommendedPoint: points[minCostIdx],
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

export function renderPartition7BarSvgHtml(options: {
    readonly allocation: Waffle400Allocation;
    readonly a11yPatternOverlay?: boolean;
    readonly heightPx?: number;
}): string {
    const { allocation } = options;
    const usePat = Boolean(options.a11yPatternOverlay);
    const h = options.heightPx ?? 14;
    const totalW = 360;
    const activeKeys = PARTITION_VISUAL_ORDER.filter((k) => allocation.reconciledTokens[k] > 0);
    if (activeKeys.length === 0) {
        return '';
    }
    const gap = activeKeys.length > 1 ? 1.2 : 0; // >= 1px post-stroke gap!
    const usableW = Math.max(10, totalW - gap * (activeKeys.length - 1));
    const denom = activeKeys.reduce((s, k) => s + allocation.reconciledTokens[k], 0) || 1;

    let cursorX = 0;
    const rects = activeKeys.map((key, idx) => {
        const meta = PARTITION_VISUAL_META[key];
        const rawW = (allocation.reconciledTokens[key] / denom) * usableW;
        const w = idx === activeKeys.length - 1 ? Math.max(1, totalW - cursorX) : Math.max(1.5, rawW);
        const x = cursorX;
        cursorX += w + gap;
        const fill = usePat || key === 'free' ? `url(#${meta.patternId})` : meta.colorVar;
        const baseBg = `<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${h}" fill="var(--ed-surface)"/>`;
        const fg = `<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="${h}" fill="${fill}" data-partition-slice="${key}"/>`;
        return `${baseBg}${fg}`;
    });

    return `<svg class="ctx-7bar-svg" viewBox="0 0 ${totalW} ${h}" width="100%" height="${h}" preserveAspectRatio="none" role="img" aria-label="${esc(tBi('7+1 context partition bar', '7+1 空间占用分布条'))}">${rects.join('')}</svg>`;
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
    readonly usedTokens: number | null;
    readonly compactionLimitTokens: number | null;
    readonly nativeLimitTokens?: number | null;
    readonly basis?: 'compaction' | 'native';
    readonly vizMode?: 'map' | 'grid';
    readonly partitions?: Readonly<Partial<Record<string, number>>> | readonly WafflePartitionInput[] | null;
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
    /** Optional historical turn-`k` inspection badge (`null` = live latest turn). */
    readonly inspectedTurnIndex?: number | null;
}

function adaptLegacyBreakdown(
    cb: LegacyContextBreakdownLike | null | undefined,
    privacyMasked: boolean,
): {
    partitions: Record<ContentPartitionKey, number>;
    items: ContextExplorerItem[];
} {
    const partitions: Record<ContentPartitionKey, number> = {
        chat: 0,
        skills: 0,
        rules: 0,
        tool_results: 0,
        tool_calls: 0,
        system: 0,
        thinking: 0,
    };
    const items: ContextExplorerItem[] = [];
    if (!cb) {
        return { partitions, items };
    }
    for (const seg of cb.segments) {
        const pk = mapCategoryToPartitionKey(seg.key);
        partitions[pk] += safeClampTokens(seg.tokens);
    }
    const rawItems = cb.largestItems || [];
    rawItems.forEach((it, idx) => {
        const pk = mapCategoryToPartitionKey(it.category);
        items.push({
            id: `ctx-item-${idx}-${pk}`,
            title: privacyMasked ? `${tReg('privacy.maskedToken')} #${idx + 1}` : it.title,
            partitionKey: pk,
            tokens: safeClampTokens(it.tokens),
            stepIndex: it.stepIndex ?? null,
            provenance: 'reconciled_estimate',
        });
    });
    return { partitions, items };
}

export function buildContextTabContent(input: ContextTabBuildInput): string {
    const reg: CopyRegister = input.copyRegister ?? getCopyRegister();
    const masked = Boolean(input.privacyMasked);
    const usePatterns = Boolean(input.a11yPatternOverlay);
    const basis = input.basis === 'native' ? 'native' : 'compaction';
    const vizMode = input.vizMode === 'grid' ? 'grid' : 'map';

    const cb = input.legacyBreakdown;
    const compactionCap =
        safeClampTokens(input.compactionLimitTokens) ||
        safeClampTokens(cb?.effectiveBudgetTokens) ||
        512_000;
    const nativeCap =
        safeClampTokens(input.nativeLimitTokens) ||
        safeClampTokens(cb?.nativeLimitTokens) ||
        Math.max(compactionCap, 1_000_000);
    const activeLimit = basis === 'native' ? nativeCap : compactionCap;

    const rawUsed =
        input.usedTokens !== undefined ? input.usedTokens : (cb ? cb.usedTokens : null);
    const adapted = adaptLegacyBreakdown(cb, masked);
    const partitionsSource = input.partitions ?? adapted.partitions;
    const waffle = allocateWaffle400(partitionsSource, rawUsed, activeLimit);

    // 0-session / no-evidence empty state
    if (!waffle) {
        const emptyHealth = computeContextHealthScore({ hasActiveSession: false });
        return `<section class="ctx-v2-tab" data-ctx-tab="true" data-ctx-empty="true" aria-labelledby="tab-context-heading">
            <header class="ctx-v2-header">
                <h2 id="tab-context-heading" class="ed-pane-title" tabindex="-1">${tRegHtml('nav.context', undefined, reg)}</h2>
                <span class="ctx-health-empty-chip">${tBiHtml('Health', '健康度')} <strong>${esc(emptyHealth.displayText)}</strong></span>
            </header>
            <div class="card empty">
                <p>${tBiHtml(
                    'Open an active Antigravity conversation to inspect its 7-category space anatomy and item explorer.',
                    '打开任意 Antigravity 对话后即可查看 7 类空间构成、方格图与本地条目明细。',
                )}</p>
            </div>
        </section>`;
    }

    const explorerItems: ContextExplorerItem[] =
        input.items && input.items.length > 0
            ? input.items.map((it, idx) => ({
                  ...it,
                  title: masked ? `${tReg('privacy.maskedToken', undefined, reg)} #${idx + 1}` : it.title,
              }))
            : adapted.items.length > 0
              ? adapted.items
              : CONTENT_PARTITION_ORDER.filter((k) => waffle.reconciledTokens[k] > 0).map((k) => ({
                    id: `partition-root-${k}`,
                    title:
                        reg === 'technical'
                            ? tBi(PARTITION_VISUAL_META[k].techEn, PARTITION_VISUAL_META[k].techZh)
                            : tBi(PARTITION_VISUAL_META[k].plainEn, PARTITION_VISUAL_META[k].plainZh),
                    partitionKey: k,
                    tokens: waffle.reconciledTokens[k],
                    provenance: 'reconciled_estimate' as const,
                }));

    const sortedByTokens = [...explorerItems].sort((a, b) => b.tokens - a.tokens);
    const largestItem = sortedByTokens[0] ?? null;

    const pctOfLimit = (waffle.usedTokens / activeLimit) * 100;
    const rulesPct = (waffle.reconciledTokens.rules / activeLimit) * 100;

    // 1. Data-Bound Takeaway CTA Banner
    const takeawayTone: 'normal' | 'warn' | 'danger' =
        pctOfLimit >= 85 ? 'danger' : pctOfLimit >= 65 ? 'warn' : 'normal';
    const rulesOverweight = rulesPct >= 25 && (!largestItem || largestItem.partitionKey === 'rules');
    const takeawaySummaryHtml = largestItem
        ? tBiHtml(
              `Used ${fmtCompactTok(waffle.usedTokens)} / ${fmtCompactTok(activeLimit)} (${pctOfLimit.toFixed(1)}%) · Largest item: ${largestItem.title} (${fmtCompactTok(largestItem.tokens)})`,
              `当前占用 ${fmtCompactTok(waffle.usedTokens)} / ${fmtCompactTok(activeLimit)}（${pctOfLimit.toFixed(1)}%）· 最大占用项：${largestItem.title}（${fmtCompactTok(largestItem.tokens)}）`,
          )
        : tBiHtml(
              `Used ${fmtCompactTok(waffle.usedTokens)} / ${fmtCompactTok(activeLimit)} (${pctOfLimit.toFixed(1)}%)`,
              `当前占用 ${fmtCompactTok(waffle.usedTokens)} / ${fmtCompactTok(activeLimit)}（${pctOfLimit.toFixed(1)}%）`,
          );
    const takeawayHtml = renderTakeawayBannerHtml({
        tone: takeawayTone,
        summaryHtml: takeawaySummaryHtml,
        ctaLabel: rulesOverweight
            ? tBi('Edit Global Rules →', '编辑全局规则 →')
            : tReg('ctx.cta.largest', undefined, reg),
        ctaTargetId: 'ctxLocateLargestBtn',
        ctaActionAttr: rulesOverweight
            ? 'data-navigate-tab="global-rules"'
            : `data-action="inspectContextItem" data-ctx-item-id="${esc(largestItem?.id ?? '')}"`,
        disabled: !rulesOverweight && !largestItem,
    });

    // Historical turn-k banner when inspecting a historical turn
    const turnBannerHtml =
        typeof input.inspectedTurnIndex === 'number'
            ? `<div class="overview-d9-banner" data-ctx-historical-turn="${input.inspectedTurnIndex}">
                <span>${tBiHtml(`Inspecting historical Turn #${input.inspectedTurnIndex}`, `正在查看第 #${input.inspectedTurnIndex} 轮历史快照`)}</span>
                <button type="button" class="action-btn" data-action="returnToLiveContextTurn">${tBiHtml('← Return to Latest Turn', '← 返回最新轮次')}</button>
            </div>`
            : '';

    // 2. Controls Row: Basis (512K <-> 1M) & Viz Mode (Area Map <-> Block Grid) + Overflow Hanko Badge
    const overflowBadgeHtml = waffle.isOverflow
        ? `<span class="hanko-alert" data-ctx-overflow="true">${tBiHtml(
              `Overflow ${pctOfLimit.toFixed(1)}%`,
              `超出上限 ${pctOfLimit.toFixed(1)}%`,
          )}</span>`
        : '';

    const controlsBarHtml = `<div class="ctx-v2-toolbar">
        <div class="ctx-v2-toolbar-left">
            <h2 id="tab-context-heading" class="ed-pane-title" tabindex="-1">${tRegHtml('nav.context', undefined, reg)}</h2>
            ${renderDualLayerHelpButtonHtml('treemap', { instanceKey: 'ctx-head' })}
            ${overflowBadgeHtml}
        </div>
        <div class="ctx-v2-toolbar-right">
            <span class="ov-seg-switch" role="group" aria-label="${esc(tBi('Capacity basis', '容量基准'))}">
                <button type="button" class="ov-seg-btn${basis === 'compaction' ? ' is-active' : ''}" data-action="setOverviewSetting" data-setting-key="contextPctBasis" data-setting-value="compaction" aria-pressed="${basis === 'compaction'}">${tRegHtml('ctx.basis.compaction', { cap: fmtCompactTok(compactionCap) }, reg)}</button>
                <button type="button" class="ov-seg-btn${basis === 'native' ? ' is-active' : ''}" data-action="setOverviewSetting" data-setting-key="contextPctBasis" data-setting-value="native" aria-pressed="${basis === 'native'}">${tRegHtml('ctx.basis.native', { cap: fmtCompactTok(nativeCap) }, reg)}</button>
            </span>
            <span class="ov-seg-switch" role="group" aria-label="${esc(tBi('Space chart mode', '空间图表模式'))}">
                <button type="button" class="ov-seg-btn${vizMode === 'map' ? ' is-active' : ''}" data-action="setContextVizMode" data-ctx-viz-mode="map" aria-pressed="${vizMode === 'map'}">${tRegHtml('ctx.view.map', undefined, reg)}</button>
                <button type="button" class="ov-seg-btn${vizMode === 'grid' ? ' is-active' : ''}" data-action="setContextVizMode" data-ctx-viz-mode="grid" aria-pressed="${vizMode === 'grid'}">${tRegHtml('ctx.view.grid', undefined, reg)}</button>
            </span>
        </div>
    </div>`;

    // 3. 2-Level Squarified Treemap (non-nested sibling <button>s!) + 360px 2-col [data-compact-tile="1"] cards + 400-cell Hamilton Waffle
    const treemapNodes: TreemapInputNode[] = PARTITION_VISUAL_ORDER.map((pk) => {
        const meta = PARTITION_VISUAL_META[pk];
        const children =
            pk === 'free'
                ? []
                : sortedByTokens
                      .filter((it) => it.partitionKey === pk)
                      .slice(0, 4)
                      .map((it) => ({
                          id: it.id,
                          label: it.title,
                          tokens: it.tokens,
                          diskBytes: it.diskBytes,
                      }));
        return {
            id: `tm-part-${pk}`,
            partitionKey: pk,
            label: reg === 'technical' ? tBi(meta.techEn, meta.techZh) : tBi(meta.plainEn, meta.plainZh),
            tokens: waffle.reconciledTokens[pk],
            provenance: meta.defaultProvenance,
            children,
        };
    });

    const tiles = squarifyLayout(treemapNodes, waffle.usedTokens, activeLimit);
    const siblingTileButtons: string[] = [];
    for (const tile of tiles) {
        const isFree = tile.partitionKey === 'free';
        const patOverlay = renderPatternOverlaySvgHtml(
            tile.patternId,
            tile.colorVar,
            usePatterns || isFree,
            'tm-tile-pat-svg',
        );
        siblingTileButtons.push(
            `<button type="button" class="tm-tile${isFree ? ' is-free' : ''}" data-partition-key="${tile.partitionKey}" data-drawer-trigger-key="tm:${tile.partitionKey}" style="left:${tile.x.toFixed(2)}%;top:${tile.y.toFixed(2)}%;width:${tile.w.toFixed(2)}%;height:${tile.h.toFixed(2)}%" aria-label="${esc(`${tile.label}: ${fmtCompactTok(tile.tokens)} (${tile.shareOfLimitPct.toFixed(1)}%)`)}">${patOverlay}<span class="tm-tile-caption"><span class="tm-tile-name">${esc(tile.label)}</span><span class="tm-tile-val">${esc(fmtCompactTok(tile.tokens))} · ${esc(tile.shareOfLimitPct.toFixed(1))}%</span></span></button>`,
        );
        for (const ch of tile.children) {
            siblingTileButtons.push(
                `<button type="button" class="tm-tile tm-child-tile" data-action="inspectContextItem" data-ctx-item-id="${esc(ch.id)}" data-partition-key="${ch.parentPartition}" style="left:${ch.x.toFixed(2)}%;top:${ch.y.toFixed(2)}%;width:${ch.w.toFixed(2)}%;height:${ch.h.toFixed(2)}%" aria-label="${esc(`${ch.label}: ${fmtCompactTok(ch.tokens)}`)}"><span class="tm-child-label">${esc(ch.label)}</span></button>`,
            );
        }
    }

    // Responsive 360px 2-column compact tile grid (`[data-compact-tile="1"]`) with real SVG <pattern> fills (`CC-49`)
    const compactTilesHtml = PARTITION_VISUAL_ORDER.filter((pk) => waffle.reconciledTokens[pk] > 0)
        .map((pk) => {
            const meta = PARTITION_VISUAL_META[pk];
            const tok = waffle.reconciledTokens[pk];
            const pct = (tok / activeLimit) * 100;
            const labelHtml =
                reg === 'technical'
                    ? tBiHtml(meta.techEn, meta.techZh)
                    : tBiHtml(meta.plainEn, meta.plainZh);
            return `<button type="button" class="ctx-compact-tile" data-compact-tile="1" data-partition-key="${pk}" data-drawer-trigger-key="compact:${pk}">
                ${renderPatternSwatchSvgHtml({ patternId: meta.patternId, fallbackFill: meta.colorVar, usePattern: usePatterns || pk === 'free', widthPx: 14, heightPx: 14, className: 'ctx-compact-swatch' })}
                <span class="ctx-compact-body">
                    <span class="ctx-compact-name">${labelHtml}</span>
                    <span class="ctx-compact-num">${esc(fmtCompactTok(tok))} · ${esc(pct.toFixed(1))}%</span>
                </span>
            </button>`;
        })
        .join('');

    // Exact 400-cell Hamilton Waffle (`50×8` wide / `25×16` narrow)
    const waffleCellsHtml = waffle.cells
        .map((pk, idx) => {
            const meta = PARTITION_VISUAL_META[pk];
            const fillSvg = renderPatternOverlaySvgHtml(
                meta.patternId,
                meta.colorVar,
                usePatterns || pk === 'free',
                'wf-cell-svg',
            );
            return `<span class="wf-cell${pk === 'free' ? ' is-free' : ''}" data-wf-idx="${idx}" data-partition-key="${pk}">${fillSvg}</span>`;
        })
        .join('');

    // 7+1 Accessible >= 24x24px Interactive Legend Buttons
    const legendButtonsHtml = PARTITION_VISUAL_ORDER.map((pk) => {
        const meta = PARTITION_VISUAL_META[pk];
        const tok = waffle.reconciledTokens[pk];
        const cellsCount = waffle.counts[pk];
        const labelHtml =
            reg === 'technical'
                ? tBiHtml(meta.techEn, meta.techZh)
                : tBiHtml(meta.plainEn, meta.plainZh);
        return `<button type="button" class="ctx-v2-legend-btn" data-action="filterContextPartition" data-partition-key="${pk}" aria-pressed="false">
            ${renderPatternSwatchSvgHtml({ patternId: meta.patternId, fallbackFill: meta.colorVar, usePattern: usePatterns || pk === 'free', widthPx: 12, heightPx: 12 })}
            <span class="ctx-v2-legend-label">${labelHtml}</span>
            <strong class="ctx-v2-legend-val">${esc(fmtCompactTok(tok))}</strong>
            <span class="ctx-v2-legend-cells">(${cellsCount}/400)</span>
        </button>`;
    }).join('');

    const vizCardHtml = `<section class="card ctx-v2-viz-card" data-ctx-viz-active="${vizMode}">
        <div class="ctx-treemap-stage"${vizMode === 'grid' ? ' hidden' : ''} id="ctxTreemapStage">
            <div class="ctx-treemap-canvas" role="group" aria-label="${esc(tReg('ctx.view.map', undefined, reg))}">${siblingTileButtons.join('')}</div>
            <div class="ctx-compact-grid">${compactTilesHtml}</div>
        </div>
        <div class="ctx-waffle-stage"${vizMode === 'map' ? ' hidden' : ''} id="ctxWaffleStage">
            <div class="ctx-waffle-400" role="img" aria-label="${esc(tReg('ctx.view.grid', undefined, reg))}" data-cell-count="${waffle.cells.length}">${waffleCellsHtml}</div>
        </div>
        <div class="ctx-v2-legend" role="group" aria-label="${esc(tBi('7+1 partition filter legend', '7+1 分类筛选图例'))}">${legendButtonsHtml}</div>
    </section>`;

    // 4. 4-Facet Session Health Check + Space-Saving Simulator Row
    const baselineOverheadPct =
        ((waffle.reconciledTokens.system +
            waffle.reconciledTokens.rules +
            waffle.reconciledTokens.skills) /
            activeLimit) *
        100;
    const health = computeContextHealthScore({
        hasActiveSession: true,
        callCount: input.sessionCallCount ?? 1,
        cacheHitPct: input.cacheHitPct,
        baselineOverheadPct,
        avgDeltaTokensPerTurn: input.avgDeltaTokensPerTurn,
        errorOrRetryCount: input.errorOrRetryCount,
    });
    const ringCircumference = 2 * Math.PI * 26;
    const ringOffset =
        health.score !== null
            ? ringCircumference * (1 - health.score / 100)
            : ringCircumference;
    const ringStroke =
        health.score !== null && health.score < 65
            ? 'var(--ed-danger)'
            : health.score !== null && health.score < 80
              ? 'var(--ed-warn)'
              : 'var(--ed-chrome-fill)';

    const healthCardHtml = `<section class="card ctx-v2-health-card" aria-labelledby="ctx-health-heading">
        <div class="ctx-card-title-row">
            <h3 id="ctx-health-heading">${tBiHtml('Session Space Health', '对话空间健康度')}</h3>
            ${renderDualLayerHelpButtonHtml('health', { instanceKey: 'ctx-health' })}
        </div>
        <div class="ctx-health-body">
            <svg class="ctx-health-ring-svg" width="68" height="68" viewBox="0 0 68 68" aria-hidden="true">
                <circle cx="34" cy="34" r="26" fill="none" stroke="var(--ed-border)" stroke-width="5"/>
                <circle cx="34" cy="34" r="26" fill="none" stroke="${ringStroke}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${ringCircumference.toFixed(2)}" stroke-dashoffset="${ringOffset.toFixed(2)}" transform="rotate(-90 34 34)"/>
                <text x="34" y="38" text-anchor="middle" fill="var(--ed-ink)" font-size="14" font-weight="650">${esc(health.score !== null ? String(health.score) : '—')}</text>
            </svg>
            <div class="ctx-health-facets">
                <p class="ctx-health-facets-caption">${tRegHtml('ctx.health.facets', undefined, reg)}</p>
                <div class="ctx-health-facet-bars">
                    <span>${tBiHtml('Cache', '缓存')} <strong>${health.cacheScore}</strong></span>
                    <span>${tBiHtml('Start', '起步')} <strong>${health.leanStartScore}</strong></span>
                    <span>${tBiHtml('Pace', '增长')} <strong>${health.paceScore}</strong></span>
                    <span>${tBiHtml('Stability', '稳定')} <strong>${health.reliabilityScore}</strong></span>
                </div>
            </div>
        </div>
    </section>`;

    const sim = computeSpaceSavingSimulation({
        compactionLimitTokens: compactionCap,
        usedTokens: waffle.usedTokens,
        toolResultsTokens: waffle.reconciledTokens.tool_results,
        sessionCallCount: input.sessionCallCount ?? 12,
        modelId: input.modelId,
        selectedTrimLevel: input.selectedTrimLevel,
    });
    const svgW = 320;
    const svgH = 96;
    const padX = 24;
    const padY = 14;
    const minCost = Math.min(...sim.points.map((p) => p.projectedCostUsd));
    const maxCost = Math.max(minCost + 0.0001, ...sim.points.map((p) => p.projectedCostUsd));
    const chartPts = sim.points.map((pt, i) => {
        const x = padX + (i / Math.max(1, sim.points.length - 1)) * (svgW - padX * 2);
        const y =
            padY +
            (1 - (pt.projectedCostUsd - minCost) / (maxCost - minCost)) * (svgH - padY * 2 - 12);
        return { x, y, pt };
    });
    const linePath = buildFritschCarlsonSvgPath(chartPts);
    const baselineY = svgH - padY - 10;
    const areaPath = linePath
        ? `${linePath} L${chartPts[chartPts.length - 1].x.toFixed(1)},${baselineY.toFixed(1)} L${chartPts[0].x.toFixed(1)},${baselineY.toFixed(1)} Z`
        : '';

    const trimButtonsHtml = TOOL_OUTPUT_TRIM_LEVELS.map((lvl) => {
        const active = sim.selectedTrimLevel === lvl;
        const lbl = lvl === 'off' ? tBiHtml('Off', '不裁剪') : esc(fmtCompactTok(lvl));
        return `<button type="button" class="ov-seg-btn${active ? ' is-active' : ''}" data-action="setSimulatorTrimLevel" data-trim-level="${lvl}" aria-pressed="${active}">${lbl}</button>`;
    }).join('');

    const claudeCompareHtml = sim.claudeTtlComparison
        ? `<div class="ctx-claude-ttl-compare" data-claude-ttl-compare="true">
            <span>${tBiHtml('50+ Call Long-Session Cache Window Comparison:', '50+ 次调用长会话缓存窗口对比：')}</span>
            <strong>5m ${esc(formatCurrencyAmount(sim.claudeTtlComparison.fiveMinCostUsd, input.displayCurrency))} vs 1h ${esc(formatCurrencyAmount(sim.claudeTtlComparison.oneHourCostUsd, input.displayCurrency))}</strong>
        </div>`
        : '';

    const simulatorCardHtml = `<section class="card ctx-v2-sim-card" data-sim-compaction-cap="${sim.activeCompactionLimit}" aria-labelledby="ctx-sim-heading">
        <div class="ctx-card-title-row">
            <h3 id="ctx-sim-heading">${tRegHtml('ctx.tuning.title', undefined, reg)}</h3>
            ${renderDualLayerHelpButtonHtml('simulator', { instanceKey: 'ctx-sim' })}
        </div>
        <p class="ctx-sim-rec">${tBiHtml(
            `Recommended auto-compact line: ${sim.recommendedPoint.thresholdLabel} (range ${fmtCompactTok(sim.minThresholdTokens)}–${fmtCompactTok(sim.maxThresholdTokens)}) · Est. ${formatCurrencyAmount(sim.recommendedPoint.projectedCostUsd, input.displayCurrency)}`,
            `推荐精简位置：${sim.recommendedPoint.thresholdLabel}（当前模型区间 ${fmtCompactTok(sim.minThresholdTokens)}–${fmtCompactTok(sim.maxThresholdTokens)}）· 预计参考花费 ${formatCurrencyAmount(sim.recommendedPoint.projectedCostUsd, input.displayCurrency)}`,
        )}</p>
        <div class="ctx-sim-trim-row">
            <span>${tBiHtml('Tool output trim:', '超长工具输出裁剪：')}</span>
            <span class="ov-seg-switch" role="group" aria-label="${esc(tBi('Tool output trim level', '工具输出裁剪档位'))}">${trimButtonsHtml}</span>
        </div>
        <svg class="ctx-sim-svg" viewBox="0 0 ${svgW} ${svgH}" width="100%" height="${svgH}" role="img" aria-label="${esc(tReg('ctx.tuning.title', undefined, reg))}">
            ${areaPath ? `<path class="acm-svg-area-wash" d="${areaPath}" fill="var(--c1)" fill-opacity="0.15"/>` : ''}
            ${linePath ? `<path d="${linePath}" fill="none" stroke="var(--c1)" stroke-width="1.6"/>` : ''}
            ${chartPts
                .map(
                    ({ x, y, pt }) =>
                        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${pt.isRecommended ? '3.6' : '2.2'}" fill="${pt.isRecommended ? 'var(--ed-chrome-fill)' : 'var(--c1)'}" stroke="var(--ed-surface)" stroke-width="1"/><text class="acm-svg-axis-label" x="${x.toFixed(1)}" y="${svgH - 4}" text-anchor="middle">${esc(pt.thresholdLabel)}</text>`,
                )
                .join('')}
        </svg>
        ${claudeCompareHtml}
    </section>`;

    // 5. 7+1 Honest Attribution Summary Table (`Exact` vs `Estimated (Reconciled to Exact Total)`)
    const partitionRowsHtml = PARTITION_VISUAL_ORDER.map((pk) => {
        const meta = PARTITION_VISUAL_META[pk];
        const tok = waffle.reconciledTokens[pk];
        const sharePct = (tok / activeLimit) * 100;
        const provHtml =
            meta.defaultProvenance === 'exact'
                ? tRegHtml('ctx.prov.exact', undefined, reg)
                : tRegHtml('ctx.prov.reconciled', undefined, reg);
        const labelHtml =
            reg === 'technical'
                ? tBiHtml(meta.techEn, meta.techZh)
                : tBiHtml(meta.plainEn, meta.plainZh);
        const partBytes = explorerItems
            .filter((it) => it.partitionKey === (pk as ContentPartitionKey))
            .reduce((acc, it) => acc + (typeof it.diskBytes === 'number' ? it.diskBytes : 0), 0);
        return `<tr data-partition-summary-row="${pk}">
            <td>${renderPatternSwatchSvgHtml({ patternId: meta.patternId, fallbackFill: meta.colorVar, usePattern: usePatterns || pk === 'free', widthPx: 11, heightPx: 11 })} <span>${labelHtml}</span></td>
            <td class="ctx-num">${esc(formatNumber(tok))}</td>
            <td class="ctx-num">${esc(sharePct.toFixed(1))}%</td>
            <td class="ctx-num">${pk === 'free' ? '—' : esc(fmtDiskKb(partBytes || null))}</td>
            <td><span class="ctx-prov-pill is-${meta.defaultProvenance}">${provHtml}</span></td>
        </tr>`;
    }).join('');

    // 6. Searchable / Sortable Per-Item Explorer Table (no top-5 hard cap!)
    const itemRowsHtml = sortedByTokens
        .map((it) => {
            const meta = PARTITION_VISUAL_META[it.partitionKey];
            const sharePct = (it.tokens / activeLimit) * 100;
            const partLabel =
                reg === 'technical'
                    ? tBiHtml(meta.techEn, meta.techZh)
                    : tBiHtml(meta.plainEn, meta.plainZh);
            return `<tr class="ctx-explorer-row" data-ctx-explorer-row="true" data-ctx-item-id="${esc(it.id)}" data-partition-key="${it.partitionKey}" data-tokens="${it.tokens}" data-bytes="${it.diskBytes ?? 0}" data-title="${esc(it.title.toLowerCase())}">
                <td>
                    <button type="button" class="ctx-item-open-btn" data-action="inspectContextItem" data-ctx-item-id="${esc(it.id)}">${esc(it.title)}</button>
                </td>
                <td>${partLabel}</td>
                <td class="ctx-num">${esc(formatNumber(it.tokens))} (${esc(sharePct.toFixed(1))}%)</td>
                <td class="ctx-num">${esc(fmtDiskKb(it.diskBytes))}</td>
            </tr>`;
        })
        .join('');

    const explorerTableHtml = `<section class="card ctx-v2-table-card" aria-labelledby="ctx-explorer-heading">
        <div class="ctx-explorer-head">
            <h3 id="ctx-explorer-heading">${tBiHtml('7+1 Partition Attribution & Item Explorer', '7+1 空间归因汇总与全量条目检索')}</h3>
            <input type="search" id="ctxItemSearchInput" class="ctx-search-input" data-draft-key="ctxItemSearchInput" placeholder="${esc(tBi('Search file, rule, skill, or tool item...', '搜索文件、规则、技能或工具输出条目...'))}" aria-label="${esc(tBi('Search context items', '搜索上下文条目'))}" />
        </div>
        <div class="quota-cycle-table-wrap">
            <table class="quota-cycle-table ctx-summary-table">
                <thead>
                    <tr>
                        <th>${tBiHtml('Category', '空间分类')}</th>
                        <th class="ctx-num">${tBiHtml('Token Volume', '词元占用')}</th>
                        <th class="ctx-num">${tBiHtml('Window %', '窗口占比')}</th>
                        <th class="ctx-num">${tBiHtml('Disk Size', '本地大小')}</th>
                        <th>${tBiHtml('Precision', '计量来源')}</th>
                    </tr>
                </thead>
                <tbody>${partitionRowsHtml}</tbody>
            </table>
        </div>
        <div class="quota-cycle-table-wrap ctx-items-table-wrap" data-scroll-key="ctx-items-table">
            <table class="quota-cycle-table ctx-items-table">
                <thead>
                    <tr>
                        <th>${tBiHtml('Item Name', '条目名称')}</th>
                        <th>${tBiHtml('Category', '所属分类')}</th>
                        <th class="ctx-num">${tBiHtml('Est. Volume', '估算占用')}</th>
                        <th class="ctx-num">${tBiHtml('Disk Size', '本地字节')}</th>
                    </tr>
                </thead>
                <tbody id="ctxExplorerTableBody">${itemRowsHtml}</tbody>
            </table>
        </div>
    </section>`;

    return `<section class="ctx-v2-tab" data-ctx-tab="true" data-ctx-basis="${basis}" data-ctx-viz="${vizMode}" aria-labelledby="tab-context-heading">
        ${takeawayHtml}
        ${turnBannerHtml}
        ${controlsBarHtml}
        ${vizCardHtml}
        <div class="ctx-v2-bento-row">
            ${healthCardHtml}
            ${simulatorCardHtml}
        </div>
        ${explorerTableHtml}
    </section>`;
}

export function getContextTabStyles(): string {
    return `
        .ctx-v2-tab {
            max-width: var(--ed-column, 1120px);
            margin-inline: auto;
            padding: 4px 0 28px;
            display: flex;
            flex-direction: column;
            gap: 12px;
            min-width: 0;
        }
        .ctx-v2-toolbar,
        .ctx-v2-header,
        .ctx-explorer-head,
        .ctx-card-title-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px 12px;
        }
        .ctx-v2-toolbar-left,
        .ctx-v2-toolbar-right {
            display: inline-flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
            min-width: 0;
        }
        .ctx-treemap-canvas {
            position: relative;
            width: 100%;
            height: 256px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            overflow: hidden;
        }
        .tm-tile {
            position: absolute;
            display: flex;
            flex-direction: column;
            justify-content: flex-start;
            align-items: flex-start;
            padding: 6px 8px;
            border: 1px solid var(--ed-surface);
            background: var(--ed-surface);
            color: var(--ed-ink);
            cursor: pointer;
            overflow: hidden;
            text-align: start;
        }
        .tm-tile-pat-svg,
        .wf-cell-svg {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
        }
        .tm-tile-caption {
            position: relative;
            z-index: 2;
            display: inline-flex;
            flex-direction: column;
            gap: 1px;
            max-width: 100%;
            padding: 2px 5px;
            border-radius: var(--ed-radius-xs);
            background: color-mix(in srgb, var(--ed-surface) 90%, transparent);
            color: var(--ed-ink);
            font-size: 11px;
            line-height: 1.3;
        }
        .tm-tile-name {
            font-weight: 650;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 100%;
        }
        .tm-tile-val {
            color: var(--ed-ink-secondary);
            font-variant-numeric: tabular-nums;
            font-size: 10.5px;
        }
        .tm-child-tile {
            z-index: 3;
            padding: 2px 4px;
            border: 1px dashed var(--ed-control-border);
            background: color-mix(in srgb, var(--ed-surface) 86%, transparent);
            font-size: 10px;
        }
        .tm-child-label {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            max-width: 100%;
        }
        .ctx-compact-grid {
            display: none;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
        }
        .ctx-compact-tile {
            display: flex;
            align-items: center;
            gap: 8px;
            min-height: 44px;
            padding: 7px 9px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
            color: var(--ed-ink);
            cursor: pointer;
            min-width: 0;
            text-align: start;
        }
        .ctx-compact-body {
            display: flex;
            flex-direction: column;
            min-width: 0;
            font-size: 11px;
        }
        .ctx-compact-name {
            font-weight: 600;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .ctx-compact-num {
            color: var(--ed-ink-muted);
            font-variant-numeric: tabular-nums;
            font-size: 10.5px;
        }
        .ctx-waffle-400 {
            display: grid;
            grid-template-columns: repeat(50, minmax(0, 1fr));
            gap: 2px;
            padding: 8px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
        }
        .wf-cell {
            position: relative;
            aspect-ratio: 1 / 1;
            min-height: 6px;
            border-radius: 1.5px;
            background: var(--ed-surface);
            overflow: hidden;
        }
        .wf-cell.is-free {
            border: 1px solid var(--ed-border);
        }
        .ctx-v2-legend {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 10px;
        }
        .ctx-v2-legend-btn {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            min-width: 24px;
            min-height: 26px;
            padding: 3px 8px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            color: var(--ed-ink);
            font-size: 11.5px;
            cursor: pointer;
        }
        .ctx-v2-legend-btn[aria-pressed="true"] {
            border-color: var(--ed-control-border);
            background: var(--ed-surface-active);
            font-weight: 600;
        }
        .ctx-v2-legend-cells {
            color: var(--ed-ink-muted);
            font-size: 10.5px;
            font-variant-numeric: tabular-nums;
        }
        .ctx-v2-bento-row {
            display: grid;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
            gap: 12px;
        }
        .ctx-health-body {
            display: flex;
            align-items: center;
            gap: 14px;
            margin-top: 8px;
        }
        .ctx-health-facets-caption {
            font-size: 11.5px;
            color: var(--ed-ink-secondary);
            margin-bottom: 6px;
        }
        .ctx-health-facet-bars {
            display: flex;
            flex-wrap: wrap;
            gap: 6px 10px;
            font-size: 11.5px;
            color: var(--ed-ink-muted);
        }
        .ctx-sim-rec {
            font-size: 12px;
            color: var(--ed-ink-secondary);
            margin: 6px 0 8px;
        }
        .ctx-sim-trim-row {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 8px;
            font-size: 11.5px;
            margin-bottom: 8px;
        }
        .ctx-search-input {
            min-width: min(240px, 100%);
            height: 30px;
            padding: 0 10px;
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            color: var(--ed-ink);
            font-size: 12px;
        }
        .ctx-items-table-wrap {
            margin-top: 10px;
            max-height: 320px;
            overflow-y: auto;
        }
        .ctx-item-open-btn {
            color: var(--ed-ink);
            font-weight: 550;
            text-decoration: underline;
            text-underline-offset: 2px;
            cursor: pointer;
        }
        .ctx-num {
            text-align: end !important;
            font-variant-numeric: tabular-nums;
        }
        .ctx-inspector-live-badge {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 4px 9px;
            margin-bottom: 10px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface-well);
            font-size: 11.5px;
            color: var(--ed-ink-secondary);
        }
        .ctx-inspector-stats,
        .ctx-inspector-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 6px 8px;
            margin-bottom: 10px;
        }
        .ctx-inspector-chip {
            padding: 2px 8px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-xs);
            background: var(--ed-surface-well);
            font-size: 11.5px;
        }
        .ctx-mcp-meta-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
            padding: 10px;
            margin-bottom: 10px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            font-size: 11.5px;
        }
        .ctx-mcp-meta-grid > div {
            display: flex;
            justify-content: space-between;
            gap: 8px;
        }
        .ctx-inspector-pre {
            padding: 10px;
            margin: 0 0 12px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-cli-bg, var(--ed-surface-well));
            color: var(--ed-ink);
            font-family: var(--ed-mono);
            font-size: 11.5px;
            line-height: 1.5;
            max-height: 360px;
            overflow: auto;
            white-space: pre-wrap;
            overflow-wrap: anywhere;
        }
        @media (max-width: 680px) {
            .ctx-v2-bento-row {
                grid-template-columns: minmax(0, 1fr);
            }
        }
        @media (max-width: 480px) {
            .ctx-treemap-canvas {
                display: none;
            }
            .ctx-compact-grid {
                display: grid;
            }
            .ctx-waffle-400 {
                grid-template-columns: repeat(25, minmax(0, 1fr));
            }
        }
    `;
}

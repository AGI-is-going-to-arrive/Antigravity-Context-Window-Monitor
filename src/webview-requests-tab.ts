// ─── Tab 2: Requests (Virtualized Ledger, 7-Metric Chart & 5-Stage Waterfall) ──
// Pure TypeScript module (zero Node-only fs/os/path or DOM-only globals) so it compiles
// cleanly under BOTH `tsconfig.json` (SSR / Extension Host / Sidecar) and
// `tsconfig.client.json` (`src/client/browser/requests-virtualizer.ts`).

import {
    formatCurrencyAmount,
    type CurrencyInput,
} from './core/currency';
import { getLanguage, tBi } from './i18n-core';
import {
    computeMedianNumber,
    esc,
    escapeCsvCell,
    formatFullDateTime,
    fritschCarlsonPath,
    layoutGappedSvgSegments,
    redactPrivacyString,
    redactWorkspacePathString,
    richTipAttrs,
    sanitizeDurationMs,
    tBiHtml,
} from './webview-helpers';

export const REQUESTS_SAFE_TOK_CAP = 1_000_000_000_000; // 1e12 overflow guard
export const REQUESTS_VIRTUAL_ROW_HEIGHT_PX = 35;
export const REQUESTS_VIRTUAL_WINDOW_ROWS = 36; // + <= 2 spacer rows = <= 38 DOM rows (strictly <= 60)

export type RequestMetricMode = 'tokens' | 'cost' | 'requests' | 'speed' | 'ttft' | 'ctxDelta' | 'cache';
export type RequestChartStyle = 'bar' | 'line';
export type RequestTimeRange = '1h' | 'today' | '24h' | '7d' | '30d' | '90d' | 'all' | 'custom';
export type RequestStatusFilter = 'all' | 'anomaly' | 'miss' | 'slow' | 'retry' | 'compact';
export type RequestSourceSurface = 'app' | 'ide' | 'cli';
export type RequestLeaderboardDimension = 'model' | 'agent' | 'tool';
export type RequestSortColumn = 'time' | 'tokens' | 'ttft' | 'speed' | 'delta' | 'cost';
export type RequestSortDirection = 'asc' | 'desc';
export type CopyRegisterMode = 'plain' | 'technical';

export type RequestToolCategoryId =
    | 'read'
    | 'exec'
    | 'edit'
    | 'grep'
    | 'write'
    | 'glob'
    | 'subagent'
    | 'mcp'
    | 'other';

export interface RequestModelTariff {
    readonly inUsd: number;
    readonly outUsd: number;
    readonly cacheReadUsd?: number;
    readonly cacheWrite5mUsd?: number;
    readonly cacheWrite1hUsd?: number;
    readonly thinkingUsd?: number;
}

export interface RequestLentFilter {
    readonly dim: RequestLeaderboardDimension;
    /** Strictly opaque handle (e.g. `'s:1'`, `'read'`, model slug) — NEVER caches raw unmasked session titles. */
    readonly value: string;
}

export interface RequestLedgerRow {
    readonly id: string;
    readonly callKey?: string;
    readonly timestampIso?: string;
    readonly timestampLabel?: string;
    readonly timestampMs?: number | null;
    /** Age in minutes relative to `nowMs` (optional fallback for relative time-range filtering). */
    readonly ageMin?: number;
    readonly source?: RequestSourceSurface;
    readonly workspace?: string;
    /** Opaque workspace option handle (`'w:1'`, `'w:2'`). */
    readonly workspaceHandle?: string;
    readonly sessionId?: string;
    /** Opaque session option handle (`'s:1'`, `'s:2'`). */
    readonly sessionHandle?: string;
    readonly sessionTitle?: string;
    readonly sessionAlias?: string;
    readonly workerState?: 'working' | 'waiting' | 'killed' | 'root';
    readonly isOrchestrator?: boolean;
    readonly model: string;
    readonly responseModel?: string;
    readonly uncachedInput?: number | null;
    readonly cacheReadTokens?: number | null;
    readonly cacheCreationTokens?: number | null;
    readonly cacheCreation5mTokens?: number | null;
    readonly cacheCreation1hTokens?: number | null;
    readonly inferredWriteTtl?: '5m' | '1h';
    readonly cacheTelemetryAvailable?: boolean | null;
    readonly outputTokens?: number | null;
    readonly thinkingTokens?: number | null;
    /** Seconds until first token (`null` when missing/invalid — prior to any `0` coercion). */
    readonly ttftSeconds?: number | null;
    /** Streaming duration in seconds (`null` when missing/invalid — prior to any `0` coercion). */
    readonly streamingSeconds?: number | null;
    /** Idle gap before this call in seconds (`< 0` denotes concurrent overlap). */
    readonly idleSeconds?: number | null;
    /** Post-call local tool execution gap in seconds. */
    readonly toolGapSeconds?: number | null;
    readonly contextDeltaTokens?: number | null;
    readonly rewound?: boolean;
    readonly compacted?: boolean;
    readonly status?: 'ok' | 'retried' | 'failed';
    readonly retries?: number;
    readonly errorCode?: string;
    readonly toolNames?: readonly string[];
    readonly toolCategory?: RequestToolCategoryId;
    readonly toolDurationMs?: number | null;
    readonly turnIndex?: number;
    readonly branchId?: string;
    /** Pre-resolved tariff (`null` = unpriced model / strict route; `undefined` = lookup via tariff map). */
    readonly tariff?: RequestModelTariff | null;
    /** Explicit pre-computed 1x API USD cost (`null` = unpriced or zero-evidence). */
    readonly costUsdWithCache?: number | null;
    readonly costUsdWithoutCache?: number | null;
    readonly isPriceableUnpriced?: boolean;
}

export interface RequestFilterState {
    readonly timeRange?: RequestTimeRange;
    readonly customFrom?: string;
    readonly customTo?: string;
    readonly sourceFilter?: 'all' | RequestSourceSurface;
    readonly workspaceFilter?: string;
    readonly sessionFilter?: string;
    readonly modelFilter?: string;
    readonly statusFilter?: RequestStatusFilter;
    readonly lentFilter?: RequestLentFilter | null;
    readonly searchQuery?: string;
    readonly sortCol?: RequestSortColumn;
    readonly sortDir?: RequestSortDirection;
    readonly nowMs?: number;
}

export interface NormalizedRequestTokens {
    readonly inNew: number;
    readonly cacheRead: number;
    readonly w5m: number;
    readonly w1h: number;
    readonly totalWrite: number;
    readonly outTotal: number;
    readonly thinking: number;
    readonly responseOut: number;
    readonly effectiveOut: number;
    readonly totalPrompt: number;
    readonly wholeTokens: number;
    readonly hasAnyEvidence: boolean;
}

export interface ResolvedRequestCost {
    readonly costWithCacheUsd: number | null;
    readonly costWithoutCacheUsd: number | null;
    readonly reason: 'priced' | 'unpriced' | 'no_evidence';
}

export interface FilteredRequestsSummary {
    readonly count: number;
    readonly totalAvailableCount: number;
    readonly totalTok: number;
    readonly inNewTok: number;
    readonly outTok: number;
    readonly cacheReadTok: number;
    readonly cacheWriteTok: number;
    readonly failCount: number;
    readonly retryCount: number;
    readonly missCount: number;
    readonly anomalyCount: number;
    readonly orchCount: number;
    readonly orchTok: number;
    readonly orchGroups: ReadonlyArray<{ readonly model: string; readonly count: number; readonly tok: number }>;
    readonly pricedSpendUsd: number | null;
    readonly uncachedListSpendUsd: number | null;
    readonly pricedCount: number;
    readonly unpricedCount: number;
    readonly priceableUnpricedModels: readonly string[];
    readonly noEvidenceCount: number;
    readonly noEvidenceOnly: boolean;
    readonly netSavePct: number | null;
    readonly reusePct: number | null;
    readonly reuseDisplay: string;
    readonly medSpeed: number | null;
    readonly medTtftSec: number | null;
}

export type WaterfallTimingProvenance = 'measured' | 'lower_bound' | 'unavailable';
export type WaterfallGapUnavailableReason = 'concurrent_overlap' | 'invalid_timing' | null;

export interface WaterfallStageBreakdown {
    readonly stageIndex: 1 | 2 | 3 | 4 | 5;
    readonly key: 'idle_cache' | 'ttft' | 'thinking_est' | 'decode_est' | 'tool_gap_est';
    readonly label: string;
    readonly durationMs: number | null;
    readonly durationText: string;
    readonly barStartPct: number;
    /** Strictly `0` whenever `durationMs === null || durationMs === 0` (never fake minimum width). */
    readonly barWidthPct: number;
    readonly colorCss: string;
    readonly detailText: string;
    readonly provenanceBadge: string;
    readonly isSolidNode: boolean;
    readonly gapUnavailableReason: WaterfallGapUnavailableReason;
}

export interface RequestWaterfallResult {
    readonly idleMs: number | null;
    readonly ttftMs: number | null;
    readonly totalStreamingMs: number | null;
    /**
     * `0` when `outputTokens === 0 && thinkingTokens === 0`;
     * `null` when `totalStreamingMs === null` with `(outputTokens > 0 || thinkingTokens > 0)`;
     * otherwise conserved integer ms split (`thinkingMsEst + decodeMsEst === totalStreamingMs`).
     */
    readonly thinkingMsEst: number | null;
    readonly decodeMsEst: number | null;
    readonly toolGapMs: number | null;
    readonly activeCallDurationMs: number | null;
    readonly lowerBoundDurationMs: number | null;
    readonly timingProvenance: WaterfallTimingProvenance;
    readonly gapUnavailableReason: WaterfallGapUnavailableReason;
    readonly decodeSpeedTokPerSec: number | null;
    readonly stages: readonly WaterfallStageBreakdown[];
}

export interface RequestsTabRenderOptions {
    readonly filter?: RequestFilterState;
    readonly metric?: RequestMetricMode;
    readonly chartStyle?: RequestChartStyle;
    readonly leaderDim?: RequestLeaderboardDimension;
    readonly payloadOpen?: boolean;
    readonly orchSplitOpen?: boolean;
    readonly scrollTopPx?: number;
    readonly viewportWidthPx?: number | null;
    readonly hostChartWidthPx?: number | null;
    readonly currency?: CurrencyInput;
    readonly privacyMasked?: boolean;
    readonly copyRegister?: CopyRegisterMode;
    readonly usePatterns?: boolean;
    readonly activeWaterfallRowId?: string | null;
    readonly emptySessionState?: boolean;
    readonly tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    readonly payloadShares?: ReadonlyArray<{
        readonly key: 'tool_results' | 'chat' | 'skills' | 'rules' | 'thinking';
        readonly pct: number;
    }>;
}

const MINERAL_SERIES_PALETTE = [
    { stroke: 'var(--c1)', pat: 'acm-pat-solid', dash: 'none', kind: 'circle' as const, mark: '●' },
    { stroke: 'var(--c2)', pat: 'acm-pat-sage', dash: '6 3', kind: 'square' as const, mark: '■' },
    { stroke: 'var(--c3)', pat: 'acm-pat-hatch45', dash: '2 2', kind: 'triangle' as const, mark: '▲' },
    { stroke: 'var(--c4)', pat: 'acm-pat-bayer', dash: '8 3 2 3', kind: 'diamond' as const, mark: '◆' },
    { stroke: 'var(--c5)', pat: 'acm-pat-cross', dash: '12 3', kind: 'triangle' as const, mark: '▼' },
    { stroke: 'var(--c6)', pat: 'acm-pat-wash', dash: '4 4', kind: 'square' as const, mark: '✚' },
    { stroke: 'var(--c7)', pat: 'acm-pat-dots', dash: '1 3', kind: 'circle' as const, mark: '★' },
] as const;

const PAYLOAD_PARTITION_STYLE: Record<'tool_results' | 'chat' | 'skills' | 'rules' | 'thinking', { color: string; pat: string }> = {
    tool_results: { color: 'var(--c4)', pat: 'acm-pat-bayer' },
    chat: { color: 'var(--c1)', pat: 'acm-pat-solid' },
    skills: { color: 'var(--c2)', pat: 'acm-pat-sage' },
    rules: { color: 'var(--c3)', pat: 'acm-pat-hatch45' },
    thinking: { color: 'var(--c7)', pat: 'acm-pat-dots' },
};

const TOOL_CATEGORY_META: ReadonlyArray<{
    readonly id: RequestToolCategoryId;
    readonly pEn: string;
    readonly tEn: string;
    readonly pZh: string;
    readonly tZh: string;
}> = [
    { id: 'read', pEn: 'Read Files', tEn: 'read_file', pZh: '读文件', tZh: 'read_file (读取)' },
    { id: 'exec', pEn: 'Run Commands', tEn: 'run_command', pZh: '跑命令', tZh: 'run_command (命令)' },
    { id: 'edit', pEn: 'Edit Code', tEn: 'edit_file', pZh: '改代码', tZh: 'edit_file (编辑)' },
    { id: 'grep', pEn: 'Search Content', tEn: 'grep_search', pZh: '搜内容', tZh: 'grep (内容检索)' },
    { id: 'write', pEn: 'Write Files', tEn: 'write_file', pZh: '写文件', tZh: 'write_file (写入)' },
    { id: 'glob', pEn: 'Find Paths', tEn: 'find_by_name', pZh: '找路径', tZh: 'glob / find (路径)' },
    { id: 'subagent', pEn: 'Helper Tasks', tEn: 'subagent / swarm', pZh: '子任务', tZh: 'subagent (子代理)' },
    { id: 'mcp', pEn: 'Plugin Tools', tEn: 'MCP tools', pZh: '扩展工具', tZh: 'MCP (外部服务)' },
    { id: 'other', pEn: 'Other Tools', tEn: 'other', pZh: '其他', tZh: 'other (其他)' },
];

function safeTok(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0
        ? Math.min(REQUESTS_SAFE_TOK_CAP, Math.floor(value))
        : 0;
}

function regCopy(
    reg: CopyRegisterMode,
    plainEn: string,
    techEn: string,
    plainZh: string,
    techZh: string,
): string {
    return reg === 'technical' ? tBi(techEn, techZh) : tBi(plainEn, plainZh);
}

/** Resolve speed unit strictly honoring `词元/秒` in `zh-CN` plain mode vs `tok/s` in technical/English. */
export function formatSpeedUnitLabel(copyRegister: CopyRegisterMode = 'plain'): string {
    if (copyRegister === 'technical') {
        return 'tok/s';
    }
    const lang = getLanguage();
    if (lang === 'zh') {
        return '词元/秒';
    }
    if (lang === 'en') {
        return 'tok/s';
    }
    return tBi('tok/s', '词元/秒');
}

export function formatCompactTokens(tokens: number): string {
    if (!Number.isFinite(tokens) || tokens <= 0) {
        return '0';
    }
    if (tokens >= 1_000_000_000) {
        return `${(tokens / 1_000_000_000).toFixed(2)}B`;
    }
    if (tokens >= 1_000_000) {
        return `${(tokens / 1_000_000).toFixed(2)}M`;
    }
    if (tokens >= 1_000) {
        return `${(tokens / 1_000).toFixed(1)}K`;
    }
    return String(Math.round(tokens));
}

function formatEndpointPreservingPct(numerator: number, denominator: number, decimals: 1 | 2): string | null {
    if (!(denominator > 0) || !Number.isFinite(numerator) || numerator < 0) {
        return null;
    }
    const ratio = Math.min(1, Math.max(0, numerator / denominator));
    if (ratio === 0) {
        return decimals === 2 ? '0.00%' : '0.0%';
    }
    if (ratio === 1) {
        return decimals === 2 ? '100.00%' : '100.0%';
    }
    const rawPct = ratio * 100;
    if (decimals === 2) {
        const clamped = Math.min(99.99, Math.max(0.01, Math.round(rawPct * 100) / 100));
        return `${clamped.toFixed(2)}%`;
    }
    const clamped = Math.min(99.9, Math.max(0.1, Math.round(rawPct * 10) / 10));
    return `${clamped.toFixed(1)}%`;
}

export function classifyRequestToolCategory(
    rawCategory?: string | null,
    toolNames?: readonly string[] | string | null,
): RequestToolCategoryId {
    const c = (rawCategory ?? '').trim().toLowerCase();
    if (c === 'read' || c === 'read_file' || c === 'view') { return 'read'; }
    if (c === 'exec' || c === 'bash' || c === 'cmd' || c === 'run_command' || c === 'shell' || c === 'terminal') { return 'exec'; }
    if (c === 'edit' || c === 'edit_file' || c === 'patch' || c === 'replace') { return 'edit'; }
    if (c === 'grep' || c === 'search' || c === 'ripgrep') { return 'grep'; }
    if (c === 'write' || c === 'write_file' || c === 'create') { return 'write'; }
    if (c === 'glob' || c === 'find' || c === 'find_by_name' || c === 'list_dir') { return 'glob'; }
    if (c === 'subagent' || c === 'agent' || c === 'worker' || c === 'helper' || c === 'swarm' || c === 'task') { return 'subagent'; }
    if (c === 'mcp' || c === 'mcp_tool') { return 'mcp'; }
    if (c === 'other') { return 'other'; }

    const text = Array.isArray(toolNames)
        ? toolNames.join(' ')
        : String(toolNames ?? rawCategory ?? '');
    if (!text.trim()) { return 'other'; }
    if (/\b(?:exec|bash|cmd|command|shell|run|script|build|test|check|probe|verify)\b|命令|脚本|运行|测试/i.test(text)) { return 'exec'; }
    if (/\b(?:edit|patch|modify|replace|refactor)\b|改代码|修改/i.test(text)) { return 'edit'; }
    if (/\b(?:grep|search)\b|搜|检索/i.test(text)) { return 'grep'; }
    if (/\b(?:write|save|create)\b|写入|写文件/i.test(text)) { return 'write'; }
    if (/\b(?:glob|find|path|locate|scan)\b|找路径|路径|目录/i.test(text)) { return 'glob'; }
    if (/\b(?:subagent|helper|worker|spawn|swarm)\b|助手|派发|子任务/i.test(text)) { return 'subagent'; }
    if (/\b(?:mcp|board|resource)\b|扩展/i.test(text)) { return 'mcp'; }
    if (/\b(?:read|view|open|cat|inspect|analyze)\b|读取|读文件/i.test(text)) { return 'read'; }
    return 'other';
}

export function normalizeRequestTokens(row: RequestLedgerRow): NormalizedRequestTokens {
    const inNew = safeTok(row.uncachedInput);
    const cacheRead = safeTok(row.cacheReadTokens);
    const aggCreate = safeTok(row.cacheCreationTokens);
    const split5m = safeTok(row.cacheCreation5mTokens);
    const split1h = safeTok(row.cacheCreation1hTokens);
    const residualCreate = Math.max(0, aggCreate - split5m - split1h);
    const w5m = split5m + (row.inferredWriteTtl === '1h' ? 0 : residualCreate);
    const w1h = split1h + (row.inferredWriteTtl === '1h' ? residualCreate : 0);
    const totalWrite = w5m + w1h;
    const outTotal = safeTok(row.outputTokens);
    const thinking = safeTok(row.thinkingTokens);
    const responseOut = Math.max(0, outTotal - thinking);
    const effectiveOut = responseOut + thinking;
    const totalPrompt = inNew + cacheRead + totalWrite;
    const wholeTokens = totalPrompt + effectiveOut;
    const hasAnyEvidence = totalPrompt > 0 || outTotal > 0 || thinking > 0;
    return {
        inNew,
        cacheRead,
        w5m,
        w1h,
        totalWrite,
        outTotal,
        thinking,
        responseOut,
        effectiveOut,
        totalPrompt,
        wholeTokens,
        hasAnyEvidence,
    };
}

/**
 * 32-case Cache Eligibility Contract:
 * - Positive cache counters (`cacheRead > 0 || totalWrite > 0`) ALWAYS qualify as eligible.
 * - Zero counters qualify ONLY when `cacheTelemetryAvailable === true` and `totalPrompt > 0`.
 */
export function isRequestCacheEligible(row: RequestLedgerRow, nt = normalizeRequestTokens(row)): boolean {
    if (nt.totalPrompt <= 0) {
        return false;
    }
    if (nt.cacheRead > 0 || nt.totalWrite > 0) {
        return true;
    }
    return row.cacheTelemetryAvailable === true;
}

export function computeRequestCacheSharePct(row: RequestLedgerRow, nt = normalizeRequestTokens(row)): number | null {
    if (!isRequestCacheEligible(row, nt) || nt.totalPrompt <= 0) {
        return null;
    }
    const rawPct = (nt.cacheRead / nt.totalPrompt) * 100;
    if (rawPct <= 0) { return 0; }
    if (rawPct >= 100) { return 100; }
    return Math.min(99.99, Math.max(0.01, Math.round(rawPct * 100) / 100));
}

export function resolveRequestRowCost(
    row: RequestLedgerRow,
    tariffs?: Readonly<Record<string, RequestModelTariff | null>>,
): ResolvedRequestCost {
    const nt = normalizeRequestTokens(row);
    if (!nt.hasAnyEvidence) {
        return { costWithCacheUsd: null, costWithoutCacheUsd: null, reason: 'no_evidence' };
    }
    if (typeof row.costUsdWithCache === 'number' && Number.isFinite(row.costUsdWithCache) && row.costUsdWithCache >= 0) {
        const list = typeof row.costUsdWithoutCache === 'number' && Number.isFinite(row.costUsdWithoutCache) && row.costUsdWithoutCache >= 0
            ? row.costUsdWithoutCache
            : row.costUsdWithCache;
        return { costWithCacheUsd: row.costUsdWithCache, costWithoutCacheUsd: list, reason: 'priced' };
    }
    const resolvedTariff = row.tariff !== undefined
        ? row.tariff
        : (tariffs && Object.prototype.hasOwnProperty.call(tariffs, row.model)
            ? tariffs[row.model]
            : (row.responseModel && tariffs && Object.prototype.hasOwnProperty.call(tariffs, row.responseModel)
                ? tariffs[row.responseModel]
                : null));
    if (!resolvedTariff) {
        return { costWithCacheUsd: null, costWithoutCacheUsd: null, reason: 'unpriced' };
    }
    const readUsd = typeof resolvedTariff.cacheReadUsd === 'number' ? resolvedTariff.cacheReadUsd : resolvedTariff.inUsd;
    const write5mUsd = typeof resolvedTariff.cacheWrite5mUsd === 'number' ? resolvedTariff.cacheWrite5mUsd : resolvedTariff.inUsd;
    const write1hUsd = typeof resolvedTariff.cacheWrite1hUsd === 'number' ? resolvedTariff.cacheWrite1hUsd : write5mUsd;
    const thinkUsd = typeof resolvedTariff.thinkingUsd === 'number' ? resolvedTariff.thinkingUsd : resolvedTariff.outUsd;

    const outCostPer1M = nt.responseOut * resolvedTariff.outUsd + nt.thinking * thinkUsd;
    const costWithCacheUsd = (
        nt.inNew * resolvedTariff.inUsd
        + nt.cacheRead * readUsd
        + nt.w5m * write5mUsd
        + nt.w1h * write1hUsd
        + outCostPer1M
    ) / 1_000_000;
    const costWithoutCacheUsd = (
        nt.totalPrompt * resolvedTariff.inUsd
        + outCostPer1M
    ) / 1_000_000;

    return {
        costWithCacheUsd: Number.isFinite(costWithCacheUsd) ? costWithCacheUsd : null,
        costWithoutCacheUsd: Number.isFinite(costWithoutCacheUsd) ? costWithoutCacheUsd : null,
        reason: Number.isFinite(costWithCacheUsd) ? 'priced' : 'unpriced',
    };
}

/**
 * Conserved 5-Stage Request Waterfall Calculator (`CC-24` / `ISS-037` / `PRD` §5.4.5).
 * Enforces:
 * 1. Post-`* 1000` `Number.isSafeInteger(ms) && ms >= 0` validation (`1e308s`, `-0.001s`, `NaN` -> `null`).
 * 2. `thinkingMsEst = 0` when `outputTokens === 0 && thinkingTokens === 0`, vs `null` when
 *    `streamingSeconds` is missing/invalid with `(outputTokens > 0 || thinkingTokens > 0)`.
 * 3. Exact conservation `thinkingMsEst + decodeMsEst === totalStreamingMs` whenever `totalStreamingMs !== null`.
 * 4. `0%` bar width (`barWidthPct = 0`) for `0ms` or `null` stages (never fake minimum width).
 * 5. `gapUnavailableReason = 'concurrent_overlap'` when `idleSeconds < 0`.
 */
export function computeRequestWaterfall(
    row: RequestLedgerRow,
    options?: {
        copyRegister?: CopyRegisterMode;
        privacyMasked?: boolean;
        currency?: CurrencyInput;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    },
): RequestWaterfallResult {
    const reg: CopyRegisterMode = options?.copyRegister ?? 'plain';
    const privacyMasked = Boolean(options?.privacyMasked);
    const nt = normalizeRequestTokens(row);
    const hasPositiveOutputOrThinking = nt.outTotal > 0 || nt.thinking > 0;
    const effectiveOutputTotal = nt.outTotal > 0 ? nt.outTotal : nt.thinking;

    const ttftMs = sanitizeDurationMs(row.ttftSeconds);
    const totalStreamingMs = sanitizeDurationMs(row.streamingSeconds);
    const toolGapMs = sanitizeDurationMs(row.toolGapSeconds);

    const isConcurrentOverlap = typeof row.idleSeconds === 'number' && Number.isFinite(row.idleSeconds) && row.idleSeconds < 0;
    const idleMs = sanitizeDurationMs(row.idleSeconds);
    const gapUnavailableReason: WaterfallGapUnavailableReason = idleMs === null
        ? (isConcurrentOverlap ? 'concurrent_overlap' : (row.idleSeconds === undefined ? null : 'invalid_timing'))
        : null;

    let thinkingMsEst: number | null;
    let decodeMsEst: number | null;
    if (!hasPositiveOutputOrThinking) {
        // CC-24(a)(b): 0/0 tokens ALWAYS yields thinkingMsEst = 0 (even when streamingSeconds is missing!)
        thinkingMsEst = 0;
        decodeMsEst = totalStreamingMs !== null ? totalStreamingMs : null;
    } else if (totalStreamingMs === null) {
        // CC-24(a): Positive output/thinking with missing/invalid streaming duration -> strictly null ('unavailable')
        thinkingMsEst = null;
        decodeMsEst = null;
    } else {
        const clampedRatio = Math.min(1, Math.max(0, nt.thinking / effectiveOutputTotal));
        const rawThinkMs = Math.min(totalStreamingMs, Math.max(0, Math.round(totalStreamingMs * clampedRatio)));
        thinkingMsEst = rawThinkMs === 0 ? 0 : rawThinkMs;
        const remDecode = Math.max(0, totalStreamingMs - thinkingMsEst);
        decodeMsEst = remDecode === 0 ? 0 : remDecode;
    }

    const decodeSpeedTokPerSec = (totalStreamingMs !== null && totalStreamingMs >= 300 && effectiveOutputTotal >= 20)
        ? Math.round((effectiveOutputTotal / (totalStreamingMs / 1000)) * 10) / 10
        : null;

    let timingProvenance: WaterfallTimingProvenance;
    let activeCallDurationMs: number | null = null;
    let lowerBoundDurationMs: number | null = null;
    if (ttftMs !== null && totalStreamingMs !== null && Number.isSafeInteger(ttftMs + totalStreamingMs)) {
        timingProvenance = 'measured';
        activeCallDurationMs = ttftMs + totalStreamingMs;
    } else if (ttftMs !== null || totalStreamingMs !== null) {
        timingProvenance = 'lower_bound';
        const partial = (ttftMs ?? 0) + (totalStreamingMs ?? 0);
        lowerBoundDurationMs = Number.isSafeInteger(partial) ? partial : null;
    } else {
        timingProvenance = 'unavailable';
    }

    const safeToolMs = toolGapMs ?? 0;
    const rawTimelineTotal = (activeCallDurationMs ?? lowerBoundDurationMs ?? 0) + safeToolMs;
    const validTimelineMs = Number.isSafeInteger(rawTimelineTotal) && rawTimelineTotal > 0 ? rawTimelineTotal : 0;

    const pctOfTimeline = (durMs: number | null): number => {
        if (durMs === null || durMs <= 0 || validTimelineMs <= 0) {
            return 0;
        }
        const rawW = (durMs / validTimelineMs) * 88;
        return Math.max(1.8, rawW);
    };

    const rawW2 = pctOfTimeline(ttftMs);
    const rawW3 = pctOfTimeline(thinkingMsEst);
    const rawW4 = pctOfTimeline(decodeMsEst);
    const rawW5 = pctOfTimeline(toolGapMs);
    const sumActiveW = rawW2 + rawW3 + rawW4 + rawW5;
    const scaleW = sumActiveW > 88 ? (88 / sumActiveW) : 1;
    const w2 = rawW2 === 0 ? 0 : Number((rawW2 * scaleW).toFixed(2));
    const w3 = rawW3 === 0 ? 0 : Number((rawW3 * scaleW).toFixed(2));
    const w4 = rawW4 === 0 ? 0 : Number((rawW4 * scaleW).toFixed(2));
    const w5 = rawW5 === 0 ? 0 : Number((rawW5 * scaleW).toFixed(2));

    const fmtStageMs = (msVal: number | null): string => {
        if (msVal === null) {
            return tBi('Unavailable', '不可用');
        }
        return `${(msVal / 1000).toFixed(3)}s (${msVal.toLocaleString()} ms)`;
    };

    const idleDisp = idleMs === null
        ? (isConcurrentOverlap
            ? tBi('Unavailable (concurrent_overlap)', '不可用 (并发重叠)')
            : tBi('Unavailable', '不可用'))
        : fmtStageMs(idleMs);

    const cacheEligible = isRequestCacheEligible(row, nt);
    const hitStr = cacheEligible
        ? (formatEndpointPreservingPct(nt.cacheRead, nt.totalPrompt, 2) ?? tBi('Unreported', '未上报'))
        : tBi('Unreported', '未上报');
    const costInfo = resolveRequestRowCost(row, options?.tariffs);
    const hasPricePair = costInfo.costWithCacheUsd !== null
        && costInfo.costWithoutCacheUsd !== null
        && costInfo.costWithoutCacheUsd > 1e-12;
    let cacheFinancialNote = '';
    if (cacheEligible && hasPricePair && (nt.cacheRead > 0 || nt.totalWrite > 0)) {
        const diff = costInfo.costWithoutCacheUsd! - costInfo.costWithCacheUsd!;
        if (diff < -1e-12) {
            const pct = (((costInfo.costWithCacheUsd! - costInfo.costWithoutCacheUsd!) / costInfo.costWithoutCacheUsd!) * 100).toFixed(1);
            cacheFinancialNote = tBi(`Net cache write +${pct}%`, `缓存写入净投入 +${pct}%`);
        } else if (diff > 1e-12) {
            const pct = ((diff / costInfo.costWithoutCacheUsd!) * 100).toFixed(1);
            const savedFmt = formatCurrencyAmount(diff, options?.currency, { mode: diff < 0.1 ? 'call' : 'standard' });
            cacheFinancialNote = tBi(`Cache saved ${savedFmt} (${pct}%)`, `缓存净省 ${savedFmt} (${pct}%)`);
        }
    }

    const stage1Detail = !cacheEligible
        ? tBi('Cache telemetry unreported for this call', '该次调用未上报缓存复用统计')
        : (nt.totalWrite > 0 && nt.cacheRead === 0)
            ? `${cacheFinancialNote || tBi('Cache write warm-up', '缓存写入预热')} (${formatCompactTokens(nt.totalWrite)})`
            : `${tBi('Reused', '上文复用')} ${hitStr} (${formatCompactTokens(nt.cacheRead)} / ${tBi('new', '新增')} ${formatCompactTokens(nt.inNew)})${cacheFinancialNote ? ` · ${cacheFinancialNote}` : ''}`;

    const unit = formatSpeedUnitLabel(reg);
    const toolsText = privacyMasked
        ? tBi('[Masked]', '[已打码]')
        : ((row.toolNames && row.toolNames.length > 0) ? row.toolNames.join(', ') : tBi('None', '无'));

    const stages: WaterfallStageBreakdown[] = [
        {
            stageIndex: 1,
            key: 'idle_cache',
            label: regCopy(reg, '1. Pre-Call Pause & Cache Reuse', '1. Idle Gap & Cache State', '1. 提问前停顿与缓存复用', '1. Idle Gap & Cache State'),
            durationMs: idleMs,
            durationText: idleDisp,
            barStartPct: 0,
            barWidthPct: idleMs !== null && idleMs > 0 ? 10 : 0,
            colorCss: (!cacheEligible || nt.cacheRead === 0) ? 'var(--ed-warn)' : 'var(--ed-good)',
            detailText: stage1Detail,
            provenanceBadge: tBi('Exact', '精确'),
            isSolidNode: true,
            gapUnavailableReason,
        },
        {
            stageIndex: 2,
            key: 'ttft',
            label: regCopy(reg, '2. First-Token Wait', '2. TTFT', '2. 等待首字响应', '2. TTFT (首字延迟)'),
            durationMs: ttftMs,
            durationText: fmtStageMs(ttftMs),
            barStartPct: 12,
            barWidthPct: w2,
            colorCss: ttftMs !== null && ttftMs >= 4000 ? 'var(--ed-warn)' : 'var(--c1)',
            detailText: ttftMs === null
                ? tBi('First-token timestamp missing or invalid; omitted from timing bars', '首字等待时间戳缺失或非法，不作为有效耗时展示')
                : tBi('Measured time from request dispatch to first streamed token', '发出请求到首个响应词元到达的真实等待时长'),
            provenanceBadge: tBi('Exact', '精确'),
            isSolidNode: true,
            gapUnavailableReason: null,
        },
        {
            stageIndex: 3,
            key: 'thinking_est',
            label: regCopy(reg, '3. Internal Thinking (~Est.)', '3. Thinking (~Proportional Est.)', '3. 内部思考推演 (~估算)', '3. Thinking (~按词元占比估算)'),
            durationMs: thinkingMsEst,
            durationText: fmtStageMs(thinkingMsEst),
            barStartPct: Number((12 + w2).toFixed(2)),
            barWidthPct: w3,
            colorCss: 'var(--c7)',
            detailText: thinkingMsEst === null
                ? tBi('Streaming duration invalid or unavailable; thinking split omitted', '流式总时长非法或缺失，无法估算思考分段')
                : `${nt.thinking.toLocaleString()} ${tBi('thinking tokens (conserved split of stream time)', '思考词元（与正文共享流式总时长）')}`,
            provenanceBadge: tBi('~Est. split', '~比例估算'),
            isSolidNode: false,
            gapUnavailableReason: null,
        },
        {
            stageIndex: 4,
            key: 'decode_est',
            label: regCopy(reg, '4. Streaming Reply (~Est.)', '4. Streaming Decode (~Est.)', '4. 持续输出正文 (~估算)', '4. Streaming Decode (~估算)'),
            durationMs: decodeMsEst,
            durationText: fmtStageMs(decodeMsEst),
            barStartPct: Number((12 + w2 + w3).toFixed(2)),
            barWidthPct: w4,
            colorCss: 'var(--c2)',
            detailText: decodeMsEst === null
                ? tBi('Streaming duration invalid or unavailable; decode speed omitted', '流式总时长非法或缺失，生成速度不可用')
                : `${effectiveOutputTotal.toLocaleString()} ${tBi('output tokens', '输出词元')} · ${decodeSpeedTokPerSec !== null ? `${decodeSpeedTokPerSec.toFixed(1)} ${unit}` : '—'}`,
            provenanceBadge: tBi('~Est. split', '~比例估算'),
            isSolidNode: true,
            gapUnavailableReason: null,
        },
        {
            stageIndex: 5,
            key: 'tool_gap_est',
            label: regCopy(reg, '5. Local Tool Execution Gap (~Est.)', '5. Tool Execution Gap (~Est.)', '5. 本地工具执行间隔 (~估算)', '5. Local Tool Gap (~日志差值估算)'),
            durationMs: toolGapMs,
            durationText: fmtStageMs(toolGapMs),
            barStartPct: Number((12 + w2 + w3 + w4).toFixed(2)),
            barWidthPct: w5,
            colorCss: 'var(--c5)',
            detailText: `${tBi('Tools: ', '调用工具：')}${toolsText}`,
            provenanceBadge: tBi('~Transcript gap est.', '~本地日志估算'),
            isSolidNode: false,
            gapUnavailableReason: null,
        },
    ];

    return {
        idleMs,
        ttftMs,
        totalStreamingMs,
        thinkingMsEst,
        decodeMsEst,
        toolGapMs,
        activeCallDurationMs,
        lowerBoundDurationMs,
        timingProvenance,
        gapUnavailableReason,
        decodeSpeedTokPerSec,
        stages,
    };
}

function resolveRowAgeMinutes(row: RequestLedgerRow, nowMs: number): number {
    if (typeof row.ageMin === 'number' && Number.isFinite(row.ageMin) && row.ageMin >= 0) {
        return row.ageMin;
    }
    const ts = typeof row.timestampMs === 'number' && Number.isFinite(row.timestampMs)
        ? row.timestampMs
        : (row.timestampIso ? Date.parse(row.timestampIso) : Number.NaN);
    if (Number.isFinite(ts) && ts > 0) {
        return Math.max(0, (nowMs - ts) / 60_000);
    }
    return 0;
}

export function resolveSessionOpaqueHandle(row: RequestLedgerRow, sessionHandleMap?: ReadonlyMap<string, string>): string {
    if (row.sessionHandle && row.sessionHandle.trim()) {
        return row.sessionHandle.trim();
    }
    if (row.sessionId && sessionHandleMap?.has(row.sessionId)) {
        return sessionHandleMap.get(row.sessionId)!;
    }
    return row.sessionId ? `s:${row.sessionId}` : 's:0';
}

export function resolveWorkspaceOpaqueHandle(row: RequestLedgerRow, wsHandleMap?: ReadonlyMap<string, string>): string {
    if (row.workspaceHandle && row.workspaceHandle.trim()) {
        return row.workspaceHandle.trim();
    }
    if (row.workspace && wsHandleMap?.has(row.workspace)) {
        return wsHandleMap.get(row.workspace)!;
    }
    return row.workspace ? `w:${row.workspace}` : 'w:0';
}

export function filterAndSortRequests(
    rows: readonly RequestLedgerRow[],
    filter: RequestFilterState = {},
    tariffs?: Readonly<Record<string, RequestModelTariff | null>>,
): RequestLedgerRow[] {
    const nowMs = typeof filter.nowMs === 'number' && Number.isFinite(filter.nowMs) ? filter.nowMs : Date.now();
    const timeRange: RequestTimeRange = filter.timeRange ?? 'all';
    const sourceFilter = filter.sourceFilter ?? 'all';
    const workspaceFilter = filter.workspaceFilter ?? 'all';
    const sessionFilter = filter.sessionFilter ?? 'all';
    const modelFilter = filter.modelFilter ?? 'all';
    const statusFilter: RequestStatusFilter = filter.statusFilter ?? 'all';
    const lentFilter = filter.lentFilter ?? null;
    const query = (filter.searchQuery ?? '').trim().toLowerCase();

    const todayStartMs = (() => {
        const d = new Date(nowMs);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    })();
    const todayMaxAgeMin = Math.max(1, (nowMs - todayStartMs) / 60_000);
    const customStartMs = filter.customFrom && /^\d{4}-\d{2}-\d{2}$/.test(filter.customFrom)
        ? Date.parse(`${filter.customFrom}T00:00:00`)
        : null;
    const customEndMs = filter.customTo && /^\d{4}-\d{2}-\d{2}$/.test(filter.customTo)
        ? Date.parse(`${filter.customTo}T23:59:59.999`)
        : null;

    const sessionIds = Array.from(new Set(rows.map((r) => r.sessionId).filter((s): s is string => Boolean(s))));
    const sessionHandleMap = new Map(sessionIds.map((id, idx) => [id, `s:${idx + 1}`]));
    const workspaces = Array.from(new Set(rows.map((r) => r.workspace).filter((w): w is string => Boolean(w))));
    const wsHandleMap = new Map(workspaces.map((w, idx) => [w, `w:${idx + 1}`]));

    const matched = rows.filter((row) => {
        const ageMin = resolveRowAgeMinutes(row, nowMs);
        if (timeRange === '1h' && ageMin > 60) { return false; }
        if (timeRange === 'today' && ageMin > todayMaxAgeMin) { return false; }
        if (timeRange === '24h' && ageMin > 1440) { return false; }
        if (timeRange === '7d' && ageMin > 10_080) { return false; }
        if (timeRange === '30d' && ageMin > 43_200) { return false; }
        if (timeRange === '90d' && ageMin > 129_600) { return false; }
        if (timeRange === 'custom') {
            const rowTs = typeof row.timestampMs === 'number' && Number.isFinite(row.timestampMs)
                ? row.timestampMs
                : (row.timestampIso ? Date.parse(row.timestampIso) : (nowMs - ageMin * 60_000));
            if (customStartMs !== null && Number.isFinite(customStartMs) && rowTs < customStartMs) { return false; }
            if (customEndMs !== null && Number.isFinite(customEndMs) && rowTs > customEndMs) { return false; }
        }

        if (sourceFilter !== 'all' && (row.source ?? 'app') !== sourceFilter) {
            return false;
        }
        if (workspaceFilter !== 'all') {
            const wsHandle = resolveWorkspaceOpaqueHandle(row, wsHandleMap);
            if (wsHandle !== workspaceFilter && row.workspace !== workspaceFilter) {
                return false;
            }
        }
        if (sessionFilter !== 'all') {
            const sHandle = resolveSessionOpaqueHandle(row, sessionHandleMap);
            if (sHandle !== sessionFilter && row.sessionId !== sessionFilter) {
                return false;
            }
        }
        if (modelFilter !== 'all' && row.model !== modelFilter && row.responseModel !== modelFilter) {
            return false;
        }

        const nt = normalizeRequestTokens(row);
        const cacheEligible = isRequestCacheEligible(row, nt);
        const isMiss = cacheEligible && nt.cacheRead === 0;
        const ttftMs = sanitizeDurationMs(row.ttftSeconds);
        const isSlow = ttftMs !== null && ttftMs > 4000;
        const isRetryOrFail = row.status === 'failed' || row.status === 'retried' || (row.retries ?? 0) > 0;
        const isCompact = Boolean(row.compacted);
        const isAnomaly = isMiss || isSlow || isRetryOrFail;

        if (statusFilter === 'anomaly' && !isAnomaly) { return false; }
        if (statusFilter === 'miss' && !isMiss) { return false; }
        if (statusFilter === 'slow' && !isSlow) { return false; }
        if (statusFilter === 'retry' && !isRetryOrFail) { return false; }
        if (statusFilter === 'compact' && !isCompact) { return false; }

        if (lentFilter) {
            if (lentFilter.dim === 'model' && row.model !== lentFilter.value && row.responseModel !== lentFilter.value) {
                return false;
            }
            if (lentFilter.dim === 'agent') {
                const sHandle = resolveSessionOpaqueHandle(row, sessionHandleMap);
                if (sHandle !== lentFilter.value && row.sessionId !== lentFilter.value) {
                    return false;
                }
            }
            if (lentFilter.dim === 'tool') {
                const cat = classifyRequestToolCategory(row.toolCategory, row.toolNames);
                if (cat !== lentFilter.value) {
                    return false;
                }
            }
        }

        if (query) {
            const hay = [
                row.id,
                row.model,
                row.responseModel ?? '',
                row.sessionTitle ?? '',
                row.sessionAlias ?? '',
                row.workspace ?? '',
                ...(row.toolNames ?? []),
            ].join(' ').toLowerCase();
            if (!hay.includes(query)) {
                return false;
            }
        }
        return true;
    });

    const sortCol: RequestSortColumn = filter.sortCol ?? 'time';
    const sortDir: RequestSortDirection = filter.sortDir ?? 'desc';
    const mult = sortDir === 'asc' ? 1 : -1;

    return matched.slice().sort((a, b) => {
        if (sortCol === 'tokens') {
            return (normalizeRequestTokens(a).wholeTokens - normalizeRequestTokens(b).wholeTokens) * mult;
        }
        if (sortCol === 'ttft') {
            const ta = sanitizeDurationMs(a.ttftSeconds) ?? -1;
            const tb = sanitizeDurationMs(b.ttftSeconds) ?? -1;
            return (ta - tb) * mult;
        }
        if (sortCol === 'speed') {
            const sa = computeRequestWaterfall(a).decodeSpeedTokPerSec ?? -1;
            const sb = computeRequestWaterfall(b).decodeSpeedTokPerSec ?? -1;
            return (sa - sb) * mult;
        }
        if (sortCol === 'delta') {
            const da = typeof a.contextDeltaTokens === 'number' && Number.isFinite(a.contextDeltaTokens) ? a.contextDeltaTokens : 0;
            const db = typeof b.contextDeltaTokens === 'number' && Number.isFinite(b.contextDeltaTokens) ? b.contextDeltaTokens : 0;
            return (da - db) * mult;
        }
        if (sortCol === 'cost') {
            const ca = resolveRequestRowCost(a, tariffs).costWithCacheUsd ?? -1;
            const cb = resolveRequestRowCost(b, tariffs).costWithCacheUsd ?? -1;
            return (ca - cb) * mult;
        }
        // Default 'time': lower ageMin = newer = higher timestamp
        const ageA = resolveRowAgeMinutes(a, nowMs);
        const ageB = resolveRowAgeMinutes(b, nowMs);
        return (ageB - ageA) * mult;
    });
}

export function summarizeFilteredRequests(
    filtered: readonly RequestLedgerRow[],
    totalAvailableCount = filtered.length,
    tariffs?: Readonly<Record<string, RequestModelTariff | null>>,
): FilteredRequestsSummary {
    if (filtered.length === 0) {
        return {
            count: 0,
            totalAvailableCount,
            totalTok: 0,
            inNewTok: 0,
            outTok: 0,
            cacheReadTok: 0,
            cacheWriteTok: 0,
            failCount: 0,
            retryCount: 0,
            missCount: 0,
            anomalyCount: 0,
            orchCount: 0,
            orchTok: 0,
            orchGroups: [],
            pricedSpendUsd: 0,
            uncachedListSpendUsd: 0,
            pricedCount: 0,
            unpricedCount: 0,
            priceableUnpricedModels: [],
            noEvidenceCount: 0,
            noEvidenceOnly: false,
            netSavePct: null,
            reusePct: null,
            reuseDisplay: '—',
            medSpeed: null,
            medTtftSec: null,
        };
    }

    let totalTok = 0;
    let inNewTok = 0;
    let outTok = 0;
    let cacheReadTok = 0;
    let cacheWriteTok = 0;
    let failCount = 0;
    let retryCount = 0;
    let missCount = 0;
    let anomalyCount = 0;
    let orchCount = 0;
    let orchTok = 0;
    const orchMap = new Map<string, { count: number; tok: number }>();

    let sumCostWithCache = 0;
    let sumCostWithoutCache = 0;
    let pricedCount = 0;
    let unpricedCount = 0;
    let noEvidenceCount = 0;
    const unpricedModelSet = new Set<string>();

    let eligiblePromptSum = 0;
    let eligibleCacheReadSum = 0;
    const speeds: number[] = [];
    const ttftsSec: number[] = [];

    for (const row of filtered) {
        const nt = normalizeRequestTokens(row);
        totalTok += nt.wholeTokens;
        inNewTok += nt.inNew;
        outTok += nt.effectiveOut;
        cacheReadTok += nt.cacheRead;
        cacheWriteTok += nt.totalWrite;

        const isFail = row.status === 'failed';
        const isRetry = row.status === 'retried' || (!isFail && (row.retries ?? 0) > 0);
        if (isFail) { failCount += 1; }
        if (isRetry) { retryCount += 1; }

        const cacheEligible = isRequestCacheEligible(row, nt);
        const isMiss = cacheEligible && nt.cacheRead === 0;
        if (isMiss) { missCount += 1; }
        if (cacheEligible) {
            eligiblePromptSum += nt.totalPrompt;
            eligibleCacheReadSum += nt.cacheRead;
        }

        const ttftMs = sanitizeDurationMs(row.ttftSeconds);
        const isSlow = ttftMs !== null && ttftMs > 4000;
        if (ttftMs !== null) {
            ttftsSec.push(ttftMs / 1000);
        }
        if (isFail || isRetry || isMiss || isSlow) {
            anomalyCount += 1;
        }

        const wf = computeRequestWaterfall(row, { tariffs });
        if (wf.decodeSpeedTokPerSec !== null) {
            speeds.push(wf.decodeSpeedTokPerSec);
        }

        if (row.isOrchestrator) {
            orchCount += 1;
            orchTok += nt.wholeTokens;
            const prev = orchMap.get(row.model) ?? { count: 0, tok: 0 };
            prev.count += 1;
            prev.tok += nt.wholeTokens;
            orchMap.set(row.model, prev);
        }

        const costInfo = resolveRequestRowCost(row, tariffs);
        if (costInfo.reason === 'no_evidence') {
            noEvidenceCount += 1;
        } else if (costInfo.reason === 'unpriced' || costInfo.costWithCacheUsd === null) {
            unpricedCount += 1;
            if (row.isPriceableUnpriced !== false) {
                unpricedModelSet.add(row.model);
            }
        } else {
            pricedCount += 1;
            sumCostWithCache += costInfo.costWithCacheUsd;
            sumCostWithoutCache += costInfo.costWithoutCacheUsd ?? costInfo.costWithCacheUsd;
        }
    }

    const noEvidenceOnly = pricedCount === 0 && unpricedCount === 0 && noEvidenceCount > 0;
    const pricedSpendUsd = pricedCount > 0 ? sumCostWithCache : null;
    const uncachedListSpendUsd = pricedCount > 0 ? sumCostWithoutCache : null;

    let netSavePct: number | null = null;
    if (pricedCount > 0 && sumCostWithoutCache > 1e-12 && (cacheReadTok > 0 || cacheWriteTok > 0)) {
        const rawPct = ((sumCostWithoutCache - sumCostWithCache) / sumCostWithoutCache) * 100;
        const rounded = Math.round(rawPct * 10) / 10;
        if (Number.isFinite(rounded)) {
            netSavePct = rounded;
        }
    }

    const reuseDisp = eligiblePromptSum > 0
        ? (formatEndpointPreservingPct(eligibleCacheReadSum, eligiblePromptSum, 2) ?? '—')
        : '—';
    const reusePct = eligiblePromptSum > 0
        ? Math.min(100, Math.max(0, (eligibleCacheReadSum / eligiblePromptSum) * 100))
        : null;

    const orchGroups = Array.from(orchMap.entries())
        .map(([model, v]) => ({ model, count: v.count, tok: v.tok }))
        .sort((a, b) => b.count - a.count);

    return {
        count: filtered.length,
        totalAvailableCount,
        totalTok,
        inNewTok,
        outTok,
        cacheReadTok,
        cacheWriteTok,
        failCount,
        retryCount,
        missCount,
        anomalyCount,
        orchCount,
        orchTok,
        orchGroups,
        pricedSpendUsd,
        uncachedListSpendUsd,
        pricedCount,
        unpricedCount,
        priceableUnpricedModels: [...unpricedModelSet],
        noEvidenceCount,
        noEvidenceOnly,
        netSavePct,
        reusePct,
        reuseDisplay: reuseDisp,
        medSpeed: computeMedianNumber(speeds),
        medTtftSec: computeMedianNumber(ttftsSec),
    };
}

/**
 * Render the 7-metric Bar / Fritsch-Carlson Monotone Line SVG chart for Tab 2 `Requests`.
 * Enforces bar width `<= 30 CSS px` (`bw <= 24`), post-stroke clear gap `>= 1px` (`stepGap = 3.4`, `stroke = 0.8`),
 * overall median neutral bar + per-series horizontal ticks on non-additive metrics, and `0.15` primary line wash.
 */
export function buildRequestsChartSvg(
    filtered: readonly RequestLedgerRow[],
    options?: {
        hostWidthPx?: number | null;
        metric?: RequestMetricMode;
        chartStyle?: RequestChartStyle;
        timeRange?: RequestTimeRange;
        usePatterns?: boolean;
        currency?: CurrencyInput;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
        nowMs?: number;
    },
): string {
    const metric: RequestMetricMode = options?.metric ?? 'tokens';
    const chartStyle: RequestChartStyle = options?.chartStyle ?? 'bar';
    const usePatterns = Boolean(options?.usePatterns);
    const W = Math.round(Math.max(272, Math.min(860, options?.hostWidthPx || 620)));
    const H = 176;
    const padR = 14;
    const padT = 16;
    const padB = 26;

    if (!filtered || filtered.length === 0) {
        const emptyPadL = metric === 'cost' ? 64 : 46;
        const emptyPlotW = Math.max(100, W - emptyPadL - padR);
        const emptyPlotH = H - padT - padB;
        return `<svg viewBox="0 0 ${W} ${H}" class="req-chart-svg" role="img" aria-label="${esc(tBi('No matching request data for current filter', '当前筛选无匹配请求数据'))}"><rect x="${emptyPadL}" y="${padT}" width="${emptyPlotW}" height="${emptyPlotH}" rx="4" fill="var(--ed-surface)" stroke="var(--ed-border)" stroke-dasharray="3 3"></rect><text x="${(emptyPadL + emptyPlotW / 2).toFixed(1)}" y="${(padT + emptyPlotH / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="12" fill="var(--ed-ink-muted)">${esc(tBi('0 matching requests in current filter', '当前筛选条件下暂无请求记录 (0 条)'))}</text></svg>`;
    }

    const nowMs = typeof options?.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
    const bucketCount = 7;
    const ages = filtered.map((r) => resolveRowAgeMinutes(r, nowMs));
    const maxObservedAge = Math.max(60, ...ages);
    const timeRange = options?.timeRange ?? 'all';
    const spanMin = timeRange === '1h' ? 60
        : timeRange === '24h' || timeRange === 'today' ? 1440
        : timeRange === '7d' ? 10_080
        : timeRange === '30d' ? 43_200
        : timeRange === '90d' ? 129_600
        : maxObservedAge;
    const stepMin = Math.max(1, spanMin / bucketCount);

    const buckets = Array.from({ length: bucketCount }, (_, b) => {
        const minAge = (bucketCount - 1 - b) * stepMin;
        const lbl = b === bucketCount - 1
            ? tBi('Now', '现在')
            : spanMin <= 60
                ? `-${Math.round(minAge)}m`
                : spanMin <= 1440
                    ? `-${Math.round(minAge / 60)}h`
                    : `-${Math.max(1, Math.round(minAge / 1440))}d`;
        return { lbl, rows: [] as RequestLedgerRow[] };
    });

    for (const r of filtered) {
        const age = resolveRowAgeMinutes(r, nowMs);
        let idx = Math.floor((spanMin - Math.min(spanMin, age)) / Math.max(1e-6, stepMin));
        idx = Math.max(0, Math.min(bucketCount - 1, idx));
        buckets[idx].rows.push(r);
    }

    const nonAdditive = metric === 'speed' || metric === 'ttft' || metric === 'cache' || metric === 'ctxDelta';

    // Top-7 models by token volume
    const modelTotals = new Map<string, number>();
    for (const r of filtered) {
        modelTotals.set(r.model, (modelTotals.get(r.model) ?? 0) + normalizeRequestTokens(r).wholeTokens);
    }
    const topModels = [...modelTotals.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7)
        .map(([m]) => m);

    const evalBucketMetric = (rows: readonly RequestLedgerRow[]): number | null => {
        if (rows.length === 0) {
            return metric === 'cache' ? null : 0;
        }
        if (metric === 'tokens') {
            return rows.reduce((acc, r) => acc + normalizeRequestTokens(r).wholeTokens / 1000, 0);
        }
        if (metric === 'cost') {
            return rows.reduce((acc, r) => acc + (resolveRequestRowCost(r, options?.tariffs).costWithCacheUsd ?? 0), 0);
        }
        if (metric === 'requests') {
            return rows.length;
        }
        if (metric === 'speed') {
            const vals = rows
                .map((r) => computeRequestWaterfall(r, { tariffs: options?.tariffs }).decodeSpeedTokPerSec)
                .filter((v): v is number => v !== null && v > 0);
            return computeMedianNumber(vals) ?? 0;
        }
        if (metric === 'ttft') {
            const vals = rows
                .map((r) => sanitizeDurationMs(r.ttftSeconds))
                .filter((v): v is number => v !== null)
                .map((ms) => ms / 1000);
            return computeMedianNumber(vals) ?? 0;
        }
        if (metric === 'ctxDelta') {
            const vals = rows
                .map((r) => (typeof r.contextDeltaTokens === 'number' && Number.isFinite(r.contextDeltaTokens) ? r.contextDeltaTokens / 1000 : null))
                .filter((v): v is number => v !== null);
            return computeMedianNumber(vals) ?? 0;
        }
        // 'cache'
        const shares = rows
            .map((r) => computeRequestCacheSharePct(r))
            .filter((v): v is number => v !== null);
        return shares.length > 0 ? computeMedianNumber(shares) : null;
    };

    const modelSeries = topModels.map((modelName, idx) => {
        const pal = MINERAL_SERIES_PALETTE[idx % MINERAL_SERIES_PALETTE.length];
        return {
            label: modelName,
            stroke: pal.stroke,
            fill: usePatterns ? `url(#${pal.pat})` : pal.stroke,
            dash: pal.dash,
            kind: pal.kind,
            wash: idx === 0,
            vals: buckets.map((bk) => evalBucketMetric(bk.rows.filter((r) => r.model === modelName))),
            hasRows: buckets.map((bk) => bk.rows.some((r) => r.model === modelName)),
        };
    });

    const overallMed = buckets.map((bk) => evalBucketMetric(bk.rows));
    const rawVals: Array<number | null> = nonAdditive
        ? [...modelSeries.flatMap((ms) => ms.vals), ...overallMed]
        : buckets.map((_, i) => modelSeries.reduce((acc, ms) => acc + (ms.vals[i] ?? 0), 0));
    const finiteVals = rawVals.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const minVal = finiteVals.length > 0 ? Math.min(0, ...finiteVals) : 0;
    const rawPeak = finiteVals.length > 0 ? Math.max(0, ...finiteVals) : (metric === 'cache' ? 100 : 0);
    const maxVal = metric === 'cache' && finiteVals.length === 0
        ? 100
        : (metric === 'cost' && rawPeak > 0 ? rawPeak * 1.14 : Math.max(0.1, rawPeak * 1.14));
    const span = Math.max(1e-6, maxVal - minVal);

    const tickLabels: string[] = [];
    let maxTickChars = 0;
    for (let g = 0; g <= 3; g++) {
        const gv = maxVal - (span / 3) * g;
        let lbl: string;
        if (metric === 'tokens' || metric === 'ctxDelta') {
            const sign = gv < -0.05 ? '-' : '';
            const absK = Math.abs(gv);
            lbl = absK < 0.05 ? '0' : absK >= 1000 ? `${sign}${(absK / 1000).toFixed(1)}M` : `${sign}${absK >= 50 ? Math.round(absK) : absK.toFixed(1)}K`;
        } else if (metric === 'cost') {
            lbl = formatCurrencyAmount(Math.abs(gv) < 1e-9 ? 0 : gv, options?.currency, { mode: 'standard' });
        } else if (metric === 'cache') {
            lbl = `${Math.round(gv)}%`;
        } else if (metric === 'ttft') {
            lbl = `${gv.toFixed(1)}s`;
        } else {
            lbl = Math.abs(gv) >= 1000 ? `${(gv / 1000).toFixed(1)}K` : (Math.abs(gv) >= 50 ? String(Math.round(gv)) : gv.toFixed(1));
        }
        tickLabels.push(lbl);
        if (lbl.length > maxTickChars) {
            maxTickChars = lbl.length;
        }
    }

    const padL = metric === 'cost' ? Math.max(64, Math.ceil(maxTickChars * 6.8) + 10) : 46;
    const plotW = Math.max(120, W - padL - padR);
    const plotH = H - padT - padB;
    const yOf = (v: number): number => padT + plotH - ((v - minVal) / span) * plotH;
    const zeroY = yOf(0);
    const slotW = plotW / buckets.length;
    const xOf = (i: number): number => padL + (i + 0.5) * slotW;
    // Hard cap <= 24 CSS px (strictly <= 30 CSS px contract)
    const bw = Math.min(24, Math.max(10, Math.floor(slotW * 0.56)));

    let body = '';
    for (let g = 0; g <= 3; g++) {
        const gy = padT + (plotH / 3) * g;
        body += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="var(--ed-border)" stroke-width="1"></line>`;
        body += `<text x="${padL - 5}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-size="11.5" fill="var(--ed-ink-muted)" class="tnum">${esc(tickLabels[g])}</text>`;
    }
    if (minVal < 0) {
        body += `<line x1="${padL}" y1="${zeroY.toFixed(1)}" x2="${W - padR}" y2="${zeroY.toFixed(1)}" stroke="var(--ed-control-border)" stroke-width="1" stroke-dasharray="3 2"></line>`;
    }

    const renderMarker = (kind: 'circle' | 'square' | 'diamond' | 'triangle', stroke: string, pt: { x: number; y: number }): string => {
        if (kind === 'circle') {
            return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="2.8" fill="${stroke}" stroke="var(--ed-surface)" stroke-width="1"></circle>`;
        }
        if (kind === 'square') {
            return `<rect x="${(pt.x - 2.5).toFixed(1)}" y="${(pt.y - 2.5).toFixed(1)}" width="5" height="5" fill="${stroke}" stroke="var(--ed-surface)" stroke-width="1"></rect>`;
        }
        if (kind === 'diamond') {
            return `<polygon points="${pt.x.toFixed(1)},${(pt.y - 3.3).toFixed(1)} ${(pt.x + 3.3).toFixed(1)},${pt.y.toFixed(1)} ${pt.x.toFixed(1)},${(pt.y + 3.3).toFixed(1)} ${(pt.x - 3.3).toFixed(1)},${pt.y.toFixed(1)}" fill="${stroke}" stroke="var(--ed-surface)" stroke-width="0.9"></polygon>`;
        }
        return `<polygon points="${pt.x.toFixed(1)},${(pt.y - 3.3).toFixed(1)} ${(pt.x - 3.1).toFixed(1)},${(pt.y + 2.5).toFixed(1)} ${(pt.x + 3.1).toFixed(1)},${(pt.y + 2.5).toFixed(1)}" fill="${stroke}" stroke="var(--ed-surface)" stroke-width="0.9"></polygon>`;
    };

    if (chartStyle === 'bar') {
        const stepGap = 3.4; // Post-stroke clear gap = 3.4 - 0.8 = 2.6px >= 1px
        const minSegH = 2.4;
        buckets.forEach((bk, i) => {
            if (bk.rows.length === 0) { return; }
            const cx = xOf(i);
            if (nonAdditive) {
                const mv = overallMed[i];
                if (mv !== null && Number.isFinite(mv)) {
                    const my = yOf(Math.max(0, mv));
                    const by = yOf(Math.min(0, mv));
                    const bh = Math.max(2, Math.abs(by - my));
                    body += `<rect data-req-median-bar="${i}" x="${(cx - bw / 2).toFixed(1)}" y="${Math.min(my, by).toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" rx="1.5" fill="var(--ed-surface)" stroke="var(--ed-control-border)" stroke-width="1"></rect>`;
                }
                for (const ms of modelSeries) {
                    if (!ms.hasRows[i]) { continue; }
                    const sv = ms.vals[i];
                    if (sv === null || !Number.isFinite(sv)) { continue; }
                    const sy = yOf(sv);
                    body += `<line data-req-median-tick="${esc(ms.label)}" x1="${(cx - bw * 0.44).toFixed(1)}" y1="${sy.toFixed(1)}" x2="${(cx + bw * 0.44).toFixed(1)}" y2="${sy.toFixed(1)}" stroke="${ms.stroke}" stroke-width="2.4"></line>`;
                }
            } else {
                const activeSegs = modelSeries
                    .map((ms) => ({ val: ms.vals[i] ?? 0, fill: ms.fill, stroke: ms.stroke }))
                    .filter((sg) => sg.val > 0);
                if (activeSegs.length === 0) { return; }
                const totVal = activeSegs.reduce((acc, sg) => acc + sg.val, 0);
                const totRawH = (totVal / span) * plotH;
                const totalGaps = (activeSegs.length - 1) * stepGap;
                const maxBodyBudget = Math.max(activeSegs.length * minSegH, plotH - totalGaps - 2);
                const targetBodySum = Math.min(maxBodyBudget, Math.max(activeSegs.length * minSegH, totRawH - totalGaps));
                let curBottom = zeroY - 0.4;
                for (const seg of activeSegs) {
                    const drawH = Math.max(minSegH, (seg.val / totVal) * targetBodySum);
                    const segTop = curBottom - drawH;
                    body += `<rect data-req-bar-seg="1" x="${(cx - bw / 2).toFixed(1)}" y="${segTop.toFixed(2)}" width="${bw}" height="${drawH.toFixed(2)}" rx="1" fill="${seg.fill}" stroke="${seg.stroke}" stroke-width="0.8"></rect>`;
                    curBottom = segTop - stepGap;
                }
            }
        });
    } else {
        for (const sr of modelSeries) {
            const hasData = metric === 'cache'
                ? sr.vals.some((v) => v !== null)
                : sr.vals.some((v) => Boolean(v));
            if (!hasData) { continue; }
            const runs: Array<Array<{ x: number; y: number }>> = [];
            let curRun: Array<{ x: number; y: number }> = [];
            sr.vals.forEach((v, i) => {
                if (v === null || !Number.isFinite(v)) {
                    if (curRun.length > 0) {
                        runs.push(curRun);
                        curRun = [];
                    }
                } else {
                    curRun.push({ x: xOf(i), y: yOf(v) });
                }
            });
            if (curRun.length > 0) {
                runs.push(curRun);
            }
            for (const runPts of runs) {
                if (runPts.length >= 2) {
                    const fc = fritschCarlsonPath(runPts, zeroY);
                    if (sr.wash) {
                        body += `<path d="${fc.area}" fill="${sr.stroke}" fill-opacity="0.15"></path>`;
                    }
                    const dashAttr = sr.dash !== 'none' ? ` stroke-dasharray="${sr.dash}"` : '';
                    body += `<path d="${fc.line}" fill="none" stroke="${sr.stroke}" stroke-width="2"${dashAttr} stroke-linecap="round"></path>`;
                }
                for (const pt of runPts) {
                    body += renderMarker(sr.kind, sr.stroke, pt);
                }
            }
        }
    }

    buckets.forEach((bk, i) => {
        body += `<text x="${xOf(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="11.5" fill="var(--ed-ink-muted)" class="tnum">${esc(bk.lbl)}</text>`;
    });

    return `<svg viewBox="0 0 ${W} ${H}" data-req-chart-metric="${metric}" data-req-chart-style="${chartStyle}" class="req-chart-svg" role="img" aria-label="${esc(tBi('Model requests multi-metric trend chart', '模型请求多指标趋势图'))}">${body}</svg>`;
}

/**
 * Compute virtualized window bounds (`<= 38` mounted `<tr>`s incl. top/bottom spacer rows, strictly `<= 60`).
 */
export function computeVirtualRowsSlice(
    totalRows: number,
    scrollTopPx = 0,
    rowHeightPx = REQUESTS_VIRTUAL_ROW_HEIGHT_PX,
    windowRows = REQUESTS_VIRTUAL_WINDOW_ROWS,
): {
    readonly startIdx: number;
    readonly endIdx: number;
    readonly topPadPx: number;
    readonly bottomPadPx: number;
    readonly mountedDataRows: number;
    readonly totalDomRows: number;
} {
    if (totalRows <= 0) {
        return { startIdx: 0, endIdx: 0, topPadPx: 0, bottomPadPx: 0, mountedDataRows: 0, totalDomRows: 1 };
    }
    const safeRowH = Math.max(20, rowHeightPx);
    const safeWindow = Math.min(48, Math.max(12, windowRows));
    const startIdx = Math.max(0, Math.min(Math.max(0, totalRows - 1), Math.floor(Math.max(0, scrollTopPx) / safeRowH) - 6));
    const endIdx = Math.min(totalRows, startIdx + safeWindow);
    const topPadPx = startIdx * safeRowH;
    const bottomPadPx = Math.max(0, (totalRows - endIdx) * safeRowH);
    const mountedDataRows = Math.max(0, endIdx - startIdx);
    const totalDomRows = mountedDataRows + (topPadPx > 0 ? 1 : 0) + (bottomPadPx > 0 ? 1 : 0);
    return { startIdx, endIdx, topPadPx, bottomPadPx, mountedDataRows, totalDomRows };
}

/**
 * Render virtualized `<tbody>` HTML (`<= 38` mounted DOM `<tr>`s even for `2,500+` rows)
 * with narrow `< 720px` progressive folding (`data-all` combined `In (All)` & `data-ttft` inline subline).
 */
export function renderRequestsVirtualRowsHtml(
    filtered: readonly RequestLedgerRow[],
    options?: {
        scrollTopPx?: number;
        viewportWidthPx?: number | null;
        currency?: CurrencyInput;
        privacyMasked?: boolean;
        copyRegister?: CopyRegisterMode;
        activeWaterfallRowId?: string | null;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    },
): {
    readonly tbodyHtml: string;
    readonly mountedDataRows: number;
    readonly totalDomRows: number;
    readonly startIdx: number;
    readonly endIdx: number;
} {
    const isNarrow = typeof options?.viewportWidthPx === 'number' && options.viewportWidthPx > 0 && options.viewportWidthPx < 720;
    const privacyMasked = Boolean(options?.privacyMasked);
    const reg: CopyRegisterMode = options?.copyRegister ?? 'plain';
    const unit = formatSpeedUnitLabel(reg);

    if (filtered.length === 0) {
        return {
            tbodyHtml: `<tr><td colspan="10" class="req-empty-cell">${tBiHtml('No matching requests found', '没有匹配的请求记录')}</td></tr>`,
            mountedDataRows: 0,
            totalDomRows: 1,
            startIdx: 0,
            endIdx: 0,
        };
    }

    const slice = computeVirtualRowsSlice(filtered.length, options?.scrollTopPx ?? 0);
    const sessionIds = Array.from(new Set(filtered.map((r) => r.sessionId).filter((s): s is string => Boolean(s))));
    const sessionAliasMap = new Map(sessionIds.map((id, idx) => [id, `Session #${idx + 1}`]));

    let html = slice.topPadPx > 0
        ? `<tr aria-hidden="true" data-virtual-spacer="top"><td colspan="10" style="height:${slice.topPadPx}px;padding:0;border:0;"></td></tr>`
        : '';

    for (let i = slice.startIdx; i < slice.endIdx; i++) {
        const r = filtered[i];
        const nt = normalizeRequestTokens(r);
        const rowCachePct = computeRequestCacheSharePct(r, nt);
        let hitHtml: string;
        if (rowCachePct === null || nt.totalPrompt <= 0) {
            hitHtml = `<span class="req-muted">${tBiHtml('N/A', '未上报')}</span>`;
        } else if (nt.totalWrite > 0 && nt.cacheRead === 0) {
            hitHtml = `<span class="req-danger">0.0%</span> <span class="req-cache-write-chip">${tBiHtml('Cache Write', '写入预热')}</span>`;
        } else {
            const disp = formatEndpointPreservingPct(nt.cacheRead, nt.totalPrompt, 1) ?? '0.0%';
            const tone = rowCachePct <= 0 ? 'var(--ed-danger-text)' : rowCachePct >= 70 ? 'var(--ed-good-text)' : 'var(--ed-warn-text)';
            hitHtml = `<span style="color:${tone};">${esc(disp)}</span>`;
        }

        const status = r.status ?? 'ok';
        const statusBadge = status === 'failed'
            ? `<span class="hanko-alert">× ${tBiHtml('Failed', '失败')}</span>`
            : status === 'retried'
                ? `<span style="color:var(--ed-warn-text);">↻ ${tBiHtml('Retried', '重试成功')}</span>`
                : `<span style="color:var(--ed-good-text);">● ${tBiHtml('OK', '成功')}</span>`;

        const deltaK = typeof r.contextDeltaTokens === 'number' && Number.isFinite(r.contextDeltaTokens)
            ? r.contextDeltaTokens / 1000
            : 0;
        const deltaStr = r.rewound
            ? `↺ ${tBi('Rewound', '已回退')}`
            : `${deltaK >= 0 ? '+' : ''}${deltaK.toFixed(1)}K`;
        const deltaColor = deltaK < 0
            ? 'var(--ed-good-text)'
            : r.rewound
                ? 'var(--ed-warn-text)'
                : 'var(--ed-ink)';

        const fallbackAlias = r.sessionAlias || (r.sessionId ? sessionAliasMap.get(r.sessionId) : undefined) || `Session #${i + 1}`;
        const srcLabel = privacyMasked
            ? redactPrivacyString(r.sessionTitle || fallbackAlias, true, fallbackAlias)
            : (r.sessionTitle || fallbackAlias);

        const tsText = r.timestampLabel
            || (r.timestampIso ? formatFullDateTime(r.timestampIso, { escapeInvalid: false }) : '—');
        const costInfo = resolveRequestRowCost(r, options?.tariffs);
        const costHtml = costInfo.costWithCacheUsd === null
            ? (costInfo.reason === 'no_evidence'
                ? '<span style="color:var(--ed-ink-muted);">—</span>'
                : `<span style="color:var(--ed-warn-text);">${tBiHtml('Unpriced', '待设单价')}</span>`)
            : esc(formatCurrencyAmount(costInfo.costWithCacheUsd, options?.currency, { mode: 'call' }));

        const wf = computeRequestWaterfall(r, { tariffs: options?.tariffs });
        const ttftText = wf.ttftMs !== null ? `${(wf.ttftMs / 1000).toFixed(2)}s` : '—';
        const speedText = wf.decodeSpeedTokPerSec !== null ? `${wf.decodeSpeedTokPerSec.toFixed(1)} ${unit}` : '—';
        const speedAndInlineTtftHtml = isNarrow
            ? `${esc(speedText)}<span class="req-inline-ttft" data-ttft-inline="1"> · TTFT ${esc(ttftText)}</span>`
            : esc(speedText);

        // Narrow `< 720px` merges whole-prompt `In (All)` (`totalPrompt`) so uncached + cached input is never lost!
        const promptColHtml = isNarrow
            ? `<span data-in-all="1">${esc(formatCompactTokens(nt.totalPrompt))} (${tBiHtml('In All', '全输入')})</span> <span style="color:var(--ed-ink-muted);">+${esc(formatCompactTokens(nt.effectiveOut))}</span>`
            : `${esc(formatCompactTokens(nt.totalPrompt))} <span style="color:var(--ed-ink-muted);">+${esc(formatCompactTokens(nt.effectiveOut))}</span>`;

        const isActive = options?.activeWaterfallRowId === r.id;
        const callKey = r.callKey || r.id;
        const respModelDisp = r.responseModel && r.responseModel !== r.model && !r.model.toLowerCase().includes(r.responseModel.toLowerCase())
            ? ` <small class="mono" style="opacity:.75;">(${esc(privacyMasked ? redactPrivacyString(r.responseModel, true, r.responseModel) : r.responseModel)})</small>`
            : '';
        html += `<tr class="req-vrow${isActive ? ' is-active-drawer-row' : ''}" tabindex="0" data-interactive-row="1" data-row-idx="${i}" data-call-key="${esc(callKey)}" data-open-wf="${esc(r.id)}">`
            + `<td class="tnum font-mono">${esc(tsText)} <span style="color:var(--ed-ink-muted);">${esc(r.id)}</span></td>`
            + `<td class="font-medium">${esc(srcLabel)}${r.isOrchestrator ? ` <span class="req-orch-badge">${tBiHtml('Orch', '调度')}</span>` : ''}</td>`
            + `<td class="vp-hide-aux"${isNarrow ? ' hidden' : ''} style="color:var(--ed-ink-secondary);">${esc(r.model)}${respModelDisp}</td>`
            + `<td class="tnum" data-all="${nt.totalPrompt}" data-uncached="${nt.inNew}">${promptColHtml}</td>`
            + `<td class="tnum font-semibold"${isNarrow ? ' hidden' : ''}>${hitHtml}</td>`
            + `<td class="vp-hide-aux tnum" data-ttft="${esc(ttftText)}"${isNarrow ? ' hidden' : ''} style="color:${wf.ttftMs !== null && wf.ttftMs >= 4000 ? 'var(--ed-warn-text)' : 'var(--ed-ink)'};">${esc(ttftText)}</td>`
            + `<td class="tnum" data-ttft="${esc(ttftText)}">${speedAndInlineTtftHtml}</td>`
            + `<td class="tnum font-medium" style="color:${deltaColor};">${esc(deltaStr)}</td>`
            + `<td class="tnum font-semibold">${costHtml}</td>`
            + `<td class="tnum">${statusBadge}</td>`
            + `</tr>`;
    }

    if (slice.bottomPadPx > 0) {
        html += `<tr aria-hidden="true" data-virtual-spacer="bottom"><td colspan="10" style="height:${slice.bottomPadPx}px;padding:0;border:0;"></td></tr>`;
    }

    return {
        tbodyHtml: html,
        mountedDataRows: slice.mountedDataRows,
        totalDomRows: slice.totalDomRows,
        startIdx: slice.startIdx,
        endIdx: slice.endIdx,
    };
}

/**
 * Full-set OWASP-guarded CSV export over ALL filtered request rows (`>= 2,500` rows un-truncated),
 * using shared `escapeCsvCell` and real string redaction when `privacyMasked` is active.
 */
export function buildRequestsExportCsv(
    filtered: readonly RequestLedgerRow[],
    options?: {
        privacyMasked?: boolean;
        copyRegister?: CopyRegisterMode;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    },
): {
    readonly rowCount: number;
    readonly csv: string;
    readonly previewCsv: string;
} {
    const privacyMasked = Boolean(options?.privacyMasked);
    const header = [
        'ID',
        'Time',
        'SourceApp',
        'Workspace',
        'Conversation',
        'Model',
        'UncachedIn',
        'CacheRead',
        'CacheWrite',
        'Out',
        'TTFT_s',
        'Stream_s',
        'Speed_tps',
        'Cost_USD',
        'Status',
    ].map((h) => escapeCsvCell(h)).join(',');

    const sessionIds = Array.from(new Set(filtered.map((r) => r.sessionId).filter((s): s is string => Boolean(s))));
    const sessionAliasMap = new Map(sessionIds.map((id, idx) => [id, `Session #${idx + 1}`]));
    const workspaces = Array.from(new Set(filtered.map((r) => r.workspace).filter((w): w is string => Boolean(w))));
    const wsIdxMap = new Map(workspaces.map((w, idx) => [w, idx + 1]));

    const lines: string[] = [header];
    for (let i = 0; i < filtered.length; i++) {
        const r = filtered[i];
        const nt = normalizeRequestTokens(r);
        const wf = computeRequestWaterfall(r, { tariffs: options?.tariffs });
        const costInfo = resolveRequestRowCost(r, options?.tariffs);
        const fallbackAlias = r.sessionAlias || (r.sessionId ? sessionAliasMap.get(r.sessionId) : undefined) || `Session #${i + 1}`;
        const convText = privacyMasked
            ? redactPrivacyString(r.sessionTitle || fallbackAlias, true, fallbackAlias)
            : (r.sessionTitle || fallbackAlias);
        const wsText = redactWorkspacePathString(r.workspace || '', privacyMasked, r.workspace ? wsIdxMap.get(r.workspace) : undefined);
        const tsText = r.timestampLabel || (r.timestampIso ? formatFullDateTime(r.timestampIso, { escapeInvalid: false }) : '');
        const costCell = costInfo.costWithCacheUsd === null
            ? (costInfo.reason === 'no_evidence' ? '—' : 'UNPRICED')
            : costInfo.costWithCacheUsd.toFixed(6);

        lines.push([
            escapeCsvCell(r.id),
            escapeCsvCell(tsText),
            escapeCsvCell(r.source ?? 'app'),
            escapeCsvCell(wsText),
            escapeCsvCell(convText),
            escapeCsvCell(r.model),
            escapeCsvCell(nt.inNew),
            escapeCsvCell(nt.cacheRead),
            escapeCsvCell(nt.totalWrite),
            escapeCsvCell(nt.effectiveOut),
            escapeCsvCell(wf.ttftMs !== null ? (wf.ttftMs / 1000).toFixed(3) : ''),
            escapeCsvCell(wf.totalStreamingMs !== null ? (wf.totalStreamingMs / 1000).toFixed(3) : ''),
            escapeCsvCell(wf.decodeSpeedTokPerSec !== null ? wf.decodeSpeedTokPerSec.toFixed(1) : ''),
            escapeCsvCell(costCell),
            escapeCsvCell(r.status ?? 'ok'),
        ].join(','));
    }

    const csv = lines.join('\n');
    const previewCsv = lines.length > 41
        ? `${lines.slice(0, 41).join('\n')}\n# ... +${filtered.length - 40} rows`
        : csv;
    return { rowCount: filtered.length, csv, previewCsv };
}

/**
 * Render Drawer 1 HTML: Non-Modal 5-Stage Conserved Request Waterfall (`#acmPersistentDrawerRoot` content).
 */
export function buildRequestWaterfallDrawerHtml(
    row: RequestLedgerRow,
    options?: {
        copyRegister?: CopyRegisterMode;
        privacyMasked?: boolean;
        currency?: CurrencyInput;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    },
): string {
    const reg: CopyRegisterMode = options?.copyRegister ?? 'plain';
    const privacyMasked = Boolean(options?.privacyMasked);
    const wf = computeRequestWaterfall(row, options);
    const nt = normalizeRequestTokens(row);
    const costInfo = resolveRequestRowCost(row, options?.tariffs);
    const unit = formatSpeedUnitLabel(reg);

    const cacheEligible = isRequestCacheEligible(row, nt);
    const hitStr = cacheEligible
        ? (formatEndpointPreservingPct(nt.cacheRead, nt.totalPrompt, 2) ?? tBi('Unreported', '未上报'))
        : tBi('Unreported', '未上报');

    const activeHeadline = wf.activeCallDurationMs !== null
        ? `${(wf.activeCallDurationMs / 1000).toFixed(3)}s`
        : (wf.lowerBoundDurationMs !== null ? `≥${(wf.lowerBoundDurationMs / 1000).toFixed(3)}s` : '—');
    const activeSubline = wf.activeCallDurationMs !== null && wf.ttftMs !== null && wf.totalStreamingMs !== null
        ? `${(wf.ttftMs / 1000).toFixed(3)}s + ${(wf.totalStreamingMs / 1000).toFixed(3)}s (${wf.activeCallDurationMs.toLocaleString()} ms)`
        : (wf.timingProvenance === 'lower_bound'
            ? tBi('Partial timing lower bound', '部分阶段已知下界')
            : tBi('Timing unavailable', '计时不可用'));

    const deltaK = typeof row.contextDeltaTokens === 'number' && Number.isFinite(row.contextDeltaTokens)
        ? row.contextDeltaTokens / 1000
        : 0;
    const deltaText = row.rewound
        ? `↺ ${tBi('Rewound', '已回退')}`
        : `${deltaK >= 0 ? '+' : ''}${deltaK.toFixed(1)}K`;
    const costDisp = costInfo.costWithCacheUsd === null
        ? (costInfo.reason === 'no_evidence' ? '—' : tBi('Unpriced', '待设单价'))
        : formatCurrencyAmount(costInfo.costWithCacheUsd, options?.currency, { mode: 'call' });

    const turnIdx = typeof row.turnIndex === 'number' && Number.isFinite(row.turnIndex) && row.turnIndex >= 0
        ? Math.floor(row.turnIndex)
        : 0;
    const turnNum = turnIdx + 1;
    const srcTitle = privacyMasked
        ? redactPrivacyString(row.sessionTitle || row.sessionAlias || 'Session #1', true, row.sessionAlias || 'Session #1')
        : (row.sessionTitle || row.sessionAlias || 'Session #1');
    const branchId = row.branchId || 'main';
    const sessionIdAttr = privacyMasked ? (row.sessionHandle || 's:1') : (row.sessionId || 's:1');

    const stagesHtml = wf.stages.map((st) => {
        const gapAttr = st.gapUnavailableReason
            ? ` data-gap-unavailable-reason="${esc(st.gapUnavailableReason)}"`
            : '';
        // 0% width for 0ms / null stages — zero child fill element rendered when barWidthPct <= 0!
        const clampedW = st.barWidthPct <= 0 ? 0 : Math.min(100 - st.barStartPct, st.barWidthPct);
        const barFillHtml = clampedW > 0
            ? `<div class="wf-stage-fill" data-wf-bar-width="${clampedW.toFixed(2)}" style="left:${Math.min(98, st.barStartPct).toFixed(1)}%;width:${clampedW.toFixed(1)}%;background:${st.colorCss};"></div>`
            : '';
        return `<div class="print-node${st.isSolidNode ? ' is-solid' : ''} card-2 wf-stage-card" data-wf-stage="${st.key}"${gapAttr}>`
            + `<div class="wf-stage-head"><span class="font-semibold">${esc(st.label)}</span>`
            + `<span class="wf-stage-meta"><span class="wf-prov-pill">${esc(st.provenanceBadge)}</span><strong class="tnum">${esc(st.durationText)}</strong></span></div>`
            + `<div class="wf-stage-track" data-wf-track="1" data-wf-width="${clampedW.toFixed(1)}">${barFillHtml}</div>`
            + `<div class="wf-stage-detail tnum">${esc(st.detailText)}</div>`
            + `</div>`;
    }).join('');

    return `<div class="req-waterfall-drawer" data-drawer-kind="waterfall" data-req-id="${esc(row.id)}" data-timing-provenance="${wf.timingProvenance}">`
        + `<header class="wf-drawer-header">`
        + `<div class="wf-badge-row"><span class="wf-kind-badge">${esc(regCopy(reg, '5-Step Non-Overlapping Timing', '5-Stage Conserved Waterfall', '单次请求 5 步耗时拆分', '5 段非重叠原生瀑布'))}</span>`
        + `<span class="wf-id-badge tnum mono">${esc(row.id)}${row.timestampLabel ? ` · ${esc(row.timestampLabel)}` : ''}</span></div>`
        + `<h3 class="wf-drawer-title">${esc(srcTitle)} · ${esc(row.model)}</h3>`
        + `</header>`
        + `<div class="wf-kpi-grid tnum">`
        + `<div class="card-2 wf-kpi"><span>${tBiHtml('Active Call Time', '模型活跃总耗时')}</span><strong>${esc(activeHeadline)}</strong><small>${esc(activeSubline)}</small></div>`
        + `<div class="card-2 wf-kpi"><span>${tBiHtml('Cache Reuse', '缓存复用率')}</span><strong>${esc(hitStr)}</strong></div>`
        + `<div class="card-2 wf-kpi"><span>${tBiHtml('Output Speed', '生成速度')}</span><strong>${esc(wf.decodeSpeedTokPerSec !== null ? `${wf.decodeSpeedTokPerSec.toFixed(1)} ${unit}` : '—')}</strong></div>`
        + `<div class="card-2 wf-kpi"><span>${tBiHtml('Delta / Cost', '空间变化 / 花费')}</span><strong>${esc(`${deltaText} · ${costDisp}`)}</strong></div>`
        + `</div>`
        + `<div class="print-rail wf-stages-list">${stagesHtml}</div>`
        + `<footer class="wf-drawer-footer">`
        + `<span class="wf-readonly-note">${tBiHtml('Strictly local read-only telemetry; zero network interception', '全程本地只读元数据融合，不拦截任何网络流量')}</span>`
        + `<div class="wf-deep-links">`
        + `<button type="button" id="wfJumpTurnKBtn" class="action-btn" data-action="openSessionTurn" data-cascade-id="${esc(sessionIdAttr)}" data-branch-id="${esc(branchId)}" data-turn-index="${turnIdx}">${esc(tBi(`Open Session Turn ${turnNum} →`, `打开所属对话第 ${turnNum} 轮 →`))}</button>`
        + `<button type="button" id="wfJumpCtxBtn" class="action-btn is-primary" data-action="openContextAtTurn" data-cascade-id="${esc(sessionIdAttr)}" data-branch-id="${esc(branchId)}" data-turn-index="${turnIdx}">${esc(tBi(`Context at Turn ${turnNum} →`, `查看第 ${turnNum} 轮空间构成 →`))}</button>`
        + `</div></footer></div>`;
}

/**
 * Resolve dynamic lent-filter pill label from current `privacyMasked` state without ever caching raw session titles.
 */
export function resolveLentFilterLabel(
    lentFilter: RequestLentFilter,
    allRows: readonly RequestLedgerRow[],
    options?: { privacyMasked?: boolean; copyRegister?: CopyRegisterMode },
): string {
    const privacyMasked = Boolean(options?.privacyMasked);
    const reg: CopyRegisterMode = options?.copyRegister ?? 'plain';
    if (lentFilter.dim === 'model') {
        return lentFilter.value;
    }
    if (lentFilter.dim === 'tool') {
        const meta = TOOL_CATEGORY_META.find((c) => c.id === lentFilter.value) ?? TOOL_CATEGORY_META[TOOL_CATEGORY_META.length - 1];
        return regCopy(reg, meta.pEn, meta.tEn, meta.pZh, meta.tZh);
    }
    const sessionIds = Array.from(new Set(allRows.map((r) => r.sessionId).filter((s): s is string => Boolean(s))));
    const sessionHandleMap = new Map(sessionIds.map((id, idx) => [id, `s:${idx + 1}`]));
    const idx = sessionIds.findIndex((id) => sessionHandleMap.get(id) === lentFilter.value || id === lentFilter.value);
    const alias = idx >= 0 ? `Session #${idx + 1}` : 'Session #1';
    if (privacyMasked) {
        return alias;
    }
    const match = allRows.find((r) => resolveSessionOpaqueHandle(r, sessionHandleMap) === lentFilter.value || r.sessionId === lentFilter.value);
    return match?.sessionTitle || match?.sessionAlias || alias;
}

export function buildRequestsLeaderboardHtml(
    filtered: readonly RequestLedgerRow[],
    options?: {
        leaderDim?: RequestLeaderboardDimension;
        lentFilter?: RequestLentFilter | null;
        privacyMasked?: boolean;
        copyRegister?: CopyRegisterMode;
    },
): string {
    const dim: RequestLeaderboardDimension = options?.leaderDim ?? 'model';
    const privacyMasked = Boolean(options?.privacyMasked);
    const reg: CopyRegisterMode = options?.copyRegister ?? 'plain';
    const sessionIds = Array.from(new Set(filtered.map((r) => r.sessionId).filter((s): s is string => Boolean(s))));
    const sessionHandleMap = new Map(sessionIds.map((id, idx) => [id, `s:${idx + 1}`]));
    const sessionAliasMap = new Map(sessionIds.map((id, idx) => [id, `Session #${idx + 1}`]));

    const buckets = new Map<string, { key: string; label: string; count: number; tok: number }>();
    for (const r of filtered) {
        let key = r.model;
        let label = r.model;
        if (dim === 'agent') {
            key = resolveSessionOpaqueHandle(r, sessionHandleMap);
            const alias = (r.sessionId && sessionAliasMap.get(r.sessionId)) || r.sessionAlias || 'Session #1';
            label = privacyMasked
                ? redactPrivacyString(r.sessionTitle || alias, true, alias)
                : (r.sessionTitle || alias);
        } else if (dim === 'tool') {
            const catId = classifyRequestToolCategory(r.toolCategory, r.toolNames);
            key = catId;
            const meta = TOOL_CATEGORY_META.find((c) => c.id === catId) ?? TOOL_CATEGORY_META[TOOL_CATEGORY_META.length - 1];
            label = regCopy(reg, meta.pEn, meta.tEn, meta.pZh, meta.tZh);
        }
        const prev = buckets.get(key) ?? { key, label, count: 0, tok: 0 };
        prev.count += 1;
        prev.tok += normalizeRequestTokens(r).wholeTokens;
        buckets.set(key, prev);
    }

    const sorted = [...buckets.values()].sort((a, b) => b.tok - a.tok);
    const top7 = sorted.slice(0, 7);
    const restCount = Math.max(0, sorted.length - 7);
    const maxTok = Math.max(1, top7[0]?.tok ?? 1);

    const dimBtns = ([
        ['model', tBi('Model', '模型')],
        ['agent', tBi('Chat', '对话')],
        ['tool', tBi('Tool', '工具')],
    ] as const).map(([d, lbl]) =>
        `<button type="button" data-lb-dim="${d}" aria-pressed="${dim === d ? 'true' : 'false'}">${esc(lbl)}</button>`,
    ).join('');

    const itemsHtml = top7.length === 0
        ? `<div class="req-lb-empty">${tBiHtml('No ranking entries (0 matches)', '当前筛选无排行数据 (0 条)')}</div>`
        : `<div class="req-lb-list tnum">${top7.map((it, idx) => {
            const active = Boolean(options?.lentFilter && options.lentFilter.dim === dim && options.lentFilter.value === it.key);
            const pct = Math.max(4, Math.round((it.tok / maxTok) * 100));
            const color = MINERAL_SERIES_PALETTE[idx % MINERAL_SERIES_PALETTE.length].stroke;
            return `<button type="button" data-lb-pick="${esc(it.key)}" aria-pressed="${active ? 'true' : 'false'}" class="req-lb-item${active ? ' is-active' : ''}">`
                + `<div class="req-lb-row"><span data-lb-lbl class="truncate font-medium">${esc(it.label)}</span>`
                + `<span data-lb-val class="req-lb-val">${it.count}× · ${esc(formatCompactTokens(it.tok))}</span></div>`
                + `<div class="req-lb-track"><div data-lb-bar class="req-lb-fill" style="width:${pct}%;background:${color};"></div></div>`
                + `</button>`;
        }).join('')}${restCount > 0 ? `<div class="req-lb-more">${esc(tBi(`+${restCount} other entries`, `其他 (${restCount})`))}</div>` : ''}</div>`;

    return `<aside class="req-leaderboard" id="reqLeaderboardHost" style="min-width:0;width:100%;max-width:272px;">`
        + `<div class="req-lb-head"><span class="font-semibold">${tBiHtml('Top-7 Leaderboard', 'Top 排行联动筛选')}</span>`
        + `<div class="btn-seg">${dimBtns}</div></div>`
        + itemsHtml
        + `</aside>`;
}

/**
 * Full Tab 2 `Requests` SSR / Dynamic View Builder.
 * Preserves `#slot-activity` and `#req-ledger-heading` (`tabindex="-1"`) anchors for `tab-routes.ts`.
 */
export function buildRequestsTabContent(
    allRows: readonly RequestLedgerRow[],
    options: RequestsTabRenderOptions = {},
): string {
    const reg: CopyRegisterMode = options.copyRegister ?? 'plain';
    const privacyMasked = Boolean(options.privacyMasked);
    const metric: RequestMetricMode = options.metric ?? 'tokens';
    const chartStyle: RequestChartStyle = options.chartStyle ?? 'bar';
    const filter = options.filter ?? {};
    const filtered = options.emptySessionState
        ? []
        : filterAndSortRequests(allRows, filter, options.tariffs);
    const sum = summarizeFilteredRequests(filtered, options.emptySessionState ? 0 : allRows.length, options.tariffs);
    const unit = formatSpeedUnitLabel(reg);

    // 1. Takeaway CTA Banner
    let takeawayHtml: string;
    if (options.emptySessionState || allRows.length === 0) {
        takeawayHtml = `<div class="conclusion-bar" id="reqConclusionSlot">`
            + `<span><strong>${tBiHtml('Takeaway: ', '结论：')}</strong>${tBiHtml('0-session empty state active; no model requests recorded yet.', '当前暂无模型请求记录（下方指标与图表均诚实归零）。')}</span>`
            + `<button type="button" id="reqRestoreBtn" data-action="refresh" class="action-btn is-primary">${tBiHtml('Refresh Telemetry →', '立即同步请求 →')}</button>`
            + `</div>`;
    } else if (filtered.length === 0) {
        takeawayHtml = `<div class="conclusion-bar" id="reqConclusionSlot">`
            + `<span><strong>${tBiHtml('Takeaway: ', '结论：')}</strong>${tBiHtml('Current filter matches 0 requests (all KPIs, chart series, and rankings reflect 0 records).', '当前筛选条件匹配 0 条请求记录（下方指标与图表均已诚实归零）。')}</span>`
            + `<button type="button" id="reqResetFiltersBtn" data-action="resetRequestFilters" class="action-btn is-primary">${tBiHtml('Reset Filters →', '重置筛选条件 →')}</button>`
            + `</div>`;
    } else {
        const reuseNote = sum.reusePct === null
            ? tBi('cache unreported', '缓存统计未上报')
            : tBi(`${sum.reusePct.toFixed(2)}% token cache reuse`, `词元缓存复用达 ${sum.reusePct.toFixed(2)}%`);
        const summaryMsg = (sum.failCount > 0 || sum.retryCount > 0 || sum.missCount > 0)
            ? tBi(
                `Across ${sum.count.toLocaleString()} filtered calls (${formatCompactTokens(sum.totalTok)}): ${sum.failCount} failed, ${sum.retryCount} retried, and ${sum.missCount} cold-cache misses; ${reuseNote}.`,
                `当前筛选共 ${sum.count.toLocaleString()} 次请求（${formatCompactTokens(sum.totalTok)}）：含 ${sum.failCount} 次失败中断、${sum.retryCount} 次重试与 ${sum.missCount} 次缓存未命中，${reuseNote}。`,
            )
            : tBi(
                `All ${sum.count.toLocaleString()} filtered calls (${formatCompactTokens(sum.totalTok)}) succeeded on first attempt with ${reuseNote}.`,
                `当前筛选 ${sum.count.toLocaleString()} 次请求（${formatCompactTokens(sum.totalTok)}）全部一次成功，${reuseNote}。`,
            );
        const slowestRow = filtered.slice().sort((a, b) => (sanitizeDurationMs(b.ttftSeconds) ?? -1) - (sanitizeDurationMs(a.ttftSeconds) ?? -1))[0] || filtered[0];
        const canFilterAnomalies = (filter.statusFilter ?? 'all') === 'all' && sum.anomalyCount > 0;
        const canSetPrice = !canFilterAnomalies && sum.priceableUnpricedModels.length > 0;
        const ctaLabel = canFilterAnomalies
            ? tBi(`Filter Anomalies (${sum.anomalyCount}) →`, `仅看异常请求 (${sum.anomalyCount}) →`)
            : canSetPrice
                ? tBi(`Set Price (${sum.priceableUnpricedModels.length}) →`, `补齐未定价模型 (${sum.priceableUnpricedModels.length}) →`)
                : tBi(`Inspect Slowest ${slowestRow.id} →`, `查看最慢请求 ${slowestRow.id} →`);
        const ctaMode = canFilterAnomalies ? 'filter_anomalies' : canSetPrice ? 'set_price' : 'inspect_slowest';
        takeawayHtml = `<div class="conclusion-bar" id="reqConclusionSlot">`
            + `<span><strong>${tBiHtml('Takeaway: ', '结论：')}</strong>${esc(summaryMsg)}</span>`
            + `<button type="button" id="reqJumpAnomalyBtn" data-req-cta="${ctaMode}" data-target-id="${esc(slowestRow.id)}" class="action-btn">${esc(ctaLabel)}</button>`
            + `</div>`;
    }

    // 2. Filter-Connected 5-KPI Strip (`#slot-activity` preserved & focusable!)
    const okPct = sum.count > 0 ? `${(((sum.count - sum.failCount) / sum.count) * 100).toFixed(1)}% OK` : '—';
    const spendDisplay = sum.count === 0
        ? formatCurrencyAmount(0, options.currency, { mode: 'standard' })
        : sum.pricedSpendUsd === null
            ? (sum.noEvidenceOnly ? '—' : tBi('Unpriced', '待设单价'))
            : `${formatCurrencyAmount(sum.pricedSpendUsd, options.currency, { mode: 'standard' })}${sum.unpricedCount > 0 ? '+' : ''}`;

    const isSurcharge = sum.netSavePct !== null && sum.netSavePct < -1e-9;
    const saveSubline = sum.count === 0
        ? '—'
        : sum.noEvidenceOnly
            ? tBi('No token evidence', '无词元计费凭证')
            : sum.netSavePct === null
                ? (sum.unpricedCount > 0 ? tBi(`${sum.unpricedCount} unpriced calls`, `${sum.unpricedCount} 条待设单价`) : '—')
                : isSurcharge
                    ? tBi(`Net cache write +${Math.abs(sum.netSavePct).toFixed(1)}%`, `缓存写入净投入 +${Math.abs(sum.netSavePct).toFixed(1)}%`)
                    : tBi(`Net saved ${sum.netSavePct.toFixed(1)}%`, `按费率净省 ${sum.netSavePct.toFixed(1)}%`);

    const kpiHtml = `<div id="slot-activity" tabindex="-1" class="req-kpi-grid" data-req-kpi-slot="true">`
        + `<div class="card-2 req-kpi"><div class="req-kpi-lbl">${tBiHtml('Filtered Volume', '筛选词元总量')}</div><div data-req-kpi-vol class="req-kpi-val tnum">${esc(formatCompactTokens(sum.totalTok))}</div><div class="req-kpi-sub tnum">${esc(formatCompactTokens(sum.inNewTok))} ${tBiHtml('in', '新发')} · ${esc(formatCompactTokens(sum.outTok))} ${tBiHtml('out', '输出')} · ${esc(formatCompactTokens(sum.cacheReadTok))} ${tBiHtml('cache', '复用')}</div></div>`
        + `<div class="card-2 req-kpi"><div class="req-kpi-lbl">${tBiHtml('Filtered / Total', '筛选 / 总请求数')}</div><div data-req-kpi-cnt class="req-kpi-val tnum">${sum.count.toLocaleString()} <small>/ ${sum.totalAvailableCount.toLocaleString()}</small></div><div class="req-kpi-sub tnum"><span>${esc(okPct)}</span> · <span>${sum.failCount} ×</span> · ${sum.retryCount} ↻</div></div>`
        + `<div class="card-2 req-kpi"><div class="req-kpi-lbl">${tBiHtml('Filtered Est. Spend (1×)', '筛选参考花费 (1×)')}</div><div data-req-kpi-spend class="req-kpi-val tnum">${esc(spendDisplay)}</div><div class="req-kpi-sub tnum">${esc(saveSubline)}</div></div>`
        + `<div class="card-2 req-kpi"><div class="req-kpi-lbl">${tBiHtml('Token Reuse %', '上文缓存复用率')}</div><div data-req-kpi-reuse class="req-kpi-val tnum">${esc(sum.reuseDisplay)}</div><div class="req-kpi-sub">${tBiHtml('Excludes unreported aborts', '剔除未上报中断调用')}</div></div>`
        + `<div class="card-2 req-kpi"><div class="req-kpi-lbl">${esc(regCopy(reg, 'Median Speed', 'Median Decode', '中位生成速度', '中位 Decode 速率'))}</div><div data-req-kpi-speed class="req-kpi-val tnum">${esc(sum.medSpeed === null ? '—' : `${sum.medSpeed.toFixed(1)} ${unit}`)}</div><div class="req-kpi-sub tnum">${esc(sum.medTtftSec === null ? '—' : regCopy(reg, `Median first token ${sum.medTtftSec.toFixed(2)}s`, `Median TTFT ${sum.medTtftSec.toFixed(2)}s`, `中位首字响应 ${sum.medTtftSec.toFixed(2)}s`, `Median TTFT ${sum.medTtftSec.toFixed(2)}s`))}</div></div>`
        + `</div>`;

    // 3. Collapsible "What Each Request Sends" Chip (collapsed by default)
    const payloadOpen = Boolean(options.payloadOpen);
    const shares = options.payloadShares ?? [
        { key: 'tool_results' as const, pct: 48 },
        { key: 'chat' as const, pct: 19 },
        { key: 'skills' as const, pct: 14 },
        { key: 'rules' as const, pct: 10 },
        { key: 'thinking' as const, pct: 9 },
    ];
    const partName = (k: 'tool_results' | 'chat' | 'skills' | 'rules' | 'thinking'): string => {
        if (k === 'tool_results') { return regCopy(reg, 'Tool outputs', 'Tool Results', '工具返回结果', 'Tool Results'); }
        if (k === 'chat') { return regCopy(reg, 'Conversation', 'Chat History', '对话历史', 'Chat History'); }
        if (k === 'skills') { return regCopy(reg, 'Tools & skills', 'Tools + Skills', '工具与技能', 'Tools + Skills'); }
        if (k === 'rules') { return regCopy(reg, 'System & rules', 'System + Rules', '系统与规则', 'System + Rules'); }
        return tBi('Thinking', '思考推演');
    };
    const payloadExpandedHtml = payloadOpen
        ? (() => {
            const gapped = layoutGappedSvgSegments(
                shares.map((s) => ({
                    ...s,
                    weight: s.pct,
                    strokeW: 0.5,
                    color: PAYLOAD_PARTITION_STYLE[s.key].color,
                    fill: options.usePatterns ? `url(#${PAYLOAD_PARTITION_STYLE[s.key].pat})` : PAYLOAD_PARTITION_STYLE[s.key].color,
                })),
                300,
                1.5,
            );
            const rects = gapped.map((sg) =>
                `<rect x="${sg.x.toFixed(2)}" y="0" width="${sg.w.toFixed(2)}" height="9" fill="${sg.fill}" stroke="${sg.color}" stroke-width="${sg.strokeW}"/>`,
            ).join('');
            const legend = shares.map((s) =>
                `<span><i style="display:inline-block;width:8px;height:8px;background:${PAYLOAD_PARTITION_STYLE[s.key].color};"></i> ${esc(partName(s.key))} ${s.pct}%</span>`,
            ).join(' ');
            return `<div class="req-payload-expanded"><svg viewBox="0 0 300 9" preserveAspectRatio="none" style="width:100%;height:9px;">${rects}</svg><div class="req-payload-legend tnum">${legend}</div></div>`;
        })()
        : '';

    const payloadChipHtml = `<div id="reqPayloadSlot" class="card-2 req-payload-chip">`
        + `<button type="button" id="togglePayloadBtn" aria-expanded="${payloadOpen ? 'true' : 'false'}" class="req-payload-btn">`
        + `<span>${payloadOpen ? '▾' : '▸'}</span>`
        + `<span>${esc(regCopy(reg, 'What Each Request Sends', 'Per-Request Payload Share', '每次发送内容占比', '单次请求载荷构成'))}</span>`
        + `<span class="tnum" style="color:var(--ed-ink-muted);">· ${esc(`${partName(shares[0].key)} ${shares[0].pct}% · ${partName(shares[1].key)} ${shares[1].pct}%`)}</span>`
        + `</button>`
        + payloadExpandedHtml
        + `</div>`;

    // 4. 7-Metric Trend Chart + 272px Top-7 Leaderboard
    const metricButtons = ([
        ['tokens', regCopy(reg, 'Volume', 'Tokens', '用量', 'Tokens')],
        ['cost', tBi('Cost', '花费')],
        ['requests', tBi('Requests', '请求数')],
        ['speed', tBi('Speed', '速度')],
        ['ttft', regCopy(reg, 'First Token', 'TTFT', '首字响应', 'TTFT')],
        ['ctxDelta', regCopy(reg, 'Space Δ', 'Context Δ', '空间增量', 'Context Δ')],
        ['cache', tBi('Cache %', '缓存复用%')],
    ] as const).map(([mKey, lbl]) =>
        `<button type="button" data-req-m="${mKey}" aria-pressed="${metric === mKey ? 'true' : 'false'}">${esc(lbl)}</button>`,
    ).join('');

    const styleButtons = `<button type="button" data-req-s="bar" aria-pressed="${chartStyle === 'bar' ? 'true' : 'false'}">${tBiHtml('Bars', '柱状图')}</button>`
        + `<button type="button" data-req-s="line" aria-pressed="${chartStyle === 'line' ? 'true' : 'false'}">${esc(regCopy(reg, 'Lines', 'Monotone-X', '折线图', 'Monotone-X'))}</button>`;

    const chartSvgHtml = buildRequestsChartSvg(filtered, {
        hostWidthPx: options.hostChartWidthPx ?? (options.viewportWidthPx && options.viewportWidthPx < 640 ? Math.min(304, options.viewportWidthPx - 32) : 620),
        metric,
        chartStyle,
        timeRange: filter.timeRange,
        usePatterns: options.usePatterns,
        currency: options.currency,
        tariffs: options.tariffs,
        nowMs: filter.nowMs,
    });
    const leaderboardHtml = buildRequestsLeaderboardHtml(filtered, {
        leaderDim: options.leaderDim,
        lentFilter: filter.lentFilter,
        privacyMasked,
        copyRegister: reg,
    });

    // 5. Filter Toolbar, Lent Filter Pill & Expandable Orchestrator Split
    const lentHtml = filter.lentFilter
        ? `<button type="button" id="clearLentFilterBtn" data-lent-dim="${esc(filter.lentFilter.dim)}" data-lent-handle="${esc(filter.lentFilter.value)}" class="action-btn is-active">${esc(`${tBi('Leaderboard filter: ', '榜单筛选：')}${resolveLentFilterLabel(filter.lentFilter, allRows, { privacyMasked, copyRegister: reg })} ✕`)}</button>`
        : '';

    const statusBtns = ([
        ['all', tBi('All Status', '全部状态')],
        ['anomaly', tBi('Anomalies', '全部异常')],
        ['miss', tBi('Cache Miss', '缓存未命中')],
        ['slow', regCopy(reg, 'Slow First Token (>4s)', 'Slow TTFT (>4s)', '首字偏慢 (>4s)', '慢 TTFT (>4s)')],
        ['retry', tBi('Retried / Failed', '重试与失败')],
        ['compact', regCopy(reg, 'Auto-Compacted', 'Checkpoint', '自动精简记录', 'Checkpoint 压缩')],
    ] as const).map(([fKey, lbl]) =>
        `<button type="button" data-req-f="${fKey}" aria-pressed="${(filter.statusFilter ?? 'all') === fKey ? 'true' : 'false'}" class="action-btn">${esc(lbl)}</button>`,
    ).join('');

    const mainCount = sum.count - sum.orchCount;
    const orchOpen = Boolean(options.orchSplitOpen);
    const orchSplitBtn = `<button type="button" id="toggleOrchSplitBtn" aria-expanded="${orchOpen ? 'true' : 'false'}" class="action-btn tnum">${esc(regCopy(
        reg,
        `Main ${mainCount} · Background ${sum.orchCount} ${orchOpen ? '▴' : '▾'}`,
        `Orchestrator Split: ${mainCount} / ${sum.orchCount} ${orchOpen ? '▴' : '▾'}`,
        `主回复 ${mainCount} · 后台调度 ${sum.orchCount} ${orchOpen ? '▴' : '▾'}`,
        `Orchestrator Split: ${mainCount} / ${sum.orchCount} ${orchOpen ? '▴' : '▾'}`,
    ))}</button>`;

    const orchSplitDrawer = orchOpen
        ? `<div id="reqOrchSplitSlot" class="card-2 req-orch-split-panel tnum">`
            + `<div><strong>${esc(regCopy(reg, 'Main Replies vs Background Routing Split: ', 'Orchestrator Sub-Model Call Split: ', '主对话与后台轻量调度分流明细：', 'Orchestrator Sub-Model Call Split: '))}</strong>`
            + `${esc(tBi(
                `Primary assistant replies: ${mainCount} (${formatCompactTokens(sum.totalTok - sum.orchTok)}) · Background routing calls: ${sum.orchCount} (${formatCompactTokens(sum.orchTok)})`,
                `主对话回复 ${mainCount} 次（${formatCompactTokens(sum.totalTok - sum.orchTok)}） · 后台标题/摘要/路由调度 ${sum.orchCount} 次（${formatCompactTokens(sum.orchTok)}）`,
            ))}</div>`
            + (sum.orchGroups.length > 0
                ? `<div class="req-orch-chips">${sum.orchGroups.map((og) => `<button type="button" data-orch-model="${esc(og.model)}" class="action-btn mono">${esc(og.model)}: <strong>${og.count}</strong> (${esc(formatCompactTokens(og.tok))})</button>`).join('')}</div>`
                : '')
            + `</div>`
        : '<div id="reqOrchSplitSlot"></div>';

    // 6. Virtualized Table (`#req-ledger-heading` focusable anchor + `<= 60` mounted DOM rows)
    const isNarrow = typeof options.viewportWidthPx === 'number' && options.viewportWidthPx > 0 && options.viewportWidthPx < 720;
    const virtual = renderRequestsVirtualRowsHtml(filtered, {
        scrollTopPx: options.scrollTopPx,
        viewportWidthPx: options.viewportWidthPx,
        currency: options.currency,
        privacyMasked,
        copyRegister: reg,
        activeWaterfallRowId: options.activeWaterfallRowId,
        tariffs: options.tariffs,
    });

    const sortCol = filter.sortCol ?? 'time';
    const sortDir = filter.sortDir ?? 'desc';
    const sortHdr = (col: RequestSortColumn, en: string, zh: string): string => {
        const active = sortCol === col;
        const arrow = active ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ' ↕';
        return `<button type="button" data-req-sort="${col}" class="req-sort-btn">${tBiHtml(en, zh)}<span class="tnum">${arrow}</span></button>`;
    };

    const waterfallHelpTip = richTipAttrs({
        key: 'req-waterfall-help',
        title: tBi('5-Stage Timing Breakdown', '单次请求 5 步耗时拆分'),
        body: tBi(
            'Click any request row to inspect Pre-Call Pause & Cache, First-Token Wait, Conserved Thinking/Decode split, and Tool Gap.',
            '点击任意请求行可打开非模态抽屉，查看停顿与缓存、首字等待、守恒思考/正文拆分与工具执行间隔。',
        ),
        focusable: true,
    });

    const readoutText = filtered.length === 0
        ? `0 / ${sum.totalAvailableCount.toLocaleString()}`
        : `${virtual.startIdx + 1}–${virtual.endIdx} / ${filtered.length.toLocaleString()} (${tBi('DOM ', '已挂载 ')}${virtual.mountedDataRows}${tBi(' rows', ' 行')})`;

    return `<section class="req-tab-root" data-requests-tab="v2">`
        + takeawayHtml
        + kpiHtml
        + payloadChipHtml
        + `<div class="req-chart-split">`
        + `<div class="card-2 req-chart-card">`
        + `<div id="reqChartControlsSlot" class="req-chart-controls">`
        + `<div class="btn-seg" role="group" aria-label="${esc(tBi('Trend metric', '趋势指标'))}">${metricButtons}</div>`
        + `<div class="btn-seg" role="group" aria-label="${esc(tBi('Chart style', '图表样式'))}">${styleButtons}</div>`
        + `</div>`
        + `<div id="reqChartSvgHost">${chartSvgHtml}</div>`
        + `</div>`
        + leaderboardHtml
        + `</div>`
        + `<div class="req-toolbar">`
        + `<div class="req-search-export">`
        + `<input id="reqSearchInput" type="search" value="${esc(filter.searchQuery ?? '')}" aria-label="${esc(tBi('Search requests', '搜索请求记录'))}" placeholder="${esc(tBi('Search chat, model, tool, or #ID...', '搜索会话、模型、工具或编号...'))}" />`
        + `<button type="button" id="reqExportCsvBtn" data-action="exportRequestsCsv" class="action-btn">${tBiHtml('Export Full CSV', '导出全量 CSV')}</button>`
        + `</div>`
        + `<div id="reqFilterChipsSlot" class="req-filter-chips">${statusBtns}${lentHtml}${orchSplitBtn}</div>`
        + orchSplitDrawer
        + `</div>`
        + `<div class="card-2 req-ledger-card">`
        + `<div id="req-ledger-heading" tabindex="-1" class="req-ledger-head">`
        + `<span id="reqTableHeading" class="font-semibold">${esc(regCopy(reg, 'Request History (Sortable · Click row for 5-step timing)', 'Virtualized Requests Ledger (Sortable · Non-Modal 5-Stage Waterfall)', '每次模型调用记录（点击列标题排序 · 点击任意行查看 5 步耗时拆分）', '虚拟化调用账本（支持列排序与非模态 5 段瀑布抽屉）'))} <button type="button" class="q-help-btn"${waterfallHelpTip}>?</button></span>`
        + `<span id="reqCountReadout" class="tnum" data-mounted-rows="${virtual.mountedDataRows}" data-total-dom-rows="${virtual.totalDomRows}">${esc(readoutText)}</span>`
        + `</div>`
        + `<div id="requestsVirtualScroller" class="tbl-wrap" role="region" tabindex="0" aria-label="${esc(tBi('Virtualized model requests table', '模型请求虚拟滚动明细表'))}" style="max-height:380px;overflow-y:auto;">`
        + `<table><thead id="reqThead"><tr>`
        + `<th scope="col">${sortHdr('time', 'Time/ID', '时间/编号')}</th>`
        + `<th scope="col">${tBiHtml('Source', '对话来源')}</th>`
        + `<th scope="col" class="vp-hide-aux" data-all="1"${isNarrow ? ' hidden' : ''}>${tBiHtml('Model', '模型')}</th>`
        + `<th scope="col" data-all="1">${sortHdr('tokens', isNarrow ? 'In (All)+Out' : 'Prompt+Out', isNarrow ? '全输入+输出' : '全提示+输出')}</th>`
        + `<th scope="col"${isNarrow ? ' hidden' : ''}>${tBiHtml('Cache', '缓存复用')}</th>`
        + `<th scope="col" class="vp-hide-aux" data-ttft="1"${isNarrow ? ' hidden' : ''}>${sortHdr('ttft', reg === 'plain' ? 'First Tok' : 'TTFT', reg === 'plain' ? '首字响应' : 'TTFT')}</th>`
        + `<th scope="col">${sortHdr('speed', 'Speed', '速度')}</th>`
        + `<th scope="col">${sortHdr('delta', 'Space Δ', '空间增量')}</th>`
        + `<th scope="col">${sortHdr('cost', 'Cost', '花费')}</th>`
        + `<th scope="col">${tBiHtml('Status', '状态')}</th>`
        + `</tr></thead><tbody id="reqListBody">${virtual.tbodyHtml}</tbody></table>`
        + `</div></div>`
        + `</section>`;
}

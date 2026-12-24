// ─── Tab 2: Requests (Virtualized Ledger, 7-Metric Chart & 5-Stage Waterfall) ──
// Pure TypeScript module (zero Node-only fs/os/path or DOM-only globals) so it compiles
// cleanly under BOTH `tsconfig.json` (SSR / Extension Host / Sidecar) and
// `tsconfig.client.json` (`src/client/browser/requests-virtualizer.ts`).

import type { SpeedDisplayMode } from './core/context-display';
import {
    formatCurrencyAmount,
    resolveCurrencyConfig,
    type CurrencyInput,
} from './core/currency';
import type { DisplayIdentity } from './core/display-identity';
import { getLanguage, tBi } from './i18n-core';
import {
    computeMedianNumber,
    esc,
    escapeCsvCell,
    formatFullDateTime,
    fritschCarlsonPath,
    isBufferedTtftDecodeSample,
    richTipAttrs,
    sanitizeDurationMs,
    tBiHtml,
} from './webview-helpers';

export const REQUESTS_SAFE_TOK_CAP = 1_000_000_000_000; // 1e12 overflow guard
export const REQUESTS_VIRTUAL_ROW_HEIGHT_PX = 50;
export const REQUESTS_COMPACT_ROW_HEIGHT_PX = 74;

/** Keep the row height and the scroll projection in lockstep, even in a narrow split view. */
export function requestRowHeight(width?: number | null): number {
    return width && width < 570 ? REQUESTS_COMPACT_ROW_HEIGHT_PX : REQUESTS_VIRTUAL_ROW_HEIGHT_PX;
}
export const REQUESTS_VIRTUAL_WINDOW_ROWS = 36; // + <= 2 spacer rows = <= 38 DOM rows (strictly <= 60)

export type RequestMetricMode = 'tokens' | 'cost' | 'requests' | 'speed' | 'ttft' | 'ctxDelta' | 'cache';
export type RequestChartStyle = 'bar' | 'line' | 'stack';
export type RequestTimeRange = '1h' | 'today' | '24h' | '7d' | '30d' | '90d' | 'all' | 'custom';
export type RequestStatusFilter = 'all' | 'ok' | 'anomaly' | 'miss' | 'slow' | 'retry' | 'failed' | 'retried' | 'compact';
export type RequestSourceSurface = 'app' | 'ide' | 'cli' | 'history';
export type RequestLeaderboardDimension = 'model' | 'agent' | 'tool' | 'workspace';
export type RequestSortColumn = 'time' | 'tokens' | 'ttft' | 'speed' | 'delta' | 'cost' | 'cache' | 'model' | 'session' | 'status';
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
    /** Policy-scoped labels projected by the host. Never used as identities or masked CSV fields. */
    readonly display?: DisplayIdentity;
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
    /** Legacy hint only. A lifetime hint cannot classify the unreported remainder. */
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
    /** Host estimate from contextWindowMetadata.estimatedTokensUsed. */
    readonly contextTokensUsed?: number | null;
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

// One projected identity per session and a small shared dictionary for model names.
// Only opaque request handles and measured fields belong in the per-call tuples.
export interface RequestHistoryTable {
    models: string[];
    tariffs?: RequestModelTariff[];
    sessions: [DisplayIdentity, [
        id: string, model: number, response: number | null, at: number | null,
        input: number, output: number, thinking: number, read: number | null, write: number | null,
        ttft: number | null, stream: number | null, error: boolean | null, retries: number | null, rate?: number | null,
        write5m?: number | null, write1h?: number | null,
    ][]][];
}

export interface RequestRowsIsland {
    rows: RequestLedgerRow[];
    history?: RequestHistoryTable;
    historyState?: 'checking' | 'unavailable';
    speedMetricMode?: SpeedDisplayMode;
}

export function requestHistoryNotice(state: RequestRowsIsland['historyState'], live = 0): string | undefined {
    if (!state) { return; }
    return (state === 'checking' ? tBi('Verifying history…', '正在核验历史…')
        : tBi('History unavailable. Refresh to retry.', '历史暂不可用，请刷新重试。'))
        + (live ? tBi(' Live requests only.', '仅显示实时请求。') : '');
}

/** Decode on both hosts and the client so SSR, filters and exports see the same rows. */
export function decodeRequestRows({ rows, history, historyState }: RequestRowsIsland): RequestLedgerRow[] {
    if (historyState) { return rows.filter(r => r.source !== 'history'); }
    if (!history) { return rows; }
    const result = rows.slice();
    for (const [display, calls] of history.sessions) {
        const { sessionHandle, workspaceHandle } = display;
        for (const [id, model, response, timestampMs, uncachedInput, outputTokens, thinkingTokens, cacheReadTokens,
            cacheCreationTokens, ttftSeconds, streamingSeconds, error, retries, rate, five, hour] of calls) {
            result.push({
                id, callKey: id, source: 'history', display, sessionHandle, sessionId: sessionHandle, workspaceHandle,
                model: history.models[model], responseModel: response == null ? undefined : history.models[response],
                timestampMs, uncachedInput, outputTokens, thinkingTokens, cacheReadTokens, cacheCreationTokens,
                ...(five != null && { cacheCreation5mTokens: five }),
                ...(hour != null && { cacheCreation1hTokens: hour }),
                cacheTelemetryAvailable: cacheReadTokens != null || cacheCreationTokens != null || five != null || hour != null,
                ttftSeconds, streamingSeconds, retries: retries ?? undefined,
                status: error === true ? 'failed' : error === false ? (retries ? 'retried' : 'ok') : undefined,
                tariff: rate == null || !timestampMs || response == null ? null : history.tariffs?.[rate] ?? null,
                isPriceableUnpriced: false,
            });
        }
    }
    return result;
}

export function requestSourceLabel(source?: RequestSourceSurface): string {
    return source === 'history' ? tBi('Local history', '本机历史') : source?.toUpperCase() ?? '';
}

export function recordedScope(rows: readonly RequestLedgerRow[]): string {
    return rows.some(r => r.source === 'history')
        ? tBi('Recorded locally · Includes local history across accounts. Costs are estimates, not charges.',
            '本机已记录 · 含跨账号本机历史，费用为估算，非实际扣费。') : '';
}

export interface RequestFilterState {
    readonly timeRange?: RequestTimeRange;
    readonly customFrom?: string;
    readonly customTo?: string;
    /** An exact, inclusive time interval selected in the chart, within the current range. */
    readonly bucket?: { readonly fromMs: number; readonly toMs: number; readonly selected?: boolean } | null;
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
    readonly slowCount: number;
    readonly ttftCount: number;
    readonly unknownCount: number;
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
    readonly speedSampleCount: number;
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
    readonly e2eSpeedTokPerSec: number | null;
    readonly decodeBufferedInTtft: boolean;
    readonly stages: readonly WaterfallStageBreakdown[];
}

export interface RequestsTabRenderOptions {
    readonly historyNotice?: string;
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
    readonly speedMetricMode?: SpeedDisplayMode;
    readonly usePatterns?: boolean;
    readonly modelOrder?: readonly string[];
    readonly parentBucket?: RequestFilterState['bucket'];
    readonly activeWaterfallRowId?: string | null;
    readonly emptySessionState?: boolean;
    readonly tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    readonly payloadShares?: ReadonlyArray<{
        readonly key: 'tool_results' | 'chat' | 'skills' | 'rules' | 'thinking';
        readonly pct: number;
    }>;
}

const SERIES = [
    { stroke: 'var(--c1)', pat: 'acm-pat-solid', dash: 'none', kind: 'circle' as const, mark: '●' },
    { stroke: 'var(--c2)', pat: 'acm-pat-sage', dash: '6 3', kind: 'square' as const, mark: '■' },
    { stroke: 'var(--c3)', pat: 'acm-pat-hatch45', dash: '2 2', kind: 'triangle' as const, mark: '▲' },
    { stroke: 'var(--c4)', pat: 'acm-pat-bayer', dash: '8 3 2 3', kind: 'diamond' as const, mark: '◆' },
    { stroke: 'var(--c5)', pat: 'acm-pat-cross', dash: '12 3', kind: 'triangle' as const, mark: '▼' },
    { stroke: 'var(--c6)', pat: 'acm-pat-wash', dash: '4 4', kind: 'square' as const, mark: '✚' },
    { stroke: 'var(--ed-unknown)', pat: 'acm-pat-dots', dash: '1 3', kind: 'circle' as const, mark: '★' },
] as const;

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
    return copyRegister === 'technical' ? 'tok/s' : tBi('tok/s', '词元/秒');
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

function endpointPct(numerator: number, denominator: number, decimals: 1 | 2): number {
    if (numerator === 0) { return 0; }
    if (numerator >= denominator) { return 100; }
    const scale = 10 ** decimals;
    return Math.max(1, Math.min(100 * scale - 1, Math.round(numerator / denominator * 100 * scale))) / scale;
}
function formatEndpointPreservingPct(numerator: number, denominator: number, decimals: 1 | 2): string | null {
    return denominator > 0 && Number.isFinite(numerator) && numerator >= 0
        ? endpointPct(numerator, denominator, decimals).toFixed(decimals) + '%' : null;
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

    const text = (Array.isArray(toolNames)
        ? toolNames.join(' ')
        : String(toolNames ?? rawCategory ?? '')).replace(/[_-]/g, ' ');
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

function hasWriteMeasurement(row: RequestLedgerRow): boolean {
    return row.cacheCreationTokens != null || row.cacheCreation5mTokens != null || row.cacheCreation1hTokens != null;
}

export function normalizeRequestTokens(row: RequestLedgerRow): NormalizedRequestTokens {
    const inNew = safeTok(row.uncachedInput);
    const cacheRead = safeTok(row.cacheReadTokens);
    const w5m = safeTok(row.cacheCreation5mTokens);
    const w1h = safeTok(row.cacheCreation1hTokens);
    // Unclassified cache creation contributes to volume and reuse. It cannot
    // establish a write tariff or a corresponding uncached list price.
    const totalWrite = Math.max(safeTok(row.cacheCreationTokens), w5m + w1h);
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
    return nt.totalPrompt > 0 && (nt.cacheRead > 0 || nt.totalWrite > 0 || row.cacheTelemetryAvailable === true);
}

export function computeRequestCacheSharePct(row: RequestLedgerRow, nt = normalizeRequestTokens(row)): number | null {
    return isRequestCacheEligible(row, nt) ? endpointPct(nt.cacheRead, nt.totalPrompt, 2) : null;
}

export function resolveRequestRowCost(
    row: RequestLedgerRow,
    tariffs?: Readonly<Record<string, RequestModelTariff | null>>,
): ResolvedRequestCost {
    const nt = normalizeRequestTokens(row);
    if (!nt.hasAnyEvidence || (row.source === 'history' && !row.tariff)) {
        return { costWithCacheUsd: null, costWithoutCacheUsd: null, reason: 'no_evidence' };
    }
    if (typeof row.costUsdWithCache === 'number' && Number.isFinite(row.costUsdWithCache) && row.costUsdWithCache >= 0) {
        const list = typeof row.costUsdWithoutCache === 'number' && Number.isFinite(row.costUsdWithoutCache) && row.costUsdWithoutCache >= 0
            ? row.costUsdWithoutCache
            : row.costUsdWithCache;
        return { costWithCacheUsd: row.costUsdWithCache, costWithoutCacheUsd: list, reason: 'priced' };
    }
    if (!nt.inNew && !nt.cacheRead && !nt.effectiveOut && !nt.w5m && !nt.w1h) {
        return { costWithCacheUsd: null, costWithoutCacheUsd: null, reason: 'no_evidence' };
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
    const write5mUsd = resolvedTariff.cacheWrite5mUsd;
    const write1hUsd = resolvedTariff.cacheWrite1hUsd;
    if ((nt.w5m && write5mUsd == null) || (nt.w1h && write1hUsd == null)) {
        return { costWithCacheUsd: null, costWithoutCacheUsd: null, reason: 'unpriced' };
    }
    const thinkUsd = typeof resolvedTariff.thinkingUsd === 'number' ? resolvedTariff.thinkingUsd : resolvedTariff.outUsd;

    const outCostPer1M = nt.responseOut * resolvedTariff.outUsd + nt.thinking * thinkUsd;
    const costWithCacheUsd = (
        nt.inNew * resolvedTariff.inUsd
        + nt.cacheRead * readUsd
        + nt.w5m * (write5mUsd ?? 0)
        + nt.w1h * (write1hUsd ?? 0)
        + outCostPer1M
    ) / 1_000_000;
    const costWithoutCacheUsd = (
        (nt.inNew + nt.cacheRead + nt.w5m + nt.w1h) * resolvedTariff.inUsd
        + outCostPer1M
    ) / 1_000_000;

    return {
        costWithCacheUsd: Number.isFinite(costWithCacheUsd) ? costWithCacheUsd : null,
        costWithoutCacheUsd: Number.isFinite(costWithoutCacheUsd) ? costWithoutCacheUsd : null,
        reason: Number.isFinite(costWithCacheUsd) ? 'priced' : 'unpriced',
    };
}

interface RequestSpeedInfo {
    readonly speed: number | null;
    readonly decodeSpeed: number | null;
    readonly e2eSpeed: number | null;
    readonly buffered: boolean;
}

/** Shared sampled speed calculation across ledger, chart, ranking, exports and waterfall drawer.
 * Excludes pre-TTFT server-buffered bursts from decode mode while keeping E2E throughput valid. */
function requestSpeedInfo(
    row: RequestLedgerRow,
    nt = normalizeRequestTokens(row),
    speedMetricMode: SpeedDisplayMode = 'decode',
): RequestSpeedInfo {
    const streamMs = sanitizeDurationMs(row.streamingSeconds);
    const ttftMs = sanitizeDurationMs(row.ttftSeconds);
    const output = nt.outTotal || nt.thinking;
    const streamSec = streamMs !== null && streamMs > 0 ? streamMs / 1000 : null;
    const ttftSec = ttftMs !== null && ttftMs > 0 ? ttftMs / 1000 : null;
    const buffered = output >= 20 && streamSec !== null && ttftSec !== null
        && isBufferedTtftDecodeSample(output, streamSec, ttftSec);
    const decodeSpeed = streamMs !== null && streamMs >= 300 && output >= 20 && !buffered
        ? Math.round((output / (streamMs / 1000)) * 10) / 10
        : null;
    const totalMs = ttftMs !== null && ttftMs > 0 && streamMs !== null && streamMs > 0 && Number.isSafeInteger(ttftMs + streamMs)
        ? ttftMs + streamMs
        : null;
    const e2eSpeed = totalMs !== null && totalMs >= 300 && output >= 20
        ? Math.round((output / (totalMs / 1000)) * 10) / 10
        : null;
    return {
        speed: speedMetricMode === 'e2e' ? e2eSpeed : decodeSpeed,
        decodeSpeed,
        e2eSpeed,
        buffered,
    };
}

/** This is the same sampled streaming/E2E speed in the ledger, chart, exports and drawer.
 * Avoid constructing five localized timing cards in a comparator or on every scroll. */
function requestSpeed(
    row: RequestLedgerRow,
    nt = normalizeRequestTokens(row),
    speedMetricMode: SpeedDisplayMode = 'decode',
): number | null {
    return requestSpeedInfo(row, nt, speedMetricMode).speed;
}

/** Five stages share one measured timeline. Invalid durations remain null, never synthetic zeroes. */
export function computeRequestWaterfall(
    row: RequestLedgerRow,
    options?: {
        copyRegister?: CopyRegisterMode;
        privacyMasked?: boolean;
        currency?: CurrencyInput;
        speedMetricMode?: SpeedDisplayMode;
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
        const ratio = Math.min(1, nt.thinking / effectiveOutputTotal);
        thinkingMsEst = Math.round(totalStreamingMs * ratio);
        decodeMsEst = totalStreamingMs - thinkingMsEst;
    }

    const speedInfo = requestSpeedInfo(row, nt, options?.speedMetricMode);
    const decodeSpeedTokPerSec = speedInfo.decodeSpeed;
    const e2eSpeedTokPerSec = speedInfo.e2eSpeed;
    const decodeBufferedInTtft = speedInfo.buffered;

    const subtotal = (ttftMs ?? 0) + (totalStreamingMs ?? 0);
    const measured = ttftMs !== null && totalStreamingMs !== null && Number.isSafeInteger(subtotal);
    const timingProvenance = measured ? 'measured' : ttftMs === null && totalStreamingMs === null ? 'unavailable' : 'lower_bound';
    const activeCallDurationMs = measured ? subtotal : null;
    const lowerBoundDurationMs = timingProvenance === 'lower_bound' && Number.isSafeInteger(subtotal) ? subtotal : null;

    // Use one linear scale for all reported stages, including the pre-call gap.
    // A missing stage contributes no painted length. Active time excludes both gaps.
    const timeline = (idleMs ?? 0) + subtotal + (toolGapMs ?? 0);
    const pct = (ms: number | null) => ms && Number.isSafeInteger(timeline) ? ms / timeline * 100 : 0;

    const fmtStageMs = (ms: number | null) => ms === null
        ? tBi('Unavailable', '不可用') : `${(ms / 1000).toFixed(3)}s (${ms.toLocaleString()} ms)`;

    const cacheEligible = isRequestCacheEligible(row, nt);
    const hitStr = cacheEligible ? formatEndpointPreservingPct(nt.cacheRead, nt.totalPrompt, 2)! : tBi('Unreported', '未上报');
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
        ? tBi('Cache data unavailable', '缺少缓存记录')
        : (nt.totalWrite > 0 && nt.cacheRead === 0)
            ? `${cacheFinancialNote || tBi('Cache write warm-up', '缓存写入预热')} (${formatCompactTokens(nt.totalWrite)})`
            : `${tBi('Reused', '上文复用')} ${hitStr} (${formatCompactTokens(nt.cacheRead)} / ${tBi('new', '新增')} ${formatCompactTokens(nt.inNew)})${cacheFinancialNote ? ` · ${cacheFinancialNote}` : ''}`;

    const unit = formatSpeedUnitLabel(reg);
    const toolsText = row.source === 'history' ? '—' : privacyMasked
        ? tBi('[Masked]', '[已打码]')
        : ((row.toolNames && row.toolNames.length > 0) ? row.toolNames.join(', ') : tBi('None', '无'));

    let start = 0;
    const stages: WaterfallStageBreakdown[] = ([
        {
            key: 'idle_cache',
            label: regCopy(reg, 'Pause and cache reuse', 'Idle gap & cache', '请求前停顿与缓存复用', 'Idle gap & cache'),
            durationMs: idleMs,
            colorCss: !cacheEligible ? 'var(--ed-unknown)' : nt.cacheRead ? 'var(--ed-good)' : 'var(--ed-warn)',
            detailText: stage1Detail,
            gapUnavailableReason,
        },
        {
            key: 'ttft',
            label: regCopy(reg, 'Wait for first output', 'TTFT', '等待首次输出', 'TTFT (首字延迟)'),
            durationMs: ttftMs,
            colorCss: isSlowWait(ttftMs) ? 'var(--ed-warn)' : 'var(--ed-bar)',
            detailText: ttftMs === null
                ? tBi('No timing recorded', '缺少计时')
                : decodeBufferedInTtft
                    ? tBi('Wait to first output (may include pre-TTFT buffered generation)', '等待首次输出（可能含首字前缓冲生成）')
                    : tBi('From sending the request to the first output', '从发出请求到首次输出'),
        },
        {
            key: 'thinking_est',
            label: regCopy(reg, 'Thinking (est.)', 'Thinking (proportional)', '思考（估算）', 'Thinking（按词元估算）'),
            durationMs: thinkingMsEst,
            colorCss: 'var(--c3)',
            detailText: thinkingMsEst === null
                ? tBi('No output timing', '缺少输出时长')
                : `${nt.thinking.toLocaleString()} ${tBi('thinking tokens (time split by token share)', '个思考词元，按词元占比分摊输出时长')}`,
            provenanceBadge: tBi('~Est. split', '~比例估算'),
            isSolidNode: false,
        },
        {
            key: 'decode_est',
            label: regCopy(reg, 'Reply (est.)', 'Decode (est.)', '正文输出（估算）', 'Decode（估算）'),
            durationMs: decodeMsEst,
            colorCss: 'var(--c2)',
            detailText: decodeMsEst === null
                ? tBi('No output timing', '缺少输出时长')
                : decodeBufferedInTtft
                    ? `${effectiveOutputTotal.toLocaleString()} ${tBi('output tokens', '输出词元')} · ${tBi('Pre-TTFT buffered (decode unmeasured)', '首字前缓冲，无法单测解码')}${e2eSpeedTokPerSec !== null ? ` · ${tBi('E2E', '端到端')} ${e2eSpeedTokPerSec.toFixed(1)} ${unit}` : ''}`
                    : `${effectiveOutputTotal.toLocaleString()} ${tBi('output tokens', '输出词元')} · ${decodeSpeedTokPerSec !== null ? `${decodeSpeedTokPerSec.toFixed(1)} ${unit}` : '—'}`,
            provenanceBadge: tBi('~Est. split', '~比例估算'),
        },
        {
            key: 'tool_gap_est',
            label: regCopy(reg, 'Tool gap (est.)', 'Tool gap (est.)', '工具调用间隔（估算）', 'Tool gap（日志估算）'),
            durationMs: toolGapMs,
            colorCss: 'var(--c5)',
            detailText: `${tBi('Tools: ', '调用工具：')}${toolsText}`,
            provenanceBadge: tBi('~Transcript gap est.', '~本地日志估算'),
            isSolidNode: false,
        },
    ] as const).map((stage, i) => {
        const barStartPct = start;
        const barWidthPct = pct(stage.durationMs);
        start += barWidthPct;
        return {
            durationText: !i && isConcurrentOverlap
                ? regCopy(reg, 'Calls overlap', 'concurrent_overlap', '请求有重叠', '并发重叠') : fmtStageMs(stage.durationMs),
            stageIndex: (i + 1) as WaterfallStageBreakdown['stageIndex'], barStartPct, barWidthPct, isSolidNode: true,
            gapUnavailableReason: null, provenanceBadge: tBi('Exact', '精确'), ...stage,
        };
    });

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
        e2eSpeedTokPerSec,
        decodeBufferedInTtft,
        stages,
    };
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

function requestTimestamp(row: RequestLedgerRow, nowMs: number): number | null {
    const ms = row.timestampMs ?? (row.timestampIso ? Date.parse(row.timestampIso) : NaN);
    if (Number.isFinite(ms) && ms > 0 && ms <= 8.64e15) { return ms; }
    if (row.source === 'history') { return null; }
    return typeof row.ageMin === 'number' && Number.isFinite(row.ageMin) && row.ageMin >= 0
        && row.ageMin * MINUTE_MS <= nowMs ? Math.round(nowMs - row.ageMin * MINUTE_MS) : null;
}

function requestTimeLabel(row: RequestLedgerRow): string {
    if (row.timestampLabel) { return row.timestampLabel; }
    const ts = requestTimestamp(row, 0);
    if (!ts) { return row.source === 'history' ? tBi('Undated', '时间未知') : '—'; }
    return formatFullDateTime(new Date(ts).toISOString(), { escapeInvalid: false });
}

function localDay(value?: string, end = false): number | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) { return null; }
    const d = new Date(`${value}T00:00:00`);
    if (!Number.isFinite(d.getTime()) || d.getDate() !== Number(value.slice(-2))) { return null; }
    // Move by calendar day, not 24h (DST).
    if (end) { d.setDate(d.getDate() + 1); }
    return d.getTime() - (end ? 1 : 0);
}

function requestBounds(filter: RequestFilterState, nowMs: number): {
    from: number | null;
    to: number | null;
} {
    const range = filter.timeRange ?? 'all';
    let from: number | null = null;
    let to: number | null = null;
    if (range === 'custom') {
        from = localDay(filter.customFrom);
        to = localDay(filter.customTo, true);
    } else if (range !== 'all') {
        const d = new Date(nowMs);
        from = range === '1h' ? nowMs - 60 * MINUTE_MS : range === '24h' ? nowMs - DAY_MS
            : new Date(d.getFullYear(), d.getMonth(), d.getDate() - ({ today: 0, '7d': 6, '30d': 29, '90d': 89 })[range]).getTime();
        to = nowMs;
    }
    if (filter.bucket) {
        from = Math.max(from ?? -Infinity, filter.bucket.fromMs);
        to = Math.min(to ?? Infinity, filter.bucket.toMs);
    }
    return { from, to };
}

export function resolveSessionOpaqueHandle(row: RequestLedgerRow, sessionHandleMap?: ReadonlyMap<string, string>): string {
    return row.display?.sessionHandle || row.sessionHandle?.trim() || (row.sessionId && sessionHandleMap?.get(row.sessionId)) || 's:0';
}

export function resolveWorkspaceOpaqueHandle(row: RequestLedgerRow, wsHandleMap?: ReadonlyMap<string, string>): string {
    return row.display?.workspaceHandle || row.workspaceHandle?.trim() || (row.workspace && wsHandleMap?.get(row.workspace)) || 'w:0';
}

function sessionLabel(row: RequestLedgerRow, masked: boolean): string {
    if (row.display?.sessionLabel) { return row.display.sessionLabel; }
    if (!masked && (row.sessionTitle?.trim() || row.sessionAlias?.trim())) {
        return row.sessionTitle?.trim() || row.sessionAlias!.trim();
    }
    const handle = resolveSessionOpaqueHandle(row);
    const suffix = handle === 's:0' ? '' : ` #${handle.slice(2, 8)}`;
    return `${getLanguage() === 'zh' ? '会话' : 'Session'}${suffix}`;
}

function workspaceLabel(row: RequestLedgerRow, masked: boolean): string {
    if (row.display?.workspaceLabel) { return row.display.workspaceLabel; }
    const handle = resolveWorkspaceOpaqueHandle(row);
    if (masked && handle !== 'w:0') {
        return `${tBi('Project', '项目')} #${handle.slice(2, 8)}`;
    }
    if (!row.workspace || masked) { return tBi('No project', '无项目'); }
    const path = row.workspace.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || row.workspace;
    try { return decodeURIComponent(path); } catch { return path; }
}

/** Normalize option keys once, before filtering. A filtered subset must never renumber a
 * session or project. The host supplies opaque handles; local test/legacy rows may lack them. */
export function prepareRequestLedgerRows(rows: readonly RequestLedgerRow[], masked: boolean): readonly RequestLedgerRow[] {
    const sessions = new Map<string, string>();
    const projects = new Map<string, string>();
    const used = new Set<string>();
    for (const r of rows) {
        if (r.sessionHandle) {
            used.add(r.sessionHandle);
            if (r.sessionId) { sessions.set(r.sessionId, r.sessionHandle); }
        }
        if (r.workspaceHandle) {
            used.add(r.workspaceHandle);
            if (r.workspace) { projects.set(r.workspace, r.workspaceHandle); }
        }
    }
    const handle = (map: Map<string, string>, prefix: string, raw?: string): string => {
        if (!raw) { return `${prefix}:0`; }
        const prev = map.get(raw);
        if (prev) { return prev; }
        let i = map.size + 1;
        while (used.has(`${prefix}:${i}`)) { i++; }
        const value = `${prefix}:${i}`;
        map.set(raw, value);
        used.add(value);
        return value;
    };
    return rows.map(r => {
        const sessionHandle = r.display?.sessionHandle || r.sessionHandle || handle(sessions, 's', r.sessionId);
        const workspaceHandle = r.display?.workspaceHandle || r.workspaceHandle || handle(projects, 'w', r.workspace);
        if (masked) {
            // Neither a text search nor any export should be able to recover hidden strings.
            const toolCategory = r.toolCategory || (r.toolNames?.length
                ? classifyRequestToolCategory(undefined, r.toolNames) : undefined);
            const alias = sessionLabel({ ...r, display: undefined, sessionHandle }, true);
            return {
                ...r, sessionHandle, workspaceHandle, sessionId: sessionHandle,
                sessionTitle: alias, sessionAlias: alias, workspace: workspaceHandle === 'w:0'
                    ? undefined : `<workspace-${workspaceHandle.replace(/^w:/, '')}>`,
                toolNames: undefined, toolCategory, branchId: undefined,
            };
        }
        return r.sessionHandle === sessionHandle && r.workspaceHandle === workspaceHandle
            ? r : { ...r, sessionHandle, workspaceHandle };
    });
}

function requestToolKey(row: RequestLedgerRow): string {
    return row.toolCategory || row.toolNames?.length
        ? classifyRequestToolCategory(row.toolCategory, row.toolNames) : 'none';
}

function deltaValue(row: RequestLedgerRow): number | null {
    return typeof row.contextDeltaTokens === 'number' && Number.isFinite(row.contextDeltaTokens)
        ? row.contextDeltaTokens : null;
}

function deltaText(value: number | null): string {
    return value === null ? '—' : `≈${value > 0 ? '+' : value < 0 ? '−' : ''}${formatCompactTokens(Math.abs(value))}`;
}

export function requestStatus(row: RequestLedgerRow) {
    if (row.source === 'history') { return row.status ?? 'unknown'; }
    return row.status === 'failed' ? 'failed' : row.status === 'retried' || (row.retries ?? 0) > 0 ? 'retried' : 'ok';
}

function isSlowWait(ms: number | null): boolean {
    return ms !== null && ms > 4000;
}

function failedOrRetried(row: RequestLedgerRow): boolean {
    const status = requestStatus(row);
    return status === 'failed' || status === 'retried' || (row.retries ?? 0) > 0;
}

function matchesStatus(row: RequestLedgerRow, status: RequestStatusFilter): boolean {
    if (status === 'all') { return true; }
    if (status === 'compact') { return Boolean(row.compacted); }
    if (status === 'ok' || status === 'retried' || status === 'failed') { return requestStatus(row) === status; }
    const retry = failedOrRetried(row);
    if (status === 'retry') { return retry; }
    const slow = isSlowWait(sanitizeDurationMs(row.ttftSeconds));
    if (status === 'slow') { return slow; }
    const nt = normalizeRequestTokens(row);
    const miss = isRequestCacheEligible(row, nt) && nt.cacheRead === 0;
    return status === 'miss' ? miss : retry || slow || miss;
}

export function filterAndSortRequests(
    rows: readonly RequestLedgerRow[],
    filter: RequestFilterState = {},
    tariffs?: Readonly<Record<string, RequestModelTariff | null>>,
    speedMetricMode: SpeedDisplayMode = 'decode',
): RequestLedgerRow[] {
    const now = typeof filter.nowMs === 'number' && Number.isFinite(filter.nowMs) ? filter.nowMs : Date.now();
    const { from, to } = requestBounds(filter, now);
    const query = filter.searchQuery?.trim().toLocaleLowerCase() || '';
    const { sourceFilter, workspaceFilter, sessionFilter, modelFilter, lentFilter } = filter;
    const byResponse = modelFilter && modelFilter !== 'all' && !rows.some(r => r.model === modelFilter);
    const normalized = rows.some(r => !r.sessionHandle || !r.workspaceHandle) ? prepareRequestLedgerRows(rows, false) : rows;
    const matched = normalized.filter(row => {
        if (from !== null || to !== null || (row.source === 'history' && filter.timeRange === 'custom')) {
            const ts = requestTimestamp(row, now);
            if (ts === null || (from !== null && ts < from) || (to !== null && ts > to)) { return false; }
        }
        if (sourceFilter && sourceFilter !== 'all' && row.source !== sourceFilter) { return false; }
        if (workspaceFilter && workspaceFilter !== 'all' && row.workspaceHandle !== workspaceFilter && row.workspace !== workspaceFilter) { return false; }
        if (sessionFilter && sessionFilter !== 'all' && row.sessionHandle !== sessionFilter && row.sessionId !== sessionFilter) { return false; }
        if (modelFilter && modelFilter !== 'all' && row.model !== modelFilter && (!byResponse || row.responseModel !== modelFilter)) { return false; }
        if (!matchesStatus(row, filter.statusFilter ?? 'all')) { return false; }
        if (lentFilter) {
            const { dim, value } = lentFilter;
            if (dim === 'model' && row.model !== value) { return false; }
            if (dim === 'agent' && row.sessionHandle !== value && row.sessionId !== value) { return false; }
            if (dim === 'workspace' && row.workspaceHandle !== value) { return false; }
            if (dim === 'tool' && requestToolKey(row) !== value) { return false; }
        }
        if (!query) { return true; }
        // History is searchable only by the projected labels and public call metadata.
        const fields = row.source === 'history'
            ? [row.display?.sessionLabel, row.display?.workspaceAttributed ? row.display.workspaceLabel : '']
            : [sessionLabel(row, false), row.sessionAlias, row.workspace, workspaceLabel(row, false),
                row.errorCode, ...(row.toolNames ?? [])];
        return [row.id, row.model, row.responseModel, row.source, ...fields].join(' ').toLocaleLowerCase().includes(query);
    });

    const dir = filter.sortDir === 'asc' ? 1 : -1;
    const value = (row: RequestLedgerRow): number | string | null => {
        switch (filter.sortCol ?? 'time') {
            case 'time': return requestTimestamp(row, now);
            case 'tokens': return normalizeRequestTokens(row).wholeTokens;
            case 'ttft': return sanitizeDurationMs(row.ttftSeconds);
            case 'speed': return requestSpeed(row, undefined, speedMetricMode);
            case 'delta': return deltaValue(row);
            case 'cost': return resolveRequestRowCost(row, tariffs).costWithCacheUsd;
            case 'cache': return computeRequestCacheSharePct(row);
            case 'model': return row.model;
            case 'session': return sessionLabel(row, false);
            case 'status': return { ok: 0, retried: 1, failed: 2, unknown: null }[requestStatus(row)];
        }
    };
    // Compute each sort key once. Keep unknowns at the end in either direction.
    return matched.map(row => ({ row, key: value(row) })).sort(({ key: a }, { key: b }) => {
        if (a === b) { return 0; }
        if (a === null || b === null) { return a === null ? 1 : -1; }
        return dir * (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)));
    }).map(item => item.row);
}

export function summarizeFilteredRequests(
    filtered: readonly RequestLedgerRow[],
    totalAvailableCount = filtered.length,
    tariffs?: Readonly<Record<string, RequestModelTariff | null>>,
    speedMetricMode: SpeedDisplayMode = 'decode',
): FilteredRequestsSummary {
    let totalTok = 0;
    let inNewTok = 0;
    let outTok = 0;
    let cacheReadTok = 0;
    let cacheWriteTok = 0;
    let failCount = 0;
    let retryCount = 0;
    let missCount = 0;
    let slowCount = 0;
    let unknownCount = 0;
    let anomalyCount = 0;
    let orchCount = 0;
    let orchTok = 0;
    const orchMap = new Map<string, { count: number; tok: number }>();

    let sumCostWithCache = 0;
    let sumCostWithoutCache = 0;
    let hasPricedCache = false;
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

        const status = requestStatus(row);
        if (status === 'failed') { failCount++; }
        if (status === 'retried') { retryCount++; }
        if (status === 'unknown') { unknownCount++; }

        const cacheEligible = isRequestCacheEligible(row, nt);
        const isMiss = cacheEligible && nt.cacheRead === 0;
        if (isMiss) { missCount += 1; }
        if (cacheEligible) {
            eligiblePromptSum += nt.totalPrompt;
            eligibleCacheReadSum += nt.cacheRead;
        }

        const ttftMs = sanitizeDurationMs(row.ttftSeconds);
        const isSlow = isSlowWait(ttftMs);
        if (isSlow) { slowCount++; }
        if (ttftMs !== null) {
            ttftsSec.push(ttftMs / 1000);
        }
        if (isSlow || isMiss || failedOrRetried(row)) {
            anomalyCount += 1;
        }

        const speed = requestSpeed(row, nt, speedMetricMode);
        if (speed !== null) { speeds.push(speed); }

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
            hasPricedCache ||= nt.cacheRead > 0 || nt.w5m > 0 || nt.w1h > 0;
            sumCostWithCache += costInfo.costWithCacheUsd;
            sumCostWithoutCache += costInfo.costWithoutCacheUsd ?? costInfo.costWithCacheUsd;
        }
    }

    const noEvidenceOnly = pricedCount === 0 && unpricedCount === 0 && noEvidenceCount > 0;
    const pricedSpendUsd = pricedCount || !filtered.length ? sumCostWithCache : null;
    const uncachedListSpendUsd = pricedCount || !filtered.length ? sumCostWithoutCache : null;

    let netSavePct: number | null = null;
    if (hasPricedCache && sumCostWithoutCache > 1e-12) {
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
        missCount, slowCount, unknownCount, ttftCount: ttftsSec.length,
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
        speedSampleCount: speeds.length,
        medSpeed: computeMedianNumber(speeds),
        medTtftSec: computeMedianNumber(ttftsSec),
    };
}

type RequestChartOptions = Pick<RequestsTabRenderOptions,
    'metric' | 'chartStyle' | 'usePatterns' | 'currency' | 'tariffs' | 'copyRegister' | 'speedMetricMode' | 'emptySessionState' | 'modelOrder' | 'parentBucket'> & RequestFilterState & {
    readonly hostWidthPx?: number | null;
};

function metricLabel(metric: RequestMetricMode, reg: CopyRegisterMode = 'plain', speedMetricMode: SpeedDisplayMode = 'decode'): string {
    switch (metric) {
        case 'tokens': return regCopy(reg, 'Tokens', 'Tokens', '词元', 'Tokens');
        case 'cost': return tBi('Est. cost', '估算费用');
        case 'requests': return tBi('Requests', '请求数');
        case 'speed': return speedMetricMode === 'e2e' ? tBi('E2E speed', '端到端速度') : tBi('Speed', '速度');
        case 'ttft': return regCopy(reg, 'First output', 'TTFT', '首次输出', 'TTFT');
        case 'ctxDelta': return regCopy(reg, 'Context change (est.)', 'Est. ctx Δ', '上下文变化估算', '上下文 Δ 估算');
        case 'cache': return tBi('Cache reuse', '缓存复用');
    }
}

function isMedian(metric: RequestMetricMode): boolean {
    return metric === 'speed' || metric === 'ttft' || metric === 'cache' || metric === 'ctxDelta';
}

function metricValue(
    rows: readonly RequestLedgerRow[], metric: RequestMetricMode, tariffs?: RequestsTabRenderOptions['tariffs'],
    speedMetricMode: SpeedDisplayMode = 'decode',
): number | null {
    if (!rows.length) { return null; }
    if (metric === 'requests') { return rows.length; }
    if (metric === 'tokens') { return rows.reduce((n, r) => n + normalizeRequestTokens(r).wholeTokens, 0); }
    if (metric === 'cost') {
        let subtotal: number | null = null;
        for (const r of rows) {
            const cost = resolveRequestRowCost(r, tariffs).costWithCacheUsd;
            if (cost !== null) { subtotal = (subtotal ?? 0) + cost; }
        }
        return subtotal;
    }
    const values: number[] = [];
    for (const r of rows) {
        const value = metricSample(r, metric, speedMetricMode);
        if (value !== null) { values.push(value); }
    }
    return computeMedianNumber(values);
}

function metricSample(
    r: RequestLedgerRow, metric: RequestMetricMode, speedMetricMode: SpeedDisplayMode = 'decode',
): number | null {
    if (metric === 'speed') { return requestSpeed(r, undefined, speedMetricMode); }
    if (metric === 'ctxDelta') { return deltaValue(r); }
    if (metric === 'cache') { return computeRequestCacheSharePct(r); }
    const ms = sanitizeDurationMs(r.ttftSeconds);
    return ms === null ? null : ms / 1000;
}

function metricDisplay(
    value: number | null, metric: RequestMetricMode, currency?: CurrencyInput, precise = false,
): string {
    if (value === null) { return '—'; }
    switch (metric) {
        case 'requests': return value.toLocaleString();
        case 'tokens': return precise ? value.toLocaleString() : formatCompactTokens(value);
        case 'ctxDelta': return precise ? `≈${value.toLocaleString()}` : deltaText(value);
        case 'ttft': return `${value > 0 && value < 0.01 ? '<0.01' : value.toFixed(value > 4 && value < 4.005 ? 3 : 2)}s`;
        case 'cache': return `${value.toFixed(2)}%`;
        case 'speed': return value.toFixed(1);
        case 'cost': return formatCurrencyAmount(value, currency, { mode: 'call', microStyle: 'precise' });
    }
}

function byVolume(rows: readonly RequestLedgerRow[]): string[] {
    const totals = new Map<string, number>();
    for (const r of rows) { totals.set(r.model, (totals.get(r.model) || 0) + normalizeRequestTokens(r).wholeTokens); }
    return [...totals.keys()].sort((a, b) => totals.get(b)! - totals.get(a)! || a.localeCompare(b));
}

function groupRows(rows: readonly RequestLedgerRow[], key: (row: RequestLedgerRow) => string): Map<string, RequestLedgerRow[]> {
    const groups = new Map<string, RequestLedgerRow[]>();
    for (const row of rows) {
        const k = key(row);
        const g = groups.get(k);
        if (g) { g.push(row); } else { groups.set(k, [row]); }
    }
    return groups;
}

function timeText(ms: number, span: number, long = false): string {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    const day = `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}` + (span < 10 * MINUTE_MS ? `:${pad(d.getSeconds())}` : '');
    if (long) { return `${day} ${time}`; }
    return span >= 2 * DAY_MS ? day : time;
}

function intervalText(from: number, to: number): string {
    const span = to - from;
    const start = timeText(from, span, true);
    const end = timeText(to, span, true);
    return start === end ? start : `${start} – ${start.slice(0, 5) === end.slice(0, 5) ? end.slice(6) : end}`;
}

/** Match the chart, legend and ranking to the unfiltered ledger, never the visible rank. */
function modelColor(name: string, order: readonly string[], patterns = false, rest = false) {
    const slot = rest ? 6 : Math.max(0, order.indexOf(name)) % 7;
    const color = SERIES[slot];
    // The seventh series uses the neutral B35 mark normally, but its SVG dots use c7.
    return patterns && slot === 6 ? { ...color, stroke: 'var(--c7)' } : color;
}

interface TimeBucket {
    from: number;
    to: number;
    rows: RequestLedgerRow[];
    label: string;
}

/** Use inclusive endpoints, including empty periods. Keep a selected interval intact
 * when resizing, polling or drilling into a date supplied by Overview. */
function timeBuckets(rows: readonly RequestLedgerRow[], width: number, opts: RequestChartOptions): TimeBucket[] {
    const now = opts.nowMs ?? Date.now();
    const pick = opts.bucket?.selected ? opts.bucket : null;
    const bucket = pick ? opts.parentBucket : opts.bucket;
    const bounds = requestBounds({ ...opts, bucket }, now);
    const dated: { row: RequestLedgerRow; ts: number }[] = [];
    let first = Infinity, last = -Infinity;
    for (const row of rows) {
        const ts = requestTimestamp(row, now);
        if (ts === null) { continue; }
        dated.push({ row, ts });
        first = Math.min(first, ts);
        last = Math.max(last, ts);
    }
    if (!dated.length) { return []; }
    const from = Math.min(first, bounds.from ?? first);
    const to = Math.max(last, bounds.to ?? last);
    const span = Math.max(1, to - from + 1);
    const target = Math.min(16, Math.floor((width - 55) / 38));
    const starts: number[] = [];
    const week = opts.timeRange === '7d' && !bucket;
    const seconds = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800,
        21600, 43200, 86400, 172800, 604800, 1209600, 2592000].find(s => s * 1000 * target >= span);
    const step = week ? DAY_MS : seconds ? seconds * 1000 : Math.ceil(span / target);
    for (let start = from; start <= to;) {
        if (!pick || start < pick.fromMs || start > pick.toMs) { starts.push(start); }
        if (week) {
            const date = new Date(start);
            start = date.setDate(date.getDate() + 1);
        } else { start += step; }
    }
    if (pick) {
        starts.push(pick.fromMs);
        if (pick.toMs < to && !starts.includes(pick.toMs + 1)) { starts.push(pick.toMs + 1); }
        starts.sort((a, b) => a - b);
    }
    const buckets: TimeBucket[] = starts.map((start, i) => ({
        from: start, to: start === pick?.fromMs ? pick.toMs : i + 1 < starts.length ? starts[i + 1] - 1 : to,
        label: step >= DAY_MS ? timeText(start, 2 * DAY_MS) : timeText(start, step * 2, span > DAY_MS),
        rows: [],
    }));
    for (const { row, ts } of dated) { buckets.find(b => ts <= b.to)?.rows.push(row); }
    return buckets;
}

function chartSeries(models: readonly string[]): Array<{ name: string; rest: boolean }> {
    const grouped = models.length > SERIES.length;
    const names = grouped ? models.slice(0, SERIES.length - 1) : models;
    const series = names.map(name => ({ name, rest: false }));
    if (grouped) { series.push({ name: tBi('Others', '其他模型'), rest: true }); }
    return series;
}

/** Additive bars can show totals or stack all models (including the tail).
 * Non-additive bars show the overall median with a per-model tick. Missing samples are gaps. */
export function buildRequestsChartSvg(
    filtered: readonly RequestLedgerRow[], options: RequestChartOptions = {},
): string {
    const metric = options.metric ?? 'tokens';
    const chartStyle = options.chartStyle ?? 'bar';
    const W = Math.round(Math.max(260, Math.min(1800, options.hostWidthPx || 700)));
    const H = W < 440 ? 155 : 190;
    const left = metric === 'cost' ? 68 : 48;
    const right = 12;
    const top = 20;
    const bottom = H - 24;
    const label = metricLabel(metric, options.copyRegister);
    const empty = (msg: string) => {
        const active = options.bucket;
        return esc(msg) + (active?.selected
            ? ` <button type="button" aria-pressed="true" data-req-bucket="0" data-req-count="${filtered.length}" data-req-from="${active.fromMs}" data-req-to="${active.toMs}">${tBiHtml('Clear interval', '撤销时段')}</button>` : '');
    };
    if (!filtered.length) {
        return empty(options.emptySessionState ? tBi('No activity yet', '暂无请求趋势') : tBi('No matches', '没有匹配的请求'));
    }

    const buckets = timeBuckets(filtered, W, options);
    if (!buckets.length) { return empty(tBi('No dated requests', '没有带时间的请求')); }
    const models = byVolume(filtered);
    const order = options.modelOrder ?? models;
    const series = chartSeries(models);
    const picked = options.bucket?.selected ? buckets.findIndex(b => b.from === options.bucket!.fromMs) : -1;
    const index = new Map(series.filter(s => !s.rest).map((s, i) => [s.name, i]));
    const bucketRows = buckets.map(b => groupRows(b.rows, r => String(index.get(r.model) ?? series.length - 1)));
    const speedMode: SpeedDisplayMode = options.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const data = series.map((s, idx) => ({
        ...s,
        color: modelColor(s.name, order, options.usePatterns, s.rest),
        values: bucketRows.map(g => metricValue(g.get(String(idx)) ?? [], metric, options.tariffs, speedMode)),
    }));
    const totals = buckets.map(b => metricValue(b.rows, metric, options.tariffs, speedMode));
    const values = [...data.flatMap(s => s.values), ...totals].filter((v): v is number => v !== null);
    if (!values.length) { return empty(tBi('No data for this metric', '该指标暂无数据')); }
    const median = isMedian(metric);
    const money = resolveCurrencyConfig(options.currency);
    const scale = metric === 'cost' ? money.ratePerUsd : 1;
    const rawLo = Math.min(0, ...values) * scale;
    const rawHi = Math.max(0, ...values) * scale;
    if (!Number.isFinite(rawHi - rawLo)) { return empty(tBi('Out of range', '数值超出范围')); }
    const rawStep = Math.max(1e-12, (rawHi - rawLo || 1) / (W < 440 ? 2 : 3));
    const power = 10 ** Math.floor(Math.log10(rawStep));
    const nice = ([1, 2, 2.5, 5, 10].find(n => n * power >= rawStep) || 10) * power;
    const tick = metric === 'requests' ? Math.max(1, Math.ceil(nice)) : nice;
    const lower = Math.floor(rawLo / tick);
    const upper = Math.max(lower + 1, Math.ceil(rawHi / tick));
    const y = (v: number) => bottom - ((v * scale / tick - lower) / (upper - lower)) * (bottom - top);
    const baseline = y(0);
    const step = (W - left - right) / buckets.length;
    const center = (i: number) => left + (i + 0.5) * step;
    const bw = Math.min(30, step * 0.62);
    const axisLabel = (v: number): string => {
        const abs = Math.abs(v);
        const count = abs >= 1_000 ? formatCompactTokens(abs).replace(/\.0+(?=[KMB])/, '')
            : abs > 0 && abs < 0.0001 ? abs.toExponential(1)
            : String(Number(abs.toPrecision(4)));
        const unit = metric === 'cache' ? '%' : metric === 'ttft' ? 's' : '';
        return `${v < 0 ? '−' : ''}${metric === 'cost' ? money.preset.symbol : ''}${count}${unit}`;
    };
    const svg: string[] = [];
    if (picked >= 0) {
        svg.push(`<rect x="${left + picked * step}" width="${step}" height="${H}" fill="var(--ed-soft)"/>`);
    }
    for (let n = lower; n <= upper; n++) {
        const cy = y(n * tick / scale);
        svg.push(`<line x1="${left}" x2="${W - right}" y1="${cy}" y2="${cy}" stroke="${n ? 'var(--ed-border)' : 'var(--ed-control-border)'}"${n ? ' stroke-dasharray="3 3"' : ''}/>`,
            `<text x="${left - 6}" y="${cy + 4}" text-anchor="end">${esc(axisLabel(n * tick))}</text>`);
    }
    if (chartStyle !== 'line') {
        buckets.forEach((bucket, i) => {
            const total = totals[i];
            if (total === null || !bucket.rows.length) { return; }
            const x = center(i);
            if (median) {
                const cy = y(total);
                svg.push(`<rect data-req-median-bar="${i}" x="${x - bw / 2}" y="${Math.min(cy, baseline)}" width="${bw}" height="${Math.abs(baseline - cy)}" rx="2" fill="var(--ed-surface-active)" stroke="var(--ed-control-border)"/>`);
                for (const s of data) {
                    const value = s.values[i];
                    if (value === null) { continue; }
                    const tickY = y(value);
                    svg.push(`<line data-req-median-tick="${esc(s.name)}" x1="${x - bw / 2}" x2="${x + bw / 2}" y1="${tickY}" y2="${tickY}" stroke="${s.color.stroke}" stroke-width="2.5"/>`);
                }
            } else if (total > 0) {
                const segments = data.filter(s => (s.values[i] ?? 0) > 0);
                let base = baseline;
                const single = chartStyle === 'bar';
                for (const s of segments) {
                    const h = baseline - y(single ? total : s.values[i]!);
                    const fill = single ? i === picked ? 'var(--ed-selected)' : 'var(--ed-bar)'
                        : options.usePatterns ? `url(#${s.color.pat})` : s.color.stroke;
                    svg.push(`<rect data-req-bar-seg="1" data-bar-bucket="${i}" x="${x - bw / 2}" y="${base - h}" width="${bw}" height="${h}" fill="${fill}"/>`);
                    base -= h;
                    if (single) { break; }
                }
                if (metric === 'requests' && total.toLocaleString().length * 8 < step) {
                    svg.push(`<text class="req-amount" x="${x}" y="${base - 5}" text-anchor="middle">${total.toLocaleString()}</text>`);
                }
            } else {
                svg.push(`<line x1="${x - bw / 2}" x2="${x + bw / 2}" y1="${baseline}" y2="${baseline}" stroke="var(--ed-ink-secondary)" stroke-width="2"/>`);
            }
        });
    } else {
        // Split at missing data instead of drawing a false plunge to zero or interpolating over gaps.
        data.forEach(({ color, values: points }, idx) => {
            const run: { x: number; y: number }[] = [];
            const flush = () => {
                if (run.length >= 2) {
                    const fc = fritschCarlsonPath(run, baseline);
                    if (!idx) { svg.push(`<path d="${fc.area}" fill="${color.stroke}" fill-opacity="0.15"/>`); }
                    svg.push(`<path d="${fc.line}" fill="none" stroke="${color.stroke}" stroke-width="2" stroke-dasharray="${color.dash}"/>`);
                } else if (run.length && !idx) {
                    svg.push(`<circle cx="${run[0].x}" cy="${run[0].y}" r="7" fill="${color.stroke}" fill-opacity="0.15"/>`);
                }
                for (const p of run) {
                    const mark = color.kind === 'circle' ? `<circle r="3.1"/>`
                        : color.kind === 'triangle' ? '<path d="M0,-4 L4,3 H-4 Z"/>'
                        : `<rect x="-3" y="-3" width="6" height="6"${color.kind === 'diamond' ? ' transform="rotate(45)"' : ''}/>`;
                    svg.push(`<g transform="translate(${p.x},${p.y})" fill="${color.stroke}" stroke="var(--ed-surface)" stroke-width="1">${mark}</g>`);
                }
                run.length = 0;
            };
            points.forEach((value, i) => {
                if (value === null) { flush(); } else { run.push({ x: center(i), y: y(value) }); }
            });
            flush();
        });
    }

    let lastLabelX = -Infinity;
    const lastIdx = buckets.length - 1;
    const firstPopulated = picked >= 0 ? picked : buckets.findIndex(b => b.rows.length > 0);
    buckets.forEach((b, i) => {
        const x = center(i);
        const minSpace = b.label.length > 9 ? 84 : b.label.length > 5 ? 61 : 45;
        if (i === lastIdx || (x - lastLabelX >= minSpace && center(lastIdx) - x >= minSpace)) {
            const labelX = Math.max(left, Math.min(W - minSpace / 2, x));
            svg.push(`<text x="${labelX}" y="${H - 5}" text-anchor="middle">${esc(b.label)}</text>`);
            lastLabelX = x;
        }
        const display = metricDisplay(totals[i], metric, options.currency, true);
        const unit = metric === 'speed' && totals[i] !== null ? ` ${formatSpeedUnitLabel(options.copyRegister)}` : '';
        const samples = median || metric === 'cost'
            ? b.rows.filter(r => (median ? metricSample(r, metric, speedMode) : resolveRequestRowCost(r, options.tariffs).costWithCacheUsd) !== null).length
            : b.rows.length;
        const count = (samples < b.rows.length ? samples + '/' : '') + b.rows.length;
        const detail = data.flatMap((s, j) => bucketRows[i].has(String(j))
            ? [`${s.color.mark} ${s.name} ${metricDisplay(s.values[i], metric, options.currency, true)}`] : []);
        const title = [intervalText(b.from, b.to), metric === 'requests' ? '' : `${label} ${display}${unit}`,
            tBi(`${count} requests`, `${count} 次请求`), ...detail].filter(Boolean).join(' · ');
        if (i === picked) {
            svg.push(`<path d="M${left + i * step} ${H - 1}h${step}" stroke="var(--ed-selected)" stroke-width="3"/>`);
        }
        svg.push(`<rect class="req-chart-hit" data-req-bucket="${i}" data-req-count="${b.rows.length}" role="button" aria-pressed="${i === picked}" data-action="filterRequestBucket" data-req-from="${b.from}" data-req-to="${b.to}" tabindex="${i === firstPopulated ? '0' : '-1'}" aria-label="${esc(title)}" x="${left + i * step}" y="0" width="${step}" height="${H}" fill="transparent"/>`);
    });
    return `<svg class="req-chart-svg" viewBox="0 0 ${W} ${H}" data-req-chart-metric="${metric}" data-req-chart-style="${chartStyle}" role="group" aria-label="${esc(tBi('Trend', '趋势') + ' · ' + label)}">${svg.join('')}</svg>`;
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
 * Status is textual on both layouts and independent of chart colors.
 */
function statusHtml(row: RequestLedgerRow): string {
    const status = requestStatus(row);
    if (status === 'unknown') { return `<small data-state="unknown">${tBiHtml('Unknown', '未上报')}</small>`; }
    const name = status === 'failed' ? tBiHtml('Failed', '失败') : status === 'retried' ? tBiHtml('Retry success', '重试后成功') : tBiHtml('Success', '直接成功');
    return `<span class="req-state" data-state="${status}"><i aria-hidden="true"></i>${name}</span>`;
}

/** An estimate covers only priced calls, including genuine zero-cost calls. */
export function estimateCoverage(priced: number, count: number, language = getLanguage()): string {
    const missing = count - priced;
    const coverage = priced + '/' + count;
    return tBi(`Estimated ${coverage}`, `已估算 ${coverage}`, ' / ', language)
        + (missing ? ' · ' + (priced
            ? tBi(`${missing} unpriced ${missing === 1 ? 'call' : 'calls'} excluded`, `未计入 ${missing} 次未计价请求`, ' / ', language)
            : tBi('Unknown cost', '费用未知', ' / ', language)) : '');
}

function costText(row: RequestLedgerRow, options: RequestsTabRenderOptions): string {
    const cost = resolveRequestRowCost(row, options.tariffs);
    return cost.reason === 'unpriced' ? tBi('Unpriced', '待设单价')
        : cost.costWithCacheUsd === null ? tBi('Unknown', '未知')
        : metricDisplay(cost.costWithCacheUsd, 'cost', options.currency);
}

function timingText(row: RequestLedgerRow): string {
    const t = sanitizeDurationMs(row.ttftSeconds);
    const stream = sanitizeDurationMs(row.streamingSeconds);
    if (t === null && stream === null) { return '—'; }
    const total = (t ?? 0) + (stream ?? 0);
    return Number.isSafeInteger(total)
        ? `${t === null || stream === null ? '≥' : ''}${metricDisplay(total / 1000, 'ttft')}` : '—';
}

/** Render at most 36 data rows and two measured spacers, with matching desktop and compact heights. */
export function renderRequestsVirtualRowsHtml(
    filtered: readonly RequestLedgerRow[], options: RequestsTabRenderOptions = {},
): {
    readonly tbodyHtml: string;
    readonly mountedDataRows: number;
    readonly totalDomRows: number;
    readonly startIdx: number;
    readonly endIdx: number;
} {
    const masked = Boolean(options.privacyMasked);
    const h = requestRowHeight(options.viewportWidthPx);
    const slice = computeVirtualRowsSlice(filtered.length, options.scrollTopPx ?? 0, h);
    if (!filtered.length) {
        const message = options.emptySessionState ? options.historyNotice || tBi('No requests recorded yet', '尚无请求记录')
            : tBi('No requests match these filters', '没有符合筛选条件的请求');
        return { ...slice, tbodyHtml: `<tr><td colspan="10" class="req-empty-cell">${esc(message)}</td></tr>` };
    }
    const spacer = (pos: string, height: number): string => height > 0
        ? `<tr aria-hidden="true" data-virtual-spacer="${pos}"><td colspan="10" style="height:${height}px"></td></tr>` : '';
    const firstVisible = Math.max(slice.startIdx, Math.min(slice.endIdx - 1, Math.ceil((options.scrollTopPx ?? 0) / h)));
    const details = tBi('View request details', '查看请求详情');
    let html = spacer('top', slice.topPadPx);
    for (let i = slice.startIdx; i < slice.endIdx; i++) {
        const r = filtered[i];
        const nt = normalizeRequestTokens(r);
        const cache = isRequestCacheEligible(r, nt) ? formatEndpointPreservingPct(nt.cacheRead, nt.totalPrompt, 1) : null;
        const ttft = sanitizeDurationMs(r.ttftSeconds);
        const ttftText = esc(ttft === null ? tBi('No timing', '缺少计时') : metricDisplay(ttft / 1000, 'ttft'));
        const time = requestTimeLabel(r);
        const parts = /^(\d{4})-(\d\d-\d\d) (\d\d:\d\d:\d\d)/.exec(time);
        const history = r.source === 'history';
        const session = sessionLabel(r, masked || history);
        const source = requestSourceLabel(r.source);
        const historyProject = history && r.display?.workspaceAttributed && r.display.workspaceLabel;
        const project = history ? historyProject || source : workspaceLabel(r, masked);
        const model = r.responseModel && r.responseModel !== r.model ? r.responseModel : '';
        const active = options.activeWaterfallRowId === r.id;
        const delta = r.rewound ? tBi('Rewound', '回退') : deltaText(deltaValue(r));
        const key = esc(r.id);
        const speedMode: SpeedDisplayMode = options.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
        const speedInfo = requestSpeedInfo(r, nt, speedMode);
        const speedBufTip = speedMode === 'decode' && speedInfo.buffered
            ? richTipAttrs({
                key: `req-buf-${i}`,
                title: tBi('Pre-TTFT buffered', '首字前缓冲'),
                body: speedInfo.e2eSpeed !== null
                    ? `${tBi('Decode unmeasured · E2E', '无法单测解码 · 端到端')} ${speedInfo.e2eSpeed.toFixed(1)} ${formatSpeedUnitLabel(options.copyRegister)}`
                    : tBi('Decode unmeasured', '无法单测解码'),
            })
            : '';
        html += `<tr class="req-vrow${active ? ' is-active-drawer-row' : ''}" tabindex="-1" aria-rowindex="${i + 2}" data-interactive-row="1" data-row-idx="${i}" data-call-key="${esc(r.callKey || r.id)}" data-open-wf="${key}" data-session-handle="${esc(resolveSessionOpaqueHandle(r))}" data-workspace-handle="${esc(resolveWorkspaceOpaqueHandle(r))}" style="height:${h}px">`
            + `<td class="rq-time"><span>${esc(parts?.[3] || time)}</span><small>${esc([parts?.[2], !history && source].filter(Boolean).join(' · '))}</small>${historyProject ? `<small>${esc(source)}</small>` : ''}</td>`
            + `<td class="rq-session"><span>${esc(session)}</span><small>${esc(project)}</small></td>`
            + `<td class="rq-model"><button type="button" tabindex="${i === firstVisible ? 0 : -1}" aria-label="${esc(r.model || '—')} · ${esc(time)} · #${i + 1} · ${esc(details)}" aria-controls="acmPersistentDrawerRoot" data-request-id="${key}">${esc(r.model || '—')}</button><small>${esc(model || (r.isOrchestrator ? tBi('Orchestrator', '调度') : ''))}</small></td>`
            + `<td class="rq-status">${statusHtml(r)}</td>`
            + `<td class="rq-ttft${isSlowWait(ttft) ? ' req-warn' : ''}" data-ttft="${ttftText}">${ttftText}</td>`
            + `<td class="rq-tokens" data-all="${nt.totalPrompt}" data-uncached="${nt.inNew}"><span data-in-all="1">${formatCompactTokens(nt.totalPrompt)}</span><small>+ ${formatCompactTokens(nt.effectiveOut)}</small></td>`
            + `<td class="rq-cache${cache && !nt.cacheRead ? ' req-warn' : ''}">${cache ?? '—'}</td>`
            + `<td class="rq-speed"${speedBufTip}${speedBufTip ? ' data-speed-buffered="1"' : ''}><span>${metricDisplay(speedInfo.speed, 'speed')}</span><small data-ttft-inline="1">${ttftText}</small></td>`
            + `<td class="rq-delta">${esc(delta)}</td>`
            + `<td class="rq-cost"><small>${esc(timingText(r))}</small><span>${esc(costText(r, options))}</span></td></tr>`;
    }
    html += spacer('bottom', slice.bottomPadPx);
    return { ...slice, tbodyHtml: html };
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
        speedMetricMode?: SpeedDisplayMode;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    },
): {
    readonly rowCount: number;
    readonly csv: string;
    readonly previewCsv: string;
} {
    const privacyMasked = Boolean(options?.privacyMasked);
    const speedMode: SpeedDisplayMode = options?.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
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
        speedMode === 'e2e' ? 'E2E_Speed_tps' : 'Speed_tps',
        'Cost_USD',
        'Status',
    ].map((h) => escapeCsvCell(h)).join(',');

    const rows = prepareRequestLedgerRows(filtered, privacyMasked);
    const lines: string[] = [header];
    for (const r of rows) {
        const nt = normalizeRequestTokens(r);
        const ttft = sanitizeDurationMs(r.ttftSeconds);
        const stream = sanitizeDurationMs(r.streamingSeconds);
        const speed = requestSpeed(r, nt, speedMode);
        const costInfo = resolveRequestRowCost(r, options?.tariffs);
        // Masked CSV deliberately excludes even locally visible, host-projected display names.
        const convText = privacyMasked ? sessionLabel({ ...r, display: undefined }, true) : sessionLabel(r, false);
        const wsText = privacyMasked ? r.workspace ?? '' : r.display?.workspaceLabel ?? r.workspace ?? '';
        const tsText = requestTimeLabel(r);
        const costCell = costInfo.costWithCacheUsd === null
            ? (costInfo.reason === 'no_evidence' ? '—' : 'UNPRICED')
            : costInfo.costWithCacheUsd.toFixed(6);

        lines.push([
            escapeCsvCell(privacyMasked && !/^r:[a-f0-9]{24}$/.test(r.id) ? `Request #${lines.length}` : r.id),
            escapeCsvCell(tsText),
            escapeCsvCell(r.source ?? ''),
            escapeCsvCell(wsText),
            escapeCsvCell(convText),
            escapeCsvCell(r.model),
            escapeCsvCell(nt.inNew),
            escapeCsvCell(r.cacheReadTokens == null ? '' : nt.cacheRead),
            escapeCsvCell(hasWriteMeasurement(r) ? nt.totalWrite : ''),
            escapeCsvCell(nt.effectiveOut),
            escapeCsvCell(ttft !== null ? (ttft / 1000).toFixed(3) : ''),
            escapeCsvCell(stream !== null ? (stream / 1000).toFixed(3) : ''),
            escapeCsvCell(speed !== null ? speed.toFixed(1) : ''),
            escapeCsvCell(costCell),
            escapeCsvCell(requestStatus(r)),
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
        speedMetricMode?: SpeedDisplayMode;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    },
): string {
    const reg: CopyRegisterMode = options?.copyRegister ?? 'plain';
    const speedMode: SpeedDisplayMode = options?.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const privacyMasked = Boolean(options?.privacyMasked);
    const wf = computeRequestWaterfall(row, options);
    const nt = normalizeRequestTokens(row);
    const unit = formatSpeedUnitLabel(reg);

    const cacheEligible = isRequestCacheEligible(row, nt);
    const hitStr = cacheEligible ? formatEndpointPreservingPct(nt.cacheRead, nt.totalPrompt, 2)! : tBi('Unreported', '未上报');

    const activeHeadline = wf.activeCallDurationMs !== null
        ? `${(wf.activeCallDurationMs / 1000).toFixed(3)}s`
        : (wf.lowerBoundDurationMs !== null ? `≥${(wf.lowerBoundDurationMs / 1000).toFixed(3)}s` : '—');
    const activeSubline = wf.activeCallDurationMs !== null && wf.ttftMs !== null && wf.totalStreamingMs !== null
        ? `${(wf.ttftMs / 1000).toFixed(3)}s + ${(wf.totalStreamingMs / 1000).toFixed(3)}s (${wf.activeCallDurationMs.toLocaleString()} ms)`
        : (wf.timingProvenance === 'lower_bound'
            ? tBi('Only part of the call was timed', '仅计入有记录的阶段')
            : tBi('Timing unavailable', '计时不可用'));

    const history = row.source === 'history';
    const session = sessionLabel(row, privacyMasked || history);
    const project = history && !row.display?.workspaceAttributed ? '' : workspaceLabel(row, privacyMasked || history);
    const sessionHandle = resolveSessionOpaqueHandle(row);
    const key = esc(row.id);
    const meta = [requestTimeLabel(row), requestSourceLabel(row.source), project].filter(Boolean).map(esc).join(' · ');
    const metric = (en: string, zh: string, value: string) =>
        `<div><dt>${tBiHtml(en, zh)}</dt><dd>${esc(value)}</dd></div>`;
    const action = (id: string, label: string) =>
        `<button type="button" data-req-copy="${id}">${esc(label)}</button>`;
    const stages = wf.stages.map(st => {
        const width = Math.max(0, Math.min(100 - st.barStartPct, st.barWidthPct));
        const fill = width > 0 ? `<div class="wf-stage-fill" data-wf-bar-width="${width.toFixed(2)}" style="left:${st.barStartPct}%;width:${width}%;background:${st.colorCss}"></div>` : '';
        const reason = st.gapUnavailableReason ? ` data-gap-unavailable-reason="${st.gapUnavailableReason}"` : '';
        return `<div class="wf-stage-card" data-wf-stage="${st.key}"${reason}>`
            + `<div class="wf-stage-head"><strong>${esc(st.label)}</strong><span>${esc(st.durationText)}</span></div>`
            + `<div class="wf-stage-track" data-wf-track="1" data-wf-width="${width.toFixed(1)}">${fill}</div>`
            + `<div class="wf-stage-detail">${esc(st.detailText)}</div></div>`;
    }).join('');
    const retry = row.retries && row.retries > 0 ? tBi(`${row.retries} retries`, `重试 ${row.retries} 次`) : '';
    const error = row.errorCode && /^[A-Za-z0-9_:.-]{1,48}$/.test(row.errorCode) ? row.errorCode : '';
    const facts = [retry, error,
        isSlowWait(wf.ttftMs) ? slowLabel() : '', cacheEligible && !nt.cacheRead ? tBi('Cache miss', '缓存未命中') : '', row.compacted ? tBi('Compacted', '已压缩') : '', row.rewound ? tBi('Rewound', '已回退') : ''].filter(Boolean);
    const showSession = sessionHandle !== 's:0' || (!history && !privacyMasked && Boolean(row.sessionId));
    return `<div class="req-waterfall-drawer" data-drawer-kind="waterfall" data-req-id="${key}" data-timing-provenance="${wf.timingProvenance}">`
        + `<div class="wf-actions"><button type="button" data-action="closePersistentDrawer">← ${tBiHtml('Requests', '返回请求')}</button>`
        + action('id', tBi('Copy ID', '复制编号')) + action('row', tBi('Copy row', '复制此行'))
        + `<span id="reqDrawerFeedback" role="status"></span></div>`
        + `<header><div class="wf-actions">${statusHtml(row)} ${facts.map(esc).join(' · ')}</div>`
        + `<h3>${esc(session)}</h3><small>${meta}</small><small class="wf-id">${key}</small>`
        + `<div>${tBiHtml('Requested', '请求模型')} · ${esc(row.model)}</div>`
        + (row.responseModel && row.responseModel !== row.model ? `<div>${tBiHtml('Actual', '实际模型')} · ${esc(row.responseModel)}</div>` : '')
        + `</header><dl class="wf-stats">`
        + metric('First output', '等待首次输出', wf.ttftMs === null ? tBi('No timing', '缺少计时') : metricDisplay(wf.ttftMs / 1000, 'ttft'))
        + metric('Active time', '请求耗时', activeHeadline)
        + metric('Est. cost (1×)', '估算费用 (1×)', costText(row, options ?? {}))
        + metric('Tokens', '词元总量', nt.hasAnyEvidence ? nt.wholeTokens.toLocaleString() : '—')
        + metric('Cache reuse', '缓存复用', hitStr)
        + (speedMode === 'e2e'
            ? metric('E2E speed', '端到端速度', wf.e2eSpeedTokPerSec === null ? '—' : `${wf.e2eSpeedTokPerSec.toFixed(1)} ${unit}`)
            : wf.decodeBufferedInTtft
                ? metric('Speed', '生成速度', wf.e2eSpeedTokPerSec !== null
                    ? tBi(`— (buffered · E2E ${wf.e2eSpeedTokPerSec.toFixed(1)} ${unit})`, `—（首字前缓冲 · 端到端 ${wf.e2eSpeedTokPerSec.toFixed(1)} ${unit}）`)
                    : tBi('— (buffered)', '—（首字前缓冲）'))
                : metric('Speed', '生成速度', wf.decodeSpeedTokPerSec === null ? '—' : `${wf.decodeSpeedTokPerSec.toFixed(1)} ${unit}`))
        + `</dl><div class="wf-actions">`
        + `<button type="button" id="wfJumpCtxBtn" aria-controls="reqTokenDetail" aria-expanded="false">${tBiHtml('Token breakdown', '词元明细')} ▾</button>`
        + `<button type="button" id="wfJumpTurnKBtn" data-action="openSessionTurn" data-request-id="${key}" data-session-handle="${esc(sessionHandle)}"${!history && !privacyMasked && row.sessionId ? ` data-cascade-id="${esc(row.sessionId)}"` : ''}${showSession ? '' : ' disabled'}>${tBiHtml('Open session', '打开所属会话')} →</button></div>`
        + `<dl class="wf-stats" id="reqTokenDetail" hidden>`
        + metric('Total input', '总输入', nt.totalPrompt.toLocaleString())
        + metric('Output incl. thinking', '输出（含思考）', nt.effectiveOut.toLocaleString())
        + metric('New input', '新输入', nt.inNew.toLocaleString())
        + metric('Thinking', '思考', nt.thinking.toLocaleString())
        + metric('Cache read', '缓存读取', row.cacheReadTokens != null ? nt.cacheRead.toLocaleString() : '—')
        + metric('Cache write', '缓存写入', hasWriteMeasurement(row) ? nt.totalWrite.toLocaleString() : '—')
        + (typeof row.contextTokensUsed === 'number' && Number.isFinite(row.contextTokensUsed) && row.contextTokensUsed >= 0
            ? metric('Context at request (estimated)', '请求时上下文（估算）', `≈${row.contextTokensUsed.toLocaleString()}`) : '')
        + metric('Context change (estimated)', '上下文变化（估算）', metricDisplay(deltaValue(row), 'ctxDelta', undefined, true))
        + `</dl><div class="wf-caption">${esc(activeSubline)}</div><div class="wf-stages-list">${stages}</div></div>`;
}

/**
 * Resolve dynamic lent-filter pill label from current `privacyMasked` state without ever caching raw session titles.
 */
function rankKey(r: RequestLedgerRow, dim: RequestLeaderboardDimension): string {
    if (dim === 'agent') { return resolveSessionOpaqueHandle(r); }
    if (dim === 'workspace') { return resolveWorkspaceOpaqueHandle(r); }
    return dim === 'tool' ? requestToolKey(r) : r.model;
}

function rankLabel(
    key: string, dim: RequestLeaderboardDimension, row: RequestLedgerRow | undefined, options: RequestsTabRenderOptions,
): string {
    if (!row && options.historyNotice && dim !== 'tool') {
        return dim === 'agent' ? tBi('Session', '会话') : dim === 'workspace' ? tBi('Project', '项目') : tBi('Model', '模型');
    }
    if (dim === 'model') { return key; }
    if (dim === 'tool') {
        if (key === 'none') { return tBi('No tool recorded', '无工具记录'); }
        const meta = TOOL_CATEGORY_META.find(tool => tool.id === key) ?? TOOL_CATEGORY_META.at(-1)!;
        return regCopy(options.copyRegister ?? 'plain', meta.pEn, meta.tEn, meta.pZh, meta.tZh);
    }
    if (!row) { return tBi('Unavailable', '已不在记录中'); }
    return dim === 'workspace' ? workspaceLabel(row, !!options.privacyMasked) : sessionLabel(row, !!options.privacyMasked);
}

export function resolveLentFilterLabel(
    lent: RequestLentFilter, rows: readonly RequestLedgerRow[], options: RequestsTabRenderOptions = {},
): string {
    const all = prepareRequestLedgerRows(rows, !!options.privacyMasked);
    return rankLabel(lent.value, lent.dim, all.find(r => rankKey(r, lent.dim) === lent.value), options);
}

const dimField = { model: 'modelFilter', agent: 'sessionFilter', workspace: 'workspaceFilter' } as const;

export function buildRequestsLeaderboardHtml(
    filtered: readonly RequestLedgerRow[],
    options: RequestsTabRenderOptions & { lentFilter?: RequestLentFilter | null } = {},
): string {
    const dim = options.leaderDim ?? 'model';
    const metric = options.metric ?? 'tokens';
    const lent = options.lentFilter ?? options.filter?.lentFilter;
    const selected = lent?.dim === dim ? lent.value : dim === 'tool' ? null : options.filter?.[dimField[dim]];
    const rows = filtered.some(r => !r.sessionHandle || !r.workspaceHandle) ? prepareRequestLedgerRows(filtered, !!options.privacyMasked) : filtered;
    const groups = groupRows(rows, r => rankKey(r, dim));
    const models = options.modelOrder ?? byVolume(rows);
    const speedMode: SpeedDisplayMode = options.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const ranked = [...groups].map(([key, items]) => ({
        key, label: rankLabel(key, dim, items[0], options), count: items.length,
        val: metricValue(items, metric, options.tariffs, speedMode),
    })).sort((a, b) => (b.val ?? -Infinity) - (a.val ?? -Infinity) || a.label.localeCompare(b.label)).slice(0, 7);
    const max = Math.max(...ranked.map(x => Math.abs(x.val ?? 0))) || 1;
    const dims = ([
        ['model', tBi('Model', '模型')], ['agent', tBi('Session', '会话')],
        ['workspace', tBi('Project', '项目')], ['tool', tBi('Tool', '工具')],
    ] as const).map(([id, text]) =>
        `<button type="button" data-lb-dim="${id}" aria-pressed="${id === dim}">${esc(text)}</button>`).join('');
    const list = ranked.map(({ label, key, count, val }, idx) => {
        const pal = dim === 'model' ? modelColor(key, models, options.usePatterns) : SERIES[idx];
        const str = metricDisplay(val, metric, options.currency);
        const tip = richTipAttrs({ key: `req-rank-${dim}-${idx}`, title: label, body:
            `${tBi(`${count} requests`, `${count} 次请求`)} · ${metricLabel(metric, options.copyRegister, speedMode)} ${str}` });
        return `<button type="button" data-action="filterRequestRank" data-lb-pick="${esc(key)}" aria-pressed="${selected === key}" class="req-lb-item"${tip}>`
            + `<span data-lb-lbl>${esc(label)}</span><strong data-lb-val>${esc(str)}</strong>`
            + `<span class="req-lb-track"><i data-lb-bar style="width:${100 * Math.abs(val ?? 0) / max}%;background:${pal.stroke}"></i></span></button>`;
    }).join('');
    return `<aside class="req-leaderboard" id="reqLeaderboardHost" style="max-width:272px" aria-label="${esc(tBi('Top 7', '前 7 名'))}">`
        + `<div class="rq-seg" role="group" aria-label="${esc(tBi('Rank by', '排行维度'))}">${dims}</div>`
        + `<div class="req-lb-list" data-scroll-key="req-leaders">${list || `<span class="req-muted">${tBiHtml('No matches', '暂无排行')}</span>`}</div></aside>`;
}

function statuses() {
    return [
        ['all', tBi('All', '全部')], ['ok', tBi('Success', '直接成功')], ['failed', tBi('Failed', '失败')], ['retried', tBi('Retry success', '重试后成功')],
        ['anomaly', tBi('Combined', '组合筛选')], ['miss', tBi('Cache miss', '缓存未命中')],
        ['slow', slowLabel()], ['retry', tBi('Failed or retried', '重试或失败')],
        ['compact', tBi('Compacted', '已压缩')],
    ] as const;
}

function times() {
    return [
        ['all', tBi('All time', '全部时间')], ['1h', tBi('Last hour', '近 1 小时')], ['today', tBi('Today', '今天')],
        ['24h', tBi('Last 24 hours', '近 24 小时')], ['7d', tBi('Last 7 days', '近 7 天')],
        ['30d', tBi('Last 30 days', '近 30 天')], ['90d', tBi('Last 90 days', '近 90 天')],
        ['custom', tBi('Custom dates', '自选日期')],
    ] as const;
}

function speedColumnLabel(reg: CopyRegisterMode = 'plain', speedMetricMode: SpeedDisplayMode = 'decode'): string {
    const base = formatSpeedUnitLabel(reg);
    return speedMetricMode === 'e2e' ? `${base} (E2E)` : base;
}

function columns(reg: CopyRegisterMode = 'plain', speedMetricMode: SpeedDisplayMode = 'decode') {
    return [
        ['time', tBi('Time', '时间')], ['session', tBi('Session', '会话 / 项目')], ['model', tBi('Model', '请求模型')],
        ['status', tBi('Result', '结果')], ['ttft', metricLabel('ttft', reg)], ['tokens', tBi('In + out', '输入 + 输出')],
        ['cache', tBi('Reuse', '复用率')], ['speed', speedColumnLabel(reg, speedMetricMode)],
        ['delta', metricLabel('ctxDelta', reg)], ['cost', metricLabel('cost')],
    ] as const;
}

function slowLabel(): string {
    return tBi('First output after 4s', '首次输出等待超过 4 秒');
}

function period(f: RequestFilterState): string {
    if (f.bucket) { return intervalText(f.bucket.fromMs, f.bucket.toMs); }
    if (f.timeRange === 'custom' && (f.customFrom || f.customTo)) {
        return (f.customFrom || '…') + ' – ' + (f.customTo || '…');
    }
    return times().find(t => t[0] === (f.timeRange ?? 'all'))![1];
}

function timeChoices(f: RequestFilterState): string {
    return (f.bucket ? `<option value="bucket" selected disabled>${esc(period(f))}</option>` : '')
        + choices(times(), f.bucket ? undefined : f.timeRange);
}

function choices(entries: readonly (readonly [string, string])[], selected?: string): string {
    return entries.map(([value, name]) =>
        `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(name)}</option>`).join('');
}

export function requestFilterChoices(allRows: readonly RequestLedgerRow[], options: RequestsTabRenderOptions): Record<string, string> {
    const f = options.filter ?? {};
    const result: Record<string, string> = {
        reqTimeRange: timeChoices(f),
        reqSourceFilter: choices([['all', tBi('All sources', '全部来源')], ...[...new Set(allRows.map(x => x.source))]
            .filter((s): s is RequestSourceSurface => !!s).sort().map(s => [s, requestSourceLabel(s)] as const)], f.sourceFilter),
        reqSortSelect: choices(columns(options.copyRegister, options.speedMetricMode), f.sortCol),
    };
    const fields = [
        ['model', 'reqModelFilter', tBi('All models', '全部模型')],
        ['agent', 'reqSessionFilter', tBi('All sessions', '全部会话')],
        ['workspace', 'reqWorkspaceFilter', tBi('All projects', '全部项目')],
    ] as const;
    for (const [dim, id, heading] of fields) {
        const selected = f.lentFilter?.dim === dim ? f.lentFilter.value : f[dimField[dim]];
        const labels = new Map<string, string>();
        for (const r of allRows) {
            const key = rankKey(r, dim);
            if (!labels.has(key)) { labels.set(key, rankLabel(key, dim, r, options)); }
        }
        if (selected && selected !== 'all' && !labels.has(selected)) {
            labels.set(selected, options.historyNotice ? rankLabel(selected, dim, undefined, options) : tBi('Unavailable', '已不在记录中'));
        }
        result[id] = choices([['all', heading], ...[...labels].sort((a, b) => a[1].localeCompare(b[1]))], selected);
    }
    return result;
}

function appliedFilters(rows: readonly RequestLedgerRow[], opts: RequestsTabRenderOptions): string {
    const f = opts.filter ?? {};
    const items: string[] = [];
    const chip = (key: keyof RequestFilterState, label: string) => {
        const id = key === 'lentFilter' ? ' id="clearLentFilterBtn"' : '';
        items.push(`<button type="button"${id} data-req-clear="${key}" aria-label="${esc(tBi('Clear', '移除') + ' ' + label)}"><span>${esc(label)}</span> ×</button>`);
    };
    if (f.timeRange && f.timeRange !== 'all') { chip('timeRange', period({ ...f, bucket: null })); }
    if (f.bucket) { chip('bucket', intervalText(f.bucket.fromMs, f.bucket.toMs)); }
    for (const dim of ['model', 'workspace', 'agent'] as const) {
        const field = dimField[dim];
        const value = f[field];
        if (value && value !== 'all' && f.lentFilter?.dim !== dim) {
            chip(field, rankLabel(value, dim, rows.find(r => rankKey(r, dim) === value), opts));
        }
    }
    if (f.lentFilter) {
        const { dim, value } = f.lentFilter;
        chip('lentFilter', rankLabel(value, dim, rows.find(r => rankKey(r, dim) === value), opts));
    }
    if (f.statusFilter && f.statusFilter !== 'all') { chip('statusFilter', statuses().find(t => t[0] === f.statusFilter)![1]); }
    if (f.sourceFilter && f.sourceFilter !== 'all') { chip('sourceFilter', requestSourceLabel(f.sourceFilter)); }
    if (f.searchQuery) { chip('searchQuery', f.searchQuery); }
    return items.join('');
}

function statusButtons(f: RequestFilterState, sum: FilteredRequestsSummary, group: 'main' | 'more' | 'results') {
    const buttons = statuses();
    const known = sum.unknownCount < sum.count;
    const counts: Partial<Record<RequestStatusFilter, string | number>> = {
        failed: known ? sum.failCount : '—', retried: known ? sum.retryCount : '—', miss: sum.reusePct === null ? '—' : sum.missCount, anomaly: sum.anomalyCount,
    };
    return (group === 'more' ? buttons.slice(4) : buttons.slice(group === 'results' ? 2 : 0, 4)).map(([key, name]) => {
        const val = group === 'main' ? undefined : counts[key];
        const id = key === 'anomaly' ? ' id="reqJumpAnomalyBtn" data-req-cta="filter_anomalies"' : '';
        return `<button type="button"${id} data-req-f="${key}" aria-pressed="${(f.statusFilter ?? 'all') === key}">${esc(name)}${val === undefined ? '' : ` <b>${val.toLocaleString()}</b>`}</button>`;
    }).join('');
}

export function requestCountText(count: number, total: number, notice?: string): string {
    return notice && !total ? '—' : `${count.toLocaleString()} / ${notice ? '—' : total.toLocaleString()}`;
}

function requestKpis(
    rows: readonly RequestLedgerRow[], sum: FilteredRequestsSummary, options: RequestsTabRenderOptions,
) {
    const f = options.filter ?? {};
    const { count, pricedCount, unpricedCount, pricedSpendUsd, speedSampleCount, ttftCount, slowCount } = sum;
    const technical = options.copyRegister === 'technical';
    const missing = count - pricedCount;
    const n = pricedCount.toLocaleString(), m = missing.toLocaleString();
    const coverage = !pricedCount || technical ? estimateCoverage(pricedCount, count)
        : tBi(`${n} priced`, `按 ${n} 次估算`) + (missing ? tBi(` · ${m} unpriced`, `，另 ${m} 次缺少计价依据`) : '');
    const spend = pricedSpendUsd === null ? (unpricedCount ? tBi('Unpriced', '待设单价') : '—')
        : formatCurrencyAmount(pricedSpendUsd, options.currency) + (technical && missing ? '+' : '');
    const speedMode: SpeedDisplayMode = options.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const hints: Record<RequestMetricMode, string> = {
        tokens: tBi('Input includes cache reads and writes. Output includes thinking.', '输入含缓存读写，输出含思考词元。'),
        requests: tBi('Matching / recorded', '符合筛选 / 已记录') + ' · ' + requestCountText(count, sum.totalAvailableCount, options.historyNotice),
        cost: tBi('Estimates use known rates and usage. Cache writes without a known lifetime are excluded.',
            '仅按已知用量和单价估算。缓存写入的有效期不明时，估算不含写入费。'),
        cache: tBi('Reused / measured input. Trend uses the per-call median.', '复用词元占有缓存记录的输入的比例。趋势按请求取中位数。'),
        speed: speedMode === 'e2e'
            ? tBi('Median model-call end-to-end speed: output / (TTFT + streaming).', '模型调用级端到端速度中位数：输出词元 / (首次输出 + 流式时长)。')
            : tBi('Median streaming speed for ≥300 ms and ≥20 tokens (excludes pre-TTFT buffered bursts).', '输出 ≥300 毫秒且 ≥20 词元的解码速度中位数（已排除首字前缓冲样本）。'),
        ttft: tBi('Median wait for first output. Slow requests can succeed.', '等待首次输出的时长中位数。等待较久的请求也可能成功。'),
        ctxDelta: tBi('Median change in estimated session context use.', '同一会话上下文用量估算值的变化中位数。'),
    };
    const kpi = (key: RequestMetricMode, field: string, value: string, detail = '', label = metricLabel(key, options.copyRegister)) =>
        `<button type="button" class="req-kpi" data-action="selectRequestMetric" data-req-m="${key}" aria-pressed="${(options.metric ?? 'tokens') === key}"${richTipAttrs({ key: `req-kpi-${key}`, title: label, body: hints[key], meta: tBi('Show trend and ranking', '切换趋势和排行') + (key === 'cost' ? ' · ' + hints.requests : '') })}>`
        + `<span>${esc(label)}</span> <strong data-req-kpi-${field}>${esc(value)}</strong> <small>${esc(detail)}</small></button>`;
    const timed = (n: number) => tBi(`${n.toLocaleString()} timed`, `计时 ${n.toLocaleString()} 次`);
    const reqTotal = kpi('requests', 'cnt', count.toLocaleString(), tBi(count === 1 ? 'request' : 'requests', '次请求'), period(f));
    const cost = '<div class="req-price">' + kpi('cost', 'spend', !count && options.historyNotice ? '—' : spend, count ? coverage : '',
        metricLabel('cost') + ' · ' + resolveCurrencyConfig(options.currency).preset.code)
        + (sum.priceableUnpricedModels.length
            ? `<button type="button" data-req-cta="set_price" data-switch-tab="pricing">${tBiHtml('Set prices', '设置单价')} →</button>` : '') + '</div>';
    const reqMetricsLabel = esc(missing ? tBi(`Metrics · ${n}/${count} priced`, `指标与费用 · 已估算 ${n}/${count}`) : tBi('Metrics & cost', '指标与费用'));
    const slotActivityKpis = !count ? cost : `<button type="button" data-req-f="slow" aria-pressed="${f.statusFilter === 'slow'}">${esc(slowLabel())} <b>${ttftCount ? slowCount.toLocaleString() : '—'}</b></button>`
        + kpi('ttft', 'ttft', metricDisplay(sum.medTtftSec, 'ttft'), ttftCount ? timed(ttftCount) : tBi('No timings', '缺少计时'),
            technical ? tBi('Median TTFT', 'TTFT 中位数') : tBi('Typical wait', '通常等待'))
        + cost
        + `<div class="req-metrics">`
        + kpi('tokens', 'vol', formatCompactTokens(sum.totalTok),
            `${formatCompactTokens(sum.totalTok - sum.outTok)} ${tBi('in', '输入')} · ${formatCompactTokens(sum.outTok)} ${tBi('out', '输出')}`)
        + kpi('cache', 'reuse', sum.reuseDisplay, tBi(`${formatCompactTokens(sum.cacheReadTok)} read`, `读取 ${formatCompactTokens(sum.cacheReadTok)}`))
        + kpi('speed', 'speed', metricDisplay(sum.medSpeed, 'speed'), timed(speedSampleCount), speedColumnLabel(options.copyRegister, speedMode))
        + kpi('ctxDelta', 'delta', metricDisplay(metricValue(rows, 'ctxDelta'), 'ctxDelta'), technical ? tBi('Median', '中位数') : '') + '</div>';
    return { reqTotal, slotActivityKpis, reqMetricsLabel };
}

function breakdown(sum: FilteredRequestsSummary, options: RequestsTabRenderOptions): string {
    const tok = [
        [tBi('New input', '新输入'), sum.inNewTok], [tBi('Cache read', '缓存读取'), sum.cacheReadTok],
        [tBi('Cache write', '缓存写入'), sum.cacheWriteTok], [tBi('Output', '输出'), sum.outTok],
    ] as const;
    const input = tok.map(([name, value], i) => {
        const pct = sum.totalTok ? value / sum.totalTok * 100 : 0;
        return `<div><span>${esc(name)} <b>${value.toLocaleString()}</b></span><i style="width:${pct}%;background:var(--c${i + 1})"></i></div>`;
    }).join('');
    const shares = options.payloadShares?.filter(x => Number.isFinite(x.pct) && x.pct > 0 && x.pct <= 100);
    let payload = '';
    if (shares?.length && sum.count && sum.count === sum.totalAvailableCount) {
        const labels = {
            tool_results: tBi('Tool results', '工具结果'), chat: tBi('History', '会话历史'),
            skills: tBi('Skills', '技能'), rules: tBi('Rules', '规则'), thinking: tBi('Thinking', '思考'),
        };
        payload = shares.map(({ key, pct }) => `${esc(labels[key])} ${pct}%`).join(' · ');
    }
    const savings = sum.netSavePct === null ? '' : sum.netSavePct >= 0
        ? tBi(`Net saved ${sum.netSavePct.toFixed(1)}%`, `按费率净省 ${sum.netSavePct.toFixed(1)}%`)
        : tBi(`Net extra cost ${(-sum.netSavePct).toFixed(1)}%`, `净增加费用 ${(-sum.netSavePct).toFixed(1)}%`);
    return `<div class="req-token-grid">${input}</div>${esc([payload, savings].filter(Boolean).join(' · '))}`;
}

function buildHeadingRow(f: RequestFilterState, reg?: CopyRegisterMode, speedMetricMode: SpeedDisplayMode = 'decode'): string {
    return `<tr>${columns(reg, speedMetricMode).map(([id, label]) => {
        const active = (f.sortCol ?? 'time') === id;
        const dir = f.sortDir ?? 'desc';
        const sort = active ? ` aria-sort="${dir === 'asc' ? 'ascending' : 'descending'}"` : '';
        const heading = getLanguage() === 'both' ? esc(label).replace(' / ', '<br>') : esc(label);
        return `<th class="rq-${id}" scope="col"${sort}><button type="button" data-req-sort="${id}">${heading}<span aria-hidden="true">${active ? dir === 'asc' ? '↑' : '↓' : '↕'}</span></button></th>`;
    }).join('')}</tr>`;
}

function chartLegend(rows: readonly RequestLedgerRow[], options: RequestsTabRenderOptions): string {
    const models = byVolume(rows);
    return chartSeries(models).map(({ name, rest }) => {
        const pal = modelColor(name, options.modelOrder ?? models, options.usePatterns, rest);
        const dot = `<i style="color:${pal.stroke}">${pal.mark}</i>`;
        return rest ? `<span>${dot} ${esc(name)}</span>`
            : `<button type="button" data-req-model="${esc(name)}" aria-pressed="${options.filter?.modelFilter === name || (options.filter?.lentFilter?.dim === 'model' && options.filter.lentFilter.value === name)}">${dot} ${esc(name)}</button>`;
    }).join('');
}

/** The SSR and browser both use this projection. Keep filter inputs outside the patchable
 * regions so native selects, IME composition, selection offsets and dates survive polling. */
export function buildRequestPanels(
    all: readonly RequestLedgerRow[], rows: readonly RequestLedgerRow[], opts: RequestsTabRenderOptions,
): Record<string, string> {
    const f = opts.filter ?? {};
    const metric = opts.metric ?? 'tokens';
    const speedMode: SpeedDisplayMode = opts.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const sum = summarizeFilteredRequests(rows, all.length, opts.tariffs, speedMode);
    const now = f.nowMs ?? Date.now();
    const trend = f.bucket?.selected ? filterAndSortRequests(all, { ...f, bucket: opts.parentBucket }, opts.tariffs, speedMode) : rows;
    const dated = trend.filter(r => requestTimestamp(r, now) !== null);
    const unknown = trend.length - dated.length;
    const showChart = dated.length > 0;
    opts = { ...opts, modelOrder: byVolume(all) };
    const metricName = metricLabel(metric, opts.copyRegister, speedMode);
    const meta = [getLanguage() === 'both' ? metricName : tBi(`${metricName} trend`, `${metricName}趋势`)];
    if (isMedian(metric)) { meta.push(tBi('Interval median', '分段中位数')); }
    if (isMedian(metric) && showChart) {
        const n = dated.filter(r => metricSample(r, metric, speedMode) !== null).length;
        meta.push(tBi(`${n} samples`, `${n} 个样本`));
    }
    if (metric === 'cost') { meta.push(tBi('Priced only', '仅已定价')); }
    const status = sum.count ? statusButtons(f, sum, 'results') : '';
    const calls = sum.count - sum.orchCount;
    const groups = sum.orchGroups.map(g =>
        `<button type="button" data-orch-model="${esc(g.model)}">${esc(g.model)} · ${g.count} · ${formatCompactTokens(g.tok)}</button>`).join('');
    const history = rows.filter(r => r.source === 'history').length;
    const note = [opts.historyNotice || (history ? tBi('Local history across accounts', '跨账号本机历史') + ' ' + history.toLocaleString()
        + tBi(' · Estimates only', ' 次 · 费用为估算值') : ''),
        sum.unknownCount ? tBi(`${sum.unknownCount} unknown results`, `${sum.unknownCount} 次结果未上报`) : ''].filter(Boolean).join(' · ');
    const chartScope = [f.bucket?.selected ? tBi('Before interval filter', '筛选时段前') : '',
        tBi(`${dated.length.toLocaleString()} dated`, `时间已知 ${dated.length.toLocaleString()} 次`),
        unknown ? tBi(`${unknown.toLocaleString()} undated, excluded from chart`, `${unknown.toLocaleString()} 次时间未知，未入图`) : ''].filter(Boolean);
    return {
        reqTimeRange: timeChoices(f),
        reqScope: esc(note),
        ...(opts.historyNotice && !all.length ? { reqTotal: '', slotActivityKpis: '', reqMetricsLabel: '' } : requestKpis(rows, sum, opts)),
        reqChartLabel: esc(meta.join(' · ')),
        reqChartScope: trend.length ? esc(chartScope.join(' · ')) : '',
        reqChartSvgHost: showChart ? buildRequestsChartSvg(dated, { ...f, ...opts, hostWidthPx: opts.hostChartWidthPx }) : '',
        reqChartLegend: showChart ? chartLegend(dated, opts) : '',
        reqRankSlot: rows.length ? buildRequestsLeaderboardHtml(rows, opts) : '',
        reqFilterChipsSlot: appliedFilters(all, opts),
        reqStatusOptions: statusButtons(f, sum, 'main'),
        reqExtraStatus: !all.length ? '' : statusButtons(f, sum, 'more'),
        reqSummaryStatus: status,
        reqHistoryRetry: !all.length || opts.historyNotice ? `<button type="button" id="reqRestoreBtn">${tBiHtml('Refresh', '刷新')}</button>` : '',
        reqThead: buildHeadingRow(f, opts.copyRegister, speedMode),
        reqPayloadSlot: breakdown(sum, opts),
        reqOrchSplitSlot: `${esc(tBi(`Other calls ${calls} · Orchestrator ${sum.orchCount}`, `其他请求 ${calls} 次 · 后台调度 ${sum.orchCount} 次`))} ${groups}`,
        reqOrchCount: String(sum.orchCount),
    };
}

/** Preserve the historical activity and ledger route anchors in both hosts. */
export function buildRequestsTabContent(
    allRows: readonly RequestLedgerRow[], options: RequestsTabRenderOptions = {},
): string {
    const f: RequestFilterState = { nowMs: Date.now(), ...options.filter };
    const speedMode: SpeedDisplayMode = options.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const rows = prepareRequestLedgerRows(options.emptySessionState ? [] : allRows, !!options.privacyMasked);
    const filtered = filterAndSortRequests(rows, f, options.tariffs, speedMode);
    const opts = { ...options, metric: options.metric ?? 'requests', filter: f, speedMetricMode: speedMode, emptySessionState: rows.length === 0 };
    const panels = buildRequestPanels(rows, filtered, opts);
    const dropdowns = requestFilterChoices(rows, opts);
    const select = (id: string, name: string) => `<select id="${id}" aria-label="${esc(name)}">${dropdowns[id]}</select>`;
    const box = (name: string, from: boolean) =>
        `<label>${esc(name)}<input type="date" id="reqCustom${from ? 'From' : 'To'}" value="${esc((from ? f.customFrom : f.customTo) || '')}"></label>`;
    const toggle = (id: string, target: string, name: string, open = false) =>
        `<button type="button" id="${id}" aria-controls="${target}" aria-expanded="${open}" data-req-toggle="${target}">${name}<i aria-hidden="true"></i></button>`;
    const style = (key: RequestChartStyle, name: string) =>
        `<button type="button" data-req-s="${key}"${key === 'stack' && isMedian(opts.metric) ? ' hidden' : ''} aria-pressed="${(opts.chartStyle ?? 'bar') === key}">${esc(name)}</button>`;
    const virtual = renderRequestsVirtualRowsHtml(filtered, opts);
    const disabled = filtered.length && !opts.historyNotice ? '' : ' disabled';
    const asc = f.sortDir === 'asc';
    const label = tBi('Request details', '请求明细');
    const help = richTipAttrs({
        key: 'req-waterfall-help', title: label, pin: true,
        body: tBi('Select a row for timing, usage and status. Use ↑ ↓ to navigate, Enter to inspect, Esc to return.',
            '点击一行查看耗时、用量和状态。用 ↑ ↓ 移动，回车查看，Esc 返回。'),
    });
    const init = {
        metric: opts.metric, chartStyle: opts.chartStyle, leaderDim: opts.leaderDim,
        currency: opts.currency, filter: { ...f, nowMs: undefined }, copyRegister: opts.copyRegister,
        speedMetricMode: opts.speedMetricMode,
    };
    return `<section class="req-tab-root" data-requests-tab="v2" data-req-state="${esc(JSON.stringify(init))}" data-req-lang="${getLanguage()}">`
        + `<div class="req-tags"><div id="reqFilterChipsSlot">${panels.reqFilterChipsSlot}</div>`
        + `<button type="button" id="reqResetFiltersBtn" data-req-reset${panels.reqFilterChipsSlot ? '' : ' hidden'}>${tBiHtml('Clear all', '清空筛选')}</button></div>`
        + `<div id="slot-activity" tabindex="-1" data-req-kpi-slot="true" class="req-kpi-grid">`
        + `<div id="reqTotal">${panels.reqTotal}</div><div id="reqSummaryStatus">${panels.reqSummaryStatus}</div>`
        + `<div class="req-history"><span id="reqScope" role="status" data-req-scope>${panels.reqScope}</span><span id="reqHistoryRetry">${panels.reqHistoryRetry}</span><button type="button" id="reqToList">${esc(label)} ↓</button></div>`
        + `<details id="reqExtraMetrics" open><summary id="reqMetricsLabel">${panels.reqMetricsLabel}</summary>`
        + `<div id="slotActivityKpis">${panels.slotActivityKpis}</div></details></div>`
        + `<div class="req-chart-split"><div class="req-chart-card"><div id="reqChartControlsSlot">`
        + toggle('reqTrendToggle', 'reqChartStage', `<strong id="reqChartLabel">${panels.reqChartLabel}</strong>`, true)
        + toggle('reqRankToggle', 'reqRankSlot', tBiHtml('Top 7', '排行'))
        + `<div class="rq-seg" role="group" aria-label="${esc(tBi('Chart style', '图表样式'))}">`
        + style('bar', tBi('Bars', '柱形图')) + style('stack', tBi('Stack', '按模型堆叠')) + style('line', tBi('Line', '折线图'))
        + `</div></div><div id="reqChartScope">${panels.reqChartScope}</div><div id="reqChartStage">`
        + `<div id="reqChartSvgHost">${panels.reqChartSvgHost}</div><div id="reqReadout" aria-live="polite" data-hint="${esc(tBi('Select a column to filter. Select again to clear.', '选一列筛选，再选一次撤销。'))}"></div>`
        + `<div id="reqChartLegend">${panels.reqChartLegend}</div></div></div><div id="reqRankSlot">${panels.reqRankSlot}</div></div>`
        + `<div class="req-ledger-card"><div id="req-ledger-heading" tabindex="-1">`
        + `<strong id="reqTableHeading">${tBiHtml('Request details', '请求明细')} <button type="button" class="req-help" aria-label="${esc(tBi('Details help', '明细说明'))}"${help}>?</button></strong>`
        + `<span id="reqCountReadout" role="status" data-mounted-rows="${virtual.mountedDataRows}" data-total-dom-rows="${virtual.totalDomRows}">${requestCountText(filtered.length, rows.length, opts.historyNotice)}</span>`
        + `<div class="req-export"><button type="button" id="reqExportCsvBtn" data-action="exportRequestsCsv" aria-label="${esc(tBi('Copy filtered CSV', '复制筛选结果 CSV'))}"${disabled}><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M3 11H2V2h9v1"/></svg><span>${tBiHtml('Copy CSV', '复制 CSV')}</span></button>`
        + `<button type="button" id="reqDownloadCsvBtn" aria-label="${esc(tBi('Export filtered CSV', '导出筛选结果 CSV'))}"${disabled}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8m-3-3 3 3 3-3M2 10v4h12v-4"/></svg><span>${tBiHtml('Export', '导出')}</span></button></div></div>`
        + `<div class="req-toolbar">`
        + select('reqTimeRange', tBi('Time range', '时间范围'))
        + `<input id="reqSearchInput" type="search" autocomplete="off" value="${esc(f.searchQuery ?? '')}" aria-label="${esc(tBi('Search requests', '搜索请求记录'))}" placeholder="${esc(tBi('Search model, session, project, tool or ID', '搜索模型、会话、项目、工具或编号'))}">`
        + select('reqModelFilter', tBi('Model', '模型'))
        + `<div class="req-pickers" id="reqPickers">`
        + select('reqSessionFilter', tBi('Session', '会话'))
        + select('reqWorkspaceFilter', tBi('Project', '项目')) + `</div>`
        + toggle('reqMoreFiltersBtn', 'reqFilterMore', tBiHtml('More filters', '更多筛选'))
        + `<div id="reqCustomDates"${f.timeRange === 'custom' ? '' : ' hidden'}>`
        + box(tBi('From', '从'), true) + box(tBi('Through', '至'), false)
        + `<span id="reqDateError" role="alert"></span></div>`
        + `<div id="reqStatusOptions" class="rq-seg">${panels.reqStatusOptions}</div>`
        + `<div id="reqFilterMore" hidden>${select('reqSourceFilter', tBi('Source', '来源'))}`
        + `<div class="req-order">${select('reqSortSelect', tBi('Sort by', '排序'))}<button id="reqSortDirection" type="button" aria-label="${esc(asc ? tBi('Descending', '改为降序') : tBi('Ascending', '改为升序'))}">${asc ? '↑' : '↓'}</button></div>`
        + `<div id="reqExtraStatus" class="rq-seg">${panels.reqExtraStatus}</div>`
        + `<span>${tBiHtml('Combined counts each request once for failure, retry, first output after 4s or a cache miss. Includes successes.',
            '组合筛选包括失败、重试、首次输出等待超过 4 秒或缓存未命中。含成功请求，重复命中只计一次。')}</span></div></div>`
        + `<div id="reqFeedback" role="status"></div>`
        + `<div id="requestsVirtualScroller" role="region" tabindex="0" aria-label="${esc(label)}"><table aria-labelledby="reqTableHeading" aria-rowcount="${filtered.length + 1}">`
        + `<thead id="reqThead">${panels.reqThead}</thead><tbody id="reqListBody">${virtual.tbodyHtml}</tbody></table></div>`
        + `<div class="req-more">` + toggle('togglePayloadBtn', 'reqPayloadSlot', tBiHtml('Token mix', '词元构成'), opts.payloadOpen)
        + toggle('toggleOrchSplitBtn', 'reqOrchSplitSlot', `${tBiHtml('Orchestration', '后台调度')} <b id="reqOrchCount">${panels.reqOrchCount}</b>`, opts.orchSplitOpen)
        + `<div class="req-edges"${filtered.length > 6 ? '' : ' hidden'}><button type="button" data-req-edge="first">${tBiHtml('First', '首条')} ↑</button><button type="button" data-req-edge="last">${tBiHtml('Last', '末条')} ↓</button></div>`
        + `<div id="reqPayloadSlot"${opts.payloadOpen ? '' : ' hidden'}>${panels.reqPayloadSlot}</div><div id="reqOrchSplitSlot"${opts.orchSplitOpen ? '' : ' hidden'}>${panels.reqOrchSplitSlot}</div></div></div></section>`;
}

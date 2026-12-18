// ─── Canonical v2 Shared Schemas & Backward-Compatible Projection Primitives ─
// Implements ARCHITECTURE_DEV_SPEC.md §1.2 & §3.1 while keeping all existing
// projection helper exports 100% backwards-compatible.

export type ProjectionRecord = Record<string, unknown>;
export interface V1Projection {
    control: ProjectionRecord;
    shards: ProjectionRecord;
    rollback: ProjectionRecord;
}

export const CONVERSATIONS_INDEX_PAGE_SIZE = 2500;
export const projectionFailure = (): never => { throw new Error('Unverifiable v1 projection'); };

export function record(value: unknown): ProjectionRecord {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || ![null, Object.prototype].includes(Object.getPrototypeOf(value))) { return projectionFailure(); }
    return value as ProjectionRecord;
}

export function list(value: unknown): unknown[] {
    if (!Array.isArray(value)) { return projectionFailure(); }
    return value;
}

export function safeKey(key: string): string {
    if (!key || key === '__proto__' || key === 'prototype' || key === 'constructor' || /[\u0000-\u001f\u007f]/u.test(key)) { return projectionFailure(); }
    return key;
}

export function identifier(value: unknown): string {
    if (typeof value !== 'string' || !/^[\p{L}\p{N}\p{M}_.:/|\uD800-\uDFFF-]{1,256}$/u.test(value)) { return projectionFailure(); }
    return safeKey(value);
}

export function count(value: unknown): number {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) { return projectionFailure(); }
    return value;
}

export function requireFields(value: unknown, fields: string): ProjectionRecord {
    const obj = record(value);
    for (const name of fields.split(' ')) { if (!Object.hasOwn(obj, name)) { return projectionFailure(); } }
    return obj;
}

// The v2 wire format repeats these read-only tables on each GM call. Preserve
// an existing alias *only* after a complete traversal at the same depth.
// Ordinary jsonCopy still gives mutable callers independent trees.
export const GM_TABLES: ReadonlySet<string> = new Set(['toolCallsByStep', 'userMessageAnchors', 'checkpointSummaries', 'systemContextItems']);
type TableCopies = WeakMap<object, { depth: number; copy: unknown }>;

export function jsonCopy(value: unknown, depth = 0, tables?: TableCopies): unknown {
    return copyJson(value, depth, tables, false);
}

/** @internal For fresh data built from JSON, validated projections or
 * structuredClone. These objects cannot contain accessors. Keep all value,
 * prototype, depth, key and sparse-array checks even on this path. */
export function copyOwnedJson(value: unknown): unknown {
    return copyJson(value, 0, new WeakMap(), true);
}

function copyJson(value: unknown, depth: number, tables: TableCopies | undefined, owned: boolean): unknown {
    if (depth > 80) { return projectionFailure(); }
    if (value === null || typeof value === 'string' || typeof value === 'boolean'
        || (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0) && (!Number.isInteger(value) || Number.isSafeInteger(value)))) { return value; }
    // Validate own data descriptors before copying. Materializing a parallel
    // descriptor tree (and one temporary tuple per field) dwarfs the payload.
    if (Array.isArray(value)) {
        const result = new Array<unknown>(value.length);
        for (let index = 0; index < result.length; index++) {
            if (owned) {
                if (!Object.hasOwn(value, index)) { return projectionFailure(); }
                result[index] = copyJson(value[index], depth + 1, tables, true);
            } else {
                const entry = Object.getOwnPropertyDescriptor(value, index);
                if (!entry || !('value' in entry)) { return projectionFailure(); }
                result[index] = copyJson(entry.value, depth + 1, tables, false);
            }
        }
        return result;
    }
    const source = record(value);
    const result: ProjectionRecord = {};
    if (owned) {
        for (const key in source) {
            if (Object.hasOwn(source, key)) { copyField(result, key, source[key], depth, tables, true); }
        }
    } else {
        for (const key of Object.getOwnPropertyNames(source)) {
            const entry = Object.getOwnPropertyDescriptor(source, key);
            if (!entry?.enumerable) { continue; }
            if (!('value' in entry)) { return projectionFailure(); }
            copyField(result, key, entry.value, depth, tables, false);
        }
    }
    return result;
}

function copyField(
    result: ProjectionRecord, key: string, child: unknown,
    depth: number, tables: TableCopies | undefined, owned: boolean,
): void {
    if (child === undefined) { return; }
    if (tables && child && typeof child === 'object' && GM_TABLES.has(key)) {
        const cached = tables.get(child);
        if (cached?.depth === depth) {
            result[key] = cached.copy;
            return;
        }
        result[key] = copyJson(child, depth + 1, tables, owned);
        tables.set(child, { depth, copy: result[key] });
    } else {
        result[key === '' ? key : safeKey(key)] = copyJson(child, depth + 1, tables, owned);
    }
}

export function sanitizeGitRemoteUrl(value: unknown): string {
    if (typeof value !== 'string' || !value || /[\s\\\u0000-\u001f]/.test(value)) { return ''; }
    try {
        const url = new URL(value);
        if (!['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol) || !url.hostname) { return ''; }
        url.username = ''; url.password = ''; url.search = ''; url.hash = '';
        return url.href;
    } catch {
        const scp = /^(?:[\w.-]+@)?([\w.-]+):([\w./-]+)(?:[?#].*)?$/.exec(value);
        return scp ? `ssh://${scp[1]}/${scp[2]}` : '';
    }
}

// ─── Canonical v2.1 Shared Domain Schemas (§1.2, §3.1, §3.2, §4.1) ──────────

export type CanonicalTabId = 'overview' | 'requests' | 'sessions' | 'context' | 'usage' | 'quotas' | 'settings';
export type UtilityDestinationId = 'about';
export type ThemeMode = 'auto' | 'light' | 'dark' | 'paper' | 'ink';
export type EffectiveThemeId = 'light' | 'dark' | 'paper' | 'ink' | 'hc-dark' | 'hc-light';
export type AutoThemePair = 'light-dark' | 'paper-ink';
export type CopyRegister = 'plain' | 'technical';
export type LanguagePreference = 'auto' | 'zh' | 'en' | 'both';
export type ToolPruningThreshold = 'off' | 32000 | 16000 | 8000 | 4000;
export type CacheProviderModel = 'gemini_implicit_lru' | 'anthropic_ephemeral_1h' | 'anthropic_ephemeral_5m' | 'unreported';
export type EmpiricalCacheBand = 'high' | 'moderate' | 'aging' | 'low_residual' | 'likely_cold' | 'unknown';
export type QuotaHorizonWindowKind = '5h' | '7d' | 'custom';
export type QuotaForecastState =
    | 'reset_pending'
    | 'exhausted'
    | 'insufficient_samples'
    | 'reset_time_unknown'
    | 'depletes_before_reset'
    | 'stale_projection_reanchoring'
    | 'safe_until_reset';

/**
 * Honest Provenance Taxonomy:
 * - 'exact': Measured host RPC contextTokensUsed (NOT checkpointer fallback) OR complete non-negative non-overlapping server tokenBreakdownGroups ONLY.
 * - 'step_estimated': Checkpointer estimatedTokensUsed or trajectory step-level estimate.
 * - 'reconciled_estimate': Byte/BPT-weighted slices or Turn-1 fixed residual reconciled to sum === usedTokens.
 * - 'unavailable': Telemetry not reported by current model/transport (usedTokens === null; never coerced to exact 0).
 */
export type DataProvenance = 'exact' | 'step_estimated' | 'reconciled_estimate' | 'unavailable';

export type TranscriptCoverage = 'complete' | 'head_tail_windowed' | 'unavailable';

export interface TranscriptResumableLexerState {
    readonly scanByteOffset: number;
    readonly pendingUtf8LeadBytesHex: string;
    readonly inString: boolean;
    readonly escapeNext: boolean;
    readonly unicodeEscapeRemaining: number;
    readonly braceDepth: number;
    readonly pendingKeyPrefix: string;
    readonly activeFieldKey: string | null;
    readonly asciiByteAcc: number;
    readonly nonAsciiByteAcc: number;
}

/** Rebuildable O(1) streaming JSONL scan cursor stored in `transcript-meta-cache.json`. */
export interface TranscriptScanCursor {
    readonly cascadeId: string;
    readonly dev: number;
    readonly ino: number;
    readonly size: number;
    readonly mtimeMs: number;
    readonly headHash16: string;
    readonly committedByteOffset: number;
    readonly pendingUtf8LeadBytesHex?: string;
    readonly lexerState?: TranscriptResumableLexerState | null;
    readonly transcriptCoverage?: TranscriptCoverage;
    readonly unscannedRecordCount?: number;
    readonly ambiguousRecordCount?: number;
    readonly skippedOversizeRecordCount?: number;
}

export type ContextPartitionKey =
    | 'chat'         // --c1 Fog Steel        | acm-pat-solid   | USER_INPUT + assistant reply + CHECKPOINT + SYSTEM_MESSAGE + media
    | 'skills'       // --c2 Pine Sage        | acm-pat-sage    | Injected SKILL.md YAML frontmatter catalog (deduped slug + realpath)
    | 'rules'        // --c3 Warm Sand        | acm-pat-hatch45 | Single active global rules file + active workspace GEMINI/AGENTS.md
    | 'tool_results' // --c4 Dusty Terracotta | acm-pat-bayer   | Transcript GENERIC step tool return payloads (incl. read_file bodies)
    | 'tool_calls'   // --c5 Slate Teal       | acm-pat-cross   | Transcript PLANNER_RESPONSE.tool_calls[].args (invoked calls only)
    | 'system'       // --c6 Stone Gray       | acm-pat-wash    | Clamped Turn-1 fixed residual (System prompt + declared tool/MCP schemas)
    | 'thinking'     // --c7 Cool Ash         | acm-pat-dots    | Retained unstripped thinking tokens in active context window
    | 'free';        // --ed-control-border   | acm-pat-free    | Exact max(0, activeLimitTokens - usedTokens) ONLY when BOTH used & limit are exact

export interface ServerBoundInspectTarget {
    readonly inspectRef: string;
    readonly principalScope: 'ide_webview_ipc' | 'sidecar_session' | 'sidecar_sdk';
    readonly verifiedPrincipalId: string;
    readonly sessionId: string;
    readonly boundWindowId: string;
    readonly accountHash: string;
    readonly kind: 'static_file' | 'transcript_step' | 'skill_frontmatter' | 'mcp_config_summary';
    readonly expectedDev?: number;
    readonly expectedIno?: number;
    readonly expectedMtimeMs?: number;
    readonly expectedSize?: number;
    readonly cascadeId?: string;
    readonly branchId?: string;
    readonly recordByteOffset?: number;
    readonly recordByteLength?: number;
    readonly stepIndex?: number;
    readonly toolCallIndex?: number;
    readonly field?: 'content' | 'thinking' | 'tool_args' | 'tool_result' | 'checkpoint';
    readonly fileSlot?: 'active_global_rules' | 'workspace_gemini' | 'workspace_agents' | 'mcp_config' | 'skill';
    readonly skillId?: string;
}

export interface SanitizedMcpServerSummary {
    readonly serverName: string;
    readonly transport: 'stdio' | 'sse' | 'http' | 'unknown';
    readonly enabled: boolean;
    readonly commandBasename: string | null;
    readonly argCount: number;
    readonly envKeyNames: readonly string[];
}

export interface ContextPartitionItem {
    readonly id: string;
    readonly partition: Exclude<ContextPartitionKey, 'free'>;
    readonly label: string;
    readonly subLabel?: string;
    readonly tag?: 'global' | 'project' | 'skill' | 'mcp' | 'shell' | 'read' | 'checkpoint' | 'media' | 'estimated';
    readonly tokens: number;
    readonly asciiBytes: number | null;
    readonly nonAsciiUtf8Bytes: number | null;
    readonly rawBytes: number | null;
    readonly rawBytesExact: boolean;
    readonly repeatCount: number;
    readonly provenance: DataProvenance;
    readonly slimmingAction?: {
        readonly kind: 'openGlobalRulesEditor' | 'copyTrimAdvice' | 'copyHandoffBrief' | 'jumpToTurn';
        readonly targetId?: string;
        readonly turnIndex?: number;
    };
    readonly inspectRef?: string;
}

export interface ContextPartitionSlice {
    readonly key: ContextPartitionKey;
    readonly tokens: number | null;
    readonly pctOfUsed: number | null;
    readonly pctOfLimit: number | null;
    readonly waffleCells: number | null;
    readonly provenance: DataProvenance;
    readonly items: readonly ContextPartitionItem[];
}

export interface ContextHealthScorecard {
    readonly status: 'ready' | 'fresh_empty';
    readonly overallScore: number | null;
    readonly grade: 'excellent' | 'good' | 'fair' | 'needs_care' | 'no_data';
    readonly subScores: {
        readonly cache: number | null;
        readonly leanStart: number | null;
        readonly pace: number | null;
        readonly reliability: number | null;
    };
    readonly headroomTurns: number | null;
    readonly medianTurnDeltaTokens: number | null;
}

export interface EmpiricalCacheReadout {
    readonly providerModel: CacheProviderModel;
    readonly band: EmpiricalCacheBand;
    readonly tokenReusePct: number | null;
    readonly tokenReuseDisplay1Dec?: string | null;
    readonly prefixRetentionPct: number | null;
    readonly netCostSavingsPct: number | null;
    readonly costUsdWithCache: number | null;
    readonly costUsdWithoutCache: number | null;
    readonly idleSecondsSinceLastCall: number | null;
    readonly survivalEstimatePct?: number | null;
    readonly writeTierProvenance?: 'none' | 'explicit_split' | 'inferred_5m' | 'inferred_1h' | 'unknown_assumed_5m';
    readonly isWriteCostEstimated?: boolean;
    readonly modelFamilyEpochId?: string | null;
}

export interface NativeTurnWaterfall {
    readonly callKey: string;
    readonly cascadeId: string;
    readonly branchId: string;
    readonly stepIndex: number;
    readonly turnIndex: number;
    readonly timestampMs: number | null;
    readonly timestampSource: 'gm_exact' | 'transcript_fused' | 'unavailable';
    readonly modelDisplay: string;
    readonly apiProvider: string;
    readonly isRewound: boolean;
    readonly isCompactionTurn: boolean;
    readonly stages: {
        readonly idleGapMs: number | null;
        readonly gapUnavailableReason?: 'missing_timestamps' | 'concurrent_overlap' | null;
        readonly cacheCheckState: EmpiricalCacheReadout;
        readonly ttftMs: number | null;
        readonly thinkingMsEst: number | null;
        readonly decodeMsEst: number | null;
        readonly totalStreamingMs: number | null;
        readonly activeCallDurationMs: number | null;
        readonly durationProvenance: 'measured' | 'lower_bound' | 'unavailable';
        readonly toolExecutionGapMs: number | null;
    };
    readonly decodeTokPerSec: number | null;
    readonly speedUnavailableReason: 'short_sample' | 'waiting_ttft' | 'zero_output' | 'missing_timing' | null;
    readonly costUsdWithCache: number | null;
    readonly costUsdWithoutCache: number | null;
    readonly netCacheCostDeltaPct: number | null;
    readonly toolCalls: readonly { readonly name: string; readonly argBytes: number; readonly resultBytes: number }[];
    readonly retryCount: number;
    readonly hasError: boolean;
    readonly stopReason: string | null;
}

export interface ObservedHostFocus {
    readonly cascadeId: string;
    readonly observedAtMs: number;
}

export interface SwarmFocusLockState {
    readonly observedHostFocus: ObservedHostFocus | null;
    readonly lockedRootId: string | null;
    readonly inspectedMemberId: string | null;
}

export interface SwarmWorkerSummary {
    readonly cascadeId: string;
    readonly parentCascadeId: string | null;
    readonly memberName: string;
    readonly role: string;
    readonly modelDisplay: string;
    readonly status: string;
    readonly killed: boolean;
    readonly contextPct: number | null;
    readonly handleGen?: number;
    readonly memberHandle?: string;
}

/** Single-Source Session Display Projection — drives all 7 tabs & 4 GUI ambient surfaces synchronously. */
export interface ProjectedSessionObservation {
    readonly subjectCascadeId: string;
    readonly rootCascadeId: string;
    readonly isInspectingChildWorker: boolean;
    readonly basis: 'compaction' | 'native';
    readonly usedTokens: number | null;
    readonly usedTokensProvenance: DataProvenance;
    readonly limitTokensProvenance: 'exact' | 'catalog_fallback' | 'unavailable';
    readonly effectiveBaselineStatus: 'measured_turn1' | 'static_fallback_estimated' | 'unavailable';
    readonly rawTurn1Measured: boolean;
    readonly compactionLimit: number | null;
    readonly nativeLimit: number | null;
    readonly activeLimitTokens: number | null;
    readonly rawDisplayPct: number | null;
    readonly rawCompactionPct: number | null;
    readonly severity: 'normal' | 'warning' | 'critical' | 'overflow' | 'unavailable';
    readonly compactionProximityNotice: boolean;
    readonly watermarks: readonly {
        readonly kind: 'long_ctx_200k_ref' | 'billing_tier' | 'compaction_line';
        readonly tokens: number;
        readonly pctOfBar: number;
    }[];
    readonly headroomTurns: number | null;
    readonly providerFamily: 'gemini' | 'anthropic' | 'other';
    readonly primaryQuotaPoolId: string | null;
    readonly empiricalCache: EmpiricalCacheReadout;
    readonly activeWorkers: readonly SwarmWorkerSummary[];
}

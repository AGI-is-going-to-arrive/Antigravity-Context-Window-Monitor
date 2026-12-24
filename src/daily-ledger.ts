// ─── Daily Ledger ────────────────────────────────────────────────────────────
// Incremental GM call ledger: records every new GM call in real-time,
// bucketed by date + account email. Does not depend on LS keeping
// conversations in memory — once a call is recorded, it's permanent
// until midnight rollover.
//
// Lifecycle:
//   fetchAll() → getNewCallsSinceLastRecord() → ledger.recordCalls()  (real-time)
//   quota reset → ledger.settleForQuotaReset()                        (per-pool settle)
//   midnight   → ledger.rollover() → DailyStore                      (day-end flush)

import type { GMCallEntry } from './gm-tracker';
import {
    addCacheWriteSplit, addCacheWriteTotals, cacheWriteSplit, type CacheWriteSplit, type CacheWriteTotals,
} from './gm/types';
import { expandKnownQuotaPoolModelIds, getQuotaPoolKey, normalizeModelDisplayName, resolveModelId } from './models';
import { buildGMArchiveKey, isValidCallTimestamp } from './gm/parser';
import { findPricingForDate, costFromTokens, hasUnavailableCacheWrites, selectPricingModel } from './pricing-store';
import { isValidDecodeSpeedSample } from './telemetry-metrics';
import {
    aggregateSwarmGroupCost,
    type SwarmCostCallLike,
    type SwarmGroupCostSummary,
} from './core/swarm-registry';

// ─── Types ───────────────────────────────────────────────────────────────────

/** Canonical workspace key for legacy or unattributable usage records (never smeared across projects). */
export const UNATTRIBUTED_WORKSPACE_KEY = '__unattributed__';

/** Origin surface where usage was captured (backward-compatible; legacy records default to 'unknown'). */
export type UsageSurface = 'app' | 'ide' | 'cli' | 'unknown';

/** Normalize raw surface strings (e.g. 'app-sidecar', 'vscode', 'desktop') to canonical UsageSurface. */
export function normalizeUsageSurface(raw?: string | null): UsageSurface {
    if (!raw || typeof raw !== 'string') { return 'unknown'; }
    const v = raw.trim().toLowerCase();
    if (!v) { return 'unknown'; }
    if (v === 'app' || v === 'app-sidecar' || v === 'desktop' || v === 'antigravity-app') { return 'app'; }
    if (v === 'ide' || v === 'vscode' || v === 'antigravity-ide') { return 'ide'; }
    if (v === 'cli' || v === 'agy-cli' || v === 'antigravity-cli') { return 'cli'; }
    return 'unknown';
}

/** Per-surface aggregated usage breakdown within a bucket, settled entry, or archived cycle. */
export interface SurfaceUsageStats extends CacheWriteSplit {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    credits: number;
    estimatedCost: number;
}

/** Per-workspace aggregated usage breakdown captured at ingestion time (never proportionally smeared). */
export interface WorkspaceUsageStats extends CacheWriteSplit {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    credits: number;
    /** Known USD cost across priced calls (unpriced calls contribute 0 here and increment `unpricedCalls`). */
    knownCostUsd: number;
    /** Count of calls whose model had no resolved pricing at evaluation time. */
    unpricedCalls: number;
    /** Optional host/remote authority (e.g. `'local'`, `'wsl+ubuntu'`, `'ssh-remote+box'`). */
    authority?: string;
    /** Exact per-surface usage split within this workspace. */
    bySurface?: Partial<Record<UsageSurface, SurfaceUsageStats>>;
}

/** Normalize a workspace path/URI + optional remote authority into a stable workspace key.
 *  Preserves case (POSIX/APFS/WSL safe) and authority (prevents WSL/SSH collisions).
 *  Empty/missing/legacy workspaces map explicitly to `UNATTRIBUTED_WORKSPACE_KEY` (`'__unattributed__'`). */
export function normalizeWorkspaceKey(
    workspace?: string | null,
    authority?: string | null,
): string {
    const rawWs = typeof workspace === 'string' ? workspace.trim() : '';
    if (!rawWs || rawWs === UNATTRIBUTED_WORKSPACE_KEY) {
        return UNATTRIBUTED_WORKSPACE_KEY;
    }
    let clean = rawWs;
    // Strip file:// scheme while preserving path case and Windows drive letters
    if (/^file:\/\//i.test(clean)) {
        try {
            const u = new URL(clean);
            const pathname = decodeURIComponent(u.pathname || '');
            clean = u.hostname ? `//${u.hostname}${pathname}` : pathname;
            // file:///C:/path -> C:/path
            if (/^\/[A-Za-z]:\//.test(clean)) {
                clean = clean.slice(1);
            }
        } catch {
            clean = clean.replace(/^file:\/\//i, '');
        }
    }
    // Strip trailing slashes except root '/' or drive root 'C:/' / 'C:\'
    if (clean.length > 1 && !/^[A-Za-z]:[\\/]$/.test(clean)) {
        clean = clean.replace(/[\\/]+$/, '');
    }
    if (!clean || clean === UNATTRIBUTED_WORKSPACE_KEY) {
        return UNATTRIBUTED_WORKSPACE_KEY;
    }
    const cleanAuth = typeof authority === 'string' ? authority.trim() : '';
    if (cleanAuth && cleanAuth.toLowerCase() !== 'local') {
        const prefix = `${cleanAuth}::`;
        return clean.startsWith(prefix) ? clean : `${prefix}${clean}`;
    }
    return clean;
}

/** Derive a human-readable short project display label from a canonical workspace key. */
export function deriveWorkspaceDisplayLabel(workspaceKey: string): string {
    const clean = (workspaceKey || '').trim();
    if (!clean || clean === UNATTRIBUTED_WORKSPACE_KEY) {
        return 'Unattributed';
    }
    let authorityPrefix = '';
    let pathPart = clean;
    const sepIdx = clean.indexOf('::');
    if (sepIdx > 0) {
        authorityPrefix = clean.slice(0, sepIdx);
        pathPart = clean.slice(sepIdx + 2);
    }
    const trimmed = pathPart.replace(/[\\/]+$/, '');
    const segments = trimmed.split(/[\\/]/).filter(Boolean);
    const base = segments.length > 0 ? segments[segments.length - 1] : (pathPart || clean);
    return authorityPrefix ? `${base} (${authorityPrefix})` : base;
}

/** Additive timing and cache-hit telemetry carried per model in ledger & settled entries */
export interface LedgerModelTelemetry {
    ttftSum: number;
    ttftCount: number;
    minTTFT?: number;
    maxTTFT?: number;
    streamingSum: number;
    streamingCount: number;
    timedOutputTokens: number;
    timedStreamingSeconds: number;
    cacheHitCalls: number;
}

/** Per-model statistics within a ledger bucket */
export interface LedgerModelStats extends CacheWriteSplit {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    credits: number;
    estimatedCost: number;
    /** Sum of valid ttftSeconds (> 0) across calls (optional for v1 compat) */
    ttftSum?: number;
    /** Count of calls with valid ttftSeconds > 0 (optional for v1 compat) */
    ttftCount?: number;
    /** Minimum valid ttftSeconds (> 0) observed (optional for v1 compat) */
    minTTFT?: number;
    /** Maximum valid ttftSeconds (> 0) observed (optional for v1 compat) */
    maxTTFT?: number;
    /** Sum of valid streamingSeconds (> 0) across calls (optional for v1 compat) */
    streamingSum?: number;
    /** Count of calls with valid streamingSeconds > 0 (optional for v1 compat) */
    streamingCount?: number;
    /** Sum of outputTokens across speed-valid calls (optional for v1 compat) */
    timedOutputTokens?: number;
    /** Sum of streamingSeconds across speed-valid calls (optional for v1 compat) */
    timedStreamingSeconds?: number;
    /** Count of calls with cacheReadTokens > 0 (optional for v1 compat) */
    cacheHitCalls?: number;
}

/** Per-call data retained so quota-reset settlement can split by reset cutoff. */
export interface LedgerRecordedCall extends CacheWriteSplit {
    callId: string;
    createdAt: string;
    createdAtMs: number;
    modelId: string;
    modelKey: string;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    credits: number;
    estimatedCost: number;
    /** Valid ttftSeconds (> 0) for timing preservation across settlement (optional for v1 compat) */
    ttftSeconds?: number;
    /** Valid streamingSeconds (> 0) for timing preservation across settlement (optional for v1 compat) */
    streamingSeconds?: number;
    /** Origin surface where this call was captured (optional for v1 compat) */
    surface?: UsageSurface;
    /** Account identifier captured once at ingestion time (optional for v1 compat) */
    account?: string;
    /** Host/remote authority (e.g. `'local'`, `'wsl+ubuntu'`, `'ssh-remote+box'`) captured at ingestion (optional for v1 compat) */
    authority?: string;
    /** Conversation cascadeId captured once at ingestion time (optional for v1 compat) */
    cascadeId?: string;
    /** Canonical workspace key captured once at ingestion time (or `'__unattributed__'` when absent) */
    workspace?: string;
    /** True when the call's model had no resolved pricing at ingestion time (`estimatedCost === 0`) */
    unpriced?: boolean;
    /** Optional 0-based ordinal of this step within the same `executionId` in its conversation (`0` = first occurrence). */
    execStepOrdinal?: number;
    /** True when `account` was fallback-stamped on post-switch/historical GM hydration rather than verified live ownership (#R3.6a). */
    accountInferred?: boolean;
}

/** A single account bucket within a day */
export interface LedgerAccountBucket extends CacheWriteTotals {
    accountEmail: string;
    totalCalls: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalThinkingTokens: number;
    totalCacheRead: number;
    totalCacheCreation: number;
    totalCredits: number;
    totalEstimatedCost: number;
    /** Per-model breakdown (key = display name) */
    modelStats: Record<string, LedgerModelStats>;
    /** Call IDs already recorded — prevents double-counting */
    recordedCallIds: string[];
    /** Accepted calls retained for cutoff-aware quota settlement */
    recordedCalls: LedgerRecordedCall[];
    /** Dominant/latest known origin surface for this bucket (optional for v1 compat) */
    surface?: UsageSurface;
    /** Per-surface usage breakdown when tagged calls are present (optional for v1 compat) */
    surfaceBreakdown?: Partial<Record<UsageSurface, SurfaceUsageStats>>;
    /** Per-workspace attribution breakdown captured at ingestion time (optional for v1 compat) */
    workspaceBreakdown?: Record<string, WorkspaceUsageStats>;
}

/** A settled (quota-reset) entry — frozen snapshot of a pool's data at reset time */
export interface LedgerSettledEntry extends CacheWriteTotals {
    /** ISO timestamp when settlement occurred */
    settledAt: string;
    /** Account email */
    accountEmail: string;
    /** Model IDs in the settled pool */
    poolModelIds: string[];
    /** Display names of models in the settled pool */
    poolModelLabels: string[];
    /** Settled statistics */
    totalCalls: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalThinkingTokens: number;
    totalCacheRead: number;
    totalCacheCreation: number;
    totalCredits: number;
    totalEstimatedCost: number;
    /** Optional reset boundary used for this settlement */
    settledCutoffTime?: number;
    /** Per-model call counts (key = display name) */
    modelCalls: Record<string, number>;
    /** Per-model token & cost totals preserved across quota settlement so custom pricing
     *  and Orchestrator billing mode changes can recalculate dynamically (optional for v1 compat). */
    modelStats?: Record<string, LedgerModelStats>;
    /** Per-model additive timing & cache-hit telemetry preserved across quota settlement (optional for v1 compat) */
    modelTelemetry?: Record<string, LedgerModelTelemetry>;
    /** Dominant/origin surface for this settled entry (optional for v1 compat) */
    surface?: UsageSurface;
    /** Per-surface usage breakdown preserved across settlement (optional for v1 compat) */
    surfaceBreakdown?: Partial<Record<UsageSurface, SurfaceUsageStats>>;
    /** Per-workspace attribution breakdown preserved across settlement (optional for v1 compat) */
    workspaceBreakdown?: Record<string, WorkspaceUsageStats>;
    /** Accepted calls settled into this entry for lossless cross-host settlement merge (optional for v1 compat) */
    settledCalls?: LedgerRecordedCall[];
    /** Canonical call IDs settled into this entry for deduplication across hosts and late replays (optional for v1 compat) */
    recordedCallIds?: string[];
}

/** Full day entry containing active buckets + settled entries */
export interface LedgerDayData {
    dateKey: string;
    /** Per-account active buckets */
    accounts: Record<string, LedgerAccountBucket>;
    /** Settled entries from quota resets */
    settled: LedgerSettledEntry[];
}

/** Per-entry outcome reported by `DailyLedger.recordCallsDetailed`. */
export type RecordCallStatus = 'added' | 'duplicate' | 'rejected_terminal' | 'retryable';

/** Detailed batch recording result enabling non-deadlocking cursor advancement. */
export interface RecordCallsDetailedResult {
    added: number;
    /** Previously queued calls inserted before this batch. A retry can itself be a duplicate. */
    stagedAdded?: number;
    statuses: RecordCallStatus[];
    /** Length of the leading prefix whose status is 'added' | 'duplicate' | 'rejected_terminal'. */
    contiguousAdvanceCount: number;
}

/** Serialized state for persistence */
export interface DailyLedgerState {
    version: 1;
    dateKey: string;
    accounts: Record<string, LedgerAccountBucket>;
    settled: LedgerSettledEntry[];
    /** Optional late-arriving cross-midnight buckets keyed by true local YYYY-MM-DD (omitted when empty). */
    lateDays?: Record<string, Record<string, LedgerAccountBucket>>;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function toLocalDateKey(date: Date = new Date()): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * Convert a dateKey like "2026-05-29" to the Unix timestamp (ms) of
 * midnight local time on that date.
 * Returns 0 on parse failure (caller treats 0 as "no filter").
 */
function dateKeyToDayStartMs(dateKey: string, dayOffset = 0): number {
    const parts = dateKey.split('-');
    if (parts.length !== 3) { return 0; }
    const [y, m, d] = parts.map(p => parseInt(p, 10));
    if (isNaN(y) || isNaN(m) || isNaN(d)) { return 0; }
    return new Date(y, m - 1, d + dayOffset, 0, 0, 0, 0).getTime();
}
const dateKeyToStartOfDayMs = (dateKey: string): number => dateKeyToDayStartMs(dateKey, 0);
const dateKeyToNextDayStartMs = (dateKey: string): number => dateKeyToDayStartMs(dateKey, 1);

/** Bounded cross-midnight late-arrival window: calls up to 48 hours old arriving after rollover still bucket into their true local date. */
export const LATE_CROSS_MIDNIGHT_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * Normalize a raw dedupKey/callId into a durable logical call ID independent of mutable
 * array indices.
 * - Legacy fingerprinted key `<cascadeId>:<index>|<fingerprint>` → `<cascadeId>|<fingerprint>`.
 * - Durable fingerprinted key `<cascadeId>|<fingerprint>` → unchanged.
 * - Legacy index-only key `<cascadeId>:<index>` (no `|`) → unchanged (still clearable on revert).
 */
export function canonicalLogicalCallId(rawId: string): string {
    if (!rawId) { return ''; }
    const pipeIdx = rawId.indexOf('|');
    if (pipeIdx <= 0) {
        return rawId;
    }
    const prefix = rawId.slice(0, pipeIdx);
    const strippedPrefix = prefix.replace(/:\d+$/, '');
    if (!strippedPrefix) {
        return rawId;
    }
    return `${strippedPrefix}${rawId.slice(pipeIdx)}`;
}

/** A call entry with an externally-provided dedup key.
 *  The tracker supplies a durable logical dedupKey (`<cascadeId>|<fingerprint>`) independent
 *  of mutable array indices, plus optional cursor metadata (`cascadeId`, `callIndex`). */
export interface LedgerCallEntry {
    call: GMCallEntry;
    /** Externally-provided unique logical call key. Used for dedup. */
    dedupKey: string;
    /** Optional origin surface ('app' | 'ide' | 'cli' | 'unknown'). */
    surface?: UsageSurface;
    /** Optional conversation ID for per-conversation cursor advancement & attribution. */
    cascadeId?: string;
    /** Optional array index hint within the conversation's calls[] snapshot for contiguous cursor tracking. */
    callIndex?: number;
    /** Optional account identifier override at ingestion time (falls back to `call.accountEmail`). */
    account?: string;
    /** Optional legacy alias for `account`. */
    accountEmail?: string;
    /** Optional host/remote authority (e.g. `'local'`, `'wsl+ubuntu'`, `'ssh-remote+host'`) recorded at ingestion. */
    authority?: string;
    /** Optional workspace root/path recorded once at ingestion (absent maps to `'__unattributed__'`). */
    workspace?: string;
    /** Optional 0-based ordinal of this step within the same `executionId` in its conversation (`0` = first occurrence). */
    execStepOrdinal?: number;
    /** True when `account` was fallback-stamped on post-switch/historical GM hydration rather than verified live ownership (#R3.6a). */
    accountInferred?: boolean;
}

function extractCallValidStepAnchor(stepIndices: readonly number[] | undefined | null): number | null {
    if (!Array.isArray(stepIndices) || stepIndices.length === 0) { return null; }
    let anchor = Infinity;
    for (const s of stepIndices) {
        if (Number.isSafeInteger(s) && s >= 0 && s < anchor) {
            anchor = s;
        }
    }
    return Number.isFinite(anchor) ? anchor : null;
}

/** Fallback: build a high-entropy dedup key from call fields when dedupKey is not provided.
 *  Qualifies `executionId` with the minimum valid step index so multi-step turns sharing one
 *  `executionId` never collapse calls #2..N onto call #1 (Issue #89). */
function fallbackCallId(call: GMCallEntry): string {
    if (call.executionId) {
        const anchorStep = extractCallValidStepAnchor(call.stepIndices);
        if (anchorStep !== null) {
            return `exec:${call.executionId}|step:${anchorStep}`;
        }
        return [
            `exec:${call.executionId}`,
            'nostep',
            `created:${call.createdAt || ''}`,
            `in:${call.inputTokens}`,
            `out:${call.outputTokens}`,
            `think:${call.thinkingTokens}`,
            `cache:${call.cacheReadTokens}`,
        ].join('|');
    }
    const base = buildGMArchiveKey(call);
    const ttft = typeof call.ttftSeconds === 'number' && Number.isFinite(call.ttftSeconds) && call.ttftSeconds > 0
        ? call.ttftSeconds.toFixed(3)
        : '0';
    const stream = typeof call.streamingSeconds === 'number' && Number.isFinite(call.streamingSeconds) && call.streamingSeconds > 0
        ? call.streamingSeconds.toFixed(3)
        : '0';
    return `${base}|in:${call.inputTokens}|out:${call.outputTokens}|th:${call.thinkingTokens}|cr:${call.cacheReadTokens}|cc:${call.cacheCreationTokens}|cred:${call.credits}|ssi:${call.startStepIndex}|ctx:${call.contextTokensUsed || 0}|sr:${call.stopReason || ''}|ttft:${ttft}|st:${stream}|acct:${call.accountEmail || ''}`;
}

/** Parsed logical `executionId` identity across legacy v1.18.3 (`exec:<id>`) and v1.18.4 (`exec:<id>|step:<s>`) keys. */
export interface ParsedExecDedupIdentity {
    /** Conversation / cascade scope (`''` when unscoped). */
    scope: string;
    /** Raw backend `executionId` without `exec:` prefix or `|step:...` suffix. */
    execId: string;
    /** True when the ID is a pre-v1.18.4 bare `exec`-only key lacking `|step:` / `|nostep|`. */
    isLegacyExecOnly: boolean;
    /** Canonical legacy group key (`${scope}|exec:${execId}` when scoped, `exec:${execId}` when unscoped). */
    groupKey: string;
}

/**
 * Parse either a pre-v1.18.4 bare `exec`-only dedup key (`<cascadeId>|exec%3A<id>`, `exec:<id>`, or `<id>`)
 * or a v1.18.4 step-qualified key (`<cascadeId>|exec%3A<id>%7Cstep%3A<s>`, `exec:<id>|step:<s>`) into a
 * normalized {@link ParsedExecDedupIdentity}. Returns `null` for `archive|...`, `cli-db:...`, `cli-json:...`,
 * or legacy `<cascadeId>:<index>` keys.
 */
export function parseExecDedupIdentity(rawId: string): ParsedExecDedupIdentity | null {
    const canon = canonicalLogicalCallId((rawId || '').trim());
    if (!canon || canon.startsWith('archive|') || canon.startsWith('cli-db:') || canon.startsWith('cli-json:')) {
        return null;
    }
    const build = (scope: string, rest: string): ParsedExecDedupIdentity | null => {
        if (!rest) { return null; }
        const sub = rest.indexOf('|');
        const execId = sub < 0 ? rest : rest.slice(0, sub);
        if (!execId) { return null; }
        return { scope, execId, isLegacyExecOnly: sub < 0, groupKey: scope ? `${scope}|exec:${execId}` : `exec:${execId}` };
    };
    if (canon.startsWith('exec:')) {
        return build('', canon.slice(5));
    }
    const pipeIdx = canon.indexOf('|');
    if (pipeIdx > 0) {
        try {
            const dec = decodeURIComponent(canon.slice(pipeIdx + 1));
            return dec.startsWith('exec:') ? build(canon.slice(0, pipeIdx), dec.slice(5)) : null;
        } catch {
            return null;
        }
    }
    return /:\d+$/.test(canon) ? null : { scope: '', execId: canon, isLegacyExecOnly: true, groupKey: `exec:${canon}` };
}

export function isLegacyExecOnlyDedupId(rawId: string): boolean {
    return Boolean(parseExecDedupIdentity(rawId)?.isLegacyExecOnly);
}

export interface LegacyMatchableCall {
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    createdAt?: string;
    execStepOrdinal?: number;
}

export function extractStepAnchorFromCallId(rawCallId: string): number | null {
    if (!rawCallId) { return null; }
    const canon = canonicalLogicalCallId(rawCallId);
    let dec = canon;
    try { dec = decodeURIComponent(canon); } catch { /* ignore */ }
    const m = dec.match(/\|step:(\d+)(?:\||$)/);
    return m ? Number(m[1]) : null;
}

export function legacyRecordedCallMatchesIncoming(
    legacyCall: LegacyMatchableCall,
    incomingCall: LegacyMatchableCall,
): boolean {
    if (
        legacyCall.inputTokens !== incomingCall.inputTokens
        || legacyCall.outputTokens !== incomingCall.outputTokens
        || legacyCall.thinkingTokens !== incomingCall.thinkingTokens
        || legacyCall.cacheReadTokens !== incomingCall.cacheReadTokens
        || legacyCall.cacheCreationTokens !== incomingCall.cacheCreationTokens
    ) {
        return false;
    }
    const oldDate = legacyCall.createdAt || '';
    const newDate = incomingCall.createdAt || '';
    return !(isValidCallTimestamp(oldDate) && isValidCallTimestamp(newDate)) || Date.parse(oldDate) === Date.parse(newDate);
}

export function collapseLegacyExecRecordedCalls<T extends LegacyMatchableCall & { callId: string }>(
    calls: readonly T[],
): T[] {
    if (calls.length <= 1) { return [...calls]; }
    const parsedList = calls.map(c => parseExecDedupIdentity(c?.callId || ''));
    if (!parsedList.some(p => p?.isLegacyExecOnly) || !parsedList.some(p => p && !p.isLegacyExecOnly)) {
        return [...calls];
    }
    const cloned = calls.map(c => ({ ...c }));
    const stepAnchors = cloned.map(c => extractStepAnchorFromCallId(c?.callId || ''));
    const claimed = new Set<number>();
    const dropped = new Set<number>();

    for (let i = 0; i < cloned.length; i++) {
        const lp = parsedList[i];
        if (!lp?.isLegacyExecOnly) { continue; }
        let matchIdx = -1;
        let bestScopeRank = Infinity;
        let bestOrdRank = Infinity;
        let bestAnchorRank = Infinity;
        for (let j = 0; j < cloned.length; j++) {
            if (i === j || claimed.has(j)) { continue; }
            const sp = parsedList[j];
            if (!sp || sp.isLegacyExecOnly || lp.execId !== sp.execId) { continue; }
            if (lp.scope !== sp.scope && lp.scope !== '' && sp.scope !== '') { continue; }
            const candOrd = cloned[j].execStepOrdinal;
            if (typeof candOrd === 'number' && candOrd > 0) { continue; }
            if (legacyRecordedCallMatchesIncoming(cloned[i], cloned[j])) {
                const scopeRank = lp.scope === sp.scope ? 0 : 1;
                const ordRank = typeof candOrd === 'number' && candOrd >= 0 ? candOrd : Infinity;
                const anchorRank = stepAnchors[j] ?? Infinity;
                if (
                    scopeRank < bestScopeRank
                    || (scopeRank === bestScopeRank && ordRank < bestOrdRank)
                    || (scopeRank === bestScopeRank && ordRank === bestOrdRank && anchorRank < bestAnchorRank)
                ) {
                    matchIdx = j;
                    bestScopeRank = scopeRank;
                    bestOrdRank = ordRank;
                    bestAnchorRank = anchorRank;
                }
            }
        }
        if (matchIdx >= 0) {
            claimed.add(matchIdx);
            dropped.add(i);
            const target = cloned[matchIdx] as Record<string, unknown>;
            const source = cloned[i] as Record<string, unknown>;
            if (!isValidCallTimestamp(String(target.createdAt || '')) && isValidCallTimestamp(String(source.createdAt || ''))) {
                target.createdAt = source.createdAt;
                if (typeof source.createdAtMs === 'number' && source.createdAtMs > 0) { target.createdAtMs = source.createdAtMs; }
            }
            if ((typeof target.estimatedCost !== 'number' || target.estimatedCost <= 0)
                && typeof source.estimatedCost === 'number' && source.estimatedCost > 0) {
                target.estimatedCost = source.estimatedCost;
                delete target.unpriced;
            }
            if ((!target.surface || target.surface === 'unknown')
                && typeof source.surface === 'string' && source.surface !== 'unknown') {
                target.surface = source.surface;
            }
            const writes = cacheWriteSplit(target.cacheCreation5mTokens ?? source.cacheCreation5mTokens,
                target.cacheCreation1hTokens ?? source.cacheCreation1hTokens);
            if ((writes.cacheCreation5mTokens ?? 0) + (writes.cacheCreation1hTokens ?? 0) <= cloned[matchIdx].cacheCreationTokens) {
                Object.assign(target, writes);
            }
            for (const k of ['ttftSeconds', 'streamingSeconds', 'surface', 'account', 'authority', 'cascadeId', 'workspace']) {
                if (target[k] === undefined && source[k] !== undefined) { target[k] = source[k]; }
            }
        }
    }
    return dropped.size === 0 ? cloned : cloned.filter((_, idx) => !dropped.has(idx));
}

export function pruneCollapsedLegacyRecordedCallIds(
    recordedCallIds: readonly string[],
    collapsedCalls: readonly { callId: string }[],
): string[] {
    const legGroups = new Set<string>();
    const stepGroups = new Set<string>();
    const stepExecs = new Set<string>();
    for (const c of collapsedCalls) {
        const p = parseExecDedupIdentity(c?.callId || '');
        if (!p) { continue; }
        if (p.isLegacyExecOnly) { legGroups.add(p.groupKey); }
        else { stepGroups.add(p.groupKey); stepExecs.add(p.execId); }
    }
    if (stepGroups.size === 0) { return [...recordedCallIds]; }
    return recordedCallIds.filter(rawId => {
        const p = parseExecDedupIdentity(rawId);
        if (!p?.isLegacyExecOnly || legGroups.has(p.groupKey)) { return true; }
        return !(stepGroups.has(p.groupKey) || (p.scope === '' && stepExecs.has(p.execId)));
    });
}

/**
 * Compute per-call estimated cost using the concrete model identity, with
 * responseModel/display fallbacks for incomplete historical records.
 *
 * Deliberately uses the built-in table only. This value is persisted, and two windows
 * can hold different custom prices (the durable store is read once at construction and
 * has no watcher), so pricing it per-window would make the same day serialize to
 * different numbers and flip back and forth under last-writer-wins. Custom prices are
 * applied where the number is read instead — see the Pricing tab and
 * `buildGMSummaryFromLedger`, which re-price from the token counts kept alongside.
 */
function estimateCallCostDetail(call: GMCallEntry, dateKey: string): { cost: number; priced: boolean } {
    const at = call.createdAt || (call.cacheCreation5mTokens || call.cacheCreation1hTokens ? '' : dateKey);
    const fallback = selectPricingModel(call.modelDisplay, call.responseModel);
    const pr = findPricingForDate(selectPricingModel(call.model, fallback), {}, at);
    return pr && !hasUnavailableCacheWrites(call, pr)
        ? { cost: costFromTokens(call, pr), priced: true } : { cost: 0, priced: false };
}

// The enclosing replay checks establish exact step identity and monotonic
// usage. A late lifetime measurement can classify already counted writes.
function writeGrowth(recorded: LedgerRecordedCall, call: GMCallEntry): CacheWriteSplit | undefined {
    let delta: CacheWriteSplit | undefined;
    for (const key of ['cacheCreation5mTokens', 'cacheCreation1hTokens'] as const) {
        const value = call[key];
        if (value === undefined || !Number.isSafeInteger(value) || value < 0) { continue; }
        if (recorded[key] !== undefined && value <= recorded[key]) { continue; }
        delta ??= {};
        delta[key] = value - (recorded[key] ?? 0);
    }
    if (!delta) { return; }
    const split = (recorded.cacheCreation5mTokens ?? 0) + (recorded.cacheCreation1hTokens ?? 0)
        + (delta.cacheCreation5mTokens ?? 0) + (delta.cacheCreation1hTokens ?? 0);
    return split <= call.cacheCreationTokens ? delta : undefined;
}

function reconcileWriteCost(
    holder: LedgerAccountBucket | LedgerSettledEntry, recorded: LedgerRecordedCall, call: GMCallEntry,
    delta: CacheWriteSplit | undefined, dateKey: string,
) {
    if (delta) {
        addCacheWriteSplit(recorded, delta);
        addCacheWriteTotals(holder, delta.cacheCreation5mTokens, delta.cacheCreation1hTokens);
        const stats = holder.modelStats && Object.hasOwn(holder.modelStats, recorded.modelKey)
            ? holder.modelStats[recorded.modelKey] : undefined;
        if (stats) { addCacheWriteSplit(stats, delta); }
        const surface = normalizeUsageSurface(recorded.surface ?? holder.surface);
        const key = normalizeWorkspaceKey(recorded.workspace, recorded.authority);
        const workspace = holder.workspaceBreakdown && Object.hasOwn(holder.workspaceBreakdown, key)
            ? holder.workspaceBreakdown[key] : undefined;
        for (const row of [holder.surfaceBreakdown?.[surface], workspace, workspace?.bySurface?.[surface]]) {
            if (row) { addCacheWriteSplit(row, delta); }
        }
    }
    if (recorded.cacheCreation5mTokens === undefined && recorded.cacheCreation1hTokens === undefined) {
        return estimateCallCostDetail(call, dateKey);
    }
    return estimateCallCostDetail({
        ...call, createdAt: call.createdAt || recorded.createdAt,
        cacheCreation5mTokens: recorded.cacheCreation5mTokens, cacheCreation1hTokens: recorded.cacheCreation1hTokens,
    }, dateKey);
}

function ledgerAccount(entry: LedgerCallEntry): string {
    return (entry.account ?? entry.accountEmail ?? entry.call.accountEmail ?? '').trim();
}

/** Compare only reliable owners for legacy matching. Leave stored bucket keys untouched. */
function legacyOwner(account: string | undefined, inferred = false): string {
    if (!account || inferred) { return ''; }
    const owner = account.trim();
    return owner.includes('@') ? owner.toLowerCase() : owner;
}

// Same shape as isHashedAccountId in v2-state-projection. Importing the
// projection here would pull the GM tracker back into the ledger.
const projectedOwner = /^acct-[0-9a-f]{24,64}$/;

type LegacyMatch = 'duplicate' | 'retryable' | undefined;

function legacyOwnerMatch(owner: string, incoming: string): LegacyMatch {
    if (!owner || owner === incoming) { return 'duplicate'; }
    // Unverified observations must not advance the cursor past a possible
    // match or consume a confirmed claim before owner rebinding.
    if (!incoming || projectedOwner.test(owner) !== projectedOwner.test(incoming)) { return 'retryable'; }
    return undefined;
}

function resolveCallCascadeId(entry: LedgerCallEntry): string | undefined {
    if (typeof entry.cascadeId === 'string' && entry.cascadeId.trim()) {
        return entry.cascadeId.trim();
    }
    const rawKey = typeof entry.dedupKey === 'string' ? entry.dedupKey.trim() : '';
    if (!rawKey) { return undefined; }
    const pipeIdx = rawKey.indexOf('|');
    if (pipeIdx > 0) {
        const prefix = rawKey.slice(0, pipeIdx).replace(/:\d+$/, '').trim();
        if (prefix && !prefix.startsWith('steps:') && !prefix.startsWith('exec:') && !prefix.startsWith('archive')) {
            return prefix;
        }
    }
    return undefined;
}

function normalizeAuthorityTag(authority?: string | null): string | undefined {
    const clean = typeof authority === 'string' ? authority.trim() : '';
    return clean || undefined;
}

// Reconciliation accepts an undated archive or nostep row only when the
// incoming identity supplies a valid timestamp. The scope is part of the key.
function undatedKey(canon: string, incoming: boolean): string | null {
    let scope = '';
    let identity = canon;
    if (!canon.startsWith('exec:') && !canon.startsWith('archive|')) {
        const split = canon.indexOf('|');
        if (split < 0) { return null; }
        scope = canon.slice(0, split);
        try {
            identity = decodeURIComponent(canon.slice(split + 1));
        } catch {
            return null;
        }
    }
    const isArchive = identity.startsWith('archive|');
    const isNoStepExec = !isArchive && identity.startsWith('exec:') && identity.includes('|nostep|');
    if (!isArchive && !isNoStepExec) { return null; }
    const start = identity.lastIndexOf('|created:');
    const end = identity.indexOf('|in:', start);
    if (start < 0 || end < 0) { return null; }
    if (isValidCallTimestamp(identity.slice(start + '|created:'.length, end)) !== incoming) { return null; }
    return scope + '|' + identity.slice(0, start) + identity.slice(end);
}

type CallIndex = Map<string, LedgerRecordedCall[]>;

function addIndexedCall(index: CallIndex, key: string, row: LedgerRecordedCall): void {
    const rows = index.get(key);
    if (rows) { rows.push(row); } else { index.set(key, [row]); }
}

function removeIndexedCall(index: CallIndex, key: string, row: LedgerRecordedCall): void {
    const rows = index.get(key);
    if (!rows) { return; }
    const pos = rows.indexOf(row);
    if (pos >= 0) { rows.splice(pos, 1); }
    if (!rows.length) { index.delete(key); }
}

function indexCalls(calls: readonly LedgerRecordedCall[], keyOf: (id: string) => string): CallIndex {
    const index: CallIndex = new Map();
    for (const row of calls) { addIndexedCall(index, keyOf(row.callId), row); }
    return index;
}

/** Built lazily on the first non-exact match, scoped to one account and one batch. */
function indexAliases(calls: readonly LedgerRecordedCall[]) {
    const logical: CallIndex = new Map();
    const undated: CallIndex = new Map();
    const legacy: CallIndex = new Map();
    function add(row: LedgerRecordedCall) {
        const canon = canonicalLogicalCallId(row.callId);
        addIndexedCall(logical, canon, row);
        const key = undatedKey(canon, false);
        if (key !== null) { addIndexedCall(undated, key, row); }
        const parsed = parseExecDedupIdentity(row.callId);
        if (parsed?.isLegacyExecOnly) { addIndexedCall(legacy, parsed.execId, row); }
    }
    for (const row of calls) { add(row); }
    function promote(row: LedgerRecordedCall, oldCanon: string, oldExec: string) {
        // A bare execution has no undated key. Its replacement may be a nostep call.
        removeIndexedCall(logical, oldCanon, row);
        removeIndexedCall(legacy, oldExec, row);
        add(row);
    }
    function lookup(canon: string, execId?: string, scope?: string) {
        const matches = logical.get(canon) || [];
        const dated = undated.size && undated.get(undatedKey(canon, true) ?? '');
        const older = execId && legacy.get(execId);
        if (!dated && !older) { return matches; }
        const result = matches.concat(dated || []);
        for (const row of older || []) {
            // A bare legacy ID may already be present in the logical matches.
            if (canonicalLogicalCallId(row.callId) === canon) { continue; }
            const previous = parseExecDedupIdentity(row.callId)!.scope;
            if (!scope || !previous || scope === previous) { result.push(row); }
        }
        return result;
    }
    return { lookup, promote };
}

function sameAmount(left: number, right: number): boolean {
    return Number.isFinite(left) && Number.isFinite(right)
        && Math.abs(left - right) <= Math.max(1e-9, Math.abs(left) * 1e-9, Math.abs(right) * 1e-9);
}

/**
 * Pick the per-model key a ledger bucket is filed under.
 *
 * The key has to survive being written before model labels are available, because the ledger is
 * persisted and later reads merge by key. `normalizeModelDisplayName()` echoes an unresolvable input
 * back unchanged, so using it directly would file a raw `MODEL_PLACEHOLDER_Mxxx` string — and once
 * that string is on disk nothing ever merges it with the same model's named row. Fall through the
 * identifiers a call carries and take the first one that is actually a name; only use a raw
 * identifier when the call offers nothing else.
 */
export function resolveModelKeyForLedger(
    call: Pick<GMCallEntry, 'modelDisplay' | 'model' | 'responseModel'>,
): string {
    const isRaw = (v: string): boolean => /^MODEL_[A-Z0-9_]+$/.test((v || '').trim());
    for (const candidate of [call.modelDisplay, call.model, call.responseModel]) {
        const clean = (candidate || '').trim();
        if (!clean) { continue; }
        const named = normalizeModelDisplayName(clean);
        if (named && !isRaw(named)) { return named; }
    }
    // Nothing resolved to a name. Prefer the responseModel: a catalog id such as
    // 'gemini-3.7-flash-high' at least identifies the model to a human, where a bare placeholder
    // does not. Note this does NOT retroactively merge — rows already written under a catalog id
    // stay under it once later rows start using the display name; it only narrows the window.
    const response = (call.responseModel || '').trim();
    if (response && !isRaw(response)) { return response; }
    return (call.modelDisplay || call.model || call.responseModel || '').trim();
}

function emptyModelStats(): LedgerModelStats {
    return {
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        credits: 0,
        estimatedCost: 0,
        ttftSum: 0,
        ttftCount: 0,
        minTTFT: 0,
        maxTTFT: 0,
        streamingSum: 0,
        streamingCount: 0,
        timedOutputTokens: 0,
        timedStreamingSeconds: 0,
        cacheHitCalls: 0,
    };
}

function addCallTelemetryToModelStats(
    target: LedgerModelStats,
    ttftSeconds: number | undefined,
    streamingSeconds: number | undefined,
    outputTokens: number,
    cacheReadTokens: number,
): void {
    if (typeof ttftSeconds === 'number' && Number.isFinite(ttftSeconds) && ttftSeconds > 0) {
        target.ttftSum = (target.ttftSum || 0) + ttftSeconds;
        target.ttftCount = (target.ttftCount || 0) + 1;
        target.minTTFT = target.minTTFT && target.minTTFT > 0
            ? Math.min(target.minTTFT, ttftSeconds)
            : ttftSeconds;
        target.maxTTFT = Math.max(target.maxTTFT || 0, ttftSeconds);
    }
    if (typeof streamingSeconds === 'number' && Number.isFinite(streamingSeconds) && streamingSeconds > 0) {
        target.streamingSum = (target.streamingSum || 0) + streamingSeconds;
        target.streamingCount = (target.streamingCount || 0) + 1;
        if (isValidDecodeSpeedSample(outputTokens, streamingSeconds, ttftSeconds)) {
            target.timedOutputTokens = (target.timedOutputTokens || 0) + outputTokens;
            target.timedStreamingSeconds = (target.timedStreamingSeconds || 0) + streamingSeconds;
        }
    }
    if (cacheReadTokens > 0) {
        target.cacheHitCalls = (target.cacheHitCalls || 0) + 1;
    }
}

function resolveCallModelId(call: GMCallEntry, modelKey: string): string {
    return resolveModelId(call.model)
        || resolveModelId(call.responseModel || '')
        || resolveModelId(modelKey)
        || call.model
        || call.responseModel
        || modelKey;
}

function callMatchesPool(modelKey: string, modelId: string | undefined, poolModelIds: string[]): boolean {
    const { modelIds: expandedSet, sharedPools } = expandKnownQuotaPoolModelIds(poolModelIds);
    const expandedPoolIds = [...new Set([...poolModelIds, ...expandedSet])];
    const poolModelIdSet = new Set(expandedPoolIds.map(id => id.toLowerCase()));
    if (modelId) {
        if (poolModelIdSet.has(modelId.toLowerCase())) {
            return true;
        }
        const resolvedCallId = resolveModelId(modelId);
        if (resolvedCallId && poolModelIdSet.has(resolvedCallId.toLowerCase())) {
            return true;
        }
        const mPool = getQuotaPoolKey(modelId);
        if ((mPool === 'gemini' || mPool === 'premium') && sharedPools.has(mPool)) {
            return true;
        }
    }
    const resolvedId = resolveModelId(modelKey);
    if (resolvedId && poolModelIdSet.has(resolvedId.toLowerCase())) {
        return true;
    }
    const keyPool = getQuotaPoolKey(modelKey);
    if ((keyPool === 'gemini' || keyPool === 'premium') && sharedPools.has(keyPool)) {
        return true;
    }
    for (const pid of expandedPoolIds) {
        const pidDisplay = normalizeModelDisplayName(pid);
        if (pidDisplay && pidDisplay.toLowerCase() === modelKey.toLowerCase()) {
            return true;
        }
    }
    return false;
}

function addRecordedCallStats(target: LedgerModelStats, call: LedgerRecordedCall): void {
    target.calls++;
    target.inputTokens += call.inputTokens;
    target.outputTokens += call.outputTokens;
    target.thinkingTokens += call.thinkingTokens;
    target.cacheReadTokens += call.cacheReadTokens;
    target.cacheCreationTokens += call.cacheCreationTokens;
    addCacheWriteSplit(target, call);
    target.credits += call.credits;
    target.estimatedCost += call.estimatedCost;
    addCallTelemetryToModelStats(target, call.ttftSeconds, call.streamingSeconds, call.outputTokens, call.cacheReadTokens);
}

const CORE_STAT_KEYS = [
    'calls', 'inputTokens', 'outputTokens', 'thinkingTokens', 'cacheReadTokens', 'cacheCreationTokens', 'credits', 'estimatedCost',
] as const;
const TELEMETRY_SUM_KEYS = [
    'ttftSum', 'ttftCount', 'streamingSum', 'streamingCount', 'timedOutputTokens', 'timedStreamingSeconds', 'cacheHitCalls',
] as const;
const BUCKET_TOTAL_MAP = [
    ['totalCalls', 'calls'], ['totalInputTokens', 'inputTokens'], ['totalOutputTokens', 'outputTokens'],
    ['totalThinkingTokens', 'thinkingTokens'], ['totalCacheRead', 'cacheReadTokens'],
    ['totalCacheCreation', 'cacheCreationTokens'], ['totalCredits', 'credits'], ['totalEstimatedCost', 'estimatedCost'],
] as const;

function addModelStats(target: LedgerModelStats, source: LedgerModelStats): void {
    for (const k of CORE_STAT_KEYS) { target[k] += source[k]; }
    addCacheWriteSplit(target, source);
    for (const k of TELEMETRY_SUM_KEYS) { target[k] = (target[k] || 0) + (source[k] || 0); }
    const sMin = source.minTTFT || 0;
    const tMin = target.minTTFT || 0;
    target.minTTFT = tMin > 0 && sMin > 0 ? Math.min(tMin, sMin) : Math.max(tMin, sMin);
    target.maxTTFT = Math.max(target.maxTTFT || 0, source.maxTTFT || 0);
}

function subtractModelStatsSnapshot(total: LedgerModelStats, represented?: LedgerModelStats): LedgerModelStats {
    const rep = represented || emptyModelStats();
    const out = emptyModelStats();
    for (const k of CORE_STAT_KEYS) { out[k] = Math.max(0, total[k] - rep[k]); }
    for (const k of ['cacheCreation5mTokens', 'cacheCreation1hTokens'] as const) {
        if (total[k] !== undefined && (rep[k] === undefined || total[k] > rep[k])) {
            out[k] = total[k] - (rep[k] ?? 0);
        }
    }
    for (const k of TELEMETRY_SUM_KEYS) { out[k] = Math.max(0, (total[k] || 0) - (rep[k] || 0)); }
    out.minTTFT = (out.ttftCount || 0) > 0 ? (total.minTTFT || 0) : 0;
    out.maxTTFT = (out.ttftCount || 0) > 0 ? (total.maxTTFT || 0) : 0;
    return out;
}

function hasModelStatsData(stats: LedgerModelStats): boolean {
    return CORE_STAT_KEYS.some(k => stats[k] > 0);
}

function parseCallCreatedAtMs(createdAt: string | undefined): number {
    const parsed = Date.parse(createdAt || '');
    return Number.isNaN(parsed) ? Date.now() : parsed;
}

function isRecordedCallBeforeCutoff(call: LedgerRecordedCall, cutoffMs: number | undefined): boolean {
    if (cutoffMs === undefined) { return true; }
    return Number.isFinite(call.createdAtMs) ? call.createdAtMs <= cutoffMs : true;
}

function subtractStatsFromBucket(bucket: LedgerAccountBucket, key: string, stats: LedgerModelStats): void {
    for (const [bk, sk] of BUCKET_TOTAL_MAP) { bucket[bk] = Math.max(0, bucket[bk] - stats[sk]); }
    const activeStats = bucket.modelStats[key];
    if (!activeStats) { return; }
    for (const k of CORE_STAT_KEYS) { activeStats[k] = Math.max(0, activeStats[k] - stats[k]); }
    for (const k of ['cacheCreation5mTokens', 'cacheCreation1hTokens'] as const) {
        if (stats[k] === undefined || activeStats[k] === undefined) { continue; }
        activeStats[k] = Math.max(0, activeStats[k] - stats[k]);
        if (!activeStats[k] && !bucket.recordedCalls.some(c => c.modelKey === key && c[k] !== undefined)) {
            delete activeStats[k];
        }
    }
    for (const k of TELEMETRY_SUM_KEYS) {
        if (activeStats[k] !== undefined || stats[k]) {
            activeStats[k] = Math.max(0, (activeStats[k] || 0) - (stats[k] || 0));
        }
    }
    if (activeStats.calls === 0) {
        delete bucket.modelStats[key];
    } else if ((activeStats.ttftCount || 0) === 0) {
        activeStats.minTTFT = 0;
        activeStats.maxTTFT = 0;
    } else if (Array.isArray(bucket.recordedCalls)) {
        const remainingTtfts = bucket.recordedCalls
            .filter(c => c.modelKey === key && typeof c.ttftSeconds === 'number' && c.ttftSeconds > 0)
            .map(c => c.ttftSeconds!);
        if (remainingTtfts.length > 0) {
            activeStats.minTTFT = Math.min(...remainingTtfts);
            activeStats.maxTTFT = Math.max(...remainingTtfts);
        }
    }
}

function rebuildWriteTotals(holder: CacheWriteTotals, models: Record<string, LedgerModelStats>): void {
    delete holder.totalCacheCreation5m;
    delete holder.totalCacheCreation1h;
    for (const ms of Object.values(models)) {
        addCacheWriteTotals(holder, ms.cacheCreation5mTokens, ms.cacheCreation1hTokens);
    }
}

function emptySurfaceStats(): SurfaceUsageStats {
    return { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, credits: 0, estimatedCost: 0 };
}

function callToSurfaceStats(
    call: CacheWriteSplit & { inputTokens: number; outputTokens: number; thinkingTokens: number; cacheReadTokens: number; cacheCreationTokens: number; credits: number },
    estimatedCost: number,
    calls = 1,
): SurfaceUsageStats {
    return {
        calls, inputTokens: call.inputTokens, outputTokens: call.outputTokens, thinkingTokens: call.thinkingTokens,
        cacheReadTokens: call.cacheReadTokens, cacheCreationTokens: call.cacheCreationTokens, credits: call.credits, estimatedCost,
        ...cacheWriteSplit(call.cacheCreation5mTokens, call.cacheCreation1hTokens),
    };
}

function bucketToSurfaceStats(b: LedgerAccountBucket): SurfaceUsageStats {
    return {
        calls: b.totalCalls, inputTokens: b.totalInputTokens, outputTokens: b.totalOutputTokens, thinkingTokens: b.totalThinkingTokens,
        cacheReadTokens: b.totalCacheRead, cacheCreationTokens: b.totalCacheCreation, credits: b.totalCredits, estimatedCost: b.totalEstimatedCost,
        ...cacheWriteSplit(b.totalCacheCreation5m, b.totalCacheCreation1h),
    };
}

export function addSurfaceStats(target: SurfaceUsageStats, source: SurfaceUsageStats): void {
    for (const k of CORE_STAT_KEYS) { target[k] += source[k]; }
    addCacheWriteSplit(target, source);
}

function subtractWriteSplit(target: CacheWriteSplit, source: CacheWriteSplit): void {
    for (const key of ['cacheCreation5mTokens', 'cacheCreation1hTokens'] as const) {
        if (target[key] === undefined || source[key] === undefined) { continue; }
        if (target[key] > source[key]) { target[key] -= source[key]; }
        else { delete target[key]; }
    }
}

function subtractSurfaceStats(target: SurfaceUsageStats, source: SurfaceUsageStats): void {
    for (const k of CORE_STAT_KEYS) { target[k] = Math.max(0, target[k] - source[k]); }
    subtractWriteSplit(target, source);
}

function hasSurfaceStatsData(stats: SurfaceUsageStats): boolean {
    return CORE_STAT_KEYS.some(k => stats[k] > 0);
}

const FORBIDDEN_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const hasOwnKey = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);
const safeFiniteNonNeg = (v: unknown): number => {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    return Number.isFinite(n) && n >= 0 ? n : 0;
};

export function cloneSurfaceBreakdown(
    breakdown?: Partial<Record<UsageSurface, SurfaceUsageStats>>,
): Partial<Record<UsageSurface, SurfaceUsageStats>> | undefined {
    if (!breakdown || typeof breakdown !== 'object' || Array.isArray(breakdown)) { return undefined; }
    const acc = Object.create(null) as Partial<Record<UsageSurface, SurfaceUsageStats>>;
    let count = 0;
    for (const [key, val] of Object.entries(breakdown)) {
        if (FORBIDDEN_MAP_KEYS.has(key) || !val || typeof val !== 'object' || Array.isArray(val)) { continue; }
        const surf = normalizeUsageSurface(key);
        const existing = hasOwnKey(acc, surf) ? acc[surf]! : emptySurfaceStats();
        addSurfaceStats(existing, {
            calls: safeFiniteNonNeg(val.calls), inputTokens: safeFiniteNonNeg(val.inputTokens),
            outputTokens: safeFiniteNonNeg(val.outputTokens), thinkingTokens: safeFiniteNonNeg(val.thinkingTokens),
            cacheReadTokens: safeFiniteNonNeg(val.cacheReadTokens), cacheCreationTokens: safeFiniteNonNeg(val.cacheCreationTokens),
            ...cacheWriteSplit(val.cacheCreation5mTokens, val.cacheCreation1hTokens),
            credits: safeFiniteNonNeg(val.credits), estimatedCost: safeFiniteNonNeg(val.estimatedCost),
        });
        if (hasSurfaceStatsData(existing)) {
            if (!hasOwnKey(acc, surf)) { count++; }
            acc[surf] = existing;
        }
    }
    return count > 0 ? { ...acc } : undefined;
}

export function dominantUsageSurface(
    breakdown?: Partial<Record<UsageSurface, SurfaceUsageStats>>,
    fallback?: UsageSurface,
): UsageSurface | undefined {
    if (breakdown) {
        let best: UsageSurface | undefined;
        let bestCalls = -1;
        for (const [k, v] of Object.entries(breakdown)) {
            const surf = normalizeUsageSurface(k);
            if (surf === 'unknown' || !v || !hasSurfaceStatsData(v)) { continue; }
            if (v.calls > bestCalls) {
                bestCalls = v.calls;
                best = surf;
            }
        }
        if (best) { return best; }
    }
    return fallback && fallback !== 'unknown' ? fallback : undefined;
}

function emptyWorkspaceStats(authority?: string): WorkspaceUsageStats {
    return {
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        credits: 0,
        knownCostUsd: 0,
        unpricedCalls: 0,
        ...(authority ? { authority } : {}),
    };
}

const WS_STAT_KEYS = [
    'calls', 'inputTokens', 'outputTokens', 'thinkingTokens', 'cacheReadTokens', 'cacheCreationTokens', 'credits', 'knownCostUsd', 'unpricedCalls',
] as const;

export function addWorkspaceStats(target: WorkspaceUsageStats, source: WorkspaceUsageStats): void {
    for (const k of WS_STAT_KEYS) { target[k] += safeFiniteNonNeg(source[k]); }
    addCacheWriteSplit(target, source);
    if (!target.authority && source.authority) { target.authority = source.authority; }
    if (source.bySurface && typeof source.bySurface === 'object' && !Array.isArray(source.bySurface)) {
        if (!target.bySurface) { target.bySurface = {}; }
        for (const [sk, sv] of Object.entries(source.bySurface)) {
            if (FORBIDDEN_MAP_KEYS.has(sk) || !sv || typeof sv !== 'object' || !hasSurfaceStatsData(sv)) { continue; }
            const surf = normalizeUsageSurface(sk);
            const cur = hasOwnKey(target.bySurface, surf) ? target.bySurface[surf]! : emptySurfaceStats();
            addSurfaceStats(cur, sv);
            target.bySurface[surf] = cur;
        }
    }
}

function subtractWorkspaceStats(target: WorkspaceUsageStats, source: WorkspaceUsageStats): void {
    for (const k of WS_STAT_KEYS) { target[k] = Math.max(0, target[k] - source[k]); }
    subtractWriteSplit(target, source);
    if (target.bySurface && source.bySurface) {
        for (const [sk, sv] of Object.entries(source.bySurface)) {
            if (!sv) { continue; }
            const surf = normalizeUsageSurface(sk);
            const cur = target.bySurface[surf];
            if (!cur) { continue; }
            subtractSurfaceStats(cur, sv);
            if (!hasSurfaceStatsData(cur)) { delete target.bySurface[surf]; }
        }
        if (Object.keys(target.bySurface).length === 0) { delete target.bySurface; }
    }
}

function hasWorkspaceStatsData(stats: WorkspaceUsageStats): boolean {
    return WS_STAT_KEYS.some(k => stats[k] > 0);
}

export function cloneWorkspaceBreakdown(
    breakdown?: Record<string, WorkspaceUsageStats>,
): Record<string, WorkspaceUsageStats> | undefined {
    if (!breakdown || typeof breakdown !== 'object' || Array.isArray(breakdown)) { return undefined; }
    const acc = Object.create(null) as Record<string, WorkspaceUsageStats>;
    let count = 0;
    for (const [rawKey, val] of Object.entries(breakdown)) {
        if (FORBIDDEN_MAP_KEYS.has(rawKey) || !val || typeof val !== 'object' || Array.isArray(val)) { continue; }
        const wsKey = rawKey === UNATTRIBUTED_WORKSPACE_KEY
            ? UNATTRIBUTED_WORKSPACE_KEY
            : normalizeWorkspaceKey(rawKey, undefined);
        if (!wsKey || FORBIDDEN_MAP_KEYS.has(wsKey)) { continue; }
        const existing = hasOwnKey(acc, wsKey)
            ? acc[wsKey]
            : emptyWorkspaceStats(normalizeAuthorityTag(val.authority));
        const clonedSurfaces = cloneSurfaceBreakdown(val.bySurface);
        addWorkspaceStats(existing, {
            calls: val.calls, inputTokens: val.inputTokens, outputTokens: val.outputTokens,
            thinkingTokens: val.thinkingTokens, cacheReadTokens: val.cacheReadTokens,
            cacheCreationTokens: val.cacheCreationTokens, credits: val.credits,
            ...cacheWriteSplit(val.cacheCreation5mTokens, val.cacheCreation1hTokens),
            knownCostUsd: val.knownCostUsd, unpricedCalls: val.unpricedCalls,
            ...(val.authority ? { authority: normalizeAuthorityTag(val.authority) } : {}),
            ...(clonedSurfaces ? { bySurface: clonedSurfaces } : {}),
        });
        if (hasWorkspaceStatsData(existing)) {
            if (!hasOwnKey(acc, wsKey)) { count++; }
            acc[wsKey] = existing;
        }
    }
    return count > 0 ? Object.assign({}, acc) : undefined;
}

export function addCallToWorkspaceBreakdown(
    breakdown: Record<string, WorkspaceUsageStats>,
    workspaceKey: string,
    call: CacheWriteSplit & {
        inputTokens: number;
        outputTokens: number;
        thinkingTokens: number;
        cacheReadTokens: number;
        cacheCreationTokens: number;
        credits: number;
        estimatedCost: number;
        unpriced?: boolean;
        authority?: string;
        surface?: UsageSurface;
    },
    fallbackSurface: UsageSurface = 'unknown',
): void {
    const rawKey = workspaceKey || UNATTRIBUTED_WORKSPACE_KEY;
    const key = FORBIDDEN_MAP_KEYS.has(rawKey) ? UNATTRIBUTED_WORKSPACE_KEY : rawKey;
    const entry = hasOwnKey(breakdown, key)
        ? breakdown[key]
        : emptyWorkspaceStats(normalizeAuthorityTag(call.authority));
    const surf = normalizeUsageSurface(call.surface ?? fallbackSurface);
    const knownCost = call.unpriced ? 0 : (Number.isFinite(call.estimatedCost) && call.estimatedCost > 0 ? call.estimatedCost : 0);
    addWorkspaceStats(entry, {
        calls: 1, inputTokens: call.inputTokens, outputTokens: call.outputTokens, thinkingTokens: call.thinkingTokens,
        cacheReadTokens: call.cacheReadTokens, cacheCreationTokens: call.cacheCreationTokens, credits: call.credits,
        ...cacheWriteSplit(call.cacheCreation5mTokens, call.cacheCreation1hTokens),
        knownCostUsd: knownCost, unpricedCalls: call.unpriced ? 1 : 0,
        ...(call.authority ? { authority: normalizeAuthorityTag(call.authority) } : {}),
        bySurface: { [surf]: callToSurfaceStats(call, knownCost) },
    });
    breakdown[key] = entry;
}

function emptyBucket(email: string): LedgerAccountBucket {
    return {
        accountEmail: email,
        totalCalls: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalThinkingTokens: 0,
        totalCacheRead: 0,
        totalCacheCreation: 0,
        totalCredits: 0,
        totalEstimatedCost: 0,
        modelStats: {},
        recordedCallIds: [],
        recordedCalls: [],
    };
}

// ─── DailyLedger Class ──────────────────────────────────────────────────────

export class DailyLedger {
    #dateKey: string;
    #defaultSurface?: UsageSurface;
    /** Per-account active buckets (key = accountEmail or '' for unknown) */
    #accounts = new Map<string, LedgerAccountBucket>();
    /** Settled entries from quota resets (waiting for midnight flush) */
    #settled: LedgerSettledEntry[] = [];
    /** Late-arriving cross-midnight calls keyed by true local dateKey -> accountEmail -> bucket */
    #lateDays = new Map<string, Map<string, LedgerAccountBucket>>();
    /** Fast lookup set for deduplication (union of all bucket + late-day recordedCallIds) */
    #allRecordedIds = new Set<string>();
    /** Recorded IDs from drained late-day calls retained for in-session dedup */
    #lateRecordedIds = new Set<string>();
    /** Unclaimed pre-v1.18.4 bare `exec`-only recorded calls (keyed by `groupKey`) for 1-to-1 upgrade claim */
    #unclaimedLegacyExecCalls = new Map<string, LedgerRecordedCall[]>();
    /** Retain owners of ID-only claims, including after a restored account is rebound. */
    #unclaimedLegacySettlements = new Map<string, LedgerSettledEntry[]>();
    /** Staged near-midnight NTP clock-rollback retry queue (`0 < callTsMs - nowMs <= 15m`) */
    #pendingClockSkewCalls = new Map<string, { entry: LedgerCallEntry; defaultSurface: UsageSurface }>();

    constructor(dateKey?: string, surface?: UsageSurface) {
        this.#dateKey = dateKey || toLocalDateKey();
        const normalized = normalizeUsageSurface(surface);
        if (normalized !== 'unknown') {
            this.#defaultSurface = normalized;
        }
    }

    /** Current date key */
    get dateKey(): string { return this.#dateKey; }

    /** Default surface tag applied to calls without an explicit per-call surface */
    get surface(): UsageSurface { return this.#defaultSurface || 'unknown'; }

    /** Configure default surface tag ('app' | 'ide' | 'cli' | 'unknown') */
    setSurface(surface?: UsageSurface): void {
        const normalized = normalizeUsageSurface(surface);
        this.#defaultSurface = normalized === 'unknown' ? undefined : normalized;
    }

    /**
     * Normalize an empty ledger whose date no longer matches the local day.
     * Data-bearing ledgers must wait for performDailyArchival() to rollover.
     */
    normalizeIfStaleEmpty(todayKey = toLocalDateKey()): boolean {
        if (this.#dateKey === todayKey || this.hasData) { return false; }
        this.#resetForNewDay(todayKey);
        return true;
    }

    /**
     * Clear recorded dedup IDs that belong to a specific conversation.
     * Called when a conversation is reverted — the old indices are invalidated
     * and new calls at the same indices must be accepted.
     * Does NOT reduce call counts (those represent actual API usage).
     */
    clearRecordedIdsForConversation(cascadeId: string): void {
        const prefix = cascadeId + ':';
        const isLegacyIndexOnlyId = (id: string): boolean => {
            if (!id.startsWith(prefix)) { return false; }
            return /^\d+$/.test(id.slice(prefix.length));
        };
        const toRemove: string[] = [];
        for (const id of this.#allRecordedIds) {
            if (isLegacyIndexOnlyId(id)) { toRemove.push(id); }
        }
        for (const id of toRemove) { this.#allRecordedIds.delete(id); }
        // Also clean legacy per-account bucket recordedCallIds
        for (const bucket of this.#accounts.values()) {
            bucket.recordedCallIds = bucket.recordedCallIds.filter(id => !isLegacyIndexOnlyId(id));
        }
    }

    /**
     * Handle a same-day deleted conversation safely:
     * Preserves ALL recorded call counts, tokens, costs, and content-qualified dedup keys
     * while clearing only legacy index-only keys so subsequent conversations or increments
     * on the same day are never swallowed or collided.
     */
    recordConversationDeleted(cascadeId: string): void {
        if (!cascadeId) { return; }
        this.clearRecordedIdsForConversation(cascadeId);
    }

    /**
     * Check if a specific pool (by modelIds + email) has already been settled.
     * Used by proactive settlement to avoid duplicate settlements.
     */
    isPoolSettled(modelIds: string[], email?: string, cutoffTime?: number): boolean {
        const { modelIds: queryExpanded, sharedPools: queryPools } = expandKnownQuotaPoolModelIds(modelIds);
        const querySet = new Set([...modelIds, ...queryExpanded].map(id => id.toLowerCase()));
        const cutoffMs = typeof cutoffTime === 'number' && !Number.isNaN(cutoffTime)
            ? cutoffTime
            : undefined;
        for (const entry of this.#settled) {
            const matchEmail = !email || entry.accountEmail === email;
            if (!matchEmail) { continue; }
            // Compare by expanded poolModelIds (raw model IDs incl. catalog-only members like M530)
            const { modelIds: entryExpanded, sharedPools: entryPools } = expandKnownQuotaPoolModelIds(entry.poolModelIds || []);
            const overlap = [...(entry.poolModelIds || []), ...entryExpanded].some(
                pid => querySet.has(pid.toLowerCase()),
            ) || [...entryPools].some(p => queryPools.has(p));
            if (!overlap) { continue; }
            if (cutoffMs === undefined) { return true; }
            if (typeof entry.settledCutoffTime === 'number'
                && entry.settledCutoffTime >= cutoffMs) {
                return true;
            }
        }
        return false;
    }

    /**
     * Check if the active bucket for a given email has any recorded calls
     * for models in the specified pool. Used to detect real usage even when
     * the account snapshot's `hasUsage` flag is stale.
     */
    hasActiveCallsForPool(poolModelIds: string[], email?: string): boolean {
        const acctEmail = email || '';
        const bucket = this.#accounts.get(acctEmail);
        if (!bucket || bucket.totalCalls === 0) { return false; }

        const expandedPoolIds = [...new Set([...poolModelIds, ...expandKnownQuotaPoolModelIds(poolModelIds).modelIds])];
        for (const call of bucket.recordedCalls || []) {
            if (callMatchesPool(call.modelKey, call.modelId, expandedPoolIds)) {
                return true;
            }
        }
        for (const modelKey of Object.keys(bucket.modelStats)) {
            if (callMatchesPool(modelKey, resolveModelId(modelKey), expandedPoolIds)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Record a batch of new GM calls into the ledger, returning per-entry statuses and
     * `contiguousAdvanceCount` (length of leading prefix whose status is
     * `'added' | 'duplicate' | 'rejected_terminal'`) so callers can advance `_ledgerPositions`
     * without cursor deadlock on mixed batches.
     *
     * Late-arriving pre-midnight calls (within 6h before midnight) are routed into their
     * true local date bucket (`_lateDays`) rather than dropped or misattributed to today.
     */
    recordCallsDetailed(entries: LedgerCallEntry[], defaultSurface?: UsageSurface): RecordCallsDetailedResult {
        const statuses: RecordCallStatus[] = [];
        let added = 0;
        const todayKey = toLocalDateKey();
        const fallbackSurface = normalizeUsageSurface(defaultSurface ?? this.#defaultSurface);

        // If the date has rolled over, empty stale ledgers have nothing to flush so normalize immediately.
        // Data-bearing stale ledgers must wait for performDailyArchival() before recording new-day calls,
        // though late calls timestamped for `this.#dateKey` itself can still be captured before rollover.
        if (todayKey !== this.#dateKey) {
            this.normalizeIfStaleEmpty(todayKey);
        }
        const isStaleWaitingForRollover = todayKey !== this.#dateKey;

        const dayStartMs = dateKeyToStartOfDayMs(this.#dateKey);
        const nextDayStartMs = dateKeyToNextDayStartMs(this.#dateKey);
        const nowMs = Date.now();
        const MAX_CLOCK_SKEW_RETRY_MS = 15 * 60 * 1000;
        const isWithinLateWindow = (callMs: number, callDateKey: string): boolean => {
            if (!callDateKey || callDateKey >= this.#dateKey) { return false; }
            const refMs = Math.max(nowMs, dayStartMs);
            return (refMs - callMs) <= LATE_CROSS_MIDNIGHT_WINDOW_MS;
        };

        // Reconcile any previously staged NTP clock-rollback calls whose timestamp has now arrived
        let stagedAdded = 0;
        if (!isStaleWaitingForRollover && this.#pendingClockSkewCalls.size > 0) {
            for (const [skewKey, queued] of [...this.#pendingClockSkewCalls.entries()]) {
                const qMs = queued.entry.call.createdAt ? Date.parse(queued.entry.call.createdAt) : Number.NaN;
                if (Number.isNaN(qMs)) {
                    this.#pendingClockSkewCalls.delete(skewKey);
                    continue;
                }
                if (dayStartMs > 0 && qMs >= dayStartMs && (nextDayStartMs <= 0 || qMs < nextDayStartMs)) {
                    this.#pendingClockSkewCalls.delete(skewKey);
                    const status = this.#recordIntoAccountMap(this.#accounts, this.#dateKey, queued.entry, queued.defaultSurface, false);
                    if (status === 'added') { stagedAdded++; }
                } else if (dayStartMs > 0 && qMs < dayStartMs) {
                    const qDateKey = toLocalDateKey(new Date(qMs));
                    this.#pendingClockSkewCalls.delete(skewKey);
                    if (isWithinLateWindow(qMs, qDateKey)) {
                        if (this.#recordIntoLateDay(qDateKey, queued.entry, queued.defaultSurface) === 'added') { stagedAdded++; }
                    }
                }
            }
        }

        for (const entry of entries) {
            const call = entry.call;
            const callMs = call.createdAt ? Date.parse(call.createdAt) : Number.NaN;
            const hasValidTs = !Number.isNaN(callMs);

            if (isStaleWaitingForRollover) {
                if (hasValidTs && dayStartMs > 0 && callMs >= dayStartMs && (nextDayStartMs <= 0 || callMs < nextDayStartMs)) {
                    // Late pre-midnight call belonging to the un-rolled-over ledger day: accept into _accounts.
                    const st = this.#recordIntoAccountMap(
                        this.#accounts,
                        this.#dateKey,
                        entry,
                        fallbackSurface,
                        false,
                    );
                    statuses.push(st);
                    if (st === 'added') { added++; }
                    continue;
                }
                if (hasValidTs && dayStartMs > 0 && callMs < dayStartMs) {
                    const callDateKey = toLocalDateKey(new Date(callMs));
                    if (isWithinLateWindow(callMs, callDateKey)) {
                        const st = this.#recordIntoLateDay(callDateKey, entry, fallbackSurface);
                        statuses.push(st);
                        if (st === 'added') { added++; }
                    } else {
                        statuses.push('rejected_terminal');
                    }
                    continue;
                }
                // Belongs to today (or undated) while yesterday's data-bearing ledger awaits archival rollover.
                statuses.push('retryable');
                continue;
            }

            if (dayStartMs > 0 && hasValidTs) {
                if (nextDayStartMs > 0 && callMs >= nextDayStartMs) {
                    const skewMs = callMs - nowMs;
                    if (skewMs > 0 && skewMs <= MAX_CLOCK_SKEW_RETRY_MS) {
                        const canonKey = canonicalLogicalCallId(entry.dedupKey || '');
                        if (canonKey) {
                            this.#pendingClockSkewCalls.set(canonKey, { entry, defaultSurface: fallbackSurface });
                        }
                        statuses.push('retryable');
                    } else {
                        statuses.push('rejected_terminal');
                    }
                    continue;
                }
                if (callMs < dayStartMs) {
                    const callDateKey = toLocalDateKey(new Date(callMs));
                    if (isWithinLateWindow(callMs, callDateKey)) {
                        const st = this.#recordIntoLateDay(callDateKey, entry, fallbackSurface);
                        statuses.push(st);
                        if (st === 'added') { added++; }
                    } else {
                        statuses.push('rejected_terminal');
                    }
                    continue;
                }
            }

            const st = this.#recordIntoAccountMap(
                this.#accounts,
                this.#dateKey,
                entry,
                fallbackSurface,
                false,
            );
            statuses.push(st);
            if (st === 'added') { added++; }
        }

        let contiguousAdvanceCount = 0;
        for (const st of statuses) {
            if (st === 'added' || st === 'duplicate' || st === 'rejected_terminal') {
                contiguousAdvanceCount++;
            } else {
                break;
            }
        }

        return { added, statuses, contiguousAdvanceCount, ...(stagedAdded ? { stagedAdded } : {}) };
    }

    /**
     * Record a batch of new GM calls into the ledger.
     * Each entry carries a `dedupKey` (provided by the tracker) for reliable dedup.
     * @returns number of newly recorded calls
     */
    recordCalls(entries: LedgerCallEntry[], defaultSurface?: UsageSurface): number {
        return this.recordCallsDetailed(entries, defaultSurface).added;
    }

    /** Inspect staged near-midnight NTP clock-rollback calls awaiting clock catch-up / midnight rollover. */
    get pendingClockSkewCalls(): ReadonlyArray<LedgerCallEntry> {
        return [...this.#pendingClockSkewCalls.values()].map(item => item.entry);
    }

    get hasPendingClockSkewCalls(): boolean { return this.#pendingClockSkewCalls.size > 0; }

    /** Retain future entries and those still awaiting archival of the previous day. */
    reconcilePendingClockSkewCalls(): number {
        return this.hasPendingClockSkewCalls ? this.recordCallsDetailed([]).stagedAdded ?? 0 : 0;
    }

    #recordIntoLateDay(
        targetDateKey: string,
        entry: LedgerCallEntry,
        fallbackSurface: UsageSurface,
    ): 'added' | 'duplicate' | 'retryable' {
        let dayMap = this.#lateDays.get(targetDateKey);
        if (!dayMap) {
            dayMap = new Map<string, LedgerAccountBucket>();
            this.#lateDays.set(targetDateKey, dayMap);
        }
        return this.#recordIntoAccountMap(dayMap, targetDateKey, entry, fallbackSurface, true);
    }

    #recordIntoAccountMap(
        accountMap: Map<string, LedgerAccountBucket>,
        effectiveDateKey: string,
        entry: LedgerCallEntry,
        fallbackSurface: UsageSurface,
        isLateDay: boolean,
    ): 'added' | 'duplicate' | 'retryable' {
        const call = entry.call;
        const id = entry.dedupKey || fallbackCallId(call);
        const canonicalId = canonicalLogicalCallId(id);
        if (
            this.#allRecordedIds.has(id)
            || this.#allRecordedIds.has(canonicalId)
            || (isLateDay && (this.#lateRecordedIds.has(id) || this.#lateRecordedIds.has(canonicalId)))
        ) {
            return 'duplicate';
        }

        const callSurface = normalizeUsageSurface(
            entry.surface ?? (call as { surface?: string }).surface ?? fallbackSurface,
        );

        const email = ledgerAccount(entry);
        const parsedExec = parseExecDedupIdentity(canonicalId);
        if (parsedExec && !parsedExec.isLegacyExecOnly) {
            if (this.#unclaimedLegacyExecCalls.size || this.#unclaimedLegacySettlements.size) {
                const owner = legacyOwner(email, entry.accountInferred || call.accountInferred);
                const result = this.#tryClaimLegacyExecCall(parsedExec, call, owner, id, canonicalId, isLateDay, entry.execStepOrdinal, callSurface);
                if (result) { return result; }
            }
        } else if (parsedExec?.isLegacyExecOnly) {
            const owner = legacyOwner(email, entry.accountInferred || call.accountInferred);
            const result = this.#matchStepQualifiedCall(parsedExec, call, owner);
            if (result) { return result; }
        }

        let bucket = accountMap.get(email);
        if (!bucket) {
            bucket = emptyBucket(email);
            accountMap.set(email, bucket);
        }

        const callAuthority = normalizeAuthorityTag(entry.authority);
        const callCascadeId = resolveCallCascadeId(entry);
        const callWorkspace = normalizeWorkspaceKey(entry.workspace, callAuthority);
        const hasExplicitAttribution = Boolean(
            entry.workspace
            || callAuthority
            || bucket.workspaceBreakdown,
        );

        if (callSurface !== 'unknown' && !bucket.surfaceBreakdown && bucket.totalCalls > 0) {
            const priorSurf = normalizeUsageSurface(bucket.surface);
            bucket.surfaceBreakdown = { [priorSurf]: bucketToSurfaceStats(bucket) };
            for (const prev of bucket.recordedCalls) {
                if (!prev.surface) {
                    prev.surface = priorSurf;
                }
            }
        }

        if (hasExplicitAttribution && !bucket.workspaceBreakdown && bucket.totalCalls > 0) {
            const snap = bucketToSurfaceStats(bucket);
            const seededPriorSurfaces = cloneSurfaceBreakdown(bucket.surfaceBreakdown)
                ?? { [normalizeUsageSurface(bucket.surface)]: snap };
            bucket.workspaceBreakdown = {
                [UNATTRIBUTED_WORKSPACE_KEY]: {
                    calls: snap.calls, inputTokens: snap.inputTokens, outputTokens: snap.outputTokens,
                    thinkingTokens: snap.thinkingTokens, cacheReadTokens: snap.cacheReadTokens,
                    cacheCreationTokens: snap.cacheCreationTokens, credits: snap.credits,
                    knownCostUsd: snap.estimatedCost, unpricedCalls: 0, bySurface: seededPriorSurfaces,
                },
            };
        }

        // Accumulate totals
        bucket.totalCalls++;
        bucket.totalInputTokens += call.inputTokens;
        bucket.totalOutputTokens += call.outputTokens;
        bucket.totalThinkingTokens += call.thinkingTokens;
        bucket.totalCacheRead += call.cacheReadTokens;
        bucket.totalCacheCreation += call.cacheCreationTokens;
        addCacheWriteTotals(bucket, call.cacheCreation5mTokens, call.cacheCreation1hTokens);
        bucket.totalCredits += call.credits;

        const costDetail = estimateCallCostDetail(call, effectiveDateKey);
        const cost = costDetail.cost;
        const unpriced = !costDetail.priced;
        bucket.totalEstimatedCost += cost;

        if (callSurface !== 'unknown' || bucket.surfaceBreakdown) {
            if (!bucket.surfaceBreakdown) {
                bucket.surfaceBreakdown = {};
            }
            const sStats = bucket.surfaceBreakdown[callSurface] || emptySurfaceStats();
            addSurfaceStats(sStats, callToSurfaceStats(call, cost));
            bucket.surfaceBreakdown[callSurface] = sStats;
            const dominant = dominantUsageSurface(bucket.surfaceBreakdown, callSurface);
            if (dominant) {
                bucket.surface = dominant;
            }
        }

        if (hasExplicitAttribution || callWorkspace !== UNATTRIBUTED_WORKSPACE_KEY) {
            if (!bucket.workspaceBreakdown) {
                bucket.workspaceBreakdown = {};
            }
            addCallToWorkspaceBreakdown(bucket.workspaceBreakdown, callWorkspace, {
                inputTokens: call.inputTokens,
                outputTokens: call.outputTokens,
                thinkingTokens: call.thinkingTokens,
                cacheReadTokens: call.cacheReadTokens,
                cacheCreationTokens: call.cacheCreationTokens,
                ...cacheWriteSplit(call.cacheCreation5mTokens, call.cacheCreation1hTokens),
                credits: call.credits,
                estimatedCost: cost,
                unpriced,
                authority: callAuthority,
                surface: callSurface,
            }, callSurface);
        }

        // Per-model breakdown.
        const modelKey = resolveModelKeyForLedger(call);

        let ms = bucket.modelStats[modelKey];
        if (!ms) {
            ms = emptyModelStats();
            bucket.modelStats[modelKey] = ms;
        }
        ms.calls++;
        ms.inputTokens += call.inputTokens;
        ms.outputTokens += call.outputTokens;
        ms.thinkingTokens += call.thinkingTokens;
        ms.cacheReadTokens += call.cacheReadTokens;
        ms.cacheCreationTokens += call.cacheCreationTokens;
        addCacheWriteSplit(ms, call);
        ms.credits += call.credits;
        ms.estimatedCost += cost;
        addCallTelemetryToModelStats(
            ms,
            call.ttftSeconds,
            call.streamingSeconds,
            call.outputTokens,
            call.cacheReadTokens,
        );

        // Mark as recorded (assigned ONCE per logical call)
        bucket.recordedCallIds.push(id);
        const createdAtMs = parseCallCreatedAtMs(call.createdAt);
        const recordedCall: LedgerRecordedCall = {
            callId: id,
            createdAt: call.createdAt || '',
            createdAtMs,
            modelId: resolveCallModelId(call, modelKey),
            modelKey,
            inputTokens: call.inputTokens,
            outputTokens: call.outputTokens,
            thinkingTokens: call.thinkingTokens,
            cacheReadTokens: call.cacheReadTokens,
            cacheCreationTokens: call.cacheCreationTokens,
            ...cacheWriteSplit(call.cacheCreation5mTokens, call.cacheCreation1hTokens),
            credits: call.credits,
            estimatedCost: cost,
        };
        if (typeof call.ttftSeconds === 'number' && Number.isFinite(call.ttftSeconds) && call.ttftSeconds > 0) {
            recordedCall.ttftSeconds = call.ttftSeconds;
        }
        if (typeof call.streamingSeconds === 'number' && Number.isFinite(call.streamingSeconds) && call.streamingSeconds > 0) {
            recordedCall.streamingSeconds = call.streamingSeconds;
        }
        recordedCall.surface = callSurface;
        if (email) {
            recordedCall.account = email;
        }
        if (call.accountInferred === true || entry.accountInferred === true) {
            recordedCall.accountInferred = true;
        }
        if (callAuthority) {
            recordedCall.authority = callAuthority;
        }
        if (callCascadeId) {
            recordedCall.cascadeId = callCascadeId;
        }
        if (callWorkspace !== UNATTRIBUTED_WORKSPACE_KEY || hasExplicitAttribution) {
            recordedCall.workspace = callWorkspace;
        }
        if (unpriced) {
            recordedCall.unpriced = true;
        }
        if (typeof entry.execStepOrdinal === 'number' && Number.isSafeInteger(entry.execStepOrdinal) && entry.execStepOrdinal >= 0) {
            recordedCall.execStepOrdinal = entry.execStepOrdinal;
        }
        bucket.recordedCalls.push(recordedCall);
        if (parsedExec?.isLegacyExecOnly) {
            this.#registerUnclaimedLegacyCall(parsedExec.groupKey, recordedCall);
        }
        this.#allRecordedIds.add(id);
        this.#allRecordedIds.add(canonicalId);
        if (isLateDay) {
            this.#lateRecordedIds.add(id);
            this.#lateRecordedIds.add(canonicalId);
        }
        return 'added';
    }

    /**
     * Upgrade metadata/cost gaps for already-recorded active calls, without adding
     * tokens or call counts. GM dedup correctly suppresses these calls as "new",
     * so a separate pass is required when a later version learns their timestamp
     * or official price. Positive historical costs are never rewritten.
     */
    reconcileRecordedCalls(entries: readonly LedgerCallEntry[]): number {
        let changed = 0;
        const start = dateKeyToStartOfDayMs(this.#dateKey);
        const end = dateKeyToNextDayStartMs(this.#dateKey);
        // Preserve raw-ID precedence, including the original ID of a row upgraded
        // in this batch. Only its alternate identities change on promotion.
        const indexes = new Map<LedgerAccountBucket, {
            exact: CallIndex;
            aliases?: ReturnType<typeof indexAliases>;
        }>();
        const settled = new Map<LedgerSettledEntry, CallIndex>();
        const tokenFields = ['inputTokens', 'outputTokens', 'thinkingTokens', 'cacheReadTokens', 'cacheCreationTokens'] as const;
        for (const entry of entries) {
            const call = entry.call;
            const rawCreatedAt = typeof call.createdAt === 'string' ? call.createdAt.trim() : '';
            const hasValidIncomingTs = isValidCallTimestamp(rawCreatedAt);
            if (rawCreatedAt !== '' && !hasValidIncomingTs) { continue; }
            const callTime = hasValidIncomingTs ? Date.parse(rawCreatedAt) : NaN;
            if (hasValidIncomingTs && ((start > 0 && callTime < start) || (end > 0 && callTime >= end))) { continue; }
            const id = entry.dedupKey || fallbackCallId(call);
            const canonicalIncomingId = canonicalLogicalCallId(id);
            const decodedCanonId = (() => {
                try { return decodeURIComponent(canonicalIncomingId); } catch { return canonicalIncomingId; }
            })();
            const parsedIncomingExec = parseExecDedupIdentity(id);
            const modelId = resolveCallModelId(call, resolveModelKeyForLedger(call));
            const emailKey = ledgerAccount(entry);

            const bucket = this.#accounts.get(emailKey);
            let matchedActive = false;
            if (bucket) {
                let index = indexes.get(bucket);
                if (!index) {
                    index = { exact: indexCalls(bucket.recordedCalls || [], id => id) };
                    indexes.set(bucket, index);
                }
                let matches = index.exact.get(id);
                if (!matches) {
                    index.aliases ??= indexAliases(bucket.recordedCalls);
                    matches = index.aliases.lookup(canonicalIncomingId, call.executionId, parsedIncomingExec?.scope);
                }
                if (matches.length === 1) {
                    matchedActive = true;
                    const recorded = matches[0];
                    if ((resolveModelId(recorded.modelId) || recorded.modelId) !== modelId) { continue; }
                    if (hasValidIncomingTs && isValidCallTimestamp(recorded.createdAt) && Date.parse(recorded.createdAt) !== callTime) { continue; }

                    const parsedRecordedExec = parseExecDedupIdentity(recorded.callId);
                    // A pending owner check must also survive the independent reconciliation pass.
                    if (parsedRecordedExec?.isLegacyExecOnly && emailKey && !recorded.accountInferred
                        && (entry.accountInferred || call.accountInferred)) { continue; }
                    if (
                        parsedRecordedExec?.isLegacyExecOnly
                        && parsedIncomingExec
                        && !parsedIncomingExec.isLegacyExecOnly
                        && typeof entry.execStepOrdinal === 'number'
                        && entry.execStepOrdinal > 0
                    ) {
                        continue;
                    }

                    const tokensIdentical = tokenFields.every(field => recorded[field] === call[field]);
                    const isExactStepQualifiedExec =
                        Boolean(parsedRecordedExec && parsedIncomingExec && !parsedRecordedExec.isLegacyExecOnly && !parsedIncomingExec.isLegacyExecOnly)
                        && canonicalLogicalCallId(recorded.callId) === canonicalIncomingId
                        && decodedCanonId.includes('|step:');
                    const isMonotonicNonDecreasing =
                        tokenFields.every(field => call[field] >= recorded[field])
                        && (call.credits || 0) >= (recorded.credits || 0);

                    if (!tokensIdentical && !(isExactStepQualifiedExec && isMonotonicNonDecreasing)) {
                        continue;
                    }
                    const prevTtftCheck = typeof recorded.ttftSeconds === 'number' && recorded.ttftSeconds > 0 ? recorded.ttftSeconds : 0;
                    const nextTtftCheck = typeof call.ttftSeconds === 'number' && Number.isFinite(call.ttftSeconds) && call.ttftSeconds > 0 ? call.ttftSeconds : 0;
                    const prevStreamCheck = typeof recorded.streamingSeconds === 'number' && recorded.streamingSeconds > 0 ? recorded.streamingSeconds : 0;
                    const nextStreamCheck = typeof call.streamingSeconds === 'number' && Number.isFinite(call.streamingSeconds) && call.streamingSeconds > 0 ? call.streamingSeconds : 0;
                    const hasTimingGrowth = isExactStepQualifiedExec
                        && (nextStreamCheck > prevStreamCheck || (prevTtftCheck <= 0 && nextTtftCheck > 0));
                    const writeDelta = isExactStepQualifiedExec ? writeGrowth(recorded, call) : undefined;
                    if (!hasValidIncomingTs && tokensIdentical && !hasTimingGrowth && !writeDelta) {
                        continue;
                    }

                    let updated = false;
                    if (hasValidIncomingTs && !isValidCallTimestamp(recorded.createdAt)) {
                        recorded.createdAt = call.createdAt;
                        recorded.createdAtMs = callTime;
                        updated = true;
                    }
                    if (
                        parsedRecordedExec?.isLegacyExecOnly
                        && parsedIncomingExec
                        && !parsedIncomingExec.isLegacyExecOnly
                        && tokensIdentical
                        && (typeof entry.execStepOrdinal !== 'number' || entry.execStepOrdinal === 0)
                    ) {
                        const oldCanon = canonicalLogicalCallId(recorded.callId);
                        recorded.callId = id;
                        index.aliases?.promote(recorded, oldCanon, parsedRecordedExec.execId);
                        const pos = bucket.recordedCallIds.findIndex(x => canonicalLogicalCallId(x) === oldCanon);
                        if (pos >= 0) { bucket.recordedCallIds[pos] = id; }
                        else if (!bucket.recordedCallIds.includes(id)) { bucket.recordedCallIds.push(id); }
                        this.#allRecordedIds.add(id);
                        this.#allRecordedIds.add(canonicalIncomingId);
                        for (const [gKey, list] of this.#unclaimedLegacyExecCalls.entries()) {
                            const rmIdx = list.indexOf(recorded);
                            if (rmIdx >= 0) {
                                list.splice(rmIdx, 1);
                                if (list.length === 0) { this.#unclaimedLegacyExecCalls.delete(gKey); }
                            }
                        }
                        updated = true;
                    }

                    const hasTokenOrCreditGrowth =
                        !tokensIdentical
                        || (isExactStepQualifiedExec && (call.credits || 0) > (recorded.credits || 0));
                    if ((hasTokenOrCreditGrowth || hasTimingGrowth || writeDelta) && isExactStepQualifiedExec && isMonotonicNonDecreasing) {
                        const dIn = call.inputTokens - recorded.inputTokens;
                        const dOut = call.outputTokens - recorded.outputTokens;
                        const dThink = call.thinkingTokens - recorded.thinkingTokens;
                        const dCr = call.cacheReadTokens - recorded.cacheReadTokens;
                        const dCc = call.cacheCreationTokens - recorded.cacheCreationTokens;
                        const dCred = Math.max(0, (call.credits || 0) - (recorded.credits || 0));

                        const prevOut = recorded.outputTokens;
                        const prevTtft = typeof recorded.ttftSeconds === 'number' && recorded.ttftSeconds > 0 ? recorded.ttftSeconds : 0;
                        const prevStream = typeof recorded.streamingSeconds === 'number' && recorded.streamingSeconds > 0 ? recorded.streamingSeconds : 0;
                        const prevSpeedValid = isValidDecodeSpeedSample(prevOut, prevStream, prevTtft);
                        const prevCacheHit = recorded.cacheReadTokens > 0;
                        const wasUnpriced = Boolean(recorded.unpriced);

                        const nextCostDetail = reconcileWriteCost(bucket, recorded, call, writeDelta, this.#dateKey);
                        const prevCost = recorded.estimatedCost || 0;
                        const nextCost = nextCostDetail.priced ? Math.max(prevCost, nextCostDetail.cost) : prevCost;
                        const dCost = Math.max(0, nextCost - prevCost);

                        recorded.inputTokens = call.inputTokens;
                        recorded.outputTokens = call.outputTokens;
                        recorded.thinkingTokens = call.thinkingTokens;
                        recorded.cacheReadTokens = call.cacheReadTokens;
                        recorded.cacheCreationTokens = call.cacheCreationTokens;
                        recorded.credits = Math.max(recorded.credits || 0, call.credits || 0);
                        recorded.estimatedCost = nextCost;
                        if (nextCostDetail.priced && recorded.unpriced) {
                            delete recorded.unpriced;
                        } else if (!nextCostDetail.priced && writeDelta) {
                            recorded.unpriced = true;
                        }
                        if (typeof call.ttftSeconds === 'number' && Number.isFinite(call.ttftSeconds) && call.ttftSeconds > 0) {
                            recorded.ttftSeconds = call.ttftSeconds;
                        }
                        if (typeof call.streamingSeconds === 'number' && Number.isFinite(call.streamingSeconds) && call.streamingSeconds > 0) {
                            recorded.streamingSeconds = call.streamingSeconds;
                        }

                        bucket.totalInputTokens += dIn;
                        bucket.totalOutputTokens += dOut;
                        bucket.totalThinkingTokens += dThink;
                        bucket.totalCacheRead += dCr;
                        bucket.totalCacheCreation += dCc;
                        bucket.totalCredits += dCred;
                        bucket.totalEstimatedCost += dCost;

                        if (Object.prototype.hasOwnProperty.call(bucket.modelStats, recorded.modelKey)) {
                            const stats = bucket.modelStats[recorded.modelKey];
                            stats.inputTokens += dIn;
                            stats.outputTokens += dOut;
                            stats.thinkingTokens += dThink;
                            stats.cacheReadTokens += dCr;
                            stats.cacheCreationTokens += dCc;
                            stats.credits += dCred;
                            stats.estimatedCost += dCost;

                            const nextTtft = typeof recorded.ttftSeconds === 'number' && recorded.ttftSeconds > 0 ? recorded.ttftSeconds : 0;
                            if (prevTtft <= 0 && nextTtft > 0) {
                                stats.ttftSum = (stats.ttftSum || 0) + nextTtft;
                                stats.ttftCount = (stats.ttftCount || 0) + 1;
                                stats.minTTFT = stats.minTTFT && stats.minTTFT > 0 ? Math.min(stats.minTTFT, nextTtft) : nextTtft;
                                stats.maxTTFT = Math.max(stats.maxTTFT || 0, nextTtft);
                            }
                            const nextStream = typeof recorded.streamingSeconds === 'number' && recorded.streamingSeconds > 0 ? recorded.streamingSeconds : 0;
                            if (prevStream <= 0 && nextStream > 0) {
                                stats.streamingSum = (stats.streamingSum || 0) + nextStream;
                                stats.streamingCount = (stats.streamingCount || 0) + 1;
                            } else if (prevStream > 0 && nextStream > prevStream) {
                                stats.streamingSum = (stats.streamingSum || 0) + (nextStream - prevStream);
                            }
                            const nextSpeedValid = isValidDecodeSpeedSample(recorded.outputTokens, nextStream, nextTtft);
                            if (!prevSpeedValid && nextSpeedValid) {
                                stats.timedOutputTokens = (stats.timedOutputTokens || 0) + recorded.outputTokens;
                                stats.timedStreamingSeconds = (stats.timedStreamingSeconds || 0) + nextStream;
                            } else if (prevSpeedValid && !nextSpeedValid) {
                                stats.timedOutputTokens = Math.max(0, (stats.timedOutputTokens || 0) - prevOut);
                                stats.timedStreamingSeconds = Math.max(0, (stats.timedStreamingSeconds || 0) - prevStream);
                            } else if (prevSpeedValid && nextSpeedValid) {
                                stats.timedOutputTokens = (stats.timedOutputTokens || 0) + dOut;
                                stats.timedStreamingSeconds = (stats.timedStreamingSeconds || 0) + Math.max(0, nextStream - prevStream);
                            }
                            if (!prevCacheHit && recorded.cacheReadTokens > 0) {
                                stats.cacheHitCalls = (stats.cacheHitCalls || 0) + 1;
                            }
                        }

                        if (bucket.surfaceBreakdown) {
                            const surf = normalizeUsageSurface(recorded.surface ?? bucket.surface);
                            if (bucket.surfaceBreakdown[surf]) {
                                addSurfaceStats(
                                    bucket.surfaceBreakdown[surf]!,
                                    callToSurfaceStats(
                                        {
                                            inputTokens: dIn,
                                            outputTokens: dOut,
                                            thinkingTokens: dThink,
                                            cacheReadTokens: dCr,
                                            cacheCreationTokens: dCc,
                                            credits: dCred,
                                        },
                                        dCost,
                                        0,
                                    ),
                                );
                            }
                        }
                        if (bucket.workspaceBreakdown) {
                            const wsKey = normalizeWorkspaceKey(recorded.workspace, recorded.authority);
                            const wsEntry = bucket.workspaceBreakdown[wsKey];
                            if (wsEntry) {
                                wsEntry.inputTokens += dIn;
                                wsEntry.outputTokens += dOut;
                                wsEntry.thinkingTokens += dThink;
                                wsEntry.cacheReadTokens += dCr;
                                wsEntry.cacheCreationTokens += dCc;
                                wsEntry.credits += dCred;
                                wsEntry.knownCostUsd += dCost;
                                if (wasUnpriced && !recorded.unpriced) {
                                    wsEntry.unpricedCalls = Math.max(0, wsEntry.unpricedCalls - 1);
                                } else if (!wasUnpriced && recorded.unpriced) {
                                    wsEntry.unpricedCalls++;
                                }
                                const surf = normalizeUsageSurface(recorded.surface ?? bucket.surface);
                                if (wsEntry.bySurface?.[surf]) {
                                    addSurfaceStats(
                                        wsEntry.bySurface[surf]!,
                                        callToSurfaceStats(
                                            {
                                                inputTokens: dIn,
                                                outputTokens: dOut,
                                                thinkingTokens: dThink,
                                                cacheReadTokens: dCr,
                                                cacheCreationTokens: dCc,
                                                credits: dCred,
                                            },
                                            dCost,
                                            0,
                                        ),
                                    );
                                }
                            }
                        }
                        updated = true;
                    } else if (hasValidIncomingTs && (recorded.estimatedCost === 0 || recorded.estimatedCost === undefined)
                        && Object.prototype.hasOwnProperty.call(bucket.modelStats, recorded.modelKey)) {
                        const stats = bucket.modelStats[recorded.modelKey];
                        const modelCalls = bucket.recordedCalls.filter(item => item.modelKey === recorded.modelKey);
                        const representedCost = modelCalls.reduce((sum, item) => sum + (item.estimatedCost || 0), 0);
                        const bucketCost = Object.values(bucket.modelStats).reduce((sum, item) => sum + item.estimatedCost, 0);
                        // An unexplained positive aggregate might already include the
                        // missing per-call amount. Only add a gap when totals reconcile.
                        const fullyRepresented = modelCalls.length === stats.calls
                            && tokenFields.every(field => modelCalls.reduce((sum, item) => sum + item[field], 0) === stats[field])
                            && sameAmount(stats.estimatedCost, representedCost)
                            && sameAmount(bucket.totalEstimatedCost, bucketCost);
                        if (fullyRepresented) {
                            const price = findPricingForDate(recorded.modelId || recorded.modelKey, {}, recorded.createdAt);
                            const priced = price && !hasUnavailableCacheWrites(recorded, price);
                            const cost = priced ? costFromTokens(recorded, price) : 0;
                            const confirmedFreeWrite = priced && recorded.unpriced
                                && (recorded.cacheCreation5mTokens || recorded.cacheCreation1hTokens);
                            if (Number.isFinite(cost) && (cost > 0 || confirmedFreeWrite)) {
                                recorded.estimatedCost = cost;
                                stats.estimatedCost += cost;
                                bucket.totalEstimatedCost += cost;
                                if (bucket.surfaceBreakdown) {
                                    const surf = normalizeUsageSurface(recorded.surface ?? bucket.surface);
                                    if (bucket.surfaceBreakdown[surf]) {
                                        bucket.surfaceBreakdown[surf]!.estimatedCost += cost;
                                    }
                                }
                                if (bucket.workspaceBreakdown) {
                                    const wsKey = normalizeWorkspaceKey(recorded.workspace, recorded.authority);
                                    const wsEntry = bucket.workspaceBreakdown[wsKey];
                                    if (wsEntry) {
                                        wsEntry.knownCostUsd += cost;
                                        if (recorded.unpriced) {
                                            wsEntry.unpricedCalls = Math.max(0, wsEntry.unpricedCalls - 1);
                                        }
                                        const surf = normalizeUsageSurface(recorded.surface ?? bucket.surface);
                                        if (wsEntry.bySurface?.[surf]) {
                                            wsEntry.bySurface[surf]!.estimatedCost += cost;
                                        }
                                    }
                                }
                                if (recorded.unpriced) {
                                    delete recorded.unpriced;
                                }
                                updated = true;
                            }
                        }
                    }
                    if (updated) { changed++; }
                }
            }

            // Reconcile settled exact step-qualified calls if finalized tokens arrive right after quota-reset settlement (#39.17c)
            if (!matchedActive && parsedIncomingExec && !parsedIncomingExec.isLegacyExecOnly && decodedCanonId.includes('|step:')) {
                for (const s of this.#settled) {
                    if ((s.accountEmail || '') !== emailKey || !Array.isArray(s.settledCalls)) { continue; }
                    let index = settled.get(s);
                    if (!index) {
                        index = indexCalls(s.settledCalls, canonicalLogicalCallId);
                        settled.set(s, index);
                    }
                    const sMatches = index.get(canonicalIncomingId) || [];
                    if (sMatches.length !== 1) { continue; }
                    const recorded = sMatches[0];
                    if ((resolveModelId(recorded.modelId) || recorded.modelId) !== modelId) { continue; }
                    if (hasValidIncomingTs && isValidCallTimestamp(recorded.createdAt) && Date.parse(recorded.createdAt) !== callTime) { continue; }
                    const tokensIdentical = tokenFields.every(field => recorded[field] === call[field]);
                    const isMonotonic =
                        tokenFields.every(field => call[field] >= recorded[field])
                        && (call.credits || 0) >= (recorded.credits || 0);
                    const prevStream = typeof recorded.streamingSeconds === 'number' && recorded.streamingSeconds > 0 ? recorded.streamingSeconds : 0;
                    const prevTtft = typeof recorded.ttftSeconds === 'number' && recorded.ttftSeconds > 0 ? recorded.ttftSeconds : 0;
                    const incStream = typeof call.streamingSeconds === 'number' && Number.isFinite(call.streamingSeconds) && call.streamingSeconds > 0 ? call.streamingSeconds : 0;
                    const incTtft = typeof call.ttftSeconds === 'number' && Number.isFinite(call.ttftSeconds) && call.ttftSeconds > 0 ? call.ttftSeconds : 0;
                    const hasTimingGrowth = incStream > prevStream || (prevTtft <= 0 && incTtft > 0);
                    const hasGrowth = !tokensIdentical || (call.credits || 0) > (recorded.credits || 0);
                    const writeDelta = writeGrowth(recorded, call);
                    const recoveredWriteTime = hasValidIncomingTs && !isValidCallTimestamp(recorded.createdAt)
                        && (recorded.cacheCreation5mTokens || recorded.cacheCreation1hTokens);
                    if (!(hasGrowth || hasTimingGrowth || writeDelta || recoveredWriteTime) || !isMonotonic) { continue; }

                    const dIn = call.inputTokens - recorded.inputTokens;
                    const dOut = call.outputTokens - recorded.outputTokens;
                    const dThink = call.thinkingTokens - recorded.thinkingTokens;
                    const dCr = call.cacheReadTokens - recorded.cacheReadTokens;
                    const dCc = call.cacheCreationTokens - recorded.cacheCreationTokens;
                    const dCred = Math.max(0, (call.credits || 0) - (recorded.credits || 0));
                    const prevOut = recorded.outputTokens;
                    const prevSpeedValid = isValidDecodeSpeedSample(prevOut, prevStream, prevTtft);
                    const prevCacheHit = recorded.cacheReadTokens > 0;
                    const wasUnpriced = Boolean(recorded.unpriced);
                    const nextCostDetail = reconcileWriteCost(s, recorded, call, writeDelta, this.#dateKey);
                    const prevCost = recorded.estimatedCost || 0;
                    const nextCost = nextCostDetail.priced ? Math.max(prevCost, nextCostDetail.cost) : prevCost;
                    const dCost = Math.max(0, nextCost - prevCost);

                    if (hasValidIncomingTs && !isValidCallTimestamp(recorded.createdAt)) {
                        recorded.createdAt = call.createdAt;
                        recorded.createdAtMs = callTime;
                    }
                    recorded.inputTokens = call.inputTokens;
                    recorded.outputTokens = call.outputTokens;
                    recorded.thinkingTokens = call.thinkingTokens;
                    recorded.cacheReadTokens = call.cacheReadTokens;
                    recorded.cacheCreationTokens = call.cacheCreationTokens;
                    recorded.credits = Math.max(recorded.credits || 0, call.credits || 0);
                    recorded.estimatedCost = nextCost;
                    if (nextCostDetail.priced && recorded.unpriced) { delete recorded.unpriced; }
                    else if (!nextCostDetail.priced && writeDelta) { recorded.unpriced = true; }
                    if (typeof call.ttftSeconds === 'number' && Number.isFinite(call.ttftSeconds) && call.ttftSeconds > 0) {
                        recorded.ttftSeconds = call.ttftSeconds;
                    }
                    if (typeof call.streamingSeconds === 'number' && Number.isFinite(call.streamingSeconds) && call.streamingSeconds > 0) {
                        recorded.streamingSeconds = call.streamingSeconds;
                    }

                    s.totalInputTokens += dIn;
                    s.totalOutputTokens += dOut;
                    s.totalThinkingTokens = (s.totalThinkingTokens || 0) + dThink;
                    s.totalCacheRead += dCr;
                    s.totalCacheCreation = (s.totalCacheCreation || 0) + dCc;
                    s.totalCredits += dCred;
                    s.totalEstimatedCost += dCost;
                    if (s.modelStats && Object.prototype.hasOwnProperty.call(s.modelStats, recorded.modelKey)) {
                        const stats = s.modelStats[recorded.modelKey];
                        stats.inputTokens += dIn;
                        stats.outputTokens += dOut;
                        stats.thinkingTokens += dThink;
                        stats.cacheReadTokens += dCr;
                        stats.cacheCreationTokens += dCc;
                        stats.credits += dCred;
                        stats.estimatedCost += dCost;
                        const nextTtft = typeof recorded.ttftSeconds === 'number' && recorded.ttftSeconds > 0 ? recorded.ttftSeconds : 0;
                        if (prevTtft <= 0 && nextTtft > 0) {
                            stats.ttftSum = (stats.ttftSum || 0) + nextTtft;
                            stats.ttftCount = (stats.ttftCount || 0) + 1;
                            stats.minTTFT = stats.minTTFT && stats.minTTFT > 0 ? Math.min(stats.minTTFT, nextTtft) : nextTtft;
                            stats.maxTTFT = Math.max(stats.maxTTFT || 0, nextTtft);
                        }
                        const nextStream = typeof recorded.streamingSeconds === 'number' && recorded.streamingSeconds > 0 ? recorded.streamingSeconds : 0;
                        if (prevStream <= 0 && nextStream > 0) {
                            stats.streamingSum = (stats.streamingSum || 0) + nextStream;
                            stats.streamingCount = (stats.streamingCount || 0) + 1;
                        } else if (prevStream > 0 && nextStream > prevStream) {
                            stats.streamingSum = (stats.streamingSum || 0) + (nextStream - prevStream);
                        }
                        const nextSpeedValid = isValidDecodeSpeedSample(recorded.outputTokens, nextStream, nextTtft);
                        if (!prevSpeedValid && nextSpeedValid) {
                            stats.timedOutputTokens = (stats.timedOutputTokens || 0) + recorded.outputTokens;
                            stats.timedStreamingSeconds = (stats.timedStreamingSeconds || 0) + nextStream;
                        } else if (prevSpeedValid && !nextSpeedValid) {
                            stats.timedOutputTokens = Math.max(0, (stats.timedOutputTokens || 0) - prevOut);
                            stats.timedStreamingSeconds = Math.max(0, (stats.timedStreamingSeconds || 0) - prevStream);
                        } else if (prevSpeedValid && nextSpeedValid) {
                            stats.timedOutputTokens = (stats.timedOutputTokens || 0) + dOut;
                            stats.timedStreamingSeconds = (stats.timedStreamingSeconds || 0) + Math.max(0, nextStream - prevStream);
                        }
                        if (!prevCacheHit && recorded.cacheReadTokens > 0) {
                            stats.cacheHitCalls = (stats.cacheHitCalls || 0) + 1;
                        }
                        if ((stats.ttftCount || 0) > 0 || (stats.streamingCount || 0) > 0 || (stats.timedStreamingSeconds || 0) > 0 || (stats.cacheHitCalls || 0) > 0) {
                            s.modelTelemetry = s.modelTelemetry ?? {};
                            s.modelTelemetry[recorded.modelKey] = {
                                ttftSum: stats.ttftSum || 0,
                                ttftCount: stats.ttftCount || 0,
                                ...(stats.minTTFT && stats.minTTFT > 0 ? { minTTFT: stats.minTTFT } : {}),
                                ...(stats.maxTTFT && stats.maxTTFT > 0 ? { maxTTFT: stats.maxTTFT } : {}),
                                streamingSum: stats.streamingSum || 0,
                                streamingCount: stats.streamingCount || 0,
                                timedOutputTokens: stats.timedOutputTokens || 0,
                                timedStreamingSeconds: stats.timedStreamingSeconds || 0,
                                cacheHitCalls: stats.cacheHitCalls || 0,
                            };
                        }
                    }
                    if (s.surfaceBreakdown) {
                        const surf = normalizeUsageSurface(recorded.surface ?? s.surface);
                        if (s.surfaceBreakdown[surf]) {
                            addSurfaceStats(
                                s.surfaceBreakdown[surf]!,
                                callToSurfaceStats(
                                    { inputTokens: dIn, outputTokens: dOut, thinkingTokens: dThink, cacheReadTokens: dCr, cacheCreationTokens: dCc, credits: dCred },
                                    dCost,
                                    0,
                                ),
                            );
                        }
                    }
                    if (s.workspaceBreakdown) {
                        const wsKey = normalizeWorkspaceKey(recorded.workspace, recorded.authority);
                        const wsEntry = s.workspaceBreakdown[wsKey];
                        if (wsEntry) {
                            wsEntry.inputTokens += dIn;
                            wsEntry.outputTokens += dOut;
                            wsEntry.thinkingTokens += dThink;
                            wsEntry.cacheReadTokens += dCr;
                            wsEntry.cacheCreationTokens += dCc;
                            wsEntry.credits += dCred;
                            wsEntry.knownCostUsd += dCost;
                            if (wasUnpriced && !recorded.unpriced) {
                                wsEntry.unpricedCalls = Math.max(0, wsEntry.unpricedCalls - 1);
                            } else if (!wasUnpriced && recorded.unpriced) {
                                wsEntry.unpricedCalls++;
                            }
                            const surf = normalizeUsageSurface(recorded.surface ?? s.surface);
                            if (wsEntry.bySurface?.[surf]) {
                                addSurfaceStats(
                                    wsEntry.bySurface[surf]!,
                                    callToSurfaceStats(
                                        { inputTokens: dIn, outputTokens: dOut, thinkingTokens: dThink, cacheReadTokens: dCr, cacheCreationTokens: dCc, credits: dCred },
                                        dCost,
                                        0,
                                    ),
                                );
                            }
                        }
                    }
                    changed++;
                    break;
                }
            }
        }
        return changed;
    }

    /**
     * Settle (freeze) data for a specific quota pool after reset.
     * Moves matching model data from active bucket to a settled entry.
     * The settled data stays until midnight rollover.
     *
     * @param poolModelIds Model IDs in the reset pool (e.g. ['MODEL_PLACEHOLDER_M16', ...])
     * @param accountEmail Account email to settle
     * @param cutoffTime Optional reset boundary. Only calls created at or before
     *                   this time are settled; later calls remain active.
     * @returns the settled entry, or null if no matching data
     */
    settleForQuotaReset(poolModelIds: string[], accountEmail?: string, cutoffTime?: number): LedgerSettledEntry | null {
        const email = accountEmail || '';
        const bucket = this.#accounts.get(email);
        if (!bucket || bucket.totalCalls === 0) { return null; }
        const expandedPoolIds = [...new Set([...poolModelIds, ...expandKnownQuotaPoolModelIds(poolModelIds).modelIds])];
        const cutoffMs = typeof cutoffTime === 'number' && !Number.isNaN(cutoffTime)
            ? cutoffTime
            : undefined;
        const settledStatsByModel: Record<string, LedgerModelStats> = {};
        const representedStatsByModel: Record<string, LedgerModelStats> = {};
        const settledSurfaceBreakdown: Partial<Record<UsageSurface, SurfaceUsageStats>> = {};
        const settledWorkspaceBreakdown: Record<string, WorkspaceUsageStats> = {};
        const hasSurfaceTracking = Boolean(bucket.surfaceBreakdown || bucket.surface);
        const hasWorkspaceTracking = Boolean(bucket.workspaceBreakdown);
        const recordedCalls = Array.isArray(bucket.recordedCalls) ? bucket.recordedCalls : [];
        const remainingCalls: LedgerRecordedCall[] = [];
        const settledCalls: LedgerRecordedCall[] = [];
        const settledCallIds: string[] = [];
        const seenSettledCallIds = new Set<string>();

        for (const call of recordedCalls) {
            const matches = callMatchesPool(call.modelKey, call.modelId, expandedPoolIds);
            if (matches) {
                const represented = representedStatsByModel[call.modelKey] || emptyModelStats();
                addRecordedCallStats(represented, call);
                representedStatsByModel[call.modelKey] = represented;
            }
            if (!matches || !isRecordedCallBeforeCutoff(call, cutoffMs)) {
                remainingCalls.push(call);
                continue;
            }
            const stats = settledStatsByModel[call.modelKey] || emptyModelStats();
            addRecordedCallStats(stats, call);
            settledStatsByModel[call.modelKey] = stats;

            const callCanon = canonicalLogicalCallId(call.callId);
            if (call.callId && !seenSettledCallIds.has(callCanon)) {
                seenSettledCallIds.add(callCanon);
                settledCallIds.push(call.callId);
                settledCalls.push({
                    ...call,
                    ...(call.surface ? {} : (bucket.surface && bucket.surface !== 'unknown' ? { surface: bucket.surface } : {})),
                });
            }

            if (hasSurfaceTracking || call.surface) {
                const surf = normalizeUsageSurface(call.surface ?? bucket.surface);
                const sStats = settledSurfaceBreakdown[surf] || emptySurfaceStats();
                addSurfaceStats(sStats, callToSurfaceStats(call, call.estimatedCost));
                settledSurfaceBreakdown[surf] = sStats;
            }

            if (hasWorkspaceTracking || call.workspace || call.authority) {
                const wsKey = normalizeWorkspaceKey(call.workspace, call.authority);
                addCallToWorkspaceBreakdown(
                    settledWorkspaceBreakdown,
                    wsKey,
                    call,
                    normalizeUsageSurface(call.surface ?? bucket.surface),
                );
            }
        }
        bucket.recordedCalls = remainingCalls;

        for (const [modelKey, ms] of Object.entries(bucket.modelStats)) {
            if (!callMatchesPool(modelKey, resolveModelId(modelKey), expandedPoolIds)) { continue; }
            const unrepresented = subtractModelStatsSnapshot(ms, representedStatsByModel[modelKey]);
            if (hasModelStatsData(unrepresented)) {
                const stats = settledStatsByModel[modelKey] || emptyModelStats();
                addModelStats(stats, unrepresented);
                settledStatsByModel[modelKey] = stats;
                const fallbackSurf = normalizeUsageSurface(bucket.surface);
                const unrepSurf = callToSurfaceStats(unrepresented, unrepresented.estimatedCost, unrepresented.calls);
                if (hasSurfaceTracking) {
                    const sStats = settledSurfaceBreakdown[fallbackSurf] || emptySurfaceStats();
                    addSurfaceStats(sStats, unrepSurf);
                    settledSurfaceBreakdown[fallbackSurf] = sStats;
                }
                if (hasWorkspaceTracking) {
                    const wsEntry = settledWorkspaceBreakdown[UNATTRIBUTED_WORKSPACE_KEY] || emptyWorkspaceStats();
                    addWorkspaceStats(wsEntry, {
                        calls: unrepSurf.calls, inputTokens: unrepSurf.inputTokens, outputTokens: unrepSurf.outputTokens,
                        thinkingTokens: unrepSurf.thinkingTokens, cacheReadTokens: unrepSurf.cacheReadTokens,
                        cacheCreationTokens: unrepSurf.cacheCreationTokens, credits: unrepSurf.credits,
                        ...cacheWriteSplit(unrepSurf.cacheCreation5mTokens, unrepSurf.cacheCreation1hTokens),
                        knownCostUsd: unrepSurf.estimatedCost, unpricedCalls: 0,
                        bySurface: { [fallbackSurf]: unrepSurf },
                    });
                    settledWorkspaceBreakdown[UNATTRIBUTED_WORKSPACE_KEY] = wsEntry;
                }
            }
        }

        const matchingModelKeys = Object.keys(settledStatsByModel);
        if (matchingModelKeys.length === 0) { return null; }

        let totalCalls = 0;
        let totalIn = 0, totalOut = 0, totalThinking = 0, totalCache = 0, totalCacheCreation = 0;
        let totalCredits = 0, totalCost = 0;
        const modelCalls: Record<string, number> = {};
        const modelStatsSnapshot: Record<string, LedgerModelStats> = {};
        const modelTelemetry: Record<string, LedgerModelTelemetry> = {};

        for (const key of matchingModelKeys) {
            const ms = settledStatsByModel[key];
            if (!ms) { continue; }
            totalCalls += ms.calls;
            totalIn += ms.inputTokens;
            totalOut += ms.outputTokens;
            totalThinking += ms.thinkingTokens;
            totalCache += ms.cacheReadTokens;
            totalCacheCreation += ms.cacheCreationTokens;
            totalCredits += ms.credits;
            totalCost += ms.estimatedCost;
            modelCalls[key] = ms.calls;
            modelStatsSnapshot[key] = { ...ms };
            if ((ms.ttftCount || 0) > 0 || (ms.streamingCount || 0) > 0
                || (ms.timedStreamingSeconds || 0) > 0 || (ms.cacheHitCalls || 0) > 0) {
                modelTelemetry[key] = {
                    ttftSum: ms.ttftSum || 0,
                    ttftCount: ms.ttftCount || 0,
                    ...(ms.minTTFT && ms.minTTFT > 0 ? { minTTFT: ms.minTTFT } : {}),
                    ...(ms.maxTTFT && ms.maxTTFT > 0 ? { maxTTFT: ms.maxTTFT } : {}),
                    streamingSum: ms.streamingSum || 0,
                    streamingCount: ms.streamingCount || 0,
                    timedOutputTokens: ms.timedOutputTokens || 0,
                    timedStreamingSeconds: ms.timedStreamingSeconds || 0,
                    cacheHitCalls: ms.cacheHitCalls || 0,
                };
            }
            subtractStatsFromBucket(bucket, key, ms);
        }
        rebuildWriteTotals(bucket, bucket.modelStats);

        if (bucket.surfaceBreakdown) {
            for (const [surfKey, sStats] of Object.entries(settledSurfaceBreakdown)) {
                const surf = normalizeUsageSurface(surfKey);
                const activeSurf = bucket.surfaceBreakdown[surf];
                if (activeSurf && sStats) {
                    subtractSurfaceStats(activeSurf, sStats);
                    if (!hasSurfaceStatsData(activeSurf)) {
                        delete bucket.surfaceBreakdown[surf];
                    }
                }
            }
            if (Object.keys(bucket.surfaceBreakdown).length === 0) {
                delete bucket.surfaceBreakdown;
            }
        }

        if (bucket.workspaceBreakdown) {
            for (const [wsKey, wStats] of Object.entries(settledWorkspaceBreakdown)) {
                const activeWs = bucket.workspaceBreakdown[wsKey];
                if (activeWs && wStats) {
                    subtractWorkspaceStats(activeWs, wStats);
                    if (!hasWorkspaceStatsData(activeWs)) {
                        delete bucket.workspaceBreakdown[wsKey];
                    }
                }
            }
            if (Object.keys(bucket.workspaceBreakdown).length === 0) {
                delete bucket.workspaceBreakdown;
            }
        }

        const clonedSettledBreakdown = cloneSurfaceBreakdown(settledSurfaceBreakdown);
        const clonedSettledWorkspaceBreakdown = cloneWorkspaceBreakdown(settledWorkspaceBreakdown);
        const settledDominantSurface = dominantUsageSurface(clonedSettledBreakdown, bucket.surface);

        const entry: LedgerSettledEntry = {
            settledAt: new Date().toISOString(),
            accountEmail: email,
            poolModelIds: expandedPoolIds,
            poolModelLabels: matchingModelKeys,
            totalCalls,
            totalInputTokens: totalIn,
            totalOutputTokens: totalOut,
            totalThinkingTokens: totalThinking,
            totalCacheRead: totalCache,
            totalCacheCreation,
            totalCredits,
            totalEstimatedCost: totalCost,
            settledCutoffTime: cutoffMs,
            modelCalls,
            modelStats: modelStatsSnapshot,
            ...(Object.keys(modelTelemetry).length > 0 ? { modelTelemetry } : {}),
            ...(settledDominantSurface ? { surface: settledDominantSurface } : {}),
            ...(clonedSettledBreakdown ? { surfaceBreakdown: clonedSettledBreakdown } : {}),
            ...(clonedSettledWorkspaceBreakdown ? { workspaceBreakdown: clonedSettledWorkspaceBreakdown } : {}),
            ...(settledCalls.length > 0 ? { settledCalls } : {}),
            ...(settledCallIds.length > 0 ? { recordedCallIds: settledCallIds } : {}),
        };

        rebuildWriteTotals(entry, modelStatsSnapshot);
        this.#settled.push(entry);
        // Settlement clones the rows. The old objects no longer carry the
        // bucket's owner when a v1 row has no per-call account field.
        if (this.#unclaimedLegacyExecCalls.size && settledCalls.some(c => isLegacyExecOnlyDedupId(c.callId))) {
            this.#indexLegacyExecState();
        }
        return entry;
    }

    /**
     * Non-destructive snapshot of the current ledger day (active + settled) for
     * live Calendar rendering and diagnostics without resetting state.
     */
    getLiveDaySnapshot(dateKeyOverride?: string): LedgerDayData {
        const dateKey = dateKeyOverride || this.#dateKey;
        const accounts: Record<string, LedgerAccountBucket> = {};
        for (const [email, bucket] of this.#accounts) {
            accounts[email] = this.#cloneBucket(bucket);
        }
        return { dateKey, accounts, settled: this.#settled.map(s => DailyLedger.#cloneSettled(s, true)) };
    }

    /**
     * Non-destructive snapshots of any late-arriving pre-midnight calls bucketed by their true local date.
     */
    getLateDaySnapshots(): LedgerDayData[] {
        const out: LedgerDayData[] = [];
        for (const [dateKey, acctMap] of [...this.#lateDays.entries()].sort(([a], [b]) => a.localeCompare(b))) {
            const accounts: Record<string, LedgerAccountBucket> = {};
            let hasCalls = false;
            for (const [email, bucket] of acctMap) {
                if (bucket.totalCalls > 0) {
                    accounts[email] = this.#cloneBucket(bucket);
                    hasCalls = true;
                }
            }
            if (hasCalls) {
                out.push({ dateKey, accounts, settled: [] });
            }
        }
        return out;
    }

    /**
     * Acknowledge that late-arriving calls for `dateKey` have been durably persisted to `DailyStore`.
     * Removes only the confirmed calls from `_lateDays` (never draining before persistence succeeds),
     * while retaining their canonical call IDs in `_lateRecordedIds` and `_allRecordedIds` so
     * subsequent polls will not duplicate them.
     *
     * If `callIds` is omitted, acknowledges all currently queued calls for `dateKey`.
     * Returns the number of acknowledged calls removed from the pending queue.
     */
    acknowledgeLateDayCalls(dateKey: string, callIds?: readonly string[]): number {
        const acctMap = this.#lateDays.get(dateKey);
        if (!acctMap) { return 0; }

        if (!callIds) {
            let removed = 0;
            for (const bucket of acctMap.values()) {
                removed += bucket.totalCalls;
                for (const id of bucket.recordedCallIds) {
                    const canon = canonicalLogicalCallId(id);
                    this.#lateRecordedIds.add(id);
                    this.#lateRecordedIds.add(canon);
                    this.#allRecordedIds.add(id);
                    this.#allRecordedIds.add(canon);
                }
            }
            this.#lateDays.delete(dateKey);
            return removed;
        }

        const ackCanonSet = new Set<string>();
        for (const id of callIds) {
            if (!id) { continue; }
            const canon = canonicalLogicalCallId(id);
            ackCanonSet.add(id);
            ackCanonSet.add(canon);
            this.#lateRecordedIds.add(id);
            this.#lateRecordedIds.add(canon);
            this.#allRecordedIds.add(id);
            this.#allRecordedIds.add(canon);
        }
        if (ackCanonSet.size === 0) { return 0; }

        let removed = 0;
        for (const [email, bucket] of [...acctMap.entries()]) {
            const remainingCalls: LedgerRecordedCall[] = [];
            for (const call of bucket.recordedCalls) {
                if (ackCanonSet.has(call.callId) || ackCanonSet.has(canonicalLogicalCallId(call.callId))) {
                    removed++;
                } else {
                    remainingCalls.push(call);
                }
            }
            if (remainingCalls.length === 0) {
                acctMap.delete(email);
                continue;
            }
            if (remainingCalls.length === bucket.recordedCalls.length) {
                continue;
            }
            // Rebuild bucket aggregates strictly from remaining unacknowledged late calls
            const rebuilt = emptyBucket(email);
            const hasSurf = Boolean(bucket.surfaceBreakdown || bucket.surface);
            const hasWs = Boolean(bucket.workspaceBreakdown);
            for (const call of remainingCalls) {
                rebuilt.totalCalls++;
                rebuilt.totalInputTokens += call.inputTokens;
                rebuilt.totalOutputTokens += call.outputTokens;
                rebuilt.totalThinkingTokens += call.thinkingTokens;
                rebuilt.totalCacheRead += call.cacheReadTokens;
                rebuilt.totalCacheCreation += call.cacheCreationTokens;
                addCacheWriteTotals(rebuilt, call.cacheCreation5mTokens, call.cacheCreation1hTokens);
                rebuilt.totalCredits += call.credits;
                rebuilt.totalEstimatedCost += call.estimatedCost;
                const ms = rebuilt.modelStats[call.modelKey] || emptyModelStats();
                addRecordedCallStats(ms, call);
                rebuilt.modelStats[call.modelKey] = ms;
                rebuilt.recordedCallIds.push(call.callId);
                rebuilt.recordedCalls.push(call);
                if (hasSurf || call.surface) {
                    const surf = normalizeUsageSurface(call.surface ?? bucket.surface);
                    if (!rebuilt.surfaceBreakdown) { rebuilt.surfaceBreakdown = {}; }
                    const sb = rebuilt.surfaceBreakdown[surf] || emptySurfaceStats();
                    addSurfaceStats(sb, callToSurfaceStats(call, call.estimatedCost));
                    rebuilt.surfaceBreakdown[surf] = sb;
                }
                if (hasWs || call.workspace || call.authority) {
                    if (!rebuilt.workspaceBreakdown) { rebuilt.workspaceBreakdown = {}; }
                    const wsKey = normalizeWorkspaceKey(call.workspace, call.authority);
                    addCallToWorkspaceBreakdown(
                        rebuilt.workspaceBreakdown,
                        wsKey,
                        call,
                        normalizeUsageSurface(call.surface ?? bucket.surface),
                    );
                }
            }
            const dom = dominantUsageSurface(rebuilt.surfaceBreakdown, bucket.surface);
            if (dom) { rebuilt.surface = dom; }
            acctMap.set(email, rebuilt);
        }

        if (acctMap.size === 0) {
            this.#lateDays.delete(dateKey);
        }
        return removed;
    }

    /**
     * Drain all pending late-arriving pre-midnight day buckets (after flushing them to DailyStore).
     * Retains their call IDs in `_lateRecordedIds` so subsequent polls will not duplicate them.
     */
    drainLateDaySnapshots(): LedgerDayData[] {
        const snapshots = this.getLateDaySnapshots();
        for (const snap of snapshots) {
            this.acknowledgeLateDayCalls(snap.dateKey);
        }
        return snapshots;
    }

    /** Inspect a pending late-day account bucket by local dateKey and email. */
    getLateDayBucket(dateKey: string, email: string): LedgerAccountBucket | null {
        return this.#lateDays.get(dateKey)?.get(email) || null;
    }

    /**
     * Midnight rollover: return all data for the completed day, then reset.
     * Returns combined active + settled data for the day.
     */
    rollover(archiveDateKey?: string): LedgerDayData {
        const result = this.getLiveDaySnapshot(archiveDateKey || this.#dateKey);

        // Reset for new day
        this.#resetForNewDay(toLocalDateKey());

        return result;
    }

    rebindRestoredAccount(ownerId: string, email: string): void {
        if (!ownerId || !email || ownerId === email) { return; }
        const maps = [this.#accounts, ...this.#lateDays.values()];
        if (maps.some(accounts => accounts.has(ownerId) && accounts.has(email))) { return; }
        for (const accounts of maps) {
            const bucket = accounts.get(ownerId);
            if (!bucket) { continue; }
            accounts.delete(ownerId);
            accounts.set(email, bucket);
        }
        const suffix = `|acct:${ownerId}`;
        const rebindId = (id: string) => id.endsWith(suffix) ? id.slice(0, -ownerId.length) + email : id;
        for (const { holder, calls, ids } of this.#allCallContainers()) {
            if (holder.accountEmail !== ownerId) { continue; }
            holder.accountEmail = email;
            if (ids) { holder.recordedCallIds = ids.map(rebindId); }
            for (const call of calls ?? []) {
                if (call.account === ownerId) { call.account = email; }
                call.callId = rebindId(call.callId);
            }
        }
        for (const ids of [this.#allRecordedIds, this.#lateRecordedIds]) {
            for (const id of ids) {
                if (!id.endsWith(suffix)) { continue; }
                ids.add(rebindId(id));
                ids.delete(id);
            }
        }
    }

    /** Get active (unsettled) data for all accounts */
    getTodayActive(): LedgerAccountBucket[] {
        return [...this.#accounts.values()].filter(b => b.totalCalls > 0);
    }

    /** Get active data for a specific account */
    getAccountActive(email: string): LedgerAccountBucket | null {
        return this.#accounts.get(email) || null;
    }

    /** Get settled entries (from quota resets, waiting for midnight flush) */
    getSettledEntries(): LedgerSettledEntry[] {
        return [...this.#settled];
    }

    /** Get combined totals (active + settled) for today */
    getTodayTotals(): { totalCalls: number; totalCost: number } {
        const { totalCalls, totalCost } = this.getTodayDetailedTotals();
        return { totalCalls, totalCost };
    }

    /** Get combined additive token, call, credit, and cost totals (active + settled) for today */
    getTodayDetailedTotals(): CacheWriteTotals & {
        totalCalls: number;
        totalCost: number;
        totalCredits: number;
        totalInputTokens: number;
        totalOutputTokens: number;
        totalThinkingTokens: number;
        totalCacheRead: number;
        totalCacheCreation: number;
        totalAdditiveTokens: number;
    } {
        let totalCalls = 0;
        let totalCost = 0;
        let totalCredits = 0;
        let totalInputTokens = 0;
        let totalOutputTokens = 0;
        let totalThinkingTokens = 0;
        let totalCacheRead = 0;
        let totalCacheCreation = 0;
        const writes: CacheWriteTotals = {};

        for (const bucket of this.#accounts.values()) {
            totalCalls += bucket.totalCalls;
            totalCost += bucket.totalEstimatedCost;
            totalCredits += bucket.totalCredits;
            totalInputTokens += bucket.totalInputTokens;
            totalOutputTokens += bucket.totalOutputTokens;
            totalThinkingTokens += bucket.totalThinkingTokens;
            totalCacheRead += bucket.totalCacheRead;
            totalCacheCreation += bucket.totalCacheCreation;
            addCacheWriteTotals(writes, bucket.totalCacheCreation5m, bucket.totalCacheCreation1h);
        }
        for (const entry of this.#settled) {
            totalCalls += entry.totalCalls;
            totalCost += entry.totalEstimatedCost;
            totalCredits += entry.totalCredits;
            totalInputTokens += entry.totalInputTokens;
            totalOutputTokens += entry.totalOutputTokens;
            totalThinkingTokens += entry.totalThinkingTokens || 0;
            totalCacheRead += entry.totalCacheRead;
            totalCacheCreation += entry.totalCacheCreation || 0;
            addCacheWriteTotals(writes, entry.totalCacheCreation5m, entry.totalCacheCreation1h);
        }

        return {
            totalCalls,
            totalCost,
            totalCredits,
            totalInputTokens,
            totalOutputTokens,
            totalThinkingTokens,
            totalCacheRead,
            totalCacheCreation,
            ...writes,
            totalAdditiveTokens: totalInputTokens + totalCacheRead + totalCacheCreation + totalOutputTokens,
        };
    }

    /** Check if ledger has any data (active, settled, or pending late prior-day calls) */
    get hasData(): boolean {
        for (const bucket of this.#accounts.values()) {
            if (bucket.totalCalls > 0) { return true; }
        }
        if (this.#settled.length > 0) { return true; }
        for (const acctMap of this.#lateDays.values()) {
            for (const bucket of acctMap.values()) {
                if (bucket.totalCalls > 0) { return true; }
            }
        }
        return false;
    }

    // ─── Serialization ───────────────────────────────────────────────────

    serialize(): DailyLedgerState {
        const snapshot = this.getLiveDaySnapshot(this.#dateKey);
        const lateDays: Record<string, Record<string, LedgerAccountBucket>> = {};
        for (const late of this.getLateDaySnapshots()) {
            lateDays[late.dateKey] = late.accounts;
        }
        return {
            version: 1,
            dateKey: snapshot.dateKey,
            accounts: snapshot.accounts,
            settled: snapshot.settled,
            ...(Object.keys(lateDays).length > 0 ? { lateDays } : {}),
        };
    }

    static #cloneSettled(s: LedgerSettledEntry, forSnapshot: boolean): LedgerSettledEntry {
        const { surfaceBreakdown: rawSb, workspaceBreakdown: rawWb, ...rest } = s;
        const clonedBreakdown = cloneSurfaceBreakdown(rawSb);
        const clonedWorkspaceBreakdown = cloneWorkspaceBreakdown(rawWb);
        return {
            ...rest,
            ...(forSnapshot ? {
                poolModelIds: [...(s.poolModelIds || [])],
                poolModelLabels: [...(s.poolModelLabels || [])],
                modelCalls: { ...(s.modelCalls || {}) },
            } : {}),
            ...(s.modelStats ? { modelStats: Object.fromEntries(Object.entries(s.modelStats).map(([k, v]) => [k, { ...v }])) } : {}),
            ...(forSnapshot && s.modelTelemetry ? { modelTelemetry: Object.fromEntries(Object.entries(s.modelTelemetry).map(([k, v]) => [k, { ...v }])) } : {}),
            ...(clonedBreakdown ? { surfaceBreakdown: clonedBreakdown } : {}),
            ...(clonedWorkspaceBreakdown ? { workspaceBreakdown: clonedWorkspaceBreakdown } : {}),
            ...(Array.isArray(s.settledCalls) && s.settledCalls.length > 0 ? { settledCalls: s.settledCalls.map(c => ({ ...c })) } : {}),
            ...(Array.isArray(s.recordedCallIds) && s.recordedCallIds.length > 0 ? { recordedCallIds: [...s.recordedCallIds] } : {}),
        };
    }

    /**
     * Adopt DurableState's merged view, which already includes staged local writes.
     * A reset can remove the last active bucket. Neither bucket counts nor entry
     * counts indicate which view is newer. Keep process-only retry and dedup state
     * without reintroducing active IDs that a peer explicitly rewound.
     */
    withMergedState(data: DailyLedgerState | undefined): DailyLedger {
        if (data?.version !== 1 || !data.dateKey || data.dateKey < this.#dateKey) { return this; }
        const next = DailyLedger.restore(data);
        next.#defaultSurface = this.#defaultSurface;
        next.#pendingClockSkewCalls = new Map(this.#pendingClockSkewCalls);
        for (const id of this.#lateRecordedIds) {
            next.#lateRecordedIds.add(id);
            next.#allRecordedIds.add(id);
        }
        return next;
    }

    static restore(data: DailyLedgerState | undefined | null): DailyLedger {
        const ledger = new DailyLedger();
        if (!data || data.version !== 1) { return ledger; }

        ledger.#dateKey = data.dateKey;
        ledger.#settled = Array.isArray(data.settled)
            ? data.settled.map(s => {
                const cloned = DailyLedger.#cloneSettled(s, false);
                DailyLedger.#reconcileRestoredSettledLegacyExec(cloned);
                for (const id of cloned.recordedCallIds || []) {
                    ledger.#allRecordedIds.add(id);
                    ledger.#allRecordedIds.add(canonicalLogicalCallId(id));
                }
                for (const c of cloned.settledCalls || []) {
                    if (c.callId) {
                        ledger.#allRecordedIds.add(c.callId);
                        ledger.#allRecordedIds.add(canonicalLogicalCallId(c.callId));
                    }
                }
                return cloned;
            })
            : [];

        if (data.accounts && typeof data.accounts === 'object') {
            for (const [email, bucket] of Object.entries(data.accounts)) {
                const restored = ledger.#cloneBucket(bucket);
                DailyLedger.#reconcileRestoredBucketLegacyExec(restored);
                ledger.#accounts.set(email, restored);
                for (const id of restored.recordedCallIds) {
                    ledger.#allRecordedIds.add(id);
                    ledger.#allRecordedIds.add(canonicalLogicalCallId(id));
                }
            }
        }

        if (data.lateDays && typeof data.lateDays === 'object') {
            for (const [dateKey, acctObj] of Object.entries(data.lateDays)) {
                if (!acctObj || typeof acctObj !== 'object') { continue; }
                const acctMap = new Map<string, LedgerAccountBucket>();
                for (const [email, bucket] of Object.entries(acctObj)) {
                    const restored = ledger.#cloneBucket(bucket);
                    DailyLedger.#reconcileRestoredBucketLegacyExec(restored);
                    acctMap.set(email, restored);
                    for (const id of restored.recordedCallIds) {
                        const canon = canonicalLogicalCallId(id);
                        ledger.#allRecordedIds.add(id);
                        ledger.#allRecordedIds.add(canon);
                        ledger.#lateRecordedIds.add(id);
                        ledger.#lateRecordedIds.add(canon);
                    }
                }
                if (acctMap.size > 0) {
                    ledger.#lateDays.set(dateKey, acctMap);
                }
            }
        }

        ledger.#indexLegacyExecState();
        ledger.normalizeIfStaleEmpty();

        return ledger;
    }

    // ─── Internal ────────────────────────────────────────────────────────

    #registerUnclaimedLegacyCall(groupKey: string, recordedCall: LedgerRecordedCall): void {
        const list = this.#unclaimedLegacyExecCalls.get(groupKey);
        if (list) { list.push(recordedCall); } else { this.#unclaimedLegacyExecCalls.set(groupKey, [recordedCall]); }
    }

    #allCallContainers(): Array<{ calls?: LedgerRecordedCall[]; ids?: string[]; holder: LedgerAccountBucket | LedgerSettledEntry }> {
        const out: Array<{ calls?: LedgerRecordedCall[]; ids?: string[]; holder: LedgerAccountBucket | LedgerSettledEntry }> = [];
        for (const b of this.#accounts.values()) { out.push({ calls: b.recordedCalls, ids: b.recordedCallIds, holder: b }); }
        for (const m of this.#lateDays.values()) {
            for (const b of m.values()) { out.push({ calls: b.recordedCalls, ids: b.recordedCallIds, holder: b }); }
        }
        for (const s of this.#settled) { out.push({ calls: s.settledCalls, ids: s.recordedCallIds, holder: s }); }
        return out;
    }

    #indexLegacyExecState(): void {
        this.#unclaimedLegacyExecCalls.clear();
        this.#unclaimedLegacySettlements.clear();
        const stepGroupsByOwner = new Map<string, Set<string>>();
        for (const { calls, holder } of this.#allCallContainers()) {
            const owner = legacyOwner(holder.accountEmail);
            for (const c of calls || []) {
                const p = parseExecDedupIdentity(c?.callId || '');
                if (!p) { continue; }
                if (p.isLegacyExecOnly) {
                    this.#registerUnclaimedLegacyCall(p.groupKey, c);
                } else if (!(typeof c.execStepOrdinal === 'number' && c.execStepOrdinal > 0)) {
                    const key = c.accountInferred ? '' : owner;
                    const groups = stepGroupsByOwner.get(key) ?? new Set<string>();
                    groups.add(p.groupKey);
                    stepGroupsByOwner.set(key, groups);
                }
            }
        }
        for (const s of this.#settled) {
            if (!Array.isArray(s.recordedCallIds)) { continue; }
            const detailedLegacyGroups = new Set<string>();
            const localStep = new Set<string>();
            for (const sc of s.settledCalls || []) {
                const sp = parseExecDedupIdentity(sc?.callId || '');
                if (!sp) { continue; }
                if (sp.isLegacyExecOnly) { detailedLegacyGroups.add(sp.groupKey); }
                else { localStep.add(sp.groupKey); }
            }
            const bare = new Set<string>();
            const idOnlySteps = new Map<string, string>();
            for (const id of s.recordedCallIds) {
                const p = parseExecDedupIdentity(id);
                if (!p) { continue; }
                if (p.isLegacyExecOnly) { bare.add(p.groupKey); }
                else if (!localStep.has(p.groupKey)) { idOnlySteps.set(p.groupKey, p.execId); }
            }
            // An ID-only claim appends its qualified ID, retaining the original.
            // Prefer a scoped slot, otherwise the step consumed the bare slot.
            for (const [group, exec] of idOnlySteps) {
                localStep.add(bare.has(group) ? group : `exec:${exec}`);
            }
            for (const group of bare) {
                if (detailedLegacyGroups.has(group) || localStep.has(group)) { continue; }
                const owner = legacyOwner(s.accountEmail);
                // A possible owner match is insufficient to retire a historical claim.
                if (stepGroupsByOwner.get(owner)?.has(group)) { continue; }
                const claims = this.#unclaimedLegacySettlements.get(group) ?? [];
                claims.push(s);
                this.#unclaimedLegacySettlements.set(group, claims);
            }
        }
    }

    static #rebuildSurfaceBreakdownFromCollapsedCalls(
        existingSb: Partial<Record<UsageSurface, SurfaceUsageStats>> | undefined,
        beforeCalls: readonly LedgerRecordedCall[],
        collapsedCalls: readonly LedgerRecordedCall[],
        fallbackSurface?: UsageSurface,
    ): Partial<Record<UsageSurface, SurfaceUsageStats>> | undefined {
        if (!existingSb) { return undefined; }
        const residualSb = cloneSurfaceBreakdown(existingSb) ?? {};
        for (const c of beforeCalls) {
            const surf = normalizeUsageSurface(c.surface ?? fallbackSurface);
            const cur = residualSb[surf];
            if (cur) {
                subtractSurfaceStats(cur, callToSurfaceStats(c, c.estimatedCost || 0, 1));
                if (!hasSurfaceStatsData(cur)) { delete residualSb[surf]; }
            }
        }
        const rebuilt: Partial<Record<UsageSurface, SurfaceUsageStats>> = residualSb;
        for (const c of collapsedCalls) {
            const surf = normalizeUsageSurface(c.surface ?? fallbackSurface);
            const cur = rebuilt[surf] || emptySurfaceStats();
            addSurfaceStats(cur, callToSurfaceStats(c, c.estimatedCost || 0, 1));
            rebuilt[surf] = cur;
        }
        for (const [k, v] of Object.entries(rebuilt)) {
            if (!v || !hasSurfaceStatsData(v)) { delete rebuilt[k as UsageSurface]; }
        }
        return Object.keys(rebuilt).length > 0 ? rebuilt : undefined;
    }

    static #rebuildWorkspaceBreakdownFromCollapsedCalls(
        existingWb: Record<string, WorkspaceUsageStats> | undefined,
        beforeCalls: readonly LedgerRecordedCall[],
        collapsedCalls: readonly LedgerRecordedCall[],
        fallbackSurface?: UsageSurface,
    ): Record<string, WorkspaceUsageStats> | undefined {
        if (!existingWb) { return undefined; }
        const residualWb = cloneWorkspaceBreakdown(existingWb) ?? {};
        for (const c of beforeCalls) {
            const wsKey = normalizeWorkspaceKey(c.workspace, c.authority);
            const cur = residualWb[wsKey];
            if (cur) {
                const surf = normalizeUsageSurface(c.surface ?? fallbackSurface);
                const knownCost = c.unpriced ? 0 : (c.estimatedCost || 0);
                subtractWorkspaceStats(cur, {
                    calls: 1, inputTokens: c.inputTokens, outputTokens: c.outputTokens,
                    thinkingTokens: c.thinkingTokens, cacheReadTokens: c.cacheReadTokens,
                    cacheCreationTokens: c.cacheCreationTokens, credits: c.credits,
                    ...cacheWriteSplit(c.cacheCreation5mTokens, c.cacheCreation1hTokens),
                    knownCostUsd: knownCost, unpricedCalls: c.unpriced ? 1 : 0,
                    bySurface: { [surf]: callToSurfaceStats(c, knownCost, 1) },
                });
                if (!hasWorkspaceStatsData(cur)) { delete residualWb[wsKey]; }
            }
        }
        const rebuilt: Record<string, WorkspaceUsageStats> = residualWb;
        for (const c of collapsedCalls) {
            const wsKey = normalizeWorkspaceKey(c.workspace, c.authority);
            addCallToWorkspaceBreakdown(rebuilt, wsKey, c, normalizeUsageSurface(c.surface ?? fallbackSurface));
        }
        for (const [k, v] of Object.entries(rebuilt)) {
            if (!v || !hasWorkspaceStatsData(v)) { delete rebuilt[k]; }
        }
        return Object.keys(rebuilt).length > 0 ? rebuilt : undefined;
    }

    static #reconcileRestoredBucketLegacyExec(bucket: LedgerAccountBucket): void {
        if (!Array.isArray(bucket.recordedCalls) || bucket.recordedCalls.length === 0) {
            return;
        }
        const beforeCalls = bucket.recordedCalls;
        const collapsed = collapseLegacyExecRecordedCalls(beforeCalls);
        bucket.recordedCallIds = pruneCollapsedLegacyRecordedCallIds(bucket.recordedCallIds || [], collapsed);
        if (collapsed.length === beforeCalls.length) {
            bucket.recordedCalls = collapsed;
            return;
        }

        const preRepresented: Record<string, LedgerModelStats> = {};
        for (const c of beforeCalls) {
            const st = preRepresented[c.modelKey] || emptyModelStats();
            addRecordedCallStats(st, c);
            preRepresented[c.modelKey] = st;
        }
        const residuals: Record<string, LedgerModelStats> = {};
        for (const [mk, ms] of Object.entries(bucket.modelStats || {})) {
            const diff = subtractModelStatsSnapshot(ms, preRepresented[mk]);
            if (hasModelStatsData(diff)) {
                residuals[mk] = diff;
            }
        }

        bucket.recordedCalls = collapsed;
        const rebuiltStats: Record<string, LedgerModelStats> = {};
        for (const c of collapsed) {
            const st = rebuiltStats[c.modelKey] || emptyModelStats();
            addRecordedCallStats(st, c);
            rebuiltStats[c.modelKey] = st;
        }
        for (const [mk, res] of Object.entries(residuals)) {
            const st = rebuiltStats[mk] || emptyModelStats();
            addModelStats(st, res);
            rebuiltStats[mk] = st;
        }
        bucket.modelStats = rebuiltStats;
        rebuildWriteTotals(bucket, rebuiltStats);

        let totalCalls = 0, totalIn = 0, totalOut = 0, totalThink = 0, totalCr = 0, totalCc = 0, totalCred = 0, totalCost = 0;
        for (const st of Object.values(rebuiltStats)) {
            totalCalls += st.calls;
            totalIn += st.inputTokens;
            totalOut += st.outputTokens;
            totalThink += st.thinkingTokens;
            totalCr += st.cacheReadTokens;
            totalCc += st.cacheCreationTokens;
            totalCred += st.credits;
            totalCost += st.estimatedCost;
        }
        bucket.totalCalls = totalCalls;
        bucket.totalInputTokens = totalIn;
        bucket.totalOutputTokens = totalOut;
        bucket.totalThinkingTokens = totalThink;
        bucket.totalCacheRead = totalCr;
        bucket.totalCacheCreation = totalCc;
        bucket.totalCredits = totalCred;
        bucket.totalEstimatedCost = totalCost;

        if (bucket.surfaceBreakdown) {
            const rebuiltSb = DailyLedger.#rebuildSurfaceBreakdownFromCollapsedCalls(
                bucket.surfaceBreakdown,
                beforeCalls,
                collapsed,
                bucket.surface,
            );
            if (rebuiltSb) { bucket.surfaceBreakdown = rebuiltSb; }
            else { delete bucket.surfaceBreakdown; }
        }
        if (bucket.workspaceBreakdown) {
            const rebuiltWb = DailyLedger.#rebuildWorkspaceBreakdownFromCollapsedCalls(
                bucket.workspaceBreakdown,
                beforeCalls,
                collapsed,
                bucket.surface,
            );
            if (rebuiltWb) { bucket.workspaceBreakdown = rebuiltWb; }
            else { delete bucket.workspaceBreakdown; }
        }
    }

    static #reconcileRestoredSettledLegacyExec(entry: LedgerSettledEntry): void {
        if (!Array.isArray(entry.settledCalls) || entry.settledCalls.length === 0) {
            return;
        }
        const beforeCalls = entry.settledCalls;
        const collapsed = collapseLegacyExecRecordedCalls(beforeCalls);
        if (Array.isArray(entry.recordedCallIds)) {
            entry.recordedCallIds = pruneCollapsedLegacyRecordedCallIds(entry.recordedCallIds, collapsed);
        }
        if (collapsed.length === beforeCalls.length) {
            entry.settledCalls = collapsed;
            return;
        }

        const preRepresented: Record<string, LedgerModelStats> = {};
        for (const c of beforeCalls) {
            const st = preRepresented[c.modelKey] || emptyModelStats();
            addRecordedCallStats(st, c);
            preRepresented[c.modelKey] = st;
        }
        const residuals: Record<string, LedgerModelStats> = {};
        for (const [mk, ms] of Object.entries(entry.modelStats || {})) {
            const diff = subtractModelStatsSnapshot(ms, preRepresented[mk]);
            if (hasModelStatsData(diff)) {
                residuals[mk] = diff;
            }
        }

        entry.settledCalls = collapsed;
        const rebuiltStats: Record<string, LedgerModelStats> = {};
        for (const c of collapsed) {
            const st = rebuiltStats[c.modelKey] || emptyModelStats();
            addRecordedCallStats(st, c);
            rebuiltStats[c.modelKey] = st;
        }
        for (const [mk, res] of Object.entries(residuals)) {
            const st = rebuiltStats[mk] || emptyModelStats();
            addModelStats(st, res);
            rebuiltStats[mk] = st;
        }
        entry.modelStats = rebuiltStats;
        rebuildWriteTotals(entry, rebuiltStats);
        entry.modelCalls = {};
        let totalCalls = 0, totalIn = 0, totalOut = 0, totalThink = 0, totalCr = 0, totalCc = 0, totalCred = 0, totalCost = 0;
        for (const [mk, st] of Object.entries(rebuiltStats)) {
            entry.modelCalls[mk] = st.calls;
            totalCalls += st.calls;
            totalIn += st.inputTokens;
            totalOut += st.outputTokens;
            totalThink += st.thinkingTokens;
            totalCr += st.cacheReadTokens;
            totalCc += st.cacheCreationTokens;
            totalCred += st.credits;
            totalCost += st.estimatedCost;
        }
        entry.poolModelLabels = Object.keys(rebuiltStats);
        entry.totalCalls = totalCalls;
        entry.totalInputTokens = totalIn;
        entry.totalOutputTokens = totalOut;
        entry.totalThinkingTokens = totalThink;
        entry.totalCacheRead = totalCr;
        entry.totalCacheCreation = totalCc;
        entry.totalCredits = totalCred;
        entry.totalEstimatedCost = totalCost;

        if (entry.surfaceBreakdown) {
            const rebuiltSb = DailyLedger.#rebuildSurfaceBreakdownFromCollapsedCalls(
                entry.surfaceBreakdown,
                beforeCalls,
                collapsed,
                entry.surface,
            );
            if (rebuiltSb) { entry.surfaceBreakdown = rebuiltSb; }
            else { delete entry.surfaceBreakdown; }
        }
        if (entry.workspaceBreakdown) {
            const rebuiltWb = DailyLedger.#rebuildWorkspaceBreakdownFromCollapsedCalls(
                entry.workspaceBreakdown,
                beforeCalls,
                collapsed,
                entry.surface,
            );
            if (rebuiltWb) { entry.workspaceBreakdown = rebuiltWb; }
            else { delete entry.workspaceBreakdown; }
        }
    }

    #tryClaimLegacyExecCall(
        parsedExec: ParsedExecDedupIdentity,
        incomingCall: GMCallEntry,
        incomingOwner: string,
        newId: string,
        canonicalId: string,
        isLateDay: boolean,
        execStepOrdinal?: number,
        incomingSurface?: UsageSurface,
    ): LegacyMatch {
        // Pre-v1.18.4 bare `exec:<id>` keys could ONLY ever record the first occurrence (`execStepOrdinal === 0`)
        // of an `executionId` in a conversation; subsequent steps (`execStepOrdinal > 0`) were dropped by v1.18.3
        // and must NEVER steal skipped Step #1's legacy slot!
        const laterStep = typeof execStepOrdinal === 'number' && execStepOrdinal > 0;
        const keys = parsedExec.scope ? [parsedExec.groupKey, `exec:${parsedExec.execId}`] : [parsedExec.groupKey];
        let possibleReplay = false;
        const canClaim = (owner: string): boolean => {
            if (laterStep) {
                // An unbound hash and its live account cannot both be buckets:
                // rebindRestoredAccount deliberately refuses to merge them.
                if (owner && projectedOwner.test(owner) !== projectedOwner.test(incomingOwner)) {
                    possibleReplay = true;
                }
                return false;
            }
            const match = legacyOwnerMatch(owner, incomingOwner);
            if (match === 'retryable') { possibleReplay = true; }
            return match === 'duplicate';
        };
        const markSeen = (): 'duplicate' => {
            this.#allRecordedIds.add(newId);
            this.#allRecordedIds.add(canonicalId);
            if (isLateDay) { this.#lateRecordedIds.add(newId); this.#lateRecordedIds.add(canonicalId); }
            return 'duplicate';
        };
        for (const gKey of keys) {
            const list = this.#unclaimedLegacyExecCalls.get(gKey);
            const idx = list ? list.findIndex(rc => {
                if (!laterStep && !legacyRecordedCallMatchesIncoming(rc, incomingCall)) { return false; }
                const owner = rc.account || this.#allCallContainers().find(c => c.calls?.includes(rc))?.holder.accountEmail;
                return canClaim(legacyOwner(owner, rc.accountInferred));
            }) : -1;
            if (list && idx >= 0) {
                const [matchedRc] = list.splice(idx, 1);
                if (list.length === 0) { this.#unclaimedLegacyExecCalls.delete(gKey); }
                const oldCanon = canonicalLogicalCallId(matchedRc.callId);
                matchedRc.callId = newId;
                if (!isValidCallTimestamp(matchedRc.createdAt) && isValidCallTimestamp(incomingCall.createdAt)) {
                    matchedRc.createdAt = incomingCall.createdAt;
                    matchedRc.createdAtMs = parseCallCreatedAtMs(incomingCall.createdAt);
                }
                const upgradedSurface =
                    (!matchedRc.surface || matchedRc.surface === 'unknown')
                    && incomingSurface
                    && incomingSurface !== 'unknown';
                if (upgradedSurface) {
                    matchedRc.surface = incomingSurface;
                }
                for (const { calls, ids, holder } of this.#allCallContainers()) {
                    if (!calls?.includes(matchedRc)) { continue; }
                    if (Array.isArray(ids)) {
                        const pos = ids.findIndex(x => canonicalLogicalCallId(x) === oldCanon);
                        if (pos >= 0) { ids[pos] = newId; } else if (!ids.includes(newId)) { ids.push(newId); }
                    }
                    if (upgradedSurface && incomingSurface) {
                        if (!holder.surfaceBreakdown) {
                            if ((holder.totalCalls || 0) <= 1) {
                                holder.surface = incomingSurface;
                            } else {
                                // Multi-call bucket with no prior `surfaceBreakdown`: build per-call breakdown
                                // (+ `'unknown'` residual) instead of relabeling `holder.surface` for all calls (#53.11)!
                                const priorSurf = normalizeUsageSurface(holder.surface);
                                const sb: Partial<Record<UsageSurface, SurfaceUsageStats>> = {};
                                const residual: SurfaceUsageStats = {
                                    calls: holder.totalCalls,
                                    inputTokens: holder.totalInputTokens,
                                    outputTokens: holder.totalOutputTokens,
                                    thinkingTokens: holder.totalThinkingTokens || 0,
                                    cacheReadTokens: holder.totalCacheRead,
                                    cacheCreationTokens: holder.totalCacheCreation || 0,
                                    ...cacheWriteSplit(holder.totalCacheCreation5m, holder.totalCacheCreation1h),
                                    credits: holder.totalCredits,
                                    estimatedCost: holder.totalEstimatedCost,
                                };
                                for (const c of calls) {
                                    subtractSurfaceStats(residual, callToSurfaceStats(c, c.estimatedCost || 0, 1));
                                }
                                if (hasSurfaceStatsData(residual)) {
                                    sb[priorSurf] = residual;
                                }
                                for (const c of calls) {
                                    if (c.surface === undefined) { c.surface = priorSurf; }
                                    const cSurf = normalizeUsageSurface(c.surface);
                                    const cur = sb[cSurf] || emptySurfaceStats();
                                    addSurfaceStats(cur, callToSurfaceStats(c, c.estimatedCost || 0, 1));
                                    sb[cSurf] = cur;
                                }
                                holder.surfaceBreakdown = sb;
                                const dominant = dominantUsageSurface(sb, priorSurf);
                                if (dominant) {
                                    holder.surface = dominant;
                                }
                            }
                        } else {
                            const prevUnknown = holder.surfaceBreakdown.unknown;
                            if (prevUnknown && prevUnknown.calls > 0) {
                                prevUnknown.calls = Math.max(0, prevUnknown.calls - 1);
                                prevUnknown.inputTokens = Math.max(0, prevUnknown.inputTokens - matchedRc.inputTokens);
                                prevUnknown.outputTokens = Math.max(0, prevUnknown.outputTokens - matchedRc.outputTokens);
                                prevUnknown.thinkingTokens = Math.max(0, prevUnknown.thinkingTokens - matchedRc.thinkingTokens);
                                prevUnknown.cacheReadTokens = Math.max(0, prevUnknown.cacheReadTokens - matchedRc.cacheReadTokens);
                                prevUnknown.cacheCreationTokens = Math.max(0, prevUnknown.cacheCreationTokens - matchedRc.cacheCreationTokens);
                                subtractWriteSplit(prevUnknown, matchedRc);
                                prevUnknown.credits = Math.max(0, prevUnknown.credits - matchedRc.credits);
                                prevUnknown.estimatedCost = Math.max(0, prevUnknown.estimatedCost - matchedRc.estimatedCost);
                                if (prevUnknown.calls === 0) {
                                    delete holder.surfaceBreakdown.unknown;
                                }
                            }
                            const targetStats = holder.surfaceBreakdown[incomingSurface] || emptySurfaceStats();
                            addSurfaceStats(targetStats, {
                                calls: 1,
                                inputTokens: matchedRc.inputTokens,
                                outputTokens: matchedRc.outputTokens,
                                thinkingTokens: matchedRc.thinkingTokens,
                                cacheReadTokens: matchedRc.cacheReadTokens,
                                cacheCreationTokens: matchedRc.cacheCreationTokens,
                                ...cacheWriteSplit(matchedRc.cacheCreation5mTokens, matchedRc.cacheCreation1hTokens),
                                credits: matchedRc.credits,
                                estimatedCost: matchedRc.estimatedCost,
                            });
                            holder.surfaceBreakdown[incomingSurface] = targetStats;
                            const dominant = dominantUsageSurface(holder.surfaceBreakdown, incomingSurface);
                            if (dominant) {
                                holder.surface = dominant;
                            }
                        }
                    }
                }
                return markSeen();
            }
        }
        for (const gKey of keys) {
            const claims = this.#unclaimedLegacySettlements.get(gKey);
            if (!claims) { continue; }
            const idx = claims.findIndex(s => canClaim(legacyOwner(s.accountEmail)));
            if (idx < 0) { continue; }
            const [settlement] = claims.splice(idx, 1);
            if (!claims.length) { this.#unclaimedLegacySettlements.delete(gKey); }
            const ids = settlement.recordedCallIds;
            if (ids && !ids.includes(newId)) { ids.push(newId); }
            return markSeen();
        }
        return possibleReplay ? 'retryable' : undefined;
    }

    #matchStepQualifiedCall(parsedLegacy: ParsedExecDedupIdentity, incomingCall: GMCallEntry, incomingOwner: string): LegacyMatch {
        let result: LegacyMatch;
        for (const { calls, holder } of this.#allCallContainers()) {
            for (const rc of calls || []) {
                if (typeof rc.execStepOrdinal === 'number' && rc.execStepOrdinal > 0) { continue; }
                const p = parseExecDedupIdentity(rc.callId);
                if (!p || p.isLegacyExecOnly || p.execId !== parsedLegacy.execId) { continue; }
                if (parsedLegacy.scope && p.scope && parsedLegacy.scope !== p.scope) { continue; }
                if (!legacyRecordedCallMatchesIncoming(rc, incomingCall)) { continue; }
                const match = legacyOwnerMatch(legacyOwner(holder.accountEmail, rc.accountInferred), incomingOwner);
                if (match === 'duplicate') { return match; }
                if (match === 'retryable') { result = match; }
            }
        }
        return result;
    }

    #cloneBucket(bucket: LedgerAccountBucket): LedgerAccountBucket {
        const { surfaceBreakdown: rawSb, workspaceBreakdown: rawWb, ...rest } = bucket;
        const clonedBreakdown = cloneSurfaceBreakdown(rawSb);
        const clonedWorkspaceBreakdown = cloneWorkspaceBreakdown(rawWb);
        return {
            ...rest,
            modelStats: Object.fromEntries(
                Object.entries(bucket.modelStats && typeof bucket.modelStats === 'object' ? bucket.modelStats : {}).map(([k, v]) => [k, { ...v }]),
            ),
            recordedCallIds: Array.isArray(bucket.recordedCallIds) ? [...bucket.recordedCallIds] : [],
            recordedCalls: Array.isArray(bucket.recordedCalls) ? bucket.recordedCalls.map(c => ({ ...c })) : [],
            ...(clonedBreakdown ? { surfaceBreakdown: clonedBreakdown } : {}),
            ...(clonedWorkspaceBreakdown ? { workspaceBreakdown: clonedWorkspaceBreakdown } : {}),
        };
    }

    #resetForNewDay(newDateKey: string): void {
        this.#dateKey = newDateKey;
        this.#accounts.clear();
        this.#settled = [];
        this.#unclaimedLegacyExecCalls.clear();
        this.#unclaimedLegacySettlements.clear();
        this.#allRecordedIds.clear();
        for (const id of this.#lateRecordedIds) {
            this.#allRecordedIds.add(id);
        }
    }
}

// ─── Workspace Attribution Leaderboard & Swarm Cost Compatibility ────────────

export interface WorkspaceLeaderboardCycleLike {
    gmTotalCalls?: number;
    totalInputTokens?: number;
    totalOutputTokens?: number;
    gmTotalTokens?: number;
    gmTotalAllTokens?: number;
    gmTotalCacheRead?: number;
    gmTotalCacheCreation?: number;
    gmTotalThinkingTokens?: number;
    gmTotalCredits?: number;
    estimatedCost?: number;
    surface?: UsageSurface;
    surfaceBreakdown?: Partial<Record<UsageSurface, SurfaceUsageStats>>;
    workspaceBreakdown?: Record<string, WorkspaceUsageStats>;
    gmModelStats?: Record<string, {
        calls: number;
        inputTokens: number;
        outputTokens: number;
        thinkingTokens: number;
        cacheReadTokens?: number;
        cacheCreationTokens?: number;
        credits: number;
        estimatedCost?: number;
    }>;
    lateMergedCalls?: Record<string, {
        callId: string;
        cascadeId?: string;
        workspace?: string;
        authority?: string;
        surface?: UsageSurface;
        inputTokens: number;
        outputTokens: number;
        thinkingTokens: number;
        cacheReadTokens: number;
        cacheCreationTokens: number;
        estimatedCost: number;
        unpriced?: boolean;
        modelId?: string;
        createdAt?: string;
    }>;
}

export interface WorkspaceLeaderboardRecordLike {
    date: string;
    cycles: readonly WorkspaceLeaderboardCycleLike[];
}

export interface SwarmGroupAttributionSpec {
    rootId: string;
    memberIds?: readonly string[];
}

export interface WorkspaceLeaderboardInput {
    records?: readonly WorkspaceLeaderboardRecordLike[];
    cycles?: readonly WorkspaceLeaderboardCycleLike[];
    ledger?: Pick<DailyLedger, 'getLiveDaySnapshot' | 'getLateDaySnapshots'> | LedgerDayData | null;
    calls?: readonly LedgerRecordedCall[];
    /** Exact surface filter (`'app' | 'ide' | 'cli' | 'unknown' | 'all'`); NEVER proportionally scales legacy aggregates. */
    surfaceFilter?: UsageSurface | 'all';
    /** Sort `__unattributed__` after attributed projects (default `true`). */
    sortUnattributedLast?: boolean;
    /** Optional swarm groups for direct vs inclusive unique-call group cost compatibility. */
    swarmGroups?: readonly SwarmGroupAttributionSpec[];
}

export interface WorkspaceLeaderboardRow {
    workspaceKey: string;
    displayLabel: string;
    isUnattributed: boolean;
    authority?: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    /** Additive total tokens: `inputTokens + cacheReadTokens + cacheCreationTokens + outputTokens` (thinking is a subset of output). */
    totalTokens: number;
    knownCostUsd: number;
    unpricedCalls: number;
    bySurface: Partial<Record<UsageSurface, SurfaceUsageStats>>;
}

export interface WorkspaceLeaderboardResult {
    rows: WorkspaceLeaderboardRow[];
    totals: {
        calls: number;
        inputTokens: number;
        outputTokens: number;
        thinkingTokens: number;
        cacheReadTokens: number;
        cacheCreationTokens: number;
        totalTokens: number;
        knownCostUsd: number;
        unpricedCalls: number;
        bySurface: Partial<Record<UsageSurface, SurfaceUsageStats>>;
    };
    unattributedRow: WorkspaceLeaderboardRow | null;
    /** Deduplicated direct vs inclusive Swarm group cost summaries keyed by `rootId` when `swarmGroups` is provided. */
    swarmGroupCosts?: Record<string, SwarmGroupCostSummary>;
}

/**
 * Convert ledger recorded calls into {@link SwarmCostCallLike} entries compatible with
 * `src/core/swarm-registry.ts`'s `aggregateSwarmGroupCost`, preserving canonical logical
 * call IDs and explicit `costUsd: null` for unpriced calls.
 */
export function convertLedgerCallsToSwarmCostCalls(
    calls: readonly LedgerRecordedCall[],
): SwarmCostCallLike[] {
    const out: SwarmCostCallLike[] = [];
    for (const c of calls) {
        if (!c) { continue; }
        const cid = (c.cascadeId || '').trim()
            || (() => {
                const pipeIdx = (c.callId || '').indexOf('|');
                if (pipeIdx > 0) {
                    return c.callId.slice(0, pipeIdx).replace(/:\d+$/, '').trim();
                }
                return '';
            })();
        if (!cid) { continue; }
        out.push({
            logicalCallId: canonicalLogicalCallId(c.callId),
            cascadeId: cid,
            costUsd: c.unpriced ? null : (Number.isFinite(c.estimatedCost) && c.estimatedCost >= 0 ? c.estimatedCost : null),
            model: c.modelId || c.modelKey,
            createdAt: c.createdAt,
            inputTokens: c.inputTokens,
            outputTokens: c.outputTokens,
            cacheReadTokens: c.cacheReadTokens,
            cacheCreationTokens: c.cacheCreationTokens,
            thinkingTokens: c.thinkingTokens,
        });
    }
    return out;
}

/**
 * Aggregate Swarm direct member costs vs inclusive unique-call group totals directly
 * from a {@link DailyLedger}, {@link LedgerDayData}, or recorded call list.
 */
export function aggregateLedgerSwarmGroupCost(input: {
    rootId: string;
    memberIds?: readonly string[];
    ledger?: Pick<DailyLedger, 'getLiveDaySnapshot' | 'getLateDaySnapshots'> | LedgerDayData | null;
    calls?: readonly LedgerRecordedCall[];
}): SwarmGroupCostSummary {
    const collected: LedgerRecordedCall[] = [];
    if (input.calls) {
        collected.push(...input.calls);
    }
    if (input.ledger) {
        const daySnapshots: LedgerDayData[] = 'getLiveDaySnapshot' in input.ledger
            ? [
                input.ledger.getLiveDaySnapshot(),
                ...(typeof input.ledger.getLateDaySnapshots === 'function' ? input.ledger.getLateDaySnapshots() : []),
            ]
            : [input.ledger];
        for (const day of daySnapshots) {
            for (const b of Object.values(day.accounts || {})) {
                if (Array.isArray(b.recordedCalls)) { collected.push(...b.recordedCalls); }
            }
            for (const s of day.settled || []) {
                if (Array.isArray(s.settledCalls)) { collected.push(...s.settledCalls); }
            }
        }
    }
    return aggregateSwarmGroupCost({
        rootId: input.rootId,
        memberIds: input.memberIds,
        calls: convertLedgerCallsToSwarmCostCalls(collected),
    });
}

function safePos(n: number | undefined): number {
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
}

function compareCodeUnitAsc(a: string, b: string): number {
    if (a < b) { return -1; }
    if (a > b) { return 1; }
    return 0;
}

/**
 * Pure project attribution leaderboard aggregator over archived records/cycles, live ledgers,
 * and/or call arrays.
 *
 * Guarantees:
 * - Legacy or unattributable historical records map explicitly to `'__unattributed__'`
 *   (`isUnattributed: true`, `displayLabel: 'Unattributed'`) — NEVER proportionally smeared!
 * - Surface filtering uses exact per-surface counts (`bySurface[surf]`), NEVER proportional scaling!
 * - Raw call inputs are deduplicated by canonical logical call ID (`canonicalLogicalCallId`).
 * - Optional `swarmGroups` computes compatible direct vs inclusive unique-call Swarm group costs.
 */
export function aggregateWorkspaceLeaderboard(
    input: WorkspaceLeaderboardInput,
): WorkspaceLeaderboardResult {
    const surfaceFilter = input.surfaceFilter && input.surfaceFilter !== 'all'
        ? normalizeUsageSurface(input.surfaceFilter)
        : null;
    const sortUnattributedLast = input.sortUnattributedLast !== false;

    const acc = new Map<string, WorkspaceUsageStats>();
    const swarmCallsPool: LedgerRecordedCall[] = [];
    const seenLogicalCallIds = new Set<string>();

    const ensureAcc = (wsKey: string, authority?: string): WorkspaceUsageStats => {
        const key = wsKey || UNATTRIBUTED_WORKSPACE_KEY;
        let entry = acc.get(key);
        if (!entry) {
            entry = emptyWorkspaceStats(authority);
            acc.set(key, entry);
        } else if (!entry.authority && authority) {
            entry.authority = authority;
        }
        return entry;
    };

    const ingestWorkspaceBreakdown = (
        breakdown: Record<string, WorkspaceUsageStats>,
    ): void => {
        for (const [rawKey, rawStats] of Object.entries(breakdown)) {
            if (!rawStats || !hasWorkspaceStatsData(rawStats)) { continue; }
            const wsKey = rawKey === UNATTRIBUTED_WORKSPACE_KEY
                ? UNATTRIBUTED_WORKSPACE_KEY
                : normalizeWorkspaceKey(rawKey, undefined);

            if (surfaceFilter) {
                const surfStats = rawStats.bySurface?.[surfaceFilter];
                if (!surfStats || !hasSurfaceStatsData(surfStats)) { continue; }
                const target = ensureAcc(wsKey, rawStats.authority);
                const totalWsCalls = safePos(rawStats.calls);
                // Preserve unpricedCalls only when unambiguously single-surface; never fabricate fractional splits.
                const exactUnpriced = (totalWsCalls > 0 && surfStats.calls === totalWsCalls)
                    ? safePos(rawStats.unpricedCalls)
                    : 0;
                addWorkspaceStats(target, {
                    calls: safePos(surfStats.calls),
                    inputTokens: safePos(surfStats.inputTokens),
                    outputTokens: safePos(surfStats.outputTokens),
                    thinkingTokens: safePos(surfStats.thinkingTokens),
                    cacheReadTokens: safePos(surfStats.cacheReadTokens),
                    cacheCreationTokens: safePos(surfStats.cacheCreationTokens),
                    credits: safePos(surfStats.credits),
                    knownCostUsd: safePos(surfStats.estimatedCost),
                    unpricedCalls: exactUnpriced,
                    authority: rawStats.authority,
                    bySurface: { [surfaceFilter]: { ...surfStats } },
                });
            } else {
                const target = ensureAcc(wsKey, rawStats.authority);
                addWorkspaceStats(target, rawStats);
            }
        }
    };

    const ingestRecordedCalls = (
        calls: readonly LedgerRecordedCall[],
        fallbackSurface: UsageSurface = 'unknown',
    ): void => {
        for (const c of calls) {
            if (!c) { continue; }
            const canonId = c.callId ? canonicalLogicalCallId(c.callId) : '';
            if (canonId) {
                if (seenLogicalCallIds.has(canonId)) { continue; }
                seenLogicalCallIds.add(canonId);
            }
            const surf = normalizeUsageSurface(c.surface ?? fallbackSurface);
            if (surfaceFilter && surf !== surfaceFilter) { continue; }
            const wsKey = normalizeWorkspaceKey(c.workspace, c.authority);
            const target = ensureAcc(wsKey, c.authority);
            const knownCost = c.unpriced ? 0 : safePos(c.estimatedCost);
            addWorkspaceStats(target, {
                calls: 1,
                inputTokens: safePos(c.inputTokens),
                outputTokens: safePos(c.outputTokens),
                thinkingTokens: safePos(c.thinkingTokens),
                cacheReadTokens: safePos(c.cacheReadTokens),
                cacheCreationTokens: safePos(c.cacheCreationTokens),
                credits: safePos(c.credits),
                knownCostUsd: knownCost,
                unpricedCalls: c.unpriced ? 1 : 0,
                authority: c.authority,
                bySurface: {
                    [surf]: {
                        calls: 1,
                        inputTokens: safePos(c.inputTokens),
                        outputTokens: safePos(c.outputTokens),
                        thinkingTokens: safePos(c.thinkingTokens),
                        cacheReadTokens: safePos(c.cacheReadTokens),
                        cacheCreationTokens: safePos(c.cacheCreationTokens),
                        credits: safePos(c.credits),
                        estimatedCost: knownCost,
                    },
                },
            });
            swarmCallsPool.push(c);
        }
    };

    const ingestCycle = (cycle: WorkspaceLeaderboardCycleLike): void => {
        if (!cycle) { return; }
        if (cycle.lateMergedCalls) {
            for (const lc of Object.values(cycle.lateMergedCalls)) {
                if (!lc || !lc.callId) { continue; }
                const lcSurf = normalizeUsageSurface(lc.surface ?? cycle.surface);
                if (surfaceFilter && lcSurf !== surfaceFilter) { continue; }
                swarmCallsPool.push({
                    callId: lc.callId,
                    createdAt: lc.createdAt || '',
                    createdAtMs: 0,
                    modelId: lc.modelId || '',
                    modelKey: lc.modelId || '',
                    inputTokens: safePos(lc.inputTokens),
                    outputTokens: safePos(lc.outputTokens),
                    thinkingTokens: safePos(lc.thinkingTokens),
                    cacheReadTokens: safePos(lc.cacheReadTokens),
                    cacheCreationTokens: safePos(lc.cacheCreationTokens),
                    credits: 0,
                    estimatedCost: safePos(lc.estimatedCost),
                    ...(lc.surface ? { surface: lc.surface } : {}),
                    ...(lc.cascadeId ? { cascadeId: lc.cascadeId } : {}),
                    ...(lc.workspace ? { workspace: lc.workspace } : {}),
                    ...(lc.authority ? { authority: lc.authority } : {}),
                    ...(lc.unpriced ? { unpriced: true } : {}),
                });
            }
        }
        if (cycle.workspaceBreakdown && Object.keys(cycle.workspaceBreakdown).length > 0) {
            ingestWorkspaceBreakdown(cycle.workspaceBreakdown);
            return;
        }
        // Legacy unattributed cycle -> map explicitly to UNATTRIBUTED_WORKSPACE_KEY (NEVER smear!)
        const gmCalls = safePos(cycle.gmTotalCalls);
        let inputTokens = 0;
        let outputTokens = 0;
        let thinkingTokens = 0;
        let cacheReadTokens = 0;
        let cacheCreationTokens = 0;
        let credits = safePos(cycle.gmTotalCredits);
        let knownCostUsd = safePos(cycle.estimatedCost);
        let unpricedCalls = 0;

        if (cycle.gmModelStats && Object.keys(cycle.gmModelStats).length > 0) {
            for (const gms of Object.values(cycle.gmModelStats)) {
                inputTokens += safePos(gms.inputTokens);
                outputTokens += safePos(gms.outputTokens);
                thinkingTokens += safePos(gms.thinkingTokens);
                cacheReadTokens += safePos(gms.cacheReadTokens);
                cacheCreationTokens += safePos(gms.cacheCreationTokens);
                if (gms.estimatedCost === undefined && gms.calls > 0 && knownCostUsd === 0) {
                    unpricedCalls += safePos(gms.calls);
                }
            }
        } else {
            inputTokens = safePos(cycle.totalInputTokens);
            outputTokens = safePos(cycle.totalOutputTokens);
            thinkingTokens = safePos(cycle.gmTotalThinkingTokens);
            cacheReadTokens = safePos(cycle.gmTotalCacheRead);
            cacheCreationTokens = safePos(cycle.gmTotalCacheCreation);
        }

        if (gmCalls <= 0 && inputTokens <= 0 && outputTokens <= 0 && cacheReadTokens <= 0 && knownCostUsd <= 0) {
            return;
        }

        const clonedSurfaces = cloneSurfaceBreakdown(cycle.surfaceBreakdown);
        if (surfaceFilter) {
            if (clonedSurfaces) {
                const match = clonedSurfaces[surfaceFilter];
                if (!match || !hasSurfaceStatsData(match)) { return; }
                const target = ensureAcc(UNATTRIBUTED_WORKSPACE_KEY);
                addWorkspaceStats(target, {
                    calls: safePos(match.calls),
                    inputTokens: safePos(match.inputTokens),
                    outputTokens: safePos(match.outputTokens),
                    thinkingTokens: safePos(match.thinkingTokens),
                    cacheReadTokens: safePos(match.cacheReadTokens),
                    cacheCreationTokens: safePos(match.cacheCreationTokens),
                    credits: safePos(match.credits),
                    knownCostUsd: safePos(match.estimatedCost),
                    unpricedCalls: 0,
                    bySurface: { [surfaceFilter]: { ...match } },
                });
                return;
            }
            const cycleSurf = normalizeUsageSurface(cycle.surface);
            if (cycleSurf !== surfaceFilter) { return; }
        }

        const fallbackSurf = normalizeUsageSurface(cycle.surface);
        const bySurface: Partial<Record<UsageSurface, SurfaceUsageStats>> = clonedSurfaces ?? {
            [fallbackSurf]: {
                calls: gmCalls,
                inputTokens,
                outputTokens,
                thinkingTokens,
                cacheReadTokens,
                cacheCreationTokens,
                credits,
                estimatedCost: knownCostUsd,
            },
        };

        const target = ensureAcc(UNATTRIBUTED_WORKSPACE_KEY);
        addWorkspaceStats(target, {
            calls: gmCalls,
            inputTokens,
            outputTokens,
            thinkingTokens,
            cacheReadTokens,
            cacheCreationTokens,
            credits,
            knownCostUsd,
            unpricedCalls,
            bySurface,
        });
    };

    if (input.records) {
        for (const rec of input.records) {
            if (!rec || !Array.isArray(rec.cycles)) { continue; }
            for (const c of rec.cycles) {
                ingestCycle(c);
            }
        }
    }
    if (input.cycles) {
        for (const c of input.cycles) {
            ingestCycle(c);
        }
    }
    if (input.ledger) {
        const daySnapshots: LedgerDayData[] = 'getLiveDaySnapshot' in input.ledger
            ? [
                input.ledger.getLiveDaySnapshot(),
                ...(typeof input.ledger.getLateDaySnapshots === 'function' ? input.ledger.getLateDaySnapshots() : []),
            ]
            : [input.ledger];
        const ingestLegacyItem = (
            item: Pick<LedgerAccountBucket, 'totalCalls' | 'totalInputTokens' | 'totalOutputTokens' | 'totalThinkingTokens' | 'totalCacheRead' | 'totalCacheCreation' | 'totalCredits' | 'totalEstimatedCost' | 'surface' | 'surfaceBreakdown'>,
        ): void => {
            const surf = normalizeUsageSurface(item.surface);
            if (surfaceFilter && surf !== surfaceFilter && !item.surfaceBreakdown?.[surfaceFilter]) { return; }
            const snap: SurfaceUsageStats = {
                calls: item.totalCalls, inputTokens: item.totalInputTokens, outputTokens: item.totalOutputTokens,
                thinkingTokens: item.totalThinkingTokens || 0, cacheReadTokens: item.totalCacheRead,
                cacheCreationTokens: item.totalCacheCreation || 0, credits: item.totalCredits, estimatedCost: item.totalEstimatedCost,
            };
            ingestWorkspaceBreakdown({
                [UNATTRIBUTED_WORKSPACE_KEY]: {
                    calls: snap.calls, inputTokens: snap.inputTokens, outputTokens: snap.outputTokens,
                    thinkingTokens: snap.thinkingTokens, cacheReadTokens: snap.cacheReadTokens,
                    cacheCreationTokens: snap.cacheCreationTokens, credits: snap.credits,
                    knownCostUsd: snap.estimatedCost, unpricedCalls: 0,
                    bySurface: cloneSurfaceBreakdown(item.surfaceBreakdown) ?? { [surf]: snap },
                },
            });
        };
        for (const day of daySnapshots) {
            for (const bucket of Object.values(day.accounts || {})) {
                if (Array.isArray(bucket.recordedCalls) && bucket.recordedCalls.length > 0) {
                    ingestRecordedCalls(bucket.recordedCalls, normalizeUsageSurface(bucket.surface));
                } else if (bucket.workspaceBreakdown && Object.keys(bucket.workspaceBreakdown).length > 0) {
                    ingestWorkspaceBreakdown(bucket.workspaceBreakdown);
                } else if (bucket.totalCalls > 0) {
                    ingestLegacyItem(bucket);
                }
            }
            for (const settled of day.settled || []) {
                if (Array.isArray(settled.settledCalls) && settled.settledCalls.length > 0) {
                    ingestRecordedCalls(settled.settledCalls, normalizeUsageSurface(settled.surface));
                } else if (settled.workspaceBreakdown && Object.keys(settled.workspaceBreakdown).length > 0) {
                    ingestWorkspaceBreakdown(settled.workspaceBreakdown);
                } else if (settled.totalCalls > 0) {
                    ingestLegacyItem(settled);
                }
            }
        }
    }
    if (input.calls && input.calls.length > 0) {
        ingestRecordedCalls(input.calls);
    }

    const rows: WorkspaceLeaderboardRow[] = [];
    const totalBySurface: Partial<Record<UsageSurface, SurfaceUsageStats>> = {};
    const totals = {
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        totalTokens: 0,
        knownCostUsd: 0,
        unpricedCalls: 0,
        bySurface: totalBySurface,
    };

    for (const [wsKey, stats] of acc.entries()) {
        if (!hasWorkspaceStatsData(stats)) { continue; }
        const isUnattributed = wsKey === UNATTRIBUTED_WORKSPACE_KEY;
        const totalTokens = stats.inputTokens + stats.cacheReadTokens + stats.cacheCreationTokens + stats.outputTokens;
        const bySurface = cloneSurfaceBreakdown(stats.bySurface) ?? {};
        const row: WorkspaceLeaderboardRow = {
            workspaceKey: wsKey,
            displayLabel: deriveWorkspaceDisplayLabel(wsKey),
            isUnattributed,
            ...(stats.authority ? { authority: stats.authority } : {}),
            calls: stats.calls,
            inputTokens: stats.inputTokens,
            outputTokens: stats.outputTokens,
            thinkingTokens: stats.thinkingTokens,
            cacheReadTokens: stats.cacheReadTokens,
            cacheCreationTokens: stats.cacheCreationTokens,
            totalTokens,
            knownCostUsd: stats.knownCostUsd,
            unpricedCalls: stats.unpricedCalls,
            bySurface,
        };
        rows.push(row);

        totals.calls += row.calls;
        totals.inputTokens += row.inputTokens;
        totals.outputTokens += row.outputTokens;
        totals.thinkingTokens += row.thinkingTokens;
        totals.cacheReadTokens += row.cacheReadTokens;
        totals.cacheCreationTokens += row.cacheCreationTokens;
        totals.totalTokens += row.totalTokens;
        totals.knownCostUsd += row.knownCostUsd;
        totals.unpricedCalls += row.unpricedCalls;
        for (const [sk, sv] of Object.entries(bySurface)) {
            if (!sv || !hasSurfaceStatsData(sv)) { continue; }
            const surf = normalizeUsageSurface(sk);
            const cur = totalBySurface[surf] || emptySurfaceStats();
            addSurfaceStats(cur, sv);
            totalBySurface[surf] = cur;
        }
    }

    rows.sort((a, b) => {
        if (sortUnattributedLast && a.isUnattributed !== b.isUnattributed) {
            return a.isUnattributed ? 1 : -1;
        }
        if (b.knownCostUsd !== a.knownCostUsd) { return b.knownCostUsd - a.knownCostUsd; }
        if (b.totalTokens !== a.totalTokens) { return b.totalTokens - a.totalTokens; }
        if (b.calls !== a.calls) { return b.calls - a.calls; }
        return compareCodeUnitAsc(a.workspaceKey, b.workspaceKey);
    });

    const unattributedRow = rows.find(r => r.isUnattributed) ?? null;

    let swarmGroupCosts: Record<string, SwarmGroupCostSummary> | undefined;
    if (input.swarmGroups && input.swarmGroups.length > 0) {
        swarmGroupCosts = {};
        const swarmCostCalls = convertLedgerCallsToSwarmCostCalls(swarmCallsPool);
        for (const group of input.swarmGroups) {
            const rootId = (group.rootId || '').trim();
            if (!rootId) { continue; }
            swarmGroupCosts[rootId] = aggregateSwarmGroupCost({
                rootId,
                memberIds: group.memberIds,
                calls: swarmCostCalls,
            });
        }
    }

    return {
        rows,
        totals,
        unattributedRow,
        ...(swarmGroupCosts ? { swarmGroupCosts } : {}),
    };
}

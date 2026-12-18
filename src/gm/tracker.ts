// ─── GM Tracker Class ────────────────────────────────────────────────────────
// Core GMTracker class: fetch, aggregate, reset, serialize.

import { LSInfo } from '../discovery';
import { rpcCall } from '../rpc-client';
import { fetchTrajectoryGeneratorMetadataResult, requireGeneratorMetadata, validateStepsPageResponse, type RawGeneratorMetadataEntry } from '../tracker';
import { normalizeModelDisplayName, getQuotaPoolKey, resolveModelId, expandKnownQuotaPoolModelIds, type ModelConfig } from '../models';
import type { QuotaSession } from '../quota-tracker';
import type {
    GMCallEntry,
    GMCheckpointSummary,
    GMCompletionConfig,
    GMConversationData,
    GMModelStats,
    GMSummary,
    GMSystemContextItem,
    GMTrackerState,
    TokenBreakdownGroup,
    UniqueErrorEntry,
    RecentErrorEntry,
    ToolCatalogEntry,
} from './types';
import { cloneConversationData, cloneReadOnlyConversationData, cloneTokenBreakdownGroups, slimSummaryForPersistence } from './types';
import { isHashedAccountId, scrubErrorState } from '../core/v2-state-projection';
import { embeddedMatches } from '../core/native-monitor';
import {
    parseGMEntry,
    maybeEnrichCallsFromTrajectory,
    mergeGMCallEntries,
    tableLengths,
    applyTrajectoryModelHints,
    isValidCallTimestamp,
    shouldEnrichConversation,
    buildGMMatchKey,
    buildGMArchiveKey,
    deduplicateApiErrorText,
    extractCheckpointsFromTrajectorySteps,
} from './parser';
import { buildSummaryFromConversations, normalizeGMSummary, parseErrorCode, normalizeErrorMessage, MAX_RECENT_ERRORS } from './summary';
import { MIN_OUTPUT_TOKENS_FOR_SPEED, MIN_STREAM_SECONDS } from '../telemetry-metrics';
import {
    LATE_CROSS_MIDNIGHT_WINDOW_MS,
    toLocalDateKey,
    type LedgerCallEntry,
    type RecordCallStatus,
} from '../daily-ledger';

/**
 * Whether a (lower-cased) string is a raw platform model identifier rather than a display label.
 * Pool matching falls back to substring comparison for human-readable labels; raw IDs must be
 * excluded from that fallback because M-numbers are plain decimal and therefore prefix-collide
 * (m18 ⊂ m187, m29 ⊂ m298, m30 ⊂ m300). Exact-equality matching on IDs happens separately.
 */
export function isRawModelId(value: string): boolean {
    return (value || '').trim().toLowerCase().startsWith('model_');
}

function dateKeyToStartOfDayMs(dateKey: string): number {
    const parts = dateKey.split('-');
    if (parts.length !== 3) { return 0; }
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const d = parseInt(parts[2], 10);
    if (isNaN(y) || isNaN(m) || isNaN(d)) { return 0; }
    return new Date(y, m, d, 0, 0, 0, 0).getTime();
}

const ARCHIVE_CUTOFF_FUTURE_TOLERANCE_MS = 60 * 1000;

function isUsableArchiveCutoff(cutoff: string, nowMs = Date.now()): boolean {
    const cutoffMs = Date.parse(cutoff);
    return !Number.isNaN(cutoffMs)
        && cutoffMs <= nowMs + ARCHIVE_CUTOFF_FUTURE_TOLERANCE_MS;
}

/** Extract the minimum valid non-negative integer step index as a streaming-stable call anchor. */
export function extractValidStepAnchor(stepIndices: readonly number[] | undefined | null): number | null {
    if (!Array.isArray(stepIndices) || stepIndices.length === 0) { return null; }
    let anchor = Infinity;
    for (const s of stepIndices) {
        if (Number.isSafeInteger(s) && s >= 0 && s < anchor) {
            anchor = s;
        }
    }
    return Number.isFinite(anchor) ? anchor : null;
}

/**
 * Stable per-LLM-call fingerprint (`exec:<executionId>|step:<anchorStep>` for multi-step turns,
 * `exec:<executionId>|nostep|...` when `stepIndices` is empty, or `archive|...` when `executionId` is absent).
 *
 * One Antigravity turn shares a single `executionId` across sequential model -> tool -> model calls,
 * each owning strictly disjoint `stepIndices`. Qualifying by `Math.min(...validStepIndices)` prevents
 * dropping calls #2..N as false duplicates while remaining invariant as parallel tool steps append.
 */
export function computeGMCallFingerprint(call: GMCallEntry): string {
    if (call.executionId) {
        const anchorStep = extractValidStepAnchor(call.stepIndices);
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
    return [
        'archive',
        buildGMArchiveKey(call),
        `in:${call.inputTokens}`,
        `out:${call.outputTokens}`,
        `think:${call.thinkingTokens}`,
        `cache:${call.cacheReadTokens}`,
        `start:${call.startStepIndex}`,
    ].join('|');
}

function ledgerCallIdentity(call: GMCallEntry): string {
    return computeGMCallFingerprint(call);
}

/** Whether a persisted identity is a pre-v1.18.4 bare `exec:<executionId>` without step qualification. */
function isLegacyExecOnlyIdentity(identity: string): boolean {
    return Boolean(identity) && identity.startsWith('exec:') && !identity.includes('|');
}

/** Only archival and step-less fingerprints can acquire a timestamp later. */
function splitLedgerDate(identity: string): { key: string; time: number } | null {
    if (!identity.startsWith('archive|') && !(identity.startsWith('exec:') && identity.includes('|nostep|'))) {
        return null;
    }
    const start = identity.lastIndexOf('|created:');
    const end = identity.indexOf('|in:', start);
    if (start < 0 || end < 0) { return null; }
    const date = identity.slice(start + '|created:'.length, end);
    return {
        key: identity.slice(0, start) + identity.slice(end),
        time: isValidCallTimestamp(date) ? Date.parse(date) : NaN,
    };
}

/** Enriching a missing timestamp must not turn an already recorded call into a new one. */
function sameLedgerCallIdentity(previous: string, current: string): boolean {
    if (previous === current) { return true; }
    const old = splitLedgerDate(previous);
    const next = old && splitLedgerDate(current);
    return !!old && !!next && old.key === next.key
        && (Number.isNaN(old.time) || Number.isNaN(next.time) || old.time === next.time);
}

/** Per-conversation index. A missing date matches any date, but two distinct
 * known dates must remain distinct even when their other fields coincide. */
class LedgerAcknowledgements {
    private readonly exact = new Set<string>();
    private readonly times = new Map<string, number | Set<number>>();

    get empty(): boolean { return !this.exact.size && !this.times.size; }

    add(identity: string): void {
        const parts = splitLedgerDate(identity);
        if (!parts) { this.exact.add(identity); return; }
        const dates = this.times.get(parts.key);
        if (dates === undefined) { this.times.set(parts.key, parts.time); }
        else if (dates instanceof Set) { dates.add(parts.time); }
        else if (!Object.is(dates, parts.time)) { this.times.set(parts.key, new Set([dates, parts.time])); }
    }

    has(identity: string): boolean {
        const parts = splitLedgerDate(identity);
        if (!parts) { return this.exact.has(identity); }
        const dates = this.times.get(parts.key);
        if (dates === undefined) { return false; }
        if (Number.isNaN(parts.time)) { return true; }
        return dates instanceof Set
            ? dates.has(NaN) || dates.has(parts.time)
            : Number.isNaN(dates) || dates === parts.time;
    }
}

/**
 * Prefix comparison for rewind detection and single-slot legacy migration:
 * allows a pre-v1.18.4 `exec:<id>` slot to upgrade in-place to `exec:<id>|step:<s>`
 * without triggering a false branch rewind or wiping `callBaselines`.
 */
function samePrefixCallIdentity(expected: string, actual: string): boolean {
    if (sameLedgerCallIdentity(expected, actual)) { return true; }
    return isLegacyExecOnlyIdentity(expected) && actual.startsWith(`${expected}|`);
}

/** Detect an incomplete in-flight trailing call stub (all token/credit/timing counters still zero). */
function isIncompleteInFlightCallStub(call: GMCallEntry): boolean {
    return call.inputTokens === 0
        && call.outputTokens === 0
        && call.thinkingTokens === 0
        && call.cacheReadTokens === 0
        && call.cacheCreationTokens === 0
        && call.responseTokens === 0
        && call.credits === 0
        && (call.ttftSeconds || 0) <= 0
        && (call.streamingSeconds || 0) <= 0
        && !call.hasError;
}

/**
 * Detect whether the trailing call on an actively running (`CASCADE_RUN_STATUS_RUNNING`) conversation
 * is still streaming in-flight and lacks completion signals (`stopReason` / `streamingSeconds` / `hasError`),
 * preventing `nostep` fingerprint rewinds or premature partial-token snapshots (Issue #89 / #7).
 */
export function shouldDeferInFlightTrailingCall(call: GMCallEntry): boolean {
    if (isIncompleteInFlightCallStub(call)) {
        return true;
    }
    if (call.hasError) {
        return false;
    }
    const rawStop = typeof call.stopReason === 'string' ? call.stopReason.trim() : '';
    const hasFinalStopReason = Boolean(rawStop) && !/UNSPECIFIED/i.test(rawStop);
    if (hasFinalStopReason || (call.streamingSeconds || 0) > 0) {
        return false;
    }
    // Defer input-only prefill frames where output tokens have not begun streaming yet
    if (call.outputTokens <= 0 && call.thinkingTokens <= 0 && call.responseTokens <= 0) {
        return true;
    }
    // Defer missing-`executionId` (`archive|...`) and `nostep` (`exec:<id>|nostep|...`) calls while
    // RUNNING because `computeGMCallFingerprint` embeds mutable token counts and would trigger a false
    // BRANCH REWIND / duplicate row once `stepIndices` or final streaming tokens arrive (#39.3).
    // Step-qualified `exec:<id>|step:<s>` calls carry a stable identity and reconcile upward deltas via
    // `DailyLedger.reconcileRecordedCalls`.
    if (!call.executionId || extractValidStepAnchor(call.stepIndices) === null) {
        return true;
    }
    return false;
}

type DatedCall = Pick<GMCallEntry, 'createdAt'>;
const parsedTimes = new WeakMap<DatedCall, { raw: string; time: number }>();

/** Only cache the parsed instant. A poll can cross midnight or acquire
 * previously missing timestamps without replacing the whole call. */
function callTime(call: DatedCall): number {
    const raw = call.createdAt;
    if (!raw) { return NaN; }
    const cached = parsedTimes.get(call);
    if (cached?.raw === raw) { return cached.time; }
    const time = isValidCallTimestamp(raw) ? Date.parse(raw) : NaN;
    parsedTimes.set(call, { raw, time });
    return time;
}

/**
 * Compute right-to-left minimum valid `createdAt` timestamp (ms) across `calls`.
 * Undated calls (`createdAt === ''`) cannot have occurred after a later dated call in the
 * same conversation, preventing week-old undated calls from leaking into today's ledger/summary.
 */
export function computeSuffixMinValidTimestamps(calls: readonly Pick<GMCallEntry, 'createdAt'>[]): Float64Array {
    const n = calls.length;
    const suffixMin = new Float64Array(n);
    let currentMin = Infinity;
    for (let i = n - 1; i >= 0; i--) {
        const parsed = callTime(calls[i]);
        if (parsed < currentMin) { currentMin = parsed; }
        suffixMin[i] = currentMin;
    }
    return suffixMin;
}

/** Ledger cursors move forward. Only an undated call needs a bound from the
 * remaining conversation, including any deferred in-flight tail. */
function ledgerTimeLookup(calls: readonly GMCallEntry[]) {
    let suffix: Float64Array | undefined;
    let offset = 0;
    return (index: number): number => {
        const time = callTime(calls[index]);
        if (Number.isFinite(time)) { return time; }
        if (!suffix || index < offset) {
            offset = index;
            suffix = computeSuffixMinValidTimestamps(index ? calls.slice(index) : calls);
        }
        return suffix[index - offset];
    };
}

/**
 * Durable logical call ID independent of mutable array indices.
 * Scoped by `cascadeId` + stable call fingerprint (`exec:<executionId>` or `archive|...`).
 */
export function ledgerDedupKey(cascadeId: string, call: GMCallEntry): string {
    return `${cascadeId}|${encodeURIComponent(ledgerCallIdentity(call))}`;
}

function parseLedgerDedupConversation(dedupKey: string): string | null {
    if (!dedupKey) { return null; }
    const pipeIdx = dedupKey.indexOf('|');
    if (pipeIdx > 0) {
        const prefix = dedupKey.slice(0, pipeIdx);
        return prefix.replace(/:\d+$/, '') || null;
    }
    const colonIdx = dedupKey.lastIndexOf(':');
    if (colonIdx > 0) {
        return dedupKey.slice(0, colonIdx);
    }
    return null;
}

function parseLedgerDedupPosition(dedupKey: string): { conversationId: string; index: number } | null {
    const prefix = dedupKey.split('|', 1)[0];
    const splitAt = prefix.lastIndexOf(':');
    if (splitAt <= 0) { return null; }
    const indexPart = prefix.slice(splitAt + 1);
    if (!/^\d+$/.test(indexPart)) { return null; }
    const index = Number.parseInt(indexPart, 10);
    if (Number.isNaN(index)) { return null; }
    return {
        conversationId: prefix.slice(0, splitAt),
        index,
    };
}


/** Deduplicate checkpoint summaries from multiple GM calls, keyed by stepIndex */
function deduplicateCheckpoints(calls: GMCallEntry[]): GMCheckpointSummary[] {
    const byStep = new Map<number, GMCheckpointSummary>();
    const visited = new Set<GMCheckpointSummary[]>();
    for (const call of calls) {
        if (!call.checkpointSummaries.length || visited.has(call.checkpointSummaries)) { continue; }
        visited.add(call.checkpointSummaries);
        for (const cp of call.checkpointSummaries) {
            const existing = byStep.get(cp.stepIndex);
            if (!existing || cp.fullText.length > existing.fullText.length) {
                byStep.set(cp.stepIndex, cp);
            }
        }
    }
    return [...byStep.values()].sort((a, b) => a.stepIndex - b.stepIndex);
}

/** Deduplicate system context items from multiple GM calls, keyed by type+stepIndex */
function deduplicateSystemContextItems(calls: GMCallEntry[]): GMSystemContextItem[] {
    const byKey = new Map<string, GMSystemContextItem>();
    const visited = new Set<GMSystemContextItem[]>();
    for (const call of calls) {
        if (!call.systemContextItems.length || visited.has(call.systemContextItems)) { continue; }
        visited.add(call.systemContextItems);
        for (const item of call.systemContextItems) {
            const key = `${item.type}:${item.stepIndex}`;
            const existing = byKey.get(key);
            if (!existing || item.fullText.length > existing.fullText.length) {
                byKey.set(key, item);
            }
        }
    }
    return [...byKey.values()].sort((a, b) => a.stepIndex - b.stepIndex);
}

const ACTIVE_IDLE_RECHECK_MS = 60_000;
const IDLE_ERROR_BACKOFF_BASE_MS = 60 * 1000;
const IDLE_ERROR_BACKOFF_MAX_MS = 10 * 60 * 1000;
/** Bounded concurrency for GMTracker.fetchAll() per-conversation RPC fetches. */
export const GM_FETCH_CONCURRENCY = 3;

function sameStepIndices(a: number[], b: number[]): boolean {
    return a.length === b.length && a.every((v, idx) => v === b[idx]);
}

function hasConflictingExecutionId(
    a: Pick<GMCallEntry, 'executionId'>,
    b: Pick<GMCallEntry, 'executionId'>,
): boolean {
    return Boolean(a.executionId && b.executionId && a.executionId !== b.executionId);
}

// Worker GM records can omit timestamps. Read the indexed planner steps for the
// recent calls shown by the ledger, bounded independently of the worker's history.
async function dateRecentMemberCalls(
    ls: LSInfo, cascadeId: string, stepCount: number, calls: GMCallEntry[], signal?: AbortSignal,
): Promise<GMCallEntry[]> {
    const recent = calls.slice(-20).filter(call => !isValidCallTimestamp(call.createdAt));
    const indices = recent.flatMap(call => call.stepIndices).filter(idx => Number.isSafeInteger(idx) && idx >= 0 && idx < stepCount);
    if (!indices.length) { return calls; }
    const last = indices.reduce((max, idx) => Math.max(max, idx), -1);
    const first = Math.max(last - 39, indices.reduce((min, idx) => Math.min(min, idx), last));
    const read = async (start: number) => {
        const response = await rpcCall(ls, 'GetCascadeTrajectorySteps', {
            cascadeId, stepOffset: start, startIndex: start, endIndex: last + 1,
        }, 4_000, signal, { maxResponseBytes: 2 * 1024 * 1024 });
        const page = validateStepsPageResponse(response, start);
        if (!page.ok || page.steps.length < last - start + 1 || page.steps.length > stepCount - start) {
            throw new Error('Incomplete member planner step range');
        }
        const steps = page.steps.slice(0, last - start + 1).map((step, i) => ({ ...step, stepIndex: start + i }));
        const covered = recent.filter(call => call.stepIndices.length && call.stepIndices.every(idx => idx >= start && idx <= last));
        const enriched = applyTrajectoryModelHints(covered, steps);
        const byCall = new Map(covered.map((call, i) => [call, enriched[i]]));
        return calls.map(call => byCall.get(call) ?? call);
    };
    try {
        return await read(first);
    } catch (err) {
        if (signal?.aborted || first === last || !/response (?:exceeded|too large)|Incomplete member planner step range/i.test(String(err))) { throw err; }
        // A large tool result or short page may obscure only the earlier calls.
        const mostRecent = [...recent].reverse().find(call => call.stepIndices.includes(last));
        const retryFrom = mostRecent?.stepIndices.reduce((min, idx) => Math.min(min, idx), last);
        if (retryFrom === undefined || retryFrom <= first) { throw err; }
        return read(retryFrom);
    }
}

/** Reference path for small batches, oversized frames and hosts without Wasm. */
function cachedCallLookup(calls: GMCallEntry[], cachedCalls: GMCallEntry[]) {
    const cachedByMatchKey = new Map<string, GMCallEntry[]>();
    const cachedByExecId = new Map<string, GMCallEntry[]>();
    for (const prev of cachedCalls) {
        const matchKey = buildGMMatchKey(prev);
        const byKey = cachedByMatchKey.get(matchKey);
        if (byKey) { byKey.push(prev); } else { cachedByMatchKey.set(matchKey, [prev]); }
        if (prev.executionId) {
            const byExec = cachedByExecId.get(prev.executionId);
            if (byExec) { byExec.push(prev); } else { cachedByExecId.set(prev.executionId, [prev]); }
        }
    }

    const callsExecIdCount = new Map<string, number>();
    for (const call of calls) {
        if (call.executionId) {
            callsExecIdCount.set(call.executionId, (callsExecIdCount.get(call.executionId) ?? 0) + 1);
        }
    }

    return (call: GMCallEntry): GMCallEntry | undefined => {
        const exactMatches = cachedByMatchKey.get(buildGMMatchKey(call));
        if (exactMatches && exactMatches.length === 1 && !hasConflictingExecutionId(call, exactMatches[0])) {
            return exactMatches[0];
        }

        if (call.executionId) {
            const execCandidates = cachedByExecId.get(call.executionId) || [];
            if (execCandidates.length === 1 && callsExecIdCount.get(call.executionId) === 1) {
                return execCandidates[0];
            } else if (execCandidates.length > 0 && call.stepIndices.length > 0) {
                const overlapping = execCandidates.filter(c =>
                    c.stepIndices.some(idx => call.stepIndices.includes(idx)),
                );
                if (overlapping.length === 1) {
                    return overlapping[0];
                }
            }
        }
        return undefined;
    };
}

function inheritEnrichedCallFields(calls: GMCallEntry[], cachedCalls: GMCallEntry[] | undefined): GMCallEntry[] {
    if (!cachedCalls || cachedCalls.length === 0 || calls.length === 0) { return calls; }
    const matches = embeddedMatches(calls, cachedCalls, buildGMMatchKey, 'inherit');
    const size = tableLengths();
    let fallback: ReturnType<typeof cachedCallLookup> | undefined;
    return calls.map((call, i) => {
        let prev = matches?.[i] ? cachedCalls[matches[i] - 1] : undefined;
        if (!matches || (prev && hasConflictingExecutionId(call, prev))) {
            fallback ??= cachedCallLookup(calls, cachedCalls);
            prev = fallback(call);
        }

        if (!prev && i < cachedCalls.length) {
            const candidate = cachedCalls[i];
            if (!hasConflictingExecutionId(call, candidate)) {
                const stepsMatch = call.stepIndices.length > 0 && candidate.stepIndices.length > 0
                    && sameStepIndices(call.stepIndices, candidate.stepIndices);
                const fallbackMatch = candidate.startStepIndex === call.startStepIndex
                    && candidate.inputTokens === call.inputTokens
                    && candidate.outputTokens === call.outputTokens;
                if (stepsMatch || fallbackMatch) {
                    prev = candidate;
                }
            }
        }

        if (!prev) { return call; }
        const merged = mergeGMCallEntries(call, prev, size);
        if (merged.modelAccuracy !== 'exact' && prev.modelAccuracy === 'exact') {
            return { ...merged, modelAccuracy: 'exact' };
        }
        return merged;
    });
}

/** Compare JSON-shaped telemetry in its original field order. Enriched calls
 * can share entire step tables. Re-encoding those tables for every call can
 * exceed the JS string size limit even for a small RPC response. */
function sameSummary(previous: GMSummary, current: GMSummary): boolean {
    if (previous.totalCalls !== current.totalCalls || previous.conversations.length !== current.conversations.length) {
        return false;
    }
    const seen = new Map<object, object>();
    const equal = (a: unknown, b: unknown): boolean => {
        if (a === b) { return true; }
        if (typeof a === 'number' && !Number.isFinite(a)) { a = null; }
        if (typeof b === 'number' && !Number.isFinite(b)) { b = null; }
        if (!a || !b || typeof a !== 'object' || typeof b !== 'object') { return a === b; }
        if (seen.get(a) === b) { return true; }
        seen.set(a, b);
        if (Array.isArray(a)) {
            if (!Array.isArray(b) || a.length !== b.length) { return false; }
            for (let i = 0; i < a.length; i++) {
                if (!equal(a[i] ?? null, b[i] ?? null)) { return false; }
            }
            return true;
        }
        if (Array.isArray(b)) { return false; }
        const left = a as Record<string, unknown>;
        const right = b as Record<string, unknown>;
        const keys = Object.keys(right);
        let i = 0;
        for (const key of Object.keys(left)) {
            if (left[key] === undefined) { continue; }
            while (i < keys.length && right[keys[i]] === undefined) { i++; }
            if (keys[i++] !== key || !equal(left[key], right[key])) { return false; }
        }
        while (i < keys.length && right[keys[i]] === undefined) { i++; }
        return i === keys.length;
    };
    const content = (summary: GMSummary) => ({ ...summary, fetchedAt: '' });
    if (equal(content(previous), content(current))) { return true; }
    // The same model can be represented by different aliases before display normalization.
    seen.clear();
    return equal(content(normalizeGMSummary(previous)), content(normalizeGMSummary(current)));
}

function cloneSummary(summary: GMSummary, mode?: 'readonly'): GMSummary {
    const detached: GMSummary = {
        ...summary,
        conversations: summary.conversations.map(mode === 'readonly' ? cloneReadOnlyConversationData : cloneConversationData),
        contextGrowth: summary.contextGrowth.map(point => ({ ...point })),
        latestTokenBreakdown: cloneTokenBreakdownGroups(summary.latestTokenBreakdown),
        modelBreakdown: Object.fromEntries(Object.entries(summary.modelBreakdown).map(([name, stats]) => [name, {
            ...stats,
            promptSectionTitles: [...stats.promptSectionTitles],
            completionConfig: stats.completionConfig ? { ...stats.completionConfig } : null,
        }])),
        stopReasonCounts: { ...summary.stopReasonCounts },
        retryErrorCodes: { ...summary.retryErrorCodes },
        toolCallCounts: { ...summary.toolCallCounts },
        recentErrors: [...summary.recentErrors],
    };
    for (const key of ['toolCallCountsByConv', 'retryErrorCodesByConv'] as const) {
        const counts = summary[key];
        if (counts) { detached[key] = Object.fromEntries(Object.entries(counts).map(([id, row]) => [id, { ...row }])); }
    }
    if (summary.recentErrorEntries) { detached.recentErrorEntries = summary.recentErrorEntries.map(row => ({ ...row })); }
    if (summary.uniqueErrors) { detached.uniqueErrors = summary.uniqueErrors.map(row => ({ ...row })); }
    if (summary.toolCatalog) { detached.toolCatalog = summary.toolCatalog.map(row => ({ ...row })); }
    return detached;
}

export class GMTracker {
    private _cache = new Map<string, GMConversationData>();
    #lastFetchedAt = '';
    /** Cached summary for instant access after restore */
    private _lastSummary: GMSummary | null = null;
    /** Per-conversation baseline call counts — calls[0..baseline-1] are from prior cycles */
    private _callBaselines = new Map<string, number>();
    /** When true, first fetchAll() baselines all existing API data before counting new calls. */
    #needsBaselineInit = true;
    #pendingStartupBaselines = new Set<string>();
    /** executionIds of calls already archived by per-pool resets — excluded from _buildSummary() */
    #archivedCallIds = new Set<string>();
    /** Model ID → ISO cutoff: calls with createdAt ≤ cutoff are excluded — survives empty _cache.calls */
    #archivedModelCutoffs = new Map<string, string>();
    /** Current active account email — stamped onto newly fetched GM calls */
    #currentAccountEmail = '';
    /** Persistent map: executionId -> accountEmail. Survives cache overwrites from re-fetches. */
    #callAccountMap = new Map<string, string>();
    /** Multi-account provenance tracking so post-switch historical hydrations are flagged `accountInferred` (#39.8 / #R3.6c). */
    #hasSwitchedAccount = false;
    #accountSwitchedAtMs = 0;
    #preSwitchStepCounts = new Map<string, number>();
    #runningUnderCurrentAccount = new Set<string>();
    #postStartupPendingMembers = new Set<string>();
    #postReloadDiscoveredMembers = new Set<string>();
    #wasRestored = false;
    #now: () => number;
    #trackerStartedAtMs: number;
    /** Per-account+model ISO cutoffs: key="email|normalizedModel" — calls before cutoff are excluded */
    private _archivedAccountModelCutoffs = new Map<string, string>();
    /** Per-account+model exact archival coverage: when present, prefer archivedCallIds
     *  over cutoff-time filtering so later same-model calls are not hidden by stale timestamps. */
    #exactArchivedAccountModels = new Set<string>();
    /** Persisted tool call counts — survives restarts via serialize/restore.
     *  Merged with freshly computed counts (max-wins) since API re-fetch
     *  may not return messagePrompts for all conversations. */
    #persistedToolCounts: Record<string, number> = {};
    /** Persisted per-conversation tool call counts — same semantics. */
    #persistedToolCountsByConv: Record<string, Record<string, number>> = {};
    /** Persisted recent error messages — survives restarts and reinstalls. */
    #persistedRecentErrors: string[] = [];
    /** Persisted error code frequency — survives restarts and reinstalls. */
    #persistedRetryErrorCodes: Record<string, number> = {};
    /** Per-account persisted error code counts: email → { code → count }.
     *  Survives account switches — each account retains its own error history. */
    #persistedRetryErrorCodesByAccount: Record<string, Record<string, number>> = {};
    /** Per-account persisted recent error messages: email → string[]. */
    #persistedRecentErrorsByAccount: Record<string, string[]> = {};
    /** Per-account deduplicated unique errors: email → { errorCode → { message, firstSeen } }.
     *  Only the first occurrence of each error code is kept. */
    #persistedUniqueErrorsByAccount: Record<string, Record<string, { message: string; firstSeen: string }>> = {};
    /** Per-account tool catalog: email → { toolName → { firstSeen, description? } }.
     *  Tracks the first usage of each tool for building a persistent inventory. */
    #persistedToolCatalogByAccount: Record<string, Record<string, { firstSeen: string; description?: string }>> = {};
    /** Tracks per-conversation RUNNING status to detect RUNNING→IDLE transition. */
    private _lastRunningStatus = new Map<string, boolean>();
    /** In-memory only: non-running conversations settled at stepCount (not serialized). */
    #settledIdle = new Map<string, { stepCount: number; revision: string; fetchedAt: number }>();
    /** In-memory only: latest stepCount:callCount snapshot already enriched via GetCascadeTrajectory. */
    #enrichedSnapshots = new Map<string, string>();
    /** In-memory only: bounded exponential backoff for idle RPC failures. */
    #errorBackoffByCascade = new Map<string, { stepCount: number; revision: string; attempts: number; nextRetryAt: number }>();
    /** Per-conversation call position already submitted to DailyLedger.
     *  Key = cascadeId, Value = number of calls already recorded.
     *  Used by getNewCallsSinceLastRecord() to extract incremental diff. */
    private _ledgerPositions = new Map<string, number>();
    /** Per-conversation submitted call identities by calls[] index.
     *  Lets reverted conversations skip unchanged calls that later return
     *  and detects equal-length or longer branch rewinds via prefix comparison. */
    #ledgerCallIdentities = new Map<string, string[]>();
    /** Per-conversation set of durably acknowledged logical call identities (handles out-of-order persistence without cursor skipping). */
    #ledgerAcknowledgedIds = new Map<string, LedgerAcknowledgements>();
    /** Conversations reverted all the way to stepCount === 0 since the last getNewCallsSinceLastRecord() call. */
    #pendingRevertedCascadeIds = new Set<string>();
    /** Whether fetchAll() has successfully repopulated calls[] since restore.
     *  When false, _cache.calls is empty (stripped during serialize) and
     *  _buildSummary() would return totalCalls=0. In that state, getters
     *  should use _lastSummary (persisted snapshot) instead of rebuilding. */
    private _hasFetchedCalls = true;

    constructor(options?: { now?: () => number }) {
        this.#now = options?.now ?? (() => Date.now());
        this.#trackerStartedAtMs = this.#now();
    }

    #purgeUnusableArchiveCutoffs(nowMs = this.#now()): void {
        for (const [key, cutoff] of this._archivedAccountModelCutoffs) {
            if (isUsableArchiveCutoff(cutoff, nowMs)) { continue; }
            this._archivedAccountModelCutoffs.delete(key);
            this.#exactArchivedAccountModels.delete(key);
        }
    }

    #recordIdleErrorBackoff(cascadeId: string, stepCount: number, revision: string, nowMs: number): void {
        const prev = this.#errorBackoffByCascade.get(cascadeId);
        const attempts = prev && prev.stepCount === stepCount && prev.revision === revision ? prev.attempts + 1 : 1;
        const delayMs = Math.min(
            IDLE_ERROR_BACKOFF_MAX_MS,
            IDLE_ERROR_BACKOFF_BASE_MS * Math.pow(2, attempts - 1),
        );
        this.#errorBackoffByCascade.set(cascadeId, {
            stepCount,
            revision,
            attempts,
            nextRetryAt: nowMs + delayMs,
        });
    }

    /**
     * Reset idle RPC/enrichment error backoff timers (e.g. on manual refresh)
     * so previously failed conversations retry immediately on the next fetchAll().
     */
    clearErrorBackoff(activeCascadeId?: string): void {
        if (activeCascadeId) {
            this.#settledIdle.delete(activeCascadeId);
            this.#enrichedSnapshots.delete(activeCascadeId);
        }
        for (const [cascadeId, entry] of this.#errorBackoffByCascade.entries()) {
            this.#errorBackoffByCascade.set(cascadeId, {
                ...entry,
                attempts: 0,
                nextRetryAt: 0,
            });
        }
    }

    /** Clear cached GM state for a conversation that was reset/rewound to 0 steps. */
    #clearConversationForZeroSteps(cascadeId: string): void {
        const hadCached = this._cache.delete(cascadeId);
        this.#settledIdle.delete(cascadeId);
        this.#enrichedSnapshots.delete(cascadeId);
        this.#errorBackoffByCascade.delete(cascadeId);
        this._lastRunningStatus.delete(cascadeId);
        this._callBaselines.delete(cascadeId);
        this.#pendingStartupBaselines.delete(cascadeId);
        const prevPos = this._ledgerPositions.get(cascadeId) || 0;
        if (prevPos > 0) {
            this._ledgerPositions.set(cascadeId, 0);
            this.#pendingRevertedCascadeIds.add(cascadeId);
        } else if (hadCached) {
            this._ledgerPositions.delete(cascadeId);
        }
    }

    /**
     * Fetch GM data for the given trajectories using a bounded concurrency pool (concurrency = 3).
     * Only re-fetches RUNNING conversations; IDLE ones use cache.
     * Immediately aborts and rethrows when `signal` is aborted without recording backoff errors.
     */
    async fetchAll(
        ls: LSInfo,
        trajectories: { cascadeId: string; title: string; stepCount: number; status: string; manifestMember?: boolean; lastModifiedTime?: string; trajectoryId?: string; killed?: boolean }[],
        activeCascadeId?: string,
        signal?: AbortSignal,
        fetchManifestMetadata?: (cascadeId: string) => Promise<RawGeneratorMetadataEntry[]>,
    ): Promise<GMSummary> {
        if (signal?.aborted) {
            throw new Error('RPC aborted');
        }

        const meta = { metadata: { ideName: 'antigravity', extensionName: 'antigravity' } };
        const nowMs = this.#now();

        // Deduplicate by cascadeId preserving input order, and clear cached state for stepCount === 0.
        const seenIds = new Set<string>();
        const toProcess: typeof trajectories = [];
        for (const t of trajectories) {
            if (!t.cascadeId || seenIds.has(t.cascadeId)) { continue; }
            seenIds.add(t.cascadeId);
            if (t.stepCount === 0) {
                this.#clearConversationForZeroSteps(t.cascadeId);
                if (t.manifestMember) {
                    this.#pendingStartupBaselines.delete(t.cascadeId);
                    this.#postStartupPendingMembers.delete(t.cascadeId);
                    if (!this.#needsBaselineInit && this.#wasRestored) {
                        this.#postReloadDiscoveredMembers.add(t.cascadeId);
                    }
                    this._callBaselines.set(t.cascadeId, 0);
                }
                continue;
            }
            // A historical worker can be discovered after the initial inventory. Keep
            // its full call history for inspection, and start recording deltas only
            // after a successful read. Preserve existing member cursors on restore.
            if (t.manifestMember && !this._callBaselines.has(t.cascadeId)
                && !this._ledgerPositions.has(t.cascadeId) && !this.#ledgerCallIdentities.has(t.cascadeId)) {
                this.#pendingStartupBaselines.add(t.cascadeId);
                if (!this.#needsBaselineInit) {
                    this.#postStartupPendingMembers.add(t.cascadeId);
                    if (this.#wasRestored) {
                        this.#postReloadDiscoveredMembers.add(t.cascadeId);
                    }
                }
            }
            toProcess.push(t);
        }

        if (this.#needsBaselineInit) {
            for (const t of toProcess) {
                if (!this._callBaselines.has(t.cascadeId)) {
                    this.#pendingStartupBaselines.add(t.cascadeId);
                    this.#postStartupPendingMembers.delete(t.cascadeId);
                    this.#postReloadDiscoveredMembers.delete(t.cascadeId);
                }
            }
            this.#needsBaselineInit = false;
        }
        const baselineIfPending = (id: string, calls: GMCallEntry[]) => {
            if (this.#pendingStartupBaselines.delete(id)) {
                const wasPostStartupMember = this.#postStartupPendingMembers.delete(id);
                let baselineLen = calls.length;
                // Do NOT startup-baseline post-switch live worker calls (#R3.6c / #53.3)
                if (wasPostStartupMember && this.#hasSwitchedAccount) {
                    const liveFloorMs = this.#accountSwitchedAtMs > 0
                        ? this.#accountSwitchedAtMs
                        : (this.#wasRestored ? this.#trackerStartedAtMs : 0);
                    if (liveFloorMs > 0) {
                        for (let idx = 0; idx < calls.length; idx++) {
                            const rawTs = calls[idx].createdAt;
                            const ms = rawTs && isValidCallTimestamp(rawTs) ? Date.parse(rawTs) : NaN;
                            if (Number.isFinite(ms) && ms >= liveFloorMs) {
                                baselineLen = idx;
                                break;
                            }
                        }
                    }
                }
                this._callBaselines.set(id, baselineLen);
                if (baselineLen > 0) {
                    this.#rememberLedgerCallIdentities(id, calls, baselineLen);
                }
            }
        };

        const processOne = async (
            t: (typeof trajectories)[number],
        ): Promise<void> => {
            if (signal?.aborted) {
                throw new Error('RPC aborted');
            }

            const cached = this._cache.get(t.cascadeId);
            const trajectoryReplaced = !!t.trajectoryId && !!cached?.trajectoryId && cached.trajectoryId !== t.trajectoryId;
            // Titles come from the trajectory list. A rename need not advance the
            // step count or revision and must survive the idle/backoff fast paths.
            // Retire only the stale observation. Keep ledger cursors for prefix
            // reconciliation once the replacement successfully hydrates.
            if (trajectoryReplaced) { this._cache.delete(t.cascadeId); }
            else if (cached) { cached.title = t.title; }
            // Skip IDLE conversations that haven't changed AND already have calls data
            // (or settled at this stepCount after a real fetch during this process lifetime).
            // After restore (calls stripped for storage), cached.calls is empty and
            // _settledIdle is empty — must re-fetch once to hydrate.
            // EXCEPTION: force one re-fetch when a conversation JUST transitioned from
            // RUNNING → IDLE, because the last GM call may not have been captured
            // during the final RUNNING poll (GM API lags behind Steps API).
            const wasRunning = this._lastRunningStatus.get(t.cascadeId) === true;
            const isRunning = t.status === 'CASCADE_RUN_STATUS_RUNNING';
            this._lastRunningStatus.set(t.cascadeId, isRunning);
            if (isRunning && this.#currentAccountEmail) {
                this.#runningUnderCurrentAccount.add(t.cascadeId);
            }
            const justBecameIdle = wasRunning && !isRunning;

            const revision = `${t.trajectoryId || ''}|${t.lastModifiedTime || ''}`;
            const settled = this.#settledIdle.get(t.cascadeId);
            const revisionChanged = !!settled && settled.revision !== revision;
            if (justBecameIdle || revisionChanged || trajectoryReplaced || (cached && t.stepCount < cached.totalSteps)) {
                this.#enrichedSnapshots.delete(t.cascadeId);
                this.#settledIdle.delete(t.cascadeId);
            }

            let retryingAfterBackoff = false;
            const existingBackoff = this.#errorBackoffByCascade.get(t.cascadeId);
            if (existingBackoff) {
                if (isRunning || justBecameIdle || existingBackoff.stepCount !== t.stepCount || existingBackoff.revision !== revision) {
                    this.#errorBackoffByCascade.delete(t.cascadeId);
                } else if (nowMs < existingBackoff.nextRetryAt) {
                    return;
                } else {
                    retryingAfterBackoff = true;
                }
            }

            // A selected, idle conversation can receive delayed GM records even when the
            // summary revision stays unchanged. Bound that probe to one per minute.
            const watchForLateCalls = t.cascadeId === activeCascadeId || (t.manifestMember === true && !t.killed);
            const alreadySettledAtSteps = !!settled && settled.stepCount === t.stepCount && !revisionChanged;
            const needsActiveProbe = watchForLateCalls && (!settled || nowMs - settled.fetchedAt >= ACTIVE_IDLE_RECHECK_MS);
            const canSkipIdle = !!cached
                && !isRunning
                && !justBecameIdle
                && !revisionChanged
                && !trajectoryReplaced
                && !needsActiveProbe
                && !retryingAfterBackoff
                && cached.totalSteps === t.stepCount
                && (alreadySettledAtSteps || (!t.trajectoryId && !t.lastModifiedTime
                    && cached.calls.length > 0 && cached.calls.every(call => Number.isFinite(callTime(call)))));

            if (canSkipIdle) {
                cached.isRunning = isRunning;
                cached.deferTrailingInFlight = isRunning || (Boolean(t.manifestMember) && !t.killed && t.status === 'unknown');
                baselineIfPending(t.cascadeId, cached.calls);
                return;
            }

            try {
                let rawGM: RawGeneratorMetadataEntry[];
                if (t.manifestMember && fetchManifestMetadata) {
                    rawGM = await fetchManifestMetadata(t.cascadeId);
                } else {
                    rawGM = requireGeneratorMetadata(await fetchTrajectoryGeneratorMetadataResult(ls, t.cascadeId, signal, 30_000));
                }

                const previous = trajectoryReplaced ? undefined : cached;
                let calls = inheritEnrichedCallFields(rawGM.map(parseGMEntry), previous?.calls);
                const recentWorkerCalls = t.manifestMember ? calls.slice(-20) : [];
                const enrichKey = [t.stepCount, calls.length, recentWorkerCalls.filter(c => isValidCallTimestamp(c.createdAt)).length,
                    recentWorkerCalls.length ? buildGMMatchKey(recentWorkerCalls[recentWorkerCalls.length - 1]) : ''].join(':');
                const skipCachedEnrichment = !isRunning
                    && !justBecameIdle
                    && this.#enrichedSnapshots.get(t.cascadeId) === enrichKey;
                let trajectorySteps: any[] = [];
                let enrichmentFailed = false;
                if (t.manifestMember && !skipCachedEnrichment && recentWorkerCalls.some(c => !isValidCallTimestamp(c.createdAt))) {
                    try {
                        calls = await dateRecentMemberCalls(ls, t.cascadeId, t.stepCount, calls, signal);
                        if (!isRunning) { this.#enrichedSnapshots.set(t.cascadeId, enrichKey); }
                    } catch (err) {
                        if (signal?.aborted) { throw err; }
                        enrichmentFailed = true;
                    }
                }
                if (!t.manifestMember && !skipCachedEnrichment && shouldEnrichConversation(t.stepCount, calls)) {
                    try {
                        const fullResp = await rpcCall(ls, 'GetCascadeTrajectory',
                            { cascadeId: t.cascadeId, ...meta }, 60000, signal) as Record<string, unknown>;
                        const trajectory = (fullResp.trajectory || {}) as Record<string, unknown>;
                        if (Array.isArray(trajectory.steps)) {
                            trajectorySteps = trajectory.steps;
                        }
                        const embeddedRawGM = (trajectory.generatorMetadata || []) as Record<string, unknown>[];
                        if (embeddedRawGM.length > 0) {
                            calls = maybeEnrichCallsFromTrajectory(
                                calls,
                                embeddedRawGM.map(parseGMEntry),
                            );
                        }
                        calls = applyTrajectoryModelHints(calls, trajectorySteps);
                        if (!isRunning) {
                            this.#enrichedSnapshots.set(t.cascadeId, enrichKey);
                        }
                    } catch (enrichErr) {
                        if (signal?.aborted) {
                            throw enrichErr;
                        }
                        enrichmentFailed = true;
                        // Enrichment is best-effort only; keep lightweight GM payload.
                    }
                }

                // Restore/tag accountEmail using persistent call-key map.
                // The map survives cache overwrites — each call's account is
                // recorded once and never overwritten on subsequent re-fetches.
                // Key = executionId (unique per call). Falls back to
                // cascadeId:stepIndices for calls without executionId.
                // v1.17.6: changed from cascadeId:arrayIndex to identity-based keys
                // to prevent stale account tags after extension restart when the
                // API returns the same calls at different array positions.
                const willBeStartupBaselined = this.#pendingStartupBaselines.has(t.cascadeId);
                for (let i = 0; i < calls.length; i++) {
                    const c = calls[i];
                    const key = c.executionId
                        ? computeGMCallFingerprint(c)
                        : `${t.cascadeId}:${c.stepIndices.join(',')}:${c.model}`;
                    const legacyExecKey = c.executionId ? `exec:${c.executionId}` : '';
                    // Also check legacy exec-only and index-based keys for migration
                    const legacyKey = `${t.cascadeId}:${i}`;
                    const known = this.#callAccountMap.get(key)
                        || (legacyExecKey ? this.#callAccountMap.get(legacyExecKey) : undefined)
                        || this.#callAccountMap.get(legacyKey);
                    if (known) {
                        // Already tracked — restore original account
                        c.accountEmail = known;
                        c.accountInferred = false;
                        // Migrate legacy key to new step-qualified key
                        if (!this.#callAccountMap.has(key)) {
                            this.#callAccountMap.set(key, known);
                        }
                    } else if (this.#currentAccountEmail) {
                        // Tag with current active account, flagging post-switch historical hydrations (#39.8 / #R3.6c)
                        const callMs = c.createdAt && isValidCallTimestamp(c.createdAt)
                            ? Date.parse(c.createdAt)
                            : NaN;
                        const preSwitchSteps = this.#preSwitchStepCounts.get(t.cascadeId);
                        const livePostStartupFloorMs = this.#accountSwitchedAtMs > 0
                            ? this.#accountSwitchedAtMs
                            : (this.#wasRestored && (this.#postStartupPendingMembers.has(t.cascadeId) || this.#postReloadDiscoveredMembers.has(t.cascadeId))
                                ? this.#trackerStartedAtMs
                                : 0);
                        const isPostSwitchLiveCall = livePostStartupFloorMs > 0
                            && Number.isFinite(callMs)
                            && callMs >= livePostStartupFloorMs;
                        const inferredPostSwitch = this.#hasSwitchedAccount && (
                            !Number.isFinite(callMs)
                            || (willBeStartupBaselined && !isPostSwitchLiveCall)
                            || (preSwitchSteps !== undefined && t.stepCount <= preSwitchSteps)
                            || (this.#accountSwitchedAtMs > 0 && callMs < this.#accountSwitchedAtMs)
                            || (this.#accountSwitchedAtMs === 0 && !isPostSwitchLiveCall && !isRunning && !justBecameIdle && !this.#runningUnderCurrentAccount.has(t.cascadeId))
                        );
                        c.accountEmail = this.#currentAccountEmail;
                        c.accountInferred = inferredPostSwitch;
                        if (!inferredPostSwitch) {
                            this.#callAccountMap.set(key, this.#currentAccountEmail);
                        }
                    }
                }

                let coveredSteps = 0;
                for (const c of calls) { coveredSteps += c.stepIndices.length; }

                const trajCheckpoints = extractCheckpointsFromTrajectorySteps(trajectorySteps);

                const finalCPs = deduplicateCheckpoints(calls);
                const existingCPNums = new Set(finalCPs.map(c => c.checkpointNumber));
                for (const tcp of trajCheckpoints) {
                    if (!existingCPNums.has(tcp.checkpointNumber)) {
                        existingCPNums.add(tcp.checkpointNumber);
                        finalCPs.push(tcp);
                    }
                }
                if (trajectorySteps.length === 0 && previous && previous.totalSteps <= t.stepCount) {
                    for (const prevCp of previous.checkpointSummaries || []) {
                        if (!existingCPNums.has(prevCp.checkpointNumber)) {
                            existingCPNums.add(prevCp.checkpointNumber);
                            finalCPs.push(prevCp);
                        }
                    }
                }
                finalCPs.sort((a, b) => a.checkpointNumber - b.checkpointNumber);

                const finalContextItems = deduplicateSystemContextItems(calls);
                const existingCPStepsInContext = new Set(finalContextItems.filter(i => i.type === 'checkpoint').map(i => i.stepIndex));
                for (const tcp of trajCheckpoints) {
                    if (!existingCPStepsInContext.has(tcp.stepIndex)) {
                        existingCPStepsInContext.add(tcp.stepIndex);
                        finalContextItems.push({
                            type: 'checkpoint',
                            stepIndex: tcp.stepIndex,
                            tokens: tcp.tokens,
                            label: `Checkpoint ${tcp.checkpointNumber}`,
                            fullText: tcp.fullText,
                            checkpointNumber: tcp.checkpointNumber
                        });
                    }
                }
                if (trajectorySteps.length === 0 && previous && previous.totalSteps <= t.stepCount) {
                    const existingCtxKeys = new Set(finalContextItems.map(i => `${i.type}:${i.stepIndex}`));
                    for (const prevItem of previous.systemContextItems || []) {
                        const itemKey = `${prevItem.type}:${prevItem.stepIndex}`;
                        if (!existingCtxKeys.has(itemKey)) {
                            existingCtxKeys.add(itemKey);
                            finalContextItems.push(prevItem);
                        }
                    }
                }
                finalContextItems.sort((a, b) => a.stepIndex - b.stepIndex);

                const deferTrailingInFlight = isRunning || (Boolean(t.manifestMember) && !t.killed && t.status === 'unknown');
                this._cache.set(t.cascadeId, {
                    cascadeId: t.cascadeId,
                    title: t.title,
                    trajectoryId: t.trajectoryId || previous?.trajectoryId,
                    totalSteps: t.stepCount,
                    calls,
                    lifetimeCalls: calls.length,
                    hydrated: true,
                    isRunning,
                    deferTrailingInFlight,
                    coveredSteps,
                    coverageRate: t.stepCount > 0 ? coveredSteps / t.stepCount : 0,
                    checkpointSummaries: finalCPs,
                    systemContextItems: finalContextItems,
                });
                baselineIfPending(t.cascadeId, calls);
                if (enrichmentFailed && !isRunning) {
                    this.#settledIdle.delete(t.cascadeId);
                    this.#recordIdleErrorBackoff(t.cascadeId, t.stepCount, revision, nowMs);
                } else {
                    this.#errorBackoffByCascade.delete(t.cascadeId);
                    if (!isRunning) {
                        this.#settledIdle.set(t.cascadeId, { stepCount: t.stepCount, revision, fetchedAt: nowMs });
                    } else {
                        this.#settledIdle.delete(t.cascadeId);
                    }
                }
            } catch (err) {
                if (signal?.aborted) {
                    throw err;
                }
                // An exhausted local scheduling allowance is not an idle backend error.
                // Leave deferred members eligible for the next fair polling round.
                if (t.manifestMember && /Trajectory poll (?:byte )?budget exhausted/i.test(String(err))) { return; }
                if (!isRunning) {
                    this.#recordIdleErrorBackoff(t.cascadeId, t.stepCount, revision, nowMs);
                }
                // A replacement that failed to load is not a zero-call rewind.
                if (!cached || trajectoryReplaced) {
                    this._cache.set(t.cascadeId, {
                        cascadeId: t.cascadeId,
                        trajectoryId: t.trajectoryId,
                        title: t.title,
                        totalSteps: t.stepCount,
                        calls: [],
                        lifetimeCalls: 0,
                        hydrated: false,
                        coveredSteps: 0,
                        coverageRate: 0,
                        checkpointSummaries: [],
                        systemContextItems: [],
                    });
                }
            }
        };

        // Bounded concurrency pool (concurrency = 3)
        let cursor = 0;
        let abortError: unknown = null;
        const workerCount = Math.min(GM_FETCH_CONCURRENCY, toProcess.length);
        const workers: Promise<void>[] = [];
        for (let w = 0; w < workerCount; w++) {
            workers.push((async () => {
                while (cursor < toProcess.length && !abortError && !signal?.aborted) {
                    const item = toProcess[cursor++];
                    try {
                        await processOne(item);
                    } catch (err) {
                        if (!abortError) {
                            abortError = err;
                        }
                        break;
                    }
                }
            })());
        }
        await Promise.allSettled(workers);

        if (abortError) {
            throw abortError;
        }
        if (signal?.aborted) {
            throw new Error('RPC aborted');
        }

        const prevFetchedAt = this.#lastFetchedAt;
        const prevSummary = this._lastSummary;
        const candidateFull = this._buildSummary(true, true);
        const same = !!prevSummary && sameSummary(prevSummary, candidateFull);
        if (!prevFetchedAt || !same) {
            this.#lastFetchedAt = new Date(this.#now()).toISOString();
            candidateFull.fetchedAt = this.#lastFetchedAt;
        }

        this._hasFetchedCalls = true;
        // _lastSummary stores the FULL cross-account summary so that
        // serialize() → restore() → getArchivalSummary() can fall back to
        // the complete picture even after calls[] are stripped.
        this._lastSummary = candidateFull;
        // Return account-filtered view for the UI.
        return this._buildSummary();
    }

    /** @internal Quota needs the exact UI rows, including other-account and
     * previous-day evidence. Keep the summary's tool and error bookkeeping,
     * but leave model normalization to the observer and avoid a second copy.
     * The observer must not mutate, publish or retain these borrowed calls. */
    getQuotaConversations(): (Pick<GMSummary, 'conversations'> & { normalizeQuotaModels: true }) | null {
        if (!this._hasFetchedCalls) { return null; }
        return { conversations: this._buildSummary().conversations, normalizeQuotaModels: true };
    }

    /** Build aggregated summary from cached data */
    private _buildSummary(skipAccountFilter = false, skipArchivalFilter = false): GMSummary {
        if (!skipArchivalFilter) {
            this.#purgeUnusableArchiveCutoffs();
        }

        const conversations: GMConversationData[] = [];
        const modelAgg = new Map<string, {
            callCount: number; stepsCovered: number;
            totalInput: number; totalOutput: number; totalThinking: number;
            totalCache: number; totalCacheCreation: number; totalCredits: number;
            ttftCount: number; ttftTotal: number; ttftMin: number; ttftMax: number;
            streamCount: number; streamTotal: number;
            timedOutputTokens: number; timedStreamingSeconds: number;
            cacheHits: number;
            responseModel: string; apiProvider: string;
            completionConfig: GMCompletionConfig | null;
            hasSystemPrompt: boolean;
            toolCount: number;
            promptSectionTitles: string[];
            totalRetries: number;
            errorCount: number;
            /** Number of calls that consumed credits (credits > 0) */
            creditCallCount: number;
            exactCallCount: number;
            placeholderOnlyCalls: number;
            contextWindowCapacity: number;
        }>();

        let totalCalls = 0;
        let totalStepsCovered = 0;
        let totalCredits = 0;
        let totalInput = 0;
        let totalOutput = 0;
        let totalCache = 0;
        let totalCacheCreation = 0;
        let totalThinking = 0;
        let totalRetryTokens = 0;
        let totalRetryCredits = 0;
        let totalRetryCount = 0;
        let latestTokenBreakdown: TokenBreakdownGroup[] = [];
        const stopReasonCounts: Record<string, number> = {};
        const retryErrorCodes: Record<string, number> = {};
        const recentErrors: string[] = [];
        const toolCallCounts: Record<string, number> = {};
        const toolCallCountsByConv: Record<string, Record<string, number>> = {};
        const retryErrorCodesByConv: Record<string, Record<string, number>> = {};
        const toolCatalogMap = new Map<string, ToolCatalogEntry>();
        const contextGrowth: { step: number; tokens: number; model: string }[] = [];
        const todayKey = toLocalDateKey();
        const dayStartMs = dateKeyToStartOfDayMs(todayKey);

        for (const [, conv] of this._cache) {
            // Only aggregate calls from the current cycle (after baseline)
            const baseline = this._callBaselines.get(conv.cascadeId) || 0;
            const sliced = baseline > 0 ? conv.calls.slice(baseline) : conv.calls;
            // An undated call is known to be old only if a following call is
            // dated before today. Keep the last occurrence for repeated rows.
            let expired: Set<GMCallEntry> | undefined;
            let recentUndated: Set<GMCallEntry> | undefined;
            for (let i = sliced.length - 1; dayStartMs > 0 && i >= 0; i--) {
                const call = sliced[i];
                const time = callTime(call);
                if (time >= dayStartMs) { continue; }
                if (Number.isNaN(time)) {
                    if (!expired) { (recentUndated ??= new Set()).add(call); continue; }
                    if (recentUndated?.has(call)) { continue; }
                }
                (expired ??= new Set()).add(call);
            }
            const isCallEligibleForToday = (call: GMCallEntry): boolean => !expired?.has(call);

            // Filter out calls already archived by per-pool resets
            // skipArchivalFilter: used by getArchivalSummary() for midnight archival
            // — includes both pending-archive and active calls for DailyStore.
            const hasCallFilter = !skipArchivalFilter && this.#archivedCallIds.size > 0;
            const hasAccountModelFilter = !skipArchivalFilter && this._archivedAccountModelCutoffs.size > 0;
            const activeCalls = (hasCallFilter || hasAccountModelFilter)
                ? sliced.filter(c => {
                    const archiveKey = buildGMArchiveKey(c);
                    const callFp = computeGMCallFingerprint(c);
                    const legacyExecArchived = Boolean(c.executionId)
                        && extractValidStepAnchor(c.stepIndices) === null
                        && this.#archivedCallIds.has(c.executionId);
                    const exactArchived = hasCallFilter
                        && (this.#archivedCallIds.has(callFp)
                            || this.#archivedCallIds.has(archiveKey)
                            || legacyExecArchived);
                    if (exactArchived) {
                        return false;
                    }
                    // Per-account+model cutoff is only a fallback for restore-time cases
                    // where we had no hydrated calls to archive individually.
                    if (hasAccountModelFilter && c.accountEmail) {
                        const amKey = `${c.accountEmail}|${c.model}`;
                        const amCutoff = this._archivedAccountModelCutoffs.get(amKey);
                        if (amCutoff && !this.#exactArchivedAccountModels.has(amKey)) {
                            if (!isUsableArchiveCutoff(amCutoff)) {
                                return true;
                            }
                            const callMs = Date.parse(c.createdAt || '');
                            const cutoffMs = Date.parse(amCutoff);
                            if (!isNaN(callMs) && !isNaN(cutoffMs) && callMs <= cutoffMs) {
                                return false;
                            }
                        }
                    }
                    return true;
                })
                : sliced;

            // Prevent history data pollution: only count calls from today in active metrics (global totals & breakdown)
            const todayFilteredCalls = expired
                ? activeCalls.filter(isCallEligibleForToday)
                : activeCalls;

            // ── Account-level filtering for model statistics ──
            // The conversations[] array keeps ALL calls (all accounts) so the UI
            // can still show per-account breakdown tags. But modelBreakdown and
            // global totals only count calls belonging to the current online account.
            // Calls with empty accountEmail (legacy / pre-tagging data) are included
            // as a migration courtesy — they'll be tagged on next re-fetch.
            const accountFilteredCalls = (this.#currentAccountEmail && !skipAccountFilter)
                ? todayFilteredCalls.filter(c =>
                    !c.accountEmail || c.accountEmail === this.#currentAccountEmail)
                : todayFilteredCalls;

            // conversations array keeps activeCalls (NO dayStartMs filtering) so timeline shows full history!
            const activeStepsCovered = activeCalls.reduce((sum, c) => sum + c.stepIndices.length, 0);
            const accountCredits = accountFilteredCalls.reduce((sum, c) => sum + c.credits, 0);
            conversations.push({
                ...conv,
                calls: activeCalls,
                lifetimeCalls: conv.lifetimeCalls ?? conv.calls.length,
                coveredSteps: activeStepsCovered,
                coverageRate: conv.totalSteps > 0 ? activeStepsCovered / conv.totalSteps : 0,
                checkpointSummaries: conv.checkpointSummaries || deduplicateCheckpoints(activeCalls),
                systemContextItems: conv.systemContextItems || deduplicateSystemContextItems(activeCalls),
                accountCredits,
            });

            // ── Tool call counting (ALL accounts, immune to quota-reset archival) ──
            // Uses `todayFilteredSliced` (post-baseline, pre-archival, today-only) so tool counts represent today's rank.
            const countedToolSteps = new Set<number>();
            const convToolCounts: Record<string, number> = {};
            const todayFilteredSliced = activeCalls === sliced
                ? todayFilteredCalls
                : (expired ? sliced.filter(isCallEligibleForToday) : sliced);
            for (const c of todayFilteredSliced) {
                const callTime = c.createdAt || '';
                for (const stepIdx of c.stepIndices) {
                    if (countedToolSteps.has(stepIdx)) { continue; }
                    const toolNames = c.toolCallsByStep[stepIdx];
                    if (toolNames) {
                        countedToolSteps.add(stepIdx);
                        for (const name of toolNames) {
                            toolCallCounts[name] = (toolCallCounts[name] || 0) + 1;
                            convToolCounts[name] = (convToolCounts[name] || 0) + 1;
                            // Track first-seen for tool catalog
                            const existing = toolCatalogMap.get(name);
                            if (!existing || (callTime && callTime < existing.firstSeen)) {
                                toolCatalogMap.set(name, { name, firstSeen: callTime });
                            }
                        }
                    }
                }
            }
            if (Object.keys(convToolCounts).length > 0) {
                toolCallCountsByConv[conv.cascadeId] = convToolCounts;
            }

            // ── Per-conversation error counting (account-filtered + archive-filtered) ──
            // Uses `accountFilteredCalls` (same source as retryErrorCodes totals)
            // so the per-conv delta (+x) never exceeds the global total.
            // Quota resets clear errors for the archived account; midnight reset()
            // clears all counts for a new day.
            const convErrorCodes: Record<string, number> = {};
            for (const c of accountFilteredCalls) {
                for (const errMsg of c.retryErrors) {
                    const code = parseErrorCode(errMsg);
                    convErrorCodes[code] = (convErrorCodes[code] || 0) + 1;
                }
                if (c.hasError && c.errorMessage && c.retryErrors.length === 0) {
                    const code = parseErrorCode(c.errorMessage);
                    convErrorCodes[code] = (convErrorCodes[code] || 0) + 1;
                }
            }
            if (Object.keys(convErrorCodes).length > 0) {
                retryErrorCodesByConv[conv.cascadeId] = convErrorCodes;
            }

            for (const c of accountFilteredCalls) {
                totalCalls++;
                totalStepsCovered += c.stepIndices.length;
                totalCredits += c.credits;
                totalInput += c.inputTokens;
                totalOutput += c.outputTokens;
                totalCache += c.cacheReadTokens;
                totalCacheCreation += c.cacheCreationTokens;
                totalThinking += c.thinkingTokens;

                // Context growth
                if (c.contextTokensUsed > 0 && c.stepIndices.length > 0) {
                    contextGrowth.push({
                        step: c.stepIndices[0],
                        tokens: c.contextTokensUsed,
                        model: normalizeModelDisplayName(c.modelDisplay || c.model) || c.modelDisplay || c.model,
                    });
                }

                // Per-model aggregation
                const key = normalizeModelDisplayName(c.modelDisplay || c.model) || c.modelDisplay || c.model;
                if (!key) { continue; }

                let agg = modelAgg.get(key);
                if (!agg) {
                    agg = {
                        callCount: 0, stepsCovered: 0,
                        totalInput: 0, totalOutput: 0, totalThinking: 0,
                        totalCache: 0, totalCacheCreation: 0, totalCredits: 0,
                        ttftCount: 0, ttftTotal: 0, ttftMin: Infinity, ttftMax: 0,
                        streamCount: 0, streamTotal: 0,
                        timedOutputTokens: 0, timedStreamingSeconds: 0,
                        cacheHits: 0,
                        responseModel: c.responseModel,
                        apiProvider: c.apiProvider,
                        completionConfig: c.completionConfig,
                        hasSystemPrompt: false,
                        toolCount: 0,
                        promptSectionTitles: [],
                        totalRetries: 0,
                        errorCount: 0,
                        creditCallCount: 0,
                        exactCallCount: 0,
                        placeholderOnlyCalls: 0,
                        contextWindowCapacity: 0,
                    };
                    modelAgg.set(key, agg);
                }
                agg.callCount++;
                agg.stepsCovered += c.stepIndices.length;
                agg.totalInput += c.inputTokens;
                agg.totalOutput += c.outputTokens;
                agg.totalThinking += c.thinkingTokens;
                agg.totalCache += c.cacheReadTokens;
                agg.totalCacheCreation += c.cacheCreationTokens;
                agg.totalCredits += c.credits;
                if (c.credits > 0) { agg.creditCallCount++; }
                if (c.ttftSeconds > 0) {
                    agg.ttftCount++;
                    agg.ttftTotal += c.ttftSeconds;
                    agg.ttftMin = Math.min(agg.ttftMin, c.ttftSeconds);
                    agg.ttftMax = Math.max(agg.ttftMax, c.ttftSeconds);
                }
                if (c.streamingSeconds > 0) {
                    agg.streamCount++;
                    agg.streamTotal += c.streamingSeconds;
                }
                if (c.streamingSeconds >= MIN_STREAM_SECONDS && c.outputTokens >= MIN_OUTPUT_TOKENS_FOR_SPEED) {
                    agg.timedOutputTokens += c.outputTokens;
                    agg.timedStreamingSeconds += c.streamingSeconds;
                }
                if (c.cacheReadTokens > 0) { agg.cacheHits++; }
                if (c.responseModel) { agg.responseModel = c.responseModel; }
                if (c.apiProvider) { agg.apiProvider = c.apiProvider; }
                if (c.completionConfig) { agg.completionConfig = c.completionConfig; }
                if (c.systemPromptSnippet) { agg.hasSystemPrompt = true; }
                if (c.toolCount > agg.toolCount) { agg.toolCount = c.toolCount; }
                if (c.promptSectionTitles.length > agg.promptSectionTitles.length) {
                    agg.promptSectionTitles = c.promptSectionTitles;
                }
                agg.totalRetries += c.retries;
                if (c.hasError) { agg.errorCount++; }
                if (c.modelAccuracy === 'exact') { agg.exactCallCount++; }
                else { agg.placeholderOnlyCalls++; }
                if (c.contextWindowCapacity > 0) { agg.contextWindowCapacity = c.contextWindowCapacity; }

                // Retry overhead aggregation
                const retryTok = c.retryTokensIn + c.retryTokensOut;
                if (retryTok > 0) {
                    totalRetryTokens += retryTok;
                    totalRetryCredits += c.retryCredits;
                    totalRetryCount++;
                }

                // Stop reason distribution
                if (c.stopReason) {
                    const sr = c.stopReason.replace('STOP_REASON_', '');
                    stopReasonCounts[sr] = (stopReasonCounts[sr] || 0) + 1;
                }
                // Aggregate error codes from retryErrors
                for (const errMsg of c.retryErrors) {
                    const code = parseErrorCode(errMsg);
                    retryErrorCodes[code] = (retryErrorCodes[code] || 0) + 1;
                    if (recentErrors.length < MAX_RECENT_ERRORS) { recentErrors.push(errMsg); }
                }
                // Fallback: use top-level errorMessage only when retryErrors is empty
                // (retryInfos and gm.error often contain the same error text)
                if (c.hasError && c.errorMessage && c.retryErrors.length === 0) {
                    const code = parseErrorCode(c.errorMessage);
                    retryErrorCodes[code] = (retryErrorCodes[code] || 0) + 1;
                    if (recentErrors.length < MAX_RECENT_ERRORS) { recentErrors.push(c.errorMessage); }
                }

                // Keep latest tokenBreakdown snapshot
                if (c.tokenBreakdownGroups.length > 0) {
                    latestTokenBreakdown = c.tokenBreakdownGroups;
                }
            }
        }

        // Sort conversations by step count desc
        conversations.sort((a, b) => b.totalSteps - a.totalSteps);
        contextGrowth.sort((a, b) => a.step - b.step);

        // Build model breakdown
        const modelBreakdown: Record<string, GMModelStats> = {};
        for (const [name, agg] of modelAgg) {
            modelBreakdown[name] = {
                callCount: agg.callCount,
                stepsCovered: agg.stepsCovered,
                totalInputTokens: agg.totalInput,
                totalOutputTokens: agg.totalOutput,
                totalThinkingTokens: agg.totalThinking,
                totalCacheRead: agg.totalCache,
                totalCacheCreation: agg.totalCacheCreation,
                totalCredits: agg.totalCredits,
                avgTTFT: agg.ttftCount ? agg.ttftTotal / agg.ttftCount : 0,
                minTTFT: agg.ttftCount ? agg.ttftMin : 0,
                maxTTFT: agg.ttftMax,
                avgStreaming: agg.streamCount ? agg.streamTotal / agg.streamCount : 0,
                cacheHitRate: agg.callCount > 0 ? agg.cacheHits / agg.callCount : 0,
                ttftSampleCount: agg.ttftCount,
                streamingSampleCount: agg.streamCount,
                timedOutputTokens: agg.timedOutputTokens,
                timedStreamingSeconds: agg.timedStreamingSeconds,
                cacheHitCalls: agg.cacheHits,
                responseModel: agg.responseModel,
                apiProvider: agg.apiProvider,
                completionConfig: agg.completionConfig,
                hasSystemPrompt: agg.hasSystemPrompt,
                toolCount: agg.toolCount,
                promptSectionTitles: agg.promptSectionTitles,
                totalRetries: agg.totalRetries,
                errorCount: agg.errorCount,
                creditCallCount: agg.creditCallCount,
                exactCallCount: agg.exactCallCount,
                placeholderOnlyCalls: agg.placeholderOnlyCalls,
                contextWindowCapacity: agg.contextWindowCapacity,
            };
        }

        const result: GMSummary = {
            conversations,
            modelBreakdown,
            totalCalls,
            totalStepsCovered,
            totalCredits,
            totalInputTokens: totalInput,
            totalOutputTokens: totalOutput,
            totalCacheRead: totalCache,
            totalCacheCreation: totalCacheCreation,
            totalThinkingTokens: totalThinking,
            contextGrowth,
            fetchedAt: this.#lastFetchedAt,
            totalRetryTokens,
            totalRetryCredits,
            totalRetryCount,
            latestTokenBreakdown,
            stopReasonCounts,
            retryErrorCodes,
            recentErrors,
            toolCallCounts,
            toolCallCountsByConv,
            retryErrorCodesByConv,
        };

        const uniqueErrorMap = new Map<string, UniqueErrorEntry>();
        for (const conv of conversations) {
            for (const c of conv.calls) {
                if (!this.#currentAccountEmail || c.accountEmail !== this.#currentAccountEmail || c.accountInferred) { continue; }
                const callTime = c.createdAt || '';
                for (const errMsg of c.retryErrors) {
                    const code = parseErrorCode(errMsg);
                    const normKey = normalizeErrorMessage(errMsg);
                    const existing = uniqueErrorMap.get(normKey);
                    if (!existing || (callTime && callTime < existing.firstSeen)) {
                        uniqueErrorMap.set(normKey, { code, message: normKey, firstSeen: callTime });
                    }
                }
                if (c.hasError && c.errorMessage && c.retryErrors.length === 0) {
                    const code = parseErrorCode(c.errorMessage);
                    const normKey = normalizeErrorMessage(c.errorMessage);
                    const existing = uniqueErrorMap.get(normKey);
                    if (!existing || (callTime && callTime < existing.firstSeen)) {
                        uniqueErrorMap.set(normKey, { code, message: normKey, firstSeen: callTime });
                    }
                }
            }
        }
        result.uniqueErrors = [...uniqueErrorMap.values()].sort((a, b) =>
            a.firstSeen.localeCompare(b.firstSeen),
        );

        // ── Collect recent error entries (current-account only) ──
        // Structured entries with parsed code + timestamp, filtered to current
        // account for consistency with retryErrorCodes totals.
        const allErrorEntries: RecentErrorEntry[] = [];
        for (const conv of conversations) {
            for (const c of conv.calls) {
                if (this.#currentAccountEmail && !skipAccountFilter
                    && c.accountEmail && c.accountEmail !== this.#currentAccountEmail) {
                    continue;
                }
                const callTime = c.createdAt || '';
                for (const errMsg of c.retryErrors) {
                    allErrorEntries.push({ message: errMsg, code: parseErrorCode(errMsg), createdAt: callTime });
                }
                if (c.hasError && c.errorMessage && c.retryErrors.length === 0) {
                    allErrorEntries.push({ message: c.errorMessage, code: parseErrorCode(c.errorMessage), createdAt: callTime });
                }
            }
        }
        // Recent error entries: newest first, capped at 20
        result.recentErrorEntries = allErrorEntries
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 20);

        // ── Merge tool catalog with persisted data (globally shared across all accounts) ──
        // Tool catalog is a permanent, cross-account inventory — merge ALL per-account
        // buckets so switching accounts never loses previously discovered tools.
        for (const [, acctCatalog] of Object.entries(this.#persistedToolCatalogByAccount)) {
            for (const [name, persisted] of Object.entries(acctCatalog)) {
                const fresh = toolCatalogMap.get(name);
                if (!fresh) {
                    toolCatalogMap.set(name, { name, firstSeen: persisted.firstSeen, description: persisted.description });
                } else if (persisted.firstSeen && persisted.firstSeen < fresh.firstSeen) {
                    fresh.firstSeen = persisted.firstSeen;
                    if (persisted.description) { fresh.description = persisted.description; }
                } else if (persisted.description && !fresh.description) {
                    fresh.description = persisted.description;
                }
            }
        }
        result.toolCatalog = [...toolCatalogMap.values()].sort((a, b) =>
            a.firstSeen.localeCompare(b.firstSeen),
        );
        // Write back to a single shared bucket, consolidating all per-account data.
        // Only persist from the primary path (normal poll cycle). The full-summary path
        // (skipAccountFilter=true, used by Cost tab / getFullSummary) must NOT write back,
        // otherwise clearToolCatalog() gets instantly undone by makePanelPayload() calling
        // getFullSummary() which always runs _buildSummary(true).
        if (!skipAccountFilter) {
            const catalogPersist: Record<string, { firstSeen: string; description?: string }> = {};
            for (const entry of result.toolCatalog) {
                catalogPersist[entry.name] = { firstSeen: entry.firstSeen };
                if (entry.description) { catalogPersist[entry.name].description = entry.description; }
            }
            this.#persistedToolCatalogByAccount = { '__shared__': catalogPersist };
        }

        // Merge persisted baselines with fresh data (max-wins per tool)
        // This ensures tool counts survive restarts even if the API doesn't
        // return messagePrompts (which contains toolCallsByStep) for all calls.
        for (const [name, count] of Object.entries(this.#persistedToolCounts)) {
            if (!result.toolCallCounts[name] || result.toolCallCounts[name] < count) {
                result.toolCallCounts[name] = count;
            }
        }
        if (result.toolCallCountsByConv) {
            for (const [convId, counts] of Object.entries(this.#persistedToolCountsByConv)) {
                if (!result.toolCallCountsByConv[convId]) {
                    result.toolCallCountsByConv[convId] = { ...counts };
                } else {
                    for (const [name, count] of Object.entries(counts)) {
                        const existing = result.toolCallCountsByConv[convId][name] || 0;
                        if (count > existing) {
                            result.toolCallCountsByConv[convId][name] = count;
                        }
                    }
                }
            }
        }

        // Update persisted baseline to current merged state
        this.#persistedToolCounts = { ...result.toolCallCounts };
        this.#persistedToolCountsByConv = JSON.parse(JSON.stringify(result.toolCallCountsByConv || {}));

        // Merge persisted error data — per-account scoped (v1.17.2+)
        // Each account's errors are stored independently, so switching accounts
        // doesn't lose data and returning to an account restores its errors.
        //
        // IMPORTANT: Unlike tool counts (which use ALL calls across accounts and
        // legitimately need max-wins to survive API not returning messagePrompts),
        // error counts are account-filtered — they're already accurate when
        // accountFilteredCalls is populated. Use persisted data ONLY as a fallback
        // when fresh data is zero (API hasn't repopulated calls yet after restart),
        // NOT as an unconditional max-wins inflate. This prevents cross-account
        // error contamination and ensures error totals stay in sync with actual
        // calls — matching the behavior of totalCalls/totalCredits.
        const accountKey = this.#currentAccountEmail || '__global__';
        const freshErrorTotal = Object.values(result.retryErrorCodes).reduce((a, b) => a + b, 0);
        if (freshErrorTotal === 0) {
            // API hasn't repopulated — use persisted data as fallback
            const acctCodes = this.#persistedRetryErrorCodesByAccount[accountKey] || {};
            for (const [code, count] of Object.entries(acctCodes)) {
                result.retryErrorCodes[code] = count;
            }
            // Also restore per-conv error codes from persisted retryErrorCodesByConv
            // (not needed — retryErrorCodesByConv is only used for +x delta display,
            //  which is meaningless when all data comes from persisted fallback)

            // Legacy global persisted data fallback (migration from v1.17.1)
            if (Object.keys(result.retryErrorCodes).length === 0) {
                for (const [code, count] of Object.entries(this.#persistedRetryErrorCodes)) {
                    result.retryErrorCodes[code] = count;
                }
            }
        }
        // Persisted recent errors: use fresh data when available, persisted as fallback
        const acctRecentErrors = this.#persistedRecentErrorsByAccount[accountKey] || [];
        if (result.recentErrors.length === 0 && acctRecentErrors.length > 0) {
            result.recentErrors = [...acctRecentErrors];
        } else if (result.recentErrors.length === 0 && this.#persistedRecentErrors.length > 0) {
            // Legacy fallback
            result.recentErrors = [...this.#persistedRecentErrors];
        }

        // Update per-account persisted baselines (only when we have fresh data)
        if (!skipAccountFilter && freshErrorTotal > 0) {
            // Fresh data exists — persist directly (no inflation)
            this.#persistedRetryErrorCodesByAccount[accountKey] = { ...result.retryErrorCodes };
        }
        if (!skipAccountFilter && result.recentErrors.length > 0) {
            this.#persistedRecentErrorsByAccount[accountKey] = [...result.recentErrors];
        }
        // Clear legacy global fields — migrated to per-account
        this.#persistedRetryErrorCodes = {};
        this.#persistedRecentErrors = [];

        const mergedUniqueErrors: Record<string, { message: string; firstSeen: string }> = {};
        for (const value of Object.values(this.#persistedUniqueErrorsByAccount[accountKey] ?? {})) {
            if (!value.message) { continue; }
            const normKey = normalizeErrorMessage(value.message);
            const existing = mergedUniqueErrors[normKey];
            if (!existing || (value.firstSeen && value.firstSeen < existing.firstSeen)) {
                mergedUniqueErrors[normKey] = { message: normKey, firstSeen: value.firstSeen };
            }
        }
        if (result.uniqueErrors && result.uniqueErrors.length > 0) {
            // Merge fresh unique errors with persisted: keep earliest firstSeen per normalized message
            for (const entry of result.uniqueErrors) {
                const normKey = normalizeErrorMessage(entry.message);
                const persisted = mergedUniqueErrors[normKey];
                if (!persisted || (entry.firstSeen && entry.firstSeen < persisted.firstSeen)) {
                    mergedUniqueErrors[normKey] = { message: normKey, firstSeen: entry.firstSeen };
                }
            }
        }
        // Rebuild uniqueErrors from merged state (re-parse code from message)
        // Apply deduplicateApiErrorText() to clean persisted messages that were saved
        // before the parser cleanup was added (old "MSG: MSG" duplicates).
        if (Object.keys(mergedUniqueErrors).length > 0) {
            const cleanedUniqueErrors: Record<string, { message: string; firstSeen: string }> = {};
            for (const [, { message, firstSeen }] of Object.entries(mergedUniqueErrors)) {
                const cleaned = deduplicateApiErrorText(message);
                const normKey = normalizeErrorMessage(cleaned);
                const existing = cleanedUniqueErrors[normKey];
                if (!existing || (firstSeen && firstSeen < existing.firstSeen)) {
                    cleanedUniqueErrors[normKey] = { message: cleaned, firstSeen };
                }
            }
            result.uniqueErrors = Object.entries(cleanedUniqueErrors)
                .map(([, { message, firstSeen }]) => ({ code: parseErrorCode(message), message, firstSeen }))
                .sort((a, b) => a.firstSeen.localeCompare(b.firstSeen));
            if (this.#currentAccountEmail) { this.#persistedUniqueErrorsByAccount[accountKey] = cleanedUniqueErrors; }
        }

        return result;
    }

    /** Authoritative observations can fill metadata/price/streaming gaps in already-recorded calls. */
    getLedgerReconciliationEntries(): LedgerCallEntry[] {
        const entries: LedgerCallEntry[] = [];
        for (const [id, conversation] of this._cache) {
            const execCounts = new Map<string, number>();
            conversation.calls.forEach((call, index) => {
                let execStepOrdinal: number | undefined;
                if (call.executionId) {
                    execStepOrdinal = execCounts.get(call.executionId) ?? 0;
                    execCounts.set(call.executionId, execStepOrdinal + 1);
                }
                entries.push({
                    call,
                    dedupKey: ledgerDedupKey(id, call),
                    cascadeId: id,
                    callIndex: index,
                    ...(execStepOrdinal !== undefined ? { execStepOrdinal } : {}),
                });
            });
        }
        return entries;
    }

    #isCallAcknowledged(conversationId: string, identity: string): boolean {
        return this.#ledgerAcknowledgedIds.get(conversationId)?.has(identity) ?? false;
    }

    #recordAcknowledgedIdentity(conversationId: string, identity: string): void {
        if (!identity) { return; }
        let acked = this.#ledgerAcknowledgedIds.get(conversationId);
        if (!acked) {
            acked = new LedgerAcknowledgements();
            this.#ledgerAcknowledgedIds.set(conversationId, acked);
        }
        acked.add(identity);
    }

    /**
     * Extract GM calls that have not yet been recorded by the DailyLedger.
     * Compares each conversation's call count against the last recorded position.
     * Only returns calls from the current cycle (after baseline), allowing late
     * cross-midnight calls within the bounded 48h window to route into their true
     * local date bucket without rescanning first-start baselined calls.
     * Call this after fetchAll() in the polling loop.
     */
    getNewCallsSinceLastRecord(): { entries: LedgerCallEntry[]; debug: string[]; revertedCascadeIds: string[] } {
        const entries: LedgerCallEntry[] = [];
        const debug: string[] = [];
        const revertedSet = new Set<string>(this.#pendingRevertedCascadeIds);
        this.#pendingRevertedCascadeIds.clear();

        const nowMs = this.#now();
        const todayKey = toLocalDateKey(new Date(nowMs));
        const dayStartMs = dateKeyToStartOfDayMs(todayKey);
        const minEligibleMs = dayStartMs > 0
            ? Math.min(dayStartMs, nowMs - LATE_CROSS_MIDNIGHT_WINDOW_MS)
            : 0;

        for (const [id, conv] of this._cache) {
            let baseline = this._callBaselines.get(id) || 0;
            let lastRecorded = this._ledgerPositions.get(id) || 0;
            let knownIdentities = this.#ledgerCallIdentities.get(id) || [];

            // Compare stable fingerprints across the recorded/baselined prefix `0..limit-1`
            // so equal-length or longer branch rewinds are detected and never skipped.
            const prefixEnd = Math.min(Math.max(baseline, lastRecorded), conv.calls.length, knownIdentities.length);
            let divergedAt = -1;
            let upgradedLegacyPrefix = false;
            for (let i = 0; i < prefixEnd; i++) {
                const expectedIdentity = knownIdentities[i];
                if (!expectedIdentity) { continue; }
                const actualIdentity = ledgerCallIdentity(conv.calls[i]);
                if (!samePrefixCallIdentity(expectedIdentity, actualIdentity)) {
                    divergedAt = i;
                    break;
                }
                if (expectedIdentity !== actualIdentity) {
                    knownIdentities[i] = actualIdentity;
                    this.#recordAcknowledgedIdentity(id, actualIdentity);
                    upgradedLegacyPrefix = true;
                }
            }
            if (upgradedLegacyPrefix && divergedAt < 0) {
                this.#ledgerCallIdentities.set(id, knownIdentities);
            }

            if (divergedAt >= 0) {
                debug.push(`${id.substring(0, 8)}: BRANCH REWIND pos=${lastRecorded} → ${divergedAt} (len=${conv.calls.length})`);
                conv.lifetimeCalls = conv.calls.length;
                lastRecorded = divergedAt;
                this._ledgerPositions.set(id, divergedAt);
                if (baseline > divergedAt) {
                    baseline = divergedAt;
                    this._callBaselines.set(id, divergedAt);
                }
                knownIdentities = knownIdentities.slice(0, divergedAt);
                this.#ledgerCallIdentities.set(id, knownIdentities);
                // Rebuild acknowledged set strictly from the surviving prefix (excluding bare legacy exec:<id>)
                const surviving = new LedgerAcknowledgements();
                for (const ident of knownIdentities) {
                    if (ident && !isLegacyExecOnlyIdentity(ident)) { surviving.add(ident); }
                }
                if (!surviving.empty) {
                    this.#ledgerAcknowledgedIds.set(id, surviving);
                } else {
                    this.#ledgerAcknowledgedIds.delete(id);
                }
                revertedSet.add(id);
            } else if ((conv.hydrated !== false || conv.calls.length > 0) && lastRecorded > conv.calls.length) {
                // Conversation revert: user went back to an earlier step, shrinking
                // the calls array. Clamp position down so new calls from the
                // reverted point onwards get captured. Signal caller to clear
                // stale dedup IDs for this conversation, while preserving
                // knownIdentities so unchanged calls returning later are not double-counted.
                debug.push(`${id.substring(0, 8)}: REVERT pos=${lastRecorded} → ${conv.calls.length}`);
                conv.lifetimeCalls = conv.calls.length;
                lastRecorded = conv.calls.length;
                this._ledgerPositions.set(id, lastRecorded);
                if (baseline > conv.calls.length) {
                    baseline = conv.calls.length;
                    this._callBaselines.set(id, baseline);
                }
                revertedSet.add(id);
            } else if (lastRecorded > 0 && lastRecorded <= conv.calls.length) {
                this.#rememberLedgerCallIdentities(id, conv.calls, lastRecorded);
                knownIdentities = this.#ledgerCallIdentities.get(id) || knownIdentities;
            }

            // Clamp stale `_callBaselines` when a hydrated conversation rewound below `baseline`
            // (including empty rewinds to `0` calls where `lastRecorded` was already `0`, #39.19).
            const isHydratedConv = conv.hydrated !== false || conv.calls.length > 0;
            if (isHydratedConv && !this.#pendingStartupBaselines.has(id) && baseline > conv.calls.length) {
                debug.push(`${id.substring(0, 8)}: BASELINE CLAMP bl=${baseline} → ${conv.calls.length}`);
                baseline = conv.calls.length;
                conv.lifetimeCalls = conv.calls.length;
                if (baseline > 0) {
                    this._callBaselines.set(id, baseline);
                } else {
                    this._callBaselines.delete(id);
                }
                if (knownIdentities.length > conv.calls.length) {
                    knownIdentities = knownIdentities.slice(0, conv.calls.length);
                    this.#ledgerCallIdentities.set(id, knownIdentities);
                    const surviving = new LedgerAcknowledgements();
                    for (const ident of knownIdentities) {
                        if (ident && !isLegacyExecOnlyIdentity(ident)) { surviving.add(ident); }
                    }
                    if (!surviving.empty) {
                        this.#ledgerAcknowledgedIds.set(id, surviving);
                    } else {
                        this.#ledgerAcknowledgedIds.delete(id);
                    }
                }
                revertedSet.add(id);
            }

            if (conv.calls.length === 0) { continue; }
            // Start from whichever is higher: baseline or last recorded position
            let start = Math.max(baseline, lastRecorded);
            const originalStart = start;
            let upgradedAtStart = false;
            while (start < conv.calls.length
                && knownIdentities[start]
                && samePrefixCallIdentity(knownIdentities[start], ledgerCallIdentity(conv.calls[start]))) {
                const actualAtStart = ledgerCallIdentity(conv.calls[start]);
                if (knownIdentities[start] !== actualAtStart) {
                    knownIdentities[start] = actualAtStart;
                    upgradedAtStart = true;
                }
                this.#recordAcknowledgedIdentity(id, actualAtStart);
                start++;
            }
            if (upgradedAtStart) {
                this.#ledgerCallIdentities.set(id, knownIdentities);
            }
            if (start > originalStart) {
                debug.push(`${id.substring(0, 8)}: skipped ${start - originalStart} unchanged returned calls`);
                const existingPosition = this._ledgerPositions.get(id) || 0;
                if (start > existingPosition) {
                    this._ledgerPositions.set(id, start);
                }
            }

            // Defer trailing in-flight calls while CASCADE_RUN_STATUS_RUNNING so streaming LLM calls
            // wait until completion (`stopReason` / `streamingSeconds` / `hasError`) or RUNNING -> IDLE.
            let effectiveEnd = conv.calls.length;
            if (this._lastRunningStatus.get(id) === true || conv.deferTrailingInFlight === true) {
                while (effectiveEnd > start && shouldDeferInFlightTrailingCall(conv.calls[effectiveEnd - 1])) {
                    effectiveEnd--;
                }
            }

            const delta = effectiveEnd - start;
            if (delta <= 0) { continue; }
            debug.push(`${id.substring(0, 8)}: bl=${baseline} pos=${lastRecorded} len=${conv.calls.length} → +${delta}`);

            const execOrdinalByIdx = new Int32Array(effectiveEnd);
            if (effectiveEnd > 0) {
                const execCounts = new Map<string, number>();
                for (let j = 0; j < effectiveEnd; j++) {
                    const eid = conv.calls[j].executionId;
                    if (eid) {
                        const ord = execCounts.get(eid) ?? 0;
                        execOrdinalByIdx[j] = ord;
                        execCounts.set(eid, ord + 1);
                    } else {
                        execOrdinalByIdx[j] = -1;
                    }
                }
            }

            const effectiveTime = ledgerTimeLookup(conv.calls);
            for (let i = start; i < effectiveEnd; i++) {
                const call = conv.calls[i];
                // Bounded cross-midnight window: allow late calls within the last 48h to reach
                // DailyLedger's true local date bucket while excluding ancient multi-day history
                // (including undated calls bounded by later dated calls in the same conversation).
                if (minEligibleMs > 0) {
                    const effectiveCallMs = effectiveTime(i);
                    if (Number.isFinite(effectiveCallMs) && effectiveCallMs < minEligibleMs) {
                        continue;
                    }
                }
                const identity = ledgerCallIdentity(call);
                const expectedAtSlot = knownIdentities[i];
                if (expectedAtSlot && samePrefixCallIdentity(expectedAtSlot, identity)) {
                    if (expectedAtSlot !== identity) {
                        knownIdentities[i] = identity;
                        this.#ledgerCallIdentities.set(id, knownIdentities);
                    }
                    this.#recordAcknowledgedIdentity(id, identity);
                    continue;
                }
                if (this.#isCallAcknowledged(id, identity)) {
                    continue;
                }
                const execStepOrdinal = execOrdinalByIdx[i];
                entries.push({
                    call,
                    dedupKey: ledgerDedupKey(id, call),
                    cascadeId: id,
                    callIndex: i,
                    ...(execStepOrdinal >= 0 ? { execStepOrdinal } : {}),
                });
            }
        }
        return { entries, debug, revertedCascadeIds: [...revertedSet] };
    }

    #rememberLedgerCallIdentities(conversationId: string, calls: GMCallEntry[], submittedCount: number): void {
        const limit = Math.min(submittedCount, calls.length);
        if (limit <= 0) { return; }
        const identities = this.#ledgerCallIdentities.get(conversationId) || [];
        let changed = false;
        for (let i = 0; i < limit; i++) {
            if (identities[i]) { continue; }
            const ident = ledgerCallIdentity(calls[i]);
            identities[i] = ident;
            this.#recordAcknowledgedIdentity(conversationId, ident);
            changed = true;
        }
        if (changed) {
            this.#ledgerCallIdentities.set(conversationId, identities);
        }
    }

    /**
     * Commit DailyLedger positions after recordCalls/recordCallsDetailed accepted a batch.
     * Advances each conversation's cursor strictly along contiguously persisted calls
     * (never jumping past a retryable/unpersisted gap), while remembering acknowledged
     * durable logical identities so out-of-order persisted calls are not re-emitted.
     */
    markLedgerEntriesRecorded(
        entries: LedgerCallEntry[],
        statuses?: readonly RecordCallStatus[],
    ): void {
        const ackedIndicesByConversation = new Map<string, Set<number>>();
        const touchedConversations = new Set<string>();

        for (let i = 0; i < entries.length; i++) {
            if (statuses && i < statuses.length && statuses[i] === 'retryable') {
                continue;
            }
            const entry = entries[i];
            const parsedLegacy = parseLedgerDedupPosition(entry.dedupKey);
            const conversationId = entry.cascadeId
                || parsedLegacy?.conversationId
                || parseLedgerDedupConversation(entry.dedupKey);
            if (!conversationId) { continue; }

            const identity = ledgerCallIdentity(entry.call);
            this.#recordAcknowledgedIdentity(conversationId, identity);
            touchedConversations.add(conversationId);

            let resolvedIndex: number | undefined = typeof entry.callIndex === 'number' && Number.isInteger(entry.callIndex) && entry.callIndex >= 0
                ? entry.callIndex
                : parsedLegacy?.index;

            if (resolvedIndex === undefined) {
                const cachedConv = this._cache.get(conversationId);
                if (cachedConv) {
                    const cursorFloor = Math.max(
                        this._callBaselines.get(conversationId) || 0,
                        this._ledgerPositions.get(conversationId) || 0,
                    );
                    for (let idx = cursorFloor; idx < cachedConv.calls.length; idx++) {
                        if (sameLedgerCallIdentity(identity, ledgerCallIdentity(cachedConv.calls[idx]))) {
                            resolvedIndex = idx;
                            break;
                        }
                    }
                    if (resolvedIndex === undefined) {
                        for (let idx = 0; idx < cursorFloor && idx < cachedConv.calls.length; idx++) {
                            if (sameLedgerCallIdentity(identity, ledgerCallIdentity(cachedConv.calls[idx]))) {
                                resolvedIndex = idx;
                                break;
                            }
                        }
                    }
                }
            }

            if (resolvedIndex !== undefined) {
                const identities = this.#ledgerCallIdentities.get(conversationId) || [];
                identities[resolvedIndex] = identity;
                this.#ledgerCallIdentities.set(conversationId, identities);
                let set = ackedIndicesByConversation.get(conversationId);
                if (!set) {
                    set = new Set<number>();
                    ackedIndicesByConversation.set(conversationId, set);
                }
                set.add(resolvedIndex);
            }
        }

        const nowMs = this.#now();
        const todayKey = toLocalDateKey(new Date(nowMs));
        const dayStartMs = dateKeyToStartOfDayMs(todayKey);
        const minEligibleMs = dayStartMs > 0
            ? Math.min(dayStartMs, nowMs - LATE_CROSS_MIDNIGHT_WINDOW_MS)
            : 0;

        for (const conversationId of touchedConversations) {
            const baseline = this._callBaselines.get(conversationId) || 0;
            const existingPos = this._ledgerPositions.get(conversationId) || 0;
            const ackedIndices = ackedIndicesByConversation.get(conversationId) || new Set<number>();
            const cachedConv = this._cache.get(conversationId);
            const effectiveTime = cachedConv ? ledgerTimeLookup(cachedConv.calls) : null;
            const maxAckedIndex = ackedIndices.size > 0 ? Math.max(...ackedIndices) : -1;

            let cursor = Math.max(baseline, existingPos);
            while (true) {
                if (ackedIndices.has(cursor)) {
                    cursor++;
                    continue;
                }
                if (cachedConv && cursor < cachedConv.calls.length) {
                    const call = cachedConv.calls[cursor];
                    const ident = ledgerCallIdentity(call);
                    const identities = this.#ledgerCallIdentities.get(conversationId) || [];
                    const slotIdent = identities[cursor];
                    if (this.#isCallAcknowledged(conversationId, ident)
                        || (slotIdent && samePrefixCallIdentity(slotIdent, ident))) {
                        if (identities[cursor] !== ident) {
                            identities[cursor] = ident;
                            this.#ledgerCallIdentities.set(conversationId, identities);
                        }
                        this.#recordAcknowledgedIdentity(conversationId, ident);
                        cursor++;
                        continue;
                    }
                    // Only step past an unacknowledged slot if it is permanently outside the 48h window
                    // AND a later call in the same conversation was already acknowledged.
                    if (cursor < maxAckedIndex && minEligibleMs > 0 && effectiveTime) {
                        const effectiveCallMs = effectiveTime(cursor);
                        if (Number.isFinite(effectiveCallMs) && effectiveCallMs < minEligibleMs) {
                            cursor++;
                            continue;
                        }
                    }
                }
                break;
            }

            if (cursor > existingPos) {
                this._ledgerPositions.set(conversationId, cursor);
            }
        }
    }

    /**
     * Quota-cycle baseline: mark calls from the target account's reset pool as archived
     * so _buildSummary() excludes them. The new cycle starts with zero counts.
     * Calls remain in cache — midnight's performDailyArchival() will sweep them.
     *
     * @param targetEmail  Optional — baselines calls for this account.
     *                     Defaults to _currentAccountEmail (active account).
     * @param poolModelFilter  Optional — model names (display labels or IDs) to filter by.
     *                         Only calls matching these models are archived.
     *                         If omitted, ALL models for the account are archived.
     * @returns number of calls baselined
     */
    baselineForQuotaReset(targetEmail?: string, poolModelFilter?: string[], cutoffTime?: string): number {
        const email = targetEmail || this.#currentAccountEmail;
        const cutoff = cutoffTime || new Date().toISOString();
        const cutoffMs = Date.parse(cutoff);

        // Build a set of model IDs for pool matching, expanding shared named quota pools
        // ('gemini' / 'premium') to include all KNOWN_QUOTA_POOLS members so catalog-only
        // models (e.g. M530 Gemini 4 Hydrogen Tiered High, M578 Sonar, M50/M198 Flash Lite)
        // never escape quota-reset archival when picker-only model lists trigger a reset.
        const expandedPool = poolModelFilter && poolModelFilter.length > 0
            ? expandKnownQuotaPoolModelIds(poolModelFilter)
            : null;
        const poolModelIds = expandedPool ? expandedPool.modelIds : null; // null = all models
        const targetSharedPools = expandedPool ? expandedPool.sharedPools : null;

        // Helper: check if a call belongs to the target pool (by model ID, shared pool, or label fallback)
        const callMatchesPool = (call: GMCallEntry): boolean => {
            if (!poolModelIds) { return true; }
            
            // 1. Direct Model ID match (Highest priority & 100% precise)
            const resolvedCallModel = resolveModelId(call.model || call.responseModel || call.modelDisplay || '');
            if (poolModelIds.has(call.model)
                || (call.responseModel && poolModelIds.has(call.responseModel))
                || (resolvedCallModel && poolModelIds.has(resolvedCallModel))) {
                return true;
            }

            // 2. Shared named quota-pool match ('gemini' / 'premium') for bare responseModel slugs & catalog models
            if (targetSharedPools && targetSharedPools.size > 0) {
                for (const candidate of [call.model, call.responseModel, call.modelDisplay]) {
                    if (!candidate) { continue; }
                    const poolKey = getQuotaPoolKey(candidate);
                    if (targetSharedPools.has(poolKey)) {
                        return true;
                    }
                }
            }
            
            // 3. Display Name fuzzy fallback (Backward compatibility for legacy snapshots or translation mismatches)
            const callDisplay = normalizeModelDisplayName(call.modelDisplay || call.model) || call.responseModel || call.model;
            const callDisplayLower = callDisplay.toLowerCase();
            
            for (const item of poolModelFilter || []) {
                const itemLower = item.toLowerCase();
                if (call.model.toLowerCase() === itemLower) {
                    return true;
                }
                const itemLabel = (normalizeModelDisplayName(item) || item).toLowerCase();
                if (isRawModelId(itemLabel) || isRawModelId(callDisplayLower)) {
                    continue;
                }
                if (callDisplayLower.includes(itemLabel) || itemLabel.includes(callDisplayLower)) {
                    return true;
                }
            }
            return false;
        };

        const shouldArchiveByCutoff = (call: GMCallEntry): boolean => {
            if (isNaN(cutoffMs)) { return true; }
            const callMs = Date.parse(call.createdAt || '');
            if (isNaN(callMs)) { return false; }
            return callMs <= cutoffMs;
        };

        // ── Step 1: Compute accurate stats from _lastSummary (full picture) ──
        const summary = this._lastSummary;
        let summaryCount = 0;
        const archivedModelIds = new Set<string>();

        if (summary) {
            for (const conv of summary.conversations) {
                for (const call of conv.calls) {
                    if (email && call.accountEmail && call.accountEmail !== email) { continue; }
                    if (!call.accountEmail && email) { continue; }
                    if (!callMatchesPool(call)) { continue; }
                    if (!shouldArchiveByCutoff(call)) { continue; }
                    summaryCount++;
                    archivedModelIds.add(call.model); // model ID, not display name
                }
            }
        }

        // ── Step 2: Set per-account+model cutoffs to Cutoff ──
        // Key = "email|MODEL_ID" (language-independent, stable)
        for (const modelId of archivedModelIds) {
            const amKey = `${email}|${modelId}`;
            this._archivedAccountModelCutoffs.set(amKey, cutoff);
        }
        // Also set cutoffs for all pool model IDs (belt and suspenders)
        if (poolModelIds && email) {
            for (const mid of poolModelIds) {
                const amKey = `${email}|${mid}`;
                if (!this._archivedAccountModelCutoffs.has(amKey)) {
                    this._archivedAccountModelCutoffs.set(amKey, cutoff);
                }
            }
        }

        // ── Step 3: Also mark individual calls in _archivedCallIds (from _cache) ──
        let cacheCount = 0;

        const todayKey = toLocalDateKey();
        const dayStartMs = dateKeyToStartOfDayMs(todayKey);

        for (const [, conv] of this._cache) {
            const convSuffixMinMs = computeSuffixMinValidTimestamps(conv.calls);
            const baseline = this._callBaselines.get(conv.cascadeId) || 0;
            for (let idx = baseline; idx < conv.calls.length; idx++) {
                const call = conv.calls[idx];
                if (email && call.accountEmail && call.accountEmail !== email) { continue; }
                if (!callMatchesPool(call)) { continue; }
                if (!shouldArchiveByCutoff(call)) { continue; }
                
                // Prevent history data pollution
                if (dayStartMs > 0) {
                    const time = callTime(call);
                    const effectiveCallMs = Number.isFinite(time) ? time : convSuffixMinMs[idx];
                    if (Number.isFinite(effectiveCallMs) && effectiveCallMs < dayStartMs) {
                        continue;
                    }
                }

                const archKey = buildGMArchiveKey(call);
                const callFp = computeGMCallFingerprint(call);
                if (this.#archivedCallIds.has(callFp) || this.#archivedCallIds.has(archKey)) { continue; }
                this.#archivedCallIds.add(callFp);
                this.#archivedCallIds.add(archKey);
                if (email && call.model) {
                    this.#exactArchivedAccountModels.add(`${email}|${call.model}`);
                }
                cacheCount++;
                archivedModelIds.add(call.model); // also capture from cache path
            }
        }

        // ── Step 4: Use the more accurate of summary vs cache stats ──
        const useSummary = summaryCount >= cacheCount;
        const finalCount = useSummary ? summaryCount : cacheCount;

        // ── Step 5: Clear persisted error data for the archived account ──
        // Clear ALL persisted error baselines — after archiving calls, the max-wins
        // merge must recalculate from actual remaining calls instead of restoring
        // stale totals that included now-archived data.
        // Note: unique error catalog and tool catalog are permanent — NOT cleared here.
        this.#persistedRetryErrorCodesByAccount = {};
        this.#persistedRecentErrorsByAccount = {};
        this.#persistedRetryErrorCodes = {};
        this.#persistedRecentErrors = [];

        // Rebuild _lastSummary from remaining active calls.
        // CRITICAL: do NOT null this — if extension restarts before next fetchAll,
        // the persisted snapshot would be null, and getArchivalSummary() would
        // fall back to empty cache → DailyStore gets totalCalls=0 (data loss).
        this._lastSummary = this._buildSummary(true, true);
        return finalCount;
    }

    /**
     * Check if a pool has already been archived for a given account.
     * Returns true ONLY if cutoff entries exist AND there are NO un-archived
     * calls for this account+pool. This prevents stale cutoffs from a
     * previous quota cycle from blocking new archival.
     */
    isPoolArchived(email: string, modelLabels: string[]): boolean {
        this.#purgeUnusableArchiveCutoffs();
        if (this._archivedAccountModelCutoffs.size === 0) { return false; }

        // Supports both model ID and model label matching. Keep the ORIGINAL casing alongside the
        // lower-cased set: resolveModelId — and therefore normalizeModelDisplayName — is
        // case-sensitive, so normalizing an already-lower-cased identifier resolves nothing and the
        // renumber bridge below would silently be dead code.
        const filterSet = new Set(modelLabels.map(l => l.toLowerCase()));
        const filterLabels = modelLabels.map(l => (normalizeModelDisplayName(l) || l).toLowerCase());

        const hasCutoff = [...this._archivedAccountModelCutoffs.keys()].some(key => {
            if (!key.startsWith(`${email}|`)) { return false; }
            const cutoff = this._archivedAccountModelCutoffs.get(key);
            if (!cutoff || !isUsableArchiveCutoff(cutoff)) { return false; }
            const archivedModelRaw = key.substring(email.length + 1);
            const archivedModel = archivedModelRaw.toLowerCase();

            // Direct model ID match
            if (filterSet.has(archivedModel)) { return true; }

            // Display label fuzzy match — labels only, never raw IDs (see isRawModelId), and both
            // sides normalized BEFORE lower-casing so a retired placeholder still matches its
            // renumbered replacement through their shared label.
            const archivedDisplay = (normalizeModelDisplayName(archivedModelRaw) || archivedModelRaw).toLowerCase();
            if (isRawModelId(archivedDisplay)) { return false; }
            return filterLabels.some(itemLabel =>
                !isRawModelId(itemLabel)
                && (archivedDisplay.includes(itemLabel) || itemLabel.includes(archivedDisplay)),
            );
        });
        if (!hasCutoff) { return false; }

        // Check if there are any un-archived calls for this account+pool (including shared pool members)
        const expandedFilter = expandKnownQuotaPoolModelIds(modelLabels);
        const resolvedFilterIds = expandedFilter.modelIds;
        const targetSharedPools = expandedFilter.sharedPools;
        
        for (const [, conv] of this._cache) {
            const baseline = this._callBaselines.get(conv.cascadeId) || 0;
            const activeCalls = baseline > 0 ? conv.calls.slice(baseline) : conv.calls;
            for (const call of activeCalls) {
                if (call.accountEmail && call.accountEmail !== email) { continue; }
                if (!call.accountEmail && email) { continue; }
                
                // Check if call belongs to this pool (with shared quota pool + display name fallback)
                const resolvedCallId = resolveModelId(call.model || call.responseModel || call.modelDisplay || '');
                let matchesPool = resolvedFilterIds.has(call.model)
                    || Boolean(call.responseModel && resolvedFilterIds.has(call.responseModel))
                    || Boolean(resolvedCallId && resolvedFilterIds.has(resolvedCallId));
                if (!matchesPool && targetSharedPools.size > 0) {
                    for (const candidate of [call.model, call.responseModel, call.modelDisplay]) {
                        if (!candidate) { continue; }
                        if (targetSharedPools.has(getQuotaPoolKey(candidate))) {
                            matchesPool = true;
                            break;
                        }
                    }
                }
                if (!matchesPool) {
                    const callDisplay = normalizeModelDisplayName(call.modelDisplay || call.model) || call.responseModel || call.model;
                    const callDisplayLower = callDisplay.toLowerCase();
                    matchesPool = !isRawModelId(callDisplayLower) && filterLabels.some(itemLabel =>
                        !isRawModelId(itemLabel)
                        && (callDisplayLower.includes(itemLabel) || itemLabel.includes(callDisplayLower)),
                    );
                }
                if (!matchesPool) { continue; }
                
                // Check if this call is already archived
                const archKey = buildGMArchiveKey(call);
                const callFp = computeGMCallFingerprint(call);
                const legacyExecArchived = Boolean(call.executionId)
                    && extractValidStepAnchor(call.stepIndices) === null
                    && this.#archivedCallIds.has(call.executionId);
                if (!this.#archivedCallIds.has(callFp) && !this.#archivedCallIds.has(archKey) && !legacyExecArchived) {
                    return false; // Found an un-archived call → pool NOT fully archived
                }
            }
        }
        return true; // All calls are archived (or no calls exist)
    }

    reset(): void {
        // Record call baselines: hydrated conversations (`conv.hydrated === true || conv.calls.length > 0`)
        // use their current live call count so a pre-rewind `lifetimeCalls` high-water mark or empty
        // rewind (`calls.length === 0`) never retains stale `_callBaselines` (#9 / #39.19);
        // `lifetimeCalls` is ONLY consulted for unhydrated stripped stubs (`!isHydrated`).
        for (const [id, conv] of this._cache) {
            const isHydrated = conv.hydrated === true || conv.calls.length > 0;
            const effectiveCallCount = isHydrated
                ? conv.calls.length
                : (conv.lifetimeCalls ?? 0);
            if (effectiveCallCount > 0) {
                this._callBaselines.set(conv.cascadeId, effectiveCallCount);
            } else if (isHydrated) {
                this._callBaselines.delete(conv.cascadeId);
            }
            this._cache.set(id, {
                ...conv,
                calls: [],
                hydrated: false,
                lifetimeCalls: effectiveCallCount,
                coveredSteps: 0,
                coverageRate: 0,
                checkpointSummaries: conv.checkpointSummaries || [],
            });
        }
        this.#archivedCallIds.clear();
        this.#archivedModelCutoffs.clear();
        this._archivedAccountModelCutoffs.clear();
        this.#exactArchivedAccountModels.clear();
        this.#callAccountMap.clear();
        this._ledgerPositions.clear();
        this.#ledgerCallIdentities.clear();
        this.#ledgerAcknowledgedIds.clear();
        this.#pendingRevertedCascadeIds.clear();
        this.#persistedToolCounts = {};
        this.#persistedToolCountsByConv = {};
        this.#persistedRecentErrors = [];
        this.#persistedRetryErrorCodes = {};
        this.#persistedRetryErrorCodesByAccount = {};
        this.#persistedRecentErrorsByAccount = {};
        // Note: _persistedUniqueErrorsByAccount is NOT cleared here — unique error
        // catalog is permanent, recording all error kinds ever encountered (never reset).
        // Note: _persistedToolCatalogByAccount is NOT cleared here — tool catalog
        // is permanent and accumulates across all days (never reset).
        this._lastSummary = null;
        this.#lastFetchedAt = '';
        this.#settledIdle.clear();
        this.#enrichedSnapshots.clear();
        this.#errorBackoffByCascade.clear();
    }

    /**
     * Nuclear reset — clears all internal state and starts counting from zero.
     * Next fetchAll() will baseline all existing API data, so only truly new
     * calls (made after this reset) are counted.
     */
    fullReset(): void {
        this._cache.clear();
        this._callBaselines.clear();
        this.#pendingStartupBaselines.clear();
        this.#postStartupPendingMembers.clear();
        this.#postReloadDiscoveredMembers.clear();
        this.#archivedCallIds.clear();
        this.#archivedModelCutoffs.clear();
        this._archivedAccountModelCutoffs.clear();
        this.#exactArchivedAccountModels.clear();
        this.#callAccountMap.clear();
        this._ledgerPositions.clear();
        this.#ledgerCallIdentities.clear();
        this.#ledgerAcknowledgedIds.clear();
        this.#pendingRevertedCascadeIds.clear();
        this.#persistedToolCounts = {};
        this.#persistedToolCountsByConv = {};
        this.#persistedRecentErrors = [];
        this.#persistedRetryErrorCodes = {};
        this.#persistedRetryErrorCodesByAccount = {};
        this.#persistedRecentErrorsByAccount = {};
        this.#persistedUniqueErrorsByAccount = {};
        this.#persistedToolCatalogByAccount = {};
        this._lastSummary = null;
        this.#lastFetchedAt = '';
        this._lastRunningStatus.clear();
        this.#settledIdle.clear();
        this.#enrichedSnapshots.clear();
        this.#errorBackoffByCascade.clear();
        this.#needsBaselineInit = true;
    }

    /**
     * Clear only the tool catalog — removes all persisted tool inventory entries.
     * Does NOT affect tool call counts (ranking) or any other tracking data.
     * Use this to clean up stale tools that are no longer in use.
     */
    clearToolCatalog(): void {
        this.#persistedToolCatalogByAccount = {};
        // Patch the cached summary's toolCatalog to empty instead of nulling _lastSummary.
        // Nulling would force serialize() → _buildSummary() → repopulate from cached calls,
        // instantly undoing the clear. Patching preserves the summary for serialize()
        // while showing an empty catalog immediately. The next poll cycle's _buildSummary()
        // will rebuild from active calls only (persisted is now empty, so historical tools
        // that are no longer in the cache won't come back).
        if (this._lastSummary) {
            this._lastSummary = { ...this._lastSummary, toolCatalog: [] };
        }
    }

    /**
     * One-time repair path for persisted detailed summaries that still contain
     * calls from quota cycles already archived by the quota tracker.
     */
    repairSummaryFromQuotaHistory(
        detailedSummary: GMSummary | null | undefined,
        history: QuotaSession[],
        configs: ModelConfig[],
    ): GMSummary | null {
        if (!detailedSummary || history.length === 0) {
            return detailedSummary || null;
        }

        const labelToModelId = new Map<string, string>();
        for (const config of configs) {
            labelToModelId.set(config.label, config.model);
        }

        const contaminatedCutoffByModelId = new Map<string, number>();
        for (const session of history) {
            if (!session.endTime || !session.poolModels || session.poolModels.length === 0) { continue; }
            const endMs = Date.parse(session.endTime);
            if (Number.isNaN(endMs)) { continue; }
            const config = configs.find(item => item.model === session.modelId);
            const actualPoolKey = getQuotaPoolKey(session.modelId, config?.quotaInfo?.resetTime);
            const actualPoolModelIds = new Set(
                configs
                    .filter(item => getQuotaPoolKey(item.model, item.quotaInfo?.resetTime) === actualPoolKey)
                    .map(item => item.model),
            );

            for (const label of session.poolModels) {
                const modelId = labelToModelId.get(label);
                if (!modelId || actualPoolModelIds.has(modelId)) { continue; }
                const prev = contaminatedCutoffByModelId.get(modelId) || 0;
                if (endMs > prev) {
                    contaminatedCutoffByModelId.set(modelId, endMs);
                }
            }
        }
        if (contaminatedCutoffByModelId.size === 0) {
            return detailedSummary;
        }

        const removedIds = new Set<string>();
        const keptConversations: GMConversationData[] = [];
        for (const conversation of detailedSummary.conversations) {
            const keptCalls = conversation.calls.filter(call => {
                const poolEndMs = contaminatedCutoffByModelId.get(call.model) || 0;
                const createdMs = Date.parse(call.createdAt || '');
                const shouldArchive = poolEndMs > 0 && !Number.isNaN(createdMs) && createdMs <= poolEndMs;
                if (shouldArchive) {
                    removedIds.add(computeGMCallFingerprint(call));
                    removedIds.add(buildGMArchiveKey(call));
                }
                return !shouldArchive;
            });
            if (keptCalls.length > 0) {
                keptConversations.push({
                    ...conversation,
                    calls: keptCalls,
                });
            }
        }

        if (removedIds.size === 0) {
            return detailedSummary;
        }

        for (const id of removedIds) {
            this.#archivedCallIds.add(id);
        }

        const rebuilt = buildSummaryFromConversations(keptConversations, detailedSummary.fetchedAt);
        this._lastSummary = rebuilt ? normalizeGMSummary(rebuilt) : null;
        return rebuilt;
    }

    // ─── Serialization ───────────────────────────────────────────────────

    /**
     * Return the last computed summary without re-computing.
     * Used on startup to instantly display persisted data.
     */
    getCachedSummary(): GMSummary | null {
        if (!this._lastSummary) { return null; }
        this._lastSummary = normalizeGMSummary(this._lastSummary);
        return this._lastSummary;
    }

    /** Full current-cycle summary for UI persistence (retains per-call data). */
    getDetailedSummary(mode?: 'readonly'): GMSummary | null {
        // _lastSummary holds the full cross-account snapshot; rebuild if null.
        const summary = normalizeGMSummary(this._lastSummary || this._buildSummary(true, true));
        // Keep a normalized copy even on read-only reads. Later in-place
        // updates to the live call must still advance the poll timestamp.
        this._lastSummary = summary;
        return cloneSummary(summary, mode);
    }

    /**
     * Full summary with ALL accounts' calls included in totals (no account filtering).
     * Used by DailyStore archival to ensure cross-account data is preserved in calendar.
     * Unlike getDetailedSummary(), this always rebuilds from cache (not cached).
     */
    getFullSummary(mode?: 'readonly'): GMSummary | null {
        // After restore (before first fetchAll), calls[] is empty — use persisted snapshot
        if (!this._hasFetchedCalls && this._lastSummary) {
            const cached = normalizeGMSummary(this._lastSummary);
            return mode === 'readonly' ? cloneSummary(cached, mode) : cached;
        }
        const summary = normalizeGMSummary(this._buildSummary(true));
        if (!summary) { return null; }
        return cloneSummary(summary, mode);
    }

    /** Full cross-account summary for UI tabs only. Never replays persisted snapshots as live data. */
    getUiFullSummary(mode?: 'readonly'): GMSummary | null {
        if (!this._hasFetchedCalls) { return null; }
        return this.getFullSummary(mode);
    }

    /**
     * Full summary for midnight archival — includes ALL calls from this cycle:
     * both "pending archive" (already baselined by quota resets) and still-active calls.
     * Skips both account filtering and archival filtering so DailyStore receives
     * the true complete picture of the day's usage.
     */
    getArchivalSummary(mode?: 'readonly'): GMSummary | null {
        // After restore (before first fetchAll), calls[] is empty — use persisted snapshot
        // to avoid archiving totalCalls=0 which would lose the day's data.
        if (!this._hasFetchedCalls && this._lastSummary) {
            const cached = normalizeGMSummary(this._lastSummary);
            return mode === 'readonly' ? cloneSummary(cached, mode) : cached;
        }
        const summary = normalizeGMSummary(this._buildSummary(true, true));
        if (!summary) { return null; }
        return cloneSummary(summary, mode);
    }

    /** Read member histories for session costs, including calls before a quota reset. */
    getGroupCostConversations(memberIds: readonly string[]): Pick<GMConversationData, 'cascadeId' | 'calls'>[] {
        const conversations: Pick<GMConversationData, 'cascadeId' | 'calls'>[] = [];
        for (const cascadeId of new Set(memberIds)) {
            const conversation = this._cache.get(cascadeId);
            if (!conversation) { continue; }
            const calls = this.#currentAccountEmail
                ? conversation.calls.filter(call => !call.accountEmail || call.accountEmail === this.#currentAccountEmail)
                : conversation.calls;
            conversations.push({ cascadeId, calls });
        }
        return conversations;
    }

    getUnmeasuredMemberIds(ids: readonly string[]): string[] {
        return ids.filter(id => !this._cache.get(id)?.calls.length);
    }

    /** Raw conversation cache for monitor persistence (ignores quota-cycle filtering). */
    getAllConversationData(mode?: 'readonly'): GMConversationData[] {
        return [...this._cache.values()]
            .map(mode === 'readonly' ? cloneReadOnlyConversationData : cloneConversationData)
            .sort((a, b) => b.totalSteps - a.totalSteps);
    }

    /** Replace the cached summary used for UI restore / dev snapshot rollback. */
    setDetailedSummary(summary: GMSummary | null): void {
        this._lastSummary = summary ? normalizeGMSummary(summary) : null;
        this.#lastFetchedAt = this._lastSummary?.fetchedAt || '';
    }

    /** Export state for globalState persistence */
    serialize(): GMTrackerState {
        this.#purgeUnusableArchiveCutoffs();
        const baselines: Record<string, number> = {};
        for (const [id, conv] of this._cache) {
            baselines[id] = conv.totalSteps;
        }
        // Persist call baselines for cycle isolation across extension restarts
        const callBaselines: Record<string, number> = {};
        for (const [id, count] of this._callBaselines) {
            callBaselines[id] = count;
        }
        // Strip calls[] from conversations to keep globalState small.
        // calls will be re-fetched from API on next fetchAll().
        // _lastSummary already holds the full cross-account summary (set by fetchAll).
        // Fall back to a full rebuild only if it's somehow null.
        const raw = normalizeGMSummary(this._lastSummary || this._buildSummary(true, true));
        this._lastSummary = raw;
        const slim = slimSummaryForPersistence({
            ...raw,
            conversations: raw.conversations.map(c => ({
                ...c, calls: [],
            })),
        });
        const state: GMTrackerState = {
            version: 1, summary: slim, baselines, callBaselines,
            ...(this.#needsBaselineInit ? { needsStartupBaseline: true } : {}),
            ...(this.#pendingStartupBaselines.size ? { pendingStartupBaselines: [...this.#pendingStartupBaselines] } : {}),
            archivedCallIds: this.#archivedCallIds.size > 0 ? [...this.#archivedCallIds] : undefined,
            archivedModelCutoffs: this.#archivedModelCutoffs.size > 0 ? Object.fromEntries(this.#archivedModelCutoffs) : undefined,
            currentAccountEmail: this.#currentAccountEmail || undefined,
            ...(this.#hasSwitchedAccount ? { hasSwitchedAccount: true } : {}),
            ...(this.#accountSwitchedAtMs > 0 ? { accountSwitchedAtMs: this.#accountSwitchedAtMs } : {}),
            callAccountMap: this.#callAccountMap.size > 0 ? Object.fromEntries(this.#callAccountMap) : undefined,
            archivedAccountModelCutoffs: this._archivedAccountModelCutoffs.size > 0 ? Object.fromEntries(this._archivedAccountModelCutoffs) : undefined,
            exactArchivedAccountModels: this.#exactArchivedAccountModels.size > 0 ? [...this.#exactArchivedAccountModels] : undefined,
            persistedToolCallCounts: Object.keys(this.#persistedToolCounts).length > 0 ? this.#persistedToolCounts : undefined,
            persistedToolCallCountsByConv: Object.keys(this.#persistedToolCountsByConv).length > 0 ? this.#persistedToolCountsByConv : undefined,
            persistedRecentErrors: this.#persistedRecentErrors.length > 0 ? this.#persistedRecentErrors : undefined,
            persistedRetryErrorCodes: Object.keys(this.#persistedRetryErrorCodes).length > 0 ? this.#persistedRetryErrorCodes : undefined,
            persistedRetryErrorCodesByAccount: Object.keys(this.#persistedRetryErrorCodesByAccount).length > 0 ? this.#persistedRetryErrorCodesByAccount : undefined,
            persistedRecentErrorsByAccount: Object.keys(this.#persistedRecentErrorsByAccount).length > 0 ? this.#persistedRecentErrorsByAccount : undefined,
            persistedUniqueErrorsByAccount: Object.keys(this.#persistedUniqueErrorsByAccount).length > 0 ? this.#persistedUniqueErrorsByAccount : undefined,
            persistedToolCatalogByAccount: Object.keys(this.#persistedToolCatalogByAccount).length > 0 ? Object.fromEntries(Object.entries(this.#persistedToolCatalogByAccount).map(([owner, catalog]) => [owner, Object.fromEntries(Object.entries(catalog).map(([name, {firstSeen}]) => [name, {firstSeen}]))])) : undefined,
            ledgerPositions: this._ledgerPositions.size > 0 ? Object.fromEntries(this._ledgerPositions) : undefined,
            ledgerCallIdentities: this.#ledgerCallIdentities.size > 0
                ? Object.fromEntries(
                    [...this.#ledgerCallIdentities.entries()].map(([cid, list]) => [
                        cid,
                        Array.from(list, item => (typeof item === 'string' ? item : '')),
                    ]),
                )
                : undefined,
        };
        return { ...state, ...scrubErrorState(state) };
    }

    /** Restore from persisted state. Cache is empty — API will backfill. */
    static restore(data: GMTrackerState, options?: { now?: () => number }): GMTracker {
        const tracker = new GMTracker(options);
        if (!data || data.version !== 1) { return tracker; }
        tracker.#wasRestored = true;

        tracker.#needsBaselineInit = data.needsStartupBaseline === true;
        if (Array.isArray(data.pendingStartupBaselines)) {
            tracker.#pendingStartupBaselines = new Set(data.pendingStartupBaselines.filter(id => typeof id === 'string' && id));
        }
        tracker._hasFetchedCalls = false;    // calls[] stripped — don't rebuild from empty cache
        tracker._lastSummary = normalizeGMSummary(data.summary);
        tracker.#lastFetchedAt = tracker._lastSummary.fetchedAt || '';

        // Seed baseline stubs so fetchAll() skips unchanged IDLE conversations
        const saved = new Map<string, GMConversationData>();
        for (const conv of tracker._lastSummary.conversations) {
            if (!saved.has(conv.cascadeId)) { saved.set(conv.cascadeId, conv); }
        }
        for (const [id, stepCount] of Object.entries(data.baselines)) {
            const savedConv = saved.get(id);
            tracker._cache.set(id, {
                cascadeId: id,
                title: savedConv?.title || '',
                totalSteps: stepCount,
                calls: savedConv?.calls ? [...savedConv.calls] : [],
                lifetimeCalls: savedConv?.lifetimeCalls ?? 0,
                hydrated: Boolean(savedConv?.calls && savedConv.calls.length > 0),
                coveredSteps: savedConv?.coveredSteps ?? 0,
                coverageRate: savedConv?.coverageRate ?? 0,
                checkpointSummaries: savedConv?.checkpointSummaries || [],
                systemContextItems: savedConv?.systemContextItems || [],
            });
        }

        // Restore call baselines for cycle isolation
        if (data.callBaselines) {
            for (const [id, count] of Object.entries(data.callBaselines)) {
                tracker._callBaselines.set(id, count);
            }
        } else {
            // Migrating from pre-callBaselines version: no cycle boundary info.
            tracker.#needsBaselineInit = true;
        }

        // Restore archived call IDs from per-pool resets
        if (Array.isArray(data.archivedCallIds)) {
            for (const id of data.archivedCallIds) {
                tracker.#archivedCallIds.add(id);
            }
        }
        // Restore model-level cutoff timestamps (legacy v1.14.0 – v1.15.x)
        // MIGRATION: skip if the new per-account-model cutoffs are present.
        // The old global cutoffs were NOT account-scoped and caused cross-account
        // contamination — one account's baseline would hide other accounts' calls.
        if (!data.archivedAccountModelCutoffs) {
            if (data.archivedModelCutoffs && typeof data.archivedModelCutoffs === 'object') {
                for (const [id, cutoff] of Object.entries(data.archivedModelCutoffs)) {
                    if (typeof cutoff === 'string') {
                        tracker.#archivedModelCutoffs.set(id, cutoff);
                    }
                }
            }
        }
        // else: archivedAccountModelCutoffs supersedes archivedModelCutoffs — don't load legacy data

        // Restore current account email
        if (typeof (data as any).currentAccountEmail === 'string') {
            tracker.#currentAccountEmail = (data as any).currentAccountEmail;
        }

        // Restore executionId → accountEmail map
        if (data.callAccountMap && typeof data.callAccountMap === 'object') {
            for (const [execId, email] of Object.entries(data.callAccountMap)) {
                if (typeof email === 'string') {
                    tracker.#callAccountMap.set(execId, email);
                }
            }
        }
        if (data.hasSwitchedAccount === true) {
            tracker.#hasSwitchedAccount = true;
        }
        if (typeof data.accountSwitchedAtMs === 'number' && Number.isFinite(data.accountSwitchedAtMs) && data.accountSwitchedAtMs > 0) {
            tracker.#accountSwitchedAtMs = data.accountSwitchedAtMs;
        }
        if (tracker.#currentAccountEmail) {
            const curNorm = tracker.#currentAccountEmail.trim().toLowerCase();
            for (const mapped of tracker.#callAccountMap.values()) {
                if (mapped && mapped.trim().toLowerCase() !== curNorm) {
                    tracker.#hasSwitchedAccount = true;
                    break;
                }
            }
        }

        // Restore per-account+model cutoffs (added v1.16.0)
        if (data.archivedAccountModelCutoffs && typeof data.archivedAccountModelCutoffs === 'object') {
            for (const [key, cutoff] of Object.entries(data.archivedAccountModelCutoffs)) {
                if (typeof cutoff === 'string' && isUsableArchiveCutoff(cutoff)) {
                    tracker._archivedAccountModelCutoffs.set(key, cutoff);
                }
            }
        }
        if (Array.isArray(data.exactArchivedAccountModels)) {
            for (const key of data.exactArchivedAccountModels) {
                if (typeof key === 'string' && key.length > 0) {
                    tracker.#exactArchivedAccountModels.add(key);
                }
            }
        }
        // Restore persisted tool call counts (added v1.17.0)
        if (data.persistedToolCallCounts && typeof data.persistedToolCallCounts === 'object') {
            tracker.#persistedToolCounts = { ...data.persistedToolCallCounts };
        }
        if (data.persistedToolCallCountsByConv && typeof data.persistedToolCallCountsByConv === 'object') {
            tracker.#persistedToolCountsByConv = JSON.parse(JSON.stringify(data.persistedToolCallCountsByConv));
        }
        // Restore persisted error data (added v1.17.1)
        if (Array.isArray(data.persistedRecentErrors)) {
            tracker.#persistedRecentErrors = [...data.persistedRecentErrors];
        }
        if (data.persistedRetryErrorCodes && typeof data.persistedRetryErrorCodes === 'object') {
            tracker.#persistedRetryErrorCodes = { ...data.persistedRetryErrorCodes };
        }
        // Restore per-account error data (added v1.17.2)
        if (data.persistedRetryErrorCodesByAccount && typeof data.persistedRetryErrorCodesByAccount === 'object') {
            tracker.#persistedRetryErrorCodesByAccount = JSON.parse(JSON.stringify(data.persistedRetryErrorCodesByAccount));
        }
        if (data.persistedRecentErrorsByAccount && typeof data.persistedRecentErrorsByAccount === 'object') {
            tracker.#persistedRecentErrorsByAccount = JSON.parse(JSON.stringify(data.persistedRecentErrorsByAccount));
        }
        // Migration: if legacy global error data exists but no per-account data,
        // attribute it to the current account (if known)
        if (Object.keys(tracker.#persistedRetryErrorCodesByAccount).length === 0
            && Object.keys(tracker.#persistedRetryErrorCodes).length > 0
            && tracker.#currentAccountEmail) {
            tracker.#persistedRetryErrorCodesByAccount[tracker.#currentAccountEmail] = { ...tracker.#persistedRetryErrorCodes };
        }
        if (Object.keys(tracker.#persistedRecentErrorsByAccount).length === 0
            && tracker.#persistedRecentErrors.length > 0
            && tracker.#currentAccountEmail) {
            tracker.#persistedRecentErrorsByAccount[tracker.#currentAccountEmail] = [...tracker.#persistedRecentErrors];
        }
        // Restore per-account unique errors (added v1.17.x)
        if (data.persistedUniqueErrorsByAccount && typeof data.persistedUniqueErrorsByAccount === 'object') {
            tracker.#persistedUniqueErrorsByAccount = JSON.parse(JSON.stringify(data.persistedUniqueErrorsByAccount));
        }
        // Restore per-account tool catalog (added v1.17.x)
        if (data.persistedToolCatalogByAccount && typeof data.persistedToolCatalogByAccount === 'object') {
            tracker.#persistedToolCatalogByAccount = JSON.parse(JSON.stringify(data.persistedToolCatalogByAccount));
        }
        // Restore DailyLedger positions (added v1.18.0)
        if (data.ledgerPositions && typeof data.ledgerPositions === 'object') {
            for (const [id, pos] of Object.entries(data.ledgerPositions)) {
                if (typeof pos === 'number') {
                    tracker._ledgerPositions.set(id, pos);
                }
            }
        }
        if (data.ledgerCallIdentities && typeof data.ledgerCallIdentities === 'object') {
            for (const [id, identities] of Object.entries(data.ledgerCallIdentities)) {
                if (Array.isArray(identities)) {
                    // Preserve positional alignment across sparse holes (serialized as '' or null).
                    // Upgrade migration (v1.18.3 -> v1.18.4, Issue #89):
                    //   - Pre-baseline slots (`0 .. baseline-1`) stay intact so pre-cycle history never rescans.
                    //   - Post-baseline bare `exec:<id>` slots keep only their FIRST occurrence (Call #1 that
                    //     was already recorded in v1.18.3) while clearing duplicate occurrences (`#2..N` that
                    //     were dropped as false duplicates) and clamping `_ledgerPositions[id]` down so today's
                    //     buried multi-step calls recover automatically on reload.
                    //   - Bare `exec:<id>` strings are NEVER added to `_ledgerAcknowledgedIds`.
                    const aligned = identities.map(item => (typeof item === 'string' ? item : ''));
                    const baseline = tracker._callBaselines.get(id) || 0;
                    const seenLegacyAny = new Set<string>();
                    let hasPostBaselineLegacy = false;
                    let firstClearedPostBaselineIdx = -1;
                    const ackSet = new LedgerAcknowledgements();
                    for (let idx = 0; idx < aligned.length; idx++) {
                        const ident = aligned[idx];
                        if (!ident) { continue; }
                        if (isLegacyExecOnlyIdentity(ident)) {
                            if (idx < baseline) {
                                // Pre-baseline slots stay intact, AND mark `ident` as already seen so a
                                // baseline-straddling multi-step turn clears post-baseline duplicate `exec:<id>` (#8c)!
                                seenLegacyAny.add(ident);
                            } else {
                                hasPostBaselineLegacy = true;
                                if (seenLegacyAny.has(ident)) {
                                    aligned[idx] = '';
                                    if (firstClearedPostBaselineIdx < 0) {
                                        firstClearedPostBaselineIdx = idx;
                                    }
                                } else {
                                    seenLegacyAny.add(ident);
                                }
                            }
                        } else {
                            ackSet.add(ident);
                        }
                    }
                    tracker.#ledgerCallIdentities.set(id, aligned);
                    if (!ackSet.empty) {
                        tracker.#ledgerAcknowledgedIds.set(id, ackSet);
                    }
                    const existingPos = tracker._ledgerPositions.get(id);
                    if (typeof existingPos === 'number') {
                        let clampedPos = existingPos;
                        if (firstClearedPostBaselineIdx >= 0 && clampedPos > firstClearedPostBaselineIdx) {
                            clampedPos = Math.max(baseline, firstClearedPostBaselineIdx);
                        } else if (hasPostBaselineLegacy && clampedPos > aligned.length) {
                            clampedPos = Math.max(baseline, aligned.length);
                        }
                        if (clampedPos !== existingPos) {
                            tracker._ledgerPositions.set(id, clampedPos);
                        }
                    }
                }
            }
        }

        return tracker;
    }

    rebindRestoredAccount(ownerId: string, email: string): void {
        if (!isHashedAccountId(ownerId) || !email || ownerId === email) { return; }
        if (this.#currentAccountEmail === ownerId) { this.#currentAccountEmail = email; }
        for (const [callKey, owner] of this.#callAccountMap) {
            if (owner === ownerId) { this.#callAccountMap.set(callKey, email); }
        }
        const rebindCalls = (conversation: GMConversationData) => {
            for (const call of conversation.calls) {
                if (call.accountEmail === ownerId) { call.accountEmail = email; }
            }
        };
        this._cache.forEach(rebindCalls);
        this._lastSummary?.conversations.forEach(rebindCalls);
        const prefix = `${ownerId}|`;
        for (const [key, cutoff] of this._archivedAccountModelCutoffs) {
            if (!key.startsWith(prefix)) { continue; }
            const target = email + key.slice(ownerId.length);
            const current = this._archivedAccountModelCutoffs.get(target);
            if (!current || Date.parse(cutoff) > Date.parse(current)) {
                this._archivedAccountModelCutoffs.set(target, cutoff);
            }
            this._archivedAccountModelCutoffs.delete(key);
        }
        for (const key of this.#exactArchivedAccountModels) {
            if (key.startsWith(prefix)) {
                this.#exactArchivedAccountModels.add(email + key.slice(ownerId.length));
                this.#exactArchivedAccountModels.delete(key);
            }
        }
        for (const records of [this.#persistedRetryErrorCodesByAccount, this.#persistedRecentErrorsByAccount,
            this.#persistedUniqueErrorsByAccount, this.#persistedToolCatalogByAccount]) {
            if (Object.hasOwn(records, ownerId) && !Object.hasOwn(records, email)) {
                records[email] = records[ownerId];
                delete records[ownerId];
            }
        }
    }

    /** Set the current account email. New calls will be tagged with this. */
    setCurrentAccount(email: string, switchedAtMs?: number): void {
        const prevNorm = this.#currentAccountEmail.trim().toLowerCase();
        const nextNorm = (email || '').trim().toLowerCase();
        let hasDifferentMapped = false;
        if (nextNorm) {
            for (const mapped of this.#callAccountMap.values()) {
                if (mapped && mapped.trim().toLowerCase() !== nextNorm) {
                    hasDifferentMapped = true;
                    break;
                }
            }
        }
        if (nextNorm && ((prevNorm && prevNorm !== nextNorm) || (!prevNorm && hasDifferentMapped))) {
            this.#hasSwitchedAccount = true;
            this.#accountSwitchedAtMs = typeof switchedAtMs === 'number' && Number.isFinite(switchedAtMs)
                ? switchedAtMs
                : this.#now();
            const stepSnapshot = new Map<string, number>();
            for (const [cid, conv] of this._cache) {
                stepSnapshot.set(cid, conv.totalSteps);
            }
            this.#preSwitchStepCounts = stepSnapshot;
            this.#runningUnderCurrentAccount.clear();
            this.#postStartupPendingMembers.clear();
            this.#postReloadDiscoveredMembers.clear();
        }
        this.#currentAccountEmail = email;
    }

    /** Get the current account email. */
    getCurrentAccount(): string {
        return this.#currentAccountEmail;
    }

    /** Account-filtered and archive-filtered summary for active UI display. */
    getUiSummary(mode?: 'readonly'): GMSummary | null {
        // UI must wait for live GM hydration instead of replaying persisted snapshots.
        if (!this._hasFetchedCalls) { return null; }
        const summary = normalizeGMSummary(this._buildSummary(false, false));
        if (!summary) { return null; }
        return cloneSummary(summary, mode);
    }
}

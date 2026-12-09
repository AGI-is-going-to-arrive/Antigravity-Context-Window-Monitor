// ─── Streaming Transcript JSONL Scanner, Rewind/Compaction & Lineage Demux ───
// Pure Node.js built-ins only (`node:fs`, `node:path`, `node:crypto`, `node:string_decoder`).
//
// Enforces:
// - Unified 16 MiB/tick streaming UTF-8 StringDecoder JSONL lexer (64 KiB chunks)
// - 20 MB max single-line cap with resumable multi-tick lexer state (zero mid-line deadlock)
// - >16 MiB Head (256 KiB) + Tail (15.75 MiB) windowing -> multi-tick backfill to 'complete'
// - Append-safe { dev, ino, headHash16 } identity & non-advancing partial-EOF cursor
// - JSON nesting depth <= 64 & zero SyntaxError.message raw-snippet leakage
// - <= 256 distinct tool names per conversation (+ overflow counters)
// - D07 single CHECKPOINT completion normalizer (index-0 marked, veto false, 10*post <= 7*pre)
// - O(n) branch rewind with forkStepIndex floor & equal-step PLANNER_RESPONSE retry preservation
// - Ambiguity-abstaining multi-stream demultiplexer & proven-prefix call fingerprint multiplicity

import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import * as path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { resolveModelId } from '../models';

// ─── Constants ───────────────────────────────────────────────────────────────

export const TRANSCRIPT_CHUNK_BYTES = 64 * 1024;                  // 64 KiB
export const MAX_TRANSCRIPT_BYTES_PER_TICK = 16 * 1024 * 1024;    // 16 MiB unified per-tick budget
export const TRANSCRIPT_HEAD_WINDOW_BYTES = 256 * 1024;           // 256 KiB head window
export const TRANSCRIPT_INITIAL_TAIL_BYTES = MAX_TRANSCRIPT_BYTES_PER_TICK - TRANSCRIPT_HEAD_WINDOW_BYTES; // 15.75 MiB
export const MAX_TRANSCRIPT_LINE_BYTES = 20 * 1024 * 1024;        // 20 MB max single-line payload
export const MAX_JSON_NESTING_DEPTH = 64;
export const MAX_DISTINCT_TOOLS_PER_CONVERSATION = 256;
const HEAD_HASH_SAMPLE_BYTES = 4096;

// ─── Types ───────────────────────────────────────────────────────────────────

export type TranscriptCoverage = 'complete' | 'head_tail_windowed' | 'unavailable';

export interface TranscriptFileIdentity {
    dev: number;
    ino: number;
    size: number;
    mtimeMs: number;
    headHash16: string;
}

export interface TranscriptEventUsage {
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    responseTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    totalPromptTokens: number;
}

export interface TranscriptMediaSummary {
    mediaCount: number;
    mimeTypes: string[];
}

export interface TranscriptEventSummary {
    lineNumber: number;
    byteOffset: number;
    byteLength: number;
    stepIndex: number;
    type: string;
    status?: string;
    timestamp?: string;
    executionId?: string;
    cascadeId?: string;
    trajectoryId?: string;
    model?: string;
    asciiBytes: number;
    nonAsciiUtf8Bytes: number;
    estimatedTokens: number;
    toolNames: string[];
    toolArgsTokens: number;
    toolOutputTokens: number;
    thinkingTextTokens: number;
    assistantTextTokens: number;
    userTextTokens: number;
    systemTextTokens: number;
    media?: TranscriptMediaSummary;
    usage?: TranscriptEventUsage;
    forkStepIndex?: number;
    /** Normalized checkpoint metadata (never retains raw prompt text). */
    checkpoint?: {
        completed?: boolean;
        isCompactionCompleted?: boolean;
        intentOnly?: boolean;
        checkpointIntentOnly?: boolean;
        preTokens: number | null;
        postTokens: number | null;
        summaryTokens: number;
    };
}

export interface ResumableLexerState {
    /** Byte offset in file where the in-progress line began. */
    lineStartOffset: number;
    /** Byte offset in file up to which bytes of this line have already been read. */
    nextReadOffset: number;
    /** Total raw bytes accumulated so far for this line. */
    accumulatedBytes: number;
    /** Accumulated decoded UTF-8 prefix when <= MAX_TRANSCRIPT_LINE_BYTES; empty when skipping oversize. */
    textPrefix: string;
    /** True when accumulatedBytes exceeded MAX_TRANSCRIPT_LINE_BYTES (discarding until next LF). */
    skippingOversize: boolean;
    /** Base64-encoded pending incomplete multi-byte UTF-8 tail (0..3 bytes) across chunk/tick boundaries. */
    pendingUtf8Base64: string;
}

export interface TranscriptGapRange {
    startOffset: number;
    endOffset: number;
}

export interface TranscriptScanCursor {
    identity: TranscriptFileIdentity;
    /** Highest contiguous or tail-end committed EOF offset (stops at last complete newline). */
    committedEofOffset: number;
    /** Remaining unparsed middle gap when `transcriptCoverage === 'head_tail_windowed'`. */
    gapRange: TranscriptGapRange | null;
    /** Resumable mid-line state when a 16..20 MB single line spans across two ticks. */
    resumableLexerState: ResumableLexerState | null;
    transcriptCoverage: TranscriptCoverage;
    events: TranscriptEventSummary[];
    toolCounts: Record<string, number>;
    overflowDistinctTools: number;
    overflowToolCallCount: number;
    malformedLineCount: number;
    oversizeSkippedLineCount: number;
    forkStepIndex: number | null;
    turn1RawPromptTokens: number | null;
    resetCount: number;
}

export interface ScanTranscriptOptions {
    transcriptPath: string;
    /** Optional containment root (`realpathSync` checked; throws `ERR_PATH_TRAVERSAL` on escape). */
    brainRoot?: string;
    previousCursor?: TranscriptScanCursor | null;
    maxBytesPerTick?: number;
    maxLineBytes?: number;
}

export interface TranscriptArchivedBranch {
    reason: 'rewind' | 'retry' | 'user_edit_reset';
    atStepIndex: number;
    events: TranscriptEventSummary[];
}

export interface TranscriptCompactionBoundary {
    eventIndex: number;
    stepIndex: number;
    preTokens: number | null;
    postTokens: number | null;
    savedTokens: number | null;
    timestamp?: string;
}

export interface PartitionedTranscriptBranches {
    activeEvents: TranscriptEventSummary[];
    /** Active events strictly from the latest completed compaction checkpoint onward. */
    postCompactionActiveEvents: TranscriptEventSummary[];
    archivedBranches: TranscriptArchivedBranch[];
    compactionBoundaries: TranscriptCompactionBoundary[];
    effectiveForkFloor: number;
    rewindCount: number;
    retryCount: number;
}

export interface StreamCandidateHead {
    streamId: string;
    nextStepIndex: number;
    lastTotalContextTokens?: number | null;
    model?: string;
}

export interface UnlabeledStreamUsageEvent {
    eventId: string;
    streamId?: string;
    cascadeId?: string;
    trajectoryId?: string;
    stepIndex: number;
    uncachedInputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens?: number;
    model?: string;
}

export interface AssignedStreamEvent {
    event: UnlabeledStreamUsageEvent;
    assignedStreamId: string;
    confidence: 'exact_id' | 'matched_tuple' | 'prefix_continuity';
}

export interface UnassignedStreamEvent {
    event: UnlabeledStreamUsageEvent;
    reason: 'ambiguous_unassigned' | 'unmatched_unassigned';
    candidateStreamIds: string[];
}

export interface DemultiplexStreamResult {
    assignedByStream: Record<string, AssignedStreamEvent[]>;
    unassignedStreamEvents: UnassignedStreamEvent[];
}

export interface CallFingerprintInput {
    stepIndex?: number | null;
    executionId?: string | null;
    model?: string | null;
    responseModel?: string | null;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens?: number;
    cacheReadTokens?: number;
    cacheCreationTokens?: number;
}

export interface InheritedCallLineageResult {
    inheritedCallFingerprintCounts: Readonly<Record<string, number>>;
    inheritedPrefixLength: number;
    lineageCompleteness: 'complete' | 'partial';
}

// ─── Containment & Byte Helpers ──────────────────────────────────────────────

export function assertContainedTranscriptPath(transcriptPath: string, brainRoot: string): string {
    const realRoot = realpathSync(brainRoot);
    const realTarget = realpathSync(transcriptPath);
    const rootWithSep = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
    if (realTarget !== realRoot && !realTarget.startsWith(rootWithSep)) {
        const err = new Error('Transcript path escapes permitted brain directory') as Error & { code?: string };
        err.code = 'ERR_PATH_TRAVERSAL';
        throw err;
    }
    return realTarget;
}

export function measureUtf8ByteSplit(text: string): { asciiBytes: number; nonAsciiUtf8Bytes: number; estimatedTokens: number } {
    if (!text) {
        return { asciiBytes: 0, nonAsciiUtf8Bytes: 0, estimatedTokens: 0 };
    }
    let asciiBytes = 0;
    let nonAsciiUtf8Bytes = 0;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code === 0x0d) {
            // Normalize CRLF -> LF so Windows and POSIX produce identical byte/token estimates
            if (i + 1 < text.length && text.charCodeAt(i + 1) === 0x0a) { continue; }
            asciiBytes += 1;
        } else if (code < 0x80) {
            asciiBytes += 1;
        } else if (code < 0x800) {
            nonAsciiUtf8Bytes += 2;
        } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
            const low = text.charCodeAt(i + 1);
            if (low >= 0xdc00 && low <= 0xdfff) {
                nonAsciiUtf8Bytes += 4;
                i += 1;
            } else {
                nonAsciiUtf8Bytes += 3;
            }
        } else {
            nonAsciiUtf8Bytes += 3;
        }
    }
    const estimatedTokens = asciiBytes === 0 && nonAsciiUtf8Bytes === 0
        ? 0
        : Math.ceil(asciiBytes / 3.8 + nonAsciiUtf8Bytes / 1.9);
    return { asciiBytes, nonAsciiUtf8Bytes, estimatedTokens };
}

/**
 * Fast linear JSON nesting depth check (ignores brackets inside quoted JSON strings).
 * Rejects deeply nested adversarial payloads (> 64 levels) before `JSON.parse` can recurse.
 */
export function exceedsJsonNestingDepth(line: string, maxDepth = MAX_JSON_NESTING_DEPTH): boolean {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line.charCodeAt(i);
        if (inString) {
            if (escaped) {
                escaped = false;
            } else if (ch === 0x5c /* \ */) {
                escaped = true;
            } else if (ch === 0x22 /* " */) {
                inString = false;
            }
            continue;
        }
        if (ch === 0x22 /* " */) {
            inString = true;
        } else if (ch === 0x7b /* { */ || ch === 0x5b /* [ */) {
            depth += 1;
            if (depth > maxDepth) { return true; }
        } else if (ch === 0x7d /* } */ || ch === 0x5d /* ] */) {
            if (depth > 0) { depth -= 1; }
        }
    }
    return false;
}

function asObj(v: unknown): Record<string, unknown> | null {
    return v !== null && typeof v === 'object' && !Array.isArray(v)
        ? (v as Record<string, unknown>)
        : null;
}

function asNonNegInt(v: unknown): number | null {
    if (typeof v === 'number') {
        return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
    }
    if (typeof v === 'string') {
        const trimmed = v.trim();
        if (!trimmed) { return null; }
        const n = Number(trimmed);
        return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
    }
    return null;
}

function computeHeadHash16(fd: number, fileSize: number): string {
    const sampleLen = Math.min(HEAD_HASH_SAMPLE_BYTES, Math.max(0, fileSize));
    if (sampleLen === 0) {
        return '0000000000000000';
    }
    const buf = Buffer.allocUnsafe(sampleLen);
    const bytesRead = readSync(fd, buf, 0, sampleLen, 0);
    return createHash('sha256').update(buf.subarray(0, bytesRead)).digest('hex').slice(0, 16);
}

// ─── D07 Single CHECKPOINT Completion Normalizer ─────────────────────────────

export interface CheckpointCompletionCandidate {
    type?: string;
    status?: string;
    completed?: boolean;
    isCompactionCompleted?: boolean;
    intentOnly?: boolean;
    checkpointIntentOnly?: boolean;
    preTokens?: number | null;
    postTokens?: number | null;
    beforeTokens?: number | null;
    afterTokens?: number | null;
    checkpoint?: {
        completed?: boolean;
        isCompactionCompleted?: boolean;
        intentOnly?: boolean;
        checkpointIntentOnly?: boolean;
        preTokens?: number | null;
        postTokens?: number | null;
        beforeTokens?: number | null;
        afterTokens?: number | null;
        [key: string]: unknown;
    } | null;
}

/**
 * D07 Canonical Single `CHECKPOINT` Completion Predicate:
 * - Vetoes `completed: false`, `isCompactionCompleted: false`, `intentOnly: true`, `checkpointIntentOnly: true`,
 *   and explicit non-done step statuses FIRST.
 * - Treats BOTH `completed: true` and `isCompactionCompleted: true` as `isMarkedComplete`.
 * - Index-0 bootstrap (`eventIndex === 0`): accepts `(preTok === null && isMarkedComplete)` or `10 * postTok <= 7 * preTok`.
 * - Mid-stream (`eventIndex > 0`): accepts exact integer cross-multiplied `10 * postTok <= 7 * preTok` (>= 30% drop,
 *   zero IEEE-754 `0.7` drift: accepts `90 -> 63` & `100_000 -> 70_000`, rejects `90 -> 64`) OR
 *   `(isMarkedComplete && preTok === null && postTok !== null && postTok > 0)`.
 */
export function isCompletedCompactionCheckpoint(
    candidate: CheckpointCompletionCandidate,
    eventIndex: number,
): boolean {
    const cp = asObj(candidate.checkpoint);
    const rawType = typeof candidate.type === 'string' ? candidate.type.toUpperCase() : '';
    if (rawType && !rawType.includes('CHECKPOINT')) {
        return false;
    }

    const explicitIncomplete = candidate.completed === false
        || candidate.isCompactionCompleted === false
        || candidate.intentOnly === true
        || candidate.checkpointIntentOnly === true
        || cp?.completed === false
        || cp?.isCompactionCompleted === false
        || cp?.intentOnly === true
        || cp?.checkpointIntentOnly === true;
    if (explicitIncomplete) {
        return false;
    }

    if (typeof candidate.status === 'string' && candidate.status.trim() !== '') {
        const normStatus = candidate.status.trim().toUpperCase();
        if (
            normStatus !== 'CORTEX_STEP_STATUS_DONE'
            && normStatus !== 'COMPLETED'
            && normStatus !== 'DONE'
            && normStatus !== 'STATUS_DONE'
        ) {
            return false;
        }
    }

    const isMarkedComplete = candidate.completed === true
        || candidate.isCompactionCompleted === true
        || cp?.completed === true
        || cp?.isCompactionCompleted === true;

    const rawPre = candidate.preTokens ?? candidate.beforeTokens ?? cp?.preTokens ?? cp?.beforeTokens ?? null;
    const rawPost = candidate.postTokens ?? candidate.afterTokens ?? cp?.postTokens ?? cp?.afterTokens ?? null;
    const preTok = typeof rawPre === 'number' && Number.isFinite(rawPre) && rawPre > 0 ? Math.floor(rawPre) : null;
    const postTok = typeof rawPost === 'number' && Number.isFinite(rawPost) && rawPost >= 0 ? Math.floor(rawPost) : null;

    const has30PctDrop = preTok !== null && postTok !== null && preTok > 0 && (10 * postTok <= 7 * preTok);

    if (eventIndex === 0) {
        return (preTok === null && isMarkedComplete) || has30PctDrop;
    }

    return has30PctDrop || (isMarkedComplete && preTok === null && postTok !== null && postTok > 0);
}

// ─── Event Normalization ─────────────────────────────────────────────────────

function extractEventSummary(
    parsed: Record<string, unknown>,
    lineNumber: number,
    byteOffset: number,
    byteLength: number,
    fallbackStepIndex: number,
): TranscriptEventSummary {
    const rawType = (typeof parsed.type === 'string' && parsed.type.trim())
        || (typeof parsed.eventType === 'string' && parsed.eventType.trim())
        || (typeof parsed.role === 'string' && parsed.role.trim())
        || 'UNKNOWN';
    const upperType = rawType.toUpperCase();
    const meta = asObj(parsed.metadata);
    const stepIdx = asNonNegInt(parsed.stepIndex)
        ?? asNonNegInt(parsed.step)
        ?? asNonNegInt(meta?.stepIndex)
        ?? fallbackStepIndex;

    const forkStepIndex = asNonNegInt(parsed.forkStepIndex) ?? asNonNegInt(meta?.forkStepIndex) ?? undefined;
    const status = typeof parsed.status === 'string' ? parsed.status : undefined;
    const timestamp = (typeof parsed.timestamp === 'string' && parsed.timestamp)
        || (typeof parsed.createdAt === 'string' && parsed.createdAt)
        || (typeof meta?.createdAt === 'string' && meta.createdAt)
        || undefined;
    const executionId = (typeof parsed.executionId === 'string' && parsed.executionId)
        || (typeof meta?.executionId === 'string' && meta.executionId)
        || undefined;
    const cascadeId = (typeof parsed.cascadeId === 'string' && parsed.cascadeId)
        || (typeof parsed.conversationId === 'string' && parsed.conversationId)
        || undefined;
    const trajectoryId = (typeof parsed.trajectoryId === 'string' && parsed.trajectoryId)
        || undefined;

    let asciiBytes = 0;
    let nonAsciiUtf8Bytes = 0;
    let estimatedTokens = 0;
    let userTextTokens = 0;
    let assistantTextTokens = 0;
    let thinkingTextTokens = 0;
    let systemTextTokens = 0;
    let toolArgsTokens = 0;
    let toolOutputTokens = 0;
    const toolNames: string[] = [];
    let media: TranscriptMediaSummary | undefined;

    const addMeasuredText = (text: string, bucket: 'user' | 'assistant' | 'thinking' | 'system' | 'tool_args' | 'tool_out'): void => {
        if (!text) { return; }
        const m = measureUtf8ByteSplit(text);
        asciiBytes += m.asciiBytes;
        nonAsciiUtf8Bytes += m.nonAsciiUtf8Bytes;
        estimatedTokens += m.estimatedTokens;
        if (bucket === 'user') { userTextTokens += m.estimatedTokens; }
        else if (bucket === 'assistant') { assistantTextTokens += m.estimatedTokens; }
        else if (bucket === 'thinking') { thinkingTextTokens += m.estimatedTokens; }
        else if (bucket === 'system') { systemTextTokens += m.estimatedTokens; }
        else if (bucket === 'tool_args') { toolArgsTokens += m.estimatedTokens; }
        else if (bucket === 'tool_out') { toolOutputTokens += m.estimatedTokens; }
    };

    // USER_INPUT / user role
    const ui = asObj(parsed.userInput);
    if (ui || upperType.includes('USER_INPUT') || upperType === 'USER') {
        const txt = (typeof ui?.userResponse === 'string' ? ui.userResponse : '')
            || (typeof ui?.text === 'string' ? ui.text : '')
            || (typeof parsed.content === 'string' ? parsed.content : '')
            || (typeof parsed.text === 'string' ? parsed.text : '');
        addMeasuredText(txt, 'user');
        const rawMedia = Array.isArray(ui?.media)
            ? ui.media
            : (Array.isArray(ui?.images) ? ui.images : (Array.isArray(parsed.media) ? parsed.media : null));
        if (rawMedia && rawMedia.length > 0) {
            const mimeSet = new Set<string>();
            for (const item of rawMedia) {
                const rec = asObj(item);
                const mt = typeof rec?.mimeType === 'string'
                    ? rec.mimeType.trim()
                    : (typeof rec?.mediaType === 'string' ? rec.mediaType.trim() : '');
                if (mt) { mimeSet.add(mt); }
            }
            media = { mediaCount: rawMedia.length, mimeTypes: [...mimeSet] };
        }
    }

    // SYSTEM_MESSAGE / system role
    if (upperType.includes('SYSTEM')) {
        const sysTxt = (typeof parsed.content === 'string' ? parsed.content : '')
            || (typeof parsed.text === 'string' ? parsed.text : '');
        addMeasuredText(sysTxt, 'system');
    }

    // PLANNER_RESPONSE / assistant role
    const pr = asObj(parsed.plannerResponse);
    if (pr || upperType.includes('PLANNER_RESPONSE') || upperType === 'ASSISTANT' || upperType.includes('MODEL_RESPONSE')) {
        const respTxt = (typeof pr?.response === 'string' ? pr.response : '')
            || (typeof parsed.response === 'string' ? parsed.response : '')
            || (typeof parsed.content === 'string' ? parsed.content : '');
        const thinkTxt = (typeof pr?.thinking === 'string' ? pr.thinking : '')
            || (typeof parsed.thinking === 'string' ? parsed.thinking : '');
        addMeasuredText(respTxt, 'assistant');
        addMeasuredText(thinkTxt, 'thinking');

        const tcs = Array.isArray(pr?.toolCalls)
            ? pr.toolCalls
            : (Array.isArray(parsed.toolCalls) ? parsed.toolCalls : []);
        for (const rawTc of tcs) {
            const tc = asObj(rawTc);
            if (!tc) { continue; }
            const name = (typeof tc.name === 'string' && tc.name.trim())
                || (typeof tc.toolName === 'string' && tc.toolName.trim())
                || '';
            if (name) { toolNames.push(name); }
            const argsStr = typeof tc.argumentsJson === 'string'
                ? tc.argumentsJson
                : (typeof tc.arguments === 'string' ? tc.arguments : '');
            addMeasuredText(argsStr, 'tool_args');
        }
    }

    // Standalone TOOL_CALL / TOOL_RESULT
    const tcObj = asObj(parsed.toolCall) ?? asObj(meta?.toolCall);
    if (tcObj) {
        const name = (typeof tcObj.name === 'string' && tcObj.name.trim()) || '';
        if (name && !toolNames.includes(name)) { toolNames.push(name); }
        const argsStr = typeof tcObj.argumentsJson === 'string' ? tcObj.argumentsJson : '';
        if (argsStr && toolArgsTokens === 0) { addMeasuredText(argsStr, 'tool_args'); }
    }
    if (typeof parsed.toolName === 'string' && parsed.toolName.trim() && !toolNames.includes(parsed.toolName.trim())) {
        toolNames.push(parsed.toolName.trim());
    }
    if (typeof meta?.toolName === 'string' && meta.toolName.trim() && !toolNames.includes(meta.toolName.trim())) {
        toolNames.push(meta.toolName.trim());
    }

    const explicitToolOutTokens = asNonNegInt(meta?.toolCallOutputTokens) ?? asNonNegInt(parsed.toolOutputTokens) ?? 0;
    if (explicitToolOutTokens > 0) {
        toolOutputTokens += explicitToolOutTokens;
        estimatedTokens += explicitToolOutTokens;
    } else if (upperType.includes('TOOL_RESULT') || upperType.includes('TOOL_OUTPUT')) {
        const outTxt = (typeof parsed.output === 'string' ? parsed.output : '')
            || (typeof parsed.result === 'string' ? parsed.result : '')
            || (typeof parsed.content === 'string' ? parsed.content : '');
        addMeasuredText(outTxt, 'tool_out');
    }

    // Model & Usage
    const rawUsage = asObj(parsed.usage) ?? asObj(meta?.modelUsage) ?? asObj(asObj(parsed.chatModel)?.usage);
    let usage: TranscriptEventUsage | undefined;
    if (rawUsage) {
        const inputTokens = asNonNegInt(rawUsage.inputTokens) ?? asNonNegInt(rawUsage.uncachedInputTokens) ?? 0;
        const cacheReadTokens = asNonNegInt(rawUsage.cacheReadTokens) ?? 0;
        const cacheCreationTokens = asNonNegInt(rawUsage.cacheCreationTokens) ?? 0;
        const thinkingTokens = asNonNegInt(rawUsage.thinkingOutputTokens) ?? asNonNegInt(rawUsage.thinkingTokens) ?? 0;
        const responseTokens = asNonNegInt(rawUsage.responseOutputTokens) ?? asNonNegInt(rawUsage.responseTokens) ?? 0;
        const rawOut = asNonNegInt(rawUsage.outputTokens) ?? 0;
        const outputTokens = rawOut > 0 ? rawOut : (thinkingTokens + responseTokens);
        const totalPromptTokens = inputTokens + cacheReadTokens + cacheCreationTokens;
        if (totalPromptTokens > 0 || outputTokens > 0 || thinkingTokens > 0) {
            usage = {
                inputTokens,
                outputTokens,
                thinkingTokens,
                responseTokens: responseTokens > 0 ? responseTokens : Math.max(0, outputTokens - thinkingTokens),
                cacheReadTokens,
                cacheCreationTokens,
                totalPromptTokens,
            };
        }
    }

    const model = (typeof parsed.model === 'string' && parsed.model.trim())
        || (typeof rawUsage?.model === 'string' && rawUsage.model.trim())
        || (typeof meta?.generatorModel === 'string' && meta.generatorModel.trim())
        || undefined;

    // Checkpoint normalization
    const cpObj = asObj(parsed.checkpoint);
    let checkpoint: TranscriptEventSummary['checkpoint'];
    if (upperType.includes('CHECKPOINT') || cpObj) {
        const preTokens = asNonNegInt(parsed.preCompactionTokens)
            ?? asNonNegInt(parsed.beforeTokens)
            ?? asNonNegInt(parsed.preTokens)
            ?? asNonNegInt(cpObj?.preCompactionTokens)
            ?? asNonNegInt(cpObj?.beforeTokens)
            ?? asNonNegInt(cpObj?.preTokens);
        const postTokens = asNonNegInt(parsed.postCompactionTokens)
            ?? asNonNegInt(parsed.afterTokens)
            ?? asNonNegInt(parsed.postTokens)
            ?? asNonNegInt(cpObj?.postCompactionTokens)
            ?? asNonNegInt(cpObj?.afterTokens)
            ?? asNonNegInt(cpObj?.postTokens)
            ?? asNonNegInt(cpObj?.tokens);
        const summaryStr = [
            typeof cpObj?.userIntent === 'string' ? cpObj.userIntent : '',
            typeof cpObj?.sessionSummary === 'string' ? cpObj.sessionSummary : '',
            typeof parsed.summary === 'string' ? parsed.summary : '',
        ].filter(Boolean).join('\n');
        const summarySplit = summaryStr ? measureUtf8ByteSplit(summaryStr) : { asciiBytes: 0, nonAsciiUtf8Bytes: 0, estimatedTokens: 0 };
        const summaryTokens = summarySplit.estimatedTokens || (postTokens ?? 0);
        if (summaryTokens > 0) {
            systemTextTokens += summaryTokens;
            estimatedTokens += summaryTokens;
        }
        checkpoint = {
            ...(typeof parsed.completed === 'boolean' ? { completed: parsed.completed } : {}),
            ...(typeof cpObj?.completed === 'boolean' ? { completed: cpObj.completed } : {}),
            ...(typeof parsed.isCompactionCompleted === 'boolean' ? { isCompactionCompleted: parsed.isCompactionCompleted } : {}),
            ...(typeof cpObj?.isCompactionCompleted === 'boolean' ? { isCompactionCompleted: cpObj.isCompactionCompleted } : {}),
            ...(typeof cpObj?.intentOnly === 'boolean' ? { intentOnly: cpObj.intentOnly } : {}),
            ...(typeof parsed.checkpointIntentOnly === 'boolean' ? { checkpointIntentOnly: parsed.checkpointIntentOnly } : {}),
            ...(typeof cpObj?.checkpointIntentOnly === 'boolean' ? { checkpointIntentOnly: cpObj.checkpointIntentOnly } : {}),
            preTokens: preTokens !== null && preTokens > 0 ? preTokens : null,
            postTokens: postTokens !== null ? postTokens : null,
            summaryTokens,
        };
    }

    return {
        lineNumber,
        byteOffset,
        byteLength,
        stepIndex: stepIdx,
        type: rawType,
        ...(status ? { status } : {}),
        ...(timestamp ? { timestamp } : {}),
        ...(executionId ? { executionId } : {}),
        ...(cascadeId ? { cascadeId } : {}),
        ...(trajectoryId ? { trajectoryId } : {}),
        ...(model ? { model } : {}),
        asciiBytes,
        nonAsciiUtf8Bytes,
        estimatedTokens,
        toolNames,
        toolArgsTokens,
        toolOutputTokens,
        thinkingTextTokens,
        assistantTextTokens,
        userTextTokens,
        systemTextTokens,
        ...(media ? { media } : {}),
        ...(usage ? { usage } : {}),
        ...(forkStepIndex !== undefined ? { forkStepIndex } : {}),
        ...(checkpoint ? { checkpoint } : {}),
    };
}

// ─── Range Byte-Exact Streaming JSONL Lexer ──────────────────────────────────

interface RangeScanOutcome {
    events: TranscriptEventSummary[];
    malformedLines: number;
    oversizeSkippedLines: number;
    /** Byte offset right after the last complete `\n` in `[startOffset, limitOffset)`. */
    lastCompleteLineEndOffset: number;
    /** Non-null ONLY when tick budget hit mid-line BEFORE `fileSize` (multi-tick 16..20 MB single line). */
    resumableLexerState: ResumableLexerState | null;
}

function findNextNewlineOffset(fd: number, fromOffset: number, maxOffset: number): number {
    const buf = Buffer.allocUnsafe(Math.min(TRANSCRIPT_CHUNK_BYTES, Math.max(1, maxOffset - fromOffset)));
    let pos = fromOffset;
    while (pos < maxOffset) {
        const toRead = Math.min(buf.length, maxOffset - pos);
        const n = readSync(fd, buf, 0, toRead, pos);
        if (n <= 0) { break; }
        const nl = buf.subarray(0, n).indexOf(0x0a);
        if (nl !== -1) {
            return pos + nl + 1;
        }
        pos += n;
    }
    return maxOffset;
}

function extractDecoderRemainderBase64(decoder: StringDecoder): string {
    const internal = decoder as unknown as { lastBuffer?: Buffer; lastNeed?: number; lastTotal?: number };
    if (internal.lastNeed && internal.lastTotal && internal.lastBuffer) {
        const have = internal.lastTotal - internal.lastNeed;
        if (have > 0) {
            return internal.lastBuffer.subarray(0, have).toString('base64');
        }
    }
    return '';
}

function scanByteRange(
    fd: number,
    startOffset: number,
    endOffset: number,
    fileSize: number,
    budgetBytes: number,
    maxLineBytes: number,
    initialLineNumber: number,
    resumeState: ResumableLexerState | null,
): RangeScanOutcome {
    const events: TranscriptEventSummary[] = [];
    let malformedLines = 0;
    let oversizeSkippedLines = 0;

    let readPos = resumeState ? resumeState.nextReadOffset : startOffset;
    let lineStartOffset = resumeState ? resumeState.lineStartOffset : startOffset;
    let accumulatedBytes = resumeState ? resumeState.accumulatedBytes : 0;
    let textPrefix = resumeState ? resumeState.textPrefix : '';
    let skippingOversize = resumeState ? resumeState.skippingOversize : false;
    let lineNumber = initialLineNumber;

    const decoder = new StringDecoder('utf8');
    if (resumeState?.pendingUtf8Base64) {
        const pendingBuf = Buffer.from(resumeState.pendingUtf8Base64, 'base64');
        if (pendingBuf.length > 0) {
            textPrefix += decoder.write(pendingBuf);
        }
    }

    const chunkBuf = Buffer.allocUnsafe(TRANSCRIPT_CHUNK_BYTES);
    let bytesConsumedInTick = 0;
    let lastCompleteLineEndOffset = lineStartOffset;

    const processCompleteLine = (rawLineText: string, lineOffset: number, lineByteLen: number): void => {
        lineNumber += 1;
        let clean = rawLineText;
        if (lineOffset === 0 && clean.charCodeAt(0) === 0xfeff) {
            clean = clean.slice(1);
        }
        if (clean.endsWith('\r')) {
            clean = clean.slice(0, -1);
        }
        const trimmed = clean.trim();
        if (!trimmed) { return; }

        if (exceedsJsonNestingDepth(trimmed, MAX_JSON_NESTING_DEPTH)) {
            malformedLines += 1;
            return;
        }

        let parsed: unknown;
        try {
            parsed = JSON.parse(trimmed);
        } catch {
            // Zero SyntaxError.message propagation to guarantee zero raw transcript snippet leakage
            malformedLines += 1;
            return;
        }

        const obj = asObj(parsed);
        if (!obj) {
            malformedLines += 1;
            return;
        }
        events.push(extractEventSummary(obj, lineNumber, lineOffset, lineByteLen, events.length));
    };

    while (readPos < endOffset && bytesConsumedInTick < budgetBytes) {
        const remainingInRange = endOffset - readPos;
        const remainingInBudget = budgetBytes - bytesConsumedInTick;
        const toRead = Math.min(TRANSCRIPT_CHUNK_BYTES, remainingInRange, remainingInBudget);
        const bytesRead = readSync(fd, chunkBuf, 0, toRead, readPos);
        if (bytesRead <= 0) { break; }

        let sliceStart = 0;
        for (let i = 0; i < bytesRead; i++) {
            if (chunkBuf[i] === 0x0a /* \n */) {
                const seg = chunkBuf.subarray(sliceStart, i);
                accumulatedBytes += seg.length + 1;
                const lineEndOffset = readPos + i + 1;
                if (accumulatedBytes - 1 > maxLineBytes || skippingOversize) {
                    // Flush decoder state cleanly before moving to next line
                    decoder.end();
                    oversizeSkippedLines += 1;
                } else {
                    const finalPiece = decoder.write(seg) + decoder.end();
                    const fullLine = textPrefix + finalPiece;
                    processCompleteLine(fullLine, lineStartOffset, lineEndOffset - lineStartOffset);
                }
                lineStartOffset = lineEndOffset;
                lastCompleteLineEndOffset = lineEndOffset;
                accumulatedBytes = 0;
                textPrefix = '';
                skippingOversize = false;
                sliceStart = i + 1;
            }
        }

        if (sliceStart < bytesRead) {
            const tailSeg = chunkBuf.subarray(sliceStart, bytesRead);
            accumulatedBytes += tailSeg.length;
            if (accumulatedBytes > maxLineBytes) {
                skippingOversize = true;
                textPrefix = '';
                decoder.end();
            } else if (!skippingOversize) {
                textPrefix += decoder.write(tailSeg);
            }
        }

        readPos += bytesRead;
        bytesConsumedInTick += bytesRead;
    }

    // Determine whether we paused mid-line because of the per-tick budget (more bytes exist before EOF)
    // vs hitting actual EOF on a partial half-written trailing line.
    let nextResumable: ResumableLexerState | null = null;
    if (accumulatedBytes > 0) {
        if (readPos < endOffset && readPos < fileSize) {
            // Paused mid-line due to per-tick byte budget! Save resumable lexer state so Tick 2
            // continues from `readPos` instead of re-reading from `lineStartOffset` and deadlocking.
            nextResumable = {
                lineStartOffset,
                nextReadOffset: readPos,
                accumulatedBytes,
                textPrefix: skippingOversize ? '' : textPrefix,
                skippingOversize,
                pendingUtf8Base64: skippingOversize ? '' : extractDecoderRemainderBase64(decoder),
            };
        } else {
            // Reached actual EOF without trailing '\n' -> partial write in flight.
            // Do NOT advance `lastCompleteLineEndOffset` past `lineStartOffset` and do NOT mark malformed!
            decoder.end();
        }
    }

    return {
        events,
        malformedLines,
        oversizeSkippedLines,
        lastCompleteLineEndOffset,
        resumableLexerState: nextResumable,
    };
}

function mergeEventsIntoCursor(
    cursor: TranscriptScanCursor,
    newEvents: readonly TranscriptEventSummary[],
    prependOrSort = false,
): void {
    if (newEvents.length === 0) { return; }
    for (const ev of newEvents) {
        if (ev.forkStepIndex !== undefined && cursor.forkStepIndex === null) {
            cursor.forkStepIndex = ev.forkStepIndex;
        }
        if (cursor.turn1RawPromptTokens === null && ev.usage && ev.usage.totalPromptTokens > 0) {
            cursor.turn1RawPromptTokens = ev.usage.totalPromptTokens;
        }
        for (const toolName of ev.toolNames) {
            if (Object.hasOwn(cursor.toolCounts, toolName)) {
                cursor.toolCounts[toolName] += 1;
            } else if (Object.keys(cursor.toolCounts).length < MAX_DISTINCT_TOOLS_PER_CONVERSATION) {
                cursor.toolCounts[toolName] = 1;
            } else {
                cursor.overflowToolCallCount += 1;
                cursor.overflowDistinctTools += 1;
            }
        }
    }

    if (prependOrSort) {
        const byOffset = new Map<number, TranscriptEventSummary>();
        for (const e of cursor.events) { byOffset.set(e.byteOffset, e); }
        for (const e of newEvents) { byOffset.set(e.byteOffset, e); }
        cursor.events = [...byOffset.values()].sort((a, b) => a.byteOffset - b.byteOffset);
        // Re-evaluate turn-1 prompt tokens from earliest event in byte order
        const firstWithUsage = cursor.events.find(e => e.usage && e.usage.totalPromptTokens > 0);
        cursor.turn1RawPromptTokens = firstWithUsage?.usage?.totalPromptTokens ?? cursor.turn1RawPromptTokens;
        // Re-index monotonic fallback stepIndex ONLY for events where stepIndex was synthetic
        for (let i = 0; i < cursor.events.length; i++) {
            cursor.events[i].lineNumber = i + 1;
        }
    } else {
        cursor.events.push(...newEvents);
    }
}

/**
 * Execute a single bounded (`<= 16 MiB` default) streaming JSONL scan tick on `transcript.jsonl`.
 * Returns an updated `TranscriptScanCursor` with `transcriptCoverage: 'complete' | 'head_tail_windowed' | 'unavailable'`.
 */
export function scanTranscriptJsonlTick(options: ScanTranscriptOptions): TranscriptScanCursor {
    const budgetBytes = Math.max(
        TRANSCRIPT_CHUNK_BYTES,
        Math.floor(options.maxBytesPerTick ?? MAX_TRANSCRIPT_BYTES_PER_TICK),
    );
    const maxLineBytes = Math.max(
        1024,
        Math.floor(options.maxLineBytes ?? MAX_TRANSCRIPT_LINE_BYTES),
    );

    let resolvedPath = options.transcriptPath;
    if (options.brainRoot) {
        // Throws ERR_PATH_TRAVERSAL on symlink escape; must propagate directly to caller!
        resolvedPath = assertContainedTranscriptPath(options.transcriptPath, options.brainRoot);
    }

    let fd: number;
    try {
        fd = openSync(resolvedPath, 'r');
    } catch {
        return {
            identity: { dev: 0, ino: 0, size: 0, mtimeMs: 0, headHash16: '' },
            committedEofOffset: 0,
            gapRange: null,
            resumableLexerState: null,
            transcriptCoverage: 'unavailable',
            events: [],
            toolCounts: {},
            overflowDistinctTools: 0,
            overflowToolCallCount: 0,
            malformedLineCount: 0,
            oversizeSkippedLineCount: 0,
            forkStepIndex: null,
            turn1RawPromptTokens: null,
            resetCount: options.previousCursor?.resetCount ?? 0,
        };
    }

    try {
        const st = fstatSync(fd);
        const fileSize = st.size;
        const headHash16 = computeHeadHash16(fd, fileSize);
        const identity: TranscriptFileIdentity = {
            dev: Number(st.dev),
            ino: Number(st.ino),
            size: fileSize,
            mtimeMs: st.mtimeMs,
            headHash16,
        };

        const prev = options.previousCursor ?? null;
        const sameAppendOnlyFile = prev !== null
            && prev.transcriptCoverage !== 'unavailable'
            && prev.identity.dev === identity.dev
            && prev.identity.ino === identity.ino
            && fileSize >= prev.committedEofOffset
            && (prev.committedEofOffset < HEAD_HASH_SAMPLE_BYTES
                ? true
                : prev.identity.headHash16 === identity.headHash16);

        // ── Case 1: Fresh scan (or truncated / rotated / rewritten file -> reset cursor) ──
        if (!sameAppendOnlyFile || !prev) {
            const resetCount = (prev?.resetCount ?? 0) + (prev && prev.transcriptCoverage !== 'unavailable' ? 1 : 0);
            const cursor: TranscriptScanCursor = {
                identity,
                committedEofOffset: 0,
                gapRange: null,
                resumableLexerState: null,
                transcriptCoverage: 'complete',
                events: [],
                toolCounts: {},
                overflowDistinctTools: 0,
                overflowToolCallCount: 0,
                malformedLineCount: 0,
                oversizeSkippedLineCount: 0,
                forkStepIndex: null,
                turn1RawPromptTokens: null,
                resetCount,
            };

            if (fileSize === 0) {
                return cursor;
            }

            if (fileSize <= budgetBytes) {
                const res = scanByteRange(fd, 0, fileSize, fileSize, budgetBytes, maxLineBytes, 0, null);
                mergeEventsIntoCursor(cursor, res.events, false);
                cursor.malformedLineCount += res.malformedLines;
                cursor.oversizeSkippedLineCount += res.oversizeSkippedLines;
                cursor.committedEofOffset = res.lastCompleteLineEndOffset;
                cursor.resumableLexerState = res.resumableLexerState;
                cursor.transcriptCoverage = 'complete';
                return cursor;
            }

            // File exceeds single-tick budget (> 16 MiB): scan Head (up to 256 KiB) + Tail (remaining budget)
            const headLimit = Math.min(TRANSCRIPT_HEAD_WINDOW_BYTES, Math.floor(budgetBytes / 4));
            const headRes = scanByteRange(fd, 0, headLimit, fileSize, headLimit, maxLineBytes, 0, null);
            mergeEventsIntoCursor(cursor, headRes.events, false);
            cursor.malformedLineCount += headRes.malformedLines;
            cursor.oversizeSkippedLineCount += headRes.oversizeSkippedLines;

            const headEnd = headRes.lastCompleteLineEndOffset;
            const tailBudget = Math.max(TRANSCRIPT_CHUNK_BYTES, budgetBytes - Math.max(headEnd, headLimit));
            const rawTailStart = Math.max(headEnd, fileSize - tailBudget);
            const alignedTailStart = rawTailStart > headEnd
                ? findNextNewlineOffset(fd, rawTailStart, fileSize)
                : headEnd;

            const tailRes = scanByteRange(
                fd,
                alignedTailStart,
                fileSize,
                fileSize,
                fileSize - alignedTailStart,
                maxLineBytes,
                cursor.events.length,
                null,
            );
            mergeEventsIntoCursor(cursor, tailRes.events, true);
            cursor.malformedLineCount += tailRes.malformedLines;
            cursor.oversizeSkippedLineCount += tailRes.oversizeSkippedLines;
            cursor.committedEofOffset = tailRes.lastCompleteLineEndOffset;
            cursor.resumableLexerState = tailRes.resumableLexerState;

            if (alignedTailStart > headEnd) {
                cursor.gapRange = { startOffset: headEnd, endOffset: alignedTailStart };
                cursor.transcriptCoverage = 'head_tail_windowed';
            } else {
                cursor.gapRange = null;
                cursor.transcriptCoverage = 'complete';
            }
            return cursor;
        }

        // ── Case 2: Incremental resume on same append-only file ──
        const cursor: TranscriptScanCursor = {
            ...prev,
            identity,
            events: [...prev.events],
            toolCounts: { ...prev.toolCounts },
            gapRange: prev.gapRange ? { ...prev.gapRange } : null,
        };

        let remainingBudget = budgetBytes;

        // 2a. First finish any resumed multi-tick line or newly appended bytes at EOF
        if (cursor.resumableLexerState || fileSize > cursor.committedEofOffset) {
            const startAt = cursor.resumableLexerState
                ? cursor.resumableLexerState.lineStartOffset
                : cursor.committedEofOffset;
            const eofRes = scanByteRange(
                fd,
                startAt,
                fileSize,
                fileSize,
                remainingBudget,
                maxLineBytes,
                cursor.events.length,
                cursor.resumableLexerState,
            );
            const consumed = (eofRes.resumableLexerState?.nextReadOffset ?? eofRes.lastCompleteLineEndOffset)
                - (cursor.resumableLexerState?.nextReadOffset ?? cursor.committedEofOffset);
            remainingBudget = Math.max(0, remainingBudget - Math.max(0, consumed));

            mergeEventsIntoCursor(cursor, eofRes.events, cursor.gapRange !== null);
            cursor.malformedLineCount += eofRes.malformedLines;
            cursor.oversizeSkippedLineCount += eofRes.oversizeSkippedLines;
            cursor.committedEofOffset = eofRes.lastCompleteLineEndOffset;
            cursor.resumableLexerState = eofRes.resumableLexerState;
        }

        // 2b. Backfill middle gap `[gapRange.startOffset, gapRange.endOffset)` extending Tail backwards!
        if (cursor.gapRange && remainingBudget >= TRANSCRIPT_CHUNK_BYTES && !cursor.resumableLexerState) {
            const gapStart = cursor.gapRange.startOffset;
            const gapEnd = cursor.gapRange.endOffset;
            if (gapEnd > gapStart) {
                const candidateStart = Math.max(gapStart, gapEnd - remainingBudget);
                const alignedStart = candidateStart > gapStart
                    ? findNextNewlineOffset(fd, candidateStart, gapEnd)
                    : gapStart;
                if (alignedStart < gapEnd) {
                    const gapRes = scanByteRange(
                        fd,
                        alignedStart,
                        gapEnd,
                        fileSize,
                        gapEnd - alignedStart,
                        maxLineBytes,
                        cursor.events.length,
                        null,
                    );
                    mergeEventsIntoCursor(cursor, gapRes.events, true);
                    cursor.malformedLineCount += gapRes.malformedLines;
                    cursor.oversizeSkippedLineCount += gapRes.oversizeSkippedLines;
                }
                if (alignedStart <= gapStart) {
                    cursor.gapRange = null;
                    cursor.transcriptCoverage = 'complete';
                } else {
                    cursor.gapRange = { startOffset: gapStart, endOffset: alignedStart };
                    cursor.transcriptCoverage = 'head_tail_windowed';
                }
            } else {
                cursor.gapRange = null;
                cursor.transcriptCoverage = 'complete';
            }
        }

        return cursor;
    } finally {
        closeSync(fd);
    }
}

// ─── O(n) Branch Rewind, Equal-Step Retry & Compaction Partitioner ───────────

function isResponseOrToolAttemptType(rawType: string): boolean {
    const u = rawType.toUpperCase();
    return u.includes('PLANNER_RESPONSE')
        || u.includes('MODEL_RESPONSE')
        || u === 'ASSISTANT'
        || u.includes('TOOL_CALL')
        || u.includes('TOOL_RESULT')
        || u.includes('TOOL_OUTPUT');
}

function isUserInputEventType(rawType: string): boolean {
    const u = rawType.toUpperCase();
    return u.includes('USER_INPUT') || u === 'USER';
}

/**
 * Partition ordered transcript events in `O(n)` into the active branch timeline,
 * archived rewound/retried branches, and D07-validated compaction boundaries.
 */
export function partitionTranscriptBranches(
    events: readonly TranscriptEventSummary[],
    options: { forkStepIndex?: number | null } = {},
): PartitionedTranscriptBranches {
    const explicitFork = options.forkStepIndex
        ?? events.find(e => typeof e.forkStepIndex === 'number')?.forkStepIndex
        ?? 0;
    const effectiveForkFloor = Number.isFinite(explicitFork) && explicitFork > 0
        ? Math.floor(explicitFork)
        : 0;

    const activeEvents: TranscriptEventSummary[] = [];
    const archivedBranches: TranscriptArchivedBranch[] = [];
    let rewindCount = 0;
    let retryCount = 0;

    for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        const last = activeEvents.length > 0 ? activeEvents[activeEvents.length - 1] : null;

        if (last && ev.stepIndex < last.stepIndex) {
            // Rewind detected: enforce forkStepIndex floor so inherited [0..effectiveForkFloor) is NEVER popped!
            const targetStep = Math.max(ev.stepIndex, effectiveForkFloor);
            const popped: TranscriptEventSummary[] = [];
            while (activeEvents.length > 0 && activeEvents[activeEvents.length - 1].stepIndex >= targetStep) {
                if (activeEvents[activeEvents.length - 1].stepIndex < effectiveForkFloor) {
                    break;
                }
                popped.push(activeEvents.pop()!);
            }
            if (popped.length > 0) {
                popped.reverse();
                archivedBranches.push({
                    reason: 'rewind',
                    atStepIndex: targetStep,
                    events: popped,
                });
                rewindCount += 1;
            }
            if (ev.stepIndex >= effectiveForkFloor) {
                activeEvents.push(ev);
            }
            continue;
        }

        if (last && ev.stepIndex === last.stepIndex) {
            const stepK = ev.stepIndex;
            if (stepK >= effectiveForkFloor && isUserInputEventType(ev.type)) {
                // Check if step k ALREADY has a USER_INPUT -> full step reset at step k
                let hasPriorUserAtStep = false;
                for (let j = activeEvents.length - 1; j >= 0 && activeEvents[j].stepIndex === stepK; j--) {
                    if (isUserInputEventType(activeEvents[j].type)) {
                        hasPriorUserAtStep = true;
                        break;
                    }
                }
                if (hasPriorUserAtStep) {
                    const popped: TranscriptEventSummary[] = [];
                    while (activeEvents.length > 0 && activeEvents[activeEvents.length - 1].stepIndex === stepK) {
                        popped.push(activeEvents.pop()!);
                    }
                    popped.reverse();
                    archivedBranches.push({ reason: 'user_edit_reset', atStepIndex: stepK, events: popped });
                    rewindCount += 1;
                    activeEvents.push(ev);
                    continue;
                }
            } else if (
                stepK >= effectiveForkFloor
                && (ev.type.toUpperCase().includes('PLANNER_RESPONSE')
                    || ev.type.toUpperCase().includes('MODEL_RESPONSE')
                    || ev.type.toUpperCase() === 'ASSISTANT')
            ) {
                // Equal-step PLANNER_RESPONSE retry: replace ONLY prior response/tool attempts at step k,
                // strictly preserving USER_INPUT(k) and SYSTEM_MESSAGE(k)!
                let hasPriorResponseAtStep = false;
                for (let j = activeEvents.length - 1; j >= 0 && activeEvents[j].stepIndex === stepK; j--) {
                    const t = activeEvents[j].type.toUpperCase();
                    if (t.includes('PLANNER_RESPONSE') || t.includes('MODEL_RESPONSE') || t === 'ASSISTANT') {
                        hasPriorResponseAtStep = true;
                        break;
                    }
                }
                if (hasPriorResponseAtStep) {
                    const popped: TranscriptEventSummary[] = [];
                    while (
                        activeEvents.length > 0
                        && activeEvents[activeEvents.length - 1].stepIndex === stepK
                        && isResponseOrToolAttemptType(activeEvents[activeEvents.length - 1].type)
                    ) {
                        popped.push(activeEvents.pop()!);
                    }
                    if (popped.length > 0) {
                        popped.reverse();
                        archivedBranches.push({ reason: 'retry', atStepIndex: stepK, events: popped });
                        retryCount += 1;
                    }
                    activeEvents.push(ev);
                    continue;
                }
            }
        }

        activeEvents.push(ev);
    }

    // Scan active timeline for D07-validated completed compaction checkpoints
    const compactionBoundaries: TranscriptCompactionBoundary[] = [];
    let lastRunningPromptTokens: number | null = null;
    let postCompactionStartIdx = 0;

    for (let idx = 0; idx < activeEvents.length; idx++) {
        const ev = activeEvents[idx];
        const isCp = ev.type.toUpperCase().includes('CHECKPOINT') || ev.checkpoint !== undefined;
        if (isCp) {
            const preTokens = ev.checkpoint?.preTokens ?? lastRunningPromptTokens;
            const postTokens = ev.checkpoint?.postTokens ?? (ev.usage?.totalPromptTokens ?? null);
            const completed = isCompletedCompactionCheckpoint(
                {
                    type: ev.type,
                    status: ev.status,
                    completed: ev.checkpoint?.completed,
                    isCompactionCompleted: ev.checkpoint?.isCompactionCompleted,
                    intentOnly: ev.checkpoint?.intentOnly,
                    checkpointIntentOnly: ev.checkpoint?.checkpointIntentOnly,
                    preTokens,
                    postTokens,
                },
                idx,
            );
            if (completed) {
                compactionBoundaries.push({
                    eventIndex: idx,
                    stepIndex: ev.stepIndex,
                    preTokens,
                    postTokens,
                    savedTokens: preTokens !== null && postTokens !== null && preTokens > postTokens
                        ? preTokens - postTokens
                        : null,
                    ...(ev.timestamp ? { timestamp: ev.timestamp } : {}),
                });
                postCompactionStartIdx = idx;
                if (postTokens !== null && postTokens > 0) {
                    lastRunningPromptTokens = postTokens;
                }
            }
        } else if (ev.usage && ev.usage.totalPromptTokens > 0) {
            lastRunningPromptTokens = ev.usage.totalPromptTokens;
        }
    }

    return {
        activeEvents,
        postCompactionActiveEvents: activeEvents.slice(postCompactionStartIdx),
        archivedBranches,
        compactionBoundaries,
        effectiveForkFloor,
        rewindCount,
        retryCount,
    };
}

// ─── Ambiguity-Abstaining Multi-Stream Demultiplexer ─────────────────────────

export function demultiplexConversationStream(
    heads: readonly StreamCandidateHead[],
    events: readonly UnlabeledStreamUsageEvent[],
    options: { prefixContinuityToleranceTokens?: number } = {},
): DemultiplexStreamResult {
    const tolerance = Math.max(0, Math.floor(options.prefixContinuityToleranceTokens ?? 2048));
    const mutableHeads = new Map<string, StreamCandidateHead>();
    const assignedByStream: Record<string, AssignedStreamEvent[]> = {};

    for (const h of heads) {
        mutableHeads.set(h.streamId, { ...h });
        assignedByStream[h.streamId] = [];
    }

    const unassignedStreamEvents: UnassignedStreamEvent[] = [];

    for (const ev of events) {
        // 1. Explicit streamId / cascadeId / trajectoryId match
        const explicitId = ev.streamId || ev.trajectoryId || ev.cascadeId;
        if (explicitId && mutableHeads.has(explicitId)) {
            const head = mutableHeads.get(explicitId)!;
            assignedByStream[explicitId].push({
                event: ev,
                assignedStreamId: explicitId,
                confidence: 'exact_id',
            });
            head.nextStepIndex = Math.max(head.nextStepIndex, ev.stepIndex + 1);
            head.lastTotalContextTokens = ev.uncachedInputTokens + ev.cacheReadTokens + (ev.cacheCreationTokens ?? 0) + ev.outputTokens;
            continue;
        }

        // 2. Exact stepIndex match across open candidate heads
        const stepMatches = [...mutableHeads.values()].filter(h => h.nextStepIndex === ev.stepIndex);
        if (stepMatches.length === 1) {
            const chosen = stepMatches[0];
            assignedByStream[chosen.streamId].push({
                event: ev,
                assignedStreamId: chosen.streamId,
                confidence: 'matched_tuple',
            });
            chosen.nextStepIndex = ev.stepIndex + 1;
            chosen.lastTotalContextTokens = ev.uncachedInputTokens + ev.cacheReadTokens + (ev.cacheCreationTokens ?? 0) + ev.outputTokens;
            continue;
        }

        // 3. Disambiguate equal-step candidates via prefix-cache continuity + model match, abstaining on ties!
        const poolToCheck = stepMatches.length > 1 ? stepMatches : [...mutableHeads.values()];
        const promptTotal = ev.uncachedInputTokens + ev.cacheReadTokens + (ev.cacheCreationTokens ?? 0);
        const continuityMatches = poolToCheck.filter(h => {
            if (h.nextStepIndex !== ev.stepIndex) { return false; }
            if (ev.model && h.model && (resolveModelId(ev.model) || ev.model) !== (resolveModelId(h.model) || h.model)) {
                return false;
            }
            if (typeof h.lastTotalContextTokens !== 'number' || !Number.isFinite(h.lastTotalContextTokens)) {
                return false;
            }
            return Math.abs(promptTotal - h.lastTotalContextTokens) <= tolerance;
        });

        if (continuityMatches.length === 1) {
            const chosen = continuityMatches[0];
            assignedByStream[chosen.streamId].push({
                event: ev,
                assignedStreamId: chosen.streamId,
                confidence: 'prefix_continuity',
            });
            chosen.nextStepIndex = ev.stepIndex + 1;
            chosen.lastTotalContextTokens = promptTotal + ev.outputTokens;
            continue;
        }

        // Ambiguous (>= 2 matching open heads) or unmatched (0 matching heads) -> ABSTAIN!
        const candidateIds = (continuityMatches.length > 1 ? continuityMatches : stepMatches).map(h => h.streamId);
        unassignedStreamEvents.push({
            event: ev,
            reason: candidateIds.length > 1 ? 'ambiguous_unassigned' : 'unmatched_unassigned',
            candidateStreamIds: candidateIds,
        });
    }

    return { assignedByStream, unassignedStreamEvents };
}

// ─── Proven-Prefix Call Fingerprint Multiplicity (Fork Lineage Dedup) ────────

export function buildCallFingerprint(call: CallFingerprintInput): string {
    const rawModel = (call.model || call.responseModel || '').trim();
    const resolvedModel = (rawModel ? (resolveModelId(rawModel) || rawModel) : 'unknown').toLowerCase();
    const stepPart = typeof call.stepIndex === 'number' && Number.isFinite(call.stepIndex)
        ? String(Math.floor(call.stepIndex))
        : '*';
    const inTok = Math.max(0, Math.floor(call.inputTokens || 0));
    const outTok = Math.max(0, Math.floor(call.outputTokens || 0));
    const thinkTok = Math.max(0, Math.floor(call.thinkingTokens || 0));
    const readTok = Math.max(0, Math.floor(call.cacheReadTokens || 0));
    const writeTok = Math.max(0, Math.floor(call.cacheCreationTokens || 0));
    return `${stepPart}|${resolvedModel}|${inTok}|${outTok}|${thinkTok}|${readTok}|${writeTok}`;
}

/**
 * Compute proven shared leading-prefix call fingerprint multiplicities between parent and forked child.
 * Subtracts at most `inheritedCallFingerprintCounts[fp]` when computing child-exclusive spend so an
 * identical post-fork call (`2x` in child vs `1x` in inherited prefix) is NEVER accidentally stripped!
 */
export function computeInheritedCallFingerprintCounts(
    parentCalls: readonly CallFingerprintInput[],
    childCalls: readonly CallFingerprintInput[],
    options: {
        forkStepIndex?: number | null;
        parentTruncated?: boolean;
    } = {},
): InheritedCallLineageResult {
    const counts: Record<string, number> = {};
    const maxShared = Math.min(parentCalls.length, childCalls.length);
    const forkCutoff = typeof options.forkStepIndex === 'number' && Number.isFinite(options.forkStepIndex) && options.forkStepIndex >= 0
        ? Math.floor(options.forkStepIndex)
        : Number.POSITIVE_INFINITY;

    let inheritedPrefixLength = 0;
    for (let i = 0; i < maxShared; i++) {
        const pCall = parentCalls[i];
        const cCall = childCalls[i];
        if (typeof cCall.stepIndex === 'number' && cCall.stepIndex >= forkCutoff) {
            break;
        }
        const pFp = buildCallFingerprint(pCall);
        const cFp = buildCallFingerprint(cCall);
        const execMatch = Boolean(
            pCall.executionId
            && cCall.executionId
            && pCall.executionId === cCall.executionId,
        );
        if (!execMatch && pFp !== cFp) {
            break;
        }
        counts[cFp] = (counts[cFp] ?? 0) + 1;
        inheritedPrefixLength += 1;
    }

    return {
        inheritedCallFingerprintCounts: Object.freeze(counts),
        inheritedPrefixLength,
        lineageCompleteness: options.parentTruncated === true ? 'partial' : 'complete',
    };
}

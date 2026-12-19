// ─── GM Parser ───────────────────────────────────────────────────────────────
// Parsing helpers, prompt extraction, and entry builder for GM data.

import { normalizeModelDisplayName, registerResponseModelAlias, resolveModelId } from '../models';
import { cacheWriteSplit, parseGeneratorStepIndices } from './types';
import type {
    GMCallEntry,
    GMCheckpointSummary,
    GMCompletionConfig,
    GMModelAccuracy,
    GMModelSource,
    GMPromptSource,
    GMSystemContextItem,
    GMSystemContextType,
    GMUserMessageAnchor,
    TokenBreakdownGroup,
} from './types';

declare module './types' {
    interface GMCallEntry {
        /**
         * Provider-measured cache read tokens preserving genuine absence (`null`)
         * distinct from a measured `0`. `cacheReadTokens` remains a safe numeric count
         * (`0` when omitted) so existing arithmetic callers stay strictly type-safe.
         */
        cacheReadTokensNullable?: number | null;
        /**
         * Provider-measured cache creation tokens preserving genuine absence (`null`)
         * distinct from a measured `0`.
         */
        cacheCreationTokensNullable?: number | null;
        /**
         * True when the raw provider payload explicitly supplied at least one finite
         * non-negative numeric cache counter (read, creation or explicit write lifetime);
         * false when cache counts were absent/omitted from `usage`.
         */
        cacheTelemetryAvailable?: boolean;
    }
}

// ─── Primitive Parsers ───────────────────────────────────────────────────────

/**
 * Clean API-duplicated error text: "MSG: MSG" → "MSG".
 * The server sometimes returns the same error text doubled with ": " separator.
 * Scans all ": " positions to find the split point where both halves match.
 * Covers patterns like "msg.: msg.", "server: UNAVAILABLE...", "canceled: request..." etc.
 */
export function deduplicateApiErrorText(msg: string): string {
    let sf = 0;
    while (sf < msg.length) {
        const si = msg.indexOf(': ', sf);
        if (si < 0 || si >= msg.length - 2) { break; }
        const first = msg.substring(0, si);
        const second = msg.substring(si + 2);
        if (first === second) { return first; }
        sf = si + 2;
    }
    return msg;
}

export function parseDuration(s: unknown): number {
    if (typeof s === 'number') { return s; }
    if (!s || typeof s !== 'string') { return 0; }
    const n = parseFloat(s.replace('s', ''));
    return isNaN(n) ? 0 : n;
}

export function parseInt0(s: unknown): number {
    if (typeof s === 'number') { return Math.round(s); }
    if (!s) { return 0; }
    const n = parseInt(String(s), 10);
    return isNaN(n) ? 0 : n;
}

/**
 * Parse an optional non-negative integer counter while preserving genuine absence (`null`)
 * distinct from an explicitly measured `0`.
 * Returns `null` for `undefined`, `null`, empty/whitespace strings, negative numbers,
 * non-finite values, or non-numeric strings.
 */
export function parseOptionalNonNegInt(s: unknown): number | null {
    if (s === null || s === undefined) { return null; }
    if (typeof s === 'number') {
        if (!Number.isFinite(s) || s < 0) { return null; }
        return Math.round(s);
    }
    if (typeof s === 'string') {
        const trimmed = s.trim();
        if (!trimmed) { return null; }
        if (!/^\d+(?:\.\d+)?$/.test(trimmed)) { return null; }
        const n = Number(trimmed);
        return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
    }
    return null;
}

/** Capacity is a positive, exact token count; malformed telemetry is unknown. */
function parseContextCapacity(value: unknown): number {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) { return 0; }
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

// Defensive flat token-count spellings only. A duration, rate, model or
// unsplit creation count cannot establish which lifetime was written.
function explicitWriteCount(value: unknown): number | undefined {
    const n = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
    return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

export function uniqueStrings(values: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const value of values) {
        if (!value || seen.has(value)) { continue; }
        seen.add(value);
        out.push(value);
    }
    return out;
}

// ─── Prompt Extraction ───────────────────────────────────────────────────────

function collectStringLeaves(
    value: unknown,
    prefix: string,
    out: Array<{ path: string; value: string }>,
    depth = 0,
): void {
    if (depth > 4 || value === null || value === undefined) { return; }
    if (typeof value === 'string') {
        const trimmed = value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (trimmed.length > 0) {
            out.push({ path: prefix, value: trimmed });
        }
        return;
    }
    if (Array.isArray(value)) {
        for (let i = 0; i < Math.min(value.length, 6); i++) {
            collectStringLeaves(value[i], `${prefix}[${i}]`, out, depth + 1);
        }
        return;
    }
    if (typeof value === 'object') {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            collectStringLeaves(v, prefix ? `${prefix}.${k}` : k, out, depth + 1);
        }
    }
}

function tokenizePromptPath(path: string): string[] {
    return path
        .toLowerCase()
        .replace(/\[\d+\]/g, '.')
        .split('.')
        .filter(Boolean);
}

function isInternalPromptValue(value: string): boolean {
    const clean = value.trim();
    return /^bot-[0-9a-f-]{8,}$/i.test(clean)
        || /^toolu_[a-z0-9_-]{8,}$/i.test(clean)
        || /^req_vrtx_[a-z0-9_-]{8,}$/i.test(clean)
        || /^session-[0-9a-f-]{8,}$/i.test(clean);
}

export function pickPromptSnippet(value: unknown): string {
    const strings: Array<{ path: string; value: string }> = [];
    collectStringLeaves(value, '', strings);
    if (strings.length === 0) { return ''; }

    const preferred = [
        'text',
        'content',
        'prompt',
        'summary',
        'query',
        'command',
        'task',
        'title',
        'message',
        'description',
    ];

    const filtered = strings
        .filter(entry => {
            const lowerPath = entry.path.toLowerCase();
            const lowerValue = entry.value.toLowerCase();
            const pathTokens = tokenizePromptPath(lowerPath);
            const hasPreferredPath = preferred.some(token => pathTokens.some(part => part.includes(token)));
            if (lowerPath.includes('systemprompt')) { return false; }
            if (lowerPath.includes('checksum')) { return false; }
            if (pathTokens.some(part => part === 'messageid' || part === 'responseid' || part === 'sessionid' || part === 'executionid')) {
                return false;
            }
            if (lowerValue.startsWith('http://') || lowerValue.startsWith('https://')) { return false; }
            if (isInternalPromptValue(entry.value)) { return false; }
            if (!hasPreferredPath) { return false; }
            return entry.value.length >= 8;
        })
        .sort((a, b) => {
            const aScore = preferred.findIndex(token => a.path.toLowerCase().includes(token));
            const bScore = preferred.findIndex(token => b.path.toLowerCase().includes(token));
            const aRank = aScore === -1 ? 999 : aScore;
            const bRank = bScore === -1 ? 999 : bScore;
            if (aRank !== bRank) { return aRank - bRank; }
            return b.value.length - a.value.length;
        });

    return filtered[0]?.value || '';
}

// ─── User & AI Message Extraction ────────────────────────────────────────────

function cleanUserPromptText(prompt: string): string {
    return prompt
        .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, ' ')
        .replace(/<USER_REQUEST>/gi, ' ')
        .replace(/<\/USER_REQUEST>/gi, ' ')
        .replace(/Step Id:\s*\d+/gi, ' ')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function extractUserMessageAnchors(messagePrompts: unknown): GMUserMessageAnchor[] {
    const anchors: GMUserMessageAnchor[] = [];
    if (!Array.isArray(messagePrompts)) { return anchors; }

    for (const item of messagePrompts) {
        if (!item || typeof item !== 'object') { continue; }
        const rec = item as Record<string, unknown>;
        const source = String(rec.source || '');
        if (source !== 'CHAT_MESSAGE_SOURCE_USER') { continue; }

        const stepIdx = typeof rec.stepIdx === 'number' ? rec.stepIdx : -1;
        const prompt = String(rec.prompt || '');
        if (!prompt) { continue; }

        const cleaned = cleanUserPromptText(prompt);
        if (!cleaned || cleaned.length < 2) { continue; }

        const text = cleaned.length > 80 ? cleaned.substring(0, 77) + '...' : cleaned;
        anchors.push({ stepIndex: stepIdx, text });
    }
    return anchors;
}

/** Extract checkpoint summaries from {{ CHECKPOINT N }} messages in messagePrompts */
export function extractCheckpointSummaries(messagePrompts: unknown): GMCheckpointSummary[] {
    const summaries: GMCheckpointSummary[] = [];
    if (!Array.isArray(messagePrompts)) { return summaries; }

    for (let i = 0; i < messagePrompts.length; i++) {
        const item = messagePrompts[i];
        if (!item || typeof item !== 'object') { continue; }
        const rec = item as Record<string, unknown>;
        const source = String(rec.source || '');
        if (source !== 'CHAT_MESSAGE_SOURCE_USER') { continue; }

        const prompt = String(rec.prompt || '');
        const match = prompt.match(/\{\{\s*CHECKPOINT\s+(\d+)\s*\}\}/i);
        if (!match) { continue; }

        const checkpointNumber = parseInt(match[1], 10);
        const stepIndex = typeof rec.stepIdx === 'number' && rec.stepIdx >= 0 
            ? rec.stepIdx 
            : (100000 + i * 100 + checkpointNumber);
        const tokens = typeof rec.numTokens === 'number' ? rec.numTokens : 0;

        // Extract ONLY from {{ CHECKPOINT N }} onwards — skip system preamble
        // (user_information, MCP servers, user_rules, workflows etc.)
        const cpStart = prompt.indexOf(match[0]);
        let summaryText = prompt.substring(cpStart).trim();

        // Cap length to avoid bloating UI with huge context dumps
        const MAX_CP_TEXT = 8000;
        if (summaryText.length > MAX_CP_TEXT) {
            summaryText = summaryText.substring(0, MAX_CP_TEXT) + '\n\n... (truncated)';
        }

        summaries.push({ checkpointNumber, stepIndex, tokens, fullText: summaryText });
    }
    return summaries;
}

/**
 * Extract AI response snippets from SYSTEM messages in messagePrompts,
 * keyed by their stepIdx (a direct field on each message entry).
 * This allows each GM call to look up its OWN specific AI response text.
 *
 * For tool-call-only steps (no prompt text), stores tool names as the snippet.
 * Confirmed via live-watcher: each entry has { source, prompt, stepIdx, toolCalls, ... }
 */
export function extractAISnippetsByStep(messagePrompts: unknown): Record<number, string> {
    const snippets: Record<number, string> = {};
    if (!Array.isArray(messagePrompts)) { return snippets; }

    for (const item of messagePrompts) {
        if (!item || typeof item !== 'object') { continue; }
        const rec = item as Record<string, unknown>;
        const source = String(rec.source || '');
        if (source !== 'CHAT_MESSAGE_SOURCE_SYSTEM') { continue; }

        const stepIdx = typeof rec.stepIdx === 'number' ? rec.stepIdx : -1;
        if (stepIdx < 0) { continue; }

        const prompt = String(rec.prompt || '');

        // Extract tool call names from SYSTEM message
        const toolCalls = rec.toolCalls as Array<Record<string, unknown>> | undefined;
        const toolNames = Array.isArray(toolCalls)
            ? toolCalls.map(tc => String(tc.name || '')).filter(n => n.length > 0)
            : [];

        // Clean prompt text
        const cleaned = prompt.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
        const isToolResult = /^(File Path:|No results found|The command completed|Created file|The following changes)/i.test(cleaned);

        if (cleaned.length >= 1 && !isToolResult) {
            // Has meaningful text
            if (toolNames.length > 0) {
                const textPart = cleaned.length > 80 ? cleaned.substring(0, 77) + '...' : cleaned;
                snippets[stepIdx] = `${textPart}  🔧${toolNames.slice(0, 3).join(', ')}`;
            } else {
                snippets[stepIdx] = cleaned.length > 120 ? cleaned.substring(0, 117) + '...' : cleaned;
            }
        } else if (toolNames.length > 0) {
            // No text but has tool calls
            snippets[stepIdx] = `🔧 ${toolNames.join(', ')}`;
        }
    }
    return snippets;
}

/**
 * Extract AI-invoked tool call names from SYSTEM messages in messagePrompts,
 * keyed by stepIdx. Each entry contains the tool names the AI decided to call
 * at that particular step. Used for tool call frequency statistics.
 */
export function extractToolCallsByStep(messagePrompts: unknown): Record<number, string[]> {
    const result: Record<number, string[]> = {};
    if (!Array.isArray(messagePrompts)) { return result; }

    for (const item of messagePrompts) {
        if (!item || typeof item !== 'object') { continue; }
        const rec = item as Record<string, unknown>;
        if (String(rec.source || '') !== 'CHAT_MESSAGE_SOURCE_SYSTEM') { continue; }

        const stepIdx = typeof rec.stepIdx === 'number' ? rec.stepIdx : -1;
        if (stepIdx < 0) { continue; }

        const toolCalls = rec.toolCalls as Array<Record<string, unknown>> | undefined;
        if (!Array.isArray(toolCalls) || toolCalls.length === 0) { continue; }

        const names = toolCalls.map(tc => String(tc.name || '')).filter(n => n.length > 0);
        if (names.length > 0) {
            result[stepIdx] = names;
        }
    }
    return result;
}

// ─── System Context Item Extraction ──────────────────────────────────────────

/** Classify a USER message from messagePrompts as a system context type */
function classifySystemContext(prompt: string): { type: GMSystemContextType; label: string } | null {
    const trimmed = prompt.trim();
    // Checkpoint messages
    if (/\{\{\s*CHECKPOINT\s+\d+\s*\}\}/i.test(trimmed)) {
        const cpMatch = trimmed.match(/CHECKPOINT\s+(\d+)/);
        return { type: 'checkpoint', label: cpMatch ? `Checkpoint ${cpMatch[1]}` : 'Checkpoint' };
    }
    // Conversation History injection
    if (trimmed.startsWith('# Conversation History')) {
        return { type: 'context_injection', label: 'Conversation History' };
    }
    // User information
    if (trimmed.startsWith('<user_information>') || /^The USER's OS version is/i.test(trimmed)) {
        return { type: 'user_info', label: 'User Information' };
    }
    // User rules
    if (trimmed.startsWith('<user_rules>') || /<MEMORY\[/i.test(trimmed)) {
        return { type: 'user_rules', label: 'User Rules' };
    }
    // MCP servers
    if (trimmed.startsWith('<mcp_servers>')) {
        return { type: 'mcp_servers', label: 'MCP Servers' };
    }
    // Workflows
    if (trimmed.startsWith('<workflows>')) {
        return { type: 'workflows', label: 'Workflows' };
    }
    // Artifacts path
    if (trimmed.startsWith('<artifacts>') || /^Artifact Directory Path:/i.test(trimmed)) {
        return { type: 'artifacts', label: 'Artifacts' };
    }
    // EPHEMERAL_MESSAGE
    if (trimmed.startsWith('The following is an <EPHEMERAL_MESSAGE>') || trimmed.startsWith('<EPHEMERAL_MESSAGE>')) {
        return { type: 'ephemeral', label: 'Ephemeral Message' };
    }
    // Step Id preamble (system-injected turn header)
    if (/^Step Id:\s*\d+$/m.test(trimmed) && !/<USER_REQUEST>/.test(trimmed)) {
        return { type: 'system_preamble', label: 'System Preamble' };
    }
    return null;
}

/** Extract all system-injected context items from USER messages in messagePrompts */
export function extractSystemContextItems(messagePrompts: unknown): GMSystemContextItem[] {
    const items: GMSystemContextItem[] = [];
    if (!Array.isArray(messagePrompts)) { return items; }

    for (let i = 0; i < messagePrompts.length; i++) {
        const item = messagePrompts[i];
        if (!item || typeof item !== 'object') { continue; }
        const rec = item as Record<string, unknown>;
        const source = String(rec.source || '');
        if (source !== 'CHAT_MESSAGE_SOURCE_USER') { continue; }

        const prompt = String(rec.prompt || '');
        if (!prompt) { continue; }

        const classification = classifySystemContext(prompt);
        if (!classification) { continue; }

        // For checkpoints, extract the number
        let checkpointNumber: number | undefined;
        if (classification.type === 'checkpoint') {
            const cpMatch = prompt.match(/CHECKPOINT\s+(\d+)/);
            checkpointNumber = cpMatch ? parseInt(cpMatch[1], 10) : undefined;
        }

        const stepIdx = typeof rec.stepIdx === 'number' && rec.stepIdx >= 0 
            ? rec.stepIdx 
            : (100000 + i * 100 + (checkpointNumber !== undefined ? checkpointNumber : 0));
        const tokens = typeof rec.numTokens === 'number' ? rec.numTokens : 0;

        // Cap full text to avoid UI bloat
        const MAX_TEXT = 12000;
        const fullText = prompt.length > MAX_TEXT
            ? prompt.substring(0, MAX_TEXT) + '\n\n... (truncated)'
            : prompt;

        items.push({
            type: classification.type,
            stepIndex: stepIdx,
            tokens,
            label: classification.label,
            fullText,
            checkpointNumber,
        });
    }
    return items;
}

export function extractPromptData(cm: Record<string, unknown>): {
    promptSnippet: string;
    promptSource: GMPromptSource;
    messagePromptCount: number;
    messageMetadataKeys: string[];
    responseHeaderKeys: string[];
    userMessageAnchors: GMUserMessageAnchor[];
    aiSnippetsByStep: Record<number, string>;
    checkpointSummaries: GMCheckpointSummary[];
    toolCallsByStep: Record<number, string[]>;
    systemContextItems: GMSystemContextItem[];
} {
    const messagePrompts = cm.messagePrompts;
    const messageMetadata = cm.messageMetadata;
    const responseHeader = cm.responseHeader;
    const userMessageAnchors = extractUserMessageAnchors(messagePrompts);
    const aiSnippetsByStep = extractAISnippetsByStep(messagePrompts);
    const checkpointSummaries = extractCheckpointSummaries(messagePrompts);
    const toolCallsByStep = extractToolCallsByStep(messagePrompts);
    const systemContextItems = extractSystemContextItems(messagePrompts);

    const fromPrompts = pickPromptSnippet(messagePrompts);
    if (fromPrompts) {
        return {
            promptSnippet: fromPrompts,
            promptSource: 'messagePrompts',
            messagePromptCount: Array.isArray(messagePrompts) ? messagePrompts.length : 0,
            messageMetadataKeys: messageMetadata && typeof messageMetadata === 'object' && !Array.isArray(messageMetadata)
                ? Object.keys(messageMetadata as Record<string, unknown>)
                : [],
            responseHeaderKeys: responseHeader && typeof responseHeader === 'object' && !Array.isArray(responseHeader)
                ? Object.keys(responseHeader as Record<string, unknown>)
                : [],
            userMessageAnchors,
            aiSnippetsByStep,
            checkpointSummaries,
            toolCallsByStep,
            systemContextItems,
        };
    }

    const fromMetadata = pickPromptSnippet(messageMetadata);
    return {
        promptSnippet: fromMetadata,
        promptSource: fromMetadata ? 'messageMetadata' : 'none',
        messagePromptCount: Array.isArray(messagePrompts) ? messagePrompts.length : 0,
        messageMetadataKeys: messageMetadata && typeof messageMetadata === 'object' && !Array.isArray(messageMetadata)
            ? Object.keys(messageMetadata as Record<string, unknown>)
            : [],
        responseHeaderKeys: responseHeader && typeof responseHeader === 'object' && !Array.isArray(responseHeader)
            ? Object.keys(responseHeader as Record<string, unknown>)
            : [],
        userMessageAnchors,
        aiSnippetsByStep,
        checkpointSummaries,
        toolCallsByStep,
        systemContextItems,
    };
}

// ─── Entry Parsing & Enrichment ──────────────────────────────────────────────

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown>
        : null;
}

function readPath(root: Record<string, unknown>, path: string[]): unknown {
    let current: unknown = root;
    for (const key of path) {
        const rec = asRecord(current);
        if (!rec) { return undefined; }
        current = rec[key];
    }
    return current;
}

function cleanModelCandidate(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function isUnspecifiedModelId(modelId: string): boolean {
    const upper = modelId.trim().toUpperCase();
    return !upper || upper === 'MODEL_UNSPECIFIED' || upper === 'MODEL_PLACEHOLDER_UNSPECIFIED';
}

function resolveConcreteModelId(value: unknown): string {
    const raw = cleanModelCandidate(value);
    if (!raw) { return ''; }
    const resolved = resolveModelId(raw) || raw;
    if (isUnspecifiedModelId(resolved)) { return ''; }
    return resolved.startsWith('MODEL_') ? resolved : '';
}

function isConcreteModelId(modelId: string | undefined): boolean {
    return !!modelId && !!resolveConcreteModelId(modelId);
}

function readModelFromUnknown(value: unknown): string {
    const direct = resolveConcreteModelId(value);
    if (direct) { return direct; }
    const rec = asRecord(value);
    return rec ? resolveConcreteModelId(rec.model) : '';
}

function pickParsedModel(rawModelId: unknown, responseModel: string): { model: string; modelSource: GMModelSource } {
    const directModelId = resolveConcreteModelId(rawModelId);
    if (directModelId) {
        if (responseModel) {
            registerResponseModelAlias(responseModel, directModelId);
        }
        return { model: directModelId, modelSource: 'chatModel' };
    }

    const responseAliasModel = resolveConcreteModelId(responseModel);
    if (responseAliasModel) {
        return { model: responseAliasModel, modelSource: 'responseAlias' };
    }

    return { model: '', modelSource: 'unknown' };
}

function shouldUseFallbackModel(primary: GMCallEntry, fallback: GMCallEntry): boolean {
    if (!isConcreteModelId(fallback.model)) { return false; }
    if (!isConcreteModelId(primary.model)) { return true; }
    const primaryLowTrust = primary.modelSource === 'responseAlias' || primary.modelSource === 'unknown';
    const fallbackHighTrust = fallback.modelSource === 'chatModel' || fallback.modelSource === 'trajectory';
    return primaryLowTrust && fallbackHighTrust;
}

export function extractTrajectoryModelHints(steps: unknown): Map<number, string> {
    const hints = new Map<number, string>();
    if (!Array.isArray(steps)) { return hints; }

    for (let i = 0; i < steps.length; i++) {
        const step = asRecord(steps[i]);
        if (!step) { continue; }
        const stepIndex = typeof step.stepIndex === 'number' && step.stepIndex >= 0
            ? step.stepIndex
            : i;
        const candidates = [
            readPath(step, ['metadata', 'requestedModel']),
            readPath(step, ['metadata', 'requestedModel', 'model']),
            readPath(step, ['metadata', 'generatorModel']),
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'requestedModel']),
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'requestedModel', 'model']),
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'planModel']),
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'modelName']),
        ];
        const model = candidates.map(readModelFromUnknown).find(Boolean);
        if (model && !hints.has(stepIndex)) {
            hints.set(stepIndex, model);
        }
    }

    return hints;
}

function pickTrajectoryModelForCall(call: GMCallEntry, hints: Map<number, string>): string {
    const counts = new Map<string, number>();
    for (const stepIdx of call.stepIndices) {
        const model = hints.get(stepIdx);
        if (model) {
            counts.set(model, (counts.get(model) || 0) + 1);
        }
    }
    if (counts.size === 0 && call.startStepIndex >= 0) {
        return hints.get(call.startStepIndex) || '';
    }
    let bestModel = '';
    let bestCount = 0;
    for (const [model, count] of counts) {
        if (count > bestCount) {
            bestModel = model;
            bestCount = count;
        }
    }
    return bestModel;
}

/** A call date must come from telemetry, never the time an old conversation reloads. */
export function isValidCallTimestamp(value: unknown): value is string {
    // Match dated pricing semantics, but call telemetry must include a time
    // and zone. Date.parse alone normalizes impossible days such as Nov 31.
    if (typeof value !== 'string'
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) { return false; }
    const day = value.slice(0, 10);
    const dayTime = Date.parse(`${day}T00:00:00Z`);
    return Number.isFinite(dayTime) && new Date(dayTime).toISOString().slice(0, 10) === day
        && Number.isFinite(Date.parse(value));
}

interface TrajectoryCallTime {
    stepIndex: number;
    executionId: string;
    timestamp: string;
}

function extractTrajectoryCallTimes(steps: unknown): TrajectoryCallTime[] {
    if (!Array.isArray(steps)) { return []; }
    return steps.flatMap((value, index) => {
        const step = asRecord(value);
        if (!step || step.type !== 'CORTEX_STEP_TYPE_PLANNER_RESPONSE') { return []; }
        const metadata = asRecord(step.metadata);
        if (!metadata) { return []; }
        // The agent hub can publish startedAt at completion time. createdAt is
        // the request's creation time and must retain its original billing day.
        const timestamp = isValidCallTimestamp(metadata.createdAt) ? metadata.createdAt
            : isValidCallTimestamp(metadata.startedAt) ? metadata.startedAt : '';
        if (!timestamp) { return []; }
        const stepIndex = typeof step.stepIndex === 'number' && Number.isSafeInteger(step.stepIndex) && step.stepIndex >= 0
            ? step.stepIndex : index;
        const executionId = typeof metadata.executionId === 'string' ? metadata.executionId
            : typeof step.executionId === 'string' ? step.executionId : '';
        return [{ stepIndex, executionId, timestamp }];
    });
}

function pickTrajectoryTimeForCall(call: GMCallEntry, times: TrajectoryCallTime[]): string {
    const executionMatches = call.executionId ? times.filter(time => time.executionId === call.executionId) : [];
    // Orchestrator reuses one executionId across several planner calls. Intersect
    // that workflow identity with step identity before considering a unique-ID fallback.
    const executionSteps = executionMatches.filter(time => call.stepIndices.includes(time.stepIndex));
    const matches = executionMatches.length > 0
        ? (executionSteps.length > 0 ? executionSteps : call.stepIndices.length === 0 ? executionMatches : [])
        : times.filter(time => call.stepIndices.includes(time.stepIndex)
            && (!call.executionId || !time.executionId || call.executionId === time.executionId));
    // Multiple distinct planner timestamps are ambiguous. Do not assign a call
    // to a day merely because a nearby step happens to be the first in an array.
    const timestamps = new Set(matches.map(time => time.timestamp));
    return timestamps.size === 1 ? [...timestamps][0] : '';
}

export interface TrajectoryOrchestratorRoute {
    startStepIndex: number;
    planModel: string;
    executionModel: string;
}

/**
 * Extract chronological per-turn Orchestrator route segments from trajectory steps
 * (`USER_INPUT.userConfig.plannerConfig.{planModel, planExecuteConfig.executionModel}`).
 */
export function extractTrajectoryOrchestratorRoutes(steps: unknown): TrajectoryOrchestratorRoute[] {
    const routes: TrajectoryOrchestratorRoute[] = [];
    if (!Array.isArray(steps)) { return routes; }

    for (let i = 0; i < steps.length; i++) {
        const step = asRecord(steps[i]);
        if (!step || step.type !== 'CORTEX_STEP_TYPE_USER_INPUT') { continue; }
        const stepIndex = typeof step.stepIndex === 'number' && Number.isSafeInteger(step.stepIndex) && step.stepIndex >= 0
            ? step.stepIndex
            : i;
        const planCandidates = [
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'planModel']),
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'modelName']),
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'requestedModel']),
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'requestedModel', 'model']),
        ];
        const planModel = planCandidates.map(readModelFromUnknown).find(Boolean) || '';
        const executionModel = resolveConcreteModelId(
            readPath(step, ['userInput', 'userConfig', 'plannerConfig', 'planExecuteConfig', 'executionModel']),
        );
        if (!planModel && !executionModel) { continue; }
        routes.push({ startStepIndex: stepIndex, planModel, executionModel });
    }

    return routes;
}

function findActiveRouteForCall(
    call: Pick<GMCallEntry, 'stepIndices' | 'startStepIndex'>,
    routes: readonly TrajectoryOrchestratorRoute[],
): TrajectoryOrchestratorRoute | null {
    if (routes.length === 0) { return null; }
    const step = call.stepIndices.length > 0
        ? call.stepIndices.reduce((first, index) => Math.min(first, index), Infinity)
        : (call.startStepIndex >= 0 ? call.startStepIndex : -1);
    if (step < 0) { return null; }
    let active: TrajectoryOrchestratorRoute | null = null;
    for (const r of routes) {
        if (r.startStepIndex <= step) {
            active = r;
        } else {
            break;
        }
    }
    return active;
}

export function applyTrajectoryModelHints(calls: GMCallEntry[], steps: unknown): GMCallEntry[] {
    if (calls.length === 0) { return calls; }
    const hints = extractTrajectoryModelHints(steps);
    const times = calls.some(call => !isValidCallTimestamp(call.createdAt)) ? extractTrajectoryCallTimes(steps) : [];
    const routes = calls.some(call => !call.executionModel) ? extractTrajectoryOrchestratorRoutes(steps) : [];
    const hasDelegatedRoute = routes.some(r => Boolean(r.executionModel));

    let changed = false;
    const updated = calls.map(call => {
        let enriched = call;
        if (!isValidCallTimestamp(call.createdAt)) {
            const timestamp = pickTrajectoryTimeForCall(call, times);
            if (timestamp) {
                enriched = { ...enriched, createdAt: timestamp };
                changed = true;
            }
        }
        const hasAuthoritativeModel = isConcreteModelId(call.model)
            && call.modelSource !== 'responseAlias'
            && call.modelSource !== 'unknown';
        if (!hasAuthoritativeModel) {
            const model = pickTrajectoryModelForCall(call, hints);
            if (model && model !== call.model) {
                if (call.responseModel) {
                    registerResponseModelAlias(call.responseModel, model);
                }
                changed = true;
                enriched = {
                    ...enriched,
                    model,
                    modelDisplay: normalizeModelDisplayName(model),
                    modelSource: 'trajectory' as GMModelSource,
                };
            }
        }
        // Propagate per-turn plannerConfig.planExecuteConfig.executionModel onto
        // planner calls when lightweight GM metadata omitted plannerConfig.
        if (hasDelegatedRoute && !enriched.executionModel) {
            const route = findActiveRouteForCall(enriched, routes);
            if (route && route.executionModel) {
                const callModelId = resolveConcreteModelId(enriched.model);
                const matchesPlanner = !route.planModel || (callModelId && callModelId === route.planModel);
                if (matchesPlanner) {
                    enriched = { ...enriched, executionModel: route.executionModel };
                    changed = true;
                }
            }
        }
        return enriched;
    });

    return changed ? updated : calls;
}

export function buildGMMatchKey(call: Pick<GMCallEntry, 'executionId' | 'stepIndices' | 'model' | 'responseModel'>): string {
    if (call.executionId) {
        return `exec:${call.executionId}|steps:${[...new Set(call.stepIndices)].sort((a, b) => a - b).join(',')}`;
    }
    return `steps:${call.stepIndices.join(',')}|model:${call.responseModel || call.model}`;
}

export function buildGMArchiveKey(call: Pick<GMCallEntry, 'stepIndices' | 'model' | 'responseModel' | 'createdAt'>): string {
    return `steps:${call.stepIndices.join(',')}|model:${call.responseModel || call.model}|created:${call.createdAt || ''}`;
}

export function mergeGMCallEntries(primary: GMCallEntry, fallback: GMCallEntry): GMCallEntry {
    return mergeCall(primary, fallback, table => Object.keys(table).length);
}

function mergeCall(primary: GMCallEntry, fallback: GMCallEntry, tableSize: (table: object) => number): GMCallEntry {
    const useFallbackPrompt = !primary.promptSnippet && !!fallback.promptSnippet;
    const useFallbackModel = shouldUseFallbackModel(primary, fallback);
    const mergedResponseModel = primary.responseModel || fallback.responseModel;
    const mergedModel = useFallbackModel ? fallback.model : primary.model;
    if (mergedResponseModel && mergedModel) {
        registerResponseModelAlias(mergedResponseModel, mergedModel);
    }
    const primaryReadNull = primary.cacheReadTokensNullable;
    const fallbackReadNull = fallback.cacheReadTokensNullable;
    const primaryCreateNull = primary.cacheCreationTokensNullable;
    const fallbackCreateNull = fallback.cacheCreationTokensNullable;
    const mergedReadNull = primaryReadNull !== undefined && primaryReadNull !== null
        ? primaryReadNull
        : (fallbackReadNull !== undefined ? fallbackReadNull : primaryReadNull);
    const mergedCreateNull = primaryCreateNull !== undefined && primaryCreateNull !== null
        ? primaryCreateNull
        : (fallbackCreateNull !== undefined ? fallbackCreateNull : primaryCreateNull);
    const mergedCacheTelemetryAvailable = (primary.cacheTelemetryAvailable === true || fallback.cacheTelemetryAvailable === true)
        ? true
        : (primary.cacheTelemetryAvailable === false && fallback.cacheTelemetryAvailable === false
            ? false
            : (primary.cacheTelemetryAvailable ?? fallback.cacheTelemetryAvailable));
    const useFallbackCacheCounts = primary.cacheTelemetryAvailable === false && fallback.cacheTelemetryAvailable === true;
    let five = primary.cacheCreation5mTokens ?? fallback.cacheCreation5mTokens;
    let hour = primary.cacheCreation1hTokens ?? fallback.cacheCreation1hTokens;
    // A known total (including zero) can rule out combining two observations
    // of the same writes under different lifetimes. Prefer the fresh evidence.
    if (mergedCreateNull != null && (five ?? 0) + (hour ?? 0) > mergedCreateNull) {
        five = primary.cacheCreation5mTokens;
        hour = primary.cacheCreation1hTokens;
    }
    const creation = useFallbackCacheCounts ? fallback.cacheCreationTokens : mergedCreateNull ?? primary.cacheCreationTokens;

    return {
        ...primary,
        model: mergedModel,
        modelDisplay: useFallbackModel ? fallback.modelDisplay : primary.modelDisplay,
        modelSource: useFallbackModel ? fallback.modelSource : primary.modelSource,
        responseModel: mergedResponseModel,
        modelAccuracy: mergedResponseModel ? 'exact' : primary.modelAccuracy,
        cacheReadTokens: useFallbackCacheCounts
            ? fallback.cacheReadTokens
            : (mergedReadNull !== undefined && mergedReadNull !== null ? mergedReadNull : primary.cacheReadTokens),
        cacheCreationTokens: Math.max(creation, (five ?? 0) + (hour ?? 0)),
        ...((five !== undefined || hour !== undefined) && cacheWriteSplit(five, hour)),
        ...(mergedReadNull !== undefined ? { cacheReadTokensNullable: mergedReadNull } : {}),
        ...(mergedCreateNull !== undefined ? { cacheCreationTokensNullable: mergedCreateNull } : {}),
        ...(mergedCacheTelemetryAvailable !== undefined ? { cacheTelemetryAvailable: mergedCacheTelemetryAvailable } : {}),
        systemPromptSnippet: primary.systemPromptSnippet || fallback.systemPromptSnippet,
        // A reported tool list is a snapshot. A union would retain retired tools on refresh.
        toolCount: primary.toolNames.length ? primary.toolCount : Math.max(primary.toolCount, fallback.toolCount),
        toolNames: uniqueStrings(primary.toolNames.length ? primary.toolNames : fallback.toolNames),
        promptSectionTitles: primary.promptSectionTitles.length >= fallback.promptSectionTitles.length
            ? primary.promptSectionTitles
            : fallback.promptSectionTitles,
        promptSnippet: useFallbackPrompt ? fallback.promptSnippet : primary.promptSnippet,
        promptSource: useFallbackPrompt ? fallback.promptSource : primary.promptSource,
        messagePromptCount: Math.max(primary.messagePromptCount, fallback.messagePromptCount),
        messageMetadataKeys: primary.messageMetadataKeys.length > 0
            ? primary.messageMetadataKeys
            : fallback.messageMetadataKeys,
        responseHeaderKeys: primary.responseHeaderKeys.length > 0
            ? primary.responseHeaderKeys
            : fallback.responseHeaderKeys,
        userMessageAnchors: primary.userMessageAnchors.length > 0
            ? primary.userMessageAnchors
            : fallback.userMessageAnchors,
        aiSnippetsByStep: tableSize(primary.aiSnippetsByStep) > 0
            ? primary.aiSnippetsByStep
            : fallback.aiSnippetsByStep,
        checkpointSummaries: primary.checkpointSummaries.length > 0
            ? primary.checkpointSummaries
            : fallback.checkpointSummaries,
        systemContextItems: primary.systemContextItems.length > 0
            ? primary.systemContextItems
            : fallback.systemContextItems,
        toolCallsByStep: tableSize(primary.toolCallsByStep) > 0
            ? primary.toolCallsByStep
            : fallback.toolCallsByStep,
        stopReason: primary.stopReason || fallback.stopReason,
        createdAt: isValidCallTimestamp(primary.createdAt) ? primary.createdAt
            : isValidCallTimestamp(fallback.createdAt) ? fallback.createdAt : primary.createdAt || fallback.createdAt,
        latestStableMessageIndex: primary.latestStableMessageIndex || fallback.latestStableMessageIndex,
        startStepIndex: primary.startStepIndexReported === false ? fallback.startStepIndex : primary.startStepIndex,
        startStepIndexReported: primary.startStepIndexReported === false ? fallback.startStepIndexReported : primary.startStepIndexReported,
        checkpointIndex: primary.checkpointIndex || fallback.checkpointIndex,
        ...(primary.executionModel || fallback.executionModel
            ? { executionModel: primary.executionModel || fallback.executionModel } : {}),
        ...(primary.modelDisplayName || fallback.modelDisplayName
            ? { modelDisplayName: primary.modelDisplayName || fallback.modelDisplayName } : {}),
    };
}

type BroadcastField = 'aiSnippetsByStep' | 'toolCallsByStep' | 'userMessageAnchors'
    | 'checkpointSummaries' | 'systemContextItems';

// Index row positions, not object identities. Repeated steps within one row
// are harmless, but two rows claiming a key make it ambiguous (null).
function preferredMatches(calls: GMCallEntry[], candidates: GMCallEntry[]) {
    const exact = new Map<string, number | null>();
    const byExecution = new Map<string, number | null>();
    const byStep = new Map<string, number | null>();
    const add = (index: Map<string, number | null>, key: string, i: number) => {
        const previous = index.get(key);
        index.set(key, previous === undefined || previous === i ? i : null);
    };
    candidates.forEach((candidate, i) => {
        const { executionId, stepIndices } = candidate;
        if (stepIndices.length) { add(exact, buildGMMatchKey(candidate), i); }
        if (!executionId) { return; }
        add(byExecution, executionId, i);
        for (const step of stepIndices) { add(byStep, `${executionId}:${step}`, i); }
    });

    return calls.map(call => {
        const { executionId, stepIndices } = call;
        if (stepIndices.length) {
            const match = exact.get(buildGMMatchKey(call));
            if (match !== undefined) { return match; }
        }
        if (!executionId) { return; }
        const only = byExecution.get(executionId);
        if (!stepIndices.length || (only != null && !candidates[only].stepIndices.length)) { return only; }

        let overlap: number | undefined;
        for (const step of stepIndices) {
            const index = byStep.get(`${executionId}:${step}`);
            if (index === undefined) { continue; }
            if (index === null || (overlap !== undefined && overlap !== index)) { return; }
            overlap = index;
        }
        return overlap;
    });
}

/** Only transfer call-specific fields when both rows uniquely select each other.
 * Exact steps outrank overlaps. A stepless row requires a singleton execution on both sides. */
export function matchGMCalls(calls: GMCallEntry[], candidates: GMCallEntry[]): (GMCallEntry | undefined)[] {
    const forward = preferredMatches(calls, candidates);
    const reverse = preferredMatches(candidates, calls);
    return forward.map((j, i) => j != null && reverse[j] === i ? candidates[j] : undefined);
}

// Shared tables may change between polls. Count them once per synchronous merge.
function createTableSizer() {
    const sizes = new Map<object, number>();
    return (table: object): number => {
        const known = sizes.get(table);
        if (known !== undefined) { return known; }
        const size = Object.keys(table).length;
        sizes.set(table, size);
        return size;
    };
}

/** Apply previous data to the same row positions matched before fresh enrichment. */
export function mergeMatchedGMCalls(calls: GMCallEntry[], matches: (GMCallEntry | undefined)[]): GMCallEntry[] {
    const tableSize = createTableSizer();
    return calls.map((call, i) => {
        const previous = matches[i];
        if (!previous) { return call; }
        const merged = mergeCall(call, previous, tableSize);
        if (previous.modelAccuracy === 'exact') { merged.modelAccuracy = 'exact'; }
        return merged;
    });
}

export function maybeEnrichCallsFromTrajectory(calls: GMCallEntry[], embeddedCalls: GMCallEntry[]): GMCallEntry[] {
    if (calls.length === 0 || embeddedCalls.length === 0) { return calls; }

    const tableSize = createTableSizer();
    const matches = matchGMCalls(calls, embeddedCalls);
    const merged = calls.map((call, i) => {
        const embedded = matches[i];
        // Broadcast only into owned rows, including unmatched ones.
        return embedded ? mergeCall(call, embedded, tableSize) : { ...call };
    });

    // First richest wins. Equal-length rows keep their own contents.
    function broadcast<K extends BroadcastField>(field: K, size: (table: GMCallEntry[K]) => number): void {
        let best = merged[0][field];
        let largest = size(best);
        for (const batch of [merged, embeddedCalls]) {
            for (const row of batch) {
                const n = size(row[field]);
                if (n > largest) { best = row[field]; largest = n; }
            }
        }
        if (largest) {
            for (const row of merged) {
                if (size(row[field]) < largest) { row[field] = best; }
            }
        }
    }
    broadcast('aiSnippetsByStep', tableSize);
    broadcast('checkpointSummaries', rows => rows.length);
    broadcast('toolCallsByStep', tableSize);
    broadcast('userMessageAnchors', rows => rows.length);
    broadcast('systemContextItems', rows => rows.length);
    return merged;
}

export function shouldEnrichConversation(stepCount: number, calls: GMCallEntry[]): boolean {
    if (calls.some(call => !isValidCallTimestamp(call.createdAt))) { return true; }
    if (calls.some(call => call.modelAccuracy === 'placeholder')) {
        return true;
    }
    if (calls.some(call => !isConcreteModelId(call.model) || call.modelSource === 'responseAlias' || call.modelSource === 'unknown')) {
        return true;
    }
    // Conversations with checkpoints have been context-compressed;
    // enrichment is needed to extract checkpoint summaries from messagePrompts
    // (only available in GetCascadeTrajectory, not the lightweight GM metadata API).
    if (calls.some(call => call.checkpointIndex > 0)) {
        return true;
    }
    // GetCascadeTrajectoryGeneratorMetadata (lightweight API) does NOT include
    // messagePrompts, so userMessageAnchors will always be empty without enrichment.
    // Trigger enrichment when calls exist but no user anchors were found — this
    // ensures the first user prompt and system injections (Conversation History)
    // are captured in the timeline for new/short conversations.
    if (calls.length > 0 && calls.every(call => call.userMessageAnchors.length === 0)) {
        return true;
    }
    return stepCount >= 350;
}

function parseCompletionConfig(cc: Record<string, unknown> | undefined): GMCompletionConfig | null {
    if (!cc || typeof cc !== 'object') { return null; }
    const stopPatterns = cc.stopPatterns as unknown[];
    return {
        maxTokens: parseInt0(cc.maxTokens as string),
        temperature: typeof cc.temperature === 'number' ? cc.temperature : 0,
        firstTemperature: typeof cc.firstTemperature === 'number' ? cc.firstTemperature : 0,
        topK: parseInt0(cc.topK as string),
        topP: typeof cc.topP === 'number' ? cc.topP : 0,
        numCompletions: parseInt0(cc.numCompletions as string),
        stopPatternCount: Array.isArray(stopPatterns) ? stopPatterns.length : 0,
    };
}

export function parseGMEntry(gm: Record<string, unknown>): GMCallEntry {
    const cm = (gm.chatModel || {}) as Record<string, unknown>;
    const usage = (cm.usage || {}) as Record<string, unknown>;
    const csm = (cm.chatStartMetadata || {}) as Record<string, unknown>;
    const cwm = (csm.contextWindowMetadata || {}) as Record<string, unknown>;

    // Credits
    let credits = 0;
    let creditType = '';
    const consumedCredits = cm.consumedCredits as Record<string, string>[] | undefined;
    if (Array.isArray(consumedCredits) && consumedCredits.length > 0) {
        credits = parseInt0(consumedCredits[0].creditAmount);
        creditType = consumedCredits[0].creditType || '';
    }

    const responseModel = cleanModelCandidate(cm.responseModel);
    const parsedModel = pickParsedModel(cm.model, responseModel);
    const modelId = parsedModel.model;
    const modelAccuracy: GMModelAccuracy = responseModel ? 'exact' : 'placeholder';

    // Model DNA fields
    const completionConfig = parseCompletionConfig(cm.completionConfig as Record<string, unknown>);

    const systemPrompt = (cm.systemPrompt as string) || '';
    const systemPromptSnippet = systemPrompt.length > 120
        ? systemPrompt.substring(0, 120) + '...'
        : systemPrompt;

    const tools = (cm.tools as Record<string, unknown>[]) || [];
    const toolNames = tools.map(t => (t.name as string) || '?');

    const promptSections = (cm.promptSections as Record<string, unknown>[]) || [];
    const promptSectionTitles = promptSections.map(p => (p.title as string) || '?');
    const promptData = extractPromptData(cm);

    const errorMessage = (gm.error as string) || '';

    // ── retryInfos aggregation ─────────────────────────────────────────────
    // IMPORTANT: cm.retries is "total attempts" (includes the successful one),
    // NOT "failed retry count". E.g. retries=1 means first-try success (0 failures).
    // We derive the TRUE retry count from retryInfos entries that have an error field.
    let retryTokensIn = 0, retryTokensOut = 0, retryCredits = 0;
    const retryErrors: string[] = [];
    const retryInfos = cm.retryInfos as Record<string, unknown>[] | undefined;
    if (Array.isArray(retryInfos)) {
        for (const ri of retryInfos) {
            let errMsg = ri.error as string;
            if (!errMsg) { continue; } // Skip successful attempt entry
            // API bug cleanup: server sometimes doubles the error text as "MSG: MSG"
            errMsg = deduplicateApiErrorText(errMsg);
            retryErrors.push(errMsg);
            const ru = (ri.usage || {}) as Record<string, unknown>;
            retryTokensIn += parseInt0(ru.inputTokens as string);
            retryTokensOut += parseInt0(ru.outputTokens as string);
            const rCredits = ri.consumedCredits as Record<string, string>[] | undefined;
            if (Array.isArray(rCredits)) {
                for (const rc of rCredits) { retryCredits += parseInt0(rc.creditAmount); }
            }
        }
    }
    // retries = number of FAILED attempts (entries with errors in retryInfos).
    // Fallback: if no retryInfos but cm.retries > 1, use cm.retries - 1 (subtract the successful attempt).
    const cmRetries = parseInt0(cm.retries as string);
    let retries = retryErrors.length;
    if ((!Array.isArray(retryInfos) || retryInfos.length === 0) && retries === 0 && cmRetries > 1) {
        retries = cmRetries - 1;
    }

    // ── stopReason ─────────────────────────────────────────────────────────
    const stopReason = (cm.stopReason as string) || '';

    // ── timeSinceLastInvocation ────────────────────────────────────────────
    const timeSinceLastInvocation = parseDuration(csm.timeSinceLastInvocation as string);

    // ── tokenBreakdown groups ─────────────────────────────────────────────
    const tokenBreakdownGroups: TokenBreakdownGroup[] = [];
    const tb = (cwm.tokenBreakdown || {}) as Record<string, unknown>;
    const tbGroups = (tb.groups || []) as Record<string, unknown>[];
    for (const g of tbGroups) {
        const children = ((g.children || []) as Record<string, unknown>[]).map(c => ({
            name: (c.name as string) || '',
            tokens: typeof c.numTokens === 'number' ? c.numTokens : parseInt0(c.numTokens as string),
        }));
        tokenBreakdownGroups.push({
            name: (g.name as string) || '',
            type: (g.type as string) || '',
            tokens: typeof g.numTokens === 'number' ? g.numTokens : parseInt0(g.numTokens as string),
            children,
        });
    }

    // Legacy planner thresholds take precedence. The current agent hub omits
    // that field and reports the actual capacity in chat-start metadata.
    const pc = (gm.plannerConfig || {}) as Record<string, unknown>;
    const contextWindowCapacity = parseContextCapacity(pc.truncationThresholdTokens)
        || parseContextCapacity(cwm.maxContextTokens);
    const executionModel = resolveConcreteModelId(readPath(gm, ['plannerConfig', 'planExecuteConfig', 'executionModel']));
    const modelDisplayName = cleanModelCandidate(cm.modelDisplayName);

    const reportedStart = parseOptionalNonNegInt(csm.startStepIndex);
    const parsedCacheRead = parseOptionalNonNegInt(usage.cacheReadTokens);
    const parsedCacheCreation = parseOptionalNonNegInt(usage.cacheCreationTokens);
    const five = explicitWriteCount(usage.cacheCreation5mTokens ?? usage.cache_creation_5m_tokens
        ?? usage.cacheCreationTokens5m ?? usage.cache_creation_tokens_5m ?? usage.cacheWrite5mTokens ?? usage.cache_write_5m_tokens);
    const hour = explicitWriteCount(usage.cacheCreation1hTokens ?? usage.cache_creation_1h_tokens
        ?? usage.cacheCreationTokens1h ?? usage.cache_creation_tokens_1h ?? usage.cacheWrite1hTokens ?? usage.cache_write_1h_tokens);
    const cacheTelemetryAvailable = parsedCacheRead !== null || parsedCacheCreation !== null || five !== undefined || hour !== undefined;

    return {
        stepIndices: parseGeneratorStepIndices(gm.stepIndices),
        executionId: (gm.executionId as string) || '',
        model: modelId,
        modelDisplay: normalizeModelDisplayName(modelId || responseModel || cleanModelCandidate(cm.model)),
        responseModel,
        modelAccuracy,
        modelSource: parsedModel.modelSource,
        inputTokens: parseInt0(usage.inputTokens as string),
        outputTokens: parseInt0(usage.outputTokens as string),
        thinkingTokens: parseInt0(usage.thinkingOutputTokens as string),
        responseTokens: parseInt0(usage.responseOutputTokens as string),
        cacheReadTokens: parsedCacheRead ?? 0,
        cacheCreationTokens: Math.max(parsedCacheCreation ?? 0, (five ?? 0) + (hour ?? 0)),
        cacheReadTokensNullable: parsedCacheRead,
        cacheCreationTokensNullable: parsedCacheCreation,
        cacheTelemetryAvailable,
        apiProvider: (usage.apiProvider as string) || '',
        ttftSeconds: parseDuration(cm.timeToFirstToken as string),
        streamingSeconds: parseDuration(cm.streamingDuration as string),
        credits,
        creditType,
        hasError: !!(errorMessage),
        errorMessage,
        contextTokensUsed: (cwm?.estimatedTokensUsed as number) || 0,
        completionConfig,
        systemPromptSnippet,
        toolCount: tools.length,
        toolNames,
        promptSectionTitles,
        promptSnippet: promptData.promptSnippet,
        promptSource: promptData.promptSource,
        messagePromptCount: promptData.messagePromptCount,
        messageMetadataKeys: promptData.messageMetadataKeys,
        responseHeaderKeys: promptData.responseHeaderKeys,
        userMessageAnchors: promptData.userMessageAnchors,
        aiSnippetsByStep: promptData.aiSnippetsByStep,
        retries,
        stopReason,
        retryTokensIn,
        retryTokensOut,
        retryCredits,
        retryErrors,
        timeSinceLastInvocation,
        tokenBreakdownGroups,
        createdAt: (csm.createdAt as string) || '',
        latestStableMessageIndex: parseInt0(csm.latestStableMessageIndex),
        startStepIndex: reportedStart ?? 0,
        startStepIndexReported: reportedStart !== null,
        checkpointIndex: parseInt0(csm.checkpointIndex),
        checkpointSummaries: promptData.checkpointSummaries,
        systemContextItems: promptData.systemContextItems,
        toolCallsByStep: promptData.toolCallsByStep,
        contextWindowCapacity,
        ...(executionModel ? { executionModel } : {}),
        ...(modelDisplayName ? { modelDisplayName } : {}),
        ...((five !== undefined || hour !== undefined) && cacheWriteSplit(five, hour)),
    };
}

/** Extract checkpoint summaries directly from CORTEX_STEP_TYPE_CHECKPOINT steps in trajectory */
export function extractCheckpointsFromTrajectorySteps(steps: unknown): GMCheckpointSummary[] {
    const summaries: GMCheckpointSummary[] = [];
    if (!Array.isArray(steps)) { return summaries; }

    let checkpointSeq = 1;
    for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        if (!step || typeof step !== 'object') { continue; }
        const stepType = String(step.type || '');
        if (!stepType.includes('CHECKPOINT')) { continue; }

        const cp = step.checkpoint as Record<string, unknown> | undefined;
        if (!cp) { continue; }

        const meta = (step.metadata || {}) as Record<string, unknown>;
        const modelUsage = (meta.modelUsage || {}) as Record<string, unknown>;
        const inTok = typeof modelUsage.inputTokens === 'number' ? modelUsage.inputTokens : parseInt(String(modelUsage.inputTokens || '0'), 10);

        // 提取 checkpoint 编号，如果拿不到就按出现顺序自增
        let checkpointNumber = typeof cp.checkpointIndex === 'number' ? cp.checkpointIndex : undefined;
        if (checkpointNumber === undefined && cp.intentOnly === true) {
            checkpointNumber = 0; // 第0次，生成意图
        } else if (checkpointNumber === undefined) {
            checkpointNumber = checkpointSeq++;
        }

        // 拼装比以前还要精美详细的 fullText！
        const userIntent = cp.userIntent ? String(cp.userIntent) : '';
        const sessionSummary = cp.sessionSummary ? String(cp.sessionSummary) : '';
        const userRequests = cp.userRequests as unknown;
        const fileDiffs = cp.trajectoryFileDiffs as Array<Record<string, unknown>> | undefined;

        let formattedText = ``;
        if (cp.intentOnly === true) {
            formattedText += `### 意图与摘要生成 (Intent Only)\n`;
        } else {
            formattedText += `### 上下文压缩 (Full Checkpoint)\n`;
        }

        if (userIntent) {
            formattedText += `**所含意图 (Intent)**:\n${userIntent}\n\n`;
        }

        if (sessionSummary) {
            formattedText += `**会话总结 (Session Summary)**:\n${sessionSummary}\n\n`;
        }

        if (userRequests) {
            const reqs = Array.isArray(userRequests) ? userRequests : [String(userRequests)];
            if (reqs.length > 0) {
                formattedText += `**所含请求 (Requests)**:\n${reqs.map(r => `- ${r}`).join('\n')}\n\n`;
            }
        }

        if (fileDiffs && fileDiffs.length > 0) {
            formattedText += `**代码文件变更 (File Diffs)**:\n`;
            for (const fd of fileDiffs) {
                const fPath = fd.filePath || fd.path || '';
                if (fPath) {
                    formattedText += `- ${fPath}\n`;
                }
            }
        }

        const stepIndex = typeof step.stepIndex === 'number' && step.stepIndex >= 0 
            ? step.stepIndex 
            : (100000 + i * 100 + checkpointNumber);

        summaries.push({
            checkpointNumber,
            stepIndex,
            tokens: inTok > 0 ? inTok : (typeof cp.tokens === 'number' ? cp.tokens : 0),
            fullText: formattedText.trim()
        });
    }

    return summaries.sort((a, b) => a.checkpointNumber - b.checkpointNumber);
}


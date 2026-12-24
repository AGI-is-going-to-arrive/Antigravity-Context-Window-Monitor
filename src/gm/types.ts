// ─── GM Types ────────────────────────────────────────────────────────────────
// All type definitions for GM (Generator Metadata) tracking.

import { MAX_TRAJECTORY_STEPS } from '../constants';
import { count, projectionFailure } from '../core/v2-schemas';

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

export function parseGeneratorStepIndex(value: unknown): number | null {
    const index = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    return typeof index === 'number' && Number.isSafeInteger(index) && index >= 0 && index <= MAX_TRAJECTORY_STEPS ? index : null;
}

export function parseGeneratorStepIndices(raw: unknown): number[] {
    if (!Array.isArray(raw)) { return []; }
    const indices: number[] = [];
    for (const value of raw) {
        const index = parseGeneratorStepIndex(value);
        if (index !== null) { indices.push(index); }
    }
    return indices;
}

/** completionConfig extracted from chatModel */
export interface GMCompletionConfig {
    maxTokens: number;
    temperature: number;
    firstTemperature: number;
    topK: number;
    topP: number;
    numCompletions: number;
    stopPatternCount: number;
}

/** Token source breakdown group from chatStartMetadata.contextWindowMetadata.tokenBreakdown */
export interface TokenBreakdownGroup {
    name: string;     // e.g. "System Prompt", "Chat Messages"
    type: string;     // e.g. TOKEN_TYPE_SYSTEM_PROMPT
    tokens: number;
    children: { name: string; tokens: number }[];
}

export type GMModelAccuracy = 'exact' | 'placeholder';
export type GMModelSource = 'chatModel' | 'trajectory' | 'responseAlias' | 'unknown';
export type GMPromptSource = 'none' | 'messagePrompts' | 'messageMetadata';

export interface GMUserMessageAnchor {
    stepIndex: number;
    text: string;
}

/** Checkpoint summary extracted from {{ CHECKPOINT N }} messages in messagePrompts */
export interface GMCheckpointSummary {
    /** Checkpoint number (e.g. 21 from {{ CHECKPOINT 21 }}) */
    checkpointNumber: number;
    /** Step index where this checkpoint was injected */
    stepIndex: number;
    /** Token count consumed by this checkpoint message */
    tokens: number;
    /** Full checkpoint text (USER Objective + Session Summary + Code Summary) */
    fullText: string;
}

/** System context item type for the Context Intelligence viewer */
export type GMSystemContextType =
    | 'checkpoint'       // {{ CHECKPOINT N }}
    | 'context_injection' // # Conversation History
    | 'user_info'        // <user_information>
    | 'user_rules'       // <user_rules>
    | 'mcp_servers'      // <mcp_servers>
    | 'workflows'        // <workflows>
    | 'artifacts'        // <artifacts>
    | 'ephemeral'        // <EPHEMERAL_MESSAGE>
    | 'system_preamble'; // other system-injected content

/** A system-injected context item extracted from messagePrompts USER entries */
export interface GMSystemContextItem {
    /** Classification of the system context */
    type: GMSystemContextType;
    /** Step index where this item was injected */
    stepIndex: number;
    /** Token count consumed by this item */
    tokens: number;
    /** Short display label for UI */
    label: string;
    /** Full text content for viewer expansion */
    fullText: string;
    /** Checkpoint number (only for type='checkpoint') */
    checkpointNumber?: number;
}

/** Explicit subsets of cacheCreationTokens. An omitted lifetime is unknown. */
export interface CacheWriteSplit {
    cacheCreation5mTokens?: number;
    cacheCreation1hTokens?: number;
}

export interface CacheWriteTotals {
    totalCacheCreation5m?: number;
    totalCacheCreation1h?: number;
}

function isWriteCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function cacheWriteSplit(five: unknown, hour: unknown): CacheWriteSplit {
    const split: CacheWriteSplit = {};
    if (isWriteCount(five)) { split.cacheCreation5mTokens = five; }
    if (isWriteCount(hour)) { split.cacheCreation1hTokens = hour; }
    return split;
}

export function addCacheWriteSplit(target: CacheWriteSplit, source: CacheWriteSplit): void {
    if (isWriteCount(source.cacheCreation5mTokens)) {
        target.cacheCreation5mTokens = (target.cacheCreation5mTokens ?? 0) + source.cacheCreation5mTokens;
    }
    if (isWriteCount(source.cacheCreation1hTokens)) {
        target.cacheCreation1hTokens = (target.cacheCreation1hTokens ?? 0) + source.cacheCreation1hTokens;
    }
}

export function addCacheWriteTotals(target: CacheWriteTotals, five?: number, hour?: number): void {
    if (isWriteCount(five)) { target.totalCacheCreation5m = (target.totalCacheCreation5m ?? 0) + five; }
    if (isWriteCount(hour)) { target.totalCacheCreation1h = (target.totalCacheCreation1h ?? 0) + hour; }
}

export function cacheWriteTotals(five?: number, hour?: number): CacheWriteTotals {
    const totals: CacheWriteTotals = {};
    addCacheWriteTotals(totals, five, hour);
    return totals;
}

/** A single LLM invocation entry from generatorMetadata */
export interface GMCallEntry extends CacheWriteSplit {
    stepIndices: number[];
    executionId: string;
    model: string;           // e.g. MODEL_PLACEHOLDER_M26
    modelDisplay: string;    // e.g. Claude Opus 4
    responseModel: string;   // e.g. claude-opus-4-6-thinking
    modelAccuracy: GMModelAccuracy;
    /** Field that supplied the canonical model ID. chatModel is authoritative. */
    modelSource?: GMModelSource;
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    responseTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
    apiProvider: string;     // e.g. API_PROVIDER_ANTHROPIC_VERTEX
    ttftSeconds: number;
    streamingSeconds: number;
    credits: number;
    creditType: string;
    hasError: boolean;
    errorMessage: string;
    /** Context window usage at call time (if available) */
    contextTokensUsed: number;
    /** Model configuration parameters */
    completionConfig: GMCompletionConfig | null;
    /** First N chars of system prompt (if available) */
    systemPromptSnippet: string;
    /** Number of tools available */
    toolCount: number;
    /** Tool names list */
    toolNames: string[];
    /** Prompt section titles */
    promptSectionTitles: string[];
    /** Best-effort prompt snippet recovered from GM payload */
    promptSnippet: string;
    /** Which GM field produced promptSnippet */
    promptSource: GMPromptSource;
    /** Number of messagePrompts entries if present */
    messagePromptCount: number;
    /** messageMetadata top-level keys */
    messageMetadataKeys: string[];
    /** responseHeader top-level keys */
    responseHeaderKeys: string[];
    /** Explicit user messages recovered from messagePrompts */
    userMessageAnchors: GMUserMessageAnchor[];
    /** Per-step AI response snippets extracted from messagePrompts SYSTEM messages.
     *  Key = stepIdx from messageMetadata, Value = cleaned prompt text. */
    aiSnippetsByStep: Record<number, string>;
    /** Number of retries for this call */
    retries: number;
    /** Stop reason from plannerResponse (e.g. STOP_REASON_STOP_PATTERN) */
    stopReason: string;
    /** Retry overhead: total input tokens wasted across all retries */
    retryTokensIn: number;
    /** Retry overhead: total output tokens wasted across all retries */
    retryTokensOut: number;
    /** Retry overhead: total credits consumed by retries */
    retryCredits: number;
    /** Retry error messages */
    retryErrors: string[];
    /** Seconds since last LLM invocation */
    timeSinceLastInvocation: number;
    /** Token breakdown groups: context composition at call time */
    tokenBreakdownGroups: TokenBreakdownGroup[];
    /** chatStartMetadata.createdAt */
    createdAt: string;
    /** chatStartMetadata.latestStableMessageIndex */
    latestStableMessageIndex: number;
    /** chatStartMetadata.startStepIndex, with numeric zero retained for legacy consumers. */
    startStepIndex: number;
    /** False when the numeric fallback was used instead of a reported step. */
    startStepIndexReported?: boolean;
    /** chatStartMetadata.checkpointIndex */
    checkpointIndex: number;
    /** Checkpoint summaries extracted from messagePrompts */
    checkpointSummaries: GMCheckpointSummary[];
    /** System context items extracted from messagePrompts (for Context Intelligence viewer) */
    systemContextItems: GMSystemContextItem[];
    /** Account email that triggered this call (for multi-account isolation) */
    accountEmail?: string;
    /** True when accountEmail was fallback-stamped on post-switch/historical hydration rather than verified live ownership. */
    accountInferred?: boolean;
    /** Per-step AI tool invocations: stepIdx → tool names invoked at that step.
     *  Extracted from messagePrompts SYSTEM entries' toolCalls[]. */
    toolCallsByStep: Record<number, string[]>;
    /** Context window truncation threshold from plannerConfig (e.g. 160000) */
    contextWindowCapacity: number;
    /** Configured execution model from plannerConfig.planExecuteConfig.executionModel (dynamic Orchestrator). */
    executionModel?: string;
    /** Optional raw display name emitted by newer LS payloads (chatModel.modelDisplayName). */
    modelDisplayName?: string;
}

/** Aggregated per-model statistics */
export interface GMModelStats extends CacheWriteTotals {
    callCount: number;
    stepsCovered: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalThinkingTokens: number;
    totalCacheRead: number;
    totalCacheCreation: number;
    totalCredits: number;
    avgTTFT: number;        // seconds
    minTTFT: number;
    maxTTFT: number;
    avgStreaming: number;    // seconds
    cacheHitRate: number;   // fraction of calls with cache > 0
    /** Number of calls with valid ttftSeconds > 0 (prevents 0-TTFT dilution on merge) */
    ttftSampleCount?: number;
    /** Number of calls with valid streamingSeconds > 0 (prevents 0-streaming dilution on merge) */
    streamingSampleCount?: number;
    /** Calls contributing to the timed sums. Legacy summaries may omit this count. */
    speedSampleCount?: number;
    /** Sum of outputTokens across valid decode measurements, excluding suspected buffered bursts */
    timedOutputTokens?: number;
    /** Sum of streamingSeconds across speed-valid calls */
    timedStreamingSeconds?: number;
    /** Number of calls with cacheReadTokens > 0 */
    cacheHitCalls?: number;
    responseModel: string;
    apiProvider: string;
    /** Model DNA: completionConfig (latest seen) */
    completionConfig: GMCompletionConfig | null;
    /** Whether system prompt was seen for this model */
    hasSystemPrompt: boolean;
    /** Number of tools available */
    toolCount: number;
    /** Names of prompt sections */
    promptSectionTitles: string[];
    /** Total retries across all calls */
    totalRetries: number;
    /** Total error count */
    errorCount: number;
    /** Number of calls that consumed credits (credits > 0) */
    creditCallCount: number;
    /** Calls with exact responseModel */
    exactCallCount: number;
    /** Calls that only expose placeholder model IDs */
    placeholderOnlyCalls: number;
    /** Context window truncation threshold from plannerConfig (e.g. 160000) */
    contextWindowCapacity: number;
}

/** Per-conversation GM data */
export interface GMConversationData {
    cascadeId: string;
    /** Backend trajectory owning the cached enrichment. Older snapshots omit this. */
    trajectoryId?: string;
    title: string;
    totalSteps: number;
    calls: GMCallEntry[];
    /** Max calls observed for this conversation across rewinds/reloads. */
    lifetimeCalls?: number;
    /** True when `calls` reflects a live GM fetch rather than a stripped stub after `reset()` / `restore()`. */
    hydrated?: boolean;
    /** True when the trajectory is currently actively running (`CASCADE_RUN_STATUS_RUNNING`). */
    isRunning?: boolean;
    /** True when trailing unfinalized/nostep calls should be deferred (`isRunning` or live `status === 'unknown'` manifest worker; #53.4). */
    deferTrailingInFlight?: boolean;
    coveredSteps: number;
    coverageRate: number;   // coveredSteps / totalSteps
    /** Deduplicated checkpoint summaries across all calls in this conversation */
    checkpointSummaries: GMCheckpointSummary[];
    /** Deduplicated system context items across all calls (for Context Intelligence viewer) */
    systemContextItems?: GMSystemContextItem[];
    /** Credits consumed by current account only (account-filtered). Undefined = not computed. */
    accountCredits?: number;
}

/** Full GM summary for UI rendering */
export interface GMSummary extends CacheWriteTotals {
    conversations: GMConversationData[];
    modelBreakdown: Record<string, GMModelStats>;
    totalCalls: number;
    totalStepsCovered: number;
    totalCredits: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalCacheRead: number;
    totalCacheCreation: number;
    totalThinkingTokens: number;
    /** Context growth data points: step → tokens */
    contextGrowth: { step: number; tokens: number; model: string }[];
    fetchedAt: string;
    /** Global retry overhead: total tokens wasted (input + output) */
    totalRetryTokens: number;
    /** Global retry overhead: credits consumed */
    totalRetryCredits: number;
    /** Global retry count */
    totalRetryCount: number;
    /** Latest token breakdown snapshot (from most recent GM entry) */
    latestTokenBreakdown: TokenBreakdownGroup[];
    /** Stop reason distribution: reason → count */
    stopReasonCounts: Record<string, number>;
    /** Retry error code distribution: parsed error code → count (e.g. '429' → 3, '503' → 1, 'stream_error' → 2) */
    retryErrorCodes: Record<string, number>;
    /** Most recent error messages (capped, newest first) for error detail display */
    recentErrors: string[];
    /** Structured recent error entries with parsed error code + timestamp for enhanced UI */
    recentErrorEntries?: RecentErrorEntry[];
    /** Tool invocation frequency: tool name → call count (from messagePrompts SYSTEM toolCalls) */
    toolCallCounts: Record<string, number>;
    /** Per-conversation tool call counts: cascadeId → { toolName → count }.
     *  Immune to quota-reset archival, used for +x delta rendering in UI. */
    toolCallCountsByConv?: Record<string, Record<string, number>>;
    /** Per-conversation error code counts: cascadeId → { errorCode → count }.
     *  Uses sliced calls (immune to archival), used for red +x delta rendering. */
    retryErrorCodesByConv?: Record<string, Record<string, number>>;
    /** Deduplicated unique error types: one entry per unique normalized message content.
     *  Provides a cross-account "catalog" of all error kinds encountered for investigation.
     *  Uses normalizeErrorMessage() to group semantically identical messages. */
    uniqueErrors?: UniqueErrorEntry[];
    /** Deduplicated tool catalog: one entry per tool name, first-seen timestamp.
     *  Provides a persistent inventory of all tools AI has used. */
    toolCatalog?: ToolCatalogEntry[];
}

/** A deduplicated error entry — one per unique normalized message content, preserving only the first occurrence. */
export interface UniqueErrorEntry {
    /** Parsed short error code (e.g. '429', '503', 'stream_error') */
    code: string;
    /** Representative full error message from the first occurrence */
    message: string;
    /** ISO timestamp of the first occurrence */
    firstSeen: string;
}

/** A recent error entry with parsed metadata for enhanced UI display */
export interface RecentErrorEntry {
    /** Full error message */
    message: string;
    /** Parsed short error code (e.g. '429', '503', 'stream_error') */
    code: string;
    /** ISO timestamp of the call that produced this error */
    createdAt: string;
}

/** A cataloged tool entry — one per unique tool name, tracking first usage. */
export interface ToolCatalogEntry {
    /** Tool name (e.g. 'read_file', 'codebase_search') */
    name: string;
    /** ISO timestamp of the first call that used this tool */
    firstSeen: string;
    /** Human-readable description of what this tool does (for future use) */
    description?: string;
}



/** Serialized form for globalState persistence */
export interface GMTrackerState {
    version: 1;
    summary: GMSummary;
    /** cascadeId → stepCount baselines to skip unchanged IDLE conversations */
    baselines: Record<string, number>;
    /** cascadeId → call count baselines to isolate quota cycles (added v1.13.2) */
    callBaselines?: Record<string, number>;
    /** An initial inventory has not been seen yet. */
    needsStartupBaseline?: boolean;
    /** Conversations present at startup whose first metadata read has not succeeded. */
    pendingStartupBaselines?: string[];
    /** executionIds of calls archived to dailyStore by per-pool resets (added v1.13.4) */
    archivedCallIds?: string[];
    /** Model ID → ISO cutoff timestamp: calls created before cutoff are excluded (added v1.14.0) */
    archivedModelCutoffs?: Record<string, string>;
    /** Current active account email for GM call tagging (added v1.15.9) */
    currentAccountEmail?: string;
    /** Whether an account switch occurred prior to serialization (#53.3). */
    hasSwitchedAccount?: boolean;
    /** Epoch ms of the most recent account switch (#53.3). */
    accountSwitchedAtMs?: number;
    /** Persistent executionId → accountEmail mapping (added v1.15.10) */
    callAccountMap?: Record<string, string>;
    /** Per-account+model ISO cutoff: key="email|normalizedModel" (added v1.16.0) */
    archivedAccountModelCutoffs?: Record<string, string>;
    /** Per-account+model exact archival coverage: key="email|MODEL_ID" (added v1.16.10) */
    exactArchivedAccountModels?: string[];
    /** Persisted tool call frequency across restarts (added v1.17.0) */
    persistedToolCallCounts?: Record<string, number>;
    /** Persisted per-conversation tool call counts across restarts (added v1.17.0) */
    persistedToolCallCountsByConv?: Record<string, Record<string, number>>;
    /** Persisted recent error messages across restarts (added v1.17.1) */
    persistedRecentErrors?: string[];
    /** Persisted error code counts across restarts (added v1.17.1) */
    persistedRetryErrorCodes?: Record<string, number>;
    /** Per-account persisted error code counts: email → { code → count } (added v1.17.2) */
    persistedRetryErrorCodesByAccount?: Record<string, Record<string, number>>;
    /** Per-account persisted recent errors: email → string[] (added v1.17.2) */
    persistedRecentErrorsByAccount?: Record<string, string[]>;
    /** Per-account deduplicated unique errors: email → { normalizedMessage → { message, firstSeen } } (added v1.17.x)
     *  Key changed from errorCode to normalizeErrorMessage(msg) so different messages under
     *  the same code are tracked separately. Collected cross-account (like tool catalog),
     *  stored under current account key as the persistence bucket. */
    persistedUniqueErrorsByAccount?: Record<string, Record<string, { message: string; firstSeen: string }>>;
    /** Per-account tool catalog: email → { toolName → { firstSeen, description? } } (added v1.17.x) */
    persistedToolCatalogByAccount?: Record<string, Record<string, { firstSeen: string; description?: string }>>;
    /** Per-conversation call position already submitted to DailyLedger (added v1.18.0) */
    ledgerPositions?: Record<string, number>;
    /** Per-conversation submitted call identities by calls[] index (added v1.18.1) */
    ledgerCallIdentities?: Record<string, string[]>;
}

// ─── Clone Utilities ─────────────────────────────────────────────────────────

export function cloneTokenBreakdownGroups(groups: TokenBreakdownGroup[]): TokenBreakdownGroup[] {
    return groups.map(group => ({
        ...group,
        children: group.children.map(child => ({ ...child })),
    }));
}

// Enrichment broadcasts these tables by identity. A view may share copies
// within one conversation, but must never freeze live data or retain a copy
// across reads. Ordinary callers still get independent, mutable rows.
function snapshotTable<T extends object>(copy: (source: T) => T, share: boolean, empty: T) {
    if (!share) { return copy; }
    Object.freeze(empty);
    const copies = new Map<T, T>();
    return (source: T): T => {
        const known = copies.get(source);
        if (known) { return known; }
        if (Array.isArray(source)) {
            if (!source.length && Array.isArray(empty)) { return empty; }
        } else if (Object.keys(source).length === 0) {
            return empty;
        }
        const view = copy(source);
        copies.set(source, view);
        return Object.freeze(view);
    };
}

function freezeDetached(value: object): void {
    if (Object.isFrozen(value)) { return; }
    Object.freeze(value);
    for (const child of Object.values(value)) {
        if (child && typeof child === 'object') { freezeDetached(child); }
    }
}

// Current snippets, record properties and tool names are scalars. Keep their
// string storage and detach only unexpected nested data from older snapshots.
function detachLegacyValues<T extends object>(copy: T, share: boolean): T {
    for (const key in copy) {
        const value = copy[key];
        if (value && typeof value === 'object' && Object.hasOwn(copy, key)) {
            const detached = structuredClone(value);
            if (share) { freezeDetached(detached); }
            copy[key] = detached;
        }
    }
    return copy;
}

function callCloner(share: boolean) {
    const records = <T extends object>() => snapshotTable<T[]>(rows => rows.map(row => {
        const copy = detachLegacyValues({ ...row }, share);
        return share ? Object.freeze(copy) : copy;
    }), share, []);
    const anchors = records<GMUserMessageAnchor>();
    const checkpoints = records<GMCheckpointSummary>();
    const context = records<GMSystemContextItem>();
    // slice preserves holes in legacy sparse arrays.
    const snippets = snapshotTable<GMCallEntry['aiSnippetsByStep']>(table =>
        detachLegacyValues(Array.isArray(table) ? table.slice() : { ...table }, share), share, {});
    const tools = snapshotTable<GMCallEntry['toolCallsByStep']>(table =>
        Object.fromEntries(Object.entries(table).map(([key, names]) => {
            const copy = detachLegacyValues([...names], share);
            if (share) { Object.freeze(copy); }
            return [key, copy];
        })), share, {});

    return (call: GMCallEntry): GMCallEntry => ({
        ...call,
        stepIndices: [...call.stepIndices],
        toolNames: [...call.toolNames],
        promptSectionTitles: [...call.promptSectionTitles],
        messageMetadataKeys: [...call.messageMetadataKeys],
        responseHeaderKeys: [...call.responseHeaderKeys],
        userMessageAnchors: anchors(call.userMessageAnchors),
        ...(call.aiSnippetsByStep && { aiSnippetsByStep: snippets(call.aiSnippetsByStep) }),
        retryErrors: [...call.retryErrors],
        tokenBreakdownGroups: cloneTokenBreakdownGroups(call.tokenBreakdownGroups),
        completionConfig: call.completionConfig ? { ...call.completionConfig } : null,
        checkpointSummaries: checkpoints(call.checkpointSummaries),
        systemContextItems: context(call.systemContextItems),
        toolCallsByStep: tools(call.toolCallsByStep),
    });
}

export const cloneGMCallEntry = callCloner(false);

function copyConversation(conversation: GMConversationData, cloneCall: typeof cloneGMCallEntry): GMConversationData {
    return {
        ...conversation,
        calls: conversation.calls.map(cloneCall),
        checkpointSummaries: conversation.checkpointSummaries.map(cs => ({ ...cs })),
        systemContextItems: conversation.systemContextItems?.map(ci => ({ ...ci })),
    };
}

export function cloneConversationData(conversation: GMConversationData): GMConversationData {
    return copyConversation(conversation, cloneGMCallEntry);
}

/** @internal Only the detached, broadcast tables are shared and frozen. */
export function cloneReadOnlyConversationData(conversation: GMConversationData): GMConversationData {
    return copyConversation(conversation, callCloner(true));
}

export function slimCallForPersistence(call: GMCallEntry): GMCallEntry {
    return {
        stepIndices: [...call.stepIndices],
        executionId: call.executionId,
        model: call.model,
        modelDisplay: call.modelDisplay,
        responseModel: call.responseModel,
        modelAccuracy: call.modelAccuracy,
        modelSource: call.modelSource,
        inputTokens: call.inputTokens,
        outputTokens: call.outputTokens,
        thinkingTokens: call.thinkingTokens,
        responseTokens: call.responseTokens,
        cacheReadTokens: call.cacheReadTokens,
        cacheCreationTokens: call.cacheCreationTokens,
        ...cacheWriteSplit(call.cacheCreation5mTokens, call.cacheCreation1hTokens),
        ...(call.cacheReadTokensNullable !== undefined ? { cacheReadTokensNullable: call.cacheReadTokensNullable } : {}),
        ...(call.cacheCreationTokensNullable !== undefined ? { cacheCreationTokensNullable: call.cacheCreationTokensNullable } : {}),
        ...(call.cacheTelemetryAvailable !== undefined ? { cacheTelemetryAvailable: call.cacheTelemetryAvailable } : {}),
        apiProvider: call.apiProvider,
        ttftSeconds: call.ttftSeconds,
        streamingSeconds: call.streamingSeconds,
        credits: call.credits,
        creditType: call.creditType,
        hasError: call.hasError,
        errorMessage: call.errorMessage ? safeErrorMessage(call.errorMessage) : '',
        contextTokensUsed: call.contextTokensUsed,
        completionConfig: slimCompletion(call.completionConfig),
        systemPromptSnippet: '',
        toolCount: call.toolCount,
        toolNames: (call.toolNames ?? []).map(() => ''),
        promptSectionTitles: [],
        promptSnippet: '',
        promptSource: call.promptSource,
        messagePromptCount: call.messagePromptCount,
        messageMetadataKeys: (call.messageMetadataKeys ?? []).map(() => ''),
        responseHeaderKeys: (call.responseHeaderKeys ?? []).map(() => ''),
        userMessageAnchors: (call.userMessageAnchors ?? []).map(anchor => ({ stepIndex: anchor.stepIndex, text: '' })),
        aiSnippetsByStep: {},
        retries: call.retries,
        stopReason: call.stopReason,
        retryTokensIn: call.retryTokensIn,
        retryTokensOut: call.retryTokensOut,
        retryCredits: call.retryCredits,
        retryErrors: (call.retryErrors ?? []).map(safeErrorMessage),
        timeSinceLastInvocation: call.timeSinceLastInvocation,
        tokenBreakdownGroups: slimGroups(call.tokenBreakdownGroups ?? []),
        createdAt: call.createdAt,
        latestStableMessageIndex: call.latestStableMessageIndex,
        startStepIndex: call.startStepIndex,
        startStepIndexReported: call.startStepIndexReported,
        checkpointIndex: call.checkpointIndex,
        checkpointSummaries: (call.checkpointSummaries ?? []).map(slimCheckpoint),
        systemContextItems: (call.systemContextItems ?? []).map(slimItem),
        accountEmail: call.accountEmail,
        ...(call.accountInferred !== undefined ? { accountInferred: call.accountInferred } : {}),
        toolCallsByStep: Object.fromEntries(Object.entries(call.toolCallsByStep ?? {}).map(([index, names]) => [count(Number(index)), [...names]])),
        contextWindowCapacity: call.contextWindowCapacity,
        ...(call.executionModel ? { executionModel: call.executionModel } : {}),
        ...(call.modelDisplayName !== undefined ? { modelDisplayName: call.modelDisplayName } : {}),
    };
}

const contextTypes = new Set(['checkpoint', 'context_injection', 'user_info', 'user_rules', 'mcp_servers', 'workflows', 'artifacts', 'ephemeral', 'system_preamble']);

function slimCheckpoint(item: GMCheckpointSummary): GMCheckpointSummary {
    return { checkpointNumber: count(item.checkpointNumber), stepIndex: count(item.stepIndex), tokens: count(item.tokens), fullText: '' };
}

function slimItem(item: GMSystemContextItem): GMSystemContextItem {
    if (!contextTypes.has(item.type)) { return projectionFailure(); }
    return { type: item.type, stepIndex: count(item.stepIndex), tokens: count(item.tokens), label: item.type, fullText: '',
        ...(item.checkpointNumber !== undefined ? { checkpointNumber: count(item.checkpointNumber) } : {}) };
}

function slimGroups(groups: TokenBreakdownGroup[]): TokenBreakdownGroup[] {
    return groups.map(group => ({ name: '', type: /^TOKEN_TYPE_[A-Z_]+$/.test(group.type) ? group.type : '', tokens: group.tokens,
        children: group.children.map(child => ({ name: '', tokens: child.tokens })) }));
}

export function slimCompletion(config?: GMCompletionConfig | null): GMCompletionConfig | null {
    if (!config) { return null; }
    const { maxTokens, temperature, firstTemperature, topK, topP, numCompletions, stopPatternCount } = config;
    return { maxTokens, temperature, firstTemperature, topK, topP, numCompletions, stopPatternCount };
}

export function slimModelStats(stats: GMModelStats): GMModelStats {
    const { callCount, stepsCovered, totalInputTokens, totalOutputTokens, totalThinkingTokens, totalCacheRead, totalCacheCreation, totalCredits,
        avgTTFT, minTTFT, maxTTFT, avgStreaming, cacheHitRate, ttftSampleCount, streamingSampleCount, speedSampleCount, timedOutputTokens, timedStreamingSeconds,
        cacheHitCalls, responseModel, apiProvider, hasSystemPrompt, toolCount, totalRetries, errorCount, creditCallCount, exactCallCount,
        placeholderOnlyCalls, contextWindowCapacity } = stats;
    return { callCount, stepsCovered, totalInputTokens, totalOutputTokens, totalThinkingTokens, totalCacheRead, totalCacheCreation, totalCredits,
        ...cacheWriteTotals(stats.totalCacheCreation5m, stats.totalCacheCreation1h),
        avgTTFT, minTTFT, maxTTFT, avgStreaming, cacheHitRate, ttftSampleCount, streamingSampleCount, speedSampleCount, timedOutputTokens, timedStreamingSeconds,
        cacheHitCalls, responseModel, apiProvider, hasSystemPrompt, toolCount, totalRetries, errorCount, creditCallCount, exactCallCount,
        placeholderOnlyCalls, contextWindowCapacity, promptSectionTitles: [], completionConfig: slimCompletion(stats.completionConfig) };
}

export function safeErrorMessage(message: string): string {
    const status = /\(code\s+([1-5]\d\d)\)/.exec(message)?.[1];
    if (status) { return `(code ${status})`; }
    for (const code of ['RESOURCE_EXHAUSTED', 'UNAVAILABLE', 'INVALID_ARGUMENT', 'PERMISSION_DENIED', 'NOT_FOUND', 'DEADLINE_EXCEEDED', 'INTERNAL']) {
        if (message.toUpperCase().includes(code)) { return code; }
    }
    return /stream.*error|unexpected.*EOF/i.test(message) ? 'stream_error' : /timeout/i.test(message) ? 'timeout' : 'unknown';
}

export function slimSummaryForPersistence(summary: GMSummary): GMSummary {
    return {
        totalCalls: summary.totalCalls, totalStepsCovered: summary.totalStepsCovered, totalCredits: summary.totalCredits,
        totalInputTokens: summary.totalInputTokens, totalOutputTokens: summary.totalOutputTokens, totalCacheRead: summary.totalCacheRead,
        totalCacheCreation: summary.totalCacheCreation, totalThinkingTokens: summary.totalThinkingTokens, fetchedAt: summary.fetchedAt,
        ...cacheWriteTotals(summary.totalCacheCreation5m, summary.totalCacheCreation1h),
        totalRetryTokens: summary.totalRetryTokens, totalRetryCredits: summary.totalRetryCredits, totalRetryCount: summary.totalRetryCount,
        conversations: summary.conversations.map(slimConversationForPersistence),
        latestTokenBreakdown: slimGroups(summary.latestTokenBreakdown),
        contextGrowth: summary.contextGrowth.map(({step, tokens, model}) => ({ step, tokens, model })),
        modelBreakdown: Object.fromEntries(
            Object.entries(summary.modelBreakdown).map(([name, stats]) => [name, slimModelStats(stats)]),
        ),
        stopReasonCounts: { ...summary.stopReasonCounts },
        toolCallCounts: { ...summary.toolCallCounts },
        retryErrorCodes: { ...summary.retryErrorCodes },
        toolCallCountsByConv: summary.toolCallCountsByConv,
        retryErrorCodesByConv: summary.retryErrorCodesByConv,
        recentErrors: [], recentErrorEntries: [], uniqueErrors: [],
        toolCatalog: summary.toolCatalog?.map(({name, firstSeen}) => ({ name, firstSeen })),
    };
}

/** Slim a GMConversationData for persistence (same logic as summary slimming). */
export function slimConversationForPersistence(conversation: GMConversationData): GMConversationData {
    return {
        cascadeId: conversation.cascadeId, title: '', totalSteps: conversation.totalSteps, coveredSteps: conversation.coveredSteps,
        coverageRate: conversation.coverageRate, lifetimeCalls: conversation.lifetimeCalls, accountCredits: conversation.accountCredits,
        trajectoryId: conversation.trajectoryId, hydrated: conversation.hydrated, isRunning: conversation.isRunning,
        deferTrailingInFlight: conversation.deferTrailingInFlight,
        calls: conversation.calls.map(slimCallForPersistence),
        checkpointSummaries: conversation.checkpointSummaries.map(slimCheckpoint),
        ...(conversation.systemContextItems !== undefined ? { systemContextItems: conversation.systemContextItems.map(slimItem) } : {}),
    };
}

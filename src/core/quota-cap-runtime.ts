/**
 * Shared Pure-Node Runtime Bridge for Implied Quota Cap Estimation & `agy usage` Calibration (v1.18.4).
 *
 * Strictly zero `vscode` imports and zero external npm dependencies — shared 1:1
 * between Antigravity App Sidecar (`src/app/sidecar-runtime.ts`) and Antigravity IDE
 * VSIX (`src/extension.ts`) so call deduplication, BYOK exclusion, 3-way durable state
 * reconciliation, `agy usage` calibration responses, CDP overlay payloads, and
 * StatusBar projection maps behave identically across surfaces.
 */

import type { ContextQuotaCapSummaryLine } from '../context-breakdown';
import {
    canonicalLogicalCallId,
    type DailyLedger,
    type LedgerAccountBucket,
    type LedgerRecordedCall,
    type LedgerSettledEntry,
} from '../daily-ledger';
import type { DurableState, DurableStateCommitReceipt } from '../durable-state';
import { isValidCallTimestamp } from '../gm/parser';
import { computeSuffixMinValidTimestamps, ledgerDedupKey, shouldDeferInFlightTrailingCall } from '../gm/tracker';
import type { GMCallEntry, GMSummary } from '../gm/types';
import { groupModelQuotas, type ModelQuotaGroup } from '../model-quota';
import { getQuotaPoolKey, resolveModelId, type ModelConfig, type UserQuotaSummary } from '../models';
import {
    resolveShortQuotaWindow,
    selectMonitorQuotaGroups,
    type AgyUsageCliUiStatus,
    type QuotaCapPoolUiSummary,
    type QuotaCapUiSummary,
    type QuotaCapWindowUiSummary,
} from '../monitor-overview';
import {
    createBatchPricingLookup,
    getOrchestratorPricingMode,
    measuredCallCost,
    selectPricingModel,
    type ModelPricing,
    type OrchestratorPricingMode,
} from '../pricing-store';
import { isCustomModel } from '../quota-runway';
import {
    redactCliDiagnosticText,
    UNVERIFIED_CLI_ACCOUNT_KEY,
    type AgyUsageAccountScopeKind,
    type AgyUsageRunResult,
    type AgyUsageRunnerStatus,
    type AgyUsageStatusCode,
} from './agy-usage-cli';
import {
    isCustomModelForQuotaCap,
    LIVENESS_HEARTBEAT_INTERVAL_MS,
    mergeQuotaCapState3Way,
    normalizeQuotaCapAccount,
    parseQuotaCapSeriesKey,
    QuotaCapEstimator,
    RESET_EPOCH_JITTER_TOLERANCE_MS,
    type PinnedQuotaCapBaseline,
    type QuotaCapCallInput,
    type QuotaCapPersistedState,
    type QuotaCapProjection,
    type QuotaCapWindow,
} from './quota-cap-estimator';

export interface RuntimePoolQuotaCapProjectionEntry {
    fiveHour?: QuotaCapProjection | null;
    weekly?: QuotaCapProjection | null;
    fiveHourValueText?: string;
    weeklyValueText?: string;
    compact5hValue?: string;
    compact7dValue?: string;
    primaryCompactValueText?: string;
    provenanceText?: string;
    baselineBadgeText?: string;
    mixNoteText?: string;
}

export interface CalibrateAgyUsageActionPayload {
    [key: string]: unknown;
    command: 'calibrateAgyUsageResult';
    type: 'calibrateAgyUsageResult';
    ok: boolean;
    status: AgyUsageStatusCode;
    cooldownRemainingMs: number;
    messageEn: string;
    messageZh: string;
    error?: string;
    accountVerified: boolean;
    accountScope: AgyUsageAccountScopeKind;
    estimatorAccountKey: string;
    completedAtMs: number;
}

/**
 * Resolve canonical quota pool key (`'gemini'`, `'premium'`, or independent `model:<id>` / `family:<x>`)
 * for an observed model call so isolated model pools match `groupModelQuotas` group keys 1:1.
 */
export function resolveQuotaCapPoolForCall(
    model?: string | null,
    responseModel?: string | null,
    label?: string | null,
): string | null {
    for (const cand of [model, responseModel, label]) {
        const clean = typeof cand === 'string' ? cand.trim() : '';
        if (!clean) { continue; }
        const resolved = resolveModelId(clean) || clean;
        const pool = getQuotaPoolKey(resolved);
        if (pool === 'gemini' || pool === 'premium') {
            return pool;
        }
        const rawPool = getQuotaPoolKey(clean);
        if (rawPool === 'gemini' || rawPool === 'premium') {
            return rawPool;
        }
    }
    const fallback = (model || responseModel || label || '').trim();
    if (!fallback) {
        return null;
    }
    if (/^(?:model|family):/i.test(fallback)) {
        return fallback.toLowerCase();
    }
    if (/^image:/i.test(fallback)) {
        const imgId = fallback.slice(6).trim();
        return imgId ? `model:${(resolveModelId(imgId) || imgId).toLowerCase()}` : null;
    }
    const resolved = resolveModelId(fallback) || fallback;
    const grouped = groupModelQuotas([{
        model: resolved,
        label: (label || fallback).trim(),
        supportsImages: false,
        allowedTiers: [],
        mimeTypeCount: 0,
        isRecommended: false,
        supportedMimeTypes: [],
    }]);
    if (grouped.length > 0) {
        if (grouped[0].pool === 'gemini' || grouped[0].pool === 'premium') {
            return grouped[0].pool;
        }
        if (grouped[0].key) {
            return grouped[0].key.trim().toLowerCase();
        }
    }
    const pool = getQuotaPoolKey(resolved);
    if (!pool) { return null; }
    const cleanPool = pool.trim();
    if (/^image:/i.test(cleanPool)) {
        return `model:${cleanPool.slice(6).trim().toLowerCase()}`;
    }
    if (/^(?:model|family):/i.test(cleanPool) || cleanPool === 'gemini' || cleanPool === 'premium') {
        return cleanPool.toLowerCase();
    }
    return `model:${cleanPool.toLowerCase()}`;
}

function accountMatchesTarget(
    callAccount: string | undefined | null,
    targetAccountEmail: string,
    allowSingleAccountCliPairing = false,
): boolean {
    const cleanTarget = targetAccountEmail.trim().toLowerCase();
    const cleanCall = typeof callAccount === 'string' ? callAccount.trim().toLowerCase() : '';
    if (!cleanTarget || cleanTarget === 'default') {
        return !cleanCall || cleanCall === 'default';
    }
    if (cleanTarget === UNVERIFIED_CLI_ACCOUNT_KEY) {
        return cleanCall === UNVERIFIED_CLI_ACCOUNT_KEY;
    }
    if (allowSingleAccountCliPairing && (cleanCall === UNVERIFIED_CLI_ACCOUNT_KEY || !cleanCall || cleanCall === 'default')) {
        return true;
    }
    return cleanCall === cleanTarget;
}

function isZeroUsageInFlightCall(call: GMCallEntry): boolean {
    return (call.inputTokens || 0) === 0
        && (call.outputTokens || 0) === 0
        && (call.thinkingTokens || 0) === 0
        && (call.cacheReadTokens || 0) === 0
        && (call.cacheCreationTokens || 0) === 0
        && (call.credits || 0) === 0
        && !call.hasError;
}

function extractProvenTimestampMs(createdAt?: string | null, createdAtMs?: number | null): number | null {
    if (typeof createdAtMs === 'number' && Number.isFinite(createdAtMs) && createdAtMs > 0) {
        return Math.round(createdAtMs);
    }
    if (typeof createdAt === 'string' && createdAt.trim() && isValidCallTimestamp(createdAt.trim())) {
        const parsed = Date.parse(createdAt.trim());
        if (Number.isFinite(parsed) && parsed > 0) {
            return Math.round(parsed);
        }
    }
    return null;
}

function computePrefixMaxValidTimestamps(calls: readonly Pick<GMCallEntry, 'createdAt'>[]): Float64Array {
    const n = calls.length;
    const prefixMax = new Float64Array(n);
    let currentMax = 0;
    for (let i = 0; i < n; i++) {
        const raw = calls[i].createdAt;
        if (raw && isValidCallTimestamp(raw)) {
            const parsed = Date.parse(raw);
            if (!Number.isNaN(parsed) && parsed > currentMax) {
                currentMax = parsed;
            }
        }
        prefixMax[i] = currentMax;
    }
    return prefixMax;
}

// Model runs can span thousands of calls. Keep just the last classification
// per collection. Prices still need the exact timestamp of every call.
function quotaModelLookup(customPricing: Readonly<Record<string, ModelPricing>>) {
    let last: {
        model: string; label: string; response: string;
        pool: string | null; custom: boolean; pricingModel: string;
    } | undefined;
    return (model: string, label: string, response = '') => {
        if (last && last.model === model && last.label === label && last.response === response) { return last; }
        last = {
            model, label, response,
            pool: resolveQuotaCapPoolForCall(model, response, label),
            custom: isCustomModel(model, label) || isCustomModelForQuotaCap(model || response, label),
            pricingModel: selectPricingModel(model || label || '', response, customPricing),
        };
        return last;
    };
}

function recordedCallToQuotaCapInput(
    rc: LedgerRecordedCall,
    resolveModel: ReturnType<typeof quotaModelLookup>,
    orchestratorPricingMode: OrchestratorPricingMode,
    lookup: ReturnType<typeof createBatchPricingLookup>,
    minTimestampMs?: number,
): { pool: string; item: QuotaCapCallInput } | null {
    if (!rc || !rc.callId) { return null; }
    const canonicalCallId = canonicalLogicalCallId(rc.callId.trim());
    if (!canonicalCallId) { return null; }
    const provenTs = extractProvenTimestampMs(rc.createdAt, rc.createdAtMs);
    if (provenTs === null) {
        return null;
    }
    if (typeof minTimestampMs === 'number' && Number.isFinite(minTimestampMs) && provenTs < minTimestampMs) {
        return null;
    }
    const { pool, custom, pricingModel } = resolveModel(rc.modelId, rc.modelKey);
    if (!pool) { return null; }
    const pricing = lookup(pricingModel, rc.createdAt || '');
    let costUsd = measuredCallCost(rc, pricing);
    if (
        !pricing && orchestratorPricingMode !== 'strict'
        && !rc.unpriced
        && typeof rc.estimatedCost === 'number'
        && Number.isFinite(rc.estimatedCost)
        && rc.estimatedCost > 0
    ) {
        costUsd = rc.estimatedCost;
    }
    return {
        pool,
        item: {
            callId: canonicalCallId,
            timestampMs: provenTs,
            model: rc.modelId || rc.modelKey,
            label: rc.modelKey,
            costUsd,
            isPriced: costUsd !== null,
            isCustomModel: custom,
            inputTokens: rc.inputTokens || 0,
            outputTokens: rc.outputTokens || 0,
            cacheReadTokens: rc.cacheReadTokens || 0,
            cacheCreationTokens: rc.cacheCreationTokens || 0,
        },
    };
}

/**
 * Collect deduplicated, step-qualified `QuotaCapCallInput[]` grouped by canonical quota pool
 * for the active account from `DailyLedger` (`recordedCalls` + `settledCalls`) and `GMSummary`.
 * Never stamps `nowMs` onto undated calls; bounds undated `GMCallEntry` rows via
 * `computeSuffixMinValidTimestamps` + prefix lower-bound proof.
 */
export function collectPoolCallsForQuotaCap(params: {
    accountEmail?: string | null;
    dailyLedger?: DailyLedger | { active: readonly LedgerAccountBucket[]; settled: readonly LedgerSettledEntry[] } | null;
    gmSummary?: GMSummary | null;
    customPricing?: Readonly<Record<string, ModelPricing>>;
    orchestratorPricingMode?: OrchestratorPricingMode;
    nowMs?: number;
    minTimestampMs?: number;
    activeCycleStartedAtByPool?: Readonly<Record<string, number | undefined>>;
    runningCascadeIds?: ReadonlySet<string> | readonly string[];
    /** When `1` (single verified account on host) and `!concurrentUnpairedCliActivity`, pairs same-window local CLI calls. */
    knownAccountCount?: number;
    concurrentUnpairedCliActivity?: boolean;
}): Map<string, QuotaCapCallInput[]> {
    const targetEmail = (params.accountEmail || '').trim();
    const cleanTarget = targetEmail.toLowerCase();
    const isNamedTarget = Boolean(cleanTarget && cleanTarget !== 'default' && cleanTarget !== UNVERIFIED_CLI_ACCOUNT_KEY);
    const allowSingleAccountCli = isNamedTarget
        && params.knownAccountCount === 1
        && params.concurrentUnpairedCliActivity !== true;
    const runningSet = params.runningCascadeIds
        ? (params.runningCascadeIds instanceof Set ? params.runningCascadeIds : new Set(params.runningCascadeIds))
        : null;
    const customPricing = params.customPricing ?? {};
    const orchMode = params.orchestratorPricingMode ?? getOrchestratorPricingMode();
    const lookup = createBatchPricingLookup(customPricing, orchMode);
    const resolveModel = quotaModelLookup(customPricing);
    const minTs = typeof params.minTimestampMs === 'number' && Number.isFinite(params.minTimestampMs)
        ? params.minTimestampMs
        : undefined;
    const byPool = new Map<string, Map<string, QuotaCapCallInput>>();

    const putItem = (pool: string, item: QuotaCapCallInput) => {
        const cleanPool = pool.trim().toLowerCase();
        const callId = canonicalLogicalCallId((item.callId || '').trim());
        if (!cleanPool || !callId) { return; }
        const normalizedItem = callId === item.callId ? item : { ...item, callId };
        let poolMap = byPool.get(cleanPool);
        if (!poolMap) {
            poolMap = new Map();
            byPool.set(cleanPool, poolMap);
        }
        const existing = poolMap.get(callId);
        if (!existing) {
            poolMap.set(callId, normalizedItem);
        } else if (!existing.isPriced && normalizedItem.isPriced) {
            poolMap.set(callId, normalizedItem);
        } else if (
            (normalizedItem.outputTokens ?? 0) > (existing.outputTokens ?? 0)
            || (normalizedItem.inputTokens ?? 0) > (existing.inputTokens ?? 0)
        ) {
            poolMap.set(callId, normalizedItem);
        }
    };

    if (params.dailyLedger) {
        const activeBuckets = 'getTodayActive' in params.dailyLedger
            ? params.dailyLedger.getTodayActive()
            : params.dailyLedger.active;
        const settledEntries = 'getSettledEntries' in params.dailyLedger
            ? params.dailyLedger.getSettledEntries()
            : params.dailyLedger.settled;

        const collectRecorded = (owner: string, calls: readonly LedgerRecordedCall[] | undefined) => {
            if (!accountMatchesTarget(owner, targetEmail, allowSingleAccountCli)) { return; }
            for (const rc of calls || []) {
                const isSingleAcctCliCall = allowSingleAccountCli
                    && (rc.surface === 'cli' || (rc.account || owner || '').trim().toLowerCase() === UNVERIFIED_CLI_ACCOUNT_KEY);
                if (isNamedTarget && rc.accountInferred === true && !isSingleAcctCliCall) { continue; }
                if (!accountMatchesTarget(rc.account || owner, targetEmail, allowSingleAccountCli)) { continue; }
                const built = recordedCallToQuotaCapInput(rc, resolveModel, orchMode, lookup, minTs);
                if (built) {
                    const poolStart = params.activeCycleStartedAtByPool?.[built.pool];
                    if (poolStart !== undefined && (built.item.timestampMs ?? 0) < poolStart - RESET_EPOCH_JITTER_TOLERANCE_MS) {
                        continue;
                    }
                    putItem(built.pool, built.item);
                }
            }
        };
        for (const bucket of activeBuckets || []) {
            collectRecorded(bucket.accountEmail, bucket.recordedCalls);
        }
        for (const settled of settledEntries || []) {
            collectRecorded(settled.accountEmail, settled.settledCalls);
        }
    }

    if (params.gmSummary?.conversations) {
        for (const conv of params.gmSummary.conversations) {
            if (!conv?.cascadeId || !Array.isArray(conv.calls) || conv.calls.length === 0) { continue; }
            let suffixMinMs: Float64Array | undefined;
            let prefixMaxMs: Float64Array | undefined;
            const isConvRunning = conv.isRunning === true || Boolean(runningSet?.has(conv.cascadeId));
            const shouldDeferTrailing =
                conv.deferTrailingInFlight === true
                || isConvRunning
                || (conv.isRunning === undefined && conv.deferTrailingInFlight === undefined);
            let effectiveEnd = conv.calls.length;
            if (shouldDeferTrailing) {
                while (effectiveEnd > 0 && shouldDeferInFlightTrailingCall(conv.calls[effectiveEnd - 1])) {
                    effectiveEnd--;
                }
            }

            for (let i = 0; i < effectiveEnd; i++) {
                const call = conv.calls[i];
                if (!call || isZeroUsageInFlightCall(call)) { continue; }
                const isSingleAcctCliGm = allowSingleAccountCli
                    && (call.accountEmail || '').trim().toLowerCase() === UNVERIFIED_CLI_ACCOUNT_KEY;
                if (call.accountInferred && isNamedTarget && !isSingleAcctCliGm) {
                    continue;
                }
                if (!accountMatchesTarget(call.accountEmail, targetEmail, allowSingleAccountCli)) { continue; }

                let provenTs = extractProvenTimestampMs(call.createdAt, null);
                if (provenTs === null) {
                    // Only undated rows need bounds. Include the entire timeline,
                    // even a deferred tail or rows filtered out for this account.
                    suffixMinMs ??= computeSuffixMinValidTimestamps(conv.calls);
                    prefixMaxMs ??= computePrefixMaxValidTimestamps(conv.calls);
                    const upperBoundMs = suffixMinMs[i];
                    const lowerBoundMs = prefixMaxMs[i];
                    if (minTs !== undefined && Number.isFinite(upperBoundMs) && upperBoundMs < minTs) {
                        continue;
                    }
                    // Require a proven lower-bound timestamp in the same conversation (`prefixMaxMs[i] > 0`)
                    // consistent with `suffixMinMs[i]` so undated calls from prior cycles/days never leak.
                    if (lowerBoundMs > 0 && (!Number.isFinite(upperBoundMs) || lowerBoundMs <= upperBoundMs)) {
                        provenTs = Math.round(lowerBoundMs);
                    } else {
                        continue;
                    }
                }
                if (minTs !== undefined && provenTs < minTs) {
                    continue;
                }

                const { pool, custom, pricingModel } = resolveModel(call.model, call.modelDisplay, call.responseModel);
                if (!pool) { continue; }
                const poolStart = params.activeCycleStartedAtByPool?.[pool];
                if (poolStart !== undefined && provenTs < poolStart - RESET_EPOCH_JITTER_TOLERANCE_MS) {
                    continue;
                }
                const safeCall = Array.isArray(call.stepIndices)
                    ? call
                    : { ...call, stepIndices: [] };
                const callId = canonicalLogicalCallId(ledgerDedupKey(conv.cascadeId, safeCall));
                const costUsd = measuredCallCost(call, lookup(pricingModel, call.createdAt || ''));
                putItem(pool, {
                    callId,
                    timestampMs: provenTs,
                    model: call.model || call.responseModel || call.modelDisplay,
                    label: call.modelDisplay || call.model,
                    costUsd,
                    isPriced: costUsd !== null,
                    isCustomModel: custom,
                    inputTokens: call.inputTokens || 0,
                    outputTokens: call.outputTokens || 0,
                    cacheReadTokens: call.cacheReadTokens || 0,
                    cacheCreationTokens: call.cacheCreationTokens || 0,
                });
            }
        }
    }

    const out = new Map<string, QuotaCapCallInput[]>();
    for (const [pool, map] of byPool.entries()) {
        out.set(pool, [...map.values()].sort((a, b) => (a.timestampMs ?? 0) - (b.timestampMs ?? 0)));
    }
    return out;
}

function collectGroupPoolCalls(
    group: ModelQuotaGroup,
    pool: string,
    callsByPool: ReadonlyMap<string, QuotaCapCallInput[]>,
): QuotaCapCallInput[] {
    const candidateKeys = new Set<string>([pool]);
    if (pool.startsWith('model:')) {
        const bare = pool.slice(6).trim();
        if (bare) {
            candidateKeys.add(bare);
            candidateKeys.add(`image:${bare}`);
        }
    } else if (pool.startsWith('image:')) {
        const bare = pool.slice(6).trim();
        if (bare) {
            candidateKeys.add(bare);
            candidateKeys.add(`model:${bare}`);
        }
    }
    if (!group.pool && Array.isArray(group.readings)) {
        for (const r of group.readings) {
            const rm = (r.model || '').trim().toLowerCase();
            if (rm) {
                candidateKeys.add(rm);
                candidateKeys.add(`model:${rm}`);
                candidateKeys.add(`image:${rm}`);
            }
        }
    }
    if (candidateKeys.size === 1) {
        return callsByPool.get(pool) ?? [];
    }
    const merged = new Map<string, QuotaCapCallInput>();
    for (const key of candidateKeys) {
        const list = callsByPool.get(key);
        if (!list) { continue; }
        for (const item of list) {
            const id = item.callId || `${item.timestampMs}:${merged.size}`;
            if (!merged.has(id)) {
                merged.set(id, item);
            }
        }
    }
    return [...merged.values()].sort((a, b) => (a.timestampMs ?? 0) - (b.timestampMs ?? 0));
}

function filterProvenCallsForCycle(
    calls: readonly QuotaCapCallInput[],
    activeStartedAtMs: number | null | undefined,
): QuotaCapCallInput[] {
    return calls.filter(c => {
        if (typeof c.timestampMs !== 'number' || !Number.isFinite(c.timestampMs) || c.timestampMs <= 0) {
            return false;
        }
        if (typeof activeStartedAtMs === 'number' && Number.isFinite(activeStartedAtMs) && activeStartedAtMs > 0) {
            return c.timestampMs >= activeStartedAtMs - RESET_EPOCH_JITTER_TOLERANCE_MS;
        }
        return true;
    });
}

/**
 * Observe live `5h` and `7d` (`weekly`) pool quota readings alongside deduplicated
 * active-account calls into `QuotaCapEstimator`. Returns `true` if any observation was recorded.
 */
export function observeQuotaCapFromTelemetry(params: {
    estimator: QuotaCapEstimator;
    account?: string | null;
    configs?: readonly ModelConfig[];
    quotaSummary?: UserQuotaSummary | null;
    activeModelId?: string | null;
    dailyLedger?: DailyLedger | null;
    gmSummary?: GMSummary | null;
    customPricing?: Readonly<Record<string, ModelPricing>>;
    orchestratorPricingMode?: OrchestratorPricingMode;
    includeAccountCalls?: boolean;
    nowMs?: number;
}): boolean {
    const nowMs = typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
    const rawAccount = (params.account || 'default').trim() || 'default';
    const account = normalizeQuotaCapAccount(rawAccount);
    const configs = params.configs ?? [];
    const quotaSummary = params.quotaSummary ?? null;
    if (configs.length === 0 && !quotaSummary) {
        return false;
    }

    const groups = selectMonitorQuotaGroups(configs, params.activeModelId || '', quotaSummary);
    if (groups.length === 0) {
        return false;
    }

    // Empty polls still carry reset and heartbeat evidence. Skip only the
    // call-pricing and pool-join work, never the estimator observation.
    const callsByPool = params.includeAccountCalls === false || (!params.dailyLedger && !params.gmSummary?.conversations?.length)
        ? undefined
        : collectPoolCallsForQuotaCap({
            accountEmail: rawAccount,
            dailyLedger: params.dailyLedger,
            gmSummary: params.gmSummary,
            customPricing: params.customPricing,
            orchestratorPricingMode: params.orchestratorPricingMode,
            nowMs,
        });

    let observedAny = false;
    for (const group of groups) {
        const pool = (group.pool || group.key || '').trim().toLowerCase();
        if (!pool) { continue; }
        const poolCalls = callsByPool?.size ? collectGroupPoolCalls(group, pool, callsByPool) : [];

        const fiveHour = resolveShortQuotaWindow(group);
        for (const window of ['5h', '7d'] as const) {
            const reading = window === '5h' ? fiveHour : group.weeklyQuota;
            if (!reading) { continue; }
            const { remainingFraction, resetTime } = reading;
            if (typeof remainingFraction !== 'number' || !Number.isFinite(remainingFraction)
                || remainingFraction < 0 || remainingFraction > 1) { continue; }
            // Picker fallback dates have already been parsed and checked by groupModelQuotas.
            const resetAt = 'resetAt' in reading ? (typeof reading.resetAt === 'number' ? reading.resetAt : null)
                : resetTime ? group.readings.find(row => row.resetTime === resetTime)?.resetAt : null;
            params.estimator.recordObservation({
                account, pool, window, remainingFraction, resetTime, resetEpoch: resetAt,
                observedAtMs: nowMs,
                calls: poolCalls.length
                    ? filterProvenCallsForCycle(poolCalls, params.estimator.getActiveCycleStart({ account, pool, window }))
                    : [],
            });
            observedAny = true;
        }
    }
    return observedAny;
}

function buildMaterialStateSignature(state: QuotaCapPersistedState): string {
    const activeWithoutVolatileObs: Record<string, unknown> = {};
    for (const [k, cycle] of Object.entries(state.activeCycles || {})) {
        const { lastObservedAtMs: _ignoredObs, ...materialFields } = cycle;
        void _ignoredObs;
        activeWithoutVolatileObs[k] = materialFields;
    }
    return JSON.stringify({ ...state, activeCycles: activeWithoutVolatileObs });
}

type QuotaCheckpointWriter = Pick<DurableState, 'updateQuotaCapState'>
    & Partial<Pick<DurableState, 'updateQuotaCapStateWithReceipt'>>;

/**
 * Stateful coordinator keeping an in-memory `QuotaCapEstimator` lossless-synced
 * with `DurableState` (`getQuotaCapState` / `updateQuotaCapState` / `reloadIfChanged`).
 */
export class QuotaCapStateCoordinator {
    readonly estimator: QuotaCapEstimator;
    private lastSyncedState: QuotaCapPersistedState;
    private lastCheckedRevision: number;
    // Deduplicate while a write is queued, but never use an uncommitted
    // snapshot as the base for reconciling a peer's changes.
    private pendingState?: QuotaCapPersistedState;
    private retryRequired = false;
    private checkpointFailure?: unknown;
    private mutationQueue: Promise<unknown> = Promise.resolve();
    private lastPinSnapshot: {
        seriesKey: string;
        prevPin: PinnedQuotaCapBaseline | null;
        prevTombstone?: number;
    } | null = null;

    constructor(durableState?: DurableState | null) {
        const initial = durableState ? durableState.getQuotaCapState() : undefined;
        this.estimator = QuotaCapEstimator.deserialize(initial);
        this.lastSyncedState = this.estimator.serialize();
        this.lastCheckedRevision = this.estimator.revision;
    }

    private beginWrite(current: QuotaCapPersistedState): number {
        this.pendingState = current;
        this.retryRequired = false;
        this.checkpointFailure = undefined;
        this.lastCheckedRevision = this.estimator.revision;
        return this.lastCheckedRevision;
    }

    private finishWrite(current: QuotaCapPersistedState, revision: number, committed?: QuotaCapPersistedState): void {
        // Snapshot identity also rejects stale A -> B -> A completions.
        if (this.pendingState !== current) { return; }
        this.pendingState = undefined;
        if (!committed) {
            this.retryRequired = true;
            return;
        }
        if (this.estimator.revision !== revision) {
            // A poll/reset raced the write. Keep local changes dirty while
            // incorporating unrelated peer changes from the committed state.
            this.estimator.restore(mergeQuotaCapState3Way(current, this.estimator.serialize(), committed));
            this.lastSyncedState = committed;
            this.lastCheckedRevision = -1;
            return;
        }
        this.estimator.restore(committed);
        this.lastSyncedState = this.estimator.serialize();
        this.lastCheckedRevision = this.estimator.revision;
    }

    private async checkpoint(current: QuotaCapPersistedState, writer?: QuotaCheckpointWriter | null): Promise<void> {
        const revision = this.beginWrite(current);
        if (!writer) {
            this.pendingState = undefined;
            this.lastSyncedState = current;
            return;
        }
        let committed: QuotaCapPersistedState | undefined;
        try {
            if (writer.updateQuotaCapStateWithReceipt) {
                const result = await writer.updateQuotaCapStateWithReceipt(current);
                if (result.receipt.committed) { committed = result.state; }
                else if (this.pendingState === current) { this.checkpointFailure = result.receipt; }
            } else {
                committed = await writer.updateQuotaCapState(current);
            }
        } catch (error) {
            if (this.pendingState === current) { this.checkpointFailure = error; }
        }
        this.finishWrite(current, revision, committed);
    }

    /** Reconcile in-memory estimator after `durableState.reloadIfChanged()` returns `true`. */
    reconcileFromDurableState(durableState: Pick<DurableState, 'getQuotaCapState'>): boolean {
        const diskState = durableState.getQuotaCapState();
        const localState = this.estimator.serialize();
        const merged = mergeQuotaCapState3Way(this.lastSyncedState, localState, diskState);
        const mergedJson = JSON.stringify(merged);
        const prevLocalJson = JSON.stringify(localState);
        this.estimator.restore(merged);
        // A reload can include staged changes. It is not a commit receipt.
        this.retryRequired ||= this.pendingState !== undefined;
        this.pendingState = undefined;
        this.lastSyncedState = diskState;
        this.lastCheckedRevision = -1;
        return mergedJson !== prevLocalJson;
    }

    /** Persist `estimator.serialize()` to `durableState` when materially dirty or 30m liveness heartbeat is due (non-blocking). */
    persistIfDirty(durableState?: QuotaCheckpointWriter | null): boolean {
        if (!this.retryRequired && this.lastCheckedRevision === this.estimator.revision) { return false; }
        const previous = this.pendingState ?? this.lastSyncedState;
        let current = this.estimator.serialize();
        // A changed scalar proves a material difference even for a large ledger.
        // The converse is false (e.g. pending re-pricing). Keep the exact fallback.
        let heartbeatAdvanced = false;
        let materialChange = false;
        for (const [k, cycle] of Object.entries(current.activeCycles)) {
            const prev = previous.activeCycles[k];
            if (cycle.lastObservedAtMs - (prev?.lastObservedAtMs ?? 0) >= LIVENESS_HEARTBEAT_INTERVAL_MS) {
                heartbeatAdvanced = true;
                break;
            }
            if (!prev || cycle.monotonicFraction !== prev.monotonicFraction
                || cycle.pairedCostUsd !== prev.pairedCostUsd || cycle.seenCallIds.length !== prev.seenCallIds.length) {
                materialChange = true;
            }
        }
        const changed = this.retryRequired || heartbeatAdvanced || materialChange
            || buildMaterialStateSignature(current) !== buildMaterialStateSignature(previous);
        // Staggered 5h / 7d windows should share one checkpoint. Include only
        // timestamps actually observed, never advance an absent pool's clock.
        if (heartbeatAdvanced && this.estimator.flushRuntimeLiveness()) {
            current = this.estimator.serialize();
        }
        if (!changed) {
            this.lastCheckedRevision = this.estimator.revision;
            return false;
        }
        void this.checkpoint(current, durableState);
        return true;
    }

    /** Flush in-memory poll liveness timestamps and persist before clean shutdown (#39.21). */
    checkpointForShutdown(durableState?: QuotaCheckpointWriter | null): boolean {
        this.estimator.flushRuntimeLiveness();
        const current = this.estimator.serialize();
        if (!this.retryRequired && JSON.stringify(current) === JSON.stringify(this.pendingState ?? this.lastSyncedState)) {
            return false;
        }
        void this.checkpoint(current, durableState);
        return true;
    }

    /** A pending flush relies on an unref'ed timer which may never run after host shutdown. */
    async flushForShutdown(store: Pick<DurableState, 'updateQuotaCapState' | 'updateQuotaCapStateWithReceipt' | 'flush'>): Promise<void> {
        let failure: unknown;
        for (const delay of [0, 25, 75]) {
            if (delay) { await new Promise(resolve => setTimeout(resolve, delay)); }
            // A pending update may wait for flush itself. Never wait for that promise first.
            const staged = this.checkpointForShutdown(store);
            let receipt: DurableStateCommitReceipt;
            try {
                receipt = await store.flush();
            } catch (error) {
                failure = error;
                continue;
            }
            if (!receipt.committed || receipt.revision < receipt.pendingRevision) {
                if (receipt.errorCode === 'EINVALIDSTATE' && receipt.revision === receipt.pendingRevision
                    && !staged && !this.pendingState && !this.retryRequired) {
                    // A failed initial read is not a lost final write. Leave the unreadable baseline alone.
                    console.warn('[quota] Stored state unavailable at shutdown. No updates were pending.');
                    return;
                }
                failure = receipt;
                if (receipt.errorCode === 'EROFS' || receipt.errorCode === 'EINVALIDSTATE'
                    || receipt.errorCode === 'EWRITECIRCUIT') { break; }
                continue;
            }
            // A flush of another revision is not an acknowledgement of this checkpoint.
            if (this.pendingState || this.retryRequired) {
                failure = this.checkpointFailure ?? new Error('Quota checkpoint is awaiting its receipt');
                continue;
            }
            // A delayed receipt may have merged peer data with a new local observation.
            this.estimator.flushRuntimeLiveness();
            if (JSON.stringify(this.estimator.serialize()) === JSON.stringify(this.lastSyncedState)) { return; }
            failure = new Error('Quota observations changed during shutdown');
        }
        throw new Error('Quota checkpoint not confirmed on shutdown', { cause: failure });
    }

    /** Serialize async pin/unpin operations so concurrent actions never interleave or clobber each other (#R3.11). */
    enqueueMutation<T>(task: () => Promise<T>): Promise<T> {
        const next = this.mutationQueue.then(task, task);
        this.mutationQueue = next.then(() => undefined, () => undefined);
        return next;
    }

    /** Persist & flush immediately with commit receipt, rolling back ONLY the target series on failure (#R3.11). */
    async persistAndFlush(
        durableState: Pick<DurableState, 'updateQuotaCapStateWithReceipt' | 'getQuotaCapState' | 'updateQuotaCapState' | 'flush'>,
        rollbackTarget?: {
            seriesKey: string;
            prevPin: PinnedQuotaCapBaseline | null;
            prevTombstone?: number;
        },
    ): Promise<DurableStateCommitReceipt> {
        const effectiveRollback = rollbackTarget ?? this.lastPinSnapshot ?? undefined;
        this.lastPinSnapshot = null;
        return this.enqueueMutation(async () => {
            const current = this.estimator.serialize();
            const revision = this.beginWrite(current);
            let settledUpdate: { state: QuotaCapPersistedState; receipt: DurableStateCommitReceipt } | null = null;
            const pUpdate = durableState.updateQuotaCapStateWithReceipt(current).then((res) => {
                settledUpdate = res;
                return res;
            }, () => null);
            const flushReceipt = await durableState.flush().catch((error: unknown) => {
                this.finishWrite(current, revision);
                if (effectiveRollback) { this.estimator.restorePinSnapshot(effectiveRollback); }
                throw error;
            });
            if (flushReceipt.committed) {
                settledUpdate = await pUpdate;
            } else {
                // Allow microtask settlement in case `pUpdate`'s own revision already committed inside
                // `durableState.flush()` before a later unrelated write failed (#53.6), without waiting
                // on uncommitted debounce/retry timers!
                await Promise.resolve();
            }
            // A flush may report a different revision. Prefer this write's own
            // receipt for both success and failure.
            const effectiveReceipt: DurableStateCommitReceipt = settledUpdate?.receipt ?? (flushReceipt.committed
                ? { ...flushReceipt, committed: false, status: 'failed', retryScheduled: false }
                : flushReceipt);
            if (effectiveReceipt.committed) {
                const merged = settledUpdate ? settledUpdate.state : durableState.getQuotaCapState();
                this.finishWrite(current, revision, merged);
            } else {
                this.finishWrite(current, revision);
                const liveMergedBase = durableState.getQuotaCapState();
                if (effectiveRollback) {
                    // Roll back ONLY the target `seriesKey` against the live merged base so concurrent
                    // peer pins and active cycles are NEVER clobbered (#R3.11 / #53.6).
                    this.estimator.restorePinSnapshot(effectiveRollback);
                    const rollbackDurableState: QuotaCapPersistedState = {
                        ...liveMergedBase,
                        pinnedBaselines: { ...liveMergedBase.pinnedBaselines },
                        ...(liveMergedBase.unpinnedTombstones
                            ? { unpinnedTombstones: { ...liveMergedBase.unpinnedTombstones } }
                            : {}),
                    };
                    if (effectiveRollback.prevPin) {
                        rollbackDurableState.pinnedBaselines[effectiveRollback.seriesKey] = { ...effectiveRollback.prevPin };
                    } else {
                        delete rollbackDurableState.pinnedBaselines[effectiveRollback.seriesKey];
                    }
                    if (effectiveRollback.prevTombstone !== undefined && effectiveRollback.prevTombstone > 0) {
                        rollbackDurableState.unpinnedTombstones = rollbackDurableState.unpinnedTombstones ?? {};
                        rollbackDurableState.unpinnedTombstones[effectiveRollback.seriesKey] = effectiveRollback.prevTombstone;
                    } else if (rollbackDurableState.unpinnedTombstones) {
                        delete rollbackDurableState.unpinnedTombstones[effectiveRollback.seriesKey];
                        if (Object.keys(rollbackDurableState.unpinnedTombstones).length === 0) {
                            delete rollbackDurableState.unpinnedTombstones;
                        }
                    }
                    // The retry must retain peers introduced by the live store,
                    // plus any observations that arrived during the failed write.
                    this.estimator.restore(mergeQuotaCapState3Way(current, this.estimator.serialize(), rollbackDurableState));
                    await durableState.updateQuotaCapState(rollbackDurableState);
                } else {
                    this.estimator.restore(mergeQuotaCapState3Way(current, this.estimator.serialize(), liveMergedBase));
                    await durableState.updateQuotaCapState(liveMergedBase);
                }
            }
            return effectiveReceipt;
        });
    }

    pinBaseline(params: {
        account?: string | null;
        pool: string;
        window: QuotaCapWindow;
        impliedCapUsd?: number | null;
        nowMs?: number;
    }): PinnedQuotaCapBaseline | null {
        const account = normalizeQuotaCapAccount(params.account ?? 'default');
        const key = { account, pool: params.pool, window: params.window };
        this.lastPinSnapshot = this.estimator.getPinSnapshot(key);
        const source = typeof params.impliedCapUsd === 'number' && Number.isFinite(params.impliedCapUsd) && params.impliedCapUsd > 0
            ? { impliedCapUsd: params.impliedCapUsd }
            : undefined;
        return this.estimator.pinBaseline(
            key,
            source,
            params.nowMs,
        );
    }

    unpinBaseline(params: {
        account?: string | null;
        pool: string;
        window: QuotaCapWindow;
        nowMs?: number;
    }): boolean {
        const account = normalizeQuotaCapAccount(params.account ?? 'default');
        const key = { account, pool: params.pool, window: params.window };
        this.lastPinSnapshot = this.estimator.getPinSnapshot(key);
        return this.estimator.unpinBaseline(
            key,
            params.nowMs,
        );
    }
}

/**
 * Convert `AgyUsageRunnerStatus` + optional last account verification state into UI status props.
 */
export function buildAgyUsageCliUiStatusFromRunner(
    runnerStatus: AgyUsageRunnerStatus,
    extra?: { accountVerified?: boolean; source?: 'manual' | 'auto_fallback' | null },
): Partial<AgyUsageCliUiStatus> {
    const lastRunAtMs = Math.max(
        runnerStatus.lastManualAttemptAtMs ?? 0,
        runnerStatus.lastAutoAttemptAtMs ?? 0,
    ) || runnerStatus.lastSuccessAtMs;
    const source = extra?.source
        ?? (runnerStatus.lastManualAttemptAtMs
            && (!runnerStatus.lastAutoAttemptAtMs || runnerStatus.lastManualAttemptAtMs >= runnerStatus.lastAutoAttemptAtMs)
            ? 'manual'
            : (runnerStatus.lastAutoAttemptAtMs ? 'auto_fallback' : null));
    return {
        lastRunAtMs: lastRunAtMs || null,
        lastSuccessAtMs: runnerStatus.lastSuccessAtMs,
        inFlight: runnerStatus.inFlight,
        cooldownRemainingMs: runnerStatus.manualCooldownRemainingMs,
        lastStatus: runnerStatus.lastStatus,
        lastError: runnerStatus.lastErrorMessage ?? null,
        source,
        ...(extra?.accountVerified !== undefined ? { accountVerified: extra.accountVerified } : {}),
    };
}

/**
 * Format structured bilingual result payload for manual `calibrateAgyUsage` action
 * (100% glossary-compliant: uses `配额` & `账号`, zero forbidden terms).
 */
export function formatCalibrateAgyUsageActionPayload(
    res: AgyUsageRunResult,
    options?: {
        privacyMasked?: boolean;
        accountHandle?: string;
        redactFn?: (text: string) => string;
    },
): CalibrateAgyUsageActionPayload {
    const privacyMasked = options?.privacyMasked !== false;
    const redact = (raw: string): string => {
        const cliSafe = redactCliDiagnosticText(raw);
        return privacyMasked && options?.redactFn ? options.redactFn(cliSafe) : cliSafe;
    };
    const cooldownRemainingMs = Math.max(0, Math.round(res.cooldownRemainingMs || 0));
    let messageEn = '';
    let messageZh = '';
    let errorOut: string | undefined;

    if (res.ok && res.status === 'ok') {
        if (res.accountVerified) {
            messageEn = 'Calibrated quota snapshot via agy usage.';
            messageZh = '已通过 agy usage 校准配额快照。';
        } else {
            messageEn = 'Calibrated via agy usage (isolated under unverified CLI account scope).';
            messageZh = '已通过 agy usage 校准（多账号未验证，已隔离至独立 CLI 账号作用域）。';
        }
    } else if (res.status === 'cooldown') {
        const sec = Math.max(1, Math.ceil(cooldownRemainingMs / 1000));
        messageEn = `Cooldown active — retry in ${sec}s.`;
        messageZh = `冷却中，请于 ${sec} 秒后重试。`;
    } else if (res.status === 'binary_not_found') {
        messageEn = 'Official agy CLI executable was not found.';
        messageZh = '未检测到官方 agy CLI 可执行文件。';
        errorOut = messageEn;
    } else if (res.status === 'timeout') {
        messageEn = 'agy usage timed out before returning quota data.';
        messageZh = 'agy usage 读取配额超时。';
        errorOut = res.errorMessage ? redact(res.errorMessage) : messageEn;
    } else {
        const safeErr = res.errorMessage ? redact(res.errorMessage) : '';
        messageEn = safeErr || 'Failed to calibrate quota via agy usage.';
        messageZh = '通过 agy usage 校准配额失败。';
        errorOut = messageEn;
    }

    const rawHandle = typeof options?.accountHandle === 'string' ? options.accountHandle.trim() : '';
    const safeHandle = rawHandle && !rawHandle.includes('@') ? redact(rawHandle) : '****@redacted';
    const maskedAccountKey = privacyMasked
        && res.estimatorAccountKey !== 'default'
        && res.estimatorAccountKey !== UNVERIFIED_CLI_ACCOUNT_KEY
        ? safeHandle
        : res.estimatorAccountKey;

    return {
        command: 'calibrateAgyUsageResult',
        type: 'calibrateAgyUsageResult',
        ok: res.ok,
        status: res.status,
        cooldownRemainingMs,
        messageEn,
        messageZh,
        ...(errorOut ? { error: errorOut } : {}),
        accountVerified: res.accountVerified,
        accountScope: res.accountScope,
        estimatorAccountKey: maskedAccountKey,
        completedAtMs: res.completedAtMs,
    };
}

/**
 * Project `QuotaCapUiSummary` into `StatusBarManager.setQuotaCapProjections` input map.
 */
export function buildStatusBarQuotaCapProjections(
    summary: QuotaCapUiSummary | null | undefined,
): Record<string, RuntimePoolQuotaCapProjectionEntry> {
    if (!summary) {
        return {};
    }
    const out: Record<string, RuntimePoolQuotaCapProjectionEntry> = {};
    for (const [poolKey, pool] of Object.entries(summary.pools)) {
        const anyEstimated = pool.fiveHour.projection.isEstimated || pool.weekly.projection.isEstimated;
        out[poolKey] = {
            fiveHour: pool.fiveHour.projection,
            weekly: pool.weekly.projection,
            ...(pool.fiveHour.projection.isEstimated ? { fiveHourValueText: pool.fiveHour.valueText } : {}),
            ...(pool.weekly.projection.isEstimated ? { weeklyValueText: pool.weekly.valueText } : {}),
            ...(pool.fiveHour.compactChipValueText ? { compact5hValue: pool.fiveHour.compactChipValueText } : {}),
            ...(pool.weekly.compactChipValueText ? { compact7dValue: pool.weekly.compactChipValueText } : {}),
            ...(pool.primary.compactChipValueText ? { primaryCompactValueText: pool.primary.compactChipValueText } : {}),
            ...(anyEstimated && pool.primary.provenanceLabel ? { provenanceText: pool.primary.provenanceLabel } : {}),
            ...(pool.primary.baselineBadgeText ? { baselineBadgeText: pool.primary.baselineBadgeText } : {}),
            ...(pool.primary.mixShiftNote ? { mixNoteText: pool.primary.mixShiftNote } : {}),
        };
    }
    return out;
}

/**
 * Build concise `Est. Quota Cap` summary line for CDP Overlay `'total'` tab & Composer popover.
 */
export function buildConciseOverlayQuotaCapSummary(
    summary: QuotaCapUiSummary | null | undefined,
    sessionPool?: QuotaCapPoolUiSummary | null,
): string | undefined {
    if (!summary) { return undefined; }
    const target = sessionPool ?? summary.tightestPool;
    if (target && target.primary.projection.isEstimated && target.primary.compactValueText) {
        return `${target.label}: ${target.primary.compactValueText}`;
    }
    const parts: string[] = [];
    for (const pool of Object.values(summary.pools)) {
        if (pool.primary.projection.isEstimated && pool.primary.compactValueText) {
            parts.push(`${pool.label}: ${pool.primary.compactValueText}`);
        }
    }
    return parts.length > 0 ? parts.join(' · ') : undefined;
}

/**
 * Build `ContextQuotaCapSummaryLine[]` for `/context` plain-text reports.
 */
export function buildContextReportQuotaCapLines(
    summary: QuotaCapUiSummary | null | undefined,
): ContextQuotaCapSummaryLine[] {
    if (!summary || summary.isCustomModelActive) {
        return [];
    }
    const lines: ContextQuotaCapSummaryLine[] = [];
    for (const pool of Object.values(summary.pools)) {
        if (!pool.fiveHour.projection.isEstimated && !pool.weekly.projection.isEstimated) {
            continue;
        }
        lines.push({
            poolName: pool.label,
            ...(pool.fiveHour.projection.isEstimated ? { fiveHourText: pool.fiveHour.compactValueText } : {}),
            ...(pool.weekly.projection.isEstimated ? { weeklyText: pool.weekly.compactValueText } : {}),
            provenanceLabel: pool.primary.provenanceLabel || undefined,
            baselineLabel: pool.primary.baselineBadgeText || undefined,
        });
    }
    return lines;
}

/**
 * Count distinct real user accounts observed across runtime memory, DurableState,
 * DailyLedger, and QuotaCapEstimator series so multi-account `agy usage` isolation
 * never misses a secondary account stored in any shared bucket.
 */
export function countDistinctKnownAccounts(params: {
    emails?: Array<string | null | undefined>;
    snapshotEmails?: Iterable<string>;
    billingDaysMap?: Record<string, unknown> | null;
    durableGlobalBucket?: { get<T>(key: string, defaultValue: T): T } | null;
    dailyLedger?: DailyLedger | null;
    estimatorState?: QuotaCapPersistedState | null;
    estimatorSeriesKeys?: Iterable<string>;
}): number {
    const known = new Set<string>();
    const add = (raw?: string | null) => {
        const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
        if (clean && clean !== 'default' && clean !== UNVERIFIED_CLI_ACCOUNT_KEY) {
            known.add(clean);
        }
    };
    if (params.emails) {
        for (const e of params.emails) { add(e); }
    }
    if (params.snapshotEmails) {
        for (const e of params.snapshotEmails) { add(e); }
    }
    if (params.billingDaysMap && typeof params.billingDaysMap === 'object') {
        for (const e of Object.keys(params.billingDaysMap)) { add(e); }
    }
    if (params.durableGlobalBucket) {
        const diskBilling = params.durableGlobalBucket.get<Record<string, unknown> | null>('accountBillingDays', null);
        if (diskBilling && typeof diskBilling === 'object' && !Array.isArray(diskBilling)) {
            for (const e of Object.keys(diskBilling)) { add(e); }
        }
        const diskSnaps = params.durableGlobalBucket.get<Array<{ email?: string }> | null>('accountSnapshots', null);
        if (Array.isArray(diskSnaps)) {
            for (const s of diskSnaps) { add(s?.email); }
        }
    }
    if (params.dailyLedger) {
        for (const b of params.dailyLedger.getTodayActive()) { add(b.accountEmail); }
        for (const s of params.dailyLedger.getSettledEntries()) { add(s.accountEmail); }
    }
    const addSeries = (keys: Iterable<string>) => {
        for (const seriesKey of keys) {
            add(parseQuotaCapSeriesKey(seriesKey)?.account);
        }
    };
    if (params.estimatorSeriesKeys) { addSeries(params.estimatorSeriesKeys); }
    if (params.estimatorState) {
        for (const record of [
            params.estimatorState.activeCycles,
            params.estimatorState.settledCycles,
            params.estimatorState.pinnedBaselines,
        ]) {
            if (record) { addSeries(Object.keys(record)); }
        }
    }
    return known.size;
}

/**
 * Redact raw account emails, series keys, internal call-ID buffers, and CLI binary paths
 * from `QuotaCapUiSummary` when SEC-04 `privacyMasked` is active.
 */
export function redactQuotaCapSummaryForPrivacy(
    summary: QuotaCapUiSummary,
    options?: {
        accountHandle?: string;
        displayAccount?: string;
        redactFn?: (text: string) => string;
    },
): QuotaCapUiSummary {
    const redactText = options?.redactFn ?? ((s: string) => s);
    const isRealAccount = summary.account !== 'default' && summary.account !== UNVERIFIED_CLI_ACCOUNT_KEY;
    const safeAccount = isRealAccount ? (options?.accountHandle || '****@redacted') : summary.account;
    const safeDisplay = options?.displayAccount
        ? redactText(options.displayAccount)
        : redactText(summary.displayAccount);

    const redactPin = (pin: PinnedQuotaCapBaseline | null | undefined): PinnedQuotaCapBaseline | null => {
        if (!pin) { return null; }
        return {
            ...pin,
            ...(pin.dominantModel ? { dominantModel: redactText(pin.dominantModel) } : {}),
            ...(pin.label ? { label: redactText(pin.label) } : {}),
        };
    };

    const redactWin = (w: QuotaCapWindowUiSummary): QuotaCapWindowUiSummary => {
        const proj = w.projection;
        const safeComparison = proj.comparison
            ? {
                ...proj.comparison,
                baselineDominantModel: proj.comparison.baselineDominantModel
                    ? redactText(proj.comparison.baselineDominantModel)
                    : null,
                subjectDominantModel: proj.comparison.subjectDominantModel
                    ? redactText(proj.comparison.subjectDominantModel)
                    : null,
            }
            : proj.comparison;
        const safeProj = {
            ...proj,
            account: safeAccount,
            displayAccount: safeDisplay,
            seriesKey: `${safeAccount}|${proj.pool}|${proj.window}`,
            pinnedBaseline: redactPin(proj.pinnedBaseline),
            comparison: safeComparison,
        };
        const safeActive = w.activeCycle
            ? {
                ...w.activeCycle,
                seenCallIds: [],
                compactedCallIds: [],
                compactedCallMeta: undefined,
                ledgerEntries: {},
                dominantModelHint: w.activeCycle.dominantModelHint
                    ? redactText(w.activeCycle.dominantModelHint)
                    : null,
                modelCosts: Object.fromEntries(
                    Object.entries(w.activeCycle.modelCosts || {}).map(([k, v]) => [redactText(k), v]),
                ),
            }
            : null;
        return {
            ...w,
            projection: safeProj,
            activeCycle: safeActive,
            ...('pinnedBaseline' in w ? { pinnedBaseline: redactPin((w as { pinnedBaseline?: PinnedQuotaCapBaseline | null }).pinnedBaseline) } : {}),
            mixShiftNote: w.mixShiftNote ? redactText(w.mixShiftNote) : '',
            activeDominantModelLabel: w.activeDominantModelLabel ? redactText(w.activeDominantModelLabel) : null,
            settledCycles: (w.settledCycles || []).map(sc => ({
                ...sc,
                callIds: undefined,
                callCosts: undefined,
                dominantModel: sc.dominantModel ? redactText(sc.dominantModel) : null,
                dominantModelLabel: redactText(sc.dominantModelLabel),
            })),
        };
    };

    const redactedPools: Record<string, QuotaCapPoolUiSummary> = {};
    for (const [poolKey, pool] of Object.entries(summary.pools)) {
        const fiveHour = redactWin(pool.fiveHour);
        const weekly = redactWin(pool.weekly);
        const primary = pool.primaryWindow === '7d' ? weekly : fiveHour;
        redactedPools[poolKey] = {
            ...pool,
            label: redactText(pool.label),
            fiveHour,
            weekly,
            primary,
        };
    }

    const cli = summary.agyUsageCliStatus;
    const safeCli: AgyUsageCliUiStatus | null = cli
        ? {
            ...cli,
            lastError: cli.lastError ? redactText(cli.lastError) : null,
            ...(cli.statusText ? { statusText: redactText(cli.statusText) } : {}),
            ...(cli.isolatedQuotaText ? { isolatedQuotaText: redactText(cli.isolatedQuotaText) } : {}),
        }
        : null;

    return {
        ...summary,
        account: safeAccount,
        displayAccount: safeDisplay,
        pools: redactedPools,
        tightestPool: summary.tightestPool ? (redactedPools[summary.tightestPool.pool] ?? null) : null,
        agyUsageCliStatus: safeCli,
    };
}

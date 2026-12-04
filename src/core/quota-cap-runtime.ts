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
import type { DailyLedger, LedgerAccountBucket, LedgerRecordedCall, LedgerSettledEntry } from '../daily-ledger';
import type { DurableState, DurableStateCommitReceipt } from '../durable-state';
import { ledgerDedupKey } from '../gm/tracker';
import type { GMCallEntry, GMSummary } from '../gm/types';
import { getQuotaPoolKey, resolveModelId, type ModelConfig, type UserQuotaSummary } from '../models';
import {
    selectMonitorQuotaGroups,
    type AgyUsageCliUiStatus,
    type QuotaCapPoolUiSummary,
    type QuotaCapUiSummary,
    type QuotaCapWindowUiSummary,
} from '../monitor-overview';
import {
    costFromTokens,
    findPricingForDate,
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
    mergeQuotaCapState3Way,
    normalizeQuotaCapAccount,
    QuotaCapEstimator,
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
 * Resolve canonical quota pool key (`'gemini'`, `'premium'`, or independent model pool)
 * for an observed model call.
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
    const resolved = resolveModelId(fallback) || fallback;
    const pool = getQuotaPoolKey(resolved);
    return pool ? pool.trim().toLowerCase() : null;
}

function accountMatchesTarget(callAccount: string | undefined | null, targetAccountEmail: string): boolean {
    const cleanTarget = targetAccountEmail.trim().toLowerCase();
    const cleanCall = typeof callAccount === 'string' ? callAccount.trim().toLowerCase() : '';
    if (!cleanTarget || cleanTarget === 'default') {
        return !cleanCall || cleanCall === 'default';
    }
    return !cleanCall || cleanCall === cleanTarget;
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

function recordedCallToQuotaCapInput(
    rc: LedgerRecordedCall,
    customPricing: Readonly<Record<string, ModelPricing>>,
    orchestratorPricingMode: OrchestratorPricingMode | undefined,
    nowMs: number,
): { pool: string; item: QuotaCapCallInput } | null {
    if (!rc || !rc.callId) { return null; }
    const pool = resolveQuotaCapPoolForCall(rc.modelId, undefined, rc.modelKey);
    if (!pool) { return null; }
    const custom = isCustomModel(rc.modelId, rc.modelKey) || isCustomModelForQuotaCap(rc.modelId, rc.modelKey);
    const pricingModel = selectPricingModel(rc.modelId || rc.modelKey, '', customPricing);
    const pricing = findPricingForDate(pricingModel, customPricing, rc.createdAt || '', undefined, orchestratorPricingMode);
    let costUsd: number | null = null;
    let isPriced = false;
    if (pricing) {
        costUsd = costFromTokens(rc, pricing);
        isPriced = true;
    } else if (!rc.unpriced && typeof rc.estimatedCost === 'number' && Number.isFinite(rc.estimatedCost) && rc.estimatedCost > 0) {
        costUsd = rc.estimatedCost;
        isPriced = true;
    }
    const parsedTs = rc.createdAt ? Date.parse(rc.createdAt) : NaN;
    const timestampMs = typeof rc.createdAtMs === 'number' && Number.isFinite(rc.createdAtMs) && rc.createdAtMs > 0
        ? rc.createdAtMs
        : (Number.isFinite(parsedTs) && parsedTs > 0 ? parsedTs : nowMs);
    return {
        pool,
        item: {
            callId: rc.callId,
            timestampMs,
            model: rc.modelId || rc.modelKey,
            label: rc.modelKey,
            costUsd,
            isPriced,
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
 */
export function collectPoolCallsForQuotaCap(params: {
    accountEmail?: string | null;
    dailyLedger?: DailyLedger | { active: readonly LedgerAccountBucket[]; settled: readonly LedgerSettledEntry[] } | null;
    gmSummary?: GMSummary | null;
    customPricing?: Readonly<Record<string, ModelPricing>>;
    orchestratorPricingMode?: OrchestratorPricingMode;
    nowMs?: number;
}): Map<string, QuotaCapCallInput[]> {
    const nowMs = typeof params.nowMs === 'number' && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
    const targetEmail = (params.accountEmail || '').trim();
    const customPricing = params.customPricing ?? {};
    const orchMode = params.orchestratorPricingMode;
    const byPool = new Map<string, Map<string, QuotaCapCallInput>>();

    const putItem = (pool: string, item: QuotaCapCallInput) => {
        const cleanPool = pool.trim().toLowerCase();
        const callId = (item.callId || '').trim();
        if (!cleanPool || !callId) { return; }
        let poolMap = byPool.get(cleanPool);
        if (!poolMap) {
            poolMap = new Map();
            byPool.set(cleanPool, poolMap);
        }
        if (!poolMap.has(callId)) {
            poolMap.set(callId, item);
        }
    };

    if (params.dailyLedger) {
        const activeBuckets = 'getTodayActive' in params.dailyLedger
            ? params.dailyLedger.getTodayActive()
            : params.dailyLedger.active;
        const settledEntries = 'getSettledEntries' in params.dailyLedger
            ? params.dailyLedger.getSettledEntries()
            : params.dailyLedger.settled;

        for (const bucket of activeBuckets || []) {
            if (!accountMatchesTarget(bucket.accountEmail, targetEmail)) { continue; }
            for (const rc of bucket.recordedCalls || []) {
                if (!accountMatchesTarget(rc.account || bucket.accountEmail, targetEmail)) { continue; }
                const built = recordedCallToQuotaCapInput(rc, customPricing, orchMode, nowMs);
                if (built) { putItem(built.pool, built.item); }
            }
        }
        for (const settled of settledEntries || []) {
            if (!accountMatchesTarget(settled.accountEmail, targetEmail)) { continue; }
            for (const rc of settled.settledCalls || []) {
                if (!accountMatchesTarget(rc.account || settled.accountEmail, targetEmail)) { continue; }
                const built = recordedCallToQuotaCapInput(rc, customPricing, orchMode, nowMs);
                if (built) { putItem(built.pool, built.item); }
            }
        }
    }

    if (params.gmSummary?.conversations) {
        for (const conv of params.gmSummary.conversations) {
            if (!conv?.cascadeId || !Array.isArray(conv.calls)) { continue; }
            for (const call of conv.calls) {
                if (!call || isZeroUsageInFlightCall(call)) { continue; }
                if (!accountMatchesTarget(call.accountEmail, targetEmail)) { continue; }
                const pool = resolveQuotaCapPoolForCall(call.model, call.responseModel, call.modelDisplay);
                if (!pool) { continue; }
                const safeCall = Array.isArray(call.stepIndices)
                    ? call
                    : { ...call, stepIndices: [] };
                const callId = ledgerDedupKey(conv.cascadeId, safeCall);
                if (byPool.get(pool)?.has(callId)) { continue; }
                const custom = isCustomModel(call.model, call.modelDisplay)
                    || isCustomModelForQuotaCap(call.model || call.responseModel, call.modelDisplay);
                const pricingModel = selectPricingModel(call.model || call.modelDisplay, call.responseModel, customPricing);
                const pricing = findPricingForDate(pricingModel, customPricing, call.createdAt || '', undefined, orchMode);
                const costUsd = pricing ? costFromTokens(call, pricing) : null;
                const isPriced = Boolean(pricing);
                const parsedTs = call.createdAt ? Date.parse(call.createdAt) : NaN;
                const timestampMs = Number.isFinite(parsedTs) && parsedTs > 0 ? parsedTs : nowMs;
                putItem(pool, {
                    callId,
                    timestampMs,
                    model: call.model || call.responseModel || call.modelDisplay,
                    label: call.modelDisplay || call.model,
                    costUsd,
                    isPriced,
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

    const callsByPool = params.includeAccountCalls === false
        ? new Map<string, QuotaCapCallInput[]>()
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
        const poolCalls = callsByPool.get(pool) ?? [];

        const fiveHourFrac = group.fiveHourQuota
            ? group.fiveHourQuota.remainingFraction
            : group.minimum;
        const fiveHourResetTime = group.fiveHourQuota
            ? group.fiveHourQuota.resetTime
            : group.resetTime;
        const fiveHourResetEpoch = group.fiveHourQuota
            ? group.fiveHourQuota.resetAt
            : (group.resetTime ? (Date.parse(group.resetTime) || null) : null);

        if (typeof fiveHourFrac === 'number' && Number.isFinite(fiveHourFrac) && fiveHourFrac >= 0 && fiveHourFrac <= 1) {
            params.estimator.observe({
                account,
                pool,
                window: '5h',
                remainingFraction: fiveHourFrac,
                resetTime: fiveHourResetTime,
                resetEpoch: fiveHourResetEpoch,
                observedAtMs: nowMs,
                calls: poolCalls,
            });
            observedAny = true;
        }

        if (group.weeklyQuota) {
            const weeklyFrac = group.weeklyQuota.remainingFraction;
            if (typeof weeklyFrac === 'number' && Number.isFinite(weeklyFrac) && weeklyFrac >= 0 && weeklyFrac <= 1) {
                params.estimator.observe({
                    account,
                    pool,
                    window: '7d',
                    remainingFraction: weeklyFrac,
                    resetTime: group.weeklyQuota.resetTime,
                    resetEpoch: group.weeklyQuota.resetAt,
                    observedAtMs: nowMs,
                    calls: poolCalls,
                });
                observedAny = true;
            }
        }
    }
    return observedAny;
}

/**
 * Stateful coordinator keeping an in-memory `QuotaCapEstimator` lossless-synced
 * with `DurableState` (`getQuotaCapState` / `updateQuotaCapState` / `reloadIfChanged`).
 */
export class QuotaCapStateCoordinator {
    readonly estimator: QuotaCapEstimator;
    private lastSyncedState: QuotaCapPersistedState;
    private lastSyncedJson: string;

    constructor(durableState?: DurableState | null) {
        const initial = durableState ? durableState.getQuotaCapState() : undefined;
        this.estimator = QuotaCapEstimator.deserialize(initial);
        this.lastSyncedState = this.estimator.serialize();
        this.lastSyncedJson = JSON.stringify(this.lastSyncedState);
    }

    /** Reconcile in-memory estimator after `durableState.reloadIfChanged()` returns `true`. */
    reconcileFromDurableState(durableState: DurableState): boolean {
        const diskState = durableState.getQuotaCapState();
        const localState = this.estimator.serialize();
        const merged = mergeQuotaCapState3Way(this.lastSyncedState, localState, diskState);
        const mergedJson = JSON.stringify(merged);
        const prevLocalJson = JSON.stringify(localState);
        this.estimator.restore(merged);
        this.lastSyncedState = this.estimator.serialize();
        this.lastSyncedJson = JSON.stringify(this.lastSyncedState);
        return mergedJson !== prevLocalJson;
    }

    /** Persist `estimator.serialize()` to `durableState` when dirty (non-blocking). */
    persistIfDirty(durableState?: DurableState | null): boolean {
        const current = this.estimator.serialize();
        const currentJson = JSON.stringify(current);
        if (currentJson === this.lastSyncedJson) {
            return false;
        }
        this.lastSyncedState = current;
        this.lastSyncedJson = currentJson;
        if (durableState) {
            void durableState.updateQuotaCapState(current).then((merged) => {
                const afterWriteLocal = this.estimator.serialize();
                if (JSON.stringify(afterWriteLocal) === currentJson) {
                    this.estimator.restore(merged);
                    this.lastSyncedState = this.estimator.serialize();
                    this.lastSyncedJson = JSON.stringify(this.lastSyncedState);
                }
            }).catch(() => {});
        }
        return true;
    }

    /** Persist & flush immediately with commit receipt (used for user pin/unpin actions). */
    async persistAndFlush(durableState: DurableState): Promise<DurableStateCommitReceipt> {
        const current = this.estimator.serialize();
        const pUpdate = durableState.updateQuotaCapStateWithReceipt(current);
        const flushReceipt = await durableState.flush();
        if (flushReceipt.committed) {
            const { state: merged } = await pUpdate;
            this.estimator.restore(merged);
            this.lastSyncedState = this.estimator.serialize();
            this.lastSyncedJson = JSON.stringify(this.lastSyncedState);
        }
        return flushReceipt;
    }

    pinBaseline(params: {
        account?: string | null;
        pool: string;
        window: QuotaCapWindow;
        impliedCapUsd?: number | null;
        nowMs?: number;
    }): PinnedQuotaCapBaseline | null {
        const account = normalizeQuotaCapAccount(params.account ?? 'default');
        const source = typeof params.impliedCapUsd === 'number' && Number.isFinite(params.impliedCapUsd) && params.impliedCapUsd > 0
            ? { impliedCapUsd: params.impliedCapUsd }
            : undefined;
        return this.estimator.pinBaseline(
            { account, pool: params.pool, window: params.window },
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
        return this.estimator.unpinBaseline(
            { account, pool: params.pool, window: params.window },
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
    const redact = (raw: string): string => {
        const cliSafe = redactCliDiagnosticText(raw);
        return options?.privacyMasked && options.redactFn ? options.redactFn(cliSafe) : cliSafe;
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

    const maskedAccountKey = options?.privacyMasked
        && res.estimatorAccountKey !== 'default'
        && res.estimatorAccountKey !== UNVERIFIED_CLI_ACCOUNT_KEY
        ? (options.accountHandle || '****@redacted')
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
    if (params.estimatorState) {
        for (const record of [
            params.estimatorState.activeCycles,
            params.estimatorState.settledCycles,
            params.estimatorState.pinnedBaselines,
        ]) {
            if (!record) { continue; }
            for (const seriesKey of Object.keys(record)) {
                const pipe = seriesKey.indexOf('|');
                if (pipe > 0) { add(seriesKey.slice(0, pipe)); }
            }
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

    const redactWin = (w: QuotaCapWindowUiSummary): QuotaCapWindowUiSummary => {
        const proj = w.projection;
        const safeProj = {
            ...proj,
            account: safeAccount,
            displayAccount: safeDisplay,
            seriesKey: `${safeAccount}|${proj.pool}|${proj.window}`,
        };
        const safeActive = w.activeCycle
            ? {
                ...w.activeCycle,
                seenCallIds: [],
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
            activeDominantModelLabel: w.activeDominantModelLabel ? redactText(w.activeDominantModelLabel) : null,
            settledCycles: (w.settledCycles || []).map(sc => ({
                ...sc,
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

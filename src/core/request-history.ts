import type { DailyMergedLateCall, DailyStoreState } from '../daily-store';
import { isValidCallTimestamp } from '../gm/parser';
import { ledgerDedupKey } from '../gm/tracker';
import { cacheWriteSplit, type GMCallEntry } from '../gm/types';
import type { Generation } from './sharded-json-store';
import { count, identifier, list, record } from './v2-schemas';

/** Host join keys are non-enumerable. Never send these storage views to a panel. */
export type RequestHistoryCall = Readonly<Pick<GMCallEntry,
    'executionId' | 'model' | 'modelDisplay' | 'responseModel' | 'modelAccuracy' | 'createdAt' |
    'inputTokens' | 'outputTokens' | 'thinkingTokens' | 'cacheReadTokens' | 'cacheCreationTokens' |
    'cacheCreation5mTokens' | 'cacheCreation1hTokens' |
    'cacheReadTokensNullable' | 'cacheCreationTokensNullable' | 'cacheTelemetryAvailable' |
    'ttftSeconds' | 'streamingSeconds'
>> & Readonly<Partial<Pick<GMCallEntry, 'hasError' | 'retries'>>> & { readonly stepIndices: readonly number[] };

export type RequestHistory = readonly {
    readonly cascadeId: string;
    readonly trajectoryId?: string;
    readonly calls: readonly RequestHistoryCall[];
}[];

export const EMPTY_HISTORY: RequestHistory = Object.freeze([]);
const generations = new WeakMap<Generation, RequestHistory>();
type HistoryOwner = { getRequestHistory(): RequestHistory };
const owners = new WeakMap<RequestHistory, { store: WeakRef<HistoryOwner>; snapshot: WeakRef<Generation> }>();

/** Renderers may outlive a clear, reload or disposal. A grant must not retain the store. */
export function currentHistory(view: RequestHistory): boolean {
    const owner = owners.get(view);
    return !owner || owner.store.deref()?.getRequestHistory() === view;
}
// The store reuses unchanged shard objects across verified generations.
const conversations = new WeakMap<object, RequestHistory[number]>();

// The panel calendar may lag the verified generation. Require the same local
// call and breakdown in both, never a workspace bucket or a cached shard label.
export function historicalProjects(view: RequestHistory, archive: DailyStoreState) {
    const shards = owners.get(view)?.snapshot.deref()?.shards;
    const projects = new Map<string, string>();
    if (!shards || !currentHistory(view)) { return projects; }
    const matched = new Map<string, DailyMergedLateCall | undefined>();
    const tokens = ['inputTokens', 'outputTokens', 'thinkingTokens', 'cacheReadTokens', 'cacheCreationTokens',
        'cacheCreation5mTokens', 'cacheCreation1hTokens'] as const;
    for (const [date, { cycles }] of Object.entries(archive.records)) {
        const month = shards['telemetry-v2/daily-archive/' + date.slice(0, 7) + '.json'] as DailyStoreState['records'];
        cycles.forEach((cycle, i) => {
            const saved = month?.[date]?.cycles[i];
            if (!cycle.lateMergedCalls || !saved || saved.startTime !== cycle.startTime
                || saved.endTime !== cycle.endTime) { return; }
            const evidence = [cycle, saved].map(c => ({ c, ids: new Set(c.recordedCallIds) }));
            for (const [key, call] of Object.entries(cycle.lateMergedCalls)) {
                const w = call.workspace;
                const original = saved.lateMergedCalls?.[key];
                const valid = !matched.has(key) && w && /^(?:\/(?![\\/])|[a-z]:[\\/])/i.test(w)
                    && original?.workspace === w && original.cascadeId === call.cascadeId
                    && original.surface === call.surface
                    && tokens.every(k => original[k] === call[k])
                    && evidence.every(({ c, ids }) => {
                        const stats = c.workspaceBreakdown?.[w];
                        const entry = c.lateMergedCalls?.[key];
                        return !c.isLive && ids.has(key) && entry?.callId === key && entry.authority === 'local'
                            && stats?.authority === 'local' && stats.calls > 0
                            && entry.surface && (stats.bySurface?.[entry.surface]?.calls ?? 0) > 0;
                    });
                matched.set(key, valid ? original : undefined);
            }
        });
    }
    for (const { cascadeId } of view) {
        const { calls } = shards['telemetry-v2/conversations/' + cascadeId + '.json'] as { calls: GMCallEntry[] };
        let workspace: string | undefined;
        const seen = new Set<string>();
        if (calls.every(call => {
            if (!call.stepIndices.length || typeof call.executionId !== 'string'
                || !call.executionId || /[\uD800-\uDFFF]/u.test(call.executionId)) { return false; }
            const key = ledgerDedupKey(cascadeId, call);
            const entry = matched.get(key);
            if (!entry || entry.cascadeId !== cascadeId || seen.has(key)) { return false; }
            seen.add(key);
            workspace ??= entry.workspace;
            const account = entry.accountEmail || entry.account;
            return entry.workspace === workspace && (!account || !call.accountEmail || account === call.accountEmail)
                && (!call.createdAt || !entry.createdAt || call.createdAt === entry.createdAt)
                && tokens.every(k => entry[k] === call[k]);
        }) && workspace) { projects.set(cascadeId, workspace); }
    }
    return projects;
}

function model(value: unknown): string {
    return typeof value === 'string' && /^(?:model_|claude|gemini|gpt|o[134]|antigravity|grok|deepseek|qwen|llama|mistral|orchestrator)[\w.()+ -]{0,72}$/i.test(value)
        && !/(?:secret|password|token|acct-|sk-|key-|[a-z0-9]{24})/i.test(value) ? value : '';
}

function historyCall(value: unknown): RequestHistoryCall {
    const c = record(value);
    const responseModel = c.modelAccuracy === 'exact' ? model(c.responseModel) : '';
    const timing = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
    const cache = (n: unknown) => n == null ? n : count(n);
    const call: RequestHistoryCall = {
        executionId: typeof c.executionId === 'string' ? c.executionId : '',
        stepIndices: Object.freeze(list(c.stepIndices).map(count)),
        model: model(c.model), modelDisplay: model(c.modelDisplay), responseModel,
        modelAccuracy: responseModel ? 'exact' : 'placeholder',
        createdAt: isValidCallTimestamp(c.createdAt) ? c.createdAt : '',
        inputTokens: count(c.inputTokens), outputTokens: count(c.outputTokens), thinkingTokens: count(c.thinkingTokens),
        cacheReadTokens: count(c.cacheReadTokens), cacheCreationTokens: count(c.cacheCreationTokens),
        ...cacheWriteSplit(c.cacheCreation5mTokens, c.cacheCreation1hTokens),
        cacheReadTokensNullable: cache(c.cacheReadTokensNullable), cacheCreationTokensNullable: cache(c.cacheCreationTokensNullable),
        cacheTelemetryAvailable: typeof c.cacheTelemetryAvailable === 'boolean' ? c.cacheTelemetryAvailable : undefined,
        ttftSeconds: timing(c.ttftSeconds), streamingSeconds: timing(c.streamingSeconds),
        hasError: typeof c.hasError === 'boolean' ? c.hasError : undefined,
        retries: c.retries == null ? undefined : count(c.retries),
    };
    return Object.freeze(Object.defineProperty(call, 'executionId', { enumerable: false }));
}

/** Only called after a successful durable read or publication. No restoration, I/O or accounting. */
export function canonicalRequestHistory(generation: Generation, owner: HistoryOwner): RequestHistory {
    const cached = generations.get(generation);
    if (cached) { return cached; }
    const result: RequestHistory[number][] = [];
    let total = 0;
    try {
        for (const [key, value] of Object.entries(generation.shards)) {
            if (!key.startsWith('telemetry-v2/conversations/')) { continue; }
            const shard = record(value);
            const cascadeId = identifier(shard.rawCascadeId);
            if (key !== `telemetry-v2/conversations/${cascadeId}.json`) { throw new Error(); }
            const calls = list(shard.calls);
            total += calls.length;
            if (!calls.length) { continue; }
            let view = conversations.get(shard);
            if (!view) {
                // Variants can disqualify a replaced trajectory, never supply requests.
                const ids = new Set(list(shard.variants).map(v => record(v).trajectoryId).filter(Boolean));
                if (ids.size > 1) { continue; }
                const trajectoryId = ids.size ? identifier([...ids][0]) : undefined;
                view = Object.freeze(Object.defineProperties({ calls: Object.freeze(calls.map(historyCall)) },
                    { cascadeId: { value: cascadeId }, trajectoryId: { value: trajectoryId } })) as RequestHistory[number];
                conversations.set(shard, view);
            }
            result.push(view);
        }
        if (total !== generation.manifest.totals.totalCalls) { result.length = 0; }
    } catch { result.length = 0; }
    generations.set(generation, Object.freeze(result));
    owners.set(result, { store: new WeakRef(owner), snapshot: new WeakRef(generation) });
    return result;
}

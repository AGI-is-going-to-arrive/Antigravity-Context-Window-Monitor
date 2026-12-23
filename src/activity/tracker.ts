// ─── Activity Tracker Class ──────────────────────────────────────────────────
// Core ActivityTracker class: trajectory processing, step recording, GM injection,
// summary generation, archive management, and state serialization.

import { LSInfo } from '../discovery';
import { rpcCall } from '../rpc-client';
import { MAX_TRAJECTORY_STEPS } from '../constants';
import { backendPollBreaker } from '../core/poll-coordinator';
import { getTrajectoryPollBudgetSnapshot, trajectoryPollTick } from '../core/swarm-registry';
import { parseGeneratorStepIndex } from '../gm/types';
import { normalizeModelDisplayName } from '../models';
import { tBi } from '../i18n-core';
import type { GMSummary, GMModelStats } from '../gm-tracker';
import type {
    ModelActivityStats,
    StepEvent,
    ActivityArchive,
    ArchiveResetOptions,
    SubAgentTokenEntry,
    CheckpointSnapshot,
    ConversationBreakdown,
    ActivitySummary,
    ActivityTrackerState,
} from './types';
import {
    classifyStep,
    truncate,
    stepDurationReasoning,
    stepDurationTool,
    extractToolDetail,
    extractToolName,
    buildGMEventKey,
    buildRawStepFingerprint,
    buildLegacyStepEventIdentity,
    extractNotifyMessage,
    buildGMVirtualPreview,
    sameStepDistribution,
    mergeActivityStats,
    mergeGMStats,
    normalizeStepsByModelRecord,
    projectStepEvent,
} from './helpers';
import { activityShape, numericParity, wire } from '../core/v2-state-projection';

// ─── ActivityTracker Configuration ───────────────────────────────────────────

export interface ActivityTrackerConfig {
    /** Maximum recent step events kept in persisted snapshots (clamped 10..500, default 100). */
    maxRecentSteps?: number;
    /** Maximum activity archives kept on reset (clamped 1..100, default 20). */
    maxArchives?: number;
}

const DEFAULT_MAX_RECENT_STEPS = 100;
const DEFAULT_MAX_ARCHIVES = 20;

function isErrorMarker(event: StepEvent): boolean {
    const error = classifyStep('CORTEX_STEP_TYPE_ERROR_MESSAGE');
    return event.source === 'step' && event.category === error.category
        && event.icon === error.icon && event.detail === error.label && event.stepFingerprint === undefined;
}

function normalizeClampedInt(value: unknown, min: number, max: number, fallback: number): number {
    return typeof value === 'number' && Number.isFinite(value) && value > 0
        ? Math.min(Math.max(Math.round(value), min), max)
        : fallback;
}
const normalizeMaxRecentSteps = (v: unknown, fb = DEFAULT_MAX_RECENT_STEPS) => normalizeClampedInt(v, 10, 500, fb);
const normalizeMaxArchives = (v: unknown, fb = DEFAULT_MAX_ARCHIVES) => normalizeClampedInt(v, 1, 100, fb);

function formatStatusBarParts(reasoning: number, toolCalls: number, estSteps: number, tokens: number): string {
    const parts: string[] = [];
    if (reasoning > 0) { parts.push(`🧠${reasoning}`); }
    if (toolCalls > 0) { parts.push(`⚡${toolCalls}`); }
    if (estSteps > 0) { parts.push(`📊+${estSteps}`); }
    if (tokens > 0) { parts.push(`🪙${tokens >= 1000 ? (tokens / 1000).toFixed(1) + 'k' : String(tokens)}`); }
    return parts.length > 0 ? parts.join(' ') : '🧠0 ⚡0';
}

/**
 * Re-scan a small tail window so late-filled planner responses can replace
 * earlier empty placeholder steps without rebuilding the whole timeline.
 */
const STEP_TAIL_REFRESH_WINDOW = 12;
const STEP_TAIL_RESTORE_WINDOW = 64;
const MAX_PENDING_PLANNER_REFRESH_ATTEMPTS = 6;
const STEP_FETCH_OVERLAP = 20;
const STEP_FETCH_FALLBACK_WINDOWS = [80, 40, 20, 10, 1];
const STEP_FETCH_MAX_BYTES = 8 * 1024 * 1024;

type StepGap = { start: number; end: number };
type TrajectoryProgress = {
    stepCount: number;
    processedIndex: number;
    dominantModel: string;
    lastStatus: string;
    requestedModel: string;
    generatorModel: string;
    stepGaps?: StepGap[];
    retryWindow?: number;
    shortPage?: boolean;
};
type StepPage = { offset: number; steps: Record<string, unknown>[] };

function hasObservedStep(progress: TrajectoryProgress | undefined, index: number): boolean {
    return !!progress && index < progress.processedIndex
        && !progress.stepGaps?.some(gap => index >= gap.start && index < gap.end);
}

async function fetchActivitySteps(
    ls: LSInfo,
    cascadeId: string,
    stepCount: number,
    offset: number,
    progress: TrajectoryProgress,
    signal?: AbortSignal,
): Promise<StepPage | null> {
    const stepRead = { purpose: 'activity' } as const;
    const readPage = async (startIndex: number, hasFallback: boolean): Promise<StepPage | null> => {
        signal?.throwIfAborted();
        const budget = getTrajectoryPollBudgetSnapshot();
        if (budget && (budget.effectiveRequestsLeft <= 0 || budget.effectiveBytesLeft <= 0 || budget.remainingMs <= 0)) {
            return null;
        }
        const reserve = hasFallback && budget && budget.effectiveRequestsLeft > 1 ? 2 : 1;
        const maxResponseBytes = budget
            ? Math.min(STEP_FETCH_MAX_BYTES, Math.max(1, Math.floor(budget.effectiveBytesLeft / reserve)))
            : STEP_FETCH_MAX_BYTES;
        const timeoutMs = budget ? Math.min(15000, budget.remainingMs / reserve) : 15000;
        const response = await rpcCall(ls, 'GetCascadeTrajectorySteps', {
            cascadeId, startIndex, endIndex: stepCount, stepOffset: startIndex,
        }, timeoutMs, signal, { maxResponseBytes, stepRead });
        signal?.throwIfAborted();
        const steps: unknown = response?.steps;
        if (!Array.isArray(steps) || steps.length === 0 || steps.length > stepCount - startIndex) { return null; }
        const valid = steps.every((step, index) => !!step && typeof step === 'object' && !Array.isArray(step)
            && (step.stepIndex === undefined || parseGeneratorStepIndex(step.stepIndex) === startIndex + index));
        if (valid && startIndex + steps.length === stepCount) {
            backendPollBreaker(ls).clearByteBudgetPenalty(cascadeId, trajectoryPollTick(), stepRead);
        }
        return valid ? { offset: startIndex, steps } : null;
    };

    const budget = getTrajectoryPollBudgetSnapshot();
    const processedIndex = progress.processedIndex;
    let defaultWindow = stepCount - offset;
    if (budget?.effectiveRequestsLeft === 1) {
        if (progress.shortPage && processedIndex < stepCount) { defaultWindow = stepCount - processedIndex; }
        if (defaultWindow > STEP_FETCH_FALLBACK_WINDOWS[0]) { defaultWindow = STEP_FETCH_OVERLAP; }
    }
    const initialOffset = stepCount - Math.min(defaultWindow, progress.retryWindow ?? defaultWindow);
    const fallbackOffsets = STEP_FETCH_FALLBACK_WINDOWS.map(window => stepCount - window).filter(start => start > initialOffset);
    const rememberSmallerWindow = (error: unknown, start: number): boolean => {
        if (!(error instanceof Error) || !/^(?:RPC response exceeded \d+ bytes|RPC timeout)$/i.test(error.message)) {
            return false;
        }
        progress.retryWindow = STEP_FETCH_FALLBACK_WINDOWS.find(window => window < stepCount - start) ?? 1;
        return true;
    };
    let attemptedStart = initialOffset;
    let page: StepPage | null = null;
    try {
        page = await readPage(initialOffset, fallbackOffsets.length > 0);
        if (page && page.offset + page.steps.length <= processedIndex && processedIndex < stepCount && processedIndex > initialOffset) {
            attemptedStart = processedIndex;
            return await readPage(attemptedStart, fallbackOffsets.length > 0) ?? page;
        }
        return page;
    } catch (error) {
        if (signal?.aborted) { throw error; }
        if (!rememberSmallerWindow(error, attemptedStart)) { return page; }
    }

    for (const [index, start] of fallbackOffsets.entries()) {
        if (page && start <= processedIndex) { continue; }
        const requestsLeft = getTrajectoryPollBudgetSnapshot()?.effectiveRequestsLeft;
        if (requestsLeft !== undefined && requestsLeft <= fallbackOffsets.length - index - 1) { continue; }
        try {
            const tail = await readPage(start, index + 1 < fallbackOffsets.length);
            if (tail && tail.offset + tail.steps.length === stepCount) { return tail; }
        } catch (error) {
            if (signal?.aborted) { throw error; }
            if (!rememberSmallerWindow(error, start)) { break; }
        }
    }
    return page;
}

export class ActivityTracker {
    private _maxRecentSteps: number;
    private _maxArchives: number;
    // Model stats
    private _modelStats = new Map<string, ModelActivityStats>();
    private _subAgentTokens = new Map<string, SubAgentTokenEntry>();
    private _checkpointHistory: CheckpointSnapshot[] = [];
    private _conversationBreakdown = new Map<string, ConversationBreakdown>();
    // Legacy detail repair has its own read cursors. It must never rewind the accounting cursors.
    private _checkpointRepair?: {
        next: Map<string, number>;
        replay: ActivityTracker;
        missingSubAgents: boolean;
    };
    private _globalToolStats = new Map<string, number>();
    // GM-sourced sub-agent supplements (runtime-only, rebuilt each injectGMData() call)
    // Covers GM calls OUTSIDE the Steps API ~500 step window → no double-count with CP-based data
    private _gmSubAgentTokens = new Map<string, SubAgentTokenEntry>();
    private _totalUserInputs = 0;
    private _totalCheckpoints = 0;
    private _totalErrors = 0;

    // Sample distribution — built from the ~500 steps API can return.
    // When API can't return new steps, delta is distributed using these ratios.
    //   key = model name (or '' for no-model steps)
    //   value = { reasoning, toolCalls, errors, other } counts from sample
    private _sampleDist = new Map<string, { reasoning: number; toolCalls: number; errors: number; other: number }>();
    private _sampleTotal = 0;  // total sampled steps

    // Trajectory baselines — dominantModel is detected from sampled steps
    private _trajectories = new Map<string, TrajectoryProgress>();
    private _warmedUp = false;

    // Recent steps (ring buffer)
    private _recentSteps: StepEvent[] = [];
    private _pendingPlannerSteps = new Map<string, Map<number, number>>();
    private _tailRefreshQueue = new Set<string>();
    private _sessionStartTime: string;

    // Archive history
    private _archives: ActivityArchive[] = [];

    // ── Cached GM global aggregates (prevents flicker between poll paths) ──
    private _gmTotals: {
        inputTokens: number;
        outputTokens: number;
        cacheRead: number;
        credits: number;
        retries: number;
    } | null = null;
    private _gmModelBreakdown: Record<string, GMModelStats> | null = null;
    private _windowOutsideAttribution = new Map<string, {
        basis: 'estimated' | 'gm_recovered';
        stepsByModel: Record<string, number>;
        categoriesByModel?: Record<string, { reasoning: number; toolCalls: number; errors: number; userInputs: number }>;
    }>();

    constructor(config?: ActivityTrackerConfig) {
        this._maxRecentSteps = normalizeMaxRecentSteps(config?.maxRecentSteps, DEFAULT_MAX_RECENT_STEPS);
        this._maxArchives = normalizeMaxArchives(config?.maxArchives, DEFAULT_MAX_ARCHIVES);
        this._sessionStartTime = new Date().toISOString();
    }

    /** Update injected retention limits at runtime (zero `vscode` dependency). */
    updateConfig(config: ActivityTrackerConfig): void {
        if (config.maxRecentSteps !== undefined) {
            this._maxRecentSteps = normalizeMaxRecentSteps(config.maxRecentSteps, this._maxRecentSteps);
        }
        if (config.maxArchives !== undefined) {
            this._maxArchives = normalizeMaxArchives(config.maxArchives, this._maxArchives);
            if (this._archives.length > this._maxArchives) {
                this._archives = this._archives.slice(0, this._maxArchives);
            }
        }
    }

    /** Inspect effective retention configuration. */
    getConfig(): Required<ActivityTrackerConfig> {
        return {
            maxRecentSteps: this._maxRecentSteps,
            maxArchives: this._maxArchives,
        };
    }

    // ─── Core Update ─────────────────────────────────────────────────────

    /**
     * Process trajectory changes. Called from the main poll loop with
     * already-fetched trajectory data — no redundant RPC.
     *
     * DESIGN NOTES:
     * - Warm-up processes ALL conversations (including IDLE) so cumulative
     *   stats reflect the FULL usage within this quota cycle.
     * - When quota resets, archiveAndReset() snapshots everything and clears.
     */
    async processTrajectories(
        ls: LSInfo,
        trajectories: {
            cascadeId: string;
            stepCount: number;
            status: string;
            requestedModel?: string;
            generatorModel?: string;
        }[],
        signal?: AbortSignal,
    ): Promise<boolean> {
        this._normalizeModelState();
        const trajMap = new Map<string, {
            stepCount: number;
            status: string;
            requestedModel: string;
            generatorModel: string;
        }>();
        for (const t of trajectories) {
            trajMap.set(t.cascadeId, {
                stepCount: t.stepCount,
                status: t.status,
                requestedModel: t.requestedModel ? normalizeModelDisplayName(t.requestedModel) : '',
                generatorModel: t.generatorModel ? normalizeModelDisplayName(t.generatorModel) : '',
            });
        }

        const warmingUp = !this._warmedUp;
        this._warmedUp = true;
        let hasChanges = false;

        for (const [id, info] of trajMap) {
            signal?.throwIfAborted();
            const currSteps = info.stepCount;
            if (!Number.isSafeInteger(currSteps) || currSteps < 0 || currSteps > MAX_TRAJECTORY_STEPS) { continue; }
            let entry = this._trajectories.get(id);
            if (!entry) {
                if (!warmingUp && currSteps === 0) { continue; }
                entry = {
                    stepCount: 0,
                    processedIndex: 0,
                    dominantModel: '',
                    lastStatus: '',
                    requestedModel: info.requestedModel,
                    generatorModel: info.generatorModel,
                };
                this._trajectories.set(id, entry);
            }
            const statusChanged = info.status === 'CASCADE_RUN_STATUS_RUNNING' && entry.lastStatus !== info.status;
            entry.requestedModel = info.requestedModel;
            entry.generatorModel = info.generatorModel;

            if (currSteps < entry.stepCount) {
                entry.stepCount = currSteps;
                entry.processedIndex = Math.min(entry.processedIndex, currSteps);
                entry.retryWindow = undefined;
                entry.shortPage = undefined;
                entry.stepGaps = entry.stepGaps?.filter(gap => gap.start < currSteps)
                    .map(gap => ({ start: gap.start, end: Math.min(gap.end, currSteps) }));
                this._clearWindowOutsideAttribution(id);
                this._clearPendingPlannerStepsFrom(id, currSteps);
                this._recentSteps = this._recentSteps.filter(event =>
                    event.cascadeId !== id || event.stepIndex === undefined || event.stepIndex < currSteps
                );
                this._tailRefreshQueue.add(id);
                hasChanges = true;
            }

            if (currSteps === 0) {
                entry.lastStatus = info.status;
                this._tailRefreshQueue.delete(id);
                hasChanges ||= warmingUp;
                continue;
            }

            const pending = this._pendingPlannerSteps.get(id);
            const tailFloor = Math.max(0, currSteps - STEP_TAIL_RESTORE_WINDOW);
            let start = Math.min(entry.processedIndex, Math.max(0, currSteps - STEP_FETCH_OVERLAP));
            if (pending) {
                for (const stepIndex of pending.keys()) {
                    if (stepIndex < tailFloor) { pending.delete(stepIndex); }
                    else { start = Math.min(start, stepIndex); }
                }
                if (pending.size === 0) { this._pendingPlannerSteps.delete(id); }
            }

            const repairStart = this._checkpointRepair?.next.get(id);
            if (currSteps <= entry.processedIndex && !statusChanged
                && !pending?.size && !this._tailRefreshQueue.has(id)) {
                entry.lastStatus = info.status;
                // Live reads retain priority. Idle polls can recover older pages without
                // altering the live retry window or reinserting archived timeline events.
                if (repairStart !== undefined) {
                    const page = await fetchActivitySteps(ls, id, currSteps, repairStart, { ...entry }, signal);
                    signal?.throwIfAborted();
                    if (page && this._repairCheckpointDetails(id, page, entry, entry.processedIndex)) { hasChanges = true; }
                }
                continue;
            }

            const page = await fetchActivitySteps(ls, id, currSteps, start, entry, signal);
            if (!page) { continue; }
            signal?.throwIfAborted();
            const { steps, offset } = page;
            const covered = offset + steps.length;
            entry.shortPage = covered < currSteps;
            const previousProcessedIndex = entry.processedIndex;
            if (covered > previousProcessedIndex) {
                entry.retryWindow = undefined;
                const detectedModel = this._detectDominantModel(steps);
                const model = entry.dominantModel || detectedModel;
                const firstNew = Math.max(0, previousProcessedIndex - offset);
                for (let index = firstNew; index < steps.length; index++) {
                    this._processStep(steps[index], !warmingUp, offset + index, model, id);
                    if (warmingUp) { this._injectTimelineEvent(steps[index], offset + index, id); }
                }
                if (offset > previousProcessedIndex) {
                    entry.stepGaps = [...(entry.stepGaps ?? []), { start: previousProcessedIndex, end: offset }];
                }
                entry.processedIndex = covered;
                entry.dominantModel = detectedModel || entry.dominantModel;
                this._updateConversationBreakdown(id, firstNew ? steps.slice(firstNew) : steps, covered);
                hasChanges = true;
            } else if (statusChanged) {
                for (let index = Math.max(0, steps.length - STEP_FETCH_OVERLAP); index < steps.length; index++) {
                    this._injectTimelineEvent(steps[index], offset + index, id);
                }
                hasChanges = true;
            }

            if (this._checkpointRepair && (repairStart === undefined || offset <= repairStart)
                && this._repairCheckpointDetails(id, page, entry, previousProcessedIndex)) {
                hasChanges = true;
            }
            if (!warmingUp && this._refreshTimelineTail(steps, offset, id)) { hasChanges = true; }
            if (covered >= currSteps) {
                entry.retryWindow = undefined;
                this._tailRefreshQueue.delete(id);
            }
            entry.stepCount = entry.processedIndex;
            entry.lastStatus = info.status;
        }
        return hasChanges;
    }

    // ─── Step Processing ─────────────────────────────────────────────────

    /** Reconstruct missing legacy details in isolation, never adding replay to live counters. */
    private _repairCheckpointDetails(id: string, page: StepPage, entry: TrajectoryProgress, previous: number): boolean {
        const repair = this._checkpointRepair;
        if (!repair || !repair.next.size) { return false; }
        const { next, replay } = repair;
        const start = next.get(id) ?? previous;
        const end = page.offset + page.steps.length;
        if (end <= start) { return false; }

        const checkpoints = page.steps.filter((step, index) => {
            const absolute = page.offset + index;
            if (absolute < start || !hasObservedStep(entry, absolute) || step.type !== 'CORTEX_STEP_TYPE_CHECKPOINT') {
                return false;
            }
            // A baseline can span multiple archived periods in the same conversation.
            const created = (step.metadata as { createdAt?: string } | undefined)?.createdAt;
            return !this._archives.length || !created || Date.parse(created) >= Date.parse(this._sessionStartTime);
        });
        for (const step of checkpoints) {
            replay._processStep(step, true, undefined, entry.dominantModel, id);
        }
        if (checkpoints.length) { replay._updateConversationBreakdown(id, checkpoints, entry.processedIndex); }
        if (end < entry.processedIndex) {
            next.set(id, end);
            return false;
        }
        next.delete(id);

        // A truncated, shifted or unavailable page is not proof of the saved observations.
        if (replay._checkpointHistory.length !== this._totalCheckpoints) { return false; }
        for (const [name, stats] of this._modelStats) {
            if (!stats.checkpoints) { continue; }
            const seen = replay._modelStats.get(name);
            if (seen?.checkpoints !== stats.checkpoints || seen.inputTokens !== stats.inputTokens
                || seen.outputTokens !== stats.outputTokens) { return false; }
        }
        if (this._checkpointHistory.length < this._totalCheckpoints) {
            // Keep existing snapshots intact, including a live suffix received during repair.
            let matched = 0;
            const history = replay._checkpointHistory.map(point => {
                const saved = this._checkpointHistory[matched];
                if (!saved || saved.inputTokens !== point.inputTokens || saved.outputTokens !== point.outputTokens
                    || (saved.timestamp && saved.timestamp !== point.timestamp)) { return point; }
                matched++;
                return saved;
            });
            if (matched === this._checkpointHistory.length) { this._checkpointHistory = history; }
        }
        for (const [cascade, recovered] of replay._conversationBreakdown) {
            const current = this._conversationBreakdown.get(cascade);
            if (!current) { this._conversationBreakdown.set(cascade, recovered); }
            else {
                current.inputTokens = Math.max(current.inputTokens, recovered.inputTokens);
                current.outputTokens = Math.max(current.outputTokens, recovered.outputTokens);
            }
        }
        if (repair.missingSubAgents) { this._subAgentTokens = replay._subAgentTokens; }
        this._checkpointRepair = undefined;
        return true;
    }

    private _processStep(step: Record<string, unknown>, emitEvent = true, stepIndex?: number, contextModel?: string, cascadeId?: string): void {
        const type = (step.type as string) || '';
        const meta = (step.metadata || {}) as Record<string, unknown>;
        const model = normalizeModelDisplayName((meta.generatorModel as string) || '');
        const cls = classifyStep(type);
        const dur = cls.category === 'tool' ? stepDurationTool(meta) : stepDurationReasoning(meta);
        const observedAt = (meta.createdAt as string) || new Date().toISOString();
        const timestamp = emitEvent ? observedAt : '';
        const touchFirstSeen = (s: { firstSeenAt?: string }) => {
            if (!s.firstSeenAt || new Date(observedAt).getTime() < new Date(s.firstSeenAt).getTime()) { s.firstSeenAt = observedAt; }
        };
        const emitBuilt = (): StepEvent | null => {
            if (!emitEvent) { return null; }
            const ev = this._buildStepTimelineEvent(step, stepIndex, cascadeId, observedAt);
            if (ev) { this._upsertStepTimelineEvent(ev); }
            return ev;
        };

        if (cls.category === 'user') {
            this._totalUserInputs++;
            this._trackSample('', 'other');
            if (contextModel) {
                const s = this._getOrCreateStats(contextModel);
                s.userInputs++;
                touchFirstSeen(s);
            }
            emitBuilt();
            return;
        }

        if (type === 'CORTEX_STEP_TYPE_CHECKPOINT') {
            this._totalCheckpoints++;
            this._trackSample('', 'other');
            const mu = meta.modelUsage as Record<string, string> | undefined;
            if (mu) {
                const inTok = parseInt(mu.inputTokens || '0', 10);
                const outTok = parseInt(mu.outputTokens || '0', 10);
                const attrModel = normalizeModelDisplayName(contextModel || model || mu.model || '');
                if (attrModel) {
                    const s = this._getOrCreateStats(attrModel);
                    s.totalSteps++; s.checkpoints++; s.inputTokens += inTok; s.outputTokens += outTok;
                    touchFirstSeen(s);
                }
                const rawModel = mu.model || '';
                const rawDisplay = normalizeModelDisplayName(rawModel);
                const cacheTok = parseInt(mu.cacheReadTokens || '0', 10);
                if (rawModel && rawDisplay && rawDisplay !== attrModel) {
                    const key = `${rawModel}::${attrModel || 'unknown'}`;
                    const existing = this._subAgentTokens.get(key);
                    if (existing) {
                        const isCompression = existing.lastInputTokens > 0 && inTok < existing.lastInputTokens * 0.7;
                        existing.inputTokens += inTok; existing.outputTokens += outTok; existing.cacheReadTokens += cacheTok;
                        existing.count++;
                        if (isCompression) { existing.compressionEvents++; }
                        existing.lastInputTokens = inTok;
                        if (cascadeId && !existing.cascadeIds?.includes(cascadeId)) { (existing.cascadeIds ??= []).push(cascadeId); }
                    } else {
                        this._subAgentTokens.set(key, {
                            modelId: rawModel, displayName: rawDisplay, ownerModel: attrModel || undefined,
                            cascadeIds: cascadeId ? [cascadeId] : [], inputTokens: inTok, outputTokens: outTok,
                            cacheReadTokens: cacheTok, count: 1, compressionEvents: 0, lastInputTokens: inTok,
                        });
                    }
                }
                const prevCp = this._checkpointHistory[this._checkpointHistory.length - 1];
                this._checkpointHistory.push({ timestamp, inputTokens: inTok, outputTokens: outTok, compressed: prevCp ? inTok < prevCp.inputTokens * 0.7 : false });
            }
            return;
        }

        if (type === 'CORTEX_STEP_TYPE_ERROR_MESSAGE') {
            this._totalErrors++;
            this._trackSample(model, 'errors');
            if (model) {
                const s = this._getOrCreateStats(model);
                s.totalSteps++; s.errors++; touchFirstSeen(s);
            }
            // Keep the historical replay identity on both warm-up and live delivery.
            // The generic timeline builder skips system steps and would add a fingerprint.
            this._pushEvent({
                timestamp: observedAt, icon: cls.icon, category: cls.category, model: model || 'unknown',
                detail: cls.label, durationMs: 0, stepIndex, cascadeId, source: 'step', modelBasis: 'step',
            });
            return;
        }

        if (type === 'CORTEX_STEP_TYPE_NOTIFY_USER') {
            emitBuilt();
            return;
        }

        if (!model) { return; }
        const s = this._getOrCreateStats(model);
        s.totalSteps++; touchFirstSeen(s);

        if (cls.category === 'reasoning') {
            s.reasoning++;
            this._trackSample(model, 'reasoning');
            const pr = step.plannerResponse as Record<string, unknown> | undefined;
            const tdStr = pr?.thinkingDuration as string | undefined;
            const secs = tdStr && typeof tdStr === 'string' ? parseFloat(tdStr.replace('s', '')) : NaN;
            s.thinkingTimeMs += (!isNaN(secs) && secs > 0) ? Math.round(secs * 1000) : dur;
            if (emitEvent) {
                if (emitBuilt()) { this._clearPendingPlannerStep(cascadeId, stepIndex); }
                else { this._markPendingPlannerStep(cascadeId, stepIndex); }
            }
        } else if (cls.category === 'tool') {
            s.toolCalls++;
            this._trackSample(model, 'toolCalls');
            s.toolTimeMs += dur;
            s.toolBreakdown[cls.label] = (s.toolBreakdown[cls.label] || 0) + 1;
            this._globalToolStats.set(cls.label, (this._globalToolStats.get(cls.label) || 0) + 1);
            const tokens = parseInt((meta.toolCallOutputTokens as string) || '0', 10);
            if (tokens > 0) { s.toolReturnTokens += tokens; }
            emitBuilt();
        }
    }

    private _injectTimelineEvent(step: Record<string, unknown>, stepIndex: number, cascadeId?: string): void {
        const event = this._buildStepTimelineEvent(step, stepIndex, cascadeId);
        if (event) {
            this._upsertStepTimelineEvent(event);
            this._clearPendingPlannerStep(cascadeId, stepIndex);
            return;
        }
        if ((step.type as string) === 'CORTEX_STEP_TYPE_PLANNER_RESPONSE') {
            this._markPendingPlannerStep(cascadeId, stepIndex);
        }
    }

    private _buildStepTimelineEvent(step: Record<string, unknown>, stepIndex?: number, cascadeId?: string, fallbackTs = this._sessionStartTime): StepEvent | null {
        const type = (step.type as string) || '';
        const meta = (step.metadata || {}) as Record<string, unknown>;
        const model = normalizeModelDisplayName((meta.generatorModel as string) || '');
        const cls = classifyStep(type);
        const timestamp = (meta.createdAt as string) || fallbackTs;
        const stepFingerprint = buildRawStepFingerprint(step, cascadeId);
        const base = { timestamp, stepIndex, cascadeId, source: 'step' as const, modelBasis: 'step' as const, stepFingerprint };

        if (cls.category === 'user') {
            const userInput = step.userInput as Record<string, unknown> | undefined;
            const items = userInput?.items as Record<string, string>[] | undefined;
            const text = (Array.isArray(items) && items.length > 0 ? (items[0].text || '') : '')
                || (typeof userInput?.userResponse === 'string' ? userInput.userResponse : '');
            return { ...base, icon: cls.icon, category: 'user', model: '', detail: '', durationMs: 0, userInput: text ? truncate(text.replace(/\s*\n\s*/g, ' '), 40) : undefined, fullUserInput: text || undefined };
        }
        if (type === 'CORTEX_STEP_TYPE_NOTIFY_USER') {
            const nu = (step.notifyUser || {}) as Record<string, unknown>;
            const text = ((nu.notificationContent || nu.message || '') as string).trim();
            if (!text) { return null; }
            return { ...base, icon: '📢', category: 'reasoning', model: model || '', detail: '', durationMs: 0, aiResponse: truncate(text, 96), fullAiResponse: text.length > 96 ? truncate(text, 2000) : undefined, modelBasis: model ? 'step' : undefined };
        }
        if (cls.category === 'system' || !model) { return null; }
        if (cls.category === 'reasoning') {
            const pr = step.plannerResponse as Record<string, unknown> | undefined;
            const toolCalls = pr?.toolCalls as unknown[] | undefined;
            let detail = Array.isArray(toolCalls) && toolCalls.length > 0
                ? `→ ${toolCalls.length} ${tBi(toolCalls.length === 1 ? 'tool' : 'tools', '工具')}` : '';
            const tdStr = pr?.thinkingDuration as string | undefined;
            let aiResp = ((pr?.modifiedResponse || pr?.response || '') as string);
            const notifyMsg = extractNotifyMessage(toolCalls);
            if (!aiResp && notifyMsg) { aiResp = notifyMsg; detail = ''; }
            if (!aiResp && tdStr) { aiResp = tBi('Thinking', '正在思考'); }
            if (!aiResp && !(Array.isArray(toolCalls) && toolCalls.length > 0)) { return null; }
            return { ...base, icon: cls.icon, category: 'reasoning', model, detail, durationMs: 0, aiResponse: aiResp ? truncate(aiResp, 80) : undefined, fullAiResponse: aiResp && aiResp.length > 80 ? truncate(aiResp, 2000) : undefined };
        }
        if (cls.category === 'tool') {
            return { ...base, icon: cls.icon, category: 'tool', model, detail: extractToolDetail(step), durationMs: stepDurationTool(meta), toolName: extractToolName(step, cls.label) };
        }
        return null;
    }

    private _findMatchingStepTimelineEvent(event: StepEvent): StepEvent | undefined {
        const fingerprint = event.stepFingerprint;
        const legacyIdentity = buildLegacyStepEventIdentity(event);
        return this._recentSteps.find(ev =>
            ev.source === 'step'
            && ev.cascadeId === event.cascadeId
            && (
                (!!fingerprint && !!ev.stepFingerprint && ev.stepFingerprint === fingerprint)
                || (!fingerprint && !ev.stepFingerprint && buildLegacyStepEventIdentity(ev) === legacyIdentity)
            )
        );
    }

    private _mergeStepTimelineEvent(existing: StepEvent, event: StepEvent): boolean {
        let changed = false;
        const mergeKeys: Array<keyof StepEvent> = [
            'timestamp',
            'icon',
            'category',
            'model',
            'detail',
            'durationMs',
            'userInput',
            'fullUserInput',
            'aiResponse',
            'fullAiResponse',
            'browserSub',
            'toolName',
            'modelBasis',
            'stepIndex',
            'stepFingerprint',
        ];
        for (const key of mergeKeys) {
            if (!(key in event)) { continue; }
            if (existing[key] !== event[key]) {
                existing[key] = event[key] as never;
                changed = true;
            }
        }
        return changed;
    }

    private _sanitizeUserTimelineEvent(event: StepEvent): boolean {
        if (event.category !== 'user') { return false; }
        let changed = false;
        if (event.model) {
            event.model = '';
            changed = true;
        }
        if (event.source === 'step' && event.modelBasis !== 'step') {
            event.modelBasis = 'step';
            changed = true;
        }
        const gmKeys: Array<keyof StepEvent> = [
            'gmInputTokens',
            'gmOutputTokens',
            'gmThinkingTokens',
            'gmResponseTokens',
            'gmCacheReadTokens',
            'gmCacheCreationTokens',
            'gmCredits',
            'gmTTFT',
            'gmStreamingDuration',
            'gmRetries',
            'gmRetryHas429',
            'gmModel',
            'gmModelAccuracy',
            'gmPromptSnippet',
            'gmPromptSource',
            'gmExecutionId',
            'gmLatestStableMessageIndex',
            'gmStartStepIndex',
            'gmContextTokensUsed',
        ];
        for (const key of gmKeys) {
            if (event[key] !== undefined) {
                delete event[key];
                changed = true;
            }
        }
        return changed;
    }

    private _compactRecentSteps(): void {
        const deduped = new Map<string, StepEvent>();
        for (const rawEvent of this._recentSteps) {
            const event = { ...rawEvent };
            this._sanitizeUserTimelineEvent(event);
            let dedupeKey: string;
            if (event.source === 'step') {
                dedupeKey = `${event.cascadeId || ''}|${event.stepFingerprint || buildLegacyStepEventIdentity(event)}`;
            } else if ((event.source === 'gm_user' || event.source === 'gm_virtual') && event.stepIndex !== undefined) {
                // GM events: use cascadeId + stepIndex as stable identity.
                // buildLegacyStepEventIdentity includes timestamp, which is unstable
                // for gm_user events (anchorTimestamp = nextCall?.createdAt shifts
                // as new calls appear between polls), causing duplicates.
                dedupeKey = `${event.cascadeId || ''}|${event.source}|${event.stepIndex}|${event.category || ''}`;
            } else {
                dedupeKey = `${event.cascadeId || ''}|${event.source || ''}|${buildLegacyStepEventIdentity(event)}`;
            }
            const existing = deduped.get(dedupeKey);
            // Legacy replay matches a marker across window shifts, but its stored
            // proof binds the index. Use the new observation intact when it moves.
            if (!existing || (existing.stepIndex !== event.stepIndex && isErrorMarker(event))) {
                deduped.set(dedupeKey, event);
                continue;
            }
            this._mergeStepTimelineEvent(existing, event);
        }
        this._recentSteps = [...deduped.values()];
        this._sortRecentSteps();
    }

    private _upsertStepTimelineEvent(event: StepEvent): boolean {
        const existing = this._findMatchingStepTimelineEvent(event);
        if (!existing) {
            this._pushEvent(event);
            return true;
        }

        const changed = this._mergeStepTimelineEvent(existing, event);
        if (changed) {
            this._compactRecentSteps();
        }
        return changed;
    }

    private _refreshTimelineTail(steps: Record<string, unknown>[], absOffset: number, cascadeId: string): boolean {
        if (steps.length === 0) { return false; }

        const pending = this._pendingPlannerSteps.get(cascadeId);
        const targetIndices = new Set<number>();
        const tailStart = Math.max(0, steps.length - STEP_TAIL_REFRESH_WINDOW);
        for (let i = tailStart; i < steps.length; i++) {
            targetIndices.add(i);
        }
        if (pending) {
            for (const stepIndex of pending.keys()) {
                const localIndex = stepIndex - absOffset;
                if (localIndex >= 0 && localIndex < steps.length) {
                    targetIndices.add(localIndex);
                }
            }
        }

        let changed = false;
        for (const localIndex of [...targetIndices].sort((a, b) => a - b)) {
            const step = steps[localIndex];
            const stepIndex = localIndex + absOffset;
            const event = this._buildStepTimelineEvent(step, stepIndex, cascadeId);
            if (event) {
                if (this._upsertStepTimelineEvent(event)) {
                    changed = true;
                }
                this._clearPendingPlannerStep(cascadeId, stepIndex);
                continue;
            }

            if (this._removeStepTimelineEvent(cascadeId, stepIndex, step)) {
                changed = true;
            }

            if ((step.type as string) !== 'CORTEX_STEP_TYPE_PLANNER_RESPONSE') {
                continue;
            }
            if (this._markPendingPlannerStep(cascadeId, stepIndex)) {
                changed = true;
            }
        }

        return changed;
    }

    private _removeStepTimelineEvent(cascadeId: string, stepIndex: number, rawStep?: Record<string, unknown>): boolean {
        const fingerprint = rawStep ? buildRawStepFingerprint(rawStep, cascadeId) : undefined;
        const category = rawStep ? classifyStep((rawStep.type as string) || '').category : undefined;
        const before = this._recentSteps.length;
        this._recentSteps = this._recentSteps.filter(ev =>
            !(
                ev.source === 'step'
                && ev.cascadeId === cascadeId
                && (
                    (!!fingerprint && ev.stepFingerprint === fingerprint)
                    || (
                        ev.stepIndex === stepIndex
                        && (
                            category === undefined
                            || (category === 'system' ? ev.category === 'reasoning' : ev.category === category)
                        )
                    )
                )
            )
        );
        return this._recentSteps.length !== before;
    }

    private _markPendingPlannerStep(cascadeId?: string, stepIndex?: number): boolean {
        if (!cascadeId || stepIndex === undefined) { return false; }
        let pending = this._pendingPlannerSteps.get(cascadeId);
        if (!pending) {
            pending = new Map<number, number>();
            this._pendingPlannerSteps.set(cascadeId, pending);
        }
        const attempts = pending.get(stepIndex);
        if (attempts === undefined) {
            pending.set(stepIndex, 0);
            return true;
        }
        if (attempts + 1 >= MAX_PENDING_PLANNER_REFRESH_ATTEMPTS) {
            pending.delete(stepIndex);
            if (pending.size === 0) {
                this._pendingPlannerSteps.delete(cascadeId);
            }
            return false;
        }
        pending.set(stepIndex, attempts + 1);
        return false;
    }

    private _clearPendingPlannerStep(cascadeId?: string, stepIndex?: number): void {
        if (!cascadeId || stepIndex === undefined) { return; }
        const pending = this._pendingPlannerSteps.get(cascadeId);
        if (!pending) { return; }
        pending.delete(stepIndex);
        if (pending.size === 0) {
            this._pendingPlannerSteps.delete(cascadeId);
        }
    }

    private _clearPendingPlannerStepsFrom(cascadeId: string, minStepIndexExclusive: number): void {
        const pending = this._pendingPlannerSteps.get(cascadeId);
        if (!pending) { return; }
        for (const stepIndex of [...pending.keys()]) {
            if (stepIndex >= minStepIndexExclusive) {
                pending.delete(stepIndex);
            }
        }
        if (pending.size === 0) {
            this._pendingPlannerSteps.delete(cascadeId);
        }
    }

    // ─── Sample Distribution ────────────────────────────────────────────

    /** Record a step's model+category into the sample distribution table */
    private _trackSample(model: string, cat: 'reasoning' | 'toolCalls' | 'errors' | 'other'): void {
        this._sampleTotal++;
        const normalizedModel = normalizeModelDisplayName(model) || model;
        let d = this._sampleDist.get(normalizedModel);
        if (!d) { d = { reasoning: 0, toolCalls: 0, errors: 0, other: 0 }; this._sampleDist.set(normalizedModel, d); }
        d[cat]++;
    }

    /**
     * Detect the dominant (most-used) model in a set of steps.
     * Used to attribute future delta steps to the correct model.
     */
    private _detectDominantModel(steps: Record<string, unknown>[]): string {
        const counts = new Map<string, number>();
        for (const step of steps) {
            const meta = (step.metadata || {}) as Record<string, unknown>;
            const modelId = (meta.generatorModel as string) || '';
            if (!modelId) { continue; }
            const model = normalizeModelDisplayName(modelId);
            counts.set(model, (counts.get(model) || 0) + 1);
        }
        let topModel = '';
        let topCount = 0;
        for (const [m, c] of counts) {
            if (c > topCount) { topCount = c; topModel = m; }
        }
        return topModel;
    }

    /** Update per-conversation breakdown from fetched steps */
    private _updateConversationBreakdown(cascadeId: string, steps: Record<string, unknown>[], covered: number): void {
        // CHECKPOINT modelUsage.inputTokens/outputTokens are CUMULATIVE snapshots,
        // so we just take the LAST checkpoint's values as the conversation total.
        const previous = this._conversationBreakdown.get(cascadeId);
        let lastIn = previous?.inputTokens ?? 0;
        let lastOut = previous?.outputTokens ?? 0;
        for (const step of steps) {
            const meta = (step.metadata || {}) as Record<string, unknown>;
            const type = (step.type as string) || '';
            if (type === 'CORTEX_STEP_TYPE_CHECKPOINT') {
                const mu = meta.modelUsage as Record<string, string> | undefined;
                if (mu) {
                    const inTok = parseInt(mu.inputTokens || '0', 10);
                    const outTok = parseInt(mu.outputTokens || '0', 10);
                    if (inTok > lastIn) { lastIn = inTok; }
                    if (outTok > lastOut) { lastOut = outTok; }
                }
            }
        }
        this._conversationBreakdown.set(cascadeId, {
            id: cascadeId.slice(0, 8),
            steps: Math.max(covered, previous?.steps ?? 0),
            inputTokens: lastIn,
            outputTokens: lastOut,
        });
    }

    // ─── GM Data Injection ─────────────────────────────────────────────────

    /**
     * Inject GM precision data into existing StepEvents.
     * Called from pollActivity() after gmTracker.fetchAll().
     * Uses stepIndex matching to correlate GM calls → StepEvents.
     */
    injectGMData(gmSummary: GMSummary | null): boolean {
        this._normalizeModelState();
        let timelineChanged = false;
        // Cache global aggregates — getSummary() will always return these
        // regardless of which poll path triggers the panel update
        if (gmSummary) {
            this._gmTotals = {
                inputTokens: gmSummary.totalInputTokens,
                outputTokens: gmSummary.totalOutputTokens,
                cacheRead: gmSummary.totalCacheRead,
                credits: gmSummary.totalCredits,
                retries: Object.values(gmSummary.modelBreakdown)
                    .reduce((sum, m) => sum + m.totalRetries, 0),
            };
            const mergedBreakdown: Record<string, GMModelStats> = {};
            for (const [name, stats] of Object.entries(gmSummary.modelBreakdown)) {
                const normalizedName = normalizeModelDisplayName(name) || name;
                const existing = mergedBreakdown[normalizedName];
                if (existing) {
                    mergeGMStats(existing, stats);
                } else {
                    mergedBreakdown[normalizedName] = {
                        ...stats,
                        promptSectionTitles: [...stats.promptSectionTitles],
                        completionConfig: stats.completionConfig ? { ...stats.completionConfig } : null,
                    };
                }
            }
            this._gmModelBreakdown = mergedBreakdown;
        }
        if (!gmSummary) { return false; }

        // ── GM-only Timeline: replace ALL step/estimated events with gm_virtual + gm_user ──
        // GM data is the single source of truth for the timeline.
        // This eliminates reliance on processedIndex and fixes the rewind-data-loss bug.

        const virtualEvents: StepEvent[] = [];
        const userAnchorEvents: StepEvent[] = [];
        const seenVirtualKeys = new Set<string>();
        const seenUserAnchors = new Set<string>();

        for (const conv of gmSummary.conversations) {
            const trajEntry = this._trajectories.get(conv.cascadeId);

            // All GM calls with valid step indices → virtual events
            const allCallsForVirtual = conv.calls.filter(call =>
                call.stepIndices.length > 0
            );
            // Outside-window calls only (for category counting & attribution)
            const outsideCalls = allCallsForVirtual.filter(call =>
                call.stepIndices.every(idx => !hasObservedStep(trajEntry, idx))
            );

            const sortedOutsideCalls = [...outsideCalls].sort((a, b) => {
                const aIdx = a.stepIndices.length > 0 ? Math.min(...a.stepIndices) : -1;
                const bIdx = b.stepIndices.length > 0 ? Math.min(...b.stepIndices) : -1;
                return aIdx - bIdx;
            });
            const recoveredStepsByModel: Record<string, number> = {};
            const categoriesByModel: Record<string, { reasoning: number; toolCalls: number; errors: number; userInputs: number }> = {};
            const seenOutsideUsers = new Set<string>();
            for (const call of sortedOutsideCalls) {
                const mn = normalizeModelDisplayName(call.modelDisplay || call.model) || call.responseModel || call.modelDisplay || call.model;
                if (!mn) { continue; }
                recoveredStepsByModel[mn] = (recoveredStepsByModel[mn] || 0) + call.stepIndices.length;
                if (!categoriesByModel[mn]) {
                    categoriesByModel[mn] = { reasoning: 0, toolCalls: 0, errors: 0, userInputs: 0 };
                }
                if (call.inputTokens === 0 && call.outputTokens === 0) { continue; }
                categoriesByModel[mn].reasoning++;
                categoriesByModel[mn].toolCalls += Math.max(0, call.stepIndices.length - 1);
                if (call.hasError) { categoriesByModel[mn].errors++; }
                for (const anchor of call.userMessageAnchors) {
                    if (hasObservedStep(trajEntry, anchor.stepIndex)) { continue; }
                    const uKey = `${conv.cascadeId}:${anchor.stepIndex}`;
                    if (seenOutsideUsers.has(uKey)) { continue; }
                    seenOutsideUsers.add(uKey);
                    categoriesByModel[mn].userInputs++;
                }
            }
            if (Object.keys(recoveredStepsByModel).length > 0) {
                this._reconcileWindowOutsideAttribution(conv.cascadeId, 'gm_recovered', recoveredStepsByModel, categoriesByModel);
            } else if (allCallsForVirtual.length > 0) {
                this._clearWindowOutsideAttribution(conv.cascadeId);
            }

            // Collect ALL user anchors from ALL GM calls (not just outside-window)
            for (const call of allCallsForVirtual) {
                for (const anchor of call.userMessageAnchors) {
                    const anchorText = (anchor.text || '').trim();
                    // EPHEMERAL messages are system noise — always skip
                    if (anchorText.startsWith('The following is an <EPHEMERAL_MESSAGE>')) { continue; }

                    const anchorKey = `${conv.cascadeId}:${anchor.stepIndex}`;
                    if (seenUserAnchors.has(anchorKey)) { continue; }
                    seenUserAnchors.add(anchorKey);
                    const anchorTextKey = `${conv.cascadeId}:${anchorText.slice(0, 120)}`;
                    if (seenUserAnchors.has(anchorTextKey)) { continue; }
                    seenUserAnchors.add(anchorTextKey);

                    const nextCall = allCallsForVirtual.find(candidate =>
                        candidate.stepIndices.length > 0
                        && Math.min(...candidate.stepIndices) > anchor.stepIndex
                    );
                    const anchorTimestamp = nextCall?.createdAt || call.createdAt || '';

                    // Classify system-injected messages vs real user input
                    const isCheckpoint = anchorText.startsWith('Step Id:') && /CHECKPOINT/.test(anchorText);
                    const isConvHistory = anchorText.startsWith('# Conversation History');
                    const isUserInfo = anchorText.startsWith('<user_information>') || /^The USER's OS version is/i.test(anchorText);
                    const isUserRules = anchorText.startsWith('<user_rules>') || /^The following are user-defined rules/i.test(anchorText);
                    const isMcpServers = anchorText.startsWith('<mcp_servers>');
                    const isWorkflows = anchorText.startsWith('<workflows>');
                    const isSystemAnchor = isCheckpoint || isConvHistory || isUserInfo || isUserRules || isMcpServers || isWorkflows;

                    if (isSystemAnchor) {
                        // System injection — show as inline system event (doesn't break segments)
                        let systemLabel = '';
                        if (isCheckpoint) {
                            const cpMatch = anchorText.match(/CHECKPOINT\s*(\d+)/);
                            systemLabel = cpMatch ? `Checkpoint ${cpMatch[1]}` : 'Checkpoint';
                        } else if (isConvHistory) {
                            systemLabel = tBi('Context Injection', '上下文注入');
                        } else if (isUserInfo) {
                            systemLabel = tBi('User Information', '用户信息');
                        } else if (isUserRules) {
                            systemLabel = tBi('User Rules', '用户规则');
                        } else if (isMcpServers) {
                            systemLabel = tBi('MCP Servers', 'MCP 服务');
                        } else if (isWorkflows) {
                            systemLabel = tBi('Workflows', '工作流');
                        }
                        userAnchorEvents.push({
                            timestamp: anchorTimestamp,
                            icon: '📋',
                            category: 'system',
                            model: '',
                            detail: systemLabel,
                            durationMs: 0,
                            cascadeId: conv.cascadeId,
                            source: 'gm_user',
                            modelBasis: 'gm_exact',
                            stepIndex: anchor.stepIndex,
                        });
                    } else {
                        // Real user message
                        userAnchorEvents.push({
                            timestamp: anchorTimestamp,
                            icon: '💬',
                            category: 'user',
                            model: '',
                            detail: '',
                            durationMs: 0,
                            cascadeId: conv.cascadeId,
                            source: 'gm_user',
                            modelBasis: 'gm_exact',
                            stepIndex: anchor.stepIndex,
                            userInput: truncate(anchor.text.replace(/\s*\n\s*/g, ' '), 40),
                            fullUserInput: anchor.text || undefined,
                        });
                    }
                }
            }

            for (const call of allCallsForVirtual) {
                const firstIdx = Math.min(...call.stepIndices);
                const virtualKey = `${conv.cascadeId}:${call.stepIndices.join(',')}:${call.responseModel || call.model}`;
                if (seenVirtualKeys.has(virtualKey)) { continue; }
                seenVirtualKeys.add(virtualKey);

                const preview = buildGMVirtualPreview(call);
                const virtualDetail = preview.detail;
                virtualEvents.push({
                    timestamp: call.createdAt || '',
                    icon: '🧠',
                    category: 'reasoning',
                    model: normalizeModelDisplayName(call.modelDisplay || call.model) || call.modelDisplay || call.model || '',
                    detail: virtualDetail,
                    durationMs: Math.round((call.ttftSeconds + call.streamingSeconds) * 1000),
                    cascadeId: conv.cascadeId,
                    source: 'gm_virtual',
                    modelBasis: call.modelAccuracy === 'exact' ? 'gm_exact' : 'gm_placeholder',
                    stepIndex: firstIdx,
                    aiResponse: preview.aiResponse,
                    gmInputTokens: call.inputTokens,
                    gmOutputTokens: call.outputTokens,
                    gmThinkingTokens: call.thinkingTokens,
                    gmResponseTokens: call.responseTokens,
                    gmCacheReadTokens: call.cacheReadTokens,
                    gmCacheCreationTokens: call.cacheCreationTokens,
                    gmCredits: call.credits,
                    gmTTFT: call.ttftSeconds,
                    gmStreamingDuration: call.streamingSeconds,
                    gmRetries: call.retries,
                    gmRetryHas429: call.retryErrors.some(e => e.includes('429') || e.includes('RESOURCE_EXHAUSTED')),
                    gmModel: call.responseModel || call.model,
                    gmModelAccuracy: call.modelAccuracy,
                    gmPromptSnippet: call.promptSnippet || undefined,
                    gmPromptSource: call.promptSource,
                    gmExecutionId: call.executionId || undefined,
                    gmLatestStableMessageIndex: call.latestStableMessageIndex || undefined,
                    gmStartStepIndex: call.startStepIndex || undefined,
                    gmContextTokensUsed: call.contextTokensUsed || undefined,
                });
            }
        }

        // ── GM-only timeline replacement ──
        // GM calls replace covered reasoning/tool events. They do not reproduce system error markers.
        // Keep step-source user events ONLY if no gm_user duplicate exists.
        // Build max GM step per conversation — step events BEYOND this are kept
        // because GM hasn't captured those calls yet (Steps API is faster than GM API).
        const maxGMStepByConv = new Map<string, number>();
        for (const conv of gmSummary.conversations) {
            let maxStep = -1;
            for (const call of conv.calls) {
                for (const idx of call.stepIndices) {
                    if (idx > maxStep) { maxStep = idx; }
                }
            }
            if (maxStep >= 0) {
                maxGMStepByConv.set(conv.cascadeId, maxStep);
            }
        }

        const gmConvIds = new Set(gmSummary.conversations.map(c => c.cascadeId));
        const gmUserTextSet = new Set(
            userAnchorEvents
                .filter(ev => ev.category === 'user')
                .map(ev => (ev.userInput || '').trim().slice(0, 120)),
        );
        // Also build stepIndex-based lookup for robust dedup when text differs
        // (Steps API text can be empty after warm-up, or truncated differently)
        const gmUserStepKeys = new Set(
            userAnchorEvents
                .filter(ev => ev.category === 'user' && ev.stepIndex !== undefined)
                .map(ev => `${ev.cascadeId}:${ev.stepIndex}`),
        );
        this._recentSteps = this._recentSteps.filter(ev => {
            // Keep events from conversations without GM data
            if (!ev.cascadeId || !gmConvIds.has(ev.cascadeId)) { return true; }
            // Remove old gm_virtual / gm_user (rebuilt fresh above)
            if (ev.source === 'gm_virtual' || ev.source === 'gm_user') { return false; }
            // Remove ALL estimated events
            if (ev.source === 'estimated') { return false; }
            if (isErrorMarker(ev)) { return true; }
            // Step-source user events: keep only if no GM duplicate
            // Use BOTH text matching AND stepIndex matching for robustness
            if (ev.source === 'step' && ev.category === 'user') {
                const userText = (ev.userInput || '').trim().slice(0, 120);
                if (userText && gmUserTextSet.has(userText)) { return false; }
                // Fallback: stepIndex match (text can differ due to warm-up, truncation, etc.)
                if (ev.stepIndex !== undefined) {
                    const stepKey = `${ev.cascadeId}:${ev.stepIndex}`;
                    if (gmUserStepKeys.has(stepKey)) { return false; }
                }
                return true;
            }
            // Step-source reasoning/tool events: keep only if BEYOND GM coverage
            // (GM API hasn't caught up yet — Steps API saw it first)
            if (ev.source === 'step') {
                if (ev.stepIndex === undefined) { return false; }
                const maxStep = maxGMStepByConv.get(ev.cascadeId);
                if (maxStep === undefined) { return true; } // GM has conv but no calls yet — keep step
                return ev.stepIndex > maxStep;
            }
            return true;
        });

        if (userAnchorEvents.length > 0 || virtualEvents.length > 0) {
            timelineChanged = true;
            this._recentSteps = [...this._recentSteps, ...userAnchorEvents, ...virtualEvents];
            this._compactRecentSteps();
        }

        // ── GM-based sub-agent supplement: covers calls OUTSIDE the Steps API window ──
        // Rebuilt from scratch each call → no dedup state needed
        this._gmSubAgentTokens.clear();
        for (const conv of gmSummary.conversations) {
            // Determine the CP processing window boundary for this conversation
            const trajEntry = this._trajectories.get(conv.cascadeId);

            // Determine dominant model: prefer trajectory cache, fall back to GM frequency
            let dominantModel = trajEntry?.requestedModel || trajEntry?.generatorModel || trajEntry?.dominantModel || '';
            if (!dominantModel && conv.calls.length > 0) {
                const freq = new Map<string, number>();
                for (const c of conv.calls) {
                    const dm = normalizeModelDisplayName(c.modelDisplay || c.model) || c.responseModel || c.modelDisplay || c.model || '';
                    if (dm) { freq.set(dm, (freq.get(dm) || 0) + 1); }
                }
                let topCount = 0;
                for (const [m, cnt] of freq) {
                    if (cnt > topCount) { topCount = cnt; dominantModel = m; }
                }
            }
            if (!dominantModel) { continue; }

            for (const call of conv.calls) {
                // Skip calls within the CP processing window (already captured by _processStep)
                const allInsideWindow = call.stepIndices.length > 0
                    && call.stepIndices.every(idx => hasObservedStep(trajEntry, idx));
                if (allInsideWindow) { continue; }

                // Skip if this is the main model (not a sub-agent)
                const callDisplay = normalizeModelDisplayName(call.modelDisplay || call.model) || call.responseModel || call.modelDisplay || call.model || '';
                if (!callDisplay || callDisplay === dominantModel) { continue; }

                // This is a sub-agent call from OUTSIDE the CP window → supplement
                const key = `${call.model}::${dominantModel}`;
                const existing = this._gmSubAgentTokens.get(key);
                if (existing) {
                    existing.inputTokens += call.inputTokens;
                    existing.outputTokens += call.outputTokens;
                    existing.cacheReadTokens += call.cacheReadTokens;
                    existing.count++;
                    if (conv.cascadeId && !existing.cascadeIds?.includes(conv.cascadeId)) {
                        (existing.cascadeIds ??= []).push(conv.cascadeId);
                    }
                } else {
                    this._gmSubAgentTokens.set(key, {
                        modelId: call.model,
                        displayName: callDisplay,
                        ownerModel: dominantModel,
                        cascadeIds: [conv.cascadeId],
                        inputTokens: call.inputTokens,
                        outputTokens: call.outputTokens,
                        cacheReadTokens: call.cacheReadTokens,
                        count: 1,
                        compressionEvents: 0,
                        lastInputTokens: call.inputTokens,
                    });
                }
            }
        }

        // ── P2: Correct conversationBreakdown steps count from GM ──
        // Steps API window limits the step count visible to _updateConversationBreakdown.
        // GM's totalSteps is accurate (no window limit).
        for (const conv of gmSummary.conversations) {
            const existing = this._conversationBreakdown.get(conv.cascadeId);
            if (existing && conv.totalSteps > existing.steps) {
                existing.steps = conv.totalSteps;
            }
        }

        // ── P3: Supplement checkpointHistory with GM contextGrowth ──
        // GM contextGrowth has per-call context token snapshots (no window limit).
        // Append data points from OUTSIDE the visible step window to fill history gaps.
        // Guard: only inject once (detect by checking if head already has virtual snapshots)
        const alreadyInjected = this._checkpointHistory.some(point => point.timestamp === '');
        const visibleBoundary = Math.max(
            0,
            ...Array.from(this._trajectories.values()).map(entry => entry.processedIndex),
        );
        if (!alreadyInjected && gmSummary.contextGrowth.length > 0 && visibleBoundary > 0) {
            const outsideGrowth = gmSummary.contextGrowth
                .filter(pt => pt.step >= visibleBoundary && pt.tokens > 0);

            if (outsideGrowth.length > 0) {
                // Build virtual CheckpointSnapshots from GM contextGrowth
                const virtualHistory: CheckpointSnapshot[] = outsideGrowth.map(pt => ({
                    timestamp: '',   // GM doesn't provide per-point timestamps
                    inputTokens: pt.tokens,
                    outputTokens: 0, // GM contextGrowth only provides total context size
                    compressed: false,
                }));
                // Detect compression in virtual history
                for (let i = 1; i < virtualHistory.length; i++) {
                    if (virtualHistory[i].inputTokens < virtualHistory[i - 1].inputTokens * 0.7) {
                        virtualHistory[i].compressed = true;
                    }
                }
                // Append to existing checkpoint history (which only covers the visible window)
                this._checkpointHistory = [...this._checkpointHistory, ...virtualHistory];
            }
        }
        this._compactRecentSteps();
        return timelineChanged;
    }

    // ─── State Accessors ───────────────────────────────────────────────────

    getSummary(): ActivitySummary {
        this._normalizeModelState();
        const modelStats: Record<string, ModelActivityStats> = {};
        let totalUserInputs = 0, totalReasoning = 0, totalToolCalls = 0, totalErrors = 0, totalCheckpoints = 0;
        let estSteps = 0;
        let totalInputTokens = 0, totalOutputTokens = 0, totalToolReturnTokens = 0;
        let sessionStartTime = this._sessionStartTime;

        for (const [name, s] of this._modelStats) {
            modelStats[name] = { ...s };
            totalUserInputs += s.userInputs;
            totalReasoning += s.reasoning;
            totalToolCalls += s.toolCalls;
            totalErrors += s.errors;
            totalCheckpoints += s.checkpoints;
            estSteps += s.estSteps;
            totalInputTokens += s.inputTokens;
            totalOutputTokens += s.outputTokens;
            totalToolReturnTokens += s.toolReturnTokens;
            if (s.firstSeenAt && (!sessionStartTime || new Date(s.firstSeenAt).getTime() < new Date(sessionStartTime).getTime())) {
                sessionStartTime = s.firstSeenAt;
            }
        }

        const globalToolStats: Record<string, number> = {};
        for (const stats of Object.values(modelStats)) {
            for (const [toolName, count] of Object.entries(stats.toolBreakdown)) {
                globalToolStats[toolName] = (globalToolStats[toolName] || 0) + count;
            }
        }

        // Merge CP-based sub-agent data with GM supplements (window-outside calls)
        const subAgentMerged = new Map<string, SubAgentTokenEntry>();
        // 1. Start with CP-based data (persisted, within step window)
        for (const [key, entry] of this._subAgentTokens) {
            subAgentMerged.set(key, { ...entry });
        }
        // 2. Merge GM supplements (outside step window, runtime-only)
        for (const [key, gmEntry] of this._gmSubAgentTokens) {
            const existing = subAgentMerged.get(key);
            if (existing) {
                existing.inputTokens += gmEntry.inputTokens;
                existing.outputTokens += gmEntry.outputTokens;
                existing.cacheReadTokens += gmEntry.cacheReadTokens;
                existing.count += gmEntry.count;
                // Merge cascadeIds
                if (gmEntry.cascadeIds) {
                    for (const cid of gmEntry.cascadeIds) {
                        if (!existing.cascadeIds?.includes(cid)) {
                            (existing.cascadeIds ??= []).push(cid);
                        }
                    }
                }
            } else {
                subAgentMerged.set(key, { ...gmEntry, cascadeIds: [...(gmEntry.cascadeIds || [])] });
            }
        }
        const subAgentTokens: SubAgentTokenEntry[] = [...subAgentMerged.values()];

        const conversationBreakdown: ConversationBreakdown[] = [];
        for (const [, entry] of this._conversationBreakdown) {
            conversationBreakdown.push({ ...entry });
        }
        conversationBreakdown.sort((a, b) => b.steps - a.steps);

        // GM precision aggregates from annotated recent steps
        let gmIn = 0, gmOut = 0, gmCache = 0, gmCredits = 0, gmRetries = 0;
        let gmAnnotated = 0;
        const gmSeen = new Set<string>();  // deduplicate by cascadeId+stepIndex
        for (const ev of this._recentSteps) {
            const gmKey = ev.stepIndex !== undefined ? buildGMEventKey(ev.cascadeId, ev.stepIndex) : '';
            if (ev.stepIndex !== undefined && ev.gmInputTokens !== undefined && gmKey && !gmSeen.has(gmKey)) {
                gmSeen.add(gmKey);
                gmAnnotated++;
                gmIn += ev.gmInputTokens;
                gmOut += (ev.gmOutputTokens || 0);
                gmCache += (ev.gmCacheReadTokens || 0);
                gmCredits += (ev.gmCredits || 0);
                gmRetries += (ev.gmRetries || 0);
            }
        }
        const gmEligible = this._recentSteps.filter(e =>
            e.category === 'reasoning' || e.category === 'tool'
        ).length;

        return {
            totalUserInputs,
            totalReasoning,
            totalToolCalls,
            totalErrors,
            totalCheckpoints,
            totalInputTokens,
            totalOutputTokens,
            totalToolReturnTokens,
            estSteps,
            modelStats,
            globalToolStats,
            recentSteps: [...this._recentSteps],
            sessionStartTime,
            subAgentTokens,
            checkpointHistory: [...this._checkpointHistory],
            conversationBreakdown,
            // Use cached GM totals (full precision) when available; fall back to per-step aggregation
            gmTotalInputTokens: this._gmTotals?.inputTokens || gmIn || undefined,
            gmTotalOutputTokens: this._gmTotals?.outputTokens || gmOut || undefined,
            gmTotalCacheRead: this._gmTotals?.cacheRead || gmCache || undefined,
            gmTotalCredits: this._gmTotals?.credits || gmCredits || undefined,
            gmCoverageRate: gmEligible > 0 ? gmAnnotated / gmEligible : undefined,
            gmTotalRetries: this._gmTotals?.retries || gmRetries || undefined,
            gmModelBreakdown: this._gmModelBreakdown || undefined,
        };
    }

    getStatusBarText(): string {
        const s = this.getSummary();
        return formatStatusBarParts(s.totalReasoning, s.totalToolCalls, s.estSteps, s.totalInputTokens + s.totalOutputTokens);
    }

    getModelStatusBarText(modelDisplayName: string): string {
        this._normalizeModelState();
        const ms = this._modelStats.get(normalizeModelDisplayName(modelDisplayName) || modelDisplayName);
        if (!ms || ms.totalSteps === 0) { return this.getStatusBarText(); }
        return formatStatusBarParts(ms.reasoning, ms.toolCalls, ms.estSteps, ms.inputTokens + ms.outputTokens);
    }

    /** Whether the tracker has been warmed up */
    get isReady(): boolean { return this._warmedUp; }

    /** Get archived snapshots */
    getArchives(): ActivityArchive[] { return [...this._archives]; }

    private _clearActiveState(opts: { clearSampleDist?: boolean; clearGm?: boolean; clearArchives?: boolean; resetSessionStart?: boolean } = {}): void {
        this._modelStats.clear();
        this._subAgentTokens.clear();
        if (opts.clearGm) {
            this._gmSubAgentTokens.clear();
            this._gmTotals = null;
            this._gmModelBreakdown = null;
        }
        this._checkpointHistory = [];
        this._checkpointRepair = undefined;
        this._conversationBreakdown.clear();
        this._globalToolStats.clear();
        if (opts.clearSampleDist) {
            this._sampleDist.clear();
            this._sampleTotal = 0;
        }
        this._totalUserInputs = 0;
        this._totalCheckpoints = 0;
        this._totalErrors = 0;
        this._recentSteps = [];
        this._pendingPlannerSteps.clear();
        this._tailRefreshQueue.clear();
        if (opts.clearArchives) { this._archives = []; }
        this._windowOutsideAttribution.clear();
        if (opts.resetSessionStart) { this._sessionStartTime = new Date().toISOString(); }
    }

    archiveAndReset(options?: ArchiveResetOptions): ActivityArchive | null {
        this._normalizeModelState();
        const maxArchives = this._maxArchives;
        const archiveStartTime = options?.startTime || this._sessionStartTime;
        const archiveEndTime = options?.endTime || new Date().toISOString();

        const fullSummary = this.getSummary();
        const archivedSteps = [...this._recentSteps];

        const hasActivity = fullSummary.totalReasoning > 0 || fullSummary.totalToolCalls > 0 || fullSummary.totalCheckpoints > 0
            || archivedSteps.some(isErrorMarker);
        let archivedEntry: ActivityArchive | null = null;
        if (hasActivity) {
            archivedEntry = {
                startTime: archiveStartTime,
                endTime: archiveEndTime,
                summary: fullSummary,
                recentSteps: archivedSteps,
            };
            this._archives.unshift(archivedEntry);
            if (this._archives.length > maxArchives) {
                this._archives = this._archives.slice(0, maxArchives);
            }
        }

        this._clearActiveState({ clearSampleDist: true, clearGm: true, resetSessionStart: true });
        return archivedEntry;
    }

    reset(): void {
        this._clearActiveState({ clearGm: true, clearArchives: true, resetSessionStart: true });
    }

    // ─── Serialization ───────────────────────────────────────────────────

    serialize(installationKey?: Buffer): ActivityTrackerState {
        const baselines: ActivityTrackerState['trajectoryBaselines'] = {};
        for (const [id, progress] of this._trajectories) {
            const { retryWindow: _retryWindow, shortPage: _shortPage, ...baseline } = progress;
            baselines[id] = { ...baseline, stepGaps: progress.stepGaps?.map(gap => ({ ...gap })) };
        }
        const windowOutsideAttribution: Record<string, {
            basis: 'estimated' | 'gm_recovered';
            stepsByModel: Record<string, number>;
            categoriesByModel?: Record<string, { reasoning: number; toolCalls: number; errors: number; userInputs: number }>;
        }> = {};
        for (const [cascadeId, attribution] of this._windowOutsideAttribution) {
            windowOutsideAttribution[cascadeId] = {
                basis: attribution.basis,
                stepsByModel: { ...attribution.stepsByModel },
                categoriesByModel: attribution.categoriesByModel
                    ? Object.fromEntries(Object.entries(attribution.categoriesByModel).map(([k, v]) => [k, { ...v }]))
                    : undefined,
            };
        }
        const summary = this.getSummary();
        const maxPersistedRecentSteps = this._maxRecentSteps;
        summary.recentSteps = summary.recentSteps
            .slice(-maxPersistedRecentSteps);
        const slimArchives = this._archives.map(archive => ({
            ...archive,
            summary: {
                ...archive.summary,
                recentSteps: archive.summary.recentSteps
                    .slice(-maxPersistedRecentSteps),
            },
            recentSteps: archive.recentSteps
                ?.slice(-maxPersistedRecentSteps),
        }));
        const state = {
            version: 1,
            // Preserve an absent pre-subagent field through offline saves until it can be rebuilt.
            summary: this._checkpointRepair?.missingSubAgents && !summary.subAgentTokens.length
                ? { ...summary, subAgentTokens: undefined } : summary,
            trajectoryBaselines: baselines,
            warmedUp: this._warmedUp,
            archives: slimArchives,
            gmTotals: this._gmTotals || undefined,
            gmModelBreakdown: this._gmModelBreakdown || undefined,
            windowOutsideAttribution: Object.keys(windowOutsideAttribution).length > 0
                ? windowOutsideAttribution
                : undefined,
        };
        return activityShape(raw => projectStepEvent(raw as StepEvent, installationKey))(wire(state)) as ActivityTrackerState;
    }

    static restore(data: ActivityTrackerState, config?: ActivityTrackerConfig): ActivityTracker {
        const tracker = new ActivityTracker(config);
        if (!data || data.version !== 1) { return tracker; }

        const s = data.summary;
        tracker._sessionStartTime = s.sessionStartTime;
        tracker._archives = [...(data.archives ?? [])];

        // Fully restore all model stats from persisted summary
        for (const [name, ms] of Object.entries(s.modelStats)) {
            const normalizedName = normalizeModelDisplayName(name) || name;
            const existing = tracker._modelStats.get(normalizedName);
            const restoredStats: ModelActivityStats = {
                ...ms,
                modelName: normalizedName,
                userInputs: ms.userInputs || 0,
                toolBreakdown: { ...ms.toolBreakdown },
            };
            if (existing) {
                mergeActivityStats(existing, restoredStats);
            } else {
                tracker._modelStats.set(normalizedName, restoredStats);
            }
        }

        // Restore global counters
        tracker._totalUserInputs = s.totalUserInputs;
        tracker._totalCheckpoints = s.totalCheckpoints;
        tracker._totalErrors = s.totalErrors;

        // Restore global tool stats
        for (const [k, v] of Object.entries(s.globalToolStats)) {
            tracker._globalToolStats.set(k, v);
        }

        // Restore sub-agent tokens (backward compatible: absent in older data)
        if (Array.isArray(s.subAgentTokens)) {
            for (const entry of s.subAgentTokens) {
                // Use composite key matching creation logic (rawModel::ownerModel)
                const restoreKey = `${entry.modelId}::${entry.ownerModel || 'unknown'}`;
                tracker._subAgentTokens.set(restoreKey, { ...entry, ...(entry.cascadeIds ? {cascadeIds:[...entry.cascadeIds]} : {}) });
            }
        }

        // Restore checkpoint history (backward compatible)
        if (Array.isArray((s as unknown as Record<string, unknown>).checkpointHistory)) {
            tracker._checkpointHistory = [...s.checkpointHistory];
        }

        // Restore conversation breakdown (backward compatible)
        // BUG FIX: ConversationBreakdown.id stores short 8-char ID, but Map key should be
        // full cascadeId (matching _updateConversationBreakdown). Use trajectory baselines to
        // reconstruct full cascadeId keys.
        if (Array.isArray((s as unknown as Record<string, unknown>).conversationBreakdown)) {
            const trajKeys = Object.keys(data.trajectoryBaselines || {});
            for (const cb of s.conversationBreakdown) {
                // Try to find full cascadeId from trajectory baselines
                const fullKey = trajKeys.find(k => k.startsWith(cb.id)) || cb.id;
                tracker._conversationBreakdown.set(fullKey, { ...cb });
            }
        }

        // Restore recent steps (timeline)
        tracker._recentSteps = [...s.recentSteps];
        tracker._compactRecentSteps();

        // Restore cached GM totals (prevents flicker on startup)
        if (data.gmTotals) {
            tracker._gmTotals = { ...data.gmTotals };
        }
        const restoredGMBreakdown = data.gmModelBreakdown || s.gmModelBreakdown;
        if (restoredGMBreakdown) {
            tracker._gmModelBreakdown = { ...restoredGMBreakdown };
        }
        if (data.windowOutsideAttribution) {
            for (const [cascadeId, attribution] of Object.entries(data.windowOutsideAttribution)) {
                const cats = (attribution as any).categoriesByModel as Record<string, { reasoning: number; toolCalls: number; errors: number; userInputs: number }> | undefined;
                tracker._windowOutsideAttribution.set(cascadeId, {
                    basis: attribution.basis,
                    stepsByModel: { ...attribution.stepsByModel },
                    categoriesByModel: cats
                        ? Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, { ...v }]))
                        : undefined,
                });
            }
        }

        // Restore trajectory baselines (including dominantModel)
        if (data.trajectoryBaselines) {
            for (const [id, baseline] of Object.entries(data.trajectoryBaselines)) {
                tracker._trajectories.set(id, {
                    stepCount: baseline.stepCount,
                    processedIndex: baseline.processedIndex,
                    dominantModel: (baseline as { dominantModel?: string }).dominantModel || '',
                    lastStatus: baseline.lastStatus || '',
                    requestedModel: (baseline as { requestedModel?: string }).requestedModel || '',
                    generatorModel: (baseline as { generatorModel?: string }).generatorModel || '',
                    stepGaps: Array.isArray(baseline.stepGaps) ? baseline.stepGaps.filter(gap =>
                        gap && Number.isSafeInteger(gap.start) && Number.isSafeInteger(gap.end)
                        && gap.start >= 0 && gap.start < gap.end && gap.end <= baseline.processedIndex
                    ).map(gap => ({ ...gap })) : undefined,
                });
            }
        }

        // A single-model session has no subagents. GM is an optional cache populated by
        // injectGMData. Only absent legacy fields or contradictory totals require a replay.
        const missingSubAgents = !Array.isArray(s.subAgentTokens);
        const missingTokens = (s.totalInputTokens > 0 || s.totalOutputTokens > 0)
            && [...tracker._conversationBreakdown.values()].every(row => !row.inputTokens && !row.outputTokens);
        if (s.totalCheckpoints > 0 && (missingSubAgents || missingTokens || tracker._checkpointHistory.length < s.totalCheckpoints)) {
            const next = new Map<string, number>();
            for (const [id, entry] of tracker._trajectories) {
                if (entry.processedIndex > 0) { next.set(id, 0); }
            }
            tracker._checkpointRepair = { next, replay: new ActivityTracker(), missingSubAgents };
        }
        if (tracker._trajectories.size > 0) {
            tracker._warmedUp = true;  // use incremental path — only new steps
            for (const [id, baseline] of Object.entries(data.trajectoryBaselines || {})) {
                if (baseline.processedIndex > 0 && baseline.stepCount > 0 && baseline.stepCount <= STEP_TAIL_RESTORE_WINDOW) {
                    tracker._tailRefreshQueue.add(id);
                }
            }
        } else {
            tracker._warmedUp = false; // no baselines: full warm-up needed
        }

        tracker._normalizeModelState();
        return tracker;
    }

    static verifyV1TimelineReplay(raw: StepEvent[], candidate: StepEvent[]): void {
        const tracker = new ActivityTracker();
        const restore = (events: StepEvent[]) => {
            tracker._recentSteps = events.map(event => ({ ...event }));
            tracker._compactRecentSteps();
            if (tracker._recentSteps.length !== events.length) { throw new Error('Ambiguous v1 timeline'); }
            return [...tracker._recentSteps];
        };
        const original = restore(raw);
        const restored = restore(candidate);
        const byIdentity = new Map(restored.map(event => [(event as StepEvent & {activityId?: string}).activityId, event]));
        for (const [index, source] of raw.entries()) {
            const target = byIdentity.get((candidate[index] as StepEvent & {activityId?: string}).activityId);
            if (!target || target.source !== source.source || target.stepIndex !== source.stepIndex || target.cascadeId !== source.cascadeId) { throw new Error('Incompatible v1 observation'); }
            numericParity(source, target);
        }
        for (const [index, event] of original.entries()) {
            const expected = restored[index];
            if (event.source !== expected.source || event.stepIndex !== expected.stepIndex || event.cascadeId !== expected.cascadeId) { throw new Error('Incompatible v1 identity'); }
            for (let delivery = 0; delivery < 2; delivery++) {
                if (event.source === 'step') {
                    if (tracker._findMatchingStepTimelineEvent(event) !== tracker._recentSteps[index]) { throw new Error('Unmatched v1 wire identity'); }
                    tracker._upsertStepTimelineEvent({ ...event });
                } else { tracker._pushEvent({ ...event }); }
                if (tracker._recentSteps.length !== raw.length) { throw new Error('Non-idempotent v1 delivery'); }
            }
        }
    }

    // ─── Private Helpers ─────────────────────────────────────────────────

    private _normalizeModelState(): void {
        if (this._modelStats.size > 0) {
            const merged = new Map<string, ModelActivityStats>();
            for (const [name, stats] of this._modelStats) {
                const normalizedName = normalizeModelDisplayName(name) || name;
                const existing = merged.get(normalizedName);
                if (existing) {
                    mergeActivityStats(existing, stats);
                } else {
                    merged.set(normalizedName, {
                        ...stats,
                        modelName: normalizedName,
                        toolBreakdown: { ...stats.toolBreakdown },
                    });
                }
            }
            this._modelStats = merged;
        }

        if (this._sampleDist.size > 0) {
            const merged = new Map<string, { reasoning: number; toolCalls: number; errors: number; other: number }>();
            for (const [name, dist] of this._sampleDist) {
                const normalizedName = normalizeModelDisplayName(name) || name;
                const existing = merged.get(normalizedName);
                if (existing) {
                    existing.reasoning += dist.reasoning;
                    existing.toolCalls += dist.toolCalls;
                    existing.errors += dist.errors;
                    existing.other += dist.other;
                } else {
                    merged.set(normalizedName, { ...dist });
                }
            }
            this._sampleDist = merged;
        }

        if (this._recentSteps.length > 0) {
            this._recentSteps = this._recentSteps.map(event => event.model
                ? { ...event, model: normalizeModelDisplayName(event.model) || event.model }
                : event
            );
        }

        if (this._gmModelBreakdown) {
            const merged: Record<string, GMModelStats> = {};
            for (const [name, stats] of Object.entries(this._gmModelBreakdown)) {
                const normalizedName = normalizeModelDisplayName(name) || name;
                const existing = merged[normalizedName];
                if (existing) {
                    mergeGMStats(existing, stats);
                } else {
                    merged[normalizedName] = {
                        ...stats,
                        promptSectionTitles: [...stats.promptSectionTitles],
                        completionConfig: stats.completionConfig ? { ...stats.completionConfig } : null,
                    };
                }
            }
            this._gmModelBreakdown = Object.keys(merged).length > 0 ? merged : null;
        }

        const normalizeSubAgentMap = (source: Map<string, SubAgentTokenEntry>): Map<string, SubAgentTokenEntry> => {
            const normalized = new Map<string, SubAgentTokenEntry>();
            for (const entry of source.values()) {
                const displayName = normalizeModelDisplayName(entry.displayName || entry.modelId) || entry.displayName || entry.modelId;
                const ownerModel = entry.ownerModel ? (normalizeModelDisplayName(entry.ownerModel) || entry.ownerModel) : undefined;
                const key = `${entry.modelId}::${ownerModel || 'unknown'}`;
                const existing = normalized.get(key);
                if (existing) {
                    existing.inputTokens += entry.inputTokens;
                    existing.outputTokens += entry.outputTokens;
                    existing.cacheReadTokens += entry.cacheReadTokens;
                    existing.count += entry.count;
                    existing.compressionEvents += entry.compressionEvents;
                    existing.lastInputTokens = Math.max(existing.lastInputTokens, entry.lastInputTokens);
                    if (entry.cascadeIds) {
                        for (const cascadeId of entry.cascadeIds) {
                            if (!existing.cascadeIds?.includes(cascadeId)) {
                                (existing.cascadeIds ??= []).push(cascadeId);
                            }
                        }
                    }
                } else {
                    normalized.set(key, {
                        ...entry,
                        displayName,
                        ownerModel,
                        cascadeIds: entry.cascadeIds ? [...entry.cascadeIds] : [],
                    });
                }
            }
            return normalized;
        };

        if (this._subAgentTokens.size > 0) {
            this._subAgentTokens = normalizeSubAgentMap(this._subAgentTokens);
        }
        if (this._gmSubAgentTokens.size > 0) {
            this._gmSubAgentTokens = normalizeSubAgentMap(this._gmSubAgentTokens);
        }

        if (this._windowOutsideAttribution.size > 0) {
            for (const [cascadeId, attribution] of this._windowOutsideAttribution) {
                this._windowOutsideAttribution.set(cascadeId, {
                    basis: attribution.basis,
                    stepsByModel: normalizeStepsByModelRecord(attribution.stepsByModel),
                    categoriesByModel: attribution.categoriesByModel,
                });
            }
        }

        if (this._trajectories.size > 0) {
            for (const [cascadeId, baseline] of this._trajectories) {
                this._trajectories.set(cascadeId, {
                    ...baseline,
                    dominantModel: normalizeModelDisplayName(baseline.dominantModel) || baseline.dominantModel,
                    requestedModel: normalizeModelDisplayName(baseline.requestedModel) || baseline.requestedModel,
                    generatorModel: normalizeModelDisplayName(baseline.generatorModel) || baseline.generatorModel,
                });
            }
        }
    }

    private _getOrCreateStats(model: string): ModelActivityStats {
        const normalizedModel = normalizeModelDisplayName(model) || model;
        if (!this._modelStats.has(normalizedModel)) {
            this._modelStats.set(normalizedModel, {
                modelName: normalizedModel, userInputs: 0, reasoning: 0, toolCalls: 0, errors: 0, checkpoints: 0,
                totalSteps: 0, thinkingTimeMs: 0, toolTimeMs: 0, inputTokens: 0,
                estSteps: 0,
                outputTokens: 0, toolReturnTokens: 0, toolBreakdown: {},
            });
        }
        return this._modelStats.get(normalizedModel)!;
    }

    private _applyWindowOutsideDelta(
        stepsByModel: Record<string, number>,
        categoriesByModel: Record<string, { reasoning: number; toolCalls: number; errors: number; userInputs: number }> | undefined,
        direction: 1 | -1,
    ): void {
        for (const [model, steps] of Object.entries(normalizeStepsByModelRecord(stepsByModel))) {
            if (!model || !steps) { continue; }
            const stats = this._getOrCreateStats(model);
            stats.totalSteps = Math.max(0, stats.totalSteps + (steps * direction));
            // GM-driven categories: use precise data when available, else fallback to estSteps
            const cats = categoriesByModel?.[model];
            if (cats) {
                stats.reasoning = Math.max(0, stats.reasoning + (cats.reasoning * direction));
                stats.toolCalls = Math.max(0, stats.toolCalls + (cats.toolCalls * direction));
                stats.errors = Math.max(0, stats.errors + (cats.errors * direction));
                stats.userInputs = Math.max(0, stats.userInputs + (cats.userInputs * direction));
                // estSteps = only truly uncategorized remainder
                const categorized = cats.reasoning + cats.toolCalls + cats.errors + cats.userInputs;
                const uncategorized = Math.max(0, steps - categorized);
                stats.estSteps = Math.max(0, stats.estSteps + (uncategorized * direction));
            } else {
                stats.estSteps = Math.max(0, stats.estSteps + (steps * direction));
            }
        }
    }

    private _reconcileWindowOutsideAttribution(
        cascadeId: string,
        basis: 'estimated' | 'gm_recovered',
        stepsByModel: Record<string, number>,
        categoriesByModel?: Record<string, { reasoning: number; toolCalls: number; errors: number; userInputs: number }>,
    ): void {
        const normalizedStepsByModel = normalizeStepsByModelRecord(stepsByModel);
        const existing = this._windowOutsideAttribution.get(cascadeId);
        if (existing && existing.basis === basis && sameStepDistribution(existing.stepsByModel, normalizedStepsByModel)) {
            return;
        }
        if (existing) {
            this._applyWindowOutsideDelta(existing.stepsByModel, existing.categoriesByModel, -1);
        }
        this._applyWindowOutsideDelta(normalizedStepsByModel, categoriesByModel, 1);
        this._windowOutsideAttribution.set(cascadeId, {
            basis,
            stepsByModel: { ...normalizedStepsByModel },
            categoriesByModel: categoriesByModel
                ? Object.fromEntries(Object.entries(categoriesByModel).map(([k, v]) => [k, { ...v }]))
                : undefined,
        });
    }

    private _clearWindowOutsideAttribution(cascadeId: string): void {
        const existing = this._windowOutsideAttribution.get(cascadeId);
        if (!existing) { return; }
        this._applyWindowOutsideDelta(existing.stepsByModel, existing.categoriesByModel, -1);
        this._windowOutsideAttribution.delete(cascadeId);
    }

    private _sortRecentSteps(): void {
        const sourceRank = (source?: StepEvent['source']): number => {
            if (source === 'step') { return 0; }
            if (source === 'gm_user') { return 1; }
            if (source === 'gm_virtual') { return 2; }
            if (source === 'estimated') { return 3; }
            return 4;
        };

        this._recentSteps.sort((a, b) => {
            const aTime = a.timestamp ? new Date(a.timestamp).getTime() : 0;
            const bTime = b.timestamp ? new Date(b.timestamp).getTime() : 0;
            if (aTime !== bTime) { return aTime - bTime; }
            const aStep = a.stepIndex ?? -1;
            const bStep = b.stepIndex ?? -1;
            if (aStep !== bStep) { return aStep - bStep; }
            const aSource = sourceRank(a.source);
            const bSource = sourceRank(b.source);
            if (aSource !== bSource) { return aSource - bSource; }
            return (a.cascadeId || '').localeCompare(b.cascadeId || '');
        });
    }

    private _pushEvent(event: StepEvent): void {
        this._recentSteps.push(event);
        this._compactRecentSteps();
    }
}


import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MAX_TRAJECTORY_STEPS } from '../src/constants';
import { applyTrajectoryModelHints } from '../src/gm/parser';
import { GMTracker, ledgerDedupKey } from '../src/gm/tracker';
import type { GMCallEntry, GMConversationData } from '../src/gm/types';
import { isShowModelShortId, setShowModelShortId } from '../src/models';
import { computeCallTelemetry } from '../src/telemetry-metrics';
import { makeGMCall } from './helpers/factories';

const noon = new Date(2026, 10, 18, 12).getTime();
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(noon); });
afterEach(() => { vi.useRealTimers(); });

function withCalls(calls: GMCallEntry[]) {
    const tracker = new GMTracker();
    const cache = (tracker as unknown as { _cache: Map<string, GMConversationData> })._cache;
    cache.set('c', {
        cascadeId: 'c', title: 'Fixture', totalSteps: calls.length, calls,
        coveredSteps: calls.length, coverageRate: 1, checkpointSummaries: [], hydrated: true,
    });
    return tracker;
}

it('uses the earliest step of a full-length trajectory in telemetry and delegated routes', () => {
    const call = makeGMCall({
        model: 'MODEL_PLACEHOLDER_M537',
        stepIndices: Array.from({ length: MAX_TRAJECTORY_STEPS }, (_, i) => MAX_TRAJECTORY_STEPS - i),
    });
    const routes = ['MODEL_PLACEHOLDER_M669', 'MODEL_PLACEHOLDER_M667'].map((executionModel, stepIndex) => ({
        stepIndex: stepIndex + 1, type: 'CORTEX_STEP_TYPE_USER_INPUT',
        userInput: { userConfig: { plannerConfig: { planExecuteConfig: { executionModel } } } },
    }));
    expect(computeCallTelemetry(call).uniqueCallKey).toBe('exec:exec-1|step:1');
    expect(applyTrajectoryModelHints([call], routes)[0].executionModel).toBe('MODEL_PLACEHOLDER_M669');
});

it('keeps an archived timestamp as a boundary for earlier undated calls, without dropping later rows', () => {
    const bob = 'bob@example.org';
    const row = (step: number, createdAt: string) => makeGMCall({ createdAt, stepIndices: [step], accountEmail: bob });
    const now = new Date(noon).toISOString();
    const prior = new Date(noon - 86400000).toISOString();
    const archived = makeGMCall({ stepIndices: [2], createdAt: now });
    const calls = [row(0, now), row(1, ''), archived, row(3, ''), row(4, now)];
    const tracker = withCalls(calls);
    tracker.setCurrentAccount(bob);
    tracker.baselineForQuotaReset(archived.accountEmail);
    archived.createdAt = prior;
    // Late enrichment, so the persistent pre-reset high-water mark is still empty.
    calls.forEach((call, step) => { call.toolCallsByStep[step] = ['read']; });
    const ui = tracker.getUiSummary('readonly')!;
    expect(ui.conversations[0].calls.map(c => c.stepIndices[0])).toEqual([0, 1, 3, 4]);
    expect(ui.totalCalls).toBe(3);
    expect(ui.toolCallCounts.read).toBe(3);
    archived.createdAt = now;
    expect(tracker.getUiFullSummary('readonly')!.totalCalls).toBe(4);
    expect(tracker.getArchivalSummary('readonly')!.totalCalls).toBe(5);
});

it('updates display labels between reads and computes timing statistics from positive samples only', () => {
    const previous = isShowModelShortId();
    try {
        setShowModelShortId(false);
        const calls = [0, 3, 1].map((ttftSeconds, i) => makeGMCall({
            modelDisplay: '', model: 'MODEL_PLACEHOLDER_M419', stepIndices: [i],
            ttftSeconds, streamingSeconds: i ? 0 : 2,
        }));
        const tracker = withCalls(calls);
        const first = tracker.getUiSummary('readonly')!;
        const plain = first.conversations[0].calls[0].modelDisplay;
        expect(first.modelBreakdown[plain]).toMatchObject({
            ttftSampleCount: 2, minTTFT: 1, maxTTFT: 3, avgTTFT: 2, streamingSampleCount: 1, avgStreaming: 2,
        });
        setShowModelShortId(true);
        const tagged = tracker.getUiFullSummary()!;
        expect(tagged.conversations[0].calls[0].modelDisplay).toBe(plain + ' (M419)');
        expect(tagged.contextGrowth[0].model).toBe(plain + ' (M419)');
        expect(calls[0].modelDisplay).toBe('');
        expect(first.conversations[0].calls[0].modelDisplay).toBe(plain);
    } finally {
        setShowModelShortId(previous);
    }
});

it('recomputes reconciliation keys for amended anchors and retries with reserved characters', () => {
    const id = '执行:%| step';
    const calls = [id, id, 'other', id, ''].map((executionId, i) =>
        makeGMCall({ executionId, stepIndices: i === 1 ? [] : [i + 5, i] }));
    const tracker = withCalls(calls);
    const first = tracker.getLedgerReconciliationEntries();
    expect(first.map(row => row.execStepOrdinal)).toEqual([0, 1, 0, 2, undefined]);
    expect(first.map(row => row.dedupKey)).toEqual(calls.map(call => ledgerDedupKey('c', call)));
    calls[0].stepIndices = [8, 6];
    calls[1].stepIndices = [Number.MAX_SAFE_INTEGER];
    calls[2].executionId = id;
    const next = tracker.getLedgerReconciliationEntries();
    expect(next.map(row => row.dedupKey)).toEqual(calls.map(call => ledgerDedupKey('c', call)));
    expect(next[3].execStepOrdinal).toBe(3);
    expect(first[0].dedupKey).not.toBe(next[0].dedupKey);
});

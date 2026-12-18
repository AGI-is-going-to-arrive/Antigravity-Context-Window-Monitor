import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityTracker, type ActivityTrackerState } from '../src/activity';
import { loadActivityHistory } from '../src/activity/persistence';
import { CascadeStatus, StepType } from '../src/constants';
import { projectV1State, restoreV1Projection } from '../src/core/v2-state-projection';
import { buildSummaryFromConversations, parseGMEntry } from '../src/gm';
import { rpcCall } from '../src/rpc-client';
import { cascadeId, generatorModel, model, releasedState, timestamp } from './fixtures/released-activity';
import { InMemoryStateBucket } from './helpers/factories';

vi.mock('../src/rpc-client', () => ({ rpcCall: vi.fn() }));

const rpc = vi.mocked(rpcCall);
const ls = { pid: 1, port: 1, csrfToken: 'fixture', useTls: false };
const key = Buffer.alloc(32, 11);
const trajectory = (stepCount: number) => ({
    cascadeId, stepCount, status: CascadeStatus.RUNNING, requestedModel: generatorModel, generatorModel,
});
const checkpoint = (index: number, inputTokens = 75, outputTokens = 5, rawModel = generatorModel) => ({
    type: StepType.CHECKPOINT, metadata: {
        createdAt: timestamp(index), generatorModel,
        modelUsage: { model: rawModel, inputTokens: String(inputTokens), outputTokens: String(outputTokens) },
    },
});
const error = { type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt: timestamp(2), generatorModel } };
const planner = {
    type: StepType.PLANNER_RESPONSE, metadata: { createdAt: timestamp(0), generatorModel },
    plannerResponse: { response: 'example response', thinkingDuration: '1s' },
};

function project(state: ActivityTrackerState) {
    const result = projectV1State({ version: 1, global: { activityTrackerState: state }, workspaces: {} }, key);
    const { global } = restoreV1Projection(result.control, result.shards, key);
    return (global as { activityTrackerState: ActivityTrackerState }).activityTrackerState;
}

function gm() {
    const call = parseGMEntry({
        executionId: 'fixture-exec', stepIndices: [1],
        chatModel: { model: generatorModel, usage: { inputTokens: '33', outputTokens: '7' },
            chatStartMetadata: { createdAt: timestamp(2) } },
    });
    return buildSummaryFromConversations([{
        cascadeId, title: '', calls: [call], totalSteps: 2, coveredSteps: 1, coverageRate: 0.5, checkpointSummaries: [],
    }], timestamp(3))!;
}

describe('activity history across upgrades', () => {
    beforeEach(() => { rpc.mockReset(); });

    it.each(['1.18.5', '2.0.1'] as const)('retains v%s through migration and repeated offline shutdown', async version => {
        const original = releasedState(version);
        const saved = project(original);
        const bucket = new InMemoryStateBucket();
        for (const source of [original, saved]) {
            await bucket.update('activityTrackerState', structuredClone(source));
            const { tracker, restored } = loadActivityHistory(bucket);
            expect(restored).toBe(true);
            expect(tracker.isReady).toBe(true);
            expect(tracker.injectGMData(null)).toBe(false);
            expect(tracker.serialize(key)).toEqual(saved);
            expect(project(tracker.serialize())).toEqual(saved);
        }
        expect(rpc).not.toHaveBeenCalled();
    });

    it('keeps the saved cursor through unavailable GM, overlapping pages, duplicate GM and restart', async () => {
        const saved = project(releasedState());
        const tracker = ActivityTracker.restore(saved);
        rpc.mockRejectedValueOnce(new Error('offline'));
        await tracker.processTrajectories(ls, [trajectory(2)]);
        expect(tracker.serialize(key)).toEqual(saved);

        const steps = [checkpoint(1), error, checkpoint(3, 120, 8)];
        rpc.mockImplementation(async (_ls, _method, body) => ({ steps: steps.slice(Number(body?.stepOffset)) }));
        const summary = gm();
        for (let i = 0; i < 2; i++) {
            await tracker.processTrajectories(ls, [trajectory(3), trajectory(3)]);
            tracker.injectGMData(summary);
        }
        const live = tracker.serialize(key);
        expect(live.summary).toMatchObject({
            totalCheckpoints: 2, totalErrors: 1, totalInputTokens: 195, totalOutputTokens: 13,
            totalReasoning: 0, subAgentTokens: [], gmTotalInputTokens: 33,
            checkpointHistory: [...saved.summary.checkpointHistory, { timestamp: timestamp(3), inputTokens: 120, outputTokens: 8 }],
        });
        expect(live.summary.recentSteps.filter(event => event.source === 'step')).toEqual(saved.summary.recentSteps);
        expect(live.summary.recentSteps.filter(event => event.source === 'gm_virtual')).toHaveLength(1);
        const restarted = ActivityTracker.restore(live);
        await restarted.processTrajectories(ls, [trajectory(3)]);
        restarted.injectGMData(summary);
        expect(restarted.serialize(key)).toEqual(live);
    });

    it('still reconstructs a snapshot already cleared by the v1.18.5 migration, exactly once', async () => {
        const cleared = releasedState();
        // The old restore kept stepCount and the start time but reset the cursor and all observations.
        cleared.warmedUp = false;
        cleared.trajectoryBaselines[cascadeId].processedIndex = 0;
        cleared.summary = { ...new ActivityTracker().getSummary(), sessionStartTime: cleared.summary.sessionStartTime };
        const tracker = ActivityTracker.restore(cleared);
        rpc.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ steps: [checkpoint(1), error] });
        await tracker.processTrajectories(ls, [trajectory(2)]);
        const offline = tracker.serialize(key);
        expect(offline.trajectoryBaselines[cascadeId].processedIndex).toBe(0);
        const recovered = ActivityTracker.restore(offline);
        await recovered.processTrajectories(ls, [trajectory(2)]);
        const expected = project(releasedState());
        expected.summary.checkpointHistory[0].timestamp = timestamp(1);
        expect(recovered.serialize(key)).toEqual(expected);
        const restarted = ActivityTracker.restore(recovered.serialize(key));
        await restarted.processTrajectories(ls, [trajectory(2)]);
        expect(restarted.serialize(key)).toEqual(expected);
    });

    it('keeps current activity and both copies of archived events without recounting archived steps', async () => {
        const steps = [planner, checkpoint(1), error, checkpoint(3, 120, 8)];
        rpc.mockImplementation(async (_ls, _method, body) => ({
            steps: steps.slice(Number(body?.stepOffset), Number(body?.endIndex)),
        }));
        const tracker = new ActivityTracker();
        await tracker.processTrajectories(ls, [trajectory(3)]);
        tracker.archiveAndReset({ startTime: timestamp(0), endTime: timestamp(3) });
        await tracker.processTrajectories(ls, [trajectory(4)]);
        const saved = tracker.serialize(key);
        expect(saved.archives?.[0].recentSteps).toEqual(saved.archives?.[0].summary.recentSteps);
        expect(saved.archives?.[0].summary.totalInputTokens).toBe(75);
        const restored = ActivityTracker.restore(saved);
        expect(restored.serialize(key)).toEqual(saved);
        await restored.processTrajectories(ls, [trajectory(4)]);
        expect(restored.serialize(key)).toEqual(saved);
        expect(restored.archiveAndReset()?.summary.totalInputTokens).toBe(120);
    });

    it('keeps real subagent checkpoints when the GM cache alone is missing', async () => {
        const steps = [checkpoint(1, 75, 5, 'MODEL_PLACEHOLDER_M132'), error];
        rpc.mockResolvedValue({ steps });
        const tracker = new ActivityTracker();
        await tracker.processTrajectories(ls, [trajectory(2)]);
        const saved = tracker.serialize(key);
        expect(saved.gmTotals).toBeUndefined();
        expect(saved.summary.subAgentTokens).toMatchObject([{ count: 1, inputTokens: 75 }]);
        const restored = ActivityTracker.restore(saved);
        await restored.processTrajectories(ls, [trajectory(2)]);
        expect(restored.serialize(key)).toEqual(saved);
    });

    it('rebuilds missing legacy fields and all-zero conversation tokens without resetting accepted data', async () => {
        const source = releasedState();
        Reflect.deleteProperty(source.summary, 'subAgentTokens');
        source.summary.checkpointHistory = [];
        Object.assign(source.summary.conversationBreakdown[0], { inputTokens: 0, outputTokens: 0 });
        const offline = ActivityTracker.restore(source).serialize(key);
        expect(offline.summary.modelStats).toEqual(source.summary.modelStats);
        expect(offline.summary.recentSteps).toHaveLength(1);
        const tracker = ActivityTracker.restore(offline);
        const subModel = 'MODEL_PLACEHOLDER_M132';
        rpc.mockResolvedValue({ steps: [checkpoint(1, 75, 5, subModel), error] });
        await tracker.processTrajectories(ls, [trajectory(2)]);
        const repaired = tracker.serialize(key);
        expect(repaired.summary).toMatchObject({
            modelStats: source.summary.modelStats, recentSteps: offline.summary.recentSteps,
            checkpointHistory: [{ inputTokens: 75, outputTokens: 5 }],
            conversationBreakdown: releasedState().summary.conversationBreakdown,
            subAgentTokens: [{ modelId: subModel, ownerModel: model, inputTokens: 75, count: 1 }],
        });
        const restarted = ActivityTracker.restore(repaired);
        await restarted.processTrajectories(ls, [trajectory(2)]);
        expect(restarted.serialize(key)).toEqual(repaired);
    });

    it('repairs a half-migrated, paginated history while keeping gaps and an existing checkpoint', async () => {
        const source = releasedState();
        const progress = source.trajectoryBaselines[cascadeId];
        Object.assign(progress, { processedIndex: 70, stepCount: 70, stepGaps: [{ start: 2, end: 68 }] });
        Object.assign(source.summary, { totalCheckpoints: 2, totalInputTokens: 195, totalOutputTokens: 13 });
        Object.assign(source.summary.modelStats[model], { checkpoints: 2, totalSteps: 4, inputTokens: 195, outputTokens: 13 });
        source.summary.conversationBreakdown = [];
        const tracker = ActivityTracker.restore(project(source));
        const steps: unknown[] = Array.from({ length: 70 }, () => ({ type: 'CORTEX_STEP_TYPE_STATUS' }));
        steps[0] = checkpoint(1);
        steps[1] = error;
        steps[30] = checkpoint(2, 999, 999); // never observed in this session
        steps[68] = checkpoint(3, 120, 8);
        rpc.mockResolvedValueOnce({ steps: steps.slice(0, 40) });
        await tracker.processTrajectories(ls, [trajectory(70)]);
        expect(tracker.serialize(key)).toEqual(project(source));

        // A new checkpoint arrives before the old page is complete. The live tail takes priority.
        steps.push(checkpoint(4, 150, 9));
        rpc.mockImplementation(async (_ls, _method, body) => {
            const offset = Number(body?.stepOffset);
            return { steps: steps.slice(offset, offset + 20) };
        });
        await tracker.processTrajectories(ls, [trajectory(71)]);
        expect(tracker.getSummary().totalCheckpoints).toBe(3);
        await tracker.processTrajectories(ls, [trajectory(71)]);
        await tracker.processTrajectories(ls, [trajectory(71)]);
        const repaired = tracker.serialize(key);
        expect(repaired.trajectoryBaselines[cascadeId]).toEqual({ ...progress, processedIndex: 71, stepCount: 71 });
        expect(repaired.summary.checkpointHistory).toEqual([
            ...source.summary.checkpointHistory,
            { timestamp: timestamp(3), inputTokens: 120, outputTokens: 8, compressed: false },
            { timestamp: timestamp(4), inputTokens: 150, outputTokens: 9, compressed: false },
        ]);
        expect(repaired.summary.conversationBreakdown).toEqual([
            { id: cascadeId.slice(0, 8), steps: 71, inputTokens: 150, outputTokens: 9 },
        ]);
        await ActivityTracker.restore(repaired).processTrajectories(ls, [trajectory(71)]);
        expect(rpc.mock.calls.map(([, , body]) => body?.stepOffset)).toEqual([0, 51, 40, 60]);
    });

    it('keeps the original activity when replay disagrees with saved token counts', async () => {
        const source = releasedState();
        source.summary.checkpointHistory = [];
        const saved = project(source);
        const tracker = ActivityTracker.restore(saved);
        rpc.mockResolvedValue({ steps: [checkpoint(1, 500), error] });
        await tracker.processTrajectories(ls, [trajectory(2)]);
        expect(tracker.serialize(key)).toEqual(saved);
        expect(tracker.archiveAndReset()?.summary).toEqual(saved.summary);
        expect(tracker.getSummary().totalCheckpoints).toBe(0);
    });

    it('accepts measured zero and empty subagents without scheduling a historical scan', async () => {
        const tracker = new ActivityTracker();
        const steps = Array.from({ length: 70 }, () => ({ type: 'CORTEX_STEP_TYPE_STATUS' }));
        rpc.mockResolvedValueOnce({ steps: [checkpoint(1, 0, 0), ...steps] });
        await tracker.processTrajectories(ls, [trajectory(71)]);
        tracker.injectGMData(gm());
        const saved = tracker.serialize(key);
        expect(saved.summary.totalCheckpoints).toBe(1);
        expect(saved.summary.subAgentTokens).toEqual([]);
        const restored = ActivityTracker.restore(saved);
        await restored.processTrajectories(ls, [trajectory(71)]);
        expect(restored.serialize(key)).toEqual(saved);
        expect(rpc).toHaveBeenCalledOnce();
    });
});

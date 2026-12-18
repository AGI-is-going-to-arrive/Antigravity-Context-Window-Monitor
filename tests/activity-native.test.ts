import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as native from '../src/core/native-monitor';
import { projectStepEvent } from '../src/activity/helpers';
import { projectV1State, restoreV1Projection } from '../src/core/v2-state-projection';
import { ActivityTracker, type ActivityTrackerState, type StepEvent } from '../src/activity-tracker';
import { CascadeStatus, MAX_TRAJECTORY_STEPS, StepType } from '../src/constants';
import { buildSummaryFromConversations, parseGMEntry } from '../src/gm-tracker';
import { rpcCall } from '../src/rpc-client';

vi.mock('../src/rpc-client', () => ({ rpcCall: vi.fn() }));

const rpc = vi.mocked(rpcCall);
const ls = { pid: 1, port: 1, csrfToken: 'fixture', useTls: false };
const trajectory = (stepCount: number, cascadeId = 'fixture') => ({ cascadeId, stepCount, status: CascadeStatus.RUNNING });
const time = (i: number) => new Date(Date.UTC(2026, 4, 1, 0, 0, i)).toISOString();
const model = 'MODEL_PLACEHOLDER_M419';

function step(index: number, createdAt = time((73 * index) % 251)) {
    const metadata = { generatorModel: model, createdAt };
    switch (index % 5) {
        case 0: return { type: StepType.USER_INPUT, metadata, userInput: { items: [{ text: 'Prompt ' + index }] } };
        case 1: return { type: 'CORTEX_STEP_TYPE_VIEW_FILE', metadata };
        default: return { type: StepType.PLANNER_RESPONSE, metadata, plannerResponse: { response: 'Reply ' + index } };
    }
}

// One row per RPC exercises the original scalar upsert path through the
// same public API, including overlap recovery and late tail refreshes.
async function replay(rows: ReturnType<typeof step>[], width: number) {
    const tracker = new ActivityTracker({ maxRecentSteps: 30 });
    rpc.mockImplementation(async (_ls, _endpoint, payload) => {
        const start = Number(payload?.startIndex);
        return { steps: rows.slice(start, start + width) };
    });
    for (let i = 0; i < rows.length; i += width) {
        await tracker.processTrajectories(ls, [trajectory(rows.length)]);
    }
    return tracker;
}

describe('Activity timeline replay', () => {
    beforeEach(() => {
        rpc.mockReset();
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(time(1000)));
    });
    afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

    it('matches individual deliveries across shuffled timestamps, a moved fingerprint and keyed persistence', async () => {
        const rows = Array.from({ length: 240 }, (_, i) => step(i));
        rows[39] = step(39, rows[4].metadata.createdAt);
        const batch = await replay(rows, rows.length);
        const scalar = await replay(rows, 1);
        expect(batch.getSummary()).toEqual(scalar.getSummary());
        expect(batch.getSummary().recentSteps).toHaveLength(239);
        const key = Buffer.alloc(32, 7);
        const state = batch.serialize(key);
        expect(state).toEqual(scalar.serialize(key));
        expect(ActivityTracker.restore(state).getSummary().recentSteps).toHaveLength(30);
    });

    it('round-trips tracker errors in live and archived v1 timelines without inventing a fingerprint', async () => {
        const tracker = new ActivityTracker();
        await tracker.processTrajectories(ls, [trajectory(0)]);
        rpc.mockResolvedValueOnce({ steps: [
            step(1), { type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt: time(2) } },
        ] });
        await tracker.processTrajectories(ls, [trajectory(2)]);
        const summary = tracker.getSummary();
        const error = summary.recentSteps.find(event => event.category === 'system')!;
        expect(error).toMatchObject({ source: 'step', detail: 'error', stepIndex: 1 });
        expect(error.stepFingerprint).toBeUndefined();
        const key = Buffer.alloc(32, 7);
        const live = tracker.serialize(key);
        expect(live.summary.recentSteps).toContainEqual(expect.objectContaining(error));
        const archived = tracker.archiveAndReset()!;
        const legacy = { ...tracker.serialize(), summary, archives: [archived] };
        const projection = projectV1State({ version: 1, global: { activityTrackerState: legacy }, workspaces: {} }, key);
        const restored = restoreV1Projection(projection.control, projection.shards, key);
        const state = (restored.global as { activityTrackerState: ActivityTrackerState }).activityTrackerState;
        const matches = expect.objectContaining({ ...error, activityId: expect.stringMatching(/^v2:[a-f0-9]{64}$/) });
        expect(state.archives?.[0].summary.recentSteps).toContainEqual(matches);
        expect(state.archives?.[0].recentSteps).toContainEqual(matches);
        expect(state.summary.recentSteps).toEqual(live.summary.recentSteps);
        ActivityTracker.verifyV1TimelineReplay(summary.recentSteps, state.summary.recentSteps);
        expect(ActivityTracker.restore(state).serialize(key).summary.recentSteps).toEqual(live.summary.recentSteps);
    });

    it('rejects unrecognized or malformed errors and missing ordinary step fingerprints', () => {
        const error: StepEvent = { source: 'step', modelBasis: 'step', cascadeId: 'fixture', stepIndex: 1,
            timestamp: time(2), category: 'system', icon: '❌', model: 'unknown', durationMs: 0, detail: 'error' };
        for (const patch of [
            { detail: 'arbitrary' }, { category: 'tool', icon: '📄' }, { icon: '📢' }, { stepFingerprint: 'invalid' },
            { stepFingerprint: '' }, { stepIndex: undefined }, { stepIndex: -1 }, { cascadeId: undefined },
            { timestamp: '' }, { userInput: 'unexpected' }, { toolName: 'unexpected' }, { durationMs: 1 }, { modelBasis: 'generator' },
        ] satisfies Partial<StepEvent>[]) {
            expect(() => projectStepEvent({ ...error, ...patch })).toThrow('Unverifiable v1 projection');
        }
    });

    it('preserves the scalar ordering of invalid dates and rows without a fingerprint', async () => {
        const rows = Array.from({ length: 36 }, (_, i) => step(i));
        rows[5] = step(5, 'unknown-time');
        rows[12] = step(12, '');
        const batch = await replay(rows, rows.length);
        const scalar = await replay(rows, 1);
        expect(batch.getSummary()).toEqual(scalar.getSummary());
    });

    it('keeps arrival order for locale-equivalent conversation names when all numeric keys tie', async () => {
        const tracker = new ActivityTracker();
        const ids = ['z', 'é', 'e\u0301', 'a'];
        const rows = Array.from({ length: 64 }, (_, i) => step(i, time(i)));
        rpc.mockResolvedValue({ steps: rows });
        await tracker.processTrajectories(ls, ids.map(id => trajectory(rows.length, id)));
        const sorted = [...ids].sort((a, b) => a.localeCompare(b));
        expect(tracker.getSummary().recentSteps.map(e => e.cascadeId)).toEqual(rows.flatMap(() => sorted));
    });

    it('exposes the sorted prefix after a decode error without advancing the cursor', async () => {
        const rows = Array.from({ length: 20 }, (_, i) => step(i));
        const invalid = { type: 'CORTEX_STEP_TYPE_NOTIFY_USER', notifyUser: { message: {} } };
        const tracker = new ActivityTracker();
        rpc.mockResolvedValueOnce({ steps: [...rows.slice(0, 9), invalid] });
        await expect(tracker.processTrajectories(ls, [trajectory(20)])).rejects.toThrow(TypeError);
        expect(tracker.getSummary().recentSteps.map(e => e.timestamp))
            .toEqual(rows.slice(0, 9).map(e => e.metadata.createdAt).sort());
        expect(tracker.serialize().trajectoryBaselines.fixture.processedIndex).toBe(0);
        rpc.mockResolvedValueOnce({ steps: rows });
        await tracker.processTrajectories(ls, [trajectory(20)]);
        expect(tracker.getSummary().recentSteps).toHaveLength(20);
    });

    it('publishes the completed conversation before the next request and drops a cancelled response', async () => {
        const rows = Array.from({ length: 160 }, (_, i) => step(i));
        const tracker = new ActivityTracker();
        const controller = new AbortController();
        let observed: string[] = [];
        rpc.mockResolvedValueOnce({ steps: rows }).mockImplementationOnce(async () => {
            observed = tracker.getSummary().recentSteps.map(e => e.timestamp);
            controller.abort();
            return { steps: rows };
        });
        await expect(tracker.processTrajectories(ls, [trajectory(160), trajectory(160, 'other')], controller.signal))
            .rejects.toThrow();
        expect(observed).toEqual(rows.map(e => e.metadata.createdAt).sort());
        expect(tracker.getSummary().recentSteps.map(e => e.cascadeId)).toEqual(Array(160).fill('fixture'));
    });

    it('finds the first step of a full-length call without overflowing the argument stack', () => {
        const call = parseGMEntry({
            stepIndices: Array.from({ length: MAX_TRAJECTORY_STEPS }, (_, i) => MAX_TRAJECTORY_STEPS - i),
            chatModel: { model, usage: { inputTokens: 10 }, chatStartMetadata: { createdAt: time(1) } },
        });
        const tracker = new ActivityTracker();
        tracker.injectGMData(buildSummaryFromConversations([{
            cascadeId: 'fixture', title: '', totalSteps: MAX_TRAJECTORY_STEPS, calls: [call],
            coveredSteps: 0, coverageRate: 0, checkpointSummaries: [],
        }], time(2)));
        expect(tracker.getSummary().recentSteps.map(e => e.stepIndex)).toEqual([1]);
    });

    it('uses the first qualifying call in source order and retains the anchor fallback for empty dates', () => {
        const anchors = Array.from({ length: 321 }, (_, stepIndex) => ({
            stepIndex, text: stepIndex === 7 ? '# Conversation History' : 'Request ' + stepIndex,
        }));
        const calls = Array.from({ length: 150 }, (_, i) => {
            const first = [20, 5, 40, 38][i] ?? 40 + i;
            const call = parseGMEntry({
                stepIndices: [first + 3, first],
                chatModel: {
                    model: i === 1 ? 'MODEL_PLACEHOLDER_M532' : model,
                    usage: { inputTokens: 10 },
                    chatStartMetadata: { createdAt: i === 2 ? '' : time(i) },
                },
            });
            call.userMessageAnchors = anchors;
            return call;
        });
        const summary = buildSummaryFromConversations([{
            cascadeId: 'fixture', title: '', totalSteps: 321, calls,
            coveredSteps: 0, coverageRate: 0, checkpointSummaries: [],
        }], time(500));
        const tracker = new ActivityTracker();
        expect(tracker.injectGMData(summary)).toBe(true);
        expect(tracker.getSummary().modelStats[calls[1].modelDisplay].userInputs).toBe(anchors.length);
        const actual = tracker.getSummary().recentSteps.filter(e => e.source === 'gm_user')
            .sort((a, b) => a.stepIndex! - b.stepIndex!);
        expect(actual.map(e => [e.stepIndex, e.timestamp, e.category])).toEqual(anchors.map(({ stepIndex }) => {
            const first = calls.find(call => Math.min(...call.stepIndices) > stepIndex);
            return [stepIndex, first?.createdAt || calls[0].createdAt, stepIndex === 7 ? 'system' : 'user'];
        }));
        // A deep-copying host can materialize one list per call. Sharing an
        // anchor list must not change which model owns the outside-window count.
        vi.spyOn(native, 'firstGreater').mockReturnValue(undefined);
        const detached = new ActivityTracker();
        for (const call of summary!.conversations[0].calls) { call.userMessageAnchors = [...anchors]; }
        detached.injectGMData(summary);
        expect(native.firstGreater).toHaveBeenCalled();
        expect(detached.getSummary()).toEqual(tracker.getSummary());
    });
});

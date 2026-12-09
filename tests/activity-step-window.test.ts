import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildRawStepFingerprint } from '../src/activity/helpers';
import { ActivityTracker } from '../src/activity-tracker';
import { StepType } from '../src/constants';
import { getTrajectoryPollBudgetSnapshot, withTrajectoryPollBudget, withTrajectoryRpcSlot } from '../src/core/swarm-registry';
import { rpcCall } from '../src/rpc-client';

vi.mock('../src/rpc-client', () => ({ rpcCall: vi.fn() }));

const rpc = vi.mocked(rpcCall);
const ls = { pid: 1, port: 1, csrfToken: 'fixture', useTls: false };
const cascadeId = 'activity-window';

function trajectory(stepCount: number) {
    return [{ cascadeId, stepCount, status: 'CASCADE_RUN_STATUS_RUNNING' }];
}

function userStep(index: number) {
    return {
        type: StepType.USER_INPUT,
        metadata: {
            createdAt: new Date(Date.UTC(2026, 5, 1, 0, 0, index)).toISOString(),
            generatorModel: 'MODEL_PLACEHOLDER_M419',
        },
        userInput: { items: [{ text: `Prompt ${index}` }] },
    };
}

function userSteps(start: number, end: number) {
    return Array.from({ length: end - start }, (_, index) => userStep(start + index));
}

describe('ActivityTracker relative and absolute step windows', () => {
    beforeEach(() => { rpc.mockReset(); });

    it('recovers a cold long conversation and then polls only the overlapping live tail, even after restore', async () => {
        const tracker = new ActivityTracker();
        let total = 2802;
        rpc.mockImplementation(async (_ls, _endpoint, payload) => {
            const offset = Number(payload?.stepOffset ?? 0);
            if (total - offset > 40) { throw new Error('RPC response exceeded 20132659 bytes'); }
            return { steps: userSteps(offset, total) };
        });

        expect(await tracker.processTrajectories(ls, trajectory(total))).toBe(true);
        expect(tracker.serialize().trajectoryBaselines[cascadeId]).toMatchObject({ processedIndex: total });
        expect(tracker.getSummary().recentSteps.at(-1)).toMatchObject({ stepIndex: 2801, userInput: 'Prompt 2801' });

        const restored = ActivityTracker.restore(tracker.serialize());
        const pastInputs = restored.getSummary().totalUserInputs;
        rpc.mockClear();
        total = 2805;
        expect(await restored.processTrajectories(ls, trajectory(total))).toBe(true);
        expect(rpc.mock.calls.map(([, , body]) => body)).toEqual([
            { cascadeId, startIndex: 2785, endIndex: 2805, stepOffset: 2785 },
        ]);
        expect(restored.getSummary().recentSteps.slice(-3).map(event => event.stepIndex)).toEqual([2802, 2803, 2804]);
        expect(restored.getSummary().totalUserInputs - pastInputs).toBe(3);
        expect(await restored.processTrajectories(ls, trajectory(total))).toBe(false);
        expect(rpc).toHaveBeenCalledTimes(1);
    });

    it('recovers a long conversation first discovered after warm-up (#86, #87)', async () => {
        const tracker = new ActivityTracker();
        const previous = { ...trajectory(2)[0], cascadeId: 'previous-conversation' };
        rpc.mockResolvedValueOnce({ steps: userSteps(0, 2) });
        expect(await tracker.processTrajectories(ls, [previous])).toBe(true);
        rpc.mockClear();

        const total = 2500;
        rpc.mockImplementation(async (_ls, _endpoint, payload) => {
            const offset = Number(payload?.stepOffset ?? 0);
            if (offset === 0) { throw new Error('RPC response exceeded 52428800 bytes'); }
            return { steps: userSteps(offset, total) };
        });

        expect(await tracker.processTrajectories(ls, [previous, ...trajectory(total)])).toBe(true);
        const summary = tracker.getSummary();
        const events = summary.recentSteps.filter(event => event.cascadeId === cascadeId);
        expect(events.at(-1)).toMatchObject({ stepIndex: 2499, userInput: 'Prompt 2499' });
        expect(events[0]?.stepIndex).toBe(total - events.length);
        expect(summary.recentSteps.filter(event => event.cascadeId === previous.cascadeId)).toHaveLength(2);
        expect(summary.totalUserInputs).toBe(2 + events.length);
        expect(tracker.serialize().trajectoryBaselines[cascadeId]).toMatchObject({
            stepCount: total,
            processedIndex: total,
            stepGaps: [{ start: 0, end: events[0]?.stepIndex }],
        });
    });

    it('preserves short-page progress when a legacy host honors only startIndex and endIndex', async () => {
        const tracker = new ActivityTracker();
        rpc.mockImplementation(async (_ls, _endpoint, payload) => {
            const start = Number(payload?.startIndex);
            const end = Math.min(Number(payload?.endIndex), start + 8);
            return { steps: userSteps(start, end).map((step, index) => ({ ...step, stepIndex: start + index })) };
        });

        for (let poll = 0; poll < 5; poll++) {
            await tracker.processTrajectories(ls, trajectory(32));
        }
        expect(tracker.getSummary().recentSteps.map(event => event.stepIndex)).toEqual(Array.from({ length: 32 }, (_, index) => index));
        expect(tracker.serialize().trajectoryBaselines[cascadeId].processedIndex).toBe(32);
    });

    it('does not accept a misaligned page as progress and retries the previous cursor', async () => {
        const tracker = new ActivityTracker();
        rpc.mockResolvedValueOnce({ steps: userSteps(0, 40) });
        await tracker.processTrajectories(ls, trajectory(40));

        rpc.mockResolvedValueOnce({ steps: [{ ...userStep(0), stepIndex: 0 }] });
        expect(await tracker.processTrajectories(ls, trajectory(42))).toBe(false);
        expect(tracker.serialize().trajectoryBaselines[cascadeId].processedIndex).toBe(40);

        rpc.mockResolvedValueOnce({ steps: userSteps(22, 42) });
        expect(await tracker.processTrajectories(ls, trajectory(42))).toBe(true);
        expect(tracker.getSummary().recentSteps.at(-1)).toMatchObject({ stepIndex: 41, userInput: 'Prompt 41' });
    });

    it('refreshes a late planner reply in place without adding another reasoning event', async () => {
        const tracker = new ActivityTracker();
        const total = 42;
        const source = userSteps(0, total);
        const planner = { ...source[total - 2], type: StepType.PLANNER_RESPONSE };
        rpc.mockResolvedValueOnce({ steps: [...source.slice(0, total - 2), planner, source[total - 1]] });
        expect(await tracker.processTrajectories(ls, trajectory(total))).toBe(true);
        expect(tracker.getSummary().recentSteps.some(event => event.stepIndex === total - 2)).toBe(false);

        const reply = { ...planner, plannerResponse: { response: 'Late planner reply' } };
        rpc.mockResolvedValueOnce({ steps: [...source.slice(total - 20, total - 2), reply, source[total - 1]] });
        expect(await tracker.processTrajectories(ls, trajectory(total))).toBe(true);
        expect(rpc.mock.calls[1][2]?.stepOffset).toBe(total - 20);
        expect(tracker.getSummary().recentSteps.filter(event => event.stepIndex === total - 2)).toEqual([
            expect.objectContaining({ aiResponse: 'Late planner reply' }),
        ]);
        expect(tracker.getSummary().totalReasoning).toBe(1);
    });

    it('narrows timed-out reads but stops when the current poll is aborted', async () => {
        const tracker = new ActivityTracker();
        const controller = new AbortController();
        rpc.mockRejectedValueOnce(new Error('RPC timeout')).mockImplementationOnce(async () => {
            controller.abort();
            throw new Error('RPC aborted');
        });

        await expect(tracker.processTrajectories(ls, trajectory(2802), controller.signal)).rejects.toThrow('RPC aborted');
        expect(rpc).toHaveBeenCalledTimes(2);
        expect(tracker.getSummary().recentSteps).toEqual([]);

        rpc.mockImplementation(async (_ls, _endpoint, payload) => {
            const offset = Number(payload?.stepOffset ?? 0);
            if (offset !== 2801) { throw new Error('RPC timeout'); }
            return { steps: userSteps(offset, 2802) };
        });
        expect(await tracker.processTrajectories(ls, trajectory(2802))).toBe(true);
        expect(tracker.getSummary().recentSteps).toEqual([expect.objectContaining({ stepIndex: 2801 })]);
    });

    it('reserves enough of the shared poll to reach a small tail after a size rejection', async () => {
        const tracker = new ActivityTracker();
        const total = 2802;
        rpc.mockImplementation(async (_ls, endpoint, payload, timeout = 1, _signal, options) =>
            withTrajectoryRpcSlot(endpoint, timeout, async (_timeout, consumeBytes) => {
                const offset = Number(payload?.stepOffset);
                const expectedBytes = offset === total - 1 ? 20 : 600;
                const cap = options?.maxResponseBytes ?? expectedBytes;
                expect(consumeBytes?.(Math.min(expectedBytes, cap - 1))).toBe(true);
                if (expectedBytes > cap) { throw new Error(`RPC response exceeded ${cap} bytes`); }
                return { steps: userSteps(offset, total) };
            }));

        await withTrajectoryPollBudget({ maxRequests: 3, maxPages: 3, maxBytes: 1000, maxConcurrency: 1, maxElapsedMs: 1000 }, async () => {
            expect(await tracker.processTrajectories(ls, trajectory(total))).toBe(true);
            expect(getTrajectoryPollBudgetSnapshot()?.effectiveBytesLeft).toBeGreaterThan(0);
        });
        expect(rpc.mock.calls.map(([, , body]) => body?.stepOffset)).toEqual([0, 2792, 2801]);
        expect(tracker.getSummary().recentSteps.at(-1)).toMatchObject({ stepIndex: 2801 });
    });

    it('uses the last available request for Recent Activity when a large conversation is far behind', async () => {
        const tracker = new ActivityTracker();
        const total = 2802;
        rpc.mockImplementation(async (_ls, _endpoint, payload) => {
            const offset = Number(payload?.stepOffset);
            return { steps: userSteps(offset, total) };
        });

        await withTrajectoryPollBudget({ maxRequests: 1, maxPages: 1, maxBytes: 1000, maxConcurrency: 1, maxElapsedMs: 1000 }, async () => {
            expect(await tracker.processTrajectories(ls, trajectory(total))).toBe(true);
        });
        expect(rpc.mock.calls.map(([, , body]) => body?.stepOffset)).toEqual([2782]);
        expect(tracker.getSummary().recentSteps).toHaveLength(20);
    });

    it('narrows the next poll when only one request remains and the newest step fits by itself', async () => {
        const tracker = new ActivityTracker();
        const total = 2802;
        rpc.mockImplementation(async (_ls, endpoint, payload, timeout = 1, _signal, options) =>
            withTrajectoryRpcSlot(endpoint, timeout, async (_timeout, consumeBytes) => {
                const offset = Number(payload?.stepOffset);
                const expectedBytes = (total - offset) * 60;
                const cap = options?.maxResponseBytes ?? expectedBytes;
                expect(consumeBytes?.(Math.min(expectedBytes, cap - 1))).toBe(true);
                if (expectedBytes > cap) { throw new Error(`RPC response exceeded ${cap} bytes`); }
                return { steps: userSteps(offset, total) };
            }));

        const poll = () => withTrajectoryPollBudget({
            maxRequests: 1, maxPages: 1, maxBytes: 100, maxConcurrency: 1, maxElapsedMs: 1000,
        }, () => tracker.processTrajectories(ls, trajectory(total)));
        expect(await poll()).toBe(false);
        expect(await poll()).toBe(false);
        expect(await poll()).toBe(true);
        expect(rpc.mock.calls.map(([, , body]) => body?.stepOffset)).toEqual([2782, 2792, 2801]);
        expect(tracker.getSummary().recentSteps.at(-1)).toMatchObject({ stepIndex: 2801 });
    });

    it('makes forward progress on short legacy pages with one request per poll', async () => {
        const tracker = new ActivityTracker();
        rpc.mockImplementation(async (_ls, endpoint, payload, timeout = 1) =>
            withTrajectoryRpcSlot(endpoint, timeout, async () => {
                const offset = Number(payload?.startIndex);
                return { steps: userSteps(offset, Math.min(offset + 4, 12)) };
            }));

        const poll = () => withTrajectoryPollBudget({
            maxRequests: 1, maxPages: 1, maxBytes: 100, maxConcurrency: 1, maxElapsedMs: 1000,
        }, () => tracker.processTrajectories(ls, trajectory(12)));
        expect(await poll()).toBe(true);
        expect(await poll()).toBe(true);
        expect(await poll()).toBe(true);
        expect(rpc.mock.calls.map(([, , body]) => body?.startIndex)).toEqual([0, 4, 8]);
        expect(tracker.getSummary().recentSteps.map(event => event.stepIndex)).toEqual(userSteps(0, 12).map((_, index) => index));
    });

    it('retries when all warm-up reads were deferred and orders restored activity across conversations', async () => {
        const tracker = new ActivityTracker({ maxRecentSteps: 10 });
        const first = { ...trajectory(8)[0], cascadeId: 'first' };
        const second = { ...trajectory(8)[0], cascadeId: 'second' };
        rpc.mockRejectedValue(new Error('Trajectory poll byte budget exhausted'));
        expect(await tracker.processTrajectories(ls, [first, second])).toBe(false);
        expect(rpc).toHaveBeenCalledTimes(2);
        expect(tracker.getSummary().recentSteps).toHaveLength(0);

        rpc.mockImplementation(async (_ls, _endpoint, payload) => {
            const oldest = payload?.cascadeId === first.cascadeId ? 8 : 0;
            return { steps: userSteps(oldest, oldest + 8) };
        });
        expect(await tracker.processTrajectories(ls, [first, second])).toBe(true);
        const directory = mkdtempSync(join(tmpdir(), 'acm-activity-window-'));
        try {
            const file = join(directory, 'activity-v1.json');
            writeFileSync(file, JSON.stringify(tracker.serialize()), { mode: 0o600 });
            const prompts = userSteps(0, 16).map(step => step.userInput.items[0].text);
            const live = tracker.getSummary().recentSteps;
            expect(live.map(event => event.fullUserInput)).toEqual(prompts);
            expect(live.map(event => event.userInput)).toEqual(prompts);
            const bytes = readFileSync(file, 'utf8');
            expect(bytes).not.toContain('Prompt ');
            const saved = JSON.parse(bytes);
            expect(saved.version).toBe(1);
            const restored = ActivityTracker.restore(saved).getSummary().recentSteps;
            const expected = userSteps(6, 16).map((step, offset) => {
                const index = offset + 6;
                const id = index < 8 ? second.cascadeId : first.cascadeId;
                return [id, index % 8, 'step', buildRawStepFingerprint(step, id)];
            });
            expect(restored.map(event => [event.cascadeId, event.stepIndex, event.source, event.stepFingerprint])).toEqual(expected);
        } finally { rmSync(directory, { recursive: true, force: true }); }
    });
});

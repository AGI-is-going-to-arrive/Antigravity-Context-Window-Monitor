import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { ActivityTracker } from '../src/activity/tracker';
import { StepType } from '../src/constants';
import {
    DEFAULT_SWARM_POLL_BUDGET,
    withTrajectoryPollBudget,
    withTrajectoryRequestShare,
} from '../src/core/swarm-registry';
import { GMTracker } from '../src/gm/tracker';
import { destroyRpcAgents } from '../src/rpc-client';
import { getContextUsage } from '../src/tracker';
import { makeMockLS, makeTrajectory } from './helpers/host-sync';

describe('long conversation polling (#103)', () => {
    it.each([
        { name: 'activity', runActivity: true, runGM: false },
        { name: 'GM', runActivity: false, runGM: true },
        { name: 'activity and GM', runActivity: true, runGM: true },
        { name: 'unrecoverable activity and GM', runActivity: true, runGM: true, noActivityTail: true },
    ])('keeps the next live reading after oversized $name requests', async ({ runActivity, runGM, noActivityTail }) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const budget = { ...DEFAULT_SWARM_POLL_BUDGET, maxBytes: 256 * 1024 };
        const padding = 'x'.repeat(budget.maxBytes + 1);
        const activity = new ActivityTracker();
        const gm = new GMTracker();
        const trajectory = makeTrajectory('large-active');
        let readingActivity = false;
        let firstPages = 0;
        let activityFirstPages = 0;
        let activityReads = 0;
        let initialAttempts = 0;
        let lightweightReads = 0;
        let fullReads = 0;
        const server = http.createServer((req, res) => {
            const chunks: Buffer[] = [];
            req.on('data', chunk => chunks.push(chunk));
            req.on('end', () => {
                const { stepCount, requestedModel: model } = trajectory;
                const usage = { inputTokens: 1000, outputTokens: stepCount };
                res.setHeader('Content-Type', 'application/json');
                if (req.url?.endsWith('/GetCascadeTrajectoryGeneratorMetadata')) {
                    lightweightReads++;
                    res.end(JSON.stringify({
                        generatorMetadata: [{ stepIndices: [stepCount - 1], chatModel: { model, usage } }],
                    }));
                } else if (req.url?.endsWith('/GetCascadeTrajectory')) {
                    fullReads++;
                    res.end(JSON.stringify({ trajectory: { padding } }));
                } else if (req.url?.endsWith('/GetCascadeTrajectorySteps')) {
                    // The hub ignores endIndex. A single huge early result breaks
                    // both page zero and the independent activity warm-up read.
                    const { stepOffset } = JSON.parse(Buffer.concat(chunks).toString()) as { stepOffset: number };
                    if (readingActivity) { activityReads++; }
                    if (stepOffset === 0) {
                        if (readingActivity) { activityFirstPages++; } else { firstPages++; }
                    }
                    if (readingActivity && noActivityTail) {
                        res.end(JSON.stringify({ steps: [{ stepIndex: stepOffset, padding }] }));
                        return;
                    }
                    const steps = Array.from({ length: stepCount - stepOffset }, (_, i) => {
                        const stepIndex = stepOffset + i;
                        if (stepIndex === 0) { return { stepIndex, padding }; }
                        if (stepIndex !== stepCount - 1) { return { stepIndex }; }
                        return {
                            stepIndex, type: StepType.PLANNER_RESPONSE,
                            plannerResponse: { response: 'done' },
                            metadata: {
                                createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, stepIndex)).toISOString(),
                                generatorModel: model, modelUsage: { model, ...usage },
                            },
                        };
                    });
                    res.end(JSON.stringify({ steps }));
                } else {
                    res.writeHead(404).end();
                }
            });
        });
        try {
            await new Promise<void>((resolve, reject) => {
                server.once('error', reject);
                server.listen(0, '127.0.0.1', resolve);
            });
            const ls = { ...makeMockLS(), port: (server.address() as AddressInfo).port };
            for (const [tick, stepCount] of [350, 351, 352].entries()) {
                trajectory.stepCount = stepCount;
                await withTrajectoryPollBudget(budget, async () => {
                    const usage = await getContextUsage(ls, trajectory);
                    expect(usage, 'live context at step count ' + stepCount).toMatchObject({
                        hasGaps: true, suffixRecovered: true, contextUsed: 1000 + stepCount,
                    });
                    expect(firstPages).toBe(1);
                    // Match both hosts' ordering and the activity phase's share of the poll.
                    if (runActivity) {
                        readingActivity = true;
                        await withTrajectoryRequestShare(() => activity.processTrajectories(ls, [trajectory]));
                        readingActivity = false;
                        expect(activityFirstPages).toBe(1);
                        if (noActivityTail) {
                            if (tick === 0) { initialAttempts = activityReads; }
                            expect(activityReads).toBe(initialAttempts);
                        } else {
                            expect(activity.serialize().trajectoryBaselines[trajectory.cascadeId].processedIndex).toBe(stepCount);
                        }
                    }
                    if (runGM) {
                        await gm.fetchAll(ls, [{ ...trajectory, title: trajectory.summary }], trajectory.cascadeId);
                        expect(lightweightReads).toBe(tick + 1);
                        // The first oversized full-trajectory read must back off on its own.
                        expect(fullReads).toBe(1);
                    }
                });
            }
        } finally {
            warn.mockRestore();
            destroyRpcAgents();
            server.closeAllConnections();
            await new Promise<void>(resolve => server.close(() => resolve()));
        }
    });
});

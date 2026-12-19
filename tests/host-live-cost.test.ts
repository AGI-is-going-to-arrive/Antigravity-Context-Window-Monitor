import { expect, it } from 'vitest';
import { liveCosts, sessionCosts } from '../src/core/live-cost';
import { buildSummaryFromConversations } from '../src/gm-tracker';
import { makeGMCall } from './helpers/factories';

it('scopes live session costs to one conversation and reevaluates rates for each call date and price edit', () => {
    const calls = ['2026-12-17T23:59:59Z', '2026-12-18T00:00:00Z'].map((createdAt, i) => makeGMCall({
        executionId: 'e' + i, model: 'MODEL_PLACEHOLDER_M558', responseModel: 'gemini-4-helium',
        modelDisplay: 'Gemini 4 Helium (Low)', inputTokens: 1_000_000, outputTokens: 0, thinkingTokens: 0,
        responseTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, createdAt,
    }));
    const summary = buildSummaryFromConversations([{
        cascadeId: 'main', title: '', calls, totalSteps: 2, coveredSteps: 2, coverageRate: 1, checkpointSummaries: [],
    }], calls[1].createdAt);
    expect(liveCosts(undefined, summary, 'other', {}, 'mapped')).toMatchObject({ sessionCostUsd: 0, sessionHasUnpriced: false });
    expect(liveCosts(undefined, summary, 'main', {}, 'mapped')).toMatchObject({ sessionCostUsd: 1.5, sessionHasUnpriced: true });
    const custom = { [calls[0].model]: { input: 7, output: 1, thinking: 1, cacheRead: 1, cacheWrite: 1 } };
    expect(sessionCosts(calls, custom, 'strict')).toEqual({ sessionCostUsd: 14, sessionHasUnpriced: false });
    expect(sessionCosts(calls, {}, 'mapped').sessionCostUsd).toBe(1.5);
});

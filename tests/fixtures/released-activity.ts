import type { ActivityTrackerState } from '../../src/activity';
import { CascadeStatus, StepType } from '../../src/constants';

export const cascadeId = '4cf38c6a-20ce-4c92-a5b5-852dc36873bc';
export const generatorModel = 'MODEL_PLACEHOLDER_M419';
export const model = 'Gemini 4 Argon (Low)';
export const timestamp = (index: number) => `2026-11-29T13:20:0${index}.000Z`;

// Wire snapshots from the released trackers, built offline with mocked GetCascadeTrajectorySteps.
// v1.18.5 warmed up on [checkpoint] and then observed a live error. v2.0.1 warmed up on
// [planner, checkpoint]. Neither received GM. Keep these independent of today's serializer.
export function releasedState(version: '1.18.5' | '2.0.1' = '1.18.5'): ActivityTrackerState {
    const errors = version === '1.18.5' ? 1 : 0;
    const reasoning = 1 - errors;
    const firstSeenAt = timestamp(errors);
    const base = { cascadeId, model, source: 'step', modelBasis: 'step', durationMs: 0 } as const;
    const event = errors ? {
        ...base, timestamp: timestamp(2), stepIndex: 1, icon: '❌', category: 'system', detail: 'error',
    } as const : {
        ...base, timestamp: timestamp(0), stepIndex: 0, icon: '🧠', category: 'reasoning', detail: '',
        stepFingerprint: `${cascadeId}|${StepType.PLANNER_RESPONSE}|${timestamp(0)}`,
        activityPreDigest: '6a0b50fb31c0caf23a733458915b93ae0016e17ba1c131aaa647a2efb9e87539',
        activityPreAlias: '3b531420a8c66e60bc2c3aa044622ab8528c240979ce5586aa14d4b45f3331da',
    } as const;
    return {
        version: 1, warmedUp: true, archives: [],
        trajectoryBaselines: { [cascadeId]: {
            stepCount: 2, processedIndex: 2, lastStatus: CascadeStatus.RUNNING,
            dominantModel: model, requestedModel: model, generatorModel: model,
        } },
        summary: {
            totalUserInputs: 0, totalReasoning: reasoning, totalToolCalls: 0, totalErrors: errors,
            totalCheckpoints: 1, totalInputTokens: 75, totalOutputTokens: 5, totalToolReturnTokens: 0, estSteps: 0,
            modelStats: { [model]: {
                modelName: model, userInputs: 0, reasoning, toolCalls: 0, errors, checkpoints: 1,
                totalSteps: 2, thinkingTimeMs: reasoning * 1000, toolTimeMs: 0, inputTokens: 75,
                outputTokens: 5, toolReturnTokens: 0, estSteps: 0, toolBreakdown: {}, firstSeenAt,
            } },
            globalToolStats: {}, recentSteps: [event], sessionStartTime: firstSeenAt, subAgentTokens: [],
            checkpointHistory: [{ timestamp: '', inputTokens: 75, outputTokens: 5, compressed: false }],
            conversationBreakdown: [{ id: cascadeId.slice(0, 8), steps: 2, inputTokens: 75, outputTokens: 5 }],
            ...(reasoning ? { gmCoverageRate: 0 } : {}),
        },
    };
}

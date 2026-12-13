import { join } from 'node:path';
import { expect, it } from 'vitest';
import { serializeBoundedOverlayEnvelope } from '../src/app/cdp-injector';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { buildSummaryFromConversations, parseGMEntry } from '../src/gm-tracker';
import { createTempDirTracker } from './helpers/factories';

it('keeps the latest, average and peak CDP speeds on the selected basis through mode and sample changes', async () => {
    const temporary = createTempDirTracker();
    const directory = temporary.make('acm-overlay-speed-');
    const model = 'MODEL_PLACEHOLDER_M37';
    const timestamp = new Date().toISOString();
    const trajectory = {
        cascadeId: 'main', trajectoryId: 'revision', summary: 'Fixture', stepCount: 6, status: 'CASCADE_RUN_STATUS_IDLE',
        lastModifiedTime: timestamp, createdTime: timestamp, lastUserInputTime: timestamp, lastUserInputStepIndex: 0,
        requestedModel: model, generatorModel: model, workspaceUris: ['file:///fixture'], repositoryName: '',
        gitOriginUrl: '', gitRootUri: '', branchName: '',
    };
    const call = (executionId: string, outputTokens: number, ttftSeconds: number) => parseGMEntry({
        executionId, stepIndices: [1], chatModel: {
            model, responseModel: 'gemini-3.1-pro-high', timeToFirstToken: `${ttftSeconds}s`, streamingDuration: '10s',
            usage: { inputTokens: 4000, outputTokens }, chatStartMetadata: { createdAt: timestamp },
        },
    });
    const measured = call('measured', 2000, 10);
    const missing = call('missing', 3000, 0);
    let calls = [measured];
    const runtime = createSidecarRuntimeProvider({
        statePath: join(directory, 'state-v1.json'), autoStart: false, disableCliScan: true,
        enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false, initialWorkspaceUris: trajectory.workspaceUris,
        deps: {
            homedir: () => directory, discoverLS: async () => ({ pid: 1, port: 1, csrfToken: 'fixture', useTls: false }),
            fetchFullUserStatus: async () => ({ configs: [], userInfo: null }), getAllTrajectories: async () => [trajectory],
            getContextUsage: async () => ({ ...trajectory, title: trajectory.summary, model, modelDisplayName: 'Gemini',
                contextUsed: 6000, contextLimit: 200000, usagePercent: 3, totalOutputTokens: 2000, totalToolCallOutputTokens: 0,
                isEstimated: false, lastModelUsage: null, estimatedDeltaSinceCheckpoint: 0, imageGenStepCount: 0,
                compressionDetected: false, checkpointCompressionDrop: 0, checkpointModel: '', hasGaps: false }),
            fetchTrajectoryGeneratorMetadata: async () => [], fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
            fetchOrchestratorSettings: async () => null, fetchUserQuotaSummary: async () => null,
            fetchAvailableModels: async () => null, processActivity: async () => false,
            fetchGM: async () => buildSummaryFromConversations([{
                cascadeId: 'main', title: 'Fixture', totalSteps: 6, calls, coveredSteps: 1, coverageRate: 1 / 6, checkpointSummaries: [],
            }], timestamp),
        },
    });
    try {
        await runtime.pollNow(true);
        expect(runtime.buildOverlayPayload()).toMatchObject({ speedMode: 'decode', outputSpeedTps: 200, avgOutputSpeedTps: 200, peakOutputSpeedTps: 200 });
        await runtime.handleAction({ command: 'setAppSetting', key: 'speedMetricMode', value: 'e2e' });
        expect(serializeBoundedOverlayEnvelope(runtime.buildOverlayPayload())).toMatchObject({
            speedMode: 'e2e', speedSampleScope: 'latest_call', outputSpeedTps: 100, avgOutputSpeedTps: 100, peakOutputSpeedTps: 100,
        });
        calls = [missing];
        await runtime.pollNow(true);
        expect(runtime.buildOverlayPayload()).toMatchObject({
            speedSampleScope: 'none', outputSpeedTps: null, avgOutputSpeedTps: null, peakOutputSpeedTps: null,
        });
        calls = [call('compaction-1', 6000, 10), measured, call('slow', 1000, 10), missing];
        await runtime.pollNow(true);
        expect(serializeBoundedOverlayEnvelope(runtime.buildOverlayPayload())).toMatchObject({
            speedMode: 'e2e', speedSampleScope: 'conversation_weighted', outputSpeedTps: 75, avgOutputSpeedTps: 75, peakOutputSpeedTps: 100,
        });
    } finally {
        await runtime.dispose();
        temporary.cleanup();
    }
});

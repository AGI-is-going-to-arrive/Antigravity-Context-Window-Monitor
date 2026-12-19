import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { buildSummaryFromConversations } from '../../src/gm/summary';
import { makeGMCall, makeUserStatusInfo } from './factories';
import { CascadeStatus } from '../../src/constants';
import type { LSInfo } from '../../src/discovery';
import type { FullUserStatus, ModelConfig } from '../../src/models';
import type { ContextUsage, TrajectorySummary } from '../../src/tracker';

export function makeTmpDir(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'acm-v1176-sync-'));
}

export function makeMockLS(): LSInfo {
    return {
        pid: 9191,
        port: 62919,
        csrfToken: 'mock-token',
        useTls: false,
        hostname: '127.0.0.1',
        surface: 'app',
        source: 'hub-file',
    };
}

function makeMockConfigs(): ModelConfig[] {
    return [
        {
            model: 'MODEL_PLACEHOLDER_M535',
            label: 'Gemini 4 Neon (Extra High)',
            supportsImages: true,
            quotaInfo: {
                remainingFraction: 0.55,
                resetTime: new Date(Date.now() + 2 * 3_600_000).toISOString(),
            },
            allowedTiers: ['pro'],
            mimeTypeCount: 2,
            isRecommended: true,
            supportedMimeTypes: ['image/png'],
        },
        {
            model: 'MODEL_PLACEHOLDER_M401',
            label: 'Claude Opus 5.5 (Medium)',
            supportsImages: true,
            quotaInfo: {
                remainingFraction: 0.30,
                resetTime: new Date(Date.now() + 3 * 3_600_000).toISOString(),
            },
            allowedTiers: ['pro'],
            mimeTypeCount: 2,
            isRecommended: false,
            supportedMimeTypes: ['image/png'],
        },
    ];
}

export function makeMockUserStatus(): FullUserStatus {
    return {
        configs: makeMockConfigs(),
        userInfo: makeUserStatusInfo({
            name: 'Alice Dev',
            email: 'alice@example.com',
            planName: 'Google AI Pro',
            userTierId: 'tier-pro',
            userTierName: 'Pro',
            userTierDescription: 'Pro',
            availableCredits: [{ creditType: 'GOOGLE_ONE_AI', creditAmount: 1200, minimumCreditAmountForUsage: 1 }],
        }),
    };
}

export function makeTrajectory(cascadeId = 'conv-v1176-001'): TrajectorySummary {
    return {
        cascadeId,
        trajectoryId: 'traj-v1176-001',
        summary: 'Verify v1.17.6 Dual-Surface Runtime Bridge',
        stepCount: 8,
        status: CascadeStatus.RUNNING,
        lastModifiedTime: '2026-11-22T20:00:00.000Z',
        createdTime: '2026-11-22T19:00:00.000Z',
        requestedModel: 'MODEL_PLACEHOLDER_M535',
        generatorModel: 'MODEL_PLACEHOLDER_M535',
        workspaceUris: ['file:///tmp/workspace-v1176'],
        lastUserInputTime: '2026-11-22T19:59:00.000Z',
        lastUserInputStepIndex: 7,
        repositoryName: 'antigravity',
        gitOriginUrl: '',
        branchName: 'main',
        gitRootUri: 'file:///tmp/workspace-v1176',
    };
}

export function makeUsage(traj: TrajectorySummary): ContextUsage {
    return {
        tokenUsageSource: 'planner',
        cascadeId: traj.cascadeId,
        title: traj.summary,
        model: traj.requestedModel || 'MODEL_PLACEHOLDER_M535',
        modelDisplayName: 'Gemini 4 Neon (Extra High)',
        contextUsed: 180_000,
        totalOutputTokens: 3_200,
        totalToolCallOutputTokens: 8_000,
        contextLimit: 256_000,
        usagePercent: 70.3,
        stepCount: traj.stepCount,
        lastModifiedTime: traj.lastModifiedTime,
        status: traj.status,
        isEstimated: false,
        lastModelUsage: null,
        checkpointModel: '',
        estimatedDeltaSinceCheckpoint: 0,
        imageGenStepCount: 0,
        imageGenerationModels: [],
        imageGenerationIncomplete: false,
        imageWorkflow: { directStepCount: 0, directModels: [], linkedCascadeIds: [] },
        compressionDetected: false,
        checkpointCompressionDrop: 0,
        hasGaps: false,
        createdTime: traj.createdTime,
        lastUserInputTime: traj.lastUserInputTime,
        lastUserInputStepIndex: traj.lastUserInputStepIndex,
        repositoryName: traj.repositoryName,
        gitOriginUrl: traj.gitOriginUrl,
        branchName: traj.branchName,
        gitRootUri: traj.gitRootUri,
    };
}

export function makeGeminiProUsage(traj: TrajectorySummary, overrides: Partial<ContextUsage>): ContextUsage {
    return {
        ...makeUsage(traj),
        model: traj.requestedModel || 'MODEL_PLACEHOLDER_M37',
        modelDisplayName: 'Gemini 3.1 Pro (High)',
        ...overrides,
    };
}

export function privateTranscript(cascadeId: string, rulesText: string, summaryText: string) {
    const checkpointSummaries = [{ stepIndex: 1, checkpointNumber: 1, tokens: 40, fullText: summaryText }];
    const systemContextItems = [{ type: 'user_rules' as const, stepIndex: 0, label: 'Rule', tokens: 50, fullText: rulesText }];
    const call = makeGMCall({
        executionId: 'e1', stepIndices: [1], startStepIndex: 1, createdAt: '2026-11-28T00:00:00Z',
        checkpointSummaries, systemContextItems,
    });
    const summary = buildSummaryFromConversations([{
        cascadeId, title: 'Private session', totalSteps: 2, coveredSteps: 1, coverageRate: 0.5,
        calls: [call], systemContextItems, checkpointSummaries,
    }], call.createdAt);
    if (!summary) { throw new Error('Expected a transcript with a checkpoint'); }
    return summary;
}

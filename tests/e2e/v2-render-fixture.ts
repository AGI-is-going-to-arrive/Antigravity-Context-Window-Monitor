/**
 * Offline v2 Dashboard Browser E2E Render Fixture (`tests/e2e/v2-render-fixture.ts`).
 *
 * Renders the full Antigravity Context Monitor v2.0 dashboard HTML in both `en` and `zh`
 * with realistic multi-model telemetry covering:
 *   - 7 Primary Tabs (`Overview · Requests · Sessions · Context · Usage & Cost · Quotas · Settings`) + `ⓘ About`
 *   - 3 Persistent Drawers (5-stage Request Waterfall, Session Turn-k, Context `ctxtext` inspector)
 *   - 8-State SANROK Editorial Theme System (`paper` · `ink` · `light` · `dark` × High Contrast & 12 SVG `<pattern>`s)
 *   - `360×800` narrow `AUX_PANE` responsive layout
 *   - Gemini 4 Carbon (`M37`), Gemini 4 Neon (`M26`), Claude Opus 5.5, and Nano Banana 3
 *     (`MODEL_PLACEHOLDER_M470` / `gemini-nano-banana-3`, `131,072` / `65,536`) ordered ahead of `M21`
 */

import { parseContextBreakdown } from '../../src/context-breakdown';
import { DailyStore } from '../../src/daily-store';
import { setLanguageInMemory } from '../../src/i18n-core';
import { setAvailableImageModelIds } from '../../src/models';
import { PricingStore } from '../../src/pricing-store';
import { buildMonitorDocumentHtml } from '../../src/webview-document';

const lang = process.argv[2];
if (lang !== 'en' && lang !== 'zh') {
    throw new Error(`Unknown fixture language: ${String(lang)}`);
}

setLanguageInMemory(lang);
// Pass M21 BEFORE M470 so getAvailableImageModelSpecs() proves catalog ordering puts M470 ahead of M21!
setAvailableImageModelIds(['MODEL_PLACEHOLDER_M21', 'MODEL_PLACEHOLDER_M470']);

const nowMs = Date.now();
const isoNow = new Date(nowMs).toISOString();
const reset5hIso = new Date(nowMs + 3 * 3600_000).toISOString();
const reset7dIso = new Date(nowMs + 4 * 86400_000).toISOString();

// Put M21 BEFORE M470 in input array so UI catalog sort order proves M470 renders ahead of M21!
const modelConfigs = [
    {
        label: 'Gemini 4 Carbon (High)',
        model: 'MODEL_PLACEHOLDER_M427',
        modelId: 'gemini-4-carbon-high',
        supportsImages: true,
        isRecommended: true,
        supportedMimeTypes: ['text/plain', 'image/png', 'image/svg+xml', 'video/audio/s16le'],
        mimeTypeCount: 4,
        tagTitle: 'Active',
        tagDescription: '',
        quotaInfo: {
            remainingFraction: 0.76,
            resetTime: reset5hIso,
        },
    },
    {
        label: 'Gemini 4 Neon (High)',
        model: 'MODEL_PLACEHOLDER_M532',
        modelId: 'gemini-4-neon-high',
        supportsImages: true,
        isRecommended: true,
        supportedMimeTypes: ['text/plain', 'image/png', 'image/webp'],
        mimeTypeCount: 3,
        tagTitle: 'Fast',
        tagDescription: '',
        quotaInfo: {
            remainingFraction: 0.84,
            resetTime: reset5hIso,
        },
    },
    {
        label: 'Claude Opus 5.5 (High)',
        model: 'MODEL_PLACEHOLDER_M402',
        modelId: 'claude-opus-5-5-high',
        supportsImages: true,
        isRecommended: false,
        supportedMimeTypes: ['text/plain', 'image/png'],
        mimeTypeCount: 2,
        tagTitle: 'Reasoning',
        tagDescription: '',
        quotaInfo: {
            remainingFraction: 0.64,
            resetTime: reset7dIso,
        },
    },
    {
        label: 'Gemini 3.1 Flash Image',
        model: 'MODEL_PLACEHOLDER_M21',
        modelId: 'gemini-3.1-flash-image',
        supportsImages: true,
        isRecommended: false,
        supportedMimeTypes: ['image/png', 'image/jpeg'],
        mimeTypeCount: 2,
        tagTitle: 'Image',
        tagDescription: '',
        quotaInfo: {
            remainingFraction: 0.88,
            resetTime: reset5hIso,
        },
    },
    {
        label: 'Nano Banana 3',
        model: 'MODEL_PLACEHOLDER_M470',
        modelId: 'gemini-nano-banana-3',
        supportsImages: true,
        isRecommended: false,
        supportedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
        mimeTypeCount: 4,
        tagTitle: 'Image',
        tagDescription: '',
        quotaInfo: {
            remainingFraction: 0.92,
            resetTime: reset5hIso,
        },
    },
];

const activeUsage = {
    cascadeId: 'conv-root-v2-e2e',
    title: 'v2 SANROK Dashboard Verification',
    model: 'MODEL_PLACEHOLDER_M427',
    modelDisplayName: 'Gemini 4 Carbon (High)',
    contextUsed: 184_320,
    contextLimit: 1_048_576,
    compactionLimit: 524_288,
    contextTokensUsed: 184_320,
    totalOutputTokens: 18_400,
    totalToolCallOutputTokens: 42_000,
    stepCount: 24,
    lastModifiedTime: isoNow,
    status: 'CASCADE_RUN_STATUS_IDLE',
    isEstimated: false,
    lastModelUsage: {
        model: 'MODEL_PLACEHOLDER_M37',
        inputTokens: 28_320,
        outputTokens: 2_400,
        responseOutputTokens: 1_600,
        thinkingOutputTokens: 800,
        cacheReadTokens: 156_000,
    },
    imageGenStepCount: 2,
};

const bananaUsage = {
    cascadeId: 'conv-banana-m470',
    title: 'Nano Banana 3 Visual Asset Generation',
    model: 'MODEL_PLACEHOLDER_M470',
    modelDisplayName: 'Nano Banana 3',
    contextUsed: 32_768,
    contextLimit: 131_072,
    compactionLimit: 131_072,
    contextTokensUsed: 32_768,
    totalOutputTokens: 8_192,
    totalToolCallOutputTokens: 4_096,
    stepCount: 6,
    lastModifiedTime: isoNow,
    status: 'CASCADE_RUN_STATUS_IDLE',
    isEstimated: false,
    lastModelUsage: {
        model: 'MODEL_PLACEHOLDER_M470',
        inputTokens: 24_576,
        outputTokens: 8_192,
        responseOutputTokens: 8_192,
        thinkingOutputTokens: 0,
        cacheReadTokens: 8_192,
    },
    imageGenStepCount: 3,
};

const contextBreakdown = parseContextBreakdown({
    model: 'MODEL_PLACEHOLDER_M37',
    modelDisplayName: 'Gemini 4 Carbon (High)',
    currentStepCount: 24,
    generatorMetadata: [
        {
            stepIndices: [22, 23],
            chatModel: {
                model: 'MODEL_PLACEHOLDER_M37',
                usage: {
                    inputTokens: 28_320,
                    outputTokens: 2_400,
                    thinkingOutputTokens: 800,
                    cacheReadTokens: 156_000,
                },
            },
            promptSections: [
                { title: 'System Instructions', tokenCount: 18_400 },
                { title: 'AGENTS.md & User Global Rules', tokenCount: 22_600 },
                { title: 'MCP Server Tool Schemas (mcp_config.json)', tokenCount: 19_200 },
                { title: 'Swarm Worker Briefs & Subagent Outputs', tokenCount: 16_800 },
                { title: 'User Prompts & Conversation History', tokenCount: 24_120 },
                { title: 'Assistant Reasoning & Thinking Blocks', tokenCount: 21_200 },
                { title: 'Tool Execution Results (read_file, vitest)', tokenCount: 54_000 },
                { title: 'Attached Architecture Screenshots', tokenCount: 8_000 },
            ],
        },
    ],
    steps: [],
});

const gmConversations = [
    {
        cascadeId: 'conv-root-v2-e2e',
        title: 'v2 SANROK Dashboard Verification',
        totalCalls: 3,
        totalInputTokens: 94_896,
        totalOutputTokens: 13_792,
        totalThinkingTokens: 2_000,
        totalCacheReadTokens: 256_192,
        totalCacheCreationTokens: 12_000,
        totalCredits: 0,
        latestContextTokens: 184_320,
        calls: [
            {
                callIndex: 0,
                executionId: 'exec-carbon-1',
                stepIndices: [1, 2],
                model: 'MODEL_PLACEHOLDER_M37',
                modelDisplay: 'Gemini 4 Carbon (High)',
                modelAccuracy: 'exact' as const,
                inputTokens: 28_320,
                outputTokens: 2_400,
                responseTokens: 1_600,
                thinkingTokens: 800,
                cacheReadTokens: 156_000,
                cacheCreationTokens: 0,
                contextTokensUsed: 184_320,
                credits: 0,
                ttftSeconds: 0.85,
                streamingSeconds: 6.4,
                createdAt: new Date(nowMs - 95_000).toISOString(),
                responseModel: 'gemini-4-carbon',
                apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
                completionConfig: null,
                hasSectionLabels: true,
                promptSectionTitles: ['System Instructions', 'Tool Execution Results'],
                retries: 0,
                errorMessage: '',
                retryErrors: [],
                stopReason: 'STOP_REASON_END_TURN',
                toolCallCount: 3,
                toolNames: ['read_file', 'edit_file'],
            },
            {
                callIndex: 1,
                executionId: 'exec-claude-1',
                stepIndices: [8, 9],
                model: 'MODEL_PLACEHOLDER_M35',
                modelDisplay: 'Claude Opus 5.5 (Thinking)',
                modelAccuracy: 'exact' as const,
                inputTokens: 42_000,
                outputTokens: 3_200,
                responseTokens: 2_000,
                thinkingTokens: 1_200,
                cacheReadTokens: 92_000,
                cacheCreationTokens: 12_000,
                contextTokensUsed: 146_000,
                credits: 0,
                ttftSeconds: 1.12,
                streamingSeconds: 5.8,
                createdAt: new Date(nowMs - 45_000).toISOString(),
                responseModel: 'claude-opus-5-5-thinking',
                apiProvider: 'API_PROVIDER_ANTHROPIC',
                completionConfig: null,
                hasSectionLabels: false,
                promptSectionTitles: [],
                retries: 0,
                errorMessage: '',
                retryErrors: [],
                stopReason: 'STOP_REASON_END_TURN',
                toolCallCount: 2,
                toolNames: ['run_command'],
            },
            {
                callIndex: 2,
                executionId: 'exec-banana-1',
                stepIndices: [14],
                model: 'MODEL_PLACEHOLDER_M470',
                modelDisplay: 'Nano Banana 3',
                modelAccuracy: 'exact' as const,
                inputTokens: 24_576,
                outputTokens: 8_192,
                responseTokens: 8_192,
                thinkingTokens: 0,
                cacheReadTokens: 8_192,
                cacheCreationTokens: 0,
                contextTokensUsed: 32_768,
                credits: 0,
                ttftSeconds: 0.42,
                streamingSeconds: 3.1,
                createdAt: new Date(nowMs - 15_000).toISOString(),
                responseModel: 'gemini-nano-banana-3',
                apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
                completionConfig: null,
                hasSectionLabels: false,
                promptSectionTitles: [],
                retries: 0,
                errorMessage: '',
                retryErrors: [],
                stopReason: 'STOP_REASON_END_TURN',
                toolCallCount: 1,
                toolNames: ['generate_image'],
            },
        ],
        checkpointSummaries: [],
        systemContextItems: [],
        promptStartingStepIndex: 0,
        coveredThroughStepCount: 24,
    },
];

const gmSummary = {
    conversations: gmConversations,
    totalCalls: 3,
    totalStepsCovered: 24,
    totalInputTokens: 94_896,
    totalOutputTokens: 13_792,
    totalThinkingTokens: 2_000,
    totalCacheReadTokens: 256_192,
    totalCacheCreationTokens: 12_000,
    totalCredits: 0,
    totalRetries: 0,
    retryErrorCodes: {},
    modelBreakdown: {
        'Gemini 4 Carbon (High)': {
            modelId: 'MODEL_PLACEHOLDER_M37',
            responseModel: 'gemini-4-carbon',
            apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
            callCount: 1,
            stepsCovered: 12,
            totalInputTokens: 28_320,
            totalOutputTokens: 2_400,
            totalThinkingTokens: 800,
            totalCacheReadTokens: 156_000,
            totalCacheCreationTokens: 0,
            totalCredits: 0,
            avgTTFT: 0.85,
            minTTFT: 0.85,
            maxTTFT: 0.85,
            avgStreaming: 6.4,
            cacheHitRate: 0.846,
            responseStyles: {},
            ExactCallCount: 1,
            exactCallCount: 1,
            placeholderOnlyCount: 0,
            promptSectionTitles: [],
            completionConfigs: [],
            hasThinking: true,
            totalStopReasons: { STOP_REASON_END_TURN: 1 },
            retryCount: 0,
            errorCount: 0,
            toolCallsTotal: 3,
        },
        'Claude Opus 5.5 (Thinking)': {
            modelId: 'MODEL_PLACEHOLDER_M35',
            responseModel: 'claude-opus-5-5-thinking',
            apiProvider: 'API_PROVIDER_ANTHROPIC',
            callCount: 1,
            stepsCovered: 6,
            totalInputTokens: 42_000,
            totalOutputTokens: 3_200,
            totalThinkingTokens: 1_200,
            totalCacheReadTokens: 92_000,
            totalCacheCreationTokens: 12_000,
            totalCredits: 0,
            avgTTFT: 1.12,
            minTTFT: 1.12,
            maxTTFT: 1.12,
            avgStreaming: 5.8,
            cacheHitRate: 0.63,
            responseStyles: {},
            ExactCallCount: 1,
            exactCallCount: 1,
            placeholderOnlyCount: 0,
            promptSectionTitles: [],
            completionConfigs: [],
            hasThinking: true,
            totalStopReasons: { STOP_REASON_END_TURN: 1 },
            retryCount: 0,
            errorCount: 0,
            toolCallsTotal: 2,
        },
        'Nano Banana 3': {
            modelId: 'MODEL_PLACEHOLDER_M470',
            responseModel: 'gemini-nano-banana-3',
            apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
            callCount: 1,
            stepsCovered: 6,
            totalInputTokens: 24_576,
            totalOutputTokens: 8_192,
            totalThinkingTokens: 0,
            totalCacheReadTokens: 8_192,
            totalCacheCreationTokens: 0,
            totalCredits: 0,
            avgTTFT: 0.42,
            minTTFT: 0.42,
            maxTTFT: 0.42,
            avgStreaming: 3.1,
            cacheHitRate: 0.25,
            responseStyles: {},
            ExactCallCount: 1,
            exactCallCount: 1,
            placeholderOnlyCount: 0,
            promptSectionTitles: [],
            completionConfigs: [],
            hasThinking: false,
            totalStopReasons: { STOP_REASON_END_TURN: 1 },
            retryCount: 0,
            errorCount: 0,
            toolCallsTotal: 1,
        },
    },
    stopReasonCounts: { STOP_REASON_END_TURN: 3 },
    toolCallCounts: { read_file: 2, edit_file: 1, run_command: 2, generate_image: 1 },
    fetchedAt: isoNow,
};

const memMap = new Map<string, unknown>();
const bucket = {
    get: <T>(k: string, fb: T): T => (memMap.has(k) ? (memMap.get(k) as T) : fb),
    update: async (k: string, v: unknown) => { memMap.set(k, v); },
};
const pricingStore = new PricingStore();
pricingStore.init(bucket);
const dailyStore = new DailyStore();
dailyStore.init(bucket);

const html = buildMonitorDocumentHtml({
    surface: 'app-sidecar',
    version: '2.0.0',
    languagePreference: lang,
    primaryCompactLang: lang,
    initialTab: 'overview',
    now: nowMs,
    backendStatus: 'connected',
    currentUsage: activeUsage as any,
    contextBreakdown,
    pricingStore,
    dailyStore,
    sessionCostUsd: 0.482,
    todayCostUsd: 3.84,
    allTrajectoryUsages: [activeUsage, bananaUsage] as any,
    allTrajectories: [
        { cascadeId: 'conv-root-v2-e2e', summary: 'v2 SANROK Dashboard Verification', stepCount: 24, lastModifiedTime: isoNow, status: 'CASCADE_RUN_STATUS_IDLE' },
        { cascadeId: 'conv-banana-m470', summary: 'Nano Banana 3 Visual Asset Generation', stepCount: 6, lastModifiedTime: isoNow, status: 'CASCADE_RUN_STATUS_IDLE' },
    ] as any,
    modelConfigs: modelConfigs as any,
    gmSummary: gmSummary as any,
    accountSnapshots: [],
    privacyMasked: true,
    extraHeadHtml: `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">`,
});

process.stdout.write(html);

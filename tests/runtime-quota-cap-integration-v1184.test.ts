/**
 * v1.18.4 End-to-End Runtime Integration Suite (`tests/runtime-quota-cap-integration-v1184.test.ts`)
 *
 * Verifies full Stage-2B runtime wiring across Antigravity App Sidecar & Antigravity IDE:
 * 1. App Sidecar (`src/app/sidecar-runtime.ts` & `src/app/sidecar-server.ts`):
 *    - `QuotaCapEstimator` restoration & 3-way reconciliation via `DurableState` (`state-v1.json`)
 *    - Multi-step call deduplication (`exec:<id>|step:<s>`), BYOK custom-model exclusion, & live pairing
 *    - `pinQuotaCapBaseline` / `unpinQuotaCapBaseline` & `setAppSetting` (`showQuotaValue`) over `POST /api/action`
 *    - `buildCdpOverlayPayload`, `renderHtml`, `getSnapshot`, and Native HUD projection with privacy masking
 *    - `createAgyUsageCliRunner`: zero spawns when LS returns `UserQuotaSummary`, low-frequency (`>=5m`)
 *      auto fallback ONLY when LS quota RPC is unavailable, multi-account scope isolation (`unverified_cli`),
 *      and manual `calibrateAgyUsage` (`10s` cooldown + bilingual glossary-compliant response).
 * 2. IDE Extension & WebView Panel (`src/extension.ts` & `src/webview-panel.ts`):
 *    - Shared `state-v1.json` bidirectional sync with App Sidecar (`reloadIfChanged` <-> `updateQuotaCapState`)
 *    - `MonitorPanel` webview messages: `pinQuotaCapBaseline`, `unpinQuotaCapBaseline`, `calibrateAgyUsage`,
 *      and `updateSetting` / `setAppSetting` (`showQuotaValue` & `statusBar.showQuotaValue`)
 *    - `StatusBarManager.setQuotaCapProjections` & `showQuotaValue` live text (`Q90%·~$...`) + tooltip budget.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

import { createSidecarRuntimeProvider, type SidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { isCommandAllowedForScope, startStandaloneServer, type StandaloneServerHandle } from '../src/app/sidecar-server';
import * as backendConnection from '../src/backend-connection';
import * as rpcClient from '../src/rpc-client';
import { CascadeStatus } from '../src/constants';
import {
    createAgyUsageCliRunner,
    UNVERIFIED_CLI_ACCOUNT_KEY,
    type AgyExecFileLike,
} from '../src/core/agy-usage-cli';
import { FALLBACK_APP_VERSION } from '../src/core/version';
import type { LSInfo } from '../src/discovery';
import { DurableState } from '../src/durable-state';
import {
    activate,
    deactivate,
    getIdeQuotaCapEstimator,
    getIdeQuotaCapSummary,
    getSharedAppSettings,
    setIdeAgyUsageRunnerForTesting,
    syncFromDurableStateIfChanged,
} from '../src/extension';
import type { GMCallEntry, GMSummary } from '../src/gm-tracker';
import type { FullUserStatus, ModelConfig, UserQuotaSummary } from '../src/models';
import * as trackerModule from '../src/tracker';
import type { ContextUsage, TrajectorySummary } from '../src/tracker';
import { showMonitorPanel } from '../src/webview-panel';

const FORBIDDEN_GLOSSARY_RE = /账户|令牌|额度/;

function makeTempDir(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'acm-rt-qcap-v1184-'));
}

function makeModelConfigs(geminiRemaining = 1.0, premiumRemaining = 1.0): ModelConfig[] {
    return [
        {
            label: 'Gemini 4 Neon (XHigh)',
            model: 'MODEL_PLACEHOLDER_M535',
            supportsImages: true,
            quotaInfo: {
                remainingFraction: geminiRemaining,
                resetTime: '2026-12-04T06:00:00Z',
            },
        },
        {
            label: 'Claude Opus 5.5 (High)',
            model: 'MODEL_PLACEHOLDER_M35',
            supportsImages: true,
            quotaInfo: {
                remainingFraction: premiumRemaining,
                resetTime: '2026-12-04T06:00:00Z',
            },
        },
    ];
}

function makeQuotaSummary(opts: {
    gemini5h: number;
    gemini7d: number;
    gemini5hReset?: string | null;
    gemini7dReset?: string | null;
    premium5h?: number;
    premium7d?: number;
}): UserQuotaSummary {
    const g5Reset = opts.gemini5hReset !== undefined
        ? opts.gemini5hReset
        : (opts.gemini5h === 1 ? null : '2026-12-04T06:00:00Z');
    const g7Reset = opts.gemini7dReset !== undefined
        ? opts.gemini7dReset
        : (opts.gemini7d === 1 ? null : '2026-12-10T00:00:00Z');
    const p5 = opts.premium5h ?? 1.0;
    const p7 = opts.premium7d ?? 1.0;
    const p5Reset = p5 === 1 ? null : '2026-12-04T06:00:00Z';
    const p7Reset = p7 === 1 ? null : '2026-12-10T00:00:00Z';
    return {
        groups: [
            {
                pool: 'gemini',
                displayName: 'Gemini Models',
                fiveHour: {
                    bucketId: 'gemini-5h',
                    displayName: 'Five Hour Limit Remaining',
                    window: '5h',
                    remainingFraction: opts.gemini5h,
                    resetTime: g5Reset,
                    resetAt: g5Reset ? Date.parse(g5Reset) : null,
                },
                weekly: {
                    bucketId: 'gemini-weekly',
                    displayName: 'Weekly Limit Remaining',
                    window: 'weekly',
                    remainingFraction: opts.gemini7d,
                    resetTime: g7Reset,
                    resetAt: g7Reset ? Date.parse(g7Reset) : null,
                },
            },
            {
                pool: 'premium',
                displayName: 'Claude and GPT models',
                fiveHour: {
                    bucketId: '3p-5h',
                    displayName: 'Five Hour Limit Remaining',
                    window: '5h',
                    remainingFraction: p5,
                    resetTime: p5Reset,
                    resetAt: p5Reset ? Date.parse(p5Reset) : null,
                },
                weekly: {
                    bucketId: '3p-weekly',
                    displayName: 'Weekly Limit Remaining',
                    window: 'weekly',
                    remainingFraction: p7,
                    resetTime: p7Reset,
                    resetAt: p7Reset ? Date.parse(p7Reset) : null,
                },
            },
        ],
    };
}

function makeAgyUsageCliStdout(gemini5h: number, gemini7d: number, email?: string): string {
    return JSON.stringify({
        status: 'SUCCESS',
        ...(email ? { email } : {}),
        command: {
            name: 'usage',
            data: {
                groups: [
                    {
                        name: 'Gemini Models',
                        buckets: [
                            {
                                id: 'gemini-5h',
                                name: 'Five Hour Limit Remaining',
                                window: '5h',
                                remaining_fraction: gemini5h,
                                reset_time: gemini5h === 1 ? '1970-01-01T00:00:00Z' : '2026-12-04T06:00:00Z',
                            },
                            {
                                id: 'gemini-weekly',
                                name: 'Weekly Limit Remaining',
                                window: 'weekly',
                                remaining_fraction: gemini7d,
                                reset_time: gemini7d === 1 ? '1970-01-01T00:00:00Z' : '2026-12-10T00:00:00Z',
                            },
                        ],
                    },
                ],
            },
        },
    });
}

function makeGMCall(overrides: Partial<GMCallEntry>): GMCallEntry {
    return {
        stepIndices: overrides.stepIndices ?? [1],
        executionId: overrides.executionId ?? 'exec-turn-1',
        model: overrides.model ?? 'MODEL_PLACEHOLDER_M535',
        modelDisplay: overrides.modelDisplay ?? 'Gemini 4 Neon (XHigh)',
        responseModel: overrides.responseModel ?? 'gemini-4-neon',
        modelAccuracy: 'exact',
        inputTokens: overrides.inputTokens ?? 200_000,
        outputTokens: overrides.outputTokens ?? 20_000,
        thinkingTokens: overrides.thinkingTokens ?? 0,
        responseTokens: overrides.responseTokens ?? 20_000,
        cacheReadTokens: overrides.cacheReadTokens ?? 0,
        cacheCreationTokens: overrides.cacheCreationTokens ?? 0,
        apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
        ttftSeconds: 0.9,
        streamingSeconds: 2.5,
        credits: 0,
        creditType: '',
        hasError: false,
        errorMessage: '',
        contextTokensUsed: 220_000,
        completionConfig: null,
        systemPromptSnippet: '',
        toolCount: 0,
        toolNames: [],
        promptSectionTitles: [],
        promptSnippet: '',
        promptSource: 'none',
        messagePromptCount: 1,
        messageMetadataKeys: [],
        responseHeaderKeys: [],
        userMessageAnchors: [],
        aiSnippetsByStep: {},
        retries: 0,
        stopReason: 'STOP_REASON_END_TURN',
        retryTokensIn: 0,
        retryTokensOut: 0,
        retryCredits: 0,
        retryErrors: [],
        timeSinceLastInvocation: 0,
        tokenBreakdownGroups: [],
        createdAt: overrides.createdAt ?? '2026-12-04T01:02:00Z',
        latestStableMessageIndex: 0,
        startStepIndex: 0,
        checkpointIndex: 0,
        checkpointSummaries: [],
        systemContextItems: [],
        accountEmail: overrides.accountEmail ?? 'alice@example.com',
        toolCallsByStep: {},
        toolCallCounts: {},
    } as GMCallEntry;
}

function makeGMSummary(calls: GMCallEntry[], cascadeId = 'conv-rt-1184'): GMSummary {
    return {
        conversations: [
            {
                cascadeId,
                title: 'Runtime Quota Cap Verification',
                calls,
                totalSteps: Math.max(2, calls.length * 2),
                coveredSteps: calls.length,
                lifetimeCalls: calls.length,
                checkpointSummaries: [],
            },
        ],
        totalCalls: calls.length,
        totalStepsCovered: calls.length,
        totalCredits: 0,
        totalInputTokens: calls.reduce((s, c) => s + c.inputTokens, 0),
        totalOutputTokens: calls.reduce((s, c) => s + c.outputTokens, 0),
        totalCacheRead: calls.reduce((s, c) => s + c.cacheReadTokens, 0),
        totalCacheCreation: 0,
        totalThinkingTokens: 0,
        contextGrowth: [],
        modelBreakdown: {},
        fetchedAt: '2026-12-04T01:03:00Z',
        latestTokenBreakdown: [],
        stopReasonCounts: {},
        totalRetryTokens: 0,
        totalRetryCredits: 0,
        totalRetryCount: 0,
        retryErrorCodes: {},
        recentErrors: [],
        uniqueErrors: [],
    };
}

function makeTrajectory(cascadeId = 'conv-rt-1184', stepCount = 4): TrajectorySummary {
    return {
        cascadeId,
        trajectoryId: `traj-${cascadeId}`,
        summary: 'Runtime Quota Cap Verification',
        stepCount,
        status: CascadeStatus.IDLE,
        lastModifiedTime: '2026-12-04T01:03:00Z',
        createdTime: '2026-12-04T01:00:00Z',
        requestedModel: 'MODEL_PLACEHOLDER_M535',
        generatorModel: 'MODEL_PLACEHOLDER_M535',
        workspaceUris: ['file:///workspace/demo'],
    };
}

function makeContextUsage(cascadeId = 'conv-rt-1184', stepCount = 4): ContextUsage {
    return {
        cascadeId,
        title: 'Runtime Quota Cap Verification',
        model: 'MODEL_PLACEHOLDER_M535',
        modelDisplayName: 'Gemini 4 Neon (XHigh)',
        contextUsed: 220_000,
        contextLimit: 512_000,
        usagePercent: (220_000 / 512_000) * 100,
        stepCount,
        lastModifiedTime: '2026-12-04T01:03:00Z',
        status: CascadeStatus.IDLE,
        isEstimated: false,
        totalOutputTokens: 20_000,
        totalToolCallOutputTokens: 4_000,
        checkpointCompressionDrop: 0,
        compressionDetected: false,
        hasGaps: false,
        imageGenStepCount: 0,
        imageGenerationIncomplete: false,
    } as ContextUsage;
}

const FAKE_LS: LSInfo = {
    port: 43210,
    csrfToken: 'csrf-rt-v1184',
    pid: 99123,
    useTls: false,
    hostname: '127.0.0.1',
    surface: 'app',
    source: 'ps',
};

describe('[v1.18.4] Stage-2B Runtime Quota-Cap & agy usage Integration', () => {
    const tmpDirs: string[] = [];
    const activeRuntimes: SidecarRuntimeProvider[] = [];
    const servers: StandaloneServerHandle[] = [];
    const origStateEnv = process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH;
    const originalWorkspaceFolders = vscode.workspace.workspaceFolders;

    async function pairPanel(runtime: SidecarRuntimeProvider) {
        const server = await startStandaloneServer(runtime, { host: '127.0.0.1', port: 0 });
        servers.push(server);
        const headers = { Origin: server.url, 'Content-Type': 'application/json' };
        const pair = await fetch(`${server.url}/api/auth/pair`, { method: 'POST', headers,
            body: JSON.stringify({ pairingCode: server.bootstrapPairing!.code }) });
        expect(pair.status).toBe(200);
        const { sessionToken } = await pair.json();
        const authenticated = { ...headers, 'X-Monitor-Session': sessionToken };
        return {
            async action(payload: Record<string, unknown>) {
                const response = await fetch(`${server.url}/api/action`, { method: 'POST', headers: authenticated, body: JSON.stringify(payload) });
                return { status: response.status, body: await response.json() };
            },
            async page() {
                const response = await fetch(`${server.url}/full`, { headers: authenticated });
                return { status: response.status, body: await response.text() };
            },
            async snapshot() {
                const response = await fetch(`${server.url}/api/snapshot?view=sidebar`, { headers: authenticated });
                expect(response.status).toBe(200);
                return (await response.json()).snapshot;
            },
        };
    }

    afterEach(async () => {
        while (servers.length) { await servers.pop()!.close(); }
        setIdeAgyUsageRunnerForTesting(null, undefined);
        await deactivate();
        while (activeRuntimes.length > 0) {
            const rt = activeRuntimes.pop()!;
            await rt.dispose();
        }
        delete (vscode.workspace as unknown as Record<string, unknown>).onDidChangeWorkspaceFolders;
        (vscode.workspace as unknown as Record<string, unknown>).workspaceFolders = originalWorkspaceFolders;
        if (origStateEnv === undefined) {
            delete process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH;
        } else {
            process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = origStateEnv;
        }
        vi.restoreAllMocks();
        while (tmpDirs.length > 0) {
            fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
        }
    });

    it('aligns FALLBACK_APP_VERSION to 2.0.0 and permits new Sidecar action commands across SDK & standalone scopes', () => {
        expect(FALLBACK_APP_VERSION).toBe('2.0.0');
        for (const cmd of ['calibrateAgyUsage', 'pinQuotaCapBaseline', 'unpinQuotaCapBaseline', 'setAppSetting']) {
            expect(isCommandAllowedForScope('sdk', cmd)).toBe(true);
            expect(isCommandAllowedForScope('standalone', cmd)).toBe(true);
            expect(isCommandAllowedForScope('cdp', cmd)).toBe(false);
        }
    });

    it('wires App Sidecar end-to-end: observe multi-step calls -> project 5h/7d caps -> pin/unpin -> showQuotaValue -> CDP payload & privacy mask', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'state-v1.json');

        let clockMs = Date.parse('2026-12-04T01:00:00Z');
        let liveQuota = makeQuotaSummary({ gemini5h: 1.0, gemini7d: 1.0 });
        let liveConfigs = makeModelConfigs(1.0, 1.0);
        let liveCalls: GMCallEntry[] = [];
        let cliSpawnCount = 0;

        const agyRunner = createAgyUsageCliRunner({
            now: () => clockMs,
            explicitBinaryPath: '/usr/local/bin/agy',
            existsSync: () => true,
            isExecutableFile: () => true,
            execFileImpl: ((_f, _a, _o, cb) => {
                cliSpawnCount++;
                cb(null, makeAgyUsageCliStdout(0.88, 0.94), '');
            }) as AgyExecFileLike,
        });

        const runtime = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            enableAutoUpdateCheck: false,
            enableAgyUsageAutoFallback: true,
            deps: {
                now: () => clockMs,
                homedir: () => tmp,
                agyUsageRunner: agyRunner,
                discoverLS: async () => FAKE_LS,
                fetchFullUserStatus: async (): Promise<FullUserStatus> => ({
                    ok: true,
                    configs: liveConfigs,
                    userInfo: {
                        name: 'Alice Dev',
                        email: 'alice@example.com',
                        planName: 'Google AI Pro',
                        userTierName: 'Pro',
                        availableCredits: [],
                    },
                }),
                fetchUserQuotaSummary: async () => liveQuota,
                fetchOrchestratorSettings: async () => null,
                fetchAvailableModels: async () => null,
                getAllTrajectories: async () => [makeTrajectory('conv-rt-1184', Math.max(2, liveCalls.length * 2))],
                getContextUsage: async () => makeContextUsage('conv-rt-1184', Math.max(2, liveCalls.length * 2)),
                refreshWorkflowImageUsage: async (_ls, u) => u,
                fetchTrajectoryGeneratorMetadata: async () => [],
                fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
                processActivity: async () => false,
                fetchGM: async () => makeGMSummary(liveCalls, 'conv-rt-1184'),
            },
        });
        activeRuntimes.push(runtime);
        const panel = await pairPanel(runtime);

        // Poll #1: Fresh 100% plateau anchor; LS quota RPC succeeded so CLI fallback MUST NOT fire!
        await runtime.pollNow(true);
        expect(cliSpawnCount).toBe(0);

        // Poll #2: Multi-step turn sharing one executionId across step:1 & step:3 + 1 BYOK custom call
        clockMs += 60_000;
        const stepCall1 = makeGMCall({
            executionId: 'exec-shared-turn',
            stepIndices: [1, 2],
            inputTokens: 250_000,
            outputTokens: 25_000,
            createdAt: new Date(clockMs - 10_000).toISOString(),
        });
        const stepCall2 = makeGMCall({
            executionId: 'exec-shared-turn',
            stepIndices: [3, 4],
            inputTokens: 250_000,
            outputTokens: 25_000,
            createdAt: new Date(clockMs - 5_000).toISOString(),
        });
        const byokCall = makeGMCall({
            executionId: 'exec-byok',
            stepIndices: [5],
            model: 'custom-local-llama-70b',
            modelDisplay: 'Custom Local Llama 70B',
            responseModel: 'custom-local-llama-70b',
            inputTokens: 900_000,
            outputTokens: 100_000,
            createdAt: new Date(clockMs - 2_000).toISOString(),
        });
        liveCalls = [stepCall1, stepCall2, byokCall];
        liveConfigs = makeModelConfigs(0.90, 1.0);
        liveQuota = makeQuotaSummary({ gemini5h: 0.90, gemini7d: 0.95 });

        await runtime.pollNow(true);
        expect(cliSpawnCount).toBe(0);

        const stateAfterPoll2 = runtime.getState();
        const geminiCap = stateAfterPoll2.quotaCapSummary?.pools.gemini;
        expect(geminiCap).toBeDefined();
        expect(geminiCap!.fiveHour.projection.isEstimated).toBe(true);
        expect(geminiCap!.fiveHour.projection.provenance).toBe('live_cycle');
        expect(geminiCap!.fiveHour.projection.confidence).toBe('calibrated');
        expect(geminiCap!.weekly.projection.isEstimated).toBe(true);
        // Both step:1 and step:3 calls counted once; BYOK excluded -> activeCycle.pricedCallCount === 2
        expect(geminiCap!.fiveHour.activeCycle?.pricedCallCount).toBe(2);
        const capAfterPoll2 = geminiCap!.fiveHour.projection.impliedCapUsd!;
        expect(capAfterPoll2).toBeGreaterThan(0);

        // Poll #3 with identical calls & unchanged fraction -> strictly idempotent (zero double counting)
        clockMs += 30_000;
        await runtime.pollNow(true);
        const capAfterPoll3 = runtime.getState().quotaCapSummary!.pools.gemini.fiveHour.projection.impliedCapUsd!;
        expect(capAfterPoll3).toBeCloseTo(capAfterPoll2, 6);
        expect(runtime.getState().quotaCapSummary!.pools.gemini.fiveHour.activeCycle?.pricedCallCount).toBe(2);

        // Default CDP overlay payload has showQuotaValue === false and masks email under privacyMask
        const defaultOverlay = runtime.buildOverlayPayload(clockMs);
        expect(defaultOverlay.showQuotaValue).toBe(false);
        expect(defaultOverlay.privacyMask).toBe(true);
        expect(defaultOverlay.accountLabel).not.toContain('alice@example.com');
        expect(defaultOverlay.primaryCompactValueText).toMatch(/^~\$/);
        expect(defaultOverlay.estQuotaCapSummary).toContain('Gemini:');
        const geminiOverlayPool = defaultOverlay.quotaPools.find(p => p.poolKey === 'gemini');
        expect(geminiOverlayPool?.fiveHourValueText).toContain('~$');
        expect(geminiOverlayPool?.weeklyValueText).toContain('~$');
        expect(geminiOverlayPool?.provenanceText).toBeTruthy();

        // Enable showQuotaValue via POST /api/action -> updates AppSettings, HTML/Tabs, Native HUD & CDP payload
        const toggleRes = await panel.action(
            { command: 'setAppSetting', key: 'showQuotaValue', value: true },
        );
        expect(toggleRes.status).toBe(200);
        expect(toggleRes.body.ok).toBe(true);
        expect(runtime.getAppSettings().showQuotaValue).toBe(true);

        const enabledOverlay = runtime.buildOverlayPayload(clockMs);
        expect(enabledOverlay.showQuotaValue).toBe(true);
        expect(enabledOverlay.fiveHourValueText).toContain('~$');
        expect(enabledOverlay.weeklyValueText).toContain('~$');

        const page = await panel.page();
        expect(page.status).toBe(200);
        expect(page.body).not.toContain('alice@example.com');
        expect(FORBIDDEN_GLOSSARY_RE.test(page.body)).toBe(false);

        // Pin 5h baseline via POST /api/action -> persists to state-v1.json
        const pinRes = await panel.action(
            { command: 'pinQuotaCapBaseline', pool: 'gemini', window: '5h' },
        );
        expect(pinRes.status).toBe(200);
        expect(pinRes.body.ok).toBe(true);

        const verifyDiskAfterPin = new DurableState(statePath);
        const persistedCap = verifyDiskAfterPin.getQuotaCapState();
        expect(persistedCap.pinnedBaselines['alice@example.com|gemini|5h']?.impliedCapUsd).toBeCloseTo(capAfterPoll2, 6);

        // Unpin 5h baseline via POST /api/action -> removes baseline & records tombstone
        clockMs += 5_000;
        const unpinRes = await panel.action(
            { command: 'unpinQuotaCapBaseline', pool: 'gemini', window: '5h' },
        );
        expect(unpinRes.status).toBe(200);
        expect(unpinRes.body.ok).toBe(true);
        const verifyDiskAfterUnpin = new DurableState(statePath);
        expect(verifyDiskAfterUnpin.getQuotaCapState().pinnedBaselines['alice@example.com|gemini|5h']).toBeUndefined();
        expect(verifyDiskAfterUnpin.getQuotaCapState().unpinnedTombstones?.['alice@example.com|gemini|5h']).toBe(clockMs);
    });

    it('enforces agy usage CLI >=5m auto fallback ONLY when LS quota RPC is missing, 10s manual cooldown, and multi-account isolation', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'state-cli-v1184.json');

        let clockMs = Date.parse('2026-12-04T02:00:00Z');
        let lsQuotaSummary: UserQuotaSummary | null = null;
        let cliCalls = 0;
        let cli5h = 0.84;
        let cli7d = 0.92;
        // Real `agy usage --json` omits `email`; start undefined to verify #39.10c end-to-end!
        let cliEmail: string | undefined = undefined;

        const agyRunner = createAgyUsageCliRunner({
            now: () => clockMs,
            explicitBinaryPath: '/usr/local/bin/agy',
            existsSync: () => true,
            isExecutableFile: () => true,
            execFileImpl: ((_f, _a, _o, cb) => {
                cliCalls++;
                cb(null, makeAgyUsageCliStdout(cli5h, cli7d, cliEmail), '');
            }) as AgyExecFileLike,
        });

        const runtime = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            enableAutoUpdateCheck: false,
            enableAgyUsageAutoFallback: true,
            deps: {
                now: () => clockMs,
                homedir: () => tmp,
                agyUsageRunner: agyRunner,
                discoverLS: async () => FAKE_LS,
                fetchFullUserStatus: async (): Promise<FullUserStatus> => ({
                    ok: true,
                    configs: makeModelConfigs(0.84, 1.0),
                    userInfo: {
                        name: 'Alice',
                        email: 'alice@example.com',
                        planName: 'Pro',
                        userTierName: 'Pro',
                        availableCredits: [],
                    },
                }),
                fetchUserQuotaSummary: async () => lsQuotaSummary,
                fetchOrchestratorSettings: async () => null,
                fetchAvailableModels: async () => null,
                getAllTrajectories: async () => [makeTrajectory()],
                getContextUsage: async () => makeContextUsage(),
                refreshWorkflowImageUsage: async (_ls, u) => u,
                fetchTrajectoryGeneratorMetadata: async () => [],
                fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
                processActivity: async () => false,
                fetchGM: async () => makeGMSummary([]),
            },
        });
        activeRuntimes.push(runtime);
        const panel = await pairPanel(runtime);

        // 1. LS quota summary missing -> triggers 1 async auto_fallback CLI call (real email-less JSON)
        //    Surfaces read-only display fallback quotaSummary while keeping accountVerified === false!
        await runtime.pollNow(true);
        await new Promise(r => setTimeout(r, 20));
        expect(cliCalls).toBe(1);
        expect(runtime.getState().agyUsageCliStatus?.accountVerified).toBe(false);
        expect(runtime.getState().quotaSummary?.groups[0]?.weekly?.remainingFraction).toBeCloseTo(0.92, 5);
        // Unverified CLI 7d reading MUST NOT write into Alice's verified 7d estimator series
        expect(runtime.getQuotaCapEstimator().getActiveCycle({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '7d',
        })).toBeNull();
        expect(runtime.getQuotaCapEstimator().getActiveCycle({
            account: UNVERIFIED_CLI_ACCOUNT_KEY,
            pool: 'gemini',
            window: '7d',
        })?.monotonicFraction).toBeCloseTo(0.92, 5);

        // 2. Subsequent poll 60s later (still < 5m auto cooldown) -> zero extra CLI spawns
        clockMs += 60_000;
        await runtime.pollNow(true);
        await new Promise(r => setTimeout(r, 20));
        expect(cliCalls).toBe(1);

        // 3. Manual calibrateAgyUsage action (real email-less JSON) -> updates display fallback & enforces 10s cooldown
        cli5h = 0.80;
        cli7d = 0.90;
        const calOk = await panel.action(
            { command: 'calibrateAgyUsage' },
        );
        expect(calOk.status).toBe(200);
        expect(calOk.body.ok).toBe(true);
        const calResult = calOk.body.result as Record<string, unknown>;
        expect(calResult.status).toBe('ok');
        expect(calResult.accountVerified).toBe(false);
        expect(calResult.estimatorAccountKey).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);
        expect(FORBIDDEN_GLOSSARY_RE.test(String(calResult.messageZh || ''))).toBe(false);
        expect(runtime.getState().quotaSummary?.groups[0]?.weekly?.remainingFraction).toBeCloseTo(0.90, 5);
        expect(cliCalls).toBe(2);

        // Retry 3s later -> hits 10s manual cooldown without spawning subprocess
        clockMs += 3_000;
        const calCooldown = await panel.action(
            { command: 'calibrateAgyUsage' },
        );
        expect(calCooldown.status).toBe(200);
        expect(calCooldown.body.ok).toBe(false);
        const cdResult = calCooldown.body.result as Record<string, unknown>;
        expect(cdResult.status).toBe('cooldown');
        expect(Number(cdResult.cooldownRemainingMs)).toBeGreaterThan(0);
        expect(cliCalls).toBe(2);

        // 4. LS quota recovers -> email-less CLI stays out of LS quotaSummary & Alice's series,
        //    yet visibly surfaces isolated CLI bucket reading on Models & Quotas!
        clockMs += 15_000;
        await runtime.getDurableState().globalBucket().update('accountBillingDays', {
            'alice@example.com': 1,
            'bob@example.com': 15,
        });
        await runtime.getDurableState().flush();
        lsQuotaSummary = makeQuotaSummary({ gemini5h: 0.79, gemini7d: 0.89 });
        await runtime.pollNow(true);

        cli5h = 0.50;
        cli7d = 0.50;
        cliEmail = undefined;
        const multiCal = await panel.action(
            { command: 'calibrateAgyUsage' },
        );
        const multiRes = multiCal.body.result as Record<string, unknown>;
        expect(multiRes.ok).toBe(true);
        expect(multiRes.accountVerified).toBe(false);
        expect(multiRes.estimatorAccountKey).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);
        expect(runtime.getState().quotaSummary?.groups[0]?.fiveHour?.remainingFraction).toBeCloseTo(0.79, 5);
        expect(runtime.getState().agyUsageCliStatus?.isolatedQuotaText).toContain('50%');
        const profileHtml = await panel.page();
        expect(profileHtml.body).toContain('id="agyUsageIsolatedReading"');

        // Mismatched Bob email also isolates to unverified_cli, while matching Alice email verifies cleanly
        clockMs += 15_000;
        cliEmail = 'bob@example.com';
        cli5h = 0.40;
        cli7d = 0.40;
        const mismatchCal = await panel.action(
            { command: 'calibrateAgyUsage' },
        );
        const mismatchRes = mismatchCal.body.result as Record<string, unknown>;
        expect(mismatchRes.ok).toBe(true);
        expect(mismatchRes.accountVerified).toBe(false);
        expect(mismatchRes.estimatorAccountKey).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);
        const aliceActive = runtime.getQuotaCapEstimator().getActiveCycle({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '5h',
        });
        expect(aliceActive?.monotonicFraction).toBeCloseTo(0.79, 5);

        clockMs += 15_000;
        cliEmail = 'alice@example.com';
        cli5h = 0.76;
        cli7d = 0.88;
        const verifiedCal = await panel.action(
            { command: 'calibrateAgyUsage' },
        );
        const verifiedRes = verifiedCal.body.result as Record<string, unknown>;
        expect(verifiedRes.ok).toBe(true);
        expect(verifiedRes.accountVerified).toBe(true);
        expect(String(verifiedRes.estimatorAccountKey)).toMatch(/^acct_/);
    });

    it('wires IDE Extension + MonitorPanel + StatusBarManager with bidirectional state-v1.json sync against App Sidecar', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'shared-state-v1184.json');
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = statePath;

        // 1. Seed calibrated mid-cycle attach in shared state-v1.json via App Sidecar first
        let clockMs = Date.parse('2026-12-04T03:00:00Z');
        let appQuota = makeQuotaSummary({ gemini5h: 0.96, gemini7d: 0.98 });
        let appCalls: GMCallEntry[] = [];
        const appRuntime = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            enableAutoUpdateCheck: false,
            deps: {
                now: () => clockMs,
                homedir: () => tmp,
                discoverLS: async () => FAKE_LS,
                fetchFullUserStatus: async (): Promise<FullUserStatus> => ({
                    ok: true,
                    configs: makeModelConfigs(appQuota.groups[0].fiveHour!.remainingFraction, 1.0),
                    userInfo: {
                        name: 'Alice',
                        email: 'alice@example.com',
                        planName: 'Pro',
                        userTierName: 'Pro',
                        availableCredits: [],
                    },
                }),
                fetchUserQuotaSummary: async () => appQuota,
                fetchOrchestratorSettings: async () => null,
                fetchAvailableModels: async () => null,
                getAllTrajectories: async () => [makeTrajectory()],
                getContextUsage: async () => makeContextUsage(),
                refreshWorkflowImageUsage: async (_ls, u) => u,
                fetchTrajectoryGeneratorMetadata: async () => [],
                fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
                processActivity: async () => false,
                fetchGM: async () => makeGMSummary(appCalls),
            },
        });
        activeRuntimes.push(appRuntime);

        await appRuntime.pollNow(true);
        clockMs += 60_000;
        appCalls = [
            makeGMCall({
                executionId: 'exec-app-seed',
                stepIndices: [1],
                inputTokens: 400_000,
                outputTokens: 40_000,
                createdAt: new Date(clockMs - 5_000).toISOString(),
            }),
        ];
        appQuota = makeQuotaSummary({ gemini5h: 0.86, gemini7d: 0.92 });
        await appRuntime.pollNow(true);
        await appRuntime.getDurableState().flush();

        const expectedSeedCapUsd = appRuntime.getState().quotaCapSummary!.pools.gemini.fiveHour.projection.impliedCapUsd!;
        expect(expectedSeedCapUsd).toBeGreaterThan(0);

        // 2. Set up VS Code configuration, StatusBar capture, and WebView Panel capture for IDE activation
        const configStore: Record<string, unknown> = {
            pollingInterval: 10,
            displayCurrency: 'USD',
            showQuotaValue: false,
            'statusBar.showQuotaValue': false,
        };
        vi.spyOn(vscode.workspace, 'getConfiguration').mockImplementation(() => ({
            get: <T>(key: string, defaultValue?: T) => (key in configStore ? configStore[key] : defaultValue) as T,
            update: async (key: string, value: unknown) => {
                configStore[key] = value;
            },
        }) as unknown as vscode.WorkspaceConfiguration);
        (vscode.workspace as unknown as Record<string, unknown>).onDidChangeWorkspaceFolders = () => ({ dispose: () => {} });
        (vscode.workspace as unknown as Record<string, unknown>).workspaceFolders = [{ uri: { toString: () => makeTrajectory().workspaceUris![0] } }];

        const createdStatusBars: Array<{ text: string; tooltip: unknown }> = [];
        const origCreateStatusBar = vscode.window.createStatusBarItem;
        vi.spyOn(vscode.window, 'createStatusBarItem').mockImplementation((...args: unknown[]) => {
            const item = (origCreateStatusBar as (...a: unknown[]) => { text: string; tooltip: unknown })(...args);
            createdStatusBars.push(item);
            return item as unknown as vscode.StatusBarItem;
        });

        let messageReceiver: ((msg: Record<string, unknown>) => Promise<void>) | null = null;
        const postedMessages: Array<Record<string, unknown>> = [];
        vi.spyOn(vscode.window, 'createWebviewPanel').mockImplementation(() => {
            const fakePanel = {
                visible: true,
                active: true,
                title: 'Antigravity Monitor',
                viewColumn: vscode.ViewColumn.Two,
                webview: {
                    html: '',
                    postMessage: async (m: Record<string, unknown>) => {
                        postedMessages.push(m);
                        return true;
                    },
                    onDidReceiveMessage: (cb: (msg: Record<string, unknown>) => Promise<void>) => {
                        messageReceiver = cb;
                        return { dispose: () => {} };
                    },
                },
                reveal: () => {},
                onDidChangeViewState: () => ({ dispose: () => {} }),
                onDidDispose: () => ({ dispose: () => {} }),
                dispose: () => {},
            };
            return fakePanel as unknown as vscode.WebviewPanel;
        });

        vi.spyOn(backendConnection, 'discoverPreferredBackend').mockResolvedValue(FAKE_LS);
        vi.spyOn(rpcClient, 'rpcCall').mockResolvedValue({});
        vi.spyOn(trackerModule, 'fetchFullUserStatus').mockResolvedValue({
            ok: true,
            configs: makeModelConfigs(0.90, 1.0),
            userInfo: {
                name: 'Alice',
                email: 'alice@example.com',
                planName: 'Pro',
                userTierName: 'Pro',
                availableCredits: [],
            },
        });
        vi.spyOn(trackerModule, 'fetchUserQuotaSummary').mockResolvedValue(appQuota);
        vi.spyOn(trackerModule, 'fetchOrchestratorSettings').mockResolvedValue(null);
        vi.spyOn(trackerModule, 'getAllTrajectories').mockResolvedValue([makeTrajectory()]);
        vi.spyOn(trackerModule, 'getContextUsage').mockResolvedValue(makeContextUsage());
        vi.spyOn(trackerModule, 'refreshWorkflowImageUsage').mockImplementation(async (_ls, u) => u);
        vi.spyOn(trackerModule, 'fetchTrajectoryGeneratorMetadataResult').mockResolvedValue({ ok: true, metadata: [] });
        vi.spyOn(trackerModule, 'fetchTrajectorySteps').mockResolvedValue({ ok: true, steps: [], hasGaps: false });

        let ideCliCalls = 0;
        const ideRunner = createAgyUsageCliRunner({
            now: () => clockMs,
            explicitBinaryPath: '/usr/local/bin/agy',
            existsSync: () => true,
            isExecutableFile: () => true,
            execFileImpl: ((_f, _a, _o, cb) => {
                ideCliCalls++;
                cb(null, makeAgyUsageCliStdout(0.85, 0.93), '');
            }) as AgyExecFileLike,
        });
        setIdeAgyUsageRunnerForTesting(ideRunner, false);

        const memGlobal = new Map<string, unknown>();
        const memWorkspace = new Map<string, unknown>();
        const fakeCtx = {
            subscriptions: [] as Array<{ dispose(): void }>,
            globalState: {
                get: <T>(k: string, d?: T) => (memGlobal.has(k) ? memGlobal.get(k) : d) as T,
                update: async (k: string, v: unknown) => { memGlobal.set(k, v); },
            },
            workspaceState: {
                get: <T>(k: string, d?: T) => (memWorkspace.has(k) ? memWorkspace.get(k) : d) as T,
                update: async (k: string, v: unknown) => { memWorkspace.set(k, v); },
            },
            extension: { packageJSON: { version: '1.18.4' } },
        } as unknown as vscode.ExtensionContext;

        // IDE observations must follow the same cycle and clock advances as the App.
        vi.spyOn(Date, 'now').mockImplementation(() => clockMs);
        activate(fakeCtx);
        await vi.waitFor(() => expect(trackerModule.getContextUsage).toHaveBeenCalled(), { timeout: 5000 });

        // Verify IDE restored App Sidecar's calibrated cycle from shared state-v1.json!
        const ideCapBefore = getIdeQuotaCapSummary({ privacyMasked: true });
        expect(ideCapBefore.pools.gemini.fiveHour.projection.impliedCapUsd).toBeCloseTo(expectedSeedCapUsd, 6);

        // Open IDE MonitorPanel and test webview messages: updateSetting(showQuotaValue), pinQuotaCapBaseline, calibrateAgyUsage
        showMonitorPanel({
            currentUsage: makeContextUsage(),
            allTrajectoryUsages: [makeContextUsage()],
            modelConfigs: makeModelConfigs(0.90, 1.0),
            userInfo: {
                name: 'Alice',
                email: 'alice@example.com',
                planName: 'Pro',
                userTierName: 'Pro',
                availableCredits: [],
            },
            context: fakeCtx,
        });
        expect(messageReceiver).not.toBeNull();

        // Toggle showQuotaValue ON from IDE webview -> updates sharedAppSettings, VS Code config, and StatusBar text!
        await messageReceiver!({
            command: 'updateSetting',
            key: 'showQuotaValue',
            value: true,
        });
        expect(getSharedAppSettings().showQuotaValue).toBe(true);
        expect(configStore.showQuotaValue).toBe(true);
        const mainBar = createdStatusBars[0];
        expect(mainBar).toBeDefined();
        await vi.waitFor(() => expect(mainBar.text).toContain('~$'));

        // Pin baseline from IDE webview -> persists to state-v1.json AND hot-syncs back into App Sidecar!
        await messageReceiver!({
            command: 'pinQuotaCapBaseline',
            pool: 'gemini',
            window: '5h',
        });
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '5h',
        })?.impliedCapUsd).toBeCloseTo(expectedSeedCapUsd, 6);

        // App Sidecar picks up IDE's pinned baseline via syncFromDurableStateIfChanged on next snapshot/action!
        const appSnap = await (await pairPanel(appRuntime)).snapshot();
        const appCapAfterIdePin = (appSnap.quotaCapSummary as { pools: Record<string, { fiveHour: { isPinned: boolean } }> }).pools.gemini.fiveHour;
        expect(appCapAfterIdePin.isPinned).toBe(true);

        // Unpin baseline from IDE webview -> syncs removal cleanly
        clockMs += 5_000;
        await messageReceiver!({
            command: 'unpinQuotaCapBaseline',
            pool: 'gemini',
            window: '5h',
        });
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '5h',
        })).toBeNull();
        expect(syncFromDurableStateIfChanged(false)).toBe(false);

        // Manual calibrateAgyUsage from IDE webview -> runs runner, posts calibrateAgyUsageResult, enforces 10s cooldown
        postedMessages.length = 0;
        await messageReceiver!({ command: 'calibrateAgyUsage' });
        expect(ideCliCalls).toBe(1);
        const calReply = postedMessages.find(m => m.command === 'calibrateAgyUsageResult');
        expect(calReply).toBeDefined();
        expect(calReply?.ok).toBe(true);
        expect(calReply?.status).toBe('ok');

        clockMs += 2_000;
        postedMessages.length = 0;
        await messageReceiver!({ command: 'calibrateAgyUsage' });
        expect(ideCliCalls).toBe(1);
        const cdReply = postedMessages.find(m => m.command === 'calibrateAgyUsageResult');
        expect(cdReply?.ok).toBe(false);
        expect(cdReply?.status).toBe('cooldown');
    });
});

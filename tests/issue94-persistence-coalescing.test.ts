import fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rpcCallMock = vi.fn();

vi.mock('../src/rpc-client', () => ({
    rpcCall: (...args: unknown[]) => rpcCallMock(...args),
}));

import {
    createSidecarRuntimeProvider,
    type SidecarRuntimeDeps,
    type SidecarRuntimeProvider,
} from '../src/app/sidecar-runtime';
import type { LSInfo } from '../src/discovery';
import { DurableState, type StateBucket } from '../src/durable-state';
import {
    GMTracker,
    type GMCallEntry,
    type GMConversationData,
    type GMSummary,
} from '../src/gm-tracker';
import type { FullUserStatus, ModelConfig } from '../src/models';
import { MonitorStore } from '../src/monitor-store';
import {
    QuotaRunwayTracker,
    type SerializedQuotaRunwayState,
} from '../src/quota-runway';
import { cachedQuotaConfigs, QuotaTracker } from '../src/quota-tracker';
import type { ContextUsage, TrajectorySummary } from '../src/tracker';
import type { AccountSnapshot } from '../src/webview-account-popover';
import { InMemoryStateBucket, makeUserStatusInfo } from './helpers/factories';

const FIXTURE_SESSION = {
    verifiedPrincipalId: 'fixture',
    sessionId: 'panel',
    boundWindowId: 'fixture-window',
};

const BASE_TIME_MS = Date.parse('2026-11-27T10:00:00.000Z');
const RESET_TIME_ISO = '2026-11-27T15:00:00.000Z';
const RESET_TIME_MS = Date.parse(RESET_TIME_ISO);

// ─── Storage Write Spy & Metadata Helpers ────────────────────────────────────

interface StorageDiskWriteSpy {
    readonly bytes: number;
    readonly calls: number;
    readonly writes: ReadonlyArray<{ path: string; bytes: number }>;
    reset(): void;
    restore(): void;
}

function measureWrittenBytes(data: unknown): number {
    if (typeof data === 'string') {
        return Buffer.byteLength(data, 'utf8');
    }
    if (Buffer.isBuffer(data)) {
        return data.byteLength;
    }
    if (ArrayBuffer.isView(data)) {
        return data.byteLength;
    }
    if (data instanceof ArrayBuffer) {
        return data.byteLength;
    }
    return 0;
}

function toPathString(target: unknown): string | null {
    if (typeof target === 'string') {
        return target;
    }
    if (Buffer.isBuffer(target)) {
        return target.toString('utf8');
    }
    if (target instanceof URL) {
        return target.protocol === 'file:' ? target.pathname : null;
    }
    return null;
}

/**
 * Counts every byte written to paths under `storageDir` across:
 * - `fs.promises.writeFile`
 * - `fs.writeFileSync`
 * - `fs.promises.open` -> `FileHandle.writeFile` / `FileHandle.write`
 *   (used by `sharded-json-store.ts`'s `publish()` and `durable-state.ts` lock writes)
 */
function spyStorageDiskWrites(storageDir: string): StorageDiskWriteSpy {
    const rawRoot = path.resolve(storageDir);
    let realRoot = rawRoot;
    try {
        realRoot = fs.realpathSync(rawRoot);
    } catch {
        // Directory may not exist yet
    }

    const isUnderStorageDir = (target: unknown): boolean => {
        const p = toPathString(target);
        if (!p) { return false; }
        const resolved = path.resolve(p);
        return resolved === rawRoot
            || resolved.startsWith(rawRoot + path.sep)
            || resolved === realRoot
            || resolved.startsWith(realRoot + path.sep);
    };

    let totalBytes = 0;
    let totalCalls = 0;
    const writeLog: Array<{ path: string; bytes: number }> = [];
    const recordWrite = (target: unknown, n: number) => {
        totalCalls++;
        totalBytes += n;
        const p = toPathString(target) ?? '<unknown>';
        writeLog.push({ path: path.relative(rawRoot, path.resolve(p)), bytes: n });
    };

    const origWriteFileAsync = fs.promises.writeFile.bind(fs.promises);
    const origWriteFileSync = fs.writeFileSync.bind(fs);
    const origOpenAsync = fs.promises.open.bind(fs.promises);

    const writeFileAsyncSpy = vi.spyOn(fs.promises, 'writeFile').mockImplementation(
        async (file, data, options) => {
            if (isUnderStorageDir(file)) {
                recordWrite(file, measureWrittenBytes(data));
            }
            return origWriteFileAsync(file, data, options as never);
        },
    );

    const writeFileSyncSpy = vi.spyOn(fs, 'writeFileSync').mockImplementation(
        (file, data, options) => {
            if (isUnderStorageDir(file)) {
                recordWrite(file, measureWrittenBytes(data));
            }
            return origWriteFileSync(file, data, options as never);
        },
    );

    const openAsyncSpy = vi.spyOn(fs.promises, 'open').mockImplementation(
        async (filePath, flags, mode) => {
            const handle = await origOpenAsync(filePath, flags, mode);
            if (!isUnderStorageDir(filePath)) {
                return handle;
            }
            const origHandleWriteFile = handle.writeFile.bind(handle);
            const origHandleWrite = handle.write.bind(handle);

            handle.writeFile = (async (data: unknown, options?: unknown) => {
                recordWrite(filePath, measureWrittenBytes(data));
                return origHandleWriteFile(data as never, options as never);
            }) as typeof handle.writeFile;

            handle.write = (async (...args: unknown[]) => {
                const first = args[0];
                let n = 0;
                if (typeof first === 'string') {
                    n = Buffer.byteLength(first, 'utf8');
                } else if (ArrayBuffer.isView(first)) {
                    const lengthArg = typeof args[2] === 'number' ? args[2] : first.byteLength;
                    n = Math.max(0, lengthArg);
                }
                recordWrite(filePath, n);
                return (origHandleWrite as (...a: unknown[]) => Promise<unknown>)(...args);
            }) as typeof handle.write;

            return handle;
        },
    );

    return {
        get bytes() { return totalBytes; },
        get calls() { return totalCalls; },
        get writes() { return writeLog; },
        reset() {
            totalBytes = 0;
            totalCalls = 0;
            writeLog.length = 0;
        },
        restore() {
            writeFileAsyncSpy.mockRestore();
            writeFileSyncSpy.mockRestore();
            openAsyncSpy.mockRestore();
        },
    };
}

function readStorageStats(statePath: string): {
    ino: number;
    generationId: number;
    receiptsACount: number;
    telemetryBytes: number;
} {
    const ino = fs.statSync(statePath).ino;
    const telemetryDir = path.join(path.dirname(statePath), 'telemetry-v2');
    const manifest = JSON.parse(fs.readFileSync(path.join(telemetryDir, 'manifest.json'), 'utf8')) as {
        generationId: number;
    };
    const receiptsADir = path.join(telemetryDir, 'receipts-a');
    const receiptsACount = fs.readdirSync(receiptsADir).filter(f => f.endsWith('.json')).length;

    const sumBytes = (dir: string): number => {
        let sum = 0;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                sum += sumBytes(full);
            } else if (entry.isFile()) {
                sum += fs.statSync(full).size;
            }
        }
        return sum;
    };

    return {
        ino,
        generationId: manifest.generationId,
        receiptsACount,
        telemetryBytes: sumBytes(telemetryDir),
    };
}

// ─── Fixture Builders ────────────────────────────────────────────────────────

function makeAccountSnapshot(overrides: Partial<AccountSnapshot> = {}): AccountSnapshot {
    return {
        email: 'alice@example.com',
        name: 'Alice Dev',
        planName: 'Google AI Pro',
        tierName: 'Pro',
        earliestResetTime: RESET_TIME_ISO,
        allResetTimes: [RESET_TIME_ISO],
        resetPools: [
            {
                resetTime: RESET_TIME_ISO,
                modelLabels: ['Gemini 3.1 Pro (High)'],
                modelIds: ['MODEL_PLACEHOLDER_M37'],
                hasUsage: false,
                remainingPercent: 100,
            },
        ],
        isActive: true,
        lastSeen: new Date(BASE_TIME_MS).toISOString(),
        credits: [{ creditType: 'GOOGLE_ONE_AI', creditAmount: 1000 }],
        ...overrides,
    };
}

function makeModelConfigs(remainingFraction = 1.0, resetTime = RESET_TIME_ISO): ModelConfig[] {
    return [
        {
            model: 'MODEL_PLACEHOLDER_M37',
            label: 'Gemini 3.1 Pro (High)',
            supportsImages: true,
            quotaInfo: {
                remainingFraction,
                resetTime,
            },
            allowedTiers: ['pro'],
            mimeTypeCount: 2,
            isRecommended: true,
            supportedMimeTypes: ['image/png', 'image/jpeg'],
        },
    ];
}

function makeFullUserStatus(
    remainingFraction = 1.0,
    email = 'alice@example.com',
    resetTime = RESET_TIME_ISO,
): FullUserStatus {
    return {
        configs: makeModelConfigs(remainingFraction, resetTime),
        userInfo: makeUserStatusInfo({
            name: 'Alice Dev',
            email,
            planName: 'Google AI Pro',
            userTierId: 'tier-pro',
            userTierName: 'Pro',
            userTierDescription: 'Pro tier',
            availableCredits: [
                { creditType: 'GOOGLE_ONE_AI', creditAmount: 1000, minimumCreditAmountForUsage: 1 },
            ],
        }),
    };
}

function makeMockLS(overrides: Partial<LSInfo> = {}): LSInfo {
    return {
        pid: 4242,
        port: 62502,
        csrfToken: 'mock-csrf-token',
        useTls: false,
        hostname: '127.0.0.1',
        surface: 'app',
        source: 'hub-file',
        ...overrides,
    };
}

function makeIdleTrajectory(overrides: Partial<TrajectorySummary> = {}): TrajectorySummary {
    return {
        cascadeId: 'conv-issue94-main',
        trajectoryId: 'traj-issue94-main',
        summary: 'Issue 94 Idle Poll Verification',
        stepCount: 4,
        status: 'CASCADE_RUN_STATUS_IDLE',
        lastModifiedTime: '2026-11-27T09:50:00.000Z',
        createdTime: '2026-11-27T09:30:00.000Z',
        requestedModel: 'MODEL_PLACEHOLDER_M37',
        generatorModel: 'MODEL_PLACEHOLDER_M37',
        workspaceUris: ['file:///tmp/issue94-app-ws'],
        lastUserInputTime: '2026-11-27T09:49:00.000Z',
        lastUserInputStepIndex: 2,
        repositoryName: 'antigravity',
        gitOriginUrl: '',
        branchName: 'main',
        gitRootUri: 'file:///tmp/issue94-app-ws',
        ...overrides,
    };
}

function makeContextUsage(traj: TrajectorySummary, overrides: Partial<ContextUsage> = {}): ContextUsage {
    return {
        tokenUsageSource: 'planner',
        cascadeId: traj.cascadeId,
        trajectoryId: traj.trajectoryId,
        title: traj.summary,
        model: traj.requestedModel || 'MODEL_PLACEHOLDER_M37',
        modelDisplayName: 'Gemini 3.1 Pro (High)',
        contextUsed: 48_000,
        totalOutputTokens: 1_800,
        totalToolCallOutputTokens: 3_200,
        contextLimit: 256_000,
        usagePercent: 18.75,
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
        ...overrides,
    };
}

function makeSyntheticGMCall(
    executionId: string,
    stepIdx: number,
    createdAt: string,
    accountEmail = 'alice@example.com',
): GMCallEntry {
    return {
        executionId,
        stepIndices: [stepIdx, stepIdx + 1],
        model: 'MODEL_PLACEHOLDER_M37',
        modelDisplay: 'Gemini 3.1 Pro (High)',
        responseModel: 'gemini-3.1-pro-high',
        modelAccuracy: 'exact',
        inputTokens: 12_000 + (stepIdx % 500),
        outputTokens: 650,
        thinkingTokens: 200,
        responseTokens: 450,
        cacheReadTokens: 8_000,
        cacheCreationTokens: 1_000,
        apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
        ttftSeconds: 0.65,
        streamingSeconds: 2.1,
        credits: 1,
        creditType: 'GOOGLE_ONE_AI',
        hasError: false,
        errorMessage: '',
        contextTokensUsed: 20_000 + stepIdx * 10,
        completionConfig: {
            maxTokens: 65536,
            temperature: 1,
            firstTemperature: 0.4,
            topK: 40,
            topP: 0.95,
            numCompletions: 1,
            stopPatternCount: 1,
        },
        systemPromptSnippet: '',
        toolCount: 12,
        toolNames: [],
        promptSectionTitles: [],
        promptSnippet: '',
        promptSource: 'none',
        messagePromptCount: 4,
        messageMetadataKeys: [],
        responseHeaderKeys: [],
        userMessageAnchors: [{ stepIndex: stepIdx, text: '' }],
        aiSnippetsByStep: {},
        retries: 0,
        stopReason: 'STOP_REASON_STOP_PATTERN',
        retryTokensIn: 0,
        retryTokensOut: 0,
        retryCredits: 0,
        retryErrors: [],
        timeSinceLastInvocation: 1.5,
        tokenBreakdownGroups: [
            {
                name: '',
                type: 'TOKEN_TYPE_SYSTEM_PROMPT',
                tokens: 6_000,
                children: [
                    { name: '', tokens: 2_000 },
                    { name: '', tokens: 2_000 },
                    { name: '', tokens: 2_000 },
                ],
            },
            {
                name: '',
                type: 'TOKEN_TYPE_FILES',
                tokens: 8_000,
                children: [
                    { name: '', tokens: 4_000 },
                    { name: '', tokens: 4_000 },
                ],
            },
            {
                name: '',
                type: 'TOKEN_TYPE_PLUGINS',
                tokens: 6_000,
                children: [
                    { name: '', tokens: 3_000 },
                    { name: '', tokens: 3_000 },
                ],
            },
        ],
        createdAt,
        latestStableMessageIndex: stepIdx,
        startStepIndex: stepIdx,
        checkpointIndex: 0,
        checkpointSummaries: [],
        systemContextItems: [
            {
                type: 'system_preamble',
                stepIndex: stepIdx,
                tokens: 2_000,
                label: 'system_preamble',
                fullText: '',
            },
        ],
        accountEmail,
        toolCallsByStep: Object.fromEntries(
            Array.from({ length: 12 }, (_, idx) => [
                stepIdx + idx,
                [
                    'read_file_workspace_inspection',
                    'search_codebase_semantic_query',
                    'edit_file_apply_structured_patch',
                    'run_command_verification_suite',
                ],
            ]),
        ),
        contextWindowCapacity: 256_000,
    };
}

function makeStableGMSummary(cascadeId: string, fetchedAt: string): GMSummary {
    const call = makeSyntheticGMCall('exec-stable-1', 1, '2026-11-27T09:45:00.000Z');
    const conv: GMConversationData = {
        cascadeId,
        trajectoryId: 'traj-issue94-main',
        title: 'Issue 94 Idle Poll Verification',
        totalSteps: 4,
        calls: [call],
        lifetimeCalls: 1,
        hydrated: true,
        isRunning: false,
        coveredSteps: 2,
        coverageRate: 0.5,
        checkpointSummaries: [],
        systemContextItems: [],
        accountCredits: 1,
    };
    return {
        conversations: [conv],
        modelBreakdown: {
            'Gemini 3.1 Pro (High)': {
                callCount: 1,
                stepsCovered: 2,
                totalInputTokens: call.inputTokens,
                totalOutputTokens: call.outputTokens,
                totalThinkingTokens: call.thinkingTokens,
                totalCacheRead: call.cacheReadTokens,
                totalCacheCreation: call.cacheCreationTokens,
                totalCredits: 1,
                avgTTFT: 0.65,
                minTTFT: 0.65,
                maxTTFT: 0.65,
                avgStreaming: 2.1,
                cacheHitRate: 1,
                ttftSampleCount: 1,
                streamingSampleCount: 1,
                timedOutputTokens: call.outputTokens,
                timedStreamingSeconds: 2.1,
                cacheHitCalls: 1,
                responseModel: 'gemini-3.1-pro-high',
                apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
                completionConfig: call.completionConfig,
                hasSystemPrompt: true,
                toolCount: 12,
                promptSectionTitles: [],
                totalRetries: 0,
                errorCount: 0,
                creditCallCount: 1,
                exactCallCount: 1,
                placeholderOnlyCalls: 0,
                contextWindowCapacity: 256_000,
            },
        },
        totalCalls: 1,
        totalStepsCovered: 2,
        totalCredits: 1,
        totalInputTokens: call.inputTokens,
        totalOutputTokens: call.outputTokens,
        totalCacheRead: call.cacheReadTokens,
        totalCacheCreation: call.cacheCreationTokens,
        totalThinkingTokens: call.thinkingTokens,
        contextGrowth: [{ step: 1, tokens: call.contextTokensUsed, model: 'Gemini 3.1 Pro (High)' }],
        fetchedAt,
        totalRetryTokens: 0,
        totalRetryCredits: 0,
        totalRetryCount: 0,
        latestTokenBreakdown: [],
        stopReasonCounts: { STOP_REASON_STOP_PATTERN: 1 },
        retryErrorCodes: {},
        recentErrors: [],
        toolCallCounts: { read_file: 1, edit_file: 1, run_command: 1 },
        toolCallCountsByConv: { [cascadeId]: { read_file: 1, edit_file: 1, run_command: 1 } },
        retryErrorCodesByConv: {},
        toolCatalog: [{ name: 'read_file', firstSeen: '2026-11-27T09:45:00.000Z' }],
    };
}

/**
 * Seeds `durable` with ~2–3 MB of realistic multi-workspace `monitorSnapshotState`
 * + `gmConversations` data across 4 workspaces x 4 conversations (16 shards total)
 * while keeping the `state-v1.json` control envelope well under the 1.5 MB budget.
 */
function seedLargeMultiWorkspaceStore(
    durable: DurableState,
    accountEmail = 'alice@example.com',
): void {
    const workspacesCount = 4;
    const convsPerWorkspace = 4;
    const callsPerConv = 45;

    for (let w = 0; w < workspacesCount; w++) {
        const wsUri = `file:///tmp/issue94-ws-${w}`;
        const store = new MonitorStore(`issue94-win-${w}`);
        const bound = store.bindWorkspace(durable, [wsUri]);
        const usages: ContextUsage[] = [];
        const convs: GMConversationData[] = [];

        for (let c = 0; c < convsPerWorkspace; c++) {
            const cascadeId = `conv-ws${w}-c${c}`;
            const traj = makeIdleTrajectory({
                cascadeId,
                trajectoryId: `traj-ws${w}-c${c}`,
                stepCount: callsPerConv * 2,
                workspaceUris: [wsUri],
                gitRootUri: wsUri,
                lastModifiedTime: new Date(BASE_TIME_MS - (w * 10 + c) * 60_000).toISOString(),
            });
            usages.push(makeContextUsage(traj));

            const calls: GMCallEntry[] = [];
            for (let k = 0; k < callsPerConv; k++) {
                const ts = new Date(BASE_TIME_MS - (callsPerConv - k) * 5_000).toISOString();
                calls.push(makeSyntheticGMCall(`exec-w${w}-c${c}-${k}`, k * 2 + 1, ts, accountEmail));
            }
            convs.push({
                cascadeId,
                trajectoryId: traj.trajectoryId,
                title: `Workspace ${w} Conversation ${c}`,
                totalSteps: callsPerConv * 2,
                calls,
                lifetimeCalls: calls.length,
                hydrated: true,
                isRunning: false,
                coveredSteps: calls.length * 2,
                coverageRate: 1,
                checkpointSummaries: [],
                systemContextItems: [],
                accountCredits: calls.length,
            });
        }

        store.record(usages, usages[0].cascadeId, bound.scope);
        store.recordGMConversations(convs, bound.scope);
    }
}

// ─── Test Suite ──────────────────────────────────────────────────────────────

describe('Issue #94 persistence coalescing & idle write elimination (v2.0)', () => {
    const tmpDirs: string[] = [];
    const disposables: Array<() => void | Promise<void>> = [];

    function makeTempDir(prefix = 'acm-issue94-'): string {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
        tmpDirs.push(dir);
        return dir;
    }

    beforeEach(() => {
        rpcCallMock.mockReset();
    });

    afterEach(async () => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        while (disposables.length > 0) {
            const cleanup = disposables.pop();
            if (cleanup) {
                await cleanup();
            }
        }
        while (tmpDirs.length > 0) {
            const dir = tmpDirs.pop();
            if (dir) {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        }
    });

    it('1. Issue #94 minimal repro on v2.0 DurableState: coalesces accountSnapshots.lastSeen on a multi-MB store, piggybacks on real writes, commits on 30-min expiry & genuine mutations', async () => {
        const dir = makeTempDir('acm-issue94-repro-');
        const statePath = path.join(dir, 'state-v1.json');
        const durable = new DurableState(statePath, { debounceMs: 5 });
        disposables.push(() => durable.dispose());

        seedLargeMultiWorkspaceStore(durable, 'alice@example.com');
        const t0 = BASE_TIME_MS;
        await durable.globalBucket().update('accountSnapshots', [
            makeAccountSnapshot({ lastSeen: new Date(t0).toISOString() }),
        ]);
        const initReceipt = await durable.flush();
        expect(initReceipt.committed).toBe(true);

        const initialStats = readStorageStats(statePath);
        // Verify synthetic multi-workspace payload produces substantial (~2-3+ MB) shards
        expect(initialStats.telemetryBytes).toBeGreaterThanOrEqual(2_000_000);
        expect(initialStats.generationId).toBeGreaterThanOrEqual(1);
        expect(initialStats.receiptsACount).toBe(initialStats.generationId);

        const diskSpy = spyStorageDiskWrites(dir);
        try {
            // (a) Exact identical accountSnapshots re-submit -> 0 bytes written, same ino & generationId
            await durable.globalBucket().update('accountSnapshots', [
                makeAccountSnapshot({ lastSeen: new Date(t0).toISOString() }),
            ]);
            await durable.flush();
            expect(diskSpy.writes).toEqual([]);
            expect(diskSpy.bytes).toBe(0);
            expect(readStorageStats(statePath)).toMatchObject({
                ino: initialStats.ino,
                generationId: initialStats.generationId,
                receiptsACount: initialStats.receiptsACount,
            });

            // (b) Timestamp-only advances (+15s, +60s, +5m) -> 0 bytes written, in-memory lastSeen updates
            const deltas = [15_000, 60_000, 5 * 60_000];
            for (const deltaMs of deltas) {
                const nextIso = new Date(t0 + deltaMs).toISOString();
                await durable.globalBucket().update('accountSnapshots', [
                    makeAccountSnapshot({ lastSeen: nextIso }),
                ]);
                await durable.flush();
                expect(diskSpy.writes).toEqual([]);
            expect(diskSpy.bytes).toBe(0);
                expect(readStorageStats(statePath)).toMatchObject({
                    ino: initialStats.ino,
                    generationId: initialStats.generationId,
                    receiptsACount: initialStats.receiptsACount,
                });
                const inMemory = durable.globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
                expect(inMemory).toHaveLength(1);
                expect(inMemory[0].lastSeen).toBe(nextIso);
            }

            // (c) Control: re-submit the exact same +5m timestamp -> 0 bytes written
            const plus5mMs = t0 + 5 * 60_000;
            const plus5mIso = new Date(plus5mMs).toISOString();
            await durable.globalBucket().update('accountSnapshots', [
                makeAccountSnapshot({ lastSeen: plus5mIso }),
            ]);
            await durable.flush();
            expect(diskSpy.writes).toEqual([]);
            expect(diskSpy.bytes).toBe(0);
            expect(readStorageStats(statePath)).toMatchObject({
                ino: initialStats.ino,
                generationId: initialStats.generationId,
                receiptsACount: initialStats.receiptsACount,
            });

            // (d) Piggyback verification: unrelated global key triggers exactly 1 generation advance
            //     and persists BOTH 'Pro Updated' AND the deferred +5m lastSeen timestamp!
            await durable.globalBucket().update('cachedPlanName', 'Pro Updated');
            const piggybackReceipt = await durable.flush();
            expect(piggybackReceipt.committed).toBe(true);
            expect(diskSpy.bytes).toBeGreaterThan(0);

            const afterPiggyback = readStorageStats(statePath);
            expect(afterPiggyback.generationId).toBe(initialStats.generationId + 1);
            expect(afterPiggyback.receiptsACount).toBe(initialStats.receiptsACount + 1);

            const reloadedAfterPiggyback = new DurableState(statePath, { debounceMs: 5 });
            try {
                expect(reloadedAfterPiggyback.globalBucket().get('cachedPlanName', '')).toBe('Pro Updated');
                const reloadedSnaps = reloadedAfterPiggyback.globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
                expect(reloadedSnaps).toHaveLength(1);
                expect(reloadedSnaps[0].lastSeen).toBe(plus5mIso);
            } finally {
                reloadedAfterPiggyback.dispose();
            }

            // (e) Coalescing window expiry: advance lastSeen by +31 min past last committed timestamp
            diskSpy.reset();
            const expiredTsMs = plus5mMs + 31 * 60_000;
            const expiredIso = new Date(expiredTsMs).toISOString();
            await durable.globalBucket().update('accountSnapshots', [
                makeAccountSnapshot({ lastSeen: expiredIso }),
            ]);
            const expiryReceipt = await durable.flush();
            expect(expiryReceipt.committed).toBe(true);
            expect(diskSpy.bytes).toBeGreaterThan(0);

            const afterExpiry = readStorageStats(statePath);
            expect(afterExpiry.generationId).toBe(afterPiggyback.generationId + 1);

            const reloadedAfterExpiry = new DurableState(statePath, { debounceMs: 5 });
            try {
                const snaps = reloadedAfterExpiry.globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
                expect(snaps[0].lastSeen).toBe(expiredIso);
            } finally {
                reloadedAfterExpiry.dispose();
            }

            // (f) Genuine quota drop on the multi-MB store commits immediately (within 30-min window) & survives reload
            diskSpy.reset();
            const dropIso = new Date(expiredTsMs + 5_000).toISOString();
            await durable.globalBucket().update('accountSnapshots', [
                makeAccountSnapshot({
                    lastSeen: dropIso,
                    resetPools: [{
                        resetTime: RESET_TIME_ISO,
                        modelLabels: ['Gemini 3.1 Pro (High)'],
                        modelIds: ['MODEL_PLACEHOLDER_M37'],
                        hasUsage: true,
                        remainingPercent: 80,
                    }],
                }),
            ]);
            const dropReceipt = await durable.flush();
            expect(dropReceipt.committed).toBe(true);
            expect(diskSpy.bytes).toBeGreaterThan(0);
            expect(readStorageStats(statePath).generationId).toBe(afterExpiry.generationId + 1);

            const reloadedAfterDrop = new DurableState(statePath, { debounceMs: 5 });
            try {
                const snaps = reloadedAfterDrop.globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
                expect(snaps[0].lastSeen).toBe(dropIso);
                expect(snaps[0].resetPools[0].remainingPercent).toBe(80);
                expect(snaps[0].resetPools[0].hasUsage).toBe(true);
            } finally {
                reloadedAfterDrop.dispose();
            }
        } finally {
            diskSpy.restore();
        }
    }, 30_000);

    it('1b. DurableState accountSnapshots genuine mutation durability: remainingPercent, credits, planName, isActive, and account add/remove commit immediately within the 30-min window & survive reload', async () => {
        const dir = makeTempDir('acm-issue94-mutations-');
        const statePath = path.join(dir, 'state-v1.json');
        const durable = new DurableState(statePath, { debounceMs: 5 });
        disposables.push(() => durable.dispose());

        let cursorMs = BASE_TIME_MS;
        let currentSnaps: AccountSnapshot[] = [
            makeAccountSnapshot({ lastSeen: new Date(cursorMs).toISOString() }),
        ];
        await durable.globalBucket().update('accountSnapshots', currentSnaps);
        expect((await durable.flush()).committed).toBe(true);

        let expectedGen = readStorageStats(statePath).generationId;
        const diskSpy = spyStorageDiskWrites(dir);
        try {
            const assertImmediateMutationCommit = async (
                mutate: (prev: AccountSnapshot[], nextIso: string) => AccountSnapshot[],
                verifyReloaded: (snaps: AccountSnapshot[]) => void,
            ) => {
                diskSpy.reset();
                cursorMs += 5_000;
                const nextIso = new Date(cursorMs).toISOString();
                currentSnaps = mutate(currentSnaps, nextIso);
                await durable.globalBucket().update('accountSnapshots', currentSnaps);
                const receipt = await durable.flush();
                expect(receipt.committed).toBe(true);
                expect(diskSpy.bytes).toBeGreaterThan(0);

                expectedGen += 1;
                expect(readStorageStats(statePath).generationId).toBe(expectedGen);

                const reloaded = new DurableState(statePath, { debounceMs: 5 });
                try {
                    const snaps = reloaded.globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
                    verifyReloaded(snaps);
                } finally {
                    reloaded.dispose();
                }
            };

            // 1. resetPools[0].remainingPercent: 100 -> 80
            await assertImmediateMutationCommit(
                (prev, nextIso) => [{
                    ...prev[0],
                    lastSeen: nextIso,
                    resetPools: [{ ...prev[0].resetPools[0], remainingPercent: 80, hasUsage: true }],
                }],
                (snaps) => {
                    expect(snaps[0].resetPools[0].remainingPercent).toBe(80);
                    expect(snaps[0].resetPools[0].hasUsage).toBe(true);
                },
            );

            // 2. credits change: 1000 -> 750
            await assertImmediateMutationCommit(
                (prev, nextIso) => [{
                    ...prev[0],
                    lastSeen: nextIso,
                    credits: [{ creditType: 'GOOGLE_ONE_AI', creditAmount: 750 }],
                }],
                (snaps) => {
                    expect(snaps[0].credits).toEqual([{ creditType: 'GOOGLE_ONE_AI', creditAmount: 750 }]);
                },
            );

            // 3. planName change
            await assertImmediateMutationCommit(
                (prev, nextIso) => [{
                    ...prev[0],
                    lastSeen: nextIso,
                    planName: 'Google AI Ultra',
                }],
                (snaps) => {
                    expect(snaps[0].planName).toBe('Google AI Ultra');
                },
            );

            // 4. isActive change: true -> false
            await assertImmediateMutationCommit(
                (prev, nextIso) => [{
                    ...prev[0],
                    lastSeen: nextIso,
                    isActive: false,
                }],
                (snaps) => {
                    expect(snaps[0].isActive).toBe(false);
                },
            );

            // 5. Add a second account
            await assertImmediateMutationCommit(
                (prev, nextIso) => [
                    ...prev,
                    makeAccountSnapshot({
                        email: 'bob@example.com',
                        name: 'Bob Dev',
                        planName: 'Google AI Pro',
                        isActive: true,
                        lastSeen: nextIso,
                    }),
                ],
                (snaps) => {
                    expect(snaps).toHaveLength(2);
                    expect(snaps.map(s => s.email).sort()).toEqual(['alice@example.com', 'bob@example.com']);
                },
            );

            // 6. Remove an account
            await assertImmediateMutationCommit(
                (prev, nextIso) => prev
                    .filter(s => s.email !== 'bob@example.com')
                    .map(s => ({ ...s, isActive: true, lastSeen: nextIso })),
                (snaps) => {
                    expect(snaps).toHaveLength(1);
                    expect(snaps[0].email).toBe('alice@example.com');
                },
            );
        } finally {
            diskSpy.restore();
        }
    });

    it('2. DurableState general no-op & IDE Memento fallback dedup: identical global & bound workspace writes cause 0 disk writes and 0 fallback.update calls', async () => {
        const dir = makeTempDir('acm-issue94-memento-');
        const statePath = path.join(dir, 'state-v1.json');
        const durable = new DurableState(statePath, { debounceMs: 5 });
        disposables.push(() => durable.dispose());

        const fallbackStore = new InMemoryStateBucket();
        const fallbackUpdateSpy = vi.spyOn(fallbackStore, 'update');
        const globalBucket = durable.globalBucket(fallbackStore);
        const boundWs = durable.bindWorkspace(
            ['file:///tmp/issue94-ide-ws'],
            { windowId: 'ide:memento-test', workspaceGeneration: 1 },
        );

        const initialConfigs = cachedQuotaConfigs(makeModelConfigs(0.8));
        await Promise.all([
            globalBucket.update('cachedModelConfigs', initialConfigs),
            globalBucket.update('cachedPlanName', 'Google AI Pro'),
            globalBucket.update('cachedTierName', 'Pro'),
            globalBucket.update('languagePreference', 'en'),
            globalBucket.update('lastKnownVersion', '2.0.0'),
            boundWs.update('lastKnownModel', 'MODEL_PLACEHOLDER_M37'),
        ]);
        expect((await durable.flush()).committed).toBe(true);

        const baselineStats = readStorageStats(statePath);
        // Allowlisted Memento keys (languagePreference, lastKnownVersion) mirror to fallback on initial write
        expect(fallbackUpdateSpy).toHaveBeenCalledTimes(2);
        expect(fallbackUpdateSpy).toHaveBeenCalledWith('languagePreference', 'en');
        expect(fallbackUpdateSpy).toHaveBeenCalledWith('lastKnownVersion', '2.0.0');

        fallbackUpdateSpy.mockClear();
        const diskSpy = spyStorageDiskWrites(dir);
        try {
            // Re-submit identical values across all keys (deep-cloned fresh objects)
            await globalBucket.update('cachedModelConfigs', cachedQuotaConfigs(makeModelConfigs(0.8)));
            await globalBucket.update('cachedPlanName', 'Google AI Pro');
            await globalBucket.update('cachedTierName', 'Pro');
            await globalBucket.update('languagePreference', 'en');
            await globalBucket.update('lastKnownVersion', '2.0.0');
            await boundWs.update('lastKnownModel', 'MODEL_PLACEHOLDER_M37');
            await durable.flush();

            expect(diskSpy.writes).toEqual([]);
            expect(diskSpy.bytes).toBe(0);
            expect(fallbackUpdateSpy).not.toHaveBeenCalled();
            expect(readStorageStats(statePath)).toMatchObject({
                ino: baselineStats.ino,
                generationId: baselineStats.generationId,
                receiptsACount: baselineStats.receiptsACount,
            });

            // Mutate values in one batch -> persists to disk AND mirrors mutated allowlisted key to fallback Memento
            await Promise.all([
                globalBucket.update('cachedPlanName', 'Google AI Ultra'),
                globalBucket.update('languagePreference', 'zh'),
                boundWs.update('lastKnownModel', 'MODEL_PLACEHOLDER_M26'),
            ]);
            expect((await durable.flush()).committed).toBe(true);

            expect(diskSpy.bytes).toBeGreaterThan(0);
            expect(fallbackUpdateSpy).toHaveBeenCalledTimes(1);
            expect(fallbackUpdateSpy).toHaveBeenCalledWith('languagePreference', 'zh');
            expect(readStorageStats(statePath).generationId).toBe(baselineStats.generationId + 1);

            const reloaded = new DurableState(statePath, { debounceMs: 5 });
            try {
                expect(reloaded.globalBucket().get('cachedPlanName', '')).toBe('Google AI Ultra');
                expect(reloaded.globalBucket().get('languagePreference', '')).toBe('zh');
                const reloadedWs = reloaded.bindWorkspace(
                    ['file:///tmp/issue94-ide-ws'],
                    { windowId: 'ide:memento-reload', workspaceGeneration: 1 },
                );
                expect(reloadedWs.get('lastKnownModel', '')).toBe('MODEL_PLACEHOLDER_M26');
            } finally {
                reloaded.dispose();
            }
        } finally {
            diskSpy.restore();
        }
    });

    it('3a. QuotaTracker idle-poll stability: 0 redundant state.update / generationId increments across 15 idle polls (180s), immediate commit on quota drop', async () => {
        let clockMs = BASE_TIME_MS;
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(clockMs);

        const dir = makeTempDir('acm-issue94-quota-');
        const statePath = path.join(dir, 'state-v1.json');
        const durable = new DurableState(statePath, { debounceMs: 5 });
        disposables.push(() => durable.dispose());

        const rawGlobal = durable.globalBucket();
        const updateSpy = vi.fn((key: string, value: unknown) => rawGlobal.update(key, value));
        const spyBucket: StateBucket = {
            get: <T>(key: string, defaultValue: T): T => rawGlobal.get(key, defaultValue),
            update: updateSpy,
        };

        const tracker = new QuotaTracker(spyBucket);
        const configs100 = makeModelConfigs(1.0);
        tracker.processUpdate(configs100, undefined, 'alice@example.com');
        expect((await durable.flush()).committed).toBe(true);

        const baselineStats = readStorageStats(statePath);
        updateSpy.mockClear();

        const diskSpy = spyStorageDiskWrites(dir);
        try {
            // 15 idle polls advancing Date clock by 12s each (180s total)
            for (let i = 1; i <= 15; i++) {
                clockMs += 12_000;
                vi.setSystemTime(clockMs);
                tracker.processUpdate(configs100, undefined, 'alice@example.com');
                await durable.flush();
            }

            expect(updateSpy).not.toHaveBeenCalled();
            expect(diskSpy.writes).toEqual([]);
            expect(diskSpy.bytes).toBe(0);
            expect(readStorageStats(statePath)).toMatchObject({
                ino: baselineStats.ino,
                generationId: baselineStats.generationId,
                receiptsACount: baselineStats.receiptsACount,
            });

            // Drop pool fraction to 0.8 -> immediate persistence & survival across reload
            clockMs += 12_000;
            vi.setSystemTime(clockMs);
            tracker.processUpdate(makeModelConfigs(0.8), undefined, 'alice@example.com');
            expect((await durable.flush()).committed).toBe(true);

            expect(updateSpy).toHaveBeenCalled();
            expect(diskSpy.bytes).toBeGreaterThan(0);
            expect(readStorageStats(statePath).generationId).toBe(baselineStats.generationId + 1);

            const reloaded = new DurableState(statePath, { debounceMs: 5 });
            try {
                const reloadedTracker = new QuotaTracker(reloaded.globalBucket());
                const active = reloadedTracker.getActiveSessions().filter(s => s.accountEmail === 'alice@example.com');
                expect(active).toHaveLength(1);
                expect(active[0].modelId).toBe('MODEL_PLACEHOLDER_M37');
                expect(active[0].snapshots.at(-1)?.fraction).toBeCloseTo(0.8, 6);
                expect(active[0].snapshots.at(-1)?.percent).toBe(80);
            } finally {
                reloaded.dispose();
            }
        } finally {
            diskSpy.restore();
        }
    });

    it('3b. GMTracker idle fetchAll stability: preserves summary.fetchedAt on idle skips & 60s probes, updates when a new call arrives', async () => {
        let clockMs = BASE_TIME_MS;
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(clockMs);

        const ls = makeMockLS();
        const tracker = new GMTracker();

        const rawCall1 = {
            executionId: 'exec-gm-1',
            stepIndices: [1],
            chatModel: {
                model: 'MODEL_PLACEHOLDER_M37',
                responseModel: 'gemini-3.1-pro-high',
                usage: {
                    inputTokens: '4000',
                    outputTokens: '500',
                    responseOutputTokens: '500',
                    apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
                },
                chatStartMetadata: {
                    createdAt: '2026-11-27T09:55:00.000Z',
                    startStepIndex: 1,
                },
            },
        };
        const rawCall2 = {
            executionId: 'exec-gm-2',
            stepIndices: [3],
            chatModel: {
                model: 'MODEL_PLACEHOLDER_M37',
                responseModel: 'gemini-3.1-pro-high',
                usage: {
                    inputTokens: '6000',
                    outputTokens: '800',
                    responseOutputTokens: '800',
                    apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
                },
                chatStartMetadata: {
                    createdAt: new Date(BASE_TIME_MS + 90_000).toISOString(),
                    startStepIndex: 3,
                },
            },
        };

        let currentCalls = [rawCall1];
        rpcCallMock.mockImplementation(async (_ls: unknown, endpoint: string) => {
            if (endpoint === 'GetCascadeTrajectoryGeneratorMetadata') {
                return { generatorMetadata: currentCalls };
            }
            if (endpoint === 'GetCascadeTrajectory') {
                return {
                    trajectory: {
                        steps: [
                            { stepIndex: 0, type: 'CORTEX_STEP_TYPE_USER_INPUT', userInput: { userResponse: 'hi' } },
                        ],
                        generatorMetadata: currentCalls,
                    },
                };
            }
            return {};
        });

        const idleTraj = {
            cascadeId: 'conv-gm-stable',
            trajectoryId: 'traj-gm-stable',
            title: 'Stable Idle Conv',
            stepCount: 2,
            status: 'CASCADE_RUN_STATUS_IDLE',
            lastModifiedTime: '2026-11-27T09:55:00.000Z',
        };

        // Complete initial empty startup baseline so live calls in idleTraj are counted in summary.totalCalls
        await tracker.fetchAll(ls, []);

        // Initial hydrated fetch
        const s1 = await tracker.fetchAll(ls, [idleTraj], idleTraj.cascadeId);
        expect(s1.totalCalls).toBe(1);
        const initialFetchedAt = s1.fetchedAt;
        expect(initialFetchedAt).toBe(new Date(clockMs).toISOString());

        // Subsequent idle fetch (12s later, cache-skip path) -> fetchedAt MUST remain unchanged
        clockMs += 12_000;
        vi.setSystemTime(clockMs);
        const s2 = await tracker.fetchAll(ls, [idleTraj], idleTraj.cascadeId);
        expect(s2.totalCalls).toBe(1);
        expect(s2.fetchedAt).toBe(initialFetchedAt);
        expect(tracker.serialize().summary?.fetchedAt).toBe(initialFetchedAt);

        // 65s later (crosses ACTIVE_IDLE_RECHECK_MS = 60s probe) with unchanged calls -> fetchedAt STILL unchanged
        clockMs += 65_000;
        vi.setSystemTime(clockMs);
        const s3 = await tracker.fetchAll(ls, [idleTraj], idleTraj.cascadeId);
        expect(s3.totalCalls).toBe(1);
        expect(s3.fetchedAt).toBe(initialFetchedAt);
        expect(tracker.serialize().summary?.fetchedAt).toBe(initialFetchedAt);

        // New call arrives -> fetchedAt and call counts MUST update
        clockMs = BASE_TIME_MS + 90_000;
        vi.setSystemTime(clockMs);
        currentCalls = [rawCall1, rawCall2];
        const s4 = await tracker.fetchAll(
            ls,
            [{ ...idleTraj, stepCount: 4, lastModifiedTime: new Date(clockMs).toISOString() }],
            idleTraj.cascadeId,
        );
        expect(s4.totalCalls).toBe(2);
        expect(s4.fetchedAt).not.toBe(initialFetchedAt);
        expect(s4.fetchedAt).toBe(new Date(clockMs).toISOString());
    });

    it('4. Antigravity App createSidecarRuntimeProvider 120s idle poll churn test: 0 disk commits across 10 idle polls, persists immediately on quota drop', async () => {
        let clockMs = BASE_TIME_MS;
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(clockMs);

        const dir = makeTempDir('acm-issue94-sidecar-');
        const statePath = path.join(dir, 'state-v1.json');
        let currentFraction = 1.0;

        const ls = makeMockLS();
        const idleTraj = makeIdleTrajectory();
        // Genuinely idle 100% cycle: stable GM summary with no new calls for this cycle
        const stableGmSummary: GMSummary = {
            ...makeStableGMSummary(idleTraj.cascadeId, new Date(BASE_TIME_MS).toISOString()),
            conversations: [],
            modelBreakdown: {},
            totalCalls: 0,
            totalStepsCovered: 0,
            totalCredits: 0,
            totalInputTokens: 0,
            totalOutputTokens: 0,
            totalCacheRead: 0,
            totalCacheCreation: 0,
            totalThinkingTokens: 0,
            contextGrowth: [],
            stopReasonCounts: {},
            toolCallCounts: {},
            toolCallCountsByConv: {},
            toolCatalog: [],
        };

        const buildDeps = (): Partial<SidecarRuntimeDeps> => ({
            now: () => clockMs,
            homedir: () => dir,
            discoverLS: async () => ls,
            fetchFullUserStatus: async () => makeFullUserStatus(currentFraction),
            getAllTrajectories: async () => [idleTraj],
            getContextUsage: async (_ls, tr) => makeContextUsage(tr),
            refreshWorkflowImageUsage: async (_ls, u) => u,
            fetchTrajectoryGeneratorMetadata: async () => [],
            fetchTrajectoryGeneratorMetadataResult: async () => ({ ok: true, metadata: [] }),
            fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
            fetchOrchestratorSettings: async () => null,
            fetchUserQuotaSummary: async () => null,
            fetchAvailableModels: async () => null,
            processActivity: async () => false,
            fetchGM: async () => stableGmSummary,
            revealInOs: async () => {},
            inspectCdpLauncher: () => ({
                supported: false,
                platform: process.platform,
                installed: false,
                launcherPath: '',
                displayName: '',
                targetAppFound: false,
                safeTerminalCommand: '',
                noteEn: '',
                noteZh: '',
            }),
        });

        let rt: SidecarRuntimeProvider | null = createSidecarRuntimeProvider({
            version: '2.0.0',
            statePath,
            autoStart: false,
            disableCliScan: true,
            enableAutoUpdateCheck: false,
            enableAgyUsageAutoFallback: false,
            initialWorkspaceUris: ['file:///tmp/issue94-app-ws'],
            deps: buildDeps(),
        });
        disposables.push(async () => {
            if (rt) {
                await rt.dispose();
                rt = null;
            }
        });

        // Poll 1: initial hydration & commit
        await rt.pollNow(true);
        expect((await rt.getDurableState().flush()).committed).toBe(true);
        const baselineStats = readStorageStats(statePath);

        const diskSpy = spyStorageDiskWrites(dir);
        try {
            // 10 consecutive idle polls advancing clockMs by 12s each (120s total, crossing 30s & 60s boundaries)
            for (let i = 1; i <= 10; i++) {
                clockMs += 12_000;
                vi.setSystemTime(clockMs);
                await rt.pollNow(true);
                await rt.getDurableState().flush();
            }

            expect(diskSpy.writes).toEqual([]);
            expect(diskSpy.bytes).toBe(0);
            expect(readStorageStats(statePath)).toMatchObject({
                ino: baselineStats.ino,
                generationId: baselineStats.generationId,
                receiptsACount: baselineStats.receiptsACount,
            });

            // Live snapshot still reflects live runtime state & fresh in-memory lastSeen
            const liveSnap = await rt.getSnapshot({ subject: FIXTURE_SESSION, viewMode: 'aux' });
            const liveData = liveSnap.data as {
                monitorStatus?: { state?: string };
                accountSnapshots?: AccountSnapshot[];
            };
            expect(liveData.monitorStatus).toMatchObject({ state: 'active' });
            expect(liveData.accountSnapshots?.[0]?.lastSeen).toBe(new Date(clockMs).toISOString());
            expect(rt.getState().pollCount).toBe(11);
            expect(rt.getState().modelConfigs[0]?.quotaInfo?.remainingFraction).toBe(1.0);

            // Drop quota remainingFraction from 1.0 -> 0.8, run 1 poll + dispose()
            currentFraction = 0.8;
            clockMs += 12_000;
            vi.setSystemTime(clockMs);
            await rt.pollNow(true);
            await rt.dispose();
            rt = null;

            expect(diskSpy.bytes).toBeGreaterThan(0);
            const afterDropStats = readStorageStats(statePath);
            expect(afterDropStats.generationId).toBeGreaterThan(baselineStats.generationId);
        } finally {
            diskSpy.restore();
        }

        // Verify persisted 80% account snapshot and runway survive fresh restart
        const reloadedState = new DurableState(statePath, { debounceMs: 5 });
        try {
            const persistedSnaps = reloadedState.globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
            expect(persistedSnaps).toHaveLength(1);
            expect(persistedSnaps[0].resetPools[0].remainingPercent).toBe(80);
            expect(persistedSnaps[0].resetPools[0].hasUsage).toBe(true);

            const persistedRunway = reloadedState.globalBucket().get<SerializedQuotaRunwayState | null>('quotaRunwayState', null);
            expect(persistedRunway).not.toBeNull();
            const poolHistories = Object.values(persistedRunway!.pools);
            expect(poolHistories.length).toBeGreaterThan(0);
            expect(poolHistories.some(p => p.samples.some(s => Math.abs(s.remainingFraction - 0.8) < 1e-6))).toBe(true);
        } finally {
            reloadedState.dispose();
        }

        // Also verify a fresh second createSidecarRuntimeProvider hydrates the persisted 80% state
        const rt2 = createSidecarRuntimeProvider({
            version: '2.0.0',
            statePath,
            autoStart: false,
            disableCliScan: true,
            enableAutoUpdateCheck: false,
            enableAgyUsageAutoFallback: false,
            initialWorkspaceUris: ['file:///tmp/issue94-app-ws'],
            deps: buildDeps(),
        });
        disposables.push(() => rt2.dispose());
        expect(rt2.getState().modelConfigs[0]?.quotaInfo?.remainingFraction).toBeCloseTo(0.8, 6);
        const rt2Snaps = rt2.getDurableState().globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
        expect(rt2Snaps[0]?.resetPools[0]?.remainingPercent).toBe(80);
    });

    it('5. Antigravity IDE poll persistence workflow: 0 disk commits and 0 redundant Memento writes across 120s idle polling, genuine updates persist and survive reload', async () => {
        let clockMs = BASE_TIME_MS;
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(clockMs);

        const dir = makeTempDir('acm-issue94-ide-');
        const statePath = path.join(dir, 'state-v1.json');
        const durable = new DurableState(statePath, { debounceMs: 5 });
        disposables.push(() => durable.dispose());

        const mementoFallback = new InMemoryStateBucket();
        const mementoUpdateSpy = vi.spyOn(mementoFallback, 'update');

        // Match IDE's exact bucket topology from src/extension.ts:
        // - durableGlobalState (backed by DurableState + VS Code Memento fallback)
        // - durableFileGlobalState (file-only bucket for accountSnapshots & runways)
        // - boundWorkspace + MonitorStore
        const durableGlobalState = durable.globalBucket(mementoFallback);
        const durableFileGlobalState = durable.globalBucket();
        const monitorStore = new MonitorStore('ide:issue94-window');
        const boundWs = monitorStore.bindWorkspace(durable, ['file:///tmp/issue94-ide-ws']);

        const quotaTracker = new QuotaTracker(durableGlobalState);
        const quotaRunwayTracker = new QuotaRunwayTracker();

        const QUOTA_RUNWAY_PERSIST_INTERVAL_MS = 30_000;
        const QUOTA_RUNWAY_IDLE_HEARTBEAT_MS = 15 * 60_000;
        let lastRunwayPersistMs = 0;
        let lastRunwaySubstantiveSig: string | null = null;

        const computeRunwaySubstantiveSig = (snap: SerializedQuotaRunwayState): string => JSON.stringify({
            pools: Object.entries(snap.pools)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([k, p]) => [
                    k,
                    p.samples.length,
                    p.samples.at(-1)?.remainingFraction ?? null,
                    p.samples.at(-1)?.resetTimeMs ?? null,
                    p.lastResetTimeMs ?? null,
                    p.recoveredAtMs ?? null,
                ]),
            weekly: Object.entries(snap.weeklyBuckets ?? {})
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([k, s]) => {
                    const lastB = s.buckets.at(-1);
                    return [
                        k,
                        s.key,
                        s.lastFraction ?? null,
                        s.lastResetTimeMs ?? null,
                        s.offlineGapCount,
                        s.fractionalResetCount,
                        s.buckets.length,
                        lastB
                            ? {
                                h: lastB.hourEpoch,
                                d: lastB.localDateKey,
                                o: lastB.utcOffsetMin,
                                sf: lastB.startFraction,
                                ef: lastB.endFraction,
                                bf: lastB.burnFraction,
                                ua: lastB.hasUserActivity,
                                am: lastB.activeMs,
                                s: lastB.surfaces,
                            }
                            : null,
                    ];
                }),
        });

        const ideTraj = makeIdleTrajectory({
            cascadeId: 'conv-ide-issue94',
            workspaceUris: ['file:///tmp/issue94-ide-ws'],
            gitRootUri: 'file:///tmp/issue94-ide-ws',
        });

        const runIdePoll = async (
            fraction: number,
            contextUsed = 48_000,
            forceRunwayPersist = false,
            language: 'en' | 'zh' = 'en',
        ) => {
            const configs = makeModelConfigs(fraction);
            const usage = makeContextUsage(ideTraj, { contextUsed });

            const pendingUpdates: Array<PromiseLike<void>> = [
                durableGlobalState.update('cachedModelConfigs', cachedQuotaConfigs(configs)),
                durableGlobalState.update('cachedPlanName', 'Google AI Pro'),
                durableGlobalState.update('cachedTierName', 'Pro'),
                durableGlobalState.update('languagePreference', language),
                durableFileGlobalState.update('accountSnapshots', [
                    makeAccountSnapshot({
                        lastSeen: new Date(clockMs).toISOString(),
                        resetPools: [
                            {
                                resetTime: RESET_TIME_ISO,
                                modelLabels: ['Gemini 3.1 Pro (High)'],
                                modelIds: ['MODEL_PLACEHOLDER_M37'],
                                hasUsage: fraction < 1.0,
                                remainingPercent: Math.round(fraction * 100),
                            },
                        ],
                    }),
                ]),
            ];

            quotaTracker.processUpdate(configs, undefined, 'alice@example.com');

            quotaRunwayTracker.record('gemini', fraction, clockMs, RESET_TIME_MS);
            quotaRunwayTracker.recordWeeklyObservation({
                account: 'alice@example.com',
                pool: 'gemini',
                window: '5h',
                remainingFraction: fraction,
                timestampMs: clockMs,
                resetTimeMs: RESET_TIME_MS,
                userActivityEvidence: fraction < 1.0,
                surface: 'ide',
            });

            const snap = quotaRunwayTracker.serialize();
            const sig = computeRunwaySubstantiveSig(snap);
            const substantiveChanged = lastRunwaySubstantiveSig === null || sig !== lastRunwaySubstantiveSig;
            const minIntervalMs = substantiveChanged
                ? QUOTA_RUNWAY_PERSIST_INTERVAL_MS
                : QUOTA_RUNWAY_IDLE_HEARTBEAT_MS;
            if (forceRunwayPersist || lastRunwayPersistMs === 0 || (clockMs - lastRunwayPersistMs) >= minIntervalMs) {
                pendingUpdates.push(durableFileGlobalState.update('quotaRunwayState', snap));
                if (snap.weeklyBuckets && Object.keys(snap.weeklyBuckets).length > 0) {
                    pendingUpdates.push(durableFileGlobalState.update('quotaRunwayWeeklyBuckets', snap.weeklyBuckets));
                }
                lastRunwaySubstantiveSig = sig;
                lastRunwayPersistMs = clockMs;
            }

            monitorStore.record([usage], usage.cascadeId, boundWs.scope);
            pendingUpdates.push(boundWs.update('lastKnownModel', usage.model));
            await Promise.all(pendingUpdates);
            await durable.flush();
        };

        // Poll 1: initial hydration & disk commit
        await runIdePoll(1.0);
        const baselineStats = readStorageStats(statePath);
        expect(mementoUpdateSpy).toHaveBeenCalled();

        mementoUpdateSpy.mockClear();
        const diskSpy = spyStorageDiskWrites(dir);
        try {
            // 10 consecutive idle polls x 12s = 120s total
            for (let i = 1; i <= 10; i++) {
                clockMs += 12_000;
                vi.setSystemTime(clockMs);
                await runIdePoll(1.0);
            }

            expect(diskSpy.writes).toEqual([]);
            expect(diskSpy.bytes).toBe(0);
            expect(mementoUpdateSpy).not.toHaveBeenCalled();
            expect(readStorageStats(statePath)).toMatchObject({
                ino: baselineStats.ino,
                generationId: baselineStats.generationId,
                receiptsACount: baselineStats.receiptsACount,
            });

            // Genuine quota & usage update -> commits to disk, updates allowlisted Memento, survives reload
            clockMs += 12_000;
            vi.setSystemTime(clockMs);
            await runIdePoll(0.8, 96_000, true, 'zh');

            expect(diskSpy.bytes).toBeGreaterThan(0);
            expect(mementoUpdateSpy).toHaveBeenCalledTimes(1);
            expect(mementoUpdateSpy).toHaveBeenCalledWith('languagePreference', 'zh');
            expect(readStorageStats(statePath).generationId).toBeGreaterThan(baselineStats.generationId);
        } finally {
            diskSpy.restore();
        }

        const reloaded = new DurableState(statePath, { debounceMs: 5 });
        try {
            const reloadedSnaps = reloaded.globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
            expect(reloadedSnaps).toHaveLength(1);
            expect(reloadedSnaps[0].resetPools[0].remainingPercent).toBe(80);
            expect(reloadedSnaps[0].resetPools[0].hasUsage).toBe(true);

            const reloadedQuota = new QuotaTracker(reloaded.globalBucket());
            const activeSessions = reloadedQuota.getActiveSessions().filter(s => s.accountEmail === 'alice@example.com');
            expect(activeSessions).toHaveLength(1);
            expect(activeSessions[0].snapshots.at(-1)?.percent).toBe(80);

            const reloadedRunway = reloaded.globalBucket().get<SerializedQuotaRunwayState | null>('quotaRunwayState', null);
            expect(reloadedRunway?.pools.gemini?.samples.at(-1)?.remainingFraction).toBeCloseTo(0.8, 6);

            const reloadedStore = new MonitorStore('ide:issue94-reload');
            reloadedStore.bindWorkspace(reloaded, ['file:///tmp/issue94-ide-ws']);
            expect(reloadedStore.restore().currentUsage?.contextUsed).toBe(96_000);
        } finally {
            reloaded.dispose();
        }
    });
});

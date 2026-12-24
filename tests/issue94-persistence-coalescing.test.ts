import { makeGeminiProUsage } from './helpers/host-sync';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSidecarRuntimeProvider, type SidecarRuntimeDeps } from '../src/app/sidecar-runtime';
import { loadGeneration, namespaceIO } from '../src/core/sharded-json-store';
import type { LSInfo } from '../src/discovery';
import { DurableState } from '../src/durable-state';
import { GMTracker } from '../src/gm-tracker';
import type { FullUserStatus, ModelConfig } from '../src/models';
import { MonitorStore } from '../src/monitor-store';
import type { SerializedQuotaRunwayState } from '../src/quota-runway';
import { cachedQuotaConfigs, QuotaTracker } from '../src/quota-tracker';
import type { ContextUsage, TrajectorySummary } from '../src/tracker';
import type { AccountSnapshot } from '../src/webview-account-popover';
import { InMemoryStateBucket, makeModelConfig, makeUserStatusInfo } from './helpers/factories';

const rpcCallMock = vi.fn();
vi.mock('../src/rpc-client', () => ({
    rpcCall: (...args: unknown[]) => rpcCallMock(...args),
}));

const BASE_TIME_MS = Date.parse('2026-11-27T10:00:00.000Z');
const RESET_TIME_ISO = '2026-11-27T15:00:00.000Z';
const key = 'accountSnapshots';
const email = 'alice@example.com';
const iso = (seconds: number) => new Date(BASE_TIME_MS + seconds * 1000).toISOString();

let dir: string;
let file: string;
let root: string;
const writers: DurableState[] = [];
function open() {
    const writer = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
    writers.push(writer);
    return writer;
}

beforeEach(() => {
    rpcCallMock.mockReset();
    dir = fs.mkdtempSync(join(tmpdir(), 'acm-issue94-'));
    file = join(dir, 'state-v1.json');
    root = join(dir, 'telemetry-v2');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(BASE_TIME_MS);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    while (writers.length) { writers.pop()!.dispose(); }
    fs.rmSync(dir, { recursive: true, force: true });
});

// Count attempted file writes, including transient locks and failed publishes.
// Checking only the final generation would miss write-and-delete churn.
function watchWrites() {
    const openFile = vi.spyOn(fs.promises, 'open');
    const write = vi.spyOn(fs.promises, 'writeFile');
    const writeSync = vi.spyOn(fs, 'writeFileSync');
    const underRoot = (name: unknown) => String(name).startsWith(dir + sep);
    return () => [
        ...openFile.mock.calls.filter(([name, flags]) => underRoot(name) && flags !== 'r'),
        ...write.mock.calls.filter(([name]) => underRoot(name)),
        ...writeSync.mock.calls.filter(([name]) => underRoot(name)),
    ];
}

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

function makeModelConfigs(remainingFraction = 1): ModelConfig[] {
    return [makeModelConfig('MODEL_PLACEHOLDER_M37', {
        label: 'Gemini 3.1 Pro (High)', quotaInfo: { remainingFraction, resetTime: RESET_TIME_ISO },
    })];
}

function makeFullUserStatus(remainingFraction: number): FullUserStatus {
    return { configs: makeModelConfigs(remainingFraction), userInfo: makeUserStatusInfo({ email }) };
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
    return makeGeminiProUsage(traj, {
        trajectoryId: traj.trajectoryId,
        contextUsed: 48_000,
        totalOutputTokens: 1_800,
        totalToolCallOutputTokens: 3_200,
        usagePercent: 18.75,
        ...overrides,
    });
}

function usageBatch(project: number): ContextUsage[] {
    const uri = 'file:///synthetic/project-' + project;
    return Array.from({ length: 180 }, (_, i) => makeContextUsage(makeIdleTrajectory({
        cascadeId: 'conv-' + project + '-' + i,
        trajectoryId: 'traj-' + project + '-' + i,
        workspaceUris: [uri], gitRootUri: uri,
    })));
}

it('skips idle writes on a large store, carries lastSeen on real changes and commits at 30 minutes', async () => {
    const writer = open();
    const batch = Array.from({ length: 10 }, (_, index) => usageBatch(index));
    expect(Buffer.byteLength(JSON.stringify(batch))).toBeGreaterThan(1_500_000);
    for (const usages of batch) {
        const monitor = new MonitorStore();
        monitor.bindWorkspace(writer, [usages[0].gitRootUri!]);
        monitor.record(usages, usages[0].cascadeId);
    }
    const save = async (seconds: number) => {
        const lastSeen = iso(seconds);
        const value = [makeAccountSnapshot({ lastSeen })];
        expect((await writer.updateGlobalWithReceipt(key, value)).committed).toBe(true);
        expect((await writer.flush()).committed).toBe(true);
        expect(read(writer).lastSeen).toBe(lastSeen);
    };
    const read = (store = open()) => store.globalBucket().get<AccountSnapshot[]>(key, [])[0];
    await save(0);
    const before = loadGeneration(root)!;
    const writes = watchWrites();
    for (const delta of [0, 15, 15, 120, 1799]) { await save(delta); }
    expect(writes()).toEqual([]);
    expect(read().lastSeen).toBe(iso(0));

    await writer.globalBucket().update('cachedPlanName', 'Updated');
    expect(read().lastSeen).toBe(iso(1799));
    expect(writes().length).toBeGreaterThan(0);
    await save(1799 + 1800);
    expect(read().lastSeen).toBe(iso(1799 + 1800));
    const after = loadGeneration(root)!;
    expect(after.receipt.generation).toBe(before.receipt.generation + 2);
    expect(after.manifest.shardPaths).toEqual(before.manifest.shardPaths);
    const monitor = new MonitorStore();
    monitor.bindWorkspace(open(), [batch[9][0].gitRootUri!]);
    expect(monitor.restore().allUsages).toHaveLength(180);
    expect(monitor.restore().currentUsage?.cascadeId).toBe(batch[9][0].cascadeId);
});

it('keeps the weekly mirror on the telemetry timer until a settings update or flush', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const writer = new DurableState(file);
    writers.push(writer);
    const runway = writer.updateGlobalWithReceipt('quotaRunwayState', { version: 1, pools: {} });
    const weekly = writer.updateGlobalWithReceipt('quotaRunwayWeeklyBuckets', {});
    vi.advanceTimersByTime(500);
    // A 150 ms settings timer would already have started the first commit.
    expect(vi.getTimerCount()).toBe(1);
    vi.useRealTimers();
    const setting = writer.updateGlobalWithReceipt('cachedPlanName', 'Updated');
    await writer.flush();
    for (const result of await Promise.all([runway, weekly, setting])) { expect(result.committed).toBe(true); }
    expect(loadGeneration(root)?.receipt.generation).toBe(1);
});

it('reuses medium workspace snapshots across quota commits below the control size limit', async () => {
    const writer = open();
    const batches = Array.from({ length: 4 }, (_, i) => usageBatch(i).slice(0, 44));
    const maps = () => Object.entries(loadGeneration(root)!.manifest.shardPaths)
        .filter(([name]) => name.startsWith('telemetry-v2/workspace-snapshots/'));
    const inline = Buffer.byteLength(JSON.stringify(batches));
    expect(inline).toBeGreaterThan(128 * 1024);
    expect(inline).toBeLessThan(750_000);
    for (const [i, batch] of batches.entries()) {
        const monitor = new MonitorStore();
        monitor.bindWorkspace(writer, [batch[0].gitRootUri!]);
        monitor.record(batch, batch[0].cascadeId);
        expect((await writer.flush()).committed).toBe(true);
        if (i === 0) { expect(maps()).toHaveLength(0); }
    }
    const before = maps();
    expect(before).toHaveLength(batches.length);
    expect(fs.statSync(file).size).toBeLessThan(128 * 1024);
    await writer.globalBucket().update('quotaHistory', []);
    expect(maps()).toEqual(before);
    const reader = open();
    for (const batch of batches) {
        const monitor = new MonitorStore();
        monitor.bindWorkspace(reader, [batch[0].gitRootUri!]);
        expect(monitor.restore().allUsages).toHaveLength(batch.length);
        expect(monitor.restore().currentUsage?.cascadeId).toBe(batch[0].cascadeId);
    }
});

it('migrates oversized v1 snapshots intact after an interrupted publish and refuses a damaged shard', async () => {
    const workspaces = Object.fromEntries(Array.from({ length: 10 }, (_, index) => {
        const usages = usageBatch(index);
        return [usages[0].gitRootUri!, { monitorSnapshotState: {
            version: 1, currentCascadeId: usages[0].cascadeId,
            snapshots: Object.fromEntries(usages.map(usage => [usage.cascadeId, usage])),
        } }];
    }));
    const original = JSON.stringify({ version: 1, global: {}, workspaces });
    fs.writeFileSync(file, original);
    const writer = open();
    const publish = namespaceIO.replace;
    let interrupted = false;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(namespaceIO, 'replace').mockImplementation(async (temp, target) => {
        if (!interrupted && target.startsWith(join(root, 'records') + sep)) {
            interrupted = true;
            throw new Error('simulated publication failure');
        }
        await publish(temp, target);
    });
    expect((await writer.updateGlobalWithReceipt('languagePreference', 'zh')).committed).toBe(false);
    expect(interrupted).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe(original);
    expect((await writer.flush()).committed).toBe(true);
    expect(fs.statSync(file).size).toBeLessThanOrEqual(1_500_000);
    const rollback = JSON.parse(gunzipSync(fs.readFileSync(join(root, 'v1-rollback.json.gz'))).toString('utf8'));
    const reopened = open();
    for (const id of Object.keys(workspaces)) {
        const saved = reopened.workspaceBucket(id).get('monitorSnapshotState', null);
        const expected = rollback.workspaces[id].monitorSnapshotState;
        expect(Object.keys(expected.snapshots)).toHaveLength(180);
        expect(saved).toEqual(expected);
    }
    const paths = Object.entries(loadGeneration(root)!.manifest.shardPaths)
        .filter(([key]) => key.startsWith('telemetry-v2/workspace-snapshots/'));
    expect(paths).toHaveLength(10); // A legacy workspace and its bound copy share one map.
    const first = join(root, paths[0][1]);
    const backup = fs.readFileSync(first);
    const control = fs.readFileSync(file);
    fs.writeFileSync(first, 'damaged');
    expect(() => open()).toThrow();
    expect((await writer.updateGlobalWithReceipt('languagePreference', 'en')).committed).toBe(false);
    expect(fs.readFileSync(file)).toEqual(control);
    fs.writeFileSync(first, backup);
    expect((await writer.flush()).committed).toBe(true);
    expect(open().globalBucket().get('languagePreference', '')).toBe('en');
});

it('commits quota, credit, plan, activity and membership changes inside the idle window', async () => {
    const writer = open();
    let account = makeAccountSnapshot({ name: '' });
    const save = async (snapshots: AccountSnapshot[]) => {
        expect((await writer.updateGlobalWithReceipt(key, snapshots)).committed).toBe(true);
        expect(open().globalBucket().get(key, [])).toEqual(snapshots);
    };
    await save([account]);
    const updates: Partial<AccountSnapshot>[] = [
        { resetPools: [{ ...account.resetPools[0], remainingPercent: 80, hasUsage: true }] },
        { credits: [{ creditType: 'GOOGLE_ONE_AI', creditAmount: 750 }] },
        { planName: 'Google AI Ultra' },
        { isActive: false },
    ];
    for (const [index, patch] of updates.entries()) {
        account = { ...account, ...patch, lastSeen: iso(index + 1) };
        await save([account]);
    }
    await save([account, makeAccountSnapshot({ email: 'bob@example.com', name: '' })]);
    await save([account]);
});

it('does not rewrite stable IDE settings, workspace or quota samples and mirrors only changed preferences', async () => {
    const writer = open();
    const fallback = new InMemoryStateBucket();
    const mirror = vi.spyOn(fallback, 'update');
    const bucket = writer.globalBucket(fallback);
    const update = vi.spyOn(bucket, 'update');
    const quota = new QuotaTracker(bucket);
    const monitor = new MonitorStore();
    const roots = ['file:///synthetic/ide'];
    const bound = monitor.bindWorkspace(writer, roots);
    const poll = async (fraction = 1, contextUsed = 48_000, language = 'en') => {
        const configs = makeModelConfigs(fraction);
        const usage = makeContextUsage(makeIdleTrajectory(), { contextUsed });
        quota.processUpdate(configs, undefined, email);
        monitor.record([usage], usage.cascadeId);
        await Promise.all([
            bucket.update('cachedModelConfigs', cachedQuotaConfigs(configs)),
            bucket.update('languagePreference', language),
            bound.update('lastKnownModel', usage.model),
        ]);
        expect((await writer.flush()).committed).toBe(true);
    };
    await poll();
    expect(mirror.mock.calls).toEqual([['languagePreference', 'en']]);
    mirror.mockClear();
    update.mockClear();
    const writes = watchWrites();
    for (let step = 1; step <= 15; step++) {
        vi.setSystemTime(BASE_TIME_MS + step * 12_000);
        await poll();
    }
    expect(writes()).toEqual([]);
    expect(mirror).not.toHaveBeenCalled();
    expect(update.mock.calls.some(([name]) => name.startsWith('quota'))).toBe(false);

    await poll(0.8, 96_000, 'zh');
    expect(mirror.mock.calls).toEqual([['languagePreference', 'zh']]);
    const reader = open();
    const sessions = new QuotaTracker(reader.globalBucket()).getActiveSessions();
    expect(sessions.find(item => item.accountEmail === email)?.snapshots.at(-1)?.percent).toBe(80);
    const reopened = new MonitorStore();
    reopened.bindWorkspace(reader, roots);
    expect(reopened.restore().currentUsage?.contextUsed).toBe(96_000);
});

it('keeps the GM fetch time on idle skips and probes, then advances it on a new call', async () => {
    const ls = makeMockLS();
    const tracker = new GMTracker();
    const call = (step: number, seconds: number) => ({
        executionId: 'exec-' + step, stepIndices: [step],
        chatModel: {
            model: 'MODEL_PLACEHOLDER_M37', responseModel: 'gemini-3.1-pro-high',
            usage: { inputTokens: '4000', outputTokens: '500', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI' },
            chatStartMetadata: { createdAt: iso(seconds), startStepIndex: step },
        },
    });
    const calls = [call(1, -300)];
    rpcCallMock.mockImplementation(async (_ls: unknown, endpoint: string) => {
        if (endpoint === 'GetCascadeTrajectoryGeneratorMetadata') { return { generatorMetadata: calls }; }
        if (endpoint === 'GetCascadeTrajectory') { return { trajectory: { steps: [], generatorMetadata: calls } }; }
        return {};
    });
    const idle = { ...makeIdleTrajectory(), title: '', stepCount: 2, lastModifiedTime: iso(-300) };
    await tracker.fetchAll(ls, []);
    for (const seconds of [0, 12, 77]) {
        vi.setSystemTime(BASE_TIME_MS + seconds * 1000);
        expect(await tracker.fetchAll(ls, [idle], idle.cascadeId)).toMatchObject({ totalCalls: 1, fetchedAt: iso(0) });
        expect(tracker.serialize().summary?.fetchedAt).toBe(iso(0));
    }
    calls.push(call(3, 90));
    vi.setSystemTime(BASE_TIME_MS + 90_000);
    const changed = { ...idle, stepCount: 4, lastModifiedTime: iso(90) };
    expect(await tracker.fetchAll(ls, [changed], idle.cascadeId)).toMatchObject({ totalCalls: 2, fetchedAt: iso(90) });
});

it('keeps the App live during 120 idle seconds and persists a quota drop on shutdown', async () => {
    const ls = makeMockLS();
    const idleTraj = makeIdleTrajectory();
    const stableGmSummary = await new GMTracker().fetchAll(ls, []);
    let currentFraction = 1;
    const deps: Partial<SidecarRuntimeDeps> = {
        now: () => Date.now(),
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
    };
    const start = () => createSidecarRuntimeProvider({
        version: '2.0.0', statePath: file, autoStart: false,
        disableCliScan: true, enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        initialWorkspaceUris: idleTraj.workspaceUris, deps,
    });
    const rt = start();
    try {
        await rt.pollNow(true);
        expect((await rt.getDurableState().flush()).committed).toBe(true);
        const writes = watchWrites();
        for (let step = 1; step <= 10; step++) {
            vi.setSystemTime(BASE_TIME_MS + step * 12_000);
            await rt.pollNow(true);
            expect((await rt.getDurableState().flush()).committed).toBe(true);
        }
        expect(writes()).toEqual([]);
        const subject = { verifiedPrincipalId: 'fixture', sessionId: 'panel', boundWindowId: 'fixture-window' };
        const snapshot = await rt.getSnapshot({ subject, viewMode: 'aux' });
        expect(snapshot.data).toMatchObject({
            monitorStatus: { state: 'active' }, accountSnapshots: [{ lastSeen: iso(120) }],
        });
        currentFraction = 0.8;
        vi.setSystemTime(BASE_TIME_MS + 132_000);
        await rt.pollNow(true);
    } finally { await rt.dispose(); }

    const restarted = start();
    try {
        expect(restarted.getState().modelConfigs[0]?.quotaInfo?.remainingFraction).toBeCloseTo(0.8);
        const bucket = restarted.getDurableState().globalBucket();
        expect(bucket.get(key, [])).toMatchObject([{ resetPools: [{ remainingPercent: 80, hasUsage: true }] }]);
        const runway = bucket.get<SerializedQuotaRunwayState | null>('quotaRunwayState', null);
        expect(Object.values(runway!.pools).some(pool => pool.samples.some(sample => sample.remainingFraction === 0.8))).toBe(true);
    } finally { await restarted.dispose(); }
});

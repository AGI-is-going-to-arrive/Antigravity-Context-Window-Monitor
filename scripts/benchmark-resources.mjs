#!/usr/bin/env node
// Offline, differential resource benchmark. See docs/native-monitor.md.
// Usage: node scripts/benchmark-resources.mjs /path/to/v2.0.1 [rounds] [case,...]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(import.meta.url);
const require = createRequire(script);
const stamp = Date.UTC(2026, 11, 17, 12);
const iso = ms => new Date(ms).toISOString();
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const model = 'MODEL_PLACEHOLDER_M16';
const cases = {
    timelineSmall: 50, timeline: 2000, parallel: 500, settled: 3000, trajectory: 3000, turns: 8192,
    hostPoll: 1024, hostPollTools: 160, hostTracked: 512, hostTrackedTools: 160, hostIdle: 192, hostBatch: 192,
    hostPanel: 64, hostPanelZh: 64, hostPanelBoth: 64, hostPanelFullTools: 192, hostOverlay: 1024,
    primary: 4096, gmIdle: 1152, gmView: 1152, gmPersist: 1152, read: 5000,
    ingest: 2048, pool: 2048, settle: 2048, unpriced: 4096, priced: 2048, legacy: 2048,
    late: 4096, quota: 4096, quotaSteady: 4096, quotaLoop: 4096, quotaUpdate: 4096,
    merge: 6000, projection: 1024, provisional: 1024, commit: 192, repeat: 192, commitNext: 192, commitSmall: 12, reopen: 384,
};

async function compile(root, out, host = false) {
    const { build } = require('esbuild');
    assert.equal(JSON.parse(readFileSync(join(root, 'package.json'))).version, '2.0.1');
    const modules = ['gm/parser', 'gm/types', 'gm/tracker', 'gm/summary', 'activity/tracker',
        'core/v2-state-projection', 'daily-ledger', 'daily-store', 'telemetry-metrics',
        'core/quota-cap-runtime', 'durable-state', 'core/sharded-json-store', 'turn-diagnostics'];
    if (host) { modules.push('app/sidecar-runtime', '../tests/helpers/host-sync'); }
    await build({
        stdin: { resolveDir: root, contents: modules.map(m => `export * from "./src/${m}";`).join('\n') },
        bundle: true, platform: 'node', format: 'cjs', target: 'node20', minify: true, outfile: out,
        external: ['vscode', 'node:sqlite'],
        plugins: [{ name: 'fixture-rpc', setup(b) {
            b.onLoad({ filter: /[/\\]rpc-client\.ts$/ }, () => ({
                contents: 'export const rpcCall = (...args) => globalThis.fixtureRpc(...args);'
                    + 'export const rpcStreamFirstFrame = () => { throw Error("Unexpected stream") };',
            }));
        } }],
    });
}

function raw(i, modelId = model, executionId = 'turn-' + i) {
    return {
        executionId, stepIndices: [i * 2],
        chatModel: { model: modelId, usage: { inputTokens: 1024 + i, outputTokens: 201, cacheReadTokens: 128 },
            stopReason: 'STOP_REASON_STOP_PATTERN', chatStartMetadata: { createdAt: iso(stamp - 7_200_000 + i * 1000) } },
    };
}

function entries(api, n, id = model, offset = 0) {
    return Array.from({ length: n }, (_, k) => {
        const i = k + offset;
        const cascadeId = 'session-' + i % 8;
        const call = api.parseGMEntry(raw(i, id));
        Object.assign(call, { accountEmail: 'reader', createdAt: iso(stamp - 6_600_000 + i * 250),
            ttftSeconds: 0.28, streamingSeconds: 1.8 });
        return { call, cascadeId, dedupKey: api.ledgerDedupKey(cascadeId, call), surface: 'app', execStepOrdinal: 0 };
    });
}

function buildLedger(api, records) {
    const ledger = new api.DailyLedger();
    assert.equal(ledger.recordCalls(records), records.length);
    return ledger;
}

function activity(api, n, sessions) {
    const rows = Array.from({ length: sessions }, (_, j) => ({
        cascadeId: 'session-' + j, stepCount: n, status: 'CASCADE_RUN_STATUS_RUNNING',
    }));
    const pages = new Map(rows.map(({ cascadeId }, j) => [cascadeId, Array.from({ length: n }, (_, i) => {
        const metadata = { generatorModel: model, createdAt: iso(stamp + i * 1000 + j) };
        if (i % 10 === 0) { return { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata, userInput: { items: [{ text: 'Request ' + i }] } }; }
        return i % 2
            ? { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', metadata, plannerResponse: { response: 'Step ' + i } }
            : { type: 'CORTEX_STEP_TYPE_VIEW_FILE', metadata, viewFile: { absolutePathUri: 'file:///demo/' + i } };
    })]));
    globalThis.fixtureRpc = async (_ls, _method, q) => ({ steps: pages.get(q.cascadeId).slice(q.startIndex, q.endIndex) });
    const tracker = new api.ActivityTracker();
    return {
        run: () => tracker.processTrajectories({}, rows),
        output: value => {
            const summary = tracker.getSummary();
            assert.equal(summary.recentSteps.length, n * sessions);
            return [value, summary, tracker.serialize(Buffer.alloc(32, 7))];
        },
    };
}

async function metadata(api, n, name) {
    const light = Array.from({ length: n }, (_, i) => raw(i, 'gemini-3.7-flash', 'turn-' + Math.floor(i / 13)));
    const messagePrompts = light.map(({ stepIndices }, i) => ({
        source: 'CHAT_MESSAGE_SOURCE_SYSTEM', stepIdx: stepIndices[0], prompt: 'Review the offline fixture, step ' + i,
        toolCalls: [{ name: 'readFile' }],
    }));
    const full = light.map((r, i) => i ? r : { ...r, chatModel: { ...r.chatModel, messagePrompts } });
    let requests = 0;
    globalThis.fixtureRpc = async (_ls, method) => {
        requests++;
        if (method === 'GetCascadeTrajectoryGeneratorMetadata') { return { generatorMetadata: light }; }
        if (method === 'GetCascadeTrajectory') { return { trajectory: { generatorMetadata: full, steps: [] } }; }
        throw new Error('Unexpected RPC');
    };
    const tracker = new api.GMTracker({ now: () => stamp });
    const tick = () => tracker.fetchAll({}, [{
        cascadeId: 'fixture', title: 'Offline', stepCount: 2 * n, status: 'CASCADE_RUN_STATUS_IDLE',
    }]);
    await tracker.fetchAll({}, []);
    await tick();
    assert.equal(requests, 2);
    const view = () => tracker.getUiSummary('readonly');
    const summary = name === 'gmPersist' ? tracker.getDetailedSummary('readonly') : null;
    return {
        run: name === 'gmIdle' ? tick : name === 'gmView' ? view : () => api.slimSummaryForPersistence(summary, 'readonly'),
        output: result => {
            assert.equal(requests, 2);
            const calls = result.conversations[0].calls;
            assert.equal(calls.length, n);
            assert.equal(calls[0].toolCallsByStep[2 * n - 2][0], 'readFile');
            // Hash every wire field without allocating a second expanded summary.
            return { ...result, conversations: result.conversations.map(c => ({ ...c, calls: c.calls.map(digest) })) };
        },
    };
}

function quota(api, n, name) {
    const start = stamp - 3_600_000;
    const models = [532, 402, 667, 318].map(x => 'MODEL_PLACEHOLDER_M' + x);
    const configs = models.map(id => ({
        model: id, label: id, supportsImages: false, allowedTiers: [], supportedMimeTypes: [],
        isRecommended: false, mimeTypeCount: 0, quotaInfo: { remainingFraction: 0.7, resetTime: iso(start + 18_000_000) },
    }));
    const steady = name !== 'quota';
    const quotaSummary = steady ? { groups: ['gemini', 'premium'].map(pool => ({
        pool,
        fiveHour: { remainingFraction: 0.95, resetTime: iso(start + 18_000_000), resetAt: start + 18_000_000 },
        weekly: { remainingFraction: 0.84, resetTime: iso(start + 604_800_000), resetAt: start + 604_800_000 },
    })) } : undefined;
    const coordinator = new api.QuotaCapStateCoordinator();
    const dailyLedger = new api.DailyLedger();
    const conversations = Array.from({ length: 8 }, (_, i) => ({ cascadeId: 'session-' + i, calls: [], isRunning: false }));
    const observe = nowMs => api.observeQuotaCapFromTelemetry({
        account: 'reader', estimator: coordinator.estimator, configs, dailyLedger, quotaSummary, gmSummary: { conversations },
        customPricing: {}, orchestratorPricingMode: 'mapped', nowMs,
    });
    assert.equal(observe(start), true);
    const batches = steady ? 16 : 1;
    for (let batch = 0; batch < batches; batch++) {
        const calls = [];
        for (let j = 0; j < n / batches; j++) {
            const i = batch * n / batches + j;
            const [entry] = entries(api, 1, models[i % 4], i);
            const c = entry.call;
            c.createdAt = iso(start + 1 + Math.floor(i * 3_600_000 / n));
            conversations[i % 8].calls.push(c);
            calls.push(entry);
        }
        assert.equal(dailyLedger.recordCalls(calls), n / batches);
        if (steady) {
            for (const g of quotaSummary.groups) {
                g.fiveHour.remainingFraction -= 0.01;
                g.weekly.remainingFraction -= 0.005;
            }
            assert.equal(observe(start + (batch + 1) * 225000), true);
        }
    }
    for (let i = 0; i < 3; i++) { assert.equal(observe(stamp + i * 5000), true); }
    if (steady) {
        const cycles = Object.values(coordinator.estimator.serialize().activeCycles);
        assert.equal(cycles.length, 4);
        assert.equal(cycles.reduce((n, c) => n + c.pricedCallCount, 0), n * 2);
    }
    if (name === 'quotaUpdate') { conversations[0].calls.at(-1).outputTokens++; }
    if (name === 'quotaLoop') {
        // Simulate 10 minutes of 5 s polls after 3 minutes of warmup.
        for (let i = 3; i < 36; i++) { assert.equal(observe(stamp + i * 5000), true); }
        return {
            run() {
                for (let i = 36; i < 156; i++) { assert.equal(observe(stamp + i * 5000), true); }
                return true;
            },
            output: value => [value, coordinator.estimator.serialize()],
        };
    }
    return {
        run: () => observe(stamp + 15000),
        output: value => [value, coordinator.estimator.serialize()],
    };
}

// A real commit, including projection, fsync, verification, and recovery.
// The wire shape is intentionally left identical for an unpatched 2.0.1.
async function disk(api, n, home, name) {
    const repeat = name === 'repeat';
    const path = join(home, 'state-v1.json');
    const store = new api.DurableState(path);
    const tools = Object.fromEntries(Array.from({ length: n }, (_, i) => [2 * i, ['readFile']]));
    const anchors = Array.from({ length: Math.ceil(n / 6) }, (_, i) => ({ stepIndex: 12 * i, text: 'offline' }));
    const calls = Array.from({ length: n }, (_, i) => ({
        ...api.parseGMEntry(raw(i)), toolCallsByStep: tools, userMessageAnchors: anchors,
    }));
    const summary = api.buildSummaryFromConversations([{
        cascadeId: 's1', calls, checkpointSummaries: [], totalSteps: n * 2, coveredSteps: n, coverageRate: 0.5,
    }], iso(stamp));
    async function run() {
        const pending = store.updateGlobalWithReceipt('gmDetailedSummary', api.slimSummaryForPersistence(summary, 'readonly'));
        const receipt = await store.flush();
        assert.equal(receipt.committed, true, receipt.failureCode);
        assert.equal((await pending).committed, true);
        return receipt.committed;
    }
    if (repeat || name === 'commitNext') { await run(); }
    if (name === 'commitNext') {
        // One corrected observation in an otherwise identical conversation.
        summary.conversations[0].calls[n - 1].outputTokens++;
        summary.totalOutputTokens++;
    }
    const files = () => readdirSync(home, { recursive: true }).map(f => join(home, f))
        .filter(f => statSync(f).isFile()).map(f => digest(readFileSync(f).toString('base64'))).sort();
    const previous = repeat ? files() : [];
    let publications = 0;
    const replace = api.namespaceIO.replace;
    api.namespaceIO.replace = async (...args) => {
        await replace(...args);
        publications++;
    };
    function read(reader) {
        const check = new reader.DurableState(path);
        try {
            const history = check.getRequestHistory();
            assert.equal(history[0].calls.length, n);
            const saved = check.globalBucket().get('gmDetailedSummary', null);
            assert.equal(saved.totalOutputTokens, summary.totalOutputTokens);
            assert.equal(saved.conversations[0].calls.at(-1).userMessageAnchors[0].text, '');
            return [saved, history];
        } finally { check.dispose(); }
    }
    return { run, output(_value, peer) {
        if (repeat) {
            assert.deepEqual(files(), previous);
            assert.equal(publications, 0);
        } else { assert(publications > 0); }
        const current = read(api);
        // Open this exact directory with the OTHER build. Verification runs
        // after timing so the second bundle does not inflate peak RSS.
        assert.equal(digest(read(require(peer))), digest(current), 'Cross-version reopen failed');
        return current;
    }, close() { api.namespaceIO.replace = replace; store.dispose(); } };
}

// Exercise the App host, not a replacement implementation. Only the external
// services use fixtures. All telemetry, storage and renderers run as shipped.
async function sidecar(api, n, home, name, advanceClock = false) {
    let now = stamp;
    if (advanceClock) { pinClock(() => now); }
    const trajectory = api.makeTrajectory();
    const user = api.makeMockUserStatus();
    const ls = api.makeMockLS();
    const idle = name === 'hostIdle' || name === 'hostBatch';
    const fullPanel = name === 'hostPanelFullTools';
    const tracked = idle || fullPanel || name.startsWith('hostTracked');
    let connected = !tracked;
    const light = Array.from({ length: n }, (_, i) => raw(i, 'MODEL_PLACEHOLDER_M535'));
    const prompts = light.map(row => ({
        source: 'CHAT_MESSAGE_SOURCE_SYSTEM', stepIdx: row.stepIndices[0], prompt: 'Read the test fixture',
        toolCalls: [{ name: 'readFile' }],
    }));
    const rich = idle || name.endsWith('Tools') ? light.map((row, i) => i ? row : {
        ...row, chatModel: { ...row.chatModel, messagePrompts: prompts },
    }) : light;
    const requests = [];
    globalThis.fixtureRpc = async (_ls, method) => {
        requests.push(method);
        if (!connected) { return { generatorMetadata: [], trajectory: { generatorMetadata: [], steps: [] } }; }
        if (method === 'GetCascadeTrajectoryGeneratorMetadata') { return { generatorMetadata: light }; }
        if (method === 'GetCascadeTrajectory') { return { trajectory: { generatorMetadata: rich, steps: [] } }; }
        throw new Error('Unexpected RPC: ' + method);
    };
    if (tracked) { trajectory.stepCount = 2 * n; }
    const tools = name === 'hostPollTools'
        ? Object.fromEntries(Array.from({ length: n }, (_, i) => [2 * i, ['readFile']])) : undefined;
    const calls = Array.from({ length: n }, (_, i) => ({
        ...api.parseGMEntry(raw(i, 'MODEL_PLACEHOLDER_M535')), createdAt: iso(stamp - 180000 + i),
        streamingSeconds: 1.2, ttftSeconds: 0.4, ...(tools && { toolCallsByStep: tools }),
    }));
    const gm = api.buildSummaryFromConversations([{
        cascadeId: trajectory.cascadeId, title: trajectory.summary, calls, checkpointSummaries: [],
        totalSteps: n * 2, coveredSteps: n, coverageRate: 0.5,
    }], iso(stamp));
    const status = () => ({
        state: 'disabled', topBarEnabled: false, composerEnabled: false, diagnosticCode: 'disabled',
        platformGuide: { platform: 'darwin', command: '', en: '', zh: '' },
    });
    // Pin only the display handle salt in this disposable worker so we can
    // compare every HTML byte, including session/account/workspace handles.
    const crypto = require('node:crypto');
    const randomBytes = crypto.randomBytes;
    const salt = require('node:test').mock.method(crypto, 'randomBytes', (size, ...rest) =>
        size === 16 && rest.length === 0 ? Buffer.alloc(16, 17) : randomBytes(size, ...rest));
    const app = api.createSidecarRuntimeProvider({
        autoStart: false, dataDir: home, brainDir: join(home, 'brain'), statePath: join(home, 'state-v1.json'),
        enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false, version: '2.0.1',
        deps: {
            homedir: () => home, now: () => now, discoverLS: async () => ls,
            fetchFullUserStatus: async () => user, fetchAvailableModels: async () => null,
            fetchOrchestratorSettings: async () => null, fetchUserQuotaSummary: async () => null,
            getAllTrajectories: async () => [trajectory], getContextUsage: async () => api.makeUsage(trajectory),
            refreshWorkflowImageUsage: async (_, u) => u, fetchTrajectoryGeneratorMetadata: async () => [],
            fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
            processActivity: async () => false, ...(tracked ? {} : { fetchGM: async () => gm }),
            cliUsageScanner: { scan: () => ({ days: [], available: true }) },
            createCdpOverlayManager: () => ({
                getStatus: status, setToggles: async () => status(), updatePayload: async () => status(), dispose: async () => {},
            }),
        },
    });
    salt.mock.restore();
    if (tracked) {
        // The tracker intentionally excludes pre-activation history. Start
        // with an empty conversation, then introduce model calls on the next poll.
        await app.pollNow(true);
        await app.getDurableState().flush();
        connected = true;
        if (idle) { trajectory.status = 'CASCADE_RUN_STATUS_IDLE'; }
        now += 60000;
    }
    await app.pollNow(true);
    await app.getDurableState().flush();
    now += 60000;
    if (tracked || name.startsWith('hostPoll')) {
        await app.pollNow(false);
        await app.getDurableState().flush();
        now += 60000;
    }
    let publications = 0, publishedBytes = 0;
    const touched = new Set();
    const replace = api.namespaceIO.replace;
    if (idle) {
        api.namespaceIO.replace = async (from, to) => {
            await replace(from, to);
            publications++;
            publishedBytes += statSync(to).size;
            touched.add(to);
        };
    }
    async function pollIdle() {
        publications = publishedBytes = 0;
        touched.clear();
        for (let i = 0; i < 32; ++i) {
            await app.pollNow(false);
            // The normal telemetry debounce (3 s) expires before the next
            // poll (15 s). Drain the writer to model that gap without sleeping.
            if (name === 'hostIdle') { assert.equal((await app.getDurableState().flush()).committed, true); }
            now += 15000;
        }
        assert.equal((await app.getDurableState().flush()).committed, true);
    }
    const run = idle ? pollIdle : name === 'hostOverlay' ? () => app.buildOverlayPayload()
        : name.startsWith('hostPanel') ? () => app.renderHtml({
            viewMode: fullPanel ? 'sidebar' : 'aux', pathname: fullPanel ? '/full' : '/', privacyMasked: name !== 'hostPanelZh',
            lang: name === 'hostPanelZh' ? 'zh' : name === 'hostPanelBoth' ? 'both' : 'en', isSidecarEnv: true, version: '2.0.1',
        }) : () => app.pollNow(false);
    let first = true;
    return { run, output(value) {
        const obs = app.getLatestObservation();
        const overlay = app.buildOverlayPayload();
        assert.equal(obs.usedTokens, 180000);
        // Time-dependent windows can legitimately age out. Compare all
        // subsequent observations and overlays by digest across both builds.
        if (first) { assert.equal(overlay.inputTokens, gm.totalInputTokens); }
        if (name.startsWith('hostPanel')) { assert(value.length > 100000); }
        if (tracked && first) {
            first = false;
            assert(requests.includes('GetCascadeTrajectoryGeneratorMetadata'));
            if (idle || name.endsWith('Tools')) { assert(requests.includes('GetCascadeTrajectory')); }
        }
        // Do not retain the RPC harness log over a long run.
        return [value, obs, overlay, advanceClock ? requests.splice(0) : requests];
    }, metrics: () => idle ? { publications, publishedBytes } : {},
    // Read back touched files outside the clock. Keep only a digest of the
    // synthetic relative names and file bytes. Concurrent renames can reorder.
    storageHash: () => digest([...touched].sort().map(file => [
        file.slice(home.length), statSync(file, { throwIfNoEntry: false })
            ? createHash('sha256').update(readFileSync(file)).digest('hex') : null,
    ])),
    close() { api.namespaceIO.replace = replace; return app.dispose(); } };
}

async function workload(api, name, n, home) {
    if (name.startsWith('host')) { return sidecar(api, n, home, name, name === 'hostIdle' || name === 'hostBatch'); }
    if (name === 'reopen') {
        let store;
        return {
            run: () => store = new api.DurableState(join(home, 'state-v1.json')),
            output() {
                const saved = store.globalBucket().get('gmDetailedSummary', null);
                assert.equal(saved.conversations[0].calls.length, n);
                return [saved, store.getRequestHistory()];
            },
            close: () => store.dispose(),
        };
    }
    if (name === 'turns') {
        const calls = Array.from({ length: n }, (_, i) => raw(i));
        return { run: () => api.analyzeTurnDiagnostics(calls) };
    }
    if (name.startsWith('commit') || name === 'repeat') { return disk(api, n, home, name); }
    if (name === 'parallel' || name.startsWith('timeline')) { return activity(api, n, name === 'parallel' ? 4 : 1); }
    if (name.startsWith('gm')) { return metadata(api, n, name); }
    if (name.startsWith('quota')) { return quota(api, n, name); }
    if (name === 'trajectory') {
        const calls = Array.from({ length: n }, (_, i) => api.parseGMEntry(raw(i, model, 'workflow')));
        const embedded = calls.map((c, i) => ({ ...c, stepIndices: [...c.stepIndices, i * 2 + 1], promptSnippet: 'row ' + i }));
        return { run: () => api.maybeEnrichCallsFromTrajectory(calls, embedded) };
    }
    if (name === 'primary') {
        const conversations = Array.from({ length: n / 8 }, (_, i) => ({
            cascadeId: 'topic-' + i,
            calls: Array.from({ length: 8 }, (_, k) => api.parseGMEntry(raw(8 * i + k))),
        }));
        const compute = api.computePrimaryTelemetry ?? api.computeTelemetrySummary;
        return { run: () => compute({ conversations, modelBreakdown: {} }, { activeCascadeId: 'topic-5' }).primary };
    }
    if (['read', 'settled', 'projection', 'provisional'].includes(name)) {
        const calls = Array.from({ length: n }, (_, i) => api.parseGMEntry(raw(i, model, 'workflow')));
        if (name === 'provisional') {
            calls.forEach((c, i) => Object.assign(c, { stepIndices: [], createdAt: '', inputTokens: 42, startStepIndex: i }));
        }
        const conversations = [{ cascadeId: 'session', calls, checkpointSummaries: [], totalSteps: n * 2, coveredSteps: n, coverageRate: 0.5 }];
        if (name === 'settled') { return { run: () => api.mergeConversationCallsLossless(conversations) }; }
        const state = { version: 1, workspaces: {}, global: {
            gmDetailedSummary: api.buildSummaryFromConversations(conversations, iso(stamp)),
        } };
        if (name === 'projection' || name === 'provisional') { return { run: () => api.projectV1State(state, Buffer.alloc(32, 9)) }; }
        const file = join(home, 'state-v1.json');
        require('node:fs').writeFileSync(file, JSON.stringify(state));
        const store = new api.DurableState(file);
        const bucket = store.globalBucket();
        assert.equal(bucket.get('gmDetailedSummary', null).conversations[0].calls.length, n);
        return { run: () => bucket.get('gmDetailedSummary', null), close: () => store.dispose() };
    }
    const entriesNow = entries(api, n, name === 'unpriced' ? 'MODEL_PLACEHOLDER_M9901' : model);
    if (name === 'merge') {
        const live = buildLedger(api, entriesNow).serialize();
        const previous = buildLedger(api, entries(api, n, model, n));
        previous.settleForQuotaReset([model], 'reader');
        const disk = previous.serialize();
        assert.equal(disk.settled[0].settledCalls.length, n);
        return { run: () => api.mergeDailyLedgerState3Way(undefined, disk, live) };
    }
    const ledger = name === 'ingest' ? new api.DailyLedger() : buildLedger(api, entriesNow);
    const legacy = entriesNow.map(row => ({ ...row, dedupKey: row.dedupKey.split('%7Cstep')[0] }));
    const archived = { modelNames: ['Synthetic'], recordedCallIds: legacy.map(x => x.dedupKey) };
    const recorded = name === 'late' ? ledger.serialize().accounts.reader.recordedCalls : [];
    const methods = {
        ingest: () => ledger.recordCallsDetailed(entriesNow),
        pool: () => ledger.hasActiveCallsForPool(['MODEL_PLACEHOLDER_M26'], 'reader'),
        settle: () => ledger.settleForQuotaReset([model], 'reader'),
        unpriced: () => ledger.reconcileRecordedCalls(entriesNow),
        priced: () => ledger.reconcileRecordedCalls(entriesNow),
        legacy: () => ledger.recordCallsDetailed(legacy),
        late: () => api.mergeLateCallsIntoCycle(archived, recorded),
    };
    return { run: methods[name], output: result => [result, ledger.serialize()] };
}

function pinClock(now) {
    const Clock = Date;
    globalThis.Date = class extends Clock {
        constructor(...args) { super(...(args.length ? args : [now()])); }
        static now() { return now(); }
    };
}

async function sample(file, name, home, peer) {
    pinClock(() => stamp);
    const api = require(file);
    const task = await workload(api, name, cases[name], home);
    global.gc();
    const start = process.memoryUsage();
    writeSync(1, '\n@@begin\n');
    const cpu = process.cpuUsage();
    const t = performance.now();
    const value = await task.run();
    const wallMs = performance.now() - t;
    const cost = process.cpuUsage(cpu);
    const peak = process.resourceUsage().maxRSS;
    global.gc();
    writeSync(1, '\n@@end\n');
    const retained = process.memoryUsage();
    const result = task.output ? task.output(value, peer) : value;
    assert.notEqual(result, undefined);
    const hash = digest(result);
    await task.close?.();
    writeSync(1, '@@sample ' + JSON.stringify({
        wallMs, cpuMs: (cost.user + cost.system) / 1000, peakKiB: peak,
        retainedDelta: retained.heapUsed - start.heapUsed, hash, ...task.metrics?.(),
    }) + '\n');
}

function fixtureEnv(home) {
    return {
        HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, TMPDIR: home, TMP: home, TEMP: home,
        XDG_STATE_HOME: home, XDG_CONFIG_HOME: home, TZ: 'UTC', SystemRoot: process.env.SystemRoot,
    };
}

function measure(file, name, temp, peer) {
    // A new process per case prevents a previous peak or warmed global cache
    // from being attributed to another workload. GC runs outside the clock.
    // The unmasked panel shows its data directory. Give both workers the
    // same path while retaining no files across samples.
    const home = join(temp, 'fixture');
    if (name === 'reopen') { cpSync(join(temp, 'seed'), home, { recursive: true }); }
    else { mkdirSync(home); }
    const stdout = execFileSync(process.execPath, ['--expose-gc', '--trace-gc-nvp', script, '--sample', file, name, home, peer], {
        cwd: home, env: fixtureEnv(home),
        encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 180000,
    });
    rmSync(home, { recursive: true });
    const sample = JSON.parse(stdout.match(/^@@sample (.*)$/m)[1]);
    const events = [...stdout.split('@@begin\n')[1].split('@@end\n')[0].matchAll(/\ballocated=(\d+)/g)].map(m => Number(m[1]));
    // Older V8 builds occasionally emit an unsigned underflow after explicit
    // GC. Reject such windows instead of reporting a nonsensical byte count.
    sample.allocBytes = events.length && events.every(Number.isSafeInteger) ? events.reduce((a, b) => a + b, 0) : null;
    sample.autoCollections = events.length ? events.length - 1 : null;
    return sample;
}

async function compare(base, rounds = '5', filter = '') {
    assert(base && Number.isSafeInteger(+rounds) && +rounds > 0 && +rounds % 2 === 1);
    const names = filter ? filter.split(',') : Object.keys(cases);
    const temp = mkdtempSync(join(tmpdir(), 'monitor-resources-'));
    try {
        const dirs = [resolve(base), resolve(fileURLToPath(new URL('..', import.meta.url)))];
        const workers = dirs.map((_, i) => join(temp, 'runtime-' + i + '.cjs'));
        const hosts = dirs.map((_, i) => join(temp, 'host-' + i + '.cjs'));
        for (const i of [0, 1]) {
            if (names.some(n => !n.startsWith('host'))) { await compile(dirs[i], workers[i]); }
            if (names.some(n => n.startsWith('host'))) { await compile(dirs[i], hosts[i], true); }
        }
        for (const name of names) {
            const files = name.startsWith('host') ? hosts : workers;
            assert(Object.hasOwn(cases, name));
            if (name === 'reopen') {
                const home = join(temp, 'seed');
                mkdirSync(home);
                // Prepare an official generation outside both measured processes.
                execFileSync(process.execPath, [script, '--seed', files[0], home], {
                    cwd: home, env: fixtureEnv(home),
                    timeout: 120000,
                });
            }
            const samples = [[], []];
            for (let r = 0; r < +rounds; r++) {
                for (const idx of (r % 2 ? [1, 0] : [0, 1])) {
                    samples[idx].push(measure(files[idx], name, temp, files[1 - idx]));
                }
                assert.equal(samples[0][r].hash, samples[1][r].hash, name + ' output differs');
            }
            const medians = samples.map(group => Object.fromEntries(Object.keys(group[0]).filter(k => k !== 'hash')
                .map(k => [k, group.some(r => r[k] === null) ? null : median(group.map(r => r[k]))])));
            console.log(JSON.stringify({ name, n: cases[name], node: process.version, rounds: +rounds,
                before: medians[0], current: medians[1], samples }));
        }
    } finally { rmSync(temp, { recursive: true, force: true }); }
}

// 180 blocks x 32 polls x 15 seconds = 24 simulated hours. This measures
// growth across real host calls, including a day rollover, without sleeping.
async function soak(root = '.', blocks = '180', mode = 'default') {
    assert(Number.isSafeInteger(+blocks) && +blocks > 0);
    assert(['default', 'fallback'].includes(mode));
    assert(global.gc, 'Use node --expose-gc');
    const home = mkdtempSync(join(tmpdir(), 'monitor-soak-'));
    try {
        const file = join(home, 'host.cjs');
        await compile(resolve(root), file, true);
        // This throwaway, empty fixture has the same synthetic key on each
        // run so activity proofs, owner ids and shard digests are comparable.
        mkdirSync(join(home, 'telemetry-v2'), { mode: 0o700 });
        writeFileSync(join(home, 'telemetry-v2', 'installation.key'), Buffer.alloc(32, 9), { mode: 0o600, flag: 'wx' });
        const flags = process.execArgv.filter(arg => /^--max-(old|semi)-space-size=\d+$/.test(arg));
        execFileSync(process.execPath, ['--expose-gc', ...flags, script, '--soak-worker', file, home, blocks, mode], {
            cwd: home, env: fixtureEnv(home), stdio: 'inherit',
        });
    } finally { rmSync(home, { recursive: true, force: true }); }
}

async function soakWorker(file, home, blocks, mode) {
    if (mode === 'fallback') { globalThis.WebAssembly = undefined; }
    const task = await sidecar(require(file), cases.hostIdle, home, 'hostIdle', true);
    try {
        for (let i = 1; i <= +blocks; i++) {
            const cpu = process.cpuUsage();
            const result = await task.run();
            const cost = process.cpuUsage(cpu);
            const hash = digest(task.output(result));
            const storageHash = task.storageHash();
            global.gc();
            const { heapUsed, rss, external, arrayBuffers } = process.memoryUsage();
            console.log(JSON.stringify({ mode, node: process.version, polls: i * 32,
                cpuMs: (cost.user + cost.system) / 1000, heapUsed, rss, external, arrayBuffers, hash, storageHash, ...task.metrics() }));
        }
    } finally { await task.close(); }
}

function checkSoak(base, current) {
    const read = file => readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
    const a = read(base), b = read(current);
    assert(a.length > 0);
    assert.equal(a.length, b.length);
    for (let i = 0; i < a.length; i++) {
        assert.equal(a[i].polls, (i + 1) * 32);
        for (const field of ['polls', 'hash', 'storageHash', 'publications', 'publishedBytes']) {
            assert.notEqual(a[i][field], undefined);
            assert.equal(a[i][field], b[i][field], field + ' at poll ' + a[i].polls);
        }
    }
    function summary(rows) {
        const sum = key => rows.reduce((total, row) => total + row[key], 0);
        const max = key => rows.reduce((v, row) => Math.max(v, row[key]), 0);
        return { node: rows[0].node, mode: rows[0].mode, polls: rows.at(-1).polls, cpuMs: sum('cpuMs'),
            maxSampledRSS: max('rss'), maxHeapAfterGC: max('heapUsed'), lastHeapAfterGC: rows.at(-1).heapUsed,
            publications: sum('publications'), publishedBytes: sum('publishedBytes') };
    }
    console.log(JSON.stringify({ pairedBlocks: a.length, before: summary(a), current: summary(b) }));
}

if (process.argv[2] === '--seed') {
    const prep = await disk(require(process.argv[3]), cases.reopen, process.argv[4], 'reopen');
    try { await prep.run(); } finally { prep.close(); }
} else if (process.argv[2] === '--sample') { await sample(...process.argv.slice(3)); }
else if (process.argv[2] === '--soak-worker') { await soakWorker(...process.argv.slice(3)); }
else if (process.argv[2] === '--soak') { await soak(...process.argv.slice(3)); }
else if (process.argv[2] === '--check-soak') { checkSoak(...process.argv.slice(3)); }
else { await compare(...process.argv.slice(2)); }

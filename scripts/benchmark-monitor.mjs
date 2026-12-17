// From a checkout with npm ci completed, run node scripts/benchmark-monitor.mjs [baseline-source-directory].
// The request metrics exclude network transport, compilation and setup.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const require = createRequire(join(process.cwd(), 'package.json'));
const { buildSync } = require('esbuild');

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const models = [
    'MODEL_PLACEHOLDER_M532', 'gemini-4-hydrogen-high', 'Gemini 4 Carbon (High)',
    'MODEL_PLACEHOLDER_M667', 'gemini-pro-orchestrator-argon', 'Claude Opus 5.5 (Low)',
    'gemini-3.7-flash', 'unlisted-model',
];
const requests = 32;
const rounds = 7;
const usageRows = Array.from({ length: 1024 }, (_, i) => ({
    model: models[i % models.length],
    tokens: { inputTokens: 8192 + i, outputTokens: 512, thinkingTokens: 64, cacheReadTokens: 512 },
    options: { at: (i & 8) ? '2026-11-30' : '2026-12-01', orchestratorPricingMode: (i & 16) ? 'strict' : 'mapped' },
}));
const tabs = { overview: '<div>sample content</div>'.repeat(60_000) };
const epoch = Date.UTC(2026, 11, 2);
const query = { viewMode: 'sidebar', lang: 'en', includeTabs: '1', includeHtml: '0', privacyMasked: '1' };
const standalone = {
    transport: 'http', authScope: 'standalone',
    subject: { verifiedPrincipalId: 'reader', sessionId: 'session', boundWindowId: 'window' },
};
const temp = mkdtempSync(join(tmpdir(), 'monitor-benchmark-'));
// Seed a full hour of paired spend through the public telemetry adapter.
// Each model has an independent pool. The timed phase contains no new calls.
function makeQuotaHistory(api) {
    const coordinator = new api.QuotaCapStateCoordinator();
    const account = 'reader';
    const start = epoch - 3_600_000;
    const resetTime = new Date(start + 5 * 3_600_000).toISOString();
    const configs = Array.from({ length: 8 }, (_, pool) => ({
        model: 'MODEL_PLACEHOLDER_M' + (9800 + pool), label: 'Pool ' + pool,
        supportsImages: false, allowedTiers: [], mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [],
        quotaInfo: { remainingFraction: 0.95, resetTime },
    }));
    function observe(nowMs, dailyLedger) {
        const observed = api.observeQuotaCapFromTelemetry({
            estimator: coordinator.estimator, account, nowMs, configs, dailyLedger, orchestratorPricingMode: 'mapped',
        });
        assert.equal(observed, true);
    }
    observe(start);
    for (let batch = 0; batch < 20; batch++) {
        const recordedCalls = configs.flatMap(({ model, label, quotaInfo }, pool) => {
            quotaInfo.remainingFraction = 0.95 - (batch + 1) / 100;
            return Array.from({ length: 100 }, (_, row) => {
                const index = batch * 100 + row;
                const createdAtMs = start + (index + 1) * 1800;
                return {
                    callId: 'pool-' + pool + '-' + index, account, modelId: model, modelKey: label,
                    createdAtMs, createdAt: new Date(createdAtMs).toISOString(),
                    inputTokens: 1024 + row, outputTokens: 256, cacheReadTokens: 32, estimatedCost: 0.01,
                };
            });
        });
        observe(start + (batch + 1) * 180_000, { active: [{ accountEmail: account, recordedCalls }], settled: [] });
    }
    assert.equal(coordinator.persistIfDirty(), true);
    const seed = coordinator.estimator.serialize();
    const cycles = Object.values(seed.activeCycles);
    assert.equal(cycles.length, configs.length);
    for (const cycle of cycles) {
        assert.equal(cycle.seenCallIds.length, 2000);
        assert.equal(cycle.pricedCallCount, 2000);
        assert.ok(cycle.pairedCostUsd > 0);
    }
    const signature = digest(seed);
    let time = epoch;
    const writes = [];
    const store = { async updateQuotaCapState(state) { writes.push(state); return state; } };
    return {
        signature, bytes: Buffer.byteLength(JSON.stringify(seed)),
        poll() {
            for (let i = 0; i < requests; ++i) {
                time += 5000;
                observe(time);
                assert.equal(coordinator.persistIfDirty(store), false);
            }
        },
        verify() {
            assert.equal(writes.length, 0);
            assert.equal(digest(coordinator.estimator.serialize()), signature);
            // Confirm that the 30-minute liveness checkpoint still persists.
            observe(epoch + 1_800_000);
            assert.equal(coordinator.persistIfDirty(store), true);
            assert.equal(writes.length, 1);
            const checkpoint = digest(writes[0]);
            assert.notEqual(checkpoint, signature);
            assert.equal(checkpoint, digest(coordinator.estimator.serialize()));
            return checkpoint;
        },
    };
}

// The ledger rolls stale dates forward, so seed both revisions on the same UTC day.
const ledgerDay = new Date().toISOString().slice(0, 10);
const historySize = 512;
function makeLedger({ DailyLedger, parseGMEntry }) {
    const row = (i, executionId) => {
        const cascadeId = 'worker-' + (i % 7);
        return {
            cascadeId, surface: 'app',
            dedupKey: cascadeId + '|' + encodeURIComponent('exec:' + executionId + '|step:' + i),
            call: {
                ...parseGMEntry({
                    executionId, stepIndices: [i],
                    chatModel: { model: models[0], usage: { inputTokens: 2048, outputTokens: 512 } },
                }),
                accountEmail: 'reader', createdAt: ledgerDay + 'T00:00:00Z',
            },
        };
    };
    const ledger = new DailyLedger(ledgerDay);
    const exact = Array.from({ length: historySize }, (_, i) => row(i, 'job-' + i));
    const missing = exact.map((_, i) => row(i, 'other-' + i));
    const mixed = exact.map((entry, i) => i % 3 === 0 ? missing[i] : entry);
    assert.equal(ledger.recordCalls(exact), historySize);
    return {
        state: () => digest(ledger.serialize()),
        reconcileExact() { assert.equal(ledger.reconcileRecordedCalls(exact), 0); },
        reconcileMixed() { assert.equal(ledger.reconcileRecordedCalls(mixed), 0); },
        reconcileMisses() { assert.equal(ledger.reconcileRecordedCalls(missing), 0); },
    };
}

async function createRun(root, label, providers) {
    const home = mkdtempSync(join(temp, 'state-'));
    const outfile = join(home, 'fixture.cjs');
    buildSync({
        stdin: { resolveDir: root, contents: [
            'export { createSidecarRuntimeProvider } from "./src/app/sidecar-runtime";',
            'export { createSidecarHandler } from "./src/app/sidecar-server";',
            'export { parseGMEntry } from "./src/gm/parser";',
            'export { DailyLedger } from "./src/daily-ledger";',
            'export { calculateUsageCosts } from "./src/pricing-store";',
            'export { QuotaCapStateCoordinator, observeQuotaCapFromTelemetry } from "./src/core/quota-cap-runtime";',
        ].join('\n') },
        platform: 'node', target: 'node20', bundle: true, minify: true, format: 'cjs',
        external: ['node:sqlite', 'vscode'], outfile,
    });
    const api = require(outfile);
    const provider = api.createSidecarRuntimeProvider({
        statePath: join(home, 'state-v1.json'), dataDir: home, brainDir: join(home, 'brain'),
        disableCliScan: true, autoStart: false, enableAutoUpdateCheck: false,
        enableAgyUsageAutoFallback: false, hostLocale: 'en', version: '2.0.0',
        deps: { now: () => epoch, homedir: () => home }, log: () => {}, renderTabs: () => tabs,
    });
    providers.push(provider);
    const handler = api.createSidecarHandler(provider, { isSidecarEnv: true });
    const { nonce } = handler.mintLaunchNonce({ scope: 'sdk' });
    const paired = await handler.handleActionPayload({ command: 'exchangeLaunchNonce', launchNonce: nonce });
    const sdkSessionToken = paired.body.result.sessionToken;
    const binding = handler.resolveSdkRequestSubject({ sdkSessionToken });
    assert.equal(binding.ok, true);
    const sdk = { authScope: 'sdk', transport: 'sdk', subject: binding.subject };
    const snapshot = (context, etag) => handler.handleSnapshotQuery(query, etag, context);
    assert.equal((await snapshot({})).status, 403);
    const httpFirst = await snapshot(standalone);
    const sdkFirst = await snapshot(sdk);
    const withoutTabs = etag => handler.handleSnapshotQuery({ ...query, includeTabs: '0' }, etag, standalone);
    const small = await withoutTabs(httpFirst.headers.ETag);
    assert.equal(small.status, 200);
    assert.equal(small.body.snapshot.tabs, undefined);
    assert.notEqual(small.headers.ETag, httpFirst.headers.ETag);
    for (const response of [httpFirst, sdkFirst]) {
        assert.equal(response.status, 200);
        assert.equal(response.body.unchanged, false);
        assert.deepEqual(response.body.snapshot.tabs, tabs);
        assert.equal(response.headers.ETag, '"' + response.body.hash + '"');
    }
    assert.notEqual(httpFirst.headers.ETag, sdkFirst.headers.ETag);
    assert.equal((await snapshot(sdk, httpFirst.headers.ETag)).body.unchanged, false);
    const prices = () => usageRows.map(({ model, tokens, options }) => api.calculateUsageCosts(model, tokens, {}, options));
    const quota = makeQuotaHistory(api);
    const ledger = makeLedger(api);
    return {
        label, quota, ledger,
        signatures: {
            ledger: ledger.state(), pricing: digest(prices()), quota: quota.signature, http: digest(httpFirst.body.snapshot),
            withoutTabs: digest(small.body.snapshot), validator: httpFirst.body.hash,
        },
        tasks: {
            async priceRows() { return prices(); },
            reconcileExact: ledger.reconcileExact,
            reconcileMixed: ledger.reconcileMixed,
            reconcileMisses: ledger.reconcileMisses,
            async http304() {
                for (let i = 0; i < requests; ++i) {
                    const response = await snapshot(standalone, httpFirst.headers.ETag);
                    assert.equal(response.status, 304);
                    assert.equal(response.body, null);
                    assert.equal(response.headers.ETag, httpFirst.headers.ETag);
                }
            },
            async http304WithoutTabs() {
                for (let i = 0; i < requests; ++i) {
                    const response = await withoutTabs(small.headers.ETag);
                    assert.equal(response.status, 304);
                    assert.equal(response.body, null);
                    assert.equal(response.headers.ETag, small.headers.ETag);
                }
            },
            async sdkUnchanged() {
                for (let i = 0; i < requests; ++i) {
                    const response = await snapshot(sdk, sdkFirst.headers.ETag);
                    assert.equal(response.status, 200);
                    assert.equal(response.body.unchanged, true);
                    assert.equal(response.body.hash, sdkFirst.body.hash);
                }
            },
            idleQuotaPoll: quota.poll,
        },
    };
}

async function main(baseline) {
    const runs = [], providers = [];
    try {
        if (baseline) runs.push(await createRun(resolve(baseline), 'before', providers));
        runs.push(await createRun(process.cwd(), 'current', providers));
        const expected = runs[0].signatures;
        for (const run of runs) assert.deepEqual(run.signatures, expected);
        const results = {
            rounds, signatures: expected, tabBytes: Buffer.byteLength(tabs.overview),
            quotaBytes: runs[0].quota.bytes, timings: {},
        };
        for (const name of Object.keys(runs[0].tasks)) {
            const count = name === 'priceRows' ? usageRows.length
                : name.startsWith('reconcile') ? historySize : requests;
            const samples = Object.fromEntries(runs.map(run => [run.label, { wallUs: [], cpuUs: [] }]));
            for (let sample = -2; sample < rounds; ++sample) {
                for (const run of sample % 2 ? runs.slice().reverse() : runs) {
                    const cpu = process.cpuUsage();
                    const start = performance.now();
                    const rows = await run.tasks[name]();
                    const elapsedUs = (performance.now() - start) * 1000;
                    const { user, system } = process.cpuUsage(cpu);
                    if (rows) assert.equal(digest(rows), expected.pricing);
                    if (sample >= 0) {
                        samples[run.label].wallUs.push(elapsedUs / count);
                        samples[run.label].cpuUs.push((user + system) / count);
                    }
                }
            }
            const summary = { count };
            for (const metric of ['wallUs', 'cpuUs']) {
                const medians = Object.fromEntries(runs.map(({ label }) => [
                    label, samples[label][metric].slice().sort((a, b) => a - b)[Math.floor(rounds / 2)],
                ]));
                if (runs.length === 2) medians.speedup = medians.before / medians.current;
                summary[metric] = medians;
            }
            results.timings[name] = summary;
        }
        for (const run of runs) assert.equal(run.ledger.state(), expected.ledger);
        const checkpoints = runs.map(run => run.quota.verify());
        for (const hash of checkpoints) assert.equal(hash, checkpoints[0]);
        results.signatures.checkpoint = checkpoints[0];
        console.log(JSON.stringify(results, null, 2));
    } finally {
        for (const provider of providers) await provider.dispose();
    }
}
// Keep host settings and profile paths out of both revisions. The launcher
// supplies a disposable environment and never changes its own environment.
try {
    if (process.argv[2] === '--measure') {
        await main(process.argv[3]);
    } else {
        execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--measure', ...process.argv.slice(2)], {
            stdio: 'inherit',
            env: {
                SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TZ: 'UTC',
                HOME: temp, USERPROFILE: temp, APPDATA: temp, LOCALAPPDATA: temp,
                XDG_STATE_HOME: temp, XDG_CONFIG_HOME: temp, XDG_DATA_HOME: temp,
                TMPDIR: temp, TEMP: temp, TMP: temp,
            },
        });
    }
} finally {
    rmSync(temp, { recursive: true, force: true });
}

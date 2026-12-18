#!/usr/bin/env node
// Opt-in packaged App smoke test. Only the official agy CLI touches the disposable profile's plugin config.
'use strict';

const assert = require('node:assert/strict');
const { execFileSync, fork } = require('node:child_process');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const runtime = 'sidecars/context_monitor/runtime';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
let stage = 'profile';

function files(dir) {
    return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => !e.isDirectory()).map(e => {
        assert.ok(e.isFile());
        const file = path.join(e.parentPath, e.name);
        return [path.relative(dir, file), digest(fs.readFileSync(file))];
    }).sort();
}

async function render(plugin, version, buildId) {
    stage = 'runtime';
    const api = require(path.join(plugin, runtime, 'out/app/sidecar-runtime.js'));
    assert.equal(api.ACM_REAL_PROVIDER, true);
    assert.equal(api.ACM_VERSION, version);
    assert.equal(api.ACM_BUILD_ID, buildId);
    const sku = 'gemini-nova-high';
    const rows = [
        { id: 559, modelId: 'gemini-helium-xhigh', label: 'Gemini Helium (XHigh)', maxTokens: 1_200_000, limit: 612_000, thinkingLevel: 100 },
        { id: 9976, modelId: sku, label: 'Gemini Nova private@example.test (High)', maxTokens: 1_400_000, limit: 634_000, thinkingLevel: 3 },
    ];
    const configs = rows.map(({ id, modelId, label }) => ({
        model: 'MODEL_PLACEHOLDER_M' + id, modelId, label, allowedTiers: [], supportedMimeTypes: [],
        supportsImages: false, mimeTypeCount: 0, isRecommended: false,
    }));
    const models = Object.fromEntries(rows.map(({ modelId, label, maxTokens, limit, thinkingLevel }, i) => [modelId, {
        model: configs[i].model, displayName: label, maxTokens, maxOutputTokens: 64_000,
        apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', supportsThinking: true, thinkingLevel,
        modelExperiments: { experiments: { CASCADE_USE_EXPERIMENT_CHECKPOINTER: {
            stringValue: JSON.stringify({ max_token_limit: limit }),
        } } },
    }]));
    let reads = 0, polls = 0;
    const provider = api.createSidecarRuntimeProvider({
        pluginRoot: plugin, statePath: path.join(os.homedir(), 'state-v1.json'), autoStart: false,
        disableCliScan: true, enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: {
            now: () => Date.UTC(2026, 11, 19, 12),
            discoverLS: async () => ({ surface: 'app', pid: 42, port: 1, useTls: false, csrfToken: 'fixture' }),
            fetchFullUserStatus: async () => ({ configs: ++polls === 3 ? [...configs].reverse() : configs, userInfo: null }),
            fetchAvailableModels: async () => ({ models: ++reads === 1 ? {} : models }),
            getAllTrajectories: async () => [], processActivity: async () => false, fetchGM: async () => null,
            fetchOrchestratorSettings: async () => null, fetchUserQuotaSummary: async () => null,
            inspectCdpLauncher: () => ({ installed: false, supported: false }),
        },
    });
    const renderView = viewMode => provider.renderHtml({
        viewMode, pathname: viewMode === 'aux' ? '/' : '/full', isSidecarEnv: true, version, lang: 'en', privacyMasked: true,
    });
    try {
        stage = 'empty';
        await provider.pollNow(true);
        assert.equal(reads, 1);
        assert.equal(provider.getState().monitorStatus.state, 'empty');
        assert.ok(!(await renderView('aux')).includes('634,000'));
        stage = 'retry';
        await provider.pollNow(true);
        assert.equal(reads, 2);
        await provider.pollNow(true); // Reordering the picker must not trigger another catalog fetch.
        assert.deepEqual([polls, reads], [3, 2]);
        const rates = { input: 11, output: 21, cacheRead: 1, thinking: 15, cacheWrite: 0 };
        async function check(view, custom = false) {
            stage = view;
            const html = await renderView(view);
            for (const token of ['data-acm-surface="app-sidecar"', 'data-privacy-masked="true"',
                'id="slot-models"', 'id="slot-pricing"', 'id="tab-overview"']) {
                assert.ok(html.includes(token));
            }
            const cards = html.match(/<details class="spec-card"[^>]*>[\s\S]*?<\/details>/g) || [];
            for (const [i, config] of configs.entries()) {
                stage = i ? 'future' : 'helium';
                const card = cards.find(c => c.includes(`data-model-id="${config.model}"`));
                const source = i ? (custom ? 'custom' : 'unpriced') : 'official';
                for (const token of [config.modelId, i ? 'Gemini Nova' : 'Gemini Helium (Extra High)',
                    rows[i].maxTokens.toLocaleString('en-US'), rows[i].limit.toLocaleString('en-US'),
                    `data-pricing-provenance="${source}"`]) {
                    assert.ok(card?.includes(token));
                }
            }
            stage = 'masked-pricing';
            assert.ok(!/private(?:@|%40|[-_])example/i.test(html));
            const inputs = [...html.matchAll(/<input [^>]*data-model="([^"]+)" data-field="(\w+)"[^>]* value="([^"]*)"/g)]
                .filter(([, model]) => model === sku);
            assert.equal(inputs.length, 4);
            const fields = Object.fromEntries(inputs.map(([, , key, value]) => [key, value]));
            for (const key of ['input', 'output', 'cacheRead', 'thinking']) {
                assert.equal(fields[key], custom ? String(rates[key]) : '');
            }
        }
        await check('aux');
        await check('sidebar');
        stage = 'save';
        const saved = await provider.handleAction({ command: 'saveCustomPricing', overrides: { [sku]: rates } });
        assert.equal(saved.result?.committed, true);
        await check('sidebar', true);
        stage = 'reset';
        assert.equal((await provider.handleAction({ command: 'resetCustomPricing' })).result?.committed, true);
        await check('aux');
    } finally { await provider.dispose(); }
}

async function smoke(home) {
    assert.match(path.basename(home), /^acm-app-[\w-]{6}$/);
    assert.equal(os.homedir(), home);
    assert.equal(process.cwd(), home);
    assert.equal(process.env.HOME, home);
    assert.equal(process.env.USERPROFILE, home);
    stage = 'checksum';
    const { name, version } = require('../package.json');
    const file = name + '-app-' + version + '.zip';
    const zip = fs.readFileSync(path.join(root, 'dist', file));
    const sums = fs.readFileSync(path.join(root, 'dist/SHA256SUMS.txt'), 'utf8').split(/\r?\n/);
    assert.deepEqual(sums.filter(line => line.endsWith('  ' + file)), [digest(zip) + '  ' + file]);
    stage = 'extract';
    const installer = await import('../scripts/install-app-plugin.mjs');
    const { pluginRoot } = installer.extractZipBufferSafely(zip, path.join(home, 'extracted'));
    assert.ok(pluginRoot);
    assert.equal(installer.validatePluginBundle(pluginRoot, { requireSidecarEntrypoints: true }).version, version);
    const meta = require(path.join(pluginRoot, runtime, 'package.json'));
    assert.equal(meta.version, version);
    assert.equal(meta.bundled, true);
    assert.match(meta.buildId, /\S/);
    const expected = files(pluginRoot);
    const run = (bin, ...args) => JSON.parse(execFileSync(bin, [...args, '--json'], {
        encoding: 'utf8', stdio: 'pipe', windowsHide: true, timeout: 20000,
    }));
    const install = (...args) => run(process.execPath, path.join(root, 'scripts/install-app-plugin.mjs'), ...args);
    const plugin = path.join(home, '.gemini/config/plugins', name);
    stage = 'before';
    const before = install('--status').appPlugin;
    assert.equal(before.path, plugin);
    assert.deepEqual([before.installed, before.enabled, before.version, before.buildId], [false, false, null, null]);
    stage = 'install';
    const result = install('--install', '--local-dir', pluginRoot, '--no-remote-fallback');
    assert.equal(result.sourceMode, 'local');
    assert.equal(result.registration.method, 'agy-cli');
    stage = 'after';
    const after = install('--status').appPlugin;
    assert.equal(after.path, plugin);
    assert.deepEqual([after.installed, after.enabled, after.version, after.buildId], [true, true, version, meta.buildId]);
    stage = 'agy-list';
    const list = run(installer.findAgyBinary(), 'plugin', 'list');
    const entry = (list.plugins ?? list).find(p => p.name === name);
    assert.equal(entry?.version, version);
    assert.equal(entry.enabled, true);
    stage = 'files';
    assert.equal(fs.realpathSync.native(plugin), plugin);
    assert.deepEqual(files(plugin), expected);
    await render(plugin, version, meta.buildId);
    return { passed: true, version, files: expected.length, views: ['aux', 'sidebar'] };
}

async function main() {
    const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-app-')));
    try {
        // Keep the installer's PATH and per-user binary lookup, without inheriting profile overrides or credentials.
        const dirs = (process.env.PATH || '').split(path.delimiter).map(dir => dir.replace(/^"|"$/g, '')).filter(path.isAbsolute);
        for (const folder of ['.gemini', '.local']) { dirs.push(path.join(os.homedir(), folder, 'bin')); }
        const env = {
            PATH: dirs.join(path.delimiter), SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR,
            HOME: home, USERPROFILE: home, TMP: home, TEMP: home, TMPDIR: home, TZ: 'UTC',
            APPDATA: path.join(home, 'AppData/Roaming'), LOCALAPPDATA: path.join(home, 'AppData/Local'),
            XDG_CONFIG_HOME: home, XDG_DATA_HOME: home, XDG_CACHE_HOME: home, XDG_STATE_HOME: home,
        };
        for (const dir of [env.APPDATA, env.LOCALAPPDATA]) { fs.mkdirSync(dir, { recursive: true }); }
        const child = fork(__filename, ['--isolated', home], { env, cwd: home, execArgv: [], windowsHide: true, timeout: 60000,
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
        let result;
        child.once('message', value => { result = value; });
        const [code] = await once(child, 'exit');
        return code === 0 && result ? result : { passed: false, stage: 'child' };
    } finally { fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 }); }
}

if (process.send && process.argv[2] === '--isolated') {
    smoke(process.argv[3]).then(result => process.send(result), () => process.send({ passed: false, stage }));
} else {
    main().catch(() => ({ passed: false, stage })).then(result => {
        console.log(JSON.stringify(result));
        if (!result.passed) { process.exitCode = 1; }
    });
}

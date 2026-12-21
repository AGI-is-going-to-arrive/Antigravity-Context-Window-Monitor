#!/usr/bin/env node
// Opt-in native smoke test. Only the disposable profile loads the locally built VSIX.
'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const digest = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const real = fs.realpathSync.native;
let stage = 'initialize';

// Windows file URIs can lower-case a drive letter in the extension host.
// The files themselves may not exist yet, so canonicalize the existing parent.
function assertProfileTarget(value, home, leaf) {
    assert.ok(value && path.isAbsolute(value), 'Missing absolute profile path');
    assert.equal(path.basename(value), leaf);
    assert.equal(real(path.dirname(value)), real(home));
}

// Exercise #100 with the original, unsigned v1 marker in a disposable profile.
// Only the outer test process imports these readers. The IDE loads the VSIX.
async function seedLegacyHistory(root, dir, statePath) {
    const readers = path.join(dir, 'readers');
    await require('esbuild').build({
        entryPoints: {
            state: path.join(root, 'src/durable-state.ts'),
            activity: path.join(root, 'tests/fixtures/released-activity.ts'),
        },
        platform: 'node', bundle: true, format: 'cjs', outdir: readers, external: ['vscode'],
    });
    const { releasedState } = require(path.join(readers, 'activity.js'));
    const { DurableState } = require(path.join(readers, 'state.js'));
    const saved = releasedState('1.18.5');
    const [marker] = saved.summary.recentSteps;
    saved.archives = [{
        startTime: saved.summary.sessionStartTime, endTime: marker.timestamp,
        summary: saved.summary, recentSteps: [marker],
    }];
    const today = new Date();
    const lastArchivalDateKey = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
        .map(value => String(value).padStart(2, '0')).join('-');
    fs.writeFileSync(statePath, JSON.stringify({
        version: 1, workspaces: {},
        global: { legacyMigrationDone: true, lastArchivalDateKey, activityTrackerState: saved },
    }), { flag: 'wx', mode: 0o600 });
    return () => {
        assert.ok(fs.existsSync(path.join(path.dirname(statePath), 'telemetry-v2/manifest.json')),
            'The installed extension did not migrate the fixture');
        const state = new DurableState(statePath);
        try {
            const history = state.globalBucket().get('activityTrackerState', null);
            const matches = event => event.detail === 'error' && event.timestamp === marker.timestamp
                && event.source === 'step' && event.icon === marker.icon && event.stepFingerprint === undefined;
            assert.ok(history?.summary.recentSteps.some(matches), 'Current error marker lost');
            assert.equal(history.summary.totalCheckpoints, 1, 'Checkpoint lost or duplicated');
            assert.equal(history.summary.totalInputTokens, 75, 'Input tokens changed during migration');
            assert.equal(history.summary.totalOutputTokens, 5, 'Output tokens changed during migration');
            assert.ok(history.archives.some(a => a.recentSteps.some(matches) && a.summary.recentSteps.some(matches)),
                'Archived error marker lost');
        } finally { state.dispose(); }
    };
}

async function waitUntil(check, message, timeout) {
    const deadline = Date.now() + timeout;
    while (!check()) {
        if (Date.now() >= deadline) { throw new Error(message); }
        await delay(100);
    }
}

// The IDE's --extensionTestsPath loader invokes run() in its extension host.
exports.run = async function run() {
    const vscode = require('vscode');
    const profile = __dirname;
    const report = path.join(profile, 'result.json');
    const expected = JSON.parse(fs.readFileSync(path.join(profile, 'expected.json'), 'utf8'));
    try {
        stage = 'editor';
        assert.match(vscode.env.appName, /^Antigravity IDE\b/i, 'Unexpected editor in native test');
        stage = 'profile';
        const home = path.join(profile, 'home');
        assert.equal(real(os.homedir()), real(home), 'Unexpected monitor data directory');
        assertProfileTarget(process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH, home, 'state-v1.json');
        assertProfileTarget(process.env.ANTIGRAVITY_CLI_DATA_DIR, home, 'cli');
        stage = 'installed-bundle';
        const ext = vscode.extensions.getExtension(expected.id);
        assert.ok(ext, 'Extension missing from test host');
        assert.equal(real(ext.extensionPath), real(expected.location), 'The test resolved another installation');
        assert.equal(ext.packageJSON.version, expected.version);
        assert.equal(digest(path.join(ext.extensionPath, 'dist-stage/ide/extension.js')), expected.hash);

        stage = 'activation';
        await ext.activate();
        assert.ok(ext.isActive, 'Activation failed');
        const commands = await vscode.commands.getCommands(true);
        for (const id of expected.commands) { assert.ok(commands.includes(id), 'Missing command ' + id); }

        stage = 'panels';
        const panels = () => vscode.window.tabGroups.all.flatMap(g => g.tabs)
            .filter(t => t.input?.viewType?.includes('antigravityMonitor'));
        const destinations = ['overview', 'requests', 'sessions', 'context', 'usage', 'quotas', 'settings'];
        await vscode.commands.executeCommand('antigravity-context-monitor.showDetails', destinations[0]);
        await waitUntil(() => panels().length === 1, 'Monitor did not open', 15000);
        await vscode.commands.executeCommand('antigravity-context-monitor.refresh');
        for (const destination of destinations.slice(1)) {
            await vscode.commands.executeCommand('antigravity-context-monitor.showDetails', destination);
            assert.equal(panels().length, 1, 'Duplicate monitor for ' + destination);
        }
        await vscode.commands.executeCommand('antigravity-context-monitor.showActivityPanel');
        assert.equal(panels().length, 1, 'The activity shortcut should reuse the monitor');
        fs.writeFileSync(report, JSON.stringify({
            passed: true, host: vscode.env.appName, version: vscode.version,
            extension: ext.packageJSON.version, commands: expected.commands.length,
            destinations, panels: panels().length,
        }), { flag: 'wx' });
    } catch (error) {
        fs.writeFileSync(report, JSON.stringify({ passed: false, stage, message: error.message }));
        throw error;
    }
};

async function main() {
    if (process.argv.includes('--help')) {
        console.log('npm run test:ide opens a temporary Antigravity IDE test window for the verified local VSIX.');
        console.log('Add -- --legacy-error to verify migration of current and archived v1 error markers.');
        console.log('Set ACM_IDE_CLI to the IDE executable on Windows or to a custom CLI path on macOS/Linux.');
        return;
    }
    const legacy = process.argv[2] === '--legacy-error';
    assert.equal(process.argv.length, legacy ? 3 : 2, 'Unexpected option. Use --help for the current native smoke test.');
    const cli = process.env.ACM_IDE_CLI || 'antigravity-ide';
    if (process.platform === 'win32') {
        assert.ok(path.isAbsolute(cli) && /\.exe$/i.test(cli), 'Set ACM_IDE_CLI to the Antigravity IDE executable');
    }
    const root = path.resolve(__dirname, '..');
    stage = 'checksum';
    const pkg = require('../package.json');
    const file = pkg.name + '-' + pkg.version + '.vsix';
    const archive = path.join(root, 'dist', file);
    const sums = fs.readFileSync(path.join(root, 'dist/SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/);
    assert.deepEqual(sums.filter(line => line.endsWith('  ' + file)), [digest(archive) + '  ' + file],
        'Build and verify the VSIX with --require-all before running the IDE smoke test');
    const hash = digest(path.join(root, 'dist-stage/ide/extension.js'));
    const id = pkg.publisher + '.' + pkg.name;
    const dir = real(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-native-ide-')));
    const home = path.join(dir, 'home');
    const data = path.join(dir, 'profile');
    const extensions = path.join(dir, 'extensions');
    const runner = path.join(dir, 'runner.cjs');
    const report = path.join(dir, 'result.json');
    // Do not inherit a real state path, CLI database, IPC hook or client credentials.
    const system = ['PATH', 'LANG', 'SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'DISPLAY',
        'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'XAUTHORITY'];
    const env = {
        ...Object.fromEntries(system.filter(key => process.env[key]).map(key => [key, process.env[key]])),
        HOME: home, USERPROFILE: home,
        TMP: path.join(home, 'tmp'), TEMP: path.join(home, 'tmp'), TMPDIR: path.join(home, 'tmp'),
        APPDATA: path.join(home, 'AppData/Roaming'), LOCALAPPDATA: path.join(home, 'AppData/Local'),
        XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home, XDG_STATE_HOME: home, XDG_DATA_HOME: home,
        ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH: path.join(home, 'state-v1.json'),
        ANTIGRAVITY_CLI_DATA_DIR: path.join(home, 'cli'),
        // Suppress only the monitor's automatic GitHub and agy usage requests in this test host.
        VITEST: '1',
    };
    const base = ['--user-data-dir', data, '--extensions-dir', extensions];
    // Avoid cmd.exe quoting and shell expansion when invoking the Windows CLI.
    if (process.platform === 'win32') {
        env.HOMEDRIVE = path.parse(home).root.slice(0, -1);
        env.HOMEPATH = home.slice(env.HOMEDRIVE.length);
        base.unshift(path.join(path.dirname(cli), 'resources/app/out/cli.js'));
        env.ELECTRON_RUN_AS_NODE = '1';
    }
    const invoke = (...args) => {
        try {
            execFileSync(cli, [...base, ...args], { cwd: dir, env, stdio: 'pipe', encoding: 'utf8' });
        } catch (error) {
            const stage = started ? 'test host' : 'VSIX installation';
            throw new Error(`IDE ${stage} failed (${error.status ?? error.code ?? 'unknown exit'})`);
        }
    };
    let started = false;
    let verified;
    try {
        for (const folder of [env.APPDATA, env.LOCALAPPDATA, env.TMP, extensions, path.join(data, 'User')]) {
            fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
        }
        fs.writeFileSync(path.join(data, 'User/settings.json'), JSON.stringify({
            'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'workbench.startupEditor': 'none',
            'extensions.autoCheckUpdates': false, 'extensions.autoUpdate': false, 'window.restoreWindows': 'none',
            'antigravityContextMonitor.autoCheckUpdates': false,
        }));
        fs.copyFileSync(__filename, runner);
        stage = 'installation';
        invoke('--install-extension', archive);
        // Some hosts append "-universal" even for a platform-independent VSIX.
        const prefix = id.toLowerCase() + '-' + pkg.version;
        const installs = fs.readdirSync(extensions, { withFileTypes: true }).filter(entry =>
            entry.isDirectory() && [prefix, prefix + '-universal'].includes(entry.name.toLowerCase()));
        assert.equal(installs.length, 1, 'Expected one verified installation in the temporary profile');
        const location = path.join(extensions, installs[0].name);
        assert.equal(path.dirname(real(location)), real(extensions), 'Installation is outside the temporary profile');
        assert.equal(digest(path.join(location, 'dist-stage/ide/extension.js')), hash, 'Installed bundle mismatch');
        fs.writeFileSync(path.join(dir, 'expected.json'), JSON.stringify({
            id, location, version: pkg.version, hash, commands: pkg.contributes.commands.map(c => c.command),
        }));
        const verifyHistory = legacy
            ? await seedLegacyHistory(root, dir, env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH)
            : null;
        stage = 'editor-launch';
        started = true;
        invoke('--extensionDevelopmentPath=' + location, '--extensionTestsPath=' + runner,
            '--new-window', '--skip-welcome', '--skip-release-notes', '--disable-updates', '--wait');
        await waitUntil(() => fs.existsSync(report), 'No result from the extension test host', 60000);
        const result = JSON.parse(fs.readFileSync(report, 'utf8'));
        if (!result.passed && ['editor', 'profile', 'installed-bundle', 'activation', 'panels'].includes(result.stage)) {
            stage = result.stage;
        }
        assert.equal(result.passed, true, result.message);
        stage = 'history-readback';
        if (verifyHistory) { verifyHistory(); }
        verified = { ...result, ...(legacy ? { legacyHistoryPreserved: true } : {}) };
    } finally {
        if (!started || fs.existsSync(report)) {
            // Windows can retain handles briefly after the test CLI returns.
            try {
                fs.rmSync(dir, { recursive: true, force: true, maxRetries: process.platform === 'win32' ? 12 : 3 });
            } catch (error) {
                if (verified) {
                    stage = 'profile-cleanup';
                    throw error;
                }
                // Preserve the original failure and its stage when both fail.
                console.error('Isolated IDE profile cleanup also failed.');
            }
        } else {
            console.error('Test profile retained because the host may still be running.', process.env.CI ? '' : dir);
            if (verified) {
                stage = 'profile-cleanup';
                throw new Error('Test report disappeared before cleanup');
            }
        }
    }
    console.log(JSON.stringify(verified));
}

if (require.main === module) {
    main().catch(error => {
        const safe = /^IDE (?:test host|VSIX installation) failed \([\w -]+\)$/.test(error.message);
        console.error(!process.env.CI || safe ? error.message : `Isolated IDE verification failed at ${stage}.`);
        process.exitCode = 1;
    });
}

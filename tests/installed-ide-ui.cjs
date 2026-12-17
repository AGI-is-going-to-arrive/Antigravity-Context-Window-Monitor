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
        assert.equal(real(os.homedir()), real(path.join(profile, 'home')), 'Unexpected monitor data directory');
        assert.equal(process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH, path.join(profile, 'home/state-v1.json'));
        assert.equal(process.env.ANTIGRAVITY_CLI_DATA_DIR, path.join(profile, 'home/cli'));
        const ext = vscode.extensions.getExtension(expected.id);
        assert.ok(ext, 'Extension missing from test host');
        assert.equal(real(ext.extensionPath), real(expected.location), 'The test resolved another installation');
        assert.equal(ext.packageJSON.version, expected.version);
        assert.equal(digest(path.join(ext.extensionPath, 'dist-stage/ide/extension.js')), expected.hash);

        await ext.activate();
        assert.ok(ext.isActive, 'Activation failed');
        const commands = await vscode.commands.getCommands(true);
        for (const id of expected.commands) { assert.ok(commands.includes(id), 'Missing command ' + id); }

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
        fs.writeFileSync(report, JSON.stringify({ passed: false, message: error.message }));
        throw error;
    }
};

async function main() {
    if (process.argv.includes('--help')) {
        console.log('npm run test:ide opens a temporary Antigravity IDE test window for the verified local VSIX.');
        console.log('Set ACM_IDE_CLI to the IDE executable on Windows or to a custom CLI path on macOS/Linux.');
        return;
    }
    assert.equal(process.argv.length, 2, 'Unexpected option. Use --help for the current native smoke test.');
    const cli = process.env.ACM_IDE_CLI || 'antigravity-ide';
    if (process.platform === 'win32') {
        assert.ok(path.isAbsolute(cli) && /\.exe$/i.test(cli), 'Set ACM_IDE_CLI to the Antigravity IDE executable');
    }
    const root = path.resolve(__dirname, '..');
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
    const location = path.join(extensions, id.toLowerCase() + '-' + pkg.version);
    const runner = path.join(dir, 'runner.cjs');
    const report = path.join(dir, 'result.json');
    // Do not inherit a real state path, CLI database, IPC hook or client credentials.
    const system = ['PATH', 'LANG', 'SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'DISPLAY',
        'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS', 'XAUTHORITY'];
    const env = {
        ...Object.fromEntries(system.filter(key => process.env[key]).map(key => [key, process.env[key]])),
        HOME: home, USERPROFILE: home,
        APPDATA: path.join(home, 'AppData/Roaming'), LOCALAPPDATA: path.join(home, 'AppData/Local'),
        XDG_CONFIG_HOME: home, XDG_CACHE_HOME: home, XDG_STATE_HOME: home, XDG_DATA_HOME: home,
        ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH: path.join(home, 'state-v1.json'),
        ANTIGRAVITY_CLI_DATA_DIR: path.join(home, 'cli'),
    };
    const base = ['--user-data-dir', data, '--extensions-dir', extensions];
    // Avoid cmd.exe quoting and shell expansion when invoking the Windows CLI.
    if (process.platform === 'win32') {
        base.unshift(path.join(path.dirname(cli), 'resources/app/out/cli.js'));
        env.ELECTRON_RUN_AS_NODE = '1';
    }
    const invoke = (...args) => execFileSync(cli, [...base, ...args], { cwd: dir, env, encoding: 'utf8' });
    let started = false;
    try {
        for (const folder of [env.APPDATA, env.LOCALAPPDATA, extensions, path.join(data, 'User')]) {
            fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
        }
        fs.writeFileSync(path.join(data, 'User/settings.json'), JSON.stringify({
            'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'workbench.startupEditor': 'none',
            'extensions.autoCheckUpdates': false, 'extensions.autoUpdate': false, 'window.restoreWindows': 'none',
        }));
        fs.copyFileSync(__filename, runner);
        fs.writeFileSync(path.join(dir, 'expected.json'), JSON.stringify({
            id, location, version: pkg.version, hash, commands: pkg.contributes.commands.map(c => c.command),
        }));
        invoke('--install-extension', archive);
        assert.equal(digest(path.join(location, 'dist-stage/ide/extension.js')), hash, 'Installed bundle mismatch');
        started = true;
        invoke('--extensionDevelopmentPath=' + location, '--extensionTestsPath=' + runner,
            '--new-window', '--skip-welcome', '--skip-release-notes', '--disable-updates', '--wait');
        await waitUntil(() => fs.existsSync(report), 'No result from the extension test host', 60000);
        const result = JSON.parse(fs.readFileSync(report, 'utf8'));
        assert.equal(result.passed, true, result.message);
        console.log(JSON.stringify(result));
    } finally {
        if (!started || fs.existsSync(report)) {
            fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        } else {
            console.error('Test profile retained because the host may still be running:', dir);
        }
    }
}

if (require.main === module) {
    main().catch(error => { console.error(error.message); process.exitCode = 1; });
}

import { windowsLauncherLink } from './helpers/factories';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { escapeFreedesktopExecArg } from '../src/core/cdp-launcher-core';
import { APPROVED_GITHUB_REPO_SLUG } from '../src/core/release-security';

const REPO_ROOT = path.resolve(__dirname, '..');
const INSTALLER_PATH = process.env.ACM_TEST_INSTALLER_BUNDLE || path.join(REPO_ROOT, 'scripts', 'install-app-plugin.mjs');
const PACKAGER_PATH = path.join(REPO_ROOT, 'scripts', 'package-app-plugin.mjs');

async function loadInstaller() {
    return import(INSTALLER_PATH);
}

async function loadPackager() {
    return import(PACKAGER_PATH);
}

function installerFixtureEnv(home: string): NodeJS.ProcessEnv {
    return { HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'Roaming'), LOCALAPPDATA: path.join(home, 'Local'),
        PATH: path.join(home, 'empty-path'), ACM_MACOS_APPLICATIONS_DIR: path.join(home, 'SystemApps'),
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}) };
}

function makeMinimalPluginEntries(version: string) {
    const manifest = JSON.stringify({
        $schema: 'https://antigravity.google/schemas/v1/plugin.json',
        name: 'antigravity-context-monitor',
        displayName: 'Antigravity Context Monitor',
        version,
        description: 'Real-time context window telemetry and quota runway monitor for Antigravity.',
    }, null, 2) + '\n';

    const sidecarJson = JSON.stringify({
        command: 'node',
        args: ['main.mjs'],
        has_web_ui: true,
        restart_policy: 'always',
    }, null, 2) + '\n';

    // Include a larger repeatable payload so PKZIP exercises Deflate (method 8) alongside Stored (method 0)
    const serverJs = `// compiled server runtime ${version}\n` + 'module.exports = { ok: true };\n'.repeat(40);

    return [
        { name: 'antigravity-context-monitor/plugin.json', data: Buffer.from(manifest, 'utf8'), mode: 0o100644 },
        { name: 'antigravity-context-monitor/sidecars/context_monitor/sidecar.json', data: Buffer.from(sidecarJson, 'utf8'), mode: 0o100644 },
        { name: 'antigravity-context-monitor/sidecars/context_monitor/main.mjs', data: Buffer.from('console.log("sidecar");\n', 'utf8'), mode: 0o100755 },
        { name: 'antigravity-context-monitor/sidecars/context_monitor/runtime/out/app/sidecar-bundle.js', data: Buffer.from(serverJs, 'utf8'), mode: 0o100644 },
        { name: 'antigravity-context-monitor/sidecars/context_monitor/runtime/out/app/sidecar-server.js', data: Buffer.from(serverJs, 'utf8'), mode: 0o100644 },
        { name: 'antigravity-context-monitor/sidecars/context_monitor/runtime/out/app/sidecar-runtime.js', data: Buffer.from(serverJs, 'utf8'), mode: 0o100644 },
    ];
}

function createFakeInstalledPlugin(dir: string, version: string) {
    fs.mkdirSync(path.join(dir, 'sidecars', 'context_monitor', 'runtime', 'out', 'app'), { recursive: true });
    fs.writeFileSync(
        path.join(dir, 'plugin.json'),
        JSON.stringify({ name: 'antigravity-context-monitor', version }, null, 2) + '\n',
        'utf8',
    );
    fs.writeFileSync(
        path.join(dir, 'sidecars', 'context_monitor', 'sidecar.json'),
        JSON.stringify({ command: 'node', args: ['main.mjs'], has_web_ui: true }),
        'utf8',
    );
    fs.writeFileSync(path.join(dir, 'sidecars', 'context_monitor', 'main.mjs'), 'console.log("ok");\n', 'utf8');
    for (const f of ['sidecar-bundle.js', 'sidecar-server.js', 'sidecar-runtime.js']) {
        fs.writeFileSync(
            path.join(dir, 'sidecars', 'context_monitor', 'runtime', 'out', 'app', f),
            `module.exports = { version: "${version}" };\n`,
            'utf8',
        );
    }
}

describe('install-app-plugin CLI parsing, security & cross-platform helpers', () => {
    const tmpDirs: string[] = [];

    afterEach(() => {
        while (tmpDirs.length > 0) {
            const d = tmpDirs.pop();
            if (d) { fs.rmSync(d, { recursive: true, force: true }); }
        }
    });

    it('parses all supported installer CLI modes and flags and rejects invalid inputs', async () => {
        const mod = await loadInstaller();

        expect(mod.parseInstallerArgs([])).toMatchObject({
            action: 'install',
            dryRun: false,
            json: false,
            checkRemote: false,
            useCli: false,
            version: null,
        });

        expect(mod.parseInstallerArgs(['--from-github', '--version', 'v1.17.6', '--use-cli', '--require-checksum'])).toMatchObject({
            action: 'from-github',
            version: '1.17.6',
            useCli: true,
            requireChecksum: true,
        });

        expect(mod.parseInstallerArgs(['--upgrade', '--version=1.18.0-beta.1', '--dry-run'])).toMatchObject({
            action: 'upgrade',
            version: '1.18.0-beta.1',
            dryRun: true,
        });

        expect(mod.parseInstallerArgs(['--status', '--json', '--check-remote'])).toMatchObject({
            action: 'status',
            json: true,
            checkRemote: true,
        });

        expect(mod.parseInstallerArgs(['--uninstall'])).toMatchObject({ action: 'uninstall' });
        expect(mod.parseInstallerArgs(['--print-cdp-guide'])).toMatchObject({ action: 'print-cdp-guide' });
        expect(mod.parseInstallerArgs(['--setup-cdp-launcher'])).toMatchObject({ action: 'setup-cdp-launcher' });
        expect(mod.parseInstallerArgs(['--remove-cdp-launcher'])).toMatchObject({ action: 'remove-cdp-launcher' });
        expect(mod.parseInstallerArgs(['-h'])).toMatchObject({ help: true });

        expect(() => mod.parseInstallerArgs(['--unknown-flag'])).toThrow(/Unknown option/);
        expect(() => mod.parseInstallerArgs(['--allow-missing-checksum'])).toThrow(/SHA256SUMS.txt is mandatory/);
        expect(() => mod.parseInstallerArgs(['--version', '../1.0.0'])).toThrow(/Invalid --version/);
        expect(() => mod.parseInstallerArgs(['--repo', 'https://evil.com/a/b'])).toThrow(/Invalid --repo/);
    });

    it('resolves cross-platform home, plugin, config, sidecar log, and CDP paths', async () => {
        const mod = await loadInstaller();

        expect(mod.getDefaultTargetDir({ HOME: '/Users/alice' }, 'darwin'))
            .toBe(path.join('/Users/alice', '.gemini', 'config', 'plugins', 'antigravity-context-monitor'));
        expect(mod.getDevToolsActivePortPath({ HOME: '/Users/alice' }, 'darwin'))
            .toBe(path.join('/Users/alice', 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'));

        expect(mod.resolveUserHome({ USERPROFILE: 'C:\\Users\\Bob' }, 'win32')).toBe('C:\\Users\\Bob');
        expect(mod.resolveUserHome({ HOMEDRIVE: 'D:', HOMEPATH: '\\Users\\Bob' }, 'win32')).toBe('D:\\Users\\Bob');
        expect(mod.getDevToolsActivePortPath({ USERPROFILE: 'C:\\Users\\Bob', APPDATA: 'C:\\Users\\Bob\\AppData\\Roaming' }, 'win32'))
            .toBe(path.join('C:\\Users\\Bob\\AppData\\Roaming', 'Antigravity', 'DevToolsActivePort'));

        expect(mod.getDevToolsActivePortPath({ HOME: '/home/carol', XDG_CONFIG_HOME: '/home/carol/.xdg' }, 'linux'))
            .toBe(path.join('/home/carol/.xdg', 'Antigravity', 'DevToolsActivePort'));
        expect(mod.getDevToolsActivePortPath({ HOME: '/home/carol' }, 'linux'))
            .toBe(path.join('/home/carol', '.config', 'Antigravity', 'DevToolsActivePort'));
    });

    it('enforces strict HTTPS GitHub host allowlist on initial URLs and redirects', async () => {
        const mod = await loadInstaller();

        for (const okUrl of [
            'https://api.github.com/repos/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/latest',
            'https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.17.6/antigravity-context-monitor-app-1.17.6.zip',
            'https://objects.githubusercontent.com/github-production-release-asset/12345',
            'https://release-assets.githubusercontent.com/github-production-release-asset/12345',
        ]) {
            expect(mod.assertAllowedDownloadUrl(okUrl).protocol).toBe('https:');
        }

        for (const badUrl of [
            'http://github.com/owner/repo/releases/download/v1.0.0/a.zip',
            'file:///etc/passwd',
            'https://evil.example.com/a.zip',
            'https://github.com.evil.example.com/a.zip',
            'https://user:pass@github.com/owner/repo',
            'not-a-url',
        ]) {
            expect(() => mod.assertAllowedDownloadUrl(badUrl)).toThrow();
        }

        // Valid redirect across allowlisted hosts succeeds
        const seen: string[] = [];
        const okRes = await mod.fetchBufferWithAllowlist('https://github.com/a/b/releases/download/v1/x.zip', {
            requestFn: async (urlObj: URL) => {
                seen.push(urlObj.toString());
                if (urlObj.hostname === 'github.com') {
                    return {
                        statusCode: 302,
                        headers: { location: 'https://objects.githubusercontent.com/asset/x.zip' },
                        buffer: Buffer.alloc(0),
                    };
                }
                return { statusCode: 200, headers: {}, buffer: Buffer.from('ok-bytes') };
            },
        });
        expect(okRes.buffer.toString('utf8')).toBe('ok-bytes');
        expect(seen).toHaveLength(2);

        // Redirect onto untrusted host is blocked immediately
        await expect(mod.fetchBufferWithAllowlist('https://github.com/a/b/releases/download/v1/x.zip', {
            requestFn: async () => ({
                statusCode: 302,
                headers: { location: 'https://attacker.example/evil.zip' },
                buffer: Buffer.alloc(0),
            }),
        })).rejects.toThrow(/allowlist/i);

        // Explicit non-443 HTTPS port is rejected
        expect(() => mod.assertAllowedDownloadUrl('https://github.com:8443/a/b/releases/download/v1/x.zip'))
            .toThrow(/port/i);

        // Redirect loop (>5 hops) is blocked
        await expect(mod.fetchBufferWithAllowlist('https://github.com/loop', {
            requestFn: async () => ({
                statusCode: 302,
                headers: { location: 'https://github.com/loop' },
                buffer: Buffer.alloc(0),
            }),
        })).rejects.toThrow(/redirect/i);
    });

    it('parses SHA256SUMS.txt and enforces strict SHA-256 verification', async () => {
        const mod = await loadInstaller();
        const payload = Buffer.from('verified-archive-payload', 'utf8');
        const hex = mod.computeSha256Hex(payload);

        const sumsText = [
            '# release checksums',
            `${hex}  antigravity-context-monitor-app-1.17.6.zip`,
            `${'0'.repeat(64)} *./dist/antigravity-context-monitor-1.17.6.vsix`,
            '',
        ].join('\n');

        const parsed = mod.parseSha256Sums(sumsText);
        expect(parsed.get('antigravity-context-monitor-app-1.17.6.zip')).toBe(hex);
        expect(parsed.get('antigravity-context-monitor-1.17.6.vsix')).toBe('0'.repeat(64));

        expect(mod.verifyBufferSha256(payload, hex, 'test.zip')).toBe(hex);
        expect(() => mod.verifyBufferSha256(Buffer.from('tampered'), hex, 'test.zip')).toThrow(/checksum mismatch/i);
    });

    it('protects against zip-slip path traversal, symlinks, and CRC corruption in ZIP extraction', async () => {
        const mod = await loadInstaller();
        const packager = await loadPackager();
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-zip-sec-'));
        tmpDirs.push(tmpBase);

        // Path traversal / absolute / drive / NUL checks
        for (const badPath of [
            '../escape.txt',
            'antigravity-context-monitor/../../escape.txt',
            '/etc/passwd',
            'C:\\Windows\\System32\\evil.dll',
            'foo\\..\\..\\bar.txt',
            'good/\0bad.txt',
        ]) {
            expect(() => mod.assertSafeArchiveEntryPath(badPath, tmpBase)).toThrow();
        }

        // Malicious zip-slip ZIP archive must be rejected before writing outside dest
        const evilSlipZip = packager.buildZipBuffer([
            { name: '../pwned.txt', data: Buffer.from('nope'), mode: 0o100644 },
        ]);
        const slipDest = path.join(tmpBase, 'slip-out');
        expect(() => mod.extractZipBufferSafely(evilSlipZip, slipDest)).toThrow(/traversal/i);
        expect(fs.existsSync(path.join(tmpBase, 'pwned.txt'))).toBe(false);

        // Symlink entry (Unix mode S_IFLNK = 0o120777) must be rejected — even when versionMadeBy hostOs != 3
        const symlinkZip = packager.buildZipBuffer([
            { name: 'antigravity-context-monitor/evil-link', data: Buffer.from('/etc/passwd'), mode: 0o120777 },
        ]);
        const symDest = path.join(tmpBase, 'sym-out');
        expect(() => mod.extractZipBufferSafely(symlinkZip, symDest)).toThrow(/symlink/i);

        const spoofedHostOsSymlinkZip = Buffer.from(symlinkZip);
        const cdSigOffset = spoofedHostOsSymlinkZip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
        expect(cdSigOffset).toBeGreaterThan(-1);
        spoofedHostOsSymlinkZip.writeUInt16LE(20, cdSigOffset + 4); // hostOs=0 (DOS) + version 2.0
        expect(() => mod.extractZipBufferSafely(spoofedHostOsSymlinkZip, path.join(tmpBase, 'sym-dos-out'))).toThrow(/symlink/i);

        // Corrupted CRC-32 payload must be rejected
        const validZip: Buffer = packager.buildZipBuffer(makeMinimalPluginEntries('1.17.6'));
        const corrupted = Buffer.from(validZip);
        // Flip a byte inside the first local file header CRC field (offset 14)
        corrupted[14] ^= 0xff;
        // Also flip in central directory? Even flipping payload byte triggers CRC check
        const payloadCorrupted = Buffer.from(validZip);
        const markerIdx = payloadCorrupted.indexOf(Buffer.from('Antigravity Context Monitor'));
        if (markerIdx !== -1) {
            payloadCorrupted[markerIdx] ^= 0x01;
            expect(() => mod.extractZipBufferSafely(payloadCorrupted, path.join(tmpBase, 'crc-out'))).toThrow(/CRC-32|inflate|invalid/i);
        }

        // Valid ZIP extracts both Stored and Deflate entries cleanly
        const okDest = path.join(tmpBase, 'ok-out');
        const extracted = mod.extractZipBufferSafely(validZip, okDest);
        expect(extracted.extractedFiles).toBe(6);
        expect(extracted.pluginRoot).toBe(path.join(okDest, 'antigravity-context-monitor'));
        const validated = mod.validatePluginBundle(extracted.pluginRoot, { requireSidecarEntrypoints: true });
        expect(validated.version).toBe('1.17.6');
    });

    it('preserves unrelated target directories and reports a failed rollback without deleting the backup', async () => {
        const mod = await loadInstaller();
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-target-ownership-'));
        tmpDirs.push(root);
        const source = path.join(root, 'source');
        const other = path.join(root, 'workspace');
        const target = path.join(root, 'installed');
        createFakeInstalledPlugin(source, '1.18.0');
        fs.mkdirSync(other);
        fs.writeFileSync(path.join(other, 'notes'), 'keep');
        const rejectForeign = () => {
            expect(() => mod.installPluginAtomic(source, other)).toThrow(/unrecognized plugin destination/);
            expect(() => mod.runInstaller({ action: 'uninstall', target: other })).toThrow(/unrecognized plugin destination/);
        };
        rejectForeign();
        fs.writeFileSync(path.join(other, 'plugin.json'), JSON.stringify({ name: 'antigravity-context-monitor' }));
        rejectForeign();
        fs.copyFileSync(path.join(source, 'plugin.json'), path.join(other, 'plugin.json'));
        rejectForeign();
        fs.symlinkSync(path.join(source, 'sidecars'), path.join(other, 'sidecars'), 'junction');
        rejectForeign();
        expect(fs.readFileSync(path.join(other, 'notes'), 'utf8')).toBe('keep');
        createFakeInstalledPlugin(target, '1.17.11');
        let backup = '';
        expect(() => mod.installPluginAtomic(source, target, {
            onBeforeSwap: ({ backupDir }: { backupDir: string }) => {
                backup = backupDir;
                fs.mkdirSync(target);
                fs.writeFileSync(path.join(target, 'external'), 'keep');
                throw new Error('concurrent change');
            },
        })).toThrow(/rollback failed.*Target .*present.*Backup .*present/i);
        expect(JSON.parse(fs.readFileSync(path.join(backup, 'plugin.json'), 'utf8')).version).toBe('1.17.11');
        expect(fs.readFileSync(path.join(target, 'external'), 'utf8')).toBe('keep');
    });

    it('rejects overlapping source and install trees before staging or delegating, including directory aliases', async () => {
        const mod = await loadInstaller();
        const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-nested-'));
        tmpDirs.push(home);
        const env = installerFixtureEnv(home);
        const target = mod.getDefaultTargetDir(env);
        const source = path.join(target, 'local-build');
        const alias = path.join(home, 'linked-source');
        createFakeInstalledPlugin(target, '1.18.5');
        createFakeInstalledPlugin(source, '2.0.0');
        fs.symlinkSync(source, alias, 'junction');
        for (const input of [source, target, alias]) {
            expect(() => mod.installPluginAtomic(input, target)).toThrow(/separate directories/);
            expect(() => mod.runInstaller({ action: 'upgrade', source: input, env, useCli: true })).toThrow(/separate directories/);
        }
        expect(() => mod.installPluginAtomic(source, path.join(alias, 'created', 'nested'))).toThrow(/separate directories/);
        expect(fs.existsSync(path.join(source, 'created'))).toBe(false);
        expect(JSON.parse(fs.readFileSync(path.join(source, 'plugin.json'), 'utf8')).version).toBe('2.0.0');
        expect(JSON.parse(fs.readFileSync(path.join(target, 'plugin.json'), 'utf8')).version).toBe('1.18.5');
    });

    it('validates staging before replacement and rolls back only the failed first-install generation', async () => {
        const mod = await loadInstaller();
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-first-swap-'));
        tmpDirs.push(root);
        const source = path.join(root, 'source');
        const target = path.join(root, 'target');
        createFakeInstalledPlugin(source, '1.18.4');
        for (const replaced of [false, true]) {
            expect(() => mod.installPluginAtomic(source, target, { renameDir(from: string, to: string) {
                fs.renameSync(from, to);
                if (replaced) {
                    fs.renameSync(to, path.join(root, 'displaced'));
                    fs.mkdirSync(to);
                    fs.writeFileSync(path.join(to, 'keep'), 'other installer');
                } else { fs.rmSync(path.join(to, 'plugin.json')); }
            } })).toThrow(/missing plugin.json/);
            expect(fs.existsSync(target)).toBe(replaced);
        }
        expect(fs.readFileSync(path.join(target, 'keep'), 'utf8')).toBe('other installer');
        fs.rmSync(path.join(source, 'plugin.json'));
        let swapped = false;
        const empty = path.join(root, 'new-install');
        expect(() => mod.installPluginAtomic(source, empty, { onBeforeSwap: () => { swapped = true; } })).toThrow(/missing plugin.json/);
        expect(swapped).toBe(false);
        expect(fs.existsSync(empty)).toBe(false);
    });

    it.skipIf(process.platform === 'win32')('uses the selected home and PATH for all delegated agy commands', async () => {
        const mod = await loadInstaller();
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-agy-env-'));
        tmpDirs.push(root);
        const bin = path.join(root, 'bin');
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, 'agy'), '#!/bin/sh\nprintf "%s|%s\\n" "$HOME" "$*" >> "$ACM_TEST_LOG"\n', { mode: 0o755 });
        const log = path.join(root, 'calls.log');
        const env = { HOME: root, PATH: bin, ACM_TEST_LOG: log };
        const source = path.join(root, 'source');
        createFakeInstalledPlugin(source, '1.18.0');
        mod.runInstaller({ action: 'install', useCli: true, source, env });
        createFakeInstalledPlugin(mod.getDefaultTargetDir(env), '1.18.0');
        mod.runInstaller({ action: 'uninstall', useCli: true, env });
        expect(fs.readFileSync(log, 'utf8').trim().split('\n')).toEqual([
            root + '|--version', root + '|plugin install ' + source,
            root + '|--version', root + '|plugin enable antigravity-context-monitor',
            root + '|--version', root + '|plugin uninstall antigravity-context-monitor',
        ]);
    });

    it('leaves a long-lived owner lock and incompatible config schema intact', async () => {
        const mod = await loadInstaller();
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-config-owner-'));
        tmpDirs.push(root);
        const configPath = path.join(root, 'config.json');
        const lockPath = configPath + '.acm.lock';
        const raw = JSON.stringify({ plugins: [{ name: 'third-party', grants: ['keep'] }] });
        fs.writeFileSync(configPath, raw);
        const lock = JSON.stringify({ pid: process.pid, owner: 'test', nonce: 'live', acquiredAt: 10 });
        fs.writeFileSync(lockPath, lock);
        expect(mod.ensurePluginEnabled({ configPath, lockTimeoutMs: 0, lockStaleMs: 1 }).method)
            .toBe('manual-enable-required');
        expect(fs.readFileSync(lockPath, 'utf8')).toBe(lock);
        fs.unlinkSync(lockPath);
        expect(mod.ensurePluginEnabled({ configPath }).method).toBe('manual-enable-required');
        expect(fs.readFileSync(configPath, 'utf8')).toBe(raw);
    });

    it('performs atomic backup + swap and rolls back cleanly on swap failure', async () => {
        const mod = await loadInstaller();
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-atomic-'));
        tmpDirs.push(tmpBase);

        const targetDir = path.join(tmpBase, 'plugins', 'antigravity-context-monitor');
        const srcNew = path.join(tmpBase, 'src-1.17.6');
        createFakeInstalledPlugin(targetDir, '1.17.5');
        createFakeInstalledPlugin(srcNew, '1.17.6');

        // Failure mid-swap restores original v1.17.5 intact
        expect(() => mod.installPluginAtomic(srcNew, targetDir, {
            onBeforeSwap: () => { throw new Error('Simulated disk swap error'); },
        })).toThrow(/Simulated disk swap error/);
        expect(JSON.parse(fs.readFileSync(path.join(targetDir, 'plugin.json'), 'utf8')).version).toBe('1.17.5');
        expect(fs.readdirSync(path.dirname(targetDir))).toEqual(['antigravity-context-monitor']);

        // Successful swap updates to v1.17.6 and removes backup dir
        const swap = mod.installPluginAtomic(srcNew, targetDir);
        expect(swap).toEqual({ previousVersion: '1.17.5', replaced: true });
        expect(JSON.parse(fs.readFileSync(path.join(targetDir, 'plugin.json'), 'utf8')).version).toBe('1.17.6');
        expect(fs.readdirSync(path.dirname(targetDir))).toEqual(['antigravity-context-monitor']);
    });

    it('checks every restored v1.17.11 file after a locked swap without relaxing incoming package validation', async () => {
        const mod = await loadInstaller();
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-old-layout-'));
        tmpDirs.push(root);
        const target = path.join(root, 'installed');
        const source = path.join(root, 'new');
        createFakeInstalledPlugin(target, '1.17.11');
        createFakeInstalledPlugin(source, '2.0.0');
        const runtime = path.join(target, 'sidecars/context_monitor/runtime');
        fs.unlinkSync(path.join(runtime, 'out/app/sidecar-bundle.js'));
        fs.writeFileSync(path.join(runtime, 'out/webview-document.js'), 'legacy renderer');
        fs.writeFileSync(path.join(runtime, 'package.json'), JSON.stringify({
            name: 'antigravity-context-monitor-app-runtime', private: true, version: '1.17.11',
        }));
        expect(() => mod.installPluginAtomic(target, path.join(root, 'fresh'))).toThrow(/missing .*sidecar-bundle/);
        for (const corrupt of [false, true]) {
            let backup = '';
            const update = () => mod.installPluginAtomic(source, target, {
                renameDir: () => { throw Object.assign(new Error('locked'), { code: 'EBUSY' }); },
                onBeforeSwap({ backupDir, stagingDir }: { backupDir: string; stagingDir: string }) {
                    backup = backupDir;
                    fs.unlinkSync(path.join(stagingDir, 'sidecars/context_monitor/runtime/out/app/sidecar-runtime.js'));
                },
                rollbackRenameFile(from: string, to: string) {
                    fs.renameSync(from, to);
                    if (corrupt && to.endsWith('main.mjs')) { fs.appendFileSync(to, 'broken'); }
                },
            });
            expect(update).toThrow(corrupt ? /Restored files differ/ : /missing .*sidecar-runtime/);
            expect(fs.existsSync(backup)).toBe(corrupt);
            expect(fs.readFileSync(path.join(corrupt ? backup : target, 'sidecars/context_monitor/main.mjs'), 'utf8'))
                .toBe('console.log("ok");\n');
        }
    });

    it('leaves a replacement directory untouched when a locked target changes during staging', async () => {
        const mod = await loadInstaller();
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-locked-target-'));
        tmpDirs.push(root);
        const source = path.join(root, 'source');
        const target = path.join(root, 'installed');
        const original = path.join(root, 'displaced');
        createFakeInstalledPlugin(source, '2.0.0');
        createFakeInstalledPlugin(target, '1.18.5');
        let backup = '';
        expect(() => mod.installPluginAtomic(source, target, {
            renameDir: () => { throw Object.assign(new Error('locked'), { code: 'EBUSY' }); },
            onBeforeSwap: ({ backupDir }: { backupDir: string }) => {
                backup = backupDir;
                fs.renameSync(target, original);
                fs.mkdirSync(target);
                fs.writeFileSync(path.join(target, 'foreign.txt'), 'keep');
            },
        })).toThrow(/plugin destination changed/i);
        expect(fs.readdirSync(target)).toEqual(['foreign.txt']);
        expect(fs.readFileSync(path.join(target, 'foreign.txt'), 'utf8')).toBe('keep');
        for (const dir of [original, backup]) {
            expect(JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')).version).toBe('1.18.5');
        }
    });

    it('Issue #79: installPluginAtomic falls back to transactional in-place swap & rollback under Windows EBUSY directory locks', async () => {
        const mod = await loadInstaller();
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-win-ebusy-'));
        tmpDirs.push(tmpBase);

        const targetDir = path.join(tmpBase, 'plugins', 'antigravity-context-monitor');
        const srcNew = path.join(tmpBase, 'src-1.18.0');
        createFakeInstalledPlugin(targetDir, '1.17.11');
        fs.mkdirSync(path.join(targetDir, 'sidecars', 'context_monitor', 'old-sub'), { recursive: true });
        fs.writeFileSync(path.join(targetDir, 'sidecars', 'context_monitor', 'old-sub', 'obsolete.js'), '// stale', 'utf8');
        createFakeInstalledPlugin(srcNew, '1.18.0');
        fs.writeFileSync(path.join(srcNew, 'new-asset.txt'), 'brand-new', 'utf8');

        const alwaysEbusyRenameDir = () => {
            throw Object.assign(new Error('EBUSY: resource busy or locked, rename'), { code: 'EBUSY' });
        };
        const ebusySidecarRmdir = (dirPath: string) => {
            if (dirPath.includes('context_monitor')) {
                throw Object.assign(new Error('EBUSY: resource busy or locked, rmdir'), { code: 'EBUSY' });
            }
            fs.rmdirSync(dirPath);
        };

        // 1. Mid-swap file lock rolls back cleanly without deleting locked CWD or leaving .acm-stage-* debris
        expect(() => mod.installPluginAtomic(srcNew, targetDir, {
            renameDir: alwaysEbusyRenameDir,
            rmdirDir: ebusySidecarRmdir,
            renameFile: (src: string, dest: string) => {
                if (dest.endsWith('main.mjs')) {
                    throw Object.assign(new Error('EPERM: locked main.mjs'), { code: 'EPERM' });
                }
                fs.renameSync(src, dest);
            },
        })).toThrow(/locked main\.mjs/i);

        expect(JSON.parse(fs.readFileSync(path.join(targetDir, 'plugin.json'), 'utf8')).version).toBe('1.17.11');
        expect(fs.readFileSync(path.join(targetDir, 'sidecars', 'context_monitor', 'old-sub', 'obsolete.js'), 'utf8')).toBe('// stale');
        expect(fs.existsSync(path.join(targetDir, 'new-asset.txt'))).toBe(false);
        expect(fs.readdirSync(targetDir).some(f => f.includes('.acm-stage-'))).toBe(false);
        expect(fs.readdirSync(path.dirname(targetDir))).toEqual(['antigravity-context-monitor']);

        // 2. Rollback failure preserves backup directory and throws clear error
        expect(() => mod.installPluginAtomic(srcNew, targetDir, {
            renameDir: alwaysEbusyRenameDir,
            rmdirDir: ebusySidecarRmdir,
            renameFile: (src: string, dest: string) => {
                if (dest.endsWith('main.mjs')) {
                    throw Object.assign(new Error('EPERM: locked main.mjs'), { code: 'EPERM' });
                }
                fs.renameSync(src, dest);
            },
            rollbackRenameFile: (src: string, dest: string) => {
                if (dest.endsWith('plugin.json')) {
                    throw Object.assign(new Error('EBUSY: locked on rollback'), { code: 'EBUSY' });
                }
                fs.renameSync(src, dest);
            },
        })).toThrow(/rollback failed.*Backup .*present/i);

        // Clean backup artifacts from forced rollback-failure case and re-seed for success test
        const targetDirOk = path.join(tmpBase, 'plugins-ok', 'antigravity-context-monitor');
        createFakeInstalledPlugin(targetDirOk, '1.17.11');
        fs.mkdirSync(path.join(targetDirOk, 'sidecars', 'context_monitor', 'old-sub'), { recursive: true });
        fs.writeFileSync(path.join(targetDirOk, 'sidecars', 'context_monitor', 'old-sub', 'obsolete.js'), '// stale', 'utf8');

        // 3. Successful transactional in-place upgrade even when targetDir & sidecars/context_monitor are locked!
        const res = mod.installPluginAtomic(srcNew, targetDirOk, {
            renameDir: alwaysEbusyRenameDir,
            rmdirDir: ebusySidecarRmdir,
        });
        expect(res).toEqual({ previousVersion: '1.17.11', replaced: true });
        expect(JSON.parse(fs.readFileSync(path.join(targetDirOk, 'plugin.json'), 'utf8')).version).toBe('1.18.0');
        expect(fs.readFileSync(path.join(targetDirOk, 'new-asset.txt'), 'utf8')).toBe('brand-new');
        expect(fs.existsSync(path.join(targetDirOk, 'sidecars', 'context_monitor', 'old-sub', 'obsolete.js'))).toBe(false);
        expect(fs.readdirSync(targetDirOk).some(f => f.includes('.acm-stage-'))).toBe(false);
        expect(fs.readdirSync(path.dirname(targetDirOk))).toEqual(['antigravity-context-monitor']);
    });

    it('requests manual enablement without modifying absent, valid or malformed host config', async () => {
        const mod = await loadInstaller();
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cfg-'));
        tmpDirs.push(tmpBase);

        // Missing config.json -> does not create a partial config file
        const missingCfg = path.join(tmpBase, 'missing-config.json');
        const resMissing = mod.ensurePluginEnabled({ configPath: missingCfg, allowCli: false });
        expect(resMissing).toMatchObject({ updated: false, enabled: null, method: 'manual-enable-required' });
        expect(fs.existsSync(missingCfg)).toBe(false);

        const cfgPath = path.join(tmpBase, 'config.json');
        const originalConfig = {
            plugins: {
                'antigravity-context-monitor': { enabled: false, customFlag: 'keep-me' },
                'other-plugin': { enabled: true },
            },
            sidecars: {
                'swarm/swarm_board': { projectId: 'abc-123' },
            },
            userSettings: {
                useAiCredits: false,
                permissionPreset: 'AGENT_PERMISSION_PRESET_TURBO',
            },
        };
        const originalBytes = Buffer.from(JSON.stringify(originalConfig, null, 2) + '\r\n');
        fs.writeFileSync(cfgPath, originalBytes, { mode: 0o600 });

        const resUpdated = mod.ensurePluginEnabled({ configPath: cfgPath, allowCli: false });
        expect(resUpdated).toMatchObject({ updated: false, enabled: null, method: 'manual-enable-required' });

        const updatedConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        expect(fs.readFileSync(cfgPath)).toEqual(originalBytes);
        expect(updatedConfig).toEqual(originalConfig);
        expect(updatedConfig.plugins['other-plugin']).toEqual({ enabled: true });
        expect(updatedConfig.sidecars).toEqual(originalConfig.sidecars);
        expect(updatedConfig.userSettings).toEqual(originalConfig.userSettings);

        // Malformed config.json -> refuses to overwrite
        const badCfg = path.join(tmpBase, 'bad-config.json');
        fs.writeFileSync(badCfg, '{broken json', 'utf8');
        const resBad = mod.ensurePluginEnabled({ configPath: badCfg, allowCli: false });
        expect(resBad).toMatchObject({ updated: false, enabled: null, method: 'manual-enable-required' });
        expect(fs.readFileSync(badCfg, 'utf8')).toBe('{broken json');
    });

    it('installs & upgrades via --from-github / --upgrade with SHA-256 verification and --install auto-fallback', async () => {
        const mod = await loadInstaller();
        const packager = await loadPackager();
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-gh-e2e-'));
        tmpDirs.push(tmpBase);

        const zipBuf: Buffer = packager.buildZipBuffer(makeMinimalPluginEntries('1.17.6'));
        const zipSha = mod.computeSha256Hex(zipBuf);
        const zipName = 'antigravity-context-monitor-app-1.17.6.zip';
        const sumsBuf = Buffer.from(`${zipSha}  ${zipName}\n`, 'utf8');

        const releaseJson = {
            tag_name: 'v1.17.6',
            html_url: 'https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/tag/v1.17.6',
            assets: [
                {
                    name: zipName,
                    size: zipBuf.length,
                    browser_download_url: `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.17.6/${zipName}`,
                },
                {
                    name: 'SHA256SUMS.txt',
                    browser_download_url: 'https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.17.6/SHA256SUMS.txt',
                },
            ],
        };

        const mockRequestFn = async (urlObj: URL) => {
            if (urlObj.hostname === 'api.github.com') {
                return { statusCode: 200, headers: {}, buffer: Buffer.from(JSON.stringify(releaseJson)) };
            }
            if (urlObj.pathname.endsWith('.zip')) {
                return { statusCode: 200, headers: {}, buffer: zipBuf };
            }
            if (urlObj.pathname.endsWith('SHA256SUMS.txt')) {
                return { statusCode: 200, headers: {}, buffer: sumsBuf };
            }
            return { statusCode: 404, headers: {}, buffer: Buffer.from('Not Found') };
        };

        const targetDir = path.join(tmpBase, 'plugins', 'antigravity-context-monitor');
        const cfgPath = path.join(tmpBase, 'config.json');
        fs.writeFileSync(cfgPath, JSON.stringify({ plugins: {}, userSettings: { keep: 1 } }), 'utf8');

        // 1. Dry-run touches nothing
        const dry = await mod.runInstallerAsync({
            action: 'from-github',
            target: targetDir,
            configPath: cfgPath,
            dryRun: true,
            requestFn: mockRequestFn,
        });
        expect(dry.dryRun).toBe(true);
        expect(dry.version).toBe('1.17.6');
        expect(fs.existsSync(targetDir)).toBe(false);

        // 2. Existing v1.17.5 upgraded cleanly via --upgrade with SHA-256 verification
        createFakeInstalledPlugin(targetDir, '1.17.5');
        const upgraded = await mod.runInstallerAsync({
            action: 'upgrade',
            target: targetDir,
            configPath: cfgPath,
            requestFn: mockRequestFn,
        });
        expect(upgraded.version).toBe('1.17.6');
        expect(upgraded.previousVersion).toBe('1.17.5');
        expect(upgraded.replaced).toBe(true);
        expect(upgraded.reloadRequired).toBe(true);
        expect(upgraded.checksumVerified).toBe(true);
        expect(upgraded.sha256).toBe(zipSha);
        expect(JSON.parse(fs.readFileSync(path.join(targetDir, 'plugin.json'), 'utf8')).version).toBe('1.17.6');
        expect(upgraded.registration.method).toBe('manual-enable-required');
        expect(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).plugins).toEqual({});
        expect(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).userSettings).toEqual({ keep: 1 });

        // 3. Checksum mismatch rejects tampered download and preserves installed v1.17.6
        const badSumsRequestFn = async (urlObj: URL) => {
            if (urlObj.pathname.endsWith('SHA256SUMS.txt')) {
                return { statusCode: 200, headers: {}, buffer: Buffer.from(`${'f'.repeat(64)}  ${zipName}\n`) };
            }
            return mockRequestFn(urlObj);
        };
        await expect(mod.runInstallerAsync({
            action: 'upgrade',
            target: targetDir,
            configPath: cfgPath,
            requestFn: badSumsRequestFn,
        })).rejects.toThrow(/checksum mismatch/i);
        expect(JSON.parse(fs.readFileSync(path.join(targetDir, 'plugin.json'), 'utf8')).version).toBe('1.17.6');

        // 3b. Missing entry in published SHA256SUMS.txt fails closed even without --require-checksum
        const missingEntryRequestFn = async (urlObj: URL) => {
            if (urlObj.pathname.endsWith('SHA256SUMS.txt')) {
                return { statusCode: 200, headers: {}, buffer: Buffer.from(`${'a'.repeat(64)}  other-file.vsix\n`) };
            }
            return mockRequestFn(urlObj);
        };
        await expect(mod.runInstallerAsync({
            action: 'upgrade',
            target: targetDir,
            configPath: cfgPath,
            requestFn: missingEntryRequestFn,
        })).rejects.toThrow(/did not contain an entry/i);

        // 4. --install auto-falls back to --from-github when local dist/out are missing
        const emptyRepo = path.join(tmpBase, 'empty-repo');
        fs.mkdirSync(emptyRepo, { recursive: true });
        const fallbackTarget = path.join(tmpBase, 'fallback-target');
        const fallbackRes = await mod.runInstallerAsync({
            action: 'install',
            repoRoot: emptyRepo,
            target: fallbackTarget,
            requestFn: mockRequestFn,
        });
        expect(fallbackRes.sourceMode).toBe('github');
        expect(fallbackRes.version).toBe('1.17.6');
        expect(fs.existsSync(path.join(fallbackTarget, 'plugin.json'))).toBe(true);
    });

    it('reports complete --status diagnostics (plugin, config, sidecar, CDP, IDE VSIX, remote check) and --print-cdp-guide', async () => {
        const mod = await loadInstaller();
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-status-'));
        tmpDirs.push(tmpBase);

        const fakeHome = path.join(tmpBase, 'home');
        const fakeEnv = installerFixtureEnv(fakeHome);
        const targetDir = mod.getDefaultTargetDir(fakeEnv, 'darwin');
        const configPath = mod.getDefaultConfigPath(fakeEnv, 'darwin');
        const sidecarLogPath = mod.getSidecarLogPath(fakeEnv, 'darwin');
        const cdpPortPath = mod.getDevToolsActivePortPath(fakeEnv, 'darwin');
        const sidecarRoot = path.join(fakeHome, '.gemini', 'antigravity', 'sidecar_data', 'antigravity-context-monitor', 'context_monitor');
        expect(sidecarLogPath).toBe(path.join(sidecarRoot, 'logs', 'sidecar.log'));
        const instanceDir = path.join(sidecarRoot, 'data');
        fs.mkdirSync(instanceDir, { recursive: true });
        const instance = { instanceId: 'fixture-instance', pid: 42424, listeningPort: 54321, version: '1.17.5', buildId: 'old', processStartTime: 'fixture-start', heartbeatAtMs: Date.now() };
        const storeInstance = (patch: Partial<typeof instance>) => fs.writeFileSync(path.join(instanceDir, 'runtime-instance.json'), JSON.stringify({ ...instance, ...patch }));
        storeInstance({});
        const fakeLauncher = { systemAppsDir: path.join(fakeHome, 'systemApps'), appPath: path.join(fakeHome, 'host.app') };

        createFakeInstalledPlugin(targetDir, '1.17.6');
        fs.mkdirSync(path.dirname(configPath), { recursive: true });
        fs.writeFileSync(configPath, JSON.stringify({
            plugins: { 'antigravity-context-monitor': { enabled: true } },
            sidecars: { 'antigravity-context-monitor/context_monitor': { schemaVersion: 1 } },
        }), 'utf8');

        fs.mkdirSync(path.dirname(sidecarLogPath), { recursive: true });
        fs.writeFileSync(sidecarLogPath, '[sidecar] listening on 127.0.0.1:54320\n', 'utf8');

        fs.mkdirSync(path.dirname(cdpPortPath), { recursive: true });
        fs.writeFileSync(cdpPortPath, '9222\n/devtools/browser/test-id\n', 'utf8');

        const ideExtDir = path.join(fakeHome, '.antigravity-ide', 'extensions', 'agi-is-going-to-arrive.antigravity-context-monitor-1.17.6');
        fs.mkdirSync(ideExtDir, { recursive: true });
        fs.writeFileSync(path.join(ideExtDir, 'package.json'), JSON.stringify({ version: '1.17.6' }), 'utf8');

        const status = await mod.collectStatus({
            ...fakeLauncher,
            env: fakeEnv,
            platform: 'darwin',
            checkRemote: true,
            probeHealthFn: async (port: number) => ({
                instanceId: instance.instanceId, buildId: instance.buildId,
                ok: port === 54321,
                surface: 'app-sidecar',
                version: '1.17.5',
                pid: 42424,
            }),
            probeCdpPortFn: async (port: number) => port === 9222,
            requestFn: async () => ({
                statusCode: 200,
                headers: {},
                buffer: Buffer.from(JSON.stringify({
                    tag_name: 'v1.17.11',
                    html_url: 'https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/tag/v1.17.11',
                    assets: [
                        ...['antigravity-context-monitor-app-1.17.11.zip', 'SHA256SUMS.txt'].map(name => ({ name,
                            browser_download_url: `https://github.com/${APPROVED_GITHUB_REPO_SLUG}/releases/download/v1.17.11/${name}` })),
                    ],
                })),
            }),
        });

        expect(status.appPlugin).toMatchObject({
            installed: true,
            version: '1.17.6',
            hasCompiledRuntime: true,
            enabled: true,
            enabledInConfig: true,
            sidecarConfigured: true,
        });
        expect(status.sidecar).toMatchObject({
            logExists: true,
            listeningPort: 54321,
            processActive: true,
            runningPid: 42424,
            runningVersion: '1.17.5',
            reloadRequired: true,
        });
        expect(status.cdp).toMatchObject({
            active: true,
            stale: false,
            port: 9222,
            wsPath: '/devtools/browser/test-id',
        });
        expect(status.cdpLauncher).toMatchObject({
            installed: false,
            platform: 'darwin',
            path: path.join(fakeHome, 'Applications', 'Antigravity (CDP).app'),
        });
        expect(status.ideVsix.installed).toBe(true);
        expect(status.ideVsix.installations[0]).toMatchObject({
            editor: 'Antigravity IDE',
            version: '1.17.6',
        });
        expect(status.remote).toMatchObject({
            checked: true,
            latestVersion: '1.17.11',
            updateAvailable: true,
            hasChecksums: true,
            error: null,
        });

        const runtimePackage = path.join(targetDir, 'sidecars', 'context_monitor', 'runtime', 'package.json');
        fs.writeFileSync(runtimePackage, JSON.stringify({ version: '1.17.6', buildId: 'on-disk', bundled: true }));
        const probe = (health: Record<string, unknown>) => mod.collectStatus({
            ...fakeLauncher, env: fakeEnv, platform: 'darwin', probeCdpPort: false, probeHealthFn: async () => health,
        });
        const info = { ok: true, surface: 'app-sidecar', instanceId: instance.instanceId, version: '1.17.6', pid: 42 };
        storeInstance({ version: info.version, pid: info.pid, buildId: 'older' });
        expect((await probe({ ...info, surface: 'other' })).sidecar).toMatchObject({ processActive: false, runningPid: null });
        expect((await probe(info)).sidecar.healthStatus).toBe('unknown');
        expect((await probe({ ...info, buildId: 'older' })).sidecar.reloadRequired).toBe(true);
        storeInstance({ version: info.version, pid: info.pid, buildId: 'on-disk' });
        expect((await probe({ ...info, buildId: 'on-disk' })).sidecar.reloadRequired).toBe(false);

        const cdpGuide = mod.runInstaller({ action: 'print-cdp-guide' }).guide;
        expect(cdpGuide).toContain('--remote-debugging-port=0');
        expect(cdpGuide).toContain('--setup-cdp-launcher');
        expect(cdpGuide).toContain('--remove-cdp-launcher');
        expect(cdpGuide).toContain('while pgrep -f');
        expect(cdpGuide).toMatch(/5-Second|5 秒/);
        expect(cdpGuide).toContain('[macOS]');
        expect(cdpGuide).toContain('[Windows]');
        expect(cdpGuide).toContain('[Linux]');
        expect(cdpGuide).toContain('PowerShell:');
        expect(cdpGuide).toContain('CMD / Run dialog:');
        expect(cdpGuide).toMatch(/Auto-Update|自动更新/);
        expect(cdpGuide).toMatch(/Zero Binary Patching|零二进制/);
    });

    it('supports --setup-cdp-launcher, --remove-cdp-launcher, --dry-run, and --status --json cdpLauncher field', async () => {
        const mod = await loadInstaller();
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cli-launcher-'));
        tmpDirs.push(tmpBase);

        const fakeHome = path.join(tmpBase, 'home');
        const fakeApp = path.join(tmpBase, 'Antigravity.app');
        fs.mkdirSync(path.join(fakeApp, 'Contents', 'Resources'), { recursive: true });
        fs.writeFileSync(path.join(fakeApp, 'Contents', 'Resources', 'icon.icns'), 'icns');

        const macOptions = { platform: 'darwin', homeDir: fakeHome, env: installerFixtureEnv(fakeHome), appPath: fakeApp,
            execFileSyncFn: () => { throw new Error('fixture uses the raw icon'); } };
        // 1. Dry-run creates nothing
        const dryRes = await mod.runInstallerAsync({ ...macOptions, action: 'setup-cdp-launcher', dryRun: true });
        expect(dryRes).toMatchObject({
            action: 'setup-cdp-launcher',
            ok: true,
            dryRun: true,
            platform: 'darwin',
        });
        expect(fs.existsSync(dryRes.launcherPath)).toBe(false);

        // 2. Real setup creates ~/Applications/Antigravity (CDP).app and --status reports installed: true
        const setupRes = await mod.runInstallerAsync({ ...macOptions, action: 'setup-cdp-launcher' });
        expect(setupRes.ok).toBe(true);
        expect(setupRes.status.installed).toBe(true);
        const macLaunchPath = path.join(setupRes.launcherPath, 'Contents', 'MacOS', 'launch');
        expect(fs.existsSync(path.join(setupRes.launcherPath, 'Contents', 'Info.plist'))).toBe(true);
        expect(fs.existsSync(macLaunchPath)).toBe(true);
        const macLaunchScript = fs.readFileSync(macLaunchPath, 'utf8');
        expect(macLaunchScript).toContain("-e 'activate'");
        expect(macLaunchScript).toContain('Allow Automation permission for Antigravity (CDP)');
        if (process.platform !== 'win32') {
            execFileSync('bash', ['-n', macLaunchPath], { stdio: 'pipe' });
        }

        const statusInstalled = await mod.collectStatus({
            ...macOptions,
            probeHealth: false,
            probeCdpPort: false,
        });
        expect(statusInstalled.cdpLauncher).toMatchObject({
            installed: true,
            platform: 'darwin',
            path: setupRes.launcherPath,
        });

        // 3. CLI subprocess --status --json with isolated HOME returns cdpLauncher object
        const cliOut = execFileSync(process.execPath, [INSTALLER_PATH, '--status', '--json'], {
            encoding: 'utf8',
            env: installerFixtureEnv(fakeHome),
        });
        const cliJson = JSON.parse(cliOut);
        expect(cliJson.cdpLauncher).toMatchObject({
            installed: process.platform === 'darwin',
            platform: process.platform,
        });
        expect(typeof cliJson.cdpLauncher.path).toBe('string');

        // 4. --remove-cdp-launcher removes launcher cleanly
        const removeRes = await mod.runInstallerAsync({ ...macOptions, action: 'remove-cdp-launcher' });
        expect(removeRes).toMatchObject({
            action: 'remove-cdp-launcher',
            ok: true,
            existed: true,
            removed: true,
        });
        expect(removeRes.status.installed).toBe(false);
        expect(fs.existsSync(setupRes.launcherPath)).toBe(false);

        // 5. Linux launcher via installer (including custom appPath with apostrophe & closing brace)
        const linuxHome = path.join(tmpBase, "linux user's home");
        const trickyLinuxApp = path.join(linuxHome, "user's {dir}", 'anti}gravity', 'antigravity');
        fs.mkdirSync(path.dirname(trickyLinuxApp), { recursive: true });
        fs.writeFileSync(trickyLinuxApp, 'fixture');
        const linuxSetup = await mod.runInstallerAsync({
            action: 'setup-cdp-launcher',
            platform: 'linux',
            homeDir: linuxHome,
            env: installerFixtureEnv(linuxHome),
            appPath: trickyLinuxApp,
        });
        expect(linuxSetup.ok).toBe(true);
        expect(linuxSetup.status.installed).toBe(true);
        const linuxWrapperPath = path.join(linuxHome, '.local', 'bin', 'antigravity-cdp');
        const linuxWrapperText = fs.readFileSync(linuxWrapperPath, 'utf8');
        expect(linuxWrapperText).toContain('DEFAULT_BIN=');
        expect(linuxWrapperText).toContain('APP_BIN="${ANTIGRAVITY_BIN:-$DEFAULT_BIN}"');
        if (process.platform !== 'win32') {
            execFileSync('sh', ['-n', linuxWrapperPath], { stdio: 'pipe' });
        }
        const linuxDesktopText = fs.readFileSync(linuxSetup.launcherPath, 'utf8');
        expect(linuxDesktopText).toContain(`Exec=${escapeFreedesktopExecArg(linuxWrapperPath)} %U`);
        const linuxRemove = await mod.runInstallerAsync({
            action: 'remove-cdp-launcher',
            platform: 'linux',
            homeDir: linuxHome,
            env: installerFixtureEnv(linuxHome),
            appPath: trickyLinuxApp,
        });
        expect(linuxRemove.removed).toBe(true);
        expect(linuxRemove.status.installed).toBe(false);
    });

    it('probes TCP reachability for DevToolsActivePort (distinguishing live vs stale ports) and respects AGY_BROWSER_ACTIVE_PORT_FILE', async () => {
        const mod = await loadInstaller();
        const net = await import('node:net');
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cdp-probe-'));
        tmpDirs.push(tmpBase);

        // AGY_BROWSER_ACTIVE_PORT_FILE override
        const customPortFile = path.join(tmpBase, 'CustomDevToolsActivePort');
        expect(mod.getDevToolsActivePortPath({ HOME: tmpBase, AGY_BROWSER_ACTIVE_PORT_FILE: customPortFile }, 'darwin'))
            .toBe(customPortFile);

        // Bind a real ephemeral loopback server, then close it for the stale check
        const srv = net.createServer();
        await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
        const livePort = (srv.address() as import('node:net').AddressInfo).port;

        try {
            fs.writeFileSync(customPortFile, `${livePort}\n/devtools/browser/live-id\n`, 'utf8');
            const liveRes = await mod.inspectDevToolsActivePort(customPortFile);
            expect(liveRes).toMatchObject({
                active: true,
                stale: false,
                port: livePort,
                wsPath: '/devtools/browser/live-id',
            });
        } finally {
            await new Promise<void>((resolve) => srv.close(() => resolve()));
        }

        // Now that the listener is closed, the same DevToolsActivePort file must be reported as stale!
        const staleRes = await mod.inspectDevToolsActivePort(customPortFile);
        expect(staleRes).toMatchObject({
            active: false,
            stale: true,
            port: livePort,
            wsPath: '/devtools/browser/live-id',
        });
    });

    it('ships valid cross-platform .sh and .ps1 wrappers with bundled agy-node & Electron fallbacks', () => {
        const shPath = path.join(REPO_ROOT, 'scripts', 'install-app-plugin.sh');
        const ps1Path = path.join(REPO_ROOT, 'scripts', 'install-app-plugin.ps1');

        const shBuf = fs.readFileSync(shPath);
        const ps1Buf = fs.readFileSync(ps1Path);
        // Zero UTF-8 BOM in both wrappers
        expect(shBuf[0] === 0xef && shBuf[1] === 0xbb && shBuf[2] === 0xbf).toBe(false);
        expect(ps1Buf[0] === 0xef && ps1Buf[1] === 0xbb && ps1Buf[2] === 0xbf).toBe(false);

        const shText = shBuf.toString('utf8');
        expect(shText).toContain('/Applications/Antigravity.app/Contents/Resources/bin/agy-node');
        expect(shText).toContain('${HOME}/.gemini/bin/agy-node');
        expect(shText).toContain('ELECTRON_RUN_AS_NODE=1');
        if (process.platform !== 'win32') {
            execFileSync('bash', ['-n', shPath], { stdio: 'pipe' });
        }

        const ps1Text = ps1Buf.toString('utf8');
        expect(ps1Text).toContain('Programs\\Antigravity\\bin\\agy-node.exe');
        expect(ps1Text).toContain('Programs\\Antigravity\\bin\\agy-node.cmd');
        expect(ps1Text).toContain('.gemini\\bin\\agy-node.exe');
        expect(ps1Text).toContain('ELECTRON_RUN_AS_NODE');
    });

    it('maintains 100% parity with src/core/cdp-launcher-core.ts and src/app/cdp-launcher.ts across macOS, Windows, and Linux', async () => {
        const installer = await loadInstaller();
        const coreLauncherMod = await import('../src/core/cdp-launcher-core');
        const launcherMod = await import('../src/app/cdp-launcher');
        const tmpBase = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-parity-')));
        tmpDirs.push(tmpBase);

        // 1. Exact single-source parity with src/core/cdp-launcher-core.ts AND parity with src/app/cdp-launcher.ts
        expect(installer.buildMacOsLauncherPlist()).toBe(coreLauncherMod.buildMacOsInfoPlist());
        expect(installer.buildMacOsLauncherPlist()).toBe(launcherMod.buildMacOsInfoPlist());
        expect(installer.buildMacOsLauncherScript('/Applications/Antigravity.app'))
            .toBe(coreLauncherMod.buildMacOsLauncherScript('/Applications/Antigravity.app'));
        expect(installer.buildMacOsLauncherScript('/Applications/Antigravity.app').replace(/\n{2,}/g, '\n'))
            .toBe(launcherMod.buildMacOsLauncherScript('/Applications/Antigravity.app').replace(/\n{2,}/g, '\n'));
        expect(installer.buildLinuxLauncherScript('/opt/Antigravity/antigravity'))
            .toBe(coreLauncherMod.buildLinuxLauncherScript('/opt/Antigravity/antigravity'));
        expect(installer.buildLinuxLauncherScript('/opt/Antigravity/antigravity'))
            .toBe(launcherMod.buildLinuxLauncherScript('/opt/Antigravity/antigravity'));
        expect(installer.buildLinuxDesktopEntry('/home/alice/.local/bin/antigravity-cdp', '/home/alice/.local/share/icons/hicolor/scalable/apps/antigravity-cdp.svg'))
            .toBe(launcherMod.buildLinuxDesktopEntry('/home/alice/.local/bin/antigravity-cdp', '/home/alice/.local/share/icons/hicolor/scalable/apps/antigravity-cdp.svg'));
        expect(installer.buildLinuxBadgedSvg()).toBe(launcherMod.buildLinuxBadgedSvg());
        expect(installer.MACOS_ICON_BADGE_JXA).toBe(launcherMod.MACOS_ICON_BADGE_JXA);
        expect(installer.MACOS_ICON_BADGE_JXA).toContain('const textX = badgeX + (badgeW - textSize.width) / 2;');
        expect(installer.MACOS_ICON_BADGE_JXA).toContain('text.drawAtPointWithAttributes($.NSMakePoint(textX, textY), attrs);');
        expect(installer.MACOS_ICON_BADGE_JXA).not.toContain('NSTextAlignmentCenter');
        expect(installer.WINDOWS_DESKTOP_PS_SCRIPT).toBe(launcherMod.WINDOWS_DESKTOP_PS_SCRIPT);
        expect(installer.WINDOWS_SHORTCUT_PS_SCRIPT).toBe(launcherMod.WINDOWS_SHORTCUT_PS_SCRIPT);

        // 2. macOS /Applications priority + stale ~/Applications cleanup + Dock anti-pitfall guide
        const macHome = path.join(tmpBase, 'mac-home');
        const macSysApps = path.join(tmpBase, 'MacSysApps');
        const fakeMacApp = path.join(macSysApps, 'Antigravity.app');
        fs.mkdirSync(path.join(fakeMacApp, 'Contents', 'Resources'), { recursive: true });
        fs.writeFileSync(path.join(fakeMacApp, 'Contents', 'Resources', 'icon.icns'), 'icns');

        const staleUserBundle = path.join(macHome, 'Applications', 'Antigravity (CDP).app');
        fs.mkdirSync(path.join(staleUserBundle, 'Contents', 'MacOS'), { recursive: true });
        fs.writeFileSync(path.join(staleUserBundle, 'Contents', 'Info.plist'), installer.buildMacOsLauncherPlist(), 'utf8');
        fs.writeFileSync(path.join(staleUserBundle, 'Contents', 'MacOS', 'launch'), 'old', 'utf8');

        const macSetup = installer.setupCdpLauncher({
            platform: 'darwin',
            homeDir: macHome,
            systemAppsDir: macSysApps,
            appPath: fakeMacApp,
            execFileSyncFn: () => { throw new Error('fallback to raw icon'); },
        });
        expect(macSetup.ok).toBe(true);
        expect(macSetup.launcherPath).toBe(path.join(macSysApps, 'Antigravity (CDP).app'));
        expect(fs.existsSync(staleUserBundle)).toBe(false);

        const guide = installer.formatCdpGuide();
        expect(guide).toContain('/Applications/Antigravity (CDP).app');
        expect(guide).toContain('Keep in Dock');
        expect(guide).toContain('在程序坞中保留');
        expect(guide).toContain('Pin to taskbar');
        expect(guide).toContain('Pin to Dash');

        // 3. Windows OneDrive Desktop + direct .lnk + legacy .cmd cleanup
        const winHome = path.join(tmpBase, 'win-home');
        const winOneDriveDesktop = path.join(winHome, 'OneDrive', 'Desktop');
        const winLocal = path.join(winHome, 'AppData', 'Local');
        const winRoaming = path.join(winHome, 'AppData', 'Roaming');
        const legacyCmd = path.join(winLocal, 'AntigravityContextMonitor', 'launch-antigravity-cdp.cmd');
        fs.mkdirSync(path.dirname(legacyCmd), { recursive: true });
        fs.writeFileSync(legacyCmd, '@echo off\r\nrem Antigravity Context Monitor\r\n', 'utf8');

        const winEnv = { USERPROFILE: winHome, LOCALAPPDATA: winLocal, APPDATA: winRoaming };
        const winRunner = (_file: string, args: readonly string[], opts?: { env?: NodeJS.ProcessEnv }) => {
            const cmd = String(args[args.length - 1] ?? '');
            if (cmd.includes("GetFolderPath('Desktop')")) {
                return `${winOneDriveDesktop}\r\n`;
            }
            for (const p of [opts?.env?.ACM_LNK_DESKTOP, opts?.env?.ACM_LNK_STARTMENU]) {
                if (p) {
                    fs.mkdirSync(path.dirname(p), { recursive: true });
                    fs.writeFileSync(p, windowsLauncherLink(opts?.env?.ACM_TARGET_EXE));
                }
            }
            return '';
        };
        const winSetup = installer.setupCdpLauncher({
            platform: 'win32',
            homeDir: winHome,
            env: winEnv,
            execFileSyncFn: winRunner,
        });
        expect(winSetup.ok).toBe(true);
        expect(winSetup.status.installed).toBe(true);
        expect(winSetup.launcherPath).toBe(path.join(winOneDriveDesktop, 'Antigravity (CDP).lnk'));
        expect(fs.existsSync(legacyCmd)).toBe(false);

        const customScript = '@echo off\r\necho Custom local launcher\r\n';
        fs.mkdirSync(path.dirname(legacyCmd), { recursive: true });
        fs.writeFileSync(legacyCmd, customScript);
        const winRemove = installer.removeCdpLauncher({
            platform: 'win32',
            homeDir: winHome,
            env: winEnv,
            execFileSyncFn: winRunner,
        });
        expect(winRemove.removed).toBe(true);
        expect(winRemove.status.installed).toBe(false);
        expect(fs.readFileSync(legacyCmd, 'utf8')).toBe(customScript);

        // 4. Linux SVG icon badge + update-desktop-database on setup & remove
        const linuxHome = path.join(tmpBase, 'linux-home');
        const dbCalls: Array<[string, readonly string[]]> = [];
        const options = { platform: 'linux', env: installerFixtureEnv(linuxHome), homeDir: linuxHome, appPath: path.join(linuxHome, 'fixture-bin'),
            execFileSyncFn: (file: string, args: readonly string[]) => { dbCalls.push([file, args]); } };
        const linuxSetup = installer.setupCdpLauncher(options);
        const linuxSvg = path.join(linuxHome, '.local', 'share', 'icons', 'hicolor', 'scalable', 'apps', 'antigravity-cdp.svg');
        expect(linuxSetup.ok).toBe(true);
        expect(fs.existsSync(linuxSvg)).toBe(true);
        expect(fs.readFileSync(linuxSetup.launcherPath, 'utf8')).toContain(`Icon=${linuxSvg}`);
        const desktopDir = path.join(linuxHome, '.local', 'share', 'applications');
        expect(linuxSetup.launcherPath).toBe(path.join(desktopDir, 'antigravity-cdp.desktop'));
        expect(dbCalls).toEqual([['update-desktop-database', [desktopDir]]]);

        const linuxRemove = installer.removeCdpLauncher(options);
        expect(linuxRemove.removed).toBe(true);
        expect(fs.existsSync(linuxSvg)).toBe(false);
        expect(dbCalls).toEqual(Array(2).fill(['update-desktop-database', [desktopDir]]));
    });

    it('supports --local-dir, --no-remote-fallback, downloaded-file mode, and stdin-pipe mode outside repo checkout', async () => {
        const mod = await loadInstaller();
        const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-standalone-modes-'));
        tmpDirs.push(tmpBase);

        // 1. CLI parser handles --local-dir & --no-remote-fallback
        const localSrc = path.join(tmpBase, 'local-plugin');
        createFakeInstalledPlugin(localSrc, '1.18.0');
        expect(mod.parseInstallerArgs(['--install', '--local-dir', localSrc, '--no-remote-fallback'])).toMatchObject({
            action: 'install',
            localDir: path.resolve(localSrc),
            noRemoteFallback: true,
        });
        expect(mod.parseInstallerArgs([`--local-dir=${localSrc}`, '--no-remote-fallback'])).toMatchObject({
            localDir: path.resolve(localSrc),
            noRemoteFallback: true,
        });

        // 2. Copy generated installer to a temp path OUTSIDE the repository
        const downloadedCopy = path.join(tmpBase, 'acm-install.mjs');
        fs.copyFileSync(INSTALLER_PATH, downloadedCopy);

        // Downloaded file mode: --install --no-remote-fallback without --local-dir MUST fail closed (never hit GitHub or assume parent repo)
        const fakeHome = path.join(tmpBase, 'isolated-home');
        fs.mkdirSync(fakeHome, { recursive: true });
        let failedClosed = false;
        try {
            execFileSync(process.execPath, [downloadedCopy, '--install', '--no-remote-fallback'], {
                cwd: tmpBase,
                encoding: 'utf8',
                env: installerFixtureEnv(fakeHome),
                stdio: ['ignore', 'pipe', 'pipe'],
            });
        } catch {
            failedClosed = true;
        }
        expect(failedClosed).toBe(true);

        // Downloaded file mode: --install --local-dir ... --no-remote-fallback succeeds cleanly
        const fileInstallOut = execFileSync(
            process.execPath,
            [downloadedCopy, '--install', '--local-dir', localSrc, '--no-remote-fallback', '--json'],
            {
                cwd: tmpBase,
                encoding: 'utf8',
                env: installerFixtureEnv(fakeHome),
            },
        );
        expect(JSON.parse(fileInstallOut)).toMatchObject({
            sourceMode: 'local',
            version: '1.18.0',
        });

        // 3. Stdin pipe mode: `node - --status --json < acm-install.mjs` works cleanly
        const stdinStatusOut = execFileSync(process.execPath, ['-', '--status', '--json'], {
            cwd: tmpBase,
            input: fs.readFileSync(downloadedCopy),
            encoding: 'utf8',
            env: installerFixtureEnv(fakeHome),
        });
        expect(JSON.parse(stdinStatusOut)).toMatchObject({
            action: 'status',
            appPlugin: {
                installed: true,
                version: '1.18.0',
            },
        });
    });
});

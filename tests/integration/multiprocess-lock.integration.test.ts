import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { promisify } from 'util';
import { build } from 'esbuild';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseGMEntry } from '../../src/gm/parser';
import {
    DurableState,
    DurableStateLockTimeoutError,
    acquireLockFile,
    parseLockFileContent,
} from '../../src/durable-state';
import {
    EXPECTED_PLUGIN_NAME,
    acquirePluginUpdateLock,
    computeSha256Hex,
    getPluginUpdateLockPath,
} from '../../src/core/release-security';
import {
    applyAppPluginUpdate,
    type HttpsRequestTransport,
} from '../../src/app/plugin-updater';
import {
    createTempDirTracker,
    makeApprovedReleaseInfo,
    makeTestPluginZip,
    seedTestInstalledPlugin,
} from '../helpers/factories';

const execFileAsync = promisify(execFile);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const INSTALLER_PATH = path.join(REPO_ROOT, 'scripts', 'install-app-plugin.mjs');

function fixtureEnv(home: string): NodeJS.ProcessEnv {
    return {
        HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, PATH: home,
        TMPDIR: home, TMP: home, TEMP: home, XDG_CONFIG_HOME: home, XDG_DATA_HOME: home,
        ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH: path.join(home, 'state-v1.json'),
        ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
    };
}

const storageWorker = `
    import assert from 'node:assert/strict';
    import { existsSync, writeFileSync } from 'node:fs';
    import { setTimeout as delay } from 'node:timers/promises';
    import { DailyLedger } from './src/daily-ledger';
    import { DurableState, registerLiveAccountEmail } from './src/durable-state';

    async function main() {
        const [role, deliveriesJson] = process.argv.slice(2);
        const deliveries = JSON.parse(deliveriesJson);
        if (role === 'reader') {
            for (let i = 0; i < deliveries.length; i++) {
                registerLiveAccountEmail(deliveries[i].account);
                registerLiveAccountEmail('writer-' + i + '@example.invalid');
            }
        }
        const state = new DurableState(process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH);
        // Retry timers are unref'ed in the long-lived hosts. Keep this short
        // worker alive through contention, bounded by the parent deadline.
        const deadline = setTimeout(() => { throw Error('Concurrent commit did not settle'); }, 20_000);
        try {
            const bucket = state.globalBucket();
            const ledger = DailyLedger.restore(bucket.get('dailyLedgerState', null));
            const billingDays = bucket.get('accountBillingDays', {});
            if (role === 'reader') {
                const saved = ledger.serialize();
                const replay = ledger.recordCallsDetailed(deliveries);
                return { pid: process.pid, saved, billingDays, replay: replay.statuses, afterReplay: ledger.serialize() };
            }
            const index = Number(role);
            assert.equal(ledger.recordCalls([deliveries[index]]), 1);
            writeFileSync('ready-' + index, '', { flag: 'wx' });
            while (!deliveries.every((_, peer) => existsSync('ready-' + peer))) await delay(10);
            const writes = [
                state.updateGlobalWithReceipt('dailyLedgerState', ledger.serialize()),
                state.updateGlobalWithReceipt('accountBillingDays', { ...billingDays, ['writer-' + index + '@example.invalid']: index + 1 }),
            ];
            const first = await state.flush();
            if (!first.committed) {
                assert.equal(first.retryScheduled, true, JSON.stringify(first));
                assert.ok(['ELOCKTIMEOUT', 'ELOCKDEFERRED'].includes(first.errorCode), JSON.stringify(first));
            }
            for (const receipt of await Promise.all(writes)) {
                assert.equal(receipt.committed, true, JSON.stringify(receipt));
                assert.equal(receipt.revision, 2);
            }
            assert.equal(state.hasPendingWrites(), false);
            return { pid: process.pid, index };
        } finally { clearTimeout(deadline); state.dispose(); }
    }
    main().then(result => console.log(JSON.stringify(result))).catch(error => { console.error(error); process.exitCode = 1; });
`;

function readJson(filePath: string): {
    version: number;
    global: Record<string, unknown>;
    workspaces: Record<string, Record<string, unknown>>;
} {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

describe('Real-System Integration: Multi-Process DurableState Locking, Update Lock & Host-Owned Configuration', () => {
    const tracker = createTempDirTracker('acm-int-lock-');
    let tempDir: string;

    beforeEach(() => {
        tempDir = tracker.make();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        tracker.cleanup();
    });

    function statePath(name = 'state-v1.json'): string {
        return path.join(tempDir, name);
    }

    it.each([2, 3])('commits all %i simultaneous ledger writers and deduplicates every delivery after restart', async count => {
        const worker = path.join(tempDir, 'worker.cjs');
        await build({ stdin: { contents: storageWorker, resolveDir: REPO_ROOT }, outfile: worker, bundle: true, platform: 'node', format: 'cjs', external: ['vscode'] });
        const account = 'ledger@example.invalid';
        const createdAt = new Date().toISOString();
        const deliveries = Array.from({ length: count }, (_, index) => ({
            account, dedupKey: `conversation|exec:run-${index}`, surface: index % 2 ? 'app' : 'ide',
            call: parseGMEntry({ executionId: `run-${index}`, stepIndices: [index + 1], chatModel: {
                model: 'MODEL_PLACEHOLDER_M132', usage: { inputTokens: String(11 + index), outputTokens: String(3 + index) },
                chatStartMetadata: { createdAt },
            } }),
        }));
        const run = async (role: string) => {
            const { stdout } = await execFileAsync(process.execPath, [worker, role, JSON.stringify(deliveries)], {
                cwd: tempDir, env: fixtureEnv(tempDir), windowsHide: true, timeout: 25_000,
            });
            return JSON.parse(stdout);
        };
        const writers = await Promise.allSettled(deliveries.map((_, index) => run(String(index))));
        const pids = writers.map((result, index) => {
            if (result.status === 'rejected') { throw result.reason; }
            expect(result.value.index).toBe(index);
            return result.value.pid;
        });
        expect(readJson(statePath()).global).not.toHaveProperty('dailyLedgerState');
        expect(fs.readFileSync(statePath(), 'utf8')).not.toContain('@example.invalid');
        const reader = await run('reader');
        expect(new Set([...pids, reader.pid]).size).toBe(count + 1);
        expect(reader.saved.version).toBe(1);
        expect(reader.billingDays).toEqual(Object.fromEntries(deliveries.map((_, index) => [`writer-${index}@example.invalid`, index + 1])));
        const bucket = reader.saved.accounts[account];
        expect(bucket).toMatchObject({ totalCalls: count, totalInputTokens: deliveries.reduce((sum, item) => sum + item.call.inputTokens, 0),
            totalOutputTokens: deliveries.reduce((sum, item) => sum + item.call.outputTokens, 0) });
        expect([...bucket.recordedCallIds].sort()).toEqual(deliveries.map(item => item.dedupKey).sort());
        expect(bucket.recordedCalls).toHaveLength(count);
        for (const entry of deliveries) {
            expect(bucket.recordedCalls).toContainEqual(expect.objectContaining({ callId: entry.dedupKey, inputTokens: entry.call.inputTokens,
                outputTokens: entry.call.outputTokens, surface: entry.surface }));
        }
        expect(reader.replay).toEqual(deliveries.map(() => 'duplicate'));
        expect(reader.afterReplay).toEqual(reader.saved);
        const files = fs.readdirSync(tempDir, { recursive: true }).map(String);
        expect(files.filter(name => /\.(?:tmp|lock)(?:\.|$)|rollback\.pending\.gz$/.test(name))).toEqual([]);
    });

    it('reclaims stale locks owned by dead PIDs immediately while preserving active live-writer locks on timeout', async () => {
        const lockPath = statePath('hardened.lock');

        // 1. Dead PID lock is reclaimed immediately without waiting for mtime staleness
        fs.writeFileSync(lockPath, '999999:1700000000000:deadtoken\n', 'utf8');
        const release1 = await acquireLockFile(lockPath, {
            timeoutMs: 200,
            staleMs: 60_000,
            isPidAlive: (pid) => pid === process.pid,
        });
        const lockMeta = parseLockFileContent(fs.readFileSync(lockPath, 'utf8'));
        expect(lockMeta?.pid).toBe(process.pid);
        expect(lockMeta?.token).toBeTruthy();

        // 2. While lock1 is held by an active alive PID, a second writer MUST time out cleanly
        //    with DurableStateLockTimeoutError instead of deleting lock1 and proceeding unlocked!
        await expect(acquireLockFile(lockPath, {
            timeoutMs: 80,
            staleMs: 5_000,
            hardStaleMs: 15_000,
            isPidAlive: () => true,
        })).rejects.toBeInstanceOf(DurableStateLockTimeoutError);

        // Original lock file MUST still exist and retain lock1's owner token
        const stillOwned = parseLockFileContent(fs.readFileSync(lockPath, 'utf8'));
        expect(stillOwned?.token).toBe(lockMeta?.token);

        // 3. Releasing lock1 cleans up its own lock cleanly
        await release1();
        expect(fs.existsSync(lockPath)).toBe(false);
    });

    it('DurableState._flush never clobbers disk or deletes an active lock on lock timeout, and retries on next flush', async () => {
        const filePath = statePath('locked-flush.json');
        const seed = new DurableState(filePath, { debounceMs: 0 });
        await seed.globalBucket().update('displayLanguage', 'en');
        await seed.flush();

        // Simulate another live process actively holding the lock
        const activeLockPath = `${filePath}.lock`;
        const activeLockBody = `424242:${Date.now()}:activewriter\n`;
        fs.writeFileSync(activeLockPath, activeLockBody, 'utf8');

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const writer = new DurableState(filePath, {
            debounceMs: 0,
            lockOptions: {
                timeoutMs: 60,
                staleMs: 5_000,
                hardStaleMs: 15_000,
                isPidAlive: () => true,
            },
        });
        const pendingLockedWrite = writer.globalBucket().update('displayLanguage', 'zh');
        let resolvedWhileLocked = false;
        void Promise.resolve(pendingLockedWrite).then(() => { resolvedWhileLocked = true; });
        const lockedReceipt = await writer.flush();

        // Flush failed safely: active lock was NOT deleted, disk still has 'en', warning was logged,
        // and waiter did NOT resolve as saved while the lock failed.
        expect(lockedReceipt.committed).toBe(false);
        expect(lockedReceipt.errorCode).toBe('ELOCKTIMEOUT');
        expect(resolvedWhileLocked).toBe(false);
        expect(warnSpy).toHaveBeenCalled();
        expect(fs.existsSync(activeLockPath)).toBe(true);
        expect(fs.readFileSync(activeLockPath, 'utf8')).toBe(activeLockBody);
        expect(readJson(filePath).global.displayLanguage).toBe('en');

        // Once the active writer releases its lock, subsequent write/flush persists cleanly and resolves waiters
        fs.unlinkSync(activeLockPath);
        const pendingZoomWrite = writer.globalBucket().update('panelZoomLevel', 115);
        const committedReceipt = await writer.flush();
        expect(committedReceipt.committed).toBe(true);
        await Promise.all([pendingLockedWrite, pendingZoomWrite]);
        expect(readJson(filePath).global.displayLanguage).toBe('zh');
        expect(readJson(filePath).global.panelZoomLevel).toBe(115);
        writer.dispose();
    });

    it('serializes concurrent UI and CLI updates via a shared lock file and reclaims stale dead-PID locks', async () => {
        const installer = await import(INSTALLER_PATH);
        const targetDir = path.join(tempDir, 'lock-test', EXPECTED_PLUGIN_NAME);
        seedTestInstalledPlugin(targetDir, '1.17.11');
        expect(installer.getPluginUpdateLockPath(targetDir)).toBe(getPluginUpdateLockPath(targetDir));

        const zip180 = makeTestPluginZip('1.18.0');
        const sha180 = computeSha256Hex(zip180);
        const rel180 = makeApprovedReleaseInfo('1.18.0');
        const transport: HttpsRequestTransport = async (url) => {
            if (url.pathname.endsWith('SHA256SUMS.txt')) {
                return { statusCode: 200, headers: {}, body: Buffer.from(`${sha180}  ${rel180.assetName}\n`) };
            }
            return { statusCode: 200, headers: {}, body: zip180 };
        };

        let releaseFirst!: () => void;
        let firstEntered!: () => void;
        const firstGate = new Promise<void>((r) => { releaseFirst = r; });
        const firstInside = new Promise<void>((r) => { firstEntered = r; });

        const firstUpdate = applyAppPluginUpdate({
            targetPluginDir: targetDir,
            releaseInfo: rel180,
            currentVersion: '1.17.11',
            transport,
            onBeforeSwap: async () => {
                firstEntered();
                await firstGate;
            },
        });

        await firstInside;
        expect(fs.existsSync(getPluginUpdateLockPath(targetDir))).toBe(true);

        // Second concurrent UI update with short lockTimeoutMs fails cleanly instead of corrupting files
        const contendedUi = await applyAppPluginUpdate({
            targetPluginDir: targetDir,
            releaseInfo: rel180,
            currentVersion: '1.17.11',
            transport,
            lockTimeoutMs: 60,
        });
        expect(contendedUi.ok).toBe(false);
        expect(contendedUi.error).toMatch(/already in progress/i);

        // Concurrent CLI installPluginAtomic also respects the EXACT same lock file!
        const srcCli = path.join(tempDir, 'cli-src');
        seedTestInstalledPlugin(srcCli, '1.18.0');
        expect(() => installer.installPluginAtomic(srcCli, targetDir, { lockTimeoutMs: 60 }))
            .toThrow(/Lock contention/i);

        releaseFirst();
        const firstRes = await firstUpdate;
        expect(firstRes.ok).toBe(true);
        expect(firstRes.installedVersion).toBe('1.18.0');
        expect(fs.existsSync(getPluginUpdateLockPath(targetDir))).toBe(false);

        // Stale lock from a dead PID is cleanly reclaimed
        const lockPath = getPluginUpdateLockPath(targetDir);
        fs.writeFileSync(lockPath, JSON.stringify({
            pid: 999999999,
            owner: 'crashed-writer',
            nonce: 'deadbeef',
            acquiredAt: Date.now() - 10_000,
        }));
        const reclaimed = await acquirePluginUpdateLock(targetDir, { owner: 'recovery', timeoutMs: 200 });
        reclaimed.release();
        expect(fs.existsSync(lockPath)).toBe(false);
    });

    function seedHostConfig() {
        const configPath = path.join(tempDir, '.gemini', 'config', 'config.json');
        const config = { plugins: { [EXPECTED_PLUGIN_NAME]: { enabled: false }, other: { enabled: true } },
            userSettings: { theme: 'dark' }, sidecars: { fixture: { permissions: ['read'] } } };
        const bytes = JSON.stringify(config, null, 2) + '\n';
        fs.mkdirSync(path.dirname(configPath), { recursive: true });
        fs.writeFileSync(configPath, bytes);
        return { configPath, config, bytes };
    }

    it('delegates enablement to the fixture CLI without overwriting a concurrent host edit', async () => {
        const { configPath, config, bytes } = seedHostConfig();
        fs.writeFileSync(path.join(tempDir, 'plugin'), `
            const fs = require('node:fs');
            const assert = require('node:assert/strict');
            const { setTimeout: delay } = require('node:timers/promises');
            (async () => {
                assert.deepEqual(process.argv.slice(2), ['enable', ${JSON.stringify(EXPECTED_PLUGIN_NAME)}]);
                fs.writeFileSync('cli-ready', '');
                while (!fs.existsSync('host-edited')) await delay(10);
                const config = JSON.parse(fs.readFileSync(process.env.FIXTURE_CONFIG, 'utf8'));
                config.plugins[process.argv[3]].enabled = true;
                fs.writeFileSync(process.env.FIXTURE_CONFIG, JSON.stringify(config, null, 2) + '\\n');
            })().catch(error => { console.error(error); process.exitCode = 1; });
        `);
        const registration = execFileAsync(process.execPath, ['--input-type=module', '-e', `
            import { ensurePluginEnabled } from ${JSON.stringify(pathToFileURL(INSTALLER_PATH).href)};
            console.log(JSON.stringify(ensurePluginEnabled({ agyBinary: process.execPath })));
        `], { cwd: tempDir, env: { ...fixtureEnv(tempDir), FIXTURE_CONFIG: configPath }, timeout: 10_000, windowsHide: true });
        const edit = async () => {
            await vi.waitFor(() => expect(fs.existsSync(path.join(tempDir, 'cli-ready'))).toBe(true), { timeout: 4_000 });
            expect(fs.readFileSync(configPath, 'utf8')).toBe(bytes);
            config.plugins.other.enabled = false;
            config.userSettings.theme = 'light';
            fs.writeFileSync(configPath, JSON.stringify(config));
            fs.writeFileSync(path.join(tempDir, 'host-edited'), '');
        };
        const [child, host] = await Promise.allSettled([registration, edit()] as const);
        if (host.status === 'rejected') { throw host.reason; }
        if (child.status === 'rejected') { throw child.reason; }
        expect(JSON.parse(child.value.stdout)).toEqual({ configPath, updated: true, enabled: true, method: 'agy-cli' });
        config.plugins[EXPECTED_PLUGIN_NAME].enabled = true;
        expect(fs.readFileSync(configPath, 'utf8')).toBe(JSON.stringify(config, null, 2) + '\n');
        expect(fs.readdirSync(path.dirname(configPath))).toEqual(['config.json']);
    });

    it('returns manual enablement without touching fixture configuration or its live lock when the CLI cannot enable', async () => {
        const installer = await import(INSTALLER_PATH);
        const { configPath, bytes } = seedHostConfig();
        const env = fixtureEnv(tempDir);
        const unavailable = { configPath, updated: false, enabled: null, method: 'manual-enable-required' };
        expect(installer.ensurePluginEnabled({ env, agyBinary: null })).toEqual(unavailable);
        expect(fs.readFileSync(configPath, 'utf8')).toBe(bytes);
        const lockPath = `${configPath}.acm.lock`;
        const lock = JSON.stringify({ pid: process.pid, nonce: 'fixture-owner', acquiredAt: Date.now() });
        fs.writeFileSync(lockPath, lock);
        expect(installer.ensurePluginEnabled({ env, agyBinary: path.join(tempDir, 'missing-agy') })).toEqual(unavailable);
        expect(fs.readFileSync(configPath, 'utf8')).toBe(bytes);
        expect(fs.readFileSync(lockPath, 'utf8')).toBe(lock);
        expect(fs.readdirSync(path.dirname(configPath)).sort()).toEqual(['config.json', 'config.json.acm.lock']);
    });
});

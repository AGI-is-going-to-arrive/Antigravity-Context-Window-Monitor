// Consolidated Domain Suite: DurableState Unit Logic & Legacy Migration Idempotency (real multi-process & SQLite in tests/integration/)
import { DatabaseSync } from 'node:sqlite';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import {
    acquireLockFile,
    DEFAULT_APP_SETTINGS,
    DurableState,
    DurableStateLockTimeoutError,
    normalizeAppSettings,
    parseLockFileContent,
} from '../src/durable-state';
import { DailyStore } from '../src/daily-store';
import { PricingStore } from '../src/pricing-store';
import { MonitorStore } from '../src/monitor-store';
import { QuotaTracker } from '../src/quota-tracker';
import {
    extractLegacyDataAsync,
    getOldAntigravityDbPath,
    getOldAntigravityDbPathAsync,
    type LegacyMigrationData,
    type LegacyMigrationResult,
    runLegacyMigrationOnce,
    runLegacyMigrationOnceAsync,
} from '../src/legacy-migration';
import { createFastDurableState } from './helpers/factories';
import { encodeShardId, loadGeneration, namespaceIO, readInstallationKey } from '../src/core/sharded-json-store';
import { computeAccountHmacId } from '../src/core/v2-state-projection';

describe('[durable-state-unit]', () => {
    const execFileAsync = promisify(execFile);


    describe('DurableState atomic writes & concurrent App + IDE safety', () => {
        let tempDir: string;

        beforeEach(() => {
            tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-durable-concurrency-'));
        });

        afterEach(() => {
            vi.restoreAllMocks();
            fs.rmSync(tempDir, { recursive: true, force: true });
        });

        function statePath(name = 'state-v1.json'): string {
            return path.join(tempDir, name);
        }

        function readRawBytes(filePath: string): Buffer {
            return fs.readFileSync(filePath);
        }

        function readJson(filePath: string): { version: number; global: Record<string, unknown>; workspaces: Record<string, Record<string, unknown>> } {
            return JSON.parse(fs.readFileSync(filePath, 'utf8'));
        }

        it('ignores relative Linux XDG state and migration roots', async () => {
            const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
            try {
                Object.defineProperty(process, 'platform', { ...platform, value: 'linux' });
                vi.stubEnv('HOME', tempDir);
                vi.stubEnv('USERPROFILE', tempDir);
                vi.stubEnv('XDG_STATE_HOME', './state');
                vi.stubEnv('XDG_CONFIG_HOME', '../config');
                const state = new DurableState();
                expect(state.getFilePath()).toBe(path.join(tempDir, '.local', 'state', 'antigravity-context-monitor', 'state-v1.json'));
                state.dispose();
                const legacy = path.join(tempDir, '.config', 'Antigravity', 'User', 'globalStorage', 'state.vscdb');
                fs.mkdirSync(path.dirname(legacy), { recursive: true });
                fs.writeFileSync(legacy, '');
                expect(getOldAntigravityDbPath()).toBe(legacy);
                expect(await getOldAntigravityDbPathAsync()).toBe(legacy);
            } finally {
                vi.unstubAllEnvs();
                Object.defineProperty(process, 'platform', platform);
            }
        });

        it('reads UTF-8 BOM files cleanly and never writes a UTF-8 BOM back to disk', async () => {
            const filePath = statePath('bom-state.json');
            const payload = JSON.stringify({
                version: 1,
                global: { displayLanguage: 'zh', panelZoomLevel: 110 },
                workspaces: {},
            }, null, 2);
            fs.writeFileSync(filePath, `\uFEFF${payload}`, 'utf8');

            const state = createFastDurableState(filePath);
            expect(state.globalBucket().get('displayLanguage', 'both')).toBe('zh');
            expect(state.globalBucket().get('panelZoomLevel', 100)).toBe(110);

            await state.globalBucket().update('panelZoomLevel', 120);
            await state.flush();

            const bytes = readRawBytes(filePath);
            // UTF-8 BOM is EF BB BF — must NEVER be written.
            expect(bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf).toBe(false);
            expect(readJson(filePath).global.panelZoomLevel).toBe(120);
            expect(readJson(filePath).global.displayLanguage).toBe('zh');
        });

        it('writes atomically via sibling temp file with 0o600 permissions on POSIX and leaves zero .tmp files', async () => {
            const filePath = statePath('atomic-state.json');
            const state = createFastDurableState(filePath);

            await state.globalBucket().update('displayLanguage', 'en');
            await state.flush();

            const root = `telemetry-v2-${encodeShardId(path.basename(filePath))}`;
            expect(fs.readdirSync(tempDir).sort()).toEqual(['atomic-state.json', root]);
            const generation = loadGeneration(path.join(tempDir, root));
            expect(generation).toMatchObject({primaryOK: true, imageOK: true, manifest: {generationId: 1}});
            expect(fs.readdirSync(tempDir, {recursive: true}).map(String).filter(name => /\.tmp\.|\.lock(?:\.|$)/.test(name))).toEqual([]);

            if (process.platform !== 'win32') {
                const mode = fs.statSync(filePath).mode & 0o777;
                expect(mode).toBe(0o600);
            }
        });

        it('locks the manifest and control around just the changed or removed shards in rank order', async () => {
            const writer = createFastDurableState(statePath());
            const snapshot = {
                version: 1, snapshots: {},
                gmConversations: Object.fromEntries(['a', 'b'].map(cascadeId => [
                    cascadeId, { cascadeId, calls: [], checkpointSummaries: [], totalSteps: 1 },
                ])),
            };
            const save = () => writer.updateWorkspaceWithReceipt('file:///project', 'monitorSnapshotState', snapshot);
            expect((await save()).committed).toBe(true);
            const opens = vi.spyOn(fs.promises, 'open');
            const locks = () => {
                const names = opens.mock.calls.map(([file]) => path.basename(String(file)))
                    .filter(name => name.includes('.lock.init.')).map(name => name.split('.init.')[0]);
                opens.mockClear();
                return names;
            };
            const control = ['manifest.lock', 'state-v1.json.lock'];
            const a = encodeShardId('a') + '.lock';
            expect((await writer.updateGlobalWithReceipt('languagePreference', 'zh')).committed).toBe(true);
            expect(locks()).toEqual(control);
            snapshot.gmConversations.a.totalSteps++;
            expect((await save()).committed).toBe(true);
            expect(locks()).toEqual([control[0], a, control[1]]);
            delete snapshot.gmConversations.a;
            expect((await save()).committed).toBe(true);
            expect(locks()).toEqual([control[0], 'conversations-index.lock', a, 'gm-accounting.lock', control[1]]);
            expect(loadGeneration(statePath('telemetry-v2'))?.manifest.totals.totalConversations).toBe(1);
            writer.dispose();
        });

        it.each(['source before lock', 'source after lock', 'lost manifest', 'damaged shard'])(
            'does not publish a reused shard after %s', async fault => {
                const file = statePath(), root = statePath('telemetry-v2');
                const writer = createFastDurableState(file, { maxRetryAttempts: 0 });
                expect((await writer.updateGlobalWithReceipt('languagePreference', 'en')).committed).toBe(true);
                const shard = path.join(root, loadGeneration(root)!.manifest.shardPaths['telemetry-v2/quota-history.json']);
                const lock = path.join(root, 'manifest.lock');
                const original = fs.readFileSync(file, 'utf8');
                const peer = JSON.stringify({ version: 1, global: { languagePreference: 'both' }, workspaces: {} });
                const swap = () => {
                    fs.writeFileSync(file + '.replacement', peer);
                    fs.renameSync(file + '.replacement', file);
                };
                const open = fs.promises.open;
                vi.spyOn(console, 'warn').mockImplementation(() => {});
                vi.spyOn(fs.promises, 'open').mockImplementation(async (name, flags, mode) => {
                    if (String(name).startsWith(file + '.lock.init.')) {
                        if (fault === 'source before lock') { swap(); }
                        if (fault === 'lost manifest') { fs.writeFileSync(lock, 'replacement'); }
                        if (fault === 'damaged shard') { fs.writeFileSync(shard, 'corrupt'); }
                    }
                    if (fault === 'source after lock' && String(name).startsWith(path.join(root, 'manifest.g2.json.tmp.'))) {
                        swap();
                    }
                    return open(name, flags, mode);
                });
                const result = await writer.updateGlobalWithReceipt('languagePreference', 'zh');
                expect(result).toMatchObject({ committed: false, errorCode: fault === 'damaged shard' ? 'ESTORAGEUNAVAILABLE' : 'ELOCKLOST' });
                expect(fs.readFileSync(file, 'utf8')).toBe(fault.startsWith('source') ? peer : original);
                expect(fs.existsSync(path.join(root, 'receipts-a/2.json'))).toBe(false);
                if (fault === 'lost manifest') { expect(fs.readFileSync(lock, 'utf8')).toBe('replacement'); }
                writer.dispose();
            },
        );

        it.each(['', '{truncated', '{"version":2}', '{"version":1,"global":[]}', '{"version":1,"workspaces":{"project":null}}'])(
            'preserves unreadable historical state bytes and retries local edits after repair (%j)', async original => {
                const file = statePath();
                fs.writeFileSync(file, original);
                const old = new Date(Date.now() - 20_000);
                fs.utimesSync(file, old, old);
                vi.spyOn(console, 'warn').mockImplementation(() => {});
                const state = createFastDurableState(file, { maxRetryAttempts: 0 });
                expect(state.getCommitStatus()).toMatchObject({ committed: false, errorCode: 'EINVALIDSTATE' });
                expect(await state.updateGlobalWithReceipt('new', 1)).toMatchObject({ committed: false, errorCode: 'EINVALIDSTATE' });
                expect(fs.readFileSync(file, 'utf8')).toBe(original);
                expect(fs.readdirSync(tempDir)).toEqual([path.basename(file)]);
                fs.unlinkSync(file);
                expect(await state.flush()).toMatchObject({committed: false, errorCode: 'EINVALIDSTATE'});
                expect(fs.existsSync(file)).toBe(false);
                fs.writeFileSync(file, JSON.stringify({ version: 1, global: { keep: true }, workspaces: {} }));
                expect((await state.flush()).committed).toBe(true);
                expect(readJson(file).global).toMatchObject({ keep: true, new: 1, v2StorageMeta: {epoch: 2} });
                state.dispose();
            },
        );

        it.each(['first stat', 'read', 'final stat'])('preserves the store on an I/O error during %s', async failure => {
            const file = statePath();
            const original = JSON.stringify({ version: 1, global: { before: 'safe' }, workspaces: {} });
            fs.writeFileSync(file, original);
            const state = createFastDurableState(file, { maxRetryAttempts: 0 });
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            const ioError = Object.assign(new Error('fixture I/O failure'), { code: 'EIO' });
            let reads = 0;
            const stat = fs.promises.stat.bind(fs.promises);
            const statSpy = vi.spyOn(fs.promises, 'stat').mockImplementation(async (target, options) => {
                if (target === file && ++reads === (failure === 'first stat' ? 1 : failure === 'final stat' ? 2 : -1)) {
                    throw ioError;
                }
                return stat(target, options);
            });
            const readFile = fs.promises.readFile.bind(fs.promises);
            const readSpy = vi.spyOn(fs.promises, 'readFile').mockImplementation(async (target, options) => {
                if (target === file && failure === 'read') { throw ioError; }
                return readFile(target, options);
            });
            expect(await state.updateGlobalWithReceipt('new', true)).toMatchObject({ committed: false, errorCode: 'EIO' });
            expect(fs.readFileSync(file, 'utf8')).toBe(original);
            expect(state.hasPendingWrites()).toBe(true);
            readSpy.mockRestore();
            statSpy.mockRestore();
            expect((await state.flush()).committed).toBe(true);
            expect(readJson(file).global).toMatchObject({ before: 'safe', new: true, v2StorageMeta: {epoch: 2} });
            state.dispose();
        });

        it('rechecks target identity during Windows rename retry backoff', async () => {
            const file = statePath();
            const state = createFastDurableState(file, { maxRetryAttempts: 0 });
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            const other = JSON.stringify({ version: 1, global: { keep: 9 }, workspaces: {} });
            const originalRename = namespaceIO.replace;
            let attempts = 0;
            vi.spyOn(namespaceIO, 'replace').mockImplementation(async (from, to) => {
                if (to === file && ++attempts === 1) {
                    fs.writeFileSync(file, other);
                    throw Object.assign(new Error('retry rename'), { code: 'EBUSY' });
                }
                return originalRename(from, to);
            });
            expect(await state.updateGlobalWithReceipt('new', 1)).toMatchObject({ committed: false, errorCode: 'ELOCKLOST' });
            expect(attempts).toBe(1);
            expect(fs.readFileSync(file, 'utf8')).toBe(other);
            state.dispose();
        });

        it('retries atomic rename on transient Windows EBUSY/EPERM errors and cleans up temp file on permanent failure', async () => {
            const filePath = statePath('retry-rename.json');
            const state = createFastDurableState(filePath);
            const realRename = namespaceIO.replace;
            let calls = 0;

            const spy = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (oldPath, newPath) => {
                if (newPath !== filePath) { return realRename(oldPath, newPath); }
                calls++;
                if (calls === 1) {
                    throw Object.assign(new Error('resource busy'), { code: 'EBUSY' });
                }
                if (calls === 2) {
                    throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' });
                }
                return realRename(oldPath, newPath);
            });

            await state.globalBucket().update('displayLanguage', 'zh');
            await state.flush();

            expect(calls).toBe(3);
            expect(readJson(filePath).global.displayLanguage).toBe('zh');
            expect(fs.readdirSync(tempDir, {recursive: true}).map(String).filter(name => name.includes('.tmp.'))).toEqual([]);

            // Permanent error cleans up temp file instead of leaking orphans, retains dirty data,
            // and reports committed:false instead of falsely resolving waiters as saved.
            const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
            spy.mockRejectedValue(Object.assign(new Error('permanent failure'), { code: 'EROFS' }));
            const pendingPermanent = state.globalBucket().update('displayLanguage', 'en');
            const permanentReceipt = await state.flush();

            expect(permanentReceipt.committed).toBe(false);
            expect(permanentReceipt.errorCode).toBe('EROFS');
            expect(state.hasPendingWrites()).toBe(true);
            expect(warnSpy).toHaveBeenCalled();
            expect(fs.readdirSync(tempDir, {recursive: true}).map(String).filter(name => name.includes('.tmp.'))).toEqual([]);
            state.dispose();
            await expect(pendingPermanent).resolves.toMatchObject({ committed: false, status: 'failed' });
        });

        it('publishes the acknowledged revision even when the same fields change during flush', async () => {
            const state = createFastDurableState(statePath());
            const bind = (store: DurableState) => store.bindWorkspace([tempDir], { windowId: 'test', workspaceGeneration: 1 });
            const workspace = bind(state);
            const save = (value: string) => Promise.all([
                state.updateGlobalWithReceipt('cachedPlanName', value),
                workspace.updateWithReceipt('lastKnownModel', value),
            ]);
            const read = () => {
                const reader = createFastDurableState(statePath());
                try { return [reader.globalBucket().get('cachedPlanName', ''), bind(reader).get('lastKnownModel', '')]; }
                finally { reader.dispose(); }
            };
            const first = save('first');
            const flush = state.flush();
            const next = save('next');
            const acknowledged = await first;
            const observed = read();
            await Promise.all([flush, next]);
            state.dispose();
            expect(acknowledged.every(receipt => receipt.committed)).toBe(true);
            expect(observed).toEqual(['first', 'first']);
            expect(read()).toEqual(['next', 'next']);
        });

        it('settles a queued correction after the in-flight revision fails permanently', async () => {
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            const writer = createFastDurableState(statePath(), { maxRetryAttempts: 0 });
            const save = (version: number) => writer.updateGlobalWithReceipt('dailyStoreState', { version, records: {} });
            const rejected = save(2);
            const first = writer.flush();
            const corrected = save(1);
            const second = writer.flush();
            expect(await rejected).toMatchObject({ committed: false, errorCode: 'EUNSAFEPROJECTION' });
            expect((await first).committed).toBe(false);
            expect((await second).committed).toBe(true);
            expect(await corrected).toMatchObject({ committed: true, revision: 2 });
            writer.dispose();
        });

        it('preserves non-dirty keys when two instances (App + IDE) update distinct keys concurrently', async () => {
            const filePath = statePath('shared-state.json');
            const initial = createFastDurableState(filePath);
            await initial.globalBucket().update('displayLanguage', 'both');
            await initial.flush();

            const appState = createFastDurableState(filePath);
            const ideState = createFastDurableState(filePath);

            // App updates language and flushes first.
            await appState.globalBucket().update('displayLanguage', 'zh');
            await appState.flush();

            // IDE (which loaded before App's flush) updates zoom and workspace state, then flushes.
            await ideState.globalBucket().update('panelZoomLevel', 125);
            await ideState.workspaceBucket('/repo/a').update('lastKnownModel', 'MODEL_PLACEHOLDER_M532');
            await ideState.flush();

            const onDisk = readJson(filePath);
            expect(onDisk.global.displayLanguage).toBe('zh');
            expect(onDisk.global.panelZoomLevel).toBe(125);
            expect(onDisk.workspaces['/repo/a'].lastKnownModel).toBe('MODEL_PLACEHOLDER_M532');

            // IDE reconciled App's non-dirty key in memory too.
            expect(ideState.globalBucket().get('displayLanguage', 'both')).toBe('zh');
        });

        it('deep-merges object-map keys (accountBillingDays, customPricing, accountSnapshots, dailyLedger) across concurrent writers', async () => {
            const filePath = statePath('deep-merge.json');
            const commit = async (state: DurableState, globals: Record<string, unknown>) => {
                const pending = Object.entries(globals).map(([key, value]) => state.updateGlobalWithReceipt(key, value));
                const receipts = await Promise.all([...pending, state.flush()]);
                for (const receipt of receipts) {
                    expect(receipt).toEqual({committed: true, status: 'committed', revision: pending.length,
                        pendingRevision: pending.length, retryScheduled: false});
                }
            };
            const seed = createFastDurableState(filePath);
            const baseEmail = 'base@example.com';
            const price = (input: number) => ({input, output: input * 5, cacheRead: input / 10, cacheWrite: 0, thinking: input * 5});
            const account = (email: string, hour: number) => ({email, planName: 'Pro', lastSeen: `2026-11-22T0${hour}:00:00Z`});
            const settled = (accountEmail: string, hour: number) => ({accountEmail, settledAt: `2026-11-22T0${hour}:00:00Z`, poolModelIds: [`M${hour}`]});
            const globals = (peer?: {email: string; model: string; hour: number; calls: number; billing: number}) => ({
                accountBillingDays: {[baseEmail]: 1, ...(peer && {[peer.email]: peer.billing})},
                customPricing: {baseModel: price(1), ...(peer && {[peer.model]: price(peer.hour)})},
                accountSnapshots: [account(baseEmail, 0), ...(peer ? [account(peer.email, peer.hour)] : [])],
                dailyLedger: {version: 1, dateKey: '2026-11-22', accounts: {[baseEmail]: {accountEmail: baseEmail, totalCalls: 1},
                    ...(peer && {[peer.email]: {accountEmail: peer.email, totalCalls: peer.calls}})},
                    settled: [settled(baseEmail, 1), ...(peer ? [settled(peer.email, peer.hour)] : [])]},
            });
            await commit(seed, globals());
            const appState = createFastDurableState(filePath);
            const ideState = createFastDurableState(filePath);
            await commit(appState, globals({email: 'app@example.com', model: 'appModel', hour: 2, calls: 4, billing: 10}));
            await commit(ideState, globals({email: 'ide@example.com', model: 'ideModel', hour: 3, calls: 7, billing: 20}));

            // TOS-F04: On disk, account identities are persisted ONLY as acct-<hmac> with ZERO plaintext emails or owners table.
            const rawOnDisk = fs.readFileSync(filePath, 'utf8');
            expect(rawOnDisk).not.toContain('@example.com');
            const merged = readJson(filePath).global;
            expect((merged.v2StorageMeta as Record<string, unknown>).owners).toBeUndefined();
            const v2Root = path.join(tempDir, `telemetry-v2-${encodeShardId(path.basename(filePath))}`);
            const installKey = readInstallationKey(v2Root);
            const baseId = computeAccountHmacId('base@example.com', installKey);
            const appId = computeAccountHmacId('app@example.com', installKey);
            const ideId = computeAccountHmacId('ide@example.com', installKey);

            expect(merged.accountBillingDays).toEqual({
                [baseId]: 1,
                [appId]: 10,
                [ideId]: 20,
            });
            expect(Object.keys(merged.customPricing as Record<string, unknown>).sort()).toEqual([
                'appModel', 'baseModel', 'ideModel',
            ]);
            const snapshots = merged.accountSnapshots as Array<{ email: string }>;
            expect(snapshots.map(s => s.email).sort()).toEqual([
                appId, baseId, ideId,
            ].sort());
            expect(merged.dailyLedger).toBeUndefined();

            // In-memory reader resolves live registered account emails seamlessly for callers
            const reader = createFastDurableState(filePath);
            expect(reader.globalBucket().get('accountBillingDays', {})).toEqual({
                'base@example.com': 1,
                'app@example.com': 10,
                'ide@example.com': 20,
            });
            const ledger = reader.globalBucket().get<{ accounts: Record<string, unknown>; settled: Array<{ accountEmail: string }> }>('dailyLedger', {accounts: {}, settled: []});
            expect(Object.keys(ledger.accounts).sort()).toEqual([
                'app@example.com', 'base@example.com', 'ide@example.com',
            ]);
            expect(ledger.accounts).toMatchObject({[baseEmail]: {totalCalls: 1}, 'app@example.com': {totalCalls: 4}, 'ide@example.com': {totalCalls: 7}});
            expect(ledger.settled.map(s => s.accountEmail).sort()).toEqual([
                'app@example.com', 'base@example.com', 'ide@example.com',
            ]);
            for (const host of [reader, seed, appState, ideState]) { host.dispose(); }
        });

        it('never lets a passive get() default seed overwrite a real value written concurrently by another process', async () => {
            const filePath = statePath('passive-seed.json');
            const writerA = createFastDurableState(filePath);
            const writerB = createFastDurableState(filePath);

            await writerA.globalBucket().update('displayLanguage', 'en');
            await writerA.flush();

            // writerB misses in memory and passively seeds default 'both', then writes a different key.
            expect(writerB.globalBucket().get('displayLanguage', 'both')).toBe('both');
            await writerB.globalBucket().update('panelZoomLevel', 115);
            await writerB.flush();

            const onDisk = readJson(filePath);
            expect(onDisk.global.displayLanguage).toBe('en');
            expect(onDisk.global.panelZoomLevel).toBe(115);
        });

        it('reloadIfChanged pulls external writes while preserving unsaved local dirty values', async () => {
            const filePath = statePath('reload-test.json');
            const stateA = createFastDurableState(filePath);
            const stateB = createFastDurableState(filePath);

            await stateA.globalBucket().update('displayLanguage', 'zh');
            await stateA.flush();

            // Start a debounced local write on stateB without flushing yet.
            const pending = stateB.globalBucket().update('panelZoomLevel', 130);
            expect(stateB.reloadIfChanged()).toBe(true);
            expect(stateB.globalBucket().get('displayLanguage', 'both')).toBe('zh');
            expect(stateB.globalBucket().get('panelZoomLevel', 100)).toBe(130);
            await pending;
        });

        it('reloadIfChanged still reports true after _flush absorbs concurrent external disk changes', async () => {
            const filePath = statePath('flush-absorbed-external.json');
            const stateA = createFastDurableState(filePath);
            const stateB = createFastDurableState(filePath);

            // External process (IDE) writes bob@example.com account snapshot first.
            await stateA.globalBucket().update('accountSnapshots', [
                { email: 'bob@example.com', planName: 'Pro', isActive: false },
            ]);
            await stateA.flush();

            // Local process (Sidecar) flushes an unrelated key before calling reloadIfChanged().
            await stateB.globalBucket().update('panelZoomLevel', 110);
            await stateB.flush();

            // Even though _flush() already merged bob@example.com into disk and _data,
            // reloadIfChanged() MUST return true once so callers refresh in-memory caches.
            expect(stateB.reloadIfChanged()).toBe(true);
            const snaps = stateB.globalBucket().get<Array<{ email: string }>>('accountSnapshots', []);
            expect(snaps.map(s => s.email)).toEqual(['bob@example.com']);
            // Subsequent call with no new disk change returns false.
            expect(stateB.reloadIfChanged()).toBe(false);
        });

        it('read-only get() without a fallback bucket never creates a state file or schedules spurious writes', async () => {
            const filePath = statePath('readonly-get.json');
            const reader = createFastDurableState(filePath);
            expect(reader.globalBucket().get('accountSnapshots', null)).toBeNull();
            expect(reader.globalBucket().get('displayLanguage', 'both')).toBe('both');
            await reader.flush();
            expect(fs.existsSync(filePath)).toBe(false);
        });

        it('works cleanly with DailyStore, PricingStore, MonitorStore, and QuotaTracker using StateBucket directly (no vscode)', async () => {
            const filePath = statePath('stores-compat.json');
            const durable = createFastDurableState(filePath);
            const globalBucket = durable.globalBucket();
            const wsBucket = durable.workspaceBucket('/workspace/app');

            const dailyStore = new DailyStore();
            dailyStore.init(globalBucket);

            const pricingStore = new PricingStore();
            pricingStore.init(globalBucket);
            await pricingStore.set('custom-model', { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 0, thinking: 2 });

            const monitorStore = new MonitorStore();
            monitorStore.init(wsBucket);
            expect(monitorStore.restore().currentUsage).toBeNull();

            // QuotaTracker accepts a raw StateBucket directly without ExtensionContext.
            const quotaTracker = new QuotaTracker(globalBucket);
            expect(quotaTracker.isEnabled()).toBe(true);
            quotaTracker.setEnabled(false);

            await durable.flush();
            const reloaded = createFastDurableState(filePath);
            const reloadedPricing = new PricingStore();
            reloadedPricing.init(reloaded.globalBucket());
            expect(reloadedPricing.getCustom()['custom-model']?.output).toBe(2);

            const reloadedQuota = new QuotaTracker(reloaded.globalBucket());
            expect(reloadedQuota.isEnabled()).toBe(false);
        });

        it('normalizes all v1.17.6 AppSettings with backward compatibility and deep-merges appSettings across App + IDE', async () => {
            // Legacy v1.17.5 payload with only old keys
            const normalizedLegacy = normalizeAppSettings({
                pollingInterval: 10,
                maxRecentSteps: 250,
                maxArchives: 40,
            });
            expect(normalizedLegacy).toMatchObject({
                pollingInterval: 10,
                maxRecentSteps: 250,
                activityMaxRecentSteps: 250,
                maxArchives: 40,
                activityMaxArchives: 40,
                appComposerRingEnabled: false,
                appTopBarEnabled: false,
                orchestratorPricingMode: 'mapped',
                displayCurrency: 'USD',
                customFxRate: null,
                subscriptionMonthlyFee: null,
                subscriptionCurrency: 'USD',
                calendarRetentionDays: 400,
                autoCheckUpdates: true,
                showNativeHudBar: true,
                lastUpdateCheck: null,
            });

            // New v1.17.6 keys with validation & clamping
            const normalizedNew = normalizeAppSettings({
                appComposerRingEnabled: true,
                appTopBarEnabled: true,
                orchestratorPricingMode: 'strict',
                displayCurrency: 'cny',
                customFxRate: 7.25,
                subscriptionMonthlyFee: 19.99,
                subscriptionCurrency: 'usd',
                calendarRetentionDays: 5000, // clamped to 3650
                autoCheckUpdates: false,
                showNativeHudBar: false,
                activityMaxRecentSteps: 300,
                activityMaxArchives: 50,
                lastUpdateCheck: {
                    checkedAt: 1700000000000,
                    latestVersion: '1.17.6',
                    hasUpdate: true,
                    etag: '"abc"',
                },
            });
            expect(normalizedNew.appComposerRingEnabled).toBe(true);
            expect(normalizedNew.appTopBarEnabled).toBe(true);
            expect(normalizedNew.orchestratorPricingMode).toBe('strict');
            expect(normalizedNew.displayCurrency).toBe('CNY');
            expect(normalizedNew.customFxRate).toBe(7.25);
            expect(normalizedNew.subscriptionMonthlyFee).toBe(19.99);
            expect(normalizedNew.calendarRetentionDays).toBe(3650);
            expect(normalizedNew.autoCheckUpdates).toBe(false);
            expect(normalizedNew.showNativeHudBar).toBe(false);
            expect(normalizedNew.maxRecentSteps).toBe(300);
            expect(normalizedNew.activityMaxRecentSteps).toBe(300);
            expect(normalizedNew.maxArchives).toBe(50);
            expect(normalizedNew.activityMaxArchives).toBe(50);
            expect(normalizedNew.lastUpdateCheck?.latestVersion).toBe('1.17.6');

            // Concurrent App + IDE updates to distinct keys in global.appSettings deep-merge cleanly
            const filePath = statePath('app-settings-merge.json');
            const seed = createFastDurableState(filePath);
            await seed.updateAppSettings({ ...DEFAULT_APP_SETTINGS });
            await seed.flush();

            const appInstance = createFastDurableState(filePath);
            const ideInstance = createFastDurableState(filePath);

            await appInstance.updateAppSettings({ appComposerRingEnabled: true, displayCurrency: 'CNY' });
            await appInstance.flush();

            await ideInstance.updateAppSettings({ orchestratorPricingMode: 'strict', calendarRetentionDays: 730 });
            await ideInstance.flush();

            const reloaded = createFastDurableState(filePath).getAppSettings();
            expect(reloaded.appComposerRingEnabled).toBe(true);
            expect(reloaded.displayCurrency).toBe('CNY');
            expect(reloaded.orchestratorPricingMode).toBe('strict');
            expect(reloaded.calendarRetentionDays).toBe(730);
        });
    });
});

describe('[legacy-migration-unit]', () => {
    const tempDirs: string[] = [];


    function makeTempDir(): string {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-legacy-mig-'));
        tempDirs.push(dir);
        return dir;
    }


    afterEach(() => {
        while (tempDirs.length > 0) {
            const dir = tempDirs.pop()!;
            try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
        }
    });


    describe('legacy migration idempotency', () => {
        it('does not mark migration done when extraction fails transiently', () => {
            let markedDone = false;
            let imported = false;

            const result = runLegacyMigrationOnce({
                migrationDone: false,
                extractLegacyData: (): LegacyMigrationResult => ({ status: 'failed', error: 'database is locked' }),
                importLegacyData: () => { imported = true; },
                markDone: () => { markedDone = true; },
                log: () => {},
            });

            expect(result?.status).toBe('failed');
            expect(imported).toBe(false);
            expect(markedDone).toBe(false);
        });

        it('marks migration done for imported, empty, and not-found outcomes', () => {
            const outcomes: LegacyMigrationResult[] = [
                {
                    status: 'imported',
                    data: {
                        dailyStoreState: { version: 1, records: { '2026-06-01': { date: '2026-06-01', cycles: [] } } },
                        displayLanguage: 'zh',
                    },
                },
                { status: 'empty' },
                { status: 'not_found' },
            ];

            for (const outcome of outcomes) {
                let markedDone = false;
                const imported: LegacyMigrationData[] = [];

                const result = runLegacyMigrationOnce({
                    migrationDone: false,
                    extractLegacyData: () => outcome,
                    importLegacyData: (data) => { imported.push(data); },
                    markDone: () => { markedDone = true; },
                    log: () => {},
                });

                expect(result?.status).toBe(outcome.status);
                expect(markedDone).toBe(true);
                expect(imported).toHaveLength(outcome.status === 'imported' ? 1 : 0);
            }
        });

        it('skips extraction after migration has already completed', () => {
            let extractorCalls = 0;
            let markedDone = false;

            const result = runLegacyMigrationOnce({
                migrationDone: true,
                extractLegacyData: () => {
                    extractorCalls++;
                    return { status: 'not_found' };
                },
                importLegacyData: () => {},
                markDone: () => { markedDone = true; },
                log: () => {},
            });

            expect(result).toBeNull();
            expect(extractorCalls).toBe(0);
            expect(markedDone).toBe(false);
        });
    });


    describe('W1A-FIX-4: real disposable SQLite DB extraction & async activation setting safety', () => {

        it('does not import or mark migration complete from a writable SQLite source without independent evidence', async () => {
            const dir = makeTempDir();
            const dbPath = path.join(dir, '--experimental-sqlite.vscdb');
            const original = Buffer.from('unverified synthetic source');
            fs.writeFileSync(dbPath, original);
            const imported = vi.fn();
            const done = vi.fn();
            const result = await runLegacyMigrationOnceAsync({
                migrationDone: false, extractLegacyData: () => extractLegacyDataAsync(() => {}, {dbPath}),
                importLegacyData: imported, markDone: done, log: () => {},
            });
            expect(result).toMatchObject({status: 'failed', sqliteLineageStatus: 'degraded_fallback'});
            expect(imported).not.toHaveBeenCalled();
            expect(done).not.toHaveBeenCalled();
            expect(fs.readdirSync(dir)).toEqual([path.basename(dbPath)]);
            expect(fs.readFileSync(dbPath)).toEqual(original);
        });

        it('extracts legacy state.vscdb ItemTable data read-only via ephemeral scratch copy without mutating source', async () => {
            const dir = makeTempDir();
            const scratchHost = makeTempDir();
            const dbPath = path.join(dir, 'state.vscdb');
            const db = new DatabaseSync(dbPath);
            db.exec('PRAGMA journal_mode = DELETE; CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value TEXT);');
            db.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run(
                'AGI-is-going-to-arrive.antigravity-context-monitor',
                JSON.stringify({
                    displayLanguage: 'zh',
                    dailyStoreState: { version: 1, records: { '2026-06-15': { date: '2026-06-15', cycles: [] } } },
                }),
            );
            db.close();
            const beforeBytes = fs.readFileSync(dbPath);

            const res = await extractLegacyDataAsync(() => {}, { dbPath, appSupportDir: scratchHost });
            expect(res.status).toBe('imported');
            expect(res.sqliteLineageStatus).toBe('tier2_sealed_backup');
            expect(res.data?.displayLanguage).toBe('zh');
            expect(res.data?.dailyStoreState?.records['2026-06-15']).toBeDefined();
            expect(fs.readdirSync(dir)).toEqual(['state.vscdb']);
            expect(fs.readFileSync(dbPath)).toEqual(beforeBytes);
        });

        it('protects user-modified settings during async activation while still importing calendar history', async () => {
            let currentDisplayLanguage = 'both';
            const importedPayloads: LegacyMigrationData[] = [];
            let markedDone = false;

            let resolveExtract!: (res: LegacyMigrationResult) => void;
            const extractPromise = new Promise<LegacyMigrationResult>((resolve) => {
                resolveExtract = resolve;
            });

            const runPromise = runLegacyMigrationOnceAsync({
                migrationDone: false,
                extractLegacyData: () => extractPromise,
                importLegacyData: (data) => {
                    importedPayloads.push(data);
                    if (data.displayLanguage) {
                        currentDisplayLanguage = data.displayLanguage;
                    }
                },
                markDone: () => { markedDone = true; },
                log: () => {},
                settingsGuard: {
                    getCurrentDisplayLanguage: () => currentDisplayLanguage,
                },
            });

            // User modifies displayLanguage while async extraction is still in flight!
            currentDisplayLanguage = 'en';

            resolveExtract({
                status: 'imported',
                data: {
                    dailyStoreState: { version: 1, records: { '2026-06-01': { date: '2026-06-01', cycles: [] } } },
                    displayLanguage: 'zh',
                },
            });

            const result = await runPromise;
            expect(result?.status).toBe('imported');
            expect(markedDone).toBe(true);
            // User's concurrent edit ('en') MUST NOT be overwritten by legacy 'zh'!
            expect(currentDisplayLanguage).toBe('en');
            expect(importedPayloads).toHaveLength(1);
            expect(importedPayloads[0].displayLanguage).toBeUndefined();
            expect(importedPayloads[0].dailyStoreState?.records['2026-06-01']).toBeDefined();
        });

        it('imports displayLanguage when unchanged during async activation and respects explicit isDisplayLanguageModified', async () => {
            let currentLang = 'both';
            const imported: LegacyMigrationData[] = [];
            await runLegacyMigrationOnceAsync({
                migrationDone: false,
                extractLegacyData: async () => ({
                    status: 'imported',
                    data: { displayLanguage: 'zh' },
                }),
                importLegacyData: (d) => {
                    imported.push(d);
                    if (d.displayLanguage) { currentLang = d.displayLanguage; }
                },
                markDone: () => {},
                log: () => {},
                settingsGuard: { getCurrentDisplayLanguage: () => currentLang },
            });
            expect(currentLang).toBe('zh');
            expect(imported).toEqual([{ displayLanguage: 'zh' }]);

            // Background runLegacyMigrationOnce with explicit modification guard skips displayLanguage
            const bgImported: LegacyMigrationData[] = [];
            let bgDone = false;
            const ret = runLegacyMigrationOnce({
                migrationDone: false,
                extractLegacyData: () => Promise.resolve({
                    status: 'imported',
                    data: {
                        dailyStoreState: { version: 1, records: { '2026-06-02': { date: '2026-06-02', cycles: [] } } },
                        displayLanguage: 'zh',
                    },
                }),
                importLegacyData: (d) => { bgImported.push(d); },
                markDone: () => { bgDone = true; },
                log: () => {},
                settingsGuard: { isDisplayLanguageModified: () => true },
            });
            expect(ret).toBeNull();
            await new Promise<void>((r) => setTimeout(r, 20));
            expect(bgDone).toBe(true);
            expect(bgImported).toHaveLength(1);
            expect(bgImported[0].displayLanguage).toBeUndefined();
            expect(bgImported[0].dailyStoreState?.records['2026-06-02']).toBeDefined();
        });

        it('does not mark migration done when importLegacyData throws asynchronously', async () => {
            let markedDone = false;
            const res = await runLegacyMigrationOnceAsync({
                migrationDone: false,
                extractLegacyData: async () => ({
                    status: 'imported',
                    data: { displayLanguage: 'zh' },
                }),
                importLegacyData: async () => {
                    throw new Error('storage write failed');
                },
                markDone: () => { markedDone = true; },
                log: () => {},
            });
            expect(res?.status).toBe('failed');
            expect(markedDone).toBe(false);
        });
    });
});

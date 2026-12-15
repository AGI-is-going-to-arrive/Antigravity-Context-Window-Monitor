import * as fs from 'fs';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import {
    CliUsageScanner,
    decodeCliGenMetadataBlob,
} from '../../src/cli-usage-scanner';
import { extractLegacyDataAsync } from '../../src/legacy-migration';
import { readSqliteRows } from '../../src/core/sqlite-readonly';
import { SwarmTopologyRegistry } from '../../src/core/swarm-registry';
import { buildTestGenMetadataBlob, createTempDirTracker, pbBytes, pbVarint } from '../helpers/factories';

type DatabaseSyncCtor = new (p: string, opts?: { readOnly?: boolean }) => {
    exec(sql: string): void;
    prepare(sql: string): { run(...args: unknown[]): void };
    close(): void;
};

function requireNodeSqlite(): DatabaseSyncCtor {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return (require('node:sqlite') as { DatabaseSync: DatabaseSyncCtor }).DatabaseSync;
}

describe('SQLite migration, usage and topology on disposable databases', () => {
    const tracker = createTempDirTracker();
    afterEach(() => tracker.cleanup());

    it('extracts only the extension fields from a producer-sealed SQLite backup; never imports the writable original', async () => {
        const DatabaseSync = requireNodeSqlite();
        const dir = tracker.make('acm-legacy-mig-');
        const dbPath = path.join(dir, 'state.vscdb');
        const extensionKey = 'AGI-is-going-to-arrive.antigravity-context-monitor';
        const expectedPayload = {
            dailyStoreState: {
                version: 1,
                records: {
                    '2026-06-01': {
                        date: '2026-06-01',
                        cycles: [
                            {
                                startTime: '2026-06-01T00:00:00',
                                endTime: '2026-06-01T23:59:59',
                                totalReasoning: 12,
                                totalToolCalls: 7,
                                totalErrors: 0,
                                totalInputTokens: 25_000,
                                totalOutputTokens: 5_000,
                                estSteps: 20,
                                modelNames: ['Claude Opus 4.6 (Thinking)'],
                                gmTotalCalls: 14,
                                gmTotalTokens: 30_000,
                                estimatedCost: 1.45,
                            },
                        ],
                    },
                },
            },
            displayLanguage: 'zh',
            unrelatedSecret: 'ignored-by-extractor',
        };

        const db = new DatabaseSync(dbPath);
        db.exec('CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value TEXT);');
        db.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run(
            extensionKey,
            JSON.stringify(expectedPayload),
        );
        db.close();

        expect(await extractLegacyDataAsync(() => {}, { dbPath, sqliteOpen: null })).toMatchObject({ status: 'failed', sqliteLineageStatus: 'degraded_fallback' });

        const logs: string[] = [];
        const result = await extractLegacyDataAsync((m) => logs.push(m), {
            dbPath,
            appSupportDir: dir,
        });

        expect(result.status).toBe('imported');
        expect(result.data?.displayLanguage).toBe('zh');
        expect(result.data?.dailyStoreState).toEqual(expectedPayload.dailyStoreState);
        expect((result.data as Record<string, unknown>)?.unrelatedSecret).toBeUndefined();

        // Real disposable DB without the extension key returns 'empty' cleanly
        const emptyDbPath = path.join(dir, 'empty.vscdb');
        const emptyDb = new DatabaseSync(emptyDbPath);
        emptyDb.exec('CREATE TABLE ItemTable (key TEXT PRIMARY KEY, value TEXT);');
        emptyDb.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)').run('other.extension', '{}');
        emptyDb.close();

        const emptyRes = await extractLegacyDataAsync(() => {}, {
            dbPath: emptyDbPath,
            appSupportDir: dir,
        });
        expect(emptyRes.status).toBe('empty');

        // Null dbPath returns 'not_found'
        const missingRes = await extractLegacyDataAsync(() => {}, { dbPath: null });
        expect(missingRes.status).toBe('not_found');
    });

    it('decodes SQLite gen_metadata protobuf blobs read-only without creating WAL/SHM files and deduplicates sibling transcripts', () => {
        const tsSec = Math.floor(new Date(2026, 10, 18, 15, 30, 0).getTime() / 1000);
        const blob = buildTestGenMetadataBlob({
            executionId: 'pb-exec-1',
            stepIndices: [2],
            inputTokens: 50_000,
            outputTokens: 10_000,
            thinkingTokens: 4_000,
            cacheReadTokens: 150_000,
            cacheCreationTokens: 5_000,
            responseModel: 'gemini-4-neon',
            modelDisplayName: 'Gemini 4 Neon (High)',
            createdAtSec: tsSec,
            ttftSec: 1,
            ttftNanos: 250_000_000,
            streamSec: 2,
            streamNanos: 500_000_000,
        });

        const parsed = decodeCliGenMetadataBlob(blob, 'conv-pb-1', 0, 0);
        expect(parsed).not.toBeNull();
        expect(parsed!.callId).toBe('pb-exec-1');
        expect(parsed!.dateKey).toBe('2026-11-18');
        expect(parsed!.inputTokens).toBe(50_000);
        expect(parsed!.outputTokens).toBe(10_000);
        expect(parsed!.thinkingTokens).toBe(4_000);
        expect(parsed!.cacheReadTokens).toBe(150_000);
        expect(parsed!.cacheCreationTokens).toBe(5_000);
        expect(parsed!.ttftSeconds).toBeCloseTo(1.25, 3);
        expect(parsed!.streamingSeconds).toBeCloseTo(2.5, 3);
        expect(parsed!.modelKey).toBe('Gemini 4 Neon (High)');

        // Corrupt buffer never throws
        expect(decodeCliGenMetadataBlob(new Uint8Array([0xff, 0xff, 0xff, 0x00]), 'x', 0, Date.now())).toBeNull();

        const DatabaseSync = requireNodeSqlite();
        const root = tracker.make('acm-cli-ro-');
        const convDir = path.join(root, 'conversations');
        const brainDir = path.join(root, 'brain', 'sess-sql-1');
        fs.mkdirSync(convDir, { recursive: true });
        fs.mkdirSync(brainDir, { recursive: true });

        const dbPath = path.join(convDir, 'sess-sql-1.db');
        const db = new DatabaseSync(dbPath);
        db.exec(`
            PRAGMA journal_mode=WAL;
            CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER DEFAULT 0);
            CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB);
        `);
        db.prepare('INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)').run(0, blob, blob.length);
        const blobNoTs = buildTestGenMetadataBlob({
            executionId: 'pb-exec-2',
            stepIndices: [5],
            inputTokens: 10_000,
            outputTokens: 2_000,
            responseModel: 'gemini-4-neon',
            modelDisplayName: 'Gemini 4 Neon (High)',
        });
        const stepMeta = pbBytes(1, pbVarint(1, tsSec + 60));
        db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(5, stepMeta);
        db.prepare('INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)').run(1, blobNoTs, blobNoTs.length);
        db.close();

        // Write a sibling brain transcript for the SAME session ID
        fs.writeFileSync(path.join(brainDir, 'transcript.jsonl'), [
            JSON.stringify({
                execution_id: 'pb-exec-1',
                created_at: new Date(tsSec * 1000).toISOString(),
                model: 'gemini-4-neon',
                usage: { input_tokens: 999_999, output_tokens: 1 },
            }),
            JSON.stringify({
                execution_id: 'sibling-extra-1',
                created_at: new Date((tsSec + 120) * 1000).toISOString(),
                model: 'gemini-4-neon',
                usage: { input_tokens: 3_000, output_tokens: 1_000 },
            }),
        ].join('\n'), 'utf8');

        expect(fs.readdirSync(convDir)).toEqual(['sess-sql-1.db']);

        const scanner = new CliUsageScanner();
        const now = new Date(2026, 10, 20, 12, 0, 0);
        const r1 = scanner.scan({ cliRootDir: root, now, appSupportDir: root });
        expect(r1.available).toBe(true);
        expect(r1.days).toHaveLength(1);
        expect(r1.days[0].calls).toBe(3);
        expect(r1.days[0].totalTokens).toBe(215_000 + 12_000 + 4_000);
        // Strictly read-only: NO -wal or -shm files created!
        expect(fs.readdirSync(convDir)).toEqual(['sess-sql-1.db']);

        const r2 = scanner.scan({ cliRootDir: root, now, appSupportDir: root });
        expect(r2.cacheHits).toBe(2);
        expect(r2.cacheMisses).toBe(0);
        expect(r2.sqliteCalls).toBe(2);
        fs.writeFileSync(`${dbPath}-journal`, 'pending transaction');
        expect(scanner.scan({ cliRootDir: root, now, appSupportDir: root })).toMatchObject({
            sqliteLineageStatus: 'degraded_fallback', sqliteCalls: 0, preservedLastComplete: true,
        });
        fs.unlinkSync(`${dbPath}-journal`);
        const unproven = new CliUsageScanner().scan({ cliRootDir: root, now, sqliteOpen: null });
        expect(unproven).toMatchObject({ sqliteLineageStatus: 'degraded_fallback', status: 'unsupported', sqliteCalls: 0, evidenceSources: ['json'], days: [{ calls: 2 }] });
    });

    it('reads checkpointed and new rows from a large live WAL without snapshots, respecting explicit budgets', async () => {
        const DatabaseSync = requireNodeSqlite();
        const root = tracker.make('acm-live-wal-');
        const dir = path.join(root, 'conversations');
        fs.mkdirSync(dir);
        const file = path.join(dir, 'live.db');
        const opts = { cliRootDir: root, appSupportDir: root };
        const initiallyEmpty = new CliUsageScanner();
        expect(initiallyEmpty.scan(opts)).toMatchObject({ status: 'empty', days: [] });
        const writer = new DatabaseSync(file);
        const fingerprint = () => [file, `${file}-wal`].map(name => {
            const { ino, size, mtimeMs } = fs.statSync(name);
            return [ino, size, mtimeMs, createHash('sha256').update(fs.readFileSync(name)).digest('hex')];
        });
        try {
            writer.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
                CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
                CREATE TABLE padding (data BLOB);`);
            const insert = writer.prepare('INSERT INTO gen_metadata VALUES (?, ?)');
            const append = (idx: number) => insert.run(idx, buildTestGenMetadataBlob({
                executionId: `call-${idx}`, inputTokens: 100, outputTokens: 5,
                responseModel: 'test', createdAtSec: Math.floor(Date.now() / 1000),
            }));
            append(0);
            writer.exec('PRAGMA wal_checkpoint(TRUNCATE); INSERT INTO padding VALUES (zeroblob(16777216));');
            append(1);
            expect(fs.statSync(`${file}-wal`).size).toBeGreaterThan(16 * 1024 * 1024);
            const scanner = new CliUsageScanner();
            const initial = fingerprint();
            expect(scanner.scan(opts)).toMatchObject({ status: 'ok', sqliteCalls: 2 });
            expect(fingerprint()).toEqual(initial);
            // A commit between two pages must only become visible in the next transaction.
            const snapshot = readSqliteRows(file, reader => {
                const count = () => reader.prepare('SELECT count(*) AS n FROM gen_metadata').all()[0].n;
                const before = count();
                append(2);
                return [before, count()];
            }, opts);
            expect(snapshot).toEqual({ sqliteLineageStatus: 'tier1_live', rows: [2, 2] });
            const updated = fingerprint();
            const [normal, limited] = await Promise.all([
                scanner.scanAsync(opts), scanner.scanAsync({ ...opts, maxFileBytes: 1024 }),
            ]);
            expect(normal).toMatchObject({ status: 'ok', sqliteCalls: 3, rowsProcessed: 3 });
            expect(limited).toMatchObject({ status: 'budget_exceeded', sqliteCalls: 0, evidenceSources: [] });
            expect(initiallyEmpty.scan({ ...opts, maxTotalBytes: 1024 })).toMatchObject({
                status: 'budget_exceeded', days: [], preservedLastComplete: false,
            });
            expect(fingerprint()).toEqual(updated);
            expect(fs.existsSync(path.join(root, 'ephemeral-sqlite-tmp'))).toBe(false);
            fs.mkdirSync(path.join(root, 'usage'));
            fs.writeFileSync(path.join(root, 'usage', 'fallback.jsonl'), JSON.stringify({
                execution_id: 'fallback', created_at: new Date().toISOString(), model: 'test',
                usage: { input_tokens: 7, output_tokens: 5 },
            }));
            expect(await initiallyEmpty.scanAsync({ ...opts, maxTotalBytes: 1024 })).toMatchObject({
                status: 'budget_exceeded', sqliteCalls: 0, evidenceSources: ['json'], days: [{ totalTokens: 12 }], preservedLastComplete: false,
            });
        } finally {
            writer.close();
        }
        // The same bytes would require a full snapshot once the writer checkpoints and closes.
        expect(fs.statSync(file).size).toBeGreaterThan(16 * 1024 * 1024);
        expect(initiallyEmpty.scan(opts)).toMatchObject({
            status: 'budget_exceeded', sqliteCalls: 0, days: [{ totalTokens: 12 }], preservedLastComplete: false,
        });
        expect(fs.existsSync(path.join(root, 'ephemeral-sqlite-tmp'))).toBe(false);
    });

    it('reuses a sealed topology projection only while the file identity and backend are unchanged', () => {
        const DatabaseSync = requireNodeSqlite();
        const root = tracker.make('acm-topology-');
        const file = path.join(root, 'conversation_summaries.db');
        const scratch = path.join(root, 'ephemeral-sqlite-tmp');
        const create = (name: string, parent: string) => {
            const db = new DatabaseSync(name);
            try {
                db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT, parent_conversation_id TEXT)');
                db.prepare('INSERT INTO conversation_summaries VALUES (?, ?)').run('child', parent);
            } finally { db.close(); }
            fs.utimesSync(name, 1700000000, 1700000000);
        };
        create(file, 'a');
        const registry = new SwarmTopologyRegistry({ sqliteDbPath: file, appSupportDir: root });
        const parents = (backendEpoch: number) => [...registry.reconcile({ backendEpoch }).lineage!.edges.values()]
            .map(edge => edge.parentId);
        expect(parents(1)).toEqual(['a']);
        fs.rmdirSync(scratch);
        expect(parents(1)).toEqual(['a']);
        expect(fs.existsSync(scratch)).toBe(false);
        create(`${file}.new`, 'b');
        fs.renameSync(`${file}.new`, file);
        expect(parents(1)).toEqual(['b']);
        fs.rmdirSync(scratch);
        expect(parents(2)).toEqual(['b']);
        expect(fs.readdirSync(scratch)).toEqual([]);
        fs.unlinkSync(file);
        expect(parents(2)).toEqual([]);
    });

    it('recognizes a fresh WAL beside an old DB but rejects it without SHM', async () => {
        const DatabaseSync = requireNodeSqlite();
        const root = tracker.make('acm-wal-ro-');
        const dir = path.join(root, 'conversations');
        fs.mkdirSync(dir);
        const file = path.join(dir, 'copy.db');
        const original = path.join(root, 'writer.db');
        const writer = new DatabaseSync(original);
        const now = new Date();
        try {
            writer.exec('PRAGMA journal_mode=WAL; CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB)');
            const insert = writer.prepare('INSERT INTO gen_metadata VALUES (?, ?)');
            for (const idx of [0, 1]) {
                insert.run(idx, buildTestGenMetadataBlob({
                    executionId: `row-${idx}`, inputTokens: 100, outputTokens: 7,
                    responseModel: 'test', createdAtSec: Math.floor(now.getTime() / 1000),
                }));
                if (!idx) { writer.exec('PRAGMA wal_checkpoint(TRUNCATE)'); }
            }
            fs.copyFileSync(original, file);
            fs.copyFileSync(`${original}-wal`, `${file}-wal`);
            fs.utimesSync(file, 0, 0);
        } finally { writer.close(); }

        if (process.platform !== 'win32') {
            fs.chmodSync(file, 0o444);
            fs.chmodSync(`${file}-wal`, 0o444);
            fs.chmodSync(dir, 0o555);
        }
        try {
            const options = { cliRootDir: root, appSupportDir: root, now, maxAgeDays: 30 };
            for (const result of [new CliUsageScanner().scan(options), await new CliUsageScanner().scanAsync(options)]) {
                expect(result).toMatchObject({
                    status: 'degraded_fallback', available: true, filesScanned: 1, days: [], sqliteCalls: 0, rowsProcessed: 0,
                });
                expect(fs.readdirSync(dir).sort()).toEqual(['copy.db', 'copy.db-wal']);
            }
        } finally {
            if (process.platform !== 'win32') { fs.chmodSync(dir, 0o755); }
        }
    });

    it('advances a cold scan past sealed databases with bad schemas or too many rows and recovers after repair', async () => {
        const DatabaseSync = requireNodeSqlite();
        const root = tracker.make('acm-cold-scan-');
        const dir = path.join(root, 'conversations');
        fs.mkdirSync(dir);
        const file = (index: number) => path.join(dir, `session-${index}.db`);
        const now = new Date(2026, 10, 20, 12);
        const seed = (index: number, rows: number) => {
            const db = new DatabaseSync(file(index));
            try {
                if (!rows) { db.exec('CREATE TABLE other(idx INTEGER PRIMARY KEY, data BLOB)'); return; }
                db.exec('CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB)');
                const insert = db.prepare('INSERT INTO gen_metadata VALUES (?, ?)');
                for (let i = 0; i < rows; i++) {
                    insert.run(i, buildTestGenMetadataBlob({
                        executionId: `call-${index}-${i}`, inputTokens: 10, outputTokens: 1, responseModel: 'test',
                        createdAtSec: now.getTime() / 1000,
                    }));
                }
            } finally { db.close(); }
        };
        for (let i = 0; i < 12; i++) { seed(i, i === 0 ? 0 : i === 1 ? 3 : 1); }
        fs.mkdirSync(path.join(root, 'usage'));
        fs.writeFileSync(path.join(root, 'usage', 'backup.jsonl'), JSON.stringify({
            execution_id: 'json-only', created_at: now.toISOString(), model: 'test',
            usage: { input_tokens: 7, output_tokens: 5 },
        }));
        const scanner = new CliUsageScanner();
        const maxTotalBytes = fs.statSync(file(0)).size * 3 + 1024;
        const opts = { cliRootDir: root, appSupportDir: root, maxTotalBytes, maxRowsPerFile: 2, now };
        for (let round = 0; round < 4; round++) {
            const res = round % 2 ? await scanner.scanAsync(opts) : scanner.scan(opts);
            expect(res.bytesRead).toBeLessThanOrEqual(maxTotalBytes);
            expect(res.evidenceSources).toContain('json');
        }
        expect(await scanner.scanAsync(opts)).toMatchObject({
            status: 'budget_exceeded', sqliteLineageStatus: 'degraded_fallback', errorsSkipped: 2,
            bytesRead: 0, sqliteCalls: 10, days: [{ calls: 11, totalTokens: 122 }],
        });
        fs.unlinkSync(file(1));
        seed(1, 1);
        expect(scanner.scan(opts)).toMatchObject({ status: 'degraded_fallback', errorsSkipped: 1, sqliteCalls: 11 });
        fs.unlinkSync(file(0));
        seed(0, 1);
        expect(await scanner.scanAsync(opts)).toMatchObject({ status: 'ok', sqliteCalls: 12, days: [{ calls: 13 }] });
        expect(scanner.scan(opts)).toMatchObject({ status: 'ok', bytesRead: 0 });
        expect(fs.readdirSync(path.join(root, 'ephemeral-sqlite-tmp'))).toEqual([]);
    });

    it('enforces row/byte/time budgets without replaying SQLite rows from an earlier completed scan', async () => {
        const DatabaseSync = requireNodeSqlite();
        const root = tracker.make('acm-budget-');
        const convDir = path.join(root, 'conversations');
        const logsDir = path.join(root, 'brain', 'sess-b1', '.system_generated', 'logs');
        fs.mkdirSync(convDir, { recursive: true });
        fs.mkdirSync(logsDir, { recursive: true });

        const now = new Date(2026, 10, 20, 12, 0, 0);
        const tsSec = Math.floor(new Date(2026, 10, 20, 10, 0, 0).getTime() / 1000);

        const dbPath = path.join(convDir, 'sess-budget.db');
        const db = new DatabaseSync(dbPath);
        db.exec('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER DEFAULT 0);');
        for (let i = 0; i < 6; i++) {
            const b = buildTestGenMetadataBlob({
                executionId: `sql-row-${i}`,
                inputTokens: 1_000,
                outputTokens: 500,
                responseModel: 'gemini-4-neon',
                createdAtSec: tsSec + i,
            });
            db.prepare('INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)').run(i, b, b.length);
        }
        db.close();

        const jsonlPath = path.join(logsDir, 'transcript.jsonl');
        const jsonlLines = Array.from({ length: 6 }, (_, i) => JSON.stringify({
            execution_id: `jsonl-row-${i}`,
            created_at: new Date((tsSec + 100 + i) * 1000).toISOString(),
            model: 'gemini-4-neon',
            usage: { input_tokens: 2_000, output_tokens: 400 },
        }));
        fs.writeFileSync(jsonlPath, jsonlLines.join('\n'), 'utf8');

        const scanner = new CliUsageScanner();
        const baseline = await scanner.scanAsync({ cliRootDir: root, now, appSupportDir: root });
        expect(baseline.status).toBe('ok');
        expect(baseline.days).toHaveLength(1);
        expect(baseline.days[0].calls).toBe(12);
        expect(baseline.preservedLastComplete).toBeFalsy();

        const nextMtime = new Date(now.getTime() + 5_000);
        fs.utimesSync(dbPath, nextMtime, nextMtime);
        fs.utimesSync(jsonlPath, nextMtime, nextMtime);

        const rowBudgetRes = await scanner.scanAsync({
            cliRootDir: root,
            now,
            maxRowsPerFile: 2,
            appSupportDir: root,
            sqlitePageSize: 2,
        });
        expect(rowBudgetRes.status).toBe('budget_exceeded');
        expect(rowBudgetRes.budgetExceeded).toBe(true);
        expect(rowBudgetRes.preservedLastComplete).toBe(true);
        expect(rowBudgetRes.days[0].calls).toBe(12);

        const byteBudgetRes = scanner.scan({
            cliRootDir: root,
            now,
            maxFileBytes: 64,
            appSupportDir: root,
        });
        expect(byteBudgetRes.status).toBe('budget_exceeded');
        expect(byteBudgetRes.budgetExceeded).toBe(true);
        expect(byteBudgetRes.preservedLastComplete).toBe(true);
        expect(byteBudgetRes.days[0].calls).toBe(12);

        let fakeTick = 0;
        const timeBudgetRes = scanner.scan({
            cliRootDir: root,
            now,
            maxElapsedMs: 10,
            appSupportDir: root,
            monotonicNowMs: () => {
                fakeTick += 25;
                return fakeTick;
            },
        });
        expect(timeBudgetRes.status).toBe('budget_exceeded');
        expect(timeBudgetRes.budgetExceeded).toBe(true);
        expect(timeBudgetRes.preservedLastComplete).toBe(true);
        expect(timeBudgetRes.days[0].calls).toBe(12);
    });

    it('reports partial access failures and enforces the steps-table row budget', async () => {
        if (process.platform !== 'win32' && typeof process.getuid === 'function' && process.getuid() !== 0) {
            const root = tracker.make('acm-partial-unavail-');
            const usageDir = path.join(root, 'usage');
            fs.mkdirSync(usageDir, { recursive: true });
            const ts = new Date(2026, 10, 20, 10, 0, 0).toISOString();
            const goodPath = path.join(usageDir, 'a-good.jsonl');
            const blockedPath = path.join(usageDir, 'b-blocked.jsonl');
            fs.writeFileSync(goodPath, JSON.stringify({
                execution_id: 'good-1',
                created_at: ts,
                model: 'gemini-4-neon',
                usage: { input_tokens: 1_000, output_tokens: 200 },
            }), 'utf8');
            fs.writeFileSync(blockedPath, JSON.stringify({
                execution_id: 'blocked-1',
                created_at: ts,
                model: 'gemini-4-neon',
                usage: { input_tokens: 2_000, output_tokens: 300 },
            }), 'utf8');

            const scanner = new CliUsageScanner();
            const now = new Date(2026, 10, 20, 12, 0, 0);
            const complete = scanner.scan({ cliRootDir: root, now, disableSqlite: true });
            expect(complete.status).toBe('ok');
            expect(complete.days[0].calls).toBe(2);

            const later = new Date(now.getTime() + 5_000);
            fs.utimesSync(blockedPath, later, later);
            fs.chmodSync(blockedPath, 0o000);
            try {
                const degraded = await scanner.scanAsync({ cliRootDir: root, now, disableSqlite: true });
                expect(degraded.status).toBe('unavailable');
                expect(degraded.preservedLastComplete).toBe(true);
                expect(degraded.days[0].calls).toBe(2);
            } finally {
                fs.chmodSync(blockedPath, 0o644);
            }
        }

        const DatabaseSync = requireNodeSqlite();
        const sqlRoot = tracker.make('acm-steps-budget-');
        const convDir = path.join(sqlRoot, 'conversations');
        fs.mkdirSync(convDir, { recursive: true });
        const dbPath = path.join(convDir, 'sess-steps.db');
        const tsSec = Math.floor(new Date(2026, 10, 20, 11, 0, 0).getTime() / 1000);

        const db = new DatabaseSync(dbPath);
        db.exec(`
            CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB, size INTEGER DEFAULT 0);
            CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB);
        `);
        const blobNoTs = buildTestGenMetadataBlob({
            executionId: 'steps-fallback-1',
            stepIndices: [5],
            inputTokens: 3_000,
            outputTokens: 600,
            responseModel: 'gemini-4-neon',
        });
        db.prepare('INSERT INTO gen_metadata (idx, data, size) VALUES (?, ?, ?)').run(0, blobNoTs, blobNoTs.length);
        for (let i = 0; i < 6; i++) {
            const stepMeta = pbBytes(1, pbVarint(1, tsSec + i));
            db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(i, stepMeta);
        }
        db.close();

        const now = new Date(2026, 10, 20, 12, 0, 0);
        const stepBudgetRes = new CliUsageScanner().scan({
            cliRootDir: sqlRoot,
            appSupportDir: sqlRoot,
            now,
            maxRowsPerFile: 2,
            sqlitePageSize: 2,
        });
        expect(stepBudgetRes.status).toBe('budget_exceeded');
        expect(stepBudgetRes.budgetExceeded).toBe(true);
    });
});

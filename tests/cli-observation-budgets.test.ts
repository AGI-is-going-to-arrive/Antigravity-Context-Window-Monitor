import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, it, vi } from 'vitest';
import { CliUsageScanner } from '../src/cli-usage-scanner';
import { buildTestGenMetadataBlob, createTempDirTracker, pbBytes, pbVarint } from './helpers/factories';

const dirs = createTempDirTracker('acm-cli-budget-');
afterEach(() => dirs.cleanup());

it('charges a line-delimited .json file only once and keeps the same row limits as .jsonl', async () => {
    const cliRootDir = dirs.make();
    mkdirSync(join(cliRootDir, 'sessions'));
    const row = (id: number) => JSON.stringify({
        executionId: 'exec-' + id, createdAt: '2026-11-20T10:00:00Z', model: 'test',
        usage: { inputTokens: 12, outputTokens: 3 }, note: '模型'.repeat(24_000),
    });
    const text = row(1) + '\r\n' + row(2);
    const bytes = Buffer.byteLength(text);
    const options = { cliRootDir, disableSqlite: true, maxTotalBytes: bytes, maxRowsTotal: 2 };
    writeFileSync(join(cliRootDir, 'sessions', 'session.json'), text);
    for (const method of ['scan', 'scanAsync'] as const) {
        const scanner = new CliUsageScanner();
        const complete = await scanner[method](options);
        expect(complete).toMatchObject({
            status: 'ok', bytesRead: bytes, rowsProcessed: 2, days: [{ calls: 2, totalTokens: 30 }],
        });
        expect(await scanner[method]({ ...options, maxRowsTotal: 1 })).toMatchObject({
            status: 'budget_exceeded', bytesRead: bytes, rowsProcessed: 1, preservedLastComplete: true, days: complete.days,
        });
    }
});

it('shares a per-file row limit between CLI calls and missing timestamp lookups', async () => {
    const cliRootDir = dirs.make();
    mkdirSync(join(cliRootDir, 'conversations'));
    const db = new DatabaseSync(join(cliRootDir, 'conversations', 'session.db'));
    try {
        db.exec('CREATE TABLE gen_metadata(idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps(idx INTEGER PRIMARY KEY, metadata BLOB)');
        const blob = buildTestGenMetadataBlob({ executionId: 'a', stepIndices: [1], inputTokens: 12, outputTokens: 3 });
        db.prepare('INSERT INTO gen_metadata VALUES (1, ?)').run(blob);
        db.prepare('INSERT INTO steps VALUES (1, ?)').run(pbBytes(1, pbVarint(1, 1_793_300_000)));
    } finally { db.close(); }
    const scanner = new CliUsageScanner();
    let tick = 0;
    const options = { cliRootDir, appSupportDir: cliRootDir, sqlitePageSize: 1, monotonicNowMs: () => ++tick, maxElapsedMs: 100 };
    expect(scanner.scan({ ...options, maxRowsPerFile: 1 })).toMatchObject({
        status: 'budget_exceeded', rowsProcessed: 1, sqliteCalls: 0, days: [],
    });
    expect(await scanner.scanAsync({ ...options, maxRowsPerFile: 2, sqlitePageSize: 0.5 })).toMatchObject({
        status: 'ok', rowsProcessed: 2, sqliteCalls: 1, days: [{ calls: 1, totalTokens: 15 }],
    });
});

it('refreshes the CLI snapshot if the wall clock moves behind the last scan', async () => {
    const scanner = new CliUsageScanner();
    const options = { cliRootDir: dirs.make(), disableSqlite: true };
    const previous = scanner.scan({ ...options, now: 90_000 });
    const refresh = vi.spyOn(scanner, 'scanAsync');
    expect(scanner.getCachedScan({ ...options, now: 10_000 })).toEqual(previous);
    expect(refresh).toHaveBeenCalledOnce();
    await refresh.mock.results[0].value;
    expect(scanner.getCachedScan({ ...options, triggerRefresh: false })?.scannedAt).toBe(new Date(10_000).toISOString());
});

// Read active WAL databases in a single read-only transaction. SQLite can update
// reader marks in the existing SHM file. Never copy a live DB and WAL separately.
// A WAL-free database is opened only on a verified private copy, so opening a
// closed WAL-mode database cannot recreate sidecars in its original directory.

import * as fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

export interface SqliteStatementReader {
    all(...params: unknown[]): Array<Record<string, unknown>>;
}

export interface SqliteDatabaseLike {
    prepare(sql: string): SqliteStatementReader;
    exec?(sql: string): void;
    close(): void;
}

export type SqliteReader = Pick<SqliteDatabaseLike, 'prepare'>;
export type SqliteReadTier = 'tier1_live' | 'tier2_sealed_backup';
export type SqliteDegradedReason = 'unsupported' | 'unverified_source' | 'busy' | 'read_failed' | 'byte_budget' | 'invalid_data';

export type SqliteReadResult<Row> =
    | { sqliteLineageStatus: SqliteReadTier; rows: Row[] }
    | { sqliteLineageStatus: 'degraded_fallback'; rows: []; reason: SqliteDegradedReason };

export interface ReadSqliteOptions {
    /** Base appSupportDir for `<appSupportDir>/ephemeral-sqlite-tmp/<runUuid>/` (strictly outside `telemetry-v2/**`). */
    appSupportDir?: string;
    /** Maximum total DB (+ WAL + SHM) bytes allowed before failing closed with `'byte_budget'`. */
    maxBytes?: number;
    /** Additional limit for files that must be copied to private scratch space. */
    maxSnapshotBytes?: number;
    /** Charge a private copy before SQLite opens it, even if opening or querying fails. */
    onSnapshotBytes?: (bytes: number) => void;
    /** Optional injectable SQLite opener for deterministic unit tests (`null` simulates missing `node:sqlite`). */
    sqliteOpen?: ((target: string, options?: { readOnly?: boolean }) => SqliteDatabaseLike) | null;
}

type NativeDatabaseSyncCtor = new (filename: string, options?: { readOnly?: boolean }) => SqliteDatabaseLike;
let cachedNativeSqlite: NativeDatabaseSyncCtor | null | undefined;

function loadNativeSqlite(): NativeDatabaseSyncCtor | null {
    if (cachedNativeSqlite !== undefined) { return cachedNativeSqlite; }
    const [major, minor] = process.versions.node.split('.').map(Number);
    // Earlier experimental builds provided DatabaseSync but ignored readOnly.
    if (major < 22 || (major === 22 && minor < 12) || (major === 23 && minor < 2)) {
        cachedNativeSqlite = null;
        return null;
    }
    try {
        const req = createRequire(typeof __filename === 'string' && __filename ? __filename : path.join(process.cwd(), 'package.json'));
        const mod = req('node:sqlite') as { DatabaseSync?: NativeDatabaseSyncCtor };
        cachedNativeSqlite = typeof mod?.DatabaseSync === 'function' ? mod.DatabaseSync : null;
    } catch {
        cachedNativeSqlite = null;
    }
    return cachedNativeSqlite;
}

function defaultAppSupportDir(): string {
    if (process.platform === 'win32') {
        const base = process.env.APPDATA || process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
        return path.join(base, 'Antigravity Context Monitor');
    }
    if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity Context Monitor');
    }
    const xdgState = process.env.XDG_STATE_HOME && path.isAbsolute(process.env.XDG_STATE_HOME)
        ? process.env.XDG_STATE_HOME
        : path.join(os.homedir(), '.local', 'state');
    return path.join(xdgState, 'antigravity-context-monitor');
}

function isPidAlive(pid: number): boolean {
    if (!Number.isSafeInteger(pid) || pid <= 0) { return false; }
    if (pid === process.pid) { return true; }
    try {
        process.kill(pid, 0);
        return true;
    } catch (err) {
        return (err as NodeJS.ErrnoException).code !== 'ESRCH';
    }
}

const activeScratchDirs = new Set<string>();
const sweptScratchRoots = new Set<string>();
const SCRATCH_ORPHAN_TTL_MS = 60_000;
const ALLOWED_SCRATCH_FILES = new Set(['snapshot.db', 'snapshot.db-wal', 'snapshot.db-shm', 'snapshot.db-journal', '.owner']);

export function sweepStaleSqliteScratchDirs(appSupportDir = defaultAppSupportDir(), nowMs = Date.now()): number {
    const scratchRoot = path.join(path.resolve(appSupportDir), 'ephemeral-sqlite-tmp');
    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(scratchRoot, { withFileTypes: true });
    } catch {
        return 0;
    }
    let swept = 0;
    for (const entry of entries) {
        if (!entry.isDirectory() || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.name)) {
            continue;
        }
        const dir = path.join(scratchRoot, entry.name);
        if (activeScratchDirs.has(dir)) { continue; }
        try {
            const lstat = fs.lstatSync(dir);
            if (!lstat.isDirectory() || lstat.isSymbolicLink()) { continue; }
            const ownerFile = path.join(dir, '.owner');
            const rawOwner = fs.readFileSync(ownerFile, 'utf8').trim();
            const [pidStr, createdStr] = rawOwner.split(':');
            const pid = Number(pidStr);
            const createdAtMs = Number(createdStr);
            if (!Number.isSafeInteger(pid) || pid <= 0 || !Number.isFinite(createdAtMs)) { continue; }
            if (nowMs - createdAtMs <= SCRATCH_ORPHAN_TTL_MS) { continue; }
            if (isPidAlive(pid)) { continue; }
            const children = fs.readdirSync(dir, { withFileTypes: true });
            if (!children.every(child => child.isFile() && !child.isSymbolicLink() && ALLOWED_SCRATCH_FILES.has(child.name))) {
                continue;
            }
            try { fs.chmodSync(dir, 0o700); } catch { /* ignore on win32 */ }
            fs.rmSync(dir, { recursive: true, force: true });
            swept++;
        } catch {
            // Leave foreign or active directory untouched.
        }
    }
    return swept;
}

function allocateScratchDir(appSupportDir: string): string {
    const resolvedSupport = path.resolve(appSupportDir);
    if (resolvedSupport.split(/[\\/]/).some(seg => seg.toLowerCase().startsWith('telemetry-v2'))) {
        throw new Error('Ephemeral SQLite scratch directory must remain outside telemetry-v2');
    }
    fs.mkdirSync(resolvedSupport, { recursive: true, mode: 0o700 });
    let realBase = resolvedSupport;
    try { realBase = fs.realpathSync(resolvedSupport); } catch { /* fallback to resolved */ }
    if (realBase.split(/[\\/]/).some(seg => seg.toLowerCase().startsWith('telemetry-v2'))) {
        throw new Error('Ephemeral SQLite scratch realpath must remain outside telemetry-v2');
    }
    const scratchRoot = path.join(realBase, 'ephemeral-sqlite-tmp');
    fs.mkdirSync(scratchRoot, { recursive: true, mode: 0o700 });
    const rootLstat = fs.lstatSync(scratchRoot);
    if (!rootLstat.isDirectory() || rootLstat.isSymbolicLink()) {
        throw new Error('Unsafe ephemeral-sqlite-tmp directory');
    }
    if (!sweptScratchRoots.has(scratchRoot)) {
        sweptScratchRoots.add(scratchRoot);
        sweepStaleSqliteScratchDirs(realBase);
    }
    const runDir = path.join(scratchRoot, randomUUID());
    fs.mkdirSync(runDir, { mode: 0o700 });
    try {
        fs.writeFileSync(path.join(runDir, '.owner'), `${process.pid}:${Date.now()}`, { flag: 'wx', mode: 0o600 });
        activeScratchDirs.add(runDir);
        return runDir;
    } catch (err) {
        try { fs.rmSync(runDir, { recursive: true, force: true }); } catch { /* ignore */ }
        throw err;
    }
}

function safeLstat(filePath: string): fs.Stats | null {
    return fs.lstatSync(filePath, { throwIfNoEntry: false }) ?? null;
}

function fileStamp(stat: fs.Stats): string {
    return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs, stat.mode].join(':');
}

function stageSingleFile(source: string, destination: string, expected: fs.Stats): void {
    // libuv's FICLONE falls back to a full copy on macOS. Reserve the native
    // APFS clone for large files (at most 64 attempts per default CLI scan).
    let cloned = false;
    if (process.platform === 'darwin' && expected.size >= 1024 * 1024
        && fs.statSync(path.dirname(destination)).dev === expected.dev) {
        if (safeLstat(destination)) { throw new Error('Unexpected SQLite snapshot destination'); }
        try {
            // -n never overwrites and -P copies a raced link as a link, rejected below.
            execFileSync('/bin/cp', ['-cnP', source, destination], { env: {}, stdio: 'ignore', timeout: 1000 });
            cloned = true;
        } catch (error) {
            if (safeLstat(destination)) { throw error; } // No retry over a partial copy.
        }
    }
    if (!cloned) {
        const input = fs.openSync(source, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        try {
            if (fileStamp(fs.fstatSync(input)) !== fileStamp(expected)) { throw new Error('SQLite source changed'); }
            const fdPath = `/proc/self/fd/${input}`;
            if (process.platform === 'linux' && fs.existsSync(fdPath)) {
                fs.copyFileSync(fdPath, destination, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE);
            } else {
                const output = fs.openSync(destination, 'wx', 0o600);
                try {
                    const buffer = Buffer.allocUnsafe(Math.min(expected.size, 128 * 1024));
                    for (let left = expected.size; left > 0;) {
                        const n = fs.readSync(input, buffer, 0, Math.min(left, buffer.length), null);
                        if (!n) { throw new Error('Incomplete SQLite snapshot'); }
                        fs.writeFileSync(output, buffer.subarray(0, n));
                        left -= n;
                    }
                } finally { fs.closeSync(output); }
            }
        } finally { fs.closeSync(input); }
    }
    const copy = safeLstat(destination);
    if (!copy?.isFile() || copy.nlink !== 1 || copy.size !== expected.size
        || (copy.dev === expected.dev && copy.ino === expected.ino)
        || (process.getuid && copy.uid !== process.getuid())) {
        throw new Error('Invalid SQLite snapshot identity');
    }
    if (process.platform !== 'win32' && (copy.mode & 0o777) !== 0o600) {
        const fd = fs.openSync(destination, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
        try { fs.fchmodSync(fd, 0o600); } finally { fs.closeSync(fd); }
    }
}

function inspectSource(target: string) {
    const db = safeLstat(target);
    if (!db?.isFile() || safeLstat(`${target}-journal`)) { return null; }
    const wal = safeLstat(`${target}-wal`);
    const shm = safeLstat(`${target}-shm`);
    // Missing or incomplete shared memory can make SQLite attempt WAL recovery.
    if (wal || shm) {
        if (!wal?.isFile() || !shm?.isFile() || shm.size < 32_768 || isReadOnlyFilesystemMount(target)) {
            return null;
        }
        fs.accessSync(`${target}-wal`, fs.constants.R_OK);
        fs.accessSync(`${target}-shm`, fs.constants.R_OK);
    }
    fs.accessSync(target, fs.constants.R_OK);
    return {
        db, wal,
        totalBytes: db.size + (wal?.size ?? 0) + (shm?.size ?? 0),
        identity: [db, wal, shm].map(stat => stat && `${stat.dev}:${stat.ino}`).join('|'),
        signature: JSON.stringify([target, fileStamp(db), wal && fileStamp(wal), shm && fileStamp(shm)]),
    };
}

/** Recheck sidecars even on cache hits. A journal or missing SHM invalidates prior evidence. */
export function sqliteSourceSignature(source: string): string | null {
    try {
        return inspectSource(source)?.signature ?? null;
    } catch {
        return null;
    }
}

function hasValidSqliteHeader(filePath: string, stat: fs.Stats): boolean {
    if (stat.size < 100) { return false; }
    let fd: number | undefined;
    try {
        fd = fs.openSync(filePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        const header = Buffer.alloc(16);
        const read = fs.readSync(fd, header, 0, 16, 0);
        return read === 16 && header.equals(Buffer.from('SQLite format 3\0', 'utf8'));
    } catch {
        return false;
    } finally {
        if (fd !== undefined) {
            try { fs.closeSync(fd); } catch { /* ignore */ }
        }
    }
}

function isReadOnlyFilesystemMount(filePath: string): boolean {
    if (process.platform === 'win32') { return false; }
    try {
        const stats = fs.statfsSync(filePath, { bigint: true }) as fs.BigIntStatsFs & { flags?: bigint };
        if (stats.type === 0xe0f5e1e2n) { return true; } // EROFS_SUPER_MAGIC_V1
        if (typeof stats.flags === 'bigint' && (stats.flags & 1n) !== 0n) { return true; } // ST_RDONLY
    } catch {
        return false;
    }
    return false;
}

function isSqliteBusyError(error: unknown): boolean {
    if (!error || typeof error !== 'object') { return false; }
    const code = (error as { code?: unknown; errcode?: unknown }).code;
    const errcode = (error as { errcode?: unknown }).errcode;
    const msg = error instanceof Error ? error.message : String(error);
    return code === 'SQLITE_BUSY'
        || code === 'SQLITE_LOCKED'
        || errcode === 5
        || errcode === 6
        || /database (?:table )?is locked|SQLITE_BUSY/i.test(msg);
}

export function readSqliteRows<Row>(
    source: string,
    query: (db: SqliteReader, bytes: number) => Row[],
    options: ReadSqliteOptions = {},
): SqliteReadResult<Row> {
    if (options.sqliteOpen === null) {
        return { sqliteLineageStatus: 'degraded_fallback', reason: 'unsupported', rows: [] };
    }
    const customOpen = options.sqliteOpen;
    const NativeCtor = customOpen ? null : loadNativeSqlite();
    if (!customOpen && !NativeCtor) {
        return { sqliteLineageStatus: 'degraded_fallback', reason: 'unsupported', rows: [] };
    }

    const maxBytes = typeof options.maxBytes === 'number' && Number.isFinite(options.maxBytes) && options.maxBytes >= 0
        ? options.maxBytes
        : Infinity;

    if (typeof source !== 'string' || !path.isAbsolute(source)) {
        return { sqliteLineageStatus: 'degraded_fallback', reason: 'unverified_source', rows: [] };
    }

    const target = path.resolve(source);
    let scratchDir: string | undefined;
    let db: SqliteDatabaseLike | undefined;

    try {
        const files = inspectSource(target);
        if (!files) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'unverified_source', rows: [] };
        }
        const { db: dbStat, wal, totalBytes, signature } = files;
        if (totalBytes > maxBytes || (!wal && dbStat.size > (options.maxSnapshotBytes ?? Infinity))) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'byte_budget', rows: [] };
        }
        if (!customOpen && !hasValidSqliteHeader(target, dbStat)) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'unverified_source', rows: [] };
        }

        let openTarget = target;
        if (!customOpen && !wal) {
            scratchDir = allocateScratchDir(options.appSupportDir ?? defaultAppSupportDir());
            openTarget = path.join(scratchDir, 'snapshot.db');
            if (sqliteSourceSignature(target) !== signature) {
                return { sqliteLineageStatus: 'degraded_fallback', reason: 'busy', rows: [] };
            }
            options.onSnapshotBytes?.(dbStat.size);
            stageSingleFile(target, openTarget, dbStat);
        }

        db = customOpen ? customOpen(openTarget, { readOnly: true }) : new NativeCtor!(openTarget, { readOnly: true });
        // A copied source must be unchanged. Live SQLite transactions can safely
        // observe concurrent appends, provided the same files are still in place.
        const current = customOpen ? files : inspectSource(target);
        if (!current || (wal ? current.identity !== files.identity : current.signature !== signature)) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'busy', rows: [] };
        }
        if (current.totalBytes > maxBytes) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'byte_budget', rows: [] };
        }
        db.exec?.('PRAGMA trusted_schema = OFF; PRAGMA cell_size_check = ON; PRAGMA temp_store = MEMORY; PRAGMA query_only = ON; PRAGMA busy_timeout = 250; BEGIN DEFERRED;');
        const rows = query(db, current.totalBytes);
        db.exec?.('COMMIT;');
        return { sqliteLineageStatus: wal ? 'tier1_live' : 'tier2_sealed_backup', rows };
    } catch (error) {
        if (isSqliteBusyError(error)) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'busy', rows: [] };
        }
        // SQLITE_ERROR (e.g. unsupported schema), SQLITE_CORRUPT and SQLITE_NOTADB
        // are stable for an unchanged sealed source. Never memoize I/O or lock errors.
        const failure = error as { code?: string; errcode?: number };
        if (scratchDir && failure?.code === 'ERR_SQLITE_ERROR' && [1, 11, 26].includes(failure.errcode ?? 0)) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'invalid_data', rows: [] };
        }
        return { sqliteLineageStatus: 'degraded_fallback', reason: 'read_failed', rows: [] };
    } finally {
        try {
            db?.close();
        } catch { /* ignore close errors */ }
        if (scratchDir) {
            activeScratchDirs.delete(scratchDir);
            try { fs.chmodSync(scratchDir, 0o700); } catch { /* ignore on win32 */ }
            try { fs.rmSync(scratchDir, { recursive: true, force: true }); } catch { /* ignore */ }
        }
    }
}

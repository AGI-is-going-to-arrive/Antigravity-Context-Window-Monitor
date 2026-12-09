// ─── Cross-Platform Zero-Write Read-Only SQLite Reader (TOS-07 & D11) ────────
// Supports darwin, linux, and win32 with zero host DB/directory side effects:
// - Tier 1 (Live WAL): On Node >= 22.5, when `.db`, `.db-wal`, and `.db-shm` ALL
//   pre-exist and are readable (and no `-journal` exists, non-EROFS mount), opens
//   `{ readOnly: true }` with `trusted_schema=OFF; cell_size_check=ON; query_only=ON; busy_timeout=250`
//   (zero writes and zero SHM creation).
// - Tier 2/3 (WAL-free / Sealed DB): When NO `-wal` and NO `-journal` exist, copies
//   `.db` into `<appSupportDir>/ephemeral-sqlite-tmp/<runUuid>/` (`0o700`, strictly
//   outside `telemetry-v2/**`), verifies pre- and post-copy that zero `-wal`/`-journal`
//   appeared and `(size, mtimeMs, ino)` of `.db` remained identical (zero cross-file WAL
//   tear — strictly obeying D11!), opens `{ readOnly: true }` + `query_only=ON`, unlinks
//   synchronously in `finally`, and sweeps `>60s` dead-PID orphan scratch dirs on startup.
// - Unrecovered WAL (`-wal` without `-shm`), active `-journal`, copy race, `SQLITE_BUSY`,
//   or missing `node:sqlite` fail closed to `degraded_fallback` (`0` rows).

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export interface SqliteStatementReader {
    all(...params: unknown[]): Array<Record<string, unknown>>;
}

export interface SqliteDatabaseLike {
    prepare(sql: string): SqliteStatementReader;
    exec?(sql: string): void;
    close(): void;
}

export type SqliteReader = Pick<SqliteDatabaseLike, 'prepare'>;
export type SqliteReadTier = 'tier1_live' | 'tier2_sealed_backup' | 'tier3_atomic_snapshot';
export type SqliteDegradedReason = 'unsupported' | 'unverified_source' | 'busy' | 'read_failed' | 'byte_budget';

export type SqliteReadResult<Row> =
    | { sqliteLineageStatus: SqliteReadTier; rows: Row[] }
    | { sqliteLineageStatus: 'degraded_fallback'; rows: []; reason: SqliteDegradedReason };

export interface ReadSqliteOptions {
    /** Base appSupportDir for `<appSupportDir>/ephemeral-sqlite-tmp/<runUuid>/` (strictly outside `telemetry-v2/**`). */
    appSupportDir?: string;
    /** Maximum total DB (+ WAL + SHM) bytes allowed before failing closed with `'byte_budget'`. */
    maxBytes?: number;
    /** Optional injectable SQLite opener for deterministic unit tests (`null` simulates missing `node:sqlite`). */
    sqliteOpen?: ((target: string, options?: { readOnly?: boolean }) => SqliteDatabaseLike) | null;
}

/**
 * Preserves BOTH backslash (`\\server\share\...`) AND forward-slash (`//server/share/...`) UNC authorities
 * — including `\\localhost\...`, `//localhost/...`, and `\\?\UNC\...` — as 4-slash `file:////server/share/...`.
 */
export function toSqliteReadOnlyFileUri(dbPath: string, opts?: { immutable?: boolean }): string {
    let raw = String(dbPath || '');
    if (/^(?:\\\\\?\\UNC\\|\/\/\?\/UNC\/)/i.test(raw)) {
        raw = '\\\\' + raw.slice(8);
    } else if (/^(?:\\\\\?\\|\/\/\?\/)[A-Za-z]:[\\/]/.test(raw)) {
        raw = raw.slice(4);
    }
    const uncMatch = /^(?:\\\\|\/\/)([^\\/?*]+)([\\/].*)$/.exec(raw);
    const driveMatch = /^([A-Za-z]):[\\/](.*)$/.exec(raw);
    let base: string;
    if (uncMatch) {
        const host = encodeURIComponent(uncMatch[1]);
        const segments = uncMatch[2].split(/[\\/]/).filter(Boolean).map(s => encodeURIComponent(s));
        base = `file:////${host}/${segments.join('/')}`;
    } else if (driveMatch) {
        const drive = driveMatch[1].toUpperCase();
        const segments = driveMatch[2].split(/[\\/]/).filter(Boolean).map(s => encodeURIComponent(s));
        base = `file:///${drive}:/${segments.join('/')}`;
    } else {
        const u = pathToFileURL(path.resolve(raw));
        base = u.hostname && u.hostname.toLowerCase() !== 'localhost'
            ? `file:////${u.hostname}${u.pathname}`
            : u.href;
    }
    const immutable = Boolean(opts?.immutable);
    return `${base}?mode=ro${immutable ? '&immutable=1' : ''}`;
}

type NativeDatabaseSyncCtor = new (filename: string, options?: { readOnly?: boolean }) => SqliteDatabaseLike;
let cachedNativeSqlite: NativeDatabaseSyncCtor | null | undefined;

function loadNativeSqlite(): NativeDatabaseSyncCtor | null {
    if (cachedNativeSqlite !== undefined) { return cachedNativeSqlite; }
    const [major, minor] = process.versions.node.split('.').map(Number);
    if (major < 22 || (major === 22 && minor < 5)) {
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
    try {
        return fs.lstatSync(filePath);
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') { return null; }
        throw err;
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
        const dbStat = safeLstat(target);
        if (!dbStat || !dbStat.isFile() || dbStat.isSymbolicLink()) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'unverified_source', rows: [] };
        }

        const walPath = `${target}-wal`;
        const shmPath = `${target}-shm`;
        const journalPath = `${target}-journal`;
        const walStat = safeLstat(walPath);
        const shmStat = safeLstat(shmPath);
        const journalStat = safeLstat(journalPath);

        if (journalStat !== null) {
            // Active rollback journal indicates an in-flight or crashed rollback transaction -> fail closed (D11).
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'unverified_source', rows: [] };
        }

        // Custom injected opener (used by deterministic unit tests)
        if (customOpen) {
            const totalBytes = dbStat.size + (walStat?.size ?? 0) + (shmStat?.size ?? 0);
            if (totalBytes > maxBytes) {
                return { sqliteLineageStatus: 'degraded_fallback', reason: 'byte_budget', rows: [] };
            }
            const tier: SqliteReadTier = walStat && shmStat ? 'tier1_live' : 'tier2_sealed_backup';
            db = customOpen(target, { readOnly: true });
            db.exec?.('PRAGMA trusted_schema = OFF; PRAGMA cell_size_check = ON; PRAGMA temp_store = MEMORY; PRAGMA query_only = ON; PRAGMA busy_timeout = 250; BEGIN DEFERRED;');
            const rows = query(db, totalBytes);
            db.exec?.('COMMIT;');
            return { sqliteLineageStatus: tier, rows };
        }

        if (!hasValidSqliteHeader(target, dbStat)) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'unverified_source', rows: [] };
        }

        if (walStat !== null) {
            // WAL present: Tier 1 is ONLY safe when both -wal and -shm pre-exist as regular readable files on a non-EROFS mount!
            // If -shm is missing, opening would either create -shm in the host directory or risk a torn multi-file copy (D11).
            if (!walStat.isFile() || walStat.isSymbolicLink()
                || !shmStat || !shmStat.isFile() || shmStat.isSymbolicLink()
                || isReadOnlyFilesystemMount(target)) {
                return { sqliteLineageStatus: 'degraded_fallback', reason: 'unverified_source', rows: [] };
            }
            const totalBytes = dbStat.size + walStat.size + shmStat.size;
            if (totalBytes > maxBytes) {
                return { sqliteLineageStatus: 'degraded_fallback', reason: 'byte_budget', rows: [] };
            }
            fs.accessSync(target, fs.constants.R_OK);
            fs.accessSync(walPath, fs.constants.R_OK);
            fs.accessSync(shmPath, fs.constants.R_OK);

            db = new NativeCtor!(target, { readOnly: true });
            db.exec?.('PRAGMA trusted_schema = OFF; PRAGMA cell_size_check = ON; PRAGMA temp_store = MEMORY; PRAGMA query_only = ON; PRAGMA busy_timeout = 250; BEGIN DEFERRED;');
            const rows = query(db, totalBytes);
            db.exec?.('COMMIT;');
            return { sqliteLineageStatus: 'tier1_live', rows };
        }

        // Tier 2/3 (WAL-free / Quiescent Single-File DB):
        // Zero -wal and zero -journal exist. Copy single .db into private 0o700 scratch dir outside telemetry-v2/**,
        // and verify pre/post copy that NO -wal/-journal appeared and (size, mtimeMs, ino) of .db stayed identical (D11!).
        if (dbStat.size > maxBytes) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'byte_budget', rows: [] };
        }
        fs.accessSync(target, fs.constants.R_OK);

        scratchDir = allocateScratchDir(options.appSupportDir ?? defaultAppSupportDir());
        const scratchDbPath = path.join(scratchDir, 'snapshot.db');

        const preCopyStat = safeLstat(target);
        if (!preCopyStat || !preCopyStat.isFile() || preCopyStat.isSymbolicLink()
            || safeLstat(walPath) !== null || safeLstat(journalPath) !== null) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'busy', rows: [] };
        }

        fs.copyFileSync(target, scratchDbPath);
        try { fs.chmodSync(scratchDbPath, 0o600); } catch { /* ignore on win32 */ }

        const postCopyStat = safeLstat(target);
        if (!postCopyStat
            || safeLstat(walPath) !== null
            || safeLstat(journalPath) !== null
            || postCopyStat.size !== preCopyStat.size
            || postCopyStat.mtimeMs !== preCopyStat.mtimeMs
            || postCopyStat.ino !== preCopyStat.ino) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'busy', rows: [] };
        }

        db = new NativeCtor!(scratchDbPath, { readOnly: true });
        db.exec?.('PRAGMA trusted_schema = OFF; PRAGMA cell_size_check = ON; PRAGMA temp_store = MEMORY; PRAGMA query_only = ON; PRAGMA busy_timeout = 250; BEGIN DEFERRED;');
        const rows = query(db, preCopyStat.size);
        db.exec?.('COMMIT;');
        return { sqliteLineageStatus: 'tier2_sealed_backup', rows };
    } catch (error) {
        if (isSqliteBusyError(error)) {
            return { sqliteLineageStatus: 'degraded_fallback', reason: 'busy', rows: [] };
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

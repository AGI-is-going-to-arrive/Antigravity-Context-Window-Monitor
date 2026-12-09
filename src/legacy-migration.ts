// ─── Legacy Antigravity Data Migration ───────────────────────────────────────
// Detects old "Antigravity" (pre-2.0) globalState databases and automatically
// recovers calendar data + language preference for users who upgraded to
// "Antigravity IDE". Runs once on activation; skipped if already migrated.
//
// The old globalState is an SQLite database (state.vscdb) at:
//   Windows: %APPDATA%\Antigravity\User\globalStorage\state.vscdb
//   macOS:   ~/Library/Application Support/Antigravity/User/globalStorage/state.vscdb
//   Linux:   ~/.config/Antigravity/User/globalStorage/state.vscdb
//

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { readSqliteRows, type ReadSqliteOptions, type SqliteReadResult } from './core/sqlite-readonly';
import { resolveLinuxXdgConfigHome } from './core/cdp-launcher-core';
import type { DailyStoreState } from './daily-store';

/** Result of attempting legacy data extraction */
export interface LegacyMigrationData {
    dailyStoreState?: DailyStoreState;
    displayLanguage?: string;
}

export type LegacyMigrationStatus = 'not_found' | 'imported' | 'empty' | 'failed';

export interface LegacyMigrationResult {
    status: LegacyMigrationStatus;
    sqliteLineageStatus?: SqliteReadResult<never>['sqliteLineageStatus'];
    data?: LegacyMigrationData;
    error?: string;
}

/**
 * Optional guard to protect user-modified settings during asynchronous activation from
 * being overwritten when legacy migration completes in the background.
 */
export interface LegacyMigrationSettingsGuard {
    /**
     * Snapshot the current `displayLanguage` value BEFORE extraction starts and re-check
     * right BEFORE `importLegacyData()` runs. If the value changed while extraction was
     * in flight, `displayLanguage` is omitted from the imported payload.
     */
    getCurrentDisplayLanguage?: () => string | undefined | null;
    /**
     * Explicit predicate indicating the user already configured or modified `displayLanguage`.
     * When true at import time, `displayLanguage` is skipped while calendar records still import.
     */
    isDisplayLanguageModified?: () => boolean;
    /**
     * Generic per-field predicate indicating a setting key was modified during activation.
     */
    isSettingModified?: (key: keyof LegacyMigrationData) => boolean;
}

export interface LegacyMigrationRunnerOptions {
    migrationDone: boolean;
    extractLegacyData: () => LegacyMigrationResult | Promise<LegacyMigrationResult>;
    importLegacyData: (data: LegacyMigrationData) => void | Promise<void>;
    markDone: () => void | Promise<void>;
    log: (msg: string) => void;
    /** Optional guard protecting user-modified settings during async activation. */
    settingsGuard?: LegacyMigrationSettingsGuard;
}

export type LegacyMigrationAsyncRunnerOptions = LegacyMigrationRunnerOptions;

export interface ExtractLegacyDataOptions {
    dbPath?: string | null;
    appSupportDir?: string;
    sqliteOpen?: ReadSqliteOptions['sqliteOpen'];
}

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
    return !!value && (typeof value === 'object' || typeof value === 'function')
        && typeof (value as PromiseLike<T>).then === 'function';
}

interface CapturedSettingsSnapshot {
    hasInitialDisplayLanguage: boolean;
    initialDisplayLanguage: string | undefined | null;
}

function captureSettingsSnapshot(guard?: LegacyMigrationSettingsGuard): CapturedSettingsSnapshot {
    if (!guard?.getCurrentDisplayLanguage) {
        return { hasInitialDisplayLanguage: false, initialDisplayLanguage: undefined };
    }
    try {
        return {
            hasInitialDisplayLanguage: true,
            initialDisplayLanguage: guard.getCurrentDisplayLanguage(),
        };
    } catch {
        return { hasInitialDisplayLanguage: false, initialDisplayLanguage: undefined };
    }
}

function filterProtectedLegacyData(
    data: LegacyMigrationData,
    snapshot: CapturedSettingsSnapshot,
    guard: LegacyMigrationSettingsGuard | undefined,
    log: (msg: string) => void,
): LegacyMigrationData {
    if (!guard) {
        return data;
    }
    const filtered: LegacyMigrationData = {};

    if (data.dailyStoreState !== undefined) {
        const blocked = Boolean(guard.isSettingModified?.('dailyStoreState'));
        if (blocked) {
            log('Legacy migration: skipped dailyStoreState because setting was modified during activation');
        } else {
            filtered.dailyStoreState = data.dailyStoreState;
        }
    }

    if (data.displayLanguage !== undefined) {
        let modifiedDuringActivation = false;
        if (snapshot.hasInitialDisplayLanguage && guard.getCurrentDisplayLanguage) {
            try {
                const currentLang = guard.getCurrentDisplayLanguage();
                if (currentLang !== snapshot.initialDisplayLanguage) {
                    modifiedDuringActivation = true;
                }
            } catch {
                // Fail safe: if we cannot read current setting after an async flight, do not overwrite.
                modifiedDuringActivation = true;
            }
        }
        const explicitlyProtected = Boolean(
            guard.isDisplayLanguageModified?.()
            || guard.isSettingModified?.('displayLanguage'),
        );
        if (modifiedDuringActivation || explicitlyProtected) {
            log('Legacy migration: skipped displayLanguage to preserve user-modified setting');
        } else {
            filtered.displayLanguage = data.displayLanguage;
        }
    }

    return filtered;
}

function hasImportableLegacyFields(data: LegacyMigrationData): boolean {
    return data.dailyStoreState !== undefined || data.displayLanguage !== undefined;
}

function applyLegacyMigrationResultSync(
    result: LegacyMigrationResult,
    options: LegacyMigrationRunnerOptions,
    snapshot: CapturedSettingsSnapshot,
): LegacyMigrationResult {
    if (result.status === 'imported' && result.data) {
        const safeData = filterProtectedLegacyData(result.data, snapshot, options.settingsGuard, options.log);
        if (hasImportableLegacyFields(safeData)) {
            void options.importLegacyData(safeData);
        }
    } else if (result.status === 'failed') {
        options.log('Legacy migration: failed, will retry next launch');
        return result;
    } else {
        options.log('Legacy migration: no recoverable data found');
    }

    void options.markDone();
    options.log('Legacy migration: done');
    return result;
}

/**
 * Asynchronous, non-blocking runner for one-time legacy Antigravity DB migration.
 * Snapshots settings before extraction so user changes made during activation are preserved.
 */
export async function runLegacyMigrationOnceAsync(
    options: LegacyMigrationAsyncRunnerOptions,
): Promise<LegacyMigrationResult | null> {
    if (options.migrationDone) {
        options.log('Legacy migration: data OK, no migration needed');
        return null;
    }

    const snapshot = captureSettingsSnapshot(options.settingsGuard);

    let result: LegacyMigrationResult;
    try {
        result = await options.extractLegacyData();
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        options.log(`Legacy migration: unexpected error — ${message}`);
        return { status: 'failed', error: message };
    }

    if (result.status === 'imported' && result.data) {
        const safeData = filterProtectedLegacyData(result.data, snapshot, options.settingsGuard, options.log);
        try {
            if (hasImportableLegacyFields(safeData)) {
                await options.importLegacyData(safeData);
            }
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            options.log(`Legacy migration: import failed — ${message}`);
            return { status: 'failed', error: message };
        }
    } else if (result.status === 'failed') {
        options.log('Legacy migration: failed, will retry next launch');
        return result;
    } else {
        options.log('Legacy migration: no recoverable data found');
    }

    await options.markDone();
    options.log('Legacy migration: done');
    return result;
}

/**
 * Backward-compatible migration entrypoint.
 * - If `extractLegacyData` returns synchronously, completes synchronously and returns the result.
 * - If `extractLegacyData` returns a Promise (such as `extractLegacyData(log)` / `extractLegacyDataAsync(log)`),
 *   runs completely asynchronously in the background without blocking `activate()` and returns `null`.
 */
export function runLegacyMigrationOnce(options: LegacyMigrationRunnerOptions): LegacyMigrationResult | null {
    if (options.migrationDone) {
        options.log('Legacy migration: data OK, no migration needed');
        return null;
    }

    const snapshot = captureSettingsSnapshot(options.settingsGuard);

    const extracted = options.extractLegacyData();
    if (isPromiseLike<LegacyMigrationResult>(extracted)) {
        void Promise.resolve(extracted)
            .then(async (result) => {
                if (result.status === 'imported' && result.data) {
                    const safeData = filterProtectedLegacyData(result.data, snapshot, options.settingsGuard, options.log);
                    if (hasImportableLegacyFields(safeData)) {
                        await options.importLegacyData(safeData);
                    }
                } else if (result.status === 'failed') {
                    options.log('Legacy migration: failed, will retry next launch');
                    return;
                } else {
                    options.log('Legacy migration: no recoverable data found');
                }
                await options.markDone();
                options.log('Legacy migration: done');
            })
            .catch((err) => {
                const message = err instanceof Error ? err.message : String(err);
                options.log(`Legacy migration: unexpected error — ${message}`);
            });
        return null;
    }

    return applyLegacyMigrationResultSync(extracted, options, snapshot);
}

function buildOldAntigravityDbCandidatePath(): string {
    let appDataDir: string;
    switch (process.platform) {
        case 'win32':
            appDataDir = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
            break;
        case 'darwin':
            appDataDir = path.join(os.homedir(), 'Library', 'Application Support');
            break;
        default: // linux
            appDataDir = resolveLinuxXdgConfigHome(os.homedir());
            break;
    }
    return path.join(appDataDir, 'Antigravity', 'User', 'globalStorage', 'state.vscdb');
}

/**
 * Get the path to the old Antigravity globalState database.
 * Returns null if the file doesn't exist.
 */
export function getOldAntigravityDbPath(): string | null {
    const dbPath = buildOldAntigravityDbCandidatePath();
    return fs.existsSync(dbPath) ? dbPath : null;
}

/**
 * Non-blocking check for the old Antigravity globalState database path.
 */
export async function getOldAntigravityDbPathAsync(): Promise<string | null> {
    const dbPath = buildOldAntigravityDbCandidatePath();
    try {
        await fs.promises.access(dbPath, fs.constants.F_OK);
        return dbPath;
    } catch (error) {
        if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) { return null; }
        throw error;
    }
}

export async function extractLegacyDataAsync(
    log: (msg: string) => void,
    options: ExtractLegacyDataOptions = {},
): Promise<LegacyMigrationResult> {
    let dbPath: string | null;
    try { dbPath = options.dbPath === undefined ? await getOldAntigravityDbPathAsync() : options.dbPath; }
    catch { return { status: 'failed', sqliteLineageStatus: 'degraded_fallback', error: 'unverified_source' }; }
    if (!dbPath) { return { status: 'not_found' }; }
    await new Promise<void>(resolve => setImmediate(resolve));
    const read = readSqliteRows(dbPath, db => db.prepare(
        "SELECT json_extract(CAST(value AS TEXT), '$.dailyStoreState') AS daily, json_extract(CAST(value AS TEXT), '$.displayLanguage') AS language FROM ItemTable WHERE key = ? LIMIT 1",
    ).all('AGI-is-going-to-arrive.antigravity-context-monitor').map(row => {
        const data: LegacyMigrationData = {};
        if (typeof row.daily === 'string') {
            const daily = JSON.parse(row.daily);
            if (!daily || typeof daily !== 'object' || Array.isArray(daily)) { throw new Error('Invalid daily store'); }
            data.dailyStoreState = daily;
        }
        if (typeof row.language === 'string' && row.language) { data.displayLanguage = row.language; }
        return data;
    }), { appSupportDir: options.appSupportDir, sqliteOpen: options.sqliteOpen });
    if (read.sqliteLineageStatus === 'degraded_fallback') {
        log('Legacy migration: no verified SQLite result; will retry next launch');
        return { status: 'failed', sqliteLineageStatus: read.sqliteLineageStatus, error: read.reason };
    }
    const data = read.rows[0];
    return data && hasImportableLegacyFields(data) ? { status: 'imported', sqliteLineageStatus: read.sqliteLineageStatus, data }
        : { status: 'empty', sqliteLineageStatus: read.sqliteLineageStatus };
}

export function extractLegacyData(
    log: (msg: string) => void,
    options?: ExtractLegacyDataOptions,
): Promise<LegacyMigrationResult> {
    return extractLegacyDataAsync(log, options);
}

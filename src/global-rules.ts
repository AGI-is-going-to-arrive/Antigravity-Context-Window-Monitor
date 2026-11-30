// ─── Antigravity Global Rules File Manager ───────────────────────────────────
// Pure Node/TypeScript reader/writer/validator for Antigravity's machine-global
// rules files shared by the Antigravity IDE extension,
// the App Sidecar runtime, and unit tests. ZERO `vscode` imports.
//
// Security & Reliability Invariants:
//   - Hard 200 KiB cap (`GLOBAL_RULES_MAX_BYTES = 200 * 1024`) consistent across
//     IDE and App Sidecar `/api/action` (256 KiB JSON body limit).
//   - Rejects symlinks at the selected rules file or its configuration directories.
//   - Capped FD reads: never buffers more than `GLOBAL_RULES_MAX_BYTES + 1` bytes
//     even under TOCTOU file growth.
//   - Atomic writes: validates byte limit and symlink safety BEFORE any disk
//     mutation, writes to a unique temp file in the target directory, and renames
//     atomically (with Windows `EPERM`/`EBUSY` fallback & guaranteed temp cleanup).
//   - Exact reveal validator: permits the selected rules file or its exact parent
//     directory when the file does not exist yet.
//     NEVER widens reveal allowlists to arbitrary sibling files under `~/.gemini/`.

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/** Hard cap (bytes) for reading/writing the global rules file inline (200 KiB). */
export const GLOBAL_RULES_MAX_BYTES = 200 * 1024;

/** Filename of Antigravity's machine-global rules file inside `~/.gemini/`. */
export const GLOBAL_RULES_FILE_NAME = 'GEMINI.md';

const GLOBAL_RULES_RELATIVE_PATHS = ['config/AGENTS.md', 'config/GEMINI.md', 'AGENTS.md', GLOBAL_RULES_FILE_NAME] as const;
export const DEFAULT_MASKED_GLOBAL_RULES_PATH = `~/.gemini/${GLOBAL_RULES_FILE_NAME}`;

/** Bilingual starter template written when the rules file does not exist yet on Open File. */
export const DEFAULT_GLOBAL_RULES_TEMPLATE = [
    '# Global Rules',
    '',
    '<!-- Antigravity 全局规则（对所有工作区的所有会话生效）。 -->',
    '<!-- Antigravity global rules — applied to every conversation in every workspace. -->',
    '',
].join('\n');

/** Read/write snapshot of the global rules file exposed to the Settings tab. */
export interface GlobalRulesStatus {
    /** Absolute path, or a home-relative alias when privacy-masked by the host. */
    path: string;
    maskedPath?: string;
    /** Whether the file currently exists as a valid regular file inside `~/.gemini/`. */
    exists: boolean;
    /** Byte size of the file on disk (`0` when missing or rejected). */
    sizeBytes: number;
    /** UTF-8 file content (empty when missing, unreadable, `tooLarge`, `includeContent: false`, or rejected). */
    content: string;
    /** True when the file exists but exceeds `GLOBAL_RULES_MAX_BYTES` and cannot be safely edited inline. */
    tooLarge: boolean;
    /** Optional machine-readable error code when a security check rejects the file (e.g. `'SYMLINK_ESCAPE'`). */
    error?: string;
}

/** Exact validation outcome for revealing or opening the selected rules path. */
export interface GlobalRulesRevealValidation {
    ok: boolean;
    rulesPath: string;
    resolvedPath?: string;
    isDirectory?: boolean;
    exists?: boolean;
    sizeBytes?: number;
    statusCode?: number;
    errorCode?: string;
    error?: string;
}

function resolveHomeDir(homedir?: string): string {
    return typeof homedir === 'string' && homedir.trim()
        ? homedir.trim()
        : os.homedir();
}

/** Resolve the `~/.gemini` directory path. */
export function getGlobalRulesDir(homedir?: string): string {
    return path.join(resolveHomeDir(homedir), '.gemini');
}

export function getGlobalRulesPath(homedir?: string): string {
    return inspectGlobalRulesTarget(homedir).rulesPath;
}

export function getMaskedGlobalRulesPath(rulesPath: string): string {
    const normalized = rulesPath.replace(/\\/g, '/');
    const relativePath = GLOBAL_RULES_RELATIVE_PATHS.find((candidate) => normalized.endsWith(`/.gemini/${candidate}`));
    return relativePath ? `~/.gemini/${relativePath}` : DEFAULT_MASKED_GLOBAL_RULES_PATH;
}

export function withGlobalRulesDisplayPath(status: GlobalRulesStatus, privacyMasked: boolean): GlobalRulesStatus {
    const maskedPath = getMaskedGlobalRulesPath(status.path);
    return { ...status, path: privacyMasked ? maskedPath : status.path, maskedPath };
}

function stripWindowsExtendedPrefix(p: string): string {
    if (/^\\\\\?\\UNC\\/i.test(p)) {
        return `\\\\${p.slice('\\\\?\\UNC\\'.length)}`;
    }
    if (/^\\\\\?\\[a-zA-Z]:[\\/]/.test(p)) {
        return p.slice('\\\\?\\'.length);
    }
    return p;
}

function sameCanonicalPath(target: string, expected: string): boolean {
    const normalize = (candidate: string) => path.win32.normalize(stripWindowsExtendedPrefix(candidate)).toLowerCase();
    return process.platform === 'win32' ? normalize(target) === normalize(expected) : target === expected;
}

function safeRealpath(targetPath: string): string {
    return typeof fs.realpathSync.native === 'function'
        ? fs.realpathSync.native(targetPath)
        : fs.realpathSync(targetPath);
}

type PathFailure = 'missing' | 'symlink_escape' | 'not_file' | 'unreadable';
type TargetInspection = { rulesPath: string } & (
    | { kind: 'missing'; realParentDir?: string }
    | { kind: Exclude<PathFailure, 'missing'> }
    | { kind: 'file'; realParentDir: string; realPath: string; stat: fs.Stats }
);

function probeRulesPath(target: string, expectedCanonicalPath: string, directory: boolean):
    { kind: PathFailure } | { kind: 'valid'; realPath: string; stat: fs.Stats } {
    let stat: fs.Stats;
    try {
        stat = fs.lstatSync(target);
    } catch (err) {
        return { kind: (err as NodeJS.ErrnoException)?.code === 'ENOENT' ? 'missing' : 'unreadable' };
    }
    try {
        if (stat.isSymbolicLink()) { return { kind: 'symlink_escape' }; }
        if (directory ? !stat.isDirectory() : !stat.isFile()) { return { kind: 'not_file' }; }
        const realPath = safeRealpath(target);
        if (!sameCanonicalPath(realPath, expectedCanonicalPath)) { return { kind: 'symlink_escape' }; }
        return { kind: 'valid', realPath, stat };
    } catch {
        return { kind: 'unreadable' };
    }
}

function inspectGlobalRulesTarget(homedir?: string): TargetInspection {
    const geminiDir = getGlobalRulesDir(homedir);
    const legacyPath = path.join(geminiDir, GLOBAL_RULES_FILE_NAME);
    let realHome: string;
    try {
        realHome = safeRealpath(path.dirname(geminiDir));
    } catch {
        return { kind: 'unreadable', rulesPath: legacyPath };
    }
    const root = probeRulesPath(geminiDir, path.join(realHome, '.gemini'), true);
    if (root.kind !== 'valid') {
        return { kind: root.kind, rulesPath: legacyPath };
    }
    const preferredPath = path.join(geminiDir, GLOBAL_RULES_RELATIVE_PATHS[0]);
    const config = probeRulesPath(path.join(geminiDir, 'config'), path.join(root.realPath, 'config'), true);
    if (config.kind !== 'valid' && config.kind !== 'missing') {
        return { kind: config.kind, rulesPath: preferredPath };
    }
    for (const relativePath of GLOBAL_RULES_RELATIVE_PATHS) {
        const parent = relativePath.startsWith('config/') ? config : root;
        if (parent.kind !== 'valid') { continue; }
        const rulesPath = path.join(geminiDir, relativePath);
        const candidate = probeRulesPath(rulesPath, path.join(root.realPath, relativePath), false);
        if (candidate.kind === 'valid') {
            return { kind: 'file', rulesPath, realParentDir: parent.realPath, realPath: candidate.realPath, stat: candidate.stat };
        }
        if (candidate.kind !== 'missing') {
            return { kind: candidate.kind, rulesPath };
        }
    }
    return config.kind === 'valid'
        ? { kind: 'missing', rulesPath: preferredPath, realParentDir: config.realPath }
        : { kind: 'missing', rulesPath: legacyPath, realParentDir: root.realPath };
}

function readFileCappedUtf8(
    filePath: string,
    maxBytes: number,
    expectedStat?: { dev: number; ino: number },
): { ok: true; content: string; sizeBytes: number; tooLarge: boolean } | { ok: false; errorCode: string } {
    let fd: number | null = null;
    try {
        const noFollow = typeof fs.constants.O_NOFOLLOW === 'number' ? fs.constants.O_NOFOLLOW : 0;
        const flags = process.platform === 'win32' ? 'r' : (fs.constants.O_RDONLY | noFollow);
        fd = fs.openSync(filePath, flags);
        const fstat = fs.fstatSync(fd);
        if (!fstat.isFile()) {
            return { ok: false, errorCode: 'READ_FAILED' };
        }
        if (expectedStat && expectedStat.ino > 0 && (fstat.dev !== expectedStat.dev || fstat.ino !== expectedStat.ino)) {
            return { ok: false, errorCode: 'SYMLINK_ESCAPE' };
        }
        const statSize = Number.isFinite(fstat.size) ? fstat.size : 0;
        if (statSize > maxBytes) {
            return { ok: true, content: '', sizeBytes: statSize, tooLarge: true };
        }
        const capPlusOne = maxBytes + 1;
        const buf = Buffer.allocUnsafe(Math.min(capPlusOne, Math.max(4096, statSize + 1)));
        const chunks: Buffer[] = [];
        let total = 0;
        while (total < capPlusOne) {
            const toRead = Math.min(buf.length, capPlusOne - total);
            const n = fs.readSync(fd, buf, 0, toRead, null);
            if (n <= 0) { break; }
            chunks.push(Buffer.from(buf.subarray(0, n)));
            total += n;
        }
        if (total > maxBytes) {
            return { ok: true, content: '', sizeBytes: Math.max(statSize, total), tooLarge: true };
        }
        const combined = total > 0 ? Buffer.concat(chunks, total) : Buffer.alloc(0);
        return {
            ok: true,
            content: combined.toString('utf8'),
            sizeBytes: combined.length,
            tooLarge: false,
        };
    } catch (err) {
        const code = (err as NodeJS.ErrnoException | undefined)?.code;
        return { ok: false, errorCode: code === 'ELOOP' ? 'SYMLINK_ESCAPE' : 'READ_FAILED' };
    } finally {
        if (fd !== null) {
            try { fs.closeSync(fd); } catch { /* ignore */ }
        }
    }
}

export function readGlobalRulesStatus(options?: { homedir?: string; includeContent?: boolean }): GlobalRulesStatus {
    const inspected = inspectGlobalRulesTarget(options?.homedir);
    const includeContent = options?.includeContent !== false;

    if (inspected.kind === 'symlink_escape') {
        return {
            path: inspected.rulesPath,
            exists: false,
            sizeBytes: 0,
            content: '',
            tooLarge: false,
            error: 'SYMLINK_ESCAPE',
        };
    }
    if (inspected.kind === 'unreadable' || inspected.kind === 'not_file') {
        return {
            path: inspected.rulesPath,
            exists: inspected.kind === 'unreadable',
            sizeBytes: 0,
            content: '',
            tooLarge: false,
            error: inspected.kind === 'not_file' ? 'NOT_FILE' : 'READ_FAILED',
        };
    }
    if (inspected.kind !== 'file') {
        return {
            path: inspected.rulesPath,
            exists: false,
            sizeBytes: 0,
            content: '',
            tooLarge: false,
        };
    }

    const sizeBytes = Number.isFinite(inspected.stat.size) ? inspected.stat.size : 0;
    const tooLarge = sizeBytes > GLOBAL_RULES_MAX_BYTES;
    if (!includeContent || tooLarge) {
        return {
            path: inspected.rulesPath,
            exists: true,
            sizeBytes,
            content: '',
            tooLarge,
        };
    }

    const readRes = readFileCappedUtf8(inspected.realPath, GLOBAL_RULES_MAX_BYTES, {
        dev: inspected.stat.dev,
        ino: inspected.stat.ino,
    });
    if (!readRes.ok) {
        return {
            path: inspected.rulesPath,
            exists: readRes.errorCode === 'SYMLINK_ESCAPE' ? false : true,
            sizeBytes: readRes.errorCode === 'SYMLINK_ESCAPE' ? 0 : sizeBytes,
            content: '',
            tooLarge: false,
            error: readRes.errorCode,
        };
    }
    return {
        path: inspected.rulesPath,
        exists: true,
        sizeBytes: readRes.sizeBytes,
        content: readRes.tooLarge ? '' : readRes.content,
        tooLarge: readRes.tooLarge,
    };
}

function isWindowsTransientRenameError(err: unknown): boolean {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    return process.platform === 'win32' && (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES');
}

function atomicReplaceFile(tmpPath: string, targetPath: string, verifyUnchanged: () => void): void {
    try {
        fs.renameSync(tmpPath, targetPath);
        return;
    } catch (firstErr) {
        if (!isWindowsTransientRenameError(firstErr)) {
            throw firstErr;
        }
        let lastErr: unknown = firstErr;
        for (let attempt = 0; attempt < 5; attempt++) {
            verifyUnchanged();
            try {
                fs.renameSync(tmpPath, targetPath);
                return;
            } catch (retryErr) {
                lastErr = retryErr;
                if (!isWindowsTransientRenameError(retryErr)) {
                    throw retryErr;
                }
            }
        }
        throw lastErr;
    }
}

/**
 * Atomically write the discovered global rules file, creating `~/.gemini/` when needed.
 *
 * Security & atomicity guarantees:
 * - Validates UTF-8 byte length <= `GLOBAL_RULES_MAX_BYTES` BEFORE any disk mutation.
 * - Rejects existing symlinks (including broken symlinks)
 *   and non-file targets BEFORE any disk mutation.
 * - Writes to a unique temp file in the same directory and atomically renames into
 *   place, with Windows `EPERM`/`EBUSY` safe fallback and guaranteed temp cleanup.
 */
export function writeGlobalRulesFile(
    content: string,
    homedir?: string,
    options?: { createOnly?: boolean; expectedPath?: string },
): GlobalRulesStatus {
    if (typeof content !== 'string') {
        throw new Error('Global rules content must be a string');
    }
    const sizeBytes = Buffer.byteLength(content, 'utf8');
    if (sizeBytes > GLOBAL_RULES_MAX_BYTES) {
        throw new Error(`Global rules content is too large (${sizeBytes} bytes > ${GLOBAL_RULES_MAX_BYTES} bytes limit)`);
    }

    const createOnly = options?.createOnly === true;
    const expectedPath = options?.expectedPath;
    const targetChanged = () => Object.assign(new Error('Global rules target changed'), { code: 'ESTALE' });
    const inspectForWrite = (pinnedPath?: string) => {
        const inspected = inspectGlobalRulesTarget(homedir);
        if (pinnedPath !== undefined && getMaskedGlobalRulesPath(inspected.rulesPath) !== pinnedPath) { throw targetChanged(); }
        if (inspected.kind === 'symlink_escape') { throw new Error('Refusing to write global rules: symlink target rejected'); }
        if (inspected.kind === 'not_file') { throw new Error('Refusing to write global rules: target path is not a regular file'); }
        if (inspected.kind !== 'file' && inspected.kind !== 'missing') { throw new Error('Global rules target is not accessible'); }
        if (createOnly && inspected.kind === 'file') {
            throw Object.assign(new Error('Global rules file already exists'), { code: 'EEXIST' });
        }
        if (!createOnly && expectedPath !== undefined && inspected.kind === 'missing') { throw targetChanged(); }
        return inspected;
    };

    let inspected = inspectForWrite(expectedPath);
    const rulesPath = inspected.rulesPath;
    const pinnedPath = getMaskedGlobalRulesPath(rulesPath);
    if (!inspected.realParentDir) {
        fs.mkdirSync(path.dirname(rulesPath), { recursive: true });
        inspected = inspectForWrite(pinnedPath);
    }
    const realParentDir = inspected.realParentDir;
    if (!realParentDir) { throw targetChanged(); }
    const targetWritePath = inspected.kind === 'file' ? inspected.realPath : path.join(realParentDir, path.basename(rulesPath));
    const verifyUnchanged = () => {
        const latest = inspectForWrite(pinnedPath);
        if (latest.kind !== inspected.kind || !latest.realParentDir || !sameCanonicalPath(latest.realParentDir, realParentDir)) {
            throw targetChanged();
        }
    };

    const writeOpts: fs.WriteFileOptions = process.platform === 'win32'
        ? { encoding: 'utf8' }
        : { encoding: 'utf8', mode: 0o600 };

    const nonce = crypto.randomBytes(6).toString('hex');
    const tmpPath = path.join(realParentDir, `.${path.basename(rulesPath)}.${process.pid}.${Date.now()}.${nonce}.tmp`);
    try {
        fs.writeFileSync(tmpPath, content, { ...writeOpts, flag: 'wx' });
        verifyUnchanged();
        if (createOnly) {
            try {
                fs.linkSync(tmpPath, targetWritePath);
            } catch (err) {
                if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') { throw err; }
                verifyUnchanged();
                fs.writeFileSync(targetWritePath, content, { ...writeOpts, flag: 'wx' });
            }
        } else {
            atomicReplaceFile(tmpPath, targetWritePath, verifyUnchanged);
        }
    } finally {
        try {
            if (fs.existsSync(tmpPath)) {
                fs.unlinkSync(tmpPath);
            }
        } catch {
            // Best-effort cleanup
        }
    }

    return {
        path: rulesPath,
        exists: true,
        sizeBytes,
        content,
        tooLarge: false,
    };
}

/**
 * Dedicated exact reveal validator for Global Rules.
 *
 * Strictly permits ONLY:
 *   1. The selected regular file verified via realpath, or
 *   2. Its exact parent directory when the file does not exist yet.
 *
 * Never accepts arbitrary caller paths and never permits revealing sibling files in `~/.gemini/`.
 */
export function validateGlobalRulesRevealTarget(options?: { homedir?: string; expectedPath?: string }): GlobalRulesRevealValidation {
    const inspected = inspectGlobalRulesTarget(options?.homedir);
    const rulesPath = inspected.rulesPath;
    if (options?.expectedPath !== undefined && options.expectedPath !== getMaskedGlobalRulesPath(rulesPath)) {
        return { ok: false, rulesPath, statusCode: 409, errorCode: 'TARGET_CHANGED', error: 'Global rules target changed' };
    }

    if (inspected.kind === 'symlink_escape') {
        return {
            ok: false,
            rulesPath,
            statusCode: 403,
            exists: false,
            errorCode: 'SYMLINK_ESCAPE',
            error: 'Global rules symlink rejected',
        };
    }

    if (inspected.kind === 'file') {
        return {
            ok: true,
            rulesPath,
            resolvedPath: inspected.realPath,
            isDirectory: false,
            exists: true,
            sizeBytes: inspected.stat.size,
        };
    }

    if (inspected.kind === 'missing') {
        return inspected.realParentDir
            ? { ok: true, rulesPath, resolvedPath: inspected.realParentDir, isDirectory: true, exists: false }
            : { ok: false, rulesPath, statusCode: 404, exists: false, error: 'Global rules directory does not exist yet' };
    }

    return {
        ok: false,
        rulesPath,
        statusCode: 403,
        exists: false,
        errorCode: inspected.kind === 'not_file' ? 'NOT_FILE' : 'READ_FAILED',
        error: inspected.kind === 'not_file' ? 'Global rules path is not a regular file' : 'Global rules path is not accessible',
    };
}

export function getGlobalRulesActionMetadata(check: GlobalRulesRevealValidation, privacyMasked: boolean): GlobalRulesStatus {
    const sizeBytes = check.sizeBytes ?? 0;
    return withGlobalRulesDisplayPath({
        path: check.rulesPath, exists: Boolean(check.exists), sizeBytes,
        tooLarge: sizeBytes > GLOBAL_RULES_MAX_BYTES, content: '',
    }, privacyMasked);
}

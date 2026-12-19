/**
 * Official `agy usage --json` Cross-Platform CLI Adapter (v1.18.4 — A3).
 *
 * Pure Node.js built-ins only (`child_process`, `fs`, `os`, `path`), zero `vscode`
 * or external npm dependencies.
 *
 * Safety & Performance Guarantees:
 * - Zero shell injection: executes `execFile` with fixed argument vector `['usage', '--json']`
 *   (and validated metacharacter-free `cmd.exe /d /s /c` wrapper strictly when Windows only has `agy.cmd`).
 * - Cross-platform `agy` binary discovery across `darwin`, `linux`, and `win32`
 *   (`~/.local/bin/agy`, `~/.gemini/bin/agy`, `%LOCALAPPDATA%`, `%USERPROFILE%\.local\bin`,
 *   and `PATH` entries while rejecting relative/CWD `.` hijacking on Windows).
 * - Single-flight deduplication: concurrent callers share one in-flight execution (~8s runtime)
 *   instead of spawning parallel `agy` processes.
 * - Dual cooldowns: `5 min` automatic fallback cooldown (`trigger: 'auto_fallback'`) and
 *   `10 sec` manual calibration cooldown (`trigger: 'manual'`), `15_000 ms` hard timeout.
 * - Explicit multi-account isolation: `agy usage --json` omits account email/handle, so
 *   `accountVerified` defaults to `false` (`estimatorAccountKey: 'unverified_cli'`) unless
 *   verified against a single active account or explicit caller verification.
 */

import { execFile, type ExecFileException } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { UserQuotaSummary } from '../models';
import { parseUserQuotaSummary } from '../tracker';
import { normalizeQuotaCapAccount } from './quota-cap-estimator';
import type { LSInfo } from '../discovery';
import {
    LocalPollFlights,
    pollBackendForSignal,
    pollDigest,
    PollLeaseDeferred,
    PollLeaseFallbackNeeded,
    sharedBackendFingerprint,
    verifiedPollScope,
    withPollLease,
} from './poll-coordinator';

// ─── Public Constants ────────────────────────────────────────────────────────

export const DEFAULT_AGY_USAGE_TIMEOUT_MS = 15_000;
export const AGY_USAGE_AUTO_COOLDOWN_MS = 5 * 60 * 1000;
export const AGY_USAGE_MANUAL_COOLDOWN_MS = 10 * 1000;
export const AGY_USAGE_MAX_BUFFER_BYTES = 1024 * 1024;
export const UNVERIFIED_CLI_ACCOUNT_KEY = 'unverified_cli';

// ─── Types ───────────────────────────────────────────────────────────────────

export type AgyUsageTrigger = 'auto_fallback' | 'manual';

export type AgyUsageStatusCode =
    | 'ok'
    | 'binary_not_found'
    | 'cooldown'
    | 'timeout'
    | 'nonzero_exit'
    | 'invalid_json'
    | 'unrecognized_schema'
    | 'aborted'
    | 'spawn_error';

export type AgyUsageAccountScopeKind =
    | 'caller_verified'
    | 'single_known_account'
    | 'unverified_cli';

export interface AgyUsageAccountContext {
    activeAccountEmail?: string | null;
    knownAccountCount?: number;
    /** Explicit caller attestation that CLI auth matches `activeAccountEmail`. */
    accountVerified?: boolean;
    /** Optional account email extracted from CLI output when present. */
    cliAccountEmail?: string | null;
}

export interface ResolvedAgyAccountScope {
    accountVerified: boolean;
    accountScope: AgyUsageAccountScopeKind;
    estimatorAccountKey: string;
}

export interface ResolvedAgyCliBinary {
    binaryPath: string;
    source: 'explicit' | 'standard_dir' | 'path_env';
    isWindowsCmdShim: boolean;
}

export interface AgyCliResolveOptions {
    platform?: NodeJS.Platform;
    env?: NodeJS.ProcessEnv;
    homedir?: string;
    explicitBinaryPath?: string | null;
    existsSync?: (candidatePath: string) => boolean;
    isExecutableFile?: (candidatePath: string, platform: NodeJS.Platform) => boolean;
}

export interface AgyExecFileResult {
    stdout: string;
    stderr: string;
}

export type AgyExecFileLike = (
    file: string,
    args: readonly string[],
    options: {
        timeout?: number;
        maxBuffer?: number;
        windowsHide?: boolean;
        windowsVerbatimArguments?: boolean;
        env?: NodeJS.ProcessEnv;
        signal?: AbortSignal;
    },
    callback: (error: ExecFileException | null, stdout: string, stderr: string) => void,
) => void;

export interface AgyUsageRunOptions extends AgyCliResolveOptions, AgyUsageAccountContext {
    pollBackend?: LSInfo | null;
    trigger?: AgyUsageTrigger;
    timeoutMs?: number;
    nowMs?: number;
    signal?: AbortSignal;
    execFileImpl?: AgyExecFileLike;
}

export interface AgyUsageRunResult {
    ok: boolean;
    status: AgyUsageStatusCode;
    trigger: AgyUsageTrigger;
    summary: UserQuotaSummary | null;
    binaryPath: string | null;
    durationMs: number;
    completedAtMs: number;
    cooldownRemainingMs: number;
    cachedFromAtMs: number | null;
    accountVerified: boolean;
    accountScope: AgyUsageAccountScopeKind;
    estimatorAccountKey: string;
    errorMessage?: string;
}

export interface AgyUsageRunnerStatus {
    inFlight: boolean;
    lastSuccessAtMs: number | null;
    lastAutoAttemptAtMs: number | null;
    lastManualAttemptAtMs: number | null;
    autoCooldownRemainingMs: number;
    manualCooldownRemainingMs: number;
    lastStatus: AgyUsageStatusCode | null;
    lastErrorMessage?: string;
    lastBinaryPath: string | null;
}

export interface AgyUsageRunnerConfig extends AgyCliResolveOptions {
    timeoutMs?: number;
    autoCooldownMs?: number;
    manualCooldownMs?: number;
    now?: () => number;
    execFileImpl?: AgyExecFileLike;
}

// ─── Path Safety & Redaction Helpers ─────────────────────────────────────────

// Allow safe `(` and `)` in Windows paths (`C:\Program Files (x86)\...`, `Users\Name (Corp)\...`)
// while blocking cmd.exe command separators, redirection, quoting breakouts, and variable expansion.
const UNSAFE_WIN_CMD_CHARS_RE = /[&|;<>^%!"`\r\n\0]/;
const WIN_BATCH_SHIM_RE = /\.(?:cmd|bat)$/i;
const CONTROL_CHARS_RE = /[\0\r\n]/;
const EMAIL_REDACT_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER_TOKEN_REDACT_RE =
    /\b(?:(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+|ya29\.[A-Za-z0-9._-]+|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9_]{16,}|github_pat_[A-Za-z0-9_]{16,}|sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,})/gi;
const JSON_SECRET_FIELD_RE =
    /("(?:x-codeium-csrf-token|x-csrf-token|csrf[_-]?token|csrfToken|authorization|proxy-authorization|x-api-key|api[_-]?key|apiKey|access[_-]?token|accessToken|refresh[_-]?token|refreshToken|id[_-]?token|idToken|session[_-]?token|sessionToken|auth[_-]?token|authToken|client[_-]?secret|clientSecret|password|passwd|secret|private[_-]?key|privateKey)"\s*:\s*)(?:"(?:\\.|[^"\\])*"|[^,\s}\]]+)/gi;
const KV_SECRET_REDACT_RE =
    /(\b(?:x-codeium-csrf-token|x-csrf-token|csrf[_-]?token|csrfToken|authorization|proxy-authorization|x-api-key|api[_-]?key|apiKey|apikey|access[_-]?token|accessToken|refresh[_-]?token|refreshToken|id[_-]?token|idToken|session[_-]?token|sessionToken|auth[_-]?token|authToken|client[_-]?secret|clientSecret|password|passwd|secret)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,&;}\]]+)/gi;
const QUERY_SECRET_REDACT_RE =
    /([?&](?:token|access_token|refresh_token|id_token|api_key|apikey|key|secret|client_secret|csrf|csrf_token|auth|password|session)=)[^&\s"'<>]+/gi;
const URL_USERINFO_REDACT_RE = /(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi;

export function redactCliDiagnosticText(raw: string | undefined | null, maxLen = 240): string {
    if (typeof raw !== 'string' || !raw.trim()) {
        return '';
    }
    const cleaned = raw
        .replace(URL_USERINFO_REDACT_RE, '$1<redacted-secret>@')
        .replace(EMAIL_REDACT_RE, '<redacted-email>')
        .replace(BEARER_TOKEN_REDACT_RE, '<redacted-token>')
        .replace(JSON_SECRET_FIELD_RE, '$1"<redacted-secret>"')
        .replace(KV_SECRET_REDACT_RE, '$1<redacted-secret>')
        .replace(QUERY_SECRET_REDACT_RE, '$1<redacted-secret>')
        .replace(/[\x00-\x1F\x7F]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (cleaned.length <= maxLen) {
        return cleaned;
    }
    let cut = Math.max(1, maxLen - 1);
    const openMarker = cleaned.lastIndexOf('<redacted-', cut);
    if (openMarker > 0) {
        const closeMarker = cleaned.indexOf('>', openMarker);
        if (closeMarker >= cut) {
            cut = openMarker;
        }
    }
    return `${cleaned.slice(0, cut).trimEnd()}…`;
}

function isWindowsBatchShim(candidatePath: string): boolean {
    return WIN_BATCH_SHIM_RE.test(candidatePath.trim());
}

export function isSafeAgyBinaryPath(candidatePath: string, platform: NodeJS.Platform): boolean {
    if (typeof candidatePath !== 'string') { return false; }
    const trimmed = candidatePath.trim();
    if (!trimmed || trimmed.startsWith('-') || CONTROL_CHARS_RE.test(trimmed)) {
        return false;
    }
    if (platform === 'win32' && isWindowsBatchShim(trimmed)) {
        if (UNSAFE_WIN_CMD_CHARS_RE.test(trimmed)) {
            return false;
        }
    }
    return true;
}

function defaultIsExecutableFile(candidatePath: string, platform: NodeJS.Platform): boolean {
    try {
        const st = fs.statSync(candidatePath);
        if (!st.isFile()) {
            return false;
        }
        if (platform !== 'win32') {
            fs.accessSync(candidatePath, fs.constants.X_OK);
        }
        return true;
    } catch {
        return false;
    }
}

function resolveUserHomeDir(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, explicitHome?: string): string {
    if (typeof explicitHome === 'string' && explicitHome.trim()) {
        return explicitHome.trim();
    }
    if (platform === 'win32') {
        const winHome = env.USERPROFILE || (env.HOMEDRIVE && env.HOMEPATH ? `${env.HOMEDRIVE}${env.HOMEPATH}` : '') || env.HOME;
        if (winHome && winHome.trim()) {
            return winHome.trim();
        }
    } else if (env.HOME && env.HOME.trim()) {
        return env.HOME.trim();
    }
    try {
        return os.homedir();
    } catch {
        return '';
    }
}

function getEnvPathValue(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string {
    if (platform === 'win32') {
        for (const [k, v] of Object.entries(env)) {
            if (k.toUpperCase() === 'PATH' && typeof v === 'string') {
                return v;
            }
        }
        return '';
    }
    return typeof env.PATH === 'string' ? env.PATH : '';
}

/**
 * Enumerate ordered candidate paths for the official `agy` CLI across `darwin`, `linux`, and `win32`.
 * Never includes relative CWD (`.`) entries so untrusted workspace folders cannot hijack `agy` on Windows.
 */
export function buildAgyCliCandidatePaths(options: AgyCliResolveOptions = {}): Array<{
    path: string;
    source: 'standard_dir' | 'path_env';
}> {
    const platform = options.platform ?? process.platform;
    const env = options.env ?? process.env;
    const pathMod = platform === 'win32' ? path.win32 : path.posix;
    const home = resolveUserHomeDir(env, platform, options.homedir);
    const seen = new Set<string>();
    const candidates: Array<{ path: string; source: 'standard_dir' | 'path_env' }> = [];

    const addCandidate = (p: string, source: 'standard_dir' | 'path_env') => {
        if (!p || !isSafeAgyBinaryPath(p, platform)) { return; }
        const dedupKey = platform === 'win32' ? p.toLowerCase() : p;
        if (seen.has(dedupKey)) { return; }
        seen.add(dedupKey);
        candidates.push({ path: p, source });
    };

    if (platform === 'win32') {
        const localAppData = (env.LOCALAPPDATA || (home ? pathMod.join(home, 'AppData', 'Local') : '')).trim();
        const programFiles = (env.ProgramFiles || env.PROGRAMFILES || '').trim();
        const programFilesX86 = (env['ProgramFiles(x86)'] || env['PROGRAMFILES(X86)'] || '').trim();
        const winDirs: string[] = [];
        if (home) {
            winDirs.push(pathMod.join(home, '.local', 'bin'));
            winDirs.push(pathMod.join(home, '.gemini', 'bin'));
        }
        if (localAppData) {
            winDirs.push(pathMod.join(localAppData, 'Programs', 'Antigravity', 'bin'));
            winDirs.push(pathMod.join(localAppData, 'Programs', 'Antigravity CLI', 'bin'));
            winDirs.push(pathMod.join(localAppData, 'Antigravity', 'bin'));
            winDirs.push(pathMod.join(localAppData, 'Microsoft', 'WinGet', 'Links'));
        }
        if (programFiles) {
            winDirs.push(pathMod.join(programFiles, 'Antigravity', 'bin'));
            winDirs.push(pathMod.join(programFiles, 'Antigravity CLI', 'bin'));
        }
        if (programFilesX86) {
            winDirs.push(pathMod.join(programFilesX86, 'Antigravity', 'bin'));
            winDirs.push(pathMod.join(programFilesX86, 'Antigravity CLI', 'bin'));
        }
        for (const dir of winDirs) {
            if (!pathMod.isAbsolute(dir)) { continue; }
            addCandidate(pathMod.join(dir, 'agy.exe'), 'standard_dir');
            addCandidate(pathMod.join(dir, 'agy.cmd'), 'standard_dir');
            addCandidate(pathMod.join(dir, 'agy.bat'), 'standard_dir');
        }

        const rawPath = getEnvPathValue(env, platform);
        for (const rawSeg of rawPath.split(';')) {
            const seg = rawSeg.trim().replace(/^"+|"+$/g, '').trim();
            if (!seg || seg === '.' || seg === '..' || !pathMod.isAbsolute(seg)) {
                continue;
            }
            addCandidate(pathMod.join(seg, 'agy.exe'), 'path_env');
            addCandidate(pathMod.join(seg, 'agy.cmd'), 'path_env');
            addCandidate(pathMod.join(seg, 'agy.bat'), 'path_env');
        }
    } else {
        if (home && pathMod.isAbsolute(home)) {
            addCandidate(pathMod.join(home, '.local', 'bin', 'agy'), 'standard_dir');
            addCandidate(pathMod.join(home, '.gemini', 'bin', 'agy'), 'standard_dir');
        }
        if (platform === 'darwin') {
            addCandidate('/opt/homebrew/bin/agy', 'standard_dir');
            addCandidate('/usr/local/bin/agy', 'standard_dir');
        } else {
            addCandidate('/usr/local/bin/agy', 'standard_dir');
            addCandidate('/usr/bin/agy', 'standard_dir');
        }

        const rawPath = getEnvPathValue(env, platform);
        for (const rawSeg of rawPath.split(':')) {
            const seg = rawSeg.trim();
            if (!seg || seg === '.' || seg === '..' || !pathMod.isAbsolute(seg)) {
                continue;
            }
            addCandidate(pathMod.join(seg, 'agy'), 'path_env');
        }
    }

    return candidates;
}

/**
 * Resolve the `agy` CLI executable path safely across macOS, Linux, and Windows.
 */
export function resolveAgyCliBinary(options: AgyCliResolveOptions = {}): ResolvedAgyCliBinary | null {
    const platform = options.platform ?? process.platform;
    const pathMod = platform === 'win32' ? path.win32 : path.posix;
    const checkExists = options.existsSync
        ? (p: string) => options.existsSync!(p)
        : (options.isExecutableFile
            ? (p: string) => options.isExecutableFile!(p, platform)
            : (p: string) => defaultIsExecutableFile(p, platform));
    const checkExec = options.isExecutableFile
        ? (p: string) => options.isExecutableFile!(p, platform)
        : (options.existsSync
            ? (p: string) => options.existsSync!(p)
            : (p: string) => defaultIsExecutableFile(p, platform));

    if (options.explicitBinaryPath !== undefined && options.explicitBinaryPath !== null) {
        const explicit = options.explicitBinaryPath.trim();
        if (
            !explicit
            || !pathMod.isAbsolute(explicit)
            || !isSafeAgyBinaryPath(explicit, platform)
            || !checkExists(explicit)
            || !checkExec(explicit)
        ) {
            return null;
        }
        return {
            binaryPath: explicit,
            source: 'explicit',
            isWindowsCmdShim: platform === 'win32' && isWindowsBatchShim(explicit),
        };
    }

    const candidates = buildAgyCliCandidatePaths(options);
    for (const candidate of candidates) {
        if (checkExists(candidate.path) && checkExec(candidate.path)) {
            return {
                binaryPath: candidate.path,
                source: candidate.source,
                isWindowsCmdShim: platform === 'win32' && isWindowsBatchShim(candidate.path),
            };
        }
    }
    return null;
}

function resolveWindowsComSpec(env: NodeJS.ProcessEnv): string {
    for (const [k, v] of Object.entries(env)) {
        if (k.toUpperCase() === 'COMSPEC' && typeof v === 'string' && v.trim()) {
            const trimmed = v.trim();
            if (path.win32.isAbsolute(trimmed) && !CONTROL_CHARS_RE.test(trimmed)) {
                return trimmed;
            }
        }
    }
    const sysRoot = (env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows').trim();
    return path.win32.join(sysRoot, 'System32', 'cmd.exe');
}

// ─── Account Scope Safety ────────────────────────────────────────────────────

export function resolveAgyUsageAccountScope(context: AgyUsageAccountContext = {}): ResolvedAgyAccountScope {
    const cleanEmail = typeof context.activeAccountEmail === 'string' ? context.activeAccountEmail.trim() : '';
    const cleanCliEmail = typeof context.cliAccountEmail === 'string' ? context.cliAccountEmail.trim() : '';
    if (context.accountVerified === false) {
        return {
            accountVerified: false,
            accountScope: 'unverified_cli',
            estimatorAccountKey: UNVERIFIED_CLI_ACCOUNT_KEY,
        };
    }
    if (context.accountVerified === true) {
        if (
            cleanCliEmail
            && cleanEmail
            && normalizeQuotaCapAccount(cleanCliEmail) !== normalizeQuotaCapAccount(cleanEmail)
        ) {
            return {
                accountVerified: false,
                accountScope: 'unverified_cli',
                estimatorAccountKey: UNVERIFIED_CLI_ACCOUNT_KEY,
            };
        }
        const targetEmail = cleanEmail || cleanCliEmail;
        return {
            accountVerified: true,
            accountScope: 'caller_verified',
            estimatorAccountKey: targetEmail ? normalizeQuotaCapAccount(targetEmail) : 'default',
        };
    }
    if (
        cleanCliEmail
        && cleanEmail
        && normalizeQuotaCapAccount(cleanCliEmail) === normalizeQuotaCapAccount(cleanEmail)
    ) {
        return {
            accountVerified: true,
            accountScope: context.knownAccountCount === 1 ? 'single_known_account' : 'caller_verified',
            estimatorAccountKey: normalizeQuotaCapAccount(cleanEmail),
        };
    }
    // Email-less CLI output MUST NOT auto-verify solely from `knownAccountCount === 1`,
    // because `agy` CLI may be authenticated to a different account than the App/IDE host.
    return {
        accountVerified: false,
        accountScope: 'unverified_cli',
        estimatorAccountKey: UNVERIFIED_CLI_ACCOUNT_KEY,
    };
}

function extractCliAccountEmail(raw: unknown): string | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const root = raw as Record<string, unknown>;
    const candidates: unknown[] = [
        root.email,
        root.account_email,
        root.accountEmail,
        (root.user as Record<string, unknown> | undefined)?.email,
        (root.account as Record<string, unknown> | undefined)?.email,
    ];
    if (root.command && typeof root.command === 'object') {
        const cmd = root.command as Record<string, unknown>;
        candidates.push(cmd.email, cmd.account_email, cmd.accountEmail);
        if (cmd.data && typeof cmd.data === 'object') {
            const data = cmd.data as Record<string, unknown>;
            candidates.push(
                data.email,
                data.account_email,
                data.accountEmail,
                (data.user as Record<string, unknown> | undefined)?.email,
                (data.account as Record<string, unknown> | undefined)?.email,
            );
        }
    }
    for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.includes('@') && candidate.trim()) {
            return candidate.trim();
        }
    }
    return null;
}

function isFiniteUnitFraction(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function hasValidQuotaSummaryWindowFraction(summary: UserQuotaSummary | null | undefined): boolean {
    if (!summary || !Array.isArray(summary.groups) || summary.groups.length === 0) {
        return false;
    }
    return summary.groups.some((group) =>
        isFiniteUnitFraction(group.fiveHour?.remainingFraction)
        || isFiniteUnitFraction(group.weekly?.remainingFraction),
    );
}

function cloneUserQuotaSummary(summary: UserQuotaSummary | null): UserQuotaSummary | null {
    if (!summary) {
        return null;
    }
    return {
        ...(summary.description !== undefined ? { description: summary.description } : {}),
        groups: summary.groups.map((group) => ({
            ...group,
            ...(group.fiveHour ? { fiveHour: { ...group.fiveHour } } : {}),
            ...(group.weekly ? { weekly: { ...group.weekly } } : {}),
            buckets: group.buckets.map((b) => ({ ...b })),
        })),
    };
}

// ─── One-Shot Safe Subprocess Execution ──────────────────────────────────────

// The CLI authenticates independently. Keep user config, proxies and CLI
// credentials, but never relay the host's live control channels to it.
function agyUsageChildEnv(parent: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    const child: NodeJS.ProcessEnv = Object.create(null);
    for (const key of Object.keys(parent)) {
        // Windows folds case. Also remove differently cased duplicates on POSIX.
        const name = key.toUpperCase().replace(/-/g, '_');
        if (
            /^(?:ANTIGRAVITY|AGY|CODEIUM)_(?:LS|LANGUAGE_SERVER|CSRF|SIDECAR)(?:_|$)/.test(name)
            || /^(?:X_)?(?:CODEIUM_)?CSRF_TOKEN$/.test(name)
            || /^(?:LS|LANGUAGE_SERVER|SIDECAR)_(?:\w+_)?(?:ADDRESS|PORT|URL|TOKEN)$/.test(name)
            || /^ANTIGRAVITY_(?:SERVER_URL|SERVER_PORT|SERVER_TOKEN|SESSION_TOKEN|HOST_TOKEN|CONVERSATION_ID)$/.test(name)
            || name === 'ANTIGRAVITY_STANDALONE_PAIRING_FILE'
            || name === 'AGY_BROWSER_ACTIVE_PORT_FILE'
        ) { continue; }
        child[key] = parent[key];
    }
    return child;
}

function runAgySubprocessOnce(params: {
    resolvedBinary: ResolvedAgyCliBinary;
    platform: NodeJS.Platform;
    env: NodeJS.ProcessEnv;
    timeoutMs: number;
    signal?: AbortSignal;
    execFileImpl: AgyExecFileLike;
}): Promise<{
    status: 'ok' | 'timeout' | 'nonzero_exit' | 'aborted' | 'spawn_error';
    stdout: string;
    stderr: string;
    errorMessage?: string;
}> {
    const { resolvedBinary, platform, timeoutMs, signal, execFileImpl } = params;

    if (signal?.aborted) {
        return Promise.resolve({
            status: 'aborted',
            stdout: '',
            stderr: '',
            errorMessage: 'Aborted before launching agy usage.',
        });
    }

    return new Promise((resolve) => {
        const callback = (err: ExecFileException | null, stdout: string, stderr: string) => {
            const safeStdout = typeof stdout === 'string' ? stdout : String(stdout ?? '');
            const safeStderr = typeof stderr === 'string' ? stderr : String(stderr ?? '');

            if (!err) {
                resolve({ status: 'ok', stdout: safeStdout, stderr: safeStderr });
                return;
            }

            if (signal?.aborted || err.name === 'AbortError' || (err as { code?: string }).code === 'ABORT_ERR') {
                resolve({
                    status: 'aborted',
                    stdout: safeStdout,
                    stderr: safeStderr,
                    errorMessage: 'agy usage invocation was aborted.',
                });
                return;
            }

            if (err.killed || (err as { signal?: string }).signal === 'SIGTERM' || /timed?\s*out|ETIMEDOUT/i.test(err.message || '')) {
                resolve({
                    status: 'timeout',
                    stdout: safeStdout,
                    stderr: safeStderr,
                    errorMessage: `agy usage timed out after ${timeoutMs}ms.`,
                });
                return;
            }

            if (typeof err.code === 'number') {
                resolve({
                    status: 'nonzero_exit',
                    stdout: safeStdout,
                    stderr: safeStderr,
                    errorMessage: redactCliDiagnosticText(safeStderr || err.message || `agy usage exited with code ${err.code}`),
                });
                return;
            }

            resolve({
                status: 'spawn_error',
                stdout: safeStdout,
                stderr: safeStderr,
                errorMessage: redactCliDiagnosticText(err.message || 'Failed to execute agy usage.'),
            });
        };

        const env = agyUsageChildEnv(params.env);
        if (platform === 'win32' && resolvedBinary.isWindowsCmdShim) {
            if (!isSafeAgyBinaryPath(resolvedBinary.binaryPath, 'win32')) {
                resolve({
                    status: 'spawn_error',
                    stdout: '',
                    stderr: '',
                    errorMessage: 'Rejected unsafe Windows .cmd path.',
                });
                return;
            }
            const comSpec = resolveWindowsComSpec(env);
            const quotedCommand = `""${resolvedBinary.binaryPath}" usage --json"`;
            execFileImpl(
                comSpec,
                ['/d', '/s', '/c', quotedCommand],
                {
                    timeout: timeoutMs,
                    maxBuffer: AGY_USAGE_MAX_BUFFER_BYTES,
                    windowsHide: true,
                    windowsVerbatimArguments: true,
                    env,
                    ...(signal ? { signal } : {}),
                },
                callback,
            );
            return;
        }

        execFileImpl(
            resolvedBinary.binaryPath,
            ['usage', '--json'],
            {
                timeout: timeoutMs,
                maxBuffer: AGY_USAGE_MAX_BUFFER_BYTES,
                windowsHide: true,
                env,
                ...(signal ? { signal } : {}),
            },
            callback,
        );
    });
}

interface InternalAgyRunOutcome {
    sharedUnattributed?: boolean;
    ok: boolean;
    status: AgyUsageStatusCode;
    summary: UserQuotaSummary | null;
    binaryPath: string | null;
    durationMs: number;
    completedAtMs: number;
    cachedFromAtMs: number | null;
    cliAccountEmail: string | null;
    errorMessage?: string;
}

const processAgyFlights = new LocalPollFlights<InternalAgyRunOutcome>();
const connectionIds = new WeakMap<LSInfo, number>();
let nextConnectionId = 0;
function cliBackendKey(ls?: LSInfo | null): string {
    if (!ls) { return ''; }
    if (!connectionIds.has(ls)) { connectionIds.set(ls, ++nextConnectionId); }
    return `:backend:${connectionIds.get(ls)}`;
}

function projectAgy(outcome: InternalAgyRunOutcome, email: string, context: string) {
    if (!outcome.ok || !outcome.summary || outcome.summary.groups.length > 16) { return null; }
    const groups: Array<[string, Array<['5h' | 'weekly', number | null, number | null]>]> = [];
    for (const group of outcome.summary.groups) {
        if ((group.pool !== 'gemini' && group.pool !== 'premium') || group.buckets.length > 32) { continue; }
        const buckets: Array<['5h' | 'weekly', number | null, number | null]> = [];
        for (const bucket of group.buckets) {
            if (bucket.window !== '5h' && bucket.window !== 'weekly') { continue; }
            buckets.push([bucket.window, bucket.remainingFraction, bucket.resetAt]);
        }
        if (buckets.length > 0) {
            groups.push([group.pool, buckets.slice(0, 16)]);
        }
    }
    if (groups.length === 0) { return null; }
    return { context, at: outcome.completedAtMs, groups, email: outcome.cliAccountEmail ?
        (normalizeScopeEmail(outcome.cliAccountEmail) === email ? 'matches' : 'different') : 'absent' };
}

function reuseAgy(raw: unknown, email: string, context: string): InternalAgyRunOutcome {
    const record = raw as ReturnType<typeof projectAgy>;
    if (!record || typeof record !== 'object') { throw new PollLeaseDeferred(); }
    if (record.context !== context) { throw new PollLeaseFallbackNeeded('agy profile context mismatch'); }
    if (!Number.isSafeInteger(record.at) || !Array.isArray(record.groups)
        || !['matches', 'absent'].includes(record.email) || record.groups.length > 16) { throw new PollLeaseDeferred(); }
    const groups: UserQuotaSummary['groups'] = [];
    for (const [pool, rows] of record.groups) {
        if ((pool !== 'gemini' && pool !== 'premium') || !Array.isArray(rows) || rows.length > 16) { throw new PollLeaseDeferred(); }
        const buckets = rows.map(([window, fraction, reset]) => {
            if ((window !== '5h' && window !== 'weekly') || (fraction !== null && !(typeof fraction === 'number' && fraction >= 0 && fraction <= 1))
                || (reset !== null && !(typeof reset === 'number' && Number.isSafeInteger(reset) && reset > 0 && reset <= 8.64e15))) { throw new PollLeaseDeferred(); }
            return { bucketId: `${pool === 'gemini' ? 'gemini' : '3p'}-${window}`, displayName: window, window,
                remainingFraction: fraction, resetAt: reset, resetTime: reset === null ? null : new Date(reset).toISOString() };
        });
        const windowFor = (name: string) => buckets.find(bucket => bucket.window === name && bucket.remainingFraction !== null) ?? buckets.find(bucket => bucket.window === name);
        groups.push({ pool, displayName: pool === 'gemini' ? 'Gemini Models' : 'Claude and GPT models', buckets, fiveHour: windowFor('5h'), weekly: windowFor('weekly') });
    }
    return { ok: true, status: 'ok', summary: { groups }, binaryPath: null, durationMs: 0, completedAtMs: record.at, cachedFromAtMs: record.at,
        cliAccountEmail: record.email === 'matches' ? email : null, sharedUnattributed: record.email === 'absent' };
}

async function executeAgyUsageCore(options: AgyUsageRunOptions = {}): Promise<InternalAgyRunOutcome> {
    const platform = options.platform ?? process.platform;
    const env = options.env ?? process.env;
    const timeoutMs = typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
        ? Math.max(1, Math.round(options.timeoutMs))
        : DEFAULT_AGY_USAGE_TIMEOUT_MS;
    const startedAtMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs)
        ? Math.round(options.nowMs)
        : Date.now();

    const resolvedBinary = resolveAgyCliBinary(options);
    if (!resolvedBinary) {
        return {
            ok: false,
            status: 'binary_not_found',
            summary: null,
            binaryPath: null,
            durationMs: 0,
            completedAtMs: startedAtMs,
            cachedFromAtMs: null,
            cliAccountEmail: null,
            errorMessage: 'agy CLI executable was not found.',
        };
    }

    const execImpl: AgyExecFileLike = options.execFileImpl ?? ((file, args, opts, cb) => {
        execFile(file, [...args], opts, (err, stdout, stderr) => {
            cb(err, String(stdout ?? ''), String(stderr ?? ''));
        });
    });

    const realStart = Date.now();
    const procRes = await runAgySubprocessOnce({
        resolvedBinary,
        platform,
        env,
        timeoutMs,
        signal: options.signal,
        execFileImpl: execImpl,
    }).catch(() => ({
        // execFile can reject before its callback runs. Its exception may include the environment.
        status: 'spawn_error' as const, stdout: '', stderr: '', errorMessage: 'Failed to execute agy usage.',
    }));
    const elapsedMs = Math.max(0, Date.now() - realStart);
    const completedAtMs = startedAtMs + elapsedMs;

    if (procRes.status !== 'ok') {
        return {
            ok: false,
            status: procRes.status,
            summary: null,
            binaryPath: resolvedBinary.binaryPath,
            durationMs: elapsedMs,
            completedAtMs,
            cachedFromAtMs: null,
            cliAccountEmail: null,
            ...(procRes.errorMessage ? { errorMessage: procRes.errorMessage } : {}),
        };
    }

    let parsedJson: unknown;
    try {
        parsedJson = JSON.parse(procRes.stdout);
    } catch {
        return {
            ok: false,
            status: 'invalid_json',
            summary: null,
            binaryPath: resolvedBinary.binaryPath,
            durationMs: elapsedMs,
            completedAtMs,
            cachedFromAtMs: null,
            cliAccountEmail: null,
            errorMessage: 'agy usage output was not valid JSON.',
        };
    }

    const cliAccountEmail = extractCliAccountEmail(parsedJson);
    const summary = parseUserQuotaSummary(parsedJson);
    if (!summary || !hasValidQuotaSummaryWindowFraction(summary)) {
        return {
            ok: false,
            status: 'unrecognized_schema',
            summary: null,
            binaryPath: resolvedBinary.binaryPath,
            durationMs: elapsedMs,
            completedAtMs,
            cachedFromAtMs: null,
            cliAccountEmail,
            errorMessage: 'agy usage JSON did not contain recognizable quota groups.',
        };
    }

    return {
        ok: true,
        status: 'ok',
        summary,
        binaryPath: resolvedBinary.binaryPath,
        durationMs: elapsedMs,
        completedAtMs,
        cachedFromAtMs: completedAtMs,
        cliAccountEmail,
    };
}

function buildCallerScopedRunResult(
    outcome: InternalAgyRunOutcome,
    trigger: AgyUsageTrigger,
    options: AgyUsageAccountContext,
    cooldownRemainingMs = 0,
): AgyUsageRunResult {
    const scope = resolveAgyUsageAccountScope({
        ...options,
        ...(outcome.sharedUnattributed ? { accountVerified: false } : {}),
        cliAccountEmail: outcome.cliAccountEmail ?? options.cliAccountEmail,
    });
    return {
        ok: outcome.ok,
        status: outcome.status,
        trigger,
        summary: cloneUserQuotaSummary(outcome.summary),
        binaryPath: outcome.binaryPath,
        durationMs: outcome.durationMs,
        completedAtMs: outcome.completedAtMs,
        cooldownRemainingMs,
        cachedFromAtMs: outcome.cachedFromAtMs,
        ...scope,
        ...(outcome.errorMessage ? { errorMessage: outcome.errorMessage } : {}),
    };
}

/**
 * Stateless single execution of `agy usage --json` (use `createAgyUsageCliRunner` for
 * stateful single-flight deduplication and 5m / 10s cooldown enforcement).
 */
export async function runAgyUsageOnce(options: AgyUsageRunOptions = {}): Promise<AgyUsageRunResult> {
    const trigger: AgyUsageTrigger = options.trigger === 'manual' ? 'manual' : 'auto_fallback';
    const outcome = await executeAgyUsageCore(options);
    return buildCallerScopedRunResult(outcome, trigger, options);
}

// ─── Stateful Single-Flight Runner with Cooldowns ────────────────────────────

const AUTH_ENV_SCOPE_KEYS = [
    'AGY_ACCOUNT',
    'AGY_CONFIG_DIR',
    'AGY_HOME',
    'ANTIGRAVITY_CONFIG_DIR',
    'ANTIGRAVITY_HOME',
    'GEMINI_CONFIG_DIR',
    'HOME',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'XDG_CONFIG_HOME',
    'PATH',
] as const;

let nextExecImplId = 1;
const execImplIds = new WeakMap<AgyExecFileLike, number>();

function getExecImplIdentity(fn: AgyExecFileLike | undefined): number {
    if (!fn) { return 0; }
    let id = execImplIds.get(fn);
    if (id === undefined) {
        id = nextExecImplId++;
        execImplIds.set(fn, id);
    }
    return id;
}

function normalizeScopeEmail(raw: string | null | undefined): string {
    return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function buildSingleFlightContextKey(options: AgyUsageRunOptions): string {
    const platform = options.platform ?? process.platform;
    const env = options.env ?? process.env;
    const resolvedBinary = resolveAgyCliBinary(options);
    const binId = resolvedBinary?.binaryPath ?? (options.explicitBinaryPath ? options.explicitBinaryPath.trim() : '');
    const homeId = options.homedir ? options.homedir.trim() : '';
    const envParts: string[] = [];
    for (const k of AUTH_ENV_SCOPE_KEYS) {
        const val = env?.[k];
        if (typeof val === 'string' && val.length > 0) {
            envParts.push(`${k}=${val}`);
        }
    }
    const execId = getExecImplIdentity(options.execFileImpl);
    return JSON.stringify([platform, binId, homeId, execId, envParts]);
}

interface ActiveAgyFlightEntry {
    promise: Promise<InternalAgyRunOutcome>;
    launchEmail: string;
    launchAccountVerified: boolean;
}

// Preserve wall timestamps for display. A wall clock correction cannot add
// time to an existing cooldown or revive it once monotonic time has elapsed.
interface CooldownStamp { at: number; tick: number }
interface ContextCooldownRecord {
    auto?: CooldownStamp;
    manual?: CooldownStamp;
    success?: CooldownStamp;
}

function remainingMs(duration: number, now: number, stamp?: CooldownStamp): number {
    if (!stamp) { return 0; }
    const elapsed = Math.max(now - stamp.at, Math.floor(performance.now() - stamp.tick), 0);
    return Math.max(0, duration - elapsed);
}

function autoRemainingMs(duration: number, now: number, record: ContextCooldownRecord): number {
    return Math.max(remainingMs(duration, now, record.auto), remainingMs(duration, now, record.success));
}

/** A second caller can abandon its wait without touching the owner's process. */
async function waitForUsage(pending: Promise<InternalAgyRunOutcome>, signal: AbortSignal) {
    if (signal.aborted) { return null; }
    let cancel!: () => void;
    const aborted = new Promise<null>(resolve => { cancel = () => resolve(null); });
    signal.addEventListener('abort', cancel, { once: true });
    try {
        return await Promise.race([pending, aborted]);
    } finally {
        signal.removeEventListener('abort', cancel);
    }
}

export class AgyUsageCliRunner {
    private readonly baseConfig: AgyUsageRunnerConfig;
    private readonly inFlightByContext = new Map<string, ActiveAgyFlightEntry>();
    private readonly cooldownByContext = new Map<string, ContextCooldownRecord>();
    private readonly latest: ContextCooldownRecord = {};
    private lastSuccessSummary: UserQuotaSummary | null = null;
    private lastSuccessCliEmail: string | null = null;
    private lastSuccessContextKey: string | null = null;
    private lastSuccessEmail: string | null = null;
    private lastSuccessAccountVerified = false;
    private lastSuccessUnattributed = false;
    private lastStatus: AgyUsageStatusCode | null = null;
    private lastErrorMessage: string | undefined;
    private lastBinaryPath: string | null = null;

    constructor(config: AgyUsageRunnerConfig = {}) {
        this.baseConfig = { ...config };
    }

    isRunning(): boolean {
        return this.inFlightByContext.size > 0;
    }

    getStatus(nowMs?: number): AgyUsageRunnerStatus {
        const now = typeof nowMs === 'number' && Number.isFinite(nowMs)
            ? Math.round(nowMs)
            : (this.baseConfig.now ? this.baseConfig.now() : Date.now());
        return {
            inFlight: this.inFlightByContext.size > 0,
            lastSuccessAtMs: this.latest.success?.at ?? null,
            lastAutoAttemptAtMs: this.latest.auto?.at ?? null,
            lastManualAttemptAtMs: this.latest.manual?.at ?? null,
            autoCooldownRemainingMs: autoRemainingMs(this.resolveAutoCooldownMs(), now, this.latest),
            manualCooldownRemainingMs: remainingMs(this.resolveManualCooldownMs(), now, this.latest.manual),
            lastStatus: this.lastStatus,
            ...(this.lastErrorMessage ? { lastErrorMessage: this.lastErrorMessage } : {}),
            lastBinaryPath: this.lastBinaryPath,
        };
    }

    async run(options: AgyUsageRunOptions = {}): Promise<AgyUsageRunResult> {
        const trigger: AgyUsageTrigger = options.trigger === 'manual' ? 'manual' : 'auto_fallback';
        const nowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs)
            ? Math.round(options.nowMs)
            : (this.baseConfig.now ? this.baseConfig.now() : Date.now());

        const cancelled = () => buildCallerScopedRunResult({
            ok: false, status: 'aborted', summary: null, binaryPath: null, durationMs: 0,
            completedAtMs: nowMs, cachedFromAtMs: null, cliAccountEmail: null,
            errorMessage: 'Aborted agy usage request.',
        }, trigger, options);
        if (options.signal?.aborted) { return cancelled(); }

        const mergedOptions: AgyUsageRunOptions = {
            ...this.baseConfig,
            ...options,
            trigger,
            nowMs,
            timeoutMs: options.timeoutMs ?? this.baseConfig.timeoutMs ?? DEFAULT_AGY_USAGE_TIMEOUT_MS,
            execFileImpl: options.execFileImpl ?? this.baseConfig.execFileImpl,
        };
        const backend = options.pollBackend === undefined ? pollBackendForSignal(options.signal) : options.pollBackend;
        const callerEmail = normalizeScopeEmail(options.activeAccountEmail);
        const scope = verifiedPollScope(backend, callerEmail);
        const contextKey = buildSingleFlightContextKey(mergedOptions) + cliBackendKey(backend) + (sharedBackendFingerprint(scope?.identity ?? null) ?? '');

        // Single-flight deduplication scoped by `(platform, resolvedBinaryPath, homedir, authEnv)` (#39.23a):
        // never re-attest caller-supplied `accountVerified: true` across distinct account contexts when CLI omits email.
        const existingFlight = this.inFlightByContext.get(contextKey);
        if (existingFlight) {
            const sharedOutcome = options.signal
                ? await waitForUsage(existingFlight.promise, options.signal)
                : await existingFlight.promise;
            if (!sharedOutcome || options.signal?.aborted) { return cancelled(); }
            const conflictingLaunchAccount = Boolean(
                existingFlight.launchEmail && callerEmail && callerEmail !== existingFlight.launchEmail,
            );
            const joinedAccountVerified: boolean | undefined = conflictingLaunchAccount
                ? false
                : (options.accountVerified === true
                    && ((existingFlight.launchEmail && existingFlight.launchEmail === callerEmail)
                        || (!existingFlight.launchEmail && !callerEmail && existingFlight.launchAccountVerified))
                    ? true
                    : undefined);
            const postJoinCooldown = this.cooldownByContext.get(contextKey);
            const joinedCooldownMs = trigger === 'manual'
                ? remainingMs(this.resolveManualCooldownMs(), sharedOutcome.completedAtMs, postJoinCooldown?.manual)
                : 0;
            return buildCallerScopedRunResult(
                sharedOutcome,
                trigger,
                {
                    ...options,
                    accountVerified: joinedAccountVerified,
                },
                joinedCooldownMs,
            );
        }

        // Cooldown enforcement before spawning `agy` (scoped per contextKey so distinct auth/binary contexts never block each other)
        const ctxCooldown = this.cooldownByContext.get(contextKey) ?? {};
        const manualCooldownMs = this.resolveManualCooldownMs();
        const activeCooldownRemaining = trigger === 'manual'
            ? remainingMs(manualCooldownMs, nowMs, ctxCooldown.manual)
            : autoRemainingMs(this.resolveAutoCooldownMs(), nowMs, ctxCooldown);

        if (activeCooldownRemaining > 0) {
            this.lastStatus = 'cooldown';
            const canReuseCachedSummary = this.lastSuccessContextKey === contextKey;
            const conflictingCachedAccount = Boolean(
                this.lastSuccessEmail && callerEmail && callerEmail !== this.lastSuccessEmail,
            );
            const cachedAccountVerified: boolean | undefined = conflictingCachedAccount || (canReuseCachedSummary && this.lastSuccessUnattributed)
                ? false
                : (options.accountVerified === true
                    && canReuseCachedSummary
                    && ((this.lastSuccessEmail && this.lastSuccessEmail === callerEmail)
                        || (!this.lastSuccessEmail && !callerEmail && this.lastSuccessAccountVerified))
                    ? true
                    : undefined);
            const scope = resolveAgyUsageAccountScope({
                ...options,
                accountVerified: cachedAccountVerified,
                cliAccountEmail: canReuseCachedSummary
                    ? (this.lastSuccessCliEmail ?? options.cliAccountEmail)
                    : options.cliAccountEmail,
            });
            return {
                ok: false,
                status: 'cooldown',
                trigger,
                summary: canReuseCachedSummary ? cloneUserQuotaSummary(this.lastSuccessSummary) : null,
                binaryPath: this.lastBinaryPath,
                durationMs: 0,
                completedAtMs: nowMs,
                cooldownRemainingMs: activeCooldownRemaining,
                cachedFromAtMs: canReuseCachedSummary ? this.latest.success?.at ?? null : null,
                ...scope,
            };
        }

        const kind = trigger === 'manual' ? 'manual' : 'auto';
        const attempt = { at: nowMs, tick: performance.now() };
        this.latest[kind] = ctxCooldown[kind] = attempt;
        this.cooldownByContext.set(contextKey, ctxCooldown);

        const runPromise = processAgyFlights.run(JSON.stringify([contextKey, callerEmail]), options.signal, async signal => {
            const work = () => executeAgyUsageCore({ ...mergedOptions, signal });
            if (!scope) { return work(); }
            const env = mergedOptions.env ?? process.env;
            const profile = pollDigest(JSON.stringify([resolveAgyCliBinary(mergedOptions)?.binaryPath, ...AUTH_ENV_SCOPE_KEYS.filter(key => key !== 'PATH').map(key => env[key])]));
            try {
                return await withPollLease({ ...scope, method: 'agyUsage', signal, work, project: outcome => projectAgy(outcome, callerEmail, profile),
                    reuse: raw => reuseAgy(raw, callerEmail, profile) });
            } catch (error) {
                if (signal.aborted) { throw error; }
                return { ok: false, status: 'cooldown' as const, summary: null, binaryPath: null, durationMs: 0, completedAtMs: nowMs,
                    cachedFromAtMs: null, cliAccountEmail: null, errorMessage: 'Shared CLI poll deferred' };
            }
        }).finally(() => {
            this.inFlightByContext.delete(contextKey);
        });
        this.inFlightByContext.set(contextKey, {
            promise: runPromise,
            launchEmail: callerEmail,
            launchAccountVerified: options.accountVerified === true,
        });

        const outcome = await runPromise;
        this.lastStatus = outcome.status;
        this.lastErrorMessage = outcome.errorMessage;
        if (outcome.binaryPath) {
            this.lastBinaryPath = outcome.binaryPath;
        }
        if (outcome.ok && outcome.summary) {
            this.latest.success = { at: outcome.completedAtMs, tick: performance.now() };
            this.lastSuccessSummary = cloneUserQuotaSummary(outcome.summary);
            this.lastSuccessCliEmail = outcome.cliAccountEmail;
            this.lastSuccessContextKey = contextKey;
            this.lastSuccessEmail = callerEmail || null;
            this.lastSuccessAccountVerified = options.accountVerified === true;
            this.lastSuccessUnattributed = outcome.sharedUnattributed === true;
            const latestCtx = this.cooldownByContext.get(contextKey);
            if (latestCtx) {
                latestCtx.success = this.latest.success;
            }
        }
        const freshCooldownRemainingMs = trigger === 'manual'
            ? remainingMs(manualCooldownMs, outcome.completedAtMs, attempt)
            : 0;
        return buildCallerScopedRunResult(outcome, trigger, options, freshCooldownRemainingMs);
    }

    resetCooldowns(): void {
        delete this.latest.auto;
        delete this.latest.manual;
        this.cooldownByContext.clear();
    }

    private resolveAutoCooldownMs(): number {
        const raw = this.baseConfig.autoCooldownMs;
        return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
            ? Math.round(raw)
            : AGY_USAGE_AUTO_COOLDOWN_MS;
    }

    private resolveManualCooldownMs(): number {
        const raw = this.baseConfig.manualCooldownMs;
        return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
            ? Math.round(raw)
            : AGY_USAGE_MANUAL_COOLDOWN_MS;
    }
}

export function createAgyUsageCliRunner(config: AgyUsageRunnerConfig = {}): AgyUsageCliRunner {
    return new AgyUsageCliRunner(config);
}

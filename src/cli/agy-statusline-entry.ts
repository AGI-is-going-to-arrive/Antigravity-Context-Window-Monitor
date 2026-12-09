/**
 * Opt-In Read-Only Antigravity CLI (`agy`) Status Line Formatter (§5.2 #7).
 *
 * Bundled via `scripts/build-bundles.mjs` into zero-dependency standalone ESM
 * `app-plugin/bin/agy-statusline.mjs` (`chmod 0o755`).
 *
 * Design & Safety Guarantees:
 * - Strictly read-only: parses ONLY the official `agy` statusLine JSON payload
 *   piped on stdin. NEVER reads unrelated cached App conversations or mutates disk.
 * - Privacy by default: NEVER emits `email` or `transcript_path` from stdin.
 * - Bounded stdin reader: enforces a hard 64 KB byte cap and 1500 ms timeout so
 *   broken, oversized, or hanging stdin NEVER stalls the `agy` CLI prompt.
 * - Terminal injection defense: strips ALL newlines, CR, ANSI SGR/CSI, OSC, DCS,
 *   APC, C0/C1 control characters, Unicode line separators, and bidi overrides
 *   from every untrusted string field (titles, models, workspaces, agents, etc.).
 * - Single-source metrics: uses `src/core/context-display.ts` for context usage
 *   percentage & health classification and `src/core/currency.ts` for 10-currency
 *   cost formatting (`USD/CNY/EUR/JPY/GBP/KRW/HKD/TWD/CAD/AUD`).
 * - Explicit unavailable markers (`—`): whenever context or cost measurements are
 *   absent/unknown, emits explicit `—` — NEVER fabricates `0%` or `$0.00`.
 * - Terminal hygiene: supports redirected (non-TTY) stdout, `NO_COLOR=1`,
 *   `TERM=dumb`, graceful `EPIPE` exit (`0`), and emits strictly ONE clean line.
 */

import { realpathSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
    buildPublishedMonitorObservation,
    formatObservationPrimaryPct,
    type ContextDisplayBasis,
    type ContextHealthStatus,
    type PublishedMonitorObservation,
} from '../core/context-display';
import {
    CURRENCY_CODES,
    formatCurrencyAmount,
    isValidCustomFxRate,
    normalizeCurrencyCode,
    type CurrencyCode,
    type CurrencyConfig,
} from '../core/currency';
import { FALLBACK_APP_VERSION, resolveRuntimeVersion } from '../core/version';

declare const __ACM_IMPORT_META_URL__: string | undefined;
declare const __ACM_IMPORT_META_MAIN__: boolean | undefined;

export const MAX_STDIN_BYTES = 64 * 1024;
export const DEFAULT_STDIN_TIMEOUT_MS = 1500;
export const UNAVAILABLE_MARKER = '—';

// ─── Official `agy` CLI statusLine Payload Schema (v1.4.5+ / v1.5.x) ─────────

export interface AgyStatusLineModel {
    id?: string | null;
    display_name?: string | null;
    effort?: string | null;
}

export interface AgyStatusLineWorkspace {
    current_dir?: string | null;
    project_dir?: string | null;
}

export interface AgyStatusLineCurrentUsage {
    input_tokens?: number | null;
    output_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
    cache_read_input_tokens?: number | null;
}

export type CliQuotaMode = 'left' | 'used';
export type CliQuotaModeInput = 'left' | 'used' | 'remaining';
export type CliStatusLineLang = 'en' | 'zh';

export interface AgyStatusLineContextWindow {
    total_input_tokens?: number | null;
    total_output_tokens?: number | null;
    context_window_size?: number | null;
    compaction_limit?: number | null;
    used_tokens?: number | null;
    used_percentage?: number | null;
    remaining_percentage?: number | null;
    cache_hit_pct?: number | null;
    cache_reuse_pct?: number | null;
    cache_hit_rate?: number | null;
    current_usage?: AgyStatusLineCurrentUsage | null;
}

export interface AgyStatusLineQuotaBucket {
    remaining_fraction?: number | null;
    remaining_amount?: number | null;
    quota_remaining_usd?: number | null;
    remaining_usd?: number | null;
    quota_cap_usd?: number | null;
    implied_cap_usd?: number | null;
    cap_usd?: number | null;
    reset_time?: string | null;
    reset_in_seconds?: number | null;
    disabled?: boolean | null;
}

export interface AgyStatusLineSubagent {
    name?: string | null;
    role?: string | null;
    status?: string | null;
}

export interface AgyStatusLineCost {
    total_usd?: number | null;
    subagent_usd?: number | null;
    estimated?: boolean | null;
}

export interface AgyStatusLinePayload {
    privacy_masked?: boolean;
    show_cache?: boolean;
    quota_mode?: CliQuotaModeInput | string | null;
    lang?: CliStatusLineLang | 'zh-CN' | string | null;
    currency?: CurrencyCode | string | null;
    basis?: ContextDisplayBasis | string | null;
    show_quota_value?: boolean;
    show_title?: boolean;
    cache_hit_pct?: number | null;
    cache_reuse_pct?: number | null;
    cache_hit_rate?: number | null;
    cache_reuse_rate?: number | null;
    cwd?: string | null;
    session_id?: string | null;
    conversation_id?: string | null;
    conversation_title?: string | null;
    transcript_path?: string | null;
    model?: AgyStatusLineModel | null;
    workspace?: AgyStatusLineWorkspace | null;
    version?: string | null;
    context_window?: AgyStatusLineContextWindow | null;
    exceeds_200k_tokens?: boolean | null;
    agent?: { name?: string | null } | null;
    product?: string | null;
    quota?: Record<string, AgyStatusLineQuotaBucket | null | undefined> | null;
    quota_pct?: number | null;
    quota_remaining_fraction?: number | null;
    quota_remaining_usd?: number | null;
    quota_cap_usd?: number | null;
    implied_cap_usd?: number | null;
    agent_state?: string | null;
    vcs?: { type?: string | null } | null;
    cycle_mode?: string | null;
    sandbox?: { enabled?: boolean | null } | null;
    subagents?: AgyStatusLineSubagent[] | null;
    artifact_count?: number | null;
    plan_tier?: string | null;
    email?: string | null;
    pending_input_count?: number | null;
    tool_confirmation_pending?: boolean | null;
    task_count?: number | null;
    terminal_width?: number | null;
    vim?: { mode?: string | null } | null;
    cost?: AgyStatusLineCost | null;
}

export interface StatusLineCliOptions {
    privacyMask?: boolean;
    privacyMaskExplicit?: boolean;
    currency?: CurrencyCode;
    currencyExplicit?: boolean;
    customFxRate?: number | null;
    basis: ContextDisplayBasis;
    basisExplicit?: boolean;
    noColor: boolean;
    forceColor: boolean;
    maxWidth?: number;
    maxStdinBytes: number;
    timeoutMs: number;
    showTitle: boolean;
    showTitleExplicit?: boolean;
    showQuotaValue: boolean;
    showQuotaValueExplicit?: boolean;
    showCache: boolean;
    showCacheExplicit?: boolean;
    quotaMode: CliQuotaMode;
    quotaModeExplicit?: boolean;
    lang: CliStatusLineLang;
    langExplicit?: boolean;
    help: boolean;
    version: boolean;
}

export interface StatusLineFormatOptions {
    privacyMask?: boolean;
    currency?: CurrencyCode | CurrencyConfig;
    basis?: ContextDisplayBasis;
    color?: boolean;
    noColor?: boolean;
    maxWidth?: number;
    showTitle?: boolean;
    showQuotaValue?: boolean;
    showCache?: boolean;
    quotaMode?: CliQuotaModeInput;
    lang?: CliStatusLineLang | 'zh-CN' | string;
    truncatedInput?: boolean;
}

export interface BoundedStdinResult {
    text: string;
    bytesRead: number;
    truncated: boolean;
    timedOut: boolean;
}

// ─── Direct-Execution Guard (File & Stdin Safe) ──────────────────────────────

function getEntryMetaUrl(): string {
    try {
        if (typeof __ACM_IMPORT_META_URL__ === 'string') {
            return __ACM_IMPORT_META_URL__;
        }
    } catch {
        // Unbundled CJS/Vitest runtime
    }
    if (typeof __filename === 'string' && __filename) {
        return pathToFileURL(__filename).href;
    }
    return '';
}

function getEntryMetaMain(): boolean | undefined {
    try {
        if (typeof __ACM_IMPORT_META_MAIN__ === 'boolean') {
            return __ACM_IMPORT_META_MAIN__;
        }
    } catch {
        // Unbundled runtime
    }
    return undefined;
}

export function isDirectExecution(
    argv: readonly string[] = process.argv,
    metaUrl: string = getEntryMetaUrl(),
    metaMain: boolean | undefined = getEntryMetaMain(),
): boolean {
    if (metaMain === true) {
        return true;
    }
    const entryArg = argv[1];
    const isEvalMeta = typeof metaUrl === 'string' && /\/\[eval\d*\]$/i.test(metaUrl);
    if (isEvalMeta && (!entryArg || entryArg === '-')) {
        return true;
    }
    if (!entryArg || entryArg === '-') {
        return false;
    }
    let metaPath: string;
    try {
        metaPath = fileURLToPath(metaUrl);
    } catch {
        return false;
    }
    const resolvedArg = resolve(entryArg);
    if (resolvedArg === metaPath) {
        return true;
    }
    try {
        return realpathSync(resolvedArg) === realpathSync(metaPath);
    } catch {
        return false;
    }
}

// ─── Terminal Control / OSC-8 / Escape Sequence Sanitizer & 2-Col Width ──────

// Strips OSC-8 hyperlinks (`\x1b]8;params;uri\x07` and `\x1b]8;params;uri\x1b\\`, keeping ONLY
// the visible link label text between open/close wrappers with 0 wrapper width), other OSC,
// DCS/SOS/PM/APC, 7-bit/8-bit CSI, 2-byte ESC sequences, C0/DEL/C1 controls, Unicode line
// separators, and bidi override controls (`CC-45`, `XP-22`).
const OSC_8_RE = /(?:\x1b\]|\x9d)8;[^\x07\x9c]*?(?:\x07|\x1b\\|\x9c)/g;
const OSC_RE = /(?:\x1b\]|\x9d)[^\x07\x1b\x9c]*(?:\x07|\x1b\\|\x9c|$)/g;
const DCS_APC_RE = /(?:\x1b[PX^_]|[\x90\x98\x9e\x9f])[\s\S]*?(?:\x1b\\|\x9c|\x07|$)/g;
const CSI_RE = /(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]?/g;
const SGR_TOKEN_RE = /\x1b\[([0-9;]*)m/g;
const ESC_TWO_BYTE_RE = /\x1b[@-Z\\-_]/g;
const CONTROL_AND_BIDI_RE = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const zeroWidthCluster = /^[\p{Mark}\p{Cf}\u200D\uFE00-\uFE0F]+$/u;
const regionalIndicatorPair = /\p{Regional_Indicator}{2}/u;
const keycapSequence = /[0-9#*]\uFE0F?\u20E3/u;
const emojiOrVs16Cluster = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F]/u;
const wideEastAsian = /[\u1100-\u115F\u2329-\u232A\u2630-\u2637\u268A-\u268F\u2E80-\u2E99\u2E9B-\u2EF3\u2F00-\u2FD5\u2FF0-\u303E\u3041-\u3096\u3099-\u30FF\u3105-\u312F\u3131-\u318E\u3190-\u31E5\u31EF-\u321E\u3220-\u3247\u3250-\uA48C\uA490-\uA4C6\uA960-\uA97C\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE52\uFE54-\uFE66\uFE68-\uFE6B\uFF01-\uFF60\uFFE0-\uFFE6\u{16FE0}-\u{16FE4}\u{16FF0}-\u{16FF6}\u{17000}-\u{18CD5}\u{18CFF}-\u{18D1E}\u{18D80}-\u{18DF2}\u{1AFF0}-\u{1AFF3}\u{1AFF5}-\u{1AFFB}\u{1AFFD}-\u{1AFFE}\u{1B000}-\u{1B122}\u{1B132}\u{1B150}-\u{1B152}\u{1B155}\u{1B164}-\u{1B167}\u{1B170}-\u{1B2FB}\u{1D300}-\u{1D356}\u{1D360}-\u{1D376}\u{1F200}-\u{1F202}\u{1F210}-\u{1F23B}\u{1F240}-\u{1F248}\u{1F250}-\u{1F251}\u{1F260}-\u{1F265}\u{20000}-\u{2FFFD}\u{30000}-\u{3FFFD}]/u;

/** Strip ANSI CSI, OSC-8 hyperlink wrappers (preserving visible link labels), DCS/APC, and 2-byte ESC codes. */
export function stripTerminalEscapes(text: string): string {
    if (!text) { return ''; }
    return text
        .replace(OSC_8_RE, '')
        .replace(OSC_RE, '')
        .replace(DCS_APC_RE, '')
        .replace(CSI_RE, '')
        .replace(ESC_TWO_BYTE_RE, '');
}

function clusterColumns(cluster: string): number {
    if (!cluster || zeroWidthCluster.test(cluster)) { return 0; }
    if (
        wideEastAsian.test(cluster)
        || regionalIndicatorPair.test(cluster)
        || keycapSequence.test(cluster)
        || emojiOrVs16Cluster.test(cluster)
    ) {
        return 2;
    }
    return 1;
}

/** Measure visible terminal display columns after stripping ANSI CSI and OSC-8 hyperlink wrappers. */
export function measureTerminalDisplayWidth(line: string): number {
    if (!line) { return 0; }
    let columns = 0;
    for (const { segment } of graphemes.segment(stripTerminalEscapes(line))) {
        columns += clusterColumns(segment);
    }
    return columns;
}

function visibleLen(line: string): number {
    return measureTerminalDisplayWidth(line);
}

function clipPlainText(text: string, limit: number): string {
    if (limit <= 0) { return ''; }
    let columns = 0;
    let prefixEnd = 0;
    for (const { segment, index } of graphemes.segment(text)) {
        columns += clusterColumns(segment);
        if (columns > limit) { return `${text.slice(0, prefixEnd).trimEnd()}…`; }
        if (columns <= limit - 1) { prefixEnd = index + segment.length; }
    }
    return text;
}

/**
 * Clamp a styled (or plain) status line to `limit` visible terminal columns, stripping any OSC-8
 * wrappers before measuring and re-emitting `\x1b[0m` whenever truncation cuts inside an active SGR span.
 */
function clipStyledTerminalLine(line: string, limit: number, color: boolean): string {
    if (limit <= 0) { return ''; }
    const withoutOsc = line
        .replace(OSC_8_RE, '')
        .replace(OSC_RE, '')
        .replace(DCS_APC_RE, '');
    if (!color) {
        return clipPlainText(stripTerminalEscapes(withoutOsc), limit);
    }
    if (visibleLen(withoutOsc) <= limit) {
        return withoutOsc;
    }
    if (limit === 1) {
        return `\x1b[1m…\x1b[0m`;
    }

    // Walk SGR spans + visible grapheme clusters up to `limit - 1` columns, then append `…` + `\x1b[0m` if active
    const budget = limit - 1;
    let cols = 0;
    let out = '';
    let hasActiveSgr = false;
    let cursor = 0;
    SGR_TOKEN_RE.lastIndex = 0;
    let match: RegExpExecArray | null;

    const appendVisibleChunk = (rawChunk: string): boolean => {
        const cleanChunk = rawChunk.replace(CSI_RE, '').replace(ESC_TWO_BYTE_RE, '');
        for (const { segment } of graphemes.segment(cleanChunk)) {
            const w = clusterColumns(segment);
            if (cols + w > budget) {
                return false;
            }
            out += segment;
            cols += w;
        }
        return true;
    };

    while ((match = SGR_TOKEN_RE.exec(withoutOsc)) !== null) {
        if (match.index > cursor) {
            if (!appendVisibleChunk(withoutOsc.slice(cursor, match.index))) {
                out = out.replace(/[ \t]+$/, '');
                return `${out}…${hasActiveSgr ? '\x1b[0m' : ''}`;
            }
        }
        const sgrSeq = match[0];
        const sgrParams = match[1] ?? '';
        out += sgrSeq;
        hasActiveSgr = !(sgrParams === '' || sgrParams === '0');
        cursor = match.index + sgrSeq.length;
    }

    if (cursor < withoutOsc.length) {
        if (!appendVisibleChunk(withoutOsc.slice(cursor))) {
            out = out.replace(/[ \t]+$/, '');
            return `${out}…${hasActiveSgr ? '\x1b[0m' : ''}`;
        }
    }

    out = out.replace(/[ \t]+$/, '');
    return `${out}…${hasActiveSgr ? '\x1b[0m' : ''}`;
}

/**
 * Strip ALL terminal escape sequences (OSC-8 wrappers/OSC/DCS/CSI/ESC), newlines, carriage
 * returns, C0/C1 control characters, and bidi overrides from untrusted input,
 * returning strictly single-line plain text clipped by grapheme terminal columns.
 */
export function sanitizeTerminalText(raw: unknown, maxLength = 64): string {
    if (typeof raw !== 'string') {
        return '';
    }
    const cleaned = stripTerminalEscapes(raw)
        .replace(/[\r\n\t]+/g, ' ')
        .replace(CONTROL_AND_BIDI_RE, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (!cleaned) {
        return '';
    }
    return clipPlainText(cleaned, maxLength);
}

// ─── CLI Argument, Env & Stdin Preference Normalization ─────────────────────

function parseQuotaModeInput(raw: unknown): CliQuotaMode | null {
    if (typeof raw !== 'string') { return null; }
    const norm = raw.trim().toLowerCase();
    if (norm === 'left' || norm === 'remaining') { return 'left'; }
    if (norm === 'used') { return 'used'; }
    return null;
}

function parseCliLangInput(raw: unknown): CliStatusLineLang | null {
    if (typeof raw !== 'string') { return null; }
    const norm = raw.trim().toLowerCase();
    if (norm === 'zh' || norm === 'zh-cn' || norm === 'zh_cn' || /^zh[-_]/.test(norm)) {
        return 'zh';
    }
    if (norm === 'en' || norm === 'en-us' || norm === 'en_us' || /^en[-_]/.test(norm)) {
        return 'en';
    }
    return null;
}

function parseValidatedCurrencyInput(raw: unknown): CurrencyCode | null {
    if (typeof raw !== 'string') { return null; }
    const upper = raw.trim().toUpperCase();
    return (CURRENCY_CODES as readonly string[]).includes(upper) ? (upper as CurrencyCode) : null;
}

function parseValidatedBasisInput(raw: unknown): ContextDisplayBasis | null {
    if (typeof raw !== 'string') { return null; }
    const norm = raw.trim().toLowerCase();
    if (norm === 'compaction' || norm === 'native') { return norm; }
    return null;
}

export function parseStatusLineArgs(
    argv: readonly string[],
    env: NodeJS.ProcessEnv = process.env,
): StatusLineCliOptions {
    const envCurrency = env.ACM_CURRENCY || env.ANTIGRAVITY_CURRENCY || '';
    const envFxRaw = env.ACM_CUSTOM_FX_RATE || '';
    const envFx = envFxRaw.trim() ? Number(envFxRaw.trim()) : null;
    const envBasis = (env.ACM_CONTEXT_BASIS || '').trim().toLowerCase();
    const envNoColor = (env.NO_COLOR !== undefined && env.NO_COLOR !== '')
        || (env.TERM || '').trim().toLowerCase() === 'dumb';
    const envForceColor = env.FORCE_COLOR !== undefined
        && env.FORCE_COLOR !== ''
        && env.FORCE_COLOR !== '0';

    const envQuotaValRaw = (env.ACM_SHOW_QUOTA_VALUE || '').trim().toLowerCase();
    const hasEnvQuotaVal = envQuotaValRaw === '1' || envQuotaValRaw === 'true' || envQuotaValRaw === '0' || envQuotaValRaw === 'false';
    const envShowQuotaVal = envQuotaValRaw === '1' || envQuotaValRaw === 'true';

    const envShowCacheRaw = (env.ACM_SHOW_CACHE || '').trim().toLowerCase();
    const envShowCache = envShowCacheRaw === '1' || envShowCacheRaw === 'true';

    const envQuotaMode = parseQuotaModeInput(env.ACM_QUOTA_MODE);
    const envLang = parseCliLangInput(env.ACM_LANG);

    const opts: StatusLineCliOptions = {
        currency: envCurrency ? normalizeCurrencyCode(envCurrency, 'USD') : 'USD',
        customFxRate: isValidCustomFxRate(envFx) ? envFx : null,
        basis: envBasis === 'native' ? 'native' : 'compaction',
        noColor: envNoColor,
        forceColor: envForceColor,
        maxWidth: undefined,
        maxStdinBytes: MAX_STDIN_BYTES,
        timeoutMs: DEFAULT_STDIN_TIMEOUT_MS,
        showTitle: false,
        showQuotaValue: envShowQuotaVal,
        ...(hasEnvQuotaVal ? { showQuotaValueExplicit: true } : {}),
        showCache: envShowCache,
        quotaMode: envQuotaMode ?? 'left',
        lang: envLang ?? 'en',
        help: false,
        version: false,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--help' || arg === '-h') {
            opts.help = true;
        } else if (arg === '--version' || arg === '-v') {
            opts.version = true;
        } else if (arg === '--no-color') {
            opts.noColor = true;
            opts.forceColor = false;
        } else if (arg === '--color') {
            opts.forceColor = true;
            opts.noColor = false;
        } else if (arg === '--privacy-mask') {
            opts.privacyMask = true;
            opts.privacyMaskExplicit = true;
        } else if (arg === '--no-privacy-mask') {
            opts.privacyMask = false;
            opts.privacyMaskExplicit = true;
        } else if (arg === '--show-title') {
            opts.showTitle = true;
            opts.showTitleExplicit = true;
        } else if (arg === '--no-show-title') {
            opts.showTitle = false;
            opts.showTitleExplicit = true;
        } else if (arg === '--show-quota-value') {
            opts.showQuotaValue = true;
            opts.showQuotaValueExplicit = true;
        } else if (arg === '--no-show-quota-value') {
            opts.showQuotaValue = false;
            opts.showQuotaValueExplicit = true;
        } else if (arg === '--show-cache') {
            opts.showCache = true;
            opts.showCacheExplicit = true;
        } else if (arg === '--no-show-cache') {
            opts.showCache = false;
            opts.showCacheExplicit = true;
        } else if (arg === '--quota-mode' && i + 1 < argv.length) {
            const parsed = parseQuotaModeInput(argv[++i]);
            if (parsed) {
                opts.quotaMode = parsed;
                opts.quotaModeExplicit = true;
            }
        } else if (arg.startsWith('--quota-mode=')) {
            const parsed = parseQuotaModeInput(arg.slice('--quota-mode='.length));
            if (parsed) {
                opts.quotaMode = parsed;
                opts.quotaModeExplicit = true;
            }
        } else if (arg === '--lang' && i + 1 < argv.length) {
            const parsed = parseCliLangInput(argv[++i]);
            if (parsed) {
                opts.lang = parsed;
                opts.langExplicit = true;
            }
        } else if (arg.startsWith('--lang=')) {
            const parsed = parseCliLangInput(arg.slice('--lang='.length));
            if (parsed) {
                opts.lang = parsed;
                opts.langExplicit = true;
            }
        } else if (arg === '--currency' && i + 1 < argv.length) {
            opts.currency = normalizeCurrencyCode(argv[++i], 'USD');
            opts.currencyExplicit = true;
        } else if (arg.startsWith('--currency=')) {
            opts.currency = normalizeCurrencyCode(arg.slice('--currency='.length), 'USD');
            opts.currencyExplicit = true;
        } else if (arg === '--fx-rate' && i + 1 < argv.length) {
            const parsed = Number(argv[++i]);
            opts.customFxRate = isValidCustomFxRate(parsed) ? parsed : null;
        } else if (arg.startsWith('--fx-rate=')) {
            const parsed = Number(arg.slice('--fx-rate='.length));
            opts.customFxRate = isValidCustomFxRate(parsed) ? parsed : null;
        } else if (arg === '--basis' && i + 1 < argv.length) {
            const val = argv[++i].trim().toLowerCase();
            opts.basis = val === 'native' ? 'native' : 'compaction';
            opts.basisExplicit = true;
        } else if (arg.startsWith('--basis=')) {
            const val = arg.slice('--basis='.length).trim().toLowerCase();
            opts.basis = val === 'native' ? 'native' : 'compaction';
            opts.basisExplicit = true;
        } else if (arg === '--max-width' && i + 1 < argv.length) {
            const parsed = Number(argv[++i]);
            if (Number.isInteger(parsed) && parsed >= 32) {
                opts.maxWidth = parsed;
            }
        } else if (arg.startsWith('--max-width=')) {
            const parsed = Number(arg.slice('--max-width='.length));
            if (Number.isInteger(parsed) && parsed >= 32) {
                opts.maxWidth = parsed;
            }
        } else if (arg === '--timeout-ms' && i + 1 < argv.length) {
            const parsed = Number(argv[++i]);
            if (Number.isFinite(parsed) && parsed >= 50 && parsed <= DEFAULT_STDIN_TIMEOUT_MS) {
                opts.timeoutMs = Math.round(parsed);
            }
        } else if (arg.startsWith('--timeout-ms=')) {
            const parsed = Number(arg.slice('--timeout-ms='.length));
            if (Number.isFinite(parsed) && parsed >= 50 && parsed <= DEFAULT_STDIN_TIMEOUT_MS) {
                opts.timeoutMs = Math.round(parsed);
            }
        }
    }

    return opts;
}

export function shouldUseColor(
    opts: Pick<StatusLineCliOptions, 'noColor' | 'forceColor'>,
    env: NodeJS.ProcessEnv = process.env,
): boolean {
    if (opts.noColor) {
        return false;
    }
    if (env.NO_COLOR !== undefined && env.NO_COLOR !== '') {
        return false;
    }
    if ((env.TERM || '').trim().toLowerCase() === 'dumb') {
        return false;
    }
    // `agy` runs statusLine over a pipe (non-TTY) and natively renders SGR colors
    // unless disabled via NO_COLOR, TERM=dumb, or --no-color.
    return opts.forceColor || true;
}

// ─── Bounded Stdin Reader (64 KB Cap + Timeout) ──────────────────────────────

export function readBoundedStdin(
    stdin: Readable = process.stdin,
    options: { maxBytes?: number; timeoutMs?: number } = {},
): Promise<BoundedStdinResult> {
    const maxBytes = Number.isFinite(options.maxBytes) && options.maxBytes! > 0
        ? Math.min(MAX_STDIN_BYTES, Math.floor(options.maxBytes!))
        : MAX_STDIN_BYTES;
    const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs! > 0
        ? Math.min(DEFAULT_STDIN_TIMEOUT_MS, Math.floor(options.timeoutMs!))
        : DEFAULT_STDIN_TIMEOUT_MS;

    return new Promise((resolvePromise) => {
        if ((stdin as NodeJS.ReadStream).isTTY) {
            resolvePromise({ text: '', bytesRead: 0, truncated: false, timedOut: false });
            return;
        }

        const chunks: Buffer[] = [];
        let bytesRead = 0;
        let truncated = false;
        let timedOut = false;
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | null = null;

        const finish = () => {
            if (settled) { return; }
            settled = true;
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
            stdin.removeListener('data', onData);
            stdin.removeListener('end', onEnd);
            stdin.removeListener('error', onError);
            stdin.removeListener('close', onEnd);
            if (truncated || timedOut) {
                try { stdin.pause(); } catch { /* ignore */ }
                try { (stdin as { unref?: () => void }).unref?.(); } catch { /* ignore */ }
            }
            const text = chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : '';
            resolvePromise({ text, bytesRead, truncated, timedOut });
        };

        const onData = (chunk: Buffer | string) => {
            if (settled) { return; }
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
            if (bytesRead + buf.length > maxBytes) {
                const remaining = maxBytes - bytesRead;
                if (remaining > 0) {
                    chunks.push(buf.subarray(0, remaining));
                    bytesRead += remaining;
                }
                truncated = true;
                finish();
                return;
            }
            chunks.push(buf);
            bytesRead += buf.length;
        };

        const onEnd = () => finish();
        const onError = () => finish();

        timer = setTimeout(() => {
            timedOut = true;
            finish();
        }, timeoutMs);
        timer.unref?.();

        stdin.on('data', onData);
        stdin.once('end', onEnd);
        stdin.once('error', onError);
        stdin.once('close', onEnd);
        stdin.resume();
    });
}

// ─── Payload Parsing & Observation Projection ────────────────────────────────

export function parseStatusLinePayload(rawText: string): AgyStatusLinePayload | null {
    if (typeof rawText !== 'string') {
        return null;
    }
    const trimmed = rawText.replace(/^\uFEFF/, '').trim();
    if (!trimmed) {
        return null;
    }
    try {
        const parsed = JSON.parse(trimmed);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return null;
        }
        return parsed as AgyStatusLinePayload;
    } catch {
        return null;
    }
}

function finiteNonNeg(val: unknown): number | null {
    return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

function finitePositive(val: unknown): number | null {
    return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : null;
}

/**
 * Project official `agy` stdin telemetry through the shared immutable
 * `buildPublishedMonitorObservation` contract (`src/core/context-display.ts`).
 *
 * Guarantees:
 * - Missing or zero context window limit -> `isIncomplete: true` -> `'—'`.
 * - Missing usage measurement -> `isIncomplete: true` -> `'—'` (NEVER silent App cache).
 * - Confirmed fresh 0-step session -> `isZeroStepFresh: true` -> `'0%'`.
 * - Overflow (`>100%`) preserved in primary percentage text.
 */
export function buildStatusLineObservation(
    payload: AgyStatusLinePayload | null,
    options: { basis?: ContextDisplayBasis } = {},
): PublishedMonitorObservation {
    const requestedBasis: ContextDisplayBasis = options.basis === 'native' ? 'native' : 'compaction';
    if (!payload) {
        return buildPublishedMonitorObservation({
            backendEpoch: 0,
            windowId: 'cli',
            selectionRevision: 0,
            dataRevision: 0,
            requestedBasis,
            isIncomplete: true,
        });
    }

    const cw = payload.context_window && typeof payload.context_window === 'object'
        ? payload.context_window
        : null;
    const conversationId = sanitizeTerminalText(payload.conversation_id || payload.session_id || '', 80) || null;
    const measuredModel = sanitizeTerminalText(payload.model?.display_name || payload.model?.id || '', 64) || null;

    const compactionLimit = finitePositive(cw?.compaction_limit);
    const nativeLimit = finitePositive(cw?.context_window_size);
    const effectiveDenominator = requestedBasis === 'compaction'
        ? (compactionLimit ?? nativeLimit)
        : (nativeLimit ?? compactionLimit);

    let usedTokens: number | null = null;
    let isZeroStepFresh = false;
    let tokenSource: 'gm_usage' | 'tracker_usage' | 'step_estimate' | 'zero_step_fresh' | 'unavailable' = 'unavailable';

    if (cw) {
        const directUsed = finiteNonNeg(cw.used_tokens);
        const currentUsage = cw.current_usage && typeof cw.current_usage === 'object' ? cw.current_usage : null;
        const usedPct = finiteNonNeg(cw.used_percentage);
        const totalIn = finiteNonNeg(cw.total_input_tokens);
        const totalOut = finiteNonNeg(cw.total_output_tokens);

        const hasExplicitFreshZeroEvidence = effectiveDenominator !== null
            && (usedPct === null || usedPct === 0)
            && (totalIn === null || totalIn === 0)
            && (totalOut === null || totalOut === 0)
            && (totalIn === 0 || totalOut === 0 || usedPct === 0 || cw.current_usage === null);

        if (directUsed !== null) {
            usedTokens = Math.round(directUsed);
            tokenSource = 'tracker_usage';
            if (usedTokens === 0 && hasExplicitFreshZeroEvidence) {
                isZeroStepFresh = true;
                tokenSource = 'zero_step_fresh';
            }
        } else if (currentUsage) {
            const curIn = finiteNonNeg(currentUsage.input_tokens);
            const curCacheCreate = finiteNonNeg(currentUsage.cache_creation_input_tokens);
            const curCacheRead = finiteNonNeg(currentUsage.cache_read_input_tokens);
            const hasAnyCurrent = curIn !== null || curCacheCreate !== null || curCacheRead !== null;
            if (hasAnyCurrent) {
                usedTokens = Math.round((curIn ?? 0) + (curCacheCreate ?? 0) + (curCacheRead ?? 0));
                tokenSource = 'gm_usage';
                if (usedTokens === 0 && hasExplicitFreshZeroEvidence) {
                    isZeroStepFresh = true;
                    tokenSource = 'zero_step_fresh';
                }
            }
        }
        if (usedTokens === null && cw.current_usage === null) {
            // Official agy docs: `current_usage` is `null` before the first model response.
            if (
                effectiveDenominator !== null
                && (usedPct === null || usedPct === 0)
                && (totalIn === null || totalIn === 0) && (totalOut === null || totalOut === 0)
                && (usedPct === 0 || totalIn === 0)
            ) {
                usedTokens = 0;
                isZeroStepFresh = true;
                tokenSource = 'zero_step_fresh';
            }
        }
        // agy's used_percentage refers to context_window_size. Switching the
        // display basis must never change the reconstructed token count.
        if (usedTokens === null && usedPct !== null && nativeLimit !== null) {
            usedTokens = Math.round((usedPct / 100) * nativeLimit);
            tokenSource = 'step_estimate';
        }
    }

    const rawCostUsd = payload.cost && typeof payload.cost === 'object'
        ? finiteNonNeg(payload.cost.total_usd)
        : null;

    return buildPublishedMonitorObservation({
        backendEpoch: 0,
        windowId: 'cli',
        rootCascadeId: conversationId,
        subjectCascadeId: conversationId,
        subjectKind: 'main',
        selectionRevision: 0,
        dataRevision: 0,
        measuredModel,
        tokenSource,
        usedTokens,
        compactionLimit,
        compactionLimitProvenance: compactionLimit !== null ? 'ls_metadata' : 'unavailable',
        nativeLimit,
        nativeLimitProvenance: nativeLimit !== null ? 'ls_metadata' : 'unavailable',
        requestedBasis,
        isZeroStepFresh,
        isIncomplete: !isZeroStepFresh && (usedTokens === null || effectiveDenominator === null),
        sessionCostUsd: rawCostUsd,
    });
}

// ─── Formatting Helpers ──────────────────────────────────────────────────────

export function formatCompactTokenCount(tokens: number | null): string {
    if (tokens === null || !Number.isFinite(tokens) || tokens < 0) {
        return UNAVAILABLE_MARKER;
    }
    if (tokens >= 1_000_000) {
        const m = tokens / 1_000_000;
        return `${(m >= 10 ? m.toFixed(0) : m.toFixed(1)).replace(/\.0$/, '')}M`;
    }
    if (tokens >= 1_000) {
        const k = tokens / 1_000;
        return `${(k >= 100 ? k.toFixed(0) : k.toFixed(1)).replace(/\.0$/, '')}k`;
    }
    return String(Math.round(tokens));
}

interface CliQuotaSnapshot {
    pct: number | null;
    fraction: number | null;
    remainingUsd: number | null;
    capUsd: number | null;
    hasExplicitUsd: boolean;
}

function extractCliQuotaSnapshot(payload: AgyStatusLinePayload | null): CliQuotaSnapshot {
    if (!payload) {
        return { pct: null, fraction: null, remainingUsd: null, capUsd: null, hasExplicitUsd: false };
    }

    let activeBucketCount = 0;
    let tightestFrac: number | null = null;
    let tightestPct: number | null = null;
    let tightestBucketRemUsd: number | null = null;
    let tightestBucketCapUsd: number | null = null;
    let usdOnlyBucket: { remUsd: number | null; capUsd: number | null } | null = null;

    if (payload.quota && typeof payload.quota === 'object') {
        for (const bucket of Object.values(payload.quota)) {
            if (!bucket || typeof bucket !== 'object' || bucket.disabled === true) {
                continue;
            }
            activeBucketCount += 1;
            const bRemUsd = finiteNonNeg(bucket.quota_remaining_usd) ?? finiteNonNeg(bucket.remaining_usd);
            const bCapUsd = finitePositive(bucket.quota_cap_usd)
                ?? finitePositive(bucket.implied_cap_usd)
                ?? finitePositive(bucket.cap_usd);
            const frac = bucket.remaining_fraction;
            const validFrac = typeof frac === 'number' && Number.isFinite(frac) && frac >= 0 && frac <= 1
                ? frac
                : null;
            const derivedBucketRem = bRemUsd ?? (bCapUsd !== null && validFrac !== null ? validFrac * bCapUsd : null);

            if (validFrac === null && usdOnlyBucket === null && (derivedBucketRem !== null || bCapUsd !== null)) {
                usdOnlyBucket = { remUsd: derivedBucketRem, capUsd: bCapUsd };
            }

            if (validFrac !== null) {
                const pct = Math.round(validFrac * 100);
                // When `0 < validFrac < 0.005` rounds to `0%`, suppress `$` completely rather than
                // fabricating `$0.00/$1,000.00` or printing conflicting `0% (~$4.00)`!
                const hasSubHalfPctRemainder = pct === 0 && (validFrac > 0 || (bRemUsd !== null && bRemUsd > 0));
                const safeBucketRem = hasSubHalfPctRemainder
                    ? null
                    : (pct === 0 ? (bCapUsd !== null || bRemUsd === 0 ? 0 : null) : derivedBucketRem);
                const safeBucketCap = hasSubHalfPctRemainder ? null : bCapUsd;
                const tiePrefersCurrentUsd = validFrac === tightestFrac
                    && tightestBucketRemUsd === null
                    && tightestBucketCapUsd === null
                    && (safeBucketRem !== null || safeBucketCap !== null);
                if (tightestFrac === null || validFrac < tightestFrac || tiePrefersCurrentUsd) {
                    tightestFrac = validFrac;
                    tightestPct = pct;
                    tightestBucketRemUsd = safeBucketRem;
                    tightestBucketCapUsd = safeBucketCap;
                }
            }
        }
    }

    const topFracRaw = payload.quota_remaining_fraction;
    const topFrac = typeof topFracRaw === 'number' && Number.isFinite(topFracRaw) && topFracRaw >= 0 && topFracRaw <= 1
        ? topFracRaw
        : null;
    const topPctRaw = payload.quota_pct;
    const topPctValid = typeof topPctRaw === 'number' && Number.isFinite(topPctRaw) && topPctRaw >= 0 && topPctRaw <= 100
        ? topPctRaw
        : null;
    const topRemUsd = finiteNonNeg(payload.quota_remaining_usd);
    const topCapUsd = finitePositive(payload.quota_cap_usd) ?? finitePositive(payload.implied_cap_usd);

    const topHasConflict = topFrac !== null
        && topPctValid !== null
        && (Math.abs(topPctValid / 100 - topFrac) >= 0.015 || Math.round(topPctValid) !== Math.round(topFrac * 100));

    // When a `payload.quota` bucket won `tightestFrac`, bind `$` strictly to THAT bucket
    // (never stealing another bucket's `$` or mismatched top-level `$`).
    if (tightestFrac !== null) {
        let capUsd = tightestBucketCapUsd;
        let remainingUsd = tightestBucketRemUsd;
        const topMatchesBucket = !topHasConflict
            && (topFrac === null || (Math.abs(topFrac - tightestFrac) < 0.015 && Math.round(topFrac * 100) === tightestPct))
            && (topPctValid === null || (Math.abs(topPctValid / 100 - tightestFrac) < 0.015 && Math.round(topPctValid) === tightestPct));
        const canUseSingleBucketTopLevelUsd = activeBucketCount === 1
            && capUsd === null
            && remainingUsd === null
            && topMatchesBucket
            && !(tightestPct === 0 && (tightestFrac > 0 || (topRemUsd !== null && topRemUsd > 0)));
        if (canUseSingleBucketTopLevelUsd) {
            capUsd = topCapUsd;
            const rawRem = topRemUsd ?? (capUsd !== null ? tightestFrac * capUsd : null);
            remainingUsd = tightestPct === 0
                ? (capUsd !== null && topRemUsd === null ? 0 : (topRemUsd === 0 ? 0 : null))
                : rawRem;
            if (tightestPct === 0 && remainingUsd === null) {
                capUsd = null;
            }
        }
        return {
            pct: tightestPct,
            fraction: tightestFrac,
            remainingUsd,
            capUsd,
            hasExplicitUsd: remainingUsd !== null || capUsd !== null,
        };
    }

    const effectiveFraction = topFrac !== null && !topHasConflict
        ? topFrac
        : (topPctValid !== null ? topPctValid / 100 : topFrac);
    const effectivePct = topPctValid !== null
        ? Math.round(topPctValid)
        : (topFrac !== null ? Math.round(topFrac * 100) : null);

    if (effectivePct !== null) {
        const zeroPctHasNonZeroRemainder = effectivePct === 0 && (
            (topRemUsd !== null && topRemUsd > 0)
            || (topFrac !== null && topFrac > 0)
            || (topPctValid !== null && topPctValid > 0)
        );
        const suppressUsd = topHasConflict || zeroPctHasNonZeroRemainder;
        const capUsd = suppressUsd ? null : topCapUsd;
        const remainingUsd = suppressUsd
            ? null
            : (effectivePct === 0
                ? (topRemUsd === 0 || capUsd !== null ? 0 : null)
                : (topRemUsd ?? (capUsd !== null && effectiveFraction !== null ? effectiveFraction * capUsd : null)));
        return {
            pct: effectivePct,
            fraction: effectiveFraction,
            remainingUsd,
            capUsd,
            hasExplicitUsd: remainingUsd !== null || capUsd !== null,
        };
    }

    const capUsd = topCapUsd ?? (activeBucketCount === 1 && usdOnlyBucket ? usdOnlyBucket.capUsd : null);
    const remainingUsd = topRemUsd ?? (activeBucketCount === 1 && usdOnlyBucket ? usdOnlyBucket.remUsd : null);
    return {
        pct: null,
        fraction: null,
        remainingUsd,
        capUsd,
        hasExplicitUsd: remainingUsd !== null || capUsd !== null,
    };
}

function formatApproxCliCurrency(
    usd: number | null,
    currencyInput: CurrencyCode | CurrencyConfig,
): string {
    if (usd === null || !Number.isFinite(usd) || usd < 0) {
        return '';
    }
    const formatted = formatCurrencyAmount(usd, currencyInput, { mode: 'compact' });
    if (!formatted || formatted === UNAVAILABLE_MARKER) {
        return '';
    }
    if (formatted.startsWith('<') || formatted.startsWith('>') || formatted.startsWith('~')) {
        return formatted;
    }
    return `~${formatted}`;
}

function extractWorkspaceName(payload: AgyStatusLinePayload | null): string {
    if (!payload) { return ''; }
    const rawPath = payload.workspace?.project_dir || payload.workspace?.current_dir || payload.cwd || '';
    const safePath = sanitizeTerminalText(rawPath, 256);
    if (!safePath) { return ''; }
    const stripped = safePath.replace(/[\\/]+$/, '');
    if (!stripped) { return ''; }
    const normalized = stripped.replace(/\\/g, '/');
    const base = basename(normalized);
    return sanitizeTerminalText(base, 28);
}

function extractCliCacheHitPct(payload: AgyStatusLinePayload | null): number | null {
    if (!payload) { return null; }

    for (const pctCandidate of [
        payload.cache_hit_pct,
        payload.cache_reuse_pct,
        payload.context_window?.cache_hit_pct,
        payload.context_window?.cache_reuse_pct,
    ]) {
        if (typeof pctCandidate === 'number' && Number.isFinite(pctCandidate) && pctCandidate >= 0 && pctCandidate <= 100) {
            return pctCandidate;
        }
    }

    for (const rateCandidate of [
        payload.cache_hit_rate,
        payload.cache_reuse_rate,
        payload.context_window?.cache_hit_rate,
    ]) {
        if (typeof rateCandidate === 'number' && Number.isFinite(rateCandidate) && rateCandidate >= 0 && rateCandidate <= 1) {
            return rateCandidate * 100;
        }
    }

    const cu = payload.context_window?.current_usage;
    if (cu && typeof cu === 'object') {
        const cacheRead = finiteNonNeg(cu.cache_read_input_tokens);
        const cacheCreate = finiteNonNeg(cu.cache_creation_input_tokens);
        const freshIn = finiteNonNeg(cu.input_tokens);
        if (cacheRead !== null) {
            const denom = (freshIn ?? 0) + (cacheCreate ?? 0) + cacheRead;
            if (denom > 0) {
                return (cacheRead / denom) * 100;
            }
        }
    }

    return null;
}

function formatCliCachePctText(pct: number): string {
    if (!Number.isFinite(pct) || pct < 0) { return UNAVAILABLE_MARKER; }
    if (pct >= 99.95) { return '100%'; }
    return `${pct.toFixed(1).replace(/\.0$/, '')}%`;
}

function countRunningSubagents(payload: AgyStatusLinePayload | null): number {
    if (!Array.isArray(payload?.subagents)) { return 0; }
    let running = 0;
    for (const sub of payload.subagents) {
        if (sub && typeof sub === 'object' && sanitizeTerminalText(sub.status, 16).toLowerCase() === 'running') {
            running += 1;
        }
    }
    return running;
}

const ANSI_RESET = '\x1b[0m';
const ANSI_DIM = '\x1b[2m';
const ANSI_BOLD = '\x1b[1m';
const ANSI_GREEN = '\x1b[32m';
const ANSI_YELLOW = '\x1b[33m';
const ANSI_RED = '\x1b[31m';
const ANSI_CYAN = '\x1b[36m';

function paint(text: string, code: string, color: boolean): string {
    return color ? `${code}${text}${ANSI_RESET}` : text;
}

function healthColorCode(status: ContextHealthStatus): string {
    switch (status) {
        case 'overflow':
        case 'high_pressure':
            return ANSI_RED;
        case 'elevated':
            return ANSI_YELLOW;
        case 'healthy':
        case 'fresh':
            return ANSI_GREEN;
        default:
            return ANSI_DIM;
    }
}

/**
 * Format a single-line status bar string from an `agy` stdin JSON payload.
 * Guarantees strictly ONE line with zero embedded newlines and zero unsanitized
 * terminal escape sequences.
 *
 * Enforces `explicit option/flag > validated stdin JSON preference > local CLI default`.
 */
export function formatStatusLine(
    payload: AgyStatusLinePayload | null,
    options: StatusLineFormatOptions = {},
): string {
    const color = Boolean(options.color) && !options.noColor;
    const stdinCurrency = parseValidatedCurrencyInput(payload?.currency);
    const currencyInput: CurrencyCode | CurrencyConfig = options.currency ?? stdinCurrency ?? 'USD';
    const stdinBasis = parseValidatedBasisInput(payload?.basis);
    const effectiveBasis: ContextDisplayBasis = options.basis ?? stdinBasis ?? 'compaction';
    const obs = buildStatusLineObservation(payload, { basis: effectiveBasis });

    const explicitLang = parseCliLangInput(options.lang);
    const stdinLang = parseCliLangInput(payload?.lang);
    const lang: CliStatusLineLang = explicitLang ?? stdinLang ?? 'en';
    const isZh = lang === 'zh';
    const maskedToken = isZh ? '[已打码]' : '[Masked]';

    const explicitQuotaMode = parseQuotaModeInput(options.quotaMode);
    const stdinQuotaMode = parseQuotaModeInput(payload?.quota_mode);
    const quotaMode: CliQuotaMode = explicitQuotaMode ?? stdinQuotaMode ?? 'left';
    const hasExplicitQuotaMode = explicitQuotaMode !== null || stdinQuotaMode !== null;

    const showCache = options.showCache !== undefined
        ? options.showCache
        : (typeof payload?.show_cache === 'boolean' ? payload.show_cache : false);
    const showTitle = options.showTitle !== undefined
        ? options.showTitle
        : (typeof payload?.show_title === 'boolean' ? payload.show_title : false);

    const modelName = sanitizeTerminalText(payload?.model?.display_name || payload?.model?.id || '', 32)
        || (payload ? UNAVAILABLE_MARKER : 'ACM');
    const mask = options.privacyMask !== undefined
        ? options.privacyMask
        : (payload?.privacy_masked === true);
    const workspace = extractWorkspaceName(payload);
    const workspaceName = workspace && mask ? maskedToken : workspace;
    const title = showTitle && payload?.conversation_title
        ? mask ? maskedToken : sanitizeTerminalText(payload.conversation_title, 28) : '';
    const agentState = sanitizeTerminalText(payload?.agent_state || '', 16).toLowerCase();
    const runningSubagents = countRunningSubagents(payload);
    const quotaSnap = extractCliQuotaSnapshot(payload);
    const remPct = quotaSnap.pct;
    const effectiveShowQuotaValue = options.showQuotaValue !== undefined
        ? options.showQuotaValue
        : (typeof payload?.show_quota_value === 'boolean' ? payload.show_quota_value : undefined);
    const shouldRenderQuotaValue = effectiveShowQuotaValue === true
        || (effectiveShowQuotaValue !== false && quotaSnap.hasExplicitUsd);

    const displayQuotaUsd = (() => {
        if (!shouldRenderQuotaValue) { return null; }
        if (quotaMode !== 'used') { return quotaSnap.remainingUsd; }
        if (quotaSnap.capUsd !== null && quotaSnap.remainingUsd !== null) {
            return Math.max(0, quotaSnap.capUsd - quotaSnap.remainingUsd);
        }
        if (quotaSnap.capUsd !== null && quotaSnap.fraction !== null) {
            return Math.max(0, (1 - quotaSnap.fraction) * quotaSnap.capUsd);
        }
        return null;
    })();
    const quotaValStr = shouldRenderQuotaValue
        ? formatApproxCliCurrency(displayQuotaUsd, currencyInput)
        : '';
    const quotaCapStr = shouldRenderQuotaValue
        ? formatApproxCliCurrency(quotaSnap.capUsd, currencyInput)
        : '';

    // Context segment (always explicit `—` when missing/incomplete)
    const pctText = formatObservationPrimaryPct(obs);
    let ctxSegment: string;
    if (obs.isIncomplete) {
        ctxSegment = `Ctx ${UNAVAILABLE_MARKER}`;
    } else if (obs.isZeroStepFresh) {
        const lim = formatCompactTokenCount(obs.primaryLimit);
        ctxSegment = obs.primaryLimit ? `Ctx 0% (0/${lim})` : 'Ctx 0%';
    } else {
        const usedStr = formatCompactTokenCount(obs.usedTokens);
        const limStr = formatCompactTokenCount(obs.primaryLimit);
        ctxSegment = `Ctx ${pctText} (${usedStr}/${limStr})`;
    }

    // Cost segment (uses 10-currency contract; explicit `—` when cost is absent!)
    const rawCostUsd = payload?.cost && typeof payload.cost === 'object'
        ? finiteNonNeg(payload.cost.total_usd)
        : null;
    const costFormatted = rawCostUsd !== null
        ? formatCurrencyAmount(rawCostUsd, currencyInput, { mode: 'compact' })
        : UNAVAILABLE_MARKER;
    const costSegment = rawCostUsd !== null ? costFormatted : `Cost ${UNAVAILABLE_MARKER}`;

    const segments: string[] = [];
    segments.push(paint(modelName, ANSI_BOLD, color));
    segments.push(paint(ctxSegment, healthColorCode(obs.healthStatus), color));
    segments.push(paint(costSegment, rawCostUsd !== null ? ANSI_CYAN : ANSI_DIM, color));

    let quotaSegmentIdx = -1;
    let quotaColor = ANSI_GREEN;
    const quotaVariants: string[] = [];
    if (remPct !== null) {
        // Color always tracks remaining/used pressure regardless of left vs used display direction
        quotaColor = remPct <= 20 ? ANSI_RED : (remPct <= 40 ? ANSI_YELLOW : ANSI_GREEN);
        const displayPct = quotaMode === 'used'
            ? (quotaSnap.fraction !== null ? Math.round((1 - quotaSnap.fraction) * 100) : Math.max(0, 100 - remPct))
            : remPct;
        const pctCore = isZh
            ? (quotaMode === 'used' ? `已用 ${displayPct}%` : `剩 ${displayPct}%`)
            : (quotaMode === 'used'
                ? `${displayPct}% used`
                : (hasExplicitQuotaMode ? `${displayPct}% left` : `${displayPct}%`));
        if (quotaValStr && quotaCapStr) {
            quotaVariants.push(`Q ${pctCore} (${quotaValStr}/${quotaCapStr})`);
            quotaVariants.push(`Q ${pctCore} · ${quotaValStr}`);
        } else if (quotaValStr) {
            quotaVariants.push(`Q ${pctCore} · ${quotaValStr}`);
        } else if (quotaCapStr) {
            quotaVariants.push(`Q ${pctCore} (Cap ${quotaCapStr})`);
        }
        quotaVariants.push(`Q ${pctCore}`);
        if (pctCore !== `${displayPct}%`) {
            quotaVariants.push(`Q ${displayPct}%`);
        }
        quotaSegmentIdx = segments.length;
        segments.push(paint(quotaVariants[0], quotaColor, color));
    } else if (quotaValStr || quotaCapStr) {
        const dirWord = isZh
            ? (quotaMode === 'used' ? '已用 ' : '剩 ')
            : (quotaMode === 'used' ? 'used ' : (hasExplicitQuotaMode ? 'left ' : ''));
        if (quotaValStr && quotaCapStr) {
            quotaVariants.push(`Q ${dirWord}${quotaValStr}/${quotaCapStr}`);
            quotaVariants.push(`Q ${dirWord}${quotaValStr}`);
        } else if (quotaValStr) {
            quotaVariants.push(`Q ${dirWord}${quotaValStr}`);
        } else {
            quotaVariants.push(`Q Cap ${quotaCapStr}`);
        }
        quotaSegmentIdx = segments.length;
        segments.push(paint(quotaVariants[0], ANSI_GREEN, color));
    }

    if (showCache) {
        const cachePct = extractCliCacheHitPct(payload);
        const cacheText = cachePct !== null ? formatCliCachePctText(cachePct) : UNAVAILABLE_MARKER;
        const cacheLabel = isZh
            ? `缓存 ${cacheText}`
            : (cachePct !== null ? `${cacheText} cache` : `cache ${UNAVAILABLE_MARKER}`);
        const cacheColor = cachePct === null
            ? ANSI_DIM
            : (cachePct >= 70 ? ANSI_GREEN : (cachePct >= 10 ? ANSI_CYAN : ANSI_YELLOW));
        segments.push(paint(cacheLabel, cacheColor, color));
    }

    if (payload?.exceeds_200k_tokens === true) {
        segments.push(paint('200k+', ANSI_YELLOW, color));
    }

    if (runningSubagents > 0) {
        segments.push(paint(`sub:${runningSubagents}`, ANSI_CYAN, color));
    }

    if (agentState === 'error') {
        segments.push(paint('ERR', ANSI_RED, color));
    } else if (agentState === 'working' || agentState === 'tool_use') {
        segments.push(paint(agentState === 'tool_use' ? 'TOOL' : 'RUN', ANSI_CYAN, color));
    }

    if (workspaceName) {
        segments.push(paint(workspaceName, ANSI_DIM, color));
    }

    if (title) {
        segments.push(paint(title, ANSI_DIM, color));
    }

    if (options.truncatedInput) {
        segments.push(paint('[truncated]', ANSI_YELLOW, color));
    }

    const sep = paint(' | ', ANSI_DIM, color);
    let line = segments.join(sep);

    // Respect optional maxWidth (compact quota variants, drop trailing segments, and hard-clamp ANSI/OSC-8-safely)
    const effectiveMaxWidth = typeof options.maxWidth === 'number' && Number.isFinite(options.maxWidth) && options.maxWidth >= 32
        ? Math.floor(options.maxWidth)
        : (typeof payload?.terminal_width === 'number' && Number.isFinite(payload.terminal_width) && payload.terminal_width >= 32
            ? Math.floor(payload.terminal_width)
            : undefined);

    if (effectiveMaxWidth !== undefined) {
        const active = [...segments];
        const minBeforeQuotaCompact = quotaSegmentIdx >= 0 ? quotaSegmentIdx + 1 : 3;
        while (active.length > minBeforeQuotaCompact && visibleLen(active.join(sep)) > effectiveMaxWidth) {
            active.pop();
        }
        // Step down quota segment verbosity before dropping it
        if (quotaSegmentIdx >= 0 && quotaSegmentIdx < active.length && quotaVariants.length > 1) {
            for (let vi = 1; vi < quotaVariants.length && visibleLen(active.join(sep)) > effectiveMaxWidth; vi++) {
                active[quotaSegmentIdx] = paint(quotaVariants[vi], quotaColor, color);
            }
        }
        while (active.length > 3 && visibleLen(active.join(sep)) > effectiveMaxWidth) {
            active.pop();
        }
        while (active.length > 1 && visibleLen(active.join(sep)) > effectiveMaxWidth) {
            active.pop();
        }
        line = active.join(sep);
        if (visibleLen(line) > effectiveMaxWidth) {
            line = clipStyledTerminalLine(line, effectiveMaxWidth, color);
        }
    }

    // Hard final single-line invariant: never emit embedded CR/LF
    return line.replace(/[\r\n]+/g, ' ');
}

function formatHelpText(): string {
    return [
        'Antigravity Context Monitor — Opt-In Read-Only `agy` CLI Status Line',
        '',
        'Usage:',
        '  agy-statusline.mjs [--currency <USD|CNY|EUR|JPY|GBP|KRW|HKD|TWD|CAD|AUD>] [--fx-rate <n>]',
        '                     [--basis <compaction|native>] [--quota-mode <left|used>] [--show-cache | --no-show-cache]',
        '                     [--lang <en|zh>] [--show-quota-value | --no-show-quota-value] [--no-color | --color]',
        '                     [--show-title] [--privacy-mask] [--max-width <cols>] [--timeout-ms <ms>] [--version] [--help]',
        '',
        'Reads official `agy` CLI statusLine JSON from stdin (64 KB cap, 1500 ms timeout) and',
        'prints strictly one sanitized status line. Configure in ~/.gemini/antigravity-cli/settings.json.',
    ].join('\n');
}

function writeLineHandlingEpipe(stdout: Writable, text: string): Promise<number> {
    return new Promise((resolvePromise) => {
        let settled = false;
        const cleanup = () => {
            stdout.removeListener('error', onError);
        };
        const done = (code: number, hadError: boolean) => {
            if (settled) { return; }
            settled = true;
            if (hadError) {
                // Node Writable emits 'error' on nextTick after invoking write(cb) with an error;
                // keep onError attached through the tick so EPIPE never escapes as uncaught.
                setImmediate(cleanup);
            } else {
                cleanup();
            }
            resolvePromise(code);
        };
        const onError = (err: NodeJS.ErrnoException) => {
            cleanup();
            if (err && err.code === 'EPIPE') {
                done(0, false);
                return;
            }
            done(1, false);
        };
        stdout.on('error', onError);
        try {
            stdout.write(`${text}\n`, (err?: Error | null) => {
                if (err && (err as NodeJS.ErrnoException).code === 'EPIPE') {
                    done(0, true);
                    return;
                }
                done(err ? 1 : 0, Boolean(err));
            });
        } catch (err) {
            if (err && typeof err === 'object' && (err as NodeJS.ErrnoException).code === 'EPIPE') {
                done(0, true);
                return;
            }
            done(1, true);
        }
    });
}

export async function runStatusLineCli(options: {
    argv?: readonly string[];
    env?: NodeJS.ProcessEnv;
    stdin?: Readable;
    stdout?: Writable;
} = {}): Promise<number> {
    const argv = options.argv ?? process.argv.slice(2);
    const env = options.env ?? process.env;
    const stdin = options.stdin ?? process.stdin;
    const stdout = options.stdout ?? process.stdout;

    const cliOpts = parseStatusLineArgs(argv, env);
    if (cliOpts.help) {
        return writeLineHandlingEpipe(stdout, formatHelpText());
    }
    if (cliOpts.version) {
        const ver = resolveRuntimeVersion({ env, searchStartDir: '', fallbackVersion: FALLBACK_APP_VERSION });
        return writeLineHandlingEpipe(stdout, `agy-statusline ${ver}`);
    }

    const input = await readBoundedStdin(stdin, {
        maxBytes: cliOpts.maxStdinBytes,
        timeoutMs: cliOpts.timeoutMs,
    });
    const payload = input.truncated || input.timedOut ? null : parseStatusLinePayload(input.text);

    // Enforce `explicit CLI flag > validated stdin JSON preference > env / local CLI default`
    const stdinCurrency = parseValidatedCurrencyInput(payload?.currency);
    const effectiveCurrencyCode: CurrencyCode = cliOpts.currencyExplicit
        ? (cliOpts.currency ?? 'USD')
        : (stdinCurrency ?? cliOpts.currency ?? 'USD');
    const currencyConfig: CurrencyConfig = {
        code: effectiveCurrencyCode,
        ...(cliOpts.customFxRate !== null && cliOpts.customFxRate !== undefined
            ? { customRatePerUsd: cliOpts.customFxRate, customFxCurrency: effectiveCurrencyCode }
            : {}),
    };

    const stdinBasis = parseValidatedBasisInput(payload?.basis);
    const effectiveBasis: ContextDisplayBasis = cliOpts.basisExplicit
        ? cliOpts.basis
        : (stdinBasis ?? cliOpts.basis);

    const stdinQuotaMode = parseQuotaModeInput(payload?.quota_mode);
    const effectiveQuotaMode: CliQuotaMode | undefined = cliOpts.quotaModeExplicit
        ? cliOpts.quotaMode
        : (stdinQuotaMode ?? (cliOpts.quotaMode !== 'left' ? cliOpts.quotaMode : undefined));

    const stdinLang = parseCliLangInput(payload?.lang);
    const effectiveLang: CliStatusLineLang = cliOpts.langExplicit
        ? cliOpts.lang
        : (stdinLang ?? cliOpts.lang);

    const effectiveShowCache: boolean = cliOpts.showCacheExplicit
        ? cliOpts.showCache
        : (typeof payload?.show_cache === 'boolean' ? payload.show_cache : cliOpts.showCache);

    const effectiveShowTitle: boolean = cliOpts.showTitleExplicit
        ? cliOpts.showTitle
        : (typeof payload?.show_title === 'boolean' ? payload.show_title : cliOpts.showTitle);

    const effectivePrivacyMask: boolean | undefined = cliOpts.privacyMaskExplicit
        ? cliOpts.privacyMask
        : undefined;

    const line = formatStatusLine(payload, {
        currency: currencyConfig,
        basis: effectiveBasis,
        color: shouldUseColor(cliOpts, env),
        maxWidth: cliOpts.maxWidth,
        showTitle: effectiveShowTitle,
        privacyMask: effectivePrivacyMask,
        showQuotaValue: cliOpts.showQuotaValueExplicit ? cliOpts.showQuotaValue : undefined,
        showCache: effectiveShowCache,
        quotaMode: effectiveQuotaMode,
        lang: effectiveLang,
        truncatedInput: input.truncated,
    });

    return writeLineHandlingEpipe(stdout, line);
}

if (isDirectExecution()) {
    process.stdout.on('error', (err: NodeJS.ErrnoException) => {
        if (err && err.code === 'EPIPE') {
            process.exit(0);
        }
    });
    runStatusLineCli()
        .then((exitCode) => {
            process.exitCode = exitCode;
        })
        .catch(() => {
            // Never stall or trigger agy's 30-failure statusLine disablement on unexpected I/O error
            try {
                process.stdout.write(`ACM | Ctx ${UNAVAILABLE_MARKER} | Cost ${UNAVAILABLE_MARKER}\n`);
            } catch {
                // ignore broken pipe
            }
            process.exitCode = 0;
        });
}

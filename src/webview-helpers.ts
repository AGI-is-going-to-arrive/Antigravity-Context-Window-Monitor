// ─── WebView Shared Helpers ───────────────────────────────────────────────────
// Canonical shared utility functions used across all webview tab builders.
// Eliminates duplication across overview, models, profile, chat-history,
// pricing, activity, orchestrator-attribution, calendar, settings, and about tabs.

import { tBi } from './i18n-core';
export { tBiHtml } from './i18n-core';

/** Escape HTML special characters. */
export function esc(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ─── Shared Rich-Tip & Popover Key Helpers ───────────────────────────────────

export interface RichTipSpec {
    /** Stable popover anchor key (`data-popover-key`). */
    key: string;
    /** Optional tooltip heading (`data-tip-title`). */
    title?: string;
    /** Tooltip plain-text body (`data-tip-body`). */
    body?: string;
    /** Optional secondary metadata footnote (`data-tip-meta`). */
    meta?: string;
    /** Optional embedded rich-HTML template element ID (`data-tip-html-id`). */
    htmlId?: string;
    /** Allow clicking to pin the popover (`data-tip-pin="true"`). */
    pin?: boolean;
    /** Make trigger keyboard-focusable (`tabindex="0"`). */
    focusable?: boolean;
    /**
     * Prefix output with a single leading space when non-empty.
     * Defaults to `true` for object-spec calls (`<span${richTipAttrs({ ... })}>`),
     * while positional calls (`richTipAttrs(key, title, body, meta?, htmlId?)`) omit
     * the leading space (`<span ${richTipAttrs(...)}>`).
     */
    leadingSpace?: boolean;
}

/**
 * Normalize an arbitrary identifier into a safe, lowercase, bounded HTML popover
 * key slug (`[a-z0-9_-]`), defaulting to `'item'` when empty.
 */
export function slugKey(raw: string, maxLength = 48): string {
    const cleaned = (raw || '')
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '');
    if (!cleaned) {
        return 'item';
    }
    if (maxLength > 0 && cleaned.length > maxLength) {
        return cleaned.slice(0, maxLength).replace(/-+$/, '') || 'item';
    }
    return cleaned;
}

/**
 * Backward-compatible alias for `slugKey` used by Activity, Pricing, Chat History,
 * and Orchestrator Attribution tabs (allows longer model/tool keys up to 128 chars).
 */
export function toSafeTipKey(raw: string): string {
    return slugKey(raw, 128);
}

/**
 * Build HTML data attributes for the shared `#acmRichTipPopover` tooltip/popover contract.
 *
 * Supports both:
 * 1. Structured spec object: `richTipAttrs({ key, title, body, meta, htmlId, pin, focusable })`
 *    (returns `' data-popover-key="..." ...'` with leading space by default)
 * 2. Positional arguments: `richTipAttrs(key, title, body, meta?, htmlId?)`
 *    (returns `'data-popover-key="..." ...'` without leading space)
 */
export function richTipAttrs(spec: RichTipSpec): string;
export function richTipAttrs(
    key: string,
    title: string,
    body: string,
    meta?: string,
    htmlId?: string,
): string;
export function richTipAttrs(
    keyOrSpec: string | RichTipSpec,
    title?: string,
    body?: string,
    meta?: string,
    htmlId?: string,
): string {
    const spec: RichTipSpec = typeof keyOrSpec === 'string'
        ? {
            key: keyOrSpec,
            title,
            body,
            meta,
            htmlId,
            leadingSpace: false,
        }
        : keyOrSpec;

    const parts: string[] = [
        `data-popover-key="${esc(spec.key)}"`,
    ];
    if (spec.title) {
        parts.push(`data-tip-title="${esc(spec.title)}"`);
    }
    if (spec.body) {
        parts.push(`data-tip-body="${esc(spec.body)}"`);
    }
    if (spec.meta) {
        parts.push(`data-tip-meta="${esc(spec.meta)}"`);
    }
    if (spec.htmlId) {
        parts.push(`data-tip-html-id="${esc(spec.htmlId)}"`);
    }
    if (spec.pin) {
        parts.push('data-tip-pin="true"');
    }
    if (spec.focusable) {
        parts.push('tabindex="0"');
    }

    const joined = parts.join(' ');
    const leadingSpace = spec.leadingSpace ?? true;
    return leadingSpace && joined ? ` ${joined}` : joined;
}

/**
 * Bilingual convenience wrapper for `richTipAttrs` used by Models and Profile tabs.
 * Evaluates English/Chinese strings through `tBi()` and emits leading-space attributes.
 */
export function richTipBiAttrs(
    key: string,
    titleEn: string,
    titleZh: string,
    bodyEn: string,
    bodyZh: string,
    metaEn?: string,
    metaZh?: string,
    options?: Pick<RichTipSpec, 'htmlId' | 'pin' | 'focusable' | 'leadingSpace'>,
): string {
    const title = tBi(titleEn, titleZh);
    const body = tBi(bodyEn, bodyZh);
    const meta = metaEn || metaZh ? tBi(metaEn || '', metaZh || '') : undefined;
    return richTipAttrs({
        key,
        title,
        body,
        meta,
        ...options,
    });
}

// ─── Time & Size Formatters ──────────────────────────────────────────────────

export interface FormattedDateTimeParts {
    /** Local calendar date (`YYYY-MM-DD`). */
    date: string;
    /** Local wall-clock time (`HH:mm:ss`). */
    time: string;
    /** Full local timestamp (`YYYY-MM-DD HH:mm:ss`). */
    full: string;
}

/** Parse ISO timestamp into local `YYYY-MM-DD` and `HH:mm:ss` parts (`null` when empty, invalid, or pre-2000/epoch-0). */
export function formatDateTimeParts(iso: string): FormattedDateTimeParts | null {
    if (!iso) { return null; }
    try {
        const d = new Date(iso);
        const ms = d.getTime();
        if (isNaN(ms) || ms <= 0 || d.getUTCFullYear() < 2000) { return null; }
        const p = (n: number) => n.toString().padStart(2, '0');
        const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
        const time = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
        return { date, time, full: `${date} ${time}` };
    } catch {
        return null;
    }
}

function isPre2000ValidDate(iso: string): boolean {
    if (!iso) { return false; }
    try {
        const d = new Date(iso);
        const ms = d.getTime();
        return !isNaN(ms) && (ms <= 0 || d.getUTCFullYear() < 2000);
    } catch {
        return false;
    }
}

/**
 * Format ISO timestamp to full `YYYY-MM-DD HH:mm:ss` (local timezone).
 * Rejects epoch-0 / pre-2000 timestamps as `'—'`.
 * Pass `{ escapeInvalid: false }` when feeding plain-text sinks like `richTipAttrs`
 * that escape attributes themselves so `<` is never double-escaped into `&amp;lt;`.
 */
export function formatFullDateTime(iso: string, options?: { escapeInvalid?: boolean }): string {
    if (!iso) { return '—'; }
    const parts = formatDateTimeParts(iso);
    if (parts) { return parts.full; }
    if (isPre2000ValidDate(iso)) { return '—'; }
    return options?.escapeInvalid === false ? iso : esc(iso);
}

/** Format ISO timestamp to `YYYY-MM-DD HH:mm` (local timezone, empty string on empty/invalid/epoch-0). */
export function formatFullDateMinute(iso: string): string {
    const parts = formatDateTimeParts(iso);
    return parts ? `${parts.date} ${parts.time.slice(0, 5)}` : '';
}

/** Format ISO timestamp to locale short date+time (local timezone). */
export function formatTime(iso: string): string {
    if (!iso) { return '—'; }
    try {
        const d = new Date(iso);
        const ms = d.getTime();
        if (isNaN(ms)) { return esc(iso); }
        if (ms <= 0 || d.getUTCFullYear() < 2000) { return '—'; }
        const p = (n: number) => n.toString().padStart(2, '0');
        return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    } catch { return esc(iso); }
}

/** Format ISO timestamp to HH:MM:SS only (local timezone). */
export function formatShortTime(iso: string): string {
    if (!iso) { return '—'; }
    try {
        const d = new Date(iso);
        const ms = d.getTime();
        if (isNaN(ms)) { return iso; }
        if (ms <= 0 || d.getUTCFullYear() < 2000) { return '—'; }
        const p = (n: number) => n.toString().padStart(2, '0');
        return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    } catch { return iso; }
}

/** Format milliseconds to human-readable "Xh Ym Zs". */
export function formatDuration(ms: number): string {
    if (ms < 0) { ms = 0; }
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) { return `${h}h ${m}m ${s}s`; }
    if (m > 0) { return `${m}m ${s}s`; }
    return `${s}s`;
}

/** Format byte count to human-readable size string (e.g. "1.2 MB"). */
export function formatFileSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return '0 B';
    }
    if (bytes < 1024) {
        return `${Math.round(bytes)} B`;
    }
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(bytes >= 10 * 1024 ? 0 : 1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

// ─── Shared OWASP CSV Formula Guard & Real String Redaction (TOS-12 / ISS-024) ──

/**
 * Leading formula, pipe, newline, control, and fullwidth trigger characters:
 * `=`, `+`, `-`, `@`, `|`, `\t`, `\r`, `\n`, C0/C1 controls, and fullwidth `＝ ＋ － ＠ ｜`.
 */
const CSV_DANGEROUS_LEAD_RE = /^[=+\-@|\t\r\n\u0000-\u001F\u007F-\u009F\uFF1D\uFF0B\uFF0D\uFF20\uFF5C]/;

/**
 * Ignorable leading whitespace, C0/C1 controls, NEL (`U+0085`), NBSP (`U+00A0`),
 * Ogham/ideographic spaces (`U+1680`, `U+3000`), and zero-width / bidi format characters.
 */
const CSV_IGNORABLE_PREFIX_RE = /^[\s\u0000-\u0020\u007F-\u00A0\u1680\u2000-\u200F\u2028-\u202F\u205F-\u206F\u3000\uFEFF]+/;

export interface EscapeCsvCellOptions {
    /** Neutralize formula/pipe/control/fullwidth prefixes with a leading `'`. Default: `true`. */
    guardFormula?: boolean;
    /** Wrap clean scalar cells in RFC-4180 double quotes too. Default: `false`. */
    alwaysQuote?: boolean;
}

/**
 * Shared OWASP Unicode-safe RFC-4180 CSV cell escaper used across Requests and Usage & Cost exports.
 * Inspects BOTH the raw string and the leading-ignorable-prefix-stripped string, neutralizing
 * leading `=`, `+`, `-`, `@`, `|`, `\t`, `\r`, `\n`, ASCII/C1 control chars, and fullwidth
 * `＝`, `＋`, `－`, `＠`, `｜` by prefixing `'` inside RFC-4180 double quotes.
 */
export function escapeCsvCell(
    value: unknown,
    guardFormulaOrOptions: boolean | EscapeCsvCellOptions = true,
): string {
    const raw = value === null || value === undefined ? '' : String(value);
    const guardFormula = typeof guardFormulaOrOptions === 'boolean'
        ? guardFormulaOrOptions
        : (guardFormulaOrOptions.guardFormula !== false);
    const alwaysQuote = typeof guardFormulaOrOptions === 'object' && guardFormulaOrOptions !== null
        ? Boolean(guardFormulaOrOptions.alwaysQuote)
        : false;

    const stripped = raw.replace(CSV_IGNORABLE_PREFIX_RE, '');
    const needsPrefix = guardFormula && (
        CSV_DANGEROUS_LEAD_RE.test(raw)
        || CSV_DANGEROUS_LEAD_RE.test(stripped)
    );
    const escaped = raw.replace(/"/g, '""');
    if (needsPrefix) {
        return `"'${escaped}"`;
    }
    if (alwaysQuote || /[",\r\n]/.test(raw)) {
        return `"${escaped}"`;
    }
    return raw;
}

/** Alias matching prototype reference naming (`sanitizeCsvCell`). */
export const sanitizeCsvCell = escapeCsvCell;

/**
 * Real pre-DOM / pre-export string redaction helper (zero reversible CSS `filter: blur(...)`).
 * Replaces sensitive strings with a deterministic masked token or explicit alias when `privacyMasked` is active.
 */
export function redactPrivacyString(
    value: string | null | undefined,
    privacyMasked: boolean,
    fallbackAlias?: string,
): string {
    const clean = (value ?? '').trim();
    if (!privacyMasked) {
        return clean;
    }
    if (!clean) {
        return '';
    }
    if (fallbackAlias && fallbackAlias.trim()) {
        return fallbackAlias.trim();
    }
    return tBi('[Masked]', '[已打码]');
}

/**
 * Redact workspace or filesystem paths via real string substitution (never CSS blur).
 * Preserves safe `~/.gemini/...` home-relative rule paths while replacing user/workspace segments.
 */
export function redactWorkspacePathString(
    rawPath: string | null | undefined,
    privacyMasked: boolean,
    workspaceIndex?: number,
): string {
    const clean = (rawPath ?? '').trim();
    if (!clean) {
        return '';
    }
    if (!privacyMasked) {
        return clean;
    }
    const normalized = clean.replace(/\\/g, '/');
    if (/^~\/\.gemini(?:\/|$)/.test(normalized)) {
        return normalized;
    }
    if (/^<repo>(?:\/|$)/.test(normalized)) {
        return normalized;
    }
    return typeof workspaceIndex === 'number' && Number.isFinite(workspaceIndex) && workspaceIndex > 0
        ? `<workspace-${Math.floor(workspaceIndex)}>`
        : '<workspace>';
}

// ─── Shared Post-Quantization Duration, Median & Monotone Spline Helpers ────

/**
 * Validate non-negative finite seconds BEFORE `* 1000`, quantize to integer milliseconds,
 * and verify `Number.isSafeInteger(ms) && ms >= 0` AFTER `* 1000` (`1e308`, `-0.001`, `NaN` -> `null`).
 */
export function sanitizeDurationMs(rawSeconds: unknown): number | null {
    if (typeof rawSeconds !== 'number' || !Number.isFinite(rawSeconds) || rawSeconds < 0) {
        return null;
    }
    const ms = Math.round(rawSeconds * 1000);
    if (!Number.isSafeInteger(ms) || ms < 0) {
        return null;
    }
    return ms === 0 ? 0 : ms;
}

/**
 * Thresholds for detecting server-buffered pre-TTFT generation where `streamingSeconds`
 * only captures the trailing burst/EOF flush while actual decoding occurred inside `ttftSeconds`
 * (e.g. non-streamed tool-call JSON or hidden thinking emitted in a single chunk).
 * Purely numerical so live calls and compact local-history tuples classify identically.
 */
export const BUFFERED_DECODE_MIN_OUTPUT_TOKENS = 16;
export const BUFFERED_DECODE_HIGH_TPS = 1000;
export const BUFFERED_DECODE_HIGH_TTFT_RATIO = 3;
export const BUFFERED_DECODE_MODERATE_TPS = 600;
export const BUFFERED_DECODE_MODERATE_TTFT_RATIO = 5;

/**
 * Return true when decode-only throughput (`outputTokens / streamingSeconds`) is physically
 * contaminated by pre-TTFT buffering, leaving pure decode speed unmeasurable while model-call
 * E2E speed (`outputTokens / (ttftSeconds + streamingSeconds)`) remains valid.
 */
export function isBufferedTtftDecodeSample(
    outputTokens: number | null | undefined,
    streamingSeconds: number | null | undefined,
    ttftSeconds: number | null | undefined,
): boolean {
    if (
        typeof outputTokens !== 'number' || !Number.isFinite(outputTokens) || outputTokens < BUFFERED_DECODE_MIN_OUTPUT_TOKENS
        || typeof streamingSeconds !== 'number' || !Number.isFinite(streamingSeconds) || streamingSeconds <= 0
        || typeof ttftSeconds !== 'number' || !Number.isFinite(ttftSeconds) || ttftSeconds <= 0
    ) {
        return false;
    }
    const rawDecodeTps = outputTokens / streamingSeconds;
    if (!Number.isFinite(rawDecodeTps) || rawDecodeTps <= 0) {
        return false;
    }
    const ttftToStreamRatio = ttftSeconds / streamingSeconds;
    return (rawDecodeTps >= BUFFERED_DECODE_HIGH_TPS && ttftToStreamRatio >= BUFFERED_DECODE_HIGH_TTFT_RATIO)
        || (rawDecodeTps >= BUFFERED_DECODE_MODERATE_TPS && ttftToStreamRatio >= BUFFERED_DECODE_MODERATE_TTFT_RATIO);
}

/** Compute exact median of finite numeric samples (`null` when empty). */
export function computeMedianNumber(values: readonly number[]): number | null {
    const finite = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
    if (finite.length === 0) {
        return null;
    }
    const mid = Math.floor(finite.length / 2);
    return finite.length % 2 === 1
        ? finite[mid]
        : (finite[mid - 1] + finite[mid]) / 2;
}

export interface SvgPoint2D {
    readonly x: number;
    readonly y: number;
}

/**
 * True Fritsch-Carlson Monotone Cubic Hermite Spline (zero overshoot / zero `<linearGradient>`).
 * Returns `{ line, area }` SVG path strings for flat `fill-opacity="0.15"` washes.
 */
export function fritschCarlsonPath(
    pts: readonly SvgPoint2D[],
    baselineY?: number,
): { line: string; area: string } {
    if (!pts || pts.length === 0) {
        return { line: '', area: '' };
    }
    if (pts.length === 1) {
        return { line: `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`, area: '' };
    }
    const n = pts.length;
    const dx: number[] = [];
    const dy: number[] = [];
    const delta: number[] = [];
    for (let i = 0; i < n - 1; i++) {
        const h = Math.max(1e-6, pts[i + 1].x - pts[i].x);
        dx.push(h);
        const d = pts[i + 1].y - pts[i].y;
        dy.push(d);
        delta.push(d / h);
    }
    const m = new Array<number>(n).fill(0);
    m[0] = delta[0];
    m[n - 1] = delta[n - 2];
    for (let i = 1; i < n - 1; i++) {
        if (delta[i - 1] * delta[i] <= 0) {
            m[i] = 0;
        } else {
            const w1 = 2 * dx[i] + dx[i - 1];
            const w2 = dx[i] + 2 * dx[i - 1];
            m[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i]);
        }
    }
    for (let i = 0; i < n - 1; i++) {
        if (Math.abs(delta[i]) <= 1e-12) {
            m[i] = 0;
            m[i + 1] = 0;
        } else {
            const alpha = m[i] / delta[i];
            const beta = m[i + 1] / delta[i];
            const hyp = Math.hypot(alpha, beta);
            if (hyp > 3) {
                const tau = 3 / hyp;
                m[i] = tau * alpha * delta[i];
                m[i + 1] = tau * beta * delta[i];
            }
        }
    }
    let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
        const h = dx[i] / 3;
        const cp1x = pts[i].x + h;
        const cp1y = pts[i].y + m[i] * h;
        const cp2x = pts[i + 1].x - h;
        const cp2y = pts[i + 1].y - m[i + 1] * h;
        line += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
    }
    const by = typeof baselineY === 'number' && Number.isFinite(baselineY) ? baselineY : pts[0].y;
    const area = `${line} L ${pts[n - 1].x.toFixed(1)} ${by.toFixed(1)} L ${pts[0].x.toFixed(1)} ${by.toFixed(1)} Z`;
    return { line, area };
}

/**
 * Lay out horizontal proportional SVG bar segments with guaranteed post-stroke visual gap (`>= 1px`).
 */
export function layoutGappedSvgSegments<T extends { weight: number; strokeW?: number }>(
    items: readonly T[],
    totalWidth: number,
    minClearGap = 1.5,
): Array<T & { x: number; w: number }> {
    const active = items.filter((it) => typeof it.weight === 'number' && Number.isFinite(it.weight) && it.weight > 0);
    if (active.length === 0 || !(totalWidth > 0)) {
        return [];
    }
    const sumWeight = active.reduce((acc, it) => acc + it.weight, 0);
    if (!(sumWeight > 0)) {
        return [];
    }
    const maxStroke = active.reduce((acc, it) => Math.max(acc, typeof it.strokeW === 'number' ? it.strokeW : 0.6), 0.6);
    const stepGap = Math.max(1 + maxStroke, minClearGap + maxStroke);
    const totalGap = Math.max(0, (active.length - 1) * stepGap);
    const usableW = Math.max(active.length * 1.5, totalWidth - totalGap);
    let cursorX = 0;
    return active.map((it) => {
        const w = Math.max(1.5, (it.weight / sumWeight) * usableW);
        const placed = { ...it, x: cursorX, w };
        cursorX += w + stepGap;
        return placed;
    });
}

/**
 * Tooltip density / quota row budget helpers for status bar hover (issue #63).
 * Pure functions — safe to unit-test without VS Code UI.
 */

import { getLanguage, type Language } from './i18n';
import { getQuotaPoolKey } from './models';
import {
    STATUSBAR_SVG_MAX_DATA_URI,
    STATUSBAR_SVG_MAX_RAW_B64,
} from './core/statusbar-svg';

export { STATUSBAR_SVG_MAX_DATA_URI, STATUSBAR_SVG_MAX_RAW_B64 };

// ─── Types ────────────────────────────────────────────────────────────────────

export type TooltipDensity = 'auto' | 'compact' | 'full';
/** Runtime layout mode. `full` setting maps to `normal` layout with no soft caps. */
export type EffectiveMode = 'compact' | 'normal';

export interface QuotaSelectable {
    model: string;
    label: string;
    quotaInfo?: { remainingFraction: number; resetTime?: string };
    /** Recommended by the current account's live model catalog. */
    isRecommended?: boolean;
    /** Set on a collapsed row: how many models the row's quota pool contains. */
    poolSize?: number;
}

export interface SelectQuotaRowsResult<T extends QuotaSelectable> {
    rows: T[];
    hiddenCount: number;
    total: number;
}

// ─── Budgets ──────────────────────────────────────────────────────────────────

/** Compact: max quota table data rows (excl. header/sep/more). */
export const COMPACT_MAX_QUOTA_ROWS = 3;
/** Normal safety cap for quota table data rows. */
export const NORMAL_MAX_QUOTA_ROWS = 5;
/** Soft physical-line budgets (Markdown lines joined with `  \\n`). */
export const COMPACT_MAX_LINES = 22;
export const NORMAL_MAX_LINES = 32;
/** Session title display-width units (CJK≈2, ASCII≈1). */
export const SESSION_MAX_DISPLAY_WIDTH = 24;
/** Model label display-width units inside the quota table. */
export const LABEL_MAX_DISPLAY_WIDTH = 28;

// ─── Density resolution ───────────────────────────────────────────────────────

/**
 * Resolve effective tooltip mode from user density setting, window zoom,
 * quota row count, and language (bilingual adds virtual pressure).
 *
 * - compact setting → always compact
 * - full setting → normal layout (caller skips soft row/line caps)
 * - auto → compact when zoom≥0.5, or many rows / bilingual pressure
 */
export function resolveEffectiveMode(
    density: TooltipDensity,
    zoomLevel: number,
    quotaRowCount: number,
    lang: Language,
): EffectiveMode {
    if (density === 'compact') {
        return 'compact';
    }
    if (density === 'full') {
        // full = show as much as possible; only hard CTA safety is applied by caller
        return 'normal';
    }

    // auto
    const bilingualPenalty = lang === 'both' ? 1 : 0;
    if (zoomLevel >= 0.5) {
        return 'compact';
    }
    if (zoomLevel > 0 && quotaRowCount > 4) {
        return 'compact';
    }
    if (quotaRowCount + bilingualPenalty * 2 > 8) {
        return 'compact';
    }
    return 'normal';
}

/**
 * Max quota data rows for the given density + effective mode.
 * `full` density never truncates (Infinity).
 */
export function getMaxQuotaRows(density: TooltipDensity, mode: EffectiveMode): number {
    if (density === 'full') {
        return Number.POSITIVE_INFINITY;
    }
    return mode === 'compact' ? COMPACT_MAX_QUOTA_ROWS : NORMAL_MAX_QUOTA_ROWS;
}

/**
 * Soft line budget. `full` density has no soft cap.
 */
export function getLineBudget(density: TooltipDensity, mode: EffectiveMode): number {
    if (density === 'full') {
        return Number.POSITIVE_INFINITY;
    }
    return mode === 'compact' ? COMPACT_MAX_LINES : NORMAL_MAX_LINES;
}

// ─── Quota row selection ──────────────────────────────────────────────────────

/**
 * Select quota rows for the tooltip table:
 * 1. Collapse models that share a quota pool (getQuotaPoolKey) into one row
 * 2. Representative: current model, then live recommendation, then newest generation, then label
 * 3. Current model's pool first; remaining by remainingFraction ascending
 * 4. Stable label localeCompare on leftover ties
 *
 * Returns truncated rows + hiddenCount (0 when maxRows is infinite / ≥ total).
 * `total` is the number of pools after collapse, not the raw model count.
 */
export function selectQuotaRows<T extends QuotaSelectable>(
    models: T[],
    currentId: string,
    maxRows: number,
    lang: Language = getLanguage(),
): SelectQuotaRowsResult<T> {
    const withQ = models.filter(m => !!m.quotaInfo);

    const seenModel = new Set<string>();
    const unique: T[] = [];
    for (const m of withQ) {
        if (seenModel.has(m.model)) {
            continue;
        }
        seenModel.add(m.model);
        unique.push(m);
    }

    const groups = new Map<string, T[]>();
    for (const m of unique) {
        const key = getQuotaPoolKey(m.model, m.quotaInfo?.resetTime);
        const list = groups.get(key);
        if (list) {
            list.push(m);
        } else {
            groups.set(key, [m]);
        }
    }

    const ordered: T[] = [];
    for (const members of groups.values()) {
        const rep = pickPoolRepresentative(members, currentId);
        ordered.push(annotatePoolLabel(rep, members.length, lang));
    }

    ordered.sort((a, b) => {
        const aCur = !!currentId && a.model === currentId;
        const bCur = !!currentId && b.model === currentId;
        if (aCur !== bCur) {
            return aCur ? -1 : 1;
        }
        const df = (a.quotaInfo!.remainingFraction) - (b.quotaInfo!.remainingFraction);
        if (df !== 0) {
            return df;
        }
        const dGen = generationScore(b.label) - generationScore(a.label);
        if (dGen !== 0) {
            return dGen;
        }
        return a.label.localeCompare(b.label);
    });

    const total = ordered.length;
    if (!Number.isFinite(maxRows) || maxRows < 0 || maxRows >= total) {
        return { rows: ordered, hiddenCount: 0, total };
    }
    const limit = Math.max(0, Math.floor(maxRows));
    const rows = ordered.slice(0, limit);
    return { rows, hiddenCount: Math.max(0, total - rows.length), total };
}

function pickPoolRepresentative<T extends QuotaSelectable>(members: T[], currentId: string): T {
    if (currentId) {
        const current = members.find(m => m.model === currentId);
        if (current) {
            return current;
        }
    }
    return [...members].sort((a, b) => {
        const recommended = Number(!!b.isRecommended) - Number(!!a.isRecommended);
        if (recommended !== 0) { return recommended; }
        const dg = generationScore(b.label) - generationScore(a.label);
        if (dg !== 0) {
            return dg;
        }
        return a.label.localeCompare(b.label);
    })[0];
}

/** Numeric generation first; Hydrogen succeeds Carbon then Argon within Gemini 4. */
function generationScore(label: string): number {
    const m = /(?:^|\s)(\d+)(?:\.(\d+))?(?=\s|$|\()/.exec(label);
    if (!m) {
        return 0;
    }
    // Fractional tie-breaks keep a future 4.1 ahead of Hydrogen. Match complete
    // names and known effort labels so Carbonated/Highest cannot inherit it.
    const clean = label.trim().replace(/（/g, '(').replace(/）/g, ')');
    const fourEffort = '(?:low|medium|high|xhigh|extra(?:[\\s_-]+high)?|低|中|高|超高|极高)';
    const threeEffort = '(?:low|medium|high|低|中|高)';
    const neon = new RegExp(`^gemini\\s+4\\s+neon(?:\\s+${fourEffort}|\\s*\\(\\s*${fourEffort}(?:\\s*\\/\\s*${fourEffort})?\\s*\\))?(?:\\s+\\(M\\d+\\))?$`, 'i').test(clean);
    const carbon = new RegExp(`^gemini\\s+4\\s+carbon(?:\\s+${threeEffort}|\\s*\\(\\s*${threeEffort}(?:\\s*\\/\\s*${threeEffort})?\\s*\\))?(?:\\s+\\(M\\d+\\))?$`, 'i').test(clean);
    const hydrogen = new RegExp(`^gemini\\s+4\\s+hydrogen(?:\\s+${fourEffort}|\\s*\\(\\s*${fourEffort}(?:\\s*\\/\\s*${fourEffort})?\\s*\\))?(?:\\s+\\(M\\d+\\))?$`, 'i').test(clean);
    return Number(m[1]) * 1000 + Number(m[2] || 0) + (neon ? 0.85 : hydrogen ? 0.75 : carbon ? 0.5 : 0);
}

/** Suffix marking how many models a collapsed pool row stands for, e.g. " · 11 models" / " · 11 个模型". */
export function poolSizeSuffix(poolSize: number, lang: Language = getLanguage()): string {
    if (poolSize <= 1) {
        return '';
    }
    return lang === 'zh' ? ` · ${poolSize} 个模型` : ` · ${poolSize} models`;
}

function annotatePoolLabel<T extends QuotaSelectable>(rep: T, poolSize: number, lang: Language = getLanguage()): T {
    const suffix = poolSizeSuffix(poolSize, lang);
    if (!suffix) {
        return rep;
    }
    // Carry the size separately as well. The renderer truncates labels to a fixed display width,
    // and "Claude Opus 4.6 (Thinking) · 3 models" is wider than that budget — appending first would
    // let the count be the part that gets cut, turning a 3-model pool row into something that reads
    // like a single model. The renderer trims the base label to fit AROUND the suffix instead.
    return { ...rep, label: `${rep.label}${suffix}`, poolSize };
}

// ─── Display-width truncation & Atomic Hover Line Guards ──────────────────────

const OSC_8_HYPERLINK_RE = /(?:\x1b\]|\x9d)8;[^\x07\x9c]*?(?:\x07|\x1b\\|\x9c)/g;
const OSC_OTHER_RE = /(?:\x1b\]|\x9d)[^\x07\x1b\x9c]*(?:\x07|\x1b\\|\x9c|$)/g;
const DCS_APC_RE = /(?:\x1b[PX^_]|[\x90\x98\x9e\x9f])[\s\S]*?(?:\x1b\\|\x9c|\x07|$)/g;
const CSI_RE = /(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]?/g;
const ESC_TWO_BYTE_RE = /\x1b[@-Z\\-_]/g;

const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const ZERO_WIDTH_CLUSTER_RE = /^[\p{Mark}\p{Cf}\u200D\uFE00-\uFE0F]+$/u;
const REGIONAL_INDICATOR_PAIR_RE = /\p{Regional_Indicator}{2}/u;
const KEYCAP_CLUSTER_RE = /[0-9#*]\uFE0F?\u20E3/u;
const EMOJI_OR_VS16_CLUSTER_RE = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F]/u;
const BMP_DOUBLE_WIDTH_SYMBOL_RE = /[\u2190-\u21FF\u2300-\u23FF\u2460-\u24FF\u25A0-\u25FF\u2600-\u27BF\u2B00-\u2BFF]/u;
const WIDE_EAST_ASIAN_RE = /[\u1100-\u115F\u2329-\u232A\u2630-\u2637\u268A-\u268F\u2E80-\u2E99\u2E9B-\u2EF3\u2F00-\u2FD5\u2FF0-\u303E\u3041-\u3096\u3099-\u30FF\u3105-\u312F\u3131-\u318E\u3190-\u31E5\u31EF-\u321E\u3220-\u3247\u3250-\uA48C\uA490-\uA4C6\uA960-\uA97C\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE52\uFE54-\uFE66\uFE68-\uFE6B\uFF01-\uFF60\uFFE0-\uFFE6\u{16FE0}-\u{16FE4}\u{16FF0}-\u{16FF6}\u{17000}-\u{18CD5}\u{18CFF}-\u{18D1E}\u{18D80}-\u{18DF2}\u{1AFF0}-\u{1AFF3}\u{1AFF5}-\u{1AFFB}\u{1AFFD}-\u{1AFFE}\u{1B000}-\u{1B122}\u{1B132}\u{1B150}-\u{1B152}\u{1B155}\u{1B164}-\u{1B167}\u{1B170}-\u{1B2FB}\u{1D300}-\u{1D356}\u{1D360}-\u{1D376}\u{1F200}-\u{1F202}\u{1F210}-\u{1F23B}\u{1F240}-\u{1F248}\u{1F250}-\u{1F251}\u{1F260}-\u{1F265}\u{20000}-\u{2FFFD}\u{30000}-\u{3FFFD}]/u;

/** True when a line embeds a `data:image/svg+xml;base64,` SVG image (must NEVER be mid-sliced). */
export function isAtomicDataUriLine(line: string): boolean {
    return /data:image\/svg\+xml;base64,/i.test(line);
}

/** True when a line embeds a registered `command:antigravity-context-monitor.` link (must NEVER be mid-sliced). */
export function isAtomicCommandLinkLine(line: string): boolean {
    return /command:antigravity-context-monitor\./.test(line);
}

/** True when a hover line carries an atomic Data URI or registered `command:` deep link. */
export function isAtomicHoverLine(line: string): boolean {
    return isAtomicDataUriLine(line) || isAtomicCommandLinkLine(line);
}

function stripEscapeWrappersForWidth(text: string): string {
    if (!text.includes('\x1b') && !/[\x90\x98\x9b\x9d\x9e\x9f]/.test(text)) {
        return text;
    }
    return text
        .replace(OSC_8_HYPERLINK_RE, '')
        .replace(OSC_OTHER_RE, '')
        .replace(DCS_APC_RE, '')
        .replace(CSI_RE, '')
        .replace(ESC_TWO_BYTE_RE, '');
}

function graphemeClusterDisplayColumns(cluster: string): number {
    if (!cluster || ZERO_WIDTH_CLUSTER_RE.test(cluster)) {
        return 0;
    }
    if (
        WIDE_EAST_ASIAN_RE.test(cluster)
        || REGIONAL_INDICATOR_PAIR_RE.test(cluster)
        || KEYCAP_CLUSTER_RE.test(cluster)
        || EMOJI_OR_VS16_CLUSTER_RE.test(cluster)
        || BMP_DOUBLE_WIDTH_SYMBOL_RE.test(cluster)
    ) {
        return 2;
    }
    return 1;
}

/**
 * Unified `Intl.Segmenter` grapheme-cluster display width (`ARCHITECTURE_DEV_SPEC.md` §7.6, `CC-45`, `XP-22`):
 * - `0` columns for ANSI CSI / OSC-8 escape wrappers, ZWJ (`\u200D`), and combining marks (`\p{Mark}`)
 * - `2` columns for East Asian `W`/`F`, `\p{Extended_Pictographic}` & `\p{Emoji_Presentation}`,
 *   Regional-Indicator flag pairs (`🇦🇺`), keycap sequences (`1️⃣`), VS16 sequences (`⚠️`), and BMP UI symbols
 * - `1` column for ASCII / narrow graphemes (including `e\u0301` or halfwidth katakana `ｶ`)
 */
export function measureDisplayWidth(text: string): number {
    if (!text) {
        return 0;
    }
    const visible = stripEscapeWrappersForWidth(text);
    let w = 0;
    for (const { segment } of GRAPHEME_SEGMENTER.segment(visible)) {
        w += graphemeClusterDisplayColumns(segment);
    }
    return w;
}

/**
 * Truncate by grapheme display width units; appends `…` when clipped.
 * Protects atomic `data:image/svg+xml;base64,` and `command:antigravity-context-monitor.` lines untouched!
 */
export function truncateByDisplayWidth(text: string, maxUnits: number): string {
    if (isAtomicHoverLine(text)) {
        return text;
    }
    if (maxUnits <= 0) {
        return '';
    }
    const clean = stripEscapeWrappersForWidth(text);
    if (measureDisplayWidth(clean) <= maxUnits) {
        return clean;
    }
    const ellipsis = '…';
    const ellipsisWidth = 1;
    if (maxUnits <= ellipsisWidth) {
        return ellipsis;
    }
    const budget = maxUnits - ellipsisWidth;
    let w = 0;
    let out = '';
    for (const { segment } of GRAPHEME_SEGMENTER.segment(clean)) {
        const cw = graphemeClusterDisplayColumns(segment);
        if (w + cw > budget) {
            break;
        }
        out += segment;
        w += cw;
    }
    return out + ellipsis;
}

// ─── Line budget + CTA ────────────────────────────────────────────────────────

const CTA_MARKER = '$(link-external)';

/**
 * True when a line is the status-bar CTA (click to view details).
 */
export function isCtaLine(line: string): boolean {
    return line.includes(CTA_MARKER);
}

/** Quota section title: ⚡ Model Quota / 模型配额 (optionally with shown/total). */
export function isQuotaSectionTitle(line: string): boolean {
    return line.includes('⚡')
        && (/Model Quota/i.test(line) || /模型配额/.test(line));
}

/**
 * "… and N more quota pools" / "… 还有 N 个配额池" fold hint.
 * The older "more models" / "个模型" wording is still accepted: this predicate is what protects the
 * quota block from being folded away, and it must keep working if it ever sees a line rendered by a
 * different version of the text.
 */
export function isQuotaMoreLine(line: string): boolean {
    if (/more (?:quota pools|models)/i.test(line)) {
        return true;
    }
    return /还有/.test(line) && /(配额池|模型)/.test(line);
}

function isMarkdownTableLine(line: string): boolean {
    return line.trimStart().startsWith('|');
}

function isSeparatorLine(line: string): boolean {
    return /^—+$/.test(line.trim());
}

/**
 * Locate CTA block at end: optional separator + CTA line(s).
 * Returns start index of the block (or lines.length if none).
 */
export function findCtaBlockStart(lines: string[]): number {
    let ctaStart = lines.length;
    for (let i = lines.length - 1; i >= 0; i--) {
        if (isCtaLine(lines[i])) {
            ctaStart = i;
            if (i > 0 && isSeparatorLine(lines[i - 1])) {
                ctaStart = i - 1;
            }
            break;
        }
    }
    return ctaStart;
}

/**
 * Find protected quota table range [start, endExclusive) inside `lines[0..bodyEnd)`.
 * Protected: section title + empty + header + sep + data rows + empty + optional "N more".
 * Does NOT include plan / earliest-reset / credits (those remain foldable P1–P2).
 */
export function findQuotaTableRange(
    lines: string[],
    bodyEnd: number = lines.length,
): { start: number; end: number } | null {
    let titleIdx = -1;
    for (let i = 0; i < bodyEnd; i++) {
        if (isQuotaSectionTitle(lines[i])) {
            titleIdx = i;
        }
    }
    if (titleIdx < 0) {
        return null;
    }

    let end = titleIdx + 1;
    let sawTable = false;
    while (end < bodyEnd) {
        const line = lines[end];
        if (line.trim() === '') {
            end++;
            continue;
        }
        if (isMarkdownTableLine(line)) {
            sawTable = true;
            end++;
            continue;
        }
        if (isQuotaMoreLine(line)) {
            end++;
            break;
        }
        // Non-table content after title (or after table) ends the protected block
        break;
    }

    // Title alone without any table is still protected (caller may be mid-build),
    // but prefer keeping at least title when present.
    if (!sawTable && end === titleIdx + 1) {
        // allow a single trailing empty after title
        if (end < bodyEnd && lines[end].trim() === '') {
            end++;
        }
    }
    return { start: titleIdx, end };
}

/**
 * Fold priority for non-protected lines (higher = drop first).
 * Aligns with issue63 design §3.3.2 P0–P4.
 *
 * P4 (4): modelOutput / toolResults / compressing multi-line details / estDelta / hint
 * P3 (3): checkpoint block / imageGen
 * P2 (2): plan/tier, bare separators
 * P1 (1): earliest/current reset, AI credits
 * P0 (0): title / model / session / core usage — keep until final tail-cut
 */
export function lineFoldPriority(line: string): number {
    const t = line.trim();
    if (!t) {
        return 2;
    }
    if (isSeparatorLine(t)) {
        return 2;
    }

    // P4 — detail rows dropped first
    if (/^📤/.test(t) || /^🔧/.test(t)) {
        return 4;
    }
    if (/^💡/.test(t)) {
        return 4;
    }
    if (/^📏/.test(t)) {
        return 4;
    }
    // Indented sub-details (before/after/drop, checkpoint fields, multi-line totals)
    if (/^\s{2,}\S/.test(line) && !isMarkdownTableLine(line)) {
        return 4;
    }

    // P3 — checkpoint / image gen
    if (/^📎/.test(t)) {
        return 3;
    }
    if (/^📷/.test(t)) {
        return 3;
    }

    // P2 — plan
    if (/^👤/.test(t)) {
        return 2;
    }

    // P1 — reset / credits (kept longer than P3/P4)
    if (/^🔔/.test(t) || /^⏳/.test(t)) {
        return 1;
    }
    if (/AI Credits|AI 积分|Credits expire|积分到期/.test(t) || (/^⚡/.test(t) && !isQuotaSectionTitle(line))) {
        return 1;
    }

    // P0 — core context lines
    return 0;
}

/**
 * Compact-equivalent extra drops on non-protected lines after P3/P4 are gone.
 * Mirrors compact layout: drop remaining multi-line usage breakdown pieces
 * that compact would merge or omit (limit/usage/remaining/steps long form,
 * "Total Context Used" label-only line when a value line may remain, etc.).
 */
function isCompactFoldableExtra(line: string): boolean {
    const t = line.trim();
    if (!t || isSeparatorLine(t)) {
        return true;
    }
    // Long-form usage breakdown present only in normal layout
    if (/^📦/.test(t) || /^📐/.test(t) || /^🔢/.test(t)) {
        return true;
    }
    // "Total Context Used:" header without inline numbers (value is next indented line, already P4)
    if (/^📥/.test(t) && t.endsWith(':')) {
        return true;
    }
    // Usage % as its own line (compact merges into used/limit)
    if (/^📊/.test(t) && !/Context Window|上下文窗口/.test(t)) {
        return true;
    }
    // Model / session as separate lines — compact merges; keep one if needed via P0 tail-cut
    if (/^🤖/.test(t) && t.includes(':') && !t.includes('·')) {
        return true;
    }
    if (/^📝/.test(t) && t.includes(':') && !t.includes('·')) {
        return true;
    }
    return false;
}

/**
 * Ensure the tooltip ends with CTA. If CTA is missing, append `ctaLine`.
 * If multiple CTAs exist, keep only the last and drop earlier ones.
 */
export function ensureCtaLast(lines: string[], ctaLine: string): string[] {
    const body = lines.filter(l => !isCtaLine(l));
    // Drop trailing separator immediately before re-adding CTA block if present
    while (body.length > 0 && isSeparatorLine(body[body.length - 1])) {
        body.pop();
    }
    return [...body, '——————————', ctaLine];
}

/**
 * Soft line budget with protected segments.
 *
 * Never drops:
 * - CTA block (separator + click-to-view)
 * - Quota table block (title + header + sep + data rows + optional "N more")
 *
 * When over budget, fold non-protected content by design priority:
 * 1. Drop P4 then P3 (checkpoint, estDelta, imageGen, multi-line details)
 * 2. Compact-equivalent fold on remaining non-protected (auto-downgrade)
 * 3. Tail-truncate remaining non-protected lines (from end)
 *
 * If protected + CTA alone exceed maxLines, still keep them (hard guarantee).
 */
export function applyLineBudget(lines: string[], maxLines: number): string[] {
    if (!Number.isFinite(maxLines) || lines.length <= maxLines) {
        return lines;
    }

    const ctaStart = findCtaBlockStart(lines);
    const body = lines.slice(0, ctaStart);
    const ctaPart = lines.slice(ctaStart);

    const quotaRange = findQuotaTableRange(body, body.length);
    const protectedSet = new Set<number>();
    if (quotaRange) {
        for (let i = quotaRange.start; i < quotaRange.end; i++) {
            protectedSet.add(i);
        }
    }

    const keep = body.map(() => true);

    const keptCount = (): number => {
        let n = 0;
        for (let i = 0; i < body.length; i++) {
            if (keep[i]) {
                n++;
            }
        }
        return n + ctaPart.length;
    };

    const dropIf = (predicate: (line: string, index: number) => boolean): void => {
        // Drop from the end so higher content stays when ties
        for (let i = body.length - 1; i >= 0 && keptCount() > maxLines; i--) {
            if (!keep[i] || protectedSet.has(i)) {
                continue;
            }
            if (predicate(body[i], i)) {
                keep[i] = false;
            }
        }
    };

    // Phase 1: structured fold P4 → P3 → P2 → P1
    for (const priority of [4, 3, 2, 1]) {
        if (keptCount() <= maxLines) {
            break;
        }
        dropIf(line => lineFoldPriority(line) === priority);
    }

    // Phase 2: compact-equivalent fold on leftover non-protected (auto-downgrade)
    if (keptCount() > maxLines) {
        dropIf(line => isCompactFoldableExtra(line) || lineFoldPriority(line) >= 1);
    }

    // Phase 3: tail-truncate any remaining non-protected (including P0 details)
    if (keptCount() > maxLines) {
        dropIf(() => true);
    }

    const result: string[] = [];
    for (let i = 0; i < body.length; i++) {
        if (keep[i]) {
            result.push(body[i]);
        }
    }
    // Collapse runs of blank / separator noise after aggressive drops
    return collapseRedundantSeparators([...result, ...ctaPart]);
}

/**
 * Remove consecutive pure separators and leading/double blanks without
 * touching table structure or CTA.
 */
function collapseRedundantSeparators(lines: string[]): string[] {
    const out: string[] = [];
    for (const line of lines) {
        const prev = out.length > 0 ? out[out.length - 1] : undefined;
        if (prev !== undefined) {
            if (isSeparatorLine(line) && isSeparatorLine(prev)) {
                continue;
            }
            if (line.trim() === '' && prev.trim() === '') {
                continue;
            }
        }
        out.push(line);
    }
    return out;
}

/**
 * Parse density setting string safely.
 */
export function parseTooltipDensity(value: unknown): TooltipDensity {
    if (value === 'compact' || value === 'full' || value === 'auto') {
        return value;
    }
    return 'auto';
}

// ─── Priority-Tiered Section Budget (v1.17.3+) ───────────────────────────────
// Modern structured budgeting for MarkdownString hover sections (P0..P5),
// replacing fragile post-hoc emoji regex slicing while preserving legacy helpers above.

/** Semantic priority tier for hover sections (0 = P0 always kept; 5 = P5 dropped first). */
export type HoverSectionPriority = 0 | 1 | 2 | 3 | 4 | 5;

export interface HoverSection {
    /** Stable section identifier (e.g. 'header', 'context', 'latest-call', 'session-kpi', 'quota', 'alerts', 'footer'). */
    id: string;
    /** Priority tier: 0 = never dropped, 1..5 = dropped from highest number first when over budget. */
    priority: HoverSectionPriority;
    /** Rendered Markdown lines for this section (excluding inter-section dividers). */
    lines: string[];
    /** Optional shorter fallback lines used before dropping this section when space is tight. */
    compactLines?: string[];
    /** Optional Unicode `▰▱` fallback lines used when atomic Base64 SVG budget fallback triggers. */
    nonSvgLines?: string[];
    /** When true, always kept and pinned at the bottom of the rendered hover (e.g. Footer Action Bar). */
    pinBottom?: boolean;
}

export interface SectionBudgetResult {
    sections: HoverSection[];
    droppedIds: string[];
    compactedIds: string[];
    totalLines: number;
    budget: number;
}

/** Visual line budgets for section-based hover rendering (at default zoom <= 0). */
export const SECTION_COMPACT_MAX_LINES = 14;
export const SECTION_NORMAL_MAX_LINES = 20;
export const SECTION_FULL_MAX_LINES = 20;

const SECTION_MIN_LINES_COMPACT = 10;
const SECTION_MIN_LINES_NORMAL = 14;
const SECTION_MIN_LINES_FULL = 16;

/**
 * Compute zoom-aware section line budget for the hover tooltip.
 *
 * - `compact` (or effective `compact` mode): <= 14 lines (tightens down to 10 on high zoom)
 * - `auto` + `normal`: <= 22 lines (tightens down to 16 on high zoom)
 * - `full`: <= 32 lines (tightens down to 24 on high zoom)
 */
export function getSectionLineBudget(
    density: TooltipDensity,
    mode: EffectiveMode,
    zoomLevel = 0,
): number {
    const zoomPenalty = Number.isFinite(zoomLevel) && zoomLevel > 0
        ? Math.min(8, Math.round(zoomLevel * 2))
        : 0;

    if (density === 'compact' || (density === 'auto' && mode === 'compact')) {
        return Math.max(SECTION_MIN_LINES_COMPACT, SECTION_COMPACT_MAX_LINES - zoomPenalty);
    }
    if (density === 'full') {
        return Math.max(SECTION_MIN_LINES_FULL, SECTION_FULL_MAX_LINES - zoomPenalty);
    }
    return Math.max(SECTION_MIN_LINES_NORMAL, SECTION_NORMAL_MAX_LINES - zoomPenalty);
}

/**
 * Count total rendered visual lines across non-empty sections, including inter-section dividers.
 */
export function countSectionLines(
    sections: readonly HoverSection[],
    separatorCost = 1,
): number {
    let sectionCount = 0;
    let total = 0;
    for (const section of sections) {
        if (section.lines.length === 0) { continue; }
        sectionCount++;
        total += section.lines.length;
    }
    if (sectionCount > 1 && separatorCost > 0) {
        total += (sectionCount - 1) * separatorCost;
    }
    return total;
}

/**
 * Apply priority-tiered budgeting to semantic hover sections (`P0..P5`).
 *
 * Guarantees:
 * - Empty sections are removed without emitting empty dividers.
 * - `pinBottom` sections (e.g. Footer Action Bar) are always kept and placed last.
 * - `P0` sections are never dropped.
 * - When over `budget`, walks priorities `P5 -> P1`: first tries `compactLines`
 *   (from bottom to top within the tier), then drops sections of that tier (bottom to top).
 */
export function applySectionBudget(
    sections: readonly HoverSection[],
    budget: number,
    separatorCost = 1,
): SectionBudgetResult {
    const body: HoverSection[] = [];
    const pinned: HoverSection[] = [];
    for (const section of sections) {
        const cleanLines = section.lines.filter(l => l.trim().length > 0);
        if (cleanLines.length === 0) { continue; }
        const cleanCompact = section.compactLines
            ? section.compactLines.filter(l => l.trim().length > 0)
            : undefined;
        const copy: HoverSection = {
            ...section,
            lines: cleanLines,
            ...(cleanCompact && cleanCompact.length > 0 ? { compactLines: cleanCompact } : { compactLines: undefined }),
        };
        if (copy.pinBottom) {
            pinned.push(copy);
        } else {
            body.push(copy);
        }
    }

    const active = body.map(() => true);
    const compactedIds: string[] = [];
    const droppedIds: string[] = [];

    const currentSections = (): HoverSection[] => {
        const out: HoverSection[] = [];
        for (let i = 0; i < body.length; i++) {
            if (active[i]) { out.push(body[i]); }
        }
        return [...out, ...pinned];
    };

    const currentLineCount = (): number => countSectionLines(currentSections(), separatorCost);

    if (Number.isFinite(budget) && budget >= 0 && currentLineCount() > budget) {
        for (const tier of [5, 4, 3, 2, 1] as const) {
            if (currentLineCount() <= budget) { break; }
            // Pass A: compact eligible sections in this tier (bottom-to-top) before dropping.
            for (let i = body.length - 1; i >= 0 && currentLineCount() > budget; i--) {
                if (!active[i] || body[i].priority !== tier) { continue; }
                const compact = body[i].compactLines;
                if (compact && compact.length > 0 && compact.length < body[i].lines.length) {
                    body[i] = { ...body[i], lines: compact, compactLines: undefined };
                    compactedIds.push(body[i].id);
                }
            }
            // Pass B: drop sections in this tier (bottom-to-top) if still over budget.
            for (let i = body.length - 1; i >= 0 && currentLineCount() > budget; i--) {
                if (!active[i] || body[i].priority !== tier) { continue; }
                active[i] = false;
                const compactIdx = compactedIds.indexOf(body[i].id);
                if (compactIdx >= 0) {
                    compactedIds.splice(compactIdx, 1);
                }
                droppedIds.push(body[i].id);
            }
        }
        // Final safeguard: if protected P0 sections alone exceed budget, compact P0 sections
        // that provide compactLines (bottom-to-top) without ever dropping a P0 section.
        for (let i = body.length - 1; i >= 0 && currentLineCount() > budget; i--) {
            if (!active[i] || body[i].priority !== 0) { continue; }
            const compact = body[i].compactLines;
            if (compact && compact.length > 0 && compact.length < body[i].lines.length) {
                body[i] = { ...body[i], lines: compact, compactLines: undefined };
                compactedIds.push(body[i].id);
            }
        }
    }

    const finalSections = currentSections();
    return {
        sections: finalSections,
        droppedIds,
        compactedIds,
        totalLines: countSectionLines(finalSections, separatorCost),
        budget,
    };
}

/**
 * Join lines within a single hover section while preserving valid GFM tables:
 * - Inserts a blank line before a GFM table block when preceded by prose so VS Code renders the table.
 * - Joins consecutive GFM table lines (`| ...`) with plain `\n`.
 * - Joins prose lines with `  \n` for explicit Markdown soft line breaks.
 */
function joinHoverSectionLines(lines: readonly string[]): string {
    const out: string[] = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const isTable = isMarkdownTableLine(line);
        if (i === 0) {
            out.push(line);
            continue;
        }
        const prevIsTable = isMarkdownTableLine(lines[i - 1]);
        if (isTable && prevIsTable) {
            out.push('\n', line);
        } else if (isTable && !prevIsTable) {
            out.push('\n\n', line);
        } else if (!isTable && prevIsTable) {
            out.push('\n\n', line);
        } else {
            out.push('  \n', line);
        }
    }
    return out.join('');
}

/**
 * Render ordered hover sections into a single VS Code MarkdownString payload.
 */
export function renderHoverSections(
    sections: readonly HoverSection[],
    divider = '\n\n---\n\n',
): string {
    return sections
        .filter(s => s.lines.length > 0)
        .map(s => joinHoverSectionLines(s.lines))
        .join(divider);
}

function renderCompactHoverSections(sections: readonly HoverSection[]): string {
    const nonEmpty = sections.filter(s => s.lines.length > 0);
    if (nonEmpty.length === 0) {
        return '';
    }
    const out: string[] = [joinHoverSectionLines(nonEmpty[0].lines)];
    for (let i = 1; i < nonEmpty.length; i++) {
        const prevLines = nonEmpty[i - 1].lines;
        const prevLast = prevLines[prevLines.length - 1] ?? '';
        // After a GFM table block (`| ... |`), `\n---\n` is a valid CommonMark thematic break (1 extra line).
        // After prose, `\n\n---\n` prevents Setext H2 parsing while saving the trailing blank line (2 extra lines).
        out.push(isMarkdownTableLine(prevLast) ? '\n---\n' : '\n\n---\n');
        out.push(joinHoverSectionLines(nonEmpty[i].lines));
    }
    return out.join('');
}

function countTotalMarkdownLines(markdown: string): number {
    return markdown.length === 0 ? 0 : markdown.split('\n').length;
}

/** Default physical line ceiling (<= 20 total Markdown lines including dividers/blank lines). */
export const TOOLTIP_MAX_LINES = 20;
/** Hard character ceiling on compact / text-only VS Code MarkdownString hover tooltips. */
export const TOOLTIP_MAX_CHARS = 3500;
/** Hard character ceiling on rich Base64-SVG VS Code MarkdownString hover tooltips (`ARCHITECTURE_DEV_SPEC.md` §7.4). */
export const TOOLTIP_MAX_CHARS_SVG = 5200;

export interface MarkdownSvgPayloadMetrics {
    readonly svgCount: number;
    readonly rawB64Chars: number;
    readonly dataUriChars: number;
}

const DATA_URI_SVG_EXTRACT_RE = /data:image\/svg\+xml;base64,([A-Za-z0-9+/=]*)/gi;

/** Measure combined raw Base64 payload and complete `data:image/svg+xml;base64,...` Data URI lengths. */
export function measureMarkdownSvgBudgets(markdown: string): MarkdownSvgPayloadMetrics {
    if (!markdown || !markdown.includes('data:image/')) {
        return { svgCount: 0, rawB64Chars: 0, dataUriChars: 0 };
    }
    let svgCount = 0;
    let rawB64Chars = 0;
    let dataUriChars = 0;
    DATA_URI_SVG_EXTRACT_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = DATA_URI_SVG_EXTRACT_RE.exec(markdown)) !== null) {
        svgCount += 1;
        rawB64Chars += (match[1] ?? '').length;
        dataUriChars += match[0].length;
    }
    return { svgCount, rawB64Chars, dataUriChars };
}

function sectionsContainSvgDataUri(sections: readonly HoverSection[]): boolean {
    return sections.some(s => s.lines.some(isAtomicDataUriLine));
}

function convertSectionsToNonSvgFallback(sections: readonly HoverSection[]): {
    fallbackSections: HoverSection[];
    fallbackIds: string[];
} {
    const fallbackIds: string[] = [];
    const fallbackSections: HoverSection[] = [];
    for (const sec of sections) {
        if (!sec.lines.some(isAtomicDataUriLine)) {
            const cleanCompact = sec.compactLines?.filter(l => !isAtomicDataUriLine(l));
            fallbackSections.push({
                ...sec,
                lines: [...sec.lines],
                ...(cleanCompact && cleanCompact.length > 0 ? { compactLines: cleanCompact } : { compactLines: undefined }),
                nonSvgLines: undefined,
            });
            continue;
        }
        fallbackIds.push(sec.id);
        const cleanCompact = sec.compactLines?.filter(l => !isAtomicDataUriLine(l));
        const cleanNonSvg = sec.nonSvgLines?.filter(l => !isAtomicDataUriLine(l));
        const replacement = (cleanCompact && cleanCompact.length > 0)
            ? cleanCompact
            : (cleanNonSvg && cleanNonSvg.length > 0)
                ? cleanNonSvg
                : sec.lines.filter(l => !isAtomicDataUriLine(l));
        if (replacement.length > 0) {
            fallbackSections.push({
                ...sec,
                lines: [...replacement],
                compactLines: cleanCompact && cleanCompact.length > 0 && cleanCompact !== replacement
                    ? [...cleanCompact]
                    : undefined,
                nonSvgLines: undefined,
            });
        }
    }
    return { fallbackSections, fallbackIds };
}

export interface TooltipBudgetOptions {
    /** Visual line budget including inter-section dividers (defaults to `SECTION_NORMAL_MAX_LINES`). */
    lineBudget?: number;
    /** Hard cap on total rendered Markdown lines including dividers/blank lines (defaults to `TOOLTIP_MAX_LINES` = 20). */
    maxContentLines?: number;
    /**
     * Hard cap on rendered Markdown character length.
     * Defaults to `TOOLTIP_MAX_CHARS_SVG` (5200) when SVG Data URIs are present, else `TOOLTIP_MAX_CHARS` (3500).
     */
    maxChars?: number;
    /** Hard cap on combined raw Base64 SVG payload chars (defaults to `STATUSBAR_SVG_MAX_RAW_B64` = 2400). */
    maxRawB64Chars?: number;
    /** Hard cap on combined complete SVG Data URI chars (defaults to `STATUSBAR_SVG_MAX_DATA_URI` = 3200). */
    maxDataUriChars?: number;
    separatorCost?: number;
    divider?: string;
}

export interface TooltipBudgetRenderedResult extends SectionBudgetResult {
    markdown: string;
    contentLines: number;
    charCount: number;
    maxContentLines: number;
    maxChars: number;
    rawB64Chars?: number;
    dataUriChars?: number;
    svgFallbackTriggered?: boolean;
}

/**
 * Budget and render hover sections while enforcing:
 * 1. Hard total Markdown line budget (`<= 20` lines including `---` dividers & blank lines)
 * 2. Three separate SVG hover gates (`rawB64 <= 2400`, `dataUri <= 3200`, `SVG markdown <= 5200`),
 *    atomically falling back to non-SVG `compactLines` (`<= 3500` chars) if any gate is exceeded!
 * 3. Atomic protection of all `data:image/svg+xml;base64,` and `command:antigravity-context-monitor.`
 *    lines across BOTH line-width clamping and final slice, reserving `pinBottom` footer links first.
 */
export function budgetTooltipSections(
    sections: readonly HoverSection[],
    options: TooltipBudgetOptions = {},
): TooltipBudgetRenderedResult {
    const hasSvg = sectionsContainSvgDataUri(sections);
    const maxRawB64Chars = options.maxRawB64Chars ?? STATUSBAR_SVG_MAX_RAW_B64;
    const maxDataUriChars = options.maxDataUriChars ?? STATUSBAR_SVG_MAX_DATA_URI;

    if (hasSvg) {
        const preMetrics = measureMarkdownSvgBudgets(renderHoverSections(sections, options.divider ?? '\n\n---\n\n'));
        const compactFallbackCap = Math.min(
            options.maxChars !== undefined ? options.maxChars : TOOLTIP_MAX_CHARS,
            TOOLTIP_MAX_CHARS,
        );
        if (preMetrics.rawB64Chars > maxRawB64Chars || preMetrics.dataUriChars > maxDataUriChars) {
            const { fallbackSections, fallbackIds } = convertSectionsToNonSvgFallback(sections);
            const fallbackResult = budgetTooltipSectionsCore(fallbackSections, {
                ...options,
                maxChars: compactFallbackCap,
            });
            const mergedCompacted = new Set([...fallbackResult.compactedIds, ...fallbackIds]);
            for (const d of fallbackResult.droppedIds) { mergedCompacted.delete(d); }
            return {
                ...fallbackResult,
                compactedIds: [...mergedCompacted],
                rawB64Chars: 0,
                dataUriChars: 0,
                svgFallbackTriggered: true,
            };
        }

        const svgMaxChars = options.maxChars ?? TOOLTIP_MAX_CHARS_SVG;
        const svgCandidate = budgetTooltipSectionsCore(sections, {
            ...options,
            maxChars: svgMaxChars,
            abortBeforeAtomicSliceOnSvgOverflow: true,
        });
        const postMetrics = measureMarkdownSvgBudgets(svgCandidate.markdown);
        if (
            svgCandidate.svgOverflowed
            || postMetrics.rawB64Chars > maxRawB64Chars
            || postMetrics.dataUriChars > maxDataUriChars
            || svgCandidate.markdown.length > svgMaxChars
        ) {
            const { fallbackSections, fallbackIds } = convertSectionsToNonSvgFallback(sections);
            const fallbackResult = budgetTooltipSectionsCore(fallbackSections, {
                ...options,
                maxChars: compactFallbackCap,
            });
            const mergedCompacted = new Set([...fallbackResult.compactedIds, ...fallbackIds]);
            for (const d of fallbackResult.droppedIds) { mergedCompacted.delete(d); }
            return {
                ...fallbackResult,
                compactedIds: [...mergedCompacted],
                rawB64Chars: 0,
                dataUriChars: 0,
                svgFallbackTriggered: true,
            };
        }

        const { svgOverflowed: _unused, ...cleanCandidate } = svgCandidate;
        return {
            ...cleanCandidate,
            rawB64Chars: postMetrics.rawB64Chars,
            dataUriChars: postMetrics.dataUriChars,
            svgFallbackTriggered: false,
        };
    }

    const coreResult = budgetTooltipSectionsCore(sections, {
        ...options,
        maxChars: options.maxChars ?? TOOLTIP_MAX_CHARS,
    });
    const { svgOverflowed: _unused, ...cleanCore } = coreResult;
    return {
        ...cleanCore,
        rawB64Chars: 0,
        dataUriChars: 0,
        svgFallbackTriggered: false,
    };
}

interface InternalCoreBudgetOptions extends TooltipBudgetOptions {
    abortBeforeAtomicSliceOnSvgOverflow?: boolean;
}

interface InternalCoreBudgetResult extends TooltipBudgetRenderedResult {
    svgOverflowed?: boolean;
}

function safePopNonAtomicLine(lines: string[]): boolean {
    for (let i = lines.length - 1; i >= 0; i--) {
        if (!isAtomicHoverLine(lines[i])) {
            lines.splice(i, 1);
            return true;
        }
    }
    return false;
}

function slicePreservingPinnedAndAtomicLines(
    sections: readonly HoverSection[],
    renderFn: (secs: readonly HoverSection[]) => string,
    maxChars: number,
): string {
    const full = renderFn(sections);
    if (full.length <= maxChars) {
        return full;
    }
    const pinned = sections.filter(s => s.pinBottom && s.lines.length > 0);
    const body = sections.filter(s => !s.pinBottom && s.lines.length > 0);
    if (pinned.length === 0) {
        // Filter out any atomic lines that cannot fit, then slice plain text only
        const nonAtomicOnly = body
            .map(s => ({ ...s, lines: s.lines.filter(l => !isAtomicHoverLine(l)) }))
            .filter(s => s.lines.length > 0);
        const plainMd = renderFn(nonAtomicOnly);
        if (plainMd.length <= maxChars) {
            return plainMd;
        }
        return `${plainMd.slice(0, Math.max(1, maxChars - 1))}…`;
    }

    const pinnedMd = renderFn(pinned);
    if (pinnedMd.length >= maxChars) {
        // Reserved pinned command footer always wins intact over mid-link slicing
        return pinnedMd;
    }

    const dividerJoin = '\n\n---\n';
    const bodyBudget = maxChars - pinnedMd.length - dividerJoin.length;
    if (bodyBudget <= 1) {
        return pinnedMd;
    }

    const safeBody = body
        .map(s => ({ ...s, lines: s.lines.filter(l => !isAtomicHoverLine(l)) }))
        .filter(s => s.lines.length > 0);
    if (safeBody.length === 0) {
        return pinnedMd;
    }
    let bodyMd = renderFn(safeBody);
    if (bodyMd.length > bodyBudget) {
        bodyMd = `${bodyMd.slice(0, Math.max(1, bodyBudget - 1)).trimEnd()}…`;
    }
    return `${bodyMd}${dividerJoin}${pinnedMd}`;
}

function budgetTooltipSectionsCore(
    sections: readonly HoverSection[],
    options: InternalCoreBudgetOptions = {},
): InternalCoreBudgetResult {
    const separatorCost = options.separatorCost ?? 1;
    const divider = options.divider ?? '\n\n---\n\n';
    const maxContentLines = options.maxContentLines ?? TOOLTIP_MAX_LINES;
    const rawInitialBudget = options.lineBudget ?? SECTION_NORMAL_MAX_LINES;
    const initialBudget = Number.isFinite(maxContentLines) && maxContentLines > 0
        ? Math.min(rawInitialBudget, maxContentLines)
        : rawInitialBudget;
    const maxChars = options.maxChars ?? TOOLTIP_MAX_CHARS;

    let current = applySectionBudget(sections, initialBudget, separatorCost);
    const mergedDropped = new Set<string>(current.droppedIds);
    const mergedCompacted = new Set<string>(current.compactedIds);

    const recordTransitions = (next: SectionBudgetResult) => {
        for (const id of next.droppedIds) {
            mergedDropped.add(id);
            mergedCompacted.delete(id);
        }
        for (const id of next.compactedIds) {
            if (!mergedDropped.has(id)) {
                mergedCompacted.add(id);
            }
        }
    };

    let useCompactDividers = false;
    const renderCurrent = (secs: readonly HoverSection[]): string =>
        useCompactDividers ? renderCompactHoverSections(secs) : renderHoverSections(secs, divider);

    let markdown = renderCurrent(current.sections);

    // Enforce hard total Markdown line cap (`markdown.split('\n').length <= maxContentLines`,
    // counting content lines, `---` divider lines, and blank lines!)
    if (Number.isFinite(maxContentLines) && maxContentLines > 0 && countTotalMarkdownLines(markdown) > maxContentLines) {
        if (options.divider === undefined) {
            useCompactDividers = true;
            markdown = renderCurrent(current.sections);
        }
        const tryCoalesceDividerOverhead = (secs: readonly HoverSection[]): HoverSection[] => {
            const copy = secs.map(s => ({ ...s, lines: [...s.lines] }));
            // 1. Coalesce trailing non-table section (e.g. alerts) onto pinned footer if it saves divider lines
            if (copy.length >= 2 && copy[copy.length - 1].pinBottom) {
                const prev = copy[copy.length - 2];
                const last = copy[copy.length - 1];
                const prevEndsTable = prev.lines.length > 0 && isMarkdownTableLine(prev.lines[prev.lines.length - 1]);
                const lastStartsTable = last.lines.length > 0 && isMarkdownTableLine(last.lines[0]);
                if (!prevEndsTable && !lastStartsTable && prev.priority >= 1) {
                    copy[copy.length - 1] = {
                        ...last,
                        lines: [...prev.lines, ...last.lines],
                    };
                    copy.splice(copy.length - 2, 1);
                }
            }
            // 2. If still over cap, coalesce leading prose hero with next section if next starts with prose
            if (countTotalMarkdownLines(renderCurrent(copy)) > maxContentLines && copy.length >= 2 && !copy[1].pinBottom) {
                const first = copy[0];
                const second = copy[1];
                const firstEndsTable = first.lines.length > 0 && isMarkdownTableLine(first.lines[first.lines.length - 1]);
                const secondStartsTable = second.lines.length > 0 && isMarkdownTableLine(second.lines[0]);
                if (!firstEndsTable && !secondStartsTable) {
                    copy[0] = {
                        ...first,
                        lines: [...first.lines, ...second.lines],
                        compactLines: first.compactLines && second.compactLines
                            ? [...first.compactLines, ...second.compactLines]
                            : first.compactLines,
                    };
                    copy.splice(1, 1);
                }
            }
            return copy;
        };
        if (options.divider === undefined && countTotalMarkdownLines(markdown) > maxContentLines) {
            const coalesced = tryCoalesceDividerOverhead(current.sections);
            if (countTotalMarkdownLines(renderCurrent(coalesced)) < countTotalMarkdownLines(markdown)) {
                current = {
                    ...current,
                    sections: coalesced,
                    totalLines: countSectionLines(coalesced, separatorCost),
                };
                markdown = renderCurrent(current.sections);
            }
        }
        let stepBudget = countSectionLines(current.sections, separatorCost);
        while (countTotalMarkdownLines(markdown) > maxContentLines && stepBudget > 1) {
            stepBudget -= 1;
            const tighter = applySectionBudget(sections, stepBudget, separatorCost);
            recordTransitions(tighter);
            const nextSecs = options.divider === undefined
                ? tryCoalesceDividerOverhead(tighter.sections)
                : tighter.sections;
            current = {
                ...tighter,
                sections: nextSecs,
                totalLines: countSectionLines(nextSecs, separatorCost),
            };
            markdown = renderCurrent(current.sections);
        }
        // Safeguard if protected P0 sections + dividers still exceed maxContentLines
        if (countTotalMarkdownLines(markdown) > maxContentLines) {
            const trimmed = current.sections.map(s => ({ ...s, lines: [...s.lines] }));
            while (countTotalMarkdownLines(renderCurrent(trimmed)) > maxContentLines) {
                let candidateIdx = -1;
                let maxLen = 1;
                for (let i = trimmed.length - 1; i >= 0; i--) {
                    if (trimmed[i].pinBottom) { continue; }
                    if (trimmed[i].lines.some(l => !isAtomicHoverLine(l)) && trimmed[i].lines.length > maxLen) {
                        maxLen = trimmed[i].lines.length;
                        candidateIdx = i;
                    }
                }
                if (candidateIdx < 0) { break; }
                const target = trimmed[candidateIdx];
                if (target.lines.length === 3 && isMarkdownTableLine(target.lines[1]) && !isAtomicHoverLine(target.lines[2])) {
                    target.lines = [target.lines[0]];
                } else if (!safePopNonAtomicLine(target.lines)) {
                    break;
                }
                mergedCompacted.add(target.id);
            }
            // If inter-section dividers between P0 sections still push total lines over cap, coalesce adjacent P0 sections
            while (countTotalMarkdownLines(renderCurrent(trimmed)) > maxContentLines && trimmed.length > 1) {
                let mergeIdx = -1;
                for (let i = trimmed.length - 1; i >= 1; i--) {
                    if (!trimmed[i].pinBottom && !trimmed[i - 1].pinBottom) {
                        mergeIdx = i;
                        break;
                    }
                }
                if (mergeIdx < 0) {
                    mergeIdx = trimmed.length - 1;
                }
                trimmed[mergeIdx - 1] = {
                    ...trimmed[mergeIdx - 1],
                    lines: [...trimmed[mergeIdx - 1].lines, ...trimmed[mergeIdx].lines],
                    pinBottom: trimmed[mergeIdx - 1].pinBottom || trimmed[mergeIdx].pinBottom,
                };
                mergedCompacted.add(trimmed[mergeIdx].id);
                trimmed.splice(mergeIdx, 1);
            }
            current = {
                ...current,
                sections: trimmed,
                totalLines: countSectionLines(trimmed, separatorCost),
            };
            markdown = renderCurrent(current.sections);
        }
    }

    let svgOverflowed = false;

    // Enforce hard character ceiling (<= maxChars) across en / zh / both
    if (Number.isFinite(maxChars) && maxChars > 0 && markdown.length > maxChars) {
        if (options.divider === undefined && !useCompactDividers) {
            useCompactDividers = true;
            markdown = renderCurrent(current.sections);
        }
        let charStepBudget = countSectionLines(current.sections, separatorCost);
        while (markdown.length > maxChars && charStepBudget > 1) {
            charStepBudget -= 1;
            const tighter = applySectionBudget(current.sections, charStepBudget, separatorCost);
            recordTransitions(tighter);
            current = tighter;
            markdown = renderCurrent(current.sections);
        }

        if (markdown.length > maxChars) {
            if (options.abortBeforeAtomicSliceOnSvgOverflow && sectionsContainSvgDataUri(current.sections)) {
                svgOverflowed = true;
            } else {
                const trimmed = current.sections.map(s => ({ ...s, lines: [...s.lines] }));
                while (renderCurrent(trimmed).length > maxChars) {
                    let candidateIdx = -1;
                    let maxLen = 1;
                    for (let i = trimmed.length - 1; i >= 0; i--) {
                        if (trimmed[i].pinBottom) { continue; }
                        if (trimmed[i].lines.some(l => !isAtomicHoverLine(l)) && trimmed[i].lines.length > maxLen) {
                            maxLen = trimmed[i].lines.length;
                            candidateIdx = i;
                        }
                    }
                    if (candidateIdx < 0) { break; }
                    const target = trimmed[candidateIdx];
                    if (target.lines.length === 3 && isMarkdownTableLine(target.lines[1]) && !isAtomicHoverLine(target.lines[2])) {
                        target.lines = [target.lines[0]];
                    } else if (!safePopNonAtomicLine(target.lines)) {
                        break;
                    }
                    mergedCompacted.add(target.id);
                }
                // Line-width clamp on non-pinned, non-atomic lines ONLY (NEVER slices data:image/ or command:)
                let widthCap = 96;
                while (renderCurrent(trimmed).length > maxChars && widthCap >= 24) {
                    for (const sec of trimmed) {
                        if (sec.pinBottom) { continue; }
                        sec.lines = sec.lines.map(l => (isAtomicHoverLine(l) ? l : truncateByDisplayWidth(l, widthCap)));
                    }
                    widthCap -= 16;
                }
                current = {
                    ...current,
                    sections: trimmed,
                    totalLines: countSectionLines(trimmed, separatorCost),
                };
                markdown = renderCurrent(current.sections);
                if (markdown.length > maxChars) {
                    if (options.abortBeforeAtomicSliceOnSvgOverflow && sectionsContainSvgDataUri(current.sections)) {
                        svgOverflowed = true;
                    } else {
                        markdown = slicePreservingPinnedAndAtomicLines(current.sections, renderCurrent, maxChars);
                    }
                }
            }
        }
    }

    const contentLines = countSectionLines(current.sections, 0);
    return {
        sections: current.sections,
        droppedIds: [...mergedDropped],
        compactedIds: [...mergedCompacted],
        totalLines: countTotalMarkdownLines(markdown),
        budget: initialBudget,
        markdown,
        contentLines,
        charCount: markdown.length,
        maxContentLines,
        maxChars,
        svgOverflowed,
    };
}

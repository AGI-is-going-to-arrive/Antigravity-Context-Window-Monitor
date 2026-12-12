/**
 * Pure Hex-Resolved Base64 SVG Builder for Antigravity IDE Status Bar Hover (Surface A3).
 *
 * Zero `vscode`, DOM, or external npm imports.
 *
 * Why literal Hex colors are mandatory here (`ISS-041`, `ARCHITECTURE_DEV_SPEC.md` §6.3, §7.4):
 * VS Code renders `MarkdownString` `![alt](data:image/svg+xml;base64,...)` images inside an
 * isolated `<img>` document context that CANNOT read host Webview/Workbench CSS custom properties
 * (`var(--ed-*)` or `var(--c1..--c7)`). Every stroke and fill in these SVGs is deterministically
 * resolved to literal `#RRGGBB` hex colors across all 8 theme × `+CB` states plus top-priority
 * `D08` `hc-dark` / `hc-light` (`27/42` base inheritance from `dark`/`light` + `15` HC overrides).
 *
 * Hard Payload Gates (`CC-43`):
 *   1. Combined raw Base64 (`contextRawB64.length + quotaRawB64.length`) <= `2,400` chars
 *   2. Combined Data URIs (`contextDataUri.length + quotaDataUri.length`) <= `3,200` chars
 */

import { normalizePaletteView, type PaletteColors, type PaletteView } from './palette-profile';
import { MONITOR_COLORS, resolveNativePalette } from './palette-resolver';
import {
    resolveEffectiveThemeId,
    resolveThemeTokenPalette,
    type AutoThemePair,
    type EffectiveThemeId,
    type HighContrastThemeId,
    type SanrokTokenPalette,
    type ThemeModeSetting,
} from '../webview-editorial-styles';

export const STATUSBAR_SVG_MAX_RAW_B64 = 2400;
export const STATUSBAR_SVG_MAX_DATA_URI = 3200;
export const SVG_DATA_URI_PREFIX = 'data:image/svg+xml;base64,';

export type ContextSvgPartitionKey =
    | 'chat'
    | 'skills'
    | 'rules'
    | 'tool_results'
    | 'tool_calls'
    | 'system'
    | 'thinking';

export const CONTEXT_SVG_PARTITION_ORDER: readonly ContextSvgPartitionKey[] = [
    'chat',
    'skills',
    'rules',
    'tool_results',
    'tool_calls',
    'system',
    'thinking',
] as const;

/** Numeric mirror of `vscode.ColorThemeKind` (kept pure without importing `vscode`). */
export const VSCODE_COLOR_THEME_KIND = {
    Light: 1,
    Dark: 2,
    HighContrast: 3,
    HighContrastLight: 4,
} as const;

export type HostColorThemeInput =
    | number
    | 'light'
    | 'dark'
    | 'hc-dark'
    | 'hc-light'
    | 'vscode-light'
    | 'vscode-dark'
    | 'vscode-high-contrast'
    | 'vscode-high-contrast-light'
    | null
    | undefined;

export interface StatusBarThemeOptions {
    readonly paletteView?: PaletteView;
    /** User-configured theme mode (`'auto' | 'paper' | 'ink' | 'light' | 'dark'`). */
    readonly themeMode?: ThemeModeSetting | string | null;
    /** User-configured auto polarity pair (`'light-dark' | 'paper-ink'`). */
    readonly autoThemePair?: AutoThemePair | string | null;
    /** Orthogonal colorblind-safe Okabe-Ito + vector print pattern overlay (`+CB`). */
    readonly a11yPatternOverlay?: boolean;
    /** Active VS Code `window.activeColorTheme.kind` (or string equivalent). */
    readonly hostThemeKind?: HostColorThemeInput;
    /** Explicit effective theme override (still subordinate to host High Contrast per `D08`). */
    readonly explicitTheme?: EffectiveThemeId | null;
}

export interface ResolvedStatusBarTheme {
    readonly theme: EffectiveThemeId;
    readonly palette: SanrokTokenPalette;
    /** A chart override does not opt the native status text into a custom colour. */
    readonly hoverColors?: PaletteColors;
    readonly colors?: PaletteColors;
    readonly a11yPatternOverlay: boolean;
    /** True when vector print `<pattern>` textures apply (`+CB` or `paper`/`ink` print themes). */
    readonly usePrintTextures: boolean;
    readonly hostHighContrast: HighContrastThemeId | null;
    readonly prefersDark: boolean;
}

export interface ContextSvgWatermarkInput {
    readonly kind?: 'long_ctx_200k_ref' | 'billing_tier' | 'compaction_line' | string;
    readonly tokens?: number;
    /** Position along `[0..100]` of the rendered bar denominator. */
    readonly pctOfBar?: number;
}

export interface ContextAnatomySvgInput {
    readonly usedTokens: number | null | undefined;
    readonly limitTokens: number | null | undefined;
    readonly basis?: 'compaction' | 'native';
    readonly compactionLimit?: number | null;
    readonly nativeLimit?: number | null;
    /** Explicit 7-partition token counts (`chat`, `skills`, `rules`, `tool_results`, `tool_calls`, `system`, `thinking`). */
    readonly partitions?: Partial<Record<ContextSvgPartitionKey, number | null | undefined>>;
    /** Fallback breakdown hints when full 7-partition transcript anatomy is not supplied. */
    readonly fallbackHints?: {
        readonly outputTokens?: number | null;
        readonly toolResultsTokens?: number | null;
        readonly thinkingTokens?: number | null;
        readonly systemTokens?: number | null;
    };
    /** Optional precomputed watermarks; when omitted, derives `200K Long-Ctx Ref` and `512K` compaction ticks. */
    readonly watermarks?: readonly ContextSvgWatermarkInput[];
    /** Include `200K Long-Ctx Ref` tick when active denominator > 200,000 (default `true`). */
    readonly include200kRef?: boolean;
    /** SVG pixel width (default `200`). */
    readonly width?: number;
    /** SVG pixel height (default `10`). */
    readonly height?: number;
    /** Internal cap on inlined non-solid partition `<pattern>` defs (`0..6`, default `6`). */
    readonly maxPartitionPatterns?: number;
}

export interface QuotaWindowBarInput {
    /** Remaining quota percentage (`0..100`) or fraction (`0..1` if `isFraction` is true). */
    readonly remainingPct: number | null | undefined;
    /** Elapsed cycle time percentage (`0..100`) for the 2-tone `.q-elapsed` tick mark (`null` if reset time unknown). */
    readonly elapsedPct?: number | null;
}

export interface PrimaryQuotaSvgInput {
    readonly primary: QuotaWindowBarInput;
    /** Optional secondary window row (e.g. `7d` weekly quota paired beneath `5h`). */
    readonly secondary?: QuotaWindowBarInput | null;
    /** Display direction: `'remaining'` (`Left`, default) or `'used'`. Bar COLOR always follows `usedPct`! */
    readonly directionMode?: 'remaining' | 'used';
    /** SVG pixel width (default `96` for inline table gauges, or `200` for standalone row). */
    readonly width?: number;
}

export interface StatusBarSvgArtifact {
    readonly hasTimeMark?: boolean;
    readonly svgXml: string;
    readonly rawBase64: string;
    readonly dataUri: string;
}

export interface StatusBarHoverSvgBundle {
    readonly theme: EffectiveThemeId;
    readonly palette: SanrokTokenPalette;
    readonly a11yPatternOverlay: boolean;
    readonly context: StatusBarSvgArtifact;
    readonly quota: StatusBarSvgArtifact;
    readonly totalRawB64Chars: number;
    readonly totalDataUriChars: number;
    readonly withinBudget: boolean;
    readonly watermarks: readonly { kind: string; tokens: number; pctOfBar: number }[];
}

function normalizeThemeMode(raw: unknown): ThemeModeSetting {
    if (raw === 'paper' || raw === 'ink' || raw === 'light' || raw === 'dark' || raw === 'auto') {
        return raw;
    }
    return 'auto';
}

function normalizeAutoPair(raw: unknown): AutoThemePair {
    return raw === 'paper-ink' ? 'paper-ink' : 'light-dark';
}

function interpretHostThemeKind(kind: HostColorThemeInput): {
    hostHighContrast: HighContrastThemeId | null;
    prefersDark: boolean;
} {
    if (kind === VSCODE_COLOR_THEME_KIND.HighContrast || kind === 'hc-dark' || kind === 'vscode-high-contrast') {
        return { hostHighContrast: 'hc-dark', prefersDark: true };
    }
    if (
        kind === VSCODE_COLOR_THEME_KIND.HighContrastLight
        || kind === 'hc-light'
        || kind === 'vscode-high-contrast-light'
    ) {
        return { hostHighContrast: 'hc-light', prefersDark: false };
    }
    if (kind === VSCODE_COLOR_THEME_KIND.Light || kind === 'light' || kind === 'vscode-light') {
        return { hostHighContrast: null, prefersDark: false };
    }
    // Default VS Code dark when unspecified or Dark (2)
    return { hostHighContrast: null, prefersDark: true };
}

/**
 * Resolve the active IDE theme & 42-token literal Hex palette (`D08` HC priority enforced).
 */
export function resolveStatusBarTheme(options: StatusBarThemeOptions = {}): ResolvedStatusBarTheme {
    const { hostHighContrast, prefersDark } = interpretHostThemeKind(options.hostThemeKind);
    const a11yPatternOverlay = options.a11yPatternOverlay === true;

    let theme: EffectiveThemeId;
    if (hostHighContrast) {
        theme = hostHighContrast;
    } else if (
        options.explicitTheme === 'paper'
        || options.explicitTheme === 'ink'
        || options.explicitTheme === 'light'
        || options.explicitTheme === 'dark'
        || options.explicitTheme === 'hc-dark'
        || options.explicitTheme === 'hc-light'
    ) {
        theme = options.explicitTheme;
    } else {
        theme = resolveEffectiveThemeId({
            themeMode: normalizeThemeMode(options.themeMode),
            autoThemePair: normalizeAutoPair(options.autoThemePair),
            prefersDark,
            hostHighContrast,
        });
    }

    const view = options.paletteView && normalizePaletteView(options.paletteView);
    const paint = resolveNativePalette(view, theme, a11yPatternOverlay);
    const palette = paint?.tokens ?? resolveThemeTokenPalette(theme, a11yPatternOverlay);
    const usePrintTextures = a11yPatternOverlay || theme === 'paper' || theme === 'ink';

    return {
        theme,
        palette,
        ...(paint?.hasHighlight ? { colors: paint.colors } : paint ? { hoverColors: paint.colors } : {}),
        a11yPatternOverlay,
        usePrintTextures,
        hostHighContrast,
        prefersDark,
    };
}

function assertHexColor(color: string, fallback: string): string {
    const trimmed = color.trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : fallback;
}

function toSvgArtifact(svgXml: string): StatusBarSvgArtifact {
    const rawBase64 = Buffer.from(svgXml, 'utf8').toString('base64');
    return {
        svgXml,
        rawBase64,
        dataUri: `${SVG_DATA_URI_PREFIX}${rawBase64}`,
    };
}

function clampPct(value: number): number {
    if (!Number.isFinite(value) || value <= 0) {
        return 0;
    }
    if (value >= 100) {
        return 100;
    }
    return value;
}

function chartColors({ theme, palette, hoverColors, colors = hoverColors }: ResolvedStatusBarTheme) {
    const c = colors ?? MONITOR_COLORS[theme === 'dark' || theme === 'hc-dark' || theme === 'ink' ? 'dark' : 'light'];
    const print = !colors && (theme === 'paper' || theme === 'ink');
    return {
        track: theme === 'light' || theme === 'dark' ? c.track : assertHexColor(palette.surfaceWell, c.track),
        short: print ? assertHexColor(palette.c5, c.short) : c.short,
        week: print ? assertHexColor(palette.c2, c.week) : c.week,
        meter: print ? assertHexColor(palette.c1, c.meter) : c.meter,
        surface: assertHexColor(palette.surface, c.paper),
        border: assertHexColor(palette.controlBorder, c.stripe),
        ink: assertHexColor(palette.ink, c.ink),
        warn: assertHexColor(palette.warn, c.warning),
        danger: assertHexColor(palette.danger, c.critical),
    };
}

function buildPartitionPatternDef(
    key: Exclude<ContextSvgPartitionKey, 'chat'>,
    hex: string,
): { id: string; xml: string } {
    switch (key) {
        case 'skills':
            return {
                id: 'b',
                xml: `<pattern id="b" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 3h6" stroke="${hex}"/></pattern>`,
            };
        case 'rules':
            return {
                id: 'c',
                xml: `<pattern id="c" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-1 1l2-2M0 6l6-6M5 7l2-2" stroke="${hex}"/></pattern>`,
            };
        case 'tool_results':
            return {
                id: 'd',
                xml: `<pattern id="d" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0h1.5v1.5H0zM2 2h1.5v1.5H2z" fill="${hex}"/></pattern>`,
            };
        case 'tool_calls':
            return {
                id: 'e',
                xml: `<pattern id="e" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0l6 6M6 0L0 6" stroke="${hex}"/></pattern>`,
            };
        case 'system':
            return {
                id: 'g',
                xml: `<pattern id="g" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M2.5 0v5" stroke="${hex}"/></pattern>`,
            };
        case 'thinking':
            return {
                id: 'h',
                xml: `<pattern id="h" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.15" fill="${hex}"/></pattern>`,
            };
    }
}

function resolveNormalizedPartitions(
    input: ContextAnatomySvgInput,
    usedTokens: number,
): ReadonlyArray<{ key: ContextSvgPartitionKey; tokens: number }> {
    if (usedTokens <= 0) {
        return [];
    }
    const explicit: Array<{ key: ContextSvgPartitionKey; tokens: number }> = [];
    let explicitSum = 0;
    if (input.partitions) {
        for (const key of CONTEXT_SVG_PARTITION_ORDER) {
            const raw = input.partitions[key];
            if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
                explicit.push({ key, tokens: raw });
                explicitSum += raw;
            }
        }
    }
    if (explicitSum > 0) {
        const scale = usedTokens / explicitSum;
        return explicit.map(entry => ({ key: entry.key, tokens: entry.tokens * scale }));
    }

    // Reconcile fallback hints (toolResults, thinking, system, chat) to exact usedTokens
    const hints = input.fallbackHints;
    const toolRes = Math.max(0, Number.isFinite(hints?.toolResultsTokens) ? Number(hints!.toolResultsTokens) : 0);
    const thinking = Math.max(0, Number.isFinite(hints?.thinkingTokens) ? Number(hints!.thinkingTokens) : 0);
    const sys = Math.max(0, Number.isFinite(hints?.systemTokens) ? Number(hints!.systemTokens) : 0);
    const hintSum = toolRes + thinking + sys;

    if (hintSum <= 0) {
        return [{ key: 'chat', tokens: usedTokens }];
    }
    if (hintSum >= usedTokens) {
        const scale = usedTokens / hintSum;
        const scaled: Array<{ key: ContextSvgPartitionKey; tokens: number }> = [];
        if (toolRes > 0) { scaled.push({ key: 'tool_results', tokens: toolRes * scale }); }
        if (sys > 0) { scaled.push({ key: 'system', tokens: sys * scale }); }
        if (thinking > 0) { scaled.push({ key: 'thinking', tokens: thinking * scale }); }
        return scaled;
    }

    const residualChat = usedTokens - hintSum;
    const out: Array<{ key: ContextSvgPartitionKey; tokens: number }> = [
        { key: 'chat', tokens: residualChat },
    ];
    if (toolRes > 0) { out.push({ key: 'tool_results', tokens: toolRes }); }
    if (sys > 0) { out.push({ key: 'system', tokens: sys }); }
    if (thinking > 0) { out.push({ key: 'thinking', tokens: thinking }); }
    return out;
}

export function resolveContextSvgWatermarks(
    input: ContextAnatomySvgInput,
): readonly { kind: string; tokens: number; pctOfBar: number }[] {
    const used = typeof input.usedTokens === 'number' && Number.isFinite(input.usedTokens) && input.usedTokens > 0
        ? input.usedTokens
        : 0;
    const limit = typeof input.limitTokens === 'number' && Number.isFinite(input.limitTokens) && input.limitTokens > 0
        ? input.limitTokens
        : 0;
    const denom = Math.max(used, limit, 1);

    if (input.watermarks && input.watermarks.length > 0) {
        const normalized: Array<{ kind: string; tokens: number; pctOfBar: number }> = [];
        for (const wm of input.watermarks) {
            const pct = typeof wm.pctOfBar === 'number' && Number.isFinite(wm.pctOfBar)
                ? wm.pctOfBar
                : (typeof wm.tokens === 'number' && Number.isFinite(wm.tokens) && wm.tokens > 0 && limit > 0
                    ? (wm.tokens / denom) * 100
                    : -1);
            if (pct > 0.5 && pct < 99.5) {
                normalized.push({
                    kind: wm.kind || 'marker',
                    tokens: typeof wm.tokens === 'number' && Number.isFinite(wm.tokens) ? wm.tokens : Math.round((pct / 100) * denom),
                    pctOfBar: pct,
                });
            }
        }
        return normalized;
    }

    if (limit <= 0) {
        return [];
    }

    const marks: Array<{ kind: string; tokens: number; pctOfBar: number }> = [];
    // 200K Long-Ctx Ref on flat-1M Gemini 4 / >200K windows (never mislabeled as tier surcharge on flat-1M)
    if (input.include200kRef !== false && denom > 200_000) {
        const pct200k = (200_000 / denom) * 100;
        if (pct200k > 1 && pct200k < 99) {
            marks.push({ kind: 'long_ctx_200k_ref', tokens: 200_000, pctOfBar: pct200k });
        }
    }

    // Compaction line tick when viewing native 1M basis (or when usedTokens overflows limitTokens)
    const compCap = typeof input.compactionLimit === 'number' && Number.isFinite(input.compactionLimit) && input.compactionLimit > 0
        ? input.compactionLimit
        : (input.basis === 'native' && limit >= 900_000 ? 512_000 : null);
    if (compCap !== null && compCap < denom) {
        const pctComp = (compCap / denom) * 100;
        if (pctComp > 1 && pctComp < 99 && !marks.some(m => Math.abs(m.pctOfBar - pctComp) < 1.5)) {
            marks.push({ kind: 'compaction_line', tokens: compCap, pctOfBar: pctComp });
        }
    } else if (used > limit) {
        const pctLim = (limit / denom) * 100;
        if (pctLim > 1 && pctLim < 99 && !marks.some(m => Math.abs(m.pctOfBar - pctLim) < 1.5)) {
            marks.push({ kind: 'compaction_line', tokens: limit, pctOfBar: pctLim });
        }
    }

    return marks;
}

/**
 * Build the hex-resolved 7+1 Context Anatomy Bar Base64 SVG (`--c1..--c7` + free hatch + basis ticks).
 */
export function buildContextAnatomyBarSvg(
    input: ContextAnatomySvgInput,
    themeOptions: StatusBarThemeOptions | ResolvedStatusBarTheme = {},
): StatusBarSvgArtifact {
    const resolved: ResolvedStatusBarTheme = 'palette' in themeOptions
        ? themeOptions
        : resolveStatusBarTheme(themeOptions);
    const pal = resolved.palette;
    const W = Math.max(80, Math.round(input.width ?? 200));
    const H = Math.max(8, Math.round(input.height ?? 10));
    const innerW = W - 2;
    const innerH = H - 2;

    const { surface: surfaceHex, track: wellHex, border: ctrlBorderHex, ink: inkHex, meter } = chartColors(resolved);
    const series = [pal.c1, pal.c2, pal.c3, pal.c4, pal.c5, pal.c6, pal.c7];
    const used = typeof input.usedTokens === 'number' && Number.isFinite(input.usedTokens) && input.usedTokens > 0
        ? input.usedTokens
        : 0;
    const limit = typeof input.limitTokens === 'number' && Number.isFinite(input.limitTokens) && input.limitTokens > 0
        ? input.limitTokens
        : 0;
    const denom = Math.max(used, limit, 1);
    const slices = limit > 0 || used > 0 ? resolveNormalizedPartitions(input, used) : [];

    // Rank non-solid slices by token share so if maxPartitionPatterns < 6, largest slices keep textures
    const maxPat = Math.max(0, Math.min(6, input.maxPartitionPatterns ?? 6));
    const texturedKeys = new Set<Exclude<ContextSvgPartitionKey, 'chat'>>();
    if (resolved.usePrintTextures && maxPat > 0) {
        const nonSolid = slices
            .filter((s): s is { key: Exclude<ContextSvgPartitionKey, 'chat'>; tokens: number } => s.key !== 'chat' && s.tokens > 0)
            .sort((a, b) => b.tokens - a.tokens);
        for (let i = 0; i < Math.min(maxPat, nonSolid.length); i++) {
            texturedKeys.add(nonSolid[i].key);
        }
    }

    let defsXml = '';
    let segsXml = '';
    let cursorX = 1;

    for (const slice of slices) {
        const rawW = (slice.tokens / denom) * innerW;
        const x0 = Math.round(cursorX);
        cursorX += rawW;
        const segW = Math.min(W - 1, Math.round(cursorX)) - x0;
        if (segW <= 0) {
            continue;
        }

        const hex = slices.length === 1 && slice.key === 'chat'
            ? meter
            : assertHexColor(series[CONTEXT_SVG_PARTITION_ORDER.indexOf(slice.key)], meter);
        let fill = hex;
        if (slice.key !== 'chat' && texturedKeys.has(slice.key)) {
            const pat = buildPartitionPatternDef(slice.key, hex);
            defsXml += pat.xml;
            fill = `url(#${pat.id})`;
        }
        if (fill.startsWith('url(')) {
            // Paint solid surface ground under unwashed vector pattern so strokes maintain >= 3.41:1 contrast
            segsXml += `<path d="M${x0} 1h${segW}v${innerH}H${x0}z" fill="${surfaceHex}"/>`;
        }
        segsXml += `<path d="M${x0} 1h${segW}v${innerH}H${x0}z" fill="${fill}"/>`;
    }

    const freeX0 = Math.min(W - 1, Math.round(cursorX));
    const freeW = (W - 1) - freeX0;
    if (freeW >= 1) {
        defsXml += `<pattern id="f" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0l6 6" stroke="${ctrlBorderHex}"/></pattern>`;
        segsXml += `<path d="M${freeX0} 1h${freeW}v${innerH}H${freeX0}z" fill="url(#f)"/>`;
    }

    const watermarks = resolveContextSvgWatermarks(input);
    let ticksPath = '';
    for (const wm of watermarks) {
        const tx = Math.max(2, Math.min(W - 2, Math.round(1 + (wm.pctOfBar / 100) * innerW)));
        ticksPath += `M${tx} 0v${H}`;
    }
    const ticksXml = ticksPath
        ? `<path d="${ticksPath}" stroke="${surfaceHex}" stroke-width="2"/><path d="${ticksPath}" stroke="${inkHex}"/>`
        : '';

    const trackXml = resolved.theme === 'light' || resolved.theme === 'dark'
        ? `<path d="M1 1h${innerW}v${innerH}H1z" fill="${wellHex}"/>`
        : `<path d="M.5.5h${W - 1}v${H - 1}H.5z" fill="${wellHex}" stroke="${ctrlBorderHex}"/>`;
    const svgXml = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${defsXml}${trackXml}${segsXml}${ticksXml}</svg>`;
    return toSvgArtifact(svgXml);
}

/**
 * Classify quota bar semantic severity strictly by `usedPct` (`ARCHITECTURE_DEV_SPEC.md` §1.2 & §5.2):
 * - `usedPct < 65%`  -> `'calm'` (short or weekly color)
 * - `65% <= usedPct < 85%` -> `'warn'` (`warn` Amber)
 * - `usedPct >= 85%` -> `'danger'` (`danger` Hanko Vermilion)
 */
export function classifyQuotaBarToneByUsedPct(usedPct: number): 'calm' | 'warn' | 'danger' {
    if (!Number.isFinite(usedPct) || usedPct < 65) {
        return 'calm';
    }
    if (usedPct >= 85) {
        return 'danger';
    }
    return 'warn';
}

/**
 * Build the hex-resolved Primary (or Dual `5h` + `7d`) Quota Bar Base64 SVG with 2-tone `.q-elapsed` tick.
 */
export function buildPrimaryQuotaBarSvg(
    input: PrimaryQuotaSvgInput,
    themeOptions: StatusBarThemeOptions | ResolvedStatusBarTheme = {},
): StatusBarSvgArtifact {
    const resolved: ResolvedStatusBarTheme = 'palette' in themeOptions
        ? themeOptions
        : resolveStatusBarTheme(themeOptions);
    const direction = input.directionMode === 'used' ? 'used' : 'remaining';
    const hasSecondary = Boolean(
        input.secondary
        && typeof input.secondary.remainingPct === 'number'
        && Number.isFinite(input.secondary.remainingPct)
        && input.secondary.remainingPct >= 0 && input.secondary.remainingPct <= 100,
    );
    const W = Math.max(64, Math.round(input.width ?? 108));
    const innerW = W - 2;
    const H = hasSecondary ? 16 : 10;

    const {
        surface: surfaceHex, track: wellHex, border: ctrlBorderHex, ink: inkHex,
        short, week, warn: warnHex, danger: dangerHex,
    } = chartColors(resolved);
    let needWarnPat = false;
    let needDangerPat = false;
    let fillsXml = '';
    let ticksPath = '';

    const renderRow = (bar: QuotaWindowBarInput, yTop: number, barH: number, normal: string) => {
        const remPct = typeof bar.remainingPct === 'number' && Number.isFinite(bar.remainingPct)
            && bar.remainingPct >= 0 && bar.remainingPct <= 100
            ? bar.remainingPct
            : null;
        if (remPct === null) {
            // A short dash distinguishes an unavailable window from a measured empty track.
            fillsXml += `<path d="M${Math.floor(W / 2) - 3} ${yTop + barH / 2}h6" stroke="${inkHex}"/>`;
            return;
        }
        const usedPct = clampPct(100 - remPct);
        const tone = classifyQuotaBarToneByUsedPct(usedPct);
        const displayPct = direction === 'used' ? usedPct : remPct;
        const fillW = Math.round((displayPct / 100) * innerW);

        if (fillW > 0) {
            let fill = normal;
            if (tone === 'danger') {
                if (resolved.a11yPatternOverlay) {
                    needDangerPat = true;
                    fill = 'url(#x)';
                } else {
                    fill = dangerHex;
                }
            } else if (tone === 'warn') {
                if (resolved.a11yPatternOverlay) {
                    needWarnPat = true;
                    fill = 'url(#w)';
                } else {
                    fill = warnHex;
                }
            }
            fillsXml += `<path d="M1 ${yTop}h${fillW}v${barH}H1z" fill="${fill}"/>`;
        }

        if (typeof bar.elapsedPct === 'number' && bar.elapsedPct >= 0 && bar.elapsedPct <= 100) {
            const clampedElapsed = clampPct(bar.elapsedPct);
            const tickPct = direction === 'used' ? clampedElapsed : clampPct(100 - clampedElapsed);
            const tx = Math.max(2, Math.min(W - 2, Math.round(1 + (tickPct / 100) * innerW)));
            ticksPath += `M${tx} ${yTop - 1}v${barH + 2}`;
        }
    };

    if (hasSecondary && input.secondary) {
        renderRow(input.primary, 1, 4, short);
        renderRow(input.secondary, 11, 4, week);
    } else {
        renderRow(input.primary, 1, 8, short);
    }

    let defsXml = '';
    if (needWarnPat) {
        defsXml += `<pattern id="w" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0h6v6H0z" fill="${warnHex}"/><path d="M-1 1l2-2M0 6l6-6M5 7l2-2" stroke="${surfaceHex}" stroke-width="1.2"/></pattern>`;
    }
    if (needDangerPat) {
        defsXml += `<pattern id="x" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0h6v6H0z" fill="${dangerHex}"/><path d="M0 0l6 6M6 0L0 6" stroke="${surfaceHex}"/></pattern>`;
    }
    const trackPath = hasSecondary
        ? `M.5.5h${W - 1}v5H.5zM.5 10.5h${W - 1}v5H.5z`
        : `M.5.5h${W - 1}v9H.5z`;
    const trackXml = resolved.theme === 'light' || resolved.theme === 'dark'
        ? `<path d="M1 1h${innerW}${hasSecondary ? `v4H1zM1 11h${innerW}v4` : 'v8'}H1z" fill="${wellHex}"/>`
        : `<path d="${trackPath}" fill="${wellHex}" stroke="${ctrlBorderHex}"/>`;
    const ticksXml = ticksPath
        ? `<path d="${ticksPath}" stroke="${surfaceHex}" stroke-width="2"/><path d="${ticksPath}" stroke="${inkHex}"/>`
        : '';

    const svgXml = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${defsXml}${trackXml}${fillsXml}${ticksXml}</svg>`;
    return { ...toSvgArtifact(svgXml), hasTimeMark: Boolean(ticksPath) };
}

/**
 * Build both hover SVGs and enforce the combined `rawB64 <= 2,400` and `dataUri <= 3,200` budgets
 * across ALL 8 theme × `+CB` states plus `hc-dark` / `hc-light` and `512K` / `1M` bases (`CC-43`).
 */
export function buildStatusBarHoverSvgs(
    contextInput: ContextAnatomySvgInput,
    quotaInput: PrimaryQuotaSvgInput,
    themeOptions: StatusBarThemeOptions | ResolvedStatusBarTheme = {},
): StatusBarHoverSvgBundle {
    const resolved: ResolvedStatusBarTheme = 'palette' in themeOptions
        ? themeOptions
        : resolveStatusBarTheme(themeOptions);
    const quota = buildPrimaryQuotaBarSvg(quotaInput, resolved);
    const watermarks = resolveContextSvgWatermarks(contextInput);

    let context = buildContextAnatomyBarSvg(contextInput, resolved);
    if (
        context.rawBase64.length + quota.rawBase64.length > STATUSBAR_SVG_MAX_RAW_B64
        || context.dataUri.length + quota.dataUri.length > STATUSBAR_SVG_MAX_DATA_URI
    ) {
        for (const cap of [4, 3, 2, 1, 0]) {
            context = buildContextAnatomyBarSvg({ ...contextInput, maxPartitionPatterns: cap }, resolved);
            if (
                context.rawBase64.length + quota.rawBase64.length <= STATUSBAR_SVG_MAX_RAW_B64
                && context.dataUri.length + quota.dataUri.length <= STATUSBAR_SVG_MAX_DATA_URI
            ) {
                break;
            }
        }
    }

    const totalRawB64Chars = context.rawBase64.length + quota.rawBase64.length;
    const totalDataUriChars = context.dataUri.length + quota.dataUri.length;
    const withinBudget =
        totalRawB64Chars <= STATUSBAR_SVG_MAX_RAW_B64
        && totalDataUriChars <= STATUSBAR_SVG_MAX_DATA_URI
        && !context.svgXml.includes('var(--')
        && !quota.svgXml.includes('var(--');

    return {
        theme: resolved.theme,
        palette: resolved.palette,
        a11yPatternOverlay: resolved.a11yPatternOverlay,
        context,
        quota,
        totalRawB64Chars,
        totalDataUriChars,
        withinBudget,
        watermarks,
    };
}

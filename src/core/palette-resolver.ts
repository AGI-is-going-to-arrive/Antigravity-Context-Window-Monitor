import {
    normalizePaletteView, palettePresets, paletteRawColors, paletteRoles,
    type PaletteColors, type PaletteDraft, type PaletteMode, type PaletteView,
} from './palette-profile';

export type PrimaryThemeId = 'paper' | 'ink' | 'light' | 'dark';
export type HighContrastThemeId = 'hc-dark' | 'hc-light';
export type EffectiveThemeId = PrimaryThemeId | HighContrastThemeId;

// Keep the legacy defaults tied to the calibrated source, including its locked states.
const neon = palettePresets.find(p => p.id === 'neon')!;
export const MONITOR_COLORS = { light: neon.light, dark: neon.dark } as const;

const PANEL_THEMES: readonly EffectiveThemeId[] = ['dark', 'light', 'paper', 'ink', 'hc-dark', 'hc-light'];

/** Complete 42-token SANROKstudio palette schema (`ARCHITECTURE_DEV_SPEC.md` §6.3.B). */
export interface SanrokTokenPalette {
    readonly bg: string;
    readonly surface: string;
    readonly surfaceWell: string;
    readonly surfaceActive: string;
    readonly cliBg: string;
    readonly border: string;
    readonly controlBorder: string;
    readonly ink: string;
    readonly inkSecondary: string;
    readonly inkMuted: string;
    readonly inkFaint: string;
    readonly chromeFill: string;
    readonly chromeSub: string;
    readonly ctaInk: string;
    readonly accent: string;
    readonly good: string;
    readonly goodText: string;
    readonly goodSoft: string;
    readonly warn: string;
    readonly warnText: string;
    readonly warnSoft: string;
    readonly danger: string;
    readonly dangerText: string;
    readonly dangerSoft: string;
    readonly c1: string;
    readonly c2: string;
    readonly c3: string;
    readonly c4: string;
    readonly c5: string;
    readonly c6: string;
    readonly c7: string;
    readonly c8: string;
    readonly c9: string;
    readonly h0: string;
    readonly h1: string;
    readonly h2: string;
    readonly h3: string;
    readonly h4: string;
    readonly hStroke: string;
    readonly shadowCard: string;
    readonly shadowSeg: string;
    readonly shadowPop: string;
}

export type SanrokSeriesOverlay = Readonly<
    Pick<SanrokTokenPalette, 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'c6' | 'c7' | 'c8' | 'c9'>
>;

/** Exact 15 token keys overridden by `D08` High-Contrast modes (`42 - 15 = 27` inherited). */
export type HighContrastOverride15 = Readonly<
    Pick<
        SanrokTokenPalette,
        | 'bg'
        | 'surface'
        | 'surfaceWell'
        | 'surfaceActive'
        | 'border'
        | 'controlBorder'
        | 'ink'
        | 'inkSecondary'
        | 'inkMuted'
        | 'inkFaint'
        | 'chromeFill'
        | 'ctaInk'
        | 'shadowCard'
        | 'shadowSeg'
        | 'shadowPop'
    >
>;

// Keep the 42-slot host contract shared by the IDE, Sidecar and CDP surfaces.
// In particular, the status icons need literal colours rather than CSS variables.
function standardPalette(scheme: PaletteMode, c = MONITOR_COLORS[scheme]): SanrokTokenPalette {
    const dark = scheme === 'dark';
    return {
        bg: c.bg, surface: c.paper, surfaceWell: c.pane, surfaceActive: c.soft, cliBg: c.pane,
        border: c.line, controlBorder: c.stripe,
        // Muted labels also sit on a 16% series wash over the well. Six RGB
        // steps darker keeps the light theme above 4.5:1 even with patterns.
        ink: c.ink, inkSecondary: c.sub, inkMuted: c === neon.light ? '#5C5F64' : c.muted, inkFaint: c.muted,
        chromeFill: c.accent, chromeSub: c.sub, ctaInk: c.bg, accent: c.accent,
        good: c.ok, goodText: c.ok, goodSoft: dark ? 'rgba(136,219,168,.12)' : 'rgba(35,114,69,.06)',
        warn: c.warning, warnText: c.retry, warnSoft: dark ? 'rgba(255,193,79,.12)' : 'rgba(157,87,0,.07)',
        // At 18/255 alpha the rounded dark wash falls just below 4.5:1 on soft.
        danger: c.critical, dangerText: c.fail, dangerSoft: dark ? 'rgba(255,132,138,.067)' : 'rgba(197,18,41,.06)',
        c1: c.c1, c2: c.c2, c3: c.c3, c4: c.c4, c5: c.c5, c6: c.c6,
        c7: c.stripe, c8: c.fail, c9: c.retry,
        h0: c.c0, h1: dark ? c.soft : c.line,
        h2: dark ? c.stripe : c.week, h3: c.c3, h4: c.accent, hStroke: c.stripe,
        shadowCard: 'none', shadowSeg: 'none',
        shadowPop: dark ? '0 10px 30px #0006' : '0 8px 28px #191A1C1F',
    };
}

export const SANROK_BASE_PALETTES: Readonly<Record<PrimaryThemeId, SanrokTokenPalette>> = {
    paper: {
        bg: '#EDEAE4',
        surface: '#EAE7E0',
        surfaceWell: '#E4E0D8',
        surfaceActive: '#DDD8CE',
        cliBg: '#E1DED6',
        border: '#CAC7C1',
        controlBorder: '#7A766E',
        ink: '#2B2A24',
        inkSecondary: '#4A4841',
        inkMuted: '#534F49',
        inkFaint: '#76726A',
        chromeFill: '#2F3A3C',
        chromeSub: '#525C59',
        ctaInk: '#ECFAFB',
        accent: '#596B5C',
        good: '#3F634D',
        goodText: '#2D523B',
        goodSoft: 'rgba(45, 82, 59, 0.11)',
        warn: '#8A5E24',
        warnText: '#694514',
        warnSoft: 'rgba(138, 94, 36, 0.12)',
        danger: '#A64336',
        dangerText: '#872F23',
        dangerSoft: 'rgba(166, 67, 54, 0.10)',
        c1: '#3B566B',
        c2: '#4E6B58',
        c3: '#876229',
        c4: '#9E4B3B',
        c5: '#42666C',
        c6: '#66635B',
        c7: '#736F66',
        c8: '#855550',
        c9: '#5D6B4D',
        h0: '#E2DED6',
        h1: '#C5CEC6',
        h2: '#97AA9C',
        h3: '#596B5C',
        h4: '#2F3A3C',
        hStroke: '#76726A',
        shadowCard: 'none',
        shadowSeg: 'none',
        shadowPop: 'none',
    },
    ink: {
        bg: '#1F2829',
        surface: '#253031',
        surfaceWell: '#283435',
        surfaceActive: '#2F3C3D',
        cliBg: '#192122',
        border: '#3B4445',
        controlBorder: '#7D8A8B',
        ink: '#EEF3F1',
        inkSecondary: '#C6D0CE',
        inkMuted: '#B4BEBF',
        inkFaint: '#828F90',
        chromeFill: '#E2E3DC',
        chromeSub: '#9FB0AD',
        ctaInk: '#1B1A15',
        accent: '#869E8B',
        good: '#7BAE8F',
        goodText: '#9BD1AF',
        goodSoft: 'rgba(123, 174, 143, 0.13)',
        warn: '#D4A55E',
        warnText: '#EAC07E',
        warnSoft: 'rgba(212, 165, 94, 0.14)',
        danger: '#D97766',
        dangerText: '#F7A698',
        dangerSoft: 'rgba(217, 119, 102, 0.14)',
        c1: '#86ACC4',
        c2: '#86AB93',
        c3: '#D4AA6A',
        c4: '#DC8B78',
        c5: '#82ACB2',
        c6: '#9EA8A5',
        c7: '#889697',
        c8: '#D1958C',
        c9: '#9AB391',
        h0: '#293536',
        h1: '#3B4E49',
        h2: '#567063',
        h3: '#869E8B',
        h4: '#D8DDD4',
        hStroke: '#828F90',
        shadowCard: 'none',
        shadowSeg: 'none',
        shadowPop: 'none',
    },
    light: standardPalette('light'),
    dark: standardPalette('dark'),
} as const;

export const SANROK_CB_SERIES: Readonly<{
    readonly lightGround: SanrokSeriesOverlay;
    readonly darkGround: SanrokSeriesOverlay;
}> = {
    lightGround: {
        c1: '#005A8E',
        c2: '#006B4F',
        c3: '#8A5D00',
        c4: '#A64600',
        c5: '#1B6CA3',
        c6: '#526073',
        c7: '#8C436D',
        c8: '#7A4E00',
        c9: '#2E6930',
    },
    darkGround: {
        c1: '#56B4E9',
        c2: '#34D399',
        c3: '#E69F00',
        c4: '#F28149',
        c5: '#93C5FD',
        c6: '#98A6B8',
        c7: '#E29CC4',
        c8: '#F0B469',
        c9: '#8ED18A',
    },
} as const;

/** Exact 15-token High-Contrast overrides (`D08`). */
export const SANROK_HC_OVERRIDES: Readonly<{
    readonly hcDark15: HighContrastOverride15;
    readonly hcLight15: HighContrastOverride15;
}> = {
    hcDark15: {
        bg: '#000000',
        surface: '#0A0A0A',
        surfaceWell: '#121212',
        surfaceActive: '#1F1F1F',
        border: '#6FC3DF',
        controlBorder: '#FFFFFF',
        ink: '#FFFFFF',
        inkSecondary: '#F0F0F0',
        inkMuted: '#E0E0E0',
        inkFaint: '#C8C8C8',
        chromeFill: '#FFFFFF',
        ctaInk: '#000000',
        shadowCard: 'none',
        shadowSeg: 'none',
        shadowPop: 'none',
    },
    hcLight15: {
        bg: '#FFFFFF',
        surface: '#FFFFFF',
        surfaceWell: '#F5F5F5',
        surfaceActive: '#EAEAEA',
        border: '#0F4A85',
        controlBorder: '#000000',
        ink: '#000000',
        inkSecondary: '#141414',
        inkMuted: '#242424',
        inkFaint: '#404040',
        chromeFill: '#000000',
        ctaInk: '#FFFFFF',
        shadowCard: 'none',
        shadowSeg: 'none',
        shadowPop: 'none',
    },
} as const;

/** D08 keeps 27 inherited tokens and overrides exactly 15. */
function baseTokens(theme: EffectiveThemeId): SanrokTokenPalette {
    if (theme === 'hc-dark') { return { ...SANROK_BASE_PALETTES.dark, ...SANROK_HC_OVERRIDES.hcDark15 }; }
    if (theme === 'hc-light') { return { ...SANROK_BASE_PALETTES.light, ...SANROK_HC_OVERRIDES.hcLight15 }; }
    return SANROK_BASE_PALETTES[theme];
}

export function isDarkPolarityTheme(theme: EffectiveThemeId): boolean {
    return theme === 'ink' || theme === 'dark' || theme === 'hc-dark';
}

export function paletteToCssVariablesMap(
    palette: SanrokTokenPalette,
): Readonly<Record<string, string>> {
    const vars: Record<string, string> = {};
    for (const key of Object.keys(SANROK_BASE_PALETTES.light) as (keyof SanrokTokenPalette)[]) {
        const prefix = /^[ch]\d$|^hStroke$/.test(key) ? '--' : '--ed-';
        vars[prefix + key.replace(/[A-Z]/g, ch => '-' + ch.toLowerCase())] = palette[key];
    }
    return vars;
}

/**
 * Give the dashboard a single palette per state. The bridge can change data-acm-theme
 * before data-theme, and IDE theme classes survive an explicit user selection.
 * Effective attributes therefore have low specificity, an explicit mode or the
 * active host pair wins next, and HC wins last. Apply +CB with the same selectors
 * and specificity as its ground so a previous series cannot leak into a new theme.
 */
function paletteSelectors(theme: EffectiveThemeId, inline: boolean): string[] {
    const dark = isDarkPolarityTheme(theme);
    const scheme = dark ? 'dark' : 'light';
    const effective = `[data-acm-theme="${theme}"], :not([data-acm-theme])[data-theme="${theme}"]`;
    if (inline) { return [`:where(#acm-inline-root:is(${effective}))`]; }
    const selectors = [`:is(html, body):where(${effective})`];
    const hc = theme === 'hc-dark' || theme === 'hc-light';
    if (hc) {
        const kind = dark ? 'vscode-high-contrast' : 'vscode-high-contrast-light';
        selectors.push(`body:is(.${kind}, [data-vscode-theme-kind="${kind}"], [data-acm-theme="${theme}"]${dark ? ', [data-acm-theme="hc"]' : ''})`);
    } else {
        const pair = theme === 'ink' || theme === 'paper'
            ? '[data-auto-theme-pair="paper-ink"]'
            : ':not([data-auto-theme-pair="paper-ink"])';
        const host = `.vscode-${scheme}, [data-vscode-theme-kind="vscode-${scheme}"]`;
        selectors.push(
            `body[data-theme-mode="${theme}"]`,
            `body[data-theme-mode="auto"]:where(${pair}):where(${host})`,
        );
        if (theme === 'light' || theme === 'dark') {
            selectors.push(`body:where(${host}):where(:not([data-theme-mode], [data-acm-theme], [data-theme]))`);
        }
        if (theme === 'dark') { selectors.push('body'); }
    }
    return selectors;
}

type Period = 'short' | 'week';
const seriesRoles = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] as const;
const dataRoles = ['meter', 'short', 'week', 'bar', 'selected', 'ring', 'inner', 'outer'] as const;
const linear = Array.from({ length: 256 }, (_, byte) => {
    const v = byte / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
});

function luminance(hex: string): number {
    const n = parseInt(hex.slice(1), 16);
    return .2126 * linear[n >> 16] + .7152 * linear[n >> 8 & 255] + .0722 * linear[n & 255];
}

export function contrastRatio(fg: string, bg: string): number {
    const a = luminance(fg) + .05;
    const b = luminance(bg) + .05;
    return Math.max(a, b) / Math.min(a, b);
}

// For translucent text backings, bound both fractional and quantized
// compositing by rounding each channel toward the foreground polarity.
function mix(bg: string, fg: string, alpha: number, lightText?: boolean): string {
    const a = parseInt(bg.slice(1), 16);
    const b = parseInt(fg.slice(1), 16);
    const round = lightText === undefined ? Math.round : lightText ? Math.ceil : Math.floor;
    let n = 0;
    for (const shift of [16, 8, 0]) {
        n |= round((a >> shift & 255) * (1 - alpha) + (b >> shift & 255) * alpha) << shift;
    }
    return '#' + n.toString(16).padStart(6, '0').toUpperCase();
}

// All the backgrounds for one role share polarity. First keep the six locked
// status colours readable by constraining the grounds. This also guarantees
// a passing endpoint for the subsequent text and graphic projections.
function readable(color: string, against: string[], white: boolean, min = 4.5, series = false): string {
    const passes = (value: string) => against.every(bg => contrastRatio(value, bg) >= min
        && (!series || contrastRatio(mix(bg, value, .85), bg) >= 3.035));
    if (passes(color)) { return color; }
    let lo = 0;
    let hi = 255;
    const end = white ? '#FFFFFF' : '#000000';
    while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (passes(mix(color, end, mid / 255))) { hi = mid; }
        else { lo = mid; }
    }
    return mix(color, end, hi / 255);
}

export function rawPalette(draft: PaletteDraft, mode: PaletteMode, period: Period = 'short'): PaletteColors {
    return paletteRawColors(draft, mode, period);
}

function protect(c: PaletteColors, dark: boolean, print: boolean): void {
    const states = [c.ok, c.retry, c.fail, c.warning, c.critical, c.unknown];
    if (!print) {
        for (const key of ['bg', 'paper', 'pane', 'soft', 'track', 'c0'] as const) {
            c[key] = readable(c[key], states, !dark);
        }
    }
    const surfaces = [c.bg, c.paper, c.pane, c.soft];
    const charts = [...surfaces, c.track];
    const grounds = [...charts, c.c0];
    if (!print) {
        for (const key of ['ink', 'sub', 'muted', 'accent'] as const) {
            c[key] = readable(c[key], surfaces, dark);
        }
        c.focus = readable(c.focus, charts, dark, 3);
        c.stripe = readable(c.stripe, grounds, dark, 3.41);
    }
    c.highlight = readable(c.highlight, surfaces, dark);
    for (const key of dataRoles) {
        c[key] = readable(c[key], charts, dark, 3);
        if (key === 'selected') { c[key] = readable(c[key], [c.paper], dark, 3.41); }
    }
    for (const key of seriesRoles) { c[key] = readable(c[key], grounds, dark, 3.41, true); }
}

function project(
    theme: EffectiveThemeId, pattern: boolean, draft?: PaletteDraft, period: Period = 'short',
    surface: 'panel' | 'native' = 'panel',
): { colors: PaletteColors; tokens: SanrokTokenPalette } {
    const dark = isDarkPolarityTheme(theme);
    const mode = dark ? 'dark' : 'light';
    const hc = theme === 'hc-dark' || theme === 'hc-light';
    const print = theme === 'paper' || theme === 'ink';
    const p = baseTokens(theme);
    const overlay = dark ? SANROK_CB_SERIES.darkGround : SANROK_CB_SERIES.lightGround;
    const standard = MONITOR_COLORS[mode];
    const raw = draft && !hc ? rawPalette(draft, mode, period) : undefined;
    // One explicit outer colour applies to both periods. It can match either
    // standard quota colour and still be an intentional print override.
    const fixedOuter = print && draft && raw && Object.hasOwn(draft[mode], 'outer')
        && raw.outer === rawPalette(draft, mode, period === 'short' ? 'week' : 'short').outer;
    const custom = raw && (draft?.base !== neon.id || fixedOuter || paletteRoles.some(k =>
        raw[k] !== (k === 'outer' ? standard[period] : standard[k])));
    const c = { ...standard, outer: standard[period] };
    if (print || hc) {
        Object.assign(c, {
            bg: p.bg, paper: p.surface, pane: p.surfaceWell, soft: p.surfaceActive, line: p.border,
            ink: p.ink, sub: p.inkSecondary, muted: p.inkMuted, accent: p.accent, stripe: p.controlBorder,
            track: p.surfaceWell, c0: p.surfaceWell, focus: p.ink, unknown: p.inkMuted,
            ok: p.goodText, retry: p.warnText, fail: p.dangerText, warning: p.warn, critical: p.danger,
        });
    }
    if (print) {
        // The HUD has fixed print fills. IDE charts and the CDP shadow roots
        // instead inherit the textured series, before any per-role edits.
        const fills = surface === 'native' && pattern ? overlay : p;
        Object.assign(c, {
            highlight: p.ink, meter: fills.c1, short: fills.c5, week: fills.c2, bar: p.c1, selected: p.c4,
            ring: fills.c1, inner: fills.c1, outer: period === 'week' ? fills.c2 : fills.c5,
        });
        for (const key of seriesRoles) { c[key] = p[key]; }
    }
    if (custom && raw) {
        if (print) {
            // A one-role edit to Neon must not replace the other print defaults.
            for (const key of ['highlight', ...dataRoles, ...seriesRoles] as const) {
                const source = key === 'outer' ? period : key === 'ring' || key === 'inner' ? 'meter' : key;
                if (draft?.base !== neon.id || raw[source] !== standard[source] || raw[key] !== raw[source]
                    || (key === 'outer' && fixedOuter)) {
                    c[key] = raw[key];
                }
            }
        } else {
            Object.assign(c, raw);
        }
    }
    const heat = c.c3;
    if (pattern) {
        for (const key of seriesRoles) { c[key] = overlay[key]; }
    }
    if (custom) { protect(c, dark, print); }
    const tokens = { ...(custom && !print ? standardPalette(mode, c) : p), ...(pattern ? overlay : {}) };
    for (const key of seriesRoles) { tokens[key] = c[key]; }
    if (custom) {
        const surfaces = [c.bg, c.paper, c.pane, c.soft];
        if (pattern) {
            if (!print) { tokens.h3 = readable(heat, [...surfaces, c.track, c.c0], dark, 3.41, true); }
            for (const key of ['c7', 'c8', 'c9'] as const) {
                tokens[key] = readable(tokens[key], surfaces, dark, 3.41);
            }
        }
        // Badges can be nested in active rows. Use an opaque wash when a
        // translucent one would depend on the colour of the underlying row.
        if (!print && (draft?.base !== neon.id || c.bg !== p.bg || c.paper !== p.surface
            || c.pane !== p.surfaceWell || c.soft !== p.surfaceActive)) {
            const wash = (color: string, label: string, opacity: number) =>
                readable(mix(c.paper, color, opacity), [label], !dark);
            tokens.goodSoft = wash(c.ok, c.ok, dark ? .12 : .06);
            tokens.warnSoft = wash(c.warning, c.retry, dark ? .12 : .07);
            tokens.dangerSoft = wash(c.critical, c.fail, dark ? .067 : .06);
            surfaces.push(tokens.goodSoft, tokens.warnSoft, tokens.dangerSoft);
        }
        // Partition labels sit on a 16% series wash or a 90% surface pill.
        const grounds = [...surfaces, mix(c.pane, c.line, .24, dark)];
        for (const color of [...seriesRoles.map(key => c[key]), tokens.c7]) {
            for (const bg of [c.paper, c.pane]) {
                grounds.push(mix(bg, color, .16, dark), mix(mix(bg, color, .85, dark), c.paper, .9, dark));
            }
        }
        tokens.ink = c.ink = readable(c.ink, grounds, dark);
        tokens.inkSecondary = c.sub = readable(c.sub, grounds, dark);
        const muted = draft?.base === neon.id && c.muted === standard.muted ? p.inkMuted : c.muted;
        tokens.inkMuted = readable(muted, grounds, dark);
    }
    c.muted = tokens.inkMuted;
    return { colors: c, tokens };
}

export function resolvePalette(draft: PaletteDraft, mode: PaletteMode, period: Period = 'short'): PaletteColors {
    return resolveThemePalette(draft, mode, false, period);
}

export function resolveThemePalette(
    draft: PaletteDraft | PaletteView, theme: EffectiveThemeId, pattern = false, period: Period = 'short',
): PaletteColors {
    // A draft previews the panel. A committed view describes the host paint
    // where one exists. The HUD always uses the panel projection in variables().
    if (Object.hasOwn(draft, 'activeId') && Object.hasOwn(draft, 'rev')) {
        const view = normalizePaletteView(draft);
        return resolveNativePalette(view, theme, pattern, period)?.colors ?? project(theme, pattern, view, period).colors;
    }
    return project(theme, pattern, draft, period).colors;
}

/** Receives a normalized view. No paint on a default side or in high contrast. */
export function resolveNativePalette(
    view: PaletteView | undefined, theme: EffectiveThemeId, pattern = false, period: Period = 'short',
) {
    if (!view || theme === 'hc-light' || theme === 'hc-dark') { return; }
    const side = view[isDarkPolarityTheme(theme) ? 'dark' : 'light'];
    if (view.base === neon.id && !Object.keys(side).length) { return; }
    const { colors, tokens } = project(theme, pattern, view, period, 'native');
    // A Neon edit to a chart must leave the host's status text alone.
    // CDP uses the print accent on its hero, the IDE owns its own foreground.
    const hasHighlight = view.base !== neon.id || !!side.highlight;
    if (!hasHighlight && (theme === 'paper' || theme === 'ink')) { colors.highlight = colors.accent; }
    return { colors, tokens, hasHighlight, outerWeek: side.outer ? colors.outer : colors.week };
}

export function resolveThemeTokenPalette(
    theme: EffectiveThemeId, pattern = false, draft?: PaletteDraft,
): SanrokTokenPalette {
    return project(theme, pattern, draft).tokens;
}

function variables(theme: EffectiveThemeId, pattern: boolean, draft?: PaletteDraft): Record<string, string> {
    const { colors: c, tokens } = project(theme, pattern, draft);
    return {
        ...paletteToCssVariablesMap(tokens),
        '--ed-highlight': c.highlight, '--ed-soft': c.soft,
        '--ed-meter': c.meter, '--ed-short': c.short, '--ed-week': c.week,
        '--ed-ring': c.ring, '--ed-inner': c.inner, '--ed-outer': c.outer,
        '--ed-bar': c.bar, '--ed-selected': c.selected,
        '--ed-track': c.track, '--ed-focus': c.focus,
        '--ed-other': c.c0, '--ed-stripe': c.stripe, '--ed-unknown': c.unknown,
        '--ed-chart-cache-text': readable(c.c2, [c.bg, c.paper, c.pane, c.soft], isDarkPolarityTheme(theme)),
        '--ed-ok': c.ok, '--ed-retry': c.retry, '--ed-fail': c.fail,
    };
}

const defaults = PANEL_THEMES.map(theme => ({
    theme, normal: variables(theme, false), pattern: variables(theme, true),
}));

// Emit every changed property on *all* grounds. Otherwise the unqualified
// dark fallback could leak through an unchanged light or high-contrast role.
function renderRules(inline: boolean, draft?: PaletteDraft): string {
    const keys = new Set<string>();
    const patterned = new Set<string>();
    const rows = defaults.map(({ theme, normal, pattern }) => {
        const base = draft ? variables(theme, false, draft) : normal;
        const cb = draft ? variables(theme, true, draft) : pattern;
        for (const key in normal) {
            if (!draft || base[key] !== normal[key] || cb[key] !== pattern[key]) { keys.add(key); }
            if (cb[key] !== base[key] || pattern[key] !== normal[key]) { patterned.add(key); }
        }
        return { theme, base, cb };
    });
    if (!keys.size) { return ''; }
    const series = [...keys].filter(k => patterned.has(k));
    const lines = (values: Record<string, string>, names: string[]) =>
        names.map(k => `${k}: ${values[k]};`).join('\n');
    return rows.map(({ theme, base, cb }) => {
        const selectors = paletteSelectors(theme, inline);
        const extra = draft ? '' : `
            color-scheme: ${isDarkPolarityTheme(theme) ? 'dark' : 'light'};
            ${inline ? 'box-shadow: var(--ed-shadow-card);' : ''}
            ${theme === 'paper' || theme === 'ink' ? '--ed-accent-text: color-mix(in srgb, var(--ed-accent) 70%, var(--ed-ink));' : ''}
            ${theme.startsWith('hc-') ? '--ctx-cat-free: var(--ed-bg); --ctx-cat-free-border: var(--ed-border);' : ''}`;
        const pattern = ':where([data-a11y-pattern="true"], [data-a11y-pattern="1"])';
        const overlay = series.length ? `
        ${selectors.map(s => s + pattern).join(',\n        ')} {
${lines(cb, series)}
        }` : '';
        return `
        ${selectors.join(',\n        ')} {
${lines(base, [...keys])}${extra}
        }${overlay}`;
    }).join('\n');
}

export function defaultPaletteCss(inline: boolean): string {
    return renderRules(inline);
}

/** Replace the previous style's text on preview, acknowledgement and cancel. */
export function paletteCss(draft: PaletteDraft, inline = false): string {
    if (draft.base === neon.id && !Object.keys(draft.light).length && !Object.keys(draft.dark).length) {
        return '';
    }
    const delta = renderRules(inline, draft);
    return delta ? `@media not (forced-colors: active){${delta}}` : '';
}

import { MONITOR_COLORS } from './core/monitor-colors';

export type PrimaryThemeId = 'paper' | 'ink' | 'light' | 'dark';
export type HighContrastThemeId = 'hc-dark' | 'hc-light';
export type EffectiveThemeId = PrimaryThemeId | HighContrastThemeId;
export type ThemeModeSetting = 'auto' | PrimaryThemeId;
export type AutoThemePair = 'light-dark' | 'paper-ink';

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
function standardPalette(scheme: keyof typeof MONITOR_COLORS): SanrokTokenPalette {
    const c = MONITOR_COLORS[scheme];
    const dark = scheme === 'dark';
    return {
        bg: c.bg, surface: c.paper, surfaceWell: c.pane, surfaceActive: c.soft, cliBg: c.pane,
        border: c.line, controlBorder: c.stripe,
        // Muted labels also sit on a 16% series wash over the well. Six RGB
        // steps darker keeps the light theme above 4.5:1 even with patterns.
        ink: c.ink, inkSecondary: c.sub, inkMuted: dark ? c.muted : '#5C5F64', inkFaint: c.muted,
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

export const LINUX_SAFE_CJK_FONT_STACK =
    '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "WenQuanYi Micro Hei", "WenQuanYi Zen Hei", "Droid Sans Fallback", sans-serif';

export interface ResolveEffectiveThemeOptions {
    readonly themeMode?: ThemeModeSetting;
    readonly autoThemePair?: AutoThemePair;
    readonly prefersDark?: boolean;
    /** Host high-contrast detection ALWAYS wins over user manual or `auto` selection (`D08`). */
    readonly hostHighContrast?: HighContrastThemeId | null;
}

export function resolveEffectiveThemeId(options: ResolveEffectiveThemeOptions): EffectiveThemeId {
    if (options.hostHighContrast === 'hc-dark' || options.hostHighContrast === 'hc-light') {
        return options.hostHighContrast;
    }
    const mode = options.themeMode ?? 'auto';
    if (mode === 'paper' || mode === 'ink' || mode === 'light' || mode === 'dark') {
        return mode;
    }
    const pair = options.autoThemePair ?? 'light-dark';
    const dark = options.prefersDark === true;
    if (pair === 'paper-ink') {
        return dark ? 'ink' : 'paper';
    }
    return dark ? 'dark' : 'light';
}

/**
 * Deterministic 42-token resolution (`D08`):
 * - `hc-dark` inherits `27/42` tokens from `dark` (+ `CB_DARK_9` when `a11yPatternOverlay`) + `15` `hcDark15`.
 * - `hc-light` inherits `27/42` tokens from `light` (+ `CB_LIGHT_9` when `a11yPatternOverlay`) + `15` `hcLight15`.
 */
export function resolveThemeTokenPalette(
    theme: EffectiveThemeId,
    a11yPatternOverlay = false,
): SanrokTokenPalette {
    if (theme === 'hc-dark') {
        return {
            ...SANROK_BASE_PALETTES.dark,
            ...(a11yPatternOverlay ? SANROK_CB_SERIES.darkGround : {}),
            ...SANROK_HC_OVERRIDES.hcDark15,
        };
    }
    if (theme === 'hc-light') {
        return {
            ...SANROK_BASE_PALETTES.light,
            ...(a11yPatternOverlay ? SANROK_CB_SERIES.lightGround : {}),
            ...SANROK_HC_OVERRIDES.hcLight15,
        };
    }
    const isDarkGround = theme === 'ink' || theme === 'dark';
    const cbOverlay = a11yPatternOverlay
        ? isDarkGround
            ? SANROK_CB_SERIES.darkGround
            : SANROK_CB_SERIES.lightGround
        : {};
    return {
        ...SANROK_BASE_PALETTES[theme],
        ...cbOverlay,
    };
}

export function isDarkPolarityTheme(theme: EffectiveThemeId): boolean {
    return theme === 'ink' || theme === 'dark' || theme === 'hc-dark';
}

/**
 * Opposite-polarity switches (`Paper/Light/hc-light` <-> `Ink/Dark/hc-dark`) or
 * `prefers-reduced-motion: reduce` cut synchronously in `0ms` (`[data-polarity-switching="1"]`);
 * same-polarity switches (`Paper <-> Light`, `Ink <-> Dark`) glide over `260ms linear` (`CC-51`).
 */
export function shouldSuppressPolarityTransition(
    prevTheme: EffectiveThemeId,
    nextTheme: EffectiveThemeId,
    prefersReducedMotion = false,
): boolean {
    if (prefersReducedMotion) {
        return true;
    }
    return isDarkPolarityTheme(prevTheme) !== isDarkPolarityTheme(nextTheme);
}

export function paletteToCssVariablesMap(
    palette: SanrokTokenPalette,
): Readonly<Record<string, string>> {
    return {
        '--ed-bg': palette.bg,
        '--ed-surface': palette.surface,
        '--ed-surface-well': palette.surfaceWell,
        '--ed-surface-active': palette.surfaceActive,
        '--ed-cli-bg': palette.cliBg,
        '--ed-border': palette.border,
        '--ed-control-border': palette.controlBorder,
        '--ed-ink': palette.ink,
        '--ed-ink-secondary': palette.inkSecondary,
        '--ed-ink-muted': palette.inkMuted,
        '--ed-ink-faint': palette.inkFaint,
        '--ed-chrome-fill': palette.chromeFill,
        '--ed-chrome-sub': palette.chromeSub,
        '--ed-cta-ink': palette.ctaInk,
        '--ed-accent': palette.accent,
        '--ed-good': palette.good,
        '--ed-good-text': palette.goodText,
        '--ed-good-soft': palette.goodSoft,
        '--ed-warn': palette.warn,
        '--ed-warn-text': palette.warnText,
        '--ed-warn-soft': palette.warnSoft,
        '--ed-danger': palette.danger,
        '--ed-danger-text': palette.dangerText,
        '--ed-danger-soft': palette.dangerSoft,
        '--c1': palette.c1,
        '--c2': palette.c2,
        '--c3': palette.c3,
        '--c4': palette.c4,
        '--c5': palette.c5,
        '--c6': palette.c6,
        '--c7': palette.c7,
        '--c8': palette.c8,
        '--c9': palette.c9,
        '--h0': palette.h0,
        '--h1': palette.h1,
        '--h2': palette.h2,
        '--h3': palette.h3,
        '--h4': palette.h4,
        '--h-stroke': palette.hStroke,
        '--ed-shadow-card': palette.shadowCard,
        '--ed-shadow-seg': palette.shadowSeg,
        '--ed-shadow-pop': palette.shadowPop,
    };
}

// The panel and embedded preview also need independent data and interaction roles.
// Use neutral track grounds in HC so the structural border cannot obscure a bar end.
function renderPaletteTokenCssLines(theme: EffectiveThemeId): string {
    const p = resolveThemeTokenPalette(theme);
    const c = MONITOR_COLORS[isDarkPolarityTheme(theme) ? 'dark' : 'light'];
    const print = theme === 'paper' || theme === 'ink';
    const hc = theme === 'hc-light' || theme === 'hc-dark';
    const variables = {
        ...paletteToCssVariablesMap(p),
        '--ed-highlight': print ? p.ink : c.highlight,
        '--ed-soft': p.surfaceActive,
        '--ed-meter': print ? p.c1 : c.meter,
        '--ed-short': print ? p.c5 : c.short,
        '--ed-week': print ? p.c2 : c.week,
        '--ed-bar': print ? p.c1 : c.bar,
        '--ed-selected': print ? p.c4 : c.selected,
        '--ed-track': hc || print ? p.surfaceWell : c.track,
        '--ed-focus': hc || print ? p.ink : c.focus,
        '--ed-other': hc || print ? p.surfaceWell : c.c0,
        '--ed-stripe': p.controlBorder,
        '--ed-unknown': hc || print ? p.inkMuted : c.unknown,
        '--ed-ok': p.goodText,
        '--ed-retry': p.warnText,
        '--ed-fail': p.dangerText,
    };
    return Object.entries(variables).map(([k, v]) => `${k}: ${v};`).join('\n');
}

function renderSeriesOverlayCssLines(overlay: SanrokSeriesOverlay): string {
    return Object.entries(overlay)
        .map(([k, v]) => `--${k}: ${v};`)
        .join('\n');
}

/**
 * Give the dashboard a single palette per state. The bridge can change data-acm-theme
 * before data-theme, and IDE theme classes survive an explicit user selection.
 * Effective attributes therefore have low specificity, an explicit mode or the
 * active host pair wins next, and HC wins last. Apply +CB with the same selectors
 * and specificity as its ground so a previous series cannot leak into a new theme.
 */
function renderPanelPalette(theme: EffectiveThemeId): string {
    const dark = isDarkPolarityTheme(theme);
    const scheme = dark ? 'dark' : 'light';
    const effective = `[data-acm-theme="${theme}"], :not([data-acm-theme])[data-theme="${theme}"]`;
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
    const series = dark ? SANROK_CB_SERIES.darkGround : SANROK_CB_SERIES.lightGround;
    const pattern = ':where([data-a11y-pattern="true"], [data-a11y-pattern="1"])';
    return `
        ${selectors.join(',\n        ')} {
${renderPaletteTokenCssLines(theme)}
            color-scheme: ${scheme};
            ${theme === 'paper' || theme === 'ink' ? '--ed-accent-text: color-mix(in srgb, var(--ed-accent) 70%, var(--ed-ink));' : ''}
            ${hc ? '--ctx-cat-free: var(--ed-bg); --ctx-cat-free-border: var(--ed-border);' : ''}
        }
        ${selectors.map(s => s + pattern).join(',\n        ')} {
${renderSeriesOverlayCssLines(series)}
        }`;
}

/**
 * Zero-specificity `:where(#acm-inline-root)` rules for host-embedded inline widgets
 * (`widget-inline-preview.html` parity, `CC-55` zero host style leakage).
 */
export function getInlineWidgetStyles(): string {
    return `
        :where(#acm-inline-root),
        :where(#acm-inline-root) :where(*, *::before, *::after) {
            box-sizing: border-box;
            border-width: 0;
            border-style: solid;
            border-color: var(--ed-border);
            backdrop-filter: none;
        }
        :where(#acm-inline-root) {
            --ed-sans-cjk: ${LINUX_SAFE_CJK_FONT_STACK};
            --ed-numbers: ui-rounded, "SF Pro Rounded", "Avenir Next", var(--ed-sans-cjk);
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", var(--ed-sans-cjk);
            font-size: 13px;
            line-height: 1.5;
            font-variant-numeric: tabular-nums lining-nums;
            color: var(--ed-ink);
            background: var(--ed-bg);
        }
${PANEL_THEMES.map(theme => {
    const dark = isDarkPolarityTheme(theme);
    const scope = `:where(#acm-inline-root:is([data-acm-theme="${theme}"], :not([data-acm-theme])[data-theme="${theme}"]))`;
    return `
        ${scope} {
${renderPaletteTokenCssLines(theme)}
            color-scheme: ${dark ? 'dark' : 'light'};
            box-shadow: var(--ed-shadow-card);
        }
        ${scope}:where([data-a11y-pattern="true"], [data-a11y-pattern="1"]) {
${renderSeriesOverlayCssLines(dark ? SANROK_CB_SERIES.darkGround : SANROK_CB_SERIES.lightGround)}
        }`;
}).join('\n')}
    `;
}

export function getEditorialStyles(): string {
    return `
        /* Panel reset. Keep inline styles isolated from the host. */
        *, *::before, *::after {
            box-sizing: border-box;
            border-width: 0;
            border-style: solid;
            border-color: var(--ed-border);
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
        }
        [hidden] { display: none !important; }

        /* Semantic roles shared across tabs and drawers. */
        body {
            /* Legacy v1 Compatibility Aliases (mapped 1:1 to 42-token SSOT) */
            --ed-surface-hover: color-mix(in srgb, var(--ed-surface), var(--ed-surface-well) 60%);
            --ed-surface-overlay: var(--ed-surface);
            --ed-input-bg: var(--ed-surface-well);
            --ed-border-strong: var(--ed-control-border);
            --ed-accent-hover: var(--ed-accent);
            --ed-accent-track: var(--ed-accent);
            --ed-accent-ink: var(--ed-cta-ink);
            --ed-accent-text: var(--ed-accent);
            --ed-accent-tint: var(--ed-soft);
            --ed-accent-soft: var(--ed-accent-tint);
            --ed-accent-border: color-mix(in srgb, var(--ed-accent) 36%, transparent);
            --ed-good-fill: var(--ed-good);
            --ed-good-tint: var(--ed-good-soft);
            --ed-good-border: color-mix(in srgb, var(--ed-good) 36%, transparent);
            --ed-warn-fill: var(--ed-warn);
            --ed-warn-tint: var(--ed-warn-soft);
            --ed-warn-border: color-mix(in srgb, var(--ed-warn) 36%, transparent);
            --ed-danger-fill: var(--ed-danger);
            --ed-danger-tint: var(--ed-danger-soft);
            --ed-danger-border: color-mix(in srgb, var(--ed-danger) 38%, transparent);
            --ed-chart-input: var(--c1);
            --ed-chart-output: var(--c5);
            --ed-chart-cache: var(--c2);
            --ed-chart-thinking: var(--c7);
            --ed-shadow-popover: var(--ed-shadow-pop);
            --ed-shadow-tooltip: var(--ed-shadow-pop);
            --ed-shadow-segment: var(--ed-shadow-seg);

            /* Context composition, including the legacy overview breakdown. */
            --ctx-cat-rules-skills: var(--c1);
            --ctx-cat-tools: var(--c2);
            --ctx-cat-system: var(--c3);
            --ctx-cat-assistant: var(--c4);
            --ctx-cat-subagents: var(--c5);
            --ctx-cat-plugins-mcp: var(--c6);
            --ctx-cat-user: var(--c7);
            --ctx-cat-media: var(--c9);
            --ctx-cat-other: repeating-linear-gradient(120deg, var(--ed-other) 0 5px, var(--ed-stripe) 5px 7px);
            --ctx-cat-free: var(--ed-border);

            /* Typography (Zero-Songti CJK/Latin Discipline + Linux CJK Stack) */
            --ed-sans-cjk: ${LINUX_SAFE_CJK_FONT_STACK};
            --ed-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", var(--ed-sans-cjk);
            --ed-numbers: ui-rounded, "SF Pro Rounded", "Avenir Next", var(--ed-sans);
            --ed-display-latin: var(--ed-numbers);
            --ed-mono: var(--vscode-editor-font-family, ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace);

            /* Geometry & Same-Polarity 260ms Linear Glide */
            --ed-radius-xs: 4px;
            --ed-radius-sm: 8px;
            --ed-radius-md: 10px;
            --ed-radius-lg: 12px;
            --ed-radius-pill: 9999px;
            --ed-column: 1072px;
            --ed-gutter: clamp(12px, 4vw, 48px);
            --ed-gap-sm: 8px;
            --ed-gap: clamp(12px, 1.8vw, 20px);
            --ed-pad: clamp(12px, 2vw, 22px);
            --ed-control-height: clamp(30px, 4vw, 36px);
            --ed-ease: cubic-bezier(0.2, 0, 0, 1);
            --ed-ease-spring: cubic-bezier(0.2, 0.8, 0.2, 1);
            --ed-dur-fast: 150ms;
            --ed-dur-med: 220ms;
            --ed-polarity-glide: 260ms linear;

            background: var(--ed-bg);
            color: var(--ed-ink);
            padding: 0;
            min-height: 100vh;
            font-family: var(--ed-sans);
            font-size: max(var(--vscode-font-size, 13px), clamp(13px, 1.35vw, 15px));
            line-height: 1.5;
            font-variant-numeric: tabular-nums lining-nums;
            accent-color: var(--ed-accent);
            transition: background-color var(--ed-polarity-glide), color var(--ed-polarity-glide), border-color var(--ed-polarity-glide);
        }

${PANEL_THEMES.map(renderPanelPalette).join('\n')}
${getEditorialBaseStyles()}
    `;
}

export function getEditorialBaseStyles(): string {
    return `
        body:is(.vscode-high-contrast, .vscode-high-contrast-light,
            [data-vscode-theme-kind="vscode-high-contrast"], [data-vscode-theme-kind="vscode-high-contrast-light"],
            [data-acm-theme="hc"], [data-acm-theme="hc-dark"], [data-acm-theme="hc-light"])
            :is(.ctx-dot.is-free, .ctx-seg-slice.is-free) {
            background: var(--ctx-cat-free, Canvas);
            outline: 1px solid var(--ctx-cat-free-border, var(--ed-border));
            opacity: 1;
        }
        @media (forced-colors: active) {
            * {
                forced-color-adjust: auto;
                box-shadow: none !important;
            }
            body .ctx-seg-slice:not(.is-free),
            body .ctx-dot:not(.is-free),
            body .ctx-legend-swatch,
            body :is(.quota-bar-wrap, .native-hud-quota-track, .native-hud-ring-svg, .q-elapsed) {
                forced-color-adjust: none;
            }
            body :is(.quota-bar, .native-hud-quota-fill, .native-hud-ring-svg *) { forced-color-adjust: none; }
            body .ctx-dot.is-free,
            body .ctx-seg-slice.is-free {
                background: Canvas;
                outline: 1px solid CanvasText;
            }
            body #acmRichTipPopover,
            body #acmPersistentDrawerRoot,
            body .conclusion-bar,
            body .overview-d9-banner,
            body .overview-swarm-strip,
            body .handoff-preview-box,
            body .recovery-brief-card,
            body .topbar-util-btn[aria-pressed="true"],
            body .tab-btn[aria-selected="true"] {
                border: 1px solid CanvasText;
                background: Canvas;
                color: CanvasText;
            }
            body :is(.app-onboarding-banner, .stg-card.is-target-highlight, .stg-globalrules-editor, .privacy-remask-placeholder) {
                border: 1px solid ButtonText;
                background: Canvas;
                color: CanvasText;
                forced-color-adjust: auto;
            }
        }
        body:is(.vscode-high-contrast, .vscode-high-contrast-light,
            [data-vscode-theme-kind="vscode-high-contrast"], [data-vscode-theme-kind="vscode-high-contrast-light"],
            [data-acm-theme="hc"], [data-acm-theme="hc-dark"], [data-acm-theme="hc-light"])
            :is(.overview-meter, .quota-bar-wrap, .prc-monthly-bar-wrap, .cost-bar-track, .tool-rank-bar-wrap, .acct-quota-bar, .telemetry-bar-track, .telemetry-cache-bar-track, .ctx-seg-bar, .ctx-dot) {
            outline: 1px solid var(--ed-border);
        }
        body:is(.vscode-high-contrast, .vscode-high-contrast-light,
            [data-vscode-theme-kind="vscode-high-contrast"], [data-vscode-theme-kind="vscode-high-contrast-light"],
            [data-acm-theme="hc"], [data-acm-theme="hc-dark"], [data-acm-theme="hc-light"])
            .telemetry-cache-seg + .telemetry-cache-seg {
            border-inline-start: 1px solid var(--ed-bg);
        }
        body:is(.vscode-high-contrast, .vscode-high-contrast-light,
            [data-vscode-theme-kind="vscode-high-contrast"], [data-vscode-theme-kind="vscode-high-contrast-light"],
            [data-acm-theme="hc"], [data-acm-theme="hc-dark"], [data-acm-theme="hc-light"])
            .toggle-cb:checked + .toggle-track {
            border-color: var(--ed-border);
        }
        body:is(.vscode-high-contrast, .vscode-high-contrast-light,
            [data-vscode-theme-kind="vscode-high-contrast"], [data-vscode-theme-kind="vscode-high-contrast-light"],
            [data-acm-theme="hc"], [data-acm-theme="hc-dark"], [data-acm-theme="hc-light"])
            .toggle-cb:checked + .toggle-track .toggle-thumb {
            background: var(--ed-accent-ink);
        }

        /* Controls, data and selection */
        /* Zero-specificity defaults also cover controls in incremental tab and drawer HTML.
         * A component's own class always wins. */
        :where(button, input, select, textarea) {
            color: inherit;
            font: inherit;
            font-variant-numeric: tabular-nums lining-nums;
        }
        :where(button, summary, select) { cursor: pointer; }
        :where(.tab-pane, .acm-drawer-body) :where(button:not([class]), select:not([class]), input:not([class], [type="range"], [type="checkbox"], [type="radio"], [type="hidden"]), textarea:not([class])) {
            border: 1px solid var(--ed-control-border);
            background: var(--ed-input-bg);
            color: var(--ed-ink);
            min-height: var(--ed-control-height);
            min-width: 0;
            max-width: 100%;
            padding: 4px 9px;
            border-radius: var(--ed-radius-sm);
            font-size: 12.5px;
            line-height: 1.4;
            overflow-wrap: anywhere;
        }
        :where(.tab-pane, .acm-drawer-body) :where(button:not([class])) {
            background: var(--ed-surface);
            font-weight: 550;
        }
        :where(.tab-pane, .acm-drawer-body) :where(button:not([class]):enabled:hover) {
            background: var(--ed-surface-hover);
        }
        :where(.tab-pane, .acm-drawer-body) :where(button:not([class]):is([aria-pressed="true"], [aria-selected="true"])) {
            color: var(--ed-accent-text);
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent);
        }
        :where(.tnum, .quota-cycle-table) {
            font-family: var(--ed-numbers);
            font-variant-numeric: tabular-nums lining-nums;
        }
        :where(table) { width: 100%; border-collapse: collapse; text-align: start; }
        :where(th, td) { padding: 10px 8px; vertical-align: middle; border-bottom: 1px solid var(--ed-border); }
        :where(th) { text-align: inherit; color: var(--ed-ink-secondary); font-size: .92em; font-weight: 550; }
        :where(tr:focus-within, tr[aria-selected="true"]) { background: var(--ed-soft); }
        :where(button, select, summary, a, input, textarea, [tabindex]):focus-visible {
            outline: 2px solid var(--ed-focus);
            outline-offset: 2px;
        }
        :where(button, input, select, textarea, summary, [tabindex], a) {
            scroll-margin-block-start: calc(var(--acm-topbar-h, 118px) + 8px);
        }
        :where(.mono) { font-family: var(--ed-mono); }
        :where(.btn-seg, .ctx-viz-toggle, .ov-seg-switch, .lang-switcher) {
            display: inline-flex;
            align-items: stretch;
            flex-wrap: wrap;
            max-width: 100%;
            padding: 2px;
            gap: 2px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid transparent;
            background: var(--ed-surface-well);
        }
        :where(.btn-seg, .ctx-viz-toggle, .ov-seg-switch, .lang-switcher) > :where(button) {
            background: transparent;
            color: var(--ed-ink-secondary);
            border: 1px solid transparent;
            border-radius: var(--ed-radius-xs);
            min-height: calc(var(--ed-control-height) - 6px);
            padding: 4px 10px;
            font-size: 13px;
            font-weight: 500;
            line-height: 1.35;
        }
        :where(.btn-seg, .ctx-viz-toggle, .ov-seg-switch, .lang-switcher) > :where(button:enabled:hover) {
            background: var(--ed-surface-hover);
            color: var(--ed-ink);
        }
        :where(.btn-seg, .ctx-viz-toggle, .ov-seg-switch, .lang-switcher) > :where(button:is(.active, .is-active, [aria-pressed="true"], [aria-selected="true"])) {
            background: var(--ed-soft);
            color: var(--ed-accent-text);
            text-decoration: underline;
            text-underline-offset: 3px;
            box-shadow: var(--ed-shadow-seg);
            font-weight: 600;
        }
        :where(.btn-seg > button:focus-visible) { outline-offset: -2px; }
        :where(.ctx-viz-btn, .ov-seg-btn, .lang-btn) { font-size: 12px; padding: 3px 7px; }
        body ::selection {
            background: var(--ed-soft);
            color: var(--ed-accent-text);
        }
        body :is(input, textarea) { caret-color: var(--ed-accent); }
        body :is(input, textarea)::placeholder { color: var(--ed-ink-muted); opacity: 1; }
        body a {
            color: var(--ed-accent-text);
            text-underline-offset: 0.2em;
            text-decoration-thickness: 1px;
        }

        /* ═══ 3. Bilingual Subordination & Display Typography ═══ */
        :where(.bi-sep) {
            font-family: var(--ed-sans);
            font-weight: 400;
            font-size: 0.88em;
            color: inherit;
            white-space: pre;
            margin-inline: 0.04em;
        }
        :where(.bi-zh) {
            font-family: var(--ed-sans-cjk);
            font-weight: 450;
            font-size: 0.92em;
            color: inherit;
            letter-spacing: 0;
        }
        /* Per-view narrow-pane compact language (<=480px CSS px, view-local only) */
        body[data-lang="both"][data-view-lang="zh"] :is(.bi-en, .bi-sep) { display: none; }
        body[data-lang="both"][data-view-lang="zh"] .bi-zh { font-size: 1em; color: inherit; font-weight: inherit; }
        body[data-lang="both"][data-view-lang="en"] :is(.bi-zh, .bi-sep) { display: none; }
        /* Initial HTML can arrive before the host reports its pane width. Match
         * the client-side compact-language choice on that first narrow paint. */
        @media (max-width: 480px) {
            body[data-lang="both"][data-view-lang="both"][data-primary-lang="zh"]
                :is(.panel-topbar, .native-hud-host) :is(.bi-en, .bi-sep),
            body[data-lang="both"][data-view-lang="both"][data-primary-lang="en"]
                :is(.panel-topbar, .native-hud-host) :is(.bi-zh, .bi-sep) { display: none; }
        }

        /* Native HUD auto-hide on Overview tab unless Always Show is enabled */
        body[data-active-tab="overview"][data-hud-auto-hide-overview="true"] .native-hud-host { display: none; }

        :where(.ed-pane-title, .about-hero-title, .profile-identity h2) {
            font: 620 clamp(20px, 2vw, 25px)/1.3 var(--ed-numbers);
            color: var(--ed-ink);
            letter-spacing: -.02em;
        }
        :where(.tab-btn, .cal-summary-btn, .lang-btn) .bi-zh { font-size: .9em; }
        .tab-btn:is(.active, [aria-selected=true]) .bi-zh { font-weight: 600; }

        /* The canvas and the compact status band keep their own neutral backgrounds. */
        #monitor-content {
            background: var(--ed-surface);
            padding-top: clamp(14px, 2.2vw, 28px);
            min-height: calc(100vh - var(--acm-topbar-h, 118px));
        }
        body .tab-pane {
            width: min(100%, calc(var(--ed-column) + 2 * var(--ed-gutter)));
            margin-inline: auto;
            padding-inline: var(--ed-gutter);
            padding-block-end: 44px;
            min-width: 0;
        }
        body .tab-pane :is(h2, h3) { overflow-wrap: anywhere; }
        :where(.card h2, .act-section-title, .stg-header h2, .about-section-title, .profile-section-header h2) {
            color: var(--ed-ink);
            font-family: var(--ed-sans);
            font-size: clamp(15px, 1.45vw, 18px);
            font-weight: 600;
            letter-spacing: -0.012em;
            line-height: 1.35;
            text-transform: none;
        }
        body .tab-pane .act-section-title { flex-wrap: wrap; }
        body .tab-pane :is(.act-section-title > .icon, .act-section-title > .act-icon, .card h2 .icon, .card h2 .act-icon) {
            color: var(--ed-accent);
            opacity: 1;
            width: 15px;
            height: 15px;
            flex-shrink: 0;
        }
        body .tab-pane :is(.act-section-title > .act-icon[stroke], .card h2 .act-icon[stroke]) {
            stroke: var(--ed-accent);
        }
        body .tab-pane .ed-pane-header { margin-block: 4px 16px; }
        body .tab-pane .ed-pane-header p {
            margin-top: 6px;
            color: var(--ed-ink-secondary);
            max-width: 68ch;
        }

        /* Leave the panels' own geometry and chart colours intact. */
        .overview-details > summary {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
            list-style: none;
            min-height: var(--ed-control-height);
        }
        .overview-details > summary::-webkit-details-marker { display: none; }
        .overview-details > summary::before {
            content: '';
            flex-shrink: 0;
            width: 6px;
            height: 6px;
            border-right: 1.5px solid currentColor;
            border-bottom: 1.5px solid currentColor;
            transform: rotate(-45deg);
        }
        .overview-details[open] > summary::before { transform: rotate(45deg); color: var(--ed-accent); }

        /* Quotas, model details and account status share a single reading column. */
        body .tab-pane .default-model-card {
            margin-bottom: 16px;
        }
        body .tab-pane :is(.model-quota-section, .model-info-section) {
            background: transparent;
            border: 0;
            border-top: 1px solid var(--ed-border);
            border-radius: 0;
            padding: var(--ed-gap) 0 0;
            margin: var(--ed-gap) 0 0;
            box-shadow: none;
        }
        body .tab-pane .model-info-image-section {
            margin-top: var(--ed-gap);
            padding-top: var(--ed-gap);
            border-top: 1px solid var(--ed-border);
        }
        body :is(.tab-pane, #slot-models) > :is(.model-quota-section, .model-info-section):first-child {
            border-top: 0;
            padding-top: 0;
            margin-top: 0;
        }
        body .quota-v2-toolbar,
        body [data-quota-empirical-disclaimer] > div {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: var(--ed-gap-sm);
        }
        body .quota-v2-toolbar { margin-bottom: var(--ed-gap); }
        body .quota-v2-toolbar .btn-seg {
            display: grid;
            grid-template-columns: auto minmax(0, 1fr);
        }
        body .quota-v2-toolbar .btn-seg > button { white-space: normal; }
        body :is([data-quota-burn-card], [data-quota-aligned-table], [data-quota-empirical-disclaimer]) {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            min-width: 0;
        }
        body [data-quota-empirical-disclaimer] {
            --accent-soft: var(--ed-accent-tint);
            margin-bottom: var(--ed-gap);
            padding: 10px var(--ed-pad);
            font-size: 12px;
            overflow-wrap: anywhere;
        }
        body [data-quota-empirical-disclaimer] > div { font-weight: 600; margin-bottom: 4px; }
        body [data-quota-empirical-disclaimer] .tnum { padding: 2px 6px; border-radius: var(--ed-radius-xs); }
        body [data-quota-aligned-table] .tbl-wrap {
            max-width: 100%;
            border-radius: inherit;
            overflow: auto;
            overscroll-behavior-inline: contain;
        }
        body [data-quota-aligned-table] table {
            width: 100%;
            min-width: 740px;
            font-size: 12.5px;
            border-collapse: collapse;
            text-align: start;
        }
        body [data-quota-aligned-table] :is(th, td) { padding: 10px 12px; text-align: start; }
        body [data-quota-aligned-table] th { background: var(--ed-surface-well); }
        body [data-quota-aligned-table] td { border-top: 1px solid var(--ed-border); }
        body [data-quota-aligned-table] .justify-between { display: flex; justify-content: space-between; gap: 6px; }
        body [data-quota-aligned-table] [data-qsort] {
            min-height: 24px;
            color: var(--ed-ink-secondary);
            font-weight: 600;
            background: transparent;
            text-align: start;
        }
        body [data-quota-aligned-table] [data-qsort]:not([data-qsort-dir="none"]) { color: var(--ed-accent-text); }
        body [data-aligned-quota-row]:is(:hover, :focus-visible) { background: var(--ed-surface-hover); }
        body [data-aligned-quota-row]:focus-visible { outline: 2px solid var(--ed-focus); outline-offset: -2px; }
        body [data-quota-burn-card] { margin-top: var(--ed-gap); padding: var(--ed-gap); }
        body #quotaBurnSvg { display: block; width: 100%; max-height: 360px; }
        #model-quota-heading { scroll-margin-block-start: calc(var(--acm-topbar-h, 118px) + 12px); }
        body .tab-pane .profile-technical-body .card {
            background: transparent;
            border: 0;
            border-radius: 0;
            padding: 0;
            margin: 0;
        }
        body .tab-pane .profile-technical-body .profile-two-col {
            padding-top: 16px;
            border-top: 1px solid var(--ed-border);
        }

        /* ═══ 10. Tab 6: Calendar (zero-overflow safety; tooltips handled by #acmRichTipPopover) ═══ */
        body .tab-pane .cal-grid {
            grid-template-columns: repeat(7, minmax(0, 1fr));
        }
        body .tab-pane .cal-overview-val,
        body .tab-pane .cal-day-total-val {
            overflow-wrap: anywhere;
        }

        /* About: group setup, feature navigation and reference material by task. */
        body .tab-pane .about-page {
            max-width: none;
            padding-top: 0;
            gap: 20px;
        }
        body .about-hero { padding: 0; }
        body .about-hero-heading .stg-status-pill { margin-inline-start: 0; }
        body .about-platform-chip { max-width: 100%; overflow-wrap: anywhere; }
        body .about-platform-active,
        body .about-ack-link { color: var(--ed-accent-text); }
        body .about-disclaimer-lead { color: var(--ed-danger-text); }
        body .about-cards {
            gap: var(--ed-gap-sm);
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 268px), 1fr));
        }
        @media (min-width: 1050px) {
            body .about-page {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
                align-items: start;
            }
            body .about-page > .about-section:has(.about-cards),
            body .about-page > [data-about-compliance] { grid-column: 1 / -1; }
        }
        body .tab-pane .about-section-title {
            align-items: baseline;
            flex-wrap: wrap;
            column-gap: 0;
            row-gap: 2px;
        }
        body .tab-pane .about-section-title svg {
            align-self: center;
            margin-inline-end: 8px;
        }
        body .tab-pane .about-section-disclaimer .about-section-title svg {
            color: var(--ed-danger-text);
        }
        body .tab-pane .about-info-box {
            border-left-width: 1px;
            padding: var(--ed-pad);
            box-shadow: none;
        }
        body[data-lang="both"] .tab-pane .about-card-desc {
            display: block;
            -webkit-line-clamp: unset;
            overflow: visible;
        }

        body .panel-topbar :is(.tab-btn, .lang-btn):focus-visible { outline-offset: -3px; }
        body .tab-pane .num-spinner .threshold-input:focus-visible { outline: none; }
        body .tab-pane .num-spinner:focus-within {
            border-color: var(--ed-accent);
            outline: 2px solid var(--ed-focus);
            outline-offset: 1px;
        }

        body :is(.panel-topbar, .tab-pane) [data-tooltip]::after {
            content: none !important;
            display: none !important;
        }

        /* ═══ Unified Body-Level Adaptive Popover Engine (#acmRichTipPopover) ═══ */
        body .acm-rich-tip {
            position: fixed;
            top: 0;
            left: 0;
            z-index: 950;
            box-sizing: border-box;
            width: max-content;
            min-width: 140px;
            max-width: min(300px, calc(100vw - 16px));
            max-height: min(340px, calc(100vh - 24px));
            overflow-y: auto;
            overscroll-behavior: contain;
            padding: 12px 14px;
            border-radius: var(--ed-radius-md);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-overlay);
            color: var(--ed-ink);
            box-shadow: var(--ed-shadow-popover);
            font-family: var(--ed-sans);
            font-size: 14px;
            line-height: 1.48;
            word-break: break-word;
            overflow-wrap: anywhere;
            user-select: text;
        }
        body .acm-rich-tip[hidden] {
            display: none;
        }
        body .acm-rich-tip.is-preview {
            pointer-events: none;
        }
        body .acm-rich-tip[data-pinned="true"] {
            border-color: var(--ed-accent-border);
        }
        body .acm-rich-tip-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 8px;
            margin-bottom: 5px;
        }
        body .acm-rich-tip-head[hidden] {
            display: none;
        }
        body .acm-rich-tip-title {
            font-size: 14px;
            font-weight: 650;
            color: var(--ed-ink);
            line-height: 1.35;
            min-width: 0;
        }
        body .acm-rich-tip-close {
            appearance: none;
            border: 1px solid transparent;
            background: transparent;
            color: var(--ed-ink-muted);
            width: 28px;
            height: 28px;
            margin: -2px -4px -2px 0;
            padding: 0;
            border-radius: var(--ed-radius-xs);
            font-size: 14px;
            line-height: 1;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            flex-shrink: 0;
        }
        body .acm-rich-tip-close[hidden] {
            display: none;
        }
        body .acm-rich-tip-close:hover {
            background: var(--ed-surface-hover);
            color: var(--ed-ink);
            border-color: var(--ed-border-strong);
        }
        body .acm-rich-tip-close:focus-visible {
            background: var(--ed-surface-hover);
            color: var(--ed-ink);
            border-color: var(--ed-accent);
            outline: 2px solid var(--ed-accent);
            outline-offset: 1px;
        }
        body .acm-rich-tip-body {
            color: var(--ed-ink-secondary);
            white-space: pre-line;
            font-size: 13px;
            line-height: 1.6;
        }
        body .acm-rich-tip-body .acm-rich-tip-lead {
            margin: 0 0 6px;
            white-space: pre-line;
        }
        body .acm-rich-tip-meta {
            margin-top: 6px;
            padding-top: 6px;
            border-top: 1px solid var(--ed-border);
            color: var(--ed-ink-muted);
            font-size: 11px;
            line-height: 1.42;
            white-space: pre-line;
        }
        body .acm-rich-tip-meta[hidden] {
            display: none;
        }
        body .rich-tip-disabled-wrap {
            display: inline-flex;
            align-items: center;
            position: relative;
            cursor: help;
            border-radius: var(--ed-radius-sm);
        }
        body .rich-tip-disabled-wrap:focus-visible {
            outline: 2px solid var(--ed-focus);
            outline-offset: 2px;
        }
        body .rich-tip-disabled-wrap > button:disabled,
        body .rich-tip-disabled-wrap > [disabled] {
            pointer-events: none;
        }
        :where([data-tip-body], [data-tip-html-id]) { scroll-margin-inline: 12px; }
        body:not([data-hide-hover-tips="true"]) :where([data-tip-body]:not(button, a, input, summary, select)) { cursor: help; }
        :where(button, input, select, textarea):where(:disabled) {
            cursor: not-allowed;
            color: var(--ed-ink-muted);
        }

        @media (hover: hover) {
            .tab-btn:not(.active):hover,
            .action-btn:enabled:not(.active, [aria-pressed="true"], .is-primary):hover,
            .acct-popover-trigger:not(.is-open):hover,
            :where(.toggle-row, .collapsible > summary, .overview-details > summary,
                .profile-technical > summary, .model-quota-details > summary, .recent-calls-table tbody tr):hover {
                color: var(--ed-ink);
                background: var(--ed-surface-hover);
            }
        }

        /* ═══ 14. Responsive Layout Breakpoints (320px–1440px Zero Overflow) ═══ */
        body #tab-settings :is(.stg-card, #quotaNotifyInput) { scroll-margin-block-start: calc(var(--acm-topbar-h, 118px) + 12px); }
        body .stg-categories {
            display: grid;
            gap: var(--ed-gap);
            align-items: start;
        }
        body .stg-column { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ed-gap-sm); min-width: 0; }
        body .stg-column > .stg-group { margin: 0; padding: 0 var(--ed-pad); }
        body .stg-group[open] { padding-bottom: var(--ed-pad); }
        body .stg-group > summary.stg-header {
            min-height: 44px;
            padding-block: 8px;
            margin: 0;
            cursor: pointer;
            list-style: none;
        }
        body .stg-group > summary::-webkit-details-marker { display: none; }
        body .stg-group > summary::before {
            content: '';
            margin-inline-end: 4px;
            width: 7px;
            height: 7px;
            flex-shrink: 0;
            border: solid currentColor;
            border-width: 0 1.5px 1.5px 0;
            transform: rotate(-45deg);
        }
        body .stg-group[open] > summary::before { transform: rotate(45deg); }
        body .stg-group-label { flex: 1; min-width: 0; font-weight: 600; font-size: 14px; overflow-wrap: anywhere; }
        body .stg-group > summary:hover { color: var(--ed-accent-text); }
        body .stg-group[open] > summary { margin-bottom: var(--ed-gap); border-bottom: 1px solid var(--ed-border); }
        body .stg-updates { margin-bottom: var(--ed-gap); }
        body .stg-updates .stg-header { margin-bottom: 6px; }
        body .stg-update-summary {
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: baseline;
            gap: 4px 12px;
            margin-bottom: 6px;
        }
        body .stg-update-summary p { margin: 0; }
        body .stg-update-summary .storage-actions { margin: 0; }
        body .stg-checked-at { display: inline-block; margin-inline-start: 8px; color: var(--ed-ink-muted); }
        body .stg-updates .action-btn[hidden] { display: none; }
        body .stg-updates .stg-guide-details { margin-top: 4px; }
        body .ctx-breakdown-card[open] .ctx-breakdown-head { margin-top: 8px; }
        @media (min-width: 900px) {
            body .stg-categories { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }

        @media (max-width: 720px) {
            body .profile-body-grid {
                grid-template-columns: minmax(0, 1fr);
            }
        }

        @media (max-width: 640px) {
            body .tab-pane .orch-role-list {
                grid-template-columns: minmax(0, 1fr);
            }
            body .tab-pane .orch-settings-card,
            body .tab-pane .recent-calls-card {
                padding: 12px 14px;
            }
            body .tab-pane .recent-calls-table tbody td.rc-time-cell {
                white-space: normal;
                min-width: 82px;
            }
            body .tab-pane .recent-calls-table .rc-time .rc-date {
                display: block;
                font-size: 10.5px;
                line-height: 1.15;
                color: var(--ed-ink-muted);
            }
            body .tab-pane .recent-calls-table .rc-time .rc-hms {
                display: block;
                font-size: 11.5px;
                line-height: 1.2;
                color: var(--ed-ink);
            }
        }

        /* ═══ 15. v1.17.3 Orchestrator, Dual-Window Quota & Recent Calls ═══ */

        /* Orchestrator active route pill (Overview) */
        body .tab-pane .orch-route-pill {
            display: inline-flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 4px 8px;
            max-width: 100%;
            margin-top: 8px;
            padding: 4px 10px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-accent-tint);
            border: 1px solid var(--ed-accent-border);
            color: var(--ed-accent);
            font-size: 12px;
            line-height: 1.4;
            overflow-wrap: anywhere;
        }
        body .tab-pane .orch-route-label {
            font-weight: 600;
        }
        body .tab-pane .orch-route-pair {
            color: var(--ed-ink);
            font-weight: 500;
        }
        body .tab-pane .orch-route-arrow {
            color: var(--ed-accent);
            font-weight: 650;
            margin-inline: 2px;
        }
        body .tab-pane .orch-route-badge {
            display: inline-flex;
            align-items: center;
            padding: 1px 6px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface);
            border: 1px solid var(--ed-accent-border);
            color: var(--ed-accent);
            font-size: 11px;
            font-weight: 600;
            line-height: 1.35;
        }

        /* Orchestrator Settings card (Models tab) */
        body .tab-pane .orch-settings-card {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            padding: 16px 18px;
            margin-bottom: 16px;
            box-shadow: none;
        }
        body .tab-pane .orch-settings-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 6px 12px;
            margin-bottom: 12px;
        }
        body .tab-pane .orch-settings-header h2 {
            margin: 0;
        }
        body .tab-pane .orch-mode-pill {
            display: inline-flex;
            align-items: center;
            padding: 2px 9px;
            border-radius: var(--ed-radius-pill);
            font-size: 11.5px;
            font-weight: 600;
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
        }
        body .tab-pane .orch-mode-pill.is-custom {
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
            color: var(--ed-accent);
        }
        body .tab-pane .orch-role-list {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
        }
        body .tab-pane .orch-role-row {
            display: flex;
            flex-direction: column;
            gap: 6px;
            min-width: 0;
            padding: 10px 12px;
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
        }
        body .tab-pane .orch-role-meta {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 4px 8px;
        }
        body .tab-pane .orch-role-title {
            font-size: 11.5px;
            font-weight: 600;
            color: var(--ed-ink-muted);
        }
        body .tab-pane .orch-role-status {
            font-size: 11px;
            font-weight: 550;
            padding: 1px 6px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            color: var(--ed-ink-secondary);
        }
        body .tab-pane .orch-role-status.is-custom {
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
            color: var(--ed-accent);
        }
        body .tab-pane .orch-role-value {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
            min-width: 0;
        }
        body .tab-pane .orch-role-value strong {
            font-size: 0.9rem;
            font-weight: 600;
            color: var(--ed-ink);
            overflow-wrap: anywhere;
        }
        body .tab-pane .orch-role-value .spec-short-id {
            max-width: 100%;
            overflow-wrap: anywhere;
        }
        body .tab-pane .orch-pool-chip {
            display: inline-flex;
            align-items: center;
            padding: 1px 7px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border-strong);
            color: var(--ed-ink-secondary);
            font-size: 11px;
            font-weight: 550;
        }
        body .tab-pane .orch-families-grid {
            margin: 12px 0 0;
            padding-top: 10px;
            border-top: 1px solid var(--ed-border);
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        body .tab-pane .orch-family-row {
            display: flex;
            flex-wrap: wrap;
            gap: 4px 10px;
            font-size: 12px;
        }
        body .tab-pane .orch-family-row dt {
            color: var(--ed-ink-muted);
            font-weight: 550;
            flex-shrink: 0;
        }
        body .tab-pane .orch-family-row dd {
            margin: 0;
            color: var(--ed-ink-secondary);
            min-width: 0;
            overflow-wrap: anywhere;
        }
        body .tab-pane .orch-settings-note {
            margin: 10px 0 0;
            font-size: 12px;
            color: var(--ed-ink-muted);
            line-height: 1.5;
        }

        /* Dual-window 5h + Weekly quota row (Overview, Models, Profile) */
        .quota-dual-row {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px clamp(12px, 3vw, 42px);
            margin: 8px 0 6px;
        }
        .quota-dual-item {
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        .quota-dual-head {
            display: flex;
            align-items: baseline;
            flex-wrap: wrap;
            justify-content: space-between;
            gap: 6px;
            font-size: clamp(13px, 1.25vw, 15px);
        }
        .quota-dual-label {
            color: var(--ed-ink-secondary);
            font-weight: 550;
        }
        .quota-dual-pct {
            color: var(--ed-ink);
            font: 620 clamp(18px, 2vw, 24px)/1.25 var(--ed-numbers);
        }
        .quota-dual-item .overview-meter,
        .quota-dual-item .quota-bar-wrap {
            margin: 3px 0 2px;
        }
        .quota-dual-reset {
            font-size: 12px;
        }

        /* Spec card API reference price row (Models tab) */
        body .tab-pane .spec-price-row {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 4px 10px;
            margin-top: 10px;
            padding: 7px 10px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            font-size: 12px;
            line-height: 1.4;
        }
        body .tab-pane .spec-price-label {
            color: var(--ed-ink-muted);
            font-weight: 550;
            flex-shrink: 0;
        }
        body .tab-pane .spec-price-values {
            color: var(--ed-ink);
            font-weight: 550;
            overflow-wrap: anywhere;
        }
        body .tab-pane .spec-price-badge.is-unpriced {
            display: inline-flex;
            align-items: center;
            padding: 1px 7px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border-strong);
            color: var(--ed-ink-muted);
            font-size: 11px;
            font-weight: 600;
        }

        /* Amber Notice badge (GPT-OSS sunset notice) */
        body .tab-pane .tag-notice,
        body .tab-pane .model-tag-badge.tag-notice {
            background: var(--ed-warn-tint);
            border: 1px solid var(--ed-warn-border);
            color: var(--ed-warn-text);
            font-weight: 600;
        }

        /* Upcoming rate-change banner (Cost tab) */
        body .tab-pane .rate-change-banner {
            display: flex;
            flex-direction: column;
            align-items: stretch;
            gap: 6px;
            padding: 10px 14px;
            margin-bottom: 14px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-warn-tint);
            border: 1px solid var(--ed-warn-border);
            color: var(--ed-warn-text);
            font-size: 12.5px;
            line-height: 1.5;
            overflow-wrap: anywhere;
        }
        body .tab-pane .rate-change-banner-head {
            display: flex;
            align-items: center;
            gap: 7px;
            font-weight: 650;
            min-width: 0;
        }
        body .tab-pane .rate-change-banner-head svg {
            flex-shrink: 0;
        }
        body .tab-pane .rate-change-banner-list {
            margin: 0;
            padding-inline-start: 18px;
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        body .tab-pane .rate-change-banner strong {
            color: inherit;
            font-weight: 650;
        }

        /* Recent Calls Ledger table (GM Data tab) */
        body .tab-pane .recent-calls-card {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            padding: 14px 16px;
            margin-top: 14px;
            box-shadow: none;
            min-width: 0;
        }
        body .tab-pane .recent-calls-table-wrap {
            width: 100%;
            max-width: 100%;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
            margin-top: 10px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
        }
        body .tab-pane .recent-calls-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 12px;
            line-height: 1.4;
            color: var(--ed-ink);
            min-width: 640px;
        }
        body .tab-pane .recent-calls-table thead th {
            text-align: start;
            padding: 8px 10px;
            font-weight: 600;
            font-size: 11.5px;
            color: var(--ed-ink-muted);
            background: var(--ed-surface-well);
            border-bottom: 1px solid var(--ed-border);
            white-space: nowrap;
        }
        body .tab-pane .recent-calls-table tbody td {
            padding: 7px 10px;
            border-bottom: 1px solid var(--ed-border);
            vertical-align: middle;
            white-space: nowrap;
        }
        body .tab-pane .recent-calls-table tbody tr:last-child td {
            border-bottom: 0;
        }
        body .tab-pane .recent-calls-table td.rc-time-cell,
        body .tab-pane .recent-calls-table .rc-time {
            font-family: var(--ed-mono);
            font-variant-numeric: tabular-nums lining-nums;
        }
        body .tab-pane #rcScopeTodayRadio:checked ~ .recent-calls-table-wrap tr[data-rc-scope-row="cross-day"],
        body .tab-pane #rcScopeAllRadio:checked ~ .rc-empty-today-banner {
            display: none;
        }
        body .tab-pane #rcScopeTodayRadio:checked ~ .rc-scope-bar label[for="rcScopeTodayRadio"],
        body .tab-pane #rcScopeAllRadio:checked ~ .rc-scope-bar label[for="rcScopeAllRadio"] {
            background: var(--ed-accent-soft, rgba(59, 130, 246, 0.12));
            color: var(--ed-ink);
            border-color: var(--ed-accent);
        }

        @media (max-width: 319px) {
            .quota-dual-row { grid-template-columns: minmax(0, 1fr); }
        }

        /* ═══ v1.17.5 Editorial Components (Masthead Switcher, Context Breakdown, Turn Diagnostics, Runway, Isolation) ═══ */

        .sr-only {
            position: absolute;
            width: 1px;
            height: 1px;
            padding: 0;
            margin: -1px;
            overflow: hidden;
            clip: rect(0, 0, 0, 0);
            white-space: nowrap;
            border: 0;
        }

        /* Masthead Context Bar (Conversation Switcher + Lock to Main Agent + Surface/Stale Badges) */
        body .masthead-context-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            min-width: 0;
            gap: var(--ed-gap-sm);
        }
        body .masthead-context-controls {
            display: flex;
            align-items: center;
            gap: 6px;
            min-width: 0;
            flex: 1;
        }
        body .conv-switcher-wrap {
            display: inline-flex;
            align-items: center;
            min-width: 0;
            flex: 1;
            max-width: 460px;
        }
        body .conv-switcher-select {
            width: 100%;
            min-width: 0;
            height: 28px;
            padding-inline: 7px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-control-border);
            background-color: var(--ed-input-bg);
            color: var(--ed-ink);
            font-family: inherit;
            font-size: 12px;
            font-weight: 500;
            line-height: 1.3;
            text-overflow: ellipsis;
            cursor: pointer;
        }
        body .lock-main-btn {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            min-height: 28px;
            padding: 2px 8px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface);
            color: var(--ed-ink-secondary);
            font-family: inherit;
            font-size: 12px;
            font-weight: 550;
            cursor: pointer;
            white-space: nowrap;
            transition: background var(--ed-dur-fast) var(--ed-ease),
                border-color var(--ed-dur-fast) var(--ed-ease),
                color var(--ed-dur-fast) var(--ed-ease);
        }
        body :is(.lock-main-btn, .native-hud-toggle):hover {
            background: var(--ed-surface-hover);
            color: var(--ed-ink);
        }
        body .lock-main-btn[aria-pressed="true"] {
            color: var(--ed-accent-text);
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent);
        }
        body .masthead-context-badges {
            max-width: 100%;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
            flex-shrink: 0;
        }
        body .surface-badge {
            display: inline-flex;
            align-items: center;
            height: 22px;
            padding: 0 8px;
            border-radius: var(--ed-radius-xs);
            color: var(--ed-ink-muted);
            font-size: 11px;
            font-weight: 550;
            white-space: nowrap;
        }
        @media (max-width: 540px), (min-width: 1120px) and (max-width: 1279px) {
            body .masthead-context-badges .surface-badge { display: none; }
            body .masthead-context-badges:not(:has(.stale-badge)) { display: none; }
        }
        body .masthead-context-bar:has(.stale-badge) { flex-wrap: wrap; }
        body .masthead-context-bar:has(.stale-badge) .masthead-context-controls { flex-basis: min(100%, 360px); }
        body .stale-badge {
            max-width: 100%;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            min-height: 22px;
            padding: 2px 8px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-warn-tint);
            border: 1px solid var(--ed-warn-border);
            color: var(--ed-warn-text);
            font-size: 11px;
            font-weight: 600;
            overflow-wrap: anywhere;
        }
        body .stale-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: currentColor;
            flex-shrink: 0;
        }

        /* Context Composition Breakdown Card (Overview Tab) */
        body .ctx-breakdown-card {
            margin: 14px 0 12px;
            padding: 0;
            border-block: 1px solid var(--ed-border);
            display: flex;
            flex-direction: column;
            gap: 10px;
            min-width: 0;
        }
        body :is(.ctx-breakdown-head, .low-quota-banner-head) {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 6px 10px;
        }
        body .ctx-measure-badge {
            display: inline-flex;
            align-items: center;
            padding: 1px 7px;
            border-radius: var(--ed-radius-pill);
            font-size: 11px;
            font-weight: 600;
            border: 1px solid var(--ed-border);
            background: var(--ed-surface);
            color: var(--ed-ink-secondary);
        }
        body .ctx-measure-badge.is-awaiting {
            background: var(--ed-surface);
            border-color: var(--ed-border);
            color: var(--ed-ink-muted);
        }
        body .ctx-dual-cap-row {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
        }
        body .ctx-cap-pill {
            display: flex;
            flex-wrap: wrap;
            align-items: baseline;
            justify-content: space-between;
            gap: 2px 8px;
            padding: 6px 9px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface);
            font-size: 11.5px;
        }
        body .ctx-cap-label {
            color: var(--ed-ink-muted);
            font-size: 11px;
            width: 100%;
        }
        body .ctx-cap-value {
            color: var(--ed-ink);
            font-weight: 600;
            font-size: 12px;
        }
        body .ctx-cap-pct {
            color: var(--ed-accent);
            font-weight: 650;
            font-size: 11.5px;
        }
        body .ctx-cap-pill.is-native .ctx-cap-pct {
            color: var(--ed-ink-secondary);
        }
        body .ctx-compaction-chip {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 4px 6px;
            padding: 5px 9px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-good-tint);
            border: 1px solid var(--ed-good-border);
            color: var(--ed-good-text);
            font-size: 11.5px;
        }
        body .ctx-compaction-range {
            color: var(--ed-ink-secondary);
        }
        body .ctx-compaction-count-badge {
            display: inline-flex;
            align-items: center;
            padding: 0 6px;
            border-radius: var(--ed-radius-pill);
            border: 1px solid var(--ed-good-border);
            background: var(--ed-surface, transparent);
            color: var(--ed-good-text);
            font-weight: 650;
            font-size: 11px;
            font-variant-numeric: tabular-nums lining-nums;
        }
        body .ctx-awaiting-msg {
            font-size: 12px;
            color: var(--ed-ink-muted);
            padding: 6px 2px;
        }

        /* Dual-mode visibility: Bar vs 20x5 100-Dot Matrix */
        body .ctx-breakdown-card[data-viz-mode="bar"] .ctx-viz-dots-wrap { display: none; }
        body .ctx-breakdown-card[data-viz-mode="dots"] .ctx-viz-bar-wrap { display: none; }

        body .ctx-seg-bar {
            display: flex;
            width: 100%;
            height: 12px;
            border-radius: var(--ed-radius-pill);
            overflow: hidden;
            background: var(--ed-track);
        }
        body .ctx-seg-slice {
            display: block;
            height: 100%;
            min-width: 0;
            cursor: pointer;
            transition: opacity 140ms var(--ed-ease);
        }
        body .ctx-seg-slice.is-free {
            background: transparent;
            flex: 1 1 auto;
        }
        body .ctx-dot-matrix {
            display: grid;
            grid-template-columns: repeat(20, minmax(0, 1fr));
            gap: 3px;
            padding: 6px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
        }
        body .ctx-dot {
            display: block;
            aspect-ratio: 1 / 1;
            width: 100%;
            min-width: 6px;
            border-radius: 2px;
            cursor: pointer;
            transition: opacity 140ms var(--ed-ease), transform 120ms var(--ed-ease);
        }
        body .ctx-dot.is-free {
            background: var(--ed-track);
            opacity: 0.65;
        }
        body .ctx-selected-drawer {
            padding: 10px 12px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-accent-border);
            background: var(--ed-surface);
            display: flex;
            flex-direction: column;
            gap: 7px;
            min-width: 0;
        }
        body .ctx-selected-drawer[hidden] {
            display: none;
        }
        body .ctx-drawer-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        body .ctx-drawer-title-wrap {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            min-width: 0;
        }
        body .ctx-drawer-title {
            font-size: 12.5px;
            font-weight: 650;
            color: var(--ed-ink);
        }
        body .ctx-drawer-close {
            appearance: none;
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-muted);
            width: 22px;
            height: 22px;
            border-radius: var(--ed-radius-xs);
            font-size: 14px;
            line-height: 1;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            flex-shrink: 0;
        }
        body .ctx-drawer-close:hover,
        body .ctx-drawer-close:focus-visible {
            background: var(--ed-surface-hover);
            color: var(--ed-ink);
            border-color: var(--ed-border-strong);
        }
        body .ctx-drawer-desc {
            margin: 0;
            font-size: 11.5px;
            color: var(--ed-ink-secondary);
            line-height: 1.48;
        }
        body .ctx-drawer-metrics {
            display: flex;
            flex-wrap: wrap;
            gap: 5px 6px;
        }
        body .ctx-drawer-stat {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 7px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            font-size: 11px;
            color: var(--ed-ink-secondary);
        }
        body .ctx-drawer-stat strong {
            color: var(--ed-ink);
            font-weight: 650;
        }
        body .ctx-drawer-subhead {
            font-size: 11px;
            font-weight: 600;
            color: var(--ed-ink-muted);
        }
        body .ctx-drawer-items {
            list-style: none;
            margin: 0;
            padding: 0;
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        body .ctx-drawer-item {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 4px 7px;
            border-radius: var(--ed-radius-xs);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            font-size: 11.5px;
            min-width: 0;
        }
        body :is(.ctx-drawer-item-title, .ctx-largest-title) {
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: var(--ed-ink);
        }
        body :is(.ctx-drawer-item-val, .ctx-legend-val) {
            font-weight: 600;
            color: var(--ed-ink);
            white-space: nowrap;
        }
        body :is(.ctx-drawer-item-pct, .ctx-legend-pct) {
            color: var(--ed-ink-muted);
            font-size: 11px;
            white-space: nowrap;
        }
        body .ctx-drawer-tip {
            margin: 0;
            padding: 6px 8px;
            border-radius: var(--ed-radius-xs);
            background: var(--ed-accent-tint);
            border: 1px solid var(--ed-accent-border);
            font-size: 11.5px;
            color: var(--ed-ink-secondary);
            line-height: 1.45;
        }
        body .ctx-drawer-tip strong {
            color: var(--ed-accent);
            font-weight: 650;
        }
        body .ctx-legend {
            list-style: none;
            margin: 0;
            padding: 0;
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
            gap: 4px 8px;
        }
        body .ctx-legend-row {
            margin: 0;
            padding: 0;
            min-width: 0;
            display: flex;
        }
        body .ctx-legend-item {
            width: 100%;
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 4px 6px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid transparent;
            background: transparent;
            color: var(--ed-ink);
            font-family: inherit;
            font-size: 11.5px;
            text-align: start;
            cursor: pointer;
            min-width: 0;
            transition: background 120ms var(--ed-ease), opacity 140ms var(--ed-ease), border-color 120ms var(--ed-ease);
        }
        body .ctx-legend-item:hover,
        body .ctx-legend-item:focus-visible {
            background: var(--ed-surface);
            border-color: var(--ed-border);
        }
        body .ctx-legend-item.is-locked {
            background: var(--ed-surface);
            border-color: var(--ed-accent-border);
        }
        body .ctx-legend-swatch {
            width: 8px;
            height: 8px;
            border-radius: 2px;
            flex-shrink: 0;
        }
        body .ctx-legend-name {
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: var(--ed-ink-secondary);
        }

        /* Synced hover/focus/click-lock category highlighting */
        body .ctx-breakdown-card[data-highlight-cat] .ctx-seg-slice,
        body .ctx-breakdown-card[data-highlight-cat] .ctx-dot {
            opacity: 0.6;
        }
        body .ctx-breakdown-card[data-highlight-cat="system"] [data-ctx-cat="system"],
        body .ctx-breakdown-card[data-highlight-cat="rules_skills"] [data-ctx-cat="rules_skills"],
        body .ctx-breakdown-card[data-highlight-cat="plugins_mcp"] [data-ctx-cat="plugins_mcp"],
        body .ctx-breakdown-card[data-highlight-cat="subagents"] [data-ctx-cat="subagents"],
        body .ctx-breakdown-card[data-highlight-cat="user"] [data-ctx-cat="user"],
        body .ctx-breakdown-card[data-highlight-cat="assistant_thinking"] [data-ctx-cat="assistant_thinking"],
        body .ctx-breakdown-card[data-highlight-cat="tools"] [data-ctx-cat="tools"],
        body .ctx-breakdown-card[data-highlight-cat="media_files"] [data-ctx-cat="media_files"],
        body .ctx-breakdown-card[data-highlight-cat="other"] [data-ctx-cat="other"],
        body .ctx-breakdown-card[data-highlight-cat="free"] [data-ctx-cat="free"] {
            outline: 1px solid var(--ed-focus);
            outline-offset: -1px;
            opacity: 1;
        }

        /* Largest Items collapsible list */
        body .ctx-largest-details {
            border-top: 1px solid var(--ed-border);
            padding-top: 6px;
        }
        body .ctx-largest-details summary {
            display: flex;
            align-items: center;
            justify-content: space-between;
            cursor: pointer;
            font-size: 12px;
            font-weight: 600;
            color: var(--ed-ink-secondary);
            padding-block: 3px;
        }
        body .ctx-largest-count {
            font-size: 11px;
            font-weight: 600;
            padding: 0 6px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            color: var(--ed-ink-muted);
        }
        body .ctx-largest-list {
            list-style: none;
            margin: 6px 0 0;
            padding: 0;
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        body .ctx-largest-row {
            display: flex;
            align-items: center;
            gap: 7px;
            font-size: 11.5px;
            padding: 3px 6px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            min-width: 0;
        }
        body .ctx-largest-tokens {
            font-weight: 600;
            white-space: nowrap;
        }
        body .ctx-largest-pct {
            color: var(--ed-ink-muted);
            white-space: nowrap;
        }

        /* Quick Copy Actions */
        body .ctx-quick-actions {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 8px;
            padding-top: 4px;
            border-top: 1px solid var(--ed-border);
        }
        body .ctx-action-btn {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            height: 28px;
            padding: 0 10px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-control-border);
            background: var(--ed-surface);
            color: var(--ed-ink);
            font-family: inherit;
            font-size: 11.5px;
            font-weight: 550;
            cursor: pointer;
            transition: background var(--ed-dur-fast) var(--ed-ease), border-color var(--ed-dur-fast) var(--ed-ease);
        }

        /* Turn Start Pills & Net Context Growth Delta (GM Data Tab) */
        body .turn-start-pill {
            display: inline-flex;
            align-items: center;
            padding: 1px 6px;
            border-radius: var(--ed-radius-pill);
            font-size: 10.5px;
            font-weight: 600;
            line-height: 1.35;
            white-space: nowrap;
            border: 1px solid transparent;
        }
        body .turn-start-pill.is-cold {
            background: var(--ed-surface-well);
            border-color: var(--ed-border);
            color: var(--ed-ink-muted);
        }
        body .rc-delta {
            font-weight: 600;
        }
        body .rc-delta-pos {
            color: var(--ed-ink-secondary);
        }
        body .rc-delta-neg {
            color: var(--ed-good-text);
        }
        body .rc-delta-compaction {
            padding: 1px 5px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-good-tint);
            border: 1px solid var(--ed-good-border);
        }

        /* Quota Runway Pills, Stale Fallback Banner & Custom Model Isolation */
        body .quota-runway-row {
            margin-top: 6px;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
        }
        body .quota-runway-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 8px;
            border-radius: var(--ed-radius-pill);
            font-size: 11px;
            font-weight: 600;
            border: 1px solid var(--ed-border);
        }
        body .quota-runway-pill.is-muted {
            background: var(--ed-surface-well);
            color: var(--ed-ink-muted);
        }
        body .models-runway-card {
            margin-bottom: 14px;
        }
        body .models-runway-head h3 {
            display: flex;
            align-items: center;
            gap: 6px;
            margin: 0 0 10px;
            font-size: 0.875rem;
            font-weight: 600;
        }
        body .models-runway-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
            gap: 8px;
        }
        body .models-runway-item {
            display: flex;
            flex-direction: column;
            gap: 4px;
            padding: 8px 10px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
        }
        body .models-runway-pool {
            font-size: 12px;
            font-weight: 600;
            color: var(--ed-ink);
        }
        body .weekly-pace-body {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 8px;
            margin-top: 2px;
        }
        body .weekly-pace-badge {
            display: inline-flex;
            align-items: center;
            padding: 1px 7px;
            border-radius: 999px;
            font-size: 11px;
            font-weight: 600;
            line-height: 1.45;
            white-space: nowrap;
            border: 1px solid var(--ed-border);
            background: var(--ed-surface);
            color: var(--ed-ink-secondary);
        }
        body .weekly-pace-badge.is-safe {
            background: var(--ed-good-tint);
            border-color: var(--ed-good-border);
            color: var(--ed-good-text);
        }
        body .weekly-pace-badge.is-risk {
            background: var(--ed-warn-tint);
            border-color: var(--ed-warn-border);
            color: var(--ed-warn-text);
        }
        body .weekly-pace-badge.is-exhausted {
            background: var(--ed-danger-tint);
            border-color: var(--ed-danger-border);
            color: var(--ed-danger-text);
        }
        body .weekly-pace-badge.is-insufficient {
            background: var(--ed-surface);
            border-color: var(--ed-border);
            color: var(--ed-ink-muted);
        }
        body .weekly-pace-meta {
            font-size: 11.5px;
            color: var(--ed-ink-secondary);
        }
        body .stale-data-banner {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 10px;
            margin-bottom: 12px;
            padding: 9px 12px;
            border-radius: var(--ed-radius-md);
            background: var(--ed-warn-tint);
            border: 1px solid var(--ed-warn-border);
            color: var(--ed-warn-text);
            font-size: 12px;
            line-height: 1.45;
        }
        body .stale-badge-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-weight: 650;
            white-space: nowrap;
        }
        body .stale-banner-desc {
            color: var(--ed-ink-secondary);
        }
        body .custom-model-banner {
            display: flex;
            flex-direction: column;
            gap: 4px;
            margin: 10px 0;
            padding: 10px 12px;
            border-radius: var(--ed-radius-md);
            background: var(--ed-accent-tint);
            border: 1px solid var(--ed-accent-border);
            font-size: 12px;
            line-height: 1.48;
        }
        body .custom-model-pill {
            display: inline-flex;
            align-self: flex-start;
            font-weight: 650;
            color: var(--ed-accent);
        }
        body .custom-model-desc {
            color: var(--ed-ink-secondary);
        }
        body .custom-model-pools-collapse {
            margin: 8px 0 12px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            padding: 6px 10px;
            background: var(--ed-surface-well);
        }
        body .custom-model-pools-collapse summary {
            cursor: pointer;
            font-size: 12px;
            font-weight: 550;
            color: var(--ed-ink-muted);
            padding-block: 3px;
        }

        /* IDE-only Settings Card Styling on Antigravity App Sidecar */
        body .stg-card.is-ide-only .toggle-track {
            opacity: 0.55;
        }
        body .stg-card.is-ide-only .toggle-row,
        body .stg-card.is-ide-only select {
            cursor: not-allowed;
        }
        body .stg-ide-only-badge {
            margin-inline-start: auto;
            padding: 2px 7px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border-strong);
            color: var(--ed-ink-secondary);
            font-size: 11px;
            font-weight: 600;
            white-space: nowrap;
        }

        /* ═══ v1.17.6 Native Ambient HUD, Overview Watermarks/Warnings, Settings & About Updates ═══ */

        /* Native Sidecar Collapsible Ambient HUD */
        body .native-hud-host {
            max-width: calc(var(--ed-column) + 2 * var(--ed-gutter));
            margin: 0 auto;
            padding-inline: var(--ed-gutter);
            box-sizing: border-box;
        }
        body .native-hud-host[hidden] {
            display: none;
        }
        body .native-hud-bar {
            position: relative;
            border-bottom: 1px solid var(--ed-border);
            color: var(--ed-ink);
            min-width: 0;
            overflow: hidden;
        }
        body .native-hud-strip {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 3px 6px;
            padding: 6px 0;
            min-width: 0;
        }
        body .native-hud-metrics {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 3px clamp(4px, 1vw, 14px);
            min-width: 0;
            flex: 1 1 220px;
        }
        body .native-hud-chip {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            min-width: 0;
            min-height: 24px;
            max-width: 100%;
            padding: 1px 5px;
            border-radius: var(--ed-radius-xs);
            background: transparent;
            border: 1px solid transparent;
            font-size: 12px;
            line-height: 1.35;
            text-align: start;
            overflow-wrap: anywhere;
        }
        body button.native-hud-chip[data-hud-target-tab] { cursor: pointer; }
        body .native-hud-chip:hover { background: var(--ed-surface-hover); }
        body .native-hud-chip:focus-visible { outline-offset: -1px; }
        body .native-hud-chip-label {
            color: var(--ed-ink-muted);
            white-space: nowrap;
            font-size: 12px;
            font-weight: 500;
        }
        body .native-hud-chip-val {
            color: var(--ed-ink);
            font: 620 13px/1.35 var(--ed-numbers);
        }
        body .native-hud-chip.is-good[data-hud-metric="context"] .native-hud-chip-val { color: var(--ed-highlight); }
        body .native-hud-chip.is-warn {
            border-color: var(--ed-warn-border);
            background: var(--ed-warn-tint);
        }
        body .native-hud-chip.is-warn .native-hud-chip-val { color: var(--ed-warn-text); }
        body .native-hud-chip.is-danger {
            border-color: var(--ed-danger-border);
            background: var(--ed-danger-tint);
        }
        body .native-hud-chip.is-danger .native-hud-chip-val { color: var(--ed-danger-text); }
        body .native-hud-chip.is-muted .native-hud-chip-val {
            color: var(--ed-ink-muted);
            font-weight: 550;
        }
        body .native-hud-ring-svg {
            width: 18px;
            height: 18px;
            flex-shrink: 0;
            transform: rotate(-90deg);
        }
        body .native-hud-ring-track {
            fill: none;
            stroke: var(--ed-track);
            stroke-width: 2.4;
        }
        body .native-hud-ring-fill {
            fill: none;
            stroke: var(--ed-meter);
            stroke-width: 2.4;
            transition: stroke-dashoffset var(--ed-dur-med) var(--ed-ease);
        }
        body .native-hud-chip.is-warn .native-hud-ring-fill { stroke: var(--ed-warn-fill); }
        body .native-hud-chip.is-danger .native-hud-ring-fill { stroke: var(--ed-danger-fill); }
        body .native-hud-toggle {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            height: 24px;
            padding: 0 7px;
            margin-inline-start: auto;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            font-family: inherit;
            font-size: 11px;
            font-weight: 550;
            cursor: pointer;
            white-space: nowrap;
            flex-shrink: 0;
            transition: background var(--ed-dur-fast) var(--ed-ease), color var(--ed-dur-fast) var(--ed-ease);
        }
        body .native-hud-toggle-chevron {
            transition: transform 160ms var(--ed-ease);
        }
        body .native-hud-bar[data-hud-expanded="true"] .native-hud-toggle-chevron {
            transform: rotate(180deg);
        }
        body .native-hud-drawer {
            border-top: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            padding: 10px 12px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            font-size: 13px;
            min-width: 0;
        }
        body .native-hud-drawer[hidden] {
            display: none;
        }
        body .native-hud-drawer-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 4px 10px;
            color: var(--ed-ink-secondary);
        }
        body .native-hud-drawer-model {
            font-weight: 600;
            color: var(--ed-ink);
            overflow-wrap: anywhere;
        }
        body .native-hud-drawer-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr));
            gap: 6px 8px;
        }
        body .native-hud-card {
            display: flex;
            flex-direction: column;
            gap: 2px;
            padding: 6px 8px;
            border-radius: var(--ed-radius-sm);
            min-width: 0;
        }
        body .native-hud-card-label {
            font-size: 12px;
            color: var(--ed-ink-muted);
            font-weight: 500;
        }
        body .native-hud-card-val {
            font: 620 14px/1.4 var(--ed-numbers);
            color: var(--ed-ink);
            overflow-wrap: anywhere;
        }
        body .native-hud-card-sub {
            font-size: 12px;
            color: var(--ed-ink-secondary);
            overflow-wrap: anywhere;
        }

        /* Overview Dual-Watermark Bar Markers, Turn Cache Row, Low-Quota Banner & Jargon Tips */
        body .overview-meter-wrap {
            position: relative;
            margin: 10px 0 8px;
        }
        body .overview-meter-wrap .overview-meter {
            margin: 0;
        }
        body .overview-meter-markers {
            position: absolute;
            inset: -2px 0;
            pointer-events: none;
        }
        body .overview-watermark-tick {
            position: absolute;
            top: 0;
            bottom: 0;
            width: 2px;
            border-radius: 1px;
            pointer-events: auto;
            transform: translateX(-50%);
            cursor: help;
        }
        body .overview-watermark-tick.is-tier-200k {
            background: var(--ed-warn);
        }
        body .overview-watermark-tick.is-tier-200k.is-exceeded {
            background: var(--ed-danger);
        }
        body .overview-watermark-tick.is-compaction-cap {
            background: var(--ed-accent);
        }
        body .overview-watermark-meta {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 8px;
            margin: 6px 0 8px;
            font-size: 11px;
            color: var(--ed-ink-muted);
        }
        body .overview-watermark-pill {
            display: inline-flex;
            align-items: center;
            flex-wrap: wrap;
            max-width: 100%;
            box-sizing: border-box;
            gap: 2px 4px;
            padding: 2px 8px;
            border-radius: 10px;
            line-height: 1.4;
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            font-size: 11px;
            font-weight: 550;
        }
        body .overview-turn-cache-row {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 8px;
            margin: 8px 0 10px;
            padding: 6px 9px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            font-size: 11.5px;
            color: var(--ed-ink-secondary);
        }
        body .overview-turn-delta {
            font-weight: 600;
            color: var(--ed-ink);
        }
        body .overview-turn-delta.is-compaction {
            color: var(--ed-good-text);
        }
        body .overview-telemetry-value.is-short-sample {
            font-size: 0.8125rem;
            font-weight: 600;
            color: var(--ed-ink-muted);
        }
        body .overview-context .orch-split-card {
            margin: 12px 0 10px;
        }
        body .low-quota-banner {
            display: flex;
            flex-direction: column;
            gap: 6px;
            margin-bottom: 12px;
            padding: 10px 12px;
            border-radius: var(--ed-radius-md);
            background: var(--ed-danger-tint);
            border: 1px solid var(--ed-danger-border);
            color: var(--ed-ink);
            font-size: 12px;
            line-height: 1.45;
        }
        body .low-quota-title {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-weight: 650;
            color: var(--ed-danger-text);
        }
        body .low-quota-pools {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
        }
        body .low-quota-pool-chip {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 2px 8px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface);
            border: 1px solid var(--ed-danger-border);
            color: var(--ed-danger-text);
            font-size: 11.5px;
            font-weight: 600;
        }
        body .low-quota-settings-btn {
            border: 1px solid var(--ed-danger-border);
            background: var(--ed-surface);
            color: var(--ed-ink);
            font-family: inherit;
            font-size: 11px;
            font-weight: 550;
            padding: 2px 8px;
            border-radius: var(--ed-radius-sm);
            cursor: pointer;
        }
        body .low-quota-settings-btn:hover {
            background: var(--ed-surface-hover);
        }

        /* Subtle Accessible Jargon Explainer Badge & Collapsible Core Glossary */
        body .jargon-tip {
            appearance: none;
            padding: 0;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            height: 24px;
            margin-inline-start: 4px;
            border-radius: 50%;
            border: 1px solid var(--ed-border-strong);
            background: var(--ed-surface);
            color: var(--ed-accent-text);
            font-family: inherit;
            font-size: 12px;
            font-weight: 700;
            line-height: 1;
            cursor: pointer;
            vertical-align: middle;
            flex-shrink: 0;
        }
        body .jargon-tip:hover {
            border-color: var(--ed-accent);
            color: var(--ed-accent);
        }
        body .jargon-tip:focus-visible {
            border-color: var(--ed-accent);
            color: var(--ed-accent);
            outline: 2px solid var(--ed-accent);
            outline-offset: 2px;
        }
        body .overview-precision-pill {
            display: inline-flex;
            align-items: center;
            padding: 0 5px;
            border-radius: var(--ed-radius-pill);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            font-size: 11px;
            font-weight: 550;
            vertical-align: baseline;
        }
        body .overview-compaction-pill {
            margin-inline-start: 4px;
            border-color: var(--ed-good-border);
            background: var(--ed-good-tint);
            color: var(--ed-good-text);
            font-variant-numeric: tabular-nums lining-nums;
        }
        body .overview-glossary {
            margin: 10px 0 0;
            border-bottom: 0;
        }
        body .overview-glossary-list {
            margin: 4px 0 8px;
            padding: 0;
            display: flex;
            flex-direction: column;
            gap: 8px;
        }
        body .overview-glossary-entry {
            display: flex;
            flex-direction: column;
            gap: 2px;
            padding: 6px 8px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
        }
        body .overview-glossary-entry dt {
            font-size: 11.5px;
            font-weight: 600;
            color: var(--ed-ink);
        }
        body .overview-glossary-entry dd {
            margin: 0;
            font-size: 11.5px;
            line-height: 1.48;
            color: var(--ed-ink-secondary);
        }

        /* Settings v1.17.6 Cards, Collapsible IDE Card, Status Pills, CDP Guide & Form Grid */
        body .stg-header {
            flex-wrap: wrap;
            gap: 6px 8px;
            min-width: 0;
        }
        body .stg-header h2 {
            min-width: 0;
        }
        body .stg-card-details {
            margin: 0;
            padding: 0;
        }
        body .stg-card-summary {
            list-style: none;
            cursor: pointer;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 8px;
            min-width: 0;
            margin-bottom: 0;
            padding-block: 2px;
        }
        body .stg-card-summary::-webkit-details-marker {
            display: none;
        }
        body .stg-card-summary::after {
            content: '';
            display: inline-block;
            width: 6px;
            height: 6px;
            border-right: 1.5px solid var(--ed-ink-muted);
            border-bottom: 1.5px solid var(--ed-ink-muted);
            transform: rotate(-45deg);
            margin-inline-start: 6px;
            transition: transform var(--ed-dur-fast) var(--ed-ease);
            flex-shrink: 0;
        }
        body .stg-card-details[open] > .stg-card-summary::after {
            transform: rotate(45deg);
        }
        body .stg-card-details[open] > .stg-card-summary {
            margin-bottom: 10px;
        }
        body .stg-card-details-body {
            padding-top: 2px;
        }
        body .stg-status-pill {
            margin-inline-start: auto;
            display: inline-flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 5px;
            padding: 2px 8px;
            border-radius: var(--ed-radius-pill);
            font-size: 11px;
            font-weight: 600;
            border: 1px solid var(--ed-border-strong);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            max-width: 100%;
            box-sizing: border-box;
            white-space: normal;
            overflow-wrap: anywhere;
        }
        body :is(.stg-status-pill.is-connected, .stg-status-pill.is-uptodate, .stg-diagnostic-hint.is-good, .stg-cdp-launcher-badge.is-installed, .ctx-action-btn.copied, .ctx-measure-badge.is-measured, .turn-start-pill.is-warm, .quota-runway-pill.is-safe, .cache-ttl-badge.is-warm) {
            background: var(--ed-good-tint);
            border-color: var(--ed-good-border);
            color: var(--ed-good-text);
        }
        body :is(.stg-status-pill.is-inactive, .stg-diagnostic-hint.is-warn, .ctx-measure-badge.is-compacted, .ctx-measure-badge.is-rewind, .overview-watermark-pill.is-tier-exceeded, .turn-start-pill.is-partial, .quota-runway-pill.is-risk, .swarm-role-badge.is-worker, .swarm-phase-badge.is-warn, .cache-ttl-badge.is-cooling) {
            background: var(--ed-warn-tint);
            border-color: var(--ed-warn-border);
            color: var(--ed-warn-text);
        }
        body :is(.stg-status-pill.is-update, .lock-main-btn.is-locked, .swarm-role-badge.is-root) {
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
            color: var(--ed-accent-text);
        }
        body :is(.stg-status-pill.is-error, .stg-diagnostic-hint.is-error, .quota-runway-pill.is-exhausted, .cache-ttl-badge.is-cold) {
            background: var(--ed-danger-tint);
            border-color: var(--ed-danger-border);
            color: var(--ed-danger-text);
        }
        body .stg-diagnostic-hint {
            margin-top: 8px;
            padding: 8px 10px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            font-size: 11.5px;
            line-height: 1.5;
            overflow-wrap: anywhere;
        }
        body .stg-diagnostic-hint[hidden] {
            display: none;
        }
        body .stg-cdp-actions {
            margin-top: 8px;
        }
        body .stg-cdp-launcher-box {
            margin-top: 10px;
            padding: 10px 12px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            display: flex;
            flex-direction: column;
            gap: 6px;
            min-width: 0;
        }
        body .stg-cdp-launcher-head {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 6px 10px;
            min-width: 0;
        }
        body .stg-cdp-launcher-title {
            font-size: 12px;
            font-weight: 600;
            color: var(--ed-ink);
        }
        body .stg-cdp-launcher-status {
            display: inline-flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 6px;
            min-width: 0;
            max-width: 100%;
        }
        body .stg-cdp-launcher-badge {
            display: inline-flex;
            align-items: center;
            padding: 1px 7px;
            border-radius: var(--ed-radius-pill);
            font-size: 10.5px;
            font-weight: 600;
            border: 1px solid var(--ed-border-strong);
            background: var(--ed-surface);
            color: var(--ed-ink-secondary);
            white-space: nowrap;
        }
        body .stg-cdp-launcher-path {
            font-family: var(--ed-mono);
            font-size: 10.5px;
            color: var(--ed-ink-secondary);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-xs);
            padding: 1px 6px;
            overflow-wrap: anywhere;
            word-break: break-word;
            min-width: 0;
        }
        body .stg-cdp-launcher-note {
            margin: 0;
            font-size: 11px;
            line-height: 1.48;
            color: var(--ed-ink-muted);
            overflow-wrap: anywhere;
        }
        body .stg-cdp-launcher-actions {
            margin-top: 2px;
        }
        body .stg-cdp-launcher-actions [hidden] {
            display: none;
        }
        body .stg-code-item-head {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 4px 8px;
            min-width: 0;
        }
        body .cdp-copy-btn {
            padding: 2px 7px;
            font-size: 11px;
            line-height: 1.3;
            min-height: 22px;
            gap: 4px;
            flex-shrink: 0;
        }
        body .stg-guide-step {
            font-weight: 600;
            color: var(--ed-ink);
        }
        body .stg-guide-note {
            font-size: 11px;
            color: var(--ed-ink-muted);
            line-height: 1.48;
        }
        body .stg-guide-details {
            margin-top: 10px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            padding: 8px 10px;
        }
        body .stg-guide-details summary {
            cursor: pointer;
            font-size: 12px;
            font-weight: 600;
            color: var(--ed-ink);
        }
        body .stg-guide-body {
            margin-top: 8px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            font-size: 12px;
            color: var(--ed-ink-secondary);
        }
        body .stg-code-list {
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        body .stg-code-item {
            display: flex;
            flex-direction: column;
            gap: 3px;
            padding: 6px 8px;
            border-radius: var(--ed-radius-xs);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            min-width: 0;
        }
        body .stg-code-item.is-current-platform {
            border-color: var(--ed-accent-border);
        }
        body .stg-code-item code {
            font-family: var(--ed-mono);
            font-size: 11px;
            color: var(--ed-ink);
            overflow-wrap: anywhere;
            word-break: break-word;
            white-space: pre-wrap;
        }
        body .action-btn.stg-btn-primary {
            background: var(--ed-accent);
            border-color: var(--ed-accent);
            color: var(--ed-accent-ink);
            font-weight: 600;
        }
        body .stg-btn-primary:hover,
        body .tab-pane .action-btn.stg-btn-primary:not(:disabled):hover {
            background: var(--ed-accent-hover);
            border-color: var(--ed-accent-hover);
            color: var(--ed-accent-ink);
        }
        body .action-btn.stg-btn-primary :is(.bi-sep, .bi-zh) {
            color: inherit;
        }
        body .stg-hint-note {
            margin-top: 8px;
            font-size: 11.5px;
            color: var(--ed-ink-muted);
            line-height: 1.48;
        }
        body .stg-seg-group {
            display: inline-flex;
            flex-wrap: wrap;
            gap: 4px;
            padding: 3px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
        }
        body .stg-seg-btn {
            border: 1px solid transparent;
            background: transparent;
            color: var(--ed-ink-secondary);
            font-family: inherit;
            font-size: 12px;
            font-weight: 550;
            padding: 5px 10px;
            border-radius: calc(var(--ed-radius-sm) - 2px);
            cursor: pointer;
            transition: background var(--ed-dur-fast) var(--ed-ease), color var(--ed-dur-fast) var(--ed-ease);
        }
        body .stg-seg-btn.is-active {
            background: var(--ed-surface);
            border-color: var(--ed-accent-border);
            color: var(--ed-accent);
            font-weight: 650;
            box-shadow: var(--ed-shadow-segment);
        }
        body .stg-form-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
            gap: 12px;
            margin-top: 10px;
        }
        body .stg-field {
            display: flex;
            flex-direction: column;
            gap: 5px;
            min-width: 0;
        }
        body .stg-field label {
            font-size: 12px;
            font-weight: 550;
            color: var(--ed-ink);
        }
        body .stg-field select,
        body .stg-field input[type="number"],
        body .stg-select {
            height: 32px;
            padding: 0 10px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-control-border);
            background-color: var(--ed-input-bg);
            color: var(--ed-ink);
            font-family: inherit;
            font-size: 12.5px;
            min-width: 0;
            width: 100%;
            max-width: 100%;
            box-sizing: border-box;
        }
        body .stg-field select,
        body .stg-select {
            padding-inline: 10px 26px;
            text-overflow: ellipsis;
        }
        @media (min-width: 521px) and (max-width: 679px), (min-width: 900px) {
            body .stg-form-grid-subscription {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
            body .stg-form-grid-subscription .stg-field-plan {
                grid-column: 1 / -1;
            }
        }
        @media (min-width: 680px) and (max-width: 899px) {
            body .stg-form-grid-subscription {
                grid-template-columns: minmax(220px, 1.45fr) minmax(110px, 0.65fr) minmax(140px, 0.9fr);
            }
        }
        body .stg-divider {
            height: 1px;
            background: var(--ed-border);
            margin: 12px 0;
        }

        body .about-action-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 30px;
            padding: 0 12px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-control-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink);
            font-family: inherit;
            font-size: 12px;
            font-weight: 550;
            text-decoration: none;
            cursor: pointer;
            transition: background var(--ed-dur-fast) var(--ed-ease), border-color var(--ed-dur-fast) var(--ed-ease);
        }
        body :is(.ctx-action-btn, .about-action-btn):hover {
            background: var(--ed-surface-hover);
            border-color: var(--ed-ink-muted);
        }
        /* High Contrast Safeguards for v1.17.6 Components & Rich Popover */
        body:is(.vscode-high-contrast, .vscode-high-contrast-light,
            [data-vscode-theme-kind="vscode-high-contrast"], [data-vscode-theme-kind="vscode-high-contrast-light"],
            [data-acm-theme="hc"], [data-acm-theme="hc-dark"], [data-acm-theme="hc-light"])
            :is(.native-hud-bar, .native-hud-chip, .low-quota-banner, .stg-status-pill, .stg-diagnostic-hint, .stg-cdp-launcher-box, .stg-cdp-launcher-badge, .stg-updates, .jargon-tip, .acm-rich-tip, .ctx-selected-drawer) {
            border-color: var(--ed-border);
        }

        @media (max-width: 920px) {
            body .native-hud-metrics { display: contents; }
            body .native-hud-strip {
                justify-content: flex-start;
                padding: 4px;
                gap: 1px 4px;
            }
            body .native-hud-chip { padding-inline: 3px; font-size: 11.5px; }
            body .native-hud-drawer { padding: var(--ed-gap-sm); }
        }
        /* Keep all six shortcuts and the disclosure in a predictable block.
         * Long quota labels and translations can wrap inside their own cell. */
        @media (max-width: 460px) {
            body .native-hud-strip {
                display: grid;
                grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(68px, .8fr);
                grid-template-areas: "context speed speed" "cache cost team" "quota quota details";
            }
            body .native-hud-chip[data-hud-metric="context"] { grid-area: context; }
            body .native-hud-chip[data-hud-metric="speed"] { grid-area: speed; }
            body .native-hud-chip[data-hud-metric="cache"] { grid-area: cache; }
            body .native-hud-chip[data-hud-metric="cost"] { grid-area: cost; }
            body .native-hud-chip[data-hud-metric="quota"] { grid-area: quota; }
            body .native-hud-chip[data-hud-metric="team"] { grid-area: team; justify-content: end; }
            body .native-hud-toggle { grid-area: details; }
            body .native-hud-chip .native-hud-quota-track { width: 22px; }
        }
        /* 320px AUX_PANE Narrow Responsive Guards */
        @media (max-width: 520px) {
            body .ctx-dual-cap-row {
                grid-template-columns: minmax(0, 1fr);
            }
            body .ctx-dot-matrix {
                gap: 2px;
                padding: 4px;
            }
            body .ctx-dot {
                min-width: 4px;
            }
            body .ctx-action-btn {
                width: 100%;
                justify-content: center;
            }
            body .stg-form-grid {
                grid-template-columns: minmax(0, 1fr);
            }
            body .stg-status-pill {
                margin-inline-start: 0;
            }
        }

        /* Ergonomic 10x10 Dot Matrix (~18x18px per dot) in 320px AUX_PANE */
        @media (max-width: 420px) {
            body .ctx-dot-matrix {
                grid-template-columns: repeat(10, minmax(0, 1fr));
                gap: 4px;
                padding: 6px;
            }
            body .ctx-dot {
                min-width: 14px;
                border-radius: 3px;
            }
        }

        /* v1.18 D9 Banners, Swarm Live Strip, Sessions Tree, Handoff v2, Recovery Brief & Mode Switches */
        body .overview-d9-banner { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 10px; padding: 8px 12px; margin-bottom: 10px; border-radius: var(--ed-radius-md); border: 1px solid var(--ed-border-strong); background: var(--ed-surface-well); font-size: 12px; }
        body .overview-d9-banner.is-inspect.is-sticky { position: sticky; top: var(--acm-topbar-h, 118px); z-index: 180; border-color: var(--ed-accent-border); background: var(--ed-surface-overlay); background: color-mix(in srgb, var(--ed-accent) 12%, var(--ed-surface)); box-shadow: var(--ed-shadow-segment); }
        body .overview-d9-banner.is-lock-pending { border-color: var(--ed-warn-border); background: var(--ed-warn-tint); }
        body .overview-d9-banner.is-retarget { border-color: var(--ed-accent-border); }
        body .overview-d9-banner-text { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; flex: 1 1 180px; }
        body .overview-d9-root-tag, body .swarm-role-badge, body .swarm-phase-badge, body .cache-ttl-badge, body .ov-quota-mode-tag { display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border-radius: var(--ed-radius-pill); border: 1px solid var(--ed-border); background: var(--ed-surface-well); font-size: 10.5px; font-weight: 600; white-space: nowrap; }
        body .swarm-phase-badge.is-killed { color: var(--ed-ink-secondary); border-style: dashed; }
        body .overview-swarm-strip, body .ses-swarm-tree { margin-top: 12px; padding: 10px 12px; border: 1px solid var(--ed-border); border-radius: var(--ed-radius-md); background: var(--ed-surface-well); min-width: 0; }
        body .overview-swarm-head, body .ses-swarm-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
        body .overview-swarm-head h4, body .ses-swarm-head h3, body .recovery-brief-head h3 { margin: 0; font-size: 12.5px; font-weight: 650; display: inline-flex; align-items: center; gap: 6px; }
        body .swarm-count-pill { font-size: 10.5px; padding: 0 6px; border-radius: 999px; background: var(--ed-surface); border: 1px solid var(--ed-border); }
        body .swarm-partial-badge, body .swarm-partial-note { font-size: 11px; color: var(--ed-warn-text); margin: 0; }
        body .swarm-cost-summary { display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: 11.5px; color: var(--ed-ink-secondary); margin-bottom: 8px; }
        body .swarm-member-list, body .swarm-tree-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
        body .swarm-member-row, body .swarm-tree-node { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 8px; align-items: center; padding: 7px 9px; border: 1px solid var(--ed-border); border-radius: var(--ed-radius-sm); background: var(--ed-surface); min-width: 0; }
        body #swarm-inspection-banner, body .swarm-member-details > summary { scroll-margin-block-start: calc(var(--acm-topbar-h, 118px) + 12px); }
        body .swarm-member-details { grid-column: 1 / -1; min-width: 0; }
        body .swarm-member-details > summary, body .swarm-ended > summary { cursor: pointer; padding: 4px 0; }
        body .swarm-member-details > summary .swarm-member-tags { vertical-align: middle; margin-inline: 4px; }
        body .swarm-summary-label, body .swarm-ended > summary { color: var(--ed-ink); font-size: 11px; }
        body .swarm-member-actions [hidden] { display: none; }
        body .swarm-member-details[open] > summary { margin-bottom: 5px; }
        body .swarm-member-note, body .swarm-inspect-feedback { margin: 5px 0; font-size: 11.5px; color: var(--ed-ink-secondary); }
        body .swarm-member-actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 6px; }
        body .swarm-ended { margin-top: 5px; }
        body .swarm-tree-node { margin-inline-start: calc(var(--swarm-depth, 0) * 12px); }
        body .swarm-member-row.is-inspected, body .swarm-tree-node.is-inspected { border-color: var(--ed-accent-border); background: var(--ed-accent-tint); }
        body .swarm-member-row.is-killed, body .swarm-tree-node.is-killed { border-style: dashed; background: var(--ed-surface-well); }
        body .swarm-member-meta {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 4px 6px;
            min-width: 0;
            grid-column: 1 / -1;
            font-size: 11px;
            color: var(--ed-ink-muted);
        }
        body :is(.swarm-member-row, .swarm-tree-node).is-inspected .swarm-member-meta { color: var(--ed-ink-secondary); }
        body .swarm-member-name { font-weight: 600; font-size: 12px; min-width: 0; max-width: 100%; overflow-wrap: anywhere; word-break: break-word; }
        body .swarm-member-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; }
        body .swarm-member-pct { font-weight: 650; color: var(--ed-ink); }
        body .swarm-member-pct.is-good { color: var(--ed-good-text); }
        body .swarm-member-pct.is-warn { color: var(--ed-warn-text); }
        body .swarm-member-pct.is-danger { color: var(--ed-danger-text); }
        body .swarm-inspect-btn { height: 24px; padding: 0 8px; font-size: 11px; }
        body .ov-basis-row, body .overview-quota-top, body .ov-quota-controls { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
        body .ov-basis-row { margin-top: 8px; }

        body .ctx-budget-warning-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 8px; margin: 10px 0 6px; padding: 7px 10px; border-radius: var(--ed-radius-sm); border: 1px solid var(--ed-warn-border); background: var(--ed-warn-tint); color: var(--ed-warn-text); font-size: 11.5px; font-weight: 550; }
        body .ctx-handoff-v2-trigger-row { margin: 8px 0 4px; }
        body .handoff-preview-box, body .recovery-brief-card { margin: 10px 0; padding: 10px 12px; border-radius: var(--ed-radius-md); border: 1px solid var(--ed-border-strong); background: var(--ed-surface-well); min-width: 0; }
        body .handoff-preview-box[hidden] { display: none; }
        body .handoff-preview-head, body .recovery-brief-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 8px; margin-bottom: 6px; }
        body .handoff-preview-actions, body .recovery-brief-actions { display: inline-flex; flex-wrap: wrap; min-width: 0; max-width: 100%; align-items: center; gap: 6px; }
        body :is(.handoff-preview-actions, .recovery-brief-actions) .action-btn { height: auto; min-height: 24px; max-width: 100%; white-space: normal; }
        body .tab-pane .cal-export-actions,
        body .tab-pane .quota-dual-head { flex-wrap: wrap; }
        body .tab-pane .cal-export-actions,
        body .tab-pane .model-card-pct { min-width: 0; max-width: 100%; flex-shrink: 1; }
        body .tab-pane .quota-dual-pct,
        body .tab-pane .cache-ttl-badge { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
        body #tab-settings .storage-actions .action-btn { max-width: 100%; min-height: 32px; height: auto; white-space: normal; }
        body .prc-info-bar-body { min-width: 0; overflow-wrap: anywhere; }
        body .handoff-preview-notice { font-size: 11px; color: var(--ed-ink-muted); margin: 0 0 6px; }
        body .handoff-preview-text, body .recovery-brief-body { width: 100%; box-sizing: border-box; font-family: var(--ed-mono); font-size: 11px; line-height: 1.45; padding: 8px; border-radius: var(--ed-radius-sm); border: 1px solid var(--ed-border); background: var(--ed-surface); color: var(--ed-ink); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 200px; overflow-y: auto; margin: 0; }
        @media (pointer: coarse) {
            body :is(.swarm-inspect-btn, .ov-seg-btn, .acm-rich-tip-close, .acm-drawer-close-btn, .q-help-btn, .jargon-tip) {
                min-height: 36px;
                min-width: 36px;
            }
            body .panel-topbar .action-btn { width: 32px; min-height: 32px; }
            body .lang-btn { min-height: 26px; }
            body :is(.lock-main-btn, .conv-switcher-select) { min-height: 30px; }
        }

        @media (max-width: 360px) {
            body .swarm-member-row, body .swarm-tree-node { grid-template-columns: minmax(0, 1fr); }
        }
        body .app-onboarding-banner { display: flex; flex-direction: column; gap: 8px; margin: 0 0 14px; padding: 14px 16px; border-radius: var(--ed-radius-md); border: 1px solid var(--ed-accent-border); background: var(--ed-accent-tint); color: var(--ed-ink); }
        body .app-onboarding-banner[hidden] { display: none; }
        body .app-onboarding-body { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--ed-ink-secondary); }
        body .app-onboarding-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        body .app-onboarding-actions .action-btn { height: auto; min-height: 30px; padding: 5px 11px; white-space: normal; max-width: 100%; }
        body .app-onboarding-dismiss-btn { color: var(--ed-ink-secondary); background: transparent; }
        body .stg-card.is-target-highlight { border-color: var(--ed-accent); box-shadow: 0 0 0 2px var(--ed-accent-tint); }
        body .stg-globalrules-actions { margin: 8px 0 10px; }
        body .stg-globalrules-editor { display: block; width: 100%; min-height: 168px; max-height: 460px; resize: vertical; box-sizing: border-box; padding: 10px 12px; margin-bottom: 10px; border: 1px solid var(--ed-control-border); border-radius: var(--ed-radius-sm); background: var(--ed-input-bg); color: var(--ed-ink); font-family: var(--ed-mono); font-size: 12px; line-height: 1.55; tab-size: 2; }
        body .stg-globalrules-editor::placeholder { color: var(--ed-ink-muted); opacity: 1; }
        body .stg-globalrules-editor:focus-visible { outline: 2px solid var(--ed-focus); outline-offset: 1px; border-color: var(--ed-accent); }
        body .stg-globalrules-editor:is([readonly], :disabled) { background: var(--ed-surface-well); color: var(--ed-ink-secondary); }
        body .stg-globalrules-editor:disabled { color: var(--ed-ink-muted); cursor: not-allowed; }
        body .privacy-remask-placeholder { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 16px 18px; margin: 12px 0; border-radius: var(--ed-radius-md); border: 1px solid var(--ed-border); background: var(--ed-surface); color: var(--ed-ink-secondary); font-size: 13px; }
        /* v1.18.4 Quota Cap, Baseline Pin, agy usage Calibration & Cycle History */
        body .model-quota-section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-bottom: 10px; }
        body .model-quota-section-head h2 { margin-bottom: 0; }
        body .model-quota-calibrate-bar { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; max-width: 100%; }
        body .quota-calibrate-btn { height: auto; min-height: 26px; padding: 3px 9px; font-size: 11.5px; white-space: normal; max-width: 100%; }
        body .quota-calibrate-btn.is-busy svg { animation: spin 1s linear infinite; }
        body .quota-cli-status { font-size: 11px; color: var(--ed-ink-muted); max-width: 100%; overflow-wrap: anywhere; }
        body .quota-cli-status.is-good { color: var(--ed-good-text); }
        body .quota-cli-status.is-warn { color: var(--ed-warn-text); }
        body .quota-cap-bar-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 6px; margin-top: 3px; font-size: 11px; color: var(--ed-ink-secondary); min-width: 0; }
        body .quota-cap-badges { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; max-width: 100%; }
        body .quota-cap-prov-pill, body .quota-cap-delta-badge { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: var(--ed-radius-pill); border: 1px solid var(--ed-border); background: var(--ed-surface-well); font-size: 10.5px; font-weight: 600; line-height: 1.35; max-width: 100%; overflow-wrap: anywhere; }
        body .quota-cap-prov-pill.is-good, body .quota-cap-delta-badge.is-good { color: var(--ed-good-text); border-color: var(--ed-good-border); background: var(--ed-good-tint); }
        body .quota-cap-prov-pill.is-warn, body .quota-cap-delta-badge.is-warn { color: var(--ed-warn-text); border-color: var(--ed-warn-border); background: var(--ed-warn-tint); }
        body .quota-cap-prov-pill.is-accent { color: var(--ed-accent); border-color: var(--ed-accent-border); background: var(--ed-accent-tint); }
        body .quota-cap-delta-badge.is-danger { color: var(--ed-danger-text); border-color: var(--ed-danger-border); background: var(--ed-danger-tint); }
        body .quota-cap-pin-btn { height: auto; min-height: 24px; padding: 1px 6px; font-size: 10.5px; border-radius: var(--ed-radius-pill); }
        body .quota-cap-pin-btn.is-pinned { border-color: var(--ed-accent-border); background: var(--ed-accent-tint); color: var(--ed-accent); }
        body .quota-cap-subnote, body .quota-cap-mix-note, body .quota-cap-disclaimer, body .quota-cycle-empty { margin: 4px 0 0; font-size: 11px; color: var(--ed-ink-muted); line-height: 1.4; overflow-wrap: anywhere; }
        body .quota-cap-mix-note { color: var(--ed-warn-text); }
        body .quota-cycle-history-body { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; }
        body .quota-cycle-ref-row { display: flex; flex-wrap: wrap; gap: 4px 8px; font-size: 11px; color: var(--ed-ink-secondary); }
        body .quota-cycle-ref-chip { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 2px 7px; border-radius: var(--ed-radius-xs); border: 1px solid var(--ed-border); background: var(--ed-surface-well); font-variant-numeric: tabular-nums; }
        body .quota-cycle-ref-chip.is-pinned { border-color: var(--ed-accent-border); background: var(--ed-accent-tint); }
        body .quota-cycle-table-wrap { width: 100%; max-width: 100%; overflow-x: auto; border: 1px solid var(--ed-border); border-radius: var(--ed-radius-xs); background: var(--ed-surface); }
        body .quota-cycle-table { width: 100%; border-collapse: collapse; font-size: 11px; line-height: 1.35; }
        body .quota-cycle-table th, body .quota-cycle-table td { padding: 5px 7px; border-bottom: 1px solid var(--ed-border); text-align: start; white-space: nowrap; }
        body .quota-cycle-table th { font-weight: 600; color: var(--ed-ink-muted); background: var(--ed-surface-well); }
        body .quota-cycle-table tbody tr:last-child td { border-bottom: 0; }
        body .quota-cycle-mono { font-family: var(--ed-mono); font-variant-numeric: tabular-nums lining-nums; }
        body .native-hud-chip-cap { font-variant-numeric: tabular-nums lining-nums; color: var(--ed-ink-secondary); }
        body .native-hud-quota-track { position: relative; display: inline-block; width: 36px; height: 6px; margin-inline-start: 5px; vertical-align: middle; border-radius: 4px; background: var(--ed-track); overflow: hidden; }
        body .native-hud-quota-fill { display: block; height: 100%; background: var(--quota-color, var(--ed-short)); }
        .native-hud-chip.is-warn .native-hud-quota-fill { background: var(--ed-warn); }
        .native-hud-chip.is-danger .native-hud-quota-fill { background: var(--ed-danger); }
        body .native-hud-quota-caps { font-variant-numeric: tabular-nums lining-nums; color: var(--ed-ink-secondary); overflow-wrap: anywhere; }
        body .acct-quota-caps { margin-top: 3px; }
        @media (max-width: 480px) {
            body .native-hud-chip-cap { display: none; }
        }
        @media (max-width: 360px) {
            body .ov-quota-secondary, body .ov-quota-cap-secondary { display: none; }
            body .quota-cap-bar-meta, body .quota-cap-inline-row { font-size: 10.5px; gap: 2px 4px; }
        }

        /* ═══ v2.1 SANROKstudio Print Craft, Polarity Guard, Drawer & Inline Rules ═══ */
        /* Paper & Ink: strict zero box-shadow across all surfaces, cards, popovers & drawers */
        body:is([data-acm-theme="paper"], [data-acm-theme="ink"], [data-theme="paper"], [data-theme="ink"]),
        body:is([data-acm-theme="paper"], [data-acm-theme="ink"], [data-theme="paper"], [data-theme="ink"]) *,
        [data-acm-theme="paper"], [data-acm-theme="paper"] *,
        [data-acm-theme="ink"], [data-acm-theme="ink"] * {
            box-shadow: none !important;
        }

        /* Synchronous 0ms opposite-polarity transition cut (CC-51) */
        [data-polarity-switching="1"],
        [data-polarity-switching="1"] *,
        [data-polarity-switching="1"] *::before,
        [data-polarity-switching="1"] *::after {
            transition: none !important;
            animation: none !important;
        }

        /* Data-Bound Takeaway CTA Banner (1px border + 6px dot, zero heavy 3px stripe) */
        body .conclusion-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px 12px;
            padding: 9px 12px;
            margin: 0 0 12px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            background: var(--ed-surface);
            color: var(--ed-ink);
            font-size: 12.5px;
            line-height: 1.45;
        }
        body .conclusion-bar.is-warn {
            border-color: var(--ed-warn);
            background: var(--ed-warn-soft);
        }
        body .conclusion-bar.is-danger {
            border-color: var(--ed-danger);
            background: var(--ed-danger-soft);
        }
        body .conclusion-bar-main {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            min-width: 0;
            flex: 1 1 200px;
        }
        body .conclusion-dot {
            width: 6px;
            height: 6px;
            border-radius: 999px;
            background: var(--ed-chrome-fill);
            flex-shrink: 0;
        }
        body .conclusion-bar.is-warn .conclusion-dot { background: var(--ed-warn); }
        body .conclusion-bar.is-danger .conclusion-dot { background: var(--ed-danger); }
        body .conclusion-cta {
            appearance: none;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            min-height: 26px;
            padding: 3px 10px;
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-chrome-fill);
            color: var(--ed-cta-ink);
            font-size: 11.5px;
            font-weight: 600;
            cursor: pointer;
            white-space: nowrap;
        }
        body .conclusion-cta:disabled {
            opacity: 0.48;
            cursor: not-allowed;
        }
        body .conclusion-cta:focus-visible {
            outline: 2px solid var(--ed-focus);
            outline-offset: 2px;
        }

        /* Editorial Hanko Alert Stamp (opaque surface backing inside selected/active rows >= 5.38:1 on Ink) */
        body .hanko-alert {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 1px 7px;
            border: 1px solid var(--ed-danger);
            border-radius: var(--ed-radius-xs);
            background: var(--ed-danger-soft);
            color: var(--ed-danger-text);
            font-size: 11px;
            font-weight: 650;
            letter-spacing: 0.01em;
            line-height: 1.4;
        }
        body :is(.is-selected, .is-active, .is-current, [aria-selected="true"], tr:hover) .hanko-alert {
            background: var(--ed-surface);
        }

        /* 2-Tone Elapsed-Time Tick (.q-elapsed: 1px --ed-ink core + 1px --ed-surface left/right halo) */
        body .q-elapsed {
            position: absolute;
            top: -2px;
            bottom: -2px;
            width: 3px;
            transform: translateX(-1.5px);
            background: var(--ed-ink);
            border-left: 1px solid var(--ed-surface);
            border-right: 1px solid var(--ed-surface);
            pointer-events: none;
            z-index: 3;
        }

        /* >= 24x24px Accessible ? Explain Targets & Dual-Layer Rich Tip Popover */
        body .q-help-btn {
            appearance: none;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 24px;
            min-height: 24px;
            width: 24px;
            height: 24px;
            padding: 0;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            font-size: 11px;
            font-weight: 650;
            line-height: 1;
            cursor: pointer;
            flex-shrink: 0;
        }
        body .q-help-btn:hover,
        body .q-help-btn[aria-expanded="true"] {
            background: var(--ed-surface-active);
            border-color: var(--ed-control-border);
            color: var(--ed-ink);
        }
        body .q-help-btn:focus-visible {
            outline: 2px solid var(--ed-focus);
            outline-offset: 2px;
        }

        /* Persistent Non-Modal Drawer (#acmPersistentDrawerRoot) */
        body .acm-persistent-drawer {
            position: fixed;
            top: var(--acm-topbar-h, 0px);
            right: 0;
            bottom: 0;
            width: min(100%, clamp(440px, 43vw, 640px));
            z-index: 860;
            display: flex;
            flex-direction: column;
            background: var(--ed-surface);
            color: var(--ed-ink);
            border-inline-start: 1px solid var(--ed-border);
            box-shadow: var(--ed-shadow-pop);
            overflow: hidden;
        }
        body .acm-persistent-drawer[hidden] {
            display: none !important;
        }
        body .acm-drawer-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            padding: 14px var(--ed-pad);
            max-height: 25vh;
            overflow-y: auto;
            border-bottom: 1px solid var(--ed-border);
            background: var(--ed-surface);
            flex-shrink: 0;
        }
        body .acm-drawer-title-wrap {
            min-width: 0;
            flex: 1;
        }
        body .acm-drawer-title {
            margin: 0;
            font-size: 18px;
            line-height: 1.35;
            font-weight: 650;
            color: var(--ed-ink);
            overflow-wrap: anywhere;
        }
        body .acm-drawer-subtitle {
            margin: 2px 0 0;
            font-size: 13px;
            color: var(--ed-ink-muted);
            overflow-wrap: anywhere;
        }
        body .acm-drawer-close-btn {
            appearance: none;
            position: sticky;
            top: 0;
            align-self: start;
            min-width: var(--ed-control-height);
            min-height: var(--ed-control-height);
            padding: 0 8px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
            color: var(--ed-ink);
            font-size: 14px;
            cursor: pointer;
            flex-shrink: 0;
        }
        body .acm-drawer-close-btn:hover {
            background: var(--ed-surface-active);
            border-color: var(--ed-control-border);
        }
        body .acm-drawer-body {
            flex: 1;
            min-height: 0;
            min-width: 0;
            overflow: auto;
            overflow-wrap: anywhere;
            overscroll-behavior: contain;
            padding: var(--ed-gap) var(--ed-pad) calc(20px + env(safe-area-inset-bottom, 0px));
        }
        :where(.acm-drawer-body .card-2) {
            padding: var(--ed-gap);
            background: var(--ed-surface-well);
            border-radius: var(--ed-radius-md);
            min-width: 0;
        }
        :where(.acm-drawer-body pre) {
            max-width: 100%;
            overflow: auto;
            white-space: pre-wrap;
            font: 12px/1.55 var(--ed-mono);
        }
        body .acm-drawer-body .action-btn.is-primary {
            background: var(--ed-chrome-fill);
            color: var(--ed-cta-ink);
            border-color: var(--ed-chrome-fill);
        }
        @media (max-width: 720px) {
            body .acm-persistent-drawer {
                top: auto;
                left: 0;
                right: 0;
                bottom: 0;
                width: 100%;
                height: 64vh;
                max-height: calc(100% - var(--acm-topbar-h, 0px));
                border-inline-start: 0;
                border-top: 1px solid var(--ed-border);
                border-radius: var(--ed-radius-lg) var(--ed-radius-lg) 0 0;
            }
        }

        @media (prefers-reduced-motion: reduce) {
            *,
            *::before,
            *::after {
                animation: none !important;
                transition: none !important;
                animation-duration: 0ms !important;
                animation-iteration-count: 1 !important;
                transition-duration: 0ms !important;
                scroll-behavior: auto !important;
            }
        }
    `;
}

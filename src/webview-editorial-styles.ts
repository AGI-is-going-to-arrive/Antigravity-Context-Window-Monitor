/**
 * SANROKstudio Editorial Print Craft — 8-State + D08 High-Contrast Design System.
 *
 * Canonical 8 states (`4` primary themes × orthogonal `+CB` SVG pattern mode):
 *   1. `Paper` (`#EDEAE4` / `#EAE7E0`, zero shadow) + `Paper + CB`
 *   2. `Ink`   (`#1F2829` / `#253031`, zero shadow, never `#000`) + `Ink + CB`
 *   3. `Light` (`#F4F5F7` / `#FFFFFF`, calm graphite chrome) + `Light + CB`
 *   4. `Dark`  (`#111419` / `#171B22`, mist mineral scale) + `Dark + CB`
 * Plus `auto` (`Light ↔ Dark` or `Paper ↔ Ink` via `matchMedia`) and `D08` highest-priority
 * `hc-dark` / `hc-light` (`27/42` base inheritance from `dark`/`light` + `15` HC overrides).
 */

export type PrimaryThemeId = 'paper' | 'ink' | 'light' | 'dark';
export type HighContrastThemeId = 'hc-dark' | 'hc-light';
export type EffectiveThemeId = PrimaryThemeId | HighContrastThemeId;
export type ThemeModeSetting = 'auto' | PrimaryThemeId;
export type AutoThemePair = 'light-dark' | 'paper-ink';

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
    light: {
        bg: '#F4F5F7',
        surface: '#FFFFFF',
        surfaceWell: '#F1F3F6',
        surfaceActive: '#E6E9EF',
        cliBg: '#EEF1F5',
        border: '#E1E5EC',
        controlBorder: '#778192',
        ink: '#1B1F26',
        inkSecondary: '#454D5B',
        inkMuted: '#525A68',
        inkFaint: '#768091',
        chromeFill: '#2C333F',
        chromeSub: '#475569',
        ctaInk: '#FFFFFF',
        accent: '#456B94',
        good: '#38725B',
        goodText: '#265C47',
        goodSoft: 'rgba(38, 92, 71, 0.10)',
        warn: '#9A6A22',
        warnText: '#754E12',
        warnSoft: 'rgba(154, 106, 34, 0.11)',
        danger: '#B54B3E',
        dangerText: '#943226',
        dangerSoft: 'rgba(181, 75, 62, 0.10)',
        c1: '#456B94',
        c2: '#467564',
        c3: '#946B2D',
        c4: '#A85C48',
        c5: '#46737E',
        c6: '#6A7180',
        c7: '#747D8C',
        c8: '#946071',
        c9: '#637A4A',
        h0: '#EAEDF2',
        h1: '#CFDBE8',
        h2: '#9DB7D1',
        h3: '#5B80A6',
        h4: '#355478',
        hStroke: '#768091',
        shadowCard: 'none',
        shadowSeg: '0 1px 2px rgba(20, 26, 36, 0.08)',
        shadowPop: '0 12px 32px rgba(15, 23, 42, 0.12)',
    },
    dark: {
        bg: '#111419',
        surface: '#171B22',
        surfaceWell: '#1E232C',
        surfaceActive: '#262C37',
        cliBg: '#141920',
        border: '#272E3A',
        controlBorder: '#6D788D',
        ink: '#EDF0F5',
        inkSecondary: '#BFC7D5',
        inkMuted: '#A3ADBE',
        inkFaint: '#758095',
        chromeFill: '#CBD5E1',
        chromeSub: '#94A3B8',
        ctaInk: '#111419',
        accent: '#7BA3CC',
        good: '#6EB398',
        goodText: '#8CD1B6',
        goodSoft: 'rgba(110, 179, 152, 0.13)',
        warn: '#D4A564',
        warnText: '#E6BB7E',
        warnSoft: 'rgba(212, 165, 100, 0.14)',
        danger: '#DC7F71',
        dangerText: '#F59F91',
        dangerSoft: 'rgba(220, 127, 113, 0.14)',
        c1: '#7BA3CC',
        c2: '#74AD99',
        c3: '#D4A564',
        c4: '#CF8974',
        c5: '#73A6B3',
        c6: '#9AA3B2',
        c7: '#7D8799',
        c8: '#C493A3',
        c9: '#95B078',
        h0: '#1E232C',
        h1: '#24384E',
        h2: '#355678',
        h3: '#5883AD',
        h4: '#7BA3CC',
        hStroke: '#758095',
        shadowCard: 'none',
        shadowSeg: '0 1px 2px rgba(0, 0, 0, 0.24)',
        shadowPop: '0 14px 36px rgba(0, 0, 0, 0.42)',
    },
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

function renderPaletteTokenCssLines(palette: SanrokTokenPalette): string {
    return Object.entries(paletteToCssVariablesMap(palette))
        .map(([k, v]) => `${k}: ${v};`)
        .join('\n');
}

function renderSeriesOverlayCssLines(overlay: SanrokSeriesOverlay): string {
    return Object.entries(overlay)
        .map(([k, v]) => `--${k}: ${v};`)
        .join('\n');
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
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", var(--ed-sans-cjk);
            font-size: 13px;
            line-height: 1.5;
            font-variant-numeric: tabular-nums lining-nums;
            color: var(--ed-ink);
            background: var(--ed-bg);
        }
        :where(#acm-inline-root[data-acm-theme="paper"]),
        :where(#acm-inline-root[data-theme="paper"]) {
${renderPaletteTokenCssLines(SANROK_BASE_PALETTES.paper)}
            box-shadow: none;
        }
        :where(#acm-inline-root[data-acm-theme="ink"]),
        :where(#acm-inline-root[data-theme="ink"]) {
${renderPaletteTokenCssLines(SANROK_BASE_PALETTES.ink)}
            box-shadow: none;
        }
        :where(#acm-inline-root[data-acm-theme="light"]),
        :where(#acm-inline-root[data-theme="light"]) {
${renderPaletteTokenCssLines(SANROK_BASE_PALETTES.light)}
        }
        :where(#acm-inline-root[data-acm-theme="dark"]),
        :where(#acm-inline-root[data-theme="dark"]) {
${renderPaletteTokenCssLines(SANROK_BASE_PALETTES.dark)}
        }
    `;
}

export function getEditorialStyles(): string {
    const hcDarkResolved = resolveThemeTokenPalette('hc-dark', false);
    const hcLightResolved = resolveThemeTokenPalette('hc-light', false);
    return `
        /* ═══ 0. Zero-CDN 1px Preflight Reset & Zero Backdrop Blur (SANROKstudio Craft) ═══ */
        *, *::before, *::after {
            box-sizing: border-box;
            border-width: 0;
            border-style: solid;
            border-color: var(--ed-border);
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
        }
        [hidden] { display: none !important; }

        /* ═══ 1. SANROKstudio 8-State + D08 High-Contrast Token Cascade ═══ */
        /* Default Dark Base + Backward-Compatible v1 Semantic Aliases */
        body,
        body:is([data-acm-theme="dark"], [data-theme="dark"]) {
${renderPaletteTokenCssLines(SANROK_BASE_PALETTES.dark)}

            /* Legacy v1 Compatibility Aliases (mapped 1:1 to 42-token SSOT) */
            --ed-surface-hover: var(--ed-surface-active);
            --ed-surface-overlay: var(--ed-surface);
            --ed-input-bg: var(--ed-surface-well);
            --ed-track: var(--ed-border);
            --ed-border-strong: var(--ed-control-border);
            --ed-accent-hover: var(--ed-accent);
            --ed-accent-track: var(--ed-accent);
            --ed-accent-ink: var(--ed-cta-ink);
            --ed-accent-tint: color-mix(in srgb, var(--ed-accent) 14%, transparent);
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

            /* Context Composition 9-Category Legacy Map -> Mineral Slots */
            --ctx-cat-system: var(--c6);
            --ctx-cat-rules-skills: var(--c3);
            --ctx-cat-plugins-mcp: var(--c2);
            --ctx-cat-subagents: var(--c8);
            --ctx-cat-user: var(--c1);
            --ctx-cat-assistant: var(--c7);
            --ctx-cat-tools: var(--c4);
            --ctx-cat-media: var(--c9);
            --ctx-cat-other: var(--c5);
            --ctx-cat-free: var(--ed-border);

            /* Typography (Zero-Songti CJK/Latin Discipline + Linux CJK Stack) */
            --ed-sans-cjk: ${LINUX_SAFE_CJK_FONT_STACK};
            --ed-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", var(--ed-sans-cjk);
            --ed-display-latin: "New York", "Iowan Old Style", "Charter", "Palatino Linotype", Georgia, var(--ed-sans);
            --ed-mono: var(--vscode-editor-font-family, ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace);

            /* Geometry & Same-Polarity 260ms Linear Glide */
            --ed-radius-xs: 4px;
            --ed-radius-sm: 6px;
            --ed-radius-md: 10px;
            --ed-radius-lg: 12px;
            --ed-radius-pill: 9999px;
            --ed-column: 1120px;
            --ed-gutter: clamp(14px, 2.5vw, 28px);
            --ed-ease: cubic-bezier(0.2, 0, 0, 1);
            --ed-ease-spring: cubic-bezier(0.2, 0.8, 0.2, 1);
            --ed-dur-fast: 150ms;
            --ed-dur-med: 220ms;
            --ed-polarity-glide: 260ms linear;
            --font-mono: var(--ed-mono);

            color-scheme: dark;
            background: var(--ed-bg);
            color: var(--ed-ink);
            padding: 0;
            min-height: 100vh;
            font-family: var(--ed-sans);
            font-size: var(--vscode-font-size, 13px);
            line-height: 1.54;
            font-variant-numeric: tabular-nums lining-nums;
            accent-color: var(--ed-accent);
            transition: background-color var(--ed-polarity-glide), color var(--ed-polarity-glide), border-color var(--ed-polarity-glide);
        }

        /* 3. Light Mode (Calm Graphite Chrome + Low-Chroma Mineral Scale) */
        body:is(.vscode-light, [data-vscode-theme-kind="vscode-light"]):not([data-acm-theme="paper"]):not([data-acm-theme="ink"]):not([data-acm-theme="dark"]),
        body:is([data-acm-theme="light"], [data-theme="light"]),
        [data-acm-theme="light"], [data-theme="light"] {
${renderPaletteTokenCssLines(SANROK_BASE_PALETTES.light)}
            color-scheme: light;
        }

        /* 1. Paper Mode (SANROKstudio warm cotton matte paper — zero shadow everywhere) */
        body:is([data-acm-theme="paper"], [data-theme="paper"]),
        [data-acm-theme="paper"], [data-theme="paper"] {
${renderPaletteTokenCssLines(SANROK_BASE_PALETTES.paper)}
            color-scheme: light;
        }

        /* 2. Ink Mode (SANROKstudio deep sumi-pine ink #1F2829 — zero shadow, never #000) */
        body:is([data-acm-theme="ink"], [data-theme="ink"]),
        [data-acm-theme="ink"], [data-theme="ink"] {
${renderPaletteTokenCssLines(SANROK_BASE_PALETTES.ink)}
            color-scheme: dark;
        }

        /* 5. Orthogonal Colorblind-Safe Series Overlays (SC 1.4.11 >= 3.5:1 on both grounds) */
        body:is(.vscode-light, [data-vscode-theme-kind="vscode-light"]):not([data-acm-theme="ink"]):not([data-acm-theme="dark"]):is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-acm-theme="paper"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-acm-theme="light"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-theme="paper"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-theme="light"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]) {
${renderSeriesOverlayCssLines(SANROK_CB_SERIES.lightGround)}
        }

        body:not(.vscode-light):not([data-vscode-theme-kind="vscode-light"]):not([data-acm-theme="paper"]):not([data-acm-theme="light"]):is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-acm-theme="ink"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-acm-theme="dark"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-theme="ink"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-theme="dark"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]) {
${renderSeriesOverlayCssLines(SANROK_CB_SERIES.darkGround)}
        }

        /* 6. D08 Top-Priority High-Contrast Host Overrides (27/42 dark/light inheritance + 15 HC overrides) */
        body:is(.vscode-high-contrast, [data-vscode-theme-kind="vscode-high-contrast"], [data-acm-theme="hc-dark"], [data-acm-theme="hc"]),
        [data-acm-theme="hc-dark"] {
${renderPaletteTokenCssLines(hcDarkResolved)}
            --ctx-cat-free: #000000;
            --ctx-cat-free-border: #6FC3DF;
            color-scheme: dark;
        }
        body:is(.vscode-high-contrast, [data-vscode-theme-kind="vscode-high-contrast"], [data-acm-theme="hc-dark"], [data-acm-theme="hc"]):is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-acm-theme="hc-dark"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]) {
${renderSeriesOverlayCssLines(SANROK_CB_SERIES.darkGround)}
        }

        body:is(.vscode-high-contrast-light, [data-vscode-theme-kind="vscode-high-contrast-light"], [data-acm-theme="hc-light"]),
        [data-acm-theme="hc-light"] {
${renderPaletteTokenCssLines(hcLightResolved)}
            --ctx-cat-free: #FFFFFF;
            --ctx-cat-free-border: #0F4A85;
            color-scheme: light;
        }
        body:is(.vscode-high-contrast-light, [data-vscode-theme-kind="vscode-high-contrast-light"], [data-acm-theme="hc-light"]):is([data-a11y-pattern="true"], [data-a11y-pattern="1"]),
        [data-acm-theme="hc-light"]:is([data-a11y-pattern="true"], [data-a11y-pattern="1"]) {
${renderSeriesOverlayCssLines(SANROK_CB_SERIES.lightGround)}
        }
${getEditorialBaseStyles()}
${getInlineWidgetStyles()}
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
            body .ctx-legend-swatch {
                forced-color-adjust: none;
            }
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
            [data-acm-theme="hc"], [data-acm-theme="hc-light"])
            .toggle-cb:checked + .toggle-track {
            border-color: var(--ed-border);
        }
        body:is(.vscode-high-contrast, .vscode-high-contrast-light,
            [data-vscode-theme-kind="vscode-high-contrast"], [data-vscode-theme-kind="vscode-high-contrast-light"],
            [data-acm-theme="hc"], [data-acm-theme="hc-light"])
            .toggle-cb:checked + .toggle-track .toggle-thumb {
            background: var(--ed-accent-ink);
        }

        /* ═══ 2. Browser Surface Craft Floor ═══ */
        body ::selection {
            background: var(--ed-accent);
            color: var(--ed-accent-ink);
        }
        body :is(input, textarea) { caret-color: var(--ed-accent); }
        body :is(input, textarea)::placeholder { color: var(--ed-ink-muted); opacity: 1; }
        body a {
            color: var(--ed-accent);
            text-underline-offset: 0.2em;
            text-decoration-thickness: 1px;
        }

        /* ═══ 3. Bilingual Subordination & Display Typography ═══ */
        body .bi-sep {
            font-family: var(--ed-sans);
            font-weight: 400;
            font-size: 0.78em;
            color: var(--ed-ink-muted);
            white-space: pre;
            margin-inline: 0.04em;
        }
        body .bi-zh {
            font-family: var(--ed-sans-cjk);
            font-weight: 450;
            font-size: 0.86em;
            color: var(--ed-ink-secondary);
            letter-spacing: 0;
        }
        /* Per-view narrow-pane compact language (<=480px CSS px, view-local only) */
        body[data-lang="both"][data-view-lang="zh"] :is(.bi-en, .bi-sep) { display: none; }
        body[data-lang="both"][data-view-lang="zh"] .bi-zh { font-size: 1em; color: inherit; font-weight: inherit; }
        body[data-lang="both"][data-view-lang="en"] :is(.bi-zh, .bi-sep) { display: none; }

        /* Native HUD auto-hide on Overview tab unless Always Show is enabled */
        body[data-active-tab="overview"][data-hud-auto-hide-overview="true"] .native-hud-host { display: none; }

        /* Top-of-pane Page Titles */
        body .tab-pane :is(.overview-header h2, .ed-pane-title, .about-hero-title, .profile-identity h2) {
            color: var(--ed-ink);
            font-family: var(--ed-sans);
            font-size: 1.5rem;
            font-weight: 600;
            line-height: 1.24;
            letter-spacing: -0.02em;
            text-transform: none;
        }
        body[data-lang="en"] .tab-pane :is(.overview-header h2, .ed-pane-title, .about-hero-title, .profile-identity h2),
        body[data-lang="both"] .tab-pane :is(.overview-header h2, .ed-pane-title, .about-hero-title, .profile-identity h2) .bi-en {
            font-family: var(--ed-display-latin);
            font-weight: 550;
            letter-spacing: -0.02em;
        }
        body[data-lang="both"] .tab-pane :is(.overview-header h2, .ed-pane-title, .about-hero-title, .profile-identity h2) .bi-zh {
            font-size: 0.70em;
            font-weight: 500;
            color: var(--ed-ink-secondary);
        }

        /* Compact tabs & segmented controls */
        body :is(.tab-btn, .ses-filter-btn, .cal-summary-btn, .lang-btn) .bi-zh {
            font-size: 0.88em;
            font-weight: 450;
            color: var(--ed-ink-muted);
        }
        body :is(.tab-btn.active, .lang-btn.active, .cal-summary-btn.active) .bi-zh {
            color: var(--ed-ink-secondary);
        }

        /* Colored/tinted surfaces: secondary text inherits surface hue (never gray, always >= 5:1) */
        body :is(
            .prc-btn-primary,
            .privacy-btn.active,
            .privacy-btn[aria-pressed="true"],
            .ses-filter-btn.is-active,
            .ses-badge,
            .ses-group-chip,
            .storage-path-state,
            .feature-tag.enabled,
            .overview-action,
            .profile-activity,
            .prc-monthly-calendar-link,
            .cal-clear-btn,
            .acct-popover-trigger.is-open,
            .panel-topbar .action-btn.paused,
            .paused-indicator,
            .model-tag-badge,
            .profile-plan-name,
            .badge,
            .cal-chip,
            .acct-expiry-chip.is-today,
            .acct-plan-pro,
            .acct-plan-ultra,
            .acct-plan-team,
            .act-stat-warn,
            .overview-telemetry-sub.is-warm,
            .overview-telemetry-sub.is-warming,
            .overview-telemetry-sub.is-cold,
            .telemetry-warmth-badge,
            .telemetry-delta-pill,
            .telemetry-pill,
            .act-card-sub,
            .act-tl-gm-speed,
            .act-tl-gm-stream,
            .act-tl-gm-cache-hit,
            .seg-chip-speed,
            .seg-chip-ttft,
            .seg-chip-cache-hit,
            .prc-monthly-grand-label.is-partial,
            .prc-info-bar.prc-info-warn,
            .cost-chip-total.is-partial,
            .rate-change-banner,
            .orch-route-pill,
            .orch-route-badge,
            .orch-mode-pill.is-custom,
            .orch-role-status.is-custom,
            .stg-status-pill.is-connected,
            .stg-status-pill.is-uptodate,
            .stg-status-pill.is-inactive,
            .stg-status-pill.is-update,
            .stg-status-pill.is-error,
            .low-quota-title,
            .low-quota-pool-chip,
            .overview-watermark-pill.is-tier-exceeded,
            .native-hud-chip.is-warn,
            .native-hud-chip.is-danger,
            .tag-notice
        ) :is(.bi-sep, .bi-zh) {
            color: inherit;
        }

        /* ═══ 4. Account Popover L3 Surface (base masthead geometry in getStyles) ═══ */
        body .acct-popover-body .acct-card {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: 8px;
        }
        body .acct-popover-body :is(.acct-credit-chip, .acct-plan):not(.is-today):not(.acct-plan-pro):not(.acct-plan-ultra):not(.acct-plan-team) {
            border-color: var(--ed-border);
            color: var(--ed-ink-secondary);
            background: var(--ed-surface-well);
            letter-spacing: normal;
        }
        body .acct-popover-body .acct-expiry-chip.is-today {
            background: var(--ed-danger-tint);
            color: var(--ed-danger);
            border-color: var(--ed-danger-border);
            letter-spacing: normal;
        }
        body .acct-popover-body :is(.acct-plan-pro, .acct-plan-ultra) {
            background: var(--ed-accent-tint);
            color: var(--ed-accent);
            border-color: var(--ed-accent-border);
            letter-spacing: normal;
        }
        body .acct-popover-body .acct-plan-team {
            background: var(--ed-good-tint);
            color: var(--ed-good);
            border-color: var(--ed-good-border);
            letter-spacing: normal;
        }
        body .acct-popover-body .acct-credit-chip:not(.is-today) b { color: var(--ed-ink); }
        body .acct-popover-body .acct-indicator-active {
            background: var(--ed-good);
            box-shadow: none;
            animation: none;
        }

        /* ═══ 5. Reading Column & Shared Section Headings ═══ */
        body .tab-pane {
            width: min(100%, calc(var(--ed-column) + 2 * var(--ed-gutter)));
            margin-inline: auto;
            padding-inline: var(--ed-gutter);
            padding-block-end: 40px;
            min-width: 0;
        }
        body .tab-pane :is(h2, h3) { overflow-wrap: anywhere; }
        body .tab-pane :is(.card h2, .act-section-title, .stg-header h2, .about-section-title, .overview-section-heading, .profile-section-header h2) {
            color: var(--ed-ink);
            font-family: var(--ed-sans);
            font-size: 0.9375rem;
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

        /* Inputs follow Light/Dark well contrast (base form controls already styled in getStyles) */
        body .tab-pane .prc-edit-input {
            background-color: var(--ed-input-bg);
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            color: var(--ed-ink);
            box-shadow: none;
            height: 32px;
        }
        body:is(.vscode-light, [data-vscode-theme-kind="vscode-light"], [data-acm-theme="light"]) :is(.tab-pane .stg-select-row select, .conv-switcher-select) {
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 16 16' fill='none' stroke='%235A6475' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 6l4 4 4-4'/%3E%3C/svg%3E");
        }

        /* ═══ 6. Tab 1: Overview (Editorial Overrides Only — base geometry in getOverviewStyles) ═══ */
        body .monitor-overview { width: auto; padding: 4px 0 0; }
        body .overview-header { align-items: baseline; gap: 6px 14px; padding-bottom: 16px; }
        body .overview-header .overview-meta, body .overview-plan-pill { margin: 0; font-size: 12px; }
        body .overview-grid { border: 0; }
        body .monitor-overview .overview-section-heading { align-items: baseline; flex-wrap: wrap; column-gap: 0; row-gap: 2px; }
        body .overview-state-dot { width: 8px; margin-inline-end: 8px; background: var(--ed-ink-muted); color: var(--ed-ink-muted); }
        body [data-monitor-state="active"] .overview-state-dot { background: var(--ed-good); color: var(--ed-good); }
        body [data-monitor-state="disconnected"] .overview-state-dot { background: var(--ed-danger); color: var(--ed-danger); }
        body .overview-reading { margin-top: 14px; }
        body .overview-reading strong { font-family: var(--ed-sans); font-size: 1.75rem; color: var(--ed-ink); }
        body .overview-percent { font-size: 1rem; font-weight: 650; }
        body .overview-meter { margin: 10px 0 8px; }
        body .overview-meter.is-unknown { opacity: 0.72; }
        body .overview-notices { margin: 10px 0; padding: 8px 12px 8px 26px; border-radius: var(--ed-radius-sm); background: var(--ed-warn-tint); border: 1px solid var(--ed-warn-border); color: var(--ed-warn); font-size: 12px; }
        body .overview-details { margin: 14px 0 10px; }
        body .overview-details summary { list-style: none; display: flex; align-items: center; flex-wrap: wrap; column-gap: 0; row-gap: 2px; padding: 9px 6px; margin-inline: -6px; border-radius: var(--ed-radius-sm); font-size: 12.5px; color: var(--ed-ink); transition: background var(--ed-dur-fast) var(--ed-ease); }
        body .overview-details summary::-webkit-details-marker { display: none; }
        body .overview-details summary::before { content: ''; display: inline-block; flex-shrink: 0; width: 5px; height: 5px; border-right: 1.5px solid var(--ed-ink-muted); border-bottom: 1.5px solid var(--ed-ink-muted); transform: rotate(-45deg); margin-inline-end: 8px; transition: transform 160ms var(--ed-ease), border-color 160ms var(--ed-ease); }
        body .overview-details[open] > summary::before { transform: rotate(45deg); border-color: var(--ed-accent); }
        body .overview-details h3 { margin: 10px 0 6px; font-size: 12px; color: var(--ed-ink-secondary); }
        body .overview-quotas { margin: 8px 0 10px; }
        body .overview-quota-row { padding-block: 10px 12px; }
        body .overview-quota-heading strong.overview-quota-unknown { font-size: 0.875rem; font-weight: 500; color: var(--ed-ink-muted); }
        body .overview-action { flex-wrap: wrap; column-gap: 0; row-gap: 2px; font-size: 12.5px; text-decoration: none; }
        body .overview-action svg { margin-inline-start: 6px; }
        body .overview-footer { padding: 12px 18px; }
        body .overview-footer .overview-action { margin-inline-start: 0; }
        body .overview-footer p strong { font-weight: 650; color: var(--ed-ink); }

        /* ═══ 8. Tab 4: Cost ═══ */
        body .tab-pane .prc-monthly-grand {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            padding: 16px 20px;
            color: var(--ed-ink);
            box-shadow: none;
        }
        body .tab-pane .prc-monthly-grand-val:not(.is-unavailable) {
            font-size: 1.75rem;
            font-weight: 650;
            letter-spacing: -0.025em;
            color: var(--ed-ink);
        }
        body .tab-pane .prc-monthly-grand-val.is-unavailable {
            font-size: 0.9375rem;
            font-weight: 500;
            letter-spacing: 0;
            color: var(--ed-ink-muted);
        }
        body .tab-pane .prc-monthly-grand-label.is-partial {
            background: var(--ed-warn-tint);
            color: var(--ed-warn);
            border: 1px solid var(--ed-warn-border);
        }
        body .tab-pane .prc-cost-unavailable {
            background: var(--ed-surface-well);
            color: var(--ed-ink-muted);
            border: 1px solid var(--ed-border);
        }
        body .tab-pane :is(.cost-panel, .prc-edit-section, .prc-monthly-models) {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            box-shadow: none;
        }
        body .tab-pane .cost-panel .cost-bar-section {
            background: transparent;
            border: 0;
            border-bottom: 1px solid var(--ed-border);
            border-radius: 0;
            box-shadow: none;
        }
        body .tab-pane .cost-panel .cost-detail-section {
            background: transparent;
            border: 0;
            border-radius: 0;
            box-shadow: none;
        }
        body .tab-pane .prc-info-bar:not(.prc-info-warn) {
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            color: var(--ed-ink-secondary);
        }
        body .tab-pane .prc-info-bar.prc-info-warn {
            background: var(--ed-warn-tint);
            border: 1px solid var(--ed-warn-border);
            border-radius: var(--ed-radius-sm);
            color: var(--ed-warn);
        }
        body .tab-pane .prc-monthly-calendar-link {
            color: var(--ed-accent);
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
        }
        body .tab-pane .prc-monthly-bar-wrap {
            height: 6px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-track);
            overflow: hidden;
        }
        body .tab-pane .prc-monthly-bar-fill {
            border-radius: var(--ed-radius-pill);
            background: var(--ed-accent);
            background-image: none;
        }
        body .tab-pane .cost-bar-track {
            height: 10px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-track);
            overflow: hidden;
        }
        body .tab-pane .cost-seg-input { background: var(--ed-chart-input); }
        body .tab-pane .cost-seg-output { background: var(--ed-chart-output); }
        body .tab-pane .cost-seg-cache { background: var(--ed-chart-cache); }
        body .tab-pane .cost-seg-think { background: var(--ed-chart-thinking); }
        body .tab-pane .cost-chip {
            color: var(--ed-ink);
            background: var(--ed-surface-well);
            border-color: var(--ed-border);
            border-radius: var(--ed-radius-sm);
            white-space: normal;
            overflow-wrap: anywhere;
        }
        body .tab-pane :is(.cost-bar-val, .cost-detail-total) {
            color: var(--ed-ink);
            background: transparent;
            border: 0;
        }
        body .tab-pane .cost-chip-total:not(.is-partial) {
            color: var(--ed-accent);
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
        }
        body .tab-pane .cost-chip-total.is-partial {
            color: var(--ed-warn);
            background: var(--ed-warn-tint);
            border-color: var(--ed-warn-border);
        }
        body .tab-pane :is(.cost-detail-row, .prc-edit-row) {
            background: transparent;
            border-color: var(--ed-border);
            border-radius: 0;
            box-shadow: none;
        }
        body .tab-pane .prc-btn {
            height: 32px;
            padding: 0 12px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-control-border);
            background: var(--ed-surface);
            color: var(--ed-ink);
            font-size: 12.5px;
            font-weight: 550;
            box-shadow: none;
        }
        body .tab-pane .prc-btn-primary {
            border-color: transparent;
            background: var(--ed-accent);
            color: var(--ed-accent-ink);
        }

        /* ═══ 9. Tab 5: Models & Tab 7: Profile Flattening ═══ */
        body .tab-pane .default-model-card {
            margin-bottom: 16px;
        }
        body .tab-pane :is(.model-quota-section, .model-info-section) {
            background: transparent;
            border: 0;
            border-top: 1px solid var(--ed-border);
            border-radius: 0;
            padding: 20px 0 0;
            margin: 20px 0 0;
            box-shadow: none;
        }
        body .tab-pane .model-info-image-section {
            margin-top: 24px;
            padding-top: 20px;
            border-top: 1px solid var(--ed-border);
        }
        body .tab-pane > :is(.model-quota-section, .model-info-section):first-child {
            border-top: 0;
            padding-top: 0;
            margin-top: 0;
        }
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

        /* ═══ 11. Tab 9: About Colophon (harmonizes with getAboutTabStyles) ═══ */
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
            color: var(--ed-danger);
        }
        body .tab-pane .about-info-box {
            border-left-width: 1px;
            box-shadow: none;
        }
        body[data-lang="both"] .tab-pane .about-card-desc {
            display: block;
            -webkit-line-clamp: unset;
            overflow: visible;
        }

        /* ═══ 13. Universal Focus, Hover & Disabled States ═══ */
        body :is(.panel-topbar, .tab-pane) :is(button, a, input, select, textarea, summary):focus-visible {
            outline: 2px solid var(--ed-accent);
            outline-offset: 2px;
            box-shadow: none;
        }
        body .panel-topbar :is(.tab-btn, .lang-btn):focus-visible { outline-offset: -3px; }
        body .tab-pane .num-spinner .threshold-input:focus-visible { outline: none; }
        body .tab-pane :is(.num-spinner, .ses-search-wrap):focus-within {
            border-color: var(--ed-accent);
            outline: 2px solid var(--ed-accent);
            outline-offset: 1px;
        }
        body .tab-pane .ses-search-input:focus-visible { outline: none; }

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
            padding: 9px 11px;
            border-radius: var(--ed-radius-md);
            border: 1px solid var(--ed-border-strong);
            background: var(--ed-surface-overlay);
            color: var(--ed-ink);
            box-shadow: var(--ed-shadow-popover);
            font-family: var(--ed-sans);
            font-size: 12px;
            line-height: 1.48;
            word-break: break-word;
            overflow-wrap: anywhere;
            user-select: text;
        }
        body .acm-rich-tip[hidden] {
            display: none;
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
            font-size: 12px;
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
            width: 20px;
            height: 20px;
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
            font-size: 11.5px;
            line-height: 1.5;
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
            outline: 2px solid var(--ed-accent);
            outline-offset: 2px;
        }
        body .rich-tip-disabled-wrap > button:disabled,
        body .rich-tip-disabled-wrap > [disabled] {
            pointer-events: none;
        }
        body [data-tip-body],
        body [data-tip-html-id] {
            scroll-margin: 12px;
        }
        body :is(.overview-telemetry-cell, .ctx-measure-badge, .ctx-cap-pill, .ctx-compaction-chip, .overview-watermark-pill, .turn-start-pill, .overview-turn-delta, .orch-cold-switch-pill, .quota-runway-pill, .native-hud-chip, .overview-precision-pill, .stg-status-pill, .stale-badge)[data-tip-body] {
            cursor: help;
        }

        body .tab-pane :is(.prc-btn, .ses-filter-btn, .cal-summary-btn, .cal-nav-btn, .preset-btn):disabled {
            opacity: 0.45;
            cursor: not-allowed;
        }

        @media (hover: hover) {

            body .lang-btn:not(.active):hover,
            body .tab-btn:not(.active):hover,
            body .tab-pane .cal-summary-btn:not(.active):hover {
                color: var(--ed-ink);
                background: var(--ed-surface-hover);
            }
            body :is(.panel-topbar .action-btn, .acct-popover-trigger, .tab-pane .action-btn, .tab-pane .prc-btn:not(.prc-btn-primary), .tab-pane .cal-nav-btn, .tab-pane .preset-btn:not(.is-active):not(.active), .tab-pane .copy-btn, .tab-pane .about-github-link, .tab-pane .privacy-btn:not(.active), .tab-pane .ses-act-btn:not(:disabled)):not(:disabled):hover {
                background: var(--ed-surface-hover);
                border-color: var(--ed-ink-muted);
                color: var(--ed-ink);
            }
            body .tab-pane .prc-btn-primary:not(:disabled):hover {
                background: var(--ed-accent-hover);
                color: var(--ed-accent-ink);
            }
            body .tab-pane :is(.overview-action, .profile-activity):hover {
                background: var(--ed-accent-tint);
                text-decoration: none;
            }
            body .tab-pane .overview-action:hover svg { transform: translateX(2px); }
            body .tab-pane .cal-clear-btn:not(:disabled):hover {
                background: var(--ed-danger-tint);
                border-color: var(--ed-danger);
                color: var(--ed-danger);
            }
            body .tab-pane :is(.num-spinner-btn, .ses-filter-btn:not(.is-active)):hover {
                background: var(--ed-surface-hover);
                color: var(--ed-ink);
            }
            body .tab-pane :is(.toggle-row, .collapsible > summary, .overview-details > summary, .profile-technical > summary, .model-quota-details > summary, .ses-row:not(.is-current), .act-card-row, .cost-detail-row, .prc-edit-row, .recent-calls-table tbody tr):hover {
                background: var(--ed-surface-hover);
            }
            body .tab-pane .ses-shortcut:not(.is-disabled):hover {
                border-color: var(--ed-accent-border);
                background: var(--ed-surface-hover);
            }
            body .tab-pane .cal-cell.has-data:hover {
                background: var(--ed-surface-hover);
                border-color: var(--ed-border-strong);
            }
            body .tab-pane .about-card:hover {
                border-color: var(--ed-accent-border);
                background: var(--ed-surface-hover);
                transform: none;
            }
            body .tab-pane .about-card:hover .about-card-arrow {
                color: var(--ed-accent);
                transform: translateX(2px);
            }
            body .tab-pane .prc-monthly-calendar-link:hover {
                background: var(--ed-accent-tint);
                border-color: var(--ed-accent-border);
            }
        
}

        /* ═══ 14. Responsive Layout Breakpoints (320px–1440px Zero Overflow) ═══ */
        body #tab-settings :is(.stg-card, #quotaNotifyInput) { scroll-margin-block-start: calc(var(--acm-topbar-h, 118px) + 12px); }
        body .stg-categories {
            display: grid;
            gap: 10px 16px;
            align-items: start;
        }
        body .stg-column { display: grid; gap: 10px; min-width: 0; }
        body .stg-column > .stg-group { margin: 0; padding: 0 16px; }
        body .stg-group[open] { padding-bottom: 16px; }
        body .stg-group > summary.stg-header {
            min-height: 48px;
            padding-block: 10px;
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
        body .stg-group-label { font-weight: 600; font-size: .9rem; }
        body .stg-group > summary:hover { color: var(--ed-accent); }
        body .stg-updates { margin-bottom: 14px; }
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
        body .ctx-breakdown-card.overview-details { padding: 0; background: transparent; border-inline: 0; border-radius: 0; }
        body .ctx-breakdown-card[open] .ctx-breakdown-head { margin-top: 8px; }
        @media (min-width: 900px) {

            body .stg-categories { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        
}

        @media (max-width: 720px) {

            body .profile-body-grid {
                grid-template-columns: minmax(0, 1fr);
            }
        
}

        @media (max-width: 680px) {

            body .overview-grid,
            body .tab-pane .telemetry-ledger-grid {
                grid-template-columns: minmax(0, 1fr);
            }
        
}

        @media (max-width: 640px) {

            body .panel-topbar { margin-bottom: 14px; }
            body .topbar-title {
                padding: 8px 0 6px;
                row-gap: 6px;
            }
            body .topbar-title-left { flex-basis: 100%; }
            body .tab-btn { padding: 7px 3px 8px; font-size: 11px; }
            body .tab-pane :is(.overview-header h2, .ed-pane-title, .about-hero-title, .profile-identity h2) {
                font-size: 1.3rem;
            }
            body .overview-reading strong,
            body .tab-pane .prc-monthly-grand-val:not(.is-unavailable) {
                font-size: 1.5rem;
            }
            body .overview-context,
            body .overview-quota,
            body .overview-connection,
            body .profile-identity,
            body .profile-ai,
            body .stg-card,
            body .spec-card,
            body .model-card {
                padding: 14px 14px;
            }
        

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
        body .tab-pane .quota-dual-row {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px 14px;
            margin: 8px 0 6px;
        }
        body .tab-pane .quota-dual-item {
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        body .tab-pane .quota-dual-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 6px;
            font-size: 12px;
        }
        body .tab-pane .quota-dual-label {
            color: var(--ed-ink-secondary);
            font-weight: 550;
        }
        body .tab-pane .quota-dual-pct {
            color: var(--ed-ink);
            font-weight: 650;
            white-space: nowrap;
        }
        body .tab-pane .quota-dual-item .overview-meter,
        body .tab-pane .quota-dual-item .quota-bar-wrap {
            margin: 3px 0 2px;
        }
        body .tab-pane .quota-dual-reset {
            font-size: 11.5px;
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
            color: var(--ed-warn);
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
            color: var(--ed-warn);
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

        

        @media (max-width: 480px) {

            body .tab-pane .quota-dual-row {
                grid-template-columns: minmax(0, 1fr);
                gap: 8px;
            }
        

            body .tab-bar, body[data-acm-surface="app-sidecar"] .tab-bar { grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 1px; }
            body .tab-bar .tab-btn, body[data-acm-surface="app-sidecar"] .tab-bar .tab-btn { padding: 7px 2px 8px; font-size: 10.5px; }
        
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
            flex-wrap: wrap;
            gap: 6px 10px;
            padding: 3px var(--ed-gutter) 5px;
            max-width: var(--ed-column);
            margin-inline: auto;
            width: 100%;
            box-sizing: border-box;
        }
        body .masthead-context-controls {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 8px;
            min-width: 0;
            flex: 1 1 220px;
        }
        body .conv-switcher-wrap {
            display: inline-flex;
            align-items: center;
            min-width: 0;
            flex: 1 1 180px;
            max-width: 340px;
        }
        body .conv-switcher-select {
            width: 100%;
            min-width: 0;
            height: 26px;
            padding: 0 24px 0 9px;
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
            appearance: none;
            background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 16 16' fill='none' stroke='%238C98A9' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 6l4 4 4-4'/%3E%3C/svg%3E");
            background-repeat: no-repeat;
            background-position: right 7px center;
        }
        body :is(.conv-switcher-select, .lock-main-btn, .native-hud-toggle):focus-visible {
            outline: 2px solid var(--ed-accent);
            outline-offset: 1px;
        }
        body .lock-main-btn {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            height: 26px;
            padding: 0 10px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border-strong);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            font-family: inherit;
            font-size: 11.5px;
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
        body .masthead-context-badges {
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
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            color: var(--ed-ink-muted);
            font-size: 11px;
            font-weight: 550;
            white-space: nowrap;
        }
        body .surface-badge[data-surface="app-sidecar"] {
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
            color: var(--ed-accent);
        }
        body .stale-badge {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            height: 22px;
            padding: 0 8px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-warn-tint);
            border: 1px solid var(--ed-warn-border);
            color: var(--ed-warn);
            font-size: 11px;
            font-weight: 600;
            white-space: nowrap;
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
            padding: 13px 14px;
            border-radius: var(--ed-radius-md);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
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
        body .ctx-breakdown-title-wrap {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 8px;
            min-width: 0;
        }
        body .ctx-breakdown-title-wrap h4 {
            margin: 0;
            font-size: 0.8125rem;
            font-weight: 650;
            color: var(--ed-ink);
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
        body .ctx-viz-toggle {
            display: inline-flex;
            align-items: center;
            padding: 2px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface);
            gap: 2px;
        }
        body .ctx-viz-btn {
            border: 0;
            background: transparent;
            color: var(--ed-ink-muted);
            font-family: inherit;
            font-size: 11px;
            font-weight: 550;
            padding: 3px 8px;
            border-radius: calc(var(--ed-radius-sm) - 2px);
            cursor: pointer;
            white-space: nowrap;
        }
        body .ctx-viz-btn.is-active {
            background: var(--ed-accent-tint);
            color: var(--ed-accent);
            font-weight: 650;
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
            color: var(--ed-good);
            font-size: 11.5px;
        }
        body .ctx-compaction-range {
            color: var(--ed-ink-secondary);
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
            gap: 1px;
        }
        body .ctx-seg-slice {
            display: block;
            height: 100%;
            min-width: 2px;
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
        body .ctx-breakdown-card[data-highlight-cat] .ctx-dot,
        body .ctx-breakdown-card[data-highlight-cat] .ctx-legend-item {
            opacity: 0.28;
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
            color: var(--ed-good);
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
            color: var(--ed-good);
        }
        body .weekly-pace-badge.is-risk {
            background: var(--ed-warn-tint);
            border-color: var(--ed-warn-border);
            color: var(--ed-warn);
        }
        body .weekly-pace-badge.is-exhausted {
            background: var(--ed-danger-tint);
            border-color: var(--ed-danger-border);
            color: var(--ed-danger);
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
            color: var(--ed-warn);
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
            margin: -10px auto 14px;
            padding-inline: var(--ed-gutter);
            box-sizing: border-box;
        }
        body .native-hud-host[hidden] {
            display: none;
        }
        body .native-hud-bar {
            position: relative;
            border-radius: var(--ed-radius-md);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface);
            color: var(--ed-ink);
            min-width: 0;
            overflow: hidden;
        }
        body .native-hud-strip {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 6px 10px;
            padding: 6px 10px;
            min-width: 0;
        }
        body .native-hud-metrics {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px 10px;
            min-width: 0;
            flex: 1 1 220px;
        }
        body .native-hud-chip {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            min-width: 0;
            padding: 2px 7px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            font-size: 11.5px;
            line-height: 1.35;
            white-space: nowrap;
        }
        body .native-hud-chip-label {
            color: var(--ed-ink-muted);
            font-size: 10.5px;
            font-weight: 500;
        }
        body .native-hud-chip-val {
            color: var(--ed-ink);
            font-weight: 650;
        }
        body .native-hud-chip.is-good .native-hud-chip-val { color: var(--ed-good); }
        body .native-hud-chip.is-warn {
            border-color: var(--ed-warn-border);
            background: var(--ed-warn-tint);
        }
        body .native-hud-chip.is-warn .native-hud-chip-val { color: var(--ed-warn); }
        body .native-hud-chip.is-danger {
            border-color: var(--ed-danger-border);
            background: var(--ed-danger-tint);
        }
        body .native-hud-chip.is-danger .native-hud-chip-val { color: var(--ed-danger); }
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
            stroke: var(--ed-accent);
            stroke-width: 2.4;
            stroke-linecap: round;
            transition: stroke-dashoffset var(--ed-dur-med) var(--ed-ease);
        }
        body .native-hud-chip.is-warn .native-hud-ring-fill { stroke: var(--ed-warn-fill); }
        body .native-hud-chip.is-danger .native-hud-ring-fill { stroke: var(--ed-danger-fill); }
        body .native-hud-chip.is-good .native-hud-ring-fill { stroke: var(--ed-good-fill); }
        body .native-hud-toggle {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            height: 24px;
            padding: 0 8px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-control-border);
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
            font-size: 11.5px;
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
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr));
            gap: 6px 8px;
        }
        body .native-hud-card {
            display: flex;
            flex-direction: column;
            gap: 2px;
            padding: 6px 8px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface);
            min-width: 0;
        }
        body .native-hud-card-label {
            font-size: 10.5px;
            color: var(--ed-ink-muted);
            font-weight: 500;
        }
        body .native-hud-card-val {
            font-size: 12px;
            font-weight: 600;
            color: var(--ed-ink);
            overflow-wrap: anywhere;
        }
        body .native-hud-card-sub {
            font-size: 10.5px;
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
            color: var(--ed-good);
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
            color: var(--ed-danger);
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
            color: var(--ed-danger);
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
            width: 15px;
            height: 15px;
            margin-inline-start: 4px;
            border-radius: 50%;
            border: 1px solid var(--ed-border-strong);
            background: var(--ed-surface);
            color: var(--ed-ink-muted);
            font-family: inherit;
            font-size: 10px;
            font-weight: 700;
            line-height: 1;
            cursor: help;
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
            color: var(--ed-good);
        }
        body :is(.stg-status-pill.is-inactive, .stg-diagnostic-hint.is-warn, .ctx-measure-badge.is-compacted, .ctx-measure-badge.is-rewind, .overview-watermark-pill.is-tier-exceeded, .turn-start-pill.is-partial, .quota-runway-pill.is-risk, .swarm-role-badge.is-worker, .swarm-phase-badge.is-warn, .cache-ttl-badge.is-cooling) {
            background: var(--ed-warn-tint);
            border-color: var(--ed-warn-border);
            color: var(--ed-warn);
        }
        body :is(.stg-status-pill.is-update, .lock-main-btn.is-locked, .swarm-role-badge.is-root) {
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
            color: var(--ed-accent);
        }
        body :is(.stg-status-pill.is-error, .stg-diagnostic-hint.is-error, .quota-runway-pill.is-exhausted, .cache-ttl-badge.is-cold) {
            background: var(--ed-danger-tint);
            border-color: var(--ed-danger-border);
            color: var(--ed-danger);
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
        body :is(.stg-btn-primary, .about-action-btn.is-primary) {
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
        body :is(.stg-btn-primary, .about-action-btn.is-primary) :is(.bi-sep, .bi-zh) {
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
            [data-acm-theme="hc"], [data-acm-theme="hc-light"])
            :is(.native-hud-bar, .native-hud-chip, .low-quota-banner, .stg-status-pill, .stg-diagnostic-hint, .stg-cdp-launcher-box, .stg-cdp-launcher-badge, .stg-updates, .jargon-tip, .acm-rich-tip, .ctx-selected-drawer) {
            border-color: var(--ed-border);
        }

        /* 320px AUX_PANE Narrow Responsive Guards */
        @media (max-width: 520px) {

            body .masthead-context-bar {
                padding: 4px var(--ed-gutter, 12px) 6px;
                gap: 6px;
            }
            body .native-hud-host {
                padding-inline: var(--ed-gutter, 12px);
            }
            body .native-hud-strip {
                padding: 6px 8px;
                gap: 5px 6px;
            }
            body .native-hud-toggle {
                width: 100%;
                justify-content: center;
            }
            body .conv-switcher-wrap {
                max-width: 100%;
                flex-basis: 100%;
            }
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
        body .swarm-partial-badge, body .swarm-partial-note { font-size: 11px; color: var(--ed-warn); margin: 0; }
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
        body .swarm-member-main, body .swarm-member-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px; min-width: 0; }
        body .swarm-member-meta { grid-column: 1 / -1; font-size: 11px; color: var(--ed-ink-muted); }
        body :is(.swarm-member-row, .swarm-tree-node).is-inspected .swarm-member-meta { color: var(--ed-ink-secondary); }
        body .swarm-member-name { font-weight: 600; font-size: 12px; min-width: 0; max-width: 100%; overflow-wrap: anywhere; word-break: break-word; }
        body .swarm-member-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; }
        body .swarm-member-pct { font-weight: 650; color: var(--ed-ink); }
        body .swarm-member-pct.is-good { color: var(--ed-good); }
        body .swarm-member-pct.is-warn { color: var(--ed-warn); }
        body .swarm-member-pct.is-danger { color: var(--ed-danger); }
        body .swarm-inspect-btn { height: 24px; padding: 0 8px; font-size: 11px; }
        body .ov-basis-row, body .overview-quota-top, body .ov-quota-controls { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
        body .ov-basis-row { margin-top: 8px; }
        body .ov-seg-switch { display: inline-flex; align-items: center; padding: 2px; border-radius: var(--ed-radius-sm); border: 1px solid var(--ed-border); background: var(--ed-surface-well); gap: 2px; max-width: 100%; flex-wrap: wrap; }
        body .ov-seg-btn { appearance: none; border: none; background: transparent; color: var(--ed-ink-muted); font: inherit; font-size: 10.5px; font-weight: 550; padding: 2px 6px; border-radius: var(--ed-radius-xs); cursor: pointer; }
        body .ov-seg-btn.is-active { background: var(--ed-surface); color: var(--ed-ink); box-shadow: 0 1px 2px rgba(0,0,0,0.08); }
        body .ctx-budget-warning-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 8px; margin: 10px 0 6px; padding: 7px 10px; border-radius: var(--ed-radius-sm); border: 1px solid var(--ed-warn-border); background: var(--ed-warn-tint); color: var(--ed-warn); font-size: 11.5px; font-weight: 550; }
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

            body .tab-btn, body .topbar-util-btn, body .panel-topbar .action-btn, body .swarm-inspect-btn, body .ov-seg-btn { min-height: 38px; min-width: 38px; }
        
}
        
        @media (max-width: 360px) {

            body .tab-bar .tab-btn, body[data-acm-surface="app-sidecar"] .tab-bar .tab-btn { font-size: 9.5px; line-height: 1.15; padding: 5px 1px 6px; white-space: normal; text-align: center; }
            body .tab-bar .tab-btn .tab-label, body[data-acm-surface="app-sidecar"] .tab-bar .tab-btn .tab-label { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
            body .swarm-member-row, body .swarm-tree-node { grid-template-columns: minmax(0, 1fr); }
        
}
        body .app-onboarding-banner { display: flex; flex-direction: column; gap: 8px; margin: 0 0 14px; padding: 14px 16px; border-radius: var(--ed-radius-md); border: 1px solid var(--ed-accent-border); background: var(--ed-accent-tint); color: var(--ed-ink); }
        body .app-onboarding-banner[hidden] { display: none; }
        body .app-onboarding-head { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
        body .app-onboarding-badge { display: inline-flex; align-items: center; align-self: flex-start; gap: 5px; padding: 2px 8px; border-radius: var(--ed-radius-pill); border: 1px solid var(--ed-accent-border); background: var(--ed-surface); color: var(--ed-accent); font-size: 11px; font-weight: 600; }
        body .app-onboarding-badge svg { width: 12px; height: 12px; flex-shrink: 0; }
        body .app-onboarding-title { margin: 0; font-size: 0.9375rem; font-weight: 600; color: var(--ed-ink); line-height: 1.35; }
        body .app-onboarding-body { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--ed-ink-secondary); }
        body .app-onboarding-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        body .app-onboarding-actions .action-btn { height: auto; min-height: 30px; padding: 5px 11px; white-space: normal; max-width: 100%; }
        body .app-onboarding-dismiss-btn { color: var(--ed-ink-secondary); background: transparent; }
        body .stg-card.is-target-highlight { border-color: var(--ed-accent); box-shadow: 0 0 0 2px var(--ed-accent-tint); }
        body .stg-globalrules-actions { margin: 8px 0 10px; }
        body .stg-globalrules-editor { display: block; width: 100%; min-height: 168px; max-height: 460px; resize: vertical; box-sizing: border-box; padding: 10px 12px; margin-bottom: 10px; border: 1px solid var(--ed-control-border); border-radius: var(--ed-radius-sm); background: var(--ed-input-bg); color: var(--ed-ink); font-family: var(--ed-mono); font-size: 12px; line-height: 1.55; tab-size: 2; }
        body .stg-globalrules-editor::placeholder { color: var(--ed-ink-muted); opacity: 1; }
        body .stg-globalrules-editor:focus-visible { outline: 2px solid var(--ed-accent); outline-offset: 1px; border-color: var(--ed-accent); }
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
        body .quota-cli-status.is-good { color: var(--ed-good); }
        body .quota-cli-status.is-warn { color: var(--ed-warn); }
        body .quota-cap-bar-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 6px; margin-top: 3px; font-size: 11px; color: var(--ed-ink-secondary); min-width: 0; }
        body .quota-cap-badges { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; max-width: 100%; }
        body .quota-cap-prov-pill, body .quota-cap-delta-badge { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: var(--ed-radius-pill); border: 1px solid var(--ed-border); background: var(--ed-surface-well); font-size: 10.5px; font-weight: 600; line-height: 1.35; max-width: 100%; overflow-wrap: anywhere; }
        body .quota-cap-prov-pill.is-good, body .quota-cap-delta-badge.is-good { color: var(--ed-good); border-color: var(--ed-good-border); background: var(--ed-good-tint); }
        body .quota-cap-prov-pill.is-warn, body .quota-cap-delta-badge.is-warn { color: var(--ed-warn); border-color: var(--ed-warn-border); background: var(--ed-warn-tint); }
        body .quota-cap-prov-pill.is-accent { color: var(--ed-accent); border-color: var(--ed-accent-border); background: var(--ed-accent-tint); }
        body .quota-cap-delta-badge.is-danger { color: var(--ed-danger); border-color: var(--ed-danger-border); background: var(--ed-danger-tint); }
        body .quota-cap-pin-btn { height: auto; min-height: 20px; padding: 1px 6px; font-size: 10.5px; border-radius: var(--ed-radius-pill); }
        body .quota-cap-pin-btn.is-pinned { border-color: var(--ed-accent-border); background: var(--ed-accent-tint); color: var(--ed-accent); }
        body .quota-cap-subnote, body .quota-cap-mix-note, body .quota-cap-disclaimer, body .quota-cycle-empty { margin: 4px 0 0; font-size: 11px; color: var(--ed-ink-muted); line-height: 1.4; overflow-wrap: anywhere; }
        body .quota-cap-mix-note { color: var(--ed-warn); }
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
        body .native-hud-quota-track { position: relative; display: inline-block; width: 28px; height: 4px; margin-inline-start: 5px; vertical-align: middle; border-radius: var(--ed-radius-pill); background: var(--ed-surface-well); overflow: hidden; }
        body .native-hud-quota-fill { display: block; height: 100%; border-radius: var(--ed-radius-pill); background: currentColor; }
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
            outline: 2px solid var(--ed-accent);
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
        body :is(.is-selected, .is-active, .is-current, [aria-selected="true"], tr:hover, .tm-tile:hover, .tm-tile:focus-visible) .hanko-alert {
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
            outline: 2px solid var(--ed-accent);
            outline-offset: 2px;
        }

        /* D09 SVG Pattern Contrast Rules: 0% same-hue wash on active/selected/hover grounds & opacity: 1 */
        body :is(.tm-tile, .tm-dim, .wf-cell, .ctx-compact-tile) {
            opacity: 1 !important;
        }
        body :is(.tm-tile, .wf-cell, .ctx-compact-tile):is(:hover, :focus-visible, .is-selected, [aria-pressed="true"]) {
            background: var(--ed-surface-active);
            outline: 2px solid var(--ed-ink);
            outline-offset: -2px;
        }
        body :is(.tm-tile, .wf-cell, .ctx-compact-tile):is(:hover, :focus-visible, .is-selected, [aria-pressed="true"]) .acm-pat-wash-bg,
        body .acm-pat-active-no-wash .acm-pat-wash-bg {
            fill-opacity: 0 !important;
        }

        /* SVG Chart Discipline: bar width <= 30px, >= 1px post-stroke gap, 0.15 area wash, >= 9px axis @ 360px */
        body .acm-svg-bar {
            max-width: 30px;
        }
        body .acm-svg-area-wash {
            fill-opacity: 0.15;
        }
        body .acm-svg-axis-label {
            font-size: 10px;
            fill: var(--ed-ink-muted);
            font-variant-numeric: tabular-nums;
        }
        @media (max-width: 640px) {
            body .acm-svg-axis-label {
                font-size: 9.5px;
            }
        }

        /* Persistent Non-Modal Drawer (#acmPersistentDrawerRoot) */
        body .acm-persistent-drawer {
            position: fixed;
            top: 0;
            right: 0;
            bottom: 0;
            width: min(520px, 100vw);
            z-index: 860;
            display: flex;
            flex-direction: column;
            background: var(--ed-surface);
            color: var(--ed-ink);
            border-left: 1px solid var(--ed-control-border);
            box-shadow: var(--ed-shadow-pop);
            overflow: hidden;
        }
        body .acm-persistent-drawer[hidden] {
            display: none !important;
        }
        body .acm-drawer-header {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
            padding: 12px 16px;
            border-bottom: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            flex-shrink: 0;
        }
        body .acm-drawer-title-wrap {
            min-width: 0;
            flex: 1;
        }
        body .acm-drawer-title {
            margin: 0;
            font-size: 13.5px;
            font-weight: 650;
            color: var(--ed-ink);
            overflow-wrap: anywhere;
        }
        body .acm-drawer-subtitle {
            margin: 2px 0 0;
            font-size: 11.5px;
            color: var(--ed-ink-muted);
        }
        body .acm-drawer-close-btn {
            appearance: none;
            min-width: 28px;
            min-height: 28px;
            padding: 0 8px;
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
            color: var(--ed-ink);
            font-size: 12px;
            cursor: pointer;
            flex-shrink: 0;
        }
        body .acm-drawer-body {
            flex: 1;
            min-height: 0;
            overflow-y: auto;
            overscroll-behavior: contain;
            padding: 14px 16px 20px;
        }
        @media (max-width: 480px) {
            body .acm-persistent-drawer {
                top: auto;
                left: 0;
                right: 0;
                bottom: 0;
                width: 100%;
                height: 54vh;
                max-height: 54vh;
                border-left: 0;
                border-top: 1px solid var(--ed-control-border);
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

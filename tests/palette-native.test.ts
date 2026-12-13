import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import {
    buildContextAnatomyBarSvg, buildPrimaryQuotaBarSvg, buildStatusBarHoverSvgs, StatusBarManager,
} from '../src/statusbar';
import { palettePresets, type PaletteOverrides, type PaletteView } from '../src/core/palette-profile';
import {
    contrastRatio, paletteCss, resolveThemePalette, resolveThemeTokenPalette,
} from '../src/core/palette-resolver';
import type { ModelConfig, UserQuotaSummary } from '../src/models';
import type { ContextUsage } from '../src/tracker';
import { buildNativeHudHtml } from '../src/webview-document';
import { getEditorialStyles } from '../src/webview-editorial-styles';
import { getStyles } from '../src/webview-styles';

const now = Date.parse('2026-01-01T00:00:00Z');
const model = 'MODEL_PLACEHOLDER_M535';
function usage(pct = 25): ContextUsage {
    return {
        cascadeId: 'fixture-cascade', model, modelDisplayName: 'Gemini', title: 'Fixture',
        contextUsed: pct * 1000, contextLimit: 100000, usagePercent: pct, stepCount: 4,
        lastModelUsage: null, isEstimated: false, totalOutputTokens: 0, totalToolCallOutputTokens: 0,
        checkpointModel: '', hasGaps: false, compressionDetected: false, checkpointCompressionDrop: 0,
        imageGenStepCount: 0, estimatedDeltaSinceCheckpoint: 0, lastModifiedTime: new Date(now).toISOString(),
        status: 'IDLE', createdTime: '', lastUserInputTime: '', lastUserInputStepIndex: 0,
        repositoryName: '', gitOriginUrl: '', branchName: '', gitRootUri: '',
    };
}

function quota(short = 75, week = 60) {
    const bucket = (window: string, pct: number, hours: number) => {
        const resetAt = now + hours * 3600000;
        return { bucketId: 'gemini-' + window, displayName: window, window,
            remainingFraction: pct / 100, resetAt, resetTime: new Date(resetAt).toISOString() };
    };
    const fiveHour = bucket('5h', short, 2);
    const weekly = bucket('weekly', week, 84);
    const quotaSummary: UserQuotaSummary = {
        groups: [{ pool: 'gemini', displayName: 'Gemini', fiveHour, weekly, buckets: [fiveHour, weekly] }],
    };
    const modelConfigs: ModelConfig[] = [{
        model, label: 'Gemini', quotaInfo: fiveHour, supportsImages: true, isRecommended: true,
        allowedTiers: [], mimeTypeCount: 0, supportedMimeTypes: [],
    }];
    return { modelConfigs, quotaSummary };
}

const preset = (slug: string): PaletteView => ({ base: slug, activeId: slug, rev: 1, light: {}, dark: {} });
const edit = (light: PaletteOverrides, dark: PaletteOverrides): PaletteView =>
    ({ ...preset('neon'), rev: 2, activeId: 'u-87654321', light, dark });
const custom = edit(
    { meter: '#004580', ring: '#643684', highlight: '#005640', short: '#813940', week: '#005537' },
    { meter: '#ADC7FF', ring: '#EEADFF', highlight: '#ACFFF5', short: '#FFD2A8', week: '#CDFFAA' },
);
const flat = Object.fromEntries(['bg', 'paper', 'pane', 'soft', 'track', 'meter', 'ring', 'highlight',
    'short', 'week', 'ink', 'muted', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6'].map(key => [key, '#777777']));
const extreme = edit(flat, flat);
const views = [...palettePresets.map(p => preset(p.id)), custom, extreme];
const themes = ['light', 'dark', 'paper', 'ink'] as const;
const context = { usedTokens: 25, limitTokens: 100, width: 102 };
const windows = { primary: { remainingPct: 75, elapsedPct: 10 }, secondary: { remainingPct: 60, elapsedPct: 20 }, width: 102 };
const partitions = { chat: 1, skills: 1, rules: 1, tool_results: 1, tool_calls: 1, system: 1, thinking: 1 };

function managerFixture() {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const create = vi.spyOn(vscode.window, 'createStatusBarItem');
    const manager = new StatusBarManager();
    const item = create.mock.results[0].value as vscode.StatusBarItem;
    const { modelConfigs, quotaSummary } = quota();
    manager.setLanguagePreferenceOverride('en');
    manager.setModelConfigs(modelConfigs);
    manager.setQuotaSummary(quotaSummary);
    const hover = () => {
        const markdown = (item.tooltip as vscode.MarkdownString).value;
        expect(markdown.length).toBeLessThanOrEqual(3500);
        expect(markdown.split('\n').length).toBeLessThanOrEqual(20);
        expect(markdown).not.toContain(custom.activeId);
        return Array.from(markdown.matchAll(/data:image\/svg\+xml;base64,([\w+/=]+)/g),
            m => Buffer.from(m[1], 'base64').toString('utf8'));
    };
    return { manager, item, hover };
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('VS Code status bar and Markdown hover', () => {
    it('starts with light Pop graphics even on dark hosts, without forcing text onto unknown backgrounds', () => {
        const { manager, item, hover } = managerFixture();
        try {
            manager.setThemePreferences({ hostThemeKind: 'dark' });
            manager.update(usage());
            expect(manager.getResolvedTheme()).toMatchObject({ theme: 'light', colors: { bg: '#FFFFFF', meter: '#0090B5' } });
            expect(hover()[0]).toContain('#0090B5');
            expect(item.color).toBeUndefined();
            manager.setThemePreferences({ hostThemeKind: 'dark', themeMode: 'auto' });
            expect(manager.getResolvedTheme()).toMatchObject({ theme: 'dark', colors: { meter: '#3CD4FC' } });
            manager.setThemePreferences({ hostThemeKind: 'hc-dark' });
            expect(manager.getResolvedTheme().theme).toBe('hc-dark');
            expect(manager.getResolvedTheme().colors).toBeUndefined();
        } finally { manager.dispose(); }
    });

    it('projects every preset into the native item and hover without recoloring the host background', () => {
        expect(palettePresets).toHaveLength(36);
        const { manager, item, hover } = managerFixture();
        try {
            manager.update(usage());
            for (const view of views) {
                for (const theme of themes) {
                    const dark = theme === 'dark' || theme === 'ink';
                    const ground = dark ? '#000000' : '#FFFFFF';
                    manager.setStatusBarSurface(ground);
                    for (const pattern of [false, true]) {
                        const label = [view.activeId, theme, pattern].join('/');
                        const c = resolveThemePalette(view, theme, pattern);
                        manager.setThemePreferences({
                            paletteView: view, themeMode: 'auto', hostThemeKind: dark ? 'dark' : 'light',
                            autoThemePair: theme === 'paper' || theme === 'ink' ? 'paper-ink' : 'light-dark',
                            a11yPatternOverlay: pattern,
                        });
                        expect(manager.getResolvedTheme().theme, label).toBe(theme);
                        expect(item.backgroundColor, label).toBeUndefined();
                        const readable = view.activeId !== 'neon' && contrastRatio(c.highlight, ground) >= 4.5;
                        expect(item.color, label).toBe(readable ? c.highlight : undefined);
                        const [anatomy, quotaChart] = hover();
                        // B35 uses the textured series for the default print hover.
                        const print = view.activeId === 'neon' && (theme === 'paper' || theme === 'ink')
                            ? resolveThemeTokenPalette(theme, pattern) : null;
                        expect(anatomy, label).toContain(`fill="${print?.c1 ?? c.meter}"`);
                        expect(quotaChart, label).toContain(`fill="${print?.c5 ?? c.short}"`);
                        expect(quotaChart, label).toContain(`fill="${print?.c2 ?? c.week}"`);
                        expect(anatomy + quotaChart).not.toMatch(/var\(|<script|u-87654321/);
                    }
                }
            }
        } finally { manager.dispose(); }
    });

    it('keeps unsupported grounds, HC, warning backgrounds and disconnected text under host control', () => {
        const { manager, item, hover } = managerFixture();
        try {
            const prefs = { themeMode: 'light', paletteView: custom };
            manager.setThemePreferences(prefs);
            manager.setStatusBarSurface('#FFFFFF');
            expect(item.color).toBeUndefined();
            manager.update(usage());
            expect(item.color).toBe('#005640');
            for (const value of ['#005640', '#ffffff80', '#fff', 'var(--host)', null]) {
                manager.setStatusBarSurface(value);
                expect(item.color).toBeUndefined();
                expect(item.backgroundColor).toBeUndefined();
            }
            manager.setStatusBarSurface('#FFFFFF');
            for (const [pct, token, icon] of [[65, 'warning', 'info'], [85, 'error', 'warning'], [100, 'error', 'zap']] as const) {
                manager.update(usage(pct));
                expect(item.color).toBeUndefined();
                expect(item.backgroundColor?.id).toBe(`statusBarItem.${token}Background`);
                expect(item.text).toContain('$(' + icon + ')');
            }
            manager.update(usage());
            expect(item.backgroundColor).toBeUndefined();
            for (const kind of ['hc-dark', 'hc-light'] as const) {
                manager.setThemePreferences({ ...prefs, hostThemeKind: kind });
                expect(manager.getResolvedTheme().theme).toBe(kind);
                expect(item.color).toBeUndefined();
                const charts = hover();
                manager.setThemePreferences({ hostThemeKind: kind });
                expect(hover()).toEqual(charts);
            }
            manager.setThemePreferences(prefs);
            expect(item.color).toBe('#005640');
            manager.showDisconnected('fixture');
            expect(item.color).toBeUndefined();
            expect(hover()).toEqual([]);
        } finally { manager.dispose(); }
    });
});

describe('IDE SVG controls', () => {
    it('retains readable partition colors and literal, bounded SVG data across the theme matrix', () => {
        for (const paletteView of views) {
            for (const theme of [...themes, 'hc-light', 'hc-dark'] as const) {
                for (const pattern of [false, true]) {
                    const options = { paletteView, explicitTheme: theme, a11yPatternOverlay: pattern };
                    const input = { ...context, partitions, usedTokens: 70 };
                    const tokens = resolveThemeTokenPalette(theme, pattern, paletteView);
                    const { svgXml } = buildContextAnatomyBarSvg(input, options);
                    for (const color of [tokens.c1, tokens.c2, tokens.c3, tokens.c4, tokens.c5, tokens.c6, tokens.c7]) {
                        expect(svgXml).toContain('="' + color + '"');
                    }
                    expect(svgXml.includes('fill="url(#b)"')).toBe(pattern || theme === 'paper' || theme === 'ink');
                    const bundle = buildStatusBarHoverSvgs(input, windows, options);
                    const charts = [bundle.context, bundle.quota];
                    expect(charts.map(row => row.rawBase64).join('').length).toBeLessThanOrEqual(2400);
                    expect(charts.map(row => row.dataUri).join('').length).toBeLessThanOrEqual(3200);
                    for (const chart of charts) {
                        expect(Buffer.from(chart.dataUri.split(',')[1], 'base64').toString()).toBe(chart.svgXml);
                        expect(chart.svgXml).not.toMatch(/var\(|currentColor|<script|href=|u-87654321/i);
                    }
                    if (theme.startsWith('hc-') || paletteView.activeId === 'pop') {
                        const fallback = buildStatusBarHoverSvgs(input, windows, { ...options, paletteView: undefined });
                        expect(charts.map(row => row.dataUri)).toEqual([fallback.context.dataUri, fallback.quota.dataUri]);
                    }
                }
            }
        }
    });

    it('uses independent 5h and 7d fills, mirrors the ticks, and never inverts consumption alerts', () => {
        for (const paletteView of [custom, extreme]) {
            for (const theme of themes) {
                for (const pattern of [false, true]) {
                    const options = { paletteView, explicitTheme: theme, a11yPatternOverlay: pattern };
                    const c = resolveThemePalette(paletteView, theme, pattern);
                    for (const directionMode of ['remaining', 'used'] as const) {
                        const used = directionMode === 'used';
                        const { svgXml } = buildPrimaryQuotaBarSvg({ ...windows, directionMode }, options);
                        expect(svgXml).toContain(`M1 1h${used ? 25 : 75}v4H1z" fill="${c.short}"`);
                        expect(svgXml).toContain(`M1 11h${used ? 40 : 60}v4H1z" fill="${c.week}"`);
                        expect(svgXml).toContain(used ? 'M11 0v6M21 10v6' : 'M91 0v6M81 10v6');
                        for (const color of [c.meter, c.short, c.week, c.warning, c.critical]) {
                            expect(contrastRatio(color, c.track)).toBeGreaterThanOrEqual(3);
                        }
                        const alerts = buildPrimaryQuotaBarSvg({
                            primary: { remainingPct: 35 }, secondary: { remainingPct: 15 }, width: 102, directionMode,
                        }, options).svgXml;
                        expect(alerts).toContain(`M1 1h${used ? 65 : 35}v4H1z" fill="${pattern ? 'url(#w)' : c.warning}"`);
                        expect(alerts).toContain(`M1 11h${used ? 85 : 15}v4H1z" fill="${pattern ? 'url(#x)' : c.critical}"`);
                        expect(alerts).toContain(`fill="${c.warning}"`);
                        expect(alerts).toContain(`fill="${c.critical}"`);
                        const missing = buildPrimaryQuotaBarSvg({
                            primary: { remainingPct: null }, secondary: { remainingPct: 0 }, width: 102, directionMode,
                        }, options).svgXml;
                        expect(missing).toContain(`M48 3h6" stroke="${c.ink}"`);
                        expect(missing).not.toContain('M48 13h6');
                    }
                }
            }
        }
    });

    it('keeps ring-only edits out of the meter and quota bars, and rejects malformed CSS colors', () => {
        for (const updates of [{ inner: '#542483' }, { ring: '#542483' }, { outer: '#542483' }, { meter: 'url(x)' }]) {
            const edited = edit(updates, {});
            for (const theme of themes) {
                const opts = { explicitTheme: theme, paletteView: preset(updates.meter ? 'pop' : 'neon') };
                const a = buildStatusBarHoverSvgs(context, windows, opts);
                const b = buildStatusBarHoverSvgs(context, windows, { ...opts, paletteView: edited });
                expect(b.context.svgXml).toBe(a.context.svgXml);
                expect(b.quota.svgXml).toBe(a.quota.svgXml);
            }
        }
    });

    it('preserves the textured Neon print hover when the only edit is to a ring', () => {
        const changed: string[] = [];
        for (const theme of ['paper', 'ink'] as const) {
            const options = { explicitTheme: theme, a11yPatternOverlay: true, paletteView: preset('neon') };
            const prior = buildStatusBarHoverSvgs(context, windows, options);
            for (const role of ['ring', 'inner', 'outer'] as const) {
                const view = edit({ [role]: '#532280' }, { [role]: '#F1D4FF' });
                const after = buildStatusBarHoverSvgs(context, windows, { ...options, paletteView: view });
                for (const chart of ['context', 'quota'] as const) {
                    if (prior[chart].svgXml !== after[chart].svgXml) { changed.push([theme, role, chart].join('/')); }
                }
            }
        }
        expect(changed).toEqual([]);
    });
});

// Inspect the emitted data-acm-theme rules and their ordered, optional
// texture overrides. This fixture exercises CSS generation, not browser layout.
function themeVars(css: string, theme: string, pattern: boolean) {
    const vars: Record<string, string> = {};
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!selector.includes(`[data-acm-theme="${theme}"]`)) { continue; }
        if (!pattern && selector.includes('[data-a11y-pattern=')) { continue; }
        for (const [, key, value] of body.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)) {
            vars[key] = value;
        }
    }
    return vars;
}

describe('Shared App / IDE native HUD', () => {
    const css = getEditorialStyles();

    it('keeps B35 fixed print fills on HUD when a composer-only role changes', () => {
        for (const theme of ['paper', 'ink'] as const) {
            const prior = resolveThemeTokenPalette(theme, false);
            const original = themeVars(css, theme, true);
            for (const role of ['inner', 'outer'] as const) {
                const view = edit({ [role]: '#532280' }, { [role]: '#F1D4FF' });
                const applied = { ...original, ...themeVars(paletteCss(view), theme, true) };
                expect(applied).toMatchObject({
                    'ed-ring': prior.c1, 'ed-meter': prior.c1, 'ed-short': prior.c5, 'ed-week': prior.c2,
                    ['ed-' + role]: theme === 'paper' ? '#532280' : '#F1D4FF',
                });
            }
        }
    });

    it('connects normal, muted, alert and quota selectors to the generated display values on every ground', () => {
        expect(css).toMatch(/\.native-hud-ring-fill\s*\{[^}]*stroke:\s*var\(--ed-ring\)/);
        expect(css).toMatch(/\.native-hud-ring-track\s*\{[^}]*stroke:\s*var\(--ed-track\)/);
        expect(css).toMatch(/\.native-hud-chip\.is-muted \.native-hud-chip-val\s*\{\s*color: var\(--ed-ink-muted\)/);
        expect(css).toMatch(/\.native-hud-quota-fill\s*\{[^}]*background: var\(--quota-color, var\(--ed-short\)\)/);
        const shell = getStyles();
        expect(shell).toMatch(/data-quota-horizon="7d"[^{}]*\{\s*--quota-color: var\(--ed-week\)/);
        expect(shell).toMatch(/data-quota-horizon="5h"[^{}]*\{\s*--quota-color: var\(--ed-short\)/);
        for (const tone of ['warn', 'danger']) {
            expect(css).toContain(`--ed-${tone}-fill: var(--ed-${tone});`);
            expect(css).toContain(`.is-${tone} .native-hud-ring-fill { stroke: var(--ed-${tone}-fill);`);
            expect(css).toContain(`.is-${tone} .native-hud-chip-val { color: var(--ed-${tone}-text);`);
            expect(css).toContain(`.is-${tone} .native-hud-quota-fill { background: var(--ed-${tone});`);
        }
        for (const view of views) {
            const delta = paletteCss(view);
            if (view.activeId === 'neon') { expect(delta).toBe(''); }
            else { expect(delta).toContain('@media not (forced-colors: active)'); }
            for (const theme of [...themes, 'hc-light', 'hc-dark'] as const) {
                for (const pattern of [false, true]) {
                    const c = resolveThemePalette(view, theme, pattern);
                    const vars = { ...themeVars(css, theme, pattern), ...themeVars(delta, theme, pattern) };
                    expect(vars, [view.activeId, theme, pattern].join('/')).toMatchObject({
                        'ed-track': c.track, 'ed-ring': c.ring, 'ed-short': c.short, 'ed-week': c.week,
                        'ed-highlight': c.highlight, 'ed-ink-muted': c.muted, 'ed-ink-secondary': c.sub,
                        'ed-danger': c.critical, 'ed-danger-text': c.fail,
                        'ed-warn': c.warning, 'ed-warn-text': c.retry,
                    });
                }
            }
        }
    });

    it('keeps a non-color reading, hides the fill on unknown and uses the configured context thresholds', () => {
        for (const [pct, tone] of [[null, 'muted'], [45, 'good'], [60, 'warn'], [80, 'danger'], [110, 'danger']] as const) {
            const html = buildNativeHudHtml({ usage: pct === null ? null : usage(pct), now, modelConfigs: [],
                contextWarnPct: 60, contextCriticalPct: 80 });
            expect(html).toContain(`class="native-hud-chip is-${tone}" data-hud-metric="context"`);
            expect(html).toContain(`class="native-hud-chip-val">${pct === null ? '—' : pct + '%'}</span>`);
            const offset = 16 * Math.PI * (1 - Math.min(100, pct ?? 0) / 100);
            expect(html).toContain(`stroke-dashoffset="${offset.toFixed(2)}"`);
            expect(html).toContain('class="native-hud-chip is-muted" data-hud-metric="quota"');
            expect(html).not.toContain('class="native-hud-quota-fill"');
        }
    });

    it('keeps consumption next to the elapsed mark for both directions and uses window-specific alert textures', () => {
        for (const quotaWindowMode of ['5h', '7d', 'tightest'] as const) {
            const win = quotaWindowMode === '5h' ? '5h' : '7d';
            for (const quotaDirectionMode of ['used', 'remaining'] as const) {
                for (const [left, tone, texture] of [[75, 'good', ''], [30, 'warn', 'warn-hatch'], [10, 'danger', 'danger-cross']] as const) {
                    const groups = win === '5h' ? quota(left, 85) : quota(85, left);
                    const html = buildNativeHudHtml({ ...groups, now, usage: usage(), quotaWindowMode, quotaDirectionMode });
                    const chip = html.match(/<button [^>]*data-hud-metric="quota"[^>]*>([\s\S]*?)<\/button>/)![1];
                    expect(html).toContain(`class="native-hud-chip is-${tone}" data-hud-metric="quota"`);
                    expect(chip).toContain(`data-quota-horizon="${win}"`);
                    expect(chip.split('native-hud-quota-track')[0]).toContain((quotaDirectionMode === 'used' ? 100 - left : left) + '%');
                    expect(chip).toContain(`class="native-hud-quota-fill" style="width:${100 - left}%"`);
                    expect(chip).toContain(`class="q-elapsed" style="left:${win === '5h' ? 60 : 50}%"`);
                    if (texture) { expect(chip).toContain(`fill="url(#acm-pat-${texture})"`); }
                    else { expect(chip).not.toContain('url(#acm-pat-'); }
                }
            }
        }
    });
});

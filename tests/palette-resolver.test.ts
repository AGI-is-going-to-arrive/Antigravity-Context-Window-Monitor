import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import {
    exportPaletteFile, normalizePaletteView, paletteEditableRoles, palettePresets, parsePaletteFile,
    type PaletteDraft, type PaletteRole,
} from '../src/core/palette-profile';
import {
    defaultPaletteCss, paletteCss, rawPalette, resolvePalette, resolveThemePalette, resolveThemeTokenPalette,
    type EffectiveThemeId,
} from '../src/core/palette-resolver';
import { MONITOR_COLORS } from '../src/core/monitor-colors';

const themes = ['light', 'dark', 'paper', 'ink', 'hc-light', 'hc-dark'] as const;
const neon = { base: 'neon', light: {}, dark: {} };
const custom = {
    base: 'silver',
    light: { meter: '#123456', ring: '#234567', c2: '#210987', selected: '#432100', ink: '#FFFFFF' },
    dark: { inner: '#FFEEBB', short: '#FFEEDD', week: '#BBFFEE', c2: '#FFEEDD', muted: '#000000' },
};

it('falls back to Pop on invalid input without changing explicit Neon rendering', () => {
    const fallback = normalizePaletteView({ ...custom, activeId: 'silver', rev: 9 });
    expect(fallback.base).toBe('pop');
    for (const inline of [false, true]) {
        expect(paletteCss(fallback, inline)).toContain('--ed-meter: #0090B5;');
    }
    for (const draft of [neon, normalizePaletteView({ ...neon, activeId: 'neon', rev: 0 })]) {
        for (const inline of [false, true]) { expect(paletteCss(draft, inline)).toBe(''); }
        for (const mode of ['light', 'dark'] as const) {
            expect(MONITOR_COLORS[mode]).toEqual(palettePresets[34][mode]);
            expect(rawPalette(draft, mode)).toEqual(MONITOR_COLORS[mode]);
            expect(resolvePalette(draft, mode)).toEqual({
                ...MONITOR_COLORS[mode], muted: mode === 'light' ? '#5C5F64' : MONITOR_COLORS.dark.muted,
            });
        }
        // 9ee5b19fc317, all 12 effective states. Sort by key so declaration order is immaterial.
        const states = themes.flatMap(theme => [false, true].map(pattern => {
            const tokens = resolveThemeTokenPalette(theme, pattern, draft);
            expect(tokens).toEqual(resolveThemeTokenPalette(theme, pattern));
            return Object.keys(tokens).sort().map(k => [k, tokens[k as keyof typeof tokens]]);
        }));
        expect(createHash('sha256').update(JSON.stringify(states)).digest('hex'))
            .toBe('f96c5d033812f26eb0299e4e7162926804d9fb2dffd9a35aa890162ab531161e');
    }
});

it('honours safe edits and independent ring roles without writing display colours into either draft', () => {
    const before = JSON.stringify(custom);
    expect(resolvePalette(custom, 'light')).toMatchObject({
        meter: '#123456', inner: '#123456', ring: '#234567', c2: '#210987', selected: '#432100',
    });
    expect(resolvePalette(custom, 'dark')).toMatchObject({ inner: '#FFEEBB', outer: '#FFEEDD', c2: '#FFEEDD' });
    expect(resolvePalette(custom, 'dark', 'week').outer).toBe('#BBFFEE');
    expect(resolvePalette({ ...custom, dark: { ...custom.dark, outer: '#FFFFFF' } }, 'dark', 'week').outer)
        .toBe('#FFFFFF');
    expect(resolvePalette(custom, 'light').ink).not.toBe(custom.light.ink);
    expect(resolvePalette(custom, 'dark').muted).not.toBe(custom.dark.muted);
    expect(rawPalette(custom, 'light').ink).toBe('#FFFFFF');
    expect(rawPalette(custom, 'dark').muted).toBe('#000000');
    expect(JSON.stringify(custom)).toBe(before);
});

it.each(['light', 'dark'] as const)('replays every individually safe %s edit without crossing modes', mode => {
    const opposite = mode === 'light' ? 'dark' : 'light';
    for (const role of paletteEditableRoles) {
        const ground = ['bg', 'paper', 'pane', 'soft', 'track', 'c0'].includes(role);
        const color = ground === (mode === 'light') ? '#FFFEFC' : '#010204';
        const draft = { ...neon, [mode]: { [role]: color }, name: 'Swatch' };
        const replay = parsePaletteFile(exportPaletteFile({ ...draft, id: 'u-abcdefgh' }))!;
        expect(replay, role).toEqual(draft);
        expect(resolvePalette(replay, mode)[role], role).toBe(color);
        expect(resolvePalette(replay, opposite), role).toEqual(resolvePalette(neon, opposite));
    }
});

it('uses the texture series instead of custom category colours without replacing ordinary bar data', () => {
    for (const theme of ['light', 'dark', 'paper', 'ink'] as const) {
        const safe = theme === 'light' || theme === 'paper' ? '#102030' : '#FFFEEE';
        const edits = { c2: safe, bar: safe };
        const draft = { ...neon, light: edits, dark: edits };
        const plain = resolveThemePalette(draft, theme);
        const textured = resolveThemePalette(draft, theme, true);
        expect(plain.c2).toBe(safe);
        expect(textured.c2).not.toBe(plain.c2);
        expect(textured.c2).toBe(resolveThemePalette({ ...neon, light: { bar: safe }, dark: { bar: safe } }, theme, true).c2);
        expect(textured.bar).toBe(safe);
        expect(resolveThemePalette(draft, theme)).toEqual(plain);
    }
});

it('prioritizes forced contrast and preserves print surfaces and unrelated print data on a single edit', () => {
    for (const pattern of [false, true]) {
        for (const theme of ['hc-light', 'hc-dark'] as const) {
            expect(resolveThemePalette(custom, theme, pattern)).toEqual(resolveThemePalette(neon, theme, pattern));
            expect(resolveThemeTokenPalette(theme, pattern, custom)).toEqual(resolveThemeTokenPalette(theme, pattern));
        }
        for (const theme of ['paper', 'ink'] as const) {
            const base = resolveThemePalette(neon, theme, pattern);
            const edit = theme === 'paper' ? { bar: '#112233' } : { bar: '#FFEEDD' };
            const draft = { ...neon, light: edit, dark: edit };
            expect(resolveThemePalette(draft, theme, pattern)).toEqual({ ...base, ...edit });
            const projected = resolveThemePalette(custom, theme, pattern);
            for (const role of ['bg', 'paper', 'pane', 'soft', 'line', 'warning', 'critical', 'unknown'] as const) {
                expect(projected[role]).toBe(base[role]);
            }
        }
    }
});

const variables: Record<PaletteRole, string> = {
    bg: 'ed-bg', paper: 'ed-surface', pane: 'ed-surface-well', ink: 'ed-ink', sub: 'ed-ink-secondary',
    muted: 'ed-ink-muted', line: 'ed-border', track: 'ed-track', accent: 'ed-accent', soft: 'ed-soft',
    highlight: 'ed-highlight', meter: 'ed-meter', short: 'ed-short', week: 'ed-week', bar: 'ed-bar',
    selected: 'ed-selected', focus: 'ed-focus', ok: 'ed-ok', retry: 'ed-retry', fail: 'ed-fail',
    c0: 'ed-other', c1: 'c1', c2: 'c2', c3: 'c3', c4: 'c4', c5: 'c5', c6: 'c6', stripe: 'ed-stripe',
    warning: 'ed-warn', critical: 'ed-danger', unknown: 'ed-unknown', ring: 'ed-ring', inner: 'ed-inner', outer: 'ed-outer',
};

// Read the effective-theme rules in source order, including the pattern overlay and preview delta.
function declarations(css: string, theme: EffectiveThemeId, pattern: boolean) {
    const values: Record<string, string> = {};
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
        if (!selector.includes('[data-acm-theme="' + theme + '"]')) { continue; }
        if (!pattern && selector.includes('data-a11y-pattern')) { continue; }
        for (const [, key, color] of body.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)) {
            values[key] = color;
        }
    }
    return values;
}

it.each([false, true])('emits the same effective roles in CSS and SVG tokens (inline=%s)', inline => {
    const base = defaultPaletteCss(inline);
    const delta = paletteCss(custom, inline);
    expect(delta).toMatch(/^@media not \(forced-colors: active\)/);
    if (inline) {
        expect(delta).toContain('#acm-inline-root');
        expect(delta).not.toContain('body');
    } else {
        expect(delta).toContain('[data-theme-mode="auto"]');
        expect(delta).toContain('[data-auto-theme-pair="paper-ink"]');
    }
    for (const theme of themes) {
        for (const pattern of [false, true]) {
            const colors = resolveThemePalette(custom, theme, pattern);
            const tokens = resolveThemeTokenPalette(theme, pattern, custom);
            const actual = declarations(base + delta, theme, pattern);
            for (const role of Object.keys(variables) as PaletteRole[]) {
                expect(actual[variables[role]], [theme, pattern, role].join('/')).toBe(colors[role]);
            }
            expect(tokens).toMatchObject({
                ink: colors.ink, inkSecondary: colors.sub, inkMuted: colors.muted,
                warn: colors.warning, danger: colors.critical, warnText: colors.retry, dangerText: colors.fail,
                c1: colors.c1, c2: colors.c2, c3: colors.c3, c4: colors.c4, c5: colors.c5, c6: colors.c6,
            });
        }
    }
});

it('never emits untrusted draft fields, names or IDs into CSS', () => {
    const payload = '</style><script>fixture</script>';
    const draft: PaletteDraft = { ...custom, light: { meter: payload } };
    const untrusted = { ...draft, name: payload, activeId: payload };
    expect(paletteCss(untrusted)).not.toContain(payload);
    expect(paletteCss(untrusted, true)).not.toContain(payload);
});

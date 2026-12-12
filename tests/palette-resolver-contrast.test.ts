import { expect, it } from 'vitest';
import { paletteEditableRoles, palettePresets, type PaletteDraft, type PaletteOverrides } from '../src/core/palette-profile';
import { resolveThemePalette, resolveThemeTokenPalette } from '../src/core/palette-resolver';
import { ACM_PATTERN_SPECS } from '../src/core/svg-print-patterns';

// Independent sRGB reference. Composite encoded channels at 8-bit precision before comparing.
function rgb(hex: string): number[] {
    if (!/^#[a-f0-9]{6}$/i.test(hex)) { throw new Error('Invalid rendered colour ' + hex); }
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}

function over(fg: string, bg: string, opacity: number): string {
    const back = rgb(bg);
    const channels = rgb(fg).map((v, i) => Math.round(v * opacity + back[i] * (1 - opacity)));
    return '#' + channels.map(v => v.toString(16).padStart(2, '0')).join('');
}

function badge(fill: string, bg: string) {
    if (fill.startsWith('#')) { return fill; }
    const channels = fill.match(/^rgba\((.*)\)$/)?.[1].split(',').map(Number);
    if (!channels || channels.length !== 4) { throw new Error('Invalid badge colour ' + fill); }
    return over('#' + channels.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''), bg, channels[3]);
}

function luminance(hex: string) {
    const [r, g, b] = rgb(hex).map(byte => {
        const v = byte / 255;
        return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b;
}

const flat = (color: string): PaletteOverrides => Object.fromEntries(paletteEditableRoles.map(k => [k, color]));
const stress = [
    ...['#000000', '#FFFFFF', '#757575', '#777777', '#FF00FF'].map(flat),
    // No single foreground can pass on all three requested grounds. Check the final pair, not the draft.
    { bg: '#000000', paper: '#FFFFFF', pane: '#757575', line: '#000000', soft: '#777777',
        track: '#888888', c0: '#111111', c1: '#757575', short: '#000000', week: '#FFFFFF' },
];
const drafts: PaletteDraft[] = [
    ...palettePresets.map(p => ({ base: p.id, light: {}, dark: {} })),
    ...stress.map(edits => ({ base: 'neon', light: edits, dark: edits })),
];
const themes = ['light', 'dark', 'paper', 'ink', 'hc-light', 'hc-dark'] as const;
const states = ['ok', 'retry', 'fail', 'warning', 'critical', 'unknown'] as const;

it.each(themes)('keeps %s labels, graphics, texture marks and status overlays legible', theme => {
    const failures: string[] = [];
    for (const [index, draft] of drafts.entries()) {
        for (const pattern of [false, true]) {
            const c = resolveThemePalette(draft, theme, pattern);
            const t = resolveThemeTokenPalette(theme, pattern, draft);
            const name = (index < palettePresets.length ? draft.base : 'stress-' + (index - palettePresets.length))
                + (pattern ? '+pattern' : '');
            const check = (role: string, fg: string, backgrounds: string[], min: number) => {
                const a = luminance(fg) + .05;
                for (const bg of backgrounds) {
                    const b = luminance(bg) + .05;
                    const ratio = Math.max(a, b) / Math.min(a, b);
                    if (!(ratio >= min) && failures.length < 12) {
                        failures.push([name, role, fg, 'on', bg, ratio, '<', min].join(' '));
                    }
                }
            };
            const surfaces = [c.bg, c.paper, c.pane, c.soft];
            const charts = [...surfaces, c.track];
            const seriesGrounds = [...charts, c.c0];
            const labels = [...surfaces, over(c.line, c.pane, .24)];
            for (const color of [c.c1, c.c2, c.c3, c.c4, c.c5, c.c6, t.c7]) {
                for (const bg of [c.paper, c.pane]) {
                    labels.push(over(color, bg, .16), over(c.paper, over(color, bg, .85), .9));
                }
            }
            for (const role of ['ink', 'sub', 'muted'] as const) { check(role, c[role], labels, 4.5); }
            for (const role of ['highlight', 'ok', 'retry', 'fail', 'unknown'] as const) {
                check(role, c[role], surfaces, 4.5);
            }
            const accentText = theme === 'paper' || theme === 'ink' ? over(c.accent, c.ink, .7) : c.accent;
            check('accent label', accentText, surfaces, 4.5);
            check('button', t.ctaInk, [t.chromeFill, c.accent], 4.5);
            for (const [text, fill] of [
                ['goodText', 'goodSoft'], ['warnText', 'warnSoft'], ['dangerText', 'dangerSoft'],
            ] as const) {
                check(text, t[text], surfaces.map(bg => badge(t[fill], bg)), 4.5);
            }
            if (theme === 'light' || theme === 'dark') {
                const original = palettePresets.find(p => p.id === draft.base)![theme];
                for (const role of states) { expect(c[role], name + ' ' + role).toBe(original[role]); }
                for (const role of ['warning', 'critical'] as const) { check(role, c[role], charts, 4.5); }
            }
            for (const role of ['meter', 'short', 'week', 'inner', 'outer', 'ring', 'bar', 'selected',
                'warning', 'critical', 'focus'] as const) {
                check(role, c[role], charts, 3);
            }
            check('unclassified hatch', c.stripe, [c.c0], 3);
            for (const role of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] as const) {
                check(role, c[role], seriesGrounds, 3);
                for (const bg of seriesGrounds) { check(role + ' 85%', over(c[role], bg, .85), [bg], 3.035); }
            }
            for (const spec of Object.values(ACM_PATTERN_SPECS)) {
                const ground = spec.semanticGroundSlot;
                const adjacent = ground === 'warn' || ground === 'danger' ? [t[ground]] : [c.paper, c.pane, c.soft];
                check(spec.id, t[spec.markSlot], adjacent, spec.isSeriesMark ? 3.41 : 3);
            }
        }
    }
    expect(failures).toEqual([]);
});

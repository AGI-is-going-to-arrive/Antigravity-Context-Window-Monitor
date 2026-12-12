import { describe, expect, it } from 'vitest';
import { MONITOR_COLORS } from '../src/core/monitor-colors';
import { getEditorialStyles, getInlineWidgetStyles, resolveThemeTokenPalette, type EffectiveThemeId } from '../src/webview-editorial-styles';
import { getOverviewActivityStyles } from '../src/webview-overview-activity';
import { getRequestsTabStyles } from '../src/webview-requests-styles';

// Independent values from the approved light and dark swatches, in the same role order.
const roles = [
    'bg', 'paper', 'pane', 'ink', 'sub', 'muted', 'line', 'track', 'accent', 'soft', 'highlight',
    'meter', 'short', 'week', 'bar', 'selected', 'focus', 'ok', 'retry', 'fail', 'c0', 'c1', 'c2',
    'c3', 'c4', 'c5', 'c6', 'stripe', 'warning', 'critical', 'unknown',
] as const;
const swatches = {
    light: 'FFFFFF FFFFFF F4F4F4 191A1C 45474A 62656A D6D6D6 E8E8E8 456300 F2FDC8 456300 E51986 0090B6 6D9100 204BFF E51986 28292C 237245 875600 B5223D F0F0F0 E51986 007B9C 5C7A00 204BFF BB5400 00825E 6C6E71 9D5700 C51229 63656B',
    dark: '141516 1C1D1F 262628 F6F6F6 D2D4D6 B1B4BA 4C4C4E 3D3E3F D2FF51 39421E D2FF51 FF72BC 28D5FE C1F629 769CFF FF72BC F9F9F9 88DBA8 FFD071 FF92A0 333436 FF72BC 28D5FE C1F629 769CFF FF932D 46E6A0 A3A6AA FFC14F FF848A AEAFB5',
};

function tokens(css: string, theme: EffectiveThemeId) {
    const start = css.indexOf(`[data-acm-theme="${theme}"]`);
    expect(start).toBeGreaterThanOrEqual(0);
    const block = css.slice(css.indexOf('{', start), css.indexOf('}', start));
    return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, key, value]) => [key, value]));
}

function contrast(a: string, b: string): number {
    const luminance = (hex: string) => {
        const [r, g, blue] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
        return .2126 * r + .7152 * g + .0722 * blue + .05;
    };
    const ratio = luminance(a) / luminance(b);
    return Math.max(ratio, 1 / ratio);
}

describe('B35 shared panel colours', () => {
    const panel = getEditorialStyles();
    const widget = getInlineWidgetStyles();

    it('uses the text accent for compact labels on well and selected backgrounds', () => {
        const overview = getOverviewActivityStyles();
        expect(panel).toMatch(/\.swarm-role-badge\.is-root[^{]*\{[^}]*\bcolor:\s*var\(--ed-accent-text\)/);
        expect(overview).toMatch(/#ovUsage > summary\s*\{[^}]*\bcolor:\s*var\(--ed-accent-text\)/);
        expect(overview).toMatch(/\.monitor-overview \.ova-link\s*\{[^}]*\bcolor:\s*var\(--ed-accent-text\)/);
        expect(getRequestsTabStyles()).toMatch(/\.rq-seg button\[aria-pressed="true"\]\s*\{[^}]*\bcolor:\s*var\(--ed-accent-text\)/);
    });

    it.each(['paper', 'ink'] as const)('keeps small %s labels readable when opened, focused or selected', theme => {
        const start = panel.indexOf(`[data-acm-theme="${theme}"]`);
        const block = panel.slice(start, panel.indexOf('}', start));
        const weight = block.match(/--ed-accent-text:\s*color-mix\(in srgb, var\(--ed-accent\) ([\d.]+)%, var\(--ed-ink\)\)/);
        if (!weight) { throw new Error('Missing print theme text accent'); }
        const amount = Number(weight[1]) / 100;
        const { accent, ink, surfaceWell, surfaceActive } = resolveThemeTokenPalette(theme);
        const foreground = '#' + [1, 3, 5].map(i => {
            const channel = (hex: string) => parseInt(hex.slice(i, i + 2), 16);
            return Math.round(channel(accent) * amount + channel(ink) * (1 - amount)).toString(16).padStart(2, '0');
        }).join('');
        for (const background of [surfaceWell, surfaceActive]) {
            expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
        }
    });

    it.each(['light', 'dark'] as const)('preserves the complete %s palette and independent data roles', theme => {
        const colors = MONITOR_COLORS[theme];
        expect(roles.map(k => colors[k].slice(1)).join(' ')).toBe(swatches[theme]);
        const v = tokens(panel, theme);
        expect(v).toMatchObject({
            'ed-bg': colors.bg, 'ed-surface': colors.paper, 'ed-surface-well': colors.pane,
            'ed-border': colors.line, 'ed-ink': colors.ink, 'ed-ink-secondary': colors.sub,
            'ed-ink-muted': theme === 'light' ? '#5C5F64' : colors.muted,
            'ed-other': colors.c0, 'ed-warn': colors.warning, 'ed-danger': colors.critical,
            'ed-warn-text': colors.retry, 'ed-danger-text': colors.fail,
        });
        for (const key of ['track', 'soft', 'highlight', 'meter', 'short', 'week', 'bar', 'selected',
            'accent', 'focus', 'stripe', 'unknown', 'ok', 'retry', 'fail'] as const) {
            expect(v['ed-' + key]).toBe(colors[key]);
        }
        for (const key of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] as const) { expect(v[key]).toBe(colors[key]); }
        expect(new Set(Array.from({ length: 9 }, (_, i) => v['c' + (i + 1)])).size).toBe(9);
    });

    it.each(['light', 'dark', 'paper', 'ink', 'hc-light', 'hc-dark'] as const)(
        'keeps %s meter endpoints distinguishable from their actual tracks', theme => {
            const v = tokens(panel, theme);
            expect(tokens(widget, theme)).toEqual(v);
            for (const key of ['meter', 'short', 'week', 'bar', 'selected', 'warn', 'danger']) {
                expect(contrast(v['ed-' + key], v['ed-track']), key).toBeGreaterThanOrEqual(3);
            }
            expect(contrast(v['ed-stripe'], v['ed-other'])).toBeGreaterThanOrEqual(3);
            expect(contrast(v['ed-focus'], v['ed-surface'])).toBeGreaterThanOrEqual(3);
            expect(contrast(v['ed-highlight'], v['ed-bg'])).toBeGreaterThanOrEqual(4.5);
        },
    );

    it('keeps danger labels readable after the active surface is composited to 8-bit RGB', () => {
        const p = resolveThemeTokenPalette('dark');
        const rgba = p.dangerSoft.match(/^rgba\((.*)\)$/)?.[1].split(',').map(Number);
        if (!rgba) { throw new Error('Missing dark alert background'); }
        const alpha = Math.round(rgba[3] * 255) / 255;
        const fill = '#' + [0, 1, 2].map(i => {
            const base = parseInt(p.surfaceActive.slice(1 + i * 2, 3 + i * 2), 16);
            return Math.round(base * (1 - alpha) + rgba[i] * alpha).toString(16).padStart(2, '0');
        }).join('');
        expect(contrast(p.dangerText, fill)).toBeGreaterThanOrEqual(4.5);
    });

    it('aligns the legacy breakdown with the context chart and keeps unattributed tokens hatched', () => {
        for (const [category, slot] of Object.entries({
            'rules-skills': 1, tools: 2, system: 3, assistant: 4,
            subagents: 5, 'plugins-mcp': 6, user: 7, media: 9,
        })) {
            expect(panel).toContain(`--ctx-cat-${category}: var(--c${slot});`);
        }
        expect(panel).toMatch(/--ctx-cat-other:\s*repeating-linear-gradient\([^;]*var\(--ed-other\)[^;]*var\(--ed-stripe\)/);
    });
});

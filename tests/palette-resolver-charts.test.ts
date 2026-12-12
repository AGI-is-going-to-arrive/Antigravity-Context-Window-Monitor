import { expect, it } from 'vitest';
import { paletteToCssVariablesMap, resolveThemePalette, resolveThemeTokenPalette } from '../src/core/palette-resolver';
import { buildContextAnatomyBarSvg, buildPrimaryQuotaBarSvg, resolveStatusBarTheme } from '../src/core/statusbar-svg';
import { buildSvgPatternDefsInnerXml } from '../src/core/svg-print-patterns';
import { getRequestsTabStyles } from '../src/webview-requests-styles';
import { buildRequestPanels, type RequestLedgerRow } from '../src/webview-requests-tab';

const paletteView = {
    rev: 2, activeId: 'u-abcdefgh', base: 'neon',
    light: { meter: '#102030', short: '#203040', week: '#304050', bar: '#123456', selected: '#654321' },
    dark: { meter: '#FFEEDD', short: '#EEDDCC', week: '#DDCCBB' },
};

it.each(['light', 'dark', 'paper', 'ink'] as const)(
    'uses %s meter, short and weekly fills until used quota requires a warning or critical mark', explicitTheme => {
        const options = { explicitTheme, paletteView };
        const c = resolveThemePalette(paletteView, explicitTheme);
        const context = buildContextAnatomyBarSvg({ usedTokens: 21, limitTokens: 100 }, options).svgXml;
        expect(context).toContain('fill="' + c.meter + '"');
        expect(context).toContain('fill="' + c.track + '"');
        const calm = buildPrimaryQuotaBarSvg({
            primary: { remainingPct: 36 }, secondary: { remainingPct: 80 },
        }, options).svgXml;
        expect(calm).toContain('fill="' + c.short + '"');
        expect(calm).toContain('fill="' + c.week + '"');
        for (const directionMode of ['used', 'remaining'] as const) {
            const svg = buildPrimaryQuotaBarSvg({
                primary: { remainingPct: 35 }, secondary: { remainingPct: 15 }, directionMode,
            }, options).svgXml;
            expect(svg).toContain('fill="' + c.warning + '"');
            expect(svg).toContain('fill="' + c.critical + '"');
            expect(svg).not.toContain(c.short);
            expect(svg).not.toContain(c.week);
            const missing = buildPrimaryQuotaBarSvg({ primary: { remainingPct: null }, directionMode }, options).svgXml;
            const empty = buildPrimaryQuotaBarSvg({
                primary: { remainingPct: directionMode === 'used' ? 100 : 0 }, directionMode,
            }, options).svgXml;
            expect(missing).not.toBe(empty);
            expect(missing).toContain('stroke="' + c.ink + '"');
            expect(missing).not.toContain(c.critical);
            expect(missing).not.toContain(c.short);
        }
    },
);

it('keeps automatic paper/ink selection subordinate to the host contrast override', () => {
    const options = { themeMode: 'auto', autoThemePair: 'paper-ink', paletteView };
    expect(resolveStatusBarTheme({ ...options, hostThemeKind: 'light' }).theme).toBe('paper');
    expect(resolveStatusBarTheme({ ...options, hostThemeKind: 'dark' }).theme).toBe('ink');
    for (const hostThemeKind of ['hc-dark', 'hc-light'] as const) {
        const forced = { ...options, hostThemeKind, explicitTheme: 'paper' as const };
        expect(resolveStatusBarTheme(forced).theme).toBe(hostThemeKind);
        const input = { primary: { remainingPct: 48 } };
        expect(buildPrimaryQuotaBarSvg(input, forced).svgXml)
            .toBe(buildPrimaryQuotaBarSvg(input, { hostThemeKind }).svgXml);
    }
});

const nowMs = new Date(2026, 10, 19, 12).getTime();
const rows: RequestLedgerRow[] = Array.from({ length: 7 }, (_, i) => ({
    id: String(i), model: 'M' + i, source: 'app', timestampMs: nowMs, uncachedInput: 100 - i,
    cacheReadTokens: 0, cacheTelemetryAvailable: true, outputTokens: 1, status: 'ok', costUsdWithCache: 0,
}));

it.each([false, true])('matches seven chart segments to their labelled legend marks (patterns=%s)', usePatterns => {
    const { reqChartLegend, reqChartSvgHost } = buildRequestPanels(rows, rows, {
        filter: { nowMs, timeRange: '7d' }, metric: 'requests', chartStyle: 'stack', usePatterns,
    });
    const tokens = resolveThemeTokenPalette('light', usePatterns, paletteView);
    const vars = paletteToCssVariablesMap(tokens);
    const defs = buildSvgPatternDefsInnerXml({ resolvedVars: vars, unwashed: true });
    const fills = [...reqChartSvgHost.matchAll(/data-req-bar-seg="1"[^>]*fill="([^"]+)"/g)].map(m => m[1]);
    const dots = [...reqChartLegend.matchAll(/color:var\((--[\w-]+)\)">([^<]+)<\/i>\s*(M\d)/g)];
    expect(fills).toHaveLength(7);
    expect(dots.map(m => m[3])).toEqual(rows.map(r => r.model));
    expect(new Set(dots.map(m => m[2])).size).toBe(7);
    for (const [i, [, key, mark, model]] of dots.entries()) {
        expect(reqChartSvgHost).toContain(mark + ' ' + model + ' 1');
        if (usePatterns) {
            const id = fills[i].match(/^url\(#([\w-]+)\)$/)?.[1];
            expect(id).toBeDefined();
            const pattern = defs.split('id="' + id + '"')[1]?.split('</pattern>')[0];
            expect(pattern).toContain('"' + vars[key] + '"');
        } else {
            expect(fills[i]).toBe('var(' + key + ')');
        }
    }
    expect(reqChartSvgHost).toMatch(/<text class="req-amount"[^>]*>7<\/text>/);
    const css = getRequestsTabStyles();
    expect(css).toMatch(/text\.req-amount\s*\{[^}]*fill:\s*var\(--ed-ink\)/);
    expect(css).toMatch(/#reqChartLegend\s+:is\(button,span\)\s*\{[^}]*color:\s*var\(--ed-ink-secondary\)/);
});

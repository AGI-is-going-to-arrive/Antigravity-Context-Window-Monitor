import { describe, expect, it } from 'vitest';
import {
    LINUX_SAFE_CJK_FONT_STACK,
    SANROK_BASE_PALETTES,
    SANROK_CB_SERIES,
    SANROK_HC_OVERRIDES,
    getEditorialStyles,
    getInlineWidgetStyles,
    isDarkPolarityTheme,
    paletteToCssVariablesMap,
    resolveEffectiveThemeId,
    resolveThemeTokenPalette,
    shouldSuppressPolarityTransition,
    type EffectiveThemeId,
    type PrimaryThemeId,
    type SanrokTokenPalette,
} from '../src/webview-editorial-styles';
import { buildInlineWidgetPreviewHtml } from '../src/webview-document';
import { paletteCss } from '../src/core/palette-resolver';
import { getStyles } from '../src/webview-styles';
import { getRequestsTabStyles } from '../src/webview-requests-styles';
import { buildRequestsChartSvg } from '../src/webview-requests-tab';
import {
    ACM_PATTERN_IDS,
    ACM_PATTERN_SPECS,
    PARTITION_VISUAL_ORDER,
    buildSvgPatternDefsHtml,
    type AcmPatternId,
} from '../src/core/svg-print-patterns';
import {
    CANONICAL_TABS,
    LEGACY_V1_TAB_ALIASES,
    ROUTE_MAP,
    listAll186RouteSpellings,
    resolveRouteFocusTarget,
    resolveTabRoute,
} from '../src/core/tab-routes';
import {
    MAX_TRANSIENT_IMAGE_BYTES,
    SAFE_TOK_CAP,
    allocateWaffle400,
    buildContextTabContent,
    buildCtxInspectorDrawerHtml,
    computeContextHealthScore,
    computeSpaceSavingSimulation,
    paginateGraphemeSafe,
    squarifyLayout,
} from '../src/webview-context-tab';
import {
    buildDistinctOverviewBriefMarkdown,
    buildOverviewTabContent,
} from '../src/webview-overview-tab';

// ─── Exact IEC 61966-2-1 sRGB Compositing & WCAG 2.1 Contrast Math ───────────

interface Rgba {
    readonly r: number;
    readonly g: number;
    readonly b: number;
    readonly a: number;
}

function parseColor(str: string): Rgba {
    const s = str.trim();
    if (s.startsWith('#')) {
        const hex = s.slice(1);
        const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
        return {
            r: parseInt(full.slice(0, 2), 16),
            g: parseInt(full.slice(2, 4), 16),
            b: parseInt(full.slice(4, 6), 16),
            a: 1,
        };
    }
    const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
    if (!m) {
        throw new Error(`Unparseable color token: ${str}`);
    }
    return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: m[4] !== undefined ? Number(m[4]) : 1,
    };
}

function composite(fg: Rgba, bg: Rgba): Rgba {
    const a = fg.a;
    return {
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
    };
}

function srgbChannelToLinear(c255: number): number {
    const c = c255 / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb: Rgba): number {
    return (
        0.2126 * srgbChannelToLinear(rgb.r) +
        0.7152 * srgbChannelToLinear(rgb.g) +
        0.0722 * srgbChannelToLinear(rgb.b)
    );
}

function contrastRatio(c1: Rgba, c2: Rgba): number {
    const l1 = relativeLuminance(c1);
    const l2 = relativeLuminance(c2);
    const hi = Math.max(l1, l2);
    const lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
}

describe('SANROKstudio 8-State + D08 HC Design System, D09 12 SVG Patterns & Foundation Modules', () => {
    it('passes all 1,392 (8 states × 174) WCAG 2.1 AA sRGB contrast checks with zero failures', () => {
        const states: ReadonlyArray<{ name: string; theme: PrimaryThemeId; cb: boolean }> = [
            { name: '1. Paper', theme: 'paper', cb: false },
            { name: '2. Paper + CB', theme: 'paper', cb: true },
            { name: '3. Ink', theme: 'ink', cb: false },
            { name: '4. Ink + CB', theme: 'ink', cb: true },
            { name: '5. Light', theme: 'light', cb: false },
            { name: '6. Light + CB', theme: 'light', cb: true },
            { name: '7. Dark', theme: 'dark', cb: false },
            { name: '8. Dark + CB', theme: 'dark', cb: true },
        ];

        const surfaces = ['bg', 'surface', 'surfaceWell', 'surfaceActive', 'cliBg'] as const;
        const mainSurfaces = ['bg', 'surface', 'surfaceWell', 'surfaceActive'] as const;
        const cardAndWell = ['surface', 'surfaceWell'] as const;
        const chartSurfaces = ['bg', 'surface', 'surfaceWell'] as const;
        const textTokens = ['ink', 'inkSecondary', 'inkMuted', 'goodText', 'warnText', 'dangerText'] as const;
        const partitionSlots = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'] as const;
        const ui3On4 = ['controlBorder', 'inkFaint', 'chromeFill'] as const;
        const ui3On3 = [
            'chromeSub',
            'accent',
            'good',
            'warn',
            'danger',
            'hStroke',
            'c1',
            'c2',
            'c3',
            'c4',
            'c5',
            'c6',
            'c7',
            'c8',
            'c9',
        ] as const;

        let totalChecked = 0;
        const failures: string[] = [];

        const check = (stateName: string, label: string, fg: Rgba, bg: Rgba, minRatio: number) => {
            totalChecked += 1;
            const ratio = contrastRatio(fg, bg);
            if (ratio < minRatio) {
                failures.push(`${stateName} :: ${label} = ${ratio.toFixed(4)}:1 (< ${minRatio}:1)`);
            }
        };

        for (const st of states) {
            const p = resolveThemeTokenPalette(st.theme, st.cb);
            let stateChecks = 0;
            const beforeState = totalChecked;

            // 1. 6 normal text tokens × 5 surfaces = 30 checks (>= 4.5:1)
            for (const sKey of surfaces) {
                const bg = parseColor(p[sKey]);
                for (const tKey of textTokens) {
                    check(st.name, `${tKey} on ${sKey}`, parseColor(p[tKey]), bg, 4.5);
                }
            }

            // 2. Primary CTA ink on chromeFill = 1 check (>= 4.5:1)
            check(st.name, 'ctaInk on chromeFill', parseColor(p.ctaInk), parseColor(p.chromeFill), 4.5);

            // 3. Soft semantic badges composited over 4 surfaces = 12 checks (>= 4.5:1)
            const softPairs = [
                ['goodText', 'goodSoft'],
                ['warnText', 'warnSoft'],
                ['dangerText', 'dangerSoft'],
            ] as const;
            for (const sKey of mainSurfaces) {
                const baseBg = parseColor(p[sKey]);
                for (const [txtK, softK] of softPairs) {
                    const compBg = composite(parseColor(p[softK]), baseBg);
                    check(st.name, `${txtK} on (${softK} + ${sKey})`, parseColor(p[txtK]), compBg, 4.5);
                }
            }

            // 4. 7 partitions × 2 surfaces × (3 over 16% wash + 2 over 90% surface pill on 85% peak) = 70 checks + 1 free hatch = 71 checks
            for (const baseKey of cardAndWell) {
                const baseBg = parseColor(p[baseKey]);
                const surfRgb = parseColor(p.surface);
                for (const cKey of partitionSlots) {
                    const cRgb = parseColor(p[cKey]);
                    const tileWash = composite({ ...cRgb, a: 0.16 }, baseBg);
                    check(st.name, `ink on 16% ${cKey}+${baseKey}`, parseColor(p.ink), tileWash, 4.5);
                    check(st.name, `inkSecondary on 16% ${cKey}+${baseKey}`, parseColor(p.inkSecondary), tileWash, 4.5);
                    check(st.name, `inkMuted on 16% ${cKey}+${baseKey}`, parseColor(p.inkMuted), tileWash, 4.5);

                    const patPeak = composite({ ...cRgb, a: 0.85 }, baseBg);
                    const pillBg = composite({ ...surfRgb, a: 0.90 }, patPeak);
                    check(st.name, `inkSecondary on 90% pill over ${cKey}`, parseColor(p.inkSecondary), pillBg, 4.5);
                    check(st.name, `inkMuted on 90% pill over ${cKey}`, parseColor(p.inkMuted), pillBg, 4.5);
                }
            }
            const freeStripe = composite({ ...parseColor(p.border), a: 0.24 }, parseColor(p.surfaceWell));
            check(st.name, 'inkMuted on freeHatchStripe', parseColor(p.inkMuted), freeStripe, 4.5);

            // 5. 3 UI tokens × 4 surfaces = 12 checks (>= 3.0:1)
            for (const sKey of mainSurfaces) {
                const bg = parseColor(p[sKey]);
                for (const uKey of ui3On4) {
                    check(st.name, `${uKey} on ${sKey}`, parseColor(p[uKey]), bg, 3.0);
                }
            }

            // 6. 15 UI/series tokens × 3 chart surfaces = 45 checks (>= 3.0:1)
            for (const sKey of chartSurfaces) {
                const bg = parseColor(p[sKey]);
                for (const uKey of ui3On3) {
                    check(st.name, `${uKey} on ${sKey}`, parseColor(p[uKey]), bg, 3.0);
                }
            }

            // 7. 2-tone .q-elapsed tick = 3 checks
            const inkC = parseColor(p.ink);
            const surfC = parseColor(p.surface);
            const graphiteC = parseColor(p.chromeFill);
            const wellC = parseColor(p.surfaceWell);
            check(st.name, 'q-elapsed ink vs surface halo', inkC, surfC, 4.5);
            totalChecked += 1;
            if (Math.max(contrastRatio(inkC, graphiteC), contrastRatio(surfC, graphiteC)) < 3.0) {
                failures.push(`${st.name} :: q-elapsed 2-tone vs chromeFill < 3.0:1`);
            }
            totalChecked += 1;
            if (Math.max(contrastRatio(inkC, wellC), contrastRatio(surfC, wellC)) < 3.0) {
                failures.push(`${st.name} :: q-elapsed 2-tone vs surfaceWell < 3.0:1`);
            }

            stateChecks = totalChecked - beforeState;
            expect(stateChecks).toBe(174);
        }

        expect(totalChecked).toBe(1392);
        expect(failures).toEqual([]);

        // Selected row .hanko-alert opaque surface backing on Ink (#F7A698 vs #253031 >= 5.38:1)
        const inkPal = resolveThemeTokenPalette('ink', false);
        const inkHankoSelectedRatio = contrastRatio(
            parseColor(inkPal.dangerText),
            parseColor(inkPal.surface),
        );
        expect(inkHankoSelectedRatio).toBeGreaterThanOrEqual(5.38);
    });

    it('enforces D08 High-Contrast top priority and deterministic 27/42 base inheritance + 15 HC overrides', () => {
        // HC always overrides manual and auto themes
        expect(
            resolveEffectiveThemeId({
                themeMode: 'paper',
                autoThemePair: 'paper-ink',
                prefersDark: false,
                hostHighContrast: 'hc-dark',
            }),
        ).toBe('hc-dark');
        expect(
            resolveEffectiveThemeId({
                themeMode: 'ink',
                autoThemePair: 'paper-ink',
                prefersDark: true,
                hostHighContrast: 'hc-light',
            }),
        ).toBe('hc-light');

        expect(Object.keys(SANROK_BASE_PALETTES.dark).length).toBe(42);
        expect(Object.keys(SANROK_HC_OVERRIDES.hcDark15).length).toBe(15);
        expect(Object.keys(SANROK_HC_OVERRIDES.hcLight15).length).toBe(15);

        const hcDark = resolveThemeTokenPalette('hc-dark', false);
        const hcLight = resolveThemeTokenPalette('hc-light', false);
        const hcOverrideKeys = new Set(Object.keys(SANROK_HC_OVERRIDES.hcLight15));

        // Verify exact 27 inherited tokens match dark / light base palettes
        let inheritedCount = 0;
        for (const key of Object.keys(SANROK_BASE_PALETTES.light) as Array<keyof SanrokTokenPalette>) {
            if (!hcOverrideKeys.has(key)) {
                inheritedCount += 1;
                expect(hcLight[key]).toBe(SANROK_BASE_PALETTES.light[key]);
                expect(hcDark[key]).toBe(SANROK_BASE_PALETTES.dark[key]);
            }
        }
        expect(inheritedCount).toBe(27);

        // Verify +CB applies on top of inherited 27 tokens before 15 HC overrides
        const hcLightCb = resolveThemeTokenPalette('hc-light', true);
        expect(hcLightCb.c1).toBe(SANROK_CB_SERIES.lightGround.c1);
        expect(hcLightCb.border).toBe('#0F4A85');

        // Verify D08 numeric contrast guarantees:
        // 1. HC text (`ink`, `inkSecondary`, `inkMuted`) >= 7.50:1 across all 5 surfaces
        const surfaces = ['bg', 'surface', 'surfaceWell', 'surfaceActive', 'cliBg'] as const;
        for (const pal of [hcDark, hcLight]) {
            for (const sKey of surfaces) {
                const bg = parseColor(pal[sKey]);
                for (const tKey of ['ink', 'inkSecondary', 'inkMuted'] as const) {
                    expect(contrastRatio(parseColor(pal[tKey]), bg)).toBeGreaterThanOrEqual(7.5);
                }
            }
            // 2. HC structural border (`border`) >= 7.45:1 across bg, surface, surfaceWell, surfaceActive
            for (const sKey of ['bg', 'surface', 'surfaceWell', 'surfaceActive'] as const) {
                expect(contrastRatio(parseColor(pal.border), parseColor(pal[sKey]))).toBeGreaterThanOrEqual(7.45);
            }
            // 3. Inherited --c1..--c9 series marks >= 3.45:1 across bg, surface, surfaceWell, surfaceActive
            for (const sKey of ['bg', 'surface', 'surfaceWell', 'surfaceActive'] as const) {
                const bg = parseColor(pal[sKey]);
                for (const cKey of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9'] as const) {
                    expect(contrastRatio(parseColor(pal[cKey]), bg)).toBeGreaterThanOrEqual(3.45);
                }
            }
        }
    });

    it('enforces D09 12 opaque acm-pat-* SVG patterns (>= 3.00:1 all marks, >= 3.41:1 active series marks, 0 gradients)', () => {
        expect(ACM_PATTERN_IDS).toHaveLength(12);
        const defsHtml = buildSvgPatternDefsHtml();
        expect(defsHtml).not.toMatch(/linearGradient|radialGradient/i);
        expect(defsHtml).not.toMatch(/stroke-opacity/i);

        for (const id of ACM_PATTERN_IDS) {
            expect(defsHtml).toContain(`id="${id}"`);
            expect(ACM_PATTERN_SPECS[id].strokeOpacity).toBe(1);
            expect(ACM_PATTERN_SPECS[id].activeWashOpacity).toBe(0);
        }

        const themeStates: ReadonlyArray<{ theme: EffectiveThemeId; cb: boolean }> = [
            { theme: 'paper', cb: false },
            { theme: 'paper', cb: true },
            { theme: 'ink', cb: false },
            { theme: 'ink', cb: true },
            { theme: 'light', cb: false },
            { theme: 'light', cb: true },
            { theme: 'dark', cb: false },
            { theme: 'dark', cb: true },
            { theme: 'hc-dark', cb: false },
            { theme: 'hc-light', cb: false },
        ];

        for (const st of themeStates) {
            const pal = resolveThemeTokenPalette(st.theme, st.cb);
            for (const id of ACM_PATTERN_IDS as readonly AcmPatternId[]) {
                const spec = ACM_PATTERN_SPECS[id];
                const markRgb = parseColor(pal[spec.markSlot]);
                if (spec.semanticGroundSlot === 'warn' || spec.semanticGroundSlot === 'danger') {
                    const semBg = parseColor(pal[spec.semanticGroundSlot]);
                    expect(contrastRatio(markRgb, semBg)).toBeGreaterThanOrEqual(3.0);
                } else {
                    for (const gKey of ['surface', 'surfaceWell', 'surfaceActive'] as const) {
                        const groundRgb = parseColor(pal[gKey]);
                        const ratio = contrastRatio(markRgb, groundRgb);
                        expect(ratio, `${st.theme}(cb=${st.cb}) ${id} on ${gKey}`).toBeGreaterThanOrEqual(3.0);
                        if (spec.isSeriesMark) {
                            expect(ratio, `${st.theme}(cb=${st.cb}) series ${id} on ${gKey}`).toBeGreaterThanOrEqual(3.41);
                        }
                    }
                }
            }
        }
    });

    it('enforces SANROK craft rules, synchronous opposite-polarity 0ms guard, inline :where(), and 360px 7-tab CSS', () => {
        // Paper & Ink zero box-shadow in token SSOT
        expect(SANROK_BASE_PALETTES.paper.shadowCard).toBe('none');
        expect(SANROK_BASE_PALETTES.paper.shadowSeg).toBe('none');
        expect(SANROK_BASE_PALETTES.paper.shadowPop).toBe('none');
        expect(SANROK_BASE_PALETTES.ink.shadowCard).toBe('none');
        expect(SANROK_BASE_PALETTES.ink.shadowSeg).toBe('none');
        expect(SANROK_BASE_PALETTES.ink.shadowPop).toBe('none');
        expect(SANROK_BASE_PALETTES.ink.bg).toBe('#1F2829');

        const editorialCss = getEditorialStyles();
        const baseCss = getStyles();
        const inlineCss = getInlineWidgetStyles();

        expect(editorialCss).toContain('border-width: 0;');
        expect(editorialCss).toContain('border-style: solid;');
        expect(editorialCss).toContain('backdrop-filter: none !important;');
        expect(editorialCss).toContain('[data-polarity-switching="1"]');
        expect(editorialCss).toContain('min-width: 24px;');
        expect(editorialCss).toContain('min-height: 24px;');
        expect(editorialCss).not.toContain('#acm-inline-root');
        expect(inlineCss).toContain(':where(#acm-inline-root)');
        const inlinePreview = buildInlineWidgetPreviewHtml();
        const popCss = paletteCss({ base: 'pop', light: {}, dark: {} }, true);
        expect(inlinePreview).toContain('id="acm-inline-root" data-acm-theme="light"');
        expect(inlinePreview.split(`<style>${inlineCss}${popCss}</style>`)).toHaveLength(2);
        expect(LINUX_SAFE_CJK_FONT_STACK).toContain('Noto Sans CJK SC');
        expect(LINUX_SAFE_CJK_FONT_STACK).toContain('WenQuanYi Micro Hei');
        expect(LINUX_SAFE_CJK_FONT_STACK).toContain('Droid Sans Fallback');
        expect(baseCss).toContain('repeat(7, minmax(0, 1fr))');
        expect(baseCss).toContain('.tab-label-short');
        expect(Object.keys(paletteToCssVariablesMap(SANROK_BASE_PALETTES.paper))).toHaveLength(42);

        // Polarity motion rules (CC-51)
        expect(isDarkPolarityTheme('paper')).toBe(false);
        expect(isDarkPolarityTheme('light')).toBe(false);
        expect(isDarkPolarityTheme('hc-light')).toBe(false);
        expect(isDarkPolarityTheme('ink')).toBe(true);
        expect(isDarkPolarityTheme('dark')).toBe(true);
        expect(isDarkPolarityTheme('hc-dark')).toBe(true);

        // Opposite polarity -> 0ms cut (true)
        expect(shouldSuppressPolarityTransition('paper', 'ink', false)).toBe(true);
        expect(shouldSuppressPolarityTransition('light', 'dark', false)).toBe(true);
        expect(shouldSuppressPolarityTransition('paper', 'dark', false)).toBe(true);
        expect(shouldSuppressPolarityTransition('ink', 'hc-light', false)).toBe(true);

        // Same polarity -> 260ms linear glide (false), unless prefers-reduced-motion is true
        expect(shouldSuppressPolarityTransition('paper', 'light', false)).toBe(false);
        expect(shouldSuppressPolarityTransition('ink', 'dark', false)).toBe(false);
        expect(shouldSuppressPolarityTransition('paper', 'light', true)).toBe(true);
    });

    it.each([360, 1200])('checks the rendered trend bars, line wash and axis labels at %ipx', hostWidthPx => {
        const nowMs = new Date(2026, 9, 6, 12).getTime();
        const rows = [5, 6].map(day => ({
            id: String(day), model: 'Alpha', timestampMs: new Date(2026, 9, day, 10).getTime(), outputTokens: 100,
        }));
        const options = { timeRange: '7d', nowMs, hostWidthPx } as const;
        const bars = buildRequestsChartSvg(rows, { ...options, chartStyle: 'bar' });
        const line = buildRequestsChartSvg(rows, { ...options, chartStyle: 'line' });
        // Only the painted segments are capped. The transparent hit targets span entire buckets.
        const segments = bars.match(/<rect\b[^>]*\bdata-req-bar-seg="1"[^>]*>/g) ?? [];
        expect(segments).toHaveLength(2);
        for (const segment of segments) {
            const width = Number(segment.match(/\swidth="([^"]+)"/)?.[1]);
            expect(width).toBeGreaterThan(0);
            expect(width).toBeLessThanOrEqual(30);
        }
        expect(line).toMatch(/<path\b[^>]*\sfill-opacity="0\.15"/);
        for (const svg of [bars, line]) {
            expect(svg).toMatch(/<svg class="req-chart-svg"[^>]*>[\s\S]*<text\b/);
        }
        expect(getRequestsTabStyles()).toMatch(/\.req-chart-svg text\s*\{[^}]*\bfont:\s*11px\s+var\(--ed-sans\)/);
    });

    it('resolves all 62 × 3 = 186 tab route spellings, 18 v1 aliases, D10 #lockRootBtn fallback, and D14 0-session fallback', () => {
        expect(CANONICAL_TABS.map((t) => t.id)).toEqual([
            'overview',
            'requests',
            'sessions',
            'context',
            'usage',
            'quotas',
            'settings',
        ]);
        expect(CANONICAL_TABS.map((t) => t.shortZh)).toEqual(['概览', '请求', '会话', '空间', '用量', '配额', '设置']);
        expect(CANONICAL_TABS.map((t) => t.shortEn)).toEqual(['Home', 'Calls', 'Chats', 'Ctx', 'Usage', 'Quota', 'Prefs']);

        expect(Object.keys(ROUTE_MAP)).toHaveLength(62);
        const all186 = listAll186RouteSpellings();
        expect(all186).toHaveLength(186);
        for (const item of all186) {
            const resolved = resolveTabRoute(item.spelling);
            expect(resolved.isKnownRoute, item.spelling).toBe(true);
            expect(resolved.tab, item.spelling).toBe(item.expected.tab);
            expect(resolved.anchor, item.spelling).toBe(item.expected.anchor);
        }

        for (const legacy of LEGACY_V1_TAB_ALIASES) {
            expect(resolveTabRoute(legacy).isKnownRoute, legacy).toBe(true);
        }

        // D10: #swarm-inspection-banner focuses banner when worker inspected, else #lockRootBtn
        const presentWhenIdle = new Set(['lockRootBtn', 'tab-overview']);
        const idleFocus = resolveRouteFocusTarget('#swarm-inspection-banner', {
            isWorkerInspected: false,
            hasElement: (id) => presentWhenIdle.has(id),
        });
        expect(idleFocus).toEqual({
            tab: 'overview',
            focusElementId: 'lockRootBtn',
            usedFallback: 'lockRootBtn',
        });

        const presentWhenInspected = new Set(['swarm-inspection-banner', 'lockRootBtn']);
        const inspectedFocus = resolveRouteFocusTarget('#swarm-inspection-banner', {
            isWorkerInspected: true,
            hasElement: (id) => presentWhenInspected.has(id),
        });
        expect(inspectedFocus).toEqual({
            tab: 'overview',
            focusElementId: 'swarm-inspection-banner',
            usedFallback: 'none',
        });

        // D14: 0-session empty state focuses #ovRestoreSessionsBtn on overview without throwing
        const emptyDom = new Set(['ovRestoreSessionsBtn', 'tab-overview', 'tab-quotas']);
        const emptyOvFocus = resolveRouteFocusTarget('#overview-context-heading', {
            isEmptySession: true,
            hasElement: (id) => emptyDom.has(id),
        });
        expect(emptyOvFocus).toEqual({
            tab: 'overview',
            focusElementId: 'ovRestoreSessionsBtn',
            usedFallback: 'ovRestoreSessionsBtn',
        });

        const emptyQuotasFocus = resolveRouteFocusTarget('#profileBillingDayInput', {
            isEmptySession: true,
            hasElement: (id) => emptyDom.has(id),
        });
        expect(emptyQuotasFocus).toEqual({
            tab: 'quotas',
            focusElementId: 'tab-quotas',
            usedFallback: 'tabPaneRoot',
        });
    });

    it('verifies D16 Exact-400 Waffle, share^0.35 Treemap, 0-session Health, Simulator scaling, Grapheme pager, and 3 distinct briefs', () => {
        // D16 Waffle boundary cases
        expect(allocateWaffle400([], -5, 512_000)).toBeNull();
        expect(allocateWaffle400([], null, 512_000)).toBeNull();
        expect(allocateWaffle400([], 10_000, 0)).toBeNull();

        const zeroUsed = allocateWaffle400([], 0, 512_000);
        expect(zeroUsed).not.toBeNull();
        expect(zeroUsed!.counts.free).toBe(400);
        expect(zeroUsed!.cells).toHaveLength(400);

        // Multi-entry >1e12 overflow cap + residual reconciliation
        const huge = allocateWaffle400(
            [
                { key: 'chat', tokens: 9e11 },
                { key: 'chat', tokens: 9e11 },
                { key: 'tool_results', tokens: 1e308 },
            ],
            1e308,
            1e308,
        );
        expect(huge).not.toBeNull();
        expect(huge!.usedTokens).toBe(SAFE_TOK_CAP);
        expect(huge!.reconciledTokens.chat).toBeLessThanOrEqual(SAFE_TOK_CAP);
        expect(Object.values(huge!.counts).reduce((a, b) => a + b, 0)).toBe(400);

        // >= 100% overflow sets free = 0
        const overflow = allocateWaffle400(
            { chat: 300_000, tool_results: 260_000 },
            560_000,
            512_000,
        );
        expect(overflow!.isOverflow).toBe(true);
        expect(overflow!.freeTokens).toBe(0);
        expect(overflow!.counts.free).toBe(0);
        expect(Object.values(overflow!.counts).reduce((a, b) => a + b, 0)).toBe(400);

        // Treemap non-zero layout & overflow free suppression
        const tiles = squarifyLayout(
            PARTITION_VISUAL_ORDER.map((pk) => ({
                id: pk,
                partitionKey: pk,
                label: pk,
                tokens: overflow!.reconciledTokens[pk],
            })),
            560_000,
            512_000,
        );
        expect(tiles.some((t) => t.partitionKey === 'free')).toBe(false);
        expect(tiles.length).toBeGreaterThanOrEqual(2);

        // 0-session Health returns no_data / '—' (never fake 100/100)
        const emptyHealth = computeContextHealthScore({ hasActiveSession: false });
        expect(emptyHealth.status).toBe('no_data');
        expect(emptyHealth.score).toBeNull();
        expect(emptyHealth.displayText).toBe('—');

        const activeHealth = computeContextHealthScore({
            hasActiveSession: true,
            callCount: 20,
            cacheHitPct: 90,
            baselineOverheadPct: 8,
            avgDeltaTokensPerTurn: 4000,
            errorOrRetryCount: 0,
        });
        expect(activeHealth.status).toBe('scored');
        expect(activeHealth.score).toBeGreaterThanOrEqual(85);

        // Simulator dynamic scaling: 512K Gemini vs 200K Claude + conditional >=50-call Claude 5m vs 1h
        const simGemini = computeSpaceSavingSimulation({
            compactionLimitTokens: 512_000,
            usedTokens: 240_000,
            toolResultsTokens: 90_000,
            sessionCallCount: 65,
            modelId: 'gemini-4-neon',
        });
        expect(simGemini.minThresholdTokens).toBe(Math.round(512_000 * 0.45));
        expect(simGemini.maxThresholdTokens).toBe(Math.round(512_000 * 0.92));
        expect(simGemini.claudeTtlComparison).toBeNull();

        const simClaudeLong = computeSpaceSavingSimulation({
            compactionLimitTokens: 200_000,
            usedTokens: 120_000,
            toolResultsTokens: 50_000,
            sessionCallCount: 55,
            modelId: 'claude-4-5-sonnet',
        });
        expect(simClaudeLong.minThresholdTokens).toBe(90_000);
        expect(simClaudeLong.maxThresholdTokens).toBe(184_000);
        expect(simClaudeLong.claudeTtlComparison).not.toBeNull();

        // Grapheme-safe pager never splits surrogate pairs (🚀 = \uD83D\uDE80)
        const rocketStream = 'a'.repeat(19_999) + '🚀' + 'b'.repeat(50);
        const page0 = paginateGraphemeSafe(rocketStream, 0, 20_000);
        const page1 = paginateGraphemeSafe(rocketStream, 1, 20_000);
        expect(page0.text.endsWith('\uD83D')).toBe(false);
        expect(page0.text + page1.text).toBe(rocketStream);

        // Drawer 3 transient media <= 256 KiB & privacy mask replacement
        const maskedDrawer = buildCtxInspectorDrawerHtml({
            itemId: 'img-1',
            title: 'screenshot.png',
            partitionKey: 'tool_results',
            tokens: 1200,
            shareOfLimitPct: 0.4,
            transientImageDataUri: 'data:image/png;base64,AAAA',
            transientImageBytes: 1024,
            privacyMasked: true,
        });
        expect(maskedDrawer).toContain('data-masked-image="true"');
        expect(maskedDrawer).not.toContain('data:image/png;base64,AAAA');

        const oversizeDrawer = buildCtxInspectorDrawerHtml({
            itemId: 'img-2',
            title: 'huge.png',
            partitionKey: 'tool_results',
            tokens: 1200,
            shareOfLimitPct: 0.4,
            transientImageDataUri: 'data:image/png;base64,BBBB',
            transientImageBytes: MAX_TRANSIENT_IMAGE_BYTES + 100,
            privacyMasked: false,
        });
        expect(oversizeDrawer).toContain('data-oversize-image="true"');
        expect(oversizeDrawer).not.toContain('data:image/png;base64,BBBB');

        // Rendered Context Tab HTML uses non-nested sibling <button>s & includes [data-compact-tile="1"]
        const ctxHtml = buildContextTabContent({
            usedTokens: 180_000,
            compactionLimitTokens: 512_000,
            nativeLimitTokens: 1_000_000,
            partitions: { chat: 70_000, tool_results: 80_000, rules: 15_000, system: 15_000 },
            a11yPatternOverlay: true,
        });
        expect(ctxHtml).toContain('data-compact-tile="1"');
        expect(ctxHtml).toContain('id="ctxLocateLargestBtn"');
        expect(ctxHtml).not.toMatch(/<button\b[^>]*>(?:(?!<\/button>)[\s\S])*<button\b/i);

        // 3 distinct Overview briefs & 0-session #ovRestoreSessionsBtn
        const b1 = buildDistinctOverviewBriefMarkdown('context', { sessionTitle: 'Demo', usedTokens: 120_000, limitTokens: 512_000 });
        const b2 = buildDistinctOverviewBriefMarkdown('handoff', { sessionTitle: 'Demo', usedTokens: 120_000, limitTokens: 512_000 });
        const b3 = buildDistinctOverviewBriefMarkdown('recovery', { sessionTitle: 'Demo', usedTokens: 120_000, limitTokens: 512_000 });
        expect(b1).not.toBe(b2);
        expect(b2).not.toBe(b3);
        expect(b1).not.toBe(b3);

        const emptyOverviewHtml = buildOverviewTabContent(null, [], null, 0, { state: 'empty' });
        expect(emptyOverviewHtml).toContain('id="ovRestoreSessionsBtn"');
        expect(emptyOverviewHtml).toContain('id="lockRootBtn"');
    });
});

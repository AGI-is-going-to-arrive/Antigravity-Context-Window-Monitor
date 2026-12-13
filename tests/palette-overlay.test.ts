import { resolve } from 'node:path';
import { Script, createContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { describe, expect, it } from 'vitest';
import {
    createCdpAmbientOverlayManager, serializeBoundedOverlayEnvelope, validateCompactFallbackEnvelope,
    type CdpClientLike, type CdpOverlayBoundedEnvelope, type CdpOverlayExtendedPayload,
} from '../src/app/cdp-injector';
import {
    CDP_COMPOSER_HOST_ID, CDP_RUNTIME_GLOBAL_KEY, CDP_TOPBAR_HOST_ID, CDP_OVERLAY_BUILD_ID,
    buildOverlayUpdateScript, getComposerOverlayCss, getTopBarOverlayCss, overlayPaint,
} from '../src/app/cdp-overlay-assets';
import type { CdpOverlayPayload } from '../src/app/sidecar-types';
import {
    decodeCompactFallbackEnvelope, validOverlayPaint, type CdpOverlayApplyResult,
    type CdpOverlayGlobalHandle, type CdpOverlayRuntimeToggles, type CdpOverlayWireEnvelope,
} from '../src/client/browser/cdp-overlay-types';
import { palettePresets, type PaletteOverrides, type PaletteView } from '../src/core/palette-profile';
import { resolveThemePalette, resolveThemeTokenPalette } from '../src/core/palette-resolver';
import { MiniElement } from './helpers/rich-tip-contract';

const enabled = { appComposerRingEnabled: true, appTopBarEnabled: true };
const id = 'u-abc12345';
const base = (slug: string): PaletteView => ({ activeId: slug, base: slug, rev: 8, light: {}, dark: {} });
const edit = (light: PaletteOverrides, dark: PaletteOverrides = {}): PaletteView =>
    ({ ...base('neon'), activeId: id, light, dark });
const custom = edit(
    { ring: '#562790', inner: '#006137', outer: '#8F252B', short: '#004080', week: '#006070' },
    { ring: '#EBC0FF', inner: '#70F2A5', outer: '#FFCEBD', short: '#AFDCFF', week: '#ABFBFF' },
);
const payload = (patch: Partial<CdpOverlayPayload> = {}): CdpOverlayPayload => ({
    updatedAt: '2026-01-01T00:00:00Z', language: 'en', modelName: 'Fixture', theme: 'light',
    contextUsedTokens: 240, contextEffectiveLimit: 1000, contextPct: 24,
    outputSpeedTps: null, avgOutputSpeedTps: null, isShortSample: false, ttftMs: null,
    recentCacheHitPct: null, avgCacheHitPct: null, turnCacheState: 'unknown', estCostUsd: null,
    inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, totalTokens: 0, cumulativeRecordedTokens: 0,
    tightestQuotaPct: null, quotaPools: [], paletteView: custom, ...patch,
});

// Compile only the live browser entry in memory. A previous generated bundle can
// still be on disk when this test runs during development.
const browser = buildSync({
    entryPoints: [resolve(__dirname, '../src/client/browser/cdp-overlay-main.ts')],
    bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'overlay',
    target: ['es2022', 'chrome120'], metafile: true,
});
const boot = new Script(browser.outputFiles[0].text + '\noverlay.mountCdpOverlayRuntime(config)');
const composerCss = getComposerOverlayCss();
const topBarCss = getTopBarOverlayCss();

class ElementStub extends MiniElement {
    shadowRoot?: ElementStub;
    readonly props = new Map<string, string>();
    constructor(tag: string) {
        super(tag);
        Object.assign(this.style, {
            setProperty: (k: string, v: string) => this.props.set(k, v),
            removeProperty: (k: string) => this.props.delete(k),
        });
    }
    attachShadow() { return this.shadowRoot = new ElementStub('shadow'); }
    get isConnected(): boolean { return this.tagName === 'HTML' || !!this.parentElement && (this.parentElement as ElementStub).isConnected; }
    get parentNode() { return this.parentElement; }
    get childNodes() { return this.children; }
    get firstChild() { return this.children[0] ?? null; }
    get nextSibling() {
        const siblings = this.parentElement?.children;
        return siblings?.[siblings.indexOf(this) + 1] ?? null;
    }
    insertBefore(node: MiniElement, before: MiniElement | null) {
        node.remove();
        node.parentElement = this;
        this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, node);
        return node;
    }
    removeChild(node: MiniElement) { node.remove(); return node; }
    replaceChildren(...nodes: MiniElement[]) {
        for (const node of this.children) { node.remove(); }
        for (const node of nodes) { this.appendChild(node); }
    }
}

function hub() {
    const html = new ElementStub('html');
    const body = html.appendChild(new ElementStub('body'));
    const footer = body.appendChild(new ElementStub('div'));
    footer.className = 'agy-composer-footer';
    footer.appendChild(new ElementStub('div')).appendChild(new ElementStub('button')).textContent = 'Turbo';
    const toolbar = body.appendChild(new ElementStub('div'));
    toolbar.setAttribute('data-testid', 'pane-titlebar-toolbar');
    toolbar.appendChild(new ElementStub('button')).setAttribute('data-testid', 'toggle-aux-sidebar');
    const events = { addEventListener() {}, removeEventListener() {} };
    const get = (id: string) => html.querySelector('#' + id) as ElementStub;
    let forced = false;
    const win = {
        ...events, innerWidth: 1440, innerHeight: 900,
        getComputedStyle: () => ({ backgroundColor: 'rgb(22, 22, 22)' }),
        matchMedia: (query: string) => ({ matches: forced && query === '(forced-colors: active)', ...events }),
    };
    const ctx = createContext({
        window: win, navigator: { platform: 'MacIntel', userAgent: 'Fixture' }, atob,
        setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
        document: {
            ...events, documentElement: html, body, getElementById: get,
            createElement: (tag: string) => new ElementStub(tag),
            createElementNS: (_ns: string, tag: string) => new ElementStub(tag),
            createTextNode: (textContent: string) => Object.assign(new ElementStub('#text'), { textContent }),
            querySelector: (s: string) => html.querySelector(s), querySelectorAll: (s: string) => html.querySelectorAll(s),
        },
        config: {
            globalKey: CDP_RUNTIME_GLOBAL_KEY, scriptVersion: '2', buildId: 'fixture',
            composerHostId: CDP_COMPOSER_HOST_ID, topBarHostId: CDP_TOPBAR_HOST_ID, composerCss, topBarCss,
        },
    });
    boot.runInContext(ctx);
    const runtime: CdpOverlayGlobalHandle = ctx.window[CDP_RUNTIME_GLOBAL_KEY];
    const hosts = () => [get(CDP_COMPOSER_HOST_ID), get(CDP_TOPBAR_HOST_ID)];
    function show(input: CdpOverlayExtendedPayload, compact = false) {
        const business = serializeBoundedOverlayEnvelope(compact ? { ...input, modelName: '长'.repeat(900) } : input);
        expect('compactFallback' in business).toBe(compact);
        expect(Buffer.byteLength(JSON.stringify(business))).toBeLessThanOrEqual(compact ? 640 : 1842);
        const script = buildOverlayUpdateScript(business, enabled, { paint: overlayPaint(input) });
        const result: CdpOverlayApplyResult = new Script(script).runInContext(ctx);
        expect(result).toMatchObject({ ok: true, composerMounted: true, topBarMounted: true, compactFallback: compact });
        return hosts().map(host => host.shadowRoot!);
    }
    return { runtime, hosts, show, html, body, force: (value: boolean) => { forced = value; } };
}

describe('Palette projection into CDP shadow hosts', () => {
    it('renders both polarities, print grounds and texture series without importing a preset library', () => {
        expect(Object.keys(browser.metafile.inputs).join(' ')).not.toMatch(/palette-(profile|resolver)|monitor-colors/);
        expect(palettePresets).toHaveLength(36);
        const app = hub();
        const flat = Object.fromEntries(['ink', 'track', 'paper', 'meter', 'inner', 'outer', 'ring', 'week', 'short']
            .map(key => [key, '#777777']));
        for (const view of [...palettePresets.map(p => base(p.id)), custom, edit(flat, flat)]) {
            for (const theme of ['light', 'dark', 'paper', 'ink', 'hc-light', 'hc-dark'] as const) {
                for (const pattern of [false, true]) {
                    const label = [view.activeId, theme, pattern].join('/');
                    app.show(payload({ effectiveTheme: theme, a11yPatternOverlay: pattern, paletteView: view }));
                    const c = resolveThemePalette(view, theme, pattern);
                    const week = resolveThemePalette(view, theme, pattern, 'week');
                    for (const host of app.hosts()) {
                        expect(host.getAttribute('data-acm-theme'), label).toBe(theme);
                        expect(host.getAttribute('data-a11y-pattern'), label).toBe(String(pattern));
                        const paints = Object.fromEntries([...host.props].filter(([key]) => /^--(ed-|c\d)/.test(key)));
                        const projected = view.activeId !== 'neon' && !theme.startsWith('hc-');
                        expect(host.hasAttribute('data-acm-paint'), label).toBe(projected);
                        expect(paints, label).toEqual(!projected ? {} : {
                            '--ed-surface': c.paper, '--ed-surface-well': c.pane, '--ed-surface-active': c.soft,
                            '--ed-border': c.line, '--ed-control-border': c.stripe, '--ed-focus': c.focus,
                            '--ed-ink': c.ink, '--ed-ink-secondary': c.sub, '--ed-ink-muted': c.muted,
                            '--ed-accent': c.accent, '--ed-highlight': c.highlight, '--ed-track': c.track,
                            '--ed-meter': c.meter, '--ed-short': c.short, '--ed-week': c.week, '--ed-ring': c.ring,
                            '--ed-inner': c.inner, '--ed-outer': c.outer, '--ed-outer-week': week.outer,
                            '--c1': c.c1, '--c2': c.c2, '--c3': c.c3, '--c4': c.c4, '--c5': c.c5, '--c6': c.c6,
                            '--ed-good-text': c.ok, '--ed-warn-text': c.retry, '--ed-warn': c.warning,
                            '--ed-danger': c.critical, '--ed-unknown': c.unknown,
                        });
                    }
                }
            }
        }
        for (const node of [app.html, app.body]) {
            expect((node as ElementStub).props.size).toBe(0);
            expect(node.hasAttribute('data-acm-paint')).toBe(false);
        }
    });
});

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const auth = { bridgeUrl: 'http://127.0.0.1:45678', bridgeToken: 'b'.repeat(64) };

describe('Overlay geometry and precedence', () => {
    it('respects the sample scope on each refresh without losing the legacy speed fallback', () => {
        const app = hub();
        const [composer, bar] = app.show(payload({ outputSpeedTps: 84.7 }));
        const speed = bar.querySelector('[data-view="speed"]')!;
        speed.click();
        for (const [scope, tps, expected] of [
            ['latest_call', 248.3, '248.3 tok/s'], ['conversation_weighted', 76, '76.0 tok/s'],
            ['none', null, '—'], [undefined, null, '84.7 tok/s'],
        ] as const) {
            app.show(payload({ speedSampleScope: scope, displaySpeedTps: tps, outputSpeedTps: 84.7 }));
            expect(speed.textContent).toBe(expected === '—' ? '— tok/s' : expected);
            expect(bar.querySelector('.acm-qp-hero-value')?.textContent).toBe(expected);
            expect(composer.querySelector('.acm-kv')?.querySelector('.acm-v')?.textContent).toBe(expected);
        }
    });

    it('keeps full swarm counts on both surfaces when worker details are omitted, then clears old target data', () => {
        const app = hub();
        const data: CdpOverlayExtendedPayload = {
            ...payload(),
            swarmSummary: { activeCount: 7, totalCount: 9, members: [] },
            v2: {
                handleGen: 3, topBarDensity: 'detailed', topBarCostScope: 'session', effectiveTheme: 'ink',
                a11yPatternOverlay: false, copyRegister: 'plain', contextWarnPct: 65, contextCriticalPct: 85,
                cacheState: { providerModel: 'gemini_implicit_lru', band: 'high', lastHitPct: 95, idleSec: 3, remSec: 70 },
                contextMini: null, quotaPace: null, recentCallsSparkline: [], omittedWorkerCount: 8,
                swarmWorkers: [{ memberHandle: 'w0', state: 'working', name: 'First', ctxPct: 24, modelShort: 'Fixture' }],
            },
        };
        const [composer, bar] = app.show(data);
        const team = bar.querySelector('[data-team-pill]')!;
        team.click();
        expect(team.textContent).toBe('7/9');
        for (const shadow of [composer, bar]) {
            expect(shadow.querySelector('.acm-swarm-sec')?.querySelector('.acm-swarm-head')?.textContent).toContain('7/9 active');
        }
        app.show({ ...data, swarmSummary: null });
        expect(team.textContent).toBe('—/9');
        app.show(payload({ subjectCascadeId: 'other' }));
        expect(team.textContent).toBe('');
        expect(team.hasAttribute('aria-label')).toBe(false);
        expect(bar.querySelector('[data-cost-scope]')).toBeNull();
        expect(bar.querySelector('[data-cache-band]')).toBeNull();
        expect(composer.querySelector('[data-empirical-band]')).toBeNull();
        for (const shadow of [composer, bar]) { expect(shadow.querySelector('[data-member-handle]')).toBeNull(); }
    });

    it('uses seven data segments and matching legend slots when a context breakdown is available', () => {
        const app = hub();
        for (const pattern of [false, true]) {
            const [composer] = app.show({
                ...payload(), v2: {
                    handleGen: 2, topBarDensity: 'detailed', topBarCostScope: 'today', effectiveTheme: 'ink',
                    a11yPatternOverlay: pattern, copyRegister: 'plain', contextWarnPct: 65, contextCriticalPct: 85,
                    cacheState: { providerModel: 'gemini_implicit_lru', band: 'high', lastHitPct: 90, idleSec: 3, remSec: 70 },
                    contextMini: {
                        basis: 'compaction', headroomTurns: null, longCtx200kRefPct: null, billingTierPct: null,
                        compactionPct: 24, partsPct: [5, 2, 3, 1, 4, 4, 5, 76],
                        top3: [{ label: 'Fixture', slot: 7, tokK: 5 }],
                    },
                    quotaPace: null, recentCallsSparkline: [], swarmWorkers: [], omittedWorkerCount: 0,
                },
            });
            expect(composer.querySelector('.acm-ring-arc')!.style.display).toBe('none');
            const segments = composer.querySelectorAll('.acm-ring-seg');
            expect(segments).toHaveLength(7);
            segments.forEach((seg, i) => {
                expect(seg.getAttribute('stroke')).toBe('var(--c' + (i + 1) + ')');
                expect(seg.getAttribute('stroke-dasharray')).not.toMatch(/^0 /);
            });
            expect(composer.querySelector('.acm-top3-swatch')!.style.background).toBe(segments[6].getAttribute('stroke'));
            const fills = composer.querySelectorAll('[data-part-slot]').map(node => node.getAttribute('fill'));
            expect(fills).toHaveLength(8);
            expect(fills[1]).toBe(pattern ? 'url(#acm-pat-sage)' : 'var(--c2)');
            expect(fills[7]).toBe(pattern ? 'url(#acm-pat-free)' : 'var(--ed-surface-active)');
        }
        const [composer] = app.show(payload());
        expect(composer.querySelector('.acm-ring-arc')!.style.display).toBe('');
        expect(composer.querySelector('.acm-ring-segments')!.style.display).toBe('none');
    });

    it('keeps sibling rings on B35 when editing one textured Neon print role', () => {
        const app = hub();
        const changed: string[] = [];
        for (const [role, fallback] of Object.entries({
            ring: 'ed-meter', inner: 'ed-meter', outer: 'ed-short', 'outer-week': 'ed-week',
            meter: 'c1', short: 'c5', week: 'c2',
        })) {
            expect(composerCss).toContain(`--ed-${role}: var(--${fallback});`);
        }
        for (const theme of ['paper', 'ink'] as const) {
            const tokens = resolveThemeTokenPalette(theme, true);
            app.show(payload({ paletteView: base('neon'), effectiveTheme: theme, a11yPatternOverlay: true }));
            for (const host of app.hosts()) { expect(host.hasAttribute('data-acm-paint')).toBe(false); }
            // Default print aliases are meter -> c1, short -> c5, week -> c2.
            const prior = { ring: tokens.c1, inner: tokens.c1, outer: tokens.c5, 'outer-week': tokens.c2 };
            for (const role of ['inner', 'outer', 'ring'] as const) {
                const view = edit({ [role]: '#532280' }, { [role]: '#F1D4FF' });
                app.show(payload({ paletteView: view, effectiveTheme: theme, a11yPatternOverlay: true }));
                const [composer, top] = app.hosts();
                for (const [key, before] of Object.entries(prior)) {
                    const host = key === 'ring' ? top : composer;
                    const after = host.props.get('--ed-' + key) ?? before;
                    const edited = key === role || (role === 'outer' && key === 'outer-week');
                    if (edited) { expect(after).toBe(theme === 'paper' ? '#532280' : '#F1D4FF'); }
                    else if (after !== before) { changed.push([theme, role, key, before, after].join('/')); }
                }
            }
        }
        expect(changed).toEqual([]);
    });

    it('uses distinct ring, inner and outer slots and gives alerts the last word', () => {
        expect(topBarCss).toMatch(/\[data-view="context"\] \.acm-mini-arc[^{}]*{\s*stroke: var\(--ed-ring\)/);
        expect(composerCss).toMatch(/\.acm-ring-arc\s*{[^}]*stroke: var\(--ed-inner\)/);
        expect(composerCss).toMatch(/\.acm-ring-quota-arc\s*{[^}]*stroke: var\(--quota-color/);
        for (const [win, outer, series] of [['5h', 'outer', 'short'], ['7d', 'outer-week', 'week']]) {
            expect(composerCss).toContain(`.acm-ring-quota-arc[data-quota-horizon="${win}"] { --quota-color: var(--ed-${outer});`);
            expect(topBarCss).toContain(`[data-quota-horizon="${win}"] { --quota-color: var(--ed-${series});`);
        }
        for (const tone of ['warn', 'danger']) {
            for (const arc of ['ring-arc', 'ring-quota-arc', 'mini-arc']) {
                expect(arc === 'mini-arc' ? topBarCss : composerCss).toContain(`.acm-${arc}.is-${tone} { stroke: var(--ed-${tone});`);
            }
        }
        const app = hub();
        for (const key of ['ring', 'inner', 'outer'] as const) {
            const view = edit({ [key]: '#542483' });
            app.show(payload({ paletteView: view }));
            for (const { props } of app.hosts()) {
                const get = (name: string) => props.get('--ed-' + name);
                expect(get('ring')).toBe(key === 'ring' ? '#542483' : get('meter'));
                expect(get('inner')).toBe(key === 'inner' ? '#542483' : get('meter'));
                expect(get('outer')).toBe(key === 'outer' ? '#542483' : get('short'));
                expect(get('outer-week')).toBe(key === 'outer' ? '#542483' : get('week'));
            }
        }
    });

    it.each([false, true])('isolates the limiting outer ring from the selected window and direction (compact=%s)', compact => {
        const app = hub();
        for (const limit of ['5h', '7d'] as const) {
            for (const direction of ['remaining', 'used'] as const) {
                for (const mode of ['5h', '7d', 'tightest'] as const) {
                    const selected = mode === 'tightest' ? limit : mode;
                    const data = payload({
                        sessionQuota5hPct: limit === '5h' ? 22 : 75, sessionQuotaWeeklyPct: limit === '7d' ? 22 : 75,
                        quotaWindowMode: mode, quotaDirectionMode: direction,
                    });
                    const [composer, top] = app.show(data, compact);
                    const outer = composer.querySelector('.acm-ring-quota-arc')!;
                    const pill = top.querySelector('[data-view="quota"]')!;
                    const mini = pill.querySelector('.acm-mini-arc')!;
                    const remaining = selected === limit ? 22 : 75;
                    const shown = direction === 'remaining' ? remaining : 100 - remaining;
                    expect(outer.getAttribute('data-quota-horizon')).toBe(limit);
                    expect(outer.classList.contains('is-warn')).toBe(true);
                    expect(outer.getAttribute('stroke-dashoffset')).toBe((2 * Math.PI * 14 * .22).toFixed(2));
                    expect(mini.getAttribute('data-quota-horizon')).toBe(selected);
                    expect(mini.classList.contains('is-warn')).toBe(selected === limit);
                    expect(mini.getAttribute('stroke-dashoffset')).toBe((2 * Math.PI * 5.4 * (1 - shown / 100)).toFixed(2));
                    expect(pill.getAttribute('data-quota-direction')).toBe(direction);
                    expect(pill.getAttribute('aria-label')).toContain(shown + '%');
                }
            }
        }
    });

    it.each([false, true])('clears warning and critical marks on unknown readings (compact=%s)', compact => {
        const app = hub();
        for (const [pct, tone] of [[65, 'warn'], [85, 'danger'], [104, 'danger'], [null, ''], [24, '']] as const) {
            const [composer, top] = app.show(payload({
                contextPct: pct ?? 0, isIncomplete: pct === null, tightestQuotaWindowTag: '7d',
                tightestQuotaPct: pct === null ? null : Math.max(0, 100 - pct),
            }), compact);
            const context = top.querySelector('[data-view="context"]')!;
            const quota = top.querySelector('[data-view="quota"]')!;
            const arcs = [composer.querySelector('.acm-ring-arc')!, composer.querySelector('.acm-ring-quota-arc')!,
                context.querySelector('.acm-mini-arc')!, quota.querySelector('.acm-mini-arc')!];
            for (const arc of arcs) {
                expect(arc.classList.contains('is-warn')).toBe(tone === 'warn');
                expect(arc.classList.contains('is-danger')).toBe(tone === 'danger');
            }
            expect(composer.querySelector('.acm-ring-pct')!.textContent).toBe(pct === null ? '—' : pct >= 100 ? '99+' : String(pct));
            expect(context.getAttribute('aria-label')).toContain(pct === null ? 'Unknown' : pct + '%');
            if (pct === null) {
                expect(quota.querySelector('span')!.textContent).toBe('—');
                expect(arcs[1].getAttribute('stroke-dashoffset')).toBe((2 * Math.PI * 14).toFixed(2));
            }
        }
    });

    it.each([false, true])('uses host polarity for HC unless an HC theme is explicit (compact=%s)', compact => {
        const app = hub();
        for (const [hostMode, opposite, print] of [['dark', 'light', 'paper'], ['light', 'dark', 'ink']] as const) {
            app.body.className = 'vscode-' + hostMode;
            for (const effectiveTheme of [undefined, print, opposite]) {
                app.show(payload({ theme: opposite, effectiveTheme, highContrast: true }), compact);
                for (const host of app.hosts()) {
                    expect(host.getAttribute('data-acm-theme')).toBe('hc-' + hostMode);
                    expect(host.hasAttribute('data-acm-paint')).toBe(false);
                }
            }
            app.force(true);
            app.show(payload({ theme: opposite, effectiveTheme: print }), compact);
            expect(app.runtime.getStatus().effectiveTheme).toBe('hc-' + hostMode);
            app.show(payload({ effectiveTheme: `hc-${opposite}` }), compact);
            expect(app.runtime.getStatus().effectiveTheme).toBe('hc-' + opposite);
            app.force(false);
            app.body.setAttribute('data-vscode-theme-kind', hostMode === 'dark' ? 'vscode-high-contrast-light' : 'vscode-high-contrast');
            app.show(payload({ effectiveTheme: hostMode }), compact);
            expect(app.runtime.getStatus().effectiveTheme).toBe('hc-' + opposite);
            app.body.removeAttribute('data-vscode-theme-kind');
        }
    });

    it.each([false, true])('restores the correct automatic print polarity after HC and clears unedited Neon (compact=%s)', compact => {
        const app = hub();
        const auto = payload({ theme: 'auto', autoThemePair: 'paper-ink', a11yPatternOverlay: true });
        for (const [mode, print] of [['light', 'paper'], ['dark', 'ink']] as const) {
            app.body.className = 'vscode-' + mode;
            app.show(auto, compact);
            const color = resolveThemePalette(custom, print, true).inner;
            for (const forced of [true, false]) {
                app.force(forced);
                expect(app.runtime.applyState(null, enabled).ok).toBe(true);
                for (const host of app.hosts()) {
                    expect(host.getAttribute('data-acm-theme')).toBe(forced ? 'hc-' + mode : print);
                    expect(host.props.get('--ed-inner')).toBe(forced ? undefined : color);
                    expect(host.hasAttribute('data-acm-paint')).toBe(!forced);
                }
            }
            app.show({ ...auto, cdpOverlayHighContrast: true }, compact);
            for (const host of app.hosts()) { expect(host.hasAttribute('data-acm-paint')).toBe(false); }
            app.show({ ...auto, paletteView: edit(custom.light) }, compact);
            for (const host of app.hosts()) { expect(host.hasAttribute('data-acm-paint')).toBe(mode === 'light'); }
            app.show({ ...auto, paletteView: base('neon') }, compact);
            for (const host of app.hosts()) { expect(host.props.has('--ed-inner')).toBe(false); }
        }
    });
});

describe('Palette wire boundaries', () => {
    it('preserves the 1842/640 UTF-8 ceilings and adds at most 256 bytes to toggles, with no profile or state', () => {
        const source = {
            ...payload(auth), modelName: '合成',
            paletteProfile: { items: [{ name: 'PrivateName', status: 'PrivateStatus' }] }, paint: 'PrivatePaint',
        };
        const script = buildOverlayUpdateScript(source, enabled);
        expect(script).not.toMatch(/Private|paletteView|paletteProfile|u-abc12345|activeId|#562790/);
        const calls: CdpOverlayRuntimeToggles[] = [];
        new Script(script).runInNewContext({ window: { [CDP_RUNTIME_GLOBAL_KEY]: {
            applyState: (_data: unknown, options: CdpOverlayRuntimeToggles) => calls.push(options),
        } } });
        expect(calls).toHaveLength(1);
        expect(calls[0].paint).toMatch(/^1[A-Za-z0-9+/]{240}$/);
        expect(bytes(calls[0]) - bytes(enabled)).toBeLessThanOrEqual(256);
        const size = bytes(serializeBoundedOverlayEnvelope(source));
        const at = (n: number) => serializeBoundedOverlayEnvelope({ ...source, modelName: '合成' + 'x'.repeat(n - size) });
        const full = at(1842);
        expect(bytes(full)).toBe(1842);
        expect(full).not.toHaveProperty('compactFallback');
        expect(bytes(at(1843))).toBeLessThan(1843);
        const compact = at(5000);
        expect(compact).toMatchObject({ compactFallback: true, authMode: 'bridge', ...auth });
        expect(bytes(compact)).toBeLessThanOrEqual(640);
        for (const value of [full, compact]) {
            expect(JSON.stringify(value)).not.toMatch(/Private|palette|paint|u-abc12345|activeId/i);
        }
        const fit = { ...compact, bridgeUrl: auth.bridgeUrl + '/' + 'x'.repeat(639 - bytes(compact)) };
        expect(bytes(fit)).toBe(640);
        expect(validateCompactFallbackEnvelope(fit)).toEqual(fit);
        expect(decodeCompactFallbackEnvelope(fit)).toEqual(fit);
        for (const bad of [{ ...fit, bridgeUrl: fit.bridgeUrl + 'x' }, { ...compact, bridgeToken: undefined },
            ...['paint', 'paletteProfile', 'paletteView'].map(key => ({ ...compact, [key]: 'private' }))]) {
            expect(() => validateCompactFallbackEnvelope(bad)).toThrow();
            expect(decodeCompactFallbackEnvelope(bad)).toBeNull();
        }
    });

    it('fails closed on invalid colors, malformed paint and misplaced fields, and resets on token changes', () => {
        const app = hub();
        const { paletteView: _private, ...data } = payload(auth);
        const valid = overlayPaint(payload())!;
        expect(overlayPaint(payload({ paletteView: base('pop') }))).not.toBeNull();
        for (const view of [undefined, base('not-a-preset'), { ...custom, rev: -1 }]) {
            app.show(payload());
            const invalid = payload({ paletteView: view });
            expect(overlayPaint(invalid)).toBeNull();
            app.show(invalid);
            for (const host of app.hosts()) { expect(host.hasAttribute('data-acm-paint')).toBe(false); }
        }
        for (const invalid of ['#112233;url(x)', '#123', '#11223300', 'red', '#12345G', '#123456\n']) {
            const input = payload({ paletteView: edit({ inner: invalid }, custom.dark) });
            expect(overlayPaint(input)).toBeNull();
            expect(buildOverlayUpdateScript(input, enabled)).not.toContain(invalid);
        }
        for (const value of ['2' + valid.slice(1), valid.slice(1), valid + 'A', valid.slice(0, -1) + '!',
            valid.slice(0, -1) + '\n', '1' + '中'.repeat(240), {}, ['bad']]) {
            app.show(payload(auth));
            expect(validOverlayPaint(value)).toBe(false);
            app.runtime.applyState(null, { ...enabled, paint: value as string });
            for (const host of app.hosts()) { expect(host.hasAttribute('data-acm-paint')).toBe(false); }
        }
        app.show(payload(auth));
        for (const field of ['paint', 'paletteView', 'paletteProfile']) {
            const bad = { ...data, [field]: valid } as CdpOverlayWireEnvelope;
            expect(app.runtime.applyState(bad, { ...enabled, paint: null }).ok).toBe(false);
        }
        for (const host of app.hosts()) { expect(host.hasAttribute('data-acm-paint')).toBe(true); }
        expect(app.runtime.applyState({ bridgeUrl: auth.bridgeUrl, bridgeToken: 'c'.repeat(64) }, enabled).ok).toBe(true);
        for (const host of app.hosts()) { expect(host.hasAttribute('data-acm-paint')).toBe(false); }
        expect(JSON.stringify(app.runtime.getStatus())).not.toMatch(/paint|palette|abc12345|Private/i);
    });

    it('scopes confirmed colors to each grant and resends after a negative reply, rebootstrap and reconnect', async () => {
        // Every discovery, launcher, socket and bridge dependency is in memory.
        const origins = ['https://127.0.0.1:49001', 'https://127.0.0.1:49002'];
        const views = [custom, edit({ inner: '#004477' })];
        type Update = { data: CdpOverlayBoundedEnvelope; opts: CdpOverlayRuntimeToggles };
        const sent: Update[][] = [[], []];
        const latest = (i: number) => sent[i].at(-1)!;
        let reply = 'ok';
        const manager = createCdpAmbientOverlayManager({
            platform: 'darwin', env: {},
            inspectHostProcess: () => ({ found: true, hasRemoteDebuggingFlag: true }),
            inspectLauncher: () => ({
                supported: false, installed: false, platform: 'darwin', launcherPath: '', displayName: '',
                targetAppFound: false, safeTerminalCommand: '', noteEn: '', noteZh: '',
            }),
            discoverActivePort: () => ({ port: 9444, wsPath: '/devtools/browser/test', filePath: 'fixture' }),
            fetchTargets: async () => origins.map((origin, i) => ({
                id: 'hub' + i, type: 'page', title: 'Antigravity', url: origin + '/',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9444/devtools/page/hub' + i,
            })),
            createBridge: async () => ({
                url: auth.bridgeUrl, port: 45678, token: auth.bridgeToken, setAllowedOrigin() {}, async close() {},
            }),
            payloadForTarget(target, common) {
                const i = Number(target.slice(-1));
                const scoped = { ...common, modelName: i ? '测'.repeat(1200) : 'Fixture' };
                return Object.defineProperty(scoped, 'paletteView', { value: views[i], enumerable: false });
            },
            connectClient: async (url): Promise<CdpClientLike> => {
                const i = Number(url.slice(-1));
                const origin = origins[i];
                let isOpen = true;
                const window = { location: { origin }, [CDP_RUNTIME_GLOBAL_KEY]: {
                    buildId: CDP_OVERLAY_BUILD_ID,
                    applyState(data: CdpOverlayBoundedEnvelope, opts: CdpOverlayRuntimeToggles) {
                        sent[i].push({ data, opts });
                        const result = i === 0 ? reply : 'ok';
                        if (i === 0) { reply = 'ok'; }
                        return { ok: result === 'ok', missingRuntime: result === 'reload', origin };
                    },
                } };
                return {
                    get isOpen() { return isOpen; },
                    async send<T>() { return {} as T; },
                    async evaluate<T>(script: string) {
                        return script.includes('return rt.applyState(')
                            ? new Script(script).runInNewContext({ window }) : { ok: true, origin } as T;
                    },
                    async close() { isOpen = false; },
                };
            },
        });
        const send = () => manager.updatePayload(payload(auth));
        try {
            await manager.setToggles(enabled);
            await send();
            const first = [latest(0), latest(1)];
            const expected = views.map(paletteView => overlayPaint(payload({ paletteView })));
            expect(expected[0]).not.toEqual(expected[1]);
            for (const [i, { data, opts }] of first.entries()) {
                expect('compactFallback' in data).toBe(i === 1);
                expect(opts.paint).toBe(expected[i]);
                expect(data.bridgeToken).not.toBe(auth.bridgeToken);
                expect(manager.validateBridgeGrant(data.bridgeToken!, origins[i])).toBe(true);
                expect(manager.validateBridgeGrant(data.bridgeToken!, origins[1 - i])).toBe(false);
            }
            await send();
            for (const i of [0, 1]) { expect(latest(i).opts).not.toHaveProperty('paint'); }
            views[0] = edit({ inner: '#472353' });
            const next = overlayPaint(payload({ paletteView: views[0] }));
            reply = 'reject';
            await send();
            expect(latest(0).opts.paint).toBe(next);
            await send();
            expect(latest(0).opts.paint).toBe(next);
            reply = 'reload';
            await send();
            expect(sent[0].at(-2)!.opts).not.toHaveProperty('paint');
            expect(latest(0).opts.paint).toBe(next);
            expect(latest(0).data.bridgeToken).not.toBe(first[0].data.bridgeToken);
            expect(manager.validateBridgeGrant(first[0].data.bridgeToken!, origins[0])).toBe(false);
            expect(latest(1).data.bridgeToken).toBe(first[1].data.bridgeToken);
            expect(latest(1).opts).not.toHaveProperty('paint');
            await manager.setToggles({ appComposerRingEnabled: false, appTopBarEnabled: false });
            expect(manager.getActiveGrants()).toHaveLength(0);
            const previous = [latest(0), latest(1)];
            await manager.setToggles(enabled);
            for (const i of [0, 1]) {
                expect(latest(i).data.bridgeToken).not.toBe(previous[i].data.bridgeToken);
                expect(manager.validateBridgeGrant(previous[i].data.bridgeToken!, origins[i])).toBe(false);
            }
            expect(latest(0).opts.paint).toBe(next);
            expect(latest(1).opts.paint).toBe(expected[1]);
            views[0] = base('neon');
            await send();
            expect(latest(0).opts.paint).toBeNull();
            expect(latest(1).opts).not.toHaveProperty('paint');
            for (const { data, opts } of sent.flat()) {
                expect(bytes(data)).toBeLessThanOrEqual('compactFallback' in data ? 640 : 1842);
                expect(bytes(opts) - bytes(enabled)).toBeLessThanOrEqual(256);
                expect(JSON.stringify(data)).not.toMatch(/palette|abc12345|paint/i);
            }
        } finally {
            await manager.dispose();
        }
    });
});

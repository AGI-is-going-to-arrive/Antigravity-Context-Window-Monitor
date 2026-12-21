import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountCdpOverlayRuntime } from '../src/client/browser/cdp-overlay-main';
import type {
    CdpOverlayGlobalHandle, CdpOverlayRuntimePayload, CdpOverlayWireEnvelope,
} from '../src/client/browser/cdp-overlay-types';
import { createFakeDomContext } from './helpers/overlay-dom';

const gemini = {
    poolKey: 'gemini', label: 'Gemini', isCurrentSessionModel: true, windowTag: '5h',
    remainingPct: 96, weeklyRemainingPct: 95, elapsedPct: 50, weeklyElapsedPct: 25,
    fiveHourCompactValueText: '$12', weeklyCompactValueText: '$69',
};
const premium = {
    poolKey: 'premium', label: 'Premium', windowTag: '5h', remainingPct: 99, weeklyRemainingPct: 83,
    weeklyElapsedPct: 75, weeklyCompactValueText: '$28',
};
const dual: CdpOverlayRuntimePayload = {
    language: 'en', quotaWindowMode: '5h', quotaPools: [gemini, premium], cdpOverlayTopBarQuotaMode: 'dual',
    sessionQuota5hPct: 96, tightestQuotaPct: 83, tightestQuotaWindowTag: '7d', tightestQuotaPoolKey: 'premium',
};

let mounted: CdpOverlayGlobalHandle | undefined;

function mount() {
    const { win, doc, ctx } = createFakeDomContext();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', ctx.navigator);
    mountCdpOverlayRuntime({
        globalKey: 'fixture', buildId: 'fixture', scriptVersion: 'fixture',
        composerHostId: 'composer', topBarHostId: 'top', composerCss: '', topBarCss: '',
    });
    const runtime = win.fixture as CdpOverlayGlobalHandle;
    mounted = runtime;
    function update(data: CdpOverlayWireEnvelope) {
        const result = runtime.applyState(data, { appTopBarEnabled: true, appComposerRingEnabled: true });
        expect(result).toMatchObject({ ok: true, topBarMounted: true, composerMounted: true });
    }
    update(dual);
    const bar = doc.getElementById('top')!.shadowRoot!;
    const pill = bar.querySelector('[data-view="quota"]')!;
    const ring = pill.querySelector('.acm-mini-arc')!;
    const composer = doc.getElementById('composer')!.shadowRoot!.querySelector('.acm-ring-quota-arc')!;
    const summary = () => bar.querySelector('[data-topbar-quota-summary]')?.textContent;
    return { bar, pill, ring, composer, summary, update, win, runtime };
}

afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('Top bar quota display', () => {
    it('uses the lower raw remaining percentage for the single ring, its estimate and its time mark', () => {
        const { pill, ring, composer, summary, update } = mount();
        expect(pill.collectText()).toContain('96% 5h | 83% wk');
        expect(pill.getAttribute('aria-label')).toMatch(/All pools.*Gemini.*96%.*Premium.*83%.*ring/);
        expect(ring.getAttribute('data-quota-horizon')).toBe('7d');
        expect(ring.getAttribute('stroke-dashoffset')).toBe((2 * Math.PI * 5.4 * 0.17).toFixed(2));
        const tick = pill.querySelector('.q-elapsed-core')!;
        expect(tick.getAttribute('x1')).toBe('11.20'); // 25% of the week left.
        const outer = composer.getAttribute('stroke-dashoffset');
        update({ ...dual, quotaDirectionMode: 'used', showQuotaValue: true });
        expect(pill.collectText()).toContain('4% 5h | 17% wk · $28');
        expect(tick.getAttribute('x1')).toBe('2.80');
        expect(ring.getAttribute('stroke-dashoffset')).toBe((2 * Math.PI * 5.4 * 0.83).toFixed(2));
        update({ ...dual, cdpOverlayTopBarQuotaScope: 'current', showQuotaValue: true });
        expect(summary()).toMatch(/Current session.*Gemini.*95%.*\$69/);
        expect(pill.collectText()).not.toContain('$28');
        expect(composer.getAttribute('stroke-dashoffset')).toBe(outer);
        expect(composer.getAttribute('data-quota-horizon')).toBe('7d');
    });

    it('distinguishes a weekly zero from no reading and clears every stale indicator without remounting', () => {
        const { bar, pill, ring, summary, update } = mount();
        const scoped = { ...dual, cdpOverlayTopBarQuotaScope: 'gemini', language: 'zh', showQuotaValue: true } as const;
        update({ ...scoped, quotaPools: [{ ...gemini, remainingPct: null, weeklyRemainingPct: 0 }, premium] });
        expect(pill.collectText()).toContain('0% wk');
        expect(pill.collectText()).not.toContain('|');
        expect(ring.classList.contains('is-danger')).toBe(true);
        expect(pill.getAttribute('aria-label')).toContain('每周配额剩余');
        pill.click();
        update({ ...scoped, quotaPools: [premium] });
        expect(pill.collectText()).toBe('—');
        expect(summary()).toContain('暂无数据');
        expect(pill.getAttribute('aria-label')).not.toMatch(/%|\$|短线/);
        expect(ring.getAttribute('stroke-dashoffset')).toBe(ring.getAttribute('stroke-dasharray'));
        expect(ring.classList.contains('is-danger')).toBe(false);
        expect(pill.querySelector('.q-elapsed')!.style.display).toBe('none');
        expect(bar.querySelector('.acm-pool-name')?.textContent).toBe('Premium');
        expect(pill.getAttribute('aria-expanded')).toBe('true');
        update({ ...dual, cdpOverlayTopBarQuotaMode: 'follow', cdpOverlayTopBarQuotaScope: 'all' });
        expect(bar.querySelector('[data-view="quota"]')).toBe(pill);
        expect(pill.getAttribute('data-quota-window')).toBe('5h');
        expect(pill.getAttribute('data-quota-scope')).toBeNull();
        expect(pill.collectText()).toContain('96% 5-hour quota remaining');
        expect(summary()).toBeUndefined();
    });

    it('does not infer a time mark or amount from a different pool with matching numbers', () => {
        const { pill, update } = mount();
        update({
            ...dual, cdpOverlayTopBarQuotaScope: 'premium', quotaWindowMode: '7d', cdpOverlayTopBarQuotaMode: 'follow',
            quotaPools: [gemini, { ...premium, weeklyElapsedPct: null, weeklyCompactValueText: '' }],
            showQuotaValue: true, primaryCompactValueText: '$69',
            v2: {
                handleGen: 1, topBarDensity: 'minimal', topBarCostScope: 'session', effectiveTheme: 'dark',
                a11yPatternOverlay: false, copyRegister: 'plain', contextWarnPct: 65, contextCriticalPct: 85,
                cacheState: { providerModel: 'unreported', band: 'unknown', lastHitPct: null, idleSec: null, remSec: null },
                contextMini: null, recentCallsSparkline: [], swarmWorkers: [], omittedWorkerCount: 0,
                quotaPace: { win: '7d', dir: 'remaining', primaryPct: 83, usedPct: 17, elapsedPct: 30, paceDeltaPct: 0, resetText: '' },
            },
        });
        expect(pill.collectText()).toContain('83% wk');
        expect(pill.collectText()).not.toContain('$');
        expect(pill.querySelector('.q-elapsed')!.style.display).toBe('none');
    });

    it('keeps the narrowed label usable, keeps both periods in detail, and restores the wide format', () => {
        vi.useFakeTimers();
        const { win, pill, bar, summary, runtime, update } = mount();
        const payload = { ...dual, showQuotaValue: true };
        win.innerWidth = 200;
        update(payload);
        expect(pill.collectText()).toContain('83% wk');
        expect(pill.collectText()).not.toMatch(/\$|\||5h/);
        expect(pill.getAttribute('aria-label')).toMatch(/96%.*83%.*\$28/);
        expect(bar.querySelector('[data-action="overflow"]')!.classList.contains('is-hidden')).toBe(false);
        pill.dispatch('mouseenter');
        vi.advanceTimersByTime(250);
        expect(runtime.getStatus()).toMatchObject({ topBarActiveView: 'quota', topBarPinned: false });
        expect(summary()).toMatch(/96%.*83%.*\$28/);
        pill.click();
        win.innerWidth = 1400;
        update(payload);
        expect(pill.collectText()).toContain('96% 5h | 83% wk · $28');
        expect(runtime.getStatus().topBarPinned).toBe(true);
        pill.click();
        expect(runtime.getStatus().topBarActiveView).toBeNull();
    });

    it('measures a zoomed cluster once per steady update and keeps a three-digit limiting value labelled', () => {
        const { bar, pill, win, update } = mount();
        const cluster = bar.querySelector('.acm-bar-cluster')!;
        Object.defineProperty(cluster, 'clientWidth', { value: 238 });
        cluster.offsetWidth = 240;
        cluster._rect = { width: 300, left: 0, right: 300, top: 0, bottom: 30, height: 30 };
        const measure = vi.spyOn(cluster, 'getBoundingClientRect');
        pill.offsetWidth = 180;
        bar.querySelector('[data-action="overflow"]')!.offsetWidth = 32;
        win.innerWidth = 300;
        const payload: CdpOverlayRuntimePayload = {
            ...dual, quotaDirectionMode: 'used', topBarDensity: 'minimal', fontSizePreset: 'xlarge',
            quotaPools: [{ ...gemini, remainingPct: 0 }],
        };
        for (let i = 0; i < 3; i++) {
            update(payload);
            expect(pill.collectText()).toContain('100% 5h');
            expect(pill.collectText()).not.toContain('|');
            expect(pill.getAttribute('aria-label')).toMatch(/100%.*5%/);
            expect(cluster.classList.contains('is-sizing')).toBe(false);
        }
        expect(measure).toHaveBeenCalledTimes(3);
        win.innerWidth = 1400;
        update(payload);
        expect(pill.collectText()).toContain('100% 5h | 5% wk');
        expect(cluster.classList.contains('is-tight')).toBe(false);
        update({ ...payload, cdpOverlayTopBarQuotaMode: 'follow' });
        expect(measure).toHaveBeenCalledTimes(4);
    });

    it('uses only the selected compact summary while leaving the global Composer ring independent', () => {
        const { pill, composer, summary, update } = mount();
        update({
            compactFallback: true, authMode: 'inert', language: 'both', effectiveTheme: 'hc-dark',
            privacyMasked: true, a11yPatternOverlay: true, contextPct: 12, contextSeverity: 'normal',
            quotaPrimaryPct: 3, quotaUsedPct: 97, quotaDir: 'remaining', tightestWin: '5h',
            activeWorkerCount: 0, tq: ['gemini', 1, 35.2, 15],
        });
        expect(pill.collectText()).toContain('35.2% 5h | 15% wk');
        expect(pill.classList.contains('is-danger')).toBe(true);
        expect(composer.getAttribute('data-quota-horizon')).toBe('5h');
        expect(summary()).toMatch(/Gemini.*35.2%.*15%/);
        expect(summary()).not.toContain('3%');
        expect(pill.getAttribute('aria-label')).toContain('每周配额剩余');
    });
});

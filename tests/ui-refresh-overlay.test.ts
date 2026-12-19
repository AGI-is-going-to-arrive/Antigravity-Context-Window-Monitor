import { expect, it, vi } from 'vitest';
import { mountCdpOverlayRuntime } from '../src/client/browser/cdp-overlay-main';
import type { CdpOverlayGlobalHandle } from '../src/client/browser/cdp-overlay-types';
import { createFakeDomContext } from './helpers/overlay-dom';

it('ticks only while a visible overlay has time left and stops when the top bar alone is removed', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { win, doc, ctx } = createFakeDomContext();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', ctx.navigator);
    let runtime: CdpOverlayGlobalHandle | undefined;
    try {
        mountCdpOverlayRuntime({
            globalKey: 'fixture', buildId: 'fixture', scriptVersion: 'fixture',
            composerHostId: 'composer', topBarHostId: 'top', composerCss: '', topBarCss: '',
        });
        runtime = win.fixture as CdpOverlayGlobalHandle;
        const update = (enabled: boolean) => runtime!.applyState(
            { language: 'en', nextRefreshSec: 2 },
            { appTopBarEnabled: enabled, appComposerRingEnabled: true },
        );
        expect(update(false).composerMounted).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
        update(true);
        expect(vi.getTimerCount()).toBe(0);
        const bar = doc.getElementById('top')!.shadowRoot!;
        const toggle = () => bar.querySelector('[data-view="context"]')!.click();
        toggle();
        update(true);
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(2000);
        expect(bar.querySelector('.acm-qp-meta')!.textContent).toContain('Next refresh in 0s');
        expect(vi.getTimerCount()).toBe(0);
        update(true);
        toggle();
        expect(vi.getTimerCount()).toBe(0);
        toggle();
        expect(vi.getTimerCount()).toBe(1);
        update(false);
        expect(vi.getTimerCount()).toBe(0);
    } finally {
        runtime?.unmount();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    }
});

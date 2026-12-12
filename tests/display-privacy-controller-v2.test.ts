import { describe, expect, it } from 'vitest';
import { clearDisplayFilters, createDisplayPrivacyController } from '../src/client/browser/display-privacy';
import { MiniElement } from './helpers/rich-tip-contract';
import { computeSnapshotRepresentationKey } from '../src/app/sidecar-types';

function fixture(policy: 'strict' | 'local', local = true, standalone = false) {
    const body = new MiniElement('body');
    body.setAttribute('data-display-policy', policy);
    body.setAttribute('data-display-local-available', String(local));
    const button = new MiniElement('button');
    const doc = { body, getElementById: () => button } as unknown as Document;
    return { button, body, controller: createDisplayPrivacyController(doc, standalone) };
}
const strict = { displayPolicy: 'strict', privacyMasked: true };
const local = { displayPolicy: 'local', privacyMasked: true };

describe('Local display names and the separate account mask', () => {
    it('re-enables explicit recovery after a lost binding without applying the local frame', () => {
        const { controller, button, body } = fixture('local');
        expect(controller.accept({ ...strict, displayLocalAvailable: false })).toBe(true);
        expect(button.disabled).toBe(true);
        expect(controller.accept({ ...local, displayLocalAvailable: true })).toBe(false);
        expect(body.getAttribute('data-display-policy')).toBe('strict');
        expect(button.disabled).toBe(false);
        expect(controller.begin()).toBe('local');
        expect(controller.accept({ ...local, privacyMasked: false })).toBe(false);
        expect(controller.accept(local)).toBe(true);
    });

    it('does not reuse a local snapshot validator for a strict view of the same masked account', () => {
        const common = {
            stateRevision: 2, dataRevision: 9, selectionRevision: 1, selectedAccountKey: 'test',
            effectivePollIntervalMs: 5000, authScope: 'sdk', viewMode: 'aux',
            subject: { sessionId: 'session', boundWindowId: 'window', verifiedPrincipalId: 'fixture' },
            includeTabs: true, includeHtml: false, privacyMasked: true, language: 'zh', copyRegister: 'plain' as const,
        };
        const fallback = computeSnapshotRepresentationKey(common);
        expect(computeSnapshotRepresentationKey({ ...common, displayPolicy: 'strict' })).toBe(fallback);
        expect(computeSnapshotRepresentationKey({ ...common, displayPolicy: 'local' })).not.toBe(fallback);
    });

    it('clears free text and name filters without dropping unrelated panel state', () => {
        const inputs = [{ value: 'example session' }, { value: 'example workspace' }];
        const state = { historySearch: 'query', workspaceFilter: 'project', historyFilter: 'repo', sessionFilter: 'session',
            activeTab: 'sessions', privacyMasked: true, zoomLevel: 110 };
        clearDisplayFilters(state, { querySelectorAll: () => inputs } as unknown as Document);
        expect(state).toEqual({ activeTab: 'sessions', privacyMasked: true, zoomLevel: 110 });
        expect(inputs.map(i => i.value)).toEqual(['', '']);
    });

    it('rejects stale local names before and after remask and never accepts an account unlock during restoration', () => {
        const { button, body, controller } = fixture('local');
        expect(controller.begin()).toBe('strict');
        expect(button.getAttribute('aria-pressed')).toBe('true');
        expect(button.disabled).toBe(true);
        expect(controller.accept(local)).toBe(false);
        expect(controller.accept(strict)).toBe(true);
        expect(controller.accept(local)).toBe(false);
        expect(controller.begin()).toBe('local');
        expect(controller.accept({ ...local, privacyMasked: false })).toBe(false);
        expect(body.getAttribute('data-display-policy')).toBe('strict');
        expect(controller.accept(local)).toBe(true);
        expect(button.getAttribute('aria-pressed')).toBe('false');
        expect(controller.accept({ ...local, privacyMasked: false })).toBe(false);
        controller.accountAction(false);
        expect(controller.accept({ ...local, privacyMasked: false })).toBe(true);
    });

    it('holds a failed request in strict mode and allows another explicit restore attempt', () => {
        const { controller, button } = fixture('strict');
        expect(controller.begin()).toBe('local');
        controller.fail();
        expect(controller.policy).toBe('strict');
        expect(button.disabled).toBe(false);
        expect(controller.accept(local)).toBe(false);
        expect(controller.begin()).toBe('local');
        expect(controller.accept(local)).toBe(true);
        controller.accountAction(true);
        expect(controller.accept({ masked: true })).toBe(true);
        expect(controller.policy).toBe('strict');
    });

    it('allows the first authenticated SDK snapshot to enable local display but keeps a standalone page strict', () => {
        const standalone = fixture('strict', false, true);
        const sdk = fixture('strict', false);
        expect(standalone.controller.begin()).toBeUndefined();
        expect(standalone.controller.accept({ ...local, displayLocalAvailable: true })).toBe(false);
        expect(standalone.button.disabled).toBe(true);
        expect(sdk.controller.accept({ ...local, displayLocalAvailable: true })).toBe(true);
        expect(sdk.button.disabled).toBe(false);
        expect(sdk.controller.policy).toBe('local');
        expect(sdk.controller.accept({ privacyMasked: true })).toBe(true);
        expect(sdk.controller.policy).toBe('strict');
    });
});

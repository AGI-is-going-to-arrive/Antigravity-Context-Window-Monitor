import { afterEach, expect, it, vi } from 'vitest';
import { mountContextTabController } from '../src/client/browser/context-treemap';

afterEach(() => vi.unstubAllGlobals());

// Only the DOM boundaries used to deliver a frame and restore a focused control.
function panel() {
    class Control {
        className = '';
        constructor(readonly id: string, readonly dataset: Record<string, string>) {}
        focus() { doc.activeElement = this; }
        setAttribute() {}
    }
    class Field extends Control {
        value = '';
    }
    vi.stubGlobal('HTMLElement', Control);
    vi.stubGlobal('HTMLInputElement', Field);
    const body = new Control('', {});
    const frame = (html: string) => {
        const sessionHandle = 's:' + html[0].repeat(24);
        const input = new Field('ctxItemSearchInput', {});
        const controls = ['other', 'contextPctBasis'].map(settingKey =>
            new Control('', { settingKey, settingValue: 'native' }));
        const root = {
            dataset: { sessionHandle, ctxLocal: 'true', ctxMasked: 'true' },
            querySelector: (s: string) => s === '#ctxItemSearchInput' ? input : null,
            setAttribute() {},
        };
        return { html, root, input, controls };
    };
    let current = frame('a1');
    const doc = {
        body, activeElement: body,
        getElementById: (id: string) => id === current.input.id ? current.input : null,
        createElement: () => {
            let content = current;
            return {
                set innerHTML(html: string) { content = frame(html); },
                content: { querySelector: () => content.root },
            };
        },
    };
    const listeners = new Map<string, (event: {target: Control}) => void>();
    const container = {
        ownerDocument: doc,
        contains: (el: Control) => el === current.input || current.controls.includes(el),
        set innerHTML(html: string) {
            if (this.contains(doc.activeElement)) { doc.activeElement = body; }
            current = frame(html);
        },
        querySelector: (s: string) => s === '.ctx-v2-tab' ? current.root : current.root.querySelector(s),
        querySelectorAll: (s: string) => s === 'button[data-setting-key]' ? current.controls : [],
        addEventListener: (name: string, fn: (event: {target: Control}) => void) => listeners.set(name, fn),
        removeEventListener: (name: string) => listeners.delete(name),
    };
    const committed: string[] = [];
    const controller = mountContextTabController({
        container: container as unknown as HTMLElement, onDeferredPatch: html => committed.push(html),
    });
    return {
        controller, doc, committed, live: () => current,
        compose() {
            const target = current.input;
            target.focus();
            listeners.get('compositionstart')!({ target });
            target.value = '合成';
            return () => listeners.get('compositionend')?.({ target });
        },
    };
}

it('commits just the last same-session frame without requiring a new poll', () => {
    const p = panel();
    const end = p.compose();
    const input = p.live().input;
    expect(p.controller.patchInPlace('a2')).toBe(false);
    expect(p.controller.patchInPlace('a3')).toBe(false);
    expect(p.doc.activeElement).toBe(input);
    end();
    expect(p.live().html).toBe('a3');
    expect(p.doc.activeElement).toBe(p.live().input);
    expect(p.live().input.value).toBe('合成');
    expect(p.committed).toEqual(['a3']);
    p.controller.dispose();
});

it('withdraws the old view immediately and never replays its pending frame or search on another subject', () => {
    const p = panel();
    const end = p.compose();
    p.controller.patchInPlace('a2');
    expect(p.controller.patchInPlace('b1')).toBe(true);
    expect(p.live().html).toBe('b1');
    end();
    expect(p.live().html).toBe('b1');
    expect(p.live().input.value).toBe('');
    expect(p.doc.activeElement).toBe(p.doc.body);
    const late = p.compose();
    p.controller.patchInPlace('b2');
    p.controller.dispose();
    late();
    expect(p.committed).toEqual([]);
});

it('restores the same key and option despite a class change and never steals unrelated focus', () => {
    const p = panel();
    const basis = p.live().controls[1];
    basis.className = 'is-active';
    basis.focus();
    p.controller.patchInPlace('a2');
    expect(p.doc.activeElement).toBe(p.live().controls[1]);
    p.controller.patchInPlace('b1');
    expect(p.doc.activeElement).toBe(p.doc.body);
    const end = p.compose();
    p.controller.patchInPlace('b2');
    p.doc.activeElement = basis;
    end();
    expect(p.doc.activeElement).toBe(basis);
    p.controller.dispose();
});

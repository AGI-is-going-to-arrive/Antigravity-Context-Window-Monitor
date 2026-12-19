import * as vm from 'node:vm';
import { vi } from 'vitest';

export type RectLike = { top: number; left: number; right: number; bottom: number; width: number; height: number };

// Preserve distinct viewport geometries and browser popover support while exercising
// the same DOM, events and selector semantics in each overlay scenario.
export function overlayElementClass(
    width: number, height: number, rect: RectLike,
    { nativePopover = false, minimalClicks = false } = {},
) {
    return class OverlayElement {
        readonly nodeType: number;
        readonly tagName: string;
        id = '';
        className = '';
        textContent = '';
        parentNode: OverlayElement | null = null;
        childNodes: OverlayElement[] = [];
        shadowRoot: OverlayElement | null = null;
        attributes = new Map<string, string>();
        style: Record<string, string> = {};
        listeners = new Map<string, Array<(ev: unknown) => void>>();
        type = '';
        hidden = false;
        offsetWidth = width;
        offsetHeight = height;
        _rect: RectLike | null = null;
        _popoverOpen = false;
        showPopoverCalls = 0;
        hidePopoverCalls = 0;

        showPopover = nativePopover ? () => {
            if (this.getAttribute('popover') === null) { throw new Error('Not a popover'); }
            this._popoverOpen = true;
            this.showPopoverCalls++;
        } : undefined;

        hidePopover = nativePopover ? () => {
            if (this._popoverOpen) {
                this._popoverOpen = false;
                this.hidePopoverCalls++;
            }
        } : undefined;
        clickCount = 0;
        focusCount = 0;

        constructor(tag: string, nodeType = 1) {
            this.tagName = tag.toUpperCase();
            this.nodeType = nodeType;
        }

        get parentElement(): OverlayElement | null { return this.parentNode; }
        get firstChild(): OverlayElement | null { return this.childNodes[0] ?? null; }
        get firstElementChild(): OverlayElement | null { return this.childNodes.find(n => n.nodeType === 1) ?? null; }
        get lastElementChild(): OverlayElement | null {
            for (let i = this.childNodes.length - 1; i >= 0; i--) {
                if (this.childNodes[i].nodeType === 1) { return this.childNodes[i]; }
            }
            return null;
        }
        get nextSibling(): OverlayElement | null {
            if (!this.parentNode) { return null; }
            const idx = this.parentNode.childNodes.indexOf(this);
            return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
        }
        get isConnected(): boolean {
            let cur: OverlayElement | null = this;
            while (cur) {
                if (cur.tagName === 'BODY' || cur.tagName === 'HTML') { return true; }
                cur = cur.parentNode;
            }
            return false;
        }

        get classList() {
            const self = this;
            const list = () => self.className.split(/\s+/).filter(Boolean);
            return {
                add(...names: string[]) {
                    const cur = new Set(list());
                    for (const n of names) { if (n) { cur.add(n); } }
                    self.className = [...cur].join(' ');
                },
                remove(...names: string[]) {
                    const cur = new Set(list());
                    for (const n of names) { cur.delete(n); }
                    self.className = [...cur].join(' ');
                },
                toggle(name: string, force?: boolean) {
                    const cur = new Set(list());
                    const next = force !== undefined ? force : !cur.has(name);
                    if (next) { cur.add(name); } else { cur.delete(name); }
                    self.className = [...cur].join(' ');
                    return next;
                },
                contains(name: string) {
                    return list().includes(name);
                },
            };
        }

        appendChild(child: OverlayElement): OverlayElement {
            if (child.parentNode) { child.parentNode.removeChild(child); }
            child.parentNode = this;
            this.childNodes.push(child);
            return child;
        }

        insertBefore(child: OverlayElement, ref: OverlayElement | null): OverlayElement {
            if (child.parentNode) { child.parentNode.removeChild(child); }
            child.parentNode = this;
            if (!ref) {
                this.childNodes.push(child);
                return child;
            }
            const idx = this.childNodes.indexOf(ref);
            if (idx < 0) { this.childNodes.push(child); }
            else { this.childNodes.splice(idx, 0, child); }
            return child;
        }

        removeChild(child: OverlayElement): OverlayElement {
            const idx = this.childNodes.indexOf(child);
            if (idx >= 0) { this.childNodes.splice(idx, 1); }
            child.parentNode = null;
            return child;
        }

        setAttribute(name: string, value: string): void {
            if (name === 'id') { this.id = value; }
            if (name === 'class') { this.className = value; }
            this.attributes.set(name, value);
        }

        getAttribute(name: string): string | null {
            if (name === 'id') { return this.id || null; }
            if (name === 'class') { return this.className || null; }
            return this.attributes.get(name) ?? null;
        }

        removeAttribute(name: string): void {
            if (name === 'id') { this.id = ''; }
            if (name === 'class') { this.className = ''; }
            this.attributes.delete(name);
        }

        attachShadow(_options?: { mode: string }): OverlayElement {
            this.shadowRoot = new OverlayElement('#shadow-root');
            return this.shadowRoot;
        }

        addEventListener(type: string, fn: (ev: unknown) => void): void {
            const list = this.listeners.get(type) ?? [];
            list.push(fn);
            this.listeners.set(type, list);
        }

        removeEventListener(type: string, fn: (ev: unknown) => void): void {
            const list = this.listeners.get(type);
            if (!list) { return; }
            const idx = list.indexOf(fn);
            if (idx >= 0) { list.splice(idx, 1); }
        }

        dispatch(type: string, extra: Record<string, unknown> = {}): { defaultPrevented: boolean } {
            let defaultPrevented = false;
            const ev = {
                target: this,
                stopPropagation: () => {},
                preventDefault: () => { defaultPrevented = true; },
                composedPath: () => [this],
                ...extra,
            };
            for (const fn of (this.listeners.get(type) ?? [])) {
                fn(ev);
            }
            return { defaultPrevented };
        }

        click(): void {
            this.clickCount += 1;
            if (minimalClicks) {
                // Some synthetic host clicks have no composedPath or preventDefault.
                for (const fn of this.listeners.get('click') ?? []) {
                    fn({ stopPropagation: () => {}, target: this });
                }
            } else {
                this.dispatch('click');
            }
        }

        focus(): void {
            this.focusCount += 1;
        }

        getBoundingClientRect() {
            return this._rect ?? { ...rect };
        }

        private _matchesSimple(sel: string): boolean {
            const s = sel.trim();
            if (!s) { return false; }
            if (s === ':popover-open') { return this._popoverOpen; }
            if (s.startsWith('.')) { return this.classList.contains(s.slice(1)); }
            if (s.startsWith('#')) { return this.id === s.slice(1); }
            const attrMatch = s.match(/^\[([a-zA-Z0-9_-]+)(?:(\*?)=["']([^"']+)["'])?\]$/);
            if (attrMatch) {
                const val = this.getAttribute(attrMatch[1]);
                if (val === null) { return false; }
                if (!attrMatch[3]) { return true; }
                return attrMatch[2] === '*' ? val.includes(attrMatch[3]) : val === attrMatch[3];
            }
            return this.tagName === s.toUpperCase();
        }

        matches(selector: string): boolean {
            return selector.split(',').some(part => this._matchesSimple(part));
        }

        querySelectorAll(selector: string): OverlayElement[] {
            const out: OverlayElement[] = [];
            const walk = (node: OverlayElement) => {
                for (const c of node.childNodes) {
                    if (c.nodeType === 1 && c.matches(selector)) { out.push(c); }
                    walk(c);
                }
            };
            walk(this);
            return out;
        }

        querySelector(selector: string): OverlayElement | null {
            return this.querySelectorAll(selector)[0] ?? null;
        }

        collectText(): string {
            const parts: string[] = [];
            if (this.textContent) { parts.push(this.textContent); }
            for (const c of this.childNodes) {
                parts.push(c.collectText());
            }
            return parts.filter(Boolean).join(' ');
        }
    };
}

type OverlayElement = InstanceType<ReturnType<typeof overlayElementClass>>;

export function overlayDocument(
    Element: ReturnType<typeof overlayElementClass>,
    html: OverlayElement,
    body: OverlayElement,
    docListeners?: Map<string, Array<(ev: unknown) => void>>,
    textNodeType = 1,
) {
    return {
        documentElement: html,
        body,
        createElement: (tag: string) => new Element(tag),
        createElementNS: (_ns: string, tag: string) => new Element(tag),
        createTextNode: (text: string) => {
            const t = new Element('#text', textNodeType);
            t.textContent = text;
            return t;
        },
        getElementById: (id: string) => {
            const walk = (node: OverlayElement): OverlayElement | null => {
                if (node.id === id) { return node; }
                for (const c of node.childNodes) {
                    const hit = walk(c);
                    if (hit) { return hit; }
                }
                return null;
            };
            return walk(html);
        },
        querySelector: (sel: string) => html.querySelector(sel),
        querySelectorAll: (sel: string) => html.querySelectorAll(sel),
        addEventListener: (type: string, fn: (ev: unknown) => void) => {
            if (!docListeners) { return; }
            const list = docListeners.get(type) ?? [];
            list.push(fn);
            docListeners.set(type, list);
        },
        removeEventListener: (type: string, fn: (ev: unknown) => void) => {
            const list = docListeners?.get(type);
            if (!list) { return; }
            const idx = list.indexOf(fn);
            if (idx >= 0) { list.splice(idx, 1); }
        },
    };
}

// Zero offsets exercise the getBoundingClientRect fallback in the parity and injector suites.
export function composerShell(width = 0, height = 0) {
    const FakeElement = overlayElementClass(width, height,
        { top: 400, left: 600, right: 626, bottom: 426, width: 26, height: 26 }, { minimalClicks: true });
    const html = new FakeElement('html');
    const body = new FakeElement('body');
    html.appendChild(body);

    const footer = new FakeElement('div');
    footer.className = 'agy-composer-footer';
    const footerGroup = new FakeElement('div');
    const turboBtn = new FakeElement('button');
    turboBtn.textContent = 'Turbo';
    footerGroup.appendChild(turboBtn);
    footer.appendChild(footerGroup);
    body.appendChild(footer);

    const titlebar = new FakeElement('div');
    titlebar.setAttribute('data-testid', 'pane-titlebar-toolbar');
    const auxBtn = new FakeElement('button');
    auxBtn.setAttribute('data-testid', 'toggle-aux-sidebar');
    titlebar.appendChild(auxBtn);
    body.appendChild(titlebar);

    return { doc: overlayDocument(FakeElement, html, body), footerGroup, turboBtn, titlebar, auxBtn };
}

export function createFakeDomContext(options: { innerWidth?: number; userAgent?: string } = {}) {
    const shell = composerShell();
    const win: Record<string, unknown> = {
        innerWidth: options.innerWidth ?? 1440,
        innerHeight: 900,
        addEventListener: () => {},
        removeEventListener: () => {},
        getComputedStyle: () => ({ backgroundColor: 'rgb(13, 16, 20)' }),
        matchMedia: () => ({ matches: false }),
    };

    const sandbox: Record<string, unknown> = {
        window: win,
        document: shell.doc,
        navigator: {
            userAgent: options.userAgent ?? 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
            platform: options.userAgent?.includes('Windows') ? 'Win32' : 'MacIntel',
        },
        setTimeout,
        clearTimeout,
        setInterval: () => 1,
        clearInterval: () => {},
        fetch: vi.fn().mockResolvedValue({ ok: true }),
    };
    win.window = win;
    const ctx = vm.createContext(sandbox);
    return { ctx, win, ...shell };
}

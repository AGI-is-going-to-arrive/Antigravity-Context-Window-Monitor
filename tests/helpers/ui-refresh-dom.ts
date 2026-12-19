// The shell VM and the direct quota client share DOM semantics. Their host
// APIs and message delivery stay separate. This fixture does not parse HTML:
// tests that need replacement controls build them in onInnerHtmlAssigned.
type Listener = (event: unknown) => void;

class Listeners {
    readonly listeners = new Map<string, Listener[]>();
    addEventListener(type: string, listener: Listener): void {
        const list = this.listeners.get(type) ?? [];
        list.push(listener);
        this.listeners.set(type, list);
    }
    removeEventListener(type: string, listener: Listener): void {
        const list = this.listeners.get(type);
        const index = list?.indexOf(listener) ?? -1;
        if (index >= 0) { list?.splice(index, 1); }
    }
    notify(type: string, event: unknown): void {
        for (const listener of this.listeners.get(type) ?? []) { listener.call(this, event); }
    }
}

class MiniClassList {
    constructor(private owner: MiniEl) {}
    private tokens() { return new Set(this.owner.className.split(/\s+/).filter(Boolean)); }
    private write(tokens: Set<string>) { this.owner.className = [...tokens].join(' '); }
    add(...names: string[]) {
        const tokens = this.tokens();
        for (const name of names) { if (name) { tokens.add(name); } }
        this.write(tokens);
    }
    remove(...names: string[]) {
        const tokens = this.tokens();
        for (const name of names) { tokens.delete(name); }
        this.write(tokens);
    }
    contains(name: string) { return this.tokens().has(name); }
    toggle(name: string, force = !this.contains(name)) {
        if (force) { this.add(name); }
        else { this.remove(name); }
        return force;
    }
}

const dataKey = (name: string) => name.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

export class MiniEl extends Listeners {
    readonly tagName: string;
    readonly classList = new MiniClassList(this);
    readonly attrs = new Map<string, string>();
    readonly dataset: Record<string, string> = {};
    readonly style: Record<string, string | ((key: string, value: string) => void)> = {
        setProperty: (key, value) => { this.style[key] = value; },
    };
    children: MiniEl[] = [];
    parentElement: MiniEl | null = null;
    hidden = false;
    disabled = false;
    checked = false;
    open = false;
    lang = '';
    value = '';
    defaultValue = '';
    type = '';
    scrollTop = 0;
    scrollWidth = 100;
    clientWidth = 100;
    offsetLeft = 0;
    offsetWidth = 80;
    offsetHeight = 32;
    scrolledIntoView = 0;
    files: Array<{ size: number; text: () => Promise<string> }> | null = null;
    onInnerHtmlAssigned?: (html: string, el: MiniEl) => void;
    private text = '';
    private markup = '';

    constructor(tag: string, readonly doc: MiniDoc) {
        super();
        this.tagName = tag.toUpperCase();
    }
    get id() { return this.attrs.get('id') ?? ''; }
    set id(value: string) { this.setAttribute('id', value); }
    get className() { return this.attrs.get('class') ?? ''; }
    set className(value: string) { this.setAttribute('class', value); }
    get isConnected() { return this.doc.documentElement.contains(this); }
    get textContent(): string {
        return this.children.length ? this.children.map(c => c.textContent).join('') : this.text;
    }
    set textContent(value: string) {
        this.text = String(value ?? '');
        for (const child of this.children) { child.parentElement = null; }
        this.children = [];
    }
    get innerHTML() { return this.markup; }
    set innerHTML(value: string) {
        this.markup = String(value ?? '');
        this.textContent = this.markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        this.onInnerHtmlAssigned?.(this.markup, this);
    }

    setAttribute(key: string, value: string) {
        const text = String(value);
        this.attrs.set(key, text);
        if (key === 'hidden' || key === 'disabled' || key === 'checked') { this[key] = true; }
        if (key === 'type') { this.type = text; }
        if (key.startsWith('data-')) { this.dataset[dataKey(key)] = text; }
    }
    getAttribute(key: string) { return this.attrs.get(key) ?? null; }
    hasAttribute(key: string) { return this.attrs.has(key); }
    removeAttribute(key: string) {
        this.attrs.delete(key);
        if (key === 'hidden' || key === 'disabled' || key === 'checked') { this[key] = false; }
        if (key.startsWith('data-')) { delete this.dataset[dataKey(key)]; }
    }
    appendChild(child: MiniEl) {
        child.parentElement = this;
        this.children.push(child);
        return child;
    }
    removeChild(child: MiniEl) {
        const index = this.children.indexOf(child);
        if (index >= 0) { this.children.splice(index, 1); child.parentElement = null; }
        return child;
    }
    remove() { this.parentElement?.removeChild(this); }
    contains(other: MiniEl | null): boolean {
        for (let el = other; el; el = el.parentElement) { if (el === this) { return true; } }
        return false;
    }
    focus() {
        if (this.doc.activeElement === this) { return; }
        this.doc.activeElement = this;
        this.dispatch('focusin');
    }
    scrollIntoView() { this.scrolledIntoView++; }
    getBoundingClientRect() { return { left: 20, right: 120, top: 80, bottom: 112, width: 100, height: 32 }; }

    // Only compound selectors and descendant combinators are needed here.
    matches(selector: string): boolean {
        return selector.split(',').some(part => {
            const chain = part.trim().split(/\s+/);
            if (!this.compound(chain.pop()!)) { return false; }
            let ancestor = this.parentElement;
            for (const token of chain.reverse()) {
                while (ancestor && !ancestor.compound(token)) { ancestor = ancestor.parentElement; }
                if (!ancestor) { return false; }
                ancestor = ancestor.parentElement;
            }
            return true;
        });
    }
    private compound(part: string): boolean {
        if (!part) { return false; }
        const tag = /^[\w-]+/.exec(part)?.[0] ?? '';
        if (tag && this.tagName !== tag.toUpperCase()) { return false; }
        for (let rest = part.slice(tag.length); rest;) {
            const token = /^([#.])([\w-]+)|^\[([\w-]+)(?:="([^"]*)")?\]/.exec(rest);
            if (!token) { return false; }
            const [raw, prefix, name, attr, value] = token;
            if (prefix === '#' && this.id !== name) { return false; }
            if (prefix === '.' && !this.classList.contains(name)) { return false; }
            if (attr && (value === undefined ? !this.hasAttribute(attr) : this.getAttribute(attr) !== value)) {
                return false;
            }
            rest = rest.slice(raw.length);
        }
        return true;
    }
    closest(selector: string): MiniEl | null {
        for (let el: MiniEl | null = this; el; el = el.parentElement) { if (el.matches(selector)) { return el; } }
        return null;
    }
    querySelectorAll(selector: string): MiniEl[] {
        const result: MiniEl[] = [];
        const walk = (parent: MiniEl) => {
            for (const child of parent.children) {
                if (child.matches(selector)) { result.push(child); }
                walk(child);
            }
        };
        walk(this);
        return result;
    }
    querySelector(selector: string): MiniEl | null { return this.querySelectorAll(selector)[0] ?? null; }
    dispatch(type: string, extra: Record<string, unknown> = {}) {
        const event = { type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra };
        for (let el: MiniEl | null = this; el; el = el.parentElement) { el.notify(type, event); }
        if (this.isConnected) { this.doc.notify(type, event); }
    }
}

export class MiniDoc extends Listeners {
    readonly documentElement = new MiniEl('html', this);
    readonly head = this.documentElement.appendChild(new MiniEl('head', this));
    readonly body = this.documentElement.appendChild(new MiniEl('body', this));
    activeElement: MiniEl | null = null;
    createElement(tag: string) { return new MiniEl(tag, this); }
    createTextNode(text: string) {
        const node = this.createElement('#text');
        node.textContent = text;
        return node;
    }
    getElementById(id: string): MiniEl | null {
        const walk = (el: MiniEl): MiniEl | null => {
            if (el.id === id) { return el; }
            for (const child of el.children) { const result = walk(child); if (result) { return result; } }
            return null;
        };
        return walk(this.documentElement);
    }
    querySelectorAll(selector: string) { return this.documentElement.querySelectorAll(selector); }
    querySelector(selector: string) { return this.documentElement.querySelector(selector); }
    dispatch(type: string, extra: Record<string, unknown> = {}) {
        this.notify(type, { type, target: this.activeElement || this.body, preventDefault() {}, stopPropagation() {}, ...extra });
    }
}

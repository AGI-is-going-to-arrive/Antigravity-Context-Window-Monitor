/**
 * Issue #90 (Bidirectional CDP Runtime.addBinding transport for Remote-SSH windows)
 * and Issue #92 (Composer Context Ring popover compactionCount readout) test suite.
 */
import * as crypto from 'crypto';
import * as http from 'http';
import type { AddressInfo } from 'net';
import * as vm from 'vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    CDP_ACTION_BINDING_NAME,
    CDP_COMPOSER_HOST_ID,
    CDP_RUNTIME_GLOBAL_KEY,
    CDP_TOPBAR_HOST_ID,
    buildOverlayActionReceiptScript,
    buildOverlayBootstrapScript,
    buildOverlayUnmountScript,
    buildOverlayUpdateScript,
} from '../src/app/cdp-overlay-assets';
import {
    type CdpClientLike,
    type CdpOverlayBridgeExtendedAction,
    type CdpOverlayExtendedPayload,
    WebSocketFrameDecoder,
    WS_OPCODE,
    computeWebSocketAcceptKey,
    createCdpAmbientOverlayManager,
    encodeWebSocketFrame,
    serializeBoundedOverlayEnvelope,
    validateCompactFallbackEnvelope,
} from '../src/app/cdp-injector';
import type { CdpFocusAck, CdpOverlayBridgeAction, CdpOverlayPayload } from '../src/app/sidecar-types';
import {
    decodeCompactFallbackEnvelope,
    type CdpOverlayActionReceipt,
    type CdpOverlayGlobalHandle,
} from '../src/client/browser/cdp-overlay-types';

// Exercise the edited overlay in memory, even when the shared generated bundle is still from v2.0.
vi.mock('../src/client/generated/client-bundles.generated', async () => {
    const { buildSync } = await import('esbuild');
    const { resolve } = await import('node:path');
    const built = buildSync({
        entryPoints: [resolve(__dirname, '../src/client/browser/cdp-overlay-main.ts')],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        globalName: '__ACM_CDP_OVERLAY_FACTORY__',
        target: ['es2022', 'chrome120'],
        charset: 'utf8',
    });
    return {
        CDP_OVERLAY_CLIENT_BUNDLE: built.outputFiles[0].text,
        CDP_OVERLAY_CLIENT_BUILD_ID: 'cdp-binding-v1185-test',
    };
});

type ExtendedOverlayPayload = CdpOverlayPayload & {
    bridgeBinding?: string;
    compactionCount?: number | null;
    compactionState?: 'idle' | 'recommended' | 'active' | 'compacted';
};

function makeSamplePayload(overrides: Partial<ExtendedOverlayPayload> = {}): ExtendedOverlayPayload {
    return {
        updatedAt: '14:25:08',
        nextRefreshSec: 5,
        language: 'both',
        theme: 'dark',
        modelName: 'Gemini 4 Carbon (High)',
        contextUsedTokens: 120_000,
        contextEffectiveLimit: 256_000,
        contextNativeLimit: 1_000_000,
        contextPct: 46.9,
        compactionThresholdPct: 85,
        tier200kMarkerPct: 78.1,
        outputSpeedTps: 41.2,
        avgOutputSpeedTps: 38.0,
        isShortSample: false,
        isWaitingTtft: false,
        ttftMs: 920,
        recentCacheHitPct: 94,
        avgCacheHitPct: 91,
        turnCacheState: 'warm',
        estCostUsd: 4.12,
        estCostFormatted: '$4.12',
        localCostFormatted: '¥29.80',
        inputTokens: 8_200,
        outputTokens: 2_400,
        cacheReadTokens: 109_400,
        totalTokens: 120_000,
        cumulativeRecordedTokens: 12_400_000,
        tightestQuotaPct: 76,
        tightestQuotaWindowTag: '5h',
        sessionQuota5hPct: 76,
        sessionQuota5hReset: '3h 10m',
        sessionQuotaWeeklyPct: 64,
        sessionQuotaWeeklyReset: '4d 2h',
        quotaPools: [
            {
                poolKey: 'carbon-pool',
                label: 'Gemini 4 Carbon / Argon',
                modelChips: ['Carbon High', 'Argon High'],
                remainingPct: 76,
                windowTag: '5h',
                resetCountdown: '3h 10m',
                isCurrentSessionModel: true,
                health: 'good',
            },
        ],
        ...overrides,
    };
}

class FakeDomElement {
    readonly nodeType = 1;
    readonly tagName: string;
    id = '';
    className = '';
    textContent = '';
    parentNode: FakeDomElement | null = null;
    childNodes: FakeDomElement[] = [];
    shadowRoot: FakeDomElement | null = null;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    listeners = new Map<string, Array<(ev: unknown) => void>>();
    type = '';
    hidden = false;
    offsetWidth = 340;
    offsetHeight = 260;
    _rect: { top: number; left: number; right: number; bottom: number; width: number; height: number } | null = null;
    clickCount = 0;

    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
    }

    get parentElement(): FakeDomElement | null { return this.parentNode; }
    get firstChild(): FakeDomElement | null { return this.childNodes[0] ?? null; }
    get firstElementChild(): FakeDomElement | null { return this.childNodes.find(n => n.nodeType === 1) ?? null; }
    get lastElementChild(): FakeDomElement | null {
        for (let i = this.childNodes.length - 1; i >= 0; i--) {
            if (this.childNodes[i].nodeType === 1) { return this.childNodes[i]; }
        }
        return null;
    }
    get nextSibling(): FakeDomElement | null {
        if (!this.parentNode) { return null; }
        const idx = this.parentNode.childNodes.indexOf(this);
        return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    get isConnected(): boolean {
        let cur: FakeDomElement | null = this;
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

    appendChild(child: FakeDomElement): FakeDomElement {
        if (child.parentNode) { child.parentNode.removeChild(child); }
        child.parentNode = this;
        this.childNodes.push(child);
        return child;
    }

    insertBefore(child: FakeDomElement, ref: FakeDomElement | null): FakeDomElement {
        if (child.parentNode) { child.parentNode.removeChild(child); }
        child.parentNode = this;
        if (!ref) {
            this.childNodes.push(child);
            return child;
        }
        const idx = this.childNodes.indexOf(ref);
        if (idx < 0) { this.childNodes.push(child); } else { this.childNodes.splice(idx, 0, child); }
        return child;
    }

    removeChild(child: FakeDomElement): FakeDomElement {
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

    attachShadow(_opts: { mode: string }): FakeDomElement {
        this.shadowRoot = new FakeDomElement('#shadow-root');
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

    click(): void {
        this.clickCount += 1;
        const handlers = this.listeners.get('click') ?? [];
        for (const fn of handlers) {
            fn({ stopPropagation: () => {}, target: this });
        }
    }

    getBoundingClientRect() {
        return this._rect ?? { top: 400, left: 600, right: 626, bottom: 426, width: 26, height: 26 };
    }

    private _matchesSimple(sel: string): boolean {
        const s = sel.trim();
        if (!s) { return false; }
        if (s.startsWith('.')) {
            return this.classList.contains(s.slice(1));
        }
        if (s.startsWith('#')) {
            return this.id === s.slice(1);
        }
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

    querySelectorAll(selector: string): FakeDomElement[] {
        const out: FakeDomElement[] = [];
        const walk = (node: FakeDomElement) => {
            for (const c of node.childNodes) {
                if (c.matches(selector)) { out.push(c); }
                walk(c);
            }
        };
        walk(this);
        return out;
    }

    querySelector(selector: string): FakeDomElement | null {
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
}

interface FakeDomHarness {
    ctx: vm.Context;
    win: Record<string, unknown>;
    doc: {
        documentElement: FakeDomElement;
        body: FakeDomElement;
        getElementById: (id: string) => FakeDomElement | null;
        querySelector: (sel: string) => FakeDomElement | null;
        querySelectorAll: (sel: string) => FakeDomElement[];
    };
    loc: { origin: string; href: string; pathname: string; search: string; hash: string };
    fetchSpy: ReturnType<typeof vi.fn>;
    dispatchWinEvent: (type: string) => void;
}

function createBrowserDomHarness(options: {
    origin?: string;
    pathname?: string;
    fetchImpl?: (...args: unknown[]) => Promise<unknown>;
    userAgent?: string;
} = {}): FakeDomHarness {
    const origin = options.origin ?? 'https://127.0.0.1:62501';
    const pathname = options.pathname ?? '/';
    const html = new FakeDomElement('html');
    const body = new FakeDomElement('body');
    html.appendChild(body);

    const footer = new FakeDomElement('div');
    footer.className = 'agy-composer-footer';
    const footerGroup = new FakeDomElement('div');
    const turboBtn = new FakeDomElement('button');
    turboBtn.setAttribute('data-testid', 'permissions-selector-trigger');
    turboBtn.textContent = 'Auto';
    footerGroup.appendChild(turboBtn);
    footer.appendChild(footerGroup);
    body.appendChild(footer);

    const titlebar = new FakeDomElement('div');
    titlebar.setAttribute('data-testid', 'pane-titlebar-toolbar');
    const auxBtn = new FakeDomElement('button');
    auxBtn.setAttribute('data-testid', 'toggle-aux-sidebar');
    auxBtn.setAttribute('aria-expanded', 'true');
    titlebar.appendChild(auxBtn);
    body.appendChild(titlebar);

    const winListeners = new Map<string, Array<() => void>>();
    const loc = {
        origin,
        href: `${origin}${pathname}`,
        pathname,
        search: '',
        hash: '',
    };

    const doc = {
        documentElement: html,
        body,
        createElement: (tag: string) => new FakeDomElement(tag),
        createElementNS: (_ns: string, tag: string) => new FakeDomElement(tag),
        createTextNode: (text: string) => {
            const t = new FakeDomElement('#text');
            t.textContent = text;
            return t;
        },
        getElementById: (id: string) => {
            const walk = (node: FakeDomElement): FakeDomElement | null => {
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
        addEventListener: () => {},
        removeEventListener: () => {},
    };

    const fetchSpy = vi.fn(
        options.fetchImpl ?? (async () => { throw new TypeError('Failed to fetch'); }),
    );

    const win: Record<string, unknown> = {
        innerWidth: 1440,
        innerHeight: 900,
        location: loc,
        addEventListener: (type: string, fn: () => void) => {
            const list = winListeners.get(type) ?? [];
            list.push(fn);
            winListeners.set(type, list);
        },
        removeEventListener: (type: string, fn: () => void) => {
            const list = winListeners.get(type);
            if (!list) { return; }
            const idx = list.indexOf(fn);
            if (idx >= 0) { list.splice(idx, 1); }
        },
        getComputedStyle: () => ({ backgroundColor: 'rgb(13, 16, 20)' }),
        matchMedia: () => ({ matches: false }),
    };

    const sandbox: Record<string, unknown> = {
        window: win,
        document: doc,
        navigator: {
            userAgent: options.userAgent ?? 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
            platform: options.userAgent?.includes('Windows') ? 'Win32' : 'MacIntel',
        },
        setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
        clearTimeout: (...args: Parameters<typeof clearTimeout>) => clearTimeout(...args),
        setInterval: () => 1,
        clearInterval: () => {},
        fetch: fetchSpy,
        Date,
    };
    win.window = win;

    const ctx = vm.createContext(sandbox);
    return {
        ctx,
        win,
        doc,
        loc,
        fetchSpy,
        dispatchWinEvent: (type: string) => {
            for (const fn of [...(winListeners.get(type) ?? [])]) { fn(); }
        },
    };
}

async function flushMicrotasks(rounds = 6): Promise<void> {
    for (let i = 0; i < rounds; i++) {
        await Promise.resolve();
    }
}

/** Minimal CDP fixture with a verified root frame, default world and optional binding support. */
function mockBindingSetup(origin: string, supported = true, emitDefault = true) {
    const listeners = new Set<(method: string, params?: Record<string, unknown>) => void>();
    const methods: string[] = [];
    const emit = (method: string, params?: Record<string, unknown>) => {
        for (const fn of listeners) { fn(method, params); }
    };
    const client: Pick<CdpClientLike, 'onEvent' | 'send'> = {
        onEvent(fn) {
            listeners.add(fn);
            return () => { listeners.delete(fn); };
        },
        async send<T>(method: string): Promise<T> {
            methods.push(method);
            if (method === 'Page.getFrameTree') { return { frameTree: { frame: { id: 'ROOT' } } } as T; }
            if (method === 'Runtime.enable' && emitDefault) {
                emit('Runtime.executionContextCreated', {
                    context: { id: 1, origin, auxData: { isDefault: true, frameId: 'ROOT' } },
                });
            }
            if (method === 'Runtime.addBinding' && !supported) { throw new Error('Method not supported'); }
            return {} as T;
        },
    };
    return { client, emit, methods };
}

describe('[cdp-binding-remote-ssh-v1185]', () => {
    const servers: http.Server[] = [];

    afterEach(async () => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        await Promise.all(servers.splice(0).map(s => new Promise<void>((resolve) => {
            s.closeAllConnections();
            s.close(() => resolve());
        })));
    });

    describe('1. buildOverlayActionReceiptScript & Trusted-Types contract', () => {
        it('exports CDP_ACTION_BINDING_NAME and builds safe receipt delivery script returning { ok, origin }', () => {
            expect(CDP_ACTION_BINDING_NAME).toBe('__acmOverlayActionV1');

            const receipt: CdpOverlayActionReceipt = {
                reqId: 'acm-1-1234',
                ok: true,
                command: 'focusConversation',
                result: { accepted: true, ackFocusRevision: 7 },
                error: '</script>\u2028\u2029&<>',
            };
            const script = buildOverlayActionReceiptScript(receipt);
            expect(script).not.toMatch(/\binnerHTML\b|\bouterHTML\b|\binsertAdjacentHTML\b|\bdocument\.write\b|\beval\s*\(|\bnew\s+Function\b/);
            expect(script).not.toContain('</script>');
            expect(() => new vm.Script(script)).not.toThrow();

            const dom = createBrowserDomHarness({ origin: 'https://127.0.0.1:62501' });
            // Runtime not mounted yet -> ok: false, returns origin
            const beforeMount = vm.runInContext(script, dom.ctx) as { ok: boolean; origin: string };
            expect(beforeMount).toEqual({ ok: false, origin: 'https://127.0.0.1:62501' });

            // Custom globalKey + deliverActionResult mock
            const delivered: CdpOverlayActionReceipt[] = [];
            dom.win['__CUSTOM_OVERLAY__'] = {
                deliverActionResult(r: CdpOverlayActionReceipt) {
                    delivered.push(r);
                    return true;
                },
            };
            const customRes = vm.runInContext(
                buildOverlayActionReceiptScript(receipt, { globalKey: '__CUSTOM_OVERLAY__' }),
                dom.ctx,
            ) as { ok: boolean; origin: string };
            expect(customRes).toEqual({ ok: true, origin: 'https://127.0.0.1:62501' });
            expect(delivered).toEqual([receipt]);
        });
    });

    describe('2. Remote-SSH (capo) end-to-end bidirectional CDP binding with ZERO fetch() calls', () => {
        it('succeeds for focusConversation, refresh, openPanel, and togglePause when fetch throws TypeError("Failed to fetch")', async () => {
            const origin = 'https://127.0.0.1:62501';
            const uuidA = '0323401e-1fdf-418a-a0eb-8697e0becc9f';
            const uuidB = '11111111-2222-4333-8444-555555555555';
            const dom = createBrowserDomHarness({
                origin,
                pathname: `/c/${uuidA}`,
                fetchImpl: async () => { throw new TypeError('Failed to fetch'); },
            });

            const receivedActions: CdpOverlayBridgeAction[] = [];
            const sentCommands: Array<{ method: string; params?: Record<string, unknown> }> = [];
            let open = true;
            const eventListeners = new Set<(method: string, params?: Record<string, unknown>) => void>();
            const emitEvent = (method: string, params?: Record<string, unknown>) => {
                for (const fn of [...eventListeners]) { fn(method, params); }
            };

            let failNextRefresh = false;
            const fakeClient: CdpClientLike = {
                get isOpen() { return open; },
                send: async <T = unknown>(method: string, params?: Record<string, unknown>) => {
                    sentCommands.push({ method, params });
                    if (method === 'Page.getFrameTree') {
                        return { frameTree: { frame: { id: 'FRAME_SSH_MAIN' } } } as T;
                    }
                    if (method === 'Runtime.enable') {
                        emitEvent('Runtime.executionContextCreated', {
                            context: {
                                id: 101,
                                origin,
                                auxData: { isDefault: true, frameId: 'FRAME_SSH_MAIN' },
                            },
                        });
                        return {} as T;
                    }
                    if (method === 'Runtime.addBinding' && typeof params?.name === 'string') {
                        const bindingName = params.name;
                        dom.win[bindingName] = (payload: string) => {
                            emitEvent('Runtime.bindingCalled', {
                                name: bindingName,
                                payload,
                                executionContextId: 101,
                            });
                        };
                        return {} as T;
                    }
                    return {} as T;
                },
                evaluate: async <T = unknown>(expr: string) => {
                    return vm.runInContext(expr, dom.ctx) as T;
                },
                onEvent: (fn) => {
                    eventListeners.add(fn);
                    return () => { eventListeners.delete(fn); };
                },
                close: async () => { open = false; },
            };

            const mgr = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: true,
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/ssh', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => [{
                    id: 'hub-ssh-1',
                    type: 'page',
                    title: 'Remote-SSH [capo] - Antigravity',
                    url: `${origin}/c/${uuidA}`,
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-ssh-1',
                }],
                connectClient: async () => fakeClient,
                onBridgeAction: async (action): Promise<void | CdpFocusAck> => {
                    receivedActions.push(action);
                    if (action.command === 'focusConversation') {
                        return { accepted: true, ackFocusRevision: action.focusRevision ?? 0 };
                    }
                    if (action.command === 'refresh' && failNextRefresh) {
                        throw new Error('Synthetic sidecar failure');
                    }
                },
            });

            try {
                await mgr.updatePayload(makeSamplePayload({ language: 'both' }));
                const st = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: true });
                expect(st.state).toBe('connected');
                await flushMicrotasks();

                // Verify CDP setup commands ran in order
                expect(sentCommands.map(c => c.method)).toEqual([
                    'Page.enable',
                    'Page.getFrameTree',
                    'Runtime.enable',
                    'Runtime.addBinding',
                ]);
                expect(sentCommands[3].params).toEqual({ name: CDP_ACTION_BINDING_NAME });

                // 1. Initial focusConversation succeeded over CDP binding with ZERO fetch calls!
                expect(dom.fetchSpy).not.toHaveBeenCalled();
                expect(receivedActions).toEqual([{
                    command: 'focusConversation',
                    source: 'topbar',
                    conversationId: uuidA,
                    isNewConversation: false,
                    targetId: 'hub-ssh-1',
                    focusRevision: 1,
                }]);

                // Subsequent identical updatePayload tick is deduplicated because ackFocusRevision: 1 was delivered!
                await mgr.updatePayload(makeSamplePayload({ contextPct: 52.0 }));
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(1);

                // Navigate to uuidB -> sends focusRevision: 2 over binding with ZERO fetch calls
                dom.loc.pathname = `/c/${uuidB}`;
                dom.loc.href = `${origin}/c/${uuidB}`;
                dom.dispatchWinEvent('popstate');
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(2);
                expect(receivedActions[1]).toEqual({
                    command: 'focusConversation',
                    source: 'topbar',
                    conversationId: uuidB,
                    isNewConversation: false,
                    targetId: 'hub-ssh-1',
                    focusRevision: 2,
                });

                // 2. Composer Refresh + Open Panel buttons succeed over binding and show "Sent / 已发送"
                const compHost = dom.doc.getElementById(CDP_COMPOSER_HOST_ID)!;
                const compSr = compHost.shadowRoot!;
                const compButtons = compSr.querySelector('.acm-actions')!.querySelectorAll('.acm-btn');
                const compOpenBtn = compButtons.find(b => b.classList.contains('is-primary'))!;
                const compRefreshBtn = compButtons.find(b => !b.classList.contains('is-primary'))!;
                const compFeedback = compSr.querySelector('.acm-footer-pill')!.querySelector('[role="status"]')!;

                compRefreshBtn.click();
                await flushMicrotasks();
                expect(receivedActions[2]).toEqual({
                    command: 'refresh',
                    source: 'composer',
                    targetId: 'hub-ssh-1',
                });
                expect(compFeedback.textContent).toBe('Sent / 已发送');

                compOpenBtn.click();
                await flushMicrotasks();
                expect(receivedActions[3]).toEqual({
                    command: 'openPanel',
                    source: 'composer',
                    targetId: 'hub-ssh-1',
                });
                expect(compFeedback.textContent).toBe('Sent / 已发送');

                // 3. TopBar Refresh + Open Panel (with targetTab='models') succeed over binding
                const topHost = dom.doc.getElementById(CDP_TOPBAR_HOST_ID)!;
                const topSr = topHost.shadowRoot!;
                const topOpenBtn = topSr.querySelector('.acm-qp-head-actions')!.querySelector('.is-primary')!;
                const topRefreshBtn = topSr.querySelector('.acm-qp-head-actions')!.querySelectorAll('.acm-btn')[0];
                const topFeedback = topSr.querySelector('.acm-qp-footer')!.querySelector('[role="status"]')!;

                topOpenBtn.click();
                await flushMicrotasks();
                expect(receivedActions[4]).toEqual({
                    command: 'openPanel',
                    source: 'topbar',
                    targetId: 'hub-ssh-1',
                    targetTab: 'models',
                });
                expect(topFeedback.textContent).toBe('Sent / 已发送');

                topRefreshBtn.click();
                await flushMicrotasks();
                expect(receivedActions[5]).toEqual({
                    command: 'refresh',
                    source: 'topbar',
                    targetId: 'hub-ssh-1',
                });
                expect(topFeedback.textContent).toBe('Sent / 已发送');

                // 4. togglePause over binding succeeds with targetId and receipt delivery
                const runtimeHandle = dom.win[CDP_RUNTIME_GLOBAL_KEY] as CdpOverlayGlobalHandle;
                expect(typeof runtimeHandle.deliverActionResult).toBe('function');
                const deliverSpy = vi.spyOn(runtimeHandle, 'deliverActionResult');
                // Capture current token via another binding call or directly invoke binding with valid active grant
                const currentGrantToken = (() => {
                    let captured = '';
                    const origFn = dom.win[CDP_ACTION_BINDING_NAME] as (raw: string) => void;
                    dom.win[CDP_ACTION_BINDING_NAME] = (raw: string) => {
                        captured = (JSON.parse(raw) as { token: string }).token;
                        origFn(raw);
                    };
                    compRefreshBtn.click();
                    dom.win[CDP_ACTION_BINDING_NAME] = origFn;
                    return captured;
                })();
                await flushMicrotasks();
                expect(currentGrantToken).toMatch(/^[a-f0-9]{64}$/);

                (dom.win[CDP_ACTION_BINDING_NAME] as (raw: string) => void)(JSON.stringify({
                    reqId: 'pause-req-1',
                    token: currentGrantToken,
                    origin,
                    command: 'togglePause',
                    source: 'topbar',
                }));
                await flushMicrotasks();
                expect(receivedActions.some(a => a.command === 'togglePause' && a.targetId === 'hub-ssh-1')).toBe(true);
                expect(deliverSpy).toHaveBeenCalledWith({
                    reqId: 'pause-req-1',
                    ok: true,
                    command: 'togglePause',
                });

                // 5. Handler error delivers ok: false receipt -> feedback shows "Unavailable / 不可用"
                failNextRefresh = true;
                compRefreshBtn.click();
                await flushMicrotasks();
                expect(compFeedback.textContent).toBe('Unavailable / 不可用');

                // ZERO HTTP fetch() calls throughout the entire Remote-SSH session!
                expect(dom.fetchSpy).not.toHaveBeenCalled();
            } finally {
                await mgr.dispose();
            }
        });
    });

    describe('3. Security boundaries: cross-origin, wrong/revoked token, sub-frame executionContextId, & Page.frameNavigated rotation', () => {
        it('enforces origin, token, executionContextId, payload size, and Page.frameNavigated token rotation', async () => {
            const origin = 'https://127.0.0.1:62501';
            const receivedActions: CdpOverlayBridgeAction[] = [];
            const evaluatedScripts: string[] = [];
            let open = true;
            const eventListeners = new Set<(method: string, params?: Record<string, unknown>) => void>();
            const emitEvent = (method: string, params?: Record<string, unknown>) => {
                for (const fn of [...eventListeners]) { fn(method, params); }
            };
            const injectedTokens: string[] = [];

            const fakeClient: CdpClientLike = {
                get isOpen() { return open; },
                send: async <T = unknown>(method: string) => {
                    if (method === 'Page.getFrameTree') {
                        return { frameTree: { frame: { id: 'MAIN_FRAME_1' } } } as T;
                    }
                    if (method === 'Runtime.enable') {
                        // Main frame default context
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 10, origin, auxData: { isDefault: true, frameId: 'MAIN_FRAME_1' } },
                        });
                        // Sub-frame iframe context
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 20, origin, auxData: { isDefault: true, frameId: 'SUB_IFRAME_1' } },
                        });
                        // Isolated world in main frame
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 30, origin, auxData: { isDefault: false, frameId: 'MAIN_FRAME_1' } },
                        });
                        // Cross-origin context
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 40, origin: 'https://evil.example.com', auxData: { isDefault: true, frameId: 'MAIN_FRAME_1' } },
                        });
                        return {} as T;
                    }
                    return {} as T;
                },
                evaluate: async <T = unknown>(expr: string) => {
                    evaluatedScripts.push(expr);
                    const m = /"bridgeToken":"([a-f0-9]{64})"/.exec(expr);
                    if (m) { injectedTokens.push(m[1]); }
                    return { ok: true, origin } as T;
                },
                onEvent: (fn) => {
                    eventListeners.add(fn);
                    return () => { eventListeners.delete(fn); };
                },
                close: async () => { open = false; },
            };

            const mgr = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: true,
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/sec', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => [{
                    id: 'hub-sec',
                    type: 'page',
                    title: 'Antigravity',
                    url: `${origin}/`,
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-sec',
                }],
                connectClient: async () => fakeClient,
                onBridgeAction: (action) => { receivedActions.push(action); },
            });

            try {
                await mgr.updatePayload(makeSamplePayload());
                await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                const token1 = injectedTokens.at(-1)!;
                expect(token1).toMatch(/^[a-f0-9]{64}$/);
                const evalCountBefore = evaluatedScripts.length;

                // 1. Sub-frame (id=20), isolated world (id=30), and cross-origin (id=40) executionContextId -> REJECTED
                for (const badCtxId of [20, 30, 40]) {
                    emitEvent('Runtime.bindingCalled', {
                        name: CDP_ACTION_BINDING_NAME,
                        executionContextId: badCtxId,
                        payload: JSON.stringify({ reqId: `bad-ctx-${badCtxId}`, token: token1, origin, command: 'refresh' }),
                    });
                }

                // 2. Cross-origin / null / wrong-port origin -> REJECTED
                for (const badOrigin of ['https://evil.example.com', 'null', '', 'https://127.0.0.1:9999']) {
                    emitEvent('Runtime.bindingCalled', {
                        name: CDP_ACTION_BINDING_NAME,
                        executionContextId: 10,
                        payload: JSON.stringify({ reqId: 'bad-origin', token: token1, origin: badOrigin, command: 'refresh' }),
                    });
                }

                // 3. Wrong token / wrong binding name / malformed JSON / oversized (>16KB) -> REJECTED
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 10,
                    payload: JSON.stringify({ reqId: 'bad-tok', token: '0'.repeat(64), origin, command: 'refresh' }),
                });
                emitEvent('Runtime.bindingCalled', {
                    name: '__wrongBindingName',
                    executionContextId: 10,
                    payload: JSON.stringify({ reqId: 'wrong-name', token: token1, origin, command: 'refresh' }),
                });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 10,
                    payload: '{not-json',
                });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 10,
                    payload: JSON.stringify({ reqId: 'huge', token: token1, origin, command: 'refresh', pad: 'x'.repeat(20_000) }),
                });

                await flushMicrotasks();
                expect(receivedActions).toEqual([]);
                // Unauthenticated / rejected callers must NOT trigger any evaluateOnHub script execution!
                expect(evaluatedScripts.length).toBe(evalCountBefore);

                // 4. Unsupported command & invalid focusConversation from authenticated main frame -> no action, error receipt delivered
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 10,
                    payload: JSON.stringify({ reqId: 'bad-cmd', token: token1, origin, command: 'execShell' }),
                });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 10,
                    payload: JSON.stringify({
                        reqId: 'bad-focus',
                        token: token1,
                        origin,
                        command: 'focusConversation',
                        conversationId: '../etc/passwd',
                        isNewConversation: false,
                    }),
                });
                await flushMicrotasks();
                expect(receivedActions).toEqual([]);
                expect(evaluatedScripts.slice(evalCountBefore).some(s => s.includes('"reqId":"bad-cmd"') && s.includes('"ok":false'))).toBe(true);
                expect(evaluatedScripts.slice(evalCountBefore).some(s => s.includes('"reqId":"bad-focus"') && s.includes('"ok":false'))).toBe(true);

                // 5. Main frame valid call succeeds
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 10,
                    payload: JSON.stringify({ reqId: 'ok-1', token: token1, origin, command: 'refresh', source: 'composer' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toEqual([{ command: 'refresh', source: 'composer', targetId: 'hub-sec' }]);

                // 6. Same-origin Page.frameNavigated rotates token & updates mainFrameId
                emitEvent('Runtime.executionContextsCleared', {});
                emitEvent('Page.frameNavigated', { frame: { id: 'MAIN_FRAME_2', url: `${origin}/c/next` } });
                emitEvent('Runtime.executionContextCreated', {
                    context: { id: 11, origin, auxData: { isDefault: true, frameId: 'MAIN_FRAME_2' } },
                });
                emitEvent('Runtime.executionContextCreated', {
                    context: { id: 12, origin, auxData: { isDefault: true, frameId: 'MAIN_FRAME_1' } },
                });

                // Old token1 is IMMEDIATELY rejected!
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 11,
                    payload: JSON.stringify({ reqId: 'stale-tok', token: token1, origin, command: 'refresh' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(1);

                // Next updatePayload delivers rotated token2
                await mgr.updatePayload(makeSamplePayload({ contextPct: 55 }));
                const token2 = injectedTokens.at(-1)!;
                expect(token2).not.toBe(token1);

                // Old frameId context (12) is rejected even with token2; new mainFrameId context (11) succeeds!
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 12,
                    payload: JSON.stringify({ reqId: 'old-frame', token: token2, origin, command: 'togglePause' }),
                });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 11,
                    payload: JSON.stringify({ reqId: 'new-frame-ok', token: token2, origin, command: 'togglePause', source: 'topbar' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(2);
                expect(receivedActions[1]).toEqual({ command: 'togglePause', source: 'topbar', targetId: 'hub-sec' });

                // 7. Runtime.executionContextDestroyed removing the LAST main-frame context MUST still fail closed!
                emitEvent('Runtime.executionContextDestroyed', { executionContextId: 11 });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 11,
                    payload: JSON.stringify({ reqId: 'destroyed-last-ctx', token: token2, origin, command: 'refresh' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(2);

                // 8. Cross-origin Page.frameNavigated revokes grant & closes target immediately
                emitEvent('Page.frameNavigated', { frame: { id: 'MAIN_FRAME_2', url: 'https://evil.example.com/' } });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 11,
                    payload: JSON.stringify({ reqId: 'post-xorigin', token: token2, origin, command: 'refresh' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(2);
                expect(open).toBe(false);
            } finally {
                await mgr.dispose();
            }
        });

        it('fails closed when mainFrameContextIds becomes empty (executionContextsCleared / last-context-destroyed / sub-frame-only) and rejects opaque origin:"" or missing auxData.frameId', async () => {
            const origin = 'https://127.0.0.1:62501';
            const receivedActions: CdpOverlayBridgeAction[] = [];
            let open = true;
            const eventListeners = new Set<(method: string, params?: Record<string, unknown>) => void>();
            const emitEvent = (method: string, params?: Record<string, unknown>) => {
                for (const fn of [...eventListeners]) { fn(method, params); }
            };
            const injectedTokens: string[] = [];

            const fakeClient: CdpClientLike = {
                get isOpen() { return open; },
                send: async <T = unknown>(method: string) => {
                    if (method === 'Page.getFrameTree') {
                        return { frameTree: { frame: { id: 'MAIN_FRAME_STRICT' } } } as T;
                    }
                    if (method === 'Runtime.enable') {
                        // Only hostile/invalid contexts initially observed -> mainFrameContextIds stays EMPTY!
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 50, origin: '', auxData: { isDefault: true, frameId: 'MAIN_FRAME_STRICT' } },
                        });
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 51, auxData: { isDefault: true, frameId: 'MAIN_FRAME_STRICT' } },
                        });
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 52, origin, auxData: { isDefault: true } },
                        });
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 53, origin, auxData: { isDefault: true, frameId: '' } },
                        });
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 54, origin },
                        });
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 55, origin, auxData: { isDefault: true, frameId: 'SUB_FRAME_X' } },
                        });
                        return {} as T;
                    }
                    return {} as T;
                },
                evaluate: async <T = unknown>(expr: string) => {
                    const m = /"bridgeToken":"([a-f0-9]{64})"/.exec(expr);
                    if (m) { injectedTokens.push(m[1]); }
                    return { ok: true, origin } as T;
                },
                onEvent: (fn) => {
                    eventListeners.add(fn);
                    return () => { eventListeners.delete(fn); };
                },
                close: async () => { open = false; },
            };

            const mgr = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: true,
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/strict', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => [{
                    id: 'hub-strict',
                    type: 'page',
                    title: 'Antigravity',
                    url: `${origin}/`,
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-strict',
                }],
                connectClient: async () => fakeClient,
                onBridgeAction: (action) => { receivedActions.push(action); },
            });

            try {
                await mgr.updatePayload(makeSamplePayload());
                await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                const token = injectedTokens.at(-1)!;
                expect(token).toMatch(/^[a-f0-9]{64}$/);

                // 1. All empty-origin / missing-origin / missing-frameId / sub-frame contexts AND omitted executionContextId MUST fail closed!
                for (const badId of [50, 51, 52, 53, 54, 55, 999, undefined]) {
                    emitEvent('Runtime.bindingCalled', {
                        name: CDP_ACTION_BINDING_NAME,
                        ...(badId !== undefined ? { executionContextId: badId } : {}),
                        payload: JSON.stringify({ reqId: `strict-${String(badId)}`, token, origin, command: 'refresh' }),
                    });
                }
                await flushMicrotasks();
                expect(receivedActions).toEqual([]);

                // 2. Valid main-frame context created -> accepted!
                emitEvent('Runtime.executionContextCreated', {
                    context: { id: 60, origin, auxData: { isDefault: true, frameId: 'MAIN_FRAME_STRICT' } },
                });
                // Omitted executionContextId MUST STILL be rejected even when a valid context exists!
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    payload: JSON.stringify({ reqId: 'omitted-id', token, origin, command: 'refresh' }),
                });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 60,
                    payload: JSON.stringify({ reqId: 'valid-60', token, origin, command: 'refresh', source: 'composer' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toEqual([{ command: 'refresh', source: 'composer', targetId: 'hub-strict' }]);

                // 3. Destroying the LAST main-frame context (60) leaves mainFrameContextIds empty -> MUST fail closed!
                emitEvent('Runtime.executionContextDestroyed', { executionContextId: 60 });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 60,
                    payload: JSON.stringify({ reqId: 'after-destroy-last', token, origin, command: 'refresh' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(1);

                // 4. Recreate valid context (61), then clear ALL contexts via Runtime.executionContextsCleared -> MUST fail closed!
                emitEvent('Runtime.executionContextCreated', {
                    context: { id: 61, origin, auxData: { isDefault: true, frameId: 'MAIN_FRAME_STRICT' } },
                });
                emitEvent('Runtime.executionContextsCleared', {});
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 61,
                    payload: JSON.stringify({ reqId: 'after-cleared', token, origin, command: 'refresh' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(1);

                // 5. New valid main-frame context (62) after clear works cleanly!
                emitEvent('Runtime.executionContextCreated', {
                    context: { id: 62, origin, auxData: { isDefault: true, frameId: 'MAIN_FRAME_STRICT' } },
                });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 62,
                    payload: JSON.stringify({ reqId: 'recovered-62', token, origin, command: 'togglePause', source: 'topbar' }),
                });
                await flushMicrotasks();
                expect(receivedActions).toHaveLength(2);
                expect(receivedActions[1]).toEqual({ command: 'togglePause', source: 'topbar', targetId: 'hub-strict' });
            } finally {
                await mgr.dispose();
            }
        });

        it('re-checks grant and enabled state inside microtask before invoking onBridgeAction on same-tick revocation or navigation', async () => {
            const origin = 'https://127.0.0.1:62501';
            const receivedActions: CdpOverlayBridgeAction[] = [];
            const evaluatedScripts: string[] = [];
            let open = true;
            const eventListeners = new Set<(method: string, params?: Record<string, unknown>) => void>();
            const emitEvent = (method: string, params?: Record<string, unknown>) => {
                for (const fn of [...eventListeners]) { fn(method, params); }
            };
            const injectedTokens: string[] = [];

            const fakeClient: CdpClientLike = {
                get isOpen() { return open; },
                send: async <T = unknown>(method: string) => {
                    if (method === 'Page.getFrameTree') {
                        return { frameTree: { frame: { id: 'MAIN_FRAME_RACE' } } } as T;
                    }
                    if (method === 'Runtime.enable') {
                        emitEvent('Runtime.executionContextCreated', {
                            context: { id: 70, origin, auxData: { isDefault: true, frameId: 'MAIN_FRAME_RACE' } },
                        });
                        return {} as T;
                    }
                    return {} as T;
                },
                onEvent: (listener) => {
                    eventListeners.add(listener);
                    return () => { eventListeners.delete(listener); };
                },
                evaluate: async <T = unknown>(expr: string) => {
                    evaluatedScripts.push(expr);
                    const tokMatch = /"bridgeToken":"([0-9a-f]{64})"/.exec(expr);
                    if (tokMatch) { injectedTokens.push(tokMatch[1]); }
                    return { ok: true, origin } as T;
                },
                close: async () => { open = false; },
            };

            const mgr = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: true,
                discoverActivePort: () => ({ port: 62501, wsPath: '/devtools/browser/race', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => [{
                    id: 'hub-race',
                    type: 'page',
                    title: 'Antigravity',
                    url: `${origin}/c/race`,
                    webSocketDebuggerUrl: 'ws://127.0.0.1:62501/devtools/page/hub-race',
                }],
                connectClient: async () => fakeClient,
                onBridgeAction: async (action) => {
                    receivedActions.push(action);
                    return { accepted: true, ackFocusRevision: action.focusRevision ?? 0 };
                },
            });

            try {
                await mgr.updatePayload(makeSamplePayload({ cascadeId: '11111111-2222-4333-8444-555555555555' }));
                await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: true });
                const token1 = injectedTokens.at(-1)!;
                expect(token1).toMatch(/^[0-9a-f]{64}$/);

                // 1. Same-tick Page.frameNavigated rotates grant BEFORE queued microtask runs -> MUST drop both focusConversation & refresh!
                const evalCountBeforeNav = evaluatedScripts.length;
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 70,
                    payload: JSON.stringify({
                        reqId: 'race-focus-nav',
                        token: token1,
                        origin,
                        command: 'focusConversation',
                        conversationId: '22222222-3333-4444-8555-666666666666',
                        focusRevision: 9,
                    }),
                });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 70,
                    payload: JSON.stringify({
                        reqId: 'race-refresh-nav',
                        token: token1,
                        origin,
                        command: 'refresh',
                        source: 'composer',
                    }),
                });
                emitEvent('Page.frameNavigated', { frame: { id: 'MAIN_FRAME_RACE_2', url: `${origin}/c/next` } });
                await flushMicrotasks();
                expect(receivedActions).toEqual([]);
                expect(evaluatedScripts.slice(evalCountBeforeNav).some(s => s.includes('race-focus-nav') || s.includes('race-refresh-nav'))).toBe(false);

                // 2. Refresh rotated token2, then same-tick dispose() revokes grant BEFORE microtask runs -> MUST drop both commands!
                emitEvent('Runtime.executionContextCreated', {
                    context: { id: 71, origin, auxData: { isDefault: true, frameId: 'MAIN_FRAME_RACE_2' } },
                });
                await mgr.updatePayload(makeSamplePayload({ contextPct: 48 }));
                const token2 = injectedTokens.at(-1)!;
                expect(token2).not.toBe(token1);

                const evalCountBeforeDispose = evaluatedScripts.length;
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 71,
                    payload: JSON.stringify({
                        reqId: 'race-focus-dispose',
                        token: token2,
                        origin,
                        command: 'focusConversation',
                        conversationId: '33333333-4444-4555-8666-777777777777',
                        focusRevision: 10,
                    }),
                });
                emitEvent('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME,
                    executionContextId: 71,
                    payload: JSON.stringify({
                        reqId: 'race-refresh-dispose',
                        token: token2,
                        origin,
                        command: 'refresh',
                        source: 'topbar',
                    }),
                });
                const disposePromise = mgr.dispose();
                await flushMicrotasks();
                await disposePromise;
                expect(receivedActions).toEqual([]);
                expect(evaluatedScripts.slice(evalCountBeforeDispose).some(s => s.includes('race-focus-dispose') || s.includes('race-refresh-dispose'))).toBe(false);
            } finally {
                await mgr.dispose();
            }
        });

        it('preserves bridgeBinding alongside bridgeUrl on missingRuntime re-bootstrap with rotated token', async () => {
            const origin = 'https://127.0.0.1:62501';
            const evals: string[] = [];
            let open = true;
            let updateCalls = 0;

            const fakeClient: CdpClientLike = {
                get isOpen() { return open; },
                ...mockBindingSetup(origin).client,
                evaluate: async <T = unknown>(expr: string) => {
                    evals.push(expr);
                    if (expr.includes('rt.applyState(')) {
                        updateCalls += 1;
                        if (updateCalls === 1) {
                            return { ok: false, missingRuntime: true, origin } as T;
                        }
                    }
                    return { ok: true, origin } as T;
                },
                close: async () => { open = false; },
            };

            const mgr = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: true,
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/rot', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => [{
                    id: 'hub-rot',
                    type: 'page',
                    title: 'Antigravity',
                    url: `${origin}/`,
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-rot',
                }],
                connectClient: async () => fakeClient,
            });

            try {
                await mgr.updatePayload(makeSamplePayload());
                await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });

                const applyEvals = evals.filter(e => e.includes('rt.applyState('));
                expect(applyEvals).toHaveLength(2);
                expect(applyEvals[0]).toContain(`"bridgeBinding":"${CDP_ACTION_BINDING_NAME}"`);
                expect(applyEvals[1]).toContain(`"bridgeBinding":"${CDP_ACTION_BINDING_NAME}"`);
                expect(applyEvals[1]).toContain('"bridgeUrl":"http://127.0.0.1:');

                const tok1 = /"bridgeToken":"([a-f0-9]{64})"/.exec(applyEvals[0])?.[1];
                const tok2 = /"bridgeToken":"([a-f0-9]{64})"/.exec(applyEvals[1])?.[1];
                expect(tok1).toBeTruthy();
                expect(tok2).toBeTruthy();
                expect(tok2).not.toBe(tok1);
            } finally {
                await mgr.dispose();
            }
        });
    });

    describe('4. 4,000ms timeout guard, unmount("all") cleanup, & HTTP fallback when binding absent', () => {
        it('times out unanswered binding calls after 4,000ms with Offline / 未连接 and resets focusDelivery for retry', () => {
            vi.useFakeTimers();
            const origin = 'https://127.0.0.1:62501';
            const uuidA = '0323401e-1fdf-418a-a0eb-8697e0becc9f';
            const dom = createBrowserDomHarness({ origin, pathname: `/c/${uuidA}` });

            const capturedCalls: Array<Record<string, unknown>> = [];
            dom.win[CDP_ACTION_BINDING_NAME] = (raw: string) => {
                capturedCalls.push(JSON.parse(raw) as Record<string, unknown>);
                // Intentionally never deliver a receipt!
            };

            const token = crypto.randomBytes(32).toString('hex');
            const payload = makeSamplePayload({
                language: 'both',
                bridgeBinding: CDP_ACTION_BINDING_NAME,
                bridgeToken: token,
                // Omit bridgeUrl to also verify binding-only channel keeps buttons visible!
                bridgeUrl: undefined,
            });

            vm.runInContext(buildOverlayBootstrapScript(), dom.ctx);
            vm.runInContext(buildOverlayUpdateScript(payload, { appComposerRingEnabled: true, appTopBarEnabled: true }), dom.ctx);

            // Initial focusConversation sent via binding
            expect(capturedCalls).toHaveLength(1);
            expect(capturedCalls[0].command).toBe('focusConversation');
            expect(dom.fetchSpy).not.toHaveBeenCalled();

            // Refresh button is visible even without bridgeUrl because binding channel is active
            const compHost = dom.doc.getElementById(CDP_COMPOSER_HOST_ID)!;
            const compSr = compHost.shadowRoot!;
            const refreshBtn = compSr.querySelector('.acm-actions')!.querySelectorAll('.acm-btn').find(b => !b.classList.contains('is-primary'))!;
            const feedbackEl = compSr.querySelector('.acm-footer-pill')!.querySelector('[role="status"]')!;
            expect(refreshBtn.style.display).not.toBe('none');

            refreshBtn.click();
            expect(capturedCalls).toHaveLength(2);
            expect(capturedCalls[1].command).toBe('refresh');

            // At 3,999ms, still waiting
            vi.advanceTimersByTime(3_999);
            expect(feedbackEl.textContent).toBe('');

            // At 4,000ms, timeout triggers Offline / 未连接 and resets focusDelivery to 'ready'
            vi.advanceTimersByTime(1);
            expect(feedbackEl.textContent).toBe('Offline / 未连接');

            // Next applyState retries focusConversation because previous attempt timed out -> 'ready'
            vm.runInContext(buildOverlayUpdateScript(payload, { appComposerRingEnabled: true, appTopBarEnabled: true }), dom.ctx);
            expect(capturedCalls).toHaveLength(3);
            expect(capturedCalls[2].command).toBe('focusConversation');
            expect(capturedCalls[2].focusRevision).toBe(1);
            expect(dom.fetchSpy).not.toHaveBeenCalled();
        });

        it('clears all pending binding timers and settles cleanly on unmount("all")', () => {
            vi.useFakeTimers();
            const dom = createBrowserDomHarness({ origin: 'https://127.0.0.1:62501', pathname: '/c/0323401e-1fdf-418a-a0eb-8697e0becc9f' });
            const calls: string[] = [];
            dom.win[CDP_ACTION_BINDING_NAME] = (raw: string) => { calls.push(raw); };

            const payload = makeSamplePayload({
                bridgeBinding: CDP_ACTION_BINDING_NAME,
                bridgeToken: crypto.randomBytes(32).toString('hex'),
            });

            vm.runInContext(buildOverlayBootstrapScript(), dom.ctx);
            vm.runInContext(buildOverlayUpdateScript(payload, { appComposerRingEnabled: true, appTopBarEnabled: true }), dom.ctx);

            const compSr = dom.doc.getElementById(CDP_COMPOSER_HOST_ID)!.shadowRoot!;
            const refreshBtn = compSr.querySelector('.acm-actions')!.querySelectorAll('.acm-btn').find(b => !b.classList.contains('is-primary'))!;
            const feedbackEl = compSr.querySelector('.acm-footer-pill')!.querySelector('[role="status"]')!;
            refreshBtn.click();
            expect(calls).toHaveLength(2); // focusConversation + refresh

            // Unmount all while both calls are pending
            vm.runInContext(buildOverlayUnmountScript('all'), dom.ctx);
            expect(dom.win[CDP_RUNTIME_GLOBAL_KEY]).toBeUndefined();

            // Advancing well past 4,000ms must NOT fire stale timeout callbacks or mutate unmounted feedbackEl
            vi.advanceTimersByTime(10_000);
            expect(feedbackEl.textContent).toBe('');
            expect(vi.getTimerCount()).toBe(0);
        });

        it('falls back cleanly to HTTP fetch when Runtime.addBinding is unavailable or binding function is absent', async () => {
            const origin = 'https://127.0.0.1:62501';
            const uuidA = '0323401e-1fdf-418a-a0eb-8697e0becc9f';
            const dom = createBrowserDomHarness({
                origin,
                pathname: `/c/${uuidA}`,
                fetchImpl: async () => ({
                    ok: true,
                    json: async () => ({ ok: true, result: { accepted: true, ackFocusRevision: 1 } }),
                }),
            });

            // 1. Injector gracefully sets bindingReady=false when Runtime.addBinding rejects on minimal CDP mock
            const evals: string[] = [];
            let open = true;
            const setup = mockBindingSetup(origin, false);
            const minimalClient: CdpClientLike = {
                get isOpen() { return open; },
                ...setup.client,
                evaluate: async <T = unknown>(expr: string) => {
                    evals.push(expr);
                    return vm.runInContext(expr, dom.ctx) as T;
                },
                close: async () => { open = false; },
            };

            const mgr = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: true,
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/min', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => [{
                    id: 'hub-min',
                    type: 'page',
                    title: 'Antigravity',
                    url: `${origin}/c/${uuidA}`,
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-min',
                }],
                connectClient: async () => minimalClient,
            });

            try {
                await mgr.updatePayload(makeSamplePayload());
                const st = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: true });
                expect(st.state).toBe('connected');
                await flushMicrotasks();

                expect(setup.methods).toContain('Runtime.addBinding');
                const updateExpr = evals.find(e => e.includes('rt.applyState('))!;
                expect(updateExpr).toContain('"bridgeUrl":"http://127.0.0.1:');
                expect(updateExpr).not.toContain('bridgeBinding');
                expect(dom.fetchSpy).toHaveBeenCalledTimes(1);
                expect(String(dom.fetchSpy.mock.calls[0][0])).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/api\/overlay\/action$/);
            } finally {
                await mgr.dispose();
            }
        });
    });

    describe('5. Real loopback RFC 6455 CdpWebSocketClient wire-level binding round-trip & cross-platform support', () => {
        it('completes a real WebSocket Runtime.addBinding -> Runtime.bindingCalled -> Runtime.evaluate receipt round-trip', async () => {
            const origin = 'https://127.0.0.1:62501';
            const receivedCdpMethods: string[] = [];
            const receiptEvals: string[] = [];
            const receivedActions: CdpOverlayBridgeAction[] = [];
            let injectedToken = '';
            const connection: { socket?: import('stream').Duplex } = {};

            const srv = http.createServer((_req, res) => {
                res.writeHead(426);
                res.end();
            });
            srv.on('upgrade', (req, socket) => {
                connection.socket = socket;
                socket.on('error', () => {});
                const key = req.headers['sec-websocket-key'];
                if (typeof key !== 'string') { socket.destroy(); return; }
                const accept = computeWebSocketAcceptKey(key);
                socket.write(
                    'HTTP/1.1 101 Switching Protocols\r\n'
                    + 'Upgrade: websocket\r\n'
                    + 'Connection: Upgrade\r\n'
                    + `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
                );

                const decoder = new WebSocketFrameDecoder();
                const sendJson = (obj: Record<string, unknown>) => {
                    socket.write(encodeWebSocketFrame({
                        opcode: WS_OPCODE.TEXT,
                        payload: Buffer.from(JSON.stringify(obj), 'utf8'),
                        mask: false,
                    }));
                };

                socket.on('data', (chunk: Buffer) => {
                    for (const msg of decoder.push(chunk)) {
                        if (msg.opcode === WS_OPCODE.CLOSE) { socket.destroy(); return; }
                        if (msg.opcode !== WS_OPCODE.TEXT) { continue; }
                        const reqMsg = JSON.parse(msg.payload.toString('utf8')) as {
                            id: number;
                            method: string;
                            params?: { expression?: string };
                        };
                        receivedCdpMethods.push(reqMsg.method);
                        if (reqMsg.method === 'Page.getFrameTree') {
                            sendJson({ id: reqMsg.id, result: { frameTree: { frame: { id: 'WS_MAIN' } } } });
                        } else if (reqMsg.method === 'Runtime.enable') {
                            sendJson({
                                method: 'Runtime.executionContextCreated',
                                params: { context: { id: 1, origin, auxData: { isDefault: true, frameId: 'WS_MAIN' } } },
                            });
                            sendJson({ id: reqMsg.id, result: {} });
                        } else if (reqMsg.method === 'Runtime.evaluate') {
                            const expr = reqMsg.params?.expression ?? '';
                            const m = /"bridgeToken":"([a-f0-9]{64})"/.exec(expr);
                            if (m) { injectedToken = m[1]; }
                            if (expr.includes('rt.deliverActionResult(')) { receiptEvals.push(expr); }
                            sendJson({ id: reqMsg.id, result: { result: { value: { ok: true, origin } } } });
                        } else {
                            sendJson({ id: reqMsg.id, result: {} });
                        }
                    }
                });
            });
            servers.push(srv);
            await new Promise<void>(resolve => srv.listen(0, '127.0.0.1', resolve));
            const wsPort = (srv.address() as AddressInfo).port;

            const mgr = createCdpAmbientOverlayManager({
                platform: 'linux',
                enableActionBridge: true,
                discoverActivePort: () => ({ port: wsPort, wsPath: '/devtools/browser/ws', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => [{
                    id: 'hub-ws',
                    type: 'page',
                    title: 'Antigravity',
                    url: `${origin}/`,
                    webSocketDebuggerUrl: `ws://127.0.0.1:${wsPort}/devtools/page/hub-ws`,
                }],
                onBridgeAction: async (action) => {
                    receivedActions.push(action);
                    if (action.command === 'focusConversation') {
                        return { accepted: true, ackFocusRevision: action.focusRevision ?? 0 };
                    }
                },
            });

            try {
                await mgr.updatePayload(makeSamplePayload());
                const st = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                expect(st.state).toBe('connected');
                expect(receivedCdpMethods).toContain('Runtime.enable');
                expect(receivedCdpMethods).toContain('Runtime.addBinding');
                expect(injectedToken).toMatch(/^[a-f0-9]{64}$/);
                expect(connection.socket).toBeTruthy();

                // Server pushes a real RFC 6455 Runtime.bindingCalled event frame
                connection.socket!.write(encodeWebSocketFrame({
                    opcode: WS_OPCODE.TEXT,
                    payload: Buffer.from(JSON.stringify({
                        method: 'Runtime.bindingCalled',
                        params: {
                            name: CDP_ACTION_BINDING_NAME,
                            executionContextId: 1,
                            payload: JSON.stringify({
                                reqId: 'ws-req-42',
                                token: injectedToken,
                                origin,
                                command: 'focusConversation',
                                source: 'composer',
                                conversationId: '0323401e-1fdf-418a-a0eb-8697e0becc9f',
                                isNewConversation: false,
                                focusRevision: 4,
                            }),
                        },
                    }), 'utf8'),
                    mask: false,
                }));

                await vi.waitFor(() => {
                    expect(receivedActions).toHaveLength(1);
                    expect(receiptEvals).toHaveLength(1);
                }, { timeout: 2_000 });

                expect(receivedActions[0]).toEqual({
                    command: 'focusConversation',
                    source: 'composer',
                    conversationId: '0323401e-1fdf-418a-a0eb-8697e0becc9f',
                    isNewConversation: false,
                    targetId: 'hub-ws',
                    focusRevision: 4,
                });
                expect(receiptEvals[0]).toContain('"reqId":"ws-req-42"');
                expect(receiptEvals[0]).toContain('"ackFocusRevision":4');
            } finally {
                await mgr.dispose();
                connection.socket?.destroy();
            }
        });

        it.each(['darwin', 'win32', 'linux'] as const)(
            'enables Runtime.addBinding and dispatches actions identically on %s',
            async (platform) => {
                const origin = 'https://127.0.0.1:62501';
                const actions: CdpOverlayBridgeAction[] = [];
                let open = true;
                let injectedToken = '';
                const setup = mockBindingSetup(origin);

                const fakeClient: CdpClientLike = {
                    get isOpen() { return open; },
                    ...setup.client,
                    evaluate: async <T = unknown>(expr: string) => {
                        const m = /"bridgeToken":"([a-f0-9]{64})"/.exec(expr);
                        if (m) { injectedToken = m[1]; }
                        return { ok: true, origin } as T;
                    },
                    close: async () => { open = false; },
                };

                const mgr = createCdpAmbientOverlayManager({
                    platform,
                    enableActionBridge: true,
                    discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/os', filePath: '/tmp/DevToolsActivePort' }),
                    fetchTargets: async () => [{
                        id: `hub-${platform}`,
                        type: 'page',
                        title: 'Antigravity',
                        url: `${origin}/`,
                        webSocketDebuggerUrl: `ws://127.0.0.1:9222/devtools/page/hub-${platform}`,
                    }],
                    connectClient: async () => fakeClient,
                    onBridgeAction: (a) => { actions.push(a); },
                });

                try {
                    await mgr.updatePayload(makeSamplePayload());
                    const st = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                    expect(st.state).toBe('connected');
                    expect(st.platformGuide.platform).toBe(platform);
                    expect(injectedToken).toMatch(/^[a-f0-9]{64}$/);

                    expect(setup.methods).toContain('Runtime.addBinding');
                    setup.emit('Runtime.bindingCalled', {
                        name: CDP_ACTION_BINDING_NAME,
                        executionContextId: 1,
                        payload: JSON.stringify({
                            reqId: `os-${platform}`,
                            token: injectedToken,
                            origin,
                            command: 'refresh',
                            source: 'composer',
                        }),
                    });
                    await flushMicrotasks();
                    expect(actions).toEqual([{ command: 'refresh', source: 'composer', targetId: `hub-${platform}` }]);
                } finally {
                    await mgr.dispose();
                }
            },
        );
    });

    describe('v2.0 window grants, bounded envelopes and worker inspection', () => {
        const origin = 'https://127.0.0.1:62501';
        const toggles = { appComposerRingEnabled: true, appTopBarEnabled: true };
        const disabled = { appComposerRingEnabled: false, appTopBarEnabled: false };

        it('resumes after a retained focus revision, retires pending receipts on rotation and switches to HTTP if the binding disappears', async () => {
            const dom = createBrowserDomHarness({
                origin,
                pathname: '/c/11111111-2222-4333-8444-555555555555',
                fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, result: { accepted: true, ackFocusRevision: 11 } }) }),
            });
            vm.runInContext(buildOverlayBootstrapScript(), dom.ctx);
            const events: Array<{ reqId: string; focusRevision: number }> = [];
            dom.win[CDP_ACTION_BINDING_NAME] = (raw: string) => { events.push(JSON.parse(raw)); };
            const apply = (token: string) => vm.runInContext(buildOverlayUpdateScript(makeSamplePayload({
                bridgeBinding: CDP_ACTION_BINDING_NAME, bridgeToken: token, bridgeUrl: 'http://127.0.0.1:51123',
            }), toggles), dom.ctx);
            const deliver = (index: number, accepted: boolean, ackFocusRevision: number) => vm.runInContext(
                buildOverlayActionReceiptScript({
                    reqId: events[index].reqId, ok: true, command: 'focusConversation', result: { accepted, ackFocusRevision },
                }), dom.ctx,
            ).ok;
            const firstToken = '1'.repeat(64);
            const secondToken = '2'.repeat(64);
            apply(firstToken);
            expect(deliver(0, false, 8)).toBe(true);
            apply(firstToken);
            expect(events.map(e => e.focusRevision)).toEqual([1, 9]);
            apply(secondToken);
            expect(events.map(e => e.focusRevision)).toEqual([1, 9, 10]);
            expect(deliver(1, true, 9)).toBe(false);
            expect(deliver(2, true, 10)).toBe(true);
            expect(deliver(2, true, 10)).toBe(false);
            apply(secondToken);
            expect(events).toHaveLength(3);
            expect(dom.fetchSpy).not.toHaveBeenCalled();
            delete dom.win[CDP_ACTION_BINDING_NAME];
            apply(secondToken);
            await flushMicrotasks();
            apply(secondToken);
            expect(dom.fetchSpy).toHaveBeenCalledTimes(1);
            const init = dom.fetchSpy.mock.calls[0][1] as { body: string; headers: Record<string, string> };
            expect(JSON.parse(init.body)).toMatchObject({ command: 'focusConversation', focusRevision: 11 });
            expect(init.headers['X-Monitor-Token']).toBe(secondToken);
            vm.runInContext(buildOverlayUnmountScript(), dom.ctx);
        });

        it('fails closed before a default context exists, after context reuse, across windows and during disable', async () => {
            const actions: CdpOverlayBridgeExtendedAction[] = [];
            const windows = ['a', 'b'].map(id => {
                const setup = mockBindingSetup(origin, true, false);
                let open = true;
                const updates: string[] = [];
                const receipts: string[] = [];
                const client: CdpClientLike = {
                    ...setup.client,
                    get isOpen() { return open; },
                    async evaluate<T>(expr: string) {
                        if (expr.includes('rt.applyState(')) { updates.push(expr); }
                        if (expr.includes('rt.deliverActionResult(')) { receipts.push(expr); }
                        return { ok: true, origin } as T;
                    },
                    async close() { open = false; },
                };
                const target = {
                    id, type: 'page', title: 'Antigravity', url: origin + '/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/' + id,
                };
                const context = (isDefault?: boolean) => setup.emit('Runtime.executionContextCreated', {
                    context: { id: 1, origin, auxData: { frameId: 'ROOT', isDefault } },
                });
                const call = (token: string, reqId: string) => setup.emit('Runtime.bindingCalled', {
                    name: CDP_ACTION_BINDING_NAME, executionContextId: 1,
                    payload: JSON.stringify({ command: 'refresh', token, origin, reqId, targetId: 'forged' }),
                });
                return { ...setup, context, call, updates, receipts, target, client };
            });
            const mgr = createCdpAmbientOverlayManager({
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/local', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => windows.map(win => win.target),
                connectClient: async url => windows.find(win => win.target.webSocketDebuggerUrl === url)!.client,
                onBridgeAction: action => { actions.push(action); },
            });
            try {
                await mgr.updatePayload(makeSamplePayload());
                await mgr.setToggles(toggles);
                const [a, b] = windows;
                const token = /"bridgeToken":"([a-f0-9]{64})"/.exec(a.updates[0])![1];
                expect(a.updates[0]).not.toContain('"bridgeBinding"');
                a.call(token, 'before-context');
                a.context();
                a.call(token, 'missing-default-proof');
                await flushMicrotasks();
                expect(actions).toHaveLength(0);
                a.context(true);
                b.context(true);
                await mgr.updatePayload(makeSamplePayload());
                expect(a.updates[1]).toContain(CDP_ACTION_BINDING_NAME);
                b.call(token, 'wrong-window');
                a.call(token, 'before-context-reuse');
                a.emit('Runtime.executionContextDestroyed', { executionContextId: 1 });
                a.context(true);
                await flushMicrotasks();
                expect(actions).toHaveLength(0);
                expect(a.receipts).toHaveLength(0);
                expect(b.receipts).toHaveLength(0);
                a.call(token, 'valid');
                await flushMicrotasks();
                expect(actions).toEqual([{ command: 'refresh', targetId: 'a' }]);
                expect(a.receipts).toHaveLength(1);
                expect(a.receipts[0]).toContain('"reqId":"valid"');
                a.call(token, 'disable');
                const stopping = mgr.setToggles(disabled);
                await stopping;
                expect(actions).toHaveLength(1);
                expect(a.receipts).toHaveLength(1);
                expect(mgr.getActiveGrants()).toEqual([]);
            } finally {
                await mgr.dispose();
            }
        });

        it('retains verified binding credentials and count in a <= 640 B fallback on both sides', () => {
            const dom = createBrowserDomHarness({ origin });
            vm.runInContext(buildOverlayBootstrapScript(), dom.ctx);
            const sent: Record<string, unknown>[] = [];
            dom.win[CDP_ACTION_BINDING_NAME] = (raw: string) => { sent.push(JSON.parse(raw)); };
            for (const bridgeUrl of [undefined, 'http://127.0.0.1:52301']) {
                const envelope = serializeBoundedOverlayEnvelope(makeSamplePayload({
                    modelName: '长'.repeat(2_000), language: 'zh', compactionCount: 9,
                    bridgeUrl, bridgeBinding: CDP_ACTION_BINDING_NAME, bridgeToken: 'a'.repeat(64),
                }));
                const fallback = validateCompactFallbackEnvelope(envelope);
                expect(Buffer.byteLength(JSON.stringify(fallback))).toBeLessThanOrEqual(640);
                expect(fallback).toMatchObject({ authMode: 'bridge', compactionCount: 9, bridgeBinding: CDP_ACTION_BINDING_NAME });
                expect(fallback.bridgeUrl).toBe(bridgeUrl);
                expect(decodeCompactFallbackEnvelope(fallback)).toEqual(fallback);
                const applied = vm.runInContext(buildOverlayUpdateScript(fallback, toggles), dom.ctx);
                expect(applied).toMatchObject({ ok: true, compactFallback: true });
                const ring = dom.doc.getElementById(CDP_COMPOSER_HOST_ID)!.shadowRoot!;
                expect(ring.querySelector('.acm-compact-badge')!.textContent).toBe('已压缩 9 次');
                ring.querySelector('.acm-actions')!.querySelector('.is-primary')!.click();
                expect(sent.at(-1)).toMatchObject({ command: 'openPanel', origin, token: 'a'.repeat(64) });
                for (const invalid of [
                    { bridgeBinding: 'alert' }, { bridgeToken: undefined }, { bridgeToken: 'short' },
                    { bridgeUrl: 'https://example.org' }, { authMode: 'inert' }, { compactionCount: -1 },
                ]) {
                    const malformed = { ...fallback, ...invalid };
                    expect(() => validateCompactFallbackEnvelope(malformed)).toThrow();
                    expect(decodeCompactFallbackEnvelope(malformed)).toBeNull();
                }
            }
            expect(sent).toHaveLength(2);
            expect(dom.fetchSpy).not.toHaveBeenCalled();
            vm.runInContext(buildOverlayUnmountScript(), dom.ctx);
        });

        it('carries a v2 worker selection through the binding and surfaces 409 without retrying HTTP', async () => {
            const dom = createBrowserDomHarness({ origin });
            const setup = mockBindingSetup(origin);
            const actions: CdpOverlayBridgeExtendedAction[] = [];
            const client: CdpClientLike = {
                ...setup.client,
                isOpen: true,
                async evaluate<T>(script: string) { return vm.runInContext(script, dom.ctx) as T; },
                async close() {},
            };
            dom.win[CDP_ACTION_BINDING_NAME] = (payload: string) => setup.emit('Runtime.bindingCalled', {
                name: CDP_ACTION_BINDING_NAME, executionContextId: 1, payload,
            });
            const mgr = createCdpAmbientOverlayManager({
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/local', filePath: '/tmp/DevToolsActivePort' }),
                fetchTargets: async () => [{
                    id: 'worker-window', type: 'page', title: 'Antigravity', url: origin + '/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/worker-window',
                }],
                connectClient: async () => client,
                onBridgeAction(action) {
                    actions.push(action);
                    if (action.memberHandle) { throw Object.assign(new Error('private details'), { statusCode: 409 }); }
                },
            });
            try {
                const payload: CdpOverlayExtendedPayload = {
                    ...makeSamplePayload({ quotaPools: [] }),
                    v2: {
                        handleGen: 7, topBarDensity: 'detailed', topBarCostScope: 'today', effectiveTheme: 'paper',
                        a11yPatternOverlay: true, copyRegister: 'plain', contextWarnPct: 65, contextCriticalPct: 85,
                        cacheState: { providerModel: 'unreported', band: 'unknown', lastHitPct: null, idleSec: null, remSec: null },
                        contextMini: null, quotaPace: null, recentCallsSparkline: [], omittedWorkerCount: 0,
                        swarmWorkers: [{ memberHandle: 'w1', name: 'worker', modelShort: 'Carbon', state: 'working', ctxPct: 54 }],
                    },
                };
                await mgr.updatePayload(payload);
                await mgr.setToggles(toggles);
                const top = dom.doc.getElementById(CDP_TOPBAR_HOST_ID)!.shadowRoot!;
                top.querySelector('[data-view="speed"]')!.click();
                top.querySelector('.acm-qp-head-actions')!.querySelector('.is-primary')!.click();
                await flushMicrotasks();
                expect(actions[0]).toMatchObject({ command: 'openPanel', targetTab: 'requests', targetId: 'worker-window' });
                top.querySelector('[data-tab-view="team"]')!.click();
                top.querySelector('[data-member-handle="w1"]')!.click();
                await flushMicrotasks();
                expect(actions[1]).toEqual({
                    command: 'openPanel', source: 'topbar', targetTab: 'context',
                    memberHandle: 'w1', handleGen: 7, targetId: 'worker-window',
                });
                expect(top.querySelector('[data-stale-handle-notice="true"]')!.style.display).toBe('block');
                expect(dom.fetchSpy).not.toHaveBeenCalled();
            } finally {
                await mgr.dispose();
            }
        });
    });

    describe('6. Issue #92: Composer Context Ring popover compactionCount readout across en / zh / both', () => {
        it('renders session compactionCount in /compact badge & tooltip for en, zh, and both (and hides when 0/null/undefined)', () => {
            const dom = createBrowserDomHarness();
            vm.runInContext(buildOverlayBootstrapScript(), dom.ctx);

            const applyAndRead = (overrides: Partial<ExtendedOverlayPayload>) => {
                vm.runInContext(
                    buildOverlayUpdateScript(
                        makeSamplePayload(overrides),
                        { appComposerRingEnabled: true, appTopBarEnabled: true },
                    ),
                    dom.ctx,
                );
                const compSr = dom.doc.getElementById(CDP_COMPOSER_HOST_ID)!.shadowRoot!;
                const compactRow = compSr.querySelector('.acm-compact-badge')!.parentNode!;
                const compactBadge = compSr.querySelector('.acm-compact-badge')!;
                const topSr = dom.doc.getElementById(CDP_TOPBAR_HOST_ID)!.shadowRoot!;
                topSr.querySelector('[data-view="context"]')!.click();
                const topCtxBadge = topSr.querySelector('.acm-qp-body')!.querySelector('.acm-compact-badge');
                return { compactRow, compactBadge, topCtxBadge };
            };

            // 1. Healthy session with compactionCount: 0 / null / undefined -> hidden
            for (const emptyCount of [undefined, null, 0, -2, Number.NaN] as Array<number | null | undefined>) {
                const res = applyAndRead({ language: 'en', compactionCount: emptyCount, compactionDetected: false, compactionState: undefined });
                expect(res.compactRow.style.display).toBe('none');
                expect(res.compactRow.getAttribute('data-compact-state')).toBe('idle');
                expect(res.topCtxBadge).toBeNull();
            }

            // 2. en: healthy session with compactionCount: 3
            const enRes = applyAndRead({ language: 'en', compactionCount: 3 });
            expect(enRes.compactRow.style.display).toBe('flex');
            expect(enRes.compactRow.getAttribute('data-compact-state')).toBe('compacted');
            expect(enRes.compactRow.getAttribute('data-compaction-count')).toBe('3');
            expect(enRes.compactBadge.textContent).toBe('Compacted ×3');
            expect(enRes.compactBadge.getAttribute('data-tooltip')).toContain('Compactions: 3');
            expect(enRes.topCtxBadge?.textContent).toBe('Compacted ×3');
            expect(enRes.topCtxBadge?.getAttribute('data-tooltip')).toContain('Compactions: 3');

            // 3. zh: healthy session with compactionCount: 1
            const zhRes = applyAndRead({ language: 'zh', compactionCount: 1 });
            expect(zhRes.compactRow.style.display).toBe('flex');
            expect(zhRes.compactRow.getAttribute('data-compaction-count')).toBe('1');
            expect(zhRes.compactBadge.textContent).toBe('已压缩 1 次');
            expect(zhRes.compactBadge.getAttribute('data-tooltip')).toContain('压缩次数：1');
            expect(zhRes.topCtxBadge?.textContent).toBe('已压缩 1 次');

            // 4. both: compacted + checkpointCompressionDrop + compactionCount: 2
            const bothRes = applyAndRead({
                language: 'both',
                compactionState: 'compacted',
                compactionCount: 2,
                checkpointCompressionDrop: 48_000,
            });
            expect(bothRes.compactRow.style.display).toBe('flex');
            expect(bothRes.compactBadge.textContent).toBe('Compacted ×2 / 已压缩 2 次 -48k');
            expect(bothRes.compactBadge.getAttribute('data-tooltip')).toContain('Compactions: 2');
            expect(bothRes.compactBadge.getAttribute('data-tooltip')).toContain('压缩次数：2');

            // 5. recommended / danger state with prior compactions preserves warning + shows count
            const recRes = applyAndRead({
                language: 'both',
                contextPct: 92,
                compactionState: 'recommended',
                compactionCount: 4,
            });
            expect(recRes.compactRow.getAttribute('data-compact-state')).toBe('recommended');
            expect(recRes.compactBadge.textContent).toContain('×4');
            expect(recRes.compactBadge.textContent).toContain('已压缩 4 次');
            expect(recRes.compactBadge.getAttribute('data-tooltip')).toContain('Compactions: 4');
            expect(recRes.compactBadge.getAttribute('data-tooltip')).toContain('压缩次数：4');

            // 6. active compaction with prior count preserves active state + shows count
            const actRes = applyAndRead({
                language: 'zh',
                compactionState: 'active',
                compactionCount: 2,
            });
            expect(actRes.compactRow.getAttribute('data-compact-state')).toBe('active');
            expect(actRes.compactBadge.textContent).toContain('正在执行 /compact');
            expect(actRes.compactBadge.textContent).toContain('已压缩 2 次');
            expect(actRes.compactBadge.getAttribute('data-tooltip')).toContain('压缩次数：2');

            // The v2 Sidecar leaves compactionDetected true when there are historical checkpoints.
            const pressure = applyAndRead({
                language: 'en', contextPct: 94, compactionCount: 12, compactionDetected: true,
            });
            expect(pressure.compactRow.getAttribute('data-compact-state')).toBe('recommended');
            expect(pressure.compactBadge.textContent).toContain('×12');
            const fresh = applyAndRead({ language: 'en', compactionCount: 0 });
            expect(fresh.compactRow.getAttribute('data-compaction-count')).toBeNull();
            expect(fresh.compactBadge.getAttribute('data-tooltip')).toBeNull();
            expect(fresh.compactBadge.getAttribute('aria-label')).toBeNull();
            expect(fresh.compactBadge.textContent).toBe('');
            expect(fresh.topCtxBadge).toBeNull();
        });
    });
});

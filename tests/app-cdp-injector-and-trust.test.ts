// Consolidated Domain Suite: App CDP Injector & Multi-Window Trust Boundaries
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import * as vm from 'vm';
import type { AddressInfo } from 'net';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import * as esbuild from 'esbuild';
import {
    buildOverlayBootstrapScript,
    buildOverlayUnmountScript,
    buildOverlayUpdateScript,
    CDP_COMPOSER_HOST_ID,
    CDP_RUNTIME_GLOBAL_KEY,
    CDP_TOPBAR_HOST_ID,
    getComposerOverlayCss,
    getSharedOverlayThemeCss,
    getTopBarOverlayCss,
    LINUX_SAFE_CJK_FONT_STACK,
    safeJsonForScript,
} from '../src/app/cdp-overlay-assets';
import {
    ALLOWED_CDP_METHODS,
    ALLOWED_OVERLAY_TARGET_TABS,
    capOverlayStringUtf8,
    type CdpClientLike,
    type CdpTargetInfo,
    CdpWebSocketClient,
    computeWebSocketAcceptKey,
    createCdpAmbientOverlayManager,
    createOverlayActionBridge,
    createStaleMemberHandleError,
    createWindowOverlayHandleTable,
    discoverDevToolsActivePort,
    encodeWebSocketFrame,
    fetchCdpTargets,
    getCdpPlatformGuide,
    inspectAntigravityHostProcess,
    inspectAntigravityHostProcessAsync,
    isAuthorizedCdpBrowserSession,
    isLoopbackUrl,
    mintWindowWorkerHandles,
    parseAntigravityHostCommandLine,
    parseDevToolsActivePortContent,
    parseOverlayConversationId,
    parseOverlayTargetTab,
    type ProcessTableEntry,
    resolveActiveWorkerHandle,
    resolveDevToolsActivePortPaths,
    selectAntigravityHubTarget,
    selectAntigravityHubTargets,
    serializeBoundedOverlayEnvelope,
    validateCompactFallbackEnvelope,
    validateOverlayBridgeRequest,
    WebSocketFrameDecoder,
    WS_OPCODE,
} from '../src/app/cdp-injector';
import { decodeCompactFallbackEnvelope } from '../src/client/browser/cdp-overlay-types';
import type { CdpOverlayBridgeAction, CdpOverlayPayload } from '../src/app/sidecar-types';
import { createSidecarRuntimeProvider, type SidecarRuntimeProvider } from '../src/app/sidecar-runtime';

describe('[app-cdp-injector]', () => {
    function makeSamplePayload(overrides: Partial<CdpOverlayPayload> = {}): CdpOverlayPayload {
        return {
            updatedAt: '14:25:08',
            nextRefreshSec: 5,
            language: 'both',
            theme: 'dark',
            modelName: 'Gemini 4 Carbon (High)',
            contextUsedTokens: 241_000,
            contextEffectiveLimit: 256_000,
            contextNativeLimit: 1_000_000,
            contextPct: 94.1,
            compactionThresholdPct: 85,
            tier200kMarkerPct: 78.1,
            outputSpeedTps: 36.9,
            avgOutputSpeedTps: 34.2,
            isShortSample: false,
            isWaitingTtft: false,
            ttftMs: 1240,
            recentCacheHitPct: 99,
            avgCacheHitPct: 96,
            turnCacheState: 'warm',
            estCostUsd: 13.04,
            estCostFormatted: '$13.04',
            localCostFormatted: '¥94.50',
            inputTokens: 12_400,
            outputTokens: 4_200,
            cacheReadTokens: 182_000,
            totalTokens: 198_600,
            cumulativeRecordedTokens: 927_600_000,
            tightestQuotaPct: 80,
            tightestQuotaWindowTag: '5h',
            sessionQuota5hPct: 80,
            sessionQuota5hReset: '3h 42m',
            sessionQuotaWeeklyPct: 68,
            sessionQuotaWeeklyReset: '4d 6h',
            quotaPools: [
                {
                    poolKey: 'carbon-pool',
                    label: 'Gemini 4 Carbon / Argon',
                    modelChips: ['Carbon High', 'Argon High', 'Orchestrator (Carbon)'],
                    remainingPct: 80,
                    windowTag: '5h',
                    resetCountdown: '3h 42m',
                    isCurrentSessionModel: true,
                    health: 'good',
                },
                {
                    poolKey: 'claude-pool',
                    label: 'Claude Opus / Sonnet',
                    modelChips: ['Claude Opus 4.6', 'Claude Sonnet 4.6'],
                    remainingPct: 18,
                    windowTag: '5h',
                    resetCountdown: '1h 12m',
                    health: 'danger',
                },
            ],
            ...overrides,
        };
    }


    // ─── Minimal Synthetic DOM + Shadow DOM Harness for Script Verification ──────

    class FakeElement {
        readonly nodeType = 1;
        readonly tagName: string;
        id = '';
        className = '';
        textContent = '';
        parentNode: FakeElement | null = null;
        childNodes: FakeElement[] = [];
        shadowRoot: FakeElement | null = null;
        attributes = new Map<string, string>();
        style: Record<string, string> = {};
        listeners = new Map<string, Array<(ev: unknown) => void>>();
        type = '';
        hidden = false;
        _rect: { top: number; left: number; right: number; bottom: number; width: number; height: number } | null = null;
        clickCount = 0;

        constructor(tag: string) {
            this.tagName = tag.toUpperCase();
        }

        get parentElement(): FakeElement | null { return this.parentNode; }
        get firstChild(): FakeElement | null { return this.childNodes[0] ?? null; }
        get firstElementChild(): FakeElement | null { return this.childNodes.find(n => n.nodeType === 1) ?? null; }
        get lastElementChild(): FakeElement | null {
            for (let i = this.childNodes.length - 1; i >= 0; i--) {
                if (this.childNodes[i].nodeType === 1) { return this.childNodes[i]; }
            }
            return null;
        }
        get nextSibling(): FakeElement | null {
            if (!this.parentNode) { return null; }
            const idx = this.parentNode.childNodes.indexOf(this);
            return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
        }
        get isConnected(): boolean {
            let cur: FakeElement | null = this;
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

        appendChild(child: FakeElement): FakeElement {
            if (child.parentNode) { child.parentNode.removeChild(child); }
            child.parentNode = this;
            this.childNodes.push(child);
            return child;
        }

        insertBefore(child: FakeElement, ref: FakeElement | null): FakeElement {
            if (child.parentNode) { child.parentNode.removeChild(child); }
            child.parentNode = this;
            if (!ref) {
                this.childNodes.push(child);
                return child;
            }
            const idx = this.childNodes.indexOf(ref);
            if (idx < 0) {
                this.childNodes.push(child);
            } else {
                this.childNodes.splice(idx, 0, child);
            }
            return child;
        }

        removeChild(child: FakeElement): FakeElement {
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

        attachShadow(_opts: { mode: string }): FakeElement {
            this.shadowRoot = new FakeElement('#shadow-root');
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

        querySelectorAll(selector: string): FakeElement[] {
            const out: FakeElement[] = [];
            const walk = (node: FakeElement) => {
                for (const c of node.childNodes) {
                    if (c.matches(selector)) { out.push(c); }
                    walk(c);
                }
            };
            walk(this);
            return out;
        }

        querySelector(selector: string): FakeElement | null {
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


    function createFakeDomContext(options: { innerWidth?: number; userAgent?: string } = {}) {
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

        const doc = {
            documentElement: html,
            body,
            createElement: (tag: string) => new FakeElement(tag),
            createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
            createTextNode: (text: string) => {
                const t = new FakeElement('#text');
                t.textContent = text;
                return t;
            },
            getElementById: (id: string) => {
                const walk = (node: FakeElement): FakeElement | null => {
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
            document: doc,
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
        return { ctx, win, doc, footerGroup, turboBtn, titlebar, auxBtn };
    }


    describe('App Opt-In CDP Ambient Overlays & Pure-Node WebSocket Client', () => {
        const servers: http.Server[] = [];
        let tempDir: string;

        beforeEach(() => {
            tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-cdp-test-'));
        });

        afterEach(async () => {
            vi.restoreAllMocks();
            await Promise.all(servers.splice(0).map(s => new Promise<void>((resolve) => {
                s.closeAllConnections();
                s.close(() => resolve());
            })));
            fs.rmSync(tempDir, { recursive: true, force: true });
        });

        describe('Cross-platform DevToolsActivePort discovery & platform launch guides', () => {
            it('resolves exact DevToolsActivePort paths on macOS, Windows, and Linux', () => {
                expect(resolveDevToolsActivePortPaths({
                    platform: 'darwin',
                    homedir: '/Users/alice',
                    env: {},
                })).toEqual(['/Users/alice/Library/Application Support/Antigravity/DevToolsActivePort']);

                expect(resolveDevToolsActivePortPaths({
                    platform: 'win32',
                    homedir: 'C:\\Users\\Alice',
                    env: { APPDATA: 'D:\\RoamingData' },
                })).toEqual([
                    'D:\\RoamingData\\Antigravity\\DevToolsActivePort',
                    'C:\\Users\\Alice\\AppData\\Roaming\\Antigravity\\DevToolsActivePort',
                ]);

                expect(resolveDevToolsActivePortPaths({
                    platform: 'linux',
                    homedir: '/home/alice',
                    env: { XDG_CONFIG_HOME: '/home/alice/.xdg' },
                })).toEqual([
                    '/home/alice/.xdg/Antigravity/DevToolsActivePort',
                    '/home/alice/.var/app/com.google.Antigravity/config/Antigravity/DevToolsActivePort',
                    '/home/alice/snap/antigravity/current/.config/Antigravity/DevToolsActivePort',
                    '/home/alice/snap/antigravity/common/.config/Antigravity/DevToolsActivePort',
                ]);

                expect(resolveDevToolsActivePortPaths({
                    platform: 'linux',
                    homedir: '/home/alice',
                    env: {},
                })).toEqual([
                    '/home/alice/.config/Antigravity/DevToolsActivePort',
                    '/home/alice/.var/app/com.google.Antigravity/config/Antigravity/DevToolsActivePort',
                    '/home/alice/snap/antigravity/current/.config/Antigravity/DevToolsActivePort',
                    '/home/alice/snap/antigravity/common/.config/Antigravity/DevToolsActivePort',
                ]);

                // AGY_BROWSER_ACTIVE_PORT_FILE takes precedence ahead of OS defaults
                expect(resolveDevToolsActivePortPaths({
                    platform: 'darwin',
                    homedir: '/Users/alice',
                    env: { AGY_BROWSER_ACTIVE_PORT_FILE: '/custom/run/DevToolsActivePort' },
                })).toEqual([
                    '/custom/run/DevToolsActivePort',
                    '/Users/alice/Library/Application Support/Antigravity/DevToolsActivePort',
                ]);

                // The explicit host profile cannot fall back to a sibling browser instance.
                expect(resolveDevToolsActivePortPaths({
                    platform: 'darwin',
                    homedir: '/Users/alice',
                    customUserDataDir: '/tmp/custom-agy-profile',
                    env: { AGY_BROWSER_ACTIVE_PORT_FILE: '/custom/run/DevToolsActivePort' },
                })).toEqual([
                    '/tmp/custom-agy-profile/DevToolsActivePort',
                ]);
            });

            it('parses valid DevToolsActivePort payloads and rejects malformed entries', () => {
                expect(parseDevToolsActivePortContent('\uFEFF9222\r\n/devtools/browser/abc-123\r\n')).toEqual({
                    port: 9222,
                    wsPath: '/devtools/browser/abc-123',
                });
                expect(parseDevToolsActivePortContent('0\n/devtools/browser/abc')).toBeNull();
                expect(parseDevToolsActivePortContent('70000\n/devtools/browser/abc')).toBeNull();
                expect(parseDevToolsActivePortContent('9222\nrelative/no-slash')).toBeNull();
                expect(parseDevToolsActivePortContent('9222\n')).toBeNull();
                expect(parseDevToolsActivePortContent('')).toBeNull();
            });

            it('discovers DevToolsActivePort from disk and returns null silently when absent', () => {
                const portFile = path.join(tempDir, 'DevToolsActivePort');
                expect(discoverDevToolsActivePort({ explicitPaths: [portFile] })).toBeNull();

                fs.writeFileSync(portFile, '61234\n/devtools/browser/test-uuid\n', 'utf8');
                expect(discoverDevToolsActivePort({ explicitPaths: [portFile] })).toEqual({
                    port: 61234,
                    wsPath: '/devtools/browser/test-uuid',
                    filePath: portFile,
                });
            });

            it('provides concise zero-patch launch guides with macOS 5s teardown wait & persistent launcher guidance', () => {
                for (const plat of ['darwin', 'win32', 'linux'] as const) {
                    const guide = getCdpPlatformGuide(plat);
                    expect(guide.platform).toBe(plat);
                    expect(guide.command).toContain('--remote-debugging-port=0');
                    expect(guide.en).toContain('--setup-cdp-launcher');
                    expect(guide.zh).toContain('--setup-cdp-launcher');
                    expect(guide.en.length).toBeGreaterThan(20);
                    expect(guide.zh.length).toBeGreaterThan(15);
                }
                const macGuide = getCdpPlatformGuide('darwin');
                expect(macGuide.command).toContain('while pgrep -f');
                expect(macGuide.en).toMatch(/5s|5-second/);
                expect(macGuide.zh).toContain('5 秒');
                expect(macGuide.en).toContain('/Applications/Antigravity (CDP).app');
                expect(macGuide.en).toContain('Keep in Dock');
                expect(macGuide.zh).toContain('在程序坞中保留');

                const winGuide = getCdpPlatformGuide('win32');
                expect(winGuide.en).toContain('Pin to taskbar');
                expect(winGuide.zh).toContain('固定到任务栏');

                const linuxGuide = getCdpPlatformGuide('linux');
                expect(linuxGuide.en).toContain('Pin to Dash');
                expect(linuxGuide.zh).toContain('固定到停靠栏');
            });

            it('parses Antigravity main host argv and walks grandparent PIDs read-only while excluding IDE/Helper processes', () => {
                // macOS main process without flag
                expect(parseAntigravityHostCommandLine('/Applications/Antigravity.app/Contents/MacOS/Antigravity')).toEqual({
                    isAntigravityHost: true,
                    hasRemoteDebuggingFlag: false,
                });
                // macOS main process with =0 and quoted --user-data-dir
                expect(parseAntigravityHostCommandLine(
                    '/Applications/Antigravity.app/Contents/MacOS/Antigravity --user-data-dir="/tmp/my agy profile" --remote-debugging-port=0',
                )).toEqual({
                    isAntigravityHost: true,
                    hasRemoteDebuggingFlag: true,
                    customUserDataDir: '/tmp/my agy profile',
                });
                // macOS main process with fixed port 9222 and unquoted --user-data-dir containing spaces
                expect(parseAntigravityHostCommandLine(
                    '/Applications/Antigravity.app/Contents/MacOS/Antigravity --user-data-dir=/tmp/space profile --remote-debugging-port=9222',
                )).toEqual({
                    isAntigravityHost: true,
                    hasRemoteDebuggingFlag: true,
                    explicitPort: 9222,
                    customUserDataDir: '/tmp/space profile',
                });
                // Windows main process
                expect(parseAntigravityHostCommandLine(
                    '"C:\\Users\\Alice\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=9333',
                )).toEqual({
                    isAntigravityHost: true,
                    hasRemoteDebuggingFlag: true,
                    explicitPort: 9333,
                });
                // Linux main process
                expect(parseAntigravityHostCommandLine('/opt/Antigravity/antigravity --remote-debugging-port=0')).toEqual({
                    isAntigravityHost: true,
                    hasRemoteDebuggingFlag: true,
                });
                // Excluded non-host processes (Antigravity IDE, Helper/Renderer, language_server, sidecar)
                for (const nonHost of [
                    '/Applications/Antigravity IDE.app/Contents/MacOS/Electron --remote-debugging-port=9222',
                    '/Applications/Antigravity Tools.app/Contents/MacOS/Antigravity Tools',
                    '/Applications/Antigravity.app/Contents/Frameworks/Antigravity Helper (Renderer).app/Contents/MacOS/Antigravity Helper (Renderer) --type=renderer',
                    '/Applications/Antigravity.app/Contents/Resources/bin/language_server_macos_arm --csrf_token=abc',
                    'node /Users/alice/.gemini/config/plugins/antigravity-context-monitor/sidecars/context_monitor/main.mjs',
                    '/bin/zsh -c "pgrep -f /Applications/Antigravity.app/Contents/MacOS/Antigravity"',
                    'bash -c "/Applications/Antigravity.app/Contents/MacOS/Antigravity"',
                ]) {
                    expect(parseAntigravityHostCommandLine(nonHost).isAntigravityHost).toBe(false);
                }

                // Grandparent walk: sidecar -> ppid 52018 (language_server) -> ppid 51565 (Antigravity main)
                const procTable = new Map<number, ProcessTableEntry>([
                    [52018, { pid: 52018, ppid: 51565, command: '/Applications/Antigravity.app/Contents/Resources/bin/language_server_macos_arm' }],
                    [51565, { pid: 51565, ppid: 1, command: '/Applications/Antigravity.app/Contents/MacOS/Antigravity --remote-debugging-port=9222 --user-data-dir=/tmp/agy-alt' }],
                ]);
                const inspected = inspectAntigravityHostProcess({
                    platform: 'darwin',
                    startPid: 52018,
                    readProcessEntry: (pid) => procTable.get(pid) ?? null,
                });
                expect(inspected).toMatchObject({
                    found: true,
                    pid: 51565,
                    hasRemoteDebuggingFlag: true,
                    explicitPort: 9222,
                    customUserDataDir: '/tmp/agy-alt',
                });
            });
        });

        describe('Antigravity Hub target filtering (loopback only)', () => {
            it('selects only the Antigravity Hub loopback page and ignores unrelated or sidecar targets', () => {
                const targets: CdpTargetInfo[] = [
                    {
                        id: 'ext',
                        type: 'page',
                        title: 'GitHub',
                        url: 'https://github.com/AGI-is-going-to-arrive',
                        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/ext',
                    },
                    {
                        id: 'devtools',
                        type: 'page',
                        title: 'DevTools',
                        url: 'devtools://devtools/bundled/inspector.html',
                        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/devtools',
                    },
                    {
                        id: 'sidecar',
                        type: 'page',
                        title: 'Antigravity Context Monitor',
                        url: 'http://127.0.0.1:53760/',
                        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/sidecar',
                    },
                    {
                        id: 'worker',
                        type: 'service_worker',
                        title: 'Antigravity Hub SW',
                        url: 'https://127.0.0.1:62501/sw.js',
                        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/worker/1',
                    },
                    {
                        id: 'hub',
                        type: 'page',
                        title: 'Antigravity',
                        url: 'https://127.0.0.1:62501/',
                        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub',
                    },
                ];

                const selected = selectAntigravityHubTarget(targets, { excludePorts: [53760] });
                expect(selected?.id).toBe('hub');

                // Never touches external pages if Hub isn't present
                expect(selectAntigravityHubTarget([targets[0], targets[1], targets[3]])).toBeNull();
                expect(isLoopbackUrl('https://evil.example.com/')).toBe(false);
                expect(isLoopbackUrl('ws://127.0.0.1:9222/devtools/page/1', ['ws:'])).toBe(true);
            });

            it('excludes own ANTIGRAVITY_SIDECAR_WEB_PORT, sidecar titles, plugin:// URLs, prefers https Hub, and recognizes Jetski Web', () => {
                const sidecarZh: CdpTargetInfo = {
                    id: 'sidecar-zh',
                    type: 'page',
                    title: 'Antigravity 监控面板',
                    url: 'http://127.0.0.1:53761/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/sidecar-zh',
                };
                const sidecarEnvPort: CdpTargetInfo = {
                    id: 'sidecar-env',
                    type: 'page',
                    title: 'Antigravity',
                    url: 'http://127.0.0.1:54999/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/sidecar-env',
                };
                const swarmTarget: CdpTargetInfo = {
                    id: 'swarm',
                    type: 'page',
                    title: 'Swarm Board',
                    url: 'http://127.0.0.1:53762/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/swarm',
                };
                const pluginTarget: CdpTargetInfo = {
                    id: 'plugin',
                    type: 'page',
                    title: 'Antigravity Plugin',
                    url: 'plugin://antigravity-context-monitor/index.html',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/plugin',
                };
                const httpOther: CdpTargetInfo = {
                    id: 'http-other',
                    type: 'page',
                    title: 'Local Helper',
                    url: 'http://127.0.0.1:41234/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/http-other',
                };
                const jetskiHub: CdpTargetInfo = {
                    id: 'jetski-hub',
                    type: 'page',
                    title: 'Jetski Web',
                    url: 'https://127.0.0.1:62505/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/jetski-hub',
                };

                const picked = selectAntigravityHubTarget(
                    [sidecarZh, sidecarEnvPort, swarmTarget, pluginTarget, httpOther, jetskiHub],
                    { env: { ANTIGRAVITY_SIDECAR_WEB_PORT: '54999' } },
                );
                expect(picked?.id).toBe('jetski-hub');

                // Only excluded sidecar/plugin/swarm targets -> returns null
                expect(selectAntigravityHubTarget(
                    [sidecarZh, sidecarEnvPort, swarmTarget, pluginTarget],
                    { env: { ANTIGRAVITY_SIDECAR_WEB_PORT: '54999' } },
                )).toBeNull();

                // Also excludes ANTIGRAVITY_SIDECAR_PORT alongside ANTIGRAVITY_SIDECAR_WEB_PORT
                expect(selectAntigravityHubTarget(
                    [sidecarEnvPort],
                    { env: { ANTIGRAVITY_SIDECAR_PORT: '54999' } },
                )).toBeNull();

                // Does NOT self-exclude a real HTTPS Antigravity Hub conversation whose workspace/title contains
                // "antigravity context monitor" or "swarm"
                const workspaceHub: CdpTargetInfo = {
                    id: 'workspace-hub',
                    type: 'page',
                    title: 'Swarm Plugin Bug Fix - antigravity context monitor - Antigravity',
                    url: 'https://127.0.0.1:60154/c/abc-123',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/workspace-hub',
                };
                expect(selectAntigravityHubTarget([sidecarZh, swarmTarget, workspaceHub])?.id).toBe('workspace-hub');
            });

            it('falls back to IPv6 [::1] in fetchCdpTargets when 127.0.0.1 refuses connections', async () => {
                const srv = http.createServer((req, res) => {
                    if (req.url === '/json/list') {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify([{
                            id: 'v6-hub',
                            type: 'page',
                            title: 'Jetski Web',
                            url: 'https://127.0.0.1:62501/',
                            webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/v6-hub',
                        }]));
                        return;
                    }
                    res.writeHead(404);
                    res.end();
                });
                servers.push(srv);
                let listeningOnV6 = false;
                await new Promise<void>((resolve) => {
                    srv.once('error', () => resolve());
                    srv.listen(0, '::1', () => {
                        listeningOnV6 = true;
                        resolve();
                    });
                });
                if (!listeningOnV6) { return; }

                const port = (srv.address() as AddressInfo).port;
                const targets = await fetchCdpTargets(port, 1500);
                expect(targets).toHaveLength(1);
                expect(targets[0].id).toBe('v6-hub');
            });
        });

        describe('Pure-Node RFC 6455 framing and public CDP boundary', () => {
            it('encodes and decodes short, 16-bit, and 64-bit frames with masking and arbitrary chunk splits', () => {
                const decoder = new WebSocketFrameDecoder();
                const small = Buffer.from('{"id":1,"result":{"ok":true}}', 'utf8');
                const medium = Buffer.alloc(1024, 0x41);
                const large = Buffer.alloc(70_000, 0x42);

                const f1 = encodeWebSocketFrame({ opcode: WS_OPCODE.TEXT, payload: small, mask: true });
                const f2 = encodeWebSocketFrame({ opcode: WS_OPCODE.BINARY, payload: medium, mask: true });
                const f3 = encodeWebSocketFrame({ opcode: WS_OPCODE.BINARY, payload: large, mask: false });

                // Verify client mask bit is set on masked frames
                expect((f1[1] & 0x80) !== 0).toBe(true);
                expect((f3[1] & 0x80) !== 0).toBe(false);

                const combined = Buffer.concat([f1, f2, f3]);
                const decoded: Array<{ opcode: number; payload: Buffer }> = [];
                // Feed in uneven tiny chunks to stress streaming boundary handling
                for (let offset = 0; offset < combined.length; offset += 7) {
                    decoded.push(...decoder.push(combined.subarray(offset, Math.min(combined.length, offset + 7))));
                }
                expect(decoded).toHaveLength(3);
                expect(decoded[0].opcode).toBe(WS_OPCODE.TEXT);
                expect(decoded[0].payload.equals(small)).toBe(true);
                expect(decoded[1].payload.equals(medium)).toBe(true);
                expect(decoded[2].payload.equals(large)).toBe(true);
            });

            it('reassembles fragmented messages while delivering interleaved PING control frames', () => {
                const decoder = new WebSocketFrameDecoder();
                const part1 = encodeWebSocketFrame({ opcode: WS_OPCODE.TEXT, payload: Buffer.from('hello '), fin: false, mask: false });
                const ping = encodeWebSocketFrame({ opcode: WS_OPCODE.PING, payload: Buffer.from('hb'), fin: true, mask: false });
                const part2 = encodeWebSocketFrame({ opcode: WS_OPCODE.CONTINUATION, payload: Buffer.from('world'), fin: true, mask: false });

                const msgs = decoder.push(Buffer.concat([part1, ping, part2]));
                expect(msgs).toHaveLength(2);
                expect(msgs[0]).toEqual({ opcode: WS_OPCODE.PING, payload: Buffer.from('hb') });
                expect(msgs[1].opcode).toBe(WS_OPCODE.TEXT);
                expect(msgs[1].payload.toString('utf8')).toBe('hello world');
            });

            it('rejects oversized frames and unexpected continuation frames', () => {
                const smallLimitDecoder = new WebSocketFrameDecoder(64);
                const bigFrame = encodeWebSocketFrame({ opcode: WS_OPCODE.TEXT, payload: Buffer.alloc(128, 0x61), mask: false });
                expect(() => smallLimitDecoder.push(bigFrame)).toThrow(/exceeds maximum/);

                const freshDecoder = new WebSocketFrameDecoder();
                const strayCont = encodeWebSocketFrame({ opcode: WS_OPCODE.CONTINUATION, payload: Buffer.from('x'), mask: false });
                expect(() => freshDecoder.push(strayCont)).toThrow(/continuation/i);
            });

            it('selects synthetic Hub metadata without granting a public transport or evaluation capability', async () => {
                const target = { id: 'fixture', type: 'page', title: 'Antigravity Hub', url: 'https://127.0.0.1:4321/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:1234/devtools/page/fixture' };
                expect(selectAntigravityHubTargets([{ ...target, title: 'Other page' }, target], { env: {} })).toEqual([target]);
                expect(computeWebSocketAcceptKey('fixture-key')).toBe('ht05cGiQPvOGjIvqUaqwPZv0dg8=');
                const request = vi.spyOn(require('node:http') as typeof http, 'request').mockImplementation(() => { throw new Error('unexpected I/O'); });
                const denied = { code: 'ECDPFORBIDDENMETHOD' };
                await expect(CdpWebSocketClient.connect(target.webSocketDebuggerUrl)).rejects.toMatchObject(denied);
                expect(request).not.toHaveBeenCalled();
                const client: CdpWebSocketClient = Object.create(CdpWebSocketClient.prototype);
                expect(() => client.send('Fixture.unsupported')).toThrow(expect.objectContaining(denied));
                await expect(client.evaluate('fixture')).rejects.toMatchObject(denied);
            });
        });

        describe('Authenticated loopback overlay action bridge (127.0.0.1 + 256-bit token + strict Origin)', () => {
            it('enforces strict Origin and constant-time X-Monitor-Token validation', async () => {
                const receivedActions: CdpOverlayBridgeAction[] = [];
                const bridge = await createOverlayActionBridge({
                    allowedOrigin: 'https://127.0.0.1:62501',
                    onAction: (action) => { receivedActions.push(action); },
                });
                try {
                    expect(bridge.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
                    expect(bridge.token).toMatch(/^[a-f0-9]{64}$/); // 256-bit hex

                    const post = (headers: Record<string, string>, body: string) => new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
                        const req = http.request(`${bridge.url}/api/overlay/action`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', ...headers },
                        }, (res) => {
                            let data = '';
                            res.on('data', c => { data += c; });
                            res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data, headers: res.headers }));
                        });
                        req.on('error', reject);
                        req.end(body);
                    });

                    const auth = { Origin: 'https://127.0.0.1:62501', 'X-Monitor-Token': bridge.token };
                    expect((await post({ ...auth, Host: 'localhost:1' }, '{}')).status).toBe(403);
                    expect((await post({ ...auth, 'Content-Type': 'text/plain' }, '{}')).status).toBe(415);
                    expect(receivedActions).toEqual([]);

                    // Missing Origin -> 403
                    expect((await post({ 'X-Monitor-Token': bridge.token }, '{"command":"refresh"}')).status).toBe(403);
                    // External Origin -> 403
                    expect((await post({ Origin: 'https://evil.example.com', 'X-Monitor-Token': bridge.token }, '{"command":"refresh"}')).status).toBe(403);
                    // Wrong loopback port Origin -> 403
                    expect((await post({ Origin: 'https://127.0.0.1:9999', 'X-Monitor-Token': bridge.token }, '{"command":"refresh"}')).status).toBe(403);
                    // Wrong token -> 401
                    expect((await post({ Origin: 'https://127.0.0.1:62501', 'X-Monitor-Token': 'deadbeef' }, '{"command":"refresh"}')).status).toBe(401);
                    // Unknown command -> 400
                    expect((await post({ Origin: 'https://127.0.0.1:62501', 'X-Monitor-Token': bridge.token }, '{"command":"execShell"}')).status).toBe(400);

                    // Valid request -> 200 and dispatches action
                    const okRes = await post(
                        { Origin: 'https://127.0.0.1:62501', 'X-Monitor-Token': bridge.token },
                        JSON.stringify({ command: 'openPanel', source: 'composer' }),
                    );
                    expect(okRes.status).toBe(200);
                    expect(okRes.headers['access-control-allow-origin']).toBe('https://127.0.0.1:62501');
                    expect(receivedActions).toEqual([{ command: 'openPanel', source: 'composer' }]);

                    // Pure validator rejects 'null' origin
                    expect(validateOverlayBridgeRequest({
                        originHeader: 'null',
                        tokenHeader: bridge.token,
                        expectedToken: bridge.token,
                    }).status).toBe(403);
                } finally {
                    await bridge.close();
                }
            });
        });

        describe('Shadow DOM overlay asset security (ZERO innerHTML) & runtime mounting behavior', () => {
            it('contains ZERO innerHTML / outerHTML / insertAdjacentHTML / document.write / eval / new Function and compiles cleanly', () => {
                const payload = makeSamplePayload({
                    modelName: '<script>alert("xss")</script>',
                    bridgeUrl: 'http://127.0.0.1:55555',
                    bridgeToken: crypto.randomBytes(32).toString('hex'),
                });
                const scripts = [
                    buildOverlayBootstrapScript(),
                    buildOverlayUpdateScript(payload, { appComposerRingEnabled: true, appTopBarEnabled: true }),
                    buildOverlayUnmountScript('all'),
                ];

                for (const script of scripts) {
                    expect(script).not.toMatch(/\binnerHTML\b/);
                    expect(script).not.toMatch(/\bouterHTML\b/);
                    expect(script).not.toMatch(/\binsertAdjacentHTML\b/);
                    expect(script).not.toMatch(/\bdocument\.write\b/);
                    expect(script).not.toMatch(/\beval\s*\(/);
                    expect(script).not.toMatch(/\bnew\s+Function\b/);
                    // Syntax validation via Node vm.Script
                    expect(() => new vm.Script(script)).not.toThrow();
                }

                // safeJsonForScript neutralizes closing script tags and line separators
                const encoded = safeJsonForScript({ x: '</script>\u2028\u2029&<>' });
                expect(encoded).not.toContain('</script>');
                expect(encoded).toContain('\\u003c/script\\u003e');

                // Styles include both dark & light themes, reduced-motion rules, and single-column popover rows (zero label truncation)
                const composerCss = getComposerOverlayCss();
                expect(composerCss).toContain(':host([data-theme="light"])');
                expect(composerCss).toContain('prefers-reduced-motion');
                expect(composerCss).toMatch(/\.acm-kv-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
                expect(composerCss).not.toMatch(/\.acm-kv-grid\s*\{[^}]*repeat\(2,/);
                expect(composerCss).toMatch(/\.acm-v\s*\{[^}]*flex-shrink:\s*0;/);
                expect(getTopBarOverlayCss()).toContain('.acm-wco-spacer');
                expect(getTopBarOverlayCss()).toContain('.acm-overflow-menu');
            });

            it('mounts Composer Ring left of Turbo and TopBar beside aux-sidebar inside Shadow DOM, renders telemetry, and unmounts cleanly', () => {
                const dom = createFakeDomContext({ innerWidth: 800, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });

                // 1. Bootstrap (idempotent)
                const boot1 = vm.runInContext(buildOverlayBootstrapScript(), dom.ctx) as { installed: boolean; reused: boolean };
                expect(boot1.installed).toBe(true);
                expect(boot1.reused).toBe(false);
                const boot2 = vm.runInContext(buildOverlayBootstrapScript(), dom.ctx) as { installed: boolean; reused: boolean };
                expect(boot2.reused).toBe(true);

                // 2. Mount BOTH composer ring & top bar with short-sample payload
                const payload = makeSamplePayload({ isShortSample: true, turnCacheState: 'cold' });
                const res = vm.runInContext(
                    buildOverlayUpdateScript(payload, { appComposerRingEnabled: true, appTopBarEnabled: true }),
                    dom.ctx,
                ) as { ok: boolean; composerMounted: boolean; topBarMounted: boolean };
                expect(res.ok).toBe(true);
                expect(res.composerMounted).toBe(true);
                expect(res.topBarMounted).toBe(true);

                // Composer host is inserted directly BEFORE Turbo button
                const composerHost = dom.doc.getElementById(CDP_COMPOSER_HOST_ID)!;
                expect(composerHost).toBeTruthy();
                expect(dom.footerGroup.childNodes[0]).toBe(composerHost);
                expect(dom.footerGroup.childNodes[1]).toBe(dom.turboBtn);
                expect(composerHost.shadowRoot).toBeTruthy();
                const composerText = composerHost.shadowRoot!.collectText();
                expect(composerText).toContain('Usage / 用量');
                expect(composerText).toContain('Short sample / 短样本');
                expect(composerText).toContain('Cold / 冷启动');
                expect(composerText).toContain('$13.04');
                expect(composerText).toContain('¥94.50');
                expect(composerText).toContain('200k');

                // TopBar host is inserted directly BEFORE toggle-aux-sidebar
                const topBarHost = dom.doc.getElementById(CDP_TOPBAR_HOST_ID)!;
                expect(topBarHost).toBeTruthy();
                expect(dom.titlebar.childNodes[0]).toBe(topBarHost);
                expect(dom.titlebar.childNodes[1]).toBe(dom.auxBtn);
                expect(topBarHost.shadowRoot).toBeTruthy();
                const topBarText = topBarHost.shadowRoot!.collectText();
                expect(topBarText).toContain('80%');
                expect(topBarText).toContain('5h');
                expect(topBarText).toContain('94%');
                expect(topBarText).toContain('927.6M');
                expect(topBarText).toContain('Model Quota Board / 模型配额面板');
                expect(topBarText).toContain('Claude Opus 4.6');

                // Narrow width (800px) activates ··· overflow trigger with localized aria-label
                const overflowBtn = topBarHost.shadowRoot!.querySelector('[data-action="overflow"]')!;
                expect(overflowBtn.classList.contains('is-hidden')).toBe(false);
                expect(overflowBtn.getAttribute('aria-label')).toBe('More telemetry / 更多遥测指标');

                // 3. Unmount only composer
                vm.runInContext(buildOverlayUnmountScript('composer'), dom.ctx);
                expect(dom.doc.getElementById(CDP_COMPOSER_HOST_ID)).toBeNull();
                expect(dom.doc.getElementById(CDP_TOPBAR_HOST_ID)).toBeTruthy();

                // 4. Unmount all
                vm.runInContext(buildOverlayUnmountScript('all'), dom.ctx);
                expect(dom.doc.getElementById(CDP_TOPBAR_HOST_ID)).toBeNull();
                expect(dom.win[CDP_RUNTIME_GLOBAL_KEY]).toBeUndefined();
            });

            it('anchors TopBar before toggle-maximize-pane without double WCO spacing, adapts to open aux sidebar, re-anchors hidden Composer Ring, detects Hub themes, and opens collapsed sidebar directly', () => {
                const dom = createFakeDomContext({ innerWidth: 1280, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });

                // Add toggle-maximize-pane directly before toggle-aux-sidebar (Antigravity 2.35+ right cluster)
                const maxBtn = dom.doc.createElement('button');
                maxBtn.setAttribute('data-testid', 'toggle-maximize-pane');
                dom.titlebar.insertBefore(maxBtn, dom.auxBtn);
                dom.auxBtn.setAttribute('aria-expanded', 'true');

                // Add native window-controls-reserve + mock Windows WCO API to verify ZERO double spacer in inline mode
                const wcoReserve = dom.doc.createElement('div');
                wcoReserve.setAttribute('data-testid', 'window-controls-reserve');
                dom.doc.body.appendChild(wcoReserve);
                (dom.ctx as { navigator: Record<string, unknown> }).navigator.windowControlsOverlay = {
                    visible: true,
                    getTitlebarAreaRect: () => ({ right: 1140 }),
                };

                // Hide first composer tab (simulating background tab) and add a visible active tab with Material ligature Turbo text
                const firstFooter = dom.footerGroup.parentNode!;
                firstFooter._rect = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
                dom.turboBtn._rect = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };

                const activeFooter = dom.doc.createElement('div');
                activeFooter.setAttribute('data-testid', 'input-box-bottom-toolbar');
                const leftGroup = dom.doc.createElement('div');
                const rightGroup = dom.doc.createElement('div');
                const activeTurbo = dom.doc.createElement('button');
                activeTurbo.setAttribute('data-testid', 'permissions-selector-trigger');
                activeTurbo.textContent = 'Turbokeyboard_arrow_down';
                rightGroup.appendChild(activeTurbo);
                activeFooter.appendChild(leftGroup);
                activeFooter.appendChild(rightGroup);
                dom.doc.body.appendChild(activeFooter);

                // Detect theme via colorScheme='light' and theme-light / dark-theme classes
                dom.doc.documentElement.style.colorScheme = 'light';

                vm.runInContext(buildOverlayBootstrapScript(), dom.ctx);
                vm.runInContext(
                    buildOverlayUpdateScript(makeSamplePayload({ theme: undefined }), { appComposerRingEnabled: true, appTopBarEnabled: true }),
                    dom.ctx,
                );

                // 1. TopBar inserted BEFORE toggle-maximize-pane (never splitting [max, aux])
                const topBarHost = dom.doc.getElementById(CDP_TOPBAR_HOST_ID)!;
                expect(dom.titlebar.childNodes[0]).toBe(topBarHost);
                expect(dom.titlebar.childNodes[1]).toBe(maxBtn);
                expect(dom.titlebar.childNodes[2]).toBe(dom.auxBtn);
                expect(topBarHost.getAttribute('data-theme')).toBe('light');

                // 2. No double WCO spacer when inline & window-controls-reserve exists
                const wcoSpacer = topBarHost.shadowRoot!.querySelector('.acm-wco-spacer')!;
                expect(wcoSpacer.style.display).toBe('none');
                expect(wcoSpacer.style.width).toBe('0px');

                // 3. Aux pane open on 1280px collapses overflow trigger earlier (threshold 1360)
                const overflowBtn = topBarHost.shadowRoot!.querySelector('[data-action="overflow"]')!;
                expect(overflowBtn.classList.contains('is-hidden')).toBe(false);

                // 4. Composer Ring mounted in the VISIBLE active tab before activeTurbo
                const composerHost = dom.doc.getElementById(CDP_COMPOSER_HOST_ID)!;
                expect(rightGroup.childNodes[0]).toBe(composerHost);
                expect(rightGroup.childNodes[1]).toBe(activeTurbo);
                expect(composerHost.getAttribute('data-theme')).toBe('light');

                // 5. Switching to dark-theme class updates theme, and hiding active tab re-anchors to newly visible tab
                dom.doc.documentElement.style.colorScheme = '';
                dom.doc.body.className = 'dark-theme';
                activeFooter._rect = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
                composerHost._rect = { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
                const tab3Footer = dom.doc.createElement('div');
                tab3Footer.className = 'agy-composer-footer';
                const tab3Left = dom.doc.createElement('div');
                const tab3Right = dom.doc.createElement('div');
                const sendBtn = dom.doc.createElement('button');
                sendBtn.setAttribute('data-testid', 'send-button');
                tab3Right.appendChild(sendBtn);
                tab3Footer.appendChild(tab3Left);
                tab3Footer.appendChild(tab3Right);
                dom.doc.body.appendChild(tab3Footer);

                vm.runInContext(
                    buildOverlayUpdateScript(makeSamplePayload({ theme: undefined }), { appComposerRingEnabled: true, appTopBarEnabled: true }),
                    dom.ctx,
                );
                expect(composerHost.getAttribute('data-theme')).toBe('dark');
                expect(tab3Right.childNodes[0]).toBe(composerHost);
                expect(tab3Right.childNodes[1]).toBe(sendBtn);

                // 6. Clicking Open Panel directly clicks collapsed toggle-aux-sidebar even without bridgeUrl
                dom.auxBtn.setAttribute('aria-expanded', 'false');
                const openBtn = composerHost.shadowRoot!.querySelector('.is-primary')!;
                expect(openBtn.style.display).not.toBe('none');
                openBtn.click();
                expect(dom.auxBtn.clickCount).toBe(1);
            });
        });

        describe('CdpAmbientOverlayManager opt-in lifecycle & silent degradation', () => {
            it('stays completely idle when disabled and degrades silently to cdp_unavailable without throwing', async () => {
                const discoverSpy = vi.fn().mockReturnValue(null);
                let nowMs = 1_000_000;
                const mgr = createCdpAmbientOverlayManager({
                    platform: 'darwin',
                    enableActionBridge: false,
                    reconnectBackoffMs: 15_000,
                    now: () => nowMs,
                    discoverActivePort: discoverSpy,
                });

                expect(mgr.getStatus().state).toBe('disabled');
                await mgr.updatePayload(makeSamplePayload());
                expect(discoverSpy).not.toHaveBeenCalled();

                // User opts in, but Antigravity wasn't launched with --remote-debugging-port=0
                const st1 = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                expect(st1.state).toBe('cdp_unavailable');
                expect(st1.platformGuide.command).toContain('--remote-debugging-port=0');
                expect(discoverSpy).toHaveBeenCalledTimes(1);

                // Respects backoff on subsequent payload ticks (no polling spam)
                nowMs += 5_000;
                await mgr.updatePayload(makeSamplePayload());
                expect(discoverSpy).toHaveBeenCalledTimes(1);

                // Retries once backoff elapses
                nowMs += 15_000;
                await mgr.updatePayload(makeSamplePayload());
                expect(discoverSpy).toHaveBeenCalledTimes(2);

                // Turning toggle back off returns cleanly to disabled
                const stOff = await mgr.setToggles({ appComposerRingEnabled: false, appTopBarEnabled: false });
                expect(stOff.state).toBe('disabled');
                await mgr.dispose();
            });

            it('bootstraps, injects updates with bridge auth, unmounts individual slots, and cleans up on disable', async () => {
                const evaluatedExprs: string[] = [];
                let open = true;
                const fakeClient: CdpClientLike = {
                    get isOpen() { return open; },
                    send: vi.fn().mockResolvedValue({}),
                    evaluate: vi.fn().mockImplementation(async (expr: string) => {
                        evaluatedExprs.push(expr);
                        return { ok: true };
                    }),
                    close: vi.fn().mockImplementation(async () => { open = false; }),
                };

                const mgr = createCdpAmbientOverlayManager({
                    platform: 'darwin',
                    enableActionBridge: true,
                    discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/1', filePath: '/tmp/DevToolsActivePort' }),
                    fetchTargets: async () => [{
                        id: 'hub-1',
                        type: 'page',
                        title: 'Antigravity',
                        url: 'https://127.0.0.1:62501/',
                        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-1',
                    }],
                    connectClient: async () => fakeClient,
                });

                await mgr.updatePayload(makeSamplePayload());
                const connected = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: true });
                expect(connected.state).toBe('connected');
                expect(connected.targetUrl).toBe('https://127.0.0.1:62501/');
                expect(connected.lastInjectedAt).toBeGreaterThan(0);

                // Verify bootstrap + update scripts were evaluated and bridgeUrl/bridgeToken injected
                expect(evaluatedExprs.length).toBe(2);
                expect(evaluatedExprs[1]).toContain('http://127.0.0.1:');
                expect(evaluatedExprs[1]).toContain('bridgeToken');

                // Turn off composer ring only -> evaluates composer unmount script while staying connected
                const topOnly = await mgr.setToggles({ appComposerRingEnabled: false, appTopBarEnabled: true });
                expect(topOnly.state).toBe('connected');
                expect(topOnly.composerEnabled).toBe(false);
                expect(topOnly.topBarEnabled).toBe(true);
                expect(evaluatedExprs.some(e => e.includes('"composer"'))).toBe(true);

                // Turn off both -> evaluates unmount('all'), closes client & bridge, returns disabled
                const off = await mgr.setToggles({ appComposerRingEnabled: false, appTopBarEnabled: false });
                expect(off.state).toBe('disabled');
                expect(off.diagnosticCode).toBe('disabled');
                expect(evaluatedExprs.some(e => e.includes('"all"'))).toBe(true);
                expect(fakeClient.close).toHaveBeenCalledTimes(1);

                await mgr.dispose();
            });

            it('populates structured diagnosticCode across all failure modes, serializes concurrent sync calls, and bypasses backoff on recheck()', async () => {
                let nowMs = 2_000_000;
                let activePort: { port: number; wsPath: string; filePath: string } | null = null;
                let targetsImpl: () => Promise<CdpTargetInfo[]> = async () => { throw new Error('ECONNREFUSED'); };
                let connectCalls = 0;
                let evaluateError: Error | null = null;

                const makeClient = (): CdpClientLike => {
                    let open = true;
                    return {
                        get isOpen() { return open; },
                        send: vi.fn().mockResolvedValue({}),
                        evaluate: vi.fn().mockImplementation(async () => {
                            if (evaluateError) { throw evaluateError; }
                            return { ok: true };
                        }),
                        close: vi.fn().mockImplementation(async () => { open = false; }),
                    };
                };

                const mgr = createCdpAmbientOverlayManager({
                    platform: 'darwin',
                    enableActionBridge: false,
                    reconnectBackoffMs: 60_000,
                    now: () => nowMs,
                    discoverActivePort: () => activePort,
                    fetchTargets: async () => targetsImpl(),
                    connectClient: async () => {
                        connectCalls += 1;
                        await new Promise(resolve => setTimeout(resolve, 25));
                        return makeClient();
                    },
                });

                // 1. disabled
                expect(mgr.getStatus().diagnosticCode).toBe('disabled');

                // 2. missing_port_file
                const stMissing = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                expect(stMissing.state).toBe('cdp_unavailable');
                expect(stMissing.diagnosticCode).toBe('missing_port_file');

                // 3. port_unreachable (recheck bypasses 60s backoff immediately!)
                activePort = { port: 9229, wsPath: '/devtools/browser/1', filePath: '/tmp/DevToolsActivePort' };
                const stUnreachable = await mgr.recheck();
                expect(stUnreachable.state).toBe('cdp_unavailable');
                expect(stUnreachable.diagnosticCode).toBe('port_unreachable');
                expect(stUnreachable.discoveredPort).toBe(9229);
                expect(stUnreachable.portFilePath).toBe('/tmp/DevToolsActivePort');

                // 4. no_hub_target
                targetsImpl = async () => [{
                    id: 'dt',
                    type: 'page',
                    title: 'DevTools',
                    url: 'devtools://devtools/bundled/inspector.html',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9229/devtools/page/dt',
                }];
                const stNoHub = await mgr.recheck();
                expect(stNoHub.state).toBe('cdp_unavailable');
                expect(stNoHub.diagnosticCode).toBe('no_hub_target');
                expect(stNoHub.discoveredPort).toBe(9229);

                // 5. Concurrent setToggles + updatePayload + recheck must serialize and open ONLY ONE WebSocket
                targetsImpl = async () => [{
                    id: 'hub-1',
                    type: 'page',
                    title: 'Jetski Web',
                    url: 'https://127.0.0.1:62501/',
                    webSocketDebuggerUrl: 'ws://127.0.0.1:9229/devtools/page/hub-1',
                }];
                const [r1, r2, r3] = await Promise.all([
                    mgr.recheck(),
                    mgr.updatePayload(makeSamplePayload()),
                    mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: true }),
                ]);
                expect(connectCalls).toBe(1);
                expect(r1.state).toBe('connected');
                expect(r1.diagnosticCode).toBe('connected');
                expect(r1.discoveredPort).toBe(9229);
                expect(r2.state).toBe('connected');
                expect(r3.state).toBe('connected');

                // 6. eval_error
                evaluateError = new Error('Target crashed');
                const stEvalErr = await mgr.updatePayload(makeSamplePayload({ contextPct: 50 }));
                expect(stEvalErr.state).toBe('error');
                expect(stEvalErr.diagnosticCode).toBe('eval_error');
                expect(stEvalErr.errorMessage).toContain('Target crashed');

                await mgr.dispose();
            });

            it('detaches open WebSocket and honors reconnectBackoffMs when createBridgeFn() throws (zero socket leak)', async () => {
                let nowMs = 3_000_000;
                let open = true;
                const closeSpy = vi.fn().mockImplementation(async () => { open = false; });
                const evalSpy = vi.fn().mockResolvedValue({ ok: true });
                const fakeClient: CdpClientLike = {
                    get isOpen() { return open; },
                    send: vi.fn().mockResolvedValue({}),
                    evaluate: evalSpy,
                    close: closeSpy,
                };
                const connectSpy = vi.fn().mockImplementation(async () => {
                    open = true;
                    return fakeClient;
                });
                const bridgeSpy = vi.fn().mockRejectedValue(new Error('EADDRINUSE bridge failure'));

                const mgr = createCdpAmbientOverlayManager({
                    platform: 'darwin',
                    enableActionBridge: true,
                    reconnectBackoffMs: 15_000,
                    now: () => nowMs,
                    discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/1', filePath: '/tmp/DevToolsActivePort' }),
                    fetchTargets: async () => [{
                        id: 'hub-1',
                        type: 'page',
                        title: 'Antigravity',
                        url: 'https://127.0.0.1:62501/',
                        webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-1',
                    }],
                    connectClient: connectSpy,
                    createBridge: bridgeSpy,
                });

                const stErr = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                expect(stErr.state).toBe('error');
                expect(stErr.diagnosticCode).toBe('ws_error');
                expect(stErr.errorMessage).toContain('EADDRINUSE bridge failure');
                // Open WebSocket MUST have been detached & closed immediately on bridge failure
                expect(closeSpy).toHaveBeenCalledTimes(1);
                expect(fakeClient.isOpen).toBe(false);
                expect(evalSpy).not.toHaveBeenCalled();

                // Subsequent payload tick inside reconnectBackoffMs MUST respect backoff (no reconnect, no eval with null bridge)
                nowMs += 5_000;
                const stBackoff = await mgr.updatePayload(makeSamplePayload());
                expect(stBackoff.state).toBe('error');
                expect(connectSpy).toHaveBeenCalledTimes(1);
                expect(evalSpy).not.toHaveBeenCalled();

                // Once backoff expires, retries cleanly
                nowMs += 15_000;
                await mgr.updatePayload(makeSamplePayload());
                expect(connectSpy).toHaveBeenCalledTimes(2);
                expect(closeSpy).toHaveBeenCalledTimes(2);

                await mgr.dispose();
            });

            it('reports host_missing_flag, discovers custom --user-data-dir DevToolsActivePort, falls back to fixed --remote-debugging-port=9222, and attaches launcherStatus', async () => {
                // 1. Host confirmed running WITHOUT --remote-debugging-port -> host_missing_flag + hostHasDebugFlag: false
                const mgrNoFlag = createCdpAmbientOverlayManager({
                    platform: 'darwin',
                    enableActionBridge: false,
                    discoverActivePort: () => null,
                    inspectHostProcess: () => ({
                        found: true,
                        pid: 51565,
                        commandLine: '/Applications/Antigravity.app/Contents/MacOS/Antigravity',
                        hasRemoteDebuggingFlag: false,
                    }),
                });
                const stNoFlag = await mgrNoFlag.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                expect(stNoFlag.state).toBe('cdp_unavailable');
                expect(stNoFlag.diagnosticCode).toBe('host_missing_flag');
                expect(stNoFlag.hostHasDebugFlag).toBe(false);
                expect(stNoFlag.launcherStatus).toBeDefined();
                expect(stNoFlag.launcherStatus?.platform).toBe('darwin');
                await mgrNoFlag.dispose();

                // 2. Custom --user-data-dir DevToolsActivePort discovery via host argv
                const customProfileDir = path.join(tempDir, 'custom-profile');
                fs.mkdirSync(customProfileDir, { recursive: true });
                const customPortFile = path.join(customProfileDir, 'DevToolsActivePort');
                fs.writeFileSync(customPortFile, '61444\n/devtools/browser/custom-uuid\n', 'utf8');

                const fetchedPorts: number[] = [];
                const makeMockClient = (): CdpClientLike => {
                    let open = true;
                    return {
                        get isOpen() { return open; },
                        send: vi.fn().mockResolvedValue({}),
                        evaluate: vi.fn().mockResolvedValue({ ok: true }),
                        close: vi.fn().mockImplementation(async () => { open = false; }),
                    };
                };

                const mgrCustomDir = createCdpAmbientOverlayManager({
                    platform: 'darwin',
                    env: { HOME: path.join(tempDir, 'empty-home') },
                    enableActionBridge: false,
                    inspectHostProcess: () => ({
                        found: true,
                        pid: 60001,
                        hasRemoteDebuggingFlag: true,
                        customUserDataDir: customProfileDir,
                    }),
                    fetchTargets: async (port) => {
                        fetchedPorts.push(port);
                        return [{
                            id: 'hub-custom',
                            type: 'page',
                            title: 'Antigravity',
                            url: 'https://127.0.0.1:62501/',
                            webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/hub-custom`,
                        }];
                    },
                    connectClient: async () => makeMockClient(),
                });

                const stCustom = await mgrCustomDir.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
                expect(stCustom.state).toBe('connected');
                expect(stCustom.discoveredPort).toBe(61444);
                expect(stCustom.portFilePath).toBe(customPortFile);
                expect(stCustom.hostHasDebugFlag).toBe(true);
                expect(fetchedPorts).toEqual([61444]);
                await mgrCustomDir.dispose();

                // 3. Fixed --remote-debugging-port=9222 fallback when DevToolsActivePort is missing
                const probedFixedPorts: number[] = [];
                const mgrFixedPort = createCdpAmbientOverlayManager({
                    platform: 'darwin',
                    enableActionBridge: false,
                    discoverActivePort: () => null,
                    inspectHostProcess: () => ({
                        found: true,
                        pid: 60002,
                        hasRemoteDebuggingFlag: true,
                        explicitPort: 9222,
                    }),
                    fetchTargets: async (port) => {
                        probedFixedPorts.push(port);
                        return [{
                            id: 'hub-9222',
                            type: 'page',
                            title: 'Jetski Web',
                            url: 'https://127.0.0.1:62501/',
                            webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/hub-9222`,
                        }];
                    },
                    connectClient: async () => makeMockClient(),
                });

                const stFixed = await mgrFixedPort.setToggles({ appComposerRingEnabled: false, appTopBarEnabled: true });
                expect(stFixed.state).toBe('connected');
                expect(stFixed.diagnosticCode).toBe('connected');
                expect(stFixed.discoveredPort).toBe(9222);
                expect(stFixed.hostHasDebugFlag).toBe(true);
                expect(probedFixedPorts).toEqual([9222]);
                await mgrFixedPort.dispose();
            });

            it('validates and forwards focusConversation overlay bridge actions (UUID & new-chat) while rejecting invalid IDs', async () => {
                const received: CdpOverlayBridgeAction[] = [];
                const bridge = await createOverlayActionBridge({
                    allowedOrigin: 'https://127.0.0.1:62501',
                    onAction: (action) => { received.push(action); },
                });
                try {
                    const postAction = (body: Record<string, unknown>) =>
                        new Promise<{ status: number; json: Record<string, unknown> }>((resolve, reject) => {
                            const payload = JSON.stringify(body);
                            const req = http.request({
                                hostname: '127.0.0.1',
                                port: bridge.port,
                                path: '/api/overlay/action',
                                method: 'POST',
                                headers: {
                                    Origin: 'https://127.0.0.1:62501',
                                    'Content-Type': 'application/json',
                                    'X-Monitor-Token': bridge.token,
                                    'Content-Length': Buffer.byteLength(payload),
                                },
                            }, (res) => {
                                const chunks: Buffer[] = [];
                                res.on('data', (c: Buffer) => chunks.push(c));
                                res.on('end', () => {
                                    resolve({
                                        status: res.statusCode ?? 0,
                                        json: JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>,
                                    });
                                });
                            });
                            req.on('error', reject);
                            req.end(payload);
                        });

                    const uuid = '0323401e-1fdf-418a-a0eb-8697e0becc9f';
                    const r1 = await postAction({
                        command: 'focusConversation',
                        source: 'topbar',
                        conversationId: uuid,
                        isNewConversation: false,
                    });
                    expect(r1.status).toBe(200);
                    expect(r1.json).toEqual({ ok: true, command: 'focusConversation' });

                    const r2 = await postAction({
                        command: 'focusConversation',
                        source: 'topbar',
                        conversationId: null,
                        isNewConversation: true,
                    });
                    expect(r2.status).toBe(200);

                    // Invalid non-UUID conversationId without isNewConversation: true is rejected with HTTP 400
                    const rBad = await postAction({
                        command: 'focusConversation',
                        source: 'topbar',
                        conversationId: '<script>alert(1)</script>',
                        isNewConversation: false,
                    });
                    expect(rBad.status).toBe(400);

                    expect(received).toEqual([
                        {
                            command: 'focusConversation',
                            source: 'topbar',
                            conversationId: uuid,
                            isNewConversation: false,
                        },
                        {
                            command: 'focusConversation',
                            source: 'topbar',
                            conversationId: null,
                            isNewConversation: true,
                        },
                    ]);
                } finally {
                    await bridge.close();
                }
            });
        });

        describe('v2.0.0 Wave 2B: < 1,843 B Bounded Envelope, <= 640 B Compact Fallback, 409 StaleMemberHandle, Surface A1/A2 & TOS-05', () => {
            function compileFreshOverlayClientBootstrap(): string {
                const built = esbuild.buildSync({
                    entryPoints: [path.resolve(__dirname, '../src/client/browser/cdp-overlay-main.ts')],
                    bundle: true,
                    write: false,
                    platform: 'browser',
                    format: 'iife',
                    globalName: '__ACM_CDP_OVERLAY_FACTORY__',
                    target: ['es2022', 'chrome120'],
                    charset: 'utf8',
                });
                const bundleCode = built.outputFiles[0]!.text.trim();
                const runtimeConfig = {
                    globalKey: CDP_RUNTIME_GLOBAL_KEY,
                    scriptVersion: '2.0.0-test',
                    buildId: 'v2-fresh-test-build',
                    composerHostId: CDP_COMPOSER_HOST_ID,
                    topBarHostId: CDP_TOPBAR_HOST_ID,
                    composerCss: getComposerOverlayCss(),
                    topBarCss: getTopBarOverlayCss(),
                };
                return `(function(){${bundleCode};return __ACM_CDP_OVERLAY_FACTORY__.mountCdpOverlayRuntime(${safeJsonForScript(runtimeConfig)});})();`;
            }

            it('CC-41: enforces exact < 1,843 B (<= 1,842 B) whole-envelope budget, progressive shedding, <= 640 B bridge|inert compactFallback, and fail-closed partial credentials', () => {
                const validToken = 'a'.repeat(64);
                const validUrl = 'http://127.0.0.1:59871';

                // 1. UTF-8 & East Asian / Emoji grapheme safe truncation caps
                expect(Buffer.byteLength(capOverlayStringUtf8('重置倒计时超长文本测试👨‍👩‍👧‍👦1234567890', 24), 'utf8')).toBeLessThanOrEqual(24);
                const cappedWorkerName = capOverlayStringUtf8('多智能体协作超长名称测试工作者AlphaBetaGamma', 30, 20);
                expect(Buffer.byteLength(cappedWorkerName, 'utf8')).toBeLessThanOrEqual(30);

                // 2. Exact boundary: 1,842 B passes intact; 1,843 B triggers shedding and lands < 1,843 B
                const makeBaseV2Payload = (padLen: number) => ({
                    language: 'zh' as const,
                    modelName: 'x'.repeat(padLen),
                    contextPct: 58,
                    primaryPct: 58,
                    primaryPctText: '58%',
                    bridgeUrl: validUrl,
                    bridgeToken: validToken,
                    v2: {
                        handleGen: 3,
                        topBarDensity: 'detailed' as const,
                        topBarCostScope: 'today' as const,
                        effectiveTheme: 'paper' as const,
                        a11yPatternOverlay: true,
                        copyRegister: 'plain' as const,
                        contextWarnPct: 65,
                        contextCriticalPct: 85,
                        cacheState: {
                            providerModel: 'gemini_implicit_lru' as const,
                            band: 'high' as const,
                            lastHitPct: 92,
                            idleSec: 14,
                            remSec: 286,
                        },
                        contextMini: {
                            basis: 'compaction' as const,
                            headroomTurns: 11,
                            longCtx200kRefPct: 39,
                            billingTierPct: 39,
                            compactionPct: 80,
                            partsPct: [22, 6, 5, 14, 4, 5, 2, 42] as const,
                            top3: [
                                { label: '对话历史', slot: 1 as const, tokK: 112.4 },
                                { label: '工具返回结果', slot: 4 as const, tokK: 71.2 },
                                { label: '技能摘要目录', slot: 2 as const, tokK: 30.8 },
                            ],
                        },
                        quotaPace: {
                            dir: 'remaining' as const,
                            primaryPct: 64,
                            usedPct: 36,
                            elapsedPct: 45,
                            paceDeltaPct: -9,
                            win: '5h' as const,
                            resetText: '2h 44m',
                            wholeText: '$18.40',
                        },
                        recentCallsSparkline: [
                            [410, 118.4, 210, 0],
                            [390, 124.2, 224, 0],
                            [950, 92.1, 240, 1],
                        ] as const,
                        swarmWorkers: [
                            { memberHandle: 'w1', name: 'author-core', modelShort: 'Carbon', state: 'working' as const, ctxPct: 62, costText: '$1.42' },
                            { memberHandle: 'w2', name: 'verifier-tos', modelShort: 'Argon', state: 'waiting' as const, ctxPct: 31, costText: '$0.55' },
                            { memberHandle: 'w3', name: 'helper-docs', modelShort: 'Flash', state: 'working' as const, ctxPct: 44, costText: '$0.19' },
                        ],
                        omittedWorkerCount: 0,
                    },
                });

                const probe0 = serializeBoundedOverlayEnvelope(makeBaseV2Payload(10));
                const probe0Bytes = Buffer.byteLength(JSON.stringify(probe0), 'utf8');
                expect(probe0Bytes).toBeLessThan(1800);
                const exactPadFor1842 = 10 + (1842 - probe0Bytes);

                const exact1842 = serializeBoundedOverlayEnvelope(makeBaseV2Payload(exactPadFor1842));
                expect(Buffer.byteLength(JSON.stringify(exact1842), 'utf8')).toBe(1842);
                expect('compactFallback' in exact1842 && exact1842.compactFallback === true).toBe(false);
                if (!('compactFallback' in exact1842 && exact1842.compactFallback === true)) {
                    expect(exact1842.v2?.swarmWorkers).toHaveLength(3);
                    expect(exact1842.v2?.omittedWorkerCount).toBe(0);
                }

                // Adding 1 more byte (1,843 B raw) MUST shed trailing worker(s), increment omittedWorkerCount, and stay <= 1,842 B!
                const shedAt1843 = serializeBoundedOverlayEnvelope(makeBaseV2Payload(exactPadFor1842 + 1));
                const shedBytes = Buffer.byteLength(JSON.stringify(shedAt1843), 'utf8');
                expect(shedBytes).toBeLessThan(1843);
                if (!('compactFallback' in shedAt1843 && shedAt1843.compactFallback === true)) {
                    expect(shedAt1843.v2!.swarmWorkers.length).toBeLessThan(3);
                    expect(shedAt1843.v2!.omittedWorkerCount).toBeGreaterThanOrEqual(1);
                }

                // 3. Extreme base strings (> 2,400 B) emit <= 640 B discriminated compactFallback ('bridge' & 'inert')
                const hugeBridge = serializeBoundedOverlayEnvelope(makeBaseV2Payload(2600));
                const hugeBridgeBytes = Buffer.byteLength(JSON.stringify(hugeBridge), 'utf8');
                expect(hugeBridgeBytes).toBeLessThanOrEqual(640);
                expect(hugeBridge).toMatchObject({
                    compactFallback: true,
                    authMode: 'bridge',
                    bridgeUrl: validUrl,
                    bridgeToken: validToken,
                    effectiveTheme: 'paper',
                    a11yPatternOverlay: true,
                });
                expect(decodeCompactFallbackEnvelope(hugeBridge)).toEqual(hugeBridge);

                const hugeInertPayload = { ...makeBaseV2Payload(2600), bridgeUrl: undefined, bridgeToken: undefined };
                const hugeInert = serializeBoundedOverlayEnvelope(hugeInertPayload);
                const hugeInertBytes = Buffer.byteLength(JSON.stringify(hugeInert), 'utf8');
                expect(hugeInertBytes).toBeLessThanOrEqual(640);
                expect(hugeInert).toMatchObject({
                    compactFallback: true,
                    authMode: 'inert',
                });
                expect('bridgeUrl' in hugeInert && hugeInert.bridgeUrl !== undefined).toBe(false);
                expect('bridgeToken' in hugeInert && hugeInert.bridgeToken !== undefined).toBe(false);
                expect(decodeCompactFallbackEnvelope(hugeInert)).toEqual(hugeInert);

                // 4. Partial or malformed credential pairs MUST fail closed on BOTH producer and client decoder!
                expect(() => serializeBoundedOverlayEnvelope({ ...makeBaseV2Payload(10), bridgeToken: undefined })).toThrow(/Partial overlay bridge credential/i);
                expect(() => serializeBoundedOverlayEnvelope({ ...makeBaseV2Payload(10), bridgeUrl: undefined })).toThrow(/Partial overlay bridge credential/i);
                expect(() => validateCompactFallbackEnvelope({ ...hugeBridge, bridgeToken: undefined })).toThrow();
                expect(() => validateCompactFallbackEnvelope({ ...hugeInert, bridgeToken: validToken })).toThrow();
                expect(decodeCompactFallbackEnvelope({ ...hugeBridge, bridgeToken: undefined })).toBeNull();
                expect(decodeCompactFallbackEnvelope({ ...hugeBridge, bridgeToken: 'short-token' })).toBeNull();
                expect(decodeCompactFallbackEnvelope({ ...hugeBridge, bridgeUrl: 'https://evil.example.com' })).toBeNull();
                expect(decodeCompactFallbackEnvelope({ ...hugeInert, bridgeToken: validToken })).toBeNull();
            });

            it('CC-41: enforces < 1,843 B envelope cap on BOTH initial syncToHub update AND post-missingRuntime token-rotation retry', async () => {
                const evaluatedPayloads: Array<Record<string, unknown>> = [];
                let evalCallIndex = 0;
                let open = true;

                const fakeClient: CdpClientLike = {
                    get isOpen() { return open; },
                    send: vi.fn(async (method: string) => {
                        expect(ALLOWED_CDP_METHODS.has(method)).toBe(true);
                        return {};
                    }),
                    evaluate: vi.fn(async (expr: string) => {
                        if (expr.includes('mountCdpOverlayRuntime')) {
                            return { installed: true, reused: false };
                        }
                        const applyMatch = /rt\.applyState\((\{[\s\S]*\}),\s*\{"appComposerRingEnabled":/.exec(expr);
                        if (applyMatch) {
                            evaluatedPayloads.push(JSON.parse(applyMatch[1]) as Record<string, unknown>);
                        }
                        evalCallIndex += 1;
                        if (evalCallIndex === 1) {
                            return { ok: false, missingRuntime: true };
                        }
                        return {
                            ok: true,
                            origin: 'https://127.0.0.1:61234',
                            composerMounted: true,
                            topBarMounted: true,
                        };
                    }),
                    onEvent: () => () => {},
                    onClose: () => () => {},
                    close: async () => { open = false; },
                };

                const mgr = createCdpAmbientOverlayManager({
                    platform: 'darwin',
                    enableActionBridge: true,
                    discoverActivePort: () => ({ port: 9333, wsPath: '/devtools/browser/b1', filePath: '/tmp/DevToolsActivePort' }),
                    fetchTargets: async () => [{
                        id: 'hub-win-1',
                        type: 'page',
                        title: 'Antigravity',
                        url: 'https://127.0.0.1:61234/',
                        webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/page/hub-win-1',
                    }],
                    connectClient: async () => fakeClient,
                });

                try {
                    const oversizedPayload = makeSamplePayload({
                        modelName: 'MegaModel-'.repeat(300),
                    });
                    await mgr.updatePayload(oversizedPayload);
                    const status = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: true });
                    expect(status.state).toBe('connected');

                    expect(evaluatedPayloads.length).toBeGreaterThanOrEqual(2);
                    for (const env of evaluatedPayloads) {
                        const bytes = Buffer.byteLength(JSON.stringify(env), 'utf8');
                        expect(bytes).toBeLessThan(1843);
                        expect(bytes).toBeLessThanOrEqual(640);
                        expect(env.compactFallback).toBe(true);
                        expect(env.authMode).toBe('bridge');
                    }
                    expect(evaluatedPayloads[0].bridgeToken).not.toBe(evaluatedPayloads[1].bridgeToken);
                } finally {
                    await mgr.dispose();
                }
            });

            it('CC-29: WindowOverlayHandleTable prevents 8-hex UUID collisions, rejects superseded handleGen with 409 StaleMemberHandle even while retained, and /api/overlay/action returns HTTP 409', async () => {
                // 1. All 7 canonical v2 tabs + about + aliases accepted by ALLOWED_OVERLAY_TARGET_TABS
                for (const v2Tab of ['overview', 'requests', 'sessions', 'context', 'usage', 'quotas', 'settings', 'about']) {
                    expect(ALLOWED_OVERLAY_TARGET_TABS.has(v2Tab as any)).toBe(true);
                    expect(parseOverlayTargetTab(v2Tab)).toBe(v2Tab);
                }

                // 2. Two workers sharing identical 8-hex prefix never collide; superseded handleGen -> 409 StaleMemberHandle
                const table = createWindowOverlayHandleTable({ maxRetainedGenerations: 4 });
                table.registerPanelWindowBinding('cdp-target-A', 'win-1');
                table.registerPanelWindowBinding('cdp-target-B', 'win-2');

                const rootId = 'root-cascade-0001';
                const uuid1 = 'deadbeef-1111-4000-8000-000000000001';
                const uuid2 = 'deadbeef-2222-4000-8000-000000000002';
                const gen1 = mintWindowWorkerHandles(table, 'win-1', rootId, [uuid1, uuid2]);
                expect(gen1.handleGen).toBe(1);
                expect(gen1.handleByMemberId.get(uuid1)).toBe('w0');
                expect(gen1.handleByMemberId.get(uuid2)).toBe('w1');

                expect(resolveActiveWorkerHandle(table, {
                    cdpTargetId: 'cdp-target-A',
                    memberHandle: 'w0',
                    handleGen: 1,
                })).toEqual({
                    ok: true,
                    windowId: 'win-1',
                    rootCascadeId: rootId,
                    memberId: uuid1,
                    memberHandle: 'w0',
                    handleGen: 1,
                });
                expect(resolveActiveWorkerHandle(table, {
                    cdpTargetId: 'cdp-target-A',
                    memberHandle: 'w1',
                    handleGen: 1,
                })).toEqual({
                    ok: true,
                    windowId: 'win-1',
                    rootCascadeId: rootId,
                    memberId: uuid2,
                    memberHandle: 'w1',
                    handleGen: 1,
                });

                // Cross-window cdpTargetId MUST fail closed with 409 StaleMemberHandle
                expect(resolveActiveWorkerHandle(table, {
                    cdpTargetId: 'cdp-target-B',
                    memberHandle: 'w0',
                    handleGen: 1,
                })).toMatchObject({ ok: false, statusCode: 409, code: 'StaleMemberHandle' });

                // Re-minting advances activeHandleGen to 2 while gen 1 is STILL retained in retainedGenerations;
                // delayed click carrying handleGen: 1 MUST return 409 StaleMemberHandle!
                const gen2 = mintWindowWorkerHandles(table, 'win-1', rootId, [uuid2]);
                expect(gen2.handleGen).toBe(2);
                expect(table.hasRetainedGeneration('win-1', 1)).toBe(true);
                expect(resolveActiveWorkerHandle(table, {
                    cdpTargetId: 'cdp-target-A',
                    memberHandle: 'w0',
                    handleGen: 1,
                })).toMatchObject({ ok: false, statusCode: 409, code: 'StaleMemberHandle' });
                expect(resolveActiveWorkerHandle(table, {
                    cdpTargetId: 'cdp-target-A',
                    memberHandle: 'w0',
                    handleGen: 2,
                })).toEqual({
                    ok: true,
                    windowId: 'win-1',
                    rootCascadeId: rootId,
                    memberId: uuid2,
                    memberHandle: 'w0',
                    handleGen: 2,
                });

                // Revoking target binding immediately invalidates resolution -> 409
                table.revokePanelWindowBinding('cdp-target-A');
                expect(resolveActiveWorkerHandle(table, {
                    cdpTargetId: 'cdp-target-A',
                    memberHandle: 'w0',
                    handleGen: 2,
                })).toMatchObject({ ok: false, statusCode: 409, code: 'StaleMemberHandle' });

                // 3. HTTP /api/overlay/action forwards { memberHandle, handleGen, targetId } and responds HTTP 409 on StaleMemberHandle
                table.registerPanelWindowBinding('cdp-target-live', 'win-1');
                const origin = 'https://127.0.0.1:62409';
                const bridge = await createOverlayActionBridge({
                    allowedOrigin: origin,
                    onAction: (action) => {
                        const ext = action as CdpOverlayBridgeAction & { memberHandle?: string; handleGen?: number };
                        if (ext.memberHandle && typeof ext.handleGen === 'number') {
                            const res = resolveActiveWorkerHandle(table, {
                                cdpTargetId: action.targetId,
                                memberHandle: ext.memberHandle,
                                handleGen: ext.handleGen,
                            });
                            if (!res.ok) {
                                throw createStaleMemberHandleError(res.error);
                            }
                        }
                    },
                });
                const targetGrantToken = crypto.randomBytes(32).toString('hex');
                bridge.registerTargetGrant?.({
                    targetId: 'cdp-target-live',
                    token: targetGrantToken,
                    allowedOrigin: origin,
                    allowedCommands: new Set(['openPanel', 'refresh', 'togglePause', 'focusConversation']),
                    issuedAt: Date.now(),
                    targetUrl: `${origin}/`,
                });
                try {
                    const postAction = (body: Record<string, unknown>): Promise<{ status: number; json: Record<string, unknown> }> =>
                        new Promise((resolve, reject) => {
                            const raw = JSON.stringify(body);
                            const u = new URL(`${bridge.url}/api/overlay/action`);
                            const req = http.request({
                                hostname: u.hostname,
                                port: Number(u.port),
                                path: u.pathname,
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'Content-Length': Buffer.byteLength(raw),
                                    Origin: origin,
                                    'X-Monitor-Token': targetGrantToken,
                                },
                            }, (res) => {
                                let text = '';
                                res.setEncoding('utf8');
                                res.on('data', chunk => { text += chunk; });
                                res.on('end', () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(text) }));
                            });
                            req.on('error', reject);
                            req.end(raw);
                        });

                    const staleRes = await postAction({
                        command: 'openPanel',
                        source: 'topbar',
                        targetTab: 'context',
                        memberHandle: 'w0',
                        handleGen: 1,
                    });
                    expect(staleRes.status).toBe(409);
                    expect(staleRes.json).toMatchObject({ ok: false, code: 'StaleMemberHandle' });

                    const freshRes = await postAction({
                        command: 'openPanel',
                        source: 'topbar',
                        targetTab: 'context',
                        memberHandle: 'w0',
                        handleGen: 2,
                    });
                    expect(freshRes.status).toBe(200);
                    expect(freshRes.json).toMatchObject({ ok: true, command: 'openPanel' });
                } finally {
                    await bridge.close();
                }
            });

            it('CC-42, XP-12 & TOS-05: Surface A1 (5-tab Popover, 词元/秒, 409 notice) & Surface A2 (26/28/30/32px >=9px Ring, 99+, <defs><pattern>, Handoff CTA) render with zero innerHTML', async () => {
                // 1. CSS contract verification (8-state SANROKstudio + 4 presets >= 9px + Linux CJK font stack + zero transform scale)
                const sharedCss = getSharedOverlayThemeCss();
                const composerCss = getComposerOverlayCss();
                const topBarCss = getTopBarOverlayCss();
                expect(sharedCss).toContain(LINUX_SAFE_CJK_FONT_STACK);
                expect(sharedCss).toContain(':host([data-acm-theme="paper"])');
                expect(sharedCss).toContain(':host([data-acm-theme="ink"])');
                expect(sharedCss).toContain(':host([data-acm-theme="hc-dark"])');
                expect(sharedCss).toContain(':host([data-acm-theme="hc-light"])');
                expect(sharedCss).toContain(':host([data-a11y-pattern="true"])');
                expect(sharedCss).toContain(':host([data-polarity-switching="1"])');
                expect(sharedCss).toMatch(/:host\(\[data-font-size="compact"\]\)[\s\S]*?--acm-ring-size:\s*26px;[\s\S]*?--acm-ring-pct-fs:\s*9px;/);
                expect(sharedCss).toMatch(/:host\(\[data-font-size="normal"\]\)[\s\S]*?--acm-ring-size:\s*28px;[\s\S]*?--acm-ring-pct-fs:\s*9\.5px;/);
                expect(sharedCss).toMatch(/:host\(\[data-font-size="large"\]\)[\s\S]*?--acm-ring-size:\s*30px;[\s\S]*?--acm-ring-pct-fs:\s*10px;/);
                expect(sharedCss).toMatch(/:host\(\[data-font-size="xlarge"\]\)[\s\S]*?--acm-ring-size:\s*32px;[\s\S]*?--acm-ring-pct-fs:\s*10\.5px;/);
                expect(sharedCss).toMatch(/\.acm-swarm-list\s*\{[^}]*max-height:\s*148px;[^}]*overflow-y:\s*auto;/);
                expect(composerCss).toContain('width: min(356px, calc(100vw - 20px))');
                expect(composerCss).toContain('overflow: visible');
                expect(composerCss).not.toContain('crispEdges');
                expect(composerCss).not.toMatch(/transform:\s*scale\(/);
                expect(topBarCss).toContain('grid-template-columns: repeat(5, minmax(0, 1fr))');

                // 2. Fresh v2 client bundle TOS-05 check + live DOM execution
                const freshBootstrap = compileFreshOverlayClientBootstrap();
                for (const forbidden of [
                    /\binnerHTML\b/,
                    /\bouterHTML\b/,
                    /\binsertAdjacentHTML\b/,
                    /\bdocument\.write\b/,
                    /\bdocument\.cookie\b/,
                    /\blocalStorage\b/,
                    /\bsessionStorage\b/,
                    /\bindexedDB\b/,
                    /\beval\s*\(/,
                    /\bnew\s+Function\b/,
                ]) {
                    expect(freshBootstrap).not.toMatch(forbidden);
                }

                const dom = createFakeDomContext({ innerWidth: 1440 });
                const fetchCalls: Array<{ url: string; init: Record<string, unknown> }> = [];
                let nextFetchStatus = 200;
                let nextFetchJson: Record<string, unknown> = { ok: true };
                (dom.ctx as Record<string, unknown>).fetch = async (url: string, init: Record<string, unknown>) => {
                    fetchCalls.push({ url, init });
                    return {
                        ok: nextFetchStatus >= 200 && nextFetchStatus < 300,
                        status: nextFetchStatus,
                        json: async () => nextFetchJson,
                    };
                };

                const boot = vm.runInContext(freshBootstrap, dom.ctx) as { installed: boolean };
                expect(boot.installed).toBe(true);

                const v2Payload = {
                    ...makeSamplePayload({
                        language: 'zh',
                        contextPct: 104,
                        primaryPct: 104,
                        primaryPctText: '104%',
                        outputSpeedTps: 88.6,
                        todayCostFormatted: '$6.40',
                        estCostFormatted: '$1.85',
                        bridgeUrl: 'http://127.0.0.1:54321',
                        bridgeToken: 'f'.repeat(64),
                    }),
                    composerRingSize: 'xlarge',
                    v2: {
                        handleGen: 7,
                        topBarDensity: 'detailed',
                        topBarCostScope: 'today',
                        effectiveTheme: 'paper',
                        a11yPatternOverlay: true,
                        copyRegister: 'plain',
                        contextWarnPct: 65,
                        contextCriticalPct: 85,
                        cacheState: {
                            providerModel: 'gemini_implicit_lru',
                            band: 'high',
                            lastHitPct: 95,
                            idleSec: 8,
                            remSec: 292,
                        },
                        contextMini: {
                            basis: 'compaction',
                            headroomTurns: 3,
                            longCtx200kRefPct: 39,
                            billingTierPct: 39,
                            compactionPct: 80,
                            partsPct: [30, 10, 8, 22, 10, 12, 8, 0],
                            top3: [
                                { label: '对话历史', slot: 1, tokK: 150 },
                                { label: '工具返回结果', slot: 4, tokK: 110 },
                            ],
                        },
                        quotaPace: {
                            dir: 'remaining',
                            primaryPct: 70,
                            usedPct: 30,
                            elapsedPct: 50,
                            paceDeltaPct: -20,
                            win: '5h',
                            resetText: '2h 30m',
                        },
                        recentCallsSparkline: [
                            [320, 82.5, 190, 0],
                            [410, 88.6, 241, 1],
                        ],
                        lastWaterfallMs: [20, 310, 180, 920, 60],
                        swarmWorkers: [
                            { memberHandle: 'w1', name: 'cdp-surfaces', modelShort: 'Carbon', state: 'working', ctxPct: 54 },
                        ],
                        omittedWorkerCount: 1,
                        handoffBriefText: '# Handoff Brief v2\n- Ready',
                    },
                };

                const applyRes = vm.runInContext(
                    `window[${safeJsonForScript(CDP_RUNTIME_GLOBAL_KEY)}].applyState(${safeJsonForScript(v2Payload)}, { appComposerRingEnabled: true, appTopBarEnabled: true })`,
                    dom.ctx,
                ) as { ok: boolean; composerMounted: boolean; topBarMounted: boolean };
                expect(applyRes.ok).toBe(true);
                expect(applyRes.composerMounted).toBe(true);
                expect(applyRes.topBarMounted).toBe(true);

                const compHost = dom.doc.getElementById(CDP_COMPOSER_HOST_ID)!;
                const topHost = dom.doc.getElementById(CDP_TOPBAR_HOST_ID)!;
                expect(compHost.getAttribute('data-font-size')).toBe('xlarge');
                expect(compHost.getAttribute('data-acm-theme')).toBe('paper');
                expect(compHost.getAttribute('data-a11y-pattern')).toBe('true');

                // Surface A2: viewBox 0 0 32 32, 7 inner ring segments, outer <65% calm Graphite quota arc + .q-elapsed, "99+" center, per-SVG <defs><pattern>, >=85% Handoff CTA
                const compSr = compHost.shadowRoot!;
                const ringSvg = compSr.querySelector('.acm-ring-svg')!;
                expect(ringSvg.getAttribute('viewBox')).toBe('0 0 32 32');
                expect(ringSvg.querySelectorAll('pattern').length).toBe(12);
                expect(ringSvg.querySelectorAll('linearGradient').length).toBe(0);
                expect(compSr.querySelectorAll('.acm-ring-seg').length).toBe(7);
                const outerQuotaArc = compSr.querySelector('.acm-ring-quota-arc')!;
                expect(outerQuotaArc.classList.contains('is-warn')).toBe(false);
                expect(outerQuotaArc.classList.contains('is-danger')).toBe(false);
                expect(compSr.querySelector('.q-elapsed')!.style.display).toBe('');
                expect(compSr.querySelector('.acm-ring-pct')!.textContent).toBe('99+');
                expect(compSr.querySelector('[data-handoff-cta="true"]')!.style.display).toBe('flex');
                expect(compSr.querySelector('.acm-minibar-svg')!.querySelectorAll('pattern').length).toBe(12);

                // Surface A1: 4 permanent [data-view] pills, plain register '词元/秒', empirical cache dot, Today cost scope, and 5-tab Popover ('quota'|'context'|'speed'|'cost'|'team')
                const topSr = topHost.shadowRoot!;
                expect(topSr.querySelectorAll('[data-view]').length).toBe(4);
                expect(topSr.querySelector('[data-view="speed"]')!.collectText()).toContain('88.6 词元/秒');
                expect(topSr.querySelector('[data-view="speed"]')!.collectText()).not.toContain('字/秒');
                expect(topSr.querySelector('[data-view="total"]')!.collectText()).toContain('$6.40');
                expect(topSr.querySelector('.acm-cache-dot')!.getAttribute('data-cache-band')).toBe('high');
                expect(topSr.querySelectorAll('.acm-qp-tab').length).toBe(5);
                expect(topSr.querySelector('[data-tab-view="cost"]')).toBeTruthy();
                expect(topSr.querySelector('[data-tab-view="team"]')).toBeTruthy();

                // Speed tab renders 10-call sparklines + 5-stage waterfall
                topSr.querySelector('[data-view="speed"]')!.click();
                expect(topSr.querySelectorAll('.acm-sparkline-svg').length).toBe(2);
                expect(topSr.querySelector('.acm-waterfall-svg')).toBeTruthy();

                // Team tab worker click posts { memberHandle: 'w1', handleGen: 7 } and displays non-destructive notice on 409 StaleMemberHandle
                topSr.querySelector('[data-tab-view="team"]')!.click();
                const workerRow = topSr.querySelector('[data-member-handle="w1"]')!;
                expect(workerRow).toBeTruthy();
                nextFetchStatus = 409;
                nextFetchJson = { ok: false, code: 'StaleMemberHandle', error: 'handleGen 7 superseded by 8' };
                fetchCalls.length = 0;
                workerRow.click();
                await new Promise(resolve => setTimeout(resolve, 10));
                expect(fetchCalls).toHaveLength(1);
                expect(JSON.parse(String(fetchCalls[0].init.body))).toEqual({
                    command: 'openPanel',
                    source: 'topbar',
                    targetTab: 'context',
                    memberHandle: 'w1',
                    handleGen: 7,
                });
                const staleNotice = topSr.querySelector('[data-stale-handle-notice="true"]')!;
                expect(staleNotice).toBeTruthy();
                expect(staleNotice.style.display).toBe('block');
                expect(topSr.querySelector('.acm-quota-popover')!.classList.contains('is-open')).toBe(true);

                // Client fail-closed rejection on partial credentials vs clean acceptance of valid compactFallback: true
                const badPartialRes = vm.runInContext(
                    `window[${safeJsonForScript(CDP_RUNTIME_GLOBAL_KEY)}].applyState({ compactFallback: true, effectiveTheme: 'dark', a11yPatternOverlay: false, privacyMasked: false, contextPct: 40, contextSeverity: 'normal', quotaPrimaryPct: 70, quotaUsedPct: 30, quotaDir: 'remaining', activeWorkerCount: 0, authMode: 'bridge', bridgeUrl: 'http://127.0.0.1:54321' }, { appComposerRingEnabled: true, appTopBarEnabled: true })`,
                    dom.ctx,
                ) as { ok: boolean; rejectedReason?: string };
                expect(badPartialRes.ok).toBe(false);
                expect(badPartialRes.rejectedReason).toBe('invalid_compact_fallback');

                const validCompactInert = serializeBoundedOverlayEnvelope({
                    language: 'zh',
                    modelName: 'Huge-'.repeat(400),
                    contextPct: 42,
                    sessionQuota5hPct: 75,
                });
                const okCompactRes = vm.runInContext(
                    `window[${safeJsonForScript(CDP_RUNTIME_GLOBAL_KEY)}].applyState(${safeJsonForScript(validCompactInert)}, { appComposerRingEnabled: true, appTopBarEnabled: true })`,
                    dom.ctx,
                ) as { ok: boolean; compactFallback?: boolean };
                expect(okCompactRes).toMatchObject({ ok: true, compactFallback: true });
                expect(compSr.querySelector('.acm-ring-pct')!.textContent).toBe('42');
            });
        });
    });
});

describe('[w1b-cdp-trust]', () => {
    function makePayload(overrides: Partial<CdpOverlayPayload> = {}): CdpOverlayPayload {
        return {
            updatedAt: '2026-11-27T18:00:00.000Z',
            language: 'en',
            cascadeId: 'conv-cdp-001',
            selectionRevision: 1,
            dataRevision: 1,
            modelName: 'Gemini 3.1 Pro (High)',
            contextUsedTokens: 64_000,
            contextEffectiveLimit: 256_000,
            contextPct: 25,
            outputSpeedTps: 60,
            avgOutputSpeedTps: 55,
            isShortSample: false,
            ttftMs: 420,
            recentCacheHitPct: 80,
            avgCacheHitPct: 75,
            turnCacheState: 'warm',
            estCostUsd: 0.12,
            estCostFormatted: '$0.12',
            inputTokens: 40_000,
            outputTokens: 2_000,
            cacheReadTokens: 20_000,
            totalTokens: 62_000,
            cumulativeRecordedTokens: 62_000,
            tightestQuotaPct: 70,
            quotaPools: [],
            ...overrides,
        };
    }


    function httpPostJson(
        urlStr: string,
        headers: Record<string, string>,
        body: Record<string, unknown>,
    ): Promise<{ status: number; json: any }> {
        return new Promise((resolve, reject) => {
            const u = new URL(urlStr);
            const payload = JSON.stringify(body);
            const req = http.request({
                hostname: u.hostname,
                port: u.port,
                path: u.pathname,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': String(Buffer.byteLength(payload)),
                    ...headers,
                },
            }, (res) => {
                const chunks: Buffer[] = [];
                res.on('data', c => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
                res.on('end', () => {
                    resolve({
                        status: res.statusCode || 0,
                        json: JSON.parse(Buffer.concat(chunks).toString('utf8')),
                    });
                });
            });
            req.on('error', reject);
            req.write(payload);
            req.end();
        });
    }


    describe('Wave 1B Multi-Window CDP Trust Boundary & PERF-02', () => {
        const tmpDirs: string[] = [];
        const providers: SidecarRuntimeProvider[] = [];

        afterEach(async () => {
            vi.restoreAllMocks();
            while (providers.length > 0) {
                await providers.pop()!.dispose();
            }
            while (tmpDirs.length > 0) {
                fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
            }
        });

        it('aligns conversationId regex with sidecar-runtime (accepts non-UUID safe IDs, rejects unsafe/too-short strings)', () => {
            expect(parseOverlayConversationId('conv_alpha-01')).toBe('conv_alpha-01');
            expect(parseOverlayConversationId('12345678-1234-1234-1234-1234567890ab')).toBe('12345678-1234-1234-1234-1234567890ab');
            expect(parseOverlayConversationId(null)).toBeNull();
            expect(parseOverlayConversationId('abc')).toBeUndefined();
            expect(parseOverlayConversationId('../etc/passwd')).toBeUndefined();
            expect(parseOverlayConversationId('conv<script>')).toBeUndefined();
        });

        it('requires POSITIVE Antigravity/Jetski Hub identification (never score-selects unidentified loopback pages)', () => {
            const unidentifiedLocalApp: CdpTargetInfo = {
                id: 'page-local-docs',
                type: 'page',
                title: 'My Local Vite Docs',
                url: 'http://127.0.0.1:5173/guide',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/page-local-docs',
            };
            const unidentifiedHttpsLocal: CdpTargetInfo = {
                id: 'page-local-https',
                type: 'page',
                title: 'Admin Dashboard',
                url: 'https://127.0.0.1:8443/',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/page-local-https',
            };
            expect(selectAntigravityHubTarget([unidentifiedLocalApp, unidentifiedHttpsLocal])).toBeNull();
            expect(selectAntigravityHubTargets([unidentifiedLocalApp, unidentifiedHttpsLocal])).toEqual([]);

            const hub1: CdpTargetInfo = {
                id: 'hub-1',
                type: 'page',
                title: 'Antigravity',
                url: 'https://127.0.0.1:62501/',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-1',
            };
            const hub2: CdpTargetInfo = {
                id: 'hub-2',
                type: 'page',
                title: 'Jetski Web',
                url: 'https://127.0.0.1:62502/',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-2',
            };
            const selected = selectAntigravityHubTargets([unidentifiedLocalApp, hub1, hub2]);
            expect(selected.map(t => t.id)).toEqual(['hub-1', 'hub-2']);
        });

        it('validates /json/version browser-session ownership and prefers explicit --remote-debugging-port=N over stale DevToolsActivePort', async () => {
            expect(isAuthorizedCdpBrowserSession({
                Browser: 'Antigravity/2.0 Electron/33.0 Chrome/130.0',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/browser/abc-123',
            }, '/devtools/browser/abc-123')).toBe(true);

            // Wrong browser or mismatched wsPath -> rejected
            expect(isAuthorizedCdpBrowserSession({
                Browser: 'UnknownBrowser/1.0',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/browser/abc-123',
            }, '/devtools/browser/abc-123')).toBe(false);
            expect(isAuthorizedCdpBrowserSession({
                Browser: 'Electron/33.0',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/browser/different-session',
            }, '/devtools/browser/abc-123')).toBe(false);

            const fetchedPorts: number[] = [];
            const mgr = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: false,
                // Stale DevToolsActivePort points to 9222, but live host has explicit --remote-debugging-port=9333!
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/stale', filePath: '/tmp/DevToolsActivePort' }),
                inspectHostProcess: async () => ({
                    found: true,
                    pid: 5000,
                    hasRemoteDebuggingFlag: true,
                    explicitPort: 9333,
                }),
                fetchVersion: async (port) => ({
                    Browser: 'Antigravity/2.0 Electron/33.0',
                    webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/browser/live`,
                }),
                fetchTargets: async (port) => {
                    fetchedPorts.push(port);
                    return [{
                        id: 'hub-live',
                        type: 'page',
                        title: 'Antigravity',
                        url: 'https://127.0.0.1:62501/',
                        webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/hub-live`,
                    }];
                },
                connectClient: async () => ({
                    isOpen: true,
                    send: async () => ({}),
                    evaluate: async () => ({ ok: true, origin: 'https://127.0.0.1:62501', href: 'https://127.0.0.1:62501/' }),
                    close: async () => {},
                }),
            });

            const st = await mgr.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
            expect(st.state).toBe('connected');
            expect(st.discoveredPort).toBe(9333);
            expect(fetchedPorts).toEqual([9333]);
            await mgr.dispose();
        });

        it('fails closed when DevToolsActivePort provides wsPath and /json/version returns null or throws', async () => {
            const targetsNullSpy = vi.fn().mockResolvedValue([{
                id: 'hub-1',
                type: 'page',
                title: 'Antigravity',
                url: 'https://127.0.0.1:62501/',
                webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/hub-1',
            }]);
            const mgrNull = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: false,
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/expected-ws', filePath: '/tmp/DevToolsActivePort' }),
                inspectHostProcess: async () => ({ found: true, pid: 5001, hasRemoteDebuggingFlag: true }),
                fetchVersion: async () => null,
                fetchTargets: targetsNullSpy,
            });
            const stNull = await mgrNull.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
            expect(stNull.state).toBe('cdp_unavailable');
            expect(stNull.diagnosticCode).toBe('no_hub_target');
            expect(targetsNullSpy).not.toHaveBeenCalled();
            expect(mgrNull.getActiveGrants()).toHaveLength(0);
            await mgrNull.dispose();

            const targetsThrowSpy = vi.fn().mockResolvedValue([]);
            const mgrThrow = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: false,
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/expected-ws', filePath: '/tmp/DevToolsActivePort' }),
                inspectHostProcess: async () => ({ found: true, pid: 5002, hasRemoteDebuggingFlag: true }),
                fetchVersion: async () => { throw new Error('ECONNREFUSED /json/version'); },
                fetchTargets: targetsThrowSpy,
            });
            const stThrow = await mgrThrow.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
            expect(stThrow.state).toBe('cdp_unavailable');
            expect(stThrow.diagnosticCode).toBe('no_hub_target');
            expect(targetsThrowSpy).not.toHaveBeenCalled();
            expect(mgrThrow.getActiveGrants()).toHaveLength(0);
            await mgrThrow.dispose();
        });

        it('performs ZERO OS process probing when CDP overlays are disabled and uses async low-frequency cached probe on Windows', async () => {
            const inspectSpy = vi.fn().mockResolvedValue({ found: true, hasRemoteDebuggingFlag: false });
            const launcherSpy = vi.fn();
            const mgr = createCdpAmbientOverlayManager({
                platform: 'win32',
                enableActionBridge: false,
                inspectHostProcess: inspectSpy,
                inspectLauncher: launcherSpy,
            });
            expect(mgr.getStatus().state).toBe('disabled');
            await mgr.setToggles({ appComposerRingEnabled: false, appTopBarEnabled: false });
            await mgr.updatePayload(makePayload());
            expect(inspectSpy).not.toHaveBeenCalled();
            expect(launcherSpy).not.toHaveBeenCalled();
            await mgr.dispose();

            // Windows async CIM probe + manager low-frequency 30s TTL cache
            const execFileAsyncSpy = vi.fn().mockImplementation(async () => ({
                stdout: JSON.stringify([
                    { ProcessId: 100, ParentProcessId: 50, Name: 'node.exe', CommandLine: 'node.exe main.mjs' },
                    { ProcessId: 50, ParentProcessId: 10, Name: 'Antigravity.exe', CommandLine: '"C:\\Antigravity\\Antigravity.exe" --remote-debugging-port=9444' },
                ]),
                stderr: '',
            }));

            const r1 = await inspectAntigravityHostProcessAsync({
                platform: 'win32',
                startPid: 100,
                execFileAsync: execFileAsyncSpy,
            });
            expect(r1).toMatchObject({ found: true, pid: 50, hasRemoteDebuggingFlag: true, explicitPort: 9444 });
            expect(execFileAsyncSpy).toHaveBeenCalledTimes(1);

            // Verify low-frequency 30s TTL caching inside createCdpAmbientOverlayManager
            let nowMs = 1_000_000;
            const winProbeSpy = vi.fn().mockResolvedValue({ found: true, pid: 50, hasRemoteDebuggingFlag: false });
            const mgrWin = createCdpAmbientOverlayManager({
                platform: 'win32',
                enableActionBridge: false,
                reconnectBackoffMs: 1_000,
                now: () => nowMs,
                inspectHostProcess: winProbeSpy,
            });
            await mgrWin.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: false });
            expect(winProbeSpy).toHaveBeenCalledTimes(1);

            // 5s later (past reconnectBackoffMs, inside 30s host probe TTL) -> uses cached host probe!
            nowMs += 5_000;
            await mgrWin.updatePayload(makePayload());
            expect(winProbeSpy).toHaveBeenCalledTimes(1);

            // 30s later -> TTL expired, re-probes host process asynchronously
            nowMs += 30_000;
            await mgrWin.updatePayload(makePayload());
            expect(winProbeSpy).toHaveBeenCalledTimes(2);
            await mgrWin.dispose();
        });

        it('issues per-target Origin-bound credentials across multiple Hub windows and revokes immediately on navigation, reload, detach, close, and disable', async () => {
            const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cdp-multi-'));
            tmpDirs.push(tmp);

            type FakeClientCtrl = {
                client: CdpClientLike;
                injectedTokens: string[];
                sentMethods: string[];
                triggerEvent: (method: string, params?: Record<string, unknown>) => void;
                triggerClose: () => void;
                setOpen: (v: boolean) => void;
            };

            const clientsByWs = new Map<string, FakeClientCtrl>();
            const makeFakeClient = (wsUrl: string, origin: string): FakeClientCtrl => {
                let open = true;
                const closeListeners = new Set<() => void>();
                const eventListeners = new Set<(m: string, p?: Record<string, unknown>) => void>();
                const injectedTokens: string[] = [];
                const sentMethods: string[] = [];
                const client: CdpClientLike = {
                    get isOpen() { return open; },
                    send: async (method: string) => {
                        sentMethods.push(method);
                        return {};
                    },
                    evaluate: async (expr: string) => {
                        const m = /"bridgeToken":"([a-f0-9]{64})"/.exec(expr);
                        if (m) { injectedTokens.push(m[1]); }
                        return { ok: true, origin, href: `${origin}/` };
                    },
                    close: async () => {
                        if (!open) { return; }
                        open = false;
                        for (const fn of closeListeners) { fn(); }
                    },
                    onClose: (fn) => {
                        closeListeners.add(fn);
                        return () => { closeListeners.delete(fn); };
                    },
                    onEvent: (fn) => {
                        eventListeners.add(fn);
                        return () => { eventListeners.delete(fn); };
                    },
                };
                const ctrl: FakeClientCtrl = {
                    client,
                    injectedTokens,
                    sentMethods,
                    triggerEvent: (m, p) => { for (const fn of eventListeners) { fn(m, p); } },
                    triggerClose: () => {
                        open = false;
                        for (const fn of closeListeners) { fn(); }
                    },
                    setOpen: (v) => { open = v; },
                };
                clientsByWs.set(wsUrl, ctrl);
                return ctrl;
            };

            const ws1 = 'ws://127.0.0.1:9222/devtools/page/hub-win-1';
            const ws2 = 'ws://127.0.0.1:9222/devtools/page/hub-win-2';
            const origin1 = 'https://127.0.0.1:62501';
            const origin2 = 'https://127.0.0.1:62502';
            let bridgeUrl = '';

            const manager = createCdpAmbientOverlayManager({
                platform: 'darwin',
                enableActionBridge: true,
                discoverActivePort: () => ({ port: 9222, wsPath: '/devtools/browser/live', filePath: '/tmp/DevToolsActivePort' }),
                inspectHostProcess: async () => ({ found: true, hasRemoteDebuggingFlag: true, explicitPort: 9222 }),
                fetchVersion: async () => ({ Browser: 'Antigravity/2.0 Electron/33.0', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/browser/live' }),
                fetchTargets: async () => [
                    { id: 'hub-win-1', type: 'page', title: 'Antigravity Window 1', url: `${origin1}/`, webSocketDebuggerUrl: ws1 },
                    { id: 'hub-win-2', type: 'page', title: 'Antigravity Window 2', url: `${origin2}/`, webSocketDebuggerUrl: ws2 },
                ],
                connectClient: async (wsUrl) => makeFakeClient(wsUrl, wsUrl === ws1 ? origin1 : origin2).client,
                createBridge: async (opts) => {
                    const handle = await createOverlayActionBridge(opts);
                    bridgeUrl = handle.url;
                    return handle;
                },
            });

            // Wire into SidecarRuntimeProvider to test provider.validateOverlayBridgeAuth delegation too
            const provider = createSidecarRuntimeProvider({
                statePath: path.join(tmp, 'state-v1.json'),
                autoStart: false,
                disableCliScan: true,
                enableAutoUpdateCheck: false,
                deps: {
                    createCdpOverlayManager: () => manager,
                },
            });
            providers.push(provider);

            await manager.setToggles({ appComposerRingEnabled: true, appTopBarEnabled: true });
            await manager.updatePayload(makePayload());

            const c1 = clientsByWs.get(ws1)!;
            const c2 = clientsByWs.get(ws2)!;
            expect(c1.sentMethods).toContain('Page.enable');
            expect(c2.sentMethods).toContain('Page.enable');
            expect(c1.injectedTokens.length).toBeGreaterThan(0);
            expect(c2.injectedTokens.length).toBeGreaterThan(0);

            const token1 = c1.injectedTokens.at(-1)!;
            const token2 = c2.injectedTokens.at(-1)!;
            // Distinct 256-bit per-target credentials
            expect(token1).not.toBe(token2);
            expect(manager.getActiveGrants()).toHaveLength(2);

            // Positive origin-bound auth passes for matching window
            expect(provider.validateOverlayBridgeAuth(token1, origin1)).toBe(true);
            expect(provider.validateOverlayBridgeAuth(token2, origin2)).toBe(true);
            // Omitted or invalid Origin MUST fail closed (never bypass Origin binding!)
            expect(manager.validateBridgeGrant(token1)).toBe(false);
            expect(manager.validateBridgeGrant(token1, '')).toBe(false);
            expect(provider.validateOverlayBridgeAuth(token1)).toBe(false);
            expect(provider.validateOverlayBridgeAuth(token1, undefined)).toBe(false);
            expect(provider.validateOverlayBridgeAuth(token1, 'https://evil.example.com')).toBe(false);
            // Cross-window token use MUST fail closed!
            expect(provider.validateOverlayBridgeAuth(token1, origin2)).toBe(false);
            expect(provider.validateOverlayBridgeAuth(token2, origin1)).toBe(false);

            const okWin1 = await httpPostJson(`${bridgeUrl}/api/overlay/action`, { Origin: origin1, 'X-Monitor-Token': token1 }, { command: 'openPanel' });
            expect(okWin1.status).toBe(200);
            const crossWin = await httpPostJson(`${bridgeUrl}/api/overlay/action`, { Origin: origin2, 'X-Monitor-Token': token1 }, { command: 'openPanel' });
            expect(crossWin.status).toBe(401);

            // Same-origin reload rotates window 1's grant -> old token1 revoked immediately!
            c1.triggerEvent('Page.frameNavigated', { frame: { url: `${origin1}/reloaded` } });
            expect(provider.validateOverlayBridgeAuth(token1, origin1)).toBe(false);
            const revokedReload = await httpPostJson(`${bridgeUrl}/api/overlay/action`, { Origin: origin1, 'X-Monitor-Token': token1 }, { command: 'openPanel' });
            expect(revokedReload.status).toBe(401);
            // Window 2 stays unaffected!
            expect(provider.validateOverlayBridgeAuth(token2, origin2)).toBe(true);

            // Cross-origin navigation on window 2 revokes token2 immediately and closes target!
            c2.triggerEvent('Page.frameNavigated', { frame: { url: 'https://evil.example.com/' } });
            expect(provider.validateOverlayBridgeAuth(token2, origin2)).toBe(false);
            const revokedNav = await httpPostJson(`${bridgeUrl}/api/overlay/action`, { Origin: origin2, 'X-Monitor-Token': token2 }, { command: 'openPanel' });
            expect([401, 403]).toContain(revokedNav.status);

            // Disable revokes all remaining grants
            await manager.setToggles({ appComposerRingEnabled: false, appTopBarEnabled: false });
            expect(manager.getActiveGrants()).toHaveLength(0);
        });
    });
});

/**
 * Codex Adversarial Review Remediation — Surfaces Regression Suite
 *
 * Covers every assigned P1 & P2 surface finding from board post #31:
 *  - #4  (P1): IDE Account Switch writes Account B's quota into Account B's series (never Account A's)
 *  - #5  (P1): SEC-04 privacy redaction across `calibrateIdeAgyUsage`, IDE Webview calibration replies,
 *              pre-populated `snap.quotaCapsByPool` before masking `AccountSnapshot.email`, and omitting
 *              raw `lastQuotaCapEstimator` from masked panel state
 *  - #11 (P1): `agy usage` `(launchAccount, lsGeneration)` race guard + `unverified_cli` end-to-end scope
 *              + Pin/Unpin baseline scope parity + separate unverified CLI quota summary
 *  - #12 (P2): Sidecar `computeDataSignature` idle 5s poll stability (`304` / `unchanged: true`, zero `dataRevision` thrash)
 *  - #14 (P2): Calendar JSON & Markdown exports include `quotaPoolCaps` (including `selectedDates` paths)
 *  - #18 (P2): Settings backup allowlist (`showQuotaValue`, `statusBarShowQuotaValue`) + `cfg.inspect`
 *              honoring explicit `statusBar.showQuotaValue = false`
 *  - #19 (P2): CDP Overlay `quotaPill` & `agy-statusline` bind `$` strictly to the same pool & window (`5h` vs `7d`)
 *  - #20 (P2): IDE StatusBar tooltip enforces `<= 20` total Markdown lines (counting `---` dividers & blank lines)
 *              across `compact`, `auto`, and `full` densities and `'en' | 'zh' | 'both'`
 *  - #21 (P2): Out-of-range `settledAtMs` (`1e20`, `Infinity`, `NaN`) never throws `RangeError`
 *  - #22 (P2): App Sidecar inactive account selection never mixes active live `configs`/`quotaSummary` +
 *              IDE Webview explicit `pinQuotaCapBaselineResult` rollback on failed pin
 *  - #23 (P2): Epoch-0 / pre-2000 timestamps rejected as `'—'`/`null`, single-escaped invalid ISO in rich
 *              tooltips, non-duplicated `'both'` bilingual rich-tip slots, and `配额` glossary compliance
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

import { buildAccountStatusPanel, type AccountSnapshot } from '../src/activity-panel';
import {
    CDP_COMPOSER_HOST_ID,
    CDP_RUNTIME_GLOBAL_KEY,
    CDP_TOPBAR_HOST_ID,
    getComposerOverlayCss,
    getTopBarOverlayCss,
} from '../src/app/cdp-overlay-assets';
import { createSidecarRuntimeProvider, type SidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { createSidecarHandler } from '../src/app/sidecar-server';
import {
    buildSettingsBackupJson,
    parseAndValidateSettingsBackup,
    PORTABLE_SETTINGS_ALLOWLIST,
    projectionWindowId,
} from '../src/app/sidecar-types';
import * as backendConnection from '../src/backend-connection';
import { formatStatusLine, type AgyStatusLinePayload } from '../src/cli/agy-statusline-entry';
import { mountCdpOverlayRuntime } from '../src/client/browser/cdp-overlay-main';
import type {
    CdpOverlayGlobalHandle,
    CdpOverlayRuntimePayload,
} from '../src/client/browser/cdp-overlay-types';
import { mountWebviewClient } from '../src/client/browser/webview-main';
import {
    createAgyUsageCliRunner,
    UNVERIFIED_CLI_ACCOUNT_KEY,
    type AgyUsageCliRunner,
    type AgyUsageRunOptions,
    type AgyUsageRunResult,
} from '../src/core/agy-usage-cli';
import {
    QUOTA_CAP_DISCLAIMER_EN,
    QUOTA_CAP_DISCLAIMER_ZH,
    QuotaCapEstimator,
    type QuotaCapPersistedState,
} from '../src/core/quota-cap-estimator';
import { DailyStore, type DailyStoreState } from '../src/daily-store';
import type { LSInfo } from '../src/discovery';
import { DurableState } from '../src/durable-state';
import { resetIdePanelHostBridge } from '../src/ide-panel-types';
import {
    activate,
    applyLiveModelStatus,
    calibrateIdeAgyUsage,
    deactivate,
    getIdeQuotaCapEstimator,
    getIdeQuotaCapSummary,
    invalidateLiveModelMetadata,
    pinIdeQuotaCapBaseline,
    resolveIdeEffectiveShowQuotaValue,
    resolveIdeQuotaCapAccountKey,
    setIdeAgyUsageRunnerForTesting,
    unpinIdeQuotaCapBaseline,
} from '../src/extension';
import type { GMCallEntry, GMConversationData, GMSummary } from '../src/gm/types';
import { setLanguage, setLanguageInMemory } from '../src/i18n';
import type { FullUserStatus, ModelConfig, UserQuotaSummary, UserStatusInfo } from '../src/models';
import { buildQuotaCapUiSummary, formatIsolatedAgyQuotaSummaryText, sanitizeQuotaSummaryForPrivacy } from '../src/monitor-overview';
import { StatusBarManager, TOOLTIP_MAX_CHARS, TOOLTIP_MAX_LINES } from '../src/statusbar';
import * as trackerModule from '../src/tracker';
import type { ContextUsage, TrajectorySummary } from '../src/tracker';
import { buildCalendarExportData } from '../src/webview-calendar-tab';
import { buildChatHistoryTabContent } from '../src/webview-chat-history-tab';
import { CANONICAL_MAIN_TABS } from '../src/webview-document';
import {
    formatDateTimeParts,
    formatFullDateMinute,
    formatFullDateTime,
    formatShortTime,
    formatTime,
} from '../src/webview-helpers';
import { showMonitorPanel, updateMonitorPanel } from '../src/webview-panel';
import { buildModelQuotaGrid } from '../src/webview-profile-tab';
import { getScript } from '../src/webview-script';

vi.mock(import('../src/rpc-client'), async importOriginal => ({
    ...await importOriginal(),
    rpcCall: vi.fn(async () => { throw new Error('No fixture RPC response'); }),
    rpcStreamFirstFrame: vi.fn(async () => { throw new Error('No fixture stream response'); }),
}));

// ─── Shared Fixtures & Helpers ───────────────────────────────────────────────

const REF_NOW = Date.parse('2026-12-04T06:00:00.000Z');
const RESET_5H = '2026-12-04T10:00:00.000Z';
const RESET_7D = '2026-12-10T06:00:00.000Z';

const fixturePanel = { verifiedPrincipalId: 'surface-user', sessionId: 'surface-session', boundWindowId: 'surface-window' };

async function requestFixtureRefresh(runtime: SidecarRuntimeProvider) {
    const handler = createSidecarHandler(runtime, { isSidecarEnv: true });
    const previous = runtime.getState().pollCount;
    const response = await handler.handleActionPayload({ command: 'refresh' }, { authScope: 'standalone', transport: 'http', subject: fixturePanel });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true, result: { refreshed: true } });
    expect(runtime.getState().pollCount).toBe(previous + 1);
}

function makeTempDir(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'acm-codex-surfaces-'));
}

function supplyPanelData(file: string, data: Record<string, unknown>) {
    const original = DurableState.prototype.globalBucket;
    return vi.spyOn(DurableState.prototype, 'globalBucket').mockImplementation(function (this: DurableState, ...args) {
        const bucket = original.apply(this, args);
        if (this.getFilePath() !== file) { return bucket; }
        return {
            get: <T>(key: string, fallback: T) => Object.hasOwn(data, key) ? structuredClone(data[key]) as T : bucket.get(key, fallback),
            update: async (key: string, value: unknown) => {
                if (Object.hasOwn(data, key)) { data[key] = structuredClone(value); }
                else { await bucket.update(key, value); }
            },
        };
    });
}

function makeVscodeContext(): vscode.ExtensionContext {
    (vscode.workspace as unknown as Record<string, unknown>).onDidChangeWorkspaceFolders = () => ({ dispose: () => {} });
    const gs = new Map<string, unknown>();
    const ws = new Map<string, unknown>();
    return {
        subscriptions: [],
        extensionPath: path.resolve(__dirname, '..'),
        extensionUri: vscode.Uri.file(path.resolve(__dirname, '..')),
        globalState: {
            get: <T>(k: string, d?: T) => (gs.has(k) ? gs.get(k) : d) as T,
            update: async (k: string, v: unknown) => { gs.set(k, v); },
            keys: () => [...gs.keys()],
        },
        workspaceState: {
            get: <T>(k: string, d?: T) => (ws.has(k) ? ws.get(k) : d) as T,
            update: async (k: string, v: unknown) => { ws.set(k, v); },
            keys: () => [...ws.keys()],
        },
    } as unknown as vscode.ExtensionContext;
}

function makeAgyUsageCliStdout(
    gemini5h: number,
    gemini7d = 0.90,
    premium5h?: number,
    premium7d?: number,
    email?: string,
): string {
    const groups: Array<Record<string, unknown>> = [
        {
            name: 'Gemini Models',
            buckets: [
                {
                    id: 'gemini-5h',
                    name: 'Five Hour Limit Remaining',
                    window: '5h',
                    remaining_fraction: gemini5h,
                    reset_time: gemini5h === 1 ? '1970-01-01T00:00:00Z' : RESET_5H,
                },
                {
                    id: 'gemini-weekly',
                    name: 'Weekly Limit Remaining',
                    window: 'weekly',
                    remaining_fraction: gemini7d,
                    reset_time: gemini7d === 1 ? '1970-01-01T00:00:00Z' : RESET_7D,
                },
            ],
        },
    ];
    if (premium5h !== undefined || premium7d !== undefined) {
        const p5 = premium5h ?? 0.90;
        const p7 = premium7d ?? 0.88;
        groups.push({
            name: 'Claude and GPT models',
            buckets: [
                {
                    id: '3p-5h',
                    name: 'Five Hour Limit Remaining',
                    window: '5h',
                    remaining_fraction: p5,
                    reset_time: p5 === 1 ? '1970-01-01T00:00:00Z' : RESET_5H,
                },
                {
                    id: '3p-7d',
                    name: 'Weekly Limit Remaining',
                    window: 'weekly',
                    remaining_fraction: p7,
                    reset_time: p7 === 1 ? '1970-01-01T00:00:00Z' : RESET_7D,
                },
            ],
        });
    }
    return JSON.stringify({
        status: 'SUCCESS',
        ...(email ? { email } : {}),
        command: {
            name: 'usage',
            data: { groups },
        },
    });
}

function makeSeededDailyStoreState(days: string[], accountEmail: string, surface: 'app' | 'ide'): DailyStoreState {
    const records: DailyStoreState['records'] = {};
    for (const day of days) {
        records[day] = {
            date: day,
            cycles: [{
                startTime: `${day}T08:00:00.000Z`,
                endTime: `${day}T13:00:00.000Z`,
                totalReasoning: 4,
                totalToolCalls: 8,
                totalErrors: 0,
                totalInputTokens: 10_000,
                totalOutputTokens: 2_000,
                estSteps: 12,
                modelNames: ['Gemini 4 Neon'],
                gmTotalCalls: 4,
                gmTotalCredits: 0,
                gmTotalTokens: 12_000,
                gmTotalAllTokens: 42_000,
                gmTotalCacheRead: 30_000,
                estimatedCost: 1.25,
                accountEmail,
                surface,
            }],
        };
    }
    return { version: 1, records };
}

function makeModelConfigs(geminiFrac = 0.85, premiumFrac = 0.90): ModelConfig[] {
    return [
        {
            model: 'MODEL_PLACEHOLDER_M535',
            modelId: 'gemini-4-neon',
            label: 'Gemini 4 Neon (XHigh)',
            supportsImages: true,
            allowedTiers: ['TEAMS_TIER_PRO'],
            quotaInfo: { remainingFraction: geminiFrac, resetTime: RESET_5H },
        },
        {
            model: 'MODEL_PLACEHOLDER_M401',
            modelId: 'claude-opus-5-5',
            label: 'Claude Opus 5.5 (Medium)',
            supportsImages: true,
            allowedTiers: ['TEAMS_TIER_PRO'],
            quotaInfo: { remainingFraction: premiumFrac, resetTime: RESET_5H },
        },
    ];
}

function makeQuotaSummary(gemini5h = 0.85, gemini7d = 0.92, premium5h = 0.90, premium7d = 0.88): UserQuotaSummary {
    return {
        groups: [
            {
                pool: 'gemini',
                displayName: 'Gemini Models',
                fiveHour: {
                    bucketId: 'gemini-5h',
                    window: '5h',
                    displayName: '5-Hour',
                    remainingFraction: gemini5h,
                    resetTime: RESET_5H,
                    resetAt: Date.parse(RESET_5H),
                },
                weekly: {
                    bucketId: 'gemini-7d',
                    window: 'weekly',
                    displayName: 'Weekly',
                    remainingFraction: gemini7d,
                    resetTime: RESET_7D,
                    resetAt: Date.parse(RESET_7D),
                },
                buckets: [],
            },
            {
                pool: 'premium',
                displayName: 'Claude and GPT models',
                fiveHour: {
                    bucketId: '3p-5h',
                    window: '5h',
                    displayName: '5-Hour',
                    remainingFraction: premium5h,
                    resetTime: RESET_5H,
                    resetAt: Date.parse(RESET_5H),
                },
                weekly: {
                    bucketId: '3p-7d',
                    window: 'weekly',
                    displayName: 'Weekly',
                    remainingFraction: premium7d,
                    resetTime: RESET_7D,
                    resetAt: Date.parse(RESET_7D),
                },
                buckets: [],
            },
        ],
    };
}

function seedCalibratedAccount(est: QuotaCapEstimator, account: string, pool: string, capUsd: number): void {
    const ep = Date.parse(RESET_5H);
    est.observe({
        account,
        pool,
        window: '5h',
        remainingFraction: 1.0,
        resetEpoch: ep,
        isFreshReset: true,
        observedAtMs: REF_NOW - 1_800_000,
    });
    est.observe({
        account,
        pool,
        window: '5h',
        remainingFraction: 0.90,
        resetEpoch: ep,
        observedAtMs: REF_NOW - 600_000,
        costUsdDelta: capUsd * 0.10,
        localCallCount: 5,
        inputTokensDelta: 20_000,
        cacheReadTokensDelta: 80_000,
        outputTokensDelta: 4_000,
        dominantModelHint: 'gemini-4-neon',
    });
}

// ─── Minimal Trusted-Types DOM Harness for CDP Overlay ───────────────────────

type RectLike = { top: number; left: number; right: number; bottom: number; width: number; height: number };

class SafeOverlayEl {
    readonly nodeType = 1;
    readonly tagName: string;
    id = '';
    className = '';
    private _text = '';
    parentNode: SafeOverlayEl | null = null;
    childNodes: Array<SafeOverlayEl | SafeOverlayText> = [];
    shadowRoot: SafeOverlayEl | null = null;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    listeners = new Map<string, Array<(ev: unknown) => void>>();
    type = '';
    hidden = false;
    offsetWidth = 420;
    offsetHeight = 320;
    _rect: RectLike | null = null;
    _popoverOpen = false;

    constructor(tag: string) { this.tagName = tag.toUpperCase(); }
    get textContent(): string {
        return this.childNodes.length === 0 ? this._text : this.childNodes.map(n => n.textContent).join('');
    }
    set textContent(v: string) { this.childNodes = []; this._text = v == null ? '' : String(v); }
    get parentElement() { return this.parentNode; }
    get firstChild() { return this.childNodes[0] ?? null; }
    get firstElementChild(): SafeOverlayEl | null {
        for (const n of this.childNodes) { if (n.nodeType === 1) { return n as SafeOverlayEl; } }
        return null;
    }
    get nextSibling() {
        if (!this.parentNode) { return null; }
        const idx = this.parentNode.childNodes.indexOf(this);
        return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    get isConnected(): boolean {
        let cur: SafeOverlayEl | null = this;
        while (cur) { if (cur.tagName === 'BODY' || cur.tagName === 'HTML') { return true; } cur = cur.parentNode; }
        return false;
    }
    get classList() {
        const self = this;
        const list = () => self.className.split(/\s+/).filter(Boolean);
        return {
            add: (...ns: string[]) => { const s = new Set(list()); for (const n of ns) { if (n) { s.add(n); } } self.className = [...s].join(' '); },
            remove: (...ns: string[]) => { const s = new Set(list()); for (const n of ns) { s.delete(n); } self.className = [...s].join(' '); },
            toggle: (n: string, f?: boolean) => { const s = new Set(list()); const nx = f !== undefined ? f : !s.has(n); if (nx) { s.add(n); } else { s.delete(n); } self.className = [...s].join(' '); return nx; },
            contains: (n: string) => list().includes(n),
        };
    }
    appendChild<T extends SafeOverlayEl | SafeOverlayText>(c: T): T {
        if (c.parentNode) { c.parentNode.removeChild(c); }
        this._text = ''; c.parentNode = this; this.childNodes.push(c); return c;
    }
    insertBefore<T extends SafeOverlayEl | SafeOverlayText>(c: T, ref: SafeOverlayEl | SafeOverlayText | null): T {
        if (c.parentNode) { c.parentNode.removeChild(c); }
        this._text = ''; c.parentNode = this;
        const idx = ref ? this.childNodes.indexOf(ref) : -1;
        if (idx < 0) { this.childNodes.push(c); } else { this.childNodes.splice(idx, 0, c); }
        return c;
    }
    removeChild<T extends SafeOverlayEl | SafeOverlayText>(c: T): T {
        const idx = this.childNodes.indexOf(c);
        if (idx >= 0) { this.childNodes.splice(idx, 1); }
        c.parentNode = null; return c;
    }
    setAttribute(n: string, v: string) {
        if (n === 'id') { this.id = v; }
        if (n === 'class') { this.className = v; }
        this.attributes.set(n, String(v));
    }
    getAttribute(n: string) {
        if (n === 'id') { return this.id || null; }
        if (n === 'class') { return this.className || null; }
        return this.attributes.get(n) ?? null;
    }
    removeAttribute(n: string) {
        if (n === 'id') { this.id = ''; }
        if (n === 'class') { this.className = ''; }
        this.attributes.delete(n);
    }
    attachShadow() { this.shadowRoot = new SafeOverlayEl('#shadow-root'); return this.shadowRoot; }
    showPopover() { this._popoverOpen = true; }
    hidePopover() { this._popoverOpen = false; }
    matches(sel: string) { return sel === ':popover-open' ? this._popoverOpen : false; }
    addEventListener(t: string, fn: (ev: unknown) => void) { const a = this.listeners.get(t) ?? []; a.push(fn); this.listeners.set(t, a); }
    removeEventListener(t: string, fn: (ev: unknown) => void) {
        const a = this.listeners.get(t);
        if (a) { const i = a.indexOf(fn); if (i >= 0) { a.splice(i, 1); } }
    }
    getBoundingClientRect(): RectLike { return this._rect ?? { top: 8, left: 900, right: 1180, bottom: 32, width: 280, height: 24 }; }
    contains(other: SafeOverlayEl | SafeOverlayText | null): boolean {
        let cur: SafeOverlayEl | SafeOverlayText | null = other;
        while (cur) { if (cur === this) { return true; } cur = cur.parentNode; }
        return false;
    }
}

class SafeOverlayText {
    readonly nodeType = 3;
    parentNode: SafeOverlayEl | null = null;
    textContent: string;
    constructor(t: string) { this.textContent = String(t); }
}

function findOverlayEls(root: SafeOverlayEl | null, pred: (el: SafeOverlayEl) => boolean): SafeOverlayEl[] {
    const out: SafeOverlayEl[] = [];
    const walk = (n: SafeOverlayEl | null) => {
        if (!n) { return; }
        if (pred(n)) { out.push(n); }
        for (const c of n.childNodes) { if (c.nodeType === 1) { walk(c as SafeOverlayEl); } }
    };
    walk(root);
    return out;
}

function createOverlayHarness() {
    const html = new SafeOverlayEl('html');
    const body = new SafeOverlayEl('body');
    html.appendChild(body);
    const topToolbar = new SafeOverlayEl('div');
    topToolbar.setAttribute('data-testid', 'pane-titlebar-toolbar');
    topToolbar._rect = { top: 6, left: 180, right: 1400, bottom: 34, width: 1220, height: 28 };
    body.appendChild(topToolbar);

    const matchSingle = (el: SafeOverlayEl, sel: string): boolean => {
        const s = sel.trim();
        const attrM = s.match(/^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/);
        if (attrM) { const v = el.getAttribute(attrM[1]); return attrM[2] !== undefined ? v === attrM[2] : v !== null; }
        if (s.startsWith('.')) { return el.classList.contains(s.slice(1)); }
        if (s.startsWith('#')) { return el.id === s.slice(1); }
        return el.tagName === s.toUpperCase();
    };
    const queryAll = (root: SafeOverlayEl, sel: string) => {
        const parts = sel.split(',').map(p => p.trim()).filter(Boolean);
        return findOverlayEls(root, el => el !== root && parts.some(p => matchSingle(el, p)));
    };
    const doc = {
        documentElement: html,
        body,
        activeElement: body,
        createElement: (t: string) => new SafeOverlayEl(t),
        createElementNS: (_ns: string, t: string) => new SafeOverlayEl(t),
        createTextNode: (t: string) => new SafeOverlayText(t),
        getElementById: (id: string) => findOverlayEls(html, el => el.id === id)[0] ?? null,
        querySelector: (s: string) => queryAll(html, s)[0] ?? null,
        querySelectorAll: (s: string) => queryAll(html, s),
        addEventListener: () => {},
        removeEventListener: () => {},
    };
    const win: Record<string, unknown> = {
        innerWidth: 1440,
        innerHeight: 900,
        location: { origin: 'vscode-file://vscode-app', href: 'vscode-file://vscode-app/index.html' },
        getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', backgroundColor: 'rgb(18, 20, 26)' }),
        matchMedia: () => ({ matches: false }),
        addEventListener: () => {},
        removeEventListener: () => {},
    };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0', platform: 'MacIntel' });

    mountCdpOverlayRuntime({
        globalKey: CDP_RUNTIME_GLOBAL_KEY,
        scriptVersion: '1.18.4',
        buildId: 'test-surfaces-remediation',
        composerHostId: CDP_COMPOSER_HOST_ID,
        topBarHostId: CDP_TOPBAR_HOST_ID,
        composerCss: getComposerOverlayCss(),
        topBarCss: getTopBarOverlayCss(),
    });
    return {
        doc,
        handle: win[CDP_RUNTIME_GLOBAL_KEY] as CdpOverlayGlobalHandle,
        getQuotaPill: () => {
            const topHost = doc.getElementById(CDP_TOPBAR_HOST_ID)!;
            return findOverlayEls(topHost.shadowRoot, el => el.getAttribute('data-view') === 'quota')[0];
        },
    };
}

// ─── Minimal Webview Client DOM Harness ──────────────────────────────────────

class MiniWebviewEl {
    tagName: string;
    attrs = new Map<string, string>();
    dataset: Record<string, string> = {};
    children: MiniWebviewEl[] = [];
    parentElement: MiniWebviewEl | null = null;
    listeners = new Map<string, Array<(e: any) => void>>();
    style: Record<string, any> = { setProperty: () => {} };
    hidden = false;
    disabled = false;
    checked = false;
    open = false;
    value = '';
    defaultValue = '';
    type = '';
    scrollTop = 0;
    scrollWidth = 100;
    clientWidth = 100;
    offsetHeight = 48;
    private _text = '';
    private _html = '';

    constructor(tag: string, public doc: MiniWebviewDoc) { this.tagName = tag.toUpperCase(); }
    get id() { return this.attrs.get('id') || ''; }
    set id(v: string) { this.setAttribute('id', v); }
    get className() { return this.attrs.get('class') || ''; }
    set className(v: string) { this.setAttribute('class', v); }
    get textContent(): string {
        return this.children.length > 0 ? this.children.map(c => c.textContent).join('') : this._text;
    }
    set textContent(v: string) { this._text = String(v ?? ''); this.children = []; }
    get innerHTML() { return this._html; }
    set innerHTML(v: string) { this._html = String(v ?? ''); this.children = []; }
    get classList() {
        const self = this;
        const set = () => new Set((self.getAttribute('class') || '').split(/\s+/).filter(Boolean));
        const write = (s: Set<string>) => self.setAttribute('class', [...s].join(' '));
        return {
            add: (...ts: string[]) => { const s = set(); for (const t of ts) { if (t) { s.add(t); } } write(s); },
            remove: (...ts: string[]) => { const s = set(); for (const t of ts) { s.delete(t); } write(s); },
            contains: (t: string) => set().has(t),
            toggle: (t: string, f?: boolean) => { const s = set(); const nx = f !== undefined ? f : !s.has(t); if (nx) { s.add(t); } else { s.delete(t); } write(s); return nx; },
        };
    }
    setAttribute(k: string, v: string) {
        const s = String(v);
        this.attrs.set(k, s);
        if (k === 'hidden') { this.hidden = true; }
        if (k === 'disabled') { this.disabled = true; }
        if (k.startsWith('data-')) {
            this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = s;
        }
    }
    getAttribute(k: string) { return this.attrs.has(k) ? this.attrs.get(k)! : null; }
    hasAttribute(k: string) { return this.attrs.has(k); }
    removeAttribute(k: string) {
        this.attrs.delete(k);
        if (k === 'hidden') { this.hidden = false; }
        if (k === 'disabled') { this.disabled = false; }
    }
    appendChild(c: MiniWebviewEl) { c.parentElement = this; this.children.push(c); return c; }
    removeChild(c: MiniWebviewEl) {
        const i = this.children.indexOf(c);
        if (i >= 0) { this.children.splice(i, 1); c.parentElement = null; }
        return c;
    }
    remove() { this.parentElement?.removeChild(this); }
    contains(o: MiniWebviewEl | null): boolean {
        let cur = o;
        while (cur) { if (cur === this) { return true; } cur = cur.parentElement; }
        return false;
    }
    focus() { this.doc.activeElement = this; }
    scrollIntoView() {}
    addEventListener(t: string, fn: (e: any) => void) { const a = this.listeners.get(t) || []; a.push(fn); this.listeners.set(t, a); }
    removeEventListener(t: string, fn: (e: any) => void) {
        const a = this.listeners.get(t);
        if (a) { const i = a.indexOf(fn); if (i >= 0) { a.splice(i, 1); } }
    }
    matches(selector: string): boolean {
        return selector.split(',').map(s => s.trim()).filter(Boolean).some(part => this.matchSimple(part));
    }
    private matchSimple(sel: string): boolean {
        let rest = sel.trim();
        const tagM = /^([a-z0-9]+)/i.exec(rest);
        if (tagM) { if (this.tagName !== tagM[1].toUpperCase()) { return false; } rest = rest.slice(tagM[0].length); }
        while (rest.length > 0) {
            if (rest.startsWith('#')) {
                const m = /^#([a-zA-Z0-9_-]+)/.exec(rest);
                if (!m || this.id !== m[1]) { return false; }
                rest = rest.slice(m[0].length);
            } else if (rest.startsWith('.')) {
                const m = /^\.([a-zA-Z0-9_-]+)/.exec(rest);
                if (!m || !this.classList.contains(m[1])) { return false; }
                rest = rest.slice(m[0].length);
            } else if (rest.startsWith('[')) {
                const m = /^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/.exec(rest);
                if (!m) { return false; }
                const v = this.getAttribute(m[1]);
                if (m[2] !== undefined ? v !== m[2] : v === null) { return false; }
                rest = rest.slice(m[0].length);
            } else { return false; }
        }
        return true;
    }
    closest(s: string): MiniWebviewEl | null {
        let cur: MiniWebviewEl | null = this;
        while (cur) { if (cur.matches(s)) { return cur; } cur = cur.parentElement; }
        return null;
    }
    querySelectorAll(s: string): MiniWebviewEl[] {
        const out: MiniWebviewEl[] = [];
        const walk = (n: MiniWebviewEl) => {
            for (const c of n.children) { if (c.matches(s)) { out.push(c); } walk(c); }
        };
        walk(this);
        return out;
    }
    querySelector(s: string): MiniWebviewEl | null { return this.querySelectorAll(s)[0] || null; }
    dispatch(type: string): void {
        const ev = { type, target: this, preventDefault: () => {}, stopPropagation: () => {} };
        let cur: MiniWebviewEl | null = this;
        while (cur) {
            for (const fn of cur.listeners.get(type) || []) { fn(ev); }
            cur = cur.parentElement;
        }
        for (const fn of this.doc.listeners.get(type) || []) { fn(ev); }
    }
}

class MiniWebviewDoc {
    documentElement: MiniWebviewEl;
    body: MiniWebviewEl;
    activeElement: MiniWebviewEl | null = null;
    listeners = new Map<string, Array<(e: any) => void>>();
    constructor() {
        this.documentElement = new MiniWebviewEl('html', this);
        this.body = new MiniWebviewEl('body', this);
        this.documentElement.appendChild(this.body);
    }
    createElement(tag: string) { return new MiniWebviewEl(tag, this); }
    getElementById(id: string) { return this.documentElement.querySelector(`#${id}`); }
    querySelector(s: string) { return this.documentElement.querySelector(s); }
    querySelectorAll(s: string) { return this.documentElement.querySelectorAll(s); }
    addEventListener(t: string, fn: (e: any) => void) { const a = this.listeners.get(t) || []; a.push(fn); this.listeners.set(t, a); }
    removeEventListener(t: string, fn: (e: any) => void) {
        const a = this.listeners.get(t);
        if (a) { const i = a.indexOf(fn); if (i >= 0) { a.splice(i, 1); } }
    }
}

// ─── Regression Tests ────────────────────────────────────────────────────────

describe('Codex Adversarial Review Remediation — Surfaces (#4, #5, #11, #12, #14, #18, #19, #20, #21, #22, #23)', () => {
    const tmpDirs: string[] = [];
    const closeoutProviders: SidecarRuntimeProvider[] = [];
    const panelDisposers: Array<() => void> = [];
    const origStateEnv = process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH;
    let ideActive = false;

    function activateFixtureIde() {
        vi.spyOn(backendConnection, 'discoverPreferredBackend').mockResolvedValue(null);
        activate(makeVscodeContext());
        ideActive = true;
    }

    afterEach(async () => {
        for (const runtime of closeoutProviders.splice(0)) { await runtime.dispose(); }
        vi.unstubAllGlobals();
        for (const disposePanel of panelDisposers.splice(0, panelDisposers.length)) {
            try { disposePanel(); } catch { /* ignore */ }
        }
        if (ideActive) { await deactivate(); ideActive = false; }
        resetIdePanelHostBridge();
        setIdeAgyUsageRunnerForTesting(null, undefined);
        vi.restoreAllMocks();
        setLanguageInMemory('en');
        if (origStateEnv === undefined) {
            delete process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH;
        } else {
            process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = origStateEnv;
        }
        for (const dir of tmpDirs.splice(0, tmpDirs.length)) {
            try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
        }
    });

    it('#4 (P1): IDE account switch updates cachedUserInfo before observing quota caps and never writes Account B into Account A series', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = path.join(tmp, 'state-v1.json');

        activateFixtureIde();

        // Account A observed at 90%
        expect(applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.90, 0.95),
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        })).toBe(true);

        const aliceBeforeSwitch = getIdeQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        });
        expect(aliceBeforeSwitch?.monotonicFraction).toBeCloseTo(0.90, 5);

        // Switch immediately to Account B at 35% -> must record into Bob's series, NEVER Alice's!
        expect(applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.35, 0.40),
            userInfo: { email: 'bob@corp.example', name: 'Bob', planName: 'Ultra', userTierName: 'Ultra' } as UserStatusInfo,
        })).toBe(true);

        const aliceAfterSwitch = getIdeQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        });
        const bobAfterSwitch = getIdeQuotaCapEstimator().getActiveCycle({
            account: 'bob@corp.example',
            pool: 'gemini',
            window: '5h',
        });
        expect(aliceAfterSwitch?.monotonicFraction).toBeCloseTo(0.90, 5);
        expect(bobAfterSwitch?.monotonicFraction).toBeCloseTo(0.35, 5);
    });

    it('#5 (P1 — SEC-04): masks estimatorAccountKey in calibrateIdeAgyUsage + IDE Webview replies and renders cached account caps without leaking raw emails', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = path.join(tmp, 'state-sec04.json');

        const runner = createAgyUsageCliRunner({
            explicitBinaryPath: '/usr/local/bin/agy',
            existsSync: () => true,
            isExecutableFile: () => true,
            execFileImpl: (_f, _a, _o, cb) => {
                cb(null, makeAgyUsageCliStdout(0.80, 0.90, undefined, undefined, 'alice.secret@corp.example'), '');
            },
        });
        setIdeAgyUsageRunnerForTesting(runner, false);
        activateFixtureIde();

        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.85, 0.90),
            userInfo: { email: 'alice.secret@corp.example', name: 'Alice Secret', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        });

        // Direct call to calibrateIdeAgyUsage() defaults fail-closed (`privacyMasked: true`)
        const directCal = await calibrateIdeAgyUsage();
        expect(directCal.ok).toBe(true);
        expect(directCal.accountVerified).toBe(true);
        expect(directCal.estimatorAccountKey).not.toContain('alice.secret@corp.example');
        expect(directCal.estimatorAccountKey).toMatch(/^acct_/);

        // Open IDE MonitorPanel (privacyMasked defaults to true) and test both cached account caps & calibrateAgyUsage message
        let messageReceiver: ((msg: Record<string, unknown>) => Promise<void>) | null = null;
        const postedMessages: Array<Record<string, unknown>> = [];
        let lastHtml = '';
        vi.spyOn(vscode.window, 'createWebviewPanel').mockImplementation(() => {
            const fakePanel = {
                webview: {
                    get html() { return lastHtml; },
                    set html(v: string) { lastHtml = v; },
                    postMessage: async (msg: Record<string, unknown>) => { postedMessages.push(msg); return true; },
                    onDidReceiveMessage: (cb: (msg: Record<string, unknown>) => Promise<void>) => {
                        messageReceiver = cb;
                        return { dispose: () => {} };
                    },
                    asWebviewUri: (u: vscode.Uri) => u,
                    cspSource: 'vscode-webview://test',
                },
                reveal: () => {},
                onDidDispose: (cb: () => void) => { panelDisposers.push(cb); return { dispose: () => {} }; },
                onDidChangeViewState: () => ({ dispose: () => {} }),
                visible: true,
            };
            return fakePanel as unknown as vscode.WebviewPanel;
        });

        const est = getIdeQuotaCapEstimator();
        seedCalibratedAccount(est, 'alice.secret@corp.example', 'gemini', 40);
        seedCalibratedAccount(est, 'bob.cached@corp.example', 'gemini', 60);

        const cachedSnapshots: AccountSnapshot[] = [
            {
                email: 'alice.secret@corp.example',
                name: 'Alice Secret',
                planName: 'Pro',
                tierName: 'Pro',
                earliestResetTime: RESET_5H,
                allResetTimes: [RESET_5H],
                resetPools: [],
                isActive: true,
                lastSeen: '2026-12-04T05:59:00.000Z',
            },
            {
                email: 'bob.cached@corp.example',
                name: 'Bob Cached',
                planName: 'Ultra',
                tierName: 'Ultra',
                earliestResetTime: RESET_5H,
                allResetTimes: [RESET_5H],
                resetPools: [],
                isActive: false,
                lastSeen: '2026-12-04T05:30:00.000Z',
            },
        ];

        showMonitorPanel({
            currentUsage: null,
            allTrajectoryUsages: [],
            modelConfigs: makeModelConfigs(0.80, 0.90),
            userInfo: { email: 'alice.secret@corp.example', name: 'Alice Secret', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
            accountSnapshots: cachedSnapshots,
            quotaCapSummary: getIdeQuotaCapSummary({ privacyMasked: true }),
            quotaCapEstimator: est,
        });

        // Masked HTML must NEVER contain raw emails or names, yet MUST render Bob's cached account quota cap chip (`~$54.00 / ~$60.00`)!
        expect(lastHtml).not.toContain('alice.secret@corp.example');
        expect(lastHtml).not.toContain('bob.cached@corp.example');
        expect(lastHtml).not.toContain('Alice Secret');
        expect(lastHtml).not.toContain('Bob Cached');
        expect(lastHtml).toContain('~$60.00');

        // Also verify `buildAccountStatusPanel` directly with pre-populated `quotaCapsByPool` and omitted `quotaCapEstimator`
        const acctPanelHtml = buildAccountStatusPanel(
            [{
                ...cachedSnapshots[1],
                email: 'acct_redacted_bob',
                name: '',
                quotaCapsByPool: { gemini: '~$54.00 / ~$60.00' },
            }],
            {},
            { privacyMasked: true, quotaCapSummary: getIdeQuotaCapSummary({ privacyMasked: true }) },
        );
        expect(acctPanelHtml).toContain('acct-quota-cap-chip');
        expect(acctPanelHtml).toContain('Gemini');
        expect(acctPanelHtml).toContain('~$54.00 / ~$60.00');
        expect(acctPanelHtml).not.toContain('bob.cached@corp.example');

        // Webview `calibrateAgyUsage` reply must also mask `estimatorAccountKey` even if bridge returned raw email
        postedMessages.length = 0;
        await messageReceiver!({ command: 'calibrateAgyUsage' });
        const calReply = postedMessages.find(m => m.command === 'calibrateAgyUsageResult');
        expect(calReply).toBeDefined();
        expect(JSON.stringify(calReply)).not.toContain('alice.secret@corp.example');
    });

    it('#11 (P1): activates unverified_cli end-to-end when 0 accounts exist, aligns pin/unpin scope, isolates unverified CLI quota, and discards mid-flight stale CLI runs', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const sidecarStatePath = path.join(tmp, 'sidecar-unverified.json');

        let clockMs = REF_NOW;
        const sidecar = createSidecarRuntimeProvider({
            statePath: sidecarStatePath,
            autoStart: false,
            disableCliScan: true,
            enableAgyUsageAutoFallback: true,
            deps: {
                now: () => clockMs,
                discoverLS: async () => null,
                agyUsageExecFile: (_f, _a, _o, cb) => {
                    cb(null, makeAgyUsageCliStdout(0.75, 0.90), '');
                },
                agyUsageRunner: createAgyUsageCliRunner({
                    now: () => clockMs,
                    explicitBinaryPath: '/usr/local/bin/agy',
                    existsSync: () => true,
                    isExecutableFile: () => true,
                    execFileImpl: (_f, _a, _o, cb) => {
                        cb(null, makeAgyUsageCliStdout(0.75, 0.90), '');
                    },
                }),
            },
        });

        // 1. Manual calibrateAgyUsage with 0 known accounts -> observed under `unverified_cli`, NOT `'default'`
        const calRes = await sidecar.handleAction({ command: 'calibrateAgyUsage' });
        expect(calRes.ok).toBe(true);
        expect(sidecar.getQuotaCapEstimator().getActiveCycle({
            account: UNVERIFIED_CLI_ACCOUNT_KEY,
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.75, 5);
        expect(sidecar.getQuotaCapEstimator().getActiveCycle({
            account: 'default',
            pool: 'gemini',
            window: '5h',
        })).toBeNull();

        // Subsequent poll does NOT copy unverified CLI quota onto `'default'`!
        clockMs += 5_000;
        await sidecar.pollNow(false);
        expect(sidecar.getQuotaCapEstimator().getActiveCycle({
            account: 'default',
            pool: 'gemini',
            window: '5h',
        })).toBeNull();

        // `getState().quotaCapSummary` & `getSnapshot` resolve `unverified_cli` (not dead `'default'`)
        expect(sidecar.getState().quotaCapSummary?.account).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);
        expect((await sidecar.handleAction({ command: 'setPrivacyMask', windowId: projectionWindowId(fixturePanel), masked: false })).ok).toBe(true);
        const unmaskedSnap = await sidecar.getSnapshot({ viewMode: 'sidebar', subject: fixturePanel });
        expect((unmaskedSnap.quotaCapSummary as { account: string }).account).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);

        // Pin & unpin baseline target `unverified_cli` cleanly
        const pinAction = await sidecar.handleAction({
            command: 'pinQuotaCapBaseline',
            pool: 'gemini',
            window: '5h',
            impliedCapUsd: 45,
        });
        expect(pinAction.ok).toBe(true);
        expect(sidecar.getQuotaCapEstimator().getPinnedBaseline({
            account: UNVERIFIED_CLI_ACCOUNT_KEY,
            pool: 'gemini',
            window: '5h',
        })?.impliedCapUsd).toBe(45);

        const unpinAction = await sidecar.handleAction({
            command: 'unpinQuotaCapBaseline',
            pool: 'gemini',
            window: '5h',
        });
        expect(unpinAction.ok).toBe(true);
        expect(sidecar.getQuotaCapEstimator().getPinnedBaseline({
            account: UNVERIFIED_CLI_ACCOUNT_KEY,
            pool: 'gemini',
            window: '5h',
        })).toBeNull();
        await sidecar.dispose();

        // 2. IDE parity: 0 known accounts + pin/unpin scope + mid-flight account switch race discard
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = path.join(tmp, 'ide-race.json');

        let pendingResolve: ((res: AgyUsageRunResult) => void) | null = null;
        const slowRunner = {
            isRunning: () => pendingResolve !== null,
            getStatus: () => ({
                inFlight: pendingResolve !== null,
                lastSuccessAtMs: null,
                lastAutoAttemptAtMs: null,
                lastManualAttemptAtMs: null,
                autoCooldownRemainingMs: 0,
                manualCooldownRemainingMs: 0,
                lastStatus: null,
                lastBinaryPath: '/usr/local/bin/agy',
            }),
            run: (_opts?: AgyUsageRunOptions) => new Promise<AgyUsageRunResult>((resolve) => {
                pendingResolve = resolve;
            }),
        } as unknown as AgyUsageCliRunner;

        setIdeAgyUsageRunnerForTesting(slowRunner, false);
        activateFixtureIde();

        // Start manual CLI calibration while 0 accounts are active
        const firstCalPromise = calibrateIdeAgyUsage({ privacyMasked: false });
        pendingResolve!({
            ok: true,
            status: 'ok',
            trigger: 'manual',
            summary: makeQuotaSummary(0.70, 0.88),
            binaryPath: '/usr/local/bin/agy',
            durationMs: 25,
            completedAtMs: REF_NOW,
            cooldownRemainingMs: 0,
            cachedFromAtMs: REF_NOW,
            accountVerified: false,
            accountScope: 'unverified_cli',
            estimatorAccountKey: UNVERIFIED_CLI_ACCOUNT_KEY,
        });
        const firstCalRes = await firstCalPromise;
        pendingResolve = null;
        expect(firstCalRes.ok).toBe(true);
        expect(resolveIdeQuotaCapAccountKey()).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);

        const idePin = await pinIdeQuotaCapBaseline('gemini', '5h', 50);
        expect(idePin.ok).toBe(true);
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: UNVERIFIED_CLI_ACCOUNT_KEY,
            pool: 'gemini',
            window: '5h',
        })?.impliedCapUsd).toBe(50);
        const ideUnpin = await unpinIdeQuotaCapBaseline('gemini', '5h');
        expect(ideUnpin.ok).toBe(true);
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: UNVERIFIED_CLI_ACCOUNT_KEY,
            pool: 'gemini',
            window: '5h',
        })).toBeNull();

        // Now attach Account A (`alice@corp.example` at 0.90), launch slow CLI for Alice, and switch to Account B (`bob@corp.example` at 0.85) mid-flight!
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.90, 0.90),
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        });
        const racedCalPromise = calibrateIdeAgyUsage({ privacyMasked: false });
        // Mid-flight switch to Account B!
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.85, 0.85),
            userInfo: { email: 'bob@corp.example', name: 'Bob', planName: 'Ultra', userTierName: 'Ultra' } as UserStatusInfo,
        });
        // Resolve stale Alice CLI output at 0.15 -> MUST be discarded (`aborted`), NEVER overwriting Bob's 0.85!
        pendingResolve!({
            ok: true,
            status: 'ok',
            trigger: 'manual',
            summary: makeQuotaSummary(0.15, 0.20),
            binaryPath: '/usr/local/bin/agy',
            durationMs: 120,
            completedAtMs: REF_NOW + 120,
            cooldownRemainingMs: 0,
            cachedFromAtMs: REF_NOW + 120,
            accountVerified: true,
            accountScope: 'single_known_account',
            estimatorAccountKey: 'alice@corp.example',
        });
        const racedCalRes = await racedCalPromise;
        expect(racedCalRes.ok).toBe(false);
        expect(racedCalRes.status).toBe('aborted');
        expect(getIdeQuotaCapEstimator().getActiveCycle({
            account: 'bob@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.85, 5);
        expect(getIdeQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.90, 5);
    });

    it('#12 (P2): Sidecar computeDataSignature stays unchanged across idle 5s polls (304 / unchanged: true)', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        let clockMs = REF_NOW;
        const ls: LSInfo = { pid: 4242, port: 51234, csrfToken: 'tok', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        const traj: TrajectorySummary = {
            cascadeId: 'conv-idle-1',
            trajectoryId: 'traj-idle-1',
            summary: 'Idle Poll Check',
            stepCount: 4,
            status: 'CASCADE_RUN_STATUS_IDLE',
            lastModifiedTime: '2026-12-04T05:55:00.000Z',
        };
        const usage: ContextUsage = {
            cascadeId: 'conv-idle-1',
            title: 'Idle Poll Check',
            model: 'MODEL_PLACEHOLDER_M535',
            modelDisplayName: 'Gemini 4 Neon (XHigh)',
            contextUsed: 48_000,
            contextLimit: 512_000,
            usagePercent: (48_000 / 512_000) * 100,
            stepCount: 4,
            lastModifiedTime: '2026-12-04T05:55:00.000Z',
            status: 'CASCADE_RUN_STATUS_IDLE',
            isEstimated: false,
            totalOutputTokens: 1200,
            totalToolCallOutputTokens: 400,
            imageGenStepCount: 0,
            compressionDetected: false,
            checkpointCompressionDrop: 0,
            hasGaps: false,
            createdTime: '2026-12-04T05:50:00.000Z',
        };

        const runtime = createSidecarRuntimeProvider({
            statePath: path.join(tmp, 'idle-sig.json'),
            autoStart: false,
            disableCliScan: true,
            enableAutoUpdateCheck: false,
            deps: {
                fetchAvailableModels: async () => null,
                refreshWorkflowImageUsage: async (_ls, current) => current,
                now: () => clockMs,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.88, 0.92),
                    userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => makeQuotaSummary(0.88, 0.94),
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [traj],
                getContextUsage: async () => ({ ...usage }),
                fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
                fetchTrajectoryGeneratorMetadataResult: async () => ({ ok: true, metadata: [] }),
                processActivity: async () => false,
                fetchGM: async () => null,
                agyUsageRunner: createAgyUsageCliRunner({
                    now: () => clockMs,
                    explicitBinaryPath: '/usr/local/bin/agy',
                    existsSync: () => true,
                    isExecutableFile: () => true,
                    execFileImpl: (_f, _a, _o, cb) => {
                        cb(null, makeAgyUsageCliStdout(0.88, 0.94, 0.90, 0.88), '');
                    },
                }),
            },
        });
        const handler = createSidecarHandler(runtime, { isSidecarEnv: true });

        // Settle QuotaRunwayTracker (>=10s span), then trigger manual agy usage calibration (10s cooldown)
        // so manualCooldownRemainingMs actively ticks (9000ms -> 4000ms -> 0ms) across subsequent 5s idle polls!
        await requestFixtureRefresh(runtime);
        clockMs += 15_000;
        await requestFixtureRefresh(runtime);
        await runtime.handleAction({ command: 'calibrateAgyUsage' });
        clockMs += 1_000;
        await requestFixtureRefresh(runtime);

        const sdk = { transport: 'sdk' as const, authScope: 'sdk' as const, subject: fixturePanel };
        const http = { transport: 'http' as const, authScope: 'standalone' as const, subject: fixturePanel };
        const snap1 = await handler.handleSnapshotQuery({ viewMode: 'sidebar' }, undefined, sdk);
        expect(snap1.status).toBe(200);
        expect(snap1.body && !snap1.body.unchanged).toBe(true);
        const etag1 = (snap1.body as { hash: string }).hash;
        const httpFirst = await handler.handleSnapshotQuery({ viewMode: 'sidebar' }, etag1, http);
        expect(httpFirst.body).toMatchObject({ unchanged: false });
        const httpEtag = httpFirst.headers.ETag;
        const dataRev1 = runtime.getLatestObservation()?.dataRevision;

        // Idle background poll #1 (+4s: manualCooldownRemainingMs = 5000ms > 0, unchanged fractions -> 304!)
        clockMs += 4_000;
        await runtime.pollNow(false);
        expect(runtime.getLatestObservation()?.dataRevision).toBe(dataRev1);

        const sdkSnap2 = await handler.handleSnapshotQuery({ viewMode: 'sidebar' }, etag1, sdk);
        expect(sdkSnap2.status).toBe(200);
        expect(sdkSnap2.body).toEqual({ unchanged: true, hash: etag1 });

        const httpSnap2 = await handler.handleSnapshotQuery({ viewMode: 'sidebar' }, httpEtag, http);
        expect(httpSnap2.status).toBe(304);
        expect(httpSnap2.body).toBeNull();

        // Idle background poll #2 (+4s: manualCooldownRemainingMs = 1000ms > 0, crosses STATUS_REFRESH_INTERVAL = 2 -> still 304!)
        clockMs += 4_000;
        await runtime.pollNow(false);
        expect(runtime.getLatestObservation()?.dataRevision).toBe(dataRev1);
        const sdkSnap3 = await handler.handleSnapshotQuery({ viewMode: 'sidebar' }, etag1, sdk);
        expect(sdkSnap3.body).toEqual({ unchanged: true, hash: etag1 });
        const httpSnap3 = await handler.handleSnapshotQuery({ viewMode: 'sidebar' }, httpEtag, http);
        expect(httpSnap3.status).toBe(304);

        // Cooldown expiry (+5s: manualCooldownRemainingMs = 0 -> flips ONCE so cached SSR `disabled` clears!)
        clockMs += 5_000;
        await runtime.pollNow(false);
        const dataRevAfterExpiry = runtime.getLatestObservation()?.dataRevision;
        expect(dataRevAfterExpiry).toBe((dataRev1 ?? 0) + 1);
        const sdkAfterExpiry = await handler.handleSnapshotQuery({ viewMode: 'sidebar' }, etag1, sdk);
        expect(sdkAfterExpiry.body && !sdkAfterExpiry.body.unchanged).toBe(true);
        const etagAfterExpiry = (sdkAfterExpiry.body as { hash: string }).hash;

        // Subsequent idle 5s polls stay 304 / unchanged: true indefinitely!
        clockMs += 5_000;
        await runtime.pollNow(false);
        expect(runtime.getLatestObservation()?.dataRevision).toBe(dataRevAfterExpiry);
        const sdkPostExpiryIdle = await handler.handleSnapshotQuery({ viewMode: 'sidebar' }, etagAfterExpiry, sdk);
        expect(sdkPostExpiryIdle.body).toEqual({ unchanged: true, hash: etagAfterExpiry });

        await runtime.dispose();
    });

    it('#14 (P2): Calendar JSON & Markdown exports include quotaPoolCaps across full and selectedDates exports in both App Sidecar & IDE', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'cal-export.json');

        // Seed DurableState cleanly on disk before creating SidecarRuntimeProvider
        const seedDurable = new DurableState(statePath);
        await seedDurable.globalBucket().update(
            'dailyStoreState',
            makeSeededDailyStoreState(['2026-12-01', '2026-12-02', '2026-12-03'], 'alice@corp.example', 'app'),
        );
        await seedDurable.flush();
        await seedDurable.dispose();

        const runtime = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => null,
            },
        });
        seedCalibratedAccount(runtime.getQuotaCapEstimator(), 'default', 'gemini', 45);

        // Sidecar full & non-contiguous `selectedDates` JSON & Markdown exports
        const sidecarFullJsonRes = await runtime.handleAction({ command: 'calendarExportJson' });
        expect(sidecarFullJsonRes.ok).toBe(true);
        const parsedFullSidecarJson = JSON.parse(String(sidecarFullJsonRes.content));
        expect(parsedFullSidecarJson.summary.activeDays).toBe(3);
        expect(parsedFullSidecarJson.summary.quotaPoolCaps.gemini.fiveHour.impliedCapUsd).toBeCloseTo(45, 4);

        const sidecarJsonRes = await runtime.handleAction({
            command: 'calendarExportJson',
            selectedDates: ['2026-12-01', '2026-12-03'],
        });
        expect(sidecarJsonRes.ok).toBe(true);
        const parsedSidecarJson = JSON.parse(String(sidecarJsonRes.content));
        expect(parsedSidecarJson.summary.activeDays).toBe(2);
        expect(parsedSidecarJson.summary.quotaPoolCaps).toBeDefined();
        expect(parsedSidecarJson.summary.quotaPoolCaps.gemini.fiveHour.impliedCapUsd).toBeCloseTo(45, 4);

        const sidecarMdRes = await runtime.handleAction({
            command: 'calendarExportMarkdown',
            selectedDates: ['2026-12-01', '2026-12-03'],
        });
        expect(sidecarMdRes.ok).toBe(true);
        expect(String(sidecarMdRes.content)).toContain('## Estimated Quota Pool Caps');
        expect(String(sidecarMdRes.content)).toContain('~$45.00');
        await runtime.dispose();

        // IDE MonitorPanel `calendarExportJson` & `calendarExportMarkdown` with non-contiguous `selectedDates`
        let panelReceiver: ((msg: Record<string, unknown>) => Promise<void>) | null = null;
        const posted: Array<Record<string, unknown>> = [];
        vi.spyOn(vscode.window, 'createWebviewPanel').mockImplementation(() => ({
            webview: {
                html: '',
                postMessage: async (msg: Record<string, unknown>) => { posted.push(msg); return true; },
                onDidReceiveMessage: (cb: (msg: Record<string, unknown>) => Promise<void>) => {
                    panelReceiver = cb;
                    return { dispose: () => {} };
                },
                asWebviewUri: (u: vscode.Uri) => u,
                cspSource: 'vscode-webview://test',
            },
            reveal: () => {},
            onDidDispose: (cb: () => void) => { panelDisposers.push(cb); return { dispose: () => {} }; },
            onDidChangeViewState: () => ({ dispose: () => {} }),
            visible: true,
        } as unknown as vscode.WebviewPanel));
        (vscode.window as unknown as Record<string, unknown>).showSaveDialog = async () => undefined;

        const ideEst = new QuotaCapEstimator();
        seedCalibratedAccount(ideEst, 'alice@corp.example', 'gemini', 50);
        const ideDailyStore = new DailyStore();
        ideDailyStore.restoreSnapshot(
            makeSeededDailyStoreState(['2026-12-01', '2026-12-02', '2026-12-03'], 'alice@corp.example', 'ide'),
        );

        showMonitorPanel({
            currentUsage: null,
            allTrajectoryUsages: [],
            modelConfigs: makeModelConfigs(0.90, 0.90),
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
            dailyStore: ideDailyStore,
            quotaCapEstimator: ideEst,
        });

        posted.length = 0;
        await panelReceiver!({
            command: 'calendarExportJson',
            selectedDates: ['2026-12-01', '2026-12-03'],
        });
        const ideJsonReply = posted.find(m => m.command === 'calendarExportResult' && m.format === 'json');
        expect(ideJsonReply).toBeDefined();
        const parsedIdeJson = JSON.parse(String(ideJsonReply!.content));
        expect(parsedIdeJson.summary.activeDays).toBe(2);
        expect(parsedIdeJson.summary.quotaPoolCaps.gemini.fiveHour.impliedCapUsd).toBeCloseTo(50, 4);

        posted.length = 0;
        await panelReceiver!({
            command: 'calendarExportMarkdown',
            selectedDates: ['2026-12-01', '2026-12-03'],
        });
        const ideMdReply = posted.find(m => m.command === 'calendarExportResult' && m.format === 'markdown');
        expect(ideMdReply).toBeDefined();
        expect(String(ideMdReply!.content)).toContain('## Estimated Quota Pool Caps');
        expect(String(ideMdReply!.content)).toContain('~$50.00');
    });

    it('#18 (P2): preserves showQuotaValue & statusBarShowQuotaValue in settings backup and honors explicit statusBar.showQuotaValue = false via cfg.inspect', async () => {
        expect(PORTABLE_SETTINGS_ALLOWLIST).toContain('showQuotaValue');
        expect(PORTABLE_SETTINGS_ALLOWLIST).toContain('statusBarShowQuotaValue');

        const backup = buildSettingsBackupJson({
            showQuotaValue: true,
            statusBarShowQuotaValue: false,
            displayCurrency: 'CAD',
        });
        expect(backup.payload.settings.showQuotaValue).toBe(true);
        expect(backup.payload.settings.statusBarShowQuotaValue).toBe(false);

        const parsed = parseAndValidateSettingsBackup(backup.json);
        expect(parsed.ok).toBe(true);
        if (parsed.ok) {
            expect(parsed.settingsPatch.showQuotaValue).toBe(true);
            expect(parsed.settingsPatch.statusBarShowQuotaValue).toBe(false);
        }

        // Verify `cfg.inspect('statusBar.showQuotaValue')` precedence
        let explicitBarGlobal: boolean | undefined = false;
        vi.spyOn(vscode.workspace, 'getConfiguration').mockImplementation(() => ({
            get: <T>(key: string, fallback?: T) => {
                if (key === 'showQuotaValue') { return true as T; }
                if (key === 'statusBar.showQuotaValue') { return (explicitBarGlobal ?? false) as T; }
                return fallback as T;
            },
            inspect: <T>(key: string) => {
                if (key === 'statusBar.showQuotaValue') {
                    return {
                        key,
                        defaultValue: false as unknown as T,
                        globalValue: explicitBarGlobal as unknown as T,
                    };
                }
                return undefined;
            },
            update: async () => {},
        } as unknown as vscode.WorkspaceConfiguration));

        // Explicit `statusBar.showQuotaValue: false` in user settings overrides `showQuotaValue: true`
        expect(resolveIdeEffectiveShowQuotaValue()).toEqual({
            panelShowQuotaValue: true,
            statusBarShowQuotaValue: false,
        });

        // When `statusBar.showQuotaValue` is NOT explicitly configured (`globalValue === undefined`), inherits `showQuotaValue: true`
        explicitBarGlobal = undefined;
        expect(resolveIdeEffectiveShowQuotaValue()).toEqual({
            panelShowQuotaValue: true,
            statusBarShowQuotaValue: true,
        });
    });

    it('#19 (P2): CDP quotaPill and agy-statusline bind $ strictly to the same pool and window (5h vs 7d), never mixing pools/buckets', () => {
        // 1. CDP Overlay `quotaPill`
        const overlay = createOverlayHarness();
        const basePayload: CdpOverlayRuntimePayload = {
            language: 'en',
            theme: 'dark',
            modelName: 'Claude Opus 5.5 (Medium)',
            contextPct: 20,
            contextUsedTokens: 40_000,
            contextEffectiveLimit: 200_000,
            outputSpeedTps: 90,
            avgOutputSpeedTps: 90,
            ttftMs: 500,
            recentCacheHitPct: 80,
            avgCacheHitPct: 80,
            turnCacheState: 'warm',
            estCostUsd: 0.5,
            inputTokens: 10_000,
            outputTokens: 1_000,
            cacheReadTokens: 40_000,
            totalTokens: 51_000,
            cumulativeRecordedTokens: 51_000,
            showQuotaValue: true,
            // Pool A (`gemini`) is tightest at 20% and has NO `$` estimate!
            // Pool B (`premium`) is at 85% and HAS `~$30` estimate!
            quotaWindowMode: 'tightest',
            quotaDirectionMode: 'remaining',
            tightestQuotaPct: 20,
            tightestQuotaWindowTag: '5h',
            sessionQuota5hPct: 85,
            sessionQuotaWeeklyPct: 90,
            quotaPools: [
                {
                    poolKey: 'gemini',
                    label: 'Gemini',
                    remainingPct: 20,
                    weeklyRemainingPct: 60,
                    isCurrentSessionModel: false,
                },
                {
                    poolKey: 'premium',
                    label: 'Claude / GPT',
                    remainingPct: 85,
                    weeklyRemainingPct: 90,
                    isCurrentSessionModel: true,
                    fiveHourValueText: '~$25.50 left / ~$30.00 est.',
                    primaryCompactValueText: '~$26',
                },
            ],
        };

        overlay.handle.applyState(basePayload, { appTopBarEnabled: true, appComposerRingEnabled: false });
        const pill = overlay.getQuotaPill();
        expect(pill.textContent).toContain('20%');
        expect(pill.textContent).not.toContain('~$26');

        // Same pool (`premium`) with `5h` estimated (`~$26`) and `7d` UNESTIMATED -> `quotaWindowMode: '7d'` shows `90%` ONLY (never 5h's `~$26`!)
        overlay.handle.applyState({
            ...basePayload,
            quotaWindowMode: '7d',
        }, { appTopBarEnabled: true, appComposerRingEnabled: false });
        expect(pill.textContent).toContain('90%');
        expect(pill.textContent).not.toContain('~$26');

        // Also verify `sidecar-runtime` `buildOverlayPayload()` when tightest pool is unestimated while another pool is estimated
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const runtime = createSidecarRuntimeProvider({
            statePath: path.join(tmp, 'overlay-align.json'),
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => null,
            },
        });
        // Calibrate ONLY `premium` ($30 cap), leave `gemini` uncalibrated, and make `gemini` tighter (25% vs 90%)
        seedCalibratedAccount(runtime.getQuotaCapEstimator(), 'alice@corp.example', 'premium', 30);
        // Seed live status via poll
        const ls: LSInfo = { pid: 1, port: 9999, csrfToken: 't', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        const rt2 = createSidecarRuntimeProvider({
            statePath: path.join(tmp, 'overlay-align-live.json'),
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.25, 0.90),
                    userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => makeQuotaSummary(0.25, 0.70, 0.90, 0.95),
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
            },
        });
        seedCalibratedAccount(rt2.getQuotaCapEstimator(), 'alice@corp.example', 'premium', 30);

        // 2. CLI `agy-statusline` multi-bucket strict alignment
        const mixedBucketsPayload: AgyStatusLinePayload = {
            model: { display_name: 'Gemini 4 Neon' },
            context_window: { context_window_size: 200_000, used_tokens: 20_000 },
            cost: { total_usd: 0.4 },
            quota: {
                'gemini-5h': { remaining_fraction: 0.25 },
                'claude-7d': { remaining_fraction: 0.90, implied_cap_usd: 100 },
            },
        };
        const lineUnestWinner = formatStatusLine(mixedBucketsPayload, { showQuotaValue: true, color: false });
        expect(lineUnestWinner).toContain('Q 25%');
        expect(lineUnestWinner).not.toContain('$90');
        expect(lineUnestWinner).not.toContain('$100');

        const bothEstPayload: AgyStatusLinePayload = {
            model: { display_name: 'Claude Opus 5.5' },
            context_window: { context_window_size: 200_000, used_tokens: 20_000 },
            cost: { total_usd: 0.4 },
            quota: {
                'gemini-5h': { remaining_fraction: 0.90, implied_cap_usd: 100 },
                'claude-5h': { remaining_fraction: 0.40, implied_cap_usd: 50 },
            },
        };
        const lineEstWinner = formatStatusLine(bothEstPayload, { showQuotaValue: true, color: false, maxWidth: 120 });
        expect(lineEstWinner).toContain('Q 40% (~$20.00/~$50.00)');
        expect(lineEstWinner).not.toContain('$100');

        void runtime.dispose();
        void rt2.dispose();
    });

    it('#20 (P2): enforces <= 20 total Markdown lines (counting --- dividers and blank lines) across compact, auto, and full densities in en, zh, and both', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(REF_NOW);
        let activeDensity: 'compact' | 'auto' | 'full' = 'full';
        vi.spyOn(vscode.workspace, 'getConfiguration').mockImplementation((section?: string) => ({
            get: <T>(key: string, fallback?: T) => {
                if (section === 'antigravityContextMonitor' && key === 'statusBar.tooltipDensity') {
                    return activeDensity as unknown as T;
                }
                if (section === 'window' && key === 'zoomLevel') {
                    return 0 as unknown as T;
                }
                return fallback as T;
            },
        } as unknown as vscode.WorkspaceConfiguration));

        const createSpy = vi.spyOn(vscode.window, 'createStatusBarItem');
        const manager = new StatusBarManager();
        const item = createSpy.mock.results[0].value as vscode.StatusBarItem;

        manager.setPlanName('Ultra', 'Google AI Ultra');
        manager.setCredits(25_000);
        manager.setModelConfigs([
            ...makeModelConfigs(0.65, 0.80),
            {
                model: 'MODEL_PLACEHOLDER_M21',
                label: 'Gemini 3.1 Flash Image',
                supportsImages: true,
                allowedTiers: [],
                quotaInfo: { remainingFraction: 0.50, resetTime: RESET_5H },
            },
        ]);
        manager.setQuotaSummary(makeQuotaSummary(0.65, 0.82, 0.80, 0.94));

        const calls: GMCallEntry[] = [
            {
                executionId: 'p1',
                stepIndices: [1],
                model: 'MODEL_PLACEHOLDER_M401',
                modelDisplay: 'Claude Opus 5.5 (Medium)',
                responseModel: 'claude-opus-5-5',
                modelAccuracy: 'exact',
                inputTokens: 15_000,
                outputTokens: 600,
                responseTokens: 400,
                thinkingTokens: 200,
                cacheReadTokens: 85_000,
                cacheCreationTokens: 5_000,
                credits: 0,
                ttftSeconds: 1.2,
                streamingSeconds: 4.0,
                retries: 0,
                retryTokensIn: 0,
                retryTokensOut: 0,
                hasError: false,
                errorMessages: [],
                stopReason: 'STOP',
                userMessageAnchors: [],
                createdAt: '2026-12-04T05:58:00.000Z',
            },
            {
                executionId: 'e1',
                stepIndices: [2],
                model: 'MODEL_PLACEHOLDER_M535',
                modelDisplay: 'Gemini 4 Neon (XHigh)',
                responseModel: 'gemini-4-neon',
                modelAccuracy: 'exact',
                inputTokens: 12_000,
                outputTokens: 900,
                responseTokens: 700,
                thinkingTokens: 200,
                cacheReadTokens: 120_000,
                cacheCreationTokens: 0,
                credits: 0,
                ttftSeconds: 0.8,
                streamingSeconds: 5.0,
                retries: 2,
                retryTokensIn: 8_000,
                retryTokensOut: 0,
                hasError: false,
                errorMessages: [],
                stopReason: 'STOP',
                userMessageAnchors: [],
                createdAt: '2026-12-04T05:59:00.000Z',
            },
        ];
        const conv: GMConversationData = {
            cascadeId: 'conv-full-budget',
            title: 'Full Density Budget Verification',
            totalSteps: 8,
            coveredSteps: 2,
            lifetimeCalls: 2,
            calls,
            modelBreakdown: {},
            checkpointSummaries: [],
            systemContextItems: [],
        };
        const gmSummary: GMSummary = {
            conversations: [conv],
            totalCalls: 2,
            totalSteps: 8,
            totalCredits: 0,
            totalInputTokens: 27_000,
            totalOutputTokens: 1_500,
            totalCacheRead: 205_000,
            totalCacheCreation: 5_000,
            totalThinkingTokens: 400,
            totalResponseTokens: 1_100,
            modelBreakdown: {},
            fetchedAt: new Date(REF_NOW).toISOString(),
            totalRetryCount: 2,
            totalRetryTokens: 8_000,
            totalRetryCredits: 0,
            retryErrorCodes: { '429': 2 },
            exactCallCount: 2,
            placeholderOnlyCalls: 0,
            toolCallCounts: {},
            toolCatalog: [],
            uniqueErrors: [],
        };
        manager.setTelemetry(gmSummary, 'conv-full-budget');
        manager.setCostSnapshot({ sessionCostUsd: 1.45, todayCostUsd: 6.80 });

        const usage: ContextUsage = {
            cascadeId: 'conv-full-budget',
            title: 'Full Density Budget Verification',
            model: 'MODEL_PLACEHOLDER_M401',
            modelDisplayName: 'Claude Opus 5.5 (Medium)',
            orchestratorConfig: {
                planModel: 'MODEL_PLACEHOLDER_M401',
                executionModel: 'MODEL_PLACEHOLDER_M535',
            },
            contextUsed: 64_000,
            contextLimit: 200_000,
            usagePercent: 32,
            stepCount: 8,
            lastModifiedTime: '2026-12-04T05:59:00.000Z',
            status: 'CASCADE_RUN_STATUS_IDLE',
            isEstimated: false,
            totalOutputTokens: 1_500,
            totalToolCallOutputTokens: 800,
            imageGenStepCount: 0,
            compressionDetected: false,
            checkpointCompressionDrop: 0,
            hasGaps: false,
            createdTime: '2026-12-04T05:50:00.000Z',
        };

        const ctx = makeVscodeContext();
        for (const density of ['compact', 'auto', 'full'] as const) {
            activeDensity = density;
            for (const lang of ['en', 'zh', 'both'] as const) {
                await setLanguage(lang, ctx);
                manager.update(usage);
                const md = (item.tooltip as vscode.MarkdownString).value;
                const totalMarkdownLines = md.split('\n').length;
                expect(
                    totalMarkdownLines,
                    `total Markdown lines (incl. dividers/blank) in density=${density} lang=${lang}:\n${md}`,
                ).toBeLessThanOrEqual(TOOLTIP_MAX_LINES);
                expect(md.length).toBeLessThanOrEqual(TOOLTIP_MAX_CHARS);
                expect(md).toContain('command:antigravity-context-monitor.refresh');
            }
        }
        manager.dispose();
    });

    it('#21 (P2): guards out-of-range settledAtMs / resetEpoch without throwing RangeError: Invalid time value', () => {
        const corruptedState: QuotaCapPersistedState = {
            version: 1,
            activeCycles: {},
            settledCycles: {
                'alice@corp.example|gemini|5h': [
                    {
                        resetEpoch: 1e25,
                        settledAtMs: 1e25,
                        pairedCostUsd: 4,
                        pairedBurnFraction: 0.1,
                        impliedCapUsd: 40,
                        confidence: 'calibrated',
                        cacheHitPct: 0.8,
                        outputSharePct: 0.1,
                        dominantModel: 'gemini-4-neon',
                        contaminated: null,
                    },
                    {
                        resetEpoch: Number.POSITIVE_INFINITY,
                        settledAtMs: Number.POSITIVE_INFINITY,
                        pairedCostUsd: 5,
                        pairedBurnFraction: 0.1,
                        impliedCapUsd: 50,
                        confidence: 'calibrated',
                        cacheHitPct: null,
                        outputSharePct: null,
                        dominantModel: null,
                        contaminated: null,
                    },
                ],
            },
            pinnedBaselines: {},
        };

        expect(() => buildQuotaCapUiSummary(corruptedState, {
            account: 'alice@corp.example',
            nowMs: REF_NOW,
        })).not.toThrow();

        const summary = buildQuotaCapUiSummary(corruptedState, {
            account: 'alice@corp.example',
            nowMs: REF_NOW,
        });
        expect(summary.pools.gemini.fiveHour.settledCycles.every(c => c.settledTimeText === '—')).toBe(true);
    });

    it('#22 (P2): isolates inactive selected account in App Sidecar from active live quota and rolls back failed IDE Pin button via pinQuotaCapBaselineResult', async () => {
        // Part A: App Sidecar inactive account selection
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const inactiveStatePath = path.join(tmp, 'inactive-acct.json');
        const ls: LSInfo = { pid: 100, port: 54321, csrfToken: 'tok', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };

        // Seed cached snapshot for inactive `bob@corp.example` on disk before runtime boots
        const seedInactive = new DurableState(inactiveStatePath);
        await seedInactive.globalBucket().update('accountSnapshots', [
            {
                email: 'bob@corp.example',
                name: 'Bob',
                planName: 'Ultra',
                tierName: 'Ultra',
                earliestResetTime: RESET_5H,
                allResetTimes: [RESET_5H],
                resetPools: [],
                isActive: false,
                lastSeen: '2026-12-04T05:00:00.000Z',
            },
        ]);
        await seedInactive.flush();
        await seedInactive.dispose();

        const runtime = createSidecarRuntimeProvider({
            statePath: inactiveStatePath,
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.50, 0.50),
                    userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => makeQuotaSummary(0.50, 0.50, 0.50, 0.50),
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
            },
        });

        runtime.getQuotaCapEstimator().pinBaseline(
            { account: 'bob@corp.example', pool: 'gemini', window: '5h' },
            { impliedCapUsd: 80 },
            REF_NOW,
        );

        // Poll live Alice (`50%` remaining)
        await requestFixtureRefresh(runtime);

        // Select inactive cached account `bob@corp.example`
        const selRes = await runtime.handleAction({ command: 'selectAccount', email: 'bob@corp.example' });
        expect(selRes.ok).toBe(true);

        const bobCapSummary = runtime.getState().quotaCapSummary!.pools.gemini.fiveHour.projection;
        expect(bobCapSummary.impliedCapUsd).toBe(80);
        // Bob has NO active cycle, and MUST NOT inherit Alice's live `0.50` remainingFraction (`$40` remaining)!
        expect(bobCapSummary.remainingFraction).toBeNull();
        expect(bobCapSummary.impliedRemainingUsd).toBeNull();
        await runtime.dispose();

        // Part B: IDE Webview client rolls back optimistic pin flip when `pinQuotaCapBaselineResult` reports `ok: false`
        const doc = new MiniWebviewDoc();
        doc.body.setAttribute('data-acm-surface', 'ide');
        doc.body.setAttribute('data-lang', 'en');
        doc.body.setAttribute('data-primary-lang', 'en');
        doc.body.setAttribute('data-view-lang', 'en');
        doc.body.setAttribute('data-active-tab', 'models');
        doc.body.setAttribute('data-privacy-default', 'true');
        doc.body.setAttribute('data-privacy-masked', 'true');

        const topbar = doc.createElement('div');
        topbar.className = 'panel-topbar';
        const tabBar = doc.createElement('nav');
        tabBar.setAttribute('id', 'tabBar');
        for (const id of CANONICAL_MAIN_TABS) {
            const b = doc.createElement('button');
            b.setAttribute('id', `tabBtn-${id}`);
            b.setAttribute('data-tab', id);
            tabBar.appendChild(b);
        }
        topbar.appendChild(tabBar);
        doc.body.appendChild(topbar);

        const main = doc.createElement('main');
        main.setAttribute('id', 'monitor-content');
        const modelsPane = doc.createElement('div');
        modelsPane.setAttribute('id', 'tab-models');
        const pinBtn = doc.createElement('button');
        pinBtn.setAttribute('id', 'pinGemini5hBtn');
        pinBtn.setAttribute('data-action', 'pinQuotaCapBaseline');
        pinBtn.setAttribute('data-pool', 'gemini');
        pinBtn.setAttribute('data-window', '5h');
        pinBtn.setAttribute('aria-pressed', 'false');
        const pinSpan = doc.createElement('span');
        pinSpan.textContent = 'Pin Baseline';
        pinBtn.appendChild(pinSpan);
        modelsPane.appendChild(pinBtn);
        main.appendChild(modelsPane);
        doc.body.appendChild(main);
        const liveRegion = doc.createElement('div');
        liveRegion.setAttribute('id', 'acmLiveRegion');
        doc.body.appendChild(liveRegion);

        const postedToHost: Array<Record<string, unknown>> = [];
        const winListeners = new Map<string, Array<(e: any) => void>>();
        let stateObj: Record<string, unknown> = {};
        const win: Record<string, any> = {
            document: doc,
            Element: MiniWebviewEl,
            Node: MiniWebviewEl,
            innerWidth: 960,
            innerHeight: 720,
            scrollY: 0,
            scrollTo: () => {},
            location: { origin: 'vscode-webview://test', href: 'vscode-webview://test/index.html', search: '', hash: '' },
            navigator: { clipboard: { writeText: async () => {} } },
            requestAnimationFrame: (cb: () => void) => cb(),
            setTimeout: () => 1,
            clearTimeout: () => {},
            acquireVsCodeApi: () => ({
                getState: () => stateObj,
                setState: (n: Record<string, unknown>) => { stateObj = n; },
                postMessage: (m: Record<string, unknown>) => { postedToHost.push(m); },
            }),
            addEventListener: (t: string, fn: (e: any) => void) => {
                const a = winListeners.get(t) || [];
                a.push(fn);
                winListeners.set(t, a);
            },
            removeEventListener: () => {},
            dispatchHostMessage: (data: Record<string, unknown>) => {
                for (const fn of winListeners.get('message') || []) {
                    fn({ type: 'message', data });
                }
            },
        };
        win.window = win;

        vi.stubGlobal('window', win);
        vi.stubGlobal('document', doc);
        vi.stubGlobal('Element', MiniWebviewEl);
        vi.stubGlobal('Node', MiniWebviewEl);
        vi.stubGlobal('setTimeout', win.setTimeout);
        vi.stubGlobal('clearTimeout', win.clearTimeout);

        const script = getScript({ buildId: 'test-pin-rollback' });
        const marker = 'mountWebviewClient(';
        const cfgJson = script.slice(script.lastIndexOf(marker) + marker.length, script.lastIndexOf(');})();'));
        const handle = mountWebviewClient(JSON.parse(cfgJson));

        pinBtn.dispatch('click');
        expect(postedToHost).toContainEqual({
            command: 'pinQuotaCapBaseline',
            type: 'pinQuotaCapBaseline',
            pool: 'gemini',
            window: '5h',
        });

        // Host rejects persistence -> dispatches `pinQuotaCapBaselineResult` with `ok: false, pinned: false`
        win.dispatchHostMessage({
            command: 'pinQuotaCapBaselineResult',
            type: 'pinQuotaCapBaselineResult',
            action: 'pinQuotaCapBaseline',
            pool: 'gemini',
            window: '5h',
            ok: false,
            pinned: false,
            error: 'No estimated quota cap available to pin yet',
        });

        expect(pinBtn.getAttribute('data-action')).toBe('pinQuotaCapBaseline');
        expect(pinBtn.getAttribute('aria-pressed')).toBe('false');
        expect(pinBtn.classList.contains('is-pinned')).toBe(false);
        expect(pinBtn.hasAttribute('data-pin-pending')).toBe(false);
        expect(liveRegion.textContent).toContain('No estimated quota cap available to pin yet');

        handle.unmount();
        vi.unstubAllGlobals();

        // Also verify `MonitorPanel` host handler actually posts `pinQuotaCapBaselineResult` (`ok: false`) when no estimate exists
        let hostReceiver: ((msg: Record<string, unknown>) => Promise<void>) | null = null;
        const hostReplies: Array<Record<string, unknown>> = [];
        vi.spyOn(vscode.window, 'createWebviewPanel').mockImplementation(() => ({
            webview: {
                html: '',
                postMessage: async (msg: Record<string, unknown>) => { hostReplies.push(msg); return true; },
                onDidReceiveMessage: (cb: (msg: Record<string, unknown>) => Promise<void>) => {
                    hostReceiver = cb;
                    return { dispose: () => {} };
                },
                asWebviewUri: (u: vscode.Uri) => u,
                cspSource: 'vscode-webview://test',
            },
            reveal: () => {},
            onDidDispose: (cb: () => void) => { panelDisposers.push(cb); return { dispose: () => {} }; },
            onDidChangeViewState: () => ({ dispose: () => {} }),
            visible: true,
        } as unknown as vscode.WebviewPanel));

        showMonitorPanel({
            currentUsage: null,
            allTrajectoryUsages: [],
            modelConfigs: [],
            userInfo: null,
            quotaCapEstimator: new QuotaCapEstimator(),
        });
        updateMonitorPanel({
            currentUsage: null,
            allTrajectoryUsages: [],
            modelConfigs: [],
            userInfo: null,
            quotaCapEstimator: new QuotaCapEstimator(),
        });

        hostReplies.length = 0;
        await hostReceiver!({ command: 'pinQuotaCapBaseline', pool: 'gemini', window: '5h' });
        const pinResultMsg = hostReplies.find(m => m.command === 'pinQuotaCapBaselineResult');
        expect(pinResultMsg).toMatchObject({
            command: 'pinQuotaCapBaselineResult',
            action: 'pinQuotaCapBaseline',
            pool: 'gemini',
            window: '5h',
            ok: false,
            pinned: false,
        });
    });

    it('#23 (P2): rejects epoch-0/pre-2000 timestamps, avoids double-escaping invalid ISO in rich tooltips, prevents duplicate bilingual strings in both mode, and enforces 配额 glossary', () => {
        // 1. Epoch-0 & pre-2000 timestamps rejected cleanly
        expect(formatDateTimeParts('1970-01-01T00:00:00Z')).toBeNull();
        expect(formatDateTimeParts('1999-12-31T23:59:59Z')).toBeNull();
        expect(formatFullDateTime('1970-01-01T00:00:00Z')).toBe('—');
        expect(formatFullDateMinute('1970-01-01T00:00:00Z')).toBe('');
        expect(formatTime('1970-01-01T00:00:00Z')).toBe('—');
        expect(formatShortTime('1970-01-01T00:00:00Z')).toBe('—');

        // Default HTML sink escapes invalid strings once, while plain-text `{ escapeInvalid: false }` returns raw string
        expect(formatFullDateTime('<bad>')).toBe('&lt;bad&gt;');
        expect(formatFullDateTime('<bad>', { escapeInvalid: false })).toBe('<bad>');

        // 2. `buildChatHistoryTabContent` escapes invalid `createdTime` ONCE in `data-tip-body` (never `&amp;lt;`)
        const sessionsHtml = buildChatHistoryTabContent(
            [{
                cascadeId: 'conv-escape-check',
                trajectoryId: 'traj-escape-check',
                summary: 'Session Tooltip Escape Check',
                stepCount: 3,
                status: 'CASCADE_RUN_STATUS_IDLE',
                createdTime: 'corrupt<tag>',
                lastModifiedTime: '2026-12-04T05:30:00.000Z',
            }],
            null,
            null,
            undefined,
            undefined,
            undefined,
            { privacyMasked: false },
        );
        expect(sessionsHtml).toContain('corrupt&lt;tag&gt;');
        expect(sessionsHtml).not.toContain('&amp;lt;');

        // 3. `buildModelQuotaGrid` in `'both'` mode never duplicates EN/ZH disclaimers or values in `data-tip-*`
        setLanguageInMemory('both');
        const est = new QuotaCapEstimator();
        seedCalibratedAccount(est, 'alice@corp.example', 'gemini', 40);
        const gridHtml = buildModelQuotaGrid(makeModelConfigs(0.90, 0.90), {
            nowMs: REF_NOW,
            quotaSummary: makeQuotaSummary(0.90, 0.95, 0.90, 0.95),
            quotaCapEstimator: est,
            account: 'alice@corp.example',
            privacyMasked: false,
        });

        const countOccurrences = (haystack: string, needle: string): number =>
            haystack.split(needle).length - 1;

        const firstDualItemMatch = gridHtml.match(/<div class="quota-dual-item[^"]*"[^>]*>/);
        expect(firstDualItemMatch).not.toBeNull();
        const dualAttrs = firstDualItemMatch![0];
        const attrEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        expect(countOccurrences(dualAttrs, attrEsc(QUOTA_CAP_DISCLAIMER_EN))).toBe(1);
        expect(countOccurrences(dualAttrs, attrEsc(QUOTA_CAP_DISCLAIMER_ZH))).toBe(1);
        expect(countOccurrences(dualAttrs, 'Current Cycle')).toBe(1);
        expect(countOccurrences(dualAttrs, '当前周期')).toBe(1);

        // 4. `src/extension.ts` contains zero forbidden `额度` glossary strings
        const extSource = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'extension.ts'), 'utf8');
        expect(extSource).not.toContain('额度');
        void trackerModule;
    });

    // ─── Round-2 Adversarial Review Regression Tests (#39.9 – #39.30) ──────────

    it('#39.9 (P1): IDE account switch with expired Account A pool never writes Account B configs into Account A estimator via baselineExpiredPoolsForAccount', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = path.join(tmp, 'state-r2-39-9.json');

        activateFixtureIde();

        // Account A observed at 0.80 with a resetTime ALREADY in the past (`hasUsage: true`),
        // so switching to Account B triggers `baselineExpiredPoolsForAccount('alice@corp.example')`!
        const expiredResetIso = new Date(Date.now() - 60_000).toISOString();
        const aliceConfigs: ModelConfig[] = [
            {
                model: 'MODEL_PLACEHOLDER_M535',
                modelId: 'gemini-4-neon',
                label: 'Gemini 4 Neon (XHigh)',
                supportsImages: true,
                allowedTiers: ['TEAMS_TIER_PRO'],
                quotaInfo: { remainingFraction: 0.80, resetTime: expiredResetIso },
            },
        ];
        expect(applyLiveModelStatus({
            ok: true,
            configs: aliceConfigs,
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        })).toBe(true);
        expect(getIdeQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.80, 5);

        // Switch to Account B at 0.25 (future reset) -> `baselineExpiredPoolsForAccount` fires for Alice,
        // yet Alice's estimator series MUST remain at 0.80 (NEVER polluted by Bob's 0.25)!
        const futureResetIso = new Date(Date.now() + 7_200_000).toISOString();
        const bobConfigs: ModelConfig[] = [
            {
                model: 'MODEL_PLACEHOLDER_M535',
                modelId: 'gemini-4-neon',
                label: 'Gemini 4 Neon (XHigh)',
                supportsImages: true,
                allowedTiers: ['TEAMS_TIER_PRO'],
                quotaInfo: { remainingFraction: 0.25, resetTime: futureResetIso },
            },
        ];
        expect(applyLiveModelStatus({
            ok: true,
            configs: bobConfigs,
            userInfo: { email: 'bob@corp.example', name: 'Bob', planName: 'Ultra', userTierName: 'Ultra' } as UserStatusInfo,
        })).toBe(true);

        expect(getIdeQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.80, 5);
        expect(getIdeQuotaCapEstimator().getActiveCycle({
            account: 'bob@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.25, 5);
    });

    it('#39.10 (P1): signed-in email-less agy usage surfaces display fallback when LS quota RPC is unavailable + isolatedQuotaText when LS quota is active, without contaminating named estimator series', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const ls: LSInfo = { pid: 77, port: 57777, csrfToken: 'tok', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        let lsQuota: UserQuotaSummary | null = null;
        let clockMs = REF_NOW;

        const sidecar = createSidecarRuntimeProvider({
            statePath: path.join(tmp, 'sidecar-39-10.json'),
            autoStart: false,
            disableCliScan: true,
            enableAgyUsageAutoFallback: false,
            deps: {
                now: () => clockMs,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.84, 0.90),
                    userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => lsQuota,
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
                agyUsageRunner: createAgyUsageCliRunner({
                    now: () => clockMs,
                    explicitBinaryPath: '/usr/local/bin/agy',
                    existsSync: () => true,
                    isExecutableFile: () => true,
                    execFileImpl: (_f, _a, _o, cb) => {
                        // Real email-less `agy usage --json` stdout (`accountVerified: false`)!
                        cb(null, makeAgyUsageCliStdout(0.84, 0.92), '');
                    },
                }),
            },
        });

        await requestFixtureRefresh(sidecar);
        expect(sidecar.getState().quotaSummary).toBeNull();

        // Calibrate while Alice is signed in & LS quota RPC is unavailable
        const calRes = await sidecar.handleAction({ command: 'calibrateAgyUsage' });
        expect(calRes.ok).toBe(true);
        expect((calRes.result as { accountVerified?: boolean }).accountVerified).toBe(false);

        // 1. Display fallback surfaces 7d CLI quota across getState(), getSnapshot(), and CDP overlay!
        expect(sidecar.getState().quotaSummary?.groups[0]?.weekly?.remainingFraction).toBeCloseTo(0.92, 5);
        const snap = await sidecar.getSnapshot({ viewMode: 'sidebar', includeHtml: true, subject: fixturePanel });
        expect((snap.data as { quotaSummary?: UserQuotaSummary }).quotaSummary?.groups[0]?.weekly?.remainingFraction).toBeCloseTo(0.92, 5);
        expect(sidecar.buildOverlayPayload(clockMs).quotaPools[0]?.weeklyRemainingPct).toBeCloseTo(92, 5);

        // 2. Alice's 7d estimator series was NEVER contaminated by unverified CLI (isolated in `unverified_cli`)!
        expect(sidecar.getQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '7d',
        })).toBeNull();
        expect(sidecar.getQuotaCapEstimator().getActiveCycle({
            account: UNVERIFIED_CLI_ACCOUNT_KEY,
            pool: 'gemini',
            window: '7d',
        })?.monotonicFraction).toBeCloseTo(0.92, 5);

        // 3. Even after LS quota RPC recovers (`lsQuotaSummaryAvailable === true`), `isolatedQuotaText` stays visible on calibration bar!
        lsQuota = makeQuotaSummary(0.80, 0.95);
        clockMs += 5_000;
        await requestFixtureRefresh(sidecar);
        const snapWithLs = await sidecar.getSnapshot({ viewMode: 'sidebar', includeHtml: true, subject: fixturePanel });
        expect((snapWithLs.agyUsageCliStatus as { isolatedQuotaText?: string }).isolatedQuotaText).toContain('Gemini 5h 84% · 7d 92%');
        expect(String(snapWithLs.html)).toContain('id="agyUsageIsolatedReading"');
        expect(String(snapWithLs.html)).toContain('Gemini 5h 84% · 7d 92%');
        await sidecar.dispose();
    });

    it('#39.11 & #39.12a (P1 — SEC-04): re-checks privacy mask AFTER await on in-flight calibrateAgyUsage and rebuilds/scrubs pre-cached quotaCapsByPool when masked', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        let pendingSidecarCli: ((res: AgyUsageRunResult) => void) | null = null;
        const ls: LSInfo = { pid: 88, port: 58888, csrfToken: 'tok', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };

        // The panel consumes an in-memory snapshot; private labels must never enter the durable projection.
        const statePath = path.join(tmp, 'sidecar-39-11.json');
        supplyPanelData(statePath, { accountSnapshots: [{
            email: 'bob.secret@corp.example',
            name: 'Bob Secret',
            planName: 'Ultra',
            tierName: 'Ultra',
            earliestResetTime: RESET_5H,
            allResetTimes: [RESET_5H],
            resetPools: [],
            isActive: false,
            lastSeen: '2026-12-04T05:00:00.000Z',
            quotaCapsByPool: {
                'gemini-bob.secret@corp.example': '~$50.00 (bob.secret@corp.example)',
            },
        }] });

        const sidecar = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.85, 0.90),
                    userInfo: { email: 'alice.secret@corp.example', name: 'Alice Secret', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => null,
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
                agyUsageRunner: {
                    isRunning: () => pendingSidecarCli !== null,
                    getStatus: () => ({
                        inFlight: pendingSidecarCli !== null,
                        lastSuccessAtMs: null,
                        lastAutoAttemptAtMs: null,
                        lastManualAttemptAtMs: null,
                        autoCooldownRemainingMs: 0,
                        manualCooldownRemainingMs: 0,
                        lastStatus: null,
                        lastBinaryPath: '/usr/local/bin/agy',
                    }),
                    run: () => new Promise<AgyUsageRunResult>((resolve) => { pendingSidecarCli = resolve; }),
                } as unknown as AgyUsageCliRunner,
            },
        });

        await requestFixtureRefresh(sidecar);
        // Check #39.12a: masked snapshot scrubs pre-cached `quotaCapsByPool`!
        const maskedInitialSnap = await sidecar.getSnapshot({ viewMode: 'sidebar', privacyMasked: true, subject: fixturePanel });
        expect(maskedInitialSnap.data.accountSnapshots?.some(account => account.planName === 'Ultra')).toBe(true);
        expect(JSON.stringify(maskedInitialSnap)).not.toContain('bob.secret@corp.example');

        // Unmask window `win-1`, launch slow `calibrateAgyUsage`, then RE-MASK `win-1` BEFORE CLI resolves!
        await sidecar.handleAction({ command: 'setPrivacyMask', windowId: 'win-1', privacyMasked: false });
        const inFlightCal = sidecar.handleAction({ command: 'calibrateAgyUsage', windowId: 'win-1' });
        await sidecar.handleAction({ command: 'setPrivacyMask', windowId: 'win-1', privacyMasked: true });

        pendingSidecarCli!({
            ok: true,
            status: 'ok',
            trigger: 'manual',
            summary: makeQuotaSummary(0.80, 0.90),
            binaryPath: '/usr/local/bin/agy',
            durationMs: 40,
            completedAtMs: REF_NOW + 40,
            cooldownRemainingMs: 10_000,
            cachedFromAtMs: REF_NOW + 40,
            accountVerified: true,
            accountScope: 'cli_explicit_email',
            estimatorAccountKey: 'alice.secret@corp.example',
        });
        const postRemaskActionRes = await inFlightCal;
        expect(postRemaskActionRes.ok).toBe(true);
        expect(JSON.stringify(postRemaskActionRes)).not.toContain('alice.secret@corp.example');
        expect(JSON.stringify(postRemaskActionRes)).not.toContain('Alice Secret');
        expect(postRemaskActionRes.snapshot?.privacyMasked).toBe(true);
        await sidecar.dispose();
    });

    it('#39.14 & #39.23b (P2): clamps frozenAtZero overrideFrac to 0, binds coalesced single-flight launch metadata, and avoids sticky unverified_cli on failed CLI or recovered LS', async () => {
        // 1. #39.14: Frozen active cycle at 0% never projects positive `$` remaining when passed stale `overrideFrac = 0.50`
        const est = new QuotaCapEstimator();
        const ep = Date.parse(RESET_5H);
        est.observe({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
            remainingFraction: 1.0,
            resetEpoch: ep,
            isFreshReset: true,
            observedAtMs: REF_NOW - 1_200_000,
        });
        est.observe({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
            remainingFraction: 0.80,
            resetEpoch: ep,
            observedAtMs: REF_NOW - 900_000,
            costUsdDelta: 8,
            localCallCount: 5,
            inputTokensDelta: 30_000,
            outputTokensDelta: 6_000,
        });
        est.observe({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
            remainingFraction: 0,
            resetEpoch: ep,
            observedAtMs: REF_NOW - 600_000,
            costUsdDelta: 32,
            localCallCount: 8,
            inputTokensDelta: 50_000,
            outputTokensDelta: 10_000,
        });
        expect(est.getActiveCycle({ account: 'alice@corp.example', pool: 'gemini', window: '5h' })?.frozenAtZero).toBe(true);
        const frozenSummary = buildQuotaCapUiSummary(est, {
            account: 'alice@corp.example',
            configs: makeModelConfigs(0.50, 0.50),
            nowMs: REF_NOW,
            privacyMasked: false,
        });
        expect(frozenSummary.pools.gemini.fiveHour.projection.remainingFraction).toBe(0);
        expect(frozenSummary.pools.gemini.fiveHour.projection.impliedRemainingUsd).toBe(0);

        // 2. #39.23b: Coalesced single-flight binds `(launchAccount, lsGeneration)` to the SPAWNED flight + non-sticky `unverified_cli`
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = path.join(tmp, 'ide-coalesce-39-23b.json');

        let resolveCoalesced: ((res: AgyUsageRunResult) => void) | null = null;
        let inFlightPromise: Promise<AgyUsageRunResult> | null = null;
        const coalescingRunner: AgyUsageCliRunner = {
            isRunning: () => inFlightPromise !== null,
            getStatus: () => ({
                inFlight: inFlightPromise !== null,
                lastSuccessAtMs: null,
                lastAutoAttemptAtMs: null,
                lastManualAttemptAtMs: null,
                autoCooldownRemainingMs: 0,
                manualCooldownRemainingMs: 0,
                lastStatus: null,
                lastBinaryPath: '/usr/local/bin/agy',
            }),
            run: () => {
                if (!inFlightPromise) {
                    inFlightPromise = new Promise<AgyUsageRunResult>((resolve) => {
                        resolveCoalesced = (r) => {
                            inFlightPromise = null;
                            resolve(r);
                        };
                    });
                }
                return inFlightPromise;
            },
        };
        setIdeAgyUsageRunnerForTesting(coalescingRunner, false);
        activateFixtureIde();

        // Failed CLI when 0 accounts exist (`summary: null`) must NOT switch account key to `unverified_cli`!
        const failedPromise = calibrateIdeAgyUsage({ privacyMasked: false });
        resolveCoalesced!({
            ok: false,
            status: 'binary_not_found',
            trigger: 'manual',
            summary: null,
            binaryPath: null,
            durationMs: 5,
            completedAtMs: REF_NOW,
            cooldownRemainingMs: 0,
            cachedFromAtMs: null,
            accountVerified: false,
            accountScope: 'unverified_cli',
            estimatorAccountKey: UNVERIFIED_CLI_ACCOUNT_KEY,
            errorMessage: 'agy not found',
        });
        await failedPromise;
        expect(resolveIdeQuotaCapAccountKey()).toBe('default');

        // Start Caller 1 on Alice (`gen 1`), switch to Bob (`gen 2`), coalesce Caller 2 onto the SAME in-flight run!
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.90, 0.90),
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        });
        const caller1 = calibrateIdeAgyUsage({ privacyMasked: false });
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.85, 0.85),
            userInfo: { email: 'bob@corp.example', name: 'Bob', planName: 'Ultra', userTierName: 'Ultra' } as UserStatusInfo,
        });
        const caller2 = calibrateIdeAgyUsage({ privacyMasked: false });

        resolveCoalesced!({
            ok: true,
            status: 'ok',
            trigger: 'manual',
            summary: makeQuotaSummary(0.10, 0.20),
            binaryPath: '/usr/local/bin/agy',
            durationMs: 80,
            completedAtMs: REF_NOW + 80,
            cooldownRemainingMs: 10_000,
            cachedFromAtMs: REF_NOW + 80,
            accountVerified: true,
            accountScope: 'cli_explicit_email',
            estimatorAccountKey: 'bob@corp.example',
        });
        const [res1, res2] = await Promise.all([caller1, caller2]);
        expect(res1.status).toBe('aborted');
        expect(res2.status).toBe('aborted');
        expect(getIdeQuotaCapEstimator().getActiveCycle({
            account: 'bob@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.85, 5);
    });

    it('#39.26 (P2): emits data-agy-cooldown-until, arms client timer on mount to re-enable cached disabled button, and checkpoints estimator on dispose', async () => {
        const nowSnap = Date.now();
        const gridHtml = buildModelQuotaGrid(makeModelConfigs(0.85, 0.90), {
            agyUsageCliStatus: {
                inFlight: false,
                cooldownRemainingMs: 4_000,
                lastStatus: 'ok',
                lastRunAtMs: nowSnap - 6_000,
                lastSuccessAtMs: nowSnap - 6_000,
            },
            nowMs: nowSnap,
        });
        expect(gridHtml).toContain('data-agy-cooldown-ms="4000"');
        expect(gridHtml).toContain(`data-agy-cooldown-until="${nowSnap + 4_000}"`);

        // Mount Webview client against SSR-disabled `#calibrateAgyUsageBtn` from a cached snapshot and verify scheduled timer re-enables it!
        const doc = new MiniWebviewDoc();
        doc.body.setAttribute('data-acm-surface', 'app-sidecar');
        doc.body.setAttribute('data-lang', 'en');
        doc.body.setAttribute('data-primary-lang', 'en');
        doc.body.setAttribute('data-view-lang', 'en');
        doc.body.setAttribute('data-active-tab', 'models');
        doc.body.setAttribute('data-privacy-default', 'true');
        doc.body.setAttribute('data-privacy-masked', 'true');

        const main = doc.createElement('main');
        main.setAttribute('id', 'monitor-content');
        const modelsPane = doc.createElement('div');
        modelsPane.setAttribute('id', 'tab-models');
        const calBtn = doc.createElement('button');
        calBtn.setAttribute('id', 'calibrateAgyUsageBtn');
        calBtn.setAttribute('data-action', 'calibrateAgyUsage');
        calBtn.setAttribute('disabled', '');
        calBtn.setAttribute('data-agy-cooldown-ms', '3000');
        calBtn.setAttribute('data-agy-cooldown-until', String(Date.now() + 3000));
        modelsPane.appendChild(calBtn);
        main.appendChild(modelsPane);
        doc.body.appendChild(main);

        const scheduledTimers: Array<{ cb: () => void; ms: number }> = [];
        const win: Record<string, any> = {
            document: doc,
            Element: MiniWebviewEl,
            Node: MiniWebviewEl,
            innerWidth: 960,
            innerHeight: 720,
            scrollY: 0,
            scrollTo: () => {},
            location: { origin: 'http://127.0.0.1:5000', href: 'http://127.0.0.1:5000/', search: '', hash: '' },
            navigator: { clipboard: { writeText: async () => {} } },
            requestAnimationFrame: (cb: () => void) => cb(),
            setTimeout: (cb: () => void, ms: number) => {
                scheduledTimers.push({ cb, ms });
                return scheduledTimers.length;
            },
            clearTimeout: () => {},
            acquireVsCodeApi: () => ({ getState: () => ({}), setState: () => {}, postMessage: () => {} }),
            addEventListener: () => {},
            removeEventListener: () => {},
        };
        win.window = win;
        vi.stubGlobal('window', win);
        vi.stubGlobal('document', doc);
        vi.stubGlobal('Element', MiniWebviewEl);
        vi.stubGlobal('Node', MiniWebviewEl);
        vi.stubGlobal('setTimeout', win.setTimeout);
        vi.stubGlobal('clearTimeout', win.clearTimeout);

        const script = getScript({ buildId: 'test-cooldown-mount' });
        const marker = 'mountWebviewClient(';
        const cfgJson = script.slice(script.lastIndexOf(marker) + marker.length, script.lastIndexOf(');})();'));
        const handle = mountWebviewClient(JSON.parse(cfgJson));

        expect(calBtn.disabled).toBe(true);
        const cooldownTimer = scheduledTimers.find(t => t.ms >= 2500 && t.ms <= 3500);
        expect(cooldownTimer).toBeDefined();

        // Simulate cooldown expiry and fire timer
        calBtn.setAttribute('data-agy-cooldown-until', String(Date.now() - 100));
        cooldownTimer!.cb();
        expect(calBtn.disabled).toBe(false);
        expect(calBtn.hasAttribute('data-agy-cooldown-until')).toBe(false);
        handle.unmount();
        vi.unstubAllGlobals();

        // Also verify `dispose()` checkpoints estimator `lastObservedAtMs` to disk
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'dispose-checkpoint.json');
        let clockMs = REF_NOW;
        const ls: LSInfo = { pid: 55, port: 55555, csrfToken: 't', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        const rt = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => clockMs,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.85, 0.90),
                    userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => makeQuotaSummary(0.85, 0.90),
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
            },
        });
        await requestFixtureRefresh(rt);
        // Unflushed in-memory estimator mutation before clean shutdown -> persisted by `dispose()`!
        rt.getQuotaCapEstimator().pinBaseline(
            { account: 'alice@corp.example', pool: 'gemini', window: '5h' },
            { impliedCapUsd: 64 },
            clockMs + 60_000,
        );
        await rt.dispose();

        const verifyDisk = new DurableState(statePath);
        expect(verifyDisk.getQuotaCapState().pinnedBaselines['alice@corp.example|gemini|5h']?.impliedCapUsd).toBe(64);
        await verifyDisk.dispose();
    });

    it('#39.27 (P2): intersects selectedDates with explicit rangeStart/rangeEnd and redacts JSON values without corrupting quotaPoolCaps key when user name is Cap', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'cal-39-27.json');

        const seedDurable = new DurableState(statePath);
        await seedDurable.globalBucket().update(
            'dailyStoreState',
            makeSeededDailyStoreState(['2026-12-01', '2026-12-02', '2026-12-03'], 'cap@corp.example', 'app'),
        );
        await seedDurable.flush();
        await seedDurable.dispose();

        const ls: LSInfo = { pid: 66, port: 56666, csrfToken: 't', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        const runtime = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.90, 0.90),
                    // User's display name is literally `"Cap"` — must NEVER corrupt `"quotaPoolCaps"` or `"impliedCapUsd"` JSON keys!
                    userInfo: { email: 'cap@corp.example', name: 'Cap', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => makeQuotaSummary(0.90, 0.95),
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
            },
        });
        seedCalibratedAccount(runtime.getQuotaCapEstimator(), 'cap@corp.example', 'gemini', 45);
        await requestFixtureRefresh(runtime);

        const expRes = await runtime.handleAction({
            command: 'calendarExportJson',
            selectedDates: ['2026-12-01', '2026-12-02', '2026-12-03'],
            rangeStart: '2026-12-02',
            rangeEnd: '2026-12-03',
        });
        expect(expRes.ok).toBe(true);
        const parsed = JSON.parse(String(expRes.content));
        // Intersected `selectedDates` with `2026-12-02..2026-12-03` -> strictly 2 days!
        expect(parsed.summary.activeDays).toBe(2);
        expect(parsed.days.map((d: { date: string }) => d.date)).toEqual(['2026-12-02', '2026-12-03']);
        // JSON property keys `"quotaPoolCaps"` & `"impliedCapUsd"` stay 100% intact while raw email is scrubbed!
        expect(parsed.summary.quotaPoolCaps).toBeDefined();
        expect(parsed.summary.quotaPoolCaps.gemini.fiveHour.impliedCapUsd).toBeCloseTo(45, 4);
        expect(String(expRes.content)).not.toContain('cap@corp.example');
        await runtime.dispose();
    });

    it('#39.28 (P2): declares resource scope on statusBar.showQuotaValue, passes folder resourceUri to getConfiguration, and preserves explicit user settings on passive startup hydration', async () => {
        const pkgJson = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8'));
        expect(pkgJson.contributes.configuration.properties['antigravityContextMonitor.statusBar.showQuotaValue'].scope).toBe('resource');

        const folderUri = vscode.Uri.file('/workspace/folder-a');
        (vscode.workspace as unknown as { workspaceFolders?: Array<{ uri: vscode.Uri }> }).workspaceFolders = [{ uri: folderUri }];

        let capturedScopeUri: unknown;
        const updatedKeys: Array<[string, unknown]> = [];
        vi.spyOn(vscode.workspace, 'getConfiguration').mockImplementation((_section?: string, scope?: unknown) => {
            if (scope !== undefined) { capturedScopeUri = scope; }
            return {
                get: <T>(key: string, fallback?: T) => {
                    if (key === 'showQuotaValue') { return true as T; }
                    if (key === 'statusBar.showQuotaValue') { return false as T; }
                    return fallback as T;
                },
                inspect: <T>(key: string) => {
                    if (key === 'statusBar.showQuotaValue') {
                        return {
                            key,
                            defaultValue: false as unknown as T,
                            globalValue: false as unknown as T,
                            workspaceFolderValue: (scope === folderUri ? false : undefined) as unknown as T,
                        };
                    }
                    return undefined;
                },
                update: async (k: string, v: unknown) => { updatedKeys.push([k, v]); },
            } as unknown as vscode.WorkspaceConfiguration;
        });

        expect(resolveIdeEffectiveShowQuotaValue()).toEqual({
            panelShowQuotaValue: true,
            statusBarShowQuotaValue: false,
        });
        expect(capturedScopeUri).toBe(folderUri);

        // Passive startup hydration with `statusBarShowQuotaValue: true` on disk must NOT overwrite explicit `globalValue: false`!
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'startup-mirror-39-28.json');
        const seed = new DurableState(statePath);
        await seed.patchAppSettingsWithReceipt({ showQuotaValue: true, statusBarShowQuotaValue: true });
        await seed.flush();
        await seed.dispose();

        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = statePath;
        updatedKeys.length = 0;
        activateFixtureIde();
        expect(updatedKeys.some(([k]) => k === 'statusBar.showQuotaValue')).toBe(false);
    });

    it('#39.29 & #39.30a–c (P2): assigns single isCurrentSessionModel owner, suppresses conflicting statusline $, isolates inactive Account B modelConfigs/cards, and rolls back failed IDE pin/unpin commits', async () => {
        // 1. #39.29a: At most ONE pool has `isCurrentSessionModel: true` in `buildOverlayPayload`
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const ls: LSInfo = { pid: 99, port: 59999, csrfToken: 't', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        const statePath = path.join(tmp, 'r2-39-29-30.json');

        const seed = new DurableState(statePath);
        await seed.globalBucket().update('accountSnapshots', [{
            email: 'bob@corp.example',
            name: 'Bob',
            planName: 'Ultra',
            tierName: 'Ultra',
            earliestResetTime: RESET_5H,
            allResetTimes: [RESET_5H],
            resetPools: [],
            isActive: false,
            lastSeen: '2026-12-04T05:00:00.000Z',
        }]);
        await seed.flush();
        await seed.dispose();

        const sidecar = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: [
                        ...makeModelConfigs(0.80, 0.90),
                        {
                            model: 'MODEL_PLACEHOLDER_M21',
                            modelId: 'gemini-3-1-flash-image',
                            label: 'Gemini 3.1 Flash Image',
                            supportsImages: true,
                            allowedTiers: [],
                            quotaInfo: { remainingFraction: 0.45, resetTime: '2026-12-04T09:00:00.000Z' },
                        },
                    ],
                    userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => makeQuotaSummary(0.80, 0.92, 0.90, 0.95),
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [{
                    cascadeId: 'conv-img',
                    trajectoryId: 'traj-img',
                    summary: 'Image Session',
                    stepCount: 2,
                    status: 'CASCADE_RUN_STATUS_IDLE',
                }],
                getContextUsage: async () => ({
                    cascadeId: 'conv-img',
                    title: 'Image Session',
                    model: 'MODEL_PLACEHOLDER_M21',
                    modelDisplayName: 'Gemini 3.1 Flash Image',
                    contextUsed: 10_000,
                    contextLimit: 128_000,
                    usagePercent: 7.8,
                    stepCount: 2,
                    lastModifiedTime: '2026-12-04T05:59:00.000Z',
                    status: 'CASCADE_RUN_STATUS_IDLE',
                    isEstimated: false,
                    totalOutputTokens: 200,
                    totalToolCallOutputTokens: 0,
                    imageGenStepCount: 1,
                    compressionDetected: false,
                    checkpointCompressionDrop: 0,
                    hasGaps: false,
                }),
                fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
                fetchTrajectoryGeneratorMetadataResult: async () => ({ ok: true, metadata: [] }),
            },
        });
        await requestFixtureRefresh(sidecar);
        const overlayPayload = sidecar.buildOverlayPayload(REF_NOW);
        expect(overlayPayload.quotaPools.filter(p => p.isCurrentSessionModel).length).toBe(1);

        // 2. #39.29b: Conflicting top-level `quota_pct` (20) vs `quota_remaining_fraction` (0.90) suppresses derived `$`
        const conflictLine = formatStatusLine({
            model: { display_name: 'Gemini 4 Neon' },
            context_window: { context_window_size: 200_000, used_tokens: 20_000 },
            cost: { total_usd: 0.4 },
            quota_pct: 20,
            quota_remaining_fraction: 0.90,
            implied_cap_usd: 100,
        }, { showQuotaValue: true, color: false });
        expect(conflictLine).toContain('Q 20%');
        expect(conflictLine).not.toContain('$90');
        expect(conflictLine).not.toContain('$20');

        // 3. #39.30a: Selecting inactive `bob@corp.example` clears `modelConfigs` in `getState()` & `getSnapshot()`
        const selBob = await sidecar.handleAction({ command: 'selectAccount', email: 'bob@corp.example' });
        expect(selBob.ok).toBe(true);
        expect(sidecar.getState().modelConfigs).toEqual([]);
        const bobSnap = await sidecar.getSnapshot({ viewMode: 'sidebar', subject: fixturePanel });
        expect((bobSnap.data as { modelConfigs: unknown[] }).modelConfigs).toEqual([]);
        await sidecar.dispose();

        // 4. #39.30b: `buildAccountStatusPanel` matches `quotaCapSummary.account` to `snap` (never rendering Bob's summary on active Alice's card!)
        const bobEst = new QuotaCapEstimator();
        bobEst.pinBaseline({ account: 'bob@corp.example', pool: 'gemini', window: '5h' }, { impliedCapUsd: 95 }, REF_NOW);
        const bobSummary = buildQuotaCapUiSummary(bobEst, { account: 'bob@corp.example', privacyMasked: false });
        const panelHtml = buildAccountStatusPanel(
            [
                {
                    email: 'alice@corp.example',
                    accountHandle: 'acct_alice',
                    name: 'Alice',
                    planName: 'Pro',
                    tierName: 'Pro',
                    earliestResetTime: RESET_5H,
                    allResetTimes: [RESET_5H],
                    resetPools: [],
                    isActive: true,
                    lastSeen: '2026-12-04T05:59:00.000Z',
                },
                {
                    email: 'bob@corp.example',
                    accountHandle: 'acct_bob',
                    name: 'Bob',
                    planName: 'Ultra',
                    tierName: 'Ultra',
                    earliestResetTime: RESET_5H,
                    allResetTimes: [RESET_5H],
                    resetPools: [],
                    isActive: false,
                    lastSeen: '2026-12-04T05:00:00.000Z',
                },
            ],
            {},
            { privacyMasked: false, quotaCapSummary: bobSummary },
        );
        // Split cards by `data-account-id` / email order: Alice is first card, Bob is second card -> `~$95.00` appears ONLY once (on Bob)!
        expect(panelHtml.split('~$95.00').length - 1).toBe(1);

        // 5. #39.30c: IDE `pinIdeQuotaCapBaseline` & `unpinIdeQuotaCapBaseline` roll back in-memory estimator + DurableState when flush fails!
        const ideFailStatePath = path.join(tmp, 'ide-pin-rollback-39-30c.json');
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = ideFailStatePath;
        activateFixtureIde();
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.90, 0.90),
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        });

        const flushSpy = vi.spyOn(DurableState.prototype, 'flush').mockResolvedValue({
            committed: false,
            error: 'Simulated EACCES disk write failure',
            retryScheduled: false,
        } as never);

        const failedPin = await pinIdeQuotaCapBaseline('gemini', '5h', 77);
        expect(failedPin.ok).toBe(false);
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })).toBeNull();

        // Restore real flush, pin $77 cleanly, then simulate flush failure on `unpinIdeQuotaCapBaseline` -> $77 remains pinned!
        flushSpy.mockRestore();
        const okPin = await pinIdeQuotaCapBaseline('gemini', '5h', 77);
        expect(okPin.ok).toBe(true);

        const failUnpinSpy = vi.spyOn(DurableState.prototype, 'flush').mockResolvedValue({
            committed: false,
            error: 'Simulated EACCES disk write failure on unpin',
            retryScheduled: false,
        } as never);
        const failedUnpin = await unpinIdeQuotaCapBaseline('gemini', '5h');
        expect(failedUnpin.ok).toBe(false);
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.impliedCapUsd).toBe(77);
        failUnpinSpy.mockRestore();
    });

    it('#R3.2, #R3.3 & #R3.4a-c (P1 — SEC-04): strips empty quotaCapsByPool, masks acct_*@ emails, re-evaluates privacy mask AFTER await, and scrubs quotaSummary descriptions & dynamic JSON keys', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);

        // 1. #R3.2 (Sidecar & IDE) + #R3.4b (`quotaSummary` descriptions & custom displayNames) + #R3.4a (post-await mask flip)
        const statePath = path.join(tmp, 'r3-privacy.json');
        const seed = new DurableState(statePath);
        const accounts = [{
            email: 'bob.secret@corp.example',
            name: 'Bob Secret',
            planName: 'Ultra',
            tierName: 'Ultra',
            earliestResetTime: RESET_5H,
            allResetTimes: [RESET_5H],
            resetPools: [],
            isActive: false,
            lastSeen: '2026-12-04T05:00:00.000Z',
            // Empty-value `quotaCapsByPool` causes `scrubCapMap` to return `undefined` — MUST NOT retain raw key!
            quotaCapsByPool: {
                'bob.secret@corp.example': '   ',
            },
        }];
        await seed.globalBucket().update('accountBillingDays', { 'bob.secret@corp.example': 15 });
        const customDailyState = makeSeededDailyStoreState(['2026-12-04'], 'alice.secret@corp.example', 'app');
        customDailyState.records['2026-12-04'].cycles[0].modelNames = ['alice.secret@corp.example/custom-gpt'];
        customDailyState.records['2026-12-04'].cycles[0].gmModelStats = {
            'alice.secret@corp.example/custom-gpt': {
                calls: 4,
                inputTokens: 10_000,
                outputTokens: 2_000,
                thinkingTokens: 0,
                cacheReadTokens: 30_000,
                cacheCreationTokens: 0,
                credits: 0,
                avgTTFT: 1,
                cacheHitRate: 1,
                estimatedCost: 1.25,
            },
        };
        await seed.flush();
        await seed.dispose();
        supplyPanelData(statePath, { accountSnapshots: accounts, dailyStoreState: customDailyState });

        const customQuotaWithDescriptions: UserQuotaSummary = {
            description: 'Enterprise tenant quota for AcmeSecretOrg (alice.secret@corp.example)',
            groups: [{
                pool: 'gemini',
                displayName: 'AcmeSecretOrg Custom Gemini Pool',
                description: 'Internal org note AcmeSecretOrg',
                fiveHour: {
                    bucketId: 'gemini_5h_alice.secret@corp.example',
                    window: '5h',
                    displayName: 'AcmeSecretOrg 5h Window',
                    description: '5h tenant note AcmeSecretOrg',
                    remainingFraction: 0.80,
                    resetTime: RESET_5H,
                    resetAt: Date.parse(RESET_5H),
                },
                buckets: [{
                    bucketId: 'gemini_5h_alice.secret@corp.example',
                    window: '5h',
                    displayName: 'AcmeSecretOrg 5h Bucket',
                    description: 'Bucket tenant note AcmeSecretOrg',
                    remainingFraction: 0.80,
                    resetTime: RESET_5H,
                    resetAt: Date.parse(RESET_5H),
                }],
            }, {
                displayName: 'AcmeSecretOrg Unpooled Tier',
                fiveHour: {
                    bucketId: 'other_5h',
                    window: '5h',
                    displayName: 'AcmeSecretOrg Special',
                    remainingFraction: 0.65,
                    resetTime: RESET_5H,
                    resetAt: Date.parse(RESET_5H),
                },
                buckets: [],
            }],
        };

        // Direct unit check on `sanitizeQuotaSummaryForPrivacy` & `formatIsolatedAgyQuotaSummaryText`
        const scrubbedQuota = sanitizeQuotaSummaryForPrivacy(customQuotaWithDescriptions, (s) => s.replace(/alice\.secret@corp\.example/gi, 'acct_x'));
        expect(JSON.stringify(scrubbedQuota)).not.toContain('AcmeSecretOrg');
        expect(JSON.stringify(scrubbedQuota)).not.toContain('alice.secret@corp.example');
        expect(scrubbedQuota?.description).toBeUndefined();
        const isolatedMasked = formatIsolatedAgyQuotaSummaryText(customQuotaWithDescriptions, 'remaining', {
            privacyMasked: true,
            redactFn: (s) => s,
        });
        expect(isolatedMasked).not.toContain('AcmeSecretOrg');
        expect(isolatedMasked).toContain('Quota 5h 65%');

        const ls: LSInfo = { pid: 91, port: 59111, csrfToken: 'tok', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        const sidecar = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.80, 0.90),
                    userInfo: { email: 'alice.secret@corp.example', name: 'Alice Secret', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => customQuotaWithDescriptions,
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
            },
        });
        await requestFixtureRefresh(sidecar);
        seedCalibratedAccount(sidecar.getQuotaCapEstimator(), 'alice.secret@corp.example', 'alice.secret@corp.example', 55);

        const maskedSnap = await sidecar.getSnapshot({ viewMode: 'sidebar', privacyMasked: true, subject: fixturePanel });
        const maskedJson = JSON.stringify(maskedSnap);
        for (const privateLabel of ['bob.secret@corp.example', 'alice.secret@corp.example', 'AcmeSecretOrg']) {
            expect.soft(maskedJson.includes(privateLabel), `Masked panel contains ${privateLabel}`).toBe(false);
        }
        const snapAccounts = (maskedSnap.data as { accountSnapshots: AccountSnapshot[] }).accountSnapshots;
        const bobSnap = snapAccounts.find(a => a.planName === 'Ultra');
        expect(bobSnap).toBeDefined();
        expect(bobSnap?.quotaCapsByPool).toBeUndefined();

        // #R3.4c: Masked Calendar JSON export scrubs dynamic keys inside `models` & `quotaPoolCaps` while preserving schema keys
        const jsonExport = await sidecar.handleAction({
            command: 'calendarExportJson',
            selectedDates: ['2026-12-04'],
        });
        expect(jsonExport.ok).toBe(true);
        const exportedJsonStr = String((jsonExport as { content?: string }).content || '');
        expect(exportedJsonStr).not.toContain('alice.secret@corp.example');
        const parsedExport = JSON.parse(exportedJsonStr) as {
            summary: { models: Record<string, unknown>; quotaPoolCaps?: Record<string, unknown> };
            days: Array<{ models: Record<string, unknown> }>;
        };
        expect(parsedExport.summary).toBeDefined();
        expect(parsedExport.days[0]?.models).toBeDefined();
        expect(Object.keys(parsedExport.days[0].models).some(k => k.includes('alice.secret@corp.example'))).toBe(false);
        if (parsedExport.summary.quotaPoolCaps) {
            expect(Object.keys(parsedExport.summary.quotaPoolCaps).some(k => k.includes('alice.secret@corp.example'))).toBe(false);
        }
        await sidecar.dispose();

        const billingFile = path.join(tmp, 'r3-billing.json');
        const billingSeed = new DurableState(billingFile);
        const { quotaCapsByPool: _displayOnly, ...bobAccount } = accounts[0];
        expect((await billingSeed.updateGlobalWithReceipt('accountSnapshots', [bobAccount])).committed).toBe(true);
        billingSeed.dispose();
        const billing = createSidecarRuntimeProvider({ statePath: billingFile, autoStart: false, disableCliScan: true, deps: { discoverLS: async () => null } });

        // #R3.4a: Re-masking `win-1` WHILE `setAccountBillingDay` & `removeAccount` await `durableState.flush()`
        await billing.handleAction({ command: 'setPrivacyMask', windowId: 'win-1', privacyMasked: false });
        let releaseFlush!: () => void;
        const realFlush = billing.getDurableState().flush.bind(billing.getDurableState());
        const gateFlushSpy = vi.spyOn(billing.getDurableState(), 'flush').mockImplementationOnce(async () => {
            await new Promise<void>(r => { releaseFlush = r; });
            return realFlush();
        });
        const pendingBill = billing.handleAction({
            command: 'setAccountBillingDay',
            windowId: 'win-1',
            email: 'bob.secret@corp.example',
            day: 20,
        });
        await Promise.resolve();
        await billing.handleAction({ command: 'setPrivacyMask', windowId: 'win-1', privacyMasked: true });
        releaseFlush();
        const billRes = await pendingBill;
        gateFlushSpy.mockRestore();
        expect(billRes.ok).toBe(true);
        expect(JSON.stringify(billRes)).not.toContain('bob.secret@corp.example');

        await billing.handleAction({ command: 'setPrivacyMask', windowId: 'win-1', privacyMasked: false });
        let releaseRemoveFlush!: () => void;
        const gateRemoveSpy = vi.spyOn(billing.getDurableState(), 'flush').mockImplementationOnce(async () => {
            await new Promise<void>(r => { releaseRemoveFlush = r; });
            return realFlush();
        });
        const pendingRemove = billing.handleAction({
            command: 'removeAccount',
            windowId: 'win-1',
            email: 'bob.secret@corp.example',
        });
        await Promise.resolve();
        await billing.handleAction({ command: 'setPrivacyMask', windowId: 'win-1', privacyMasked: true });
        releaseRemoveFlush();
        const removeRes = await pendingRemove;
        gateRemoveSpy.mockRestore();
        expect(removeRes.ok).toBe(true);
        expect(JSON.stringify(removeRes)).not.toContain('bob.secret@corp.example');
        await billing.dispose();

        // 2. #R3.2 & #R3.3 (IDE Webview): `acct_ops@company.com` email is NEVER bypassed by `.startsWith('acct_')`,
        // and empty `quotaCapsByPool` is stripped on masked snapshots!
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = path.join(tmp, 'ide-r3-acct-prefix.json');
        const acctPrefixRunner = createAgyUsageCliRunner({
            explicitBinaryPath: '/usr/local/bin/agy',
            existsSync: () => true,
            isExecutableFile: () => true,
            execFileImpl: (_f, _a, _o, cb) => {
                cb(null, makeAgyUsageCliStdout(0.80, 0.90, undefined, undefined, 'acct_ops@company.com'), '');
            },
        });
        setIdeAgyUsageRunnerForTesting(acctPrefixRunner, false);
        activateFixtureIde();
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.80, 0.90),
            userInfo: { email: 'acct_ops@company.com', name: 'Ops Team', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        });

        let webviewReceiver: ((msg: Record<string, unknown>) => Promise<void>) | null = null;
        const posted: Array<Record<string, unknown>> = [];
        let ideHtml = '';
        vi.spyOn(vscode.window, 'createWebviewPanel').mockImplementation(() => ({
            webview: {
                get html() { return ideHtml; },
                set html(v: string) { ideHtml = v; },
                postMessage: async (msg: Record<string, unknown>) => { posted.push(msg); return true; },
                onDidReceiveMessage: (cb: (msg: Record<string, unknown>) => Promise<void>) => {
                    webviewReceiver = cb;
                    return { dispose: () => {} };
                },
                asWebviewUri: (u: vscode.Uri) => u,
                cspSource: 'vscode-webview://test',
            },
            reveal: () => {},
            onDidDispose: (cb: () => void) => { panelDisposers.push(cb); return { dispose: () => {} }; },
            onDidChangeViewState: () => ({ dispose: () => {} }),
            visible: true,
        } as unknown as vscode.WebviewPanel));

        showMonitorPanel({
            currentUsage: null,
            allTrajectoryUsages: [],
            modelConfigs: makeModelConfigs(0.80, 0.90),
            userInfo: { email: 'acct_ops@company.com', name: 'Ops Team', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
            accountSnapshots: [{
                email: 'acct_ops@company.com',
                name: 'Ops Team',
                planName: 'Pro',
                tierName: 'Pro',
                earliestResetTime: RESET_5H,
                allResetTimes: [RESET_5H],
                resetPools: [],
                isActive: true,
                lastSeen: '2026-12-04T05:00:00.000Z',
                quotaCapsByPool: { 'acct_ops@company.com': '   ' },
            }],
            quotaSummary: customQuotaWithDescriptions,
            quotaCapSummary: getIdeQuotaCapSummary({ privacyMasked: true }),
            quotaCapEstimator: getIdeQuotaCapEstimator(),
        });
        expect(ideHtml).not.toContain('acct_ops@company.com');
        expect(ideHtml).not.toContain('AcmeSecretOrg');

        posted.length = 0;
        await webviewReceiver!({ command: 'calibrateAgyUsage' });
        const calMsg = posted.find(m => m.command === 'calibrateAgyUsageResult');
        expect(calMsg).toBeDefined();
        expect(JSON.stringify(calMsg)).not.toContain('acct_ops@company.com');
    });

    it('#R3.5, #R3.11b & #R3.13a-b (P1/P2): keeps unidentified backend configs display-only, isolates named $ cap from unverified CLI %, prefers newer CLI fallback on LS outage, clears on binary_not_found, and rolls back only failed series on concurrent pins', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);

        // 1. #R3.5 + #R3.13a-b in App Sidecar
        let clockMs = REF_NOW;
        let currentUserInfo: UserStatusInfo | null = {
            email: 'alice@corp.example',
            name: 'Alice',
            planName: 'Pro',
            userTierName: 'Pro',
            availableCredits: [],
        } as unknown as UserStatusInfo;
        let currentConfigs = makeModelConfigs(0.90, 0.90);
        let lsQuota: UserQuotaSummary | null = makeQuotaSummary(0.90, 0.95);
        let cliMode: 'ok_20pct' | 'binary_not_found' = 'ok_20pct';
        const ls: LSInfo = { pid: 101, port: 50101, csrfToken: 'tok', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };

        const sidecar = createSidecarRuntimeProvider({
            statePath: path.join(tmp, 'r3-sidecar-5-13.json'),
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => clockMs,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: currentConfigs,
                    userInfo: currentUserInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => lsQuota,
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
                agyUsageRunner: {
                    isRunning: () => false,
                    getStatus: () => ({
                        inFlight: false,
                        lastSuccessAtMs: null,
                        lastAutoAttemptAtMs: null,
                        lastManualAttemptAtMs: null,
                        autoCooldownRemainingMs: 0,
                        manualCooldownRemainingMs: 0,
                        lastStatus: cliMode === 'binary_not_found' ? 'binary_not_found' : 'ok',
                        lastBinaryPath: cliMode === 'binary_not_found' ? null : '/usr/local/bin/agy',
                    }),
                    run: async (): Promise<AgyUsageRunResult> => {
                        if (cliMode === 'binary_not_found') {
                            return {
                                ok: false,
                                status: 'binary_not_found',
                                trigger: 'manual',
                                summary: null,
                                binaryPath: null,
                                durationMs: 5,
                                completedAtMs: clockMs,
                                cooldownRemainingMs: 0,
                                cachedFromAtMs: null,
                                accountVerified: false,
                                accountScope: 'unverified_cli',
                                estimatorAccountKey: UNVERIFIED_CLI_ACCOUNT_KEY,
                                errorMessage: 'agy binary not found',
                            };
                        }
                        return {
                            ok: true,
                            status: 'ok',
                            trigger: 'manual',
                            summary: makeQuotaSummary(0.20, 0.25),
                            binaryPath: '/usr/local/bin/agy',
                            durationMs: 12,
                            completedAtMs: clockMs,
                            cooldownRemainingMs: 10_000,
                            cachedFromAtMs: clockMs,
                            accountVerified: false,
                            accountScope: 'unverified_cli',
                            estimatorAccountKey: UNVERIFIED_CLI_ACCOUNT_KEY,
                        };
                    },
                },
            },
        });

        seedCalibratedAccount(sidecar.getQuotaCapEstimator(), 'alice@corp.example', 'gemini', 100);
        // Also seed a calibrated 7d $100 cap on Alice (where `configs` has NO 7d fraction, so ONLY `quotaSummary` supplies 7d!)
        sidecar.getQuotaCapEstimator().observe({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '7d',
            remainingFraction: 1.0,
            resetEpoch: Date.parse(RESET_7D),
            isFreshReset: true,
            observedAtMs: REF_NOW - 1_800_000,
        });
        sidecar.getQuotaCapEstimator().observe({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '7d',
            remainingFraction: 0.95,
            resetEpoch: Date.parse(RESET_7D),
            observedAtMs: REF_NOW - 600_000,
            costUsdDelta: 5,
            localCallCount: 5,
            inputTokensDelta: 20_000,
            cacheReadTokensDelta: 80_000,
            outputTokensDelta: 4_000,
            dominantModelHint: 'gemini-4-neon',
        });
        await requestFixtureRefresh(sidecar);
        await sidecar.handleAction({ command: 'updateAppSettings', patch: { showQuotaValue: true } });

        // Simulate LS quota outage (`lsQuota = null` while `cachedQuotaSummary` still holds pre-outage `0.90` / `0.95`!)
        // and run unverified CLI returning `0.20` (5h) / `0.25` (7d) on a different unverified account!
        lsQuota = null;
        clockMs += 30_000;
        await requestFixtureRefresh(sidecar);
        await sidecar.handleAction({ command: 'calibrateAgyUsage' });

        // #R3.13b: Display `quotaSummary` prefers newer `unverifiedCliQuotaSummary` (`0.20` / `0.25`) over stale pre-outage `cachedQuotaSummary` (`0.90` / `0.95`)!
        expect(sidecar.getState().quotaSummary?.groups[0]?.fiveHour?.remainingFraction).toBeCloseTo(0.20, 5);
        const geminiOverlayPool = sidecar.buildOverlayPayload(clockMs).quotaPools.find(p => p.poolKey.includes('gemini'));
        expect(geminiOverlayPool?.weeklyRemainingPct).toBeCloseTo(25, 5);
        // #R3.13a: Alice's `$100` cap is NEVER multiplied by unverified CLI's `20%` (`~$20.00`) or `25%` (`~$25.00`)!
        // It uses Alice's verified `0.90` (`~$90.00`) on 5h and `0.95` (`~$95.00`) on 7d!
        expect(sidecar.getState().quotaCapSummary?.pools.gemini?.fiveHour.projection.impliedRemainingUsd).toBeCloseTo(90, 2);
        expect(sidecar.getState().quotaCapSummary?.pools.gemini?.weekly.projection.impliedRemainingUsd).toBeCloseTo(95, 2);

        // #R3.13b: `binary_not_found` clears stale `unverifiedCliQuotaSummary`!
        cliMode = 'binary_not_found';
        clockMs += 15_000;
        await sidecar.handleAction({ command: 'calibrateAgyUsage' });
        expect(sidecar.getState().quotaSummary?.groups[0]?.fiveHour?.remainingFraction).toBeCloseTo(0.90, 5);

        // #R3.5 (App Sidecar): Unidentified backend (`userInfo: null`, `configs` at `0.15`) stays display-only and NEVER writes `0.15` into Alice's estimator!
        currentUserInfo = null;
        currentConfigs = makeModelConfigs(0.15, 0.15);
        clockMs += 30_000;
        await requestFixtureRefresh(sidecar);
        expect(sidecar.getQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).not.toBeCloseTo(0.15, 5);

        // #R3.11b (App Sidecar): Concurrent `pin` on `gemini` (succeeds) + `pin` on `premium` (fails flush) preserves `gemini` pin!
        currentUserInfo = { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro', availableCredits: [] } as unknown as UserStatusInfo;
        currentConfigs = makeModelConfigs(0.85, 0.85);
        clockMs += 10_000;
        await requestFixtureRefresh(sidecar);

        const realSidecarFlush = sidecar.getDurableState().flush.bind(sidecar.getDurableState());
        let flushCallIdx = 0;
        const selectiveFlushSpy = vi.spyOn(sidecar.getDurableState(), 'flush').mockImplementation(async () => {
            flushCallIdx++;
            if (flushCallIdx === 2) {
                return { committed: false, error: 'Simulated second pin disk failure', retryScheduled: false } as never;
            }
            return realSidecarFlush();
        });
        const [pinGeminiRes, pinPremiumRes] = await Promise.all([
            sidecar.handleAction({ command: 'pinQuotaCapBaseline', pool: 'gemini', window: '5h', impliedCapUsd: 105 }),
            sidecar.handleAction({ command: 'pinQuotaCapBaseline', pool: 'premium', window: '5h', impliedCapUsd: 210 }),
        ]);
        selectiveFlushSpy.mockRestore();
        expect(pinGeminiRes.ok).toBe(true);
        expect(pinPremiumRes.ok).toBe(false);
        expect(sidecar.getQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.impliedCapUsd).toBe(105);
        expect(sidecar.getQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@corp.example',
            pool: 'premium',
            window: '5h',
        })).toBeNull();
        await sidecar.dispose();

        // 2. #R3.5 & #R3.11b in IDE (`extension.ts`)
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = path.join(tmp, 'r3-ide-5-11.json');
        activateFixtureIde();
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.88, 0.88),
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        });
        expect(getIdeQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.88, 5);

        // Simulate LS switch (`invalidateLiveModelMetadata`) followed by unidentified `GetUserStatus` (`userInfo: null`, `configs` at `0.12`)!
        invalidateLiveModelMetadata();
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.12, 0.12),
            userInfo: null,
        });
        expect(getIdeQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.88, 5);

        // Re-verify Alice and test concurrent IDE pins where #1 (`gemini`) succeeds and #2 (`premium`) fails flush!
        applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.86, 0.86),
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        });
        const origProtoFlush = DurableState.prototype.flush;
        const ideSelectiveSpy = vi.spyOn(DurableState.prototype, 'flush').mockImplementation(async function (this: DurableState) {
            if (this.getQuotaCapState().pinnedBaselines['alice@corp.example|premium|5h']?.impliedCapUsd === 130) {
                return { committed: false, error: 'Simulated IDE second pin failure', retryScheduled: false } as never;
            }
            return origProtoFlush.call(this);
        });
        const [idePinA, idePinB] = await Promise.all([
            pinIdeQuotaCapBaseline('gemini', '5h', 65),
            pinIdeQuotaCapBaseline('premium', '5h', 130),
        ]);
        ideSelectiveSpy.mockRestore();
        expect(idePinA.ok).toBe(true);
        expect(idePinB.ok).toBe(false);
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.impliedCapUsd).toBe(65);
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@corp.example',
            pool: 'premium',
            window: '5h',
        })).toBeNull();
    });

    it('#R3.14b, #R3.15, #R3.16 & #R3.17 (P2): ignores stale resetEpoch overrideFrac, handles one-sided selectedDates range, suppresses 0% positive $ in agy-statusline, and isolates inactive account userInfo & /context report', async () => {
        // 1. #R3.14b: Stale `overrideFrac` from an older `resetTime` (`< activeCycle.resetEpoch - 10m`) is ignored in `buildQuotaCapUiSummary`
        const est = new QuotaCapEstimator();
        seedCalibratedAccount(est, 'alice@corp.example', 'gemini', 100);
        // Advance Alice's active cycle to a NEW `resetEpoch` (`+5h`) at `0.90` (`~$90` remaining)
        const newerEpoch = Date.parse('2026-12-04T15:00:00.000Z');
        est.observe({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
            remainingFraction: 0.90,
            resetEpoch: newerEpoch,
            isFreshReset: true,
            observedAtMs: REF_NOW,
        });
        // Pass stale `quotaSummary` carrying the OLD `RESET_5H` (`10:00Z`, 5 hours behind `15:00Z`) at `0.15`!
        const summaryWithStaleOverride = buildQuotaCapUiSummary(est, {
            account: 'alice@corp.example',
            quotaSummary: makeQuotaSummary(0.15, 0.95),
            privacyMasked: false,
            showQuotaValue: true,
        });
        expect(summaryWithStaleOverride.pools.gemini.fiveHour.projection.remainingFraction).toBeCloseTo(0.90, 5);
        expect(summaryWithStaleOverride.pools.gemini.fiveHour.projection.impliedRemainingUsd).toBeCloseTo(90, 2);

        // 2. #R3.15: One-sided `rangeStart` or `rangeEnd` with `selectedDates` filters properly in `buildCalendarExportData`
        const calStore = new DailyStore(365);
        calStore.restoreSnapshot(makeSeededDailyStoreState(['2026-12-01', '2026-12-02', '2026-12-03'], 'alice@corp.example', 'app'));
        const onlyEndExport = buildCalendarExportData(calStore, 2026, 12, {
            selectedDates: ['2026-12-01', '2026-12-02', '2026-12-03'],
            rangeEnd: '2026-12-02',
            now: REF_NOW,
        });
        expect(onlyEndExport.meta.rangeStart).toBe('2026-12-02');
        expect(onlyEndExport.meta.rangeEnd).toBe('2026-12-02');
        const onlyStartExport = buildCalendarExportData(calStore, 2026, 12, {
            selectedDates: ['2026-12-01', '2026-12-02', '2026-12-03'],
            rangeStart: '2026-12-02',
            now: REF_NOW,
        });
        expect(onlyStartExport.meta.rangeStart).toBe('2026-12-02');
        expect(onlyStartExport.meta.rangeEnd).toBe('2026-12-02');

        // 3. #R3.16: `agy-statusline` NEVER shows `0%` alongside positive remaining dollars (e.g. `~$1.40`)!
        const mismatchZeroPctLine = formatStatusLine(
            {
                model: 'Claude Sonnet 4.6',
                context_used: 20_000,
                context_window_size: 200_000,
                quota_pct: 0,
                quota_remaining_fraction: 0.014,
                quota_cap_usd: 100,
            } as AgyStatusLinePayload,
            { showQuotaValue: true, noColor: true, maxWidth: 120 },
        );
        expect(mismatchZeroPctLine).toContain('Q 0%');
        expect(mismatchZeroPctLine).not.toContain('$1.40');

        const tinyFracBucketLine = formatStatusLine(
            {
                model: 'Claude Sonnet 4.6',
                context_used: 20_000,
                context_window_size: 200_000,
                quota: {
                    premium_5h: {
                        remaining_fraction: 0.004,
                        cap_usd: 350,
                    },
                },
            } as AgyStatusLinePayload,
            { showQuotaValue: true, noColor: true, maxWidth: 120 },
        );
        expect(tinyFracBucketLine).toContain('Q 0%');
        expect(tinyFracBucketLine).not.toContain('$1.40');

        // 4. #R3.17: Selecting inactive Bob in App Sidecar populates `userInfo` from Bob's cached snapshot (never Alice's live `userInfo`/credits)
        // and omits Alice's live pool quotas from `/context` report (`copyContextReport`)!
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'r3-inactive-bob.json');
        supplyPanelData(statePath, { accountSnapshots: [{
            email: 'bob@corp.example',
            name: 'Bob Cached',
            planName: 'Ultra Plan',
            tierName: 'Ultra Tier',
            earliestResetTime: RESET_5H,
            allResetTimes: [RESET_5H],
            resetPools: [],
            isActive: false,
            lastSeen: '2026-12-04T04:00:00.000Z',
            credits: [{ creditType: 'FLEX', creditAmount: 42 }],
        }] });

        const ls: LSInfo = { pid: 102, port: 50102, csrfToken: 'tok', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        const sidecar = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                discoverLS: async () => ls,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.77, 0.88),
                    userInfo: {
                        email: 'alice@corp.example',
                        name: 'Alice Live',
                        planName: 'Free Plan',
                        userTierName: 'Free Tier',
                        availableCredits: [{ creditType: 'AI_CREDITS', creditAmount: 9999, minimumCreditAmountForUsage: 0 }],
                    } as unknown as UserStatusInfo,
                } as FullUserStatus),
                fetchUserQuotaSummary: async () => makeQuotaSummary(0.77, 0.88),
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
            },
        });
        await requestFixtureRefresh(sidecar);
        const selBob = await sidecar.handleAction({ command: 'selectAccount', email: 'bob@corp.example' });
        expect(selBob.ok).toBe(true);

        expect((await sidecar.handleAction({ command: 'setPrivacyMask', windowId: projectionWindowId(fixturePanel), masked: false })).ok).toBe(true);
        const unmaskedBobSnap = await sidecar.getSnapshot({ viewMode: 'sidebar', subject: fixturePanel });
        const bobUserInfo = (unmaskedBobSnap.data as { userInfo: UserStatusInfo | null }).userInfo;
        expect(bobUserInfo?.email).toBe('bob@corp.example');
        expect(bobUserInfo?.name).toBe('Bob Cached');
        expect(bobUserInfo?.planName).toBe('Ultra Plan');
        expect(bobUserInfo?.availableCredits?.[0]?.creditAmount).toBe(42);
        expect(bobUserInfo?.email).not.toBe('alice@corp.example');

        const ctxReportRes = await sidecar.handleAction({ command: 'copyContextReport' });
        expect(ctxReportRes.ok).toBe(true);
        const reportText = String((ctxReportRes.result as { text?: string })?.text || '');
        // Alice's live `77%` / `88%` pool quotas MUST NOT appear in `/context` report when inactive Bob is selected!
        expect(reportText).not.toContain('77%');
        expect(reportText).not.toContain('88%');
        await sidecar.dispose();
    });

    it('#53.15: hides dollar values for positive fractions that round to zero, but shows exact zero', () => {
        // 1. #53.15: `0 < validFrac < 0.005` (`0.004` on `$1,000` cap -> `$4.00`, rounds to `0%`) suppresses `$` completely
        // (neither `$0` nor `$4`), whereas exact `0` (`0.0` on `$1,000` cap) still renders `$0` cleanly!
        const subHalfPctBucketLine = formatStatusLine(
            {
                model: 'Claude Sonnet 4.6',
                context_used: 20_000,
                context_window_size: 200_000,
                quota: {
                    premium_5h: {
                        remaining_fraction: 0.004,
                        cap_usd: 1000,
                    },
                },
            } as AgyStatusLinePayload,
            { showQuotaValue: true, noColor: true, maxWidth: 120 },
        );
        expect(subHalfPctBucketLine).toContain('Q 0%');
        expect(subHalfPctBucketLine).not.toContain('$');

        const subHalfPctTopLine = formatStatusLine(
            {
                model: 'Claude Sonnet 4.6',
                context_used: 20_000,
                context_window_size: 200_000,
                quota_remaining_fraction: 0.004,
                quota_cap_usd: 1000,
            } as AgyStatusLinePayload,
            { showQuotaValue: true, noColor: true, maxWidth: 120 },
        );
        expect(subHalfPctTopLine).toContain('Q 0%');
        expect(subHalfPctTopLine).not.toContain('$');

        const exactZeroBucketLine = formatStatusLine(
            {
                model: 'Claude Sonnet 4.6',
                context_used: 20_000,
                context_window_size: 200_000,
                quota: {
                    premium_5h: {
                        remaining_fraction: 0,
                        cap_usd: 1000,
                    },
                },
            } as AgyStatusLinePayload,
            { showQuotaValue: true, noColor: true, maxWidth: 120 },
        );
        expect(exactZeroBucketLine).toContain('Q 0%');
        expect(exactZeroBucketLine).toContain('$0');
    });

    async function createCloseoutFixture(seedInactive = false) {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        const statePath = path.join(tmp, 'r4-sidecar-closeout.json');
        if (seedInactive) {
            const seed = new DurableState(statePath);
            try {
                await seed.globalBucket().update('accountSnapshots', [{
                    email: 'bob@corp.example', name: 'Bob Cached', planName: 'Ultra Plan', tierName: 'Ultra Tier',
                    earliestResetTime: RESET_5H, allResetTimes: [RESET_5H], resetPools: [], isActive: false, lastSeen: '2026-12-04T04:00:00.000Z',
                }]);
                expect((await seed.flush()).committed).toBe(true);
            } finally { await seed.dispose(); }
        }

        const fixture: { clockMs: number; lsQuota: UserQuotaSummary | null; cliQuota: UserQuotaSummary; currentFullStatus: FullUserStatus } = {
            clockMs: REF_NOW,
            lsQuota: makeQuotaSummary(0.90, 0.95),
            cliQuota: makeQuotaSummary(0.20, 0.25),
            currentFullStatus: {
                ok: true,
                configs: makeModelConfigs(0.90, 0.90),
                userInfo: {
                    email: 'alice@corp.example', name: 'Alice Live', planName: 'Pro Plan', userTierName: 'Pro Tier', availableCredits: [],
                } as unknown as UserStatusInfo,
            },
        };
        const ls: LSInfo = { pid: 205, port: 50205, csrfToken: 'tok', useTls: false, hostname: '127.0.0.1', surface: 'app', source: 'process' };
        const status = vi.fn(async () => fixture.currentFullStatus);
        const quota = vi.fn(async () => fixture.lsQuota);

        const sidecar = createSidecarRuntimeProvider({
            statePath,
            autoStart: false,
            disableCliScan: true,
            enableAgyUsageAutoFallback: false,
            enableAutoUpdateCheck: false,
            deps: {
                homedir: () => tmp,
                now: () => fixture.clockMs,
                discoverLS: async () => ls,
                fetchFullUserStatus: status,
                fetchUserQuotaSummary: quota,
                fetchAvailableModels: async () => null,
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [],
                agyUsageRunner: {
                    isRunning: () => false,
                    getStatus: () => ({
                        inFlight: false,
                        lastSuccessAtMs: fixture.clockMs,
                        lastAutoAttemptAtMs: null,
                        lastManualAttemptAtMs: fixture.clockMs,
                        autoCooldownRemainingMs: 0,
                        manualCooldownRemainingMs: 0,
                        lastStatus: 'ok',
                        lastBinaryPath: '/usr/local/bin/agy',
                    }),
                    run: async (): Promise<AgyUsageRunResult> => ({
                        ok: true,
                        status: 'ok',
                        trigger: 'manual',
                        summary: fixture.cliQuota,
                        binaryPath: '/usr/local/bin/agy',
                        durationMs: 10,
                        completedAtMs: fixture.clockMs,
                        cooldownRemainingMs: 10_000,
                        cachedFromAtMs: fixture.clockMs,
                        accountVerified: false,
                        accountScope: 'unverified_cli',
                        estimatorAccountKey: UNVERIFIED_CLI_ACCOUNT_KEY,
                    }),
                },
            },
        });

        closeoutProviders.push(sidecar);
        return { sidecar, fixture, status, quota };
    }

    it('#53.16: selecting an inactive account immediately invalidates the cached live account snapshot', async () => {
        const { sidecar } = await createCloseoutFixture(true);
        await requestFixtureRefresh(sidecar);
        expect((await sidecar.handleAction({ command: 'setPrivacyMask', windowId: projectionWindowId(fixturePanel), masked: false })).ok).toBe(true);
        const preSelectSnap = await sidecar.getSnapshot({ viewMode: 'sidebar', subject: fixturePanel });
        expect((preSelectSnap.data as { userInfo: UserStatusInfo | null }).userInfo?.email).toBe('alice@corp.example');
        expect((await sidecar.handleAction({ command: 'selectAccount', email: 'bob@corp.example' })).ok).toBe(true);
        const postSelectSnap = await sidecar.getSnapshot({ viewMode: 'sidebar', subject: fixturePanel });
        expect((postSelectSnap.data as { userInfo: UserStatusInfo | null }).userInfo?.email).toBe('bob@corp.example');
        expect(postSelectSnap.meta?.dataSignatureHash).not.toBe(preSelectSnap.meta?.dataSignatureHash);
    });

    it('#53.14, #62.4 and #69.2: unverified CLI percentages never borrow named estimates from another window', async () => {
        const { sidecar, fixture } = await createCloseoutFixture();
        seedCalibratedAccount(sidecar.getQuotaCapEstimator(), 'alice@corp.example', 'gemini', 100);
        sidecar.getQuotaCapEstimator().observe({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '7d',
            remainingFraction: 1.0,
            resetEpoch: Date.parse(RESET_7D),
            isFreshReset: true,
            observedAtMs: REF_NOW - 1_800_000,
        });
        sidecar.getQuotaCapEstimator().observe({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '7d',
            remainingFraction: 0.95,
            resetEpoch: Date.parse(RESET_7D),
            observedAtMs: REF_NOW - 600_000,
            costUsdDelta: 5,
            localCallCount: 5,
            inputTokensDelta: 20_000,
            cacheReadTokensDelta: 80_000,
            outputTokensDelta: 4_000,
            dominantModelHint: 'gemini-4-neon',
        });
        await requestFixtureRefresh(sidecar);
        expect((await sidecar.handleAction({ command: 'updateAppSettings', patch: { showQuotaValue: true, quotaWindowMode: '7d' } })).ok).toBe(true);

        // #53.14: When LS quota RPC is unavailable and unverified CLI provides `20%` (5h) / `25%` (7d) for named Alice,
        // CDP overlay NEVER pairs unverified `25%` / `20%` with Alice's `~$95` / `~$90`!
        fixture.lsQuota = null;
        fixture.clockMs += 30_000;
        await requestFixtureRefresh(sidecar);
        expect((await sidecar.handleAction({ command: 'calibrateAgyUsage' })).ok).toBe(true);
        const unverifiedOverlay = sidecar.buildOverlayPayload(fixture.clockMs);
        const gemPoolBothUnverified = unverifiedOverlay.quotaPools.find(p => p.poolKey.includes('gemini'));
        expect(gemPoolBothUnverified?.weeklyRemainingPct).toBeCloseTo(25, 5);
        expect(gemPoolBothUnverified?.weeklyValueText).toBeUndefined();
        expect(gemPoolBothUnverified?.weeklyCompactValueText).toBeUndefined();
        expect(gemPoolBothUnverified?.fiveHourValueText).toBeUndefined();
        expect(gemPoolBothUnverified?.fiveHourCompactValueText).toBeUndefined();
        expect(gemPoolBothUnverified?.primaryCompactValueText).toBeUndefined();
        expect(unverifiedOverlay.primaryCompactValueText).toBeUndefined();

        // When unverified CLI only supplies 7d (`fiveHour: undefined`) while `effOverlayConfigs` has verified 5h (`90%`),
        // verified 5h `$` (`~$90`) remains allowed while unverified 7d `$` remains omitted!
        fixture.cliQuota = {
            groups: [{
                pool: 'gemini',
                displayName: 'Gemini Models',
                weekly: {
                    bucketId: 'gemini-7d',
                    window: 'weekly',
                    displayName: 'Weekly',
                    remainingFraction: 0.25,
                    resetTime: RESET_7D,
                    resetAt: Date.parse(RESET_7D),
                },
                buckets: [],
            }],
        };
        fixture.clockMs += 15_000;
        expect((await sidecar.handleAction({ command: 'calibrateAgyUsage' })).ok).toBe(true);
        const mixedOverlay = sidecar.buildOverlayPayload(fixture.clockMs);
        const gemPoolMixed = mixedOverlay.quotaPools.find(p => p.poolKey.includes('gemini'));
        expect(gemPoolMixed?.remainingPct).toBeCloseTo(90, 5);
        expect(gemPoolMixed?.fiveHourCompactValueText).toContain('$90');
        expect(gemPoolMixed?.weeklyCompactValueText).toBeUndefined();
        // #62.4: Applying `mixedOverlay` (`quotaWindowMode: '7d'`, unverified 7d `25%`, verified 5h `~$90`) to CDP runtime
        // MUST NOT fall back to unlabelled `5h` `~$90` inside TopBar `'total'` Est. Quota Cap!
        const mixedHarness = createOverlayHarness();
        mixedHarness.handle.applyState(mixedOverlay, { appTopBarEnabled: true, appComposerRingEnabled: false });
        const mixedTopHost = mixedHarness.doc.getElementById(CDP_TOPBAR_HOST_ID)!;
        const mixedTotalPill = findOverlayEls(mixedTopHost.shadowRoot, el => el.getAttribute('data-view') === 'total')[0];
        for (const fn of mixedTotalPill.listeners.get('click') ?? []) {
            fn({ type: 'click', target: mixedTotalPill, preventDefault: () => {}, stopPropagation: () => {} });
        }
        const mixedQpBody = findOverlayEls(mixedTopHost.shadowRoot, el => el.classList.contains('acm-qp-body'))[0];
        expect(findOverlayEls(mixedQpBody, el => el.getAttribute('data-kv') === 'est-quota-cap')).toHaveLength(0);
        expect(mixedQpBody.textContent).not.toContain('$90');

        // #69.2: In `tightest` mode with verified `5h = 90%`, last verified `7d = 95%`, and unverified CLI `7d = 25%`,
        // `tightestQuotaWindowTag` is `'7d'` while `effectiveSessionCapPool.primaryWindow` (verified) is `'5h'` ->
        // `sidecar.buildOverlayPayload` MUST omit `estQuotaCapSummary` AND `cdp-overlay-main` MUST reject any stale `estQuotaCapSummary`!
        expect((await sidecar.handleAction({ command: 'updateAppSettings', patch: { quotaWindowMode: 'tightest' } })).ok).toBe(true);
        const tightestMixedOverlay = sidecar.buildOverlayPayload(fixture.clockMs);
        expect(tightestMixedOverlay.tightestQuotaWindowTag).toBe('7d');
        expect(tightestMixedOverlay.estQuotaCapSummary).toBeUndefined();
        mixedHarness.handle.applyState(
            { ...tightestMixedOverlay, estQuotaCapSummary: 'Gemini: ~$90.00 / ~$100.00 left' },
            { appTopBarEnabled: true, appComposerRingEnabled: false },
        );
        expect(findOverlayEls(mixedQpBody, el => el.getAttribute('data-kv') === 'est-quota-cap')).toHaveLength(0);
        expect(mixedQpBody.textContent).not.toContain('$90');
    });

    it('#53.12: empty status cannot attribute newly fetched quota to the previously verified account', async () => {
        const { sidecar, fixture, status, quota } = await createCloseoutFixture();
        await requestFixtureRefresh(sidecar);
        // #53.12 (App Sidecar): Empty `GetUserStatus` (`configs: [], userInfo: null`) resets `userInfoVerifiedGeneration = -1`
        // so a subsequent `fetchUserQuotaSummary` (`0.11`) is NOT attributed to retained Alice!
        fixture.currentFullStatus = { ok: true, configs: [], userInfo: null };
        fixture.lsQuota = makeQuotaSummary(0.11, 0.11);
        fixture.clockMs += 30_000;
        await requestFixtureRefresh(sidecar);
        expect(status).toHaveBeenCalledTimes(2);
        expect(quota).toHaveBeenCalledTimes(2);
        expect(sidecar.getQuotaCapEstimator().getActiveCycle({
            account: 'alice@corp.example',
            pool: 'gemini',
            window: '5h',
        })?.monotonicFraction).toBeCloseTo(0.90, 5);
    });

    it('#53.13: both queued Sidecar pins commit for the account selected before the first flush', async () => {
        const { sidecar } = await createCloseoutFixture(true);
        await requestFixtureRefresh(sidecar);
        // #53.13 (App Sidecar): Switching `selectedAccountKey` to Bob while Alice's first pin flushes still pins Alice (not Bob) on queued pin #2!
        let releaseSidecarPin1!: () => void;
        let sidecarFlushEntered!: () => void;
        const sidecarFlushGateReady = new Promise<void>(r => { sidecarFlushEntered = r; });
        const realSidecarFlush = sidecar.getDurableState().flush.bind(sidecar.getDurableState());
        const gatePinSpy = vi.spyOn(sidecar.getDurableState(), 'flush').mockImplementationOnce(async () => {
            sidecarFlushEntered();
            await new Promise<void>(r => { releaseSidecarPin1 = r; });
            return realSidecarFlush();
        });
        const pPin1 = sidecar.handleAction({ command: 'pinQuotaCapBaseline', pool: 'gemini', window: '5h', impliedCapUsd: 100 });
        const pPin2 = sidecar.handleAction({ command: 'pinQuotaCapBaseline', pool: 'premium', window: '5h', impliedCapUsd: 140 });
        await Promise.race([sidecarFlushGateReady, pPin1.then(() => { throw new Error('First Sidecar pin did not reach the flush gate'); })]);
        // Switch selected account to Bob WHILE `pPin1` is still awaiting flush and `pPin2` is queued behind it!
        const selected = await sidecar.handleAction({ command: 'selectAccount', email: 'bob@corp.example' });
        releaseSidecarPin1();
        const [rPin1, rPin2] = await Promise.all([pPin1, pPin2]);
        gatePinSpy.mockRestore();
        expect(selected.ok).toBe(true);
        expect(rPin1).toMatchObject({ ok: true, result: { pinned: true, committed: true } });
        expect(rPin2).toMatchObject({ ok: true, result: { pinned: true, committed: true } });
        expect(sidecar.getQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@corp.example',
            pool: 'premium',
            window: '5h',
        })?.impliedCapUsd).toBe(140);
        expect(sidecar.getQuotaCapEstimator().getPinnedBaseline({
            account: 'bob@corp.example',
            pool: 'premium',
            window: '5h',
        })).toBeNull();
        const stored = new DurableState(sidecar.getDurableState().getFilePath());
        try {
            const pins = stored.getQuotaCapState().pinnedBaselines;
            expect(pins['alice@corp.example|gemini|5h']?.impliedCapUsd).toBe(100);
            expect(pins['alice@corp.example|premium|5h']?.impliedCapUsd).toBe(140);
            expect(pins['bob@corp.example|premium|5h']).toBeUndefined();
        } finally { await stored.dispose(); }
    });

    it('#71.2 and #74: cross-pool tightest overlays use only the displayed window’s provenance', async () => {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        // #71.2: Active Gemini session (`5h: 60%` `Current Cycle` + `7d: 80%` `Pinned Baseline`, so `gemini.primaryWindow === '5h'`)
        // while Claude/GPT has `7d: 20%` in `quotaWindowMode: 'tightest'` (`displayedOverlayWin === '7d'`):
        // `sidecar71.buildOverlayPayload` exposes `7d`'s `Pinned Baseline` provenance, AND `cdp-overlay-main` never leaks `fallbackPool`'s `5h` provenance/badge!
        const activeGemTraj = {
            cascadeId: 'conv-gem-71',
            title: 'Active Gemini Session',
            stepCount: 4,
            status: 'CASCADE_RUN_STATUS_IDLE',
            requestedModel: 'MODEL_PLACEHOLDER_M535',
            createdTime: '2026-12-04T05:50:00.000Z',
            lastModifiedTime: '2026-12-04T05:55:00.000Z',
        };
        const activeGemUsage: ContextUsage = {
            cascadeId: 'conv-gem-71',
            title: 'Active Gemini Session',
            model: 'MODEL_PLACEHOLDER_M535',
            modelDisplayName: 'Gemini 4 Neon (XHigh)',
            contextUsed: 48_000,
            contextLimit: 512_000,
            usagePercent: (48_000 / 512_000) * 100,
            stepCount: 4,
            lastModifiedTime: '2026-12-04T05:55:00.000Z',
            status: 'CASCADE_RUN_STATUS_IDLE',
            isEstimated: false,
            totalOutputTokens: 1_200,
            totalToolCallOutputTokens: 400,
            imageGenStepCount: 0,
            compressionDetected: false,
            checkpointCompressionDrop: 0,
            hasGaps: false,
            createdTime: '2026-12-04T05:50:00.000Z',
        };
        const sidecar71 = createSidecarRuntimeProvider({
            statePath: path.join(tmp, 'r71-cross-pool-tightest.json'),
            autoStart: false,
            disableCliScan: true,
            deps: {
                now: () => REF_NOW,
                homedir: () => tmp,
                discoverLS: async () => ({ pid: 0, port: 1, useTls: false, csrfToken: 'fixture' }),
                fetchAvailableModels: async () => null,
                refreshWorkflowImageUsage: async (_ls, usage) => usage,
                fetchFullUserStatus: async () => ({
                    ok: true,
                    configs: makeModelConfigs(0.60, 0.85),
                    userInfo: { email: 'alice@corp.example', name: 'Alice Live', planName: 'Pro Plan', userTierName: 'Pro Tier', availableCredits: [] } as unknown as UserStatusInfo,
                }),
                fetchUserQuotaSummary: async () => ({
                    groups: [
                        {
                            pool: 'gemini',
                            displayName: 'Gemini Models',
                            fiveHour: { bucketId: 'g-5h', window: 'five_hour', displayName: '5h', remainingFraction: 0.60, resetTime: RESET_5H, resetAt: Date.parse(RESET_5H) },
                            weekly: { bucketId: 'g-7d', window: 'weekly', displayName: '7d', remainingFraction: 0.80, resetTime: RESET_7D, resetAt: Date.parse(RESET_7D) },
                            buckets: [],
                        },
                        {
                            pool: 'premium',
                            displayName: 'Claude / GPT',
                            fiveHour: { bucketId: 'p-5h', window: 'five_hour', displayName: '5h', remainingFraction: 0.85, resetTime: RESET_5H, resetAt: Date.parse(RESET_5H) },
                            weekly: { bucketId: 'p-7d', window: 'weekly', displayName: '7d', remainingFraction: 0.20, resetTime: RESET_7D, resetAt: Date.parse(RESET_7D) },
                            buckets: [],
                        },
                    ],
                }),
                fetchOrchestratorSettings: async () => null,
                getAllTrajectories: async () => [activeGemTraj],
                getContextUsage: async () => ({ ...activeGemUsage }),
                fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
                fetchTrajectoryGeneratorMetadataResult: async () => ({ ok: true, metadata: [] }),
                processActivity: async () => false,
                fetchGM: async () => null,
            },
        });
        closeoutProviders.push(sidecar71);
        seedCalibratedAccount(sidecar71.getQuotaCapEstimator(), 'alice@corp.example', 'gemini', 100);
        await requestFixtureRefresh(sidecar71);
        expect((await sidecar71.handleAction({ command: 'pinQuotaCapBaseline', pool: 'gemini', window: '7d', impliedCapUsd: 250 })).ok).toBe(true);
        expect((await sidecar71.handleAction({ command: 'updateAppSettings', patch: { showQuotaValue: true, quotaWindowMode: 'tightest' } })).ok).toBe(true);
        const crossPoolTightest = sidecar71.buildOverlayPayload(REF_NOW);
        expect(crossPoolTightest.tightestQuotaWindowTag).toBe('7d');
        expect(crossPoolTightest.sessionQuotaProvenanceText).toContain('Pinned');
        const mixedHarness = createOverlayHarness();
        mixedHarness.handle.applyState(
            {
                ...crossPoolTightest,
                estQuotaCapSummary: undefined,
                sessionQuotaProvenanceText: undefined,
                provenanceText: undefined,
                sessionQuotaBaselineBadgeText: undefined,
                baselineBadgeText: undefined,
                quotaPools: [{
                    poolKey: 'gemini',
                    label: 'Gemini',
                    remainingPct: 60,
                    weeklyRemainingPct: 80,
                    isCurrentSessionModel: true,
                    primaryWindow: '5h',
                    fiveHourValueText: '~$60.00 left / ~$100.00 est.',
                    weeklyValueText: '~$200.00 left / ~$250.00 est.',
                    provenanceText: 'Current Cycle',
                    baselineBadgeText: 'Lower vs Baseline (-20%)',
                }],
            },
            { appTopBarEnabled: true, appComposerRingEnabled: false },
        );
        const mixedTopHost = mixedHarness.doc.getElementById(CDP_TOPBAR_HOST_ID)!;
        const mixedTotalPill = findOverlayEls(mixedTopHost.shadowRoot, el => el.getAttribute('data-view') === 'total')[0];
        for (const listener of mixedTotalPill.listeners.get('click') ?? []) {
            listener({ type: 'click', target: mixedTotalPill, preventDefault: () => {}, stopPropagation: () => {} });
        }
        const mixedQpBody = findOverlayEls(mixedTopHost.shadowRoot, el => el.classList.contains('acm-qp-body'))[0];
        const crossPoolCapRow = findOverlayEls(mixedQpBody, el => el.getAttribute('data-kv') === 'est-quota-cap')[0];
        expect(crossPoolCapRow).toBeDefined();
        expect(crossPoolCapRow.textContent).toContain('~$200.00 left / ~$250.00 est.');
        expect(crossPoolCapRow.textContent).not.toContain('Current Cycle');
        expect(crossPoolCapRow.textContent).not.toContain('Lower vs Baseline');

        // #74: Quota -> Current Session Model card (`.acm-qp-session-card`) also gates `currentPool.*` metadata on window match
        // AND never mixes host-supplied `sessionQuotaProvenanceText` (`Pinned Baseline`) with `currentPool.baselineBadgeText` (`5h`'s `-20%`)!
        const mixedQuotaTab = findOverlayEls(mixedTopHost.shadowRoot, el => el.getAttribute('data-tab-view') === 'quota')[0];
        for (const fn of mixedQuotaTab.listeners.get('click') ?? []) {
            fn({ type: 'click', target: mixedQuotaTab, preventDefault: () => {}, stopPropagation: () => {} });
        }
        const sessCardUnmatched = findOverlayEls(mixedQpBody, el => el.classList.contains('acm-qp-session-card'))[0];
        expect(sessCardUnmatched).toBeDefined();
        expect(sessCardUnmatched.textContent).not.toContain('Current Cycle');
        expect(sessCardUnmatched.textContent).not.toContain('Lower vs Baseline');

        mixedHarness.handle.applyState(
            {
                ...crossPoolTightest,
                sessionQuotaProvenanceText: 'Pinned Baseline',
                sessionQuotaBaselineBadgeText: undefined,
                baselineBadgeText: undefined,
                quotaPools: [{
                    poolKey: 'gemini',
                    label: 'Gemini',
                    remainingPct: 60,
                    weeklyRemainingPct: 80,
                    isCurrentSessionModel: true,
                    primaryWindow: '5h',
                    fiveHourValueText: '~$60.00 left / ~$100.00 est.',
                    weeklyValueText: '~$200.00 left / ~$250.00 est.',
                    provenanceText: 'Current Cycle',
                    baselineBadgeText: 'Lower vs Baseline (-20%)',
                }],
            },
            { appTopBarEnabled: true, appComposerRingEnabled: false },
        );
        const sessCardPinned7d = findOverlayEls(mixedQpBody, el => el.classList.contains('acm-qp-session-card'))[0];
        expect(sessCardPinned7d.textContent).toContain('Pinned Baseline');
        expect(sessCardPinned7d.textContent).not.toContain('Lower vs Baseline');
    });

    function activateCloseoutIde() {
        const tmp = makeTempDir();
        tmpDirs.push(tmp);
        process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = path.join(tmp, 'r4-ide-closeout.json');
        activateFixtureIde();
        expect(applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.88, 0.88),
            userInfo: { email: 'alice@corp.example', name: 'Alice', planName: 'Pro', userTierName: 'Pro' } as UserStatusInfo,
        })).toBe(true);
    }

    it('#53.12: IDE rejects an empty status after verifying a named account', () => {
        activateCloseoutIde();
        // Empty `GetUserStatus` (`ok: true, configs: [], userInfo: null`) returns `false` AND resets `userInfoVerifiedGeneration = -1`!
        expect(applyLiveModelStatus({ ok: true, configs: [], userInfo: null })).toBe(false);
    });

    it('#53.13: both queued IDE pins commit for the account verified before the first flush', async () => {
        activateCloseoutIde();
        let releaseIdePin1!: () => void;
        let ideFlushEntered!: () => void;
        const ideFlushGateReady = new Promise<void>(r => { ideFlushEntered = r; });
        const origFlush = DurableState.prototype.flush;
        const ideGateSpy = vi.spyOn(DurableState.prototype, 'flush').mockImplementationOnce(async function (this: DurableState) {
            ideFlushEntered();
            await new Promise<void>(r => { releaseIdePin1 = r; });
            return origFlush.call(this);
        });
        const ideP1 = pinIdeQuotaCapBaseline('gemini', '5h', 75);
        const ideP2 = pinIdeQuotaCapBaseline('premium', '5h', 150);
        await Promise.race([ideFlushGateReady, ideP1.then(() => { throw new Error('First IDE pin did not reach the flush gate'); })]);
        const switched = applyLiveModelStatus({
            ok: true,
            configs: makeModelConfigs(0.82, 0.82),
            userInfo: { email: 'bob@corp.example', name: 'Bob', planName: 'Ultra', userTierName: 'Ultra' } as UserStatusInfo,
        });
        releaseIdePin1();
        const [ideR1, ideR2] = await Promise.all([ideP1, ideP2]);
        ideGateSpy.mockRestore();
        expect(switched).toBe(true);
        expect(ideR1.ok).toBe(true);
        expect(ideR2.ok).toBe(true);
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: 'alice@corp.example',
            pool: 'premium',
            window: '5h',
        })?.impliedCapUsd).toBe(150);
        expect(getIdeQuotaCapEstimator().getPinnedBaseline({
            account: 'bob@corp.example',
            pool: 'premium',
            window: '5h',
        })).toBeNull();
        const stored = new DurableState(process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH!);
        try {
            const pins = stored.getQuotaCapState().pinnedBaselines;
            expect(pins['alice@corp.example|gemini|5h']?.impliedCapUsd).toBe(75);
            expect(pins['alice@corp.example|premium|5h']?.impliedCapUsd).toBe(150);
            expect(pins['bob@corp.example|premium|5h']).toBeUndefined();
        } finally { await stored.dispose(); }
    });
});

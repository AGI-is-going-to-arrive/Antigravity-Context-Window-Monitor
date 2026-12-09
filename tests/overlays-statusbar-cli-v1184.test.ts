/**
 * v1.18.4 Suite: App CDP Overlays, IDE StatusBarItem + Tooltip Budget & CLI agy-statusline
 *
 * Covers:
 * 1. App CDP Overlays (`cdp-overlay-types.ts` & `cdp-overlay-main.ts`):
 *    - `en` / `zh` / `both` localization & strict Chinese glossary compliance (`配额` / `账号`)
 *    - TopBar `quotaPill` default compact `%` (D4 4-pill rule) vs `showQuotaValue: true` (`· ~$39`)
 *    - `'quota'` tab 5h & 7d implied `$` remaining/used + total cap + provenance & baseline delta badges
 *      on Current Session Model & Shared Quota Pool cards (`Gemini`, `Claude / GPT`)
 *    - `'total'` tab & Chat Composer ring popover concise `Est. Quota Cap / 估算等效配额` row
 *    - `cdpOverlayFontSize`, `cdpOverlayHighContrast`, `privacyMask`, and 100% Trusted-Types XSS safety
 * 2. IDE VS Code `StatusBarItem` & `tooltip-budget.ts`:
 *    - Catalog-only `gemini-4-hydrogen-tiered-high` (`MODEL_PLACEHOLDER_M530`) friendly display name fix (#10)
 *    - Opt-in `showQuotaValue` (`Q97%·~$39`) honoring `quotaWindowMode`, `quotaDirectionMode`, & currencies
 *    - Hover tooltip `QuotaCapProjection` rendering + `budgetTooltipSections` (`<= 20` lines & `<= 3500` chars
 *      across `'en'`, `'zh'`, and `'both'`)
 * 3. CLI `agy-statusline` (`src/cli/agy-statusline-entry.ts`):
 *    - `--show-quota-value`, `--no-show-quota-value`, and automatic rendering on explicit stdin USD/cap fields
 *    - Derivation from `quota_pct * quota_cap_usd`, all 10 `CURRENCY_CODES` (incl. `CAD`), `--no-color`,
 *      ANSI-safe `--max-width` step-down truncation, and 100% stdin purity (`64KB` / `1500ms`, zero disk/RPC).
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import * as vscode from 'vscode';

import {
    CDP_COMPOSER_HOST_ID,
    CDP_RUNTIME_GLOBAL_KEY,
    CDP_TOPBAR_HOST_ID,
    getComposerOverlayCss,
    getTopBarOverlayCss,
} from '../src/app/cdp-overlay-assets';
import { mountCdpOverlayRuntime } from '../src/client/browser/cdp-overlay-main';
import type {
    CdpOverlayGlobalHandle,
    CdpOverlayRuntimePayload,
} from '../src/client/browser/cdp-overlay-types';
import {
    formatStatusLine,
    MAX_STDIN_BYTES,
    parseStatusLineArgs,
    runStatusLineCli,
    type AgyStatusLinePayload,
} from '../src/cli/agy-statusline-entry';
import { CURRENCY_CODES } from '../src/core/currency';
import { QuotaCapEstimator } from '../src/core/quota-cap-estimator';
import type { GMCallEntry, GMConversationData, GMSummary } from '../src/gm/types';
import { setLanguage, setLanguageInMemory } from '../src/i18n';
import {
    buildLatestCallSnapshot,
    budgetTooltipSections,
    StatusBarManager,
    TOOLTIP_MAX_CHARS,
    TOOLTIP_MAX_LINES,
    type HoverSection,
} from '../src/statusbar';
import { countSectionLines } from '../src/tooltip-budget';
import type { ContextUsage } from '../src/tracker';

const FORBIDDEN_GLOSSARY_RE = /账户|令牌|额度/;
const CSI_STRIP_RE = /(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]?/g;

// ─── Minimal Trusted-Types Enforcing DOM Harness for CDP Overlays ────────────

type RectLike = {
    top: number;
    left: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
};

class SafeOverlayElement {
    readonly nodeType = 1;
    readonly tagName: string;
    id = '';
    className = '';
    private _textContent = '';
    parentNode: SafeOverlayElement | null = null;
    childNodes: Array<SafeOverlayElement | SafeTextNode> = [];
    shadowRoot: SafeOverlayElement | null = null;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    listeners = new Map<string, Array<(ev: unknown) => void>>();
    type = '';
    hidden = false;
    offsetWidth = 420;
    offsetHeight = 320;
    _rect: RectLike | null = null;
    _popoverOpen = false;

    constructor(tag: string) {
        this.tagName = tag.toUpperCase();
    }

    get innerHTML(): string {
        throw new Error('Unsafe innerHTML read/write is forbidden by Trusted Types');
    }

    set innerHTML(_val: string) {
        throw new Error('Unsafe innerHTML assignment is forbidden by Trusted Types');
    }

    set outerHTML(_val: string) {
        throw new Error('Unsafe outerHTML assignment is forbidden by Trusted Types');
    }

    insertAdjacentHTML(): never {
        throw new Error('Unsafe insertAdjacentHTML is forbidden by Trusted Types');
    }

    get textContent(): string {
        if (this.childNodes.length === 0) {
            return this._textContent;
        }
        return this.childNodes.map(n => n.textContent).join('');
    }

    set textContent(val: string) {
        this.childNodes = [];
        this._textContent = val === null || val === undefined ? '' : String(val);
    }

    get parentElement(): SafeOverlayElement | null {
        return this.parentNode;
    }

    get firstChild(): SafeOverlayElement | SafeTextNode | null {
        return this.childNodes[0] ?? null;
    }

    get firstElementChild(): SafeOverlayElement | null {
        for (const n of this.childNodes) {
            if (n.nodeType === 1) { return n as SafeOverlayElement; }
        }
        return null;
    }

    get nextSibling(): SafeOverlayElement | SafeTextNode | null {
        if (!this.parentNode) { return null; }
        const idx = this.parentNode.childNodes.indexOf(this);
        return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }

    get isConnected(): boolean {
        let cur: SafeOverlayElement | null = this;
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

    appendChild<T extends SafeOverlayElement | SafeTextNode>(child: T): T {
        if (child.parentNode) {
            child.parentNode.removeChild(child);
        }
        this._textContent = '';
        child.parentNode = this;
        this.childNodes.push(child);
        return child;
    }

    insertBefore<T extends SafeOverlayElement | SafeTextNode>(child: T, ref: SafeOverlayElement | SafeTextNode | null): T {
        if (child.parentNode) {
            child.parentNode.removeChild(child);
        }
        this._textContent = '';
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

    removeChild<T extends SafeOverlayElement | SafeTextNode>(child: T): T {
        const idx = this.childNodes.indexOf(child);
        if (idx >= 0) {
            this.childNodes.splice(idx, 1);
        }
        child.parentNode = null;
        return child;
    }

    setAttribute(name: string, value: string): void {
        if (name === 'id') { this.id = value; }
        if (name === 'class') { this.className = value; }
        this.attributes.set(name, String(value));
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

    attachShadow(_opts: { mode: string }): SafeOverlayElement {
        this.shadowRoot = new SafeOverlayElement('#shadow-root');
        return this.shadowRoot;
    }

    showPopover(): void {
        this._popoverOpen = true;
    }

    hidePopover(): void {
        this._popoverOpen = false;
    }

    matches(sel: string): boolean {
        if (sel === ':popover-open') { return this._popoverOpen; }
        return false;
    }

    addEventListener(type: string, fn: (ev: unknown) => void): void {
        const arr = this.listeners.get(type) ?? [];
        arr.push(fn);
        this.listeners.set(type, arr);
    }

    removeEventListener(type: string, fn: (ev: unknown) => void): void {
        const arr = this.listeners.get(type);
        if (!arr) { return; }
        const idx = arr.indexOf(fn);
        if (idx >= 0) { arr.splice(idx, 1); }
    }

    dispatch(type: string, extra: Record<string, unknown> = {}): void {
        const arr = [...(this.listeners.get(type) ?? [])];
        const ev = {
            type,
            target: this,
            stopPropagation: () => {},
            preventDefault: () => {},
            composedPath: () => [this],
            ...extra,
        };
        for (const fn of arr) {
            fn(ev);
        }
    }

    getBoundingClientRect(): RectLike {
        return this._rect ?? { top: 8, left: 900, right: 1180, bottom: 32, width: 280, height: 24 };
    }

    contains(other: SafeOverlayElement | SafeTextNode | null): boolean {
        let cur: SafeOverlayElement | SafeTextNode | null = other;
        while (cur) {
            if (cur === this) { return true; }
            cur = cur.parentNode;
        }
        return false;
    }
}

class SafeTextNode {
    readonly nodeType = 3;
    parentNode: SafeOverlayElement | null = null;
    textContent: string;

    constructor(text: string) {
        this.textContent = String(text);
    }
}

function walkElements(root: SafeOverlayElement | null, visit: (el: SafeOverlayElement) => void): void {
    if (!root) { return; }
    visit(root);
    for (const child of root.childNodes) {
        if (child.nodeType === 1) {
            walkElements(child as SafeOverlayElement, visit);
        }
    }
}

function findElements(root: SafeOverlayElement | null, pred: (el: SafeOverlayElement) => boolean): SafeOverlayElement[] {
    const matches: SafeOverlayElement[] = [];
    walkElements(root, (el) => {
        if (pred(el)) {
            matches.push(el);
        }
    });
    return matches;
}

function createOverlayDomHarness() {
    const html = new SafeOverlayElement('html');
    const body = new SafeOverlayElement('body');
    html.appendChild(body);

    const topToolbar = new SafeOverlayElement('div');
    topToolbar.setAttribute('data-testid', 'pane-titlebar-toolbar');
    topToolbar._rect = { top: 6, left: 180, right: 1400, bottom: 34, width: 1220, height: 28 };
    body.appendChild(topToolbar);

    const composerRoot = new SafeOverlayElement('div');
    composerRoot.setAttribute('data-agent-composer-root', 'true');
    const composerToolbar = new SafeOverlayElement('div');
    composerToolbar.setAttribute('data-testid', 'input-box-bottom-toolbar');
    composerToolbar._rect = { top: 700, left: 300, right: 1000, bottom: 736, width: 700, height: 36 };
    const sendBtn = new SafeOverlayElement('button');
    sendBtn.setAttribute('aria-label', 'Send message');
    sendBtn._rect = { top: 704, left: 960, right: 992, bottom: 732, width: 32, height: 28 };
    composerToolbar.appendChild(sendBtn);
    composerRoot.appendChild(composerToolbar);
    body.appendChild(composerRoot);

    const matchSimpleSelector = (el: SafeOverlayElement, singleSel: string): boolean => {
        const s = singleSel.trim();
        if (!s) { return false; }
        const attrMatch = s.match(/^\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/);
        if (attrMatch) {
            const val = el.getAttribute(attrMatch[1]);
            return attrMatch[2] !== undefined ? val === attrMatch[2] : val !== null;
        }
        if (s.startsWith('.')) {
            return el.classList.contains(s.slice(1));
        }
        if (s.startsWith('#')) {
            return el.id === s.slice(1);
        }
        return el.tagName === s.toUpperCase();
    };

    const queryAllFrom = (root: SafeOverlayElement, selector: string): SafeOverlayElement[] => {
        const parts = selector.split(',').map(p => p.trim()).filter(Boolean);
        return findElements(root, el => el !== root && parts.some(part => matchSimpleSelector(el, part)));
    };

    const doc = {
        documentElement: html,
        body,
        activeElement: body,
        createElement: (tag: string) => new SafeOverlayElement(tag),
        createElementNS: (_ns: string, tag: string) => new SafeOverlayElement(tag),
        createTextNode: (text: string) => new SafeTextNode(text),
        getElementById: (id: string) => findElements(html, el => el.id === id)[0] ?? null,
        querySelector: (sel: string) => queryAllFrom(html, sel)[0] ?? null,
        querySelectorAll: (sel: string) => queryAllFrom(html, sel),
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

    const nav = {
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)',
        platform: 'MacIntel',
    };

    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', nav);

    mountCdpOverlayRuntime({
        globalKey: CDP_RUNTIME_GLOBAL_KEY,
        scriptVersion: '1.18.4',
        buildId: 'test-build-v1184',
        composerHostId: CDP_COMPOSER_HOST_ID,
        topBarHostId: CDP_TOPBAR_HOST_ID,
        composerCss: getComposerOverlayCss(),
        topBarCss: getTopBarOverlayCss(),
    });

    const handle = win[CDP_RUNTIME_GLOBAL_KEY] as CdpOverlayGlobalHandle;
    return {
        html,
        body,
        doc,
        win,
        handle,
        getTopBarHost: () => doc.getElementById(CDP_TOPBAR_HOST_ID),
        getComposerHost: () => doc.getElementById(CDP_COMPOSER_HOST_ID),
    };
}

// ─── Test Fixtures for StatusBar & QuotaCapEstimator ─────────────────────────

function makeVscodeCtx() {
    const store = new Map<string, unknown>();
    return {
        globalState: {
            get: <T>(key: string, defaultValue?: T) =>
                (store.has(key) ? store.get(key) : defaultValue) as T,
            update: async (key: string, value: unknown) => {
                if (value === undefined) {
                    store.delete(key);
                } else {
                    store.set(key, value);
                }
            },
        },
    } as unknown as vscode.ExtensionContext;
}

function mockVscodeConfig(opts: {
    density?: string;
    zoom?: number;
    statusBarShowQuotaValue?: boolean;
    rootShowQuotaValue?: boolean;
} = {}): void {
    vi.spyOn(vscode.workspace, 'getConfiguration').mockImplementation((section?: string) => ({
        get: <T>(key: string, defaultValue?: T): T => {
            if (section === 'antigravityContextMonitor') {
                if (key === 'statusBar.tooltipDensity' && opts.density !== undefined) {
                    return opts.density as unknown as T;
                }
                if (key === 'statusBar.showQuotaValue' && opts.statusBarShowQuotaValue !== undefined) {
                    return opts.statusBarShowQuotaValue as unknown as T;
                }
                if (key === 'showQuotaValue' && opts.rootShowQuotaValue !== undefined) {
                    return opts.rootShowQuotaValue as unknown as T;
                }
            }
            if (section === 'window' && key === 'zoomLevel' && opts.zoom !== undefined) {
                return opts.zoom as unknown as T;
            }
            return defaultValue as T;
        },
    }) as unknown as vscode.WorkspaceConfiguration);
}

function makeGMCall(overrides: Partial<GMCallEntry> = {}): GMCallEntry {
    return {
        stepIndices: overrides.stepIndices ?? [1],
        executionId: overrides.executionId ?? 'exec-1',
        model: overrides.model ?? 'MODEL_PLACEHOLDER_M535',
        modelDisplay: overrides.modelDisplay ?? 'Gemini 4 Neon (XHigh)',
        responseModel: overrides.responseModel ?? 'gemini-4-neon',
        modelAccuracy: 'exact',
        inputTokens: overrides.inputTokens ?? 8_000,
        outputTokens: overrides.outputTokens ?? 600,
        thinkingTokens: overrides.thinkingTokens ?? 200,
        responseTokens: overrides.responseTokens ?? 400,
        cacheReadTokens: overrides.cacheReadTokens ?? 92_000,
        cacheCreationTokens: overrides.cacheCreationTokens ?? 0,
        apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
        ttftSeconds: overrides.ttftSeconds ?? 1.2,
        streamingSeconds: overrides.streamingSeconds ?? 3.0,
        credits: 0,
        creditType: '',
        hasError: overrides.hasError ?? false,
        errorMessage: '',
        contextTokensUsed: 100_000,
        completionConfig: null,
        systemPromptSnippet: '',
        toolCount: 0,
        toolNames: [],
        promptSectionTitles: [],
        promptSnippet: '',
        promptSource: 'none',
        messagePromptCount: 0,
        messageMetadataKeys: [],
        responseHeaderKeys: [],
        userMessageAnchors: [],
        aiSnippetsByStep: {},
        retries: overrides.retries ?? 0,
        stopReason: 'STOP_REASON_END_TURN',
        retryTokensIn: overrides.retryTokensIn ?? 0,
        retryTokensOut: overrides.retryTokensOut ?? 0,
        retryCredits: 0,
        retryErrors: [],
        timeSinceLastInvocation: 0,
        tokenBreakdownGroups: [],
        createdAt: overrides.createdAt ?? '2026-12-04T01:00:00Z',
        latestStableMessageIndex: 0,
        startStepIndex: 0,
        checkpointIndex: 0,
        checkpointSummaries: [],
        systemContextItems: [],
        accountEmail: 'alice@example.com',
        toolCallsByStep: {},
        toolCallCounts: {},
    } as GMCallEntry;
}

function makeGMSummary(calls: GMCallEntry[], cascadeId = 'conv-v1184'): GMSummary {
    const conv: GMConversationData = {
        cascadeId,
        title: 'v1.18.4 Quota Verification Session',
        calls,
        totalSteps: calls.length * 2,
        coveredSteps: calls.length,
        lifetimeCalls: calls.length,
    } as GMConversationData;
    return {
        conversations: [conv],
        totalCalls: calls.length,
        totalStepsCovered: calls.length,
        totalCredits: 0,
        totalInputTokens: calls.reduce((s, c) => s + c.inputTokens, 0),
        totalOutputTokens: calls.reduce((s, c) => s + c.outputTokens, 0),
        totalCacheRead: calls.reduce((s, c) => s + c.cacheReadTokens, 0),
        totalCacheCreation: 0,
        totalThinkingTokens: calls.reduce((s, c) => s + c.thinkingTokens, 0),
        contextGrowth: [],
        modelBreakdown: {},
        fetchedAt: '2026-12-04T01:05:00Z',
        latestTokenBreakdown: [],
        stopReasonCounts: {},
        totalRetryTokens: calls.reduce((s, c) => s + (c.retryTokensIn || 0) + (c.retryTokensOut || 0), 0),
        totalRetryCredits: 0,
        totalRetryCount: calls.reduce((s, c) => s + (c.retries || 0), 0),
        retryErrorCodes: {},
        recentErrors: [],
        uniqueErrors: [],
    };
}

function makeContextUsage(overrides: Partial<ContextUsage> = {}): ContextUsage {
    return {
        cascadeId: overrides.cascadeId ?? 'conv-v1184',
        title: overrides.title ?? 'Verify Implied Quota Caps & Subagent Tiered Routing',
        model: overrides.model ?? 'MODEL_PLACEHOLDER_M535',
        modelDisplayName: overrides.modelDisplayName ?? 'Gemini 4 Neon (XHigh)',
        contextUsed: overrides.contextUsed ?? 128_000,
        contextLimit: overrides.contextLimit ?? 512_000,
        usagePercent: overrides.usagePercent ?? 25,
        stepCount: overrides.stepCount ?? 14,
        lastModifiedTime: '2026-12-04T01:05:00Z',
        status: 'CASCADE_RUN_STATUS_IDLE',
        isEstimated: false,
        totalOutputTokens: 4_800,
        totalToolCallOutputTokens: 12_000,
        checkpointCompressionDrop: 0,
        compressionDetected: false,
        hasGaps: false,
        imageGenStepCount: 0,
        imageGenerationIncomplete: false,
        ...overrides,
    } as ContextUsage;
}

function countRenderedMarkdownContentLines(md: string): number {
    return md
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 0 && l !== '---')
        .length;
}

// ─── 1. App CDP Overlays Tests ───────────────────────────────────────────────

describe('[v1.18.4] 1. App CDP Overlays (cdp-overlay-types & cdp-overlay-main)', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    function buildBaseOverlayPayload(overrides: Partial<CdpOverlayRuntimePayload> = {}): CdpOverlayRuntimePayload {
        return {
            language: 'en',
            theme: 'dark',
            accountLabel: 'alice.developer@corp.example',
            modelName: 'Gemini 4 Neon (XHigh)',
            contextPct: 24.5,
            contextUsedTokens: 125_440,
            contextEffectiveLimit: 512_000,
            contextNativeLimit: 1_048_576,
            outputSpeedTps: 148.6,
            avgOutputSpeedTps: 132.4,
            ttftMs: 840,
            recentCacheHitPct: 91.2,
            avgCacheHitPct: 88.5,
            turnCacheState: 'warm',
            estCostUsd: 0.84,
            estCostFormatted: '$0.84',
            localCostFormatted: 'CA$1.16',
            inputTokens: 18_200,
            outputTokens: 3_400,
            cacheReadTokens: 164_000,
            totalTokens: 185_600,
            cumulativeRecordedTokens: 14_250_000,
            cumulativeCostFormatted: 'CA$64.20',
            todayTokens: 1_850_000,
            todayCostFormatted: 'CA$8.40',
            recordedDaysCount: 12,
            sessionCount: 19,
            subscriptionRoiSummary: 'Google AI Ultra · 2.4×',
            tightestQuotaPct: 87,
            tightestQuotaWindowTag: '5h',
            quotaWindowMode: '5h',
            quotaDirectionMode: 'remaining',
            sessionQuota5hPct: 87,
            sessionQuota5hReset: '2h 15m',
            sessionQuotaWeeklyPct: 94,
            sessionQuotaWeeklyReset: '5d 4h',
            quotaPools: [
                {
                    poolKey: 'gemini',
                    label: 'Gemini',
                    remainingPct: 87,
                    resetCountdown: '2h 15m',
                    weeklyRemainingPct: 94,
                    weeklyResetCountdown: '5d 4h',
                    isCurrentSessionModel: true,
                    modelChips: ['Gemini 4 Neon (XHigh)', 'Gemini 4 Hydrogen (Tiered High)'],
                    fiveHourValueText: '~$39.15 left / ~$45.00 est.',
                    weeklyValueText: '~$169.20 left / ~$180.00 est.',
                    primaryCompactValueText: '~$39',
                    provenanceText: 'Current Cycle',
                    baselineBadgeText: 'Lower vs Baseline (-18%)',
                    baselineTone: 'danger',
                    mixNoteText: 'Prompt cache hit rate shifted >=20% vs baseline.',
                },
                {
                    poolKey: 'premium',
                    label: 'Claude / GPT',
                    remainingPct: 78,
                    resetCountdown: '3h 40m',
                    weeklyRemainingPct: 82,
                    weeklyResetCountdown: '4d 11h',
                    isCurrentSessionModel: false,
                    modelChips: ['Claude Opus 5.5 (High)'],
                    fiveHourValueText: '~$27.30 left / ~$35.00 est.',
                    weeklyValueText: '~$114.80 left / ~$140.00 est.',
                    primaryCompactValueText: '~$27',
                    provenanceText: 'Historical Ref',
                    baselineBadgeText: 'On Baseline',
                    baselineTone: 'good',
                },
            ],
            updatedAt: '2026-12-04T01:05:00Z',
            nextRefreshSec: 10,
            ...overrides,
        };
    }

    it('keeps TopBar quotaPill compact (%) by default (D4 4-pill rule) and appends · ~$value only when showQuotaValue === true', () => {
        const dom = createOverlayDomHarness();

        // 1. Default (showQuotaValue omitted/false): compact % only, 4 visible primary pills
        dom.handle.applyState(buildBaseOverlayPayload({
            showQuotaValue: false,
            primaryCompactValueText: '~$39',
        }), { appTopBarEnabled: true, appComposerRingEnabled: false });

        const topHost = dom.getTopBarHost()!;
        expect(topHost).not.toBeNull();
        const pills = findElements(topHost.shadowRoot, el => el.classList.contains('acm-bar-pill'));
        // 4 telemetry pills (quota, context, speed, total) + 1 hidden parallel-team pill + 1 hidden overflow pill
        expect(pills).toHaveLength(6);
        const visiblePrimaryPills = pills.filter(p => !p.classList.contains('is-hidden'));
        expect(visiblePrimaryPills).toHaveLength(4);

        const quotaPill = findElements(topHost.shadowRoot, el => el.getAttribute('data-view') === 'quota')[0];
        expect(quotaPill.getAttribute('data-show-quota-value')).toBe('false');
        expect(quotaPill.textContent).toContain('87%');
        expect(quotaPill.textContent).not.toContain('~$39');

        // 2. showQuotaValue === true with explicit primaryCompactValueText -> appends " · ~$39"
        dom.handle.applyState(buildBaseOverlayPayload({
            showQuotaValue: true,
            primaryCompactValueText: '~$39',
        }), { appTopBarEnabled: true, appComposerRingEnabled: false });

        expect(quotaPill.getAttribute('data-show-quota-value')).toBe('true');
        expect(quotaPill.textContent).toContain('87% · ~$39');
        expect(quotaPill.getAttribute('aria-label')).toContain('~$39');

        // 3. Falls back to current-session pool primaryCompactValueText when top-level field omitted
        dom.handle.applyState(buildBaseOverlayPayload({
            showQuotaValue: true,
            primaryCompactValueText: undefined,
        }), { appTopBarEnabled: true, appComposerRingEnabled: false });
        expect(quotaPill.textContent).toContain('87% · ~$39');

        // 4. Empty primaryCompactValueText never leaves a dangling " · " separator
        dom.handle.applyState(buildBaseOverlayPayload({
            showQuotaValue: true,
            primaryCompactValueText: '   ',
            quotaPools: [{ poolKey: 'gemini', label: 'Gemini', remainingPct: 87 }],
        }), { appTopBarEnabled: true, appComposerRingEnabled: false });
        expect(quotaPill.textContent).toContain('87%');
        expect(quotaPill.textContent).not.toContain('87% ·');
    });

    it('renders 5h & 7d implied $, provenance, baseline badges, and Est. Quota Cap rows across en / zh / both with zero forbidden glossary terms', () => {
        const dom = createOverlayDomHarness();

        for (const lang of ['en', 'zh', 'both'] as const) {
            const payload = buildBaseOverlayPayload({
                language: lang,
                showQuotaValue: true,
                primaryCompactValueText: '~$39',
                privacyMask: true,
            });
            dom.handle.applyState(payload, { appTopBarEnabled: true, appComposerRingEnabled: true });

            const topHost = dom.getTopBarHost()!;
            const compHost = dom.getComposerHost()!;
            const quotaPill = findElements(topHost.shadowRoot, el => el.getAttribute('data-view') === 'quota')[0];
            const totalTab = findElements(topHost.shadowRoot, el => el.getAttribute('data-tab-view') === 'total')[0];

            // Open Quota view
            quotaPill.dispatch('click');
            const qpBody = findElements(topHost.shadowRoot, el => el.classList.contains('acm-qp-body'))[0];
            const quotaViewText = qpBody.textContent;

            // Privacy mask masks unmasked email in Account row
            expect(quotaViewText).toContain('a***@corp.example');
            expect(quotaViewText).not.toContain('alice.developer@corp.example');

            // Both 5h & 7d implied $ values on Current Session Model & Shared Quota Pool cards (Gemini + Claude / GPT)
            expect(quotaViewText).toContain('~$39.15 left / ~$45.00 est.');
            expect(quotaViewText).toContain('~$169.20 left / ~$180.00 est.');
            expect(quotaViewText).toContain('~$27.30 left / ~$35.00 est.');
            expect(quotaViewText).toContain('~$114.80 left / ~$140.00 est.');
            expect(quotaViewText).toContain('Current Cycle');
            expect(quotaViewText).toContain('Lower vs Baseline (-18%)');
            expect(quotaViewText).toContain('Historical Ref');
            expect(quotaViewText).toContain('On Baseline');
            expect(quotaViewText).toContain('Prompt cache hit rate shifted >=20% vs baseline.');
            expect(FORBIDDEN_GLOSSARY_RE.test(quotaViewText)).toBe(false);

            const dangerBadges = findElements(qpBody, el => el.getAttribute('data-baseline-tone') === 'danger');
            expect(dangerBadges.length).toBeGreaterThanOrEqual(1);
            expect(dangerBadges[0].classList.contains('is-danger')).toBe(true);
            expect(dangerBadges[0].getAttribute('data-tooltip')).toContain('Prompt cache hit rate shifted >=20%');

            const goodBadges = findElements(qpBody, el => el.getAttribute('data-baseline-tone') === 'good');
            expect(goodBadges.length).toBeGreaterThanOrEqual(1);
            expect(goodBadges[0].classList.contains('is-good')).toBe(true);

            // Switch to Total view and verify concise Est. Quota Cap row alongside Subscription ROI & Current Chat Cost
            totalTab.dispatch('click');
            const totalViewText = qpBody.textContent;
            const totalCapRow = findElements(qpBody, el => el.getAttribute('data-kv') === 'est-quota-cap')[0];
            expect(totalCapRow).toBeDefined();
            expect(totalViewText).toContain('Google AI Ultra · 2.4×');
            expect(totalViewText).toContain('$0.84');
            expect(totalCapRow.textContent).toContain('~$39.15 left / ~$45.00 est.');
            if (lang === 'en') {
                expect(totalCapRow.textContent).toContain('Est. Quota Cap');
            } else if (lang === 'zh') {
                expect(totalCapRow.textContent).toContain('估算等效配额');
            } else {
                expect(totalCapRow.textContent).toContain('Est. Quota Cap / 估算等效配额');
            }
            expect(FORBIDDEN_GLOSSARY_RE.test(totalViewText)).toBe(false);

            // Check Chat Composer ring popover Est. Quota Cap row
            const compCapRow = findElements(compHost.shadowRoot, el => el.getAttribute('data-kv') === 'est-quota-cap')[0];
            expect(compCapRow).toBeDefined();
            expect(compCapRow.style.display).toBe('');
            expect(compCapRow.textContent).toContain('~$39.15 left / ~$45.00 est.');
            expect(FORBIDDEN_GLOSSARY_RE.test(compHost.shadowRoot!.textContent)).toBe(false);

            // Close TopBar popover before next language iteration
            const closeBtn = findElements(topHost.shadowRoot, el => el.getAttribute('data-action') === 'close')[0];
            closeBtn.dispatch('click');
        }
    });

    it('honors cdpOverlayFontSize, cdpOverlayHighContrast, and blocks XSS injection via DOM-safe textContent', () => {
        const dom = createOverlayDomHarness();
        const xss = '<img src=x onerror=alert(1)><script>window.__pwned=1</script>';

        dom.handle.applyState(buildBaseOverlayPayload({
            cdpOverlayFontSize: 'large',
            cdpOverlayHighContrast: true,
            showQuotaValue: true,
            primaryCompactValueText: xss,
            estQuotaCapSummary: xss,
            accountLabel: `${xss}@evil.example`,
            quotaPools: [{
                poolKey: 'gemini',
                label: xss,
                remainingPct: 45,
                fiveHourValueText: xss,
                weeklyValueText: xss,
                provenanceText: xss,
                baselineBadgeText: xss,
                baselineTone: 'warn',
                mixNoteText: xss,
                isCurrentSessionModel: true,
            }],
        }), { appTopBarEnabled: true, appComposerRingEnabled: true });

        const topHost = dom.getTopBarHost()!;
        const compHost = dom.getComposerHost()!;
        expect(topHost.getAttribute('data-font-size')).toBe('large');
        expect(topHost.getAttribute('data-contrast')).toBe('high');
        expect(compHost.getAttribute('data-font-size')).toBe('large');
        expect(compHost.getAttribute('data-contrast')).toBe('high');
        expect(dom.handle.getStatus()).toMatchObject({
            fontSizePreset: 'large',
            highContrast: true,
        });

        // Open quota view — SafeOverlayElement throws if innerHTML/outerHTML/insertAdjacentHTML is ever touched
        const quotaPill = findElements(topHost.shadowRoot, el => el.getAttribute('data-view') === 'quota')[0];
        quotaPill.dispatch('click');

        // Zero injected <script> or <img> elements exist anywhere in Shadow DOM
        expect(findElements(topHost.shadowRoot, el => el.tagName === 'SCRIPT' || el.tagName === 'IMG')).toHaveLength(0);
        expect(findElements(compHost.shadowRoot, el => el.tagName === 'SCRIPT' || el.tagName === 'IMG')).toHaveLength(0);
        expect(quotaPill.textContent).toContain(xss);

        // Switching to compact + normal contrast updates attributes immediately
        dom.handle.applyState(buildBaseOverlayPayload({
            cdpOverlayFontSize: 'compact',
            cdpOverlayHighContrast: 'normal',
            highContrast: false,
        }), { appTopBarEnabled: true, appComposerRingEnabled: true });
        expect(topHost.getAttribute('data-font-size')).toBe('compact');
        expect(topHost.getAttribute('data-contrast')).toBe('normal');
    });

    it('#62.4: suppresses fallback to unlabelled 5h $ in Total & Composer Est. Quota Cap when quotaWindowMode="7d" has a weekly reading with suppressed 7d $', () => {
        const dom = createOverlayDomHarness();

        // 1. `quotaWindowMode: '7d'` + weekly reading (`25%`) where `7d` `$` is suppressed/unestimated while `5h` `$` (`~$39.15 left / ~$45.00 est.`) exists:
        //    BOTH TopBar Total & Composer popover MUST hide `Est. Quota Cap` rather than leaking the unlabelled `5h` dollar string!
        dom.handle.applyState(buildBaseOverlayPayload({
            quotaWindowMode: '7d',
            estQuotaCapSummary: undefined,
            sessionQuotaWeeklyPct: 25,
            sessionQuotaWeeklyValueText: undefined,
            weeklyValueText: undefined,
            sessionQuota5hPct: 87,
            sessionQuota5hValueText: '~$39.15 left / ~$45.00 est.',
            fiveHourValueText: '~$39.15 left / ~$45.00 est.',
            primaryCompactValueText: undefined,
            quotaPools: [{
                poolKey: 'gemini',
                label: 'Gemini',
                remainingPct: 87,
                weeklyRemainingPct: 25,
                isCurrentSessionModel: true,
                fiveHourValueText: '~$39.15 left / ~$45.00 est.',
                fiveHourCompactValueText: '~$39',
            }],
        }), { appTopBarEnabled: true, appComposerRingEnabled: true });

        const topHost = dom.getTopBarHost()!;
        const compHost = dom.getComposerHost()!;
        const totalPill = findElements(topHost.shadowRoot, el => el.getAttribute('data-view') === 'total')[0];
        totalPill.dispatch('click');
        const qpBody = findElements(topHost.shadowRoot, el => el.classList.contains('acm-qp-body'))[0];

        expect(findElements(qpBody, el => el.getAttribute('data-kv') === 'est-quota-cap')).toHaveLength(0);
        expect(qpBody.textContent).not.toContain('~$39.15');
        const compCapSuppressed = findElements(compHost.shadowRoot, el => el.getAttribute('data-kv') === 'est-quota-cap')[0];
        expect(compCapSuppressed.style.display).toBe('none');

        // 2. When `7d` `$` IS present in `7d` mode, both TopBar Total & Composer display the `7d` `$` summary cleanly
        dom.handle.applyState(buildBaseOverlayPayload({
            quotaWindowMode: '7d',
            estQuotaCapSummary: undefined,
            sessionQuotaWeeklyPct: 94,
            sessionQuotaWeeklyValueText: '~$169.20 left / ~$180.00 est.',
            weeklyValueText: '~$169.20 left / ~$180.00 est.',
            sessionQuota5hPct: 87,
            sessionQuota5hValueText: '~$39.15 left / ~$45.00 est.',
            fiveHourValueText: '~$39.15 left / ~$45.00 est.',
        }), { appTopBarEnabled: true, appComposerRingEnabled: true });

        const totalCap7d = findElements(qpBody, el => el.getAttribute('data-kv') === 'est-quota-cap')[0];
        expect(totalCap7d).toBeDefined();
        expect(totalCap7d.textContent).toContain('~$169.20 left / ~$180.00 est.');
        const compCap7d = findElements(compHost.shadowRoot, el => el.getAttribute('data-kv') === 'est-quota-cap')[0];
        expect(compCap7d.style.display).toBe('');
        expect(compCap7d.textContent).toContain('~$169.20 left / ~$180.00 est.');

        // 3. When NO weekly reading exists anywhere (`sessionQuotaWeeklyPct: null`, `weeklyRemainingPct: null`), `7d` mode falls back to `5h` `$`
        dom.handle.applyState(buildBaseOverlayPayload({
            quotaWindowMode: '7d',
            estQuotaCapSummary: undefined,
            sessionQuotaWeeklyPct: null,
            sessionQuotaWeeklyValueText: undefined,
            weeklyValueText: undefined,
            sessionQuota5hPct: 87,
            sessionQuota5hValueText: '~$39.15 left / ~$45.00 est.',
            fiveHourValueText: '~$39.15 left / ~$45.00 est.',
            quotaPools: [{
                poolKey: 'gemini',
                label: 'Gemini',
                remainingPct: 87,
                weeklyRemainingPct: null,
                isCurrentSessionModel: true,
                fiveHourValueText: '~$39.15 left / ~$45.00 est.',
            }],
        }), { appTopBarEnabled: true, appComposerRingEnabled: true });

        const totalCapFallback5h = findElements(qpBody, el => el.getAttribute('data-kv') === 'est-quota-cap')[0];
        expect(totalCapFallback5h).toBeDefined();
        expect(totalCapFallback5h.textContent).toContain('~$39.15 left / ~$45.00 est.');
    });
});

// ─── 2. IDE VS Code StatusBarItem & Tooltip Budget Tests ────────────────────

describe('[v1.18.4] 2. IDE StatusBarItem, Tooltip Budget & Catalog Model Name Fix', () => {
    beforeEach(async () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-12-04T01:05:00Z'));
        await setLanguage('en', makeVscodeCtx());
    });

    afterEach(async () => {
        await setLanguage('en', makeVscodeCtx());
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('fixes raw call.responseModel slug display bug (#10) so gemini-4-hydrogen-tiered-high renders as Gemini 4 Hydrogen (Tiered High)', async () => {
        // 1. Populated modelDisplay + raw responseModel
        const snap1 = buildLatestCallSnapshot(makeGMCall({
            model: 'MODEL_PLACEHOLDER_M530',
            modelDisplay: 'Gemini 4 Hydrogen (Tiered High)',
            responseModel: 'gemini-4-hydrogen-tiered-high',
        }));
        expect(snap1.modelLabel).toBe('Gemini 4 Hydrogen (Tiered High)');

        // 2. Cold-start placeholder modelDisplay + raw responseModel
        const snap2 = buildLatestCallSnapshot(makeGMCall({
            model: 'MODEL_PLACEHOLDER_M530',
            modelDisplay: 'MODEL_PLACEHOLDER_M530',
            responseModel: 'gemini-4-hydrogen-tiered-high',
        }));
        expect(snap2.modelLabel).toBe('Gemini 4 Hydrogen (Tiered High)');

        // 3. Bare responseModel only (empty model & modelDisplay)
        const snap3 = buildLatestCallSnapshot(makeGMCall({
            model: '',
            modelDisplay: '',
            responseModel: 'gemini-4-hydrogen-tiered-high',
        }));
        expect(snap3.modelLabel).toBe('Gemini 4 Hydrogen (Tiered High)');

        // 4. End-to-end StatusBarManager Latest Call section across en / zh / both
        mockVscodeConfig({ density: 'auto', zoom: 0 });
        const createSpy = vi.spyOn(vscode.window, 'createStatusBarItem');
        const manager = new StatusBarManager();
        const item = createSpy.mock.results[0].value as vscode.StatusBarItem;

        manager.setTelemetry(makeGMSummary([
            makeGMCall({
                executionId: 'm530-subagent',
                model: 'MODEL_PLACEHOLDER_M530',
                modelDisplay: 'MODEL_PLACEHOLDER_M530',
                responseModel: 'gemini-4-hydrogen-tiered-high',
                createdAt: '2026-12-04T01:04:00Z',
            }),
        ]), 'conv-v1184');
        manager.update(makeContextUsage());

        expect((item.tooltip as vscode.MarkdownString).value).toContain('`Gemini 4 Hydrogen (Tiered High)`');
        expect((item.tooltip as vscode.MarkdownString).value).not.toContain('`gemini-4-hydrogen-tiered-high`');

        await setLanguage('zh', makeVscodeCtx());
        manager.refreshFromConfig();
        expect((item.tooltip as vscode.MarkdownString).value).toContain('`Gemini 4 Hydrogen (分级高)`');

        await setLanguage('both', makeVscodeCtx());
        manager.refreshFromConfig();
        expect((item.tooltip as vscode.MarkdownString).value).toContain('`Gemini 4 Hydrogen (Tiered High / 分级高)`');

        manager.dispose();
    });

    it('renders Q97%·~$39 on StatusBarItem when showQuotaValue is enabled, honoring window/direction modes and currencies', () => {
        mockVscodeConfig({ density: 'auto', zoom: 0 });
        const createSpy = vi.spyOn(vscode.window, 'createStatusBarItem');
        const manager = new StatusBarManager();
        const item = createSpy.mock.results[0].value as vscode.StatusBarItem;

        manager.setModelConfigs([
            {
                model: 'MODEL_PLACEHOLDER_M535',
                label: 'Gemini 4 Neon (XHigh)',
                supportsImages: true,
                allowedTiers: [],
                mimeTypeCount: 0,
                supportedMimeTypes: [],
                isRecommended: true,
                quotaInfo: { remainingFraction: 0.97, resetTime: '2026-12-04T04:00:00Z' },
            },
        ]);
        manager.setQuotaSummary({
            groups: [{
                pool: 'gemini',
                displayName: 'Gemini Models',
                fiveHour: {
                    bucketId: 'gemini-5h',
                    window: '5h',
                    displayName: '5h',
                    remainingFraction: 0.97,
                    resetTime: '2026-12-04T04:00:00Z',
                    resetAt: Date.parse('2026-12-04T04:00:00Z'),
                },
                weekly: {
                    bucketId: 'gemini-wk',
                    window: 'weekly',
                    displayName: 'Weekly',
                    remainingFraction: 0.80,
                    resetTime: '2026-12-10T00:00:00Z',
                    resetAt: Date.parse('2026-12-10T00:00:00Z'),
                },
                buckets: [],
            }],
        });

        // Build calibrated live QuotaCapEstimator projection ($40 implied 5h cap, $200 implied 7d cap)
        const estimator = new QuotaCapEstimator();
        const baseMs = Date.parse('2026-12-04T00:00:00Z');
        estimator.observe({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '5h',
            remainingFraction: 1.0,
            resetTime: '2026-12-04T04:00:00Z',
            isFreshReset: true,
            observedAtMs: baseMs,
        });
        estimator.observe({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '5h',
            remainingFraction: 0.90,
            resetTime: '2026-12-04T04:00:00Z',
            costUsdDelta: 4.0,
            localCallCount: 5,
            observedAtMs: baseMs + 60_000,
        });
        const proj5h = estimator.project({ account: 'alice@example.com', pool: 'gemini', window: '5h' }, { remainingFraction: 0.97 });

        estimator.observe({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '7d',
            remainingFraction: 1.0,
            resetTime: '2026-12-10T00:00:00Z',
            isFreshReset: true,
            observedAtMs: baseMs,
        });
        estimator.observe({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '7d',
            remainingFraction: 0.80,
            resetTime: '2026-12-10T00:00:00Z',
            costUsdDelta: 40.0,
            localCallCount: 20,
            observedAtMs: baseMs + 60_000,
        });
        const proj7d = estimator.project({ account: 'alice@example.com', pool: 'gemini', window: '7d' }, { remainingFraction: 0.80 });

        manager.setQuotaCapProjections({
            gemini: {
                fiveHour: proj5h,
                weekly: proj7d,
                compact5hValue: '~$39',
            },
        });

        // Default showQuotaValue === false -> classic "$(layers) 97%"
        manager.update(makeContextUsage());
        expect(item.text).toContain('$(layers) 97%');
        expect(item.text).not.toContain('Q97%·~$39');

        // Enable showQuotaValue -> renders "Q97%·~$39"
        manager.setDisplayPrefs({ showQuotaValue: true });
        manager.refreshFromConfig();
        expect(item.text).toContain('$(layers) Q97%·~$39');

        // Switch to 7d + used + CAD -> 20% used of $200 = $40 USD = CA$55.20
        manager.setCurrencyConfig('CAD');
        manager.setQuotaDisplayModes({ quotaWindowMode: '7d', quotaDirectionMode: 'used' });
        manager.refreshFromConfig();
        expect(item.text).toContain('Weekly quota used Q20%·~CA$55.20');

        manager.dispose();
    });

    it('renders 5h & 7d QuotaCapProjections + baseline delta badge in hover tooltip while strictly keeping <= 20 lines and <= 3500 chars across en, zh, and both', async () => {
        mockVscodeConfig({ density: 'auto', zoom: 0 });
        const createSpy = vi.spyOn(vscode.window, 'createStatusBarItem');
        const manager = new StatusBarManager();
        const item = createSpy.mock.results[0].value as vscode.StatusBarItem;

        manager.setPlanName('Pro', 'Google AI Ultra');
        manager.setCredits(18_500);
        manager.setBillingDay(15);
        manager.setQuotaRunways({
            gemini: {
                pool: 'gemini',
                status: 'at_risk',
                burnRatePctPerHour: 22,
                estExhaustMs: 45 * 60_000,
                sampleCount: 6,
                spanMs: 30 * 60_000,
                recoveredRecently: false,
            } as any,
        });
        manager.setModelConfigs([
            {
                model: 'MODEL_PLACEHOLDER_M535',
                label: 'Gemini 4 Neon (XHigh)',
                supportsImages: true,
                allowedTiers: [],
                mimeTypeCount: 0,
                supportedMimeTypes: [],
                isRecommended: true,
                quotaInfo: { remainingFraction: 0.72, resetTime: '2026-12-04T04:00:00Z' },
            },
            {
                model: 'MODEL_PLACEHOLDER_M401',
                label: 'Claude Opus 5.5 (Medium)',
                supportsImages: true,
                allowedTiers: [],
                mimeTypeCount: 0,
                supportedMimeTypes: [],
                isRecommended: false,
                quotaInfo: { remainingFraction: 0.60, resetTime: '2026-12-04T03:30:00Z' },
            },
        ]);
        manager.setQuotaSummary({
            groups: [
                {
                    pool: 'gemini',
                    displayName: 'Gemini Models',
                    fiveHour: {
                        bucketId: 'g-5h',
                        window: '5h',
                        displayName: '5h',
                        remainingFraction: 0.72,
                        resetTime: '2026-12-04T04:00:00Z',
                        resetAt: Date.parse('2026-12-04T04:00:00Z'),
                    },
                    weekly: {
                        bucketId: 'g-wk',
                        window: 'weekly',
                        displayName: 'Weekly',
                        remainingFraction: 0.88,
                        resetTime: '2026-12-10T00:00:00Z',
                        resetAt: Date.parse('2026-12-10T00:00:00Z'),
                    },
                    buckets: [],
                },
                {
                    pool: 'premium',
                    displayName: 'Claude and GPT models',
                    fiveHour: {
                        bucketId: 'c-5h',
                        window: '5h',
                        displayName: '5h',
                        remainingFraction: 0.60,
                        resetTime: '2026-12-04T03:30:00Z',
                        resetAt: Date.parse('2026-12-04T03:30:00Z'),
                    },
                    weekly: {
                        bucketId: 'c-wk',
                        window: 'weekly',
                        displayName: 'Weekly',
                        remainingFraction: 0.75,
                        resetTime: '2026-12-09T00:00:00Z',
                        resetAt: Date.parse('2026-12-09T00:00:00Z'),
                    },
                    buckets: [],
                },
            ],
        });

        // Calibrate Gemini with pinned baseline ($60 -> live $45 = -25% shrunk) & Claude on baseline ($40)
        const est = new QuotaCapEstimator();
        const t0 = Date.parse('2026-12-04T00:00:00Z');
        est.pinBaseline({ account: 'alice@example.com', pool: 'gemini', window: '5h' }, { impliedCapUsd: 60 }, t0);
        est.observe({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '5h',
            remainingFraction: 1.0,
            resetTime: '2026-12-04T04:00:00Z',
            isFreshReset: true,
            observedAtMs: t0,
        });
        est.observe({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '5h',
            remainingFraction: 0.72,
            resetTime: '2026-12-04T04:00:00Z',
            costUsdDelta: 12.6,
            localCallCount: 8,
            observedAtMs: t0 + 120_000,
        });
        est.observe({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '7d',
            remainingFraction: 1.0,
            resetTime: '2026-12-10T00:00:00Z',
            isFreshReset: true,
            observedAtMs: t0,
        });
        est.observe({
            account: 'alice@example.com',
            pool: 'gemini',
            window: '7d',
            remainingFraction: 0.88,
            resetTime: '2026-12-10T00:00:00Z',
            costUsdDelta: 21.6,
            localCallCount: 12,
            observedAtMs: t0 + 120_000,
        });

        est.pinBaseline({ account: 'alice@example.com', pool: 'premium', window: '5h' }, { impliedCapUsd: 40 }, t0);
        est.observe({
            account: 'alice@example.com',
            pool: 'premium',
            window: '5h',
            remainingFraction: 1.0,
            resetTime: '2026-12-04T03:30:00Z',
            isFreshReset: true,
            observedAtMs: t0,
        });
        est.observe({
            account: 'alice@example.com',
            pool: 'premium',
            window: '5h',
            remainingFraction: 0.60,
            resetTime: '2026-12-04T03:30:00Z',
            costUsdDelta: 16.0,
            localCallCount: 6,
            observedAtMs: t0 + 120_000,
        });

        manager.setQuotaCapProjections({
            gemini: {
                fiveHour: est.project({ account: 'alice@example.com', pool: 'gemini', window: '5h' }),
                weekly: est.project({ account: 'alice@example.com', pool: 'gemini', window: '7d' }),
            },
            premium: {
                fiveHour: est.project({ account: 'alice@example.com', pool: 'premium', window: '5h' }),
            },
        });

        const gm = makeGMSummary([
            makeGMCall({
                executionId: 'p1',
                model: 'MODEL_PLACEHOLDER_M401',
                modelDisplay: 'Claude Opus 5.5 (Medium)',
                responseModel: 'claude-opus-5-5',
                createdAt: '2026-12-04T01:00:00Z',
            }),
            makeGMCall({
                executionId: 'e1',
                model: 'MODEL_PLACEHOLDER_M530',
                modelDisplay: 'Gemini 4 Hydrogen (Tiered High)',
                responseModel: 'gemini-4-hydrogen-tiered-high',
                retries: 2,
                retryTokensIn: 12_000,
                createdAt: '2026-12-04T01:03:00Z',
            }),
        ]);
        gm.totalRetryCount = 2;
        gm.totalRetryTokens = 12_000;
        gm.retryErrorCodes = { '429': 2 };
        manager.setTelemetry(gm, 'conv-v1184');
        manager.setCostSnapshot({ todayCostUsd: 9.85, sessionCostUsd: 2.45 });

        const orchUsage = makeContextUsage({
            orchestratorConfig: {
                planModel: 'MODEL_PLACEHOLDER_M401',
                executionModel: 'MODEL_PLACEHOLDER_M535',
            },
        });

        for (const lang of ['en', 'zh', 'both'] as const) {
            await setLanguage(lang, makeVscodeCtx());
            manager.update(orchUsage);

            const md = (item.tooltip as vscode.MarkdownString).value;
            expect(manager.buildRichTooltip()).toBe(md);

            const contentLines = countRenderedMarkdownContentLines(md);
            expect(contentLines, `content lines exceeded ${TOOLTIP_MAX_LINES} in ${lang}: ${contentLines}`).toBeLessThanOrEqual(TOOLTIP_MAX_LINES);
            expect(md.length, `char length exceeded ${TOOLTIP_MAX_CHARS} in ${lang}: ${md.length}`).toBeLessThanOrEqual(TOOLTIP_MAX_CHARS);
            expect(FORBIDDEN_GLOSSARY_RE.test(md)).toBe(false);

            // Implied 5h ($32.40 / $45.00) & 7d ($158.40 / $180.00) + -25% baseline delta badge survived!
            expect(md).toContain('32.40');
            expect(md).toContain('45.00');
            expect(md).toContain('158.40');
            expect(md).toContain('180.00');
            expect(md).toContain('-25%');
            // Pinned footer command bar is always preserved at bottom
            expect(md).toContain('command:antigravity-context-monitor.refresh');
        }

        manager.dispose();
    });

    it('enforces budgetTooltipSections hard <= 20 lines and <= 3500 chars invariants even under extreme bilingual section pressure', () => {
        const heavySections: HoverSection[] = [
            {
                id: 'hero',
                priority: 0,
                lines: Array.from({ length: 6 }, (_, i) => `**Bilingual Hero Row ${i} / 双语标题行 ${i}** · ${'X'.repeat(160)}`),
                compactLines: ['**Hero Compact / 精简标题**'],
            },
            {
                id: 'quota',
                priority: 0,
                lines: [
                    '| Pool / 配额池 | 5h | Weekly / 周配额 | Reset / 重置 |',
                    '| :--- | :--- | ---: | :--- |',
                    ...Array.from({ length: 12 }, (_, i) => `| Pool-${i} | **80%** (~$36/$45) | **90%** (~$162/$180) | ${'2h 15m · '.repeat(18)} |`),
                ],
                compactLines: ['$(shield) **Quota / 配额** · Gemini **80%** (~$36/$45)'],
            },
            {
                id: 'kpi',
                priority: 1,
                lines: Array.from({ length: 8 }, (_, i) => `KPI line ${i} · ${'Y'.repeat(180)}`),
                compactLines: ['KPI 1-line'],
            },
            {
                id: 'latest-call',
                priority: 3,
                lines: Array.from({ length: 5 }, (_, i) => `Latest line ${i} · ${'Z'.repeat(180)}`),
            },
            {
                id: 'alerts',
                priority: 4,
                lines: Array.from({ length: 6 }, (_, i) => `Alert line ${i} · ${'W'.repeat(180)}`),
            },
            {
                id: 'footer',
                priority: 0,
                pinBottom: true,
                lines: ['[$(dashboard) Overview / 总览](command:antigravity-context-monitor.showDetails) · [$(refresh) Refresh / 刷新](command:antigravity-context-monitor.refresh)'],
            },
        ];

        const budgeted = budgetTooltipSections(heavySections);
        expect(budgeted.contentLines).toBeLessThanOrEqual(TOOLTIP_MAX_LINES);
        expect(countSectionLines(budgeted.sections, 0)).toBeLessThanOrEqual(TOOLTIP_MAX_LINES);
        expect(budgeted.charCount).toBeLessThanOrEqual(TOOLTIP_MAX_CHARS);
        expect(budgeted.markdown.length).toBeLessThanOrEqual(TOOLTIP_MAX_CHARS);
        expect(budgeted.markdown).toContain('command:antigravity-context-monitor.refresh');
    });
});

// ─── 3. CLI agy-statusline Tests ─────────────────────────────────────────────

describe('[v1.18.4] 3. CLI agy-statusline (--show-quota-value, 10 Currencies, --max-width & Stdin Purity)', () => {
    const CLI_SOURCE_PATH = path.resolve(__dirname, '..', 'src', 'cli', 'agy-statusline-entry.ts');

    const CLI_QUOTA_FIXTURE: AgyStatusLinePayload = {
        cwd: '/Users/dev/workspace/acm-repo',
        conversation_id: 'conv-cli-v1184',
        conversation_title: 'Verify CLI Quota Value Formatting',
        model: {
            id: 'gemini-4-neon-xhigh',
            display_name: 'Gemini 4 Neon (XHigh)',
        },
        workspace: {
            project_dir: '/Users/dev/workspace/acm-repo',
        },
        context_window: {
            compaction_limit: 512_000,
            context_window_size: 1_048_576,
            used_tokens: 102_400,
        },
        cost: {
            total_usd: 1.25,
        },
        quota_pct: 80,
        quota_cap_usd: 50,
    };

    it('derives remaining quota value from quota_pct * quota_cap_usd and formats all 10 supported currencies (incl. CAD)', () => {
        expect(CURRENCY_CODES).toHaveLength(10);
        // 80% of $50 = $40 remaining / $50 cap
        const expectedQuotaPairs: Record<string, string> = {
            USD: 'Q 80% (~$40.00/~$50.00)',
            CNY: 'Q 80% (~¥290.00/~¥362.50)',
            EUR: 'Q 80% (~€36.80/~€46.00)',
            JPY: 'Q 80% (~JP¥6,160/~JP¥7,700)',
            GBP: 'Q 80% (~£31.60/~£39.50)',
            KRW: 'Q 80% (~₩55,600/~₩69,500)',
            HKD: 'Q 80% (~HK$311.20/~HK$389.00)',
            TWD: 'Q 80% (~NT$1,296/~NT$1,620)',
            CAD: 'Q 80% (~CA$55.20/~CA$69.00)',
            AUD: 'Q 80% (~A$61.60/~A$77.00)',
        };

        for (const code of CURRENCY_CODES) {
            const line = formatStatusLine(CLI_QUOTA_FIXTURE, { currency: code, color: false });
            expect(line, `currency ${code}`).toContain(expectedQuotaPairs[code]);
            expect(line).not.toContain('\n');
        }
    });

    it('supports --show-quota-value, --no-show-quota-value, automatic explicit USD detection, and bucket implied_cap_usd', async () => {
        expect(parseStatusLineArgs([], {}).showQuotaValue).toBe(false);
        expect(parseStatusLineArgs(['--show-quota-value'], {}).showQuotaValue).toBe(true);
        expect(parseStatusLineArgs(['--show-quota-value', '--no-show-quota-value'], {}).showQuotaValue).toBe(false);

        // 1. Automatic rendering when stdin JSON contains bucket implied_cap_usd (even without --show-quota-value flag)
        const bucketPayload: AgyStatusLinePayload = {
            model: { display_name: 'Claude Opus 5.5 (High)' },
            context_window: { context_window_size: 200_000, used_tokens: 50_000 },
            cost: { total_usd: 0.6 },
            quota: {
                'claude-5h': {
                    remaining_fraction: 0.5,
                    implied_cap_usd: 40,
                },
            },
        };
        const autoChunks: string[] = [];
        const inAuto = new PassThrough();
        inAuto.end(JSON.stringify(bucketPayload));
        const outAuto = new Writable({
            write(chunk, _enc, cb) {
                autoChunks.push(chunk.toString('utf8'));
                cb();
            },
        });
        await runStatusLineCli({ argv: ['--no-color', '--currency=CAD'], env: {}, stdin: inAuto, stdout: outAuto });
        // 50% of $40 = $20 -> CA$27.60 / CA$55.20
        expect(autoChunks.join('').trim()).toContain('Q 50% (~CA$27.60/~CA$55.20)');

        // 2. Explicit --no-show-quota-value suppresses dollar suffix while preserving Q 50%
        const optOutChunks: string[] = [];
        const inOptOut = new PassThrough();
        inOptOut.end(JSON.stringify(bucketPayload));
        const outOptOut = new Writable({
            write(chunk, _enc, cb) {
                optOutChunks.push(chunk.toString('utf8'));
                cb();
            },
        });
        await runStatusLineCli({ argv: ['--no-color', '--no-show-quota-value'], env: {}, stdin: inOptOut, stdout: outOptOut });
        const optOutLine = optOutChunks.join('').trim();
        expect(optOutLine).toContain('Q 50%');
        expect(optOutLine).not.toContain('CA$');
        expect(optOutLine).not.toContain('~$20');

        // 3. Passing --show-quota-value when stdin has NO dollar/cap fields stays honest (Q 75% only, never fabricates $0)
        const pctOnlyLine = formatStatusLine({
            model: { display_name: 'Gemini 4 Carbon' },
            context_window: { context_window_size: 200_000, used_tokens: 20_000 },
            quota: { gemini: { remaining_fraction: 0.75 } },
        }, { showQuotaValue: true, color: false });
        expect(pctOnlyLine).toContain('Q 75%');
        expect(pctOnlyLine).not.toContain('$0');
    });

    it('truncates safely under --max-width in both colored and --no-color modes without breaking ANSI sequences', () => {
        for (const maxWidth of [120, 74, 62, 48, 32]) {
            const plain = formatStatusLine(CLI_QUOTA_FIXTURE, {
                currency: 'CAD',
                color: false,
                showQuotaValue: true,
                showTitle: true,
                maxWidth,
            });
            expect(plain.length, `plain width <= ${maxWidth}`).toBeLessThanOrEqual(maxWidth);
            expect(plain).not.toContain('\x1b');

            const colored = formatStatusLine(CLI_QUOTA_FIXTURE, {
                currency: 'CAD',
                color: true,
                showQuotaValue: true,
                showTitle: true,
                maxWidth,
            });
            const visibleColored = colored.replace(CSI_STRIP_RE, '');
            expect(visibleColored.length, `colored visible width <= ${maxWidth}`).toBeLessThanOrEqual(maxWidth);
            // Every ESC [ sequence must terminate cleanly with 'm' (zero dangling escape fragments)
            const rawEscCount = (colored.match(/\x1b/g) || []).length;
            const validSgrCount = (colored.match(/\x1b\[[0-9;]*m/g) || []).length;
            expect(validSgrCount).toBe(rawEscCount);
        }

        // Verify progressive quota variant step-down: full (~CA$55.20/~CA$69.00) -> compact (· ~CA$55.20) -> minimal (Q 80%)
        const wide = formatStatusLine(CLI_QUOTA_FIXTURE, { currency: 'CAD', color: false, maxWidth: 110 });
        expect(wide).toContain('Q 80% (~CA$55.20/~CA$69.00)');
        const medium = formatStatusLine(CLI_QUOTA_FIXTURE, { currency: 'CAD', color: false, maxWidth: 74 });
        expect(medium).toContain('Q 80% · ~CA$55.20');
        const narrow = formatStatusLine(CLI_QUOTA_FIXTURE, { currency: 'CAD', color: false, maxWidth: 62 });
        expect(narrow).toContain('Q 80%');
        expect(narrow).not.toContain('~CA$55.20');
    });

    it('maintains 100% stdin purity (64 KB cap, zero state-v1.json reads, zero network/RPC imports)', () => {
        expect(MAX_STDIN_BYTES).toBe(64 * 1024);
        const src = fs.readFileSync(CLI_SOURCE_PATH, 'utf8');
        expect(src).not.toContain('state-v1.json');
        expect(src).not.toMatch(/\bfetch\s*\(/);
        expect(src).not.toMatch(/node:http|node:https|child_process/);
        expect(src).not.toMatch(/readFileSync|writeFileSync|promises\.readFile/);
    });
});

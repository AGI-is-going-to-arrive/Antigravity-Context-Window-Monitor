/** Regression coverage for the v1.18.5 display preferences and compaction history on both v2 hosts. */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { parse, serialize, type DefaultTreeAdapterTypes } from 'parse5';
import { mountWebviewClient } from '../src/client/browser/webview-main';
import { decodeCompactFallbackEnvelope } from '../src/client/browser/cdp-overlay-types';
import { serializeBoundedOverlayEnvelope } from '../src/app/cdp-injector';
import * as backendConnection from '../src/backend-connection';
import { createFastDurableState, makeModelConfig as makeConfig, makeUserStatusInfo as makeUserInfo } from './helpers/factories';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import {
    buildRedactedDiagnostics,
    buildSettingsBackupJson,
    parseAndValidateSettingsBackup,
    PORTABLE_SETTINGS_ALLOWLIST,
    type CdpStatus,
} from '../src/app/sidecar-types';
import type { CompactionCheckpoint, ContextBreakdownSnapshot } from '../src/context-breakdown';
import { buildPublishedMonitorObservation } from '../src/core/context-display';
import { FALLBACK_APP_VERSION } from '../src/core/version';
import type { LSInfo } from '../src/discovery';
import {
    DEFAULT_APP_SETTINGS,
    DurableState,
    normalizeAppSettings,
} from '../src/durable-state';
import {
    activate as activateIde,
    deactivate as deactivateIde,
    exportIdeRedactedDiagnostics,
    getSharedAppSettings,
    flushDurableState,
    syncFromDurableStateIfChanged,
} from '../src/extension';
import {
    getLanguage,
    setLanguageInMemory,
    t,
    translations,
    type Language,
} from '../src/i18n-core';
import type { ModelConfig } from '../src/models';
import type { ContextUsage, RawGeneratorMetadataEntry, TrajectorySummary } from '../src/tracker';
import { buildMonitorDocumentHtml } from '../src/webview-document';
import { getEditorialStyles } from '../src/webview-editorial-styles';
import { buildContextBreakdownCard, buildOverviewTabContent } from '../src/webview-overview-tab';
import { showMonitorPanel } from '../src/webview-panel';
import { getScript } from '../src/webview-script';
import { buildSettingsContent, normalizeMonitorDocumentSettings } from '../src/webview-settings-tab';
import { MiniElement as ElementStub, assertBalancedCssBraces, assertFrozenRichTipContract } from './helpers/rich-tip-contract';

const REPO_ROOT = path.resolve(__dirname, '..');
const NOW = Date.parse('2026-12-09T10:00:00Z');

/** Template strings inside the bundled JS and sample text are not elements in the document. */
function assertRenderedRichTips(html: string, label: string): void {
    const document = parse(html);
    const references: string[] = [];
    const ids = new Map<string, string[]>();
    function visit(parent: DefaultTreeAdapterTypes.ParentNode, inert = false): void {
        parent.childNodes = parent.childNodes.filter(child => child.nodeName !== '#comment');
        for (const child of parent.childNodes) {
            if (!('tagName' in child)) {
                // Keep visible text for the terminology checks, but never interpret text as an attribute.
                if ('value' in child) { child.value = child.value.replaceAll('"', '&quot;'); }
                continue;
            }
            for (const attr of child.attrs) {
                if (attr.name === 'data-tip-html-id') { references.push(attr.value); }
                if (attr.name === 'id' && !inert) {
                    ids.set(attr.value, [...(ids.get(attr.value) ?? []), child.tagName]);
                }
            }
            if (child.tagName === 'script' || child.tagName === 'style') {
                child.childNodes = [];
            } else if ('content' in child) {
                visit(child.content, true);
            } else {
                visit(child, inert);
            }
        }
    }
    visit(document);
    for (const id of references) {
        expect(id.trim().length, label).toBeGreaterThan(0);
        expect(ids.get(id), `${label}: missing or ambiguous template ${id}`).toEqual(['template']);
    }
    assertFrozenRichTipContract(serialize(document), label);
}

// Load the actual TS client. Only the bootstrap configuration comes from the shell serializer.
class MiniElement extends ElementStub {
    checked = false;
    set type(value: string) { this.setAttribute('type', value); }
    get type(): string { return this.getAttribute('type') ?? ''; }
    get tabIndex(): number { return Number(this.getAttribute('tabindex') ?? '-1'); }
    set tabIndex(n: number) { this.setAttribute('tabindex', String(n)); }
    scrollIntoView(): void {}
}

type EventData = Record<string, unknown>;
let client: ReturnType<typeof mountWebviewClient> | undefined;

function createWebviewHarness(opts?: { hideHoverTips?: boolean; innerWidth?: number }) {
    const body = new MiniElement('body');
    body.setAttribute('data-active-tab', 'overview');
    body.setAttribute('data-hide-hover-tips', opts?.hideHoverTips ? 'true' : 'false');
    const docListeners = new Map<string, Array<(e: EventData) => void>>();
    const winListeners = new Map<string, Array<(e: EventData) => void>>();
    let savedState: Record<string, unknown> = {};
    const postedMessages: EventData[] = [];

    const doc = {
        body,
        activeElement: null as MiniElement | null,
        documentElement: {
            clientWidth: opts?.innerWidth ?? 360,
            clientHeight: 640,
            style: { setProperty: () => {} },
            setAttribute: () => {},
        },
        getElementById(id: string): ElementStub | null {
            if (body.id === id) { return body; }
            return body.querySelector(`#${id}`);
        },
        querySelector(sel: string): ElementStub | null {
            return body.querySelector(sel);
        },
        querySelectorAll(sel: string): ElementStub[] {
            return body.querySelectorAll(sel);
        },
        createElement(tag: string) {
            return new MiniElement(tag);
        },
        addEventListener(type: string, fn: (e: EventData) => void) {
            const arr = docListeners.get(type) ?? [];
            arr.push(fn);
            docListeners.set(type, arr);
        },
        removeEventListener: () => {},
    };

    const win = {
        innerWidth: opts?.innerWidth ?? 360,
        innerHeight: 640,
        scrollY: 0,
        scrollTo: () => {},
        location: { href: 'http://127.0.0.1:49999/', origin: 'http://127.0.0.1:49999' },
        addEventListener(type: string, fn: (e: EventData) => void) {
            const arr = winListeners.get(type) ?? [];
            arr.push(fn);
            winListeners.set(type, arr);
        },
        removeEventListener: () => {},
        requestAnimationFrame: (fn: () => void) => { fn(); return 0; },
    };

    const runScript = (sendAction?: (message: EventData) => Promise<EventData>) => {
        const api = {
            getState: () => savedState,
            setState: (state: EventData) => { savedState = state; },
            postMessage: (message: EventData) => { postedMessages.push(message); },
        };
        if (sendAction) {
            Object.assign(win, { __ACM_BRIDGE__: {
                surface: 'app-sidecar',
                asVsCodeApi: () => api,
                isTrustedHostEvent: (e: EventData) => e.trusted === true,
                sendAction,
            } });
        }
        vi.stubGlobal('window', win);
        vi.stubGlobal('document', doc);
        vi.stubGlobal('Element', MiniElement);
        vi.stubGlobal('Node', MiniElement);
        vi.stubGlobal('acquireVsCodeApi', () => api);
        vi.stubGlobal('requestAnimationFrame', win.requestAnimationFrame);
        const script = getScript();
        const marker = 'mountWebviewClient(';
        const bootstrap = script.slice(script.lastIndexOf(marker) + marker.length, script.lastIndexOf(');})();'));
        client = mountWebviewClient(JSON.parse(bootstrap));
    };

    const dispatchBody = (type: string, ev: EventData) => {
        const event = { target: body, preventDefault() {}, stopPropagation() {}, ...ev };
        for (const listener of body.listeners.get(type) ?? []) { listener.call(body, event); }
    };
    const dispatchDoc = (type: string, ev: Record<string, unknown>) => {
        const fullEv = { preventDefault: () => {}, stopPropagation: () => {}, ...ev };
        for (const fn of docListeners.get(type) ?? []) {
            fn(fullEv);
        }
    };
    const dispatchWin = (type: string, ev: Record<string, unknown>) => {
        for (const fn of winListeners.get(type) ?? []) {
            fn(ev);
        }
    };

    return { body, doc, win, postedMessages, runScript, dispatchBody, dispatchDoc, dispatchWin };
}

// ─── Test Fixtures for Issue #92 ─────────────────────────────────────────────

function makeUsage(overrides: Partial<ContextUsage> = {}): ContextUsage {
    return {
        cascadeId: 'conv-main-001',
        title: 'Refactor context telemetry',
        model: 'MODEL_PLACEHOLDER_M535',
        modelDisplayName: 'Gemini 4 Neon (Extra High)',
        contextUsed: 92_000,
        contextLimit: 200_000,
        totalOutputTokens: 18_400,
        totalToolCallOutputTokens: 32_100,
        usagePercent: 46.0,
        stepCount: 42,
        status: 'CASCADE_RUN_STATUS_IDLE',
        isEstimated: false,
        lastModifiedTime: '2026-12-09T09:59:00Z',
        lastModelUsage: {
            model: 'MODEL_PLACEHOLDER_M535',
            inputTokens: 12_000,
            outputTokens: 1_500,
            cacheReadTokens: 80_000,
            cacheCreationTokens: 0,
            responseOutputTokens: 1_200,
        },
        checkpointModel: 'MODEL_PLACEHOLDER_M535',
        createdTime: '2026-12-09T09:30:00Z',
        lastUserInputTime: '2026-12-09T09:50:00Z',
        lastUserInputStepIndex: 38,
        repositoryName: '', gitOriginUrl: '', branchName: 'main', gitRootUri: '',
        estimatedDeltaSinceCheckpoint: 0,
        imageGenStepCount: 0,
        compressionDetected: false,
        checkpointCompressionDrop: 0,
        hasGaps: false,
        ...overrides,
    };
}

function makeBreakdown(checkpoints: CompactionCheckpoint[] = []): ContextBreakdownSnapshot {
    return {
        model: 'MODEL_PLACEHOLDER_M535',
        modelDisplayName: 'Gemini 4 Neon (Extra High)',
        usedTokens: 92_000,
        effectiveBudgetTokens: 200_000,
        nativeLimitTokens: 512_000,
        hasDualCap: true,
        effectivePct: 46.0,
        nativePct: 18.0,
        measurementState: 'measured',
        attributionSource: 'steps',
        segments: [
            {
                key: 'system',
                labelEn: 'System prompt',
                labelZh: '系统提示词',
                colorToken: '--ctx-cat-system',
                tokens: 18_000,
                pct: 9.0,
                sharePct: 19.6,
                itemCount: 1,
                topItems: [],
            },
            {
                key: 'user',
                labelEn: 'User messages',
                labelZh: '用户消息',
                colorToken: '--ctx-cat-user',
                tokens: 74_000,
                pct: 37.0,
                sharePct: 80.4,
                itemCount: 12,
                topItems: [],
            },
        ],
        compactionCheckpoints: checkpoints,
        largestItems: [],
        stepCount: 42,
        hasPromptSections: false,
    };
}

function makeModelConfig(): ModelConfig {
    return makeConfig('MODEL_PLACEHOLDER_M535', {
        label: 'Gemini 4 Neon (Extra High)',
        quotaInfo: { remainingFraction: 0.72, resetTime: '2026-12-09T14:30:00Z' },
    });
}

function makeDisabledCdpStatus(): CdpStatus {
    return {
        state: 'disabled',
        diagnosticCode: 'disabled',
        composerEnabled: false,
        topBarEnabled: false,
        platformGuide: {
            platform: 'darwin',
            command: 'open -a "/Applications/Antigravity.app" --args --remote-debugging-port=0',
            en: 'Launch with CDP',
            zh: '以 CDP 启动',
        },
    };
}

describe('[v2] Issue #91 (showPanelHoverTooltips) & Issue #92 (Session Compactions)', () => {
    const originalLang = getLanguage();
    const tmpDirs: string[] = [];

    afterEach(() => {
        client?.unmount();
        client = undefined;
        vi.unstubAllGlobals();
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        setLanguageInMemory(originalLang);
        while (tmpDirs.length > 0) {
            fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
        }
    });

    describe('1. Shared setting schema', () => {
        it('keeps both hosts on v2 and exposes a default-on IDE preference', () => {
            const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
            const plugin = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'app-plugin/plugin.json'), 'utf8'));
            expect(pkg.version).toMatch(/^2\./);
            expect(plugin.version).toBe(pkg.version);
            expect(FALLBACK_APP_VERSION).toBe(pkg.version);
            expect(pkg.scripts.package).toContain(`/v${pkg.version}`);

            const prop = pkg.contributes.configuration.properties['antigravityContextMonitor.showPanelHoverTooltips'];
            expect(prop).toBeDefined();
            expect(prop.type).toBe('boolean');
            expect(prop.default).toBe(true);
            expect(prop.description).toMatch(/hover/i);
            expect(prop.description).toContain('悬停');
            expect(prop.description).not.toContain('额度');
            expect(prop.description).not.toContain('令牌');
        });
    });

    // ─── 2. Issue #91: DurableState, Backup, Diagnostics & i18n ──────────────

    describe('2. Issue #91 — DurableState 3-way merge, Settings backup/diagnostics & bilingual i18n', () => {
        it('defaults showPanelHoverTooltips to true, normalizes booleans, and merges cleanly across concurrent hosts', async () => {
            expect(DEFAULT_APP_SETTINGS.showPanelHoverTooltips).toBe(true);
            expect(normalizeAppSettings({}).showPanelHoverTooltips).toBe(true);
            expect(normalizeAppSettings({ showPanelHoverTooltips: 'invalid' }).showPanelHoverTooltips).toBe(true);
            expect(normalizeAppSettings({ showPanelHoverTooltips: false }).showPanelHoverTooltips).toBe(false);

            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-v1185-ds-'));
            tmpDirs.push(dir);
            const statePath = path.join(dir, 'state-v1.json');

            const appWriter = createFastDurableState(statePath);
            await appWriter.patchAppSettings({ showPanelHoverTooltips: true, displayCurrency: 'USD' });
            await appWriter.flush();

            const ideWriter = createFastDurableState(statePath);
            expect(ideWriter.getAppSettings().showPanelHoverTooltips).toBe(true);

            // Concurrent edits: App disables hover tooltips while IDE switches display currency to CNY
            const writes = await Promise.all([
                appWriter.patchAppSettingsWithReceipt({ showPanelHoverTooltips: false }),
                ideWriter.patchAppSettingsWithReceipt({ displayCurrency: 'CNY' }),
            ]);
            for (const { receipt } of writes) { expect(receipt.committed).toBe(true); }
            const envelope = JSON.parse(fs.readFileSync(statePath, 'utf8'));
            expect(envelope.global.v2StorageMeta.epoch).toBe(2);

            const reader = new DurableState(statePath);
            const merged = reader.getAppSettings();
            expect(merged.showPanelHoverTooltips).toBe(false);
            expect(merged.displayCurrency).toBe('CNY');
        });

        it('supports showPanelHoverTooltips in portable settings backup and redacted diagnostics', () => {
            expect(PORTABLE_SETTINGS_ALLOWLIST).toContain('showPanelHoverTooltips');

            const { json } = buildSettingsBackupJson({ showPanelHoverTooltips: false, displayCurrency: 'USD' });
            const parsed = parseAndValidateSettingsBackup(json);
            expect(parsed.ok).toBe(true);
            if (parsed.ok) {
                expect(parsed.settingsPatch.showPanelHoverTooltips).toBe(false);
                expect(parsed.appliedKeys).toContain('showPanelHoverTooltips');
            }

            const invalid = parseAndValidateSettingsBackup({
                schemaVersion: 1,
                settings: { showPanelHoverTooltips: 'nope' },
            });
            expect(invalid.ok).toBe(false);

            const diagOff = buildRedactedDiagnostics({
                surface: 'app-sidecar',
                version: FALLBACK_APP_VERSION,
                counters: {},
                preferences: { showPanelHoverTooltips: false },
            });
            expect((diagOff.diagnostics.preferences as Record<string, unknown>).showPanelHoverTooltips).toBe(false);

            const diagDefault = buildRedactedDiagnostics({
                surface: 'ide',
                version: FALLBACK_APP_VERSION,
                counters: {},
                preferences: {},
            });
            expect((diagDefault.diagnostics.preferences as Record<string, unknown>).showPanelHoverTooltips).toBe(true);
        });

        it('counts only live tooltip templates and ignores script literals and comments', () => {
            const trigger = '<button data-popover-key="help" data-tip-html-id="real">?</button>';
            const script = '<script>const ref = \'data-tip-html-id="ghost"\'; const fake = \'<template id="real"></template>\';</script>';
            const actual = '<template id="real"><span>Help</span></template>';
            expect(() => assertRenderedRichTips(trigger + script + actual, 'valid')).not.toThrow();
            expect(() => assertRenderedRichTips(trigger + script + '<!--' + actual + '-->', 'missing')).toThrow(/missing or ambiguous template/);
            expect(() => assertRenderedRichTips(trigger + actual + actual, 'duplicate')).toThrow(/missing or ambiguous template/);
            expect(() => assertRenderedRichTips(trigger + actual + '<i title="forbidden"></i>', 'native')).toThrow(/native title/);
        });

        it.each(['en', 'zh', 'both'] as Language[])('renders #togglePanelHoverTooltips in Settings Group 1 and data-hide-hover-tips on <body> in %s', (lang) => {
            setLanguageInMemory(lang);
            expect(translations['settings.showPanelHoverTooltips']).toBeDefined();
            expect(translations['settings.showPanelHoverTooltipsHint']).toBeDefined();
            expect(t('settings.showPanelHoverTooltips', 'en')).toBe('Show panel hover tooltips');
            expect(t('settings.showPanelHoverTooltips', 'zh')).toBe('显示面板悬停浮动提示');

            const defaultSettingsHtml = buildSettingsContent([], undefined, undefined, {
                surface: 'app-sidecar',
                settings: normalizeMonitorDocumentSettings({}),
            });
            const group1Match = defaultSettingsHtml.match(/<details[^>]+id="settingsGroupDisplay"[\s\S]*?<\/details>\s*<details[^>]+id="settingsGroupTelemetry"/);
            expect(group1Match).not.toBeNull();
            expect(group1Match![0]).toContain('id="togglePanelHoverTooltips"');
            expect(group1Match![0]).toContain('data-app-setting="showPanelHoverTooltips"');
            expect(group1Match![0]).toContain('data-feedback-id="languagePreferenceFeedback"');
            expect(group1Match![0]).toContain('data-popover-key="settings-tip-panel-hover-tooltips"');
            expect(group1Match![0]).toMatch(/id="togglePanelHoverTooltips"[^>]*checked/);

            const disabledSettingsHtml = buildSettingsContent([], undefined, undefined, {
                surface: 'ide',
                appSettings: { showPanelHoverTooltips: false },
            });
            expect(disabledSettingsHtml).toContain('id="togglePanelHoverTooltips"');
            expect(disabledSettingsHtml).not.toMatch(/id="togglePanelHoverTooltips"[^>]*checked/);

            const docDefault = buildMonitorDocumentHtml({
                surface: 'app-sidecar',
                version: FALLBACK_APP_VERSION,
                currentUsage: makeUsage(),
            });
            expect(docDefault).toContain('data-hide-hover-tips="false"');

            const docDisabled = buildMonitorDocumentHtml({
                surface: 'app-sidecar',
                version: FALLBACK_APP_VERSION,
                currentUsage: makeUsage(),
                appSettings: { showPanelHoverTooltips: false },
            });
            expect(docDisabled).toContain('data-hide-hover-tips="true"');
            assertRenderedRichTips(docDisabled, `doc-hover-disabled-${lang}`);
        });
    });

    // ─── 3. Issue #91: WebView Client DOM Behavioral Tests ────────────────

    describe('3. Issue #91 — WebView client DOM behavior for mouseover, title, focusin, click & keyboard', () => {
        function populateTestDom(h: ReturnType<typeof createWebviewHarness>, checked: boolean) {
            const tabOverview = new MiniElement('div');
            tabOverview.setAttribute('id', 'tab-overview');
            tabOverview.setAttribute('class', 'tab-pane active');

            // Metric cell with rich tip + native title + nested child with native title
            const metricCell = new MiniElement('div');
            metricCell.setAttribute('class', 'overview-telemetry-cell');
            metricCell.setAttribute('tabindex', '0');
            metricCell.setAttribute('title', 'Native Metric Title');
            metricCell.setAttribute('data-popover-key', 'overview:metric:speed');
            metricCell.setAttribute('data-tip-title', 'Generation Speed');
            metricCell.setAttribute('data-tip-body', 'Token-weighted decode speed.');
            const metricChild = new MiniElement('span');
            metricChild.setAttribute('title', 'Nested Child Title');
            metricChild.textContent = '120 tok/s';
            metricCell.appendChild(metricChild);
            tabOverview.appendChild(metricCell);

            // Context breakdown card + slice for hover highlight preservation
            const ctxCard = new MiniElement('div');
            ctxCard.setAttribute('class', 'ctx-breakdown-card');
            const ctxSlice = new MiniElement('span');
            ctxSlice.setAttribute('class', 'ctx-seg-slice');
            ctxSlice.setAttribute('data-ctx-cat', 'messages');
            ctxSlice.setAttribute('data-popover-key', 'overview:ctx-bar:messages');
            ctxSlice.setAttribute('data-tip-title', 'Messages');
            ctxSlice.setAttribute('data-tip-body', 'Conversation turns.');
            ctxCard.appendChild(ctxSlice);
            tabOverview.appendChild(ctxCard);

            // ? help icon (.jargon-tip)
            const jargonHelp = new MiniElement('button');
            jargonHelp.setAttribute('type', 'button');
            jargonHelp.setAttribute('class', 'jargon-tip');
            jargonHelp.setAttribute('data-popover-key', 'jargon:dual-cap');
            jargonHelp.setAttribute('data-tip-title', 'Dual Cap');
            jargonHelp.setAttribute('data-tip-body', 'Effective budget vs native ceiling.');
            tabOverview.appendChild(jargonHelp);

            // Activity help icon (.act-tl-help-btn)
            const actHelp = new MiniElement('button');
            actHelp.setAttribute('type', 'button');
            actHelp.setAttribute('class', 'act-tl-help-btn');
            actHelp.setAttribute('data-popover-key', 'act:help');
            actHelp.setAttribute('data-tip-title', 'Activity Help');
            actHelp.setAttribute('data-tip-body', 'Timeline explanation.');
            tabOverview.appendChild(actHelp);

            // Explicit data-tip-pin="true" badge
            const pinBadge = new MiniElement('span');
            pinBadge.setAttribute('class', 'overview-precision-pill overview-compaction-pill');
            pinBadge.setAttribute('tabindex', '0');
            pinBadge.setAttribute('data-tip-pin', 'true');
            pinBadge.setAttribute('data-popover-key', 'overview:compaction-count');
            pinBadge.setAttribute('data-tip-title', 'Session Compactions');
            pinBadge.setAttribute('data-tip-body', '#12: 180k → 85k (−95k)');
            tabOverview.appendChild(pinBadge);

            // data-tip-html-id trigger + template
            const tpl = new MiniElement('template');
            tpl.setAttribute('id', 'tplTipBody');
            const tplContent = new MiniElement('div');
            tplContent.textContent = 'Rich template details';
            tpl.content = { cloneNode: () => tplContent };
            h.body.appendChild(tpl);

            const htmlTipBadge = new MiniElement('span');
            htmlTipBadge.setAttribute('class', 'html-tip-badge');
            htmlTipBadge.setAttribute('tabindex', '0');
            htmlTipBadge.setAttribute('data-tip-html-id', 'tplTipBody');
            htmlTipBadge.setAttribute('data-tip-title', 'Template Tip');
            tabOverview.appendChild(htmlTipBadge);

            // Settings toggle row with <label class="toggle-row" data-tip-body="...">
            const toggleLabel = new MiniElement('label');
            toggleLabel.setAttribute('class', 'toggle-row');
            toggleLabel.setAttribute('data-popover-key', 'settings-tip-panel-hover-tooltips');
            toggleLabel.setAttribute('data-tip-title', 'Show panel hover tooltips');
            toggleLabel.setAttribute('data-tip-body', 'Uncheck to stop floating cards.');
            const toggleCb = new MiniElement('input');
            toggleCb.setAttribute('type', 'checkbox');
            toggleCb.setAttribute('id', 'togglePanelHoverTooltips');
            toggleCb.setAttribute('data-app-setting', 'showPanelHoverTooltips');
            toggleCb.setAttribute('data-feedback-id', 'languagePreferenceFeedback');
            toggleCb.checked = checked;
            const toggleSpan = new MiniElement('span');
            toggleSpan.textContent = 'Show panel hover tooltips';
            toggleLabel.appendChild(toggleCb);
            toggleLabel.appendChild(toggleSpan);
            tabOverview.appendChild(toggleLabel);

            h.body.appendChild(tabOverview);
            return { metricCell, metricChild, ctxCard, ctxSlice, jargonHelp, actHelp, pinBadge, htmlTipBadge, toggleLabel, toggleCb, toggleSpan };
        }

        it('suppresses mouseover & focusin popups and native title fallback when disabled, while preserving click, Enter/Space pinning & ctx highlight', () => {
            const h = createWebviewHarness({ hideHoverTips: true });
            const dom = populateTestDom(h, false);
            h.runScript();

            const pop = h.doc.getElementById('acmRichTipPopover')!;
            expect(pop.hidden).toBe(true);

            // 1. mouseover on nested child inside rich-tip trigger:
            //    - MUST NOT open popover
            //    - MUST suppress native `title` on both trigger AND nested child
            h.dispatchBody('mouseover', { target: dom.metricChild });
            expect(pop.hidden).toBe(true);
            expect(dom.metricCell.getAttribute('title')).toBeNull();
            expect(dom.metricCell.getAttribute('data-suppressed-title')).toBe('Native Metric Title');
            expect(dom.metricChild.getAttribute('title')).toBeNull();
            expect(dom.metricChild.getAttribute('data-suppressed-title')).toBe('Nested Child Title');

            // 2. mouseover on context slice still highlights the category even when hover popovers are disabled
            h.dispatchBody('mouseover', { target: dom.ctxSlice });
            expect(pop.hidden).toBe(true);
            expect(dom.ctxCard.getAttribute('data-highlight-cat')).toBe('messages');

            // 3. focusin on rich-tip trigger does NOT open unpinned popover, but keeps ctx highlight
            h.dispatchBody('focusin', { target: dom.metricCell });
            expect(pop.hidden).toBe(true);
            h.dispatchBody('focusin', { target: dom.ctxSlice });
            expect(pop.hidden).toBe(true);
            expect(dom.ctxCard.getAttribute('data-highlight-cat')).toBe('messages');

            // 4. Explicit click on ? help icons (.jargon-tip & .act-tl-help-btn) opens pinned popover
            h.dispatchBody('click', { target: dom.jargonHelp });
            expect(pop.hidden).toBe(false);
            expect(pop.getAttribute('data-pinned')).toBe('true');
            expect(pop.getAttribute('role')).toBe('dialog');
            expect(h.doc.getElementById('acmRichTipTitle')!.textContent).toBe('Dual Cap');

            h.dispatchBody('click', { target: dom.actHelp });
            expect(pop.hidden).toBe(false);
            expect(pop.getAttribute('data-pinned')).toBe('true');
            expect(h.doc.getElementById('acmRichTipTitle')!.textContent).toBe('Activity Help');

            // 5. Explicit click on [data-tip-pin="true"] and [data-tip-html-id] opens pinned popover
            h.dispatchBody('click', { target: dom.pinBadge });
            expect(pop.hidden).toBe(false);
            expect(pop.getAttribute('data-pinned')).toBe('true');
            expect(h.doc.getElementById('acmRichTipBody')!.textContent).toContain('#12: 180k → 85k (−95k)');

            h.dispatchBody('click', { target: dom.htmlTipBadge });
            expect(pop.hidden).toBe(false);
            expect(pop.getAttribute('data-pinned')).toBe('true');
            expect(h.doc.getElementById('acmRichTipTitle')!.textContent).toBe('Template Tip');

            // Close via Escape
            h.dispatchDoc('keydown', { key: 'Escape' });
            expect(pop.hidden).toBe(true);

            // 6. Explicit keyboard Enter and Space on focused ? help icon and pinnable badge open pinned popover
            h.doc.activeElement = dom.jargonHelp;
            h.dispatchDoc('keydown', { key: 'Enter' });
            expect(pop.hidden).toBe(false);
            expect(pop.getAttribute('data-pinned')).toBe('true');
            // Second Enter toggles it closed
            h.dispatchDoc('keydown', { key: 'Enter' });
            expect(pop.hidden).toBe(true);

            h.doc.activeElement = dom.pinBadge;
            h.dispatchDoc('keydown', { key: ' ' });
            expect(pop.hidden).toBe(false);
            expect(pop.getAttribute('data-pinned')).toBe('true');
            h.dispatchDoc('keydown', { key: 'Escape' });
            expect(pop.hidden).toBe(true);

            // 7. Clicking settings <label class="toggle-row"> text does NOT pin a floating card
            h.dispatchBody('click', { target: dom.toggleSpan });
            expect(pop.hidden).toBe(true);
        });

        it('keeps requested details open and restores the last confirmed preference after an IDE save error', () => {
            const h = createWebviewHarness();
            const dom = populateTestDom(h, true);
            h.runScript();
            h.dispatchBody('click', { target: dom.pinBadge });
            dom.toggleCb.checked = false;
            h.dispatchBody('change', { target: dom.toggleCb });
            expect(h.doc.getElementById('acmRichTipPopover')?.getAttribute('data-pinned')).toBe('true');
            h.dispatchWin('message', { data: { command: 'configSaveFailed', key: 'showPanelHoverTooltips' } });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('false');
            expect(dom.toggleCb.checked).toBe(true);
        });

        it('rejects untrusted snapshots and reverses a failed App save without a poll', async () => {
            const h = createWebviewHarness();
            const dom = populateTestDom(h, true);
            const send = vi.fn(async () => ({ ok: false }));
            h.runScript(send);
            const detail = { snapshot: { data: { settings: { showPanelHoverTooltips: false } } } };
            h.dispatchWin('acm:snapshot', { detail });
            expect(dom.toggleCb.checked).toBe(true);
            dom.toggleCb.checked = false;
            h.dispatchBody('change', { target: dom.toggleCb });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('true');
            expect(send).toHaveBeenCalledTimes(1);
            expect(send).toHaveBeenCalledWith({ command: 'setAppSetting', key: 'showPanelHoverTooltips', value: false });
            await vi.waitFor(() => expect(dom.toggleCb.checked).toBe(true));
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('false');
            h.dispatchWin('acm:snapshot', { detail, trusted: true });
            expect(dom.toggleCb.checked).toBe(false);
        });

        it('immediately hides active unpinned hover tip when unchecking #togglePanelHoverTooltips and syncs across messages/snapshots', () => {
            const h = createWebviewHarness({ hideHoverTips: false });
            const dom = populateTestDom(h, true);
            h.runScript();

            const pop = h.doc.getElementById('acmRichTipPopover')!;

            // Default enabled: mouseover opens unpinned popover
            h.dispatchBody('mouseover', { target: dom.metricCell });
            expect(pop.hidden).toBe(false);
            expect(pop.getAttribute('data-pinned')).toBe('false');

            // Unchecking #togglePanelHoverTooltips immediately sets data-hide-hover-tips="true", hides unpinned tip & posts setAppSetting
            dom.toggleCb.checked = false;
            h.dispatchBody('change', { target: dom.toggleCb });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('true');
            expect(pop.hidden).toBe(true);
            expect(h.postedMessages).toContainEqual({
                command: 'setAppSetting',
                key: 'showPanelHoverTooltips',
                value: false,
            });

            // Re-enable via syncSettingsControls
            h.dispatchWin('message', {
                origin: 'http://127.0.0.1:49999',
                data: { command: 'syncSettingsControls', showPanelHoverTooltips: true },
            });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('false');
            expect(dom.toggleCb.checked).toBe(true);

            // Hover works again once re-enabled
            h.dispatchBody('mouseover', { target: dom.metricCell });
            expect(pop.hidden).toBe(false);

            // Disable via updateTabs
            h.dispatchWin('message', {
                origin: 'http://127.0.0.1:49999',
                data: { command: 'updateTabs', tabs: {}, showPanelHoverTooltips: false },
            });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('true');
            expect(dom.toggleCb.checked).toBe(false);
            expect(pop.hidden).toBe(true);

            // Re-enable via settingsSaved, then disable via acm:snapshot
            h.dispatchWin('message', {
                origin: 'http://127.0.0.1:49999',
                data: { command: 'settingsSaved', key: 'showPanelHoverTooltips', value: true },
            });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('false');

            h.dispatchWin('acm:snapshot', {
                detail: {
                    snapshot: {
                        tabs: {},
                        data: { appSettings: { showPanelHoverTooltips: false } },
                    },
                },
            });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('true');
            expect(dom.toggleCb.checked).toBe(false);

            // Tab-less acm:snapshot carrying top-level snap.settings.showPanelHoverTooltips also syncs immediately
            h.dispatchWin('acm:snapshot', {
                detail: {
                    snapshot: {
                        settings: { showPanelHoverTooltips: true },
                    },
                },
            });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('false');
            expect(dom.toggleCb.checked).toBe(true);

            h.dispatchWin('acm:snapshot', {
                detail: {
                    snapshot: {
                        settings: { showPanelHoverTooltips: false },
                    },
                },
            });
            expect(h.body.getAttribute('data-hide-hover-tips')).toBe('true');
            expect(dom.toggleCb.checked).toBe(false);
        });
    });

    // ─── 4. Issue #91: IDE VS Code Config Mirror & Panel Sync ────────────────

    describe('4. Issue #91 — IDE VS Code config mirror & panel sync', () => {
        const configValues: Record<string, unknown> = {};
        let onConfigChange: ((e: { affectsConfiguration: (k: string) => boolean }) => void) | null = null;
        let onPanelMessage: ((msg: Record<string, unknown>) => Promise<void> | void) | null = null;
        const panelPostedMessages: Array<Record<string, unknown>> = [];
        const updateCalls: Array<{ key: string; value: unknown }> = [];
        const origStateEnv = process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH;

        beforeEach(() => {
            for (const k of Object.keys(configValues)) { delete configValues[k]; }
            vi.spyOn(backendConnection, 'discoverPreferredBackend').mockResolvedValue(null);
            configValues.autoCheckUpdates = false;
            configValues.showPanelHoverTooltips = true;
            onConfigChange = null;
            onPanelMessage = null;
            panelPostedMessages.length = 0;
            updateCalls.length = 0;

            const win = vscode.window as unknown as Record<string, unknown>;
            win.createStatusBarItem = vi.fn(() => ({
                name: '', text: '', tooltip: undefined, backgroundColor: undefined, command: undefined,
                accessibilityInformation: undefined, show: vi.fn(), hide: vi.fn(), dispose: vi.fn(),
            }));
            win.createOutputChannel = vi.fn(() => ({ appendLine: vi.fn(), show: vi.fn(), dispose: vi.fn() }));
            win.createWebviewPanel = vi.fn(() => ({
                title: '', visible: true, active: true,
                reveal: vi.fn(), dispose: vi.fn(),
                onDidChangeViewState: vi.fn(() => ({ dispose: vi.fn() })),
                onDidDispose: vi.fn(() => ({ dispose: vi.fn() })),
                webview: {
                    html: '',
                    postMessage: vi.fn(async (m: Record<string, unknown>) => {
                        panelPostedMessages.push(m);
                        return true;
                    }),
                    onDidReceiveMessage: vi.fn((cb: typeof onPanelMessage) => {
                        onPanelMessage = cb;
                        return { dispose: vi.fn() };
                    }),
                },
            }));

            const ws = vscode.workspace as unknown as Record<string, unknown>;
            ws.workspaceFolders = [];
            ws.getConfiguration = vi.fn(() => ({
                get: <T>(key: string, def?: T): T => (key in configValues ? configValues[key] : def) as T,
                inspect: (key: string) => ({ globalValue: key in configValues ? configValues[key] : undefined }),
                update: vi.fn(async (key: string, val: unknown) => {
                    configValues[key] = val;
                    updateCalls.push({ key, value: val });
                }),
            }));
            ws.onDidChangeConfiguration = vi.fn((cb: typeof onConfigChange) => {
                onConfigChange = cb;
                return { dispose: vi.fn() };
            });
            ws.onDidChangeWorkspaceFolders = vi.fn(() => ({ dispose: vi.fn() }));
            (vscode.commands as unknown as Record<string, unknown>).registerCommand = vi.fn(() => ({ dispose: vi.fn() }));
        });

        afterEach(async () => {
            await deactivateIde();
            if (origStateEnv === undefined) {
                delete process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH;
            } else {
                process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = origStateEnv;
            }
        });

        it('mirrors showPanelHoverTooltips between IDE webview toggle, VS Code settings, DurableState, and redacted diagnostics', async () => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-v1185-ide-'));
            tmpDirs.push(dir);
            const statePath = path.join(dir, 'state-v1.json');
            process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = statePath;
            vi.stubEnv('ANTIGRAVITY_CLI_DATA_DIR', dir);

            const fakeCtx = {
                subscriptions: [] as Array<{ dispose: () => void }>,
                globalState: { get: <T>(_k: string, d?: T) => d, update: async () => {} },
                workspaceState: { get: <T>(_k: string, d?: T) => d, update: async () => {} },
                extension: { packageJSON: { version: FALLBACK_APP_VERSION } },
            } as unknown as vscode.ExtensionContext;

            const seed = createFastDurableState(statePath);
            await seed.updateGlobalWithReceipt('legacyMigrationDone', true);
            await seed.flush();
            activateIde(fakeCtx);
            showMonitorPanel({
                currentUsage: makeUsage(),
                allTrajectoryUsages: [makeUsage()],
                modelConfigs: [makeModelConfig()],
                userInfo: makeUserInfo(),
                monitorStatus: { state: 'active' },
            });

            expect(onPanelMessage).not.toBeNull();
            await onPanelMessage!({ command: 'setAppSetting', key: 'showPanelHoverTooltips', value: false });

            // Mirrored to VS Code configuration & persisted to DurableState
            expect(updateCalls.some(u => u.key === 'showPanelHoverTooltips' && u.value === false)).toBe(true);
            const onDisk = new DurableState(statePath).getAppSettings();
            expect(onDisk.showPanelHoverTooltips).toBe(false);
            expect(panelPostedMessages.some(m => m.command === 'syncSettingsControls' && m.showPanelHoverTooltips === false)).toBe(true);
            expect(panelPostedMessages.some(m => m.command === 'updateTabs' && m.showPanelHoverTooltips === false)).toBe(true);

            // Included in IDE redacted diagnostics
            const ideDiag = exportIdeRedactedDiagnostics();
            expect((ideDiag.diagnostics.preferences as Record<string, unknown>).showPanelHoverTooltips).toBe(false);

            // External VS Code settings edit flips it back to true and syncs to panel
            panelPostedMessages.length = 0;
            configValues.showPanelHoverTooltips = true;
            const affectsConfiguration = vi.fn((k: string) =>
                k === 'antigravityContextMonitor' || k === 'antigravityContextMonitor.showPanelHoverTooltips');
            onConfigChange!({ affectsConfiguration });
            expect(affectsConfiguration).toHaveBeenCalledWith('antigravityContextMonitor.showPanelHoverTooltips');
            expect(getSharedAppSettings().showPanelHoverTooltips).toBe(true);
            expect(panelPostedMessages.some(m => m.command === 'syncSettingsControls' && m.showPanelHoverTooltips === true)).toBe(true);
            expect((await flushDurableState()).committed).toBe(true);
            expect(new DurableState(statePath).getAppSettings().showPanelHoverTooltips).toBe(true);

            const app = createSidecarRuntimeProvider({
                statePath, autoStart: false, disableCliScan: true,
                enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
                deps: { homedir: () => dir, discoverLS: async () => null },
            });
            try {
                panelPostedMessages.length = 0;
                const off = await app.handleAction({ command: 'setAppSetting', key: 'showPanelHoverTooltips', value: false });
                expect(off.ok).toBe(true);
                expect(syncFromDurableStateIfChanged()).toBe(true);
                expect(configValues.showPanelHoverTooltips).toBe(false);
                expect(panelPostedMessages).toContainEqual(expect.objectContaining({ command: 'syncSettingsControls', showPanelHoverTooltips: false }));
                await onPanelMessage!({ command: 'setAppSetting', key: 'showPanelHoverTooltips', value: true });
                for (const viewMode of ['aux', 'sidebar'] as const) {
                    const snapshot = await app.getSnapshot({
                        viewMode, includeTabs: false, authScope: 'sdk',
                        subject: { verifiedPrincipalId: 'test', sessionId: 'panel', boundWindowId: viewMode },
                    });
                    expect(snapshot.data).toMatchObject({
                        settings: { showPanelHoverTooltips: true },
                        appSettings: { showPanelHoverTooltips: true },
                    });
                }
            } finally {
                await app.dispose();
            }
        });
    });

    // ─── 5. Issue #92: Overview Compaction Count, History & Anti-Stale-Leak ──

    describe('5. Issue #92 — Overview compaction count, multi-checkpoint history, fallback & anti-stale-leak guard', () => {
        it('N = 0: hides outer compaction pill & context chip, while ALWAYS showing Compactions: 0 right after Steps in diagnostics', () => {
            setLanguageInMemory('en');
            const html = buildOverviewTabContent(
                makeUsage({ compressionDetected: false }),
                [makeModelConfig()],
                makeUserInfo(),
                15,
                { state: 'active' },
                NOW,
                { contextBreakdown: makeBreakdown([]) },
            );

            expect(html).not.toContain('overview-compaction-pill');
            expect(html).not.toContain('data-compaction-count=');
            expect(html).not.toContain('ctx-compaction-chip');

            const diagSection = html.match(/<details id="overview-session-diagnostics"[\s\S]*?<\/details>/)?.[0] ?? '';
            expect(diagSection).toContain('data-popover-key="overview:diag:steps"');
            expect(diagSection).toContain('data-popover-key="overview:diag:compactions"');
            expect(diagSection.indexOf('overview:diag:steps')).toBeLessThan(diagSection.indexOf('overview:diag:compactions'));
            expect(diagSection).toMatch(/overview:diag:compactions[\s\S]*?<dt>Compactions<\/dt><dd>0<\/dd>/);
        });

        it('N = 1 (savedTokens > 0 AND savedTokens === 0): renders outer pill, diagnostics row & context composition chip cleanly', () => {
            setLanguageInMemory('en');

            // savedTokens > 0 preserves backward-compatible data-compaction-saved
            const cpSaved: CompactionCheckpoint = { stepIndex: 18, beforeTokens: 185_000, afterTokens: 92_000, savedTokens: 93_000 };
            const htmlSaved = buildOverviewTabContent(
                makeUsage({ compressionDetected: true }),
                [makeModelConfig()],
                makeUserInfo(),
                15,
                { state: 'active' },
                NOW,
                { contextBreakdown: makeBreakdown([cpSaved]) },
            );

            expect(htmlSaved).toContain('class="overview-precision-pill overview-compaction-pill" data-compaction-count="1"');
            expect(htmlSaved).toContain('Compactions: 1');
            expect(htmlSaved).toContain('data-compaction-count="1" data-compaction-saved="93000"');
            expect(htmlSaved).toContain('#18: 185k → 92k (−93k)');
            expect(htmlSaved).toContain('Total reclaimed: −93,000 tokens');

            // savedTokens === 0 STILL renders .ctx-compaction-chip with data-compaction-count="1"
            const cpZero: CompactionCheckpoint = { stepIndex: 22, beforeTokens: 120_000, afterTokens: 120_000, savedTokens: 0 };
            const cardZero = buildContextBreakdownCard(makeBreakdown([cpZero]));
            expect(cardZero).toContain('class="ctx-compaction-chip" data-compaction-count="1"');
            expect(cardZero).not.toContain('data-compaction-saved=');
            expect(cardZero).toContain('Compactions: 1');
            expect(cardZero).toContain('#22: 120k → 120k (−0)');
        });

        it('N = 3 and N = 10 (>8 cap): renders multi-compaction checkpoint history and total reclaimed tokens across en/zh/both', () => {
            const threeCheckpoints: CompactionCheckpoint[] = [
                { stepIndex: 12, beforeTokens: 180_000, afterTokens: 70_000, savedTokens: 110_000 },
                { stepIndex: 28, beforeTokens: 190_000, afterTokens: 85_000, savedTokens: 105_000 },
                { stepIndex: 41, beforeTokens: 175_000, afterTokens: 92_000, savedTokens: 83_000 },
            ];

            for (const lang of ['en', 'zh', 'both'] as Language[]) {
                setLanguageInMemory(lang);
                const html = buildOverviewTabContent(
                    makeUsage({ compressionDetected: true }),
                    [makeModelConfig()],
                    makeUserInfo(),
                    15,
                    { state: 'active' },
                    NOW,
                    { contextBreakdown: makeBreakdown(threeCheckpoints) },
                );

                expect(html).toContain('overview-compaction-pill" data-compaction-count="3"');
                expect(html).toContain('ctx-compaction-chip" data-compaction-count="3" data-compaction-saved="83000"');
                expect(html).toContain('#12: 180k → 70k (−110k)');
                expect(html).toContain('#28: 190k → 85k (−105k)');
                expect(html).toContain('#41: 175k → 92k (−83k)');
                expect(html).toContain('298,000 tokens');

                if (lang === 'en') {
                    expect(html).toContain('Compactions: 3');
                    expect(html).not.toContain('已压缩 3 次');
                } else if (lang === 'zh') {
                    expect(html).toContain('已压缩 3 次');
                    expect(html).not.toContain('Compactions: 3');
                } else {
                    expect(html).toContain('Compactions: 3');
                    expect(html).toContain('已压缩 3 次');
                }

                assertFrozenRichTipContract(html, `overview-compactions-3-${lang}`);
            }

            // N = 10 caps displayed checkpoint list to latest 8 while summing all 10 reclaimed tokens
            setLanguageInMemory('en');
            const tenCheckpoints: CompactionCheckpoint[] = Array.from({ length: 10 }, (_, idx) => ({
                stepIndex: (idx + 1) * 10,
                beforeTokens: 180_000,
                afterTokens: 100_000,
                savedTokens: 80_000,
            }));
            const htmlTen = buildOverviewTabContent(
                makeUsage({ compressionDetected: true }),
                [makeModelConfig()],
                makeUserInfo(),
                15,
                { state: 'active' },
                NOW,
                { contextBreakdown: makeBreakdown(tenCheckpoints) },
            );
            expect(htmlTen).toContain('data-compaction-count="10"');
            expect(htmlTen).toContain('+2 earlier');
            expect(htmlTen).not.toContain('#10: 180k → 100k');
            expect(htmlTen).not.toContain('#20: 180k → 100k');
            expect(htmlTen).toContain('#30: 180k → 100k');
            expect(htmlTen).toContain('#100: 180k → 100k');
            expect(htmlTen).toContain('Total reclaimed: −800,000 tokens');
        });

        it('falls back to effectiveCompactionCount = 1 when compressionDetected is true with empty compactionCheckpoints', () => {
            setLanguageInMemory('en');
            const html = buildOverviewTabContent(
                makeUsage({
                    compressionDetected: true,
                    previousContextUsed: 182_000,
                    contextUsed: 92_000,
                }),
                [makeModelConfig()],
                makeUserInfo(),
                15,
                { state: 'active' },
                NOW,
                { contextBreakdown: makeBreakdown([]) },
            );

            expect(html).toContain('class="overview-precision-pill overview-compaction-pill" data-compaction-count="1"');
            expect(html).toContain('Compactions: 1');
            expect(html).toMatch(/overview:diag:compactions[\s\S]*?<dt>Compactions<\/dt><dd>1<\/dd>/);
            expect(html).not.toContain('ctx-compaction-chip');
        });

        it('anti-stale-leak guard: never leaks prior conversation compactionCheckpoints when matchesObservation is false (Swarm worker inspect)', () => {
            setLanguageInMemory('en');
            const staleRootUsage = makeUsage({ cascadeId: 'conv-root-compacted', compressionDetected: true });
            const staleRootBreakdown = makeBreakdown([
                { stepIndex: 12, beforeTokens: 180_000, afterTokens: 70_000, savedTokens: 110_000 },
                { stepIndex: 24, beforeTokens: 190_000, afterTokens: 80_000, savedTokens: 110_000 },
                { stepIndex: 36, beforeTokens: 185_000, afterTokens: 85_000, savedTokens: 100_000 },
            ]);
            const workerObs = buildPublishedMonitorObservation({
                backendEpoch: 1,
                windowId: 'default',
                rootCascadeId: 'conv-root-compacted',
                subjectCascadeId: 'conv-worker-unsynced',
                subjectKind: 'worker',
                selectionRevision: 2,
                dataRevision: 4,
                measuredModel: null,
                tokenSource: 'unavailable',
                usedTokens: null,
                compactionLimit: 200_000,
                compactionLimitProvenance: 'model_catalog',
                nativeLimit: 512_000,
                nativeLimitProvenance: 'model_catalog',
                requestedBasis: 'compaction',
                speedMode: 'decode',
                speedSampleScope: 'none',
                speedCallId: null,
                displaySpeedTps: null,
                isZeroStepFresh: false,
                isIncomplete: true,
                observedAtMs: NOW,
            });

            const html = buildOverviewTabContent(
                staleRootUsage,
                [makeModelConfig()],
                makeUserInfo(),
                15,
                { state: 'active' },
                NOW,
                {
                    observation: workerObs,
                    inspectedMemberId: 'conv-worker-unsynced',
                    contextBreakdown: staleRootBreakdown,
                },
            );

            expect(html).not.toContain('overview-compaction-pill');
            expect(html).not.toContain('ctx-compaction-chip');
            expect(html).not.toContain('data-compaction-count=');
            expect(html).not.toContain('Compactions: 3');
        });
    });

    // ─── 6. Sidecar Runtime: #91 Persistence & #92 CDP compactionCount ───────

    describe('6. Sidecar runtime end-to-end: #91 setting persistence & #92 CDP overlay compactionCount', () => {
        function createStubOverlayManager() {
            const status = makeDisabledCdpStatus();
            return {
                setToggles: vi.fn(async () => status),
                getStatus: vi.fn(() => status),
                updatePayload: vi.fn(async () => status),
                recheck: vi.fn(async () => status),
                dispose: vi.fn(async () => {}),
            };
        }

        it('persists showPanelHoverTooltips across actions/renderHtml and emits accurate scoped compactionCount in CDP overlay payload', async () => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-v1185-sc-'));
            tmpDirs.push(dir);
            const statePath = path.join(dir, 'state-v1.json');

            const fakeLs: LSInfo = {
                pid: 4242,
                port: 51234,
                csrfToken: 'tok',
                surface: 'app',
                source: 'process',
                useTls: false,
            };
            let activeCascadeId = 'conv-compacted-3';
            const stepsByCascade: Record<string, Array<Record<string, unknown>>> = {
                'conv-compacted-3': [
                    { type: 'CORTEX_STEP_TYPE_USER_INPUT', userInput: { items: [{ text: 'Start task' }] } },
                    { type: 'CORTEX_STEP_TYPE_CHECKPOINT', checkpoint: { modelUsage: { inputTokens: 180_000, outputTokens: 1_000, cacheReadTokens: 0 }, memoryUsage: { inputTokensBefore: 180_000, inputTokensAfter: 90_000 } } },
                    { type: 'CORTEX_STEP_TYPE_CHECKPOINT', checkpoint: { modelUsage: { inputTokens: 170_000, outputTokens: 1_000, cacheReadTokens: 0 }, memoryUsage: { inputTokensBefore: 170_000, inputTokensAfter: 85_000 } } },
                    { type: 'CORTEX_STEP_TYPE_CHECKPOINT', checkpoint: { modelUsage: { inputTokens: 160_000, outputTokens: 1_000, cacheReadTokens: 0 }, memoryUsage: { inputTokensBefore: 160_000, inputTokensAfter: 80_000 } } },
                ],
                'conv-fallback-1': [
                    { type: 'CORTEX_STEP_TYPE_USER_INPUT', userInput: { items: [{ text: 'Truncated' }] } },
                ],
                'conv-clean-0': [
                    { type: 'CORTEX_STEP_TYPE_USER_INPUT', userInput: { items: [{ text: 'Fresh chat' }] } },
                ],
            };
            const gmByCascade: Record<string, RawGeneratorMetadataEntry[]> = {
                'conv-compacted-3': [
                    { stepIndices: [5], chatModel: { model: 'MODEL_PLACEHOLDER_M535', checkpointIndex: 0, usage: { inputTokens: 180_000, outputTokens: 1_000, cacheReadTokens: 0 } } },
                    { stepIndices: [12], chatModel: { model: 'MODEL_PLACEHOLDER_M535', checkpointIndex: 1, usage: { inputTokens: 70_000, outputTokens: 1_000, cacheReadTokens: 0 } } },
                    { stepIndices: [20], chatModel: { model: 'MODEL_PLACEHOLDER_M535', checkpointIndex: 1, usage: { inputTokens: 185_000, outputTokens: 1_000, cacheReadTokens: 0 } } },
                    { stepIndices: [28], chatModel: { model: 'MODEL_PLACEHOLDER_M535', checkpointIndex: 2, usage: { inputTokens: 80_000, outputTokens: 1_000, cacheReadTokens: 0 } } },
                    { stepIndices: [35], chatModel: { model: 'MODEL_PLACEHOLDER_M535', checkpointIndex: 2, usage: { inputTokens: 175_000, outputTokens: 1_000, cacheReadTokens: 0 } } },
                    { stepIndices: [41], chatModel: { model: 'MODEL_PLACEHOLDER_M535', checkpointIndex: 3, usage: { inputTokens: 85_000, outputTokens: 1_000, cacheReadTokens: 0 } } },
                ],
                'conv-fallback-1': [],
                'conv-clean-0': [],
            };
            const usageByCascade: Record<string, ContextUsage> = {
                'conv-compacted-3': makeUsage({ cascadeId: 'conv-compacted-3', stepCount: 42, compressionDetected: true }),
                'conv-fallback-1': makeUsage({ cascadeId: 'conv-fallback-1', stepCount: 1, compressionDetected: true }),
                'conv-clean-0': makeUsage({ cascadeId: 'conv-clean-0', stepCount: 1, compressionDetected: false }),
            };

            const runtime = createSidecarRuntimeProvider({
                version: FALLBACK_APP_VERSION,
                statePath,
                autoStart: false,
                disableCliScan: true,
                enableAutoUpdateCheck: false,
                enableAgyUsageAutoFallback: false,
                deps: {
                    homedir: () => dir,
                    processActivity: async () => false,
                    fetchGM: async () => null,
                    discoverLS: async () => fakeLs,
                    fetchFullUserStatus: async () => ({
                        configs: [makeModelConfig()],
                        userInfo: makeUserInfo(),
                    }),
                    getAllTrajectories: async () => ([
                        {
                            cascadeId: activeCascadeId,
                            summary: activeCascadeId,
                            stepCount: usageByCascade[activeCascadeId].stepCount,
                            status: 'CASCADE_RUN_STATUS_IDLE',
                            lastModifiedTime: '2026-12-09T10:00:00Z',
                        } as TrajectorySummary,
                    ]),
                    getContextUsage: async (_ls, traj) => usageByCascade[traj.cascadeId],
                    refreshWorkflowImageUsage: async (_ls, usage) => usage,
                    fetchTrajectoryGeneratorMetadata: async (_ls, cascadeId) => gmByCascade[cascadeId] ?? [],
                    fetchTrajectorySteps: async (_ls, cascadeId) => ({
                        ok: true,
                        steps: stepsByCascade[cascadeId] ?? [],
                        hasGaps: false,
                    }),
                    fetchOrchestratorSettings: async () => null,
                    fetchUserQuotaSummary: async () => null,
                    fetchAvailableModels: async () => null,
                    createCdpOverlayManager: createStubOverlayManager,
                    now: () => NOW,
                },
            });

            try {
                // 1. #91 default true -> toggle false -> persisted + SSR attribute updated
                expect(runtime.getAppSettings().showPanelHoverTooltips).toBe(true);
                const htmlBefore = await runtime.renderHtml({
                    viewMode: 'aux', pathname: '/', isSidecarEnv: true, version: FALLBACK_APP_VERSION,
                });
                expect(htmlBefore).toContain('data-hide-hover-tips="false"');

                const resOff = await runtime.handleAction({
                    command: 'setAppSetting',
                    key: 'showPanelHoverTooltips',
                    value: false,
                });
                expect(resOff.ok).toBe(true);
                expect(runtime.getAppSettings().showPanelHoverTooltips).toBe(false);
                expect(resOff.snapshot?.data).toMatchObject({
                    settings: { showPanelHoverTooltips: false }, appSettings: { showPanelHoverTooltips: false },
                });
                expect(resOff.messages?.some(m => m.command === 'syncSettingsControls' && m.showPanelHoverTooltips === false)).toBe(true);
                const invalid = await runtime.handleAction({ command: 'setAppSetting', key: 'showPanelHoverTooltips', value: 'false' });
                expect(invalid).toMatchObject({ ok: false, statusCode: 400 });
                expect(new DurableState(statePath).getAppSettings().showPanelHoverTooltips).toBe(false);

                const htmlAfter = await runtime.renderHtml({
                    viewMode: 'aux', pathname: '/', isSidecarEnv: true, version: FALLBACK_APP_VERSION,
                });
                expect(htmlAfter).toContain('data-hide-hover-tips="true"');

                // 2. #92 CDP payload compactionCount = 3 from compactionCheckpoints
                await runtime.pollNow(true);
                const payload3 = runtime.buildOverlayPayload(NOW);
                expect(payload3.cascadeId).toBe('conv-compacted-3');
                expect(payload3.compactionCount).toBe(3);
                expect(payload3.compactionDetected).toBe(true);
                const wire = serializeBoundedOverlayEnvelope(payload3);
                expect(wire.compactionCount).toBe(3);
                const compact = serializeBoundedOverlayEnvelope(payload3, 700);
                expect(decodeCompactFallbackEnvelope(JSON.parse(JSON.stringify(compact)))?.compactionCount).toBe(3);

                // 2b. #92 Anti-stale-leak in CDP payload when inspecting an unsynced Swarm worker
                const inspectRes = await runtime.handleAction({
                    command: 'inspectMember',
                    cascadeId: 'conv-unsynced-worker',
                });
                expect(inspectRes.ok).toBe(true);
                const payloadUnsynced = runtime.buildOverlayPayload(NOW);
                expect(payloadUnsynced.compactionCount).toBe(0);
                expect(payloadUnsynced.compactionDetected).toBe(false);
                await runtime.handleAction({ command: 'clearInspect' });

                // 3. #92 CDP payload compactionCount = 1 from compressionDetected fallback when checkpoints empty
                activeCascadeId = 'conv-fallback-1';
                await runtime.pollNow(true);
                const payload1 = runtime.buildOverlayPayload(NOW);
                expect(payload1.cascadeId).toBe('conv-fallback-1');
                expect(payload1.compactionCount).toBe(1);
                expect(payload1.compactionDetected).toBe(true);

                // 4. #92 CDP payload compactionCount = 0 on uncompacted conversation
                activeCascadeId = 'conv-clean-0';
                await runtime.pollNow(true);
                const payload0 = runtime.buildOverlayPayload(NOW);
                expect(payload0.cascadeId).toBe('conv-clean-0');
                expect(payload0.compactionCount).toBe(0);
                expect(payload0.compactionDetected).toBe(false);
            } finally {
                await runtime.dispose();
            }
        });
    });

    // ─── 7. Editorial Styles Integrity ───────────────────────────────────────

    describe('7. Editorial CSS balance and compaction pill styles', () => {
        it('keeps editorial stylesheet braces balanced and defines compaction pill & chip count styles', () => {
            const css = getEditorialStyles();
            assertBalancedCssBraces(css, 'editorial-v1185');
            expect(css).toContain('.overview-compaction-pill');
            expect(css).toContain('.ctx-compaction-count-badge');
        });
    });
});

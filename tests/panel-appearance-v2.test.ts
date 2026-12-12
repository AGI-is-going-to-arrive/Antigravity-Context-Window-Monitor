import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import * as backendConnection from '../src/backend-connection';
import { createSidecarRuntimeProvider, type SidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { buildSettingsBackupJson, parseAndValidateSettingsBackup, snapshotDimensions } from '../src/app/sidecar-types';
import {
    DurableState, PANEL_APPEARANCE_KEYS, PANEL_APPEARANCE_ENUMS, normalizeAppSettings,
    panelAppearanceSettings, type PanelAppearanceSettings,
} from '../src/durable-state';
import { activate, deactivate, flushDurableState, getSharedAppSettings, syncFromDurableStateIfChanged } from '../src/extension';
import { getCopyRegister, getLanguage, setCopyRegisterInMemory, setLanguageInMemory, type Language } from '../src/i18n-core';
import { showMonitorPanel } from '../src/webview-panel';
import { buildSettingsContent } from '../src/webview-settings-tab';
import { bindSystemThemeMediaListeners } from '../src/client/browser/drawer-shell';
import { mountPanelAppearance } from '../src/client/browser/panel-appearance';
import { buildPublishedMonitorObservation } from '../src/core/context-display';
import { buildDisplayMetadata } from '../src/core/display-identity';
import * as monitorOverview from '../src/monitor-overview';
import { buildMonitorDocumentHtml, buildMonitorTabsPayload, buildNativeHudHtml } from '../src/webview-document';
import { MiniElement } from './helpers/rich-tip-contract';

const plain: PanelAppearanceSettings = {
    themeMode: 'auto', autoThemePair: 'light-dark', a11yPatternOverlay: false, copyRegister: 'plain',
};
const custom: PanelAppearanceSettings = {
    themeMode: 'ink', autoThemePair: 'paper-ink', a11yPatternOverlay: true, copyRegister: 'technical',
};

const previousLanguage = getLanguage();
const previousRegister = getCopyRegister();
let directory: string;
let statePath: string;
let app: SidecarRuntimeProvider | undefined;
let activated = false;
const query = {
    viewMode: 'aux' as const, authScope: 'sdk', includeTabs: true,
    subject: { verifiedPrincipalId: 'panel', boundWindowId: 'one', sessionId: 'fixture' },
};

function openApp(): SidecarRuntimeProvider {
    return createSidecarRuntimeProvider({
        statePath, autoStart: false, enableAutoUpdateCheck: false, disableCliScan: true, enableAgyUsageAutoFallback: false,
        deps: { homedir: () => directory, discoverLS: async () => null },
    });
}

beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'acm-appearance-'));
    statePath = join(directory, 'state-v1.json');
    vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', statePath);
    vi.stubEnv('ANTIGRAVITY_CLI_DATA_DIR', directory);
});

afterEach(async () => {
    if (app) { await app.dispose(); app = undefined; }
    if (activated) { await deactivate(); activated = false; }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    setLanguageInMemory(previousLanguage);
    setCopyRegisterInMemory(previousRegister);
    rmSync(directory, { recursive: true, force: true });
});

describe('Shared panel appearance', () => {
    it('keeps a settings-only document, its controls and its incremental views on one register and palette', () => {
        setLanguageInMemory('en');
        setCopyRegisterInMemory('technical');
        const html = buildMonitorDocumentHtml({ surface: 'ide', settings: { ...custom, copyRegister: 'plain' } });
        expect(html).toMatch(/<body[^>]*data-theme-mode="ink"[^>]*data-auto-theme-pair="paper-ink"[^>]*data-a11y-pattern="true"[^>]*data-copy-register="plain"/);
        expect(html).toMatch(/id="themeModeSelect"[^>]*>[\s\S]*?value="ink" selected/);
        expect(html).toMatch(/id="overview-heading"[^>]*>Live Conversation Status<\/h2>/);
        const tabs = buildMonitorTabsPayload({ surface: 'ide', settings: custom, appSettings: plain });
        expect(tabs.overview).toMatch(/id="overview-heading"[^>]*>Live Conversation Status<\/h2>/);
        expect(getCopyRegister()).toBe('technical');
    });

    it('extracts active telemetry once per render, shares null results with the HUD and skips unavailable subjects', () => {
        const read = vi.spyOn(monitorOverview, 'extractOverviewTelemetry');
        const params = {
            surface: 'ide' as const, backendStatus: 'connected' as const, gmSummary: null,
            settings: { showNativeHudBar: true },
            ...buildDisplayMetadata({ scope: { host: 'ide', windowId: 'test' }, language: 'en', secret: new Uint8Array(32) }, {
                trajectories: [{ cascadeId: 'test-session' }], fallbacks: [], active: [], settled: [],
            }),
            activeConversationId: 'test-session', orchestratorPricingMode: 'strict' as const,
        };
        const tabs = buildMonitorTabsPayload(params);
        expect(tabs.nativeHud).toContain('id="nativeHudBar"');
        expect(read).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledWith(null, 'test-session', {}, 'strict');
        buildMonitorTabsPayload(params);
        expect(read).toHaveBeenCalledTimes(2);
        read.mockClear();
        for (const subjectCascadeId of [null, 'brand-new']) {
            const observation = buildPublishedMonitorObservation({
                backendEpoch: 1, windowId: 'test', selectionRevision: 2, dataRevision: 3,
                subjectCascadeId, isZeroStepFresh: subjectCascadeId !== null,
            });
            buildMonitorTabsPayload({ ...params, observation });
        }
        buildNativeHudHtml({ usage: null, modelConfigs: [], activeOverviewTelemetry: null });
        expect(read).toHaveBeenCalledTimes(0);
        buildNativeHudHtml({ usage: null, modelConfigs: [] });
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('keeps Auto in sync with the IDE and App even when the OS has opposite polarity', () => {
        const root = new MiniElement('body');
        const listeners = new Map<string, () => void>();
        const active = new Set<string>();
        const media = {
            matchMedia: (mediaQuery: string) => ({
                get matches() { return active.has(mediaQuery); },
                addEventListener: (_event: string, handler: () => void) => listeners.set(mediaQuery, handler),
                removeEventListener: () => listeners.delete(mediaQuery),
            }),
        };
        const settings = { ...custom, themeMode: 'auto' as PanelAppearanceSettings['themeMode'] };
        const controller = bindSystemThemeMediaListeners({
            rootEl: root as unknown as HTMLElement, getSettings: () => settings,
        }, media as unknown as Window);
        root.classList.add('vscode-dark');
        expect(controller.syncNow()).toBe('ink');
        root.setAttribute('data-vscode-theme-kind', 'vscode-light');
        expect(controller.syncNow()).toBe('paper');
        settings.themeMode = 'ink';
        root.setAttribute('data-vscode-theme-kind', 'vscode-high-contrast-light');
        expect(controller.syncNow()).toBe('hc-light');
        root.removeAttribute('data-vscode-theme-kind');
        root.classList.remove('vscode-dark');
        root.setAttribute('data-acm-host-theme', 'hc');
        expect(controller.syncNow()).toBe('hc-dark');
        root.setAttribute('data-acm-host-theme', 'light');
        expect(controller.syncNow()).toBe('ink');
        active.add('(forced-colors: active)');
        listeners.get('(forced-colors: active)')!();
        expect(root.getAttribute('data-acm-theme')).toBe('hc-light');
        active.clear();
        listeners.get('(forced-colors: active)')!();
        expect(root.getAttribute('data-acm-theme')).toBe('ink');
        controller.dispose();
        expect(listeners.size).toBe(0);
    });

    it('keeps the latest local preview until confirmed, then reverses a failed save without losing other settings', () => {
        const body = new MiniElement('body');
        body.setAttribute('data-acm-theme', 'light');
        const themeSelect = Object.assign(new MiniElement('select'), { value: 'auto' });
        const heading = new MiniElement('h2');
        const session = new MiniElement('span');
        session.className = 'overview-session-title';
        session.textContent = 'A projected session title';
        heading.appendChild(session);
        const doc = {
            body, getElementById: (id: string) => id === 'themeModeSelect' ? themeSelect : id === 'overview-heading' ? heading : null,
            querySelectorAll: () => [],
        };
        vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
        const sent: Array<{ value: unknown; done(ok: boolean): void }> = [];
        const failed = vi.fn();
        const chart = vi.fn();
        const ctrl = mountPanelAppearance({
            doc: doc as unknown as Document, onFailed: failed, onChartChange: chart,
            send: (_key, value, done) => sent.push({ value, done }),
        });
        ctrl.commit('themeMode', 'paper');
        ctrl.commit('themeMode', 'ink');
        expect(themeSelect.value).toBe('ink');
        expect(sent).toHaveLength(1);
        ctrl.sync({ themeMode: 'light', copyRegister: 'technical', a11yPatternOverlay: true });
        expect(ctrl.settings.themeMode).toBe('ink');
        expect(chart).toHaveBeenCalledWith('technical', true);
        expect(heading.textContent).toBe('A projected session title');
        sent[0].done(true);
        expect(sent.map(s => s.value)).toEqual(['paper', 'ink']);
        sent[1].done(false);
        expect(failed).toHaveBeenCalledTimes(1);
        expect(ctrl.effectiveTheme).toBe('paper');
        expect(themeSelect.value).toBe('paper');
        session.remove();
        body.setAttribute('data-lang', 'en');
        ctrl.sync({ themeMode: 'dark', copyRegister: 'plain', a11yPatternOverlay: false });
        expect(heading.textContent).toBe('Live Conversation Status');
        expect(chart).toHaveBeenLastCalledWith('plain', false);
        expect(themeSelect.value).toBe('dark');
        ctrl.dispose();
    });

    it('uses the same defaults for old storage and the IDE schema, and validates portable values', () => {
        const props = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')).contributes.configuration.properties;
        expect(panelAppearanceSettings(normalizeAppSettings({}))).toEqual(plain);
        for (const key of PANEL_APPEARANCE_KEYS) {
            const prop = props['antigravityContextMonitor.' + key];
            expect(prop.default).toBe(plain[key]);
            if (key !== 'a11yPatternOverlay') { expect(prop.enum).toEqual(PANEL_APPEARANCE_ENUMS[key]); }
            expect(normalizeAppSettings({ [key]: 'invalid' })[key]).toBe(plain[key]);
        }
        const { payload } = buildSettingsBackupJson({ ...custom, appTopBarEnabled: true });
        expect(payload.settings).toEqual(custom);
        expect(parseAndValidateSettingsBackup(payload)).toMatchObject({ ok: true, settingsPatch: custom });
        for (const key of PANEL_APPEARANCE_KEYS) {
            expect(parseAndValidateSettingsBackup({ ...payload, settings: { [key]: 'invalid' } }).ok).toBe(false);
        }
    });

    it.each(['en', 'zh', 'both'] as Language[])('exposes the real controls in the open appearance section in %s', lang => {
        setLanguageInMemory(lang);
        for (const surface of ['app-sidecar', 'ide'] as const) {
            const settings = buildSettingsContent([], undefined, undefined, { surface, appSettings: custom });
            expect(settings).toMatch(/id="settingsGroupDisplay"[^>]* open>/);
            expect(settings).toMatch(/id="themeModeSelect"[^>]*data-app-setting="themeMode"[^>]*>[\s\S]*?value="ink" selected/);
            expect(settings).toMatch(/id="autoThemePairField" hidden/);
            expect(settings).toMatch(/id="toggleA11yPatternOverlay"[^>]* checked/);
            expect(settings).toContain('fill="url(#acm-pat-hatch45)"');
            expect(settings).toContain('data-register-example="technical"');
            expect(settings).not.toMatch(/Wording Register|8-State|正交几何纹理|自动成对主题方案/);
            if (lang !== 'en') { expect(settings).toContain('外观与语言'); }
            if (lang !== 'zh') { expect(settings).toContain('Appearance &amp; Language'); }
        }
    });

    it('keeps non-overlapping appearance edits from two separate v2 writers', async () => {
        const left = new DurableState(statePath, { debounceMs: 0 });
        const right = new DurableState(statePath, { debounceMs: 0 });
        const results = await Promise.all([
            left.patchAppSettingsWithReceipt({ themeMode: 'ink', autoThemePair: 'paper-ink' }),
            right.patchAppSettingsWithReceipt({ a11yPatternOverlay: true, copyRegister: 'technical' }),
        ]);
        expect(results.map(r => r.receipt.committed)).toEqual([true, true]);
        expect(new DurableState(statePath).getAppSettings()).toMatchObject(custom);
        expect(JSON.parse(readFileSync(statePath, 'utf8')).global.v2StorageMeta.epoch).toBe(2);
    });

    it('invalidates cached App snapshots, rejects a bad batch atomically, and survives reopen on both entrypoints', async () => {
        app = openApp();
        const before = await app.getSnapshot(query);
        const invalid = await app.handleAction({ command: 'updateSettings', settings: { themeMode: 'light', a11yPatternOverlay: 'false' } });
        expect(invalid).toMatchObject({ ok: false, statusCode: 400 });
        expect(app.getAppSettings()).toMatchObject(plain);
        const update = await app.handleAction({ command: 'updateSettings', settings: custom });
        expect(update.ok).toBe(true);
        expect(update.messages).toContainEqual(expect.objectContaining({ command: 'syncSettingsControls', ...custom }));
        expect(update.snapshot?.data).toMatchObject({ settings: custom, appSettings: custom });
        const after = await app.getSnapshot(query);
        expect(after[snapshotDimensions]?.stateRevision).toBeGreaterThan(before[snapshotDimensions]!.stateRevision);
        expect(after[snapshotDimensions]?.copyRegister).toBe('technical');
        expect(after.meta?.dataSignatureHash).not.toBe(before.meta?.dataSignatureHash);
        expect(after.data).toMatchObject({ settings: custom, appSettings: custom });
        expect(app.buildOverlayPayload()).toMatchObject({ effectiveTheme: 'ink', a11yPatternOverlay: true, copyRegister: 'technical' });
        await app.dispose();
        app = openApp();
        expect(app.getAppSettings()).toMatchObject(custom);
        for (const viewMode of ['aux', 'sidebar'] as const) {
            const html = await app.renderHtml({ viewMode, pathname: viewMode === 'aux' ? '/' : '/full', version: '2.0.0', isSidecarEnv: true });
            expect(html).toMatch(/<body[^>]*data-acm-theme="ink"[^>]*data-a11y-pattern="true"[^>]*data-copy-register="technical"/);
            expect(html).toMatch(/id="toggleA11yPatternOverlay"[^>]* checked/);
        }
    });

    it('synchronizes real IDE panel messages, configuration edits and App actions in both directions', async () => {
        const fixture = new DurableState(statePath, { debounceMs: 0 });
        await fixture.updateGlobalWithReceipt('legacyMigrationDone', true);
        await fixture.patchAppSettings({ displayCurrency: 'CAD' });
        vi.spyOn(backendConnection, 'discoverPreferredBackend').mockResolvedValue(null);
        const config: Record<string, unknown> = { autoCheckUpdates: false, themeMode: 'paper' };
        vi.spyOn(vscode.workspace, 'getConfiguration').mockReturnValue({
            get: (key: string, fallback?: unknown) => config[key] ?? fallback,
            update: async (key: string, value: unknown) => { config[key] = value; },
            inspect: (key: string) => ({ globalValue: config[key] }),
        } as unknown as vscode.WorkspaceConfiguration);
        const ws = vscode.workspace as unknown as Record<string, unknown>;
        const disposable = { dispose() {} };
        const originalFoldersListener = ws.onDidChangeWorkspaceFolders;
        ws.onDidChangeWorkspaceFolders = () => disposable;
        let edit!: (event: { affectsConfiguration(key: string): boolean }) => void;
        vi.spyOn(vscode.workspace, 'onDidChangeConfiguration').mockImplementation(handler => {
            edit = handler;
            return disposable;
        });
        let message!: (data: Record<string, unknown>) => Promise<void>;
        const sent: Record<string, unknown>[] = [];
        const panel = {
            visible: true, active: true, reveal() {}, dispose() {}, onDidDispose: () => disposable,
            onDidChangeViewState: () => disposable,
            webview: {
                html: '',
                postMessage: async (data: Record<string, unknown>) => { sent.push(data); return true; },
                onDidReceiveMessage: (listener: typeof message) => { message = listener; return disposable; },
            },
        };
        vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue(panel as unknown as vscode.WebviewPanel);
        const state = { get: (_key: string, fallback?: unknown) => fallback, update: async () => {} };
        try {
            activate({ subscriptions: [], globalState: state, workspaceState: state, extension: { packageJSON: { version: '2.0.0' } } } as unknown as vscode.ExtensionContext);
            activated = true;
            await flushDurableState();
            showMonitorPanel({ currentUsage: null, allTrajectoryUsages: [], modelConfigs: [], userInfo: null });
            expect(panel.webview.html).toMatch(/<body[^>]*data-theme-mode="paper"/);
            for (const key of PANEL_APPEARANCE_KEYS) {
                await message({ command: 'setAppSetting', key, value: custom[key] });
            }
            expect(config).toMatchObject(custom);
            expect(sent).toContainEqual(expect.objectContaining({ command: 'syncSettingsControls', ...custom }));
            expect(sent).toContainEqual(expect.objectContaining({ command: 'updateTabs', ...custom }));
            app = openApp();
            expect(app.getAppSettings()).toMatchObject({ ...custom, displayCurrency: 'CAD' });
            config.themeMode = 'dark';
            edit({ affectsConfiguration: key => key === 'antigravityContextMonitor' || key === 'antigravityContextMonitor.themeMode' });
            expect(getSharedAppSettings().themeMode).toBe('dark');
            expect((await flushDurableState()).committed).toBe(true);
            expect((await app.getSnapshot(query)).data).toMatchObject({ appSettings: { themeMode: 'dark' } });
            const result = await app.handleAction({ command: 'updateSettings', settings: plain });
            expect(result.ok).toBe(true);
            sent.length = 0;
            expect(syncFromDurableStateIfChanged()).toBe(true);
            expect(config).toMatchObject(plain);
            expect(sent).toContainEqual(expect.objectContaining({ command: 'syncSettingsControls', ...plain }));
            await message({ command: 'setConfig', key: 'themeMode', value: 'unsupported' });
            expect(sent).toContainEqual(expect.objectContaining({ command: 'configSaveFailed', key: 'themeMode' }));
            expect(new DurableState(statePath).getAppSettings()).toMatchObject(plain);
        } finally {
            if (originalFoldersListener === undefined) { delete ws.onDidChangeWorkspaceFolders; }
            else { ws.onDidChangeWorkspaceFolders = originalFoldersListener; }
        }
    });
});

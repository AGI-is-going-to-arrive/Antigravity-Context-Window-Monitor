import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import * as backend from '../src/backend-connection';
import { DurableState } from '../src/durable-state';
import { activate, deactivate, flushDurableState, getSharedAppSettings } from '../src/extension';
import { getIdePanelHostBridge, resetIdePanelHostBridge } from '../src/ide-panel-types';
import { showMonitorPanel } from '../src/webview-panel';

vi.mock('vscode', async importOriginal => {
    const api = await importOriginal<typeof vscode>();
    return {
        ...api,
        env: { ...api.env, language: 'en' },
        workspace: { ...api.workspace, onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
    };
});

type Message = Record<string, unknown>;

function memoryState(): vscode.Memento {
    const values = new Map<string, unknown>();
    return {
        keys: () => [...values.keys()],
        get: <T>(key: string, fallback?: T) => values.has(key) ? values.get(key) as T : fallback,
        async update(key, value) {
            if (value === undefined) { values.delete(key); }
            else { values.set(key, value); }
        },
    };
}

// Keep the production panel, IDE settings bridge and disk writer in this test.
// Only the VS Code shell and discovery of a live backend are simulated.
describe('IDE palette settings', () => {
    let dir: string;
    let file: string;
    let receive: (message: Message) => Promise<void>;
    let close: (() => void) | undefined;
    let html: string;
    const messages: Message[] = [];
    const subscriptions: vscode.Disposable[] = [];
    const set = (key: string, value: string) => receive({ command: 'setAppSetting', key, value });

    beforeEach(async () => {
        dir = mkdtempSync(join(tmpdir(), 'acm-appearance-'));
        file = join(dir, 'state-v1.json');
        for (const key of ['HOME', 'USERPROFILE', 'APPDATA', 'XDG_STATE_HOME',
            'ANTIGRAVITY_CLI_DATA_DIR', 'ANTIGRAVITY_BRAIN_DIR', 'ANTIGRAVITY_DATA_DIR']) {
            vi.stubEnv(key, dir);
        }
        vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', file);
        vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValue(null);
        const panel = {
            visible: true,
            webview: {
                set html(value: string) { html = value; },
                postMessage: async (message: Message) => { messages.push(message); return true; },
                onDidReceiveMessage(fn: typeof receive) { receive = fn; },
            },
            onDidChangeViewState() {},
            onDidDispose(fn: () => void) { close = fn; },
        };
        vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue(panel as unknown as vscode.WebviewPanel);
        const context = {
            subscriptions, globalState: memoryState(), workspaceState: memoryState(),
            extension: { packageJSON: { version: '2.0.0' } },
        } as unknown as vscode.ExtensionContext;
        activate(context);
        expect((await flushDurableState()).committed).toBe(true);
        showMonitorPanel({
            context, initialTab: 'settings', currentUsage: null, allTrajectoryUsages: [], modelConfigs: [], userInfo: null,
        });
        messages.length = 0;
    });

    afterEach(async () => {
        close?.();
        close = undefined;
        await deactivate();
        for (const sub of subscriptions.splice(0)) { sub.dispose(); }
        resetIdePanelHostBridge();
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    });

    it('replaces the current settings document in the selected language only after the dropdown commits', async () => {
        const language = () => /<html lang="([^"]+)"/.exec(html)?.[1];
        expect(language()).toBe('en');
        const host = getIdePanelHostBridge();
        const previous = host.getSharedAppSettings().languagePreference;
        vi.spyOn(host, 'updateSharedAppSetting').mockResolvedValueOnce({
            ok: false, committed: false, normalizedKey: 'languagePreference',
        });
        await set('languagePreference', 'zh');
        expect(messages.some(m => m.command === 'configSaveFailed')).toBe(true);
        expect(messages.some(m => m.command === 'configSaved')).toBe(false);
        expect(language()).toBe('en');
        const restored = messages.filter(m => m.command === 'syncSettingsControls').at(-1);

        await set('languagePreference', 'zh');
        expect(messages.some(m => m.command === 'configSaved' && m.key === 'languagePreference')).toBe(true);
        expect(language()).toBe('zh-CN');
        expect(/<body [^>]*data-active-tab="settings"/.test(html)).toBe(true);
        expect(restored).toMatchObject({ languagePreference: previous });
        await set('languagePreference', 'en');
        expect(language()).toBe('en');
    });

    it('keeps the newer explicit mode when the earlier auto-pair receipt arrives last', async () => {
        const patch = DurableState.prototype.patchAppSettingsWithReceipt;
        let written!: () => void;
        let release!: () => void;
        const firstOnDisk = new Promise<void>(resolve => { written = resolve; });
        const held = new Promise<void>(resolve => { release = resolve; });
        vi.spyOn(DurableState.prototype, 'patchAppSettingsWithReceipt').mockImplementation(
            async function (this: DurableState, change) {
                const result = await patch.call(this, change);
                if (change.autoThemePair === 'paper-ink') {
                    written();
                    await held;
                }
                return result;
            },
        );

        const pair = set('autoThemePair', 'paper-ink');
        try {
            await firstOnDisk;
            await set('themeMode', 'auto');
            expect(getSharedAppSettings().themeMode).toBe('auto');
        } finally {
            release();
            await pair;
        }
        const expected = { autoThemePair: 'paper-ink', themeMode: 'auto' };
        const disk = new DurableState(file);
        try { expect(disk.getAppSettings()).toMatchObject(expected); }
        finally { disk.dispose(); }
        expect(messages.filter(m => m.command === 'configSaved').map(m => m.key))
            .toEqual(['themeMode', 'autoThemePair']);
        expect(getSharedAppSettings()).toMatchObject(expected);
        expect(messages.filter(m => m.command === 'syncSettingsControls').at(-1)).toMatchObject(expected);
    });

    it('rejects a stale IDE currency without overwriting an App rate, then accepts an explicit retry', async () => {
        await set('displayCurrency', 'CAD');
        const app = new DurableState(file, { debounceMs: 0 });
        try {
            await app.patchAppSettings({ displayCurrency: 'JPY', customFxRate: 151 });
            const edit = { command: 'setAppSetting', key: 'customFxRate', expectedCurrency: 'CAD', value: 1.4 };
            messages.length = 0;
            await receive(edit);
            expect(messages).toContainEqual(expect.objectContaining({ command: 'configSaveFailed', key: 'customFxRate' }));
            expect(messages).not.toContainEqual(expect.objectContaining({ command: 'configSaved', key: 'customFxRate' }));
            for (const command of ['syncSettingsControls', 'updateTabs']) {
                expect(messages).toContainEqual(expect.objectContaining({ command, displayCurrency: 'JPY', customFxCurrency: 'JPY', customFxRate: 151 }));
            }
            await receive({ ...edit, expectedCurrency: 'JPY', value: 150 });
            expect(messages).toContainEqual(expect.objectContaining({ command: 'configSaved', key: 'customFxRate' }));
            app.reloadIfChanged();
            expect(app.getAppSettings()).toMatchObject({ displayCurrency: 'JPY', customFxCurrency: 'JPY', customFxRate: 150 });
            await receive({ ...edit, expectedCurrency: 'JPY', value: null });
            app.reloadIfChanged();
            expect(app.getAppSettings()).toMatchObject({ displayCurrency: 'JPY', customFxCurrency: null, customFxRate: null });
        } finally { app.dispose(); }
    });
});

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createSidecarRuntimeProvider, type SidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { createSidecarHandler } from '../src/app/sidecar-server';
import type { CdpStatus } from '../src/app/sidecar-types';
import { paletteView, type PaletteItem } from '../src/core/palette-profile';
import { namespaceIO } from '../src/core/sharded-json-store';
import { DurableState, panelAppearanceSettings } from '../src/durable-state';
import { getIdePanelHostBridge, registerIdePanelHostBridge } from '../src/ide-panel-types';
import { refreshMonitorPanelLanguage, showMonitorPanel, syncMonitorPanelPalette } from '../src/webview-panel';

const initialBridge = getIdePanelHostBridge();
const draft = { name: 'Orchid Canary', base: 'neon', light: { accent: '#135BDF' }, dark: { meter: '#A23CEF' } };
const item: PaletteItem = { id: 'u-87654321', ...draft };
const read = { type: 'palette', requestId: 'editor.1' };
const write = { ...read, expectedRev: 0, change: { op: 'save', item, apply: true } };
const committed = { v: 1, rev: 1, activeId: item.id, items: [item] };
const reply = { type: 'paletteResult', requestId: read.requestId };
let dir: string;
let file: string;
let store: DurableState;
let provider: SidecarRuntimeProvider | undefined;
let closePanel: (() => void) | undefined;

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'acm-palette-host-'));
    for (const key of ['HOME', 'USERPROFILE', 'ANTIGRAVITY_CLI_DATA_DIR']) { vi.stubEnv(key, dir); }
    file = join(dir, 'state-v1.json');
    store = new DurableState(file, { debounceMs: 0 });
});

afterEach(async () => {
    closePanel?.();
    registerIdePanelHostBridge(initialBridge);
    vi.restoreAllMocks();
    await provider?.dispose();
    provider = undefined;
    store.dispose();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
});

type Message = Record<string, unknown>;
class SdkResponse {
    readonly status: number;
    constructor(readonly body: string, init: { status: number }) { this.status = init.status; }
    json(): Message { return JSON.parse(this.body); }
}
type Route = (data?: Message) => Promise<SdkResponse>;

async function appRoutes() {
    const status: CdpStatus = { state: 'disabled', composerEnabled: false, topBarEnabled: false,
        platformGuide: { platform: 'linux', command: '', en: '', zh: '' } };
    provider = createSidecarRuntimeProvider({
        statePath: file, dataDir: dir, autoStart: false, disableCliScan: true,
        enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: {
            homedir: () => dir, discoverLS: async () => null,
            createCdpOverlayManager: () => ({
                getStatus: () => status, updatePayload: async () => status, setToggles: async () => status,
                dispose: async () => {},
            }),
        },
    });
    const handler = createSidecarHandler(provider, { version: '2.0.0', isSidecarEnv: true });
    const pages = new Map<string, Route>();
    const apis = new Map<string, Route>();
    // Exercise the actual SDK adapter, including token removal before validating message fields.
    const emitWarning = process.emitWarning;
    try {
        const main = await import(join(__dirname, '../app-plugin/sidecars/context_monitor/main.mjs'));
        main.registerSdkRoutes({ page: pages.set.bind(pages), api: apis.set.bind(apis) }, SdkResponse, handler);
    } finally { process.emitWarning = emitWarning; }
    const post = apis.get('/api/action')!;
    async function connect(viewMode: 'aux' | 'sidebar') {
        const page = await pages.get(viewMode === 'aux' ? '/' : '/full')!();
        expect(page.status).toBe(200);
        expect(page.body.includes(item.name)).toBe(false);
        const launchNonce = /var\s+LAUNCH_NONCE\s*=\s*"([a-f0-9]{64})"/.exec(page.body)?.[1];
        const windowId = /var\s+windowId\s*=\s*"([^"]+)"/.exec(page.body)?.[1];
        expect(launchNonce).toBeTruthy();
        expect(windowId).toBeTruthy();
        const exchange = { command: 'exchangeLaunchNonce', launchNonce, viewMode };
        const session = await post(exchange);
        expect(session.status).toBe(200);
        const result = session.json().result as { boundWindowId: string; sessionToken: string };
        expect(result.boundWindowId).toBe(windowId);
        expect((await post(exchange)).status).toBe(403);
        return { viewMode, windowId: result.boundWindowId, sdkSessionToken: result.sessionToken };
    }
    return { post, connect, handler, state: provider.getDurableState(), snapshot: apis.get('/api/snapshot')! };
}

function idePanel() {
    const sent: Message[] = [];
    const apply = vi.fn(store.applyPaletteMutation.bind(store));
    registerIdePanelHostBridge({
        ...initialBridge, getSharedAppSettings: () => store.getAppSettings(),
        getPaletteProfile: () => store.getPaletteProfile(), getPaletteView: () => paletteView(store.getPaletteProfile()),
        syncDurableStateFromDisk: () => store.reloadIfChanged(), applyPaletteMutation: apply,
    });
    let receive!: (msg: Message) => Promise<void>;
    let dispose!: () => void;
    let changeView!: (event: { webviewPanel: { active: boolean; visible: boolean } }) => void;
    const panel = {
        visible: true,
        webview: {
            html: '', postMessage: async (msg: Message) => { sent.push(msg); return true; },
            onDidReceiveMessage(cb: typeof receive) { receive = cb; },
        },
        onDidChangeViewState(cb: typeof changeView) { changeView = cb; },
        onDidDispose(cb: typeof dispose) { dispose = cb; },
    };
    vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue(panel as unknown as vscode.WebviewPanel);
    showMonitorPanel({ currentUsage: null, allTrajectoryUsages: [], modelConfigs: [], userInfo: null });
    closePanel = () => { dispose(); closePanel = undefined; };
    function visible(value: boolean) {
        panel.visible = value;
        changeView({ webviewPanel: { active: value, visible: value } });
    }
    return { receive, visible, apply, sent, results: () => sent.filter(msg => msg.command === 'paletteResult') };
}

describe('palette editor host boundaries', () => {
    it('requires the exchanged SDK session, original panel and matching view for reads and writes', async () => {
        const { post, connect, handler } = await appRoutes();
        const aux = await connect('aux');
        const side = await connect('sidebar');
        const subject = { sessionId: 'test', boundWindowId: aux.windowId, verifiedPrincipalId: 'fixture' };
        for (const request of [read, write]) {
            for (const credentials of [
                { windowId: aux.windowId, viewMode: 'aux' },
                { ...aux, sdkSessionToken: '0'.repeat(64) },
                { ...aux, windowId: side.windowId },
                { ...aux, viewMode: side.viewMode },
            ]) {
                expect((await post({ ...credentials, ...request })).status).toBe(403);
            }
            const message = { ...request, windowId: aux.windowId, viewMode: 'aux' };
            for (const authScope of ['standalone', 'cdp'] as const) {
                expect((await handler.handleActionPayload(message, { authScope, subject })).status).toBe(403);
            }
        }
        expect((await post({ ...aux, ...write, requestId: 'x'.repeat(81) })).status).toBe(400);
        for (const invalid of [{ ...write, extra: true }, { ...read, expectedRev: 0 },
            { ...write, command: 'setAppSetting' }, { ...write, change: { ...write.change, item: { ...item, path: '/fixture' } } }]) {
            const response = await post({ ...aux, ...invalid });
            expect(response.status).toBe(200);
            expect(response.json()).toEqual({ ok: false, result: { ...reply, error: 'invalid' } });
        }
        expect((await post({ ...side, ...read })).json()).toEqual({
            ok: true, result: { ...reply, profile: { v: 1, rev: 0, activeId: 'pop', items: [] } },
        });
    });

    it('shares confirmed changes between AUX_PANE, SIDEBAR and IDE, returning conflicts only to the sender', async () => {
        const { post, snapshot, connect } = await appRoutes();
        const aux = await connect('aux');
        const ide = idePanel();
        expect((await snapshot(aux)).json().snapshot).toMatchObject({ data: {
            appSettings: { themeMode: 'light' },
            paletteView: { rev: 0, activeId: 'pop', base: 'pop', light: {}, dark: {} },
        } });
        const saved = await post({ ...aux, ...write });
        expect(saved.status).toBe(200);
        expect(saved.json()).toEqual({ ok: true, result: { ...reply, profile: committed } });
        const side = await connect('sidebar');
        const view = { rev: 1, activeId: item.id, base: item.base, light: item.light, dark: item.dark };
        const next = (await snapshot(side)).json();
        expect(next.snapshot).toMatchObject({ data: { paletteView: view } });
        expect(JSON.stringify(next).includes(item.name)).toBe(false);
        expect(ide.results()).toEqual([]);
        const response = { ...reply, command: 'paletteResult', __acmHostNonce: expect.stringMatching(/^[a-f0-9]{48}$/) };
        await ide.receive({ command: 'palette', ...write });
        expect(ide.results()).toEqual([{ ...response, error: 'conflict' }]);
        await ide.receive({ command: 'palette', ...read });
        expect(ide.results()[1]).toEqual({ ...response, profile: committed });
        ide.sent.length = 0;
        syncMonitorPanelPalette(paletteView(store.getPaletteProfile()), panelAppearanceSettings(store.getAppSettings()));
        expect(ide.sent).toContainEqual(expect.objectContaining({ command: 'syncSettingsControls', paletteView: view }));
        expect(JSON.stringify(ide.sent)).not.toContain(item.name);
        const change = { op: 'apply', id: 'neon' };
        await ide.receive({ ...read, command: 'palette', expectedRev: 1, change });
        const updated = { ...committed, activeId: 'neon', rev: 2 };
        expect(ide.results()).toEqual([{ ...response, profile: updated }]);
        const stale = await post({ ...side, ...write, expectedRev: 1 });
        expect(stale.status).toBe(200);
        expect(stale.json()).toEqual({ ok: false, result: { ...reply, error: 'conflict' } });
        expect((await post({ ...aux, ...read })).json()).toEqual({ ok: true, result: { ...reply, profile: updated } });
        expect((await snapshot(side)).json().snapshot).toMatchObject({ data: {
            paletteView: { rev: 2, activeId: 'neon', base: 'neon', light: {}, dark: {} },
        } });
    });

    it('keeps the entire palette out of preferences and redacted diagnostics, including active overrides', async () => {
        expect(await store.applyPaletteMutation(0, write.change)).toEqual({ profile: committed });
        const { post, connect } = await appRoutes();
        const aux = await connect('aux');
        for (const command of ['exportSettingsBackup', 'exportRedactedDiagnostics']) {
            const result = await post({ ...aux, command });
            expect(result.status).toBe(200);
            expect(result.json()).toMatchObject({ ok: true, content: expect.any(String) });
            expect(JSON.parse(String(result.json().content))).toBeTruthy();
            expect(result.body).not.toMatch(/paletteProfile|paletteView|Orchid Canary|u-87654321|135BDF|A23CEF/i);
        }
    });

    it('returns a bounded storage error on both transports without a phantom save or path disclosure', async () => {
        expect(await store.applyPaletteMutation(0, write.change)).toEqual({ profile: committed });
        const { post, connect, state } = await appRoutes();
        const aux = await connect('aux');
        const ide = idePanel();
        // Finish startup settings before targeting just the two palette transactions.
        expect((await state.flush()).committed).toBe(true);
        const replace = namespaceIO.replace;
        let failures = 0;
        const fault = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (source, target) => {
            if (dirname(target) === join(dir, 'telemetry-v2', 'receipts-a')) {
                failures++;
                throw Object.assign(new Error('private path ' + target), { code: 'EIO' });
            }
            return replace(source, target);
        });
        const message = { ...read, expectedRev: 1, change: { op: 'apply', id: 'neon' } };
        const response = await post({ ...aux, ...message });
        expect(response.status).toBe(200);
        expect(response.json()).toEqual({ ok: false, result: { ...reply, error: 'storage' } });
        await ide.receive({ ...message, command: 'palette' });
        fault.mockRestore();
        expect(failures).toBe(2);
        expect(ide.results()).toEqual([{ ...reply, command: 'paletteResult', error: 'storage',
            __acmHostNonce: expect.stringMatching(/^[a-f0-9]{48}$/) }]);
        expect(store.getPaletteProfile()).toEqual(committed);
        expect((await post({ ...aux, ...read })).json()).toEqual({ ok: true, result: { ...reply, profile: committed } });
    });

    it('rejects malformed IDE envelopes before calling the store', async () => {
        const ide = idePanel();
        const message = { command: 'palette', ...write };
        await ide.receive({ ...message, requestId: 'bad/id' });
        await ide.receive(Object.create(message));
        expect(ide.results()).toEqual([]);
        for (const malformed of [
            { ...message, type: 'other' }, { ...message, expectedRev: -1 }, { ...message, file: '/fixture' },
            { command: 'palette', ...read, change: write.change },
        ]) {
            await ide.receive(malformed);
            expect(ide.results().at(-1)).toEqual({ ...reply, command: 'paletteResult', error: 'invalid',
                __acmHostNonce: expect.stringMatching(/^[a-f0-9]{48}$/) });
        }
        expect(ide.results()).toHaveLength(4);
        expect(ide.apply).not.toHaveBeenCalled();
    });

    it.each(['hidden', 'rerendered', 'replaced'])('drops late IDE receipts after the owner is %s', async transition => {
        const ide = idePanel();
        const pending = ide.receive({ command: 'palette', ...write });
        expect(ide.apply).toHaveBeenCalledOnce();
        let current = ide;
        if (transition === 'hidden') {
            ide.visible(false);
            await ide.receive({ command: 'palette', ...write });
            ide.visible(true);
        } else if (transition === 'rerendered') {
            refreshMonitorPanelLanguage();
        } else {
            closePanel!();
            current = idePanel();
            await ide.receive({ command: 'palette', ...write });
            expect(current.apply).not.toHaveBeenCalled();
        }
        await pending;
        expect(ide.apply).toHaveBeenCalledOnce();
        expect(store.getPaletteProfile()).toEqual(committed);
        expect(ide.results()).toEqual([]);
        expect(current.results()).toEqual([]);
        await current.receive({ command: 'palette', ...read, requestId: 'fresh' });
        expect(current.results()).toMatchObject([{ requestId: 'fresh', profile: committed }]);
    });

    it('saves only a validated single palette to the IDE user-selected local JSON file', async () => {
        const ide = idePanel();
        const fileData = { v: 1, ...draft };
        const json = JSON.stringify(fileData);
        const request = { command: 'exportPalette', json };
        const target = vscode.Uri.file(join(dir, 'chosen.json'));
        const dialog = vi.fn<typeof vscode.window.showSaveDialog>();
        const saveFile = vi.fn(async (_uri: vscode.Uri, _bytes: Uint8Array) => {});
        const previousDialog = vscode.window.showSaveDialog;
        const previousWrite = vscode.workspace.fs.writeFile;
        const warning = vi.spyOn(vscode.window, 'showWarningMessage');
        Object.assign(vscode.window, { showSaveDialog: dialog });
        Object.assign(vscode.workspace.fs, { writeFile: saveFile });
        try {
            for (const malformed of [
                { ...request, path: target.fsPath }, { ...request, json: JSON.stringify(committed) },
                { ...request, json: JSON.stringify({ ...fileData, id: item.id }) },
                { ...request, json: json.padEnd(8193) },
            ]) { await ide.receive(malformed); }
            expect(dialog).not.toHaveBeenCalled();
            for (const chosen of [undefined, vscode.Uri.file(join(dir, 'config.txt')),
                Object.assign(vscode.Uri.file(target.fsPath), { scheme: 'vscode-remote' }),
                Object.assign(vscode.Uri.file(target.fsPath), { authority: 'remote' })]) {
                dialog.mockResolvedValueOnce(chosen);
                await ide.receive(request);
            }
            expect(saveFile).not.toHaveBeenCalled();
            dialog.mockResolvedValueOnce(target);
            await ide.receive(request);
            expect(dialog).toHaveBeenLastCalledWith({
                defaultUri: vscode.Uri.file(join(dir, 'acm-palette-v1.json')), filters: { JSON: ['json'] },
            });
            expect(saveFile).toHaveBeenCalledOnce();
            const [uri, bytes] = saveFile.mock.calls[0];
            expect(uri).toEqual(target);
            expect(JSON.parse(Buffer.from(bytes).toString('utf8'))).toEqual(fileData);
            dialog.mockResolvedValueOnce(target);
            const pending = ide.receive(request);
            closePanel!();
            await pending;
            expect(saveFile).toHaveBeenCalledOnce();
            expect(JSON.stringify([warning.mock.calls, ide.sent])).not.toContain(target.fsPath);
            expect(ide.apply).not.toHaveBeenCalled();
        } finally {
            Object.assign(vscode.window, { showSaveDialog: previousDialog });
            Object.assign(vscode.workspace.fs, { writeFile: previousWrite });
        }
    });
});

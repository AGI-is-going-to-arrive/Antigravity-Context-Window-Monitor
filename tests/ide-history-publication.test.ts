import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { afterEach, expect, it, vi } from 'vitest';
import { namespaceIO } from '../src/core/sharded-json-store';
import { currentHistory } from '../src/core/request-history';
import { DailyStore } from '../src/daily-store';
import { DurableState } from '../src/durable-state';
import { parseGMEntry } from '../src/gm/parser';
import { getIdePanelHostBridge, registerIdePanelHostBridge } from '../src/ide-panel-types';
import { showMonitorPanel, updateMonitorPanel } from '../src/webview-panel';
import { decodeRequestRows } from '../src/webview-requests-tab';
import { mountRequestsVirtualizer } from '../src/client/browser/requests-virtualizer';

const empty = { currentUsage: null, allTrajectoryUsages: [], allTrajectories: [], modelConfigs: [], userInfo: null };
const original = getIdePanelHostBridge();
type Frame = { command: string; tabs: { requests: string }; privacyMasked: boolean; displayPolicy: string };
let dir: string, peer: DurableState, reader: DurableState;
let dispose: () => void, message: (m: object) => Promise<void>, reveal: () => void;
let frames: Frame[], scope: object | undefined;

afterEach(() => {
    dispose?.();
    reader?.dispose();
    peer?.dispose();
    registerIdePanelHostBridge(original);
    vi.restoreAllMocks();
    vi.useRealTimers();
    rmSync(dir, { recursive: true, force: true });
});

const rows = (html: string) => decodeRequestRows(JSON.parse(
    html.match(/<template id="acmRequestsRowsJson"[^>]*>(.*?)<\/template>/s)![1],
));
const tabs = () => frames.filter(m => m.command === 'updateTabs');
const sizes = () => tabs().map(m => rows(m.tabs.requests).length);
const exportsSent = () => frames.filter(m => m.command === 'calendarExportResult');
function expectWithheld(html: string, checking: boolean) {
    expect(rows(html)).toEqual([]);
    // A full document includes both languages' empty-state strings in its bundled script.
    const ledger = html.slice(html.indexOf('<section class="req-tab-root"'), html.indexOf('<template id="acmRequestsRowsJson"'));
    expect(ledger).toMatch(checking ? /Verifying history|正在核验历史/ : /History unavailable|历史暂不可用/);
    expect(ledger).not.toMatch(/0 \/ 0|尚无请求记录|No requests recorded yet|private-id|private-trajectory/);
    expect(ledger).toMatch(/id="reqCountReadout"[^>]+>—<\/span>/);
    expect(ledger).toMatch(/id="reqExportCsvBtn"[^>]* disabled/);
    expect(ledger).toMatch(/id="reqDownloadCsvBtn"[^>]* disabled/);
    expect(ledger).toContain('id="reqRestoreBtn"');
}
const call = (i: number) => parseGMEntry({ executionId: 'call-' + i, stepIndices: [i],
    chatModel: { model: 'gemini-4-carbon', usage: { inputTokens: 31, outputTokens: 7 } } });

async function fixture(open = true) {
    dir = mkdtempSync(join(tmpdir(), 'acm-ide-publication-'));
    const file = join(dir, 'state-v1.json');
    const conv = { cascadeId: 'private-id', trajectoryId: 'private-trajectory', title: '', calls: [call(1)],
        totalSteps: 4, coveredSteps: 1, coverageRate: 0.25, checkpointSummaries: [] };
    const snapshot = { version: 1, snapshots: {}, gmConversations: { [conv.cascadeId]: conv } };
    writeFileSync(file, JSON.stringify({ version: 1, global: {}, workspaces: {
        '/fixture': { monitorSnapshotState: snapshot },
    } }));
    peer = new DurableState(file, { maxRetryAttempts: 0 });
    void peer.updateGlobalWithReceipt('languagePreference', 'zh');
    expect((await peer.flush()).committed).toBe(true);
    reader = new DurableState(file, { maxRetryAttempts: 0 });
    scope = {};
    frames = [];
    registerIdePanelHostBridge({ ...original,
        syncDurableStateFromDisk: () => reader.reloadIfChanged(),
        getRequestHistory: () => scope ? reader.getRequestHistory() : undefined,
        getHistorySource: () => scope ? { scope, store: reader } : undefined,
    });
    const panel = {
        visible: true, webview: {
            html: '', postMessage: async (m: Frame) => { frames.push(m); return true; },
            onDidReceiveMessage: (cb: typeof message) => { message = cb; },
        },
        onDidChangeViewState: (cb: (e: object) => void) => { reveal = () => cb({ webviewPanel: panel }); },
        onDidDispose: (cb: typeof dispose) => { dispose = cb; },
    };
    vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue(panel as unknown as vscode.WebviewPanel);
    if (open) {
        const dailyStore = new DailyStore();
        dailyStore.init(reader.globalBucket());
        showMonitorPanel({ ...empty, dailyStore });
        expect(rows(panel.webview.html)).toHaveLength(1);
    }
    return { panel, snapshot };
}

// Read between the new receipts and final rename. The writer must never await a panel reader.
function beforeMarker(read: () => void, fail = false) {
    const replace = namespaceIO.replace;
    const spy = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (from, to) => {
        if (to === join(dir, 'telemetry-v2', 'control-published.json')) {
            spy.mockRestore();
            read();
            if (fail) { throw Object.assign(new Error('fixture'), { code: 'EROFS' }); }
        }
        await replace(from, to);
    });
}

it.each(['self', 'peer'])('coalesces redraws and export during publication by %s', async writer => {
    const { panel, snapshot } = await fixture();
    const first = rows(panel.webview.html);
    const container = { clientWidth: 320, addEventListener() {}, removeEventListener() {},
        querySelector: () => null } as unknown as HTMLElement;
    const ctrl = mountRequestsVirtualizer({ container, initialRows: first, privacyMasked: true });
    ctrl.setFilter({ timeRange: 'all', sessionFilter: first[0].sessionHandle }, true);
    const before = reader.getRequestHistory();
    const wait = vi.spyOn(reader, 'pendingHistoryPublication');
    let exported!: Promise<void>, count = -1, granted = true;
    beforeMarker(() => {
        updateMonitorPanel(empty);
        reveal();
        void message({ command: 'panelReady' });
        exported = message({ command: 'calendarExportCsv' });
        count = frames.length;
        granted = currentHistory(before);
    });
    snapshot.gmConversations['private-id'].calls.push(call(2));
    const store = writer === 'self' ? reader : peer;
    void store.updateWorkspaceWithReceipt('/fixture', 'monitorSnapshotState', snapshot);
    expect((await store.flush()).committed).toBe(true);
    expect(granted).toBe(false);
    expect(count).toBe(1);
    expectWithheld(tabs()[0].tabs.requests, true);
    await exported;
    await vi.waitFor(() => expect(sizes()).toEqual([0, 2]));
    expect(exportsSent()).toHaveLength(1);
    expect(wait).toHaveBeenCalledTimes(1);
    ctrl.updateRows(rows(tabs()[1].tabs.requests));
    expect(ctrl.exportFullCsv().rowCount).toBe(2);
    expect(JSON.stringify(frames)).not.toMatch(/private-id|private-trajectory/);
    ctrl.dispose();
});

it('opens a checking document and patches it once after publication', async () => {
    const { panel } = await fixture(false);
    let initial: string | undefined;
    beforeMarker(() => { showMonitorPanel(empty); initial = panel.webview.html; });
    void reader.updateGlobalWithReceipt('languagePreference', 'en');
    expect((await reader.flush()).committed).toBe(true);
    expectWithheld(initial!, true);
    await vi.waitFor(() => expect(sizes()).toEqual([1]));
    expect(panel.webview.html === initial).toBe(true);
});

it('distinguishes the first unverified projection from an empty local store', async () => {
    const { panel, snapshot } = await fixture(false);
    reader.dispose();
    const file = join(dir, 'cold.json');
    reader = new DurableState(file);
    showMonitorPanel(empty);
    expect(panel.webview.html).toMatch(/id="reqCountReadout"[^>]*>0 \/ 0</);
    dispose();
    reader.dispose();
    writeFileSync(file, JSON.stringify({ version: 1, global: {}, workspaces: {
        '/fixture': { monitorSnapshotState: snapshot },
    } }));
    reader = new DurableState(file);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    showMonitorPanel(empty);
    expectWithheld(panel.webview.html, true);
    await message({ command: 'panelReady' });
    void reader.updateGlobalWithReceipt('languagePreference', 'zh');
    expect((await reader.flush()).committed).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sizes()).toEqual([1]);
    expect(tabs()[0].tabs.requests).toContain('1 / 1');
});

it('keeps a live row anonymous on revocation and never lends it to a reopened panel', async () => {
    const { snapshot, panel } = await fixture();
    scope = undefined;
    const live = { ...snapshot.gmConversations['private-id'], title: 'Sensitive fixture title' };
    updateMonitorPanel({ ...empty, gmConversations: { [live.cascadeId]: live } });
    const frame = tabs()[0];
    expect(frame.displayPolicy).toBe('strict');
    expect(rows(frame.tabs.requests).map(r => r.source)).toEqual(['ide']);
    expect(frame.tabs.requests).toMatch(/Live requests only|仅显示实时请求/);
    expect(frame.tabs.requests).toContain('1 / —');
    expect(frame.tabs.requests).not.toMatch(/1 \/ 1|Sensitive fixture title|private-id/);
    expect(frame.tabs.requests).toMatch(/id="reqDownloadCsvBtn"[^>]* disabled/);
    dispose();
    showMonitorPanel(empty);
    expectWithheld(panel.webview.html, false);
    scope = {};
    await message({ command: 'panelReady' });
    expect(rows(tabs().at(-1)!.tabs.requests).map(r => r.source)).toEqual(['history']);
});

it.each(['clear', 'failure', 'close', 'remote', 'workspace', 'mask'])('never replays a prior frame on %s', async action => {
    await fixture();
    let exported!: Promise<void>;
    beforeMarker(() => {
        updateMonitorPanel(empty);
        exported = message({ command: 'calendarExportJson' });
        if (action === 'close') { dispose(); }
        if (action === 'remote') { scope = undefined; updateMonitorPanel(empty); }
        if (action === 'workspace') { scope = {}; }
        if (action === 'mask') { void message({ command: 'setPrivacyMask', masked: true, displayPolicy: 'strict' }); }
    }, action === 'failure');
    if (action === 'clear') { void peer.updateGlobalWithReceipt('dailyStoreState', { version: 1, records: {} }); }
    else { void peer.updateGlobalWithReceipt('languagePreference', 'en'); }
    expect((await peer.flush()).committed).toBe(action !== 'failure');
    await exported;
    if (action === 'mask') {
        await vi.waitFor(() => expect(sizes()).toEqual([0, 0, 1]));
        expect(tabs().slice(1).every(m => m.privacyMasked && m.displayPolicy === 'strict')).toBe(true);
    } else if (action === 'close' || action === 'workspace') {
        expect(sizes()).toEqual([0]);
        expectWithheld(tabs()[0].tabs.requests, true);
    } else if (action === 'clear') {
        expect(sizes()).toEqual([0]);
        expect(tabs()[0].tabs.requests).toContain('0 / 0');
    } else {
        await vi.waitFor(() => expect(sizes()).toEqual([0, 0]));
        expectWithheld(tabs()[1].tabs.requests, false);
    }
    expect(exportsSent()).toHaveLength(0);
});

it.each(['timeout', 'interleaved', 'pause', 'reopen', 'clear', 'corrupt'])('fences late reads on %s', async action => {
    const { panel } = await fixture();
    // A second real disk commit can take longer than the read deadline under load.
    // Advance that deadline only in the timeout case; all renames and flushes remain real.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let finish!: () => void;
    const gate = new Promise<void>(resolve => { finish = resolve; });
    vi.spyOn(reader, 'pendingHistoryPublication').mockReturnValue(gate);
    let exported!: Promise<void>;
    beforeMarker(() => {
        updateMonitorPanel(empty);
        exported = message({ command: 'calendarExportMarkdown' });
    });
    void peer.updateGlobalWithReceipt('languagePreference', 'en');
    expect((await peer.flush()).committed).toBe(true);
    expect(sizes()).toEqual([0]);
    expectWithheld(tabs()[0].tabs.requests, true);
    if (action === 'timeout') {
        await vi.advanceTimersByTimeAsync(999);
        expect(sizes()).toEqual([0]);
        await vi.advanceTimersByTimeAsync(1);
        expect(sizes()).toEqual([0, 0]);
        expectWithheld(tabs()[1].tabs.requests, false);
    } else if (action === 'interleaved') {
        void peer.updateGlobalWithReceipt('languagePreference', 'zh');
        expect((await peer.flush()).committed).toBe(true);
        updateMonitorPanel(empty);
        expect(sizes()).toEqual([0, 1]);
    } else if (action === 'pause') {
        await message({ command: 'togglePause' });
    } else if (action === 'reopen') {
        const oldMessage = message, oldReveal = reveal, oldClose = dispose;
        dispose();
        showMonitorPanel(empty);
        oldReveal();
        oldClose();
        await oldMessage({ command: 'calendarExportCsv' });
        expect(rows(panel.webview.html)).toHaveLength(1);
    } else if (action === 'clear') {
        await message({ command: 'clearCalendarHistory' });
        expect(rows(panel.webview.html)).toHaveLength(0);
    } else {
        const file = reader.getFilePath();
        const control = JSON.parse(readFileSync(file, 'utf8'));
        control.global.v2StorageMeta.manifestGeneration++;
        writeFileSync(file, JSON.stringify(control));
    }
    finish();
    await exported;
    if (action === 'interleaved') { expect(sizes()).toEqual([0, 1]); }
    else if (['reopen', 'pause'].includes(action)) { expect(sizes()).toEqual([0]); }
    else { expect(sizes()).toEqual([0, 0]); }
    if (action !== 'pause') { expect(exportsSent()).toHaveLength(0); }
    if (action === 'reopen' || action === 'timeout') {
        await message({ command: 'panelReady' });
        expect(sizes().at(-1)).toBe(1);
        expect(tabs().at(-1)?.tabs.requests).toContain('1 / 1');
    }
});

it.each(['unchanged', 'clear', 'remask', 'replacement', 'closed'])('revalidates the save dialog on %s', async action => {
    await fixture();
    const destination = join(dir, 'calendar.csv');
    const date = '2026-06-16';
    updateMonitorPanel({ ...empty, cliDays: [{
        date, surface: 'cli', calls: 1, sessions: 1, inputTokens: 15, outputTokens: 7, totalTokens: 22, thinkingTokens: 0,
        cacheReadTokens: 0, cacheCreationTokens: 0, credits: 0, estimatedCost: 0, models: {},
    }] });
    const window = vscode.window as Partial<typeof vscode.window>;
    const originalDialog = window.showSaveDialog;
    window.showSaveDialog = async () => {
        if (action === 'clear') { await message({ command: 'clearCalendarHistory' }); }
        if (action === 'remask') { await message({ command: 'remaskPrivacy' }); }
        if (action === 'closed') { dispose(); }
        if (action === 'replacement') {
            void peer.updateGlobalWithReceipt('languagePreference', 'en');
            expect((await peer.flush()).committed).toBe(true);
        }
        return vscode.Uri.file(destination);
    };
    try {
        await message({ command: 'calendarExportCsv', source: 'cli', startDate: date, endDate: date });
        expect(exportsSent()).toHaveLength(1);
        expect(existsSync(destination)).toBe(action === 'unchanged');
        if (action === 'unchanged') { expect(readFileSync(destination, 'utf8')).toContain(date); }
    } finally {
        if (originalDialog) { window.showSaveDialog = originalDialog; }
        else { delete window.showSaveDialog; }
    }
});

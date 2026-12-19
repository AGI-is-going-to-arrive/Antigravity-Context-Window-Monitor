import * as vscode from 'vscode';
import { afterEach, expect, it, vi } from 'vitest';
import { createWindowSelectionState } from '../src/conversation-selector';
import { getIdePanelHostBridge, registerIdePanelHostBridge } from '../src/ide-panel-types';
import type { MonitorTabsPayload } from '../src/webview-document';
import {
    refreshMonitorPanelLanguage, showMonitorPanel, syncMonitorPanelSettings, updateMonitorPanel, type PanelPayload,
} from '../src/webview-panel';
import { makeTrajectory, makeUsage } from './helpers/host-sync';

function payload(label: string): PanelPayload {
    const trajectory = { ...makeTrajectory(label.toLowerCase().replaceAll(' ', '-')), summary: label };
    const currentUsage = makeUsage(trajectory);
    return {
        currentUsage, allTrajectoryUsages: [currentUsage], allTrajectories: [trajectory],
        modelConfigs: [], userInfo: null, activeConversationId: trajectory.cascadeId,
        windowSelectionState: null,
    };
}

let dispose: () => void;
afterEach(() => {
    dispose?.();
    vi.restoreAllMocks();
});

function open() {
    let change!: (event: object) => void, send!: (message: object) => Promise<void>;
    const frames: MonitorTabsPayload[] = [], masks: boolean[] = [];
    const panel = {
        visible: true,
        webview: {
            html: '',
            postMessage: async (message: { command: string; tabs?: MonitorTabsPayload; masked?: boolean }) => {
                if (message.command === 'updateTabs') { frames.push(message.tabs!); }
                if (message.command === 'privacyMaskState') { masks.push(message.masked!); }
                return true;
            },
            onDidReceiveMessage: (cb: typeof send) => { send = cb; },
        },
        onDidChangeViewState: (cb: typeof change) => { change = cb; },
        onDidDispose: (cb: typeof dispose) => { dispose = cb; },
    };
    vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue(panel as unknown as vscode.WebviewPanel);
    showMonitorPanel(payload('First session'));
    return {
        frames, masks, send, webview: panel.webview,
        visible(value: boolean) { panel.visible = value; change({ webviewPanel: panel }); },
    };
}

it('projects the latest poll once on reveal and discards work superseded by an explicit update or disposal', async () => {
    const view = open();
    const older = vi.fn(() => payload('Superseded session'));
    const latest = vi.fn(() => payload('Latest session'));
    view.visible(false);
    for (let i = 0; i < 30; i++) { updateMonitorPanel(older); }
    updateMonitorPanel(latest);
    expect(latest).not.toHaveBeenCalled();
    expect(view.frames).toHaveLength(0);
    view.visible(true);
    expect(view.frames).toHaveLength(1);
    expect(view.frames[0].sessions).toContain('Latest session');
    await view.send({ command: 'panelReady' });
    expect(latest).toHaveBeenCalledOnce();
    view.visible(false);
    updateMonitorPanel(older);
    updateMonitorPanel(payload('Explicit session'));
    view.visible(true);
    expect(view.frames.at(-1)?.sessions).toContain('Explicit session');
    view.visible(false);
    updateMonitorPanel(older);
    dispose();
    showMonitorPanel(payload('Fresh panel'));
    view.visible(true);
    expect(view.frames.at(-1)?.sessions).toContain('Fresh panel');
    expect(older).not.toHaveBeenCalled();
});

it('keeps paused data still, honors an explicit member selection and resumes with the latest poll', async () => {
    const view = open();
    await view.send({ command: 'togglePause' });
    const selected = createWindowSelectionState({ windowId: 'ide', backendEpoch: 1, inspectedMemberId: 'chosen-member' });
    await view.send({ command: 'inspectMember', cascadeId: selected.inspectedMemberId });
    view.visible(false);
    updateMonitorPanel(() => ({ ...payload('Wrong member'), windowSelectionState: selected }));
    view.visible(true);
    await view.send({ command: 'panelReady' });
    expect(view.frames).toHaveLength(0);
    const clipboard = vi.spyOn(vscode.env.clipboard, 'writeText').mockResolvedValue(undefined);
    await view.send({ command: 'setPrivacyMask', masked: false });
    expect(view.masks).toEqual([false]);
    syncMonitorPanelSettings(true);
    await view.send({ command: 'copyContextReport' });
    await view.send({ command: 'previewHandoffV2', copy: true });
    expect(view.frames.length).toBe(0);
    expect(clipboard).not.toHaveBeenCalled();
    updateMonitorPanel(() => ({ ...payload('Chosen member'), windowSelectionState: selected }));
    expect(view.frames[0].sessions).toContain('Chosen member');
    const latest = vi.fn(() => payload('Resumed session'));
    updateMonitorPanel(latest);
    view.visible(false);
    view.visible(true);
    expect(latest).not.toHaveBeenCalled();
    expect(view.frames).toHaveLength(1);
    await view.send({ command: 'togglePause' });
    expect(latest).toHaveBeenCalledOnce();
    expect(view.frames[1].sessions).toContain('Resumed session');
});

it('drops a delayed history repaint on mismatch, honors an explicit clear and retries a full document on fresh data', async () => {
    const view = open();
    const bridge = getIdePanelHostBridge();
    const gate = Promise.withResolvers<void>();
    const source = {
        scope: {}, store: {
            historyPublication: { generation: 1, status: 'pending' as 'pending' | 'ready' },
            pendingHistoryPublication: () => gate.promise,
            getCommitStatus: () => ({ committed: true, revision: 1, pendingRevision: 1, status: 'committed' as const, retryScheduled: false }),
        },
    };
    const selection = createWindowSelectionState({ windowId: 'ide', backendEpoch: 1, inspectedMemberId: 'chosen-member' });
    const wrong = { ...payload('Wrong member'), windowSelectionState: selection };
    registerIdePanelHostBridge({ ...bridge, getHistorySource: () => source });
    try {
        updateMonitorPanel(payload('First session'));
        expect(view.frames).toHaveLength(1);
        updateMonitorPanel(wrong);
        source.store.historyPublication.status = 'ready';
        gate.resolve();
        await new Promise<void>(resolve => setImmediate(resolve));
        expect(view.frames.length).toBe(1);
        await view.send({ command: 'setPrivacyMask', masked: true, displayPolicy: 'local' });
        expect(view.masks).toEqual([true]);
        expect(view.frames.length).toBe(1);
        updateMonitorPanel({ currentUsage: null, allTrajectoryUsages: [], allTrajectories: [],
            modelConfigs: [], userInfo: null, activeConversationId: null, windowSelectionState: null });
        expect(view.frames).toHaveLength(2);
        expect(view.frames[1].sessions).not.toMatch(/First session|Wrong member/);
        updateMonitorPanel(wrong);
        refreshMonitorPanelLanguage();
        expect(view.webview.html.includes('Wrong member')).toBe(false);
        updateMonitorPanel({ ...payload('Chosen member'), windowSelectionState: selection });
        expect(view.webview.html.includes('Chosen member')).toBe(true);
    } finally {
        gate.resolve();
        registerIdePanelHostBridge(bridge);
    }
});

it('sends one copy per negotiated slot and preserves the legacy wire shape on a new document', async () => {
    const view = open();
    const wire = () => JSON.parse(JSON.stringify(view.frames.at(-1))) as Partial<MonitorTabsPayload>;
    await view.send({ command: 'panelReady' });
    const legacy = wire();
    await view.send({ command: 'panelReady', canonicalTabs: true });
    const compact = wire();
    const aliases = { gm: 'requests', gmdata: 'requests', chats: 'sessions', usage: 'calendar', quotas: 'models' };
    for (const [alias, slot] of Object.entries(aliases)) {
        expect(legacy[alias]).toBe(legacy[slot]);
        expect(compact).not.toHaveProperty(alias);
        expect(compact[slot]).toBeTruthy();
    }
    view.visible(false);
    view.visible(true);
    expect(Object.keys(wire())).toEqual(Object.keys(legacy));
});

it('remasks immediately when reading a deferred poll fails, without replaying an older subject', async () => {
    const view = open();
    await view.send({ command: 'setPrivacyMask', masked: false });
    await view.send({ command: 'togglePause' });
    updateMonitorPanel(() => { throw new Error('unavailable'); });
    await view.send({ command: 'setPrivacyMask', masked: true, displayPolicy: 'strict' });
    expect(view.masks).toEqual([false, true]);
    expect(view.frames).toHaveLength(1);
    updateMonitorPanel(() => payload('Later session'));
    await view.send({ command: 'togglePause' });
    expect(view.frames[1].sessions).not.toMatch(/First session|Later session/);
});

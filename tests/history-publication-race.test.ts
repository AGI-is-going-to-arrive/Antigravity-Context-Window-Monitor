import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { actionSubject, inPanelScope, projectionWindowId, type SidecarSnapshotPayload } from '../src/app/sidecar-types';
import { currentHistory } from '../src/core/request-history';
import { namespaceIO } from '../src/core/sharded-json-store';
import { DurableState } from '../src/durable-state';
import { toLocalDateKey } from '../src/daily-archival';
import { parseGMEntry } from '../src/gm/parser';
import * as rpc from '../src/rpc-client';
import { decodeRequestRows } from '../src/webview-requests-tab';
import type { SessionsSource } from '../src/webview-sessions-data';

const panel = (id: string) => ({
    authScope: 'sdk',
    subject: inPanelScope({ verifiedPrincipalId: 'fixture', sessionId: id, boundWindowId: id }, 'sdk'),
});
const front = panel('front'), back = panel('back');
const focus = { windowId: projectionWindowId(front.subject), [actionSubject]: front };
const full = [2, 2, 2], listedOnly = [1, 0, 0];
let dir: string;
let app: ReturnType<typeof createSidecarRuntimeProvider>;
let peer: DurableState;
type Frame = ReturnType<typeof app.getSnapshot>;

afterEach(async () => {
    vi.restoreAllMocks();
    try { await app?.dispose(); } finally {
        peer?.dispose();
        vi.unstubAllEnvs();
        rmSync(dir, { recursive: true, force: true });
    }
});

function counts(snapshot: SidecarSnapshotPayload) {
    const sessions: SessionsSource = JSON.parse(String(snapshot.tabs?.sessions).match(/<template data-sx-source>(.*?)<\/template>/s)![1]);
    const rows = decodeRequestRows(JSON.parse(String(snapshot.tabs?.requests).match(/id="acmRequestsRowsJson"[^>]*>(.*?)<\/template>/s)![1]));
    return [sessions.items.length, sessions.items.reduce((n, s) => n + s.calls.length, 0), rows.length];
}

function call(executionId: string, step = 2) {
    return parseGMEntry({ executionId, stepIndices: [step], chatModel: {
        model: 'gemini-4-carbon', usage: { inputTokens: 31, outputTokens: 7 },
    } });
}

async function fixture(withCli = false) {
    dir = mkdtempSync(join(tmpdir(), 'acm-publication-'));
    const file = join(dir, 'state-v1.json');
    vi.stubEnv('HOME', dir);
    vi.spyOn(rpc, 'rpcCall').mockResolvedValue({});
    // One listed session and one known only through the verified request shards.
    const gmConversations = Object.fromEntries(['listed', 'archived'].map(cascadeId => [cascadeId, {
        cascadeId, trajectoryId: 't-' + cascadeId, title: '', calls: [call('call-' + cascadeId)],
        totalSteps: 4, coveredSteps: 1, coverageRate: 0.25, checkpointSummaries: [],
    }]));
    writeFileSync(file, JSON.stringify({ version: 1, global: {}, workspaces: {
        '/fixture': { monitorSnapshotState: { version: 1, snapshots: {}, gmConversations } },
    } }));
    peer = new DurableState(file, { maxRetryAttempts: 0 });
    void peer.updateGlobalWithReceipt('languagePreference', 'zh');
    expect((await peer.flush()).committed).toBe(true);
    if (withCli) {
        mkdirSync(join(dir, 'sessions'));
        writeFileSync(join(dir, 'sessions', 'fixture.jsonl'), JSON.stringify({
            execution_id: 'cli-only', step_indices: [1], created_at: new Date().toISOString(),
            model: 'gemini-4-carbon', usage: { input_tokens: 15, output_tokens: 7 },
        }) + '\n');
    }
    app = createSidecarRuntimeProvider({
        statePath: file, autoStart: false, disableCliScan: !withCli, cliDataDir: dir, enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: {
            homedir: () => dir, discoverLS: async () => ({ pid: 1, port: 1, csrfToken: 'fixture', useTls: false }),
            getAllTrajectories: async () => [{
                cascadeId: 'listed', trajectoryId: 't-listed', summary: 'Listed', stepCount: 4,
                status: 'CASCADE_RUN_STATUS_IDLE', lastModifiedTime: '', createdTime: '', requestedModel: '',
                generatorModel: '', workspaceUris: ['file:///fixture'], repositoryName: '', gitOriginUrl: '',
                gitRootUri: '', branchName: '', lastUserInputTime: '', lastUserInputStepIndex: 0,
            }],
            getContextUsage: async () => { throw new Error('no live usage'); },
            fetchFullUserStatus: async () => ({ configs: [], userInfo: null }),
            fetchOrchestratorSettings: async () => null, fetchUserQuotaSummary: async () => null,
            fetchAvailableModels: async () => null, processActivity: async () => false, fetchGM: async () => null,
            fetchTrajectoryGeneratorMetadata: async () => [], fetchTrajectorySteps: async () => ({ steps: [], hasGaps: false }),
        },
    });
    const state = app.getDurableState();
    const initial = await app.handleAction({ command: 'syncHostFocus', ...focus, focusRevision: 1, conversationId: 'listed' });
    expect(initial.result).toMatchObject({ accepted: true });
    await app.pollNow(true);
    expect((await state.flush()).committed).toBe(true);
    peer.reloadIfChanged();
    for (const p of [front, back]) { expect(counts(await app.getSnapshot(p))).toEqual(full); }
    return { state, gmConversations };
}

// Start the reads inside the real publication, without blocking the writer on its readers.
function beforeReplace(target: string, read: () => void) {
    const replace = namespaceIO.replace;
    const spy = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (from, to) => {
        if (to === target) {
            spy.mockRestore();
            read();
        }
        await replace(from, to);
    });
}

it.each(['app', 'peer'])('keeps foreground and background snapshots complete during publication by %s', async writer => {
    const { state } = await fixture();
    const before = state.getRequestHistory();
    const frames: Frame[] = [];
    let granted = true;
    beforeReplace(join(dir, 'telemetry-v2', 'control-published.json'), () => {
        // Both receipts and the control exist, but the publication marker is still old.
        frames.push(app.getSnapshot(front), app.getSnapshot(back));
        frames.push(Promise.resolve(app.handleAction({
            command: 'syncHostFocus', windowId: projectionWindowId(back.subject), [actionSubject]: back,
            focusRevision: 1, conversationId: 'listed', isFocusedPane: false,
        })).then(response => response.snapshot!));
        granted = currentHistory(before) || !!state.getRequestHistory().length;
    });
    const store = writer === 'app' ? state : peer;
    void store.updateGlobalWithReceipt('languagePreference', 'en');
    expect((await store.flush()).committed).toBe(true);
    expect(granted).toBe(false);
    expect((await Promise.all(frames)).map(counts)).toEqual([full, full, full]);
    expect(counts(await app.getSnapshot(front))).toEqual(full);
    expect(currentHistory(before)).toBe(false);
});

it('picks up additional calls when a manual refresh races the new receipts before the control', async () => {
    const { state, gmConversations } = await fixture();
    let refresh!: ReturnType<typeof app.handleAction>;
    beforeReplace(join(dir, 'telemetry-v2', 'v2-settings-overlay.json'), () => {
        refresh = app.handleAction({ command: 'refresh', ...focus });
    });
    gmConversations.archived.calls.push(call('added', 3));
    void state.updateWorkspaceWithReceipt('/fixture', 'monitorSnapshotState', { version: 1, snapshots: {}, gmConversations });
    expect((await state.flush()).committed).toBe(true);
    expect(counts((await refresh).snapshot!)).toEqual([2, 3, 3]);
    expect(counts(await app.getSnapshot(back))).toEqual([2, 3, 3]);
});

it('distinguishes a slow peer from an empty ledger and replaces its unavailable snapshot on retry', async () => {
    await fixture(true);
    const cliExport = { command: 'calendarExportJson', ...focus, surfaceFilter: 'cli', cliOnly: true, selectedDates: [toLocalDateKey()] };
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>(resolve => { enter = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const replace = namespaceIO.replace;
    const spy = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (from, to) => {
        if (to === join(dir, 'telemetry-v2', 'control-published.json')) {
            spy.mockRestore();
            enter();
            await gate;
        }
        await replace(from, to);
    });
    void peer.updateGlobalWithReceipt('languagePreference', 'en');
    const flush = peer.flush();
    try {
        await entered;
        const [waiting, denied] = await Promise.all([
            app.getSnapshot(front),
            app.handleAction({ command: 'calendarExportCsv', ...focus }),
        ]);
        expect(denied.ok).toBe(false);
        expect(denied).not.toHaveProperty('content');
        expect(denied.result).toBeUndefined();
        expect(counts(waiting)).toEqual(listedOnly);
        const html = String(waiting.tabs?.requests);
        expect(html).toMatch(/History unavailable|历史暂不可用/);
        expect(html).not.toMatch(/0 \/ 0|No requests recorded yet|尚无请求记录/);
        expect(html).toMatch(/id="reqDownloadCsvBtn"[^>]* disabled/);
        expect(html).toContain('id="reqRestoreBtn"');
        const calendar = String(waiting.tabs?.calendar);
        expect(calendar).toContain('data-cal-retry');
        expect(calendar.match(/data-cal-export="\w+" disabled/g)).toHaveLength(3);
        expect(calendar).not.toMatch(/calEmpty|cal-range-streak|cal-activity-card/);
        expect(waiting.tabs?.pricing).not.toContain('prc-monthly-section');
        expect(waiting.tabs?.sessions).toContain('<dd>—</dd>');
        const filtered = await app.handleAction({ command: 'calendarFilterSource', source: 'cli', ...focus });
        expect(filtered.snapshot?.tabs?.calendar).toContain('data-cli-only');
        expect(filtered.snapshot?.tabs?.calendar).not.toMatch(/data-cal-export="\w+" disabled/);
        const out = await app.handleAction(cliExport);
        expect(out.ok).toBe(true);
        expect(JSON.parse((out.result as { content: string }).content).summary.totalTokens).toBe(22);
        await app.handleAction({ command: 'calendarFilterSource', source: 'all', ...focus });
    } finally {
        release();
        await flush;
    }
    expect((await flush).committed).toBe(true);
    expect((await app.handleAction(cliExport)).ok).toBe(false);
    const recovered = await app.getSnapshot(front);
    expect(counts(recovered)).toEqual(full);
    expect(recovered.tabs?.requests).toContain('2 / 2');
    expect(recovered.tabs?.requests).not.toMatch(/History unavailable|历史暂不可用/);
    expect(recovered.tabs?.calendar).not.toMatch(/data-cal-retry|data-cal-export="\w+" disabled/);
    expect(recovered.tabs?.pricing).toContain('prc-monthly-section');
    expect((await app.handleAction({ command: 'calendarExportCsv', ...focus })).ok).toBe(true);
});

it('applies a new privacy mask while the old window snapshot is waiting', async () => {
    const { state } = await fixture();
    let frame!: Frame, forced!: Frame;
    let mask!: ReturnType<typeof app.handleAction>;
    beforeReplace(join(dir, 'telemetry-v2', 'control-published.json'), () => {
        frame = app.getSnapshot(front);
        mask = app.handleAction({ command: 'setPrivacyMask', masked: true, displayPolicy: 'strict', ...focus });
        forced = app.getSnapshot({ ...back, privacyMasked: true });
    });
    void state.updateGlobalWithReceipt('languagePreference', 'en');
    expect((await state.flush()).committed).toBe(true);
    expect((await mask).ok).toBe(true);
    const result = await frame;
    expect(result.displayPolicy).toBe('strict');
    expect(counts(result)).toEqual(full);
    expect(counts(await forced)).toEqual(listedOnly);
    expect((await app.getSnapshot(back)).displayPolicy).toBe('local');
});

it.each(['clear', 'failure', 'shutdown'])('does not replay cached sessions on %s', async scenario => {
    const { state } = await fixture();
    const before = state.getRequestHistory();
    let frame!: Frame;
    let shutdown: ReturnType<typeof app.dispose> | undefined;
    beforeReplace(join(dir, 'telemetry-v2', 'control-published.json'), () => {
        frame = app.getSnapshot(front);
        if (scenario === 'shutdown') { shutdown = app.dispose(); }
        if (scenario === 'failure') { throw Object.assign(new Error('fixture'), { code: 'EROFS' }); }
    });
    if (scenario === 'clear') { void peer.updateGlobalWithReceipt('dailyStoreState', { version: 1, records: {} }); }
    else { void peer.updateGlobalWithReceipt('languagePreference', 'en'); }
    expect((await peer.flush()).committed).toBe(scenario !== 'failure');
    await shutdown;
    expect(counts(await frame)).toEqual(listedOnly);
    expect(counts(await app.getSnapshot(back))).toEqual(listedOnly);
    expect(currentHistory(before)).toBe(false);
});

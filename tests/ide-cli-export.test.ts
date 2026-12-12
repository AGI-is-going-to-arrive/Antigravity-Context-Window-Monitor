import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as vscode from 'vscode';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CliUsageScanner, cliDayRecordToDailyRecord } from '../src/cli-usage-scanner';
import { toLocalDateKey } from '../src/daily-archival';
import { DailyStore } from '../src/daily-store';
import { DurableState } from '../src/durable-state';
import { namespaceIO } from '../src/core/sharded-json-store';
import { getIdePanelHostBridge, registerIdePanelHostBridge } from '../src/ide-panel-types';
import { MonitorStore } from '../src/monitor-store';
import { showMonitorPanel, updateMonitorPanel } from '../src/webview-panel';

const original = getIdePanelHostBridge();
const empty = { currentUsage: null, allTrajectoryUsages: [], allTrajectories: [], modelConfigs: [], userInfo: null };
const formats = ['Csv', 'Json', 'Markdown'];
const date = new Date();
const today = toLocalDateKey(date);
const yesterday = toLocalDateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1));
type Result = { command: string; filename: string; rowCount: number; content: string };
const results: Result[] = [];
let calendar: string;
let root: string, state: DurableState, archive: DailyStore, monitor: MonitorStore, scanner: CliUsageScanner;
let send: (msg: object) => Promise<void>, close: () => void, bound: boolean;
const dialog = vi.fn<() => Promise<vscode.Uri>>();
const window = vscode.window as Partial<typeof vscode.window>;
const originalDialog = window.showSaveDialog;

function scan(tokens: number) {
    const line = (date: string, input: number) => JSON.stringify({
        execution_id: date, step_indices: [1], created_at: new Date(date + 'T12:00:00').toISOString(),
        model: 'gemini-4-neon-high', usage: { input_tokens: input, output_tokens: 7 },
    });
    writeFileSync(join(root, 'sessions', 'fixture.jsonl'), [line(yesterday, 800), line(today, tokens)].join('\n'));
    const { days } = scanner.scan({ cliRootDir: root });
    expect(days).toHaveLength(2);
    return days;
}

beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'acm-cli-export-'));
    mkdirSync(join(root, 'sessions'));
    state = new DurableState(join(root, 'state.json'), { maxRetryAttempts: 0 });
    monitor = new MonitorStore();
    monitor.bindWorkspace(state, [pathToFileURL(root).href]);
    scanner = new CliUsageScanner();
    archive = new DailyStore();
    archive.init(state.globalBucket());
    const archived = cliDayRecordToDailyRecord(scan(9999).find(day => day.date === today)!);
    archive.mergeRecords({ version: 1, records: { [today]: archived } });
    expect((await state.flush()).committed).toBe(true);
    bound = true;
    registerIdePanelHostBridge({ ...original,
        getHistorySource: () => bound ? { scope: monitor.scope, store: state } : undefined,
        syncDurableStateFromDisk: () => state.reloadIfChanged(),
        flushDurableState: () => state.flush(),
        getCachedCliUsageDays: () => scanner.getCachedScan({ cliRootDir: root, triggerRefresh: false })?.days ?? [],
    });
    results.length = 0;
    vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue({
        visible: true, webview: {
            html: '', postMessage: async (m: Result & { tabs?: { calendar: string } }) => {
                if (m.tabs) { calendar = m.tabs.calendar; }
                if (m.command === 'calendarExportResult') { results.push(m); }
                return true;
            },
            onDidReceiveMessage: (cb: typeof send) => { send = cb; },
        },
        onDidChangeViewState() {}, onDidDispose: (cb: typeof close) => { close = cb; },
    } as unknown as vscode.WebviewPanel);
    window.showSaveDialog = dialog.mockReset();
    showMonitorPanel({ ...empty, dailyStore: archive, cliDays: scan(15) });
    await send({ command: 'calendarFilterSource', source: 'cli' });
});

afterEach(() => {
    close?.();
    state.dispose();
    registerIdePanelHostBridge(original);
    if (originalDialog) { window.showSaveDialog = originalDialog; } else { delete window.showSaveDialog; }
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
});

async function clearArchive() {
    await send({ command: 'clearCalendarHistory' });
    expect(state.historyPublication.status).toBe('cleared');
    expect(archive.totalDays).toBe(0);
}

it('allows only the current scanner selection during publication and never widens a late click', async () => {
    const peer = new DurableState(state.getFilePath(), { maxRetryAttempts: 0 });
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>(resolve => { enter = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const replace = namespaceIO.replace;
    vi.spyOn(namespaceIO, 'replace').mockImplementation(async (from, to) => {
        if (to.endsWith('control-published.json')) { enter(); await gate; }
        return replace(from, to);
    });
    const action = { command: 'calendarExportJson', surfaceFilter: 'cli', cliOnly: true, selectedDates: [today] };
    void peer.updateGlobalWithReceipt('languagePreference', 'en');
    const flush = peer.flush();
    try {
        await entered;
        await send({ command: 'calendarFilterSource', source: 'all' });
        expect(calendar.match(/data-cal-export="\w+" disabled/g)).toHaveLength(3);
        await send({ command: 'calendarFilterSource', source: 'cli' });
        expect(calendar).toContain('data-cli-only');
        expect(calendar).not.toMatch(/data-cal-export="\w+" disabled/);
        await send(action);
        expect(JSON.parse(results.pop()!.content).summary.totalTokens).toBe(22);
        scan(135);
        await send(action);
        expect(results).toHaveLength(0);
        bound = false;
        updateMonitorPanel(empty);
        expect(calendar.match(/data-cal-export="\w+" disabled/g)).toHaveLength(3);
        await send(action);
        expect(results).toHaveLength(0);
    } finally {
        release();
        await flush;
        peer.dispose();
    }
    bound = true;
    await send(action);
    expect(results).toHaveLength(0);
});

it.each(formats)('exports only selected scanner days after clear and rescan (%s)', async format => {
    const command = 'calendarExport' + format;
    const save = async (tokens: number, day = today) => {
        const path = join(root, String(tokens));
        dialog.mockResolvedValueOnce(vscode.Uri.file(path));
        const startedAt = Date.now();
        await send({ command, surfaceFilter: 'cli', selectedDates: [day] });
        const finishedAt = Date.now();
        expect(results).toHaveLength(1);
        const result = results.pop()!;
        expect(result.rowCount).toBe(1);
        expect(result.filename).toContain('-cli-');
        expect(readFileSync(path, 'utf8')).toBe(result.content);
        expect(result.content).toContain(day);
        expect(result.content).not.toMatch(/\b(?:9999|10006)\b|gemini-4-neon-high|quotaPoolCaps/);
        if (format === 'Json') {
            // The UTC export instant can fall on the previous local calendar day.
            const { exportedAt, ...payload } = JSON.parse(result.content);
            const instant = Date.parse(exportedAt);
            expect(instant).toBeGreaterThanOrEqual(startedAt);
            expect(instant).toBeLessThanOrEqual(finishedAt);
            expect(exportedAt).toBe(new Date(instant).toISOString());
            expect(payload).toMatchObject({
                filter: { source: 'cli', rangeStart: day, rangeEnd: day },
                summary: { totalTokens: tokens, activeDays: 1, spanDays: 1, peakDay: { date: day } },
                days: [{ date: day, sources: ['cli'], totalTokens: tokens }],
            });
            expect(JSON.stringify(payload)).not.toContain(day === today ? yesterday : today);
        } else if (day === today) {
            expect(result.content).not.toContain(yesterday);
        }
    };
    await save(807, yesterday);
    await clearArchive();
    const serialize = vi.spyOn(archive, 'serialize');
    await save(22);
    expect(serialize).not.toHaveBeenCalled();
    const rescanned = scan(135);
    await send({ command });
    expect(results).toHaveLength(0);
    updateMonitorPanel({ ...empty, cliDays: rescanned });
    await save(142);
    expect(state.getRequestHistory()).toHaveLength(0);
    expect(state.historyPublication.status).toBe('cleared');
});

it('excludes the previous panel archive after another instance clears it', async () => {
    const peer = new DurableState(state.getFilePath(), { maxRetryAttempts: 0 });
    try {
        const other = new DailyStore();
        other.init(peer.globalBucket());
        other.clear();
        expect((await peer.flush()).committed).toBe(true);
        expect(archive.totalDays).toBe(1);
        const serialize = vi.spyOn(archive, 'serialize');
        await send({ command: 'calendarExportJson', startDate: today, endDate: today });
        expect(state.historyPublication.status).toBe('cleared');
        expect(serialize).not.toHaveBeenCalled();
        expect(results).toHaveLength(1);
        expect(JSON.parse(results[0].content)).toMatchObject({ filter: { source: 'cli' }, summary: { totalTokens: 22 } });
    } finally {
        peer.dispose();
    }
});

it.each(['clear', 'again', 'unbound', 'workspace', 'mask', 'close', 'source', 'rescan', 'generation'])(
    'cancels the CLI save dialog on %s', async action => {
        if (action !== 'clear') { await clearArchive(); }
        const path = join(root, 'cancelled');
        dialog.mockImplementationOnce(async () => {
            if (action === 'clear' || action === 'again') { await clearArchive(); }
            if (action === 'unbound') { bound = false; }
            if (action === 'workspace') { monitor.bindWorkspace(state, [pathToFileURL(join(root, 'other')).href]); }
            if (action === 'mask') { await send({ command: 'remaskPrivacy' }); }
            if (action === 'close') { close(); }
            if (action === 'source') { await send({ command: 'calendarFilterSource', source: 'all' }); }
            if (action === 'rescan') { scan(135); }
            if (action === 'generation') {
                void state.updateGlobalWithReceipt('languagePreference', 'zh');
                expect((await state.flush()).committed).toBe(true);
            }
            return vscode.Uri.file(path);
        });
        await send({ command: 'calendarExportCsv' });
        expect(results).toHaveLength(1);
        expect(dialog).toHaveBeenCalledOnce();
        expect(existsSync(path)).toBe(false);
    },
);

it('rejects uncommitted clears, other sources, missing grants and missing scanner data', async () => {
    archive.clear();
    expect(state.getCommitStatus().committed).toBe(false);
    const command = 'calendarExportJson';
    await send({ command });
    expect((await state.flush()).committed).toBe(true);
    for (const surfaceFilter of ['app', 'ide', 'all', 'unknown']) { await send({ command, surfaceFilter }); }
    bound = false;
    await send({ command });
    bound = true;
    scanner.clearCache();
    await send({ command });
    expect(results).toHaveLength(0);
    expect(dialog).not.toHaveBeenCalled();
});

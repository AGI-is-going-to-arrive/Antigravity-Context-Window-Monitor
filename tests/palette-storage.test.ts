import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSidecarRuntimeProvider, type SidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { createSidecarHandler } from '../src/app/sidecar-server';
import { inPanelScope, type CdpStatus } from '../src/app/sidecar-types';
import { paletteEditableRoles, type PaletteItem } from '../src/core/palette-profile';
import { loadGeneration, namespaceIO } from '../src/core/sharded-json-store';
import { DailyStore } from '../src/daily-store';
import { DurableState } from '../src/durable-state';
import { parseGMEntry } from '../src/gm/parser';
import { buildCalendarExportData } from '../src/webview-calendar-tab';
import { decodeRequestRows } from '../src/webview-requests-tab';

const stores: DurableState[] = [];
let dir: string;
let file: string;
let root: string;
let monitor: SidecarRuntimeProvider | undefined;

function open() {
    const state = new DurableState(file, { debounceMs: 0 });
    stores.push(state);
    return state;
}

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'acm-palette-store-'));
    file = join(dir, 'state-v1.json');
    root = join(dir, 'telemetry-v2');
});

afterEach(async () => {
    vi.restoreAllMocks();
    await monitor?.dispose();
    monitor = undefined;
    vi.unstubAllEnvs();
    for (const state of stores.splice(0)) { state.dispose(); }
    rmSync(dir, { recursive: true, force: true });
});

const empty = { v: 1, rev: 0, activeId: 'pop', items: [] };
function item(n = 1): PaletteItem {
    return {
        id: 'u-' + String(n).padStart(8, '0'), name: 'Canary ' + n, base: 'neon',
        light: { accent: '#123ABC' }, dark: { outer: '#BAC321' },
    };
}
function save(n = 1, apply = true) { return { op: 'save', item: item(n), apply }; }
const first = { v: 1, rev: 1, activeId: item().id, items: [item()] };
const second = { ...first, activeId: item(2).id, rev: 2, items: [item(), item(2)] };

describe('palette commits in the shared App and IDE state file', () => {
    it('preserves explicit Neon and Follow across settings writes and a restart', async () => {
        const app = open();
        expect(app.getAppSettings().themeMode).toBe('light');
        expect(app.getPaletteProfile()).toEqual(empty);
        await app.patchAppSettings({ themeMode: 'auto', autoThemePair: 'paper-ink' });
        const saved = { ...empty, activeId: 'neon', rev: 1 };
        expect(await app.applyPaletteMutation(0, { op: 'apply', id: 'neon' })).toEqual({ profile: saved });
        const ide = open();
        await ide.patchAppSettings({ displayCurrency: 'CAD' });
        const reopened = open();
        expect(reopened.getPaletteProfile()).toEqual(saved);
        expect(reopened.getAppSettings()).toMatchObject({ themeMode: 'auto', autoThemePair: 'paper-ink' });
    });

    it('migrates legacy settings with a fixture request, keeping the library out of history and rollback', async () => {
        const call = parseGMEntry({ executionId: 'fixture-run', stepIndices: [1], chatModel: {
            model: 'gemini-4-carbon', usage: { inputTokens: 19, outputTokens: 11 },
            chatStartMetadata: { createdAt: '2026-02-01T00:00:00Z' },
        } });
        const conversation = { cascadeId: 'fixture', trajectoryId: 'traj', title: 'Example', calls: [call],
            totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [] };
        const settings = { themeMode: 'paper', autoThemePair: 'paper-ink', displayCurrency: 'CAD' };
        const legacy = JSON.stringify({ version: 1, global: { appSettings: settings }, workspaces: {
            '/fixture': { monitorSnapshotState: { version: 1, snapshots: {}, gmConversations: { fixture: conversation } } },
        } });
        writeFileSync(file, legacy);
        const app = open();
        expect(app.getPaletteProfile()).toEqual(empty);
        expect(readFileSync(file, 'utf8')).toBe(legacy);
        expect(await app.applyPaletteMutation(0, save())).toEqual({ profile: first });
        const history = app.getRequestHistory();
        expect(history).toHaveLength(1);
        const generation = loadGeneration(root)!;
        expect(generation.manifest.totals).toMatchObject({ totalCalls: 1, totalOutputTokens: 11 });
        const rollback = gunzipSync(readFileSync(join(root, 'v1-rollback.json.gz'))).toString();
        expect(rollback).toContain('fixture-run');
        expect(rollback).not.toMatch(/paletteProfile|Canary|123ABC/);
        expect(JSON.stringify([generation.manifest.overlay, generation.shards, history])).not.toMatch(/paletteProfile|Canary|123ABC/);
        app.dispose();
        const ide = open();
        expect(ide.getAppSettings()).toMatchObject(settings);
        expect(ide.getPaletteProfile()).toEqual(first);
        expect(await ide.applyPaletteMutation(1, save(2, false))).toMatchObject({ profile: { rev: 2, activeId: item().id } });
        expect(open().getRequestHistory()).toEqual(history);
        expect(loadGeneration(root)!.shards).toEqual(generation.shards);
    });

    it.each(['same store', 'separate stores'])('accepts exactly one competing write from the same revision (%s)', async kind => {
        const app = open();
        const ide = kind === 'same store' ? app : open();
        const watcher = open();
        const results = await Promise.all([app.applyPaletteMutation(0, save()), ide.applyPaletteMutation(0, save(2))]);
        const winner = results.findIndex(result => result.profile);
        expect(winner).toBeGreaterThanOrEqual(0);
        const selected = item(winner + 1);
        const confirmed = { ...first, activeId: selected.id, items: [selected] };
        expect(results[winner]).toEqual({ profile: confirmed });
        expect(results[1 - winner]).toEqual({ error: 'conflict' });
        expect(watcher.getPaletteProfile()).toEqual(empty);
        expect(watcher.reloadIfChanged()).toBe(true);
        expect(watcher.getPaletteProfile()).toEqual(confirmed);
        expect(await watcher.applyPaletteMutation(0, save(3))).toEqual({ error: 'conflict' });
        expect(open().getPaletteProfile()).toEqual(confirmed);
    });

    it('detaches submitted objects and receipts, and keeps unrelated concurrent writes independent', async () => {
        const app = open(), ide = open();
        const pending = save();
        const commit = app.applyPaletteMutation(0, pending);
        pending.item.light.accent = '#000000';
        const preference = app.patchAppSettingsWithReceipt({ themeMode: 'ink' });
        const external = ide.patchAppSettingsWithReceipt({ displayCurrency: 'CAD' });
        const [result, local, remote] = await Promise.all([commit, preference, external]);
        expect(result).toEqual({ profile: first });
        expect(local.receipt.committed).toBe(true);
        expect(remote.receipt.committed).toBe(true);
        result.profile!.items[0].name = 'Receipt';
        app.getPaletteProfile().items[0].dark.outer = '#000000';
        expect(app.getPaletteProfile()).toEqual(first);
        const fresh = open();
        expect(fresh.getPaletteProfile()).toEqual(first);
        expect(fresh.getAppSettings()).toMatchObject({ themeMode: 'ink', displayCurrency: 'CAD' });
    });

    it('does not grant the settings API or a stale whole-bucket writer access to the reserved slot', async () => {
        const app = open(), ide = open();
        expect(await app.applyPaletteMutation(0, save())).toEqual({ profile: first });
        expect((await ide.updateGlobalWithReceipt('appSettings', { themeMode: 'dark', paletteProfile: empty })).committed).toBe(true);
        const forged = { themeMode: 'light' as const, paletteProfile: { ...empty, rev: 55 } };
        const patch = await ide.patchAppSettingsWithReceipt(forged);
        expect(patch.receipt.committed).toBe(true);
        await expect(ide.globalBucket().update('paletteProfile', empty)).rejects.toThrow();
        const fresh = open();
        expect(fresh.getAppSettings().themeMode).toBe('light');
        for (const settings of [patch.settings, fresh.getAppSettings(), fresh.globalBucket().get('appSettings', {})]) {
            expect(settings).not.toHaveProperty('paletteProfile');
            expect(JSON.stringify(settings)).not.toContain('Canary');
        }
        expect(fresh.getPaletteProfile()).toEqual(first);
    });

    it.each(['receipts-a', 'receipts-b'])('recovers only the decided generation when %s fails', async stream => {
        const app = open();
        expect(await app.applyPaletteMutation(0, save())).toEqual({ profile: first });
        const targetFile = join(root, stream, '2.json');
        const replace = namespaceIO.replace;
        let failed = false;
        const fault = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (source, target) => {
            if (target === targetFile) {
                failed = true;
                throw Object.assign(new Error('simulated disk full'), { code: 'ENOSPC' });
            }
            return replace(source, target);
        });
        const result = await app.applyPaletteMutation(1, save(2));
        fault.mockRestore();
        expect(failed).toBe(true);
        const decided = stream === 'receipts-b';
        const expected = decided ? second : first;
        // A durable decision advances rev, but a failed publication cannot acknowledge success.
        expect(result).toEqual({ error: 'storage' });
        expect(app.getPaletteProfile()).toEqual(expected);
        expect(app.hasPendingWrites()).toBe(false);
        const restart = open();
        expect(restart.getPaletteProfile()).toEqual(expected);
        if (decided) {
            expect(restart.historyPublication).toEqual({ generation: 2, status: 'pending' });
            expect((await app.flush()).committed).toBe(false);
            expect((await restart.flush()).committed).toBe(true);
            expect(restart.historyPublication).toEqual({ generation: 2, status: 'ready' });
            expect(restart.getPaletteProfile()).toEqual(second);
        }
        // ENOSPC pauses writes for five minutes. Advance only this worker's monotonic clock.
        const now = process.hrtime.bigint;
        vi.spyOn(process.hrtime, 'bigint').mockImplementation(() => now() + 301_000_000_000n);
        expect((await app.patchAppSettingsWithReceipt({ displayCurrency: 'CAD' })).receipt.committed).toBe(true);
        await app.flush();
        expect(open().getPaletteProfile()).toEqual(expected);
    });

    it('refuses to replace a future profile with the display fallback, including on an unrelated save', async () => {
        const future = { ...first, v: 2, futureKey: 'preserve' };
        writeFileSync(file, JSON.stringify({ version: 1, global: { appSettings: { paletteProfile: future } }, workspaces: {} }));
        const app = open();
        expect(app.getPaletteProfile()).toEqual(empty);
        expect(await app.applyPaletteMutation(0, save())).toEqual({ error: 'storage' });
        expect((await app.patchAppSettingsWithReceipt({ themeMode: 'paper' })).receipt.committed).toBe(true);
        expect(JSON.parse(readFileSync(file, 'utf8')).global.appSettings.paletteProfile).toEqual(future);
        expect(await open().applyPaletteMutation(0, save())).toEqual({ error: 'storage' });
    });

    it('keeps the confirmed library while an older writer replaces the settings without that field', async () => {
        const app = open();
        expect(await app.applyPaletteMutation(0, save())).toEqual({ profile: first });
        const legacy = JSON.parse(readFileSync(file, 'utf8'));
        legacy.global.appSettings = { themeMode: 'ink', displayCurrency: 'CAD' };
        const external = JSON.stringify(legacy, null, 2);
        writeFileSync(file, external);
        const ide = open();
        expect(ide.getAppSettings()).toMatchObject(legacy.global.appSettings);
        expect(ide.getPaletteProfile()).toEqual(first);
        expect(await app.applyPaletteMutation(1, save(2))).toEqual({ error: 'storage' });
        expect((await ide.patchAppSettingsWithReceipt({ themeMode: 'paper' })).receipt.committed).toBe(true);
        expect(readFileSync(file, 'utf8')).toBe(external);
        const restarted = open();
        expect(restarted.getAppSettings()).toMatchObject({ themeMode: 'paper', displayCurrency: 'CAD' });
        expect(restarted.getPaletteProfile()).toEqual(first);
        expect(app.hasPendingWrites()).toBe(false);
    });

    it('retains 32 dense items across restart, rejects overflow and frees capacity only after a valid delete', async () => {
        const full = Object.fromEntries(paletteEditableRoles.map(key => [key, '#ABCDEF']));
        const items = Array.from({ length: 31 }, (_, i) => ({ ...item(i + 1), light: full, dark: full }));
        const profile = { ...first, rev: 31, items };
        writeFileSync(file, JSON.stringify({ version: 1, global: { appSettings: { paletteProfile: profile } }, workspaces: {} }));
        const app = open();
        const saved = await app.applyPaletteMutation(31, save(32, false));
        expect(saved.profile?.items).toHaveLength(32);
        expect(Buffer.byteLength(JSON.stringify(saved.profile))).toBeLessThanOrEqual(64 * 1024);
        const ide = open();
        expect(ide.getPaletteProfile()).toEqual(saved.profile);
        const before = readFileSync(file);
        expect(await ide.applyPaletteMutation(32, save(33))).toEqual({ error: 'invalid' });
        expect(await ide.applyPaletteMutation(32, { op: 'delete', id: item().id })).toEqual({ error: 'invalid' });
        expect(readFileSync(file).equals(before)).toBe(true);
        expect(await ide.applyPaletteMutation(32, { op: 'delete', id: item(32).id })).toMatchObject({ profile: { rev: 33 } });
        expect(await ide.applyPaletteMutation(33, save(33))).toMatchObject({ profile: { activeId: item(33).id, rev: 34 } });
        expect(open().getPaletteProfile().items).toHaveLength(32);
    });

    it('counts the publication fence against the original 1,500,000-byte control file budget', async () => {
        const app = open();
        await app.patchAppSettings({ themeMode: 'paper' });
        const pad = 'x'.repeat(1_499_970 - statSync(file).size - Buffer.byteLength(',"pad":""'));
        expect((await app.updateGlobalWithReceipt('appSettings', { themeMode: 'paper', pad })).committed).toBe(true);
        const before = readFileSync(file);
        const candidate = { ...empty, rev: 1 };
        const added = Buffer.byteLength(',"paletteProfile":' + JSON.stringify(candidate));
        expect(Buffer.byteLength(JSON.stringify(loadGeneration(root)!.manifest.control)) + added).toBeLessThanOrEqual(1_500_000);
        expect(before.length + added).toBeGreaterThan(1_500_000);
        expect(await app.applyPaletteMutation(0, { op: 'apply', id: 'neon' })).toEqual({ error: 'storage' });
        expect(readFileSync(file).equals(before)).toBe(true);
        expect(open().getPaletteProfile()).toEqual(empty);
    });
});

const day = '2026-02-01';
const now = Date.parse('2026-02-03T10:00:00Z');
const usage = { date: day, calls: 3, inputTokens: 60, outputTokens: 24 };
const stages = ['receipts-b', 'state-v1.json', 'control-published.json'] as const;
type Stage = typeof stages[number] | 'receipts-a';

async function seedHistory() {
    const at = day + 'T09:00:00Z';
    const calls = [1, 2, 3].map(i => parseGMEntry({
        executionId: 'request-' + i, stepIndices: [i],
        chatModel: { model: 'gemini-4-carbon', usage: { inputTokens: i * 10, outputTokens: i * 4 },
            chatStartMetadata: { createdAt: at } },
    }));
    const conversation = { cascadeId: 'fixture', trajectoryId: 'trajectory', title: '', calls,
        totalSteps: 3, coveredSteps: 3, coverageRate: 1, checkpointSummaries: [] };
    const cycle = { startTime: at, endTime: day + 'T10:00:00Z', totalReasoning: 0, totalToolCalls: 0, totalErrors: 0,
        totalInputTokens: 60, totalOutputTokens: 24, gmTotalCalls: 3, gmTotalTokens: 84, estSteps: 3, modelNames: [] };
    const dailyStoreState = { version: 1, records: { [day]: { date: day, cycles: [cycle] } } };
    writeFileSync(file, JSON.stringify({ version: 1, global: { dailyStoreState }, workspaces: {
        '/fixture': { monitorSnapshotState: { version: 1, snapshots: {}, gmConversations: { fixture: conversation } } },
    } }));
    const writer = open();
    expect(await writer.applyPaletteMutation(0, save())).toEqual({ profile: first });
    expect(writer.getRequestHistory().flatMap(row => row.calls)).toHaveLength(3);
    return writer;
}

async function publicationFixture() {
    for (const key of ['HOME', 'USERPROFILE', 'ANTIGRAVITY_CLI_DATA_DIR']) { vi.stubEnv(key, dir); }
    const seed = await seedHistory();
    const history = seed.getRequestHistory();
    const status: CdpStatus = { state: 'disabled', composerEnabled: false, topBarEnabled: false,
        platformGuide: { platform: 'linux', command: '', en: '', zh: '' } };
    const provider = monitor = createSidecarRuntimeProvider({
        statePath: file, dataDir: dir, cliDataDir: dir, autoStart: false, disableCliScan: true,
        enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: {
            homedir: () => dir, now: () => now, discoverLS: async () => null,
            createCdpOverlayManager: () => ({
                getStatus: () => status, updatePayload: async () => status, setToggles: async () => status,
                dispose: async () => {},
            }),
        },
    });
    const handler = createSidecarHandler(provider, { version: '2.0.0', isSidecarEnv: true });
    const subject = inPanelScope({ verifiedPrincipalId: 'fixture', sessionId: 'owner', boundWindowId: 'aux' }, 'sdk');
    const scope = { subject, authScope: 'sdk' as const };
    const writer = provider.getDurableState();
    async function checkPanel(ready: boolean) {
        const snapshot = await provider.getSnapshot({ ...scope, includeTabs: true });
        const data = /<template id="acmRequestsRowsJson"[^>]*>(.*?)<\/template>/s.exec(String(snapshot.tabs?.requests));
        expect(data).toBeTruthy();
        const rows = decodeRequestRows(JSON.parse(data![1]));
        expect(rows).toHaveLength(ready ? 3 : 0);
        const calendar = await handler.handleActionPayload({
            command: 'calendarExportJson', startDate: day, endDate: day,
        }, scope);
        expect(calendar.status).toBe(ready ? 200 : 409);
        if (ready) {
            expect(calendar.body.ok).toBe(true);
            expect(JSON.parse(calendar.body.content!)).toMatchObject({
                summary: { totalCalls: 3, inputTokens: 60, outputTokens: 24 },
                days: [usage],
            });
        } else {
            expect(calendar.body.ok).toBe(false);
            expect(calendar.body.content).toBeUndefined();
        }
    }
    await checkPanel(true);
    // Drain startup writes before the fault. Recovery must not depend on unrelated changes.
    expect((await writer.flush()).committed).toBe(true);
    expect(writer.hasPendingWrites()).toBe(false);
    const before = loadGeneration(root)!;
    const generation = before.receipt.generation + 1;
    function checkPublished() {
        const head = loadGeneration(root)!;
        expect(head.receipt.generation).toBe(generation);
        expect(head.receipt.predecessor).toBe(before.receipt.checksum);
        expect(head.shards).toEqual(before.shards);
        expect(head.manifest.totals).toEqual(before.manifest.totals);
        for (const stream of ['receipts-a', 'receipts-b']) {
            expect(JSON.parse(readFileSync(join(root, stream, generation + '.json'), 'utf8'))).toEqual(head.receipt);
        }
        expect(JSON.parse(readFileSync(join(root, 'control-published.json'), 'utf8'))).toBe(head.receipt.checksum);
        expect(JSON.parse(readFileSync(file, 'utf8')).global).toMatchObject({
            appSettings: { paletteProfile: second },
            v2StorageMeta: { manifestGeneration: generation, lastWriterFence: generation },
        });
        const reopened = open();
        expect(reopened.historyPublication).toEqual({ generation, status: 'ready' });
        expect(reopened.getPaletteProfile()).toEqual(second);
        expect(reopened.getRequestHistory()).toEqual(history);
        expect(reopened.globalBucket().get('dailyStoreState', null)).toEqual(seed.globalBucket().get('dailyStoreState', null));
        // Rebuild from the reopened store as well. The live panel could still hold a cached day.
        const archive = new DailyStore();
        archive.init(reopened.globalBucket());
        const calendar = buildCalendarExportData(archive, 2026, 2, { now, rangeStart: day, rangeEnd: day });
        expect(calendar.rows).toMatchObject([usage]);
        expect(reopened.hasPendingWrites()).toBe(false);
    }
    return { writer, generation, history, checkPanel, checkPublished };
}

function interrupt(stage: Stage, generation: number, persistent: boolean) {
    const target = stage === 'receipts-a' || stage === 'receipts-b' ? join(root, stage, generation + '.json')
        : stage === 'state-v1.json' ? file : join(root, stage);
    const replace = namespaceIO.replace;
    const counts = { attempts: 0, failures: 0 };
    const spy = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (from, to) => {
        if (to === target) {
            counts.attempts++;
            if (persistent || !counts.failures) {
                counts.failures++;
                throw Object.assign(new Error('interrupted publication'), { code: 'EIO' });
            }
        }
        return replace(from, to);
    });
    return { counts, restore: () => spy.mockRestore() };
}

describe('palette publication with archived requests and calendar usage', () => {
    it('never replays a refused candidate after the first receipt fails', async () => {
        const { writer, generation, history, checkPanel } = await publicationFixture();
        const before = loadGeneration(root)!;
        const fault = interrupt('receipts-a', generation, false);
        expect(await writer.applyPaletteMutation(1, save(2))).toEqual({ error: 'storage' });
        fault.restore();
        expect(fault.counts).toEqual({ attempts: 1, failures: 1 });
        expect(writer.hasPendingWrites()).toBe(false);
        expect(open().getRequestHistory()).toEqual(history);
        await checkPanel(true);
        expect((await writer.flush()).committed).toBe(true);
        expect(loadGeneration(root)!.receipt).toEqual(before.receipt);
        expect(open().getPaletteProfile()).toEqual(first);
        const next = { ...first, rev: 2, items: [item(), item(3)] };
        expect(await writer.applyPaletteMutation(1, save(3, false))).toEqual({ profile: next });
        expect(open().getPaletteProfile()).toEqual(next);
        expect(loadGeneration(root)!.shards).toEqual(before.shards);
        await checkPanel(true);
    });

    it.each(stages)('repairs one EIO at %s before acknowledging the same generation', async stage => {
        const { writer, generation, history, checkPanel, checkPublished } = await publicationFixture();
        const fault = interrupt(stage, generation, false);
        const result = await writer.applyPaletteMutation(1, save(2));
        fault.restore();
        expect(result).toEqual({ profile: second });
        expect(writer.historyPublication).toEqual({ generation, status: 'ready' });
        expect(writer.getRequestHistory()).toEqual(history);
        expect(writer.hasPendingWrites()).toBe(false);
        checkPublished();
        expect(fault.counts).toEqual({ attempts: 2, failures: 1 });
        await checkPanel(true);
        await checkPanel(true);
    });

    it.each(stages)('withholds history on persistent EIO at %s until a same-generation flush', async stage => {
        const { writer, generation, history, checkPanel, checkPublished } = await publicationFixture();
        const fault = interrupt(stage, generation, true);
        expect(await writer.applyPaletteMutation(1, save(2))).toEqual({ error: 'storage' });
        expect(fault.counts).toEqual({ attempts: 2, failures: 2 });
        const decided = loadGeneration(root)!.receipt;
        expect(decided.generation).toBe(generation);
        const restart = open();
        for (const reader of [writer, restart]) {
            expect(reader.getPaletteProfile()).toEqual(second);
            expect(reader.hasPendingWrites()).toBe(false);
            expect(reader.historyPublication).toEqual({ generation, status: 'pending' });
            expect(reader.getRequestHistory()).toEqual([]);
        }
        await checkPanel(false);
        await restart.pendingHistoryPublication();
        restart.reloadIfChanged();
        expect(restart.historyPublication.status).toBe('pending');
        expect(fault.counts.attempts).toBe(2);
        expect(await restart.flush()).toMatchObject({ committed: false, errorCode: 'EIO', retryScheduled: false });
        expect(restart.historyPublication.status).toBe('pending');
        expect(fault.counts).toEqual({ attempts: 3, failures: 3 });
        fault.restore();
        expect((await restart.flush()).committed).toBe(true);
        expect(restart.getRequestHistory()).toEqual(history);
        expect(loadGeneration(root)!.receipt).toEqual(decided);
        checkPublished();
        await checkPanel(true);
        expect(writer.getRequestHistory()).toEqual(history);
        expect(await writer.applyPaletteMutation(1, save(2))).toEqual({ error: 'conflict' });
        expect((await writer.flush()).committed).toBe(true);
        checkPublished();
    });

    it('rejects a stale repair after another instance has published a newer palette', async () => {
        const writer = await seedHistory();
        const generation = writer.historyPublication.generation + 1;
        const history = writer.getRequestHistory();
        const fault = interrupt('control-published.json', generation, true);
        expect(await writer.applyPaletteMutation(1, save(2))).toEqual({ error: 'storage' });
        fault.restore();
        const stale = open(), peer = open();
        expect(stale.historyPublication).toEqual({ generation, status: 'pending' });
        expect((await peer.flush()).committed).toBe(true);
        const latest = { ...second, rev: 3, items: [...second.items, item(3)] };
        expect(await peer.applyPaletteMutation(2, save(3, false))).toEqual({ profile: latest });
        const head = loadGeneration(root)!;
        expect(head.receipt.generation).toBe(generation + 1);
        const control = readFileSync(file);
        const writes = vi.spyOn(namespaceIO, 'replace');
        expect(await stale.flush()).toMatchObject({ committed: false, errorCode: 'ELOCKLOST', retryScheduled: false });
        expect(writes).not.toHaveBeenCalled();
        expect(readFileSync(file).equals(control)).toBe(true);
        expect(loadGeneration(root)!.receipt).toEqual(head.receipt);
        expect(open().getPaletteProfile()).toEqual(latest);
        expect(open().getRequestHistory()).toEqual(history);
    });

    it('does not publish over a control file changed outside the interrupted generation', async () => {
        const writer = await seedHistory();
        const generation = writer.historyPublication.generation + 1;
        const marker = join(root, 'control-published.json');
        const previous = readFileSync(marker, 'utf8');
        const fault = interrupt('state-v1.json', generation, true);
        expect(await writer.applyPaletteMutation(1, save(2))).toEqual({ error: 'storage' });
        fault.restore();
        const restart = open();
        const changed = JSON.parse(readFileSync(file, 'utf8'));
        changed.global.languagePreference = 'zh';
        const external = JSON.stringify(changed);
        writeFileSync(file, external);
        const writes = vi.spyOn(namespaceIO, 'replace');
        expect(await restart.flush()).toMatchObject({ committed: false, retryScheduled: false });
        expect(writes).not.toHaveBeenCalled();
        expect(readFileSync(file, 'utf8')).toBe(external);
        expect(readFileSync(marker, 'utf8')).toBe(previous);
        expect(loadGeneration(root)!.receipt.generation).toBe(generation);
        expect(restart.getRequestHistory()).toEqual([]);
    });

    it('rechecks lock ownership between restoring the control and publishing the marker', async () => {
        const writer = await seedHistory();
        const generation = writer.historyPublication.generation + 1;
        const history = writer.getRequestHistory();
        const marker = join(root, 'control-published.json');
        const previous = readFileSync(marker, 'utf8');
        const fault = interrupt('state-v1.json', generation, true);
        expect(await writer.applyPaletteMutation(1, save(2))).toEqual({ error: 'storage' });
        fault.restore();
        const restart = open();
        const replace = namespaceIO.replace;
        let lost = false;
        const revoke = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (source, target) => {
            await replace(source, target);
            if (target === file) {
                rmSync(join(root, 'manifest.lock'));
                lost = true;
            }
        });
        const result = await restart.flush();
        revoke.mockRestore();
        expect(lost).toBe(true);
        expect(result).toMatchObject({ committed: false, errorCode: 'ELOCKLOST', retryScheduled: false });
        expect(readFileSync(marker, 'utf8')).toBe(previous);
        const next = open();
        expect(next.historyPublication).toEqual({ generation, status: 'pending' });
        expect(next.getRequestHistory()).toEqual([]);
        expect((await next.flush()).committed).toBe(true);
        expect(next.historyPublication).toEqual({ generation, status: 'ready' });
        expect(next.getRequestHistory()).toEqual(history);
        expect(next.getPaletteProfile()).toEqual(second);
    });
});

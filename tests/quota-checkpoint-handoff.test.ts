import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type { ExtensionContext } from 'vscode';
import * as vscode from 'vscode';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import * as backend from '../src/backend-connection';
import { mergeQuotaCapState3Way, QuotaCapEstimator } from '../src/core/quota-cap-estimator';
import { QuotaCapStateCoordinator } from '../src/core/quota-cap-runtime';
import { namespaceIO } from '../src/core/sharded-json-store';
import { DurableState } from '../src/durable-state';
import { activate, deactivate, flushDurableState, getBillingDaysMap, getIdeQuotaCapEstimator } from '../src/extension';
import { resetIdePanelHostBridge } from '../src/ide-panel-types';
import { StatusBarManager } from '../src/statusbar';
import { InMemoryStateBucket } from './helpers/factories';

const time = Date.UTC(2026, 10, 27);
const key = { account: 'quota@fixture.invalid', pool: 'gemini', window: '5h' as const };
const initial = { ...key, observedAtMs: time, remainingFraction: 0.9, resetEpoch: time + 18_000_000 };
const oldCall = { callId: 'old', timestampMs: time + 30_000, costUsd: 2 };
const peerRead = { ...initial, observedAtMs: oldCall.timestampMs, calls: [oldCall] };
const reset = { ...initial, observedAtMs: time + 61_000, remainingFraction: 1, resetEpoch: null };
const stores: DurableState[] = [];
let dir: string | undefined;

function open() {
    dir ??= mkdtempSync(join(tmpdir(), 'acm-quota-handoff-'));
    const store = new DurableState(join(dir, 'state-v1.json'));
    stores.push(store);
    return store;
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const store of stores.splice(0)) { store.dispose(); }
    if (dir) { rmSync(dir, { recursive: true, force: true }); }
    dir = undefined;
});

async function seed() {
    const store = open();
    const coordinator = new QuotaCapStateCoordinator(store);
    coordinator.estimator.recordObservation(initial);
    expect(coordinator.persistIfDirty(store)).toBe(true);
    expect((await store.flush()).committed).toBe(true);
    return { store, coordinator };
}

it.each([true, false])('keeps the new window across concurrent host commits (reset first = %s)', async resetFirst => {
    await seed();
    const a = open(), b = open();
    const fresh = new QuotaCapStateCoordinator(a), peer = new QuotaCapStateCoordinator(b);
    fresh.estimator.recordObservation(reset);
    peer.estimator.recordObservation(peerRead);
    peer.estimator.pinBaseline({ ...key, account: 'peer@fixture.invalid' }, { impliedCapUsd: 30 }, time);
    const writes = [[fresh, a], [peer, b]] as const;
    for (const [host, store] of resetFirst ? writes : [...writes].reverse()) {
        expect(host.persistIfDirty(store)).toBe(true);
        expect((await store.flush()).committed).toBe(true);
    }
    const reopened = new QuotaCapStateCoordinator(open()).estimator;
    expect(reopened.getActiveCycle(key)).toMatchObject({ resetEpoch: null, startedAtMs: reset.observedAtMs, monotonicFraction: 1, ledgerEntries: {} });
    expect(reopened.getPinnedBaseline({ ...key, account: 'peer@fixture.invalid' })?.impliedCapUsd).toBe(30);
    // Old calls still inside the timestamp tolerance must not be charged to the new window.
    reopened.recordObservation({ ...reset, observedAtMs: time + 62_000, remainingFraction: 0.8, calls: [oldCall] });
    expect(reopened.getActiveCycle(key)?.pairedCostUsd).toBe(0);
});

it('keeps a reset inside the jitter interval while the previous receipt imports peer spend', async () => {
    const c = new QuotaCapStateCoordinator();
    c.estimator.recordObservation(initial);
    const other = QuotaCapEstimator.deserialize(c.estimator.serialize());
    other.recordObservation({ ...peerRead, remainingFraction: 0.8 });
    const writer = { updateQuotaCapState: async () => other.serialize() };
    expect(c.persistIfDirty(writer)).toBe(true);
    c.estimator.recordObservation({ ...reset, observedAtMs: time + 45_000 });
    await Promise.resolve();
    expect(c.estimator.getActiveCycle(key)?.resetEpoch).toBeNull();
    expect(c.estimator.getSettledHistory(key)).toMatchObject([{ resetEpoch: initial.resetEpoch, pairedCostUsd: 2 }]);
    expect(c.persistIfDirty()).toBe(true);
});

it('keeps a genuinely advanced peer deadline over an earlier untouched reset', () => {
    const original = new QuotaCapEstimator();
    original.recordObservation(initial);
    const base = original.serialize();
    const peer = QuotaCapEstimator.deserialize(base);
    original.recordObservation(reset);
    const deadline = initial.resetEpoch + 18_000_000;
    peer.recordObservation({ ...initial, observedAtMs: initial.resetEpoch + 1, resetEpoch: deadline });
    const merged = mergeQuotaCapState3Way(base, original.serialize(), peer.serialize());
    expect(QuotaCapEstimator.deserialize(merged).getActiveCycle(key)?.resetEpoch).toBe(deadline);
});

it('combines independent reports of the same new window without reusing the old one', () => {
    const a = new QuotaCapEstimator();
    a.recordObservation(initial);
    const base = a.serialize();
    const b = QuotaCapEstimator.deserialize(base);
    a.recordObservation({ ...reset, observedAtMs: time + 20_000, calls: [{ callId: 'left', costUsd: 2 }] });
    b.recordObservation({ ...reset, observedAtMs: time + 30_000, calls: [{ callId: 'right', costUsd: 4 }] });
    const merged = QuotaCapEstimator.deserialize(mergeQuotaCapState3Way(base, a.serialize(), b.serialize()));
    expect(Object.keys(merged.getActiveCycle(key)!.ledgerEntries).sort()).toEqual(['call:left', 'call:right']);
});

function failQuotaWrites(code = 'EIO') {
    let failures = 0;
    const replace = namespaceIO.replace;
    const spy = vi.spyOn(namespaceIO, 'replace').mockImplementation(async (from, to) => {
        if (to.includes('quota-history')) {
            failures++;
            throw Object.assign(new Error(key.account), { code });
        }
        return replace(from, to);
    });
    return { recover: () => spy.mockRestore(), count: () => failures };
}

it('drains a queued poll after a transient shutdown failure and includes late observations', async () => {
    const { coordinator, store } = await seed();
    coordinator.estimator.recordObservation(peerRead);
    expect(coordinator.persistIfDirty(store)).toBe(true);
    const fault = failQuotaWrites();
    const flush = store.flush.bind(store);
    const spy = vi.spyOn(store, 'flush').mockImplementationOnce(async () => {
        const receipt = await flush();
        fault.recover();
        coordinator.estimator.recordObservation({ ...peerRead, observedAtMs: time + 40_000, remainingFraction: 0.8 });
        return receipt;
    });
    await coordinator.flushForShutdown(store);
    expect(fault.count()).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(store.hasPendingWrites()).toBe(false);
    const saved = new QuotaCapStateCoordinator(open()).estimator.getActiveCycle(key);
    expect(saved).toMatchObject({ monotonicFraction: 0.8, pairedCostUsd: 2 });
});

it('bounds retries, reports persistent storage failure and preserves pending work for recovery', async () => {
    const { coordinator, store } = await seed();
    coordinator.estimator.recordObservation(peerRead);
    expect(coordinator.persistIfDirty(store)).toBe(true);
    const fault = failQuotaWrites();
    const spy = vi.spyOn(store, 'flush');
    await expect(coordinator.flushForShutdown(store)).rejects.toMatchObject({
        cause: { committed: false, errorCode: 'EIO' },
    });
    expect(spy).toHaveBeenCalledTimes(3);
    expect(store.hasPendingWrites()).toBe(true);
    expect(new QuotaCapStateCoordinator(open()).estimator.getActiveCycle(key)?.ledgerEntries).toEqual({});
    fault.recover();
    await coordinator.flushForShutdown(store);
    expect(new QuotaCapStateCoordinator(open()).estimator.getActiveCycle(key)?.ledgerEntries['call:old']?.costUsd).toBe(2);
});

it('rejects an unrelated successful flush when the quota write itself rejects', async () => {
    const { coordinator, store } = await seed();
    coordinator.estimator.recordObservation(peerRead);
    const error = new Error('quota update rejected');
    const spy = vi.spyOn(store, 'updateQuotaCapStateWithReceipt').mockRejectedValue(error);
    await expect(coordinator.flushForShutdown(store)).rejects.toMatchObject({ cause: error });
    expect(spy).toHaveBeenCalledTimes(3);
    spy.mockRestore();
    await coordinator.flushForShutdown(store);
    expect(new QuotaCapStateCoordinator(open()).estimator.getActiveCycle(key)?.seenCallIds).toContain('old');
});

function openSidecar() {
    const home = mkdtempSync(join(tmpdir(), 'acm-quota-close-'));
    dir = home;
    const app = createSidecarRuntimeProvider({
        statePath: join(home, 'state-v1.json'), autoStart: false, disableCliScan: true,
        enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: { homedir: () => home, discoverLS: async () => null },
    });
    const store = app.getDurableState();
    stores.push(store);
    app.getQuotaCapEstimator().recordObservation(initial);
    return { app, store };
}

it('waits for Sidecar disposal to commit the last poll despite a transient storage error', async () => {
    const { app, store } = openSidecar();
    const fault = failQuotaWrites();
    const flush = store.flush.bind(store);
    const spy = vi.spyOn(store, 'flush').mockImplementationOnce(async () => {
        const receipt = await flush();
        fault.recover();
        return receipt;
    });
    await app.dispose();
    expect(fault.count()).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(store.hasPendingWrites()).toBe(false);
    expect(new QuotaCapStateCoordinator(open()).estimator.getActiveCycle(key)?.resetEpoch).toBe(initial.resetEpoch);
});

it('distinguishes an unreadable baseline with no writes from a failed final update', async () => {
    dir = mkdtempSync(join(tmpdir(), 'acm-quota-invalid-'));
    const file = join(dir, 'state-v1.json');
    writeFileSync(file, '{invalid');
    const store = open();
    const c = new QuotaCapStateCoordinator(store);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(store.hasPendingWrites()).toBe(false);
    await c.flushForShutdown(store);
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('No updates were pending'));
    c.estimator.recordObservation(initial);
    await expect(c.flushForShutdown(store)).rejects.toMatchObject({ cause: { committed: false } });
    expect(store.hasPendingWrites()).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe('{invalid');
});

it('disposes Sidecar safely on a read-only store and preserves the uncommitted poll', async () => {
    const { app, store } = openSidecar();
    const fault = failQuotaWrites('EROFS');
    const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(app.dispose()).resolves.toBeUndefined();
    expect(fault.count()).toBeGreaterThan(0);
    expect(store.hasPendingWrites()).toBe(true);
    expect(store.getQuotaCapState().activeCycles[key.account + '|gemini|5h'].resetEpoch).toBe(initial.resetEpoch);
    expect(diagnostic).toHaveBeenCalledWith(expect.stringContaining('Shutdown writes not confirmed'));
    expect(JSON.stringify(diagnostic.mock.calls)).not.toContain(key.account);
});

it('clears IDE account data and disposes the status bar on a failed shutdown', async () => {
    dir = mkdtempSync(join(tmpdir(), 'acm-quota-ide-'));
    for (const env of ['HOME', 'USERPROFILE', 'APPDATA', 'XDG_STATE_HOME', 'ANTIGRAVITY_CLI_DATA_DIR',
        'ANTIGRAVITY_BRAIN_DIR', 'ANTIGRAVITY_DATA_DIR']) { vi.stubEnv(env, dir); }
    vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', join(dir, 'state-v1.json'));
    vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValue(null);
    const workspace = vscode.workspace as unknown as Record<string, unknown>;
    workspace.onDidChangeWorkspaceFolders = () => ({ dispose() {} });
    const subscriptions: vscode.Disposable[] = [];
    const dispose = vi.spyOn(StatusBarManager.prototype, 'dispose');
    const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
        activate({ subscriptions, globalState: new InMemoryStateBucket(), workspaceState: new InMemoryStateBucket(),
            extension: { packageJSON: { version: '2.0.0' } } } as unknown as ExtensionContext);
        expect((await flushDurableState()).committed).toBe(true);
        getBillingDaysMap()[key.account] = 12;
        getIdeQuotaCapEstimator().recordObservation(initial);
        const fault = failQuotaWrites('EROFS');
        await expect(deactivate()).resolves.toBeUndefined();
        expect(fault.count()).toBeGreaterThan(0);
        expect(dispose).toHaveBeenCalled();
        expect(getBillingDaysMap()).toEqual({});
        expect(diagnostic).toHaveBeenCalledWith(expect.stringContaining('Shutdown writes not confirmed'));
        expect(JSON.stringify(diagnostic.mock.calls)).not.toContain(key.account);
    } finally {
        for (const sub of subscriptions) { sub.dispose(); }
        delete workspace.onDidChangeWorkspaceFolders;
        resetIdePanelHostBridge();
    }
});

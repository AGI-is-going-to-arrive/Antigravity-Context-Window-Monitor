import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { ActivityTracker, buildLegacyStepEventIdentity, type ActivityTrackerState, type StepEvent } from '../src/activity';
import { projectStepEvent } from '../src/activity/helpers';
import * as backend from '../src/backend-connection';
import { CascadeStatus } from '../src/constants';
import { projectV1State, restoreV1Projection } from '../src/core/v2-state-projection';
import { FALLBACK_APP_VERSION } from '../src/core/version';
import { toLocalDateKey } from '../src/daily-ledger';
import { DurableState } from '../src/durable-state';
import { activate, deactivate, flushDurableState, syncFromDurableStateIfChanged } from '../src/extension';
import { buildSummaryFromConversations, parseGMEntry } from '../src/gm-tracker';
import { resetIdePanelHostBridge } from '../src/ide-panel-types';
import * as rpc from '../src/rpc-client';
import * as panel from '../src/webview-panel';
import { createTempDirTracker, InMemoryStateBucket } from './helpers/factories';

vi.mock('vscode', async importOriginal => {
    const api = await importOriginal<typeof vscode>();
    return {
        ...api,
        workspace: { ...api.workspace, onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
    };
});

const key = Buffer.alloc(32, 7);
const cascadeId = 'fixture-100';
const marker: StepEvent = {
    timestamp: '2026-01-02T03:04:05.123456789Z', icon: '❌', category: 'system', model: 'unknown',
    detail: 'error', durationMs: 0, stepIndex: 2, cascadeId, source: 'step', modelBasis: 'step',
};

// Construct the old wire shape directly, without going through today's event projector.
function historicalState() {
    const state = new ActivityTracker().serialize();
    state.summary.recentSteps = [{ ...marker }];
    state.archives = [{
        startTime: '2026-01-02T00:00:00Z', endTime: '2026-01-02T04:00:00Z',
        summary: structuredClone(state.summary), recentSteps: [{ ...marker }],
    }];
    return state;
}

function gmSummary() {
    const call = parseGMEntry({
        executionId: 'fixture-exec', stepIndices: [1],
        chatModel: { model: 'MODEL_PLACEHOLDER_M132', usage: { inputTokens: '31', outputTokens: '7' },
            chatStartMetadata: { createdAt: marker.timestamp } },
    });
    return buildSummaryFromConversations([{
        cascadeId, title: '', calls: [call], totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
    }], marker.timestamp)!;
}

afterEach(() => { vi.restoreAllMocks(); });

describe('historical ERROR_MESSAGE identity (#100)', () => {
    it('preserves the marker and replay through unkeyed saves, keyed projection and both archive copies', () => {
        const raw = historicalState();
        const unkeyed = ActivityTracker.restore(raw).serialize();
        expect(unkeyed.summary.recentSteps).toEqual([expect.objectContaining(marker)]);
        expect(ActivityTracker.restore(unkeyed).serialize()).toEqual(unkeyed);
        const projected = projectV1State({ version: 1, global: { activityTrackerState: raw }, workspaces: {} }, key);
        const restored = restoreV1Projection(projected.control, projected.shards, key);
        const saved = (restored.global as { activityTrackerState: ActivityTrackerState }).activityTrackerState;
        const archive = saved.archives![0];
        for (const events of [saved.summary.recentSteps, archive.summary.recentSteps, archive.recentSteps!]) {
            expect(events).toEqual([expect.objectContaining({ ...marker, activityId: expect.stringMatching(/^v2:[a-f0-9]{64}$/) })]);
            expect(events[0]).not.toHaveProperty('stepFingerprint');
            expect(buildLegacyStepEventIdentity(events[0])).toBe(buildLegacyStepEventIdentity(marker));
            ActivityTracker.verifyV1TimelineReplay([marker], events);
        }
        expect(ActivityTracker.restore(unkeyed).serialize(key)).toEqual(saved);
        expect(ActivityTracker.restore(saved).serialize(key)).toEqual(saved);
        expect(raw.summary.recentSteps).toEqual([marker]);
    });

    it('rejects lookalikes, extra payloads and even a plausible native error fingerprint', () => {
        for (const patch of [
            { detail: '' }, { detail: 'private' }, { icon: '📢' }, { category: 'reasoning' }, { durationMs: 1 },
            { userInput: 'private' }, { fullAiResponse: 'private' }, { browserSub: 'private' }, { toolName: 'tool' },
            { gmPromptSnippet: 'private' }, { gmInputTokens: 1 }, { modelBasis: 'generator' }, { modelBasis: undefined },
            { timestamp: '' }, { timestamp: '2026-01-02T03:04' }, { cascadeId: undefined }, { cascadeId: 'bad id' },
            { stepIndex: undefined }, { stepIndex: -1 }, { stepIndex: 0.5 }, { stepIndex: Number.MAX_SAFE_INTEGER + 1 },
            { stepFingerprint: '' }, { stepFingerprint: null }, { stepFingerprint: 'wrong' },
            { stepFingerprint: `${cascadeId}|CORTEX_STEP_TYPE_ERROR_MESSAGE|${marker.timestamp}` },
            { category: 'tool', icon: '⚡', detail: 'terminal' }, { activityAlias: 'a'.repeat(64) },
            { activityPreDigest: 'a'.repeat(64) }, { activityPreAlias: 'a'.repeat(64) },
            { activityId: 'v2:' + 'b'.repeat(64), activityProof: 'c'.repeat(64) },
            { activityProof: 'private' }, { extra: 'private' },
        ]) {
            expect(() => projectStepEvent({ ...marker, ...patch } as StepEvent, key), JSON.stringify(patch))
                .toThrow('Unverifiable v1 projection');
        }
    });

    it('retains cold and live errors through a tail refresh, restart and error-only archival', async () => {
        const ls = { pid: 1, port: 1, csrfToken: 'fixture', useTls: false };
        const error = (createdAt: string) => ({
            type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt }, errorMessage: { message: 'private' },
        });
        const steps = [error('2026-01-02T03:04:00Z')];
        vi.spyOn(rpc, 'rpcCall').mockImplementation(async (_ls, _endpoint, body) => ({
            steps: steps.slice(Number(body?.stepOffset ?? 0)),
        }));
        const tracker = new ActivityTracker();
        const trajectory = (status: string) => [{ cascadeId, stepCount: steps.length, status }];
        await tracker.processTrajectories(ls, trajectory(CascadeStatus.IDLE));
        steps.push(error('2026-01-02T03:04:02Z'), error(marker.timestamp));
        await tracker.processTrajectories(ls, trajectory(CascadeStatus.IDLE));
        await tracker.processTrajectories(ls, trajectory(CascadeStatus.RUNNING));
        const expected = steps.map((step, stepIndex) => ({ ...marker, stepIndex, timestamp: step.metadata.createdAt }));
        expect(tracker.getSummary().recentSteps).toEqual(expected);
        const saved = tracker.serialize(key);
        expect(JSON.stringify(saved)).not.toContain('private');
        ActivityTracker.verifyV1TimelineReplay(expected, saved.summary.recentSteps);
        const restored = ActivityTracker.restore(saved);
        await restored.processTrajectories(ls, trajectory(CascadeStatus.RUNNING));
        expect(restored.serialize(key).summary.recentSteps).toEqual(saved.summary.recentSteps);
        expect(restored.archiveAndReset()?.recentSteps).toEqual(saved.summary.recentSteps);
        expect(restored.serialize(key).archives?.[0].summary.recentSteps).toEqual(saved.summary.recentSteps);
    });

    it('replays a shifted step once when GM coverage catches up', async () => {
        const saved = ActivityTracker.restore(historicalState()).serialize(key);
        const tracker = ActivityTracker.restore(saved);
        const ls = { pid: 1, port: 1, csrfToken: 'fixture', useTls: false };
        vi.spyOn(rpc, 'rpcCall').mockResolvedValue({ steps: [
            { type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt: marker.timestamp } },
        ] });
        await tracker.processTrajectories(ls, [{ cascadeId, stepCount: 1, status: CascadeStatus.RUNNING }]);
        const moved = { ...marker, stepIndex: 0 };
        const expected = projectStepEvent(moved, key);
        expect(tracker.serialize(key).summary.recentSteps).toEqual([expected]);
        tracker.injectGMData(gmSummary());
        const events = tracker.serialize(key).summary.recentSteps;
        expect(events.filter(e => e.source === 'step')).toEqual([expected]);
        expect(events.filter(e => e.source === 'gm_virtual')).toHaveLength(1);
    });
});

describe('IDE activation with persisted activity', () => {
    const dirs = createTempDirTracker('acm-error-');
    const subscriptions: vscode.Disposable[] = [];
    let file: string;
    let active = false;
    const lines: string[] = [];
    beforeEach(() => {
        const home = dirs.make();
        file = join(home, 'state-v1.json');
        for (const key of ['HOME', 'USERPROFILE', 'APPDATA', 'XDG_STATE_HOME',
            'ANTIGRAVITY_CLI_DATA_DIR', 'ANTIGRAVITY_BRAIN_DIR', 'ANTIGRAVITY_DATA_DIR']) {
            vi.stubEnv(key, home);
        }
        vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', file);
        vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValue(null);
        lines.length = 0;
        vi.spyOn(vscode.window, 'createOutputChannel').mockReturnValue({
            appendLine: (line: string) => lines.push(line), dispose() {},
        } as unknown as vscode.LogOutputChannel);
    });

    async function stop() {
        for (const sub of subscriptions.splice(0)) { sub.dispose(); }
        if (active) { await deactivate(); active = false; }
        resetIdePanelHostBridge();
    }

    afterEach(async () => {
        await stop();
        vi.unstubAllEnvs();
        dirs.cleanup();
    });

    function seed(fields: Record<string, unknown>) {
        const global = { legacyMigrationDone: true, lastArchivalDateKey: toLocalDateKey(), ...fields };
        const bytes = JSON.stringify({ version: 1, global, workspaces: {} });
        writeFileSync(file, bytes);
        return bytes;
    }

    function readActivity() {
        const state = new DurableState(file);
        try { return state.globalBucket().get<ActivityTrackerState | null>('activityTrackerState', null); }
        finally { state.dispose(); }
    }

    function startAndOpenDetails() {
        const register = vi.spyOn(vscode.commands, 'registerCommand').mockClear();
        const show = vi.spyOn(panel, 'showMonitorPanel').mockImplementation(() => {}).mockClear();
        activate({
            subscriptions, globalState: new InMemoryStateBucket(), workspaceState: new InMemoryStateBucket(),
            extension: { packageJSON: { version: FALLBACK_APP_VERSION } },
        } as unknown as vscode.ExtensionContext);
        active = true;
        const commands = new Map(register.mock.calls.map(([name, fn]) => [name, fn]));
        expect([...commands.keys()]).toEqual(expect.arrayContaining([
            'antigravity-context-monitor.showDetails', 'antigravity-context-monitor.refresh',
            'antigravity-context-monitor.showActivityPanel',
        ]));
        commands.get('antigravity-context-monitor.showDetails')!();
        expect(show).toHaveBeenCalledOnce();
        return show.mock.calls[0][0];
    }

    it('opens the real restored timeline without rewriting it on activation', async () => {
        seed({ activityTrackerState: historicalState(), gmDetailedSummary: gmSummary() });
        const writes = vi.spyOn(DurableState.prototype, 'updateGlobalWithReceipt');
        const activityWrites = () => writes.mock.calls.filter(([name]) => name === 'activityTrackerState');
        const payload = startAndOpenDetails();
        expect(payload.activitySummary?.recentSteps).toEqual([marker]);
        expect(payload.archives?.[0].recentSteps).toEqual([marker]);
        expect(activityWrites()).toHaveLength(0);
        await stop();
        expect(activityWrites()).toHaveLength(0);
        const saved = readActivity()!;
        expect(saved.summary.recentSteps).toEqual([expect.objectContaining(marker)]);
        expect(saved.archives?.[0].recentSteps).toEqual(saved.summary.recentSteps);
    });

    it('does not replace a newer Sidecar timeline when the IDE syncs settings and then closes offline', async () => {
        seed({});
        expect(startAndOpenDetails().activitySummary?.recentSteps).toEqual([]);
        expect((await flushDurableState()).committed).toBe(true);
        const sidecar = new DurableState(file);
        try {
            const saved = sidecar.updateGlobalWithReceipt('activityTrackerState', historicalState());
            await sidecar.flush();
            expect((await saved).committed).toBe(true);
        } finally { sidecar.dispose(); }
        expect(syncFromDurableStateIfChanged(false)).toBe(true);
        const writes = vi.spyOn(DurableState.prototype, 'updateGlobalWithReceipt').mockClear();
        await stop();
        expect(writes).not.toHaveBeenCalledWith('activityTrackerState', expect.anything());
        const retained = readActivity();
        expect(retained?.summary.recentSteps).toEqual([expect.objectContaining(marker)]);
        expect(retained?.archives?.[0].recentSteps).toEqual(retained?.summary.recentSteps);
    });

    it.each(['live', 'archive', 'version'])('keeps rejected %s history intact through shutdown and resumes on a clean activation', async failure => {
        const bad = historicalState();
        if (failure === 'live') { bad.summary.recentSteps[0].detail = 'private'; }
        if (failure === 'archive') { bad.archives![0].recentSteps![0].stepFingerprint = 'private'; }
        const original = seed({ activityTrackerState: failure === 'version' ? { ...bad, version: 77 } : bad });
        const warning = vi.spyOn(vscode.window, 'showWarningMessage');
        const writes = vi.spyOn(DurableState.prototype, 'updateGlobalWithReceipt');
        // DurableState also refuses to migrate the original unsafe v1 envelope.
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(startAndOpenDetails().activitySummary?.recentSteps).toEqual([]);
        expect(warning).toHaveBeenCalledOnce();
        await stop();
        expect(writes).not.toHaveBeenCalledWith('activityTrackerState', expect.anything());
        expect(readFileSync(file, 'utf8')).toBe(original);
        expect(JSON.stringify([lines, warning.mock.calls, warn.mock.calls, error.mock.calls])).not.toContain('private');
        warn.mockRestore();
        error.mockRestore();

        seed({ activityTrackerState: historicalState() });
        expect(startAndOpenDetails().activitySummary?.recentSteps).toEqual([marker]);
        await stop();
        expect(writes).not.toHaveBeenCalledWith('activityTrackerState', expect.anything());
        expect(readActivity()?.summary.recentSteps).toEqual([expect.objectContaining(marker)]);
    });

    it.each(['restore', 'serialize'] as const)('keeps GM recovery in memory when %s fails on otherwise writable history', async phase => {
        // No date forces first-poll archival persistence as well as the GM bootstrap.
        const saved = historicalState();
        const activityTrackerState = phase === 'restore'
            ? { ...saved, summary: { ...saved.summary, modelStats: null } } : saved;
        seed({ activityTrackerState, gmDetailedSummary: gmSummary(), lastArchivalDateKey: '' });
        if (phase === 'serialize') {
            vi.spyOn(ActivityTracker.prototype, 'serialize').mockImplementationOnce(() => { throw new Error('private'); });
        }
        const writes = vi.spyOn(DurableState.prototype, 'updateGlobalWithReceipt');
        const payload = startAndOpenDetails();
        expect(payload.activitySummary?.recentSteps).toMatchObject([{ source: 'gm_virtual' }]);
        expect((await flushDurableState()).committed).toBe(true);
        await stop();
        expect(writes).not.toHaveBeenCalledWith('activityTrackerState', expect.anything());
        expect(readActivity()?.archives?.[0].recentSteps).toEqual([expect.objectContaining(marker)]);
        expect(lines.join(' ')).not.toContain('private');
    });

    it('finishes shutdown and keeps the saved archive when a live event prevents serialization', async () => {
        seed({ activityTrackerState: historicalState() });
        startAndOpenDetails();
        vi.spyOn(ActivityTracker.prototype, 'serialize').mockImplementationOnce(() => { throw new Error('private'); });
        await expect(stop()).resolves.toBeUndefined();
        expect(lines.join(' ')).toContain('Activity history could not be saved');
        expect(lines.join(' ')).not.toContain('private');
        expect(readActivity()?.archives?.[0].recentSteps).toEqual([expect.objectContaining(marker)]);
    });

    it('still opens the panel after a failed GM injection', async () => {
        seed({ gmDetailedSummary: gmSummary() });
        vi.spyOn(ActivityTracker.prototype, 'injectGMData').mockImplementationOnce(() => { throw new Error('private'); });
        expect(startAndOpenDetails().activitySummary?.recentSteps).toEqual([]);
        expect(lines.join(' ')).toContain('Timeline bootstrap failed');
        expect(lines.join(' ')).not.toContain('private');
    });

    it.each(['projection', 'rejection', 'receipt'])('retries a GM bootstrap %s failure on shutdown', async phase => {
        seed({ gmDetailedSummary: gmSummary() });
        const write = vi.spyOn(DurableState.prototype, 'updateGlobalWithReceipt');
        if (phase === 'projection') {
            const serialize = ActivityTracker.prototype.serialize;
            let failed = false;
            vi.spyOn(ActivityTracker.prototype, 'serialize').mockImplementation(function (this: ActivityTracker, key) {
                // Fail the first projection containing GM events, after the empty startup snapshot.
                if (!failed && this.getSummary().recentSteps.length) {
                    failed = true;
                    throw new Error('private');
                }
                return serialize.call(this, key);
            });
        } else if (phase === 'rejection') {
            write.mockRejectedValueOnce(new Error('private'));
        } else {
            write.mockResolvedValueOnce({ committed: false, revision: 0, pendingRevision: 1, status: 'failed', retryScheduled: false });
        }
        expect(startAndOpenDetails().activitySummary?.recentSteps).toMatchObject([{ source: 'gm_virtual' }]);
        await stop();
        expect(lines.join(' ')).toMatch(/could not be saved|was not committed/);
        expect(lines.join(' ')).not.toContain('private');
        expect(readActivity()?.summary.recentSteps).toMatchObject([{ source: 'gm_virtual' }]);
    });
});

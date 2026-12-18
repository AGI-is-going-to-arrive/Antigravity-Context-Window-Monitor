// Regression coverage for issue #100: ERROR_MESSAGE timeline events written by
// <=1.18.x and 2.0.0/2.0.1 carry source:'step' but no stepFingerprint. The v2
// projection rejected them ("Unverifiable v1 projection"), and because
// activate() normalized the restored ActivityTracker before registering any
// command, every trigger ended in
// "command 'antigravity-context-monitor.showDetails' not found".
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { createFastDurableState } from './helpers/factories';
import { ActivityTracker } from '../src/activity-tracker';
import { buildRawStepFingerprint, projectStepEvent } from '../src/activity/helpers';
import type { ActivityTrackerState, StepEvent } from '../src/activity/types';
import { CascadeStatus } from '../src/constants';
import * as backendConnection from '../src/backend-connection';
import * as trackerModule from '../src/tracker';
import * as rpc from '../src/rpc-client';
import { GMTracker, type GMSummary } from '../src/gm-tracker';
import { resetIdePanelHostBridge } from '../src/ide-panel-types';
import { activate, deactivate, getLegacyMigrationPromise } from '../src/extension';
import { MONITOR_COMMAND } from '../src/monitor-overview';

const CASCADE_ID = 'f0e1d2c3-b4a5-4968-8776-655443322110';
const ERROR_TS = '2026-12-05T03:40:33.295939100Z';
const ERROR_FINGERPRINT = `${CASCADE_ID}|CORTEX_STEP_TYPE_ERROR_MESSAGE|${ERROR_TS}`;

// Exact shape persisted by the ERROR_MESSAGE branch of _processStep before the fix.
function legacyErrorEvent(overrides: Partial<StepEvent> = {}): StepEvent {
    return {
        timestamp: ERROR_TS,
        icon: '❌',
        category: 'system',
        model: 'unknown',
        detail: 'error',
        durationMs: 0,
        stepIndex: 495,
        cascadeId: CASCADE_ID,
        source: 'step',
        modelBasis: 'step',
        ...overrides,
    };
}

function stateWithLegacyError(): ActivityTrackerState {
    const baseline = new ActivityTracker().serialize();
    const legacy = legacyErrorEvent();
    return {
        ...baseline,
        summary: { ...baseline.summary, recentSteps: [legacy] },
        archives: [{
            startTime: '2026-12-05T00:00:00.000Z',
            endTime: '2026-12-05T04:00:00.000Z',
            summary: { ...baseline.summary, recentSteps: [legacy] },
            recentSteps: [legacy],
        }],
    };
}

describe('legacy ERROR_MESSAGE projection (issue #100)', () => {
    it('rebuilds the native fingerprint instead of rejecting the saved event', () => {
        const projected = projectStepEvent(legacyErrorEvent());
        expect(projected.stepFingerprint).toBe(ERROR_FINGERPRINT);
        expect(projected.category).toBe('system');
        // Raw detail text stays scrubbed by the projection.
        expect(projected.detail).toBe('');
    });

    it('is idempotent across repeated save/restore cycles', () => {
        const once = projectStepEvent(legacyErrorEvent());
        const twice = projectStepEvent(once);
        expect(twice.stepFingerprint).toBe(ERROR_FINGERPRINT);
        expect(JSON.stringify(twice)).toBe(JSON.stringify(once));
    });

    it('still rejects fingerprint-less step events that are not legacy error events', () => {
        expect(() => projectStepEvent(legacyErrorEvent({ icon: '⚡', category: 'tool', detail: 'terminal' })))
            .toThrow('Unverifiable v1 projection');
    });

    it('still rejects a mismatched native fingerprint on an error event', () => {
        expect(() => projectStepEvent(legacyErrorEvent({ stepFingerprint: `${CASCADE_ID}|CORTEX_STEP_TYPE_RUN_COMMAND|${ERROR_TS}` })))
            .toThrow('Unverifiable v1 projection');
    });

    it('round-trips a restored state whose summary and archives contain legacy error events', () => {
        const restored = ActivityTracker.restore(stateWithLegacyError());
        const serialized = restored.serialize();
        expect(serialized.summary.recentSteps[0].stepFingerprint).toBe(ERROR_FINGERPRINT);
        expect(serialized.archives?.[0].recentSteps?.[0].stepFingerprint).toBe(ERROR_FINGERPRINT);
        expect(serialized.archives?.[0].summary.recentSteps[0].stepFingerprint).toBe(ERROR_FINGERPRINT);
    });
});

describe('ERROR_MESSAGE producer fingerprint (issue #100)', () => {
    it('emits error timeline events that survive serialize()', async () => {
        const steps = [
            {
                type: 'CORTEX_STEP_TYPE_USER_INPUT',
                metadata: { createdAt: '2026-12-05T03:40:00.000Z', generatorModel: 'MODEL_PLACEHOLDER_M419' },
                userInput: { items: [{ text: 'Prompt' }] },
            },
            {
                type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE',
                metadata: { createdAt: ERROR_TS, generatorModel: 'MODEL_PLACEHOLDER_M419' },
            },
        ];
        vi.spyOn(rpc, 'rpcCall').mockImplementation(async (_ls, _endpoint, body) => ({
            steps: steps.slice(Number(body?.stepOffset ?? 0)),
        }));
        const ls = { pid: 1, port: 1, csrfToken: 'fixture', useTls: false };
        const tracker = new ActivityTracker();
        // First poll warms up; the second processes the new error step with emitEvent=true.
        await tracker.processTrajectories(ls, [{ cascadeId: CASCADE_ID, stepCount: 1, status: CascadeStatus.RUNNING }]);
        await tracker.processTrajectories(ls, [{ cascadeId: CASCADE_ID, stepCount: 2, status: CascadeStatus.RUNNING }]);
        // A status change forces a tail refresh; the error event must survive it.
        await tracker.processTrajectories(ls, [{ cascadeId: CASCADE_ID, stepCount: 2, status: CascadeStatus.IDLE }]);

        const state = tracker.serialize();
        const errorEvents = state.summary.recentSteps.filter(e => e.category === 'system' && e.icon === '❌');
        expect(errorEvents).toHaveLength(1);
        expect(errorEvents[0].stepFingerprint).toBe(ERROR_FINGERPRINT);
        expect(errorEvents[0].stepFingerprint).toBe(buildRawStepFingerprint(steps[1], CASCADE_ID));
    });
});

// ─── IDE activation must never be bricked by rejected timeline data ──────────

const tmpDirs: string[] = [];
const origOnDidChangeWorkspaceFolders = (vscode.workspace as unknown as Record<string, unknown>).onDidChangeWorkspaceFolders;

function makeFakeContext(version = '2.0.1'): vscode.ExtensionContext {
    const memGlobal = new Map<string, unknown>();
    const memWorkspace = new Map<string, unknown>();
    return {
        subscriptions: [] as Array<{ dispose(): void }>,
        globalState: {
            get: <T>(k: string, d?: T) => (memGlobal.has(k) ? memGlobal.get(k) : d) as T,
            update: async (k: string, v: unknown) => { memGlobal.set(k, v); },
        },
        workspaceState: {
            get: <T>(k: string, d?: T) => (memWorkspace.has(k) ? memWorkspace.get(k) : d) as T,
            update: async (k: string, v: unknown) => { memWorkspace.set(k, v); },
        },
        extension: { packageJSON: { version } },
    } as unknown as vscode.ExtensionContext;
}

async function seedActivityState(state: ActivityTrackerState): Promise<void> {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-issue100-'));
    tmpDirs.push(tmp);
    const stateFile = path.join(tmp, 'state-v1.json');
    process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH = stateFile;
    const seed = createFastDurableState(stateFile);
    await seed.globalBucket().update('activityTrackerState', state);
    await seed.flush();
    seed.dispose();
    const verify = createFastDurableState(stateFile);
    const persisted = verify.globalBucket().get<ActivityTrackerState | null>('activityTrackerState', null);
    verify.dispose();
    expect(persisted?.summary.recentSteps).toHaveLength(state.summary.recentSteps.length);
}

function mockIdeBackend(): { lines: string[]; registered: string[] } {
    const lines: string[] = [];
    const registered: string[] = [];
    vi.spyOn(vscode.window, 'createOutputChannel').mockImplementation(((_name: string) => ({
        appendLine: (msg: string) => { lines.push(msg); },
        dispose: () => {},
    })) as unknown as typeof vscode.window.createOutputChannel);
    vi.spyOn(vscode.commands, 'registerCommand').mockImplementation((cmd: string, _cb: (...args: unknown[]) => unknown) => {
        registered.push(cmd);
        return { dispose: () => {} };
    });
    vi.spyOn(backendConnection, 'discoverPreferredBackend').mockResolvedValue({
        pid: 4242, port: 54242, csrfToken: 'fixture-csrf', useTls: false, hostname: '127.0.0.1', surface: 'ide', source: 'hub-file',
    });
    vi.spyOn(rpc, 'rpcCall').mockResolvedValue({});
    (vscode.workspace as unknown as Record<string, unknown>).onDidChangeWorkspaceFolders = () => ({ dispose: () => {} });
    vi.spyOn(trackerModule, 'fetchFullUserStatus').mockResolvedValue({ ok: true, configs: [], userInfo: null });
    vi.spyOn(trackerModule, 'fetchOrchestratorSettings').mockResolvedValue(null);
    vi.spyOn(trackerModule, 'fetchUserQuotaSummary').mockResolvedValue(null);
    vi.spyOn(trackerModule, 'getAllTrajectories').mockResolvedValue([]);
    vi.spyOn(ActivityTracker.prototype, 'processTrajectories').mockResolvedValue(false);
    vi.spyOn(GMTracker.prototype, 'fetchAll').mockResolvedValue({
        conversations: [],
        modelBreakdown: {},
        totalCalls: 0,
        totalStepsCovered: 0,
        totalCredits: 0,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalCacheRead: 0,
        totalCacheCreation: 0,
        totalThinkingTokens: 0,
        totalRetryCount: 0,
        totalRetryTokens: 0,
        totalRetryCredits: 0,
        stopReasonCounts: {},
        retryErrorCodes: {},
        toolCallCounts: {},
        recentErrors: [],
        contextGrowth: [],
    } as unknown as GMSummary);
    return { lines, registered };
}

afterEach(async () => {
    if (process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH) {
        await getLegacyMigrationPromise();
        await deactivate();
    }
    resetIdePanelHostBridge();
    vi.restoreAllMocks();
    delete process.env.ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH;
    (vscode.workspace as unknown as Record<string, unknown>).onDidChangeWorkspaceFolders = origOnDidChangeWorkspaceFolders;
    while (tmpDirs.length > 0) {
        fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
    }
});

describe('IDE activation with rejected activity state (issue #100)', () => {
    it('still registers showDetails when startup timeline verification throws', async () => {
        // The v2 storage layer itself rejects unverifiable telemetry on write,
        // so simulate the legacy on-disk state (written by <=2.0.1) by making
        // the startup normalization throw exactly like projectStepEvent did.
        await seedActivityState(new ActivityTracker().serialize());
        const { lines, registered } = mockIdeBackend();
        vi.spyOn(ActivityTracker.prototype, 'serialize').mockImplementationOnce(() => {
            throw new Error('Unverifiable v1 projection');
        });

        activate(makeFakeContext());

        expect(registered).toContain(MONITOR_COMMAND);
        expect(lines.some(l => l.includes('rejected during startup verification'))).toBe(true);
    });

    it('activates and repairs a legacy ERROR_MESSAGE timeline instead of falling back', async () => {
        await seedActivityState(stateWithLegacyError());
        const { lines, registered } = mockIdeBackend();

        activate(makeFakeContext());

        expect(registered).toContain(MONITOR_COMMAND);
        expect(lines.some(l => l.includes('Activity tracker state normalized during startup repair'))).toBe(true);
        expect(lines.some(l => l.includes('rejected during startup verification'))).toBe(false);
    });
});

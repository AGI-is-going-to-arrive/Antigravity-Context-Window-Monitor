import fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inPanelScope, projectionWindowId } from '../src/app/sidecar-types';
import {
    buildDisplayMetadata, currentDisplayMetadata, getRequestHistory, withDisplayMetadata, type DisplayScope,
} from '../src/core/display-identity';
import type { RequestHistory } from '../src/core/request-history';
import { loadGeneration } from '../src/core/sharded-json-store';
import { DailyLedger } from '../src/daily-ledger';
import type { DailyStoreState } from '../src/daily-store';
import { DurableState } from '../src/durable-state';
import { parseGMEntry } from '../src/gm/parser';
import { ledgerDedupKey } from '../src/gm/tracker';
import type { GMCallEntry, GMConversationData } from '../src/gm/types';
import { buildMonitorTabsPayload } from '../src/webview-document';
import { decodeRequestRows } from '../src/webview-requests-tab';
import type { SessionsSource } from '../src/webview-sessions-data';
import { createTempDirTracker } from './helpers/factories';

const dirs = createTempDirTracker('acm-history-');
const open: DurableState[] = [];
function read(file: string) {
    const state = new DurableState(file, { maxRetryAttempts: 0 });
    open.push(state);
    return state;
}
afterEach(() => {
    vi.restoreAllMocks();
    for (const state of open.splice(0)) { state.dispose(); }
    dirs.cleanup();
});

const cascadeId = 'private-session', trajectoryId = 'private-trajectory';
const at = '2026-02-01T18:30:00Z';
function call(step: number, overrides: Partial<GMCallEntry> = {}): GMCallEntry {
    return {
        ...parseGMEntry({ executionId: 'private-execution', stepIndices: [step], chatModel: {
            model: 'gemini-4-carbon', responseModel: 'gemini-4-carbon', usage: { inputTokens: 31, outputTokens: 7 },
        } }),
        createdAt: at, accountEmail: 'private@example.test', modelDisplay: 'Gemini 4 Carbon',
        promptSnippet: 'private-prompt', toolNames: ['private-tool'], toolCallsByStep: { [step]: ['private-tool'] },
        ...overrides,
    };
}
function bucket(calls: GMCallEntry[], trajectory = trajectoryId) {
    const conv: GMConversationData = { cascadeId, trajectoryId: trajectory, title: 'private-title',
        calls, totalSteps: 9, coveredSteps: 9, coverageRate: 1, checkpointSummaries: [] };
    return { monitorSnapshotState: { version: 1, snapshots: {}, gmConversations: { [cascadeId]: conv } } };
}
async function fixture(otherTrajectory = trajectoryId, overrides: Partial<GMCallEntry> = {}) {
    const dir = dirs.make(), file = path.join(dir, 'state-v1.json'), root = path.join(dir, 'telemetry-v2');
    const workspaces = {
        '/old/one': bucket([call(1), call(2, { accountEmail: 'other@example.test', hasError: true,
            createdAt: '', cacheTelemetryAvailable: false, retries: 1, ...overrides })]),
        '/old/two': bucket([call(1, { inputTokens: 1, createdAt: '' })], otherTrajectory),
    };
    fs.writeFileSync(file, JSON.stringify({ version: 1, global: {}, workspaces }));
    const state = read(file);
    expect(state.getRequestHistory()).toEqual([]);
    void state.globalBucket().update('languagePreference', 'zh');
    expect((await state.flush()).committed).toBe(true);
    return { state, file, root };
}

const ide: DisplayScope = { host: 'ide', windowId: 'ide-window' };
const subject = inPanelScope({ verifiedPrincipalId: 'principal', sessionId: 'login', boundWindowId: 'window' }, 'sdk');
const sdk: DisplayScope = { host: 'sdk', subject, windowId: projectionWindowId(subject) };
function display(requestHistory: RequestHistory, scope = ide, extra: Partial<Parameters<typeof buildDisplayMetadata>[1]> = {}) {
    return buildDisplayMetadata({ scope, language: 'zh', secret: new Uint8Array(32).fill(2) }, {
        requestHistory, trajectories: [], fallbacks: [], active: [], settled: [], ...extra,
    });
}

const date = at.slice(0, 10), workspace = '/private-root/CalendarProject';
function calendar(root = workspace, calls = [call(1), call(2)]): DailyStoreState {
    const totals = { calls: calls.length, inputTokens: 62, outputTokens: 14, thinkingTokens: 0,
        cacheReadTokens: 0, cacheCreationTokens: 0, credits: 0, estimatedCost: 0 };
    const recordedCallIds = calls.map(c => ledgerDedupKey(cascadeId, c));
    return { version: 1, records: { [date]: { date, cycles: [{
        startTime: at, endTime: at, totalReasoning: 0, totalToolCalls: 0, totalErrors: 0,
        totalInputTokens: 62, totalOutputTokens: 14, estSteps: 2, modelNames: [], recordedCallIds,
        workspaceBreakdown: { [root]: { ...totals, authority: 'local', knownCostUsd: 0, unpricedCalls: 0,
            bySurface: { app: totals } } },
        lateMergedCalls: Object.fromEntries(calls.map((c, i) => [recordedCallIds[i], {
            callId: recordedCallIds[i], cascadeId, workspace: root, authority: 'local', surface: 'app',
            createdAt: at, createdAtMs: Date.parse(at), modelId: c.model, modelKey: c.model,
            inputTokens: c.inputTokens, outputTokens: c.outputTokens, thinkingTokens: c.thinkingTokens,
            cacheReadTokens: c.cacheReadTokens, cacheCreationTokens: c.cacheCreationTokens, credits: 0, estimatedCost: 0,
        }])),
    }] } } };
}
async function publish(state: DurableState, archive: DailyStoreState) {
    void state.globalBucket().update('dailyStoreState', archive);
    expect((await state.flush()).committed).toBe(true);
    return state.getRequestHistory();
}

describe('calendar projects for local history only', () => {
    it.each([ide, sdk])('shares verified handles across both tabs and hides names under the shield on $host', async scope => {
        const { state } = await fixture();
        const archive = calendar(), history = await publish(state, archive);
        const handles = new Set<string>();
        for (const explicitPrivacy of [false, true]) {
            const metadata = display(history, { ...scope, explicitPrivacy }, {
                archive, workspaceUris: ['/elsewhere'], ledgerHandle: () => 'masked',
                fallbacks: [[{ cascadeId, trajectoryId, calls: [], title: 'private-stale' }]],
            });
            const project = metadata.workspaceDisplayIdentities.get('masked')!;
            const identity = metadata.displayIdentities.get(cascadeId)!;
            expect(identity).toMatchObject({ ...project, workspaceAttributed: true });
            expect(identity.sessionLabel).toMatch(explicitPrivacy ? /^会话 #/ : /^历史/);
            expect(project.workspaceLabel).toMatch(explicitPrivacy ? /^项目 #[0-9A-F]{6}$/ : /^CalendarProject$/);
            handles.add(project.workspaceHandle);
            const tabs = buildMonitorTabsPayload(withDisplayMetadata({ privacyMasked: true }, metadata));
            const rows = decodeRequestRows(JSON.parse(tabs.requests.match(/id="acmRequestsRowsJson"[^>]*>(.*?)<\/template>/s)![1]));
            const source: SessionsSource = JSON.parse(tabs.sessions.match(/<template data-sx-source>(.*?)<\/template>/s)![1]);
            expect(rows).toHaveLength(2);
            for (const row of rows) { expect(row.display).toMatchObject(project); }
            expect(source.items).toMatchObject([{ key: identity.sessionHandle, project: project.workspaceLabel,
                workspace: project.workspaceHandle, attributed: true, here: false, current: false, repo: false }]);
            const html = tabs.requests + tabs.sessions;
            expect(html).not.toMatch(/private-|data-history-action|example\.test|\/old\//);
            if (explicitPrivacy) { expect(html).not.toContain('CalendarProject'); }
        }
        expect(handles.size).toBe(1);
    });

    it('requires full same-generation evidence even for a current root or a reused conversation shard', async () => {
        const { state } = await fixture();
        const archive = calendar(), before = state.getRequestHistory();
        const local = { archive, workspaceUris: [workspace] };
        expect(display(before, ide, local).displayIdentities.get(cascadeId)?.workspaceAttributed).toBe(false);
        const history = await publish(state, archive);
        const old = display(history, ide, local);
        expect(old.displayIdentities.get(cascadeId)?.workspaceAttributed).toBe(true);
        const stale = calendar();
        stale.records[date].cycles[0].startTime = '2026-02-01T10:00:00Z';
        for (const altered of [
            stale, calendar(workspace, [call(1)]), calendar('/different/CalendarProject'),
            calendar(workspace, [call(1), call(2, { thinkingTokens: 988 })]),
            calendar(workspace, [call(1), call(3)]),
        ]) {
            expect(display(history, ide, { ...local, archive: altered }).displayIdentities.get(cascadeId)?.workspaceAttributed).toBe(false);
        }
        const after = await publish(state, calendar(workspace, [call(1)]));
        expect(after[0]).toBe(history[0]);
        expect(currentDisplayMetadata(old)).toBeUndefined();
        expect(getRequestHistory(old)).toEqual([]);
        expect(display(after, ide, local).displayIdentities.get(cascadeId)?.workspaceAttributed).toBe(false);
    });

    it('blocks missing steps, duplicate evidence, missing breakdown and non-local archives', async () => {
        const { state } = await fixture();
        const missing = calendar(), remote = calendar(), duplicate = calendar();
        delete missing.records[date].cycles[0].workspaceBreakdown;
        Object.values(remote.records[date].cycles[0].lateMergedCalls!)[0].authority = 'remote';
        duplicate.records[date].cycles.push(structuredClone(duplicate.records[date].cycles[0]));
        const conflict = display(await publish(state, remote), ide, { archive: remote });
        expect(getRequestHistory(conflict)).toEqual([]);
        expect(conflict.displayIdentities.has(cascadeId)).toBe(false);
        for (const archive of [missing, duplicate, calendar('//host/share'), calendar('ssh://host/project')]) {
            const history = await publish(state, archive);
            expect(display(history, ide, { archive }).displayIdentities.get(cascadeId)?.workspaceAttributed).toBe(false);
        }
        const noSteps = await fixture(trajectoryId, { stepIndices: [], executionId: 'other' });
        const archive = calendar(workspace, [call(1), call(2, { stepIndices: [], executionId: 'other', createdAt: '' })]);
        const history = await publish(noSteps.state, archive);
        expect(history[0].calls[1].stepIndices).toEqual([]);
        expect(display(history, ide, { archive }).displayIdentities.get(cascadeId)?.workspaceAttributed).toBe(false);
    });

    it('never lends an archived project to a live identity, remote window or unauthorized subject', async () => {
        const { state } = await fixture();
        const archive = calendar(), history = await publish(state, archive);
        for (const extra of [
            { trajectories: [{ cascadeId, trajectoryId, stepCount: 1 }] },
            { activeCascadeId: cascadeId },
            { fallbacks: [[{ cascadeId, calls: [] }], [{ cascadeId, calls: [call(1)] }]] },
            { workspaceUris: ['vscode-remote://host/work'] },
        ]) {
            expect(display(history, ide, { archive, ...extra }).displayIdentities.get(cascadeId)?.workspaceAttributed).toBe(false);
        }
        for (const scope of [{ ...sdk, windowId: 'other' }, { ...ide, forceStrict: true }, { host: 'ide' }] as DisplayScope[]) {
            const denied = display(history, scope, { archive });
            expect(getRequestHistory(denied)).toHaveLength(0);
            expect(denied.displayIdentities.size).toBe(0);
        }
    });
});

describe('read-only local request history', () => {
    it('uses only canonical calls across accounts and buckets, caches views and never reads or writes on the hot path', async () => {
        const { state, file, root } = await fixture();
        const gen = loadGeneration(root)!;
        const shard = gen.shards['telemetry-v2/conversations/' + cascadeId + '.json'];
        expect(shard).toMatchObject({ historicalCalls: [expect.anything()] });
        expect(gen.manifest.totals.totalCalls).toBe(2);
        const reopened = read(file);
        const before = fs.readFileSync(file);
        const reads = vi.spyOn(fs, 'readFileSync');
        const view = reopened.getRequestHistory();
        expect(reopened.getRequestHistory()).toBe(view);
        expect(reads).not.toHaveBeenCalled();
        reads.mockRestore();
        expect(reopened.hasPendingWrites()).toBe(false);
        expect(fs.readFileSync(file)).toEqual(before);
        expect(view).toEqual(state.getRequestHistory());
        expect(view).toHaveLength(1);
        expect(view[0].cascadeId).toBe(cascadeId);
        expect(view[0].trajectoryId).toBe(trajectoryId);
        expect(view[0].calls.map(c => c.stepIndices)).toEqual([[1], [2]]);
        expect(view[0].calls[0].executionId).toBe('private-execution');
        expect(view[0].calls[0]).toMatchObject({ inputTokens: 31, createdAt: at });
        expect(view[0].calls[1]).toMatchObject({ hasError: true, createdAt: '', retries: 1, cacheTelemetryAvailable: false });
        expect(JSON.stringify(view)).not.toMatch(/private|@|acct-|account|tool|prompt|credits|workspace|trajectory|execution/i);
        for (const item of [view, view[0], view[0].calls, view[0].calls[0], view[0].calls[0].stepIndices]) {
            expect(Object.isFrozen(item)).toBe(true);
        }
        void state.globalBucket().update('languagePreference', 'en');
        expect((await state.flush()).committed).toBe(true);
        reopened.reloadIfChanged();
        expect(reopened.getRequestHistory()[0]).toBe(view[0]);
        const stale = display(reopened.getRequestHistory());
        reopened.dispose();
        expect(reopened.getRequestHistory()).toEqual([]);
        expect(getRequestHistory(stale)).toEqual([]);
    });

    it('does not relay untrusted labels, impossible dates or account material into the request island', async () => {
        const { state } = await fixture(trajectoryId, {
            hasError: undefined, retries: undefined, createdAt: '2026-02-31T12:00:00Z', model: 'model_private@example.test',
            modelDisplay: 'Gemini /home/private-data', responseModel: 'claude-sk-private-data', modelAccuracy: 'exact',
        });
        const history = state.getRequestHistory();
        expect(history[0].calls[1]).toMatchObject({ createdAt: '', model: '', modelDisplay: '', responseModel: '' });
        expect(history[0].calls[1].hasError).toBeUndefined();
        expect(history[0].calls[1].retries).toBeUndefined();
        const { requests } = buildMonitorTabsPayload(withDisplayMetadata({}, display(history)));
        expect(requests).not.toMatch(/private-|example\.test|2026-02-31/);
    });

    it('revokes the last view on unsuccessful reload, including failure after generation load', async () => {
        const { state, file } = await fixture();
        const stale = display(state.getRequestHistory());
        expect(getRequestHistory(stale)).toHaveLength(1);
        const control = JSON.parse(fs.readFileSync(file, 'utf8'));
        control.global.v2StorageMeta.manifestGeneration++;
        fs.writeFileSync(file, JSON.stringify(control));
        expect(() => state.reloadIfChanged()).toThrow();
        expect(state.getRequestHistory()).toEqual([]);
        expect(getRequestHistory(stale)).toEqual([]);
    });

    it('withholds unverified, conflicting and cleared histories', async () => {
        const { state, file, root } = await fixture();
        expect((await fixture('replacement')).state.getRequestHistory()).toEqual([]);
        const key = path.join(root, 'installation.key');
        const old = fs.readFileSync(key);
        fs.writeFileSync(key, Buffer.alloc(32));
        expect(read(file).getRequestHistory()).toEqual([]);
        fs.writeFileSync(key, old);
        const previous = state.getRequestHistory();
        const stale = display(previous);
        void state.globalBucket().update('dailyStoreState', { version: 1, records: {} });
        expect(state.getRequestHistory()).toEqual([]);
        expect(getRequestHistory(stale)).toEqual([]);
        expect(display(previous).displayIdentities.size).toBe(0);
        expect((await state.flush()).committed).toBe(true);
        expect(read(file).getRequestHistory()).toEqual([]);
    });

    it('keeps the grant off JSON, scopes handles to the panel and masks names in strict mode', async () => {
        const history = (await fixture()).state.getRequestHistory();
        const local = display(history, sdk, { fallbacks: [[{ cascadeId, title: 'private-fallback' }]] });
        const strict = display(history, { ...sdk, explicitPrivacy: true });
        const first = local.displayIdentities.get(cascadeId)!;
        expect(first.sessionLabel).toMatch(/历史.*Gemini/);
        expect(first.workspaceAttributed).toBe(false);
        expect(strict.displayIdentities.get(cascadeId)).toMatchObject({
            sessionLabel: expect.stringMatching(/^会话 #/), sessionHandle: first.sessionHandle,
        });
        expect(display(history).displayIdentities.get(cascadeId)?.sessionHandle).not.toBe(first.sessionHandle);
        for (const metadata of [local, strict]) {
            const params = withDisplayMetadata({}, metadata);
            expect(getRequestHistory(currentDisplayMetadata(params)!)).toHaveLength(1);
            expect(getRequestHistory({ ...metadata })).toEqual([]);
            expect(JSON.stringify(params)).not.toMatch(/private|calls|history|Gemini|execution/i);
            const { requests } = buildMonitorTabsPayload(params);
            expect(requests).toContain(first.sessionHandle);
            expect(requests).not.toMatch(/private-|example\.test|acct-|\/old\//);
        }
        for (const scope of [
            { host: 'ide' }, { ...ide, forceStrict: true }, { ...sdk, host: 'standalone' }, { ...sdk, host: 'cdp' },
            { ...sdk, windowId: 'other' }, { ...sdk, subject: { ...subject, sessionId: 'other' } },
        ] satisfies DisplayScope[]) {
            const denied = display(history, scope);
            expect(getRequestHistory(denied)).toEqual([]);
            expect(denied.displayIdentities.size).toBe(0);
        }
    });

    it('only uses matching local trajectories or a project confirmed in this scope', async () => {
        const history = (await fixture()).state.getRequestHistory();
        const tr = { cascadeId, trajectoryId, summary: '检查缓存 /home/private/key', workspaceUris: ['file:///projects/a'] };
        const named = display(history, ide, { trajectories: [tr] });
        expect(named.displayIdentities.get(cascadeId)?.sessionLabel).toMatch(/^检查缓存\s+…$/);
        for (const trajectories of [[{ ...tr, trajectoryId: 'other' }], [tr, tr], [{ ...tr, stepCount: 0 }],
            [{ ...tr, workspaceUris: ['vscode-remote://ssh-remote+foreign/projects/a'] }],
            [{ ...tr, workspaceUris: ['vscode-remote://%xx/projects/a'] }]]) {
            expect(getRequestHistory(display(history, sdk, { trajectories }))).toEqual([]);
        }
        const ledger = new DailyLedger();
        ledger.recordCalls([{ dedupKey: 'private-session|one', cascadeId, workspace: '/projects/a',
            call: call(1, { createdAt: new Date().toISOString() }) }]);
        const active = ledger.getTodayActive();
        expect(display(history, ide, { active }).displayIdentities.get(cascadeId)?.workspaceAttributed).toBe(false);
        expect(display(history, ide, { active, workspaceUris: tr.workspaceUris }).displayIdentities.get(cascadeId)?.workspaceLabel).toBe('a');
    });
});

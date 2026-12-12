import { describe, expect, it, vi } from 'vitest';
import { inPanelScope, projectionWindowId } from '../src/app/sidecar-types';
import {
    buildDisplayMetadata, createDisplayIdentityProjection, resolveDisplayPolicy,
    type DisplayProjectionOptions, type DisplayScope,
} from '../src/core/display-identity';
import { GMTracker, type GMConversationData } from '../src/gm-tracker';
import { DailyLedger } from '../src/daily-ledger';
import { parseGMEntry } from '../src/gm/parser';
import { MonitorStore } from '../src/monitor-store';
import { rpcCall } from '../src/rpc-client';
import type { ContextUsage } from '../src/tracker';

vi.mock('../src/rpc-client', () => ({ rpcCall: vi.fn() }));

const subject = inPanelScope({ verifiedPrincipalId: 'principal', sessionId: 'login', boundWindowId: 'panel' }, 'sdk');
const sdk: DisplayScope = { host: 'sdk', subject, windowId: projectionWindowId(subject) };
const ide: DisplayScope = { host: 'ide', windowId: 'panel-nonce' };
const options: DisplayProjectionOptions = {
    secret: new Uint8Array(32).fill(7),
    language: 'zh',
    scope: sdk,
    protectedTerms: ['Private Person', 'owner@example.test'],
};
const source = {
    cascadeId: 'session-9082', summary: '优化缓存统计',
    workspaceUris: ['file:///Users/owner/work/Example%20App/'],
};

describe('local display identities', () => {
    it('permits only host-bound IDE and SDK panels by default', () => {
        expect(resolveDisplayPolicy(ide)).toBe('local');
        expect(resolveDisplayPolicy(sdk)).toBe('local');
        expect(resolveDisplayPolicy()).toBe('strict');
        for (const scope of [
            { host: 'ide' }, { host: 'sdk', windowId: 'panel' },
            { ...sdk, subject: inPanelScope(subject, 'standalone') },
            { ...sdk, windowId: subject.boundWindowId }, { ...sdk, subject: { ...subject, sessionId: 'other' } },
            { ...sdk, host: 'standalone', explicitPrivacy: false }, { ...sdk, host: 'cdp' },
            { ...ide, forceStrict: true, explicitPrivacy: false }, { ...sdk, explicitPrivacy: true },
        ] satisfies DisplayScope[]) {
            const p = createDisplayIdentityProjection({ ...options, scope });
            expect(p.policy).toBe('strict');
            expect(JSON.stringify(p.session(source))).not.toMatch(/优化缓存|Example|owner|session-9082/);
        }
    });

    it('uses stable, domain-separated handles across refreshes, masking, reorder and rename', () => {
        const projection = createDisplayIdentityProjection(options);
        const a = projection.session(source);
        expect(a).toMatchObject({ sessionLabel: source.summary, workspaceLabel: 'Example App' });
        expect(a.sessionHandle).toMatch(/^s:[a-f0-9]{24}$/);
        expect(a.workspaceHandle).toMatch(/^w:[a-f0-9]{24}$/);
        const request = projection.requestHandle(a.sessionHandle, 'same-provider-execution-id');
        expect(request).toMatch(/^r:[a-f0-9]{24}$/);
        const b = projection.session({ ...source, cascadeId: 'session-9083' });
        expect(b.workspaceHandle).toBe(a.workspaceHandle);
        expect(b.sessionHandle).not.toBe(a.sessionHandle);
        expect(projection.requestHandle(b.sessionHandle, 'same-provider-execution-id')).not.toBe(request);
        const masked = createDisplayIdentityProjection({ ...options, scope: { ...sdk, explicitPrivacy: true } });
        const other = masked.session({ ...source, cascadeId: 'session-9083' });
        const hidden = masked.session(source);
        expect(hidden.sessionHandle).toBe(a.sessionHandle);
        expect(hidden.workspaceHandle).toBe(a.workspaceHandle);
        expect(hidden.sessionLabel).toMatch(/^会话 #/);
        expect(hidden.workspaceLabel).toMatch(/^项目 #/);
        expect(other.workspaceLabel).toBe(hidden.workspaceLabel);
        expect(other.sessionLabel).not.toBe(hidden.sessionLabel);
        expect(masked.requestHandle(a.sessionHandle, 'same-provider-execution-id')).toBe(request);
        const fresh = createDisplayIdentityProjection({ ...options, scope: { ...sdk, explicitPrivacy: false } });
        expect(fresh.session({ ...source, summary: '改名' })).toEqual({ ...a, sessionLabel: '改名' });
        for (const changed of [{ scope: ide }, { secret: new Uint8Array(32).fill(9) }]) {
            const next = createDisplayIdentityProjection({ ...options, ...changed }).session(source);
            expect(next.sessionHandle).not.toBe(a.sessionHandle);
            expect(next.workspaceHandle).not.toBe(a.workspaceHandle);
        }
    });

    it('joins history by canonical project, isolates authority and never outputs a path or account', () => {
        const p = createDisplayIdentityProjection(options);
        const local = p.workspace('/Users/owner/work/Example App');
        expect(p.session(source).workspaceHandle).toBe(local.workspaceHandle);
        const remote = p.workspace('/Users/owner/work/Example App', 'ssh-remote+private-host');
        expect(remote.workspaceLabel).toBe(local.workspaceLabel);
        expect(remote.workspaceHandle).not.toBe(local.workspaceHandle);
        expect(p.workspace('ssh-remote+private-host::/Users/owner/work/Example App')).toEqual(remote);
        expect(p.workspace('/other/Example App').workspaceHandle).not.toBe(local.workspaceHandle);
        expect(p.workspace('C:\\Users\\owner\\Work\\工具').workspaceLabel).toBe('工具');
        expect(p.workspace('vscode-remote://ssh-remote+private-host/home/owner/repo').workspaceLabel).toBe('repo');
        expect(p.session({ cascadeId: 'c', repositoryName: 'private-host/Repo' }).workspaceLabel).toBe('Repo');
        expect(p.workspace().workspaceLabel).toBe('未归属');
        expect(p.workspace('__unattributed__')).toEqual(p.workspace());
        expect(JSON.stringify([local, remote, p])).not.toMatch(/Users|owner|private-host|session-9082/);
    });

    it('tracks project attribution independently of names, masks and ledger-only history', () => {
        const ledger = new DailyLedger();
        const call = parseGMEntry({ executionId: 'a', stepIndices: [1], chatModel: {
            model: 'gemini-4-carbon', usage: { inputTokens: 50, outputTokens: 5 },
        } });
        call.createdAt = new Date().toISOString();
        const workspace = '/home/synthetic/未归属';
        expect(ledger.recordCalls([{ dedupKey: 'old|a', cascadeId: 'old', workspace, call }])).toBe(1);
        for (const explicitPrivacy of [false, true]) {
            const display = buildDisplayMetadata({ ...options, scope: { ...sdk, explicitPrivacy } }, {
                trajectories: [{ cascadeId: 'known', workspaceUris: [workspace] }, { cascadeId: 'unknown' },
                    { cascadeId: 'repo', repositoryName: 'team/repo' }],
                fallbacks: [[{ cascadeId: 'old' }]], active: ledger.getTodayActive(), settled: [],
                ledgerHandle: () => 'ledger-handle',
            });
            const known = display.displayIdentities.get('known')!;
            const unknown = display.displayIdentities.get('unknown')!;
            expect(known.workspaceAttributed).toBe(true);
            expect(unknown.workspaceAttributed).toBe(false);
            expect(display.displayIdentities.get('repo')?.workspaceAttributed).toBe(true);
            expect(known.workspaceHandle).not.toBe(unknown.workspaceHandle);
            if (!explicitPrivacy) { expect(known.workspaceLabel).toBe(unknown.workspaceLabel); }
            expect(display.displayIdentities.get('old')).toMatchObject({
                workspaceAttributed: true, workspaceHandle: known.workspaceHandle,
            });
            expect(display.workspaceDisplayIdentities.get('ledger-handle')?.workspaceAttributed).toBe(true);
        }
    });

    it('cleans labels before truncation and never recovers raw content from stale display fields', () => {
        const p = createDisplayIdentityProjection(options);
        const secret = 'sk-proj-' + 'A'.repeat(36);
        for (const summary of [
            '修复 Private Person owner@example.test somebody@else.test',
            '修复 /Users/owner/Private Project/config.yml', '修复 C:\\Users\\owner\\private.txt',
            '修复 %252Fhome%252Fother%252Fprivate.txt', '修复 file:///private/conf.ini',
            '修复 https://private-host/?token=hiddencredential', '修复 Bearer hiddencredential',
            '修复 api_key=hiddencredential', '修复 ' + 'a '.repeat(36) + secret,
        ]) {
            const { sessionLabel } = p.session({ ...source, summary });
            expect(sessionLabel).toContain('修复');
            expect(sessionLabel).not.toMatch(/private|owner|@|Users|hiddencredential|sk-proj-|other|\/|\\/i);
        }
        const stale = { cascadeId: 'c', summary: 'c', display: p.session(source), promptSnippet: 'private' };
        expect(p.session(stale).sessionLabel).toMatch(/^会话 #/);
        expect(p.session({ ...source, summary: 'A\u202eB\t一\n二' }).sessionLabel).toBe('AB 一 二');
        expect(p.workspace('file:///Users/owner/' + secret).workspaceLabel).toMatch(/^项目 #/);
        expect(p.workspace('/home/private-user').workspaceLabel).toMatch(/^项目 #/);
        expect(p.workspace('file:///Users/private-user').workspaceLabel).toMatch(/^项目 #/);
    });
});

function usage(title: string): ContextUsage {
    return {
        cascadeId: 'c', title, model: 'model', modelDisplayName: 'Model',
        contextUsed: 12, totalOutputTokens: 2, totalToolCallOutputTokens: 0, contextLimit: 100, usagePercent: 12,
        stepCount: 1, lastModifiedTime: '', status: 'IDLE', isEstimated: false, lastModelUsage: null,
        estimatedDeltaSinceCheckpoint: 0, imageGenStepCount: 0, compressionDetected: false, checkpointCompressionDrop: 0,
        hasGaps: false, checkpointModel: '', createdTime: '', lastUserInputTime: '', lastUserInputStepIndex: 0,
        repositoryName: '', gitOriginUrl: '', branchName: '', gitRootUri: '',
    };
}

describe('live title updates', () => {
    it('refreshes unchanged telemetry without storing titles, extra writes or cross-workspace reuse', () => {
        const state = { get: vi.fn().mockReturnValue(null), update: vi.fn().mockResolvedValue(undefined) };
        const store = new MonitorStore();
        store.init(state);
        const scope = store.scope;
        const initial: GMConversationData = {
            cascadeId: 'c', title: 'First title', totalSteps: 1, calls: [], coveredSteps: 0, coverageRate: 0, checkpointSummaries: [],
        };
        store.record([usage('First title')], 'c');
        store.recordGMConversations([initial]);
        store.record([usage('New title')]);
        store.recordGMConversations([{ ...initial, title: 'New title' }]);
        expect(store.restore().currentUsage?.title).toBe('New title');
        expect(store.getGMConversations().c.title).toBe('New title');
        expect(state.update).toHaveBeenCalledTimes(2);
        store.record([{ ...usage('New title'), contextUsed: 42 }]);
        expect(state.update).toHaveBeenCalledTimes(3);
        expect(JSON.stringify(state.update.mock.calls)).not.toMatch(/First title|New title/);
        store.resetAndInit(state);
        store.record([usage('Old scope title')], 'c', scope);
        store.recordGMConversations([initial], scope);
        expect(store.getSnapshot('c')).toBeNull();
        expect(store.getGMConversations()).toEqual({});
    });

    it('uses the latest idle trajectory title without another metadata fetch or persisting the title', async () => {
        const tracker = new GMTracker();
        const rpc = vi.mocked(rpcCall);
        rpc.mockImplementation(async (_ls, method) => method === 'GetCascadeTrajectoryGeneratorMetadata'
            ? { generatorMetadata: [{
                executionId: 'call', stepIndices: [1], chatModel: {
                    model: 'MODEL_PLACEHOLDER_M419', usage: { inputTokens: 12 },
                    chatStartMetadata: { createdAt: '2026-11-01T00:00:00Z' },
                },
            }] }
            : { trajectory: { steps: [] } });
        const poll = (title: string) => tracker.fetchAll({ pid: 1, port: 1, csrfToken: 'fixture', useTls: false }, [{
            cascadeId: 'root', stepCount: 2, status: 'CASCADE_RUN_STATUS_IDLE', title, trajectoryId: 'original',
        }]);
        await poll('Initial title');
        rpc.mockClear();
        const fresh = await poll('Renamed title');
        expect(rpc).not.toHaveBeenCalled();
        expect(tracker.getAllConversationData()[0]).toMatchObject({ title: 'Renamed title', calls: [{ executionId: 'call' }] });
        expect(fresh.conversations[0].title).toBe('Renamed title');
        expect(JSON.stringify(tracker.serialize())).not.toMatch(/Initial title|Renamed title/);
    });
});

import { describe, expect, it, vi } from 'vitest';
import { buildDisplayMetadata, createDisplayIdentityProjection, withDisplayMetadata } from '../src/core/display-identity';
import { GMTracker } from '../src/gm/tracker';
import type { GMConversationData, GMSummary } from '../src/gm/types';
import { rpcCall } from '../src/rpc-client';
import type { TrajectorySummary } from '../src/tracker';
import { buildChatHistoryTabContent, buildSessionsDashboardContent } from '../src/webview-chat-history-tab';
import { buildMonitorTabsPayload } from '../src/webview-document';
import { defaultSessionFilters, selectSessions, type SessionsSource } from '../src/webview-sessions-data';
import { makeGMCall } from './helpers/factories';

vi.mock('../src/rpc-client', () => ({ rpcCall: vi.fn() }));

const options = { scope: { host: 'ide', windowId: 'test' }, secret: new Uint8Array(32).fill(1), language: 'zh' } as const;
const live = { cascadeId: 'c', trajectoryId: 'new', summary: '设计审查', workspaceUris: ['file:///data/team/ui'],
    gitRootUri: 'file:///data/team', repositoryName: 'team', lastModifiedTime: '2026-11-10T12:00:00Z', stepCount: 1 } as TrajectorySummary;

describe('v2 display scope regressions', () => {
    it('keeps ordinary slashes and literal closing tags while scrubbing absolute paths before truncation', () => {
        const projection = createDisplayIdentityProjection(options);
        const title = (summary: string) => projection.session({ ...live, summary }).sessionLabel;
        for (const value of ['检查/data/client/config', '检查`/data/client/config`', '检查「/data/client/config」',
            '检查%2Fdata%2Fclient%2Fconfig', '检查</data/client/config>', '检查/资料/client/config']) {
            expect(title(value)).toContain('检查');
            expect(title(value)).not.toMatch(/client|config|data|资料|\//);
        }
        for (const value of ['输入/输出', 'Review UI/UX', '修复 <strong>标题</strong>']) {
            expect(title(value)).toBe(value);
        }
    });

    it.each([false, true])('filters multi-root workspaces and repos before path removal (strict %s)', explicitPrivacy => {
        const trajectories = [
            live,
            { ...live, cascadeId: 'sibling', workspaceUris: ['file:///data/team/api'] },
            { ...live, cascadeId: 'other', workspaceUris: ['file:///data/else/ui'], gitRootUri: 'file:///data/else' },
            { ...live, cascadeId: 'remote', workspaceUris: ['vscode-remote://ssh-remote+host/data/team/ui'],
                gitRootUri: 'vscode-remote://ssh-remote+host/data/team' },
        ];
        const display = buildDisplayMetadata({ ...options, scope: { ...options.scope, explicitPrivacy } }, {
            trajectories, activeCascadeId: 'c', workspaceUris: ['/data/unrelated', '/data/team/ui/'],
            fallbacks: [], active: [], settled: [],
        });
        const stripped = trajectories.map(tr => ({ ...tr, summary: '', workspaceUris: [], gitRootUri: '', repositoryName: '' }));
        const html = buildSessionsDashboardContent(stripped, null, null, {}, '', undefined,
            { ...display, requests: [], privacyMasked: true, activeCascadeId: 'c' });
        const source: SessionsSource = JSON.parse(html.match(/<template data-sx-source>(.*?)<\/template>/s)![1]);
        const keys = (scope: string) => selectSessions(source, { ...defaultSessionFilters(), scope }).results.map(r => r.item.key);
        const handle = (id: string) => display.displayIdentities.get(id)?.sessionHandle;
        expect(keys('current')).toEqual([handle('c')]);
        expect(keys('currentrepo').sort()).toEqual([handle('c'), handle('sibling')].sort());
        expect(html).not.toMatch(/\/data\/|ssh-remote/);
        expect(source.items.some(i => i.project === 'ui' && i.title === live.summary)).toBe(!explicitPrivacy);
    });

    it('keeps explicit snapshots in the compatibility entry only, including an empty live ledger', () => {
        const trajectories = [live];
        const args = [trajectories, null, null, undefined, undefined, undefined] as const;
        const v2Sessions = [{ id: 'snapshot', title: 'Legacy', usedK: 1 }];
        const opts = { v2Sessions, subview: 'bento' as const };
        expect(buildChatHistoryTabContent(...args, opts)).toContain('data-sessions-bento');
        expect(buildChatHistoryTabContent(...args, { v2Sessions })).toContain('data-sessions-v2-tree');
        const dashboard = buildSessionsDashboardContent(...args, { ...opts, requests: [] });
        expect(dashboard).toContain('data-sessions-v2="true"');
        expect(dashboard).not.toMatch(/data-sessions-bento|data-sessions-v2-tree/);
        expect(buildChatHistoryTabContent(...args, { ...opts, requests: [] })).toBe(dashboard);
    });

    it('does not join a longer stale GM history to a new trajectory, even before anonymous remapping', () => {
        const old: GMConversationData = { cascadeId: 'c', trajectoryId: 'old', title: 'obsolete',
            totalSteps: 2, coveredSteps: 2, coverageRate: 1, checkpointSummaries: [], calls: [makeGMCall(), makeGMCall()] };
        const fresh = { ...old, trajectoryId: 'new', calls: [makeGMCall()] };
        for (const scope of [options.scope, { host: 'standalone' as const }]) {
            const display = buildDisplayMetadata({ ...options, scope }, {
                trajectories: [live], fallbacks: [[old]], active: [], settled: [],
            });
            const projected = withDisplayMetadata({ allTrajectories: [live], gmConversations: { c: old },
                gmSummary: { conversations: [old] } as GMSummary, gmFullSummary: { conversations: [fresh] } as GMSummary,
            }, display);
            expect(projected.gmSummary.conversations).toEqual([]);
            expect(projected.gmFullSummary.conversations).toHaveLength(1);
            expect(projected.gmConversations).toEqual({});
            const { requests } = buildMonitorTabsPayload({ ...projected, gmSummary: null, gmFullSummary: null });
            expect(requests).not.toContain('data-request-id=');
        }
    });

    it('keeps same-trajectory data on transient failure but retires it on a failed replacement', async () => {
        const tracker = new GMTracker();
        const rpc = vi.mocked(rpcCall);
        const poll = (trajectoryId: string) => tracker.fetchAll({ pid: 1, port: 1, csrfToken: 'fixture', useTls: false }, [{
            cascadeId: 'c', stepCount: 2, status: 'CASCADE_RUN_STATUS_RUNNING', title: trajectoryId, trajectoryId,
        }]);
        const load = (executionId: string) => rpc.mockImplementation(async (_ls, method) =>
            method === 'GetCascadeTrajectoryGeneratorMetadata' ? { generatorMetadata: [{ executionId, stepIndices: [1],
                chatModel: { model: 'MODEL_PLACEHOLDER_M419', usage: { inputTokens: 10 } } }] } : { trajectory: { steps: [] } });
        load('first');
        await poll('old');
        rpc.mockRejectedValue(new Error('fixture unavailable'));
        await poll('old');
        expect(tracker.getAllConversationData()[0].calls[0].executionId).toBe('first');
        await poll('new');
        expect(tracker.getAllConversationData()[0]).toMatchObject({ trajectoryId: 'new', calls: [], hydrated: false });
        expect(tracker.getNewCallsSinceLastRecord().revertedCascadeIds).toEqual([]);
        load('second');
        await poll('new');
        expect(tracker.getAllConversationData()[0].calls.map(c => c.executionId)).toEqual(['second']);
    });
});

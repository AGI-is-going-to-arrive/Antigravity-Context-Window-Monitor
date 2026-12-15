import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { inPanelScope, projectionWindowId } from '../src/app/sidecar-types';
import { buildDisplayMetadata, withDisplayMetadata, type DisplayScope } from '../src/core/display-identity';
import type { RequestHistory } from '../src/core/request-history';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { findPricingForDate } from '../src/pricing-store';
import { buildMonitorTabsPayload, type MonitorDocumentBuildParams } from '../src/webview-document';
import { summarizeOverviewActivity } from '../src/webview-overview-activity';
import {
    buildRequestsExportCsv, decodeRequestRows, filterAndSortRequests, resolveRequestRowCost,
    summarizeFilteredRequests, type RequestRowsIsland,
} from '../src/webview-requests-tab';
import { defaultSessionFilters, selectSessions, type SessionsSource } from '../src/webview-sessions-data';
import { makeGMCall } from './helpers/factories';

const originalLanguage = getLanguage();
const now = Date.parse('2026-12-03T02:00:00Z');
const subject = inPanelScope({ verifiedPrincipalId: 'principal', sessionId: 'login', boundWindowId: 'panel' }, 'sdk');
const sdk: DisplayScope = { host: 'sdk', subject, windowId: projectionWindowId(subject) };
const ide: DisplayScope = { host: 'ide', windowId: 'fixture' };
const cascadeId = 'private-cascade';
const base = makeGMCall({
    executionId: 'private-exec', model: 'gemini-4-carbon', modelDisplay: 'Gemini 4 Carbon',
    responseModel: 'gemini-4-carbon', modelAccuracy: 'exact', hasError: false,
    createdAt: '2026-12-01T09:59:59+10:00', stepIndices: [7, 1], toolNames: ['private-tool'],
    systemPromptSnippet: 'private-prompt', accountEmail: 'secret@example.org',
});
const history = [{ cascadeId, trajectoryId: 'private-track', calls: [base] }];
function render(requestHistory: RequestHistory, scope = ide, extra: MonitorDocumentBuildParams = {}) {
    const display = buildDisplayMetadata({ scope, secret: new Uint8Array(32).fill(3), language: getLanguage() }, {
        trajectories: extra.allTrajectories ?? [], fallbacks: [], active: [], settled: [], requestHistory,
    });
    const params = withDisplayMetadata({
        now, backendStatus: 'connected', privacyMasked: true, surface: scope.host === 'sdk' ? 'app-sidecar' : 'ide', ...extra,
    }, display);
    const tabs = buildMonitorTabsPayload(params);
    const raw = tabs.requests.match(/id="acmRequestsRowsJson"[^>]*>(.*?)<\/template>/s)![1];
    const island = JSON.parse(raw) as RequestRowsIsland;
    const sessions = tabs.sessions.match(/<template data-sx-source>(.*?)<\/template>/s)?.[1];
    return { tabs, params, raw, island, rows: decodeRequestRows(island), sessions: sessions && JSON.parse(sessions) as SessionsSource };
}

describe('bound local request history', () => {
    beforeEach(() => setLanguageInMemory('zh'));
    afterEach(() => setLanguageInMemory(originalLanguage));

    it.each(['en', 'zh', 'both'] as const)('finds the same history item by full label or code in both tabs (%s)', lang => {
        setLanguageInMemory(lang);
        const records = ['one', 'two', 'three', 'four'].map(cascadeId => ({ cascadeId, calls: [base] }));
        const allTrajectories = records.slice(2).map(({ cascadeId }) => ({
            cascadeId, stepCount: 4, summary: 'History · Shared review', workspaceUris: ['file:///root/HiddenProject'],
        })) as MonitorDocumentBuildParams['allTrajectories'];
        for (const explicitPrivacy of [false, true]) {
            const { sessions, rows } = render(records, { ...ide, explicitPrivacy }, { allTrajectories });
            if (!sessions) { throw new Error('Missing sessions'); }
            expect(sessions.items).toHaveLength(4);
            for (const item of sessions.items) {
                const row = rows.find(r => r.sessionHandle === item.key)!;
                expect(item.title).toContain(lang === 'en' ? 'Local history' : '本机历史');
                const code = item.key.slice(2, 8);
                expect(item.title.startsWith('#' + code.toUpperCase())).toBe(true);
                for (const query of [item.title, '#' + code, code.toUpperCase()]) {
                    expect(filterAndSortRequests(rows, { searchQuery: query }).map(r => r.sessionHandle)).toEqual([item.key]);
                    const matches = selectSessions(sessions, { ...defaultSessionFilters(), query });
                    expect(matches.results.map(r => r.item.key)).toEqual([item.key]);
                }
                expect(row.display?.sessionLabel).toBe(item.title);
            }
            expect(new Set(sessions.items.map(i => i.title)).size).toBe(4);
            for (const query of ['History · Shared review', 'HiddenProject']) {
                const count = explicitPrivacy ? 0 : 2;
                expect(filterAndSortRequests(rows, { searchQuery: query })).toHaveLength(count);
                expect(selectSessions(sessions, { ...defaultSessionFilters(), query }).results).toHaveLength(count);
            }
        }
    });

    it('does not search private fallback fields behind projected history aliases', () => {
        const { rows } = render(history, { ...sdk, explicitPrivacy: true });
        const row = { ...rows[0], sessionTitle: 'hidden-title', sessionAlias: 'hidden-alias',
            workspace: '/hidden-path', toolNames: ['hidden-tool'], errorCode: 'hidden-error' };
        expect(filterAndSortRequests([row], { searchQuery: 'hidden-' })).toHaveLength(0);
    });

    it.each([ide, sdk])('projects only opaque rows on $host and isolates live state', scope => {
        const { rows, raw, tabs, params } = render(history, scope);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ source: 'history', id: expect.stringMatching(/^r:[a-f0-9]{24}$/) });
        expect(raw).not.toMatch(/&quot;|private-|example.org|accountEmail|toolNames|prompt|stepIndices|trajectoryId|contextTokensUsed/i);
        expect(tabs.sessions).not.toMatch(/private-|example.org|data-history-action/);
        for (const html of [tabs.requests, tabs.sessions, tabs.overview]) { expect(html).toContain('本机历史'); }
        const empty = render([], scope).tabs;
        for (const key of ['usage','context','nativeHud','pricing','quotas','calendar','profile']) {
            expect(tabs[key]).toBe(empty[key]);
        }
        expect(buildMonitorTabsPayload({ ...params, displayPolicy: 'strict' }).requests).not.toContain('本机历史');
        expect(render(history, { ...scope, explicitPrivacy: true }).rows).toHaveLength(1);
    });

    it('omits history without a binding, on replacement and after a live call, even if history is longer', () => {
        for (const scope of [{ host: 'ide' }, { ...sdk, host: 'standalone' }, { ...sdk, host: 'cdp' },
            { ...sdk, windowId: 'different' }, { ...ide, forceStrict: true }] as DisplayScope[]) {
            const { rows, island } = render(history, scope);
            expect(island.history).toBeUndefined();
            expect(decodeRequestRows(island)).toBe(rows);
            expect(rows).toHaveLength(0);
        }
        const trajectory = { cascadeId, trajectoryId: 'new', stepCount: 4, summary: 'Review </template> & UI', lastModifiedTime: base.createdAt };
        const allTrajectories = [trajectory] as MonitorDocumentBuildParams['allTrajectories'];
        expect(render(history, ide, { allTrajectories }).rows).toHaveLength(0);
        const full = [{ cascadeId, trajectoryId: 'new', calls: [base, { ...base, stepIndices: [2] }] }];
        const { raw, tabs } = render(full, ide, { allTrajectories });
        expect(raw).not.toMatch(/<|&/);
        expect(tabs.sessions).not.toContain('data-history-action');
        const live = { ...trajectory, calls: [{ ...base, inputTokens: 99 }], title: '', totalSteps: 4,
            coveredSteps: 4, coverageRate: 1, checkpointSummaries: [] };
        const result = render(full, ide, { allTrajectories, gmConversations: { [cascadeId]: live } });
        expect(result.rows).toMatchObject([{ source: 'ide', uncachedInput: 99 }]);
        expect(result.island.history).toBeUndefined();
    });

    it('respects exact dated response rates, leaves omissions unknown and uses one ledger across tabs', () => {
        const calls = [base, { ...base, stepIndices: [1,7,8] },
            { ...base, stepIndices: [2], createdAt: '2026-12-01T10:00:00+10:00', retries: 1 },
            { ...base, stepIndices: [3], createdAt: '', cacheTelemetryAvailable: false },
            { ...base, stepIndices: [4], createdAt: '2026-11-31T00:00:00Z' },
            { ...base, stepIndices: [5], modelAccuracy: 'placeholder' as const },
            { ...base, stepIndices: [6], responseModel: 'unknown-xyz', hasError: true }];
        const { rows, tabs, sessions, island } = render([{ cascadeId, calls }]);
        expect(rows).toHaveLength(6);
        expect(island.history?.tariffs).toHaveLength(2);
        for (const [i, at] of [base.createdAt, calls[2].createdAt].entries()) {
            expect(rows[i].tariff?.inUsd).toBe(findPricingForDate(base.responseModel, {}, at)?.input);
        }
        expect(rows.slice(2).every(r => resolveRequestRowCost(r).costWithCacheUsd === null)).toBe(true);
        expect(rows[4].responseModel).toBeUndefined();
        expect(rows[2].cacheReadTokens).toBeNull();
        expect(tabs.requests).toContain('<small>按 2 次估算，另 4 次缺少计价依据</small>');
        const technical = render([{ cascadeId, calls }], ide, { copyRegister: 'technical' });
        expect(technical.tabs.requests).toContain('<small>已估算 2/6 · 未计入 4 次未计价请求</small>');
        expect(technical.rows).toEqual(rows);
        expect(tabs.requests).not.toContain('待设单价');
        expect(tabs.requests).toContain('时间未知');
        expect(filterAndSortRequests(rows, { timeRange: 'custom' })).toHaveLength(4);
        expect(filterAndSortRequests(rows, { sourceFilter: 'ide' })).toHaveLength(0);
        const recent = filterAndSortRequests(rows, { timeRange: '7d', nowMs: now, sourceFilter: 'history' });
        expect(recent).toHaveLength(4);
        expect(summarizeOverviewActivity(rows, now).total).toMatchObject({ count: 4, priced: 2, tokens: summarizeFilteredRequests(recent).totalTok });
        expect(sessions && selectSessions(sessions, defaultSessionFilters()).totals).toMatchObject({ requests: 6, priced: 2 });
        expect(buildRequestsExportCsv(rows).csv).not.toMatch(/private-|example.org|NaN/);
        const missing = render([{ cascadeId, calls: [calls[3]] }], ide,
            { customPricing: { [base.model]: { input: 88, output: 2, cacheRead: 2, cacheWrite: 3, thinking: 2 } } });
        expect(missing.rows[0].tariff).toBeNull();
        expect(missing.tabs.requests).not.toMatch(/data-req-cta="set_price"|data-req-bucket=/);
    });

    it('retains equal-size calls without execution IDs across models and sessions', () => {
        const first = { ...base, executionId: '', stepIndices: [1] };
        const second = { ...first, stepIndices: [2], model: 'gemini-4-argon',
            modelDisplay: 'Gemini 4 Argon', responseModel: 'gemini-4-argon' };
        const other = { cascadeId: 'another-session', calls: [base] };
        const { rows, sessions } = render([{ cascadeId, calls: [first, second, base] }, other]);
        expect(new Set(rows.map(row => row.id)).size).toBe(4);
        expect(sessions && selectSessions(sessions, defaultSessionFilters()).totals.requests).toBe(4);
        expect(summarizeOverviewActivity(rows, now).total.count).toBe(4);
        expect(buildRequestsExportCsv(rows).csv.trim().split(/\r?\n/)).toHaveLength(5);

        const refreshed = render([other, { cascadeId, calls: [
            { ...second, outputTokens: 700 }, { ...first, stepIndices: [1, 5] }, base,
        ] }]);
        expect(refreshed.rows.map(row => row.id)).toEqual([rows[3].id, rows[1].id, rows[0].id, rows[2].id]);
    });

    it('keeps 10k records virtual and sends one copy of each tab', () => {
        const data = Array.from({ length: 100 }, (_, n) => ({ cascadeId: 'private-' + n,
            calls: Array.from({ length: 100 }, (_, i) => ({ ...base, stepIndices: [i], createdAt: i % 3 ? '' : base.createdAt })) }));
        const { rows, tabs, raw, island } = render(data);
        expect(new Set(rows.map(r => r.id)).size).toBe(10000);
        expect(island.history?.tariffs).toHaveLength(1);
        expect(island.history?.models).toHaveLength(2);
        expect(Buffer.byteLength(raw)).toBeLessThan(1_250_000);
        expect(Buffer.byteLength(JSON.stringify(tabs))).toBeLessThan(5_000_000);
        expect(tabs.requests.match(/data-open-wf=/g)?.length).toBeLessThanOrEqual(36);
        expect(tabs.gm).toBe(tabs.requests);
        expect(Object.keys(tabs)).not.toContain('gmdata');
    });
});

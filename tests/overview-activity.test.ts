import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { buildOverviewActivity, summarizeOverviewActivity } from '../src/webview-overview-activity';
import { buildOverviewTabContent } from '../src/webview-overview-tab';
import { filterAndSortRequests, summarizeFilteredRequests, type RequestLedgerRow } from '../src/webview-requests-tab';
import type { GMSummary } from '../src/gm/types';

const now = new Date(2026, 9, 5, 17, 45).getTime();
const start = new Date(2026, 8, 29).getTime();
const originalLanguage = getLanguage();

function row(id: string, ms: number | null, overrides: Partial<RequestLedgerRow> = {}): RequestLedgerRow {
    return {
        id, timestampMs: ms, model: 'Model A', sessionHandle: 's:1', workspaceHandle: 'w:1',
        uncachedInput: 100, cacheReadTokens: 80, cacheCreationTokens: 20, outputTokens: 10, thinkingTokens: 4,
        costUsdWithCache: 0.2, ...overrides,
    };
}

describe('Overview activity and navigation', () => {
    beforeEach(() => setLanguageInMemory('zh'));
    afterEach(() => setLanguageInMemory(originalLanguage));

    it.each(['en','zh'] as const)('excludes missing historical rates and marks partial estimates in %s', lang => {
        setLanguageInMemory(lang);
        const absent = row('old', now, { source:'history', tariff:null, costUsdWithCache:null });
        const html = buildOverviewActivity([row('known',now),absent],now);
        expect(html).toContain('$0.20+');
        expect(html).toContain(lang === 'zh' ? '未计入' : 'excluded');
        const unknown = buildOverviewActivity([absent],now);
        expect(unknown).toContain(lang === 'zh' ? '未知' : 'Unknown');
        expect(unknown).not.toContain('$0.00');
    });

    it('matches the ledger, including local day boundaries, additive caching, and partial prices', () => {
        const rows = [
            row('earlier', start - 1), row('first', start),
            row('mid', new Date(2026, 9, 4, 23, 59, 59, 999).getTime(), { status: 'failed' }),
            row('last', now, { model: 'Model B', sessionHandle: 's:2', cacheReadTokens: null,
                cacheCreationTokens: null, cacheTelemetryAvailable: false, tariff: null, costUsdWithCache: null }),
            row('later', now + 1), row('unknown', null),
        ];
        const activity = summarizeOverviewActivity(rows, now);
        const ledger = summarizeFilteredRequests(filterAndSortRequests(rows, { timeRange: '7d', nowMs: now }));
        expect(activity).toMatchObject({ kind: 'day', sessions: 2, failed: 1, missingTime: 1, read: 160, measuredPrompt: 400 });
        expect(activity.total).toMatchObject({ count: 3, priced: 2, tokens: 530, cost: 0.4 });
        expect(activity.total.tokens).toBe(ledger.totalTok);
        expect(activity.total.cost).toBe(ledger.pricedSpendUsd);
        expect(activity.buckets).toHaveLength(7);
        for (const b of activity.buckets) {
            const hits = filterAndSortRequests(rows, { timeRange: 'all', bucket: { fromMs: b.from, toMs: b.to } });
            expect(hits.length).toBe(b.count);
            expect(summarizeFilteredRequests(hits).totalTok).toBe(b.tokens);
        }
        const html = buildOverviewActivity(rows, now);
        expect(html).toContain('40.0%');
        expect(html).toContain('1 次待设单价');
        expect(html).toContain('data-req-status="failed"');
        expect(html).toContain('data-req-model="Model B"');
        expect(html).toContain(`data-req-from="${start}" data-req-to="${now}"`);
    });

    it('shares request units, series colors and partial-price notation, using identical day and model spans', () => {
        const ms = new Date(2026, 9, 4, 13, 15).getTime();
        const rows = [
            row('x', ms, { uncachedInput: 800_000_000 }),
            row('y', ms, { model: 'B', uncachedInput: 300_000_000, tariff: null, costUsdWithCache: null }),
            row('z', ms, { model: 'C', uncachedInput: 31_400_000 }),
        ];
        const html = buildOverviewActivity(rows, now);
        expect(html).toContain('1.13B');
        expect(html).toContain('$0.40+');
        expect(html).toContain('待设单价');
        expect(html).not.toContain('$0.00');
        expect(html.match(/background:var\(--c3\)/g)).toHaveLength(3);
        const span = `data-req-from="${new Date(2026, 9, 4).getTime()}" data-req-to="${new Date(2026, 9, 5).getTime() - 1}"`;
        expect(html).toContain(`${span} data-req-model="B"`);
        expect(html).toContain(`data-req-from="${ms}" data-req-to="${ms}"`);
    });

    it('orders sparse requests without creating synthetic points or dropping simultaneous calls', () => {
        const rows = [row('a', now), row('b', now - 1000), row('c', now)];
        const a = summarizeOverviewActivity(rows, now);
        expect(a.kind).toBe('instant');
        expect(a.buckets.map(b => [b.from, b.to, b.count])).toEqual([[now - 1000, now - 1000, 1], [now, now, 2]]);
        expect(buildOverviewActivity(rows, now)).toContain(`data-req-from="${now}" data-req-to="${now}"`);
    });

    it('keeps chart and leaderboard markup bounded even for thousands of calls, and escapes model text', () => {
        const rows = Array.from({ length: 3003 }, (_, i) => row(String(i), now - i * 9000, {
            model: i % 2 ? '<private>"&' : 'Model ' + i % 20,
            sessionTitle: 'hidden session', workspace: 'hidden-workspace', sessionId: 'raw-subject',
        }));
        const a = summarizeOverviewActivity(rows, now);
        expect(a.kind).toBe('period');
        expect(a.buckets.length).toBeLessThanOrEqual(7);
        expect(a.buckets.reduce((n, b) => n + b.tokens, 0)).toBe(a.total.tokens);
        const html = buildOverviewActivity(rows, now);
        expect(html.match(/class="ova-rank"/g)).toHaveLength(5);
        expect(html).toContain('&lt;private&gt;');
        expect(html).not.toMatch(/<private>|hidden session|raw-subject|hidden-workspace|NaN|Infinity/);
        expect(html.length).toBeLessThan(20000);
    });

    it('distinguishes no records, missing timing, missing tokens, and measured zero cache reads', () => {
        expect(buildOverviewActivity([], now)).not.toContain('ova-bars');
        expect(buildOverviewActivity([row('x', null)], now)).toContain('没有带时间记录');
        const bare = { id: 'one', model: 'M', timestampMs: now };
        const html = buildOverviewActivity([bare], now);
        expect(html).toContain('暂无计量');
        expect(html).not.toMatch(/\$0\.00|>0\.0%</);
        expect(summarizeOverviewActivity([bare], now).metric).toBe('count');
        expect(buildOverviewActivity([{ ...bare, uncachedInput: 20, cacheTelemetryAvailable: true }], now)).toContain('>0.0%<');
    });

    it('distinguishes the full directory in the header from the scoped session count', () => {
        const stamp = new Date(now).toISOString();
        const html = buildOverviewTabContent({
            cascadeId: 'active', title: 'Panel', model: 'M', modelDisplayName: 'M',
            contextUsed: 10, totalOutputTokens: 2, totalToolCallOutputTokens: 0, contextLimit: 100,
            usagePercent: 10, stepCount: 1, lastModifiedTime: stamp, status: 'RUNNING',
            isEstimated: false, lastModelUsage: null, estimatedDeltaSinceCheckpoint: 0,
            imageGenStepCount: 0, compressionDetected: false, checkpointCompressionDrop: 0,
            hasGaps: false, checkpointModel: '', createdTime: stamp, lastUserInputTime: stamp,
            lastUserInputStepIndex: 0, repositoryName: '', gitOriginUrl: '', branchName: '', gitRootUri: '',
        }, [], null, 0, { state: 'active' }, now, { requests: [row('one', now)] });
        expect(html).toMatch(/class="ov-header-controls">\s*<button[^>]*data-overview-drill="directory"/);
        expect(html).toMatch(/data-overview-drill="sessions"[^>]*data-req-from=/);
    });

    it('reuses an explicit empty snapshot and keeps setup optional across both hosts', () => {
        const gmSummary = { get modelBreakdown() { throw Error('unexpected second extraction'); } } as unknown as GMSummary;
        for (const surface of ['app-sidecar', 'ide'] as const) {
            const html = buildOverviewTabContent(null, [], null, 0, { state: 'empty' }, now, {
                requests: [row('one', now)], surface, gmSummary, activeOverviewTelemetry: null,
            });
            expect(html).toMatch(/id="ovRestoreSessionsBtn"[^>]*data-overview-drill="directory"/);
            expect(html).toContain('data-navigate-tab="sessions"');
            expect(html).toContain('data-overview-drill="sessions"');
            expect(html).toContain('data-overview-drill="requests"');
            expect(html).not.toContain('class="conclusion-bar');
            if (surface === 'app-sidecar') {
                expect(html).toMatch(/<details class="app-onboarding-banner"[^>]*>\s*<summary/);
                expect(html.indexOf('ova-activity')).toBeLessThan(html.indexOf('appOnboardingBanner'));
            } else { expect(html).not.toContain('appOnboardingBanner'); }
        }
    });
});

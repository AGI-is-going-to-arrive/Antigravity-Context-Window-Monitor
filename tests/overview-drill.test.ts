import { afterEach, describe, expect, it } from 'vitest';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { mountRequestsVirtualizer } from '../src/client/browser/requests-virtualizer';
import { buildChatHistoryTabContent } from '../src/webview-chat-history-tab';
import { buildOverviewActivity, summarizeOverviewActivity } from '../src/webview-overview-activity';
import { filterAndSortRequests, type RequestLedgerRow } from '../src/webview-requests-tab';
import { dayShift, defaultSessionFilters, selectSessions, type SessionsSource } from '../src/webview-sessions-data';
import { sessionsView } from '../src/webview-sessions-view';

const language = getLanguage();
afterEach(() => setLanguageInMemory(language));
const now = new Date(2026, 11, 12, 14, 12).getTime();
const first = dayShift(now, -6);
const key = (n: number) => 's:' + n.toString(16).padStart(24, '0');
function row(id: number, session: number, timestampMs: number | null): RequestLedgerRow {
    return {
        id: 'r:' + id.toString(16).padStart(24, '0'), timestampMs, model: 'M',
        sessionHandle: key(session), source: session === 0 ? 'ide' : 'history',
        uncachedInput: 100, outputTokens: 20, costUsdWithCache: session === 0 ? 0.2 : null,
    };
}
function project(requests: RequestLedgerRow[]) {
    const html = buildChatHistoryTabContent([], null, null, undefined, undefined, undefined, {
        requests, privacyMasked: true, anchorDate: '2026-12-12',
    });
    const source: SessionsSource = JSON.parse(html.match(/<template data-sx-source>(.*?)<\/template>/s)![1]);
    return { html, source };
}

describe('Overview drill-down', () => {
    it.each(['zh', 'en'] as const)('provides independent same-range controls and explicit row scope in %s', lang => {
        setLanguageInMemory(lang);
        const rows = [row(0, 0, first), row(1, 1, now)];
        const html = buildOverviewActivity(rows, now);
        const stats = html.split('class="ova-stats">')[1].split('class="ova-caption"')[0];
        const actions = Array.from(stats.matchAll(/<button ([^>]+)>(.*?)<\/button>/gs));
        expect(actions.map(m => m[1].match(/data-overview-drill="(\w+)"/)?.[1])).toEqual([
            'requests', 'requests', 'sessions', 'requests', 'requests',
        ]);
        for (const [, attrs, body] of actions) {
            expect(attrs).toContain(`data-req-from="${first}" data-req-to="${now}"`);
            expect(body).not.toContain('<button');
        }
        expect(actions[3][2]).toContain('1/2');
        expect(actions[3][2]).toContain(lang === 'zh' ? '1 次未计价' : '1 unpriced');
        expect(stats).not.toContain(key(0));
        expect(project(rows).html).toContain(lang === 'zh' ? '>全部请求 →</button>' : '>All requests →</button>');
    });

    it('matches the exact set of requests and sessions, even with a step-only session and a stale snapshot', () => {
        const rows = Array.from({ length: 117 }, (_, i) => row(i, i, i < 39 ? first : first - 1));
        rows.push(row(118, 1, now), row(119, 1, now + 1), row(120, 40, null));
        const { source } = project(rows);
        source.items.push({ ...source.items[0], key: key(200), calls: [], updated: now, steps: 6 });
        source.today = dayShift(now, 1);
        const { total, sessions } = summarizeOverviewActivity(rows, now);
        const overview = { from: total.from, to: total.to };
        const filters = { ...defaultSessionFilters(), overview };
        const scope = selectSessions(source, filters);
        const ledger = filterAndSortRequests(rows, { bucket: { fromMs: first, toMs: now } });
        expect(scope.results).toHaveLength(39);
        expect(sessions).toBe(scope.results.length);
        expect(new Set(scope.results.flatMap(s => s.calls.map(c => c.id)))).toEqual(new Set(ledger.map(r => r.id)));
        expect(scope.totals.requests).toBe(total.count);
        expect(scope.bins.reduce((n, b) => n + b.totals.requests, 0)).toBe(total.count);
        expect(selectSessions(source, { ...filters, bucket: scope.bins.at(-1)!.key }).totals.requests).toBe(1);
        expect(sessionsView(source).chips(filters)).toContain('id="sx-clear-overview"');
        expect(selectSessions(source, defaultSessionFilters()).results).toHaveLength(118);
    });

    it('keeps short-viewport trend visibility and its accessible state in sync', () => {
        const media = Object.assign(new EventTarget(), { matches: true });
        const stage = { hidden: false };
        const attrs = new Map([['aria-controls', 'reqChartStage'], ['aria-expanded', 'true']]);
        const toggle = { getAttribute: attrs.get.bind(attrs), setAttribute: attrs.set.bind(attrs) };
        const container = Object.assign(new EventTarget(), {
            clientWidth: 360,
            ownerDocument: {
                defaultView: { matchMedia: () => media },
                getElementById: (id: string) => id === 'reqChartStage' ? stage : null,
            },
            querySelector: (s: string) => s === '#reqTrendToggle' ? toggle : null,
            querySelectorAll: () => [],
        }) as unknown as HTMLElement;
        const ctrl = mountRequestsVirtualizer({ container, initialRows: [row(0, 0, now)] });
        expect([stage.hidden, attrs.get('aria-expanded')]).toEqual([true, 'false']);
        media.matches = false;
        media.dispatchEvent(new Event('change'));
        expect([stage.hidden, attrs.get('aria-expanded')]).toEqual([false, 'true']);
        ctrl.dispose();
        media.matches = true;
        media.dispatchEvent(new Event('change'));
        expect(stage.hidden).toBe(false);
    });
});

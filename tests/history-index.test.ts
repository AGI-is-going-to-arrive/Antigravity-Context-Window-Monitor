import { describe, expect, it } from 'vitest';
import { HistoryIndex, type HistoryFacet, type HistorySearchRow } from '../src/client/history-index';
import { HistoryArchive, localDay } from '../src/history-archive';
import { ledgerDedupKey } from '../src/gm/tracker';
import { buildChatHistoryTabContent } from '../src/webview-chat-history-tab';
import type { DailyStoreState } from '../src/daily-store';
import type { ActivityArchive } from '../src/activity-tracker';
import type { TrajectorySummary } from '../src/tracker';
import type { GMConversationData, GMCallEntry, GMSummary } from '../src/gm-tracker';

const a = '2026-12-01', b = '2026-12-02';
const trajectory = {
    cascadeId: 'session', summary: '会话', status: 'RUNNING', workspaceUris: [], requestedModel: 'Requested',
    lastModifiedTime: b + 'T23:40:00', createdTime: a + 'T11:00:00', stepCount: 18,
} as unknown as TrajectorySummary;
const call = (model: string, createdAt: string) => ({
    modelDisplay: model, model, executionId: 'execution_' + model, createdAt, credits: 1,
}) as GMCallEntry;
const conversation = (...calls: GMCallEntry[]) => ({ cascadeId: trajectory.cascadeId, calls }) as GMConversationData;
const store = (ids: string[]) => ({
    version: 1, records: { [a]: { date: a, cycles: [{ recordedCallIds: ids }] } },
}) as unknown as DailyStoreState;
function decodeFacets(html: string): HistoryFacet[] {
    const m = html.match(/data-history-facets="([^"]*)"/)!;
    return JSON.parse(m[1].replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'));
}

describe('history lookup', () => {
    it('does not match a different model used on a different day of the same session', () => {
        const idx = new HistoryIndex([
            { facets: [[a, 'X'], [b, 'Y'], [a, 'X']], flags: ['current'], text: 'test A' },
            { facets: [[a, 'Y'], [b, 'X']], flags: ['running'], text: 'test B' },
        ]);
        expect([...idx.find(a, 'Y', 'all', '')]).toEqual([1]);
        expect([...idx.find(b, 'Y', 'current', ' A ')]).toEqual([0]);
        expect([...idx.find(b, 'Y', 'running', '')]).toEqual([]);
        expect([...idx.find('', 'X', 'all', '')]).toEqual([0, 1]);
        expect([...idx.find(a, '', 'current', 'TEST')]).toEqual([0]);
    });

    it('agrees with a reference scan across 2,000 sessions and combined filters', () => {
        const rows: HistorySearchRow[] = Array.from({ length: 2000 }, (_, i) => ({
            facets: [[i % 4 ? a : b, i % 3 ? 'A' : 'B'], [b, i % 17 ? 'C' : 'A|Z']],
            flags: i % 5 ? ['current'] : ['running', 'recordable'],
            text: 'Project ' + (i % 8) + ' 项目',
        }));
        const idx = new HistoryIndex(rows);
        for (const day of ['', a, b]) {
            for (const model of ['', 'A', 'B', 'C', 'A|Z', 'none']) {
                for (const flag of ['all', 'current', 'running', 'recordable']) {
                    for (const text of ['', 'PROJECT 5', ' 项目 ']) {
                        const expected = rows.flatMap((row, i) =>
                            row.facets.some(([d, m]) => (!day || day === d) && (!model || model === m))
                            && (flag === 'all' || row.flags.includes(flag)) && row.text.toLowerCase().includes(text.trim().toLowerCase())
                                ? [i] : []);
                        expect([...idx.find(day, model, flag, text)]).toEqual(expected);
                    }
                }
            }
        }
    });

    it('combines live and archived calls, retains local-day boundaries and escapes the rendered labels', () => {
        const label = 'A&B <img> "value"';
        const live = { conversations: [conversation(call(label, a + 'T23:59:59'))] } as GMSummary;
        const html = buildChatHistoryTabContent([trajectory], null, live, {
            session: conversation(call(label, a + 'T11:15:00'), call('B', b + 'T00:01:00')),
        });
        expect(decodeFacets(html)).toEqual([[a, label], [b, 'B']]);
        expect(html).not.toContain('<img>');
        expect(html).toContain('A&amp;B &lt;img&gt; &quot;value&quot;');
        expect(html.indexOf('value="' + b + '"')).toBeLessThan(html.indexOf('value="' + a + '"'));
        expect(localDay(new Date(2026, 11, 1, 23, 59).toISOString())).toBe(a);
        expect(localDay('not a date')).toBe('');
    });

    it('uses the matching ledger ID for missing timestamps and never exposes unrelated or raw archive data', () => {
        const old = call('Older', '');
        const key = ledgerDedupKey('session', old);
        const archive = [{
            recentSteps: [
                { cascadeId: 'session', timestamp: b + 'T09:00:00', modelBasis: 'gm_exact', model: 'Archived', detail: 'secret-content' },
                { cascadeId: 'session', timestamp: a + 'T09:00:00', modelBasis: 'dominant', model: 'Guessed' },
                { cascadeId: 'other', timestamp: a + 'T09:00:00', modelBasis: 'gm_exact', model: 'Unrelated' },
            ],
        }] as unknown as ActivityArchive[];
        const state = store([key]);
        const history = new HistoryArchive().refresh(state, archive);
        const before = history.facets('session');
        expect(history.refresh(state, archive).facets('session')).toBe(before);
        const html = buildChatHistoryTabContent([trajectory], null, null, { session: conversation(old) },
            undefined, undefined, { historyArchive: history, privacyMasked: true });
        expect(html).not.toMatch(/execution_Older|secret-content|Unrelated|Guessed/);
        const index = new HistoryIndex([{ facets: decodeFacets(html), flags: [], text: '' }]);
        expect(index.find(a, 'Older', 'all', '').size).toBe(1);
        expect(index.find(b, 'Archived', 'all', '').size).toBe(1);
        expect(index.find(b, 'Older', 'all', '').size).toBe(0);
        expect(history.refresh(store([]), []).facets('session')).toBeUndefined();
        expect(history.day('session', old)).toBe('');
    });

    it('offers independent fallbacks without inventing a date-model combination', () => {
        for (const saved of [undefined, { session: conversation(call('UnknownTime', '')) }]) {
            const html = buildChatHistoryTabContent([trajectory], null, null, saved);
            const model = saved ? 'UnknownTime' : trajectory.requestedModel;
            const idx = new HistoryIndex([{ facets: decodeFacets(html), flags: [], text: '' }]);
            expect(idx.find(b, '', 'all', '').size).toBe(1);
            expect(idx.find('', model, 'all', '').size).toBe(1);
            expect(idx.find(b, model, 'all', '').size).toBe(0);
        }
    });

    it('only recovers legacy pre-step execution dates for unambiguous day/model pairs', () => {
        const step = { ...call('X', ''), stepIndices: [7] };
        const next = { ...step, stepIndices: [9] };
        const key = 'session|exec%3Aexecution_X';
        const state = store([key]);
        const history = new HistoryArchive();
        const pairs = (...calls: GMCallEntry[]) => decodeFacets(buildChatHistoryTabContent(
            [trajectory], null, null, { session: conversation(...calls) }, undefined, undefined,
            { historyArchive: history.refresh(state, []) },
        )).filter(([date, model]) => date && model);
        expect(pairs(step, next)).toEqual([[a, 'X']]);
        expect(pairs(step, { ...next, modelDisplay: 'Y' })).toEqual([]);
        expect(pairs(step, { ...next, createdAt: b + 'T01:00:00' })).toEqual([[b, 'X']]);
        state.records[b] = { date: b, cycles: store([key]).records[a].cycles };
        expect(pairs(step)).toEqual([]);
    });

    it('invalidates the index after late arrivals and rejects conflicting dates for one execution', () => {
        const old = call('Past', '');
        const key = ledgerDedupKey('session', old);
        const state = store(['session|exec%3Aother']);
        const archive = new HistoryArchive().refresh(state, []);
        expect(archive.day('session', old)).toBe('');
        state.records[a].cycles[0].recordedCallIds!.push(key.replace('session|', 'session:3|'));
        expect(archive.refresh(state, []).day('session', old)).toBe(a);
        state.records[b] = { date: b, cycles: store([key]).records[a].cycles };
        expect(archive.refresh(state, []).day('session', old)).toBe('');
    });
});

import { describe, expect, it } from 'vitest';
import { buildChatHistoryTabContent } from '../src/webview-chat-history-tab';
import {
    dayShift, defaultSessionFilters, selectSessions, sessionCallIndex, sessionHour,
    type SessionCall, type SessionItem, type SessionsSource,
} from '../src/webview-sessions-data';
import { sessionsView } from '../src/webview-sessions-view';

const date = new Date(2026,11,10,11).getTime();
const id = (n: number) => 'r:' + String(n).padStart(24,'0');
const call = (n: number, at: number | null, model = 'A'): SessionCall => ({
    id: id(n), at, model, source: 'app', tools:['edit'], input: n, output: 0, read: null, cost: 0,
});
const item: SessionItem = {
    key:'s:' + '1'.repeat(24), workspace:'w:' + '2'.repeat(24), project:'Studio', title:'Review',
    attributed:true, updated:date + 86400000, current:true, running:false, here:true, repo:false,
    saved:false, steps:18, model:'B',
    calls:[call(1,date),call(2,date + 1000),call(3,date + 2000,'B'),call(4,date + 86400000),call(5,null)],
};
const source: SessionsSource = { language:'zh', items:[item], today:dayShift(date,1) };
const filters = { ...defaultSessionFilters(), project:item.workspace, model:'A', span:2, hour:sessionHour(date), tool:'edit' };
const state = {metric:'tokens', top:'cost', histogram:'requests'} as const;

describe('B35 session scopes', () => {
    it('distinguishes a verified empty directory from pending or withheld history', () => {
        const render = (historyNotice?: string) => buildChatHistoryTabContent([],null,null,{},'',undefined,
            { requests:[], privacyMasked:true, historyNotice });
        expect(render()).toMatch(/No visible sessions|暂无可见会话/);
        const pending = render('Waiting for verification');
        expect(pending).toContain('Waiting for verification');
        expect(pending).not.toMatch(/No visible sessions|暂无可见会话|data-sx-source/);
    });

    it.each(['en','zh','both'] as const)('opens the latest timed match and retains full-session access in %s', language => {
        const view = sessionsView({...source,language});
        const { calls } = selectSessions(source,filters).results[0];
        const detail = view.detail(item,undefined,calls);
        expect(detail).toContain('data-request-id="' + id(2) + '"');
        expect(detail).toContain('data-sx-range="matches" aria-pressed="true"');
        expect(detail).toContain('data-sx-requests="' + item.key + '" data-sx-id="' + id(2) + '"');
        expect(detail).toContain('<dd>18</dd>');
        expect(detail).toContain('height:50%');
        expect(detail).not.toContain('data-sx-return');
        for (const n of [3,4,5]) { expect(detail).not.toContain(id(n)); }
        const full = view.detail(item,id(3),calls,true,true);
        expect(full).toContain('data-sx-range="all" aria-pressed="true"');
        expect(full).toContain('data-sx-return');
        expect(full).toContain('data-sx-back');
        expect(full).toContain('data-request-id="' + id(3) + '"');
        expect(full).toContain('height:20%');
        expect(full).toContain(id(5));
    });

    it('matches a model and a local day on the same request, even when the session spans both days', () => {
        const bucket = dayShift(date, 1) + '-' + dayShift(date, 2);
        const pick = (model: string) => selectSessions(source, { ...defaultSessionFilters(), bucket, model });
        expect(pick('B').results).toHaveLength(0);
        expect(pick('A').results.flatMap(row => row.calls.map(c => c.id))).toEqual([id(4)]);
    });

    it('does not infer recency from an untimed request or substitute another call for a stale id', () => {
        const view = sessionsView(source);
        expect(view.detail(item)).toContain('data-request-id="' + id(4) + '"');
        expect(sessionCallIndex([call(8,date - 1),...item.calls],id(2))).toBe(2);
        expect(sessionCallIndex(item.calls,id(99))).toBe(-1);
        expect(sessionCallIndex([])).toBe(-1);
        const untimed = {...item,calls:[call(7,null)]};
        expect(selectSessions({...source,items:[untimed]},defaultSessionFilters()).results[0].last).toBeNull();
        expect(view.detail(untimed)).toContain('时间未知');
        expect(view.detail(untimed,id(7))).toContain('<dd>0</dd>');
    });

    it('uses matching totals for independent charts and exposes one clear action per condition', () => {
        const view = sessionsView(source);
        const result = selectSessions(source,filters);
        const bucket = result.bins[0].key;
        const chips = view.chips({...filters,bucket});
        for (const k of ['bucket','span','hour','model','project','tool']) {
            expect(chips).toContain('id="sx-clear-' + k + '"');
        }
        const html = view.analytics(result,filters,state,true);
        expect(html).toContain('日期趋势 · 词元');
        expect(html).toContain('会话排行 · 估算费用');
        expect(html).toContain('有时间的请求 2 / 2');
        expect(html).toContain('data-sx-field="bucket"');
        expect(html).toContain('data-sx-field="hour"');
        expect(html).toContain('width:100%;background:var(--c1)');
        expect(html).not.toMatch(/Infinity|NaN/);
        expect(sessionsView({...source,technical:true}).analytics(result,filters,state,true)).toContain('P90');
    });
});

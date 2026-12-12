import { describe, expect, it } from 'vitest';
import type { DisplayIdentity } from '../src/core/display-identity';
import type { TrajectorySummary } from '../src/tracker';
import { buildChatHistoryTabContent, buildTurnTrajectoryDrawerHtml } from '../src/webview-chat-history-tab';
import type { RequestLedgerRow } from '../src/webview-requests-tab';
import { dayShift, defaultSessionFilters, matchesSessionRequest, selectSessions, sessionHour,
    type SessionsSource } from '../src/webview-sessions-data';
import { sessionsView } from '../src/webview-sessions-view';
import { getSessionsStyles } from '../src/webview-sessions-styles';

const today = new Date(2026,11,11,12).getTime();
const handle = (kind: string, n: number) => kind + ':' + n.toString(16).padStart(24,'0');
function identity(n: number, workspace: number): DisplayIdentity {
    return {
        sessionHandle: handle('s',n), sessionLabel: 'Review & QA </template>',
        workspaceHandle: handle('w',workspace), workspaceLabel: workspace ? 'Shared name' : '未归属',
    };
}
const a = identity(1,1);
const b = identity(2,2);
const unknown = identity(3,0);
const ids = new Map([['first',a],['second',b],['third',unknown]]);
function call(n: number, display: DisplayIdentity, fields: Partial<RequestLedgerRow> = {}): RequestLedgerRow {
    return {
        id: handle('r',n), display, sessionHandle: display.sessionHandle,
        sessionId: display.sessionHandle, sessionTitle: 'PRIVATE title', workspace: 'private/raw/path',
        timestampMs: today + n * 1000, model:'M2', uncachedInput:20, cacheReadTokens:40, cacheCreationTokens:10,
        cacheCreation5mTokens:6, outputTokens:30, thinkingTokens:10, costUsdWithCache:.01, ...fields,
    };
}
function render(requests: RequestLedgerRow[], useMap = true, historyNotice?: string) {
    const rows = [...ids].map(([cascadeId, d]) => ({
        cascadeId, summary:'PRIVATE summary', lastModifiedTime: new Date(today).toISOString(), stepCount: 19,
        workspaceUris: d === unknown ? [] : ['file:///private/raw/path/' + cascadeId],
        branchName:'PRIVATE branch', parentCascadeId: d === b ? 'first' : undefined,
    } as TrajectorySummary));
    const html = buildChatHistoryTabContent(rows, null, null, undefined, undefined, undefined, {
        requests, historyNotice, displayIdentities:useMap ? ids : undefined, privacyMasked:true,
        activeCascadeId:'second', anchorDate:'2026-12-11',
    });
    const packed = html.match(/<template data-sx-source>(.*?)<\/template>/s)?.[1];
    if (!packed) { throw new Error('Missing session data'); }
    const source = JSON.parse(packed) as SessionsSource;
    source.language = 'zh';
    return { source, html, view:sessionsView(source) };
}
const state = { metric:'tokens', top:'tokens', histogram:'requests' } as const;

describe('Sessions dashboard projection', () => {
    it('does not infer zero requests from an available index while history is withheld', () => {
        const notice = '正在核验历史…';
        const { source, html, view } = render([], true, notice);
        const selected = selectSessions(source, defaultSessionFilters());
        expect(html).toContain('data-sx-notice>' + notice);
        const summary = view.analytics(selected, defaultSessionFilters(), state, true);
        expect([...summary.matchAll(/<dd>(.*?)<\/dd>/g)].map(m => m[1])).toEqual(['3 / —', '—', '—', '—', '—', '—']);
        expect(summary).toContain('id="sx-charts"');
        expect(view.line(selected.results[0])).not.toContain('暂无请求');
        expect(view.detail(source.items[0])).toContain(notice);
        expect(view.count(3)).toBe('3 / —');
        const live = render([call(1,a)], true, '仅显示实时请求');
        expect(live.view.analytics(selectSessions(live.source, defaultSessionFilters()),
            defaultSessionFilters(), state, false)).toContain('<dt>请求</dt><dd>1 / —</dd>');
        const empty = render([]);
        expect(empty.view.analytics(selectSessions(empty.source, defaultSessionFilters()),
            defaultSessionFilters(), state, false)).toContain('<dt>请求</dt><dd>0</dd>');
    });
    it('keeps real IDs only in file action targets, including the active session and its hover text', () => {
        const names = ['Session #ACED01', 'Session #ACED02'];
        const raw = ['78cf42b1-7777-4db4-85ce-000000004001', '42bf19ce-6666-4ffa-9100-000000003002'];
        const trajectories = raw.map(cascadeId => ({ cascadeId, summary:'PRIVATE', stepCount:3 } as TrajectorySummary));
        const html = buildChatHistoryTabContent(trajectories, null, null, undefined, undefined, undefined, {
            requests: [], privacyMasked:true, activeCascadeId:raw[0],
            displayIdentities:new Map(raw.map((id,i) => [id, { ...identity(i+1,0), sessionLabel:names[i] }])),
        });
        const files = [...html.matchAll(/<details class="sx-manage">([\s\S]*?)<\/details>/g)];
        expect(files).toHaveLength(2);
        for (const [i,id] of raw.entries()) {
            const actions = files.find(m => m[1].includes(names[i]))![1];
            expect(actions).toContain('data-cascade-id="' + id + '"');
            expect(actions).toContain(' · ' + names[i] + '"');
            expect(actions).toContain('data-tip-meta="' + names[i] + '"');
        }
        expect(html.replace(/data-cascade-id="[^"]*"/g, '')).not.toMatch(/78cf42b1|42bf19ce|PRIVATE/i);
    });

    it.each(['zh','en'] as const)('keeps the compact summary behind a named chart toggle in %s', language => {
        const { source } = render([call(1,a)]);
        const f = defaultSessionFilters();
        const html = sessionsView({...source,language}).analytics(selectSessions(source,f),f,state,false);
        const toggle = html.match(/<button [^>]*data-sx-charts[^>]*>([^<]+)/)?.[1];
        expect(toggle).toContain(language === 'zh' ? '汇总与图表' : 'Summary & charts');
        expect(html).toContain('class="sx-summary"');
        expect(getSessionsStyles()).toMatch(/@media \(max-height:\d+px\)\s*\{\s*\.sx:not\(\[data-charts=true\]\) \.sx-summary\s*\{\s*display:none/);
    });

    it.each(['zh','en'] as const)('explains unknown costs without losing measured zeroes in %s', language => {
        const { source } = render([call(1,a,{source:'history',costUsdWithCache:null}),call(2,b,{costUsdWithCache:0})]);
        const view = sessionsView({...source,language});
        const filters = defaultSessionFilters();
        const result = selectSessions(source,filters);
        const unknownCost = language === 'zh' ? '未知' : 'Unknown';
        const unpriced = result.results.find(r => r.item.key === a.sessionHandle)!;
        expect(view.line(unpriced)).toContain(unknownCost);
        expect(view.detail(unpriced.item)).toContain(unknownCost);
        const html = view.analytics(result,filters,state,false);
        expect(html).toContain('$0.00+');
        expect(html).toContain(language === 'zh' ? '未计入' : 'excluded');
    });

    it('uses only the display projection, separates same-name projects and keeps management actions', () => {
        const { html, source } = render([call(1,a,{ toolNames:['PRIVATE tool'] }),call(2,b)]);
        expect(html).not.toMatch(/PRIVATE|private\/raw|Branch: main|512K/);
        expect(html).toContain('Review &amp; QA &lt;/template&gt;');
        expect(html).toContain('data-history-action="workspace"');
        expect(html).toContain('data-history-action="record"');
        expect(html).toContain('data-history-action="pb"');
        expect(source.items[1]).toMatchObject({ current:true, parent:a.sessionHandle });
        const selection = selectSessions(source,defaultSessionFilters());
        expect(selection.projects).toHaveLength(3);
        expect(selection.projectCount).toBe(2);
        expect(selection.totals).toMatchObject({ requests:2, tokens:200, input:140, output:60, cacheRead:80, cacheBase:140 });
        expect(selectSessions(source,{...defaultSessionFilters(),project:unknown.workspaceHandle}).projectCount).toBe(0);
    });

    it('matches request and session together, independent of names, source order and filters', () => {
        const one = call(1,a,{ contextTokensUsed:100, contextDeltaTokens:-12, compacted:true });
        const { source, view } = render([call(2,a),one,call(1,a),call(3,b)]);
        expect(matchesSessionRequest(one,a.sessionHandle,one.id)).toBe(true);
        expect(matchesSessionRequest(one,a.sessionHandle,handle('r',3))).toBe(false);
        expect(matchesSessionRequest(one,b.sessionHandle,one.id)).toBe(false);
        expect(matchesSessionRequest({...one,sessionHandle:b.sessionHandle},a.sessionHandle,one.id)).toBe(false);
        expect(matchesSessionRequest({...one,display:undefined,sessionHandle:'s:1'},'s:1')).toBe(false);
        expect(source.items[0].calls.map(c => c.id)).toEqual([one.id,handle('r',2)]);
        const html = view.detail(source.items[0],one.id);
        expect(html).toContain('请求时上下文');
        expect(html).toContain('−12');
        expect(html).toContain('压缩');
        expect(html).toContain('data-sx-id="' + one.id + '"');
        expect(html).not.toContain('main');
    });

    it('uses exact cascade matches when available and preserves ledger-only sessions without file actions', () => {
        const { source,html } = render([call(1,a,{sessionId:'first',display:undefined}),call(2,identity(5,3))],false);
        expect(source.items[0].calls).toHaveLength(1);
        expect(source.items).toHaveLength(4);
        expect(html).not.toContain('PRIVATE');
        expect(html.match(/data-history-action="record"/g)).toHaveLength(3);
    });

    it('counts a ledger-only project with a name identical to the unassigned label by host attribution', () => {
        const project = { ...identity(4,4), workspaceAttributed:true, workspaceLabel:unknown.workspaceLabel };
        const { source } = render([call(1,project),call(2,unknown)]);
        const all = selectSessions(source,defaultSessionFilters());
        expect(all.projects).toHaveLength(4);
        expect(all.projectCount).toBe(3);
        expect(selectSessions(source,{ ...defaultSessionFilters(), project:project.workspaceHandle }).projectCount).toBe(1);
    });

    it('intersects local days, project, model, tool, hour and search across lists and analytics', () => {
        const { source } = render([
            call(1,a,{toolNames:['read_file']}), call(2,a,{model:'M1'}), call(3,a,{toolNames:['read_file']}),
            call(4,b),call(5,a,{timestampMs:dayShift(today)-1}),call(6,a,{timestampMs:null}),
        ]);
        const f = {...defaultSessionFilters(), project:a.workspaceHandle, query:'QA shared', model:'M2',
            span:7, hour:sessionHour(today), tool:'read'};
        const selected = selectSessions(source,f);
        expect(selected.results.map(r => r.item.key)).toEqual([a.sessionHandle]);
        expect(selected.totals).toMatchObject({ requests:2,tokens:200,focus:null });
        expect(selected.bins).toHaveLength(7);
        expect(selected.bins[6]).toMatchObject({ sessions:1,totals:{requests:2,tokens:200} });
        expect(selected.models[0].totals.tokens).toBe(200);
        expect(selected.hours.reduce((a,b) => a+b)).toBe(2);
        expect(selected.tools.get('read')).toBe(2);
        expect(selectSessions(source,{...f,bucket:selected.bins[5].key}).results).toHaveLength(0);
        expect(selectSessions(source,{...f,query:'not-found'}).results).toHaveLength(0);
        expect(selectSessions(source,{...defaultSessionFilters(), span:1}).totals.requests).toBe(4);
    });

    it('keeps unknowns distinct from zero and prevents step counts from inflating empty sessions', () => {
        const { source,view } = render([]);
        const f = defaultSessionFilters();
        const result = selectSessions(source,f);
        expect(result.totals).toMatchObject({requests:0, cost:null, tokens:null, focus:null, cacheRead:null});
        const html = view.analytics(result,f,state,true);
        expect(html).toContain('暂无请求');
        expect(html).toContain('data-sx-metric="sessions" aria-pressed="true"');
        expect(html).not.toMatch(/\$0|0\/0|data-sx-open|NaN|Infinity/);
        expect(buildTurnTrajectoryDrawerHtml({id:'absent', title:'None', usedK:22},0))
            .not.toMatch(/main|data-turn-drawer|\$0/);
        expect(view.detail(source.items[0])).not.toMatch(/data-sx-requests|data-sx-request=/);
    });

    it('sorts nulls last, adds only measured intervals under five minutes and marks partial costs', () => {
        const { source, view } = render([
            call(1,a,{costUsdWithCache:null}),call(2,a),call(302,a),call(4,b,{costUsdWithCache:0}),
        ]);
        const result = selectSessions(source,{...defaultSessionFilters(),sort:'cost'});
        expect(result.results.map(r => r.totals.cost)).toEqual([.02,0,null]);
        expect(result.totals.focus).toBe(1000);
        expect(view.line(result.results[0])).toContain('$0.02+');
        expect(view.line(result.results[1])).toContain('$0.00');
    });

    it('uses the same B units, grouped counts and token-volume model color order as Requests', () => {
        const { source,view } = render(Array.from({length:3003},(_,i) => call(i+1,a,{
            model:i%3 ? 'Beta' : 'Alpha', uncachedInput:20000, cacheReadTokens:356000,
        })));
        const f = defaultSessionFilters();
        const result = selectSessions(source,f);
        const html = view.analytics(result,f,state,false);
        expect(html).toContain('1.13B');
        expect(html).toContain('1.07B');
        expect(html).toContain('3,003');
        expect(html).toMatch(/>Beta<\/span><i><b style="[^"]+var\(--c1\)/);
        expect(html).toMatch(/>Alpha<\/span><i><b style="[^"]+var\(--c2\)/);
    });
});

import { formatCurrencyAmount } from './core/currency';
import { estimateCoverage, formatCompactTokens } from './webview-requests-tab';
import { formatNumber, tBi, tBiHtml } from './i18n-core';
import { esc, formatFullDateMinute, formatFullDateTime } from './webview-helpers';
import { sessionCallIndex, stableSession, type SessionCall, type SessionFilters, type SessionItem, type SessionMetric, type SessionResult,
    type SessionSelection, type SessionsSource, type SessionTotals } from './webview-sessions-data';

export interface SessionsViewState {
    metric: SessionMetric;
    top: 'tokens' | 'cost' | 'focus';
    histogram: 'requests' | 'tools' | 'focus';
}

function tokens(value: number | null): string {
    return value === null ? '—' : (value < 0 ? '−' : '') + formatCompactTokens(Math.abs(value));
}

function time(ms: number | null) {
    return ms === null ? '—' : formatFullDateMinute(new Date(ms).toISOString());
}
function date(ms: number): string { return time(ms).slice(0, 10); }
function period(start: number, end: number): string {
    return date(start) + (date(end - 1) !== date(start) ? ' – ' + date(end - 1) : '');
}

export function sessionsView(source: SessionsSource) {
    const count = (value: number) => formatNumber(value, undefined, source.language);
    const known = (n: number) => source.historyNotice ? n ? count(n) + ' / —' : '—' : count(n);
    const tr = (en: string, zh: string, separator = ' / ') => tBi(en, zh, separator, source.language);
    // Only fixed control labels use the panel's compact bilingual markup.
    const compact = (text: string) => {
        const [en,zh] = text.split(' / ');
        return zh ? tBiHtml(en,zh,' / ','both') : text;
    };
    const money = (usd: number | null) => usd === null ? tr('Unknown', '未知') : formatCurrencyAmount(usd, source.currency);
    const price = (s: SessionTotals) => s.requests ? money(s.cost) + (s.priced && s.priced < s.requests ? '+' : '') : '—';
    const duration = (ms: number | null) => ms === null ? '—' : ms < 60000 ? +(ms / 1000).toFixed(1) + 's'
        : ms < 3600000 ? +(ms / 60000).toFixed(1) + 'm' : +(ms / 3600000).toFixed(1) + 'h';
    const missing = tr('Record unavailable. Check filters or refresh.', '记录已变化，请核对筛选或刷新。');
    const empty = () => '<div class="sx-empty">' + (source.historyNotice ? tr('No visible matches', '可见记录中暂无匹配') : tr('No matching sessions', '没有符合条件的会话'))
        + ' <button type="button" data-sx-reset>' + tr('Clear filters', '清除筛选') + '</button></div>';
    const labels = {
        tokens: source.technical ? 'Token' : tr('Tokens', '词元'), output: tr('Output', '输出'), requests: tr('Requests', '请求'), sessions: tr('Sessions', '会话'),
        cost: tr('Est. cost', '估算费用'), focus: tr('Active time', '活跃时长'),
    };
    const sorts: Record<string, string> = {
        recent: tr('Recent', '最近',' '), oldest: tr('Oldest first', '最早活跃'), title: tr('Title', '按标题'),
        tokens: labels.tokens + ' ↓', requests: labels.requests + ' ↓', cost: labels.cost + ' ↓', focus: labels.focus + ' ↓',
    };
    const scopes: Record<string, string> = {
        '': tr('Scope', '范围',' '), current: tr('Current Workspace', '当前工作区'), currentrepo: tr('Current Repo', '当前仓库'),
        running: tr('Running', '运行中'), recordable: tr('Backup Ready', '可备份'),
    };
    const tools: Record<string, string> = {
        read: tr('Read', '读取'), exec: tr('Execute', '执行'), edit: tr('Edit', '编辑'), grep: tr('Search', '搜索'),
        write: tr('Write', '写入'), glob: tr('Find files', '查找文件'), subagent: tr('Agents', '助手'), mcp: 'MCP', other: tr('Other', '其他'),
    };
    const span = (days: number) => days ? days === 1 ? tr('Today', '今天') : tr(days + ' days', days + ' 天') : tr('All', '全部');
    const weekday = (idx: number) => tr(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][Math.floor(idx / 24)],
        '周' + '一二三四五六日'[Math.floor(idx / 24)]);
    const hour = (idx: number) => weekday(idx) + ' ' + String(idx % 24).padStart(2, '0') + ':00';
    const projectNames = new Map<string, string>();
    const modelNames = new Set<string>();
    for (const i of source.items) {
        if (i.workspace) { projectNames.set(i.workspace, i.project); }
        if (i.calls.length) { i.calls.forEach(c => { if (c.model) { modelNames.add(c.model); } }); }
        else if (i.model) { modelNames.add(i.model); }
    }
    const select = (key: string, name: string, options: string[][]) =>
        '<select id="sx-' + key + '" data-sx-field="' + key + '" aria-label="' + esc(name) + '">'
        + options.map(([v, text]) => '<option value="' + esc(v) + '">' + esc(text) + '</option>').join('') + '</select>';
    const toggle = (key: string, value: string, text: string, active: boolean, disabled = false) =>
        '<button type="button" id="sx-' + key + '-' + value + '" data-sx-' + key + '="' + value + '" aria-pressed="'
        + active + '"' + (disabled ? ' disabled' : '') + '>' + (key === 'range' ? esc(text) : compact(text)) + '</button>';
    function controls() {
        return '<div class="sx-toolbar"><input type="search" id="historySearchInput" data-sx-field="query" autocomplete="off" spellcheck="false" aria-label="'
            + tr('Search sessions', '搜索会话') + '" placeholder="' + tr('Title, project, model', '标题、项目、模型') + '">'
            + '<div class="sx-range sx-switch">' + [1,7,30,90,0].map(d => toggle('span', String(d), span(d), !d)).join('') + '</div>'
            + select('project', tr('Project', '项目'), [['',tr('Project','项目',' ')], ...projectNames])
            + select('model', tr('Model','模型'), [['',tr('Model','模型',' ')], ...Array.from(modelNames).sort().map(m => [m,m])])
            + select('scope', tr('Session filter','会话筛选'), Object.entries(scopes)) + '</div>'
            + '<div data-sx-chips class="sx-chips"></div><div role="status" data-sx-error></div>';
    }
    function listControls() {
        return '<div class="sx-list-tools"><h3>' + compact(labels.sessions) + ' <span data-sx-count aria-live="polite">' + known(source.items.length)
            + '</span></h3><div class="sx-switch">' + toggle('layout','list',tr('List','列表'),true)
            + toggle('layout','project',tr('Projects','项目'),false)
            + (source.items.some(s => s.parent) ? toggle('layout','tree',tr('Tree','会话树'),false) : '') + '</div>'
            + select('sort', tr('Sort sessions','会话排序'),Object.entries(sorts)) + '</div>';
    }
    function chips(f: SessionFilters) {
        const [start,end] = f.bucket.split('-').map(Number);
        const labelsByKey: Record<keyof SessionFilters,string> = {
            overview: f.overview ? tr('Overview', '概览') + ' · ' + time(f.overview.from) + ' – ' + time(f.overview.to) : '',
            span: f.span ? span(f.span) : '', query: f.query, model: f.model && tr('Model','模型') + ' · ' + f.model,
            project: f.project ? tr('Project','项目') + ' · ' + (projectNames.get(f.project) || tr('Missing project','项目已失效')) : '',
            scope: f.scope && scopes[f.scope], sort: f.sort === 'recent' ? '' : sorts[f.sort],
            bucket: f.bucket ? period(start,end) : '',
            tool: f.tool && tools[f.tool], hour: f.hour && hour(Number(f.hour)),
        };
        const parts = Object.entries(labelsByKey).filter(([,value]) => value).map(([key, value]) =>
            '<button type="button" id="sx-clear-' + key + '" data-sx-pick="' + key + '" aria-label="'
                + tr('Remove', '移除') + ' ' + esc(value) + '"><span>' + esc(value) + '</span> ×</button>');
        if (parts.length > 1) { parts.push('<button type="button" data-sx-reset>' + tr('Reset all','全部重置') + '</button>'); }
        return parts.join('');
    }

    function line({item, totals: s, last, calls}: SessionResult) {
        const models = [...new Set(calls.map(c => c.model).filter(Boolean))];
        const model = models.length ? (calls[sessionCallIndex(calls)]?.model || models[0]) + (models.length > 1 ? ' +' + (models.length - 1) : '') : !calls.length && item.model;
        const meta = [item.project, model, last === null ? tr('Time unknown','时间未知') : time(last)].filter(Boolean);
        return '<span class="sx-title"><strong>' + esc(item.title) + '</strong>'
            + (item.current ? '<b>' + compact(tr('Current','当前')) + '</b>' : '')
            + (item.running ? '<b>' + compact(tr('Running','运行中')) + '</b>' : '')
            + '<small>' + esc(meta.join(' · ')) + '</small></span>'
            + '<span class="sx-amount">' + (s.requests ? tokens(s.tokens) + ' ' + compact(labels.tokens) : source.historyNotice ? '—' : compact(tr('No requests','暂无请求')))
            + '<small>' + (s.requests ? count(s.requests) + ' ' + compact(labels.requests) + ' · ' + esc(price(s)) : item.steps !== undefined
                ? compact(tr(count(item.steps) + ' steps', count(item.steps) + ' 步')) : '') + '</small></span>';
    }

    function detail(item: SessionItem, id?: string, matched?: SessionCall[], all = !matched, canReturn = false) {
        const calls = all || !matched ? item.calls : matched;
        const index = sessionCallIndex(calls,id);
        const call = calls[index];
        const cell = (name: string, value: string) => '<div><dt>' + esc(name) + '</dt><dd>' + esc(value) + '</dd></div>';
        const back = (canReturn ? '<button type="button" id="sx-return" data-sx-return>← '
            + tr('Back to original request','返回原请求') + '</button>' : '')
            + '<button type="button" id="sx-back" data-sx-back>← ' + tr('Back to sessions','返回会话列表') + '</button>';
        const jump = (requestId?: string) => stableSession(item.key) && item.calls.length
            ? '<button type="button" id="sx-' + (requestId ? 'locate' : 'requests') + '" data-sx-requests="' + item.key + '" data-sx-id="' + esc(requestId || '') + '">'
                + (requestId ? tr('Locate in Requests','定位此请求') : tr('All requests','全部请求')) + ' →</button>' : '';
        const full = tr('Whole session','全会话');
        const range = matched && item.calls.length ? '<div class="sx-switch">'
            + toggle('range','matches',tr('Matching','当前匹配') + ' ' + count(matched.length),!all)
            + toggle('range','all',full + ' ' + count(item.calls.length),all) + '</div>' : '';
        const max = calls.reduce((m,c) => Math.max(m,(c.input ?? 0) + (c.output ?? 0)), 1);
        const start = Math.max(0, Math.min(calls.length - 36,index - 18));
        const bar = (i: number) => {
            const c = calls[i];
            const amount = (c.input ?? 0) + (c.output ?? 0);
            const label = labels.requests + ' ' + (i + 1) + ' · ' + time(c.at) + ' · ' + c.model + ' · '
                + (c.input === null && c.output === null ? '—' : tokens(amount) + ' ' + labels.tokens);
            return '<button type="button" aria-label="' + esc(label) + '" aria-pressed="' + (i === index)
                + '" data-sx-request="' + esc(c.id || '') + '" id="sx-call-' + (c.id ? esc(c.id.slice(2)) : i) + '"' + (c.id ? '' : ' disabled') + '>'
                + '<i style="height:' + amount / max * 100 + '%"></i></button>';
        };
        const hop = (offset: number) => {
            const target = calls[index + offset];
            return '<button type="button" id="sx-hop-' + (offset < 0 ? 'prev' : 'next') + '" data-sx-request="' + esc(target?.id || '')
                + '"' + (target?.id ? '' : ' disabled') + '>' + (offset < 0 ? tr('Previous','上一个') : tr('Next','下一个')) + '</button>';
        };
        const facts = (item.steps !== undefined ? cell(tr('Steps','步骤'), count(item.steps)) : '')
            + cell(tr('Updated','最近更新'),time(item.updated))
            + (item.used !== undefined && item.limit ? cell(tr('Current context','当前上下文'), (item.estimated ? '≈' : '')
                + tokens(item.used) + ' / ' + tokens(item.limit) + ' · ' + (item.used / item.limit * 100).toFixed(1) + '%') : '');
        const status = call?.status === 'failed' ? tr('Failed','失败') : call?.status === 'retried'
            ? tr('Succeeded after retry','重试后成功') : call?.status === 'ok' ? tr('Succeeded','成功') : tr('Status unknown','结果未知');
        const origin = call?.source === 'history' ? tr('Local history','本机历史') : call?.source?.toUpperCase();
        return '<section class="sx-detail" data-turn-drawer="true" data-session-handle="' + esc(item.key)
            + '" data-request-id="' + esc(call?.id ?? '') + '"><div class="sx-head">' + back + '</div>' + range
            + (call ? '<h4>' + (range ? '' : full + ' · ') + tr('Tokens per request','每次请求的' + labels.tokens) + (calls.length > 36
                ? ' · ' + (start + 1) + '–' + (start + 36) + ' / ' + count(calls.length) : '') + '</h4><div class="sx-timeline">'
                + calls.slice(start,start + 36).map((_,i) => bar(i + start)).join('') + '</div>'
                + '<div class="sx-head">' + hop(-1) + '<strong aria-live="polite">' + labels.requests + ' ' + (index + 1) + ' / ' + calls.length
                + '</strong>' + hop(1) + '</div><h4>' + esc(call.model) + ' · <span data-sx-status="' + esc(call.status ?? '') + '">' + status + '</span></h4>'
                + '<p>' + esc([origin, call.at ? formatFullDateTime(new Date(call.at).toISOString()) : tr('Time unknown','时间未知'),
                    call.compacted ? tr('Compaction','压缩') : '', call.rewound ? tr('Rewind','回退') : ''].filter(Boolean).join(' · ')) + '</p>'
                + '<dl>' + cell(tr('Input incl. cache','输入（含缓存）'), tokens(call.input))
                + cell(labels.output,tokens(call.output)) + cell(tr('Cache read','缓存读取'),tokens(call.read)) + cell(labels.cost,money(call.cost))
                + (call.context !== undefined ? cell(tr('Context at request (estimated)','请求时上下文（估算）'), '≈' + tokens(call.context)) : '')
                + (call.delta !== undefined ? cell(tr('Context change (estimated)','上下文变化（估算）'), '≈' + (call.delta > 0 ? '+' : '') + tokens(call.delta)) : '')
                + (call.ttft ? cell(tr('First token','首字'),call.ttft.toFixed(2) + 's') : '')
                + (call.stream ? cell(tr('Streaming','流式时长'),call.stream.toFixed(2) + 's') : '')
                + (call.tools?.length ? cell(tr('Tool types','工具类别'), [...new Set(call.tools)].map(t => tools[t]).join(' · ')) : '')
                + '</dl>' + (stableSession(item.key) ? '<p>' + tr('Opens all dates for this session in Requests.', '将在请求页查看此会话全部日期。')
                    + '</p><div class="sx-head">' + jump() + (call.id ? jump(call.id) : '') + '</div>' : '')
                : '<p>' + (source.historyNotice ? esc(source.historyNotice) : tr('No recorded requests','此会话没有已记录的请求')) + '</p>')
            + '<div data-sx-error role="status"></div><h4>' + full + '</h4><dl>' + facts + '</dl>'
            + '</section>';
    }
    function analytics(v: SessionSelection, f: SessionFilters, state: SessionsViewState, expanded: boolean) {
        const s = v.totals;
        const unavailable = (m: SessionMetric) => m !== 'sessions' && (!s.requests || s[m] === null);
        const metric = unavailable(state.metric) ? (s.requests ? 'requests' : 'sessions') : state.metric;
        const unknown = source.historyNotice && !s.requests;
        const box = (label: string, value: string, note: string) => {
            const withheld = unknown && label !== labels.sessions;
            return '<div><dt>' + esc(label) + '</dt><dd>' + (withheld ? '—' : esc(value))
                + '</dd><small>' + (withheld ? '' : esc(note)) + '</small></div>';
        };
        const distribution = v.results.filter(r => r.calls.length).map(r => r.calls.length).sort((a,b) => a-b);
        const n = distribution.length;
        const median = (distribution[Math.floor((n-1)/2)] + distribution[Math.floor(n/2)]) / 2;
        const p90 = count(distribution[Math.ceil(n * .9)-1] ?? 0);
        const summary = '<dl class="sx-summary">'
            + box(labels.sessions, known(v.results.length),tr(count(v.projectCount) + ' projects',count(v.projectCount) + ' 个项目'))
            + box(labels.tokens,tokens(s.tokens),tr('In ','输入 ') + tokens(s.input) + ' · ' + tr('Out ','输出 ') + tokens(s.output))
            + box(labels.requests,known(s.requests), n ? tr('Across ' + count(n) + ' sessions · Median ',count(n) + ' 个会话 · 中位 ') + count(median) + ' · '
                + (source.technical ? 'P90 ' : tr('90% ≤ ','九成不超过 ')) + p90 : '—')
            + box(labels.cost,price(s),s.requests ? estimateCoverage(s.priced,s.requests,source.language) : tr('No requests','暂无请求'))
            + box(tr('Cache read','缓存读取'),tokens(s.cacheRead),s.cacheBase ? tr('Hit ','命中 ') + ((s.cacheRead ?? 0) * 100 / s.cacheBase).toFixed(1) + '%' : '—')
            + box(labels.focus,duration(s.focus),tr('Gaps < 5 min','相邻间隔 < 5 分钟')) + '</dl>';
        const [start,end] = f.bucket.split('-').map(Number);
        const scope = '<small>' + compact(f.bucket ? period(start,end) : f.overview ? tr('Overview','概览') : f.span ? span(f.span) : tr('All dates','全部时段')) + '</small>';
        const toggleSummary = '<button type="button" data-sx-charts id="sx-charts">'
            + compact(unknown ? tr('Summary','汇总') : tr('Summary & charts','汇总与图表')) + '</button>';
        const control = '<button type="button" id="sx-activity" data-sx-activity aria-expanded="' + expanded + '">'
            + compact(tr('Activity','活动分析')) + '</button>';
        const header = '<div class="sx-analysis-bar">' + scope + toggleSummary + (unknown ? '' : control) + '</div>' + summary;
        if (unknown) { return '<div class="sx-pending">' + header + '</div>'; }
        const metricButtons = (type: 'metric' | 'top', list: SessionMetric[]) => '<div class="sx-switch">'
            + list.map(m => toggle(type,m,labels[m],(type === 'metric' ? metric : state.top) === m, unavailable(m))).join('') + '</div>';
        const value = (b: SessionSelection['bins'][number]) => metric === 'sessions' ? b.sessions : b.totals[metric];
        const maximum = Math.max(0,...v.bins.map(b => value(b) ?? 0)) || 1;
        const display = (key: SessionMetric, num: number | null, totals: SessionTotals) =>
            key === 'cost' ? price(totals) : key === 'focus' ? duration(num)
                : key === 'requests' || key === 'sessions' ? count(num ?? 0) : tokens(num);
        const options = [['',tr('Filter dates','按日期筛选')]];
        if (f.bucket && !v.bins.some(b => b.key === f.bucket)) { options.push([f.bucket,period(start,end)]); }
        const timed = v.bins.reduce((sum,b) => sum + b.totals.requests,0);
        const chart = '<div class="sx-trend"><div class="sx-head"><h3>' + tr('Trend','日期趋势') + ' · '
            + labels[metric] + (metric === 'output' ? ' (' + labels.tokens + ')' : '') + '</h3>'
            + metricButtons('metric',['tokens','output','requests','sessions','cost','focus'])
            + '</div><small>' + (metric === 'sessions'
                ? tr('Sessions without requests use the last update.','无请求的会话按最后更新时间归档。')
                : tr('Timed requests','有时间的请求') + ' ' + count(timed) + ' / ' + count(s.requests))
            + '</small><div class="sx-bars">' + v.bins.map(b => {
                const num = value(b);
                const amount = f.bucket && (b.start >= end || b.end <= start) ? '' : display(metric,num,b.totals);
                const label = period(b.start,b.end) + (amount ? ' · ' + labels[metric] + ' ' + amount : '');
                options.push([b.key, label]);
                return '<button type="button" id="sx-day-' + b.key + '" data-sx-pick="bucket" data-value="' + b.key
                    + '" aria-pressed="' + (b.key === f.bucket) + '" aria-label="' + esc(label) + '">'
                    + '<span>' + esc(label) + '</span><i style="height:' + (num ?? 0) * 100 / maximum + '%">'
                    + (v.bins.length <= 7 && amount.length <= 6 ? '<b>' + esc(amount) + '</b>' : '') + '</i></button>';
            }).join('') + '</div><div class="sx-head"><small>' + date(v.bins[0].start)
            + '</small><small>' + date(v.bins[v.bins.length-1].end-1) + '</small></div>' + select('bucket',options[0][1],options) + '</div>';
        const rank = (type: 'project'|'model', title: string, rows: SessionSelection['projects']) =>
            '<div class="sx-rank"><h3>' + title + '<small>' + (s.tokens === null ? labels.sessions : labels.tokens) + '</small></h3>'
            + (rows.slice(0,5).map((r,i) => {
                const amount = s.tokens === null ? r.sessions : r.totals.tokens;
                const pct = amount ? 100 * amount / (s.tokens ?? v.results.length) : 0;
                const key = Array.from(r.key,c => c.codePointAt(0)).join('-');
                return '<button type="button" data-sx-pick="' + type + '" id="sx-' + type + '-' + key + '" data-value="' + esc(r.key)
                    + '" aria-pressed="' + (r.key === f[type]) + '"><span>' + esc(r.label)
                    + '</span><i><b style="width:' + pct + '%;background:var(--c' + (i + 1)
                    + ')"></b></i><strong>' + (s.tokens === null ? count(r.sessions) : tokens(amount)) + '</strong></button>';
            }).join('') || '<small>' + tr('No attribution','暂无归属数据') + '</small>') + '</div>';
        return header + '<div class="sx-charts">' + chart + rank('project',tr('Projects','项目排行'),v.projects)
            + rank('model',tr('Models','模型排行'),v.models) + '</div>'
            + (expanded ? activity(v,f,state,metricButtons('top',['tokens','cost','focus'])) : '');
    }

    function activity(v: SessionSelection, f: SessionFilters, state: SessionsViewState, buttons: string) {
        const peak = Math.max(...v.hours);
        const heat = '<div><h3>' + tr('Requests by local hour','本地时段请求') + '</h3>' + (peak
            ? '<div class="sx-heat">' + v.hours.map((count,i) =>
                (i % 24 ? '' : '<small>' + weekday(i) + '</small>') + '<button type="button" data-sx-pick="hour" id="sx-hour-'
                + i + '" data-value="' + i + '" aria-pressed="' + (f.hour === String(i)) + '" aria-label="' + hour(i) + ' · '
                + count + '" style="--sx-weight:' + count / peak * 100 + '%"' + (!count ? ' disabled' : '') + '></button>').join('')
                + '</div><small>00 ─ 23 · ' + tr('Peak ','最忙 ') + hour(v.hours.indexOf(peak)) + ' · ' + peak + '</small>'
                + select('hour',tr('Local hour','本地时段'),[['',tr('Filter hours','按时段筛选')],
                    ...v.hours.flatMap((n,i) => n ? [[String(i),hour(i) + ' · ' + count(n)]] : [])])
            : '<small>' + tr('No timed requests','暂无带时间的请求') + '</small>') + '</div>';
        const top = v.results.filter(r => r.totals[state.top] !== null)
            .sort((a,b) => (b.totals[state.top] ?? 0) - (a.totals[state.top] ?? 0)).slice(0,5);
        const leaders = '<div class="sx-rank"><div class="sx-head"><h3>' + tr('Top sessions','会话排行') + ' · ' + labels[state.top] + '</h3>' + buttons
            + '</div>' + (top.map(({item,totals}) => '<button type="button" data-sx-open="' + esc(item.key) + '" id="sx-top-'
                + esc(item.key.replace(':','-')) + '"><span>' + esc(item.title) + '</span><strong>'
                + esc(state.top === 'cost' ? price(totals) : state.top === 'focus' ? duration(totals.focus) : tokens(totals.tokens))
                + '</strong></button>').join('') || '<small>' + tr('No measured sessions','暂无可排行的会话') + '</small>') + '</div>';
        const hist = state.histogram;
        const samples = v.results.map(r => hist === 'focus' ? r.totals.focus === null ? null : r.totals.focus / 60000
            : hist === 'requests' ? r.calls.length || null : r.calls.reduce((n,c) => n + (c.tools?.length ?? 0),0) || null)
            .filter((n): n is number => n !== null);
        const shape = '<div><h3>' + tr('Distribution','会话分布') + ' · ' + count(samples.length) + ' ' + labels.sessions + '</h3><div class="sx-switch">'
            + ['requests','focus','tools'].map(k => toggle('histogram',k,k === 'tools' ? tr('Tools','工具记录') :
                k === 'focus' ? tr('Minutes','活跃分钟') : labels.requests,k === hist,
                k === 'focus' && v.totals.focus === null || k === 'tools' && !v.tools.size)).join('') + '</div>'
            + (samples.length ? [0,5,10,30,60].map((lo,i,limits) => {
                const hi = limits[i+1] ?? Infinity;
                const count = samples.filter(n => n >= lo && n < hi).length;
                return '<div class="sx-bin"><span>' + lo + (hi === Infinity ? '+' : ' – &lt;' + hi) + '</span><i><b style="width:'
                    + 100 * count / samples.length + '%"></b></i>' + count + '</div>';
            }).join('') : '—') + '</div>';
        const mix = '<div class="sx-rank"><h3>' + tr('Tool records by type','按类别统计工具记录次数') + '</h3>'
            + ([...v.tools].sort((a,b) => b[1] - a[1]).map(([key,count]) => '<button type="button" data-sx-pick="tool" id="sx-tool-'
                + esc(key) + '" data-value="' + esc(key) + '" aria-pressed="' + (f.tool === key) + '"><span>' + esc(tools[key])
                + '</span><strong>' + count + '</strong></button>').join('') || '<small>' + tr('No tool data','暂无工具记录') + '</small>') + '</div>';
        return '<div class="sx-analysis" data-sessions-activity="true">' + heat + leaders + shape + mix + '<small>'
            + tr('Active time sums gaps under five minutes between consecutive matching requests per session, excluding known orchestration. Costs cover priced requests only.',
                '活跃时长只累计同一会话内连续匹配且不足 5 分钟的请求间隔，排除已识别的调度请求。费用仅含已计价请求。')
            + '</small></div>';
    }
    return { count: known, controls, listControls, line, detail, chips, analytics, missing, empty };
}

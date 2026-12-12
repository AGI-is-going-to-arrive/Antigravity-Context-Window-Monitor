// Shared by the host projection and the DOM controller. No paths, cascade IDs,
// prompts or free-form tool arguments cross the sessions data boundary.
import type { CurrencyInput } from './core/currency';
import type { Language } from './i18n-core';
import {
    isRequestCacheEligible, normalizeRequestTokens, resolveRequestRowCost, type RequestLedgerRow,
} from './webview-requests-tab';

export interface SessionCall {
    id?: string;
    source?: RequestLedgerRow['source'];
    at: number | null;
    model: string;
    input: number | null;
    output: number | null;
    read: number | null;
    cost: number | null;
    context?: number;
    delta?: number;
    status?: RequestLedgerRow['status'];
    compacted?: boolean;
    rewound?: boolean;
    orchestrator?: boolean;
    tools?: string[];
    ttft?: number;
    stream?: number;
}

export interface SessionItem {
    key: string;
    title: string;
    project: string;
    workspace: string;
    attributed: boolean;
    parent?: string;
    updated: number | null;
    model: string;
    current: boolean;
    running: boolean;
    here: boolean;
    repo: boolean;
    saved: boolean;
    steps?: number;
    used?: number;
    limit?: number;
    estimated?: boolean;
    calls: SessionCall[];
}

export interface SessionsSource {
    items: SessionItem[];
    historyNotice?: string;
    language: Language;
    technical?: boolean;
    currency?: CurrencyInput;
    today: number;
}

export const stableSession = (key?: string): key is string => /^s:[a-f0-9]{24}$/.test(key ?? '');
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
export function validSessionTime(ms: number | null | undefined): number | null {
    return finite(ms) && ms >= Date.UTC(2000,0,1) && ms < 8.64e15 ? ms : null;
}

export function projectSessionCall(row: RequestLedgerRow, category: (tool: string) => string): SessionCall {
    const nt = normalizeRequestTokens(row);
    const named = row.toolNames?.filter(Boolean).map(category);
    return {
        id: /^r:[a-f0-9]{24}$/.test(row.id) ? row.id : undefined,
        source: row.source,
        at: validSessionTime(row.timestampMs) ?? validSessionTime(Date.parse(row.timestampIso ?? '')),
        model: row.model || '',
        input: nt.totalPrompt || (nt.hasAnyEvidence && finite(row.uncachedInput) ? 0 : null),
        output: nt.effectiveOut || (nt.hasAnyEvidence && finite(row.outputTokens) ? 0 : null),
        read: isRequestCacheEligible(row, nt) ? nt.cacheRead : null,
        cost: resolveRequestRowCost(row).costWithCacheUsd,
        context: finite(row.contextTokensUsed) && row.contextTokensUsed >= 0 ? row.contextTokensUsed : undefined,
        delta: finite(row.contextDeltaTokens) ? row.contextDeltaTokens : undefined,
        status: row.status,
        compacted: row.compacted || undefined,
        rewound: row.rewound || undefined,
        orchestrator: row.isOrchestrator || undefined,
        tools: named?.length ? named : row.toolCategory ? [category(row.toolCategory)] : undefined,
        ttft: finite(row.ttftSeconds) && row.ttftSeconds > 0 ? row.ttftSeconds : undefined,
        stream: finite(row.streamingSeconds) && row.streamingSeconds > 0 ? row.streamingSeconds : undefined,
    };
}

export type SessionMetric = 'tokens' | 'output' | 'requests' | 'sessions' | 'cost' | 'focus';
export interface SessionFilters {
    span: number;
    /** Inclusive request bounds from the overview snapshot, independent of the day selected on the chart. */
    overview: { from: number; to: number } | null;
    project: string;
    model: string;
    scope: string;
    query: string;
    sort: string;
    bucket: string;
    hour: string;
    tool: string;
}
export function defaultSessionFilters(): SessionFilters {
    return { span: 0, overview: null, project: '', model: '', scope: '', query: '', sort: 'recent', bucket: '', hour: '', tool: '' };
}

export interface SessionTotals {
    requests: number;
    tokens: number | null;
    output: number | null;
    input: number | null;
    cost: number | null;
    priced: number;
    cacheRead: number | null;
    cacheBase: number;
    focus: number | null;
}

export function emptyTotals(): SessionTotals {
    return { requests: 0, tokens: null, input: null, output: null, cost: null, priced: 0,
        cacheRead: null, cacheBase: 0, focus: null };
}

export function addSessionCall(sum: SessionTotals, call: SessionCall, gap?: number): void {
    sum.requests++;
    if (call.input !== null || call.output !== null) {
        sum.tokens = (sum.tokens ?? 0) + (call.input ?? 0) + (call.output ?? 0);
    }
    if (call.input !== null) { sum.input = (sum.input ?? 0) + call.input; }
    if (call.output !== null) { sum.output = (sum.output ?? 0) + call.output; }
    if (call.read !== null) {
        sum.cacheRead = (sum.cacheRead ?? 0) + call.read;
        sum.cacheBase += call.input ?? 0;
    }
    if (call.cost !== null) { sum.cost = (sum.cost ?? 0) + call.cost; sum.priced++; }
    if (gap !== undefined) { sum.focus = (sum.focus ?? 0) + gap; }
}

// Calendar arithmetic keeps local date cells correct across DST changes.
export function dayShift(ms: number, offset = 0): number {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime();
}
export function sessionHour(ms: number): string {
    const d = new Date(ms);
    return String(((d.getDay() + 6) % 7) * 24 + d.getHours());
}
export interface SessionResult {
    item: SessionItem;
    calls: SessionCall[];
    last: number | null;
    totals: SessionTotals;
}

// Untimed calls stay inspectable at the end, but cannot establish recency.
export function sessionCallIndex(calls: SessionCall[], id?: string): number {
    if (id) { return calls.findIndex(call => call.id === id); }
    for (let i = calls.length - 1; i >= 0; i--) {
        if (calls[i].at !== null) { return i; }
    }
    return calls.length - 1;
}
interface SessionRank {
    key: string;
    label: string;
    totals: SessionTotals;
    sessions: number;
}
export interface SessionBucket {
    key: string;
    start: number;
    end: number;
    totals: SessionTotals;
    sessions: number;
}

function dateBuckets(source: SessionsSource, { span, overview }: SessionFilters): SessionBucket[] {
    const last = overview ? dayShift(overview.to) : source.today;
    let first = last;
    if (overview) { first = dayShift(overview.from); }
    else if (span) { first = dayShift(last, 1 - span); }
    else {
        for (const item of source.items) {
            const earliest = item.calls[0]?.at ?? item.updated;
            if (earliest && earliest < first) { first = dayShift(earliest); }
        }
        first = Math.min(first, dayShift(last, -6));
    }
    const days = Math.round((last - first) / 86400000) + 1;
    const step = Math.max(1, Math.ceil(days / 31));
    const bins: SessionBucket[] = [];
    for (let i = 0; i < days; i += step) {
        const start = dayShift(first, i);
        const end = dayShift(first, Math.min(i + step, days));
        bins.push({ key: start + '-' + end, start, end, totals: emptyTotals(), sessions: 0 });
    }
    return bins;
}

function rank(map: Map<string, SessionRank>, key: string, label: string): SessionRank {
    let entry = map.get(key);
    if (!entry) {
        entry = { key, label, totals: emptyTotals(), sessions: 0 };
        map.set(key, entry);
    }
    return entry;
}

export function selectSessions(source: SessionsSource, filters: SessionFilters) {
    const results: SessionResult[] = [];
    const projects = new Map<string, SessionRank>();
    const models = new Map<string, SessionRank>();
    const attributed = new Set<string>();
    const tools = new Map<string, number>();
    const hours = new Array<number>(7 * 24).fill(0);
    const totals = emptyTotals();
    const bins = dateBuckets(source, filters);
    const { overview } = filters;
    const words = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const selected = filters.bucket.split('-').map(Number);
    const inTime = (at: number | null) =>
        (!overview || (at !== null && at >= overview.from && at <= overview.to))
        && (!filters.span || (at !== null && at >= bins[0].start && at < bins[bins.length - 1].end))
        && (!filters.bucket || (at !== null && at >= selected[0] && at < selected[1]))
        && (!filters.hour || (at !== null && sessionHour(at) === filters.hour));

    for (const item of source.items) {
        if (filters.project && item.workspace !== filters.project) { continue; }
        if (filters.scope === 'current' && !item.here || filters.scope === 'currentrepo' && !item.repo
            || filters.scope === 'running' && !item.running || filters.scope === 'recordable' && !item.saved) { continue; }
        const matches = (c: SessionCall) => inTime(c.at)
            && (!filters.model || filters.model === c.model) && (!filters.tool || c.tools?.includes(filters.tool));
        const calls = item.calls.filter(matches);
        if (item.calls.length || overview ? !calls.length : !inTime(item.updated) || !!filters.tool
            || (!!filters.model && filters.model !== item.model)) { continue; }
        if (words.length) {
            const corpus = [item.title, item.project, ...(calls.length ? calls.map(c => c.model) : [item.model])].join(' ').toLowerCase();
            if (words.some(word => !corpus.includes(word))) { continue; }
        }
        const sum = emptyTotals();
        const project = item.workspace ? rank(projects, item.workspace, item.project) : undefined;
        if (project) {
            project.sessions++;
            if (item.attributed) { attributed.add(item.workspace); }
        }
        const seen = new Set<string>();
        let bucketIndex = 0;
        let priorBucket: SessionBucket | undefined;
        function forDate(at: number | null): SessionBucket | undefined {
            if (at === null) { return; }
            while (bucketIndex < bins.length && bins[bucketIndex].end <= at) { bucketIndex++; }
            const bin = bins[bucketIndex];
            if (!bin || bin.start > at) { return; }
            if (priorBucket !== bin) { bin.sessions++; priorBucket = bin; }
            return bin;
        }
        if (!calls.length) {
            forDate(item.updated);
            if (item.model) { rank(models, item.model, item.model).sessions++; }
        }
        // Only adjacent timed requests from the same session contribute. A
        // filtered-out request breaks the interval, as does a five-minute pause.
        let previous: number | null = null;
        let last: number | null = null;
        let matched = 0;
        for (const call of item.calls) {
            if (calls[matched] !== call) { previous = null; continue; }
            matched++;
            let focus: number | undefined;
            if (!call.orchestrator && previous !== null && call.at !== null && call.at >= previous) {
                const gap = call.at - previous;
                focus = gap < 300000 ? gap : 0;
            }
            previous = call.orchestrator ? null : call.at;
            if (call.at !== null) {
                last = call.at;
                hours[Number(sessionHour(call.at))]++;
                const bin = forDate(call.at);
                if (bin) { addSessionCall(bin.totals, call, focus); }
            }
            addSessionCall(sum, call, focus);
            addSessionCall(totals, call, focus);
            if (project) { addSessionCall(project.totals, call, focus); }
            if (call.model) {
                const model = rank(models, call.model, call.model);
                if (!seen.has(call.model)) { model.sessions++; seen.add(call.model); }
                addSessionCall(model.totals, call, focus);
            }
            for (const name of call.tools ?? []) { tools.set(name, (tools.get(name) ?? 0) + 1); }
        }
        results.push({ item, calls, totals: sum, last: calls.length ? last : item.updated });
    }
    const recent = (a: SessionResult, b: SessionResult) => (b.last ?? 0) - (a.last ?? 0);
    results.sort((a, b) => {
        const key = filters.sort;
        if (key === 'title') { return a.item.title.localeCompare(b.item.title) || recent(a, b); }
        if (key === 'oldest') { return (a.last ?? Infinity) - (b.last ?? Infinity) || 0; }
        if (key === 'tokens' || key === 'cost' || key === 'requests' || key === 'focus') {
            return (b.totals[key] ?? -1) - (a.totals[key] ?? -1) || recent(a, b);
        }
        return recent(a, b);
    });
    // Requests and Overview assign model colors by token volume, then model name.
    const byVolume = (a: SessionRank, b: SessionRank) =>
        (totals.tokens === null ? b.sessions - a.sessions : (b.totals.tokens ?? -1) - (a.totals.tokens ?? -1))
        || a.label.localeCompare(b.label);
    return {
        results, totals, bins, hours, tools, projectCount: attributed.size,
        projects: [...projects.values()].sort(byVolume), models: [...models.values()].sort(byVolume),
    };
}
export type SessionSelection = ReturnType<typeof selectSessions>;

export function matchesSessionRequest(row: RequestLedgerRow, handle: string, id?: string): boolean {
    return stableSession(handle) && (!id || id === row.id)
        && (row.display?.sessionHandle ?? row.sessionHandle) === handle
        && (!row.sessionHandle || row.sessionHandle === handle);
}

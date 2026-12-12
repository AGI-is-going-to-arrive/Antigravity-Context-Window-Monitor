/** The browser receives only the counters needed to inspect one session. No call payloads. */
import { formatClockTime, formatNumber, tBi, type CopyRegister } from './i18n-core';
import { esc } from './webview-helpers';
import {
    computeRequestCacheSharePct, isRequestCacheEligible, normalizeRequestTokens, type RequestLedgerRow,
} from './webview-requests-tab';
import { matchesSessionRequest, stableSession } from './webview-sessions-data';

export interface ContextPoint {
    id: string;
    turn: number;
    time: number | null;
    used: number | null;
    delta: number | null;
    read: number | null;
    fresh: number | null;
    write: number | null;
    output: number | null;
    rate: number | null;
    compacted: boolean;
}

function count(n: number | null | undefined): number | null {
    return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null;
}

export function contextPoints(rows: readonly RequestLedgerRow[], handle: string): ContextPoint[] {
    if (!stableSession(handle)) { return []; }
    const points: ContextPoint[] = [];
    // turnIndex follows GM call order, including when timestamps are absent or tied.
    for (const row of rows) {
        if (!matchesSessionRequest(row, handle) || !/^r:[a-f0-9]{24}$/.test(row.id)) { continue; }
        const tokens = normalizeRequestTokens(row);
        const used = count(row.contextTokensUsed) || null; // GM uses zero when no estimate was reported.
        const compacted = row.compacted === true;
        if (!used && !tokens.hasAnyEvidence && !compacted) { continue; }
        const cache = isRequestCacheEligible(row, tokens);
        const time = row.timestampMs ?? Date.parse(row.timestampIso ?? '');
        const fresh = count(row.uncachedInput);
        points.push({
            id: row.id, turn: count(row.turnIndex) || points.length + 1,
            time: Number.isFinite(new Date(time).getTime()) ? time : null,
            used, delta: null, compacted,
            read: cache && count(row.cacheReadTokens) !== null ? tokens.cacheRead : null,
            fresh, write: cache && (tokens.totalWrite || count(row.cacheCreationTokens) === 0) ? tokens.totalWrite : null,
            output: count(row.outputTokens),
            rate: fresh !== null && count(row.cacheReadTokens) !== null ? computeRequestCacheSharePct(row, tokens) : null,
        });
    }
    points.sort((a, b) => a.turn - b.turn);
    let previous: number | null = null;
    for (const point of points) {
        if (point.used === null) { continue; }
        if (previous !== null) { point.delta = point.used - previous; }
        previous = point.used;
    }
    return points;
}

export function displayCount(n?: number | null): string {
    return n == null ? '—' : formatNumber(n);
}

function pointTime(point: ContextPoint): string {
    if (point.time === null) { return ''; }
    const date = new Date(point.time);
    return `${date.getMonth() + 1}/${date.getDate()} ${formatClockTime(date)}`;
}

function inputCounts(point: ContextPoint) {
    return `<span>${tBi('Reused input', '复用输入')} <b>${displayCount(point.read)}</b></span>
        <span>${tBi('New input', '新增输入')} <b>${displayCount(point.fresh)}</b></span>
        <span>${tBi('Cache write', '存入缓存')} <b>${displayCount(point.write)}</b></span>`;
}

export function recentCache(point?: ContextPoint, reg: CopyRegister = 'plain'): string {
    if (!point || [point.rate, point.read, point.fresh, point.write].every(n => n == null)) { return ''; }
    return `<div class="cx-counts">${tBi('Latest request', '最近请求')} #${point.turn}
        <span>${reg === 'technical' ? tBi('Cache hit rate', '缓存命中率') : tBi('Input reuse', '输入复用')} <b>${point.rate == null ? '—' : point.rate + '%'}</b></span>
        ${inputCounts(point)}</div>`;
}

export const CONTEXT_PAGE_SIZE = 36;

export function lastCompressionIndex(points: readonly ContextPoint[]): number {
    for (let i = points.length - 1; i >= 0; i--) {
        if (points[i].compacted) { return i; }
    }
    return -1;
}

/** Page the interactive targets, never average away individual peaks or compactions. */
export function renderHistory(points: readonly ContextPoint[], selectedId?: string): string {
    if (!points.length) {
        return `<p class="cx-note">${tBi('No per-request readings for this session. The current total cannot show past changes.', '暂无每次请求时的读数，无法从当前用量还原变化。')}</p>`;
    }
    const found = selectedId ? points.findIndex(p => p.id === selectedId) : -1;
    const index = found < 0 ? points.length - 1 : found;
    const point = points[index];
    const live = index === points.length - 1;
    const end = points.length - Math.floor((points.length - 1 - index) / CONTEXT_PAGE_SIZE) * CONTEXT_PAGE_SIZE;
    const start = Math.max(0, end - CONTEXT_PAGE_SIZE);
    const visible = points.slice(start, end);
    const peak = points.reduce((max, p) => Math.max(max, p.used ?? 0), 0);
    const latestCompression = lastCompressionIndex(points);
    const compact = tBi('Compression', '压缩');
    const usage = tBi('Est. context', '估算占用');
    const bars = visible.map((p, i) => {
        const label = [tBi(`Request ${p.turn}`, `第 ${p.turn} 个请求`), pointTime(p),
            usage + ' ' + displayCount(p.used), p.compacted ? compact : ''].filter(Boolean).join(' · ');
        const height = p.used && peak ? 100 * p.used / peak : 0;
        return `<button type="button" class="cx-point" data-ctx-point="${start + i}"
            aria-label="${esc(label)}" aria-pressed="${p === point}"
            tabindex="${p === point ? 0 : -1}"${p.compacted ? ' data-compressed="true"' : ''}>
            ${p.compacted ? '<span>◆</span>' : ''}${height ? `<i style="height:${height}%"></i>` : '<span>–</span>'}
        </button>`;
    }).join('');
    const nav = (action: string, label: string, disabled: boolean, text = label) =>
        `<button type="button" data-ctx-nav="${action}" aria-label="${esc(label)}"${disabled ? ' disabled' : ''}>${esc(text)}</button>`;
    const delta = point.delta === null ? '—' : (point.delta > 0 ? '+' : '') + formatNumber(point.delta);
    const prev = start > 0 ? nav('older', tBi('Previous group', '前一组'), false, '«') : '';
    const next = end < points.length ? nav('newer', tBi('Next group', '后一组'), false, '»') : '';
    const endpoint = (p: ContextPoint) => '#' + p.turn + ' ' + (p.time === null ? '' : formatClockTime(new Date(p.time)));
    return `<div class="cx-line"><h3 id="ctxHistoryHeading">${tBi('Estimated context by request', '每次请求时的占用估算')}</h3>
        <div class="cx-group">${latestCompression < 0 ? '' : nav('compression', tBi('Last compression', '最近压缩'), latestCompression === index)}
        ${prev}${nav('prev', tBi('Previous request', '上一个请求'), !index, '←')}
        ${nav('next', tBi('Next request', '下一个请求'), live, '→')}${next}
        ${nav('latest', tBi('Latest', '最新'), live)}</div></div>
        <div class="cx-bars" role="group" aria-label="${tBi('Choose a request', '选择请求')}">${bars}</div>
        <div class="cx-line cx-note"><span>${endpoint(visible[0])}</span>
        ${visible.some(p => p.compacted) ? `<span>◆ ${compact}</span>` : ''}
        <span>${peak ? tBi('Bar scale · session peak', '柱高按会话峰值') + ' ' + formatNumber(peak) : tBi('Context unavailable', '未上报占用')}</span>
        ${visible.length > 1 ? `<span>${endpoint(visible[visible.length - 1])}</span>` : ''}</div>
        <div class="cx-selection" aria-live="polite">
            <div class="cx-line"><b>${live ? tBi('Latest', '最新') : tBi('History', '历史')} #${point.turn} ${pointTime(point)} ${point.compacted ? '◆ ' + compact : ''}</b>
            <button type="button" id="ctxOpenRequest" data-ctx-request="${esc(point.id)}">${tBi('View request', '查看请求')} →</button></div>
            <div class="cx-counts">
            <span>${usage} <b>${displayCount(point.used)}</b></span>
            <span>${tBi('Change since last reading', '较上次读数变化')} <b>${delta}</b></span>
            ${live ? '' : inputCounts(point)}
            <span>${tBi('Output', '输出')} <b>${displayCount(point.output)}</b></span>
            </div>
            ${live ? '' : `<p class="cx-note">${tBi('Only request counts are historical. The breakdown shows the current snapshot.', '历史请求仅提供计数，构成显示的是当前用量。')}</p>`}
            <span id="ctxRequestStatus" role="status"></span>
        </div>`;
}

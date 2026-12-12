import { formatCurrencyAmount, type CurrencyInput } from './core/currency';
import { formatClockTime, formatNumber, tBi } from './i18n-core';
import { esc, richTipAttrs, tBiHtml } from './webview-helpers';
import {
    estimateCoverage, formatCompactTokens, isRequestCacheEligible, normalizeRequestTokens, recordedScope, requestStatus, resolveRequestRowCost, type RequestLedgerRow,
} from './webview-requests-tab';

interface Totals {
    count: number;
    tokens: number;
    cost: number;
    priced: number;
    unpriced: number;
}

interface Bucket extends Totals {
    from: number;
    to: number;
    models: Map<string, Totals>;
}

function totals(): Totals {
    return { count: 0, tokens: 0, cost: 0, priced: 0, unpriced: 0 };
}

function bucket(from: number, to: number): Bucket {
    return { from, to, models: new Map(), ...totals() };
}

function record(target: Bucket, model: string, tokens: number, price: ReturnType<typeof resolveRequestRowCost>): void {
    let group = target.models.get(model);
    if (!group) {
        group = totals();
        target.models.set(model, group);
    }
    for (const item of [target, group]) {
        item.count++;
        item.tokens += tokens;
        if (price.costWithCacheUsd !== null) {
            item.priced++;
            item.cost += price.costWithCacheUsd;
        } else if (price.reason === 'unpriced') {
            item.unpriced++;
        }
    }
}

function dayLabel(ms: number): string {
    const date = new Date(ms);
    return `${date.getMonth() + 1}/${date.getDate()}`;
}

/** Use local calendar days (including 23/25-hour days), not rolling UTC midnights.
 * Keep a small, bounded set of exact instants for a short burst of calls. */
export function summarizeOverviewActivity(rows: readonly RequestLedgerRow[], now: number) {
    const date = new Date(now);
    const midnight = (offset: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
    const days = Array.from({ length: 7 }, (_, i) => bucket(midnight(i - 6), Math.min(now, midnight(i - 5) - 1)));
    const total = bucket(days[0].from, now);
    const sessions = new Set<string>();
    const instants = new Map<number, Bucket>();
    const periods = new Map<number, Bucket>();
    let failed = 0, retried = 0, unknown = 0, measuredPrompt = 0, read = 0, input = 0, output = 0, missingTime = 0;
    for (const row of rows) {
        const ms = row.timestampMs ?? Date.parse(row.timestampIso || '');
        if (!Number.isFinite(ms)) { missingTime++; continue; }
        if (ms < total.from || ms > now) { continue; }
        const nt = normalizeRequestTokens(row);
        const cost = resolveRequestRowCost(row);
        const handle = row.display?.sessionHandle || row.sessionHandle || row.sessionId;
        if (handle) { sessions.add(handle); }
        const status = requestStatus(row);
        if (status === 'failed') { failed++; }
        if (status === 'retried') { retried++; }
        if (status === 'unknown') { unknown++; }
        if (isRequestCacheEligible(row, nt)) {
            measuredPrompt += nt.totalPrompt;
            read += nt.cacheRead;
        }
        input += nt.totalPrompt;
        output += nt.effectiveOut;
        const day = days.find(d => ms <= d.to)!;
        record(total, row.model, nt.wholeTokens, cost);
        record(day, row.model, nt.wholeTokens, cost);
        if (instants.size <= 7) {
            if (!instants.has(ms)) { instants.set(ms, bucket(ms, ms)); }
            record(instants.get(ms)!, row.model, nt.wholeTokens, cost);
        }
        // A single busy day can be zoomed to four-hour intervals without
        // sorting or retaining the underlying request rows.
        const start = day.from + Math.floor((ms - day.from) / 14_400_000) * 14_400_000;
        if (!periods.has(start)) { periods.set(start, bucket(start, Math.min(start + 14_400_000 - 1, day.to))); }
        record(periods.get(start)!, row.model, nt.wholeTokens, cost);
    }

    const activeDays = days.filter(d => d.count);
    if (activeDays.length === 1) {
        // The ranking and its drill-down cover exactly the day named in the heading.
        total.from = activeDays[0].from;
        total.to = activeDays[0].to;
    }
    const kind = activeDays.length !== 1 ? 'day' : instants.size <= 7 ? 'instant' : 'period';
    const buckets = kind === 'day' ? days
        : kind === 'instant' ? Array.from(instants.values()).sort((a, b) => a.from - b.from)
        : Array.from({ length: Math.ceil((activeDays[0].to - activeDays[0].from + 1) / 14_400_000) }, (_, i) => {
            const start = activeDays[0].from + i * 14_400_000;
            return periods.get(start) ?? bucket(start, Math.min(start + 14_400_000 - 1, activeDays[0].to));
        });
    const metric = total.tokens ? 'tokens' : 'count';
    const models = Array.from(total.models).sort((a, b) => b[1][metric] - a[1][metric] || a[0].localeCompare(b[0]));
    return { total, kind, buckets, models, metric, failed, retried, unknown, input, output, read, measuredPrompt, missingTime, sessions: sessions.size } as const;
}

type Activity = ReturnType<typeof summarizeOverviewActivity>;
// Match request chart order (descending token volume, then model name).
const series = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)'];

function drill(span: Bucket, tab: 'requests' | 'sessions' = 'requests'): string {
    return `data-overview-drill="${tab}" data-navigate-tab="${tab}" data-req-from="${span.from}" data-req-to="${span.to}"`;
}

function money(item: Totals, currency?: CurrencyInput): string {
    if (!item.priced) { return item.unpriced ? tBi('Unpriced', '待设单价') : '—'; }
    return formatCurrencyAmount(item.cost, currency) + (item.priced < item.count ? '+' : '');
}

function details(item: Totals, currency?: CurrencyInput): string {
    return `${item.tokens ? formatNumber(item.tokens) : '—'} ${tBi('tokens', '词元')} · ${tBi(item.count === 1 ? '1 request' : `${item.count} requests`, `${item.count} 次请求`)} · ${money(item, currency)} (${estimateCoverage(item.priced, item.count)})`;
}

function trend(a: Activity, currency?: CurrencyInput, byModel = false): string {
    const { buckets, models, kind } = a;
    const metric = byModel ? a.metric : 'count';
    const peak = Math.max(...buckets.map(b => b[metric]));
    const tokens = metric === 'tokens';
    const value = (amount: number) => tokens && !amount ? '—' : tokens || amount > 9999 ? formatCompactTokens(amount) : formatNumber(amount);
    const title = kind === 'day' ? tBiHtml('Daily', '按日') : kind === 'period'
        ? tBiHtml('Every 4 hours', '每 4 小时') : tBiHtml('By request time', '按请求时间');
    const label = (b: Bucket) => kind === 'day' ? dayLabel(b.from)
        : formatClockTime(new Date(b.from)).slice(0, kind === 'instant' ? 8 : 5);
    const peakIndex = buckets.findIndex(b => b[metric] === peak);
    const columns = buckets.map((b, idx) => {
        const tick = kind === 'instant' && buckets.length > 3 ? `#${idx + 1}` : label(b);
        if (!b.count) {
            return `<span class="ova-column is-empty"><span>—</span><span>${tick}</span></span>`;
        }
        const amount = b[metric];
        let other = amount;
        const segments = !byModel ? '' : models.slice(0, series.length).map(([name], i) => {
            const part = b.models.get(name)?.[metric] || 0;
            other -= part;
            return part ? `<i style="height:${100 * part / peak}%;background:${series[i]}"></i>` : '';
        }).join('');
        const stamp = kind === 'day' ? label(b) : `${dayLabel(b.from)} · ${label(b)}`
            + (kind === 'period' ? ' – ' + formatClockTime(new Date(b.to)) : '');
        const summary = details(b, currency);
        const tip = richTipAttrs({ key: `overview:${byModel ? 'model' : 'activity'}:${b.from}`, title: stamp, body: summary,
            meta: Array.from(b.models).sort((x, y) => y[1][metric] - x[1][metric]).slice(0, 3)
                .map(([name, m]) => `${name} · ${value(m[metric])}`).join('\n') });
        return `<button type="button" class="ova-column" ${drill(b)} aria-label="${esc(`${stamp} · ${summary}`)}"${tip}>
            <span class="ova-stack" aria-hidden="true">${segments}${other > 0 ? `<i style="height:${100 * other / peak}%;background:var(--ed-${byModel ? 'stripe' : 'bar'})"></i>` : ''}
            <span class="ova-value" style="bottom:${100 * amount / peak}%">${value(amount)}</span></span>
            <span>${tick}</span></button>`;
    }).join('');
    if (!byModel) {
        return `${kind === 'day' ? '' : `<small>${title}</small>`}<div class="ova-bars">${columns}</div>`;
    }
    return `<div class="ova-chart">
        <div class="ova-caption"><strong>${tokens ? tBiHtml('Tokens', '词元') : tBiHtml('Requests', '请求')} · ${title}</strong>
        ${buckets.length > 1 ? `<span>${tBiHtml('Peak', '峰值')} ${label(buckets[peakIndex])} · ${value(peak)}</span>` : ''}</div>
        <div class="ova-bars">${columns}</div>
    </div>`;
}

function leaderboard(a: Activity, currency?: CurrencyInput): string {
    const { total, metric, models } = a;
    const ranks = models.slice(0, series.length).map(([name, m], i) => {
        const pct = m[metric] * 100 / total[metric];
        const share = !pct ? '—' : pct < 1 ? '&lt;1%' : `${Math.round(pct)}%`;
        const tip = richTipAttrs({ key: `overview:model:${i}`, title: name, body: details(m, currency) });
        return `<button type="button" class="ova-rank" ${drill(total)} data-req-model="${esc(name)}"${tip}>
            <span class="ova-model"><i style="background:${series[i]}"></i><span>${esc(name)}</span></span>
            <span class="ova-track"><i style="width:${pct}%;background:${series[i]}"></i></span>
            <strong>${metric === 'tokens' ? m.tokens ? formatCompactTokens(m.tokens) : '—' : formatNumber(m.count)}</strong>
            <span>${share}</span><span>${esc(money(m, currency))}</span></button>`;
    }).join('');
    return `<div class="ova-ranking"><div class="ova-caption"><strong>${tBiHtml('Models', '模型')} · ${models.length}</strong>
        <span>${metric === 'tokens' ? tBiHtml('Tokens', '词元') : tBiHtml('Requests', '请求')} / ${tBiHtml('Share', '占比')} / ${tBiHtml('Est. cost', '预估费用')}</span></div>
        ${ranks}${models.length > series.length ? `<button type="button" class="ova-link" ${drill(total)}>${tBiHtml('See all models', '查看全部模型')} →</button>` : ''}</div>`;
}

export function buildOverviewActivity(rows: readonly RequestLedgerRow[], now: number, currency?: CurrencyInput, historyNotice?: string): string {
    const a = summarizeOverviewActivity(rows, now);
    const { total, input, output, read, measuredPrompt, sessions, failed } = a;
    const scope = historyNotice || recordedScope(rows);
    const note = scope ? `<small>${esc(scope)}</small>` : '';
    if (!total.count) {
        return `<section class="ova-activity is-empty"><h3>${tBiHtml('Last 7 days', '近 7 天')}</h3>
            ${note}
            <p>${rows.length ? tBiHtml('No dated requests in this period.', '这段时间没有带时间记录的请求。')
                : historyNotice ? '' : tBiHtml('Usage will appear after the first recorded model call.', '记录到首个模型请求后，这里会显示用量。')}</p>
            <button type="button" class="ova-link" data-navigate-tab="requests">${tBiHtml('View requests', '查看请求')} →</button></section>`;
    }
    const rate = measuredPrompt ? 100 * read / measuredPrompt : null;
    const hit = rate === null ? '—' : `${(read && read < measuredPrompt ? Math.max(0.1, Math.min(99.9, rate)) : rate).toFixed(1)}%`;
    const missing = total.count - total.priced;
    const costNote = !scope && total.unpriced === missing && missing
        ? tBiHtml(`${formatNumber(missing)} unpriced · excluded`, `${formatNumber(missing)} 次待设单价，未计入`)
        : estimateCoverage(total.priced, total.count);
    const tip = richTipAttrs({ key: 'overview:activity:tokens', title: `${total.tokens ? formatNumber(total.tokens) : '—'} ${tBi('tokens', '词元')}`,
        body: tBi('Input includes cache reads and writes. Output includes thinking.', '输入含缓存读写，输出含推理。') });
    const daily = a.kind === 'day';
    const range = dayLabel(total.from) + (daily ? ' – ' + dayLabel(total.to) : '');
    const result = (status: 'failed' | 'retried', count: number, label: string) => {
        const text = `${label} <b>${formatNumber(count)}</b>`;
        return count ? `<button type="button" class="ova-link ova-${status}" ${drill(total)} data-req-status="${status}">${text}</button>`
            : a.unknown < total.count ? `<span>${text}</span>` : '';
    };
    return `<section class="ova-activity" aria-labelledby="ova-heading">
        <div class="ova-heading"><h3 id="ova-heading">${daily ? tBiHtml('Last 7 days', '最近一周') : tBiHtml('Recorded activity', '当天记录')}</h3>
            <button type="button" class="ova-link" ${drill(total)}>${tBiHtml('View requests', '查看请求')} →</button></div>
        <div class="ova-line"><strong>${formatNumber(total.count)}</strong> ${tBiHtml(total.count === 1 ? 'request' : 'requests', '次请求')} <small>${range}</small></div>
        <div class="ova-results">${result('failed', failed, tBiHtml('Failed', '失败'))}
            ${result('retried', a.retried, tBiHtml('Succeeded after retry', '重试后成功'))}
            ${a.unknown ? `<span>${tBiHtml('Unknown outcome', '结果未知')} <b>${formatNumber(a.unknown)}</b></span>` : ''}</div>
        ${note}
        ${trend(a, currency)}
        ${a.missingTime ? `<small>${tBiHtml(`${a.missingTime} undated requests excluded`, `未计入 ${a.missingTime} 次无时间记录的请求`)}</small>` : ''}
        <details class="overview-details" id="ovUsage" data-state-key="ovUsage"><summary>${tBiHtml('Models, sessions and cost', '模型、会话与费用')}</summary>
        <div class="ova-stats">
            <button type="button" ${drill(total)}${tip}><span>${tBiHtml('Total tokens', '总词元')}</span>
                <strong>${total.tokens ? formatCompactTokens(total.tokens) : '—'}</strong>
                <small>${total.tokens ? tBiHtml(`In ${formatCompactTokens(input)} · Out ${formatCompactTokens(output)}`, `入 ${formatCompactTokens(input)} · 出 ${formatCompactTokens(output)}`) : tBiHtml('Not reported', '未上报')}</small></button>
            <div class="ova-count">
                <button type="button" ${drill(total)}><span>${tBiHtml('Requests', '请求次数')}</span><strong>${formatNumber(total.count)}</strong></button>
                ${sessions ? `<button type="button" class="ova-link" ${drill(total, 'sessions')}>${tBiHtml(sessions === 1 ? '1 session' : `${sessions} sessions`, `${sessions} 个会话`)} →</button>` : ''}
            </div>
            <button type="button" ${drill(total)}><span>${tBiHtml('Est. API cost', '按 API 单价估算')}</span><strong>${esc(money(total, currency))}</strong><small>${costNote}</small></button>
            <button type="button" ${drill(total)}><span>${tBiHtml('Cache hit rate', '缓存命中率')}</span><strong>${hit}</strong>
                <small>${measuredPrompt ? tBiHtml(`${formatCompactTokens(read)} read`, `读取 ${formatCompactTokens(read)}`) : tBiHtml('Not measured', '暂无计量')}</small></button>
        </div>
        ${trend(a, currency, true)}${leaderboard(a, currency)}</details>
    </section>`;
}

export function getOverviewActivityStyles(): string {
    return `
    body:has(#lockMainBtn) .monitor-overview .ov-lock-wrap:not(:focus-within) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .monitor-overview .ova-tools .overview-details { margin-block: 4px 0; }
    .monitor-overview .ova-tools .ctx-handoff-v2-trigger-row { margin: 0 0 var(--ed-gap-sm); }
    .ova-heading, .ova-results, .ova-line { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 14px; }
    .ova-heading { justify-content: space-between; }
    .ova-line { align-items: baseline; gap: 0 8px; margin: 12px 0 6px; font-size: 15px; font-weight: 600; }
    .ova-line strong { font: 700 clamp(30px, 3.2vw, 40px)/1.1 var(--ed-numbers); color: var(--ed-highlight); }
    .ova-line small { font-weight: 450; margin-inline-start: 6px; }
    .ova-results { margin: 2px 0 5px; color: var(--ed-ink-secondary); min-height: 26px; font-size: 13px; }
    .ova-results b { font-size: 1.15em; }
    .monitor-overview .ova-results .ova-failed { color: var(--ed-fail); }
    .monitor-overview .ova-results .ova-retried { color: var(--ed-retry); }
    .monitor-overview :where(.ova-link, .ova-stats button, .ova-column, .ova-rank) {
        min-width: 0; border: 0; border-radius: var(--ed-radius-xs); background: none; padding: 0;
        font: inherit; color: inherit; text-align: start; cursor: pointer; font-variant-numeric: tabular-nums;
    }
    .monitor-overview .ova-link { color: var(--ed-accent-text); min-height: 30px; font-size: 13px; font-weight: 600; }
    .monitor-overview :is(.ova-link, .ova-stats button, button.ova-column, .ova-rank):is(:hover, :focus-visible) { background: var(--ed-soft); }
    .monitor-overview .ova-activity.is-empty p { margin-block: var(--ed-gap-sm); color: var(--ed-ink-secondary); }
    .ova-activity { font-size: 12px; color: var(--ed-ink); }
    #ovUsage > summary {
        padding: 6px 12px; min-height: 34px; border-radius: var(--ed-radius-sm);
        color: var(--ed-accent-text); background: var(--ed-surface-well); font-size: 13px;
    }
    #ovUsage > summary::before { order: 1; margin-inline-start: auto; width: 8px; height: 8px; }
    #ovUsage[open] > summary, #ovUsage > summary:is(:hover, :focus-visible) { background: var(--ed-soft); }
    .ova-stats { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,118px),1fr)); padding-block: var(--ed-gap-sm); border-block: 1px solid var(--ed-border); }
    .monitor-overview .ova-stats button { display: flex; flex-direction: column; padding: 3px var(--ed-gap-sm); gap: 2px; line-height: 1.35; overflow-wrap: anywhere; }
    .ova-count button { width: 100%; }
    .monitor-overview .ova-count .ova-link { display: block; font-size: 12px; padding-block: 0; }
    .ova-activity :is(.ova-stats button > span, small, .ova-caption, .ova-column, .ova-rank) { color: var(--ed-ink-secondary); }
    .ova-stats button > strong { color: var(--ed-ink); font-size: clamp(17px, 1.8vw, 23px); letter-spacing: -.035em; line-height: 1.25; }
    .ova-activity small { font-size: 12px; }
    .ova-caption { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 2px var(--ed-gap-sm); margin: var(--ed-gap) 0 4px; font-size: 12px; }
    .ova-caption strong { color: var(--ed-ink); font-size: 12.5px; }
    .ova-bars { display: flex; gap: 2px; background: linear-gradient(var(--ed-border),var(--ed-border)) left bottom 23px / 100% 1px no-repeat; }
    .monitor-overview .ova-bars .ova-column { flex: 1 1 0; display: flex; flex-direction: column; justify-content: end; align-items: center; padding-top: 22px; text-align: center; font-size: 11px; color: var(--ed-ink-secondary); }
    .ova-column > span:last-child { line-height: 24px; }
    .ova-stack { display: flex; flex-direction: column-reverse; width: min(54%, 36px); height: clamp(80px, 16vh, 140px); position: relative; }
    .ova-chart .ova-stack { height: 76px; }
    .ova-activity > .ova-bars { margin-top: 10px; }
    .ova-activity > .ova-bars .ova-column { font-size: 12px; }
    .ova-activity > .ova-bars .ova-value { font-size: 13px; }
    .ova-stack i { flex-shrink: 0; }
    .ova-stack i:last-of-type { border-radius: 3px 3px 0 0; }
    .ova-value { position: absolute; left: 50%; transform: translateX(-50%); padding-bottom: 2px; font-weight: 600; color: var(--ed-ink); white-space: nowrap; }
    .ova-ranking { margin-top: var(--ed-gap-sm); border-top: 1px solid var(--ed-border); }
    .monitor-overview .ova-rank { width: 100%; display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(35px, 1fr) 5.8em 3em 6em; gap: var(--ed-gap-sm); align-items: center; text-align: end; min-height: var(--ed-control-height); padding-inline: 3px; }
    .ova-rank > strong { white-space: nowrap; text-align: end; }
    .ova-model { display: flex; align-items: center; gap: 6px; min-width: 0; text-align: start; font-weight: 550; }
    .ova-model span { white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
    .ova-model i { width: 8px; height: 8px; flex: none; border-radius: 2px; }
    .ova-track, .ova-track i { display: block; height: 5px; border-radius: 3px; background: var(--ed-track); }
    [data-a11y-pattern="true"] .ova-chart i { box-shadow: inset 0 -1px var(--ed-surface); }
    @media (forced-colors: active) {
        .ova-stack i, .ova-track i, .ova-model i, .overview-state-dot, .monitor-overview .overview-meter span { forced-color-adjust: none; background: CanvasText !important; }
    }
    .monitor-overview .ova-support .overview-telemetry-strip { grid-template-columns: repeat(3, minmax(0, 1fr)); border: none; padding: 0; background: none; }
    .monitor-overview #appOnboardingBanner { display: block; padding: var(--ed-gap-sm) 0; background: none; margin: var(--ed-gap) 0 0; border: 0; border-top: 1px solid var(--ed-border); border-radius: 0; }
    .monitor-overview #appOnboardingBanner summary { font-size: 12.5px; font-weight: 550; cursor: pointer; }
    .monitor-overview #appOnboardingBanner p { margin-block: var(--ed-gap-sm); }
    @media (max-width: 580px) {
        .monitor-overview .ova-stats, .monitor-overview .ova-support .overview-telemetry-strip { grid-template-columns: repeat(2,minmax(0,1fr)); gap: var(--ed-gap-sm) 0; }
        .ova-stack { height: clamp(48px, 8vh, 96px); }
        .ova-line { margin: 4px 0; }
        .ova-results { margin-block: 0; }
        .ova-activity > .ova-bars, .ova-activity .overview-details { margin-top: 3px; }
        .ova-activity > .ova-bars .ova-column { font-size: 11px; }
        .ova-activity > .ova-bars .ova-value { font-size: 12px; }
        .monitor-overview .ova-rank { grid-template-columns: minmax(0, 1fr) 5.4em 2.8em 5.3em; gap: 4px; padding: 4px 0; }
        .ova-rank .ova-track { grid-row: 2; grid-column: 1 / -1; height: 3px; }
        .ova-rank .ova-track i { height: 3px; }
        .ova-column .ova-value { font-size: 10px; letter-spacing: -.035em; }
        .ova-activity .ova-heading { gap: 0 4px; }
        .ova-stats button small { font-size: 11px; }
        .ova-rank > :is(strong, span:last-child) { font-size: 11px; }
    }
    `;
}

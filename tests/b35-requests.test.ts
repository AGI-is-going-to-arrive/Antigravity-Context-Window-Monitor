import { afterEach, expect, it } from 'vitest';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import {
    buildRequestPanels, buildRequestsChartSvg, buildRequestsTabContent, computeRequestWaterfall, filterAndSortRequests,
    renderRequestsVirtualRowsHtml, requestStatus, summarizeFilteredRequests, type RequestLedgerRow,
} from '../src/webview-requests-tab';

const language = getLanguage();
afterEach(() => setLanguageInMemory(language));
const now = new Date(2026, 10, 19, 12).getTime();
const row = (id: string, fields: Partial<RequestLedgerRow> = {}): RequestLedgerRow => ({
    id, model: 'Alpha', source: 'app', timestampMs: now, uncachedInput: 100, cacheReadTokens: 20, cacheTelemetryAvailable: true, outputTokens: 30,
    status: 'ok', costUsdWithCache: 0, ...fields,
});

it('keeps outcomes distinct from deduplicated conditions at the rounded 4000ms boundary', () => {
    setLanguageInMemory('zh');
    const rows = [
        row('a', { ttftSeconds: 4.00049 }), row('b', { ttftSeconds: 4.00051 }),
        row('c', { status: 'failed', retries: 2, ttftSeconds: 8, cacheReadTokens: 0 }),
        row('d', { retries: 1 }), row('e', { source: 'history', status: undefined, retries: 1 }),
        row('f', { source: 'history', status: undefined, cacheReadTokens: null, cacheTelemetryAvailable: false }),
        row('g', { compacted: true, cacheReadTokens: 0 }),
    ];
    expect(rows.map(requestStatus)).toEqual(['ok', 'ok', 'failed', 'retried', 'unknown', 'unknown', 'ok']);
    const summary = summarizeFilteredRequests(rows);
    expect(summary).toMatchObject({ failCount: 1, retryCount: 1, slowCount: 2, ttftCount: 3, unknownCount: 2, missCount: 2, anomalyCount: 5 });
    for (const [statusFilter, expected] of [
        ['failed', 'c'], ['retried', 'd'], ['ok', 'abg'], ['slow', 'bc'], ['retry', 'cde'],
        ['miss', 'cg'], ['compact', 'g'], ['anomaly', 'bcdeg'],
    ] as const) {
        expect(filterAndSortRequests(rows, { statusFilter }).map(r => r.id).join('')).toBe(expected);
    }
    const html = buildRequestsTabContent(rows);
    expect(html).not.toContain('异常');
    expect(html).toMatch(/id="reqFilterMore" hidden[\s\S]+data-req-f="anomaly"[^>]*>组合筛选 <b>5<\/b>[\s\S]+重复命中只计一次/);
    expect(html).toContain('首次输出等待超过 4 秒');
    expect(html).toContain('data-ttft="4.001s"');
    expect(html).toContain('2 次结果未上报');
    expect(html).toContain('data-req-chart-metric="requests"');
});

it.each(['en', 'zh'] as const)('keeps estimates, timing and calendar coverage independent in %s', lang => {
    setLanguageInMemory(lang);
    const rows = [row('a', { timestampMs: null, ttftSeconds: 0 }), row('b', { source: 'history', tariff: null })];
    const plain = buildRequestPanels(rows, rows, {});
    const technical = buildRequestPanels(rows, rows, { copyRegister: 'technical' });
    expect(plain.slotActivityKpis).toContain('>$0.00<');
    expect(plain.slotActivityKpis).toContain(lang === 'zh' ? '按 1 次估算，另 1 次缺少计价依据' : '1 priced · 1 unpriced');
    expect(plain.slotActivityKpis).toContain('>0.00s<');
    expect(technical.slotActivityKpis).toContain('>$0.00+<');
    expect(technical.slotActivityKpis).toContain('TTFT');
    expect(plain.reqChartScope).toContain(lang === 'zh' ? '1 次时间未知' : '1 undated');
    expect(plain.reqChartSvgHost).toContain('data-req-count="1"');
    const empty = buildRequestPanels(rows, [], { filter: { statusFilter: 'failed' } });
    expect([empty.reqChartSvgHost, empty.reqRankSlot, empty.reqChartLegend]).toEqual(['', '', '']);
    expect(empty.slotActivityKpis).not.toMatch(/No timings|缺少计时/);
});

it('keeps other intervals actionable, including an empty chosen day, and retains model colors after filtering', () => {
    const day = (offset: number) => new Date(2026, 10, 19 + offset).getTime();
    const all = [row('a', { timestampMs: day(-3) }), row('b', { model: 'Beta', outputTokens: 4 })];
    const filter = { nowMs: now, timeRange: '7d', bucket: { fromMs: day(-1), toMs: day(0) - 1, selected: true } } as const;
    const panels = buildRequestPanels(all, [], { filter, metric: 'requests' });
    expect(panels.reqChartSvgHost).toContain('fill="var(--ed-soft)"');
    expect(panels.reqChartSvgHost).toContain('fill="var(--ed-bar)"');
    const hits = panels.reqChartSvgHost.match(/<rect class="req-chart-hit"[^>]+>/g)!;
    expect(hits).toHaveLength(7);
    expect(hits.filter(hit => hit.includes('aria-pressed="true"'))).toEqual([hits[5]]);
    expect(hits[5]).toContain('data-req-count="0"');
    expect(hits[6]).toContain('data-req-count="1"');
    expect(panels.reqTimeRange).toContain('value="bucket" selected');
    const filtered = buildRequestPanels(all, [all[1]], { filter: { modelFilter: 'Beta' }, chartStyle: 'stack' });
    for (const block of [filtered.reqChartLegend, filtered.reqRankSlot, filtered.reqChartSvgHost]) {
        expect(block).toContain('var(--c2)');
    }
});

it('retains tiny segments and scales all five timing stages from actual durations', () => {
    const rows = [row('a', { outputTokens: 1_000_000 }), row('b', { model: 'Beta' })];
    const svg = buildRequestsChartSvg(rows, { metric: 'tokens', chartStyle: 'stack' });
    const heights = [...svg.matchAll(/data-req-bar-seg="1"[^>]+height="([^"]+)"/g)].map(match => Number(match[1]));
    expect(heights).toHaveLength(2);
    expect(heights[1] / heights[0]).toBeCloseTo(150 / 1_000_120, 10);
    const { stages } = computeRequestWaterfall(row('c', { idleSeconds: 1, ttftSeconds: 0.001, streamingSeconds: 9, toolGapSeconds: 0 }));
    expect(stages[1].barWidthPct / stages[0].barWidthPct).toBeCloseTo(0.001, 10);
    expect(stages.reduce((n, stage) => n + stage.barWidthPct, 0)).toBeCloseTo(100, 8);
    expect(stages[4].barWidthPct).toBe(0);
});

it('names same-second model buttons by time and list position without session metadata', () => {
    setLanguageInMemory('en');
    const calls = ['a', 'b'].map(id => row(id, { model: 'A&B', sessionTitle: 'private title', workspace: '/private/path' }));
    const { tbodyHtml } = renderRequestsVirtualRowsHtml(calls, { privacyMasked: true, viewportWidthPx: 320 });
    const names = [...tbodyHtml.matchAll(/aria-label="([^"]+)"/g)].map(m => m[1]);
    expect(names).toHaveLength(2);
    names.forEach((name, i) => {
        expect(name).toContain('A&amp;B · 2026-11-19 12:00:00');
        expect(name).toContain(`#${i + 1} · View request details`);
        expect(name).not.toMatch(/private|Session/);
    });
});

it.each(['zh', 'en', 'both'] as const)('keeps results, trend and ledger independently accessible from secondary metrics (%s)', lang => {
    setLanguageInMemory(lang);
    const html = buildRequestsTabContent([
        row('a', { status: 'failed' }), row('b', { retries: 1, costUsdWithCache: null, tariff: null }),
    ], { viewportWidthPx: 320 });
    const [primary, rest] = html.split('<details id="reqExtraMetrics"');
    const [details, ledger] = rest.split('</details>');
    expect(primary).toContain('data-req-kpi-cnt>2<');
    for (const key of ['failed', 'retried']) {
        expect(primary).toMatch(new RegExp(`data-req-f="${key}"[^>]*>[^<]*<b>1</b>`));
    }
    expect(details).toMatch(/<summary id="reqMetricsLabel">[^<]*1\/2[^<]*<\/summary>/);
    for (const key of ['cost', 'speed', 'ttft', 'cache', 'tokens', 'ctxDelta']) {
        expect(details).toContain(`data-req-m="${key}"`);
    }
    expect(details).toContain('data-req-cta="set_price"');
    expect(ledger).toContain('id="reqTrendToggle" aria-controls="reqChartStage"');
    for (const id of ['reqTimeRange', 'reqSearchInput', 'reqModelFilter', 'reqSessionFilter', 'reqSourceFilter',
        'reqStatusOptions', 'reqWorkspaceFilter', 'reqMoreFiltersBtn', 'reqExportCsvBtn', 'reqDownloadCsvBtn']) {
        expect(ledger).toContain(`id="${id}"`);
    }
    expect(ledger).toContain('data-popover-key="req-waterfall-help"');
    expect(ledger).toContain('data-open-wf="a"');
});

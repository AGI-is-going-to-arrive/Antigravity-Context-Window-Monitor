import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { mountRequestsVirtualizer } from '../src/client/browser/requests-virtualizer';
import {
    buildRequestPanels, buildRequestsChartSvg, buildRequestsExportCsv, buildRequestsTabContent,
    buildRequestWaterfallDrawerHtml, computeRequestWaterfall, filterAndSortRequests, prepareRequestLedgerRows, renderRequestsVirtualRowsHtml, requestRowHeight,
    summarizeFilteredRequests, type RequestLedgerRow,
} from '../src/webview-requests-tab';

const language = getLanguage();
afterEach(() => setLanguageInMemory(language));

const now = new Date(2026, 9, 6, 12).getTime();
const day = (offset: number) => new Date(2026, 9, 6 + offset).getTime();
const item = (index: number, extra: Partial<RequestLedgerRow> = {}): RequestLedgerRow => ({
    id: `r:${index.toString(16).padStart(24, '0')}`,
    display: {
        sessionHandle: `s:${String(index % 5).repeat(24)}`,
        workspaceHandle: `w:${String(index % 2).repeat(24)}`,
        sessionLabel: `Work <${index % 5}>`, workspaceLabel: `Project ${index % 2}`,
    },
    model: index % 2 ? 'Alpha' : 'Beta',
    source: index % 2 ? 'app' : 'ide', timestampMs: now - index * 1000,
    status: 'ok', uncachedInput: 1000, cacheReadTokens: 400, cacheCreationTokens: 100,
    outputTokens: 200, thinkingTokens: 50, ttftSeconds: 0.5, streamingSeconds: 2,
    costUsdWithCache: 0.25, ...extra,
});

describe('Request ledger projections', () => {
    it.each(['en','zh'] as const)('labels incomplete estimates while preserving a measured zero in %s', lang => {
        setLanguageInMemory(lang);
        const missing = item(1,{source:'history',tariff:null,costUsdWithCache:null});
        const zero = item(2,{costUsdWithCache:0});
        const panels = (rows: RequestLedgerRow[], copyRegister?: 'plain' | 'technical') =>
            buildRequestPanels(rows, rows, { copyRegister }).slotActivityKpis;
        expect(panels([zero])).toContain('>$0.00<');
        const plain = panels([zero, missing]);
        const coverage = lang === 'zh' ? '按 1 次估算，另 1 次缺少计价依据' : '1 priced · 1 unpriced';
        expect(plain).toContain(`<strong data-req-kpi-spend>$0.00</strong> <small>${coverage}</small>`);
        const technical = panels([zero, missing], 'technical');
        expect(technical).toContain('<strong data-req-kpi-spend>$0.00+</strong>');
        expect(technical).toContain(lang === 'zh'
            ? '<small>已估算 1/2 · 未计入 1 次未计价请求</small>'
            : '<small>Estimated 1/2 · 1 unpriced call excluded</small>');
        expect(panels([zero], 'technical')).toContain('>$0.00<');
        expect(panels([missing], 'technical')).not.toContain('$0.00');
        expect(panels([missing])).not.toContain('$0.00');
        const unknown = lang === 'zh' ? '未知' : 'Unknown';
        expect(panels([missing])).toContain(unknown);
        expect(renderRequestsVirtualRowsHtml([missing],{viewportWidthPx:320}).tbodyHtml).toContain(unknown);
        expect(buildRequestWaterfallDrawerHtml(missing)).toContain(unknown);
    });

    it('exposes one named model button per row and one ledger Tab stop at both widths', () => {
        const calls = [item(1, { model: '<Alpha>' }), item(2)];
        for (const lang of ['en', 'zh'] as const) {
            setLanguageInMemory(lang);
            const label = lang === 'en' ? 'View request details' : '查看请求详情';
            for (const width of [360, 1200]) {
                const { tbodyHtml } = renderRequestsVirtualRowsHtml(calls, { viewportWidthPx: width });
                const rows = tbodyHtml.match(/<tr [^>]*>[\s\S]*?<\/tr>/g) ?? [];
                expect(rows).toHaveLength(2);
                expect(tbodyHtml.match(/tabindex="0"/g)).toHaveLength(1);
                rows.forEach((row, i) => {
                    expect(row).toMatch(/^<tr [^>]*tabindex="-1"/);
                    expect(row).toContain(`data-open-wf="${calls[i].id}"`);
                    expect(row).toContain(`height:${requestRowHeight(width)}px`);
                    expect(row.match(/<td /g)).toHaveLength(10);
                    expect(row.match(/<button /g)).toHaveLength(1);
                    const button = row.match(/<td class="rq-model">(<button [^>]*>.*?<\/button>)/)?.[1];
                    expect(button).toContain('type="button"');
                    expect(button).toContain(`tabindex="${i ? -1 : 0}"`);
                    const model = i ? 'Beta' : '&lt;Alpha&gt;';
                    const time = i ? '2026-10-06 11:59:58' : '2026-10-06 11:59:59';
                    expect(button).toContain(`aria-label="${model} · ${time} · #${i + 1} · ${label}"`);
                    expect(button).toContain('aria-controls="acmPersistentDrawerRoot"');
                    expect(button).toContain(`data-request-id="${calls[i].id}"`);
                    expect(button).toContain(`>${model}</button>`);
                });
            }
        }
    });

    it('keeps the history source and only shows an attributed, projected project label', () => {
        setLanguageInMemory('zh');
        const row = item(1, { source: 'history', workspace: '/raw/private-project', sessionTitle: 'private-title' });
        const render = (workspaceLabel: string, workspaceAttributed?: boolean) => renderRequestsVirtualRowsHtml([{
            ...row, display: { ...row.display!, workspaceLabel, workspaceAttributed },
        }]).tbodyHtml;
        for (const label of ['项目 <A>', '项目 #A1B2C3']) {
            const html = render(label, true);
            expect(html).toMatch(/<td class="rq-time">.*<small>本机历史<\/small><\/td>/);
            expect(html).toContain(`<td class="rq-session"><span>Work &lt;1&gt;</span><small>${label === '项目 <A>' ? '项目 &lt;A&gt;' : label}</small>`);
            expect(html).not.toMatch(/private-|title=/);
        }
        for (const flag of [false, undefined]) {
            const html = render('private-unconfirmed', flag);
            expect(html).toContain('<td class="rq-session"><span>Work &lt;1&gt;</span><small>本机历史</small>');
            expect(html).not.toMatch(/private-/);
        }
        expect(renderRequestsVirtualRowsHtml([{ ...row, display: undefined }]).tbodyHtml).not.toMatch(/private-/);
    });

    it('intersects the overview time slice, model, project, source, session and independent outcome filters', () => {
        const calls = [
            item(1, { status: 'failed', retries: 2 }), item(3, { status: 'retried' }),
            item(5, { retries: 1 }), item(7), item(9, { status: 'failed' }), item(11, { status: 'failed' }),
        ];
        const filtered = filterAndSortRequests(calls, {
            bucket: { fromMs: now - 9000, toMs: now - 1000 }, modelFilter: 'Alpha', statusFilter: 'failed',
            sourceFilter: 'app', sessionFilter: calls[0].display!.sessionHandle,
            workspaceFilter: calls[0].display!.workspaceHandle, searchQuery: 'Project 1',
        });
        expect(filtered.map(r => r.id)).toEqual([calls[0].id]);
        expect(filterAndSortRequests(calls, { statusFilter: 'retried' }).map(r => r.id)).toEqual([calls[1].id, calls[2].id]);
        expect(summarizeFilteredRequests(calls)).toMatchObject({ failCount: 3, retryCount: 2, speedSampleCount: 6 });
        const panels = buildRequestPanels(calls, filtered, { filter: { statusFilter: 'failed' }, currency: 'CAD' });
        expect(panels.reqSummaryStatus).toContain('data-req-f="failed" aria-pressed="true"');
        expect(panels.reqStatusOptions).toContain('data-req-f="failed" aria-pressed="true"');
        expect(panels.slotActivityKpis).toContain('1 / 6');
        expect(panels.slotActivityKpis).toContain('CA$');
        expect(panels.reqRankSlot).toContain('1.7K');
        expect(panels.reqChartSvgHost).toContain('1,700');
    });

    it('uses inclusive local dates and the same calendar week as the overview, without dating unknown rows', () => {
        const calls = [item(1, { timestampMs: day(0) }), item(2, { timestampMs: day(0) - 1 }),
            item(3, { timestampMs: day(-6) }), item(4, { timestampMs: day(-6) - 1 }),
            item(5, { timestampMs: null }), item(6, { timestampMs: now + 1 })];
        expect(filterAndSortRequests(calls, { timeRange: 'today', nowMs: now }).map(r => r.id)).toEqual([calls[0].id]);
        expect(filterAndSortRequests(calls, { timeRange: 'custom', customFrom: '2026-10-05', customTo: '2026-10-05' })
            .map(r => r.id)).toEqual([calls[1].id]);
        const filter = { timeRange: '7d', nowMs: now } as const;
        const week = filterAndSortRequests(calls, filter);
        expect(week).toHaveLength(3);
        const chart = buildRequestsChartSvg(week, filter);
        expect(chart).toContain(`data-req-from="${day(-6)}" data-req-to="${day(-5) - 1}"`);
        expect(chart).toContain(`data-req-from="${day(0)}" data-req-to="${now}"`);
        const hits = [...chart.matchAll(/data-req-from="(\d+)" data-req-to="(\d+)"/g)];
        expect(hits).toHaveLength(7);
        expect((buildRequestsChartSvg(week, { ...filter, chartStyle: 'line' }).match(/class="req-chart-hit"/g) ?? [])).toHaveLength(7);
        const empty = buildRequestsChartSvg([], { bucket: { fromMs: day(-5), toMs: day(-4) - 1, selected: true } });
        expect(empty).toContain('aria-pressed="true" data-req-bucket="0" data-req-count="0"');
        const picked = hits.flatMap(([, a, b]) => filterAndSortRequests(calls,
            { ...filter, bucket: { fromMs: Number(a), toMs: Number(b) } }));
        expect(picked.map(r => r.id).sort()).toEqual(week.map(r => r.id).sort());
    });

    it('keeps safe host labels locally while keeping masked CSV, legacy rows and tool names private', () => {
        setLanguageInMemory('en');
        const raw = item(1, {
            sessionTitle: 'Legacy title', sessionAlias: 'Alias from raw context', workspace: 'C:\\private',
            toolNames: ['read_file', 'private-tool'], sessionId: 'internal-id', branchId: 'private-branch',
        });
        const masked = prepareRequestLedgerRows([raw], true);
        expect(JSON.stringify(masked)).not.toMatch(/Legacy title|Alias from raw context|internal-id|private/);
        expect(filterAndSortRequests(masked, { searchQuery: 'Work <1>' })).toHaveLength(1);
        expect(filterAndSortRequests(masked, { searchQuery: 'Project 1' })).toHaveLength(1);
        expect(filterAndSortRequests(masked, { searchQuery: 'private' })).toHaveLength(0);
        expect(filterAndSortRequests(masked, { lentFilter: { dim: 'tool', value: 'read' } })).toHaveLength(1);
        const html = buildRequestsTabContent([raw], { privacyMasked: true });
        expect(html).toContain('Work &lt;1&gt;');
        expect(html).toContain('Project 1');
        expect(html).not.toMatch(/Legacy title|private|internal-id/);
        const hidden = buildRequestsTabContent([{ ...raw, display: undefined }], { privacyMasked: true });
        expect(hidden).not.toMatch(/Work &lt;|Legacy title|private|internal-id|Alias from raw context/);
        const csv = buildRequestsExportCsv([raw], { privacyMasked: true }).csv;
        expect(csv).toContain('<workspace-');
        expect(buildRequestsExportCsv([{ ...raw, id: 'legacy-sensitive-id' }], { privacyMasked: true }).csv)
            .not.toContain('legacy-sensitive-id');
        expect(csv).not.toMatch(/Project 1|Work <1>|internal-id|Legacy title|private/);
        expect(buildRequestsExportCsv([raw]).csv).toContain('Project 1,Work <1>');
    });

    it('retains all models in the trend and does not substitute zero for missing timing or pricing', () => {
        const rows = Array.from({ length: 9 }, (_, i) => item(i, { model: `model${i}`, timestampMs: now }));
        const svg = buildRequestsChartSvg(rows, { nowMs: now, hostWidthPx: 320, metric: 'tokens', usePatterns: true });
        expect(svg).toContain('15,300');
        expect(svg).toContain('5,100');
        expect(svg).toContain('data-req-count="9"');
        expect(svg).not.toMatch(/NaN|undefined|Infinity/);
        const missing = item(1, { streamingSeconds: null, costUsdWithCache: null, contextDeltaTokens: null });
        const zero = item(2, { costUsdWithCache: 0, contextDeltaTokens: 0 });
        expect(summarizeFilteredRequests([missing, zero])).toMatchObject({ pricedCount: 1, pricedSpendUsd: 0, speedSampleCount: 1 });
        for (const sortCol of ['delta', 'cost', 'speed'] as const) {
            for (const sortDir of ['asc', 'desc'] as const) {
                expect(filterAndSortRequests([missing, zero], { sortCol, sortDir }).map(r => r.id)).toEqual([zero.id, missing.id]);
            }
        }
        for (const metric of ['speed', 'cost', 'ctxDelta'] as const) {
            expect(buildRequestsChartSvg([missing], { metric })).not.toContain('data-req-bar-seg');
            expect(buildRequestsChartSvg([missing], { metric })).not.toContain('data-req-median-bar');
        }
    });

    it('keeps request identity separate from turn numbers and discloses only measured data', () => {
        setLanguageInMemory('zh');
        const r = item(2, { turnIndex: 54, contextTokensUsed: 32_780, contextDeltaTokens: -123, sessionId: 'hidden-cascade', status: 'failed', errorCode: 'RPC_ERROR' });
        const html = buildRequestWaterfallDrawerHtml(r, { privacyMasked: true });
        expect(html).toContain(`data-request-id="${r.id}" data-session-handle="${r.display!.sessionHandle}"`);
        expect(html).toContain('aria-controls="reqTokenDetail"');
        expect(html).toContain('RPC_ERROR');
        expect(html).toContain('请求时上下文（估算）');
        expect(html).toContain('上下文变化（估算）');
        expect(html).toContain('≈' + (32_780).toLocaleString());
        expect(html).toContain('≈-123');
        expect(buildRequestWaterfallDrawerHtml({ ...r, contextTokensUsed: null })).not.toContain((32_780).toLocaleString());
        expect(html).not.toMatch(/data-turn-index|hidden-cascade|openContextAtTurn|Turn 55|第 55 轮/);
        const page = buildRequestsTabContent([r], { payloadOpen: true });
        expect(page).not.toMatch(/Tool outputs 48%|工具返回结果 48%|Chat History 19%/);
        expect(page).toContain('data-req-kpi-vol>1.7K');
        expect(page).toContain('data-all="1500"');
        expect(page).toContain('data-uncached="1000"');
        const empty = buildRequestsTabContent([r], { filter: { statusFilter: 'retried' } });
        expect(empty).toMatch(/id="reqExportCsvBtn"[^>]* disabled/);
        expect(empty).toContain('data-req-reset');
    });

    it('suppresses pre-TTFT buffered bursts in decode mode, discloses E2E speed in drawer, and follows global decode/e2e mode', () => {
        setLanguageInMemory('zh');
        const normal = item(1, { outputTokens: 400, thinkingTokens: 50, ttftSeconds: 1.0, streamingSeconds: 2.0 });
        const buffered = item(2, { outputTokens: 12_956, thinkingTokens: 83, ttftSeconds: 72.015, streamingSeconds: 0.339 });
        const rows = [buffered, normal];

        // Decode mode: buffered row is unmeasured (—), excluded from median/CSV/sort-top
        expect(summarizeFilteredRequests(rows, 2, undefined, 'decode')).toMatchObject({ speedSampleCount: 1, medSpeed: 200 });
        expect(filterAndSortRequests(rows, { sortCol: 'speed', sortDir: 'desc' }, undefined, 'decode').map(r => r.id))
            .toEqual([normal.id, buffered.id]);
        const decodeHtml = renderRequestsVirtualRowsHtml(rows, { speedMetricMode: 'decode' }).tbodyHtml;
        expect(decodeHtml).toContain('data-speed-buffered="1"><span>—</span>');
        expect(decodeHtml).toContain('首字前缓冲');
        expect(decodeHtml).not.toContain('38218');
        const decodeCsv = buildRequestsExportCsv(rows, { speedMetricMode: 'decode' }).csv.split('\n');
        expect(decodeCsv[0]).toContain(',Speed_tps,');
        expect(decodeCsv[1]).toMatch(/,72\.015,0\.339,,/);
        expect(decodeCsv[2]).toContain(',1.000,2.000,200.0,');

        // Waterfall drawer reports decode unmeasured + buffered notice + E2E speed reference
        const wf = computeRequestWaterfall(buffered);
        expect(wf.decodeSpeedTokPerSec).toBeNull();
        expect(wf.decodeBufferedInTtft).toBe(true);
        expect(wf.e2eSpeedTokPerSec).toBe(179.1);
        const drawerHtml = buildRequestWaterfallDrawerHtml(buffered);
        expect(drawerHtml).toContain('首字前缓冲');
        expect(drawerHtml).toContain('179.1');
        expect(drawerHtml).not.toContain('38218');

        // E2E mode: both rows have valid E2E speed (179.1 vs 133.3), buffered sorts first in desc
        expect(summarizeFilteredRequests(rows, 2, undefined, 'e2e')).toMatchObject({ speedSampleCount: 2, medSpeed: 156.2 });
        expect(filterAndSortRequests(rows, { sortCol: 'speed', sortDir: 'desc' }, undefined, 'e2e').map(r => r.id))
            .toEqual([buffered.id, normal.id]);
        const e2ePage = buildRequestsTabContent(rows, { speedMetricMode: 'e2e' });
        expect(e2ePage).toContain('词元/秒 (E2E)');
        expect(e2ePage).toContain('179.1');
        expect(e2ePage).toContain('133.3');
        const e2eCsv = buildRequestsExportCsv(rows, { speedMetricMode: 'e2e' }).csv.split('\n');
        expect(e2eCsv[0]).toContain(',E2E_Speed_tps,');
        const e2eDrawer = buildRequestWaterfallDrawerHtml(buffered, { speedMetricMode: 'e2e' });
        expect(e2eDrawer).toContain('端到端速度');
        expect(e2eDrawer).toContain('179.1');
        // Non-buffered short-stream call still gets valid E2E speed when total duration >= 300ms
        const shortStreamRow = item(3, { outputTokens: 80, ttftSeconds: 5.0, streamingSeconds: 0.15 });
        expect(computeRequestWaterfall(shortStreamRow, { speedMetricMode: 'e2e' }).e2eSpeedTokPerSec).toBe(15.5);
    });

    it('uses measured phases and classifies before millisecond rounding in both live and historical rows', () => {
        setLanguageInMemory('en');
        const row = item(1, { outputTokens: 300, streamingSeconds: 0.3001, ttftSeconds: 0.901 });
        expect(computeRequestWaterfall(row)).toMatchObject({ decodeBufferedInTtft: false, decodeSpeedTokPerSec: 999.7 });
        for (const phase of [0, -1, null, undefined, NaN, Infinity, 1e19]) {
            expect(computeRequestWaterfall({ ...row, ttftSeconds: phase }).e2eSpeedTokPerSec).toBeNull();
            expect(computeRequestWaterfall({ ...row, streamingSeconds: phase }).e2eSpeedTokPerSec).toBeNull();
        }
        const small = { ...row, outputTokens: 19, streamingSeconds: 0.001 };
        expect(computeRequestWaterfall(small)).toMatchObject({ decodeBufferedInTtft: false, e2eSpeedTokPerSec: null });
        const calls = [{ ...row, source: 'history' as const, streamingSeconds: 0.3, ttftSeconds: 1.2 }];
        const opts = { speedMetricMode: 'e2e', metric: 'speed' } as const;
        const p = buildRequestPanels(calls, calls, opts);
        expect(p.reqChartSvgHost).toContain('E2E speed 200.0');
        expect(p.reqChartLabel).toContain('1 sample');
        expect(p.reqRankSlot).toContain('E2E speed 200.0');
        expect(p.reqThead).toContain('tok/s (E2E)');
        expect(buildRequestPanels(calls, calls, { metric: 'speed' }).reqChartLabel).toContain('0 samples');
        expect(buildRequestWaterfallDrawerHtml(row, opts)).not.toContain('999.7');
    });
});

describe('Request controller', () => {
    it('preserves the actual visible anchor and IME across polling, exports all rows and purges local display on demand', () => {
        const events = new Map<string, () => void>();
        const field = {
            value: '', defaultValue: '', scrollTop: 0, clientHeight: 330,
            addEventListener: (name: string, fn: () => void) => { events.set(name, fn); },
            removeEventListener: (name: string) => { events.delete(name); },
        };
        const body = { innerHTML: '' };
        const container = {
            clientWidth: 340,
            querySelector: (s: string) => s === '#reqListBody' ? body
                : s === '#reqSearchInput' || s === '#requestsVirtualScroller' ? field : null,
            addEventListener: () => {}, removeEventListener: () => {},
        } as unknown as HTMLElement;
        const rows = Array.from({ length: 3003 }, (_, i) => item(i));
        const ctrl = mountRequestsVirtualizer({ container, initialRows: rows, privacyMasked: true });
        expect(body.innerHTML).toContain('Work &lt;');
        expect(ctrl.exportFullCsv().csv.split('\n')).toHaveLength(3004);
        expect(ctrl.getMountedRowCount()).toBeLessThanOrEqual(38);
        let bodyWrites = 0;
        let currentHtml = body.innerHTML;
        Object.defineProperty(body, 'innerHTML', {
            get: () => currentHtml,
            set: (v: string) => { bodyWrites++; currentHtml = v; },
        });
        field.scrollTop = requestRowHeight(340) * 1000 + 8;
        events.get('scroll')!();
        const writesAfterJump = bodyWrites;
        expect(writesAfterJump).toBe(1);
        field.scrollTop = requestRowHeight(340) * 1002 + 8;
        events.get('scroll')!();
        expect(bodyWrites).toBe(writesAfterJump);
        field.scrollTop = requestRowHeight(340) * 1040 + 8;
        events.get('scroll')!();
        expect(bodyWrites).toBe(writesAfterJump + 1);
        expect(body.innerHTML).toContain('data-row-idx="1040"');
        field.scrollTop = requestRowHeight(340) * 1000 + 8;
        events.get('scroll')!();
        expect(bodyWrites).toBe(writesAfterJump + 2);
        expect(body.innerHTML).toContain('data-row-idx="1000"');
        field.value = 'Project 1';
        events.get('compositionstart')!();
        events.get('input')!();
        ctrl.updateRows([item(4000, { timestampMs: now + 57 }), ...rows]);
        expect(field.scrollTop).toBe(requestRowHeight(340) * 1001 + 8);
        expect(ctrl.getFilteredRows()).toHaveLength(3004);
        expect(body.innerHTML).toContain(rows[1000].id);
        expect(body.innerHTML.match(/tabindex="0"/g)).toHaveLength(1);
        const anchoredRow = body.innerHTML.split('</tr>').find(row => row.includes('data-row-idx="1002"'));
        expect(anchoredRow).toMatch(/<td class="rq-model"><button [^>]*tabindex="0"/);
        expect(anchoredRow).toContain(`data-open-wf="${rows[1001].id}"`);
        events.get('compositionend')!();
        expect(field.scrollTop).toBe(0);
        expect(ctrl.exportFullCsv().rowCount).toBe(1501);
        ctrl.setFilter({ sortCol: 'time', sortDir: 'asc' });
        expect(ctrl.exportFullCsv().csv.split('\n')[1]).toContain(rows[3001].id);
        ctrl.setFilter({ statusFilter: 'failed' });
        expect(ctrl.exportFullCsv().rowCount).toBe(0);
        ctrl.setPrivacyMasked(true);
        expect(field.value).toBe('');
        expect(ctrl.getFilteredRows()).toHaveLength(3004);
        expect(ctrl.getFilteredRows().every(r => !r.display)).toBe(true);
        expect(body.innerHTML).not.toMatch(/Work &lt;|Project 1/);
        ctrl.updateRows(rows, { privacyMasked: true });
        expect(body.innerHTML).toContain('Work &lt;');
        ctrl.dispose();
        expect(events.size).toBe(0);
    });

    it('slides a relative time range on the clock when no poll delivers new rows', () => {
        vi.useFakeTimers({ now });
        try {
            const container = Object.assign(new EventTarget(), {
                clientWidth: 360,
                ownerDocument: { defaultView: { matchMedia: () => new EventTarget() }, getElementById: () => null },
                querySelector: () => null, querySelectorAll: () => [],
            }) as unknown as HTMLElement;
            const ctrl = mountRequestsVirtualizer({ container, initialRows: [item(0, { timestampMs: now - 59 * 60_000 })] });
            ctrl.setFilter({ timeRange: '1h' });
            expect(ctrl.getFilteredRows()).toHaveLength(1);
            vi.advanceTimersByTime(2 * 60_000);
            expect(ctrl.getFilteredRows()).toHaveLength(0);
            expect(ctrl.exportFullCsv().rowCount).toBe(0);
            ctrl.setFilter({ nowMs: now });
            vi.advanceTimersByTime(2 * 60_000);
            expect(ctrl.getFilteredRows()).toHaveLength(1);
            ctrl.dispose();
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });

    it('re-sorts and re-renders speed column when speedMetricMode switches between decode and e2e', () => {
        const body = { innerHTML: '' };
        const container = Object.assign(new EventTarget(), {
            clientWidth: 1024,
            querySelector: (s: string) => s === '#reqListBody' ? body : null,
            querySelectorAll: () => [],
        }) as unknown as HTMLElement;
        const normal = item(1, { outputTokens: 400, ttftSeconds: 1.0, streamingSeconds: 2.0 });
        const buffered = item(2, { outputTokens: 12_956, ttftSeconds: 72.015, streamingSeconds: 0.339 });
        const ctrl = mountRequestsVirtualizer({
            container, initialRows: [buffered, normal], speedMetricMode: 'decode',
        });
        ctrl.setFilter({ sortCol: 'speed', sortDir: 'desc' });
        expect(ctrl.getFilteredRows().map(r => r.id)).toEqual([normal.id, buffered.id]);
        expect(body.innerHTML).toContain('data-speed-buffered="1"><span>—</span>');
        ctrl.updateRows([buffered, normal], { speedMetricMode: 'e2e' });
        expect(ctrl.getFilteredRows().map(r => r.id)).toEqual([buffered.id, normal.id]);
        expect(body.innerHTML).toContain('<span>179.1</span>');
        expect(ctrl.exportFullCsv().csv).toContain(',72.015,0.339,179.1,');
        ctrl.setSpeedMetricMode('decode');
        expect(ctrl.getFilteredRows().map(r => r.id)).toEqual([normal.id, buffered.id]);
        expect(ctrl.exportFullCsv().csv).toContain(',Speed_tps,');
        ctrl.setSpeedMetricMode('e2e');
        ctrl.updateRows([buffered, normal], { copyRegister: 'technical' });
        expect(ctrl.exportFullCsv().csv).toContain(',E2E_Speed_tps,');
        ctrl.dispose();
    });
});

// ─── Browser Requests Virtualizer & Keyed Filter Controller (`CC-37` / `ISS-050`) ──
// Compiled under `tsconfig.client.json` (`lib: ["ES2022", "DOM", "DOM.Iterable"]`).
// Maintains `<= 60` mounted DOM `<tr>` rows across `2,500+` calls, preserves active CJK IME
// composition and `(anchorCallKey, offsetPx)` scroll position across 4s polling updates,
// stores strictly opaque handles in lent filters, and purges/re-renders immediately on
// `privacyMasked` transitions (`TOS-12` / `ISS-024`).

import { getLanguage, isLanguage, setLanguageInMemory, tBi } from '../../i18n-core';
import type { SpeedDisplayMode } from '../../core/context-display';
import type { CurrencyInput as CurrencyInputLike } from '../../core/currency';
import {
    buildRequestPanels,
    buildRequestsChartSvg,
    buildRequestsExportCsv,
    buildRequestsLeaderboardHtml,
    buildRequestWaterfallDrawerHtml,
    computeVirtualRowsSlice,
    filterAndSortRequests,
    renderRequestsVirtualRowsHtml,
    prepareRequestLedgerRows,
    requestFilterChoices,
    requestCountText,
    requestHistoryNotice,
    requestRowHeight,
    requestSourceLabel,
    resolveRequestRowCost,
    summarizeFilteredRequests,
    type CopyRegisterMode,
    type RequestChartStyle,
    type RequestFilterState,
    type RequestLeaderboardDimension,
    type RequestLedgerRow,
    type RequestLentFilter,
    type RequestMetricMode,
    type RequestModelTariff,
    type RequestRowsIsland,
    type RequestSortColumn,
    type RequestStatusFilter,
    type RequestsTabRenderOptions,
} from '../../webview-requests-tab';

export interface RequestsVirtualizerControllerOptions {
    readonly historyState?: RequestRowsIsland['historyState'];
    readonly container: HTMLElement;
    readonly initialRows?: readonly RequestLedgerRow[];
    readonly tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    readonly currency?: CurrencyInputLike;
    readonly privacyMasked?: boolean;
    readonly reviewScope?: boolean;
    readonly copyRegister?: CopyRegisterMode;
    readonly speedMetricMode?: SpeedDisplayMode;
    readonly usePatterns?: boolean;
    readonly onOpenWaterfallDrawer?: (row: RequestLedgerRow, triggerSelector: string, drawerHtml: string, fromPollTick?: boolean) => void;
    readonly onExportCsv?: (csvData: { rowCount: number; csv: string; previewCsv: string }) => void | boolean | Promise<boolean | void>;
    readonly onCopyText?: (text: string) => boolean | Promise<boolean>;
}

export interface RequestsVirtualizerHandle {
    updateRows(rows: readonly RequestLedgerRow[], options?: {
        historyState?: RequestRowsIsland['historyState'];
        privacyMasked?: boolean;
        copyRegister?: CopyRegisterMode;
        speedMetricMode?: SpeedDisplayMode;
        usePatterns?: boolean;
        currency?: CurrencyInputLike;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    }): void;
    setFilter(patch: Partial<RequestFilterState>, replace?: boolean): void;
    setSpeedMetricMode(mode: SpeedDisplayMode): void;
    /** One in-memory return point. Recompute on current rows, never replay a row or label. */
    captureView(): (requiredId?: string) => boolean;
    hasScope(): boolean;
    syncScroll(): void;
    setLentFilter(lent: RequestLentFilter | null): void;
    resetAllFilters(): void;
    setPrivacyMasked(masked: boolean): void;
    exportFullCsv(): { rowCount: number; csv: string; previewCsv: string };
    getFilteredRows(): readonly RequestLedgerRow[];
    getMountedRowCount(): number;
    focusRowById(rowId: string): boolean;
    pricingTarget(): HTMLElement | null;
    dispose(): void;
}

const RELATIVE_RANGE_REFRESH_MS = 60_000;

const picker = {
    reqTimeRange: 'timeRange', reqWorkspaceFilter: 'workspaceFilter', reqSessionFilter: 'sessionFilter',
    reqModelFilter: 'modelFilter', reqSourceFilter: 'sourceFilter', reqSortSelect: 'sortCol',
    reqCustomFrom: 'customFrom', reqCustomTo: 'customTo',
} as const;

function attrSelector(key: string, value: string): string {
    return `[${key}="${value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}"]`;
}

function focusSelector(el: Element): string {
    if (el.id) { return attrSelector('id', el.id); }
    for (const name of ['data-open-wf', 'data-request-id', 'data-req-m', 'data-req-from', 'data-req-model', 'data-req-f', 'data-req-sort',
        'data-lb-dim', 'data-lb-pick', 'data-req-clear', 'data-orch-model', 'data-req-copy']) {
        const val = el.getAttribute(name);
        if (val) { return attrSelector(name, val); }
    }
    return '';
}

export function mountRequestsVirtualizer(options: RequestsVirtualizerControllerOptions): RequestsVirtualizerHandle {
    const root = options.container;
    const { onCopyText, onExportCsv, onOpenWaterfallDrawer } = options;
    const doc = root.ownerDocument;
    const $ = <T extends Element = HTMLElement>(selector: string) => root.querySelector<T>(selector);
    const page = $('.req-tab-root') ?? root;
    const search = $<HTMLInputElement>('#reqSearchInput');
    const scroller = $('#requestsVirtualScroller');
    const drawer = doc?.getElementById('acmPersistentDrawerRoot');
    const chart = $('#reqChartSvgHost');
    const body = $('#reqListBody');
    const rowButton = (index: number) => $(`#reqListBody [data-row-idx="${index}"] button`);
    const cleanups: Array<() => void> = [];
    const lastHtml = new Map<string, string>();
    let initial: RequestsTabRenderOptions = {};
    try { initial = JSON.parse(page.dataset?.reqState || '{}') as RequestsTabRenderOptions; } catch { /* Older shell */ }
    page.removeAttribute?.('data-req-state');
    let tariffs = options.tariffs;
    let historyState = options.historyState;
    let currency = options.currency ?? initial.currency;
    let privacyMasked = Boolean(options.privacyMasked);
    let copyRegister = options.copyRegister ?? initial.copyRegister ?? 'plain';
    let speedMetricMode: SpeedDisplayMode = (options.speedMetricMode ?? initial.speedMetricMode) === 'e2e' ? 'e2e' : 'decode';
    let usePatterns = Boolean(options.usePatterns);
    let metric: RequestMetricMode = initial.metric ?? 'requests';
    let chartStyle: RequestChartStyle = initial.chartStyle ?? 'bar';
    let leaderDim: RequestLeaderboardDimension = initial.leaderDim ?? 'model';
    let filter: RequestFilterState = initial.filter ?? {};
    initial = {};
    let allRows = prepareRequestLedgerRows(options.initialRows ?? [], privacyMasked);
    let filtered: RequestLedgerRow[] = [];
    let projectionTime = Date.now();
    function recompute(): void {
        projectionTime = filter.nowMs ?? Date.now();
        filtered = filterAndSortRequests(allRows, { ...filter, nowMs: projectionTime }, tariffs, speedMetricMode);
    }
    let activeId: string | null = null;
    let activeSession: string | undefined;
    let composing = false;
    let disposed = false;
    let scrollTop = scroller?.scrollTop ?? 0;
    let width = page.clientWidth || root.clientWidth || (typeof window !== 'undefined' && window.innerWidth) || 1024;
    let chartWidth = chart?.clientWidth || width;
    let mounted = 0;
    let start = -1;
    let end = -1;
    let lastRovedIdx = -1;
    let feedbackSeq = 0;
    let parentBucket: RequestFilterState['bucket'];
    let generation = 0;
    let reviewScope = !!options.reviewScope;
    function hasScope(ignoreRank = false): boolean {
        return reviewScope || composing || !!filter.searchQuery || !!filter.bucket || (!ignoreRank && !!filter.lentFilter)
            || [filter.timeRange, filter.sourceFilter, filter.modelFilter, filter.workspaceFilter, filter.sessionFilter,
                filter.statusFilter].some(value => !!value && value !== 'all');
    }
    const canExport = () => !disposed && !reviewScope && !historyState && filtered.length > 0;

    function syncLanguage(): void {
        const lang = doc?.body?.dataset.viewLang || doc?.body?.dataset.lang || page.dataset?.reqLang;
        if (isLanguage(lang) && getLanguage() !== lang) { setLanguageInMemory(lang); }
    }

    const view = (): RequestsTabRenderOptions => ({
        filter: { ...filter, nowMs: projectionTime }, historyNotice: requestHistoryNotice(historyState, allRows.length), currency, tariffs, metric, chartStyle, copyRegister, speedMetricMode, leaderDim, privacyMasked, usePatterns,
        emptySessionState: allRows.length === 0, activeWaterfallRowId: activeId, scrollTopPx: scrollTop,
        viewportWidthPx: width, hostChartWidthPx: chartWidth, parentBucket,
    });

    function patch(id: string, html: string): void {
        const host = $(`#${id}`);
        if (!host || lastHtml.get(id) === html) { return; }
        const focus = doc?.activeElement;
        const selector = focus && host.contains(focus) ? focusSelector(focus) : '';
        const rankTop = id === 'reqRankSlot' ? $('.req-lb-list')?.scrollTop : undefined;
        host.innerHTML = html;
        lastHtml.set(id, html);
        if (rankTop) { $('.req-lb-list')?.scrollTo(0, rankTop); }
        if (selector) {
            const next = host.querySelector<HTMLElement>(selector)
                || (id === 'reqChartSvgHost' && host.querySelector<HTMLElement>('[data-req-bucket][tabindex="0"]'));
            if (next) { next.focus({ preventScroll: true }); }
        }
    }

    function renderRows(force = true): void {
        if (!body) { return; }
        const h = requestRowHeight(width);
        const slice = computeVirtualRowsSlice(filtered.length, scrollTop, h);
        if (!force && start >= 0) {
            if (start === slice.startIdx && end === slice.endIdx) { return; }
            // Keep the mounted window while it still covers the viewport and its overscan.
            const top = Math.max(0, scrollTop);
            const visibleFirst = Math.floor(top / h);
            const visibleEnd = Math.ceil((top + (scroller?.clientHeight || 600)) / h);
            const topCovered = start === 0 || visibleFirst >= start + 2;
            const bottomCovered = end >= filtered.length || visibleEnd <= end - 4;
            if (topCovered && bottomCovered) { return; }
        }
        start = slice.startIdx;
        end = slice.endIdx;
        lastRovedIdx = -1;
        const virtual = renderRequestsVirtualRowsHtml(filtered, view());
        // An unchanged poll must not destroy an active keyboard or text selection.
        if (!doc) { body.innerHTML = virtual.tbodyHtml; }
        else { patch('reqListBody', virtual.tbodyHtml); }
        mounted = body.children?.length ?? virtual.totalDomRows;
        const readout = $('#reqCountReadout');
        if (readout) {
            readout.setAttribute('data-mounted-rows', String(virtual.mountedDataRows));
            readout.setAttribute('data-total-dom-rows', String(mounted));
            const count = requestCountText(filtered.length, allRows.length, historyState);
            if (readout.textContent !== count) { readout.textContent = count; }
        }
        $('table[aria-labelledby="reqTableHeading"]')?.setAttribute('aria-rowcount', String(filtered.length + 1));
    }

    function setExpanded(btn: HTMLElement, expanded: boolean): void {
        btn.setAttribute('aria-expanded', String(expanded));
        const target = btn.getAttribute('aria-controls');
        if (target === 'reqFilterMore') {
            $('#reqPickers')?.setAttribute('data-open', String(expanded));
        }
        if (target === 'reqRankSlot') {
            page.dataset.rankOpen = String(expanded);
        } else if (target) {
            const panel = doc?.getElementById(target);
            if (panel) { panel.hidden = !expanded; }
        }
    }

    // Keep the native disclosure outside patched fragments so polls preserve its state.
    const metrics = $<HTMLDetailsElement>('#reqExtraMetrics');
    const compact = doc?.defaultView?.matchMedia?.('(max-width:690px) and (max-height:700px)');
    if (metrics && compact) {
        const sync = () => { metrics.open = !compact.matches; };
        sync();
        compact.addEventListener('change', sync);
        cleanups.push(() => compact.removeEventListener('change', sync));
    }

    // Start narrow sidebars folded, even tall ones. On resize follow the short-window
    // breakpoint until the user explicitly picks a trend or a metric.
    const trend = $('#reqTrendToggle');
    const short = doc?.defaultView?.matchMedia?.('(max-width:690px) and (max-height:740px)');
    function autoTrend(change?: Event): void {
        if (trend && short) { setExpanded(trend, !short.matches && (!!change || width > 570)); }
    }
    const stopAutoTrend = () => short?.removeEventListener('change', autoTrend);
    autoTrend();
    short?.addEventListener('change', autoTrend);
    cleanups.push(stopAutoTrend);

    function syncControls(): void {
        if (search && !composing && search.value !== (filter.searchQuery ?? '')) { search.value = filter.searchQuery ?? ''; }
        if (!doc) { return; }
        const lent = filter.lentFilter;
        for (const [id, key] of Object.entries(picker)) {
            const el = $<HTMLSelectElement | HTMLInputElement>(`#${id}`);
            if (!el) { continue; }
            let value = filter[key] ?? (key === 'sortCol' ? 'time' : key.startsWith('custom') ? '' : 'all');
            if ((key === 'modelFilter' && lent?.dim === 'model') || (key === 'sessionFilter' && lent?.dim === 'agent')
                || (key === 'workspaceFilter' && lent?.dim === 'workspace')) { value = lent.value; }
            if (key === 'timeRange' && filter.bucket) { value = 'bucket'; }
            if (el.value !== value) { el.value = value; }
            // A source can temporarily disappear on a poll. Keep its explicit filter visible.
            if (key === 'sourceFilter' && !el.value && filter.sourceFilter && filter.sourceFilter !== 'all') {
                el.append(new Option(requestSourceLabel(filter.sourceFilter), value, false, true));
            }
        }
        const dates = $('#reqCustomDates');
        if (dates) {
            dates.hidden = filter.timeRange !== 'custom';
            const error = $('#reqDateError');
            const invalid = !!(filter.customFrom && filter.customTo && filter.customFrom > filter.customTo);
            if (error) { error.textContent = invalid ? tBi('Check the date order', '结束日期不能早于开始日期') : ''; }
            $('#reqCustomTo')?.setAttribute('aria-invalid', String(invalid));
        }
        const clear = $('#reqResetFiltersBtn');
        if (clear) { clear.hidden = !$('#reqFilterChipsSlot')?.childElementCount; }
        const dir = $('#reqSortDirection');
        if (dir) {
            const asc = filter.sortDir === 'asc';
            dir.textContent = asc ? '↑' : '↓';
            dir.setAttribute('aria-label', asc ? tBi('Descending', '改为降序') : tBi('Ascending', '改为升序'));
        }
        root.querySelectorAll<HTMLElement>('[data-req-s]').forEach(b => {
            b.hidden = b.dataset.reqS === 'stack' && !['tokens', 'cost', 'requests'].includes(metric);
            b.setAttribute('aria-pressed', String(b.dataset.reqS === chartStyle));
        });
        if (chart && trend) { trend.toggleAttribute('disabled', !chart.childNodes.length); }
        preview(chart?.contains(doc.activeElement) ? doc.activeElement : null);
        root.querySelectorAll<HTMLButtonElement>('.req-export button').forEach(b => { b.disabled = !canExport(); });
        const notice = $('#reqFeedback');
        if (notice && reviewScope && !$('#reqConfirmScope')) {
            const confirm = doc.createElement('button');
            confirm.type = 'button';
            confirm.id = 'reqConfirmScope';
            confirm.textContent = tBi('Use current scope', '确认当前范围');
            notice.replaceChildren(tBi('Scope changed. Choose filters or confirm before export. ',
                '查看范围已变更，请重新筛选或确认后再导出。'), confirm);
        }
        const confirm = $<HTMLButtonElement>('#reqConfirmScope');
        if (confirm) { confirm.disabled = !!historyState || !filtered.length; }
        const edges = $('.req-edges');
        if (edges) { edges.hidden = filtered.length <= 6; }
    }

    function render(pickers = false): void {
        syncLanguage();
        if (doc) {
            const opts = view();
            const parts = buildRequestPanels(allRows, filtered, opts);
            if (pickers) { Object.assign(parts, requestFilterChoices(allRows, opts)); }
            for (const [id, html] of Object.entries(parts)) { patch(id, html); }
        }
        syncControls();
        renderRows();
        syncScroll();
    }

    // Hidden panes ignore scrollTop writes. Apply the same anchor again on reveal,
    // before moving focus or letting a resize read the browser's old offset.
    function syncScroll(): void {
        if (scroller && scroller.scrollTop !== scrollTop) {
            // Apply after replacing spacers, or the previous scrollHeight clamps the new anchor.
            scroller.scrollTop = scrollTop;
            if (scroller.clientHeight && scrollTop !== scroller.scrollTop) {
                scrollTop = scroller.scrollTop;
                renderRows(false);
            }
        }
    }

    function feedback(message: string, inDrawer = false): void {
        const target = inDrawer ? doc?.getElementById('reqDrawerFeedback') : $('#reqFeedback');
        if (target) { target.textContent = message; }
    }

    function change(patch: RequestFilterState, replace = false): void {
        if (replace || Object.keys(patch).some(k => k !== 'sortCol' && k !== 'sortDir' && k !== 'nowMs')) {
            reviewScope = false;
        }
        if (replace) { composing = false; }
        const prev = filter;
        const clearTime = 'timeRange' in patch || 'customFrom' in patch || 'customTo' in patch;
        if (replace || clearTime || ('bucket' in patch && !patch.bucket?.selected)) { parentBucket = undefined; }
        const lent = prev.lentFilter;
        const clearRank = (lent?.dim === 'model' && 'modelFilter' in patch) || (lent?.dim === 'agent' && 'sessionFilter' in patch)
            || (lent?.dim === 'workspace' && 'workspaceFilter' in patch);
        filter = replace ? patch : {
            ...prev, ...clearTime && { bucket: null }, ...clearRank && { lentFilter: null }, ...patch,
        };
        feedbackSeq++;
        feedback('');
        recompute();
        scrollTop = 0;
        render();
    }

    function pickRank(dim: RequestLeaderboardDimension, value: string): void {
        const field = dim === 'agent' ? 'sessionFilter' : dim === 'workspace' ? 'workspaceFilter' : dim === 'model' ? 'modelFilter' : null;
        const current = filter.lentFilter?.dim === dim ? filter.lentFilter.value : field ? filter[field] : null;
        if (field) {
            change({ [field]: current === value ? 'all' : value });
        } else {
            change({ lentFilter: current === value ? null : { dim, value } });
        }
    }

    function markRow(id: string | null): void {
        activeId = id;
        if (!id) { activeSession = undefined; }
        root.querySelectorAll?.<HTMLElement>('tr[data-open-wf]').forEach(tr =>
            tr.classList.toggle('is-active-drawer-row', tr.dataset.openWf === id));
    }

    function openRow(id: string, target?: Element): void {
        const polling = !target;
        const row = (polling ? allRows : filtered).find(r => r.id === id);
        if (!row) { return; }
        if (!onOpenWaterfallDrawer) {
            feedback(tBi('Details unavailable', '当前无法打开详情'));
            return;
        }
        const content = buildRequestWaterfallDrawerHtml(row, view());
        if (polling && content === lastHtml.get('drawer')) { return; }
        if (!polling) { feedbackSeq++; }
        const old = doc?.activeElement;
        const trigger = target ? `#reqListBody ${focusSelector(target)}` : '';
        const restore = polling && old && drawer?.contains(old) ? focusSelector(old) : '';
        const expanded = polling && drawer?.querySelector('#wfJumpCtxBtn')?.getAttribute('aria-expanded') === 'true';
        markRow(row.id);
        activeSession = row.sessionHandle;
        onOpenWaterfallDrawer(row, trigger, content, polling);
        lastHtml.set('drawer', content);
        const detail = drawer?.querySelector<HTMLElement>('#wfJumpCtxBtn');
        if (detail && expanded) { setExpanded(detail, true); }
        if (restore) { drawer?.querySelector<HTMLElement>(restore)?.focus({ preventScroll: true }); }
    }

    function focusRowAt(index: number): boolean {
        const row = filtered[index];
        if (!row || !scroller) { return false; }
        const height = requestRowHeight(width);
        const top = index * height;
        const viewHeight = Math.max(height, scroller.clientHeight - ($('#reqThead')?.offsetHeight ?? 0));
        if (top < scroller.scrollTop || top + height > scroller.scrollTop + viewHeight) {
            scroller.scrollTop = top < scroller.scrollTop ? top : top + height - viewHeight;
            scrollTop = scroller.scrollTop;
            renderRows(false);
        }
        const el = rowButton(index);
        if (!el) { return false; }
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: 'nearest' });
        return true;
    }

    function exportFullCsv() {
        return buildRequestsExportCsv(canExport() ? filtered : [], { privacyMasked, copyRegister, speedMetricMode, tariffs });
    }

    async function copy(row?: RequestLedgerRow, idOnly = false): Promise<void> {
        if (!row && !canExport()) { return; }
        const seq = ++feedbackSeq;
        const count = filtered.length;
        const csv = row ? null : exportFullCsv();
        const rowText = (r: RequestLedgerRow) => idOnly ? r.id : buildRequestsExportCsv([r], { privacyMasked, speedMetricMode, tariffs }).csv;
        const text = row ? rowText(row) : csv!.csv;
        let ok: boolean | void = false;
        try {
            if (csv && onExportCsv) { ok = await onExportCsv(csv); }
            else if (onCopyText) { ok = await onCopyText(text); }
            else if (doc?.defaultView?.navigator.clipboard?.writeText) {
                await doc.defaultView.navigator.clipboard.writeText(text);
                ok = true;
            }
        } catch { ok = false; }
        if (seq !== feedbackSeq || disposed || (row && row.id !== activeId)) { return; }
        if (ok === false) {
            // A poll can revoke the selection or correct a row without changing its ID.
            if (row) {
                const current = allRows.find(r => r.id === row.id);
                if (!current || text !== rowText(current)) { return; }
            } else if (text !== exportFullCsv().csv) { return; }
            const host = row ? doc?.getElementById('reqDrawerFeedback') : $('#reqFeedback');
            if (!host) { return; }
            const message = tBi('Clipboard blocked. Select and copy below.', '剪贴板不可用，请手动复制下方内容。');
            const field = doc.createElement('textarea');
            field.readOnly = true;
            field.spellcheck = false;
            field.rows = row ? 2 : 5;
            field.setAttribute('aria-label', message);
            field.value = text;
            const dismiss = doc.createElement('button');
            dismiss.type = 'button';
            dismiss.textContent = tBi('Close', '关闭');
            dismiss.addEventListener('click', () => { host.replaceChildren(); }, { once: true });
            host.replaceChildren(message, dismiss, field);
            field.focus();
            field.select();
            return;
        }
        feedback(ok === undefined ? tBi('Copy requested', '已请求复制')
            : row ? tBi('Copied', '已复制') : tBi(`Copied ${count} rows (USD)`, `已复制 ${count} 条（美元）`), !!row);
    }

    function download(): void {
        if (!canExport()) { return; }
        feedbackSeq++;
        try {
            const { csv, rowCount } = exportFullCsv();
            const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
            const a = doc.createElement('a');
            a.href = url;
            a.download = 'requests.csv';
            try { a.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
            feedback(tBi(`Export requested · ${rowCount} rows (USD). If blocked, use Copy CSV.`,
                `已请求导出 ${rowCount} 条（美元）。若未下载，请用「复制 CSV」。`));
        } catch { feedback(tBi('Export unavailable. Copy CSV instead.', '无法导出，请使用「复制 CSV」。')); }
    }

    function onDrawerClick(event: MouseEvent): void {
        const btn = event.target instanceof Element ? event.target.closest<HTMLElement>('#wfJumpCtxBtn, [data-req-copy]') : null;
        const id = btn?.closest<HTMLElement>('.req-waterfall-drawer')?.dataset.reqId;
        if (!btn || id !== activeId) { return; }
        event.stopPropagation();
        if (btn.id === 'wfJumpCtxBtn') {
            // This is the request's own breakdown. The live context tab can belong to another session.
            setExpanded(btn, btn.getAttribute('aria-expanded') !== 'true');
        } else {
            const row = allRows.find(r => r.id === id);
            if (row) { void copy(row, btn.dataset.reqCopy === 'id'); }
        }
    }

    // The fixed readout never covers a column. Only the temporary mouse preview
    // depends on hover help. Keyboard and touch retain the same measurements.
    function preview(target?: Element | null): void {
        const readout = $('#reqReadout');
        if (!readout) { return; }
        const hit = target?.closest('[data-req-bucket]') ?? chart?.querySelector('[aria-pressed="true"]');
        const text = hit?.getAttribute('aria-label') || '';
        if (readout.textContent !== text) { readout.textContent = text; }
    }
    const onPreview = (e: Event) => {
        const pointer = e.type === 'pointerover';
        if (pointer && ((e as PointerEvent).pointerType !== 'mouse' || doc.body.dataset.hideHoverTips === 'true')) { return; }
        const target = e.target as SVGElement;
        if (e.type === 'focusin') { rove(target, chart); }
        preview(e.type === 'focusin' || pointer ? target : null);
    };
    function selectBucket(hit: Element): void {
        const fromMs = Number(hit.getAttribute('data-req-from'));
        const toMs = Number(hit.getAttribute('data-req-to'));
        if (hit.hasAttribute('data-req-from') && Number.isFinite(fromMs) && Number.isFinite(toMs)) {
            if (filter.bucket?.selected && filter.bucket.fromMs === fromMs && filter.bucket.toMs === toMs) {
                change({ bucket: parentBucket ?? null });
            } else {
                if (!filter.bucket?.selected) { parentBucket = filter.bucket; }
                change({ bucket: { fromMs, toMs, selected: true } });
            }
        }
    }

    function onClick(event: MouseEvent): void {
        const el = event.target instanceof Element ? event.target : null;
        if (!el) { return; }
        const row = el.closest<HTMLElement>('[data-open-wf]');
        if (row?.dataset.openWf) {
            const sel = doc?.getSelection?.();
            if (event.detail && sel && !sel.isCollapsed && row.contains(sel.anchorNode)) { return; }
            openRow(row.dataset.openWf, el.closest('button') || row);
            return;
        }
        const bucket = el.closest('[data-req-bucket]');
        if (bucket) { selectBucket(bucket); return; }
        const btn = el.closest<HTMLButtonElement>('button');
        if (!btn || btn.disabled) { return; }
        const d = btn.dataset;
        if (btn === trend || d.reqM) { stopAutoTrend(); }
        if (btn.id === 'reqConfirmScope') {
            reviewScope = false;
            feedback('');
            syncControls();
            $('#reqExportCsvBtn:enabled')?.focus();
        }
        else if (d.reqToggle) { setExpanded(btn, btn.getAttribute('aria-expanded') !== 'true'); }
        else if (d.reqM) {
            metric = d.reqM as RequestMetricMode;
            if (chartStyle === 'stack' && !['tokens', 'cost', 'requests'].includes(metric)) { chartStyle = 'bar'; }
            if (trend) { setExpanded(trend, true); }
            render();
        }
        else if (d.reqS) { chartStyle = d.reqS as RequestChartStyle; render(); }
        else if (d.reqF) { change({ statusFilter: filter.statusFilter === d.reqF ? 'all' : d.reqF as RequestStatusFilter }); }
        else if (d.reqSort || btn.id === 'reqSortDirection') {
            const col = (d.reqSort || filter.sortCol || 'time') as RequestSortColumn;
            const desc = (filter.sortCol ?? 'time') === col && (filter.sortDir ?? 'desc') === 'desc';
            change({ sortCol: col, sortDir: desc ? 'asc' : 'desc' });
        } else if (d.lbDim) { leaderDim = d.lbDim as RequestLeaderboardDimension; render(); }
        else if (d.lbPick) { pickRank(leaderDim, d.lbPick); }
        else if (d.reqModel || d.orchModel) { pickRank('model', (d.reqModel || d.orchModel)!); }
        else if (d.reqClear) {
            change({ [d.reqClear]: d.reqClear === 'bucket' ? parentBucket : undefined });
            if (!doc.activeElement || doc.activeElement === doc.body) { search?.focus({ preventScroll: true }); }
        } else if (btn.hasAttribute('data-req-reset')) {
            change({}, true);
            search?.focus({ preventScroll: true });
        } else if (d.reqEdge) { focusRowAt(d.reqEdge === 'first' ? 0 : filtered.length - 1); }
        else if (btn.id === 'reqToList') { $('#req-ledger-heading')?.focus(); }
        else if (btn.id === 'reqRestoreBtn') { doc.getElementById('refreshBtn')?.click(); }
        else if (btn.id === 'reqExportCsvBtn') { void copy(); }
        else if (btn.id === 'reqDownloadCsvBtn') { download(); }
    }

    function onKey(event: KeyboardEvent): void {
        const el = event.target instanceof Element ? event.target : null;
        if (!el || composing || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) { return; }
        const bucket = el.closest<SVGRectElement>('[data-req-bucket]');
        const activate = event.key === 'Enter' || event.key === ' ';
        if (bucket) {
            if (activate) { event.preventDefault(); selectBucket(bucket); }
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
                event.preventDefault();
                const hits = [...root.querySelectorAll<SVGRectElement>('[data-req-bucket]')];
                const next = event.key === 'Home' ? hits[0] : event.key === 'End' ? hits.at(-1)
                    : hits[hits.indexOf(bucket) + (event.key === 'ArrowLeft' ? -1 : 1)];
                next?.focus();
            }
            return;
        }
        const row = el.closest<HTMLElement>('[data-open-wf]');
        if (row?.dataset.openWf) {
            const i = Number(row.dataset.rowIdx);
            const pageLen = Math.max(1, Math.floor((scroller?.clientHeight || 300) / requestRowHeight(width)) - 1);
            const positions: Record<string, number> = {
                ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: filtered.length - 1,
                PageUp: i - pageLen, PageDown: i + pageLen,
            };
            // Native buttons dispatch their own click (Space on keyup). Only synthesize it for a restored row.
            if (activate && el === row) { event.preventDefault(); row.click(); }
            else if (Object.hasOwn(positions, event.key)) {
                event.preventDefault();
                focusRowAt(Math.min(filtered.length - 1, Math.max(0, positions[event.key])));
            }
        }
    }

    function purgeMask(): void {
        generation++;
        // A host display projection is scoped to its snapshot. Explicit re-masking revokes
        // it immediately, including options, searches, island, chart tags and the open drawer.
        const hadDisplay = allRows.some(row => !!row.display);
        const keep = !hadDisplay && filter.lentFilter?.dim === 'agent' && /^s:\d+$/.test(filter.lentFilter.value)
            ? filter.lentFilter : null;
        reviewScope ||= hasScope(!!keep);
        privacyMasked = true;
        feedbackSeq++;
        feedback('');
        composing = false;
        filter = { lentFilter: keep };
        parentBucket = undefined;
        scrollTop = 0;
        if (search) { search.value = ''; search.defaultValue = ''; }
        lastHtml.clear();
        allRows = prepareRequestLedgerRows(allRows.map(r => ({ ...r, display: undefined })), true);
        const island = $<HTMLTemplateElement>('#acmRequestsRowsJson');
        if (island?.content) { island.content.textContent = ''; }
        if (drawer?.dataset.drawerKind === 'request') { doc.getElementById('acmPersistentDrawerCloseBtn')?.click(); }
        markRow(null);
    }

    function anchor(): { key?: string; offset: number } {
        const h = requestRowHeight(width);
        const top = scroller?.clientHeight ? scroller.scrollTop : scrollTop;
        const i = Math.floor(top / h);
        const row = filtered[i];
        return { key: top || activeId ? row?.callKey || row?.id : undefined, offset: (top - i * h) / h };
    }

    function restore(saved: ReturnType<typeof anchor>): void {
        if (saved.key) {
            const idx = filtered.findIndex(r => (r.callKey || r.id) === saved.key);
            const h = requestRowHeight(width);
            scrollTop = idx < 0 ? Math.min(scrollTop, Math.max(0, (filtered.length - 1) * h)) : (idx + saved.offset) * h;
        }
    }

    function captureView() {
        const scope = generation;
        const original = filter;
        const review = reviewScope;
        const parent = parentBucket;
        const position = anchor();
        return (requiredId?: string) => {
            if (disposed || generation !== scope) { return false; }
            const now = original.nowMs ?? Date.now();
            const rows = filterAndSortRequests(allRows, { ...original, nowMs: now }, tariffs, speedMetricMode);
            if (requiredId && !rows.some(r => r.id === requiredId)) { return false; }
            filter = original;
            reviewScope = review;
            parentBucket = parent;
            projectionTime = now;
            filtered = rows;
            composing = false;
            feedbackSeq++;
            feedback('');
            scrollTop = 0;
            restore(position);
            render(true);
            return true;
        };
    }

    function updateRows(next: readonly RequestLedgerRow[], opts: Parameters<RequestsVirtualizerHandle['updateRows']>[1]): void {
        const remask = opts?.privacyMasked === true && !privacyMasked;
        if (remask) { purgeMask(); }
        privacyMasked = opts?.privacyMasked ?? privacyMasked;
        copyRegister = opts?.copyRegister ?? copyRegister;
        if (opts?.speedMetricMode !== undefined) {
            speedMetricMode = opts.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
        }
        usePatterns = opts?.usePatterns ?? usePatterns;
        if (opts?.currency !== undefined) { currency = opts.currency; }
        if (opts && 'tariffs' in opts) { tariffs = opts.tariffs; }
        historyState = opts?.historyState;
        allRows = prepareRequestLedgerRows(next, privacyMasked);
        refresh(!remask);
    }

    // A time boundary can expire an open request. A speed change can reorder the list
    // and invalidate a copied CSV. Apply the same checks on all three update paths.
    function refresh(keepAnchor = true): void {
        const saved = keepAnchor ? anchor() : null;
        recompute();
        if (saved) { restore(saved); }
        render(true);
        const manual = $<HTMLTextAreaElement>('#reqFeedback textarea');
        if (manual && manual.value !== exportFullCsv().csv) {
            feedback(tBi('Requests changed. Copy again for the current selection.', '请求已更新，请重新复制。'));
        }
        if (activeId && drawer?.dataset.drawerKind === 'request' && !drawer.hidden) {
            if (filtered.some(r => r.id === activeId && r.sessionHandle === activeSession)) { openRow(activeId); }
            else { doc.getElementById('acmPersistentDrawerCloseBtn')?.click(); }
        }
    }

    // A virtual list is one Tab stop. Arrow keys move within it, and Tab exits even
    // when navigating a ledger containing thousands of rows.
    function rove(target: HTMLElement | SVGElement | null, host = body): void {
        if (!target || target.tabIndex === 0) { return; }
        const old = host?.querySelector<HTMLElement>('[tabindex="0"]');
        if (old) { old.tabIndex = -1; }
        target.tabIndex = 0;
    }
    const onFocus = (event: FocusEvent) => {
        const el = event.target;
        if (!(el instanceof HTMLElement) || !body?.contains(el)) { return; }
        lastRovedIdx = -1;
        rove(el);
        // Escape after a whole-row click restores the tr. Tab must leave it, then re-enter at the button.
        if (el.dataset.openWf) { el.addEventListener('blur', () => rove(el.querySelector('button')), { once: true }); }
    };
    const onScroll = () => {
        if (doc && !scroller?.clientHeight) { return; }
        scrollTop = scroller?.scrollTop || 0;
        renderRows(false);
        if (doc && body && !body.contains(doc.activeElement)) {
            const nextIdx = Math.ceil(scrollTop / requestRowHeight(width));
            if (nextIdx !== lastRovedIdx) {
                lastRovedIdx = nextIdx;
                rove(rowButton(nextIdx));
            }
        }
    };
    const onStart = () => { composing = true; };
    const onInput = () => {
        if (search && !composing && (filter.searchQuery || '') !== search.value) { change({ searchQuery: search.value }); }
    };
    const onEnd = () => { composing = false; onInput(); };
    const onChange = (ev: Event) => {
        const input = ev.target as HTMLSelectElement | HTMLInputElement | null;
        if (!input || !Object.hasOwn(picker, input.id)) { return; }
        const key = picker[input.id as keyof typeof picker];
        change({ [key]: input.value });
    };
    function listen<K extends keyof HTMLElementEventMap>(
        host: HTMLElement | null | undefined, type: K, fn: (e: HTMLElementEventMap[K]) => void,
    ): void {
        host?.addEventListener(type, fn, { passive: type === 'scroll' });
        cleanups.push(() => host?.removeEventListener(type, fn));
    }
    for (const type of ['pointerover', 'pointerleave', 'focusin', 'focusout'] as const) {
        listen(chart, type, onPreview);
    }
    listen(root, 'click', onClick);
    listen(root, 'keydown', onKey);
    listen(root, 'focusin', onFocus);
    // Relative ranges end at "now". Unchanged polls are skipped upstream, so slide the window on a clock.
    if (doc) {
        const clock = setInterval(() => {
            const range = filter.timeRange ?? 'all';
            if (disposed || composing || range === 'all' || range === 'custom' || filter.nowMs !== undefined) { return; }
            refresh();
        }, RELATIVE_RANGE_REFRESH_MS);
        cleanups.push(() => clearInterval(clock));
    }
    listen(root, 'change', onChange);
    listen(scroller, 'scroll', onScroll);
    listen(search, 'input', onInput);
    listen(search, 'compositionstart', onStart);
    listen(search, 'compositionend', onEnd);
    listen(drawer, 'click', onDrawerClick);

    if (typeof ResizeObserver !== 'undefined' && chart) {
        const observer = new ResizeObserver(() => {
            const nextWidth = page.clientWidth;
            // A collapsed chart has zero width. The ledger still needs its new row height.
            const nextChart = chart.clientWidth || chartWidth;
            if (disposed || !nextWidth || (start >= 0 && nextWidth === width && nextChart === chartWidth)) { return; }
            const saved = anchor();
            width = nextWidth;
            chartWidth = nextChart;
            restore(saved);
            render(start < 0);
        });
        observer.observe(page);
        observer.observe(chart);
        cleanups.push(() => observer.disconnect());
    }
    if (typeof MutationObserver !== 'undefined' && drawer) {
        const observer = new MutationObserver(() => {
            if (!activeId || (!drawer.hidden && drawer.dataset.drawerKind === 'request')) { return; }
            const previous = activeId;
            markRow(null);
            lastHtml.delete('drawer');
            // The hidden close button can still own focus when a virtualized trigger is gone.
            if (drawer.hidden && (doc.activeElement === doc.body || drawer.contains(doc.activeElement)) && page.clientWidth > 0) {
                const idx = filtered.findIndex(r => r.id === previous);
                if (idx >= 0) { focusRowAt(idx); }
                else { $('#req-ledger-heading')?.focus({ preventScroll: true }); }
            }
        });
        observer.observe(drawer, { attributes: true, attributeFilter: ['hidden', 'data-drawer-kind'] });
        cleanups.push(() => observer.disconnect());
    }
    if (typeof MutationObserver !== 'undefined' && doc?.body) {
        const observer = new MutationObserver(() => {
            const d = doc.body.dataset;
            if (d.copyRegister === 'technical' || d.copyRegister === 'plain') { copyRegister = d.copyRegister; }
            if (d.a11yPattern) { usePatterns = d.a11yPattern === 'true'; }
            render(true);
            if (activeId && drawer?.dataset.drawerKind === 'request') { openRow(activeId); }
        });
        observer.observe(doc.body, { attributes: true, attributeFilter: ['data-view-lang', 'data-copy-register', 'data-a11y-pattern', 'data-hide-hover-tips'] });
        cleanups.push(() => observer.disconnect());
    }

    syncLanguage();
    recompute();
    // Keep the host's initial window until a hidden ledger has a measurable chart.
    if (reviewScope || !allRows.length || !chart || page.clientWidth || typeof ResizeObserver === 'undefined') { render(true); }
    return {
        updateRows,
        captureView,
        hasScope,
        syncScroll,
        setFilter: change,
        setSpeedMetricMode(mode) {
            if (mode === speedMetricMode || disposed) { return; }
            speedMetricMode = mode;
            refresh();
        },
        setLentFilter(lentFilter) { change({ lentFilter }); },
        resetAllFilters() { change({}, true); },
        setPrivacyMasked(masked) {
            if (masked) { purgeMask(); }
            else { privacyMasked = false; }
            recompute();
            render(true);
        },
        exportFullCsv,
        getFilteredRows: () => filtered,
        getMountedRowCount: () => mounted,
        pricingTarget() {
            const editor = doc.getElementById('usagePricing');
            if (!editor) { return null; }
            const help = editor.querySelector<HTMLElement>('.prc-unit-note') || editor.querySelector('summary');
            let key = '';
            for (const row of filtered) {
                if (row.isPriceableUnpriced === false || resolveRequestRowCost(row, tariffs).reason !== 'unpriced') { continue; }
                const model = row.responseModel || row.model;
                if (!model || model === 'unknown' || row.timestampMs === null || (key && key !== model)) { return help; }
                key = model;
            }
            const matches = [...editor.querySelectorAll<HTMLInputElement>('.pricing-input[data-field="input"]:enabled')]
                .filter(input => input.dataset.model === key);
            return key && matches.length === 1 ? matches[0] : help;
        },
        focusRowById(rowId) {
            const index = filtered.findIndex(r => r.id === rowId);
            return focusRowAt(index < 0 ? filtered.findIndex(r => r.callKey === rowId) : index);
        },
        dispose() {
            disposed = true;
            feedbackSeq++;
            for (const cleanup of cleanups) { cleanup(); }
            lastHtml.clear();
            filter = {};
            filtered = [];
            allRows = [];
        },
    };
}

export {
    buildRequestsChartSvg,
    buildRequestsExportCsv,
    buildRequestsLeaderboardHtml,
    buildRequestWaterfallDrawerHtml,
    computeVirtualRowsSlice,
    filterAndSortRequests,
    renderRequestsVirtualRowsHtml,
    summarizeFilteredRequests,
};

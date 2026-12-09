// ─── Browser Requests Virtualizer & Keyed Filter Controller (`CC-37` / `ISS-050`) ──
// Compiled under `tsconfig.client.json` (`lib: ["ES2022", "DOM", "DOM.Iterable"]`).
// Maintains `<= 60` mounted DOM `<tr>` rows across `2,500+` calls, preserves active CJK IME
// composition and `(anchorCallKey, offsetPx)` scroll position across 4s polling updates,
// stores strictly opaque handles in lent filters, and purges/re-renders immediately on
// `privacyMasked` transitions (`TOS-12` / `ISS-024`).

import type { CurrencyInput as CurrencyInputLike } from '../../core/currency';
import {
    buildRequestsChartSvg,
    buildRequestsExportCsv,
    buildRequestsLeaderboardHtml,
    buildRequestWaterfallDrawerHtml,
    computeVirtualRowsSlice,
    filterAndSortRequests,
    renderRequestsVirtualRowsHtml,
    REQUESTS_VIRTUAL_ROW_HEIGHT_PX,
    summarizeFilteredRequests,
    type CopyRegisterMode,
    type RequestChartStyle,
    type RequestFilterState,
    type RequestLeaderboardDimension,
    type RequestLedgerRow,
    type RequestLentFilter,
    type RequestMetricMode,
    type RequestModelTariff,
    type RequestSortColumn,
    type RequestSortDirection,
    type RequestStatusFilter,
    type RequestTimeRange,
} from '../../webview-requests-tab';

export interface RequestsVirtualizerControllerOptions {
    readonly container: HTMLElement;
    readonly initialRows?: readonly RequestLedgerRow[];
    readonly tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    readonly currency?: CurrencyInputLike;
    readonly privacyMasked?: boolean;
    readonly copyRegister?: CopyRegisterMode;
    readonly usePatterns?: boolean;
    readonly onOpenWaterfallDrawer?: (row: RequestLedgerRow, triggerSelector: string, drawerHtml: string) => void;
    readonly onExportCsv?: (csvData: { rowCount: number; csv: string; previewCsv: string }) => void;
}

export interface RequestsVirtualizerHandle {
    updateRows(rows: readonly RequestLedgerRow[], options?: {
        privacyMasked?: boolean;
        copyRegister?: CopyRegisterMode;
        usePatterns?: boolean;
        currency?: CurrencyInputLike;
        tariffs?: Readonly<Record<string, RequestModelTariff | null>>;
    }): void;
    setFilter(patch: Partial<RequestFilterState>): void;
    setLentFilter(lent: RequestLentFilter | null): void;
    resetAllFilters(): void;
    setPrivacyMasked(masked: boolean): void;
    exportFullCsv(): { rowCount: number; csv: string; previewCsv: string };
    getFilteredRows(): readonly RequestLedgerRow[];
    getMountedRowCount(): number;
    focusRowById(rowId: string): boolean;
    dispose(): void;
}

export function mountRequestsVirtualizer(options: RequestsVirtualizerControllerOptions): RequestsVirtualizerHandle {
    const root = options.container;
    let allRows: readonly RequestLedgerRow[] = options.initialRows ?? [];
    let tariffs = options.tariffs;
    let currency = options.currency;
    let privacyMasked = Boolean(options.privacyMasked);
    let copyRegister: CopyRegisterMode = options.copyRegister ?? 'plain';
    let usePatterns = Boolean(options.usePatterns);

    let metric: RequestMetricMode = 'tokens';
    let chartStyle: RequestChartStyle = 'bar';
    let leaderDim: RequestLeaderboardDimension = 'model';
    let activeWaterfallRowId: string | null = null;
    let isImeComposing = false;
    let scrollTopPx = 0;

    let filter: RequestFilterState = {
        timeRange: 'all',
        sourceFilter: 'all',
        workspaceFilter: 'all',
        sessionFilter: 'all',
        modelFilter: 'all',
        statusFilter: 'all',
        lentFilter: null,
        searchQuery: '',
        sortCol: 'time',
        sortDir: 'desc',
    };

    let filteredCache: RequestLedgerRow[] = filterAndSortRequests(allRows, filter, tariffs);
    let lastMountedDomRows = 0;
    const cleanups: Array<() => void> = [];

    const getViewportWidth = (): number =>
        (typeof window !== 'undefined' && window.innerWidth > 0)
            ? window.innerWidth
            : (root.clientWidth || 1024);

    const recomputeFiltered = (): void => {
        filteredCache = filterAndSortRequests(allRows, filter, tariffs);
    };

    const renderRowsOnly = (): void => {
        const tbody = root.querySelector<HTMLTableSectionElement>('#reqListBody');
        if (!tbody) {
            return;
        }
        const vpW = getViewportWidth();
        const virtual = renderRequestsVirtualRowsHtml(filteredCache, {
            scrollTopPx,
            viewportWidthPx: vpW,
            currency,
            privacyMasked,
            copyRegister,
            activeWaterfallRowId,
            tariffs,
        });
        tbody.innerHTML = virtual.tbodyHtml;
        lastMountedDomRows = tbody.querySelectorAll('tr').length;

        const readout = root.querySelector<HTMLElement>('#reqCountReadout');
        if (readout) {
            readout.setAttribute('data-mounted-rows', String(virtual.mountedDataRows));
            readout.setAttribute('data-total-dom-rows', String(lastMountedDomRows));
            readout.textContent = filteredCache.length === 0
                ? `0 / ${allRows.length.toLocaleString()}`
                : `${virtual.startIdx + 1}–${virtual.endIdx} / ${filteredCache.length.toLocaleString()} (${virtual.mountedDataRows} rows)`;
        }
    };

    const renderAnalyticsAndRows = (): void => {
        recomputeFiltered();
        const chartHost = root.querySelector<HTMLElement>('#reqChartSvgHost');
        if (chartHost) {
            const hostW = chartHost.clientWidth || (getViewportWidth() < 640 ? 304 : 620);
            chartHost.innerHTML = buildRequestsChartSvg(filteredCache, {
                hostWidthPx: hostW,
                metric,
                chartStyle,
                timeRange: filter.timeRange,
                usePatterns,
                currency,
                tariffs,
            });
        }
        const lbHost = root.querySelector<HTMLElement>('#reqLeaderboardHost');
        if (lbHost) {
            const tmp = document.createElement('div');
            tmp.innerHTML = buildRequestsLeaderboardHtml(filteredCache, {
                leaderDim,
                lentFilter: filter.lentFilter,
                privacyMasked,
                copyRegister,
            });
            const nextLb = tmp.firstElementChild;
            if (nextLb) {
                lbHost.replaceWith(nextLb);
            }
        }
        const sum = summarizeFilteredRequests(filteredCache, allRows.length, tariffs);
        const volEl = root.querySelector<HTMLElement>('[data-req-kpi-vol]');
        if (volEl) {
            volEl.textContent = sum.totalTok >= 1_000_000
                ? `${(sum.totalTok / 1_000_000).toFixed(2)}M`
                : sum.totalTok >= 1_000
                    ? `${(sum.totalTok / 1_000).toFixed(1)}K`
                    : String(sum.totalTok);
        }
        const cntEl = root.querySelector<HTMLElement>('[data-req-kpi-cnt]');
        if (cntEl) {
            cntEl.textContent = `${sum.count.toLocaleString()} / ${sum.totalAvailableCount.toLocaleString()}`;
        }
        const reuseEl = root.querySelector<HTMLElement>('[data-req-kpi-reuse]');
        if (reuseEl) {
            reuseEl.textContent = sum.reuseDisplay;
        }
        renderRowsOnly();
    };

    const openRowWaterfall = (rowId: string): void => {
        const target = filteredCache.find((r) => r.id === rowId) ?? allRows.find((r) => r.id === rowId);
        if (!target) {
            return;
        }
        activeWaterfallRowId = target.id;
        const triggerSel = `#reqListBody [data-open-wf="${target.id.replace(/"/g, '\\"')}"]`;
        const drawerHtml = buildRequestWaterfallDrawerHtml(target, {
            copyRegister,
            privacyMasked,
            currency,
            tariffs,
        });
        renderRowsOnly();
        options.onOpenWaterfallDrawer?.(target, triggerSel, drawerHtml);
    };

    // Event delegation on container (preserves static search input & IME state!)
    const scroller = root.querySelector<HTMLElement>('#requestsVirtualScroller');
    if (scroller) {
        const onScroll = (): void => {
            scrollTopPx = scroller.scrollTop;
            renderRowsOnly();
        };
        scroller.addEventListener('scroll', onScroll, { passive: true });
        cleanups.push(() => scroller.removeEventListener('scroll', onScroll));
    }

    const searchInput = root.querySelector<HTMLInputElement>('#reqSearchInput');
    if (searchInput) {
        const onCompStart = (): void => { isImeComposing = true; };
        const onCompEnd = (): void => {
            isImeComposing = false;
            filter = { ...filter, searchQuery: searchInput.value };
            scrollTopPx = 0;
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
        };
        const onInput = (): void => {
            if (isImeComposing) { return; }
            filter = { ...filter, searchQuery: searchInput.value };
            scrollTopPx = 0;
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
        };
        searchInput.addEventListener('compositionstart', onCompStart);
        searchInput.addEventListener('compositionend', onCompEnd);
        searchInput.addEventListener('input', onInput);
        cleanups.push(() => {
            searchInput.removeEventListener('compositionstart', onCompStart);
            searchInput.removeEventListener('compositionend', onCompEnd);
            searchInput.removeEventListener('input', onInput);
        });
    }

    const onClick = (ev: MouseEvent): void => {
        const targetEl = ev.target instanceof Element ? ev.target : null;
        if (!targetEl) { return; }

        const rowTr = targetEl.closest<HTMLElement>('[data-open-wf]');
        if (rowTr) {
            const sel = typeof window !== 'undefined' && window.getSelection ? String(window.getSelection()) : '';
            if (sel.length === 0 && rowTr.dataset.openWf) {
                openRowWaterfall(rowTr.dataset.openWf);
            }
            return;
        }

        const metricBtn = targetEl.closest<HTMLElement>('[data-req-m]');
        if (metricBtn?.dataset.reqM) {
            metric = metricBtn.dataset.reqM as RequestMetricMode;
            root.querySelectorAll<HTMLElement>('[data-req-m]').forEach((b) =>
                b.setAttribute('aria-pressed', b.dataset.reqM === metric ? 'true' : 'false'));
            renderAnalyticsAndRows();
            return;
        }

        const styleBtn = targetEl.closest<HTMLElement>('[data-req-s]');
        if (styleBtn?.dataset.reqS) {
            chartStyle = styleBtn.dataset.reqS as RequestChartStyle;
            root.querySelectorAll<HTMLElement>('[data-req-s]').forEach((b) =>
                b.setAttribute('aria-pressed', b.dataset.reqS === chartStyle ? 'true' : 'false'));
            renderAnalyticsAndRows();
            return;
        }

        const statusBtn = targetEl.closest<HTMLElement>('[data-req-f]');
        if (statusBtn?.dataset.reqF) {
            filter = { ...filter, statusFilter: statusBtn.dataset.reqF as RequestStatusFilter };
            scrollTopPx = 0;
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
            return;
        }

        const sortBtn = targetEl.closest<HTMLElement>('[data-req-sort]');
        if (sortBtn?.dataset.reqSort) {
            const col = sortBtn.dataset.reqSort as RequestSortColumn;
            const nextDir: RequestSortDirection = filter.sortCol === col && filter.sortDir === 'desc' ? 'asc' : 'desc';
            filter = { ...filter, sortCol: col, sortDir: nextDir };
            scrollTopPx = 0;
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
            return;
        }

        const lbDimBtn = targetEl.closest<HTMLElement>('[data-lb-dim]');
        if (lbDimBtn?.dataset.lbDim) {
            leaderDim = lbDimBtn.dataset.lbDim as RequestLeaderboardDimension;
            renderAnalyticsAndRows();
            return;
        }

        const lbPickBtn = targetEl.closest<HTMLElement>('[data-lb-pick]');
        if (lbPickBtn?.dataset.lbPick) {
            const val = lbPickBtn.dataset.lbPick;
            const isSame = filter.lentFilter && filter.lentFilter.dim === leaderDim && filter.lentFilter.value === val;
            filter = { ...filter, lentFilter: isSame ? null : { dim: leaderDim, value: val } };
            scrollTopPx = 0;
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
            return;
        }

        if (targetEl.closest('#clearLentFilterBtn')) {
            filter = { ...filter, lentFilter: null };
            scrollTopPx = 0;
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
            return;
        }

        if (targetEl.closest('#reqResetFiltersBtn')) {
            handle.resetAllFilters();
            return;
        }

        if (targetEl.closest('#reqExportCsvBtn')) {
            const csvData = handle.exportFullCsv();
            options.onExportCsv?.(csvData);
        }
    };

    const onKeyDown = (ev: KeyboardEvent): void => {
        if (ev.key !== 'Enter' && ev.key !== ' ') { return; }
        const targetEl = ev.target instanceof Element ? ev.target : null;
        const rowTr = targetEl?.closest<HTMLElement>('[data-open-wf]');
        if (rowTr && rowTr === targetEl && rowTr.dataset.openWf) {
            ev.preventDefault();
            openRowWaterfall(rowTr.dataset.openWf);
        }
    };

    root.addEventListener('click', onClick);
    root.addEventListener('keydown', onKeyDown);
    cleanups.push(() => {
        root.removeEventListener('click', onClick);
        root.removeEventListener('keydown', onKeyDown);
    });

    renderRowsOnly();

    const handle: RequestsVirtualizerHandle = {
        updateRows(nextRows, nextOpts) {
            // Preserve scroll anchor `(anchorCallKey, offsetPx)` across 4s polling pulses
            const sliceBefore = computeVirtualRowsSlice(filteredCache.length, scrollTopPx);
            const anchorRow = filteredCache[sliceBefore.startIdx];
            const anchorKey = anchorRow ? (anchorRow.callKey || anchorRow.id) : null;
            const anchorOffset = scrollTopPx - sliceBefore.startIdx * REQUESTS_VIRTUAL_ROW_HEIGHT_PX;

            allRows = nextRows;
            if (nextOpts?.privacyMasked !== undefined) { privacyMasked = nextOpts.privacyMasked; }
            if (nextOpts?.copyRegister !== undefined) { copyRegister = nextOpts.copyRegister; }
            if (nextOpts?.usePatterns !== undefined) { usePatterns = nextOpts.usePatterns; }
            if (nextOpts?.currency !== undefined) { currency = nextOpts.currency; }
            if (nextOpts?.tariffs !== undefined) { tariffs = nextOpts.tariffs; }

            recomputeFiltered();
            if (anchorKey) {
                const newIdx = filteredCache.findIndex((r) => (r.callKey || r.id) === anchorKey);
                if (newIdx >= 0) {
                    scrollTopPx = Math.max(0, newIdx * REQUESTS_VIRTUAL_ROW_HEIGHT_PX + anchorOffset);
                    if (scroller) {
                        scroller.scrollTop = scrollTopPx;
                    }
                }
            }
            renderAnalyticsAndRows();
        },
        setFilter(patch) {
            filter = { ...filter, ...patch };
            scrollTopPx = 0;
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
        },
        setLentFilter(lent) {
            filter = { ...filter, lentFilter: lent };
            scrollTopPx = 0;
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
        },
        resetAllFilters() {
            filter = {
                timeRange: 'all' as RequestTimeRange,
                sourceFilter: 'all',
                workspaceFilter: 'all',
                sessionFilter: 'all',
                modelFilter: 'all',
                statusFilter: 'all',
                lentFilter: null,
                searchQuery: '',
                sortCol: 'time',
                sortDir: 'desc',
            };
            scrollTopPx = 0;
            if (searchInput && !isImeComposing) { searchInput.value = ''; }
            if (scroller) { scroller.scrollTop = 0; }
            renderAnalyticsAndRows();
        },
        setPrivacyMasked(masked) {
            // Live Mask-Transition Invalidation (`TOS-12` / `ISS-024`): immediately re-renders rows,
            // leaderboard, and any open waterfall drawer with real redacted strings!
            privacyMasked = Boolean(masked);
            renderAnalyticsAndRows();
            if (activeWaterfallRowId) {
                const activeRow = filteredCache.find((r) => r.id === activeWaterfallRowId)
                    ?? allRows.find((r) => r.id === activeWaterfallRowId);
                if (activeRow) {
                    const triggerSel = `#reqListBody [data-open-wf="${activeRow.id.replace(/"/g, '\\"')}"]`;
                    options.onOpenWaterfallDrawer?.(
                        activeRow,
                        triggerSel,
                        buildRequestWaterfallDrawerHtml(activeRow, { copyRegister, privacyMasked, currency, tariffs }),
                    );
                }
            }
        },
        exportFullCsv() {
            recomputeFiltered();
            return buildRequestsExportCsv(filteredCache, { privacyMasked, copyRegister, tariffs });
        },
        getFilteredRows() {
            return filteredCache;
        },
        getMountedRowCount() {
            return lastMountedDomRows;
        },
        focusRowById(rowId) {
            const idx = filteredCache.findIndex((r) => r.id === rowId || r.callKey === rowId);
            if (idx < 0) {
                return false;
            }
            scrollTopPx = Math.max(0, idx * REQUESTS_VIRTUAL_ROW_HEIGHT_PX - REQUESTS_VIRTUAL_ROW_HEIGHT_PX * 2);
            if (scroller) {
                scroller.scrollTop = scrollTopPx;
            }
            renderRowsOnly();
            const rowEl = root.querySelector<HTMLElement>(`#reqListBody [data-open-wf="${filteredCache[idx].id.replace(/"/g, '\\"')}"]`);
            if (rowEl) {
                rowEl.focus();
                return true;
            }
            return false;
        },
        dispose() {
            while (cleanups.length > 0) {
                const fn = cleanups.pop();
                try { fn?.(); } catch { /* ignore */ }
            }
        },
    };

    return handle;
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

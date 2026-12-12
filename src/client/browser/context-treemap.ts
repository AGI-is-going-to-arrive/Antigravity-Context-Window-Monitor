/** Context interactions are scoped to one projected session, in memory only. */
import {
    buildCtxInspectorDrawerHtml, type ContentPartitionKey, type CtxInspectorDrawerData,
} from '../../core/ctx-inspector-drawer';
import { isLanguage, setLanguageInMemory, tBi } from '../../i18n-core';
import { esc } from '../../webview-helpers';
import { stableSession } from '../../webview-sessions-data';
import { CONTEXT_PAGE_SIZE, lastCompressionIndex, renderHistory, type ContextPoint } from '../../webview-context-history';
import type { PersistentDrawerController } from './drawer-shell';

type View = 'ring' | 'map' | 'grid';

export interface ContextTabClientOptions {
    readonly container: HTMLElement;
    readonly drawer?: PersistentDrawerController;
    readonly onRequestItemPreview?: (
        itemId: string, pageIndex: number, signal: AbortSignal,
    ) => Promise<CtxInspectorDrawerData | null>;
    readonly onVizModeChange?: (mode: View) => void;
    readonly onOpenRequest?: (sessionHandle: string, requestId: string) => boolean;
    readonly onDeferredPatch?: (html: string) => void;
}

export interface ContextTabClientController {
    syncHoverTips(): void;
    setVizMode(mode: View): void;
    setPartitionFilter(partition: string | null): void;
    applySearchFilter(query: string): void;
    openItemInspector(itemId: string, trigger?: HTMLElement | null, pageIndex?: number): Promise<void>;
    selectRequest(requestId: string): boolean;
    patchInPlace(nextHtml: string): boolean;
    dispose(): void;
}

export function mountContextTabController(options: ContextTabClientOptions): ContextTabClientController {
    const { container, drawer } = options;
    const doc = container.ownerDocument;
    const find = <T extends HTMLElement = HTMLElement>(selector: string) => container.querySelector<T>(selector);
    const all = (selector: string) => Array.from(container.querySelectorAll<HTMLElement>(selector));
    const root = () => find('.ctx-v2-tab');
    function sameScope(a?: DOMStringMap, b?: DOMStringMap) {
        return !!a && !!b && stableSession(a.sessionHandle) && a.sessionHandle === b.sessionHandle
            && a.ctxLocal === b.ctxLocal && a.ctxMasked === b.ctxMasked;
    }
    let points: ContextPoint[] = [];
    let selected = '';
    const initialView = root()?.dataset.ctxViz;
    let mode: View = initialView === 'grid' || initialView === 'map' ? initialView : 'ring';
    let category = '';
    let query = '';
    let sort = 'desc';
    let expanded = false;
    let composing: HTMLInputElement | null = null;
    let pending: string | undefined;
    let disposed = false;

    function syncLanguage() {
        const language = doc.body.dataset.viewLang || doc.body.dataset.lang;
        if (isLanguage(language)) { setLanguageInMemory(language); }
    }

    // Derive native tips from accessible names, including the legend shared by all 400 cells.
    function syncHoverTips(scope = container) {
        const enabled = doc.body.dataset.hideHoverTips !== 'true';
        const labels = new Map(Array.from(scope.querySelectorAll<HTMLElement>('.ctx-v2-legend-btn'),
            el => [el.dataset.partitionKey, el.getAttribute('aria-label')]));
        for (const el of scope.querySelectorAll<HTMLElement>('[data-ctx-point],[data-ctx-nav],.wf-cell')) {
            const label = enabled && (el.getAttribute('aria-label') || labels.get(el.dataset.partitionKey));
            if (label) { el.title = label; }
            else { el.removeAttribute('title'); }
        }
    }

    function loadPoints(initial = false) {
        syncHoverTips();
        const template = find<HTMLTemplateElement>('#ctxRequestPoints');
        points = [];
        try {
            const data = JSON.parse(template?.content.textContent || '[]');
            if (Array.isArray(data)) { points = data; }
        } catch { /* A malformed snapshot must not retain the previous series. */ }
        const last = points.at(-1)?.id;
        if (initial) { selected = find('#ctxOpenRequest')?.dataset.ctxRequest ?? ''; }
        if ((initial && selected === last) || !points.some(p => p.id === selected)) { selected = ''; }
    }

    function revealPoint() {
        const track = find('.cx-bars');
        const el = find('.cx-point[aria-pressed=true]');
        if (!track || !el) { return; }
        const edge = el.getBoundingClientRect();
        const bounds = track.getBoundingClientRect();
        if (edge.left < bounds.left || edge.right > bounds.right) {
            track.scrollLeft += edge.left - bounds.left - (bounds.width - edge.width) / 2;
        }
    }

    function selectRequest(requestId: string): boolean {
        const history = find('#ctxHistory');
        if (!history || !points.some(p => p.id === requestId)) { return false; }
        const scroll = find('.cx-bars')?.scrollLeft ?? 0;
        syncLanguage();
        selected = requestId;
        history.innerHTML = renderHistory(points, selected);
        syncHoverTips(history);
        const track = find('.cx-bars');
        if (track) { track.scrollLeft = scroll; }
        revealPoint();
        return true;
    }

    function moveTo(index: number, control?: string) {
        const point = points[Math.min(points.length - 1, Math.max(0, index))];
        if (!point || !selectRequest(point.id)) { return; }
        if (control === 'latest') { selected = ''; }
        const next = control && find(`[data-ctx-nav="${control}"]:not(:disabled)`);
        (next || find('.cx-point[aria-pressed=true]'))?.focus({ preventScroll: true });
    }

    function setVizMode(next: View) {
        mode = next;
        find('.ctx-v2-viz-card')?.setAttribute('data-ctx-viz-active', mode);
        root()?.setAttribute('data-ctx-viz', mode);
        find('#ctxRingStage')?.toggleAttribute('hidden', mode !== 'ring');
        find('#ctxTreemapStage')?.toggleAttribute('hidden', mode !== 'map');
        find('#ctxWaffleStage')?.toggleAttribute('hidden', mode !== 'grid');
        for (const button of all('[data-ctx-viz-mode]')) {
            button.setAttribute('aria-pressed', String(button.dataset.ctxVizMode === mode));
        }
    }

    function filterRows() {
        const needle = query.trim().toLowerCase();
        let count = 0;
        for (const row of all('tr[data-ctx-explorer-row]')) {
            const matched = (!category || row.dataset.partitionKey === category)
                && (!needle || [row.dataset.title, row.querySelector('.cx-cat-name')?.textContent].join(' ').toLowerCase().includes(needle));
            if (matched) { count++; }
            row.hidden = !matched || (!expanded && count > 8);
        }
        const more = find('#ctxShowAll');
        if (more) {
            more.hidden = count <= 8;
            more.setAttribute('aria-expanded', String(expanded));
            more.children[0].toggleAttribute('hidden', expanded);
            more.children[1].toggleAttribute('hidden', !expanded);
            more.querySelector('b')!.textContent = String(count);
        }
        const counter = find('#ctxMatchCount');
        if (counter) { counter.textContent = `${expanded ? count : Math.min(8, count)} / ${count}`; }
        find('#ctxNoMatch')?.toggleAttribute('hidden', count !== 0);
        find('[data-action="clearContextFilter"]')?.toggleAttribute('hidden', !query && !category);
    }

    function preview(key = category) {
        const stage = find('#ctxRingStage');
        if (!stage) { return; }
        if (key === stage.dataset.preview) { return; }
        stage.dataset.preview = key;
        const target = key || stage.dataset.largest;
        for (const button of all('[data-ctx-filter]')) {
            const active = button.dataset.ctxFilter === target;
            button.classList.toggle('cx-preview', active && !!key);
            if (active) {
                stage.querySelector('span')!.textContent = button.querySelector('span')!.textContent;
                stage.querySelector('b')!.textContent = button.lastElementChild!.textContent;
            }
        }
    }

    function onPreview(event: Event) {
        if (event instanceof PointerEvent && event.pointerType === 'touch') { return; }
        const target = event.target instanceof Element && event.target.closest<HTMLElement>('.cx-visual [data-partition-key]');
        if (!target) { return; }
        const leave = event.type.endsWith('out');
        const next = (event as PointerEvent | FocusEvent).relatedTarget;
        if (leave && next instanceof Node && target.contains(next)) { return; }
        if (!leave) { preview(target.dataset.partitionKey); return; }
        const focused = find('[data-ctx-filter]:focus-visible');
        preview(focused && focused !== target ? focused.dataset.ctxFilter : category);
    }

    function highlight() {
        for (const el of all('button[data-partition-key],.wf-cell,.tm-tile')) {
            const active = category === el.dataset.partitionKey;
            if (el.tagName === 'BUTTON') { el.setAttribute('aria-pressed', String(active)); }
            if (el.hasAttribute('aria-expanded')) { el.setAttribute('aria-expanded', String(active)); }
            el.classList.toggle('is-selected', active);
        }
        preview();
    }

    function setPartitionFilter(partition: string | null) {
        category = category === partition ? '' : partition || '';
        expanded = false;
        highlight();
        filterRows();
        resetScroll();
    }

    function resetScroll() {
        const table = find('.cx-table');
        if (table) { table.scrollTop = 0; }
    }

    function applySearchFilter(value: string) {
        query = value;
        const field = find<HTMLInputElement>('#ctxItemSearchInput');
        if (field && field.value !== query) { field.value = query; }
        expanded = false;
        filterRows();
        resetScroll();
    }

    function orderRows() {
        const body = find('#ctxExplorerTableBody');
        if (!body) { return; }
        const rows = all('tr[data-ctx-explorer-row]');
        rows.sort((a, b) => {
            const x = a.dataset;
            const y = b.dataset;
            const bySize = Number(y.tokens) - Number(x.tokens);
            switch (sort) {
                case 'asc': return -bySize;
                case 'title': return (x.title || '').localeCompare(y.title || '') || bySize;
                case 'category': return (a.querySelector('.cx-cat-name')?.textContent || '')
                    .localeCompare(b.querySelector('.cx-cat-name')?.textContent || '') || bySize;
                case 'step': return Number(x.step || Infinity) - Number(y.step || Infinity) || bySize;
                case 'bytes': return Number(y.bytes || -1) - Number(x.bytes || -1) || bySize;
                default: return bySize;
            }
        });
        body.append(...rows);
    }

    function rowFor(itemId: string) {
        return all('tr[data-ctx-explorer-row]').find(row => row.dataset.ctxItemId === itemId);
    }

    async function openItemInspector(itemId: string, trigger?: HTMLElement | null, pageIndex = 0, polling = false) {
        const row = rowFor(itemId);
        if (!drawer || !row || disposed) { return; }
        syncLanguage();
        const { title, partitionKey, tokens, step, bytes, measure, categoryTokens } = row.dataset;
        const limit = Number(root()?.dataset.ctxLimit);
        const masked = root()?.dataset.ctxMasked !== 'false' || root()?.dataset.ctxLocal !== 'true';
        const base: CtxInspectorDrawerData = {
            itemId, title: title || '', partitionKey: partitionKey as ContentPartitionKey,
            categoryKey: partitionKey, categoryLabel: row.querySelector('.cx-cat-name')?.textContent || '',
            tokens: Number(tokens), categoryTokens: Number(categoryTokens), estimated: measure !== 'exact',
            shareOfLimitPct: limit > 0 ? Number(tokens) / limit * 100 : null,
            diskBytes: bytes ? Number(bytes) : null, stepIndex: step ? Number(step) : null,
            privacyMasked: masked,
        };
        const key = `ctx-item:${itemId}`;
        const show = (data: CtxInspectorDrawerData, patch: boolean) => drawer.openOrPatch({
            key, kind: 'context', titleHtml: esc(base.title), trigger, bodyHtml: buildCtxInspectorDrawerHtml(data),
        }, { fromPollTick: patch });
        const hasPath = !!(row.dataset.targetPath || row.dataset.filePath);
        if (polling && hasPath && !masked) { return; }
        show(base, polling);
        if (masked || !hasPath || !options.onRequestItemPreview) { return; }
        const { signal, generation } = drawer.beginPreviewRequest();
        const loaded = await options.onRequestItemPreview(itemId, pageIndex, signal);
        if (disposed || !loaded || !drawer.isCurrentPreviewGeneration(generation)
            || drawer.getActiveKey() !== key || rowFor(itemId) !== row || loaded.privacyMasked) { return; }
        show({ ...loaded, ...base, pageIndex }, true);
    }

    function patchInPlace(nextHtml: string): boolean {
        if (disposed) { return false; }
        const previous = root()?.dataset;
        pending = undefined;
        if (composing) {
            // Only the same authorized search may delay a paint. A different
            // subject or an empty projection revokes the old controls now.
            const staging = doc.createElement('template');
            staging.innerHTML = nextHtml;
            const next = staging.content.querySelector<HTMLElement>('.ctx-v2-tab');
            if (doc.activeElement === composing && sameScope(previous, next?.dataset)
                && next?.querySelector('#ctxItemSearchInput')) {
                pending = nextHtml;
                return false;
            }
            composing = null;
        }
        const help = find<HTMLDetailsElement>('#ctxBasisHelp')?.open;
        const active = doc.activeElement;
        const focus = active instanceof HTMLElement && container.contains(active) ? active : null;
        const focusedPoint = focus?.dataset.ctxPoint !== undefined ? points[Number(focus.dataset.ctxPoint)]?.id : undefined;
        const search = focus instanceof HTMLInputElement ? focus : null;
        const start = search?.selectionStart;
        const end = search?.selectionEnd;
        const scroll = find('.cx-table')?.scrollTop ?? 0;
        const trackScroll = find('.cx-bars')?.scrollLeft ?? 0;
        const opened = drawer?.getActiveKind() === 'context' ? drawer.getActiveKey()?.slice('ctx-item:'.length) : null;
        const previousTitle = opened ? rowFor(opened)?.dataset.title : null;
        container.innerHTML = nextHtml;
        const changed = !sameScope(previous, root()?.dataset);
        if (changed) {
            if (search) { search.value = ''; }
            category = query = selected = '';
            expanded = false;
            sort = 'desc';
        }
        loadPoints();
        if (selected) { selectRequest(selected); }
        if (!all('[data-ctx-filter]').some(el => el.dataset.ctxFilter === category)) { category = ''; }
        const input = find<HTMLInputElement>('#ctxItemSearchInput');
        if (input) { input.value = query; }
        const sorter = find<HTMLSelectElement>('#ctxItemSort');
        if (sorter) {
            sorter.value = sort;
            if (!sorter.value) { sorter.value = sort = 'desc'; }
            if (sort !== 'desc') { orderRows(); }
        }
        setVizMode(mode);
        highlight();
        filterRows();
        if (opened) {
            if (changed || !rowFor(opened) || previousTitle !== rowFor(opened)?.dataset.title) {
                drawer?.close({ restoreFocus: false });
            } else {
                void openItemInspector(opened, null, 0, true);
            }
        }
        if (!changed) {
            if (help) { find('#ctxBasisHelp')?.setAttribute('open', ''); }
            const table = find('.cx-table');
            if (table) { table.scrollTop = scroll; }
            const bars = find('.cx-bars');
            if (bars) { bars.scrollLeft = trackScroll; }
            if (focus && (!doc.activeElement || doc.activeElement === doc.body)) {
                const data = focus.dataset;
                const attr = ['ctxVizMode', 'ctxNav', 'partitionKey', 'action'].find(key => key in data);
                const replacement = focus.id ? doc.getElementById(focus.id)
                    : focusedPoint ? all('.cx-point').find(el => points[Number(el.dataset.ctxPoint)]?.id === focusedPoint)
                    : data.settingKey ? all('button[data-setting-key]').find(el =>
                        el.dataset.settingKey === data.settingKey && el.dataset.settingValue === data.settingValue)
                    : attr && all('button').find(el => el.dataset[attr] === data[attr]);
                if (replacement && container.contains(replacement) && data.ctxRequest === replacement.dataset.ctxRequest) {
                    replacement.focus({ preventScroll: true });
                }
                if (input && search && start != null && end != null) { input.setSelectionRange(start, end); }
            }
        }
        revealPoint();
        return true;
    }


    function onClick(event: MouseEvent) {
        const el = event.target instanceof Element ? event.target.closest<HTMLElement>('button, [data-partition-key]') : null;
        if (!el || !container.contains(el)) { return; }
        const { ctxVizMode, ctxItemId, ctxPoint, ctxRequest, ctxNav, ctxFilter, partitionKey, action } = el.dataset;
        if (ctxVizMode === 'ring' || ctxVizMode === 'grid' || ctxVizMode === 'map') {
            setVizMode(ctxVizMode);
            options.onVizModeChange?.(ctxVizMode);
        } else if (action === 'showContextItems') {
            find('#ctxItemSearchInput')?.focus();
        } else if (ctxItemId) {
            void openItemInspector(ctxItemId, el.querySelector('button') || el);
        } else if (ctxPoint !== undefined) {
            moveTo(Number(ctxPoint));
        } else if (ctxNav) {
            const index = selected ? points.findIndex(p => p.id === selected) : points.length - 1;
            if (ctxNav === 'compression') {
                const last = lastCompressionIndex(points);
                if (last >= 0) { moveTo(last); }
                return;
            }
            const offsets: Record<string, number> = { prev: -1, next: 1, older: -CONTEXT_PAGE_SIZE, newer: CONTEXT_PAGE_SIZE };
            moveTo(ctxNav === 'latest' ? points.length - 1 : index + offsets[ctxNav], ctxNav);
        } else if (ctxRequest) {
            selected = ctxRequest;
            if (!options.onOpenRequest?.(root()?.dataset.sessionHandle || '', ctxRequest)) {
                const status = find('#ctxRequestStatus');
                if (status) { status.textContent = tBi('Request no longer available.', '当前已无法查看该请求。'); }
            }
        } else if (ctxFilter !== undefined || partitionKey) {
            if (el.id === 'ctxLocateLargestBtn' && partitionKey) {
                category = '';
                setPartitionFilter(partitionKey);
                doc.getElementById('cx-choice-' + partitionKey)?.focus();
            } else { setPartitionFilter(ctxFilter ?? partitionKey ?? null); }
        } else if (el.id === 'ctxShowAll') {
            expanded = !expanded;
            filterRows();
            resetScroll();
        } else if (action === 'clearContextFilter') {
            setPartitionFilter(null);
            applySearchFilter('');
            find('#ctxItemSearchInput')?.focus({ preventScroll: true });
        }
    }

    function onDrawerClick(event: MouseEvent) {
        if (drawer?.getActiveKind() !== 'context' || !(event.target instanceof Element)) { return; }
        const button = event.target.closest('button');
        if (!button) { return; }
        const { ctxShowCategory, ctxItemId, action, page, navigateTab } = button.dataset;
        if (ctxShowCategory) {
            drawer.close({ restoreFocus: false });
            applySearchFilter('');
            category = '';
            setPartitionFilter(ctxShowCategory);
            find('#ctxItemSearchInput')?.focus();
        } else if (navigateTab === 'global-rules') {
            drawer.close({ restoreFocus: false });
        } else if (ctxItemId && (action === 'ctxTextPrevPage' || action === 'ctxTextNextPage')) {
            void openItemInspector(ctxItemId, null, Number(page));
        }
    }

    function onKeyDown(e: KeyboardEvent) {
        const point = e.target instanceof HTMLElement ? e.target.dataset.ctxPoint : undefined;
        if (point === undefined) { return; }
        const index = Number(point);
        const target: Record<string, number> = { Home: 0, End: points.length - 1, ArrowLeft: index - 1, ArrowRight: index + 1 };
        if (Object.hasOwn(target, e.key)) { e.preventDefault(); moveTo(target[e.key]); }
    }

    function onChange(e: Event) {
        const field = e.target;
        if (field instanceof HTMLSelectElement && field.id === 'ctxItemSort') {
            sort = field.value;
            orderRows();
            filterRows();
            resetScroll();
        }
    }

    function onInput(e: Event) {
        if (e.target instanceof HTMLInputElement && e.target.id === 'ctxItemSearchInput' && !composing) {
            applySearchFilter(e.target.value);
        }
    }

    function onStart(e: Event) {
        if (e.target instanceof HTMLInputElement && e.target.id === 'ctxItemSearchInput') { composing = e.target; }
    }
    function onEnd(e: Event) {
        if (!composing || e.target !== composing || disposed) { return; }
        composing = null;
        onInput(e);
        const html = pending;
        if (html !== undefined && patchInPlace(html)) { options.onDeferredPatch?.(html); }
    }

    loadPoints(true);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(revealPoint) : null;
    observer?.observe(container);
    const previews = ['pointermove', 'pointerout', 'focusin', 'focusout'];
    for (const type of previews) { container.addEventListener(type, onPreview); }
    container.addEventListener('click', onClick);
    container.addEventListener('keydown', onKeyDown);
    container.addEventListener('change', onChange);
    container.addEventListener('input', onInput);
    container.addEventListener('compositionstart', onStart);
    container.addEventListener('compositionend', onEnd);
    drawer?.rootEl.addEventListener('click', onDrawerClick);

    return {
        setVizMode, setPartitionFilter, applySearchFilter, openItemInspector, patchInPlace, selectRequest, syncHoverTips,
        dispose() {
            disposed = true;
            pending = undefined;
            composing = null;
            query = selected = '';
            points = [];
            observer?.disconnect();
            for (const type of previews) { container.removeEventListener(type, onPreview); }
            container.removeEventListener('click', onClick);
            container.removeEventListener('keydown', onKeyDown);
            container.removeEventListener('change', onChange);
            container.removeEventListener('input', onInput);
            container.removeEventListener('compositionstart', onStart);
            container.removeEventListener('compositionend', onEnd);
            drawer?.rootEl.removeEventListener('click', onDrawerClick);
        },
    };
}

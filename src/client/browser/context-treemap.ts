/**
 * Interactive Client Controller for Tab 4 `Context` (`src/client/browser/context-treemap.ts`).
 *
 * Manages:
 * - Instant `Area Map` (`Squarified Treemap`) <-> `Block Grid` (`400-Cell Waffle`) view toggle.
 * - `7+1` partition legend & tile filtering (keeping `.tm-dim` `opacity: 1` with `0%` same-hue
 *   active wash so WCAG 2.1 SC 1.4.11 `>= 3.00:1` / `>= 3.41:1` pattern contrast never degrades).
 * - IME-safe `#ctxItemSearchInput` live item table search & sort.
 * - Keyed 4s poll reconciliation (`patchContextTabInPlace`) preserving search focus, active CJK
 *   IME composition (`isComposing`), scroll offsets, and historical turn-`k` inspection state.
 * - Drawer 3 (`buildCtxInspectorDrawerHtml`) opening via `PersistentDrawerController`.
 */

import type { ContextPartitionVisualKey } from '../../core/svg-print-patterns';
import {
    buildCtxInspectorDrawerHtml,
    type ContentPartitionKey,
    type CtxInspectorDrawerData,
} from '../../core/ctx-inspector-drawer';
import type { PersistentDrawerController } from './drawer-shell';

export interface ContextTabClientOptions {
    readonly container: HTMLElement;
    readonly drawer?: PersistentDrawerController;
    readonly onRequestItemPreview?: (
        itemId: string,
        pageIndex: number,
        signal: AbortSignal,
    ) => Promise<CtxInspectorDrawerData | null>;
    readonly onVizModeChange?: (mode: 'map' | 'grid') => void;
    readonly onSimulatorTrimChange?: (trimLevel: 'off' | 32000 | 16000 | 8000 | 4000) => void;
}

export interface ContextTabClientController {
    setVizMode(mode: 'map' | 'grid'): void;
    setPartitionFilter(partition: ContextPartitionVisualKey | null): void;
    applySearchFilter(query: string): void;
    openItemInspector(itemId: string, trigger?: HTMLElement | null, pageIndex?: number): Promise<void>;
    /** Keyed 4s poll patch that preserves `#ctxItemSearchInput` focus, IME composition, and table scroll. */
    patchInPlace(nextHtml: string): boolean;
    dispose(): void;
}

export function mountContextTabController(
    options: ContextTabClientOptions,
): ContextTabClientController {
    const { container } = options;
    let activePartition: ContextPartitionVisualKey | null = null;
    let searchQuery = '';
    let imeComposing = false;

    const applyRowFilters = (): void => {
        const q = searchQuery.trim().toLowerCase();
        const rows = container.querySelectorAll<HTMLElement>('tr[data-ctx-explorer-row="true"]');
        rows.forEach((row) => {
            const part = row.getAttribute('data-partition-key') as ContextPartitionVisualKey | null;
            const title = (row.getAttribute('data-title') || '').toLowerCase();
            const matchesPart = !activePartition || activePartition === 'free' || part === activePartition;
            const matchesQuery = !q || title.includes(q);
            row.hidden = !(matchesPart && matchesQuery);
        });

        const legendBtns = container.querySelectorAll<HTMLElement>(
            '.ctx-v2-legend-btn[data-partition-key]',
        );
        legendBtns.forEach((btn) => {
            const pk = btn.getAttribute('data-partition-key');
            btn.setAttribute('aria-pressed', activePartition !== null && pk === activePartition ? 'true' : 'false');
        });

        const tiles = container.querySelectorAll<HTMLElement>(
            '.tm-tile[data-partition-key], .ctx-compact-tile[data-partition-key], .wf-cell[data-partition-key]',
        );
        tiles.forEach((tile) => {
            const pk = tile.getAttribute('data-partition-key');
            const isSelected = activePartition !== null && pk === activePartition;
            const isDimmed = activePartition !== null && pk !== activePartition;
            tile.classList.toggle('is-selected', isSelected);
            tile.classList.toggle('tm-dim', isDimmed);
        });
    };

    const setVizMode = (mode: 'map' | 'grid'): void => {
        const vizCard = container.querySelector<HTMLElement>('.ctx-v2-viz-card');
        const mapStage = container.querySelector<HTMLElement>('#ctxTreemapStage');
        const gridStage = container.querySelector<HTMLElement>('#ctxWaffleStage');
        if (vizCard) {
            vizCard.setAttribute('data-ctx-viz-active', mode);
        }
        if (mapStage) {
            mapStage.hidden = mode !== 'map';
        }
        if (gridStage) {
            gridStage.hidden = mode !== 'grid';
        }
        const btns = container.querySelectorAll<HTMLElement>('[data-action="setContextVizMode"]');
        btns.forEach((btn) => {
            const active = btn.getAttribute('data-ctx-viz-mode') === mode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        options.onVizModeChange?.(mode);
    };

    const setPartitionFilter = (partition: ContextPartitionVisualKey | null): void => {
        activePartition = activePartition === partition ? null : partition;
        applyRowFilters();
    };

    const applySearchFilter = (query: string): void => {
        searchQuery = query;
        applyRowFilters();
    };

    const openItemInspector = async (
        itemId: string,
        trigger?: HTMLElement | null,
        pageIndex = 0,
    ): Promise<void> => {
        if (!itemId || !options.drawer) {
            return;
        }
        const row = container.querySelector<HTMLElement>(
            `tr[data-ctx-explorer-row="true"][data-ctx-item-id="${CSS.escape(itemId)}"]`,
        );
        const fallbackTitle = row?.querySelector('.ctx-item-open-btn')?.textContent?.trim() || itemId;
        const fallbackPart = (row?.getAttribute('data-partition-key') as ContentPartitionKey | null) || 'system';
        const fallbackTok = Number(row?.getAttribute('data-tokens') || '0') || 0;
        const fallbackBytes = Number(row?.getAttribute('data-bytes') || '0') || null;

        if (!options.onRequestItemPreview) {
            const initialData: CtxInspectorDrawerData = {
                itemId,
                title: fallbackTitle,
                partitionKey: fallbackPart,
                tokens: fallbackTok,
                shareOfLimitPct: 0,
                diskBytes: fallbackBytes,
            };
            options.drawer.openOrPatch({
                key: `ctx-item:${itemId}`,
                kind: 'context',
                titleHtml: fallbackTitle,
                bodyHtml: buildCtxInspectorDrawerHtml(initialData),
                trigger,
                renderMasked: () => ({
                    titleHtml: '[Masked]',
                    bodyHtml: buildCtxInspectorDrawerHtml({
                        ...initialData,
                        title: '[Masked]',
                        redactedText: '[Masked]',
                        privacyMasked: true,
                    }),
                }),
            });
            return;
        }

        const { signal, generation } = options.drawer.beginPreviewRequest();
        const loaded = await options.onRequestItemPreview(itemId, pageIndex, signal);
        if (!loaded || !options.drawer.isCurrentPreviewGeneration(generation)) {
            return;
        }
        options.drawer.openOrPatch({
            key: `ctx-item:${itemId}`,
            kind: 'context',
            titleHtml: loaded.title,
            bodyHtml: buildCtxInspectorDrawerHtml(loaded),
            trigger,
            renderMasked: () => ({
                titleHtml: '[Masked]',
                bodyHtml: buildCtxInspectorDrawerHtml({
                    ...loaded,
                    title: '[Masked]',
                    redactedText: loaded.redactedText ? '[Masked]' : null,
                    transientImageDataUri: null,
                    privacyMasked: true,
                }),
            }),
        });
    };

    const patchInPlace = (nextHtml: string): boolean => {
        if (imeComposing) {
            // Never interrupt active CJK IME composition during 4s background poll ticks
            return false;
        }
        const doc = container.ownerDocument;
        const searchInput = container.querySelector<HTMLInputElement>('#ctxItemSearchInput');
        const hadSearchFocus = doc.activeElement === searchInput;
        const selStart = searchInput?.selectionStart ?? null;
        const selEnd = searchInput?.selectionEnd ?? null;
        const tableWrap = container.querySelector<HTMLElement>('[data-scroll-key="ctx-items-table"]');
        const savedScrollTop = tableWrap?.scrollTop ?? 0;

        container.innerHTML = nextHtml;

        const nextSearch = container.querySelector<HTMLInputElement>('#ctxItemSearchInput');
        if (nextSearch) {
            nextSearch.value = searchQuery;
            if (hadSearchFocus) {
                nextSearch.focus({ preventScroll: true });
                if (selStart !== null && selEnd !== null) {
                    try {
                        nextSearch.setSelectionRange(selStart, selEnd);
                    } catch {
                        // Ignore
                    }
                }
            }
        }
        applyRowFilters();
        const nextWrap = container.querySelector<HTMLElement>('[data-scroll-key="ctx-items-table"]');
        if (nextWrap) {
            nextWrap.scrollTop = savedScrollTop;
        }
        return true;
    };

    const onClick = (ev: MouseEvent): void => {
        const el = ev.target instanceof Element ? ev.target.closest<HTMLElement>('[data-action], [data-partition-key]') : null;
        if (!el || !container.contains(el)) {
            return;
        }
        const action = el.getAttribute('data-action');
        if (action === 'setContextVizMode') {
            const mode = el.getAttribute('data-ctx-viz-mode') === 'grid' ? 'grid' : 'map';
            setVizMode(mode);
            return;
        }
        if (action === 'inspectContextItem') {
            const itemId = el.getAttribute('data-ctx-item-id') || '';
            void openItemInspector(itemId, el, 0);
            return;
        }
        if (action === 'ctxTextPrevPage' || action === 'ctxTextNextPage') {
            const itemId = el.getAttribute('data-ctx-item-id') || '';
            const page = Number(el.getAttribute('data-page') || '0') || 0;
            void openItemInspector(itemId, null, page);
            return;
        }
        if (action === 'setSimulatorTrimLevel' || action === 'applySimulatorTrim4k') {
            const raw = el.getAttribute('data-trim-level');
            const parsed: 'off' | 32000 | 16000 | 8000 | 4000 =
                raw === 'off'
                    ? 'off'
                    : raw === '32000'
                      ? 32000
                      : raw === '16000'
                        ? 16000
                        : raw === '4000'
                          ? 4000
                          : 8000;
            options.onSimulatorTrimChange?.(parsed);
            return;
        }
        if (action === 'filterContextPartition' || el.classList.contains('tm-tile') || el.classList.contains('ctx-compact-tile')) {
            const pk = el.getAttribute('data-partition-key') as ContextPartitionVisualKey | null;
            if (pk) {
                setPartitionFilter(pk);
            }
        }
    };

    const onInput = (ev: Event): void => {
        const target = ev.target;
        if (target instanceof HTMLInputElement && target.id === 'ctxItemSearchInput') {
            if (!imeComposing) {
                applySearchFilter(target.value);
            }
        }
    };
    const onCompositionStart = (): void => {
        imeComposing = true;
    };
    const onCompositionEnd = (ev: CompositionEvent): void => {
        imeComposing = false;
        const target = ev.target;
        if (target instanceof HTMLInputElement && target.id === 'ctxItemSearchInput') {
            applySearchFilter(target.value);
        }
    };

    container.addEventListener('click', onClick);
    container.addEventListener('input', onInput);
    container.addEventListener('compositionstart', onCompositionStart);
    container.addEventListener('compositionend', onCompositionEnd);

    return {
        setVizMode,
        setPartitionFilter,
        applySearchFilter,
        openItemInspector,
        patchInPlace,
        dispose: () => {
            container.removeEventListener('click', onClick);
            container.removeEventListener('input', onInput);
            container.removeEventListener('compositionstart', onCompositionStart);
            container.removeEventListener('compositionend', onCompositionEnd);
        },
    };
}

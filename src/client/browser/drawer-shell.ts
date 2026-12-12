/**
 * Persistent Non-Modal Drawer Shell, Single-Open Popover Manager, Polarity Transition Guard,
 * and Instant Privacy-Mask DOM Purge (`ISS-024`, `CC-39`, `CC-51`, `CC-52`, `CC-54`).
 *
 * Compiled under `tsconfig.client.json` (`ES2022` + `DOM`).
 */

import {
    isDarkPolarityTheme,
    resolveEffectiveThemeId,
    shouldSuppressPolarityTransition,
    type AutoThemePair,
    type EffectiveThemeId,
    type HighContrastThemeId,
    type ThemeModeSetting,
} from '../../webview-editorial-styles';
import type {
    DualLayerTipCopy,
    DualLayerTipTopic,
    EffectiveLanguage,
} from '../../i18n-core';

export type PersistentDrawerKind = 'request' | 'session' | 'context' | 'custom';

export interface DrawerOpenDescriptor {
    readonly key: string;
    readonly kind: PersistentDrawerKind;
    readonly titleHtml: string;
    readonly subtitleHtml?: string;
    readonly bodyHtml: string;
    readonly trigger?: HTMLElement | string | null;
    /** Optional callback invoked when Privacy Mask toggles ON while this drawer is open. */
    readonly renderMasked?: () => {
        readonly titleHtml: string;
        readonly subtitleHtml?: string;
        readonly bodyHtml: string;
    };
}

interface SavedScrollAnchor {
    readonly scrollTop: number;
    readonly scrollLeft: number;
}

interface SavedInputDraft {
    readonly value: string;
    readonly selectionStart: number | null;
    readonly selectionEnd: number | null;
}

function escapeCssAttrValue(raw: string): string {
    return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Derives a stable attribute-keyed CSS selector for a drawer/popover trigger so that
 * even if a 4s poll or row virtualizer replaces the original DOM node before `Escape`
 * is pressed, focus is deterministically restored to the live matching trigger element!
 */
export function deriveStableTriggerSelector(
    trigger: HTMLElement | string | null | undefined,
): string | null {
    if (!trigger) {
        return null;
    }
    if (typeof trigger === 'string') {
        return trigger.trim() || null;
    }
    if (trigger.id) {
        return `#${escapeCssAttrValue(trigger.id)}`;
    }
    const stableAttrs = [
        'data-popover-key',
        'data-drawer-trigger-key',
        'data-ctx-item-id',
        'data-req-id',
        'data-call-key',
        'data-session-id',
        'data-cascade-id',
        'data-member-id',
        'data-partition-key',
    ] as const;
    for (const attr of stableAttrs) {
        const val = trigger.getAttribute(attr);
        if (val) {
            return `[${attr}="${escapeCssAttrValue(val)}"]`;
        }
    }
    const action = trigger.getAttribute('data-action');
    if (action) {
        return `[data-action="${escapeCssAttrValue(action)}"]`;
    }
    return null;
}

export interface PersistentDrawerController {
    readonly rootEl: HTMLElement;
    openOrPatch(descriptor: DrawerOpenDescriptor, options?: { fromPollTick?: boolean }): void;
    close(options?: { restoreFocus?: boolean }): void;
    isOpen(): boolean;
    getActiveKey(): string | null;
    getActiveKind(): PersistentDrawerKind | null;
    getLastTriggerSelector(): string | null;
    isImeComposing(): boolean;
    /** Aborts in-flight `ctxtext` / transient media requests and returns a fresh `AbortSignal` + generation. */
    beginPreviewRequest(): { readonly signal: AbortSignal; readonly generation: number };
    isCurrentPreviewGeneration(generation: number): boolean;
    /** `ISS-024`: Synchronous revocation & DOM purge when Privacy Mask toggles ON. */
    purgeForPrivacyMask(options?: {
        readonly activeTabId?: string;
        readonly maskedPlaceholderHtml?: string;
    }): void;
    dispose(): void;
}

export function ensurePersistentDrawerDom(doc: Document = document): HTMLElement {
    let root = doc.getElementById('acmPersistentDrawerRoot');
    if (!root) {
        root = doc.createElement('aside');
        root.id = 'acmPersistentDrawerRoot';
        root.className = 'acm-persistent-drawer';
        root.setAttribute('role', 'complementary');
        root.setAttribute('aria-label', 'Detail Inspector');
        root.hidden = true;
        root.innerHTML = `<div class="acm-drawer-header">
            <div class="acm-drawer-title-wrap">
                <h3 class="acm-drawer-title" id="acmPersistentDrawerTitle"></h3>
                <p class="acm-drawer-subtitle" id="acmPersistentDrawerSubtitle" hidden></p>
            </div>
            <button type="button" class="acm-drawer-close-btn" id="acmPersistentDrawerCloseBtn" data-action="closePersistentDrawer" aria-label="Close">✕</button>
        </div>
        <div class="acm-drawer-body" id="acmPersistentDrawerBody" data-scroll-key="drawer-body"></div>`;
        doc.body.appendChild(root);
    }
    return root;
}

/**
 * Creates the keyed `#acmPersistentDrawerRoot` shell controller that survives 4s polling
 * ticks without losing scroll position, active CJK IME composition (`isComposing`), or
 * dirty input/textarea drafts, and restores focus via `lastDrawerTriggerSelector` on `Escape`.
 */
export function createPersistentDrawerController(
    doc: Document = document,
    onClose?: (kind: PersistentDrawerKind) => void,
): PersistentDrawerController {
    const rootEl = ensurePersistentDrawerDom(doc);
    let activeKey: string | null = null;
    let activeKind: PersistentDrawerKind | null = null;
    let lastTriggerSelector: string | null = null;
    let activeMaskedRenderer: DrawerOpenDescriptor['renderMasked'] | undefined;
    let imeTarget: EventTarget | null = null;
    const isImeComposing = () => !!imeTarget && imeTarget === doc.activeElement;
    let previewGeneration = 0;
    let previewAbortController: AbortController | null = null;

    const captureScrollAndDrafts = (): {
        scrolls: Map<string, SavedScrollAnchor>;
        drafts: Map<string, SavedInputDraft>;
        focusedSelector: string | null;
    } => {
        const scrolls = new Map<string, SavedScrollAnchor>();
        const drafts = new Map<string, SavedInputDraft>();
        const scrollNodes = rootEl.querySelectorAll<HTMLElement>('[data-scroll-key]');
        scrollNodes.forEach((node) => {
            const k = node.getAttribute('data-scroll-key');
            if (k) {
                scrolls.set(k, { scrollTop: node.scrollTop, scrollLeft: node.scrollLeft });
            }
        });
        const inputs = rootEl.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
            'input[id], textarea[id], input[data-draft-key], textarea[data-draft-key]',
        );
        inputs.forEach((inp) => {
            const k = inp.getAttribute('data-draft-key') || inp.id;
            if (k) {
                drafts.set(k, {
                    value: inp.value,
                    selectionStart: inp.selectionStart,
                    selectionEnd: inp.selectionEnd,
                });
            }
        });
        let focusedSelector: string | null = null;
        const activeEl = doc.activeElement;
        if (activeEl instanceof HTMLElement && rootEl.contains(activeEl)) {
            focusedSelector = deriveStableTriggerSelector(activeEl);
        }
        return { scrolls, drafts, focusedSelector };
    };

    const restoreScrollAndDrafts = (state: {
        scrolls: Map<string, SavedScrollAnchor>;
        drafts: Map<string, SavedInputDraft>;
        focusedSelector: string | null;
    }): void => {
        state.drafts.forEach((draft, key) => {
            const el =
                rootEl.querySelector<HTMLInputElement | HTMLTextAreaElement>(
                    `[data-draft-key="${escapeCssAttrValue(key)}"]`,
                ) ?? (doc.getElementById(key) as HTMLInputElement | HTMLTextAreaElement | null);
            if (el && rootEl.contains(el)) {
                el.value = draft.value;
                if (draft.selectionStart !== null && draft.selectionEnd !== null) {
                    try {
                        el.setSelectionRange(draft.selectionStart, draft.selectionEnd);
                    } catch {
                        // Non-text input types do not support selection ranges
                    }
                }
            }
        });
        state.scrolls.forEach((pos, key) => {
            const node = rootEl.querySelector<HTMLElement>(
                `[data-scroll-key="${escapeCssAttrValue(key)}"]`,
            );
            if (node) {
                node.scrollTop = pos.scrollTop;
                node.scrollLeft = pos.scrollLeft;
            }
        });
        if (state.focusedSelector) {
            const toFocus = rootEl.querySelector<HTMLElement>(state.focusedSelector);
            if (toFocus) {
                toFocus.focus({ preventScroll: true });
            }
        }
    };

    const revokeTransientMediaInside = (container: ParentNode): void => {
        const imgs = container.querySelectorAll<HTMLImageElement>('img[data-transient-media], img[src^="blob:"], img[src^="data:image/"]');
        imgs.forEach((img) => {
            const src = img.getAttribute('src') || '';
            if (src.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
                try {
                    URL.revokeObjectURL(src);
                } catch {
                    // Ignore invalid object URLs
                }
            }
            img.removeAttribute('src');
        });
    };

    const openOrPatch = (
        descriptor: DrawerOpenDescriptor,
        options?: { fromPollTick?: boolean },
    ): void => {
        const isSameKey = activeKey === descriptor.key && !rootEl.hidden;
        if (options?.fromPollTick && isSameKey && isImeComposing() && rootEl.contains(doc.activeElement)) {
            // Never interrupt active CJK/IME composition inside an open drawer during 4s polling
            return;
        }

        const preserved = isSameKey ? captureScrollAndDrafts() : null;
        if (!isSameKey || (!options?.fromPollTick && descriptor.trigger !== undefined)) {
            lastTriggerSelector = deriveStableTriggerSelector(descriptor.trigger);
        }
        if (!isSameKey) {
            revokeTransientMediaInside(rootEl);
        }

        activeKey = descriptor.key;
        activeKind = descriptor.kind;
        activeMaskedRenderer = descriptor.renderMasked;
        rootEl.setAttribute('data-drawer-key', descriptor.key);
        rootEl.setAttribute('data-drawer-kind', descriptor.kind);

        const titleEl = doc.getElementById('acmPersistentDrawerTitle');
        const subEl = doc.getElementById('acmPersistentDrawerSubtitle');
        const bodyEl = doc.getElementById('acmPersistentDrawerBody');
        if (titleEl) {
            titleEl.innerHTML = descriptor.titleHtml;
        }
        if (subEl) {
            if (descriptor.subtitleHtml) {
                subEl.innerHTML = descriptor.subtitleHtml;
                subEl.hidden = false;
            } else {
                subEl.innerHTML = '';
                subEl.hidden = true;
            }
        }
        if (bodyEl) {
            bodyEl.innerHTML = descriptor.bodyHtml;
            if (!isSameKey) {
                bodyEl.scrollTop = 0;
                bodyEl.scrollLeft = 0;
            }
        }
        rootEl.hidden = false;

        if (preserved) {
            restoreScrollAndDrafts(preserved);
        } else if (!options?.fromPollTick) {
            const closeBtn = doc.getElementById('acmPersistentDrawerCloseBtn');
            closeBtn?.focus({ preventScroll: true });
        }
    };

    const close = (options?: { restoreFocus?: boolean }): void => {
        if (previewAbortController) {
            previewAbortController.abort();
            previewAbortController = null;
        }
        previewGeneration += 1;
        revokeTransientMediaInside(rootEl);
        rootEl.hidden = true;
        rootEl.removeAttribute('data-drawer-key');
        rootEl.removeAttribute('data-drawer-kind');
        for (const suffix of ['Title', 'Subtitle', 'Body']) {
            const el = doc.getElementById('acmPersistentDrawer' + suffix);
            if (el) { el.innerHTML = ''; }
        }
        const kind = activeKind;
        activeKey = null;
        activeKind = null;
        activeMaskedRenderer = undefined;

        if (options?.restoreFocus !== false && lastTriggerSelector) {
            const liveTrigger = doc.querySelector<HTMLElement>(lastTriggerSelector);
            if (liveTrigger && !liveTrigger.hidden) {
                liveTrigger.focus({ preventScroll: true });
            }
        }
        lastTriggerSelector = null;
        if (kind) { onClose?.(kind); }
    };

    const beginPreviewRequest = (): { readonly signal: AbortSignal; readonly generation: number } => {
        if (previewAbortController) {
            previewAbortController.abort();
        }
        previewAbortController = new AbortController();
        previewGeneration += 1;
        return { signal: previewAbortController.signal, generation: previewGeneration };
    };

    const isCurrentPreviewGeneration = (generation: number): boolean =>
        generation === previewGeneration && !(previewAbortController?.signal.aborted ?? true);

    const purgeForPrivacyMask = (options?: {
        readonly activeTabId?: string;
        readonly maskedPlaceholderHtml?: string;
    }): void => {
        // 1. Abort all in-flight ctxtext / transient image requests & bump generation
        if (previewAbortController) {
            previewAbortController.abort();
            previewAbortController = null;
        }
        previewGeneration += 1;

        // 2. Purge all transient media srcs across entire document
        revokeTransientMediaInside(doc);

        // 3. Re-render open persistent drawer in masked mode or close if no masked renderer exists
        if (!rootEl.hidden && activeKey && activeKind) {
            if (activeMaskedRenderer) {
                const masked = activeMaskedRenderer();
                openOrPatch(
                    {
                        key: activeKey,
                        kind: activeKind,
                        titleHtml: masked.titleHtml,
                        subtitleHtml: masked.subtitleHtml,
                        bodyHtml: masked.bodyHtml,
                        renderMasked: activeMaskedRenderer,
                    },
                    { fromPollTick: true },
                );
            } else {
                close({ restoreFocus: false });
            }
        }

        // 4. Purge hidden #nativeHudBar microdrawer text so inspecting DOM reveals zero pre-mask text
        const hudDrawer = doc.querySelector<HTMLElement>('#nativeHudBar .native-hud-drawer, #nativeHudHost .native-hud-microdrawer');
        if (hudDrawer && (hudDrawer.hidden || hudDrawer.getAttribute('aria-hidden') === 'true')) {
            hudDrawer.innerHTML = '';
        }

        // 5. Purge inactive tab panes so switching tabs fetches freshly masked DOM
        if (options?.activeTabId) {
            const panes = doc.querySelectorAll<HTMLElement>('.tab-pane[id^="tab-"]');
            panes.forEach((pane) => {
                const paneTabId = pane.id.replace(/^tab-/, '');
                if (paneTabId !== options.activeTabId) {
                    pane.innerHTML =
                        options.maskedPlaceholderHtml ??
                        '<div class="privacy-remask-placeholder" data-remask-purged="true">[Masked]</div>';
                }
            });
        }
    };

    const onCompositionStart = (event: Event): void => {
        imeTarget = event.target;
    };
    const onCompositionEnd = (event: Event): void => {
        if (event.target === imeTarget) { imeTarget = null; }
    };
    const onKeyDown = (ev: KeyboardEvent): void => {
        if (ev.key === 'Escape' && !rootEl.hidden && !isImeComposing() && !ev.isComposing && !ev.defaultPrevented) {
            ev.preventDefault();
            ev.stopPropagation();
            close({ restoreFocus: true });
        }
    };
    const onClick = (ev: MouseEvent): void => {
        const target = ev.target instanceof Element ? ev.target.closest('[data-action="closePersistentDrawer"]') : null;
        if (target) {
            ev.preventDefault();
            close({ restoreFocus: true });
        }
    };

    doc.addEventListener('compositionstart', onCompositionStart, true);
    doc.addEventListener('compositionend', onCompositionEnd, true);
    doc.addEventListener('focusout', onCompositionEnd, true);
    doc.addEventListener('keydown', onKeyDown);
    rootEl.addEventListener('click', onClick);

    return {
        rootEl,
        openOrPatch,
        close,
        isOpen: () => !rootEl.hidden && activeKey !== null,
        getActiveKey: () => activeKey,
        getActiveKind: () => activeKind,
        getLastTriggerSelector: () => lastTriggerSelector,
        isImeComposing,
        beginPreviewRequest,
        isCurrentPreviewGeneration,
        purgeForPrivacyMask,
        dispose: () => {
            doc.removeEventListener('compositionstart', onCompositionStart, true);
            doc.removeEventListener('compositionend', onCompositionEnd, true);
            doc.removeEventListener('focusout', onCompositionEnd, true);
            doc.removeEventListener('keydown', onKeyDown);
            rootEl.removeEventListener('click', onClick);
            if (previewAbortController) {
                previewAbortController.abort();
                previewAbortController = null;
            }
        },
    };
}

// ─── Single-Open Popover Manager (`<= 1` `aria-expanded="true"` + 140ms Hover Bridge) ─

export interface SingleOpenPopoverManager {
    openRichTip(trigger: HTMLElement, topic: DualLayerTipTopic, lang?: EffectiveLanguage | 'auto'): void;
    scheduleCloseRichTip(delayMs?: number): void;
    cancelScheduledClose(): void;
    registerExternalOpen(trigger: HTMLElement, closeCallback: () => void): void;
    closeAll(options?: { restoreFocus?: boolean }): void;
    getActivePopoverKey(): string | null;
    dispose(): void;
}

export function ensureRichTipPopoverDom(doc: Document = document): HTMLElement {
    let pop = doc.getElementById('acmRichTipPopover');
    if (!pop) {
        pop = doc.createElement('div');
        pop.id = 'acmRichTipPopover';
        pop.className = 'acm-rich-tip';
        pop.setAttribute('role', 'tooltip');
        pop.setAttribute('data-pinned', 'false');
        pop.setAttribute('data-placement', 'top');
        pop.setAttribute('aria-hidden', 'true');
        pop.hidden = true;

        const head = doc.createElement('div');
        head.id = 'acmRichTipHead';
        head.className = 'acm-rich-tip-head';
        head.hidden = true;

        const titleEl = doc.createElement('div');
        titleEl.id = 'acmRichTipTitle';
        titleEl.className = 'acm-rich-tip-title';

        const closeBtn = doc.createElement('button');
        closeBtn.id = 'acmRichTipClose';
        closeBtn.type = 'button';
        closeBtn.className = 'acm-rich-tip-close';
        closeBtn.setAttribute('aria-label', 'Close tip');
        closeBtn.textContent = '×';
        closeBtn.hidden = true;

        head.appendChild(titleEl);
        head.appendChild(closeBtn);

        const bodyEl = doc.createElement('div');
        bodyEl.id = 'acmRichTipBody';
        bodyEl.className = 'acm-rich-tip-body';

        const metaEl = doc.createElement('div');
        metaEl.id = 'acmRichTipMeta';
        metaEl.className = 'acm-rich-tip-meta';
        metaEl.hidden = true;

        pop.appendChild(head);
        pop.appendChild(bodyEl);
        pop.appendChild(metaEl);
        doc.body.appendChild(pop);
    }
    return pop;
}

function escTipHtml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function readDomTipCatalog(doc: Document, topic: string): DualLayerTipCopy | null {
    const el = doc.getElementById('acmTipCatalog');
    const raw = el?.textContent?.trim();
    if (!raw) {
        return null;
    }
    try {
        const parsed = JSON.parse(raw) as Record<string, DualLayerTipCopy | undefined>;
        return parsed && Object.prototype.hasOwnProperty.call(parsed, topic)
            ? (parsed[topic] ?? null)
            : null;
    } catch {
        return null;
    }
}

function renderTipCardHtmlFromDom(
    doc: Document,
    topic: DualLayerTipTopic,
    lang?: EffectiveLanguage | 'auto',
    fallbackTitle?: string | null,
): string {
    const tip = readDomTipCatalog(doc, topic);
    const isZh = lang === 'zh' || (lang === 'auto' && /^zh/i.test(doc.documentElement.lang || ''));
    if (!tip) {
        return fallbackTitle
            ? `<div class="acm-rich-tip-inner" data-tip-topic="${escTipHtml(topic)}"><div class="acm-rich-tip-title">${escTipHtml(fallbackTitle)}</div></div>`
            : '';
    }
    const title = isZh ? tip.titleZh : tip.titleEn;
    const plain = isZh ? tip.plainSummaryZh : tip.plainSummaryEn;
    const care = isZh ? tip.whenToCareZh : tip.whenToCareEn;
    const tech = isZh ? tip.techProvenanceZh : tip.techProvenanceEn;
    const techHeading = isZh ? '计算口径与数据来源' : 'Methodology & Provenance';
    return `<div class="acm-rich-tip-inner" data-tip-topic="${escTipHtml(topic)}"><div class="acm-rich-tip-title">${escTipHtml(title)}</div><p class="acm-rich-tip-plain">${escTipHtml(plain)}</p><p class="acm-rich-tip-care">${escTipHtml(care)}</p><div class="acm-rich-tip-tech" data-tooltip-layer="technical"><span class="acm-rich-tip-tech-kicker">${escTipHtml(techHeading)}</span><span class="acm-rich-tip-tech-body">${escTipHtml(tech)}</span></div></div>`;
}

export function createSingleOpenPopoverManager(
    doc: Document = document,
): SingleOpenPopoverManager {
    let boundPopEl: HTMLElement | null = null;
    let activeKey: string | null = null;
    let activeTriggerSelector: string | null = null;
    let externalCloser: (() => void) | null = null;
    let hoverCloseTimer: ReturnType<typeof setTimeout> | null = null;

    const getOrBindPopoverEl = (): HTMLElement => {
        const pop = ensureRichTipPopoverDom(doc);
        if (boundPopEl !== pop) {
            if (boundPopEl) {
                boundPopEl.removeEventListener('mouseenter', onPopoverMouseEnter);
                boundPopEl.removeEventListener('mouseleave', onPopoverMouseLeave);
            }
            boundPopEl = pop;
            boundPopEl.addEventListener('mouseenter', onPopoverMouseEnter);
            boundPopEl.addEventListener('mouseleave', onPopoverMouseLeave);
        }
        return pop;
    };

    const clearAllAriaExpanded = (): void => {
        const expanded = doc.querySelectorAll<HTMLElement>(
            '[data-help][aria-expanded="true"], [data-popover-key][aria-expanded="true"], #accountPopoverBtn[aria-expanded="true"]',
        );
        expanded.forEach((el) => el.setAttribute('aria-expanded', 'false'));
    };

    const cancelScheduledClose = (): void => {
        if (hoverCloseTimer !== null) {
            clearTimeout(hoverCloseTimer);
            hoverCloseTimer = null;
        }
    };

    const closeAll = (options?: { restoreFocus?: boolean }): void => {
        cancelScheduledClose();
        if (externalCloser) {
            const closer = externalCloser;
            externalCloser = null;
            closer();
        }
        const popEl = doc.getElementById('acmRichTipPopover');
        if (popEl) {
            popEl.hidden = true;
            popEl.setAttribute('aria-hidden', 'true');
            const bodyEl = doc.getElementById('acmRichTipBody');
            if (bodyEl) {
                bodyEl.innerHTML = '';
            }
        }
        clearAllAriaExpanded();
        const prevSelector = activeTriggerSelector;
        activeKey = null;
        activeTriggerSelector = null;
        if (options?.restoreFocus && prevSelector) {
            const liveTrigger = doc.querySelector<HTMLElement>(prevSelector);
            liveTrigger?.focus({ preventScroll: true });
        }
    };

    const positionPopoverNearTrigger = (popEl: HTMLElement, trigger: HTMLElement): void => {
        const rect = trigger.getBoundingClientRect();
        const vw = doc.documentElement.clientWidth || 360;
        const maxWidth = Math.min(340, Math.max(240, vw - 16));
        const left = Math.max(8, Math.min(vw - maxWidth - 8, rect.left));
        const top = rect.bottom + 8;
        popEl.style.position = 'fixed';
        popEl.style.maxWidth = `${maxWidth}px`;
        popEl.style.left = `${Math.round(left)}px`;
        popEl.style.top = `${Math.round(top)}px`;
        popEl.style.zIndex = '920';
    };

    const openRichTip = (
        trigger: HTMLElement,
        topic: DualLayerTipTopic,
        lang?: EffectiveLanguage | 'auto',
    ): void => {
        cancelScheduledClose();
        if (externalCloser) {
            const closer = externalCloser;
            externalCloser = null;
            closer();
        }
        clearAllAriaExpanded();
        const popEl = getOrBindPopoverEl();
        const key = trigger.getAttribute('data-popover-key') || topic;
        activeKey = key;
        activeTriggerSelector = deriveStableTriggerSelector(trigger);
        trigger.setAttribute('aria-expanded', 'true');
        const html = renderTipCardHtmlFromDom(doc, topic, lang, trigger.getAttribute('aria-label'));
        const bodyEl = doc.getElementById('acmRichTipBody');
        if (bodyEl) {
            const headEl = doc.getElementById('acmRichTipHead');
            if (headEl) { headEl.hidden = true; }
            const metaEl = doc.getElementById('acmRichTipMeta');
            if (metaEl) { metaEl.hidden = true; }
            bodyEl.innerHTML = html;
        } else {
            popEl.innerHTML = html;
        }
        popEl.hidden = false;
        popEl.setAttribute('aria-hidden', 'false');
        positionPopoverNearTrigger(popEl, trigger);
    };

    const scheduleCloseRichTip = (delayMs = 140): void => {
        cancelScheduledClose();
        hoverCloseTimer = setTimeout(() => {
            hoverCloseTimer = null;
            closeAll({ restoreFocus: false });
        }, delayMs);
    };

    const registerExternalOpen = (trigger: HTMLElement, closeCallback: () => void): void => {
        closeAll({ restoreFocus: false });
        clearAllAriaExpanded();
        trigger.setAttribute('aria-expanded', 'true');
        activeKey = trigger.getAttribute('data-popover-key') || trigger.id || 'external-popover';
        activeTriggerSelector = deriveStableTriggerSelector(trigger);
        externalCloser = closeCallback;
    };

    function onPopoverMouseEnter(): void {
        cancelScheduledClose();
    }
    function onPopoverMouseLeave(): void {
        scheduleCloseRichTip(140);
    }
    const onKeyDown = (ev: KeyboardEvent): void => {
        if (ev.key === 'Escape' && activeKey !== null) {
            closeAll({ restoreFocus: true });
        }
    };

    doc.addEventListener('keydown', onKeyDown);

    return {
        openRichTip,
        scheduleCloseRichTip,
        cancelScheduledClose,
        registerExternalOpen,
        closeAll,
        getActivePopoverKey: () => activeKey,
        dispose: () => {
            cancelScheduledClose();
            if (boundPopEl) {
                boundPopEl.removeEventListener('mouseenter', onPopoverMouseEnter);
                boundPopEl.removeEventListener('mouseleave', onPopoverMouseLeave);
                boundPopEl = null;
            }
            doc.removeEventListener('keydown', onKeyDown);
        },
    };
}

// ─── Synchronous Polarity-Aware Theme Application & OS `matchMedia` Listeners (`CC-51`) ─

export interface ApplyThemeOptions {
    readonly a11yPatternOverlay?: boolean;
    readonly prefersReducedMotion?: boolean;
    readonly requestFrame?: (cb: () => void) => void;
}

/**
 * Applies `nextTheme` to `rootEl` (e.g. `document.body`), synchronously setting
 * `data-polarity-switching="1"` and flushing layout (`void rootEl.offsetWidth`)
 * on opposite-polarity transitions (`Paper/Light` <-> `Ink/Dark` or reduced motion),
 * then removing `data-polarity-switching` on `requestAnimationFrame` so same-polarity
 * `260ms linear` transitions work normally thereafter!
 */
export function applyThemeWithPolarityGuard(
    rootEl: HTMLElement,
    nextTheme: EffectiveThemeId,
    options?: ApplyThemeOptions,
): { readonly suppressedTransition: boolean; readonly isDarkPolarity: boolean } {
    const prevAttr = (rootEl.getAttribute('data-acm-theme') ||
        rootEl.getAttribute('data-theme') ||
        'dark') as EffectiveThemeId;
    const reducedMotion =
        options?.prefersReducedMotion ??
        (typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    const suppress = shouldSuppressPolarityTransition(prevAttr, nextTheme, reducedMotion);
    if (suppress) {
        rootEl.setAttribute('data-polarity-switching', '1');
        void rootEl.offsetWidth;
    }

    if (rootEl.getAttribute('data-acm-theme') !== nextTheme) { rootEl.setAttribute('data-acm-theme', nextTheme); }
    if (rootEl.getAttribute('data-theme') !== nextTheme) { rootEl.setAttribute('data-theme', nextTheme); }
    if (options?.a11yPatternOverlay !== undefined) {
        const flag = options.a11yPatternOverlay ? 'true' : 'false';
        if (rootEl.getAttribute('data-a11y-pattern') !== flag) { rootEl.setAttribute('data-a11y-pattern', flag); }
    }

    if (suppress) {
        void rootEl.offsetWidth;
        const schedule =
            options?.requestFrame ??
            (typeof requestAnimationFrame === 'function'
                ? (cb: () => void) => {
                      requestAnimationFrame(() => cb());
                  }
                : (cb: () => void) => {
                      setTimeout(cb, 0);
                  });
        schedule(() => {
            rootEl.removeAttribute('data-polarity-switching');
        });
    }

    return {
        suppressedTransition: suppress,
        isDarkPolarity: isDarkPolarityTheme(nextTheme),
    };
}

export interface SystemThemeControllerConfig {
    readonly rootEl: HTMLElement;
    readonly getSettings: () => {
        readonly themeMode: ThemeModeSetting;
        readonly autoThemePair: AutoThemePair;
        readonly a11yPatternOverlay: boolean;
    };
    readonly detectHostHighContrast?: () => HighContrastThemeId | null;
    readonly onEffectiveThemeChanged?: (theme: EffectiveThemeId) => void;
}

export function bindSystemThemeMediaListeners(
    config: SystemThemeControllerConfig,
    win: Window = window,
): { syncNow: () => EffectiveThemeId; dispose: () => void } {
    const darkMq = typeof win.matchMedia === 'function' ? win.matchMedia('(prefers-color-scheme: dark)') : null;
    const forcedMq = typeof win.matchMedia === 'function' ? win.matchMedia('(forced-colors: active)') : null;
    const contrastMq = typeof win.matchMedia === 'function' ? win.matchMedia('(prefers-contrast: more)') : null;
    const reducedMq = typeof win.matchMedia === 'function' ? win.matchMedia('(prefers-reduced-motion: reduce)') : null;

    const root = config.rootEl;
    const html = root?.ownerDocument?.documentElement;
    // Theme attributes written by this controller are outputs, never input to Auto.
    const hostTheme = (): EffectiveThemeId | null => {
        const kind = root.getAttribute('data-vscode-theme-kind')
            || root.getAttribute('data-acm-host-theme') || html?.getAttribute('data-acm-host-theme');
        const has = (id: string) => kind === id || kind === 'vscode-' + id || (!kind && root.classList?.contains('vscode-' + id));
        if (has('high-contrast-light') || kind === 'hc-light') { return 'hc-light'; }
        if (has('high-contrast') || kind === 'hc-dark' || kind === 'hc') { return 'hc-dark'; }
        if (has('light')) { return 'light'; }
        if (has('dark')) { return 'dark'; }
        return null;
    };

    const syncNow = (): EffectiveThemeId => {
        const settings = config.getSettings();
        const host = hostTheme();
        const prefersDark = host ? isDarkPolarityTheme(host) : (darkMq?.matches ?? true);
        const highContrast = config.detectHostHighContrast?.()
            ?? (host === 'hc-light' || host === 'hc-dark' ? host
                : forcedMq?.matches || contrastMq?.matches ? (prefersDark ? 'hc-dark' : 'hc-light') : null);
        const effective = resolveEffectiveThemeId({
            themeMode: settings.themeMode,
            autoThemePair: settings.autoThemePair,
            prefersDark,
            hostHighContrast: highContrast,
        });
        const options = {
            a11yPatternOverlay: settings.a11yPatternOverlay,
            prefersReducedMotion: reducedMq?.matches ?? false,
        };
        applyThemeWithPolarityGuard(root, effective, options);
        if (html && html !== root) { applyThemeWithPolarityGuard(html, effective, options); }
        config.onEffectiveThemeChanged?.(effective);
        return effective;
    };

    const handler = (): void => {
        syncNow();
    };
    darkMq?.addEventListener?.('change', handler);
    forcedMq?.addEventListener?.('change', handler);
    contrastMq?.addEventListener?.('change', handler);
    const observer = typeof MutationObserver === 'function' && root ? new MutationObserver(handler) : null;
    observer?.observe(root, { attributes: true, attributeFilter: ['class', 'data-vscode-theme-kind', 'data-acm-host-theme', 'data-acm-theme'] });
    if (html) { observer?.observe(html, { attributes: true, attributeFilter: ['data-acm-host-theme'] }); }

    return {
        syncNow,
        dispose: () => {
            darkMq?.removeEventListener?.('change', handler);
            forcedMq?.removeEventListener?.('change', handler);
            contrastMq?.removeEventListener?.('change', handler);
            observer?.disconnect();
        },
    };
}

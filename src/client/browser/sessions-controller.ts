import { esc } from '../../webview-helpers';
import {
    defaultSessionFilters, selectSessions, sessionCallIndex, stableSession,
    type SessionFilters, type SessionsSource, type SessionResult,
} from '../../webview-sessions-data';
import { sessionsView, type SessionsViewState } from '../../webview-sessions-view';
import type { PersistentDrawerController } from './drawer-shell';

export interface SessionsController {
    refresh(): void;
    withhold(notice: Element): void;
    showDirectory(overview: SessionFilters['overview']): void;
    purge(): void;
    dispose(): void;
    openSession(handle: string, requestId?: string): boolean;
}

interface Options {
    container: HTMLElement;
    drawer?: PersistentDrawerController;
    onOpenRequests: (sessionHandle: string, requestId?: string) => boolean;
    onReturnToRequests?: (handle: string, id: string) => boolean;
}

/** The slot survives Tab patches. Keep transient search and display names out of VS Code state. */
export function mountSessionsController({ container, drawer, onOpenRequests, onReturnToRequests }: Options): SessionsController {
    let root: HTMLElement | null = null;
    let source: SessionsSource | null = null;
    let filters = defaultSessionFilters();
    let state: SessionsViewState = { metric: 'tokens', top: 'tokens', histogram: 'requests' };
    let layout = 'list';
    let charts = false;
    let activity = false;
    let matches: SessionResult[] | undefined;
    let detail: { key: string; id?: string; matchedId?: string; origin?: string; trigger: string; all: boolean } | null = null;
    const rows = new Map<string, HTMLElement>();
    const collapsed = new Set<string>();
    const management = new Set<string>();
    const doc = container.ownerDocument;
    const abort = new AbortController();
    const listen = { signal: abort.signal };
    const get = <T extends HTMLElement = HTMLElement>(selector: string) => root?.querySelector<T>(selector);

    function close(restoreFocus = true): void {
        if (drawer?.getActiveKind() === 'session') {
            drawer.close({ restoreFocus });
            drawer.rootEl.querySelectorAll('#acmPersistentDrawerTitle,#acmPersistentDrawerSubtitle').forEach(node => node.replaceChildren());
        }
        const inline = get('[data-sx-inline]');
        if (inline) { inline.replaceChildren(); inline.hidden = true; }
        if (restoreFocus && detail) {
            (get(detail.trigger) || rows.get(detail.key)?.querySelector<HTMLElement>('[data-sx-open]') || get('#historySearchInput'))
                ?.focus({ preventScroll: true });
        }
        detail = null;
    }

    function show(key: string, id?: string, all = true, patch = false, trigger?: HTMLElement): boolean {
        const item = source?.items.find(s => s.key === key);
        if (!item || !source) { return false; }
        const matched = matches?.find(r => r.item === item)?.calls;
        if (!all && matches && !matched) { return false; }
        const calls = !all && matched ? matched : item.calls;
        const index = sessionCallIndex(calls, id);
        if (id && index < 0) { return false; }
        const selected = calls[index]?.id;
        const view = sessionsView(source);
        // Only an explicit, exact entry from Requests has a return route. A
        // timeline hop changes the selection but never the original pair.
        const initial = patch ? detail?.origin : onReturnToRequests && !trigger ? id : undefined;
        const origin = initial && item.calls.some(c => c.id === initial) ? initial : undefined;
        const bodyHtml = view.detail(item, selected, matched, all, !!origin);
        const rowTrigger = rows.get(key)?.querySelector<HTMLElement>('[data-sx-open]');
        const selector = trigger?.id ? '#' + trigger.id : detail?.key === key && patch
            ? detail.trigger : rowTrigger?.isConnected && rowTrigger.id ? '#' + rowTrigger.id : '#historySearchInput';
        const matchedId = all && patch ? detail?.matchedId : selected;
        detail = { key, id: selected, matchedId, origin, trigger: selector, all };
        const panel = drawer?.rootEl || get('[data-sx-inline]');
        const hadFocus = patch && panel?.contains(doc.activeElement);
        if (drawer) {
            drawer.openOrPatch({
                key: 'session:' + key, kind: 'session', trigger: selector,
                titleHtml: esc(item.title), subtitleHtml: esc(item.project), bodyHtml,
            }, { fromPollTick: patch });
        } else if (panel) {
            panel.hidden = false;
            panel.innerHTML = bodyHtml;
            if (!patch) { panel.querySelector<HTMLElement>('button')?.focus(); }
        }
        if (panel && hadFocus && !panel.contains(doc.activeElement)) {
            panel.querySelector<HTMLElement>('[data-sx-request][aria-pressed=true]:enabled')?.focus({ preventScroll: true });
        }
        return true;
    }

    function arrange(results: SessionResult[], view: ReturnType<typeof sessionsView>): void {
        const list = get('#historyGroups');
        if (!list) { return; }
        const fragment = doc.createDocumentFragment();
        const groups = new Map<string, HTMLDetailsElement>();
        const counts = new Map<string, number>();
        const children = new Map<string, SessionResult[]>();
        const included = new Set(results.map(r => r.item.key));
        for (const result of results) {
            const { workspace, parent } = result.item;
            counts.set(workspace, (counts.get(workspace) ?? 0) + 1);
            if (parent && included.has(parent)) {
                const nodes = children.get(parent) ?? [];
                nodes.push(result);
                children.set(parent, nodes);
            }
        }
        const seen = new Set<string>();
        const append = (result: SessionResult, depth: number) => {
            const item = result.item;
            if (seen.has(item.key) || depth > 16) { return; }
            seen.add(item.key);
            const row = rows.get(item.key);
            if (!row) { return; }
            const line = row.querySelector<HTMLElement>('[data-sx-open]');
            if (line) { line.innerHTML = view.line(result); }
            row.style.setProperty('--sx-depth', String(Math.min(4, depth)));
            if (layout === 'project') {
                let group = groups.get(item.workspace);
                if (!group) {
                    group = doc.createElement('details');
                    group.className = 'sx-group';
                    group.dataset.sxGroup = item.workspace;
                    group.open = !collapsed.has(item.workspace);
                    const summary = doc.createElement('summary');
                    summary.id = 'sx-group-' + item.workspace.replace(':','-');
                    summary.textContent = item.project + ' · ' + counts.get(item.workspace);
                    group.append(summary);
                    groups.set(item.workspace, group);
                    fragment.append(group);
                }
                group.append(row);
            } else {
                fragment.append(row);
            }
            if (layout === 'tree') { children.get(item.key)?.forEach(child => append(child, depth + 1)); }
        };
        if (layout === 'tree') {
            for (const r of results) {
                if (!r.item.parent || !included.has(r.item.parent)) { append(r, 0); }
            }
        }
        // Include malformed cycles, orphans and depth overflows exactly once.
        for (const r of results) { append(r, 0); }
        if (!results.length) { list.innerHTML = view.empty(); }
        else { list.replaceChildren(fragment); }
    }

    function render(refreshing = false): void {
        if (!root || !source) { return; }
        const focus = doc.activeElement instanceof HTMLElement && root.contains(doc.activeElement)
            ? doc.activeElement : null;
        const view = sessionsView(source);
        const selected = selectSessions(source, filters);
        get('[data-sx-error]')?.replaceChildren();
        matches = Object.entries(filters).some(([key,value]) => key !== 'sort' && value) ? selected.results : undefined;
        root.dataset.charts = String(charts);
        const stats = get('[data-sx-analytics]');
        if (stats) { stats.innerHTML = view.analytics(selected, filters, state, activity); }
        for (const field of root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-sx-field]')) {
            const value = String(filters[field.dataset.sxField as keyof SessionFilters]);
            if (value !== field.value) { field.value = value; }
        }
        for (const btn of root.querySelectorAll<HTMLElement>('[data-sx-span], [data-sx-layout]')) {
            btn.setAttribute('aria-pressed', String(!filters.overview && !filters.bucket && btn.dataset.sxSpan === String(filters.span) || btn.dataset.sxLayout === layout));
        }
        const chips = get('[data-sx-chips]');
        if (chips) { chips.innerHTML = view.chips(filters); }
        get('[data-sx-charts]')?.setAttribute('aria-expanded', String(charts));
        const count = get('[data-sx-count]');
        if (count) { count.textContent = view.count(selected.results.length); }
        arrange(selected.results, view);
        if (detail && (!drawer || drawer.getActiveKey() === 'session:' + detail.key)) {
            // Never rebind a stale request or a positional fallback session after a poll.
            if ((refreshing && !stableSession(detail.key)) || !show(detail.key, detail.id, detail.all, true)) {
                close(false);
                const status = get('[data-sx-error]');
                if (status) { status.textContent = view.missing; }
                if (doc.activeElement === doc.body) { get('#historySearchInput')?.focus({ preventScroll: true }); }
            }
        } else { detail = null; }
        if (focus && !root.contains(doc.activeElement)) {
            const next = focus.id && doc.getElementById(focus.id);
            if (next) { next.focus({ preventScroll: true }); }
            else { get('#historySearchInput')?.focus({ preventScroll: true }); }
        }
    }

    function saveDisclosure(el: HTMLDetailsElement): void {
        const group = el.dataset.sxGroup;
        if (group !== undefined) {
            if (el.open) { collapsed.delete(group); } else { collapsed.add(group); }
        }
        const key = el.closest<HTMLElement>('[data-history-row]')?.dataset.sessionHandle;
        if (key) {
            if (el.open) { management.add(key); } else { management.delete(key); }
        }
    }

    function refresh(): void {
        const next = container.querySelector<HTMLElement>('[data-sessions-v2]');
        if (next === root) { return; }
        const template = next?.querySelector<HTMLTemplateElement>('template[data-sx-source]');
        // A slot replacement can beat the browser's queued toggle event.
        root?.querySelectorAll<HTMLDetailsElement>('.sx-group,.sx-manage').forEach(saveDisclosure);
        root = next;
        source = null;
        matches = undefined;
        rows.clear();
        if (root && template) {
            try { source = JSON.parse(template.content.textContent || '') as SessionsSource; } catch { /* fail closed */ }
        }
        if (!root || !source?.items) { close(false); return; }
        for (const row of root.querySelectorAll<HTMLElement>('[data-history-row]')) {
            const key = row.dataset.sessionHandle;
            if (!key) { continue; }
            rows.set(key, row);
            const manage = row.querySelector<HTMLDetailsElement>('.sx-manage');
            if (manage) { manage.open = management.has(key); }
        }
        render(true);
    }

    function handleClick(event: Event): void {
        const btn = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
        if (!btn || btn.disabled || !source || !root) { return; }
        const d = btn.dataset;
        if (d.sxBack !== undefined) { close(); return; }
        if (d.sxOpen) { show(d.sxOpen, undefined, false, false, btn); return; }
        if (d.sxRange && detail) {
            const all = d.sxRange === 'all';
            const matched = matches?.find(r => r.item.key === detail?.key)?.calls;
            const id = all || matched?.some(c => c.id === detail?.id) ? detail.id : detail.matchedId;
            if (!show(detail.key, id, all, true)) { show(detail.key, undefined, all, true); }
            return;
        }
        if (d.sxRequest !== undefined && detail) {
            show(detail.key, d.sxRequest, detail.all, true);
            return;
        }
        if (d.sxRequests || d.sxReturn !== undefined) {
            const accepted = d.sxRequests ? onOpenRequests(d.sxRequests, d.sxId || undefined)
                : detail?.origin && onReturnToRequests?.(detail.key, detail.origin);
            if (accepted) { close(false); }
            else {
                const status = btn.closest('[data-turn-drawer]')?.querySelector('[data-sx-error]') || get('[data-sx-error]');
                if (status) {
                    if (btn.closest('[data-turn-drawer]')) { btn.after(status); }
                    status.textContent = sessionsView(source).missing;
                }
            }
            return;
        }
        if (d.sxSpan !== undefined) { filters.span = Number(d.sxSpan); filters.bucket = ''; filters.overview = null; }
        else if (d.sxLayout) { layout = d.sxLayout; }
        else if (d.sxCharts !== undefined) { charts = !charts; }
        else if (d.sxActivity !== undefined) { activity = !activity; }
        else if (d.sxReset !== undefined) { filters = defaultSessionFilters(); collapsed.clear(); }
        else if (d.sxMetric) { state.metric = d.sxMetric as SessionsViewState['metric']; }
        else if (d.sxTop) { state.top = d.sxTop as SessionsViewState['top']; }
        else if (d.sxHistogram) { state.histogram = d.sxHistogram as SessionsViewState['histogram']; }
        else if (d.sxPick) {
            const key = d.sxPick as keyof SessionFilters;
            const value = d.value ?? '';
            const reset = defaultSessionFilters();
            if (!Object.hasOwn(reset, key)) { return; }
            filters = { ...filters, [key]: value && value !== filters[key] ? value : reset[key] };
            if (key === 'project') { collapsed.delete(filters.project); }
        } else { return; }
        render();
    }
    container.addEventListener('click', handleClick, listen);
    drawer?.rootEl.addEventListener('click', handleClick, listen);
    container.addEventListener('toggle', e => {
        const el = e.target;
        if (!(el instanceof HTMLDetailsElement) || !root?.contains(el)) { return; }
        saveDisclosure(el);
    }, { ...listen, capture: true });
    container.addEventListener('change', event => {
        const el = event.target;
        if (el instanceof HTMLSelectElement && el.dataset.sxField) {
            filters = { ...filters, [el.dataset.sxField]: el.value };
            if (el.dataset.sxField === 'project') { collapsed.delete(el.value); }
            render();
        }
    }, listen);
    function search(event: Event): void {
        const el = event.target;
        if (el instanceof HTMLInputElement && el.id === 'historySearchInput' && filters.query !== el.value) {
            filters.query = el.value;
            render();
        }
    }
    container.addEventListener('input', e => { if (!(e instanceof InputEvent && e.isComposing)) { search(e); } }, listen);
    container.addEventListener('compositionend', search, listen);
    function purge(): void {
        close(false);
        rows.clear();
        collapsed.clear();
        management.clear();
        filters = defaultSessionFilters();
        matches = undefined;
        source = null;
        root?.replaceChildren();
        root = null;
    }
    return {
        refresh, purge,
        openSession(key,id) {
            return stableSession(key) && (id === undefined || /^r:[a-f0-9]{24}$/.test(id)) && show(key,id);
        },
        withhold(notice) {
            // Keep the composing input attached, but drop the old source, titles and totals.
            close(false);
            source = null;
            matches = undefined;
            rows.clear();
            root?.querySelectorAll(':scope > :not(.sx-toolbar), .sx-toolbar select').forEach(el => el.remove());
            root?.prepend(notice);
        },
        showDirectory(overview) {
            close(false);
            filters = { ...defaultSessionFilters(), overview };
            collapsed.clear();
            management.clear();
            layout = 'list';
            charts = activity = false;
            render();
            root?.querySelectorAll<HTMLDetailsElement>('.sx-manage[open]').forEach(panel => { panel.open = false; });
        },
        dispose() { abort.abort(); rows.clear(); source = null; matches = undefined; root = null; detail = null; },
    };
}

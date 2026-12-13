import { TOOL_CATEGORY_PATTERN_IDS, renderPatternOverlaySvgHtml } from '../../core/svg-print-patterns';
import { setCopyRegisterInMemory, tOverviewTitleHtml, type CopyRegister, type Language } from '../../i18n-core';
import type { AutoThemePair, EffectiveThemeId, ThemeModeSetting } from '../../webview-editorial-styles';
import { bindSystemThemeMediaListeners } from './drawer-shell';

interface Appearance {
    themeMode: ThemeModeSetting;
    autoThemePair: AutoThemePair;
    a11yPatternOverlay: boolean;
    copyRegister: CopyRegister;
}
type Key = keyof Appearance;
type Value = Appearance[Key];
const keys: readonly Key[] = ['themeMode', 'autoThemePair', 'a11yPatternOverlay', 'copyRegister'];

function isKey(key: string): key is Key {
    return keys.some(k => k === key);
}

function asPreference(key: Key, value: unknown): Value | undefined {
    switch (key) {
        case 'themeMode': return value === 'light' || value === 'dark' || value === 'paper' || value === 'ink' || value === 'auto' ? value : undefined;
        case 'autoThemePair': return value === 'light-dark' || value === 'paper-ink' ? value : undefined;
        case 'a11yPatternOverlay': return typeof value === 'boolean' ? value : undefined;
        case 'copyRegister': return value === 'plain' || value === 'technical' ? value : undefined;
    }
}

/** Repaint the existing charts immediately, without resetting their filters or waiting for a poll. */
function paintPatterns(doc: Document, enabled: boolean): void {
    // Ring, map, strip and swatches use the chart's own CSS variables. Only the
    // 400-cell grid needs SVG nodes added or removed. Its permanent hatches stay put.
    for (const cell of doc.querySelectorAll<HTMLElement>('.wf-cell[data-partition-key]')) {
        const key = cell.dataset.partitionKey;
        if (!key || key === 'free' || key === 'other') { continue; }
        const overlay = cell.querySelector('svg.acm-pat-fill-svg');
        if (!enabled) { overlay?.remove(); continue; }
        if (overlay) { continue; }
        const color = cell.style.getPropertyValue('--cx-color');
        const slot = color.match(/var\(--c([1-9])\)/);
        if (slot) {
            const pattern = TOOL_CATEGORY_PATTERN_IDS[Number(slot[1]) - 1];
            cell.insertAdjacentHTML('afterbegin', renderPatternOverlaySvgHtml(pattern, color, true));
        }
    }

    // The settings preview uses the original series order. Derive the slot from
    // its current fill so an unrelated chart cannot change it by reusing a key.
    for (const rect of doc.querySelectorAll<SVGRectElement>('#settingsGroupDisplay [data-partition-key] svg rect[fill]')) {
        const fill = rect.getAttribute('fill');
        const slot = TOOL_CATEGORY_PATTERN_IDS.findIndex((id, index) =>
            fill === (enabled ? 'var(--c' + (index + 1) + ')' : 'url(#' + id + ')'));
        if (slot >= 0) {
            rect.setAttribute('fill', enabled ? 'url(#' + TOOL_CATEGORY_PATTERN_IDS[slot] + ')' : 'var(--c' + (slot + 1) + ')');
        }
    }
}

/** Apply an explicit user choice before posting. Only trusted host events confirm persisted values. */
export function mountPanelAppearance(options: {
    doc: Document;
    send: (key: Key, value: Value, done: (ok: boolean) => void) => void;
    onFailed: () => void;
    onChartChange: (register: CopyRegister, patterns: boolean) => void;
}) {
    const { doc } = options;
    const body = doc.body;
    const state: Appearance = {
        themeMode: 'light', autoThemePair: 'light-dark', a11yPatternOverlay: false, copyRegister: 'plain',
    };
    const mode = body?.getAttribute('data-theme-mode');
    if (mode === 'paper' || mode === 'ink' || mode === 'dark' || mode === 'auto') { state.themeMode = mode; }
    if (body?.getAttribute('data-auto-theme-pair') === 'paper-ink') { state.autoThemePair = 'paper-ink'; }
    if (body?.getAttribute('data-copy-register') === 'technical') { state.copyRegister = 'technical'; }
    state.a11yPatternOverlay = body?.getAttribute('data-a11y-pattern') === 'true';
    const confirmed = { ...state };
    let paintedPatterns = state.a11yPatternOverlay;
    const pending = new Map<Key, Value>();
    let effective: EffectiveThemeId = 'light';
    let disposed = false;
    function syncContrastNote(): void {
        const note = doc.getElementById('panelHighContrastNote');
        if (note) { note.hidden = effective !== 'hc-dark' && effective !== 'hc-light'; }
    }
    const theme = bindSystemThemeMediaListeners({
        rootEl: body,
        getSettings: () => state,
        onEffectiveThemeChanged: next => {
            effective = next;
            syncContrastNote();
        },
    });

    function syncControls(): void {
        syncContrastNote();
        for (const key of ['themeMode', 'autoThemePair', 'copyRegister'] as const) {
            const select = doc.getElementById(key + 'Select') as HTMLSelectElement | null;
            if (select && select.value !== state[key]) { select.value = state[key]; }
        }
        const checkbox = doc.getElementById('toggleA11yPatternOverlay') as HTMLInputElement | null;
        if (checkbox) { checkbox.checked = state.a11yPatternOverlay; }
        const pair = doc.getElementById('autoThemePairField');
        if (pair) { pair.hidden = state.themeMode !== 'auto'; }
        for (const node of Array.from(doc.querySelectorAll<HTMLElement>('[data-register-example]'))) {
            node.hidden = node.getAttribute('data-register-example') !== state.copyRegister;
        }
        for (const node of Array.from(doc.querySelectorAll<HTMLElement>('[data-action="toggleA11yPatterns"]'))) {
            node.setAttribute('aria-pressed', String(state.a11yPatternOverlay));
        }
    }

    function paint(chartChange: boolean): void {
        if (!body || disposed) { return; }
        for (const el of [body, doc.documentElement]) {
            if (!el?.setAttribute) { continue; }
            el.setAttribute('data-theme-mode', state.themeMode);
            el.setAttribute('data-auto-theme-pair', state.autoThemePair);
            el.setAttribute('data-copy-register', state.copyRegister);
        }
        theme.syncNow();
        syncControls();
        setCopyRegisterInMemory(state.copyRegister);
        if (!chartChange) { return; }
        const rawLang = body.getAttribute('data-lang');
        const lang: Language = rawLang === 'zh' || rawLang === 'en' ? rawLang : 'both';
        const heading = doc.getElementById('overview-heading');
        if (heading && !heading.querySelector('.overview-session-title')) {
            heading.innerHTML = tOverviewTitleHtml(state.copyRegister, lang);
        }
        if (paintedPatterns !== state.a11yPatternOverlay) {
            paintedPatterns = state.a11yPatternOverlay;
            paintPatterns(doc, paintedPatterns);
        }
        options.onChartChange(state.copyRegister, state.a11yPatternOverlay);
    }

    function save(key: Key): void {
        const value = state[key];
        pending.set(key, value);
        options.send(key, value, ok => {
            if (!disposed && pending.get(key) === value) { settle(key, ok); }
        });
    }
    function settle(key: Key, ok: boolean): void {
        const sent = pending.get(key);
        if (sent === undefined) { return; }
        pending.delete(key);
        if (ok) { Object.assign(confirmed, { [key]: sent }); }
        if (state[key] !== sent) {
            if (state[key] !== confirmed[key]) { save(key); }
        } else if (!ok) {
            Object.assign(state, { [key]: confirmed[key] });
            paint(key === 'copyRegister' || key === 'a11yPatternOverlay');
            options.onFailed();
        }
    }
    function commit(key: string, input: unknown): boolean {
        if (!isKey(key)) { return false; }
        const next = asPreference(key, input);
        if (next !== undefined && next !== state[key]) {
            Object.assign(state, { [key]: next });
            paint(key === 'copyRegister' || key === 'a11yPatternOverlay');
            if (!pending.has(key)) { save(key); }
        }
        return true;
    }

    function sync(raw: unknown): void {
        if (!raw || typeof raw !== 'object') { return; }
        const values = raw as Record<string, unknown>;
        let changed = false;
        let charts = false;
        for (const key of keys) {
            const next = asPreference(key, values[key]);
            if (next === undefined || pending.has(key)) { continue; }
            Object.assign(confirmed, { [key]: next });
            if (state[key] === next) { continue; }
            Object.assign(state, { [key]: next });
            changed = true;
            charts ||= key === 'copyRegister' || key === 'a11yPatternOverlay';
        }
        if (changed) { paint(charts); }
    }

    if (body?.hasAttribute?.('data-acm-theme')) { paint(false); }
    return {
        commit, sync, syncControls,
        saved(key: unknown, ok: boolean) {
            if (typeof key === 'string' && isKey(key)) { settle(key, ok); }
        },
        get settings(): Readonly<Appearance> { return state; },
        get effectiveTheme() { return effective; },
        dispose() { disposed = true; pending.clear(); theme.dispose(); },
    };
}

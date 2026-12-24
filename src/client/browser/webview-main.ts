/**
 * Independent browser WebView client runtime for Antigravity Context Monitor.
 *
 * Compiled and typechecked under `tsconfig.client.json` (`lib: ["ES2022", "DOM", "DOM.Iterable"]`)
 * and bundled via `esbuild` into a self-contained browser IIFE with deterministic content-hash `buildId`.
 *
 * Security & Lifecycle Guarantees:
 * - Zero `Function.prototype.toString()` stitching (`collectPricingInputOverrides` is imported directly).
 * - Preserves strict Wave 1B `window.message` origin/source/bridge validation.
 * - Preserves fail-closed `body[data-privacy-masked]` sync, opaque `data-account-handle`,
 *   host re-render on unmask, and immediate DOM + cache purge on re-mask.
 * - Clean lifecycle with idempotent mount, clean `unmount()`, and automatic hot-reinjection
 *   when `buildId` changes across same-version rebuilds.
 */

import { collectPricingInputOverrides, type PricingInputLike } from '../pricing-overrides';
import {
    resolveRouteFocusTarget,
    resolveTabRoute,
    type CanonicalRouteTabId,
} from '../../core/tab-routes';
import type { DualLayerTipTopic } from '../../i18n-core';
import type { CtxInspectorDrawerData } from '../../webview-context-tab';
import { mountPanelAppearance } from './panel-appearance';
import { createPaletteBridge, patchPaletteSettings } from './palette-bridge';
import { clearDisplayFilters, createDisplayPrivacyController, type DisplayPolicy, type DisplayPrivacyUpdate } from './display-privacy';
import { CURRENCY_PRESETS, isCurrencyCode, isValidCustomFxRate, normalizeCurrencyCode, type CurrencyInput } from '../../core/currency';
import { esc } from '../../webview-helpers';
import { decodeRequestRows, type RequestLedgerRow, type RequestModelTariff, type RequestRowsIsland } from '../../webview-requests-tab';
import { mountContextTabController, type ContextTabClientController } from './context-treemap';
import {
    createPersistentDrawerController,
    createSingleOpenPopoverManager,
    type PersistentDrawerController,
    type SingleOpenPopoverManager,
} from './drawer-shell';
import { mountSessionsController, type SessionsController } from './sessions-controller';
import { matchesSessionRequest, stableSession } from '../../webview-sessions-data';
import { mountRequestsVirtualizer, type RequestsVirtualizerHandle } from './requests-virtualizer';
import type {
    AcmWindowGlobal,
    CdpLauncherStatusLike,
    CdpStatusLike,
    UpdateStatusLike,
    VsCodeApiLike,
    WebviewClientBootstrapConfigV118,
    WebviewClientRuntimeHandle,
    WebviewSavedState,
} from './webview-types';

declare const acquireVsCodeApi: (() => VsCodeApiLike) | undefined;

type CleanupFn = () => void;

interface CopyButtonEl extends HTMLElement {
    _copyResetTimer?: ReturnType<typeof setTimeout> | null;
}

interface RichTipData {
    title: string;
    body: string;
    meta: string;
    htmlId: string;
    key: string;
}

interface IncrementalUpdatePayload extends DisplayPrivacyUpdate {
    displayCurrency?: unknown;
    customFxCurrency?: unknown;
    customFxRate?: unknown;
    paletteView?: unknown;
    tabs?: Record<string, unknown>;
    time?: string;
    mastheadControls?: string;
    nativeHud?: string;
    privacyMasked?: boolean;
    showPanelHoverTooltips?: boolean;
    cdpStatus?: CdpStatusLike;
    updateStatus?: UpdateStatusLike;
    globalRules?: Record<string, unknown>;
    snapshot?: DisplayPrivacyUpdate & {
        paletteView?: unknown;
        tabs?: Record<string, unknown>;
        time?: string;
        privacyMasked?: boolean;
        lockToMainAgent?: boolean;
        showPanelHoverTooltips?: boolean;
        cdpStatus?: CdpStatusLike;
        updateStatus?: UpdateStatusLike;
        appSettings?: Record<string, unknown>;
        settings?: Record<string, unknown>;
        data?: {
            paletteView?: unknown;
            cdpStatus?: CdpStatusLike;
            updateStatus?: UpdateStatusLike;
            globalRules?: Record<string, unknown>;
            appSettings?: Record<string, unknown>;
            settings?: Record<string, unknown>;
        };
        meta?: {
            overlayTargetTab?: {
                seq?: unknown;
                tab?: unknown;
            };
        };
    };
}

export function mountWebviewClient(config: WebviewClientBootstrapConfigV118): WebviewClientRuntimeHandle {
    const win = window as unknown as AcmWindowGlobal;
    const buildId = typeof config.buildId === 'string' ? config.buildId : '';

    const existing = win.__ACM_WEBVIEW_CLIENT__;
    if (existing && existing.buildId === buildId && buildId) {
        return {
            installed: true,
            reused: true,
            buildId,
            unmount: existing.unmount,
            getStatus: existing.getStatus,
        };
    }
    if (existing && typeof existing.unmount === 'function') {
        try { existing.unmount(); } catch { /* ignore */ }
    }

    const byId = (id: string): HTMLElement | null => document.getElementById(id);
    const strings = config.strings;
    const extraStrings = (config.strings || {}) as unknown as Record<string, string | undefined>;
    const a11yStrings = (config.a11y || {}) as Partial<NonNullable<WebviewClientBootstrapConfigV118['a11y']>>;
    const subscriptionPlanPlaceholders = config.subscriptionPlanPlaceholders || {};
    const defaultSubscriptionFeePlaceholder = config.defaultSubscriptionFeePlaceholder || '';

    let lastPoliteAnnouncement = '';
    function announcePolite(message?: string): void {
        const text = (message || '').trim();
        if (!text) { return; }
        const region = byId('acmLiveRegion');
        if (!region) { return; }
        region.textContent = text === lastPoliteAnnouncement ? (text + '\u200B') : text;
        lastPoliteAnnouncement = text;
    }

    const cleanups: CleanupFn[] = [];
    const activeTimers = new Set<ReturnType<typeof setTimeout>>();
    let isMounted = true;

    function addTrackedListener(
        target: EventTarget | null | undefined,
        type: string,
        listener: EventListener,
        options?: boolean | AddEventListenerOptions,
    ): void {
        if (!target || typeof target.addEventListener !== 'function') { return; }
        target.addEventListener(type, listener, options);
        cleanups.push(() => {
            if (typeof target.removeEventListener === 'function') {
                target.removeEventListener(type, listener, options);
            }
        });
    }

    function scheduleTimeout(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
        const timer = setTimeout(() => {
            activeTimers.delete(timer);
            if (!isMounted) { return; }
            fn();
        }, ms);
        activeTimers.add(timer);
        return timer;
    }

    function cancelTrackedTimeout(timer: ReturnType<typeof setTimeout> | null | undefined): void {
        if (timer !== null && timer !== undefined) {
            activeTimers.delete(timer);
            if (typeof clearTimeout === 'function') {
                clearTimeout(timer);
            }
        }
    }

    function raf(fn: () => void): void {
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
                if (!isMounted) { return; }
                fn();
            });
        } else {
            fn();
        }
    }

    const bridge = (window as unknown as AcmWindowGlobal).__ACM_BRIDGE__ || null;
    const hasIdeHostNonceConsumer = typeof win.__ACM_CONSUME_HOST_NONCE__ === 'function';
    let ideHostNonce = '';
    if (hasIdeHostNonceConsumer) {
        try {
            const consumed = win.__ACM_CONSUME_HOST_NONCE__!();
            if (typeof consumed === 'string' && consumed.length > 0) {
                ideHostNonce = consumed;
            }
        } catch { /* ignore */ }
    }
    const vscode: VsCodeApiLike = (bridge && typeof bridge.asVsCodeApi === 'function')
        ? bridge.asVsCodeApi()
        : (typeof acquireVsCodeApi === 'function'
            ? acquireVsCodeApi()
            : (typeof win.acquireVsCodeApi === 'function'
                ? win.acquireVsCodeApi()
                : { getState: () => ({}), setState: () => {}, postMessage: () => {} }));

    function sendBridgeOrPost(
        payload: Record<string, unknown>,
        onBridgeResult: (data: Record<string, unknown> | null) => void,
        onBridgeError?: (err?: unknown) => void,
        onPostFallback?: () => void,
    ): void {
        if (bridge && bridge.surface !== 'vscode' && typeof bridge.sendAction === 'function') {
            Promise.resolve(bridge.sendAction(payload)).then((res) => {
                const raw = res && typeof res === 'object' ? (res as Record<string, unknown>) : null;
                const inner = raw && raw.result && typeof raw.result === 'object' ? (raw.result as Record<string, unknown>) : null;
                const merged = inner
                    ? (inner.ok === undefined && typeof raw?.ok === 'boolean' ? Object.assign({ ok: raw.ok }, inner) : inner)
                    : raw;
                onBridgeResult(merged);
            }).catch((err) => {
                if (onBridgeError) { onBridgeError(err); }
            });
        } else {
            vscode.postMessage(payload);
            if (onPostFallback) { onPostFallback(); }
        }
    }

    function getOwnPageOrigin(): string {
        try {
            if (window.location && typeof window.location.origin === 'string' && window.location.origin && window.location.origin !== 'null') {
                return window.location.origin;
            }
            if (window.location && typeof window.location.href === 'string' && window.location.href && typeof URL === 'function') {
                const parsed = new URL(window.location.href);
                if (parsed && parsed.origin && parsed.origin !== 'null') { return parsed.origin; }
            }
        } catch { /* ignore */ }
        return '';
    }

    /**
     * Strict sender/channel validator for incoming window message events.
     * - Under App Sidecar host-bridge: delegates to `bridge.isTrustedHostEvent`.
     * - Under real VS Code / Antigravity IDE webview: authenticates per-document
     *   host nonce (`__acmHostNonce`) consumed once at mount (works reliably even
     *   when VS Code shadows `window.parent === window`).
     * - Under standalone unit-test harnesses without a nonce consumer: enforces
     *   origin/source validation.
     */
    function isTrustedHostMessageEvent(event: MessageEvent): boolean {
        if (!event || !event.data || typeof event.data !== 'object') { return false; }
        const rawOrigin = typeof event.origin === 'string' ? event.origin : '';
        if (rawOrigin === 'null') { return false; }
        const ownOrigin = getOwnPageOrigin();
        if (rawOrigin) {
            if (!ownOrigin || rawOrigin !== ownOrigin) { return false; }
        }
        if (bridge && bridge.surface !== 'vscode' && typeof bridge.isTrustedHostEvent === 'function') {
            return bridge.isTrustedHostEvent(event) === true;
        }
        if (hasIdeHostNonceConsumer) {
            if (!ideHostNonce) { return false; }
            const msgNonce = (event.data as Record<string, unknown>).__acmHostNonce;
            return typeof msgNonce === 'string' && msgNonce === ideHostNonce;
        }
        if (event.source !== undefined && event.source !== null && event.source !== window) {
            const isVsCodeParent = typeof window.parent !== 'undefined'
                && event.source === window.parent
                && !!ownOrigin
                && ownOrigin.indexOf('vscode-webview://') === 0
                && rawOrigin === ownOrigin;
            if (!isVsCodeParent) { return false; }
        }
        return true;
    }

    function extractTrustedHostMessage(event: MessageEvent): Record<string, unknown> | null {
        if (!isTrustedHostMessageEvent(event)) { return null; }
        const raw = event.data as Record<string, unknown>;
        if (!Object.prototype.hasOwnProperty.call(raw, '__acmHostNonce')) {
            return raw;
        }
        const copy: Record<string, unknown> = {};
        for (const k in raw) {
            if (Object.prototype.hasOwnProperty.call(raw, k) && k !== '__acmHostNonce') {
                copy[k] = raw[k];
            }
        }
        return copy;
    }

    function isTrustedSnapshotCustomEvent(event: Event): boolean {
        const customEv = event as CustomEvent;
        if (!customEv || !customEv.detail || typeof customEv.detail !== 'object') { return false; }
        if (bridge && bridge.surface !== 'vscode' && typeof bridge.isTrustedHostEvent === 'function') {
            return bridge.isTrustedHostEvent(event) === true;
        }
        if (hasIdeHostNonceConsumer) {
            if (!ideHostNonce) { return false; }
            const d = customEv.detail as Record<string, unknown>;
            return typeof d.__acmHostNonce === 'string' && d.__acmHostNonce === ideHostNonce;
        }
        return true;
    }

    let savedState: WebviewSavedState = vscode.getState() || {};
    const diagnosticsPrefix = 'overview-diagnostics:';
    const legacyDiagnostic = (key: string) => key.startsWith(diagnosticsPrefix)
        && !stableSession(key.slice(diagnosticsPrefix.length));
    // Migrate before any other preference can write back the old state. Only
    // the host's current picker and management rows can bind a legacy ID.
    const legacyKeys = Object.keys(savedState.detailsOpen || {}).filter(legacyDiagnostic);
    if (legacyKeys.length) {
        const open = { ...savedState.detailsOpen };
        for (const el of document.querySelectorAll<HTMLElement>('option[data-session-handle], [data-history-action="record"]')) {
            const id = el.dataset.cascadeId || el.getAttribute('value');
            const handle = el.closest<HTMLElement>('[data-session-handle]')?.dataset.sessionHandle;
            if (!id || !stableSession(handle)) { continue; }
            const old = open[diagnosticsPrefix + id];
            if (typeof old === 'boolean') { open[diagnosticsPrefix + handle] ??= old; }
        }
        for (const key of legacyKeys) { delete open[key]; }
        savedState = { ...savedState, detailsOpen: open };
        vscode.setState(savedState);
    }

    function triggerClientDownload(filename?: string, content?: string, mimeType?: string): boolean {
        try {
            const blob = new Blob([String(content || '')], { type: mimeType || 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename || 'antigravity-calendar-export.txt';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            scheduleTimeout(() => { URL.revokeObjectURL(url); }, 1000);
            return true;
        } catch {
            return false;
        }
    }

    function getNativeHudExpanded(): boolean {
        const s = vscode.getState() || {};
        return !!s.nativeHudExpanded;
    }

    function applyNativeHudExpanded(expanded: boolean): void {
        const bar = byId('nativeHudBar');
        const toggle = byId('nativeHudToggle');
        const drawer = byId('nativeHudDrawer');
        const isExp = !!expanded;
        if (bar) { bar.setAttribute('data-hud-expanded', String(isExp)); }
        if (toggle) { toggle.setAttribute('aria-expanded', String(isExp)); }
        if (drawer) { drawer.hidden = !isExp; }
    }

    function syncOrchestratorPricingModeVisual(mode: string): void {
        const resolvedMode = mode === 'strict' ? 'strict' : 'mapped';
        const modeBtns = document.querySelectorAll('[data-action="setOrchestratorPricingMode"]');
        for (let mi = 0; mi < modeBtns.length; mi++) {
            const isMatch = modeBtns[mi].getAttribute('data-mode') === resolvedMode;
            modeBtns[mi].classList.toggle('is-active', isMatch);
            modeBtns[mi].setAttribute('aria-checked', String(isMatch));
        }
    }

    function syncSubscriptionFeePlaceholder(planId: string): void {
        const sfEl = byId('subscriptionFeeInput') as HTMLInputElement | null;
        if (!sfEl) { return; }
        sfEl.placeholder = subscriptionPlanPlaceholders[planId] || defaultSubscriptionFeePlaceholder;
    }

    function pickLocalizedText(enText?: string, zhText?: string): string {
        const lang = (document.body && document.body.getAttribute('data-lang')) || 'both';
        const enStr = typeof enText === 'string' ? enText.trim() : '';
        const zhStr = typeof zhText === 'string' ? zhText.trim() : '';
        if (lang === 'en') { return enStr || zhStr; }
        if (lang === 'zh') { return zhStr || enStr; }
        if (enStr && zhStr && enStr !== zhStr) { return enStr + ' / ' + zhStr; }
        return enStr || zhStr;
    }

    function setBtnLabel(el: Element | null, lbl: string): void {
        if (!el) { return; }
        const target = el.querySelector('span') || el;
        const sepIdx = typeof Node !== 'undefined' && target instanceof Node && document.body?.getAttribute('data-lang') === 'both'
            ? lbl.lastIndexOf(' / ')
            : -1;
        if (sepIdx > 0 && /[\u4e00-\u9fff]/.test(lbl.slice(sepIdx + 3))) {
            target.textContent = '';
            const mk = (cls: string, txt: string, langAttr?: string) => {
                const s = document.createElement('span');
                s.className = cls;
                if (langAttr) { s.setAttribute('lang', langAttr); }
                s.textContent = txt;
                target.appendChild(s);
            };
            mk('bi-en', lbl.slice(0, sepIdx));
            mk('bi-sep', ' / ');
            mk('bi-zh', lbl.slice(sepIdx + 3), 'zh-CN');
        } else {
            target.textContent = lbl;
        }
    }

    function getCdpRevealLabel(platform: string): string {
        if (platform === 'win32') { return strings.cdpLauncherRevealWinText; }
        if (platform === 'linux') { return strings.cdpLauncherRevealLinuxText; }
        return strings.cdpLauncherRevealDarwinText;
    }

    function getCdpMissingDiagnosticText(diag: string, launcherInstalled: boolean, platform: string): string {
        if (launcherInstalled) {
            const installedBase = platform === 'win32'
                ? strings.cdpDiagInstalledWinText
                : (platform === 'linux' ? strings.cdpDiagInstalledLinuxText : strings.cdpDiagInstalledDarwinText);
            return diag === 'missing_port_file'
                ? (strings.cdpDiagMissingPortPrefixText + installedBase)
                : installedBase;
        }
        return diag === 'host_missing_flag' ? strings.cdpDiagHostMissingText : strings.cdpDiagMissingText;
    }

    const LAUNCHER_BTN_IDS = ['cdpSetupLauncherBtn', 'cdpRevealLauncherBtn', 'cdpRemoveLauncherBtn', 'onboardingSetupCdpBtn'];
    function applyCdpLauncherReply(payload: Record<string, unknown> | null, cmd?: string | null, extraFbId?: string): void {
        for (const id of LAUNCHER_BTN_IDS) { const b = byId(id) as HTMLButtonElement | null; if (b) { b.disabled = false; } }
        const cdpStatusObj = payload?.cdpStatus as CdpStatusLike | undefined;
        const st = (payload?.launcherStatus || payload?.status || cdpStatusObj?.launcherStatus || null) as CdpLauncherStatusLike | null;
        if (st) { syncCdpLauncherUi(st); syncAppOnboardingBannerUi({ launcherInstalled: Boolean(st.installed) }); }
        if (cdpStatusObj && typeof cdpStatusObj === 'object') { syncCdpStatusUi(cdpStatusObj); }
        const isRev = (cmd || payload?.action) === 'revealCdpLauncher';
        const loc = pickLocalizedText(payload?.messageEn as string | undefined, payload?.messageZh as string | undefined);
        const pathSfx = st && typeof st.launcherPath === 'string' && st.launcherPath && (!loc || loc.indexOf(st.launcherPath) < 0) ? (' (' + st.launcherPath + ')') : '';
        const failed = !payload || payload.ok === false;
        const fb = failed
            ? (String(payload?.error || '') || loc || (isRev ? strings.revealFailedText : strings.cdpLauncherActionFailedText))
            : ((loc || (isRev ? strings.revealedText : strings.savedText)) + pathSfx);
        flashFeedback('cdpLauncherFeedback', fb, failed ? 3500 : 4500);
        if (extraFbId) { flashFeedback(extraFbId, fb, failed ? 4500 : 6000); }
    }

    function syncCdpLauncherUi(launcherStatus: CdpLauncherStatusLike): void {
        if (!launcherStatus || typeof launcherStatus !== 'object') { return; }
        const installed = !!launcherStatus.installed;
        const statusEl = byId('cdpLauncherStatus');
        const platform = (typeof launcherStatus.platform === 'string' && launcherStatus.platform)
            ? launcherStatus.platform
            : ((statusEl && statusEl.getAttribute('data-launcher-platform')) || 'darwin');
        if (statusEl) {
            statusEl.setAttribute('data-launcher-installed', String(installed));
            statusEl.setAttribute('data-launcher-platform', platform);
            const pathStr = typeof launcherStatus.launcherPath === 'string' ? launcherStatus.launcherPath : '';
            if (pathStr) { statusEl.setAttribute('data-launcher-path', pathStr); }
            else { statusEl.removeAttribute('data-launcher-path'); }
            statusEl.textContent = '';
            const badge = document.createElement('span');
            badge.className = 'stg-cdp-launcher-badge' + (installed ? ' is-installed' : '');
            badge.textContent = installed ? strings.cdpLauncherInstalledText : strings.cdpLauncherNotInstalledText;
            statusEl.appendChild(badge);
            if (pathStr) {
                const codeEl = document.createElement('code');
                codeEl.className = 'stg-cdp-launcher-path';
                codeEl.textContent = pathStr;
                statusEl.appendChild(codeEl);
            }
        }
        const noteEl = byId('cdpLauncherNote');
        if (noteEl && (launcherStatus.noteEn || launcherStatus.noteZh)) {
            noteEl.textContent = pickLocalizedText(launcherStatus.noteEn, launcherStatus.noteZh);
        }
        const setupBtn = byId('cdpSetupLauncherBtn');
        if (setupBtn) {
            if (setupBtn.classList) { setupBtn.classList.toggle('stg-btn-primary', !installed); }
            setBtnLabel(setupBtn, installed ? strings.cdpLauncherRecreateBtnText : strings.cdpLauncherCreateBtnText);
        }
        const revealBtn = byId('cdpRevealLauncherBtn');
        if (revealBtn) {
            revealBtn.hidden = !installed;
            revealBtn.setAttribute('data-launcher-platform', platform);
            if (revealBtn.classList) { revealBtn.classList.toggle('stg-btn-primary', installed); }
            setBtnLabel(revealBtn, getCdpRevealLabel(platform));
        }
        const removeBtn = byId('cdpRemoveLauncherBtn');
        if (removeBtn) {
            removeBtn.hidden = !installed;
        }
        const hintEl = byId('cdpDiagnosticHint');
        if (hintEl && !hintEl.hidden) {
            const currentDiag = hintEl.getAttribute('data-cdp-diagnostic') || '';
            if (currentDiag === 'host_missing_flag' || currentDiag === 'missing_port_file') {
                hintEl.textContent = getCdpMissingDiagnosticText(currentDiag, installed, platform);
            }
        }
    }

    function syncCdpStatusUi(cdpStatus: CdpStatusLike | null | undefined, fallbackComposerOn?: boolean, fallbackTopBarOn?: boolean): void {
        if (cdpStatus && cdpStatus.launcherStatus && typeof cdpStatus.launcherStatus === 'object') {
            syncCdpLauncherUi(cdpStatus.launcherStatus);
        }

        const compCb = byId('toggleAppComposerRing') as HTMLInputElement | null;
        const topCb = byId('toggleAppTopBar') as HTMLInputElement | null;
        const compOn = typeof fallbackComposerOn === 'boolean' ? fallbackComposerOn : Boolean(compCb && compCb.checked);
        const topOn = typeof fallbackTopBarOn === 'boolean' ? fallbackTopBarOn : Boolean(topCb && topCb.checked);
        const anyEnabled = compOn || topOn;

        const state = (cdpStatus && typeof cdpStatus.state === 'string') ? cdpStatus.state : (anyEnabled ? 'cdp_unavailable' : 'disabled');
        const diagMap: Record<string, string> = { connected: 'connected', probing: 'probing', error: 'ws_error', cdp_unavailable: 'missing_port_file' };
        const diag = (cdpStatus && typeof cdpStatus.diagnosticCode === 'string') ? cdpStatus.diagnosticCode : (diagMap[state] || 'disabled');

        const pill = byId('cdpStatusPill');
        if (pill) {
            const clsMap: Record<string, string> = { connected: ' is-connected', probing: '', error: ' is-error', cdp_unavailable: ' is-inactive' };
            const txtMap: Record<string, string> = { connected: strings.cdpConnectedText, probing: strings.cdpProbingText, error: strings.cdpErrorText, cdp_unavailable: strings.cdpInactiveText };
            const bodyMap: Record<string, string> = {
                connected: cdpStatus?.targetTitle ? String(cdpStatus.targetTitle) : strings.cdpPillTipConnectedFallback,
                probing: strings.cdpPillTipProbingBody,
                error: cdpStatus?.errorMessage ? String(cdpStatus.errorMessage) : strings.cdpPillTipErrorFallback,
                cdp_unavailable: strings.cdpPillTipInactiveBody,
            };
            pill.className = 'stg-status-pill' + (clsMap[state] ?? ' is-disabled');
            pill.setAttribute('data-cdp-state', state);
            pill.setAttribute('data-cdp-diagnostic', diag);
            pill.textContent = txtMap[state] || strings.cdpDisabledText;
            pill.removeAttribute('title');
            pill.setAttribute('data-popover-key', 'settings:cdp-status');
            pill.setAttribute('data-tip-title', strings.cdpPillTipTitle);
            pill.setAttribute('data-tip-body', bodyMap[state] || strings.cdpPillTipDisabledBody);
            pill.setAttribute('data-tip-meta', strings.cdpPillTipMeta);
        }

        const hint = byId('cdpDiagnosticHint');
        if (hint) {
            hint.setAttribute('data-cdp-diagnostic', diag);
            if (state === 'disabled' || diag === 'disabled') {
                hint.hidden = true;
                hint.textContent = '';
                hint.className = 'stg-diagnostic-hint';
            } else if (state === 'probing' || diag === 'probing') {
                hint.className = 'stg-diagnostic-hint';
                hint.textContent = strings.cdpDiagProbingText;
                hint.hidden = false;
            } else {
                const lEl = byId('cdpLauncherStatus');
                const lInst = typeof cdpStatus?.launcherStatus?.installed === 'boolean'
                    ? cdpStatus.launcherStatus.installed
                    : Boolean(lEl && lEl.getAttribute('data-launcher-installed') === 'true');
                const lPlat = cdpStatus?.launcherStatus?.platform || cdpStatus?.platformGuide?.platform || lEl?.getAttribute('data-launcher-platform') || 'darwin';
                const portPart = typeof cdpStatus?.discoveredPort === 'number' ? (' (:' + cdpStatus.discoveredPort + ')') : '';
                const titlePart = cdpStatus?.targetTitle ? (' — ' + String(cdpStatus.targetTitle)) : '';
                const errPart = cdpStatus?.errorMessage ? (': ' + String(cdpStatus.errorMessage)) : '';
                const tone = state === 'connected' ? 'is-good' : ((state === 'error' || diag === 'ws_error' || diag === 'eval_error') ? 'is-error' : 'is-warn');
                const tplMap: Record<string, string> = {
                    connected: strings.cdpDiagConnectedTpl,
                    port_unreachable: strings.cdpDiagUnreachableTpl,
                    no_hub_target: strings.cdpDiagNoHubTpl,
                    ws_error: strings.cdpDiagWsErrorTpl,
                    eval_error: strings.cdpDiagEvalErrorTpl,
                };
                const msgText = tplMap[diag]
                    ? tplMap[diag].replace(/\{port\}/g, () => portPart).replace(/\{title\}/g, () => titlePart).replace(/\{err\}/g, () => errPart)
                    : getCdpMissingDiagnosticText(diag === 'host_missing_flag' ? diag : 'missing_port_file', lInst, lPlat);
                hint.className = 'stg-diagnostic-hint ' + tone;
                hint.textContent = msgText;
                hint.hidden = false;
            }
        }
        syncAppOnboardingBannerUi({ cdpState: state, topBarOn: topOn, composerOn: compOn });
        reanchorRichTipPopover();
    }

    function syncUpdateStatusUi(updateStatus: UpdateStatusLike | null | undefined): string | undefined {
        if (!updateStatus || typeof updateStatus !== 'object') { return; }
        const rawLatest = typeof updateStatus.latestVersion === 'string' ? updateStatus.latestVersion.trim() : '';
        const latestTag = rawLatest ? (rawLatest.charAt(0) === 'v' ? rawLatest : ('v' + rawLatest)) : '';
        const rawCur = typeof updateStatus.currentVersion === 'string' ? updateStatus.currentVersion.trim() : '';
        const curTag = rawCur ? (rawCur.charAt(0) === 'v' ? rawCur : ('v' + rawCur)) : '';
        const hasUpd = Boolean(
            updateStatus.updateAvailable
            || updateStatus.hasUpdate
            || updateStatus.status === 'update_available',
        );
        const phase = updateStatus.status;
        const statusCode = phase === 'error' || updateStatus.error ? 'error'
            : phase === 'checking' || phase === 'applying' ? phase
            : phase === 'applied' || updateStatus.requiresReload ? 'applied'
            : hasUpd && latestTag ? 'update_available'
            : !hasUpd && (phase === 'up_to_date' || phase === 'not_modified'
                || (!phase && latestTag && updateStatus.checkedAt)) ? 'up_to_date' : 'idle';
        const label = statusCode === 'checking' ? pickLocalizedText('Checking…', '正在检查…')
            : statusCode === 'applying' ? pickLocalizedText('Updating files…', '正在更新文件…')
            : statusCode === 'applied' ? pickLocalizedText('Files updated. Reload pending.', '文件已更新，待重新加载')
            : statusCode === 'idle' ? phase === 'throttled' ? pickLocalizedText('Check deferred', '暂缓检查')
                : pickLocalizedText('Updates not checked', '尚未检查更新')
            : statusCode === 'error' ? strings.checkFailedText
            : statusCode === 'update_available' ? strings.updateAvailablePillTpl.replace(/\{ver\}/g, () => latestTag)
            : curTag ? strings.upToDatePillTpl.replace(/\{ver\}/g, () => curTag) : strings.upToDateText;
        const pillClass = statusCode === 'update_available' ? 'stg-status-pill is-update'
            : (statusCode === 'error' ? 'stg-status-pill is-error'
                : (statusCode === 'up_to_date' ? 'stg-status-pill is-uptodate' : 'stg-status-pill'));
        const tipTitle = statusCode === 'update_available' ? strings.updateTipTitleAvailable
            : statusCode === 'error' ? strings.updateTipTitleError
            : statusCode === 'up_to_date' ? strings.updateTipTitleOk : label;
        const tipBody = statusCode === 'update_available' ? strings.updateTipBodyAvailableTpl.replace(/\{ver\}/g, () => latestTag)
            : (statusCode === 'error' ? (updateStatus.error ? String(updateStatus.error) : strings.updateTipBodyErrorFallback)
                : (statusCode === 'up_to_date' ? strings.updateTipBodyOk : strings.updateTipBodyIdle));
        const tipMeta = statusCode === 'update_available' ? strings.updateTipMetaAvailable
            : (statusCode === 'error' ? strings.updateTipMetaError : '');

        function applyPillRichTip(el: Element, key: string): void {
            el.removeAttribute('title');
            el.setAttribute('data-popover-key', key + '-update-status-pill');
            el.setAttribute('data-tip-title', tipTitle);
            el.setAttribute('data-tip-body', statusCode === 'checking' || statusCode === 'applying' || statusCode === 'applied' ? label : tipBody);
            if (tipMeta) { el.setAttribute('data-tip-meta', tipMeta); }
            else { el.removeAttribute('data-tip-meta'); }
        }

        const settingsPill = byId('updateStatusPill');
        if (settingsPill) {
            settingsPill.className = pillClass;
            settingsPill.setAttribute('data-update-status', statusCode);
            settingsPill.textContent = label;
            applyPillRichTip(settingsPill, 'settings');
        }

        const upgradeButton = byId('settingsUpgradeNowBtn');
        if (upgradeButton) { upgradeButton.hidden = statusCode !== 'update_available'; }
        const checkedAtLabel = byId('settingsUpdateCheckedAt');
        const checkedTime = updateStatus.checkedAt ? new Date(updateStatus.checkedAt) : null;
        if (checkedAtLabel && checkedTime && Number.isFinite(checkedTime.getTime()) && checkedTime.getTime() > 0) {
            checkedAtLabel.setAttribute('datetime', checkedTime.toISOString());
            checkedAtLabel.textContent = checkedTime.toLocaleString(currentViewLang === 'zh' ? 'zh-CN' : 'en-US');
        }

        const aboutPills = document.querySelectorAll('[data-about-update-status]');
        for (let api = 0; api < aboutPills.length; api++) {
            const ap = aboutPills[api];
            ap.className = pillClass;
            ap.setAttribute('data-about-update-status', statusCode);
            ap.textContent = statusCode === 'up_to_date' ? strings.aboutUpToDatePlainText : label;
            applyPillRichTip(ap, 'about');
        }

        reanchorRichTipPopover();
        return label;
    }

    function copyTextSafe(text: unknown): Promise<boolean> {
        const value = String(text == null ? '' : text);
        if (bridge && typeof bridge.copyText === 'function') {
            return Promise.resolve(bridge.copyText(value));
        }
        if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            return navigator.clipboard.writeText(value).then(() => true).catch(() => false);
        }
        try {
            const ta = document.createElement('textarea');
            ta.value = value;
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.top = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            return Promise.resolve(!!ok);
        } catch {
            return Promise.resolve(false);
        }
    }

    function flashCopyButton(btn: CopyButtonEl | null): void {
        if (btn) {
            if (!btn.dataset.origHtml) { btn.dataset.origHtml = btn.innerHTML; }
            btn.classList.add('copied');
            btn.textContent = strings.copiedText;
            cancelTrackedTimeout(btn._copyResetTimer);
            btn._copyResetTimer = scheduleTimeout(() => {
                if (btn.dataset.origHtml) { btn.innerHTML = btn.dataset.origHtml; }
                btn.classList.remove('copied');
            }, 2000);
        }
        flashFeedback('ctxCopyFeedback', strings.copiedText, 2000);
    }

    function getContextVizMode(): 'bar' | 'dots' {
        const s = vscode.getState() || {};
        return s.ctxVizMode === 'dots' ? 'dots' : 'bar';
    }

    function applyContextVizMode(mode: string): void {
        const resolved = mode === 'dots' ? 'dots' : 'bar';
        const cards = document.querySelectorAll('.ctx-breakdown-card');
        for (let ci = 0; ci < cards.length; ci++) {
            cards[ci].setAttribute('data-viz-mode', resolved);
            const btns = cards[ci].querySelectorAll('button[data-ctx-viz]');
            for (let bi = 0; bi < btns.length; bi++) {
                const isMatch = btns[bi].getAttribute('data-ctx-viz') === resolved;
                btns[bi].classList.toggle('is-active', isMatch);
                btns[bi].setAttribute('aria-pressed', String(isMatch));
            }
        }
    }

    function syncLockMainVisual(locked: boolean): void {
        const lockBtn = byId('lockMainBtn');
        if (lockBtn) {
            lockBtn.classList.toggle('is-locked', !!locked);
            lockBtn.setAttribute('aria-pressed', String(!!locked));
        }
        const lockRoot = byId('lockRootBtn');
        if (lockRoot) {
            lockRoot.classList.toggle('is-active', !!locked);
            lockRoot.setAttribute('aria-pressed', String(!!locked));
        }
        const lockCb = byId('toggleLockMainAgent') as HTMLInputElement | null;
        if (lockCb) { lockCb.checked = !!locked; }
    }

    function setFeedback(id: string, text: string): void {
        const el = byId(id);
        if (!el) { return; }
        el.textContent = text || '';
        el.style.opacity = text ? '1' : '0';
    }

    const feedbackTimers = new Map<string, ReturnType<typeof setTimeout>>();
    function flashFeedback(id: string, text: string, delay: number): void {
        cancelTrackedTimeout(feedbackTimers.get(id));
        setFeedback(id, text);
        if (!delay || delay <= 0) { return; }
        feedbackTimers.set(id, scheduleTimeout(() => { setFeedback(id, ''); }, delay));
    }

    function flashProfileBillingFeedback(text: string, isError: boolean): void {
        const el = byId('profileBillingDayFeedback');
        if (el) {
            el.style.color = isError ? 'var(--ed-danger)' : 'var(--ed-good)';
        }
        flashFeedback('profileBillingDayFeedback', text, 2000);
    }

    // ─── 7-Tab Navigation Shell + Topbar About Utility View (ⓘ) + 186 Deep Links ───
    // Adapts canonical v2 tab IDs (`requests`, `context`, `usage`, `quotas`) seamlessly across
    // both the 7-tab v2 document shell AND legacy 6-tab synthetic VM unit-test harnesses.
    const LEGACY_PANE_FALLBACKS: Readonly<Record<string, readonly string[]>> = {
        requests: ['gm', 'gmdata'],
        sessions: ['chats'],
        usage: ['calendar', 'pricing'],
        quotas: ['models', 'profile'],
    };

    const tabBtns = document.querySelectorAll<HTMLElement>('.tab-btn');
    const utilityBtns = document.querySelectorAll<HTMLElement>('[data-utility-view]');
    const tabPanes = document.querySelectorAll<HTMLElement>('.tab-pane');
    const defaultTab = document.querySelector<HTMLElement>('.tab-btn.active');
    let activeTab = (document.body && document.body.getAttribute('data-active-tab'))
        || ((defaultTab && defaultTab.dataset && defaultTab.dataset.tab) ? defaultTab.dataset.tab : 'overview');
    let activeAnchor = (document.body && document.body.getAttribute('data-initial-anchor')) || '';
    const lastTabHtmls: Record<string, string> = {};
    let currentViewLang = (document.body && (document.body.getAttribute('data-view-lang') || document.body.getAttribute('data-lang'))) || 'both';
    let composingTarget: EventTarget | null = null;
    let pendingSessions: string | undefined;
    addTrackedListener(document, 'compositionstart', e => { composingTarget = e.target; }, true);
    addTrackedListener(document, 'compositionend', e => {
        if (composingTarget === e.target) { composingTarget = null; }
    }, true);
    // Bubble after the session controller has committed the input. Only the latest
    // accepted session patch may replace the composing field.
    addTrackedListener(document, 'compositionend', flushPendingSessions);
    function flushPendingSessions(): void {
        if (pendingSessions === undefined) { return; }
        const pane = resolveIncrementalPatchTarget('sessions').el;
        const html = pendingSessions;
        pendingSessions = undefined;
        if (!pane) { return; }
        const input = pane.querySelector<HTMLInputElement>('#historySearchInput');
        const focused = input && input === document.activeElement;
        pane.innerHTML = html;
        lastTabHtmls.sessions = html;
        sessionsCtrl?.refresh();
        applyPrivacyMask();
        const next = pane.querySelector<HTMLInputElement>('#historySearchInput');
        if (focused && next) {
            next.focus({ preventScroll: true });
            next.setSelectionRange(input.selectionStart, input.selectionEnd);
        }
    }

    // ─── Persistent Non-Modal Drawer, Single-Open Popover & Polarity Theme Guards ───
    let persistentDrawer: PersistentDrawerController | null = null;
    let singlePopoverMgr: SingleOpenPopoverManager | null = null;
    let contextTabCtrl: ContextTabClientController | null = null;
    type RequestVisit = { handle: string; id: string; restore: ReturnType<RequestsVirtualizerHandle['captureView']>; y: number };
    let contextOrigin: RequestVisit | null = null;
    let sessionOrigin: RequestVisit | null = null;
    let locatedFrom: RequestVisit | null = null;
    let sessionsCtrl: SessionsController | null = null;
    let requestsTabCtrl: RequestsVirtualizerHandle | null = null;
    let reviewRequestScope = false;
    let ctxtextReqCounter = 0;
    const pendingCtxtextResolvers = new Map<number, (data: CtxInspectorDrawerData | null) => void>();

    try {
        if (document.body) {
            persistentDrawer = createPersistentDrawerController(document, kind => {
                if (kind === 'session') { sessionOrigin = null; }
            });
            singlePopoverMgr = createSingleOpenPopoverManager(document);
        }
    } catch { /* synthetic mock DOM without full body support */ }

    let currentRequestIsland: ReturnType<typeof parseRequestsIslandFromRoot> = null;
    let lastRequestIslandState: { raw: string; masked: boolean; copyRegister: string; usePatterns: boolean } | null = null;
    const appearance = mountPanelAppearance({
        doc: document,
        send: (key, value, done) => sendBridgeOrPost({ command: 'setAppSetting', key, value },
            result => done(Boolean(result && result.ok !== false && result.committed !== false)), () => done(false)),
        onFailed: () => flashFeedback('languagePreferenceFeedback', a11yStrings.settingsSaveFailed || 'Error', 2400),
        onChartChange: (copyRegister, usePatterns) => {
            syncQuotaLabels();
            if (currentRequestIsland && requestsTabCtrl) {
                lastRequestIslandState = null;
                requestsTabCtrl.updateRows(currentRequestIsland.rows, {
                    historyState: currentRequestIsland.historyState,
                    copyRegister, usePatterns, tariffs: currentRequestIsland.tariffs, currency: currentRequestIsland.currency,
                    privacyMasked: isAccountMasked(),
                });
            }
        },
    });
    const palette = createPaletteBridge({
        bridge, vscode, sendBridgeOrPost, download: triggerClientDownload,
        language: () => currentViewLang === 'zh' || currentViewLang === 'en' ? currentViewLang : 'both',
    });
    const syncPaletteVisibility = () => palette.show(activeTab === 'settings' && !document.hidden);
    addTrackedListener(document, 'visibilitychange', syncPaletteVisibility);
    const displayPrivacy = createDisplayPrivacyController(document, bridge?.surface === 'standalone');
    if (displayPrivacy.policy === 'strict' && byId('displayPrivacyToggle')) {
        clearDisplayFilters(savedState, document);
        vscode.setState(savedState);
    }

    function extractRawRequestsIsland(html: string): string | null {
        const startTag = html.indexOf('<template id="acmRequestsRowsJson"');
        if (startTag < 0) { return null; }
        const openEnd = html.indexOf('>', startTag);
        if (openEnd < 0) { return null; }
        const closeTag = html.indexOf('</template>', openEnd + 1);
        if (closeTag < 0) { return null; }
        return html.slice(openEnd + 1, closeTag);
    }

    function parseRequestsIslandJson(
        raw: string,
        fallbackState?: string | null,
    ): {
        rows: RequestLedgerRow[];
        historyState?: RequestRowsIsland['historyState'];
        tariffs?: Record<string, RequestModelTariff | null>;
        currency?: CurrencyInput;
    } | null {
        const trimmed = raw.trim();
        if (!trimmed) { return null; }
        try {
            const parsed = JSON.parse(trimmed) as RequestRowsIsland & {
                tariffs?: Record<string, RequestModelTariff | null>;
                currency?: CurrencyInput;
            };
            if (Array.isArray(parsed?.rows)) {
                const rows = decodeRequestRows(parsed);
                if (rows.some(r => typeof r?.id !== 'string' || typeof r.model !== 'string')) { return null; }
                const currency = parsed.currency ?? (fallbackState ? (JSON.parse(fallbackState) as { currency?: CurrencyInput }).currency : undefined);
                return { rows, tariffs: parsed.tariffs, currency, historyState: parsed.historyState };
            }
        } catch { /* ignore malformed island */ }
        return null;
    }

    function parseRequestsIslandFromRoot(container: ParentNode | null): {
        rows: RequestLedgerRow[];
        historyState?: RequestRowsIsland['historyState'];
        tariffs?: Record<string, RequestModelTariff | null>;
        currency?: CurrencyInput;
    } | null {
        if (!container || typeof container.querySelector !== 'function') { return null; }
        const tpl = container.querySelector('#acmRequestsRowsJson') as HTMLTemplateElement | null;
        const raw = tpl?.content?.textContent || tpl?.textContent || '';
        const state = container.querySelector('[data-req-state]')?.getAttribute('data-req-state');
        return parseRequestsIslandJson(raw, state);
    }

    function requestCtxtextPreviewFromHost(
        itemId: string,
        pageIndex: number,
        signal: AbortSignal,
    ): Promise<CtxInspectorDrawerData | null> {
        const row = document.querySelector<HTMLElement>(
            `tr[data-ctx-explorer-row="true"][data-ctx-item-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(itemId) : itemId.replace(/"/g, '')}"]`,
        );
        const targetPath = row?.getAttribute('data-target-path') || row?.getAttribute('data-file-path') || '';
        const title = row?.querySelector('.ctx-item-open-btn')?.textContent?.trim() || itemId;
        const partitionKey = (row?.getAttribute('data-partition-key') || 'system') as CtxInspectorDrawerData['partitionKey'];
        const tokens = Number(row?.getAttribute('data-tokens') || '0') || 0;
        const diskBytes = Number(row?.getAttribute('data-bytes') || '0') || null;
        if (isAccountMasked()) {
            return Promise.resolve({
                itemId,
                title: '[Masked]',
                partitionKey,
                tokens,
                shareOfLimitPct: 0,
                diskBytes,
                redactedText: '[Masked]',
                pageIndex,
                privacyMasked: true,
            });
        }
        if (!targetPath) {
            return Promise.resolve({
                itemId,
                title,
                partitionKey,
                tokens,
                shareOfLimitPct: 0,
                diskBytes,
            });
        }
        const reqId = ++ctxtextReqCounter;
        return new Promise<CtxInspectorDrawerData | null>((resolve) => {
            if (signal.aborted) {
                resolve(null);
                return;
            }
            const onAbort = () => {
                pendingCtxtextResolvers.delete(reqId);
                resolve(null);
            };
            signal.addEventListener('abort', onAbort, { once: true });
            pendingCtxtextResolvers.set(reqId, (res) => {
                signal.removeEventListener('abort', onAbort);
                resolve(res);
            });
            sendBridgeOrPost(
                {
                    command: 'inspectContextItem',
                    requestId: reqId,
                    itemId,
                    targetPath,
                    title,
                    pageIndex,
                },
                (reply) => {
                    const pending = pendingCtxtextResolvers.get(reqId);
                    if (!pending) { return; }
                    pendingCtxtextResolvers.delete(reqId);
                    if (!reply || reply.ok === false || !reply.result) {
                        pending(null);
                        return;
                    }
                    const r = reply.result as Record<string, unknown>;
                    const summaries = Array.isArray(r.mcpSummary)
                        ? (r.mcpSummary as Array<{ enabled?: boolean }>)
                        : null;
                    pending({
                        itemId,
                        title: typeof r.title === 'string' ? r.title : title,
                        partitionKey,
                        tokens,
                        shareOfLimitPct: 0,
                        diskBytes,
                        redactedText: typeof r.pageText === 'string' ? r.pageText : undefined,
                        pageIndex: typeof r.pageIndex === 'number' ? r.pageIndex : pageIndex,
                        mcpMetadata: summaries
                            ? {
                                  serverCount: summaries.length,
                                  enabledServerCount: summaries.filter((s) => s && s.enabled !== false).length,
                                  declaredToolCount: typeof r.declaredToolCount === 'number' ? r.declaredToolCount : summaries.length,
                                  rawBytes: typeof r.rawBytes === 'number' ? r.rawBytes : (typeof diskBytes === 'number' ? diskBytes : 0),
                                  estSchemaTokens: typeof r.estSchemaTokens === 'number' ? r.estSchemaTokens : tokens,
                                  sourceKind: typeof r.metadataLabel === 'string' && r.metadataLabel ? r.metadataLabel : 'mcp_config.json',
                              }
                            : null,
                        transientImageDataUri: typeof r.dataUri === 'string' ? r.dataUri : null,
                        transientImageBytes: typeof r.byteLength === 'number' ? r.byteLength : null,
                        privacyMasked: isAccountMasked(),
                    });
                },
                () => {
                    const pending = pendingCtxtextResolvers.get(reqId);
                    if (pending) {
                        pendingCtxtextResolvers.delete(reqId);
                        pending(null);
                    }
                },
            );
        });
    }

    function hasRequest(handle: string, id?: string): boolean {
        return (id === undefined || /^r:[a-f0-9]{24}$/.test(id))
            && !!currentRequestIsland?.rows.some(row => matchesSessionRequest(row, handle, id));
    }

    const contextHandle = () => byId('slot-context')?.querySelector<HTMLElement>('.ctx-v2-tab')?.dataset.sessionHandle;
    const accountHandle = () => byId('profileBillingDayInput')?.getAttribute('data-account-handle');

    function clearVisits(): void {
        sessionOrigin = locatedFrom = contextOrigin = null;
        byId('reqReturnToFilter')?.remove();
    }

    function focusRequest(handle: string, id: string): boolean {
        return activeTab === 'requests' && hasRequest(handle, id)
            && !!requestsTabCtrl?.getFilteredRows().some(row => matchesSessionRequest(row, handle, id))
            && requestsTabCtrl.focusRowById(id);
    }

    function returnToRequests(handle: string, id: string): boolean {
        const origin = sessionOrigin ?? locatedFrom;
        if (!origin || origin.handle !== handle || origin.id !== id || !hasRequest(handle, id)
            || !origin.restore(id)) { return false; }
        locatedFrom = null;
        byId('reqReturnToFilter')?.remove();
        if (!sessionOrigin) { persistentDrawer?.close({ restoreFocus: false }); }
        switchTab('requests', true);
        sessionOrigin = null;
        const y = origin.y;
        raf(() => {
            if (activeTab !== 'requests' || !hasRequest(handle, id)) { return; }
            window.scrollTo?.(0, y);
            focusRequest(handle, id);
        });
        return true;
    }

    function openSessionRequests(handle: string, id?: string): boolean {
        if (!requestsTabCtrl || !hasRequest(handle, id)) { return false; }
        const origin = id && sessionOrigin?.handle === handle && byId('sx-return') ? sessionOrigin : null;
        const context = origin && contextOrigin;
        clearVisits();
        persistentDrawer?.close({ restoreFocus: false });
        requestsTabCtrl.setFilter({ timeRange: 'all', sessionFilter: handle }, true);
        if (origin) {
            locatedFrom = origin;
            const back = document.createElement('button');
            back.type = 'button';
            back.id = 'reqReturnToFilter';
            back.textContent = pickLocalizedText('Back to original filters', '返回原筛选');
            byId('reqMoreFiltersBtn')?.before(back);
        }
        switchTab('requests', true);
        contextOrigin = context;
        raf(() => {
            if (activeTab !== 'requests') { return; }
            if (!id || !focusRequest(handle, id)) { window.scrollTo?.(0, 0); }
        });
        return true;
    }

    function openContextRequest(handle: string, id: string): boolean {
        if (!requestsTabCtrl || handle !== contextHandle() || !hasRequest(handle, id)) { return false; }
        persistentDrawer?.close({ restoreFocus: false });
        clearVisits();
        contextOrigin = { handle, id, restore: requestsTabCtrl.captureView(), y: tabScrolls.requests || 0 };
        requestsTabCtrl.setFilter({ timeRange: 'all', sessionFilter: handle }, true);
        switchTab('requests', true);
        raf(() => {
            if (activeTab !== 'requests' || contextOrigin?.id !== id) { return; }
            if (focusRequest(handle, id)) {
                const row = byId('reqListBody')?.querySelector<HTMLElement>(`[data-open-wf="${id}"]`);
                if (row) { row.click(); return; }
            }
            returnToContext();
            const status = byId('ctxRequestStatus');
            if (status) { status.textContent = currentViewLang === 'zh' ? '该请求已不可用。' : 'Request unavailable.'; }
        });
        return true;
    }

    function returnToContext(): void {
        const origin = contextOrigin;
        persistentDrawer?.close({ restoreFocus: false });
        if (origin && hasRequest(origin.handle, origin.id) && contextHandle() === origin.handle) {
            contextTabCtrl?.selectRequest(origin.id);
        }
        switchTab('context', true);
        raf(() => {
            if (activeTab === 'context') { byId('ctxOpenRequest')?.focus({ preventScroll: true }); }
        });
    }

    function ensureV2TabControllersMounted(): void {
        try {
            const ctxContainer = byId('slot-context') || byId('tab-context');
            if (ctxContainer && !contextTabCtrl && ctxContainer.querySelector('.ctx-v2-tab')) {
                contextTabCtrl = mountContextTabController({
                    container: ctxContainer,
                    drawer: persistentDrawer || undefined,
                    onRequestItemPreview: requestCtxtextPreviewFromHost,
                    onOpenRequest: openContextRequest,
                    onDeferredPatch: html => {
                        lastTabHtmls.context = html;
                        applyPrivacyMask();
                        syncMetricControls({});
                        reanchorRichTipPopover();
                    },
                });
            }
            const reqContainer = byId('slot-requests') || byId('slot-gm') || byId('tab-requests');
            if (reqContainer && !requestsTabCtrl && reqContainer.querySelector('.req-tab-root[data-requests-tab="v2"]')) {
                const island = currentRequestIsland = parseRequestsIslandFromRoot(reqContainer);
                const initialTpl = reqContainer.querySelector('#acmRequestsRowsJson') as HTMLTemplateElement | null;
                const initialRaw = initialTpl?.content?.textContent || initialTpl?.textContent || '';
                lastRequestIslandState = island && initialRaw && island.currency !== undefined
                    ? { raw: initialRaw, masked: isAccountMasked(), copyRegister: appearance.settings.copyRegister, usePatterns: appearance.settings.a11yPatternOverlay }
                    : null;
                requestsTabCtrl = mountRequestsVirtualizer({
                    container: reqContainer,
                    reviewScope: reviewRequestScope,
                    initialRows: island?.rows ?? [],
                    historyState: island ? island.historyState : 'unavailable',
                    tariffs: island?.tariffs,
                    currency: island?.currency,
                    privacyMasked: isAccountMasked(),
                    copyRegister: appearance.settings.copyRegister,
                    usePatterns: appearance.settings.a11yPatternOverlay,
                    onOpenWaterfallDrawer: (row, triggerSelector, drawerHtml, fromPollTick) => {
                        if (!fromPollTick) { hideRichTip(true); }
                        const back = contextOrigin
                            ? `<button type="button" id="ctxBackToContext">← ${pickLocalizedText('Back to context', '返回上下文')}</button>`
                            : '';
                        persistentDrawer?.openOrPatch({
                            key: `req-wf:${row.id}`,
                            kind: 'request',
                            titleHtml: esc(row.model || row.id),
                            bodyHtml: back + drawerHtml,
                            trigger: triggerSelector,
                        }, { fromPollTick });
                    },
                    onCopyText: copyTextSafe,
                    onExportCsv: ({ csv }) => copyTextSafe(csv),
                });
                reviewRequestScope = false;
            }
            const sessions = byId('slot-sessions') || byId('slot-chats') || byId('tab-sessions');
            if (sessions && sessions.querySelector('[data-sessions-v2]')) {
                sessionsCtrl ??= mountSessionsController({
                    container: sessions,
                    drawer: persistentDrawer ?? undefined,
                    onOpenRequests: openSessionRequests,
                    onReturnToRequests: returnToRequests,
                });
            }
            sessionsCtrl?.refresh();
        } catch { /* ignore in minimal mock VMs */ }
    }
    ensureV2TabControllersMounted();

    function hasRealTabControlOrPane(tabId: string): boolean {
        const pane = byId('tab-' + tabId);
        if (pane && pane.classList && pane.classList.contains('tab-pane')) {
            return true;
        }
        return Array.from(tabBtns).some(b => b.dataset && b.dataset.tab === tabId)
            || Array.from(utilityBtns).some(b => b.getAttribute('data-utility-view') === tabId);
    }

    function resolveDomTabId(canonicalTab: string, rawNorm?: string): string {
        if (hasRealTabControlOrPane(canonicalTab)) {
            return canonicalTab;
        }
        if (rawNorm) {
            if (canonicalTab === 'usage' && /^(?:cost|pricing)(?:[-_]|$)/.test(rawNorm) && hasRealTabControlOrPane('pricing')) {
                return 'pricing';
            }
            if (canonicalTab === 'quotas' && /^(?:profile|account|accounts)(?:[-_]|$)/.test(rawNorm) && hasRealTabControlOrPane('profile')) {
                return 'profile';
            }
        }
        const fallbacks = LEGACY_PANE_FALLBACKS[canonicalTab];
        if (fallbacks) {
            for (let i = 0; i < fallbacks.length; i++) {
                if (hasRealTabControlOrPane(fallbacks[i])) {
                    return fallbacks[i];
                }
            }
        }
        return canonicalTab;
    }

    function resolveTargetRoute(rawTab: string | null | undefined, explicitAnchor?: string): { tab: string; anchor: string } | null {
        if (typeof rawTab !== 'string') { return null; }
        const trimmed = rawTab.trim();
        if (!trimmed) { return null; }
        const norm = trimmed.toLowerCase().replace(/^#(?:tab-)?/, '');
        if (!norm) { return null; }
        const resolved = resolveTabRoute(trimmed);
        if (resolved.isKnownRoute) {
            const domTab = resolveDomTabId(resolved.tab, norm);
            let defaultAnchor = resolved.anchor || '';
            // Legacy synthetic 6-tab mock VMs expect `'activity'` -> `'slot-activity'` and `'models'` -> `''` when `#model-quota-heading` is absent
            if (norm === 'activity' && defaultAnchor === 'req-ledger-heading' && !byId('req-ledger-heading') && byId('slot-activity')) {
                defaultAnchor = 'slot-activity';
            }
            if (norm === 'models' && defaultAnchor === 'model-quota-heading' && !byId('model-quota-heading')) {
                defaultAnchor = '';
            }
            if (!hasRealTabControlOrPane(domTab)) {
                return null;
            }
            return { tab: domTab, anchor: explicitAnchor || defaultAnchor };
        }
        return hasRealTabControlOrPane(norm) ? { tab: norm, anchor: explicitAnchor || '' } : null;
    }

    function readUrlDeepLink(): { tab: string; anchor: string } | null {
        try {
            if (window.location && typeof window.location.search === 'string' && window.location.search) {
                const m = /[?&]tab=([^&#]+)/i.exec(window.location.search);
                if (m && m[1]) {
                    const route = resolveTargetRoute(decodeURIComponent(m[1]));
                    if (route) { return route; }
                }
            }
            if (window.location && typeof window.location.hash === 'string' && window.location.hash) {
                const route = resolveTargetRoute(window.location.hash);
                if (route) { return route; }
            }
        } catch { /* ignore */ }
        return null;
    }

    function syncNativeHudVisibility(): void {
        const hudHost = byId('nativeHudHost');
        if (!hudHost) { return; }
        const hasContent = Boolean(hudHost.innerHTML && hudHost.innerHTML.trim());
        const enabledAttr = hudHost.getAttribute('data-hud-enabled');
        const hudEnabled = enabledAttr === null ? hasContent : enabledAttr !== 'false';
        const autoHideOverview = !document.body || document.body.getAttribute('data-hud-auto-hide-overview') !== 'false';
        const hiddenByOverview = autoHideOverview && activeTab === 'overview';
        hudHost.setAttribute('data-hud-overview-hidden', String(hiddenByOverview));
        hudHost.hidden = !hasContent || !hudEnabled || hiddenByOverview;
    }

    function getTabNameFromPaneId(paneId: string): string {
        return paneId && paneId.indexOf('tab-') === 0 ? paneId.substring(4) : '';
    }
    function restoreVisibleEoc(tabName: string): void {
        const pane = byId('tab-' + tabName);
        if (!pane) { return; }
        const sentinel = pane.querySelector('.eoc-sentinel');
        if (!sentinel) { return; }
        sentinel.classList.add('eoc-no-transition');
        sentinel.classList.add('eoc-visible');
        raf(() => {
            raf(() => {
                sentinel.classList.remove('eoc-no-transition');
            });
        });
    }
    for (let tp = 0; tp < tabPanes.length; tp++) {
        const initialTabName = getTabNameFromPaneId(tabPanes[tp].id || '');
        if (initialTabName) {
            lastTabHtmls[initialTabName] = tabPanes[tp].innerHTML;
        }
    }

    // ─── Tab Slider & Zero-Scroll Helpers ───
    function setTabHintState(enabled: boolean): void {
        if (document.body) {
            document.body.setAttribute('data-tab-hint-enabled', enabled ? 'true' : 'false');
        }
        const badge = byId('tabHintState');
        if (badge) {
            badge.textContent = enabled ? strings.tabHintEnabledText : strings.tabHintDisabledText;
            badge.classList.toggle('is-ready', !!enabled);
            badge.classList.toggle('is-missing', !enabled);
        }
    }
    function updateTabSlider(): void {
        const slider = document.querySelector<HTMLElement>('.tab-slider');
        if (!slider) { return; }
        const active = document.querySelector<HTMLElement>('.tab-btn.active');
        if (!active) {
            slider.style.opacity = '0';
            slider.style.width = '0px';
            return;
        }
        slider.style.opacity = '1';
        slider.style.left = active.offsetLeft + 'px';
        slider.style.width = active.offsetWidth + 'px';
    }

    let tabScrolls: Record<string, number> = savedState.tabScrolls || {};
    let initialScrollRestoreTimer: ReturnType<typeof setTimeout> | null = null;
    let initialScrollRestoreCancelled = false;

    function cancelInitialScrollRestore(): void {
        initialScrollRestoreCancelled = true;
        cancelTrackedTimeout(initialScrollRestoreTimer);
        initialScrollRestoreTimer = null;
    }

    function scrollToAnchor(anchorId: string): void {
        if (!anchorId) { return; }
        cancelInitialScrollRestore();
        const isWorkerInspected = Boolean(byId('swarm-inspection-banner') && !byId('swarm-inspection-banner')!.hidden);
        const isEmptySession = Boolean(byId('ovRestoreSessionsBtn')) && !byId('overview-context-heading');
        const resolvedFocus = resolveRouteFocusTarget(
            { tab: (activeTab || 'overview') as CanonicalRouteTabId, anchor: anchorId },
            {
                isEmptySession,
                isWorkerInspected,
                hasElement: (id) => {
                    const candidate = byId(id);
                    return Boolean(candidate && !candidate.hidden);
                },
            },
        );
        let el = (resolvedFocus.focusElementId ? byId(resolvedFocus.focusElementId) : null) || byId(anchorId);
        if (anchorId === 'swarm-inspection-banner' && (!el || el.hidden)) {
            el = byId('lockRootBtn') || byId('lockMainBtn');
        }
        if (anchorId === 'slot-activity' && (!el || el.hidden)) {
            el = byId('req-ledger-heading') || byId('gm-recent-activity') || byId('slot-gm');
        }
        if (el && !el.hidden) {
            const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const disclosure = typeof el.closest === 'function' ? (el.closest('details.stg-group') as HTMLDetailsElement | null) : null;
            if (disclosure) { disclosure.open = true; }
            const centerScroll = anchorId === 'profileBillingDayInput' || anchorId === 'quotaNotifyInput';
            if (typeof el.scrollIntoView === 'function') {
                el.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: centerScroll ? 'center' : 'start' });
            }
            if (centerScroll || resolvedFocus.usedFallback === 'lockRootBtn' || resolvedFocus.usedFallback === 'ovRestoreSessionsBtn' || anchorId === 'req-ledger-heading' || anchorId === 'model-quota-heading' || anchorId === 'overview-context-heading') {
                if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) { el.setAttribute('tabindex', '-1'); }
                el.focus?.({ preventScroll: true });
            }
            if (anchorId === 'settings-cdp-card' || anchorId === 'globalRulesCard' || anchorId === 'updatesSettingsCard' || anchorId === 'storageHealthCard' || anchorId === 'quotaNotifyInput') {
                el.classList.add('is-target-highlight');
                const heading = (anchorId === 'quotaNotifyInput' ? el : null)
                    || el.querySelector?.<HTMLElement>(disclosure === el ? 'summary' : 'h2, h3')
                    || el;
                if (heading && typeof heading.focus === 'function') {
                    if (heading.tabIndex < 0 && !heading.hasAttribute('tabindex')) { heading.setAttribute('tabindex', '-1'); }
                    heading.focus({ preventScroll: true });
                }
                scheduleTimeout(() => { el?.classList.remove('is-target-highlight'); }, 1800);
            }
        }
    }

    let memberNavigation: { id: string; sourceTab: string; detailId: string; slow: boolean } | null = null;
    let inspectionOrigin: { tab: string; detailId: string } | null = null;
    let awaitingMemberExit = false;
    let memberNavigationTimer: ReturnType<typeof setTimeout> | null = null;
    function memberFeedback(message?: string): void {
        const detail = memberNavigation && byId(memberNavigation.detailId);
        const region = detail?.querySelector('.swarm-inspect-feedback');
        if (region && region.textContent !== (message || '')) { region.textContent = message || ''; }
        const cancel = detail?.querySelector<HTMLButtonElement>('[data-action="cancelMemberNavigation"]');
        if (cancel) { cancel.hidden = !memberNavigation || !message || message === a11yStrings.memberOpenFailed; }
    }
    function cancelMemberNavigation(): void {
        memberFeedback('');
        memberNavigation = null;
        cancelTrackedTimeout(memberNavigationTimer);
        memberNavigationTimer = null;
    }
    function finishMemberNavigation(): void {
        const banner = byId('swarm-inspection-banner');
        if (awaitingMemberExit && !banner) {
            awaitingMemberExit = false;
            const origin = inspectionOrigin;
            inspectionOrigin = null;
            if (origin && activeTab === 'overview') {
                const summary = byId(origin.detailId + '-toggle');
                switchTab(origin.tab, true, false, summary?.id);
                summary?.focus?.({ preventScroll: true });
            }
            announcePolite(a11yStrings.returnedToMain);
        }
        if (!memberNavigation || activeTab !== memberNavigation.sourceTab) { return; }
        if (banner?.getAttribute('data-inspected-member') !== memberNavigation.id) {
            memberFeedback(memberNavigation.slow ? a11yStrings.memberStillOpening : a11yStrings.memberOpening);
            return;
        }
        if (!inspectionOrigin || activeTab !== 'overview') {
            inspectionOrigin = { tab: memberNavigation.sourceTab, detailId: memberNavigation.detailId };
        }
        cancelMemberNavigation();
        switchTab('overview', true, false, 'swarm-inspection-banner');
        banner.focus?.({ preventScroll: true });
    }

    function switchTab(
        rawTabName: string | undefined,
        focusTab?: boolean,
        restoring?: boolean,
        explicitAnchor?: string,
        priceTarget?: HTMLElement | null,
    ): void {
        const route = resolveTargetRoute(rawTabName, explicitAnchor);
        if (!route) { return; }
        if (!restoring) { cancelInitialScrollRestore(); }
        const tabName = route.tab;
        const targetAnchor = route.anchor || '';
        const selectedMain = Array.from(tabBtns).find(button => button.dataset && button.dataset.tab === tabName) || null;
        const selectedUtil = Array.from(utilityBtns).find(button => button.getAttribute('data-utility-view') === tabName) || null;
        const targetPane = byId('tab-' + tabName);
        if (!selectedMain && !selectedUtil && !targetPane) { return; }

        const selectedControl = selectedMain || selectedUtil;
        if (!restoring && activeTab === tabName && activeAnchor === targetAnchor) {
            if (focusTab && selectedControl && typeof selectedControl.focus === 'function') {
                focusAfterTipDismiss(selectedControl);
            }
            if (targetAnchor) { scrollToAnchor(targetAnchor); }
            return;
        }

        const s = vscode.getState() || {};
        const ts = s.tabScrolls || {};
        if (!restoring) { ts[activeTab] = window.scrollY; }
        s.tabScrolls = ts;

        const prevTab = activeTab;
        const fromSession = prevTab === 'sessions' && tabName === 'requests' && !!sessionOrigin;
        if (prevTab !== tabName && (persistentDrawer?.getActiveKind() === 'context'
            || (prevTab === 'requests' && persistentDrawer?.getActiveKind() === 'request')
            || (prevTab === 'sessions' && persistentDrawer?.getActiveKind() === 'session'))) {
            persistentDrawer?.close({ restoreFocus: false });
        }
        if (contextOrigin && !(tabName === 'sessions' && sessionOrigin) && !fromSession
            && (tabName !== 'requests' || prevTab === 'sessions')) {
            ts.requests = contextOrigin.y;
            contextOrigin.restore();
            contextOrigin = null;
        }
        if (prevTab !== tabName && memberNavigation) { cancelMemberNavigation(); }
        activeTab = tabName;
        activeAnchor = targetAnchor;
        if (document.body) {
            document.body.setAttribute('data-active-tab', tabName);
        }
        if (prevTab !== tabName) {
            hideRichTip(true);
        }

        for (let i = 0; i < tabBtns.length; i++) {
            const isSel = tabBtns[i] === selectedMain;
            tabBtns[i].classList.toggle('active', isSel);
            tabBtns[i].setAttribute('aria-selected', String(isSel));
            tabBtns[i].setAttribute('tabindex', isSel || (!selectedMain && i === 0) ? '0' : '-1');
            if (isSel) { tabBtns[i].setAttribute('aria-current', 'page'); }
            else { tabBtns[i].removeAttribute('aria-current'); }
        }
        for (let u = 0; u < utilityBtns.length; u++) {
            const isUtilSel = utilityBtns[u] === selectedUtil;
            utilityBtns[u].classList.toggle('active', isUtilSel);
            utilityBtns[u].setAttribute('aria-pressed', String(isUtilSel));
        }
        for (let j = 0; j < tabPanes.length; j++) {
            tabPanes[j].classList.toggle('active', tabPanes[j].id === 'tab-' + tabName);
        }
        if (tabName === 'requests') { requestsTabCtrl?.syncScroll(); }
        syncPaletteVisibility();

        s.activeTab = tabName;
        s.activeAnchor = targetAnchor;
        vscode.setState(s);

        syncNativeHudVisibility();

        if (selectedMain && typeof selectedMain.scrollIntoView === 'function') {
            try { selectedMain.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' }); } catch { /* ignore */ }
        }
        if (focusTab && selectedControl && typeof selectedControl.focus === 'function') {
            focusAfterTipDismiss(selectedControl);
        }

        updateTabSlider();

        if (!restoring && prevTab !== tabName) {
            const label = (selectedControl && (selectedControl.getAttribute('aria-label') || selectedControl.textContent || '').trim()) || tabName;
            announcePolite((a11yStrings.tabChanged || 'Switched view') + ': ' + label);
        }

        tabScrolls = ts;
        // A request-specific destination replaces the generic monthly-cost scroll.
        if (priceTarget) {
            let closed;
            while ((closed = priceTarget.closest<HTMLDetailsElement>('details:not([open])'))) { closed.open = true; }
            priceTarget.scrollIntoView({ block: 'center', behavior: 'instant' });
            focusAfterTipDismiss(priceTarget);
            return;
        }
        const targetY = ts[tabName] || 0;
        raf(() => {
            if (activeTab !== tabName) { return; }
            if (targetAnchor) {
                scrollToAnchor(targetAnchor);
            } else if (typeof window.scrollTo === 'function') {
                window.scrollTo(0, targetY);
            }
            updateTabSlider();
        });
    }

    // ─── Unified Body-Level Adaptive Popover Engine (#acmRichTipPopover) ───
    const RICH_TIP_SEL = '[data-tip-body], [data-tip-html-id], [data-tooltip]';
    const RICH_TIP_GRACE_MS = 180;
    let richTipActiveEl: HTMLElement | null = null;
    let richTipActiveKey = '';
    let richTipPinned = false;
    let restoringTipFocus = false;
    let richTipHideTimer: ReturnType<typeof setTimeout> | null = null;
    let richTipPointerInsidePop = false;
    let richTipPopBound = false;
    let zoomLevel = 100;

    function cancelRichTipHide(): void {
        if (richTipHideTimer !== null) {
            cancelTrackedTimeout(richTipHideTimer);
            richTipHideTimer = null;
        }
    }

    function hideRichTip(immediate?: boolean): void {
        cancelRichTipHide();
        if (!immediate && richTipPinned) { return; }
        const pop = byId('acmRichTipPopover');
        if (pop) {
            pop.hidden = true;
            pop.setAttribute('role', 'tooltip');
            pop.removeAttribute('aria-modal');
            pop.removeAttribute('aria-labelledby');
            pop.removeAttribute('tabindex');
            pop.setAttribute('data-pinned', 'false');
            pop.classList.remove('is-preview');
            pop.setAttribute('aria-hidden', 'true');
        }
        richTipActiveEl = null;
        richTipActiveKey = '';
        richTipPinned = false;
        richTipPointerInsidePop = false;
    }

    function dismissRichTipWithFocus(): void {
        const prevEl = richTipActiveEl;
        const prevKey = richTipActiveKey;
        hideRichTip(true);
        returnFocusAfterRichTipDismiss(prevEl, prevKey);
    }

    function focusAfterTipDismiss(el: HTMLElement): void {
        restoringTipFocus = true;
        try { el.focus({ preventScroll: true }); }
        finally { restoringTipFocus = false; }
    }

    function returnFocusAfterRichTipDismiss(prevEl: HTMLElement | null, prevKey: string): void {
        if (
            prevEl
            && (!document.body || !document.body.contains || document.body.contains(prevEl))
            && isRichTipElementVisibleInActiveContext(prevEl)
            && typeof prevEl.focus === 'function'
        ) {
            focusAfterTipDismiss(prevEl);
            return;
        }
        if (prevKey) {
            const replaced = findElementByPopoverKey(prevKey);
            if (replaced && typeof replaced.focus === 'function') {
                focusAfterTipDismiss(replaced);
                return;
            }
        }
        const activePane = byId('tab-' + activeTab) || document.querySelector<HTMLElement>('.tab-pane.active');
        if (activePane && typeof activePane.querySelector === 'function') {
            const heading = activePane.querySelector<HTMLElement>('[data-overview-focus="heading"], h2, h3');
            if (heading) {
                if (heading.tabIndex < 0 && !heading.hasAttribute('tabindex')) { heading.setAttribute('tabindex', '-1'); }
                if (typeof heading.focus === 'function') { focusAfterTipDismiss(heading); }
            }
        }
    }

    function scheduleRichTipHide(): void {
        cancelRichTipHide();
        if (richTipPinned) { return; }
        richTipHideTimer = scheduleTimeout(() => {
            richTipHideTimer = null;
            if (!richTipPinned && !richTipPointerInsidePop) {
                hideRichTip(true);
            }
        }, RICH_TIP_GRACE_MS);
    }

    function ensureRichTipEl(): HTMLElement | null {
        let pop = byId('acmRichTipPopover');
        if (!pop && document.body && typeof document.createElement === 'function') {
            pop = document.createElement('div');
            pop.id = 'acmRichTipPopover';
            pop.className = 'acm-rich-tip';
            pop.setAttribute('role', 'tooltip');
            pop.setAttribute('data-pinned', 'false');
            pop.setAttribute('data-placement', 'top');
            pop.setAttribute('aria-hidden', 'true');
            pop.hidden = true;
            const head = document.createElement('div');
            head.id = 'acmRichTipHead';
            head.className = 'acm-rich-tip-head';
            head.hidden = true;
            const titleEl = document.createElement('div');
            titleEl.id = 'acmRichTipTitle';
            titleEl.className = 'acm-rich-tip-title';
            const closeBtn = document.createElement('button');
            closeBtn.id = 'acmRichTipClose';
            closeBtn.type = 'button';
            closeBtn.className = 'acm-rich-tip-close';
            closeBtn.setAttribute('aria-label', strings.closeTipAriaText);
            closeBtn.textContent = '\u00d7';
            closeBtn.hidden = true;
            head.appendChild(titleEl);
            head.appendChild(closeBtn);
            const bodyEl = document.createElement('div');
            bodyEl.id = 'acmRichTipBody';
            bodyEl.className = 'acm-rich-tip-body';
            const metaEl = document.createElement('div');
            metaEl.id = 'acmRichTipMeta';
            metaEl.className = 'acm-rich-tip-meta';
            metaEl.hidden = true;
            pop.appendChild(head);
            pop.appendChild(bodyEl);
            pop.appendChild(metaEl);
            if (typeof document.body.appendChild === 'function') {
                document.body.appendChild(pop);
            }
        }
        if (pop && !richTipPopBound && typeof pop.addEventListener === 'function') {
            richTipPopBound = true;
            addTrackedListener(pop, 'mouseenter', () => {
                richTipPointerInsidePop = true;
                cancelRichTipHide();
            });
            addTrackedListener(pop, 'mouseleave', (ev: Event) => {
                const me = ev as MouseEvent;
                richTipPointerInsidePop = false;
                const rel = me && me.relatedTarget instanceof Element ? me.relatedTarget : null;
                if (!richTipPinned && (!rel || !richTipActiveEl || (rel !== richTipActiveEl && !(richTipActiveEl.contains && richTipActiveEl.contains(rel))))) {
                    scheduleRichTipHide();
                }
            });
        }
        return pop;
    }

    function areHoverTipsEnabled(): boolean {
        return !document.body || document.body.getAttribute('data-hide-hover-tips') !== 'true';
    }

    let savedHoverTips = areHoverTipsEnabled();
    let hoverPending = false;
    let hoverTipsSaveSeq = 0;
    function applyHoverTipsPreference(allow: boolean, optimistic = false): void {
        if (!optimistic) { savedHoverTips = allow; hoverPending = false; }
        if (document.body && areHoverTipsEnabled() !== allow) {
            document.body.setAttribute('data-hide-hover-tips', String(!allow));
            contextTabCtrl?.syncHoverTips();
        }
        const cbEl = byId('togglePanelHoverTooltips') as HTMLInputElement | null;
        if (cbEl) {
            cbEl.checked = allow;
        }
        if (!allow && richTipActiveEl && !richTipPinned) {
            hideRichTip(true);
        }
    }

    // The overview switches and settings selects edit the same host preference.
    const topBarKeys = ['cdpOverlayTopBarQuotaMode', 'cdpOverlayTopBarQuotaScope'];
    const metricKeys = ['contextPctBasis', 'speedMetricMode', 'quotaWindowMode', 'quotaDirectionMode', ...topBarKeys];
    const metricSelect = (key: string) => byId(key + 'Select') as HTMLSelectElement | null;
    const confirmedMetrics = Object.fromEntries(metricKeys.map(key => [key, metricSelect(key)?.value]));
    type MetricEdit = { value: string; tab: string; next?: MetricEdit };
    const metricPending = new Map<string, MetricEdit>();
    const metricBridge = bridge && bridge.surface !== 'vscode' && typeof bridge.sendAction === 'function';

    const fxSelect = () => byId('displayCurrencySelect') as HTMLSelectElement | null;
    const fxInput = () => byId('customFxRateInput') as HTMLInputElement | null;
    let currency = normalizeCurrencyCode(fxSelect()?.value);
    let confirmedRate = fxInput()?.value || '';
    let fxDraft: { currency: string; value: string } | undefined;
    let fxPending = '';
    let fxFailed = false;

    function syncCurrencyControls(data?: { displayCurrency?: unknown; customFxRate?: unknown; customFxCurrency?: unknown }): void {
        const select = fxSelect(), input = fxInput();
        if (!select || !input) { return; }
        if (isCurrencyCode(data?.displayCurrency)) {
            const next = normalizeCurrencyCode(data.displayCurrency);
            if (currency !== next) { confirmedRate = ''; }
            currency = next;
        }
        if (data && Object.prototype.hasOwnProperty.call(data, 'customFxRate') && data.customFxRate !== undefined) {
            confirmedRate = currency !== 'USD' && isValidCustomFxRate(data.customFxRate)
                && (data.customFxCurrency === undefined || data.customFxCurrency === currency) ? String(data.customFxRate) : '';
        }
        const conflict = fxDraft && fxDraft.currency !== currency ? fxDraft.currency : '';
        if (fxPending !== 'displayCurrency') { select.value = currency; }
        select.disabled = !!fxPending;
        input.readOnly = !!fxPending || !!conflict || currency === 'USD';
        const raw = fxDraft?.value ?? confirmedRate;
        if (input.value !== raw) { input.value = raw; }
        input.dataset.customFxCurrency = fxDraft?.currency ?? (confirmedRate ? currency : '');
        input.placeholder = String(CURRENCY_PRESETS[currency].defaultRatePerUsd);
        const hint = conflict ? pickLocalizedText(`Switch back to ${conflict} to retry, or press Esc to discard.`,
            `切回 ${conflict} 重试，或按 Esc 放弃草稿。`) : fxFailed ? (fxDraft ? pickLocalizedText(
            'Not saved. Enter to retry, Esc to discard.', '未保存。Enter 重试，Esc 放弃。') : a11yStrings.settingsSaveFailed || 'Error') : '';
        const feedback = byId('customFxRateFeedback');
        if (feedback && (hint || feedback.getAttribute('role') === 'alert')) {
            feedback.setAttribute('role', hint ? 'alert' : 'status');
            feedback.style.color = hint ? 'var(--ed-danger-text)' : '';
            flashFeedback(feedback.id, hint, 0);
        }
    }

    function finishCurrency(key: string, ok: boolean): void {
        if (!isMounted || fxPending !== key) { return; }
        fxPending = '';
        fxFailed = !ok || (key === 'displayCurrency' && !!fxDraft);
        if (ok && key === 'customFxRate' && fxDraft?.currency === currency) {
            if (!metricBridge) { confirmedRate = fxDraft.value; }
            fxDraft = undefined;
        }
        syncCurrencyControls();
        if (!fxDraft && ok) { flashFeedback('customFxRateFeedback', strings.savedText, 2000); }
    }

    syncCurrencyControls();

    // A host may acknowledge a preference before it publishes the corresponding
    // readings. Never relabel the capacity displayed by the current projection.
    function syncMetricControls(settings: Record<string, unknown>): void {
        for (const key of metricKeys) {
            const setting = settings[key];
            if (typeof setting === 'string') { confirmedMetrics[key] = setting; }
            const ctx = key === 'contextPctBasis' && byId('slot-context')?.querySelector<HTMLElement>('.ctx-v2-tab');
            // These selects are local preferences, not captions on live readings.
            // Keep a pending choice visible while remembering the latest rollback value.
            const edit = topBarKeys.includes(key) && metricPending.get(key);
            const value = edit && edit.tab ? (edit.next ?? edit).value
                : ctx && ctx.querySelector('[data-setting-key="contextPctBasis"]')
                ? ctx.dataset.ctxBasis : confirmedMetrics[key];
            if (typeof value !== 'string') { continue; }
            const select = metricSelect(key);
            if (select && select.value !== value) { select.value = value; }
            if (key === 'contextPctBasis' || topBarKeys.includes(key)) { continue; }
            for (const button of document.querySelectorAll('[data-setting-key="' + key + '"]')) {
                const chosen = button.getAttribute('data-setting-value') === value;
                button.classList.toggle('is-active', chosen);
                button.setAttribute('aria-pressed', String(chosen));
            }
        }
    }

    function metricFeedback(key: string, tab: string, message: string): void {
        if (topBarKeys.includes(key)) {
            flashFeedback('appOverlaysFeedback', message, 3200);
            return;
        }
        const id = 'metric-' + key;
        byId(id)?.remove();
        flashFeedback('telemetryMetricsFeedback', message, 3200);
        if (!message || tab === 'settings') { return; }
        const group = byId('tab-' + tab)?.querySelector('[data-setting-switch="' + key + '"]');
        if (!group) { return; }
        const note = document.createElement('span');
        note.id = id;
        note.setAttribute('role', 'status');
        note.textContent = message;
        group.after(note);
        scheduleTimeout(() => note.remove(), 3200);
    }

    function finishMetric(key: string, edit: MetricEdit, ok: boolean): void {
        if (metricPending.get(key) !== edit || !isMounted) { return; }
        metricPending.delete(key);
        if (ok && edit.tab) { confirmedMetrics[key] = edit.value; }
        syncMetricControls({});
        if (edit.next && (!edit.tab || !ok || edit.next.value !== edit.value)) {
            saveMetric(key, edit.next);
        } else if (edit.tab) {
            metricFeedback(key, edit.tab, ok ? '' : a11yStrings.settingsSaveFailed || 'Failed to save settings');
            if (ok) { announcePolite(a11yStrings.settingsSaved); }
        }
    }

    // IDE receipts carry a key but no request ID. Serialize each preference and
    // keep only the user's latest change while a receipt is outstanding.
    function saveMetric(key: string, edit: MetricEdit): void {
        if (!metricKeys.includes(key)) { return; }
        const current = metricPending.get(key);
        if (current) {
            current.next = current.value === edit.value && current.tab ? undefined : edit;
            syncMetricControls({});
            return;
        }
        metricPending.set(key, edit);
        syncMetricControls({});
        metricFeedback(key, edit.tab, pickLocalizedText('Saving…', '正在保存…'));
        sendBridgeOrPost({ command: 'setAppSetting', key, value: edit.value },
            reply => finishMetric(key, edit, !!reply && reply.ok !== false && reply.committed !== false),
            () => finishMetric(key, edit, false));
    }

    function suppressNativeTitle(el: Element | null): void {
        if (!el || typeof el.getAttribute !== 'function' || typeof el.removeAttribute !== 'function') { return; }
        const nativeTitle = el.getAttribute('title');
        if (nativeTitle) {
            el.setAttribute('data-suppressed-title', nativeTitle);
            el.removeAttribute('title');
        }
    }

    function extractRichTipData(el: Element | null): RichTipData | null {
        if (!el || typeof el.getAttribute !== 'function') { return null; }
        const title = el.getAttribute('data-tip-title') || el.getAttribute('data-tooltip-name') || '';
        const body = el.getAttribute('data-tip-body') || el.getAttribute('data-tooltip-desc') || el.getAttribute('data-tooltip') || '';
        const meta = el.getAttribute('data-tip-meta') || '';
        const htmlId = el.getAttribute('data-tip-html-id') || '';
        const key = el.getAttribute('data-popover-key') || '';
        if (!title && !body && !htmlId && !meta) { return null; }
        return { title, body, meta, htmlId, key };
    }

    function isClickPinnableRichTip(el: Element | null): boolean {
        if (!el || typeof el.getAttribute !== 'function') { return false; }
        if (el.getAttribute('data-tip-pin') === 'true') { return true; }
        if (typeof el.hasAttribute === 'function' && el.hasAttribute('data-tip-html-id')) { return true; }
        if (el.classList && (el.classList.contains('jargon-tip') || el.classList.contains('rich-tip-disabled-wrap') || el.classList.contains('act-tl-help-btn'))) {
            return true;
        }
        if (el.classList && (el.classList.contains('ctx-seg-slice') || el.classList.contains('ctx-dot') || el.classList.contains('ctx-legend-item'))) {
            return false;
        }
        const tag = (el.tagName || '').toUpperCase();
        if (tag === 'A' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'SUMMARY' || tag === 'LABEL') {
            return false;
        }
        const actionAttrs = [
            'data-action', 'data-overview-target', 'data-switch-tab', 'data-navigate-tab',
            'data-ctx-viz', 'data-cal-date', 'data-cal-nav', 'data-history-action',
            'data-summary-mode', 'data-copy-command', 'data-tab', 'data-lang', 'data-zoom',
            'data-history-filter', 'data-history-shortcut', 'data-mode',
        ];
        for (let ai = 0; ai < actionAttrs.length; ai++) {
            if (el.getAttribute(actionAttrs[ai])) { return false; }
        }
        const nonPinIds: Record<string, 1> = {
            pauseBtn: 1, refreshBtn: 1, topbarAboutBtn: 1,
            acctPopoverTrigger: 1, privacyToggle: 1, displayPrivacyToggle: 1,
            copyRawJson: 1, copyAllErrors: 1, pricingSaveBtn: 1, pricingResetBtn: 1,
            clearToolCatalogBtn: 1, profileBillingDaySaveBtn: 1, copyStatePath: 1,
            openStateFile: 1, revealStateFile: 1, restoreTabScrollHint: 1,
            modelStatsErrToggle: 1, calendarRetentionSaveBtn: 1, dismissTabScrollHint: 1,
            previewHandoffV2Btn: 1,
        };
        if (el.id && nonPinIds[el.id]) { return false; }
        if (el.classList && (
            el.classList.contains('acct-delete-btn') || el.classList.contains('cdp-copy-btn')
            || el.classList.contains('num-spinner-btn') || el.classList.contains('cal-cell')
            || el.classList.contains('cal-hm-cell')
        )) {
            return false;
        }
        return true;
    }

    function renderRichTipContent(pop: HTMLElement, data: RichTipData, pinned: boolean): void {
        const headEl = byId('acmRichTipHead') || (pop.querySelector ? pop.querySelector<HTMLElement>('.acm-rich-tip-head') : null);
        const titleEl = byId('acmRichTipTitle') || (pop.querySelector ? pop.querySelector<HTMLElement>('.acm-rich-tip-title') : null);
        const closeBtn = byId('acmRichTipClose') || (pop.querySelector ? pop.querySelector<HTMLElement>('.acm-rich-tip-close') : null);
        const bodyEl = byId('acmRichTipBody') || (pop.querySelector ? pop.querySelector<HTMLElement>('.acm-rich-tip-body') : null);
        const metaEl = byId('acmRichTipMeta') || (pop.querySelector ? pop.querySelector<HTMLElement>('.acm-rich-tip-meta') : null);

        const prevScrollTop = pop.scrollTop || 0;
        pop.setAttribute('data-pinned', pinned ? 'true' : 'false');
        // Click-open help cards reuse this node without being pinned.
        pop.classList.toggle('is-preview', !pinned);
        if (pinned) {
            pop.setAttribute('role', 'dialog');
            pop.setAttribute('aria-modal', 'false');
            pop.setAttribute('tabindex', '-1');
            if (data.title) { pop.setAttribute('aria-labelledby', 'acmRichTipTitle'); }
            else { pop.removeAttribute('aria-labelledby'); }
        } else {
            pop.setAttribute('role', 'tooltip');
            pop.removeAttribute('aria-modal');
            pop.removeAttribute('aria-labelledby');
            pop.removeAttribute('tabindex');
        }
        if (headEl) { headEl.hidden = !(data.title || pinned); }
        if (titleEl) { titleEl.textContent = data.title || ''; }
        if (closeBtn) { closeBtn.hidden = !pinned; }

        if (bodyEl) {
            let renderedTpl = false;
            if (data.htmlId) {
                const tpl = byId(data.htmlId) as HTMLTemplateElement | null;
                if (tpl) {
                    bodyEl.textContent = '';
                    if (data.body && typeof document.createElement === 'function') {
                        const lead = document.createElement('p');
                        lead.className = 'acm-rich-tip-lead';
                        lead.textContent = data.body;
                        bodyEl.appendChild(lead);
                    }
                    if (tpl.content && typeof tpl.content.cloneNode === 'function' && typeof bodyEl.appendChild === 'function') {
                        bodyEl.appendChild(tpl.content.cloneNode(true));
                    } else if (typeof tpl.innerHTML === 'string') {
                        if (data.body) {
                            bodyEl.innerHTML = bodyEl.innerHTML + tpl.innerHTML;
                        } else {
                            bodyEl.innerHTML = tpl.innerHTML;
                        }
                    }
                    renderedTpl = true;
                }
            }
            if (!renderedTpl) {
                bodyEl.textContent = data.body || '';
            }
        }
        if (metaEl) {
            if (data.meta) {
                metaEl.textContent = data.meta;
                metaEl.hidden = false;
            } else {
                metaEl.textContent = '';
                metaEl.hidden = true;
            }
        }
        if (prevScrollTop > 0) {
            pop.scrollTop = prevScrollTop;
        }
    }

    function getEffectiveZoomFactor(): number {
        const bodyStyle = document.body && document.body.style ? (document.body.style as unknown as Record<string, string>) : null;
        const bodyZoomVal = bodyStyle && bodyStyle.zoom ? parseFloat(bodyStyle.zoom) : NaN;
        if (isFinite(bodyZoomVal) && bodyZoomVal > 0.2 && bodyZoomVal < 4) {
            return bodyZoomVal;
        }
        const z = (typeof zoomLevel === 'number' && isFinite(zoomLevel) && zoomLevel > 20)
            ? (zoomLevel / 100)
            : 1;
        return z > 0 ? z : 1;
    }

    function positionRichTip(): void {
        const pop = byId('acmRichTipPopover');
        if (!pop || pop.hidden || !richTipActiveEl || typeof richTipActiveEl.getBoundingClientRect !== 'function') {
            return;
        }
        const z = getEffectiveZoomFactor();
        const rawVpW = (typeof window !== 'undefined' && window.innerWidth)
            || (document.documentElement && document.documentElement.clientWidth)
            || 320;
        const rawVpH = (typeof window !== 'undefined' && window.innerHeight)
            || (document.documentElement && document.documentElement.clientHeight)
            || 600;
        const vpW = rawVpW / z;
        const vpH = rawVpH / z;
        const margin = 8;
        const gap = 8;

        const maxW = Math.max(140, Math.min(300, Math.floor(vpW - margin * 2)));
        const maxH = Math.max(110, Math.min(340, Math.floor(vpH - margin * 3)));
        pop.style.maxWidth = maxW + 'px';
        pop.style.maxHeight = maxH + 'px';

        const tr = richTipActiveEl.getBoundingClientRect();
        const tLeft = tr.left / z;
        const tRight = tr.right / z;
        const tTop = tr.top / z;
        const tBottom = tr.bottom / z;
        const tCenterX = (tLeft + tRight) / 2;

        const popRect = typeof pop.getBoundingClientRect === 'function' ? pop.getBoundingClientRect() : null;
        let popW = pop.offsetWidth || (popRect && popRect.width ? (popRect.width / z) : maxW);
        let popH = pop.offsetHeight || (popRect && popRect.height ? (popRect.height / z) : 72);
        if (popW > maxW) { popW = maxW; }
        if (popH > maxH) { popH = maxH; }

        const spaceAbove = tTop - margin;
        const spaceBelow = vpH - tBottom - margin;
        let placement = 'top';
        let topPos: number;
        if (spaceAbove >= popH + gap) {
            placement = 'top';
            topPos = tTop - popH - gap;
        } else if (spaceBelow >= popH + gap || spaceBelow >= spaceAbove) {
            placement = 'bottom';
            topPos = tBottom + gap;
        } else {
            placement = 'top';
            topPos = tTop - popH - gap;
        }
        const maxTop = Math.max(margin, vpH - popH - margin);
        if (topPos < margin) { topPos = margin; }
        if (topPos > maxTop) { topPos = maxTop; }

        let leftPos = tCenterX - (popW / 2);
        const maxLeft = Math.max(margin, vpW - popW - margin);
        if (leftPos < margin) { leftPos = margin; }
        if (leftPos > maxLeft) { leftPos = maxLeft; }

        pop.setAttribute('data-placement', placement);
        pop.style.left = Math.round(leftPos) + 'px';
        pop.style.top = Math.round(topPos) + 'px';
    }

    function showRichTip(el: HTMLElement, pinned: boolean, focusDialog?: boolean): void {
        const data = extractRichTipData(el);
        if (!data) { return; }
        const pop = ensureRichTipEl();
        if (!pop) { return; }
        cancelRichTipHide();
        suppressNativeTitle(el);
        richTipActiveEl = el;
        richTipActiveKey = data.key || '';
        richTipPinned = !!pinned;
        renderRichTipContent(pop, data, richTipPinned);
        pop.hidden = false;
        pop.setAttribute('aria-hidden', 'false');
        positionRichTip();
        if (richTipPinned && focusDialog) {
            const closeBtn = byId('acmRichTipClose') as HTMLElement | null;
            if (closeBtn && !closeBtn.hidden && typeof closeBtn.focus === 'function') {
                closeBtn.focus({ preventScroll: true });
            } else if (typeof pop.focus === 'function') {
                pop.focus({ preventScroll: true });
            }
        }
    }

    function isRichTipElementVisibleInActiveContext(el: Element | null): boolean {
        if (!el) { return false; }
        let cur: Element | null = el;
        while (cur && cur !== document.body) {
            if ((cur as HTMLElement).hidden === true) { return false; }
            if (cur.classList && cur.classList.contains('tab-pane') && !cur.classList.contains('active')) {
                return false;
            }
            cur = cur.parentElement;
        }
        return true;
    }

    function findElementByPopoverKey(key: string): HTMLElement | null {
        if (!key) { return null; }
        const all = document.querySelectorAll<HTMLElement>('[data-popover-key]');
        for (let ki = 0; ki < all.length; ki++) {
            if (all[ki].getAttribute('data-popover-key') === key) {
                if (isRichTipElementVisibleInActiveContext(all[ki])) {
                    return all[ki];
                }
            }
        }
        return null;
    }

    function reanchorRichTipPopover(): void {
        const pop = byId('acmRichTipPopover');
        if (!pop || pop.hidden) { return; }
        if (richTipActiveKey) {
            const nextEl = findElementByPopoverKey(richTipActiveKey);
            if (!nextEl) {
                hideRichTip(true);
                return;
            }
            suppressNativeTitle(nextEl);
            const nextData = extractRichTipData(nextEl);
            if (!nextData) {
                hideRichTip(true);
                return;
            }
            richTipActiveEl = nextEl;
            renderRichTipContent(pop, nextData, richTipPinned);
            positionRichTip();
            return;
        }
        if (richTipActiveEl && (!document.body || !document.body.contains || document.body.contains(richTipActiveEl)) && isRichTipElementVisibleInActiveContext(richTipActiveEl)) {
            const curData = extractRichTipData(richTipActiveEl);
            if (curData) {
                renderRichTipContent(pop, curData, richTipPinned);
                positionRichTip();
                return;
            }
        }
        hideRichTip(true);
    }

    // ─── Per-View Compact Language Engine (<= 480px CSS px, view-local ONLY, zero host mutation) ───
    function syncPerViewCompactLanguage(): void {
        if (!document.body) { return; }
        const bodyLang = document.body.getAttribute('data-lang') || 'both';
        const primaryLang = document.body.getAttribute('data-primary-lang') === 'zh' ? 'zh' : 'en';
        let nextViewLang = bodyLang;
        let isCompact = false;
        if (bodyLang === 'both') {
            const z = getEffectiveZoomFactor();
            const rawW = (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth > 0)
                ? window.innerWidth
                : ((document.documentElement && document.documentElement.clientWidth) || 0);
            const cssW = rawW > 0 ? (rawW / z) : 0;
            if (cssW > 0 && cssW <= 480) {
                nextViewLang = primaryLang;
                isCompact = true;
            }
        }
        const languageChanged = currentViewLang !== nextViewLang;
        currentViewLang = nextViewLang;
        const documentLang = nextViewLang === 'zh' ? 'zh-CN' : 'en';
        if (document.documentElement && document.documentElement.lang !== documentLang) {
            document.documentElement.lang = documentLang;
        }
        if (document.body.getAttribute('data-view-lang') !== nextViewLang) {
            document.body.setAttribute('data-view-lang', nextViewLang);
        }
        const compactFlag = isCompact ? 'true' : 'false';
        if (document.body.getAttribute('data-compact-lang') !== compactFlag) {
            document.body.setAttribute('data-compact-lang', compactFlag);
        }
        if (languageChanged) { syncPaletteVisibility(); }
    }

    // Explicit deep link (URL or unconsumed data-initial-tab) beats saved tab state once;
    // on VS Code hide/reveal re-evaluation of the same HTML, honor savedState.activeTab instead.
    const urlDeepLink = readUrlDeepLink();
    const initialTabAttrVal = document.body ? document.body.getAttribute('data-initial-tab') : null;
    const initialAnchorAttrVal = document.body ? (document.body.getAttribute('data-initial-anchor') || '') : '';
    const initialToken = initialTabAttrVal ? (initialTabAttrVal + '|' + initialAnchorAttrVal) : '';
    const initialAlreadyConsumed = Boolean(initialToken && savedState.initialTabConsumed === initialToken);
    const initialAttrRoute = (initialTabAttrVal && !initialAlreadyConsumed)
        ? resolveTargetRoute(initialTabAttrVal, initialAnchorAttrVal)
        : null;
    const explicitDeepLink = urlDeepLink || initialAttrRoute;
    if (explicitDeepLink) {
        switchTab(explicitDeepLink.tab, false, true, explicitDeepLink.anchor);
        if (initialToken) {
            const stInit = vscode.getState() || {};
            stInit.initialTabConsumed = initialToken;
            vscode.setState(stInit);
            savedState = stInit;
        }
    } else if (savedState.activeTab) {
        switchTab(savedState.activeTab, false, true, typeof savedState.activeAnchor === 'string' ? savedState.activeAnchor : '');
    } else {
        syncNativeHudVisibility();
    }
    syncPerViewCompactLanguage();
    syncPaletteVisibility();
    raf(() => { updateTabSlider(); });
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
            if (!isMounted) { return; }
            updateTabSlider();
        });
    }
    const tabBarEl = document.querySelector<HTMLElement>('.tab-bar');
    if (typeof ResizeObserver !== 'undefined') {
        const viewRo = new ResizeObserver(() => {
            if (!isMounted) { return; }
            syncPerViewCompactLanguage();
            updateTabSlider();
        });
        if (tabBarEl) { viewRo.observe(tabBarEl); }
        if (document.documentElement) { viewRo.observe(document.documentElement); }
        cleanups.push(() => { viewRo.disconnect(); });
    }
    addTrackedListener(window, 'resize', () => {
        syncPerViewCompactLanguage();
        updateTabSlider();
    });
    addTrackedListener(window, 'hashchange', () => {
        const nextHashRoute = readUrlDeepLink();
        if (nextHashRoute) {
            switchTab(nextHashRoute.tab, false, false, nextHashRoute.anchor);
        }
    });

    for (let ui = 0; ui < utilityBtns.length; ui++) {
        const uBtn = utilityBtns[ui];
        addTrackedListener(uBtn, 'click', () => {
            const view = uBtn.getAttribute('data-utility-view');
            if (view) { switchTab(view, true, false); }
        });
    }

    // Keep local selections (including an explicit close) authoritative across polling.
    // Older heatmap dates need a host round trip before their drawer exists.
    let pendingCalendarReveal = '';
    let calendarOrigin: { selector: string; y: number } | undefined;
    const priceKey = (el: HTMLInputElement) => JSON.stringify([el.getAttribute('data-model'), el.getAttribute('data-field')]);
    const resetDrafts = new Map<string, string>();
    const calSourceSelector = '[data-action="calendarFilterSource"][aria-pressed="true"]';
    function calendarExportFailed(trigger?: HTMLElement): void {
        const error = byId('calExportError') || document.createElement('span');
        error.id = 'calExportError';
        error.setAttribute('role', 'alert');
        (trigger?.isConnected ? trigger : byId('slot-calendar')?.querySelector('.cal-export-actions'))?.after(error);
        error.textContent = pickLocalizedText('Export unavailable. Refresh and try again.', '暂时无法导出，请刷新后重试。');
    }
    function syncCalendarDay(date: string | undefined): boolean {
        if (date === undefined || (date && !/^\d{4}-\d{2}-\d{2}$/.test(date))) { return false; }
        const panel = date ? byId('cal-detail-' + date) : null;
        for (const el of Array.from(document.querySelectorAll<HTMLElement>('.cal-detail-open'))) {
            if (el !== panel) {
                el.classList.remove('cal-detail-open');
                el.style.display = 'none';
            }
        }
        for (const cell of Array.from(document.querySelectorAll('.cal-cell.has-data, .cal-hm-cell.has-data, .cal-trend-day'))) {
            const selected = !!date && cell.getAttribute('data-cal-date') === date;
            cell.classList.toggle('selected', selected);
            cell.setAttribute('aria-pressed', String(selected));
        }
        if (!panel) { return !date; }
        panel.style.display = 'block';
        panel.classList.add('cal-detail-open');
        if (pendingCalendarReveal === date) {
            pendingCalendarReveal = '';
            raf(() => {
                const current = byId('cal-detail-' + date);
                if (activeTab === 'usage' && current?.classList.contains('cal-detail-open')) {
                    current.focus({ preventScroll: true });
                    current.scrollIntoView?.({ block: 'start' });
                }
            });
        }
        return true;
    }
    syncCalendarDay(savedState.calendarSelectedDate);
    for (let ti = 0; ti < tabBtns.length; ti++) {
        const btn = tabBtns[ti];
        addTrackedListener(btn, 'click', () => {
            switchTab(btn.dataset ? btn.dataset.tab : undefined);
        });
    }
    if (tabBarEl) {
        addTrackedListener(tabBarEl, 'keydown', (ev: Event) => {
            const event = ev as KeyboardEvent;
            const rawTarget = event.target as Element | null;
            const targetBtn = rawTarget && typeof rawTarget.closest === 'function' ? rawTarget.closest<HTMLElement>('.tab-btn') : (rawTarget as HTMLElement | null);
            let index = targetBtn ? Array.from(tabBtns).indexOf(targetBtn) : -1;
            if (index < 0) { return; }
            if (event.key === 'ArrowLeft') { index = (index - 1 + tabBtns.length) % tabBtns.length; }
            else if (event.key === 'ArrowRight') { index = (index + 1) % tabBtns.length; }
            else if (event.key === 'Home') { index = 0; }
            else if (event.key === 'End') { index = tabBtns.length - 1; }
            else { return; }
            event.preventDefault();
            tabBtns[index].focus();
        });
    }

    // ─── Account Popover Toggle ───
    let acctPopoverOpen = false;
    function toggleAccountPopover(forceClose?: boolean): void {
        const trigger = byId('acctPopoverTrigger');
        const dropdown = byId('acctPopoverPanel');
        if (!trigger || !dropdown) { return; }
        if (forceClose === true) {
            acctPopoverOpen = false;
        } else {
            acctPopoverOpen = !acctPopoverOpen;
        }
        trigger.classList.toggle('is-open', acctPopoverOpen);
        trigger.setAttribute('aria-expanded', String(acctPopoverOpen));
        if (acctPopoverOpen) {
            dropdown.hidden = false;
            raf(() => {
                dropdown.classList.add('is-visible');
            });
        } else {
            dropdown.classList.remove('is-visible');
            scheduleTimeout(() => {
                if (!acctPopoverOpen) { dropdown.hidden = true; }
            }, 200);
        }
    }
    const acctTriggerBtn = byId('acctPopoverTrigger');
    if (acctTriggerBtn) {
        addTrackedListener(acctTriggerBtn, 'click', (e: Event) => {
            e.stopPropagation();
            toggleAccountPopover();
        });
    }
    addTrackedListener(document, 'click', (e: Event) => {
        if (!acctPopoverOpen) { return; }
        const anchor = document.querySelector('.acct-popover-anchor');
        const ddPanel = byId('acctPopoverPanel');
        const target = e.target as Node | null;
        if (anchor && target && anchor.contains(target)) { return; }
        if (ddPanel && target && ddPanel.contains(target)) { return; }
        toggleAccountPopover(true);
    });
    addTrackedListener(document, 'keydown', (ev: Event) => {
        const e = ev as KeyboardEvent;
        if (e.key === 'Escape' && acctPopoverOpen) {
            toggleAccountPopover(true);
            if (acctTriggerBtn) { acctTriggerBtn.focus(); }
            e.stopPropagation();
        }
    });

    function detailKey(det: HTMLDetailsElement): string {
        const key = det.dataset?.stateKey || det.id;
        if (det.id === 'overview-session-diagnostics' && !key.startsWith(diagnosticsPrefix)) { return ''; }
        return legacyDiagnostic(key) ? '' : key;
    }

    function saveDetails(details: Iterable<HTMLDetailsElement>): void {
        const state = vscode.getState() || {};
        const open = state.detailsOpen ||= {};
        for (const det of details) {
            const key = detailKey(det);
            if (key) { open[key] = det.open; }
        }
        vscode.setState(state);
    }

    // Native toggle does not bubble. Capture it once per client so unmount
    // releases the handler even when a new build reuses the same document.
    const restoredDetails = new WeakSet<HTMLDetailsElement>();
    addTrackedListener(document, 'toggle', event => {
        const det = event.target as HTMLDetailsElement | null;
        if (det && restoredDetails.has(det) && document.body.contains(det)) { saveDetails([det]); }
    }, true);

    function restoreDetailsState(rootState: WebviewSavedState): void {
        const ds = (rootState && rootState.detailsOpen) || {};
        const dd = document.querySelectorAll<HTMLDetailsElement>('details[id]');
        for (let di = 0; di < dd.length; di++) {
            const det = dd[di];
            if (restoredDetails.has(det)) { continue; }
            restoredDetails.add(det);
            const stateKey = detailKey(det);
            if (stateKey && Object.prototype.hasOwnProperty.call(ds, stateKey)) {
                det.open = !!ds[stateKey];
            }
        }
    }

    // Restore model stats error toggle state (default: hidden)
    if (savedState.modelStatsShowErrors) {
        const errToggle = byId('modelStatsErrToggle');
        if (errToggle) { errToggle.classList.remove('is-off'); }
        const cardsGrid = document.querySelector('.act-cards-grid');
        if (cardsGrid) { cardsGrid.classList.add('model-stats-show-errors'); }
    }

    // ─── Model Calls Anomaly Filter & Recent Calls Scope (persist across morphs) ───
    function resolveActiveRecentCallsScope(scopeOverride?: string): 'today' | 'all' {
        if (scopeOverride === 'all' || scopeOverride === 'today') { return scopeOverride; }
        const st = vscode.getState() || {};
        if (st.recentCallsScope === 'all' || st.recentCallsScope === 'today') {
            return st.recentCallsScope as 'today' | 'all';
        }
        const ledger = byId('recentCallsLedger');
        return ledger && ledger.getAttribute('data-rc-scope') === 'all' ? 'all' : 'today';
    }

    function applyGmAnomalyFilter(kind?: string): void {
        const st = vscode.getState() || {};
        const bar = document.querySelector<HTMLElement>('.gm-anomaly-bar, [data-gm-anomaly-bar]');
        const active = (kind !== undefined
            ? kind
            : (typeof st.gmAnomalyFilter === 'string' && st.gmAnomalyFilter
                ? st.gmAnomalyFilter
                : (bar && bar.getAttribute('data-active-anomaly-filter')) || 'all')) || 'all';
        const activeRcScope = resolveActiveRecentCallsScope();
        const cards = document.querySelectorAll<HTMLElement>('.recent-calls-card');
        const scopes: Array<HTMLElement | Document> = cards.length > 0 ? Array.from(cards) : [document];
        for (let si = 0; si < scopes.length; si++) {
            const scope = scopes[si];
            const bars = scope.querySelectorAll<HTMLElement>('.gm-anomaly-bar, [data-gm-anomaly-bar]');
            for (let bi = 0; bi < bars.length; bi++) { bars[bi].setAttribute('data-active-anomaly-filter', active); }
            const pills = scope.querySelectorAll<HTMLElement>('[data-action="gmFilterAnomaly"]');
            for (let pi = 0; pi < pills.length; pi++) {
                const isAct = (pills[pi].getAttribute('data-anomaly-kind') || 'all') === active;
                pills[pi].classList.toggle('is-active', isAct);
                pills[pi].setAttribute('aria-pressed', isAct ? 'true' : 'false');
            }
            const rows = scope.querySelectorAll<HTMLElement>('tr[data-gm-anomalies], tr[data-rc-scope-row]');
            for (let ri = 0; ri < rows.length; ri++) {
                const row = rows[ri];
                let vis = true;
                if (active === 'any') { vis = row.getAttribute('data-has-anomaly') === 'true'; }
                else if (active !== 'all') {
                    const raw = row.getAttribute('data-gm-anomalies') || '';
                    vis = raw ? raw.split(/[\s,]+/).indexOf(active) !== -1 : false;
                }
                if (vis && activeRcScope === 'today' && row.getAttribute('data-rc-scope-row') === 'cross-day') {
                    vis = false;
                }
                row.hidden = !vis;
                if (vis) { row.removeAttribute('hidden'); } else { row.setAttribute('hidden', ''); }
            }
        }
    }

    function applyRecentCallsScope(scopeOverride?: string): void {
        const activeScope = resolveActiveRecentCallsScope(scopeOverride);
        const ledger = byId('recentCallsLedger');
        if (ledger) { ledger.setAttribute('data-rc-scope', activeScope); }
        const todayRadio = byId('rcScopeTodayRadio') as HTMLInputElement | null;
        const allRadio = byId('rcScopeAllRadio') as HTMLInputElement | null;
        if (todayRadio) { todayRadio.checked = activeScope === 'today'; }
        if (allRadio) { allRadio.checked = activeScope === 'all'; }
        const scopeBtns = document.querySelectorAll<HTMLElement>('[data-action="toggleRecentCallsScope"]');
        for (let sb = 0; sb < scopeBtns.length; sb++) {
            const btnVal = scopeBtns[sb].getAttribute('data-rc-scope-value');
            if (btnVal === 'today' || btnVal === 'all') {
                const isMatch = btnVal === activeScope;
                scopeBtns[sb].classList.toggle('is-active', isMatch);
                scopeBtns[sb].setAttribute('aria-pressed', String(isMatch));
            }
        }
        const emptyBanners = document.querySelectorAll<HTMLElement>('.rc-empty-today-banner, [data-rc-empty-today]');
        for (let eb = 0; eb < emptyBanners.length; eb++) {
            const hideEmpty = activeScope === 'all';
            emptyBanners[eb].hidden = hideEmpty;
            if (hideEmpty) { emptyBanners[eb].setAttribute('hidden', ''); }
            else { emptyBanners[eb].removeAttribute('hidden'); }
        }
        applyGmAnomalyFilter();
    }

    const quotaCopy = (key: string) => extraStrings[extraStrings.quotaCopyRegister
        && appearance.settings.copyRegister !== extraStrings.quotaCopyRegister ? key + 'Alt' : key];
    const pinButtons = '[data-action="pinQuotaCapBaseline"], [data-action="unpinQuotaCapBaseline"]';
    function pinLabel(btn: HTMLButtonElement, pinned: boolean): void {
        setBtnLabel(btn, quotaCopy(pinned ? 'unpinBaselineText' : 'pinBaselineText') || (pinned ? 'Unpin' : 'Pin'));
    }

    function applyPinBaselineState(btn: HTMLButtonElement, pinned: boolean): void {
        btn.disabled = false;
        btn.removeAttribute('data-pin-pending');
        btn.setAttribute('data-action', pinned ? 'unpinQuotaCapBaseline' : 'pinQuotaCapBaseline');
        btn.setAttribute('aria-pressed', String(pinned));
        btn.classList.toggle('is-pinned', pinned);
        pinLabel(btn, pinned);
    }

    function applyPinQuotaCapReply(payload: Record<string, unknown> | null): void {
        if (!payload) { return; }
        const pool = typeof payload.pool === 'string' ? payload.pool.trim().toLowerCase() : '';
        const winRaw = typeof payload.window === 'string' ? payload.window.trim().toLowerCase() : '5h';
        const win = winRaw === '7d' || winRaw === 'weekly' ? '7d' : '5h';
        if (!pool || !['5h', '7d', 'weekly'].includes(winRaw)) { return; }
        const ok = payload.ok !== false && payload.committed !== false;
        const action = payload.action === 'unpinQuotaCapBaseline' ? 'unpinQuotaCapBaseline' : 'pinQuotaCapBaseline';
        const desiredPinned = typeof payload.pinned === 'boolean'
            ? payload.pinned
            : (ok ? action === 'pinQuotaCapBaseline' : action === 'unpinQuotaCapBaseline');
        const errMsg = !ok
            ? (String(payload.error || payload.errorMessage || a11yStrings.settingsSaveFailed || 'Failed to update baseline'))
            : (desiredPinned ? (quotaCopy('baselinePinnedText') || strings.savedText) : (quotaCopy('baselineUnpinnedText') || strings.resetText));
        const buttons = document.querySelectorAll<HTMLButtonElement>(pinButtons);
        for (let i = 0; i < buttons.length; i++) {
            const b = buttons[i];
            const bPool = (b.getAttribute('data-pool') || '').trim().toLowerCase();
            const bWin = b.getAttribute('data-window') === '7d' ? '7d' : '5h';
            if (bPool === pool && bWin === win) {
                applyPinBaselineState(b, desiredPinned);
            }
        }
        if (errMsg) {
            announcePolite(errMsg);
        }
    }

    let agyCooldownTimerArmedForUntil = 0;
    let checkingQuota = false;
    let checkSequence = 0;
    function syncQuotaLabels(): void {
        for (const b of document.querySelectorAll<HTMLButtonElement>(pinButtons)) {
            pinLabel(b, b.getAttribute('aria-pressed') === 'true');
        }
        const btn = byId('calibrateAgyUsageBtn') as HTMLButtonElement | null;
        if (!btn) { return; }
        const busy = checkingQuota || btn.getAttribute('aria-busy') === 'true';
        const text = quotaCopy(busy ? 'agyCalibratingText' : 'agyCalibrateBtnText');
        if (text) { setBtnLabel(btn, text); }
        if (checkingQuota) {
            btn.disabled = true;
            btn.setAttribute('aria-busy', 'true');
            btn.classList.add('is-busy');
            const status = byId('agyUsageCalibrateStatus');
            if (status && text) {
                status.textContent = text;
                status.setAttribute('data-agy-cli-status', 'running');
            }
        }
    }

    function armAgyCooldownButtonTimer(explicitCooldownMs?: number): void {
        const btn = byId('calibrateAgyUsageBtn') as HTMLButtonElement | null;
        if (!btn) { return; }
        if (btn.getAttribute('aria-busy') === 'true') { return; }

        let remainingMs = typeof explicitCooldownMs === 'number' && isFinite(explicitCooldownMs)
            ? Math.max(0, Math.round(explicitCooldownMs))
            : -1;
        let targetUntilMs = 0;
        if (remainingMs < 0) {
            const rawUntil = Number(btn.getAttribute('data-agy-cooldown-until') || '') || agyCooldownTimerArmedForUntil;
            const rawCooldown = Number(btn.getAttribute('data-agy-cooldown-ms') || '');
            if (isFinite(rawUntil) && rawUntil > 0) {
                targetUntilMs = Math.round(rawUntil);
                remainingMs = Math.max(0, targetUntilMs - Date.now());
            } else if (isFinite(rawCooldown) && rawCooldown > 0) {
                remainingMs = Math.round(rawCooldown);
                targetUntilMs = Date.now() + remainingMs;
            } else {
                return;
            }
        } else if (remainingMs > 0) {
            targetUntilMs = Date.now() + remainingMs;
            btn.setAttribute('data-agy-cooldown-ms', String(remainingMs));
            btn.setAttribute('data-agy-cooldown-until', String(targetUntilMs));
        }

        if (remainingMs <= 0) {
            btn.disabled = false;
            btn.removeAttribute('data-agy-cooldown-ms');
            btn.removeAttribute('data-agy-cooldown-until');
            agyCooldownTimerArmedForUntil = 0;
            return;
        }
        btn.disabled = true;
        if (targetUntilMs > 0 && Math.abs(targetUntilMs - agyCooldownTimerArmedForUntil) < 50) {
            return;
        }
        agyCooldownTimerArmedForUntil = targetUntilMs;
        scheduleTimeout(() => {
            if (agyCooldownTimerArmedForUntil !== targetUntilMs) { return; }
            agyCooldownTimerArmedForUntil = 0;
            const latestBtn = byId('calibrateAgyUsageBtn') as HTMLButtonElement | null;
            if (latestBtn && latestBtn.getAttribute('aria-busy') !== 'true') {
                const latestUntil = Number(latestBtn.getAttribute('data-agy-cooldown-until') || '') || targetUntilMs;
                if (isFinite(latestUntil) && latestUntil > Date.now() + 50) {
                    armAgyCooldownButtonTimer(latestUntil - Date.now());
                    return;
                }
                latestBtn.disabled = false;
                latestBtn.removeAttribute('data-agy-cooldown-ms');
                latestBtn.removeAttribute('data-agy-cooldown-until');
            }
        }, Math.min(remainingMs + 150, 30000));
    }

    function applyAgyCalibrateReply(payload: Record<string, unknown> | null): void {
        const btn = byId('calibrateAgyUsageBtn') as HTMLButtonElement | null;
        const statusEl = byId('agyUsageCalibrateStatus');
        checkingQuota = false;
        const stCode = typeof payload?.status === 'string' ? payload.status : (payload?.ok ? 'ok' : 'error');
        const cooldownMs = typeof payload?.cooldownRemainingMs === 'number' && isFinite(payload.cooldownRemainingMs)
            ? Math.max(0, Math.round(payload.cooldownRemainingMs))
            : 0;
        if (btn) {
            btn.removeAttribute('aria-busy');
            btn.classList.remove('is-busy');
            setBtnLabel(btn, quotaCopy('agyCalibrateBtnText') || 'Check latest quota');
            armAgyCooldownButtonTimer(cooldownMs);
        }
        const locMsg = pickLocalizedText(payload?.messageEn as string | undefined, payload?.messageZh as string | undefined);
        const ok = stCode === 'ok' && payload?.ok !== false;
        const simple = ok && payload?.accountVerified === true && !payload.error
            && payload.messageEn === 'Calibrated quota snapshot via agy usage.'
            && payload.messageZh === '已通过 agy usage 校准配额快照。';
        let msgText = simple && appearance.settings.copyRegister === 'plain' ? '' : locMsg;
        if (!msgText) {
            if (stCode === 'binary_not_found') { msgText = extraStrings.agyNotFoundText || 'agy CLI not found'; }
            else if (stCode === 'cooldown') { msgText = extraStrings.agyCooldownText || 'Cooldown active'; }
            else if (!ok) { msgText = String(payload?.error || payload?.errorMessage || strings.grFailedText || 'Calibration failed'); }
            else if (payload?.accountVerified === false) { msgText = pickLocalizedText('Account not verified', '账号未核验'); }
            else { msgText = quotaCopy('agyCalibratedText') || strings.savedText || 'Calibrated'; }
        }
        if (statusEl) {
            statusEl.textContent = msgText;
            statusEl.setAttribute('data-agy-cli-status', stCode);
            statusEl.className = 'quota-cli-status' + (ok && payload?.accountVerified === true ? ' is-good' : ' is-warn');
        }
        announcePolite(msgText);
    }

    applyRecentCallsScope();
    armAgyCooldownButtonTimer();

    // ─── Scroll Shadow on TopBar ───
    const topbar = document.querySelector<HTMLElement>('.panel-topbar');
    if (topbar) {
        const syncTopbarHeight = () => {
            const h = topbar.offsetHeight;
            if (h > 0 && document.documentElement && document.documentElement.style && typeof document.documentElement.style.setProperty === 'function') {
                document.documentElement.style.setProperty('--acm-topbar-h', `${h}px`);
            }
        };
        addTrackedListener(window, 'scroll', () => {
            topbar.classList.toggle('scrolled', window.scrollY > 8);
        }, { passive: true });
        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(syncTopbarHeight);
            observer.observe(topbar);
            cleanups.push(() => observer.disconnect());
        } else {
            addTrackedListener(window, 'resize', syncTopbarHeight, { passive: true });
        }
        topbar.classList.toggle('scrolled', window.scrollY > 8);
        syncTopbarHeight();
    }

    // ─── Settings: Polling Interval ───
    const pollingInput = byId('pollingInput') as HTMLInputElement | null;
    const pollingSaveBtn = byId('pollingSaveBtn');
    function savePollingInterval(): void {
        if (!pollingInput) { return; }
        const val = parseInt(pollingInput.value, 10);
        if (val >= 1 && val <= 60) {
            vscode.postMessage({ command: 'setPollingInterval', value: val });
            flashFeedback('pollingFeedback', strings.savedText, 2000);
        }
    }
    if (pollingSaveBtn && pollingInput) {
        addTrackedListener(pollingSaveBtn, 'click', savePollingInterval);
    }
    if (pollingInput) {
        addTrackedListener(pollingInput, 'change', savePollingInterval);
        addTrackedListener(pollingInput, 'keydown', (ev: Event) => {
            const e = ev as KeyboardEvent;
            if (e.key === 'Enter') { e.preventDefault(); savePollingInterval(); }
        });
    }

    // ─── Zoom Control ───
    const bodyZoom = document.body && document.body.dataset && document.body.dataset.zoom
        ? parseInt(document.body.dataset.zoom, 10)
        : 0;
    zoomLevel = bodyZoom || savedState.zoomLevel || 100;
    function applyZoom(level: number, save = true): void {
        zoomLevel = level;
        if (document.body && document.body.style) {
            (document.body.style as unknown as Record<string, string>).zoom = (level / 100).toString();
        }
        const valEl = byId('zoomValue');
        if (valEl) { valEl.textContent = level + '%'; }
        const rangeEl = byId('zoomRange') as HTMLInputElement | null;
        if (rangeEl) { rangeEl.value = String(level); }
        const presets = document.querySelectorAll<HTMLElement>('.zoom-preset');
        for (let zi = 0; zi < presets.length; zi++) {
            const selected = parseInt(presets[zi].dataset.zoom || '', 10) === level;
            presets[zi].classList.toggle('is-active', selected);
            presets[zi].setAttribute('aria-pressed', String(selected));
        }
        if (save) {
            const s = vscode.getState() || {};
            s.zoomLevel = level;
            vscode.setState(s);
            vscode.postMessage({ command: 'setZoomLevel', value: level });
        }
        syncPerViewCompactLanguage();
        raf(() => {
            updateTabSlider();
            if (richTipActiveEl) {
                positionRichTip();
            }
        });
    }
    if (zoomLevel !== 100) { applyZoom(zoomLevel, false); }
    addTrackedListener(document.body, 'input', e => {
        const input = e.target as HTMLInputElement;
        if (input.id === 'zoomRange') { applyZoom(Number(input.value)); }
        if (input.id === 'customFxRateInput' && !input.readOnly) {
            fxDraft = input.value === confirmedRate && !input.validity.badInput ? undefined : { currency, value: input.value };
            fxFailed = false;
            flashFeedback('customFxRateFeedback', '', 0);
            syncCurrencyControls();
        }
    });

    // ─── Settings: Status Bar Toggles ───
    const tooltipDensitySelect = byId('statusTooltipDensity') as HTMLSelectElement | null;
    if (tooltipDensitySelect) {
        addTrackedListener(tooltipDensitySelect, 'change', () => {
            vscode.postMessage({ command: 'setConfig', key: 'statusBar.tooltipDensity', value: tooltipDensitySelect.value });
        });
    }

    const toggleIds = ['toggleContext', 'toggleQuota', 'toggleCountdown', 'toggleAiCredits', 'toggleSpeed', 'toggleCacheHit', 'toggleSessionCost', 'toggleModelInternalId'];
    const toggleKeys = ['statusBar.showContext', 'statusBar.showQuota', 'statusBar.showResetCountdown', 'statusBar.showAiCredits', 'statusBar.showSpeed', 'statusBar.showCacheHit', 'statusBar.showSessionCost', 'showModelInternalId'];
    for (let tgi = 0; tgi < toggleIds.length; tgi++) {
        const idx = tgi;
        const cb = byId(toggleIds[idx]) as HTMLInputElement | null;
        if (cb) {
            addTrackedListener(cb, 'change', () => {
                vscode.postMessage({ command: 'setConfig', key: toggleKeys[idx], value: cb.checked });
            });
        }
    }
    const lockMainSettingsCb = byId('toggleLockMainAgent') as HTMLInputElement | null;
    if (lockMainSettingsCb) {
        addTrackedListener(lockMainSettingsCb, 'change', () => {
            const nextLocked = !!lockMainSettingsCb.checked;
            syncLockMainVisual(nextLocked);
            vscode.postMessage({ command: 'toggleLockMain', locked: nextLocked });
        });
    }

    // ─── Settings: Scrollbar & End-of-Content Toggles ───
    function applyScrollbarHide(hide: boolean): void {
        if (document.body) {
            document.body.setAttribute('data-hide-scrollbar', hide ? 'true' : 'false');
        }
        if (document.documentElement) {
            document.documentElement.setAttribute('data-hide-scrollbar', hide ? 'true' : 'false');
        }
        const dynId = 'ag-scrollbar-override';
        const existingStyle = byId(dynId);
        if (hide) {
            if (!existingStyle && document.head) {
                const s = document.createElement('style');
                s.id = dynId;
                s.textContent = 'html, body, * { scrollbar-width: none !important; } ' +
                    '::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }';
                document.head.appendChild(s);
            }
        } else {
            if (existingStyle) { existingStyle.remove(); }
        }
    }
    if (document.body && document.body.getAttribute('data-hide-scrollbar') === 'true') {
        applyScrollbarHide(true);
    }
    const scrollbarCb = byId('toggleScrollbar') as HTMLInputElement | null;
    if (scrollbarCb) {
        addTrackedListener(scrollbarCb, 'change', () => {
            applyScrollbarHide(!scrollbarCb.checked);
            vscode.postMessage({ command: 'setPanelPref', key: 'panelShowScrollbar', value: scrollbarCb.checked });
        });
    }
    const eocCb = byId('toggleEndOfContent') as HTMLInputElement | null;
    if (eocCb) {
        addTrackedListener(eocCb, 'change', () => {
            if (document.body) {
                document.body.setAttribute('data-hide-eoc', eocCb.checked ? 'false' : 'true');
            }
            vscode.postMessage({ command: 'setPanelPref', key: 'panelShowEndOfContent', value: eocCb.checked });
        });
    }

    // ─── Language Switcher ───
    let confirmedLanguage = document.body?.getAttribute('data-lang-pref') || 'auto';
    function blockLanguageChange(control?: HTMLElement): boolean {
        if (!palette.hasDraft) { return false; }
        flashFeedback('paletteLanguageHint', pickLocalizedText(
            'Apply or cancel your palette changes first.', '请先应用或取消配色修改。'), 5000);
        if (!control) { return true; }
        if (control.tagName === 'SELECT') {
            (control as HTMLSelectElement).value = confirmedLanguage;
            control.scrollIntoView({ block: 'center' });
        }
        focusAfterTipDismiss(control);
        return true;
    }
    const switcher = document.querySelector('.lang-switcher');
    if (switcher) {
        addTrackedListener(switcher, 'click', (e: Event) => {
            const rawTarget = e.target as Node | null;
            const target = rawTarget instanceof Element
                ? rawTarget
                : (rawTarget && rawTarget.parentElement ? rawTarget.parentElement : null);
            const btn = target && typeof target.closest === 'function' ? target.closest<HTMLElement>('.lang-btn') : null;
            if (btn && btn.dataset && btn.dataset.lang && !blockLanguageChange(btn)) {
                vscode.postMessage({ command: 'switchLanguage', lang: btn.dataset.lang });
            }
        });
    }

    // ─── Pause & Refresh Buttons ───
    const pauseBtn = byId('pauseBtn');
    if (pauseBtn) {
        addTrackedListener(pauseBtn, 'click', () => {
            vscode.postMessage({ command: 'togglePause' });
        });
    }

    const refreshBtn = byId('refreshBtn');
    let _refreshSpinTimer: ReturnType<typeof setTimeout> | null = null;
    if (refreshBtn) {
        addTrackedListener(refreshBtn, 'click', () => {
            refreshBtn.classList.remove('spinning');
            void refreshBtn.offsetWidth;
            refreshBtn.classList.add('spinning');
            cancelTrackedTimeout(_refreshSpinTimer);
            _refreshSpinTimer = scheduleTimeout(() => { refreshBtn.classList.remove('spinning'); }, 650);
            vscode.postMessage({ command: 'refresh' });
        });
    }

    // ─── Fail-Closed Privacy Mask State & Cache Purge (Wave 1B SEC-04) ───
    let lastMastheadHtml = (() => {
        const mh = byId('mastheadContextBar');
        return mh ? mh.innerHTML : '';
    })();
    let lastNativeHudHtml = (() => {
        const nh = byId('nativeHudHost');
        return nh ? nh.innerHTML : '';
    })();
    let lastAccountPopoverHtml = (() => {
        const pb = byId('acctPopoverBody');
        return pb ? pb.innerHTML : '';
    })();
    const emptyAccountPopoverHtml = strings.emptyAccountPopoverHtml;
    let lastHandledSnapshotRef: unknown = null;

    const privacyDefault = document.body ? document.body.getAttribute('data-privacy-default') !== 'false' : true;
    function setPrivacyMaskLocalState(masked: boolean): void {
        const boolMasked = !!masked;
        if (document.body) {
            document.body.setAttribute('data-privacy-masked', String(boolMasked));
        }
        const pState = vscode.getState() || {};
        pState.privacyMasked = boolMasked;
        vscode.setState(pState);
        savedState = pState;
    }
    // Authoritative host fail-closed sync at startup
    (() => {
        const bodyAttr = document.body ? document.body.getAttribute('data-privacy-masked') : null;
        if (bodyAttr === 'true' || bodyAttr === 'false') {
            setPrivacyMaskLocalState(bodyAttr === 'true');
        }
    })();

    function isAccountMasked(): boolean {
        const bodyAttr = document.body ? document.body.getAttribute('data-privacy-masked') : null;
        if (bodyAttr === 'true' || bodyAttr === 'false') { return bodyAttr === 'true'; }
        const state = vscode.getState() || {};
        if (state.privacyMasked !== undefined) { return !!state.privacyMasked; }
        return privacyDefault;
    }

    let appOnboardingDismissedLocal = false;
    const attrBool = (el: Element | null, k: string, v: boolean): void => { el?.setAttribute(k, String(v)); };

    function syncAppOnboardingBannerUi(o?: { dismissed?: boolean; cdpState?: string; topBarOn?: boolean; composerOn?: boolean; launcherInstalled?: boolean }): void {
        if (typeof o?.dismissed === 'boolean') { appOnboardingDismissedLocal = o.dismissed; }
        const st = typeof o?.cdpState === 'string' ? o.cdpState : (byId('cdpStatusPill')?.getAttribute('data-cdp-state') || '');
        const on = (o?.topBarOn ?? !!(byId('toggleAppTopBar') as HTMLInputElement | null)?.checked)
            || (o?.composerOn ?? !!(byId('toggleAppComposerRing') as HTMLInputElement | null)?.checked);
        const b = byId('appOnboardingBanner');
        if (b) {
            if (appOnboardingDismissedLocal || (st === 'connected' && on)) { b.hidden = true; }
            else if (o?.dismissed === false) { b.hidden = false; }
            const sb = byId('onboardingSetupCdpBtn');
            if (sb && bridge && bridge.surface === 'standalone') { sb.hidden = true; }
            if (typeof o?.launcherInstalled === 'boolean') {
                attrBool(b, 'data-launcher-installed', o.launcherInstalled);
                setBtnLabel(sb, o.launcherInstalled ? strings.cdpLauncherRecreateBtnText : strings.cdpLauncherCreateBtnText);
            }
        }
        const rb = byId('settingsResetOnboardingBtn');
        if (rb) { rb.hidden = !(appOnboardingDismissedLocal && st !== 'connected'); }
    }
    if (bridge && bridge.surface === 'standalone') {
        const initOnbSetup = byId('onboardingSetupCdpBtn');
        if (initOnbSetup) { initOnbSetup.hidden = true; }
    }

    const isStandaloneBlockedError = (p: Record<string, unknown> | null | undefined, err?: unknown): boolean =>
        p?.status === 403
        || /^(?:STANDALONE_)?FORBIDDEN$|^HTTP_403$/.test(String(p?.errorCode || ''))
        || /403|standalone|forbidden/i.test(String(p?.error || (err instanceof Error ? err.message : err) || ''));

    const grInvalidPathLbl = extraStrings.grInvalidPathText || 'Invalid Path';
    const grTooLargePillLbl = extraStrings.grTooLargePillText || 'Too Large';
    const grSymlinkErrLbl = extraStrings.grSymlinkErrorText || strings.grFailedText;

    const initGrCard = byId('globalRulesCard');
    let globalRulesLoaded = initGrCard?.getAttribute('data-gr-loaded') === 'true';
    let globalRulesExists = initGrCard?.getAttribute('data-gr-exists') === 'true';
    let globalRulesTooLarge = initGrCard?.getAttribute('data-gr-too-large') === 'true';
    let globalRulesErr = byId('globalRulesState')?.getAttribute('data-gr-error') || '';
    let globalRulesMaskedPath = byId('globalRulesPathText')?.getAttribute('data-masked-path') || '~/.gemini/GEMINI.md';
    let globalRulesNeedsReload = false;

    function applyGlobalRulesUiState(o: { path?: string; maskedPath?: string; exists?: boolean; sizeBytes?: number; tooLarge?: boolean; error?: string; loaded?: boolean; content?: string; setEditorValue?: boolean; needsReload?: boolean }): void {
        const prevExists = globalRulesExists;
        const pathChanged = Boolean(o.maskedPath && o.maskedPath !== globalRulesMaskedPath);
        if (o.maskedPath) { globalRulesMaskedPath = o.maskedPath; }
        if (typeof o.exists === 'boolean') { globalRulesExists = o.exists; }
        if (typeof o.tooLarge === 'boolean') { globalRulesTooLarge = o.tooLarge; }
        if (typeof o.loaded === 'boolean') {
            globalRulesLoaded = o.loaded;
        } else if (pathChanged || prevExists !== globalRulesExists) {
            globalRulesLoaded = false;
        }
        if (o.loaded) { globalRulesNeedsReload = false; }
        else if (o.needsReload || pathChanged || (prevExists && !globalRulesExists)) { globalRulesNeedsReload = true; }
        if (o.error !== undefined) { globalRulesErr = o.error || ''; }
        const isSymlinkErr = globalRulesErr === 'SYMLINK_ESCAPE';
        const hasErr = Boolean(globalRulesErr);
        const blocked = globalRulesTooLarge || hasErr;
        const card = byId('globalRulesCard');
        if (card) {
            attrBool(card, 'data-gr-loaded', globalRulesLoaded);
            attrBool(card, 'data-gr-exists', globalRulesExists);
            attrBool(card, 'data-gr-too-large', globalRulesTooLarge);
        }
        const pe = byId('globalRulesPathText');
        if (pe) {
            pe.setAttribute('data-masked-path', globalRulesMaskedPath);
            pe.textContent = isAccountMasked()
                ? globalRulesMaskedPath
                : (o.path?.trim() || pe.textContent || globalRulesMaskedPath);
        }
        const se = byId('globalRulesState');
        if (se) {
            const ready = globalRulesExists && !blocked && !hasErr;
            attrBool(se, 'data-gr-exists', globalRulesExists);
            attrBool(se, 'data-gr-too-large', globalRulesTooLarge);
            if (hasErr) { se.setAttribute('data-gr-error', globalRulesErr); } else { se.removeAttribute('data-gr-error'); }
            se.classList.toggle('is-ready', ready);
            se.classList.toggle('is-missing', !ready);
            const stateLbl = hasErr ? grInvalidPathLbl
                : globalRulesTooLarge ? grTooLargePillLbl
                    : (globalRulesExists ? strings.aboutReadyText : strings.grMissingText);
            setBtnLabel(se, stateLbl);
        }
        const sz = byId('globalRulesSizeVal');
        if (sz && typeof o.sizeBytes === 'number' && isFinite(o.sizeBytes)) {
            const n = Math.max(0, o.sizeBytes);
            sz.textContent = n < 1024 ? (Math.round(n) + ' B') : ((n / 1024).toFixed(1).replace(/\.0$/, '') + ' KB');
        }
        const ed = byId('globalRulesEditor') as HTMLTextAreaElement | null;
        if (ed) {
            if (o.setEditorValue) { ed.value = o.content || ''; }
            ed.disabled = blocked;
            ed.readOnly = (globalRulesNeedsReload || (!globalRulesLoaded && globalRulesExists)) && !blocked;
            ed.placeholder = isSymlinkErr ? grSymlinkErrLbl
                : globalRulesTooLarge ? strings.grTooLargeText
                    : (ed.readOnly ? strings.grUnloadedPlaceholderText : strings.grEditablePlaceholderText);
        }
        const rb = byId('globalRulesReloadBtn') as HTMLButtonElement | null;
        if (rb) {
            const needsLoad = (globalRulesNeedsReload || (globalRulesExists && !globalRulesLoaded)) && !blocked;
            rb.classList.toggle('stg-btn-primary', needsLoad);
            setBtnLabel(rb, needsLoad ? strings.grLoadEditBtnText : strings.grReloadBtnText);
        }
        const sb = byId('globalRulesSaveBtn') as HTMLButtonElement | null;
        if (sb) {
            const canSave = !blocked && !globalRulesNeedsReload && (!globalRulesExists || globalRulesLoaded);
            sb.disabled = !canSave;
            attrBool(sb, 'aria-disabled', !canSave);
            sb.classList.toggle('stg-btn-primary', canSave);
            if (!canSave) { sb.setAttribute('data-gr-save-locked', 'true'); } else { sb.removeAttribute('data-gr-save-locked'); }
        }
    }

    function setGlobalRulesBusy(busy: boolean): void {
        for (const id of ['globalRulesReloadBtn', 'globalRulesOpenBtn', 'globalRulesRevealBtn']) {
            const b = byId(id) as HTMLButtonElement | null;
            if (b) { b.disabled = busy; }
        }
        const sb = byId('globalRulesSaveBtn') as HTMLButtonElement | null;
        if (sb) { if (busy) { sb.disabled = true; } else { applyGlobalRulesUiState({}); } }
    }

    function handleGlobalRulesReply(kind: 'read' | 'save' | 'action', p: Record<string, unknown> | null, fallbackAct?: string): void {
        setGlobalRulesBusy(false);
        const validationError = p && ['SYMLINK_ESCAPE', 'NOT_FILE', 'READ_FAILED'].includes(String(p.errorCode));
        if (!p || (!validationError && isStandaloneBlockedError(p))) {
            flashFeedback('globalRulesFeedback', p ? strings.grStandaloneBlockedText : strings.grFailedText, 4500);
            return;
        }
        const path = typeof p.path === 'string' ? p.path : undefined;
        const maskedPath = typeof p.maskedPath === 'string' ? p.maskedPath : undefined;
        const sizeBytes = typeof p.sizeBytes === 'number' ? p.sizeBytes : undefined;
        const isSymlink = p.errorCode === 'SYMLINK_ESCAPE' || p.error === 'SYMLINK_ESCAPE';
        if (kind === 'read') {
            const ok = !p.tooLarge && !isSymlink && p.ok !== false && !p.error;
            applyGlobalRulesUiState({
                path, maskedPath, sizeBytes,
                exists: typeof p.exists === 'boolean' ? p.exists : globalRulesExists,
                tooLarge: !!p.tooLarge,
                error: ok ? '' : (isSymlink ? 'SYMLINK_ESCAPE' : String(p.errorCode || p.error || (p.tooLarge ? '' : 'READ_FAILED'))),
                loaded: ok,
                setEditorValue: ok || !!p.tooLarge || isSymlink,
                content: ok && typeof p.content === 'string' ? p.content : '',
            });
            const readMsg = isSymlink ? grSymlinkErrLbl : (p.tooLarge ? strings.grTooLargeText : (ok ? strings.grLoadedText : String(p.error || strings.grFailedText)));
            flashFeedback('globalRulesFeedback', readMsg, ok ? 2500 : 4500);
        } else if (kind === 'save') {
            const isAlreadyExists = p.errorCode === 'ALREADY_EXISTS';
            const isTargetChanged = p.errorCode === 'TARGET_CHANGED';
            const saveFailed = p.ok === false || isSymlink || Boolean(p.tooLarge);
            const msg = saveFailed ? (isSymlink ? grSymlinkErrLbl : (p.tooLarge ? strings.grTooLargeText : String(p.error || strings.grFailedText))) : strings.savedText;
            if (!saveFailed) {
                applyGlobalRulesUiState({ path, maskedPath, exists: typeof p.exists === 'boolean' ? p.exists : true, sizeBytes, tooLarge: false, error: '', loaded: true });
            } else if (isAlreadyExists || isTargetChanged) {
                applyGlobalRulesUiState({ path, maskedPath, exists: isAlreadyExists ? true : typeof p.exists === 'boolean' ? p.exists : undefined, sizeBytes, tooLarge: !!p.tooLarge, error: '', loaded: false, needsReload: true });
            } else if (isSymlink || p.tooLarge) {
                applyGlobalRulesUiState({ path, maskedPath, sizeBytes, tooLarge: !!p.tooLarge, error: isSymlink ? 'SYMLINK_ESCAPE' : '', loaded: false });
            }
            flashFeedback('globalRulesFeedback', msg, saveFailed ? 4500 : 2800);
            announcePolite(saveFailed ? msg : (a11yStrings.settingsSaved || msg));
        } else {
            const rev = (typeof p.action === 'string' ? p.action : fallbackAct) === 'reveal';
            const actionOk = p.ok === true || (p.ok !== false && !p.error && !p.errorCode && p.opened !== false && p.revealed !== false);
            if (typeof p.exists === 'boolean' || typeof p.sizeBytes === 'number' || typeof p.tooLarge === 'boolean' || path || isSymlink) {
                applyGlobalRulesUiState({
                    path, maskedPath, sizeBytes,
                    exists: typeof p.exists === 'boolean' ? p.exists : undefined,
                    tooLarge: typeof p.tooLarge === 'boolean' ? p.tooLarge : undefined,
                    error: isSymlink ? 'SYMLINK_ESCAPE' : (actionOk ? '' : (typeof p.errorCode === 'string' ? p.errorCode : undefined)),
                    needsReload: p.errorCode === 'TARGET_CHANGED',
                    setEditorValue: false,
                });
            }
            const errText = isSymlink ? grSymlinkErrLbl : String(p.error || (rev ? strings.revealFailedText : strings.openFailedText));
            flashFeedback('globalRulesFeedback', actionOk ? (rev ? strings.revealedText : strings.openedText) : errText, 3500);
        }
    }

    let handoffPreviewSeq = 0;
    let handoffPreviewPendingSeq = 0;
    let handoffPreviewPendingSubject = '';

    function applyHandoffV2Result(p: Record<string, unknown> | null, trig?: Element | null, focusTa?: boolean, expectedSeq?: number, requestedSubject?: string): void {
        if (expectedSeq !== undefined && expectedSeq !== handoffPreviewSeq) { return; }
        if (expectedSeq !== undefined && expectedSeq === handoffPreviewPendingSeq) { handoffPreviewPendingSeq = 0; }
        const box = byId('handoffV2PreviewBox');
        const ta = byId('handoffV2PreviewText') as HTMLTextAreaElement | null;
        if (!box || !ta) { return; }
        const curSubject = box.getAttribute('data-subject-cascade-id') || '';
        const respSubject = typeof p?.subjectCascadeId === 'string' ? p.subjectCascadeId : '';
        if (curSubject && ((requestedSubject && curSubject !== requestedSubject) || (respSubject && curSubject !== respSubject))) {
            return;
        }
        const cb = box.querySelector<HTMLButtonElement>('[data-action="copyHandoffPreviewText"]');
        const stale = !!(p && (p.revisionMismatch === true || p.status === 409));
        if (respSubject) { box.setAttribute('data-subject-cascade-id', respSubject); }
        if (typeof p?.dataRevision === 'number') {
            const rev = String(p.dataRevision);
            box.setAttribute('data-data-revision', rev);
            (trig || byId('previewHandoffV2Btn'))?.setAttribute('data-data-revision', rev);
        }
        const md = (typeof p?.markdown === 'string' && p.markdown) || (typeof p?.text === 'string' && p.text) || '';
        const failed = stale || !p || p.ok === false || !md;
        ta.value = stale ? strings.handoffStaleRevisionText : (failed ? String(p?.error || a11yStrings.handoffFailed || 'Failed') : md);
        if (cb) {
            cb.disabled = failed;
            if (stale) { cb.setAttribute('data-handoff-stale', 'true'); } else { cb.removeAttribute('data-handoff-stale'); }
        }
        box.hidden = false;
        if (focusTa) { ta.focus?.({ preventScroll: true }); }
    }

    let privacyOpSeq = 0;
    let privacyRemaskState: '' | 'pending' | 'error' = '';

    function renderPrivacyRemaskPlaceholder(isError: boolean): void {
        privacyRemaskState = isError ? 'error' : 'pending';
        const hosts = new Set<HTMLElement>();
        const ov = byId('tab-overview');
        if (ov) { hosts.add(ov); }
        const ab = byId('tab-about');
        if (ab) { hosts.add(ab); }
        for (const s of Array.from(document.querySelectorAll<HTMLElement>('[data-tab-slot]'))) {
            if (!s.querySelector('[data-tab-slot]')) { hosts.add(s); }
        }
        hosts.forEach((host) => {
            host.textContent = '';
            const box = document.createElement('div');
            box.className = 'privacy-remask-placeholder';
            box.setAttribute('data-privacy-remask-state', isError ? 'error' : 'pending');
            box.setAttribute('role', isError ? 'alert' : 'status');
            const sp = document.createElement('span');
            sp.textContent = isError ? strings.privacyRemaskFailedText : strings.privacyRemaskingText;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'action-btn' + (isError ? ' stg-btn-primary' : '');
            btn.setAttribute('data-action', 'retryPrivacyRemask');
            btn.textContent = strings.privacyRetryBtnText;
            box.appendChild(sp);
            box.appendChild(btn);
            host.appendChild(box);
        });
    }

    function sendPrivacyMaskUpdate(masked: boolean, displayPolicy?: DisplayPolicy): void {
        const seq = ++privacyOpSeq;
        if (!masked) { privacyRemaskState = ''; }
        const failed = () => {
            if (!masked || seq !== privacyOpSeq || !isAccountMasked()) { return; }
            if (displayPolicy) { displayPrivacy.fail(); }
            renderPrivacyRemaskPlaceholder(true);
        };
        sendBridgeOrPost(
            displayPolicy ? { command: 'setPrivacyMask', masked: true, displayPolicy }
                : { command: 'setPrivacyMask', masked, privacyMasked: masked },
            result => { if (!result || result.ok === false) { failed(); } }, failed,
        );
    }

    function acceptPrivacyUpdate(update: DisplayPrivacyUpdate): boolean {
        const masked = typeof update.masked === 'boolean' ? update.masked : update.privacyMasked;
        if (privacyRemaskState && masked === false) { return false; }
        const wasLocal = displayPrivacy.policy === 'local';
        const revoked = update.displayLocalAvailable === false
            && (wasLocal || document.body?.getAttribute('data-display-local-available') === 'true');
        if (revoked) { reviewRequestScope = true; }
        if (revoked && update.displayPolicy === 'local') {
            // Authorization was withdrawn. Never apply a contradictory local-name frame.
            displayPrivacy.accept({ displayLocalAvailable: false, displayPolicy: 'strict', masked: true });
            setPrivacyMaskLocalState(true);
            purgeRevealedPrivacyData();
            applyPrivacyMask();
            return false;
        }
        if (!displayPrivacy.accept(update)) { return false; }
        const wasMasked = isAccountMasked();
        if (typeof masked === 'boolean') { setPrivacyMaskLocalState(masked); }
        if (revoked || (wasLocal && update.displayPolicy !== 'local') || (masked === true && !wasMasked)) {
            purgeRevealedPrivacyData();
        }
        applyPrivacyMask();
        return true;
    }

    function purgeRevealedPrivacyData(): void {
        privacyOpSeq++;
        reviewRequestScope ||= !!requestsTabCtrl?.hasScope() || !!(contextOrigin || sessionOrigin || locatedFrom);
        clearVisits();
        if (metricBridge) { metricPending.clear(); }
        for (const edit of metricPending.values()) { edit.tab = ''; edit.next = undefined; }
        lastPoliteAnnouncement = '';
        resetDrafts.clear();
        calendarOrigin = undefined;
        pendingCalendarReveal = '';
        checkingQuota = false;
        sessionsCtrl?.purge();
        lastHandledSnapshotRef = null;
        currentRequestIsland = null;
        const state = vscode.getState() || {};
        clearDisplayFilters(state, document);
        vscode.setState(state);
        savedState = state;
        composingTarget = null;
        pendingSessions = undefined;
        handoffPreviewSeq++;
        handoffPreviewPendingSeq = 0;
        handoffPreviewPendingSubject = '';
        pendingCtxtextResolvers.forEach((resolve) => {
            try { resolve(null); } catch { /* ignore */ }
        });
        pendingCtxtextResolvers.clear();
        // Keep slot and settings containers intact so the confirmed snapshot can repopulate them.
        try { persistentDrawer?.close({ restoreFocus: false }); persistentDrawer?.purgeForPrivacyMask(); } catch { /* ignore */ }
        try { singlePopoverMgr?.closeAll({ restoreFocus: false }); } catch { /* ignore */ }
        try {
            requestsTabCtrl?.updateRows([], { privacyMasked: true, historyState: 'checking' });
            requestsTabCtrl?.resetAllFilters();
        } catch { /* ignore */ }
        for (const key in lastTabHtmls) {
            if (Object.prototype.hasOwnProperty.call(lastTabHtmls, key)) { delete lastTabHtmls[key]; }
        }
        lastMastheadHtml = '';
        lastNativeHudHtml = '';
        lastAccountPopoverHtml = '';
        if (bridge && typeof bridge.clearClientCaches === 'function') { try { bridge.clearClientCaches(); } catch { /* ignore */ } }
        try { hideRichTip(true); } catch { /* ignore */ }
        for (const mn of Array.from(document.querySelectorAll('[data-masked]'))) {
            mn.textContent = mn.getAttribute('data-masked') || '\u2022\u2022\u2022';
            mn.removeAttribute('data-real');
        }
        for (const sn of Array.from(document.querySelectorAll('[data-privacy-sensitive], .acct-email, .profile-email, .acct-name, .profile-name, .acct-popover-email, .acct-popover-name, .chat-workspace-path'))) {
            sn.textContent = sn.getAttribute('data-masked') || '\u2022\u2022\u2022';
            sn.removeAttribute('data-real');
            sn.removeAttribute('data-email');
        }
        for (const en of Array.from(document.querySelectorAll('[data-email]'))) { en.removeAttribute('data-email'); }
        // Scrub session picker <option> labels & clear cached requests JSON island immediately (ISS-024)
        const sessionOptions = document.querySelectorAll<HTMLOptionElement>('#conversationSwitcher option, #globalSessionPicker option');
        for (let soi = 0; soi < sessionOptions.length; soi++) {
            const opt = sessionOptions[soi];
            if (opt.value) {
                opt.textContent = `[Masked] #${soi}`;
            }
        }
        const reqIsland = byId('acmRequestsRowsJson') as HTMLTemplateElement | null;
        if (reqIsland) {
            reqIsland.textContent = '';
            if (reqIsland.content) { reqIsland.content.textContent = ''; }
        }
        const hudDrawerEl = byId('nativeHudDrawer');
        if (hudDrawerEl) { hudDrawerEl.innerHTML = ''; }
        const rawJsonEl = byId('rawJsonContent');
        if (rawJsonEl) { rawJsonEl.textContent = ''; }
        applyGlobalRulesUiState({
            path: globalRulesMaskedPath,
            loaded: !globalRulesExists && !globalRulesTooLarge && !globalRulesErr && !globalRulesNeedsReload,
            setEditorValue: true,
            content: '',
        });
        const slots = document.querySelectorAll(
            '#tab-overview, #tab-about, #mastheadContextBar, #nativeHudHost, '
            + '#acmPersistentDrawerTitle, #acmPersistentDrawerSubtitle, #acmPersistentDrawerBody, '
            + '#acmRichTipBody, #acmRichTipMeta, #acmRichTipTitle, #acmLiveRegion, '
            + '.storage-path-text:not(#globalRulesPathText), #cdpLauncherNote, #cdpDiagnosticHint, #tab-settings [role="status"].threshold-feedback',
        );
        for (const el of Array.from(slots)) { el.innerHTML = ''; }
        for (const el of Array.from(document.querySelectorAll('[data-tab-slot]'))) {
            if (!el.querySelector('[data-tab-slot]')) { el.innerHTML = ''; }
        }
        contextTabCtrl?.dispose();
        contextTabCtrl = null;
        requestsTabCtrl?.dispose();
        requestsTabCtrl = null;
        currentRequestIsland = null;
        lastRequestIslandState = null;
        const launcher = byId('cdpLauncherStatus');
        if (launcher) { launcher.removeAttribute('data-launcher-path'); launcher.innerHTML = ''; }
        byId('cdpStatusPill')?.removeAttribute('data-tip-body');
        const popBody = byId('acctPopoverBody');
        if (popBody && typeof emptyAccountPopoverHtml === 'string') { popBody.innerHTML = emptyAccountPopoverHtml; }
        document.querySelector('.acct-popover-dot')?.remove();
        renderPrivacyRemaskPlaceholder(false);
    }

    function applyPrivacyMask(): void {
        const masked = isAccountMasked();
        if (document.body) {
            document.body.setAttribute('data-privacy-masked', String(masked));
        }
        if (masked) {
            const nodes = document.querySelectorAll('[data-masked]');
            for (let i = 0; i < nodes.length; i++) {
                const node = nodes[i];
                node.textContent = node.getAttribute('data-masked') || '\u2022\u2022\u2022';
                if (typeof node.removeAttribute === 'function') { node.removeAttribute('data-real'); }
            }
        }
        const button = byId('privacyToggle');
        if (button) {
            button.classList.toggle('active', masked);
            button.setAttribute('aria-pressed', String(masked));
        }
    }
    applyPrivacyMask();
    applyContextVizMode(getContextVizMode());
    applyNativeHudExpanded(getNativeHudExpanded());

    // ─── Listen for setPaused & control messages from verified host/bridge ───
    addTrackedListener(window, 'message', (ev: Event) => {
        const event = ev as MessageEvent;
        const msg = extractTrustedHostMessage(event);
        if (!msg) { return; }
        if ((msg.type ?? msg.command) === 'paletteResult') {
            palette.receive(msg);
            return;
        }
        if (ideHostNonce && msg.command === 'checkLanguageChange') {
            const { requestId } = msg;
            if (requestId && Date.now() > Number(msg.until)) { return; }
            const allowed = !!requestId && !blockLanguageChange();
            // Hold off new edits during the host commit. An empty check releases the editor.
            const editor = byId('paletteEditor');
            if (editor) { editor.inert = allowed; }
            if (requestId) { vscode.postMessage({ command: 'languageChangeChecked', requestId, allowed }); }
            return;
        }
        if (msg.command === 'privacyMaskState' || msg.command === 'privacyMaskUpdated') {
            acceptPrivacyUpdate(msg);
            return;
        }
        if (msg.command === 'setPaused' && pauseBtn) {
            const paused = !!msg.paused;
            pauseBtn.classList.toggle('paused', paused);
            const pauseLabel = pauseBtn.getAttribute(paused ? 'data-label-resume' : 'data-label-pause') || '';
            const pauseTipBody = pauseBtn.getAttribute(paused ? 'data-tip-body-resume' : 'data-tip-body-pause') || pauseLabel;
            pauseBtn.setAttribute('data-tip-title', pauseLabel);
            pauseBtn.setAttribute('data-tip-body', pauseTipBody);
            pauseBtn.removeAttribute('data-tooltip');
            pauseBtn.setAttribute('aria-label', pauseLabel);
            pauseBtn.setAttribute('aria-pressed', String(paused));
            reanchorRichTipPopover();
            const pauseIcon = pauseBtn.querySelector('svg');
            if (pauseIcon) {
                pauseIcon.innerHTML = paused
                    ? '<path fill="currentColor" d="M11.596 8.697l-6.363 3.692c-.54.313-1.233-.066-1.233-.697V4.308c0-.63.692-1.01 1.233-.696l6.363 3.692a.802.802 0 0 1 0 1.393"/>'
                    : '<path fill="currentColor" d="M5.5 3.5A1.5 1.5 0 0 1 7 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5m5 0A1.5 1.5 0 0 1 12 5v6a1.5 1.5 0 0 1-3 0V5a1.5 1.5 0 0 1 1.5-1.5"/>';
            }
            const updateTime = document.querySelector('.update-time');
            if (updateTime) {
                let pauseIndicator = updateTime.querySelector('.paused-indicator');
                if (paused && !pauseIndicator) {
                    pauseIndicator = document.createElement('span');
                    pauseIndicator.className = 'paused-indicator';
                    pauseIndicator.textContent = pauseBtn.getAttribute('data-label-paused') || '';
                    updateTime.insertBefore(pauseIndicator, updateTime.firstChild);
                } else if (!paused && pauseIndicator) {
                    pauseIndicator.remove();
                }
            }
            announcePolite(paused ? a11yStrings.panelFrozen : a11yStrings.panelResumed);
        }
        if (msg.command === 'panelPrefUpdated' && msg.key === 'panelShowTabScrollHint') {
            setTabHintState(!!msg.value);
        }
        if (msg.command === 'panelPrefUpdated' && msg.key === 'panelShowScrollbar') {
            applyScrollbarHide(!msg.value);
        }
        if (msg.command === 'panelPrefUpdated' && msg.key === 'panelShowEndOfContent' && document.body) {
            document.body.setAttribute('data-hide-eoc', msg.value ? 'false' : 'true');
        }
        if (msg.command === 'configSaved' || msg.command === 'configSaveFailed' || msg.command === 'settingsSaved') {
            const failed = msg.command === 'configSaveFailed' || msg.ok === false;
            if (msg.key === 'displayCurrency' || msg.key === 'customFxRate') {
                if (!metricBridge) { finishCurrency(msg.key, !failed); }
                return;
            }
            if (typeof msg.key === 'string' && metricKeys.includes(msg.key)) {
                const edit = metricPending.get(msg.key);
                if (!metricBridge && edit && (msg.value === undefined || msg.value === edit.value)) {
                    finishMetric(msg.key, edit, !failed);
                }
                if (metricBridge || edit || failed) { return; }
            }
            appearance.saved(msg.key, !failed);
            if (msg.key === 'showPanelHoverTooltips') {
                const value = msg.value ?? msg.showPanelHoverTooltips;
                applyHoverTipsPreference(failed ? savedHoverTips
                    : typeof value === 'boolean' ? value : areHoverTipsEnabled());
            } else if (!failed && typeof msg.showPanelHoverTooltips === 'boolean') {
                applyHoverTipsPreference(msg.showPanelHoverTooltips);
            }
            const fbGroups = 'polling:pollingInterval|quotaNotify:quotaNotificationThreshold|statePath:statePath|panelHint:panelShowTabScrollHint|appOverlays:appComposerRingEnabled,appTopBarEnabled,cdpOverlayFontSize,cdpOverlayHighContrast|languagePreference:languagePreference,showNativeHudBar,appShowNativeHudBar,ideShowNativeHudBar,nativeHudAutoHideOnOverview,showPanelHoverTooltips,themeMode,autoThemePair,a11yPatternOverlay,copyRegister|telemetryMetrics:showQuotaValue,contextPctBasis,speedMetricMode,quotaWindowMode,quotaDirectionMode|updates:autoCheckUpdates|orchPricingMode:orchestratorPricingMode|subscription:subscriptionPlan,subscriptionMonthlyFee,subscriptionCurrency|calendarRetention:calendarRetentionDays|activityMaxRecentSteps:activityMaxRecentSteps|activityMaxArchives:activityMaxArchives';
            let fbId: string | undefined;
            if (typeof msg.key === 'string') {
                if (msg.key.startsWith('statusBar.') || toggleKeys.includes(msg.key)) { fbId = 'languagePreferenceFeedback'; }
                for (const g of fbGroups.split('|')) {
                    const [pfx, keys] = g.split(':');
                    if (keys.split(',').indexOf(msg.key) >= 0) { fbId = pfx + 'Feedback'; break; }
                }
            }
            if (msg.key === 'accountBillingDay') {
                flashProfileBillingFeedback(failed ? strings.invalidBillingDayText : '\u2713', failed);
            }
            if (failed && msg.key === 'customPricing') {
                resetDrafts.clear();
                byId('pricingFeedback')?.setAttribute('role', 'alert');
                fbId = 'pricingFeedback';
            }
            if (fbId) {
                flashFeedback(fbId, failed ? (String(msg.error || '') || a11yStrings.settingsSaveFailed || 'Error') : '\u2713', 2400);
            }
            announcePolite(failed ? (a11yStrings.settingsSaveFailed || 'Failed to save settings') : (a11yStrings.settingsSaved || 'Settings saved'));
        }
        if (msg.command === 'handoffV2PreviewResult') {
            if (handoffPreviewPendingSeq > 0 && handoffPreviewPendingSeq === handoffPreviewSeq) {
                const seq = handoffPreviewPendingSeq;
                const subj = handoffPreviewPendingSubject;
                handoffPreviewPendingSeq = 0;
                applyHandoffV2Result(msg, null, true, seq, subj);
            }
        }
        if (msg.command === 'appOnboardingDismissed') {
            syncAppOnboardingBannerUi({ dismissed: typeof msg.appOnboardingDismissed === 'boolean' ? msg.appOnboardingDismissed : Boolean(msg.dismissed) });
        }
        if (msg.command === 'globalRulesFileContent') { handleGlobalRulesReply('read', msg); }
        if (msg.command === 'globalRulesSaveResult') { handleGlobalRulesReply('save', msg); }
        if (msg.command === 'globalRulesActionResult') { handleGlobalRulesReply('action', msg); }
        if (msg.command === 'settingsBackupExportResult' || msg.command === 'redactedDiagnosticsResult') {
            if (typeof msg.content === 'string') {
                triggerClientDownload(
                    typeof msg.filename === 'string' ? msg.filename : (msg.command === 'redactedDiagnosticsResult' ? 'antigravity-diagnostics-redacted.json' : 'antigravity-settings-backup.json'),
                    msg.content,
                    typeof msg.mimeType === 'string' ? msg.mimeType : 'application/json;charset=utf-8',
                );
            }
            const fbMsg = msg.ok === false ? (String(msg.error || '') || a11yStrings.settingsSaveFailed || 'Error') : strings.exportedText;
            flashFeedback('settingsBackupFeedback', fbMsg, 3000);
            announcePolite(fbMsg);
        }
        if (msg.command === 'settingsBackupImportResult') {
            const ok = msg.ok !== false;
            const text = ok ? (a11yStrings.backupImported || strings.savedText) : (String(msg.error || '') || a11yStrings.backupImportFailed || 'Error');
            flashFeedback('settingsBackupFeedback', text, 3500);
            announcePolite(text);
        }
        if (msg.command === 'updateCheckResult') {
            const label = syncUpdateStatusUi((msg.updateStatus || msg) as UpdateStatusLike);
            flashFeedback('updatesFeedback', String(msg.error || label || strings.checkFailedText), 3500);
        }
        if (msg.command === 'cdpStatusResult') {
            const cdpRecheckEl = byId('cdpRecheckBtn') as HTMLButtonElement | null;
            if (cdpRecheckEl) { cdpRecheckEl.disabled = false; }
            const nextCdpRes = (msg.cdpStatus || msg) as CdpStatusLike;
            syncCdpStatusUi(nextCdpRes);
            const cdpResText = nextCdpRes.state === 'connected' ? strings.cdpConnectedText
                : (nextCdpRes.state === 'error' ? strings.cdpErrorText
                    : (nextCdpRes.state === 'disabled' ? strings.cdpDisabledText : strings.cdpInactiveText));
            flashFeedback('appOverlaysFeedback', cdpResText, 3200);
        }
        if (msg.command === 'cdpLauncherResult') {
            applyCdpLauncherReply(msg, typeof msg.action === 'string' ? msg.action : null, 'onboardingFeedback');
        }
        if (msg.command === 'pluginUpdateResult') {
            const applyMsg = msg.ok
                ? (String(msg.message || '') || strings.upgradeDoneText)
                : (String(msg.error || msg.message || '') || strings.checkFailedText);
            flashFeedback('updatesFeedback', applyMsg, 4500);
        }
        if (msg.command === 'syncSettingsControls') {
            appearance.sync(msg);
            palette.sync(msg.paletteView);
            syncCurrencyControls(msg);
            syncMetricControls(msg);
            for (const p of 'toggleContext:showContext,toggleQuota:showQuota,toggleCountdown:showResetCountdown,toggleAiCredits:showAiCredits,toggleSpeed:showSpeed,toggleCacheHit:showCacheHit,toggleSessionCost:showSessionCost,toggleModelInternalId:showModelInternalId,toggleAppComposerRing:appComposerRingEnabled,toggleAppTopBar:appTopBarEnabled,toggleNativeHudBar:showNativeHudBar,toggleAppNativeHudBar:appShowNativeHudBar,toggleIdeNativeHudBar:ideShowNativeHudBar,toggleNativeHudAutoHide:nativeHudAutoHideOnOverview,toggleCdpHighContrast:cdpOverlayHighContrast,toggleCdpOverlayHighContrast:cdpOverlayHighContrast,toggleAutoCheckUpdates:autoCheckUpdates,toggleShowQuotaValue:showQuotaValue'.split(',')) {
                const [id, k] = p.split(':');
                if (typeof msg[k] === 'boolean') { const cbEl = byId(id) as HTMLInputElement | null; if (cbEl) { cbEl.checked = msg[k] as boolean; } }
            }
            if (typeof msg.nativeHudAutoHideOnOverview === 'boolean' && document.body) {
                document.body.setAttribute('data-hud-auto-hide-overview', String(msg.nativeHudAutoHideOnOverview));
                syncNativeHudVisibility();
            }
            if (typeof msg.showPanelHoverTooltips === 'boolean') {
                applyHoverTipsPreference(msg.showPanelHoverTooltips);
            }
            const curSurface = document.body ? document.body.getAttribute('data-acm-surface') : '';
            const splitHudBool = curSurface === 'app-sidecar' ? msg.appShowNativeHudBar : msg.ideShowNativeHudBar;
            if (typeof splitHudBool === 'boolean') {
                const hh = byId('nativeHudHost');
                if (hh) { hh.setAttribute('data-hud-enabled', String(splitHudBool)); }
                const cb = byId('toggleNativeHudBar') as HTMLInputElement | null;
                if (cb) { cb.checked = splitHudBool; }
                syncNativeHudVisibility();
            }
            for (const p of 'languagePreferenceSelect:languagePreference,cdpOverlayFontSizeSelect:cdpOverlayFontSize,statusTooltipDensity:tooltipDensity,subscriptionCurrencySelect:subscriptionCurrency,subscriptionPlanSelect:subscriptionPlan'.split(',')) {
                const [id, k] = p.split(':');
                if (typeof msg[k] === 'string') { const sEl = byId(id) as HTMLSelectElement | null; if (sEl) { sEl.value = msg[k] as string; } }
            }
            if (typeof msg.lockToMainAgent === 'boolean') { syncLockMainVisual(msg.lockToMainAgent); }
            if (typeof msg.languagePreference === 'string') { confirmedLanguage = msg.languagePreference; }
            if (typeof msg.orchestratorPricingMode === 'string') { syncOrchestratorPricingModeVisual(msg.orchestratorPricingMode); }
            if (typeof msg.subscriptionPlan === 'string') { syncSubscriptionFeePlaceholder(msg.subscriptionPlan); }
            if (typeof msg.pollingInterval === 'number') { const el = byId('pollingInput') as HTMLInputElement | null; if (el) { el.value = String(msg.pollingInterval); } }
            if (typeof msg.quotaNotificationThreshold === 'number') { const el = byId('quotaNotifyInput') as HTMLInputElement | null; if (el) { el.value = String(msg.quotaNotificationThreshold); } }
            if (Object.prototype.hasOwnProperty.call(msg, 'subscriptionMonthlyFee')) { const el = byId('subscriptionFeeInput') as HTMLInputElement | null; if (el) { el.value = (typeof msg.subscriptionMonthlyFee === 'number' && isFinite(msg.subscriptionMonthlyFee)) ? String(msg.subscriptionMonthlyFee) : ''; } }
            for (const p of 'calendarRetentionInput:calendarRetentionDays,activityMaxRecentStepsInput:activityMaxRecentSteps,activityMaxArchivesInput:activityMaxArchives'.split(',')) {
                const [id, k] = p.split(':');
                if (typeof msg[k] === 'number') { const nEl = byId(id) as HTMLInputElement | null; if (nEl) { nEl.value = String(msg[k]); } }
            }
            if (msg.cdpStatus && typeof msg.cdpStatus === 'object') {
                syncCdpStatusUi(
                    msg.cdpStatus as CdpStatusLike,
                    typeof msg.appComposerRingEnabled === 'boolean' ? msg.appComposerRingEnabled : undefined,
                    typeof msg.appTopBarEnabled === 'boolean' ? msg.appTopBarEnabled : undefined,
                );
            } else if (typeof msg.appComposerRingEnabled === 'boolean' || typeof msg.appTopBarEnabled === 'boolean') {
                const compNode = byId('toggleAppComposerRing') as HTMLInputElement | null;
                const topNode = byId('toggleAppTopBar') as HTMLInputElement | null;
                const cOn = typeof msg.appComposerRingEnabled === 'boolean'
                    ? msg.appComposerRingEnabled
                    : Boolean(compNode && compNode.checked);
                const tOn = typeof msg.appTopBarEnabled === 'boolean'
                    ? msg.appTopBarEnabled
                    : Boolean(topNode && topNode.checked);
                if (!cOn && !tOn) {
                    syncCdpStatusUi({ state: 'disabled', diagnosticCode: 'disabled' }, false, false);
                } else {
                    const cdpPillNow = byId('cdpStatusPill');
                    if (cdpPillNow && cdpPillNow.getAttribute('data-cdp-state') === 'disabled') {
                        syncCdpStatusUi({ state: 'probing', diagnosticCode: 'probing' }, cOn, tOn);
                    }
                }
            }
            if (msg.updateStatus && typeof msg.updateStatus === 'object') {
                syncUpdateStatusUi(msg.updateStatus as UpdateStatusLike);
            }
            if (typeof msg.appOnboardingDismissed === 'boolean') {
                syncAppOnboardingBannerUi({
                    dismissed: msg.appOnboardingDismissed,
                    topBarOn: typeof msg.appTopBarEnabled === 'boolean' ? msg.appTopBarEnabled : undefined,
                    composerOn: typeof msg.appComposerRingEnabled === 'boolean' ? msg.appComposerRingEnabled : undefined,
                });
            }
        }
        if (msg.command === 'calendarExportUnavailable' || (msg.command === 'calendarExportResult' && msg.ok === false)) {
            calendarExportFailed();
            return;
        }
        if (msg.command === 'copyActionResult') {
            if (msg.ok) {
                const actionBtn = typeof msg.action === 'string'
                    ? document.querySelector<CopyButtonEl>('[data-action="' + msg.action + '"]')
                    : null;
                flashCopyButton(actionBtn);
            }
        }
        if (msg.command === 'pinQuotaCapBaselineResult' || msg.type === 'pinQuotaCapBaselineResult') {
            applyPinQuotaCapReply(msg);
        }
        if (msg.command === 'calibrateAgyUsageResult' || msg.command === 'agyUsageResult' || msg.type === 'calibrateAgyUsageResult') {
            applyAgyCalibrateReply(msg);
        }
        if (msg.command === 'stateFileActionResult') {
            let text = '';
            if (msg.ok) {
                text = msg.action === 'reveal' ? strings.revealedText : strings.openedText;
            } else {
                text = String(msg.message || '') || (msg.action === 'reveal' ? strings.revealFailedText : strings.openFailedText);
            }
            flashFeedback('statePathFeedback', text, 3200);
        }
    });

    // ─── Error message overflow detection ───
    function initErrorOverflow(): void {
        const items = document.querySelectorAll('.gm-err-expand:not([data-overflow-checked])');
        for (let eoi = 0; eoi < items.length; eoi++) {
            const det = items[eoi];
            const sum = det.querySelector('.gm-err-msg-summary');
            if (!sum) { continue; }
            det.setAttribute('data-overflow-checked', 'true');
            if (sum.scrollWidth <= sum.clientWidth) {
                det.classList.add('no-overflow');
            }
        }
    }

    restoreDetailsState(savedState);
    raf(() => { initErrorOverflow(); });

    // ─── Quota Notification Threshold ───
    const quotaNotifyBtn = byId('quotaNotifySaveBtn');
    const quotaNotifyInput = byId('quotaNotifyInput') as HTMLInputElement | null;
    function saveQuotaThreshold(): void {
        if (!quotaNotifyInput) { return; }
        const val = parseInt(quotaNotifyInput.value, 10);
        if (val >= 0 && val <= 99) {
            vscode.postMessage({ command: 'setConfig', key: 'quotaNotificationThreshold', value: val });
            flashFeedback('quotaNotifyFeedback', strings.savedText, 2000);
        }
    }
    if (quotaNotifyBtn && quotaNotifyInput) {
        addTrackedListener(quotaNotifyBtn, 'click', saveQuotaThreshold);
    }
    if (quotaNotifyInput) {
        addTrackedListener(quotaNotifyInput, 'change', saveQuotaThreshold);
        addTrackedListener(quotaNotifyInput, 'keydown', (ev: Event) => {
            const e = ev as KeyboardEvent;
            if (e.key === 'Enter') { e.preventDefault(); saveQuotaThreshold(); }
        });
    }

    function commitAppSettingControl(el: HTMLElement | null): void {
        if (!el || typeof el.getAttribute !== 'function') { return; }
        const key = el.getAttribute('data-app-setting');
        if (!key) { return; }
        if (key === 'languagePreference' && blockLanguageChange(el)) { return; }
        const fbId = el.getAttribute('data-feedback-id') || '';
        const inputEl = el as HTMLInputElement;
        if (key === 'customFxRate' || key === 'displayCurrency') {
            const rate = key === 'customFxRate';
            if (fxPending || (rate && inputEl.readOnly)) { return; }
            if (rate && inputEl.validity.badInput) { inputEl.reportValidity(); return; }
            const value = rate ? (inputEl.value === '' ? null : inputEl.valueAsNumber) : inputEl.value;
            if (rate) {
                if (!fxDraft && inputEl.value === confirmedRate) { return; }
                fxDraft = { currency: fxDraft?.currency ?? currency, value: inputEl.value };
                if (fxDraft.currency !== currency || (value !== null && !isValidCustomFxRate(value))) {
                    fxFailed = true;
                    syncCurrencyControls();
                    return;
                }
            }
            fxPending = key;
            fxFailed = false;
            syncCurrencyControls();
            sendBridgeOrPost({ command: 'setAppSetting', key, value, ...(rate ? { expectedCurrency: currency } : {}) },
                result => finishCurrency(key, !!result?.ok && result.committed !== false), () => finishCurrency(key, false));
            return;
        }
        let value: unknown;
        if (inputEl.type === 'checkbox') {
            value = !!inputEl.checked;
            const curSurf = document.body ? document.body.getAttribute('data-acm-surface') : '';
            if (
                key === 'showNativeHudBar'
                || (key === 'appShowNativeHudBar' && curSurf === 'app-sidecar')
                || (key === 'ideShowNativeHudBar' && curSurf !== 'app-sidecar')
            ) {
                const hudHost = byId('nativeHudHost');
                if (hudHost) {
                    hudHost.setAttribute('data-hud-enabled', String(value));
                }
                syncNativeHudVisibility();
            } else if (key === 'nativeHudAutoHideOnOverview') {
                if (document.body) {
                    document.body.setAttribute('data-hud-auto-hide-overview', String(value));
                }
                syncNativeHudVisibility();
            } else if (key === 'showPanelHoverTooltips') {
                const seq = ++hoverTipsSaveSeq;
                hoverPending = true;
                applyHoverTipsPreference(inputEl.checked, true);
                const onFailure = () => {
                    if (seq !== hoverTipsSaveSeq) { return; }
                    applyHoverTipsPreference(savedHoverTips);
                    const error = a11yStrings.settingsSaveFailed || 'Failed to save settings';
                    if (fbId) { flashFeedback(fbId, error, 2400); }
                    announcePolite(error);
                };
                sendBridgeOrPost({ command: 'setAppSetting', key, value }, result => {
                    if (!result || result.ok === false || result.committed === false) { onFailure(); }
                    else if (seq === hoverTipsSaveSeq) { applyHoverTipsPreference(!!value); }
                }, onFailure);
                return;
            }
        } else if (el.tagName === 'SELECT') {
            const selectEl = el as HTMLSelectElement;
            value = selectEl.value;
            if (key === 'subscriptionPlan') {
                syncSubscriptionFeePlaceholder(String(value));
            }
        } else {
            const settingType = el.getAttribute('data-setting-type') || 'string';
            const raw = String(inputEl.value || '').trim();
            if (settingType === 'int') {
                const parsedInt = parseInt(raw, 10);
                const minAttr = inputEl.min !== '' ? parseInt(inputEl.min, 10) : -Infinity;
                const maxAttr = inputEl.max !== '' ? parseInt(inputEl.max, 10) : Infinity;
                if (!isFinite(parsedInt) || parsedInt < minAttr || parsedInt > maxAttr) {
                    if (fbId) { flashFeedback(fbId, strings.invalidBillingDayText, 2000); }
                    return;
                }
                value = parsedInt;
            } else if (settingType === 'nullable-float') {
                if (!raw) {
                    value = null;
                } else {
                    const parsedFloat = parseFloat(raw);
                    const minF = inputEl.min !== '' ? parseFloat(inputEl.min) : -Infinity;
                    const maxF = inputEl.max !== '' ? parseFloat(inputEl.max) : Infinity;
                    if (!isFinite(parsedFloat) || parsedFloat < minF || parsedFloat > maxF) {
                        if (fbId) { flashFeedback(fbId, strings.invalidBillingDayText, 2000); }
                        return;
                    }
                    value = parsedFloat;
                }
            } else {
                value = raw;
            }
        }
        if (appearance.commit(key, value)) { return; }
        if (metricKeys.includes(key) && typeof value === 'string') { saveMetric(key, { value, tab: activeTab }); return; }
        if (key === 'showQuotaValue') {
            sendBridgeOrPost({ command: 'setAppSetting', type: 'updateSetting', key, value }, () => {});
        } else {
            vscode.postMessage({ command: 'setAppSetting', key, value });
        }
        if (fbId) { flashFeedback(fbId, strings.savedText, 2000); }
    }

    function submitSettingsBackupImport(json: string): void {
        sendBridgeOrPost({ command: 'importSettingsBackup', json }, (payload) => {
            const ok = !payload || payload.ok !== false;
            const text = ok
                ? (a11yStrings.backupImported || strings.savedText)
                : (String(payload.error || '') || a11yStrings.backupImportFailed || 'Error');
            flashFeedback('settingsBackupFeedback', text, 3500);
            announcePolite(text);
        }, () => {
            const err = a11yStrings.backupImportFailed || 'Error';
            flashFeedback('settingsBackupFeedback', err, 3500);
            announcePolite(err);
        });
    }

    // ─── Delegated Change & Enter Auto-Save ───
    addTrackedListener(document.body, 'change', (e: Event) => {
        const target = e.target as HTMLSelectElement | HTMLInputElement | null;
        if (target && target.id === 'conversationSwitcher') {
            cancelMemberNavigation();
            inspectionOrigin = null;
            awaitingMemberExit = false;
            const selectedId = target.value || null;
            vscode.postMessage({ command: 'selectConversation', conversationId: selectedId });
            return;
        }
        if (target && target.type === 'file' && (target.id === 'settingsBackupFileInput' || target.getAttribute('data-action') === 'importSettingsBackupFile')) {
            const file = target.files && target.files[0];
            if (!file) { target.value = ''; return; }
            const failImport = () => {
                target.value = '';
                const msg = a11yStrings.backupImportFailed || 'Error';
                flashFeedback('settingsBackupFeedback', msg, 3500);
                announcePolite(msg);
            };
            if (file.size > 65536) { failImport(); return; }
            if (typeof file.text === 'function') {
                file.text().then((json) => { target.value = ''; submitSettingsBackupImport(json); }).catch(failImport);
            } else {
                target.value = '';
            }
            return;
        }
        if (target && (target.id === 'rcScopeTodayRadio' || target.id === 'rcScopeAllRadio')) {
            const nextRcScope = target.id === 'rcScopeAllRadio' ? 'all' : 'today';
            const st = vscode.getState() || {};
            st.recentCallsScope = nextRcScope;
            vscode.setState(st);
            applyRecentCallsScope(nextRcScope);
            return;
        }
        if (target && typeof target.getAttribute === 'function' && target.getAttribute('data-app-setting')) {
            commitAppSettingControl(target);
        }
    });
    addTrackedListener(document.body, 'keydown', (ev: Event) => {
        const e = ev as KeyboardEvent;
        if (e.key === 'Escape' && e.target === fxInput() && !fxPending && fxDraft) {
            e.preventDefault();
            fxDraft = undefined;
            fxFailed = false;
            syncCurrencyControls();
            return;
        }
        if (e.key !== 'Enter') { return; }
        const target = e.target as HTMLElement | null;
        if (target && target.tagName === 'INPUT' && typeof target.getAttribute === 'function' && target.getAttribute('data-app-setting')) {
            e.preventDefault();
            commitAppSettingControl(target);
        }
    });

    // ─── Synced Hover / Focus / Click-Lock for Context Composition Breakdown ───
    let lockedCtxCat = savedState.lockedCtxCat || '';

    function renderLockedCtxDrawer(): void {
        const cards = document.querySelectorAll('.ctx-breakdown-card');
        for (let ci = 0; ci < cards.length; ci++) {
            const card = cards[ci];
            const drawer = (card.querySelector('#ctxSelectedDrawer') || card.querySelector('.ctx-selected-drawer')) as HTMLElement | null;
            const legendBtns = card.querySelectorAll('.ctx-legend-item[data-ctx-cat], .ctx-seg-slice[data-ctx-cat]');
            if (!lockedCtxCat) {
                if (drawer) {
                    drawer.hidden = true;
                    drawer.textContent = '';
                    drawer.setAttribute('data-ctx-drawer-active', '');
                }
                card.removeAttribute('data-locked-cat');
                card.removeAttribute('data-highlight-cat');
                for (let li = 0; li < legendBtns.length; li++) {
                    legendBtns[li].classList.remove('is-locked');
                    legendBtns[li].setAttribute('aria-pressed', 'false');
                }
                continue;
            }
            let tpl: HTMLTemplateElement | null = null;
            const tpls = card.querySelectorAll<HTMLTemplateElement>('template[data-ctx-drawer-cat]');
            for (let ti = 0; ti < tpls.length; ti++) {
                if (tpls[ti].getAttribute('data-ctx-drawer-cat') === lockedCtxCat) {
                    tpl = tpls[ti];
                    break;
                }
            }
            if (!tpl || !drawer) {
                lockedCtxCat = '';
                const sClr = vscode.getState() || {};
                sClr.lockedCtxCat = '';
                vscode.setState(sClr);
                if (drawer) {
                    drawer.hidden = true;
                    drawer.textContent = '';
                    drawer.setAttribute('data-ctx-drawer-active', '');
                }
                card.removeAttribute('data-locked-cat');
                card.removeAttribute('data-highlight-cat');
                for (let lj = 0; lj < legendBtns.length; lj++) {
                    legendBtns[lj].classList.remove('is-locked');
                    legendBtns[lj].setAttribute('aria-pressed', 'false');
                }
                continue;
            }
            drawer.textContent = '';
            if (tpl.content && typeof tpl.content.cloneNode === 'function' && typeof drawer.appendChild === 'function') {
                drawer.appendChild(tpl.content.cloneNode(true));
            } else if (typeof tpl.innerHTML === 'string') {
                drawer.innerHTML = tpl.innerHTML;
            }
            drawer.hidden = false;
            drawer.setAttribute('data-ctx-drawer-active', lockedCtxCat);
            card.setAttribute('data-locked-cat', lockedCtxCat);
            card.setAttribute('data-highlight-cat', lockedCtxCat);
            for (let lk = 0; lk < legendBtns.length; lk++) {
                const isMatch = legendBtns[lk].getAttribute('data-ctx-cat') === lockedCtxCat;
                legendBtns[lk].classList.toggle('is-locked', isMatch);
                legendBtns[lk].setAttribute('aria-pressed', String(isMatch));
            }
        }
    }

    function setLockedCtxCategory(cat: string): void {
        lockedCtxCat = cat || '';
        const st = vscode.getState() || {};
        st.lockedCtxCat = lockedCtxCat;
        vscode.setState(st);
        renderLockedCtxDrawer();
    }

    function setCtxHighlight(target: Element | null, active: boolean): void {
        if (!target || typeof target.closest !== 'function') { return; }
        const catEl = target.closest('[data-ctx-cat]');
        if (!catEl) { return; }
        const card = catEl.closest('.ctx-breakdown-card');
        if (!card) { return; }
        const cat = catEl.getAttribute('data-ctx-cat');
        if (active && cat) {
            card.setAttribute('data-highlight-cat', cat);
        } else if (lockedCtxCat) {
            card.setAttribute('data-highlight-cat', lockedCtxCat);
        } else {
            card.removeAttribute('data-highlight-cat');
        }
    }

    renderLockedCtxDrawer();
    ensureRichTipEl();

    addTrackedListener(document.body, 'mouseover', (e: Event) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) { return; }
        setCtxHighlight(target, true);
        const pop = byId('acmRichTipPopover');
        if (pop && (target === pop || (pop.contains && pop.contains(target)))) {
            richTipPointerInsidePop = true;
            cancelRichTipHide();
            return;
        }
        const tipTrigger = typeof target.closest === 'function' ? target.closest<HTMLElement>(RICH_TIP_SEL) : null;
        if (tipTrigger) {
            suppressNativeTitle(tipTrigger);
            for (let cur: Element | null = target; cur && cur !== tipTrigger; cur = cur.parentElement) {
                suppressNativeTitle(cur);
            }
            if (richTipPinned || !areHoverTipsEnabled()) { return; }
            if (tipTrigger !== richTipActiveEl || !pop || pop.hidden) {
                showRichTip(tipTrigger, false);
            } else {
                cancelRichTipHide();
            }
        }
    });
    addTrackedListener(document.body, 'mouseout', (ev: Event) => {
        const e = ev as MouseEvent;
        const target = e.target instanceof Element ? e.target : null;
        const rel = e.relatedTarget instanceof Element ? e.relatedTarget : null;
        if (target && typeof target.closest === 'function' && target.closest('[data-ctx-cat]')) {
            if (!rel || typeof rel.closest !== 'function' || !rel.closest('[data-ctx-cat]')) {
                setCtxHighlight(target, false);
            }
        }
        if (!richTipPinned && target && typeof target.closest === 'function') {
            const leavingTrigger = target.closest(RICH_TIP_SEL);
            if (leavingTrigger && leavingTrigger === richTipActiveEl) {
                const pop = byId('acmRichTipPopover');
                const enteringSame = rel && (rel === leavingTrigger || (leavingTrigger.contains && leavingTrigger.contains(rel)));
                const enteringPop = rel && pop && (rel === pop || (pop.contains && pop.contains(rel)));
                if (!enteringSame && !enteringPop) {
                    scheduleRichTipHide();
                }
            }
        }
    });
    addTrackedListener(document.body, 'focusin', (e: Event) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) { return; }
        setCtxHighlight(target, true);
        if (richTipPinned || restoringTipFocus || !areHoverTipsEnabled()) { return; }
        const tipTrigger = typeof target.closest === 'function' ? target.closest<HTMLElement>(RICH_TIP_SEL) : null;
        if (tipTrigger) {
            showRichTip(tipTrigger, false);
        }
    });
    addTrackedListener(document.body, 'focusout', (ev: Event) => {
        const e = ev as FocusEvent;
        const target = e.target instanceof Element ? e.target : null;
        const rel = e.relatedTarget instanceof Element ? e.relatedTarget : null;
        setCtxHighlight(target, false);
        const pop = byId('acmRichTipPopover');
        if (richTipPinned && pop && !pop.hidden && target && (target === pop || (pop.contains && pop.contains(target)))) {
            // Ordinary Tab exit from non-modal pinned dialog closes it cleanly without trapping focus
            const focusStayedInPop = rel && (rel === pop || (pop.contains && pop.contains(rel)));
            const focusBackOnTrigger = rel && richTipActiveEl && (rel === richTipActiveEl || (richTipActiveEl.contains && richTipActiveEl.contains(rel)));
            if (rel && !focusStayedInPop && !focusBackOnTrigger) {
                hideRichTip(true);
            }
            return;
        }
        if (!richTipPinned && richTipActiveEl) {
            const focusIntoPop = rel && pop && (rel === pop || (pop.contains && pop.contains(rel)));
            const focusIntoTrigger = rel && (rel === richTipActiveEl || (richTipActiveEl.contains && richTipActiveEl.contains(rel)));
            if (!focusIntoPop && !focusIntoTrigger) {
                scheduleRichTipHide();
            }
        }
    });
    // A pinned tip owns Escape before the drawer's document bubble listener.
    addTrackedListener(document, 'keydown', (ev: Event) => {
        const e = ev as KeyboardEvent;
        if (e.key !== 'Escape' || !richTipPinned || e.isComposing || composingTarget) { return; }
        e.stopPropagation();
        dismissRichTipWithFocus();
    }, true);
    addTrackedListener(document, 'keydown', (ev: Event) => {
        const e = ev as KeyboardEvent;
        if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing && !composingTarget) {
            const pop = byId('acmRichTipPopover');
            if (pop && !pop.hidden) {
                if (document.activeElement && pop.contains(document.activeElement)) { dismissRichTipWithFocus(); }
                else { hideRichTip(true); }
                e.stopPropagation();
                return;
            }
            if (lockedCtxCat && activeTab === 'overview') {
                setLockedCtxCategory('');
                e.stopPropagation();
                return;
            }
            if (activeTab === 'usage') {
                if (byId('calClearConfirmBar')?.hidden === false) { byId('cancelClearCalendarBtn')?.click(); }
                else { document.activeElement?.closest?.('.cal-detail-open')?.querySelector<HTMLElement>('[data-action="calendarSelectDate"]')?.click(); }
            }
        }
        if (e.key === 'Enter' || e.key === ' ') {
            const active = document.activeElement instanceof Element ? document.activeElement as HTMLElement : null;
            if (!active) { return; }
            if (active.classList && (active.classList.contains('ctx-seg-slice') || active.classList.contains('ctx-dot'))) {
                const ctxCat = active.getAttribute('data-ctx-cat') || '';
                if (ctxCat) {
                    e.preventDefault();
                    hideRichTip(true);
                    setLockedCtxCategory(lockedCtxCat === ctxCat ? '' : ctxCat);
                    return;
                }
            }
            const tipTrig = typeof active.closest === 'function' ? active.closest<HTMLElement>(RICH_TIP_SEL) : null;
            if (tipTrig && tipTrig === active && isClickPinnableRichTip(tipTrig)) {
                e.preventDefault();
                if (richTipPinned && richTipActiveEl === tipTrig) {
                    hideRichTip(true);
                } else {
                    showRichTip(tipTrig, true, true);
                }
            }
        }
    });
    addTrackedListener(window, 'resize', () => {
        if (richTipActiveEl) { positionRichTip(); }
    });
    addTrackedListener(window, 'scroll', () => {
        if (richTipActiveEl) { positionRichTip(); }
    }, { passive: true });

    // ─── Restore scroll position (per-tab, debounced; cancelled on route/anchor change) ───
    const currentScrollY = tabScrolls[activeTab] || 0;
    if (currentScrollY > 0 && !activeAnchor) {
        raf(() => {
            if (initialScrollRestoreCancelled || activeAnchor) { return; }
            raf(() => {
                if (initialScrollRestoreCancelled || activeAnchor) { return; }
                if (typeof window.scrollTo === 'function') { window.scrollTo(0, currentScrollY); }
            });
        });
        initialScrollRestoreTimer = scheduleTimeout(() => {
            initialScrollRestoreTimer = null;
            if (initialScrollRestoreCancelled || activeAnchor) { return; }
            if (typeof window.scrollTo === 'function') { window.scrollTo(0, currentScrollY); }
        }, 80);
    }
    let _scrollTimer: ReturnType<typeof setTimeout> | null = null;
    addTrackedListener(window, 'scroll', () => {
        cancelTrackedTimeout(_scrollTimer);
        _scrollTimer = scheduleTimeout(() => {
            const y = window.scrollY;
            if (y === 0 && (tabScrolls[activeTab] || 0) > 50) { return; }
            const s = vscode.getState() || {};
            const ts = s.tabScrolls || {};
            ts[activeTab] = y;
            s.tabScrolls = ts;
            vscode.setState(s);
        }, 150);
    });

    // ─── Delegated Body Click Router ───
    addTrackedListener(document.body, 'click', (e: Event) => {
        const rawTarget = e.target as Node | null;
        const target = rawTarget instanceof Element
            ? rawTarget
            : (rawTarget && rawTarget.parentElement ? rawTarget.parentElement : null);
        if (!target || typeof target.closest !== 'function') { return; }

        // ── Rich Tip Popover close / inside / outside / click-to-pin ──
        if (target.closest('#acmRichTipClose')) {
            dismissRichTipWithFocus();
            return;
        }
        const activePopEl = byId('acmRichTipPopover');
        if (activePopEl && (target === activePopEl || (activePopEl.contains && activePopEl.contains(target)))) {
            return;
        }
        const clickedTipTrigger = target.closest<HTMLElement>(RICH_TIP_SEL);
        if (richTipPinned && (!clickedTipTrigger || clickedTipTrigger !== richTipActiveEl)) {
            hideRichTip(true);
        }
        if (clickedTipTrigger && isClickPinnableRichTip(clickedTipTrigger)) {
            const nestedInteractive = target.closest<HTMLButtonElement>('button, a[href], input, select, textarea, summary, [data-action], [data-overview-target], [data-switch-tab], [data-navigate-tab]');
            const isNestedAction = nestedInteractive
                && nestedInteractive !== clickedTipTrigger
                && (!nestedInteractive.disabled)
                && (!clickedTipTrigger.contains || clickedTipTrigger.contains(nestedInteractive));
            if (!isNestedAction) {
                if (richTipPinned && richTipActiveEl === clickedTipTrigger) {
                    hideRichTip(true);
                } else {
                    showRichTip(clickedTipTrigger, true);
                }
                return;
            }
        }

        // ── Context Composition Inline Detail Drawer Close & Category Click-Lock ──
        if (target.closest('[data-action="closeCtxDrawer"]')) {
            setLockedCtxCategory('');
            return;
        }
        const ctxClickEl = target.closest('.ctx-seg-slice[data-ctx-cat], .ctx-dot[data-ctx-cat], .ctx-legend-item[data-ctx-cat]');
        if (ctxClickEl) {
            const clickedCat = ctxClickEl.getAttribute('data-ctx-cat') || '';
            hideRichTip(true);
            setLockedCtxCategory(lockedCtxCat === clickedCat ? '' : clickedCat);
            return;
        }

        // ── Num-spinner buttons ──
        const spinnerBtn = target.closest('.num-spinner-btn');
        if (spinnerBtn) {
            const spinner = spinnerBtn.closest('.num-spinner');
            if (spinner) {
                const spinInput = spinner.querySelector<HTMLInputElement>('input[type="number"]');
                if (spinInput) {
                    const step = parseFloat(spinInput.step) || 1;
                    const min = spinInput.min !== '' ? parseFloat(spinInput.min) : -Infinity;
                    const max = spinInput.max !== '' ? parseFloat(spinInput.max) : Infinity;
                    let val = parseFloat(spinInput.value);
                    if (isNaN(val)) { val = isFinite(min) ? min : 0; }
                    if (spinnerBtn.classList.contains('increment')) {
                        val = Math.min(val + step, max);
                    } else {
                        val = Math.max(val - step, min);
                    }
                    spinInput.value = String(val);
                    spinInput.dispatchEvent(new Event('input', { bubbles: true }));
                    spinInput.dispatchEvent(new Event('change', { bubbles: true }));
                }
            }
            return;
        }

        // ── Error message full-text click → collapse ──
        const errFull = target.closest('.gm-err-msg-full');
        if (errFull) {
            const det = errFull.closest('details.gm-err-expand');
            if (det) { det.removeAttribute('open'); }
            return;
        }

        const drill = target.closest<HTMLElement>('[data-overview-drill]');
        if (drill) {
            const { overviewDrill, navigateTab, reqFrom, reqTo, reqModel, reqStatus, reqSource } = drill.dataset;
            const fromMs = Number(reqFrom);
            const toMs = Number(reqTo);
            const hasRange = reqFrom && reqTo && Number.isSafeInteger(fromMs) && Number.isSafeInteger(toMs)
                && fromMs > 0 && fromMs <= toMs;
            if (overviewDrill === 'directory' || overviewDrill === 'sessions') {
                const all = overviewDrill === 'directory';
                if (!all && (!hasRange || !sessionsCtrl || toMs >= 8.64e15)) { return; }
                // A late IME commit belongs to the old search, never to the new directory.
                const field = byId('historySearchInput');
                if (field && composingTarget === field) {
                    composingTarget = null;
                    if (pendingSessions === undefined) { field.replaceWith(field.cloneNode()); }
                }
                flushPendingSessions();
                persistentDrawer?.close({ restoreFocus: false });
                sessionsCtrl?.showDirectory(all ? null : { from: fromMs, to: toMs });
            } else if (requestsTabCtrl && overviewDrill === 'requests' && hasRange && toMs < 8.64e15) {
                if (reqStatus !== undefined && reqStatus !== 'failed' && reqStatus !== 'retried') { return; }
                if (reqSource !== undefined && reqSource !== 'all' && reqSource !== 'app' && reqSource !== 'ide'
                    && reqSource !== 'cli' && reqSource !== 'history') { return; }
                clearVisits();
                persistentDrawer?.close({ restoreFocus: false });
                // Replace conflicting search, session, time, rank and status constraints in a single render.
                requestsTabCtrl.setFilter({
                    timeRange: 'all',
                    bucket: { fromMs, toMs },
                    sourceFilter: reqSource || 'all',
                    modelFilter: reqModel || 'all',
                    statusFilter: reqStatus || 'all',
                }, true);
            } else { return; }
            switchTab(navigateTab, true);
            raf(() => { if (activeTab === navigateTab) { window.scrollTo?.(0, 0); } });
            return;
        }

        const overviewAction = target.closest<HTMLElement>('[data-overview-target]');
        if (overviewAction) {
            switchTab(overviewAction.dataset.overviewTarget, true, false, overviewAction.dataset.overviewAnchor);
            return;
        }

        const switchLink = target.closest<HTMLElement>('[data-switch-tab]');
        if (switchLink) {
            const price = switchLink.dataset.reqCta === 'set_price' ? requestsTabCtrl?.pricingTarget() : null;
            switchTab(switchLink.dataset.switchTab, false, false, undefined, price);
            return;
        }

        const scrollLink = target.closest<HTMLElement>('[data-scroll-to]');
        if (scrollLink) {
            e.preventDefault();
            const targetId = scrollLink.dataset.scrollTo;
            const scrollTarget = targetId ? byId(targetId) : null;
            if (scrollTarget) {
                cancelInitialScrollRestore();
                const disclosure = scrollTarget.closest('details');
                if (disclosure) { disclosure.open = true; }
                scrollTarget.focus({ preventScroll: true });
                scrollTarget.scrollIntoView({ block: 'start' });
            }
            return;
        }

        if (target.closest('[data-action="locateLargestContextItem"]')) {
            switchTab('context', true);
            raf(() => {
                if (activeTab !== 'context') { return; }
                const largest = byId('ctxLocateLargestBtn');
                if (largest) { largest.click(); }
                else { byId('tab-context-heading')?.focus(); }
            });
            return;
        }
        const navCard = target.closest<HTMLElement>('[data-navigate-tab], [data-hud-target-tab]');
        if (navCard) {
            const dest = navCard.getAttribute('data-hud-target-tab') || navCard.dataset?.navigateTab;
            if (dest) { switchTab(dest, Boolean(navCard.hasAttribute('data-hud-target-tab'))); }
            return;
        }

        // ── Dual-Layer `?` Help Popover (`[data-help]`) ──
        const helpBtn = target.closest<HTMLElement>('[data-help]');
        if (helpBtn && singlePopoverMgr) {
            const topic = (helpBtn.getAttribute('data-help') || '') as DualLayerTipTopic;
            if (topic) {
                hideRichTip(true);
                singlePopoverMgr.openRichTip(helpBtn, topic, currentViewLang === 'zh' ? 'zh' : 'en');
                return;
            }
        }

        const zoom = target.closest<HTMLElement>('.zoom-preset')?.dataset.zoom;
        if (zoom) { applyZoom(Number(zoom)); return; }
        const themeBtn = target.closest<HTMLElement>('[data-action="setThemeMode"][data-theme-mode]');
        if (themeBtn) { appearance.commit('themeMode', themeBtn.getAttribute('data-theme-mode')); return; }
        if (target.closest('[data-action="toggleA11yPatterns"]')) {
            appearance.commit('a11yPatternOverlay', !appearance.settings.a11yPatternOverlay);
            return;
        }
        const copyRegBtn = target.closest<HTMLElement>('[data-action="setCopyRegister"][data-copy-register]');
        if (copyRegBtn) { appearance.commit('copyRegister', copyRegBtn.getAttribute('data-copy-register')); return; }

        if (target.closest('[data-req-reset]') && locatedFrom) { clearVisits(); }
        if (target.closest('#reqReturnToFilter') && locatedFrom) {
            if (!returnToRequests(locatedFrom.handle, locatedFrom.id)) {
                locatedFrom = null;
                byId('reqReturnToFilter')?.remove();
                setFeedback('reqFeedback', pickLocalizedText('The original request no longer matches.', '原请求已不再匹配。'));
                byId('req-ledger-heading')?.focus();
            }
            return;
        }
        if (target.closest('#ctxBackToContext')) {
            returnToContext();
            return;
        }
        const contextLink = target.closest<HTMLElement>('[data-action="openContextAtTurn"], #turnOpenCtxBtn');
        if (contextLink) {
            persistentDrawer?.close({ restoreFocus: false });
            if (contextLink.dataset.requestId) { contextTabCtrl?.selectRequest(contextLink.dataset.requestId); }
            switchTab('context', true);
            return;
        }
        const sessionJump = target.closest<HTMLElement>('[data-action="openSessionTurn"]');
        if (sessionJump) {
            const { sessionHandle, requestId } = sessionJump.dataset;
            // A stale waterfall and a new poll may disagree. Match both keys
            // against the current ledger AND the sessions snapshot before moving.
            if (activeTab === 'requests' && sessionHandle && requestId && requestsTabCtrl && hasRequest(sessionHandle, requestId)
                && requestsTabCtrl.getFilteredRows().some(r => matchesSessionRequest(r, sessionHandle, requestId))
                && sessionsCtrl?.openSession(sessionHandle, requestId)) {
                sessionOrigin = { handle: sessionHandle, id: requestId, restore: requestsTabCtrl.captureView(), y: window.scrollY };
                switchTab('sessions', false);
            } else {
                const status = byId('sessionJumpStatus') || document.createElement('p');
                status.id = 'sessionJumpStatus';
                status.setAttribute('role', 'status');
                status.textContent = pickLocalizedText(
                    'This request is missing from the current session data. Refresh and try again.',
                    '当前会话记录中未找到这条请求。请刷新后重试。',
                );
                sessionJump.after(status);
            }
            return;
        }

        // ── Lock to Main Agent toggle (`#lockMainBtn` & Overview `#lockRootBtn`) ──
        const lockBtn = target.closest('[data-action="toggleLockMain"], [data-action="toggleLockToMain"]');
        if (lockBtn) {
            const nextLocked = lockBtn.getAttribute('aria-pressed') !== 'true';
            syncLockMainVisual(nextLocked);
            vscode.postMessage({ command: 'toggleLockMain', locked: nextLocked });
            announcePolite(nextLocked ? a11yStrings.lockAnchored : a11yStrings.lockReleased);
            return;
        }

        // ── D9 Swarm Inspect / Back to Main / Retarget Lock ──
        if (target.closest('[data-action="cancelMemberNavigation"]')) {
            cancelMemberNavigation();
            vscode.postMessage({ command: 'clearInspect' });
            return;
        }
        if (memberNavigation && target.closest('summary')?.closest('.swarm-member-details, .ses-swarm-group, .swarm-ended')) {
            cancelMemberNavigation();
        }
        if (target.closest('[data-action="showCurrentMemberOverview"]')) {
            cancelMemberNavigation();
            switchTab('overview', true, false, 'overview-context-heading');
            return;
        }
        const inspectBtn = target.closest('[data-action="inspectMember"]');
        if (inspectBtn) {
            const cid = (inspectBtn.getAttribute('data-cascade-id') || '').trim();
            if (cid) {
                awaitingMemberExit = false;
                cancelMemberNavigation();
                const request = { id: cid, sourceTab: activeTab, detailId: inspectBtn.closest('details')?.id || '', slow: false };
                memberNavigation = request;
                memberFeedback(a11yStrings.memberOpening);
                const fail = () => {
                    if (memberNavigation !== request) { return; }
                    memberFeedback(a11yStrings.memberOpenFailed);
                    memberNavigation = null;
                    cancelTrackedTimeout(memberNavigationTimer);
                };
                // Archived trajectories can take longer than a poll cycle. A slow response is
                // still eligible until the user cancels, changes tabs, or picks a new target.
                memberNavigationTimer = scheduleTimeout(() => {
                    if (memberNavigation !== request) { return; }
                    request.slow = true;
                    memberFeedback(a11yStrings.memberStillOpening);
                }, 15000);
                sendBridgeOrPost({ command: 'inspectMember', cascadeId: cid }, result => {
                    if (memberNavigation !== request) { return; }
                    if (result?.ok === false) { fail(); }
                    else { finishMemberNavigation(); }
                }, fail);
            }
            return;
        }
        if (target.closest('[data-action="clearInspect"]')) {
            cancelMemberNavigation();
            awaitingMemberExit = true;
            sendBridgeOrPost({ command: 'clearInspect' }, result => {
                if (result?.ok === false) { awaitingMemberExit = false; }
            }, () => { awaitingMemberExit = false; });
            return;
        }
        const retargetBtn = target.closest('[data-action="retargetLockedRoot"]');
        if (retargetBtn) {
            cancelMemberNavigation();
            const cid = (retargetBtn.getAttribute('data-cascade-id') || '').trim();
            if (cid) {
                vscode.postMessage({ command: 'retargetLockedRoot', cascadeId: cid });
                announcePolite(a11yStrings.lockAnchored);
            }
            return;
        }

        // ── Overview Inline Mode Switches (Basis / Speed / Quota Window & Direction) ──
        const ovSetBtn = target.closest('[data-action="setOverviewSetting"]');
        if (ovSetBtn) {
            const sKey = ovSetBtn.getAttribute('data-setting-key') || '';
            const sVal = ovSetBtn.getAttribute('data-setting-value') || '';
            if (sKey && sVal) { saveMetric(sKey, { value: sVal, tab: activeTab }); }
            return;
        }

        // ── Handoff v2 Preview-Before-Copy & Compaction Recovery Brief ──
        const previewHandoffBtn = target.closest('[data-action="previewHandoffV2"]');
        if (previewHandoffBtn) {
            const cid = (previewHandoffBtn.getAttribute('data-cascade-id') || '').trim() || undefined;
            const rawRev = previewHandoffBtn.getAttribute('data-data-revision');
            const dataRevision = rawRev !== null && rawRev !== '' && isFinite(Number(rawRev)) ? Number(rawRev) : undefined;
            const box = byId('handoffV2PreviewBox');
            const ta = byId('handoffV2PreviewText') as HTMLTextAreaElement | null;
            const reqSeq = ++handoffPreviewSeq;
            const reqSubject = cid || box?.getAttribute('data-subject-cascade-id') || '';
            handoffPreviewPendingSeq = reqSeq;
            handoffPreviewPendingSubject = reqSubject;
            if (box && ta) {
                const cb = box.querySelector<HTMLButtonElement>('[data-action="copyHandoffPreviewText"]');
                if (cb) { cb.disabled = true; }
                if (!ta.value.trim()) { ta.value = a11yStrings.handoffLoading || 'Loading...'; }
                box.hidden = false;
            }
            sendBridgeOrPost(
                { command: 'previewHandoffV2', cascadeId: cid, dataRevision },
                (payload) => { applyHandoffV2Result(payload, previewHandoffBtn, false, reqSeq, reqSubject); },
                () => { applyHandoffV2Result(null, previewHandoffBtn, false, reqSeq, reqSubject); },
            );
            return;
        }
        const copyHandoffPreviewBtn = target.closest<CopyButtonEl>('[data-action="copyHandoffPreviewText"]');
        if (copyHandoffPreviewBtn) {
            if ((copyHandoffPreviewBtn as HTMLButtonElement).disabled || copyHandoffPreviewBtn.getAttribute('data-handoff-stale') === 'true') {
                return;
            }
            const box = byId('handoffV2PreviewBox');
            const trig = byId('previewHandoffV2Btn');
            const ta = byId('handoffV2PreviewText') as HTMLTextAreaElement | null;
            const boxRev = box?.getAttribute('data-data-revision') || '';
            const trigRev = trig?.getAttribute('data-data-revision') || '';
            const boxSubj = box?.getAttribute('data-subject-cascade-id') || '';
            const trigSubj = (trig?.getAttribute('data-cascade-id') || '').trim();
            if ((boxRev && trigRev && boxRev !== trigRev) || (boxSubj && trigSubj && boxSubj !== trigSubj)) {
                (copyHandoffPreviewBtn as HTMLButtonElement).disabled = true;
                copyHandoffPreviewBtn.setAttribute('data-handoff-stale', 'true');
                if (ta) { ta.value = strings.handoffStaleRevisionText; }
                return;
            }
            if (ta && ta.value) { copyTextSafe(ta.value).then(() => { flashCopyButton(copyHandoffPreviewBtn); }); }
            return;
        }
        if (target.closest('[data-action="closeHandoffPreview"]')) {
            handoffPreviewSeq++;
            handoffPreviewPendingSeq = 0;
            const box = byId('handoffV2PreviewBox');
            if (box) { box.hidden = true; }
            const trig = byId('previewHandoffV2Btn');
            if (trig && typeof trig.focus === 'function') { trig.focus({ preventScroll: true }); }
            return;
        }
        const copyRecoveryBtn = target.closest<CopyButtonEl>('[data-action="copyRecoveryBrief"]');
        if (copyRecoveryBtn) {
            const bodyEl = document.querySelector('#compactionRecoveryBrief .recovery-brief-body');
            if (bodyEl && bodyEl.textContent) { copyTextSafe(bodyEl.textContent).then(() => { flashCopyButton(copyRecoveryBtn); }); }
            return;
        }
        const dismissRecoveryBtn = target.closest('[data-action="dismissRecoveryBrief"]');
        if (dismissRecoveryBtn) {
            const eventKey = dismissRecoveryBtn.getAttribute('data-event-key') || '';
            const card = byId('compactionRecoveryBrief');
            if (card) { card.hidden = true; }
            if (eventKey) { vscode.postMessage({ command: 'dismissRecoveryBrief', eventKey }); }
            return;
        }

        // ── Settings JSON Backup / Import & Redacted Diagnostics Export ──
        const exportBackupBtn = target.closest('[data-action="exportSettingsBackup"], [data-action="exportRedactedDiagnostics"]');
        if (exportBackupBtn) {
            const cmd = exportBackupBtn.getAttribute('data-action') || 'exportSettingsBackup';
            const fallbackFile = cmd === 'exportRedactedDiagnostics' ? 'antigravity-diagnostics-redacted.json' : 'antigravity-settings-backup.json';
            sendBridgeOrPost({ command: cmd }, (payload) => {
                if (payload && typeof payload.content === 'string') {
                    triggerClientDownload((payload.filename as string | undefined) || fallbackFile, payload.content, (payload.mimeType as string | undefined) || 'application/json;charset=utf-8');
                    flashFeedback('settingsBackupFeedback', strings.exportedText, 3000);
                    announcePolite(strings.exportedText);
                }
            }, () => {
                const err = a11yStrings.settingsSaveFailed || 'Error';
                flashFeedback('settingsBackupFeedback', err, 3000);
                announcePolite(err);
            });
            return;
        }
        const importBackupBtn = target.closest('[data-action="importSettingsBackup"]');
        if (importBackupBtn) {
            const targetId = importBackupBtn.getAttribute('data-import-target') || 'settingsBackupImportInput';
            const inputEl = byId(targetId) as HTMLTextAreaElement | HTMLInputElement | null;
            const fileEl = byId('settingsBackupFileInput') as HTMLInputElement | null;
            const rawJson = inputEl ? String(inputEl.value || '').trim() : '';
            if (rawJson) { submitSettingsBackupImport(rawJson); }
            else if (fileEl && typeof fileEl.click === 'function') { fileEl.click(); }
            else { flashFeedback('settingsBackupFeedback', a11yStrings.backupImportFailed || 'Error', 3000); }
            return;
        }

        // ── Context Composition Visualization Mode Toggle ──
        const ctxVizBtn = target.closest('button[data-ctx-viz]');
        if (ctxVizBtn) {
            const nextViz: 'bar' | 'dots' = ctxVizBtn.getAttribute('data-ctx-viz') === 'dots' ? 'dots' : 'bar';
            const vs = vscode.getState() || {};
            vs.ctxVizMode = nextViz;
            vscode.setState(vs);
            applyContextVizMode(nextViz);
            return;
        }

        // ── Quick Copy Actions (/context Report & Handoff Prompt) ──
        const copyActionBtn = target.closest<CopyButtonEl>('[data-action="copyContextReport"], [data-action="copyHandoffPrompt"]');
        if (copyActionBtn) {
            const actionName = copyActionBtn.getAttribute('data-action');
            if (bridge && bridge.surface !== 'vscode' && typeof bridge.sendAction === 'function') {
                bridge.sendAction({ command: actionName }).then((res) => {
                    const resResult = res && res.result as Record<string, unknown> | undefined;
                    if (res && res._copiedByBridge) {
                        flashCopyButton(copyActionBtn);
                    } else if (res && typeof res.text === 'string') {
                        copyTextSafe(res.text).then(() => { flashCopyButton(copyActionBtn); });
                    } else if (resResult && typeof resResult.text === 'string') {
                        copyTextSafe(resResult.text).then(() => { flashCopyButton(copyActionBtn); });
                    } else if (res && res.ok) {
                        flashCopyButton(copyActionBtn);
                    }
                });
            } else {
                vscode.postMessage({ command: actionName });
            }
            return;
        }

        // ── Copy Raw JSON ──
        const cpyBtn = target.closest<HTMLElement>('#copyRawJson');
        if (cpyBtn) {
            const rawEl = byId('rawJsonContent');
            if (!rawEl) { return; }
            copyTextSafe(rawEl.textContent || '').then(() => {
                cpyBtn.classList.add('copied');
                const origHtml = cpyBtn.innerHTML;
                cpyBtn.textContent = strings.copiedText;
                scheduleTimeout(() => { cpyBtn.innerHTML = origHtml; cpyBtn.classList.remove('copied'); }, 2000);
            });
            return;
        }

        // ── Copy All Errors ──
        const ueBtn = target.closest<HTMLElement>('#copyAllErrors');
        if (ueBtn) {
            e.preventDefault();
            e.stopPropagation();
            const ueData = byId('ueClipboardData');
            if (!ueData) { return; }
            copyTextSafe(ueData.textContent || '').then(() => {
                ueBtn.classList.add('copied');
                const origUeHtml = ueBtn.innerHTML;
                ueBtn.textContent = strings.copiedText;
                scheduleTimeout(() => { ueBtn.innerHTML = origUeHtml; ueBtn.classList.remove('copied'); }, 2000);
            });
            return;
        }

        // ── Pricing Save ──
        if (target.closest('#pricingSaveBtn')) {
            const inputs = document.querySelectorAll('.pricing-input') as unknown as ArrayLike<PricingInputLike>;
            let data: Record<string, unknown>;
            try {
                data = collectPricingInputOverrides(inputs);
            } catch {
                const feedback = byId('pricingFeedback');
                if (feedback) {
                    flashFeedback('pricingFeedback', strings.invalidPricingText, 0);
                    feedback.setAttribute('role', 'alert');
                }
                return;
            }
            vscode.postMessage({ command: 'savePricing', value: data });
            return;
        }

        // ── Pricing Reset ──
        if (target.closest('#pricingResetBtn')) {
            resetDrafts.clear();
            for (const input of document.querySelectorAll<HTMLInputElement>('.pricing-input')) {
                if (input.value !== input.defaultValue) { resetDrafts.set(priceKey(input), input.value); }
            }
            vscode.postMessage({ command: 'resetPricing' });
            return;
        }

        const cleanup = target.closest('#cleanOrphanBucketsBtn');
        if (cleanup) {
            const reason = byId('cleanupUnavailable') || document.createElement('span');
            reason.id = 'cleanupUnavailable';
            reason.setAttribute('role', 'status');
            cleanup.after(reason);
            reason.textContent = pickLocalizedText('This host does not support cleanup. No files were removed.',
                '当前宿主尚未提供清理功能，未删除任何文件。');
            return;
        }

        // ── Clear Tool Catalog ──
        if (target.closest('#clearToolCatalogBtn')) {
            vscode.postMessage({ command: 'clearToolCatalog' });
            return;
        }

        // ── Profile: Billing Day Save (opaque accountHandle preferred; legacy data-email fallback) ──
        if (target.closest('#profileBillingDaySaveBtn')) {
            const bdInput = byId('profileBillingDayInput') as HTMLInputElement | null;
            if (bdInput) {
                const bdRaw = (bdInput.value || '').trim();
                const bdVal = bdRaw ? Number(bdRaw) : NaN;
                const bdHandle = (bdInput.getAttribute('data-account-handle') || bdInput.getAttribute('data-account-id') || '').trim();
                const bdEmail = (bdInput.getAttribute('data-email') || '').trim();
                if (Number.isInteger(bdVal) && bdVal >= 0 && bdVal <= 31 && (bdHandle || bdEmail)) {
                    const bdMsg: Record<string, unknown> = { command: 'setAccountBillingDay', day: bdVal };
                    if (bdHandle) {
                        bdMsg.accountHandle = bdHandle;
                    } else if (bdEmail) {
                        bdMsg.email = bdEmail;
                    }
                    vscode.postMessage(bdMsg);
                } else {
                    flashProfileBillingFeedback(strings.invalidBillingDayText, true);
                }
            } else {
                flashProfileBillingFeedback(strings.invalidBillingDayText, true);
            }
            return;
        }

        // ── Privacy Mask Toggle (unmask requests host re-render; re-mask immediately purges DOM & caches with safe retry) ──
        if (target.closest('#displayPrivacyToggle')) {
            const policy = displayPrivacy.begin();
            if (!policy) { return; }
            setPrivacyMaskLocalState(true);
            purgeRevealedPrivacyData();
            applyPrivacyMask();
            sendPrivacyMaskUpdate(true, policy);
            return;
        }
        if (target.closest('#privacyToggle')) {
            if (displayPrivacy.pending) { return; }
            const nextMasked = !isAccountMasked();
            displayPrivacy.accountAction(nextMasked);
            setPrivacyMaskLocalState(nextMasked);
            if (nextMasked) { purgeRevealedPrivacyData(); }
            applyPrivacyMask();
            sendPrivacyMaskUpdate(nextMasked);
            announcePolite(nextMasked ? a11yStrings.privacyMasked : a11yStrings.privacyRevealed);
            return;
        }
        if (target.closest('[data-action="retryPrivacyRemask"]')) {
            renderPrivacyRemaskPlaceholder(false);
            sendPrivacyMaskUpdate(true, displayPrivacy.pending);
            return;
        }

        // ── App Onboarding Banner Actions ──
        if (target.closest('[data-action="openOverlaysCdpSettings"]')) {
            switchTab('settings', false, false, 'settings-cdp-card');
            return;
        }
        const onbToggle = target.closest('[data-action="dismissAppOnboarding"], [data-action="resetAppOnboarding"]');
        if (onbToggle) {
            const dis = onbToggle.getAttribute('data-action') === 'dismissAppOnboarding';
            const prevDis = appOnboardingDismissedLocal;
            const fbId = dis ? 'onboardingFeedback' : 'appOverlaysFeedback';
            const onFail = (errMsg?: string) => {
                syncAppOnboardingBannerUi({ dismissed: prevDis });
                const txt = errMsg || a11yStrings.settingsSaveFailed || strings.grFailedText;
                flashFeedback(fbId, txt, 3500);
                announcePolite(txt);
            };
            sendBridgeOrPost(
                { command: 'dismissAppOnboarding', dismissed: dis },
                (res) => {
                    if (!res || res.ok === false) {
                        onFail(typeof res?.error === 'string' ? res.error : undefined);
                        return;
                    }
                    syncAppOnboardingBannerUi({ dismissed: dis });
                    if (!dis) { flashFeedback('appOverlaysFeedback', strings.savedText, 2500); }
                    announcePolite(a11yStrings.settingsSaved || strings.savedText);
                },
                () => { onFail(); },
                () => { syncAppOnboardingBannerUi({ dismissed: dis }); },
            );
            return;
        }

        // ── Antigravity Global Rules Actions ──
        const grBtn = target.closest('[data-action="readGlobalRulesFile"], [data-action="saveGlobalRulesFile"], [data-action="openGlobalRulesFile"], [data-action="revealGlobalRulesFile"]');
        if (grBtn) {
            const cmd = grBtn.getAttribute('data-action') || '';
            const payload: Record<string, unknown> = { command: cmd };
            if (cmd !== 'readGlobalRulesFile') { payload.expectedRulesPath = globalRulesMaskedPath; }
            if (cmd === 'saveGlobalRulesFile') {
                const sb = byId('globalRulesSaveBtn') as HTMLButtonElement | null;
                if ((sb && sb.disabled) || globalRulesNeedsReload || (globalRulesExists && !globalRulesLoaded) || globalRulesTooLarge || Boolean(globalRulesErr)) { return; }
                const content = (byId('globalRulesEditor') as HTMLTextAreaElement | null)?.value || '';
                const maxB = Number(byId('globalRulesCard')?.getAttribute('data-gr-max-bytes')) || (200 * 1024);
                const byteLen = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(content).length : content.length * 3;
                if (byteLen > maxB) { flashFeedback('globalRulesFeedback', strings.grTooLargeText, 4500); return; }
                payload.content = content;
                if (!globalRulesExists) { payload.createOnly = true; }
            }
            const kind = cmd === 'readGlobalRulesFile' ? 'read' : (cmd === 'saveGlobalRulesFile' ? 'save' : 'action');
            const fallbackAct = cmd === 'revealGlobalRulesFile' ? 'reveal' : 'open';
            setGlobalRulesBusy(true);
            setFeedback('globalRulesFeedback', cmd === 'revealGlobalRulesFile' ? strings.revealingText : strings.openingText);
            sendBridgeOrPost(
                payload,
                (res) => { handleGlobalRulesReply(kind, res, fallbackAct); },
                (err) => {
                    setGlobalRulesBusy(false);
                    flashFeedback('globalRulesFeedback', isStandaloneBlockedError(null, err) ? strings.grStandaloneBlockedText : strings.grFailedText, 4500);
                },
                () => { scheduleTimeout(() => { setGlobalRulesBusy(false); }, 3500); },
            );
            return;
        }

        // ── Settings: State File Actions ──
        if (target.closest('#copyStatePath')) {
            vscode.postMessage({ command: 'copyStatePath' });
            return;
        }
        if (target.closest('#openStateFile')) {
            setFeedback('statePathFeedback', strings.openingText);
            vscode.postMessage({ command: 'openStateFile' });
            return;
        }
        if (target.closest('#revealStateFile')) {
            setFeedback('statePathFeedback', strings.revealingText);
            vscode.postMessage({ command: 'revealStateFile' });
            return;
        }
        if (target.closest('#restoreTabScrollHint')) {
            setTabHintState(true);
            const hint = byId('tabScrollHint');
            if (hint) {
                hint.setAttribute('data-force-show', 'true');
                hint.hidden = false;
            }
            vscode.postMessage({ command: 'setPanelPref', key: 'panelShowTabScrollHint', value: true });
            return;
        }

        // ── Native HUD Expand/Collapse Toggle ──
        const hudToggleBtn = target.closest('[data-action="toggleNativeHud"]');
        if (hudToggleBtn) {
            const nextHudExp = hudToggleBtn.getAttribute('aria-expanded') !== 'true';
            const hudSt = vscode.getState() || {};
            hudSt.nativeHudExpanded = nextHudExp;
            vscode.setState(hudSt);
            applyNativeHudExpanded(nextHudExp);
            vscode.postMessage({ command: 'toggleNativeHud', expanded: nextHudExp });
            return;
        }

        // ── Orchestrator Pricing Mode Toggle ──
        const orchModeBtn = target.closest('[data-action="setOrchestratorPricingMode"]');
        if (orchModeBtn) {
            const nextPricingMode = orchModeBtn.getAttribute('data-mode') === 'strict' ? 'strict' : 'mapped';
            syncOrchestratorPricingModeVisual(nextPricingMode);
            flashFeedback('orchPricingModeFeedback', strings.savedText, 2000);
            vscode.postMessage({ command: 'setOrchestratorPricingMode', mode: nextPricingMode });
            return;
        }

        // ── CDP Recheck Action ──
        const recheckCdpBtn = target.closest<HTMLButtonElement>('[data-action="recheckCdp"]');
        if (recheckCdpBtn) {
            recheckCdpBtn.disabled = true;
            setFeedback('appOverlaysFeedback', strings.cdpCheckingText);
            sendBridgeOrPost({ command: 'recheckCdp' }, (payload) => {
                recheckCdpBtn.disabled = false;
                const nextCdp = (payload && payload.cdpStatus)
                    ? payload.cdpStatus as CdpStatusLike
                    : (payload && typeof payload.state === 'string' ? payload as CdpStatusLike : null);
                if (nextCdp) {
                    syncCdpStatusUi(nextCdp);
                    const resLabel = nextCdp.state === 'connected' ? strings.cdpConnectedText
                        : (nextCdp.state === 'error' ? strings.cdpErrorText
                            : (nextCdp.state === 'disabled' ? strings.cdpDisabledText : strings.cdpInactiveText));
                    flashFeedback('appOverlaysFeedback', resLabel, 3200);
                } else {
                    flashFeedback('appOverlaysFeedback', strings.savedText, 2200);
                }
            }, () => {
                recheckCdpBtn.disabled = false;
                flashFeedback('appOverlaysFeedback', strings.checkFailedText, 3000);
            }, () => {
                scheduleTimeout(() => { recheckCdpBtn.disabled = false; }, 1200);
            });
            return;
        }

        // ── Persistent CDP Launcher Actions (Settings card & Overview Onboarding banner) ──
        const launcherActionBtn = target.closest('[data-action="setupCdpLauncher"], [data-action="revealCdpLauncher"], [data-action="removeCdpLauncher"]');
        if (launcherActionBtn) {
            const launcherCmd = launcherActionBtn.getAttribute('data-action');
            const extraFbId = launcherActionBtn.getAttribute('data-feedback-id') || '';
            const setDis = (dis: boolean) => { for (const id of LAUNCHER_BTN_IDS) { const b = byId(id) as HTMLButtonElement | null; if (b) { b.disabled = dis; } } };
            const busyMsg = launcherCmd === 'removeCdpLauncher' ? strings.cdpLauncherRemovingText : (launcherCmd === 'revealCdpLauncher' ? strings.revealingText : strings.cdpLauncherCreatingText);
            setDis(true);
            setFeedback('cdpLauncherFeedback', busyMsg);
            if (extraFbId) { setFeedback(extraFbId, busyMsg); }
            sendBridgeOrPost(
                { command: launcherCmd },
                (p) => { applyCdpLauncherReply(p, launcherCmd, extraFbId); },
                () => { applyCdpLauncherReply(null, launcherCmd, extraFbId); },
                () => { scheduleTimeout(() => { setDis(false); }, 1800); },
            );
            return;
        }

        // ── CDP Guide Command Copy Button ──
        const cdpCopyBtn = target.closest<CopyButtonEl>('.cdp-copy-btn[data-copy-command]');
        if (cdpCopyBtn) {
            const cmdText = cdpCopyBtn.getAttribute('data-copy-command') || '';
            if (cmdText) {
                copyTextSafe(cmdText).then((ok) => {
                    if (ok) {
                        flashCopyButton(cdpCopyBtn);
                    } else {
                        vscode.postMessage({ command: 'copyText', text: cmdText, source: 'cdpGuideCommand' });
                        flashCopyButton(cdpCopyBtn);
                    }
                });
            }
            return;
        }

        // ── Updates & Release Check Actions ──
        if (target.closest('[data-action="checkForUpdates"]')) {
            setFeedback('updatesFeedback', strings.checkingUpdatesText);
            vscode.postMessage({ command: 'checkForUpdates', force: true });
            return;
        }
        if (target.closest('[data-action="applyPluginUpdate"]')) {
            setFeedback('updatesFeedback', strings.upgradingText);
            vscode.postMessage({ command: 'applyPluginUpdate' });
            return;
        }

        // ── External URL Open Action ──
        const extUrlEl = target.closest('[data-action="openExternalUrl"]');
        if (extUrlEl) {
            const targetUrl = extUrlEl.getAttribute('data-url') || extUrlEl.getAttribute('href') || '';
            if (targetUrl) {
                e.preventDefault();
                vscode.postMessage({ command: 'openExternalUrl', url: targetUrl });
            }
            return;
        }

        // ── Settings: Calendar Retention Save Button ──
        if (target.closest('#calendarRetentionSaveBtn')) {
            const calRetInput = byId('calendarRetentionInput');
            if (calRetInput) { commitAppSettingControl(calRetInput); }
            return;
        }

        // ── Calendar Controls ──
        for (const [cmd, attr, key, def] of [
            ['calendarFilterSource', 'data-cal-source', 'source', 'all'],
            ['calendarSetMetric', 'data-cal-metric', 'metric', 'tokens'],
            ['calendarSetPeriod', 'data-cal-period', 'period', 'daily'],
            ['calendarSetView', 'data-cal-view', 'view', 'heatmap'],
        ] as const) {
            const btn = target.closest('[data-action="' + cmd + '"]');
            if (btn) { vscode.postMessage({ command: cmd, [key]: btn.getAttribute(attr) || def }); return; }
        }
        if (target.closest('[data-cal-retry]')) { refreshBtn?.click(); return; }
        const calExportBtn = target.closest<HTMLButtonElement>('[data-action="calendarExportMarkdown"], [data-action="calendarExportCsv"], [data-action="calendarExportJson"]');
        if (calExportBtn) {
            if (calExportBtn.disabled) { return; }
            const exportPayload: Record<string, unknown> = { command: calExportBtn.dataset.action };
            // Capture the displayed source and range before either host can await a refresh.
            const scope = calExportBtn.closest<HTMLElement>('[data-surface-filter]') ?? calExportBtn;
            const { startDate, endDate, selectedDates, surfaceFilter } = scope.dataset;
            if (startDate) { exportPayload.startDate = startDate; }
            if (endDate) { exportPayload.endDate = endDate; }
            if (selectedDates !== undefined) { exportPayload.selectedDates = selectedDates.split(',').filter(Boolean); }
            if (surfaceFilter) { exportPayload.surfaceFilter = surfaceFilter; }
            if (scope.hasAttribute('data-cli-only')) { exportPayload.cliOnly = true; }
            const epoch = privacyOpSeq;
            const failed = () => { if (epoch === privacyOpSeq) { calendarExportFailed(calExportBtn); } };
            byId('calExportError')?.remove();
            sendBridgeOrPost(exportPayload, payload => {
                if (epoch !== privacyOpSeq) { return; }
                if (!payload || payload.ok === false || typeof payload.content !== 'string'
                    || !triggerClientDownload(payload.filename as string, payload.content, payload.mimeType as string)) { failed(); }
            }, failed);
            return;
        }

        // ── Calendar Two-Step Safe Clear History ──
        const calClearArmBtn = target.closest('[data-action="calendarClearArm"]');
        if (calClearArmBtn) {
            const confirmBar = byId('calClearConfirmBar');
            if (confirmBar) {
                const nextOpen = confirmBar.hidden;
                confirmBar.hidden = !nextOpen;
                calClearArmBtn.setAttribute('aria-expanded', String(nextOpen));
                if (nextOpen) { byId('cancelClearCalendarBtn')?.focus(); }
            }
            return;
        }
        if (target.closest('[data-action="calendarClearConfirm"]')) {
            const confirmBar2 = byId('calClearConfirmBar');
            const armBtn2 = byId('clearCalendarBtn');
            if (confirmBar2) { confirmBar2.hidden = true; }
            if (armBtn2) { armBtn2.setAttribute('aria-expanded', 'false'); }
            vscode.postMessage({ command: 'clearCalendarHistory' });
            return;
        }
        if (target.closest('[data-action="calendarClearCancel"]')) {
            const confirmBar3 = byId('calClearConfirmBar');
            const armBtn3 = byId('clearCalendarBtn');
            if (confirmBar3) { confirmBar3.hidden = true; }
            if (armBtn3) {
                armBtn3.setAttribute('aria-expanded', 'false');
                armBtn3.focus();
            }
            return;
        }

        const dayCell = target.closest('[data-action="calendarJumpDate"], [data-action="calendarSelectDate"], .cal-cell.has-data');
        if (dayCell) {
            const date = dayCell.getAttribute('data-cal-date') || '';
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { return; }
            const jump = dayCell.getAttribute('data-action') === 'calendarJumpDate';
            const next = !jump && byId('cal-detail-' + date)?.classList.contains('cal-detail-open') ? '' : date;
            if (next) {
                const kind = ['cal-cell', 'cal-hm-cell', 'cal-trend-day', 'cal-peak-chip'].find(c => dayCell.classList.contains(c));
                calendarOrigin = { selector: (kind ? '.' + kind : '[data-action="calendarJumpDate"]') + '[data-cal-date="' + date + '"]', y: window.scrollY };
            }
            const state = vscode.getState() || {};
            state.calendarSelectedDate = next;
            vscode.setState(state);
            cancelInitialScrollRestore();
            pendingCalendarReveal = next;
            const detailRendered = syncCalendarDay(next);
            if (!next && dayCell.closest('.cal-detail')) {
                const origin = calendarOrigin;
                calendarOrigin = undefined;
                const day = origin && document.querySelector<HTMLElement>(origin.selector);
                if (origin && day?.getClientRects().length) {
                    window.scrollTo?.(0, origin.y);
                    focusAfterTipDismiss(day);
                } else {
                    const sameDay = Array.from(document.querySelectorAll<HTMLElement>('button[data-cal-date="' + date + '"]:enabled'))
                        .find(el => el.getClientRects().length);
                    (sameDay || document.querySelector<HTMLElement>(calSourceSelector))?.focus();
                }
            }
            vscode.postMessage(jump
                ? { command: 'calendarJumpDate', date, year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) }
                : { command: 'calendarSelectDate', date: next || null, detailRendered });
            return;
        }

        // ── Remove Cached Account (opaque accountHandle preferred; legacy data-email fallback) ──
        const acctDelBtn = target.closest('.acct-delete-btn');
        if (acctDelBtn) {
            const acctHandle = (acctDelBtn.getAttribute('data-account-handle') || acctDelBtn.getAttribute('data-account-id') || '').trim();
            const email = (acctDelBtn.getAttribute('data-email') || '').trim();
            if (acctHandle || email) {
                const remMsg: Record<string, unknown> = { command: 'removeAccount' };
                if (acctHandle) {
                    remMsg.accountHandle = acctHandle;
                } else if (email) {
                    remMsg.email = email;
                }
                vscode.postMessage(remMsg);
            }
            return;
        }

        // ── Model Stats Error Toggle ──
        const errBtn = target.closest('#modelStatsErrToggle');
        if (errBtn) {
            const st = vscode.getState() || {};
            const wasOn = !!st.modelStatsShowErrors;
            st.modelStatsShowErrors = !wasOn;
            vscode.setState(st);
            errBtn.classList.toggle('is-off', wasOn);
            const cardsGrid = document.querySelector('.act-cards-grid');
            if (cardsGrid) {
                cardsGrid.classList.toggle('model-stats-show-errors', !wasOn);
            }
            return;
        }

        // ── Model Calls Scope Toggle (Today/Cycle vs All Retained) ──
        const rcScopeBtn = target.closest('[data-action="toggleRecentCallsScope"]');
        if (rcScopeBtn) {
            e.preventDefault();
            const nextScope = rcScopeBtn.getAttribute('data-rc-scope-value') === 'all' ? 'all' : 'today';
            const st = vscode.getState() || {};
            st.recentCallsScope = nextScope;
            vscode.setState(st);
            applyRecentCallsScope(nextScope);
            return;
        }

        // ── Quota Cap Pin / Unpin Baseline & agy usage Calibration ──
        const pinCapBtn = target.closest<HTMLButtonElement>(pinButtons);
        if (pinCapBtn) {
            const cmd = pinCapBtn.getAttribute('data-action');
            const pool = pinCapBtn.getAttribute('data-pool');
            const period = pinCapBtn.getAttribute('data-window');
            if (pinCapBtn.disabled || !pool || (period !== '5h' && period !== '7d')) { return; }
            pinCapBtn.disabled = true;
            const epoch = privacyOpSeq;
            const finish = (reply: Record<string, unknown> | null) => {
                if (epoch === privacyOpSeq) {
                    applyPinQuotaCapReply({ ...(reply ?? { ok: false }), action: cmd, pool, window: period });
                }
            };
            sendBridgeOrPost({ command: cmd, type: cmd, pool, window: period }, finish, () => finish(null), () => {
                applyPinBaselineState(pinCapBtn, cmd === 'pinQuotaCapBaseline');
                pinCapBtn.setAttribute('data-pin-pending', 'true');
            });
            return;
        }

        const calibrateAgyBtn = target.closest<HTMLButtonElement>('[data-action="calibrateAgyUsage"]');
        if (calibrateAgyBtn) {
            if (calibrateAgyBtn.disabled) { return; }
            checkingQuota = true;
            syncQuotaLabels();
            const seq = ++checkSequence;
            const epoch = privacyOpSeq;
            const finish = (payload: Record<string, unknown> | null) => {
                if (checkingQuota && seq === checkSequence && epoch === privacyOpSeq) { applyAgyCalibrateReply(payload); }
            };
            sendBridgeOrPost({ command: 'calibrateAgyUsage', type: 'calibrateAgyUsage' }, finish,
                () => finish(null), () => scheduleTimeout(() => finish(null), 15500));
            return;
        }

        // ── Model Calls Anomaly Filter Bar ──
        const gmAnomBtn = target.closest('[data-action="gmFilterAnomaly"]');
        if (gmAnomBtn) {
            const kind = gmAnomBtn.getAttribute('data-anomaly-kind') || 'all';
            const st = vscode.getState() || {};
            st.gmAnomalyFilter = kind;
            vscode.setState(st);
            applyGmAnomalyFilter(kind);
            return;
        }

        // ── Chat History actions ──
        const historyBtn = target.closest<HTMLButtonElement>('[data-history-action]');
        if (historyBtn) {
            if (historyBtn.disabled) { return; }
            vscode.postMessage({
                command: 'historyAction',
                action: historyBtn.getAttribute('data-history-action'),
                cascadeId: historyBtn.getAttribute('data-cascade-id') || '',
                uri: historyBtn.getAttribute('data-history-uri') || '',
            });
            return;
        }

        // ── Calendar Summary Toggle (Monthly / All-Time) ──
        const summaryBtn = target.closest('.cal-summary-btn');
        if (summaryBtn) {
            const mode = summaryBtn.getAttribute('data-summary-mode');
            const monthlyPane = byId('calSummaryMonthly');
            const alltimePane = byId('calSummaryAllTime');
            const toggleWrap = summaryBtn.closest('.cal-summary-toggle');
            if (toggleWrap) {
                const btns = toggleWrap.querySelectorAll('.cal-summary-btn');
                for (let sb = 0; sb < btns.length; sb++) { btns[sb].classList.remove('active'); }
                summaryBtn.classList.add('active');
            }
            if (monthlyPane && alltimePane) {
                if (mode === 'alltime') {
                    monthlyPane.style.display = 'none';
                    alltimePane.style.display = 'block';
                } else {
                    monthlyPane.style.display = 'block';
                    alltimePane.style.display = 'none';
                }
            }
            return;
        }

        // ── Month Navigation & Chart Jump Triggers ──
        const navBtn = target.closest('[data-cal-nav], .cal-nav-btn');
        if (navBtn) {
            const yr = navBtn.getAttribute('data-cal-year');
            const mo = navBtn.getAttribute('data-cal-month');
            if (yr && mo) {
                vscode.postMessage({ command: 'switchCalendarMonth', year: parseInt(yr, 10), month: parseInt(mo, 10) });
            }
            return;
        }
    });

    // ─── Unified Incremental DOM Patcher (VS Code messages + acm:snapshot) ───
    let lastHandledOverlayTabSeq = Number(savedState.lastHandledOverlayTabSeq) || 0;

    function maybeHandleOverlayTargetTab(snapshot: IncrementalUpdatePayload['snapshot'], preserveView = false): void {
        const req = snapshot && snapshot.meta && snapshot.meta.overlayTargetTab;
        if (!req || typeof req !== 'object') { return; }
        const seq = Number(req.seq);
        const rawTab = typeof req.tab === 'string' ? req.tab.trim() : '';
        if (!isFinite(seq) || seq <= 0 || !rawTab) { return; }
        if (seq <= lastHandledOverlayTabSeq) { return; }
        lastHandledOverlayTabSeq = seq;
        if (!preserveView) { switchTab(rawTab, false, false); }
        const st = vscode.getState() || {};
        st.lastHandledOverlayTabSeq = seq;
        vscode.setState(st);
    }

    const PATCH_SLOT_MAP: Readonly<Record<string, { tab: string; slot?: string; legacy?: string; unhide?: boolean }>> = {
        overview: { tab: 'overview' },
        requests: { tab: 'requests', slot: 'gm', legacy: 'gm' },
        gm: { tab: 'requests', slot: 'gm', legacy: 'gm' },
        gmdata: { tab: 'requests', slot: 'gm', legacy: 'gmdata' },
        'gm-data': { tab: 'requests', slot: 'gm', legacy: 'gmdata' },
        activity: { tab: 'requests', slot: 'activity', legacy: 'gmdata', unhide: true },
        sessions: { tab: 'sessions', slot: 'sessions', legacy: 'chats' },
        chats: { tab: 'sessions', slot: 'sessions', legacy: 'chats' },
        'chat-history': { tab: 'sessions', slot: 'sessions', legacy: 'chats' },
        context: { tab: 'context', slot: 'context' },
        usage: { tab: 'usage', slot: 'calendar', legacy: 'calendar' },
        calendar: { tab: 'usage', slot: 'calendar', legacy: 'calendar' },
        cost: { tab: 'usage', slot: 'pricing', legacy: 'pricing' },
        pricing: { tab: 'usage', slot: 'pricing', legacy: 'pricing' },
        quotas: { tab: 'quotas', slot: 'models', legacy: 'models' },
        models: { tab: 'quotas', slot: 'models', legacy: 'models' },
        profile: { tab: 'quotas', slot: 'profile', legacy: 'profile' },
        account: { tab: 'quotas', slot: 'profile', legacy: 'profile' },
        accounts: { tab: 'quotas', slot: 'profile', legacy: 'profile' },
        settings: { tab: 'settings' },
        about: { tab: 'about' },
    };

    function resolveIncrementalPatchTarget(key: string): { el: HTMLElement | null; slotKey: string; paneName: string; unhideWhenNonEmpty?: boolean } {
        const norm = key.toLowerCase();
        const entry = PATCH_SLOT_MAP[norm];
        if (!entry) {
            return { el: byId('tab-' + norm), slotKey: norm, paneName: norm };
        }
        const domTab = resolveDomTabId(entry.tab);
        const slotKey = entry.slot || domTab;
        if (entry.slot === 'activity') {
            const legacyAct = byId('slot-activity-legacy') || byId('slot-activity');
            if (legacyAct && !legacyAct.hasAttribute('data-req-kpi-slot')) {
                return { el: legacyAct, slotKey, paneName: domTab, unhideWhenNonEmpty: entry.unhide };
            }
        }
        const slotEl = entry.slot ? byId('slot-' + entry.slot) : null;
        if (slotEl) { return { el: slotEl, slotKey, paneName: domTab, unhideWhenNonEmpty: entry.unhide }; }
        const tabEl = byId('tab-' + domTab);
        if (tabEl && tabEl.classList?.contains('tab-pane')) {
            return { el: tabEl, slotKey, paneName: domTab };
        }
        const legacyEl = entry.legacy ? byId('tab-' + entry.legacy) : null;
        return { el: legacyEl || tabEl, slotKey, paneName: legacyEl ? entry.legacy! : domTab };
    }

    function patchNativeHudInPlace(hudHostEl: HTMLElement, nextNativeHud: string): void {
        if (!nextNativeHud.trim()) {
            hudHostEl.innerHTML = '';
            hudHostEl.setAttribute('data-hud-enabled', 'false');
            return;
        }
        const curBar = hudHostEl.querySelector<HTMLElement>('#nativeHudBar');
        if (!curBar || typeof document.createElement !== 'function') {
            hudHostEl.innerHTML = nextNativeHud;
            hudHostEl.setAttribute('data-hud-enabled', 'true');
            return;
        }
        const staging = document.createElement('div');
        staging.innerHTML = nextNativeHud;
        const nextBar = staging.querySelector<HTMLElement>('#nativeHudBar');
        if (!nextBar) {
            hudHostEl.innerHTML = nextNativeHud;
            hudHostEl.setAttribute('data-hud-enabled', 'true');
            return;
        }
        const nextChips = nextBar.querySelectorAll<HTMLElement>('.native-hud-metrics > [data-hud-metric]');
        const curChips = curBar.querySelectorAll<HTMLElement>('.native-hud-metrics > [data-hud-metric]');
        if (nextChips.length > 0 && nextChips.length === curChips.length) {
            const syncAttrs = (cur: HTMLElement, next: HTMLElement) => {
                for (const { name } of Array.from(cur.attributes || [])) {
                    if (name.startsWith('data-') && !next.hasAttribute(name)) { cur.removeAttribute(name); }
                }
                for (const { name, value } of Array.from(next.attributes || [])) {
                    if (name !== 'data-hud-expanded' && name !== 'hidden') { cur.setAttribute(name, value); }
                }
            };
            syncAttrs(curBar, nextBar);
            for (let i = 0; i < nextChips.length; i++) {
                const nc = nextChips[i];
                const cc = curChips[i];
                syncAttrs(cc, nc);
                if (cc.innerHTML !== nc.innerHTML) {
                    cc.innerHTML = nc.innerHTML;
                }
            }
            const nextDrawer = nextBar.querySelector<HTMLElement>('#nativeHudDrawer');
            const curDrawer = curBar.querySelector<HTMLElement>('#nativeHudDrawer');
            if (nextDrawer && curDrawer) {
                syncAttrs(curDrawer, nextDrawer);
                if (curDrawer.innerHTML !== nextDrawer.innerHTML) { curDrawer.innerHTML = nextDrawer.innerHTML; }
            }
            hudHostEl.setAttribute('data-hud-enabled', 'true');
            return;
        }
        hudHostEl.innerHTML = nextNativeHud;
        hudHostEl.setAttribute('data-hud-enabled', 'true');
    }

    const scrollableSelectors = ['.prc-edit-list', '.raw-json', '.act-timeline', '.details-body', '.cp-viewer', '.cp-card-body'];
    const scrollableSelector = scrollableSelectors.join(',');

    function applyIncrementalUpdate(msg: IncrementalUpdatePayload): void {
        if (!msg) { return; }
        const snap = msg.snapshot;
        if (msg.tabs || msg.privacyMasked !== undefined || snap?.privacyMasked !== undefined || snap?.displayPolicy !== undefined
            || msg.displayPolicy !== undefined || msg.displayLocalAvailable === false || snap?.displayLocalAvailable === false) {
            if (!acceptPrivacyUpdate({
                privacyMasked: msg.privacyMasked ?? snap?.privacyMasked,
                displayPolicy: msg.displayPolicy ?? snap?.displayPolicy,
                displayLocalAvailable: msg.displayLocalAvailable ?? snap?.displayLocalAvailable,
            })) { lastHandledSnapshotRef = null; return; }
        }
        const liveHoverTips = msg.showPanelHoverTooltips ?? extractShowPanelHoverTooltips(snap);
        if (typeof liveHoverTips === 'boolean' && !hoverPending) { applyHoverTipsPreference(liveHoverTips); }
        const liveSettings = snap?.data?.appSettings ?? snap?.appSettings ?? snap?.data?.settings ?? snap?.settings;
        appearance.sync(liveSettings ?? msg);
        palette.sync(msg.paletteView ?? snap?.data?.paletteView ?? snap?.paletteView);
        syncCurrencyControls(liveSettings ?? msg);
        if (!msg.tabs) {
            if (liveSettings) { syncMetricControls(liveSettings); }
            return;
        }
        const tabs = msg.tabs;
        // Only stage fragments from this verified host update, after the privacy check.
        function stageTab(tabHtml: string): DocumentFragment {
            const staging = document.createElement('template');
            staging.innerHTML = tabHtml;
            return staging.content;
        }
        const profile = tabs.profile ?? tabs.account ?? tabs.accounts;
        if (typeof profile === 'string' && profile !== lastTabHtmls.profile && accountHandle()) {
            if (stageTab(profile).querySelector('#profileBillingDayInput')?.getAttribute('data-account-handle') !== accountHandle()) {
                reviewRequestScope = true;
                purgeRevealedPrivacyData();
            }
        }
        const priorSubject = contextHandle();
        const changedTabKeys: string[] = [];
        let heatmapLeft: number | undefined;
        let eocChanged = false;
        const savedScrolls: { pane: HTMLElement; selector: string; index: number; top: number }[] = [];

        const patchedSlots = new Set<string>();
        const hasCanonicalRequests = typeof tabs.requests === 'string';
        const hasCanonicalGm = typeof tabs.gm === 'string';
        const hasCanonicalSessions = typeof tabs.sessions === 'string';
        const hasCanonicalUsage = typeof tabs.usage === 'string' && typeof tabs.calendar === 'string';
        const hasCanonicalQuotas = typeof tabs.quotas === 'string' && typeof tabs.models === 'string';
        for (const key in tabs) {
            if (!Object.prototype.hasOwnProperty.call(tabs, key)) { continue; }
            if (hasCanonicalRequests && (key === 'gm' || key === 'gmdata' || key === 'gm-data')) { continue; }
            if (!hasCanonicalRequests && hasCanonicalGm && (key === 'gmdata' || key === 'gm-data')) { continue; }
            if (hasCanonicalSessions && (key === 'chats' || key === 'chat-history')) { continue; }
            if (hasCanonicalUsage && key === 'usage') { continue; }
            if (hasCanonicalQuotas && key === 'quotas') { continue; }
            const tabHtml = tabs[key];
            if (typeof tabHtml !== 'string') { continue; }
            const resolved = resolveIncrementalPatchTarget(key);
            const pane = resolved.el;
            if (!pane || patchedSlots.has(resolved.slotKey)) { continue; }
            if (resolved.slotKey === 'sessions') { pendingSessions = undefined; }
            if (lastTabHtmls[resolved.slotKey] === tabHtml) { continue; }

            // Request rows are patched independently of the search control, even during IME composition.
            const inComposition = composingTarget && document.activeElement
                && typeof pane.contains === 'function' && pane.contains(document.activeElement);
            const isRequestPane = resolved.slotKey === 'gm' || resolved.slotKey === 'requests';
            if (inComposition && !isRequestPane && resolved.slotKey !== 'context') {
                if (resolved.slotKey === 'sessions' || resolved.slotKey === 'pricing') {
                    const staging = stageTab(tabHtml);
                    if (resolved.slotKey === 'sessions') {
                        pendingSessions = tabHtml;
                        const notice = staging.querySelector('[data-sx-notice]');
                        if (notice) { sessionsCtrl?.withhold(notice); }
                    } else {
                        // The month is outside the price editor. Withdraw it even during IME input.
                        const month = staging.querySelector('.prc-monthly-section');
                        pane.querySelector('.prc-monthly-section')?.remove();
                        if (month) { pane.querySelector('.prc-overview')?.prepend(month); }
                    }
                    delete lastTabHtmls[resolved.slotKey];
                }
                continue;
            }
            patchedSlots.add(resolved.slotKey);

            // Keyed v2 Context Tab in-place patcher (`context-treemap.ts`)
            if (resolved.slotKey === 'context' && contextTabCtrl) {
                if (contextTabCtrl.patchInPlace(tabHtml)) {
                    if (composingTarget instanceof Element && !composingTarget.isConnected) { composingTarget = null; }
                    lastTabHtmls[resolved.slotKey] = tabHtml;
                    changedTabKeys.push(resolved.paneName);
                } else {
                    // A later frame may revert to the version currently on screen.
                    delete lastTabHtmls[resolved.slotKey];
                }
                continue;
            }

            // Keyed v2 Requests Virtualizer in-place row updater (`requests-virtualizer.ts`)
            if (isRequestPane && requestsTabCtrl && pane.querySelector?.('.req-tab-root[data-requests-tab="v2"]')) {
                const maskedNow = isAccountMasked();
                const copyRegisterNow = appearance.settings.copyRegister;
                const usePatternsNow = appearance.settings.a11yPatternOverlay;
                const rawIsland = extractRawRequestsIsland(tabHtml);
                if (
                    rawIsland !== null
                    && currentRequestIsland
                    && currentRequestIsland.currency !== undefined
                    && lastRequestIslandState
                    && lastRequestIslandState.raw === rawIsland
                    && lastRequestIslandState.masked === maskedNow
                    && lastRequestIslandState.copyRegister === copyRegisterNow
                    && lastRequestIslandState.usePatterns === usePatternsNow
                ) {
                    lastTabHtmls[resolved.slotKey] = tabHtml;
                    continue;
                }
                const live = pane.querySelector<HTMLTemplateElement>('#acmRequestsRowsJson');
                let island: ReturnType<typeof parseRequestsIslandFromRoot> = null;
                let incomingText = '';
                const fastParsed = rawIsland !== null ? parseRequestsIslandJson(rawIsland) : null;
                if (fastParsed && fastParsed.currency !== undefined) {
                    island = fastParsed;
                    incomingText = rawIsland!;
                } else {
                    const staging = stageTab(tabHtml);
                    // Even during IME composition, a missing or invalid island revokes the old rows.
                    island = parseRequestsIslandFromRoot(staging);
                    const incoming = staging.querySelector<HTMLTemplateElement>('#acmRequestsRowsJson');
                    incomingText = island ? incoming?.content.textContent ?? '' : '';
                }
                currentRequestIsland = island;
                if (live?.content && live.content.textContent !== incomingText) {
                    live.content.textContent = incomingText;
                }
                lastRequestIslandState = island && incomingText && island.currency !== undefined
                    ? { raw: incomingText, masked: maskedNow, copyRegister: copyRegisterNow, usePatterns: usePatternsNow }
                    : null;
                requestsTabCtrl.updateRows(island?.rows ?? [], {
                    historyState: island ? island.historyState : 'unavailable',
                    currency: island?.currency,
                    privacyMasked: maskedNow,
                    copyRegister: copyRegisterNow,
                    usePatterns: usePatternsNow,
                    tariffs: island?.tariffs,
                });
                lastTabHtmls[resolved.slotKey] = tabHtml;
                changedTabKeys.push(resolved.paneName);
                continue;
            }

            if (inComposition) { continue; }
            if (isRequestPane) {
                requestsTabCtrl?.dispose();
                requestsTabCtrl = null;
                currentRequestIsland = null;
                lastRequestIslandState = null;
            }
            const isPricingSlot = resolved.slotKey === 'pricing';
            const isProfileSlot = resolved.slotKey === 'profile';
            const isOverviewSlot = resolved.slotKey === 'overview';
            const pricingDrafts = new Map<string, string>();
            const priceNotice = isPricingSlot && byId('pricingFeedback');
            const focusedPrice = isPricingSlot && document.activeElement?.classList.contains('pricing-input')
                ? priceKey(document.activeElement as HTMLInputElement) : '';
            if (isPricingSlot) {
                pane.querySelectorAll<HTMLInputElement>('.pricing-input').forEach((input) => {
                    if (input.value !== (input.getAttribute('data-original-value') || '')) {
                        pricingDrafts.set(priceKey(input), input.value);
                    }
                });
            }
            const activeEl = document.activeElement as HTMLElement | null;
            const focused = activeEl && pane.contains(activeEl) ? activeEl : null;
            const summary = focused?.tagName === 'SUMMARY' && !focused.id;
            const focusedId = summary ? focused.parentElement?.id : focused?.id;
            const dayFocus = resolved.slotKey === 'calendar' && focused?.dataset.calDate ? focused : null;
            const overviewFocus = isOverviewSlot && activeEl && pane.contains(activeEl)
                ? (activeEl.dataset ? activeEl.dataset.overviewFocus : undefined)
                : undefined;
            let savedHandoffPreview: { s: string; r: string; v: string; d: boolean; f: boolean } | null = null;
            if (isOverviewSlot) {
                const ob = pane.querySelector<HTMLElement>('#handoffV2PreviewBox');
                const ot = pane.querySelector<HTMLTextAreaElement>('#handoffV2PreviewText');
                if (ob && ot && !ob.hidden) {
                    savedHandoffPreview = {
                        s: ob.getAttribute('data-subject-cascade-id') || '',
                        r: ob.getAttribute('data-data-revision') || pane.querySelector('#previewHandoffV2Btn')?.getAttribute('data-data-revision') || '',
                        v: ot.value,
                        d: Boolean(ob.querySelector<HTMLButtonElement>('[data-action="copyHandoffPreviewText"]')?.disabled),
                        f: Boolean(activeEl && (activeEl === ot || ob.contains(activeEl))),
                    };
                }
            }
            const billingInput = isProfileSlot ? pane.querySelector<HTMLInputElement>('#profileBillingDayInput') : null;
            const billingDraft = billingInput && billingInput.value !== billingInput.defaultValue ? billingInput.value : null;
            const billingFocused = billingInput && billingInput === document.activeElement;
            const billingAccount = billingInput
                ? (billingInput.getAttribute('data-account-handle') || billingInput.getAttribute('data-account-id') || billingInput.getAttribute('data-email') || '')
                : '';
            const privacyFocused = isProfileSlot && document.activeElement && document.activeElement.id === 'privacyToggle';
            // Native toggle events are queued. Snapshot the actual disclosure before replacing
            // its node, even when polling wins the race with that event.
            const boundDetails = pane.querySelectorAll<HTMLDetailsElement>('details[id]');
            if (boundDetails.length) { saveDetails(boundDetails); }
            // Preserve only the subtree being replaced. A scroller in another
            // slot must not inherit this slot's offset when rows appear or vanish.
            if (resolved.slotKey === 'calendar') { heatmapLeft = pane.querySelector('.cal-heatmap-scroll')?.scrollLeft; }
            if (pane.querySelector(scrollableSelector)) {
                for (const selector of scrollableSelectors) {
                    pane.querySelectorAll<HTMLElement>(selector).forEach((el, index) => {
                        const top = el.scrollTop;
                        if (top > 0) { savedScrolls.push({ pane, selector, index, top }); }
                    });
                }
            }
            const oldEoc = pane.querySelector('.eoc-sentinel');
            const visibleEoc = oldEoc?.classList.contains('eoc-visible');
            if (resolved.slotKey === 'settings') {
                if (fxDraft && focusedId === 'customFxRateInput') { continue; }
                // Keep the live draft on malformed updates. Never reparse or cache a rejected fragment.
                if (key !== 'settings' || !patchPaletteSettings(pane, stageTab(tabHtml))) { continue; }
            } else {
                pane.innerHTML = tabHtml;
            }
            if (oldEoc || tabHtml.includes('eoc-sentinel')) { eocChanged = true; }
            if (visibleEoc) { restoreVisibleEoc(resolved.paneName); }
            if (isPricingSlot || focusedId) { restoreDetailsState(vscode.getState() || {}); }
            if (resolved.unhideWhenNonEmpty) {
                pane.hidden = !tabHtml.trim();
            }
            if (savedHandoffPreview) {
                const nb = pane.querySelector<HTMLElement>('#handoffV2PreviewBox');
                const nt = pane.querySelector<HTMLTextAreaElement>('#handoffV2PreviewText');
                const ns = nb?.getAttribute('data-subject-cascade-id') || '';
                const nr = nb?.getAttribute('data-data-revision') || pane.querySelector('#previewHandoffV2Btn')?.getAttribute('data-data-revision') || '';
                const sameSubject = !savedHandoffPreview.s || !ns || ns === savedHandoffPreview.s;
                const revChanged = Boolean(savedHandoffPreview.r && nr && nr !== savedHandoffPreview.r);
                if (nb && nt && sameSubject) {
                    const cb = nb.querySelector<HTMLButtonElement>('[data-action="copyHandoffPreviewText"]');
                    if (revChanged) {
                        handoffPreviewSeq++;
                        handoffPreviewPendingSeq = 0;
                        nt.value = strings.handoffStaleRevisionText;
                        nb.hidden = false;
                        if (cb) {
                            cb.disabled = true;
                            cb.setAttribute('data-handoff-stale', 'true');
                        }
                    } else {
                        nt.value = savedHandoffPreview.v;
                        if (savedHandoffPreview.r) { nb.setAttribute('data-data-revision', savedHandoffPreview.r); }
                        nb.hidden = false;
                        if (cb) { cb.disabled = savedHandoffPreview.d; }
                        if (savedHandoffPreview.f) { nt.focus?.({ preventScroll: true }); }
                    }
                } else if (savedHandoffPreview.s && ns && ns !== savedHandoffPreview.s) {
                    handoffPreviewSeq++;
                    handoffPreviewPendingSeq = 0;
                }
            }
            if (billingInput) {
                const nextBilling = pane.querySelector<HTMLInputElement>('#profileBillingDayInput');
                const nextBillingAccount = nextBilling
                    ? (nextBilling.getAttribute('data-account-handle') || nextBilling.getAttribute('data-account-id') || nextBilling.getAttribute('data-email') || '')
                    : '';
                if (nextBilling && nextBillingAccount === billingAccount) {
                    if (billingDraft !== null) { nextBilling.value = billingDraft; }
                    if (billingFocused) { nextBilling.focus({ preventScroll: true }); }
                }
            }
            if (privacyFocused) {
                const privBtn = pane.querySelector<HTMLElement>('#privacyToggle');
                if (privBtn) { privBtn.focus({ preventScroll: true }); }
            }
            if (overviewFocus) {
                const focusTarget = Array.from(pane.querySelectorAll<HTMLElement>('[data-overview-focus]')).find((el) => {
                    return el.dataset && el.dataset.overviewFocus === overviewFocus;
                });
                if (focusTarget) { focusTarget.focus({ preventScroll: true }); }
                else {
                    const overviewHeading = pane.querySelector<HTMLElement>('#overview-heading');
                    if (overviewHeading) { overviewHeading.focus({ preventScroll: true }); }
                }
            }
            if (priceNotice && priceNotice.textContent) { byId('pricingFeedback')?.replaceWith(priceNotice); }
            if (pricingDrafts.size || focusedPrice) {
                pane.querySelectorAll<HTMLInputElement>('.pricing-input').forEach((input) => {
                    const identity = priceKey(input);
                    const draft = pricingDrafts.get(identity);
                    if (draft !== undefined) { input.value = draft; }
                    if (focusedPrice === identity) { input.focus({ preventScroll: true }); }
                });
            }
            if (dayFocus) {
                const date = dayFocus.dataset.calDate;
                const next = Array.from(pane.querySelectorAll<HTMLElement>('button[data-cal-date]:enabled'))
                    .find(el => el.dataset.calDate === date && el.classList[0] === dayFocus.classList[0]);
                (next || pane.querySelector<HTMLElement>(calSourceSelector))?.focus({ preventScroll: true });
            }
            if (focusedId && (!document.activeElement || !pane.contains(document.activeElement))) {
                const owner = byId(focusedId);
                const restoredEl = summary ? owner?.querySelector<HTMLElement>('summary') : owner;
                if (restoredEl && pane.contains(restoredEl) && !restoredEl.hidden && typeof restoredEl.focus === 'function') {
                    focusAfterTipDismiss(restoredEl);
                }
            }
            lastTabHtmls[resolved.slotKey] = tabHtml;
            changedTabKeys.push(resolved.paneName);
        }
        if (changedTabKeys.includes('settings')) {
            confirmedLanguage = (byId('languagePreferenceSelect') as HTMLSelectElement | null)?.value ?? confirmedLanguage;
            syncCurrencyControls();
            appearance.syncControls();
            syncPaletteVisibility();
            applyHoverTipsPreference(areHoverTipsEnabled(), true);
            applyZoom(zoomLevel, false);
        }
        if (liveSettings || changedTabKeys.includes('settings') || typeof tabs.context === 'string') {
            syncMetricControls(liveSettings ?? {});
        }
        if (changedTabKeys.length > 0 && privacyRemaskState) {
            privacyRemaskState = '';
            privacyOpSeq++;
        }
        if (changedTabKeys.indexOf('models') >= 0 || changedTabKeys.indexOf('quotas') >= 0) {
            syncQuotaLabels();
        }
        ensureV2TabControllersMounted();

        // A visit is local to one authorized projection. Neither an old row index
        // nor a matching title can grant access to a newly selected subject.
        if (priorSubject !== contextHandle()) {
            const edit = metricPending.get('contextPctBasis');
            if (edit && metricBridge) { metricPending.delete('contextPctBasis'); }
            else if (edit) { edit.tab = ''; edit.next = undefined; }
            if (contextOrigin || sessionOrigin || locatedFrom) {
                clearVisits();
                persistentDrawer?.close({ restoreFocus: false });
            }
        } else if (contextOrigin && !hasRequest(contextOrigin.handle, contextOrigin.id)) {
            clearVisits();
            byId('ctxBackToContext')?.remove();
        } else {
            if (sessionOrigin && (!hasRequest(sessionOrigin.handle, sessionOrigin.id) || !byId('sx-return'))) {
                sessionOrigin = null;
            }
            if (locatedFrom && !hasRequest(locatedFrom.handle, locatedFrom.id)) { clearVisits(); }
        }
        if (!sessionOrigin) { byId('sx-return')?.remove(); }

        // Patch masthead context controls without disrupting an open <select> dropdown.
        const nextMasthead = typeof tabs.mastheadControls === 'string'
            ? tabs.mastheadControls
            : (typeof msg.mastheadControls === 'string' ? msg.mastheadControls : null);
        if (nextMasthead !== null && nextMasthead !== lastMastheadHtml) {
            const mhEl = byId('mastheadContextBar');
            const swEl = byId('conversationSwitcher');
            if (mhEl) {
                if (!swEl || document.activeElement !== swEl) {
                    mhEl.innerHTML = nextMasthead;
                    lastMastheadHtml = nextMasthead;
                } else {
                    const tmpMh = document.createElement('div');
                    tmpMh.innerHTML = nextMasthead;
                    const nextBadges = tmpMh.querySelector('.masthead-context-badges');
                    const curBadges = mhEl.querySelector('.masthead-context-badges');
                    if (nextBadges && curBadges && curBadges.innerHTML !== nextBadges.innerHTML) {
                        curBadges.innerHTML = nextBadges.innerHTML;
                    }
                    const nextLock = tmpMh.querySelector('#lockMainBtn');
                    const curLock = mhEl.querySelector('#lockMainBtn');
                    if (nextLock && curLock) {
                        curLock.className = nextLock.className;
                        curLock.setAttribute('aria-pressed', nextLock.getAttribute('aria-pressed') || 'false');
                        if (curLock.innerHTML !== nextLock.innerHTML) {
                            curLock.innerHTML = nextLock.innerHTML;
                        }
                    }
                }
            }
        }

        // Patch Native Ambient HUD in place without losing chip focus or expanded microdrawer state
        const nextNativeHud = typeof tabs.nativeHud === 'string'
            ? tabs.nativeHud
            : (typeof msg.nativeHud === 'string' ? msg.nativeHud : null);
        if (nextNativeHud !== null && nextNativeHud !== lastNativeHudHtml) {
            const hudHostEl = byId('nativeHudHost');
            if (hudHostEl) {
                patchNativeHudInPlace(hudHostEl, nextNativeHud);
                lastNativeHudHtml = nextNativeHud;
                applyNativeHudExpanded(getNativeHudExpanded());
                syncNativeHudVisibility();
            }
        }

        if (changedTabKeys.length) { restoreDetailsState(vscode.getState() || {}); }
        if (patchedSlots.has('overview') || patchedSlots.has('context')) {
            applyContextVizMode(getContextVizMode());
            renderLockedCtxDrawer();
        }
        for (const { pane, selector, index, top } of savedScrolls) {
            const el = pane.querySelectorAll<HTMLElement>(selector)[index];
            if (el) { el.scrollTop = top; }
        }

        if (msg.time) {
            const timeEl = document.querySelector('.update-time');
            if (timeEl) {
                const pausedEl = timeEl.querySelector('.paused-indicator');
                timeEl.textContent = '';
                if (pausedEl) { timeEl.appendChild(pausedEl); }
                timeEl.appendChild(document.createTextNode(' ' + msg.time));
            }
        }

        if (patchedSlots.has('calendar')) {
            const heatmap = document.querySelector('.cal-heatmap-scroll');
            if (heatmap && heatmapLeft !== undefined) { heatmap.scrollLeft = heatmapLeft; }
            syncCalendarDay((vscode.getState() || {}).calendarSelectedDate);
        }

        applyPrivacyMask();

        if (typeof tabs.accountPopover === 'string') {
            const popBody = byId('acctPopoverBody');
            const nextPopHtml = tabs.accountPopover || emptyAccountPopoverHtml;
            if (popBody && nextPopHtml !== lastAccountPopoverHtml) {
                popBody.innerHTML = nextPopHtml;
                lastAccountPopoverHtml = nextPopHtml;
            }
        }
        if (typeof tabs.accountPopoverHasReady === 'boolean' || typeof tabs.accountPopover === 'string') {
            const dotEl = document.querySelector('.acct-popover-dot');
            if (tabs.accountPopoverHasReady && !dotEl) {
                const trigEl = byId('acctPopoverTrigger');
                if (trigEl) {
                    const d = document.createElement('span');
                    d.className = 'acct-popover-dot';
                    trigEl.appendChild(d);
                }
            } else if (!tabs.accountPopoverHasReady) { dotEl?.remove(); }
        }

        if (msg.snapshot && typeof msg.snapshot.lockToMainAgent === 'boolean') {
            syncLockMainVisual(msg.snapshot.lockToMainAgent);
        }
        const liveCdpStatus = (msg.snapshot && msg.snapshot.data && msg.snapshot.data.cdpStatus)
            || (msg.snapshot && msg.snapshot.cdpStatus)
            || msg.cdpStatus
            || null;
        if (liveCdpStatus && typeof liveCdpStatus === 'object') {
            syncCdpStatusUi(liveCdpStatus);
        }
        const liveUpdateStatus = (msg.snapshot && msg.snapshot.data && msg.snapshot.data.updateStatus)
            || (msg.snapshot && msg.snapshot.updateStatus)
            || msg.updateStatus
            || null;
        if (liveUpdateStatus && typeof liveUpdateStatus === 'object') {
            syncUpdateStatusUi(liveUpdateStatus);
        }
        const lgr = (msg.snapshot?.data?.globalRules || msg.globalRules) as Record<string, unknown> | undefined;
        if (lgr && typeof lgr === 'object') {
            applyGlobalRulesUiState({
                path: typeof lgr.path === 'string' ? lgr.path : undefined,
                maskedPath: typeof lgr.maskedPath === 'string' ? lgr.maskedPath : undefined,
                exists: typeof lgr.exists === 'boolean' ? lgr.exists : undefined,
                sizeBytes: typeof lgr.sizeBytes === 'number' ? lgr.sizeBytes : undefined,
                tooLarge: typeof lgr.tooLarge === 'boolean' ? lgr.tooLarge : undefined,
                error: typeof lgr.error === 'string' ? lgr.error : '',
                setEditorValue: false,
            });
        }
        const las = (msg.snapshot?.data?.appSettings || msg.snapshot?.appSettings) as Record<string, unknown> | undefined;
        syncAppOnboardingBannerUi(las && typeof las === 'object' ? {
            dismissed: typeof las.appOnboardingDismissed === 'boolean' ? las.appOnboardingDismissed : undefined,
            topBarOn: typeof las.appTopBarEnabled === 'boolean' ? las.appTopBarEnabled : undefined,
            composerOn: typeof las.appComposerRingEnabled === 'boolean' ? las.appComposerRingEnabled : undefined,
            cdpState: typeof liveCdpStatus?.state === 'string' ? liveCdpStatus.state : undefined,
        } : undefined);
        // Apply the explicit member request before any passive overlay destination.
        const hadMemberRequest = Boolean(memberNavigation || awaitingMemberExit);
        finishMemberNavigation();
        if (msg.snapshot) {
            maybeHandleOverlayTargetTab(msg.snapshot, hadMemberRequest);
        }

        reanchorRichTipPopover();
        updateTabSlider();
        if (refreshBtn) { refreshBtn.classList.remove('spinning'); }
        if (eocChanged) { bindEocObserver(); }
        if (changedTabKeys.length) { raf(() => { initErrorOverflow(); }); }

        const errToggle2 = byId('modelStatsErrToggle');
        const cardsGrid2 = document.querySelector('.act-cards-grid');
        if ((vscode.getState() || {}).modelStatsShowErrors) {
            if (errToggle2) { errToggle2.classList.remove('is-off'); }
            if (cardsGrid2) { cardsGrid2.classList.add('model-stats-show-errors'); }
        } else {
            if (errToggle2) { errToggle2.classList.add('is-off'); }
            if (cardsGrid2) { cardsGrid2.classList.remove('model-stats-show-errors'); }
        }
        applyRecentCallsScope();
        armAgyCooldownButtonTimer();
    }

    // ─── Listen for verified extension & host-bridge tab/pricing messages ───
    addTrackedListener(window, 'message', (ev: Event) => {
        const event = ev as MessageEvent;
        const msg = extractTrustedHostMessage(event);
        if (!msg) { return; }
        if (msg.command === 'switchToTab' && typeof msg.tab === 'string' && msg.tab) {
            switchTab(msg.tab);
            if (typeof msg.requestId === 'number') {
                vscode.postMessage({ command: 'tabShown', requestId: msg.requestId });
            }
        } else if (msg && (msg.command === 'pricingSaved' || msg.command === 'pricingReset')) {
            if (msg.command === 'pricingReset') {
                for (const input of document.querySelectorAll<HTMLInputElement>('.pricing-input')) {
                    if (resetDrafts.get(priceKey(input)) === input.value) { input.value = input.defaultValue; }
                }
                resetDrafts.clear();
            }
            byId('pricingFeedback')?.setAttribute('role', 'status');
            flashFeedback('pricingFeedback', msg.command === 'pricingSaved' ? strings.savedText : strings.resetText, 2000);
        } else if (msg && msg.command === 'ctxtextResult') {
            const reqId = typeof msg.requestId === 'number' ? msg.requestId : -1;
            const pending = pendingCtxtextResolvers.get(reqId);
            if (pending) {
                pendingCtxtextResolvers.delete(reqId);
                if (msg.ok && msg.result && !isAccountMasked()) {
                    const r = msg.result as Record<string, unknown>;
                    const summaries = Array.isArray(r.mcpSummary)
                        ? (r.mcpSummary as Array<{ enabled?: boolean }>)
                        : null;
                    pending({
                        itemId: String(r.title || reqId),
                        title: typeof r.title === 'string' ? r.title : 'Context Item',
                        partitionKey: 'system',
                        tokens: 0,
                        shareOfLimitPct: 0,
                        redactedText: typeof r.pageText === 'string' ? r.pageText : undefined,
                        pageIndex: typeof r.pageIndex === 'number' ? r.pageIndex : 0,
                        mcpMetadata: summaries
                            ? {
                                  serverCount: summaries.length,
                                  enabledServerCount: summaries.filter((s) => s && s.enabled !== false).length,
                                  declaredToolCount: typeof r.declaredToolCount === 'number' ? r.declaredToolCount : summaries.length,
                                  rawBytes: typeof r.rawBytes === 'number' ? r.rawBytes : 0,
                                  estSchemaTokens: typeof r.estSchemaTokens === 'number' ? r.estSchemaTokens : 0,
                                  sourceKind: typeof r.metadataLabel === 'string' && r.metadataLabel ? r.metadataLabel : 'mcp_config.json',
                              }
                            : null,
                        transientImageDataUri: typeof r.dataUri === 'string' ? r.dataUri : null,
                        transientImageBytes: typeof r.byteLength === 'number' ? r.byteLength : null,
                        privacyMasked: isAccountMasked(),
                    });
                } else {
                    pending(null);
                }
            }
        } else if (msg && msg.command === 'updateTabs') {
            if (msg.snapshot && msg.snapshot === lastHandledSnapshotRef) { return; }
            if (msg.snapshot) { lastHandledSnapshotRef = msg.snapshot; }
            applyIncrementalUpdate(msg as IncrementalUpdatePayload);
        }
    });

    // ─── Listen for Antigravity App Sidecar custom snapshot events ───
    function extractShowPanelHoverTooltips(snap?: IncrementalUpdatePayload['snapshot']): boolean | undefined {
        if (!snap || typeof snap !== 'object') { return undefined; }
        const candidates = [
            snap.data?.appSettings?.showPanelHoverTooltips,
            snap.appSettings?.showPanelHoverTooltips,
            snap.data?.settings?.showPanelHoverTooltips,
            snap.settings?.showPanelHoverTooltips,
            snap.showPanelHoverTooltips,
        ];
        for (const candidate of candidates) {
            if (typeof candidate === 'boolean') {
                return candidate;
            }
        }
        return undefined;
    }

    addTrackedListener(window, 'acm:snapshot', (event: Event) => {
        if (!isTrustedSnapshotCustomEvent(event)) { return; }
        const customEv = event as CustomEvent;
        const detail = customEv && customEv.detail as Record<string, unknown> | undefined;
        if (!detail || typeof detail !== 'object') { return; }
        const snap = (detail.snapshot || detail) as IncrementalUpdatePayload['snapshot'];
        if (snap && snap === lastHandledSnapshotRef) { return; }
        if (snap && snap.tabs) {
            lastHandledSnapshotRef = snap;
            applyIncrementalUpdate({
                tabs: snap.tabs,
                time: snap.time || (typeof detail.time === 'string' ? detail.time : ''),
                snapshot: snap,
            });
        } else if (snap) {
            lastHandledSnapshotRef = snap;
            applyIncrementalUpdate({ snapshot: snap });
            maybeHandleOverlayTargetTab(snap);
        }
    });

    // ─── End-of-Content IntersectionObserver ───
    let _eocObserver: IntersectionObserver | null = null;
    function bindEocObserver(): void {
        if (typeof IntersectionObserver === 'undefined') { return; }
        if (_eocObserver) { _eocObserver.disconnect(); }
        _eocObserver ??= new IntersectionObserver((entries) => {
            for (let ei = 0; ei < entries.length; ei++) {
                const isVisible = entries[ei].isIntersecting;
                entries[ei].target.classList.toggle('eoc-visible', isVisible);
                if (!isVisible) {
                    entries[ei].target.classList.remove('eoc-no-transition');
                }
            }
        }, { rootMargin: '0px', threshold: 0.1 });
        const eocEls = document.querySelectorAll('.eoc-sentinel');
        for (let eoi = 0; eoi < eocEls.length; eoi++) {
            _eocObserver.observe(eocEls[eoi]);
        }
    }
    bindEocObserver();

    function unmount(): void {
        if (!isMounted) { return; }
        isMounted = false;
        clearVisits();
        hideRichTip(true);
        try { contextTabCtrl?.dispose(); contextTabCtrl = null; } catch { /* ignore */ }
        try { sessionsCtrl?.dispose(); sessionsCtrl = null; } catch { /* ignore */ }
        try { requestsTabCtrl?.dispose(); requestsTabCtrl = null; } catch { /* ignore */ }
        currentRequestIsland = null;
        try { singlePopoverMgr?.dispose(); singlePopoverMgr = null; } catch { /* ignore */ }
        try { persistentDrawer?.dispose(); persistentDrawer = null; } catch { /* ignore */ }
        appearance.dispose();
        palette.dispose();
        if (_eocObserver) {
            try { _eocObserver.disconnect(); } catch { /* ignore */ }
            _eocObserver = null;
        }
        activeTimers.forEach((timer) => {
            try {
                if (typeof clearTimeout === 'function') { clearTimeout(timer); }
            } catch { /* ignore */ }
        });
        activeTimers.clear();
        for (let i = cleanups.length - 1; i >= 0; i--) {
            try { cleanups[i](); } catch { /* ignore */ }
        }
        cleanups.length = 0;
        if (win.__ACM_WEBVIEW_CLIENT__ && win.__ACM_WEBVIEW_CLIENT__.buildId === buildId) {
            try { delete win.__ACM_WEBVIEW_CLIENT__; } catch { win.__ACM_WEBVIEW_CLIENT__ = undefined; }
        }
    }

    const handle: WebviewClientRuntimeHandle = {
        installed: true,
        reused: false,
        buildId,
        unmount,
        getStatus: () => ({
            buildId,
            activeTab,
            activeAnchor,
            viewLang: currentViewLang,
            privacyMasked: isAccountMasked(),
            mounted: isMounted,
            drawerOpen: persistentDrawer?.isOpen() ?? false,
            effectiveTheme: appearance.effectiveTheme,
        }),
    };
    win.__ACM_WEBVIEW_CLIENT__ = handle;

    vscode.postMessage({ command: 'panelReady', ...(bridge?.surface === 'vscode' ? { canonicalTabs: true } : {}) });
    return handle;
}

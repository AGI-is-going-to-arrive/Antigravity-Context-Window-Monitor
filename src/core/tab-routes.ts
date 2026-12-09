/**
 * Canonical 7-Tab + `about` Superset Router & Focus Fallback Resolver (`D10`, `D14`, `CC-54`).
 *
 * Resolves all `62 × 3 = 186` bare (`key`), hash (`#key`), and legacy tab-prefixed (`#tab-key`)
 * route spellings across the 7 primary tabs (`overview`, `requests`, `sessions`, `context`,
 * `usage`, `quotas`, `settings`) plus the topbar `about` utility view, preserving 100% of
 * v1.18.4 deep-links, `command:antigravity-context-monitor.showDetails` arguments, and card anchors.
 */

export const CANONICAL_TAB_IDS = [
    'overview',
    'requests',
    'sessions',
    'context',
    'usage',
    'quotas',
    'settings',
] as const;

export type CanonicalTabId = (typeof CANONICAL_TAB_IDS)[number];
export type UtilityViewId = 'about';
export type CanonicalRouteTabId = CanonicalTabId | UtilityViewId;

export interface CanonicalTabMeta {
    readonly id: CanonicalTabId;
    readonly glossaryKey:
        | 'nav.overview'
        | 'nav.requests'
        | 'nav.sessions'
        | 'nav.context'
        | 'nav.usage'
        | 'nav.quotas'
        | 'nav.settings';
    readonly wideZh: string;
    readonly wideEn: string;
    /** Compact `<= 640px` (`360×800` `AUX_PANE`) short label (`0` horizontal overflow). */
    readonly shortZh: string;
    readonly shortEn: string;
}

export const CANONICAL_TABS: readonly CanonicalTabMeta[] = [
    { id: 'overview', glossaryKey: 'nav.overview', wideZh: '概览', wideEn: 'Overview', shortZh: '概览', shortEn: 'Home' },
    { id: 'requests', glossaryKey: 'nav.requests', wideZh: '请求', wideEn: 'Requests', shortZh: '请求', shortEn: 'Calls' },
    { id: 'sessions', glossaryKey: 'nav.sessions', wideZh: '会话', wideEn: 'Sessions', shortZh: '会话', shortEn: 'Chats' },
    { id: 'context', glossaryKey: 'nav.context', wideZh: '上下文', wideEn: 'Context', shortZh: '空间', shortEn: 'Ctx' },
    { id: 'usage', glossaryKey: 'nav.usage', wideZh: '用量与费用', wideEn: 'Usage & Cost', shortZh: '用量', shortEn: 'Usage' },
    { id: 'quotas', glossaryKey: 'nav.quotas', wideZh: '配额', wideEn: 'Quotas', shortZh: '配额', shortEn: 'Quota' },
    { id: 'settings', glossaryKey: 'nav.settings', wideZh: '设置', wideEn: 'Settings', shortZh: '设置', shortEn: 'Prefs' },
] as const;

export interface TabRouteTarget {
    readonly tab: CanonicalRouteTabId;
    readonly anchor: string | null;
}

/**
 * Complete 62-key superset route table (`prototype-v2-full.html:2634-2697` & `PRD.md` §3.2).
 * Every key resolves identically across bare (`key`), `#key`, and `#tab-key` (`62 × 3 = 186`).
 */
export const ROUTE_MAP: Readonly<Record<string, TabRouteTarget>> = {
    'overview':                 { tab: 'overview', anchor: null },
    'home':                     { tab: 'overview', anchor: null },
    'summary':                  { tab: 'overview', anchor: null },
    'dashboard':                { tab: 'overview', anchor: null },
    'overview-context-heading': { tab: 'overview', anchor: 'overview-context-heading' },
    'swarm-inspection-banner':  { tab: 'overview', anchor: 'swarm-inspection-banner' },
    'requests':                 { tab: 'requests', anchor: null },
    'gm':                       { tab: 'requests', anchor: null },
    'gmdata':                   { tab: 'requests', anchor: null },
    'gm-data':                  { tab: 'requests', anchor: null },
    'activity':                 { tab: 'requests', anchor: 'req-ledger-heading' },
    'slot-activity':            { tab: 'requests', anchor: 'req-ledger-heading' },
    'req-ledger-heading':       { tab: 'requests', anchor: 'req-ledger-heading' },
    'calls':                    { tab: 'requests', anchor: null },
    'ledger':                   { tab: 'requests', anchor: null },
    'model-calls':              { tab: 'requests', anchor: null },
    'timeline':                 { tab: 'requests', anchor: null },
    'sessions':                 { tab: 'sessions', anchor: null },
    'chats':                    { tab: 'sessions', anchor: null },
    'chat-history':             { tab: 'sessions', anchor: null },
    'history':                  { tab: 'sessions', anchor: null },
    'swarm':                    { tab: 'sessions', anchor: null },
    'conversations':            { tab: 'sessions', anchor: null },
    'context':                  { tab: 'context', anchor: null },
    'breakdown':                { tab: 'context', anchor: null },
    'ctx':                      { tab: 'context', anchor: null },
    'intel':                    { tab: 'context', anchor: null },
    'context-intel':            { tab: 'context', anchor: null },
    'anatomy':                  { tab: 'context', anchor: null },
    'usage':                    { tab: 'usage', anchor: null },
    'calendar':                 { tab: 'usage', anchor: null },
    'cost':                     { tab: 'usage', anchor: 'slot-pricing' },
    'pricing':                  { tab: 'usage', anchor: 'slot-pricing' },
    'slot-pricing':             { tab: 'usage', anchor: 'slot-pricing' },
    'heatmap':                  { tab: 'usage', anchor: null },
    'quotas':                   { tab: 'quotas', anchor: null },
    'quota':                    { tab: 'quotas', anchor: null },
    'allowance':                { tab: 'quotas', anchor: null },
    'models':                   { tab: 'quotas', anchor: 'model-quota-heading' },
    'profile':                  { tab: 'quotas', anchor: 'slot-profile' },
    'account':                  { tab: 'quotas', anchor: 'slot-profile' },
    'accounts':                 { tab: 'quotas', anchor: 'slot-profile' },
    'slot-profile':             { tab: 'quotas', anchor: 'slot-profile' },
    'model-quota-heading':      { tab: 'quotas', anchor: 'model-quota-heading' },
    'profilebillingdayinput':   { tab: 'quotas', anchor: 'profileBillingDayInput' },
    'settings':                 { tab: 'settings', anchor: null },
    'prefs':                    { tab: 'settings', anchor: null },
    'updates':                  { tab: 'settings', anchor: 'updatesSettingsCard' },
    'aboutupdatessection':      { tab: 'settings', anchor: 'updatesSettingsCard' },
    'updatessettingscard':      { tab: 'settings', anchor: 'updatesSettingsCard' },
    'cdp':                      { tab: 'settings', anchor: 'settings-cdp-card' },
    'settings-cdp-card':        { tab: 'settings', anchor: 'settings-cdp-card' },
    'appoverlayscard':          { tab: 'settings', anchor: 'settings-cdp-card' },
    'rules':                    { tab: 'settings', anchor: 'globalRulesCard' },
    'global-rules':             { tab: 'settings', anchor: 'globalRulesCard' },
    'globalrulescard':          { tab: 'settings', anchor: 'globalRulesCard' },
    'backup':                   { tab: 'settings', anchor: 'storageHealthCard' },
    'storage-health-card':      { tab: 'settings', anchor: 'storageHealthCard' },
    'storagehealthcard':        { tab: 'settings', anchor: 'storageHealthCard' },
    'quotanotifyinput':         { tab: 'settings', anchor: 'quotaNotifyInput' },
    'about':                    { tab: 'about', anchor: null },
    'info':                     { tab: 'about', anchor: null },
} as const;

export const LEGACY_V1_TAB_ALIASES: readonly string[] = [
    'gm',
    'gmdata',
    'gm-data',
    'activity',
    'slot-activity',
    'history',
    'chat-history',
    'calendar',
    'pricing',
    'slot-pricing',
    'models',
    'profile',
    'account',
    'accounts',
    'slot-profile',
    'aboutUpdatesSection',
    'appOverlaysCard',
    'info',
] as const;

export const FOCUSABLE_ROUTE_ANCHORS: readonly string[] = [
    'overview-context-heading',
    'swarm-inspection-banner',
    'req-ledger-heading',
    'slot-pricing',
    'model-quota-heading',
    'slot-profile',
    'profileBillingDayInput',
    'updatesSettingsCard',
    'settings-cdp-card',
    'globalRulesCard',
    'storageHealthCard',
    'quotaNotifyInput',
] as const;

export interface ResolvedTabRoute extends TabRouteTarget {
    readonly normalizedKey: string;
    readonly isKnownRoute: boolean;
}

export function normalizeRouteKey(raw: string | null | undefined): string {
    if (!raw) {
        return '';
    }
    return String(raw)
        .trim()
        .replace(/^[#/]+/, '')
        .replace(/^tab-/i, '')
        .toLowerCase();
}

export function resolveTabRoute(raw: string | null | undefined): ResolvedTabRoute {
    const normalizedKey = normalizeRouteKey(raw);
    if (!normalizedKey) {
        return { tab: 'overview', anchor: null, normalizedKey: 'overview', isKnownRoute: false };
    }
    if (Object.prototype.hasOwnProperty.call(ROUTE_MAP, normalizedKey)) {
        const hit = ROUTE_MAP[normalizedKey];
        return {
            tab: hit.tab,
            anchor: hit.anchor,
            normalizedKey,
            isKnownRoute: true,
        };
    }
    return { tab: 'overview', anchor: null, normalizedKey, isKnownRoute: false };
}

export function isCanonicalTabId(value: unknown): value is CanonicalTabId {
    return typeof value === 'string' && (CANONICAL_TAB_IDS as readonly string[]).includes(value);
}

export interface RouteFocusDomState {
    /** True when 0 active/retained conversations exist (`D14` empty-session state). */
    readonly isEmptySession?: boolean;
    /** True when a parallel helper (`inspectedMemberId !== null`) is currently inspected (`D10`). */
    readonly isWorkerInspected?: boolean;
    /** Live DOM existence probe (`id => Boolean(document.getElementById(id))`). */
    readonly hasElement: (elementId: string) => boolean;
}

export interface ResolvedRouteFocus {
    readonly tab: CanonicalRouteTabId;
    /** Element ID to focus (without `#`), or `null` if no focusable fallback exists in DOM. */
    readonly focusElementId: string | null;
    readonly usedFallback: 'none' | 'lockRootBtn' | 'ovRestoreSessionsBtn' | 'tabPaneRoot';
}

/**
 * Deterministically resolves the post-navigation focus element ID with zero exceptions:
 * - `D10`: `#swarm-inspection-banner` routes to `tab: 'overview'` and focuses `#swarm-inspection-banner`
 *   when a worker is currently inspected; when no worker is inspected, falls back to `#lockRootBtn`
 *   in the global masthead!
 * - `D14`: In `0`-session empty states where deep card/heading anchors are absent, switches to
 *   `route.tab` cleanly without throwing and focuses `#ovRestoreSessionsBtn` on `overview` (when
 *   present) or the active tab pane root (`#tab-<id>`).
 */
export function resolveRouteFocusTarget(
    rawOrRoute: string | TabRouteTarget | null | undefined,
    domState: RouteFocusDomState,
): ResolvedRouteFocus {
    const route: TabRouteTarget =
        typeof rawOrRoute === 'string' || rawOrRoute == null
            ? resolveTabRoute(rawOrRoute)
            : rawOrRoute;
    const { tab, anchor } = route;

    // D10: #swarm-inspection-banner -> #lockRootBtn deterministic fallback
    if (anchor === 'swarm-inspection-banner') {
        if (domState.isWorkerInspected && domState.hasElement('swarm-inspection-banner')) {
            return { tab, focusElementId: 'swarm-inspection-banner', usedFallback: 'none' };
        }
        if (domState.hasElement('lockRootBtn')) {
            return { tab, focusElementId: 'lockRootBtn', usedFallback: 'lockRootBtn' };
        }
    }

    // Normal anchor present in DOM
    if (anchor && domState.hasElement(anchor)) {
        return { tab, focusElementId: anchor, usedFallback: 'none' };
    }

    // D14: 0-session empty state fallback -> #ovRestoreSessionsBtn on Overview, else pane root
    if (domState.isEmptySession && tab === 'overview' && domState.hasElement('ovRestoreSessionsBtn')) {
        return {
            tab,
            focusElementId: 'ovRestoreSessionsBtn',
            usedFallback: 'ovRestoreSessionsBtn',
        };
    }

    const paneHeadingCandidates = [
        `tab-${tab}-heading`,
        `tab-${tab}`,
    ];
    for (const candidate of paneHeadingCandidates) {
        if (domState.hasElement(candidate)) {
            return { tab, focusElementId: candidate, usedFallback: 'tabPaneRoot' };
        }
    }

    return { tab, focusElementId: null, usedFallback: 'tabPaneRoot' };
}

export interface RouteSpellingCase {
    readonly baseKey: string;
    readonly spelling: string;
    readonly expected: TabRouteTarget;
}

/** Generates all `62 × 3 = 186` canonical route spellings (`key`, `#key`, `#tab-key`). */
export function listAll186RouteSpellings(): readonly RouteSpellingCase[] {
    const out: RouteSpellingCase[] = [];
    for (const [baseKey, expected] of Object.entries(ROUTE_MAP)) {
        out.push({ baseKey, spelling: baseKey, expected });
        out.push({ baseKey, spelling: `#${baseKey}`, expected });
        out.push({ baseKey, spelling: `#tab-${baseKey}`, expected });
    }
    return out;
}

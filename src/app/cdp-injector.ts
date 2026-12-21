/**
 * Opt-In CDP Ambient Overlay Injector & Pure-Node RFC 6455 WebSocket Client.
 *
 * Critical Compliance & Security Guarantees:
 * - ZERO modification of Antigravity App binaries, `app.asar`, `Info.plist`, or `codesign`.
 * - Strictly opt-in: both `appComposerRingEnabled` and `appTopBarEnabled` default to `false`.
 *   While disabled, performs zero CDP discovery, zero socket connections, and zero script evaluations.
 * - Zero external npm dependencies (uses Node built-ins only: `http`, `net`, `crypto`, `fs`, `os`, `path`).
 * - Strictly loopback-only (`127.0.0.1` / `localhost` / `::1`) for CDP discovery, target filtering,
 *   WebSocket attachment, and the authenticated overlay action bridge (256-bit `X-Monitor-Token` +
 *   strict `Origin` validation).
 */

import * as crypto from 'crypto';
import * as http from 'http';
import type * as net from 'net';
import {
    discoverDevToolsActivePort,
    isAuthorizedCdpBrowserSession,
    isCdpWebSocketAtPort,
    inspectAntigravityHostProcessAsync,
    resolveDevToolsActivePortPaths,
    type DevToolsActivePortInfo,
    type HostProcessInspectionResult,
} from './cdp-discovery';
export {
    isAuthorizedCdpBrowserSession,
    discoverDevToolsActivePort,
    inspectAntigravityHostProcess,
    inspectAntigravityHostProcessAsync,
    parseAntigravityHostCommandLine,
    parseDevToolsActivePortContent,
    resolveDevToolsActivePortPaths,
    type DevToolsActivePortInfo,
    type DevToolsPortDiscoveryOptions,
    type HostProcessInspectionResult,
    type InspectHostProcessOptions,
    type InspectHostProcessAsyncOptions,
    type ProcessTableEntry,
} from './cdp-discovery';
import { getSafeCdpLaunchCommand, inspectCdpLauncher } from './cdp-launcher';
import {
    CDP_ACTION_BINDING_NAME,
    CDP_OVERLAY_BUILD_ID,
    buildOverlayActionReceiptScript,
    buildOverlayBootstrapScript,
    buildOverlayUnmountScript,
    overlayPaint,
    safeJsonForScript,
    buildOverlayUpdateScript,
    type CdpOverlayActionReceipt,
} from './cdp-overlay-assets';
import { ROUTE_MAP } from '../core/tab-routes';
import {
    poolQuotaPct, selectOverlayQuota, selectTopBarQuota, validOverlayOptions, validQuotaPct,
    validTopBarQuotaWire, type CompactOverlayOptions, type TopBarQuotaWire,
} from '../client/browser/cdp-overlay-types';
import type { CdpOverlayBridgeAuth } from '../client/browser/cdp-overlay-bridge';
import type {
    CacheProviderModel,
    CopyRegister,
    EffectiveThemeId,
    EmpiricalCacheBand,
} from '../core/v2-schemas';
import type {
    CdpConnectionState,
    CdpDiagnosticCode,
    CdpLauncherStatus,
    CdpFocusAck,
    CdpOverlayBridgeAction,
    CdpOverlayBridgeActionCommand,
    CdpOverlayPayload,
    CdpOverlayTargetTab,
    CdpOverlayToggles,
    CdpPlatformGuide,
    CdpStatus,
} from './sidecar-types';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_WS_FRAME_BYTES = 16 * 1024 * 1024;
const MAX_TARGETS_BODY_BYTES = 2 * 1024 * 1024;
const MAX_BRIDGE_BODY_BYTES = 16 * 1024;
const DEFAULT_CDP_TIMEOUT_MS = 5_000;
const DEFAULT_RECONNECT_BACKOFF_MS = 15_000;
const DEFAULT_FAST_RECOVER_BACKOFF_MS = 2_500;
const WINDOWS_HOST_PROBE_TTL_MS = 30_000;

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const overlayMethods = new Set([
    'Page.enable',
    'Page.getFrameTree',
    'Runtime.addBinding',
    'Runtime.enable',
    'Runtime.evaluate',
]);
const overlayEvents = new Set([
    'Page.frameNavigated', 'Inspector.detached', 'Target.detachedFromTarget',
    'Runtime.executionContextCreated', 'Runtime.executionContextDestroyed',
    'Runtime.executionContextsCleared', 'Runtime.bindingCalled',
]);
export const ALLOWED_CDP_METHODS: ReadonlySet<string> = new Set(overlayMethods);
const overlayAuthority = Symbol('internal overlay');
const pendingOverlayExpressions = new WeakMap<CdpClientLike, string>();

function forbiddenOverlayCall(): Error {
    return Object.assign(new Error('CDP operation not permitted'), { code: 'ECDPFORBIDDENMETHOD' });
}
const ALLOWED_BRIDGE_COMMANDS = new Set<CdpOverlayBridgeActionCommand>([
    'openPanel',
    'refresh',
    'togglePause',
    'focusConversation',
]);
/** Aligned with `SAFE_CASCADE_ID_RE` in `sidecar-runtime.ts` (accepts UUIDs and safe cascade IDs; rejects HTML/control chars). */
const OVERLAY_CONVERSATION_ID_RE = /^[a-zA-Z0-9_-]{4,128}$/;
export const WORKER_MEMBER_HANDLE_RE = /^w\d{1,4}$/;

export const CDP_OVERLAY_ENVELOPE_HARD_LIMIT_EXCLUSIVE = 1843;
export const CDP_OVERLAY_ENVELOPE_SOFT_TARGET_BYTES = 1800;
export const CDP_COMPACT_FALLBACK_MAX_BYTES = 640;

/**
 * Full 7-tab v2 + legacy v1 alias CDP `openPanel` target tab allowlist (§5.1, §7.1).
 * Covers all 7 canonical v2 tabs (`overview`, `requests`, `sessions`, `context`,
 * `usage`, `quotas`, `settings`), `about`, and every historical v1 tab/route alias.
 */
export type CdpOverlayTargetTabAlias =
    | CdpOverlayTargetTab
    | 'requests'
    | 'context'
    | 'quotas'
    | 'quota'
    | 'gmdata'
    | 'gm-data'
    | 'activity'
    | 'slot-activity'
    | 'calls'
    | 'ledger'
    | 'model-calls'
    | 'timeline'
    | 'chats'
    | 'chat-history'
    | 'history'
    | 'swarm'
    | 'conversations'
    | 'breakdown'
    | 'ctx'
    | 'intel'
    | 'context-intel'
    | 'anatomy'
    | 'usage'
    | 'pricing'
    | 'slot-pricing'
    | 'heatmap'
    | 'allowance'
    | 'profile'
    | 'account'
    | 'slot-profile'
    | 'home'
    | 'summary'
    | 'dashboard'
    | 'prefs'
    | 'updates'
    | 'cdp'
    | 'rules'
    | 'global-rules'
    | 'backup'
    | 'about'
    | 'info';

export const ALLOWED_OVERLAY_TARGET_TABS: ReadonlySet<CdpOverlayTargetTabAlias> = new Set<CdpOverlayTargetTabAlias>([
    'overview',
    'requests',
    'sessions',
    'context',
    'usage',
    'quotas',
    'settings',
    'about',
    'gm',
    'gmdata',
    'gm-data',
    'activity',
    'chats',
    'chat-history',
    'cost',
    'pricing',
    'calendar',
    'models',
    'profile',
    'account',
    'accounts',
    ...(Object.keys(ROUTE_MAP) as CdpOverlayTargetTabAlias[]),
]);

export function parseOverlayTargetTab(raw: unknown): CdpOverlayTargetTabAlias | undefined {
    if (typeof raw !== 'string') { return undefined; }
    const trimmed = raw.trim().toLowerCase().replace(/^#(?:tab-)?/, '') as CdpOverlayTargetTabAlias;
    return ALLOWED_OVERLAY_TARGET_TABS.has(trimmed) ? trimmed : undefined;
}

export function parseOverlayConversationId(raw: unknown): string | null | undefined {
    if (raw === null) { return null; }
    if (typeof raw !== 'string') { return undefined; }
    const trimmed = raw.trim();
    return OVERLAY_CONVERSATION_ID_RE.test(trimmed) ? trimmed : undefined;
}

// ─── Whole-Envelope `< 1,843 B` Serializer & Discriminated Compact Fallback ──

export interface CdpOverlayCompactBaseFields extends CompactOverlayOptions {
    readonly compactFallback: true;
    readonly effectiveTheme: EffectiveThemeId;
    readonly a11yPatternOverlay: boolean;
    readonly privacyMasked: boolean;
    readonly contextPct: number | null;
    readonly contextSeverity: 'normal' | 'warning' | 'critical' | 'overflow' | 'unavailable';
    readonly quotaPrimaryPct: number | null;
    readonly quotaUsedPct: number | null;
    readonly quotaDir: 'remaining' | 'used';
    readonly compactionCount?: number;
    readonly language?: 'en' | 'zh' | 'both';
    readonly copyRegister?: CopyRegister;
}

export type CdpOverlayCompactFallbackEnvelope = CdpOverlayCompactBaseFields & Readonly<CdpOverlayBridgeAuth>;

export interface CdpOverlaySwarmWorkerWire {
    readonly memberHandle: string;
    readonly name: string;
    readonly modelShort: string;
    readonly state: 'working' | 'waiting' | 'stopped' | 'killed' | 'error';
    readonly ctxPct: number | null;
    readonly costText?: string;
    readonly isInspected?: boolean;
}

export interface CdpOverlayV2Extension {
    readonly handleGen: number;
    readonly topBarDensity: 'detailed' | 'minimal';
    readonly topBarCostScope: 'today' | 'session';
    readonly effectiveTheme: EffectiveThemeId;
    readonly a11yPatternOverlay: boolean;
    readonly copyRegister: CopyRegister;
    readonly contextWarnPct: number;
    readonly contextCriticalPct: number;
    readonly cacheState: {
        readonly providerModel: CacheProviderModel;
        readonly band: EmpiricalCacheBand;
        readonly lastHitPct: number | null;
        readonly idleSec: number | null;
        readonly remSec: number | null;
    };
    readonly contextMini: {
        readonly basis: 'compaction' | 'native';
        readonly headroomTurns: number | null;
        readonly longCtx200kRefPct: number | null;
        readonly billingTierPct: number | null;
        readonly compactionPct: number | null;
        readonly partsPct: readonly [number, number, number, number, number, number, number, number];
        readonly top3: readonly { readonly label: string; readonly slot: 1 | 2 | 3 | 4 | 5 | 6 | 7; readonly tokK: number }[];
    } | null;
    readonly quotaPace: {
        readonly dir: 'remaining' | 'used';
        readonly primaryPct: number;
        readonly usedPct: number;
        readonly elapsedPct: number;
        readonly paceDeltaPct: number;
        readonly win: '5h' | '7d';
        readonly resetText: string;
        readonly wholeText?: string;
    } | null;
    readonly recentCallsSparkline: readonly (readonly [number | null, number | null, number | null, 0 | 1])[];
    readonly swarmWorkers: readonly CdpOverlaySwarmWorkerWire[];
    readonly omittedWorkerCount: number;
    readonly lastWaterfallMs?: readonly [number | null, number | null, number | null, number | null, number | null] | null;
    readonly handoffBriefText?: string;
}

export type CdpOverlayExtendedPayload = CdpOverlayPayload & {
    tq?: TopBarQuotaWire;
    tqv?: string;
    showPanelHoverTooltips?: boolean;
    v2?: CdpOverlayV2Extension;
    effectiveTheme?: EffectiveThemeId;
    a11yPatternOverlay?: boolean;
    copyRegister?: CopyRegister;
    topBarDensity?: 'detailed' | 'minimal';
    cdpTopBarDensity?: 'detailed' | 'minimal';
    topBarCostScope?: 'today' | 'session';
    composerRingSize?: 'compact' | 'normal' | 'large' | 'xlarge';
};

export type CdpOverlayBoundedEnvelope = CdpOverlayExtendedPayload | CdpOverlayCompactFallbackEnvelope;

const VALID_EFFECTIVE_THEMES = new Set<EffectiveThemeId>(['light', 'dark', 'paper', 'ink', 'hc-dark', 'hc-light']);
const VALID_COMPACT_SEVERITIES = new Set(['normal', 'warning', 'critical', 'overflow', 'unavailable']);
const BRIDGE_TOKEN_64_HEX_RE = /^[a-fA-F0-9]{64}$/;
const GRAPHEME_SEGMENTER = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

const WIDE_GRAPHEME_RE =
    /\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\uFE0F/u;

function isEastAsianWideCodePoint(cp: number): boolean {
    return (
        (cp >= 0x1100 && cp <= 0x115f)
        || cp === 0x2329
        || cp === 0x232a
        || (cp >= 0x2e80 && cp <= 0x3247 && cp !== 0x303f)
        || (cp >= 0x3250 && cp <= 0x4dbf)
        || (cp >= 0x4e00 && cp <= 0xa4c6)
        || (cp >= 0xa960 && cp <= 0xa97c)
        || (cp >= 0xac00 && cp <= 0xd7a3)
        || (cp >= 0xf900 && cp <= 0xfaff)
        || (cp >= 0xfe10 && cp <= 0xfe19)
        || (cp >= 0xfe30 && cp <= 0xfe6b)
        || (cp >= 0xff01 && cp <= 0xff60)
        || (cp >= 0xffe0 && cp <= 0xffe6)
        || (cp >= 0x1b000 && cp <= 0x1b001)
        || (cp >= 0x1f200 && cp <= 0x1f251)
        || (cp >= 0x20000 && cp <= 0x3fffd)
    );
}

function measureGraphemeCols(grapheme: string): number {
    if (!grapheme) { return 0; }
    if (WIDE_GRAPHEME_RE.test(grapheme)) { return 2; }
    for (const ch of grapheme) {
        const cp = ch.codePointAt(0) ?? 0;
        if (cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f) || cp === 0x200d) { continue; }
        if (/\p{Mark}/u.test(ch)) { continue; }
        if (isEastAsianWideCodePoint(cp)) { return 2; }
    }
    return 1;
}

export function capOverlayStringUtf8(
    raw: string | undefined | null,
    maxUtf8Bytes: number,
    maxDisplayCols?: number,
): string {
    if (typeof raw !== 'string' || !raw || maxUtf8Bytes <= 0) {
        return '';
    }
    const segments = GRAPHEME_SEGMENTER?.segment(raw) ?? raw;
    let out = '';
    let usedBytes = 0;
    let usedCols = 0;
    for (const segment of segments) {
        const seg = typeof segment === 'string' ? segment : segment.segment;
        const segBytes = Buffer.byteLength(seg, 'utf8');
        if (usedBytes + segBytes > maxUtf8Bytes) {
            break;
        }
        if (maxDisplayCols !== undefined) {
            const segCols = measureGraphemeCols(seg);
            if (usedCols + segCols > maxDisplayCols) {
                break;
            }
            usedCols += segCols;
        }
        out += seg;
        usedBytes += segBytes;
    }
    return out;
}

function invalidOverlayCredentialError(message: string): Error {
    return Object.assign(new Error(message), { code: 'ECDPPARTIALCREDENTIALS' });
}

function invalidCompactFallbackError(message: string): Error {
    return Object.assign(new Error(message), { code: 'ECDPINVALIDCOMPACTFALLBACK' });
}

/**
 * Fail-closed validator for `CdpOverlayCompactFallbackEnvelope` (`<= 640 B`).
 * Rejects partial credential pairs, non-loopback `bridgeUrl`, non-64-char `bridgeToken`,
 * or oversized fallback payloads on both producer and consumer boundaries.
 */
export function validateCompactFallbackEnvelope(
    candidate: unknown,
    maxBytes = CDP_COMPACT_FALLBACK_MAX_BYTES,
): CdpOverlayCompactFallbackEnvelope {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        throw invalidCompactFallbackError('Compact fallback envelope must be a plain object');
    }
    const rec = candidate as Record<string, unknown>;
    if (rec.compactFallback !== true || !validOverlayOptions(rec)) {
        throw invalidCompactFallbackError('Compact fallback envelope requires compactFallback: true');
    }
    if (typeof rec.effectiveTheme !== 'string' || !VALID_EFFECTIVE_THEMES.has(rec.effectiveTheme as EffectiveThemeId)) {
        throw invalidCompactFallbackError('Invalid effectiveTheme in compact fallback envelope');
    }
    if (typeof rec.a11yPatternOverlay !== 'boolean' || typeof rec.privacyMasked !== 'boolean') {
        throw invalidCompactFallbackError('Compact fallback boolean flags are required');
    }
    if (rec.contextPct !== null && (typeof rec.contextPct !== 'number' || !Number.isFinite(rec.contextPct))) {
        throw invalidCompactFallbackError('Invalid contextPct in compact fallback envelope');
    }
    if (typeof rec.contextSeverity !== 'string' || !VALID_COMPACT_SEVERITIES.has(rec.contextSeverity)) {
        throw invalidCompactFallbackError('Invalid contextSeverity in compact fallback envelope');
    }
    if (rec.quotaPrimaryPct !== null && !validQuotaPct(rec.quotaPrimaryPct)) {
        throw invalidCompactFallbackError('Invalid quotaPrimaryPct in compact fallback envelope');
    }
    if (rec.quotaUsedPct !== null && !validQuotaPct(rec.quotaUsedPct)) {
        throw invalidCompactFallbackError('Invalid quotaUsedPct in compact fallback envelope');
    }
    if (rec.quotaDir !== 'remaining' && rec.quotaDir !== 'used') {
        throw invalidCompactFallbackError('Invalid quotaDir in compact fallback envelope');
    }
    if (rec.compactionCount !== undefined
        && (typeof rec.compactionCount !== 'number' || !Number.isSafeInteger(rec.compactionCount) || rec.compactionCount < 0)) {
        throw invalidCompactFallbackError('Invalid compactionCount in compact fallback envelope');
    }
    const auth = validatePayloadBridgeCredentials(rec);
    if (rec.authMode !== auth.authMode || rec.bridgeToken !== auth.bridgeToken) {
        throw invalidOverlayCredentialError('Compact fallback authMode and bridge credentials do not match');
    }

    const bytes = Buffer.byteLength(JSON.stringify(rec), 'utf8');
    if (bytes > maxBytes) {
        throw invalidCompactFallbackError(
            `Compact fallback envelope (${bytes} B) exceeds maximum ${maxBytes} B`,
        );
    }
    return rec as unknown as CdpOverlayCompactFallbackEnvelope;
}

function validatePayloadBridgeCredentials(payload: Record<string, unknown>): CdpOverlayBridgeAuth {
    const rawUrl = payload.bridgeUrl;
    const rawTok = payload.bridgeToken;
    const binding = payload.bridgeBinding;
    const hasUrl = rawUrl !== undefined;
    const hasTok = rawTok !== undefined;

    if (binding !== undefined && binding !== CDP_ACTION_BINDING_NAME) {
        throw invalidOverlayCredentialError('Invalid overlay action binding');
    }
    if (!hasUrl && !hasTok && !binding) {
        return { authMode: 'inert' };
    }
    if (!hasTok || (!hasUrl && !binding)) {
        throw invalidOverlayCredentialError(
            'Partial overlay bridge credentials: a binding or loopback URL and token must be provided together',
        );
    }
    const cleanUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    const cleanTok = typeof rawTok === 'string' ? rawTok.trim() : '';
    if ((hasUrl && !isLoopbackUrl(cleanUrl, ['http:', 'https:'])) || !BRIDGE_TOKEN_64_HEX_RE.test(cleanTok)) {
        throw invalidOverlayCredentialError(
            'Invalid overlay bridge credentials: bridgeUrl must be loopback HTTP(S) and bridgeToken must be 64-char hex',
        );
    }
    if (binding && !hasUrl) {
        return { authMode: 'bridge', bridgeBinding: binding, bridgeToken: cleanTok };
    }
    return { authMode: 'bridge', bridgeUrl: cleanUrl, bridgeToken: cleanTok, ...(binding ? { bridgeBinding: binding } : {}) };
}

function deriveEffectiveThemeForFallback(payload: CdpOverlayExtendedPayload): EffectiveThemeId {
    if (payload.v2 && VALID_EFFECTIVE_THEMES.has(payload.v2.effectiveTheme)) {
        return payload.v2.effectiveTheme;
    }
    if (payload.effectiveTheme && VALID_EFFECTIVE_THEMES.has(payload.effectiveTheme)) {
        return payload.effectiveTheme;
    }
    if (payload.theme === 'light') { return 'light'; }
    return 'dark';
}

function deriveContextSeverityForFallback(
    payload: CdpOverlayExtendedPayload,
    contextPct: number | null,
): 'normal' | 'warning' | 'critical' | 'overflow' | 'unavailable' {
    if (payload.isIncomplete === true || contextPct === null) {
        return 'unavailable';
    }
    if (contextPct > 100 || payload.compactionWarningLevel === 'critical' || payload.healthStatus === 'high_pressure') {
        return contextPct > 100 ? 'overflow' : 'critical';
    }
    const warnPct = payload.v2?.contextWarnPct ?? 65;
    const critPct = payload.v2?.contextCriticalPct ?? 85;
    if (contextPct >= critPct) { return 'critical'; }
    if (contextPct >= warnPct || payload.healthStatus === 'elevated' || payload.compactionWarningLevel === 'elevated') { return 'warning'; }
    return 'normal';
}

function overlayWorkerCounts(payload: CdpOverlayExtendedPayload) {
    if (payload.swarmSummary) {
        const { activeCount, totalCount } = payload.swarmSummary;
        return { activeCount, totalCount, members: [] };
    }
    const workers = payload.v2?.swarmWorkers ?? [];
    const omitted = payload.v2?.omittedWorkerCount ?? 0;
    if (!workers.length && !omitted) { return null; }
    return {
        activeCount: omitted ? null : workers.filter(worker => worker.state === 'working').length,
        totalCount: workers.length + omitted,
        members: [],
    };
}

/** Select from the complete pool list before any row is shed. The session,
 * composer and existing quota board fields remain independent of this view. */
function projectTopBarQuota(payload: CdpOverlayExtendedPayload) {
    if (!payload.tq && payload.cdpOverlayTopBarQuotaMode !== 'dual'
        && (payload.cdpOverlayTopBarQuotaScope ?? 'all') === 'all') { return undefined; }
    const { dual, scope, fiveHour, weekly, primary } = selectTopBarQuota(payload, payload.quotaWindowMode ?? 'tightest');
    const short = dual ? fiveHour : primary?.win === '5h' ? primary : null;
    const week = dual ? weekly : primary?.win === '7d' ? primary : null;
    const tq = [scope, dual ? 1 : 0, short?.rem ?? null, week?.rem ?? null] as const;
    const a = short?.poolKey ?? null;
    const b = week?.poolKey ?? null;
    const withOwners: TopBarQuotaWire = (scope === 'current' || scope === 'all') && (a || b) ? [...tq, a, b] : tq;
    return { tq: withOwners, value: payload.showQuotaValue ? primary?.valueText : undefined };
}

function buildCompactFallbackFromPayload(
    payload: CdpOverlayExtendedPayload,
    auth: CdpOverlayBridgeAuth,
    maxBytes: number,
): CdpOverlayCompactFallbackEnvelope {
    const isZeroFresh = payload.isZeroStepFresh === true;
    const rawCtxPct = payload.isIncomplete === true
        ? null
        : (isZeroFresh
            ? 0
            : (typeof payload.primaryPct === 'number' && Number.isFinite(payload.primaryPct)
                ? Math.round(payload.primaryPct * 10) / 10
                : (typeof payload.contextPct === 'number' && Number.isFinite(payload.contextPct)
                    ? Math.round(payload.contextPct * 10) / 10
                    : null)));

    const topBar = projectTopBarQuota(payload);
    const quotaDir: 'remaining' | 'used' =
        (!topBar && payload.v2?.quotaPace?.dir === 'used') || payload.quotaDirectionMode === 'used'
            ? 'used'
            : 'remaining';

    const pace = payload.v2?.quotaPace;
    const quotaMode = payload.quotaWindowMode ?? 'tightest';
    const tightest = selectOverlayQuota(payload, 'tightest');
    const pref = quotaMode === 'tightest' ? tightest : selectOverlayQuota(payload, quotaMode);
    const used = pace && validQuotaPct(pace.usedPct) && (tightest.rem === null || pace.usedPct >= 100 - tightest.rem)
        ? pace.usedPct : null;
    const quotaUsedPct = used ?? (tightest.rem === null ? null : 100 - tightest.rem);
    const tightestWin = used !== null ? pace?.win : tightest.win;
    const remaining = pref.rem ?? (used !== null && (quotaMode === 'tightest' || quotaMode === pace?.win) ? 100 - used : null);
    const quotaPrimaryPct = remaining === null || quotaDir === 'remaining' ? remaining : 100 - remaining;
    const size = payload.composerRingSize ?? payload.cdpOverlayFontSize ?? payload.overlayFontSize ?? payload.fontSizePreset;
    const auto = !payload.effectiveTheme && !payload.v2 && (!payload.theme || payload.theme === 'auto');

    const counts = overlayWorkerCounts(payload);

    const lang = payload.language === 'en' || payload.language === 'zh' || payload.language === 'both'
        ? payload.language
        : undefined;
    const copyRegister: CopyRegister | undefined =
        payload.v2?.copyRegister === 'plain' || payload.v2?.copyRegister === 'technical'
            ? payload.v2.copyRegister
            : (payload.copyRegister === 'plain' || payload.copyRegister === 'technical' ? payload.copyRegister : undefined);

    const base: CdpOverlayCompactBaseFields = {
        compactFallback: true,
        effectiveTheme: deriveEffectiveThemeForFallback(payload),
        a11yPatternOverlay: Boolean(payload.v2?.a11yPatternOverlay ?? payload.a11yPatternOverlay),
        privacyMasked: Boolean(payload.privacyMasked || payload.privacyMask),
        contextPct: rawCtxPct,
        contextSeverity: deriveContextSeverityForFallback(payload, rawCtxPct),
        quotaPrimaryPct,
        quotaUsedPct,
        quotaDir,
        ...(quotaMode !== 'tightest' ? { quotaMode } : {}),
        ...(tightestWin ? { tightestWin } : {}),
        ...(auto ? { pair: payload.autoThemePair ?? 'light-dark' } : {}),
        ...(payload.showPanelHoverTooltips === false ? { noHover: true } : {}),
        ...(size && size !== 'normal' ? { size } : {}),
        ...(payload.highContrast === true || payload.cdpOverlayHighContrast === true || payload.overlayHighContrast === true ? { hc: true } : {}),
        activeWorkerCount: counts ? counts.activeCount : 0,
        ...(counts ? { totalWorkerCount: counts.totalCount } : {}),
        ...(typeof payload.compactionCount === 'number' && Number.isSafeInteger(payload.compactionCount) && payload.compactionCount > 0
            ? { compactionCount: payload.compactionCount } : {}),
        ...(lang ? { language: lang } : {}),
        ...(copyRegister ? { copyRegister } : {}),
    };

    const compact = { ...base, ...auth, ...(topBar && { tq: topBar.tq }) };
    if (compact.tq) {
        // Dual mode has its own explicit windows. The composer still uses
        // tightestWin. Drop unused or optional detail before either reading.
        const fits = () => Buffer.byteLength(JSON.stringify(compact)) <= maxBytes;
        const [scope, dual, short, week] = compact.tq;
        if (dual && !fits()) { delete compact.quotaMode; }
        if (!fits()) { compact.tq = [scope, dual, short, week]; }
        if (!fits()) { delete compact.copyRegister; }
        if (!fits()) {
            const useWeek = week !== null && (short === null || week < short);
            compact.tq = [scope, dual, useWeek ? null : short, useWeek ? week : null];
        }
        if (!fits()) { compact.tq = [scope, dual, null, null]; }
    }
    return validateCompactFallbackEnvelope(compact, maxBytes);
}

function projectOverlayReadings(
    payload: CdpOverlayExtendedPayload,
    candidate: Record<string, unknown>,
    hardLimitExclusive: number,
): CdpOverlayExtendedPayload | null {
    const mode = payload.quotaWindowMode ?? 'tightest';
    const outer = selectOverlayQuota(payload, 'tightest');
    const selected = mode === 'tightest' ? outer : selectOverlayQuota(payload, mode);
    const topBar = projectTopBarQuota(payload);
    const current = payload.quotaPools?.find(pool => pool.isCurrentSessionModel);
    const short = payload.sessionQuota5hPct === undefined && current ? poolQuotaPct(current, '5h') : payload.sessionQuota5hPct;
    const weekly = payload.sessionQuotaWeeklyPct === undefined && current ? poolQuotaPct(current, '7d') : payload.sessionQuotaWeeklyPct;
    const fixed = mode !== 'tightest' && selected.rem !== null && selected.rem !== (mode === '5h' ? short : weekly);
    const owner = selected.pool?.poolKey ?? (mode === 'tightest' ? payload.tightestQuotaPoolKey : undefined);
    const matchingValue = selected.rem !== null && (!payload.primaryCompactWindow || payload.primaryCompactWindow === selected.win)
        && (!payload.primaryCompactPoolKey || payload.primaryCompactPoolKey.trim().toLowerCase() === owner?.trim().toLowerCase());
    const model = payload.modelName ?? '';
    const view: Record<string, unknown> = {
        bridgeBinding: candidate.bridgeBinding, bridgeUrl: candidate.bridgeUrl, bridgeToken: candidate.bridgeToken,
        theme: payload.theme === 'auto' ? undefined : payload.theme,
        effectiveTheme: payload.v2?.effectiveTheme ?? payload.effectiveTheme,
        copyRegister: payload.v2?.copyRegister ?? payload.copyRegister,
        a11yPatternOverlay: payload.v2?.a11yPatternOverlay || payload.a11yPatternOverlay,
        highContrast: payload.highContrast ?? payload.cdpOverlayHighContrast ?? payload.overlayHighContrast,
        fontSizePreset: payload.composerRingSize ?? payload.cdpOverlayFontSize ?? payload.overlayFontSize ?? payload.fontSizePreset,
        topBarDensity: payload.v2?.topBarDensity ?? payload.topBarDensity ?? payload.cdpTopBarDensity,
        topBarCostScope: payload.v2?.topBarCostScope ?? payload.topBarCostScope,
        privacyMasked: payload.privacyMask || payload.privacyMasked,
        modelName: Buffer.byteLength(model) > 96 ? capOverlayStringUtf8(model, 93) + '…' : model,
        primaryPct: payload.primaryPct,
        compactionWarningLevel: payload.compactionWarningLevel === 'none' ? undefined : payload.compactionWarningLevel,
        compactionPct: payload.compactionWarningActive ? payload.compactionPct : undefined,
        speedMode: payload.speedMode ?? payload.speedMetricMode,
        displaySpeedTps: payload.displaySpeedTps !== payload.outputSpeedTps ? payload.displaySpeedTps : undefined,
        swarmSummary: overlayWorkerCounts(payload) ?? undefined,
        sessionQuota5hPct: short, sessionQuotaWeeklyPct: weekly,
        tightestQuotaPct: outer.rem, tightestQuotaWindowTag: outer.win ?? undefined,
        fixedQuota: fixed ? { win: mode, rem: selected.rem } : undefined,
        ...(topBar && { tq: topBar.tq }),
        quotaPoolsTrimmed: payload.quotaPools?.length ? true : undefined,
    };
    for (const key of [
        'language', 'autoThemePair', 'showPanelHoverTooltips', 'subjectCascadeId', 'dataRevision',
        'actualBasis', 'primaryPctText', 'contextPct', 'healthStatus', 'contextUsedTokens', 'contextEffectiveLimit', 'contextNativeLimit',
        'compactionCount', 'speedSampleScope', 'outputSpeedTps', 'avgOutputSpeedTps', 'peakOutputSpeedTps', 'recentCallCount',
        'ttftMs', 'recentCacheHitPct', 'avgCacheHitPct', 'turnCacheState', 'inputTokens', 'outputTokens', 'cacheReadTokens',
        'totalTokens', 'estCostUsd', 'todayTokens', 'cumulativeRecordedTokens', 'quotaWindowMode', 'quotaDirectionMode', 'showQuotaValue',
    ] as const) {
        if (candidate[key] != null) { view[key] = candidate[key]; }
    }
    for (const key of ['isIncomplete', 'isZeroStepFresh', 'isShortSample', 'isWaitingTtft'] as const) {
        if (payload[key]) { view[key] = true; }
    }
    if (payload.compactionWarningActive && !view.compactionWarningLevel) { view.compactionWarningActive = true; }

    let usedBytes = Buffer.byteLength(JSON.stringify(view));
    if (usedBytes >= hardLimitExclusive) { return null; }
    const offer = (key: keyof CdpOverlayExtendedPayload, limit: number) => {
        const value = key === 'tqv' ? topBar?.value : payload[key];
        if (value == null || (typeof value === 'string' && value.length > limit - usedBytes)) { return; }
        const addedBytes = Buffer.byteLength(JSON.stringify({ [key]: value })) - 1;
        if (usedBytes + addedBytes > limit) { return; }
        view[key] = value;
        usedBytes += addedBytes;
    };
    const limit = hardLimitExclusive - 1;
    for (const key of ['todayCostFormatted', 'localCostFormatted', 'estCostFormatted', 'cumulativeCostFormatted'] as const) {
        offer(key, limit);
    }
    if (topBar?.value) { offer('tqv', limit); }
    if (matchingValue) { offer('primaryCompactValueText', limit); }
    const weeklyFirst = selected.win === '7d';
    offer(weeklyFirst ? 'sessionQuotaWeeklyReset' : 'sessionQuota5hReset', limit);
    for (const key of [
        weeklyFirst ? 'sessionQuota5hReset' : 'sessionQuotaWeeklyReset', 'nextRefreshSec', 'primaryPctRaw',
        'compactionThresholdPct', 'tier200kMarkerPct', 'sessionQuota5hValueText', 'sessionQuotaWeeklyValueText',
        'updatedAt', 'checkpointCompressionDrop', 'sessionCount', 'recordedDaysCount', 'subscriptionRoiSummary',
    ] as const) {
        offer(key, Math.min(limit, CDP_OVERLAY_ENVELOPE_SOFT_TARGET_BYTES));
    }
    return Buffer.byteLength(JSON.stringify(view)) < hardLimitExclusive ? view as unknown as CdpOverlayExtendedPayload : null;
}

/**
 * Enforce strict whole-envelope UTF-8 `< 1,843 B` (`<= 1,842 B`) ceiling on final target
 * CDP overlay payloads across both initial assembly and post-`missingRuntime` token rotation (§7.1, `CC-41`).
 *
 * 1. Rejects partial or malformed bridge credential pairs fail-closed (`ECDPPARTIALCREDENTIALS`).
 * 2. Byte-caps `v2` string fields up front (`resetText <= 24 B`, `wholeText <= 24 B`, `costText <= 16 B`,
 *    `modelShort <= 16 B`, `name <= 30 B` & `<= 20` display cols, `top3[].label <= 24 B`).
 * 3. If `Buffer.byteLength(JSON.stringify(envelope), 'utf8') >= hardLimitExclusive`, progressively sheds
 *    optional `v2` fields, trailing `swarmWorkers` (incrementing `omittedWorkerCount`), `top3`, and
 *    `recentCallsSparkline`.
 * 4. If still `>= hardLimitExclusive`, emits `CdpOverlayCompactFallbackEnvelope` (`compactFallback: true`,
 *    `<= 640 B`, discriminated `authMode: 'bridge' | 'inert'`).
 */
export function serializeBoundedOverlayEnvelope(
    finalTargetPayload: CdpOverlayExtendedPayload | CdpOverlayCompactFallbackEnvelope,
    hardLimitExclusive = CDP_OVERLAY_ENVELOPE_HARD_LIMIT_EXCLUSIVE,
): CdpOverlayBoundedEnvelope {
    if (!Number.isFinite(hardLimitExclusive) || hardLimitExclusive < 128) {
        throw new Error(`Invalid overlay envelope hardLimitExclusive: ${hardLimitExclusive}`);
    }
    const maxCompactBytes = Math.min(CDP_COMPACT_FALLBACK_MAX_BYTES, Math.floor(hardLimitExclusive) - 1);

    if ((finalTargetPayload as { compactFallback?: unknown }).compactFallback === true) {
        return validateCompactFallbackEnvelope(finalTargetPayload, maxCompactBytes);
    }

    const rawRecord = finalTargetPayload as unknown as Record<string, unknown>;
    const auth = validatePayloadBridgeCredentials(rawRecord);
    if (rawRecord.tq !== undefined && !validTopBarQuotaWire(rawRecord.tq)) {
        throw invalidCompactFallbackError('Invalid top bar quota summary');
    }

    const candidate: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(rawRecord)) {
        if (k === 'paletteView' || k === 'paletteProfile' || k === 'paint'
            || k === 'swarmWorkers' || k === 'handleGen' || k === 'omittedWorkerCount') { continue; }
        if (val !== undefined && k !== 'bridgeUrl' && k !== 'bridgeToken' && k !== 'bridgeBinding' && k !== 'v2') {
            candidate[k] = val;
        }
    }
    if (auth.authMode === 'bridge') {
        if (auth.bridgeUrl) { candidate.bridgeUrl = auth.bridgeUrl; }
        if (auth.bridgeBinding) { candidate.bridgeBinding = auth.bridgeBinding; }
        candidate.bridgeToken = auth.bridgeToken;
    }
    if (candidate.isIncomplete && !candidate.isZeroStepFresh && candidate.totalTokens === 0) {
        for (const key of ['inputTokens', 'outputTokens', 'cacheReadTokens', 'totalTokens']) {
            if (candidate[key] === 0) { delete candidate[key]; }
        }
    }

    type MutableV2 = {
        handleGen: number;
        topBarDensity: 'detailed' | 'minimal';
        topBarCostScope: 'today' | 'session';
        effectiveTheme: EffectiveThemeId;
        a11yPatternOverlay: boolean;
        copyRegister: CopyRegister;
        contextWarnPct: number;
        contextCriticalPct: number;
        cacheState: CdpOverlayV2Extension['cacheState'];
        contextMini: {
            basis: 'compaction' | 'native';
            headroomTurns: number | null;
            longCtx200kRefPct: number | null;
            billingTierPct: number | null;
            compactionPct: number | null;
            partsPct: readonly [number, number, number, number, number, number, number, number];
            top3: Array<{ label: string; slot: 1 | 2 | 3 | 4 | 5 | 6 | 7; tokK: number }>;
        } | null;
        quotaPace: {
            dir: 'remaining' | 'used';
            primaryPct: number;
            usedPct: number;
            elapsedPct: number;
            paceDeltaPct: number;
            win: '5h' | '7d';
            resetText: string;
            wholeText?: string;
        } | null;
        recentCallsSparkline: Array<readonly [number | null, number | null, number | null, 0 | 1]>;
        swarmWorkers: Array<CdpOverlaySwarmWorkerWire>;
        omittedWorkerCount: number;
        lastWaterfallMs?: readonly [number | null, number | null, number | null, number | null, number | null] | null;
        handoffBriefText?: string;
    };

    let mutableV2: MutableV2 | undefined;
    const payload = finalTargetPayload as CdpOverlayExtendedPayload;
    const ext = payload.v2;
    if (ext && typeof ext === 'object') {
        const cappedWorkers: CdpOverlaySwarmWorkerWire[] = Array.isArray(ext.swarmWorkers)
            ? ext.swarmWorkers.map((w) => ({
                memberHandle: w.memberHandle,
                name: capOverlayStringUtf8(w.name, 30, 20),
                modelShort: capOverlayStringUtf8(w.modelShort, 16),
                state: w.state,
                ctxPct: w.ctxPct,
                ...(w.costText !== undefined ? { costText: capOverlayStringUtf8(w.costText, 16) } : {}),
                ...(w.isInspected !== undefined ? { isInspected: Boolean(w.isInspected) } : {}),
            }))
            : [];

        const cappedTop3 = ext.contextMini && Array.isArray(ext.contextMini.top3)
            ? ext.contextMini.top3.slice(0, 3).map((item) => ({
                label: capOverlayStringUtf8(item.label, 24),
                slot: item.slot,
                tokK: item.tokK,
            }))
            : [];
        const droppedTop3OnInit = ext.contextMini && Array.isArray(ext.contextMini.top3)
            ? Math.max(0, ext.contextMini.top3.length - 3)
            : 0;
        void droppedTop3OnInit;

        mutableV2 = {
            handleGen: ext.handleGen,
            topBarDensity: ext.topBarDensity,
            topBarCostScope: ext.topBarCostScope,
            effectiveTheme: ext.effectiveTheme,
            a11yPatternOverlay: Boolean(ext.a11yPatternOverlay),
            copyRegister: ext.copyRegister,
            contextWarnPct: ext.contextWarnPct,
            contextCriticalPct: ext.contextCriticalPct,
            cacheState: ext.cacheState,
            contextMini: ext.contextMini
                ? {
                    basis: ext.contextMini.basis,
                    headroomTurns: ext.contextMini.headroomTurns,
                    longCtx200kRefPct: ext.contextMini.longCtx200kRefPct,
                    billingTierPct: ext.contextMini.billingTierPct,
                    compactionPct: ext.contextMini.compactionPct,
                    partsPct: ext.contextMini.partsPct,
                    top3: cappedTop3,
                }
                : null,
            quotaPace: ext.quotaPace
                ? {
                    dir: ext.quotaPace.dir,
                    primaryPct: ext.quotaPace.primaryPct,
                    usedPct: ext.quotaPace.usedPct,
                    elapsedPct: ext.quotaPace.elapsedPct,
                    paceDeltaPct: ext.quotaPace.paceDeltaPct,
                    win: ext.quotaPace.win,
                    resetText: capOverlayStringUtf8(ext.quotaPace.resetText, 24),
                    ...(ext.quotaPace.wholeText !== undefined
                        ? { wholeText: capOverlayStringUtf8(ext.quotaPace.wholeText, 24) }
                        : {}),
                }
                : null,
            recentCallsSparkline: Array.isArray(ext.recentCallsSparkline) ? [...ext.recentCallsSparkline] : [],
            swarmWorkers: cappedWorkers,
            omittedWorkerCount: Math.max(0, Math.floor(ext.omittedWorkerCount || 0)),
            ...(ext.lastWaterfallMs !== undefined ? { lastWaterfallMs: ext.lastWaterfallMs } : {}),
            ...(ext.handoffBriefText !== undefined ? { handoffBriefText: ext.handoffBriefText } : {}),
        };
        candidate.v2 = mutableV2;
    }

    const byteLen = () => Buffer.byteLength(JSON.stringify(candidate), 'utf8');
    if (byteLen() < hardLimitExclusive) {
        return candidate as unknown as CdpOverlayExtendedPayload;
    }

    if (mutableV2) {
        if (mutableV2.handoffBriefText !== undefined) {
            delete mutableV2.handoffBriefText;
            if (byteLen() < hardLimitExclusive) {
                return candidate as unknown as CdpOverlayExtendedPayload;
            }
        }
        if (mutableV2.lastWaterfallMs !== undefined) {
            delete mutableV2.lastWaterfallMs;
            if (byteLen() < hardLimitExclusive) {
                return candidate as unknown as CdpOverlayExtendedPayload;
            }
        }
        if (mutableV2.swarmWorkers.length && !payload.swarmSummary && !mutableV2.omittedWorkerCount) {
            candidate.swarmSummary = overlayWorkerCounts(payload);
        }
        while (mutableV2.swarmWorkers.length > 0 && byteLen() >= hardLimitExclusive) {
            mutableV2.swarmWorkers.pop();
            mutableV2.omittedWorkerCount += 1;
        }
        if (byteLen() < hardLimitExclusive) {
            return candidate as unknown as CdpOverlayExtendedPayload;
        }
        if (mutableV2.contextMini) {
            while (mutableV2.contextMini.top3.length > 0 && byteLen() >= hardLimitExclusive) {
                mutableV2.contextMini.top3.pop();
            }
            if (byteLen() < hardLimitExclusive) {
                return candidate as unknown as CdpOverlayExtendedPayload;
            }
        }
        while (mutableV2.recentCallsSparkline.length > 0 && byteLen() >= hardLimitExclusive) {
            mutableV2.recentCallsSparkline.pop();
        }
        if (byteLen() < hardLimitExclusive) {
            return candidate as unknown as CdpOverlayExtendedPayload;
        }
    }

    if (payload.primaryPct !== undefined && payload.subjectCascadeId !== undefined) {
        return projectOverlayReadings(payload, candidate, hardLimitExclusive)
            ?? buildCompactFallbackFromPayload(payload, auth, maxCompactBytes);
    }

    if (payload.swarmSummary) { candidate.swarmSummary = overlayWorkerCounts(payload); }
    for (const legacyDropKey of [
        'topCategories',
        'estQuotaCapSummary',
        'markers',
        'cascadeId',
        'rootCascadeId',
        'overlayFontSize',
        'cdpOverlayFontSize',
        'overlayHighContrast',
        'cdpOverlayHighContrast',
        'speedMetricMode',
        'primaryPctRaw',
        'updatedAt',
    ] as const) {
        if (candidate[legacyDropKey] !== undefined) {
            delete candidate[legacyDropKey];
            if (byteLen() < hardLimitExclusive) {
                return candidate as unknown as CdpOverlayExtendedPayload;
            }
        }
    }
    for (const k of Object.keys(candidate)) {
        if (
            candidate[k] === null
            && k !== 'v2'
            && k !== 'primaryPct'
            && k !== 'contextPct'
        ) {
            delete candidate[k];
            if (byteLen() < hardLimitExclusive) {
                return candidate as unknown as CdpOverlayExtendedPayload;
            }
        }
    }
    if (Array.isArray(candidate.quotaPools) && candidate.quotaPools.length > 0) {
        // Drop details from other pools first. Never switch a fixed-window reading
        // just because its owner was last in the list.
        const mode = payload.quotaWindowMode ?? 'tightest';
        const preferred = selectOverlayQuota(payload, mode);
        const tightest = mode === 'tightest' ? preferred : selectOverlayQuota(payload, 'tightest');
        // If shedding loses either the top bar's selection or the outer ring's
        // limiting window, use the existing compact envelope from the original.
        const preservesQuota = () => {
            const trimmed = candidate as unknown as CdpOverlayExtendedPayload;
            const selected = selectOverlayQuota(trimmed, mode);
            const outer = mode === 'tightest' ? selected : selectOverlayQuota(trimmed, 'tightest');
            return selected.win === preferred.win && selected.rem === preferred.rem
                && outer.win === tightest.win && outer.rem === tightest.rem;
        };
        const poolsCopy = candidate.quotaPools.slice();
        candidate.quotaPools = poolsCopy;
        candidate.quotaPoolsTrimmed = true;
        const topBar = projectTopBarQuota(payload);
        if (topBar) {
            delete candidate.cdpOverlayTopBarQuotaMode;
            delete candidate.cdpOverlayTopBarQuotaScope;
            candidate.tq = topBar.tq;
            candidate.tqv = topBar.value;
        }
        while (poolsCopy.length > 1 && byteLen() >= hardLimitExclusive) {
            poolsCopy.splice(poolsCopy.at(-1) === preferred.pool ? -2 : -1, 1);
        }
        if (byteLen() < hardLimitExclusive && preservesQuota()) {
            return candidate as unknown as CdpOverlayExtendedPayload;
        }
        delete candidate.quotaPools;
        if (byteLen() < hardLimitExclusive && preservesQuota()) {
            return candidate as unknown as CdpOverlayExtendedPayload;
        }
    }

    return buildCompactFallbackFromPayload(finalTargetPayload as CdpOverlayExtendedPayload, auth, maxCompactBytes);
}

// ─── Per-Window Collision-Checked Worker Handle Table (`CC-29`, §7.1–7.2) ────

export interface MintedWorkerHandleSlot {
    readonly memberHandle: string;
    readonly memberId: string;
}

export interface MintWindowWorkerHandlesResult {
    readonly windowId: string;
    readonly rootCascadeId: string;
    readonly handleGen: number;
    readonly handles: readonly MintedWorkerHandleSlot[];
    readonly handleByMemberId: ReadonlyMap<string, string>;
}

export type ResolveWorkerHandleResult =
    | {
        readonly ok: true;
        readonly windowId: string;
        readonly rootCascadeId: string;
        readonly memberId: string;
        readonly memberHandle: string;
        readonly handleGen: number;
    }
    | {
        readonly ok: false;
        readonly statusCode: 409;
        readonly code: 'StaleMemberHandle';
        readonly error: string;
    };

export interface StaleMemberHandleError extends Error {
    readonly statusCode: 409;
    readonly code: 'StaleMemberHandle';
}

export function createStaleMemberHandleError(message = 'StaleMemberHandle'): StaleMemberHandleError {
    return Object.assign(new Error(message), {
        statusCode: 409 as const,
        code: 'StaleMemberHandle' as const,
    });
}

interface RetainedGenerationEntry {
    readonly handleGen: number;
    readonly rootCascadeId: string;
    readonly handles: ReadonlyMap<string, string>;
}

interface WindowHandleState {
    activeHandleGen: number;
    rootCascadeId: string;
    activeHandles: Map<string, string>;
    activeHandleByMemberId: Map<string, string>;
    orderedSlots: MintedWorkerHandleSlot[];
    retainedGenerations: Map<number, RetainedGenerationEntry>;
}

interface TargetWindowBinding {
    readonly cdpTargetId: string;
    readonly windowId: string;
    readonly expiresAtMs: number | null;
}

export class WindowOverlayHandleTable {
    private readonly _windows = new Map<string, WindowHandleState>();
    private readonly _targetBindings = new Map<string, TargetWindowBinding>();
    private readonly _maxRetainedGenerations: number;

    constructor(options: { maxRetainedGenerations?: number } = {}) {
        this._maxRetainedGenerations = Math.max(1, Math.min(16, Math.floor(options.maxRetainedGenerations ?? 4)));
    }

    registerPanelWindowBinding(
        cdpTargetId: string,
        windowId: string,
        options: { ttlMs?: number; expiresAtMs?: number; nowMs?: number } = {},
    ): void {
        const cleanTarget = typeof cdpTargetId === 'string' ? cdpTargetId.trim() : '';
        const cleanWindow = typeof windowId === 'string' ? windowId.trim() : '';
        if (!cleanTarget || !cleanWindow) {
            throw new Error('cdpTargetId and windowId are required for target-to-panel binding');
        }
        const nowMs = options.nowMs ?? Date.now();
        const expiresAtMs = typeof options.expiresAtMs === 'number' && Number.isFinite(options.expiresAtMs)
            ? options.expiresAtMs
            : (typeof options.ttlMs === 'number' && Number.isFinite(options.ttlMs) && options.ttlMs > 0
                ? nowMs + options.ttlMs
                : null);
        this._targetBindings.set(cleanTarget, {
            cdpTargetId: cleanTarget,
            windowId: cleanWindow,
            expiresAtMs,
        });
    }

    revokePanelWindowBinding(cdpTargetId: string): void {
        this._targetBindings.delete(cdpTargetId);
    }

    resolveTargetWindowId(cdpTargetId: string, nowMs = Date.now()): string | null {
        const cleanTarget = typeof cdpTargetId === 'string' ? cdpTargetId.trim() : '';
        if (!cleanTarget) { return null; }
        const binding = this._targetBindings.get(cleanTarget);
        if (!binding) { return null; }
        if (binding.expiresAtMs !== null && nowMs > binding.expiresAtMs) {
            this._targetBindings.delete(cleanTarget);
            return null;
        }
        return binding.windowId;
    }

    getActiveHandleGen(windowId: string): number | null {
        return this._windows.get(windowId)?.activeHandleGen ?? null;
    }

    hasRetainedGeneration(windowId: string, handleGen: number): boolean {
        return this._windows.get(windowId)?.retainedGenerations.has(handleGen) ?? false;
    }

    clearWindow(windowId: string): void {
        this._windows.delete(windowId);
        for (const [tid, binding] of [...this._targetBindings.entries()]) {
            if (binding.windowId === windowId) {
                this._targetBindings.delete(tid);
            }
        }
    }

    mintHandles(
        windowId: string,
        rootCascadeId: string,
        memberIds: readonly string[],
    ): MintWindowWorkerHandlesResult {
        const cleanWindow = typeof windowId === 'string' ? windowId.trim() : '';
        const cleanRoot = typeof rootCascadeId === 'string' ? rootCascadeId.trim() : '';
        if (!cleanWindow) {
            throw new Error('windowId is required to mint worker handles');
        }

        const dedupedMembers: string[] = [];
        const seen = new Set<string>();
        for (const rawId of memberIds) {
            if (typeof rawId !== 'string') { continue; }
            const trimmed = rawId.trim();
            if (!trimmed || seen.has(trimmed)) { continue; }
            seen.add(trimmed);
            dedupedMembers.push(trimmed);
            if (dedupedMembers.length >= 10_000) { break; }
        }

        const existing = this._windows.get(cleanWindow);
        if (
            existing
            && existing.rootCascadeId === cleanRoot
            && existing.orderedSlots.length === dedupedMembers.length
            && existing.orderedSlots.every((slot, idx) => slot.memberId === dedupedMembers[idx])
        ) {
            return {
                windowId: cleanWindow,
                rootCascadeId: cleanRoot,
                handleGen: existing.activeHandleGen,
                handles: existing.orderedSlots,
                handleByMemberId: existing.activeHandleByMemberId,
            };
        }

        const nextGen = existing ? existing.activeHandleGen + 1 : 1;
        const nextHandles = new Map<string, string>();
        const nextByMember = new Map<string, string>();
        const orderedSlots: MintedWorkerHandleSlot[] = [];

        for (let i = 0; i < dedupedMembers.length; i++) {
            const memberHandle = `w${i}`;
            const memberId = dedupedMembers[i];
            nextHandles.set(memberHandle, memberId);
            nextByMember.set(memberId, memberHandle);
            orderedSlots.push({ memberHandle, memberId });
        }

        if (!existing) {
            this._windows.set(cleanWindow, {
                activeHandleGen: nextGen,
                rootCascadeId: cleanRoot,
                activeHandles: nextHandles,
                activeHandleByMemberId: nextByMember,
                orderedSlots,
                retainedGenerations: new Map(),
            });
        } else {
            existing.retainedGenerations.set(existing.activeHandleGen, {
                handleGen: existing.activeHandleGen,
                rootCascadeId: existing.rootCascadeId,
                handles: new Map(existing.activeHandles),
            });
            while (existing.retainedGenerations.size > this._maxRetainedGenerations) {
                const oldestKey = existing.retainedGenerations.keys().next().value;
                if (oldestKey === undefined) { break; }
                existing.retainedGenerations.delete(oldestKey);
            }
            existing.activeHandleGen = nextGen;
            existing.rootCascadeId = cleanRoot;
            existing.activeHandles = nextHandles;
            existing.activeHandleByMemberId = nextByMember;
            existing.orderedSlots = orderedSlots;
        }

        return {
            windowId: cleanWindow,
            rootCascadeId: cleanRoot,
            handleGen: nextGen,
            handles: orderedSlots,
            handleByMemberId: nextByMember,
        };
    }

    resolveHandle(params: {
        windowId?: string;
        cdpTargetId?: string;
        memberHandle: string;
        handleGen: number;
        expectedRootCascadeId?: string;
        nowMs?: number;
    }): ResolveWorkerHandleResult {
        const cleanHandle = typeof params.memberHandle === 'string' ? params.memberHandle.trim() : '';
        if (!WORKER_MEMBER_HANDLE_RE.test(cleanHandle) || !Number.isSafeInteger(params.handleGen) || params.handleGen < 0) {
            return {
                ok: false,
                statusCode: 409,
                code: 'StaleMemberHandle',
                error: 'Malformed worker memberHandle or handleGen',
            };
        }

        let targetWindowId = typeof params.windowId === 'string' && params.windowId.trim()
            ? params.windowId.trim()
            : '';

        if (params.cdpTargetId !== undefined) {
            const boundWindowId = this.resolveTargetWindowId(params.cdpTargetId, params.nowMs);
            if (!boundWindowId || (targetWindowId && boundWindowId !== targetWindowId)) {
                return {
                    ok: false,
                    statusCode: 409,
                    code: 'StaleMemberHandle',
                    error: 'Unassociated or expired CDP target-to-panel window binding',
                };
            }
            targetWindowId = boundWindowId;
        }

        if (!targetWindowId) {
            return {
                ok: false,
                statusCode: 409,
                code: 'StaleMemberHandle',
                error: 'Missing verified target window association',
            };
        }

        const winState = this._windows.get(targetWindowId);
        if (!winState) {
            return {
                ok: false,
                statusCode: 409,
                code: 'StaleMemberHandle',
                error: 'No active worker handle table for window',
            };
        }

        // Strict active-generation check: NEVER resolve against a retained superseded generation!
        if (params.handleGen !== winState.activeHandleGen) {
            return {
                ok: false,
                statusCode: 409,
                code: 'StaleMemberHandle',
                error: `Superseded worker handle generation ${params.handleGen} (active: ${winState.activeHandleGen})`,
            };
        }

        if (
            params.expectedRootCascadeId !== undefined
            && params.expectedRootCascadeId !== winState.rootCascadeId
        ) {
            return {
                ok: false,
                statusCode: 409,
                code: 'StaleMemberHandle',
                error: 'Root cascade lineage changed since worker handle was minted',
            };
        }

        const memberId = winState.activeHandles.get(cleanHandle);
        if (!memberId) {
            return {
                ok: false,
                statusCode: 409,
                code: 'StaleMemberHandle',
                error: `Unknown worker handle ${cleanHandle} in generation ${winState.activeHandleGen}`,
            };
        }

        return {
            ok: true,
            windowId: targetWindowId,
            rootCascadeId: winState.rootCascadeId,
            memberId,
            memberHandle: cleanHandle,
            handleGen: winState.activeHandleGen,
        };
    }
}

export function createWindowOverlayHandleTable(options?: { maxRetainedGenerations?: number }): WindowOverlayHandleTable {
    return new WindowOverlayHandleTable(options);
}

export function mintWindowWorkerHandles(
    table: WindowOverlayHandleTable,
    windowId: string,
    rootCascadeId: string,
    memberIds: readonly string[],
): MintWindowWorkerHandlesResult {
    return table.mintHandles(windowId, rootCascadeId, memberIds);
}

export function resolveActiveWorkerHandle(
    table: WindowOverlayHandleTable,
    params: Parameters<WindowOverlayHandleTable['resolveHandle']>[0],
): ResolveWorkerHandleResult {
    return table.resolveHandle(params);
}

/**
 * Concise, zero-patch launch instructions for opting into Chromium's documented
 * `--remote-debugging-port=0` flag across macOS, Windows, and Linux.
 */
export function getCdpPlatformGuide(platform: NodeJS.Platform = process.platform): CdpPlatformGuide {
    const command = getSafeCdpLaunchCommand(platform);
    if (platform === 'darwin') {
        return {
            platform: 'darwin',
            command,
            en: `Recommended: create the zero-patch CDP-badged Persistent Launcher (/Applications/Antigravity (CDP).app, fallback ~/Applications/Antigravity (CDP).app) via Settings or \`node scripts/install-app-plugin.mjs --setup-cdp-launcher\`. To pin it, drag "Antigravity (CDP).app" from Finder into your Dock — NEVER right-click the running Antigravity icon to choose "Keep in Dock" (that saves argless Antigravity.app). Or quit Antigravity App (Cmd+Q), wait ~5s for background shutdown (until the Dock dot disappears — running \`open -a\` during teardown silently drops \`--args\`), and run \`${command}\`. Auto-updates restart without CLI flags.`,
            zh: `推荐：在设置中一键创建带 CDP 角标的零侵入持久化启动器（优先 /Applications/Antigravity (CDP).app，无权限回退 ~/Applications/Antigravity (CDP).app，或运行 \`node scripts/install-app-plugin.mjs --setup-cdp-launcher\`）。固定程序坞时请直接从访达将「Antigravity (CDP).app」拖入程序坞，切勿右键运行中的图标选「在程序坞中保留」（否则会保存无参原版 Antigravity.app）。若手动启动，请先按 Cmd+Q 退出并等待约 5 秒后台清理完成（待程序坞指示灯消失，否则 open -a 会静默丢弃 --args），再执行 \`${command}\`。自动更新重启后需再次通过启动器或带参命令启动。`,
        };
    }
    if (platform === 'win32') {
        return {
            platform: 'win32',
            command,
            en: `Recommended: create the zero-patch Persistent Launcher shortcuts (OneDrive-aware Desktop & Start Menu, pointing directly to Antigravity.exe --remote-debugging-port=0 with native right-click "Pin to taskbar" and zero CMD flash) via Settings or \`node scripts/install-app-plugin.mjs --setup-cdp-launcher\`. Or close all Antigravity windows and tray processes first, then launch in PowerShell with \`${command}\` (or CMD / shortcut target: \`"%LOCALAPPDATA%\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0\`). Auto-updates restart without CLI flags.`,
            zh: `推荐：在设置中一键创建直连 Antigravity.exe --remote-debugging-port=0 的桌面（兼容 OneDrive）与开始菜单持久化快捷方式（支持原生右键「固定到任务栏」、无黑框闪烁；请勿直接右键运行中的任务栏图标固定；或运行 \`node scripts/install-app-plugin.mjs --setup-cdp-launcher\`）。若手动启动，请先完全退出 Antigravity（含托盘进程），再在 PowerShell 运行 \`${command}\`（或 CMD / 快捷方式目标 \`"%LOCALAPPDATA%\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0\`）。自动更新重启后需重新带参启动。`,
        };
    }
    return {
        platform: 'linux',
        command,
        en: `Recommended: create the zero-patch Persistent Launcher (~/.local/share/applications/antigravity-cdp.desktop) via Settings or \`node scripts/install-app-plugin.mjs --setup-cdp-launcher\`. On Ubuntu, pin "Antigravity (CDP)" from Show Apps / Application Launcher ("Pin to Dash" / "Add to Favorites") — avoid pinning the running Dock icon directly (StartupWMClass=Antigravity merges with the argless system entry). Or close all running Antigravity instances first, then launch with \`${command}\`. Auto-updates restart without CLI flags.`,
        zh: `推荐：在设置中一键创建零侵入持久化启动入口（~/.local/share/applications/antigravity-cdp.desktop，或运行 \`node scripts/install-app-plugin.mjs --setup-cdp-launcher\`）。Ubuntu 固定停靠栏时，请在「显示应用」菜单中搜索「Antigravity (CDP)」并选「固定到停靠栏 / 添加到收藏夹」，勿右键运行中的窗口图标固定（因 StartupWMClass=Antigravity 会与无参原版合并）。若手动启动，请先完全退出正在运行的 Antigravity，再运行 \`${command}\`。自动更新重启后需重新带参启动。`,
    };
}

// ─── Loopback & Hub Target Validation ────────────────────────────────────────

export interface CdpTargetInfo {
    id?: string;
    type?: string;
    title?: string;
    url?: string;
    webSocketDebuggerUrl?: string;
}

export function isLoopbackHostname(hostname: string): boolean {
    const clean = hostname.trim().toLowerCase();
    return LOOPBACK_HOSTNAMES.has(clean);
}

export function isLoopbackUrl(rawUrl: string, allowedProtocols: readonly string[] = ['http:', 'https:', 'ws:', 'wss:']): boolean {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) { return false; }
    try {
        const parsed = new URL(rawUrl.trim());
        if (!allowedProtocols.includes(parsed.protocol)) { return false; }
        if (parsed.username || parsed.password) { return false; }
        return isLoopbackHostname(parsed.hostname);
    } catch {
        return false;
    }
}

function parseSidecarWebPort(env: NodeJS.ProcessEnv = process.env): number[] {
    const ports: number[] = [];
    for (const raw of [env.ANTIGRAVITY_SIDECAR_WEB_PORT, env.ANTIGRAVITY_SIDECAR_PORT]) {
        if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) { continue; }
        const port = Number(raw.trim());
        if (Number.isSafeInteger(port) && port >= 1 && port <= 65535 && !ports.includes(port)) {
            ports.push(port);
        }
    }
    return ports;
}

function isExcludedSidecarOrDevToolsTitle(titleLower: string, isHttps = false): boolean {
    if (!titleLower) { return false; }
    if (titleLower.includes('devtools')) { return true; }
    // Antigravity Hub pages on https://127.0.0.1:<port>/ embed the active workspace or
    // conversation name in their title (e.g. "Swarm Fix - antigravity context monitor - Antigravity").
    // Never self-exclude a real HTTPS Hub window because of its workspace/conversation title.
    if (isHttps && (
        titleLower === 'antigravity'
        || titleLower.endsWith(' - antigravity')
        || titleLower.includes('jetski web')
        || titleLower === 'jetski'
    )) {
        return false;
    }
    return titleLower.includes('antigravity context monitor')
        || titleLower.includes('antigravity monitor')
        || titleLower.includes('antigravity 监控面板')
        || /\bswarm\b/i.test(titleLower);
}

export interface CdpBrowserVersionInfo {
    Browser?: string;
    'User-Agent'?: string;
    webSocketDebuggerUrl?: string;
}

/**
 * Select ALL positively identified Antigravity Hub target pages from CDP `/json/list` targets,
 * ordered highest-confidence first.
 *
 * Security guarantee:
 * - Requires POSITIVE Antigravity / Jetski Hub identification — NEVER score-selects an
 *   unidentified loopback page (e.g. a local dev server, notebook, or unrelated Electron page).
 * - Excludes unrelated websites, DevTools pages, extensions, `plugin://` targets, and sidecar views.
 */
export function selectAntigravityHubTargets(
    targets: readonly CdpTargetInfo[],
    options: { excludePorts?: readonly number[]; env?: NodeJS.ProcessEnv } = {},
): CdpTargetInfo[] {
    const excluded = new Set(options.excludePorts ?? []);
    for (const ownPort of parseSidecarWebPort(options.env ?? process.env)) {
        excluded.add(ownPort);
    }

    const scored: Array<{ target: CdpTargetInfo; score: number }> = [];
    const seenKeys = new Set<string>();

    for (const target of targets) {
        if (!target || target.type !== 'page') { continue; }
        if (!target.webSocketDebuggerUrl || !isLoopbackUrl(target.webSocketDebuggerUrl, ['ws:'])) {
            continue;
        }
        if (!target.url || /^plugin:\/\//i.test(target.url.trim()) || !isLoopbackUrl(target.url, ['http:', 'https:'])) {
            continue;
        }

        let parsedUrl: URL;
        try {
            parsedUrl = new URL(target.url);
        } catch {
            continue;
        }

        const port = parsedUrl.port ? Number(parsedUrl.port) : (parsedUrl.protocol === 'https:' ? 443 : 80);
        if (excluded.has(port)) { continue; }

        const pathname = parsedUrl.pathname || '/';
        // Never attach to sidecar API/full views or DevTools endpoints
        if (pathname.startsWith('/api/') || pathname === '/full') { continue; }

        const isHttps = parsedUrl.protocol === 'https:';
        const titleLower = (target.title || '').trim().toLowerCase();
        if (isExcludedSidecarOrDevToolsTitle(titleLower, isHttps)) {
            continue;
        }

        const isRootPath = pathname === '/' || pathname === '/index.html' || pathname.startsWith('/hub');
        const hasAgyTitle = titleLower === 'antigravity'
            || titleLower.endsWith(' - antigravity')
            || titleLower.includes('antigravity hub')
            || (isHttps && titleLower.includes('antigravity'));
        const isJetskiTitle = titleLower.includes('jetski web') || titleLower === 'jetski';

        // Positive Hub identification required: NEVER fall back to an unidentified loopback page!
        if (!hasAgyTitle && !isJetskiTitle) {
            continue;
        }

        let score: number;
        if (hasAgyTitle && isRootPath) {
            score = 100;
        } else if (isJetskiTitle && isRootPath) {
            score = 95;
        } else if (hasAgyTitle) {
            score = 75;
        } else {
            score = 70;
        }

        // Antigravity 2.33+ Desktop Hub serves over https://127.0.0.1:<port>/,
        // whereas sidecars use http://127.0.0.1:<port>/ or plugin://.
        if (isHttps) {
            score += 40;
        }

        const dedupKey = (target.id && target.id.trim()) || target.webSocketDebuggerUrl;
        if (seenKeys.has(dedupKey)) { continue; }
        seenKeys.add(dedupKey);
        scored.push({ target, score });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.map(entry => entry.target);
}

/**
 * Select the highest-confidence positively identified Antigravity Hub target page from CDP `/json/list` targets.
 * Guarantees unrelated websites, unidentified loopback pages, DevTools pages, extensions, and sidecar views are NEVER touched.
 */
export function selectAntigravityHubTarget(
    targets: readonly CdpTargetInfo[],
    options: { excludePorts?: readonly number[]; env?: NodeJS.ProcessEnv } = {},
): CdpTargetInfo | null {
    return selectAntigravityHubTargets(targets, options)[0] ?? null;
}

function fetchCdpJsonFromHost<T>(hostname: string, port: number, reqPath: string, timeoutMs: number): Promise<T> {
    return new Promise((resolve, reject) => {
        if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
            reject(new Error(`Invalid CDP port: ${port}`));
            return;
        }
        let settled = false;
        const finish = (err: Error | null, data?: T) => {
            if (settled) { return; }
            settled = true;
            if (err) { reject(err); } else { resolve(data as T); }
        };
        const req = http.request({
            hostname,
            port,
            path: reqPath,
            method: 'GET',
            timeout: timeoutMs,
        }, (res) => {
            if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
                res.resume();
                finish(new Error(`CDP ${reqPath} returned HTTP ${res.statusCode ?? 'unknown'}`));
                return;
            }
            const chunks: Buffer[] = [];
            let total = 0;
            res.on('data', (chunk: Buffer | string) => {
                const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
                total += buf.length;
                if (total > MAX_TARGETS_BODY_BYTES) {
                    req.destroy();
                    finish(new Error(`CDP ${reqPath} response exceeded size cap`));
                    return;
                }
                chunks.push(buf);
            });
            res.on('error', (err) => finish(err));
            res.on('end', () => {
                try {
                    finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8')) as T);
                } catch {
                    finish(new Error(`Failed to parse CDP ${reqPath} JSON`));
                }
            });
        });
        req.on('error', (err) => finish(err));
        req.on('timeout', () => {
            req.destroy();
            finish(new Error(`CDP ${reqPath} timed out`));
        });
        req.end();
    });
}

/**
 * Fetch CDP `/json/version` metadata from loopback to positively verify browser-session ownership.
 */
export async function fetchCdpBrowserVersion(
    port: number,
    timeoutMs = 2_000,
    options: { hosts?: readonly string[] } = {},
): Promise<CdpBrowserVersionInfo | null> {
    const hosts = options.hosts && options.hosts.length > 0 ? options.hosts : ['127.0.0.1', '::1'];
    for (let i = 0; i < hosts.length; i++) {
        try {
            const parsed = await fetchCdpJsonFromHost<unknown>(hosts[i], port, '/json/version', timeoutMs);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                return parsed as CdpBrowserVersionInfo;
            }
            return null;
        } catch (err) {
            if (i + 1 < hosts.length && isConnectionRefusedError(err)) {
                continue;
            }
            return null;
        }
    }
    return null;
}

function fetchCdpTargetsFromHost(hostname: string, port: number, timeoutMs: number): Promise<CdpTargetInfo[]> {
    return new Promise((resolve, reject) => {
        if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
            reject(new Error(`Invalid CDP port: ${port}`));
            return;
        }

        let settled = false;
        const finish = (err: Error | null, targets?: CdpTargetInfo[]) => {
            if (settled) { return; }
            settled = true;
            if (err) { reject(err); } else { resolve(targets || []); }
        };

        const req = http.request({
            hostname,
            port,
            path: '/json/list',
            method: 'GET',
            timeout: timeoutMs,
        }, (res) => {
            if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
                res.resume();
                finish(new Error(`CDP /json/list returned HTTP ${res.statusCode ?? 'unknown'}`));
                return;
            }
            const chunks: Buffer[] = [];
            let total = 0;
            res.on('data', (chunk: Buffer | string) => {
                const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
                total += buf.length;
                if (total > MAX_TARGETS_BODY_BYTES) {
                    req.destroy();
                    finish(new Error('CDP /json/list response exceeded size cap'));
                    return;
                }
                chunks.push(buf);
            });
            res.on('error', (err) => finish(err));
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                    if (!Array.isArray(parsed)) {
                        finish(new Error('CDP /json/list payload is not an array'));
                        return;
                    }
                    finish(null, parsed as CdpTargetInfo[]);
                } catch {
                    finish(new Error('Failed to parse CDP /json/list JSON'));
                }
            });
        });

        req.on('error', (err) => finish(err));
        req.on('timeout', () => {
            req.destroy();
            finish(new Error('CDP /json/list timed out'));
        });
        req.end();
    });
}

function isConnectionRefusedError(err: unknown): boolean {
    if (!err || typeof err !== 'object') { return false; }
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ECONNREFUSED') { return true; }
    const msg = err instanceof Error ? err.message : String(err);
    return /ECONNREFUSED/i.test(msg);
}

/**
 * Fetch the CDP target list from `http://127.0.0.1:<port>/json/list`,
 * falling back to IPv6 loopback `http://[::1]:<port>/json/list` if IPv4 returns `ECONNREFUSED`.
 */
export async function fetchCdpTargets(
    port: number,
    timeoutMs = 3_000,
    options: { hosts?: readonly string[] } = {},
): Promise<CdpTargetInfo[]> {
    const hosts = options.hosts && options.hosts.length > 0 ? options.hosts : ['127.0.0.1', '::1'];
    let lastErr: unknown;
    for (let i = 0; i < hosts.length; i++) {
        try {
            return await fetchCdpTargetsFromHost(hosts[i], port, timeoutMs);
        } catch (err) {
            lastErr = err;
            if (i + 1 < hosts.length && isConnectionRefusedError(err)) {
                continue;
            }
            throw err;
        }
    }
    throw (lastErr instanceof Error ? lastErr : new Error(String(lastErr ?? 'Failed to fetch CDP targets')));
}

// ─── Pure-Node RFC 6455 WebSocket Framing & CDP Client ───────────────────────

export const WS_OPCODE = {
    CONTINUATION: 0x0,
    TEXT: 0x1,
    BINARY: 0x2,
    CLOSE: 0x8,
    PING: 0x9,
    PONG: 0xa,
} as const;

export interface DecodedWebSocketMessage {
    opcode: number;
    payload: Buffer;
}

export function computeWebSocketAcceptKey(secWebSocketKey: string): string {
    return crypto.createHash('sha1').update(`${secWebSocketKey}${WS_MAGIC_GUID}`).digest('base64');
}

/**
 * Encode a single RFC 6455 WebSocket frame.
 * Client-to-server frames MUST set `mask: true` (default).
 */
export function encodeWebSocketFrame(options: {
    opcode: number;
    payload?: Buffer;
    fin?: boolean;
    mask?: boolean;
    maskKey?: Buffer;
}): Buffer {
    const fin = options.fin !== false;
    const mask = options.mask !== false;
    const payload = options.payload ?? Buffer.alloc(0);
    const len = payload.length;

    let headerLen = 2;
    if (len >= 126 && len <= 0xffff) {
        headerLen += 2;
    } else if (len > 0xffff) {
        headerLen += 8;
    }
    const maskLen = mask ? 4 : 0;
    const out = Buffer.allocUnsafe(headerLen + maskLen + len);

    out[0] = (fin ? 0x80 : 0x00) | (options.opcode & 0x0f);
    const maskBit = mask ? 0x80 : 0x00;
    let offset = 2;
    if (len < 126) {
        out[1] = maskBit | len;
    } else if (len <= 0xffff) {
        out[1] = maskBit | 126;
        out.writeUInt16BE(len, 2);
        offset = 4;
    } else {
        out[1] = maskBit | 127;
        out.writeBigUInt64BE(BigInt(len), 2);
        offset = 10;
    }

    if (mask) {
        const key = options.maskKey && options.maskKey.length === 4
            ? options.maskKey
            : crypto.randomBytes(4);
        key.copy(out, offset, 0, 4);
        offset += 4;
        for (let i = 0; i < len; i++) {
            out[offset + i] = payload[i] ^ key[i & 3];
        }
    } else if (len > 0) {
        payload.copy(out, offset);
    }

    return out;
}

/**
 * Streaming RFC 6455 frame decoder supporting fragmented data messages,
 * interleaved control frames (ping/pong/close), 16-bit & 64-bit extended lengths,
 * masked/unmasked frames, and arbitrary TCP chunk boundaries.
 */
export class WebSocketFrameDecoder {
    private _buf: Buffer = Buffer.alloc(0);
    private _fragOpcode: number | null = null;
    private _fragChunks: Buffer[] = [];
    private _fragTotalBytes = 0;
    private readonly _maxMessageBytes: number;

    constructor(maxMessageBytes = MAX_WS_FRAME_BYTES) {
        this._maxMessageBytes = maxMessageBytes;
    }

    push(chunk: Buffer): DecodedWebSocketMessage[] {
        if (chunk.length === 0) { return []; }
        this._buf = this._buf.length === 0 ? Buffer.from(chunk) : Buffer.concat([this._buf, chunk]);
        const messages: DecodedWebSocketMessage[] = [];

        while (this._buf.length >= 2) {
            const b0 = this._buf[0];
            const b1 = this._buf[1];
            const fin = (b0 & 0x80) !== 0;
            const opcode = b0 & 0x0f;
            const masked = (b1 & 0x80) !== 0;
            let payloadLen = b1 & 0x7f;
            let offset = 2;

            if (payloadLen === 126) {
                if (this._buf.length < 4) { break; }
                payloadLen = this._buf.readUInt16BE(2);
                offset = 4;
            } else if (payloadLen === 127) {
                if (this._buf.length < 10) { break; }
                const bigLen = this._buf.readBigUInt64BE(2);
                if (bigLen > BigInt(this._maxMessageBytes)) {
                    throw new Error(`WebSocket frame exceeds maximum allowed size (${this._maxMessageBytes} bytes)`);
                }
                payloadLen = Number(bigLen);
                offset = 10;
            }

            if (payloadLen > this._maxMessageBytes) {
                throw new Error(`WebSocket frame exceeds maximum allowed size (${this._maxMessageBytes} bytes)`);
            }

            const maskBytes = masked ? 4 : 0;
            const frameTotalLen = offset + maskBytes + payloadLen;
            if (this._buf.length < frameTotalLen) {
                break;
            }

            let payload = Buffer.from(this._buf.subarray(offset + maskBytes, frameTotalLen));
            if (masked) {
                const maskKey = this._buf.subarray(offset, offset + 4);
                for (let i = 0; i < payload.length; i++) {
                    payload[i] ^= maskKey[i & 3];
                }
            }
            this._buf = this._buf.subarray(frameTotalLen);

            // Control frames (opcode >= 0x8) may interleave inside fragmented data messages.
            if (opcode >= 0x8) {
                messages.push({ opcode, payload });
                continue;
            }

            if (opcode === WS_OPCODE.CONTINUATION) {
                if (this._fragOpcode === null) {
                    throw new Error('Unexpected WebSocket continuation frame');
                }
                this._fragTotalBytes += payload.length;
                if (this._fragTotalBytes > this._maxMessageBytes) {
                    throw new Error('Fragmented WebSocket message exceeds maximum allowed size');
                }
                this._fragChunks.push(payload);
                if (fin) {
                    const combined = Buffer.concat(this._fragChunks);
                    const finalOpcode = this._fragOpcode;
                    this._fragOpcode = null;
                    this._fragChunks = [];
                    this._fragTotalBytes = 0;
                    messages.push({ opcode: finalOpcode, payload: combined });
                }
            } else if (!fin) {
                if (this._fragOpcode !== null) {
                    throw new Error('Received new data frame while fragmented message is incomplete');
                }
                this._fragOpcode = opcode;
                this._fragChunks = [payload];
                this._fragTotalBytes = payload.length;
            } else {
                messages.push({ opcode, payload });
            }
        }

        return messages;
    }
}

export interface CdpClientLike {
    readonly isOpen: boolean;
    send<T = unknown>(method: string, params?: Record<string, unknown>, timeoutMs?: number): Promise<T>;
    evaluate<T = unknown>(expression: string, timeoutMs?: number): Promise<T>;
    onClose?(listener: () => void): () => void;
    onEvent?(listener: (method: string, params?: Record<string, unknown>) => void): () => void;
    close(): Promise<void>;
}

interface PendingCdpCall {
    resolve: (val: unknown) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
}

/**
 * Lightweight, zero-dependency Chrome DevTools Protocol WebSocket client
 * using `node:http` Upgrade + RFC 6455 framing. Strictly enforces loopback targets.
 */
export class CdpWebSocketClient implements CdpClientLike {
    private readonly _socket: net.Socket;
    private readonly _decoder = new WebSocketFrameDecoder();
    private readonly _pending = new Map<number, PendingCdpCall>();
    private readonly _closeListeners = new Set<() => void>();
    private readonly _eventListeners = new Set<(method: string, params?: Record<string, unknown>) => void>();
    private _nextId = 1;
    private _closed = false;

    private constructor(socket: net.Socket, initialHead?: Buffer) {
        this._socket = socket;
        this._socket.on('data', (chunk: Buffer) => this._handleData(chunk));
        this._socket.on('error', (err) => this._failAll(err));
        this._socket.on('close', () => this._failAll(new Error('CDP WebSocket closed')));
        if (initialHead && initialHead.length > 0) {
            this._handleData(initialHead);
        }
    }

    get isOpen(): boolean {
        return !this._closed && !this._socket.destroyed;
    }

    onClose(listener: () => void): () => void {
        if (this._closed) {
            try { listener(); } catch { /* ignore */ }
            return () => {};
        }
        this._closeListeners.add(listener);
        return () => { this._closeListeners.delete(listener); };
    }

    onEvent(listener: (method: string, params?: Record<string, unknown>) => void): () => void {
        this._eventListeners.add(listener);
        return () => { this._eventListeners.delete(listener); };
    }

    static connect(wsUrl: string, options: { timeoutMs?: number } = {}, authority?: typeof overlayAuthority): Promise<CdpWebSocketClient> {
        if (authority !== overlayAuthority) { return Promise.reject(forbiddenOverlayCall()); }
        return new Promise((resolve, reject) => {
            if (!isLoopbackUrl(wsUrl, ['ws:'])) {
                reject(new Error(`Refusing non-loopback or unsupported CDP WebSocket URL: ${wsUrl}`));
                return;
            }
            const parsed = new URL(wsUrl);
            const port = parsed.port ? Number(parsed.port) : 80;
            const timeoutMs = options.timeoutMs ?? DEFAULT_CDP_TIMEOUT_MS;
            const key = crypto.randomBytes(16).toString('base64');
            const expectedAccept = computeWebSocketAcceptKey(key);

            let settled = false;
            const settle = (err: Error | null, client?: CdpWebSocketClient) => {
                if (settled) { return; }
                settled = true;
                clearTimeout(connectTimer);
                if (err) { reject(err); } else { resolve(client!); }
            };

            const req = http.request({
                hostname: parsed.hostname.replace(/^\[|\]$/g, ''),
                port,
                path: `${parsed.pathname}${parsed.search}`,
                method: 'GET',
                headers: {
                    'Connection': 'Upgrade',
                    'Upgrade': 'websocket',
                    'Sec-WebSocket-Version': '13',
                    'Sec-WebSocket-Key': key,
                },
            });

            const connectTimer = setTimeout(() => {
                req.destroy();
                settle(new Error(`CDP WebSocket handshake timed out after ${timeoutMs}ms`));
            }, timeoutMs);

            req.on('upgrade', (res, socket, head) => {
                const accept = typeof res.headers['sec-websocket-accept'] === 'string'
                    ? res.headers['sec-websocket-accept'].trim()
                    : '';
                if (res.statusCode !== 101 || accept !== expectedAccept) {
                    socket.destroy();
                    settle(new Error('CDP WebSocket handshake rejected (invalid 101/Sec-WebSocket-Accept)'));
                    return;
                }
                const client = new CdpWebSocketClient(socket, head);
                settle(null, client);
            });

            req.on('response', (res) => {
                res.resume();
                settle(new Error(`CDP WebSocket upgrade failed with HTTP ${res.statusCode ?? 'unknown'}`));
            });

            req.on('error', (err) => {
                settle(err);
            });

            req.end();
        });
    }

    send<T = unknown>(
        method: string,
        params: Record<string, unknown> = {},
        timeoutMs = DEFAULT_CDP_TIMEOUT_MS,
    ): Promise<T> {
        if (!overlayMethods.has(method)) { throw forbiddenOverlayCall(); }
        if (method === 'Runtime.evaluate') {
            const expression = pendingOverlayExpressions.get(this);
            if (expression === undefined || Object.getOwnPropertyDescriptor(params, 'expression')?.value !== expression) {
                throw forbiddenOverlayCall();
            }
            pendingOverlayExpressions.delete(this);
            params = { expression, returnByValue: true, awaitPromise: false };
        } else if (method === 'Runtime.addBinding') {
            if (Reflect.ownKeys(params).length !== 1
                || Object.getOwnPropertyDescriptor(params, 'name')?.value !== CDP_ACTION_BINDING_NAME) {
                throw forbiddenOverlayCall();
            }
            params = { name: CDP_ACTION_BINDING_NAME };
        } else {
            if (Reflect.ownKeys(params).length !== 0) { throw forbiddenOverlayCall(); }
            params = {};
        }
        if (!this.isOpen) {
            return Promise.reject(new Error('CDP WebSocket is not open'));
        }
        const id = this._nextId++;
        const payload = Buffer.from(JSON.stringify({ id, method, params }), 'utf8');
        const frame = encodeWebSocketFrame({ opcode: WS_OPCODE.TEXT, payload, fin: true, mask: true });

        return new Promise<T>((resolve, reject) => {
            const timer = setTimeout(() => {
                this._pending.delete(id);
                reject(new Error(`CDP call ${method} timed out after ${timeoutMs}ms`));
            }, timeoutMs);

            this._pending.set(id, {
                resolve: (val) => resolve(val as T),
                reject,
                timer,
            });

            try {
                this._socket.write(frame);
            } catch (err) {
                clearTimeout(timer);
                this._pending.delete(id);
                reject(err instanceof Error ? err : new Error(String(err)));
            }
        });
    }

    async evaluate<T = unknown>(expression: string, timeoutMs = DEFAULT_CDP_TIMEOUT_MS): Promise<T> {
        const res = await this.send<{
            result?: { value?: T; description?: string };
            exceptionDetails?: { text?: string; exception?: { description?: string } };
        }>('Runtime.evaluate', {
            expression,
            returnByValue: true,
            awaitPromise: false,
        }, timeoutMs);
        if (res?.exceptionDetails) {
            const desc = res.exceptionDetails.exception?.description
                || res.exceptionDetails.text
                || 'CDP Runtime.evaluate exception';
            throw new Error(desc);
        }
        return res?.result?.value as T;
    }

    async close(): Promise<void> {
        if (this._closed) { return; }
        this._closed = true;
        try {
            if (!this._socket.destroyed) {
                const closeFrame = encodeWebSocketFrame({ opcode: WS_OPCODE.CLOSE, mask: true });
                this._socket.write(closeFrame);
                this._socket.end();
            }
        } catch {
            // ignore socket close errors
        } finally {
            this._socket.destroy();
            this._failAll(new Error('CDP WebSocket closed by client'));
        }
    }

    private _handleData(chunk: Buffer): void {
        let messages: DecodedWebSocketMessage[];
        try {
            messages = this._decoder.push(chunk);
        } catch (err) {
            this._socket.destroy();
            this._failAll(err instanceof Error ? err : new Error(String(err)));
            return;
        }

        for (const msg of messages) {
            if (msg.opcode === WS_OPCODE.PING) {
                if (this.isOpen) {
                    const pong = encodeWebSocketFrame({ opcode: WS_OPCODE.PONG, payload: msg.payload, mask: true });
                    try { this._socket.write(pong); } catch { /* ignore */ }
                }
                continue;
            }
            if (msg.opcode === WS_OPCODE.CLOSE) {
                this._closed = true;
                this._socket.destroy();
                this._failAll(new Error('CDP WebSocket closed by peer'));
                return;
            }
            if (msg.opcode === WS_OPCODE.TEXT) {
                this._handleTextMessage(msg.payload.toString('utf8'));
            }
        }
    }

    private _handleTextMessage(raw: string): void {
        let parsed: {
            id?: number;
            method?: string;
            params?: Record<string, unknown>;
            result?: unknown;
            error?: { code?: number; message?: string };
        };
        try {
            parsed = JSON.parse(raw);
        } catch {
            return;
        }
        if (typeof parsed.id !== 'number') {
            if (parsed.method && overlayEvents.has(parsed.method) && this._eventListeners.size > 0) {
                for (const listener of [...this._eventListeners]) {
                    try { listener(parsed.method, parsed.params); } catch { /* ignore */ }
                }
            }
            return;
        }
        const pending = this._pending.get(parsed.id);
        if (!pending) { return; }
        this._pending.delete(parsed.id);
        clearTimeout(pending.timer);
        if (parsed.error) {
            pending.reject(new Error(`CDP error ${parsed.error.code ?? ''}: ${parsed.error.message || 'unknown'}`.trim()));
        } else {
            pending.resolve(parsed.result);
        }
    }

    private _failAll(err: Error): void {
        const wasOpen = !this._closed;
        this._closed = true;
        for (const [id, pending] of this._pending.entries()) {
            this._pending.delete(id);
            clearTimeout(pending.timer);
            pending.reject(err);
        }
        if (wasOpen && this._closeListeners.size > 0) {
            const listeners = [...this._closeListeners];
            this._closeListeners.clear();
            for (const listener of listeners) {
                try { listener(); } catch { /* ignore */ }
            }
        }
    }
}

// ─── Authenticated Loopback Action Bridge ────────────────────────────────────

export interface OverlayBridgeValidationResult {
    ok: boolean;
    status: number;
    origin?: string;
    error?: string;
}

export function generateSessionToken(): string {
    return crypto.randomBytes(32).toString('hex');
}

export function constantTimeTokenEquals(actual: string, expected: string): boolean {
    if (!actual || !expected) { return false; }
    const a = Buffer.from(actual, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) { return false; }
    return crypto.timingSafeEqual(a, b);
}

/**
 * Strictly validate an incoming loopback overlay bridge request:
 * 1. `Origin` header MUST exist and parse to a loopback `http:`/`https:` origin
 *    (and match `allowedOrigin` when pinned to a specific Hub target).
 * 2. `X-Monitor-Token` MUST match the 256-bit random session token in constant time
 *    (unless `isPreflight` is true for CORS `OPTIONS`).
 */
export function validateOverlayBridgeRequest(params: {
    originHeader: string | undefined;
    tokenHeader: string | undefined;
    expectedToken: string;
    allowedOrigin?: string;
    isPreflight?: boolean;
}): OverlayBridgeValidationResult {
    const rawOrigin = typeof params.originHeader === 'string' ? params.originHeader.trim() : '';
    if (!rawOrigin || rawOrigin === 'null') {
        return { ok: false, status: 403, error: 'Missing or null Origin header' };
    }
    let parsedOrigin: URL;
    try {
        parsedOrigin = new URL(rawOrigin);
    } catch {
        return { ok: false, status: 403, error: 'Malformed Origin header' };
    }
    if ((parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:')
        || !isLoopbackHostname(parsedOrigin.hostname)) {
        return { ok: false, status: 403, error: 'Non-loopback Origin rejected' };
    }
    const normalizedOrigin = parsedOrigin.origin;
    if (params.allowedOrigin && normalizedOrigin !== params.allowedOrigin) {
        return { ok: false, status: 403, error: 'Origin does not match authorized Antigravity Hub target' };
    }

    if (!params.isPreflight) {
        const provided = typeof params.tokenHeader === 'string' ? params.tokenHeader.trim() : '';
        if (!constantTimeTokenEquals(provided, params.expectedToken)) {
            return { ok: false, status: 401, error: 'Invalid or missing X-Monitor-Token' };
        }
    }

    return { ok: true, status: 200, origin: normalizedOrigin };
}

export interface OverlayTargetGrant {
    targetId: string;
    token: string;
    allowedOrigin: string;
    allowedCommands: ReadonlySet<CdpOverlayBridgeActionCommand>;
    issuedAt: number;
    targetUrl: string;
}

export interface OverlayActionBridgeHandle {
    readonly url: string;
    readonly port: number;
    readonly token: string;
    setAllowedOrigin(origin: string | undefined): void;
    registerTargetGrant?(grant: OverlayTargetGrant): void;
    revokeTargetGrant?(targetId: string): void;
    revokeAllGrants?(): void;
    validateGrant?(token: string, origin?: string, command?: CdpOverlayBridgeActionCommand): boolean;
    close(): Promise<void>;
}

function parseLoopbackOriginHeader(rawOrigin: string | undefined): { ok: true; origin: string } | { ok: false; error: string } {
    const clean = typeof rawOrigin === 'string' ? rawOrigin.trim() : '';
    if (!clean || clean === 'null') {
        return { ok: false, error: 'Missing or null Origin header' };
    }
    let parsed: URL;
    try {
        parsed = new URL(clean);
    } catch {
        return { ok: false, error: 'Malformed Origin header' };
    }
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:')
        || !isLoopbackHostname(parsed.hostname)) {
        return { ok: false, error: 'Non-loopback Origin rejected' };
    }
    return { ok: true, origin: parsed.origin };
}

export type CdpOverlayBridgeExtendedAction = CdpOverlayBridgeAction & {
    memberHandle?: string;
    handleGen?: number;
};

export type CdpOverlayActionFailureResult = {
    ok: false;
    statusCode?: number;
    code?: string;
    error?: string;
};

type OverlayActionResponse = Omit<CdpOverlayActionReceipt, 'reqId'>;
type OverlayActionHandler = (
    action: CdpOverlayBridgeExtendedAction,
) => Promise<void | CdpFocusAck | CdpOverlayActionFailureResult> | void | CdpFocusAck | CdpOverlayActionFailureResult;

/** Both transports accept the same capabilities, payloads and window-scoped worker handles. */
async function dispatchOverlayAction(
    parsed: Record<string, unknown>,
    grant: OverlayTargetGrant | null,
    handler: OverlayActionHandler | undefined,
    stillActive: () => boolean,
): Promise<OverlayActionResponse> {
    const command = (typeof parsed.command === 'string' ? parsed.command.trim() : '') as CdpOverlayBridgeActionCommand;
    if (!ALLOWED_BRIDGE_COMMANDS.has(command) || (grant && !grant.allowedCommands.has(command))) {
        return { ok: false, statusCode: 400, error: 'Unsupported overlay action' };
    }
    const action: CdpOverlayBridgeExtendedAction = {
        command,
        source: parsed.source === 'composer' || parsed.source === 'topbar' ? parsed.source : undefined,
        ...(grant ? { targetId: grant.targetId } : {}),
    };
    if (parsed.memberHandle !== undefined || parsed.handleGen !== undefined) {
        const handle = typeof parsed.memberHandle === 'string' ? parsed.memberHandle.trim() : '';
        const gen = parsed.handleGen;
        if (command !== 'openPanel' || !WORKER_MEMBER_HANDLE_RE.test(handle)
            || typeof gen !== 'number' || !Number.isSafeInteger(gen) || gen < 0) {
            return { ok: false, statusCode: 400, error: 'Invalid worker memberHandle or handleGen payload' };
        }
        action.memberHandle = handle;
        action.handleGen = gen;
    }
    if (command === 'focusConversation') {
        const conversationId = parseOverlayConversationId(parsed.conversationId);
        const isNewConversation = parsed.isNewConversation === true;
        const revision = parsed.focusRevision;
        if ((parsed.conversationId !== undefined && conversationId === undefined)
            || (conversationId === undefined && !isNewConversation)
            || (revision !== undefined && (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0))) {
            return { ok: false, statusCode: 400, error: 'Invalid conversation focus payload' };
        }
        action.conversationId = conversationId ?? null;
        action.isNewConversation = isNewConversation;
        if (typeof revision === 'number') { action.focusRevision = revision; }
    } else {
        const targetTab = parseOverlayTargetTab(parsed.targetTab);
        if (targetTab) { action.targetTab = targetTab as CdpOverlayTargetTab; }
    }

    // Navigation, detach, or disposal can revoke a grant in the same socket read.
    await Promise.resolve();
    if (!stillActive()) { return { ok: false, statusCode: 401, error: 'Overlay target grant was revoked' }; }
    try {
        const outcome = await handler?.(action);
        if (outcome && typeof outcome === 'object' && 'ok' in outcome && outcome.ok === false) {
            if (outcome.statusCode === 409 || outcome.code === 'StaleMemberHandle') {
                return { ok: false, statusCode: 409, code: 'StaleMemberHandle', error: 'StaleMemberHandle' };
            }
            const statusCode = outcome.statusCode && outcome.statusCode >= 400 && outcome.statusCode < 600
                ? outcome.statusCode : 500;
            return { ok: false, statusCode, error: 'Action handler failed' };
        }
        if (command === 'focusConversation' && outcome && typeof outcome === 'object' && 'accepted' in outcome) {
            return { ok: true, command, result: { accepted: outcome.accepted, ackFocusRevision: outcome.ackFocusRevision } };
        }
        return { ok: true, command };
    } catch (err) {
        const failure = err as { statusCode?: number; code?: string } | undefined;
        if (failure?.statusCode === 409 || failure?.code === 'StaleMemberHandle') {
            return { ok: false, statusCode: 409, code: 'StaleMemberHandle', error: 'StaleMemberHandle' };
        }
        return { ok: false, statusCode: 500, error: 'Action handler failed' };
    }
}

/**
 * Start a loopback-only (`127.0.0.1`) authenticated HTTP bridge for overlay quick actions
 * (`openPanel`, `refresh`, `togglePause`, `focusConversation`).
 * Enforces strict loopback `Origin`, per-target 256-bit `X-Monitor-Token` grants,
 * minimal capability checks, and immediate revocation on navigation/detach/restart.
 */
export async function createOverlayActionBridge(options: {
    onAction?: OverlayActionHandler;
    allowedOrigin?: string;
    token?: string;
} = {}): Promise<OverlayActionBridgeHandle> {
    const token = options.token && options.token.length >= 32 ? options.token : generateSessionToken();
    let allowedOrigin = options.allowedOrigin;
    const targetGrants = new Map<string, OverlayTargetGrant>();
    let grantModeActive = false;

    function findMatchingTargetGrant(
        providedToken: string,
        normalizedOrigin: string | undefined,
        command?: CdpOverlayBridgeActionCommand,
    ): OverlayTargetGrant | null {
        if (!providedToken || !normalizedOrigin) { return null; }
        let matched: OverlayTargetGrant | null = null;
        for (const grant of targetGrants.values()) {
            const originMatches = grant.allowedOrigin === normalizedOrigin;
            const tokenMatches = constantTimeTokenEquals(providedToken, grant.token);
            const cmdMatches = !command || grant.allowedCommands.has(command);
            if (originMatches && tokenMatches && cmdMatches && !matched) {
                matched = grant;
            }
        }
        return matched;
    }

    function hasActiveGrantForOrigin(normalizedOrigin: string): boolean {
        for (const grant of targetGrants.values()) {
            if (grant.allowedOrigin === normalizedOrigin) {
                return true;
            }
        }
        return false;
    }

    function validateGrant(
        providedToken: string,
        originHeader?: string,
        command?: CdpOverlayBridgeActionCommand,
    ): boolean {
        const trimmedToken = typeof providedToken === 'string' ? providedToken.trim() : '';
        if (!trimmedToken) { return false; }
        const parsed = parseLoopbackOriginHeader(originHeader);
        if (!parsed.ok || !parsed.origin) { return false; }
        const normalizedOrigin = parsed.origin;
        if (grantModeActive) {
            return findMatchingTargetGrant(trimmedToken, normalizedOrigin, command) !== null;
        }
        if (allowedOrigin && normalizedOrigin !== allowedOrigin) {
            return false;
        }
        if (command && !ALLOWED_BRIDGE_COMMANDS.has(command)) {
            return false;
        }
        return constantTimeTokenEquals(trimmedToken, token);
    }

    const server = http.createServer((req, res) => {
        const method = (req.method || 'GET').toUpperCase();
        const pathname = (req.url || '/').split('?')[0];
        const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
        const tokenHeader = typeof req.headers['x-monitor-token'] === 'string' ? req.headers['x-monitor-token'] : undefined;

        const send = (status: number, body: Record<string, unknown>, corsOrigin?: string) => {
            const headers: Record<string, string> = {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
            };
            if (corsOrigin) {
                headers['Access-Control-Allow-Origin'] = corsOrigin;
                headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
                headers['Access-Control-Allow-Headers'] = 'Content-Type, X-Monitor-Token';
                headers['Vary'] = 'Origin';
            }
            res.writeHead(status, headers);
            res.end(JSON.stringify(body));
        };

        // This bridge advertises its literal IPv4 loopback endpoint. Bind HTTP
        // authority to the same listener before preflight, authorization or body reads.
        if (req.headers.host !== `127.0.0.1:${req.socket.localPort}`) {
            send(403, { ok: false, error: 'Host does not match the overlay bridge' });
            return;
        }

        if (pathname !== '/api/overlay/action') {
            send(404, { ok: false, error: 'Not Found' });
            return;
        }

        if (method === 'OPTIONS') {
            if (grantModeActive) {
                const parsed = parseLoopbackOriginHeader(originHeader);
                if (!parsed.ok) {
                    send(403, { ok: false, error: parsed.error });
                    return;
                }
                if (!hasActiveGrantForOrigin(parsed.origin)) {
                    send(403, { ok: false, error: 'Origin does not match any active Antigravity Hub target' });
                    return;
                }
                res.writeHead(204, {
                    'Access-Control-Allow-Origin': parsed.origin,
                    'Access-Control-Allow-Methods': 'POST, OPTIONS',
                    'Access-Control-Allow-Headers': 'Content-Type, X-Monitor-Token',
                    'Access-Control-Max-Age': '300',
                    'Vary': 'Origin',
                });
                res.end();
                return;
            }
            const check = validateOverlayBridgeRequest({
                originHeader,
                tokenHeader,
                expectedToken: token,
                allowedOrigin,
                isPreflight: true,
            });
            if (!check.ok) {
                send(check.status, { ok: false, error: check.error });
                return;
            }
            res.writeHead(204, {
                'Access-Control-Allow-Origin': check.origin!,
                'Access-Control-Allow-Methods': 'POST, OPTIONS',
                'Access-Control-Allow-Headers': 'Content-Type, X-Monitor-Token',
                'Access-Control-Max-Age': '300',
                'Vary': 'Origin',
            });
            res.end();
            return;
        }

        if (method !== 'POST') {
            send(405, { ok: false, error: 'Method Not Allowed' });
            return;
        }

        let matchedOrigin: string;
        let matchedGrant: OverlayTargetGrant | null = null;
        if (grantModeActive) {
            const parsed = parseLoopbackOriginHeader(originHeader);
            if (!parsed.ok) {
                send(403, { ok: false, error: parsed.error });
                return;
            }
            if (!hasActiveGrantForOrigin(parsed.origin)) {
                send(403, { ok: false, error: 'Origin does not match any active Antigravity Hub target' });
                return;
            }
            const provided = typeof tokenHeader === 'string' ? tokenHeader.trim() : '';
            matchedGrant = findMatchingTargetGrant(provided, parsed.origin);
            if (!matchedGrant) {
                send(401, { ok: false, error: 'Invalid, revoked, or mismatched X-Monitor-Token' });
                return;
            }
            matchedOrigin = parsed.origin;
        } else {
            const check = validateOverlayBridgeRequest({
                originHeader,
                tokenHeader,
                expectedToken: token,
                allowedOrigin,
                isPreflight: false,
            });
            if (!check.ok) {
                send(check.status, { ok: false, error: check.error });
                return;
            }
            matchedOrigin = check.origin!;
        }

        const mediaType = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
        if (mediaType !== 'application/json') {
            send(415, { ok: false, error: 'Content-Type must be application/json' }, matchedOrigin);
            return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        let finished = false;
        req.on('data', (chunk: Buffer | string) => {
            if (finished) { return; }
            const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
            total += buf.length;
            if (total > MAX_BRIDGE_BODY_BYTES) {
                finished = true;
                req.resume();
                send(413, { ok: false, error: 'Payload too large' }, matchedOrigin);
                return;
            }
            chunks.push(buf);
        });
        req.on('error', () => {
            if (!finished) {
                finished = true;
                send(400, { ok: false, error: 'Request stream error' }, matchedOrigin);
            }
        });
        req.on('end', () => {
            if (finished) { return; }
            finished = true;
            if (grantModeActive && (!matchedGrant || targetGrants.get(matchedGrant.targetId) !== matchedGrant)) {
                send(401, { ok: false, error: 'Overlay target grant was revoked' }, matchedOrigin);
                return;
            }
            let parsed: Record<string, unknown>;
            try {
                const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                if (!json || typeof json !== 'object' || Array.isArray(json)) {
                    send(400, { ok: false, error: 'Invalid JSON body' }, matchedOrigin);
                    return;
                }
                parsed = json as Record<string, unknown>;
            } catch {
                send(400, { ok: false, error: 'Malformed JSON body' }, matchedOrigin);
                return;
            }
            void dispatchOverlayAction(parsed, matchedGrant, options.onAction, () => (
                !grantModeActive || Boolean(matchedGrant && targetGrants.get(matchedGrant.targetId) === matchedGrant)
            )).then(({ statusCode, ...body }) => send(statusCode ?? 200, body, matchedOrigin));
        });
    });

    const activeSockets = new Set<net.Socket>();
    server.on('connection', (socket) => {
        activeSockets.add(socket);
        socket.on('close', () => activeSockets.delete(socket));
    });

    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
            server.off('error', reject);
            resolve();
        });
    });

    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    let closePromise: Promise<void> | null = null;

    return {
        url: `http://127.0.0.1:${port}`,
        port,
        token,
        setAllowedOrigin(nextOrigin: string | undefined) {
            allowedOrigin = nextOrigin;
        },
        registerTargetGrant(grant: OverlayTargetGrant) {
            grantModeActive = true;
            targetGrants.set(grant.targetId, grant);
        },
        revokeTargetGrant(targetId: string) {
            targetGrants.delete(targetId);
        },
        revokeAllGrants() {
            targetGrants.clear();
        },
        validateGrant,
        close(): Promise<void> {
            grantModeActive = true;
            targetGrants.clear();
            if (closePromise) { return closePromise; }
            closePromise = new Promise<void>((resolve) => {
                server.close(() => resolve());
                if (typeof server.closeIdleConnections === 'function') {
                    server.closeIdleConnections();
                }
                for (const s of activeSockets) { s.destroy(); }
                activeSockets.clear();
            });
            return closePromise;
        },
    };
}

// ─── High-Level Opt-In Ambient Overlay Manager ───────────────────────────────

export interface CdpAmbientOverlayManagerOptions {
    payloadForTarget?: (targetId: string, common: CdpOverlayPayload) => CdpOverlayExtendedPayload;
    platform?: NodeJS.Platform;
    env?: NodeJS.ProcessEnv;
    reconnectBackoffMs?: number;
    /** Fast recovery polling interval (2–3s default: 2500ms) when in `no_hub_target` / macOS Dock reopen state. */
    fastRecoveryBackoffMs?: number;
    enableActionBridge?: boolean;
    excludeTargetPorts?: readonly number[];
    onBridgeAction?: OverlayActionHandler;
    log?: (msg: string) => void;
    now?: () => number;
    // Injectable dependencies for deterministic testing
    discoverActivePort?: (opts?: { customUserDataDir?: string }) => DevToolsActivePortInfo | null;
    inspectHostProcess?: () => HostProcessInspectionResult | Promise<HostProcessInspectionResult>;
    inspectLauncher?: () => CdpLauncherStatus;
    fetchVersion?: (port: number) => Promise<CdpBrowserVersionInfo | null>;
    fetchTargets?: (port: number) => Promise<CdpTargetInfo[]>;
    connectClient?: (wsUrl: string) => Promise<CdpClientLike>;
    createBridge?: (opts: {
        onAction?: OverlayActionHandler;
        allowedOrigin?: string;
    }) => Promise<OverlayActionBridgeHandle>;
}

export interface CdpAmbientOverlayManager {
    getStatus(): CdpStatus;
    setToggles(toggles: CdpOverlayToggles): Promise<CdpStatus>;
    updatePayload(payload: CdpOverlayPayload): Promise<CdpStatus>;
    recheck?(): Promise<CdpStatus>;
    addExcludedPort?(port: number): void;
    /** Validate a per-target overlay bridge token + origin + optional minimal capability command. */
    validateBridgeGrant?(token: string, origin?: string, command?: CdpOverlayBridgeActionCommand): boolean;
    resolveBridgeTargetId?(token: string, origin?: string, command?: CdpOverlayBridgeActionCommand): string | undefined;
    /** Inspect active target grants (without exposing secret tokens). */
    getActiveGrants?(): ReadonlyArray<{ targetId: string; allowedOrigin: string; targetUrl: string }>;
    dispose(): Promise<void>;
}

interface AttachedHubTarget {
    targetId: string;
    wsUrl: string;
    targetUrl: string;
    targetTitle?: string;
    allowedOrigin: string;
    client: CdpClientLike;
    bootstrapped: boolean;
    confirmedPaint?: { grant: OverlayTargetGrant; authenticated: boolean; value: string | null };
    grant: OverlayTargetGrant;
    bindingReady: boolean;
    mainFrameId?: string;
    /** Identity also changes when Chromium reuses an executionContextId after navigation. */
    mainContext?: { id: number };
    unsubClose?: () => void;
    unsubEvent?: () => void;
}

/**
 * Manages the full opt-in lifecycle for Antigravity App ambient Shadow DOM overlays:
 * - Strictly disabled by default (ZERO CDP discovery, ZERO OS process probing, ZERO socket/eval until enabled).
 * - Multi-window trust isolation: requires positive host/browser-session/Hub identification,
 *   explicit `--remote-debugging-port=N` outranking stale `DevToolsActivePort`,
 *   per-target allowed Origin & 256-bit minimal-capability action credential, and immediate
 *   grant revocation on navigation, reload, detach, close, disable, or restart.
 */
export function createCdpAmbientOverlayManager(
    options: CdpAmbientOverlayManagerOptions = {},
): CdpAmbientOverlayManager & {
    recheck(): Promise<CdpStatus>;
    addExcludedPort(port: number): void;
    validateBridgeGrant(token: string, origin?: string, command?: CdpOverlayBridgeActionCommand): boolean;
    getActiveGrants(): ReadonlyArray<{ targetId: string; allowedOrigin: string; targetUrl: string }>;
} {
    const platform = options.platform ?? process.platform;
    const env = options.env ?? process.env;
    const reconnectBackoffMs = options.reconnectBackoffMs ?? DEFAULT_RECONNECT_BACKOFF_MS;
    const fastRecoveryBackoffMs = typeof options.fastRecoveryBackoffMs === 'number'
        && Number.isFinite(options.fastRecoveryBackoffMs)
        && options.fastRecoveryBackoffMs >= 10
        ? options.fastRecoveryBackoffMs
        : DEFAULT_FAST_RECOVER_BACKOFF_MS;
    const enableActionBridge = options.enableActionBridge !== false;
    const nowFn = options.now ?? (() => Date.now());
    const log = options.log ?? (() => {});
    const dynamicExcludedPorts = new Set<number>();

    function addExcludedPort(port: number): void {
        if (Number.isSafeInteger(port) && port >= 1 && port <= 65535) {
            dynamicExcludedPorts.add(port);
        }
    }

    const discoverPortFn = options.discoverActivePort
        ?? ((discOpts?: { customUserDataDir?: string }) => discoverDevToolsActivePort({
            platform,
            env,
            customUserDataDir: discOpts?.customUserDataDir,
        }));

    // Low-frequency cached host process inspection (async on Windows; ZERO OS probing while disabled)
    let cachedWindowsHostInfo: HostProcessInspectionResult | null = null;
    let lastWindowsHostProbeAt = -Infinity;
    let windowsHostProbeInFlight: Promise<HostProcessInspectionResult> | null = null;

    async function inspectHostProcessAsync(forceRefresh = false): Promise<HostProcessInspectionResult> {
        const runProbe = async (): Promise<HostProcessInspectionResult> => {
            if (options.inspectHostProcess) {
                return await Promise.resolve(options.inspectHostProcess());
            }
            // When a test injects `discoverActivePort` without `inspectHostProcess`, keep it hermetic
            // rather than inspecting the live developer/CI host process tree.
            if (options.discoverActivePort) {
                return { found: false, hasRemoteDebuggingFlag: false };
            }
            return inspectAntigravityHostProcessAsync({ platform });
        };

        if (platform === 'win32') {
            const nowMs = nowFn();
            if (!forceRefresh && cachedWindowsHostInfo && Math.abs(nowMs - lastWindowsHostProbeAt) < WINDOWS_HOST_PROBE_TTL_MS) {
                return cachedWindowsHostInfo;
            }
            if (!windowsHostProbeInFlight) {
                windowsHostProbeInFlight = runProbe()
                    .then((res) => {
                        cachedWindowsHostInfo = res;
                        lastWindowsHostProbeAt = nowFn();
                        return res;
                    })
                    .catch(() => ({ found: false, hasRemoteDebuggingFlag: false }))
                    .finally(() => {
                        windowsHostProbeInFlight = null;
                    });
            }
            return windowsHostProbeInFlight;
        }
        return runProbe();
    }

    const inspectLauncherFn = options.inspectLauncher ?? (() => inspectCdpLauncher({ platform, env }));
    const fetchTargetsFn = options.fetchTargets ?? ((port: number) => fetchCdpTargets(port));
    const fetchVersionFn = options.fetchVersion
        ?? (options.fetchTargets ? undefined : ((port: number) => fetchCdpBrowserVersion(port)));
    const connectClientFn = options.connectClient ?? ((wsUrl: string) => CdpWebSocketClient.connect(wsUrl, {}, overlayAuthority));
    const createBridgeFn = options.createBridge ?? createOverlayActionBridge;

    let toggles: CdpOverlayToggles = {
        appComposerRingEnabled: false,
        appTopBarEnabled: false,
    };
    let state: CdpConnectionState = 'disabled';
    let diagnosticCode: CdpDiagnosticCode = 'disabled';
    let targetUrl: string | undefined;
    let targetTitle: string | undefined;
    let portFilePath: string | undefined;
    let discoveredPort: number | undefined;
    let lastInjectedAt: number | undefined;
    let errorMessage: string | undefined;
    let hostHasDebugFlag: boolean | undefined;
    let cachedLauncherStatus: CdpLauncherStatus | undefined;
    let lastLauncherCheckAt = -Infinity;
    let lastPayload: CdpOverlayPayload | null = null;
    let lastFailedAttemptAt = 0;
    let fastRecoveryActive = false;
    let fastRecoveryTimer: ReturnType<typeof setTimeout> | null = null;

    const attachedTargets = new Map<string, AttachedHubTarget>();
    const activeGrants = new Map<string, OverlayTargetGrant>();
    let bridge: OverlayActionBridgeHandle | null = null;
    let disposed = false;
    let opQueue: Promise<unknown> = Promise.resolve();

    function clearFastRecoveryTimer(): void {
        if (fastRecoveryTimer !== null) {
            clearTimeout(fastRecoveryTimer);
            fastRecoveryTimer = null;
        }
    }

    function scheduleFastRecovery(): void {
        if (disposed || !anyEnabled() || !fastRecoveryActive || attachedTargets.size > 0) {
            clearFastRecoveryTimer();
            return;
        }
        if (fastRecoveryTimer !== null) {
            return;
        }
        fastRecoveryTimer = setTimeout(() => {
            fastRecoveryTimer = null;
            if (disposed || !anyEnabled() || !fastRecoveryActive || attachedTargets.size > 0) {
                return;
            }
            void enqueue(async () => {
                if (disposed || !anyEnabled() || !fastRecoveryActive || attachedTargets.size > 0) {
                    return;
                }
                // Clear lastFailedAttemptAt so 1ms timer jitter never skips a scheduled fast recovery tick.
                lastFailedAttemptAt = 0;
                await syncToHub(false);
            });
        }, fastRecoveryBackoffMs);
        if (typeof (fastRecoveryTimer as { unref?: () => void }).unref === 'function') {
            (fastRecoveryTimer as { unref: () => void }).unref();
        }
    }

    function clearTargetListeners(entry: AttachedHubTarget): void {
        entry.mainContext = undefined;
        entry.bindingReady = false;
        try { entry.unsubClose?.(); } catch { /* ignore */ }
        try { entry.unsubEvent?.(); } catch { /* ignore */ }
    }

    function handleTargetDisconnected(entry: AttachedHubTarget): void {
        const tid = entry.targetId;
        if (attachedTargets.get(tid) !== entry) { return; }
        attachedTargets.delete(tid);
        revokeGrantForTarget(tid);
        clearTargetListeners(entry);
        refreshPrimaryTargetMetadata();
        if (!disposed && anyEnabled() && attachedTargets.size === 0) {
            // All Hub windows closed (e.g. macOS Dock without quitting Antigravity):
            // drop immediately into fast 2–3s recovery so clicking Dock reattaches quickly.
            state = 'cdp_unavailable';
            diagnosticCode = 'no_hub_target';
            errorMessage = 'All Antigravity Hub windows closed; waiting for window reopen';
            lastFailedAttemptAt = 0;
            fastRecoveryActive = true;
            scheduleFastRecovery();
        }
    }

    const platformGuide = getCdpPlatformGuide(platform);
    const LAUNCHER_CACHE_TTL_MS = 2_000;

    function getLauncherStatus(forceRefresh = false): CdpLauncherStatus | undefined {
        const nowMs = nowFn();
        if (forceRefresh || !cachedLauncherStatus || Math.abs(nowMs - lastLauncherCheckAt) >= LAUNCHER_CACHE_TTL_MS) {
            try {
                cachedLauncherStatus = inspectLauncherFn();
                lastLauncherCheckAt = nowMs;
            } catch {
                // Best-effort launcher inspection must never break status reporting.
            }
        }
        return cachedLauncherStatus;
    }

    function anyEnabled(): boolean {
        return toggles.appComposerRingEnabled || toggles.appTopBarEnabled;
    }

    function enqueue<T>(fn: () => Promise<T>): Promise<T> {
        const run = opQueue.then(fn, fn);
        opQueue = run.then(() => undefined, () => undefined);
        return run;
    }

    function refreshPrimaryTargetMetadata(): void {
        const first = attachedTargets.values().next().value as AttachedHubTarget | undefined;
        if (first) {
            targetUrl = first.targetUrl;
            targetTitle = first.targetTitle;
        } else {
            targetUrl = undefined;
            targetTitle = undefined;
        }
    }

    function mintGrantForTarget(targetId: string, origin: string, url: string): OverlayTargetGrant {
        const grant: OverlayTargetGrant = {
            targetId,
            token: generateSessionToken(),
            allowedOrigin: origin,
            allowedCommands: new Set(ALLOWED_BRIDGE_COMMANDS),
            issuedAt: nowFn(),
            targetUrl: url,
        };
        activeGrants.set(targetId, grant);
        bridge?.registerTargetGrant?.(grant);
        bridge?.setAllowedOrigin(origin);
        return grant;
    }

    function revokeGrantForTarget(targetId: string): void {
        activeGrants.delete(targetId);
        bridge?.revokeTargetGrant?.(targetId);
    }

    function revokeAllTargetGrants(): void {
        activeGrants.clear();
        bridge?.revokeAllGrants?.();
    }

    function resolveBridgeTargetId(
        providedToken: string,
        originHeader?: string,
        command?: CdpOverlayBridgeActionCommand,
    ): string | undefined {
        const trimmed = typeof providedToken === 'string' ? providedToken.trim() : '';
        if (!trimmed || activeGrants.size === 0) {
            return undefined;
        }
        const parsed = parseLoopbackOriginHeader(originHeader);
        if (!parsed.ok || !parsed.origin) {
            return undefined;
        }
        const normalizedOrigin = parsed.origin;
        for (const grant of activeGrants.values()) {
            const tokenOk = constantTimeTokenEquals(trimmed, grant.token);
            const originOk = grant.allowedOrigin === normalizedOrigin;
            const cmdOk = !command || grant.allowedCommands.has(command);
            if (tokenOk && originOk && cmdOk) {
                return grant.targetId;
            }
        }
        return undefined;
    }

    function getActiveGrants(): ReadonlyArray<{ targetId: string; allowedOrigin: string; targetUrl: string }> {
        return [...activeGrants.values()].map(g => ({
            targetId: g.targetId,
            allowedOrigin: g.allowedOrigin,
            targetUrl: g.targetUrl,
        }));
    }

    function getStatus(): CdpStatus {
        const launcherStatus = anyEnabled() ? getLauncherStatus(false) : cachedLauncherStatus;
        return {
            state,
            diagnosticCode,
            composerEnabled: toggles.appComposerRingEnabled,
            topBarEnabled: toggles.appTopBarEnabled,
            ...(targetUrl ? { targetUrl } : {}),
            ...(targetTitle ? { targetTitle } : {}),
            ...(portFilePath ? { portFilePath } : {}),
            ...(discoveredPort !== undefined ? { discoveredPort } : {}),
            ...(lastInjectedAt !== undefined ? { lastInjectedAt } : {}),
            ...(errorMessage ? { errorMessage } : {}),
            ...(hostHasDebugFlag !== undefined ? { hostHasDebugFlag } : {}),
            ...(launcherStatus ? { launcherStatus } : {}),
            platformGuide,
        };
    }

    // A page can navigate between target discovery and Runtime.evaluate.
    // Check the actual document origin in the same evaluation as the operation.
    type OverlayOperation = 'bootstrap' | 'composer' | 'topbar' | 'all'
        | { update: CdpOverlayBoundedEnvelope; paint?: string | null } | { receipt: CdpOverlayActionReceipt };
    function evaluateOnHub<T = unknown>(entry: AttachedHubTarget, operation: OverlayOperation, timeoutMs?: number): Promise<T> {
        const expression = operation === 'bootstrap' ? buildOverlayBootstrapScript()
            : typeof operation === 'string' ? buildOverlayUnmountScript(operation)
            : 'receipt' in operation ? buildOverlayActionReceiptScript(operation.receipt)
            : buildOverlayUpdateScript(operation.update, toggles, { expectedBuildId: CDP_OVERLAY_BUILD_ID, paint: operation.paint });
        const guarded = `(function(){ if (window.location.origin !== ${safeJsonForScript(entry.allowedOrigin)}) {
            return { ok: false, origin: window.location.origin };
        } return ${expression} })()`;
        pendingOverlayExpressions.set(entry.client, guarded);
        try { return entry.client.evaluate<T>(guarded, timeoutMs); }
        finally { pendingOverlayExpressions.delete(entry.client); }
    }

    function buildTargetEnvelope(entry: AttachedHubTarget, payload: CdpOverlayExtendedPayload): CdpOverlayBoundedEnvelope {
        // Only this manager can mint credentials. Never forward fields from a different window.
        const binding = entry.bindingReady && entry.mainContext ? CDP_ACTION_BINDING_NAME : undefined;
        const targetPayload = {
            ...payload,
            bridgeUrl: bridge?.url,
            bridgeToken: bridge || binding ? entry.grant.token : undefined,
            bridgeBinding: binding,
        };
        // A saved pill preference must not consume the composer's byte budget.
        if (!toggles.appTopBarEnabled) {
            delete targetPayload.cdpOverlayTopBarQuotaMode;
            delete targetPayload.cdpOverlayTopBarQuotaScope;
        }
        return serializeBoundedOverlayEnvelope(targetPayload);
    }

    async function updateTarget(entry: AttachedHubTarget, scoped: CdpOverlayExtendedPayload) {
        const { grant, confirmedPaint } = entry;
        if (activeGrants.get(entry.targetId) !== grant) { return; }
        // The private view may be non-enumerable. Resolve it on this target's
        // original payload before building either bounded business envelope.
        const value = overlayPaint(scoped);
        const { paletteView: _view, ...business } = scoped;
        const update = buildTargetEnvelope(entry, business);
        const authenticated = Boolean(update.bridgeToken);
        const unchanged = confirmedPaint?.grant === grant && confirmedPaint.authenticated === authenticated
            && confirmedPaint.value === value;
        const result = await evaluateOnHub<{ ok?: boolean; missingRuntime?: boolean; origin?: string }>(
            entry, { update, paint: unchanged ? undefined : value },
        );
        if (activeGrants.get(entry.targetId) !== grant) { return; }
        // Check the reply even on the one-shot re-bootstrap after a build change.
        if (typeof result?.origin === 'string' && result.origin && result.origin !== entry.allowedOrigin) {
            log(`[CDP Overlay] Origin changed on target ${entry.targetId} (${entry.allowedOrigin} -> ${result.origin}); revoking grant`);
            await detachTarget(entry.targetId, true);
            return;
        }
        entry.confirmedPaint = result?.ok === true ? { grant, authenticated, value } : undefined;
        return result;
    }

    function handleBindingCalled(entry: AttachedHubTarget, params?: Record<string, unknown>): void {
        const { grant, targetId, mainContext } = entry;
        if (!enableActionBridge || !entry.bindingReady || !mainContext
            || params?.name !== CDP_ACTION_BINDING_NAME || params.executionContextId !== mainContext.id
            || typeof params.payload !== 'string' || Buffer.byteLength(params.payload, 'utf8') > MAX_BRIDGE_BODY_BYTES) {
            return;
        }
        const stillActive = () => !disposed && anyEnabled() && entry.client.isOpen
            && attachedTargets.get(targetId) === entry && activeGrants.get(targetId) === grant
            && entry.grant === grant && entry.mainContext === mainContext;
        if (!stillActive()) { return; }
        let parsed: Record<string, unknown>;
        try {
            const data: unknown = JSON.parse(params.payload);
            if (!data || typeof data !== 'object' || Array.isArray(data)) { return; }
            parsed = data as Record<string, unknown>;
        } catch { return; }
        // The CDP context and the reported page origin must both match this exact Hub grant.
        if (parsed.origin !== grant.allowedOrigin || typeof parsed.token !== 'string'
            || !constantTimeTokenEquals(parsed.token, grant.token)) { return; }
        const reqId = typeof parsed.reqId === 'string' ? parsed.reqId.trim() : '';
        if (!reqId || reqId.length > 128) { return; }
        void dispatchOverlayAction(parsed, grant, options.onBridgeAction, stillActive).then(receipt => {
            if (!stillActive()) { return; }
            return evaluateOnHub(entry, { receipt: { reqId, ...receipt } }, 3_000);
        }).catch(() => { /* A disconnected or reloaded document no longer accepts receipts. */ });
    }

    async function detachTarget(targetId: string, unmountAll: boolean): Promise<void> {
        const entry = attachedTargets.get(targetId);
        attachedTargets.delete(targetId);
        // Revoke credential IMMEDIATELY before awaiting async teardown
        revokeGrantForTarget(targetId);
        if (!entry) {
            refreshPrimaryTargetMetadata();
            return;
        }
        clearTargetListeners(entry);
        if (entry.client.isOpen) {
            if (unmountAll) {
                try {
                    await evaluateOnHub(entry, 'all', 2_000);
                } catch {
                    // Best-effort cleanup; ignore errors if Hub is closing.
                }
            }
            await entry.client.close().catch(() => {});
        }
        refreshPrimaryTargetMetadata();
    }

    async function detachAllTargets(unmountAll: boolean): Promise<void> {
        revokeAllTargetGrants();
        const ids = [...attachedTargets.keys()];
        for (const id of ids) {
            await detachTarget(id, unmountAll);
        }
        refreshPrimaryTargetMetadata();
    }

    async function closeBridge(): Promise<void> {
        revokeAllTargetGrants();
        const active = bridge;
        bridge = null;
        if (active) {
            await active.close().catch(() => {});
        }
    }

    function pruneClosedTargets(): void {
        for (const [id, entry] of [...attachedTargets.entries()]) {
            if (!entry.client.isOpen) {
                attachedTargets.delete(id);
                revokeGrantForTarget(id);
                clearTargetListeners(entry);
            }
        }
        refreshPrimaryTargetMetadata();
    }

    function handleTargetEvent(entry: AttachedHubTarget, method: string, params?: Record<string, unknown>): void {
        const tid = entry.targetId;
        if (disposed || !anyEnabled() || attachedTargets.get(tid) !== entry || activeGrants.get(tid) !== entry.grant) { return; }
        if (method === 'Inspector.detached' || method === 'Target.detachedFromTarget') {
            handleTargetDisconnected(entry);
            void entry.client.close().catch(() => {});
        } else if (method === 'Page.frameNavigated') {
            const frame = params?.frame as { id?: string; parentId?: string; url?: string } | undefined;
            if (!frame || frame.parentId) { return; }
            entry.mainContext = undefined;
            entry.mainFrameId = typeof frame.id === 'string' ? frame.id.trim() : undefined;
            entry.bootstrapped = false;
            let origin = '';
            try { origin = frame.url ? new URL(frame.url).origin : ''; } catch { /* invalid navigation */ }
            if (!origin || origin !== entry.allowedOrigin) {
                handleTargetDisconnected(entry);
                void entry.client.close().catch(() => {});
            } else {
                revokeGrantForTarget(tid);
                entry.targetUrl = frame.url || entry.targetUrl;
                entry.grant = mintGrantForTarget(tid, entry.allowedOrigin, entry.targetUrl);
            }
        } else if (method === 'Runtime.executionContextCreated') {
            const ctx = params?.context as {
                id?: number;
                origin?: string;
                auxData?: { isDefault?: boolean; frameId?: string };
            } | undefined;
            if (typeof ctx?.id !== 'number' || !Number.isSafeInteger(ctx.id) || ctx.id <= 0) { return; }
            if (entry.mainFrameId && ctx.auxData?.frameId === entry.mainFrameId
                && ctx.auxData.isDefault === true && ctx.origin === entry.allowedOrigin) {
                entry.mainContext = { id: ctx.id };
            } else if (entry.mainContext?.id === ctx.id) {
                entry.mainContext = undefined;
            }
        } else if (method === 'Runtime.executionContextsCleared'
            || (method === 'Runtime.executionContextDestroyed' && params?.executionContextId === entry.mainContext?.id)) {
            entry.mainContext = undefined;
        } else if (method === 'Runtime.bindingCalled') {
            handleBindingCalled(entry, params);
        }
    }

    async function enableTargetEvents(entry: AttachedHubTarget): Promise<void> {
        const { client, targetId } = entry;
        const active = () => !disposed && anyEnabled() && client.isOpen && attachedTargets.get(targetId) === entry;
        try {
            await client.send('Page.enable');
            if (!active() || !enableActionBridge || !client.onEvent) { return; }
            const tree = await client.send<{ frameTree?: { frame?: { id?: string } } }>('Page.getFrameTree');
            const root = tree?.frameTree?.frame?.id;
            if (!active() || typeof root !== 'string' || !root.trim()) { return; }
            // A navigation event during getFrameTree is newer than the requested snapshot.
            entry.mainFrameId ??= root.trim();
            await client.send('Runtime.enable');
            if (!active()) { return; }
            await client.send('Runtime.addBinding', { name: CDP_ACTION_BINDING_NAME });
            entry.bindingReady = active();
        } catch {
            // Minimal CDP hosts retain the authenticated HTTP transport.
            entry.bindingReady = false;
        }
    }

    async function ensureConnected(forceRetry: boolean): Promise<boolean> {
        if (disposed || !anyEnabled()) { return false; }
        pruneClosedTargets();
        if (attachedTargets.size > 0 && !forceRetry) { return true; }

        const nowMs = nowFn();
        const effectiveBackoffMs = fastRecoveryActive
            ? Math.min(reconnectBackoffMs, fastRecoveryBackoffMs)
            : reconnectBackoffMs;
        if (!forceRetry && lastFailedAttemptAt > 0 && nowMs - lastFailedAttemptAt < effectiveBackoffMs) {
            return false;
        }

        let hostInfo: HostProcessInspectionResult = { found: false, hasRemoteDebuggingFlag: false };
        try {
            hostInfo = await inspectHostProcessAsync(forceRetry);
        } catch {
            hostInfo = { found: false, hasRemoteDebuggingFlag: false };
        }
        if (disposed || !anyEnabled()) { return false; }
        hostHasDebugFlag = hostInfo.found ? hostInfo.hasRemoteDebuggingFlag : undefined;

        let targetPort: number;
        let expectedBrowserWsPath: string | undefined;
        if (hostInfo.found && typeof hostInfo.explicitPort === 'number' && hostInfo.explicitPort > 0) {
            // Explicit live host `--remote-debugging-port=N` ALWAYS outranks any stale DevToolsActivePort file.
            portFilePath = undefined;
            discoveredPort = hostInfo.explicitPort;
            targetPort = hostInfo.explicitPort;
        } else if (hostInfo.found && hostInfo.hasRemoteDebuggingFlag === false) {
            // Host process confirmed running WITHOUT `--remote-debugging-port` -> ignore stale DevToolsActivePort files.
            await detachAllTargets(false);
            fastRecoveryActive = false;
            clearFastRecoveryTimer();
            lastFailedAttemptAt = nowMs;
            state = 'cdp_unavailable';
            diagnosticCode = 'host_missing_flag';
            portFilePath = resolveDevToolsActivePortPaths({
                platform,
                env,
                customUserDataDir: hostInfo.customUserDataDir,
            })[0];
            discoveredPort = undefined;
            targetUrl = undefined;
            targetTitle = undefined;
            errorMessage = undefined;
            return false;
        } else {
            const portInfo = discoverPortFn({ customUserDataDir: hostInfo.customUserDataDir });
            if (portInfo) {
                portFilePath = portInfo.filePath;
                discoveredPort = portInfo.port;
                targetPort = portInfo.port;
                expectedBrowserWsPath = portInfo.wsPath;
            } else {
                await detachAllTargets(false);
                fastRecoveryActive = false;
                clearFastRecoveryTimer();
                lastFailedAttemptAt = nowMs;
                state = 'cdp_unavailable';
                diagnosticCode = 'missing_port_file';
                portFilePath = resolveDevToolsActivePortPaths({
                    platform,
                    env,
                    customUserDataDir: hostInfo.customUserDataDir,
                })[0];
                discoveredPort = undefined;
                targetUrl = undefined;
                targetTitle = undefined;
                errorMessage = undefined;
                return false;
            }
        }

        // Verify positive browser-session ownership via /json/version when available.
        // Fail closed when expectedBrowserWsPath (from DevToolsActivePort) is set and /json/version
        // returns null or throws, so browser-session verification is never silently bypassed.
        if (fetchVersionFn) {
            let versionInfo: CdpBrowserVersionInfo | null = null;
            let versionErr: unknown = null;
            try {
                versionInfo = await fetchVersionFn(targetPort);
            } catch (err) {
                versionErr = err;
            }
            if (disposed || !anyEnabled()) { return false; }
            if (versionErr !== null || !isAuthorizedCdpBrowserSession(versionInfo, expectedBrowserWsPath, targetPort)) {
                await detachAllTargets(false);
                fastRecoveryActive = false;
                clearFastRecoveryTimer();
                lastFailedAttemptAt = nowMs;
                state = 'cdp_unavailable';
                diagnosticCode = 'no_hub_target';
                targetUrl = undefined;
                targetTitle = undefined;
                errorMessage = 'CDP browser session verification failed (missing or mismatched browser/wsPath)';
                return false;
            }
        }

        let targets: CdpTargetInfo[];
        try {
            targets = await fetchTargetsFn(targetPort);
        } catch (err) {
            if (disposed || !anyEnabled()) { return false; }
            await detachAllTargets(false);
            fastRecoveryActive = false;
            clearFastRecoveryTimer();
            lastFailedAttemptAt = nowMs;
            state = 'cdp_unavailable';
            diagnosticCode = 'port_unreachable';
            targetUrl = undefined;
            targetTitle = undefined;
            errorMessage = err instanceof Error ? err.message : String(err);
            return false;
        }

        if (disposed || !anyEnabled()) { return false; }

        const ownSidecarPorts = parseSidecarWebPort(env);
        const excludedPorts = [
            ...(options.excludeTargetPorts ?? []),
            ...dynamicExcludedPorts,
            ...ownSidecarPorts,
            ...(bridge ? [bridge.port] : []),
        ];
        const hubTargets = selectAntigravityHubTargets(targets.filter(target =>
            isCdpWebSocketAtPort(target.webSocketDebuggerUrl, targetPort)), { excludePorts: excludedPorts, env });
        if (hubTargets.length === 0) {
            await detachAllTargets(false);
            lastFailedAttemptAt = nowMs;
            state = 'cdp_unavailable';
            diagnosticCode = 'no_hub_target';
            targetUrl = undefined;
            targetTitle = undefined;
            errorMessage = 'No positively identified Antigravity Hub target page found on CDP port';
            // Genuine reachable CDP port with zero Hub windows (e.g. macOS Dock closed-window state):
            // activate fast 2–3s self-healing recovery polling.
            fastRecoveryActive = true;
            scheduleFastRecovery();
            return false;
        }

        // Reconcile existing attached targets against live target list: revoke & detach disappeared or cross-origin navigated windows
        const liveById = new Map<string, { target: CdpTargetInfo; origin: string }>();
        for (const t of hubTargets) {
            if (!t.url || !t.webSocketDebuggerUrl) { continue; }
            try {
                const origin = new URL(t.url).origin;
                const tid = (t.id && t.id.trim()) || t.webSocketDebuggerUrl;
                liveById.set(tid, { target: t, origin });
            } catch { /* ignore malformed URL */ }
        }
        for (const [existingId, entry] of [...attachedTargets.entries()]) {
            const live = liveById.get(existingId);
            if (!live || live.origin !== entry.allowedOrigin || live.target.webSocketDebuggerUrl !== entry.wsUrl) {
                await detachTarget(existingId, false);
            }
        }

        // Connect any newly discovered Hub windows first (so bridge is never started if WS connect fails),
        // then start the loopback action bridge and register per-target Origin-bound credentials.
        let lastConnectErr: unknown;
        for (const [tid, { target: hubTarget, origin: targetOrigin }] of liveById.entries()) {
            const existing = attachedTargets.get(tid);
            if (existing && existing.client.isOpen) {
                existing.targetUrl = hubTarget.url!;
                existing.targetTitle = hubTarget.title;
                continue;
            }
            try {
                const connected = await connectClientFn(hubTarget.webSocketDebuggerUrl!);
                if (disposed || !anyEnabled()) {
                    await connected.close().catch(() => {});
                    return false;
                }
                const grant = mintGrantForTarget(tid, targetOrigin, hubTarget.url!);
                const entry: AttachedHubTarget = {
                    targetId: tid,
                    wsUrl: hubTarget.webSocketDebuggerUrl!,
                    targetUrl: hubTarget.url!,
                    targetTitle: hubTarget.title,
                    allowedOrigin: targetOrigin,
                    client: connected,
                    bootstrapped: false,
                    bindingReady: false,
                    grant,
                };
                attachedTargets.set(tid, entry);
                entry.unsubClose = connected.onClose?.(() => handleTargetDisconnected(entry));
                if (!connected.isOpen || attachedTargets.get(tid) !== entry) {
                    await detachTarget(tid, false);
                    continue;
                }
                entry.unsubEvent = connected.onEvent?.((method, params) => handleTargetEvent(entry, method, params));
                await enableTargetEvents(entry);
                if (disposed || !anyEnabled()) {
                    await detachAllTargets(false);
                    return false;
                }
                if (!connected.isOpen) {
                    await detachTarget(tid, false);
                }
            } catch (err) {
                lastConnectErr = err;
                await detachTarget(tid, false);
            }
        }

        refreshPrimaryTargetMetadata();
        if (attachedTargets.size === 0) {
            await detachAllTargets(false);
            if (disposed || !anyEnabled()) { return false; }
            fastRecoveryActive = false;
            clearFastRecoveryTimer();
            lastFailedAttemptAt = nowMs;
            state = 'error';
            diagnosticCode = 'ws_error';
            errorMessage = lastConnectErr instanceof Error ? lastConnectErr.message : String(lastConnectErr ?? 'WebSocket connection failed');
            log(`[CDP Overlay] Connection error: ${errorMessage}`);
            return false;
        }

        // Ensure loopback action bridge is ready and bind all active target grants.
        // If bridge startup fails, immediately detach & close all open WebSockets (zero socket leak!).
        if (enableActionBridge && !bridge) {
            const primaryOrigin = attachedTargets.values().next().value?.allowedOrigin;
            try {
                const createdBridge = await createBridgeFn({
                    onAction: options.onBridgeAction,
                    allowedOrigin: primaryOrigin,
                });
                if (disposed || !anyEnabled()) {
                    await createdBridge.close().catch(() => {});
                    await detachAllTargets(false);
                    return false;
                }
                bridge = createdBridge;
                for (const entry of attachedTargets.values()) {
                    bridge.registerTargetGrant?.(entry.grant);
                }
            } catch (err) {
                await detachAllTargets(false);
                if (disposed || !anyEnabled()) { return false; }
                fastRecoveryActive = false;
                clearFastRecoveryTimer();
                lastFailedAttemptAt = nowMs;
                state = 'error';
                diagnosticCode = 'ws_error';
                errorMessage = err instanceof Error ? err.message : String(err);
                log(`[CDP Overlay] Bridge startup error: ${errorMessage}`);
                return false;
            }
        }

        fastRecoveryActive = false;
        clearFastRecoveryTimer();
        errorMessage = undefined;
        state = 'connected';
        diagnosticCode = 'connected';
        return true;
    }

    async function syncToHub(forceRetry: boolean, allowStaleSocketRetry = forceRetry): Promise<CdpStatus> {
        if (disposed || !anyEnabled()) {
            return getStatus();
        }
        const ok = await ensureConnected(forceRetry);
        if (!ok || attachedTargets.size === 0 || disposed || !anyEnabled()) {
            return getStatus();
        }

        let anySuccess = false;
        let lastEvalError: string | undefined;

        for (const [tid, entry] of [...attachedTargets.entries()]) {
            if (disposed || !anyEnabled()) { break; }
            if (!entry.client.isOpen) {
                await detachTarget(tid, false);
                continue;
            }
            try {
                if (!entry.bootstrapped || (forceRetry && !lastPayload)) {
                    entry.confirmedPaint = undefined;
                    await evaluateOnHub(entry, 'bootstrap');
                    entry.bootstrapped = true;
                }
                if (lastPayload) {
                    const scopedPayload = options.payloadForTarget?.(tid, lastPayload) ?? lastPayload;
                    const res = await updateTarget(entry, scopedPayload);

                    if (activeGrants.get(tid) !== entry.grant) { continue; }

                    // If Hub reloaded or bundle buildId drifted between ticks, rotate per-target credential and re-bootstrap once.
                    if (res && res.missingRuntime) {
                        revokeGrantForTarget(tid);
                        entry.grant = mintGrantForTarget(tid, entry.allowedOrigin, entry.targetUrl);
                        await evaluateOnHub(entry, 'bootstrap');
                        await updateTarget(entry, scopedPayload);
                        if (activeGrants.get(tid) !== entry.grant) { continue; }
                    }
                }
                anySuccess = true;
            } catch (err) {
                const msg = err instanceof Error ? err.message : String(err);
                lastEvalError = msg;
                await detachTarget(tid, false);
                log(`[CDP Overlay] Evaluation error on target ${tid}: ${msg}`);
            }
        }

        refreshPrimaryTargetMetadata();
        // On explicit Recheck CDP, if every previously open socket failed eval (e.g. half-open stale WS),
        // retry discovery & connect once immediately so manual Recheck recovers in a single click.
        if (!anySuccess && lastEvalError && allowStaleSocketRetry && attachedTargets.size === 0 && !disposed && anyEnabled()) {
            lastFailedAttemptAt = 0;
            return syncToHub(true, false);
        }

        if (anySuccess) {
            lastInjectedAt = nowFn();
            fastRecoveryActive = false;
            clearFastRecoveryTimer();
            state = 'connected';
            diagnosticCode = 'connected';
            errorMessage = undefined;
        } else if (lastEvalError) {
            fastRecoveryActive = false;
            clearFastRecoveryTimer();
            errorMessage = lastEvalError;
            state = 'error';
            diagnosticCode = 'eval_error';
            lastFailedAttemptAt = nowFn();
        } else if (attachedTargets.size === 0) {
            state = 'cdp_unavailable';
            diagnosticCode = 'no_hub_target';
            lastFailedAttemptAt = nowFn();
            fastRecoveryActive = true;
            scheduleFastRecovery();
        }
        return getStatus();
    }

    function setToggles(nextToggles: CdpOverlayToggles): Promise<CdpStatus> {
        // Revoke synchronously, before an already-queued binding/HTTP action can run.
        if (nextToggles?.appComposerRingEnabled !== true && nextToggles?.appTopBarEnabled !== true) {
            revokeAllTargetGrants();
        }
        return enqueue(async () => {
            if (disposed) { return getStatus(); }
            const prev = { ...toggles };
            toggles = {
                appComposerRingEnabled: nextToggles?.appComposerRingEnabled === true,
                appTopBarEnabled: nextToggles?.appTopBarEnabled === true,
            };

            if (!anyEnabled()) {
                fastRecoveryActive = false;
                clearFastRecoveryTimer();
                await detachAllTargets(true);
                await closeBridge();
                state = 'disabled';
                diagnosticCode = 'disabled';
                targetUrl = undefined;
                targetTitle = undefined;
                portFilePath = undefined;
                discoveredPort = undefined;
                hostHasDebugFlag = undefined;
                errorMessage = undefined;
                lastFailedAttemptAt = 0;
                return getStatus();
            }

            // If one toggle was turned off while the other stayed on, unmount the disabled slot immediately on all windows.
            for (const entry of attachedTargets.values()) {
                if (!entry.client.isOpen) { continue; }
                if (prev.appComposerRingEnabled && !toggles.appComposerRingEnabled) {
                    await evaluateOnHub(entry, 'composer', 2_000).catch(() => {});
                }
                if (prev.appTopBarEnabled && !toggles.appTopBarEnabled) {
                    await evaluateOnHub(entry, 'topbar', 2_000).catch(() => {});
                }
            }

            getLauncherStatus(true);
            return syncToHub(true);
        });
    }

    function updatePayload(payload: CdpOverlayPayload): Promise<CdpStatus> {
        lastPayload = payload;
        if (disposed || !anyEnabled()) {
            return Promise.resolve(getStatus());
        }
        return enqueue(async () => {
            if (disposed || !anyEnabled()) {
                return getStatus();
            }
            return syncToHub(false);
        });
    }

    function recheck(): Promise<CdpStatus> {
        return enqueue(async () => {
            if (disposed || !anyEnabled()) {
                return getStatus();
            }
            getLauncherStatus(true);
            // Bypass all caches, backoff, and stale sockets on explicit Recheck CDP.
            cachedWindowsHostInfo = null;
            lastWindowsHostProbeAt = -Infinity;
            lastFailedAttemptAt = 0;
            clearFastRecoveryTimer();
            pruneClosedTargets();
            return syncToHub(true);
        });
    }

    function dispose(): Promise<void> {
        if (disposed) {
            return opQueue.then(() => undefined, () => undefined);
        }
        disposed = true;
        revokeAllTargetGrants();
        fastRecoveryActive = false;
        clearFastRecoveryTimer();
        toggles = { appComposerRingEnabled: false, appTopBarEnabled: false };
        return enqueue(async () => {
            await detachAllTargets(true);
            await closeBridge();
            state = 'disabled';
            diagnosticCode = 'disabled';
            targetUrl = undefined;
            targetTitle = undefined;
            portFilePath = undefined;
            discoveredPort = undefined;
            hostHasDebugFlag = undefined;
            errorMessage = undefined;
            lastFailedAttemptAt = 0;
        });
    }

    return {
        getStatus,
        setToggles,
        updatePayload,
        recheck,
        addExcludedPort,
        resolveBridgeTargetId,
        validateBridgeGrant: (token, origin, command) => Boolean(resolveBridgeTargetId(token, origin, command)),
        getActiveGrants,
        dispose,
    };
}

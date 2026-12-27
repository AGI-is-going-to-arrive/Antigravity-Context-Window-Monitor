import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { isValidDecodeSpeedSample } from './core/speed-sample';
import { defaultPaletteProfile, mutatePalette, parsePaletteProfile, type PaletteProfile } from './core/palette-profile';
import { DEFAULT_TOP_BAR_QUOTA_SETTINGS, topBarQuotaSettings, type TopBarQuotaSettings } from './core/topbar-quota-settings';
import {
    applySettings,
    buildOverlay,
    canonical,
    commitGeneration,
    digest,
    encodeShardId,
    installationKey,
    loadGeneration,
    loadGenerationAsync,
    loadLegacyMergeBaseGeneration,
    mergeLegacyDelta,
    mergePendingSettings,
    object,
    packOverlay,
    parseLegacyBytes,
    prepareShardLocks,
    privateDirectory,
    publish,
    readInstallationKey,
    readOptional,
    repairGeneration,
    retireGenerations,
    sameShardMap,
    settingTouches,
    storageError,
    syncDirectory,
    unpackOverlay,
    yieldIo,
    type Fence,
    type Generation,
    type JsonMap,
    type Overlay,
    type Projection,
    type VerifiedHistoryContext,
} from './core/sharded-json-store';
import { clonePlainJson, deepFreezeVerified } from './core/v2-schemas';
import {
    clearLiveAccountEmailsForTesting,
    computeAccountHmacId,
    formatAccountDisplayLabel,
    getLiveAccountEmails,
    mergeCacheWriteSplit,
    mergeConversationCallsLossless,
    projectActivityState,
    projectWorkspaceState,
    registerLiveAccountEmail,
    registerLiveAccountEmailsFromValue,
    restoreWorkspaceState,
    transformDailyLedgerAccounts,
    verifyLegacyActivityState,
    type CanonicalTelemetryTotals,
} from './core/v2-state-projection';
import { buildSummaryFromConversations } from './gm/summary';
import { canonicalRequestHistory, EMPTY_HISTORY, type RequestHistory } from './core/request-history';
import {
    addCacheWriteSplit,
    addCacheWriteTotals,
    cacheWriteSplit,
    cacheWriteTotals,
    slimConversationForPersistence,
    slimSummaryForPersistence,
    type CacheWriteSplit,
    type GMConversationData,
    type GMSummary,
} from './gm/types';
import {
    canonicalWorkspaceRoots,
    mutableWorkspaceBucket,
    preserveWorkspaceHistories,
    workspaceKeyForRoots,
    workspaceMap,
    type BoundWorkspaceBucket,
    type WindowWorkspaceStamp,
    type WorkspaceBinding,
} from './monitor-store';
import type { NormalizeWorkspaceUriOptions } from './conversation-selector';
import { QuotaRunwayTracker, rollingPoolName } from './quota-runway';
import { sanitizeLinuxXdgDir } from './core/cdp-launcher-core';
import {
    addWorkspaceStats,
    addCallToWorkspaceBreakdown,
    collapseLegacyExecRecordedCalls,
    extractStepAnchorFromCallId,
    isLegacyExecOnlyDedupId,
    legacyRecordedCallMatchesIncoming,
    normalizeWorkspaceKey,
    normalizeUsageSurface,
    parseExecDedupIdentity,
    pruneCollapsedLegacyRecordedCallIds,
    UNATTRIBUTED_WORKSPACE_KEY,
    type LegacyMatchableCall,
    type WorkspaceUsageStats,
} from './daily-ledger';
import { mergeLateCallsIntoCycle, type DailyCycleEntry, type DailyMergedLateCall } from './daily-store';
import {
    SUPPORTED_DISPLAY_CURRENCIES,
    bindCustomFxRate,
    isCurrencyCode,
    isValidCustomFxRate,
    normalizeCurrencyCode,
    switchDisplayCurrency,
    type DisplayCurrencyCode,
} from './core/currency';
import {
    normalizeQuotaValueDisplaySettings,
    normalizeSubscriptionPlanId,
    validateShowQuotaValue,
    validateStatusBarShowQuotaValue,
    validateSubscriptionMonthlyFee,
    type SubscriptionPlanPresetId,
} from './core/pricing-validation';
import {
    mergeQuotaCapState3Way,
    normalizePersistedState as normalizeQuotaCapPersistedState,
    type QuotaCapPersistedState,
} from './core/quota-cap-estimator';
import { expandKnownQuotaPoolModelIds, getQuotaPoolKey } from './models';
import { isNewerVersion, parseSemver } from './core/release-security';

export {
    SUPPORTED_DISPLAY_CURRENCIES,
    clearLiveAccountEmailsForTesting,
    computeAccountHmacId,
    formatAccountDisplayLabel,
    mergeQuotaCapState3Way,
    normalizeQuotaCapPersistedState,
    registerLiveAccountEmail,
    validateShowQuotaValue,
    validateStatusBarShowQuotaValue,
};
export type { DisplayCurrencyCode, QuotaCapPersistedState, SubscriptionPlanPresetId };

export interface StateBucket {
    get<T>(key: string, defaultValue: T): T;
    update(key: string, value: unknown): PromiseLike<void>;
}

export type OrchestratorPricingMode = 'mapped' | 'strict';
export type LanguagePreference = 'auto' | 'en' | 'zh' | 'both';
export type ContextPctBasis = 'compaction' | 'native';
export type SpeedMetricMode = 'decode' | 'e2e';
export type QuotaWindowMode = '5h' | '7d' | 'tightest';
export type QuotaDirectionMode = 'remaining' | 'used';

export const PANEL_APPEARANCE_ENUMS = {
    themeMode: ['auto', 'light', 'dark', 'paper', 'ink'],
    autoThemePair: ['light-dark', 'paper-ink'],
    copyRegister: ['plain', 'technical'],
} as const;

export interface PanelAppearanceSettings {
    themeMode: typeof PANEL_APPEARANCE_ENUMS.themeMode[number];
    autoThemePair: typeof PANEL_APPEARANCE_ENUMS.autoThemePair[number];
    a11yPatternOverlay: boolean;
    copyRegister: typeof PANEL_APPEARANCE_ENUMS.copyRegister[number];
}

export const PANEL_APPEARANCE_KEYS = ['themeMode', 'autoThemePair', 'a11yPatternOverlay', 'copyRegister'] as const;

export function isPanelAppearanceKey(key: string): key is keyof PanelAppearanceSettings {
    return PANEL_APPEARANCE_KEYS.some(k => k === key);
}

export function isPanelAppearanceValue<K extends keyof PanelAppearanceSettings>(
    key: K, value: unknown,
): value is PanelAppearanceSettings[K] {
    if (key === 'a11yPatternOverlay') { return typeof value === 'boolean'; }
    return PANEL_APPEARANCE_ENUMS[key as keyof typeof PANEL_APPEARANCE_ENUMS].some(v => v === value);
}

/** Shared by both hosts. Persist the mode, never the current OS polarity or forced colors. */
export function panelAppearanceSettings(raw: unknown, fallback: PanelAppearanceSettings = DEFAULT_APP_SETTINGS): PanelAppearanceSettings {
    const src = isPlainObject(raw) ? raw : {};
    function pick<K extends keyof PanelAppearanceSettings>(key: K): PanelAppearanceSettings[K] {
        const value = src[key];
        return isPanelAppearanceValue(key, value) ? value : fallback[key];
    }
    return {
        themeMode: pick('themeMode'), autoThemePair: pick('autoThemePair'),
        a11yPatternOverlay: pick('a11yPatternOverlay'), copyRegister: pick('copyRegister'),
    };
}

export interface LastUpdateCheckRecord {
    checkedAt: number;
    latestVersion?: string | null;
    /** @deprecated Legacy host-relative field retained only for reading old state without latestVersion. Use isUpdateAvailableForVersion(). */
    hasUpdate?: boolean;
    etag?: string | null;
    releaseUrl?: string | null;
    releaseNotesSummary?: string | null;
    assetName?: string | null;
    assetUrl?: string | null;
    checksumsUrl?: string | null;
    error?: string | null;
}

export function isUpdateAvailableForVersion(
    lastUpdateCheck: LastUpdateCheckRecord | null | undefined,
    currentVersion: string,
): boolean {
    if (!lastUpdateCheck) { return false; }
    if (typeof lastUpdateCheck.latestVersion === 'string' && lastUpdateCheck.latestVersion.trim()) {
        if (parseSemver(lastUpdateCheck.latestVersion) && parseSemver(currentVersion)) {
            return isNewerVersion(lastUpdateCheck.latestVersion, currentVersion);
        }
    }
    return typeof lastUpdateCheck.hasUpdate === 'boolean' ? lastUpdateCheck.hasUpdate : false;
}

export interface AppSettings extends PanelAppearanceSettings, Partial<TopBarQuotaSettings> {
    // Existing shared settings (v1.17.5 and earlier)
    pollingInterval: number;
    quotaNotificationThreshold: number;
    showContext: boolean;
    showQuota: boolean;
    showResetCountdown: boolean;
    showAiCredits: boolean;
    showSpeed: boolean;
    showCacheHit: boolean;
    showSessionCost: boolean;
    tooltipDensity: 'auto' | 'compact' | 'full';
    showModelInternalId: boolean;
    maxRecentSteps: number;
    maxArchives: number;
    lockToMainAgent: boolean;

    // v1.17.6 settings (strictly backward-compatible defaults)
    appComposerRingEnabled: boolean;
    appTopBarEnabled: boolean;
    orchestratorPricingMode: OrchestratorPricingMode;
    displayCurrency: DisplayCurrencyCode;
    customFxRate: number | null;
    subscriptionMonthlyFee: number | null;
    subscriptionCurrency: DisplayCurrencyCode;
    calendarRetentionDays: number;
    autoCheckUpdates: boolean;
    showNativeHudBar: boolean;
    lastUpdateCheck: LastUpdateCheckRecord | null;
    activityMaxRecentSteps: number;
    activityMaxArchives: number;

    // v1.18.0 consolidated shared preferences (D3 / D5 / D9)
    languagePreference: LanguagePreference;
    customFxCurrency: DisplayCurrencyCode | null;
    subscriptionPlan: SubscriptionPlanPresetId;
    contextPctBasis: ContextPctBasis;
    speedMetricMode: SpeedMetricMode;
    quotaWindowMode: QuotaWindowMode;
    quotaDirectionMode: QuotaDirectionMode;
    appShowNativeHudBar: boolean;
    ideShowNativeHudBar: boolean;
    nativeHudAutoHideOnOverview: boolean;
    appOnboardingDismissed?: boolean;
    legacyLockMigrated: boolean;

    // v1.18.4 compact quota-cap value display preferences
    showQuotaValue?: boolean;
    statusBarShowQuotaValue?: boolean;
    statusbarShowQuotaValue?: boolean;

    // v1.18.5 panel hover tooltip preference (Issue #91)
    showPanelHoverTooltips: boolean;
}

export const DEFAULT_APP_SETTINGS: Readonly<AppSettings> = Object.freeze({
    themeMode: 'light',
    autoThemePair: 'light-dark',
    a11yPatternOverlay: false,
    copyRegister: 'plain',
    pollingInterval: 5,
    quotaNotificationThreshold: 20,
    showContext: true,
    showQuota: true,
    showResetCountdown: true,
    showAiCredits: true,
    showSpeed: false,
    showCacheHit: false,
    showSessionCost: false,
    tooltipDensity: 'auto',
    showModelInternalId: false,
    maxRecentSteps: 100,
    maxArchives: 20,
    lockToMainAgent: false,

    appComposerRingEnabled: false,
    appTopBarEnabled: false,
    ...DEFAULT_TOP_BAR_QUOTA_SETTINGS,
    orchestratorPricingMode: 'mapped',
    displayCurrency: 'USD',
    customFxRate: null,
    subscriptionMonthlyFee: null,
    subscriptionCurrency: 'USD',
    calendarRetentionDays: 400,
    autoCheckUpdates: true,
    showNativeHudBar: true,
    lastUpdateCheck: null,
    activityMaxRecentSteps: 100,
    activityMaxArchives: 20,

    languagePreference: 'auto',
    customFxCurrency: null,
    subscriptionPlan: 'none',
    contextPctBasis: 'compaction',
    speedMetricMode: 'decode',
    quotaWindowMode: '5h',
    quotaDirectionMode: 'remaining',
    appShowNativeHudBar: true,
    ideShowNativeHudBar: false,
    nativeHudAutoHideOnOverview: true,
    appOnboardingDismissed: false,
    legacyLockMigrated: false,

    showQuotaValue: false,
    statusBarShowQuotaValue: false,
    statusbarShowQuotaValue: false,

    showPanelHoverTooltips: true,
});

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
    const n = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    if (!Number.isFinite(n)) { return fallback; }
    return Math.min(Math.max(Math.round(n), min), max);
}

function normalizeDisplayCurrency(value: unknown, fallback: DisplayCurrencyCode = 'USD'): DisplayCurrencyCode {
    return normalizeCurrencyCode(value, fallback);
}

function normalizeLanguagePreference(value: unknown, fallback: LanguagePreference = 'auto'): LanguagePreference {
    if (value === 'auto' || value === 'en' || value === 'zh' || value === 'both') {
        return value;
    }
    return fallback;
}

function normalizeContextPctBasis(value: unknown): ContextPctBasis {
    return value === 'native' ? 'native' : 'compaction';
}

function normalizeSpeedMetricMode(value: unknown): SpeedMetricMode {
    return value === 'e2e' ? 'e2e' : 'decode';
}

function normalizeQuotaWindowMode(value: unknown): QuotaWindowMode {
    if (value === '7d' || value === 'tightest' || value === '5h') {
        return value;
    }
    return '5h';
}

function normalizeQuotaDirectionMode(value: unknown): QuotaDirectionMode {
    return value === 'used' ? 'used' : 'remaining';
}

function normalizeLastUpdateCheck(value: unknown): LastUpdateCheckRecord | null {
    if (!isPlainObject(value)) { return null; }
    const checkedAt = typeof value.checkedAt === 'number' && Number.isFinite(value.checkedAt) && value.checkedAt > 0
        ? Math.floor(value.checkedAt)
        : 0;
    if (checkedAt <= 0) { return null; }
    const optStr = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
    const strFields = Object.fromEntries(
        (['latestVersion', 'etag', 'releaseUrl', 'releaseNotesSummary', 'assetName', 'assetUrl', 'checksumsUrl', 'error'] as const)
            .map(k => [k, optStr(value[k])]),
    );
    return {
        checkedAt,
        ...strFields,
        ...(!strFields.latestVersion && typeof value.hasUpdate === 'boolean' ? { hasUpdate: value.hasUpdate } : {}),
    };
}

const APP_SETTINGS_BOOL_KEYS = [
    'showContext', 'showQuota', 'showResetCountdown', 'showAiCredits', 'showSpeed',
    'showCacheHit', 'showSessionCost', 'showModelInternalId', 'lockToMainAgent',
    'appComposerRingEnabled', 'appTopBarEnabled', 'autoCheckUpdates', 'showNativeHudBar',
    'ideShowNativeHudBar', 'nativeHudAutoHideOnOverview', 'showPanelHoverTooltips', 'appOnboardingDismissed', 'legacyLockMigrated',
] as const;

/**
 * Normalize raw persisted `appSettings` into a complete, schema-safe `AppSettings` object.
 * Preserves full backward compatibility with v1.17.5/v1.17.6 payloads while enforcing v1.18
 * 10-currency FX binding, explicit `languagePreference` preservation (including `'both'`),
 * split App/IDE HUD flags, and consolidated subscription settings.
 */
export function normalizeAppSettings(raw: unknown): AppSettings {
    const src = isPlainObject(raw) ? raw : {};
    const tooltipDensity = src.tooltipDensity === 'compact' || src.tooltipDensity === 'full' || src.tooltipDensity === 'auto'
        ? src.tooltipDensity
        : DEFAULT_APP_SETTINGS.tooltipDensity;
    const orchestratorPricingMode: OrchestratorPricingMode = src.orchestratorPricingMode === 'strict'
        ? 'strict'
        : 'mapped';

    const resolvedMaxRecentSteps = src.activityMaxRecentSteps !== undefined
        ? clampInt(src.activityMaxRecentSteps, DEFAULT_APP_SETTINGS.activityMaxRecentSteps, 10, 500)
        : clampInt(src.maxRecentSteps, DEFAULT_APP_SETTINGS.maxRecentSteps, 10, 500);
    const resolvedMaxArchives = src.activityMaxArchives !== undefined
        ? clampInt(src.activityMaxArchives, DEFAULT_APP_SETTINGS.activityMaxArchives, 1, 100)
        : clampInt(src.maxArchives, DEFAULT_APP_SETTINGS.maxArchives, 1, 100);

    const displayCurrency = normalizeDisplayCurrency(src.displayCurrency, DEFAULT_APP_SETTINGS.displayCurrency);
    const rawFxNum = typeof src.customFxRate === 'number'
        ? src.customFxRate
        : (typeof src.customFxRate === 'string' && src.customFxRate.trim() !== '' ? Number(src.customFxRate) : NaN);
    let customFxRate: number | null = null;
    let customFxCurrency: DisplayCurrencyCode | null = null;
    if (displayCurrency !== 'USD' && isValidCustomFxRate(rawFxNum)) {
        if (typeof src.customFxCurrency === 'string' && isCurrencyCode(src.customFxCurrency)) {
            const boundCode = normalizeCurrencyCode(src.customFxCurrency);
            if (boundCode === displayCurrency) {
                customFxRate = rawFxNum;
                customFxCurrency = boundCode;
            }
        } else if (src.customFxCurrency === undefined || src.customFxCurrency === null) {
            // Legacy payload or caller writing customFxRate without customFxCurrency binds to its paired displayCurrency
            customFxRate = rawFxNum;
            customFxCurrency = displayCurrency;
        }
    }

    const feeValidation = validateSubscriptionMonthlyFee(src.subscriptionMonthlyFee);
    let subscriptionMonthlyFee = feeValidation.ok ? feeValidation.value : null;
    const subscriptionCurrency = normalizeDisplayCurrency(src.subscriptionCurrency, DEFAULT_APP_SETTINGS.subscriptionCurrency);
    const explicitPlanNone = typeof src.subscriptionPlan === 'string' && src.subscriptionPlan.trim() === 'none';
    let subscriptionPlan: SubscriptionPlanPresetId;
    if (explicitPlanNone && subscriptionMonthlyFee === null) {
        subscriptionPlan = 'none';
    } else if (explicitPlanNone && subscriptionMonthlyFee !== null) {
        // Legacy callers updating subscriptionMonthlyFee without subscriptionPlan keep the fee & infer preset/custom
        subscriptionPlan = normalizeSubscriptionPlanId(undefined, subscriptionMonthlyFee);
    } else if (typeof src.subscriptionPlan === 'string' && src.subscriptionPlan.trim()) {
        subscriptionPlan = normalizeSubscriptionPlanId(src.subscriptionPlan, subscriptionMonthlyFee);
    } else {
        subscriptionPlan = normalizeSubscriptionPlanId(undefined, subscriptionMonthlyFee);
    }

    const boolOverrides = Object.fromEntries(
        APP_SETTINGS_BOOL_KEYS.filter(k => typeof src[k] === 'boolean').map(k => [k, src[k] as boolean]),
    );
    const appShowNativeHudBar = typeof src.appShowNativeHudBar === 'boolean'
        ? src.appShowNativeHudBar
        : (typeof src.showNativeHudBar === 'boolean' ? src.showNativeHudBar : DEFAULT_APP_SETTINGS.appShowNativeHudBar);
    const quotaValuePrefs = normalizeQuotaValueDisplaySettings(
        { showQuotaValue: src.showQuotaValue, statusBarShowQuotaValue: src.statusBarShowQuotaValue, statusbarShowQuotaValue: src.statusbarShowQuotaValue },
        { showQuotaValue: Boolean(DEFAULT_APP_SETTINGS.showQuotaValue), statusBarShowQuotaValue: Boolean(DEFAULT_APP_SETTINGS.statusBarShowQuotaValue) },
    );
    return {
        ...DEFAULT_APP_SETTINGS,
        ...boolOverrides,
        ...panelAppearanceSettings(src),
        ...topBarQuotaSettings(src),
        pollingInterval: clampInt(src.pollingInterval, DEFAULT_APP_SETTINGS.pollingInterval, 1, 60),
        quotaNotificationThreshold: clampInt(src.quotaNotificationThreshold, DEFAULT_APP_SETTINGS.quotaNotificationThreshold, 0, 99),
        tooltipDensity,
        maxRecentSteps: resolvedMaxRecentSteps,
        maxArchives: resolvedMaxArchives,
        orchestratorPricingMode,
        displayCurrency,
        customFxRate,
        subscriptionMonthlyFee,
        subscriptionCurrency,
        calendarRetentionDays: clampInt(src.calendarRetentionDays, DEFAULT_APP_SETTINGS.calendarRetentionDays, 30, 3650),
        lastUpdateCheck: normalizeLastUpdateCheck(src.lastUpdateCheck),
        activityMaxRecentSteps: resolvedMaxRecentSteps,
        activityMaxArchives: resolvedMaxArchives,
        languagePreference: normalizeLanguagePreference(src.languagePreference, DEFAULT_APP_SETTINGS.languagePreference),
        customFxCurrency,
        subscriptionPlan,
        contextPctBasis: normalizeContextPctBasis(src.contextPctBasis),
        speedMetricMode: normalizeSpeedMetricMode(src.speedMetricMode),
        quotaWindowMode: normalizeQuotaWindowMode(src.quotaWindowMode),
        quotaDirectionMode: normalizeQuotaDirectionMode(src.quotaDirectionMode),
        appShowNativeHudBar,
        showQuotaValue: quotaValuePrefs.showQuotaValue,
        statusBarShowQuotaValue: quotaValuePrefs.statusBarShowQuotaValue,
        statusbarShowQuotaValue: quotaValuePrefs.statusbarShowQuotaValue,
    };
}

export interface DurableGlobalState extends Record<string, unknown> {
    appSettings?: Record<string, unknown>;
    quotaCapState?: QuotaCapPersistedState;
}

interface DurableStateFile {
    version: 1;
    global: DurableGlobalState;
    workspaces: Record<string, Record<string, unknown>>;
}

type PaletteResult = { profile?: PaletteProfile; error?: 'invalid' | 'conflict' | 'storage' };
interface PaletteCommit {
    base: PaletteProfile;
    candidate: PaletteProfile;
    committed?: boolean;
    conflict?: boolean;
    checksum?: string;
}

interface FxCommit {
    expectedCurrency: DisplayCurrencyCode;
    rate: number | null;
    committed?: boolean;
    conflict?: boolean;
}

function storedPalette(global: DurableGlobalState): PaletteProfile | undefined {
    const raw = global.appSettings?.paletteProfile;
    return raw === undefined ? defaultPaletteProfile() : parsePaletteProfile(raw);
}

function publicSettings(value: unknown): unknown {
    if (!object(value) || !hasOwn(value, 'paletteProfile')) { return value; }
    const settings = { ...value };
    delete settings.paletteProfile;
    return settings;
}

const DEEP_MERGE_OBJECT_KEYS = new Set<string>([
    'appSettings',
    'dailyLedger',
    'dailyLedgerState',
    'accountSnapshots',
    'accountBillingDays',
    'customPricing',
    'customModelPricing',
    'dailyStoreState',
    'modelDNAState',
    'quotaActiveTracking',
    'quotaRunwayState',
    'quotaCapState',
]);

export const MEMENTO_FALLBACK_ALLOWLIST: ReadonlySet<string> = new Set(['languagePreference', 'displayLanguage', 'schemaMigratedV2', 'lastKnownVersion']);
export const MEMENTO_MAX_VALUE_BYTES = 4096;
const globalTelemetry = ['dailyStoreState', 'gmTrackerState', 'gmDetailedSummary', 'activityTrackerState', 'dailyLedgerState', 'quotaCapState', 'quotaRunwayState'];
const versionedAccountingKeys = new Set(['dailyLedger', 'dailyLedgerState', 'dailyStoreState']);
function supportedAccounting(key: string, value: unknown): boolean {
    return !versionedAccountingKeys.has(key) || value == null || (object(value) && value.version === 1);
}
function mirrorable(key: string, value: unknown): boolean {
    return MEMENTO_FALLBACK_ALLOWLIST.has(key) && ['string', 'boolean', 'number'].includes(typeof value)
        && Buffer.byteLength(JSON.stringify(value)) <= MEMENTO_MAX_VALUE_BYTES;
}
function frozenCopy<T>(value: T): T {
    return deepFreezeVerified(clonePlainJson(value));
}

function validWrite(value: unknown, depth = 0): void {
    if (depth > 100) { throw storageError('EINVALIDSTATE'); }
    if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'string') { return; }
    if (typeof value === 'number' && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value))) { return; }
    if (Array.isArray(value)) {
        for (const entry of value) { if (entry === undefined) { throw storageError('EINVALIDSTATE'); } validWrite(entry, depth + 1); }
        return;
    }
    if (object(value) && [null, Object.prototype].includes(Object.getPrototypeOf(value))) {
        for (const entry of Object.values(value)) { validWrite(entry, depth + 1); }
        return;
    }
    throw storageError('EINVALIDSTATE');
}

function rawEnvelope(value: unknown): DurableStateFile {
    if (!object(value) || value.version !== 1 || !object(value.global) || !object(value.workspaces)
        || Object.keys(value).some(key => !['version', 'global', 'workspaces'].includes(key))
        || Object.values(value.workspaces).some(bucket => !object(bucket))) { throw storageError('EINVALIDSTATE'); }
    return value as unknown as DurableStateFile;
}

function readLegacyEnvelope(bytes: Buffer): DurableStateFile {
    const parsed = parseLegacyBytes(bytes);
    return rawEnvelope(object(parsed) ? {global: {}, workspaces: {}, ...parsed} : parsed);
}
const LOCK_ACQUIRE_TIMEOUT_MS = 2_500;
const LOCK_BACKOFF_MS = [15, 35, 80, 180, 400];
const MAX_MERGE_DEPTH = 6;
let fenceSequence = 0;

function getDefaultStateFilePath(): string {
    if (process.platform === 'win32' && process.env.APPDATA) {
        return path.join(process.env.APPDATA, 'Antigravity Context Monitor', 'state-v1.json');
    }
    if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity Context Monitor', 'state-v1.json');
    }
    const stateHome = sanitizeLinuxXdgDir(process.env.XDG_STATE_HOME) ?? path.join(os.homedir(), '.local', 'state');
    return path.join(stateHome, 'antigravity-context-monitor', 'state-v1.json');
}

function hasOwn(target: Record<string, unknown>, key: string): boolean { return Object.hasOwn(target, key); }

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function stripUtf8Bom(raw: string): string {
    return raw.replace(/^\uFEFF/, '');
}

function deepClone<T>(value: T): T {
    if (value === undefined || value === null || typeof value !== 'object') { return value; }
    try { return JSON.parse(JSON.stringify(value)) as T; } catch { return value; }
}

function deepEqual(a: unknown, b: unknown, ignoreUndef = false): boolean {
    if (Object.is(a, b)) { return true; }
    if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') { return false; }
    if (Array.isArray(a) || Array.isArray(b)) {
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i], ignoreUndef));
    }
    const objA = a as Record<string, unknown>, objB = b as Record<string, unknown>;
    const keysA = ignoreUndef ? Object.keys(objA).filter(k => objA[k] !== undefined) : Object.keys(objA);
    const keysB = ignoreUndef ? Object.keys(objB).filter(k => objB[k] !== undefined) : Object.keys(objB);
    return keysA.length === keysB.length && keysA.every(k => hasOwn(objB, k) && deepEqual(objA[k], objB[k], ignoreUndef));
}

function parseStateFile(raw: string): DurableStateFile | null {
    try {
        const parsed = JSON.parse(stripUtf8Bom(raw)) as Partial<DurableStateFile>;
        if (!isPlainObject(parsed) || parsed.version !== 1) {
            return null;
        }
        if ((parsed.global !== undefined && !isPlainObject(parsed.global))
            || (parsed.workspaces !== undefined && !isPlainObject(parsed.workspaces))) { return null; }
        const globalObj: DurableGlobalState = parsed.global ?? {};
        if (globalObj.quotaCapState !== undefined && globalObj.quotaCapState !== null) {
            globalObj.quotaCapState = normalizeQuotaCapPersistedState(
                isPlainObject(globalObj.quotaCapState) ? globalObj.quotaCapState : null,
            );
        }
        const workspacesRaw = parsed.workspaces ?? {};
        const workspaces: Record<string, Record<string, unknown>> = {};
        for (const [wsKey, wsVal] of Object.entries(workspacesRaw)) {
            if (!isPlainObject(wsVal)) { return null; }
            Object.defineProperty(workspaces, wsKey, { value: wsVal, enumerable: true, writable: true, configurable: true });
        }
        return {
            version: 1,
            global: globalObj,
            workspaces,
        };
    } catch {
        return null;
    }
}

function mergePlainObjects3Way(
    base: Record<string, unknown> | undefined,
    disk: Record<string, unknown>,
    local: Record<string, unknown>,
    depth = 0,
): Record<string, unknown> {
    const result = deepClone(disk);

    for (const [k, localVal] of Object.entries(local)) {
        const inBase = !!base && hasOwn(base, k);
        const localChanged = !inBase || !deepEqual(base[k], localVal);
        if (!localChanged) {
            // Local did not touch this entry; keep disk's value (or disk's deletion).
            continue;
        }
        if (depth < MAX_MERGE_DEPTH && isPlainObject(result[k]) && isPlainObject(localVal)) {
            const baseSub = inBase && isPlainObject(base[k]) ? base[k] as Record<string, unknown> : undefined;
            result[k] = mergePlainObjects3Way(baseSub, result[k] as Record<string, unknown>, localVal, depth + 1);
        } else {
            result[k] = deepClone(localVal);
        }
    }

    // Honor explicit local deletions when disk did not modify the deleted entry.
    if (base) {
        for (const k of Object.keys(base)) {
            if (!hasOwn(local, k) && hasOwn(result, k) && deepEqual(base[k], result[k])) {
                delete result[k];
            }
        }
    }

    return result;
}

export const ACCOUNT_SNAPSHOT_TIMESTAMP_COALESCE_MS = 30 * 60_000;

function isAccountSnapshotArray(value: unknown): value is Array<Record<string, unknown>> {
    return Array.isArray(value)
        && value.every(item => isPlainObject(item) && typeof item.email === 'string' && item.email.length > 0);
}

function accountSnapshotTimestampMs(snap: Record<string, unknown>): number {
    for (const field of ['lastSeen', 'savedAt', 'capturedAt'] as const) {
        const raw = snap[field];
        if (typeof raw === 'number' && Number.isFinite(raw)) { return raw; }
        if (typeof raw === 'string' && raw.trim()) {
            const parsed = Date.parse(raw);
            if (Number.isFinite(parsed)) { return parsed; }
        }
    }
    return -Infinity;
}

function accountSnapshotEmailMap(value: unknown): Map<string, Record<string, unknown>> | null {
    if (!isAccountSnapshotArray(value)) { return null; }
    const map = new Map(value.map(item => [item.email as string, item] as const));
    return map.size === value.length ? map : null;
}

function sameAccountSnapshotData(left: Record<string, unknown>, right: Record<string, unknown>): boolean {
    const strip = ({ lastSeen: _l, savedAt: _s, capturedAt: _c, name: _n, ...rest }: Record<string, unknown>) => rest;
    return deepEqual(strip(left), strip(right), true);
}

export function areAccountSnapshotsSubstantivelyEqual(a: unknown, b: unknown): boolean {
    const mapA = accountSnapshotEmailMap(a), mapB = accountSnapshotEmailMap(b);
    if (!mapA || !mapB || mapA.size !== mapB.size) { return false; }
    for (const [email, itemA] of mapA) {
        const itemB = mapB.get(email);
        if (!itemB || !sameAccountSnapshotData(itemA, itemB)) { return false; }
    }
    return true;
}

export function isAccountSnapshotTimestampWithinCoalesceWindow(
    committed: unknown,
    incoming: unknown,
    windowMs = ACCOUNT_SNAPSHOT_TIMESTAMP_COALESCE_MS,
): boolean {
    if (!(windowMs > 0) || !areAccountSnapshotsSubstantivelyEqual(committed, incoming)) { return false; }
    const byEmail = accountSnapshotEmailMap(committed)!;
    return (incoming as Array<Record<string, unknown>>).every(inc => {
        const com = byEmail.get(inc.email as string);
        const comTs = com ? accountSnapshotTimestampMs(com) : -Infinity, incTs = accountSnapshotTimestampMs(inc);
        return Number.isFinite(comTs) && Number.isFinite(incTs) && Math.abs(incTs - comTs) < windowMs;
    });
}

function normalizeForNoOp(key: string, value: unknown): unknown {
    if (key === 'appSettings') { return publicSettings(value); }
    if (key === 'accountSnapshots' && isAccountSnapshotArray(value)) { return value.map(({ name: _n, ...rest }) => rest); }
    if (key === 'cachedModelConfigs' && Array.isArray(value)) {
        return value.map(item => isPlainObject(item) && hasOwn(item, 'tagDescription') && item.tagDescription !== undefined
            ? { ...item, tagDescription: '' } : item);
    }
    return value;
}

function samePersisted(key: string, current: unknown, incoming: unknown): boolean {
    return deepEqual(normalizeForNoOp(key, current), normalizeForNoOp(key, incoming), true);
}

function mergeAccountSnapshotArrays3Way(
    base: unknown,
    disk: Array<Record<string, unknown>>,
    local: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
    const toMap = (arr: unknown) => isAccountSnapshotArray(arr)
        ? Object.fromEntries(arr.map(x => [x.email as string, x]))
        : undefined;
    const baseMap = toMap(base), diskMap = toMap(disk)!, localMap = toMap(local)!;
    for (const [email, prior] of Object.entries(baseMap ?? {})) {
        const diskUnchanged = hasOwn(diskMap, email) && sameAccountSnapshotData(prior, diskMap[email]);
        const localUnchanged = hasOwn(localMap, email) && sameAccountSnapshotData(prior, localMap[email]);
        if (diskUnchanged !== localUnchanged) {
            const unchanged = diskUnchanged ? diskMap : localMap;
            unchanged[email] = prior;
        }
    }
    return Object.values(mergeRecordMap3Way(baseMap, diskMap, localMap, (bS, dS, lS) => {
        if (deepEqual(dS, lS) || (bS && deepEqual(bS, dS))) { return deepClone(lS); }
        if (bS && deepEqual(bS, lS)) { return deepClone(dS); }
        const dTs = accountSnapshotTimestampMs(dS), lTs = accountSnapshotTimestampMs(lS);
        return dTs !== lTs
            ? deepClone(lTs > dTs ? { ...dS, ...lS } : { ...lS, ...dS })
            : mergePlainObjects3Way(bS, dS, lS, MAX_MERGE_DEPTH);
    })) as Array<Record<string, unknown>>;
}

const SETTLED_TIMESTAMP_DRIFT_TOLERANCE_MS = 60_000;
const QUOTA_RUNWAY_RESET_SHIFT_TOLERANCE_MS = 60_000;
const QUOTA_RUNWAY_MAX_SAMPLES = 200;

function toFiniteNumber(value: unknown, fallback = 0): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function getSettledEventTimestampMs(entry: Record<string, unknown>): number | null {
    if (typeof entry.settledCutoffTime === 'number' && Number.isFinite(entry.settledCutoffTime) && entry.settledCutoffTime > 0) {
        return entry.settledCutoffTime;
    }
    if (typeof entry.settledAt === 'string' && entry.settledAt.trim()) {
        const parsed = Date.parse(entry.settledAt);
        if (Number.isFinite(parsed) && parsed > 0) {
            return parsed;
        }
    }
    return null;
}

function getSettledPoolSignature(entry: Record<string, unknown>): string {
    const email = typeof entry.accountEmail === 'string' ? entry.accountEmail.trim().toLowerCase() : '';
    const rawPoolIds = Array.isArray(entry.poolModelIds)
        ? entry.poolModelIds.map(id => String(id || '').trim()).filter(Boolean)
        : [];
    const { modelIds: expandedSet, sharedPools } = expandKnownQuotaPoolModelIds(rawPoolIds);
    if (sharedPools.size === 0 && isPlainObject(entry.modelCalls)) {
        for (const label of Object.keys(entry.modelCalls)) {
            const pk = getQuotaPoolKey(label);
            if (pk === 'gemini' || pk === 'premium') {
                sharedPools.add(pk);
            }
        }
    }
    if (sharedPools.size === 1) {
        const [canonicalPool] = sharedPools;
        return `${email}|pool:${canonicalPool}`;
    }
    const poolIds = [...new Set([...rawPoolIds, ...expandedSet].map(id => id.toLowerCase()).filter(Boolean))].sort().join(',');
    return `${email}|${poolIds}`;
}

function getSettledRichnessScore(entry: Record<string, unknown>): number {
    const calls = toFiniteNumber(entry.totalCalls, 0);
    const tokens = toFiniteNumber(entry.totalInputTokens, 0)
        + toFiniteNumber(entry.totalOutputTokens, 0)
        + toFiniteNumber(entry.totalCacheRead, 0)
        + toFiniteNumber(entry.totalCacheCreation, 0);
    const hasModelStats = isPlainObject(entry.modelStats) && Object.keys(entry.modelStats).length > 0 ? 1 : 0;
    const hasCutoff = typeof entry.settledCutoffTime === 'number' && Number.isFinite(entry.settledCutoffTime) ? 1 : 0;
    return calls * 1e9 + tokens + hasModelStats * 1e6 + hasCutoff * 1e5;
}

/**
 * Strip mutable `:index` from `<cascadeId>:<index>|<fingerprint>` so concurrent App/IDE
 * calls and legacy/new keys deduplicate on their durable logical call identity.
 */
function canonicalLedgerCallId(rawId: string): string {
    if (!rawId) { return ''; }
    const pipeIdx = rawId.indexOf('|');
    if (pipeIdx <= 0) { return rawId; }
    const prefix = rawId.slice(0, pipeIdx);
    const stripped = prefix.replace(/:\d+$/, '');
    return stripped ? `${stripped}${rawId.slice(pipeIdx)}` : rawId;
}

function unionStringArrayCaseInsensitive(a: unknown, b: unknown): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    const addList = (list: unknown) => {
        if (!Array.isArray(list)) { return; }
        for (const item of list) {
            if (typeof item !== 'string') { continue; }
            const trimmed = item.trim();
            if (!trimmed) { continue; }
            const lower = trimmed.toLowerCase();
            if (!seen.has(lower)) {
                seen.add(lower);
                out.push(trimmed);
            }
        }
    };
    addList(a);
    addList(b);
    return out;
}

const SURFACE_STAT_KEYS = ['calls', 'inputTokens', 'outputTokens', 'thinkingTokens', 'cacheReadTokens', 'cacheCreationTokens', 'credits', 'estimatedCost'] as const;
const MODEL_SUM_EXTRA_KEYS = ['ttftSum', 'ttftCount', 'streamingSum', 'streamingCount', 'timedOutputTokens', 'timedStreamingSeconds', 'cacheHitCalls'] as const;
const ALL_MODEL_STAT_KEYS = [...SURFACE_STAT_KEYS, 'ttftSum', 'ttftCount', 'minTTFT', 'maxTTFT', 'streamingSum', 'streamingCount', 'timedOutputTokens', 'timedStreamingSeconds', 'cacheHitCalls'] as const;

// Unlike the required stats above, an absent lifetime is unknown, not zero.
function recordedSplit(raw: Record<string, unknown>): CacheWriteSplit {
    return cacheWriteSplit(raw.cacheCreation5mTokens, raw.cacheCreation1hTokens);
}

function residualSplit(total: CacheWriteSplit, represented: CacheWriteSplit): CacheWriteSplit {
    const split = cacheWriteSplit(total.cacheCreation5mTokens, total.cacheCreation1hTokens);
    for (const k of ['cacheCreation5mTokens', 'cacheCreation1hTokens'] as const) {
        if (split[k] === undefined || represented[k] === undefined) { continue; }
        if (split[k] > represented[k]) { split[k] -= represented[k]; }
        else { delete split[k]; }
    }
    return split;
}

function aggregateSplit(winner: Record<string, unknown>, peer: Record<string, unknown>, disjoint: boolean) {
    const split = cacheWriteSplit(winner.totalCacheCreation5m, winner.totalCacheCreation1h);
    const other = cacheWriteSplit(peer.totalCacheCreation5m, peer.totalCacheCreation1h);
    if (disjoint) { addCacheWriteSplit(split, other); }
    else { Object.assign(split, mergeCacheWriteSplit({ ...split, cacheCreationTokens: winner.totalCacheCreation }, { ...other })); }
    return cacheWriteTotals(split.cacheCreation5mTokens, split.cacheCreation1hTokens);
}

function normalizeModelStatsObject(raw: Record<string, unknown>): Record<string, number> {
    return { ...Object.fromEntries(ALL_MODEL_STAT_KEYS.map(k => [k, toFiniteNumber(raw[k], 0)])), ...recordedSplit(raw) };
}

function addMergedModelStats(target: Record<string, number>, src: Record<string, number>): void {
    for (const k of SURFACE_STAT_KEYS) { target[k] += src[k]; }
    addCacheWriteSplit(target, src);
    for (const k of MODEL_SUM_EXTRA_KEYS) { target[k] += src[k]; }
    if (src.minTTFT > 0) {
        target.minTTFT = target.minTTFT > 0 ? Math.min(target.minTTFT, src.minTTFT) : src.minTTFT;
    }
    target.maxTTFT = Math.max(target.maxTTFT, src.maxTTFT);
}

function modelStatsRichness(ms: Record<string, number>): number {
    return ms.calls * 1e9 + ms.inputTokens + ms.outputTokens + ms.cacheReadTokens + ms.cacheCreationTokens;
}

function extractSettledCallsFromEntry(entry: Record<string, unknown>): Array<Record<string, unknown>> {
    if (!Array.isArray(entry.settledCalls)) { return []; }
    return entry.settledCalls.filter(isLedgerRecordedCallObject);
}

function extractRecordedCallIdSet(entry: Record<string, unknown>): Set<string> {
    const out = new Set<string>();
    if (Array.isArray(entry.recordedCallIds)) {
        for (const id of entry.recordedCallIds) {
            if (typeof id === 'string' && id) { out.add(canonicalLedgerCallId(id)); }
        }
    }
    for (const c of extractSettledCallsFromEntry(entry)) { out.add(canonicalLedgerCallId(c.callId as string)); }
    return out;
}

function computeLegacyModelResiduals(
    entry: Record<string, unknown>,
    calls: Array<Record<string, unknown>>,
): Record<string, Record<string, number>> {
    const residuals: Record<string, Record<string, number>> = {};
    if (!isPlainObject(entry.modelStats)) { return residuals; }
    const repByModel: Record<string, Record<string, number>> = {};
    for (const call of calls) {
        const mk = typeof call.modelKey === 'string' && call.modelKey ? call.modelKey : 'Unknown';
        addCallToMergedModelStats(repByModel[mk] ??= createEmptyMergedModelStats(), call);
    }
    for (const [mk, rawMs] of Object.entries(entry.modelStats)) {
        if (!isPlainObject(rawMs)) { continue; }
        const n = normalizeModelStatsObject(rawMs);
        const r = repByModel[mk] || createEmptyMergedModelStats();
        const rem = Object.fromEntries(SURFACE_STAT_KEYS.map(k => [k, Math.max(0, n[k] - r[k])]));
        if (Object.values(rem).some(v => v > 0)) {
            const remTtftCount = Math.max(0, n.ttftCount - r.ttftCount);
            residuals[mk] = {
                ...rem,
                ...residualSplit(n, r),
                ...Object.fromEntries(MODEL_SUM_EXTRA_KEYS.map(k => [k, Math.max(0, n[k] - r[k])])),
                minTTFT: remTtftCount > 0 ? n.minTTFT : 0,
                maxTTFT: remTtftCount > 0 ? n.maxTTFT : 0,
            };
        }
    }
    return residuals;
}

const TOTAL_STAT_FIELDS = [
    ['totalCalls', 'calls'],
    ['totalInputTokens', 'inputTokens'],
    ['totalOutputTokens', 'outputTokens'],
    ['totalThinkingTokens', 'thinkingTokens'],
    ['totalCacheRead', 'cacheReadTokens'],
    ['totalCacheCreation', 'cacheCreationTokens'],
    ['totalCredits', 'credits'],
    ['totalEstimatedCost', 'estimatedCost'],
] as const;

function addSurfaceStatsObj(target: Record<string, number>, src: Record<string, unknown>, callsOverride?: number): void {
    addCacheWriteSplit(target, recordedSplit(src));
    for (const k of SURFACE_STAT_KEYS) {
        target[k] += k === 'calls' && callsOverride !== undefined ? callsOverride : toFiniteNumber(src[k], 0);
    }
}

function emptySurfaceStatsObj(): Record<string, number> {
    return Object.fromEntries(SURFACE_STAT_KEYS.map(k => [k, 0]));
}

function mergeCanonicalCallIds(diskIds: unknown, localIds: unknown, calls: Array<Record<string, unknown>>): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (raw: unknown) => {
        if (typeof raw !== 'string' || !raw) { return; }
        const canon = canonicalLedgerCallId(raw);
        if (!seen.has(canon)) { seen.add(canon); out.push(raw); }
    };
    if (Array.isArray(diskIds)) { diskIds.forEach(add); }
    if (Array.isArray(localIds)) { localIds.forEach(add); }
    for (const c of calls) { add(c.callId); }
    return out;
}

function toLegacyMatchableRecord(
    call: Record<string, unknown>,
): LegacyMatchableCall & { callId: string } & Record<string, unknown> {
    return {
        ...deepClone(call),
        callId: String(call.callId || ''),
        inputTokens: toFiniteNumber(call.inputTokens, 0),
        outputTokens: toFiniteNumber(call.outputTokens, 0),
        thinkingTokens: toFiniteNumber(call.thinkingTokens, 0),
        cacheReadTokens: toFiniteNumber(call.cacheReadTokens, 0),
        cacheCreationTokens: toFiniteNumber(call.cacheCreationTokens, 0),
        ...(typeof call.createdAt === 'string' ? { createdAt: call.createdAt } : {}),
        ...(typeof call.execStepOrdinal === 'number' && Number.isSafeInteger(call.execStepOrdinal) && call.execStepOrdinal >= 0
            ? { execStepOrdinal: call.execStepOrdinal }
            : {}),
    };
}

/**
 * Collapse pre-v1.18.4 bare `exec:<id>` Call #1 records 1-to-1 into matching v1.18.4
 * step-qualified `exec:<id>|step:<s>` records (enriching metadata via `chooseRicherRecordedCall`
 * while preserving Calls `#2..N` and unmatched legacy calls).
 */
function collapseCrossVersionLedgerCalls(calls: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    if (calls.length <= 1) { return calls; }
    const normalized = calls.map(toLegacyMatchableRecord);
    const parsed = normalized.map(c => parseExecDedupIdentity(c.callId));
    if (!parsed.some(p => p?.isLegacyExecOnly) || !parsed.some(p => p && !p.isLegacyExecOnly)) {
        return calls;
    }
    const stepAnchors = normalized.map(c => extractStepAnchorFromCallId(c.callId));
    const claimedTargets = new Set<number>();
    for (let i = 0; i < normalized.length; i++) {
        const lp = parsed[i];
        if (!lp?.isLegacyExecOnly) { continue; }
        let matchIdx = -1;
        let bestScopeRank = Infinity;
        let bestOrdRank = Infinity;
        let bestAnchorRank = Infinity;
        for (let j = 0; j < normalized.length; j++) {
            if (i === j || claimedTargets.has(j)) { continue; }
            const sp = parsed[j];
            if (!sp || sp.isLegacyExecOnly || lp.execId !== sp.execId) { continue; }
            if (lp.scope !== sp.scope && lp.scope !== '' && sp.scope !== '') { continue; }
            const candOrd = normalized[j].execStepOrdinal;
            if (typeof candOrd === 'number' && candOrd > 0) { continue; }
            if (legacyRecordedCallMatchesIncoming(normalized[i], normalized[j])) {
                const scopeRank = lp.scope === sp.scope ? 0 : 1;
                const ordRank = typeof candOrd === 'number' && candOrd >= 0 ? candOrd : Infinity;
                const anchorRank = stepAnchors[j] ?? Infinity;
                if (
                    scopeRank < bestScopeRank
                    || (scopeRank === bestScopeRank && ordRank < bestOrdRank)
                    || (scopeRank === bestScopeRank && ordRank === bestOrdRank && anchorRank < bestAnchorRank)
                ) {
                    matchIdx = j;
                    bestScopeRank = scopeRank;
                    bestOrdRank = ordRank;
                    bestAnchorRank = anchorRank;
                }
            }
        }
        if (matchIdx >= 0) {
            claimedTargets.add(matchIdx);
            const stepCallId = normalized[matchIdx].callId;
            const richer = chooseRicherRecordedCall(normalized[matchIdx], normalized[i]);
            richer.callId = stepCallId;
            normalized[matchIdx] = toLegacyMatchableRecord(richer);
        }
    }
    return collapseLegacyExecRecordedCalls(normalized);
}

function hasCrossVersionExecIdOverlap(setA: ReadonlySet<string>, setB: ReadonlySet<string>): boolean {
    if (setA.size === 0 || setB.size === 0) { return false; }
    for (const id of setA) {
        if (setB.has(id)) { return true; }
    }
    const parsedB = [...setB].map(id => parseExecDedupIdentity(id)).filter((p): p is NonNullable<typeof p> => p !== null);
    if (parsedB.length === 0) { return false; }
    for (const idA of setA) {
        const pA = parseExecDedupIdentity(idA);
        if (!pA) { continue; }
        for (const pB of parsedB) {
            if (pA.execId !== pB.execId) { continue; }
            if (pA.isLegacyExecOnly === pB.isLegacyExecOnly) { continue; }
            if (pA.scope === '' || pB.scope === '' || pA.scope === pB.scope) {
                return true;
            }
        }
    }
    return false;
}

function pruneSupersededBareExecIds(ids: readonly string[]): string[] {
    const syntheticCalls = ids
        .filter(id => !isLegacyExecOnlyDedupId(id))
        .map(callId => ({ callId }));
    return syntheticCalls.length > 0
        ? pruneCollapsedLegacyRecordedCallIds(ids, syntheticCalls)
        : [...ids];
}

function buildSurfaceSummaryFromCalls(
    calls: Array<Record<string, unknown>>,
    fallbackSurf: string,
    hasSurface: boolean,
): { surfaceBreakdown: Record<string, Record<string, number>>; dominantSurface?: string } {
    const surfaceBreakdown: Record<string, Record<string, number>> = {};
    if (hasSurface && calls.length > 0) {
        for (const call of calls) {
            const surf = typeof call.surface === 'string' && call.surface ? call.surface : fallbackSurf;
            addSurfaceStatsObj(surfaceBreakdown[surf] ??= emptySurfaceStatsObj(), call, 1);
        }
    }
    let dominantSurface: string | undefined;
    let bestCalls = -1;
    for (const [surf, sb] of Object.entries(surfaceBreakdown)) {
        if (surf !== 'unknown' && sb.calls > bestCalls) { bestCalls = sb.calls; dominantSurface = surf; }
    }
    if (!dominantSurface && fallbackSurf && fallbackSurf !== 'unknown') { dominantSurface = fallbackSurf; }
    return { surfaceBreakdown, dominantSurface };
}

function sumModelStatsTotals(modelStats: Record<string, Record<string, number>>): Record<string, number> {
    const totals = Object.fromEntries(TOTAL_STAT_FIELDS.map(([k]) => [k, 0]));
    for (const ms of Object.values(modelStats)) {
        for (const [totKey, msKey] of TOTAL_STAT_FIELDS) { totals[totKey] += ms[msKey]; }
        addCacheWriteTotals(totals, ms.cacheCreation5mTokens, ms.cacheCreation1hTokens);
    }
    return totals;
}

function accumulateCallsIntoModelAndSurface(
    calls: Array<Record<string, unknown>>,
    modelStats: Record<string, Record<string, number>>,
    fallbackSurf: string,
    initialHasSurface: boolean,
) {
    let hasSurface = initialHasSurface;
    for (const call of calls) {
        const mk = typeof call.modelKey === 'string' && call.modelKey ? call.modelKey : 'Unknown';
        addCallToMergedModelStats(modelStats[mk] ??= createEmptyMergedModelStats(), call);
        if (typeof call.surface === 'string' && call.surface && call.surface !== 'unknown') { hasSurface = true; }
    }
    return {
        ...buildSurfaceSummaryFromCalls(calls, fallbackSurf, hasSurface),
        totals: sumModelStatsTotals(modelStats),
        hasSurface,
    };
}

function buildModelCallsAndTelemetry(modelStats: Record<string, Record<string, number>>) {
    const modelCalls: Record<string, number> = {}, modelTelemetry: Record<string, Record<string, number>> = {};
    for (const [mk, ms] of Object.entries(modelStats)) {
        modelCalls[mk] = ms.calls;
        if (ms.ttftCount > 0 || ms.streamingCount > 0 || ms.timedStreamingSeconds > 0 || ms.cacheHitCalls > 0) {
            modelTelemetry[mk] = {
                ...Object.fromEntries(MODEL_SUM_EXTRA_KEYS.map(k => [k, ms[k]])),
                ...(ms.minTTFT > 0 ? { minTTFT: ms.minTTFT } : {}),
                ...(ms.maxTTFT > 0 ? { maxTTFT: ms.maxTTFT } : {}),
            };
        }
    }
    return { modelCalls, modelTelemetry };
}

function mergeTwoSettledEntries(
    diskEntry: Record<string, unknown>,
    localEntry: Record<string, unknown>,
): Record<string, unknown> {
    const diskCalls = extractSettledCallsFromEntry(diskEntry);
    const localCalls = extractSettledCallsFromEntry(localEntry);

    const poolModelIds = unionStringArrayCaseInsensitive(diskEntry.poolModelIds, localEntry.poolModelIds);
    const dCut = typeof diskEntry.settledCutoffTime === 'number' && Number.isFinite(diskEntry.settledCutoffTime) ? diskEntry.settledCutoffTime : null;
    const lCut = typeof localEntry.settledCutoffTime === 'number' && Number.isFinite(localEntry.settledCutoffTime) ? localEntry.settledCutoffTime : null;
    const mergedCutoff = dCut !== null && lCut !== null ? Math.max(dCut, lCut) : (dCut ?? lCut ?? undefined);
    const dAt = typeof diskEntry.settledAt === 'string' ? diskEntry.settledAt : '';
    const lAt = typeof localEntry.settledAt === 'string' ? localEntry.settledAt : '';
    const settledAt = dAt && lAt ? (dAt >= lAt ? dAt : lAt) : (dAt || lAt || new Date().toISOString());
    const accountEmail = (typeof diskEntry.accountEmail === 'string' && diskEntry.accountEmail)
        || (typeof localEntry.accountEmail === 'string' ? localEntry.accountEmail : '');

    if (diskCalls.length > 0 || localCalls.length > 0) {
        const callMap = new Map<string, Record<string, unknown>>();
        for (const call of [...diskCalls, ...localCalls]) {
            const canon = canonicalLedgerCallId(call.callId as string);
            const existing = callMap.get(canon);
            callMap.set(canon, existing ? chooseRicherRecordedCall(existing, call) : deepClone(call));
        }
        const mergedCalls = collapseCrossVersionLedgerCalls([...callMap.values()]);
        const modelStats: Record<string, Record<string, number>> = {};
        const diskResiduals = computeLegacyModelResiduals(diskEntry, diskCalls);
        const localResiduals = computeLegacyModelResiduals(localEntry, localCalls);
        for (const mk of new Set<string>([...Object.keys(diskResiduals), ...Object.keys(localResiduals)])) {
            const dr = diskResiduals[mk], lr = localResiduals[mk];
            const chosen = dr && lr ? (modelStatsRichness(dr) >= modelStatsRichness(lr) ? dr : lr) : (dr || lr);
            if (chosen && chosen.calls > 0) {
                modelStats[mk] = { ...chosen, ...mergeCacheWriteSplit(chosen, (chosen === dr ? lr : dr) ?? {}) };
            }
        }
        const fallbackSurf = (typeof localEntry.surface === 'string' && localEntry.surface)
            || (typeof diskEntry.surface === 'string' && diskEntry.surface) || 'unknown';
        const { surfaceBreakdown, dominantSurface, totals } = accumulateCallsIntoModelAndSurface(
            mergedCalls,
            modelStats,
            fallbackSurf,
            Boolean(diskEntry.surfaceBreakdown || localEntry.surfaceBreakdown || diskEntry.surface || localEntry.surface),
        );
        const { modelCalls, modelTelemetry } = buildModelCallsAndTelemetry(modelStats);
        const mergedCallIds = pruneCollapsedLegacyRecordedCallIds(
            mergeCanonicalCallIds(diskEntry.recordedCallIds, localEntry.recordedCallIds, mergedCalls),
            mergedCalls as Array<{ callId: string }>,
        );
        const poolModelLabels = unionStringArrayCaseInsensitive(
            unionStringArrayCaseInsensitive(diskEntry.poolModelLabels, localEntry.poolModelLabels), Object.keys(modelStats),
        );
        const mergedEntry: Record<string, unknown> = {
            settledAt, accountEmail, poolModelIds, poolModelLabels, ...totals,
            ...(mergedCutoff !== undefined ? { settledCutoffTime: mergedCutoff } : {}),
            modelCalls, modelStats,
            ...(Object.keys(modelTelemetry).length > 0 ? { modelTelemetry } : {}),
            ...(dominantSurface ? { surface: dominantSurface } : {}),
            ...(Object.keys(surfaceBreakdown).length > 0 ? { surfaceBreakdown } : {}),
            settledCalls: mergedCalls,
            ...(mergedCallIds.length > 0 ? { recordedCallIds: mergedCallIds } : {}),
        };
        return { ...mergedEntry, ...mergedWorkspaceAttribution(mergedCalls, mergedEntry) };
    }

    const diskIdSet = extractRecordedCallIdSet(diskEntry);
    const localIdSet = extractRecordedCallIdSet(localEntry);
    const strictlyDisjointIds = diskIdSet.size > 0 && localIdSet.size > 0 && !hasCrossVersionExecIdOverlap(diskIdSet, localIdSet);
    const diskModelStats = isPlainObject(diskEntry.modelStats) ? diskEntry.modelStats : {};
    const localModelStats = isPlainObject(localEntry.modelStats) ? localEntry.modelStats : {};
    const diskModelCalls = isPlainObject(diskEntry.modelCalls) ? diskEntry.modelCalls : {};
    const localModelCalls = isPlainObject(localEntry.modelCalls) ? localEntry.modelCalls : {};
    const allModelKeys = new Set<string>([...Object.keys(diskModelStats), ...Object.keys(localModelStats), ...Object.keys(diskModelCalls), ...Object.keys(localModelCalls)]);
    const diskHasPerModel = Object.keys(diskModelStats).length > 0 || Object.keys(diskModelCalls).length > 0;
    const localHasPerModel = Object.keys(localModelStats).length > 0 || Object.keys(localModelCalls).length > 0;

    if (!diskHasPerModel || !localHasPerModel) {
        const localWins = getSettledRichnessScore(localEntry) > getSettledRichnessScore(diskEntry);
        const winner = deepClone(localWins ? localEntry : diskEntry);
        Object.assign(winner, aggregateSplit(winner, localWins ? diskEntry : localEntry, strictlyDisjointIds));
        if (strictlyDisjointIds) {
            for (const [k] of TOTAL_STAT_FIELDS) { winner[k] = toFiniteNumber(diskEntry[k], 0) + toFiniteNumber(localEntry[k], 0); }
            winner.recordedCallIds = [...new Set([...diskIdSet, ...localIdSet])];
        }
        return winner;
    }

    const mergedModelStats: Record<string, Record<string, number>> = {};
    const mergedModelCalls: Record<string, number> = {};
    let hasFullModelStats = false;
    let hasDiskModels = false;
    let hasLocalModels = false;
    let hasOverlappingModels = false;

    for (const mk of allModelKeys) {
        const dMsRaw = isPlainObject(diskModelStats[mk]) ? diskModelStats[mk] as Record<string, unknown> : null;
        const lMsRaw = isPlainObject(localModelStats[mk]) ? localModelStats[mk] as Record<string, unknown> : null;
        const dCallsCount = toFiniteNumber(diskModelCalls[mk], dMsRaw ? toFiniteNumber(dMsRaw.calls, 0) : 0);
        const lCallsCount = toFiniteNumber(localModelCalls[mk], lMsRaw ? toFiniteNumber(lMsRaw.calls, 0) : 0);

        const inDisk = Boolean(dMsRaw || dCallsCount > 0);
        const inLocal = Boolean(lMsRaw || lCallsCount > 0);
        if (inDisk) { hasDiskModels = true; }
        if (inLocal) { hasLocalModels = true; }
        if (inDisk && inLocal) { hasOverlappingModels = true; }

        if (dMsRaw && lMsRaw) {
            hasFullModelStats = true;
            const dNorm = normalizeModelStatsObject(dMsRaw);
            const lNorm = normalizeModelStatsObject(lMsRaw);
            if (strictlyDisjointIds) {
                const combined = { ...dNorm };
                addMergedModelStats(combined, lNorm);
                mergedModelStats[mk] = combined;
                mergedModelCalls[mk] = combined.calls;
            } else {
                const chosen = modelStatsRichness(lNorm) > modelStatsRichness(dNorm) ? lNorm : dNorm;
                mergedModelStats[mk] = { ...chosen, ...mergeCacheWriteSplit(chosen, chosen === dNorm ? lNorm : dNorm) };
                mergedModelCalls[mk] = Math.max(chosen.calls, dCallsCount, lCallsCount);
            }
        } else if (dMsRaw || lMsRaw) {
            hasFullModelStats = true;
            const only = normalizeModelStatsObject((dMsRaw || lMsRaw)!);
            mergedModelStats[mk] = only;
            mergedModelCalls[mk] = Math.max(only.calls, dCallsCount, lCallsCount);
        } else {
            mergedModelCalls[mk] = strictlyDisjointIds
                ? (dCallsCount + lCallsCount)
                : Math.max(dCallsCount, lCallsCount);
        }
    }

    // Only treat the two host snapshots as fully additive when call IDs are proven strictly disjoint
    // OR every model key on disk is disjoint from every model key on local (zero overlap).
    const allModelsStrictlyDisjoint = hasDiskModels && hasLocalModels && !hasOverlappingModels;

    // Merge surfaceBreakdown across hosts
    const mergedSurfaceBreakdown: Record<string, Record<string, number>> = {};
    const diskSb = isPlainObject(diskEntry.surfaceBreakdown) ? diskEntry.surfaceBreakdown as Record<string, unknown> : null;
    const localSb = isPlainObject(localEntry.surfaceBreakdown) ? localEntry.surfaceBreakdown as Record<string, unknown> : null;
    if (diskSb || localSb) {
        const allSurfs = new Set<string>([
            ...(diskSb ? Object.keys(diskSb) : []),
            ...(localSb ? Object.keys(localSb) : []),
        ]);
        for (const surf of allSurfs) {
            const ds = diskSb && isPlainObject(diskSb[surf]) ? diskSb[surf] as Record<string, unknown> : null;
            const ls = localSb && isPlainObject(localSb[surf]) ? localSb[surf] as Record<string, unknown> : null;
            if (ds && ls) {
                const out = emptySurfaceStatsObj();
                if (strictlyDisjointIds || allModelsStrictlyDisjoint) {
                    addSurfaceStatsObj(out, ds);
                    addSurfaceStatsObj(out, ls);
                } else {
                    const chosen = toFiniteNumber(ls.calls, 0) > toFiniteNumber(ds.calls, 0) ? ls : ds;
                    addSurfaceStatsObj(out, chosen);
                    Object.assign(out, mergeCacheWriteSplit(chosen, chosen === ds ? ls : ds));
                }
                mergedSurfaceBreakdown[surf] = out;
            } else if (ds || ls) {
                const out = emptySurfaceStatsObj();
                addSurfaceStatsObj(out, (ds || ls)!);
                mergedSurfaceBreakdown[surf] = out;
            }
        }
    }

    const richerBase = getSettledRichnessScore(localEntry) > getSettledRichnessScore(diskEntry) ? localEntry : diskEntry;
    let totals: Record<string, number>;
    if (hasFullModelStats) {
        totals = sumModelStatsTotals(mergedModelStats);
        if (totals.totalInputTokens === 0 && totals.totalOutputTokens === 0) {
            for (const [k] of TOTAL_STAT_FIELDS) { if (k !== 'totalCalls') { totals[k] = toFiniteNumber(richerBase[k], 0); } }
        }
    } else if (strictlyDisjointIds || allModelsStrictlyDisjoint) {
        totals = { totalCalls: Object.values(mergedModelCalls).reduce((s, c) => s + c, 0) };
        for (const [k] of TOTAL_STAT_FIELDS) { if (k !== 'totalCalls') { totals[k] = toFiniteNumber(diskEntry[k], 0) + toFiniteNumber(localEntry[k], 0); } }
    } else {
        totals = { totalCalls: Math.max(Object.values(mergedModelCalls).reduce((s, c) => s + c, 0), toFiniteNumber(richerBase.totalCalls, 0)) };
        for (const [k] of TOTAL_STAT_FIELDS) { if (k !== 'totalCalls') { totals[k] = toFiniteNumber(richerBase[k], 0); } }
    }

    const mergedRecordedIds = pruneSupersededBareExecIds([...new Set([...diskIdSet, ...localIdSet])]);
    const poolModelLabels = unionStringArrayCaseInsensitive(
        unionStringArrayCaseInsensitive(diskEntry.poolModelLabels, localEntry.poolModelLabels),
        [...allModelKeys],
    );

    const out: Record<string, unknown> = {
        ...deepClone(richerBase),
        ...aggregateSplit(richerBase, richerBase === diskEntry ? localEntry : diskEntry, strictlyDisjointIds || allModelsStrictlyDisjoint),
        settledAt, accountEmail, poolModelIds, poolModelLabels, ...totals,
        ...(mergedCutoff !== undefined ? { settledCutoffTime: mergedCutoff } : {}),
        modelCalls: mergedModelCalls,
        ...(hasFullModelStats ? { modelStats: mergedModelStats } : {}),
        ...(Object.keys(mergedSurfaceBreakdown).length > 0 ? { surfaceBreakdown: mergedSurfaceBreakdown } : {}),
        ...(mergedRecordedIds.length > 0 ? { recordedCallIds: mergedRecordedIds } : {}),
    };
    return out;
}

/**
 * Semantic settled-entry merge: deduplicates concurrent App + IDE settlements for the
 * same `${accountEmail}|${poolIds}|${bucketResetCutoffMs}` within ±60s drift while
 * MERGING deduplicated call/model aggregates from BOTH hosts (never discarding disjoint
 * contributions by picking only one "richer" snapshot).
 */
export function mergeSettledEntries(diskSettled: unknown[], localSettled: unknown[]): unknown[] {
    const out: unknown[] = [];
    const exactSeen = new Set<string>();
    const indexedByPool = new Map<string, Array<{ index: number; eventTimeMs: number | null }>>();

    const add = (entry: unknown) => {
        if (!isPlainObject(entry)) {
            const rawKey = JSON.stringify(entry);
            if (exactSeen.has(rawKey)) { return; }
            exactSeen.add(rawKey);
            out.push(deepClone(entry));
            return;
        }

        const poolSig = getSettledPoolSignature(entry);
        const eventTimeMs = getSettledEventTimestampMs(entry);
        const hasIdentity = poolSig !== '|' || eventTimeMs !== null;

        if (!hasIdentity) {
            const rawKey = JSON.stringify(entry);
            if (exactSeen.has(rawKey)) { return; }
            exactSeen.add(rawKey);
            out.push(deepClone(entry));
            return;
        }

        const bucket = indexedByPool.get(poolSig);
        if (bucket) {
            for (const existing of bucket) {
                const sameEvent = (existing.eventTimeMs !== null && eventTimeMs !== null)
                    ? Math.abs(existing.eventTimeMs - eventTimeMs) <= SETTLED_TIMESTAMP_DRIFT_TOLERANCE_MS
                    : (existing.eventTimeMs === null && eventTimeMs === null);
                if (sameEvent) {
                    const prevEntry = out[existing.index];
                    if (isPlainObject(prevEntry)) {
                        const merged = mergeTwoSettledEntries(prevEntry, entry);
                        out[existing.index] = merged;
                        const mergedTime = getSettledEventTimestampMs(merged);
                        if (mergedTime !== null) {
                            existing.eventTimeMs = mergedTime;
                        }
                    }
                    return;
                }
            }
        }

        const newIdx = out.length;
        out.push(deepClone(entry));
        if (!bucket) {
            indexedByPool.set(poolSig, [{ index: newIdx, eventTimeMs }]);
        } else {
            bucket.push({ index: newIdx, eventTimeMs });
        }
    };

    for (const item of diskSettled) { add(item); }
    for (const item of localSettled) { add(item); }
    return out;
}

function isLedgerRecordedCallObject(value: unknown): value is Record<string, unknown> {
    return isPlainObject(value) && typeof value.callId === 'string' && value.callId.length > 0;
}

function chooseRicherRecordedCall(
    diskCall: Record<string, unknown>,
    localCall: Record<string, unknown>,
): Record<string, unknown> {
    const merged = deepClone(diskCall);
    const tokenKeys = ['inputTokens', 'outputTokens', 'thinkingTokens', 'cacheReadTokens', 'cacheCreationTokens'] as const;
    const dTokens = tokenKeys.map(k => toFiniteNumber(diskCall[k], 0));
    const lTokens = tokenKeys.map(k => toFiniteNumber(localCall[k], 0));
    const dCredits = toFiniteNumber(diskCall.credits, 0);
    const lCredits = toFiniteNumber(localCall.credits, 0);
    const localDominates = lTokens.every((v, idx) => v >= dTokens[idx]) && lCredits >= dCredits
        && (lTokens.some((v, idx) => v > dTokens[idx]) || lCredits > dCredits);
    const diskDominates = dTokens.every((v, idx) => v >= lTokens[idx]) && dCredits >= lCredits
        && (dTokens.some((v, idx) => v > lTokens[idx]) || dCredits > lCredits);
    const dTotalTokens = dTokens.reduce((s, v) => s + v, 0);
    const lTotalTokens = lTokens.reduce((s, v) => s + v, 0);
    const localWinsTokens = localDominates || (!diskDominates && lTotalTokens > dTotalTokens);
    const diskWinsTokens = diskDominates || (!localDominates && dTotalTokens > lTotalTokens);
    if (localWinsTokens) {
        for (let idx = 0; idx < tokenKeys.length; idx++) {
            merged[tokenKeys[idx]] = lTokens[idx];
        }
        merged.credits = Math.max(dCredits, lCredits);
    } else if (!diskDominates && lCredits > dCredits) {
        merged.credits = lCredits;
    }
    const split = localWinsTokens ? mergeCacheWriteSplit(localCall, diskCall) : mergeCacheWriteSplit(diskCall, localCall);
    delete merged.cacheCreation5mTokens;
    delete merged.cacheCreation1hTokens;
    Object.assign(merged, split);

    const diskHasTs = typeof diskCall.createdAt === 'string' && !Number.isNaN(Date.parse(diskCall.createdAt));
    const localHasTs = typeof localCall.createdAt === 'string' && !Number.isNaN(Date.parse(localCall.createdAt));
    if (!diskHasTs && localHasTs) {
        merged.createdAt = localCall.createdAt;
        if (typeof localCall.createdAtMs === 'number' && Number.isFinite(localCall.createdAtMs)) {
            merged.createdAtMs = localCall.createdAtMs;
        }
    }
    const maxCost = Math.max(toFiniteNumber(diskCall.estimatedCost, 0), toFiniteNumber(localCall.estimatedCost, 0));
    const unpriced = maxCost > 0
        ? false
        : localWinsTokens ? localCall.unpriced === true : diskWinsTokens ? diskCall.unpriced === true : (diskCall.unpriced === true && localCall.unpriced === true);
    if (maxCost > 0) { merged.estimatedCost = maxCost; }
    if (unpriced) { merged.unpriced = true; } else { delete merged.unpriced; }
    if ((diskCall.accountInferred === true || localCall.accountInferred === true) && diskCall.accountInferred !== false && localCall.accountInferred !== false) {
        merged.accountInferred = true;
    }
    const pos = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
    for (const f of ['ttftSeconds', 'streamingSeconds'] as const) {
        const m = Math.max(pos(merged[f]), pos(localCall[f]));
        if (m > 0) { merged[f] = m; }
    }
    if ((!merged.surface || merged.surface === 'unknown') && typeof localCall.surface === 'string' && localCall.surface !== 'unknown') {
        merged.surface = localCall.surface;
    } else if (!merged.surface && typeof localCall.surface === 'string') {
        merged.surface = localCall.surface;
    }
    if ((!merged.workspace || merged.workspace === UNATTRIBUTED_WORKSPACE_KEY) &&
        typeof localCall.workspace === 'string' && localCall.workspace !== UNATTRIBUTED_WORKSPACE_KEY) {
        merged.workspace = localCall.workspace;
        merged.authority = localCall.authority;
    }
    if (typeof merged.execStepOrdinal !== 'number'
        && typeof localCall.execStepOrdinal === 'number'
        && Number.isSafeInteger(localCall.execStepOrdinal)
        && localCall.execStepOrdinal >= 0) {
        merged.execStepOrdinal = localCall.execStepOrdinal;
    }
    return merged;
}

/** Rebuild attribution from the same unique calls as the model totals. Older
 * aggregate-only usage has no reliable project identity. */
function mergedWorkspaceAttribution(calls: Record<string, unknown>[], totals: Record<string, unknown>) {
    if (!calls.some(call => call.workspace || call.authority)) { return {}; }
    const workspaces: Record<string, WorkspaceUsageStats> = Object.create(null);
    for (const call of calls) {
        const authority = typeof call.authority === 'string' ? call.authority : undefined;
        const workspace = typeof call.workspace === 'string' ? call.workspace : undefined;
        addCallToWorkspaceBreakdown(workspaces, normalizeWorkspaceKey(workspace, authority), {
            inputTokens: toFiniteNumber(call.inputTokens, 0), outputTokens: toFiniteNumber(call.outputTokens, 0),
            thinkingTokens: toFiniteNumber(call.thinkingTokens, 0), cacheReadTokens: toFiniteNumber(call.cacheReadTokens, 0),
            cacheCreationTokens: toFiniteNumber(call.cacheCreationTokens, 0), credits: toFiniteNumber(call.credits, 0),
            ...recordedSplit(call),
            estimatedCost: toFiniteNumber(call.estimatedCost, 0), unpriced: call.unpriced === true,
            surface: normalizeUsageSurface(typeof call.surface === 'string' ? call.surface : undefined), authority,
        });
    }
    const missing = toFiniteNumber(totals.totalCalls, 0) - calls.length;
    if (missing > 0) {
        const represented = Object.values(workspaces);
        const residual = (field: keyof WorkspaceUsageStats, totalField: string) => Math.max(0,
            toFiniteNumber(totals[totalField], 0) - represented.reduce((sum, w) => sum + toFiniteNumber(w[field], 0), 0));
        const legacy = workspaces[UNATTRIBUTED_WORKSPACE_KEY];
        const representedWrites: CacheWriteSplit = {};
        for (const row of represented) { addCacheWriteSplit(representedWrites, row); }
        const usage = {
            ...residualSplit(cacheWriteSplit(totals.totalCacheCreation5m, totals.totalCacheCreation1h), representedWrites),
            calls: missing, inputTokens: residual('inputTokens', 'totalInputTokens'),
            outputTokens: residual('outputTokens', 'totalOutputTokens'), thinkingTokens: residual('thinkingTokens', 'totalThinkingTokens'),
            cacheReadTokens: residual('cacheReadTokens', 'totalCacheRead'), cacheCreationTokens: residual('cacheCreationTokens', 'totalCacheCreation'),
            credits: residual('credits', 'totalCredits'), estimatedCost: residual('knownCostUsd', 'totalEstimatedCost'),
        };
        const remainder: WorkspaceUsageStats = {
            ...usage, knownCostUsd: usage.estimatedCost, unpricedCalls: 0, bySurface: { unknown: usage },
        };
        if (legacy) { addWorkspaceStats(legacy, remainder); }
        else { workspaces[UNATTRIBUTED_WORKSPACE_KEY] = remainder; }
    }
    return { workspaceBreakdown: workspaces };
}

function createEmptyMergedModelStats(): Record<string, number> {
    return Object.fromEntries(ALL_MODEL_STAT_KEYS.map(k => [k, 0]));
}

function addCallToMergedModelStats(target: Record<string, number>, call: Record<string, unknown>): void {
    target.calls += 1;
    addCacheWriteSplit(target, recordedSplit(call));
    for (const k of SURFACE_STAT_KEYS) {
        if (k !== 'calls') { target[k] += toFiniteNumber(call[k], 0); }
    }
    const pos = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
    const ttftSeconds = pos(call.ttftSeconds), streamingSeconds = pos(call.streamingSeconds);
    if (ttftSeconds > 0) {
        target.ttftSum += ttftSeconds;
        target.ttftCount += 1;
        target.minTTFT = target.minTTFT > 0 ? Math.min(target.minTTFT, ttftSeconds) : ttftSeconds;
        target.maxTTFT = Math.max(target.maxTTFT, ttftSeconds);
    }
    if (streamingSeconds > 0) {
        target.streamingSum += streamingSeconds;
        target.streamingCount += 1;
        const outputTokens = toFiniteNumber(call.outputTokens, 0);
        if (isValidDecodeSpeedSample(outputTokens, streamingSeconds, ttftSeconds)) {
            target.timedOutputTokens += outputTokens;
            target.timedStreamingSeconds += streamingSeconds;
        }
    }
    if (toFiniteNumber(call.cacheReadTokens, 0) > 0) {
        target.cacheHitCalls += 1;
    }
}

function computeLegacyBucketResiduals(bucket: Record<string, unknown>): Record<string, Record<string, number>> {
    const calls = Array.isArray(bucket.recordedCalls) ? bucket.recordedCalls.filter(isLedgerRecordedCallObject) : [];
    return computeLegacyModelResiduals(bucket, calls);
}

function mergeLedgerAccountBucket3Way(
    baseBucket: Record<string, unknown> | undefined,
    diskBucket: Record<string, unknown>,
    localBucket: Record<string, unknown>,
    settledIds?: ReadonlySet<string>,
): Record<string, unknown> {
    if (baseBucket && deepEqual(baseBucket, localBucket)) {
        return deepClone(diskBucket);
    }
    if (baseBucket && deepEqual(baseBucket, diskBucket)) {
        return deepClone(localBucket);
    }

    const diskHasCalls = Array.isArray(diskBucket.recordedCalls);
    const localHasCalls = Array.isArray(localBucket.recordedCalls);
    if (!diskHasCalls && !localHasCalls) {
        return mergePlainObjects3Way(baseBucket, diskBucket, localBucket, 1);
    }

    const toCallMap = (bucket: Record<string, unknown> | undefined): Map<string, Record<string, unknown>> => {
        const map = new Map<string, Record<string, unknown>>();
        if (!bucket || !Array.isArray(bucket.recordedCalls)) { return map; }
        for (const item of bucket.recordedCalls) {
            if (!isLedgerRecordedCallObject(item)) { continue; }
            const canonId = canonicalLedgerCallId(item.callId as string);
            if (settledIds?.has(canonId)) { continue; }
            const existing = map.get(canonId);
            map.set(
                canonId,
                existing ? chooseRicherRecordedCall(existing, item) : deepClone(item),
            );
        }
        return map;
    };

    const baseCallMap = toCallMap(baseBucket);
    const diskCallMap = toCallMap(diskBucket);
    const localCallMap = toCallMap(localBucket);

    // 3-way set merge on recordedCalls (keyed by durable canonical logical call ID):
    // - Calls present in BOTH disk & local are kept (merging richer metadata).
    // - Calls added by disk (not in base) are kept.
    // - Calls added by local (not in base) are kept.
    // - Calls present in base that were explicitly removed by one side (e.g. quota-reset settlement)
    //   are NOT resurrected into active buckets.
    // Helper: check whether a bare legacy `exec:` call from an un-reloaded v1.18.3 peer
    // corresponds to a v1.18.4 step-qualified call that was already in `baseCallMap` and
    // explicitly settled/removed by `peerCallMap`, preventing false resurrection.
    const isSettledInBaseViaStepKey = (
        candidateCall: Record<string, unknown>,
        peerCallMap: ReadonlyMap<string, Record<string, unknown>>,
    ): boolean => {
        const lp = parseExecDedupIdentity(String(candidateCall.callId || ''));
        if (!lp?.isLegacyExecOnly || baseCallMap.size === 0) { return false; }
        const candMatch = toLegacyMatchableRecord(candidateCall);
        for (const [bId, bCall] of baseCallMap.entries()) {
            if (peerCallMap.has(bId)) { continue; }
            const bp = parseExecDedupIdentity(bId);
            if (!bp || bp.isLegacyExecOnly || bp.execId !== lp.execId) { continue; }
            if (lp.scope !== bp.scope && lp.scope !== '' && bp.scope !== '') { continue; }
            if (typeof bCall.execStepOrdinal === 'number' && bCall.execStepOrdinal > 0) { continue; }
            if (legacyRecordedCallMatchesIncoming(candMatch, toLegacyMatchableRecord(bCall))) {
                return true;
            }
        }
        return false;
    };

    const rawMergedCalls: Array<Record<string, unknown>> = [];
    const seenMergedCallIds = new Set<string>();

    for (const [id, dCall] of diskCallMap.entries()) {
        const lCall = localCallMap.get(id);
        if (lCall) {
            rawMergedCalls.push(chooseRicherRecordedCall(dCall, lCall));
            seenMergedCallIds.add(id);
        } else if (!baseCallMap.has(id) && !isSettledInBaseViaStepKey(dCall, localCallMap)) {
            rawMergedCalls.push(deepClone(dCall));
            seenMergedCallIds.add(id);
        }
    }
    for (const [id, lCall] of localCallMap.entries()) {
        if (seenMergedCallIds.has(id)) { continue; }
        if (!baseCallMap.has(id) && !isSettledInBaseViaStepKey(lCall, diskCallMap)) {
            rawMergedCalls.push(deepClone(lCall));
            seenMergedCallIds.add(id);
        }
    }

    const mergedCalls = collapseCrossVersionLedgerCalls(rawMergedCalls);
    const mergedCallIds = pruneCollapsedLegacyRecordedCallIds(
        mergeCanonicalCallIds(diskBucket.recordedCallIds, localBucket.recordedCallIds, mergedCalls),
        mergedCalls as Array<{ callId: string }>,
    );
    const modelStats: Record<string, Record<string, number>> = {};
    const diskResiduals = computeLegacyBucketResiduals(diskBucket);
    const localResiduals = computeLegacyBucketResiduals(localBucket);
    for (const mk of new Set<string>([...Object.keys(diskResiduals), ...Object.keys(localResiduals)])) {
        const dr = diskResiduals[mk], lr = localResiduals[mk];
        const chosen = dr && lr ? (dr.calls >= lr.calls ? dr : lr) : (dr || lr);
        if (chosen && chosen.calls > 0) {
            modelStats[mk] = { ...chosen, ...mergeCacheWriteSplit(chosen, (chosen === dr ? lr : dr) ?? {}) };
        }
    }
    const fallbackSurf = (typeof localBucket.surface === 'string' && localBucket.surface)
        || (typeof diskBucket.surface === 'string' && diskBucket.surface) || 'unknown';
    const { surfaceBreakdown, dominantSurface, totals } = accumulateCallsIntoModelAndSurface(
        mergedCalls,
        modelStats,
        fallbackSurf,
        Boolean(diskBucket.surfaceBreakdown || localBucket.surfaceBreakdown || diskBucket.surface || localBucket.surface),
    );
    const accountEmail = typeof localBucket.accountEmail === 'string'
        ? localBucket.accountEmail
        : (typeof diskBucket.accountEmail === 'string' ? diskBucket.accountEmail : '');
    const mergedBucket: Record<string, unknown> = {
        accountEmail, ...totals,
        modelStats, recordedCallIds: mergedCallIds, recordedCalls: mergedCalls,
        ...(dominantSurface ? { surface: dominantSurface } : {}),
        ...(Object.keys(surfaceBreakdown).length > 0 ? { surfaceBreakdown } : {}),
    };
    return { ...mergedBucket, ...mergedWorkspaceAttribution(mergedCalls, mergedBucket) };
}

function mergeRecordMap3Way(
    baseMap: Record<string, unknown> | undefined,
    diskMap: Record<string, unknown>,
    localMap: Record<string, unknown>,
    mergeBoth: (b: Record<string, unknown> | undefined, d: Record<string, unknown>, l: Record<string, unknown>, key: string) => unknown,
): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const key of new Set<string>([...Object.keys(diskMap), ...Object.keys(localMap)])) {
        const inDisk = hasOwn(diskMap, key), inLocal = hasOwn(localMap, key), inBase = !!baseMap && hasOwn(baseMap, key);
        const dVal = inDisk ? diskMap[key] : undefined, lVal = inLocal ? localMap[key] : undefined, bVal = inBase ? baseMap![key] : undefined;
        if (inDisk && inLocal && isPlainObject(dVal) && isPlainObject(lVal)) {
            result[key] = mergeBoth(isPlainObject(bVal) ? bVal : undefined, dVal, lVal, key);
        } else if (inDisk && !inLocal) {
            if (!(inBase && deepEqual(bVal, dVal))) { result[key] = deepClone(dVal); }
        } else if (!inDisk && inLocal) {
            if (!(inBase && deepEqual(bVal, lVal))) { result[key] = deepClone(lVal); }
        } else if (inLocal) { result[key] = deepClone(lVal); }
        else if (inDisk) { result[key] = deepClone(dVal); }
    }
    return result;
}

function rebindLedgerOwner(value: unknown, ownerId: string, email: string): unknown {
    if (!isPlainObject(value) || value.version !== 1) { return value; }
    const days = isPlainObject(value.lateDays) ? Object.values(value.lateDays) : [];
    const buckets = [value.accounts, ...days].filter(isPlainObject);
    if (buckets.some(accounts => hasOwn(accounts, ownerId) && hasOwn(accounts, email))) { return value; }
    const matched = buckets.some(accounts => hasOwn(accounts, ownerId))
        || (Array.isArray(value.settled) && value.settled.some(entry => entry?.accountEmail === ownerId));
    return matched ? transformDailyLedgerAccounts(value, owner => owner === ownerId ? email : owner) : value;
}

function mergeLedgerAccountsMap3Way(
    baseAccounts: Record<string, unknown> | undefined,
    diskAccounts: Record<string, unknown>,
    localAccounts: Record<string, unknown>,
): Record<string, unknown> {
    return mergeRecordMap3Way(baseAccounts, diskAccounts, localAccounts, (b, d, l) => mergeLedgerAccountBucket3Way(b, d, l));
}

/** A peer may roll over while this writer is still adding calls to yesterday.
 * Retain identifiable calls added since the common base in the late-day queue. */
function preserveRolloverCalls(
    older: Record<string, unknown>,
    base: Record<string, unknown> | undefined,
    lateDays: Record<string, unknown>,
): void {
    const date = older.dateKey;
    if (typeof date !== 'string') { return; }
    const baseIds = new Set<string>();
    const unclaimedBaseLegacyCalls: Array<LegacyMatchableCall & { callId: string }> = [];
    if (base?.dateKey === date) {
        const rows = [
            ...Object.values(isPlainObject(base.accounts) ? base.accounts : {}),
            ...(Array.isArray(base.settled) ? base.settled : []),
        ];
        for (const row of rows.filter(isPlainObject)) {
            for (const id of extractRecordedCallIdSet(row)) { baseIds.add(id); }
            for (const c of [
                ...(Array.isArray(row.recordedCalls) ? row.recordedCalls.filter(isLedgerRecordedCallObject) : []),
                ...extractSettledCallsFromEntry(row),
            ]) {
                baseIds.add(canonicalLedgerCallId(c.callId as string));
                const p = parseExecDedupIdentity(c.callId as string);
                if (p?.isLegacyExecOnly) {
                    unclaimedBaseLegacyCalls.push(toLegacyMatchableRecord(c));
                }
            }
        }
    }
    const matchesBaseLegacyOnce = (call: Record<string, unknown>): boolean => {
        const p = parseExecDedupIdentity(String(call.callId || ''));
        if (!p || p.isLegacyExecOnly || unclaimedBaseLegacyCalls.length === 0) { return false; }
        if (typeof call.execStepOrdinal === 'number' && call.execStepOrdinal > 0) { return false; }
        const cand = toLegacyMatchableRecord(call);
        const idx = unclaimedBaseLegacyCalls.findIndex(b => {
            const bp = parseExecDedupIdentity(b.callId);
            return Boolean(bp && bp.execId === p.execId && (bp.scope === '' || p.scope === '' || bp.scope === p.scope)
                && legacyRecordedCallMatchesIncoming(b, cand));
        });
        if (idx >= 0) {
            unclaimedBaseLegacyCalls.splice(idx, 1);
            return true;
        }
        return false;
    };
    const pending = isPlainObject(lateDays[date]) ? lateDays[date] : {};
    const add = (email: string, calls: unknown) => {
        if (!Array.isArray(calls)) { return; }
        const extra = calls
            .filter(isLedgerRecordedCallObject)
            .filter(c => !baseIds.has(canonicalLedgerCallId(c.callId as string)) && !matchesBaseLegacyOnce(c));
        if (extra.length === 0) { return; }
        const previous = isPlainObject(pending[email]) ? pending[email] : {};
        pending[email] = mergeLedgerAccountBucket3Way(undefined, previous, { accountEmail: email, recordedCalls: extra });
    };
    if (isPlainObject(older.accounts)) {
        for (const [email, bucket] of Object.entries(older.accounts)) {
            if (isPlainObject(bucket)) { add(email, bucket.recordedCalls); }
        }
    }
    if (Array.isArray(older.settled)) {
        for (const e of older.settled.filter(isPlainObject)) {
            add(typeof e.accountEmail === 'string' ? e.accountEmail : '', e.settledCalls);
        }
    }
    if (Object.keys(pending).length > 0) { lateDays[date] = pending; }
}

/**
 * Semantic 3-way merge for `DailyLedgerState`:
 * - Union-deduplicates `recordedCallIds` & 3-way merges `recordedCalls` per account,
 *   then recomputes daily totals / `modelStats` / `surfaceBreakdown` / cost aggregates
 *   so concurrent App + IDE writes never drop calls.
 * - Deduplicates `settled` entries semantically (±60s drift) via `mergeSettledEntries`.
 * - Semantically merges optional `lateDays` cross-midnight buckets when present.
 */
export function mergeDailyLedgerState3Way(
    base: Record<string, unknown> | undefined,
    disk: Record<string, unknown>,
    local: Record<string, unknown>,
): Record<string, unknown> {
    const diskDate = typeof disk.dateKey === 'string' ? disk.dateKey : '';
    const localDate = typeof local.dateKey === 'string' ? local.dateKey : '';
    if (diskDate && localDate && diskDate !== localDate) {
        const winner = deepClone(localDate > diskDate ? local : disk);
        const mergedLate = mergeLateDaysMap3Way(
            isPlainObject(base?.lateDays) ? base.lateDays : undefined,
            isPlainObject(disk.lateDays) ? disk.lateDays : {},
            isPlainObject(local.lateDays) ? local.lateDays : {},
        );
        preserveRolloverCalls(localDate > diskDate ? disk : local, base, mergedLate);
        if (Object.keys(mergedLate).length > 0) { winner.lateDays = mergedLate; }
        else { delete winner.lateDays; }
        return winner;
    }

    const merged = mergePlainObjects3Way(base, disk, local, 0);

    if (isPlainObject(disk.accounts) && isPlainObject(local.accounts)) {
        merged.accounts = mergeLedgerAccountsMap3Way(
            isPlainObject(base?.accounts) ? base.accounts : undefined,
            disk.accounts,
            local.accounts,
        );
    }

    if (Array.isArray(disk.settled) && Array.isArray(local.settled)) {
        merged.settled = mergeSettledEntries(disk.settled, local.settled);
    } else if (Array.isArray(disk.settled)) {
        merged.settled = deepClone(disk.settled);
    } else if (Array.isArray(local.settled)) {
        merged.settled = deepClone(local.settled);
    }

    // A call first observed after the shared base may already have settled on
    // the other host (including cross-version v1.18.3 bare `exec:` <-> v1.18.4 `exec:|step:` Call #1).
    // Keep its dedup ID in `settled` (enriching any partial settled snapshot with finalized active
    // tokens/cost/telemetry via `chooseRicherRecordedCall` first — #R3.9) while never counting it as active too.
    if (Array.isArray(merged.settled) && isPlainObject(merged.accounts)) {
        interface SettledCallUpgradeRef {
            entryIdx: number;
            callIdx: number;
            matchable: LegacyMatchableCall & { callId: string } & Record<string, unknown>;
            claimedLegacy: boolean;
        }
        interface SettledEntryUpgradeState {
            entry: Record<string, unknown>;
            origCalls: Array<Record<string, unknown>>;
            workingCalls: Array<Record<string, unknown>>;
            dirty: boolean;
        }
        const rebuildSettledEntryAfterCallUpgrades = (
            entry: Record<string, unknown>,
            origCalls: Array<Record<string, unknown>>,
            upgradedCallsRaw: Array<Record<string, unknown>>,
        ): Record<string, unknown> => {
            const mergedCalls = collapseCrossVersionLedgerCalls(upgradedCallsRaw);
            const modelStats: Record<string, Record<string, number>> = {};
            const residuals = computeLegacyModelResiduals(entry, origCalls);
            for (const [mk, r] of Object.entries(residuals)) {
                if (r.calls > 0) { modelStats[mk] = { ...r }; }
            }
            const fallbackSurf = (typeof entry.surface === 'string' && entry.surface) || 'unknown';
            const { surfaceBreakdown, dominantSurface, totals, hasSurface } = accumulateCallsIntoModelAndSurface(
                mergedCalls,
                modelStats,
                fallbackSurf,
                Boolean(entry.surfaceBreakdown || entry.surface),
            );
            if (isPlainObject(entry.surfaceBreakdown) && origCalls.length < toFiniteNumber(entry.totalCalls, 0)) {
                const origSb = buildSurfaceSummaryFromCalls(origCalls, fallbackSurf, hasSurface).surfaceBreakdown;
                for (const [surf, rawSb] of Object.entries(entry.surfaceBreakdown)) {
                    if (!isPlainObject(rawSb)) { continue; }
                    const baseSb = origSb[surf] ?? emptySurfaceStatsObj();
                    const remCalls = Math.max(0, toFiniteNumber(rawSb.calls, 0) - baseSb.calls);
                    if (remCalls <= 0) { continue; }
                    const targetSb = surfaceBreakdown[surf] ??= emptySurfaceStatsObj();
                    addCacheWriteSplit(targetSb, residualSplit(rawSb, baseSb));
                    for (const k of SURFACE_STAT_KEYS) {
                        targetSb[k] += k === 'calls' ? remCalls : Math.max(0, toFiniteNumber(rawSb[k], 0) - baseSb[k]);
                    }
                }
            }
            const { modelCalls, modelTelemetry } = buildModelCallsAndTelemetry(modelStats);
            const mergedCallIds = pruneCollapsedLegacyRecordedCallIds(
                mergeCanonicalCallIds(entry.recordedCallIds, undefined, mergedCalls),
                mergedCalls as Array<{ callId: string }>,
            );
            const poolModelLabels = unionStringArrayCaseInsensitive(entry.poolModelLabels, Object.keys(modelStats));
            const updatedEntry: Record<string, unknown> = {
                ...deepClone(entry),
                poolModelLabels,
                ...totals,
                modelCalls,
                modelStats,
                settledCalls: mergedCalls,
                ...(mergedCallIds.length > 0 ? { recordedCallIds: mergedCallIds } : {}),
            };
            if (Object.keys(modelTelemetry).length > 0) {
                updatedEntry.modelTelemetry = modelTelemetry;
            } else {
                delete updatedEntry.modelTelemetry;
            }
            if (dominantSurface) {
                updatedEntry.surface = dominantSurface;
            }
            if (Object.keys(surfaceBreakdown).length > 0) {
                updatedEntry.surfaceBreakdown = surfaceBreakdown;
            }
            return { ...updatedEntry, ...mergedWorkspaceAttribution(mergedCalls, updatedEntry) };
        };

        const settledByAccount = new Map<string, Set<string>>();
        const settledEntryStateByIdx = new Map<number, SettledEntryUpgradeState>();
        const settledCallRefsByAccount = new Map<string, SettledCallUpgradeRef[]>();
        const settledCallRefsByAccountAndCanon = new Map<string, Map<string, SettledCallUpgradeRef>>();
        const idOnlySettledLegacyByAccount = new Map<string, Array<{
            entry: Record<string, unknown>;
            scope: string;
            execId: string;
            groupKey: string;
            cutoffMs?: number;
        }>>();
        for (let entryIdx = 0; entryIdx < merged.settled.length; entryIdx++) {
            const rawEntry = merged.settled[entryIdx];
            if (!isPlainObject(rawEntry)) { continue; }
            const entry = rawEntry;
            const account = typeof entry.accountEmail === 'string' ? entry.accountEmail : '';
            const ids = settledByAccount.get(account) ?? new Set<string>();
            for (const id of extractRecordedCallIdSet(entry)) { ids.add(id); }
            settledByAccount.set(account, ids);
            const extractedCalls = extractSettledCallsFromEntry(entry);
            settledEntryStateByIdx.set(entryIdx, {
                entry,
                origCalls: extractedCalls,
                workingCalls: extractedCalls.map(sc => deepClone(sc)),
                dirty: false,
            });
            const sRefs = settledCallRefsByAccount.get(account) ?? [];
            const canonMap = settledCallRefsByAccountAndCanon.get(account) ?? new Map<string, SettledCallUpgradeRef>();
            for (let callIdx = 0; callIdx < extractedCalls.length; callIdx++) {
                const sc = extractedCalls[callIdx];
                const matchable = toLegacyMatchableRecord(sc);
                const ref: SettledCallUpgradeRef = {
                    entryIdx,
                    callIdx,
                    matchable,
                    claimedLegacy: false,
                };
                sRefs.push(ref);
                const canonSc = canonicalLedgerCallId(matchable.callId);
                if (canonSc && !canonMap.has(canonSc)) {
                    canonMap.set(canonSc, ref);
                }
            }
            settledCallRefsByAccount.set(account, sRefs);
            settledCallRefsByAccountAndCanon.set(account, canonMap);

            // Index bare `exec:<id>` IDs in `entry.recordedCallIds` per ID whenever that `rid` lacks
            // a matching detail row in `extractedCalls` and has no step-qualified sibling (#8d / #39.7).
            if (Array.isArray(entry.recordedCallIds)) {
                const detailedLegacyGroups = new Set<string>();
                const detailedStepGroups = new Set<string>();
                const detailedCanonIds = new Set<string>();
                for (const sc of extractedCalls) {
                    const scId = typeof sc.callId === 'string' ? sc.callId : '';
                    if (!scId) { continue; }
                    detailedCanonIds.add(canonicalLedgerCallId(scId));
                    const sp = parseExecDedupIdentity(scId);
                    if (!sp) { continue; }
                    if (sp.isLegacyExecOnly) { detailedLegacyGroups.add(sp.groupKey); }
                    else { detailedStepGroups.add(sp.groupKey); }
                }
                const localStepGroups = new Set<string>(detailedStepGroups);
                for (const rid of entry.recordedCallIds) {
                    const p = parseExecDedupIdentity(typeof rid === 'string' ? rid : '');
                    if (p && !p.isLegacyExecOnly) { localStepGroups.add(p.groupKey); }
                }
                const cutoffMs = typeof entry.settledCutoffTime === 'number' && Number.isFinite(entry.settledCutoffTime)
                    ? entry.settledCutoffTime
                    : undefined;
                for (const rid of entry.recordedCallIds) {
                    if (typeof rid !== 'string' || !rid) { continue; }
                    const canonRid = canonicalLedgerCallId(rid);
                    if (detailedCanonIds.has(canonRid)) { continue; }
                    const p = parseExecDedupIdentity(rid);
                    if (p?.isLegacyExecOnly && !detailedLegacyGroups.has(p.groupKey) && !localStepGroups.has(p.groupKey)) {
                        const list = idOnlySettledLegacyByAccount.get(account) ?? [];
                        list.push({ entry, scope: p.scope, execId: p.execId, groupKey: p.groupKey, cutoffMs });
                        idOnlySettledLegacyByAccount.set(account, list);
                    }
                }
            }
        }
        const upgradeSettledRef = (
            ref: SettledCallUpgradeRef,
            activeCall: Record<string, unknown>,
            preferCallId?: string,
        ): void => {
            const st = settledEntryStateByIdx.get(ref.entryIdx);
            if (!st) { return; }
            const prev = st.workingCalls[ref.callIdx];
            const upgraded = chooseRicherRecordedCall(prev, activeCall);
            if (preferCallId) {
                upgraded.callId = preferCallId;
            }
            if (!deepEqual(upgraded, prev)) {
                st.workingCalls[ref.callIdx] = upgraded;
                ref.matchable = toLegacyMatchableRecord(upgraded);
                st.dirty = true;
            }
        };
        const extractStepAnchor = (canonId: string): number | null => {
            let dec = canonId;
            try { dec = decodeURIComponent(canonId); } catch { /* ignore */ }
            const m = dec.match(/\|step:(\d+)(?:\||$)/);
            return m ? Number(m[1]) : null;
        };
        const scopesMatch = (a: string, b: string) => a === '' || b === '' || a === b;
        const minAnchorsOf = (calls: unknown[]) => {
            const m = new Map<string, number>();
            for (const rc of calls) {
                if (!isLedgerRecordedCallObject(rc)) { continue; }
                const canon = canonicalLedgerCallId(rc.callId as string), p = parseExecDedupIdentity(canon);
                const anc = p && !p.isLegacyExecOnly ? extractStepAnchor(canon) : null;
                if (p && anc !== null && (m.get(p.execId) === undefined || anc < m.get(p.execId)!)) { m.set(p.execId, anc); }
            }
            return m;
        };
        const findStepRef = (stepRefs: SettledCallUpgradeRef[], p: { execId: string; scope: string }, cand: LegacyMatchableCall) =>
            stepRefs.find(ref => {
                const sc = ref.matchable, sp = parseExecDedupIdentity(sc.callId);
                return Boolean(sp && sp.execId === p.execId && scopesMatch(p.scope, sp.scope)
                    && !(typeof sc.execStepOrdinal === 'number' && sc.execStepOrdinal > 0) && legacyRecordedCallMatchesIncoming(cand, sc));
            });
        for (const [email, ids] of settledByAccount.entries()) {
            if (!ids.size) { continue; }
            const peerRawCalls: Record<string, unknown>[] = [];
            for (const srcAccts of [disk.accounts, local.accounts]) {
                const srcBucket = isPlainObject(srcAccts) ? srcAccts[email] : null;
                if (isPlainObject(srcBucket) && Array.isArray(srcBucket.recordedCalls)) {
                    peerRawCalls.push(...srcBucket.recordedCalls.filter(isLedgerRecordedCallObject));
                }
            }
            if (!peerRawCalls.length) { continue; }
            const canonRefMap = settledCallRefsByAccountAndCanon.get(email);
            const settledRefs = settledCallRefsByAccount.get(email) ?? [];
            const settledStepRefs = settledRefs.filter(ref => { const p = parseExecDedupIdentity(ref.matchable.callId); return Boolean(p && !p.isLegacyExecOnly); });
            const peerMinStepAnchorByExec = minAnchorsOf(peerRawCalls);
            for (const rc of peerRawCalls) {
                const canon = canonicalLedgerCallId(rc.callId as string), exactRef = canonRefMap?.get(canon);
                if (exactRef) { upgradeSettledRef(exactRef, rc); continue; }
                const p = parseExecDedupIdentity(canon);
                if (!p) { continue; }
                const cand = toLegacyMatchableRecord(rc);
                if (p.isLegacyExecOnly) {
                    const matchedStepRef = findStepRef(settledStepRefs, p, cand);
                    if (matchedStepRef) { upgradeSettledRef(matchedStepRef, rc, matchedStepRef.matchable.callId); }
                } else {
                    const ord = typeof rc.execStepOrdinal === 'number' ? rc.execStepOrdinal : undefined;
                    const stepAnc = extractStepAnchor(canon), minAnc = peerMinStepAnchorByExec.get(p.execId);
                    if ((ord === undefined || ord === 0) && (stepAnc === null || minAnc === undefined || stepAnc <= minAnc)) {
                        const legacyRef = settledRefs.find(ref => {
                            if (ref.claimedLegacy || !isLegacyExecOnlyDedupId(ref.matchable.callId)) { return false; }
                            const sp = parseExecDedupIdentity(ref.matchable.callId);
                            return Boolean(sp && sp.execId === p.execId && scopesMatch(p.scope, sp.scope) && legacyRecordedCallMatchesIncoming(ref.matchable, cand));
                        });
                        if (legacyRef) {
                            legacyRef.claimedLegacy = true;
                            upgradeSettledRef(legacyRef, rc, String(rc.callId));
                            canonRefMap?.set(canon, legacyRef);
                            ids.add(canon);
                        }
                    }
                }
            }
        }
        for (const [email, bucket] of Object.entries(merged.accounts)) {
            const ids = settledByAccount.get(email);
            if (!ids?.size || !isPlainObject(bucket) || !Array.isArray(bucket.recordedCalls)) { continue; }
            const toRemove = new Set<string>(ids);
            const settledRefs = settledCallRefsByAccount.get(email) ?? [], canonRefMap = settledCallRefsByAccountAndCanon.get(email);
            const unclaimedSettledLegacy = settledRefs.filter(ref => !ref.claimedLegacy && isLegacyExecOnlyDedupId(ref.matchable.callId));
            const unclaimedIdOnlySettled = idOnlySettledLegacyByAccount.get(email) ?? [];
            const settledStepRefs = settledRefs.filter(ref => { const p = parseExecDedupIdentity(ref.matchable.callId); return Boolean(p && !p.isLegacyExecOnly); });
            const minStepAnchorByExec = minAnchorsOf(bucket.recordedCalls);
            for (const c of bucket.recordedCalls) {
                if (!isLedgerRecordedCallObject(c)) { continue; }
                const canon = canonicalLedgerCallId(c.callId as string), exactRef = canonRefMap?.get(canon);
                if (exactRef) { upgradeSettledRef(exactRef, c); }
                if (toRemove.has(canon)) { continue; }
                const p = parseExecDedupIdentity(canon);
                if (!p) { continue; }
                const cand = toLegacyMatchableRecord(c);
                if (p.isLegacyExecOnly) {
                    const matchedStepRef = findStepRef(settledStepRefs, p, cand);
                    if (matchedStepRef) { upgradeSettledRef(matchedStepRef, c, matchedStepRef.matchable.callId); }
                    const hasDetailedStepForExec = settledStepRefs.some(ref => { const sp = parseExecDedupIdentity(ref.matchable.callId); return Boolean(sp && sp.execId === p.execId && scopesMatch(p.scope, sp.scope)); });
                    const matchedAggregateStepId = !hasDetailedStepForExec && [...ids].some(sid => { const sp = parseExecDedupIdentity(sid); return Boolean(sp && !sp.isLegacyExecOnly && sp.execId === p.execId && scopesMatch(p.scope, sp.scope)); });
                    if (matchedStepRef || matchedAggregateStepId) { toRemove.add(canon); }
                } else {
                    const ord = typeof c.execStepOrdinal === 'number' ? c.execStepOrdinal : undefined;
                    const stepAnc = extractStepAnchor(canon), minAnc = minStepAnchorByExec.get(p.execId);
                    if ((ord !== undefined && ord !== 0) || (stepAnc !== null && minAnc !== undefined && stepAnc > minAnc)) { continue; }
                    const idx = unclaimedSettledLegacy.findIndex(ref => {
                        const sc = ref.matchable, sp = parseExecDedupIdentity(sc.callId);
                        return Boolean(sp && sp.execId === p.execId && scopesMatch(p.scope, sp.scope) && legacyRecordedCallMatchesIncoming(sc, cand));
                    });
                    if (idx >= 0) {
                        const [claimedRef] = unclaimedSettledLegacy.splice(idx, 1);
                        claimedRef.claimedLegacy = true;
                        upgradeSettledRef(claimedRef, c, String(c.callId));
                        canonRefMap?.set(canon, claimedRef);
                        ids.add(canon);
                        toRemove.add(canon);
                    } else if (unclaimedIdOnlySettled.length > 0) {
                        const rawCreatedMs = typeof c.createdAtMs === 'number' && Number.isFinite(c.createdAtMs) && c.createdAtMs > 0 ? c.createdAtMs : (typeof c.createdAt === 'string' && c.createdAt.trim() ? Date.parse(c.createdAt) : NaN);
                        const idIdx = unclaimedIdOnlySettled.findIndex(item => item.execId === p.execId && scopesMatch(p.scope, item.scope) && (item.cutoffMs === undefined || !Number.isFinite(rawCreatedMs) || rawCreatedMs <= item.cutoffMs));
                        if (idIdx >= 0) {
                            const [claimed] = unclaimedIdOnlySettled.splice(idIdx, 1);
                            if (Array.isArray(claimed.entry.recordedCallIds)) { claimed.entry.recordedCallIds = pruneSupersededBareExecIds([...(claimed.entry.recordedCallIds as string[]), canon]); }
                            ids.add(canon);
                            toRemove.add(canon);
                        }
                    }
                }
            }
            if (bucket.recordedCalls.some(c => isLedgerRecordedCallObject(c) && toRemove.has(canonicalLedgerCallId(c.callId as string)))) {
                merged.accounts[email] = mergeLedgerAccountBucket3Way(undefined, bucket, bucket, toRemove);
            }
        }
        for (const [entryIdx, st] of settledEntryStateByIdx.entries()) {
            if (st.dirty) {
                merged.settled[entryIdx] = rebuildSettledEntryAfterCallUpgrades(st.entry, st.origCalls, st.workingCalls);
            }
        }
    }

    if (isPlainObject(disk.lateDays) || isPlainObject(local.lateDays)) {
        const mergedLate = mergeLateDaysMap3Way(
            isPlainObject(base?.lateDays) ? base.lateDays : undefined,
            isPlainObject(disk.lateDays) ? disk.lateDays : {},
            isPlainObject(local.lateDays) ? local.lateDays : {},
        );
        if (Object.keys(mergedLate).length > 0) {
            merged.lateDays = mergedLate;
        } else {
            delete merged.lateDays;
        }
    }

    return merged;
}

function mergeLateDaysMap3Way(
    baseLate: Record<string, unknown> | undefined,
    diskLate: Record<string, unknown>,
    localLate: Record<string, unknown>,
): Record<string, unknown> {
    const clean = (m: Record<string, unknown>) => Object.fromEntries(Object.entries(m).filter(([, v]) => isPlainObject(v)));
    const raw = mergeRecordMap3Way(baseLate ? clean(baseLate) : undefined, clean(diskLate), clean(localLate), (b, d, l) => mergeLedgerAccountsMap3Way(b, d, l));
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => isPlainObject(v) && Object.keys(v).length > 0));
}

function mergeQuotaPoolHistory3Way(
    basePool: Record<string, unknown> | undefined,
    diskPool: Record<string, unknown>,
    localPool: Record<string, unknown>,
    poolKey: string,
): Record<string, unknown> {
    if (basePool && deepEqual(basePool, localPool)) {
        return deepClone(diskPool);
    }
    if (basePool && deepEqual(basePool, diskPool)) {
        return deepClone(localPool);
    }

    const optPosNum = (v: unknown): number | null =>
        typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : null;
    const maxOptNum = (a: number | null, b: number | null): number | null => {
        if (a === null) { return b; }
        if (b === null) { return a; }
        return Math.max(a, b);
    };

    const diskReset = optPosNum(diskPool.lastResetTimeMs);
    const localReset = optPosNum(localPool.lastResetTimeMs);
    const diskRecovered = optPosNum(diskPool.recoveredAtMs);
    const localRecovered = optPosNum(localPool.recoveredAtMs);
    const diskLastObs = optPosNum(diskPool.lastObservedAtMs);
    const localLastObs = optPosNum(localPool.lastObservedAtMs);

    const extractSamples = (pool: Record<string, unknown>): Array<{ remainingFraction: number; timestampMs: number; resetTimeMs: number | null }> => {
        if (!Array.isArray(pool.samples)) { return []; }
        const out: Array<{ remainingFraction: number; timestampMs: number; resetTimeMs: number | null }> = [];
        for (const s of pool.samples) {
            if (!isPlainObject(s)) { continue; }
            if (typeof s.remainingFraction !== 'number' || !Number.isFinite(s.remainingFraction)) { continue; }
            if (typeof s.timestampMs !== 'number' || !Number.isFinite(s.timestampMs) || s.timestampMs < 0) { continue; }
            out.push({
                remainingFraction: Math.min(1, Math.max(0, s.remainingFraction)),
                timestampMs: Math.round(s.timestampMs),
                resetTimeMs: optPosNum(s.resetTimeMs),
            });
        }
        return out;
    };

    const diskSamples = extractSamples(diskPool);
    const localSamples = extractSamples(localPool);

    let chosenSamples: Array<{ remainingFraction: number; timestampMs: number; resetTimeMs: number | null }>;
    // If one side rolled forward into a newer reset cycle (> 60s newer resetTimeMs), keep the newer cycle's samples.
    if (diskReset !== null && localReset !== null && (diskReset - localReset) > QUOTA_RUNWAY_RESET_SHIFT_TOLERANCE_MS) {
        chosenSamples = diskSamples;
    } else if (diskReset !== null && localReset !== null && (localReset - diskReset) > QUOTA_RUNWAY_RESET_SHIFT_TOLERANCE_MS) {
        chosenSamples = localSamples;
    } else {
        const byTs = new Map<number, { remainingFraction: number; timestampMs: number; resetTimeMs: number | null }>();
        for (const s of diskSamples) {
            byTs.set(s.timestampMs, s);
        }
        for (const s of localSamples) {
            const existing = byTs.get(s.timestampMs);
            if (!existing) {
                byTs.set(s.timestampMs, s);
            } else {
                byTs.set(s.timestampMs, {
                    remainingFraction: Math.min(existing.remainingFraction, s.remainingFraction),
                    timestampMs: s.timestampMs,
                    resetTimeMs: maxOptNum(existing.resetTimeMs, s.resetTimeMs),
                });
            }
        }
        const effectiveRecovered = maxOptNum(diskRecovered, localRecovered);
        chosenSamples = [...byTs.values()]
            .filter(s => effectiveRecovered === null || s.timestampMs >= effectiveRecovered)
            .sort((a, b) => a.timestampMs - b.timestampMs);
        if (chosenSamples.length === 0) {
            chosenSamples = [...byTs.values()].sort((a, b) => a.timestampMs - b.timestampMs);
        }
    }

    if (chosenSamples.length > QUOTA_RUNWAY_MAX_SAMPLES) {
        chosenSamples = chosenSamples.slice(chosenSamples.length - QUOTA_RUNWAY_MAX_SAMPLES);
    }

    const latestSampleTs = chosenSamples.length > 0 ? chosenSamples[chosenSamples.length - 1].timestampMs : null;
    return {
        poolKey: rollingPoolName(poolKey),
        samples: chosenSamples,
        lastObservedAtMs: maxOptNum(maxOptNum(diskLastObs, localLastObs), latestSampleTs),
        lastResetTimeMs: maxOptNum(diskReset, localReset),
        recoveredAtMs: maxOptNum(diskRecovered, localRecovered),
    };
}

/**
 * Semantic 3-way merge for `SerializedQuotaRunwayState` so concurrent App + IDE
 * quota observations merge their sample timelines without clobbering each other.
 */
export function mergeQuotaRunwayState3Way(
    base: Record<string, unknown> | undefined,
    disk: Record<string, unknown>,
    local: Record<string, unknown>,
): Record<string, unknown> {
    const mergedPools = mergeRecordMap3Way(
        isPlainObject(base?.pools) ? base.pools : undefined,
        isPlainObject(disk.pools) ? disk.pools : {},
        isPlainObject(local.pools) ? local.pools : {},
        (b, d, l, poolKey) => mergeQuotaPoolHistory3Way(b, d, l, poolKey),
    );

    const weeklyBuckets = mergeQuotaRunwayWeeklyBuckets3Way(
        isPlainObject(base?.weeklyBuckets) ? base.weeklyBuckets : undefined,
        isPlainObject(disk.weeklyBuckets) ? disk.weeklyBuckets : {},
        isPlainObject(local.weeklyBuckets) ? local.weeklyBuckets : {},
    );
    return {
        version: 1,
        pools: mergedPools,
        ...(Object.keys(weeklyBuckets).length > 0 ? { weeklyBuckets } : {}),
    };
}

function collectCycleCallIdSet(cycle: Record<string, unknown>): Set<string> {
    const out = new Set<string>();
    if (Array.isArray(cycle.recordedCallIds)) {
        for (const id of cycle.recordedCallIds) {
            if (typeof id === 'string' && id) { out.add(canonicalLedgerCallId(id)); }
        }
    }
    if (isPlainObject(cycle.lateMergedCalls)) {
        for (const [key, val] of Object.entries(cycle.lateMergedCalls)) {
            if (key) { out.add(canonicalLedgerCallId(key)); }
            if (isPlainObject(val) && typeof val.callId === 'string' && val.callId) {
                out.add(canonicalLedgerCallId(val.callId));
            }
        }
    }
    return out;
}

function cycleActivityScore(cycle: Record<string, unknown>): number {
    return toFiniteNumber(cycle.totalReasoning, 0)
        + toFiniteNumber(cycle.totalToolCalls, 0)
        + toFiniteNumber(cycle.estSteps, 0);
}

function cycleBaseCallCount(cycle: Record<string, unknown>): number {
    const total = toFiniteNumber(cycle.gmTotalCalls, 0);
    const lateCount = isPlainObject(cycle.lateMergedCalls) ? Object.keys(cycle.lateMergedCalls).length : 0;
    return Math.max(0, total - lateCount);
}

function isCliOnlyDailyCycle(cycle: Record<string, unknown>): boolean {
    const surfaces = new Set<string>();
    if (isPlainObject(cycle.surfaceBreakdown)) {
        for (const [k, v] of Object.entries(cycle.surfaceBreakdown)) {
            if (!isPlainObject(v)) { continue; }
            const active = toFiniteNumber(v.calls, 0) > 0
                || toFiniteNumber(v.inputTokens, 0) > 0
                || toFiniteNumber(v.outputTokens, 0) > 0
                || toFiniteNumber(v.cacheReadTokens, 0) > 0;
            if (active && k && k !== 'unknown') {
                surfaces.add(k.toLowerCase());
            }
        }
    }
    if (surfaces.size === 0 && typeof cycle.surface === 'string') {
        const norm = cycle.surface.trim().toLowerCase();
        if (norm && norm !== 'unknown') {
            surfaces.add(norm);
        }
    }
    return surfaces.size === 1 && surfaces.has('cli');
}

function findPrimaryNonCliCycleIndex(cycles: Record<string, unknown>[]): number {
    const idx = cycles.findIndex(c => !isCliOnlyDailyCycle(c));
    return idx >= 0 ? idx : 0;
}

function mergeDailyStoreRecord3Way(
    baseRec: Record<string, unknown> | undefined,
    diskRec: Record<string, unknown>,
    localRec: Record<string, unknown>,
): Record<string, unknown> {
    if (baseRec && deepEqual(baseRec, localRec)) { return deepClone(diskRec); }
    if (baseRec && deepEqual(baseRec, diskRec)) { return deepClone(localRec); }

    const diskCycles = Array.isArray(diskRec.cycles) ? diskRec.cycles.filter(isPlainObject) : [];
    const localCycles = Array.isArray(localRec.cycles) ? localRec.cycles.filter(isPlainObject) : [];
    if (diskCycles.length === 0) { return deepClone(localRec); }
    if (localCycles.length === 0) { return deepClone(diskRec); }

    const diskPrimary = diskCycles[findPrimaryNonCliCycleIndex(diskCycles)];
    const localPrimary = localCycles[findPrimaryNonCliCycleIndex(localCycles)];
    const diskBaseScore = cycleBaseCallCount(diskPrimary) * 1e6 + cycleActivityScore(diskPrimary);
    const localBaseScore = cycleBaseCallCount(localPrimary) * 1e6 + cycleActivityScore(localPrimary);

    const winnerRec = deepClone(localBaseScore > diskBaseScore ? localRec : diskRec);
    const otherRec = localBaseScore > diskBaseScore ? diskRec : localRec;
    const winnerCycles = Array.isArray(winnerRec.cycles) ? winnerRec.cycles.filter(isPlainObject) : [];
    const otherCycles = Array.isArray(otherRec.cycles) ? otherRec.cycles.filter(isPlainObject) : [];
    if (winnerCycles.length === 0 || otherCycles.length === 0) {
        return winnerRec;
    }

    const targetCycle = winnerCycles[findPrimaryNonCliCycleIndex(winnerCycles)];
    const otherPrimaryCycle = otherCycles[findPrimaryNonCliCycleIndex(otherCycles)];
    // Preserve activity if winner had zero activity and other side had nonzero activity
    if (cycleActivityScore(targetCycle) === 0 && cycleActivityScore(otherPrimaryCycle) > 0) {
        for (const k of ['totalReasoning', 'totalToolCalls', 'totalErrors', 'totalInputTokens', 'totalOutputTokens', 'estSteps'] as const) {
            targetCycle[k] = otherPrimaryCycle[k];
        }
        targetCycle.modelNames = deepClone(otherPrimaryCycle.modelNames);
        if (otherPrimaryCycle.modelStats !== undefined) {
            targetCycle.modelStats = deepClone(otherPrimaryCycle.modelStats);
        }
    }

    const knownIds = new Set<string>();
    for (const c of winnerCycles) {
        for (const id of collectCycleCallIdSet(c)) {
            knownIds.add(id);
        }
    }

    // If winner is an un-indexed legacy full-day rollup (no recordedCallIds) that already covers
    // >= otherPrimaryCycle's total calls, avoid re-adding un-dedupable late backfill calls onto it.
    if (
        knownIds.size === 0
        && !Array.isArray(targetCycle.recordedCallIds)
        && cycleBaseCallCount(targetCycle) >= toFiniteNumber(otherPrimaryCycle.gmTotalCalls, 0)
    ) {
        return winnerRec;
    }

    // Use the same merge as a direct late write so project, surface, cost and
    // legacy GM totals survive a concurrent flush with exactly the same semantics.
    const lateCalls: DailyMergedLateCall[] = [];
    for (const oc of otherCycles) {
        if (!isPlainObject(oc.lateMergedCalls)) { continue; }
        for (const [key, rawCall] of Object.entries(oc.lateMergedCalls)) {
            if (!isPlainObject(rawCall)) { continue; }
            const id = typeof rawCall.callId === 'string' && rawCall.callId ? rawCall.callId : key;
            if (!id || knownIds.has(canonicalLedgerCallId(id))) { continue; }
            lateCalls.push({
                ...rawCall,
                callId: id,
                modelKey: typeof rawCall.modelKey === 'string' ? rawCall.modelKey : '',
                modelId: typeof rawCall.modelId === 'string' ? rawCall.modelId : '',
            } as DailyMergedLateCall);
        }
    }
    if (lateCalls.length > 0) {
        const { cycle } = mergeLateCallsIntoCycle(targetCycle as unknown as DailyCycleEntry, lateCalls, {
            externalSeenIds: knownIds,
        });
        Object.assign(targetCycle, cycle);
    }

    return winnerRec;
}

/**
 * Semantic 3-way merge for `DailyStoreState`:
 * Preserves existing archived activity & calls while idempotently union-merging concurrent
 * App + IDE late-call merges by durable canonical logical call ID.
 */
export function mergeDailyStoreState3Way(
    base: Record<string, unknown> | undefined,
    disk: Record<string, unknown>,
    local: Record<string, unknown>,
): Record<string, unknown> {
    return {
        version: 1,
        records: mergeRecordMap3Way(
            isPlainObject(base?.records) ? base!.records as Record<string, unknown> : undefined,
            isPlainObject(disk.records) ? disk.records as Record<string, unknown> : {},
            isPlainObject(local.records) ? local.records as Record<string, unknown> : {},
            (b, d, l) => mergeDailyStoreRecord3Way(b, d, l),
        ),
    };
}

function mergeQuotaRunwayWeeklyBuckets3Way(
    base: Record<string, unknown> | undefined,
    disk: Record<string, unknown>,
    local: Record<string, unknown>,
): Record<string, unknown> {
    const diskWeekly = { ...disk };
    const localWeekly = { ...local };
    if (base) {
        for (const [key, original] of Object.entries(base)) {
            if (!hasOwn(localWeekly, key) && deepEqual(diskWeekly[key], original)) { delete diskWeekly[key]; }
            if (!hasOwn(diskWeekly, key) && deepEqual(localWeekly[key], original)) { delete localWeekly[key]; }
        }
    }
    const weekly = QuotaRunwayTracker.deserialize({ weeklyBuckets: diskWeekly });
    weekly.mergeFrom(QuotaRunwayTracker.deserialize({ weeklyBuckets: localWeekly }));
    return (weekly.serialize().weeklyBuckets ?? {}) as Record<string, unknown>;
}

function mergeCachedModelConfigs3Way(base: unknown, committed: unknown[], incoming: unknown[]): unknown[] {
    const merged = deepClone(mergeLegacyDelta(committed, base, incoming) as unknown[]);
    const byModel = (a: unknown) => new Map((Array.isArray(a) ? a : []).filter(isPlainObject).map(x => [String(x.model ?? ''), x]));
    const bM = byModel(base), cM = byModel(committed), iM = byModel(incoming);
    for (const item of merged) {
        if (!isPlainObject(item) || typeof item.model !== 'string') { continue; }
        const cQ = cM.get(item.model)?.quotaInfo, iQ = iM.get(item.model)?.quotaInfo, bQ = bM.get(item.model)?.quotaInfo;
        if (!isPlainObject(cQ) || !isPlainObject(iQ) || (isPlainObject(bQ) && (deepEqual(bQ, cQ) || deepEqual(bQ, iQ)))) { continue; }
        const cR = Date.parse(String(cQ.resetTime ?? '')), iR = Date.parse(String(iQ.resetTime ?? ''));
        if (Number.isFinite(cR) && Number.isFinite(iR) && Math.abs(cR - iR) > QUOTA_RUNWAY_RESET_SHIFT_TOLERANCE_MS) {
            item.quotaInfo = deepClone(iR > cR ? iQ : cQ);
        } else if (typeof cQ.remainingFraction === 'number' && typeof iQ.remainingFraction === 'number' && cQ.remainingFraction !== iQ.remainingFraction) {
            item.quotaInfo = deepClone(iQ.remainingFraction < cQ.remainingFraction ? iQ : cQ);
        }
    }
    return merged;
}

function mergeQuotaHistoryLossless(committed: unknown[], incoming: unknown[], maxHistory = 20): unknown[] {
    if (!committed.every(isPlainObject) || !incoming.every(isPlainObject)) { return mergeLegacyDelta(committed, undefined, incoming) as unknown[]; }
    const ts = (s: Record<string, unknown>) => { const t = Date.parse(String(s.endTime ?? s.startTime ?? '')); return Number.isFinite(t) ? t : -Infinity; };
    const rank = (s: Record<string, unknown>) => (s.completed === true ? 1e9 : 0) + (Array.isArray(s.snapshots) ? s.snapshots.length * 1e4 : 0) + (Number.isFinite(ts(s)) ? ts(s) / 1e6 : 0);
    const byKey = new Map<string, Record<string, unknown>>();
    for (const raw of [...committed, ...incoming]) {
        const id = typeof raw.id === 'string' && raw.id.trim() ? `i:${raw.id.trim()}`
            : `c:${String(raw.accountEmail ?? '')}|${String(raw.modelId ?? '')}|${String(raw.cycleResetTime ?? raw.startTime ?? '')}`;
        const prev = byKey.get(id);
        if (!prev || rank(raw) > rank(prev)) { byKey.set(id, deepClone(raw)); }
    }
    return [...byKey.values()].sort((a, b) => ts(b) - ts(a)).slice(0, Math.max(1, maxHistory, committed.length, incoming.length));
}

function mergeQuotaActiveTrackingLossless(base: Record<string, unknown> | undefined, committed: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
    return mergeRecordMap3Way(base, committed, incoming, (b, c, i) => {
        if (b && deepEqual(b, i)) { return deepClone(c); }
        if (b && deepEqual(b, c)) { return deepClone(i); }
        const cR = Date.parse(String(c.lastResetTime ?? '')), iR = Date.parse(String(i.lastResetTime ?? ''));
        if (Number.isFinite(cR) && Number.isFinite(iR) && Math.abs(cR - iR) > QUOTA_RUNWAY_RESET_SHIFT_TOLERANCE_MS) { return deepClone(iR > cR ? i : c); }
        const cS = c.state === 'tracking' && isPlainObject(c.currentSession) ? c.currentSession : null;
        const iS = i.state === 'tracking' && isPlainObject(i.currentSession) ? i.currentSession : null;
        if (cS && iS) {
            const byTs = new Map<number, Record<string, unknown>>();
            for (const snap of [...(Array.isArray(cS.snapshots) ? cS.snapshots : []), ...(Array.isArray(iS.snapshots) ? iS.snapshots : [])]) {
                if (!isPlainObject(snap)) { continue; }
                const ms = Date.parse(String(snap.timestamp ?? ''));
                if (Number.isFinite(ms) && (!byTs.has(ms) || toFiniteNumber(snap.fraction, 1) < toFiniteNumber(byTs.get(ms)!.fraction, 1))) { byTs.set(ms, deepClone(snap)); }
            }
            const snaps = [...byTs.entries()].sort(([a], [d]) => a - d).map(([, s]) => s);
            snaps.forEach((s, idx) => { s.elapsedMs = idx ? Math.max(0, Date.parse(String(s.timestamp)) - Date.parse(String(snaps[idx - 1].timestamp))) : 0; });
            const lastFraction = snaps.length ? toFiniteNumber(snaps[snaps.length - 1].fraction, 1) : Math.min(toFiniteNumber(c.lastFraction, 1), toFiniteNumber(i.lastFraction, 1));
            return { ...deepClone(i), ...deepClone(c), state: 'tracking', lastFraction, currentSession: { ...deepClone(iS), ...deepClone(cS), snapshots: snaps } };
        }
        if (Boolean(cS) !== Boolean(iS)) {
            const [tr, trS, id] = cS ? [c, cS, i] : [i, iS!, c];
            const cyc = Date.parse(String(trS.cycleResetTime || tr.lastResetTime || '')), idT = Date.parse(String(id.idleSince || id.last100Time || ''));
            return deepClone(Number.isFinite(cyc) && Number.isFinite(idT) && idT >= cyc ? id : tr);
        }
        return deepClone(toFiniteNumber(i.lastFraction, 1) < toFiniteNumber(c.lastFraction, 1) ? i : c);
    });
}

function mergeGMConv(c: Record<string, unknown>, i: Record<string, unknown>): Record<string, unknown> {
    if (canonical(c) === canonical(i)) { return deepClone(c); }
    const calls = mergeConversationCallsLossless([c, i]);
    const totalSteps = Math.max(toFiniteNumber(c.totalSteps, 0), toFiniteNumber(i.totalSteps, 0));
    const coveredSteps = calls.length ? calls.reduce((s, x) => s + (Array.isArray(x.stepIndices) ? x.stepIndices.length : 0), 0) : Math.max(toFiniteNumber(c.coveredSteps, 0), toFiniteNumber(i.coveredSteps, 0));
    return deepClone(slimConversationForPersistence({
        ...(i as unknown as GMConversationData), ...(c as unknown as GMConversationData),
        totalSteps, calls: calls as unknown as GMConversationData['calls'], coveredSteps, coverageRate: totalSteps > 0 ? coveredSteps / totalSteps : 0, checkpointSummaries: [],
    })) as unknown as Record<string, unknown>;
}

function mergeGMSummaryLossless(base: Record<string, unknown> | undefined, c: Record<string, unknown>, i: Record<string, unknown>): Record<string, unknown> {
    if (canonical(c) === canonical(i) || (base && canonical(base) === canonical(i))) { return deepClone(c); }
    if (base && canonical(base) === canonical(c)) { return deepClone(i); }
    const byId = new Map<string, Record<string, unknown>>();
    for (const item of [...(Array.isArray(c.conversations) ? c.conversations : []), ...(Array.isArray(i.conversations) ? i.conversations : [])]) {
        if (isPlainObject(item) && typeof item.cascadeId === 'string' && item.cascadeId) {
            const p = byId.get(item.cascadeId);
            byId.set(item.cascadeId, p ? mergeGMConv(p, item) : deepClone(item));
        }
    }
    const convs = [...byId.values()];
    const cF = String(c.fetchedAt ?? ''), iF = String(i.fetchedAt ?? ''), fetchedAt = Date.parse(iF) > Date.parse(cF) ? iF : (cF || iF);
    if (convs.some(x => Array.isArray(x.calls) && x.calls.length > 0)) {
        const reb = buildSummaryFromConversations(convs as unknown as GMConversationData[], fetchedAt);
        if (reb) {
            const ids = new Set(reb.conversations.map(x => x.cascadeId));
            return deepClone(slimSummaryForPersistence({ ...(i as unknown as GMSummary), ...(c as unknown as GMSummary), ...reb, conversations: [...reb.conversations, ...(convs.filter(x => !ids.has(String(x.cascadeId))) as unknown as GMConversationData[])] })) as unknown as Record<string, unknown>;
        }
    }
    const merged = mergeLegacyDelta(c, base, i) as Record<string, unknown>;
    merged.conversations = convs;
    merged.fetchedAt = fetchedAt;
    return merged;
}

function mergeSharedTelemetryKey(key: string, base: unknown, a: unknown, b: unknown, legacyOrder: boolean, maxQ = 20): { value: unknown } | null {
    const bO = isPlainObject(base) ? base : undefined;
    if (key === 'accountSnapshots' && isAccountSnapshotArray(a) && isAccountSnapshotArray(b)) { return { value: mergeAccountSnapshotArrays3Way(base, a, b) }; }
    if (key === 'cachedModelConfigs' && Array.isArray(a) && Array.isArray(b)) { return { value: mergeCachedModelConfigs3Way(base, a, b) }; }
    if ((key === 'dailyLedger' || key === 'dailyLedgerState') && isPlainObject(a) && isPlainObject(b)) { return { value: mergeDailyLedgerState3Way(bO, a, b) }; }
    if (key === 'dailyStoreState' && isPlainObject(a) && isPlainObject(b)) { return { value: mergeDailyStoreState3Way(bO, a, b) }; }
    if (key === 'quotaRunwayState' && isPlainObject(a) && isPlainObject(b)) { return { value: mergeQuotaRunwayState3Way(bO, a, b) }; }
    if (key === 'quotaRunwayWeeklyBuckets' && isPlainObject(a) && isPlainObject(b)) { return { value: mergeQuotaRunwayWeeklyBuckets3Way(bO, a, b) }; }
    if (key === 'quotaHistory' && Array.isArray(a) && Array.isArray(b)) { return { value: mergeQuotaHistoryLossless(a, b, maxQ) }; }
    if (key === 'quotaActiveTracking' && isPlainObject(a) && isPlainObject(b)) { return { value: mergeQuotaActiveTrackingLossless(bO, a, b) }; }
    if (key === 'quotaCapState' && (isPlainObject(a) || isPlainObject(b))) {
        if (!legacyOrder && deepEqual(a, b)) { return { value: deepClone(b) }; }
        const [x, y] = legacyOrder ? [a, b] : [b, a];
        return { value: mergeQuotaCapState3Way(bO, isPlainObject(x) ? x : undefined, isPlainObject(y) ? y : undefined) };
    }
    return null;
}

function mergeLegacyGlobalKey(key: string, committed: unknown, base: unknown, incoming: unknown, maxQ = 20): unknown {
    if (incoming === undefined) { return base !== undefined && canonical(base) === canonical(committed) ? undefined : committed; }
    if (committed === undefined) { return base !== undefined && canonical(base) === canonical(incoming) ? undefined : deepClone(incoming); }
    const shared = mergeSharedTelemetryKey(key, base, committed, incoming, true, maxQ);
    if (shared) { return shared.value; }
    const bO = isPlainObject(base) ? base : undefined;
    if (key === 'gmDetailedSummary' && isPlainObject(committed) && isPlainObject(incoming)) { return mergeGMSummaryLossless(bO, committed, incoming); }
    if (key === 'gmTrackerState' && isPlainObject(committed) && isPlainObject(incoming)) {
        const m = mergeLegacyDelta(committed, base, incoming) as Record<string, unknown>;
        if (isPlainObject(committed.summary) && isPlainObject(incoming.summary)) { m.summary = mergeGMSummaryLossless(isPlainObject(bO?.summary) ? bO!.summary : undefined, committed.summary, incoming.summary); }
        return m;
    }
    return mergeLegacyDelta(committed, base, incoming);
}

function mergeMonitorSnapshotStateCoexistence(
    bSlim: Record<string, unknown> | undefined,
    bFull: Record<string, unknown> | undefined,
    cMon: Record<string, unknown>,
    iMon: Record<string, unknown>,
): Record<string, unknown> {
    const strip = (m?: Record<string, unknown>) => { if (!m) { return undefined; } const { gmConversations: _g, ...r } = m; return r; };
    const out = mergeLegacyDelta(strip(cMon), strip(bSlim), strip(iMon)) as Record<string, unknown>;
    if (isPlainObject(cMon.snapshots) && isPlainObject(iMon.snapshots)) {
        out.snapshots = mergeRecordMap3Way(isPlainObject(bSlim?.snapshots) ? bSlim!.snapshots : undefined, cMon.snapshots, iMon.snapshots, (bS, cS, iS) => {
            if (bS && (deepEqual(bS, iS) || deepEqual(bS, cS))) { return deepClone(deepEqual(bS, iS) ? cS : iS); }
            const cT = Date.parse(String(cS.lastModifiedTime ?? '')), iT = Date.parse(String(iS.lastModifiedTime ?? ''));
            return Number.isFinite(cT) && Number.isFinite(iT) && cT !== iT ? deepClone(iT > cT ? iS : cS) : mergeLegacyDelta(cS, bS, iS);
        });
    }
    const cGm = isPlainObject(cMon.gmConversations) ? cMon.gmConversations : undefined, iGm = isPlainObject(iMon.gmConversations) ? iMon.gmConversations : undefined;
    const bGm = isPlainObject(bFull?.gmConversations) ? bFull!.gmConversations : undefined;
    const inSlim = Boolean(bSlim && hasOwn(bSlim, 'gmConversations') && bSlim.gmConversations !== undefined);
    if (!iGm) {
        if (cGm && (!inSlim || (bGm && !deepEqual(bGm, cGm)))) { out.gmConversations = deepClone(cGm); }
    } else if (!cGm) {
        if (!bGm || canonical(bGm) !== canonical(iGm)) { out.gmConversations = deepClone(iGm); }
    } else if (bGm && canonical(bGm) === canonical(iGm)) {
        out.gmConversations = deepClone(cGm);
    } else {
        out.gmConversations = mergeRecordMap3Way(undefined, cGm, iGm, (_b, cC, iC) => mergeGMConv(cC, iC));
    }
    return out;
}

function mergeLegacyWorkspaces(
    committed: DurableStateFile['workspaces'],
    baseSlim: DurableStateFile['workspaces'] | undefined,
    baseFull: DurableStateFile['workspaces'] | undefined,
    incoming: DurableStateFile['workspaces'],
): DurableStateFile['workspaces'] {
    const result: DurableStateFile['workspaces'] = {};
    for (const wsKey of new Set([...Object.keys(committed), ...Object.keys(incoming)])) {
        const bS = baseSlim && hasOwn(baseSlim, wsKey) ? baseSlim[wsKey] : undefined;
        const bF = baseFull && hasOwn(baseFull, wsKey) ? baseFull[wsKey] : bS;
        const cW = hasOwn(committed, wsKey) ? committed[wsKey] : undefined, iW = hasOwn(incoming, wsKey) ? incoming[wsKey] : undefined;
        if (!cW || !iW) {
            const lone = (cW ?? iW)!;
            if (bS !== undefined && bF && canonical(bF) === canonical(lone)) { continue; }
            Object.assign(ensureWorkspace(result, wsKey), deepClone(lone));
            continue;
        }
        ensureWorkspace(result, wsKey);
        for (const p of new Set([...Object.keys(cW), ...Object.keys(iW)])) {
            const cV = hasOwn(cW, p) ? cW[p] : undefined, iV = hasOwn(iW, p) ? iW[p] : undefined;
            const bSV = bS && hasOwn(bS, p) ? bS[p] : undefined, bFV = bF && hasOwn(bF, p) ? bF[p] : bSV;
            const m = p === 'monitorSnapshotState' && isPlainObject(cV) && isPlainObject(iV)
                ? mergeMonitorSnapshotStateCoexistence(isPlainObject(bSV) ? bSV : undefined, isPlainObject(bFV) ? bFV : undefined, cV, iV)
                : mergeLegacyDelta(cV, bFV, iV);
            if (m !== undefined) { result[wsKey][p] = m; }
        }
    }
    return result;
}

function mergeConcurrentValue(key: string, baseVal: unknown, diskVal: unknown, localVal: unknown): unknown {
    const shared = mergeSharedTelemetryKey(key, baseVal, diskVal, localVal, false);
    if (shared) { return shared.value; }
    const bObj = isPlainObject(baseVal) ? baseVal : undefined;
    if (key === 'appSettings' && isPlainObject(diskVal) && isPlainObject(localVal)) {
        const mergedSettings = mergePlainObjects3Way(bObj, diskVal, localVal, 0);
        const camelChanged = !deepEqual(bObj?.statusBarShowQuotaValue, mergedSettings.statusBarShowQuotaValue);
        const lowerChanged = !deepEqual(bObj?.statusbarShowQuotaValue, mergedSettings.statusbarShowQuotaValue);
        if (camelChanged && !lowerChanged && typeof mergedSettings.statusBarShowQuotaValue === 'boolean') {
            mergedSettings.statusbarShowQuotaValue = mergedSettings.statusBarShowQuotaValue;
        } else if (lowerChanged && !camelChanged && typeof mergedSettings.statusbarShowQuotaValue === 'boolean') {
            mergedSettings.statusBarShowQuotaValue = mergedSettings.statusbarShowQuotaValue;
        }
        return mergedSettings;
    }
    if ((key === 'monitorSnapshotState' || DEEP_MERGE_OBJECT_KEYS.has(key)) && isPlainObject(diskVal) && isPlainObject(localVal)) {
        return mergePlainObjects3Way(bObj, diskVal, localVal, 0);
    }
    return deepClone(localVal);
}

async function sleep(ms: number): Promise<void> {
    await new Promise<void>(resolve => setTimeout(resolve, ms));
}

export interface LockFileMetadata {
    pid: number | null;
    createdAtMs: number | null;
    token: string | null;
    /** Sanitized hostname recorded by the lock owner (single-host safety check; null on legacy 3-part lockfiles). */
    hostId: string | null;
    bootId?: string;
    processStartTime?: number;
    fenceSeq?: number;
    heartbeatMs?: number;
}

export interface AcquireLockOptions {
    /** Max milliseconds to wait for an active lock before throwing DurableStateLockTimeoutError. */
    timeoutMs?: number;
    /** @deprecated Unidentified owners are never reclaimed on age alone. */
    staleMs?: number;
    /** @deprecated Age alone cannot prove a live or foreign writer has released its lock. */
    hardStaleMs?: number;
    /** Injectable PID liveness probe (defaults to process.kill(pid, 0)). */
    isPidAlive?: (pid: number) => boolean;
    /** Injectable clock (defaults to Date.now). */
    now?: () => number;
    /** Injectable host identity for single-host lock verification (defaults to sanitized os.hostname()). */
    hostId?: string;
}

export interface FencedLockHandle {
    readonly ownerToken: string;
    readonly lockPath: string;
    /** Verify this writer still exclusively owns the lockfile on disk (fencing check before commit). */
    verifyOwned(): Promise<boolean>;
    /** Release the lockfile if still owned by this writer. */
    release(): Promise<void>;
}

/**
 * Real commit receipt returned by `DurableState.flush()`, `waitForCommit()`, and `*WithReceipt()` APIs.
 * Callers MUST inspect `committed === true` before displaying "Saved" to the user.
 */
export interface DurableStateCommitReceipt {
    committed: boolean;
    /** Highest revision confirmed durably written to disk. */
    revision: number;
    /** Latest in-memory staged revision (`revision === pendingRevision` when fully caught up). */
    pendingRevision: number;
    /** Explicit commit state: 'committed' (on disk), 'pending' (dirty & backoff retry scheduled), or 'failed' (uncommitted, no retry active). */
    status: 'committed' | 'pending' | 'failed';
    /** Error message from the most recent failed flush attempt, if any. */
    error?: string;
    /** Error code (e.g. 'ELOCKTIMEOUT', 'ELOCKLOST', 'EROFS'), if any. */
    errorCode?: string;
    /** Whether an automatic exponential backoff retry timer is active for dirty writes. */
    retryScheduled: boolean;
}

export interface DurableStateOptions {
    lockOptions?: AcquireLockOptions;
    /** Override the independent settings (150ms) and telemetry (3000ms) debounce intervals. */
    debounceMs?: number;
    /** Base backoff delay (ms) before retrying a failed or lock-timed-out flush (default: 250ms). */
    retryDelayMs?: number;
    /** Maximum automatic retry attempts after a failed flush before pausing until next write (default: 8). */
    maxRetryAttempts?: number;
}

interface DiskView {
    historyReceipt?: string;
    activityRejected?: boolean;
    synced: boolean;
    bytes: Buffer | null;
    disk: DurableStateFile;
    data: DurableStateFile;
    generation: Generation | null;
    overlay: Overlay | null;
    legacyUntil: number;
}

function fileStamp(stat: fs.BigIntStats | undefined): string {
    return stat ? `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}` : '-';
}

async function controlStamp(file: string): Promise<string> {
    try { return fileStamp(await fs.promises.stat(file, { bigint: true })); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return '-'; }
        throw error;
    }
}

let localBootId: string | undefined;
const ownStartEstimate = Math.floor(Date.now() - process.uptime() * 1000);

function bootId(): string {
    if (localBootId !== undefined) { return localBootId; }
    if (process.platform === 'linux') {
        try {
            const uuid = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
            if (/^[0-9a-f-]{36}$/.test(uuid)) { return localBootId = uuid; }
        } catch {}
    }
    return localBootId = 'unknown';
}

function startTicks(pid: number): number | null {
    if (process.platform !== 'linux') { return null; }
    try {
        const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
        const ticks = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
        return Number.isSafeInteger(ticks) && ticks > 0 ? ticks : null;
    } catch { return null; }
}

function lockHeader(now: number, token: string, host: string): string {
    const ticks = startTicks(process.pid);
    return `${process.pid}:${now}:${token}:${host}:${ticks === null ? 'unknown' : bootId()}:${ticks ?? ownStartEstimate}:${++fenceSequence}:${now}\n`;
}

function envelopeWithFence(control: JsonMap, generation: number): DurableStateFile {
    const state = rawEnvelope(structuredClone(control));
    const meta = state.global.v2StorageMeta;
    state.global.v2StorageMeta = { ...(object(meta) ? meta : {}), epoch: 2, manifestGeneration: generation, lastWriterFence: generation };
    return state;
}

function migrationProjection(input: unknown, key: Buffer): Projection & { totals: CanonicalTelemetryTotals } {
    try {
        return projectWorkspaceState(rawEnvelope(input) as unknown as JsonMap, key);
    } catch {
        throw storageError('EUNSAFEPROJECTION');
    }
}

function keyedActivity(value: unknown, key: Buffer): unknown {
    if (value == null) { return value; }
    try { return projectActivityState(value, key); }
    catch { throw storageError('EUNSAFEPROJECTION'); }
}

function ensureWorkspace(buckets: DurableStateFile['workspaces'], key: string): JsonMap {
    if (!Object.hasOwn(buckets, key)) { Object.defineProperty(buckets, key, { value: Object.create(null), enumerable: true, configurable: true, writable: true }); }
    return buckets[key];
}

export interface MementoScopeIdentity { databaseIdentity: string; extensionRowKey: string }

function verifyRollbackEnvelope(c: JsonMap): void {
    if (!isPlainObject(c) || c.version !== 1 || (c.global !== undefined && !isPlainObject(c.global))
        || (c.workspaces !== undefined && (!isPlainObject(c.workspaces) || Object.values(c.workspaces).some(w => !isPlainObject(w))))) {
        throw storageError('EV1PARITY');
    }
}

const TMP_BUCKET_PRUNE_AGE_MS = 24 * 3_600_000;
const DELETED_WORKSPACE_PRUNE_AGE_MS = 14 * 86_400_000;
const TOMBSTONE_RETENTION_AGE_MS = 14 * 86_400_000;

function resolveLocalPathFromWorkspaceRoot(root: string): string | null {
    if (!root || /^(?:vscode-remote|ssh):\/\//i.test(root) || /^(?:\\\\|\/\/)/.test(root)) {
        return null;
    }
    if (/^file:\/\//i.test(root)) {
        try { return fileURLToPath(root); } catch { return null; }
    }
    if (path.isAbsolute(root) || /^[A-Za-z]:[\\/]/.test(root)) {
        return path.resolve(root);
    }
    return null;
}

function isPathUnderOsTmpDir(localPath: string): boolean {
    const fold = (p: string): string =>
        (process.platform === 'darwin' || process.platform === 'win32') ? p.toLowerCase() : p;
    const candidates = new Set<string>([fold(path.resolve(os.tmpdir()))]);
    try { candidates.add(fold(fs.realpathSync.native(os.tmpdir()))); } catch { /* ignore */ }
    if (process.platform !== 'win32') {
        candidates.add('/tmp');
        if (process.platform === 'darwin') { candidates.add('/private/tmp'); }
    }
    const probes = new Set<string>([fold(path.resolve(localPath))]);
    try { probes.add(fold(fs.realpathSync.native(localPath))); } catch { /* may be ENOENT */ }
    for (const tmpBase of candidates) {
        for (const probe of probes) {
            const rel = path.relative(tmpBase, probe);
            if (rel && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)) {
                return true;
            }
        }
    }
    return false;
}

export class DurableStateLockTimeoutError extends Error {
    readonly code = 'ELOCKTIMEOUT';
    readonly lockPath: string;
    readonly holderPid: number | null;

    constructor(lockPath: string, holderPid: number | null) {
        super(
            holderPid !== null
                ? `Timed out waiting for durable state lock held by active PID ${holderPid}: ${lockPath}`
                : `Timed out waiting for active durable state lock: ${lockPath}`,
        );
        this.name = 'DurableStateLockTimeoutError';
        this.lockPath = lockPath;
        this.holderPid = holderPid;
    }
}

export class DurableStateLockLostError extends Error {
    readonly code = 'ELOCKLOST';
    readonly lockPath: string;

    constructor(lockPath: string, reason = 'lock ownership lost before atomic commit') {
        super(`Durable state fencing check failed (${reason}): ${lockPath}`);
        this.name = 'DurableStateLockLostError';
        this.lockPath = lockPath;
    }
}

function getLocalHostId(): string {
    try {
        const host = os.hostname().trim().replace(/[^A-Za-z0-9._-]/g, '_') || 'local';
        if (process.platform === 'linux') {
            try {
                const ns = /^pid:\[(\d+)\]$/.exec(fs.readlinkSync('/proc/self/ns/pid'));
                if (ns) { return `${host}.pidns-${ns[1]}`; }
            } catch { /* procfs may be unavailable outside conventional Linux hosts */ }
        }
        return host;
    } catch {
        return 'local';
    }
}

function monotonicNowMs(): number {
    return Number(process.hrtime.bigint() / 1_000_000n);
}

/**
 * Parse lock file contents formatted as `<pid>:<timestampMs>[:<ownerToken>[:<hostId>]]`.
 */
export function parseLockFileContent(raw: string): LockFileMetadata | null {
    const trimmed = raw.trim();
    if (!trimmed) { return null; }
    const parts = trimmed.split(':');
    const pid = /^\d+$/.test(parts[0] || '') ? Number(parts[0]) : null;
    const validPid = pid !== null && Number.isSafeInteger(pid) && pid > 0 && pid <= 0xffffffff ? pid : null;
    const createdAtMs = parts.length >= 2 && /^\d+$/.test(parts[1] || '') ? Number(parts[1]) : null;
    const validTs = createdAtMs !== null && Number.isSafeInteger(createdAtMs) && createdAtMs > 0 ? createdAtMs : null;
    const token = parts.length >= 3 && parts[2].trim().length > 0 ? parts[2].trim() : null;
    const hostId = parts.length >= 4 && parts[3].trim().length > 0 ? parts[3].trim() : null;
    if (validPid === null && validTs === null && token === null) {
        return null;
    }
    const result: LockFileMetadata = { pid: validPid, createdAtMs: validTs, token, hostId };
    if (parts.length === 8 && parts.slice(5).every(value => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)))) {
        [result.bootId, result.processStartTime, result.fenceSeq, result.heartbeatMs] = [parts[4], Number(parts[5]), Number(parts[6]), Number(parts[7])];
    }
    return result;
}

/**
 * Check whether an OS PID is currently alive.
 * `EPERM` means the process exists under another privilege/user boundary (alive).
 * `ESRCH` means no such process exists (dead).
 */
export function isPidAlive(pid: number): boolean {
    if (!Number.isSafeInteger(pid) || pid <= 0) { return false; }
    if (pid === process.pid) { return true; }
    try {
        process.kill(pid, 0);
        return true;
    } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        return code !== 'ESRCH';
    }
}

interface LockStalenessInspection {
    exists: boolean;
    stale: boolean;
    holderPid: number | null;
    expectedRaw: string | null;
    expectedIno: number | null;
}

async function inspectLockStaleness(
    lockPath: string,
    checkPidAlive: (pid: number) => boolean,
    localHostId: string,
): Promise<LockStalenessInspection> {
    const res = (exists: boolean, stale = false, holderPid: number | null = null, expectedRaw: string | null = null, expectedIno: number | null = null): LockStalenessInspection =>
        ({ exists, stale, holderPid, expectedRaw, expectedIno });
    let st: fs.Stats;
    try {
        st = await fs.promises.stat(lockPath);
    } catch (err) {
        return res((err as NodeJS.ErrnoException).code !== 'ENOENT');
    }
    const ino = st.ino > 0 ? st.ino : null;
    const raw = await fs.promises.readFile(lockPath, 'utf8').catch(() => null);
    if (raw === null) { return res(true, false, null, null, ino); }
    const meta = parseLockFileContent(raw);
    if (!meta || meta.pid === null) { return res(true, false, null, raw, ino); }
    if (meta.hostId && meta.hostId !== localHostId) { return res(true, false, meta.pid, raw, ino); }
    const boot = bootId();
    if (meta.bootId && meta.bootId !== 'unknown' && boot !== 'unknown' && meta.processStartTime) {
        const ticks = startTicks(meta.pid);
        if (meta.bootId !== boot || (ticks !== null && ticks !== meta.processStartTime)) {
            return res(true, true, meta.pid, raw, ino);
        }
    }
    return res(true, meta.pid !== process.pid && !checkPidAlive(meta.pid), meta.pid, raw, ino);
}

/**
 * Race-hardened stale lock reclaim:
 * Serializes reclaimers via an exclusive `${lockPath}.reclaim` guard and re-verifies the target
 * lockfile's `(ino, content)` STILL matches the inspected stale lock before moving it aside,
 * preventing a delayed reclaimer from ever deleting a peer writer's brand-new replacement lock.
 */
async function publishExclusiveFile(
    targetPath: string,
    payload: string,
    token: string,
    mode: number | undefined,
): Promise<void> {
    const initPath = `${targetPath}.init.${process.pid}.${token}`;
    const staged = await fs.promises.open(initPath, 'wx', mode);
    try {
        try { await staged.writeFile(payload); await staged.sync(); } finally { await staged.close(); }
        try {
            await fs.promises.link(initPath, targetPath);
            return;
        } catch (err) {
            if (!['EXDEV', 'EOPNOTSUPP', 'ENOSYS'].includes((err as NodeJS.ErrnoException).code || '')) { throw err; }
        }
    } finally { await fs.promises.unlink(initPath); }
    const handle = await fs.promises.open(targetPath, 'wx', mode);
    try {
        await handle.writeFile(payload, 'utf8');
        await handle.sync();
    } catch (writeErr) {
        await handle.close().catch(() => {});
        await fs.promises.unlink(targetPath).catch(() => {});
        throw writeErr;
    }
    await handle.close();
}

async function unlinkOwnedTokenFile(filePath: string, token: string): Promise<void> {
    try {
        const meta = parseLockFileContent(await fs.promises.readFile(filePath, 'utf8'));
        if (meta?.token === token && meta.pid === process.pid) {
            await fs.promises.unlink(filePath).catch(() => {});
        }
    } catch { /* ignore */ }
}

async function moveVerifiedStaleFile(filePath: string, expectedRaw: string | null, expectedIno: number | null): Promise<boolean> {
    try {
        if (expectedRaw !== null) {
            const curStat = await fs.promises.stat(filePath);
            const curRaw = await fs.promises.readFile(filePath, 'utf8');
            if ((expectedIno !== null && curStat.ino > 0 && curStat.ino !== expectedIno) || curRaw.trim() !== expectedRaw.trim()) {
                return false;
            }
        }
        const tomb = `${filePath}.stale.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
        await fs.promises.rename(filePath, tomb);
        await fs.promises.unlink(tomb).catch(() => {});
        return true;
    } catch {
        return false;
    }
}

async function acquireReclaimGuard(
    reclaimGuardPath: string,
    checkPidAlive: (pid: number) => boolean,
    effectiveNowMs: number,
    localHostId: string,
): Promise<{ token: string } | null> {
    const mode = process.platform === 'win32' ? undefined : 0o600;
    const guardToken = crypto.randomBytes(8).toString('hex');
    const payload = lockHeader(effectiveNowMs, guardToken, localHostId);
    const tryCreateGuard = async (): Promise<boolean> => {
        try { await publishExclusiveFile(reclaimGuardPath, payload, guardToken, mode); return true; } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'EEXIST') { return false; } throw error;
        }
    };

    if (await tryCreateGuard()) { return { token: guardToken }; }
    const guardInspect = await inspectLockStaleness(reclaimGuardPath, checkPidAlive, localHostId);
    if (!guardInspect.stale || guardInspect.holderPid === null) { return null; }
    const recoverMeta = `${reclaimGuardPath}.recover`, recoverToken = crypto.randomBytes(8).toString('hex');
    try {
        await publishExclusiveFile(recoverMeta, lockHeader(effectiveNowMs, recoverToken, localHostId), recoverToken, mode);
    } catch (metaErr) {
        if ((metaErr as NodeJS.ErrnoException).code === 'EEXIST') { return null; }
        throw metaErr;
    }
    try {
        if (!await moveVerifiedStaleFile(reclaimGuardPath, guardInspect.expectedRaw, guardInspect.expectedIno)) { return null; }
    } finally {
        await unlinkOwnedTokenFile(recoverMeta, recoverToken);
    }
    return (await tryCreateGuard()) ? { token: guardToken } : null;
}

async function reclaimStaleLockFile(
    lockPath: string,
    expectedRaw: string | null,
    expectedIno: number | null,
    opts?: { checkPidAlive: (pid: number) => boolean; effectiveNowMs: number; localHostId: string },
): Promise<boolean> {
    const reclaimGuardPath = `${lockPath}.reclaim`;
    const guard = await acquireReclaimGuard(
        reclaimGuardPath,
        opts?.checkPidAlive ?? isPidAlive,
        opts?.effectiveNowMs ?? Date.now(),
        opts?.localHostId ?? getLocalHostId(),
    );
    if (!guard) { return false; }
    try {
        return await moveVerifiedStaleFile(lockPath, expectedRaw, expectedIno);
    } finally {
        await unlinkOwnedTokenFile(reclaimGuardPath, guard.token);
    }
}

/**
 * Acquire an exclusive, fenced lockfile for single-host local DurableState persistence.
 * Returns a {@link FencedLockHandle} supporting pre-commit `verifyOwned()` fencing checks.
 */
export async function acquireFencedLockFile(
    lockPath: string,
    options: AcquireLockOptions = {},
): Promise<FencedLockHandle> {
    const timeoutMs = options.timeoutMs ?? LOCK_ACQUIRE_TIMEOUT_MS;
    const checkPidAlive = options.isPidAlive ?? isPidAlive;
    const hasCustomClock = typeof options.now === 'function';
    const nowFn = options.now ?? (() => Date.now());
    const localHostId = (options.hostId || getLocalHostId()).replace(/[^A-Za-z0-9._-]/g, '_') || 'local';

    const startWallMs = nowFn();
    const startMonoMs = monotonicNowMs();
    const getEffectiveNowMs = (): number => {
        if (hasCustomClock) {
            return nowFn();
        }
        const elapsedMono = Math.max(0, monotonicNowMs() - startMonoMs);
        const rawWall = nowFn();
        const wallDrift = (rawWall - startWallMs) - elapsedMono;
        // Guard against sudden forward/backward wall-clock jumps during lock wait
        return Math.abs(wallDrift) > 2_000 ? startWallMs + elapsedMono : rawWall;
    };
    const getObservedClockMs = monotonicNowMs;

    const deadlineMono = getObservedClockMs() + Math.max(0, timeoutMs);

    await fs.promises.mkdir(path.dirname(lockPath), { recursive: true, mode: 0o700 });
    const mode = process.platform === 'win32' ? undefined : 0o600;
    const ownerToken = crypto.randomBytes(8).toString('hex');
    let attempt = 0;

    const createOwnedLock = async (): Promise<FencedLockHandle> => {
        const now = getEffectiveNowMs();
        const payload = lockHeader(now, ownerToken, localHostId);
        await publishExclusiveFile(lockPath, payload, ownerToken, mode);
        const held = await fs.promises.stat(lockPath);
        let released = false;
        const verifyOwned = async (): Promise<boolean> => {
            if (released) { return false; }
            try {
                const current = await fs.promises.readFile(lockPath, 'utf8');
                const stat = await fs.promises.stat(lockPath);
                return current === payload && stat.ino === held.ino && stat.dev === held.dev;
            } catch {
                return false;
            }
        };
        const release = async (): Promise<void> => {
            if (released) { return; }
            try {
                if (!await verifyOwned()) { return; }
                released = true;
            } catch {
                return;
            }
            await fs.promises.unlink(lockPath).catch(() => {});
        };
        return { ownerToken, lockPath, verifyOwned, release };
    };

    while (true) {
        try {
            return await createOwnedLock();
        } catch (err) {
            const code = (err as NodeJS.ErrnoException).code;
            const isContention = code === 'EEXIST'
                || (process.platform === 'win32' && (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY'));
            if (!isContention) {
                throw err;
            }

            // Wait read-only while a peer owns the lock. Staging and syncing
            // a fresh .init file on every probe adds contention on slow disks.
            let inspection = await inspectLockStaleness(lockPath, checkPidAlive, localHostId);
            do {
                if (inspection.stale && await reclaimStaleLockFile(lockPath, inspection.expectedRaw, inspection.expectedIno, {
                    checkPidAlive,
                    effectiveNowMs: getEffectiveNowMs(),
                    localHostId,
                })) { break; }
                const remaining = deadlineMono - getObservedClockMs();
                if (remaining <= 0) {
                    if (inspection.holderPid === null) { throw storageError('ELOCKDEFERRED'); }
                    throw new DurableStateLockTimeoutError(lockPath, inspection.holderPid);
                }
                const jitter = Math.floor(Math.random() * 8);
                await sleep(Math.min(LOCK_BACKOFF_MS[Math.min(attempt++, LOCK_BACKOFF_MS.length - 1)] + jitter, remaining));
                inspection = await inspectLockStaleness(lockPath, checkPidAlive, localHostId);
            } while (inspection.exists);
        }
    }
}

export async function acquireLockFile(
    lockPath: string,
    options: AcquireLockOptions = {},
): Promise<() => Promise<void>> {
    const handle = await acquireFencedLockFile(lockPath, options);
    return handle.release;
}

const DEFAULT_RETRY_DELAY_MS = 250;
const MAX_RETRY_DELAY_MS = 30_000;
const DEFAULT_MAX_RETRY_ATTEMPTS = 8;
const FATAL_STORAGE_CODES = new Set([
    'EUNSAFEPROJECTION', 'EV1PARITY', 'ELEGACYCONFLICT', 'EINVALIDSTATE', 'ESTORAGEUNAVAILABLE',
    'ENAMESPACEBARRIER', 'ECONTROLBUDGET', 'EINSTALLATIONKEY', 'EROLLBACKUNAVAILABLE',
]);

interface DirtyMapsView {
    dg: Map<string, number>;
    da: Map<string, number>;
    dw: Map<string, Map<string, number>>;
    sg: Map<string, number>;
    sw: Map<string, Map<string, number>>;
    db: Map<string, Map<string, number>>;
}

interface RestoredViewCache {
    checksum: string;
    keyDigest: string;
    liveEmails: string;
    data: DurableStateFile;
}

interface DurableCore {
    fp: string;
    rt: string;
    gn: number;
    cg: Generation | null;
    cr?: RestoredViewCache;
    // cg is also a speculative read/repair cache. A matching completed read grants display access.
    historyReceipt?: string;
    activityRejected?: boolean;
    disposed?: boolean;
    pa: number;
    rs?: string;
    sy: boolean;
    ic: boolean;
    cu: number;
    sf: number;
    tf: number;
    sd: number;
    td: number;
    st: Map<string, number>;
    li: Map<string, { kind: 'global' | 'workspace'; workspace?: string; identityBound: boolean; values: JsonMap }>;
    lo?: AcquireLockOptions;
    dm?: number;
    rd: number;
    mr: number;
    dt: DurableStateFile;
    bd: DurableStateFile;
    ls: string;
    bw: Map<string, WorkspaceBinding>;
    m: DirtyMapsView;
    df: Set<string>;
    ue: Map<string, { base: unknown; disk: unknown }>;
    ec: boolean;
    tm?: ReturnType<typeof setTimeout>;
    rtm?: ReturnType<typeof setTimeout>;
    cf: number;
    le?: string;
    lc?: string;
    pv: number;
    wv: number;
    fi: Promise<DurableStateCommitReceipt> | null;
    wt: Map<number, Array<(receipt: DurableStateCommitReceipt) => void>>;
}

function publicationStamp(filePath: string, root: string): string {
    return [filePath, ...['manifest.json', 'v2-settings-overlay.json', 'control-published.json', 'receipts-a', 'receipts-b']
        .map(name => path.join(root, name))].map(file => fileStamp(fs.statSync(file, { bigint: true, throwIfNoEntry: false }))).join(';');
}

function makeCommitReceipt(
    committed: boolean,
    revision: number,
    pendingRevision: number,
    status: 'committed' | 'pending' | 'failed',
    retryScheduled: boolean,
    error?: string,
    errorCode?: string,
): DurableStateCommitReceipt {
    return {
        committed,
        revision,
        pendingRevision,
        status,
        ...(error ? { error } : {}),
        ...(errorCode ? { errorCode } : {}),
        retryScheduled,
    };
}

function resolveWaitersUpTo(
    waitersMap: Map<number, Array<(receipt: DurableStateCommitReceipt) => void>>,
    version: number,
    receipt: DurableStateCommitReceipt,
): void {
    for (const [waiterVersion, waiters] of waitersMap) {
        if (waiterVersion <= version) {
            waitersMap.delete(waiterVersion);
            for (const resolve of waiters) { resolve(receipt); }
        }
    }
}

function pruneWorkspaceMapOnEnvelope(
    envelope: DurableStateFile,
    boundWindows: Iterable<WorkspaceBinding>,
    generation: number,
    nowMs: number,
): number {
    if (!object(envelope.global.v2StorageMeta)) { return 0; }
    const map = workspaceMap(envelope.global.v2StorageMeta);
    const claimedKeys = new Set<string>();
    for (const binding of boundWindows) {
        if (binding.workspaceKey) { claimedKeys.add(binding.workspaceKey); }
    }
    const tombstones: Record<string, { deletedAtMs: number; generation: number }> = {
        ...(map.prunedWorkspaceTombstones ?? {}),
    };
    let changes = 0;

    for (const [tombKey, tomb] of Object.entries(tombstones)) {
        if (nowMs - tomb.deletedAtMs > TOMBSTONE_RETENTION_AGE_MS) {
            delete tombstones[tombKey];
            changes++;
        }
    }

    for (const [wsKey, entry] of Object.entries(map.workspaceIndex)) {
        if (claimedKeys.has(wsKey) || entry.roots.length !== 1) { continue; }
        const localPath = resolveLocalPathFromWorkspaceRoot(entry.roots[0]);
        if (!localPath) { continue; }
        let exists = true;
        try {
            fs.lstatSync(localPath);
        } catch (err) {
            if ((err as NodeJS.ErrnoException).code === 'ENOENT') { exists = false; }
        }
        const lastSeen = entry.lastSeenAtMs ?? nowMs;
        const pruneWs = () => {
            delete map.workspaceIndex[wsKey];
            delete map.v2Workspaces[wsKey];
            tombstones[wsKey] = { deletedAtMs: nowMs, generation };
            changes++;
        };
        if (isPathUnderOsTmpDir(localPath) && nowMs - lastSeen > TMP_BUCKET_PRUNE_AGE_MS) {
            pruneWs();
            continue;
        }
        if (!exists) {
            const missingSince = entry.missingSinceMs ?? lastSeen;
            if (nowMs - missingSince > DELETED_WORKSPACE_PRUNE_AGE_MS) {
                pruneWs();
            } else if (entry.missingSinceMs === undefined) {
                map.workspaceIndex[wsKey] = { ...entry, lastSeenAtMs: lastSeen, missingSinceMs: missingSince };
                changes++;
            }
        } else if (entry.missingSinceMs !== undefined) {
            const { missingSinceMs: _cleared, ...rest } = entry;
            map.workspaceIndex[wsKey] = rest;
            changes++;
        }
    }

    if (changes > 0) {
        const hasTombs = Object.keys(tombstones).length > 0;
        const nextMeta: JsonMap = {
            ...envelope.global.v2StorageMeta,
            workspaceIndex: map.workspaceIndex,
            v2Workspaces: map.v2Workspaces,
            ...(hasTombs ? { prunedWorkspaceTombstones: tombstones } : {}),
        };
        if (!hasTombs) { delete nextMeta.prunedWorkspaceTombstones; }
        envelope.global.v2StorageMeta = nextMeta;
    }
    return changes;
}

function prepareAppSettingsFieldPatch(
    data: DurableStateFile,
    unseenExt: Map<string, { base: unknown; disk: unknown }>,
    dirtyAppFields: ReadonlyMap<string, number>,
    patch: Partial<AppSettings>,
): { fieldUpdates: Record<string, unknown>; touchedKeys: string[] } {
    const rawUnseen = unseenExt.get('appSettings');
    if (rawUnseen) {
        unseenExt.delete('appSettings');
        if (isPlainObject(rawUnseen.disk)) {
            const currentRaw = isPlainObject(data.global.appSettings) ? deepClone(data.global.appSettings) : {};
            for (const [k, v] of Object.entries(rawUnseen.disk)) {
                if (!dirtyAppFields.has(k)) { currentRaw[k] = deepClone(v); }
            }
            data.global.appSettings = currentRaw;
        }
    }

    const current = normalizeAppSettings(data.global.appSettings);
    const touchedSet = new Set<string>();
    const effectivePatch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
        if (v !== undefined) {
            effectivePatch[k] = v;
            touchedSet.add(k);
        }
    }

    const hasCur = touchedSet.has('displayCurrency');
    const hasFxRate = touchedSet.has('customFxRate');
    const hasFxCur = touchedSet.has('customFxCurrency');
    if (hasCur) {
        const nextCurrency = normalizeCurrencyCode(effectivePatch.displayCurrency, current.displayCurrency);
        effectivePatch.displayCurrency = nextCurrency;
        if (!hasFxRate && !hasFxCur) {
            const switched = switchDisplayCurrency(current, nextCurrency);
            if (switched.customFxRate !== current.customFxRate || switched.customFxCurrency !== current.customFxCurrency) {
                effectivePatch.customFxRate = switched.customFxRate;
                effectivePatch.customFxCurrency = switched.customFxCurrency;
                touchedSet.add('customFxRate');
                touchedSet.add('customFxCurrency');
            }
        } else if (hasFxRate && !hasFxCur) {
            const bound = bindCustomFxRate(nextCurrency, effectivePatch.customFxRate as number | null | undefined);
            effectivePatch.customFxRate = bound.customFxRate;
            effectivePatch.customFxCurrency = bound.customFxCurrency;
            touchedSet.add('customFxCurrency');
        }
    } else if (hasFxRate && !hasFxCur) {
        const bound = bindCustomFxRate(current.displayCurrency, effectivePatch.customFxRate as number | null | undefined);
        effectivePatch.customFxRate = bound.customFxRate;
        effectivePatch.customFxCurrency = bound.customFxCurrency;
        touchedSet.add('customFxCurrency');
    }

    for (const [a, b] of [
        ['activityMaxRecentSteps', 'maxRecentSteps'],
        ['activityMaxArchives', 'maxArchives'],
        ['statusBarShowQuotaValue', 'statusbarShowQuotaValue'],
    ] as const) {
        if (touchedSet.has(a) && !touchedSet.has(b)) { effectivePatch[b] = effectivePatch[a]; touchedSet.add(b); }
        else if (touchedSet.has(b) && !touchedSet.has(a)) { effectivePatch[a] = effectivePatch[b]; touchedSet.add(a); }
    }

    if (touchedSet.has('subscriptionPlan') && effectivePatch.subscriptionPlan === 'none' && !touchedSet.has('subscriptionMonthlyFee')) {
        effectivePatch.subscriptionMonthlyFee = null;
        touchedSet.add('subscriptionMonthlyFee');
    } else if (
        touchedSet.has('subscriptionMonthlyFee')
        && !touchedSet.has('subscriptionPlan')
        && typeof effectivePatch.subscriptionMonthlyFee === 'number'
        && Number.isFinite(effectivePatch.subscriptionMonthlyFee)
        && effectivePatch.subscriptionMonthlyFee > 0
        && current.subscriptionPlan === 'none'
    ) {
        const legacyPlan = typeof data.global.subscriptionPlan === 'string' ? data.global.subscriptionPlan : undefined;
        effectivePatch.subscriptionPlan = normalizeSubscriptionPlanId(legacyPlan, effectivePatch.subscriptionMonthlyFee);
        touchedSet.add('subscriptionPlan');
    }

    const normalizedRec = normalizeAppSettings({ ...current, ...effectivePatch }) as unknown as Record<string, unknown>;
    const fieldUpdates: Record<string, unknown> = {};
    for (const key of touchedSet) {
        if (hasOwn(normalizedRec, key)) { fieldUpdates[key] = deepClone(normalizedRec[key]); }
    }
    return { fieldUpdates, touchedKeys: [...touchedSet].filter(k => hasOwn(fieldUpdates, k)) };
}

function patchAppSettings(g: DurableGlobalState, patch: Record<string, unknown>): void {
    g.appSettings = { ...(isPlainObject(g.appSettings) ? g.appSettings : {}), ...patch };
}

function finishInspectDiskState(
    filePath: string,
    root: string,
    bytes: Buffer | null,
    prep: { disk: DurableStateFile; meta: unknown; floor: number; overlay: Overlay | null; damagedOverlay: boolean },
    generation: Generation | null,
    onGeneration: (gen: Generation) => void,
    cacheHost?: DurableCore,
): DiskView {
    const { disk, meta, floor, overlay, damagedOverlay } = prep;
    let maybeKey: Buffer | undefined;
    if (generation || disk.global.activityTrackerState != null) {
        try { maybeKey = readInstallationKey(root); } catch { maybeKey = undefined; }
        if (generation && maybeKey && digest(maybeKey) !== generation.manifest.installationKeyDigest) { maybeKey = undefined; }
    }
    // Recheck even a previously observed envelope. Its digest acknowledges
    // unrelated settings, never a rejected timeline or permission to replace it.
    let activityRejected = false;
    if (disk.global.activityTrackerState != null) {
        try { verifyLegacyActivityState(disk.global.activityTrackerState, maybeKey); }
        catch { activityRejected = true; }
    }
    if (!generation) {
        if (damagedOverlay) { throw storageError(); }
        if (!bytes) {
            const pending = readOptional(path.join(root, 'manifest.g1.json'));
            if (pending && JSON.parse(pending.toString('utf8')).sourceDigest !== digest('')) { throw storageError(); }
        }
        const data = activityRejected ? { ...disk, global: { ...disk.global } } : disk;
        if (activityRejected) { delete data.global.activityTrackerState; }
        return { synced: bytes === null, bytes, data, disk, generation, overlay, legacyUntil: 0, activityRejected };
    }
    onGeneration(generation);
    const curGen = generation.receipt.generation;
    const currentOverlay = generation.manifest.overlay;
    if (overlay?.generation === curGen && canonical(overlay) !== canonical(currentOverlay)) { throw storageError(); }
    const diskDigest = digest(bytes ?? '');
    const published = readOptional(path.join(root, 'control-published.json'))?.toString('utf8') === JSON.stringify(generation.receipt.checksum);
    if (!bytes && generation.manifest.sourceDigest !== digest('')) { throw storageError('EMISSINGCONTROL'); }
    const isSyncedFastPath = !bytes || (!published && diskDigest === generation.manifest.sourceDigest) || diskDigest === currentOverlay.lastObservedEnvelopeSha256;
    const liveEmails = getLiveAccountEmails().join('\0');
    const keyDigestStr = maybeKey ? generation.manifest.installationKeyDigest : '';
    const cached = isSyncedFastPath && cacheHost?.cr
        && cacheHost.cr.checksum === generation.receipt.checksum
        && cacheHost.cr.keyDigest === keyDigestStr
        && cacheHost.cr.liveEmails === liveEmails ? cacheHost.cr.data : undefined;
    const rawRestored = cached ?? rawEnvelope(restoreWorkspaceState(generation.manifest.control, generation.shards, maybeKey, Boolean(isSyncedFastPath && cacheHost)));
    const restored = isSyncedFastPath && !cached && cacheHost
        ? (cacheHost.cr = { checksum: generation.receipt.checksum, keyDigest: keyDigestStr, liveEmails, data: deepFreezeVerified(rawRestored) }).data
        : rawRestored;
    if (isSyncedFastPath) {
        const historyReceipt = !activityRejected && published && floor === curGen && !damagedOverlay && generation.primaryOK && generation.imageOK
            && maybeKey && digest(maybeKey) === generation.manifest.installationKeyDigest ? generation.receipt.checksum : undefined;
        const synced = Boolean(published && !damagedOverlay && generation.primaryOK && generation.imageOK);
        return { synced, bytes, data: restored, disk, generation, overlay: currentOverlay, legacyUntil: currentOverlay.legacyWriterActiveUntilMs, historyReceipt, activityRejected };
    }
    if (floor > curGen) { throw storageError('ELEGACYCONFLICT'); }
    const input = structuredClone(disk);
    delete input.global.v2StorageMeta;
    if (activityRejected) { delete input.global.activityTrackerState; }
    const instKey = maybeKey ?? readInstallationKey(root);
    let baseControl: JsonMap | undefined;
    let baseFull: DurableStateFile | undefined;
    if (floor) {
        if (floor === curGen) {
            baseControl = generation.manifest.control;
            baseFull = maybeKey
                ? clonePlainJson(restored)
                : rawEnvelope(restoreWorkspaceState(generation.manifest.control, generation.shards, instKey));
        } else {
            const loadedBase = loadLegacyMergeBaseGeneration(root, floor, generation);
            if (loadedBase.manifest) {
                baseControl = loadedBase.manifest.control;
                if (loadedBase.shards) {
                    baseFull = rawEnvelope(restoreWorkspaceState(loadedBase.manifest.control, loadedBase.shards, instKey));
                }
            }
        }
    }
    if (baseControl && !deepEqual(meta, envelopeWithFence(baseControl, floor).global.v2StorageMeta)) { throw storageError('ELEGACYCONFLICT'); }
    const sanitizedProjected = migrationProjection(input, instKey);
    const sanitized = rawEnvelope(restoreWorkspaceState(sanitizedProjected.control, sanitizedProjected.shards, instKey));
    verifyRollbackEnvelope(sanitizedProjected.rollback);
    const control = baseControl && rawEnvelope(baseControl);
    const mtimeMs = fs.statSync(filePath).mtimeMs;
    const combined = applySettings(restored.global, sanitized.global, currentOverlay, mtimeMs);
    const maxQuotaHistory = clampInt(sanitized.global.quotaMaxHistory ?? restored.global.quotaMaxHistory, 20, 1, 500);
    for (const key of new Set([...Object.keys(control?.global ?? {}), ...Object.keys(sanitized.global)])) {
        if (['appSettings', 'customModelPricing', 'languagePreference', 'v2StorageMeta'].includes(key)) { continue; }
        const wasInSlimBase = Boolean(control && hasOwn(control.global, key) && control.global[key] !== undefined);
        const hasIncoming = hasOwn(sanitized.global, key) && sanitized.global[key] !== undefined;
        if (!hasIncoming && !wasInSlimBase) { continue; }
        const value = hasIncoming ? sanitized.global[key] : undefined;
        const fullBaseVal = baseFull?.global[key];
        if (hasIncoming && fullBaseVal !== undefined && canonical(fullBaseVal) === canonical(value)) { continue; }
        const merged = mergeLegacyGlobalKey(key, restored.global[key], wasInSlimBase ? (baseFull ? fullBaseVal : control?.global[key]) : undefined, value, maxQuotaHistory);
        if (merged === undefined) { delete combined[key]; } else { combined[key] = merged; }
    }
    restored.global = combined;
    restored.workspaces = mergeLegacyWorkspaces(restored.workspaces, control?.workspaces, baseFull?.workspaces, sanitized.workspaces);
    const legacyUntil = Math.min(Date.now() + 300_000, Math.max(currentOverlay.legacyWriterActiveUntilMs, mtimeMs + 300_000));
    return { synced: false, bytes, data: restored, disk, generation, overlay: currentOverlay, legacyUntil, activityRejected };
}

function prepareDiskInspect(root: string, invalidControl: boolean, bytes: Buffer | null) {
    if (bytes === null && invalidControl) { throw storageError('EINVALIDSTATE'); }
    const disk: DurableStateFile = bytes ? readLegacyEnvelope(bytes) : { version: 1, global: {}, workspaces: {} };
    const meta = disk.global.v2StorageMeta;
    const floor = object(meta) && meta.epoch === 2 ? meta.manifestGeneration : 0;
    if (typeof floor !== 'number' || !Number.isSafeInteger(floor) || floor < 0 || (meta !== undefined && !floor)) { throw storageError(); }
    let overlay: Overlay | null = null, damagedOverlay = false;
    try { overlay = unpackOverlay(readOptional(path.join(root, 'v2-settings-overlay.json'))); } catch { damagedOverlay = true; }
    return { disk, meta, floor, overlay, damagedOverlay };
}

function inspectDiskState(
    filePath: string, root: string, invalidControl: boolean, minGeneration: number,
    cachedGeneration: Generation | null, onGeneration: (gen: Generation) => void,
    bytes = readOptional(filePath),
): DiskView {
    const prep = prepareDiskInspect(root, invalidControl, bytes);
    const gen = loadGeneration(root, Math.max(minGeneration, prep.overlay?.generation ?? 0, prep.floor ? 1 : 0), cachedGeneration);
    return finishInspectDiskState(filePath, root, bytes, prep, gen, onGeneration);
}

async function inspectDiskStateAsync(s: DurableCore, bytes: Buffer | null): Promise<{ view: DiskView; verified: VerifiedHistoryContext }> {
    const prep = prepareDiskInspect(s.rt, s.ic, bytes);
    const loaded = await loadGenerationAsync(s.rt, Math.max(s.gn, prep.overlay?.generation ?? 0, prep.floor ? 1 : 0), s.cg);
    return { view: finishInspectDiskState(s.fp, s.rt, bytes, prep, loaded.generation, gen => { s.cg = gen; s.gn = gen.receipt.generation; }, s), verified: loaded.verified };
}

// A prune is a set of conditional removals and missing-since updates. A peer
// may have reopened a workspace or added another one since the scan.
function mergeWorkspacePrune(global: JsonMap, base: JsonMap, local: JsonMap): void {
    if (!object(global.v2StorageMeta)) { return; }
    const current = workspaceMap(global.v2StorageMeta);
    const prior = workspaceMap(base.v2StorageMeta);
    const next = workspaceMap(local.v2StorageMeta);
    const tombstones = { ...current.prunedWorkspaceTombstones };
    for (const [id, entry] of Object.entries(prior.workspaceIndex)) {
        const staged = next.workspaceIndex[id];
        if (deepEqual(staged, entry) || !deepEqual(current.workspaceIndex[id], entry)
            || !deepEqual(current.v2Workspaces[id], prior.v2Workspaces[id])) { continue; }
        if (staged) { current.workspaceIndex[id] = staged; }
        else {
            delete current.workspaceIndex[id];
            delete current.v2Workspaces[id];
            const tombstone = next.prunedWorkspaceTombstones?.[id];
            if (tombstone) { tombstones[id] = tombstone; }
        }
    }
    for (const [id, tombstone] of Object.entries(prior.prunedWorkspaceTombstones ?? {})) {
        if (!next.prunedWorkspaceTombstones?.[id] && deepEqual(tombstones[id], tombstone)) { delete tombstones[id]; }
    }
    Object.assign(global.v2StorageMeta, current);
    if (Object.keys(tombstones).length) { global.v2StorageMeta.prunedWorkspaceTombstones = tombstones; }
    else { delete global.v2StorageMeta.prunedWorkspaceTombstones; }
}

function shallowWorkspaces(
    workspaces: Record<string, Record<string, unknown>>,
    onBucket?: (wsKey: string, copy: Record<string, unknown>) => void,
): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(workspaces)) {
        const copy: Record<string, unknown> = { ...v };
        onBucket?.(k, copy);
        Object.defineProperty(out, k, { value: copy, enumerable: true, writable: true, configurable: true });
    }
    return out;
}

function snapshotEnvelopeForCommit(source: DurableStateFile, maps: DirtyMapsView, targetVersion: number): DurableStateFile {
    const globalOut: DurableGlobalState = { ...source.global };
    const cloneKeys = new Set<string>([...maps.dg, ...maps.sg].filter(([, v]) => v <= targetVersion).map(([k]) => k));
    if (maps.da.size) { cloneKeys.add('appSettings'); }
    if (maps.db.size || cloneKeys.has('__workspacePrune__')) { cloneKeys.add('v2StorageMeta'); }
    for (const k of cloneKeys) { if (hasOwn(globalOut, k)) { globalOut[k] = clonePlainJson(globalOut[k]); } }
    return {
        version: source.version,
        global: globalOut,
        workspaces: shallowWorkspaces(source.workspaces, (wsKey, copy) => {
            for (const m of [maps.dw.get(wsKey), maps.sw.get(wsKey)]) {
                if (m) { for (const [k, v] of m) { if (v <= targetVersion && hasOwn(copy, k)) { copy[k] = clonePlainJson(copy[k]); } } }
            }
        }),
    };
}

function mergeStateWithDisk(
    diskData: DurableStateFile,
    localSnapshot: DurableStateFile,
    baseData: DurableStateFile,
    targetVersion: number,
    maps: DirtyMapsView,
): DurableStateFile {
    const merged: DurableStateFile = { version: diskData.version, global: { ...diskData.global }, workspaces: shallowWorkspaces(diskData.workspaces) };
    if ((maps.dg.has('__workspacePrune__') || maps.db.size > 0) && hasOwn(merged.global, 'v2StorageMeta')) {
        merged.global.v2StorageMeta = clonePlainJson(merged.global.v2StorageMeta);
    }
    if (maps.dg.has('__workspacePrune__')) {
        mergeWorkspacePrune(merged.global, baseData.global, localSnapshot.global);
    }
    if (maps.db.size) {
        const staged = workspaceMap(localSnapshot.global.v2StorageMeta), prior = workspaceMap(baseData.global.v2StorageMeta);
        for (const [key, fields] of maps.db) {
            for (const [field, revision] of fields) {
                if (revision > targetVersion) { continue; }
                const dest = mutableWorkspaceBucket(merged.global, staged.workspaceIndex[key].roots);
                const value = staged.v2Workspaces[key][field];
                const baseValue = prior.v2Workspaces[key]?.[field];
                const committed = dest[field];
                if (field === 'monitorSnapshotState' && object(committed) && object(committed.gmConversations)) {
                    if (!object(value)) { throw storageError('EWORKSPACEHISTORY'); }
                    dest[field] = {
                        ...mergeConcurrentValue(field, baseValue, committed, value) as JsonMap,
                        gmConversations: preserveWorkspaceHistories(committed, value),
                    };
                } else {
                    dest[field] = mergeConcurrentValue(field, baseValue, committed, value);
                }
            }
        }
    }

    for (const [k, ver] of maps.sg) {
        if (ver <= targetVersion && !hasOwn(merged.global, k) && hasOwn(localSnapshot.global, k)) {
            merged.global[k] = deepClone(localSnapshot.global[k]);
        }
    }

    const appFields = maps.da;
    const handledAppViaFields = appFields.size > 0
        && isPlainObject(localSnapshot.global.appSettings)
        && [...appFields.values()].some(v => v <= targetVersion);
    if (handledAppViaFields) {
        const diskSettings: Record<string, unknown> = isPlainObject(merged.global.appSettings)
            ? deepClone(merged.global.appSettings)
            : {};
        const localSettings = localSnapshot.global.appSettings as Record<string, unknown>;
        let curPatched = false, fxPatched = false;
        for (const [fieldKey, fieldVer] of appFields) {
            if (fieldVer <= targetVersion && hasOwn(localSettings, fieldKey)) {
                diskSettings[fieldKey] = deepClone(localSettings[fieldKey]);
                if (fieldKey === 'displayCurrency') { curPatched = true; }
                if (fieldKey === 'customFxRate' || fieldKey === 'customFxCurrency') { fxPatched = true; }
            }
        }
        if (curPatched && !fxPatched) {
            const reconciledFx = switchDisplayCurrency(diskSettings, diskSettings.displayCurrency);
            diskSettings.displayCurrency = reconciledFx.displayCurrency;
            diskSettings.customFxRate = reconciledFx.customFxRate;
            diskSettings.customFxCurrency = reconciledFx.customFxCurrency;
        }
        merged.global.appSettings = diskSettings;
    }

    for (const [k, ver] of maps.dg) {
        if (k === '__workspacePrune__' || (k === 'appSettings' && handledAppViaFields) || ver > targetVersion) { continue; }
        if (!hasOwn(localSnapshot.global, k)) { delete merged.global[k]; continue; }
        merged.global[k] = hasOwn(merged.global, k)
            ? mergeConcurrentValue(k, baseData.global[k], merged.global[k], localSnapshot.global[k])
            : deepClone(localSnapshot.global[k]);
    }
    // Whole-object migrations, restores and stale snapshots cannot replace
    // the reserved slot, even when the current value is from a newer schema.
    const palette = diskData.global.appSettings?.paletteProfile;
    if (palette !== undefined) { patchAppSettings(merged.global, { paletteProfile: deepClone(palette) }); }
    else if (isPlainObject(merged.global.appSettings) && hasOwn(merged.global.appSettings, 'paletteProfile')) {
        const nextApp = { ...merged.global.appSettings };
        delete nextApp.paletteProfile;
        merged.global.appSettings = nextApp;
    }

    for (const [wsKey, seededMap] of maps.sw) {
        const localWs = localSnapshot.workspaces[wsKey];
        if (!localWs) { continue; }
        for (const [k, ver] of seededMap) {
            if (ver > targetVersion || !hasOwn(localWs, k)) { continue; }
            ensureWorkspace(merged.workspaces, wsKey);
            if (!hasOwn(merged.workspaces[wsKey], k)) {
                merged.workspaces[wsKey][k] = deepClone(localWs[k]);
            }
        }
    }

    for (const [wsKey, dirtyMap] of maps.dw) {
        const localWs = localSnapshot.workspaces[wsKey];
        if (!localWs) { continue; }
        ensureWorkspace(merged.workspaces, wsKey);
        const baseWs = hasOwn(baseData.workspaces, wsKey) ? baseData.workspaces[wsKey] : {};
        for (const [k, ver] of dirtyMap) {
            if (ver > targetVersion) { continue; }
            if (!hasOwn(localWs, k)) { delete merged.workspaces[wsKey][k]; continue; }
            merged.workspaces[wsKey][k] = hasOwn(merged.workspaces[wsKey], k)
                ? mergeConcurrentValue(k, baseWs[k], merged.workspaces[wsKey][k], localWs[k])
                : deepClone(localWs[k]);
        }
    }

    return merged;
}

function reconcileInMemoryAfterMerge(
    data: DurableStateFile,
    merged: DurableStateFile,
    targetVersion: number,
    prevBaseGlobal: Record<string, unknown>,
    maps: DirtyMapsView,
    unseenExt: Map<string, { base: unknown; disk: unknown }>,
    deferredGlobal?: ReadonlySet<string>,
    diskGlobalBeforeMerge?: Record<string, unknown>,
): boolean {
    let extChanged = false;
    const pending = { ...merged, global: { ...merged.global, v2StorageMeta: deepClone(merged.global.v2StorageMeta) } };
    if ((maps.dg.get('__workspacePrune__') ?? 0) > targetVersion) { mergeWorkspacePrune(pending.global, prevBaseGlobal, data.global); }
    const staged = workspaceMap(data.global.v2StorageMeta);
    for (const [key, fields] of maps.db) {
        for (const [field, revision] of fields) {
            if (revision > targetVersion) { mutableWorkspaceBucket(pending.global, staged.workspaceIndex[key].roots)[field] = staged.v2Workspaces[key][field]; }
        }
    }
    if (pending.global.v2StorageMeta !== undefined) { data.global.v2StorageMeta = pending.global.v2StorageMeta; }
    else { delete data.global.v2StorageMeta; }
    for (const key of Object.keys(data.global)) {
        if (key !== 'v2StorageMeta' && !hasOwn(merged.global, key) && (maps.dg.get(key) ?? 0) <= targetVersion && !deferredGlobal?.has(key)) {
            delete data.global[key];
        }
    }
    for (const [k, v] of Object.entries(merged.global)) {
        if (k === 'v2StorageMeta') { continue; }
        const dirtyVer = maps.dg.get(k);
        if (k === 'appSettings' && dirtyVer !== undefined && dirtyVer > targetVersion && isPlainObject(v) && isPlainObject(data.global[k])) {
            // A newer whole-object update owns its pending value. Replacing it
            // with the just-committed palette would discard the queued update.
            if (![...maps.da.values()].includes(dirtyVer)) { continue; }
            const reconciled: Record<string, unknown> = deepClone(v);
            const currentLocal = data.global[k] as Record<string, unknown>;
            for (const [fieldKey, fieldVer] of maps.da) {
                if (fieldVer > targetVersion && hasOwn(currentLocal, fieldKey)) {
                    reconciled[fieldKey] = deepClone(currentLocal[fieldKey]);
                }
            }
            if (!deepEqual(data.global[k], reconciled)) { extChanged = true; }
            data.global[k] = reconciled;
            continue;
        }
        if (dirtyVer === undefined || dirtyVer <= targetVersion) {
            if (deferredGlobal?.has(k) && hasOwn(data.global, k)) {
                if (k === 'accountSnapshots' && isAccountSnapshotArray(v) && isAccountSnapshotArray(data.global[k])) {
                    const nextVal = mergeAccountSnapshotArrays3Way(prevBaseGlobal[k], v, data.global[k]);
                    if (dirtyVer === undefined && !deepEqual(prevBaseGlobal[k], diskGlobalBeforeMerge ? diskGlobalBeforeMerge[k] : v)) {
                        const existing = unseenExt.get(k);
                        unseenExt.set(k, { base: existing ? existing.base : deepClone(prevBaseGlobal[k]), disk: deepClone(v) });
                    }
                    if (!deepEqual(data.global[k], nextVal)) { extChanged = true; }
                    data.global[k] = nextVal;
                }
                continue;
            }
            if (dirtyVer === undefined && DEEP_MERGE_OBJECT_KEYS.has(k) && !deepEqual(prevBaseGlobal[k], v)) {
                const existing = unseenExt.get(k);
                unseenExt.set(k, { base: existing ? existing.base : deepClone(prevBaseGlobal[k]), disk: deepClone(v) });
            }
            if (!hasOwn(data.global, k) || !deepEqual(data.global[k], v)) {
                extChanged = true;
                data.global[k] = clonePlainJson(v);
            }
        }
    }
    for (const [wsKey, wsObj] of Object.entries(merged.workspaces)) {
        ensureWorkspace(data.workspaces, wsKey);
        const dirtyWs = maps.dw.get(wsKey);
        for (const [k, v] of Object.entries(wsObj)) {
            const dirtyVer = dirtyWs?.get(k);
            if (dirtyVer === undefined || dirtyVer <= targetVersion) {
                if (!hasOwn(data.workspaces[wsKey], k) || !deepEqual(data.workspaces[wsKey][k], v)) {
                    extChanged = true;
                    data.workspaces[wsKey][k] = clonePlainJson(v);
                }
            }
        }
    }
    return extChanged;
}

function clearDirtyMapsUpTo(maps: DirtyMapsView, version: number): void {
    for (const outer of [maps.db, maps.dw, maps.sw]) {
        for (const [key, inner] of outer) {
            for (const [field, rev] of inner) { if (rev <= version) { inner.delete(field); } }
            if (!inner.size) { outer.delete(key); }
        }
    }
    for (const map of [maps.dg, maps.da, maps.sg]) {
        for (const [k, v] of map) { if (v <= version) { map.delete(k); } }
    }
}

function clearCoreTimers(s: DurableCore): void {
    if (s.tm) { clearTimeout(s.tm); s.tm = undefined; }
    if (s.rtm) { clearTimeout(s.rtm); s.rtm = undefined; }
}

function noteCoreSettings(s: DurableCore, key: string, value: unknown): void {
    if (!['appSettings', 'languagePreference', 'customModelPricing'].includes(key)) { return; }
    for (const [slot, time] of settingTouches({ [key]: s.dt.global[key] }, { [key]: value }, Date.now())) { s.st.set(slot, time); }
}

function withDeferredDirty(maps: DirtyMapsView, deferred: ReadonlySet<string>, global: Record<string, unknown>, ver: number): DirtyMapsView {
    if (!deferred.size) { return maps; }
    const dg = new Map(maps.dg);
    for (const k of deferred) { if (hasOwn(global, k) && !dg.has(k)) { dg.set(k, ver); } }
    return { ...maps, dg };
}

function pruneDeferred(s: DurableCore): void {
    for (const k of [...s.df]) {
        if (!hasOwn(s.dt.global, k) || (hasOwn(s.bd.global, k) && samePersisted(k, s.bd.global[k], s.dt.global[k]))) { s.df.delete(k); }
    }
}

function settledOrPendingReceipt(s: DurableCore): Promise<DurableStateCommitReceipt> {
    return s.pv > s.wv ? waitForCommitCore(s, s.pv) : Promise.resolve(getCoreCommitStatus(s));
}

function rememberUnseenActivity(s: DurableCore, base: unknown, disk: unknown): void {
    if (deepEqual(base, disk)) { return; }
    const previous = s.ue.get('activityTrackerState');
    s.ue.set('activityTrackerState', { base: previous ? previous.base : base, disk });
}

function readCoreForHost(s: DurableCore, before = publicationStamp(s.fp, s.rt)): DurableStateFile {
    let data: DurableStateFile;
    s.historyReceipt = undefined;
    try {
        const view = inspectDiskState(s.fp, s.rt, s.ic, s.gn, s.cg, gen => { s.cg = gen; s.gn = gen.receipt.generation; });
        data = view.data;
        s.historyReceipt = view.historyReceipt;
        s.sy = view.synced;
        s.activityRejected = view.activityRejected;
        // Without an existing v2 generation, the complete original must
        // project successfully for the mandatory v1 rollback snapshot.
        s.ic = Boolean(view.activityRejected && !view.generation);
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code !== 'EINVALIDSTATE' && code !== 'EUNSAFEPROJECTION') { throw error; }
        s.sy = false;
        s.ic = true;
        s.activityRejected = code === 'EUNSAFEPROJECTION';
        data = { version: 1, global: {}, workspaces: {} };
    }
    s.rs = publicationStamp(s.fp, s.rt) === before ? before : undefined;
    return data;
}

function getCoreCommitStatus(s: DurableCore): DurableStateCommitReceipt {
    if (s.pv <= s.wv) {
        return s.ic
            ? makeCommitReceipt(false, s.wv, s.pv, 'failed', false, undefined, s.activityRejected ? 'EUNSAFEPROJECTION' : 'EINVALIDSTATE')
            : makeCommitReceipt(true, s.wv, s.pv, 'committed', false);
    }
    const active = Boolean(s.rtm || s.tm || s.fi);
    const retryScheduled = Boolean(s.rtm || (s.tm && s.cf > 0));
    return makeCommitReceipt(false, s.wv, s.pv, active ? 'pending' : 'failed', retryScheduled, s.le, s.lc);
}

function waitForCommitCore(s: DurableCore, targetRevision = s.pv): Promise<DurableStateCommitReceipt> {
    const target = Math.max(0, Math.floor(targetRevision));
    if (s.wv >= target) {
        return Promise.resolve(s.ic ? getCoreCommitStatus(s) : makeCommitReceipt(true, s.wv, s.pv, 'committed', false));
    }
    if (!s.fi && !s.tm && !s.rtm && s.cf > 0) {
        return Promise.resolve(makeCommitReceipt(false, s.wv, s.pv, 'failed', false, s.le, s.lc));
    }
    return new Promise<DurableStateCommitReceipt>(resolve => {
        const waiters = s.wt.get(target) || [];
        waiters.push(resolve);
        s.wt.set(target, waiters);
    });
}

function scheduleCoreSave(s: DurableCore, telemetry = false): Promise<DurableStateCommitReceipt> {
    if (!s.rtm && s.cf > s.mr) { s.cf = 0; }
    const version = ++s.pv;
    if (s.df.size) {
        for (const k of s.df) { if (hasOwn(s.dt.global, k) && !s.m.dg.has(k)) { s.m.dg.set(k, version); } }
        s.df.clear();
    }
    const pending = new Promise<DurableStateCommitReceipt>(resolve => {
        const waiters = s.wt.get(version) || [];
        waiters.push(resolve);
        s.wt.set(version, waiters);
    });
    if (s.rtm) { clearTimeout(s.rtm); s.rtm = undefined; }
    if (s.tm) { clearTimeout(s.tm); }
    const now = monotonicNowMs();
    if (telemetry) {
        s.tf = Math.min(s.tf, now);
        s.td = Math.min(s.tf + 10_000, now + (s.dm ?? 3000));
    } else {
        s.sf = Math.min(s.sf, now);
        s.sd = Math.min(s.sf + 500, now + (s.dm ?? 150));
    }
    s.tm = setTimeout(() => { s.tm = undefined; void flushCore(s); }, Math.max(0, Math.min(s.sd, s.td) - now));
    return pending;
}

function scheduleCoreRetry(s: DurableCore): boolean {
    if (s.disposed || s.pv <= s.wv || s.cu > monotonicNowMs() || FATAL_STORAGE_CODES.has(s.lc ?? '')) { return false; }
    if (s.rtm) { return true; }
    if (s.mr <= 0 || s.cf > s.mr) { return false; }
    if (s.tm) { return true; }
    const delayMs = Math.min(MAX_RETRY_DELAY_MS, Math.max(0, s.rd * Math.pow(2, Math.min(Math.max(0, s.cf - 1), 10))));
    s.rtm = setTimeout(() => { s.rtm = undefined; void flushCore(s); }, delayMs);
    if (typeof s.rtm.unref === 'function') { s.rtm.unref(); }
    return true;
}

function setCoreValue(
    s: DurableCore,
    kind: 'global' | 'workspace',
    key: string,
    value: unknown,
    workspaceKey?: string,
    isExplicitWrite = true,
): Promise<DurableStateCommitReceipt> {
    const nextVersion = s.pv + 1;
    if (kind === 'global' && key === 'activityTrackerState' && s.activityRejected) {
        return Promise.resolve(makeCommitReceipt(false, s.wv, s.pv, 'failed', false, undefined, 'EUNSAFEPROJECTION'));
    }
    if (key === 'appSettings') { value = publicSettings(value); }
    if (isExplicitWrite) { registerLiveAccountEmailsFromValue(value); }
    value = frozenCopy(value);
    validWrite(value);
    if (['__proto__', 'constructor', 'prototype', 'v2StorageMeta', 'paletteProfile'].includes(key)) { throw storageError('ERESERVEDKEY'); }
    const canShortCircuit = isExplicitWrite && s.sy && !s.ic && s.cf === 0 && s.rs !== undefined;
    if (kind === 'global') {
        let effectiveValue = value;
        const unseen = isExplicitWrite ? s.ue.get(key) : undefined;
        const hadUnseenExternal = Boolean(isExplicitWrite && unseen && supportedAccounting(key, value));
        if (isExplicitWrite) {
            // Activity needs the installation key under the writer fence. Keep
            // its original unseen base until the staged revision is committed.
            if (unseen && key !== 'activityTrackerState' && supportedAccounting(key, value)) {
                s.ue.delete(key);
                effectiveValue = mergeConcurrentValue(key, unseen.base, unseen.disk, value);
                if (!deepEqual(effectiveValue, value)) { s.ec = true; }
            } else if (key === 'quotaCapState' && isPlainObject(effectiveValue)) {
                effectiveValue = normalizeQuotaCapPersistedState(effectiveValue);
            }
        }
        if (canShortCircuit && !hadUnseenExternal) {
            if (!s.m.sg.has(key) && (hasOwn(s.dt.global, key) ? samePersisted(key, s.dt.global[key], effectiveValue) : effectiveValue === undefined)) {
                return settledOrPendingReceipt(s);
            }
            if (key === 'accountSnapshots' && !(s.fi && s.m.dg.has(key)) && hasOwn(s.bd.global, key)
                && isAccountSnapshotTimestampWithinCoalesceWindow(s.bd.global[key], effectiveValue)) {
                s.dt.global[key] = effectiveValue;
                s.m.sg.delete(key);
                if (s.pv > s.wv && !s.fi) { s.m.dg.set(key, s.pv); s.df.delete(key); }
                else { s.df.add(key); }
                return settledOrPendingReceipt(s);
            }
        }
        s.df.delete(key);
        noteCoreSettings(s, key, effectiveValue);
        s.dt.global[key] = effectiveValue;
        if (isExplicitWrite) {
            s.m.dg.set(key, nextVersion);
            s.m.sg.delete(key);
        } else if (!s.m.dg.has(key)) {
            s.m.sg.set(key, nextVersion);
        }
    } else {
        const bucketKey = workspaceKey || '__default__';
        if (canShortCircuit && !s.m.sw.get(bucketKey)?.has(key)) {
            const ws = hasOwn(s.dt.workspaces, bucketKey) ? s.dt.workspaces[bucketKey] : undefined;
            if (ws && hasOwn(ws, key) ? deepEqual(ws[key], value, true) : value === undefined) {
                return settledOrPendingReceipt(s);
            }
        }
        ensureWorkspace(s.dt.workspaces, bucketKey)[key] = value;
        if (isExplicitWrite) {
            let wsDirty = s.m.dw.get(bucketKey);
            if (!wsDirty) { wsDirty = new Map(); s.m.dw.set(bucketKey, wsDirty); }
            wsDirty.set(key, nextVersion);
            s.m.sw.get(bucketKey)?.delete(key);
        } else if (!s.m.dw.get(bucketKey)?.has(key)) {
            let wsSeeded = s.m.sw.get(bucketKey);
            if (!wsSeeded) { wsSeeded = new Map(); s.m.sw.set(bucketKey, wsSeeded); }
            wsSeeded.set(key, nextVersion);
        }
    }
    // Queue the weekly mirror with quotaRunwayState, without adding it to
    // globalTelemetry, which also controls legacy Memento imports.
    return scheduleCoreSave(s, globalTelemetry.includes(key) || key === 'quotaRunwayWeeklyBuckets' || key === 'monitorSnapshotState');
}

function createCoreBucket(s: DurableCore, kind: 'global' | 'workspace', workspaceKey?: string, fallback?: StateBucket): StateBucket {
    return {
        get: <T>(key: string, defaultValue: T): T => {
            if (kind === 'global') {
                if (key === 'activityTrackerState' && s.activityRejected) { throw storageError('EUNSAFEPROJECTION'); }
                if (key !== 'activityTrackerState' || !s.m.dg.has(key)) { s.ue.delete(key); }
            }
            const bucket = workspaceKey || '__default__';
            const source = kind === 'global' ? s.dt.global : hasOwn(s.dt.workspaces, bucket) ? s.dt.workspaces[bucket] : {};
            if (hasOwn(source, key)) { return frozenCopy(key === 'appSettings' ? publicSettings(source[key]) : source[key]) as T; }
            if (s.ic || !fallback || !MEMENTO_FALLBACK_ALLOWLIST.has(key)) { return defaultValue; }
            const fallbackValue = fallback.get<T>(key, defaultValue);
            if (!mirrorable(key, fallbackValue)) { return defaultValue; }
            if (!deepEqual(fallbackValue, defaultValue)) { void setCoreValue(s, kind, key, fallbackValue, workspaceKey, false); }
            return frozenCopy(fallbackValue);
        },
        update: async (key: string, value: unknown): Promise<void> => {
            const receipt = await setCoreValue(s, kind, key, value, workspaceKey, true);
            if (receipt.committed && fallback && mirrorable(key, value) && !deepEqual(fallback.get(key, undefined), value)) {
                await fallback.update(key, value);
            }
            return receipt as unknown as void;
        },
    };
}

async function flushCore(s: DurableCore, transaction?: PaletteCommit | FxCommit, resume?: string): Promise<DurableStateCommitReceipt> {
    if (s.fi) { return await s.fi; }
    if (!transaction && !resume && s.pv <= s.wv) { return getCoreCommitStatus(s); }

    const palette = transaction && 'base' in transaction ? transaction : undefined;
    const fx = transaction && 'expectedCurrency' in transaction ? transaction : undefined;
    const priorReceipt = transaction && getCoreCommitStatus(s);
    const targetVersion = s.pv;
    // Freeze the revision map with its values before awaiting any locks. A
    // later update to the same field must not erase this commit's write set.
    const dirty = structuredClone(resume ? s.m : withDeferredDirty(s.m, s.df, s.dt.global, targetVersion));
    const localSnapshot = snapshotEnvelopeForCommit(s.dt, dirty, targetVersion);
    const snapshotBaseData = s.bd;
    const unseenActivity = s.ue.get('activityTrackerState');
    const imports = new Map(s.li);
    const touches = new Map(s.st);
    s.sf = s.sd = s.tf = s.td = Infinity;

    s.fi = (async (): Promise<DurableStateCommitReceipt> => {
        const locks: FencedLockHandle[] = [];
        let writeSucceeded = false;
        let failureMessage: string | undefined;
        let failureCode: string | undefined;
        try {
            await Promise.resolve();
            if (s.cu > monotonicNowMs()) { throw storageError('EWRITECIRCUIT'); }
            if (s.ic) {
                if (publicationStamp(s.fp, s.rt) === s.rs) { throw storageError(s.activityRejected ? 'EUNSAFEPROJECTION' : 'EINVALIDSTATE'); }
                const candidate = readOptional(s.fp);
                if (!candidate) { throw storageError('EINVALIDSTATE'); }
                readLegacyEnvelope(candidate);
            }
            privateDirectory(path.dirname(s.fp));
            privateDirectory(s.rt);
            locks.push(await acquireFencedLockFile(path.join(s.rt, 'manifest.lock'), s.lo));
            const initialStamp = await controlStamp(s.fp);
            const expectedBytes = initialStamp === '-' ? null : await fs.promises.readFile(s.fp);
            if (await controlStamp(s.fp) !== initialStamp) { throw storageError('ELOCKLOST'); }
            const { view, verified } = await inspectDiskStateAsync(s, expectedBytes);
            if (view.activityRejected) {
                s.activityRejected = true;
                if (!view.generation || resume || palette || dirty.dg.has('activityTrackerState')
                    || [...imports.values()].some(source => source.kind === 'global' && hasOwn(source.values, 'activityTrackerState'))) {
                    throw storageError('EUNSAFEPROJECTION');
                }
            }
            // A publication retry is pinned to one already decided head. It
            // cannot merge legacy input, authorize a new decision or run CAS.
            if (resume) {
                const head = view.generation;
                if (s.disposed || head?.receipt.checksum !== resume || view.legacyUntil) { throw storageError('ELOCKLOST'); }
                const { control, overlay, sourceDigest } = head.manifest;
                const target = digest(JSON.stringify(envelopeWithFence(control, head.receipt.generation)));
                if (overlay.legacyWriterActiveUntilMs || overlay.lastObservedEnvelopeSha256 !== target
                    || ![sourceDigest, target].includes(digest(expectedBytes ?? ''))) { throw storageError('ELOCKLOST'); }
            }
            if (palette) {
                const current = storedPalette(view.data.global);
                if (!current || s.disposed || view.legacyUntil > Date.now()) { throw storageError(); }
                if (current.rev !== palette.base.rev || !deepEqual(current, palette.base)) {
                    palette.conflict = true;
                    throw storageError('EPALETTECONFLICT');
                }
            }
            const fence: Fence = async () => {
                for (let offset = 0; offset < locks.length; offset += 16) {
                    if (!(await Promise.all(locks.slice(offset, offset + 16).map(lock => lock.verifyOwned()))).every(Boolean)) { throw storageError('ELOCKLOST'); }
                }
            };
            const sourceFence: Fence = async () => {
                await fence();
                if (await controlStamp(s.fp) !== initialStamp) { throw storageError('ELOCKLOST'); }
            };
            const key = await installationKey(s.rt, fence);
            const keyDigest = digest(key);
            if (view.generation && view.generation.manifest.installationKeyDigest !== keyDigest) { throw storageError('EINSTALLATIONKEY'); }
            for (const name of versionedAccountingKeys) {
                if (dirty.dg.has(name) && !supportedAccounting(name, localSnapshot.global[name])) { throw storageError('EUNSAFEPROJECTION'); }
            }
            const rollbackFile = path.join(s.rt, 'v1-rollback.json.gz');
            let originalRollback: JsonMap | undefined;
            if (!view.generation) {
                const original = migrationProjection(view.disk, key);
                const settings = rawEnvelope(original.rollback).global.appSettings;
                if (settings) { delete settings.paletteProfile; }
                verifyRollbackEnvelope(original.rollback);
                originalRollback = original.rollback;
            }
            const merged = mergeStateWithDisk(view.data, localSnapshot, snapshotBaseData, targetVersion, dirty);
            if (palette) { patchAppSettings(merged.global, { paletteProfile: palette.candidate }); }
            if (view.legacyUntil > Date.now() && view.bytes) {
                const settings = mergePendingSettings(view.data.global, snapshotBaseData.global, localSnapshot.global, touches, fs.statSync(s.fp).mtimeMs);
                for (const name of ['appSettings', 'languagePreference', 'customModelPricing']) {
                    if (Object.hasOwn(settings, name)) { merged.global[name] = settings[name]; } else { delete merged.global[name]; }
                }
            }
            if (fx) {
                if (s.disposed || normalizeAppSettings(merged.global.appSettings).displayCurrency !== fx.expectedCurrency) {
                    fx.conflict = true;
                    throw storageError('EFXCONFLICT');
                }
                const { customFxRate, customFxCurrency } = bindCustomFxRate(fx.expectedCurrency, fx.rate);
                patchAppSettings(merged.global, { customFxRate, customFxCurrency });
            }
            let localActivity: unknown;
            for (const k of ['gmTrackerState', 'gmDetailedSummary', 'activityTrackerState']) {
                const base = k === 'activityTrackerState' && unseenActivity ? unseenActivity.base : snapshotBaseData.global[k];
                const disk = view.data.global[k], local = localSnapshot.global[k];
                if (!dirty.dg.has(k) || deepEqual(disk, base) || deepEqual(disk, local)) { continue; }
                if (k === 'activityTrackerState') {
                    // Project each input independently. Merging the raw fields
                    // first can splice a local pre-digest onto a peer's proof.
                    localActivity = keyedActivity(local, key);
                    merged.global[k] = mergeLegacyGlobalKey(k, keyedActivity(disk, key), keyedActivity(base, key), localActivity);
                } else {
                    merged.global[k] = mergeLegacyGlobalKey(k, disk, base, local);
                }
            }
            const nextGen = (view.generation?.receipt.generation ?? 0) + (resume ? 0 : 1);
            const nowMsForPrune = Date.now();
            if (!resume && !dirty.dg.has('__workspacePrune__') && nowMsForPrune - s.pa >= 60_000) {
                s.pa = nowMsForPrune;
                pruneWorkspaceMapOnEnvelope(merged, s.bw.values(), nextGen, nowMsForPrune);
            }
            const existingMeta = view.generation?.manifest.control.global;
            const oldMeta = object(existingMeta) && object(existingMeta.v2StorageMeta) ? existingMeta.v2StorageMeta : {};
            const swept: JsonMap = { ...(object(oldMeta.sweptMementoScopes) ? oldMeta.sweptMementoScopes : {}) };
            for (const [scope, source] of imports) {
                const bucket = source.kind === 'global' ? merged.global : ensureWorkspace(merged.workspaces, source.workspace!);
                const previous = swept[scope];
                const importedKeyDigests = object(previous) && object(previous.importedKeyDigests) ? { ...previous.importedKeyDigests } : Object.create(null);
                let changed = false;
                for (const [property, value] of Object.entries(source.values)) {
                    const valueDigest = crypto.createHmac('sha256', key).update(canonical([scope, property, value])).digest('hex');
                    if (importedKeyDigests[property] === valueDigest) { continue; }
                    const input = source.kind === 'global'
                        ? { version: 1, global: { [property]: value }, workspaces: {} }
                        : { version: 1, global: {}, workspaces: { [source.workspace!]: { [property]: value } } };
                    const mProjected = migrationProjection(input, key);
                    verifyRollbackEnvelope(mProjected.rollback);
                    const state = rawEnvelope(restoreWorkspaceState(mProjected.control, mProjected.shards, key));
                    const projected = source.kind === 'global' ? state.global[property] : state.workspaces[source.workspace!]?.[property];
                    if (projected === undefined) { throw storageError('EMEMENTOIMPORT'); }
                    bucket[property] = source.kind === 'global'
                        ? mergeLegacyGlobalKey(property, bucket[property], undefined, projected)
                        : (property === 'monitorSnapshotState' && isPlainObject(bucket[property]) && isPlainObject(projected)
                            ? mergeMonitorSnapshotStateCoexistence(undefined, undefined, bucket[property] as Record<string, unknown>, projected)
                            : mergeLegacyDelta(bucket[property], undefined, projected));
                    importedKeyDigests[property] = valueDigest;
                    changed = true;
                }
                if (!changed) { continue; }
                const destinations = Object.fromEntries(Object.keys(source.values).map(property => [property, digest(canonical(bucket[property] ?? null))]));
                swept[scope] = {
                    manifestGen: nextGen, importedKeyDigests, destinationDigests: destinations,
                    identityBound: source.identityBound, importCommitted: true, cleanupCompleted: false,
                    cleanupStatus: 'deferred_coexistence', sizeGateStatus: 'deferred_coexistence',
                };
            }
            const projection = migrationProjection(merged, key);
            await yieldIo(s.rt);
            for (const lock of prepareShardLocks(projection.shards, view.generation)) {
                locks.push(await acquireFencedLockFile(path.join(s.rt, lock), s.lo));
            }
            locks.push(await acquireFencedLockFile(`${s.fp}.lock`, s.lo));
            await sourceFence();
            const lockedBytes = readOptional(s.fp);
            if (expectedBytes ? !lockedBytes?.equals(expectedBytes) : lockedBytes !== null) { throw storageError('ELOCKLOST'); }
            if (resume && loadGeneration(s.rt, nextGen, view.generation)?.receipt.checksum !== resume) { throw storageError('ELOCKLOST'); }
            if (view.generation) { await repairGeneration(s.rt, view.generation, sourceFence, verified); }
            const control = rawEnvelope(projection.control);
            verifyRollbackEnvelope(projection.rollback);
            const totals = projection.totals as unknown as JsonMap;
            if (Object.keys(swept).length) {
                control.global.v2StorageMeta = { ...(object(control.global.v2StorageMeta) ? control.global.v2StorageMeta : {}), sweptMementoScopes: swept };
            }
            const restored = rawEnvelope(restoreWorkspaceState(projection.control, projection.shards, key, true));
            if (palette && !deepEqual(restored.global.appSettings?.paletteProfile, palette.candidate)) { throw storageError('EV1PARITY'); }
            const slimBytes = JSON.stringify(envelopeWithFence(projection.control, nextGen));
            if (!parseStateFile(slimBytes) || Buffer.byteLength(slimBytes) > 1_500_000) { throw storageError('ECONTROLBUDGET'); }
            const now = Date.now();
            // Keep rejected legacy bytes in place even beyond the normal
            // coexistence window. Only the verified v2 activity may persist.
            const live = view.activityRejected || view.legacyUntil > now;
            const noOp = view.generation
                && sameShardMap(view.generation.shards, projection.shards)
                && canonical(view.generation.manifest.control) === canonical(projection.control)
                && view.overlay?.legacyWriterActiveUntilMs === (live ? view.legacyUntil : 0)
                && (!view.bytes || digest(view.bytes) === view.overlay.lastObservedEnvelopeSha256 || digest(view.bytes) === view.generation.manifest.sourceDigest)
                && deepEqual(restored, view.data);
            if (resume && !noOp) { throw storageError('ELOCKLOST'); }
            const sourceDigest = digest(expectedBytes ?? '');
            const sourceMeta = view.disk.global.v2StorageMeta;
            const diskFence = object(sourceMeta) ? Number(sourceMeta.lastWriterFence) : 0;
            const sanitizedDiskSettings = live
                ? migrationProjection({
                    version: 1, workspaces: {},
                    global: Object.fromEntries(Object.entries(view.disk.global).filter(([name]) => ['languagePreference', 'appSettings', 'customModelPricing'].includes(name))),
                }, key).rollback.global
                : control.global;
            if (!object(sanitizedDiskSettings)) { throw storageError('EUNSAFEPROJECTION'); }
            const overlay = buildOverlay(nextGen, live ? sourceDigest : digest(slimBytes), live ? diskFence : nextGen,
                sanitizedDiskSettings, control.global, view.overlay, live ? view.legacyUntil : 0, now);
            for (const [slot, time] of touches) { overlay.fieldUpdatedAtMs[slot] = time; }
            const stagedRollback = path.join(s.rt, 'rollback.pending.gz');
            const validate = (currentControl: JsonMap, shards: JsonMap): void => {
                if ((currentControl === projection.control || deepEqual(currentControl, projection.control))
                    && sameShardMap(projection.shards, shards)) { return; }
                if (!deepEqual(restoreWorkspaceState(currentControl, shards, key), restored)) { throw storageError('EV1PARITY'); }
            };
            const backup = originalRollback ? gzipSync(JSON.stringify(originalRollback)) : undefined;
            let rollbackBytes = readOptional(rollbackFile);
            if (view.generation && !rollbackBytes) {
                const interrupted = readOptional(stagedRollback);
                if (!interrupted || digest(interrupted) !== view.generation.manifest.rollbackDigest) { throw storageError('EROLLBACKUNAVAILABLE'); }
                await publish(rollbackFile, [interrupted], sourceFence);
                rollbackBytes = readOptional(rollbackFile);
            }
            if (view.generation && digest(rollbackBytes ?? '') !== view.generation.manifest.rollbackDigest) { throw storageError('EROLLBACKUNAVAILABLE'); }
            if (backup && originalRollback) {
                if (rollbackBytes && digest(rollbackBytes) !== digest(backup)) { throw storageError('EROLLBACKUNAVAILABLE'); }
                await publish(stagedRollback, [backup], sourceFence);
                const readBack = gunzipSync(fs.readFileSync(stagedRollback)).toString('utf8');
                if (readBack !== JSON.stringify(originalRollback)) { throw storageError('EV1PARITY'); }
                verifyRollbackEnvelope(JSON.parse(readBack));
            }
            const backupDigest = backup ? digest(backup) : view.generation?.manifest.rollbackDigest;
            if (!backupDigest) { throw storageError('EROLLBACKUNAVAILABLE'); }
            const generation = noOp && view.generation ? view.generation : await commitGeneration(
                s.rt, view.generation, projection, sourceDigest, totals, sourceFence, validate,
                backup ? Buffer.byteLength(JSON.stringify(originalRollback)) + backup.length : 0, overlay, backupDigest, keyDigest,
                palette ? checksum => { palette.checksum = checksum; } : undefined,
                verified,
            );
            s.cg = generation;
            s.gn = generation.receipt.generation;
            if (backup && !rollbackBytes) {
                await publish(rollbackFile, [backup], sourceFence);
                if (digest(readOptional(rollbackFile) ?? '') !== generation.manifest.rollbackDigest) { throw storageError('EROLLBACKUNAVAILABLE'); }
            }
            const persistedOverlay = packOverlay(generation.manifest.overlay);
            const overlayFile = path.join(s.rt, 'v2-settings-overlay.json');
            if (readOptional(overlayFile)?.toString('utf8') !== persistedOverlay) { await publish(overlayFile, [persistedOverlay], sourceFence); }
            const finalBytes = noOp ? JSON.stringify(envelopeWithFence(generation.manifest.control, generation.receipt.generation)) : slimBytes;
            if (!live && view.bytes?.toString('utf8') !== finalBytes) { await publish(s.fp, [finalBytes], sourceFence); }
            if (resume) {
                // A previous rename may have succeeded just before a directory
                // sync failed. Re-establish the barriers even for matching bytes.
                for (const dir of [path.join(s.rt, 'receipts-a'), path.join(s.rt, 'receipts-b'), path.dirname(s.fp), s.rt]) {
                    syncDirectory(dir);
                }
            }
            const completedFile = path.join(s.rt, 'control-published.json');
            const completed = JSON.stringify(generation.receipt.checksum);
            if (readOptional(completedFile)?.toString('utf8') !== completed) { await publish(completedFile, [completed], fence); }
            await fs.promises.rm(stagedRollback, { force: true });
            const nextHistory = noOp ? verified.history : [...verified.history, generation.receipt];
            await retireGenerations(s.rt, generation, fence, Date.now(), nextHistory);
            const stamp = publicationStamp(s.fp, s.rt);
            const observed = readOptional(s.fp);
            if (live ? !expectedBytes?.equals(observed ?? Buffer.alloc(0)) : observed?.toString('utf8') !== finalBytes) { throw storageError('ELOCKLOST'); }
            if (palette || resume) {
                const checked = inspectDiskState(s.fp, s.rt, false, s.gn, generation, () => {}, observed);
                if (checked.historyReceipt !== generation.receipt.checksum) { throw storageError('ELOCKLOST'); }
            }
            await fence();
            if (publicationStamp(s.fp, s.rt) !== stamp) { throw storageError('ELOCKLOST'); }
            const prevBaseGlobal = s.bd.global;
            const frozenRestored = deepFreezeVerified(restored);
            s.bd = frozenRestored;
            s.ls = '';
            s.cr = {
                checksum: generation.receipt.checksum,
                keyDigest,
                liveEmails: getLiveAccountEmails().join('\0'),
                data: frozenRestored,
            };
            if (dirty.dg.has('activityTrackerState')) {
                s.ue.delete('activityTrackerState');
                if (localActivity !== undefined) { rememberUnseenActivity(s, localActivity, s.bd.global.activityTrackerState); }
            } else {
                rememberUnseenActivity(s, prevBaseGlobal.activityTrackerState, s.bd.global.activityTrackerState);
            }
            if (reconcileInMemoryAfterMerge(s.dt, restored, targetVersion, prevBaseGlobal, s.m, s.ue, s.df, view.data.global)) { s.ec = true; }
            pruneDeferred(s);
            for (const [scope, source] of imports) { if (s.li.get(scope) === source) { s.li.delete(scope); } }
            for (const [slot, time] of touches) { if (s.st.get(slot) === time) { s.st.delete(slot); } }
            clearDirtyMapsUpTo(s.m, targetVersion);
            s.sy = true;
            s.ic = false;
            s.activityRejected = view.activityRejected;
            s.rs = stamp;
            s.historyReceipt = !live ? generation.receipt.checksum : undefined;
            writeSucceeded = true;
        } catch (err) {
            s.historyReceipt = undefined;
            if (transaction || resume) { s.rs = undefined; }
            failureCode = err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
                ? (err as { code: string }).code
                : undefined;
            if (['ENOSPC', 'EROFS', 'EDQUOT'].includes(failureCode ?? '')) { s.cu = monotonicNowMs() + 300_000; }
            if (failureCode === 'EINVALIDSTATE') { s.ic = true; }
            failureMessage = 'Durable state not committed';
            if (!transaction && !resume) { console.warn('[Antigravity Context Monitor] Durable state not committed:', failureCode ?? 'ESTORAGEUNAVAILABLE'); }
        } finally {
            for (const lock of locks.reverse()) { await lock.release(); }
        }

        if (transaction && priorReceipt) {
            // This one-shot transaction owns no ordinary revisions. A flush
            // waiting on the shared writer must still drain its own updates.
            transaction.committed = writeSucceeded;
            s.fi = null;
            if (!s.tm && s.pv > s.wv) { void flushCore(s); }
            return priorReceipt;
        }
        if (resume && !writeSucceeded) {
            s.fi = null;
            if (!s.tm && s.pv > s.wv) { void flushCore(s); }
            return makeCommitReceipt(false, s.wv, s.pv, 'failed', false, failureMessage, failureCode);
        }
        let receipt: DurableStateCommitReceipt;
        if (writeSucceeded) {
            s.cf = 0;
            s.le = undefined;
            s.lc = undefined;
            s.wv = Math.max(s.wv, targetVersion);
            receipt = makeCommitReceipt(true, s.wv, s.pv, 'committed', false);
            resolveWaitersUpTo(s.wt, s.wv, receipt);
            s.fi = null;
            if (!s.tm && s.pv > s.wv) { void flushCore(s); }
        } else {
            s.cf += 1;
            s.le = failureMessage || 'Durable state persistence failed';
            s.lc = failureCode;
            s.fi = null;
            const retryScheduled = scheduleCoreRetry(s);
            receipt = makeCommitReceipt(false, s.wv, s.pv, retryScheduled ? 'pending' : 'failed', retryScheduled, s.le, s.lc);
            if (!retryScheduled) {
                resolveWaitersUpTo(s.wt, targetVersion, receipt);
                // A newer write may fix the rejected value. Its timer may
                // already have fired or been consumed by a concurrent flush.
                if (!s.disposed && !s.tm && s.pv > targetVersion) { void flushCore(s); }
            }
        }
        return receipt;
    })();

    return await s.fi;
}

export class DurableState {
    private readonly _s: DurableCore;

    constructor(filePath: string = getDefaultStateFilePath(), options?: DurableStateOptions) {
        const s: DurableCore = {
            fp: filePath,
            rt: path.join(path.dirname(filePath), path.basename(filePath) === 'state-v1.json' ? 'telemetry-v2' : `telemetry-v2-${encodeShardId(path.basename(filePath))}`),
            gn: 0,
            cg: null,
            pa: 0,
            sy: false,
            ic: false,
            cu: 0,
            sf: Infinity,
            tf: Infinity,
            sd: Infinity,
            td: Infinity,
            st: new Map(),
            li: new Map(),
            lo: options?.lockOptions,
            dm: typeof options?.debounceMs === 'number' && Number.isFinite(options.debounceMs) && options.debounceMs >= 0 ? Math.floor(options.debounceMs) : undefined,
            rd: typeof options?.retryDelayMs === 'number' && Number.isFinite(options.retryDelayMs) && options.retryDelayMs >= 0 ? Math.floor(options.retryDelayMs) : DEFAULT_RETRY_DELAY_MS,
            mr: typeof options?.maxRetryAttempts === 'number' && Number.isFinite(options.maxRetryAttempts) && options.maxRetryAttempts >= 0 ? Math.floor(options.maxRetryAttempts) : DEFAULT_MAX_RETRY_ATTEMPTS,
            dt: { version: 1, global: {}, workspaces: {} },
            bd: { version: 1, global: {}, workspaces: {} },
            ls: '',
            bw: new Map(),
            m: { dg: new Map(), da: new Map(), dw: new Map(), sg: new Map(), sw: new Map(), db: new Map() },
            df: new Set(),
            ue: new Map(),
            ec: false,
            cf: 0,
            pv: 0,
            wv: 0,
            fi: null,
            wt: new Map(),
        };
        s.dt = readCoreForHost(s);
        s.bd = frozenCopy(s.dt);
        s.ls = '';
        this._s = s;
    }

    restoredAccountId(email: string, runway?: QuotaRunwayTracker): string | null {
        const generation = this._s.cg;
        if (!generation || this._s.disposed || this._s.ic) { return null; }
        registerLiveAccountEmail(email);
        if (!getLiveAccountEmails().includes(email)) { return null; }
        try {
            const key = readInstallationKey(this._s.rt);
            if (digest(key) !== generation.manifest.installationKeyDigest) { return null; }
            const ownerId = computeAccountHmacId(email, key);
            // Quota series normalize case, whereas the GM and ledger keys
            // preserve the address returned by the host.
            if (runway) {
                const account = email.trim().toLowerCase();
                registerLiveAccountEmail(account);
                runway.rebindRestoredAccount(computeAccountHmacId(account, key), account);
            }
            const state = this._s;
            const previous = state.bd.global.dailyLedgerState;
            const baseline = rebindLedgerOwner(previous, ownerId, email);
            const current = state.dt.global.dailyLedgerState;
            const local = rebindLedgerOwner(current, ownerId, email);
            const pending = state.ue.get('dailyLedgerState');
            if (pending) {
                const base = rebindLedgerOwner(pending.base, ownerId, email);
                const disk = rebindLedgerOwner(pending.disk, ownerId, email);
                if (base !== pending.base || disk !== pending.disk) { state.ue.set('dailyLedgerState', { base, disk }); }
            }
            if (baseline !== previous) {
                const global = Object.freeze({ ...state.bd.global, dailyLedgerState: frozenCopy(baseline) });
                state.bd = Object.freeze({ ...state.bd, global });
                state.ls = '';
                state.cr = undefined;
            }
            if (local !== current) { state.dt.global.dailyLedgerState = local; }
            return ownerId;
        } catch {
            return null;
        }
    }

    globalBucket(fallback?: StateBucket, identity?: MementoScopeIdentity): StateBucket {
        if (fallback) { this.reconcileMementoBeforeSweep('global', fallback, undefined, identity); }
        return createCoreBucket(this._s, 'global', undefined, fallback);
    }

    workspaceBucket(workspaceKey: string, fallback?: StateBucket, identity?: MementoScopeIdentity): StateBucket {
        if (fallback) { this.reconcileMementoBeforeSweep('workspace', fallback, workspaceKey, identity); }
        return createCoreBucket(this._s, 'workspace', workspaceKey, fallback);
    }

    bindWorkspace(uris: readonly string[], stamp: WindowWorkspaceStamp, options?: NormalizeWorkspaceUriOptions): BoundWorkspaceBucket {
        const s = this._s;
        const { windowId, workspaceGeneration } = stamp;
        const previous = s.bw.get(windowId);
        if (typeof windowId !== 'string' || !windowId.trim() || !Number.isSafeInteger(workspaceGeneration) || workspaceGeneration <= (previous?.workspaceGeneration ?? 0)) {
            throw storageError('ESTALEWORKSPACE');
        }
        const roots = canonicalWorkspaceRoots(uris, options);
        const workspaceKey = roots.length ? workspaceKeyForRoots(roots) : null;
        const scope = Object.freeze({ roots, workspaceKey, windowId, workspaceGeneration });
        s.bw.set(windowId, scope);
        const current = () => s.bw.get(windowId) === scope;
        const read = (): JsonMap | undefined => {
            if (!workspaceKey || !current()) { return undefined; }
            const map = workspaceMap(s.dt.global.v2StorageMeta);
            if (Object.hasOwn(map.workspaceIndex, workspaceKey)) {
                if (!deepEqual(map.workspaceIndex[workspaceKey].roots, roots)) { throw storageError('EWORKSPACEIDENTITY'); }
                return map.v2Workspaces[workspaceKey];
            }
            return undefined;
        };
        const updateWithReceipt = async (key: string, value: unknown) => {
            if (!current()) { throw storageError('ESTALEWORKSPACE'); }
            if (!workspaceKey) { throw storageError('EUNBOUNDWORKSPACE'); }
            if (!['monitorSnapshotState', 'lastKnownModel', 'pinnedConversationId', 'lockToMainAgent'].includes(key)) { throw storageError('ERESERVEDKEY'); }
            const owned = frozenCopy(value);
            validWrite(owned);
            const existing = read();
            if (s.sy && !s.ic && s.cf === 0 && s.rs !== undefined && existing
                && (hasOwn(existing, key) ? deepEqual(existing[key], owned, true) : owned === undefined)) {
                return settledOrPendingReceipt(s);
            }
            const bucket = mutableWorkspaceBucket(s.dt.global, roots);
            const dirty = s.m.db.get(workspaceKey) ?? new Map<string, number>();
            s.m.db.set(workspaceKey, dirty);
            bucket[key] = owned;
            dirty.set(key, s.pv + 1);
            return scheduleCoreSave(s, key === 'monitorSnapshotState');
        };
        return {
            scope,
            updateWithReceipt,
            get: <T>(key: string, fallback: T): T => {
                const source = read();
                return source && hasOwn(source, key) ? frozenCopy(source[key]) as T : fallback;
            },
            update: async (key, value) => { await updateWithReceipt(key, value); },
        };
    }

    pruneWorkspaces(nowMs = Date.now()): number {
        const s = this._s;
        const changed = pruneWorkspaceMapOnEnvelope(s.dt, s.bw.values(), Math.max(1, s.gn || 1), nowMs);
        if (changed > 0) {
            s.m.dg.set('__workspacePrune__', s.pv + 1);
            void scheduleCoreSave(s, true);
        }
        return changed;
    }

    reconcileMementoBeforeSweep(kind: 'global' | 'workspace', fallback: StateBucket, workspace?: string, identity?: MementoScopeIdentity): void {
        // Defer this import as a whole. Do not mark a partially imported
        // Memento scope as complete or let it replace a rejected timeline.
        if (kind === 'global' && this._s.activityRejected) { return; }
        const values: JsonMap = Object.create(null);
        for (const key of kind === 'global' ? globalTelemetry : ['monitorSnapshotState']) {
            const value = fallback.get<unknown>(key, undefined);
            if (value !== undefined) { values[key] = frozenCopy(value); }
        }
        if (!Object.keys(values).length) { return; }
        if (identity && (!identity.databaseIdentity || !identity.extensionRowKey)) { throw storageError('EMEMENTOIDENTITY'); }
        const scope = digest(canonical([kind, workspace ?? null, identity?.databaseIdentity ?? null, identity?.extensionRowKey ?? null]));
        this._s.li.set(scope, { kind, workspace, values, identityBound: !!identity });
        void scheduleCoreSave(this._s, true);
    }

    getAppSettings(): AppSettings {
        return normalizeAppSettings(this.globalBucket().get<unknown>('appSettings', null));
    }

    /** Last accepted snapshot. Call reloadIfChanged before a fresh editor read. */
    getPaletteProfile(): PaletteProfile {
        return storedPalette(this._s.bd.global) ?? defaultPaletteProfile();
    }

    async applyPaletteMutation(expectedRev: number, change: unknown): Promise<PaletteResult> {
        const s = this._s;
        if (!Number.isSafeInteger(expectedRev) || expectedRev < 0) { return { error: 'invalid' }; }
        const failed = { error: 'storage' } as const;
        try {
            if (s.disposed) { return failed; }
            if (this.reloadIfChanged()) { s.ec = true; }
            const base = storedPalette(s.bd.global);
            if (!base) { return failed; }
            if (base.rev !== expectedRev) { return { error: 'conflict' }; }
            // Validate the original descriptors before any await or clone. The
            // model rebuilds an independent candidate, bound to this exact base.
            const candidate = mutatePalette(base, change);
            if (!candidate) { return { error: 'invalid' }; }
            const write: PaletteCommit = { base, candidate };
            // Reserve the same writer synchronously after draining prior work.
            // The candidate never enters the dirty maps or a debounced save.
            while (s.fi || s.pv > s.wv) {
                if (!(await this.flush()).committed) { return failed; }
            }
            if (s.disposed) { return failed; }
            await flushCore(s, write);
            if (write.committed) { return { profile: candidate }; }
            // The first durable receipt decides the mutation, but is not an
            // acknowledgement. Complete publication once, never replay CAS.
            if (this.reloadIfChanged()) { s.ec = true; }
            if (write.checksum && s.cg?.receipt.checksum === write.checksum
                && deepEqual(s.bd.global.appSettings?.paletteProfile, candidate)) {
                if (s.fi || s.pv > s.wv || s.disposed) { return failed; }
                const receipt = await flushCore(s, undefined, write.checksum);
                if (!receipt.committed && this.reloadIfChanged()) { s.ec = true; }
                if (receipt.committed && s.historyReceipt === write.checksum) { return { profile: candidate }; }
            }
            return { error: write.conflict ? 'conflict' : 'storage' };
        } catch { return failed; }
    }

    getQuotaCapState(): QuotaCapPersistedState {
        return normalizeQuotaCapPersistedState(
            this.globalBucket().get<QuotaCapPersistedState | Record<string, unknown> | null>('quotaCapState', null),
        );
    }

    async updateQuotaCapState(state: QuotaCapPersistedState | Record<string, unknown>): Promise<QuotaCapPersistedState> {
        return (await this.updateQuotaCapStateWithReceipt(state)).state;
    }

    async updateQuotaCapStateWithReceipt(
        state: QuotaCapPersistedState | Record<string, unknown>,
    ): Promise<{ state: QuotaCapPersistedState; receipt: DurableStateCommitReceipt }> {
        const s = this._s;
        const normalized = normalizeQuotaCapPersistedState(state);
        if (!s.ue.has('quotaCapState') && s.m.dg.has('quotaCapState')) {
            const baseNorm = normalizeQuotaCapPersistedState(
                isPlainObject(s.bd.global.quotaCapState) ? s.bd.global.quotaCapState : null,
            );
            if (deepEqual(normalized, baseNorm)) {
                if (!s.fi) {
                    if (hasOwn(s.bd.global, 'quotaCapState')) {
                        s.dt.global.quotaCapState = deepClone(s.bd.global.quotaCapState);
                    } else {
                        delete s.dt.global.quotaCapState;
                    }
                    s.m.dg.delete('quotaCapState');
                    const hasRemainingDirty = s.m.dg.size > 0 || s.m.db.size > 0 || s.m.sg.size > 0
                        || [...s.m.dw.values()].some(m => m.size > 0) || [...s.m.sw.values()].some(m => m.size > 0);
                    if (!hasRemainingDirty) {
                        clearCoreTimers(s);
                        s.cf = 0;
                        if (s.wt.size > 0) {
                            resolveWaitersUpTo(s.wt, s.pv, makeCommitReceipt(false, s.wv, s.wv, 'failed', false, s.le, s.lc));
                        }
                        s.pv = s.wv;
                    }
                    return { state: this.getQuotaCapState(), receipt: makeCommitReceipt(true, s.wv, s.pv, 'committed', false) };
                }
                void this.updateGlobalWithReceipt('quotaCapState', normalized);
                return { state: this.getQuotaCapState(), receipt: await this.flush() };
            }
        }
        const receipt = await this.updateGlobalWithReceipt('quotaCapState', normalized);
        return { state: this.getQuotaCapState(), receipt };
    }

    resolveMigratedLegacyLock(): { lockToMainAgent: boolean; needsMigrationPersist: boolean } {
        const rawSettings = this._s.dt.global.appSettings;
        const normalized = normalizeAppSettings(rawSettings);
        if (normalized.legacyLockMigrated) {
            return { lockToMainAgent: normalized.lockToMainAgent, needsMigrationPersist: false };
        }
        const hasExplicitSettingLock = isPlainObject(rawSettings) && typeof rawSettings.lockToMainAgent === 'boolean';
        const legacyTopLevel = this._s.dt.global.lockToMainAgent;
        const hasLegacyTopLevel = typeof legacyTopLevel === 'boolean';
        if (hasExplicitSettingLock) {
            return { lockToMainAgent: normalized.lockToMainAgent, needsMigrationPersist: hasLegacyTopLevel };
        }
        if (hasLegacyTopLevel) {
            return { lockToMainAgent: legacyTopLevel, needsMigrationPersist: true };
        }
        return { lockToMainAgent: normalized.lockToMainAgent, needsMigrationPersist: false };
    }

    async migrateLegacyLockOnce(): Promise<{ settings: AppSettings; migrated: boolean; receipt: DurableStateCommitReceipt }> {
        this.reloadIfChanged();
        const { lockToMainAgent, needsMigrationPersist } = this.resolveMigratedLegacyLock();
        if (!needsMigrationPersist) {
            return { settings: this.getAppSettings(), migrated: false, receipt: this.getCommitStatus() };
        }
        const { settings, receipt } = await this.patchAppSettingsWithReceipt({ lockToMainAgent, legacyLockMigrated: true });
        return { settings, migrated: true, receipt };
    }

    async patchAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
        return (await this.patchAppSettingsWithReceipt(patch)).settings;
    }

    async applyCustomFxRate(expectedCurrency: unknown, rate: number | null): Promise<DurableStateCommitReceipt> {
        const state = this._s;
        const failed = (code: string) => makeCommitReceipt(false, state.wv, state.pv, 'failed', false, undefined, code);
        if (!isCurrencyCode(expectedCurrency) || (rate !== null && !isValidCustomFxRate(rate))) { return failed('EINVALIDFX'); }
        while (state.fi || state.pv > state.wv) {
            const receipt = await this.flush();
            if (!receipt.committed) { return receipt; }
        }
        if (state.disposed) { return failed('ESTORAGEUNAVAILABLE'); }
        const write: FxCommit = { expectedCurrency: normalizeCurrencyCode(expectedCurrency), rate };
        await flushCore(state, write);
        if (!write.committed) { return failed(write.conflict ? 'EFXCONFLICT' : 'ESTORAGEUNAVAILABLE'); }
        return makeCommitReceipt(true, state.wv, state.pv, 'committed', false);
    }

    async patchAppSettingsWithReceipt(
        patch: Partial<AppSettings>,
    ): Promise<{ settings: AppSettings; receipt: DurableStateCommitReceipt }> {
        const s = this._s;
        this.reloadIfChanged();
        const { fieldUpdates, touchedKeys } = prepareAppSettingsFieldPatch(s.dt, s.ue, s.m.da, patch);
        if (touchedKeys.length === 0) {
            return { settings: this.getAppSettings(), receipt: this.getCommitStatus() };
        }
        const nextVersion = s.pv + 1;
        const baseRaw = isPlainObject(s.dt.global.appSettings) ? deepClone(s.dt.global.appSettings) : {};
        for (const key of touchedKeys) {
            baseRaw[key] = deepClone(fieldUpdates[key]);
            s.m.da.set(key, nextVersion);
        }
        noteCoreSettings(s, 'appSettings', baseRaw);
        s.dt.global.appSettings = baseRaw;
        s.m.dg.set('appSettings', nextVersion);
        s.m.sg.delete('appSettings');
        return { settings: this.getAppSettings(), receipt: await scheduleCoreSave(s) };
    }

    async updateAppSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
        return this.patchAppSettings(patch);
    }

    async updateAppSettingsWithReceipt(
        patch: Partial<AppSettings>,
    ): Promise<{ settings: AppSettings; receipt: DurableStateCommitReceipt }> {
        return this.patchAppSettingsWithReceipt(patch);
    }

    updateGlobalWithReceipt(key: string, value: unknown): Promise<DurableStateCommitReceipt> {
        return setCoreValue(this._s, 'global', key, value, undefined, true);
    }

    updateWorkspaceWithReceipt(workspaceKey: string, key: string, value: unknown): Promise<DurableStateCommitReceipt> {
        return setCoreValue(this._s, 'workspace', key, value, workspaceKey, true);
    }

    getCommitStatus(): DurableStateCommitReceipt { return getCoreCommitStatus(this._s); }

    waitForCommit(targetRevision = this._s.pv): Promise<DurableStateCommitReceipt> {
        return waitForCommitCore(this._s, targetRevision);
    }

    getFilePath(): string { return this._s.fp; }
    /** Receipts can advance before control-published.json. Wait only after a
     * mismatched or torn read, then let the host revalidate via reloadIfChanged. */
    pendingHistoryPublication(): Promise<unknown> | undefined {
        const s = this._s;
        if (!s.cg || this.historyPublication.status !== 'pending') { return; }
        if (s.fi) { return s.fi; }
        // A peer holds the control lock through publication. Never acquire it on a read.
        return (async () => {
            for (const ms of LOCK_BACKOFF_MS) {
                if (!fs.existsSync(`${s.fp}.lock`)) { break; }
                await sleep(ms);
            }
        })();
    }

    /** A clear takes effect immediately, even while a writer is publishing. No shard data leaves this check. */
    get historyPublication(): { generation: number; status: 'ready' | 'pending' | 'cleared' | 'blocked' } {
        const s = this._s, daily = s.dt.global.dailyStoreState;
        // Before the first projection, detect work to verify without granting legacy rows.
        const migrating = !s.cg && Object.values(s.dt.workspaces).some(({ monitorSnapshotState: snapshot }) =>
            object(snapshot) && object(snapshot.gmConversations) && Object.values(snapshot.gmConversations)
                .some(c => object(c) && Array.isArray(c.calls) && c.calls.length));
        const status = s.disposed || s.ic || s.activityRejected ? 'blocked'
            : object(daily) && object(daily.records) && !Object.keys(daily.records).length ? 'cleared'
            : migrating || !s.rs || (s.cg && s.historyReceipt !== s.cg.receipt.checksum) ? 'pending' : 'ready';
        return { generation: s.gn, status };
    }

    /** Last fully accepted local generation only. Never consult legacy buckets or the filesystem here. */
    getRequestHistory(): RequestHistory {
        const generation = this._s.cg;
        return generation && this.historyPublication.status === 'ready'
            ? canonicalRequestHistory(generation, this) : EMPTY_HISTORY;
    }

    exists(): boolean { return fs.existsSync(this._s.fp); }
    hasPendingWrites(): boolean { return this._s.pv > this._s.wv; }

    dispose(): void {
        const s = this._s;
        s.disposed = true;
        s.bw.clear();
        s.df.clear();
        clearCoreTimers(s);
        if (s.wt.size > 0) {
            resolveWaitersUpTo(
                s.wt,
                s.pv,
                makeCommitReceipt(false, s.wv, s.pv, 'failed', false, s.le || 'DurableState disposed before commit', s.lc || 'EDISPOSED'),
            );
        }
    }

    async flush(): Promise<DurableStateCommitReceipt> {
        const s = this._s;
        const requested = s.pv;
        clearCoreTimers(s);
        let lastReceipt = getCoreCommitStatus(s);
        // A reopened writer may finish an interrupted publication without an
        // unrelated preference update. Getters and history reads stay passive.
        if (!s.fi && s.pv === s.wv && !s.disposed && !s.ic && s.cg && !s.historyReceipt
            && storedPalette(s.bd.global)?.rev && !s.cg.manifest.overlay.legacyWriterActiveUntilMs) {
            lastReceipt = await flushCore(s, undefined, s.cg.receipt.checksum);
            if (!lastReceipt.committed) {
                try { if (this.reloadIfChanged()) { s.ec = true; } }
                catch { return lastReceipt; }
            }
        }
        while (s.fi || s.pv > s.wv) {
            lastReceipt = await (s.fi ?? flushCore(s));
            if (!lastReceipt.committed && !(s.fi && s.wt.has(requested))) { break; }
        }
        return lastReceipt;
    }

    /** A partial reader (e.g. the runway writer) must not consume the host's
     * notification that another window changed settings during a poll. */
    reloadForMerge(): void {
        if (this.reloadIfChanged()) { this._s.ec = true; }
    }

    reloadIfChanged(): boolean {
        const s = this._s;
        const hadBufferedExternal = s.ec;
        s.ec = false;
        const stamp = publicationStamp(s.fp, s.rt);
        if (stamp === s.rs) { return hadBufferedExternal; }
        const previouslyRejected = s.activityRejected;
        const diskData = readCoreForHost(s, stamp);
        const serialized = digest(JSON.stringify(diskData));
        if (!s.ls) { s.ls = digest(JSON.stringify(s.bd)); }
        if (serialized === s.ls) { return hadBufferedExternal || previouslyRejected !== s.activityRejected; }
        const prevBaseGlobal = s.bd.global;
        const merged = mergeStateWithDisk(diskData, s.dt, s.bd, s.pv, withDeferredDirty(s.m, s.df, s.dt.global, s.pv));
        rememberUnseenActivity(s, prevBaseGlobal.activityTrackerState, diskData.global.activityTrackerState);
        for (const [key, value] of Object.entries(merged.global)) {
            if (!s.m.dg.has(key) && DEEP_MERGE_OBJECT_KEYS.has(key) && !deepEqual(prevBaseGlobal[key], s.df.has(key) ? diskData.global[key] : value)) {
                const existing = s.ue.get(key);
                s.ue.set(key, { base: existing ? existing.base : deepClone(prevBaseGlobal[key]), disk: deepClone(value) });
            }
        }
        s.dt = merged;
        s.bd = frozenCopy(diskData);
        s.ls = serialized;
        pruneDeferred(s);
        return true;
    }
}

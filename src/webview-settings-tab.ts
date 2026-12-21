// ─── Settings Tab Content Builder ────────────────────────────────────────────
// Builds HTML for the "Settings" tab: storage diagnostics, App Ambient Overlays
// (Opt-In CDP), Updates & Release Checks, Cost/Currency/History, quota threshold,
// polling, collapsible IDE status bar toggles, advanced display, zoom, and panel prefs.
//
// Pure Node/TypeScript safe: ZERO top-level `vscode` import so Antigravity App
// Sidecar and pure Node tests can render Settings without VS Code.

import { getLanguage, t, tBi, tHtml } from './i18n-core';
import { PARTITION_VISUAL_META, renderPatternSwatchSvgHtml } from './core/svg-print-patterns';
import type { ModelConfig } from './models';
import { parseTooltipDensity } from './tooltip-budget';
import {
    CURRENCY_CODES,
    CURRENCY_PRESETS,
    SUPPORTED_DISPLAY_CURRENCIES,
    normalizeCurrencyCode,
    resolveAppCurrencyConfig,
    type CurrencyCode,
} from './core/currency';
import {
    normalizeSubscriptionPlanId,
    SUBSCRIPTION_PLAN_PRESET_ORDER,
    SUBSCRIPTION_PLAN_PRESETS,
    type SubscriptionPlanPresetId,
} from './core/pricing-validation';
import { resolveRuntimeVersion } from './core/version';
import type { ContextDisplayBasis, SpeedDisplayMode } from './core/context-display';
import type { QuotaDirectionMode, QuotaWindowMode } from './quota-runway';
import { DEFAULT_TOP_BAR_QUOTA_SETTINGS, topBarQuotaSettings, type TopBarQuotaSettings } from './core/topbar-quota-settings';
import {
    type DisplayCurrencyCode as BaseDisplayCurrencyCode,
    type OrchestratorPricingMode,
} from './durable-state';
import type { AppSettingsWithV118, CdpDiagnosticCode, CdpLauncherStatus, CdpStatus } from './app/sidecar-types';
import {
    DEFAULT_MASKED_GLOBAL_RULES_PATH,
    GLOBAL_RULES_CANDIDATE_PATHS,
    GLOBAL_RULES_MAX_BYTES,
    GLOBAL_RULES_OPAQUE_HANDLES,
    READONLY_REPO_AGENTS_LABEL,
    getGlobalRulesOpaqueHandle,
    getMaskedGlobalRulesPath,
    type GlobalRulesStatus,
} from './global-rules';
import { ICON } from './webview-icons';
import { esc, formatFileSize, richTipBiAttrs as stgRichTipAttrs, tBiHtml } from './webview-helpers';

export interface StorageDiagnostics {
    stateFilePath: string;
    stateFileExists: boolean;
    stateFileSizeBytes: number;
    stateFileOpenWarnBytes: number;
    calendarDayCount: number;
}

export interface PanelHintPreferences {
    showTabScrollHint: boolean;
    showScrollbar: boolean;
    showEndOfContent: boolean;
}

export interface UpdateStatusView {
    currentVersion?: string;
    latestVersion?: string | null;
    updateAvailable?: boolean;
    hasUpdate?: boolean;
    status?: 'idle' | 'checking' | 'update_available' | 'up_to_date' | 'not_modified' | 'throttled' | 'error' | 'applying' | 'applied';
    checkedAt?: number | null;
    releaseUrl?: string | null;
    releaseNotesSummary?: string | null;
    error?: string | null;
    requiresReload?: boolean;
}

export interface MonitorDocumentSettings extends Partial<TopBarQuotaSettings> {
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
    maxRecentSteps?: number;
    maxArchives?: number;
    lockToMainAgent?: boolean;
    // v1.17.6 optional settings (100% backward-compatible with v1.17.5 callers)
    appComposerRingEnabled?: boolean;
    appTopBarEnabled?: boolean;
    showNativeHudBar?: boolean;
    orchestratorPricingMode?: OrchestratorPricingMode;
    displayCurrency?: BaseDisplayCurrencyCode;
    customFxRate?: number | null;
    customFxCurrency?: CurrencyCode | null;
    subscriptionPlan?: SubscriptionPlanPresetId;
    subscriptionMonthlyFee?: number | null;
    subscriptionCurrency?: BaseDisplayCurrencyCode;
    calendarRetentionDays?: number;
    autoCheckUpdates?: boolean;
    activityMaxRecentSteps?: number;
    activityMaxArchives?: number;
    // v1.18 optional settings
    languagePreference?: 'auto' | 'en' | 'zh' | 'both';
    contextPctBasis?: ContextDisplayBasis;
    speedMetricMode?: SpeedDisplayMode;
    quotaWindowMode?: QuotaWindowMode;
    quotaDirectionMode?: QuotaDirectionMode;
    appShowNativeHudBar?: boolean;
    ideShowNativeHudBar?: boolean;
    nativeHudAutoHideOnOverview?: boolean;
    cdpOverlayFontSize?: 'compact' | 'normal' | 'large';
    cdpOverlayHighContrast?: boolean;
    appOnboardingDismissed?: boolean;
    // v1.18.4 optional settings
    showQuotaValue?: boolean;
    showPanelHoverTooltips?: boolean;
    // v2.0 optional settings
    composerRingSize?: 'compact' | 'normal' | 'large' | 'xlarge';
    themeMode?: 'auto' | 'paper' | 'ink' | 'light' | 'dark';
    autoThemePair?: 'paper-ink' | 'light-dark';
    a11yPatternOverlay?: boolean;
    copyRegister?: 'plain' | 'technical';
    contextWarnPct?: number;
    contextCriticalPct?: number;
}

export type ComposerRingSizePreset = 'compact' | 'normal' | 'large' | 'xlarge';

export const COMPOSER_RING_SIZE_PX_MAP: Readonly<Record<ComposerRingSizePreset, 26 | 28 | 30 | 32>> = {
    compact: 26,
    normal: 28,
    large: 30,
    xlarge: 32,
};

export const CONSENT_STRIPPED_BACKUP_KEYS = [
    'appTopBarEnabled',
    'appComposerRingEnabled',
    'cdpTopBarDensity',
] as const;

/**
 * Strips machine-local CDP / overlay auto-attach consent flags from portable settings
 * backups on both Export and Import (`PRD §5.9` / `TOS-08`).
 */
export function sanitizePortableSettingsBackup(
    rawPayload: Readonly<Record<string, unknown>>,
): { sanitized: Record<string, unknown>; strippedKeys: string[] } {
    const sanitized: Record<string, unknown> = {};
    const strippedKeys: string[] = [];
    const stripExact = new Set<string>(CONSENT_STRIPPED_BACKUP_KEYS);

    for (const [k, v] of Object.entries(rawPayload || {})) {
        if (stripExact.has(k) || /^cdpOverlay/i.test(k)) {
            strippedKeys.push(k);
            continue;
        }
        sanitized[k] = v;
    }
    return { sanitized, strippedKeys };
}

export type MonitorDocumentSettingsInput = Partial<Omit<MonitorDocumentSettings, 'displayCurrency' | 'subscriptionCurrency'>> & {
    displayCurrency?: CurrencyCode | BaseDisplayCurrencyCode;
    subscriptionCurrency?: CurrencyCode | BaseDisplayCurrencyCode;
};

export interface SettingsTabOptions {
    settings?: MonitorDocumentSettingsInput;
    appSettings?: Partial<AppSettingsWithV118>;
    surface?: 'ide' | 'app-sidecar' | 'app';
    zoomLevel?: number;
    version?: string;
    buildId?: string;
    sidecarLivenessState?: 'healthy' | 'wedged' | 'unknown';
    mixedVersionPeerDetected?: boolean;
    orphanBucketCount?: number;
    ideGlobalStateMode?: 'active' | 'deferred_coexistence';
    cdpStatus?: CdpStatus | null;
    updateStatus?: UpdateStatusView | null;
    globalRules?: GlobalRulesStatus | null;
    includeRepoRulesReference?: boolean;
    privacyMasked?: boolean;
}

export const DEFAULT_MONITOR_DOCUMENT_SETTINGS: MonitorDocumentSettings = {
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
    showNativeHudBar: true,
    orchestratorPricingMode: 'mapped',
    displayCurrency: 'USD',
    customFxRate: null,
    subscriptionPlan: 'none',
    subscriptionMonthlyFee: null,
    subscriptionCurrency: 'USD',
    calendarRetentionDays: 400,
    autoCheckUpdates: true,
    activityMaxRecentSteps: 100,
    activityMaxArchives: 20,
    showQuotaValue: false,
    showPanelHoverTooltips: true,
    themeMode: 'light',
    autoThemePair: 'light-dark',
    a11yPatternOverlay: false,
    copyRegister: 'plain',
};

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) { return fallback; }
    return Math.min(Math.max(Math.round(n), min), max);
}

function normalizeCurrency(value: unknown, fallback: CurrencyCode = 'USD'): CurrencyCode {
    if (typeof value !== 'string') { return fallback; }
    const upper = value.trim().toUpperCase();
    return (SUPPORTED_DISPLAY_CURRENCIES as readonly string[]).includes(upper)
        ? normalizeCurrencyCode(upper, fallback)
        : fallback;
}

function normalizeNullablePositive(value: unknown, allowZero = false): number | null {
    if (value === null || value === undefined || value === '') { return null; }
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) { return null; }
    if (allowZero ? n < 0 : n <= 0) { return null; }
    return n;
}

function normalizeSubscriptionPlan(
    rawPlan: unknown,
    monthlyFee: number | null,
): SubscriptionPlanPresetId {
    return normalizeSubscriptionPlanId(rawPlan, monthlyFee);
}

/** Normalize partial plain settings into a complete, bounds-checked settings object. */
export function normalizeMonitorDocumentSettings(
    partial?: MonitorDocumentSettingsInput | null,
): MonitorDocumentSettings {
    const src = partial ?? {};
    const maxRecentSteps = src.activityMaxRecentSteps !== undefined
        ? clampNumber(src.activityMaxRecentSteps, 100, 10, 500)
        : (src.maxRecentSteps !== undefined
            ? clampNumber(src.maxRecentSteps, 100, 10, 500)
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.maxRecentSteps!);
    const maxArchives = src.activityMaxArchives !== undefined
        ? clampNumber(src.activityMaxArchives, 20, 1, 100)
        : (src.maxArchives !== undefined
            ? clampNumber(src.maxArchives, 20, 1, 100)
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.maxArchives!);
    const subscriptionMonthlyFee = normalizeNullablePositive(src.subscriptionMonthlyFee, true);
    const subscriptionPlan = normalizeSubscriptionPlan(src.subscriptionPlan, subscriptionMonthlyFee);

    return {
        pollingInterval: clampNumber(src.pollingInterval, DEFAULT_MONITOR_DOCUMENT_SETTINGS.pollingInterval, 1, 60),
        quotaNotificationThreshold: clampNumber(src.quotaNotificationThreshold, DEFAULT_MONITOR_DOCUMENT_SETTINGS.quotaNotificationThreshold, 0, 99),
        showContext: src.showContext ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showContext,
        showQuota: src.showQuota ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showQuota,
        showResetCountdown: src.showResetCountdown ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showResetCountdown,
        showAiCredits: src.showAiCredits ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showAiCredits,
        showSpeed: src.showSpeed ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showSpeed,
        showCacheHit: src.showCacheHit ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showCacheHit,
        showSessionCost: src.showSessionCost ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showSessionCost,
        tooltipDensity: parseTooltipDensity(src.tooltipDensity ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.tooltipDensity),
        showModelInternalId: src.showModelInternalId ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.showModelInternalId,
        maxRecentSteps,
        maxArchives,
        lockToMainAgent: src.lockToMainAgent ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.lockToMainAgent,
        appComposerRingEnabled: typeof src.appComposerRingEnabled === 'boolean'
            ? src.appComposerRingEnabled
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.appComposerRingEnabled,
        appTopBarEnabled: typeof src.appTopBarEnabled === 'boolean'
            ? src.appTopBarEnabled
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.appTopBarEnabled,
        ...topBarQuotaSettings(src),
        showNativeHudBar: typeof src.showNativeHudBar === 'boolean'
            ? src.showNativeHudBar
            : undefined,
        orchestratorPricingMode: src.orchestratorPricingMode === 'strict' ? 'strict' : 'mapped',
        displayCurrency: normalizeCurrency(src.displayCurrency, 'USD') as unknown as BaseDisplayCurrencyCode,
        customFxRate: normalizeNullablePositive(src.customFxRate, false),
        customFxCurrency: src.customFxCurrency ? normalizeCurrency(src.customFxCurrency, 'USD') : null,
        subscriptionPlan,
        subscriptionMonthlyFee,
        subscriptionCurrency: normalizeCurrency(src.subscriptionCurrency, 'USD') as unknown as BaseDisplayCurrencyCode,
        calendarRetentionDays: clampNumber(src.calendarRetentionDays, DEFAULT_MONITOR_DOCUMENT_SETTINGS.calendarRetentionDays!, 30, 3650),
        autoCheckUpdates: typeof src.autoCheckUpdates === 'boolean'
            ? src.autoCheckUpdates
            : DEFAULT_MONITOR_DOCUMENT_SETTINGS.autoCheckUpdates,
        activityMaxRecentSteps: maxRecentSteps,
        activityMaxArchives: maxArchives,
        ...(src.languagePreference === 'auto' || src.languagePreference === 'en' || src.languagePreference === 'zh' || src.languagePreference === 'both'
            ? { languagePreference: src.languagePreference }
            : {}),
        ...(src.contextPctBasis === 'compaction' || src.contextPctBasis === 'native'
            ? { contextPctBasis: src.contextPctBasis }
            : {}),
        ...(src.speedMetricMode === 'decode' || src.speedMetricMode === 'e2e'
            ? { speedMetricMode: src.speedMetricMode }
            : {}),
        ...(src.quotaWindowMode === '5h' || src.quotaWindowMode === '7d' || src.quotaWindowMode === 'tightest'
            ? { quotaWindowMode: src.quotaWindowMode }
            : {}),
        ...(src.quotaDirectionMode === 'remaining' || src.quotaDirectionMode === 'used'
            ? { quotaDirectionMode: src.quotaDirectionMode }
            : {}),
        ...(typeof src.appShowNativeHudBar === 'boolean'
            ? { appShowNativeHudBar: src.appShowNativeHudBar }
            : {}),
        ...(typeof src.ideShowNativeHudBar === 'boolean'
            ? { ideShowNativeHudBar: src.ideShowNativeHudBar }
            : {}),
        ...(typeof src.nativeHudAutoHideOnOverview === 'boolean'
            ? { nativeHudAutoHideOnOverview: src.nativeHudAutoHideOnOverview }
            : {}),
        ...(src.cdpOverlayFontSize === 'compact' || src.cdpOverlayFontSize === 'normal' || src.cdpOverlayFontSize === 'large'
            ? { cdpOverlayFontSize: src.cdpOverlayFontSize }
            : {}),
        ...(typeof src.cdpOverlayHighContrast === 'boolean'
            ? { cdpOverlayHighContrast: src.cdpOverlayHighContrast }
            : {}),
        ...(typeof src.appOnboardingDismissed === 'boolean'
            ? { appOnboardingDismissed: src.appOnboardingDismissed }
            : {}),
        ...(typeof src.showQuotaValue === 'boolean'
            ? { showQuotaValue: src.showQuotaValue }
            : {}),
        showPanelHoverTooltips: src.showPanelHoverTooltips !== false,
        ...(src.composerRingSize === 'compact' || src.composerRingSize === 'normal' || src.composerRingSize === 'large' || src.composerRingSize === 'xlarge'
            ? { composerRingSize: src.composerRingSize }
            : {}),
        themeMode: src.themeMode === 'auto' || src.themeMode === 'paper' || src.themeMode === 'ink' || src.themeMode === 'light' || src.themeMode === 'dark'
            ? src.themeMode : DEFAULT_MONITOR_DOCUMENT_SETTINGS.themeMode,
        ...(src.autoThemePair === 'paper-ink' || src.autoThemePair === 'light-dark'
            ? { autoThemePair: src.autoThemePair }
            : {}),
        ...(typeof src.a11yPatternOverlay === 'boolean'
            ? { a11yPatternOverlay: src.a11yPatternOverlay }
            : {}),
        ...(src.copyRegister === 'plain' || src.copyRegister === 'technical'
            ? { copyRegister: src.copyRegister }
            : {}),
        ...(src.contextWarnPct !== undefined
            ? { contextWarnPct: clampNumber(src.contextWarnPct, 65, 40, 95) }
            : {}),
        ...(src.contextCriticalPct !== undefined
            ? { contextCriticalPct: clampNumber(src.contextCriticalPct, 85, 50, 99) }
            : {}),
    };
}

let hostSettingsProvider: (() => Partial<MonitorDocumentSettings>) | null = null;

/**
 * Register a host-specific settings reader (e.g. VS Code `workspace.getConfiguration`)
 * used when `buildSettingsContent` is invoked without explicit `options.settings`.
 * Keeps `webview-settings-tab.ts` 100% pure Node/TypeScript with zero `vscode` imports.
 */
export function registerSettingsProvider(
    provider: (() => Partial<MonitorDocumentSettings>) | null,
): void {
    hostSettingsProvider = provider;
}

/**
 * Lazy optional VS Code configuration reader — used only when `settings` is
 * omitted by legacy IDE callers/tests. Never fails in pure Node / App Sidecar.
 */
function readOptionalVsCodeSettings(): Partial<MonitorDocumentSettings> {
    if (hostSettingsProvider) {
        try {
            return hostSettingsProvider() || {};
        } catch {
            return {};
        }
    }
    try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const vscodeApi = require('vscode') as {
            workspace?: {
                getConfiguration?: (section: string) => {
                    get<T>(key: string, defaultValue: T): T;
                };
            };
        };
        const cfg = vscodeApi?.workspace?.getConfiguration?.('antigravityContextMonitor');
        if (!cfg) { return {}; }
        return {
            pollingInterval: cfg.get<number>('pollingInterval', 5),
            quotaNotificationThreshold: cfg.get<number>('quotaNotificationThreshold', 20),
            showContext: cfg.get<boolean>('statusBar.showContext', true),
            showQuota: cfg.get<boolean>('statusBar.showQuota', true),
            showResetCountdown: cfg.get<boolean>('statusBar.showResetCountdown', true),
            showAiCredits: cfg.get<boolean>('statusBar.showAiCredits', true),
            showSpeed: cfg.get<boolean>('statusBar.showSpeed', false),
            showCacheHit: cfg.get<boolean>('statusBar.showCacheHit', false),
            showSessionCost: cfg.get<boolean>('statusBar.showSessionCost', false),
            tooltipDensity: parseTooltipDensity(cfg.get<string>('statusBar.tooltipDensity', 'auto')),
            showModelInternalId: cfg.get<boolean>('showModelInternalId', false),
            maxRecentSteps: cfg.get<number>('activity.maxRecentSteps', 100),
            maxArchives: cfg.get<number>('activity.maxArchives', 20),
            lockToMainAgent: cfg.get<boolean>('lockToMainAgent', false),
            showPanelHoverTooltips: cfg.get<boolean>('showPanelHoverTooltips', true),
            themeMode: cfg.get('themeMode', DEFAULT_MONITOR_DOCUMENT_SETTINGS.themeMode),
            autoThemePair: cfg.get('autoThemePair', 'light-dark'),
            a11yPatternOverlay: cfg.get('a11yPatternOverlay', false),
            copyRegister: cfg.get('copyRegister', 'plain'),
        };
    } catch {
        return {};
    }
}

function resolveCdpDiagnosticCode(
    cdpStatus: CdpStatus | null | undefined,
    composerEnabled: boolean,
    topBarEnabled: boolean,
): CdpDiagnosticCode {
    if (cdpStatus?.diagnosticCode) {
        return cdpStatus.diagnosticCode;
    }
    const anyEnabled = composerEnabled || topBarEnabled;
    const state = cdpStatus?.state ?? (anyEnabled ? 'cdp_unavailable' : 'disabled');
    if (state === 'connected') { return 'connected'; }
    if (state === 'probing') { return 'probing'; }
    if (state === 'error') { return 'ws_error'; }
    if (state === 'cdp_unavailable') { return 'missing_port_file'; }
    return 'disabled';
}

const STG_SHARED_RAW = `cdpProbingText\tChecking…\t检测中…
cdpConnectedText\tConnected\t已连接
cdpErrorText\tCDP Error\tCDP 异常
cdpInactiveText\tCDP Inactive\tCDP 未就绪
cdpDisabledText\tDisabled\t未启用
cdpDiagProbingText\tChecking Antigravity App CDP connection…\t正在检测 Antigravity App 的 CDP 连接状态…
cdpLauncherInstalledText\tInstalled\t已创建
cdpLauncherNotInstalledText\tNot created\t未创建
cdpLauncherCreateBtnText\tCreate Persistent Launcher\t一键生成持久化启动器
cdpLauncherRecreateBtnText\tRecreate Launcher\t重新生成启动器
cdpLauncherRevealDarwinText\tReveal in Finder\t在访达中显示
cdpLauncherRevealWinText\tShow in Explorer\t在资源管理器中显示
cdpLauncherRevealLinuxText\tOpen Folder\t打开所在目录
updateAvailablePillTpl\tUpdate available: {ver}\t有可用更新：{ver}
upToDatePillTpl\tUp to date ({ver})\t已是最新（{ver}）
currentVerPillTpl\tCurrent {ver}\t当前版本 {ver}
aboutReadyText\tReady\t就绪
aboutUpToDatePlainText\tUp to date\t已是最新
checkFailedText\tCheck failed\t检查失败
updateTipTitleAvailable\tUpdate Available\t发现新版本
updateTipTitleError\tUpdate Check Failed\t更新检查失败
updateTipTitleOk\tPlugin Up to Date\t已是最新版本
updateTipTitleIdle\tVersion Check Status\t版本检查状态
updateTipBodyAvailableTpl\tRelease {ver} is available on GitHub Releases.\tGitHub Releases 已发布新版本 {ver}。
updateTipMetaAvailable\tClick "Upgrade Now" (App) or update from Open VSX (IDE).\tApp 可点击「立即升级」，IDE 可在 Open VSX 更新。
updateTipBodyErrorFallback\tUnable to query GitHub Releases.\t暂时无法连接 GitHub Releases。
updateTipMetaError\tCheck network/proxy and retry.\t请检查网络或代理后重试。
updateTipBodyOk\tRunning the latest published version.\t当前已是最新版本。
updateTipBodyIdle\tClick "Check for Updates" to check GitHub Releases.\t点击「检查更新」查看最新版本。
cdpPillTipTitle\tDesktop Overlays (CDP) Status\t桌面悬浮层 (CDP) 状态
cdpPillTipConnectedFallback\tConnected via local CDP port.\t已通过本地 CDP 端口连接。
cdpPillTipProbingBody\tChecking local CDP debugging port.\t正在检测本地 CDP 调试端口。
cdpPillTipInactiveBody\tRunning without --remote-debugging-port=0. Launch via "Antigravity (CDP)" and click Recheck CDP.\t未启用 --remote-debugging-port=0，请从「Antigravity (CDP)」启动后点击「重新检测」。
cdpPillTipDisabledBody\tOptional desktop overlays are turned off.\t可选桌面悬浮层已关闭。
cdpPillTipErrorFallback\tFailed to attach to local CDP target.\t连接本地 CDP 目标失败。
cdpPillTipMeta\tCore panel and in-panel HUD work natively without CDP.\t核心面板与顶部 HUD 均原生工作，不依赖 CDP。
tabHintEnabledText\tAuto Hint Enabled\t自动提示已开启
tabHintDisabledText\tAuto Hint Disabled\t自动提示已关闭
grLoadEditBtnText\tLoad / Edit\t加载并编辑
grReloadBtnText\tReload\t重新加载
grTooLargeText\tExceeds 200 KiB limit — use Open File.\t超过 200 KiB 上限，请点「打开文件」。
grTooLargePillText\tToo Large\t超出上限
grInvalidPathText\tInvalid Path\t路径异常
grSymlinkErrorText\tRefused: the rules file or its configuration directory is a symlink.\t已拒绝：全局规则文件或其配置目录为符号链接。
grMissingText\tMissing\t不存在
grUnloadedPlaceholderText\tClick "Load / Edit" to load the global rules file.\t点击「加载并编辑」读取当前全局规则文件。
grEditablePlaceholderText\tWrite global rules, then click Save…\t输入全局规则后点击「保存」…`;

export const STG_SHARED_PAIRS: Readonly<Record<string, readonly [string, string]>> = Object.fromEntries(
    STG_SHARED_RAW.split('\n').map(l => {
        const [k, en, zh] = l.split('\t');
        return [k, [en, zh] as const];
    }),
);

const sBi = (k: string): string => {
    const p = STG_SHARED_PAIRS[k];
    return tBi(p[0], p[1]);
};
const sHtml = (k: string): string => {
    const p = STG_SHARED_PAIRS[k];
    return tBiHtml(p[0], p[1]);
};

function buildCdpStatusPillHtml(
    cdpStatus: CdpStatus | null | undefined,
    composerEnabled: boolean,
    topBarEnabled: boolean,
): string {
    const anyEnabled = composerEnabled || topBarEnabled;
    const state = cdpStatus?.state ?? (anyEnabled ? 'cdp_unavailable' : 'disabled');
    const diagCode = resolveCdpDiagnosticCode(cdpStatus, composerEnabled, topBarEnabled);
    const title = sBi('cdpPillTipTitle');
    const meta = diagCode && state !== 'connected' && state !== 'probing' && state !== 'disabled'
        ? `${diagCode} · ${sBi('cdpPillTipMeta')}`
        : sBi('cdpPillTipMeta');
    const tipAttrs = (body: string) =>
        ` data-popover-key="settings-cdp-status-pill" data-tip-title="${esc(title)}" data-tip-body="${esc(body)}" data-tip-meta="${esc(meta)}"`;
    if (state === 'connected') {
        const portPart = typeof cdpStatus?.discoveredPort === 'number' ? `:${cdpStatus.discoveredPort}` : '';
        const targetInfo = cdpStatus?.targetTitle
            ? `${cdpStatus.targetTitle}${portPart ? ` (${portPart})` : ''}`
            : (portPart ? `CDP ${portPart}` : sBi('cdpPillTipConnectedFallback'));
        return `<span class="stg-status-pill is-connected" id="cdpStatusPill" data-cdp-state="connected" data-cdp-diagnostic="${esc(diagCode)}"${tipAttrs(targetInfo)}>${sHtml('cdpConnectedText')}</span>`;
    }
    if (state === 'probing') {
        return `<span class="stg-status-pill" id="cdpStatusPill" data-cdp-state="probing" data-cdp-diagnostic="probing"${tipAttrs(sBi('cdpPillTipProbingBody'))}>${sHtml('cdpProbingText')}</span>`;
    }
    if (state === 'error') {
        const errBody = cdpStatus?.errorMessage?.trim() || sBi('cdpPillTipErrorFallback');
        return `<span class="stg-status-pill is-error" id="cdpStatusPill" data-cdp-state="error" data-cdp-diagnostic="${esc(diagCode)}"${tipAttrs(errBody)}>${sHtml('cdpErrorText')}</span>`;
    }
    if (state === 'cdp_unavailable') {
        return `<span class="stg-status-pill is-inactive" id="cdpStatusPill" data-cdp-state="cdp_unavailable" data-cdp-diagnostic="${esc(diagCode)}"${tipAttrs(sBi('cdpPillTipInactiveBody'))}>${sHtml('cdpInactiveText')}</span>`;
    }
    return `<span class="stg-status-pill is-disabled" id="cdpStatusPill" data-cdp-state="disabled" data-cdp-diagnostic="disabled"${tipAttrs(sBi('cdpPillTipDisabledBody'))}>${sHtml('cdpDisabledText')}</span>`;
}

function getRevealLauncherKey(platform?: string): string {
    if (platform === 'win32') { return 'cdpLauncherRevealWinText'; }
    if (platform === 'linux') { return 'cdpLauncherRevealLinuxText'; }
    return 'cdpLauncherRevealDarwinText';
}

const CDP_DIAG_RAW = `stepsEn\tStep 1: click "Create Persistent Launcher" below. Step 2: launch from "Antigravity (CDP)" (original icon untouched), then click Recheck CDP.
stepsZh\t步骤 1：点击下方「一键生成持久化启动器」；步骤 2：改从「Antigravity (CDP)」启动（不修改原图标），再点「重新检测」。
instPrefixEn\tPersistent launcher is ready, but this session lacks --remote-debugging-port=0. Launch from 
instPrefixZh\t持久化启动器已就绪，但当前会话未启用 --remote-debugging-port=0。请改从
darwinTailEn\t"Antigravity (CDP)" ("Reveal in Finder" below and drag into Dock — never "Keep in Dock" on running icon)
darwinTailZh\t「Antigravity (CDP)」（点「在访达中显示」拖入程序坞，勿选运行中图标「在程序坞中保留」）
winTailEn\tdirect "Antigravity (CDP)" shortcut (right-click to Pin to Taskbar, or "Show in Explorer" below)
winTailZh\t「Antigravity (CDP)」直连快捷方式（支持原生「固定到任务栏」或点「在资源管理器中显示」）
linuxTailEn\t"Antigravity (CDP)" app launcher entry (pin to Ubuntu Dock, or "Open Folder" below)
linuxTailZh\t「Antigravity (CDP)」应用入口（可固定到 Ubuntu Dock 或点「打开所在目录」）
connectedEn\tConnected to Antigravity Hub{port}{title}.
connectedZh\t已连接到 Antigravity 主窗口{port}{title}。
unreachableEn\tDevToolsActivePort{port} unreachable (stale). Quit Antigravity, relaunch with --remote-debugging-port=0, then click Recheck CDP.
unreachableZh\tDevToolsActivePort{port}无响应（旧残留）。请完全退出并以 --remote-debugging-port=0 重启后点「重新检测」。
noHubEn\tCDP port{port} open, but no Hub window target found. Open a workspace window and click Recheck CDP.
noHubZh\tCDP 端口{port}已响应但未找到主窗口目标。请打开工作区窗口后点「重新检测」。
wsErrorEn\tCDP WebSocket failed{err}. Click Recheck CDP or relaunch with --remote-debugging-port=0.
wsErrorZh\tCDP WebSocket 失败{err}。请点「重新检测」或带参数重启。
evalErrorEn\tConnected to Hub, but overlay injection failed{err}. Click Recheck CDP after loading.
evalErrorZh\t已连主窗口但悬浮组件注入失败{err}。加载后请点「重新检测」。
missingPrefixEn\tDevToolsActivePort not found — 
missingPrefixZh\t未检测到 DevToolsActivePort —— 
hostMissingPrefixEn\tAntigravity App lacks --remote-debugging-port=0 (or relaunched within ~5s after Cmd+Q). 
hostMissingPrefixZh\tAntigravity App 未启用 --remote-debugging-port=0（或按 Cmd+Q 后约 5 秒清理未完成）。`;

export const CDP_DIAG_SHARED: Readonly<Record<string, string>> = Object.fromEntries(
    CDP_DIAG_RAW.split('\n').map(l => {
        const i = l.indexOf('\t');
        return [l.slice(0, i), l.slice(i + 1)];
    }),
);

function buildCdpDiagnosticHintHtml(
    cdpStatus: CdpStatus | null | undefined,
    composerEnabled: boolean,
    topBarEnabled: boolean,
    activePlatform?: string,
): string {
    const anyEnabled = composerEnabled || topBarEnabled;
    const state = cdpStatus?.state ?? (anyEnabled ? 'cdp_unavailable' : 'disabled');
    const diagCode = resolveCdpDiagnosticCode(cdpStatus, composerEnabled, topBarEnabled);
    if (state === 'disabled' || diagCode === 'disabled') {
        return `<div class="stg-diagnostic-hint" id="cdpDiagnosticHint" data-cdp-diagnostic="disabled" role="status" hidden></div>`;
    }
    if (state === 'probing' || diagCode === 'probing') {
        return `<div class="stg-diagnostic-hint" id="cdpDiagnosticHint" data-cdp-diagnostic="probing" role="status">${sHtml('cdpDiagProbingText')}</div>`;
    }
    const portEn = typeof cdpStatus?.discoveredPort === 'number' ? ` (port ${cdpStatus.discoveredPort})` : '';
    const portZh = typeof cdpStatus?.discoveredPort === 'number' ? `（端口 ${cdpStatus.discoveredPort}）` : '';
    const titleSuffix = cdpStatus?.targetTitle ? ` — ${cdpStatus.targetTitle}` : '';
    const errEn = cdpStatus?.errorMessage ? `: ${cdpStatus.errorMessage}` : '';
    const errZh = cdpStatus?.errorMessage ? `：${cdpStatus.errorMessage}` : '';
    const launcherInstalled = Boolean(cdpStatus?.launcherStatus?.installed);
    const resolvedPlatform = cdpStatus?.launcherStatus?.platform || activePlatform || cdpStatus?.platformGuide?.platform || 'darwin';
    const d = CDP_DIAG_SHARED;
    const fill = (tpl: string, port: string, err: string) =>
        tpl.replace('{port}', () => port).replace('{title}', () => titleSuffix).replace('{err}', () => err);

    const buildInstalledLauncherHint = (prefixEn: string, prefixZh: string): string => {
        const tailEn = resolvedPlatform === 'win32' ? d.winTailEn : resolvedPlatform === 'linux' ? d.linuxTailEn : d.darwinTailEn;
        const tailZh = resolvedPlatform === 'win32' ? d.winTailZh : resolvedPlatform === 'linux' ? d.linuxTailZh : d.darwinTailZh;
        return tBiHtml(`${prefixEn}${d.instPrefixEn}${tailEn}, then click Recheck CDP.`, `${prefixZh}${d.instPrefixZh}${tailZh}启动，再点「重新检测」。`);
    };

    const noLauncherStepsEn = `${d.hostMissingPrefixEn}${d.stepsEn}`;
    const noLauncherStepsZh = `${d.hostMissingPrefixZh}${d.stepsZh}`;

    let toneClass = 'is-warn';
    let messageHtml = '';
    switch (diagCode) {
        case 'connected':
            toneClass = 'is-good';
            messageHtml = tBiHtml(fill(d.connectedEn, portEn, errEn), fill(d.connectedZh, portZh, errZh));
            break;
        case 'port_unreachable':
            messageHtml = tBiHtml(fill(d.unreachableEn, portEn, errEn), fill(d.unreachableZh, portZh, errZh));
            break;
        case 'no_hub_target':
            messageHtml = tBiHtml(fill(d.noHubEn, portEn, errEn), fill(d.noHubZh, portZh, errZh));
            break;
        case 'ws_error':
            toneClass = 'is-error';
            messageHtml = tBiHtml(fill(d.wsErrorEn, portEn, errEn), fill(d.wsErrorZh, portZh, errZh));
            break;
        case 'eval_error':
            toneClass = 'is-error';
            messageHtml = tBiHtml(fill(d.evalErrorEn, portEn, errEn), fill(d.evalErrorZh, portZh, errZh));
            break;
        case 'host_missing_flag':
            messageHtml = launcherInstalled ? buildInstalledLauncherHint('', '') : tBiHtml(noLauncherStepsEn, noLauncherStepsZh);
            break;
        case 'missing_port_file':
        default:
            messageHtml = launcherInstalled
                ? buildInstalledLauncherHint(d.missingPrefixEn, d.missingPrefixZh)
                : tBiHtml(`${d.missingPrefixEn}${noLauncherStepsEn}`, `${d.missingPrefixZh}${noLauncherStepsZh}`);
            break;
    }
    return `<div class="stg-diagnostic-hint ${toneClass}" id="cdpDiagnosticHint" data-cdp-diagnostic="${esc(diagCode)}" role="status">${messageHtml}</div>`;
}

function getDefaultLauncherDisplayPath(platform?: string): string {
    if (platform === 'win32') { return '%USERPROFILE%\\Desktop\\Antigravity (CDP).lnk'; }
    if (platform === 'linux') { return '~/.local/share/applications/antigravity-cdp.desktop'; }
    return '/Applications/Antigravity (CDP).app';
}

function getDefaultLauncherNote(platform?: string): { en: string; zh: string } {
    if (platform === 'win32') {
        return {
            en: 'Exit Antigravity from the system tray first. You can pin the desktop shortcut to the taskbar.',
            zh: '请先从系统托盘退出 Antigravity。可右键桌面快捷方式，将它固定到任务栏。',
        };
    }
    if (platform === 'linux') {
        return {
            en: 'The launcher detects standard, Snap, Flatpak and AppImage installs. Flatpak uses com.google.Antigravity and keeps its sandbox permissions. Desktop matching uses StartupWMClass=Antigravity on X11 and app_id=Antigravity on Wayland.',
            zh: '启动器可识别标准安装、Snap、Flatpak 和 AppImage。Flatpak 使用 com.google.Antigravity，仍受沙箱权限限制。桌面通过 X11 的 StartupWMClass=Antigravity 或 Wayland 的 app_id=Antigravity 关联窗口。',
        };
    }
    return {
        en: 'Drag the launcher from Finder to the Dock. Avoid “Keep in Dock” on the running icon. The confirmation defaults to Cancel.',
        zh: '从访达将启动器拖入程序坞。请勿在运行中图标上选「在程序坞中保留」。确认框默认选择「取消」。',
    };
}

function buildCdpLauncherRowHtml(
    launcherStatus: CdpLauncherStatus | null | undefined,
    activePlatform?: string,
): string {
    const installed = Boolean(launcherStatus?.installed);
    const resolvedPlatform = launcherStatus?.platform || activePlatform || 'darwin';
    const displayPath = launcherStatus?.launcherPath?.trim()
        || getDefaultLauncherDisplayPath(resolvedPlatform);
    const statusBadgeHtml = installed
        ? `<span class="stg-cdp-launcher-badge is-installed">${sHtml('cdpLauncherInstalledText')}</span>`
        : `<span class="stg-cdp-launcher-badge">${launcherStatus ? sHtml('cdpLauncherNotInstalledText') : tBiHtml('Not checked', '尚未检查')}</span>`;
    const setupLabelHtml = installed
        ? sHtml('cdpLauncherRecreateBtnText')
        : sHtml('cdpLauncherCreateBtnText');
    const revealLabelHtml = sHtml(getRevealLauncherKey(resolvedPlatform));
    const defaultNote = getDefaultLauncherNote(resolvedPlatform);
    const noteHtml = tBiHtml(launcherStatus?.noteEn?.trim() || defaultNote.en, launcherStatus?.noteZh?.trim() || defaultNote.zh);
    const launcherNote = `<p class="stg-cdp-launcher-note" id="cdpLauncherNote">${noteHtml}</p>`;
    return `
            <div class="stg-cdp-launcher-box" id="cdpLauncherBox">
                <div class="stg-cdp-launcher-head">
                    <span class="stg-cdp-launcher-title">${tBiHtml('CDP launcher', 'CDP 启动器')}</span>
                    <span class="stg-cdp-launcher-status" id="cdpLauncherStatus" data-launcher-installed="${installed ? 'true' : 'false'}" data-launcher-platform="${esc(resolvedPlatform)}" data-launcher-path="${esc(displayPath)}">${statusBadgeHtml}<code class="stg-cdp-launcher-path">${esc(displayPath)}</code></span>
                </div>
                ${resolvedPlatform === 'linux' ? `
                    <p>${tBiHtml('Pin “Antigravity (CDP)” from the applications menu. The running icon may open the regular app.', '请从应用菜单固定「Antigravity (CDP)」。固定运行中的图标可能会打开普通版。')}</p>
                    <details class="stg-guide-details" id="settings-linux-launcher" data-state-key="settings-linux-launcher">
                        <summary>${tBiHtml('Linux packages and desktop integration', 'Linux 安装方式与桌面集成')}</summary>
                        ${launcherNote}
                    </details>` : launcherNote}
                <div class="storage-actions stg-cdp-launcher-actions">
                    <button type="button" class="action-btn${installed ? '' : ' stg-btn-primary'}" aria-describedby="cdpLauncherImpact" id="cdpSetupLauncherBtn" data-action="setupCdpLauncher"><span>${setupLabelHtml}</span></button>
                    <button type="button" class="action-btn${installed ? ' stg-btn-primary' : ''}" id="cdpRevealLauncherBtn" data-action="revealCdpLauncher" data-launcher-platform="${esc(resolvedPlatform)}"${installed ? '' : ' hidden'}>${ICON.folder} <span>${revealLabelHtml}</span></button>
                    <button type="button" class="action-btn" aria-describedby="cdpLauncherImpact" id="cdpRemoveLauncherBtn" data-action="removeCdpLauncher"${installed ? '' : ' hidden'}><span>${tBiHtml('Remove Launcher', '移除启动器')}</span></button>
                    <span id="cdpLauncherFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>`;
}

export function buildUpdateStatusPillHtml(
    currentVersion: string,
    updateStatus: UpdateStatusView | null | undefined,
    mode: 'settings' | 'about' = 'settings',
): { pillHtml: string; updateAvailable: boolean; latestTag: string | null } {
    const isAbout = mode === 'about';
    const curTag = currentVersion.startsWith('v') ? currentVersion : `v${currentVersion}`;
    const rawLatest = updateStatus?.latestVersion?.trim() || null;
    const latestTag = rawLatest ? (rawLatest.startsWith('v') ? rawLatest : `v${rawLatest}`) : null;
    const updateAvailable = Boolean(
        updateStatus?.updateAvailable
        || updateStatus?.hasUpdate
        || updateStatus?.status === 'update_available',
    );
    const tipKey = isAbout ? 'about-update-status-pill' : 'settings-update-status-pill';
    const statusAttr = (st: string) => isAbout
        ? `data-about-update-status="${st}"`
        : `id="updateStatusPill" data-update-status="${st}"`;
    const fillVer = (k: string, v: string) => {
        const [en, zh] = STG_SHARED_PAIRS[k];
        return tBiHtml(en.replace('{ver}', () => v), zh.replace('{ver}', () => v));
    };
    const mkTip = (title: string, body: string, meta?: string) =>
        ` data-popover-key="${tipKey}" data-tip-title="${esc(title)}" data-tip-body="${esc(body)}"${meta ? ` data-tip-meta="${esc(meta)}"` : ''}`;
    const phase = updateStatus?.status;
    const showUpgrade = updateAvailable && !!latestTag;
    const progress = phase === 'checking' ? tBi('Checking…', '正在检查…')
        : phase === 'applying' ? tBi('Updating files…', '正在更新文件…')
            : phase === 'applied' || updateStatus?.requiresReload ? tBi('Files updated. Reload pending.', '文件已更新，待重新加载')
                : '';
    if (progress && phase !== 'error') {
        return {
            updateAvailable: showUpgrade,
            latestTag,
            pillHtml: `<span class="stg-status-pill" ${statusAttr(phase === 'checking' || phase === 'applying' ? phase : 'applied')} role="status">${esc(progress)}</span>`,
        };
    }
    if (updateAvailable && latestTag && phase !== 'error') {
        const [bEn, bZh] = STG_SHARED_PAIRS.updateTipBodyAvailableTpl;
        const tip = mkTip(
            sBi('updateTipTitleAvailable'),
            tBi(bEn.replace('{ver}', () => latestTag), bZh.replace('{ver}', () => latestTag)),
            sBi('updateTipMetaAvailable'),
        );
        return {
            updateAvailable: true,
            latestTag,
            pillHtml: `<span class="stg-status-pill is-update" ${statusAttr('update_available')}${tip}>${fillVer('updateAvailablePillTpl', latestTag)}</span>`,
        };
    }
    if (updateStatus?.status === 'error') {
        const errDetail = updateStatus.error?.trim() || sBi('updateTipBodyErrorFallback');
        const tip = mkTip(sBi('updateTipTitleError'), errDetail, sBi('updateTipMetaError'));
        return {
            updateAvailable: showUpgrade,
            latestTag,
            pillHtml: `<span class="stg-status-pill is-error" ${statusAttr('error')}${tip}>${sHtml('checkFailedText')}</span>`,
        };
    }
    if (phase === 'up_to_date' || phase === 'not_modified') {
        const tip = mkTip(sBi('updateTipTitleOk'), sBi('updateTipBodyOk'));
        return {
            updateAvailable: false,
            latestTag,
            pillHtml: `<span class="stg-status-pill is-uptodate" ${statusAttr('up_to_date')}${tip}>${isAbout ? sHtml('aboutUpToDatePlainText') : fillVer('upToDatePillTpl', curTag)}</span>`,
        };
    }
    const tip = mkTip(sBi('updateTipTitleIdle'), sBi('updateTipBodyIdle'));
    return {
        updateAvailable: false,
        latestTag,
        pillHtml: `<span class="stg-status-pill" ${statusAttr('idle')}${tip}>${phase === 'throttled' ? tBiHtml('Check deferred', '暂缓检查') : tBiHtml('Updates not checked', '尚未检查更新')}</span>`,
    };
}

function buildGlobalRulesCardHtml(
    grInput: GlobalRulesStatus | null | undefined,
    privacyMasked: boolean,
    includeRepoReference = true,
): string {
    const gr: GlobalRulesStatus = grInput ?? {
        path: DEFAULT_MASKED_GLOBAL_RULES_PATH, exists: false, sizeBytes: 0, tooLarge: false, content: '',
    };
    const ex = Boolean(gr.exists);
    const tooLarge = Boolean(gr.tooLarge);
    const hasErr = Boolean(gr.error);
    // Keep rules content out of SSR and require a load before modifying existing rules.
    const loaded = !ex && !tooLarge && !hasErr;
    const maskedPath = getMaskedGlobalRulesPath(gr.path);
    const displayPath = privacyMasked ? maskedPath : (gr.path || maskedPath);
    const safeBytes = typeof gr.sizeBytes === 'number' && Number.isFinite(gr.sizeBytes) && gr.sizeBytes >= 0 ? gr.sizeBytes : 0;
    const estTok = Math.ceil(safeBytes / 3.4);
    const sizeLabel = grInput && !hasErr && ex && Number.isFinite(gr.sizeBytes) && gr.sizeBytes >= 0
        ? `${formatFileSize(safeBytes)} (~${estTok.toLocaleString()} tok)` : '—';
    const stateClass = ex && !tooLarge && !hasErr ? 'is-ready' : 'is-missing';
    const stateLabelHtml = !grInput ? tBiHtml('Not checked', '尚未核对')
        : hasErr ? sHtml('grInvalidPathText')
            : tooLarge ? sHtml('grTooLargePillText')
                : ex ? tBiHtml('Not loaded', '尚未加载') : tBiHtml('New file on save', '保存时新建文件');
    const loadPrimary = ex && !tooLarge && !hasErr;
    const editorAttrs = (tooLarge || hasErr) ? ' disabled' : (ex ? ' readonly' : '');
    const ph = gr.error === 'SYMLINK_ESCAPE' ? sBi('grSymlinkErrorText')
        : tooLarge ? sBi('grTooLargeText')
            : ex ? sBi('grUnloadedPlaceholderText') : sBi('grEditablePlaceholderText');
    const selectedHandle = gr.selectedHandle ?? getGlobalRulesOpaqueHandle(maskedPath);
    const mtimeAttr = typeof gr.mtimeMs === 'number' && Number.isFinite(gr.mtimeMs)
        ? ` data-gr-mtime-ms="${Math.round(gr.mtimeMs)}"`
        : '';
    const shaAttr = gr.contentSha256 ? ` data-gr-sha256="${esc(gr.contentSha256)}"` : '';

    const scopeLabels: ReadonlyArray<readonly [string, string]> = [
        ['Config Dir Agent Contract', '配置目录智能体规则'],
        ['Config Dir GEMINI.md', '配置目录规则'],
        ['Global Agent Contract', '全局智能体契约'],
        ['Global Primary Rules', '全局主规则'],
    ];
    const pathOptionsHtml = GLOBAL_RULES_CANDIDATE_PATHS.map((candPath, idx) => {
        const handle = GLOBAL_RULES_OPAQUE_HANDLES[idx];
        const [sEn, sZh] = scopeLabels[idx];
        return `<option value="${esc(handle)}"${selectedHandle === handle ? ' selected' : ''}>${esc(`${candPath} (${tBi(sEn, sZh)})`)}</option>`;
    }).join('') + (includeRepoReference
        ? `<option value="r:repo" data-readonly-ref="true">${esc(`${READONLY_REPO_AGENTS_LABEL} (${tBi('Workspace Read-Only Ref', '当前仓库只读参考')})`)}</option>`
        : '');

    return `<details class="stg-card stg-group" id="globalRulesCard" data-settings-group="global-rules" data-accent="rules" data-gr-loaded="${loaded}" data-gr-exists="${ex}" data-gr-too-large="${tooLarge}" data-gr-max-bytes="${GLOBAL_RULES_MAX_BYTES}" data-gr-dirty-guard="4s" data-gr-blank-guard="true" data-gr-mtime-guard="true"${mtimeAttr}${shaAttr}>
        <summary class="stg-header"><span class="stg-header-icon">${ICON.file}</span><span class="stg-group-label">${tBiHtml('Antigravity Global Rules', 'Antigravity 全局规则')}</span></summary>
        <span class="storage-path-state ${stateClass}" id="globalRulesState" role="status" data-gr-exists="${ex}" data-gr-too-large="${tooLarge}"${hasErr ? ` data-gr-error="${esc(gr.error!)}"` : ''}><span>${stateLabelHtml}</span></span>
        <p class="raw-desc">${tBiHtml('Edits affect all workspaces. Check the path first. A reload or file change can discard your draft.', '保存会影响所有工作区。请先核对路径。重新加载或切换文件可能丢失草稿。')}</p>
        <div class="stg-field" style="margin-bottom:8px">
            <label for="globalRulesPathSelect">${tBiHtml('Rules file (one at a time)', '选择规则文件（一次一个）')}</label>
            <select id="globalRulesPathSelect" class="stg-select" aria-describedby="globalRulesPathText">${pathOptionsHtml}</select>
        </div>
        <div class="storage-path-box"><code class="storage-path-text" id="globalRulesPathText" data-masked-path="${esc(maskedPath)}">${esc(displayPath)}</code></div>
        <div class="storage-actions stg-globalrules-actions">
            <button type="button" class="action-btn${loadPrimary ? ' stg-btn-primary' : ''}" id="globalRulesReloadBtn" data-action="readGlobalRulesFile">${ICON.refresh} <span>${loadPrimary ? sHtml('grLoadEditBtnText') : sHtml('grReloadBtnText')}</span></button>
            <button type="button" class="action-btn" id="globalRulesOpenBtn" data-action="openGlobalRulesFile">${ICON.file} <span>${tBiHtml('Open File', '打开文件')}</span></button>
            <button type="button" class="action-btn" id="globalRulesRevealBtn" data-action="revealGlobalRulesFile">${ICON.folder} <span>${tBiHtml('Reveal', '定位文件')}</span></button>
            <button type="button" class="action-btn${loaded ? ' stg-btn-primary' : ''}" aria-describedby="globalRulesGuardNotice globalRulesPathText" id="globalRulesSaveBtn" data-action="saveGlobalRulesFile"${loaded ? '' : ' disabled aria-disabled="true" data-gr-save-locked="true"'}><span>${tBiHtml('Save', '保存')}</span></button>
            <span id="globalRulesFeedback" class="threshold-feedback" role="status"></span>
        </div>
        <textarea aria-describedby="globalRulesState globalRulesGuardNotice" id="globalRulesEditor" class="stg-globalrules-editor" rows="8" spellcheck="false" aria-label="${esc(tBi('Antigravity Global Rules', 'Antigravity 全局规则'))}" placeholder="${esc(ph)}"${editorAttrs}></textarea>
        <p class="stg-hint-note" id="globalRulesGuardNotice" role="status">${tBiHtml('Load existing rules before editing. If the file changed elsewhere, review it again before saving. Clearing it requires confirmation.', '已有文件需先加载。文件在别处改过时，请重新核对后再保存。清空内容需要确认。')}</p>
        <div class="storage-stat-grid">
            <div class="storage-stat"><span class="storage-stat-val" id="globalRulesSizeVal">${esc(sizeLabel)}</span><span class="storage-stat-label">${tBiHtml('File Size (UTF-8)', '文件大小 (UTF-8)')}</span></div>
            <div class="storage-stat"><span class="storage-stat-val">${tBiHtml('All workspaces', '全部工作区')}</span><span class="storage-stat-label">${tBiHtml('Scope', '范围')}</span></div>
        </div>
        <p class="stg-hint-note">${tBiHtml('Up to 200 KiB. Symbolic links are blocked. Suggested by @gitstq.', '最多 200 KiB，不接受符号链接。建议来自 @gitstq。')}</p>
    </details>`;
}

// ─── Public API ──────────────────────────────────────────────────────────────

/** Build the Settings tab HTML from plain settings (or lazy VS Code config fallback). */
export function buildSettingsContent(
    _configs: ModelConfig[],
    storage?: StorageDiagnostics,
    panelPrefs?: PanelHintPreferences,
    options?: SettingsTabOptions,
): string {
    const surface = options?.surface ?? 'ide';
    const isAppSidecar = surface === 'app-sidecar' || surface === 'app';
    const baseSettings = options?.settings ? options.settings : readOptionalVsCodeSettings();
    const mergedRaw: MonitorDocumentSettingsInput = {
        ...baseSettings,
        ...(options?.appSettings ?? {}),
    };
    const resolved = normalizeMonitorDocumentSettings(mergedRaw);

    const {
        pollingInterval,
        showContext,
        showQuota,
        showResetCountdown,
        showAiCredits,
        showSpeed,
        showCacheHit,
        showSessionCost,
        tooltipDensity,
        showModelInternalId,
        quotaNotificationThreshold: quotaNotifyThreshold,
    } = resolved;
    const lockToMainAgent = !!resolved.lockToMainAgent;
    const appComposerRingEnabled = !!resolved.appComposerRingEnabled;
    const appTopBarEnabled = !!resolved.appTopBarEnabled;
    const appShowNativeHudBar = resolved.appShowNativeHudBar ?? resolved.showNativeHudBar ?? true;
    const ideShowNativeHudBar = resolved.ideShowNativeHudBar ?? (isAppSidecar ? false : (resolved.showNativeHudBar ?? false));
    const activeSurfaceHudEnabled = isAppSidecar ? appShowNativeHudBar : ideShowNativeHudBar;
    const nativeHudAutoHideOnOverview = resolved.nativeHudAutoHideOnOverview ?? true;
    const showPanelHoverTooltips = resolved.showPanelHoverTooltips !== false;
    const languagePreference = resolved.languagePreference ?? 'auto';
    const contextPctBasis: ContextDisplayBasis = resolved.contextPctBasis === 'native' ? 'native' : 'compaction';
    const speedMetricMode: SpeedDisplayMode = resolved.speedMetricMode === 'e2e' ? 'e2e' : 'decode';
    const quotaWindowMode: QuotaWindowMode = resolved.quotaWindowMode ?? '5h';
    const quotaDirectionMode: QuotaDirectionMode = resolved.quotaDirectionMode === 'used' ? 'used' : 'remaining';
    const showQuotaValue = Boolean(
        resolved.showQuotaValue
        ?? (options?.appSettings as Record<string, unknown> | undefined)?.showQuotaValue,
    );
    const cdpOverlayFontSize = resolved.cdpOverlayFontSize ?? 'normal';
    const composerRingSize: ComposerRingSizePreset = resolved.composerRingSize ?? 'normal';
    const themeMode = resolved.themeMode ?? DEFAULT_MONITOR_DOCUMENT_SETTINGS.themeMode!;
    const autoThemePair = resolved.autoThemePair ?? 'light-dark';
    const a11yPatternOverlay = Boolean(resolved.a11yPatternOverlay);
    const copyRegister = resolved.copyRegister ?? 'plain';
    const technical = copyRegister === 'technical';
    const cdpOverlayHighContrast = !!resolved.cdpOverlayHighContrast;
    const appOnboardingDismissed = Boolean(resolved.appOnboardingDismissed);
    const privacyMasked = options?.privacyMasked !== false;
    const orchestratorPricingMode: OrchestratorPricingMode = resolved.orchestratorPricingMode === 'strict' ? 'strict' : 'mapped';
    const displayCurrency: CurrencyCode = normalizeCurrency(resolved.displayCurrency, 'USD');
    const hasExplicitBoundCurrency = Object.prototype.hasOwnProperty.call(mergedRaw, 'customFxCurrency')
        && mergedRaw.customFxCurrency !== undefined;
    const resolvedFx = resolveAppCurrencyConfig({
        displayCurrency,
        customFxRate: resolved.customFxRate ?? null,
        ...(hasExplicitBoundCurrency ? { customFxCurrency: resolved.customFxCurrency } : {}),
    });
    const customFxRate = resolvedFx.isCustomRate ? resolvedFx.ratePerUsd : null;
    const boundFxCurrency = resolvedFx.customFxCurrency;
    const subscriptionPlan: SubscriptionPlanPresetId = resolved.subscriptionPlan ?? 'none';
    const subscriptionMonthlyFee = resolved.subscriptionMonthlyFee ?? null;
    const subscriptionCurrency: CurrencyCode = normalizeCurrency(resolved.subscriptionCurrency, 'USD');
    const calendarRetentionDays = resolved.calendarRetentionDays ?? 400;
    const autoCheckUpdates = resolved.autoCheckUpdates ?? true;
    const activityMaxRecentSteps = resolved.activityMaxRecentSteps ?? resolved.maxRecentSteps ?? 100;
    const activityMaxArchives = resolved.activityMaxArchives ?? resolved.maxArchives ?? 20;

    const resolvedZoom = clampNumber(options?.zoomLevel, 100, 60, 150);
    const currentVersion = (options?.version && options.version.trim()) || options?.updateStatus?.currentVersion || resolveRuntimeVersion();
    const activePlatform = options?.cdpStatus?.launcherStatus?.platform
        || options?.cdpStatus?.platformGuide?.platform
        || (typeof process !== 'undefined' ? process.platform : 'darwin');

    const tabScrollHintEnabled = panelPrefs?.showTabScrollHint ?? true;
    const showScrollbar = panelPrefs?.showScrollbar ?? false;
    const showEndOfContent = panelPrefs?.showEndOfContent ?? true;
    const unknown = tBi('Unknown', '未知');
    const stateBytes = storage?.stateFileExists && Number.isFinite(storage.stateFileSizeBytes) && storage.stateFileSizeBytes >= 0
        ? storage.stateFileSizeBytes : null;
    const stateFileSizeLabel = storage?.stateFileExists === false ? tBi('No file', '文件不存在')
        : stateBytes === null ? unknown : formatFileSize(stateBytes);
    const ideOnlyDisabledAttr = isAppSidecar ? ' disabled aria-disabled="true"' : '';

    // ── Shared Rich-Tip Attributes ──
    const stgTipsCatalog = `nativeHud\tsettings-tip-native-hud\tNative Panel Compact HUD\t面板顶部紧凑状态条 (HUD)\tPins a compact strip atop this panel (split for App vs IDE, no CDP).\t固定在面板顶部的紧凑状态条（App 与 IDE 独立开关，无需 CDP）。
composerRing\tsettings-tip-composer-ring\tComposer Context Ring (CDP)\t输入框上下文圆环（需 CDP）\tRead-only ring beside the chat input when CDP is enabled.\t开启 CDP 后在输入框旁显示的只读上下文环。
topBarOverlay\tsettings-tip-topbar-overlay\tTop-Right Status Bar & Quota Board (CDP)\t右上角状态栏与配额看板（需 CDP）\tRead-only floating capsule and quota board in the top-right corner.\t主窗口右上角悬浮的只读状态胶囊与配额看板。
orchMapped\tsettings-tip-orch-mapped\tMapped Base Mode\t按底座估算模式\tEstimates fixed Orchestrator models via underlying base official API rate.\t按对应底座官方单价估算固定编排模型参考费用。
orchStrict\tsettings-tip-orch-strict\tStrict Pricing Mode\t严格计价模式\tMarks fixed Orchestrator models Unpriced until custom rates are entered.\t填写自定义单价前将固定编排模型标记为未定价。
customFx\tsettings-tip-custom-fx\tCustom FX Rate (Currency-Bound)\t自定义汇率（绑定当前币种）\tRate per 1 USD bound strictly to the selected currency.\t每 1 USD 汇率，严格绑定至当前币种。
subRoi\tsettings-tip-subscription-roi\tSubscription Plan (ROI Reference)\t订阅方案（ROI 参考）\tCompares API reference value vs prorated fee in Advanced ROI.\t在可折叠高级 ROI 区对比等效 API 参考值与订阅月费。
calRetention\tsettings-tip-calendar-retention\tCalendar Retention (Days)\t日历历史保留天数\tDaily usage archive retention limit (30–3,650 days).\t每日用量归档保留天数上限（30–3,650 天）。
maxRecentSteps\tsettings-tip-max-recent-steps\tMax Recent Activity Steps\t最近活动步骤上限\tMax recent timeline steps in Model Calls (10–500).\t模型调用时间线保留的最近步骤上限（10–500）。
maxArchives\tsettings-tip-max-archives\tMax Archived Activity Sessions\t活动归档会话上限\tMax past conversation activity archives (1–100).\t本地保留的过往会话活动归档份数上限（1–100）。
panelTips\tsettings-tip-panel-tips\tTab-Bar Scroll Hint\t顶栏横向滚动提示\tControls the top tab-bar horizontal scroll hint in narrow side panes.\t控制顶部标签导航栏的横向滚动提示（窄侧栏中方便发现更多视图）。
cacheHit\tsettings-tip-cache-hit\tPrompt Cache Hit Rate\t提示词缓存命中率\tShows the percentage of prompt tokens served from provider cache in the IDE status bar.\t在 IDE 状态栏中显示提示词缓存复用占比。
hoverDensity\tsettings-tip-hover-density\tIDE Status Bar Hover Density\tIDE 状态栏悬停摘要密度\tControls how many detail sections appear when hovering the IDE status bar item.\t控制鼠标悬停在 IDE 状态栏上时展示的摘要详细程度。
polling\tsettings-tip-polling-interval\tPolling Interval\t轮询间隔\tLocal service polling interval (1–60s).\t本地服务轮询间隔（1–60 秒）。
lockMain\tsettings-tip-lock-main-agent\tLock to Main Agent\t锁定主会话\tAnchors focus on the main root conversation.\t锚定跟踪主根会话，忽略后台子智能体。
modelInternalId\tsettings-tip-model-internal-id\tShow Model Internal ID\t显示模型内部 ID\tAppends internal catalog ID next to model names.\t在模型名称旁附加内部目录短编号。`;
    const stgTip: Record<string, string> = {};
    for (const row of stgTipsCatalog.split('\n')) {
        const [k, pKey, tEn, tZh, bEn, bZh] = row.split('\t');
        stgTip[k] = stgRichTipAttrs(pKey, tEn, tZh, bEn, bZh);
    }
    const nativeHudTip = stgTip.nativeHud;
    const composerRingTip = stgTip.composerRing;
    const topBarOverlayTip = stgTip.topBarOverlay;
    const orchMappedTip = stgTip.orchMapped;
    const orchStrictTip = stgTip.orchStrict;
    const customFxTip = stgTip.customFx;
    const subRoiTip = stgTip.subRoi;
    const calRetentionTip = stgTip.calRetention;
    const maxRecentStepsTip = stgTip.maxRecentSteps;
    const maxArchivesTip = stgTip.maxArchives;
    const panelHoverTipsTip = stgRichTipAttrs(
        'settings-tip-panel-hover-tooltips',
        t('settings.showPanelHoverTooltips', 'en'),
        t('settings.showPanelHoverTooltips', 'zh'),
        t('settings.showPanelHoverTooltipsHint', 'en'),
        t('settings.showPanelHoverTooltipsHint', 'zh'),
    );
    const renderToggleRow = (id: string, checked: boolean, labelHtml: string, inputAttrs = '', labelAttrs = ''): string =>
        `<label class="toggle-row"${labelAttrs}><input type="checkbox" id="${id}" class="toggle-cb"${inputAttrs}${checked ? ' checked' : ''} /><span class="toggle-track"><span class="toggle-thumb"></span></span><span>${labelHtml}</span></label>`;
    const renderSelectField = (
        id: string,
        settingKey: string,
        feedbackId: string,
        labelHtml: string,
        opts: ReadonlyArray<readonly [string, string]>,
        selected: string,
        fieldAttrs = '',
    ): string => `<div class="stg-field"${fieldAttrs}><label for="${id}">${labelHtml}</label><select id="${id}" class="stg-select" data-app-setting="${settingKey}" data-feedback-id="${feedbackId}">${opts.map(([v, txt]) => `<option value="${v}"${selected === v ? ' selected' : ''}>${esc(txt)}</option>`).join('')}</select></div>`;

    const renderNumSpinner = (
        id: string,
        val: number,
        min: number,
        max: number,
        step: number,
        decLabel: string,
        incLabel: string,
        extraInputAttrs = '',
        withTarget = true,
    ): string => {
        const tgt = withTarget ? ` data-target="${id}"` : '';
        return `<div class="num-spinner"><button type="button" class="num-spinner-btn decrement"${tgt} aria-label="${esc(decLabel)}">−</button><input type="number" id="${id}" class="threshold-input" ${extraInputAttrs} value="${val}" min="${min}" max="${max}" step="${step}" /><button type="button" class="num-spinner-btn increment"${tgt} aria-label="${esc(incLabel)}">+</button></div>`;
    };
    const buildCurrencyOptions = (selected: CurrencyCode): string => CURRENCY_CODES.map((code) => {
        const p = CURRENCY_PRESETS[code];
        return `<option value="${code}"${selected === code ? ' selected' : ''}>${esc(`${code} — ${tBi(p.nameEn, p.nameZh)}`)}</option>`;
    }).join('');

    const zoomPresetButtons = [80, 90, 100, 110, 120, 130]
        .map(pct => `<button type="button" class="preset-btn zoom-preset${resolvedZoom === pct ? ' is-active' : ''}" data-zoom="${pct}" aria-pressed="${resolvedZoom === pct}">${pct}%</button>`)
        .join('\n                    ');

    const statusBarTitleHtml = isAppSidecar
        ? tBiHtml('Antigravity IDE Status Bar', 'Antigravity IDE 状态栏')
        : tBiHtml('IDE status bar', 'IDE 状态栏');
    const statusBarOption = (id: string, checked: boolean, label: string, format: string, tip = '') =>
        renderToggleRow(id, checked,
            `<span id="${id}Label">${label}</span><code>${esc(format)}</code>`,
            `${ideOnlyDisabledAttr} aria-labelledby="${id}Label"`, tip);
    const showUsed = quotaDirectionMode === 'used';

    // ── Group 1: Display & Language ──
    const patternPreview = (['skills', 'rules', 'thinking'] as const).map(key => {
        const meta = PARTITION_VISUAL_META[key];
        return `<span data-partition-key="${key}">${renderPatternSwatchSvgHtml({
            patternId: meta.patternId, fallbackFill: meta.colorVar, usePattern: a11yPatternOverlay, widthPx: 18, heightPx: 14,
        })}</span>`;
    }).join(' ');
    const group1DisplayLanguage = `
        <details class="stg-card stg-group" id="settingsGroupDisplay" data-settings-group="display-language" data-accent="display" open>
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.zoom}</span>
                <span class="stg-group-label">${tBiHtml('Appearance & Language', '外观与语言')}</span>
            </summary>
            <div class="stg-form-grid">
                ${renderSelectField('themeModeSelect', 'themeMode', 'languagePreferenceFeedback', tBiHtml('Theme', '主题'), [
                    ['auto', tBi('Follow Antigravity', '跟随 Antigravity')],
                    ['light', tBi('Light', '浅色')],
                    ['dark', tBi('Dark', '深色')],
                    ['paper', tBi('Paper · Warm light', '宣纸 · 暖白')],
                    ['ink', tBi('Ink · Warm dark', '松烟 · 暖黑')],
                ], themeMode)}
                ${renderSelectField('autoThemePairSelect', 'autoThemePair', 'languagePreferenceFeedback', tBiHtml('Light and dark pair', '跟随时切换主题'), [
                    ['light-dark', tBi('Light / Dark', '浅色 / 深色')],
                    ['paper-ink', tBi('Paper / Ink', '宣纸 / 松烟')],
                ], autoThemePair, ' id="autoThemePairField"' + (themeMode === 'auto' ? '' : ' hidden'))}
                <div class="stg-field">
                    <label for="languagePreferenceSelect">${tHtml('settings.languagePreference')}</label>
                    <select id="languagePreferenceSelect" class="stg-select" data-app-setting="languagePreference" data-feedback-id="languagePreferenceFeedback">
                        <option value="auto"${languagePreference === 'auto' ? ' selected' : ''}>${esc(tBi('Auto', '自动'))}</option>
                        <option value="en"${languagePreference === 'en' ? ' selected' : ''}>English</option>
                        <option value="zh"${languagePreference === 'zh' ? ' selected' : ''}>简体中文</option>
                        <option value="both"${languagePreference === 'both' ? ' selected' : ''}>${esc(tBi('Bilingual', '中英双语'))}</option>
                    </select>
                </div>
                ${renderSelectField('copyRegisterSelect', 'copyRegister', 'languagePreferenceFeedback', tBiHtml('Wording', '指标用语'), [
                    ['plain', tBi('Plain language', '通俗表达')],
                    ['technical', tBi('Technical terms', '专业术语')],
                ], copyRegister)}
            </div>
            <div id="paletteEditor"></div>
            <p class="stg-hint-note" id="panelHighContrastNote" role="status" hidden>${tBiHtml('High contrast is active. Your theme will return when you turn it off.', '已启用高对比度。关闭后会恢复所选主题。')}</p>
            <p class="stg-hint-note" aria-live="polite">
                <span data-register-example="plain"${technical ? ' hidden' : ''}>${tBiHtml('Labels explain what the numbers mean.', '用日常说法解释指标。')}</span>
                <span data-register-example="technical"${technical ? '' : ' hidden'}>${tBiHtml('Shows technical terms and units.', '显示专业术语和单位。')}</span>
                ${tHtml('settings.narrowCompactNote')}
            </p>
            <div class="toggle-group" style="margin-top:8px">
                ${renderToggleRow('toggleA11yPatternOverlay', a11yPatternOverlay, `${tBiHtml('Add chart patterns', '用纹理区分图表类别')} <span aria-hidden="true">${patternPreview}</span>`, ' data-app-setting="a11yPatternOverlay" data-feedback-id="languagePreferenceFeedback"')}
            </div>

            <div class="stg-divider"></div>

            <div class="toggle-group">
                ${renderToggleRow('toggleNativeHudBar', activeSurfaceHudEnabled, isAppSidecar ? tHtml('settings.hudApp') : tHtml('settings.hudIde'), ` data-app-setting="${isAppSidecar ? 'appShowNativeHudBar' : 'ideShowNativeHudBar'}" data-feedback-id="languagePreferenceFeedback"`, nativeHudTip)}
                ${renderToggleRow(isAppSidecar ? 'toggleIdeNativeHudBar' : 'toggleAppNativeHudBar', isAppSidecar ? ideShowNativeHudBar : appShowNativeHudBar, isAppSidecar ? tHtml('settings.hudIde') : tHtml('settings.hudApp'), ` data-app-setting="${isAppSidecar ? 'ideShowNativeHudBar' : 'appShowNativeHudBar'}" data-feedback-id="languagePreferenceFeedback"`)}
                ${renderToggleRow('toggleNativeHudAutoHide', nativeHudAutoHideOnOverview, tHtml('settings.hudAutoHideOverview'), ' data-app-setting="nativeHudAutoHideOnOverview" data-feedback-id="languagePreferenceFeedback"')}
                ${renderToggleRow('togglePanelHoverTooltips', showPanelHoverTooltips, tHtml('settings.showPanelHoverTooltips'), ' data-app-setting="showPanelHoverTooltips" aria-describedby="panelHoverTooltipsHint" data-feedback-id="languagePreferenceFeedback"', panelHoverTipsTip)}
                <span id="languagePreferenceFeedback" class="threshold-feedback" role="status"></span>
            </div>
            <p class="stg-hint-note" id="panelHoverTooltipsHint">${tHtml('settings.showPanelHoverTooltipsHint')}</p>

            <div class="stg-divider"></div>

            <div class="setting-row">
                <label for="zoomRange">${tBiHtml('Zoom (60–150%)', '缩放（60–150%）')}</label>
                <div class="zoom-control">
                    <div class="zoom-presets">${zoomPresetButtons}</div>
                    <div class="zoom-slider-row">
                        <input type="range" id="zoomRange" class="zoom-range" aria-label="${esc(tBi('Zoom (60–150%)', '缩放（60–150%）'))}" min="60" max="150" step="5" value="${resolvedZoom}" />
                        <span class="zoom-value" id="zoomValue">${resolvedZoom}%</span>
                    </div>
                </div>
            </div>

            <div class="toggle-group">
                ${renderToggleRow('toggleScrollbar', showScrollbar, tBiHtml('Show scrollbar', '显示滚动条'))}
                ${renderToggleRow('toggleEndOfContent', showEndOfContent, tBiHtml('Show "end of content" indicator', '显示「已到底」提示'))}
            </div>

            <div class="storage-actions" style="margin-top:8px">
                <button type="button" class="action-btn" id="restoreTabScrollHint"${stgTip.panelTips}>${ICON.refresh} <span>${tBiHtml('Show tab scroll hint', '显示标签滚动提示')}</span></button>
                <span class="storage-path-state ${tabScrollHintEnabled ? 'is-ready' : 'is-missing'}" id="tabHintState"><span>${tabScrollHintEnabled ? sHtml('tabHintEnabledText') : sHtml('tabHintDisabledText')}</span></span>
                <span id="panelHintFeedback" class="threshold-feedback" role="status"></span>
            </div>

            <div class="stg-divider"></div>

            <details id="settings-ide-status-bar" class="stg-card-details${isAppSidecar ? ' is-ide-only' : ''}" data-surface-scope="ide-only" data-state-key="settings-ide-status-bar"${isAppSidecar ? '' : ' open'}>
                <summary class="stg-header stg-card-summary">
                    <span class="stg-header-icon">${ICON.chart}</span>
                    <h3>${statusBarTitleHtml}</h3>
                    ${isAppSidecar ? `<span class="stg-ide-only-badge">${tBiHtml('IDE Only', '仅 IDE')}</span>` : ''}
                </summary>
                <div class="stg-card-details-body">
                    <p class="raw-desc" id="statusBarFormatNote">
                        ${isAppSidecar ? tBiHtml('Change these options in the IDE extension.', '请在 IDE 扩展中更改以下选项。') : ''}
                        ${tBiHtml('Format preview only. Live values, units and currency may differ.', '数字仅演示显示格式，实际读数、单位和币种可能不同。')}
                    </p>
                    <div class="toggle-group" role="group" aria-describedby="statusBarFormatNote">
                        ${statusBarOption('toggleContext', showContext, tBiHtml('Context usage', '上下文用量'), '45k/1M')}
                        ${statusBarOption('toggleQuota', showQuota, tHtml(showUsed ? 'quota.directionUsed' : 'quota.directionRemaining'), showUsed ? '15%' : '85%')}
                        ${statusBarOption('toggleCountdown', showResetCountdown, tBiHtml('Reset countdown', '重置倒计时'), '4h32m')}
                        ${statusBarOption('toggleAiCredits', showAiCredits, tBiHtml('AI Credits balance', 'AI 积分余额'), '14,701')}
                        ${statusBarOption('toggleSpeed', showSpeed, tBiHtml('Generation speed', '生成速度'), speedMetricMode === 'e2e' ? '64 tok/s E2E' : '64 tok/s')}
                        ${statusBarOption('toggleCacheHit', showCacheHit, technical ? tBiHtml('Prompt cache hit rate', '提示词缓存命中率') : tBiHtml('Input reuse', '输入中已复用的比例'), 'Cache 84%', stgTip.cacheHit)}
                        ${statusBarOption('toggleSessionCost', showSessionCost, tBiHtml('Session cost estimate', '会话估算费用'), '$0.27')}
                    </div>
                    <label class="stg-select-row" for="statusTooltipDensity"${stgTip.hoverDensity}>
                        <span>${tBiHtml('Status bar tip detail', '状态栏提示详略')}</span>
                        <select id="statusTooltipDensity"${ideOnlyDisabledAttr}>
                            <option value="auto"${tooltipDensity === 'auto' ? ' selected' : ''}>${esc(tBi('Automatic', '自动'))}</option>
                            <option value="compact"${tooltipDensity === 'compact' ? ' selected' : ''}>${esc(tBi('Compact', '精简'))}</option>
                            <option value="full"${tooltipDensity === 'full' ? ' selected' : ''}>${esc(tBi('Full', '完整'))}</option>
                        </select>
                    </label>
                </div>
            </details>
        </details>`;

    // ── Group 2: Telemetry & Metrics ──
    const group2TelemetryMetrics = `
        <details class="stg-card stg-group" id="settingsGroupTelemetry" data-settings-group="telemetry-metrics" data-accent="poll">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.clock}</span>
                <span class="stg-group-label">${tHtml('settings.group.telemetry')}</span>
            </summary>
            <div class="stg-form-grid">
                ${renderSelectField('contextPctBasisSelect', 'contextPctBasis', 'telemetryMetricsFeedback', tBiHtml('Context compared with', '占用比例按什么算'), [
                    ['compaction', technical ? t('context.basisCompaction') : tBi('Auto-summary guide', '自动整理参考线')],
                    ['native', technical ? t('context.basisNative') : tBi('Model capacity', '模型总容量')],
                ], contextPctBasis)}
                ${renderSelectField('speedMetricModeSelect', 'speedMetricMode', 'telemetryMetricsFeedback', tBiHtml('Speed calculation', '速度按什么算'), [
                    ['decode', technical ? t('speed.decode') : tBi('Output only', '只计输出时间')],
                    ['e2e', technical ? t('speed.e2eModelCall') : tBi('Include initial wait', '含首次输出等待')],
                ], speedMetricMode)}
                ${renderSelectField('quotaWindowModeSelect', 'quotaWindowMode', 'telemetryMetricsFeedback', tBiHtml('Quota period', '配额周期'), [
                    ['5h', tBi('5 hours', '5 小时')], ['7d', tBi('Weekly', '每周')],
                    ['tightest', tBi('Less remaining', '按剩余较少的一项')],
                ], quotaWindowMode)}
                ${renderSelectField('quotaDirectionModeSelect', 'quotaDirectionMode', 'telemetryMetricsFeedback', tBiHtml('Show quota as', '配额显示'), [['remaining', tBi('Remaining %', '剩余配额 %')], ['used', tBi('Used %', '已用配额 %')]], quotaDirectionMode)}
            </div>
            <div class="toggle-group" style="margin-top:8px">
                ${renderToggleRow('toggleShowQuotaValue', showQuotaValue, tHtml('settings.showQuotaValue'), ' data-app-setting="showQuotaValue" aria-describedby="quotaValueHint" data-feedback-id="telemetryMetricsFeedback"', stgRichTipAttrs('settings-tip-show-quota-value', t('settings.showQuotaValue', 'en'), t('settings.showQuotaValue', 'zh'), t('settings.showQuotaValueHint', 'en'), t('settings.showQuotaValueHint', 'zh')))}
            </div>
            <p class="stg-hint-note" id="quotaValueHint">${tHtml('settings.showQuotaValueHint')}</p>
            <p class="stg-hint-note">${tBiHtml('Display settings leave your model and both quota limits unchanged. Speeds exclude tool time.', '显示设置不改变模型或两项配额。速度计算不含工具执行时间。')}</p>
            <span id="telemetryMetricsFeedback" class="threshold-feedback" role="status"></span>

            <div class="stg-divider"></div>

            <div class="stg-form-grid">
                <div class="stg-field">
                    <label for="pollingInput"${stgTip.polling}>${tBiHtml('Refresh interval (1–60 s)', '刷新间隔（1–60 秒）')}</label>
                    <div class="threshold-input-row">
                        ${renderNumSpinner('pollingInput', pollingInterval, 1, 60, 1, tBi('Decrease polling interval', '减小轮询间隔'), tBi('Increase polling interval', '增大轮询间隔'))}
                        <button type="button" class="action-btn" id="pollingSaveBtn" aria-label="${esc(tBi('Save refresh interval', '保存刷新间隔'))}"><span>${tBiHtml('Save', '保存')}</span></button>
                        <span id="pollingFeedback" class="threshold-feedback" role="status"></span>
                    </div>
                </div>
                <div class="stg-field">
                    <label for="quotaNotifyInput">${tBiHtml('Alert below this quota (0–99%, 0 off)', '剩余配额低于此值时提醒（0–99%，0 关闭）')}</label>
                    <div class="threshold-input-row">
                        ${renderNumSpinner('quotaNotifyInput', quotaNotifyThreshold, 0, 99, 5, tBi('Decrease quota warning threshold', '降低配额警告阈值'), tBi('Increase quota warning threshold', '提高配额警告阈值'), '', false)}
                        <button type="button" class="action-btn" id="quotaNotifySaveBtn" aria-label="${esc(tBi('Save quota alert', '保存配额提醒'))}"><span>${tBiHtml('Save', '保存')}</span></button>
                        <span id="quotaNotifyFeedback" class="threshold-feedback" role="status"></span>
                    </div>
                </div>
            </div>

            <div class="toggle-group" style="margin-top:10px">
                ${renderToggleRow('toggleLockMainAgent', lockToMainAgent, tBiHtml('Keep the main session in view', '固定查看主会话'), '', stgTip.lockMain)}
                ${renderToggleRow('toggleModelInternalId', showModelInternalId, `${tBiHtml('Show model internal ID', '显示模型内部 ID')} <code>(M16)</code>`, '', stgTip.modelInternalId)}
            </div>

            <div class="stg-form-grid" style="margin-top:10px">
                <div class="stg-field">
                    <label for="activityMaxRecentStepsInput"${maxRecentStepsTip}>${tBiHtml('Recent steps (10–500)', '保留最近活动（10–500 步）')}</label>
                    <div class="threshold-input-row">
                        ${renderNumSpinner('activityMaxRecentStepsInput', activityMaxRecentSteps, 10, 500, 10, tBi('Decrease max recent activity steps', '减小最近活动步骤上限'), tBi('Increase max recent activity steps', '增大最近活动步骤上限'), 'data-app-setting="activityMaxRecentSteps" data-setting-type="int" data-feedback-id="activityMaxRecentStepsFeedback"')}
                        <span id="activityMaxRecentStepsFeedback" class="threshold-feedback" role="status"></span>
                    </div>
                </div>
                <div class="stg-field">
                    <label for="activityMaxArchivesInput"${maxArchivesTip}>${tBiHtml('Archived sessions (1–100)', '保留活动归档（1–100 个会话）')}</label>
                    <div class="threshold-input-row">
                        ${renderNumSpinner('activityMaxArchivesInput', activityMaxArchives, 1, 100, 5, tBi('Decrease max archived activity sessions', '减小活动归档会话上限'), tBi('Increase max archived activity sessions', '增大活动归档会话上限'), 'data-app-setting="activityMaxArchives" data-setting-type="int" data-feedback-id="activityMaxArchivesFeedback"')}
                        <span id="activityMaxArchivesFeedback" class="threshold-feedback" role="status"></span>
                    </div>
                </div>
            </div>
        </details>`;

    // ── Group 3: Currency & Pricing ──
    const currencyOptionsHtml = buildCurrencyOptions(displayCurrency);
    const subCurrencyOptionsHtml = buildCurrencyOptions(subscriptionCurrency);
    const planOptionsHtml = SUBSCRIPTION_PLAN_PRESET_ORDER.map((planId) => {
        const preset = SUBSCRIPTION_PLAN_PRESETS[planId];
        const feeHint = preset.monthlyUsd > 0 ? ` ($${preset.monthlyUsd}/mo)` : '';
        const label = `${tBi(preset.labelEn, preset.labelZh)}${feeHint}`;
        return `<option value="${planId}"${subscriptionPlan === planId ? ' selected' : ''}>${esc(label)}</option>`;
    }).join('');
    const subscriptionFeePlaceholder = String(
        SUBSCRIPTION_PLAN_PRESETS[subscriptionPlan]?.monthlyUsd > 0
            ? SUBSCRIPTION_PLAN_PRESETS[subscriptionPlan].monthlyUsd
            : SUBSCRIPTION_PLAN_PRESETS['google-ai-pro'].monthlyUsd,
    );
    const defaultFxPlaceholder = String(CURRENCY_PRESETS[displayCurrency]?.defaultRatePerUsd ?? 1);

    const group3CurrencyPricing = `
        <details class="stg-card stg-group" id="costCurrencyHistoryCard" data-settings-group="currency-pricing" data-accent="history">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.chart}</span>
                <span class="stg-group-label">${tBiHtml('Currency, rates & subscription', '币种、汇率与订阅')}</span>
            </summary>
            <div class="stg-form-grid">
                <div class="stg-field">
                    <label for="displayCurrencySelect">${tBiHtml('Display currency', '显示币种')}</label>
                    <select id="displayCurrencySelect" class="stg-select" data-app-setting="displayCurrency" data-feedback-id="customFxRateFeedback">
                        ${currencyOptionsHtml}
                    </select>
                </div>
                <div class="stg-field">
                    <label for="customFxRateInput"${customFxTip}>${tBiHtml('Exchange rate per USD', '自定义汇率（每 1 美元）')}</label>
                    <input type="number" id="customFxRateInput" class="threshold-input" aria-describedby="fxRateHint"
                           data-app-setting="customFxRate" data-setting-type="nullable-float" data-custom-fx-currency="${esc(boundFxCurrency || '')}" data-feedback-id="customFxRateFeedback"
                           min="0.0001" max="100000" step="0.01"
                           value="${customFxRate !== null ? esc(String(customFxRate)) : ''}"
                           placeholder="${esc(defaultFxPlaceholder)}" />
                    <span id="customFxRateFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>
            <p id="fxRateHint" class="stg-hint-note">${tBiHtml('The rate applies only to this currency. Leave blank for the built-in reference rate.', '自定义汇率只用于所选币种，留空使用内置参考汇率。')}</p>

            <div class="stg-divider"></div>

            <div class="setting-row">
                <label>${tBiHtml('Orchestrator cost estimate', '编排模型费用估算')}</label>
                <div class="stg-seg-group" role="radiogroup" aria-describedby="orchScope" aria-label="${esc(tBi('Orchestrator cost estimate', '编排模型费用估算'))}">
                    <button type="button" class="stg-seg-btn${orchestratorPricingMode === 'mapped' ? ' is-active' : ''}" id="stgOrchModeMapped" data-action="setOrchestratorPricingMode" data-mode="mapped" role="radio" aria-checked="${orchestratorPricingMode === 'mapped' ? 'true' : 'false'}"${orchMappedTip}>${tBiHtml('Use base rates', '按基础模型估算')}</button>
                    <button type="button" class="stg-seg-btn${orchestratorPricingMode === 'strict' ? ' is-active' : ''}" id="stgOrchModeStrict" data-action="setOrchestratorPricingMode" data-mode="strict" role="radio" aria-checked="${orchestratorPricingMode === 'strict' ? 'true' : 'false'}"${orchStrictTip}>${tBiHtml('Custom rates only', '仅用自定义单价')}</button>
                </div>
                <span id="orchPricingModeFeedback" class="threshold-feedback" role="status"></span>
                <p class="stg-hint-note" id="orchScope">${tBiHtml('With custom rates only, calls without a price are excluded from estimates.', '仅用自定义单价时，未填写价格的调用不计入估算。')}</p>
            </div>

            <div class="stg-divider"></div>

            <div class="stg-form-grid stg-form-grid-subscription">
                <div class="stg-field stg-field-plan">
                    <label for="subscriptionPlanSelect"${subRoiTip}>${tBiHtml('Compare plan fees', '对比订阅方案')}</label>
                    <select id="subscriptionPlanSelect" class="stg-select" data-app-setting="subscriptionPlan" data-feedback-id="subscriptionFeedback">
                        ${planOptionsHtml}
                    </select>
                </div>
                <div class="stg-field">
                    <label for="subscriptionFeeInput">${tBiHtml('Monthly fee', '月费金额')}</label>
                    <input type="number" id="subscriptionFeeInput" class="threshold-input"
                           data-app-setting="subscriptionMonthlyFee" data-setting-type="nullable-float" data-feedback-id="subscriptionFeedback"
                           min="0" max="100000" step="0.01"
                           value="${subscriptionMonthlyFee !== null ? esc(String(subscriptionMonthlyFee)) : ''}"
                           placeholder="${esc(subscriptionFeePlaceholder)}" />
                </div>
                <div class="stg-field">
                    <label for="subscriptionCurrencySelect">${tBiHtml('Fee currency', '月费币种')}</label>
                    <select id="subscriptionCurrencySelect" class="stg-select" data-app-setting="subscriptionCurrency" data-feedback-id="subscriptionFeedback">
                        ${subCurrencyOptionsHtml}
                    </select>
                    <span id="subscriptionFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>
            <p class="stg-hint-note">${tBiHtml('Usage & Cost compares API estimates with your plan fee. This changes neither your subscription nor your bill.', '在「用量与费用」中对比按 API 单价估算的费用和订阅月费。不会更改套餐或实际账单。')}</p>
        </details>`;

    // ── Group 4: Overlays & CDP ──
    const cdpPillHtml = buildCdpStatusPillHtml(options?.cdpStatus, appComposerRingEnabled, appTopBarEnabled);
    const cdpDiagnosticHintHtml = buildCdpDiagnosticHintHtml(options?.cdpStatus, appComposerRingEnabled, appTopBarEnabled, activePlatform);
    const cdpLauncherRowHtml = buildCdpLauncherRowHtml(options?.cdpStatus?.launcherStatus, activePlatform);
    const macWaitLaunchCmd = `while pgrep -f '^/Applications/Antigravity\\.app/Contents/MacOS/Antigravity($| )' >/dev/null; do sleep 0.5; done; open -a "/Applications/Antigravity.app" --args --remote-debugging-port=0`;
    const winPsCmd = '& "$env:LOCALAPPDATA\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0';
    const winCmdShortcut = '"%LOCALAPPDATA%\\Programs\\Antigravity\\Antigravity.exe" --remote-debugging-port=0';
    const linuxLaunchCmd = 'antigravity --remote-debugging-port=0';

    const showResetOnboardingBtn = isAppSidecar && appOnboardingDismissed && options?.cdpStatus?.state !== 'connected';
    const group4OverlaysCdp = `
        <details class="stg-card stg-group" id="settings-cdp-card" data-settings-group="overlays-cdp" data-accent="display">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.bolt}</span>
                <span class="stg-group-label">${tHtml('settings.group.overlays')} · ${tBiHtml('Optional', '可选')}</span>
            </summary>
            <div id="appOverlaysCard">
            ${cdpPillHtml}
            <p class="raw-desc" id="cdpScope">${tBiHtml(
        'The panel and its status strip work without CDP. Optional App overlays, including Remote-SSH, need a local debugging port. Other local programs may access that port.',
        '面板和顶部状态条无需 CDP。App 的可选悬浮层（含 Remote-SSH 窗口）需开启本机调试端口，其他本机程序也可能访问该端口。',
    )}</p>
            <div class="toggle-group">
                ${renderToggleRow('toggleAppComposerRing', appComposerRingEnabled, tBiHtml('Show a ring beside the input', '显示输入框旁的圆环'), ' data-app-setting="appComposerRingEnabled" aria-describedby="cdpScope" data-feedback-id="appOverlaysFeedback"', composerRingTip)}
                ${renderToggleRow('toggleAppTopBar', appTopBarEnabled, tBiHtml('Show the window bar and quota panel', '显示窗口右上角浮条与配额看板'), ' data-app-setting="appTopBarEnabled" aria-describedby="cdpScope" data-feedback-id="appOverlaysFeedback"', topBarOverlayTip)}
                ${renderToggleRow('toggleCdpOverlayHighContrast', cdpOverlayHighContrast, tBiHtml('High contrast for overlays', '悬浮层使用高对比度'), ' data-app-setting="cdpOverlayHighContrast" data-feedback-id="appOverlaysFeedback"')}
            </div>
            <div class="stg-form-grid" style="margin-top:8px">
                ${renderSelectField('cdpOverlayFontSizeSelect', 'cdpOverlayFontSize', 'appOverlaysFeedback', tBiHtml('Overlay font size', '悬浮层字号'), [['compact', tBi('Compact', '紧凑')], ['normal', tBi('Normal', '标准')], ['large', tBi('Large', '放大')]], cdpOverlayFontSize)}
                ${renderSelectField('composerRingSizeSelect', 'composerRingSize', 'appOverlaysFeedback', tBiHtml('Composer Ring diameter (px)', '圆环直径（像素）'), [
                    ['compact', tBi('Compact (26px)', '紧凑 (26px)')],
                    ['normal', tBi('Default (28px)', '默认 (28px)')],
                    ['large', tBi('Large (30px)', '放大 (30px)')],
                    ['xlarge', tBi('Extra Large (32px)', '特大 (32px)')],
                ], composerRingSize)}
            </div>
            <div class="stg-form-grid" style="margin-top:8px">
                ${renderSelectField('cdpOverlayTopBarQuotaModeSelect', 'cdpOverlayTopBarQuotaMode', 'appOverlaysFeedback', tBiHtml('App top bar period', 'App 顶栏配额周期'), [
                    ['follow', tBi('Follow quota period', '跟随配额周期')],
                    ['dual', tBi('5h + week', '5 小时 + 每周')],
                ], resolved.cdpOverlayTopBarQuotaMode ?? 'follow')}
                ${renderSelectField('cdpOverlayTopBarQuotaScopeSelect', 'cdpOverlayTopBarQuotaScope', 'appOverlaysFeedback', tBiHtml('App top bar pool', 'App 顶栏配额池'), [
                    ['all', tBi('All pools', '全部配额池')],
                    ['current', tBi('Current session', '当前会话')],
                    ['gemini', 'Gemini'],
                    ['premium', 'Premium (Claude / GPT)'],
                ], resolved.cdpOverlayTopBarQuotaScope ?? 'all')}
            </div>
            <p class="stg-hint-note">${tBiHtml('These two options affect only the App top bar. The quota panel still shows all pools.', '这两项只影响 App 顶栏，配额看板仍显示全部配额池。')}</p>
            ${cdpDiagnosticHintHtml}
            <div class="storage-actions stg-cdp-actions">
                <button type="button" class="action-btn" id="cdpRecheckBtn" data-action="recheckCdp">${ICON.refresh} <span>${tBiHtml('Recheck CDP', '重新检测')}</span></button>
                ${isAppSidecar ? `<button type="button" class="action-btn" id="settingsResetOnboardingBtn" data-action="resetAppOnboarding"${showResetOnboardingBtn ? '' : ' hidden'}><span>${tBiHtml('Show Overview Setup Tip', '在概览重新显示引导')}</span></button>` : ''}
                <span id="appOverlaysFeedback" class="threshold-feedback" role="status"></span>
            </div>
            <p class="stg-hint-note" id="cdpLauncherImpact">${tBiHtml('Creating the launcher only adds an entry. Save work before restarting the App from it. Removing it only removes the entry.', '创建启动器只添加入口。请先保存工作，再从该入口重新启动 App。移除启动器仅删除入口。')}</p>
            ${cdpLauncherRowHtml}
            <details id="settings-cdp-guide" class="stg-guide-details" data-state-key="settings-cdp-guide">
                <summary>${tBiHtml('Manual CDP launch and technical details', '手动启动 CDP 与技术说明')}</summary>
                <div class="stg-guide-body">
                    <p>${tBiHtml(
        'How it works: overlays mount read-only Shadow DOM widgets via Chrome DevTools Protocol (DevToolsActivePort) — zero app.asar or host binary modification, local loopback only.',
        '实现原理：通过 Chrome 调试协议（DevToolsActivePort）挂载只读 Shadow DOM 悬浮组件——零 app.asar 或宿主二进制修改，仅使用本机回环接口。',
    )}</p>
                    <p class="stg-guide-step">${tBiHtml(
        'Step 1 — Quit Antigravity App completely first (macOS: Cmd+Q and wait ~5s for background teardown; Windows/Linux: close all windows & tray icon).',
        '第一步 — 先完全退出 Antigravity App（macOS 按 Cmd+Q 后等待约 5 秒后台清理；Windows/Linux 关闭所有窗口及托盘图标）。',
    )}</p>
                    <p class="stg-guide-step">${tBiHtml(
        'Step 2 — Relaunch Antigravity App with --remote-debugging-port=0, then click Recheck CDP:',
        '第二步 — 使用 --remote-debugging-port=0 重启 Antigravity App，然后点击「重新检测」：',
    )}</p>
                    <div class="stg-code-list">${([
                        ['darwin', 'macOS (Terminal — race-free wait &amp; launch)', macWaitLaunchCmd, 'Copy macOS command', '复制 macOS 命令'],
                        ['win32', 'Windows (PowerShell)', winPsCmd, 'Copy Windows PowerShell command', '复制 Windows PowerShell 命令'],
                        ['win32', 'Windows (CMD / Shortcut)', winCmdShortcut, 'Copy Windows CMD command', '复制 Windows CMD 命令'],
                        ['linux', 'Linux', linuxLaunchCmd, 'Copy Linux command', '复制 Linux 命令'],
                    ] as const).map(([plat, title, cmd, ariaEn, ariaZh]) =>
                        `<div class="stg-code-item${activePlatform === plat ? ' is-current-platform' : ''}"><div class="stg-code-item-head"><strong>${title}</strong><button type="button" class="action-btn cdp-copy-btn" data-copy-command="${esc(cmd)}" aria-label="${esc(tBi(ariaEn, ariaZh))}">${ICON.copy} <span>${tBiHtml('Copy', '复制')}</span></button></div><code>${esc(cmd)}</code></div>`,
                    ).join('')}</div>
                    <p class="stg-guide-note">${tBiHtml(
        'Dock & Taskbar tips: macOS drag "Antigravity (CDP).app" from Finder into Dock (never choose "Keep in Dock" on the running icon); Windows right-click .lnk to Pin to Taskbar; Linux pin "Antigravity (CDP)" from launcher to Ubuntu Dock.',
        '固定到 Dock / 任务栏提示：macOS 请从访达拖入程序坞（切勿选「在程序坞中保留」）；Windows 右键 .lnk 原生「固定到任务栏」；Linux 从应用启动器固定到 Ubuntu Dock。',
    )}</p>
                </div>
            </details>
            </div>
        </details>`;

    // ── Group 5: Data, Backup & Diagnostics ──
    const updateInfo = buildUpdateStatusPillHtml(currentVersion, options?.updateStatus);
    const storageSectionHtml = storage ? `
            <div class="stg-divider"></div>
            <div class="setting-row">
                <label>${tBiHtml('Monitor records', '监控记录位置')}</label>
                <div class="storage-path-box">
                    <code class="storage-path-text">${esc(storage.stateFilePath)}</code>
                    <span class="storage-path-state ${storage.stateFileExists ? 'is-ready' : 'is-missing'}"><span>${storage.stateFileExists ? tBiHtml('Ready', '已存在') : tBiHtml('Missing', '不存在')}</span></span>
                </div>
                ${!isAppSidecar && stateBytes !== null && stateBytes >= storage.stateFileOpenWarnBytes
                    ? `<p class="stg-hint-note" role="status">${tBiHtml('Opening a large file may stall the editor. Reveal it in its folder first.', '直接打开大文件可能导致编辑器卡顿。建议先在文件夹中定位。')}</p>` : ''}
                <div class="storage-actions">
                    <button type="button" class="action-btn" id="copyStatePath">${ICON.copy} <span>${tBiHtml('Copy Path', '复制路径')}</span></button>
                    ${isAppSidecar ? '' : `<button type="button" class="action-btn" id="openStateFile">${ICON.file} <span>${tBiHtml('Open File', '打开文件')}</span></button>`}
                    <button type="button" class="action-btn" id="revealStateFile">${ICON.folder} <span>${tBiHtml('Reveal', '定位文件')}</span></button>
                    <span id="statePathFeedback" class="threshold-feedback" role="status"></span>
                </div>
                <div class="storage-stat-grid">
                    <div class="storage-stat"><span class="storage-stat-val">${esc(stateFileSizeLabel)}</span><span class="storage-stat-label">${tBiHtml('File Size', '文件大小')}</span></div>
                    <div class="storage-stat"><span class="storage-stat-val">${Number.isInteger(storage.calendarDayCount) && storage.calendarDayCount >= 0 ? storage.calendarDayCount : esc(unknown)}</span><span class="storage-stat-label">${tBiHtml('Calendar Days', '日历天数')}</span></div>
                </div>
            </div>` : '';

    const stateBudgetCeilingBytes = 1_572_864; // 1.5 MB hard ceiling
    const stateWithinBudget = stateBytes === null ? 'unknown' : String(stateBytes <= stateBudgetCeilingBytes);
    const count = options?.orphanBucketCount;
    const orphanCount = typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : null;
    const ideGlobalStateMode = options?.ideGlobalStateMode ?? 'unknown';
    const storageModeLabel = ideGlobalStateMode === 'deferred_coexistence'
        ? tBi('Cleanup postponed', '旧版并存，暂缓清理')
        : ideGlobalStateMode === 'active' ? tBi('Stored in separate files', '按会话分文件保存') : unknown;
    const group5DataBackupDiag = `
        <details class="stg-card stg-group" id="settingsBackupCard" data-settings-group="data-backup-diagnostics" data-accent="storage">
            <summary class="stg-header">
                <span class="stg-header-icon">${ICON.database}</span>
                <span class="stg-group-label">${tHtml('settings.group.backupDiag')}</span>
            </summary>
            <div id="storageHealthCard" tabindex="-1" data-storage-health="true" data-state-within-budget="${stateWithinBudget}" data-ide-global-state="${esc(ideGlobalStateMode)}">
                <div class="storage-stat-grid" style="margin-bottom:10px">
                    <div class="storage-stat"><span class="storage-stat-val">${esc(stateFileSizeLabel)} / 1.50 MB</span><span class="storage-stat-label">${technical ? 'state-v1.json' : tBiHtml('Main file size / limit', '主文件大小 / 上限')}</span></div>
                    <div class="storage-stat"><span class="storage-stat-val">${esc(storageModeLabel)}</span><span class="storage-stat-label">${technical ? 'telemetry-v2 / IDE globalState' : tBiHtml('History storage', '历史记录存储状态')}</span></div>
                </div>
                <div class="storage-actions" style="margin-bottom:10px">
                    <button type="button" class="action-btn" id="cleanOrphanBucketsBtn" data-action="cleanOrphanBuckets" data-orphan-count="${orphanCount ?? ''}">${ICON.trash} <span>${tBiHtml('Remove unreferenced temporary files', '清理无引用的临时文件')}${orphanCount !== null ? ` (${orphanCount})` : ''}</span></button>
                </div>
            </div>
            <div class="setting-row" data-backup-diagnostics="true">
                <label>${tBiHtml('Settings backup and diagnostics', '设置备份与脱敏诊断包')}</label>
                <div class="storage-actions">
                    <button type="button" class="action-btn" aria-describedby="backupScope" id="exportSettingsBackupBtn" data-action="exportSettingsBackup">${ICON.file} <span>${tHtml('settings.exportJsonBackup')}</span></button>
                    <button type="button" class="action-btn" aria-describedby="backupScope" id="importSettingsBackupBtn" data-action="importSettingsBackup">${ICON.folder} <span>${tHtml('settings.importJsonBackup')}</span></button>
                    <input type="file" id="settingsBackupFileInput" accept=".json,application/json" hidden />
                    <button type="button" class="action-btn" aria-describedby="backupScope" id="exportRedactedDiagBtn" data-action="exportRedactedDiagnostics">${ICON.shield} <span>${tHtml('settings.exportRedactedDiag')}</span></button>
                    <span id="settingsBackupFeedback" class="threshold-feedback" role="status"></span>
                </div>
                <p id="backupScope" class="stg-hint-note" data-backup-exclusions="true">${tBiHtml('Import replaces included preferences only (JSON, ≤64 KB). Backups exclude chat history and local overlay consent.', '导入只覆盖文件中的偏好（JSON，最多 64 KB）。备份不含会话历史或本机悬浮层授权。')} ${tHtml('settings.backupExclusions')}</p>
            </div>

            <div class="stg-divider"></div>

            <div class="setting-row">
                <label for="calendarRetentionInput"${calRetentionTip}>${tBiHtml('Keep daily usage (30–3,650 days)', '保留每日用量（30–3,650 天）')}</label>
                <div class="threshold-input-row">
                    ${renderNumSpinner('calendarRetentionInput', calendarRetentionDays, 30, 3650, 30, tBi('Decrease calendar retention days', '减少日历保留天数'), tBi('Increase calendar retention days', '增加日历保留天数'), 'data-app-setting="calendarRetentionDays" data-setting-type="int" data-feedback-id="calendarRetentionFeedback"')}
                    <button type="button" class="action-btn" id="calendarRetentionSaveBtn" aria-label="${esc(tBi('Save days to keep', '保存保留天数'))}"><span>${tBiHtml('Save', '保存')}</span></button>
                    <span id="calendarRetentionFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>

            ${storageSectionHtml}
        </details>`;

    const groupGlobalRules = buildGlobalRulesCardHtml(options?.globalRules, privacyMasked, options?.includeRepoRulesReference !== false);

    const tag = currentVersion.startsWith('v') ? currentVersion : `v${currentVersion}`;
    const buildIdBadge = options?.buildId ? ` <code class="spec-short-id" data-build-id="${esc(options.buildId)}">${esc(options.buildId)}</code>` : '';
    const liveness = options?.sidecarLivenessState;
    const reload = isAppSidecar
        ? tBiHtml('After upgrading, switch the plugin off and on in Customizations. Keep the App open.', '升级后在「自定义」中关闭再开启插件，无需退出 App。')
        : tBiHtml('After upgrading, run Developer: Reload Window in the IDE.', '升级后在 IDE 执行 Developer: Reload Window。');
    const serviceStatus = liveness === 'wedged'
        ? tBiHtml('Monitor service is not responding.', '监控服务未响应。')
        : liveness === 'unknown' ? tBiHtml('Service status unknown.', '暂时无法确认监控服务状态。')
            : liveness === 'healthy' ? tBiHtml('Service responding.', '监控服务有响应。') : '';
    const livenessNoteHtml = `<p class="stg-hint-note" data-safe-reload-rule="true"${liveness ? ` data-sidecar-liveness="${esc(liveness)}"` : ''}>${serviceStatus} ${reload}</p>`;
    const mixedPeerBannerHtml = options?.mixedVersionPeerDetected
        ? `<p class="stg-hint-note" data-mixed-version-coexistence="true">${tBiHtml('An older window is open. Records are merged and writes are limited to preserve compatibility.', '检测到旧版窗口。为保持兼容，监控器会合并记录并限制写入频率。')}</p>`
        : '';
    const checkedAt = options?.updateStatus?.checkedAt;
    const checkedTime = typeof checkedAt === 'number' ? new Date(checkedAt) : null;
    const validTime = checkedTime && Number.isFinite(checkedTime.getTime()) && checkedTime.getTime() > 0;
    const openVsxUrl = 'https://open-vsx.org/extension/AGI-is-going-to-arrive/antigravity-context-monitor';
    const updates = `
        <section class="stg-card stg-updates" id="updatesSettingsCard" data-settings-group="version-updates">
            <div class="stg-header">
                <h2>${tBiHtml('Version & Updates', '版本与更新')}</h2>
                ${updateInfo.pillHtml}
            </div>
            <div class="stg-update-summary">
                <p>${tBiHtml('Running', '当前运行版本')} <strong>${esc(tag)}</strong>${buildIdBadge}
                    <span class="stg-checked-at">${tBiHtml('Last checked', '上次检查')} <time id="settingsUpdateCheckedAt"${validTime ? ` datetime="${checkedTime.toISOString()}"` : ''}>${validTime ? esc(checkedTime.toLocaleString(getLanguage() === 'zh' ? 'zh-CN' : 'en-US')) : ''}</time></span>
                </p>
                <div class="storage-actions">
                    <button type="button" class="action-btn" id="settingsCheckUpdatesBtn" data-action="checkForUpdates">${ICON.refresh} <span>${tBiHtml('Check for Updates', '检查更新')}</span></button>
                    ${isAppSidecar
            ? `<button type="button" class="action-btn stg-btn-primary" id="settingsUpgradeNowBtn" data-action="applyPluginUpdate"${updateInfo.updateAvailable ? '' : ' hidden'}>${tBiHtml('Upgrade Now', '立即升级')}</button>`
            : `<a class="action-btn" id="settingsOpenVsxLink" data-action="openExternalUrl" data-url="${openVsxUrl}" href="${openVsxUrl}" target="_blank" rel="noopener noreferrer">${ICON.externalLink} <span>${tBiHtml('Open VSX', 'Open VSX 市场')}</span></a>`}
                    <span id="updatesFeedback" class="threshold-feedback" role="status"></span>
                </div>
            </div>
            ${livenessNoteHtml}
            ${mixedPeerBannerHtml}
            <label class="toggle-row">
                <input type="checkbox" id="toggleAutoCheckUpdates" class="toggle-cb" data-app-setting="autoCheckUpdates" data-feedback-id="updatesFeedback"${autoCheckUpdates ? ' checked' : ''} />
                <span class="toggle-track"><span class="toggle-thumb"></span></span>
                <span>${tBiHtml('Check GitHub Releases automatically', '自动检查 GitHub Releases 更新')}</span>
            </label>
            <details id="settings-agent-install" class="stg-guide-details">
                <summary>${tBiHtml('Install or upgrade with an AI agent', '通过 AI 智能体安装或升级')}</summary>
                <p class="stg-hint-note"><code>${esc(tBi('Follow AGENTS.md in AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor to install or upgrade this plugin.', '请按 AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor 仓库的 AGENTS.md 安装或升级该插件。'))}</code></p>
            </details>
        </section>`;

    return `${updates}<div class="stg-categories">
        <div class="stg-column">${isAppSidecar ? group4OverlaysCdp : ''}${group1DisplayLanguage}${group2TelemetryMetrics}${isAppSidecar ? '' : group3CurrencyPricing}</div>
        <div class="stg-column">${isAppSidecar ? group3CurrencyPricing : group4OverlaysCdp}${groupGlobalRules}${group5DataBackupDiag}</div>
    </div>`;
}

export function getSettingsTabStyles(): string {
    return `
#tab-settings .stg-card {
    box-shadow: none;
    border: 0;
    border-radius: 0;
    background: transparent;
    padding-inline: 0;
    min-width: 0;
    overflow-wrap: anywhere;
}
#tab-settings .stg-column { gap: 0; }
#tab-settings .stg-group { border-top: 1px solid var(--ed-border); }
#tab-settings .stg-header { gap: 8px; }
#tab-settings .stg-header-icon {
    width: 18px;
    height: 18px;
    border: 0;
    background: transparent;
    color: inherit;
}
#tab-settings .stg-group[open] > summary {
    border: 0;
    margin-bottom: 0;
    color: var(--ed-highlight);
}
#tab-settings .stg-updates { padding-block: 0; }
#tab-settings .stg-updates .stg-header { flex-wrap: wrap; }
#tab-settings .stg-checked-at:not(:has(time[datetime])) { display: none; }
#tab-settings .toggle-row { min-height: 36px; border-radius: 0; }
#settings-ide-status-bar .toggle-row > span:last-child {
    display: flex;
    flex: 1;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px;
}
#settings-ide-status-bar code { margin-inline-start: auto; white-space: nowrap; }
#settings-linux-launcher p { margin-top: 6px; font-size: .8125rem; color: var(--ed-ink-secondary); }
#tab-settings .stg-update-summary strong {
    color: var(--ed-highlight);
    font-size: 1.25rem;
    font-variant-numeric: tabular-nums;
}
#tab-settings .stg-hint-note { color: var(--ed-ink-secondary); max-width: 75ch; }
#tab-settings .storage-path-text, #tab-settings .action-btn,
#tab-settings .stg-seg-btn, #tab-settings .stg-status-pill {
    white-space: normal;
    overflow-wrap: anywhere;
    max-width: 100%;
    height: auto;
}
#tab-settings :is(.action-btn,.stg-seg-btn,.preset-btn) { min-height: 32px; }

#tab-settings .stg-seg-group, #tab-settings .storage-path-box { flex-wrap: wrap; }
#tab-settings :is(.stg-seg-btn,.zoom-preset).is-active {
    color: var(--ed-highlight);
    background: var(--ed-soft);
    border-color: currentColor;
    font-weight: 650;
}
#tab-settings [data-sidecar-liveness="wedged"],
#tab-settings [data-state-within-budget="false"] .storage-stat:first-child .storage-stat-val { color: var(--ed-danger-text); }
#tab-settings :is(summary,button,select,textarea,input:not(.toggle-cb),a):focus-visible {
    outline: 2px solid var(--ed-focus);
    outline-offset: 2px;
}
#tab-settings .stg-field[hidden] { display: none; }
@media (max-width: 899px) {
    #tab-settings .stg-categories { gap: 0; grid-template-columns: minmax(0,1fr); }
}
`;
}

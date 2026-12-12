import type { StateBucket } from './durable-state';
import type {
    QuotaCapBaselineComparison,
    QuotaCapConfidence,
    QuotaCapProjection,
    QuotaCapProvenance,
} from './core/quota-cap-estimator';

// ─── Language & Preference Types ──────────────────────────────────────────────

export type Language = 'zh' | 'en' | 'both';
export type PrimaryLanguage = 'en' | 'zh';
export type LanguagePreference = 'auto' | 'en' | 'zh' | 'both';
export type EffectiveDisplayLanguage = 'en' | 'zh' | 'both';

export const DEFAULT_COMPACT_BREAKPOINT_PX = 480;

export interface HostLocaleSources {
    /** IDE UI language (highest priority when running in Antigravity IDE / VS Code host). */
    vscodeLanguage?: string | null;
    /** App host or browser locale (e.g. `navigator.language`, `Accept-Language`, OS preferred language). */
    hostLocale?: string | null;
    /** Normalized runtime `Intl` locale (e.g. `Intl.DateTimeFormat().resolvedOptions().locale`). */
    intlLocale?: string | null;
    /** Platform environment locale (e.g. `LC_ALL`, `LC_MESSAGES`, `LANG`). */
    envLocale?: string | null;
}

export interface PerViewLanguageOptions extends HostLocaleSources {
    /** Current viewport width of THIS specific view in CSS pixels. `null`/non-positive means unknown/unmeasured. */
    viewportWidthPx?: number | null;
    /** Inclusive CSS pixel breakpoint at or below which `'both'` compacts to the detected primary single language. Defaults to `480`. */
    compactBreakpointPx?: number;
}

export function isLanguage(value: unknown): value is Language {
    return value === 'zh' || value === 'en' || value === 'both';
}

export function isLanguagePreference(value: unknown): value is LanguagePreference {
    return value === 'auto' || value === 'en' || value === 'zh' || value === 'both';
}

export function isEffectiveDisplayLanguage(value: unknown): value is EffectiveDisplayLanguage {
    return isLanguage(value);
}

// ─── Host Locale Normalization & Per-View Effective Language Engine ──────────

const NEUTRAL_LOCALE_TAGS = /* @__PURE__ */ new Set(['C', 'POSIX', 'UND', 'UNKNOWN']);
const CHINESE_PRIMARY_SUBTAGS = /* @__PURE__ */ new Set(['zh', 'zho', 'cmn', 'yue']);
const VALID_LOCALE_TAG_RE = /^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/;

/**
 * Normalize a raw locale string (BCP-47, POSIX `zh_CN.UTF-8`, HTTP `Accept-Language`,
 * or multi-line platform preference list) into a lowercase hyphen-separated primary tag.
 * Returns `null` for empty, malformed, `C`, or `POSIX` values so callers can safely fall through.
 */
export function normalizeLocaleTag(raw: string | null | undefined): string | null {
    if (typeof raw !== 'string') { return null; }
    // Take only the primary entry from Accept-Language or multi-line lists (never grep later entries).
    const firstEntry = raw
        .split(/[\r\n,]+/)
        .map(part => part.trim())
        .find(part => part.length > 0);
    if (!firstEntry) { return null; }

    // Strip quality weight (";q=0.9"), POSIX codeset (".UTF-8"), and modifier ("@euro").
    const cleaned = firstEntry
        .split(';')[0]
        .split('.')[0]
        .split('@')[0]
        .trim()
        .replace(/_/g, '-');
    if (!cleaned) { return null; }

    if (NEUTRAL_LOCALE_TAGS.has(cleaned.toUpperCase())) {
        return null;
    }

    const lowered = cleaned.toLowerCase();
    if (!VALID_LOCALE_TAG_RE.test(lowered)) {
        return null;
    }
    return lowered;
}

/**
 * Pure, deterministic first-boot host locale detector.
 * Priority: IDE `vscodeLanguage` -> App `hostLocale` -> `intlLocale` -> `envLocale`.
 * Maps all Chinese variants (`zh`, `zh-CN`, `zh-Hant`, `zh-TW`, `zh-HK`, `zh_CN.UTF-8`, etc.)
 * to `'zh'`, and safely maps English, other locales, `C`, `POSIX`, empty, and unknown values to `'en'`.
 */
export function detectHostLocaleLanguage(locales: HostLocaleSources = {}): PrimaryLanguage {
    const candidates = [
        locales.vscodeLanguage,
        locales.hostLocale,
        locales.intlLocale,
        locales.envLocale,
    ];
    for (const candidate of candidates) {
        const normalized = normalizeLocaleTag(candidate);
        if (!normalized) { continue; }
        const primarySubtag = normalized.split('-')[0];
        if (CHINESE_PRIMARY_SUBTAGS.has(primarySubtag)) {
            return 'zh';
        }
        return 'en';
    }
    return 'en';
}

let defaultHostLocaleHints: HostLocaleSources = {};

/**
 * Register host-level default locale hints (e.g. IDE `vscode.env.language` captured during
 * extension activation) used as defaults by `getRuntimeLocaleSources()` when not explicitly overridden.
 */
export function setDefaultHostLocaleHints(hints?: HostLocaleSources): void {
    defaultHostLocaleHints = hints ? { ...hints } : {};
}

/**
 * Collect runtime locale sources (`Intl` + `LC_ALL` / `LC_MESSAGES` / `LANG`), merged with
 * any registered host defaults and caller-supplied overrides.
 */
export function getRuntimeLocaleSources(overrides: HostLocaleSources = {}): HostLocaleSources {
    let runtimeIntl: string | undefined;
    try {
        runtimeIntl = Intl.DateTimeFormat().resolvedOptions().locale;
    } catch {
        runtimeIntl = undefined;
    }
    const envObj = typeof process !== 'undefined' && process && process.env ? process.env : undefined;
    const runtimeEnv = envObj
        ? (envObj.LC_ALL || envObj.LC_MESSAGES || envObj.LANG || undefined)
        : undefined;

    return {
        vscodeLanguage: overrides.vscodeLanguage !== undefined ? overrides.vscodeLanguage : defaultHostLocaleHints.vscodeLanguage,
        hostLocale: overrides.hostLocale !== undefined ? overrides.hostLocale : defaultHostLocaleHints.hostLocale,
        intlLocale: overrides.intlLocale !== undefined
            ? overrides.intlLocale
            : (defaultHostLocaleHints.intlLocale !== undefined ? defaultHostLocaleHints.intlLocale : runtimeIntl),
        envLocale: overrides.envLocale !== undefined
            ? overrides.envLocale
            : (defaultHostLocaleHints.envLocale !== undefined ? defaultHostLocaleHints.envLocale : runtimeEnv),
    };
}

/**
 * Pure per-view effective display language resolver (D3 / §5.3).
 *
 * - Explicit `'en'` / `'zh'` always stay `'en'` / `'zh'`.
 * - `'auto'` (or missing/unset preference) resolves via `detectHostLocaleLanguage(options)`.
 * - Explicit `'both'` is preserved when viewport width is unknown or `> compactBreakpointPx` (default `480`),
 *   and compacts strictly for THIS view to the detected primary single language (`'zh'` or `'en'`)
 *   when `0 < viewportWidthPx <= compactBreakpointPx`.
 * - NEVER mutates global or persisted state, so resizing a 479px AUX_PANE never affects a 960px SIDEBAR or another host.
 */
export function resolvePerViewEffectiveLanguage(
    preference: LanguagePreference | null | undefined,
    options: PerViewLanguageOptions = {},
): EffectiveDisplayLanguage {
    const pref: LanguagePreference = isLanguagePreference(preference) ? preference : 'auto';
    if (pref === 'en' || pref === 'zh') {
        return pref;
    }

    const detectedPrimary = detectHostLocaleLanguage(options);
    if (pref === 'auto') {
        return detectedPrimary;
    }

    // pref === 'both'
    const breakpoint = typeof options.compactBreakpointPx === 'number'
        && Number.isFinite(options.compactBreakpointPx)
        && options.compactBreakpointPx > 0
        ? options.compactBreakpointPx
        : DEFAULT_COMPACT_BREAKPOINT_PX;

    const width = options.viewportWidthPx;
    if (typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= breakpoint) {
        return detectedPrimary;
    }
    return 'both';
}

// ─── Translation Keys ────────────────────────────────────────────────────────

export interface TranslationEntry {
    en: string;
    zh: string;
}

function parseTranslationCatalog(raw: string): Readonly<Record<string, TranslationEntry>> {
    const out: Record<string, TranslationEntry> = {};
    for (const line of raw.split('\n')) {
        if (!line) { continue; }
        const [key, en, zh] = line.split('\t');
        if (key) { out[key] = { en, zh }; }
    }
    return out;
}

/**
 * Core live translation keys referenced across `src/` and existing tests.
 * All 119 verified dead keys from prior versions have been pruned, and all Chinese strings
 * strictly enforce the v1.18.0 terminology glossary:
 * 账号 / 配额 / 费用 / 冷启动 (vs 实测 缓存未命中) / 首字延迟 / 模型调用 / 原生窗口上限 / 冻结面板.
 */
export const CORE_TRANSLATIONS: Readonly<Record<string, TranslationEntry>> = /* @__PURE__ */ parseTranslationCatalog(`statusBar.initializing\tContext...\t上下文...
statusBar.disconnectedLabel\tContext: N/A\t上下文：不可用
statusBar.backendNotFound\tAntigravity backend not found. Waiting for the language server or agy hub.\t未找到 Antigravity 后端，正在等待语言服务器或 agy hub 启动。
statusBar.backendConnectionLost\tConnection to the Antigravity backend was lost. Reconnecting...\t与 Antigravity 后端的连接已断开，正在重新连接...
statusBar.noConversationTooltip\tNo active conversation\t无活跃会话
statusBar.idle\tIdle\t空闲
statusBar.name\tContext Window Monitor\t上下文窗口监控
tooltip.modelOutput\tModel Output\t模型输出
tooltip.toolResults\tTool Results\t工具结果
tooltip.compressed\tContext was auto-compressed\t上下文已被模型自动压缩
tooltip.contextDecreased\tMeasured context decreased\t实测上下文减少
tooltip.imageGen\tImage Gen\t图片生成
tooltip.lastCheckpoint\tLast Checkpoint\t最近检查点
unit.tokens\ttokens\ttokens
unit.token\tToken\tToken
telemetry.promptCache\tPrompt Cache\t提示词缓存
telemetry.cacheState.warm\tWarm\t热缓存
telemetry.cacheState.warmCached\tWarm (Cached)\t热缓存（命中）
telemetry.cacheState.warming\tWarming\t预热中
telemetry.cacheState.cold\tCold\t缓存未命中
telemetry.totalLatency\tTotal\t总耗时
telemetry.latestCall\tLatest Call\t最近调用
telemetry.recentCalls\tRecent Calls\t最近模型调用
telemetry.sessionCost\tSession\t会话
telemetry.todayCost\tToday\t今日
telemetry.cost\tCost\t费用
telemetry.unpriced\tUnpriced\t未定价
telemetry.rateChange\tPrice Notice\t调价提醒
telemetry.retryWaste\tRetry Waste\t重试开销
telemetry.blendedInput\tEff. In\t有效输入
orchestrator.settings\tOrchestrator Settings\t编排设置
orchestrator.model\tOrchestrator Model\t编排模型
orchestrator.executor\tExecutor Model\t执行模型
orchestrator.planner\tPlanner\t规划
orchestrator.worker\tExecutor\t执行
orchestrator.crossPool\tCross-pool\t跨池
quota.fiveHour\t5h\t5h
quota.weekly\tWeekly\t周配额
quota.notice\tNotice\t提示
context.breakdown\tContext Breakdown\t上下文构成
context.dotMatrix\tDot Matrix\t点阵视图
context.barView\tBar View\t条形视图
context.effectiveBudget\tEffective Budget\t自动压缩上限（有效预算）
context.nativeCeiling\tNative Ceiling\t原生窗口上限
context.measured\tMeasured\t实测
context.estimated\tEstimated\t估算
context.postCompaction\tPost-Compaction\t压缩后估算
context.rewind\tRewind\t回退重算
context.awaitingGeneration\tAwaiting Generation\t等待生成
context.largestItems\tLargest Items\t最大占用项
agent.lockToMain\tLock to Main Agent\t锁定主会话
agent.followActive\tFollow Active\t跟随活跃会话
agent.conversationSwitcher\tConversation Switcher\t会话切换器
agent.subagents\tSubagents\t子智能体
service.localService\tLocal Service\t本地服务
turn.coldStart\tCold Start\t冷启动
turn.partialStart\tPartial Start\t部分命中
turn.warmStart\tWarm Start\t热缓存启动
turn.lastTurnCache\tLast-Turn Cache\t上轮缓存
turn.sessionCache\tSession Cache\t会话缓存
quota.runway\tQuota Runway\t配额续航
quota.safeBeforeReset\tLikely to last until reset\t预计可用至重置
quota.exhaustsIn\tExhausts In\t预计耗尽
quota.cachedStale\tCached / Stale\t缓存数据（待刷新）
quota.customModelIsolated\tCustom Model Isolated\t自定义模型（配额独立）
action.copyContextReport\tCopy /context Report\t复制 /context 报告
action.copyHandoffPrompt\tCopy Handoff Prompt\t复制交接提示词
action.copied\tCopied\t已复制
surface.antigravityApp\tAntigravity App\tAntigravity App
surface.antigravityIde\tAntigravity IDE\tAntigravity IDE
nav.profile\tProfile\t账号
profile.accountInfo\tProfile\t账号信息
overview.compactionLimit\tCompaction Limit\t自动压缩上限
panel.currentSessionLabel\tCurrent Session\t当前会话`);

/**
 * Phase 3 Wave 3B translation catalog (v1.18.0 IA, Cache 5m TTL, Decode vs E2E speed,
 * 5h/7d/tightest & Remaining/Used quotas, Weekly Active-Hours Forecast, Workspace Leaderboard,
 * Plan ROI reference disclaimer, Swarm/Subagent tracking, Handoff v2, Compaction Recovery Brief,
 * 6-tab Settings / JSON backup / Redacted diagnostics, and A11y polite live-region announcements).
 */
export const PHASE3_TRANSLATIONS: Readonly<Record<string, TranslationEntry>> = /* @__PURE__ */ parseTranslationCatalog(`nav.overview\tOverview\t概览
nav.modelCalls\tModel Calls\t模型调用
nav.sessions\tSessions\t会话
nav.usageCost\tUsage & Cost\t用量与费用
nav.modelsQuotas\tModels & Quotas\t模型与配额
nav.settings\tSettings\t设置
nav.about\tAbout\t关于
cache.ttl5mHeuristic\t5m Idle TTL (Heuristic)\t5 分钟空闲 TTL（启发式预测）
cache.ttlWarm\tWarm (<3m idle)\t热缓存（空闲 <3 分钟）
cache.ttlExpiring\tExpiring Soon (3m–5m idle)\t即将过期（空闲 3–5 分钟）
cache.ttlColdPredicted\tPredicted Cold Start (>5m idle)\t冷启动（计时预测，空闲 >5 分钟）
cache.measuredMiss\tMeasured Cache Miss\t实测缓存未命中
cache.measuredReuse\tMeasured Cache Reuse\t实测缓存复用率
cache.possibleMissCause\tPossible Cache-Miss Cause\t缓存未命中可能原因
cache.cause.idleTtl\tLikely exceeded 5m idle TTL (heuristic)\t可能超出 5 分钟空闲 TTL（计时推算）
cache.cause.modelSwitch\tPossible cause: model switched\t可能原因：切换了模型
cache.cause.branchChange\tPossible cause: conversation or branch changed\t可能原因：会话或分支变更
cache.cause.compaction\tPossible cause: prefix invalidated by compaction\t可能原因：上下文压缩导致前缀失效
cache.cause.promptEdit\tPossible cause: system prompt or tool schema changed\t可能原因：系统提示词或工具定义变更
cache.cause.clockJump\tClock jump or sleep wake detected; TTL estimate paused\t检测到系统休眠或时钟跳变，暂停 TTL 计时推算
cache.unreported\tCache counts unreported\t缓存计数未上报
speed.decode\tDecode Speed\t生成解码速度
speed.e2eModelCall\tE2E Speed (Model Call)\t模型调用 E2E 速度
speed.e2eScopeHint\tModel-call level: output / (TTFT + streaming), excluding tool execution\t模型调用级：输出 /（首字延迟 + 流式耗时），不含工具执行耗时
speed.ttft\tTTFT\t首字延迟
speed.sampleCoverage\tSample Coverage\t有效样本覆盖
speed.waiting\tWaiting for first output\t正在等待首次输出
speed.shortSample\tShort sample\t短样本
speed.missing\tSpeed unavailable\t暂无速度数据
speed.phaseBar\tCall Latency Breakdown\t模型调用阶段耗时
modelCalls.filterAnomaly\tFailures, retries, long waits or no reuse\t失败、重试、等待较久或未复用
modelCalls.filterAll\tAll Model Calls\t全部模型调用
quota.window5h\t5-hour window\t5 小时窗口
quota.window7d\tWeekly window\t每周窗口
quota.windowTightest\tLower remaining quota\t按剩余较少的窗口
quota.directionRemaining\tRemaining\t剩余配额
quota.directionUsed\tUsed\t已用配额
quota.weeklyActiveForecast\tWeekly Active-Hours Forecast\t周活跃时长节奏预测
quota.insufficientHistory\tInsufficient history\t历史不足
quota.activeHoursSample\tObserved Active Hours\t已观测活跃时长
quota.burnRate\tActive Burn Rate\t活跃消耗速率
context.basisCompaction\tCompaction Limit\t自动压缩上限
context.basisNative\tNative Window Limit\t原生窗口上限
context.compactionWarning\tApproaching Auto-Compaction Limit\t临近自动压缩上限
panel.freeze\tFreeze Panel\t冻结面板
panel.unfreeze\tResume Live Updates\t解除冻结面板
panel.frozenHint\tRefresh paused. Requests can still run.\t面板已暂停刷新，请求仍可继续。
usage.workspaceLeaderboard\tWorkspace Project Leaderboard\t工作区项目用量榜
usage.unattributed\tUnattributed\t未归属
usage.planRoiTitle\tPlan ROI Reference\t订阅方案 ROI 参考
usage.planRoiDisclaimer\tAPI equivalent reference ratio, not actual billing\tAPI 等效参考比，非实际账单
usage.exportMarkdown\tExport Markdown\t导出 Markdown
usage.exportCsv\tExport CSV\t导出 CSV
usage.exportJson\tExport JSON\t导出 JSON
usage.emptyDateRange\tNo dates selected — export will be empty\t未选择日期范围，导出结果将为空
usage.currencyCad\tCAD (CA$)\t加元 (CAD / CA$)
swarm.liveTracking\tSwarm / Subagent Live Tracking\t多智能体实时跟踪
swarm.rootLabel\tRoot Session\t主会话（Root）
swarm.inspectedWorker\tInspected Worker\t当前查看的子成员
swarm.inspect\tMember details\t成员详情
swarm.openOverview\tOpen member overview\t在概览中查看
swarm.noTrajectory\tThe member is absent from this host’s session list. Open its overview to request data directly.\t此成员未列入当前宿主的会话列表。打开成员概览可单独读取其数据。
swarm.readUnavailable\tNo measurement is available for this member.\t暂无该成员的实测数据。
swarm.opening\tOpening member overview…\t正在打开成员概览…
swarm.stillOpening\tStill reading member data…\t仍在读取该成员的数据…
swarm.openFailed\tMember overview could not be loaded. Refresh and try again.\t成员概览未能加载，请刷新后重试。
swarm.backToMain\tBack to Main\t返回主会话
swarm.retarget\tRetarget Lock Here\t切换锁定到此会话
swarm.retargetPrompt\tNew main conversation detected in another pane\t另一分屏检测到新的主会话
swarm.pendingUnavailable\tPending / Unavailable\t待确认 / 暂不可用
swarm.directCost\tMember cost estimate\t该成员估算费用
swarm.groupCost\tGroup cost estimate\t整组估算费用
swarm.noCalls\tNo calls recorded\t暂无调用记录
swarm.noPrice\tNo reference price\t暂无参考价
swarm.costCoverage\tMembers with recorded calls\t有调用记录的成员
swarm.unpricedCalls\tUnpriced Calls\t未定价调用数
swarm.assignedModel\tAssigned Model\t分配模型
swarm.measuredModel\tMeasured Model\t实测调用模型
swarm.partialCoverage\tSome members still refreshing\t部分成员仍在刷新
swarm.lastObserved\tLast Observed\t最近观测时间
handoff.previewTitle\tHandoff v2 Preview\t交接提示词 v2 预览
handoff.readOnlyNotice\tRead-only preview — review before copying; never auto-injected\t只读预览：请核对后手动复制，绝不自动注入
compaction.recoveryTitle\tCompaction Recovery Brief\t压缩恢复摘要
compaction.recoverySubtitle\tRead-only summary for the latest compaction event\t最近一次上下文压缩事件的只读恢复摘要
compaction.dismissBrief\tDismiss Brief\t收起恢复摘要
settings.group.general\tGeneral & Language\t常规与语言
settings.group.telemetry\tMetrics, refresh & alerts\t指标、刷新与提醒
settings.group.overlays\tOverlays & CDP\t悬浮层与 CDP
settings.group.costHistory\tCost, Currency & History\t费用、币种与历史
settings.group.backupDiag\tStorage, backup & diagnostics\t存储、备份与诊断
settings.languagePreference\tLanguage\t显示语言
settings.languageAuto\tAuto (Follow System)\t自动（跟随系统）
settings.languageEn\tEnglish\tEnglish（仅英文）
settings.languageZh\tChinese (Simplified)\t中文
settings.languageBoth\tBilingual (EN + ZH)\t中英双语
settings.narrowCompactNote\tNarrow panels (≤480 px) show one language. Your bilingual setting stays saved.\t宽度不超过 480 像素时只显示主语言，仍保留双语设置。
settings.exportJsonBackup\tBack up settings\t备份设置
settings.importJsonBackup\tImport settings\t从文件恢复设置
settings.exportRedactedDiag\tExport redacted diagnostics\t导出脱敏诊断包
settings.backupExclusions\tExcludes credentials, permissions, paths, release details and live session IDs. Review diagnostics before sharing.\t不含凭据、授权、路径、版本信息和在线会话 ID。分享诊断包前请先检查内容。
settings.hudApp\tApp panel status strip\tApp 面板顶部状态条
settings.hudIde\tIDE panel status strip\tIDE 面板顶部状态条
settings.hudAutoHideOverview\tHide the strip on Overview\t在概览页隐藏状态条
settings.privacyMask\tPrivacy Mask (Hide Account & Paths)\t隐私遮罩（隐藏账号与路径）
a11y.statusRegionLabel\tMonitor status announcements\t监控状态无障碍播报
a11y.tabChanged\tSwitched view\t已切换视图
a11y.panelFrozen\tPanel refresh paused\t已暂停刷新（冻结面板）
a11y.panelResumed\tPanel refresh resumed\t已继续刷新
a11y.lockAnchored\tLocked to root conversation\t已锁定主会话
a11y.lockReleased\tConversation lock released\t已解除主会话锁定
a11y.workerInspected\tViewing a helper. Main session stays pinned.\t正在查看并行助手，仍固定主会话
a11y.returnedToMain\tReturned to main conversation\t已返回主会话
a11y.settingsSaved\tSettings saved\t设置已保存
a11y.settingsSaveFailed\tFailed to save settings\t设置保存失败
a11y.popoverDismissHint\tPress Escape to close details\t按 Esc 关闭详情浮层
a11y.privacyMasked\tAccount details and paths hidden\t已隐藏账号和路径
a11y.privacyRevealed\tAccount details and paths may be visible\t账号和路径可能可见
quota.estApiEqvCap\tEst. API-Eqv Cap\t估算 API 等效配额
quota.estRemainingValue\tEst. Remaining Value\t估算剩余等效配额
quota.estUsedValue\tEst. Used Value\t估算已用等效配额
quota.capDisclaimer\tBased on local API rates. Check the provider for actual limits and charges.\t按本地 API 单价估算，实际配额和账单以服务商为准。
quota.provenance.live\tCurrent Cycle estimate\t按本周期记录估算
quota.provenance.preliminary\tPreliminary (<5% used)\t初步估算（已用 <5%）
quota.provenance.historical\tEstimated from past cycles\t按以往周期估算
quota.provenance.pinned\tPinned Baseline\t已固定基线
quota.provenance.calibrating\tAwaiting readings\t等待读数
quota.cycleHistoryTitle\tCycle Quota History\t配额周期历史记录
quota.partialUnpricedNote\tIncludes unpriced model calls; excluded from baseline median.\t含未定价模型调用，已排除出基线中位数统计。
quota.overageFrozenNote\tFrozen at 0% remaining so AI Credit overages do not inflate cap.\t剩余 0% 时已冻结累计，避免超量 AI 积分拉高估算配额上限。
quota.baseline.shrunk\tLower vs Baseline\t估值低于参考值
quota.baseline.expanded\tHigher vs Baseline\t估值高于参考值
quota.baseline.stable\tNear baseline\t估值接近参考值
quota.baseline.mixShift\tUsage mix changed\t模型或复用比例有变化
quota.baseline.mixCacheNote\tInput reuse changed by at least 20 percentage points. This affects the estimate per quota point.\t提示词缓存复用比例与参考值相差至少 20 个百分点，会影响每点配额的折算金额。
quota.baseline.mixModelNote\tThe most-used model changed. Quota weights may differ from API rates.\t主要使用的模型变了。各模型的配额权重可能与 API 标价不同。
quota.baseline.rollingMedian\tRolling Median\t滚动中位数基线
quota.action.pinBaseline\tPin Baseline\t固定为基线
quota.action.unpinBaseline\tUnpin Baseline\t取消固定基线
quota.agyUsage.calibrate\tCalibrate via agy usage\t通过 agy usage 校准配额
quota.agyUsage.calibrating\tRunning agy usage…\t正在运行 agy usage…
quota.agyUsage.calibrated\tSynced fresh server quota via agy usage\t已通过 agy usage 同步最新服务端配额
quota.agyUsage.notFound\tagy CLI not found on this machine\t本机未检测到 agy CLI
quota.agyUsage.cooldown\tPlease wait before running agy usage again\t请稍候再重新运行 agy usage
quota.agyUsage.unverifiedAccount\tCLI account unverified — isolated from multi-account history\tCLI 账号未核验，已与多账号历史隔离
settings.showQuotaValue\tShow estimated quota value\t显示配额折算金额
settings.showQuotaValueHint\tWhen available, the status bar, panel strip and quota bars show estimates based on API rates. See your provider for actual charges.\t有足够记录时，状态栏、面板顶部和配额条会显示按 API 单价折算的估值。实际账单以服务商为准。
settings.showPanelHoverTooltips\tShow panel hover tooltips\t显示面板悬停浮动提示
settings.showPanelHoverTooltipsHint\tWhen off, click a help icon or pinnable badge, or press Enter or Space to see details.\t关闭后仍可点击问号或可固定的徽章查看说明，也可按 Enter 或空格键。
modelCalls.scopeCurrentCycle\tCurrent Cycle / Today\t当前周期 / 今日
modelCalls.scopeActiveSession\tActive Session\t当前活跃会话
modelCalls.scopeAllRetained\tAll Retained History\t全部留存记录
modelCalls.subagentBadge\tSubagent\t子智能体
modelCalls.historicalDayBadge\tPrior Day\t历史日期`);

/** Explicit set of v1.18.4 quota-cap, `agy usage`, and call-log scope keys. */
export const V1184_TRANSLATION_KEYS: ReadonlySet<string> = /* @__PURE__ */ new Set([
    'quota.estApiEqvCap',
    'quota.estRemainingValue',
    'quota.estUsedValue',
    'quota.capDisclaimer',
    'quota.provenance.live',
    'quota.provenance.preliminary',
    'quota.provenance.historical',
    'quota.provenance.pinned',
    'quota.provenance.calibrating',
    'quota.cycleHistoryTitle',
    'quota.partialUnpricedNote',
    'quota.overageFrozenNote',
    'quota.baseline.shrunk',
    'quota.baseline.expanded',
    'quota.baseline.stable',
    'quota.baseline.mixShift',
    'quota.baseline.mixCacheNote',
    'quota.baseline.mixModelNote',
    'quota.baseline.rollingMedian',
    'quota.action.pinBaseline',
    'quota.action.unpinBaseline',
    'quota.agyUsage.calibrate',
    'quota.agyUsage.calibrating',
    'quota.agyUsage.calibrated',
    'quota.agyUsage.notFound',
    'quota.agyUsage.cooldown',
    'quota.agyUsage.unverifiedAccount',
    'settings.showQuotaValue',
    'settings.showQuotaValueHint',
    'modelCalls.scopeCurrentCycle',
    'modelCalls.scopeActiveSession',
    'modelCalls.scopeAllRetained',
    'modelCalls.subagentBadge',
    'modelCalls.historicalDayBadge',
]);

/** Explicit set of Phase 3 Wave 3B catalog keys for programmatic dead-key audits. */
export const PHASE3_WAVE3B_KEYS: ReadonlySet<string> = /* @__PURE__ */ new Set(/* @__PURE__ */ Object.keys(PHASE3_TRANSLATIONS));

/** All translatable string keys used across the extension and Antigravity App UI. */
export const translations: Record<string, TranslationEntry> = /* @__PURE__ */ Object.assign(
    {},
    CORE_TRANSLATIONS,
    PHASE3_TRANSLATIONS,
);

// ─── Current Language Preference & Effective State ───────────────────────────

let currentLanguagePreference: LanguagePreference = 'auto';
// Pre-init fallback remains 'both' for standalone component unit tests that render without
// booting a host; host initialization (`initI18n` / `initI18nFromState`) resolves unset
// preference ('auto') to the detected single host language ('en' | 'zh').
let currentLanguage: EffectiveDisplayLanguage = 'both';

/**
 * Read the persisted language preference from a `StateBucket`, separating an explicitly stored
 * `'both'` (which MUST be preserved permanently) from a missing/unset preference (`'auto'`).
 */
export function resolveStoredLanguagePreference(state: StateBucket): LanguagePreference {
    const rawDisplay = state.get<unknown>('displayLanguage', undefined);
    if (isLanguage(rawDisplay)) {
        return rawDisplay;
    }

    const rawTopPref = state.get<unknown>('languagePreference', undefined);
    if (isLanguagePreference(rawTopPref)) {
        return rawTopPref;
    }

    const rawAppSettings = state.get<unknown>('appSettings', undefined);
    if (rawAppSettings && typeof rawAppSettings === 'object' && !Array.isArray(rawAppSettings)) {
        const appPref = (rawAppSettings as Record<string, unknown>).languagePreference;
        if (isLanguagePreference(appPref)) {
            return appPref;
        }
    }

    return 'auto';
}

/**
 * Initialize i18n from persisted state.
 * - Explicitly persisted `'en'`, `'zh'`, or `'both'` is restored verbatim (preserving `'both'` permanently).
 * - Missing/unset state defaults to `'auto'` and resolves via host locale priority.
 */
export function initI18nFromState(
    state: StateBucket,
    localeHints?: HostLocaleSources,
): EffectiveDisplayLanguage {
    const preference = resolveStoredLanguagePreference(state);
    const sources = localeHints !== undefined
        ? getRuntimeLocaleSources(localeHints)
        : getRuntimeLocaleSources();
    return setLanguagePreferenceInMemory(preference, sources);
}

/**
 * Get the current persisted/in-memory language preference (`'auto' | 'en' | 'zh' | 'both'`).
 */
export function getLanguagePreference(): LanguagePreference {
    return currentLanguagePreference;
}

/**
 * Get the current default effective display language (`'en' | 'zh' | 'both'`).
 */
export function getLanguage(): Language {
    return currentLanguage;
}

/**
 * Update the in-memory language preference and derive the global fallback effective language
 * without touching persistent storage.
 */
export function setLanguagePreferenceInMemory(
    preference: LanguagePreference,
    localeHints?: HostLocaleSources,
): EffectiveDisplayLanguage {
    if (!isLanguagePreference(preference)) {
        return currentLanguage;
    }
    currentLanguagePreference = preference;
    const sources = localeHints !== undefined
        ? localeHints
        : getRuntimeLocaleSources();
    currentLanguage = resolvePerViewEffectiveLanguage(preference, sources);
    return currentLanguage;
}

/**
 * Persist a `LanguagePreference` (`'auto' | 'en' | 'zh' | 'both'`) to a `StateBucket`
 * and update in-memory state.
 */
export async function setLanguagePreferenceToState(
    preference: LanguagePreference,
    state: StateBucket,
    localeHints?: HostLocaleSources,
): Promise<EffectiveDisplayLanguage> {
    const effective = setLanguagePreferenceInMemory(preference, localeHints);
    await state.update('languagePreference', preference);
    await state.update('displayLanguage', preference === 'auto' ? undefined : preference);
    return effective;
}

/**
 * Update the in-memory display language without touching persistent storage.
 */
export function setLanguageInMemory(lang: Language): void {
    if (isLanguage(lang)) {
        currentLanguagePreference = lang;
        currentLanguage = lang;
    }
}

export async function setLanguageToState(lang: Language, state: StateBucket): Promise<void> {
    if (!isLanguage(lang)) { return; }
    currentLanguagePreference = lang;
    currentLanguage = lang;
    await state.update('displayLanguage', lang);
}

// ─── Translation & Formatting Helpers ────────────────────────────────────────

/**
 * Translate a key to the current (or explicitly requested) language.
 *
 * - `'zh'` → returns Chinese text only
 * - `'en'` → returns English text only
 * - `'both'` → returns "English / 中文" if both differ, otherwise just one
 */
export function t(key: string, lang: Language = currentLanguage): string {
    const entry = translations[key];
    if (!entry) { return key; }

    switch (lang) {
        case 'zh':
            return entry.zh;
        case 'en':
            return entry.en;
        case 'both':
        default:
            if (!entry.en) { return entry.zh; }
            if (!entry.zh) { return entry.en; }
            // If both are identical (e.g. proper names or developer units), don't duplicate
            if (entry.en === entry.zh) { return entry.en; }
            return `${entry.en} / ${entry.zh}`;
    }
}

/**
 * Bilingual helper — returns the appropriate separator-joined string
 * based on current (or explicitly requested) language setting.
 *
 * Usage: `tBi('Model Output', '模型输出')` →
 * - zh: "模型输出"
 * - en: "Model Output"
 * - both: "Model Output / 模型输出"
 */
export function tBi(en: string, zh: string, separator: string = ' / ', lang: Language = currentLanguage): string {
    switch (lang) {
        case 'zh': return zh;
        case 'en': return en;
        case 'both':
        default:
            if (!en) { return zh; }
            if (!zh) { return en; }
            if (en === zh) { return en; }
            return `${en}${separator}${zh}`;
    }
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * Structured bilingual HTML helper for visible webview headings, tabs, buttons, and labels.
 * Preserves plain-text `textContent` / accessibility names (`"English / 中文"`) while
 * allowing CSS to subordinate `.bi-sep` and `.bi-zh` in bilingual mode.
 */
export function tBiHtml(en: string, zh: string, separator: string = ' / ', lang: Language = currentLanguage): string {
    switch (lang) {
        case 'zh': return escapeHtml(zh);
        case 'en': return escapeHtml(en);
        case 'both':
        default:
            if (!en) { return escapeHtml(zh); }
            if (!zh) { return escapeHtml(en); }
            if (en === zh) { return escapeHtml(en); }
            return `<span class="bi-en">${escapeHtml(en)}</span><span class="bi-sep">${escapeHtml(separator)}</span><span class="bi-zh" lang="zh-CN">${escapeHtml(zh)}</span>`;
    }
}

/**
 * Translate a catalog key directly into structured bilingual HTML via `tBiHtml`.
 */
export function tHtml(key: string, lang: EffectiveDisplayLanguage = currentLanguage, separator: string = ' / '): string {
    const entry = translations[key];
    if (!entry) { return escapeHtml(key); }
    return tBiHtml(entry.en, entry.zh, separator, lang);
}

/**
 * Format a finite number using the extension's UI locale (`zh-CN` / `en-US`)
 * rather than the host OS locale so separators stay consistent across platforms.
 */
export function formatNumber(
    value: number,
    options?: Intl.NumberFormatOptions,
    lang: Language = currentLanguage,
): string {
    return value.toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-US', options);
}

/**
 * Format a wall-clock timestamp in deterministic 24-hour `HH:MM:SS` using explicit
 * UI locale (`zh-CN` for `'zh'`, `en-US` for `'en'`/`'both'`) instead of host OS locale.
 */
export function formatClockTime(date: Date, lang: Language = currentLanguage): string {
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
        return '--:--:--';
    }
    const locale = lang === 'zh' ? 'zh-CN' : 'en-US';
    const formatted = date.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
        hourCycle: 'h23',
    });
    // Guard older ICU builds that occasionally emit "24:MM:SS" for midnight.
    return formatted.startsWith('24:') ? `00:${formatted.slice(3)}` : formatted;
}

// ─── v1.18.4 Quota Cap, Baseline & Call-Log Scope Formatters ─────────────────

export type RecentCallsScopeMode = 'current_cycle' | 'active_session' | 'all_retained';

export interface QuotaCapTextFormatOptions extends PerViewLanguageOptions {
    lang?: LanguagePreference | Language | null;
    /** Render compact numeric pair (`~$31.20 / ~$45.00`) for HUD / StatusBar / narrow chips. */
    compact?: boolean;
}

/**
 * Resolve effective display language for v1.18.4 formatters, honoring per-view responsive
 * compacting (`viewportWidthPx <= 480` compacts `'both'` to primary `'en' | 'zh'`).
 */
export function resolveEffectiveQuotaLanguage(
    langOrPref?: LanguagePreference | Language | null,
    viewOptions: PerViewLanguageOptions = {},
): EffectiveDisplayLanguage {
    const raw = langOrPref ?? currentLanguage;
    if (raw === 'en' || raw === 'zh') {
        return raw;
    }
    const sources = getRuntimeLocaleSources(viewOptions);
    return resolvePerViewEffectiveLanguage(raw === 'auto' ? 'auto' : 'both', {
        ...sources,
        viewportWidthPx: viewOptions.viewportWidthPx,
        compactBreakpointPx: viewOptions.compactBreakpointPx,
    });
}

/**
 * Format an implied quota cap & remaining/used value projection into EN, ZH, or Bilingual text.
 */
export function formatQuotaCapValueText(
    projection: Pick<
        QuotaCapProjection,
        'isEstimated' | 'provenance' | 'directionMode' | 'formattedPrimary' | 'formattedCap'
    >,
    options: QuotaCapTextFormatOptions = {},
): string {
    const effLang = resolveEffectiveQuotaLanguage(options.lang, options);
    if (projection.provenance === 'custom_model_isolated') {
        return t('quota.customModelIsolated', effLang);
    }
    if (!projection.isEstimated) {
        return t('quota.provenance.calibrating', effLang);
    }
    if (options.compact) {
        return `${projection.formattedPrimary} / ${projection.formattedCap}`;
    }

    const cleanPrimaryNoTilde = projection.formattedPrimary.startsWith('~')
        ? projection.formattedPrimary.slice(1)
        : projection.formattedPrimary;

    if (projection.directionMode === 'used') {
        const en = `${projection.formattedPrimary} used / ${projection.formattedCap} est.`;
        const zh = `约用 ${cleanPrimaryNoTilde} / 总配额 ${projection.formattedCap}`;
        return tBi(en, zh, ' · ', effLang);
    }

    const en = `${projection.formattedPrimary} left / ${projection.formattedCap} est.`;
    const zh = `约剩 ${cleanPrimaryNoTilde} / 总配额 ${projection.formattedCap}`;
    return tBi(en, zh, ' · ', effLang);
}

/**
 * Format localized provenance badge label (`Current Cycle`, `Preliminary (<5% used)`,
 * `Historical Ref`, `Pinned Baseline`, `Calibrating`, or `Custom Model Isolated`).
 */
export function formatQuotaCapProvenanceLabel(
    provenance: QuotaCapProvenance,
    confidence: QuotaCapConfidence = 'calibrated',
    lang: Language = currentLanguage,
): string {
    switch (provenance) {
        case 'custom_model_isolated':
            return t('quota.customModelIsolated', lang);
        case 'live_cycle':
            return confidence === 'preliminary'
                ? t('quota.provenance.preliminary', lang)
                : t('quota.provenance.live', lang);
        case 'historical_median':
            return t('quota.provenance.historical', lang);
        case 'pinned_baseline':
            return t('quota.provenance.pinned', lang);
        case 'calibrating':
        default:
            return t('quota.provenance.calibrating', lang);
    }
}

/**
 * Format baseline comparison status badge (`Lower vs Baseline -25%`, `Workload Mix Shift`, etc.).
 */
export function formatQuotaCapBaselineBadge(
    comparison: Pick<QuotaCapBaselineComparison, 'status' | 'deltaPct'>,
    lang: Language = currentLanguage,
): string {
    const pctSuffix = typeof comparison.deltaPct === 'number' && Number.isFinite(comparison.deltaPct)
        ? ` (${comparison.deltaPct >= 0 ? '+' : ''}${Math.round(comparison.deltaPct * 100)}%)`
        : '';

    switch (comparison.status) {
        case 'shrunk':
            return `${t('quota.baseline.shrunk', lang)}${pctSuffix}`;
        case 'expanded':
            return `${t('quota.baseline.expanded', lang)}${pctSuffix}`;
        case 'mix_shift_likely':
            return `${t('quota.baseline.mixShift', lang)}${pctSuffix}`;
        case 'stable':
            return t('quota.baseline.stable', lang);
        case 'insufficient_history':
        default:
            return t('quota.insufficientHistory', lang);
    }
}

/**
 * Return localized workload-mix explanation when `status === 'mix_shift_likely'`.
 */
export function formatQuotaCapMixShiftNote(
    comparison: Pick<QuotaCapBaselineComparison, 'status' | 'mixNoteReason'>,
    lang: Language = currentLanguage,
): string {
    if (comparison.status !== 'mix_shift_likely') {
        return '';
    }
    if (comparison.mixNoteReason === 'model_shift') {
        return t('quota.baseline.mixModelNote', lang);
    }
    return t('quota.baseline.mixCacheNote', lang);
}

/**
 * Format localized Recent Calls scope filter label (`current_cycle`, `active_session`, `all_retained`).
 */
export function formatRecentCallsScopeLabel(
    scope: RecentCallsScopeMode,
    lang: Language = currentLanguage,
): string {
    switch (scope) {
        case 'active_session':
            return t('modelCalls.scopeActiveSession', lang);
        case 'all_retained':
            return t('modelCalls.scopeAllRetained', lang);
        case 'current_cycle':
        default:
            return t('modelCalls.scopeCurrentCycle', lang);
    }
}

// ─── v2.1 Unified 56-Key 4-Way Glossary, Dual-Layer ? Tips & PlainCopyLint ───

export type CopyRegister = 'plain' | 'technical';
export type EffectiveLanguage = 'en' | 'zh' | 'both';
export type InterpolationParams = Readonly<Record<string, string | number>>;

export interface GlossaryEntry {
    readonly zhPlain: string;
    readonly zhTechnical: string;
    readonly enPlain: string;
    readonly enTechnical: string;
    /** Full prose sentences resolve `'both'` to single primary host language (`zh` vs `en`). */
    readonly isProse?: boolean;
}

export const V2_GLOSSARY_KEYS = [
    'nav.overview',
    'nav.requests',
    'nav.sessions',
    'nav.context',
    'nav.usage',
    'nav.quotas',
    'nav.settings',
    'nav.about',
    'overview.title',
    'lock.toggle',
    'lock.workerBanner',
    'lock.backToMain',
    'ctx.basis.compaction',
    'ctx.basis.native',
    'ctx.cta.inspect',
    'ctx.cta.largest',
    'ctx.view.map',
    'ctx.view.grid',
    'ctx.prov.exact',
    'ctx.prov.reconciled',
    'ctx.headroom',
    'ctx.health.facets',
    'ctx.tuning.title',
    'ctx.inspector.badge',
    'perf.speedUnit',
    'perf.speedTtft',
    'cache.gemini',
    'cache.claude5m',
    'cache.claude1h',
    'cache.unreported',
    'cache.netWriteCost',
    'req.payloadChip',
    'req.chartModes',
    'req.metrics.7',
    'wf.stages.5',
    'team.header',
    'team.scopeToggle',
    'sess.views',
    'sess.badges',
    'sess.toolCats.9',
    'usage.heatmap',
    'usage.costToggle',
    'quota.direction',
    'quota.pace.under',
    'quota.pace.on',
    'quota.pace.over',
    'quota.eta.safe',
    'quota.eta.deplete',
    'quota.curve',
    'ambient.names',
    'settings.themes',
    'settings.a11y',
    'settings.register',
    'settings.launcher',
    'settings.storage',
    'privacy.maskedToken',
] as const;

export type GlossaryKey = (typeof V2_GLOSSARY_KEYS)[number];

// The browser repaints only this heading. Keep its copy independent of the full glossary.
const OVERVIEW_TITLE: GlossaryEntry = {
    zhPlain: '当前对话实时状态',
    zhTechnical: '实时总控台 (Mission Control)',
    enPlain: 'Live Conversation Status',
    enTechnical: 'Live Mission Control',
};

/** Canonical 56 × 4 = 224 Unified Glossary Catalog (`ARCHITECTURE_DEV_SPEC.md` §6.5.B). */
export const V2_GLOSSARY: Readonly<Record<GlossaryKey, GlossaryEntry>> = {
    'nav.overview': {
        zhPlain: '概览',
        zhTechnical: '概览',
        enPlain: 'Overview',
        enTechnical: 'Overview',
    },
    'nav.requests': {
        zhPlain: '请求',
        zhTechnical: '请求',
        enPlain: 'Requests',
        enTechnical: 'Requests',
    },
    'nav.sessions': {
        zhPlain: '会话',
        zhTechnical: '会话',
        enPlain: 'Sessions',
        enTechnical: 'Sessions',
    },
    'nav.context': {
        zhPlain: '上下文',
        zhTechnical: '上下文',
        enPlain: 'Context',
        enTechnical: 'Context',
    },
    'nav.usage': {
        zhPlain: '用量与费用',
        zhTechnical: '用量与费用',
        enPlain: 'Usage & Cost',
        enTechnical: 'Usage & Cost',
    },
    'nav.quotas': {
        zhPlain: '配额',
        zhTechnical: '配额',
        enPlain: 'Quotas',
        enTechnical: 'Quotas',
    },
    'nav.settings': {
        zhPlain: '设置',
        zhTechnical: '设置',
        enPlain: 'Settings',
        enTechnical: 'Settings',
    },
    'nav.about': {
        zhPlain: '关于',
        zhTechnical: '关于 (About)',
        enPlain: 'About',
        enTechnical: 'About',
    },
    'overview.title': OVERVIEW_TITLE,
    'lock.toggle': {
        zhPlain: '锁定主对话',
        zhTechnical: '锁定 Root 会话 (Lock-to-Main)',
        enPlain: 'Lock to Main Chat',
        enTechnical: 'Lock Root Session',
    },
    'lock.workerBanner': {
        zhPlain: '正在查看并行助手：{name}',
        zhTechnical: '临时检视 Worker：{name} (inspectedMemberId)',
        enPlain: 'Inspecting helper: {name}',
        enTechnical: 'Inspecting worker: {name}',
        isProse: true,
    },
    'lock.backToMain': {
        zhPlain: '← 返回主对话',
        zhTechnical: '← 返回 Coordinator 主会话',
        enPlain: '← Back to Main Chat',
        enTechnical: '← Back to Coordinator',
    },
    'ctx.basis.compaction': {
        zhPlain: '自动整理前 {cap}',
        zhTechnical: '压缩上限 {cap}',
        enPlain: 'Auto-summary {cap}',
        enTechnical: 'Compaction limit {cap}',
    },
    'ctx.basis.native': {
        zhPlain: '模型总容量 {cap}',
        zhTechnical: '原生窗口 {cap}',
        enPlain: 'Model capacity {cap}',
        enTechnical: 'Native window {cap}',
    },
    'ctx.cta.inspect': {
        zhPlain: '查看空间明细 →',
        zhTechnical: '打开上下文构成 →',
        enPlain: 'Inspect Space →',
        enTechnical: 'Open Context Anatomy →',
    },
    'ctx.cta.largest': {
        zhPlain: '定位最大占用项 →',
        zhTechnical: '检视最大 Partition 条目 →',
        enPlain: 'Locate Largest Item →',
        enTechnical: 'Inspect Top Partition Item →',
    },
    'ctx.view.map': {
        zhPlain: '面积图',
        zhTechnical: '按词元占比的矩形树图',
        enPlain: 'Area map',
        enTechnical: 'Token-weighted treemap',
    },
    'ctx.view.grid': {
        zhPlain: '方格图',
        zhTechnical: '400 格华夫图 (50×8 Waffle)',
        enPlain: 'Block Grid',
        enTechnical: '400-Cell Waffle (50×8)',
    },
    'ctx.prov.exact': {
        zhPlain: '精确',
        zhTechnical: '精确 (RPC 真值)',
        enPlain: 'Exact',
        enTechnical: 'Exact (Host RPC)',
    },
    'ctx.prov.reconciled': {
        zhPlain: '估算（按总量校准）',
        zhTechnical: '~估算 (字节权重锚定总和)',
        enPlain: 'Estimate aligned to total',
        enTechnical: '~Est. (Byte-Weighted Reconciled)',
    },
    'ctx.headroom': {
        zhPlain: '预计还可聊 {n} 轮',
        zhTechnical: '预测余量 ~{n} turns',
        enPlain: 'About {n} turns left',
        enTechnical: '~{n} turns headroom',
        isProse: true,
    },
    'ctx.health.facets': {
        zhPlain: '输入复用 · 整理前占用 · 增长速度 · 成功率',
        zhTechnical: 'Cache · Lean Start · Pace · Reliability',
        enPlain: 'Input reuse · Starting size · Growth · Success rate',
        enTechnical: 'Cache · Lean Start · Pace · Reliability',
    },
    'ctx.tuning.title': {
        zhPlain: '省空间建议模拟',
        zhTechnical: '反事实压缩与工具裁剪模拟 (Tuned for you)',
        enPlain: 'Space-Saving Simulator',
        enTechnical: 'Counterfactual Compaction & Pruning',
    },
    'ctx.inspector.badge': {
        zhPlain: '实时读取本地内容 · 不另存副本',
        zhTechnical: '仅内存按需流式预览 (ctxtext) · 零落盘',
        enPlain: 'Read live from disk · never stored',
        enTechnical: 'In-memory ctxtext stream · zero retention',
    },
    'perf.speedUnit': {
        zhPlain: '{v} 词元/秒',
        zhTechnical: '{v} tok/s',
        enPlain: '{v} tok/s',
        enTechnical: '{v} tok/s',
    },
    'perf.speedTtft': {
        zhPlain: '生成速度 {v} 词元/秒 · 首次输出等待 {ttft}',
        zhTechnical: '解码速率 {v} tok/s · TTFT {ttft}',
        enPlain: 'Output {v} tok/s · First output after {ttft}',
        enTechnical: 'Decode {v} tok/s · TTFT {ttft}',
        isProse: true,
    },
    'cache.gemini': {
        zhPlain: '上次输入复用 {p}% · 已间隔 {age}',
        zhTechnical: '实证隐式 LRU 复用 {p}% · 停顿 {age}',
        enPlain: 'Last input reuse {p}% · {age} idle',
        enTechnical: 'Implicit LRU reuse {p}% · {age} idle',
        isProse: true,
    },
    'cache.claude5m': {
        zhPlain: '上次输入复用 {p}% · 预计缓存约 5 分钟',
        zhTechnical: '临时缓存 {p}% (Ephemeral ~5m 预估)',
        enPlain: 'Last input reuse {p}% · About 5 min of caching',
        enTechnical: 'Ephemeral ~5m reuse {p}%',
        isProse: true,
    },
    'cache.claude1h': {
        zhPlain: '上次输入复用 {p}% · 缓存周期 1 小时',
        zhTechnical: '1h 显式缓存 {p}% (Ephemeral 1h)',
        enPlain: 'Last input reuse {p}% · 1-hour cache',
        enTechnical: 'Ephemeral 1h reuse {p}%',
        isProse: true,
    },
    'cache.unreported': {
        zhPlain: '未提供输入复用数据',
        zhTechnical: '未上报缓存遥测（聚合分母已剔除）',
        enPlain: 'Input reuse unavailable',
        enTechnical: 'Unreported cache telemetry (excluded)',
        isProse: true,
    },
    'cache.netWriteCost': {
        zhPlain: '缓存写入净投入 +{p}%',
        zhTechnical: 'Cache Write 预热净增 +{p}%',
        enPlain: 'Net cache write +{p}%',
        enTechnical: 'Cache write surcharge +{p}%',
    },
    'req.payloadChip': {
        zhPlain: '每次发送内容占比',
        zhTechnical: '上行载荷构成 (Payload Anatomy)',
        enPlain: 'What Each Request Sends',
        enTechnical: 'Upstream Payload Anatomy',
    },
    'req.chartModes': {
        zhPlain: '柱状图 / 折线图',
        zhTechnical: '堆叠/刻标柱图 / Monotone-X 折线',
        enPlain: 'Bars / Lines',
        enTechnical: 'Stacked/Marker Bars / Monotone-X',
    },
    'req.metrics.7': {
        zhPlain: '用量 · 估算费用 · 请求数 · 速度 · 首次输出等待 · 占用变化 · 输入复用',
        zhTechnical: 'Tokens · Cost · Count · Decode · TTFT · Context Δ · Cache %',
        enPlain: 'Usage · Est. cost · Requests · Speed · Initial wait · Context change · Input reuse',
        enTechnical: 'Tokens · Cost · Count · Decode · TTFT · Context Δ · Cache %',
    },
    'wf.stages.5': {
        zhPlain: '1.停顿与缓存 · 2.首字响应 · 3.思考推演(~估) · 4.正文生成(~估) · 5.工具执行间隔',
        zhTechnical: '1.Idle & Cache · 2.TTFT · 3.Thinking(~Est) · 4.Decode(~Est) · 5.Tool Gap',
        enPlain: '1.Idle & Cache · 2.First Token · 3.Thinking(~Est) · 4.Streaming(~Est) · 5.Tool Gap',
        enTechnical: '1.Idle & Empirical · 2.TTFT · 3.Thinking(~Est) · 4.Decode(~Est) · 5.Tool Gap',
    },
    'team.header': {
        zhPlain: '并行协作子任务（主对话 + {n} 个并行助手）',
        zhTechnical: '活跃 Swarm 拓扑 (Coordinator + {n}× Workers)',
        enPlain: 'Parallel Team (Main + {n} helpers)',
        enTechnical: 'Swarm Topology (Coordinator + {n}×)',
    },
    'team.scopeToggle': {
        zhPlain: '含并行助手合计 ↔ 仅当前对话',
        zhTechnical: '含子代理汇总 (Roll-up) ↔ 仅自身 (Self)',
        enPlain: 'With Parallel Helpers ↔ This Chat Only',
        enTechnical: 'Swarm Roll-up ↔ Self Only',
    },
    'sess.views': {
        zhPlain: '会话列表树 ↔ 习惯洞察',
        zhTechnical: '会话树 (Session Tree) ↔ 行为洞察 (Activity Bento)',
        enPlain: 'Conversation Tree ↔ Usage Patterns',
        enTechnical: 'Session Tree ↔ Activity Bento',
    },
    'sess.badges': {
        zhPlain: '有回退记录 · 已自动整理',
        zhTechnical: 'Rewind 分支回退 · Checkpoint 压缩',
        enPlain: 'Rewound · Auto-summarized',
        enTechnical: 'Branch Rewind · Checkpoint Compaction',
    },
    'sess.toolCats.9': {
        zhPlain: '读文件 · 跑命令 · 改代码 · 搜内容 · 写文件 · 找路径 · 子任务 · 扩展工具 · 其他',
        zhTechnical: 'Read · Bash/Cmd · Edit · Grep · Write · Glob · Subagent · MCP · Other',
        enPlain: 'Read File · Run Cmd · Edit Code · Search · Write File · Find Path · Subtasks · MCP Tools · Other',
        enTechnical: 'Read · Exec · Edit · Grep · Write · Glob · Subagent · MCP · Other',
    },
    'usage.heatmap': {
        zhPlain: '按日查看用量',
        zhTechnical: '每日用量热力图（四分位）',
        enPlain: 'Daily usage',
        enTechnical: 'Daily usage heatmap (quartiles)',
    },
    'usage.costToggle': {
        zhPlain: '含缓存估价 ↔ 未复用时的估价（相差 {p}%）',
        zhTechnical: '含缓存 API 等效费用 ↔ 无缓存基准原价',
        enPlain: 'Est. cost with reuse ↔ Without reuse ({p}% difference)',
        enTechnical: 'With-Cache API Equiv. ↔ Uncached Base',
    },
    'quota.direction': {
        zhPlain: '剩余优先 ↔ 已用占比',
        zhTechnical: 'Left 剩余优先 ↔ Used 已用占比',
        enPlain: 'Remaining First ↔ Used %',
        enTechnical: 'Left ↔ Used',
    },
    'quota.pace.under': {
        zhPlain: '消耗落后时间进度 {p} 个百分点',
        zhTechnical: '已用 − 时间 = −{p} 个百分点',
        enPlain: 'Usage trails elapsed time by {p} percentage points',
        enTechnical: 'Pace −{p} pp',
        isProse: true,
    },
    'quota.pace.on': {
        zhPlain: '消耗与时间进度接近',
        zhTechnical: '已用与时间进度相差不超过 5 个百分点',
        enPlain: 'Usage near even pace',
        enTechnical: 'Pace within ±5 pp',
        isProse: true,
    },
    'quota.pace.over': {
        zhPlain: '消耗超出时间进度 {p} 个百分点',
        zhTechnical: '已用 − 时间 = +{p} 个百分点',
        enPlain: 'Usage leads elapsed time by {p} percentage points',
        enTechnical: 'Pace +{p} pp',
        isProse: true,
    },
    'quota.eta.safe': {
        zhPlain: '按当前速度预计可用至重置',
        zhTechnical: 'Active/EWMA OLS：预计撑过重置',
        enPlain: 'Likely to last until reset',
        enTechnical: 'Active/EWMA OLS: lasts past reset',
        isProse: true,
    },
    'quota.eta.deplete': {
        zhPlain: '按当前速度预计 {time} 用完',
        zhTechnical: 'Active/EWMA OLS：预计 {time} 耗尽',
        enPlain: 'May run out {time} at this pace',
        enTechnical: 'Active/EWMA OLS: depletes {time}',
        isProse: true,
    },
    'quota.curve': {
        zhPlain: '配额消耗走势',
        zhTechnical: '配额燃尽曲线 (quotaCurve + OLS)',
        enPlain: 'Quota Burn Trend',
        enTechnical: 'quotaCurve (Even-Burn + OLS)',
    },
    'ambient.names': {
        zhPlain: '窗口右上角浮条 · 输入框进度环 · IDE 底部状态栏 · 面板顶栏 · 终端状态行',
        zhTechnical: 'TopBar CDP Pill · Composer Ring · IDE Status Bar · #nativeHudHost · agy-statusline',
        enPlain: 'Top Bar Pill · Composer Ring · IDE Status Bar · Panel HUD · Terminal Line',
        enTechnical: 'TopBar CDP Pill · Composer Ring · IDE Status Bar · #nativeHudHost · agy-statusline',
    },
    'settings.themes': {
        zhPlain: '浅色 · 深色 · 宣纸 · 松烟',
        zhTechnical: 'Light · Dark · Paper · Ink',
        enPlain: 'Light · Dark · Paper · Ink',
        enTechnical: 'Light · Dark · Paper · Ink',
    },
    'settings.a11y': {
        zhPlain: '图表加纹理',
        zhTechnical: '图表纹理（SVG Pattern）',
        enPlain: 'Chart patterns',
        enTechnical: 'Chart patterns (SVG)',
    },
    'settings.register': {
        zhPlain: '通俗直白 ↔ 开发者术语',
        zhTechnical: 'copyRegister: plain ↔ technical',
        enPlain: 'Plain Language ↔ Developer Terms',
        enTechnical: 'copyRegister: plain ↔ technical',
    },
    'settings.launcher': {
        zhPlain: 'Antigravity 悬浮增强启动器',
        zhTechnical: '零魔改持久化 CDP 启动器',
        enPlain: 'Antigravity Overlay Enhancer Launcher',
        enTechnical: 'Zero-Patch Persistent CDP Launcher',
    },
    'settings.storage': {
        zhPlain: '本机记录与清理',
        zhTechnical: '分片存储与清理',
        enPlain: 'Local records & cleanup',
        enTechnical: 'Sharded storage & cleanup',
    },
    'privacy.maskedToken': {
        zhPlain: '[已打码]',
        zhTechnical: '[已脱敏 / Masked]',
        enPlain: '[Masked]',
        enTechnical: '[Redacted / Masked]',
    },
};

export type ShortNavTabId =
    | 'overview'
    | 'requests'
    | 'sessions'
    | 'context'
    | 'usage'
    | 'quotas'
    | 'settings';

export const SHORT_NAV_LABELS: Readonly<Record<ShortNavTabId, { readonly zh: string; readonly en: string }>> = {
    overview: { zh: '概览', en: 'Home' },
    requests: { zh: '请求', en: 'Calls' },
    sessions: { zh: '会话', en: 'Chats' },
    context: { zh: '空间', en: 'Ctx' },
    usage: { zh: '用量', en: 'Usage' },
    quotas: { zh: '配额', en: 'Quota' },
    settings: { zh: '设置', en: 'Prefs' },
};

let currentCopyRegister: CopyRegister = 'plain';

export function isCopyRegister(value: unknown): value is CopyRegister {
    return value === 'plain' || value === 'technical';
}

export function getCopyRegister(): CopyRegister {
    return currentCopyRegister;
}

export function setCopyRegisterInMemory(register: CopyRegister): CopyRegister {
    if (isCopyRegister(register)) {
        currentCopyRegister = register;
    }
    return currentCopyRegister;
}

function interpolateTemplate(template: string, params?: InterpolationParams): string {
    if (!params) {
        return template;
    }
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, token: string) => {
        if (Object.prototype.hasOwnProperty.call(params, token)) {
            return String(params[token]);
        }
        return full;
    });
}

function resolveGlossaryEffectiveLanguage(
    langOverride?: EffectiveLanguage | 'auto',
    isProse?: boolean,
): EffectiveLanguage {
    const raw = langOverride ?? currentLanguage;
    if (raw === 'zh' || raw === 'en') {
        return raw;
    }
    if (raw === 'auto') {
        return detectHostLocaleLanguage(getRuntimeLocaleSources());
    }
    // In `'both'` mode, full prose sentences resolve to the host's primary language (`zh` vs `en`).
    if (isProse) {
        return detectHostLocaleLanguage(getRuntimeLocaleSources());
    }
    return 'both';
}

export function tReg(
    key: GlossaryKey,
    params?: InterpolationParams,
    register: CopyRegister = currentCopyRegister,
    langOverride?: EffectiveLanguage,
): string {
    const entry = V2_GLOSSARY[key];
    if (!entry) {
        return key;
    }
    const reg: CopyRegister = isCopyRegister(register) ? register : 'plain';
    const zh = interpolateTemplate(reg === 'technical' ? entry.zhTechnical : entry.zhPlain, params);
    const en = interpolateTemplate(reg === 'technical' ? entry.enTechnical : entry.enPlain, params);
    const effLang = resolveGlossaryEffectiveLanguage(langOverride, entry.isProse);
    if (effLang === 'zh') {
        return zh;
    }
    if (effLang === 'en') {
        return en;
    }
    if (en === zh) {
        return en;
    }
    return `${en} / ${zh}`;
}

export function tOverviewTitleHtml(register: CopyRegister, lang: Language): string {
    const { enTechnical, zhTechnical, enPlain, zhPlain } = OVERVIEW_TITLE;
    return register === 'technical'
        ? tBiHtml(enTechnical, zhTechnical, ' / ', lang)
        : tBiHtml(enPlain, zhPlain, ' / ', lang);
}

export function tRegHtml(
    key: GlossaryKey,
    params?: InterpolationParams,
    register: CopyRegister = currentCopyRegister,
    langOverride?: EffectiveLanguage,
): string {
    const entry = V2_GLOSSARY[key];
    if (!entry) {
        return escapeHtml(key);
    }
    const reg: CopyRegister = isCopyRegister(register) ? register : 'plain';
    const zh = interpolateTemplate(reg === 'technical' ? entry.zhTechnical : entry.zhPlain, params);
    const en = interpolateTemplate(reg === 'technical' ? entry.enTechnical : entry.enPlain, params);
    const effLang = resolveGlossaryEffectiveLanguage(langOverride, entry.isProse);
    return tBiHtml(en, zh, ' / ', effLang);
}

/**
 * Returns compact `<= 480px` / `<= 640px` `AUX_PANE` short 7-tab label (`概览..设置` / `Home..Prefs`).
 * Note: at `<= 480px`, `'both'` automatically folds to the host's primary language (`zh` or `en`).
 */
export function getShortNavLabel(
    tabId: ShortNavTabId,
    langOverride?: EffectiveLanguage | 'auto',
    localeOverrides: HostLocaleSources = {},
): string {
    const pair = SHORT_NAV_LABELS[tabId];
    const raw = langOverride ?? currentLanguage;
    if (raw === 'zh') {
        return pair.zh;
    }
    if (raw === 'en') {
        return pair.en;
    }
    const primary = detectHostLocaleLanguage(getRuntimeLocaleSources(localeOverrides));
    return primary === 'zh' ? pair.zh : pair.en;
}

// ─── 17-Topic Dual-Layer ? Explain Catalog (`#acmRichTipPopover`) ─────────────

export interface DualLayerTipCopy {
    readonly titleZh: string;
    readonly titleEn: string;
    readonly plainSummaryZh: string;
    readonly plainSummaryEn: string;
    readonly whenToCareZh: string;
    readonly whenToCareEn: string;
    readonly techProvenanceZh: string;
    readonly techProvenanceEn: string;
}

export const DUAL_LAYER_TIP_TOPICS = [
    'cache',
    'speed',
    'cap',
    'pace',
    'treemap',
    'rollup',
    'health',
    'simulator',
    'waterfall',
    'rootLock',
    'orchestrator',
    'focusTime',
    'storage',
    'quotaWeights',
    'quotaValuationBasis',
    'payload',
    'privacy',
] as const;

export type DualLayerTipTopic = (typeof DUAL_LAYER_TIP_TOPICS)[number];

const QUOTA_WEIGHTS_TIP: DualLayerTipCopy = {
    titleZh: '同组模型如何共用配额',
    titleEn: 'How models share quota',
    plainSummaryZh: '同组模型共用配额。5 小时和每周分别计算，各有重置时间。使用前先看哪项剩得少。',
    plainSummaryEn: 'Models in a group share quota. The 5-hour and weekly limits reset separately. Check which has less left.',
    whenToCareZh: '模型组合和输入复用会影响折算金额。估值下降不代表服务商降低了配额。',
    whenToCareEn: 'Model mix and input reuse affect the estimate. A lower value does not establish a quota cut.',
    techProvenanceZh: '经验折算 C_pool = Σ(w_m·Δcost_m)/ΣΔq。Neon、Hydrogen 权重 1，Carbon、Argon 先验 3，编排模型取对应底座。周池约为短时池 4 倍属经验值。未定价时可能仅能部分估算。',
    techProvenanceEn: 'Empirical C_pool = Σ(w_m·Δcost_m)/ΣΔq. Neon and Hydrogen use 1, Carbon and Argon a prior of 3. Orchestrator follows the base. The 4× weekly ratio is empirical. Unpriced routes can limit coverage.',
};

export const DUAL_LAYER_TIPS: Readonly<Record<DualLayerTipTopic, DualLayerTipCopy>> = {
    cache: {
        titleZh: '输入中已复用的比例',
        titleEn: 'Input reuse',
        plainSummaryZh: '模型可从缓存读取部分输入。只统计有读数的请求。读数为零也计入，未提供的另算。',
        plainSummaryEn: 'Models can read some input from cache. The calculation includes reported zeros and excludes missing readings.',
        whenToCareZh: '复用比例不能直接换算为节省的费用、时间或空间。连续为零时可核对模型和输入是否变动。',
        whenToCareEn: 'Reuse alone cannot tell you how much money, time or space you saved. For repeated zeros, check for model or input changes.',
        techProvenanceZh: '按输入词元加权。ΣcacheRead / Σ(input + cacheRead + cacheWrite)，剔除未上报与零词元中断请求。',
        techProvenanceEn: 'Input-weighted ΣcacheRead / Σ(input + cacheRead + cacheWrite). Excludes missing readings and zero-token aborts.',
    },
    speed: {
        titleZh: '生成速度与首次输出等待',
        titleEn: 'Output speed and initial wait',
        plainSummaryZh: '生成速度按开始输出后每秒生成的词元数计算。首次输出等待从请求发出算起。',
        plainSummaryEn: 'Output speed counts tokens per second after output starts. Initial wait starts when the request is sent.',
        whenToCareZh: '“等待超过 4 秒”是筛选条件。请求等得久也可能成功。',
        whenToCareEn: 'A wait over 4 seconds is a filter. The request may still succeed.',
        techProvenanceZh: '解码速度 = 输出词元 / 流式秒数。模型调用 E2E 另计首字延迟 TTFT，不含工具执行。短样本规则依视图而异。',
        techProvenanceEn: 'Decode = output tokens / streaming seconds. Model-call E2E includes TTFT and excludes tool execution. Short-sample rules vary by view.',
    },
    cap: {
        titleZh: '自动整理参考线与模型总容量',
        titleEn: 'Auto-summary guide and model capacity',
        plainSummaryZh: '对话变长时，应用可能概括较早的内容。参考线用于估算整理前的余量，实际时间由应用决定。',
        plainSummaryEn: 'The app may summarize older messages as a chat grows. The guide estimates room before that happens. The app decides when.',
        whenToCareZh: '切换依据只改变占比和余量的计算。模型设置和对话内容不变。20 万词元刻度仅供参考。',
        whenToCareEn: 'Switching the basis recalculates the percentage and room left. Your model and messages stay the same. The 200K marker is for reference.',
        techProvenanceZh: '占用 ÷ 所选上限（compactionLimit 或 nativeLimit）。完整观测默认按所选占比和整理占比中较高者在 65% / 80% 提醒。概览仅有基础读数时按 65% / 85% 提醒。',
        techProvenanceEn: 'Usage ÷ compactionLimit or nativeLimit. Full observations default to 65% / 80% on the higher of selected and compaction usage. Overview uses 65% / 85% for basic readings alone.',
    },
    pace: {
        titleZh: '配额消耗与重置时间',
        titleEn: 'Quota usage and resets',
        plainSummaryZh: '5 小时和每周配额分别计算。条形表示配额比例，刻度表示周期时间进度。',
        plainSummaryEn: 'The 5-hour and weekly limits are separate. A bar shows quota, and its tick tracks time in that cycle.',
        whenToCareZh: '已用比例超过已过时间比例时，按当前速度可能提前用完。预测会随用量变化。',
        whenToCareEn: 'If usage outpaces elapsed time, quota may run out before reset. Forecasts change with usage.',
        techProvenanceZh: '按已用占比 65% / 85% 分档。节奏差 = 已用% − 已过时间%，±5 个百分点内视为接近。按账号和活跃段做 EWMA / OLS 预测。',
        techProvenanceEn: 'Used quota thresholds are 65% / 85%. Pace = used% − elapsed%, with a ±5 pp tolerance. Active-segment EWMA / OLS forecasts are account-specific.',
    },
    treemap: {
        titleZh: '占用构成与方格图',
        titleEn: 'Context shares and grid',
        plainSummaryZh: '各类占比按分类词元合计计算。暂时无法细分的内容也计入占用。空闲空间另算。',
        plainSummaryEn: 'Shares use the sum of category tokens. Unclassified content counts as used. Free space is separate.',
        whenToCareZh: '分类合计可能与当前占用不同。小项即使分不到一格，也能在清单中找到。',
        whenToCareEn: 'The category total can differ from current usage. Check the list for items too small to fill a cell.',
        techProvenanceZh: '矩形树图面积按词元数线性分配。400 格用最大余数法分配整格，格数有取整误差。',
        techProvenanceEn: 'Treemap area scales linearly with tokens. The 400-cell grid rounds shares using the largest remainder method.',
    },
    rollup: {
        titleZh: '主会话与并行助手的合计',
        titleEn: 'Main session and helper totals',
        plainSummaryZh: '合计包含有记录的助手用量和估算费用。上下文占比按各自会话计算。',
        plainSummaryEn: 'Totals include recorded helper usage and estimated costs. Each session has its own context percentage.',
        whenToCareZh: '先核对已记录的成员和可计价请求。缺少记录时，合计只反映已知部分。',
        whenToCareEn: 'Check which members and priced requests are included. Missing records limit coverage.',
        techProvenanceZh: '按 conversation_summaries.parent_conversation_id 和 topology-edges.json 关联成员，保留已结束成员的记录。',
        techProvenanceEn: 'Uses conversation_summaries.parent_conversation_id and topology-edges.json to link members, including completed helpers.',
    },
    health: {
        titleZh: '会话评分',
        titleEn: 'Session score',
        plainSummaryZh: '按输入复用、整理前占用、占用增速与失败和重试情况估算，满分 100。',
        plainSummaryEn: 'The score out of 100 combines input reuse, context pressure, growth and reliability.',
        whenToCareZh: '分数变化时查看各项读数，单看总分无法判断原因。',
        whenToCareEn: 'Check each measure when the score changes. The total alone cannot explain why.',
        techProvenanceZh: '权重依次为 30%、20%、25%、25%。没有会话时不评分。',
        techProvenanceEn: 'Weights are 30%, 20%, 25% and 25%, respectively. No sessions means no score.',
    },
    simulator: {
        titleZh: '估算整理效果',
        titleEn: 'Estimate the effect of summarizing',
        plainSummaryZh: '按当前模型比较不同整理时机与缩短工具输出后的估计用量。',
        plainSummaryEn: 'Compare estimated usage for different summary times and shorter tool output on this model.',
        whenToCareZh: '模拟不会更改会话或模型设置。',
        whenToCareEn: 'Simulation leaves the chat and model settings unchanged.',
        techProvenanceZh: '按 0.45–0.92 × compactionLimit 比较工具输出裁剪档位与模型缓存费率。',
        techProvenanceEn: 'Uses 0.45–0.92 × compactionLimit, tool-output pruning levels and model cache rates.',
    },
    waterfall: {
        titleZh: '一次请求花了多久',
        titleEn: 'Request timing',
        plainSummaryZh: '有记录时可查看首次输出等待和持续输出时间。思考与正文的耗时按比例估算。',
        plainSummaryEn: 'Where available, compare initial wait and streaming time. Thinking and reply times are estimates.',
        whenToCareZh: '请求之间的间隔可能包含其他活动，无法据此断定工具执行了多久。',
        whenToCareEn: 'Gaps between requests may include other activity and cannot establish tool runtime.',
        techProvenanceZh:
            '能量守恒拆分：thinkingMsEst = round(streamMs × clamp(thinking/output,0,1))，decodeMsEst = max(0, streamMs - thinkingMsEst)；活跃耗时 = TTFT + streamMs（零双重累加，0ms 阶段宽度 0%）',
        techProvenanceEn:
            'Conserved split: thinkingMsEst = round(streamMs * clamp(thinking/output,0,1)), decodeMsEst = max(0, streamMs - thinkingMsEst); active = TTFT + streamMs (zero double-add, 0% width for 0ms)',
    },
    rootLock: {
        titleZh: '固定查看主会话',
        titleEn: 'Pin the main session',
        plainSummaryZh: '固定后，助手在后台更新时面板仍显示主会话。可以临时查看助手，再返回主会话。',
        plainSummaryEn: 'Background updates keep the main session in view. You can inspect a helper and return.',
        whenToCareZh: '切换查看对象不会停止其他会话。',
        whenToCareEn: 'Changing the view keeps other sessions running.',
        techProvenanceZh: 'SwarmFocusLockState 分别记录 observedHostFocus、lockedRootId 与 inspectedMemberId，不改宿主焦点。',
        techProvenanceEn: 'SwarmFocusLockState tracks observedHostFocus, lockedRootId and inspectedMemberId separately without changing host focus.',
    },
    orchestrator: {
        titleZh: '主回复与后台请求',
        titleEn: 'Replies and background requests',
        plainSummaryZh: '自动生成标题、摘要或选择模型也可能发起请求。',
        plainSummaryEn: 'Generating a title or summary or selecting a model can also create requests.',
        whenToCareZh: '一次提问可能对应多次请求。查看平均耗时前请核对范围。',
        whenToCareEn: 'One prompt can lead to several requests. Check the scope before comparing average times.',
        techProvenanceZh:
            '保留 v1.18.4 Orchestrator Split 分流口径 · 0 词元中断与后台轻量路由调用不重置主分支缓存停顿计时器',
        techProvenanceEn:
            'Preserved v1.18.4 Orchestrator Split · 0-token aborts and background routing calls never reset main-branch cache idle timers',
    },
    focusTime: {
        titleZh: '连续活动时长',
        titleEn: 'Active time',
        plainSummaryZh: '只合计间隔不足 5 分钟的相邻活动之间的时间。',
        plainSummaryEn: 'Only gaps under 5 minutes between consecutive activities count.',
        whenToCareZh: '这段时间可能包含等待，无法衡量专注程度。',
        whenToCareEn: 'This can include waiting time. It does not measure attention.',
        techProvenanceZh: '只计入 0 ≤ gapMs < 300000 的时间段。',
        techProvenanceEn: 'Includes only 0 ≤ gapMs < 300000.',
    },
    storage: {
        titleZh: '记录保存在何处',
        titleEn: 'Where records are stored',
        plainSummaryZh: '历史记录按会话分文件保存在本机。主文件大小不包含这些记录文件。',
        plainSummaryEn: 'The monitor stores local history in separate session files. Their sizes are excluded from the main file size.',
        whenToCareZh: '设置备份只包含偏好，无法恢复会话历史。',
        whenToCareEn: 'Settings backups contain preferences only and cannot restore session history.',
        techProvenanceZh: 'state-v1.json 保留 version 1。telemetry-v2 通过 manifest.json 引用各会话分片。',
        techProvenanceEn: 'state-v1.json stays at version 1. In telemetry-v2, manifest.json references per-session shards.',
    },
    quotaWeights: QUOTA_WEIGHTS_TIP,
    quotaValuationBasis: QUOTA_WEIGHTS_TIP,
    payload: {
        titleZh: '每次请求的输入构成',
        titleEn: 'Input per request',
        plainSummaryZh: '输入可能包含历史消息、工具结果、规则和技能说明。',
        plainSummaryEn: 'Input may include chat history, tool results, rules and skill descriptions.',
        whenToCareZh: '查看占比较大的项目时，请同时核对统计范围。',
        whenToCareEn: 'Check the scope when reviewing large items.',
        techProvenanceZh: '按筛选内请求的输入词元数加权。',
        techProvenanceEn: 'Weighted by input tokens across filtered requests.',
    },
    privacy: {
        titleZh: '共享屏幕前的隐私保护',
        titleEn: 'Privacy when sharing your screen',
        plainSummaryZh: '在已绑定的本机面板中，严格模式会隐藏项目名和会话标题。账号与路径另有遮罩。',
        plainSummaryEn: 'Strict mode hides project names and session titles in a linked local panel. Accounts and paths have separate masking.',
        whenToCareZh: '共享前请核对当前画面。分享导出文件前另行检查内容。',
        whenToCareEn: 'Review the screen before sharing. Check exported files separately.',
        techProvenanceZh: '在渲染前替换敏感文本，切换时清理旧视图。显示偏好不会扩大本机历史读取权限。',
        techProvenanceEn: 'Redacts text before rendering and clears stale views on change. Display preferences grant no additional history access.',
    },
};

export function getDualLayerTip(topic: string): DualLayerTipCopy | undefined {
    if (Object.prototype.hasOwnProperty.call(DUAL_LAYER_TIPS, topic)) {
        return DUAL_LAYER_TIPS[topic as DualLayerTipTopic];
    }
    return undefined;
}

export interface RenderDualLayerHelpButtonOptions {
    readonly instanceKey?: string;
    readonly langOverride?: EffectiveLanguage | 'auto';
    readonly className?: string;
}

/**
 * Renders an accessible `>= 24×24px` `?` explain trigger (`CC-52`).
 * Carries `data-help="<topic>"` and `data-popover-key="<topic>:<instance>"` so
 * `drawer-shell.ts` enforces strictly `<= 1` `[aria-expanded="true"]` instance.
 */
export function renderDualLayerHelpButtonHtml(
    topic: DualLayerTipTopic,
    options?: RenderDualLayerHelpButtonOptions,
): string {
    const tip = DUAL_LAYER_TIPS[topic];
    const eff = resolveGlossaryEffectiveLanguage(options?.langOverride, true);
    const title = eff === 'zh' ? tip.titleZh : tip.titleEn;
    const ariaLabel = eff === 'zh' ? `了解：${title}` : `Explain: ${title}`;
    const popKey = options?.instanceKey ? `${topic}:${options.instanceKey}` : topic;
    const cls = options?.className ? `q-help-btn ${options.className}` : 'q-help-btn';
    return `<button type="button" class="${escapeHtml(cls)}" data-help="${escapeHtml(topic)}" data-popover-key="${escapeHtml(popKey)}" aria-expanded="false" aria-label="${escapeHtml(ariaLabel)}">?</button>`;
}

/**
 * Renders the 2-layer body of `#acmRichTipPopover` for `topic`, placing technical
 * formulas strictly inside `[data-tooltip-layer="technical"]` (`PlainCopyLint` contract).
 */
export function renderDualLayerTipCardInnerHtml(
    topic: DualLayerTipTopic,
    langOverride?: EffectiveLanguage | 'auto',
): string {
    const tip = DUAL_LAYER_TIPS[topic];
    if (!tip) {
        return '';
    }
    const eff = resolveGlossaryEffectiveLanguage(langOverride, true);
    const isZh = eff === 'zh';
    const title = isZh ? tip.titleZh : tip.titleEn;
    const plain = isZh ? tip.plainSummaryZh : tip.plainSummaryEn;
    const care = isZh ? tip.whenToCareZh : tip.whenToCareEn;
    const tech = isZh ? tip.techProvenanceZh : tip.techProvenanceEn;
    const techHeading = isZh ? '计算口径与数据来源' : 'Methodology & Provenance';
    return `<div class="acm-rich-tip-inner" data-tip-topic="${escapeHtml(topic)}">
        <div class="acm-rich-tip-title">${escapeHtml(title)}</div>
        <p class="acm-rich-tip-plain">${escapeHtml(plain)}</p>
        <p class="acm-rich-tip-care">${escapeHtml(care)}</p>
        <div class="acm-rich-tip-tech" data-tooltip-layer="technical">
            <span class="acm-rich-tip-tech-kicker">${escapeHtml(techHeading)}</span>
            <span class="acm-rich-tip-tech-body">${escapeHtml(tech)}</span>
        </div>
    </div>`;
}

// ─── Data-Bound 1-Click Takeaway Banner Copy Helper (6 Data Tabs) ─────────────

export interface TakeawayBannerViewModel {
    readonly tone: 'normal' | 'warn' | 'danger';
    readonly summaryHtml: string;
    readonly ctaLabel: string;
    readonly ctaActionAttr: string;
    readonly ctaTargetId?: string;
    readonly disabled?: boolean;
}

export function renderTakeawayBannerHtml(vm: TakeawayBannerViewModel): string {
    const toneCls = vm.tone === 'danger' ? ' is-danger' : vm.tone === 'warn' ? ' is-warn' : '';
    const idAttr = vm.ctaTargetId ? ` id="${escapeHtml(vm.ctaTargetId)}"` : '';
    const disabledAttr = vm.disabled ? ' disabled' : '';
    return `<div class="conclusion-bar${toneCls}" role="region">
        <div class="conclusion-bar-main">
            <span class="conclusion-dot" aria-hidden="true"></span>
            <span class="conclusion-summary">${vm.summaryHtml}</span>
        </div>
        <button type="button" class="conclusion-cta"${idAttr} ${vm.ctaActionAttr}${disabledAttr}>${escapeHtml(vm.ctaLabel)}</button>
    </div>`;
}

// ─── Scoped PlainCopyLint Gate (`ARCHITECTURE_DEV_SPEC.md` §6.5.A & `CC-52`) ──

export interface PlainCopyLintRule {
    readonly id: string;
    readonly pattern: RegExp;
    readonly scope: 'text' | 'rawHtml';
}

export const PLAIN_COPY_LINT_RULES: readonly PlainCopyLintRule[] = [
    { id: '字/秒', pattern: /字\/秒/, scope: 'text' },
    { id: 'Fritsch-Carlson', pattern: /Fritsch-Carlson/i, scope: 'text' },
    { id: 'Monotone-X', pattern: /Monotone-X/i, scope: 'text' },
    { id: '非加性', pattern: /非加性/, scope: 'text' },
    { id: '加性堆叠', pattern: /加性堆叠/, scope: 'text' },
    { id: 'OLS', pattern: /\bOLS\b/, scope: 'text' },
    { id: 'quotaCurve', pattern: /\bquotaCurve\b/i, scope: 'text' },
    { id: 'Implicit LRU', pattern: /Implicit\s+LRU/i, scope: 'text' },
    { id: '经验缓存', pattern: /经验缓存/, scope: 'text' },
    { id: 'Mission Control', pattern: /Mission\s+Control/i, scope: 'text' },
    { id: 'Payload Anatomy', pattern: /Payload\s+Anatomy/i, scope: 'text' },
    { id: 'Quartile Shading', pattern: /Quartile\s+Shading/i, scope: 'text' },
    { id: 'Roll-up', pattern: /Roll-up/i, scope: 'text' },
    { id: 'Treemap', pattern: /\bTreemap\b/i, scope: 'text' },
    { id: 'Waffle', pattern: /\bWaffle\b/i, scope: 'text' },
    { id: '华夫', pattern: /华夫/, scope: 'text' },
    { id: 'TTFT', pattern: /\bTTFT\b/, scope: 'text' },
    { id: 'Decode', pattern: /\bDecode\b/i, scope: 'text' },
    { id: 'Swarm', pattern: /\bSwarm\b/i, scope: 'text' },
    { id: 'Coordinator', pattern: /\bCoordinator\b/i, scope: 'text' },
    { id: 'Bento', pattern: /\bBento\b/i, scope: 'text' },
    { id: 'ctxtext', pattern: /\bctxtext\b/i, scope: 'text' },
    { id: 'Phase-0', pattern: /Phase-0/i, scope: 'text' },
    { id: 'ELOCKTIMEOUT', pattern: /\bELOCKTIMEOUT\b/i, scope: 'text' },
    { id: 'Opt-In DOM-Only', pattern: /Opt-In\s+DOM-Only/i, scope: 'text' },
    { id: 'Zero-CDP', pattern: /Zero-CDP/i, scope: 'text' },
    { id: '(CDP)', pattern: /\(CDP\)/, scope: 'text' },
    { id: 'App ZIP', pattern: /App\s+ZIP/i, scope: 'text' },
    { id: '并发锁超时', pattern: /并发锁超时/, scope: 'text' },
    { id: 'Okabe-Ito', pattern: /Okabe-Ito/i, scope: 'text' },
    { id: 'step_index', pattern: /\bstep_index\b/i, scope: 'text' },
    { id: 'recon-magpie', pattern: /recon-magpie/i, scope: 'text' },
    { id: '<th>Tokens</th>', pattern: /<th\b[^>]*>\s*Tokens\s*<\/th>/i, scope: 'rawHtml' },
    {
        id: '1.overview..7.settings',
        pattern: /\b[1-7]\s*\.\s*(?:overview|requests|sessions|context|usage|quotas|settings|概览|请求|会话|上下文|空间|用量|配额|设置)/i,
        scope: 'text',
    },
] as const;

export interface PlainCopyLintViolation {
    readonly ruleId: string;
    readonly match: string;
}

export interface PlainCopyLintOptions {
    /** Exempt `<code>...</code>` blocks containing file paths / commands (default `true`). */
    readonly exemptCodeBlocks?: boolean;
}

function stripTechnicalTooltipSubtrees(html: string): string {
    // Iteratively remove elements marked with data-tooltip-layer="technical"
    let out = html;
    const openRe = /<([a-zA-Z0-9-]+)\b[^>]*\bdata-tooltip-layer\s*=\s*["']technical["'][^>]*>/i;
    let guard = 0;
    while (guard < 200) {
        guard += 1;
        const m = openRe.exec(out);
        if (!m) {
            break;
        }
        const tag = m[1].toLowerCase();
        const startIdx = m.index;
        let cursor = startIdx + m[0].length;
        let depth = 1;
        const tokenRe = new RegExp(`<(\\/?)${tag}\\b[^>]*>`, 'gi');
        tokenRe.lastIndex = cursor;
        let endIdx = out.length;
        while (depth > 0) {
            const tm = tokenRe.exec(out);
            if (!tm) {
                endIdx = out.length;
                break;
            }
            const fullTag = tm[0];
            const isClosing = tm[1] === '/';
            const isSelfClosing = /\/>$/.test(fullTag);
            if (isClosing) {
                depth -= 1;
                if (depth === 0) {
                    endIdx = tm.index + fullTag.length;
                    break;
                }
            } else if (!isSelfClosing) {
                depth += 1;
            }
        }
        out = out.slice(0, startIdx) + ' ' + out.slice(endIdx);
    }
    return out;
}

function decodeBasicHtmlEntities(s: string): string {
    return s
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

/**
 * Scans rendered `plain`-register HTML or text (including `aria-label`, `title`, and
 * `placeholder` attributes) while explicitly exempting `[data-tooltip-layer="technical"]`
 * footers and filesystem `<code>` path blocks (`ARCHITECTURE_DEV_SPEC.md` §6.5.A).
 */
export function lintPlainCopy(
    htmlOrText: string,
    options?: PlainCopyLintOptions,
): readonly PlainCopyLintViolation[] {
    if (!htmlOrText) {
        return [];
    }
    const violations: PlainCopyLintViolation[] = [];
    let cleaned = stripTechnicalTooltipSubtrees(htmlOrText);
    cleaned = cleaned
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
    if (options?.exemptCodeBlocks !== false) {
        cleaned = cleaned.replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, ' ');
    }

    for (const rule of PLAIN_COPY_LINT_RULES) {
        if (rule.scope === 'rawHtml') {
            const m = rule.pattern.exec(cleaned);
            if (m) {
                violations.push({ ruleId: rule.id, match: m[0] });
            }
        }
    }

    const attrValues: string[] = [];
    const attrRe = /\b(?:aria-label|title|placeholder)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(cleaned)) !== null) {
        const val = am[1] ?? am[2] ?? '';
        if (val) {
            attrValues.push(decodeBasicHtmlEntities(val));
        }
    }

    const visibleText = decodeBasicHtmlEntities(cleaned.replace(/<[^>]+>/g, ' '));
    const combinedText = `${visibleText}\n${attrValues.join('\n')}`;

    for (const rule of PLAIN_COPY_LINT_RULES) {
        if (rule.scope === 'text') {
            const m = rule.pattern.exec(combinedText);
            if (m) {
                violations.push({ ruleId: rule.id, match: m[0] });
            }
        }
    }
    return violations;
}

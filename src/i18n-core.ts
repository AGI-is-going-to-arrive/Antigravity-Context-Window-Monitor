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
quota.safeBeforeReset\tSafe Before Reset\t重置前充裕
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
speed.waiting\tWaiting for first token\t等待首字延迟
speed.shortSample\tShort sample\t短样本
speed.missing\tSpeed unavailable\t暂无速度数据
speed.phaseBar\tCall Latency Breakdown\t模型调用阶段耗时
modelCalls.filterAnomaly\tAnomalies Only\t仅看异常调用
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
panel.frozenHint\tPanel frozen — live polling paused\t已冻结面板，暂停实时刷新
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
swarm.directCost\tMember Direct Cost\t单成员直接费用
swarm.groupCost\tRecorded group cost\t已记录的整组费用
swarm.noCalls\tNo calls recorded\t暂无调用记录
swarm.noPrice\tNo reference price\t暂无参考价
swarm.costCoverage\tMembers with recorded calls\t有调用记录的成员
swarm.unpricedCalls\tUnpriced Calls\t未定价调用数
swarm.assignedModel\tAssigned Model\t分配模型
swarm.measuredModel\tMeasured Model\t实测调用模型
swarm.partialCoverage\tPartial coverage (round-robin refresh)\t部分成员已刷新（公平轮转调度中）
swarm.lastObserved\tLast Observed\t最近观测时间
handoff.previewTitle\tHandoff v2 Preview\t交接提示词 v2 预览
handoff.readOnlyNotice\tRead-only preview — review before copying; never auto-injected\t只读预览：请核对后手动复制，绝不自动注入
compaction.recoveryTitle\tCompaction Recovery Brief\t压缩恢复摘要
compaction.recoverySubtitle\tRead-only summary for the latest compaction event\t最近一次上下文压缩事件的只读恢复摘要
compaction.dismissBrief\tDismiss Brief\t收起恢复摘要
settings.group.general\tGeneral & Language\t常规与语言
settings.group.telemetry\tTelemetry & Metrics\t遥测与指标口径
settings.group.overlays\tOverlays & CDP\t悬浮层与 CDP
settings.group.costHistory\tCost, Currency & History\t费用、币种与历史
settings.group.backupDiag\tBackup, Diagnostics & Updates\t备份、诊断与更新
settings.languagePreference\tLanguage Preference\t显示语言偏好
settings.languageAuto\tAuto (Follow System)\t自动（跟随系统）
settings.languageEn\tEnglish\tEnglish（仅英文）
settings.languageZh\tChinese (Simplified)\t中文
settings.languageBoth\tBilingual (EN + ZH)\t中英双语
settings.narrowCompactNote\tBilingual mode automatically compacts to your primary language in narrow panes (<=480px) without changing this setting.\t双语模式在窄栏视图（<=480px）中会自动紧凑为单语，仅作用于当前视图，不会修改此偏好设置。
settings.exportJsonBackup\tExport Settings JSON\t导出设置 JSON 备份
settings.importJsonBackup\tImport Settings JSON\t导入设置 JSON 备份
settings.exportRedactedDiag\tExport Redacted Diagnostics\t导出脱敏诊断包
settings.backupExclusions\tCredentials, release metadata, local paths, permissions, and live session IDs are excluded automatically.\t已自动排除凭据、发布元数据、本机路径、权限授予与在线会话 ID。
settings.hudApp\tApp Native Compact HUD\tApp 原生精简 HUD
settings.hudIde\tIDE Native Compact HUD\tIDE 原生精简 HUD
settings.hudAutoHideOverview\tAuto-hide HUD on Overview tab\t在概览页自动隐藏 HUD
settings.privacyMask\tPrivacy Mask (Hide Account & Paths)\t隐私遮罩（隐藏账号与路径）
a11y.statusRegionLabel\tMonitor status announcements\t监控状态无障碍播报
a11y.tabChanged\tSwitched view\t已切换视图
a11y.panelFrozen\tPanel frozen\t已冻结面板
a11y.panelResumed\tPanel live updates resumed\t已解除冻结面板，恢复实时刷新
a11y.lockAnchored\tLocked to root conversation\t已锁定主会话
a11y.lockReleased\tConversation lock released\t已解除主会话锁定
a11y.workerInspected\tInspecting swarm member; root lock preserved\t正在查看子成员，主会话锁定保持不变
a11y.returnedToMain\tReturned to main conversation\t已返回主会话
a11y.settingsSaved\tSettings saved\t设置已保存
a11y.settingsSaveFailed\tFailed to save settings\t设置保存失败
a11y.popoverDismissHint\tPress Escape to close details\t按 Esc 关闭详情浮层
a11y.privacyMasked\tPrivacy mask enabled; account details hidden\t已开启隐私遮罩，账号与路径已隐藏
a11y.privacyRevealed\tPrivacy mask disabled\t已关闭隐私遮罩
quota.estApiEqvCap\tEst. API-Eqv Cap\t估算 API 等效配额
quota.estRemainingValue\tEst. Remaining Value\t估算剩余等效配额
quota.estUsedValue\tEst. Used Value\t估算已用等效配额
quota.capDisclaimer\tAPI-equivalent estimate from local token rates — not an official Google dollar cap or actual bill.\t基于本地 Token 单价推算的 API 等效配额参考，并非 Google 官方美元上限或实际账单。
quota.provenance.live\tCurrent Cycle\t当前周期实测
quota.provenance.preliminary\tPreliminary (<5% used)\t初步估算（已用 <5%）
quota.provenance.historical\tHistorical Ref\t历史参考
quota.provenance.pinned\tPinned Baseline\t已固定基线
quota.provenance.calibrating\tCalibrating\t待采样
quota.cycleHistoryTitle\tCycle Quota History\t配额周期历史记录
quota.partialUnpricedNote\tIncludes unpriced model calls; excluded from baseline median.\t含未定价模型调用，已排除出基线中位数统计。
quota.overageFrozenNote\tFrozen at 0% remaining so AI Credit overages do not inflate cap.\t剩余 0% 时已冻结累计，避免超量 AI 积分拉高估算配额上限。
quota.baseline.shrunk\tLower vs Baseline\t低于基线（疑似缩水）
quota.baseline.expanded\tHigher vs Baseline\t高于基线（配额提升）
quota.baseline.stable\tOn Baseline\t与基线一致
quota.baseline.mixShift\tWorkload Mix Shift\t调用结构变化
quota.baseline.mixCacheNote\tPrompt cache hit rate shifted >=20% vs baseline; API-equivalent value per quota point varies with cache reuse.\t提示词缓存命中率较基线变化 >=20%，单位配额对应的 API 等效费用随缓存复用率波动。
quota.baseline.mixModelNote\tDominant model changed vs baseline; internal pool weights can differ from public API list rates.\t主力模型调用较基线发生变化，池内不同模型的配额折算权重可能与公开 API 标价不同。
quota.baseline.rollingMedian\tRolling Median\t滚动中位数基线
quota.action.pinBaseline\tPin Baseline\t固定为基线
quota.action.unpinBaseline\tUnpin Baseline\t取消固定基线
quota.agyUsage.calibrate\tCalibrate via agy usage\t通过 agy usage 校准配额
quota.agyUsage.calibrating\tRunning agy usage…\t正在运行 agy usage…
quota.agyUsage.calibrated\tSynced fresh server quota via agy usage\t已通过 agy usage 同步最新服务端配额
quota.agyUsage.notFound\tagy CLI not found on this machine\t本机未检测到 agy CLI
quota.agyUsage.cooldown\tPlease wait before running agy usage again\t请稍候再重新运行 agy usage
quota.agyUsage.unverifiedAccount\tCLI account unverified — isolated from multi-account history\tCLI 账号未核验，已与多账号历史隔离
settings.showQuotaValue\tShow Estimated Quota Value (~$)\t显示估算等效配额价值（~$）
settings.showQuotaValueHint\tDisplay API-equivalent remaining/cap values on status bar, HUD, and quota bars once calibrated.\t校准完成后在状态栏、HUD 与配额条上显示 API 等效剩余/总配额参考值。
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
    'overview.title': {
        zhPlain: '当前对话实时状态',
        zhTechnical: '实时总控台 (Mission Control)',
        enPlain: 'Live Conversation Status',
        enTechnical: 'Live Mission Control',
    },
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
        zhPlain: '自动精简线 {cap}',
        zhTechnical: '压缩阈值 {cap} (Compaction)',
        enPlain: 'Auto-Compact {cap}',
        enTechnical: 'Compaction Cap {cap}',
    },
    'ctx.basis.native': {
        zhPlain: '最大容量 {cap}',
        zhTechnical: '原生窗口 {cap} (Native)',
        enPlain: 'Max Capacity {cap}',
        enTechnical: 'Native Window {cap}',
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
        zhTechnical: 'Squarified Treemap (share^0.35)',
        enPlain: 'Area Map',
        enTechnical: 'Squarified Treemap (share^0.35)',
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
        zhPlain: '估算 (真值总和对齐)',
        zhTechnical: '~估算 (字节权重锚定总和)',
        enPlain: 'Estimated (Reconciled to Exact Total)',
        enTechnical: '~Est. (Byte-Weighted Reconciled)',
    },
    'ctx.headroom': {
        zhPlain: '预计还可对话 ~{n} 轮',
        zhTechnical: '预测余量 ~{n} turns',
        enPlain: '~{n} turns remaining',
        enTechnical: '~{n} turns headroom',
        isProse: true,
    },
    'ctx.health.facets': {
        zhPlain: '缓存复用 · 起步轻重 · 增长节奏 · 运行稳定',
        zhTechnical: 'Cache · Lean Start · Pace · Reliability',
        enPlain: 'Cache Reuse · Light Start · Growth Pace · Stability',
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
        zhPlain: '生成速度 {v} 词元/秒 · 首字响应 {ttft}',
        zhTechnical: '解码速率 {v} tok/s · TTFT {ttft}',
        enPlain: 'Output Speed {v} tok/s · First Token {ttft}',
        enTechnical: 'Decode {v} tok/s · TTFT {ttft}',
        isProse: true,
    },
    'cache.gemini': {
        zhPlain: '上次输入复用 {p}% · 自动记忆 · 停顿 {age} 仍有效',
        zhTechnical: '实证隐式 LRU 复用 {p}% · 停顿 {age}',
        enPlain: 'Last input reused {p}% · Auto-cached · active ({age})',
        enTechnical: 'Implicit LRU reuse {p}% · {age} idle',
        isProse: true,
    },
    'cache.claude5m': {
        zhPlain: '上次输入复用 {p}% · 临时记忆（约 5 分钟窗口）',
        zhTechnical: '临时缓存 {p}% (Ephemeral ~5m 预估)',
        enPlain: 'Last input reused {p}% · Short-term (~5m est.)',
        enTechnical: 'Ephemeral ~5m reuse {p}%',
        isProse: true,
    },
    'cache.claude1h': {
        zhPlain: '上次输入复用 {p}% · 长时记忆（1 小时窗口）',
        zhTechnical: '1h 显式缓存 {p}% (Ephemeral 1h)',
        enPlain: 'Last input reused {p}% · 1h cache window',
        enTechnical: 'Ephemeral 1h reuse {p}%',
        isProse: true,
    },
    'cache.unreported': {
        zhPlain: '该模型未提供缓存复用统计',
        zhTechnical: '未上报缓存遥测（聚合分母已剔除）',
        enPlain: 'Cache reuse not reported by model',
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
        zhPlain: '用量 · 花费 · 请求数 · 速度 · 首字响应 · 空间增量 · 缓存复用%',
        zhTechnical: 'Tokens · Cost · Count · Decode · TTFT · Context Δ · Cache %',
        enPlain: 'Volume · Cost · Requests · Speed · First Token · Space Δ · Cache %',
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
        zhPlain: '含回退记录 · 已自动精简',
        zhTechnical: 'Rewind 分支回退 · Checkpoint 压缩',
        enPlain: 'Rewound · Auto-Compacted',
        enTechnical: 'Branch Rewind · Checkpoint Compaction',
    },
    'sess.toolCats.9': {
        zhPlain: '读文件 · 跑命令 · 改代码 · 搜内容 · 写文件 · 找路径 · 子任务 · 扩展工具 · 其他',
        zhTechnical: 'Read · Bash/Cmd · Edit · Grep · Write · Glob · Subagent · MCP · Other',
        enPlain: 'Read File · Run Cmd · Edit Code · Search · Write File · Find Path · Subtasks · MCP Tools · Other',
        enTechnical: 'Read · Exec · Edit · Grep · Write · Glob · Subagent · MCP · Other',
    },
    'usage.heatmap': {
        zhPlain: '过去一年活跃度（53 周）',
        zhTechnical: '53 周四分位用量热力图 (Quartile)',
        enPlain: 'Past Year Activity (53 Weeks)',
        enTechnical: '53-Week Quartile Heatmap',
    },
    'usage.costToggle': {
        zhPlain: '实际参考花费（含缓存优惠） ↔ 无缓存列表原价（省 {p}%）',
        zhTechnical: '含缓存 API 等效费用 ↔ 无缓存基准原价',
        enPlain: 'Est. Cost (w/ Cache) ↔ Uncached List ({p}% saved)',
        enTechnical: 'With-Cache API Equiv. ↔ Uncached Base',
    },
    'quota.direction': {
        zhPlain: '剩余优先 ↔ 已用占比',
        zhTechnical: 'Left 剩余优先 ↔ Used 已用占比',
        enPlain: 'Remaining First ↔ Used %',
        enTechnical: 'Left ↔ Used',
    },
    'quota.pace.under': {
        zhPlain: '消耗比时间进度慢 {p}%（配额充裕）',
        zhTechnical: 'Pace -{p}%（低于均匀线）',
        enPlain: '{p}% under even pace (comfortable)',
        enTechnical: 'Pace -{p}%',
        isProse: true,
    },
    'quota.pace.on': {
        zhPlain: '消耗与时间进度一致',
        zhTechnical: 'Pace 0%（贴合均匀线）',
        enPlain: 'Right on even pace',
        enTechnical: 'Pace 0%',
        isProse: true,
    },
    'quota.pace.over': {
        zhPlain: '消耗比时间进度快 {p}%（注意节奏）',
        zhTechnical: 'Pace +{p}%（高于均匀线）',
        enPlain: '{p}% ahead of even pace (watch burn)',
        enTechnical: 'Pace +{p}%',
        isProse: true,
    },
    'quota.eta.safe': {
        zhPlain: '按当前静默节奏可撑至重置',
        zhTechnical: 'Active/EWMA OLS：预计撑过重置',
        enPlain: 'On current quiet pace, lasts until reset',
        enTechnical: 'Active/EWMA OLS: lasts past reset',
        isProse: true,
    },
    'quota.eta.deplete': {
        zhPlain: '按当前消耗节奏预计 {time} 用完',
        zhTechnical: 'Active/EWMA OLS：预计 {time} 耗尽',
        enPlain: 'At current burn pace, runs out {time}',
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
        zhPlain: '亮色 · 暗色 · 宣纸 · 松烟',
        zhTechnical: 'Light · Dark · Paper · Ink',
        enPlain: 'Light · Dark · Paper · Ink',
        enTechnical: 'Light · Dark · Paper · Ink',
    },
    'settings.a11y': {
        zhPlain: '色觉友好纹理',
        zhTechnical: '色觉友好纹理 (Okabe-Ito + SVG Pattern)',
        enPlain: 'Colorblind-Safe Patterns',
        enTechnical: 'A11y Patterns (Okabe-Ito + SVG)',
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
        zhPlain: '本地数据占用与清理',
        zhTechnical: 'Phase-0 存储分片健康与死桶清理',
        enPlain: 'Local Storage & Cleanup',
        enTechnical: 'Phase-0 Sharded Storage & GC',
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
    titleZh: '共享配额池与模型扣额倍率',
    titleEn: 'Shared Pool & Model Deduction Weights',
    plainSummaryZh:
        'Gemini 4 各模型共享同一配额池（实测校准 7 天池约为 5 小时池的 4.000 倍）：Neon 与 Hydrogen 按 1 倍接口参考价扣额，Carbon 每花 1 美元接口价约扣减 3 倍池配额（每词元约为 Neon 的 4 倍）；0% 缓存未命中时，提示词输入词元消耗为 95% 缓存折扣读入的 20 倍（不含输出词元）。',
    plainSummaryEn:
        'Gemini 4 models share one pool (calibrated 7d ≈ 4.000x 5h): Neon & Hydrogen deduct at 1x API list price, whereas Carbon deducts ~3x per API dollar (~4x Neon per token). Cold cache misses cost 20x on prompt input tokens vs 95%-discounted warm reads (excluding output tokens).',
    whenToCareZh:
        '什么时候关注：大量使用 Carbon 时，按 1 倍接口价折算的表观配额上限会从 ~$600/$2,400 变为 ~$200/$800（Ultra 20x），属模型权重差异而非账号降额。',
    whenToCareEn:
        'When to care: Heavy Carbon usage lowers 1x API-dollar apparent caps (~$600/$2,400 Neon -> ~$200/$800 Carbon on Ultra 20x) due to model weight, not an account quota cut.',
    techProvenanceZh:
        '池基准容量 C_pool = Σ(w_m·Δcost_m)/ΣΔq (w_Neon=w_Hydrogen=1, w_Carbon=3, w_Argon=3 先验；Orchestrator 继承对应底座权重 w=3/w=1，未定价路由标为部分/不可用；Opus 5.5 $4/$0.20/$20、Sonnet 5.5 $2/$0.10/$10) · 声明：模型权重与 4.000× 池比属客户端实测经验模型，非官方承诺',
    techProvenanceEn:
        'Pool baseline C_pool = sum(w_m * dCost_m) / sum(dQ) (w_Neon=w_Hydrogen=1, w_Carbon=3, w_Argon=3 prior; Orchestrator inherits mapped base weight w=3/w=1, unpriced routes mark partial/unavailable; Opus 5.5 $4/$0.20/$20, Sonnet 5.5 $2/$0.10/$10) · Disclaimer: weights and 4.000x ratio are empirical client estimates, not official guarantees',
};

export const DUAL_LAYER_TIPS: Readonly<Record<DualLayerTipTopic, DualLayerTipCopy>> = {
    cache: {
        titleZh: '上文复用节省（对话缓存）',
        titleEn: 'Prompt Cache Reuse',
        plainSummaryZh:
            '系统会自动记住前面聊过的内容，下次提问只需计费新增部分，速度更快且费用低约 85%–95%。Gemini 4 停顿 8 分钟甚至 1 小时后通常仍能高比例复用，不会在 5 分钟时误报过期。',
        plainSummaryEn:
            'Prior conversation history is reused automatically, cutting latency and cost by ~85%–95%. Gemini 4 retains automatic cache well past 5m with zero false cliff alarms.',
        whenToCareZh:
            '什么时候关注：连续出现 0% 复用且首字等待变慢时，说明提示词前缀发生了变动。',
        whenToCareEn:
            'When to care: Repeated 0% misses paired with slow first-token wait mean the prompt prefix changed.',
        techProvenanceZh:
            '供应商感知实证缓存 · 复用率 = cacheRead / sum(eligible.totalPrompt)（剔除未上报与 0 词元中断调用）· 本机 18,148 组样本（Gemini 17,317 + Claude 177 + 其他 654）',
        techProvenanceEn:
            'Provider-Aware Empirical Cache · cacheRead / sum(eligible.totalPrompt) (excluding unreported/0-tok aborts) · n=18,148 pairs (17,317 Gemini + 177 Claude + 654 other)',
    },
    speed: {
        titleZh: '生成速度与首字响应',
        titleEn: 'Output Speed & First Token',
        plainSummaryZh:
            '生成速度指模型开始输出后的流畅度（每秒输出多少词元）；首字响应指发出消息后看到第一个词元等了多久。',
        plainSummaryEn:
            'Output speed measures streaming flow once text begins (tokens per second); first-token wait measures initial delay after sending.',
        whenToCareZh:
            '什么时候关注：首字响应超过 4 秒通常与缓存未命中、长上文预热或上游排队有关。',
        whenToCareEn:
            'When to care: >4s first-token wait usually indicates a cold cache, large prompt prefill, or upstream queue.',
        techProvenanceZh:
            '解码速率 = outputTotal / (totalStreamingMs / 1000)（需 >=300ms 且 >=20 词元保护）· 首字延迟 = GM ttftSeconds',
        techProvenanceEn:
            'Decode Speed = outputTotal / (totalStreamingMs / 1000) (>=300ms & >=20 tok guard) · First-token = GM ttftSeconds',
    },
    cap: {
        titleZh: '自动精简线与最大容量（含 200K 长上文参考线）',
        titleEn: 'Auto-Compact Line vs Max Capacity (200K Ref)',
        plainSummaryZh:
            '对话接近 512K 时，Antigravity 会自动总结早期消息腾出空间（自动精简）；模型底层最大窗口为 1M，默认按 512K 观察能更准确预估剩余可聊轮数，同时标出 200K 长上下文参考线（Gemini 4 全程 1M 统一平价，无 >200K 阶梯涨价）。',
        plainSummaryEn:
            'Near 512K, Antigravity automatically summarizes older turns. Defaulting to 512K gives realistic turns-remaining estimates while marking the 200K long-context reference (Gemini 4 is flat-priced across 1M with no >200K surcharge).',
        whenToCareZh:
            '什么时候关注：达到 65% 变暖黄提醒，达到 85% 变朱红警示，建议裁剪大输出或手动精简。',
        whenToCareEn:
            'When to care: Warm amber at >=65%, terracotta alert at >=85%.',
        techProvenanceZh:
            '双基准投影 ProjectedSessionObservation · compactionLimit (512K) vs nativeLimit (1M) · Gemini 4 全 1M 窗口平价无阶梯加价，刻度仅作 200K 长上下文参考线',
        techProvenanceEn:
            'ProjectedSessionObservation · compactionLimit (512K) vs nativeLimit (1M) · Gemini 4 is flat across 1M (zero >200K tier surcharge); 200K tick is a long-context reference only',
    },
    pace: {
        titleZh: '消耗节奏与耗尽预测',
        titleEn: 'Burn Pace & Run-Out Forecast',
        plainSummaryZh:
            '把已经用掉的配额比例与当前周期走过的时间比例对比。带双色描边的竖线是「均匀时间刻度」：留在安全侧说明配额充裕，超出较多则可能提前用完。',
        plainSummaryEn:
            'Compares quota consumed against elapsed cycle time. The 2-tone vertical tick marks an even schedule; staying on the safe side means quota lasts until reset.',
        whenToCareZh:
            '什么时候关注：消耗比时间进度快超过 15% 且提示预计提前用完时，可分流部分子任务到轻量模型。',
        whenToCareEn:
            'When to care: Shift routine subtasks to lighter models when burn runs >15% ahead and forecasts early depletion.',
        techProvenanceZh:
            '进度条颜色严格按已用占比 (<65% 石墨色 / 65–84% 暖黄 / >=85% 朱红) · Pace = 已用% - 时间% (±5% 静默死区) · 账号隔离活跃段/EWMA 回归预测 (tZero > nowMs)',
        techProvenanceEn:
            'Bar tone strictly by usedPct (<65% Graphite / 65–84% Warn / >=85% Danger) · Pace = used% - elapsed% (±5% deadband) · Account-isolated Active-Segment/EWMA OLS (tZero > nowMs)',
    },
    treemap: {
        titleZh: '面积图与 400 格方格图',
        titleEn: 'Area Map & 400-Cell Block Grid',
        plainSummaryZh:
            '将当前对话占用的空间拆为 7 类内容加剩余可用空间。面积图适度放大微小分类以便点击查看，方格图严格按 400 个等比例小格展示真实占比。',
        plainSummaryEn:
            'Splits context into 7 content partitions plus free space. Area Map gently boosts tiny slices for easy clicking; Block Grid shows exact 1/400 proportional cells.',
        whenToCareZh:
            '什么时候关注：当「工具返回结果」超过总占用一半时，优先减少整文件大段读取或长日志输出。',
        whenToCareEn:
            'When to care: Trim large file reads or verbose logs once Tool Outputs exceed 50% of used space.',
        techProvenanceZh:
            '2 层 Squarified Treemap (min(1, share)^0.35 感知缓动，>=100% 溢出时 Free=0) ↔ Hamilton 最大余数严格 400 格 Waffle 分配器 · 混合分区标注“估算 (真值总和对齐)”',
        techProvenanceEn:
            '2-level Squarified Treemap (min(1, share)^0.35 easing, Free=0 on >=100% overflow) ↔ Hamilton exact-400 Waffle allocator · Hybrid slices badged Reconciled Estimate',
    },
    rollup: {
        titleZh: '含并行助手合计与单窗口占比',
        titleEn: 'Parallel Team Totals vs Single-Window Fill',
        plainSummaryZh:
            '主对话派出多个并行助手协同工作时，开启「含并行助手合计」会汇总主对话与全部助手（含已结束助手）的累计计费用量与花费；但「空间占比」始终只看各窗口自身容量。',
        plainSummaryEn:
            'Sums cumulative billed tokens and cost across the main chat and all parallel helpers (including completed/killed helpers), while keeping window fill % strictly per-window.',
        whenToCareZh:
            '什么时候关注：评估一次多助手协作任务的真实总费用时开启合计。',
        whenToCareEn:
            'When to care: Enable team totals to audit true end-to-end multi-agent spend without distorting single-window occupancy.',
        techProvenanceZh:
            '三级只读 WAL 感知 SQLite (conversation_summaries.parent_conversation_id) + topology-edges.json 历史账本 · 已终止助手保留历史计费且分叉前祖先零重复计费',
        techProvenanceEn:
            '3-tier WAL-aware read-only SQLite (conversation_summaries.parent_conversation_id) + topology-edges.json · Preserves killed-worker spend with zero fork double-billing',
    },
    health: {
        titleZh: '对话空间 4 项健康体检',
        titleEn: '4-Facet Session Health Check',
        plainSummaryZh:
            '综合评估当前对话的缓存复用效率、起步固定负担轻重、每轮空间增长节奏以及调用成功率，给出 0–100 的直观评分。',
        plainSummaryEn:
            'Evaluates cache reuse efficiency, initial baseline lightness, per-turn growth pace, and reply stability on a calm 0–100 scale.',
        whenToCareZh:
            '什么时候关注：低于 75 分通常意味着单轮塞入了超大工具结果或频繁出现重试。',
        whenToCareEn:
            'When to care: Scores under 75 usually point to oversized tool outputs or repeated retries.',
        techProvenanceZh:
            '加权评分 = 0.30×缓存复用 + 0.20×起步轻重 + 0.25×增长节奏 + 0.25×运行稳定（0 会话空状态返回“暂无数据”，绝不伪造 100 分）',
        techProvenanceEn:
            'Weighted score = 0.30*Cache + 0.20*LeanStart + 0.25*Pace + 0.25*Reliability (returns no_data when 0 sessions exist, never fake 100/100)',
    },
    simulator: {
        titleZh: '省空间建议模拟',
        titleEn: 'Space-Saving Simulator',
        plainSummaryZh:
            '根据当前模型的真实窗口大小与缓存折扣率，对比在不同位置执行历史精简及裁剪超长工具输出时的预计花费与等待时间，找到最划算的整理时机。',
        plainSummaryEn:
            'Uses the active model window cap and cache tariff to compare compaction thresholds and tool-output pruning levels, highlighting the most economical balance.',
        whenToCareZh:
            '什么时候关注：长对话超过推荐整理线后，每轮携带的旧日志会让后续消耗明显上升。',
        whenToCareEn:
            'When to care: Past the recommended threshold, carrying stale tool logs compounds downstream token spend.',
        techProvenanceZh:
            '按 compactionLimit 动态缩放阈值区间 (0.45..0.92 × compactionLimit：512K 模型 230K–471K；200K Claude 模型 90K–184K) + 工具输出裁剪档位 + 模型专属缓存费率',
        techProvenanceEn:
            'compactionLimit-scaled thresholds (0.45..0.92 * compactionLimit: 230K–471K on 512K Gemini; 90K–184K on 200K Claude) + tool-pruning knob + model-specific cache tariff',
    },
    waterfall: {
        titleZh: '单次请求 5 步耗时拆分',
        titleEn: '5-Stage Request Timing Breakdown',
        plainSummaryZh:
            '把一次模型回复拆成「提问前停顿与缓存复用 → 等待首字响应 → 内部思考推演(~估) → 持续输出正文(~估) → 本地工具执行间隔」5 个不重叠阶段。',
        plainSummaryEn:
            'Splits each reply into 5 non-overlapping stages: Pre-call Pause & Cache -> First-Token Wait -> Thinking (~Est) -> Streaming (~Est) -> Local Tool Gap.',
        whenToCareZh:
            '什么时候关注：可快速区分“模型首字慢”、“思考长”还是“本地命令执行慢”。',
        whenToCareEn:
            'When to care: Pinpoints whether slowness came from cold-cache prefill, deep thinking, or slow local shell/file tools.',
        techProvenanceZh:
            '能量守恒拆分：thinkingMsEst = round(streamMs × clamp(thinking/output,0,1))，decodeMsEst = max(0, streamMs - thinkingMsEst)；活跃耗时 = TTFT + streamMs（零双重累加，0ms 阶段宽度 0%）',
        techProvenanceEn:
            'Conserved split: thinkingMsEst = round(streamMs * clamp(thinking/output,0,1)), decodeMsEst = max(0, streamMs - thinkingMsEst); active = TTFT + streamMs (zero double-add, 0% width for 0ms)',
    },
    rootLock: {
        titleZh: '主对话焦点锁定',
        titleEn: 'Main Conversation Focus Lock',
        plainSummaryZh:
            '当后台有多个并行助手同时刷新时，开启「锁定主对话」可稳住当前面板不被后台助手抢走画面；需要看某个助手时可临时点开查看，一键即可返回主对话。',
        plainSummaryEn:
            'Keeps your dashboard anchored on the main chat while background helpers stream updates. Click any helper to inspect temporarily and return in one click.',
        whenToCareZh:
            '什么时候关注：运行多智能体并行任务时建议保持开启。',
        whenToCareEn:
            'When to care: Keep enabled during multi-agent runs so background activity never hijacks your view.',
        techProvenanceZh:
            'v1.18.4 零回归三字段状态机 SwarmFocusLockState { observedHostFocus, lockedRootId, inspectedMemberId } · 检视子代理绝不篡改宿主活跃焦点',
        techProvenanceEn:
            'Preserved v1.18.4 3-field state machine SwarmFocusLockState { observedHostFocus, lockedRootId, inspectedMemberId } · Inspecting workers never mutates host focus',
    },
    orchestrator: {
        titleZh: '主对话与后台调度分流',
        titleEn: 'Main Replies vs Background Routing Split',
        plainSummaryZh:
            '区分真正回答你问题的主模型调用与系统自动生成的标题、摘要或轻量路由调用，避免轻量后台请求拉低平均上下文或干扰耗时判断。',
        plainSummaryEn:
            'Separates primary assistant replies from lightweight background title, summary, or routing calls so averages stay accurate.',
        whenToCareZh:
            '什么时候关注：核对真实对话轮次与单轮平均开销时查看。',
        whenToCareEn:
            'When to care: Check when auditing true interactive turns vs background housekeeping calls.',
        techProvenanceZh:
            '保留 v1.18.4 Orchestrator Split 分流口径 · 0 词元中断与后台轻量路由调用不重置主分支缓存停顿计时器',
        techProvenanceEn:
            'Preserved v1.18.4 Orchestrator Split · 0-token aborts and background routing calls never reset main-branch cache idle timers',
    },
    focusTime: {
        titleZh: '连续活跃专注时长',
        titleEn: 'Continuous Active Focus Time',
        plainSummaryZh:
            '统计相邻两次操作间隔在 5 分钟以内的连续协作时段总和，自动跳过离开电脑或长时间挂机的空白间隔。',
        plainSummaryEn:
            'Sums active work intervals where consecutive actions occur within 5 minutes, excluding idle breaks and overnight pauses.',
        whenToCareZh:
            '什么时候关注：回顾每日或每周真实高密度 AI 协作投入时长。',
        whenToCareEn:
            'When to care: Useful for reviewing actual hands-on AI collaboration hours per day or week.',
        techProvenanceZh:
            '仅累加满足 0 <= gapMs < 300,000 的相邻事件间隔（防御系统时钟回拨负间隔与跨午夜夏令时跳变）',
        techProvenanceEn:
            'Accumulates strictly 0 <= gapMs < 300,000 intervals (guarded against negative clock-skew rollback and DST transitions)',
    },
    storage: {
        titleZh: '本地分片存储与版本兼容',
        titleEn: 'Local Sharded Storage & Version Safety',
        plainSummaryZh:
            '把历史统计拆分为按对话独立保存的轻量小文件，主状态文件始终保持在 1.5 MB 以下，且不保存任何聊天原文或密钥明文，同时与旧版窗口平稳共存。',
        plainSummaryEn:
            'Stores history in compact per-chat metadata shards, keeping the main state file well under 1.5 MB with zero raw prompt text and full backward compatibility.',
        whenToCareZh:
            '什么时候关注：多开 IDE 与桌面端窗口时，可显著降低磁盘写入与内存占用。',
        whenToCareEn:
            'When to care: Eliminates multi-window disk write storms and IDE state size warnings.',
        techProvenanceZh:
            'state-v1.json 保持 version: 1 (<=1,500,000 B，实测 ~420 KB) + telemetry-v2/conversations/<id>.g<gen>.json 无损代数分片 + manifest.json 两阶段原子提交',
        techProvenanceEn:
            'state-v1.json kept at version: 1 (<=1,500,000 B, ~420 KB typical) + lossless generation-addressed telemetry-v2/conversations/<id>.g<gen>.json shards + two-phase manifest commit',
    },
    quotaWeights: QUOTA_WEIGHTS_TIP,
    quotaValuationBasis: QUOTA_WEIGHTS_TIP,
    payload: {
        titleZh: '每次请求发送内容构成',
        titleEn: 'Per-Request Upstream Payload Mix',
        plainSummaryZh:
            '每次向模型提问时，系统会把历史对话、之前工具读取的结果、项目规则和技能目录一起打包发送。了解哪部分占比最大，能帮你精准瘦身。',
        plainSummaryEn:
            'Every request bundles prior chat turns, earlier tool outputs, rules, and skill summaries. Seeing each share helps pinpoint what to trim.',
        whenToCareZh:
            '什么时候关注：当工具返回结果占比长期超过 50% 时，可在空间页开启工具输出裁剪。',
        whenToCareEn:
            'When to care: Enable tool-output pruning in Context when tool outputs exceed 50% of upstream tokens.',
        techProvenanceZh:
            '基于当前筛选请求集的提示词词元加权归因 · 默认折叠单行芯片避免首屏信息过载',
        techProvenanceEn:
            'Prompt-token-weighted attribution across active filtered requests · Collapsed single-line chip by default',
    },
    privacy: {
        titleZh: '本地只读与真字符串脱敏',
        titleEn: 'Local Read-Only & Pre-DOM Redaction',
        plainSummaryZh:
            '所有统计均在本地只读完成，绝不修改主程序或拦截网络；开启「截图打码」会在文字进入页面和导出文件前直接替换为脱敏标记，而非可被还原的模糊滤镜。',
        plainSummaryEn:
            'All analytics run locally read-only with zero binary edits or network interception. Privacy Mask replaces sensitive strings before DOM rendering or export instead of reversible CSS blur.',
        whenToCareZh:
            '什么时候关注：截图分享到社区或提交问题反馈前一键开启「截图打码」。',
        whenToCareEn:
            'When to care: Toggle Privacy Mask on before sharing screenshots or exporting CSV/backup files.',
        techProvenanceZh:
            '零 CSS blur() · 渲染前字符串替换 [已打码]/[Masked] + 切换时同步重绘/清空打开抽屉与隐藏微抽屉 + 无条件擦除结构化密钥/环境变量/Refresh Token',
        techProvenanceEn:
            'Zero CSS blur() · Pre-DOM string redaction + immediate re-render/purge of open drawers & hidden microdrawers + unconditional JSON/ENV/refresh-token scrubbing',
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

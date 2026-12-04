# Changelog / 变更日志

> Full history for **v1.17.11 and earlier** is preserved verbatim in [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md).
>
> **v1.17.11 及更早版本**的完整历史记录已归档保留于 [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md)。

## [1.18.4] - 2026-12-04

### English

- **Passive 5h & Weekly Implied Quota Cap Estimation (`Est. API-Eqv Cap`):** Estimates each shared pool's API-equivalent capacity and remaining/used value from local token rates and IEEE-754 `RetrieveUserQuotaSummary` float burn (`>=1%` preliminary, `>=5%` calibrated, with automatic historical-median and pinned-baseline fallback at `100%`), guarded against `100%` plateaus, `0%` AI Credit overages, offline/multi-device drops, and BYOK/unpriced calls. Includes 1-click **Pin / Unpin Baseline**, cache/model **Workload Mix Shift** attribution, 10-currency + custom FX + privacy mask support, and optional `~$` readouts across Overview, Models & Quotas (**Cycle Quota History**), Usage & Cost (**Plan ROI**), Account Popover, `/context`, Native HUD (`showQuotaValue`), CDP Overlays, IDE Status Bar (`statusBar.showQuotaValue`), and `agy-statusline.mjs` (`--show-quota-value`).
- **Official `agy usage --json` (`agy >= 1.5.23`) Integration:** Shared camelCase/snake_case quota parser, non-blocking low-frequency (`>=5m`) automatic fallback when no Language Server quota summary is reachable, and 1-click **Calibrate via `agy usage`** (`10s` cooldown) with email-less `unverified_cli` estimator isolation and read-only display fallback.
- **Multi-Step Tool-Use Ledger Fix ([Issue #89](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/89)):** Replaced bare `executionId` deduplication across `GMTracker`, `DailyLedger`, `DailyStore`, `DurableState` 3-way merge, and `CliUsageScanner` (`.db`/`.jsonl`) with step-anchor keys (`exec:<id>|step:<minStep>`) and zero-double-count `v1.18.3 -> v1.18.4` upgrade migration so Today's Ledger, Recorded Local Total, Today/Cumulative Cost, Subscription Plan ROI, and Calendar count every step call accurately.
- **Call-Log Reset Archival, Friendly Model Names & Full Timestamps:** Fixed 7-day subagent call leaks after pool resets (`M530` `gemini-4-hydrogen-tiered-high` `/teamwork` calls, restored `lifetimeCalls` baselines, and undated call bounds), normalized raw `responseModel` slugs across Recent Model Calls / Sessions / Status Bar, expanded catalog specs (`M50`, `M198`, `M530`/`M531`, `M578`, `M322`, `GEMINI_2_5_FLASH*`, `claude-opus-4-6`, `gpt-oss-120b`), standardized timestamps to `YYYY-MM-DD HH:mm:ss`, and added the **Current Cycle / Today** vs **All Retained History** scope toggle.

[Release notes](docs/releases/1.18.4.md)

<a id="1184-中文"></a>

### 中文

- **被动 5 小时与每周估算 API 等效配额（`估算 API 等效配额`）：** 基于本地 Token 参考单价与 `RetrieveUserQuotaSummary` IEEE-754 浮点配额消耗被动推算共享配额池总等效配额与剩余/已用价值（已用 `>=1%` 显示初步估算、`>=5%` 显示当前周期实测，`100%` 未消耗时自动回退滚动历史中位数或固定基线），内置 `100%` 平台期、`0%` 超量积分冻结、离线/多设备扣减与 BYOK/未定价调用守卫。支持一键**固定 / 取消固定基线**、缓存与模型**调用结构变化**归因、10 币种 + 自定义汇率 + 隐私遮罩，覆盖概览、模型与配额（可折叠**配额周期历史记录**）、用量与费用（**套餐回本对比**）、顶栏账号浮层、`/context` 报告、原生 HUD（`showQuotaValue`）、CDP 悬浮层、IDE 状态栏（`statusBar.showQuotaValue`）及 `agy-statusline.mjs`（`--show-quota-value`）。
- **官方 `agy usage --json`（`agy >= 1.5.23`）集成：** 共享驼峰/下划线配额解析器，在语言服务器配额不可达时提供非阻塞低频（`>=5m`）自动兜底，并支持 `10s` 冷却的一键**通过 `agy usage` 校准配额**、无邮箱读数 `unverified_cli` 隔离与只读回退展示。
- **多步工具调用账本漏计修复（[Issue #89](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/89)）：** 将 `GMTracker`、`DailyLedger`、`DailyStore`、`DurableState` 三方合并与 `CliUsageScanner`（`.db`/`.jsonl`）的去重键升级为步骤锚点键（`exec:<id>|step:<minStep>`），配合 `v1.18.3 -> v1.18.4` 零重复计数平滑迁移，确保今日账本、本地已记录总计、今日/累计费用、套餐回本与日历完整统计多步调用。
- **模型调用 7 天残留修复、友好模型名与完整时间戳：** 修复目录专属模型（如 `M530` `/teamwork` 子智能体调用）、恢复态 `lifetimeCalls` 基线与无日期调用边界在配额重置后的残留问题；统一将原始 `responseModel` 标识归一化为友好名称并补齐 `M50`、`M198`、`M530`/`M531`、`M578`、`M322`、`GEMINI_2_5_FLASH*`、`claude-opus-4-6`、`gpt-oss-120b` 目录规格；全局时间戳统一为 `YYYY-MM-DD HH:mm:ss`（窄栏双行自适应），并新增**当前周期 / 今日**与**全部留存记录**范围切换。

[中文发布说明](docs/releases/1.18.4.md#中文)

## [1.18.3] - 2026-11-30

### English

- Recent Activity requests new steps with an overlap. If a large conversation exceeds the RPC response limit, the monitor can resume from a smaller tail without renumbering steps. Thanks to @orangeezhu for reporting the stall and contributing a late-discovery regression case. [Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86) · [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)
- The Global Rules editor recognizes `AGENTS.md` and `GEMINI.md` in both `~/.gemini/config/` and `~/.gemini/`. It edits the displayed file and requires a reload if the selected path changes before save. Thanks to @gitstq for the four-path detection proposal. [PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)
- Overview, Models & Quotas and the IDE status bar now show the host's shared quotas even when the model picker is empty or incomplete. The status bar and Overview prefer live pool readings over older model-level values.
- Fixed a Windows build failure where the bundler treated drive-letter and UNC entry paths as external packages. Runtime dependency checks still apply to imports.

[Release notes](docs/releases/1.18.3.md)

<a id="1183-中文"></a>

### 中文

- 「最近操作」增量读取新步骤，并回读少量旧步骤以更新状态。长会话超过 RPC 响应上限时，可缩小窗口从尾部恢复，保留原始步骤编号。感谢 @orangeezhu 报告停更问题，并补充预热后首次发现长会话的回归场景。[Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86) · [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)
- 全局规则编辑器可识别 `~/.gemini/config/` 和 `~/.gemini/` 中的 `AGENTS.md`、`GEMINI.md`。编辑器只写入卡片显示的文件，保存前如果路径发生变化，会要求重新加载。感谢 @gitstq 提出四路径探测方案。[PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)
- 即使模型列表为空或不完整，概览、模型与配额页和 IDE 状态栏也会显示宿主已上报的共享配额。状态栏与概览优先显示共享配额的实时读数，而不是模型列表中的旧值。
- 修复 Windows 构建时将盘符及 UNC 入口路径误判为外部 npm 包的问题；实际导入仍执行运行时依赖检查。

[中文发布说明](docs/releases/1.18.3.md#中文)

## [1.18.2] - 2026-11-29

### English

- **Models & Quotas** shows the shared model quota once in the App and IDE. The account section links to it instead of repeating the cards; AI credits and the monthly expiry reminder remain separate. [Release notes](docs/releases/1.18.2.md)

<a id="1182-中文"></a>

### 中文

- App 和 IDE 的**模型与配额**页只显示一组共享配额卡。账号区通过「查看上方模型配额」跳回配额，保留独立的 AI 积分和每月到期提醒。[中文发布说明](docs/releases/1.18.2.md#中文)

## [1.18.1] - 2026-11-28

### English

- After a full compaction, Overview shows an estimate until the next planner measurement arrives. A missing estimate is displayed as unavailable. Delayed calls, branch changes and manual refresh can update an idle session.
- Model Calls can recover missing worker timestamps from matching planner steps. Recent worker calls appear in chronological order while the root stays selected.
- Usage & Cost uses retained model usage and call dates for settlements. Strict pricing excludes inherited mapped costs for unpriced Orchestrator calls. The App and IDE use the same ledger day for historical rates.
- Fixed Node detection in a fresh PowerShell session and local installation from paths containing spaces.
- Added English and Chinese walkthroughs, light-theme galleries and Chinese guides. [Release notes](docs/releases/1.18.1.md)

<a id="1181-中文"></a>

### 中文

- 完整压缩后，概览先显示估算值。如果缺少估算依据则显示暂不可用。下一次主模型测量到达后切回实测。空闲会话也能在调用迟到、分支变化或手动刷新后更新。
- 模型调用页可从匹配的步骤补齐子智能体调用时间，使近期记录按时间排序，同时保持主会话选中。
- 用量与费用页按各模型的实际用量和保留的调用时间计算结算金额。严格模式会排除未定价 Orchestrator 调用遗留的映射费用。App 与 IDE 按同一账本日期选取历史费率。
- 修复 PowerShell 在新进程中误报找不到 Node，以及带空格路径的本地安装问题。
- 更新中英文演示视频和浅色截图库，补充中文指南。[中文发布说明](docs/releases/1.18.1.md#中文)

## [1.18.0] - 2026-11-28

### English

- **Inspect a swarm member.** In Overview or Sessions, expand **Member details** to see the member’s last reported state and available measurements. Choose **Open member overview** to read that member directly. **Back to Main** returns to the root. The App and IDE also show members missing from the host’s public session list when a local swarm manifest identifies them.
- **Read the group estimate.** Usage & Cost shows how many members have call records. Each recorded call counts once toward its group. A worker with no recorded calls has no estimate. The current group’s session history and the ledger for the selected period have separate labels.
- **Find model limits and quota.** Expand **Model Info** under Models & Quotas, then a model name to see its limits and reference rates. Open multiple models to compare them. **Lower remaining quota** selects between the 5-hour and weekly windows. The reading names the selected window, for example **Weekly quota remaining 71%**.
- **Find updates and credit settings.** **Version & Updates** is first in Settings. About links directly there. **Set credits expiry day** in Overview opens Models & Quotas and focuses the monthly expiry field for the current account.

- **Unified Immutable Observation, 3-Field Root Lock & Swarm/Subagent Live Tracking (D9 — `src/core/context-display.ts`, `src/core/swarm-registry.ts`, `src/core/gm-context-fallback.ts`, `src/conversation-selector.ts`):**
  - Published a single deeply-frozen `PublishedMonitorObservation` across Overview, Native HUD, CDP Topbar, CDP Composer Ring, and IDE Status Bar so every surface displaying the same `(subjectCascadeId, dataRevision)` reports identical percentages, dual-limit bases, overflow text, and speed sample metadata.
  - Separated shared `AppSettings` from per-window `{ observedHostFocus, lockedRootId, inspectedMemberId }` scoped to `{ backendEpoch, windowId }`: root lock outranks all passive inputs, synchronously anchors roots, preserves `lockedRootId` during worker inspection with **Back to Main**, and distinguishes transient absence (`Pending/Unavailable`) from confirmed deletion.
  - Added authoritative read-only `SwarmRegistry` (`members.json` / `swarm.json` field allowlist only — never reads `board.jsonl`, `transcript.jsonl`, `plan.json`, `steps/`, or prompts) with 512 KB streaming caps, symlink/junction checks, anomaly handling, fair-budget `SwarmPollScheduler` (`<=3` concurrency, 20+ members, terminal final refresh), and separate direct worker vs deduplicated inclusive group costs.
- **6 Zero-Scroll Main Tabs, Persistent App Onboarding & Hardened Global Rules Manager (`src/webview-document.ts`, `src/webview-overview-tab.ts`, `src/webview-settings-tab.ts`, `src/global-rules.ts`):**
  - Promoted **Settings** into the main 6-tab zero-scroll bar (**Overview · Model Calls · Sessions · Usage & Cost · Models & Quotas · Settings**, `320px–1440px`), removed the duplicate topbar `⚙️` button, added rich non-duplicated tooltips to both topbar **`ⓘ` About** and the **Settings** tab, and preserved all **18 legacy tab IDs & deep-link aliases**.
  - Added a persistent App first-open **Overlays & CDP Quick Setup** onboarding banner (`#appOnboardingBanner`, `appOnboardingDismissed`, auto-hides once CDP overlays are active, with 1-click launcher creation, direct jump to Settings, and a **Show Overview Setup Tip** restore control) and elevated **Overlays & CDP** to the top of App Sidecar Settings.
  - Added a hardened **Antigravity Global Rules (`~/.gemini/GEMINI.md`)** inline manager adapted from [PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78) (thank you `@gitstq`!): exact `~/.gemini/GEMINI.md` allowlist without widening `~/.gemini/`, symlink/junction & `O_NOFOLLOW`/FD `(dev, ino)` checks, create-only (`linkSync`/`wx`) Open & Save-from-missing guards, atomic temp-file writes, consistent `200 KiB` dual-surface parity, Standalone `403` isolation, and privacy-safe on-demand loading + automatic textarea scrub & Save re-lock on privacy re-mask.
- **Huge-Session Suffix Recovery (#79) & Windows `EBUSY` Updater Hardening (`src/tracker.ts`, `src/rpc-client.ts`, `src/app/plugin-updater.ts`, `src/cli/install-app-plugin-entry.ts`):**
  - Fixed [Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79) (thank you `@GHTGXL`!): added bounded (`<=8` probes) suffix binary-search recovery and mid-pagination tail reserve recovery for huge `>50 MB` and paginated `>1,200`-step conversations with immediate streaming buffer release (zero OOM) and `suffixStartOffset` alignment in context breakdown & compaction checkpoints; preserved `activity/tracker.ts` `stepCount` on budget-rejected reads.
  - Hardened Windows `EBUSY`/`EPERM`/`EACCES` plugin upgrades and uninstalls with retry backoff, locked-target transactional swap fallback, strict `validateExtractedPluginBundle()` rollback verification, case-insensitive relative path checks, and safe empty-dir pruning.
- **Plan C Telemetry, 10 Currencies, Workflows & Opt-In `agy` CLI `statusLine` (D1, D5 — `src/telemetry-metrics.ts`, `src/quota-runway.ts`, `src/core/currency.ts`, `app-plugin/bin/agy-statusline.mjs`):**
  - Added local 5-minute Prompt Cache idle TTL heuristic (`180s` warn / `300s` expire, suspend/clock-reversal guards, null-preserving counts, possible miss causes), Model-Call **Decode vs E2E** speed toggle + ratio-of-sums coverage & anomaly filters, `5h`/`7d`/`tightest` & `remaining`/`used` quota toggles + persistent weekly active-hours forecast (`Insufficient history` guard), first-boot system single-language default + per-view narrow-pane compact mode (`<=480px`), and split `appShowNativeHudBar` (`true`) / `ideShowNativeHudBar` (`false`).
  - Unified **10 currencies** (adding **`CAD`** `CA$`) with currency-bound `customFxRate`; relocated Plan ROI to a collapsible Advanced section; added ingestion-time **Workspace Leaderboard** (`Unattributed` for legacy rows), unified **Markdown / CSV / JSON** exports, revision-bound **Handoff v2** + read-only **Compaction Recovery Brief**, **6-group Settings** with allowlisted JSON backup/import & redacted diagnostics, opt-in **`agy-statusline.mjs`**, and conflict-free IDE keybindings (`Cmd+Alt+M` / `Ctrl+Alt+M`, `Cmd+Alt+Shift+R` / `Ctrl+Alt+Shift+R`).
- **Critical Security, Theme Polarity, IDE IPC, Durability & Packaging Hardening (D4, D6, D7, D8):**
  - Fixed `$&`/`$$` callback-replacer corruption on minified `host-bridge` / script injection, enforced clean Light / Dark / HC / HC-Light theme polarity (including `oklch`/`hsl`/`color()` & SDK hint-only `theme-change`), and fixed IDE hover-tooltip repeated tab jumps via per-panel 24-byte cryptographic nonce IPC (`__ACM_CONSUME_HOST_NONCE__` one-shot self-removing `<script>`).
  - Hardened authenticated Standalone one-time pairing, per-window fail-closed privacy masking & `[Redacted]` App/IDE Model Calls parity (with `sessionStorage` reload re-mask protection), Calendar prototype-pollution & masked Swarm HMAC parity, `DurableState.flush()` concurrent reload preservation & empty-lock reclaim, PID-owned loopback discovery (`::1`/`127.0.0.1`), zero-runtime-dep `esbuild` + Brotli-11 static text compaction, `256×256` `assets/icon.png`, and the EN/ZH interface gallery. See [docs/releases/1.18.0.md](docs/releases/1.18.0.md).

### 中文

- **查看子成员。** 在概览或会话展开**成员详情**，先看成员最近上报的状态和已有读数。点**在概览中查看**会直接读取该成员，点**返回主会话**可回到根会话。即使宿主会话列表省略了某个成员，App 和 IDE 也能列出本地成员清单中已有的记录。
- **核对整组费用。** 用量与费用会列出有调用记录的成员数。每次已记录的调用在组内只计一次。没有调用记录的子成员显示暂无估算。当前组的会话历史和所选时段的账本分别标明来源。
- **查模型参数和配额。** 在模型与配额中展开**模型信息**，再点模型名称，可查看上限与参考价格，也可同时打开多个模型对照。选择**按剩余较少的窗口**后，插件比较 5 小时和每周窗口，直接显示例如**每周配额剩余 71%**。
- **找更新和积分设置。** 打开设置，首项即为**版本与更新**，关于页也可直达。在概览点**设置积分到期日**，会打开模型与配额并定位到当前账号的每月到期日输入框。

- **统一不可变观测、三字段真锁定与多智能体（Swarm / 子智能体）实时跟踪（D9 — `src/core/context-display.ts`、`src/core/swarm-registry.ts`、`src/core/gm-context-fallback.ts`、`src/conversation-selector.ts`）：**
  - 发布单一冻结观测对象 `PublishedMonitorObservation`，保障概览、原生 HUD、CDP 顶栏、CDP 输入框圆环与 IDE 状态栏在同 `(subjectCascadeId, dataRevision)` 下主百分比、双上限口径、溢出文本与速度样本 100% 同源一致。
  - 分离跨端 `AppSettings` 与窗口本地 `{ observedHostFocus, lockedRootId, inspectedMemberId }`：根锁定优先级高于全部被动输入，查看子成员时保留根锚点并提供一键**返回主会话**，区分暂失（「待确认」）与确认删除。
  - 新增权威只读 `SwarmRegistry`（严格仅读 `members.json` / `swarm.json` 白名单字段，绝不读 `board.jsonl`、`transcript.jsonl`、`plan.json`、`steps/` 或提示词），带 512 KB 流式上限、symlink/Junction 校验、公平预算调度器 `SwarmPollScheduler`（并发 `<=3`、支持 20+ 成员与终态收尾刷新）以及单成员直属与去重整组费用分列。
- **6 零滚动主标签页、App 持久化首次引导与加固版全局规则编辑器（`src/webview-document.ts`、`src/webview-overview-tab.ts`、`src/webview-settings-tab.ts`、`src/global-rules.ts`）：**
  - 将**设置**升级至 6 零滚动主标签栏（**概览 · 模型调用 · 会话 · 用量与费用 · 模型与配额 · 设置**，覆盖 `320px–1440px`），移除重复顶栏 `⚙️`，为顶栏**关于（`ⓘ`）**与**设置**标签补全无重复的富说明提示，100% 兼容全部 **18 个历史标签 ID 与别名**。
  - 新增 App 端持久化首次打开**悬浮层与 CDP 引导**横幅（`#appOnboardingBanner`、`appOnboardingDismissed`，CDP 悬浮层启用后自动隐藏，提供一键创建启动器、直达设置与「在概览重新显示引导」恢复按钮），并将 App 端**设置 → 悬浮层与 CDP** 卡片置顶。
  - 基于 [PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78)（致谢 `@gitstq`！）吸收并安全加固 **Antigravity 全局规则（`~/.gemini/GEMINI.md`）** 内联管理器：精确白名单不放宽 `~/.gemini/`、防符号链接/Junction 与 `O_NOFOLLOW`/FD `(dev, ino)` 校验、缺失新建 create-only（`linkSync`/`wx`）保护、临时文件原子写入、双端统一 `200 KiB` 上限、Standalone `403` 隔离及按需读取 + 隐私重遮罩自动清空文本框并重新锁定保存。
- **超大对话尾部二分恢复（#79）与 Windows `EBUSY` 更新器加固（`src/tracker.ts`、`src/rpc-client.ts`、`src/app/plugin-updater.ts`、`src/cli/install-app-plugin-entry.ts`）：**
  - 修复 [Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79)（致谢 `@GHTGXL`！）：针对 `>50 MB` 超大响应与分页 `>1,200` 步长对话实现有界（`<=8` 次探测）尾部二分恢复与分页尾预算预留，超限流即时释放缓冲区（零 OOM），并在上下文构成与压缩检查点中对齐 `suffixStartOffset`；预算受限时保留 `activity/tracker.ts` 的 `stepCount` 防漏步。
  - 针对 Windows `EBUSY`/`EPERM`/`EACCES` 场景加固插件升级与卸载：支持退避重试、锁定目录原地替换回退、删除备份与回滚前强制 `validateExtractedPluginBundle()` 校验、大小写无关路径检查及安全空目录清理。
- **方案 C 遥测、10 币种契约、效率工作流与可选 `agy` CLI `statusLine`（D1、D5）：**
  - 新增 5 分钟提示词缓存空闲 TTL 启发式（`180s` 预警 / `300s` 过期、休眠/时钟倒退守卫、可能未命中原因）、模型调用级**解码 vs E2E** 速度与异常筛选、`5h`/`7d`/**按剩余较少的窗口** 与 `剩余`/`已用` 切换及周活跃时长节奏预测（「历史不足」保护）、首启按系统单语 + 窄栏（`<=480px`）视图级紧凑模式及拆分 `appShowNativeHudBar` / `ideShowNativeHudBar`。
  - 全端统一 **10 币种**（补齐 **`CAD`** `CA$`）与绑定币种汇率；套餐 ROI 移入可折叠高级区；新增入账级**工作区项目榜**（旧数据归入**未归属**）、统一 **Markdown / CSV / JSON** 导出、绑定版本的**交接指令 v2** 与只读**压缩恢复摘要**、**6 组设置**与白名单 JSON 备份/脱敏诊断、可选 **`agy-statusline.mjs`** 及无冲突 IDE 快捷键（`Cmd+Alt+M` / `Ctrl+Alt+M`、`Cmd+Alt+Shift+R` / `Ctrl+Alt+Shift+R`）。
- **关键安全、主题极性、IDE Nonce IPC、持久化与打包加固（D4、D6、D7、D8）：**
  - 修复压缩桥接/脚本注入中的 `$&`/`$$` 替换破坏；彻底校准 Light / Dark / HC / HC-Light 主题极性（含 `oklch`/`hsl`/`color()` 与 SDK 仅传主题名事件）；新增 IDE 面板级 24 字节加密 Nonce IPC（`__ACM_CONSUME_HOST_NONCE__` 一次性自销毁 `<script>`），彻底修复悬停摘要重复点击二级标签跳转失效。
  - 加固 Standalone 一次性配对鉴权、按窗口 fail-closed 隐私遮罩与 App/IDE 模型调用 `[Redacted]` 对齐（含 `sessionStorage` 重载续遮罩）、日历原型污染与遮罩 Swarm HMAC 对齐、`DurableState.flush()` 并发保留与崩溃空锁回收、PID 归属回环发现（`::1`/`127.0.0.1`）、零运行时依赖 `esbuild` + Brotli-11 静态文本压缩、`256×256` `assets/icon.png` 与中英 WebP 界面画廊。详见 [docs/releases/1.18.0.md#中文](docs/releases/1.18.0.md#中文)。

---

*For **v1.17.11 through v1.0.0** (3-platform badged persistent CDP launchers, Top Layer 4-view popovers, Windows WCO fixes, idle-backoff & ETag caching, 52-week multi-source Calendar, App Sidecar debut, Orchestrator attribution, and IDE history), see [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md).*

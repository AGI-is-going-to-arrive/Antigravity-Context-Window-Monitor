# Changelog / 变更日志

> Full history for **v1.17.11 and earlier** is preserved verbatim in [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md).
>
> **v1.17.11 及更早版本**的完整历史记录已归档保留于 [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md)。

## [1.18.5] - 2026-12-09

### English

- **Remote-SSH CDP Overlay Actions & Live Focus Fix ([Issue #90](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/90)):** Replaced renderer HTTP `fetch()`-only overlay transport with bidirectional CDP WebSocket bindings (`Runtime.enable` + `Runtime.addBinding` (`__acmOverlayActionV1`) + `Runtime.bindingCalled`) and origin-guarded async receipts (`deliverActionResult` via `Runtime.evaluate`), enforcing per-target 256-bit `grant.token` constant-time validation, strict loopback `allowedOrigin` checks, and main-frame `executionContextId` isolation while keeping the loopback HTTP `/api/overlay/action` bridge as an automatic fallback. Eliminates Electron `[SSH] Blocked a request from the capo window to http://127.0.0.1:<port>` failures across Windows/macOS/Linux Remote-SSH windows, restoring `Refresh` / `Open Panel` / `Pause` actions and live `focusConversation` syncing.
- **Panel Hover Tooltip Toggle ([Issue #91](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/91)):** Added **Show panel hover tooltips** (`antigravityContextMonitor.showPanelHoverTooltips`, default `true`) under **Settings → Display & Language**, synced across Antigravity App (`AUX_PANE` / `SIDEBAR`) and Antigravity IDE (`state-v1.json` 3-way merge + VS Code settings). Turning it off immediately suppresses automatic mouse-hover `#acmRichTipPopover` popups and fallback native `title` tooltips while preserving explicit click and keyboard (`Enter`/`Space`) access to `?` glossary icons and pinnable detail badges.
- **Session Compaction Counter ([Issue #92](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/92)):** Surfaces `Compactions: N` from `compactionCheckpoints.length` (with `compressionDetected` fallback for truncated trajectories) in the Overview **Active conversation** header pill (`N >= 1`), Overview **Context Composition** compaction chip (total count + latest saved tokens + per-checkpoint `#step: before → after (−saved)` history tooltip), Overview collapsible **Session diagnostics** (always including `0`), and CDP **Composer Context Ring** `/compact` row (`N >= 1`), guarded by `matchesObservation` so Swarm worker inspection never inherits stale checkpoints.
- **Acknowledgments & Verification:** Thanks to `@swarthyplacebo` for reporting Issues #90, #91, and #92. Verification: `64/64` Vitest suites (`60` unit + `4` integration, `2,271` passed tests) passed with `0` typecheck errors across server and client bundles, and `agy plugin validate --strict --json` passed with `0` findings.

[Release notes](docs/releases/1.18.5.md)

<a id="1185-中文"></a>

### 中文

- **Remote-SSH 窗口 CDP 悬浮层操作与实时会话焦点修复（[Issue #90](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/90)）：** 将仅依赖渲染进程 HTTP `fetch()` 的悬浮层动作与焦点同步通道升级为双向 CDP WebSocket 绑定（`Runtime.enable` + `Runtime.addBinding` 注册 `__acmOverlayActionV1` + `Runtime.bindingCalled`），经由 Origin 校验保护的 `Runtime.evaluate` 返回异步执行回执（`deliverActionResult`），保持每目标 256-bit `grant.token` 恒定时间校验、严格回环 `allowedOrigin` 匹配与主框架 `executionContextId` 隔离，并在无 CDP 绑定时自动回退至本地回环 HTTP `/api/overlay/action` 桥。彻底消除 Remote-SSH（`capo`）窗口中的 Electron `[SSH] Blocked a request from the capo window to http://127.0.0.1:<port>` 拦截，同步恢复「刷新 / 打开面板 / 暂停」操作与 `focusConversation` 自动焦点同步。
- **面板悬停浮动提示开关（[Issue #91](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/91)）：** 在**设置 → 显示与语言**新增**显示面板悬停浮动提示**（`antigravityContextMonitor.showPanelHoverTooltips`，默认开启），通过 `state-v1.json` 三方合并与 VS Code 设置双向同步于 Antigravity App（`AUX_PANE` / `SIDEBAR`）与 Antigravity IDE。关闭后立即抑制自动鼠标悬停 `#acmRichTipPopover` 弹窗与浏览器原生 `title` 回退提示，同时保留点击及键盘（`Enter`/`Space`）查阅 `?` 术语图标和可固定徽章详情。
- **会话压缩次数统计（[Issue #92](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/92)）：** 基于 `compactionCheckpoints.length`（早期轨迹截断时回退 `compressionDetected`）在概览**活跃会话**头部胶囊（`N >= 1` 显示）、**上下文构成**压缩标签（展示总压缩次数、最近节省 Token 与逐次 `#step: before → after (−saved)` 历史明细）、可折叠**会话诊断**（始终含 `0`）以及 CDP **输入框上下文圆环** `/compact` 行（`N >= 1`）展示**已压缩 N 次**，并通过 `matchesObservation` 守卫防止查看 Swarm 子成员时串入其他会话的检查点。
- **致谢与验证：** 感谢 `@swarthyplacebo` 报告 Issue #90、#91 与 #92。验证：`64/64` 个 Vitest 测试套件（`60` 个单测文件 + `4` 个集成测试文件，共 `2,271` 项通过测试）全部通过，服务端与客户端包类型检查 `0` 错误，`agy plugin validate --strict --json` 严格校验 `0` 告警。

[中文发布说明](docs/releases/1.18.5.md#中文)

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

- **Unified Immutable Observation, 3-Field Root Lock & Swarm/Subagent Live Tracking (D9):** Published a single deeply-frozen `PublishedMonitorObservation` across Overview, Native HUD, CDP overlays, and IDE Status Bar; separated shared `AppSettings` from per-window `{ observedHostFocus, lockedRootId, inspectedMemberId }` with **Open member overview** / **Back to Main**; added authoritative read-only `SwarmRegistry` (`members.json` / `swarm.json` allowlist only), fair-budget `SwarmPollScheduler` (20+ members), and separate direct worker vs deduplicated inclusive group costs.
- **6 Zero-Scroll Main Tabs, Persistent App Onboarding & Hardened Global Rules Manager:** Promoted **Settings** (opening with **Version & Updates**) into the main 6-tab bar (`320px–1440px`, keeping all 18 legacy aliases and topbar `ⓘ` About), added the dismissible App **Overlays & CDP Quick Setup** banner, and integrated a hardened `~/.gemini/GEMINI.md` inline editor adapted from [PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78) (thank you `@gitstq`!).
- **Huge-Session Suffix Recovery (#79) & Windows `EBUSY` Updater Hardening:** Fixed [Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79) (thank you `@GHTGXL`!) with bounded suffix binary-search recovery for `>50 MB` / `>1,200`-step conversations and transactional Windows `EBUSY` upgrade/uninstall recovery.
- **Plan C Telemetry, 10 Currencies, Workflows & Hardening (D1, D4–D8):** Added 5-minute Prompt Cache idle TTL heuristic, Decode vs E2E speed & anomaly filters, `5h`/`7d`/**Lower remaining quota** & weekly active-hours forecast, **10 currencies** (adding `CAD`), Workspace Leaderboard, Markdown/CSV/JSON exports, Handoff v2 + Compaction Recovery Brief, opt-in `agy-statusline.mjs`, IDE per-panel cryptographic nonce IPC, fail-closed privacy masking, zero-runtime-dep `esbuild` bundles, `256×256` `assets/icon.png`, and EN/ZH WebP galleries.

[Release notes](docs/releases/1.18.0.md)

<a id="1180-中文"></a>

### 中文

- **统一不可变观测、三字段真锁定与多智能体实时跟踪（D9）：** 发布单一冻结观测 `PublishedMonitorObservation` 对齐概览、原生 HUD、CDP 悬浮层与 IDE 状态栏；分离共享设置与窗口级 `{ observedHostFocus, lockedRootId, inspectedMemberId }`（支持**在概览中查看**与**返回主会话**）；新增只读 `SwarmRegistry`（仅白名单读取 `members.json` / `swarm.json`）、公平轮转 `SwarmPollScheduler`（20+ 成员）与直属/整组去重费用分列。
- **6 零滚动主标签页、App 持久化首次引导与加固版全局规则编辑器：** 将**设置**（首项为**版本与更新**）晋升至 6 主标签栏（`320px–1440px`，保留全部 18 个历史别名与顶栏 `ⓘ` 关于），新增可关闭的 App **悬浮层与 CDP 引导**横幅，并基于 [PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78)（致谢 `@gitstq`！）集成加固版 `~/.gemini/GEMINI.md` 内联编辑器。
- **超大对话尾部二分恢复（#79）与 Windows `EBUSY` 更新器加固：** 修复 [Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79)（致谢 `@GHTGXL`！），支持 `>50 MB` / `>1,200` 步会话有界尾部恢复及 Windows `EBUSY` 目录锁定原地替换升级。
- **方案 C 遥测、10 币种、工作流与安全打包加固（D1、D4–D8）：** 新增 5 分钟提示词缓存空闲 TTL 启发式、解码 vs E2E 速度与异常筛选、`5h`/`7d`/**按剩余较少的窗口**与周活跃时长预测、**10 币种**（新增 `CAD`）、工作区项目榜、Markdown/CSV/JSON 导出、交接指令 v2 与压缩恢复摘要、可选 `agy-statusline.mjs`、IDE Nonce IPC、按窗口 fail-closed 隐私遮罩、零运行时依赖 `esbuild` 打包、`256×256` `assets/icon.png` 与中英 WebP 画廊。

[中文发布说明](docs/releases/1.18.0.md#中文)

---

*For **v1.17.11 through v1.0.0** (3-platform badged persistent CDP launchers, Top Layer 4-view popovers, Windows WCO fixes, idle-backoff & ETag caching, 52-week multi-source Calendar, App Sidecar debut, Orchestrator attribution, and IDE history), see [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md).*

# Changelog / 变更日志

> Full history for **v1.17.11 and earlier** is preserved verbatim in [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md).
>
> **v1.17.11 及更早版本**的完整历史记录已归档保留于 [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md)。

## [2.0.0] - 2026-12-09

### English

- **7-Tab + 3-Drawer Dashboard & SANROKstudio 8-State Design System:** Expands the shared App Sidecar (`AUX_PANE` `360px` & `SIDEBAR` wide) and IDE VSIX panel to **Overview · Requests · Sessions · Context · Usage & Cost · Quotas · Settings** + topbar **`ⓘ About`** with keyed 4-second incremental DOM patching (preserving CJK IME, focus, scroll, drafts, and non-modal `<aside id="acmPersistentDrawerRoot">`) and all 18 legacy tab aliases (`186` route spellings). Introduces 42-token `宣纸 Paper (#EDEAE4)` · `松烟 Ink (#1F2829)` · `Light` · `Dark` + High Contrast themes × 12 opaque `acm-pat-*` colorblind-safe SVG `<pattern>`s, `0ms` opposite-polarity cuts, a 56-key Plain (`词元/秒`) ↔ Technical (`tok/s`) glossary, 17 dual-layer `?` explain cards, and 1-click Takeaway CTAs.
- **Context Anatomy (`Tab 4`), Resumable `16 MiB`/tick Transcript Scanner & `ctxtext` Secret Scrubber:** Reconciles `7+1` context partitions across a 2-level `share^0.35` Squarified Treemap ↔ exact `400`-cell Hamilton Waffle, 4-facet weighted Health Ring, `slug` + `realpath` deduplicated skill frontmatter sizer, `0.45..0.92 × compactionLimit` Space-Saving Simulator (`Off/32K/16K/8K/4K` tool trim + conditional Claude `5m vs 1h`), and Drawer 3 (`ctxtext-inspector.ts` stateful 18-category pre-pagination secret scrubber, 6-field `mcp_config.json` structural summary, `<= 20,000`-unit grapheme-safe chunks, and `<= 256 KiB` transient image preview).
- **Virtualized Requests (`Tab 2` + Waterfall Drawer 1) & Fork-Deduplicated Swarm Sessions (`Tab 3` + Turn Drawer 2):** Retires legacy `activity-panel.ts` HTML builders in favor of a `>= 2,500`-row virtualized Request ledger (`<= 60` mounted DOM rows), 7-metric Bar / Fritsch-Carlson Line chart, Top-7 leaderboard, full-set OWASP-hardened CSV export (`escapeCsvCell`), and conserved 5-stage Waterfall Drawer 1 (`thinkingMsEst + decodeMsEst === totalStreamingMs`). Upgrades **Sessions** with depth-16 fork-prefix-deduplicated Swarm `Roll-up ↔ Self` trees (keeping single-window Context `%` and `'killed'` worker history), 1:1 turn-`k` staircase sparklines (`↓` compaction & `↺` rewind), Turn `k / N` Drawer 2, and a 6-KPI + 4-card **Activity Bento** (`7×24` matrix, 6-bin depth histogram, top skills, 9-category Tool Mix + 16-week trend).
- **Empirical Cache, Pool-Weighted Quotas (`Tab 6`), `371`-Day Heatmap (`Tab 5`) & Nano Banana 3 (`M470`):** Adds **Nano Banana 3** (`gemini-nano-banana-3` / `MODEL_PLACEHOLDER_M470`, `131,072` context / `65,536` max output, isolated `image:MODEL_PLACEHOLDER_M470` pool, Sidecar `applyModelCatalogSync` parity, and `#gemini-nano-banana-3` pricing reference) alongside Gemini 4 and dated `2026-10-07` Claude Opus/Sonnet 5.5 `cacheWrite5m`/`1h` (`$5/$8` & `$2.50/$4`) tariffs; implements the 32-case empirical cache engine, `Remaining First` Quotas (`1× API-$ ↔ Pool-Baseline Neon 1× Eqv` with `Carbon/Argon w=3` & `7d = 4.0× 5h`, float-tolerant `L1 >= 0.15 - 1e-9`, `60m` `7d` grace, 7-state strict-precedence OLS incl. `reset_time_unknown`, `±5%` pace deadband, untouched `100%` pool preservation), and a `53–54`-column `371`-day Monday-aligned quartile heatmap with 3-field DST offset splitting across 10 currencies.
- **5 Ambient Surfaces (A1–A5), Zero-PII `telemetry-v2/` Storage & Antigravity ToS Clause 6 Hardening:** Upgrades A1 App TopBar (`< 1,843 B` envelope, `<= 640 B` `'bridge'|'inert'` fallback, 5-tab Popover incl. `'cost'`, `409 StaleMemberHandle` guard), A2 `26/28/30/32px` 7-arc Composer Ring (`>= 9px`), A3 IDE Status Bar + 8-state Base64 SVG Hover (`2,400 / 3,200 / 5,200` atomic caps + 7-tab footer), A4 zero-CDP 6-chip `#nativeHudHost`, and A5 pure-stdin `agy-statusline.mjs` (`--show-cache`, `--quota-mode`, `--lang`, `--privacy-mask`, OSC-8 strip, 2-col grapheme width). Moves heavy state into generation-addressed `telemetry-v2/` shards (`state-v1.json <= 1.5 MB`, lossless v1 migration, `acct-<hmac>` zero-plaintext-email storage, `_rawResponse` dropped, 3-tier read-only SQLite, `pendingLaunchNonces` per-panel session isolation, zero-subprocess `shared-rpc-lease.json` with `>=60s`/`>=180s` floors and `0 RPC/min` idle sleep, 4-path Global Rules `EBLANKSAVE`/`ECONFLICT` guards, and 10-rule AST/bundle ToS audit gate).

[Release notes](docs/releases/2.0.0.md)

<a id="200-中文"></a>

### 中文

- **7 主标签 + 3 常驻抽屉工作台与 SANROKstudio 8 态设计系统：** App Sidecar（`AUX_PANE` `360px` 与 `SIDEBAR` 宽屏）及 IDE VSIX 统一升级为**概览 · 请求 · 会话 · 上下文 · 用量与费用 · 配额 · 设置** + 顶栏 **`ⓘ 关于`**，采用 4 秒增量键值 DOM 刷新（不打断中文输入法、焦点、滚动、草稿与非模态 `<aside id="acmPersistentDrawerRoot">`）并兼容全部 18 个历史别名（`186` 种路由拼写）。新增 42 变量 `宣纸 Paper (#EDEAE4)` · `松烟 Ink (#1F2829)` · `浅色` · `深色` + 高对比度主题 × 12 种不透明 `acm-pat-*` 色盲安全矢量 `<pattern>`、跨极性 `0ms` 无闪烁切换、56 键通俗（`词元/秒`）↔ 术语（`tok/s`）双语词表、17 张双层 `?` 解释卡与一键结论引导横幅。
- **上下文空间解剖（标签 4）、可恢复 `16 MiB`/拍轨迹扫描与 `ctxtext` 预脱敏检查：** 将 `7+1` 上下文分区统一投影至双层 `share^0.35` 树图 ↔ 精确 `400` 格最大余额华夫图、四维加权健康度环、`slug` + `realpath` 去重技能前言计量器、压缩线锚定瘦身模拟器（`0.45..0.92 × compactionLimit`、`Off/32K/16K/8K/4K` 工具裁剪及条件触发 Claude `5m vs 1h` 对比）以及抽屉 3（`ctxtext-inspector.ts` 分页前 18 类流式密钥脱敏、6 字段 `mcp_config.json` 结构化摘要、`<= 20,000` 字素安全切片与 `<= 256 KiB` 瞬态图片预览）。
- **虚拟化请求账本（标签 2 + 瀑布流抽屉 1）与分支去重 Swarm 会话树（标签 3 + 逐轮抽屉 2）：** 退役旧版 `activity-panel.ts` 重型 HTML 构建器，升级为 `>= 2,500` 行虚拟化请求表（挂载 DOM `<= 60` 行）、7 指标柱状/单调三次曲线图、Top-7 排行榜、全集 OWASP 防注入 CSV 导出（`escapeCsvCell`）与守恒五段耗时瀑布流抽屉 1（`thinkingMsEst + decodeMsEst === totalStreamingMs`）。**会话**页升级为 16 层分支前缀去重的 Swarm `汇总 ↔ 自身` 树（保留已终止成员历史与单窗口上下文 `%`）、1:1 逐轮阶梯迷你图（标注 `↓` 压缩与 `↺` 回退）、`Turn k / N` 轨迹抽屉 2 以及 6 指标 + 4 卡片 **Activity Bento**（`7×24` 热力矩阵、6 档深度分布、高频技能与 9 类工具分布 + 16 周演化）。
- **实证缓存、池权重配额（标签 6）、`371` 天热力图（标签 5）与 Nano Banana 3（`M470`）：** 率先注册 **Nano Banana 3**（`gemini-nano-banana-3` / `MODEL_PLACEHOLDER_M470`，`131,072` 上下文 / `65,536` 最大输出、独立 `image:MODEL_PLACEHOLDER_M470` 配额键、Sidecar `applyModelCatalogSync` 思考能力同步修复及 `#gemini-nano-banana-3` 官方定价锚点），补齐 `2026-10-07` Claude Opus/Sonnet 5.5 分期 `cacheWrite5m`/`1h`（`$5/$8` 与 `$2.50/$4`）费率；实现 32 态实证缓存引擎、默认**剩余优先**配额页（`1× API-$ ↔ 池基准 Neon 1× 等效`、`Carbon/Argon w=3`、`7d = 4.0× 5h`、浮点容差 `L1 >= 0.15 - 1e-9`、`60m` 周窗口宽限、含 `reset_time_unknown` 的 7 态严格序 OLS、`±5%` 步速死区与 `100%` 满配额桶保留）及 `53–54` 列 `371` 天周一对齐四分位热力图（含夏令时三字段切分与 10 币种对账）。
- **5 大常驻表面（A1–A5）、零明文 PII `telemetry-v2/` 分片存储与 Antigravity ToS 第 6 条加固：** 全面升级 A1 App 顶栏（`< 1,843 B` 整包预算、`<= 640 B` `'bridge'|'inert'` 紧凑降级、含 `'cost'` 的 5 标签浮层、`409 StaleMemberHandle` 代际校验）、A2 `26/28/30/32px` 7 弧段输入框双环（中心字号 `>= 9px`）、A3 IDE 状态栏 + 8 态 Base64 SVG 悬停卡（`2,400 / 3,200 / 5,200` 三级原子预算与 7 标签底栏）、A4 零 CDP 6 胶囊 `#nativeHudHost` 与 A5 纯 stdin `agy-statusline.mjs`（新增 `--show-cache`、`--quota-mode`、`--lang`、`--privacy-mask`、OSC-8 剥离与双阶段 `Intl.Segmenter` 双宽字素测量）。引入代际分片 `telemetry-v2/`（`state-v1.json <= 1.5 MB`、无损 v1 迁移、磁盘全链路 `acct-<hmac>` 零明文邮箱、丢弃 `_rawResponse`、三级跨平台只读 SQLite、`pendingLaunchNonces` 单面板单次会话绑定、零子进程 `shared-rpc-lease.json` 跨进程租约与无消费方 `0 RPC/min` 休眠、四路径全局规则空保存/`mtime` 冲突守卫及 10 规则 AST/产物 ToS 门禁）。

[中文发布说明](docs/releases/2.0.0.md#中文)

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
- **Find updates and credit settings.** **Version & Updates** is first in Settings. About links directly there. **Set credits expiry day** in Overview opens Models & Quotas and focuses the monthly expiry field for the current account. [Release notes](docs/releases/1.18.0.md)

<a id="1180-中文"></a>

### 中文

- **查看子成员。** 在概览或会话展开**成员详情**，先看成员最近上报的状态和已有读数。点**在概览中查看**会直接读取该成员，点**返回主会话**可回到根会话。即使宿主会话列表省略了某个成员，App 和 IDE 也能列出本地成员清单中已有的记录。
- **核对整组费用。** 用量与费用会列出有调用记录的成员数。每次已记录的调用在组内只计一次。没有调用记录的子成员显示暂无估算。当前组的会话历史和所选时段的账本分别标明来源。
- **查模型参数和配额。** 在模型与配额中展开**模型信息**，再点模型名称，可查看上限与参考价格，也可同时打开多个模型对照。选择**按剩余较少的窗口**后，插件比较 5 小时和每周窗口，直接显示例如**每周配额剩余 71%**。
- **找更新和积分设置。** 打开设置，首项即为**版本与更新**，关于页也可直达。在概览点**设置积分到期日**，会打开模型与配额并定位到当前账号的每月到期日输入框。[中文发布说明](docs/releases/1.18.0.md#中文)

---

*For **v1.17.11 through v1.0.0** (3-platform badged persistent CDP launchers, Top Layer 4-view popovers, Windows WCO fixes, idle-backoff & ETag caching, 52-week multi-source Calendar, App Sidecar debut, Orchestrator attribution, and IDE history), see [docs/CHANGELOG_ARCHIVE.md](docs/CHANGELOG_ARCHIVE.md).*

# Changelog Archive / 历史变更日志归档

> [Current changelog](../CHANGELOG.md) · [1.18.5](releases/1.18.5.md) · [1.18.4 and earlier](#1184-english)
>
> The first entry preserves the original v2 draft for reference. Use the [current guide](magpie-upgrade-v2/USAGE-REDESIGN.md) for implementation and acceptance.
>
> 首段保留 v2 早期方案，供追溯设计变化。实际入口、功能和验收以当前指南为准。下方保留 1.18.4 及更早版本的完整条目。

## 2026-12-09 · v2.0.0 planning draft / 早期方案（未发布）

### English

- **7-Tab + 3-Drawer Dashboard & SANROKstudio 8-State Design System:** Expands the shared App Sidecar (`AUX_PANE` `360px` & `SIDEBAR` wide) and IDE VSIX panel to **Overview · Requests · Sessions · Context · Usage & Cost · Quotas · Settings** + topbar **`ⓘ About`** with keyed 4-second incremental DOM patching (preserving CJK IME, focus, scroll, drafts, and non-modal `<aside id="acmPersistentDrawerRoot">`) and all 18 legacy tab aliases (`186` route spellings). Introduces 42-token `宣纸 Paper (#EDEAE4)` · `松烟 Ink (#1F2829)` · `Light` · `Dark` + High Contrast themes × 12 opaque `acm-pat-*` colorblind-safe SVG `<pattern>`s, `0ms` opposite-polarity cuts, a 56-key Plain (`词元/秒`) ↔ Technical (`tok/s`) glossary, 17 dual-layer `?` explain cards, and 1-click Takeaway CTAs.
- **Context Anatomy (`Tab 4`), Resumable `16 MiB`/tick Transcript Scanner & `ctxtext` Secret Scrubber:** Reconciles `7+1` context partitions across a 2-level `share^0.35` Squarified Treemap ↔ exact `400`-cell Hamilton Waffle, 4-facet weighted Health Ring, `slug` + `realpath` deduplicated skill frontmatter sizer, `0.45..0.92 × compactionLimit` Space-Saving Simulator (`Off/32K/16K/8K/4K` tool trim + conditional Claude `5m vs 1h`), and Drawer 3 (`ctxtext-inspector.ts` stateful 18-category pre-pagination secret scrubber, 6-field `mcp_config.json` structural summary, `<= 20,000`-unit grapheme-safe chunks, and `<= 256 KiB` transient image preview).
- **Virtualized Requests (`Tab 2` + Waterfall Drawer 1) & Fork-Deduplicated Swarm Sessions (`Tab 3` + Turn Drawer 2):** Retires legacy `activity-panel.ts` HTML builders in favor of a `>= 2,500`-row virtualized Request ledger (`<= 60` mounted DOM rows), 7-metric Bar / Fritsch-Carlson Line chart, Top-7 leaderboard, full-set OWASP-hardened CSV export (`escapeCsvCell`), and conserved 5-stage Waterfall Drawer 1 (`thinkingMsEst + decodeMsEst === totalStreamingMs`). Upgrades **Sessions** with depth-16 fork-prefix-deduplicated Swarm `Roll-up ↔ Self` trees (keeping single-window Context `%` and `'killed'` worker history), 1:1 turn-`k` staircase sparklines (`↓` compaction & `↺` rewind), Turn `k / N` Drawer 2, and a 6-KPI + 4-card **Activity Bento** (`7×24` matrix, 6-bin depth histogram, top skills, 9-category Tool Mix + 16-week trend).
- **Empirical Cache, Pool-Weighted Quotas (`Tab 6`), `371`-Day Heatmap (`Tab 5`) & Nano Banana 3 (`M470`):** Adds **Nano Banana 3** (`gemini-nano-banana-3` / `MODEL_PLACEHOLDER_M470`, `131,072` context / `65,536` max output, isolated `image:MODEL_PLACEHOLDER_M470` pool, Sidecar `applyModelCatalogSync` parity, and `#gemini-nano-banana-3` pricing reference) alongside Gemini 4 and dated `2026-10-07` Claude Opus/Sonnet 5.5 `cacheWrite5m`/`1h` (`$5/$8` & `$2.50/$4`) tariffs; implements the 32-case empirical cache engine, `Remaining First` Quotas (`1× API-$ ↔ Pool-Baseline Neon 1× Eqv` with `Carbon/Argon w=3` & `7d = 4.0× 5h`, float-tolerant `L1 >= 0.15 - 1e-9`, `60m` `7d` grace, 7-state strict-precedence OLS incl. `reset_time_unknown`, `±5%` pace deadband, untouched `100%` pool preservation), and a `53–54`-column `371`-day Monday-aligned quartile heatmap with 3-field DST offset splitting across 10 currencies.
- **5 Ambient Surfaces (A1–A5), Zero-PII `telemetry-v2/` Storage & Antigravity ToS Clause 6 Hardening:** Upgrades A1 App TopBar (`< 1,843 B` envelope, `<= 640 B` `'bridge'|'inert'` fallback, 5-tab Popover incl. `'cost'`, `409 StaleMemberHandle` guard), A2 `26/28/30/32px` 7-arc Composer Ring (`>= 9px`), A3 IDE Status Bar + 8-state Base64 SVG Hover (`2,400 / 3,200 / 5,200` atomic caps + 7-tab footer), A4 zero-CDP 6-chip `#nativeHudHost`, and A5 pure-stdin `agy-statusline.mjs` (`--show-cache`, `--quota-mode`, `--lang`, `--privacy-mask`, OSC-8 strip, 2-col grapheme width). Moves heavy state into generation-addressed `telemetry-v2/` shards (`state-v1.json <= 1.5 MB`, lossless v1 migration, `acct-<hmac>` zero-plaintext-email storage, `_rawResponse` dropped, 3-tier read-only SQLite, `pendingLaunchNonces` per-panel session isolation, zero-subprocess `shared-rpc-lease.json` with `>=60s`/`>=180s` floors and `0 RPC/min` idle sleep, 4-path Global Rules `EBLANKSAVE`/`ECONFLICT` guards, and 10-rule AST/bundle ToS audit gate).

[Release notes](releases/2.0.0.md)

<a id="200-中文"></a>

### 中文

- **7 主标签 + 3 常驻抽屉工作台与 SANROKstudio 8 态设计系统：** App Sidecar（`AUX_PANE` `360px` 与 `SIDEBAR` 宽屏）及 IDE VSIX 统一升级为**概览 · 请求 · 会话 · 上下文 · 用量与费用 · 配额 · 设置** + 顶栏 **`ⓘ 关于`**，采用 4 秒增量键值 DOM 刷新（不打断中文输入法、焦点、滚动、草稿与非模态 `<aside id="acmPersistentDrawerRoot">`）并兼容全部 18 个历史别名（`186` 种路由拼写）。新增 42 变量 `宣纸 Paper (#EDEAE4)` · `松烟 Ink (#1F2829)` · `浅色` · `深色` + 高对比度主题 × 12 种不透明 `acm-pat-*` 色盲安全矢量 `<pattern>`、跨极性 `0ms` 无闪烁切换、56 键通俗（`词元/秒`）↔ 术语（`tok/s`）双语词表、17 张双层 `?` 解释卡与一键结论引导横幅。
- **上下文空间解剖（标签 4）、可恢复 `16 MiB`/拍轨迹扫描与 `ctxtext` 预脱敏检查：** 将 `7+1` 上下文分区统一投影至双层 `share^0.35` 树图 ↔ 精确 `400` 格最大余额华夫图、四维加权健康度环、`slug` + `realpath` 去重技能前言计量器、压缩线锚定瘦身模拟器（`0.45..0.92 × compactionLimit`、`Off/32K/16K/8K/4K` 工具裁剪及条件触发 Claude `5m vs 1h` 对比）以及抽屉 3（`ctxtext-inspector.ts` 分页前 18 类流式密钥脱敏、6 字段 `mcp_config.json` 结构化摘要、`<= 20,000` 字素安全切片与 `<= 256 KiB` 瞬态图片预览）。
- **虚拟化请求账本（标签 2 + 瀑布流抽屉 1）与分支去重 Swarm 会话树（标签 3 + 逐轮抽屉 2）：** 退役旧版 `activity-panel.ts` 重型 HTML 构建器，升级为 `>= 2,500` 行虚拟化请求表（挂载 DOM `<= 60` 行）、7 指标柱状/单调三次曲线图、Top-7 排行榜、全集 OWASP 防注入 CSV 导出（`escapeCsvCell`）与守恒五段耗时瀑布流抽屉 1（`thinkingMsEst + decodeMsEst === totalStreamingMs`）。**会话**页升级为 16 层分支前缀去重的 Swarm `汇总 ↔ 自身` 树（保留已终止成员历史与单窗口上下文 `%`）、1:1 逐轮阶梯迷你图（标注 `↓` 压缩与 `↺` 回退）、`Turn k / N` 轨迹抽屉 2 以及 6 指标 + 4 卡片 **Activity Bento**（`7×24` 热力矩阵、6 档深度分布、高频技能与 9 类工具分布 + 16 周演化）。
- **实证缓存、池权重配额（标签 6）、`371` 天热力图（标签 5）与 Nano Banana 3（`M470`）：** 率先注册 **Nano Banana 3**（`gemini-nano-banana-3` / `MODEL_PLACEHOLDER_M470`，`131,072` 上下文 / `65,536` 最大输出、独立 `image:MODEL_PLACEHOLDER_M470` 配额键、Sidecar `applyModelCatalogSync` 思考能力同步修复及 `#gemini-nano-banana-3` 官方定价锚点），补齐 `2026-10-07` Claude Opus/Sonnet 5.5 分期 `cacheWrite5m`/`1h`（`$5/$8` 与 `$2.50/$4`）费率；实现 32 态实证缓存引擎、默认**剩余优先**配额页（`1× API-$ ↔ 池基准 Neon 1× 等效`、`Carbon/Argon w=3`、`7d = 4.0× 5h`、浮点容差 `L1 >= 0.15 - 1e-9`、`60m` 周窗口宽限、含 `reset_time_unknown` 的 7 态严格序 OLS、`±5%` 步速死区与 `100%` 满配额桶保留）及 `53–54` 列 `371` 天周一对齐四分位热力图（含夏令时三字段切分与 10 币种对账）。
- **5 大常驻表面（A1–A5）、零明文 PII `telemetry-v2/` 分片存储与 Antigravity ToS 第 6 条加固：** 全面升级 A1 App 顶栏（`< 1,843 B` 整包预算、`<= 640 B` `'bridge'|'inert'` 紧凑降级、含 `'cost'` 的 5 标签浮层、`409 StaleMemberHandle` 代际校验）、A2 `26/28/30/32px` 7 弧段输入框双环（中心字号 `>= 9px`）、A3 IDE 状态栏 + 8 态 Base64 SVG 悬停卡（`2,400 / 3,200 / 5,200` 三级原子预算与 7 标签底栏）、A4 零 CDP 6 胶囊 `#nativeHudHost` 与 A5 纯 stdin `agy-statusline.mjs`（新增 `--show-cache`、`--quota-mode`、`--lang`、`--privacy-mask`、OSC-8 剥离与双阶段 `Intl.Segmenter` 双宽字素测量）。引入代际分片 `telemetry-v2/`（`state-v1.json <= 1.5 MB`、无损 v1 迁移、磁盘全链路 `acct-<hmac>` 零明文邮箱、丢弃 `_rawResponse`、三级跨平台只读 SQLite、`pendingLaunchNonces` 单面板单次会话绑定、零子进程 `shared-rpc-lease.json` 跨进程租约与无消费方 `0 RPC/min` 休眠、四路径全局规则空保存/`mtime` 冲突守卫及 10 规则 AST/产物 ToS 门禁）。

[中文发布说明](releases/2.0.0.md#中文)

<a id="1184-english"></a>

## [1.18.4] - 2026-12-04

### English

- **Passive 5h & Weekly Implied Quota Cap Estimation (`Est. API-Eqv Cap`):** Estimates each shared pool's API-equivalent capacity and remaining/used value from local token rates and IEEE-754 `RetrieveUserQuotaSummary` float burn (`>=1%` preliminary, `>=5%` calibrated, with automatic historical-median and pinned-baseline fallback at `100%`), guarded against `100%` plateaus, `0%` AI Credit overages, offline/multi-device drops, and BYOK/unpriced calls. Includes 1-click **Pin / Unpin Baseline**, cache/model **Workload Mix Shift** attribution, 10-currency + custom FX + privacy mask support, and optional `~$` readouts across Overview, Models & Quotas (**Cycle Quota History**), Usage & Cost (**Plan ROI**), Account Popover, `/context`, Native HUD (`showQuotaValue`), CDP Overlays, IDE Status Bar (`statusBar.showQuotaValue`), and `agy-statusline.mjs` (`--show-quota-value`).
- **Official `agy usage --json` (`agy >= 1.5.23`) Integration:** Shared camelCase/snake_case quota parser, non-blocking low-frequency (`>=5m`) automatic fallback when no Language Server quota summary is reachable, and 1-click **Calibrate via `agy usage`** (`10s` cooldown) with email-less `unverified_cli` estimator isolation and read-only display fallback.
- **Multi-Step Tool-Use Ledger Fix ([Issue #89](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/89)):** Replaced bare `executionId` deduplication across `GMTracker`, `DailyLedger`, `DailyStore`, `DurableState` 3-way merge, and `CliUsageScanner` (`.db`/`.jsonl`) with step-anchor keys (`exec:<id>|step:<minStep>`) and zero-double-count `v1.18.3 -> v1.18.4` upgrade migration so Today's Ledger, Recorded Local Total, Today/Cumulative Cost, Subscription Plan ROI, and Calendar count every step call accurately.
- **Call-Log Reset Archival, Friendly Model Names & Full Timestamps:** Fixed 7-day subagent call leaks after pool resets (`M530` `gemini-4-hydrogen-tiered-high` `/teamwork` calls, restored `lifetimeCalls` baselines, and undated call bounds), normalized raw `responseModel` slugs across Recent Model Calls / Sessions / Status Bar, expanded catalog specs (`M50`, `M198`, `M530`/`M531`, `M578`, `M322`, `GEMINI_2_5_FLASH*`, `claude-opus-4-6`, `gpt-oss-120b`), standardized timestamps to `YYYY-MM-DD HH:mm:ss`, and added the **Current Cycle / Today** vs **All Retained History** scope toggle.

[Release notes](releases/1.18.4.md)

<a id="1184-中文"></a>

### 中文

- **被动 5 小时与每周估算 API 等效配额（`估算 API 等效配额`）：** 基于本地 Token 参考单价与 `RetrieveUserQuotaSummary` IEEE-754 浮点配额消耗被动推算共享配额池总等效配额与剩余/已用价值（已用 `>=1%` 显示初步估算、`>=5%` 显示当前周期实测，`100%` 未消耗时自动回退滚动历史中位数或固定基线），内置 `100%` 平台期、`0%` 超量积分冻结、离线/多设备扣减与 BYOK/未定价调用守卫。支持一键**固定 / 取消固定基线**、缓存与模型**调用结构变化**归因、10 币种 + 自定义汇率 + 隐私遮罩，覆盖概览、模型与配额（可折叠**配额周期历史记录**）、用量与费用（**套餐回本对比**）、顶栏账号浮层、`/context` 报告、原生 HUD（`showQuotaValue`）、CDP 悬浮层、IDE 状态栏（`statusBar.showQuotaValue`）及 `agy-statusline.mjs`（`--show-quota-value`）。
- **官方 `agy usage --json`（`agy >= 1.5.23`）集成：** 共享驼峰/下划线配额解析器，在语言服务器配额不可达时提供非阻塞低频（`>=5m`）自动兜底，并支持 `10s` 冷却的一键**通过 `agy usage` 校准配额**、无邮箱读数 `unverified_cli` 隔离与只读回退展示。
- **多步工具调用账本漏计修复（[Issue #89](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/89)）：** 将 `GMTracker`、`DailyLedger`、`DailyStore`、`DurableState` 三方合并与 `CliUsageScanner`（`.db`/`.jsonl`）的去重键升级为步骤锚点键（`exec:<id>|step:<minStep>`），配合 `v1.18.3 -> v1.18.4` 零重复计数平滑迁移，确保今日账本、本地已记录总计、今日/累计费用、套餐回本与日历完整统计多步调用。
- **模型调用 7 天残留修复、友好模型名与完整时间戳：** 修复目录专属模型（如 `M530` `/teamwork` 子智能体调用）、恢复态 `lifetimeCalls` 基线与无日期调用边界在配额重置后的残留问题；统一将原始 `responseModel` 标识归一化为友好名称并补齐 `M50`、`M198`、`M530`/`M531`、`M578`、`M322`、`GEMINI_2_5_FLASH*`、`claude-opus-4-6`、`gpt-oss-120b` 目录规格；全局时间戳统一为 `YYYY-MM-DD HH:mm:ss`（窄栏双行自适应），并新增**当前周期 / 今日**与**全部留存记录**范围切换。

[中文发布说明](releases/1.18.4.md#中文)

## [1.18.3] - 2026-11-30

### English

- Recent Activity requests new steps with an overlap. If a large conversation exceeds the RPC response limit, the monitor can resume from a smaller tail without renumbering steps. Thanks to @orangeezhu for reporting the stall and contributing a late-discovery regression case. [Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86) · [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)
- The Global Rules editor recognizes `AGENTS.md` and `GEMINI.md` in both `~/.gemini/config/` and `~/.gemini/`. It edits the displayed file and requires a reload if the selected path changes before save. Thanks to @gitstq for the four-path detection proposal. [PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)
- Overview, Models & Quotas and the IDE status bar now show the host's shared quotas even when the model picker is empty or incomplete. The status bar and Overview prefer live pool readings over older model-level values.
- Fixed a Windows build failure where the bundler treated drive-letter and UNC entry paths as external packages. Runtime dependency checks still apply to imports.

[Release notes](releases/1.18.3.md)

<a id="1183-中文"></a>

### 中文

- 「最近操作」增量读取新步骤，并回读少量旧步骤以更新状态。长会话超过 RPC 响应上限时，可缩小窗口从尾部恢复，保留原始步骤编号。感谢 @orangeezhu 报告停更问题，并补充预热后首次发现长会话的回归场景。[Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86) · [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)
- 全局规则编辑器可识别 `~/.gemini/config/` 和 `~/.gemini/` 中的 `AGENTS.md`、`GEMINI.md`。编辑器只写入卡片显示的文件，保存前如果路径发生变化，会要求重新加载。感谢 @gitstq 提出四路径探测方案。[PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)
- 即使模型列表为空或不完整，概览、模型与配额页和 IDE 状态栏也会显示宿主已上报的共享配额。状态栏与概览优先显示共享配额的实时读数，而不是模型列表中的旧值。
- 修复 Windows 构建时将盘符及 UNC 入口路径误判为外部 npm 包的问题；实际导入仍执行运行时依赖检查。

[中文发布说明](releases/1.18.3.md#中文)

## [1.18.2] - 2026-11-29

### English

- **Models & Quotas** shows the shared model quota once in the App and IDE. The account section links to it instead of repeating the cards; AI credits and the monthly expiry reminder remain separate. [Release notes](releases/1.18.2.md)

<a id="1182-中文"></a>

### 中文

- App 和 IDE 的**模型与配额**页只显示一组共享配额卡。账号区通过「查看上方模型配额」跳回配额，保留独立的 AI 积分和每月到期提醒。[中文发布说明](releases/1.18.2.md#中文)

## [1.18.1] - 2026-11-28

### English

- After a full compaction, Overview shows an estimate until the next planner measurement arrives. A missing estimate is displayed as unavailable. Delayed calls, branch changes and manual refresh can update an idle session.
- Model Calls can recover missing worker timestamps from matching planner steps. Recent worker calls appear in chronological order while the root stays selected.
- Usage & Cost uses retained model usage and call dates for settlements. Strict pricing excludes inherited mapped costs for unpriced Orchestrator calls. The App and IDE use the same ledger day for historical rates.
- Fixed Node detection in a fresh PowerShell session and local installation from paths containing spaces.
- Added English and Chinese walkthroughs, light-theme galleries and Chinese guides. [Release notes](releases/1.18.1.md)

<a id="1181-中文"></a>

### 中文

- 完整压缩后，概览先显示估算值。如果缺少估算依据则显示暂不可用。下一次主模型测量到达后切回实测。空闲会话也能在调用迟到、分支变化或手动刷新后更新。
- 模型调用页可从匹配的步骤补齐子智能体调用时间，使近期记录按时间排序，同时保持主会话选中。
- 用量与费用页按各模型的实际用量和保留的调用时间计算结算金额。严格模式会排除未定价 Orchestrator 调用遗留的映射费用。App 与 IDE 按同一账本日期选取历史费率。
- 修复 PowerShell 在新进程中误报找不到 Node，以及带空格路径的本地安装问题。
- 更新中英文演示视频和浅色截图库，补充中文指南。[中文发布说明](releases/1.18.1.md#中文)

## [1.18.0] - 2026-11-28

### English

- **Inspect a swarm member.** In Overview or Sessions, expand **Member details** to see the member’s last reported state and available measurements. Choose **Open member overview** to read that member directly. **Back to Main** returns to the root. The App and IDE also show members missing from the host’s public session list when a local swarm manifest identifies them.
- **Read the group estimate.** Usage & Cost shows how many members have call records. Each recorded call counts once toward its group. A worker with no recorded calls has no estimate. The current group’s session history and the ledger for the selected period have separate labels.
- **Find model limits and quota.** Expand **Model Info** under Models & Quotas, then a model name to see its limits and reference rates. Open multiple models to compare them. **Lower remaining quota** selects between the 5-hour and weekly windows. The reading names the selected window, for example **Weekly quota remaining 71%**.
- **Find updates and credit settings.** **Version & Updates** is first in Settings. About links directly there. **Set credits expiry day** in Overview opens Models & Quotas and focuses the monthly expiry field for the current account. [Release notes](releases/1.18.0.md)

<a id="1180-中文"></a>

### 中文

- **查看子成员。** 在概览或会话展开**成员详情**，先看成员最近上报的状态和已有读数。点**在概览中查看**会直接读取该成员，点**返回主会话**可回到根会话。即使宿主会话列表省略了某个成员，App 和 IDE 也能列出本地成员清单中已有的记录。
- **核对整组费用。** 用量与费用会列出有调用记录的成员数。每次已记录的调用在组内只计一次。没有调用记录的子成员显示暂无估算。当前组的会话历史和所选时段的账本分别标明来源。
- **查模型参数和配额。** 在模型与配额中展开**模型信息**，再点模型名称，可查看上限与参考价格，也可同时打开多个模型对照。选择**按剩余较少的窗口**后，插件比较 5 小时和每周窗口，直接显示例如**每周配额剩余 71%**。
- **找更新和积分设置。** 打开设置，首项即为**版本与更新**，关于页也可直达。在概览点**设置积分到期日**，会打开模型与配额并定位到当前账号的每月到期日输入框。[中文发布说明](releases/1.18.0.md#中文)

---

## [1.17.11] - 2026-11-27

### English

- **Three-Platform Zero-Patch Persistent CDP Launcher Upgrade, `CDP` Icon Badges & Pinning Guides (`src/app/cdp-launcher.ts`, `src/app/cdp-injector.ts`, `scripts/install-app-plugin.mjs`):**
  - **macOS `/Applications` priority, stale cleanup & native `CDP` badge:** Prefers writable `/Applications/Antigravity (CDP).app` (automatically falling back to `~/Applications/Antigravity (CDP).app`), cleans up any stale copy in the alternate directory safely (`basename === 'Antigravity (CDP).app'`), inspects & removes across both directories, composites a zero-dependency `CDP` corner badge onto the copied icon via JXA AppKit + `sips` + `iconutil` (silently falling back to raw `icon.icns`), and documents Finder-drag Dock pinning (warning against clicking *Keep in Dock* on the running `Antigravity` icon).
  - **Windows OneDrive-aware Desktop, direct `.lnk` shortcuts & `CDP` `.ico` badge:** Resolves Desktop via UTF-8 PowerShell `[Environment]::GetFolderPath('Desktop')`, points Desktop & Start Menu `.lnk` shortcuts directly at `Antigravity.exe` with `--remote-debugging-port=0` and `WindowStyle=1` (native Pin to Taskbar, zero CMD flash), removes legacy `launch-antigravity-cdp.cmd`, and generates a `.NET System.Drawing` PNG-embedded `.ico` with a `CDP` badge (falling back to `Antigravity.exe,0`).
  - **Linux Snap/AppImage process detection, non-killing conflict notice & `CDP` SVG badge:** Detects running Antigravity across standard binary, Snap, and AppImage via `ps | awk` while excluding `antigravity-cdp`/helpers/`language_server`/crashpad/IDE, shows a non-killing conflict notice (`zenity` → `kdialog` → `notify-send` → `stderr`), generates `~/.local/share/icons/hicolor/scalable/apps/antigravity-cdp.svg` (removed on uninstall), sets `StartupWMClass=Antigravity` with Ubuntu Dock guidance, and refreshes the desktop database via best-effort `update-desktop-database`. Full 100% parity between `src/app/cdp-launcher.ts` and `scripts/install-app-plugin.mjs`.
- **Fixed Cross-Session Context Usage Jumps (`54% → 9%` Flicker), Swarm Worker Isolation & Hub `focusConversation` Hook (`src/conversation-selector.ts`, `src/tracker.ts`, `src/app/host-bridge.ts`, `src/app/sidecar-runtime.ts`, `src/app/sidecar-server.ts`, `src/app/sidecar-types.ts`, `src/app/cdp-injector.ts`, `src/app/cdp-overlay-assets.ts`):**
  - **Clean `0%` brand-new conversation startup:** Introduced `hostPending` (gated strictly to live UI/CDP/query focus, never static startup `ANTIGRAVITY_CONVERSATION_ID`), `hostNewConversationPending`, `deletedConversationIds`, and `newlyCreatedIds` tracking so starting a brand-new conversation renders clean `0%` / `0 tokens` instead of briefly flashing an older/background `54%` session; `processSteps([])` returns `contextUsed: 0` (eliminating phantom `10_000` overhead), and `getAllTrajectories()` falls back to `createdTime` when `lastModifiedTime` is empty.
  - **Swarm worker / subagent isolation & auto-follow preemption guard:** Extended `getAllTrajectories()` metadata extraction, `extractLinkedSubagentIds()` (`CORTEX_STEP_TYPE_SWARM` / `SPAWN_SUBAGENT` / `INVOKE_SUBAGENT`), and `isSubagentTrajectory()` `.gemini/antigravity/worktrees/.../swarm-*` worktree/branch detection (keeping Swarm coordinators as main conversations) so concurrent Swarm workers and background `lastModifiedTime` bumps never hijack an active/new main conversation in default `auto_follow` mode.
  - **Atomic telemetry refresh & live Hub focus sync (`focusConversation`):** Added a monotonic `telemetryRefreshSeq` epoch in `refreshActiveConversationTelemetry()` to commit `currentUsage`, `contextBreakdown`, `turnDiagnostics`, and raw step caches atomically (plus strict `cascadeId` matching in `buildCdpOverlayPayload()` and `computeLiveCostSnapshot()`); updated `host-bridge.ts` to react immediately to `window.sidecar.conversationId` changes/clears; and wired Trusted-Types-safe `detectHubConversationFocus()` + deduplicated `syncHubConversationFocus()` over the validated `focusConversation` loopback bridge action (`POST /api/overlay/action`, `CDP_OVERLAY_SCRIPT_VERSION = '1.17.11'`).
- **Unified Body-Level Adaptive Rich Popover Engine (`#acmRichTipPopover` — `src/webview-document.ts`, `src/webview-script.ts`, `src/webview-editorial-styles.ts`, `src/webview-styles.ts`):**
  - Mounted a single body-level `#acmRichTipPopover` (`position: fixed; z-index: 950`, max `300×340px` scrollable) supporting `[data-tip-body]`, `[data-tip-html-id]` (`<template>` cloning), `[data-popover-key]`, `[data-tip-title]`, `[data-tip-meta]`, `.rich-tip-disabled-wrap`, and legacy `[data-tooltip]` fallback while neutralizing clipped CSS `[data-tooltip]::after` rules and suppressing native browser `title` double-tooltips.
  - Added CSS `zoom` (`zoomLevel / 100`, `80%–150%`) coordinate scaling, top/bottom auto-flip (zero topbar `y=0` clipping), `320px` `AUX_PANE` clamping, 180ms hover grace timer cancelled on popover entry, click/`Enter`/`Space` pin + `×`/outside/`Esc` dismiss, nested button guards, `switchTab` dismiss, and flicker-free 5s `applyIncrementalUpdate` re-anchoring by `data-popover-key`.
- **Context Breakdown Overhaul (`src/context-breakdown.ts`, `src/webview-overview-tab.ts`, `src/webview-editorial-styles.ts`, `src/webview-script.ts`):**
  - Added per-category Top 3 `topItems` (extracted before global `MAX_LARGEST_ITEMS = 5`), bilingual `descEn`/`descZh`/`tipEn`/`tipZh` for all 9 categories + `CONTEXT_FREE_SPACE_META`, and a calibrated 9-category 4-theme palette (Dark, Light, High-Contrast Dark, and fixed High-Contrast Light / `forced-colors`).
  - Added hover quick popovers + click-lock inline diagnostic drawer (`#ctxSelectedDrawer` backed by `<template data-ctx-drawer-cat="...">` showing Top 3 items & optimization advice, surviving 5s incremental refreshes), responsive `10×10` dot matrix at `<=420px`, and aligned Native HUD context danger threshold to `>=80%`.
- **Full 8-Tab, Topbar/Native HUD, Account Popover & CDP Overlay Terminology Unification & UX Fixes (`src/webview-overview-tab.ts`, `src/activity-panel.ts`, `src/orchestrator-attribution.ts`, `src/pricing-panel.ts`, `src/webview-chat-history-tab.ts`, `src/webview-models-tab.ts`, `src/webview-profile-tab.ts`, `src/webview-calendar-tab.ts`, `src/webview-settings-tab.ts`, `src/webview-about-tab.ts`, `src/tooltip-budget.ts`, `src/i18n-core.ts`, `src/app/cdp-overlay-assets.ts`):**
  - Unified EN/ZH/Bilingual terminology (`自动压缩上限`, `原生窗口上限`, `编排设置`, `账号`, `子智能体`, `热缓存（已命中）`, `正文速度`, `侧边插件 (Sidecar)`, `本地服务`), removed raw internal `M537/M667/M681/M669` codes from user-facing Cost/Overview/Settings copy, and added a default-collapsed Overview glossary (`#overview-glossary`) plus two-layer plain-language popovers across every tab, Topbar button, Native HUD chip, Account Popover, and CDP overlay.
  - Clarified **`200k Tier`** (standard API long-context reference tier; **not** an extra Antigravity subscription charge or hard cutoff) and server-side **Prompt Cache** (`Warm ≥70%` / `Partial 10%–70%` / `Cold <10%`) across Overview, Native HUD, GM Data, and CDP overlays; fixed unreachable CDP watermark ticks (`.acm-watermark-tick` & `.acm-qp-watermark-tick` with `pointer-events: auto`, 10px hit target, keyboard focus & edge-clamped Shadow DOM tooltips) and interactive Turn Cache pill tooltips.
  - Fixed tab-specific UX bugs: GM Data focusable timeline `?` legend, error details on `.rc-status.is-err`, and visible `.acct-quota-pct` in Account Popover; Sessions `.rich-tip-disabled-wrap` disabled-button explanations; Models unified 3-limit labels & `mappedBaseLabel` tips; Profile `.model-tag-badge` surfacing `config.tagDescription`; Calendar migrating all heatmap/month/bar/chip tooltips off broken `[data-tooltip]`/`title=` and labeling `.cal-chip-credits`; Settings & About surfacing `updateStatus.error` and CDP diagnostics on rich-tip pills, reconciling standalone CLI non-support vs Calendar CLI logs, and clarifying plain-language CDP/Dock guides.
- **Regression Suite & Release Validation:** Added 4 new comprehensive test suites (`tests/context-jump-regression.test.ts`, `tests/rich-tip-popover-and-ctx.test.ts`, `tests/tabs-data-ux-tooltips.test.ts`, `tests/tabs-meta-ux-tooltips.test.ts`) and expanded CDP launcher/injector/overlay suites (**88/88 test files, 1,600/1,600 tests** passing, 0 TypeScript errors) plus `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.11 release notes and validation](docs/releases/1.17.11.md).

### 中文

- **三平台零魔改持久化 CDP 启动器升级、`CDP` 图标角标与固定防坑指引（`src/app/cdp-launcher.ts`、`src/app/cdp-injector.ts`、`scripts/install-app-plugin.mjs`）：**
  - **macOS 优先 `/Applications`、旧副本自动清理与原生 `CDP` 图标角标：** 优先写入可写的 `/Applications/Antigravity (CDP).app`（无权限时自动回退至 `~/Applications/Antigravity (CDP).app`），安全清理另一目录的旧副本（严格校验 `basename === 'Antigravity (CDP).app'`），支持双目录检测与卸载；通过零依赖 JXA AppKit + `sips` + `iconutil` 在原生图标右下角合成醒目 `CDP` 角标（失败时静默回退原 `icon.icns`）；明确提示从访达拖入程序坞（严禁对运行中的原图标点「在程序坞中保留」）。
  - **Windows OneDrive 感知桌面、直连 `.lnk` 快捷方式与 `CDP` `.ico` 图标：** 通过 UTF-8 PowerShell `[Environment]::GetFolderPath('Desktop')` 定位桌面，桌面与开始菜单 `.lnk` 直接指向 `Antigravity.exe` 并附带 `--remote-debugging-port=0` 与 `WindowStyle=1`（支持原生固定到任务栏、彻底消除 CMD 黑框闪烁），自动清理旧版 `launch-antigravity-cdp.cmd`，并经 `.NET System.Drawing` 生成含 `CDP` 角标的 PNG 内嵌 `.ico`（失败时回退 `Antigravity.exe,0`）。
  - **Linux Snap/AppImage 进程识别、非强杀冲突提示与 `CDP` SVG 图标：** 使用 `ps | awk` 覆盖标准安装、Snap 与 AppImage（精准排除 `antigravity-cdp`/子进程/`language_server`/crashpad/IDE），运行冲突时按 `zenity` → `kdialog` → `notify-send` → `stderr` 优雅提示而不强杀；生成 `~/.local/share/icons/hicolor/scalable/apps/antigravity-cdp.svg`（卸载时同步清理），配置 `StartupWMClass=Antigravity` 与 Ubuntu Dock 固定指引并自动尝试 `update-desktop-database`；`src/app/cdp-launcher.ts` 与 `scripts/install-app-plugin.mjs` 保持 100% 行为一致。
- **彻底修复跨会话上下文用量跳变（新对话启动 `54% → 9%` 闪烁）、蜂群子智能体隔离与 Hub `focusConversation` 聚焦同步（`src/conversation-selector.ts`、`src/tracker.ts`、`src/app/host-bridge.ts`、`src/app/sidecar-runtime.ts`、`src/app/sidecar-server.ts`、`src/app/sidecar-types.ts`、`src/app/cdp-injector.ts`、`src/app/cdp-overlay-assets.ts`）：**
  - **新建对话纯净 `0%` 起步：** 引入 `hostPending`（严格限定实时 UI/CDP/query 聚焦，绝不受启动静态 `ANTIGRAVITY_CONVERSATION_ID` 污染）、`hostNewConversationPending`、`deletedConversationIds` 与 `newlyCreatedIds` 追踪，新会话在首步落盘前始终纯净显示 `0%` / `0 tokens` 而不再闪现旧会话或后台的 `54%`；`processSteps([])` 返回 `contextUsed: 0`（消除幽灵 `10_000` 占位），`getAllTrajectories()` 在 `lastModifiedTime` 为空时回退 `createdTime` 排序。
  - **蜂群（Swarm）工作节点识别与自动跟随防抢占：** 扩展 `getAllTrajectories()` 元数据解析、`extractLinkedSubagentIds()`（覆盖 `CORTEX_STEP_TYPE_SWARM` / `SPAWN_SUBAGENT` / `INVOKE_SUBAGENT`）与 `isSubagentTrajectory()` 的 `.gemini/antigravity/worktrees/.../swarm-*` 工作树/分支识别（同时保留蜂群 coordinator 为主会话），彻底杜绝默认 `auto_follow` 模式下并发子智能体或旧会话后台修改时间抖动抢占当前主对话。
  - **原子化遥测提交与 Hub 实时焦点同步（`focusConversation`）：** 在 `refreshActiveConversationTelemetry()` 中增加单调递增 `telemetryRefreshSeq` 代际守卫，原子提交 `currentUsage`、`contextBreakdown`、`turnDiagnostics` 与步骤缓存（并在 `buildCdpOverlayPayload()` 与 `computeLiveCostSnapshot()` 强制校验 `cascadeId` 一致）；`host-bridge.ts` 实时响应 `window.sidecar.conversationId` 切换与清空；CDP 悬浮层内置严格 Trusted-Types 安全的 `detectHubConversationFocus()` + 去重 `syncHubConversationFocus()`，通过经鉴权的 `focusConversation` 回环桥接命令实时同步（`POST /api/overlay/action`，`CDP_OVERLAY_SCRIPT_VERSION = '1.17.11'`）。
- **统一挂载于 `document.body` 的自适应富文本提示引擎（`#acmRichTipPopover` — `src/webview-document.ts`、`src/webview-script.ts`、`src/webview-editorial-styles.ts`、`src/webview-styles.ts`）：**
  - 在 `document.body` 挂载全局单例 `#acmRichTipPopover`（`position: fixed; z-index: 950`，最大 `300×340px` 可滚动），统一承接 `[data-tip-body]`、`[data-tip-html-id]`（`<template>` 克隆）、`[data-popover-key]`、`[data-tip-title]`、`[data-tip-meta]`、`.rich-tip-disabled-wrap` 与旧 `[data-tooltip]` 回退，全面退役易被裁切的纯 CSS `[data-tooltip]::after` 规则并屏蔽浏览器原生 `title` 重复浮窗。
  - 支持 CSS `zoom`（`80%–150%`）坐标换算、顶栏 `y=0` 自动上下翻转、`320px` `AUX_PANE` 窄侧栏边缘夹紧、180ms 移入宽限计时器、点击/`Enter`/`Space` 锁定与 `×`/点外/`Esc` 关闭、嵌套按钮防穿透、切页自动收起，以及 5 秒 `applyIncrementalUpdate` 刷新期间按 `data-popover-key` 零闪烁重锚。
- **上下文构成（Context Breakdown）交互与四主题色板重构（`src/context-breakdown.ts`、`src/webview-overview-tab.ts`、`src/webview-editorial-styles.ts`、`src/webview-script.ts`）：**
  - 新增分类级 Top 3 `topItems`（在全局 `MAX_LARGEST_ITEMS = 5` 截断前提取）、全部 9 大分类与剩余空间的 `descEn`/`descZh`/`tipEn`/`tipZh` 说明及优化建议，以及经过校色的 9 分类四主题色板（深色、浅色、高对比深色与修复后的高对比浅色 / `forced-colors`）。
  - 新增悬停快速浮窗 + 点击锁定内联诊断抽屉（`#ctxSelectedDrawer` 挂载 `<template data-ctx-drawer-cat="...">` 展示 Top 3 明细与瘦身建议，跨 5 秒刷新保持展开）、`<=420px` 窄屏响应式 `10×10` 点阵视图，并将原生 HUD 上下文危险阈值对齐为 `>=80%`。
- **全 8 页签、顶栏/原生 HUD、账号浮层与 CDP 悬浮层术语统一、两层白话解释与 UX 修复（`src/webview-overview-tab.ts`、`src/activity-panel.ts`、`src/orchestrator-attribution.ts`、`src/pricing-panel.ts`、`src/webview-chat-history-tab.ts`、`src/webview-models-tab.ts`、`src/webview-profile-tab.ts`、`src/webview-calendar-tab.ts`、`src/webview-settings-tab.ts`、`src/webview-about-tab.ts`、`src/tooltip-budget.ts`、`src/i18n-core.ts`、`src/app/cdp-overlay-assets.ts`）：**
  - 全链路统一中英双语术语（`自动压缩上限`、`原生窗口上限`、`编排设置`、`账号`、`子智能体`、`热缓存（已命中）`、`正文速度`、`侧边插件 (Sidecar)`、`本地服务`），移除成本/总览/设置页用户文案中裸露的 `M537/M667/M681/M669` 内部代号，并在总览页新增默认折叠的术语速查表（`#overview-glossary`）及覆盖全页签、顶栏按钮、原生 HUD 胶囊、账号浮层与 CDP 悬浮层的两层白话提示。
  - 在总览、原生 HUD、GM 数据与 CDP 悬浮层中清晰说明 **`200k 阶梯`**（标准 API 长上下文参考线，**不会**向 Antigravity 订阅用户额外扣费或强制截断）与服务端 **Prompt Cache**（`热缓存启动 ≥70%` / `部分命中 10%–70%` / `冷启动 <10%`）；修复 CDP 悬浮层全部 4 处无法悬停的水位线刻度（`.acm-watermark-tick` 与 `.acm-qp-watermark-tick` 启用 `pointer-events: auto`、10px 命中热区、键盘聚焦与边界夹紧 Shadow DOM 提示）并补充 Turn Cache 胶囊提示。
  - 修复各页体验缺陷：GM 数据时间线 `?` 改为可聚焦按钮、`.rc-status.is-err` 透出具体错误信息、账号浮层显示可见百分比 `.acct-quota-pct`；会话页禁用按钮通过 `.rich-tip-disabled-wrap` 说明禁用原因；模型页统一三重上限与 `mappedBaseLabel` 说明；账号页 `.model-tag-badge` 透出实时 `config.tagDescription`；日历页全部热力图/月历/柱图/芯片迁移至富提示并补全 `.cal-chip-credits` 积分文案；设置与关于页状态胶囊透出 `updateStatus.error` 与 CDP 诊断详情、消除独立 CLI 与日历本地 CLI 日志的文案矛盾并重写通俗 CDP/Dock 引导。
- **回归测试与发布校验：** 新增 4 个专项测试套件（`tests/context-jump-regression.test.ts`、`tests/rich-tip-popover-and-ctx.test.ts`、`tests/tabs-data-ux-tooltips.test.ts`、`tests/tabs-meta-ux-tooltips.test.ts`）并扩展 CDP 启动器/注入器/悬浮层测试（**88/88 个测试文件、1,600/1,600 项测试**全部通过，0 TypeScript 错误），通过 `agy plugin validate --strict`（**0 告警**）。详见先英文后中文的 [1.17.11 发布说明与验证](docs/releases/1.17.11.md#中文)。

## [1.17.10] - 2026-11-26

### English

- **Fixed Windows Inline TopBar WCO Blank Gap & Hardened WCO Boundary Guards (credits: [`@Number444`](https://github.com/Number444), [Issue #77](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/77) — `CDP_OVERLAY_SCRIPT_VERSION = '1.17.10'` — `src/app/cdp-overlay-assets.ts`):**
  - **Zero inline `.acm-wco-spacer` gap (`computeWcoInsetPx(isFixedAnchor)`):** Returned `0` immediately when `!isFixedAnchor` so inline Top-Right Status Bar hosts (`right-overlay` and `pane-titlebar-toolbar`) never insert a phantom ~146px blank spacer between `.acm-bar-cluster` and adjacent native buttons (such as `toggle-aux-sidebar`) on Windows Antigravity 2.35.2's two-row header layout (where Row 1 hosts `_ □ ×` and Row 2 hosts the conversation header without a `window-controls-reserve` element).
  - **Hardened `fixed`-mode `computeWcoInsetPx(true)` boundary checks:** `findVisibleTopRightWcoReserve()` iterates `document.querySelectorAll(reserveSel)` to find the first visible top-**right** reserve (`resRect.top < 48 && resRect.width > 0 && resRect.width < vw * 0.5 && resRect.right >= vw - 60`), preventing both hidden `legacy-window-controls-reserve` nodes and top-left reserves (e.g., macOS traffic-light or Windows RTL reserves) from miscomputing right-edge WCO insets; validates `rect.right > 0` and `rightGap < vw * 0.5` so transitional empty Chromium `DOMRect(0,0,0,0)` readings never blow up spacer width to `vw + 8`; and returns `0` authoritatively when `wco.visible && rect.right > 0 && rightGap === 0` so Windows Fullscreen / RTL layouts no longer fall through to the `138px` Windows default fallback.
- **Inline Row-Accurate Right-Chrome Budgeting, Empty Row-1 WCO Cutout Guard, Idempotent Anchoring & Live `geometrychange` (`src/app/cdp-overlay-assets.ts`):**
  - **Row-accurate inline free-space budgeting (`getRightChromeLeftPx()`):** Stopped subtracting phantom `computeWcoInsetPx(true)` from `vw - 10` in inline mode (which previously truncated available width by ~120–146px on Windows 2.35.2 and prematurely collapsed pills into `···`); inspects visible same-row following siblings of `state.topBarHost` first and scans inline right-chrome controls up to `r.top < 96` (supporting Row-2 headers with `top >= 48` alongside open `AUX_PANE` viewports), while preserving `vw - 10 - computeWcoInsetPx(true)` and `r.top < 48` strictly for `fixed` mode.
  - **Empty Row-1 `pane-titlebar-toolbar` WCO cutout guard (`findTopBarAnchor()` Tier 3):** Skips an empty `pane-titlebar-toolbar` (zero visible native element children besides `state.topBarHost`, no visible top-right `window-controls-reserve`) when it vertically and horizontally overlaps the right WCO cutout (`tbContentRight > wcoRect.right`, with safe `getComputedStyle` fallback), falling through cleanly to Tier 4 `fixed` so pills never collide with Windows/Linux `_ □ ×` buttons while Row-2 or right-padded toolbars remain inline with `0px` spacer.
  - **Idempotent `anchor.before` normalization & `geometrychange` listener:** Normalized self-referential `anchor.before === host` to `host.nextSibling` in both `anchorTopBarHost()` and `anchorComposerHost()` so repeat update ticks never invoke `insertBefore(host, host)` or trigger redundant popover repositions; added a guarded `navigator.windowControlsOverlay` `geometrychange` listener (with cleanup in `unmountSlot('all')`) to keep `fixed` WCO insets synced across fullscreen/DPI/WCO transitions.
- **Regression Suite & Release Validation:** Expanded `tests/app-cdp-overlay-layout-regressions.test.ts` (17 tests total, including exact Issue #77 Windows 2.35.2 two-row inline repro with `AUX_PANE` closed & open, single-row inline without `window-controls-reserve`, empty Row-1 vs Row-2/padded `pane-titlebar-toolbar` WCO cutout guard, `fixed` ↔ `inline` round-trip transitions, `computeWcoInsetPx(true)` RTL/fullscreen/empty-`DOMRect`/hidden-reserve/macOS top-left reserve boundary cases, idempotent Tier 3 `anchorTopBarHost()` & Tier 2c `anchorComposerHost()` repeat anchoring, and `geometrychange` live updates & cleanup) and synced version assertions across the test suite (**84/84 test files, 1,524/1,524 tests** passing) plus `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.10 release notes and validation](docs/releases/1.17.10.md).

### 中文

- **修复 Windows 内联右上角状态条 WCO 多余空白并加固 WCO 边界守卫（致谢 [`@Number444`](https://github.com/Number444)，[Issue #77](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/77) — `CDP_OVERLAY_SCRIPT_VERSION = '1.17.10'` — `src/app/cdp-overlay-assets.ts`）：**
  - **消除内联模式幽灵 `.acm-wco-spacer` 空白（`computeWcoInsetPx(isFixedAnchor)`）：** 当 `!isFixedAnchor` 时立即返回 `0`，确保内联挂载的右上角状态条（`right-overlay` 与 `pane-titlebar-toolbar`）在 Windows Antigravity 2.35.2 双行标题栏布局下（第一行承载 `_ □ ×`，第二行承载会话顶栏且不含 `window-controls-reserve`）不再于 `.acm-bar-cluster` 与相邻原生按钮（如 `toggle-aux-sidebar`）之间插入约 146px 的多余空白占位。
  - **加固 `fixed` 模式 `computeWcoInsetPx(true)` 边界校验：** `findVisibleTopRightWcoReserve()` 改为遍历 `document.querySelectorAll(reserveSel)` 查找首个可见的右**上角**预留节点（`resRect.top < 48 && resRect.width > 0 && resRect.width < vw * 0.5 && resRect.right >= vw - 60`），同时避免前置隐藏的 `legacy-window-controls-reserve` 与左上角预留节点（如 macOS 交通灯或 Windows RTL 左侧预留区）误算右侧留白；增加 `rect.right > 0` 与 `rightGap < vw * 0.5` 校验，彻底杜绝 Chromium 过渡期空 `DOMRect(0,0,0,0)` 将留白撑爆至 `vw + 8`；在 `wco.visible && rect.right > 0 && rightGap === 0` 时直接权威返回 `0`，避免 Windows 全屏或 RTL 布局错误回退至 `138px` 默认兜底值。
- **内联同行右侧控件宽度预算、空首行 `pane-toolbar` WCO 防遮挡、幂等锚定与 `geometrychange` 实时监听（`src/app/cdp-overlay-assets.ts`）：**
  - **内联同行右侧边界感知（`getRightChromeLeftPx()`）：** 内联模式下不再从 `vw - 10` 错误扣减 `computeWcoInsetPx(true)`（此前在 Windows 2.35.2 会令可用宽度虚缩约 120–146px，导致胶囊过早折叠进 `···`）；改为优先读取 `state.topBarHost` 同一父容器内可见后续兄弟元素的最小 `left`，并将内联右侧控件扫描纵向范围放宽至 `r.top < 96`（覆盖 `top >= 48` 的第二行顶栏及展开 `AUX_PANE` 场景），仅在 `fixed` 模式下保留 `vw - 10 - computeWcoInsetPx(true)` 与 `r.top < 48`。
  - **空首行 `pane-titlebar-toolbar` WCO 区域防碰撞守卫（`findTopBarAnchor()` Tier 3）：** 当 `pane-titlebar-toolbar` 除 `state.topBarHost` 外无其他可见原生子元素、无可见右上角 `window-controls-reserve`，且纵向与横向内容右缘均落入右侧 WCO 窗口按钮区域（`tbContentRight > wcoRect.right`，安全兼容 `getComputedStyle`）时，自动跳过 Tier 3 并平滑回退至 Tier 4 `fixed` 模式避让 `_ □ ×`，同时保持第二行或带右内边距工具栏继续内联且保持 `0px` 留白。
  - **幂等 `anchor.before` 自引用归一化与 `geometrychange` 监听：** 在 `anchorTopBarHost()` 与 `anchorComposerHost()` 中将自引用 `anchor.before === host` 归一化为 `host.nextSibling`，消除 Tier 3 重复刷新时的无效 `insertBefore(host, host)` 与多余弹窗重定位；注册受保护的 `navigator.windowControlsOverlay` `geometrychange` 监听器（并在 `unmountSlot('all')` 完整移除），在全屏、DPI 或 WCO 几何变更时实时同步 `fixed` 留白。
- **回归测试与发布校验：** 扩展 `tests/app-cdp-overlay-layout-regressions.test.ts`（共 17 项测试，涵盖 Issue #77 Windows 2.35.2 双行内联及 `AUX_PANE` 收起/展开复现、无 `window-controls-reserve` 单行内联、空首行与第二行/带内边距 `pane-titlebar-toolbar` WCO 防碰撞、`fixed` ↔ `inline` 往返切换、`computeWcoInsetPx(true)` RTL/全屏/空 `DOMRect`/隐藏节点/macOS 左上角预留区边界、Tier 3 `anchorTopBarHost()` 与 Tier 2c `anchorComposerHost()` 重复幂等锚定及 `geometrychange` 监听与卸载清理），并同步测试套件的版本断言（**84/84 个测试文件、1,524/1,524 项测试**全部通过），通过 `agy plugin validate --strict`（**0 告警**）。详见先英文后中文的 [1.17.10 发布说明与验证](docs/releases/1.17.10.md#中文)。

## [1.17.9] - 2026-11-25

### English

- **Top-Right Status Bar 4-Tier Anchoring, Sidebar-Safe Insets & Free-Space Budgeting (`CDP_OVERLAY_SCRIPT_VERSION = '1.17.9'` — `src/app/cdp-overlay-assets.ts`):**
  - **Fixed collapsed-sidebar collision over macOS traffic lights, sidebar toggle, back/forward & search controls:** Removed the tree-order comma selector `[data-testid="pane-titlebar-toolbar"], [class*="@container/titlebar"]` (which matched the parent `@container/titlebar` at `x=0`) and the broken `div.absolute.right-0.top-0` selector (which matched invisible `.agy-hover-actions`). Replaced with a strict 4-tier `findTopBarAnchor()` (`toggle-aux-sidebar` before `toggle-maximize-pane` → Windows/Linux `window-controls-reserve` → standalone visible non-hover `pane-titlebar-toolbar` → `fixed` top-right with WCO spacer and non-double-subtracted `host`/`cluster` `maxWidth` safe insets clearing left chrome).
  - **Live re-anchoring & accurate free-space budgeting:** Removed the sticky `isConnected` early return in `anchorTopBarHost()` so TopBar automatically re-anchors into Antigravity's Right Chrome Overlay (`z-50`, outside `agy-sheet`) when navigating from Settings/New Conversation into a conversation; added `:host { flex-shrink: 0 }` and live free-space budgeting (`applyTopBarResponsiveLayout()`) that keeps all 4 pills visible when `AUX_PANE` has wide drag-spacer room and collapses cleanly without self-width feedback loops.
- **Top Layer Popover (`popover="manual"`), Sidebar-Aware Clamping & Dynamic Transition Observers (`src/app/cdp-overlay-assets.ts`):**
  - **Escaped `agy-sheet` (`z:0; overflow:hidden`) stacking-context occlusion:** Promoted `.acm-quota-popover`, `.acm-overflow-menu`, and Composer `.acm-popover` into Chromium's Top Layer via `popover="manual"` + `inset: auto; margin: 0;` + safe `openTopLayerPopover()`/`closeTopLayerPopover()` helpers so popovers are never clipped or tucked underneath the left sidebar, resize sashes, or `AUX_PANE` iframes.
  - **Sidebar-aware clamping & dynamic sync:** Upgraded `positionPopoverNear()` with live `getOpenSidebarRightPx()` safe-left clamping (`sidebarRight + 8` when the main viewport fits, else Top Layer fallback to `10px`), steady `r.cluster` anchoring across all 4 tabs (`Quota` / `Context` / `Speed` / `Total`), and vertical clamping. Added `ResizeObserver` (`.agy-sheet`, sidebar outer, `aux-pane-split`, `data-side-panel-strip`), layout-attribute `MutationObserver` (`data-sidebar-closed`, `data-side-panel-docked`, `data-side-panel-maximized`, `data-pane-unfocused`, `aria-expanded`, `hidden`), and `transitionend` listeners with full cleanup on `unmount('all')`.
- **Composer Context Ring Anchoring Left of `Turbo` & HTTPS Hub Target Selection (`src/app/cdp-overlay-assets.ts`, `src/app/cdp-injector.ts`):**
  - **Fixed misplacement next to `This Computer` on New Conversation:** Removed legacy metadata bar `[data-testid="input-box-bottom-toolbar"]` (`This Computer` / project / git branch) from Tier 2 composer footers, explicitly blacklisted metadata bars (`location-selector-trigger` / `project-selector-trigger` without `permissions-selector-trigger`, without misclassifying outer `surface-composer`), and switched `findComposerAnchor()` to strict global tiering preferring visible focused panes (`[data-pane-unfocused]` awareness) with deep ancestor visibility checks (`depth < 64`).
  - **Preset, i18n, icon-only & wrapper resilience:** Expanded approval-mode matching (`Request Review`, `Default`, `Auto`, `Turbo`, Chinese labels, `aria-label`, and `<400px` icon-only `[data-testid="permissions-selector-trigger"]`), added `input-cancel-button` & mic fallbacks walking up out of `span[data-testid="voice-live-pill"]` into `rightGroup`, removed sticky `isConnected` early return in `anchorComposerHost()`, and hardened `:host { flex-shrink: 0 }` + `.acm-ring-trigger { margin-right: 2px }`.
  - **Fixed HTTPS Hub target title self-exclusion (`src/app/cdp-injector.ts`):** Updated `isExcludedSidecarOrDevToolsTitle()` so real HTTPS Antigravity/Jetski Hub windows (`... - Antigravity`) are never excluded when the active workspace or conversation title contains `"antigravity context monitor"` or `"swarm"`.
- **Regression Suite & Release Validation:** Added `tests/app-cdp-overlay-layout-regressions.test.ts` (10 tests reproducing live Antigravity 2.35.1 DOM structures, Top Layer popovers, sidebar toggle/drag clamping, Windows WCO `fixed` maxWidth, hidden-node fallthrough, deep hidden panes, and `data-pane-unfocused` switching) plus Hub title coverage in `tests/app-cdp-injector.test.ts` (**84/84 test files, 1,517/1,517 tests** passing) and `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.9 release notes and validation](docs/releases/1.17.9.md).

### 中文

- **右上角状态条 4 级锚定、侧边栏安全留白与实时可用空间预算（`CDP_OVERLAY_SCRIPT_VERSION = '1.17.9'` — `src/app/cdp-overlay-assets.ts`）：**
  - **修复收起侧边栏时 HUD 胶囊遮挡 macOS 交通灯、侧边栏按钮、前进/后退与搜索图标：** 移除按文档顺序误匹配父容器 `@container/titlebar`（`x=0`）的逗号选择器及误匹配不可见 `.agy-hover-actions` 的 `div.absolute.right-0.top-0`，重构为严格 4 级 `findTopBarAnchor()`（`toggle-aux-sidebar` / `toggle-maximize-pane` 左侧 → Windows/Linux `window-controls-reserve` → 独立可见非悬停 `pane-titlebar-toolbar` → 右上角 `fixed` 兜底，含 WCO 避让且 `host`/`cluster` `maxWidth` 不再重复扣减 WCO 宽度）。
  - **动态重锚与精确空间预算：** 移除 `anchorTopBarHost()` 的粘性 `isConnected` 提前返回，确保从设置/新对话切回会话时自动重锚至 `agy-sheet` 之外的右侧 Chrome 浮层（`z-50`）；补充 `:host { flex-shrink: 0 }` 与基于真实空闲宽度的 `applyTopBarResponsiveLayout()`（消除 `AUX_PANE` 展开时主栏偏窄导致的误折叠及自宽振荡）。
- **Top Layer 弹窗（`popover="manual"`）、侧边栏避让夹紧与动态过渡监听（`src/app/cdp-overlay-assets.ts`）：**
  - **彻底摆脱 `agy-sheet`（`z:0; overflow:hidden`）层叠上下文遮挡：** 将 `.acm-quota-popover`、`.acm-overflow-menu` 与输入框 `.acm-popover` 全部升级为 Chromium Top Layer（`popover="manual"` + `inset: auto; margin: 0;` + 安全的 `openTopLayerPopover()`/`closeTopLayerPopover()`），彻底杜绝弹窗被左侧边栏、拖拽分隔条或 `AUX_PANE` iframe 裁切或压在下方。
  - **侧边栏感知夹紧与实时联动：** `positionPopoverNear()` 引入实时 `getOpenSidebarRightPx()` 左侧安全边界（主视口放得下时锁定 `sidebarRight + 8`，极窄屏自动在 Top Layer 内回退至 `10px` 悬浮于侧边栏之上）、4 个标签页切换统一锚定 `r.cluster` 零左右跳动及纵向翻转夹紧；新增 `ResizeObserver`、布局属性 `MutationObserver`（含 `data-sidebar-closed`、`data-side-panel-docked`、`data-side-panel-maximized`、`data-pane-unfocused`、`aria-expanded`、`hidden`）与 `transitionend` 监听，并在 `unmount('all')` 完整释放。
- **输入框上下文环精准锚定 `Turbo` 左侧与 HTTPS Hub 标题防误排（`src/app/cdp-overlay-assets.ts`、`src/app/cdp-injector.ts`）：**
  - **修复新建对话时圆环错位到 `This Computer` 旁：** 将携带 `This Computer`/仓库/分支的遗留元信息栏 `[data-testid="input-box-bottom-toolbar"]` 移出 Tier 2 底部工具栏并显式拉黑（排除含 `location-selector-trigger`/`project-selector-trigger` 且无权限按钮的元信息条，同时不误伤外层 `surface-composer`），将 `findComposerAnchor()` 升级为全局严格分层、聚焦可见面板优先，并将 `isElementVisible()` 祖先深度上限提升至 `64`（覆盖 Antigravity 实测 40 层深度）。
  - **多模式/多语言/窄屏图标与包裹层健壮性：** 扩展权限按钮匹配（`Request Review`、`Default`、`Auto`、`Turbo`、中文模式、`aria-label` 与 `<400px` 纯图标 `permissions-selector-trigger`），新增 `input-cancel-button` 与麦克风回退并自动跳出 `span[data-testid="voice-live-pill"]` 挂载至 `rightGroup`，移除 `anchorComposerHost()` 粘性早退，并加固 `:host { flex-shrink: 0 }` 与 `.acm-ring-trigger { margin-right: 2px }`。
  - **修复 HTTPS Hub 目标自排除（`src/app/cdp-injector.ts`）：** 更新 `isExcludedSidecarOrDevToolsTitle()`，确保当工作区或会话标题包含 `"antigravity context monitor"` 或 `"swarm"` 时不再误排除真正的 HTTPS `... - Antigravity` Hub 窗口。
- **回归测试与发布校验：** 新增 `tests/app-cdp-overlay-layout-regressions.test.ts`（10 项测试复现真实 Antigravity 2.35.1 DOM、Top Layer 弹窗、侧边栏展开/收起/拖拽夹紧、Windows WCO `fixed` maxWidth、隐藏节点回退、深层隐藏面板与 `data-pane-unfocused` 切换），并在 `tests/app-cdp-injector.test.ts` 补充 Hub 标题回归覆盖（**84/84 个测试文件、1,517/1,517 项测试**全部通过），通过 `agy plugin validate --strict`（**0 告警**）。详见先英文后中文的 [1.17.9 发布说明与验证](docs/releases/1.17.9.md#中文)。

## [1.17.8] - 2026-11-25

### English

- **Top-Right Status Bar 4-View Popover, Local `HH:MM:SS` Clock & Context-Aware `Open Panel` (`CDP_OVERLAY_SCRIPT_VERSION = '1.17.8-r1'` — `src/app/cdp-overlay-assets.ts`, `src/app/sidecar-types.ts`, `src/app/sidecar-runtime.ts`, `src/app/sidecar-server.ts`, `src/app/cdp-injector.ts`, `src/webview-script.ts`):**
  - **Dedicated 4-View Popover (`Quota` / `Context` / `Speed` / `Total`):** Clicking any Top-Right Status Bar metric pill now opens the popover directly on its corresponding view — **Model Quota Board (`quota`)**, **Context Window (`context`)**, **Speed & Latency (`speed`)**, or **Total Usage & ROI (`total`)** — with an interactive 4-segment view switcher inside the popover, smooth cross-pill switching without accidental close-on-switch, direct narrow-titlebar `···` overflow routing to the clicked view, and a human-readable local `HH:MM:SS` update clock instead of raw UTC ISO timestamps.
  - **8 New Live `CdpOverlayPayload` Telemetry Fields (`buildCdpOverlayPayload()`):** Populated `todayTokens`, `todayCostFormatted`, `cumulativeCostFormatted`, `recordedDaysCount`, `sessionCount`, `peakOutputSpeedTps` (filtering `Short sample` bursts via `evaluateSpeedSample()`), `recentCallCount`, and `subscriptionRoiSummary` (honoring configured `subscriptionPlan` presets and returning `null` when off) directly from live runtime state (`DailyLedger`, `DailyStore`, `CliUsageScanner`, `GMTracker`, `allTrajectories`, and `estimateSubscriptionRoi()`). Also fixed `getActiveUiGmSummary()` so injected `deps.fetchGM` summaries are never shadowed by an unused fresh `GMTracker`.
  - **Context-Aware `Open Panel` `targetTab` Routing:** Clicking **Open Panel** inside any Top-Right popover view forwards its validated logical `targetTab` (`quota → models`, `context → overview`, `speed → gm`, `total → cost`) over the authenticated 256-bit `POST /api/overlay/action` bridge into monotonic snapshot `meta.overlayTargetTab` (`{ seq, tab }`), and `src/webview-script.ts` maps logical names (`gm → gmdata`, `sessions → chats`, `cost → pricing`, `accounts → profile`) to switch tabs cleanly while deduplicating stale `seq` values across polls.
- **Persistent CDP Launcher UX, One-Click Reveal & Cross-Platform Hardening (`src/app/cdp-launcher.ts`, `src/app/sidecar-runtime.ts`, `src/webview-panel.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/webview-editorial-styles.ts`, `scripts/install-app-plugin.mjs`):**
  - **macOS foreground dialog & Automation TCC fallback:** Added explicit AppleScript `activate` in `~/Applications/Antigravity (CDP).app/Contents/MacOS/launch` so user confirmation dialogs never hide behind other windows, plus a graceful Automation/TCC error fallback alert guiding users to quit Antigravity cleanly (`Cmd+Q`) if macOS denies Apple Events permission.
  - **One-Click `Reveal in Finder / Explorer / Folder` (`#cdpRevealLauncherBtn` / `revealCdpLauncher`):** Added `revealCdpLauncher()` in `src/app/cdp-launcher.ts` and wired `revealCdpLauncher` end-to-end across BOTH Antigravity App Sidecar (`src/app/sidecar-runtime.ts` + `host-bridge.ts`) and Antigravity IDE (`src/webview-panel.ts`), surfacing live `cdpLauncherResult` feedback and synced Settings controls.
  - **Clearer Step 1 / Step 2 guidance, Linux escaping & narrow `<select>` polish:** Clarified bilingual Settings guidance separating launcher creation from launching via the generated app/shortcut, hardened Linux launcher `DEFAULT_BIN` lookup and Freedesktop `.desktop` `Exec=` escaping, and made the Subscription Plan ROI `<select>` responsive so long labels like `Google AI Ultra 20x ($199.99/mo)` never clip on narrow `AUX_PANE` viewports.
- **Hermetic CDP Test Isolation & Regression Suite:** Isolated `HOME` / `USERPROFILE` / `APPDATA` / `XDG_CONFIG_HOME` alongside `AGY_BROWSER_ACTIVE_PORT_FILE` in `tests/runtime-v1176-sync.test.ts` so `npm test` always passes 100% hermetically against a real `HOME` even when `Antigravity (CDP).app` is actively running with a live `DevToolsActivePort`. Added comprehensive regression coverage in `tests/app-cdp-topbar-views.test.ts`, `tests/app-cdp-launcher.test.ts`, `tests/runtime-v1176-sync.test.ts`, `tests/webview-v1176-ui.test.ts`, and `tests/install-app-plugin.test.ts` (**83/83 test files, 1,507/1,507 tests** passing) plus strict `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.8 release notes and validation](docs/releases/1.17.8.md).

### 中文

- **右上角状态条 4 视图弹窗、本地 `HH:MM:SS` 时钟与上下文感知「打开面板」（`CDP_OVERLAY_SCRIPT_VERSION = '1.17.8-r1'` — `src/app/cdp-overlay-assets.ts`、`src/app/sidecar-types.ts`、`src/app/sidecar-runtime.ts`、`src/app/sidecar-server.ts`、`src/app/cdp-injector.ts`、`src/webview-script.ts`）：**
  - **专属 4 视图弹窗（配额 / 上下文 / 速度 / 累计）：** 点击右上角状态条的任意胶囊指标即可直接打开对应视图——**模型配额看板（`quota`）**、**上下文窗口（`context`）**、**生成速度与延迟（`speed`）**或**累计用量与回本（`total`）**；弹窗顶部内置 4 段切换器，切换不同指标胶囊时平滑切视图而非误关弹窗，窄标题栏 `···` 折叠菜单点击各项亦可直达对应视图，并将更新时间升级为直观的本地 `HH:MM:SS` 时钟。
  - **新增 8 项实时 `CdpOverlayPayload` 遥测字段（`buildCdpOverlayPayload()`）：** 由实时运行时状态直接填充 `todayTokens`、`todayCostFormatted`、`cumulativeCostFormatted`、`recordedDaysCount`、`sessionCount`、`peakOutputSpeedTps`（经 `evaluateSpeedSample()` 自动过滤短样本噪声）、`recentCallCount` 与 `subscriptionRoiSummary`（遵循订阅套餐预设，关闭时返回 `null`），为**速度**与**累计**视图提供完整实时指标；同步修复 `getActiveUiGmSummary()`，避免注入 `deps.fetchGM` 时被空 `GMTracker` 实例遮蔽。
  - **上下文感知「打开面板」`targetTab` 路由：** 在任意视图点击**打开面板**时，将校验后的逻辑 `targetTab`（`quota → models`、`context → overview`、`speed → gm`、`total → cost`）经 256-bit 本地回环鉴权桥 `POST /api/overlay/action` 写入单调递增的快照字段 `meta.overlayTargetTab`（`{ seq, tab }`），由 `src/webview-script.ts` 自动完成逻辑名到 DOM 标签页（`gm → gmdata`、`sessions → chats`、`cost → pricing`、`accounts → profile`）的切换与去重。
- **持久化 CDP 启动器交互升级、一键定位与跨平台加固（`src/app/cdp-launcher.ts`、`src/app/sidecar-runtime.ts`、`src/webview-panel.ts`、`src/webview-settings-tab.ts`、`src/webview-script.ts`、`src/webview-editorial-styles.ts`、`scripts/install-app-plugin.mjs`）：**
  - **macOS 前台弹窗激活与自动化权限回退：** 在 `~/Applications/Antigravity (CDP).app/Contents/MacOS/launch` 中显式调用 AppleScript `activate` 防止确认对话窗被遮挡在后台，并在 macOS 拒绝 Apple Events 自动化权限（TCC）时弹出清晰回退提示，引导用户手动 `Cmd+Q` 退出后重启。
  - **一键定位启动器（`#cdpRevealLauncherBtn` / `revealCdpLauncher`）：** 在 `src/app/cdp-launcher.ts` 新增 `revealCdpLauncher()`，并在 Antigravity App Sidecar（`src/app/sidecar-runtime.ts` + `host-bridge.ts`）与 Antigravity IDE（`src/webview-panel.ts`）双端完整接入，提供「在访达 / 资源管理器 / 文件夹中显示」一键定位与实时 `cdpLauncherResult` 状态同步。
  - **清晰的 Step 1 / Step 2 文案、Linux 转义与窄屏下拉框优化：** 优化中英文设置页引导文案，清晰区分「创建启动器」与「从已就绪启动器启动」；加固 Linux 启动器 `DEFAULT_BIN` 探测与 Freedesktop `.desktop` `Exec=` 转义；优化订阅套餐回本 `<select>` 响应式网格，彻底消除 `AUX_PANE` 窄侧栏下 `Google AI Ultra 20x ($199.99/mo)` 等长选项被截断的问题。
- **CDP 测试环境完全隔离与回归验证：** 在 `tests/runtime-v1176-sync.test.ts` 中同步隔离 `HOME` / `USERPROFILE` / `APPDATA` / `XDG_CONFIG_HOME` 与 `AGY_BROWSER_ACTIVE_PORT_FILE`，确保即便本机正在运行带活跃 `DevToolsActivePort` 的 `Antigravity (CDP).app`，使用真实默认 `HOME` 执行 `npm test` 依然 100% 稳定通过。新增完整回归测试覆盖 `tests/app-cdp-topbar-views.test.ts`、`tests/app-cdp-launcher.test.ts`、`tests/runtime-v1176-sync.test.ts`、`tests/webview-v1176-ui.test.ts` 与 `tests/install-app-plugin.test.ts`（**83/83 个测试文件、1,507/1,507 项测试**全部通过），并通过 `agy plugin validate --strict`（**0 告警**）。详见先英文后中文的 [1.17.8 发布说明与验证](docs/releases/1.17.8.md#中文)。

## [1.17.7] - 2026-11-25

### English

- **Idle Polling, ETag Stability & GM Cache Optimization (credits: [`@reidentify`](https://github.com/reidentify), [Issue #75](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/75) / [PR #76](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/76) + follow-up hardening — `src/app/sidecar-runtime.ts`, `src/app/sidecar-server.ts`, `src/app/host-bridge.ts`, `src/gm/tracker.ts`, `src/extension.ts`):**
  - **Fixed Sidecar idle-backoff self-lock:** Passive `GET /api/snapshot` polling no longer resets `lastClientActivityMs`; only genuine user interactions (`?active=1` or `/api/action`) refresh activity and immediately wake sleeping poll timers (including post-in-flight wake when a passive response returns with a slower interval, capping visible client idle polls at `≤ 15s`). Added `CascadeStatus.RUNNING` guard so active generation stays at base cadence (`5s`) while truly idle sessions back off `5s → 30s`.
  - **Eliminated ~4,900+ idle LS RPCs/hour (App + IDE parity):** `GMTracker.fetchAll()` now skips unchanged idle active conversations (preserving `RUNNING → IDLE` trailing capture), records settled idle step counts (`_settledIdleStepCounts`) to stop empty/unrecoverable-timestamp loops, applies bounded exponential error backoff (`60s → 10m`, cleared on manual Refresh on BOTH App Sidecar and IDE `pollContextUsage(true)`) on transient `GetCascadeTrajectory` failures instead of permanently settling incomplete entries, hardens `inheritEnrichedCallFields()` with `buildGMMatchKey()` + `mergeGMCallEntries()` and non-conflicting `executionId` guards to preserve all enriched fields (`model`, `responseModel`, `modelAccuracy`, `executionModel`, anchors, prompt/tools, and conversation-level checkpoints), protects `RUNNING → IDLE` trailing enrichment against premature mid-stream locking, and skips redundant `LS_REVALIDATION_INTERVAL` probes when `lsInfo.source === 'env'`.
  - **Stable ETag & multi-slot minute-bucket `snapshotCache`:** Excluded volatile `meta.pollCount` from `computeSnapshotHash()`, upgraded `snapshotCache` to a bounded `Map` (max 8) keyed with a 1-minute bucket (`Math.floor(now / 60_000)`) so simultaneous `AUX_PANE` + `SIDEBAR` views never thrash while live reset countdowns, Account Ready dots, and 60s CLI rescans stay fresh; expanded `computeDataSignature()` across all rendered state (incl. `cdpStatus.launcherStatus` & `hostHasDebugFlag`), added missing `bumpStateRevision()` hooks, and bumped revision in `handleAction()` `finally` to prevent async cache-poisoning races.
- **App CDP Discovery, Floating Overlays, Live Diagnostics (`host_missing_flag`) & 1-Click Zero-Patch Persistent CDP Launcher (`src/app/cdp-launcher.ts`, `src/app/cdp-injector.ts`, `src/app/cdp-overlay-assets.ts`, `src/app/sidecar-types.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/webview-editorial-styles.ts`, `src/webview-panel.ts`, `scripts/install-app-plugin.mjs`):**
  - **1-Click Zero-Patch Persistent CDP Launcher (`src/app/cdp-launcher.ts`, Settings UI + CLI `--setup-cdp-launcher` / `--remove-cdp-launcher`):** Pure Node.js generator creating zero-patch, auto-update-proof launchers for macOS (`~/Applications/Antigravity (CDP).app` with `LSUIElement=true`, native `icon.icns`, user-confirmed graceful quit, and race-free 15s exit polling eliminating Antigravity's ~5s `before-quit` `language_server` shutdown race), Windows (`%LOCALAPPDATA%\AntigravityContextMonitor\launch-antigravity-cdp.cmd` + Desktop & Start Menu `.lnk`), and Linux (`~/.local/bin/antigravity-cdp` + `~/.local/share/applications/antigravity-cdp.desktop`). Exposed via Settings `#cdpSetupLauncherBtn` / `#cdpRemoveLauncherBtn`, `cdpLauncherResult` live feedback across both App Sidecar and IDE, and `cdpLauncher` status in `install-app-plugin.mjs --status --json`.
  - **Smart host argv discovery, anti-self-attachment, IPv6 fallback & concurrency hardening:** Fixed `selectAntigravityHubTarget()` self-attachment by auto-excluding `ANTIGRAVITY_SIDECAR_WEB_PORT`, `ANTIGRAVITY_SIDECAR_PORT`, standalone listening port (`setListeningPort()` + `addExcludedPort()`), `plugin://` URLs, and sidecar/swarm titles while preferring `https:` loopback Hub and `Jetski Web`; added read-only grandparent host process inspection (`inspectAntigravityHostProcess`) supporting `host_missing_flag`, custom `--user-data-dir` `DevToolsActivePort` prepending, and fixed `--remote-debugging-port=<N>` fallback; fixed `ensureConnected()` `createBridgeFn()` catch to `await detachClient(false)` (no socket leak/backoff bypass); added IPv6 `[::1]` fallback, an in-flight WebSocket mutex, and loopback TCP reachability probing (`127.0.0.1` → `::1`) in `install-app-plugin.mjs --status` (`cdp.stale`).
  - **Overlay anchoring, WCO, theme, `Open Panel` & live dual-surface Settings sync (`CDP_OVERLAY_SCRIPT_VERSION = '1.17.7-r1'`):** Anchored Top-Right Status Bar before `[data-testid="toggle-maximize-pane"]` without duplicating inline Windows WCO spacers; fixed Composer Ring visibility/hidden-tab re-anchoring and `input-box-bottom-toolbar` / `permissions-selector-trigger` fallback; wired `Open Panel` to expand collapsed `[data-testid="toggle-aux-sidebar"]`; improved `detectHostTheme()`; wired live `#cdpStatusPill`, bilingual `#cdpDiagnosticHint` (incl. `host_missing_flag`), `#updateStatusPill`, `#cdpRecheckBtn`, copyable commands (`.cdp-copy-btn`), race-free macOS ~5s wait-and-launch terminal command, and immediate IDE toggle-ON CDP probing (never stuck on stale `disabled`).
- **Updated Subscription Plan ROI Presets (`src/cli-usage-scanner.ts`, `package.json`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/app/sidecar-runtime.ts`, `src/extension.ts`, `src/webview-panel.ts`, `src/webview-document.ts`):**
  - Updated Calendar Subscription Plan ROI presets to **Google AI Pro (`$19.99/mo`)**, **Google AI Ultra 5x (`$99.99/mo`)**, and **Google AI Ultra 20x (`$199.99/mo`)** (plus `custom`), with centralized `normalizeSubscriptionPlanId()` providing non-destructive migration for legacy `'google-ai-ultra'` selections (preserving historical saved monthly fees such as `$249.99`) and dynamic `#subscriptionFeeInput` placeholder updates.
- **Regression suite & release validation:** Added comprehensive regression tests in `tests/sidecar-idle-backoff-and-gm-cache.test.ts`, `tests/app-cdp-launcher.test.ts`, `tests/app-cdp-injector.test.ts`, `tests/runtime-v1176-sync.test.ts`, `tests/webview-v1176-ui.test.ts`, `tests/cli-usage-scanner.test.ts`, and `tests/install-app-plugin.test.ts` (**82/82 test files, 1,498/1,498 tests** passing) plus strict `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.7 release notes and validation](docs/releases/1.17.7.md).

### 中文

- **空闲退避轮询、ETag 稳定性与 GM 缓存优化（致谢 [`@reidentify`](https://github.com/reidentify)，[Issue #75](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/75) / [PR #76](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/76) 及后续加固 — `src/app/sidecar-runtime.ts`、`src/app/sidecar-server.ts`、`src/app/host-bridge.ts`、`src/gm/tracker.ts`、`src/extension.ts`）：**
  - **修复 Sidecar 空闲退避自锁：** 被动 `GET /api/snapshot` 轮询不再重置 `lastClientActivityMs`，仅真实用户交互（`?active=1` 或 `/api/action`）刷新活跃时间并立即唤醒休眠定时器（防止在途被动响应覆写轮询间隔，可见侧客户端空闲轮询上限收敛至 `≤ 15s`）；新增 `CascadeStatus.RUNNING` 守卫，生成期间保持 `5s` 基础频率，空闲时平滑退避至 `30s`。
  - **消除约 4,900+ 次/小时空闲期本地 LS RPC（App + IDE 双端一致）：** `GMTracker.fetchAll()` 在当前活跃会话处于 `IDLE` 且步数未变化时跳过重复拉取（保留 `RUNNING → IDLE` 尾帧采集）；通过 `_settledIdleStepCounts` 记录无调用/无时间戳空闲步数杜绝反复空查；对瞬态 `GetCascadeTrajectory` 失败改用有界指数退避（`60s → 10m`，App Sidecar 与 IDE 手动刷新 `pollContextUsage(true)` 均立即清空）而非永久冻结；通过 `buildGMMatchKey()`、`mergeGMCallEntries()` 与严格 `executionId` 防冲突校验完整保留全部补全字段（含 `model`、`responseModel`、`modelAccuracy`、`executionModel`、锚点、提示词/工具及会话级检查点），保护 `RUNNING → IDLE` 尾帧补全，并对静态 `env` 来源 LS 跳过冗余 6 周期复验。
  - **稳定 ETag 与多槽位分钟桶 `snapshotCache`：** `computeSnapshotHash()` 排除 `meta.pollCount`；升级单槽缓存为带 1 分钟时间桶的有界多槽位 `Map`（最多 8 项），保证 `AUX_PANE` 与 `SIDEBAR` 并存零抖动且实时倒计时持续刷新；扩展 `computeDataSignature()` 覆盖全部渲染状态（含 `cdpStatus.launcherStatus` 与 `hostHasDebugFlag`），并在 `handleAction()` `finally` 中递增版本彻底消除异步缓存污染竞态。
- **App CDP 发现、桌面悬浮层、实时诊断（`host_missing_flag`）与一键零魔改持久化启动器（`src/app/cdp-launcher.ts`、`src/app/cdp-injector.ts`、`src/app/cdp-overlay-assets.ts`、`src/app/sidecar-types.ts`、`src/webview-settings-tab.ts`、`src/webview-script.ts`、`src/webview-editorial-styles.ts`、`src/webview-panel.ts`、`scripts/install-app-plugin.mjs`）：**
  - **一键零魔改持久化 CDP 启动器（`src/app/cdp-launcher.ts`、设置页按钮与 CLI `--setup-cdp-launcher` / `--remove-cdp-launcher`）：** 纯 Node.js 生成零魔改、永久免疫自动更新丢参的跨平台启动器——macOS（`~/Applications/Antigravity (CDP).app`，含 `LSUIElement=true`、原生图标、用户确认优雅退出及 15 秒无竞态退出轮询彻底化解 `Cmd+Q` 后约 5 秒 `language_server` 后台清理竞态）、Windows（`%LOCALAPPDATA%\AntigravityContextMonitor\launch-antigravity-cdp.cmd` + 桌面与开始菜单 `.lnk`）及 Linux（`~/.local/bin/antigravity-cdp` + `~/.local/share/applications/antigravity-cdp.desktop`）。同步接入设置页 `#cdpSetupLauncherBtn` / `#cdpRemoveLauncherBtn`、双端 `cdpLauncherResult` 实时反馈与 `install-app-plugin.mjs --status --json` 的 `cdpLauncher` 字段。
  - **智能宿主参数发现、防自挂载、IPv6 回退与并发加固：** 修复 `selectAntigravityHubTarget()` 误挂自身 Sidecar（自动排除 `ANTIGRAVITY_SIDECAR_WEB_PORT`、`ANTIGRAVITY_SIDECAR_PORT`、独立监听端口、`plugin://` 与 Sidecar/蜂群标题，优先 `https:` 本地回环 Hub 与 `Jetski Web`）；新增只读父进程命令行检测（`inspectAntigravityHostProcess`）支持精准诊断 `host_missing_flag`、自定义 `--user-data-dir` 与固定 `--remote-debugging-port=<N>` 直连回退；修复 `ensureConnected()` 桥创建失败时的 `await detachClient(false)` 防套接字泄漏；支持 IPv6 `[::1]` 回退、连接互斥锁及 `--status` 回环 TCP 探测识别过期 `DevToolsActivePort`（`cdp.stale`）。
  - **悬浮层精准锚定、WCO 避让、主题、「打开面板」与双端实时联动（`CDP_OVERLAY_SCRIPT_VERSION = '1.17.7-r1'`）：** 右上角状态条锚定在 `[data-testid="toggle-maximize-pane"]` 之前且不重复叠加内联 Windows WCO 留白；输入框悬浮环定位可见工具栏并在切换隐藏标签后重锚；「打开面板」直接展开折叠侧栏；完善 `detectHostTheme()`；打通 `#cdpStatusPill`、双语 `#cdpDiagnosticHint`（含 `host_missing_flag`）、`#updateStatusPill`、`#cdpRecheckBtn`、一键复制按钮（`.cdp-copy-btn`）、macOS 无竞态 5 秒等待启动命令及 IDE 端打开开关即时探测（不再卡在过期 `disabled`）。
- **订阅套餐回本（Plan ROI）预设升级（`src/cli-usage-scanner.ts`、`package.json`、`src/webview-settings-tab.ts`、`src/webview-script.ts`、`src/app/sidecar-runtime.ts`、`src/extension.ts`、`src/webview-panel.ts`、`src/webview-document.ts`）：**
  - 更新日历订阅回本预设为 **Google AI Pro（`$19.99/月`）**、**Google AI Ultra 5x（`$99.99/月`）** 与 **Google AI Ultra 20x（`$199.99/月`）**（及自定义月费），通过 `normalizeSubscriptionPlanId()` 无损迁移旧版 `'google-ai-ultra'`（完整保留用户已保存的历史月费如 `$249.99`）并动态更新 `#subscriptionFeeInput` 占位提示。
- **回归测试与发布校验：** 在 `tests/sidecar-idle-backoff-and-gm-cache.test.ts`、`tests/app-cdp-launcher.test.ts`、`tests/app-cdp-injector.test.ts`、`tests/runtime-v1176-sync.test.ts`、`tests/webview-v1176-ui.test.ts`、`tests/cli-usage-scanner.test.ts` 与 `tests/install-app-plugin.test.ts` 中新增完整回归测试（**82/82 个测试文件、1,498/1,498 项测试**全部通过），并通过 `agy plugin validate --strict`（**0 告警**）。详见先英文后中文的 [1.17.7 发布说明与验证](docs/releases/1.17.7.md#中文)。

## [1.17.6] - 2026-11-23

### English

- **One-Sentence AI Agent Install / Upgrade & Zero-Dep Cross-Platform Installers (`AGENTS.md`, `scripts/install-app-plugin.{mjs,sh,ps1}`, `scripts/package-app-plugin.mjs`):** Added bilingual root `AGENTS.md` (with mandatory safety boundaries: zero `app.asar`/binary patching, never killing running Antigravity processes, HTTPS GitHub allowlist + fail-closed `SHA256SUMS.txt` verification, non-clobbering `config.json` merge, zero external npm deps), upgraded cross-platform installers with `--from-github`, `--upgrade`, `--install` (local-first with automatic GitHub fallback), `--status [--check-remote] [--json]`, `--uninstall`, and `--print-cdp-guide`, expanded `.sh`/`.ps1` bundled `agy-node` & Electron `ELECTRON_RUN_AS_NODE=1` discovery, emitted `dist/SHA256SUMS.txt` in `package-app-plugin.mjs`, updated `SKILL.md` with upgrade/status guidance, and removed obsolete legacy stub `CHANGELOG-v2.md`.
- **In-App Auto / Manual Update Checker & One-Click Self-Upgrade (`src/app/plugin-updater.ts`, `src/webview-settings-tab.ts`, `src/webview-about-tab.ts`):** Added conditional ETag GitHub Releases checking (`If-None-Match` / `304`, 6-hour throttle when `autoCheckUpdates` is enabled, manual **Check for Updates** in Settings & About) plus fail-closed one-click **Upgrade Now** on Antigravity App (strict HTTPS + port `443` redirect allowlist, mandatory `SHA256SUMS.txt` verification, pure-Node zip-slip/symlink/CRC-32 extraction, atomic backup+swap with automatic rollback & Windows `EBUSY`/`EPERM` copy-replace fallback, safe Off → On reload prompt) and Open VSX link on Antigravity IDE.
- **Native Sidecar Ambient HUD & Strictly Opt-In CDP Overlays (`src/app/cdp-injector.ts`, `src/app/cdp-overlay-assets.ts`, `src/app/sidecar-server.ts`, `src/webview-document.ts`):**
  - Added a zero-CDP collapsible **Native Ambient HUD** pinned atop the Sidecar panel (enabled by default in App, configurable on both surfaces via `showNativeHudBar`).
  - Added two independent, default-`OFF`, strictly opt-in CDP Ambient Overlays: **Composer Context Ring** (left of `Turbo`/`Auto`/`Ask`/`Plan` with hover & pin frosted-glass Usage Card featuring clean single-column metric rows for TPS, TTFT, Cache Hit, USD + local currency, and bottom quick pill) and **Top-Right Status Bar + Model Quota Board** (tightest quota ring, context ring, speed / `Short sample` guard, cumulative tokens, Windows WCO spacer, narrow-window `···` overflow). Zero-patch & read-only boundaries: zero `app.asar`/binary patching, pure-Node RFC 6455 WebSocket client, Trusted-Types-safe Shadow DOM (zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`), authenticated loopback `POST /api/overlay/action` bridge (constant-time 256-bit `X-Monitor-Token` + strict loopback/Hub `Origin` + command allowlist), immediate unmount on toggle-off, and quiet `cdp_unavailable` degradation with platform launch guide.
- **52-Week Activity Heatmap Calendar, Multi-Source Telemetry, Multi-Currency & Exports (`src/cli-usage-scanner.ts`, `src/daily-store.ts`, `src/daily-ledger.ts`, `src/daily-archival.ts`, `src/webview-calendar-tab.ts`):** Added non-destructive **Live Today** merge from `DailyLedger` (zero rollover double-counting), fixed all Calendar totals to true additive tokens (`input + cacheRead + cacheCreation + output`), expanded default retention from 90 → **400 days** (`30–3650` configurable), added zero-dep strictly read-only `CliUsageScanner` for `~/.gemini/antigravity-cli` (SQLite `immutable=1` + JSONL fallback, mtime+size LRU cache, zero `-wal`/`-shm` sidecars), added `All / App / IDE / CLI` source filtering, **52-Week Heatmap** ↔ **Month Grid**, `Daily / Weekly / Monthly / This Year / All-Time` periods, `Tokens / API Cost` toggle, **9-currency** FX conversion (`USD`, `CNY`, `EUR`, `JPY`, `KRW`, `GBP`, `AUD`, `HKD`, `TWD` + custom FX rate), optional **Subscription Plan ROI** presets with non-billing disclaimer, RFC 4180 formula-safe **CSV / JSON export**, DST-safe UTC week/day math, and a **2-step Clear History** guard.
- **Orchestrator Base-Mapped Pricing & Full-Stack Role Attribution (`src/orchestrator-attribution.ts`, `src/pricing-store.ts`, `src/pricing-panel.ts`, `src/telemetry-metrics.ts`, `src/activity-panel.ts`, `src/webview-models-tab.ts`, `src/webview-overview-tab.ts`):** Combined live RPC `Orchestrator Settings` with read-only `~/.gemini/config/config.json` fallback (`userSettings.{orchestratorModel, orchestratorExecutorModel, useAiCredits}`); added **Mapped Base Pricing (Default)** (`M537`→Neon, `M667`→Carbon dated, `M681`→Argon dated, `M669`→Hydrogen) vs **Strict Mode** with custom override precedence & untouched-Save protection; surfaced auto-hiding **Orchestrator Split** cards, `Orchestrator / Executor / Subagent` role badges, `Switch Cold` (`cacheRead === 0`) cross-model switch detection, `Short sample` speed guard, dual context watermarks (**Compaction** cap + **200k** tier), effective per-1M rates in Models' Orchestrator Settings card, and interactive jargon tooltips.
- **App ↔ IDE Bidirectional Hot Sync, UI/a11y Polish & Cross-Platform Hardening (`src/durable-state.ts`, `src/discovery.ts`, `src/extension.ts`, `src/app/sidecar-runtime.ts`, `src/app/theme-adapter.ts`, `src/webview-panel.ts`):** Added `AppSettings` 3-way merge & bidirectional hot sync (`syncFromDurableStateIfChanged()`, `async deactivate()` awaiting flush, 9 new VS Code settings totaling 22), hardened `DurableState` lockfile with dead-PID reclamation, owner-token release & strict live-writer protection; added App-side **Low-Quota Warning Banner** (BYOK-suppressed), collapsed IDE-only status bar card in App, overrode Antigravity `/preload.js` inline body fallbacks to preserve Dark/HC WCAG contrast, wrapped `320px` settings headers cleanly, unified EN/ZH terminology (`账号信息`, `编排模型`/`执行模型`, `锁定主会话`), added dynamic WSL mount/home resolution (`drvfs`/`9p`/`wslpath`), fixed Windows `explorer.exe /select,` quoting for spaces & commas, and refreshed all 9 UI screenshots (`src/images/monitor-*.png`). Validated with **80/80 test files (1,462/1,462 tests)**, **24/24** live App Sidecar & bridge security checks, **432/432** App Sidecar Chromium layout cells + **332/332** axe-core WCAG 2.1 AA audits (**0 violations**), **16/16** real Chromium CDP Trusted-Types Shadow DOM checks, **742/742** installed IDE UI checks, and `agy plugin validate --strict` (**0 findings**). See the English-then-Chinese [1.17.6 release notes and validation](docs/releases/1.17.6.md).
- **Acknowledgments:** Built independently from scratch atop our own TypeScript core and official Sidecar / VSIX APIs without patching `app.asar` or copying third-party code, gratefully adding [`Lumidarin/agy-capsule`](https://github.com/Lumidarin/agy-capsule) (compact desktop capsule & composer-adjacent ring UX inspiration) and [`evenluo/agy-pulse`](https://github.com/evenluo/agy-pulse) (multi-period activity pulse heatmaps & analytics inspiration) alongside our v1.17.5 community acknowledgments.

### 中文

- **AI 智能体一句话安装 / 升级与零依赖跨平台安装器（`AGENTS.md`、`scripts/install-app-plugin.{mjs,sh,ps1}`、`scripts/package-app-plugin.mjs`）：** 新增仓库根目录中英双语 `AGENTS.md` 安全契约（零 `app.asar`/二进制修改、严禁强杀运行中的 Antigravity 进程、HTTPS GitHub 域名白名单 + 失败即中止的 `SHA256SUMS.txt` 校验、不破坏 `config.json` 的安全合并、零外部 npm 依赖），全面升级跨平台安装器支持 `--from-github`、`--upgrade`、`--install`（优先本地构建并自动回退 GitHub Releases）、`--status [--check-remote] [--json]`、`--uninstall` 与 `--print-cdp-guide`；扩展 `.sh`/`.ps1` 对内置 `agy-node` 与 Electron `ELECTRON_RUN_AS_NODE=1` 的自动探测；在打包器中输出 `dist/SHA256SUMS.txt`；更新 `SKILL.md` 升级指引并移除已废弃的 `CHANGELOG-v2.md`。
- **面板内自动 / 手动更新检查与一键安全自更新（`src/app/plugin-updater.ts`、`src/webview-settings-tab.ts`、`src/webview-about-tab.ts`）：** 新增基于条件 ETag（`If-None-Match` / `304`，开启 `autoCheckUpdates` 时每 6 小时节流一次，设置与关于页支持随时手动检查）的 GitHub Releases 检查；在 Antigravity App 中提供**立即升级**一键自更新（全重定向链 HTTPS + `443` 端口白名单、强制 `SHA256SUMS.txt` 校验、纯 Node 防路径穿越/符号链接/CRC-32 解压、原子备份替换与异常自动回滚及 Windows `EBUSY`/`EPERM` 兜底、安全关闭再开启热重载指引），在 Antigravity IDE 中提供 Open VSX 市场直达更新提示。
- **原生 Sidecar 精简 HUD 与严格按需开启的 CDP 悬浮层（`src/app/cdp-injector.ts`、`src/app/cdp-overlay-assets.ts`、`src/app/sidecar-server.ts`、`src/webview-document.ts`）：**
  - 新增固定于面板顶部的可折叠**原生精简 HUD**（零 CDP 依赖，App 端默认开启，双端均可通过 `showNativeHudBar` 控制）。
  - 新增两个独立且默认关闭的严格按需 CDP 悬浮层：**输入框上下文环**（位于 `Turbo`/`Auto`/`Ask`/`Plan` 左侧，悬停或钉选展开磨砂玻璃用量卡，单列清晰展示速度、TTFT、缓存命中、美元+本地币种与底部快捷胶囊）及**右上角状态条 + 模型配额看板**（最紧缺配额环、上下文环、速度/`短样本`保护、累计 Token、Windows WCO 避让与窄窗口 `···` 折叠）。100% 遵循使用规范：零 `app.asar`/二进制修改、纯 Node RFC 6455 WebSocket 客户端、严格兼容 Trusted Types CSP 的 Shadow DOM（零 `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`eval`）、本地回环鉴权 `POST /api/overlay/action` 桥接（常量时间 256-bit `X-Monitor-Token` + 严格回环/Hub `Origin` + 命令白名单）、关闭即瞬时卸载，未启用 CDP 时安静降级为原生 HUD 并附平台启动指引。
- **52 周活动热力图日历、多源遥测、多币种与安全导出（`src/cli-usage-scanner.ts`、`src/daily-store.ts`、`src/daily-ledger.ts`、`src/daily-archival.ts`、`src/webview-calendar-tab.ts`）：** 新增非破坏性**今日实时合并**（直接融合 `DailyLedger` 且跨午夜归档零重复计数），统一全部日历指标为真实相加式总 Token（`input + cacheRead + cacheCreation + output`），默认保留期由 90 天提升至 **400 天**（`30–3650` 天可调）；新增零依赖严格只读的 `~/.gemini/antigravity-cli` 扫描器（`CliUsageScanner`，SQLite `immutable=1` + JSONL 回退、mtime+size LRU 缓存、零 `-wal`/`-shm` 副文件）；支持 `全部 / App / IDE / CLI` 多源筛选、**52 周热力图** ↔ **月历网格**、`按日 / 按周 / 按月 / 本年 / 全部` 5 个周期、`Token / API 费用` 指标切换、**9 种币种**汇率换算（`USD`、`CNY`、`EUR`、`JPY`、`KRW`、`GBP`、`AUD`、`HKD`、`TWD` + 自定义汇率）、可选**订阅套餐回本（Plan ROI）**估算与免责声明、防公式注入的 RFC 4180 **CSV / JSON 导出**、DST 安全的 UTC 周/日计算及**两步清空历史**防误触确认栏。
- **编排模型基础映射定价与全链路角色归因（`src/orchestrator-attribution.ts`、`src/pricing-store.ts`、`src/pricing-panel.ts`、`src/telemetry-metrics.ts`、`src/activity-panel.ts`、`src/webview-models-tab.ts`、`src/webview-overview-tab.ts`）：** 结合实时 RPC 编排设置与只读 `~/.gemini/config/config.json` 回退（`userSettings.{orchestratorModel, orchestratorExecutorModel, useAiCredits}`）；新增**按基础模型映射（默认）**（`M537`→Neon、`M667`→Carbon 按日、`M681`→Argon 按日、`M669`→Hydrogen）与**严格模式**切换（保持自定义覆盖最高优先级且未修改行保存零伪覆盖）；提供自动隐藏的**编排拆分**卡片、`编排 / 执行 / 子智能体` 角色徽章、`切换冷启动`（`cacheRead === 0`）检测、`短样本`速度保护、双上下文水位线（**自动压缩**上限 + **200k** 档位）、模型页编排卡片内置每百万 tokens 有效费率及交互式术语提示。
- **App ↔ IDE 双向热同步、界面无障碍打磨与跨平台加固（`src/durable-state.ts`、`src/discovery.ts`、`src/extension.ts`、`src/app/sidecar-runtime.ts`、`src/app/theme-adapter.ts`、`src/webview-panel.ts`）：** 新增 `AppSettings` 三方合并与双向热同步（`syncFromDurableStateIfChanged()`、`async deactivate()` 等待刷盘、新增 9 项 VS Code 配置共 22 项），加固 `DurableState` 互斥锁支持死进程 PID 回收、持有者令牌校验与严防绕过活跃写入者；补齐 App 端**低配额预警横幅**（BYOK 自动静音）、在 App 中折叠仅限 IDE 的状态栏设置卡片、在 `theme-adapter.ts` 覆写宿主 `/preload.js` 内联样式以守卫深色/高对比度 WCAG 对比度、修复 `320px` 窄侧栏设置页换行、统一中英文术语（`账号信息`、`编排模型`/`执行模型`、`锁定主会话`）、新增 WSL 动态挂载与宿主目录解析（`drvfs`/`9p`/`wslpath`）、修复 Windows `explorer.exe /select,` 空格与逗号路径转义，并全量刷新 9 张界面截图（`src/images/monitor-*.png`）。通过 **80/80 个单元测试文件（1,462/1,462 项测试）**、**24/24** 实时 App Sidecar 与鉴权桥安全校验、**432/432** App Sidecar Chromium 布局单元 + **332/332** axe-core WCAG 2.1 AA 审计（**0 违规**）、**16/16** 真实 Chromium CDP Trusted-Types Shadow DOM 验证、**742/742** 已安装 IDE UI 矩阵检查及 `agy plugin validate --strict`（**0 告警**）。详见先英文后中文的 [1.17.6 发布说明与验证](docs/releases/1.17.6.md#中文)。
- **致谢：** 本版本继续基于自有 TypeScript 核心与官方 Sidecar / VSIX 接口从零独立实现（不修改 `app.asar`、不复制外部代码），在 v1.17.5 社区致谢基础上新增感谢 [`Lumidarin/agy-capsule`](https://github.com/Lumidarin/agy-capsule)（紧凑桌面胶囊与输入框旁悬浮环交互灵感）与 [`evenluo/agy-pulse`](https://github.com/evenluo/agy-pulse)（多周期活动脉搏热力图与统计看板灵感）。

## [1.17.5] - 2026-11-23

### English

- **Native Antigravity App (Desktop 2.0+ Sidecar Plugin):** Shipped full first-class Antigravity App support (`app-plugin/`, `src/app/`, `scripts/package-app-plugin.mjs`, `scripts/install-app-plugin.{mjs,sh,ps1}`):
  - **Dual UI entrypoints + Companion Skill:** Exposes compact `AUX_PANE` (`/`) and full-width `SIDEBAR` (`/full`) views via `sidecar.json` plus `skills/context-monitor/SKILL.md` (`sidecar://antigravity-context-monitor/context_monitor/`). Runs directly on Antigravity App's bundled Node runtime (`v24.22.0`) with **zero external npm runtime dependencies**, **zero LLM tool-schema token overhead**, and **zero `app.asar` patching or CDP hacks**.
  - **Shared zero-`vscode` document engine & live Sidecar runtime (`src/webview-document.ts`, `src/app/sidecar-runtime.ts`, `src/app/sidecar-server.ts`, `src/app/host-bridge.ts`, `src/app/theme-adapter.ts`):** Extracted the pure 9-tab Studio Telemetry Ledger document builder (`buildMonitorDocumentHtml` / `buildMonitorTabsPayload`) shared by both IDE and App Sidecar; added loopback HTTP/Sidecar server (`/`, `/full`, `/api/health`, ETag-diffed `/api/snapshot`, `/api/action`, `/assets/images/*.png`), browser-side visibility-gated ETag poller + `acquireVsCodeApi` polyfill (`host-bridge.ts`), full `dark`/`light`/`hc`/`hc-light` host CSS token bridging (`theme-adapter.ts`), and cross-platform zero-dependency `.zip` / `.tar.gz` packager & installers validated with **0 findings** by `agy plugin validate --strict`.
- **Context Composition Breakdown & Dual-Cap Clarity (`src/context-breakdown.ts`, `src/webview-overview-tab.ts`):** Added semantic category attribution (`system`, `rules_skills`, `plugins_mcp`, `subagents`, `user`, `assistant_thinking`, `tools`, `media_files`, `other`) with interactive **Bar View ↔ 20×5 (100-cell) Dot Matrix** switching, interactive `<ul class="ctx-legend">` cross-highlighting, **Dual-Cap** readout (`Effective Budget` vs `Native Ceiling`), honest measurement badges (`Measured`, `Estimated (Post-Compaction)`, `Estimated (Rewind)`, `Awaiting Generation`), compaction checkpoint saved-token chips, collapsible **Top 5 Largest Items**, and one-click **Copy `/context` Report** & **Copy Handoff Prompt** actions.
- **Header Conversation Switcher & Lock to Main Agent (`src/conversation-selector.ts`, `src/webview-document.ts`):** Added the compact Masthead Context Bar across both App and IDE surfaces with `Follow Active` / manual conversation pinning, **Lock to Main Agent** subagent-burst immunity, surface badges (`Antigravity App` / `Antigravity IDE`), stale-cache indicators, and full stale-telemetry clearing on conversation switches (`clearActiveContextTelemetry()`).
- **Turn-Level Cache Diagnostics (`src/turn-diagnostics.ts`, `src/activity-panel.ts`):** Added per-turn prompt-cache analysis comparing **Last-Turn** vs token-weighted **Session Cache Hit** rates, **Cold (`<10%`) / Partial (`10%–<70%`) / Warm (`≥70%`) Start** classification pills, and **`+Δ` net context growth** (with compaction/rewind drop indicators) inside **GM Data**.
- **Quota Burn-Rate Runway, Stale-Safe Fallback & `custom-*` Model Isolation (`src/quota-runway.ts`, `src/webview-overview-tab.ts`, `src/webview-models-tab.ts`):** Added rolling 45-minute jitter-filtered burn-rate tracking (`Safe before reset`, `Est. exhaust in ...`, `Quota exhausted`, `Quota recently recovered`), stale-safe cached snapshot retention (`Cached / Stale` banner with last-updated timestamp during transient RPC failures), and `custom-*` / BYOK / local model isolation suppressing irrelevant Google quota pool alerts.
- **Concurrent App + IDE Persistence, Discovery & WCAG 2.1 AA Hardening (`src/durable-state.ts`, `src/discovery.ts`, `src/i18n-core.ts`):** Added cross-platform atomic `O_CREAT | O_EXCL` lockfile protection (`state-v1.json.lock`, stale-lock recovery, `0o600` on POSIX, Windows NTFS `EPERM`/`EACCES`/`EBUSY` contention retry, 3-way merge, and unnotified external-change tracking) to `DurableState` so App and IDE run concurrently without clobbering shared history; added unified App + IDE surface-isolated discovery (`ANTIGRAVITY_LS_ADDRESS`, `daemon/hub_<port>.json` surface classification, Linux `/proc/<pid>` socket fallback); decoupled pure `i18n-core.ts`; and resolved all WCAG 2.1 AA contrast, `<title>`, `#privacyToggle` WCAG 2.5.3 `label-content-name-mismatch`, ARIA list structure, and scrollable-region focusability checks (**0/432 violations** on App Sidecar Chromium matrix; **739/739** IDE UI matrix PASS; **71/71 test files, 1,350/1,350 unit tests** PASS). See the English-then-Chinese [1.17.5 release notes and validation](docs/releases/1.17.5.md).
- **Acknowledgments:** Built independently from scratch atop our own TypeScript core and official Sidecar / VSIX APIs without patching `app.asar` or copying code, while gratefully acknowledging UX and architectural inspiration from the open-source Antigravity community: [`dimitr-io/antigravity-desktop-context`](https://github.com/dimitr-io/antigravity-desktop-context), [`elviscjn-cjn/antigravity-context-viewer`](https://github.com/elviscjn-cjn/antigravity-context-viewer), [`yuhuan-dev/antigravity-usage-monitor`](https://github.com/yuhuan-dev/antigravity-usage-monitor), [`ahmetdotsh/agy-context`](https://github.com/ahmetdotsh/agy-context) & [`agy-usage`](https://github.com/ahmetdotsh/agy-usage), [`arthurcavallari/antigravity-context-monitor`](https://github.com/arthurcavallari/antigravity-context-monitor) & [`antigravity-sidecar-kit`](https://github.com/arthurcavallari/antigravity-sidecar-kit), [`jule-x/antigravity-context-monitor`](https://github.com/jule-x/antigravity-context-monitor), [`bocai991/antigravity-quota-meter`](https://github.com/bocai991/antigravity-quota-meter), [`vladsboev-web/chat_tokens`](https://github.com/vladsboev-web/chat_tokens), and [`benedictusrey/Antigravity-Monitor`](https://github.com/benedictusrey/Antigravity-Monitor).

### 中文

- **原生 Antigravity App（桌面版 2.0+ Sidecar 插件）：** 正式支持 Antigravity App 原生 Sidecar 插件形态（`app-plugin/`、`src/app/`、`scripts/package-app-plugin.mjs`、`scripts/install-app-plugin.{mjs,sh,ps1}`）：
  - **双视图入口与配套 Skill：** 通过 `sidecar.json` 提供紧凑侧边栏 `AUX_PANE`（`/`）与全宽仪表盘 `SIDEBAR`（`/full`）双视图，并附带 `skills/context-monitor/SKILL.md`（支持 `sidecar://antigravity-context-monitor/context_monitor/` 一键唤起）。直接运行于 Antigravity App 内置 Node（`v24.22.0`），**零外部 npm 运行时依赖**、**零 LLM 工具 schema token 开销**、**零 `app.asar` 修改与零 CDP 注入**。
  - **零 `vscode` 共享文档引擎与实时 Sidecar 运行时（`src/webview-document.ts`、`src/app/sidecar-runtime.ts`、`src/app/sidecar-server.ts`、`src/app/host-bridge.ts`、`src/app/theme-adapter.ts`）：** 抽离纯 Node 9 页 Studio Telemetry Ledger 文档构建器（`buildMonitorDocumentHtml` / `buildMonitorTabsPayload`）供 IDE 与 App Sidecar 共用；实现本地回环 Sidecar 服务（`/`、`/full`、`/api/health`、ETag 增量 `/api/snapshot`、`/api/action`、`/assets/images/*.png`）、浏览器端可见性门控 ETag 轮询与 `acquireVsCodeApi` 桥接（`host-bridge.ts`）、完整 `dark`/`light`/`hc`/`hc-light` 宿主主题桥接（`theme-adapter.ts`），以及零依赖 `.zip` / `.tar.gz` 跨平台打包与安装脚本，通过 `agy plugin validate --strict` **0 告警**校验。
- **上下文构成明细与双上限标注（`src/context-breakdown.ts`、`src/webview-overview-tab.ts`）：** 新增 9 类语义上下文归因（`system`、`rules_skills`、`plugins_mcp`、`subagents`、`user`、`assistant_thinking`、`tools`、`media_files`、`other`），支持交互式**条形视图 ↔ 20×5（100 格）点阵视图**切换与语义 `<ul class="ctx-legend">` 图例联动高亮、**双上限（有效预算 vs 原生上限）**对照条、诚实测量徽章（`实测`、`估算（压缩后）`、`估算（回退重算）`、`等待生成`）、压缩检查点节省量标签、可折叠 **Top 5 最大占用项**，以及一键**复制 `/context` 报告**与**复制交接提示词**。
- **顶部会话切换器与锁定主会话（`src/conversation-selector.ts`、`src/webview-document.ts`）：** 在 App 与 IDE 双端页首新增紧凑上下文控制条，支持**跟随活跃会话**或手动固定任意对话、**锁定主会话（Lock to Main Agent）**防后台子智能体抢占视图、运行端与缓存保底徽章，以及会话切换时的陈旧遥测即时清理（`clearActiveContextTelemetry()`）。
- **逐轮提示词缓存诊断（`src/turn-diagnostics.ts`、`src/activity-panel.ts`）：** 在 **GM 数据**页新增**最近一轮 vs 会话累计缓存命中率**对比、**冷启动（`<10%`）/ 部分命中（`10%–<70%`）/ 热缓存启动（`≥70%`）**徽章，以及最近调用明细表的 **`+Δ` 上下文净增长**与压缩/回退骤降标识。
- **配额续航预测、断连缓存保底与 `custom-*` 模型隔离（`src/quota-runway.ts`、`src/webview-overview-tab.ts`、`src/webview-models-tab.ts`）：** 新增 45 分钟滚动窗口抖动过滤消耗速率与续航评估（`重置前充裕`、`预计耗尽 ...`、`配额已耗尽`、`配额刚恢复`）、本地 RPC 瞬时异常时保留上次快照并展示带时间戳的**缓存数据（待刷新）**横幅，以及 `custom-*` / BYOK / 本地自定义模型自动隔离与配额池预警静音。
- **App + IDE 并发原子锁持久化、跨平台发现与 WCAG 2.1 AA 加固（`src/durable-state.ts`、`src/discovery.ts`、`src/i18n-core.ts`）：** 为 `DurableState` 增加跨平台原子 `O_CREAT | O_EXCL` 文件锁（`state-v1.json.lock`、过期锁清理、POSIX `0o600` 权限、Windows NTFS `EPERM`/`EACCES`/`EBUSY` 争用重试、三方合并与外部变更通知标志），保障 App 与 IDE 同时运行互不覆盖共享历史；统一 App + IDE 后端隔离发现（`ANTIGRAVITY_LS_ADDRESS`、按端分类的 `daemon/hub_<port>.json`、Linux `/proc/<pid>` 兜底）；抽离零 `vscode` 依赖的 `i18n-core.ts`；全面修复对比度、`<title>`、`#privacyToggle` WCAG 2.5.3 `label-content-name-mismatch`、ARIA 列表结构与可滚动区域键盘聚焦（App Sidecar Chromium 432/432 矩阵 **0 违规**；已安装 IDE UI 矩阵 **739/739** 通过；单元测试 **71/71 个文件、1,350/1,350 项**全部通过）。详见先英文后中文的 [1.17.5 发布说明与验证](docs/releases/1.17.5.md#中文)。
- **致谢：** 本版本基于自有 TypeScript 核心与官方 Sidecar / VSIX 接口从零独立实现（不修改 `app.asar`、不复制外部代码），衷心感谢以下开源 Antigravity 社区项目在交互设计与工程实践上的启发：[`dimitr-io/antigravity-desktop-context`](https://github.com/dimitr-io/antigravity-desktop-context)、[`elviscjn-cjn/antigravity-context-viewer`](https://github.com/elviscjn-cjn/antigravity-context-viewer)、[`yuhuan-dev/antigravity-usage-monitor`](https://github.com/yuhuan-dev/antigravity-usage-monitor)、[`ahmetdotsh/agy-context`](https://github.com/ahmetdotsh/agy-context) 与 [`agy-usage`](https://github.com/ahmetdotsh/agy-usage)、[`arthurcavallari/antigravity-context-monitor`](https://github.com/arthurcavallari/antigravity-context-monitor) 与 [`antigravity-sidecar-kit`](https://github.com/arthurcavallari/antigravity-sidecar-kit)、[`jule-x/antigravity-context-monitor`](https://github.com/jule-x/antigravity-context-monitor)、[`bocai991/antigravity-quota-meter`](https://github.com/bocai991/antigravity-quota-meter)、[`vladsboev-web/chat_tokens`](https://github.com/vladsboev-web/chat_tokens) 及 [`benedictusrey/Antigravity-Monitor`](https://github.com/benedictusrey/Antigravity-Monitor)。

## [1.17.4] - 2026-11-22

### English

- **Status Bar Hover Tooltip flicker fix (3-layer elimination):** Eliminated the 5-second hover tooltip disappear/reappear blink caused by unconditional `StatusBarItem` setter writes interacting with VS Code's `markdownStringEqual()` object-identity check on `MarkdownString.isTrusted = { enabledCommands: [...] }`:
  - **Diff-guarded commits (`src/statusbar.ts`):** Consolidated all mutable `StatusBarItem` property assignments (`name`, `backgroundColor` by `ThemeColor.id`, `text`, `accessibilityInformation`, and `tooltip` by rendered Markdown string) into a single diff-guarded path while keeping the strict `isTrusted` command allowlist (`showDetails`, `refresh`) intact. Unchanged renders perform **zero** property assignments and emit zero IPC `$setEntry` updates.
  - **Caller hygiene (`src/extension.ts`):** Added structural change detection (`hasAuxiliaryMetadataChanged`) in `triggerLiveAuxiliaryMetadataRefresh()` so unchanged 10-second `OrchestratorSettings`/`UserQuotaSummary` polls skip redundant status bar & WebView refreshes; fixed the `!hadUiSummary` double-render bug when GM UI summary is still absent; stopped 5–15s disconnected `Initializing` ↔ `Disconnected` ping-pong while preserving `Initializing` feedback on explicit manual `Refresh`; and moved compression detection ahead of `statusBar.update()` for single-pass updates.
  - **Stabilized monotonic countdowns (`src/statusbar.ts`):** Unified each render onto a single `nowMs` snapshot with wall-clock minute alignment and per-pool ±45s `resetTime` jitter hysteresis (`stabilizeResetMinute` + bounded key pruning + account-switch clearing), eliminating staggered multi-pool ticks, `0m` / `2m → 0m` skips, and backward jitter jumps across the 60s boundary while preserving immediate `Ready` expiry.
- **Secondary-port TLS-first discovery & `GetUserStatus` shape validation (credits: `@AxelDZP`, PR #74):** Hardened `probeProcess()` (`src/discovery.ts`) so declared `--hub-port` / primary `hintPort` still probes HTTP first for `agy --hub`, while secondary ports discovered via `lsof`/`ss`/`netstat` after a primary port fails probe **HTTPS/TLS first** — eliminating spurious `HTTP 400` / Go `http: TLS handshake error` noise on paired TLS hub ports across Windows, macOS, Linux, and IPv6 `[::1]`. Tightened `GetUserStatus` validation in both `probeEndpoint()` (`src/discovery.ts`) and `fetchFullUserStatus()` (`src/tracker.ts`) to require a non-null, non-array `userStatus` object (rejecting `{}`, `null`, `[]`, and soft-200 error payloads).
- **Strict RFC 3339 / ISO-8601 epoch-0 & chronological pool reset handling (credits: `@AxelDZP`, PR #74):** Exported strict `parseStrictResetTimestamp()` (`src/tracker.ts`) with full calendar-date, leap-year, and timezone-offset validation (handling equivalent proto3 epoch-0 spellings like `1970-01-01T00:00:00.000Z` and `+00:00`, while rejecting loose `Date.parse` inputs like `'0'`, `'1970'`, `'2026-02-30T00:00:00Z'`, and invalid offsets). Applied `parsePositivePoolResetMs()` and chronological `comparePoolResetTimes()` across `groupModelConfigsByQuotaPool()`, `updateAccountSnapshot()`, `shouldSettleOnResetTimeChange()`, `baselineExpiredPoolsForAccount()`, proactive `DailyLedger` settlement, `checkCachedAccountResets()`, and `StatusBarManager`, preventing epoch-0 or malformed timestamps from triggering premature settlement or sorting ahead of valid reset times.
- **Regression suite & metadata:** Updated extension version and About fallback to `1.17.4` (`package.json`, `package-lock.json`, `src/webview-about-tab.ts`, refreshed `src/images/monitor-about.png`). Unit suite passes **60/60 test files (1,216/1,216 tests)** including `StatusBarItem` setter-spy zero-write tests, real ephemeral-TLS secondary-port discovery tests, and strict ISO/epoch-0 regressions. See the English-then-Chinese [1.17.4 release notes and validation](docs/releases/1.17.4.md).

### 中文

- **修复状态栏悬停摘要闪烁（三层根治）：** 彻底解决每隔数秒悬停摘要短暂消失再重现的问题（根因是轮询期间无条件写入 `StatusBarItem` 属性，触发 VS Code 跨 IPC 反序列化 `MarkdownString.isTrusted = { enabledCommands: [...] }` 后在 `markdownStringEqual()` 对象引用判等失败并销毁重建悬停框）：
  - **全属性差异门控提交（`src/statusbar.ts`）：** 将 `name`、`backgroundColor`（按 `ThemeColor.id` 比对）、`text`、`accessibilityInformation` 与 `tooltip`（按渲染后 Markdown 文本比对）统一收敛至差异门控路径，完整保留严格的 `isTrusted` 命令白名单（`showDetails`、`refresh`）。内容未变化时执行 **0** 次属性写入、发出 **0** 次 IPC `$setEntry` 更新。
  - **调用方去重与防抖（`src/extension.ts`）：** 在 `triggerLiveAuxiliaryMetadataRefresh()` 中新增结构化变更检测（`hasAuxiliaryMetadataChanged`），10 秒周期拉取结果无变化时跳过冗余状态栏与面板刷新；修复无 GM 摘要时 `!hadUiSummary` 导致的每次轮询双渲染；消除断连退避重试期间每 5–15 秒 `Initializing` ↔ `Disconnected` 来回闪烁（同时保留手动点击**刷新**时的 `Initializing` 反馈）；将压缩检测提前至 `statusBar.update()` 之前，避免两阶段刷新。
  - **单调稳定的倒计时（`src/statusbar.ts`）：** 单次渲染共用同一 `nowMs` 快照，引入分钟边界对齐与每配额池 ±45 秒 `resetTime` 抖动迟滞（`stabilizeResetMinute` + 逐帧清理失效键 + 账号切换清空），消除多配额池错峰跳变、`0m` / `2m → 0m` 跳档及 60 秒边界附近的倒退抖动，并保持到期瞬间立即切换 `就绪`。
- **次要端口 TLS 优先探测与 `GetUserStatus` 响应结构校验（致谢 `@AxelDZP`，PR #74）：** 加固 `probeProcess()`（`src/discovery.ts`），在 `agy --hub` 声明的 `--hub-port` / 主 `hintPort` 维持 HTTP 优先的同时，主端口失败后通过 `lsof`/`ss`/`netstat` 发现的次要端口改为 **HTTPS/TLS 优先探测**，消除 Windows、macOS、Linux 及 IPv6 `[::1]` 下对配对 TLS 端口产生的 `HTTP 400` / Go `http: TLS handshake error` 告警；同时在 `probeEndpoint()`（`src/discovery.ts`）与 `fetchFullUserStatus()`（`src/tracker.ts`）中强制校验 `userStatus` 为非 null 非数组对象（拒绝 `{}`、`null`、`[]` 与软 200 错误体）。
- **严格 RFC 3339 / ISO-8601 纪元零值与按时间顺序排序的配额池重置处理（致谢 `@AxelDZP`，PR #74）：** 在 `src/tracker.ts` 导出严格解析器 `parseStrictResetTimestamp()`（校验日历日期、闰年与时区偏移，统一识别 `1970-01-01T00:00:00.000Z` / `+00:00` 等价 proto3 纪元零值，拒绝 `'0'`、`'1970'`、`'2026-02-30T00:00:00Z'` 及非法偏移等宽松 `Date.parse` 输入），并将 `parsePositivePoolResetMs()` 与按 UTC 毫秒排序的 `comparePoolResetTimes()` 贯通至 `groupModelConfigsByQuotaPool()`、`updateAccountSnapshot()`、`shouldSettleOnResetTimeChange()`、`baselineExpiredPoolsForAccount()`、`DailyLedger` 主动结算、`checkCachedAccountResets()` 与 `StatusBarManager`，防止纪元零值或异常时间戳触发提前结算或排在有效重置时间之前。
- **回归测试与版本元数据：** 同步扩展版本与关于页兜底版本至 `1.17.4`（`package.json`、`package-lock.json`、`src/webview-about-tab.ts` 及刷新后的 `src/images/monitor-about.png`）。单元测试通过 **60/60 个测试文件（1,216/1,216 项测试）**，涵盖 `StatusBarItem` setter 零写入验证、真实临时 TLS 次要端口探测与严格 ISO/纪元零值回归。详见先英文后中文的 [1.17.4 发布说明与验证](docs/releases/1.17.4.md#中文)。

## [1.17.3] - 2026-11-22

### English

- **Backend discovery fix (`Context: Unavailable` / `agy` v1.5.14+ compatibility):** Replaced the single-endpoint `GetUnleashData` CSRF probe (which began returning HTTP 404 after `agy` v1.5.14 / LS 2.34.0 removed `GetUnleashData`) with a resilient multi-endpoint probe chain (`GetStatus → GetUnleashData → GetUserStatus`) treating 404/501 as unsupported-endpoint fallback rather than invalid CSRF. Added `daemon/hub_<port>.json` & direct-hint discovery fallback, hardened Windows (`powershell.exe` UTF-8 + `Get-CimInstance` + `netstat` + `localhost`), macOS (`/usr/sbin/lsof`), Linux (`ps -axww` + `/usr/sbin/ss`), and IPv6 (`[::1]`) loopback parsing, and tightened `isSameBackendConnection` / `doesConnectionMatchActiveHint` so backend restarts or port/protocol/token rotations trigger immediate reconnect.
- **Custom Orchestrator Mode, Orchestrator Settings & 512K Gemini 4 catalog:** Added live **Orchestrator Settings** discovery via `JetboxSubscribeToState` (Connect streaming frame 1) paired with `GetMendelFlags` (`orchestrator-model-roles`), surfacing active **Orchestrator Model** and **Executor Model** (Default vs Custom/Pinned) in **Models** and cross-pool `Planner → Executor` routing pills in **Overview** and Hover Tooltip (e.g., `Claude Opus 5.5` + `Gemini 4 Hydrogen`, `Gemini 4 Neon` + `Claude Sonnet 5.5`). Aligned `Extra High` / `超高` thinking-effort labeling across Gemini 4 Neon & Hydrogen, updated Gemini 4 & Orchestrator checkpointer compression limits to `512,000`, registered `M669` (`Gemini 4 Hydrogen (Orchestrator)`), `M530`/`M531` (`Gemini 4 Hydrogen (Tiered High / Tiered XHigh)`), and `M578` (`Gemini 4 Hydrogen (Sonar)`), and surfaced GPT-OSS 120B `Notice` sunset badges.
- **Official model pricing (verified 2026-11-22, USD):** Added official `Gemini 4 Neon` flat-1M pricing (`$3.00 / $15.00 / $0.15` per 1M input/output/cacheRead; automatic zero-cost reconciliation/backfill for historical calls), corrected `Claude Sonnet 5.5` cache read rate (`$0.20 → $0.10`), bounded `Gemini 3.6 Flash` intro pricing schedule to `[2026-08-13, 2027-01-01)`, added 45-day upcoming rate-change countdown banners (Carbon/Argon `2026-12-01` 2×, Flash `2027-01-01` 2×), guarded undated calls and unpriced/internal models (`M537`, `M667`, `M681`, `M669`, `M578`, `M21`) from fake `$0.00` totals, displayed USD API reference prices on **Models** spec cards, and consolidated hardened USD cost/savings/rate formatting in `src/pricing-store.ts`.
- **Dual-Window Quota (`5-Hour` + `Weekly`):** Integrated `RetrieveUserQuotaSummary` to render synchronized **5-Hour** and **Weekly** remaining gauges and reset countdowns (with floored sub-100% precision like `99.3%` and `<1%` floor, plus graceful 5h-only fallback) across **Overview**, **Models**, **Profile**, and Status Bar Hover Tooltip.
- **Priority-tiered Hover Tooltip overhaul & GM Data Recent Calls Ledger:** Rebuilt Status Bar hover rendering on `src/tooltip-budget.ts` (`P0`–`P5` zoom-aware line budgets across `compact` / `auto` / `full`, protecting `Quota remaining` from ever dropping), adding the **Latest Call** 4-column micro-table (Fresh In, Output + thinking %, Cache Hit %, Cost, TTFT & Total Latency, noise-gated Speed, Status), **Session & Today Cost** + positive Cache Savings + Effective Blended Input Rate, **Orchestrator Split**, event alerts (rate-change countdown, model sunset notice, retry waste, AI credits), 1-click trusted footer links (`Overview · Activity · Cost · Models · Settings · Refresh`), and opt-in `statusBar.showSessionCost`. Added the collapsible, keyboard-accessible **Recent Calls Ledger** (`#recentCallsLedger`) in **GM Data**, dynamic `package.json` version pill in **About**, and WCAG 2.1 AA scrollable-region focusability fix. Unit suite passes **60/60 test files (1,188/1,188 tests)** and full Chromium UI matrix passes **739/739 checks**. See the English-then-Chinese [1.17.3 release notes and validation](docs/releases/1.17.3.md).

### 中文

- **后端发现修复（彻底解决 `上下文: 不可用` / 适配 `agy` v1.5.14+）：** 将单一 `GetUnleashData` CSRF 探测（在 `agy` v1.5.14 / LS 2.34.0 移除该接口后持续返回 HTTP 404）升级为多端点探测链（`GetStatus → GetUnleashData → GetUserStatus`），把 404/501 识别为端点不支持并自动回退，而非误判 CSRF 失效；新增 `daemon/hub_<port>.json` 与直连线索发现回退；加固 Windows（`powershell.exe` UTF-8 + `Get-CimInstance` + `netstat` + `localhost`）、macOS（`/usr/sbin/lsof`）、Linux（`ps -axww` + `/usr/sbin/ss`）与 IPv6（`[::1]`）解析；强化 `isSameBackendConnection` / `doesConnectionMatchActiveHint` 实现后端重启或端口/协议/CSRF 凭证变化时即时重连。
- **自定义编排器模式、编排器设置与 512K Gemini 4 目录：** 通过 `JetboxSubscribeToState`（Connect 流首帧）与 `GetMendelFlags`（`orchestrator-model-roles`）实时获取**编排器设置**，在**模型**页展示当前**编排器模型**与**执行器模型**（默认 / 自定义已指定），并在**总览**页与悬停摘要展示跨配额池 `规划 → 执行` 路由标签（如 `Claude Opus 5.5` + `Gemini 4 Hydrogen`、`Gemini 4 Neon` + `Claude Sonnet 5.5`）；统一 Neon 与 Hydrogen 的 `Extra High / 超高` 思考档位命名；同步 Gemini 4 及编排器检查点压缩上限至 `512,000`；注册 `M669`（`Gemini 4 Hydrogen (Orchestrator)`）、`M530`/`M531`（`Gemini 4 Hydrogen (Tiered High / Tiered XHigh)`）与 `M578`（`Gemini 4 Hydrogen (Sonar)`）；展示 GPT-OSS 120B 琥珀色 `Notice / 提示` 下线提醒。
- **官方模型定价（2026-11-22 核实，USD）：** 新增官方 `Gemini 4 Neon` 全 1M 单一定价（输入 `$3.00` / 输出 `$15.00` / 缓存读取 `$0.15` 每百万 tokens，并自动回填历史零费用调用）；修正 `Claude Sonnet 5.5` 缓存读取单价（`$0.20 → $0.10`）；限定 `Gemini 3.6 Flash` 优惠期为 `[2026-08-13, 2027-01-01)`；新增 45 天内官方定时调价倒计时横幅（Carbon/Argon `2026-12-01` 恢复 2× 标准价、Flash `2027-01-01` 恢复 2× 标准价）；对缺日期调用与未定价/内部模型（`M537`、`M667`、`M681`、`M669`、`M578`、`M21`）严格诚实标示未定价（绝不伪造 `$0.00`）；在**模型**规格卡片增加美元 API 参考价，并在 `src/pricing-store.ts` 统一加固纯美元格式化边界。
- **双窗口配额（`5 小时` + `每周`）：** 接入 `RetrieveUserQuotaSummary` 在**总览**、**模型**、**个人**页及状态栏悬停摘要同步展示 **5 小时**与**每周**双窗口剩余配额条与重置倒计时（采用 `99.3%` 向下取整防误显 `100%` 及 `<1%` 下限保护，缺失周窗口时优雅回退至单窗口模式）。
- **分层优先级悬停摘要重构与 GM 数据最近调用明细表：** 基于 `src/tooltip-budget.ts`（`P0`–`P5` 缩放自适应行数预算，确保**剩余配额**永不丢失）全面重构状态栏悬停摘要，新增**最近一次调用** 4 列微表（新输入、输出与思考占比、缓存命中率、单次费用、首字与总耗时、去噪速度、状态）、**会话与今日费用** + 缓存节省 + 综合输入均价、**编排拆分**、事件提醒（调价倒计时、模型下线提示、重试开销、AI 积分）、一键跳转页脚（`总览 · 活动 · 成本 · 模型 · 设置 · 刷新`）及可选状态栏会话费用开关（`statusBar.showSessionCost`）；在 **GM 数据**页新增可折叠且支持键盘滚动的**最近调用明细表**（`#recentCallsLedger`）；**关于**页改为动态读取 `package.json` 版本号；修复 WCAG 2.1 AA 可滚动区域无障碍聚焦问题。单元测试通过 **60/60 个文件（1,188/1,188 项测试）**，完整 Chromium 矩阵通过 **739/739 项检查**。详见先英文后中文的 [1.17.3 发布说明与验证](docs/releases/1.17.3.md#中文)。

## [1.17.2] - 2026-11-19

### English

- **Model generation speed (`tok/s`), TTFT (Cached vs Uncached) & First-Token / Prompt Cache telemetry:** Added pure telemetry engine `src/telemetry-metrics.ts` built on verified Antigravity protobuf semantics — decode-only `streamingSeconds` (excluding TTFT), additive `totalPromptTokens = inputTokens + cacheReadTokens + cacheCreationTokens`, inclusive `outputTokens` separating explicit and Gemini implicit thinking into visible response speed, time-weighted ratio-of-sums throughput, two-gate noise filters (`≥ 0.05s & ≥ 2 tokens` hard validity; `≥ 0.25s & ≥ 10 tokens` representative spread), Cached vs Uncached TTFT speedup comparison, internal compaction exclusion, and unpriced USD savings guards (never fabricating `$0.00`). Surfaced across **Overview** (4-cell L2 `.overview-telemetry-strip`), **GM Data** (account-filtered KPI strip, 2-column **Speed & First-Token Cache Ledger** `#telemetryLedgerSection` with proportional Cached vs Uncached TTFT bars and a 3-segment Prompt Cache bar, unified `Calls`-first per-model speed & token-weighted cache cards, and per-step/per-turn timeline telemetry pills), **Calendar** (archived speed `.cal-chip-speed`, adaptive TTFT, and token-weighted cache hit rate), and **Status Bar / Hover** (opt-in `statusBar.showSpeed` & `statusBar.showCacheHit` toggles, default `false` and hidden on cold start, plus `compact`/`auto`/`full` hover telemetry).
- **GM, Activity & v1-compatible persistence telemetry fixes:** Fixed zero-TTFT and zero-streaming dilution in `GMModelStats` merges (`src/gm/summary.ts`, `src/activity/helpers.ts`), replaced misleading call-ratio-only `100%` cache readouts with token-weighted prompt cache hit rates (`cacheRead / totalPromptTokens`) paired with call-hit ratios, aligned GM Data KPI totals with account-filtered summaries, preserved `gmResponseTokens` and `gmCacheCreationTokens` on `StepEvent`, and extended `DailyLedger` → `DailyArchival` → `DailyStore` with backward-compatible optional v1 timing and cache-token persistence so Calendar retains accurate archived speed, TTFT, and token-weighted cache hit rates across rollovers.
- **Studio Telemetry Ledger UI redesign (all 9 views):** Rebuilt the monitor panel with studio-neutral **Obsidian Slate Dark**, **Alabaster Studio Light**, and native **High-Contrast** themes (`src/webview-editorial-styles.ts`), sticky hairline masthead with a 2px sliding Studio Cobalt tab indicator, Zero-Songti CJK/Latin typography, structured bilingual subordination (`tBiHtml`), semantic health meters, 4-series Cost chart palette, unified `32px` tactile controls, WCAG 2.1 AA contrast, and zero horizontal overflow across `320px–1440px`.
- **Status bar, hover summary & Overview:** Upgraded the bottom-right status bar and native Markdown hover tooltip with `auto` / `compact` / `full` densities, opt-in speed & cache hit toggles (`statusBar.showSpeed` / `statusBar.showCacheHit`), live Speed / TTFT / Prompt Cache hover telemetry, used + remaining context tokens, exact reset clock time + countdown across all densities (eliminating cross-pool reset leaks and proto3 epoch artifacts), unknown-safe AI credits, and allowlisted quick links to **Overview**, **Models**, and **Settings**.
- **Universal base-model effort merging:** Collapsed verified thinking-effort variants into single base-model families across Gemini 4 Neon/Hydrogen/Carbon/Argon, Flash, Pro, Claude Opus/Sonnet/Haiku, GPT-OSS, legacy placeholders, and guarded future catalog families — keeping Orchestrators distinct and preserving exact per-effort IDs in Model Info, GM Data, and Cost.
- **Gemini 4 Neon & Orchestrator (Neon):** Registered `Gemini 4 Neon` Low / Medium / High / Extra (`M534`/`M533`/`M532`/`M535`) and `Orchestrator (Neon)` (`M537`, configured `M669` execution route) with 512,000 live compression limits, shared Gemini quota, and independent usage/custom pricing.
- **Modernized Profile & unknown-safe AI credits:** Retired legacy Prompt and Flow quota counters across Profile, Account Popover, and restored snapshots; added `src/account-credits.ts` to deduplicate and localize Google AI credits, labeling unreported/ambiguous readings **Not reported** (never fabricated `0`) alongside shared model quota pools, default-on privacy masking, per-account monthly expiry day, and collapsible plan limits/capabilities.
- **Cross-platform & i18n fixes:** Hardened Windows/Linux URI normalization, locale-stable number formatting, CRLF-safe hover truncation, unknown-safe quota fractions, natural Chinese developer terminology (`tokens`/`Token`, `个人`, `精简`), localized Sessions badges, and bilingual Calendar/GM Data/About layouts. Unit suite passes **57/57 test files (1,076/1,076 tests)**. See the English-then-Chinese [1.17.2 release notes and validation](docs/releases/1.17.2.md).

### 中文

- **模型生成速度（`tok/s`）、首字延迟（缓存 vs 非缓存）与首字/提示词缓存遥测：** 新增纯计算引擎 `src/telemetry-metrics.ts`，严格遵循已核实的 Antigravity protobuf 语义——仅解码 `streamingSeconds`（不含 TTFT）、相加式 `totalPromptTokens = inputTokens + cacheReadTokens + cacheCreationTokens`、含显式与 Gemini 隐式思考的可见输出速度拆分、总和比值时间加权吞吐、双层噪声过滤（硬有效性 `≥ 0.05s 且 ≥ 2 tokens`；代表性分布 `≥ 0.25s 且 ≥ 10 tokens`）、缓存 vs 非缓存 TTFT 加速对比、保守内部压缩调用剔除，以及未定价 USD 节省保护（绝不伪造 `$0.00`）。全面集成至**总览**（4 格 L2 `.overview-telemetry-strip`）、**GM 数据**（按账号过滤 KPI 条、双列**生成速度与首字缓存账本** `#telemetryLedgerSection` 含缓存 vs 非缓存 TTFT 比例条与 3 段式提示词缓存进度条、统一 `调用` 优先的逐模型速度与 token 加权缓存卡片，以及逐步骤/逐轮次时间线遥测标签）、**日历**（归档速度 `.cal-chip-speed`、自适应 TTFT 与 token 加权缓存命中率）和**状态栏/悬停摘要**（默认关闭且冷启动自动隐藏的 `statusBar.showSpeed` / `statusBar.showCacheHit` 可选开关，以及 `compact`/`auto`/`full` 悬停遥测）。
- **GM、活动层与 v1 兼容持久化遥测修复：** 修复 `GMModelStats` 合并中零 TTFT / 零流耗时稀释均值的问题（`src/gm/summary.ts`、`src/activity/helpers.ts`）；将易误导的纯调用级 `100%` 缓存命中率替换为按 token 加权的提示词缓存命中率（`cacheRead / totalPromptTokens`）并辅以调用命中比；对齐 GM 数据 KPI 与按账号过滤摘要；在 `StepEvent` 中保留 `gmResponseTokens` 与 `gmCacheCreationTokens`；并在保持 v1 架构完全向后兼容的前提下扩展 `DailyLedger` → `DailyArchival` → `DailyStore` 的可选耗时与缓存 token 字段，使日历跨日结归档后仍保留准确的速度、TTFT 与 token 加权缓存命中率。
- **Studio Telemetry Ledger 界面重做（全部 9 页）：** 全新构建 **Obsidian Slate 深色**、**Alabaster Studio 浅色**与原生**高对比度**主题（`src/webview-editorial-styles.ts`），配备吸顶细线页首与 2px Studio Cobalt 滑动标签指示条、零宋体中英文排版、主次双语布局（`tBiHtml`）、语义健康进度条、成本四色图表色板、统一 `32px` 触感控件、WCAG 2.1 AA 对比度及 `320px–1440px` 零横向溢出。
- **状态栏、悬停摘要与总览：** 升级右下角状态栏与原生 Markdown 悬停摘要，支持**自动（`auto`）** / **精简（`compact`）** / **完整（`full`）**三种密度、可选开启的速度与缓存命中开关（`statusBar.showSpeed` / `statusBar.showCacheHit`）、实时速度/TTFT/提示词缓存悬停遥测、上下文已用与可用余量、全密度精确重置时刻与倒计时（消除跨池重置时间串扰与 proto3 纪元异常）、未知安全 AI 积分，以及直达**总览**、**模型**和**设置**的白名单链接。
- **跨家族通用思考档位合并：** 自动将 Gemini 4 Neon/Hydrogen/Carbon/Argon、Flash、Pro、Claude Opus/Sonnet/Haiku、GPT-OSS、历史占位 ID 及受约束新家族的思考档位按基础模型家族合并；保持各 Orchestrator 独立展示，并在模型信息、GM 数据与成本页保留独立档位 ID。
- **Gemini 4 Neon 与 Orchestrator (Neon)：** 注册 `Gemini 4 Neon` 低 / 中 / 高 / 超高四档（`M534`/`M533`/`M532`/`M535`）及 `Orchestrator (Neon)`（`M537`，配置 `M669` 执行路由），同步 512,000 实时压缩上限、共享 Gemini 配额并保留独立用量与自定义定价。
- **重构「个人」页与未知安全 AI 积分：** 在个人页、顶部账号面板及历史快照恢复中彻底移除旧 Prompt / Flow 计数；新增 `src/account-credits.ts` 归一化并本地化 Google AI 积分，缺失/冲突读数标为**未上报**（绝不伪造 `0`），并呈现共享模型配额池、默认开启的隐私遮罩、按账号配置的每月积分到期日及可折叠计划限制与功能配置。
- **跨平台与国际化修复：** 强化 Windows/Linux 路径归一化、跨区域稳定数字格式化、CRLF 安全悬停截断与异常配额比例防护；统一中文开发者术语（`tokens`/`Token`、`个人`、`精简`），本地化会话页状态/存储徽章并修复双语模式下的日历、GM 数据与关于页排版。单元测试通过 **57/57 个文件（1,076/1,076 项测试）**。详见先英文后中文的 [1.17.2 发布说明与验证](docs/releases/1.17.2.md#中文)。

## [1.17.1] - 2026-11-13

### English

- Support Orchestrator (Carbon) M667 and Orchestrator (Argon) M681 with verified distinct output limits and their shared hidden M669 execution model. Preserve the old Orchestrator alias and history.
- Group both coordinators into Gemini shared quota while retaining independent usage and custom prices. Prevent the legacy Orchestrator custom rate from leaking into Argon; expose all three price editors even before usage exists.
- Add split-model, alias, malformed-input, live-metadata, account-catalog, pricing, persistence and three-language regressions. Repackage and install 1.17.1 for actual IDE testing; see [validation and limitations](docs/releases/1.17.1.md#validation).

### 中文

- 支持 Orchestrator (Carbon) M667 与 Orchestrator (Argon) M681，核实不同输出上限及共享隐藏执行模型 M669，保留旧 Orchestrator 别名和历史。
- 两种协调模型均归入 Gemini 共享额度，独立保留用量和自定义价格；防止旧 Orchestrator 自定义费率串入 Argon，无调用时也提供三个独立价格编辑器。
- 增加模型拆分、别名、异常输入、实时元数据、账号目录、计价、持久化和三语言回归。重新打包安装 1.17.1 做真实 IDE 测试；详见[验证与限制](docs/releases/1.17.1.md#验证)。

## [1.17.0] - 2026-11-13

### English

- Publishes the complete Hydrogen and Orchestrator update under a new, increasing version because Open VSX extension versions are immutable, including removed versions. Use `antigravity-context-monitor-1.17.0.vsix`; do not attempt to republish 1.16.21.
- Includes all four Hydrogen efforts, Orchestrator M667/M669 delegation with shared Gemini quota and separate accounting, corrected workflow call timestamps/enrichment, and protection against false compression on model switches.
- Updates the manifest, lockfile, About page, installation instructions and bilingual release documentation. Model/accounting runtime is unchanged from the validated functional build; unknown standalone Orchestrator prices remain explicit.
- GitHub build/test CI remains removed. Local checks and installed-package validation are documented in [1.17.0 release notes](docs/releases/1.17.0.md#validation).

### 中文

- 将完整 Hydrogen 与 Orchestrator 更新发布为递增的新版本，解决 Open VSX 的版本不可变限制（已移除版本也不能复用）。请使用 `antigravity-context-monitor-1.17.0.vsix`，不再尝试重新发布 1.16.21。
- 包含 Hydrogen 四档、Orchestrator M667/M669 委派、Gemini 共享额度及独立记账、工作流调用时间/关联修复，以及模型切换误报压缩防护。
- 同步清单、锁文件、About 页、安装说明及中英文发布文档。模型/记账运行逻辑与已验收功能版一致，独立 Orchestrator 未核实价格仍明确显示未知。
- GitHub 编译测试 CI 继续移除，本地检查与安装包验证见 [1.17.0 发布说明](docs/releases/1.17.0.md#验证)。

## [1.16.21] - 2026-11-13

### English

- **CI policy:** Disables the GitHub build/test workflow and removes `verify.yml`; outstanding runs are cancelled. Local compilation, Vitest, and installed-IDE validation remain available. This packaging/documentation update does not change extension runtime code.

- **Orchestrator amendment:** Registers M667 coordinator and hidden M669 worker, exposes localized delegation metadata, keeps unverified prices independently editable, and fixes shared execution-ID timestamp/enrichment ambiguity and false compression across underlying model changes. Three additional real IDE requests produced nine distinct calls, including actual 4+3 coordinator/worker delegation; synthetic code passed five tests. Adds 24 route/pricing browser checks, for 174 total. Reinstall this amended 1.16.21 VSIX; the same version number now identifies a revised artifact.

Adds **Gemini 4 Hydrogen Low / Medium / High / Extra**, retaining existing models and history.

- **Verified identity and metadata:** Low / Medium / High / Extra map to `M527` / `M526` / `M525` / `M528`. The fourth tier is `gemini-4-hydrogen-xhigh`, labeled XHigh by the backend and Extra in the IDE menu; its thinking level is **100**. All four report 1,048,576 context, 262,144 maximum output, 256,000 compression, and 50,000 checkpoint-threshold tokens.
- **Tier and quota boundaries:** Extra/XHigh and localized aliases retain one fourth-tier identity. Family-only responses preserve the requested effort; malformed names and conflicting learned aliases cannot acquire a known tier or price. Hydrogen and Orchestrator share the Gemini allowance; coordinator and worker accounting remains distinct. Current account catalogs, empty states, per-tier history, and custom prices remain distinct.
- **Live rename and quota guards:** Account-specific display names retain verified built-in prices without overriding custom display-name rates. Dynamic shared-pool inference requires both an effort-specific branded catalog ID and matching provider; M667/M669 are explicitly registered in the Gemini pool, while unknown future models retain the guarded inference.
- **Reference pricing and i18n:** [Official Hydrogen Standard API prices](https://aistudio.google.com/docs/pricing#gemini-4-hydrogen), checked 2026-11-13, are $1.50 input / $7.50 output including thinking / $0.075 implicit cache reads per million tokens. No Carbon/Argon date schedule or explicit cache-write fee applies. Quota efforts support English, Chinese, and bilingual labels, including Extra / 超高.
- **Release validation:** The rebuilt 1.16.21 package, installed IDE tests, automated regressions, browser fixtures, and platform limitations are tracked in the English-then-Chinese [release notes](docs/releases/1.16.21.md#validation). Compilation and 899 tests in 50 files passed; 47 installed JavaScript files matched the build, and live checks covered 21 chat entries, one image entry, and eight real Hydrogen replies, including Low → Extra → High → Medium in one conversation. Installed-code browser fixtures passed 36 display, 9 ordinary corner, 60 interaction, 21 header, and 24 quota-edge checks. Native three-language and light/dark UI checks passed. Native Windows/Linux IDE tests were not performed. Hosted build/test CI is now disabled; the recorded local platform-mocked tests remain distinct from native verification.

### 中文

- **CI 策略：** 停用 GitHub 自动编译/测试工作流并移除 `verify.yml`，取消未完成任务。保留本地编译、Vitest 和 IDE 安装验证。本次文档/打包更新不改变插件运行代码。

- **Orchestrator 补充：** 注册 M667 协调及隐藏 M669 执行模型，显示本地化委派关系，未知费率分别自定义；修复共享 execution ID 的时间/关联歧义及底层模型切换误报压缩。新增三个真实 IDE 请求共九次调用，包含实际 4+3 协调/执行委派，合成代码通过五项测试；增加 24 项委派/价格浏览器检查，共 174 项。请重新安装修正版 1.16.21；版本号相同，安装包已更新。

新增 **Gemini 4 Hydrogen Low / Medium / High / Extra**，保留既有模型与历史。

- **实测身份与元数据：** Low / Medium / High / Extra 对应 `M527` / `M526` / `M525` / `M528`。第四档 catalog 为 `gemini-4-hydrogen-xhigh`，后端称 XHigh、IDE 菜单称 Extra，思考力度为 **100**。四档上下文 1,048,576、最大输出 262,144、压缩上限 256,000、检查点阈值 50,000 token。
- **档位与配额边界：** Extra/XHigh 与本地化别名保持同一第四档身份；家族响应保留请求力度，异常名称与冲突学习别名不能误套已知档位或价格。Hydrogen 与 Orchestrator 均归入 Gemini 共享池，协调/执行调用仍独立记账。保留账号实际目录、空态、逐档历史与自定义价格的独立性。
- **实时改名与配额保护：** 账号独立显示名仍使用已验证内置价格，同时保留自定义显示名费率优先级。动态共享池推断须同时满足家族明确档位 catalog ID 和匹配提供商；M667/M669 已明确归入 Gemini 池，其他未知未来模型仍使用受约束的推断。
- **参考计价与国际化：** 2026-11-13 核实的 [Hydrogen 官方 Standard API 价格](https://aistudio.google.com/docs/pricing#gemini-4-hydrogen) 为每百万 token 输入 $1.50 / 含思考输出 $7.50 / 隐式缓存读取 $0.075，不套用 Carbon/Argon 日期费率或显式缓存写入费。额度档位支持英文、中文和双语，包含 Extra / 超高。
- **发布验收：** 重新打包的 1.16.21、安装后 IDE 测试、自动回归、浏览器 fixtures 与平台限制统一记录在先英文后中文的[发布说明](docs/releases/1.16.21.md#验证)。编译与 50 个文件的 899 项测试通过，47 个安装 JavaScript 文件与构建一致；实时核实 21 个聊天条目、一个图片条目及八次真实 Hydrogen 回复（含同会话 Low → Extra → High → Medium）。安装代码浏览器 fixtures 通过 36 项展示、9 项普通边界、60 项交互、21 项顶部和 24 项配额边界检查；原生三语言及浅/深色 UI 检查通过。未执行 Windows/Linux 原生 IDE 测试。托管编译/测试 CI 现已停用；已有本地平台 mock 结果与原生验证分别报告。

## [1.16.20] - 2026-11-11

### English

Adds **Gemini 4 Carbon Low / Medium / High**, preserving existing model identities and saved history.

- **Verified IDE metadata:** Low / Medium / High map to `M438` / `M437` / `M427` and `gemini-4-carbon-{low,medium,high}`. Each tier reports 1,048,576 model-context tokens, 262,144 maximum output tokens, a 256,000 compression limit, and a separate 50,000 checkpoint threshold. Thinking levels are 1 / 2 / 3; no fixed thinking budget is inferred.
- **Identity and quota:** Placeholder IDs, catalog aliases, English/Chinese tier labels, context tracking, GM data, and persisted usage share one identity path. Family-only responses cannot overwrite a known tier. Carbon joins the Gemini quota pool and precedes Argon when no current model or live recommendation takes priority.
- **Alias and price boundaries:** Rejects concatenated names such as `Gemini 4 CarbonHigh`, unmatched parentheses, and unsupported effort labels instead of inferring a known identity or family price. Conflicting uppercase/catalog or Chinese-label aliases cannot overwrite registered effort tiers.
- **Shared quota pools:** Model Quota shows two cards: Gemini (Carbon, Argon, and Flash; nine current tiers) and Claude / GPT (Opus, Sonnet, and GPT-OSS; seven current tiers). Each pool lists available families and efforts. Percentages are not summed or averaged; inconsistent data uses ranges and per-model details, and missing data remains explicit. Unknown and image identities stay separate. Model Info, GM statistics, and pricing retain each effort tier. Installed-IDE checks verified both pools and all six family rows in English, Chinese, and bilingual modes.
- **Official dated pricing:** [Carbon Standard API rates](https://aistudio.google.com/docs/pricing#gemini-4-carbon), verified 2026-11-11, are $2 input / $10 output including thinking / $0.10 implicit cache reads per million tokens through 2026-11-30, then $4 / $20 / $0.20 from 2026-12-01. Call UTC dates select rates; custom family/tier prices and archived totals keep precedence. Carbon and Argon retain separate pricing identities. No explicit cache-write fee is added; unknown-model prices remain explicitly unavailable.
- **Validation and documentation:** Local compilation and **753 tests in 46 files** passed; all **47 installed JavaScript files** matched compiled output. Live checks verified 16 chat entries, one image entry, six Carbon text requests, shared-pool/model cards, and About 1.16.20 / IDE 2.6.0. Browser fixtures passed **36/36** display, **9/9** ordinary corner, **54/54** interaction, **21/21** header-boundary, and **18/18** quota-edge cases, with no accessibility violations. Native light/dark and three-language checks passed; Chinese, Light Modern, and Carbon Medium were restored. A hosted-runner account lock prevented all three [CI jobs](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/runs/42900949800) from starting; Windows/Linux native CI and native IDE behavior were not verified. English-then-Chinese [release notes](docs/releases/1.16.20.md) distinguish those limits from local platform-mocked tests.

### 中文

新增 **Gemini 4 Carbon Low / Medium / High**，保留既有模型身份与历史记录。

- **IDE 实测元数据：** Low / Medium / High 对应 `M438` / `M437` / `M427` 和 `gemini-4-carbon-{low,medium,high}`。每档模型上下文为 1,048,576 token、最大输出 262,144、压缩上限 256,000，独立检查点阈值 50,000。思考力度为 1 / 2 / 3，不推断固定思考预算。
- **身份与配额：** Placeholder ID、catalog 别名、中英文档位名、上下文追踪、GM 数据和历史用量共用身份归一化链路。仅返回家族名不能覆盖已知档位。Carbon 归入 Gemini 配额池；没有当前模型或实时推荐优先时，排在 Argon 前。
- **别名与价格边界：** 拒绝 `Gemini 4 CarbonHigh` 这样的连写名称、未配对括号及不支持的档位标签，不误套已知身份或家族价格。冲突的大写 catalog 别名、中文标签不能覆盖已注册的思考档位。
- **共享配额池：** 模型配额展示两张卡片：Gemini（Carbon、Argon、Flash，当前九档）及 Claude / GPT（Opus、Sonnet、GPT-OSS，当前七档）。每池列出可用家族与思考档位；配额不求和、不取平均，不一致数据展示范围与逐模型明细，缺失数据明确标注。未知模型和图片身份独立。模型信息、GM 统计及价格仍按档位保留。已在安装后的 IDE 英文、中文、双语模式核实两池及全部六行家族。
- **官方按日期计价：** 2026-11-11 核实的 [Carbon Standard API 费率](https://aistudio.google.com/docs/pricing#gemini-4-carbon) 截至 2026-11-30 为每百万 token 输入 $2 / 含思考输出 $10 / 隐式缓存读取 $0.10，自 2026-12-01 起为 $4 / $20 / $0.20。按调用 UTC 日期选费率，保留自定义家族/档位价格和归档总额的优先级；Carbon 与 Argon 计价身份独立。不添加显式缓存写入费，未知模型继续明确显示暂无定价。
- **验证与文档：** 本地编译及 **46 个文件中的 753 项测试**通过，**47 个已安装 JavaScript 文件**与编译输出一致。实机核实 16 个聊天条目、一个图片条目、六次 Carbon 文本请求、共享池/模型卡片及 About 1.16.20 / IDE 2.6.0。浏览器 fixtures 通过 **36/36** 展示、**9/9** 普通边界、**54/54** 交互、**21/21** 顶部边界和 **18/18** 配额异常用例，无无障碍违规。原生浅/深色及三语言检查通过，已恢复中文、Light Modern 和 Carbon Medium。托管运行器账号锁定导致三个 [CI 任务](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/runs/42900949800)均未启动，未验证 Windows/Linux 原生 CI 或原生 IDE。英文在前的[发布说明](docs/releases/1.16.20.md)明确区分这些限制与本地平台 mock 测试。

## [1.16.19] - 2026-10-31

### English

Adds **Gemini 4 Argon Low / Medium / High** with dated official prices, audits all 13 current chat variants and the separate image-generation catalog, and restores monitoring in Antigravity IDE builds using the `agy` hub backend.

- **Verified model identities:** Low / Medium / High use `MODEL_PLACEHOLDER_M419` / `M418` / `M417` and `gemini-4-argon-{low,medium,high}`. Catalog IDs, localized labels, quota grouping, context tracking, GM capture, and saved history share consistent identities; family-only responses preserve known effort tiers.
- **Live metadata:** The running IDE reports 1,048,576 IDE-reported model-context tokens, 65,536 maximum output tokens, a 256,000 platform compression limit, and a separate 50,000 checkpointer threshold. Thinking levels are 1 / 2 / 3, with a minimum supported budget of 32 rather than a fixed per-request budget.
- **Precise context and live updates:** Reads provider `modelUsage` from current planner responses as well as legacy checkpoints, recognizes the selected tier before the first response, and keeps GM estimates separate from precise counts. Context includes fresh input, cache reads, cache creation, and output, so cache hits cannot silently shrink occupancy or trigger false compression. Invalidates old usage caches and re-fetches running steps; GM capacity falls back to `cwm.maxContextTokens`, and successful retry records do not duplicate retry counts.
- **Current metadata and empty/narrow UI:** Refreshes Gemini 3.8 Flash thinking levels and the 50,000 checkpointer trigger, clearing obsolete defaults only from complete live metadata. Empty status now says **No active conversation**; narrow dashboard headers wrap to prevent overlapping controls.
- **Hub discovery:** Recognizes `agy --hub` / `agy.exe` and equals-separated connection options, validates hub ports, and preserves legacy language-server and platform-specific discovery. A connected backend with no loaded conversations is an empty state, even when saved history exists.
- **Recorded-call upgrade repair:** Reconciles late timestamps and formerly unpriced zero-cost records without adding calls or tokens; preserves existing positive costs and remains idempotent.
- **Official Argon pricing:** [Google Standard API rates](https://ai.google.dev/gemini-api/docs/pricing#gemini-4-argon) are $2 input / $10 output including thinking / $0.10 implicit cache reads per million tokens through 2026-11-30, then $4 / $20 / $0.20 from 2026-12-01. Call UTC timestamps select the rate; existing archival totals and custom overrides are preserved. No explicit caching/write charge is added. Generic unknown-price safeguards remain.
- **Complete current metadata and image catalog:** Audits 13 chat variants including GPT-OSS 80,000 compression / 50,000 trigger. `imageGenerationModelIds` exposes M21 (`gemini-3.1-flash-image`, Nano Banana 2) separately with IDE limits 65,536 / 65,536; compression settings are not applicable and independent image quota is unavailable. Cards say Model context and distinguish IDE values from public API limits. Older identities remain available for saved history.
- **Image workflow and metering:** Follows bounded, deduplicated linked-subagent image steps while preserving the parent model/context. Actual M21 generation returned no separate image token/credit/GM usage; the Cost tab explicitly labels known subtotals excluding image fees. Missing image thinking metadata is shown as Not reported by IDE rather than unsupported.
- **Connection state and instance isolation:** Reads the current IDE connection from already active built-in extension exports without activating another extension. Missing/lost-backend tooltips support English, Chinese, and bilingual modes and update immediately on language changes.
- **Toolchain:** Includes Vitest 4.1.12, Node.js engines `^22.23.4 || ^24.22.1 || >=26.12.1`, and CI Node.js 26.12.1 with the updated lockfile.
- **Validation and documentation:** Local TypeScript compilation and 635 tests passed; [native CI](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/workflows/verify.yml) passed on Windows, macOS, and Linux. The installed macOS plugin verified all 13 real chat variants and one real image workflow. Updates English/Chinese documentation, installation instructions, and [1.16.19 release notes](docs/releases/1.16.19.md), with exact cache-inclusive token results and image-fee limitations.

### 中文

- **已记录调用的升级补全：** 补齐迟到时间戳及此前未定价的零费用记录，不增加调用或 Token，保留已有正费用且重复执行不累加。

新增 **Gemini 4 Argon Low / Medium / High** 及按日期生效的官方价格，核对全部 13 个当前聊天档位和独立图片生成目录，并恢复 `agy` hub 后端的 IDE 监控。

- **核实模型身份：** Low / Medium / High 分别使用 `MODEL_PLACEHOLDER_M419` / `M418` / `M417`，catalog ID 为 `gemini-4-argon-{low,medium,high}`。目录 ID、本地化标签、配额归组、上下文追踪、GM 捕获和历史用量共用一致身份；仅返回家族名时保留已知思考档位。
- **实时元数据：** 运行中 IDE 报告IDE 模型上下文 1,048,576 token、最大输出 65,536、平台压缩上限 256,000，以及独立的 checkpointer 阈值 50,000。思考力度为 1 / 2 / 3，最小支持预算 32 不等于每次请求的固定预算。
- **精确上下文与实时更新：** 同时读取当前 planner response 和旧版 checkpoint 的提供商 `modelUsage`，首次回复前识别所选档位，GM 估算与精确值分开处理。上下文包含新输入、缓存读取、缓存创建和输出，缓存命中不会悄然缩小占用或误报压缩。使旧用量缓存失效并重新拉取运行中步骤；GM 容量回退到 `cwm.maxContextTokens`，成功重试记录不再重复计数。
- **当前元数据与空态/窄布局：** 更新 Gemini 3.8 Flash 思考力度及 50,000 checkpointer 触发阈值，仅依据完整实时元数据清除过时默认值。空状态改为**无活跃会话**；窄宽度面板顶部自动换行，避免控件重叠。
- **Hub 发现：** 识别 `agy --hub` / `agy.exe` 及等号分隔的连接参数，校验 hub 端口，保留旧版语言服务器和各平台发现路径。后端已连接但未加载对话时显示空状态，即使 IDE 中仍存在历史记录。
- **Argon 官方计价：** [Google Standard API 费率](https://ai.google.dev/gemini-api/docs/pricing#gemini-4-argon) 截至 2026-11-30 为每百万 token 输入 $2 / 含思考输出 $10 / 隐式缓存读取 $0.10，自 2026-12-01 起为 $4 / $20 / $0.20。按调用 UTC 时间戳选费率，保留已有归档总额和自定义覆盖，不添加显式缓存/写入费；继续保留通用未知价格保护。
- **完整当前元数据与图片目录：** 核对 13 个聊天档位，包含 GPT-OSS 80,000 压缩上限 / 50,000 阈值。`imageGenerationModelIds` 单独提供 M21（`gemini-3.1-flash-image`、Nano Banana 2），IDE 限额为 65,536 / 65,536；聊天压缩设置不适用，独立图片配额未知。卡片改称模型上下文，区分 IDE 与公开 API 数值；旧身份继续支持历史记录。
- **图片工作流与计量：** 有界、去重追踪关联子智能体的图片步骤，保留父模型及上下文。实际 M21 生图未返回独立图片 Token/积分/GM 用量，成本页明确标为排除图片费的已知小计；图片思考字段缺失时显示 IDE 未上报，而非不支持。
- **连接状态与实例隔离：** 从已激活的内置扩展导出读取当前 IDE 连接，不主动激活其他扩展。未发现/失去后端连接的 tooltip 支持英文、中文、双语，并在语言切换时立即更新。
- **工具链：** 包含 Vitest 4.1.12、Node.js engines `^22.23.4 || ^24.22.1 || >=26.12.1`、CI Node.js 26.12.1 及更新的锁文件。
- **验证与文档：** 本地 TypeScript 编译及 635 项测试通过；[原生 CI](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/workflows/verify.yml) 在 Windows、macOS、Linux 全部通过。macOS 已安装插件验证全部 13 个真实聊天档位和一次真实图片工作流。更新中英文文档、安装说明和 [1.16.19 发布说明](docs/releases/1.16.19.md)，列出包含缓存的精确 Token 结果及图片费限制。


## [1.16.18] - 2026-10-03

### English

Adds all six **Claude Opus 5.5 / Claude Sonnet 5.5** effort variants and redesigns the Models tab's model-information cards. Model configuration is based on a metadata-only probe of the locally running Antigravity IDE.

- **Exact model identities:** Opus Low / Medium / High use `MODEL_PLACEHOLDER_M400` / `M401` / `M402`; Sonnet uses `M403` / `M404` / `M405`. Catalog IDs are `claude-opus-5-5-{low,medium,high}` and `claude-sonnet-5-5-{low,medium,high}`. Placeholder IDs, catalog IDs, English/Chinese effort names, quota pooling, context limits, and pricing use consistent normalization. Family-only response names do not overwrite a requested effort tier.
- **Verified parameters:** All six models have a 1,000,000-token native context, 128,000 maximum output, 256,000 platform compression limit, and a separate 50,000 checkpointer threshold. The static context fallback is 255,000. Adaptive thinking uses effort levels 1 / 2 / 3; an omitted token budget is no longer described as no thinking budget or disabled thinking.
- **Account-specific compatibility:** Retains Claude 4.6 for accounts where it remains available and for historical usage. The live account picker determines which models appear, covering paid Pro/Ultra 5.5 rollouts, unpaid accounts that still expose 4.6, and Gemini-only pickers. No subscription-name or removal-date access rule is hardcoded.
- **Model cards:** Replaces colored threshold badges and glow effects with neutral IDE theme surfaces and aligned metric rows. Cards distinguish compression limits from native context, show readable providers and complete wrapping model IDs, and support adaptive/dynamic/fixed-budget thinking states. English, Chinese, bilingual, narrow-panel, light, dark, and high-contrast variants share the layout.
- **Pricing:** Adds official Claude Opus 5.5 rates of $4 input / $20 output / $0.20 cache read / $5 cache write (5 minutes), and Sonnet 5.5 rates of $2 / $10 / $0.20 / $2.50 respectively, per million tokens. Official 1-hour cache-write rates are $8 for Opus and $4 for Sonnet. The built-in cache-write reference rate is for 5 minutes. Cost estimates continue to exclude cache creation fees because telemetry does not reliably identify creation tokens and TTL; 1-hour write fees are not added automatically either. Reported cache reads remain included. Cost values are local API-equivalent estimates, not Antigravity subscription charges.
- **Regression coverage and reproducibility:** Extends model identity, adaptive metadata, account model lists, pricing, quota, i18n, and model-card edge-case coverage. Adds a Node.js 22 compile/test workflow for Windows, macOS, and Linux and commits the existing dependency lockfile without upgrading dependencies.
- **Model refresh and editing fixes:** A successful empty picker clears the previous account's visible model list; live catalog IDs remain intact; pricing does not cross model generations. Price drafts survive polling and a first call appearing for another effort tier in the same family. Invalid prices cannot be saved, and pause/resume keeps its label, ARIA state, and indicator synchronized.
- **Verified locally:** TypeScript compilation and **362 tests across 26 files** passed. The new VSIX was installed in the running **Antigravity IDE 2.5.5 on macOS** and verified after reload; all 45 installed JavaScript files matched the package and local build byte for byte. The installed build also passed **36/36 browser rendering cases** and **15/15 interaction assertions**. The Windows/macOS/Linux compile/test matrix reports its results in [GitHub Actions](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/workflows/verify.yml).
- Updates the English/Chinese README, technical guide, project structure, package version, and [versioned release notes](docs/releases/1.16.18.md).

Pricing source: [official Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing), 2026-10-03. Verification results and installation details are recorded in the [1.16.18 release notes](docs/releases/1.16.18.md).

### 中文

新增 **Claude Opus 5.5 / Claude Sonnet 5.5** 全部六档模型支持，并重做 Models 页的模型信息卡片。模型配置依据本机运行中 Antigravity IDE 的元数据探测。

- **精确模型身份：** Opus Low / Medium / High 分别为 `MODEL_PLACEHOLDER_M400` / `M401` / `M402`；Sonnet 为 `M403` / `M404` / `M405`。catalog ID 为 `claude-opus-5-5-{low,medium,high}` 和 `claude-sonnet-5-5-{low,medium,high}`。placeholder、catalog ID、中英文档位名、配额归池、上下文上限和计价共用一致的归一化逻辑；仅含家族名的响应不会覆盖请求的确切档位。
- **核实参数：** 六个模型均为原生上下文 1,000,000 token、最大输出 128,000、平台压缩上限 256,000，以及独立的 checkpointer 阈值 50,000。静态上下文兜底为 255,000。自适应思考采用 1 / 2 / 3 档位；缺省 token 预算不再被描述为无思考预算或不支持思考。
- **账号兼容：** 保留仍提供 Claude 4.6 的账号与历史用量支持。展示范围由账号实时 picker 决定，兼容付费 Pro/Ultra 的 5.5、仍提供 4.6 的非付费账号以及仅含 Gemini 的 picker；不硬编码订阅名或移除日期来推断访问权限。
- **模型卡片：** 移除彩色阈值徽标及光晕，改用协调的 IDE 中性主题背景和对齐的数据行。区分压缩上限与原生上下文，显示易读的提供商名称、可换行的完整模型 ID，并支持自适应、动态和固定预算思考状态；兼容中文、英文、双语、窄面板、亮色、暗色及高对比度主题。
- **计价：** 新增官方 Claude Opus 5.5 费率：每百万 token 输入 $4 / 输出 $20 / 缓存读取 $0.20 / 5 分钟缓存写入 $5；Sonnet 5.5 对应为 $2 / $10 / $0.20 / $2.50。官方 1 小时缓存写入费率分别为 Opus $8、Sonnet $4。内置缓存写入参考费率为 5 分钟。费用估算继续不计缓存创建费，因为遥测不能可靠区分创建 token 及 TTL，1 小时写入费用也不自动计入；已上报的缓存读取继续参与计价。费用仍为本地 API 等价估算，不代表 Antigravity 订阅账单。
- **回归覆盖与可复现性：** 扩展模型身份、自适应元数据、账号模型列表、定价、配额、i18n 和模型卡片边界状态的覆盖。新增 Windows、macOS、Linux 的 Node.js 22 编译/测试工作流，并提交现有依赖锁文件，不升级依赖。
- **模型刷新与编辑修复：** 成功返回空 picker 时清除旧账号的可见模型列表；保留实时 catalog ID；计价不跨模型世代匹配。价格草稿在轮询及同一家族另一档模型首次出现调用后仍保留。非法价格不能保存，暂停/恢复的文案、ARIA 状态和指示器保持同步。
- **本地验证：** TypeScript 编译及 **26 个文件的 362 项测试**通过。新 VSIX 已安装到运行中的 **macOS Antigravity IDE 2.5.5** 并在重载后验证；45 个已安装 JavaScript 文件与包内文件和本地构建逐字节一致。已安装构建还通过 **36/36 项浏览器渲染检查**及 **15/15 项交互断言**。Windows/macOS/Linux 编译与测试矩阵的结果见 [GitHub Actions](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/actions/workflows/verify.yml)。
- 同步中英文 README、技术说明、项目结构、包版本及[对应版本发布说明](docs/releases/1.16.18.md)。

定价来源：[Claude 官方定价](https://platform.claude.com/docs/en/about-claude/pricing)，2026-10-03。验收结果与安装说明记录于 [1.16.18 发布说明](docs/releases/1.16.18.md)。

## [1.16.17] - 2026-09-05

### English

Adds complete Gemini 3.8 Flash support using data cross-verified from both language-server instances of the locally running **Antigravity IDE**. This is not a display-label-only update: identity resolution, static fallbacks, live checkpointer overrides, model specs, quota pooling, default-model selection, cost estimation, historical backfill, localized aliases, GM capture, UI ordering, docs, tests, and the packaged manifest all move together.

- **High / Medium / Low** are `MODEL_PLACEHOLDER_M318` / `M319` / `M320`, with catalog IDs `gemini-3.8-flash-high` / `-medium` / `-low`. The catalog-only tiered router is `M322`.
- All four catalog entries report a 1,048,576 native context, 65,536 max output, 256,000 checkpointer limit, 140,000 threshold, Google Gemini provider, and thinking support. Picker thinking budgets are dynamic (`-1`) / 4,000 / 1,000.
- `M318` replaces `M298` as the platform default and as the status-bar Gemini-pool representative. The live Google AI Pro picker remains 14 items: 3.8 / 3.7 / 3.6 Flash, 3.1 Pro, Claude 4.6, and GPT-OSS; 3.5 remains registered for catalog/history compatibility.
- Adds the official introductory Gemini 3.8 Flash rate: $0.75 / 1M input and $3.75 / 1M output through 2026-12-31, then $1.50 / $7.50. Historical backfill preserves the 2026 rate after the 2027 table cutover, including raw placeholder and Chinese-localized keys.
- Adds Chinese `高` / `中` / `低` identity aliases so pricing, quota pooling, archival, and display normalization agree before or without a live label fetch.
- Verification: TypeScript clean; 23 test files / 297 tests green (+15); the two live IDE language servers returned identical picker/catalog model facts. The newly packaged VSIX was installed into Antigravity IDE and verified on a fresh extension host.

Official pricing sources: [Google Antigravity](https://antigravity.google/blog/gemini-3-8-flash-in-google-antigravity) and [Google Blog](https://blog.google/innovation-and-ai/models-and-research/gemini-models/3-8-flash-and-3-8-flash-cyber/).

### 中文

基于本机正在运行的 **Antigravity IDE** 的两个 language server 实例互证数据，完整支持 Gemini 3.8 Flash。此次并非只更新显示名：身份解析、静态兜底、活体 checkpointer 覆盖、模型规格、配额归池、默认模型选择、成本估算、历史回填、本地化别名、GM 捕获、UI 排序、文档、测试与打包清单均同步更新。

- **High / Medium / Low** 分别为 `MODEL_PLACEHOLDER_M318` / `M319` / `M320`，catalog ID 为 `gemini-3.8-flash-high` / `-medium` / `-low`；仅目录可见的 tiered 路由为 `M322`。
- 四个 catalog 条目均为原生上下文 1,048,576、最大输出 65,536、checkpointer 上限 256,000、阈值 140,000、Google Gemini provider，并支持 thinking；picker 三档思考预算为动态（`-1`）/ 4,000 / 1,000。
- `M318` 取代 `M298` 成为平台默认模型与状态栏 Gemini 池默认代表。本次 Google AI Pro 活体 picker 仍为 14 项：3.8 / 3.7 / 3.6 Flash、3.1 Pro、Claude 4.6 与 GPT-OSS；3.5 为 catalog / 历史兼容继续保留注册。
- 新增官方 Gemini 3.8 Flash 引入期定价：截至 2026-12-31，每 1M 输入 $0.75、输出 $3.75；之后为 $1.50 / $7.50。即使 2027 年价格表切换，历史回填仍保留 2026 实际价格，覆盖裸 placeholder 与中文本地化键。
- 新增中文 `高` / `中` / `低` 身份别名，确保在活体 label 尚未获取或不可用时，计价、归池、归档与显示归一化仍一致。
- 验证：TypeScript 无错误；23 个测试文件 / 297 项测试全绿（+15）；两个 IDE language server 返回的 picker/catalog 模型事实完全一致。新打包 VSIX 已安装到 Antigravity IDE，并在全新扩展宿主中完成验证。

官方定价来源：[Google Antigravity](https://antigravity.google/blog/gemini-3-8-flash-in-google-antigravity)与 [Google Blog](https://blog.google/innovation-and-ai/models-and-research/gemini-models/3-8-flash-and-3-8-flash-cyber/)。

## [1.16.16] - 2026-08-14

> A correctness patch on v1.16.15, from an adversarial review of the released tree. Fixes a cost-recovery defect that could **silently double an archived day's total** on the legacy archival path; brings the `ss` port parser in line with the `netstat` and `lsof` ones, which matters more than it looks because v1.16.15 made `ss` the primary port source for a WSL-hosted extension; and stops the Cost tab and the Calendar disagreeing about the same usage. tsc clean, 23 files / 282 vitest tests green.
> 针对 v1.16.15 的正确性补丁，来自对已发布代码的对抗式审查。修复一处可能在 legacy 归档路径上**静默把某日总额翻倍**的成本恢复缺陷；让 `ss` 端口解析与 `netstat`、`lsof` 两侧对齐——这一点比看上去重要，因为 v1.16.15 使 `ss` 成为 WSL 内扩展宿主的主要端口来源；并终结 Cost 页与日历对同一笔用量给出两个数字的问题。tsc 无错误，23 文件 / 282 项 vitest 用例全绿。

### 🐛 Fixed / 修复

- **Cost recovery could double an archived day, permanently and without a trace / 成本恢复可能把某个归档日永久翻倍且不留痕迹**:
  The legacy archival path wrote each model's cost under its normalized display name while the rows themselves are keyed by the raw model id. Whenever those two disagreed — a raw `MODEL_PLACEHOLDER_Mxxx` key, a retired placeholder alongside its replacement, or the short-id diagnostic naming — every per-model row was archived with no cost at all, even though the day total already held the full amount. v1.16.15's cost recovery then read those rows as unpriced and added the same money a second time. A re-run would find every row priced and report nothing left to fix, so the inflated figure was permanent. Archival now keys per-model costs by the raw key the rows are actually stored under, and the recovery pass refuses any cycle whose total exceeds what its priced rows account for, which also protects days already archived in that shape. Only the legacy path was affected — the ledger path, which is what a machine that has been running v1.18.0 or later uses, was correct.
  legacy 归档路径按归一化后的显示名写入每个模型的成本，而行本身是以原始模型 id 为键的。只要两者不一致——裸 `MODEL_PLACEHOLDER_Mxxx` 键、退役 placeholder 与其替代者并存、或短 id 诊断命名——每一条每模型行都会以"无成本"归档，尽管当日总额已含完整金额。v1.16.15 的成本恢复随后把这些行读作未定价，把同一笔钱又加了一次。再跑一次会发现所有行都已定价、报告无事可做，于是膨胀后的数字永久固化。归档现按行实际使用的原始键写入每模型成本，恢复流程也会拒绝任何"总额超出其已定价行之和"的 cycle，从而同时保护已经以该形态归档的日期。仅 legacy 路径受影响——账本路径（v1.18.0 及以后的机器所使用的）本就正确。

- **The `ss` port parser could not read the IPv6 forms it actually prints / `ss` 端口解析读不出它实际打印的 IPv6 形态**:
  v1.16.15 widened the accepted bind addresses for `netstat` and `lsof` but left `ss` on its old pattern, which cannot match the bracketed forms iproute2 has printed since 4.13 — in `[::]:8082` the `::` is followed by `]` rather than by the port separator. A server bound to IPv6 therefore reproduced issue #64 exactly: the row passes the PID filter, no port comes out, and discovery reports the server missing. v1.16.15 made this worse rather than better: the new WSL-local discovery skips `netstat` outright, and a minimal WSL distro image often has no `lsof`, so `ss` became that path's primary port source rather than a rarely-used fallback. It now reads the Local Address column positionally through the same helper as the other two, so all three agree on every bind form, and it also handles the interface suffix `ss` appends to a device-bound socket.
  v1.16.15 放宽了 `netstat` 与 `lsof` 接受的绑定地址，却把 `ss` 留在旧模式上——后者匹配不了 iproute2 自 4.13 起打印的方括号形态：在 `[::]:8082` 中 `::` 后面跟的是 `]` 而非端口分隔符。因此绑定在 IPv6 上的服务器会精确复现 issue #64：行通过了 PID 过滤，却取不出端口，发现流程报服务器不存在。v1.16.15 使情况变糟而非变好：新增的 WSL 本地发现会直接跳过 `netstat`，而精简的 WSL 发行版镜像往往没有 `lsof`，于是 `ss` 成了该路径的**主要**端口来源而非罕用兜底。现在它经由与另外两者相同的辅助函数按列位读取本地地址列，三者对每一种绑定形态给出一致结果，并且能处理 `ss` 为绑定到特定网卡的套接字附加的接口后缀。

- **The Cost tab and the Calendar disagreed about the same usage / Cost 页与日历对同一笔用量给出两个数字**:
  v1.16.15 routed every cost surface through the lookup that lets a user's custom price win — except the Cost tab itself, which was left on the merged-table lookup. A merged table cannot apply a custom price when the ledger key is a raw placeholder or a catalog id, both of which are legitimate ledger keys, so the Cost tab showed the built-in rate today while the Calendar showed the custom rate tomorrow.
  v1.16.15 把每一个成本展示面都改走"自定义价优先"的查价路径——唯独漏了 Cost 页本身，它仍在用合并表查价。当账本键是裸 placeholder 或 catalog id 时（两者都是合法的账本键），合并表无法应用自定义价，于是 Cost 页今天显示内置价、日历明天显示自定义价。

- **Activity model cards billed thinking tokens twice / Activity 模型卡把思考 token 计费两次**:
  Thinking tokens are a subset of the reported output count and must be subtracted before the output rate applies. Two of the five cost sites in the Activity panel applied both rates to the same tokens, overcharging by exactly the thinking count times the output rate. Pre-existing; both now use the same shared formula as everything else.
  思考 token 是所报输出数的子集，必须先扣除再套用输出单价。Activity 面板五处成本计算中有两处对同一批 token 同时套用了两种单价，多算的恰好是思考 token 数乘以输出单价。此问题此前即存在；两处现已改用与其余各处相同的共享公式。

- **A port outside the valid range aborted the whole of discovery / 越界端口会中止整个发现流程**:
  Node rejects a port above 65535 by throwing synchronously from inside the probe, and that throw is caught above the port loop — so a single out-of-range value abandoned every remaining port rather than skipping itself. Not reachable from kernel output, but it is the payload half of the parsing defect below.
  Node 对大于 65535 的端口会在探测内部同步抛出，而该异常在端口循环之外被捕获——因此单个越界值会放弃其余所有端口，而不是跳过它自己。内核输出到不了这个值，但它是下一条解析缺陷的载荷部分。

- **The lsof reader could take a port from the COMMAND column / lsof 读取可能从 COMMAND 列取到端口**:
  It scanned columns left to right and returned the first that parsed as an address. COMMAND is the first column and holds a process name, which a program can set for itself — the one column whose contents can also look like an address. Since only the first match per line is used, a name shaped like `0.0.0.0:8080` would have replaced the real port outright rather than merely adding a wrong one. Not reachable in practice, because `lsof` is invoked with `-a -p <pid>` so the name is always the language server's own, but the test that claimed to cover this asserted something about the columns that is not true. It now reads right to left, where the address column always is.
  它自左向右扫描各列并返回第一个能解析成地址的。COMMAND 是第一列，存放进程名，而进程名可由程序自行设置——它是唯一一个内容也可能形似地址的列。由于每行只取第一个匹配，形如 `0.0.0.0:8080` 的进程名会直接**顶替**真实端口，而不只是多加一个错的。实际不可达，因为 `lsof` 以 `-a -p <pid>` 调用、进程名恒为语言服务器自身，但那条声称覆盖此情形的测试对列的论断并不成立。现改为自右向左读取，地址列恒在该端。

### 📝 Docs / 文档

- Corrected an unverified claim in the v1.16.15 entry: German is the only Windows locale with real evidence of a translated `netstat` State column. French, Spanish, Portuguese, Russian, Korean, Chinese and Japanese captures all print the English `LISTENING`; the translation lists circulating elsewhere are contradicted by real output. The fix never depended on a word list, so only the wording changed.
  修正 v1.16.15 条目中一处未经证实的说法：德语是唯一有真实证据表明 `netstat` State 列被翻译的 Windows 语言。法语、西班牙语、葡萄牙语、俄语、韩语、中文与日语的真实采样打印的都是英文 `LISTENING`；流传于别处的翻译词表被真实输出证伪。该修复从不依赖词表，因此只改了措辞。

### ✅ Tests / 测试

- **+9 (273 → 282, 23 files) / 新增 9 项（273 → 282，23 文件）**:
  The doubling defect is pinned from both ends: one test asserts archival writes the cost under the raw breakdown key, another that the recovery pass refuses a cycle whose total already covers its unpriced rows, and a third that it still fills when the priced rows account for the whole total. Discovery gained the bracketed IPv6 forms for `ss`, its header and non-listening rows, a COMMAND column shaped like an address, an out-of-range port, and a cross-check that all three extractors agree on every bind form they share.
  翻倍缺陷被从两端钉死：一条测试断言归档按原始 breakdown 键写入成本，另一条断言恢复流程会拒绝"总额已覆盖其未定价行"的 cycle，第三条断言当已定价行已解释全部总额时它仍会填充。发现模块新增 `ss` 的方括号 IPv6 形态、其表头与非监听行、形似地址的 COMMAND 列、越界端口，以及一条交叉校验确保三个提取器对共有的每种绑定形态结果一致。

## [1.16.15] - 2026-08-14

> Adds full support for the new **Gemini 3.7 Flash** family (High / Medium / Low) with registry data live-probed from the running IDE, and repairs a silent break the platform introduced meanwhile: **Gemini 3.6 Flash was renumbered** from `M264` / `M265` / `M266` to `M71` / `M72` / `M73`, which left every 3.6 tier unrecognised on v1.16.14. Fixes **issue #64** (reported by @SecretLUL, who also sent PR #65): language-server discovery failed on non-English Windows, and separately missed a server bound to all interfaces. Overhauls how cost is priced — custom prices never actually reached the ledger, localized display names resolved to no price at all so every Gemini model read $0 on a non-English UI, and days archived before a model had a price row are now recovered from their stored token counts. Also corrects registry values that had drifted from what the language server reports and hardens the quota-pool matcher against M-number prefix collisions. Probes were cross-checked against two live language-server instances; pricing was verified against Google's own launch post. tsc clean, 23 files / 273 vitest tests green.
> 新增对 **Gemini 3.7 Flash** 全家族（High / Medium / Low）的完整支持（注册数据来自对运行中 IDE 的活体探测），并修复平台在此期间引入的一处静默故障：**Gemini 3.6 Flash 已被改号**，从 `M264` / `M265` / `M266` 变为 `M71` / `M72` / `M73`，导致 v1.16.14 无法再识别 3.6 的任何一档。修复 **issue #64**（由 @SecretLUL 报告，并提交了 PR #65）：语言服务器发现在非英文 Windows 上失败，另外还会漏掉绑定在全部网卡上的服务器。全面整改成本计价——自定义价格从未真正进入账本、本地化显示名完全解析不到价格因而非英文界面下所有 Gemini 模型均显示 $0、模型尚无定价行时归档的日期现可按已存 token 数恢复。同时校正已与语言服务器上报值漂移的注册表数据，并加固配额池匹配以防 M 编号前缀碰撞。探测经双语言服务器实例交叉验证，定价对 Google 官方发布文核验。tsc 无错误，23 文件 / 273 项 vitest 用例全绿。

### ✨ Added / 新增

- **Gemini 3.7 Flash (High / Medium / Low) support / Gemini 3.7 Flash（High / Medium / Low）支持**:
  Live-probed from the running IDE (two language-server instances cross-checked, picker + catalog): `MODEL_PLACEHOLDER_M298` / `M299` / `M300` (`gemini-3.7-flash-high` / `-medium` / `-low`). Registered across all six registry tables — `DEFAULT_CONTEXT_LIMITS` (255,000 fallback; live checkpointer 256,000 / threshold 140,000), `responseModelAliases`, `KNOWN_QUOTA_POOLS` (**gemini** pool), `STATIC_MODEL_NAME_FALLBACKS`, `activeModelSpecs` (native 1M context / 64K output, `supportsThinking: true`, thinking budget −1 / 4,000 / 1,000 by tier), and the Models-tab order, which now mirrors the platform's own Recommended sort. `M298` is the new platform default model, tagged "Fast" / "Limited time". The picker grew from 11 entries to 14 — three Flash generations now coexist.
  来自运行中 IDE 的活体探测（双语言服务器实例互证，picker + catalog 双面）：`MODEL_PLACEHOLDER_M298` / `M299` / `M300`（`gemini-3.7-flash-high` / `-medium` / `-low`）。已注册进全部六张注册表——`DEFAULT_CONTEXT_LIMITS`（静态兜底 255,000；活体 checkpointer 上限 256,000 / 阈值 140,000）、`responseModelAliases`、`KNOWN_QUOTA_POOLS`（**gemini** 池）、`STATIC_MODEL_NAME_FALLBACKS`、`activeModelSpecs`（原生 1M 上下文 / 64K 输出，`supportsThinking: true`，思考预算按档位为 −1 / 4,000 / 1,000）与 Models 页排序（现与平台自身的 Recommended 排序一致）。`M298` 已成为平台新默认模型，标签为 "Fast" / "Limited time"。picker 条目从 11 项增至 14 项——三代 Flash 现已并存。

- **Gemini 3.7 Flash pricing / Gemini 3.7 Flash 定价**:
  New `gemini-3.7-flash` family key in `DEFAULT_PRICING`: **$0.75 input / $3.75 output per 1M tokens**, context caching $0.075 — exactly half of 3.6 Flash. Per Google's launch post footnote, this is *introductory* pricing that expires **2026-12-31**; from 2027-01-01 the rates double to $1.50 / $7.50 (parity with 3.6 Flash), and the pricing row carries a dated in-code note to flip it. Without this key `findPricing()` cannot fuzzy-match 3.7 responseModels onto any neighbouring Flash generation — `gemini-3.7-flash-high` shares no prefix with `gemini-3-flash`, `gemini-3.5-flash` or `gemini-3.6-flash` — so every 3.7 call would have been silently costed at $0, including the costs written into daily archives.
  `DEFAULT_PRICING` 新增 `gemini-3.7-flash` 家族键：**每 1M token 输入 $0.75 / 输出 $3.75**，上下文缓存 $0.075——恰为 3.6 Flash 的一半。据 Google 发布文脚注，这是**引入期**定价，于 **2026-12-31** 到期；自 2027-01-01 起翻倍为 $1.50 / $7.50（与 3.6 Flash 持平），定价行内已写入带日期的切换提示。缺失此键时 `findPricing()` 无法把 3.7 的 responseModel 模糊匹配到任何相邻 Flash 代际——`gemini-3.7-flash-high` 与 `gemini-3-flash`、`gemini-3.5-flash`、`gemini-3.6-flash` 均不构成前缀关系——所有 3.7 调用会被静默计为 $0，包括写入每日归档的成本。

- **Anti-drift invariants over the whole registry / 覆盖整张注册表的防漂移不变量**:
  Three new tests assert properties of **every** registered model rather than of a hand-listed few, which is what a partial patch slips past. (1) Every model in `activeModelSpecs` must be recognised by `guessContextLimitSpec()` and never fall through to the `{0, 0, 0}` unknown branch — the exact failure mode that has now shipped twice, where a model reaches the spec tables but its M-number is forgotten in the heuristic's exact-match set and the UI shows a permanent "calculating threshold…" shimmer with no error anywhere. (2) Every model's static fallback must sit exactly 1,000 below its spec's real limit, which is the registry's own convention for telling a fallback from a live capture. (3) Every model's raw catalog id must agree with its placeholder on the context limit, so the status bar and the Models tab can never report different windows for the same model. Writing (3) immediately surfaced a real case worth keeping: a retired spec that shares its catalog name with the model that took its identity over.
  新增三条测试断言的是**每一个**已注册模型的性质，而不是手工枚举的少数几个——后者正是"只补了三分之二"的补丁能蒙混过关的原因。（1）`activeModelSpecs` 中的每个模型都必须能被 `guessContextLimitSpec()` 识别，绝不落入 `{0, 0, 0}` 未知分支——这正是已发生两次的失效模式：模型进了规格表，但 M 编号在启发式的精确匹配集合里被遗漏，UI 永久显示"正在计算阈值…"流光且任何地方都不报错。（2）每个模型的静态兜底必须恰好比其规格的真实上限低 1,000，这是注册表用于区分兜底与活体捕获的既有约定。（3）每个模型的原始 catalog id 必须与其 placeholder 在上下文上限上一致，从而状态栏与 Models 页不可能对同一模型报出不同的窗口。写第（3）条时立刻暴露出一个值得保留的真实情形：一个与接管其身份的模型共用 catalog 名的退役规格。

### 🐛 Fixed / 修复

- **Gemini 3.6 Flash renumbered by the platform — all three tiers went unrecognised / Gemini 3.6 Flash 被平台改号——三档全部失去识别**:
  Live probing found `gemini-3.6-flash-high` / `-medium` / `-low` now resolving to `M71` / `M72` / `M73`, not the `M264` / `M265` / `M266` that v1.16.14 registered. On v1.16.14 that means each 3.6 tier missed `DEFAULT_CONTEXT_LIMITS`, missed the `guessContextLimitSpec()` exact-match set (a permanent "calculating threshold…" shimmer), and missed `KNOWN_QUOTA_POOLS` — so `getQuotaPoolKey()` fell back to the raw `resetTime` and split 3.6 into phantom pools separate from the rest of Gemini. All aliases and reverse lookups now point at the active numbers. The old numbers are **kept as retired IDs**, not deleted: upgrading users have daily ledgers and archives keyed by `M264`-`M266`, and dropping those keys would render historical rows as a raw placeholder string with no limit. Because old and new share a display label, `resolveModelId()` resolves the label to the **active** ID (via `RETIRED_PLACEHOLDER_IDS`), and `getModelBaseName()` merges both onto one cost row and one quota pool — so nothing double-counts and nothing splits in two.
  活体探测发现 `gemini-3.6-flash-high` / `-medium` / `-low` 现已解析到 `M71` / `M72` / `M73`，而非 v1.16.14 登记的 `M264` / `M265` / `M266`。在 v1.16.14 上，这意味着 3.6 每一档都查不到 `DEFAULT_CONTEXT_LIMITS`、落不进 `guessContextLimitSpec()` 的精确匹配集合（永久"正在计算阈值…"流光）、也命中不了 `KNOWN_QUOTA_POOLS`——于是 `getQuotaPoolKey()` 回退到裸 `resetTime`，把 3.6 分裂成独立于其余 Gemini 的幽灵池。现所有别名与反查一律指向活跃编号。旧编号**保留为已退役 ID** 而非删除：升级用户的日账本与归档中存有以 `M264`-`M266` 为键的记录，删除这些键会让历史行退化为无上限的原始 placeholder 字符串。由于新旧编号共享显示名，`resolveModelId()` 会把显示名解析到**活跃**编号（经 `RETIRED_PLACEHOLDER_IDS`），`getModelBaseName()` 则把两者合并到同一条成本行、同一个配额池——因此既不会重复计算，也不会一分为二。

- **Quota-pool matcher collided on M-number prefixes / 配额池匹配的 M 编号前缀碰撞**:
  Three fallback paths in `gm/tracker.ts` compared model identifiers with two-way `includes()`. When `normalizeModelDisplayName()` cannot resolve an ID it returns the raw ID unchanged, so those comparisons ran on raw IDs where M-numbers are plain decimal and therefore prefix-collide: `model_placeholder_m187` contains `model_placeholder_m18`, and the new `m298` / `m300` contain `m29` / `m30`. A call could be matched into the wrong quota pool or counted as already archived under another model's pool, zeroing the running daily total for a model still in use. Substring matching is now restricted to human-readable labels; raw IDs go through exact equality only, which was already present on every one of those paths.
  `gm/tracker.ts` 中三条兜底路径用双向 `includes()` 比较模型标识。当 `normalizeModelDisplayName()` 解析不出 ID 时会原样返回该 ID，于是这些比较作用在原始 ID 上——而 M 编号是纯十进制，必然前缀碰撞：`model_placeholder_m187` 包含 `model_placeholder_m18`，新增的 `m298` / `m300` 也包含 `m29` / `m30`。调用可能被匹配进错误的配额池，或被当成已在另一模型的池中归档，从而把仍在使用的模型的当日累计清零。现子串匹配仅限人类可读的显示名；原始 ID 只走精确相等——而这三条路径本就都已具备精确相等分支。

- **New platform models could be ignored by the live-parameter sync / 平台新模型可能被活体参数同步忽略**:
  The checkpointer sync only called `updateModelSpec()` when `resolveModelId()` already knew the model, so a model the platform ships *before* the extension registers it was skipped entirely — even though its real parameters were sitting in the response just parsed. Canonical `MODEL_*` identifiers handed to us by the platform are now trusted directly, so a future unregistered model still picks up its live context limit, threshold and thinking profile instead of showing an indefinite shimmer.
  checkpointer 同步此前仅在 `resolveModelId()` 已认识该模型时才调用 `updateModelSpec()`，因此平台**先于**扩展登记而上线的模型会被整个跳过——尽管其真实参数就在刚解析完的响应里。现直接信任平台下发的规范 `MODEL_*` 标识，未来未登记的新模型仍能取到活体上下文上限、阈值与思考画像，而不是永远显示流光。

- **Model discovery failed on non-English Windows / 非英文 Windows 上模型发现失败**:
  `netstatLineMatchesPid()` gated on the literal English string `LISTENING`. Windows localizes netstat's State column on at least one locale — German prints `ABHÖREN` — so on those machines every candidate line was rejected, no port was ever found, and the extension reported "LS not found" indefinitely. The English fast path is unchanged; a locale-independent structural check was added behind it (a listening TCP row is `TCP <local> <foreign> <STATE> <PID>` with a wildcard foreign address). Connected sockets and UDP rows are still rejected, now with tests covering both.
  `netstatLineMatchesPid()` 以英文字面量 `LISTENING` 为唯一门槛。Windows 至少在一种语言下会本地化 netstat 的 State 列——德文打印 `ABHÖREN`——因此在这些机器上所有候选行都被拒绝，永远找不到端口，扩展持续报 "LS not found"。英文快路径保持不变，其后新增与语言无关的结构化判定（监听态 TCP 行形如 `TCP <本地> <远端> <状态> <PID>`，且远端为通配地址）。已连接的套接字与 UDP 行仍被拒绝，两者现均有测试覆盖。

- **Registry values that had drifted from live data / 已与活体数据漂移的注册表值**:
  Every Gemini Flash tier reports `supportsThinking: true` with a non-zero thinking budget, but the tables hardcoded `false` / `0`; Claude `M35` / `M26` report a checkpointer threshold of 50,000 and a 1,024 thinking budget, not the 100,000 / 32,000 on record; Gemini 3.1 Pro reports a 50,000 threshold and thinking support, not 60,000 without; and `gemini-3-flash` (`M18`) reports a 128,000 limit against a stale 159,000 fallback. `M18` is also not retired — it is a live catalog model that simply never appears in the picker, and both READMEs said otherwise. All corrected against the probe.
  所有 Gemini Flash 档位上报 `supportsThinking: true` 且思考预算非 0，而表中硬编码为 `false` / `0`；Claude `M35` / `M26` 上报 checkpointer 阈值 50,000、思考预算 1,024，而非在册的 100,000 / 32,000；Gemini 3.1 Pro 上报阈值 50,000 且支持思考，而非 60,000 且不支持；`gemini-3-flash`（`M18`）上报上限 128,000，而兜底值仍是过期的 159,000。`M18` 也并未退役——它是活体 catalog 中的模型，只是从不出现在 picker 里，而两份 README 此前的表述与此相反。以上均已按探测结果校正。

- **Thinking budget rendered as a raw "-1" / 思考预算被渲染成裸 "-1"**:
  `-1` is the platform's sentinel for a dynamic, model-decided thinking budget, and it is what every "High" tier reports (3.7 / 3.6 / 3.5 High, plus `M18` and `M196`). The Models tab printed it verbatim as "Enabled (Budget: -1)". It now renders as "Dynamic" / "动态" on its own — an unbounded budget is one fact, not "enabled" plus a number. Real budgets still render as "Enabled (Budget: N)", and inside that wrapper a `0` reads "None" / "无" and a non-finite value reads "Unspecified" / "未指定".
  `-1` 是平台表示"动态、由模型决定"的思考预算哨兵值，也是所有 "High" 档位的上报值（3.7 / 3.6 / 3.5 High，以及 `M18` 与 `M196`）。Models 页此前原样打印为 "Enabled (Budget: -1)"。现单独渲染为 "Dynamic" / "动态"——不设上限的预算是一件事，而不是"已启用"加一个数字。真实预算仍渲染为"已启用（预算：N）"，该包装内的 `0` 读作 "None" / "无"，非有限值读作 "Unspecified" / "未指定"。

- **Status-bar tooltip showed three identical rows and hid the default model / 状态栏 tooltip 显示三条相同的行并隐藏了默认模型**:
  The compact quota table listed one row per MODEL, but all 11 Gemini models share a single quota pool and therefore report the same percentage and the same reset time. With the tie broken alphabetically — and whenever the model you are on is not itself the alphabetical winner — the three visible rows were Gemini 3.1 Pro (High), Gemini 3.1 Pro (Low) and Gemini 3.5 Flash (High) — the same number three times — while "… and 11 more models" hid everything else, including Gemini 3.7 Flash (High), the platform default. The table now collapses each quota pool into ONE row labelled with a representative model and a count ("Gemini 3.7 Flash (High) · 11"), preferring the model you are using, then the platform default, then the newest generation. Measured against the real 14-model payload: compact went from 3 rows / 11 hidden to 2 rows / 0 hidden.
  紧凑模式的配额表按**模型**逐行罗列，但 11 个 Gemini 模型共用同一个配额池，因而百分比与重置时间完全相同。平局按字母序排后——且只要你正在使用的模型本身不是字母序赢家——可见的三行是 Gemini 3.1 Pro (High)、Gemini 3.1 Pro (Low)、Gemini 3.5 Flash (High)——同一个数字出现三次——而"还有 11 个模型"把其余全部折叠，其中包括平台默认的 Gemini 3.7 Flash (High)。现在每个配额池折叠为**一行**，以代表模型加数量标注（"Gemini 3.7 Flash (High) · 11"），代表模型优先取你正在使用的、其次是平台默认、再次是最新代际。对真实 14 模型载荷实测：紧凑模式从 3 行 / 隐藏 11 变为 2 行 / 隐藏 0。

- **Tooltip density is measured in quota pools, so the default tooltip is no longer forced compact / tooltip 密度按配额池计量，默认 tooltip 不再被强制压成紧凑模式**:
  The density heuristic counted MODELS while the table renders POOLS. With 14 models across 2 pools it forced compact mode on a two-row table, folding away session detail lines for no reason. It now counts what is actually rendered. Practical effect: at `window.zoomLevel` 0 to 0.49 the tooltip returns to normal density (it was compact since the picker passed 8 models); at zoom ≥ 0.5 nothing changes — issue #63's clipping mitigation still engages there, and the quota table is two rows rather than fourteen, so it has far more headroom than before. The fold hint also now says "quota pools" rather than "models", since a single hidden row can stand for eleven models.
  密度启发式数的是**模型**，而表格渲染的是**池**。14 个模型分属 2 个池时，它会把一张两行的表强制压成紧凑模式，无谓地折叠掉会话明细行。现在改为按实际渲染的行数计量。实际效果：`window.zoomLevel` 在 0 到 0.49 之间时 tooltip 回到常规密度（自 picker 超过 8 个模型以来一直是紧凑）；zoom ≥ 0.5 时行为不变——issue #63 的裁切缓解在那里照常生效，且配额表现在是两行而非十四行，余量远大于此前。折叠提示也从"个模型"改为"个配额池"，因为一行隐藏行可能代表十一个模型。

- **A successful-but-empty parameter sync latched forever / 一次"解析成功但零结果"的参数同步会永久锁死**:
  The checkpointer sync reported success even when it resolved zero overrides, and the caller latched on that success and skipped the sync for the rest of the session. An empty result means either the platform moved the response envelope — this is the only place in the codebase that reads a nested `response.models` rather than a top-level field, so a platform-side reshuffle lands here first — or no model currently carries a checkpointer experiment. Both are recoverable on a later poll, but the old code left every model pinned to its static fallback while the log said "Sync completed successfully". It now reports failure so the next poll retries, and logs the response's top-level keys once so an envelope change is visible instead of silent.
  checkpointer 同步在一个覆盖都没解析出来时仍上报成功，调用方据此置位并在本次会话剩余时间里跳过同步。空结果意味着两种情况之一：平台改动了响应信封层级——本处是全代码库唯一读取嵌套 `response.models` 而非顶层字段的地方，平台侧调整会最先在这里显形——或者当前没有任何模型携带 checkpointer 实验。两者都能在后续轮询中恢复，但旧代码会让所有模型永久停在静态兜底值，而日志却写着"Sync completed successfully"。现在改为上报失败以便下轮重试，并打印一次响应顶层键名，使信封变更可被观测而非静默。

- **Raw placeholder strings could be written into the persisted ledger / 原始 placeholder 字符串可能被写入持久化账本**:
  The daily ledger keys each model bucket by display name, but the helper that produces it returns its input unchanged when it cannot resolve a name — and that value is truthy, so the intended fallback chain never fired. Meanwhile the ledger is written before the language server is ever contacted (startup archival) and again on every poll before the LS block, so any model the registry did not yet know was filed under a literal `MODEL_PLACEHOLDER_Mxxx` key. Once on disk it never merged with that model's named row: the same model showed up twice in the calendar, in the activity panel and in archived daily stats. Two changes close the window — the label table is now seeded from the last known good configs at activation and refreshed on every periodic user-status poll (previously only on first language-server discovery and on PID change, both silently swallowed on failure), and the ledger key resolution now refuses to file a raw platform identifier when any human-readable form is available.
  每日账本按显示名为每个模型分桶，但生成该键的函数在解析不出名称时会原样返回输入——而该返回值为真值，因此原本设计的兜底链从未生效。与此同时，账本在语言服务器被接触之前就会写入（启动归档），并在每轮轮询中先于 LS 块再写一次，于是注册表尚未认识的模型会以字面量 `MODEL_PLACEHOLDER_Mxxx` 为键落盘。一旦落盘就再也不会与该模型的命名行合并：同一个模型在日历、活动面板与归档每日统计里各出现两次。两处改动关闭了这个窗口——标签表现在于扩展激活时以上次已知良好的配置预填，并在每轮周期性用户状态轮询中刷新（此前仅在首次发现语言服务器与 PID 变化时写入，且两处失败都被静默吞掉）；账本键解析现在在存在任何人类可读形式时拒绝落入原始平台标识。

- **Unknown models were isolated into phantom quota pools by default / 未知模型默认被隔离成幽灵配额池**:
  `getQuotaPoolKey()` fell straight through to the raw reset time for any model not in the static pool table — an assumption that an unregistered model belongs to no existing pool. That is the unsafe direction, and it is what turned each new or renumbered Gemini tier into its own phantom pool three releases running. Lookups now also normalize catalog ids and display labels to their placeholder (previously only the placeholder form worked, and a raw reset time is a poor pool key because it drifts — on 2026-08-14 the same models reported 23:27:33 via one endpoint and 23:31:25 via another minutes apart, so pool members recorded from different samples land in different buckets), and an unregistered model falls back to its provider from the live spec, so a future Google model pools with Gemini without waiting for a release.
  `getQuotaPoolKey()` 对任何不在静态池表中的模型直接回落到裸重置时间——其隐含假设是"未登记的模型不属于任何现有池"。这是不安全的方向，也正是连续三个版本里每个新增或改号的 Gemini 档位都变成独立幽灵池的原因。现在查询会先把 catalog id 与显示名归一化为 placeholder（此前只有 placeholder 形态有效，而裸重置时间不适合作池键，因为它会漂移——2026-08-14 同一批模型经一个端点上报 23:27:33、相隔数分钟经另一个端点上报 23:31:25，因此从不同采样中记录的同池成员会落进不同的桶），未登记的模型则按活体规格中的 provider 归池，使未来的 Google 模型无需等待发版即可与 Gemini 同池。

- **Remote-WSL discovery was case-sensitive / Remote-WSL 发现区分大小写**:
  The Remote-WSL branch matched the language-server process line with a case-sensitive test, so an install path spelled `Antigravity` produced zero matches and "no language_server process found inside distro" on a perfectly healthy machine. Both the generic process filter and the native Windows branch were made case-insensitive when issue #62 was fixed in v1.16.13; this branch was missed. The line is lower-cased for the comparison only — the original is preserved byte-for-byte because it carries the CSRF token.
  Remote-WSL 分支以区分大小写的方式匹配语言服务器进程行，因此安装路径写作 `Antigravity` 时匹配数为零，在完全正常的机器上报 "no language_server process found inside distro"。通用进程过滤与原生 Windows 分支在 v1.16.13 修复 issue #62 时都已改为大小写不敏感，唯独漏了这一支。比较时仅对副本做小写化——原始行逐字节保留，因为其中含有 CSRF token。

- **Registry self-consistency holes found by the new invariants / 新增不变量发现的注册表自洽漏洞**:
  `getModelSpecs()` writes the resolved name back onto the shared spec object, and the name resolver echoes the raw key when it knows nothing — so `MODEL_UNSPECIFIED`, which is in neither the API map nor the static fallbacks, permanently overwrote its own spec name with the placeholder string. The generation detector in `guessContextLimitSpec()` only understood dotted versions, so every underscore-spelled platform id (`MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE`, the older catalog spelling of the sub-agent model the README describes) was given the 3.5+ profile of 256K with thinking support instead of its real 128K without. Both fixed, both pinned by tests.
  `getModelSpecs()` 会把解析出的名称写回共享的 spec 对象，而名称解析器在一无所知时会回显原始键——因此既不在 API 映射也不在静态兜底中的 `MODEL_UNSPECIFIED` 会用 placeholder 字符串永久覆盖自己的 spec 名称。`guessContextLimitSpec()` 的代际判定只认带小数点的版本号，于是所有以下划线拼写的平台 id（`MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE`，即 README 所述子智能体模型的旧目录拼写）都被套上 3.5+ 的 256K 且支持思考的画像，而非其真实的 128K 且不支持。两者均已修复并有测试钉死。

- **Port discovery missed a language server bound to all interfaces (issue #64) / 端口发现漏掉绑定在全部网卡上的语言服务器（issue #64）**:
  Reported by **@SecretLUL**, who also opened **PR #65** with a fix. Their report is what surfaced the localized-`netstat` break above; their patch additionally widened the bind addresses accepted when reading the port back out, which the localized-state fix alone did not cover. Both `extractPortFromNetstat` and the `lsof` path matched only a literal `127.0.0.1:PORT`, so a server listening on `0.0.0.0` (or `*`, `[::]`, `[::1]`) passed the PID and state checks and then yielded no port at all — discovery reported "no listening ports found" for a server that was running and reachable. Both now read the local-address column and accept every form that a client on 127.0.0.1 can reach. The column is read positionally rather than by scanning the line: a `netstat` listening row carries `0.0.0.0:0` in its *foreign* column, so scanning hands back port 0 for any row whose local address is a real interface IP.
  由 **@SecretLUL** 报告，并提交了 **PR #65** 修复。上文的本地化 `netstat` 故障正是由其报告暴露；其补丁还额外放宽了回读端口时接受的绑定地址，而这一点仅靠本地化状态修复无法覆盖。`extractPortFromNetstat` 与 `lsof` 路径都只匹配字面量 `127.0.0.1:PORT`，因此监听在 `0.0.0.0`（或 `*`、`[::]`、`[::1]`）上的服务器能通过 PID 与状态校验，却完全取不出端口——对一个正在运行且可达的服务器，发现流程报"未找到监听端口"。两者现均读取本地地址列，并接受 127.0.0.1 上的客户端能够抵达的全部形态。该列按列位读取而非扫描整行：`netstat` 监听行的**对端**列即为 `0.0.0.0:0`，扫描会让本地地址为真实网卡 IP 的行返回端口 0。

- **Custom pricing never reached the ledger, for two separate reasons / 自定义定价从未进入账本，且原因有两个**:
  The daily ledger priced calls against the built-in table only, so the Cost tab and the Calendar disagreed about the same day. Passing the merged table in — the obvious fix — changes nothing, which is why this survived: custom rows are unreachable through a merged table twice over. The prefix and fuzzy passes in `findPricing` walk keys in insertion order, so built-in `gemini-3.7-flash` is always reached before any custom row and wins for every variant id that starts with it. And the two sides do not even use the same key space — the Pricing tab labels its editable rows with the ledger's model key, a display name such as "Gemini 3.7 Flash (High)", while the ledger looks pricing up by catalog id such as `gemini-3.7-flash-high`. A new `findPricingWithCustom()` consults the custom table first and under every spelling a model answers to, and the archival, Calendar, Today's-ledger, model-card and timeline cost paths all go through it.
  每日账本仅按内置表为调用计价，因此 Cost 页与日历对同一天的金额并不一致。把合并表传进去——最显然的修法——毫无作用，这正是它得以长期存活的原因：自定义行经由合并表不可达，且不可达两次。`findPricing` 的前缀与模糊匹配按插入顺序遍历键，因此内置的 `gemini-3.7-flash` 总是先于任何自定义行被访问到，并对每一个以其为前缀的变体 id 取胜。而且两侧根本不在同一键空间——Pricing 页以账本的模型键标注可编辑行，即 "Gemini 3.7 Flash (High)" 这样的显示名，而账本按 `gemini-3.7-flash-high` 这样的 catalog id 查价。新增的 `findPricingWithCustom()` 会先查自定义表，并遍历该模型可被称呼的每一种拼写；归档、日历、今日账本、模型卡与时间线的成本路径现均经由它。

- **Costs archived at $0 are now recovered from their stored tokens / 归档为 $0 的成本现按已存 token 恢复**:
  A call is priced the moment it is recorded, so a model the platform ships mid-cycle — one with no price row yet — was recorded at $0 and then frozen into the archive that way. Gemini 3.7 Flash is exactly this case, and it became the platform default, so it likely affected everyone who kept the default. Two changes recover it. Archival now re-prices the day from the token counts the ledger kept alongside, which is the moment a number becomes permanent and so should use the best price available then rather than whatever the table held that morning. And a self-healing pass at startup fills per-model rows in already-archived days that carry no cost at all. That pass only ever fills gaps — a row already holding a number was priced correctly when written and comes out byte-identical — which is what makes it safe to run on every activation instead of once: a row whose model is still unknown today gets filled by whichever future release adds that price. Backfilled figures are flagged, because archived rows never kept cache-read tokens and a re-priced figure therefore excludes cache and is an underestimate. A model that resolves to no price is left absent rather than written as 0, which would be indistinguishable from a real zero-cost day. Days inside the Gemini 3.7 Flash introductory window are priced at the introductory rate even when backfilled after it expires, so a 2026 day cannot silently double once the table rolls over to the 2027 rates.
  调用在被记录的那一刻即完成计价，因此平台在周期中途上线的模型——尚无定价行者——会以 $0 记录并就此冻结进归档。Gemini 3.7 Flash 正是此种情形，而它已成为平台默认模型，因此保持默认设置的用户很可能都受影响。两处改动使其可恢复。归档现按账本一同保留的 token 数重新计价——归档是数字变为永久的时刻，因此理应采用彼时可得的最佳价格，而非当天早晨表中恰好存有的值。另有一道启动时的自愈流程，为已归档天中完全没有成本的每模型行补值。该流程只填空缺——已有数字的行在写入时即已正确计价，出来时逐字节不变——这正是它可以每次激活都运行而非只跑一次的原因：今天仍无法定价的行，会由未来某个补上该价格的版本填上。回填出的数字带有标记，因为归档行从未保留缓存读取 token，重新计价的结果不含缓存，属于低估。解析不到价格的模型保持缺省而非写入 0——写 0 将无法与真实的零成本天区分。处于 Gemini 3.7 Flash 引入期窗口内的日期，即使在其到期后才被回填也按引入期价计价，因此 2026 年的某一天不会在表切换到 2027 年价格后静默翻倍。

- **Localized display names resolved to no pricing at all / 本地化显示名完全解析不到定价**:
  With a non-English UI the cost of every Gemini model read $0. Model tiers are only resolvable while their suffix is in English, and the localized suffix survives kebab-casing, so "Gemini 3.1 Pro (高)" reached the end of `findPricing` unmatched. Claude names happened to survive — their built-in keys spell the decimal with a dash, matching the fallback's rewrite — while every Gemini key keeps the dot and so did not, which is why this went unnoticed. Both decimal spellings are now tried, along with the name stripped of its trailing tier parenthetical, which is locale-independent.
  在非英文界面下，所有 Gemini 模型的成本均显示为 $0。模型档位仅在其后缀为英文时可解析，而本地化后缀能存活于 kebab 转换，因此 "Gemini 3.1 Pro (高)" 走到 `findPricing` 末尾仍未匹配。Claude 的名称恰好幸免——其内置键以短横线拼写小数，与兜底的改写规则一致——而所有 Gemini 键保留小数点因而不匹配，这正是该问题长期未被察觉的原因。现同时尝试两种小数拼写，以及剥离末尾档位括号后的名称（后者与语言无关）。

- **A WSL-hosted extension never looked for the server in its own distro / WSL 内的扩展宿主从不在本发行版中查找服务器**:
  Under Remote-WSL the IDE spawns `language_server_linux_x64` inside the distro, and when the extension host also runs there that server is directly reachable on 127.0.0.1. But discovery treated "we are under WSL" as "the server is on the Windows host" and went straight to `/mnt/c` interop, so the one server such a host can actually connect to was never enumerated — the process filter's own WSL branch was unreachable code as a result. It now tries the local Linux server first and falls through to the Windows host as before. When the Windows-side server is found but every probe fails, the log now says why instead of reporting a generic failure that reads like the server is down.
  在 Remote-WSL 下，IDE 会在发行版内部拉起 `language_server_linux_x64`；当扩展宿主同样运行在其中时，该服务器经 127.0.0.1 直接可达。但发现流程把"我们在 WSL 中"等同于"服务器在 Windows 宿主上"，径直走 `/mnt/c` 互操作，于是这类宿主唯一真正能连上的服务器从未被枚举——进程过滤器自身的 WSL 分支因此成为不可达代码。现在会先尝试本地 Linux 服务器，未果再照旧回落到 Windows 宿主。当找到 Windows 侧服务器但所有探测均失败时，日志现在会说明原因，而不是给出一条读起来像"服务器已停止"的笼统失败信息。

- **Low-quota warning truncated by the model list / 低额度提醒被模型列表挤掉**:
  The shared gemini pool now spans three Flash generations plus Pro, and the warning joined every label — producing a notification so long that VS Code truncated it before the remaining-percentage, the only number that matters there. The list is now capped at three names plus a `+N` suffix, matching what the reset notification already did.
  共享的 gemini 池现横跨三代 Flash 外加 Pro，而该提醒会把所有标签拼接起来——通知长到 VS Code 会在剩余百分比之前就截断，而那恰恰是该提醒唯一重要的数字。现列表限制为三个名称加 `+N` 后缀，与重置提醒既有的做法一致。

### ✨ Improved / 改进

- **Panels hold up as the model list keeps growing / 面板在模型列表持续增长下保持可用**:
  With 14 models in the picker, the quota grid, Models-tab spec cards and Activity model cards switched to `repeat(auto-fill, minmax(min(100%, 220px), 1fr))` (240px for the Models-tab spec cards) so they reflow to a single column in a narrow panel instead of overflowing a fixed two-column layout; no count is hardcoded. The pricing editor rows no longer depend on `subgrid` (Chromium 114, which ships in VS Code 1.85, does not enable it) and stack vertically below 480px. Left accent colours cycle every 6 rows instead of running out. Long names such as "Gemini 3.7 Flash (Medium)" now wrap or ellipsise with a full `title`, and badges no longer get pushed off-screen — checked in both English and Chinese, where label widths differ. `color-mix(in srgb, …)` usages gained `rgba` fallbacks.
  picker 达到 14 个模型后，配额网格、Models 页规格卡与 Activity 模型卡改用 `repeat(auto-fill, minmax(min(100%, 220px), 1fr))`（Models 页规格卡为 240px），在窄面板下回流为单列，而不是撑破固定两列布局；数量未写死。定价编辑行不再依赖 `subgrid`（VS Code 1.85 搭载的 Chromium 114 未启用该特性），并在窄于 480px 时纵向堆叠。左侧强调色改为每 6 行循环，不再用尽。"Gemini 3.7 Flash (Medium)" 这类长名称现会折行或省略并带完整 `title`，徽章不再被挤出屏幕——中英双语下均已核对，两者标签宽度不同。`color-mix(in srgb, …)` 的使用处已补 `rgba` 兜底。

- **Bilingual gaps / 双语补齐**:
  Model tag titles (`Fast` / `New` / `Preview` / `Beta` / `Limited time`), Activity credits / checkpoint / MCP / artifact labels, DNA and completion config labels (`maxTokens`, `topK`, `topP`, …) and the cost-detail `tok × $…/M` line are now bilingual. Model display names themselves remain untranslated by design — they are the LS API's `label` verbatim, and reverse lookups resolve IDs by matching that exact string.
  模型标签文案（`Fast` / `New` / `Preview` / `Beta` / `Limited time`）、Activity 的积分 / 检查点 / MCP / 产物标签、DNA 与 completion 配置标签（`maxTokens`、`topK`、`topP` 等）以及费用明细的 `tok × $…/M` 行现已双语。模型显示名本身刻意不翻译——它们是 LS API `label` 的逐字原文，反查正是靠精确匹配该字符串来解析 ID。

### ⚠️ Known issues / 已知问题

- **Backfilled costs exclude cache reads and are an underestimate / 回填出的成本不含缓存读取，属于低估**:
  Archived per-model rows never kept cache-read token counts — they are dropped when a day rolls over — so a cost recovered from an archived day covers input, output and thinking only. How far it falls short is not knowable from the archive either, since the cache *hit rate* that is kept counts calls, not tokens. Such rows are flagged so a re-priced estimate is not mistaken for an original record. Days still in today's ledger are unaffected: cache tokens are present there and re-pricing is exact.
  归档的每模型行从未保留缓存读取 token 数——跨日时即被丢弃——因此从归档天恢复出的成本仅涵盖输入、输出与思考三项。差多少也无法从归档中得知，因为保留下来的缓存**命中率**统计的是调用次数而非 token 数。此类行带有标记，以免重新计价的估算值被误认作原始记录。仍在今日账本中的日期不受影响：那里缓存 token 齐备，重新计价是精确的。

- **A recovered cost can flicker while an older window is still open / 已恢复的成本在旧窗口仍开着时会闪烁**:
  Persisted state is written as a whole-file snapshot with no cross-window watcher, so any window still holding the copy it read at startup reverts whatever another window wrote — this is long-standing and applies to every field in the store, not just cost. Observed directly during testing: with a window from before the upgrade still running, a recovered cost appeared, was overwritten back to nothing, then reappeared. It converges, because the recovery only ever fills gaps and re-runs on every activation, and no amount can be double-counted — a row already holding a number is skipped. Closing windows that predate the upgrade settles it immediately.
  持久化状态以整文件快照写入，且窗口之间没有变更监听，因此任何仍持有其启动时所读副本的窗口都会覆盖另一个窗口刚写入的内容——此行为由来已久，且作用于该存储的每一个字段而不仅是成本。测试中直接观察到：当一个升级前就已运行的窗口仍开着时，恢复出的成本出现、被覆盖回空、然后再次出现。它会收敛，因为恢复流程只填空缺且每次激活都会重跑，且任何金额都不会被重复计入——已有数字的行会被跳过。关闭升级前就已打开的窗口即可立即稳定。

- **Cost settled at a quota reset cannot be re-priced / 配额重置时已结算的成本无法重新计价**:
  A settled entry keeps pool-level totals and per-model call counts but no per-model token split, so there is nothing to re-price it from and it keeps the cost it was written with. Its per-model share is apportioned by call count, which is approximate whenever models sharing a pool have different token profiles. Pre-existing and unchanged.
  已结算条目保留池级总量与每模型调用次数，但不保留每模型的 token 拆分，因此无从据以重新计价，只能沿用写入时的成本。其每模型份额按调用次数摊分，当同池模型的 token 画像不同时该摊分是近似的。此问题此前即存在，本次未改动。

- **A Windows-hosted language server stays unreachable from inside WSL / Windows 宿主上的语言服务器从 WSL 内部仍不可达**:
  This release makes a WSL-hosted extension find the language server running inside its own distro, which is the case it can actually connect to. The other case cannot be fixed from here: the Windows-side server binds the Windows loopback address, and under WSL2's default NAT networking no address the extension could dial reaches a socket bound there — the kernel refuses the connection outright, so this is not a firewall setting anyone can change. Discovery now says so explicitly rather than reporting a generic probe failure. The two workarounds are to install the extension on the Windows side (the default `extensionKind: ["ui", "workspace"]` behaviour under Remote-WSL, so most users are already there) or to enable `networkingMode=mirrored`, which Microsoft documents as making Windows services reachable on localhost from Linux — reported as unreliable on some builds, hence a workaround rather than a fix.
  本次发布让 WSL 内的扩展宿主能找到运行在同一发行版内的语言服务器，那才是它真正连得上的情形。另一种情形无法从本扩展侧修复：Windows 侧服务器绑定的是 Windows 的环回地址，而在 WSL2 默认的 NAT 网络下，扩展能拨的任何地址都无法抵达绑定于其上的套接字——内核直接拒绝连接，因此这并非任何人可以更改的防火墙设置。发现流程现会明确说明这一点，而不是给出笼统的探测失败。两条绕行方案是：把扩展装在 Windows 侧（Remote-WSL 下 `extensionKind: ["ui", "workspace"]` 的默认行为，因此多数用户本就在此），或启用 `networkingMode=mirrored`——微软文档称该模式可让 Linux 侧经 localhost 访问 Windows 服务，但有报告称其在部分版本上并不可靠，故为绕行方案而非修复。

### ✅ Tests / 测试

- **+70 vs v1.16.14 (203 → 273, 23 files) / 较 v1.16.14 新增 70 项（203 → 273，23 文件）**:
  Two new files cover the cost work. `pricing-resolution.test.ts` pins the localized display names that used to resolve to nothing, the two independent reasons a custom price could not reach the ledger — including a test that asserts the *old* merged-table behaviour, so the regression cannot come back unnoticed — and archival re-pricing recovering a cost the ledger froze at zero. `cost-backfill.test.ts` covers the backfill's guarantees rather than one happy path: a row with a cost is untouched, an unresolvable model stays absent instead of becoming 0, a model with no tokens likewise, a custom price outranks the introductory-window special case, a 2026 Gemini 3.7 Flash day is priced at the introductory rate even against a post-2027 table, the day total moves by exactly the sum of the rows filled, running twice equals running once, and the persisted version stays 1 so no reader discards the blob. Discovery gained wildcard-bind cases for both `netstat` and `lsof`, a guard that the foreign column is never mistaken for the local one, and the WSL binary override. Verified against this machine's real archive: 2 rows recovered, 53 already-priced rows byte-identical, second run a no-op.
  两个新文件覆盖成本相关改动。`pricing-resolution.test.ts` 钉住此前完全解析不到的本地化显示名、自定义价无法进入账本的两个独立原因（其中一条测试断言的是**旧的**合并表行为，使该回归不可能悄悄复现），以及归档重新计价恢复账本冻结为零的成本。`cost-backfill.test.ts` 覆盖的是回填的各项保证而非单一顺利路径：已有成本的行不被触碰、解析不到的模型保持缺省而非变成 0、无 token 的模型同理、自定义价优先于引入期特例、2026 年的 Gemini 3.7 Flash 日期即使面对 2027 年之后的表也按引入期价计价、日总额恰好移动所填各行之和、运行两次等同于运行一次、持久化 version 保持为 1 因而任何读取方都不会丢弃该数据块。发现模块新增 `netstat` 与 `lsof` 两侧的通配绑定用例、一条确保对端列不被误当作本地列的守卫，以及 WSL 二进制名覆盖。已对本机真实归档验证：恢复 2 行、53 条已有成本的行逐字节不变、二次运行为空操作。
  New coverage for the 3.7 registration (alias resolution, display names, 255K fallback, gemini pooling against a live resetTime, pooling by catalog id and display label as well as by placeholder, introductory pricing that must not bleed into the 3.6 / 3.5 rows, and the per-tier thinking profile), for the 3.6 renumber (active-ID preference on label lookup, archived `M264`-`M266` still resolving, old and new merging onto one aggregation key and one pool, identical pricing, and a GM-tracker case proving a call tagged with a retired placeholder is still counted into a pool expressed with live IDs), an exact-match collision guard for the new numbers (`M2980` / `M710` / `M7` must not inherit the Flash profile) plus a GM-tracker guard that an unrelated model is not swept in by M-number prefix collision, the three whole-registry invariants described above, a whole-lineup pooling test spanning three Flash generations, underscore-spelled platform ids resolving to the right generation, quota-pool collapsing in the tooltip under the real 14-model payload, and localized-Windows netstat cases including a connected socket and a UDP row.
  新增覆盖 3.7 注册（别名解析、显示名、255K 兜底、对活体 resetTime 的 gemini 归池、按 catalog id 与显示名归池而不仅是 placeholder、引入期定价且不得渗入 3.6 / 3.5 行、各档位思考画像）、3.6 改号（显示名反查优先活跃 ID、归档 `M264`-`M266` 仍可解析、新旧合并为同一聚合键与同一池、定价一致，以及一条 GM tracker 用例证明带退役 placeholder 的调用仍能计入以活体 ID 表达的池）、新编号的精确匹配碰撞守卫（`M2980` / `M710` / `M7` 不得继承 Flash 画像）外加一条 GM tracker 守卫确保无关模型不会因 M 编号前缀碰撞被卷入、上文所述的三条全注册表不变量、横跨三代 Flash 的整条产品线归池测试、下划线拼写的平台 id 解析到正确代际、真实 14 模型载荷下 tooltip 的配额池折叠，以及本地化 Windows 的 netstat 用例（含已连接套接字与 UDP 行）。

## [1.16.14] - 2026-07-22

> Adds full support for the new **Gemini 3.6 Flash** family (High / Medium / Low) with registry data live-probed from the running IDE, and fixes the **issue #63** status-bar tooltip clipping under `window.zoomLevel`. Ships registry corrections found during probing: M84's takeover of the "Gemini 3.5 Flash (High)" identity, doubled Flash context limits (128K → 256K), and an M-number substring-collision fix in the context-limit heuristic. Verified with a two-round codex adversarial review, cross-checked probes against two live language-server instances, and a live IDE install test. tsc clean, 21 files / 203 vitest tests green.
> 新增对 **Gemini 3.6 Flash** 全家族（High / Medium / Low）的完整支持（注册数据来自对运行中 IDE 的活体探测），并修复 **issue #63** 在 `window.zoomLevel` 下状态栏 tooltip 被裁切的问题。同时随附探测中发现的注册表校正：M84 接管 "Gemini 3.5 Flash (High)" 身份、Flash 上下文上限翻倍（128K → 256K）、上下文上限启发式的 M 编号子串碰撞修复。经两轮 codex 对抗式审查、双语言服务器实例交叉活体探测与运行中 IDE 真机安装实测验证。tsc 无错误，21 文件 / 203 项 vitest 用例全绿。
>
> Thanks **@damifan3** for the clear issue #63 report with screenshots (`window.zoomLevel: 0.5` + a clipped, unscrollable quota table) — it pinned the root cause immediately!
> 感谢 **@damifan3** 为 issue #63 提供带截图的清晰报告（`window.zoomLevel: 0.5` + 被裁切且无法滚动的配额表），使根因得以立即定位！

### ✨ Added / 新增

- **Gemini 3.6 Flash (High / Medium / Low) support / Gemini 3.6 Flash（High / Medium / Low）支持**:
  Live-probed from the running IDE (two language-server instances cross-checked, picker + catalog): `MODEL_PLACEHOLDER_M264` / `M265` / `M266` (`gemini-3.6-flash-high` / `-medium` / `-low`), plus the catalog-only `M196` (`gemini-3.6-flash-tiered`). Registered across all six registry tables — `DEFAULT_CONTEXT_LIMITS` (255,000 fallback; live checkpointer 256,000 / threshold 140,000), `responseModelAliases`, `KNOWN_QUOTA_POOLS` (**gemini** pool, evidenced by provider + checkpointer profile + sort group; without this entry `getQuotaPoolKey()` would fall back to raw `resetTime` and split 3.6 into phantom pools), `STATIC_MODEL_NAME_FALLBACKS`, `activeModelSpecs` (native 1M context / 64K output), and the Models-tab order. 3.6 coexists with 3.5 — the platform now defaults to M264 (tagged "Fast" / "Limited time").
  来自运行中 IDE 的活体探测（双语言服务器实例互证，picker + catalog 双面）：`MODEL_PLACEHOLDER_M264` / `M265` / `M266`（`gemini-3.6-flash-high` / `-medium` / `-low`），以及仅存在于目录的 `M196`（`gemini-3.6-flash-tiered`）。已注册进全部六张注册表——`DEFAULT_CONTEXT_LIMITS`（静态兜底 255,000；活体 checkpointer 上限 256,000 / 阈值 140,000）、`responseModelAliases`、`KNOWN_QUOTA_POOLS`（**gemini** 池，依据 provider + checkpointer 画像 + 排序同组三重证据；缺此条目 `getQuotaPoolKey()` 会回退裸 `resetTime`，把 3.6 分裂成幽灵独立池）、`STATIC_MODEL_NAME_FALLBACKS`、`activeModelSpecs`（原生 1M 上下文 / 64K 输出）与 Models 页排序。3.6 与 3.5 并存——平台默认模型现已切换为 M264（标签 "Fast" / "Limited time"）。

- **Gemini 3.6 Flash pricing / Gemini 3.6 Flash 定价**:
  New `gemini-3.6-flash` family key in `DEFAULT_PRICING`: **$1.50 input / $7.50 output per 1M tokens** (official Gemini API pricing, verified 2026-07-22 — output is cheaper than 3.5 Flash's $9.00). Without this key, 3.6 responseModels cannot fuzzy-match the 3.5 keys and every call would be silently costed at $0 — including costs written into daily archives, permanently under-reporting history.
  `DEFAULT_PRICING` 新增 `gemini-3.6-flash` 家族键：**每 1M token 输入 $1.50 / 输出 $7.50**（Gemini API 官方定价，2026-07-22 核验——输出价低于 3.5 Flash 的 $9.00）。缺失此键时 3.6 的 responseModel 无法模糊匹配到 3.5 的键，所有调用会被静默计为 $0——包括写入每日归档的成本，造成历史成本永久低报。

### 🐛 Fixed / 修复

- **Status-bar tooltip clipped under `window.zoomLevel`, with no scrollbar / 状态栏 tooltip 在 `window.zoomLevel` 下被裁切且无滚动条** (issue #63, thanks **@damifan3**):
  VS Code's status-bar hover has a fixed max height and cannot scroll, and the quota table grew one row per model — so under zoom the tooltip bottom (quota rows, credits, CTA) was simply cut off. New setting `antigravityContextMonitor.statusBar.tooltipDensity` (`auto` | `compact` | `full`, default `auto`) plus content-side budgeting in the new pure module `tooltip-budget.ts`: the quota table is capped (compact 3 / normal 5 rows; current model pinned first, scarcest quota next) with an "… and N more models — click to view all" line, low-priority sections fold first (checkpoint block, per-line details), and the "click to view details" CTA always stays last. All three tooltip entry points (active / idle / no-conversation) share the same budget. `auto` compacts when `window.zoomLevel ≥ 0.5`, when quota rows overflow, or under bilingual display pressure; configuration changes hot-reload the tooltip and a one-shot `Tooltip density: …` diagnostic line is logged for field debugging. The full model list remains available in the details panel (click the status bar), which scrolls properly.
  VS Code 状态栏 hover 高度固定且不可滚动，而配额表每多一个模型就多一行——缩放后 tooltip 底部（配额行、积分、CTA）直接被切掉。新增设置 `antigravityContextMonitor.statusBar.tooltipDensity`（`auto` | `compact` | `full`，默认 `auto`），配合新纯函数模块 `tooltip-budget.ts` 的内容侧预算：配额表限行（compact 3 行 / normal 5 行；当前模型置顶、额度最紧张的优先），超出显示"… 还有 N 个模型，点击查看全部"；低优先级分区（checkpoint 块、分行明细）先折叠；"点击查看详情" CTA 恒置底。三个 tooltip 入口（活跃 / 空闲 / 无会话）统一走同一预算。`auto` 在 `window.zoomLevel ≥ 0.5`、配额行数超限或双语显示压力下自动进入紧凑模式；配置变更即时热更新 tooltip，并打印一次性 `Tooltip density: …` 诊断行便于现场排查。完整模型列表仍可在详情面板查看（点击状态栏），面板可正常滚动。

- **Model registry drift: M84 identity takeover & doubled Flash limits / 模型注册表漂移：M84 身份接管与 Flash 上限翻倍**:
  Live probing showed `gemini-3-flash-agent` now resolves to **M84**, which has taken over the "Gemini 3.5 Flash (High)" identity, while M133 / M132 / M47 have been fully retired platform-side (kept as archived-data fallbacks, marked `[Retired]`). The 3.5 Flash checkpointer limit doubled to 256,000 in 2026-07, so the stale 127,000 static fallbacks for M84 / M20 / M187 were corrected to 255,000 (the intentional −1K offset distinguishes a static fallback from a live capture).
  活体探测显示 `gemini-3-flash-agent` 现解析到 **M84**——它已接管 "Gemini 3.5 Flash (High)" 身份，而 M133 / M132 / M47 已在平台侧彻底退役（保留为归档数据兜底，标注 `[Retired]`）。3.5 Flash 的 checkpointer 上限已于 2026-07 翻倍至 256,000，故将 M84 / M20 / M187 过期的 127,000 静态兜底校正为 255,000（刻意的 −1K 偏移用于区分静态兜底与活体捕获）。

- **Context-limit heuristic M-number substring collision / 上下文上限启发式的 M 编号子串碰撞**:
  `guessContextLimitSpec()` matched placeholder IDs by substring, so `M264` / `M265` / `M266` (all containing `m26`) would have been misclassified as Claude 160K thinking models. Placeholder IDs now match by exact M-number; unknown placeholders defer to live telemetry (returning the "calculating threshold…" shimmer) instead of falling back to keyword guessing. Hardened further after adversarial review: the Flash keyword branch is now generation-aware (pre-3.5 names such as `gemini-2.5-flash` / `gemini-3.1-flash-lite` keep the 128K profile; 3.5+ and unversioned names get 256,000 / 140,000), raw catalog names resolve through registered placeholders first (so `gemini-3-flash` matches M18's limit instead of a keyword guess), display labels resolve to the active ID rather than a retired one (`Gemini 3.5 Flash (High)` → M84), and the `MODEL_UNSPECIFIED` spec was aligned to the doubled Flash profile.
  `guessContextLimitSpec()` 此前对 placeholder ID 用子串匹配——`M264` / `M265` / `M266` 均包含 `m26`，会被误判为 Claude 160K thinking 系。现改为按 M 编号精确匹配；未知 placeholder 不再回落关键词猜测，而是交给活体遥测（返回"正在计算阈值…"流光）。对抗审查后进一步加固：Flash 关键词分支具代际感知（3.5 之前的名称如 `gemini-2.5-flash` / `gemini-3.1-flash-lite` 保持 128K 画像；3.5 及以上或无版本号名称为 256,000 / 140,000）；原始目录名优先经已注册 placeholder 解析（`gemini-3-flash` 对齐 M18 的上限而非关键词猜测）；显示名反查优先解析到活跃 ID 而非退役 ID（`Gemini 3.5 Flash (High)` → M84）；`MODEL_UNSPECIFIED` 规格同步对齐翻倍后的 Flash 画像。

- **Bilingual gaps / 双语补齐**:
  The initializing status-bar text and the About-page platform-chip `aria-label`s are now bilingual (previously English-only).
  状态栏初始化文案与 About 页平台徽章的 `aria-label` 现已双语（此前仅英文）。

### ✅ Tests / 测试

- **+50 vs v1.16.13 (153 → 203, 21 files) / 较 v1.16.13 新增 50 项（153 → 203，21 文件）**:
  New `tests/statusbar-tooltip.test.ts` (42 cases: quota-row selection, density-mode matrix incl. the zoom 0.5 boundary, CTA-last invariant, compact line budget, "… and N more" interpolation, protected quota-table budget regressions incl. a 45-line full-load scenario, emoji display width) and `tests/models-registry.test.ts` (12 cases: collision guard M264-266 vs M26/M35 incl. a hypothetical M350, Models-tab order, `gemini-3-flash-agent` → M84, 3.6 pricing lookup, plus 4 adversarial-review regression pins — label → active-ID resolution, raw-name/placeholder split closure, UNSPECIFIED spec alignment, generation-aware Flash fallback), plus extended pool-grouping (`KNOWN_QUOTA_POOLS` beats `resetTime` fallback), GM alias-capture, and display-name regression cases.
  新增 `tests/statusbar-tooltip.test.ts`（42 项：配额行选取、密度模式矩阵含 zoom 0.5 边界、CTA 恒置底不变量、紧凑行预算、"还有 N 个"插值、配额表受保护段预算回归含 45 行满负载场景、emoji 显示宽度）与 `tests/models-registry.test.ts`（12 项：碰撞守卫 M264-266 对 M26/M35 含假想 M350、Models 页排序、`gemini-3-flash-agent` → M84、3.6 定价查询，另含 4 条对抗审查回归钉——显示名解析到活跃 ID、原始名/placeholder 分裂闭合、UNSPECIFIED 规格对齐、Flash 代际感知兜底），并扩展归池（`KNOWN_QUOTA_POOLS` 优先于 `resetTime` 兜底）、GM 别名捕获与显示名回归用例。

### 📊 Stats / 统计

- **Files changed**: 13 code (10 modified + `src/tooltip-budget.ts`, `tests/statusbar-tooltip.test.ts`, `tests/models-registry.test.ts` new) + docs
- **TypeScript compile**: Zero errors · **vitest**: 21 files / 203 tests green
- **DailyLedger contract**: untouched (`serialize()` keys unchanged; `hasData` contract tests green) / DailyLedger 契约未触碰（`serialize()` 键集不变，`hasData` 契约用例全绿）

## [1.16.13] - 2026-07-02

> Fixes the Windows-only "LS not found" reported in **issue #62** (Windows 11 + Antigravity v2.1.1): the native discovery branch invoked `wmic` / `powershell.exe` / `netstat` by bare name, so a truncated Extension Host `PATH` silently broke language-server detection. Verified with a three-layer pass — Codex adversarial review (which caught and fixed a PID-range regression), an empty-`PATH` isolation probe, and a live IDE reload test (`PATH check: hasWbem=true` + `LS found pid=… port=…`, 0 errors). tsc clean, 19 files / 153 vitest tests green.
> 修复 **issue #62** 报告的 Windows 专属 "LS not found"（Windows 11 + Antigravity v2.1.1）：原生发现分支以裸命令名调用 `wmic` / `powershell.exe` / `netstat`，Extension Host 的 `PATH` 一旦被裁剪就会静默中断语言服务器检测。经三层验证——Codex 对抗式审查（发现并修正一处 PID 范围回归）、空-`PATH` 隔离探测、运行中 IDE 的 reload 实测（`PATH check: hasWbem=true` + `LS found pid=… port=…`，0 报错）。tsc 无错误，19 文件 / 153 项 vitest 用例全绿。
>
> Reported by **@SecretLUL** with a clear, reproducible Windows 11 / Antigravity 2.1.1 write-up (including the Administrator `launch-failed` crash) that made the root cause easy to pin down — huge thanks!
> 由 **@SecretLUL** 报告，附清晰可复现的 Windows 11 / Antigravity 2.1.1 说明（含以管理员运行的 `launch-failed` 崩溃），使根因得以迅速定位——特别感谢！

### 🐛 Fixed / 修复

- **Windows LS discovery no longer depends on the Extension Host `PATH` / Windows 语言服务器发现不再依赖 Extension Host 的 `PATH`** (issue #62):
  The native Windows branch now invokes `wmic` / `powershell.exe` / `netstat` by absolute `%SystemRoot%` path (`System32\wbem\WMIC.exe`, `System32\WindowsPowerShell\v1.0\powershell.exe`, `System32\NETSTAT.EXE`) via a new exported `buildWindowsExePath()`, mirroring what the WSL branch already did. When Antigravity is launched from the GUI with a truncated `PATH` (e.g. Win11 24H2+/25H2 removed WMIC as a Feature-on-Demand, dropping `System32\wbem`; or a missing `System32\WindowsPowerShell\v1.0`), `execFile` no longer fails with `ENOENT` and silently returns "LS not found". It falls back to the bare name only when `%SystemRoot%`/`windir` is genuinely absent (WSL interop keeps its `/mnt/c/...` paths).
  原生 Windows 分支现在通过新增导出的 `buildWindowsExePath()` 以 `%SystemRoot%` 绝对路径调用 `wmic` / `powershell.exe` / `netstat`（`System32\wbem\WMIC.exe`、`System32\WindowsPowerShell\v1.0\powershell.exe`、`System32\NETSTAT.EXE`），与 WSL 分支早已采用的做法一致。当 Antigravity 从 GUI 启动且 `PATH` 被裁剪（例如 Win11 24H2+/25H2 将 WMIC 作为可选功能移除、缺少 `System32\wbem`；或缺少 `System32\WindowsPowerShell\v1.0`）时，`execFile` 不再以 `ENOENT` 失败并静默返回 "LS not found"。仅当 `%SystemRoot%`/`windir` 确实缺失时才回退到裸命令名（WSL 互操作保留其 `/mnt/c/...` 路径）。

- **Robust Windows PID / port parsing / Windows PID 与端口解析加固**:
  A new exported `extractWindowsPid()` parses both the `wmic` CSV layout (PID in the last column) and the PowerShell `ConvertTo-Csv` layout (quoted PID in the first column), and accepts the full 32-bit Windows PID range — fixing an over-tight `< 1_000_000` cap (caught by the adversarial review) that could have rejected large process IDs the old `wmic`-only path accepted. `netstatLineMatchesPid()` now matches the trailing PID exactly on `LISTENING` lines, fixing a prior `endsWith` bug where PID `123` also matched `1123`. Process matching is case-insensitive but returns the original line unchanged, preserving the exact-case `csrf_token`.
  新增导出的 `extractWindowsPid()` 同时解析 `wmic` CSV 布局（PID 在末列）与 PowerShell `ConvertTo-Csv` 布局（带引号 PID 在首列），并接受完整 32 位 Windows PID 范围——修正了一处过紧的 `< 1_000_000` 上限（对抗式审查发现），该上限可能拒绝旧 `wmic` 路径本可接受的大进程 ID。`netstatLineMatchesPid()` 现在只对 `LISTENING` 行精确匹配行尾 PID，修复此前 `endsWith` 把 PID `123` 误配 `1123` 的问题。进程匹配大小写不敏感，但返回原始行不变，保留 `csrf_token` 的精确大小写。

- **Defensive PowerShell fallback / PowerShell 回退兜底加固**:
  The PowerShell process-scan fallback is now wrapped in `try/catch` with an `existsSync` pre-probe, so an unexpected spawn failure degrades gracefully instead of throwing; `wmic` is only cached as "available" when its output actually contains a `language_server_windows` line.
  PowerShell 进程扫描回退现在包裹在 `try/catch` 中并带 `existsSync` 预探测，意外的 spawn 失败会优雅降级而非抛出；仅当 `wmic` 输出确实包含 `language_server_windows` 行时才将其缓存为“可用”。

- **Discovery diagnostics in the Output channel / Output 通道内的发现诊断**:
  Discovery now logs a one-shot `PATH check: hasWbem=… hasWindowsPowerShell=… SystemRoot=…` line plus a distinct message at every "return null" exit, all threaded to **Output → "Antigravity Context Monitor"**, so a future "LS not found" report can be diagnosed to the exact failing step without a rebuild.
  发现流程现在打印一次性 `PATH check: hasWbem=… hasWindowsPowerShell=… SystemRoot=…`，并在每个“返回 null”出口打印可区分的信息，全部汇入 **Output → “Antigravity Context Monitor”**，使日后的 "LS not found" 报告无需重新构建即可定位到失败的确切步骤。

### 📝 Docs / 文档

- **README / readme_CN**: added a Windows troubleshooting note — read the `PATH check:` line in the Output channel when the status bar is stuck on `LS not found`, and **do not run Antigravity as Administrator** (it does not help detection and can crash the IDE at launch with `The window terminated unexpectedly (reason: 'launch-failed', code: '18')`, an Electron/Chromium sandbox issue unrelated to this extension).
  **README / readme_CN**：新增 Windows 排障说明——当状态栏卡在 `LS not found` 时查看 Output 通道的 `PATH check:` 行，并**请勿以管理员身份运行 Antigravity**（对检测无帮助，且可能导致 IDE 启动崩溃并报 `The window terminated unexpectedly (reason: 'launch-failed', code: '18')`，该崩溃属于 Electron/Chromium 沙箱问题，与本扩展无关）。

## [1.16.12] - 2026-06-11

> Contributed fix by **@NightMin2002** (PR #61), verified with a three-way independent review (codex adversarial + gemini cross + Claude corner-case) and 7 zero-mock probes against real persisted state — which caught a live specimen of this very bug (an empty ledger stuck at `2026-06-05` for 6 days). Maintainer runtime follow-up included below. Huge thanks to **@NightMin2002**!
> 本版核心修复由 **@NightMin2002** 贡献（PR #61），经三路独立审查（codex 对抗 + gemini 交叉 + Claude 角点）与 7 组针对真实持久化状态的零-mock 探测验证——实测期间在维护者本机抓到了该 bug 的活体（空账本的 `dateKey` 滞留 `2026-06-05` 达 6 天）。下方附维护者运行时跟进。特别感谢 **@NightMin2002**！

### 🐛 Fixed / 修复

- **Today's Ledger recovers from stale empty state / 今日累计可从旧日期空状态恢复** (PR #61 by **@NightMin2002**):
  DailyLedger restore now normalizes a previous-day empty ledger to today's date instead of preserving a stale `dateKey` with no data to archive. This prevents new calls from being extracted repeatedly but rejected with `added=0`, which kept the "Today's Ledger / 今日累计" panel hidden after a no-usage previous day.
  DailyLedger 恢复时会将“旧日期且无数据”的空账本归一到今天，而不是保留没有归档价值的旧 `dateKey`。这避免前一天无用量后，次日新增调用被反复提取但全部 `added=0` 拒绝，导致“今日累计”面板不显示。

- **Runtime midnight-crossover self-heal (maintainer follow-up) / 运行时跨午夜自愈（维护者跟进）**:
  The same wedge could still occur without a restart: when an empty ledger survived midnight in a running IDE, archival skipped it (`hasData=false`), its `dateKey` stayed on yesterday, every new call was rejected, and once `lastArchivalDateKey` advanced there was no trigger left to repair it. A new `DailyLedger.normalizeIfStaleEmpty()` single source of truth now normalizes stale/future **empty** ledgers at all three entry points — `restore()`, `performDailyArchival()` and `recordCalls()` — so recording self-heals even the already-persisted wedge form (verified against a live specimen: an empty ledger stuck at `2026-06-05` with `lastArchivalDateKey` already on today). Data-bearing stale ledgers keep the archival-first ordering (still rejected until archived). Also removed the `toLocalDateKey()` double-evaluation race in the restore guard, added one-line startup/polling logs whenever normalization fires, and locked the behavior with 8 new red-first regression tests (19 files / 127 tests green).
  同样的卡死不重启也会发生：IDE 持续运行跨午夜时，空账本因 `hasData=false` 被归档跳过、`dateKey` 停留昨天、新调用全部被拒，且 `lastArchivalDateKey` 推进后再无任何修复触发点。新增 `DailyLedger.normalizeIfStaleEmpty()` 单一事实源，`restore()` / `performDailyArchival()` / `recordCalls()` 三入口统一将“旧日期/未来日期且空”的账本归一到今天，使既成 wedge 态（实测活体：空账本滞留 `2026-06-05` 且 `lastArchivalDateKey` 已为今天）也能在记录时自愈；有数据的旧账本保持“归档先于记录”原时序。同时消除 restore guard 中 `toLocalDateKey()` 双调用竞态，归一化发生时在启动/轮询日志各打一行，并以 8 条红测先行的回归用例锁定行为（19 文件 / 127 用例全绿）。

- **Normalization never persists an empty snapshot / 归一化不落盘空快照**:
  A normalization-only (still empty) ledger is no longer written back to durable state at startup or before recording — flushing an empty full snapshot could overwrite another window's just-written data via the known multi-window last-writer-wins issue. Normalization is idempotent at every entry point, and the first `added>0` persist writes the corrected `dateKey`. The startup log now also requires `version === 1` so unrecognized legacy states are not misreported as "normalized". (Caught by the second-round codex adversarial review.)
  归一化后仍为空的账本不再在启动/记录前写回持久化状态——空快照整份落盘可能借助已知的多窗口后写覆盖问题，覆盖另一窗口刚写入的有数据账本。归一化在每个入口幂等执行，首次 `added>0` 持久化即把修正后的 `dateKey` 写入磁盘。启动日志同时加上 `version === 1` 条件，避免无法识别的旧版状态被误报为“已归一化”。（由第二轮 codex 对抗式审查发现。）

## [1.16.11] - 2026-06-03

### 🛠️ Maintainer Review & Hardening / 维护者审查与加固

> Post-merge follow-up after a multi-model review (codex backend + Antigravity frontend + Claude cross-verification) and zero-mock probe testing of PR #60. Huge thanks to **@NightMin2002** for the DailyLedger refactor that solves real archival data-loss pain.
> PR #60 合并后的多模型审查（codex 后端 + Antigravity 前端 + Claude 交叉验证）与零-mock 实测跟进。特别感谢 **@NightMin2002** 贡献的 DailyLedger 重构，真正解决了归档丢数的痛点。

- **Timezone-independent daily-archival tests / 每日归档测试去时区依赖**: `tests/daily-archival-time.test.ts` hard-coded `+08:00` timestamps and only passed under UTC+8 (2 failures elsewhere). Rebuilt them on the local-time `Date` constructor to match `toLocalDateKey()`; the suite now passes under UTC, America/New_York, Australia/Melbourne and Asia/Shanghai (19 files / 118 tests).
  `tests/daily-archival-time.test.ts` 硬编码 `+08:00`，仅在 UTC+8 通过（其他时区 2 个失败）。改用本地时区 `Date` 构造以匹配 `toLocalDateKey()`；现已在 UTC / 纽约 / 墨尔本 / 上海 全部通过（19 文件 / 118 用例）。

- **Quota-reset settlement is now cutoff-aware / 额度重置结算引入时间切分**: `settleForQuotaReset()` gained a `cutoffTime` parameter and per-call retention, so a new-cycle call recorded before the proactive settle stays in the active bucket instead of being swept into the old cycle's settled entry.
  `settleForQuotaReset()` 新增 `cutoffTime` 参数并保留 per-call 明细：额度重置后、主动结算前记录的新周期调用会保留在“今日累计”，不再被错误并入上一周期的“已结算”。

- **Settled entries preserve thinking & cache-creation tokens / 已结算条目保留思考与缓存创建 Token**: `LedgerSettledEntry` now carries `totalThinkingTokens` and `totalCacheCreation`, propagated into midnight archival (no longer hard-coded to 0); per-model rounding remainder is allocated so per-model sums reconcile with the total.
  `LedgerSettledEntry` 现保存 `totalThinkingTokens` 与 `totalCacheCreation` 并在凌晨归档中传播（不再写死为 0）；逐模型舍入余数被分配，确保逐模型合计与总额一致。

- **No daily-ledger data loss when archival is skipped / 归档跳过时不再丢失当日账本**: GMTracker now commits ledger read-positions only after the ledger accepts the calls, so calls rejected during a date-change window are retried instead of being permanently dropped if `performDailyArchival` is skipped or throws.
  GMTracker 改为账本接受调用后才提交读取位置；当 `performDailyArchival` 被跳过或抛错时，跨日窗口中被拒绝的调用会重试而非永久丢失。

- **Defensive clamps + safer legacy migration / 防御性下限与更安全的旧版迁移**: all active-bucket subtractions are clamped with `Math.max(0, …)`; legacy migration now distinguishes `not_found / imported / empty / failed` and only marks itself done on a definitive outcome, so a transient DB-read failure no longer permanently skips recovery.
  所有“今日累计”扣减加 `Math.max(0, …)` 下限保护；旧版迁移区分 `not_found / imported / empty / failed`，仅在确定性结果时标记完成，避免一次瞬时读取失败永久跳过恢复。

- **Ledger revert / restart resilience + settlement completeness / 账本回退·重启鲁棒性与结算完整性**: dedup keys now embed the call identity (`conv:index|exec:…`), so calls made after a conversation is reverted are recorded while unchanged calls that return are still de-duplicated; a conversation reverted below its recorded position lowers the tracker read-position and is reported so its stale ledger ids get cleared; submitted call identities and positions now persist through `serialize()/restore()`, so this protection survives an IDE restart (with legacy-position backfill for older snapshots). Quota-reset settlement additionally clears any restored legacy aggregate not backed by per-call records, and calls with missing/invalid `createdAt` are stamped at observed-time so they settle instead of getting stuck in "today".
  账本去重键现在内嵌调用身份（`conv:index|exec:…`）：对话回退后新产生的调用会被记录，而原样返回的调用仍被正确去重；当回退使对话调用数低于已记录位置时，会下调 tracker 读取位置并上报该对话以清理其陈旧账本 id；已提交的调用身份与读取位置通过 `serialize()/restore()` 持久化，IDE 重启后保护依然有效（并为旧版快照回填位置身份）。额度重置结算还会清算恢复态中无 per-call 明细支撑的旧版聚合用量；对缺失/非法 `createdAt` 的调用按观察时间打戳，使其能正常结算而不再卡在“今日累计”。

- **Frontend hardening / 前端加固**: escaped the model display name / id / placeholder / provider in the Models tab to remove an HTML-injection vector; added VS Code light-theme overrides for the Today's Ledger cards (previously white-on-light, invisible); removed dead code (`thresholdSaved` listener, orphaned `.qt-*` and `data-accent="debug"` CSS, an unused variable).
  前端加固：Models 标签页转义模型显示名 / ID / 占位符 / 提供方，消除 HTML 注入面；为“今日账本”卡片补齐 VS Code 浅色主题样式（此前浅色下白字不可见）；清理死代码（`thresholdSaved` 监听、孤立 `.qt-*` 与 `data-accent="debug"` 样式、未使用变量）。

- **Docs sync / 文档同步**: removed the deleted Quota Tracking tab (and its screenshot) from README/readme_CN and dropped `webview-history-tab.ts` from the module list in `docs/technical_implementation.md`.
  文档同步：从 README / readme_CN 移除已删除的额度追踪标签页（及其截图），并在 `docs/technical_implementation.md` 模块列表中移除 `webview-history-tab.ts`。

### ⚠️ Known Issues / 已知问题

- **Multi-window ledger writes are last-writer-wins / 多窗口账本写入为后写覆盖**: when multiple IDE windows poll concurrently they each serialize the full `dailyLedgerState`, so one window can overwrite another's just-written ledger. Low probability in practice (writes only on new-call detection); a proper cross-window merge/lock is deferred to a follow-up.
  多个 IDE 窗口并发轮询时各自整份序列化 `dailyLedgerState`，存在后写覆盖先写的风险。实际触发概率低（仅在检测到新调用时写入）；跨窗口合并/锁留待后续迭代。

### 🐛 Fixed / 修复

- **Quota-reset settlement no longer triggered by resetTime drift / 额度重置结算不再被 resetTime 漂移误触发**:
  Added a stricter reset-time turnover gate: settlement now requires the previous reset time to have passed and the new reset time to jump forward by a meaningful cycle window. Small future drift or first-use resetTime correction no longer moves today's active ledger into the settled bucket. GM archival filtering now prefers exact archived call IDs when hydrated calls are available, and stale future account-model cutoffs are purged on restore/build/serialize so they cannot keep hiding later same-model calls.
  新增更严格的 resetTime 周期切换判定：只有旧 resetTime 已经过期，并且新 resetTime 向未来发生明确周期跳转时才触发结算。小幅未来漂移或首次使用后的 resetTime 校正，不会再把“今日累计”提前搬到“已结算”。GM 归档过滤在有明细调用时优先使用精确 call ID，恢复态遗留的未来 account-model cutoff 会在 restore/build/serialize 路径清理，避免继续隐藏后续同模型调用。

- **Live GM panels no longer replay stale persisted snapshots / GM 实时面板不再回放旧持久化快照**:
  `getUiSummary()` and the UI full-summary path now wait for live GM hydration instead of returning restored `_lastSummary` as if it were current data. The GM Data model cards also require a live `gm.modelBreakdown` and no longer fall back to stale Activity summary fragments. This prevents Context Intelligence, Context Growth, Conversation Distribution, Error Details, and Model Stats from displaying old data as live state after startup or account/model switches.
  `getUiSummary()` 和 UI full-summary 路径现在会等待 GM 实时补拉完成，不再把恢复态 `_lastSummary` 当作当前数据返回。GM Data 的模型卡片也只读取实时 `gm.modelBreakdown`，不再回退到旧 Activity 摘要片段。这样可以避免启动或切换账号/模型后，把旧的上下文情报、上下文增长、对话分布、错误详情和模型统计冒充为实时数据。

- **Hardened GM model identity capture for M132/M133-style drift / 加固 GM 模型身份捕捉，避免 M132/M133 误归并**:
  `chatModel.model` is now treated as the authoritative model identity. If GM metadata is missing the model or only resolved through a low-trust `responseModel` alias, the enriched trajectory path can fill it from `steps[].metadata.requestedModel`, `metadata.generatorModel`, or the user planner requested model. `responseModel` alias registration now rejects conflicting remaps and unspecified targets, and each GM call records an optional `modelSource` for diagnostics.
  现在以 `chatModel.model` 作为最高可信模型身份。若 GM 元数据缺少模型，或只能通过低可信 `responseModel` 别名推断，则完整 trajectory 增强路径会从 `steps[].metadata.requestedModel`、`metadata.generatorModel` 或用户 planner requested model 中补齐。`responseModel` 别名注册现在会拒绝冲突重映射和 unspecified 目标，每条 GM 调用也会记录可选的 `modelSource` 方便后续诊断。

- **GM Data containers disappearing after restart or idle restore / 重启或恢复态下 GM 容器消失**:
  Prevented `GMTracker.fetchAll()` from skipping restored idle conversation stubs whose `calls` array is still empty, and rehydrated file-backed `gmDetailedSummary` into `GMTracker` during startup. This fixes cases where `Context Intelligence`, `Conversations`, `Context Growth`, and `Error Details` vanished until the user re-activated the conversation manually.
  修复 `GMTracker.fetchAll()` 在恢复态下误跳过空 `calls` 的 idle 对话 stub，并在启动时将文件持久化的 `gmDetailedSummary` 回灌进 `GMTracker`。这解决了 `上下文情报`、`对话分布`、`上下文增长`、`错误详情` 等 GM 容器在重启后消失、必须重新操作当前对话才恢复的问题。

- **Missed refresh when only GM details changed / 仅 GM 细节变化时漏刷新的问题**:
  Replaced the old coarse `hasGMSummaryChanged()` counters-only check with a lightweight signature over model DNA, context growth, tool/error distributions, tool catalog, recent error entries, and per-conversation latest call / checkpoint / system-context content. Panel refresh and persistence now trigger even when totals stay the same but GM detail fields have changed.
  将原来只比较总调用数和总 token 的粗粒度 `hasGMSummaryChanged()` 判定，改为覆盖模型 DNA、上下文增长、工具/错误分布、工具目录、最近错误条目，以及每个对话 latest call / checkpoint / system-context 内容的轻量签名。现在即便总量不变，只要 GM 明细变化，面板刷新和持久化也会正常触发。

- **Stale Sessions GM snapshot when call count stayed flat / 调用数不变时 Sessions 页 GM 快照卡旧值**:
  `monitor-store.ts` now compares latest GM call identity, latest model, credits, and timestamp instead of only `calls.length`, so the Sessions tab keeps up with GM detail changes that do not increase the number of calls.
  `monitor-store.ts` 现在比较 latest GM call 标识、最新模型、积分和时间，而不再只看 `calls.length`，因此 Sessions 标签页在“调用数没增加但 GM 细节已变化”的情况下也能及时更新。

- **Recent Activity warm-up no longer hard-capped at 30 and runtime timeline no longer truncates / 最近操作不再受 30 条硬编码和运行时截断限制**:
  Removed the old warm-up tail cap that only injected the last 30 steps per conversation, and stopped trimming the live `recentSteps` runtime buffer. The timeline now keeps the full in-memory recent activity stream for the current session, while persistence still applies a safety cap to avoid uncontrolled state-file growth after restart.
  移除了启动 warm-up 阶段“每个对话只注入最后 30 步”的硬编码，并取消了运行时 `recentSteps` 缓冲区的实时裁剪。现在当前会话中的最近操作时间线会保留完整内存流，持久化阶段仍保留安全上限，避免重启恢复时状态文件无限膨胀。

- **Midnight archival no longer skipped by early-return poll branches / 午夜归档不再被轮询提前返回分支跳过**:
  Moved the daily archival check to the front half of the polling cycle and refreshed the panel even when there is no current conversation. This fixes cases where crossing midnight with no active chat could leave the previous day unarchived until a later interaction.
  将每日归档检查前置到轮询前半段，并补上“当前无对话”分支的面板刷新。这样跨过午夜但当时没有活跃聊天时，也不会再因为提前 return 而把前一天归档拖到后面某次交互才执行。

- **DailyLedger day-bucket boundary hardening / DailyLedger 日期桶边界加固**:
  `DailyLedger.recordCalls()` now rejects calls that fall outside the bucket's local-day window on both sides, blocking not only historical backfill pollution but also future-day calls from being written into the current day's ledger during cross-midnight reload scenarios.
  `DailyLedger.recordCalls()` 现在会同时拒绝落在当前日期桶之外两侧的调用时间，既阻断历史回灌污染，也阻断跨午夜重载场景下“已属于下一天”的调用误写入当天账本。

- **Quota Tracking UI removed while retaining backend settlement logic / 移除额度追踪 UI，保留后端结算链路**:
  Removed the dedicated `Quota Tracking` tab, the related Settings toggle, the About navigation card, and the obsolete `webview-history-tab.ts` renderer. `QuotaTracker` remains in place as a backend-only component for quota-reset settlement, cached-account archival, and GM summary repair, but the panel no longer passes its instance through the webview payload.
  移除了独立的 `Quota Tracking` 标签页、对应的设置开关、About 导航卡片，以及已经无用的 `webview-history-tab.ts` 渲染器。`QuotaTracker` 仍作为纯后端组件保留，用于额度重置结算、缓存账号归档和 GM 摘要修复，但面板不再通过 webview payload 传递它的实例。

- **Removed Settings debug/testing controls / 移除设置页调试入口**:
  Deleted the Settings tab's debug/testing card and its private simulate/restore/clear command chain, along with the temporary dev snapshot state. This leaves the production panel focused on user-facing configuration only.
  删除了设置页中的调试/测试卡片，以及对应的模拟归档、恢复快照、清空调试命令链和临时快照状态，使正式面板只保留面向用户的配置项。

### ✅ Tests / 测试

- **Added regression coverage for quota reset filtering and model capture / 新增额度重置过滤与模型捕捉回归测试**:
  Added `tests/reset-time-turnover.test.ts`, `tests/gm-quota-reset-filter.test.ts`, and `tests/gm-model-capture.test.ts` to cover resetTime drift suppression, exact-call quota archival, stale future cutoff cleanup, trajectory model fallback, responseModel alias conflict protection, and authoritative `chatModel.model` preservation.
  新增 `tests/reset-time-turnover.test.ts`、`tests/gm-quota-reset-filter.test.ts`、`tests/gm-model-capture.test.ts`，覆盖 resetTime 漂移抑制、精确调用归档、陈旧未来 cutoff 清理、trajectory 模型兜底、responseModel 别名冲突保护，以及明确 `chatModel.model` 不被覆盖。

- **Added regression coverage for GM restore and detail-refresh paths / 新增 GM 恢复与细节刷新回归测试**:
  Added `tests/gm-tracker-restore-fetch.test.ts`, `tests/gm-summary-change.test.ts`, and `tests/monitor-store-gm.test.ts` to cover restored idle stub re-fetching, detailed GM summary diffing, and Sessions GM snapshot refresh behavior.
  新增 `tests/gm-tracker-restore-fetch.test.ts`、`tests/gm-summary-change.test.ts`、`tests/monitor-store-gm.test.ts`，覆盖恢复态 idle stub 补拉、GM 细节摘要比对，以及 Sessions 页 GM 快照刷新行为。

- **Added time-simulation coverage for rollover and recent-activity behavior / 新增跨午夜与最近操作时间模拟测试**:
  Added `tests/activity-recent-steps.test.ts`, `tests/daily-ledger-date-filter.test.ts`, and `tests/daily-archival-time.test.ts` to cover full warm-up activity injection, local-day ledger boundary filtering, cross-midnight archival rollover, and stale-ledger startup recovery.
  新增 `tests/activity-recent-steps.test.ts`、`tests/daily-ledger-date-filter.test.ts`、`tests/daily-archival-time.test.ts`，覆盖最近操作 warm-up 全量注入、本地日期边界过滤、跨午夜归档 rollover，以及 stale ledger 启动补归档。

### ✨ Added & Refactored / 新增与重构

- **Double-ledger multi-path cost breakdown merging / 双轨多路账本费用并轨归并**:
  Redesigned the "Pricing" tab rendering logic to pass both the settled ledger (`lastLedgerSettled`) and the daily active ledger (`lastTodayLedgerActive`) directly to `buildPricingTabContent()`. Merges active ledger's per-model token metrics (input, output, cache, and thinking) with settled ledger's proportional metrics under a unified dual-ledger merging routine. This resolves the empty pricing card warning ("Cost analysis will appear...") and retains the day's total telemetry (e.g. merging today's $11.64 active cost with $0.818 settled cost for a $12.458 grand total) even when switching to idle/no-conversation sessions.
  重构“费用（Pricing）”选项卡的渲染链路，支持将已结算账本 `lastLedgerSettled` 与今日活跃账本 `lastTodayLedgerActive` 共同传入 `buildPricingTabContent()`。通过双轨并轨归并算法，将今日活跃账本中分模型分项 Token 与费用，同已结算账本的历史分摊数据进行归并汇总。这解决了切换到空闲/无对话会话时出现的“费用分析将在 GM 数据可用后显示”显示空白卡片问题，并整合全天发生的总计费用（例如将今日活跃的 $11.64 与已结算的 $0.818 合并为 $12.458 汇总展示）。

- **Called custom pricing model highlighting / 高亮今天已使用自定义价格模型**:
  Extracted all active responseModel IDs directly from the dual-ledger merged rows to compile a dedicated `calledModelKeys` set, passing it directly to `buildEditablePricingTable()`. Features lookups via `calledModelKeys.has(entry.responseModel)`. This decouples the custom pricing card from the current conversation's volatile memory, ensuring that all models called today remain highlighted across any chat session restarts.
  直接从双轨归并汇总后得到的 `rows` 模型明细中动态提取今天实际有消耗和 Token 产生的 `responseModel` ID 集合 `calledModelKeys`，并将其作为高亮基准传入 `buildEditablePricingTable()`。这使得自定义价格表格的高亮状态与当前对话的易失性 Summary 解耦，无论切换到哪个对话，今天使用过的模型都能够在自定义价格列表中高亮显示。

- **Dead code removal for pendingArchives container / 移除与清理 pendingArchives 过时死代码**:
  Removed the deprecated baselined cycles `pendingArchives` and `_pendingArchives` storage, serialize/restore, and reset lifetime routines across `gm/tracker.ts`, `daily-archival.ts`, and `gm/types.ts`, since the new `DailyLedger` now manages both active and settled telemetry as a single source of truth.
  从 `gm/tracker.ts`、`daily-archival.ts`、`gm/types.ts`、`gm/index.ts` 及 `gm-tracker.ts` 中清空并删除了已废弃的模型重置待归档区 `pendingArchives` 容器及其对应的成员变量、写入、清空、序列化与再导出逻辑，由新增的 `DailyLedger` 增量记账提供统一的唯一真实数据源。

### ⚙️ Refactored & Optimized / 重构与优化

- **Automatic legacy data migration for seamless upgrades / 旧版数据自动迁移与平滑升级**:
  Introduced a self-contained `legacy-migration.ts` module to auto-detect pre-2.0 Antigravity settings and SQLite databases (`state.vscdb`) upon extension activation. Extracts historical calendar records and language preferences via a child process invoking `node --experimental-sqlite`. Automatically merges retrieved history into `DailyStore` without overwriting active data.
  新增独立的 `legacy-migration.ts` 模块，在插件激活时自动检测 2.0 之前旧版本 Antigravity 的 SQLite 数据库（`state.vscdb`）路径。通过子进程安全调用 `node --experimental-sqlite` 提取历史日历记录与语言偏好，并自动归并写入当前 `DailyStore`（只增量合并，不覆盖已有数据），实现平滑无缝升级。

- **DailyStore.mergeRecords() for incremental data merging / DailyStore.mergeRecords() 增量日历合并**:
  Added a safe merge utility to prevent accidental database overwrites during cross-version data recovery and import tasks.
  新增跨版本数据恢复及导入时的增量合并方法，确保只写入缺失日期的记录，绝不覆盖或损坏已有日历数据。

- **Comprehensive multi-account archival integration tests / 完善的多账号归档集成测试**:
  Added `tests/multi-account-archival.test.ts` to ensure data isolation, serialization consistency, and robust multi-account baseline rollover.
  新增 `tests/multi-account-archival.test.ts` 集成测试，全面覆盖多账号场景下的序列化、反序列化、额度重置归档流程，确保在多账号频繁切换和重置时日历统计的完整与强隔离。

- **Unified Gemini Quota Pool mapping / 统一的 Gemini 额度池映射**:
  Merged `gemini-pro` and `gemini-flash` quota pools into a single unified `gemini` pool in `KNOWN_QUOTA_POOLS` (defined in `src/models.ts`), aligning with the mid-2026 platform-level shared quota policy for the Gemini 3.5 model family.
  将已知额度池中的 `gemini-pro` 和 `gemini-flash` 统一合并为单一的 `gemini` 额度池（在 `src/models.ts` 的 `KNOWN_QUOTA_POOLS` 中定义），以适配 2026 年中旬官方平台针对 Gemini 3.5 系列模型实行的共享配额新政策，保证跨模型的额度计数正确归属。

### ⚙️ Refactored & Optimized / 重构与优化

- **Daily date filter for GMTracker and UI Cards / 限制今日模型统计与界面卡片的数据来源日期**:
  In `GMTracker._buildSummary()`, `getNewCallsSinceLastRecord()`, `baselineForQuotaReset()`, and `buildModelCards()`, calls are filtered by checking `Date.parse(createdAt) < dayStartMs`. This prevents historical calls from older or archived conversations from being counted in today's active metrics, while still allowing the "Recent Activity" timeline to render the full history.
  在 `GMTracker._buildSummary()`、`getNewCallsSinceLastRecord()`、`baselineForQuotaReset()` 以及 `buildModelCards()` 中，统一增加今日当地零点时间戳过滤（`Date.parse(createdAt) < dayStartMs`）。这能阻断历史旧对话的数据污染今日模型调用和费用统计指标，同时确保“最近操作”面板依旧能显示全量操作历史。

- **Skip redundant RPC requests for idle sessions / 自动跳过空闲对话的批量轮询**:
  Optimized the `GMTracker.fetchAll()` loop by skipping RPC trajectory requests when a conversation is idle, not currently active, and its step count matches the cached state. This resolves the polling lag where concurrently checking dozen of dormant sessions could block initial loading for up to one minute.
  优化 `GMTracker.fetchAll()` 批量轮询逻辑，当对话非当前活跃、处于空闲状态且总步骤数与本地缓存一致时，直接跳过 RPC 轨迹拉取请求。这解决了冷启动或轮询时因多条闲置对话并发发起 RPC 请求导致 Language Server 接口过载而延迟近一分钟的问题。

- **Quota reset baseline with cutoff time tracking / 引入配额重置到期时间戳隔离与协同结算**:
  Integrated quota reset tracking across both the background polling thread (`pollContextUsage`) and active account stat updates (`processAccountStats`). The tracking now passes the exact quota `resetTime` as a baseline cutoff parameter to `gmTracker.baselineForQuotaReset()`, cleanly separating the old cycle's calls from today's new calls. The legacy day-key check was removed to ensure that pending quota resets from prior days (e.g. after booting up from suspension) are fully settled without UI persistence issues or data confusion.
  打通了后台轮询（`pollContextUsage`）与配额状态更新（`processAccountStats`）处的重置结算机制，支持将准确的额度重置时间 `resetTime` 传递给 `gmTracker.baselineForQuotaReset()` 作为截止时间戳。这保证了旧周期的数据在结算时不会与今天产生的新调用混淆。移除了旧的日期锁，确保前天或昨天等久未开机积累的过期重置能够被正常补算归档，解决 UI 容器在界面残留及数据统计混淆问题。

- **Independent DailyLedger for GM call accounting / 独立的 DailyLedger 实时增量账本**:
  The previous archival system relied on the Language Server's conversation cache, which is volatile — restarting the IDE or the LS dropping old conversations led to zero-data calendar entries. The new `DailyLedger` module records GM calls incrementally after every poll via `GMTracker.getNewCallsSinceLastRecord()`, with position-based tracking and `dedupKey` (cascadeId:arrayIndex) deduplication. Data is bucketed by date + account email and persisted to `globalState`, surviving IDE restarts.
  旧的归档系统依赖 LS 的对话缓存（易失性数据）——重启 IDE 或 LS 丢弃旧对话后日历数据为空。新增 `DailyLedger` 模块，每次轮询后从 GMTracker 提取增量调用记录，采用位置追踪 + `dedupKey`（cascadeId:数组索引）去重机制。数据按日期+账号分桶，持久化到 `globalState`，跨重启不丢失。

- **Quota-reset settlement decoupled from LS lifecycle / 额度重置结算与 LS 生命周期解耦**:
  When a model's quota resets, `DailyLedger.settleForQuotaReset()` freezes the matching pool's accumulated stats into a separate "settled" bucket. This ensures pre-reset usage is preserved even if the LS subsequently drops the conversation data. At midnight, `rollover()` merges all active + settled data into the final daily snapshot for `DailyStore`.
  模型配额重置时，`settleForQuotaReset()` 将对应池子的累积数据冻结到"已结算"区。即便 LS 随后丢弃对话数据，重置前的用量也不会丢失。午夜时 `rollover()` 将活跃 + 已结算数据合并写入日历快照。

- **daily-archival.ts dual-path data sourcing / daily-archival.ts 双路径数据源**:
  `performDailyArchival()` now prioritizes `DailyLedger.rollover()` as the GM data source. Falls back to the legacy `getArchivalSummary()` + `pendingArchives` path when the ledger is empty (e.g., fresh install transition period).
  `performDailyArchival()` 现在优先使用 `DailyLedger.rollover()` 作为 GM 数据源。ledger 为空时（如刚安装的过渡期）降级到旧的 `getArchivalSummary()` + `pendingArchives` 路径。

- **Dynamic Checkpointer limit capture with offset indicator / 实际限额动态捕捉机制与兜底指示**:
  The extension dynamically queries the language server via LSP RPC (`GetAvailableModels`) upon connection or reconnection to retrieve genuine model context limits and overrides internal limits. Active parsing resolves and maps both canonical Placeholder IDs and model IDs simultaneously, robustly handling string-formatted values via `parseInt` extraction. Static fallback limits in the codebase are offset by -1,000 (1K) tokens (e.g., Gemini 3.5 Flash fallback is `127,000` instead of `128,000`), serving as a simple status indicator: if you see clean integers (e.g., `128,000`), dynamic capture is active; if you see offset limits (e.g., `127,000`), it has fallen back to static values.
  插件启动或 LS 中途重连成功时，通过本地 LSP RPC 通道拉取官方可用模型列表，动态获取实际的模型上下文限额并改写内存限制。同时支持占位符 ID 与实际模型 ID 解析，并用 `parseInt` 兼容了 String 类型数据。主动将代码中所有静态兜底限制整体下调了 1K (1,000) tokens（例如 Gemini 3.5 Flash 设为 `127,000` 而非 `128,000`）。若 UI 呈现平整整数说明真实动态捕获生效；若呈现少 1K 限制说明处于兜底状态，便于前台验证。

- **Removed redundant limits & warning threshold settings and upgraded to percentage-based adaptive warnings / 废除了冗余模型限制与警告阈值设置，升级为百分比自适应预警体系**:
  Deprecated and removed the static `contextLimits` settings, the Settings WebView's `Model Context Limits` card, the `compressionWarningThreshold` configuration, and all associated IPC synchronization handlers. Status bar and hover warnings are now directly determined by the model context usage percentage (50% yellow warning, 80% red critical warning). This guarantees optimal warning behaviors automatically scaled for all current and future model architectures.
  精简删除了已无必要的 `contextLimits` 配置项、`compressionWarningThreshold` 配置项、Webview 面板里的整张“压缩警告设置”卡片及全部对应的同步逻辑。状态栏及悬浮窗的警示变色一律直接改为基于当前模型真实占比的百分比自适应预警（50% 黄色警告，80% 红色强预警），无需任何手动微调即可在所有规格模型下自适应。

- **Rebuilt the Models Tab's Model Info grid with dynamic capture & exact parameters / 重构“模型”选项卡的“模型信息”为动态获取与精确参数展现**:
  Removed all hardcoded parameters from the codebase, initializing `activeModelSpecs` as an empty object `{}`. All specifications are dynamically captured via LSP RPC (`GetAvailableModels`) and injected at runtime. Display range is strictly mapped to active UI models (`configs`), filtering out backend command models. Precise numerical displays format lossless exact integers with thousands separators (e.g., `1,048,576 max tokens`) instead of fuzzy estimations (e.g. `1.0M`).
  移除了代码库中硬编码参数常量（如 `DEFAULT_MODEL_SPECS`），初始参数设为 `{}`，规格完全依靠 LS 在运行时通过 RPC 拉取并动态注入。展示范围严格与前台可见的 UI 模型选项列表映射，精确过滤了后台命令行模型。数字规格全部升级为带千位分隔符的精准整数数字（如 `1,048,576 max tokens`），废除了原先模糊的单位估算。

- **Removed redundant checkpointer limit from Model Quota cards / 剥离模型配额卡片中多余的限制展示**:
  Removed the redundant checkpointer limit display from the individual quota cards to keep the UI clean, lightweight, and focused on a single source of truth.
  剥离了“模型配额”卡片底部多余的模型限额文字节点渲染，避免信息重复展示，保持卡片界面的极简。

### 🐛 Fixed / 修复

- **Active conversation poll skip delay in Recent Activity / 活跃会话空闲跳过导致“最近操作”刷新延迟**:
  Exempted the current active conversation (`!isCurrentActive`) from the `fetchAll` idle skip condition. While the batch skip routine successfully blocks concurrent RPC congestion for dozens of background idle threads during startup, it was overly aggressive and caught the active thread as well. The active conversation now correctly fetches Generator Metadata on every poll, ensuring that async-delayed GM calls from the backend render in the timeline instantly instead of lagging until the next manual step.
  在 `fetchAll` 的批量跳过判定中增加了当前活跃会话豁免（`!isCurrentActive`）。这解决了先前空闲跳过逻辑设计过紧，将当前活跃会话也一并拦截，导致在 AI 结束后因服务端接口异步写入时差，前台“最近操作”发生卡顿或必须等下一次操作才刷新的问题。活跃会话现在在每次轮询时都会正常获取最新的 GM 轨迹数据。

- **Language selection persistence / 语言切换跨会话持久化 (thanks @Yeoman-Hamilton, #59)**:
  Originally planned to resolve the display language resetting to Bilingual across IDE sessions. However, developer @Yeoman-Hamilton addressed this in `v1.16.10` with a cohesive `setLanguage` double-write signature and a comprehensive suite of 9 real-file IO persistence tests. Recognizing their implementation is structurally cleaner and better tested, we have adopted their version into this branch and deprecated our draft adaptation.
  本计划在此版本中修复重启 IDE 后语言偏好丢失的缺陷。合并 v1.16.10 时，注意到 @Yeoman-Hamilton 已在先前的 PR #59 中有效修复了此问题。其通过重构 `setLanguage` 实现了内聚度更高的全局与局部状态双写机制，并配备了 9 个基于真实文件 IO 的持久化单元测试。鉴于其方案在系统内聚性与测试完整性上更为完善，我们废弃了本地的过渡实现，全面合入了这一官方优化版本。

- **Placeholder-data dedup collision causing undercounting / 占位数据去重碰撞导致调用次数不足**:
  For RUNNING conversations, the lightweight GM metadata API returns calls with zero tokens and empty stepIndices. The original content-based callId generated identical keys for all calls in the same conversation, causing the ledger to reject valid new calls as duplicates. Fix: tracker now provides an externally-guaranteed unique `dedupKey` (cascadeId:arrayIndex) for each call.
  RUNNING 状态的对话中，轻量级 GM 元数据 API 返回的 calls 全是占位数据（token 为 0、stepIndices 为空），基于内容生成的 callId 碰撞，导致 ledger 误拒有效的新调用。修复：tracker 为每个 call 提供外部保证唯一的 `dedupKey`（cascadeId:数组索引）。

- **Conversation revert breaking ledger accumulation / 对话回退后 ledger 停止累计**:
  When a user reverts to an earlier step, the calls array shrinks but `_ledgerPositions` retained the old (higher) value, preventing any subsequent calls from being captured. Additionally, new calls at reused array indices had colliding dedupKeys with previously recorded calls. Fix: (1) clamp position down when calls array shrinks, (2) clear stale dedup IDs for the reverted conversation via `clearRecordedIdsForConversation()`.
  用户回退对话步骤时，calls 数组缩短但 `_ledgerPositions` 保持旧的高值，后续新增的 call 全部无法捕获。此外，新 call 在复用的数组索引位置上与旧 call 的 dedupKey 碰撞。修复：(1) 检测到 calls 缩短时将 position 降至当前长度；(2) 通过 `clearRecordedIdsForConversation()` 清除该对话的旧 dedup 索引。

- **Restore missing Checkpoint cards and resolve virtual step duplication / 恢复影子 Checkpoint 卡片并解决虚拟步骤冲突**:
  Newer IDE versions deprecated the USER message injection inside `messagePrompts`, rendering the previous regex parser blank. When shadow steps lacked native `stepIdx` values, the key fell back to a shared key (`-1`), causing extractions to override each other. Fix: implemented `extractCheckpointsFromTrajectorySteps(steps)` to parse checkpoints directly from `trajectory.steps` returned by the LSP RPC. Resolved key duplication by allocating high-range virtual step indices (`100000 + i * 100 + checkpointNumber`), and filtered out the raw virtual step IDs (`>= 100000`) in WebView chips.
  新版 IDE 消息列表废弃了 USER 消息的 Checkpoint 注入导致提取失效。此外，影子步骤的 `stepIdx` 缺失时 Map 去重 Key 会退化为 `-1` 发生冲突覆盖。修复：实现 `extractCheckpointsFromTrajectorySteps(steps)` 直接从 `trajectory.steps` 提取 checkpoints；采用虚拟高数值区间 `100000 + i * 100 + checkpointNumber` 区分无 ID 步骤解决冲突，并在面板渲染时屏蔽这些虚拟步骤，优化 UI。

- **Fix Checkpointer synchronization lock, type parsing, and UI display / 修复 Checkpointer 动态限制同步锁逻辑、字符串类型解析与面板展示失效**:
  The initial implementation set `hasSyncedCheckpointer = true` before the asynchronous LSP RPC request completed. If the RPC failed or timed out during the early discovery phase, subsequent polling cycles lacked a retry mechanism, silencing the feature. Physical model IDs from the official RPC response (e.g., `gemini-3-flash-agent`) were mismatching canonical Placeholder IDs, and the `max_token_limit` value was returned as a String, which was silently filtered out by strict `typeof` constraints. Fix: introduced `isSyncingCheckpointer` status lock to prevent concurrent reentrance, updated the handler to only mark `hasSyncedCheckpointer = true` upon a successful RPC response (enabling retries on failure), enhanced parsing to resolve physical IDs, introduced `parseInt` to support string-formatted metrics under strict type constraints, and exposed the resolved Checkpointer limit directly in the Monitor Panel's model cards.
  同步锁在异步 RPC 完成前被置为 true，若初期 RPC 失败则轮询没有重试机制；此外解析物理 ID 未能与内部 canonical ID 对齐，且 `max_token_limit` 为 String 类型在严格的类型约束下被忽略。修复：引入 `isSyncingCheckpointer` 状态锁防止并发重入，当且仅当 RPC 交互成功时标记同步完成（支持失败在后续轮询中重试），增强解析对齐实际模型 ID，引入 `parseInt` 兼容了 String，并在卡片中直接展示有效限制数值。

- **Blank model quota on status bar and hover tooltip when idle / 空闲或无会话时状态栏模型配额及浮窗显示空白**:
  Status bar rendering (`showNoConversation()` and `showIdle()`) filtered out model quota indicators (`quotaSuffix`) and reset countdowns (`resetSuffix`) when there was no active trajectory. In addition, the no-conversation tooltip skipped the `buildQuotaLines()` call table. Fix: updated both methods to accept an optional `modelId` (passing `lastKnownModel`), enabling proper quota rendering under idle/no-conversation states, and restored the full quota table in the no-conversation tooltip.
  空闲或无会话状态下，状态栏过滤掉了模型配额比例和重置倒计时。此外，无会话悬浮提示也漏掉了配额表。修复：上述两个方法均支持接收可选的 `modelId` 参数，从而在空闲/无会话状态下正常显示额度百分比及倒计时，并在悬浮窗中补全了完整的配额详细表格。

- **Model quota reset baseline matching mismatch / 模型额度重置基线化匹配失效**:
  On quota reset, display labels (e.g. `["Gemini 3.1 Pro (High)"]`) were passed to `gmTracker.baselineForQuotaReset()`. If the reverse lookup `resolveModelId` failed, it fell back to matching the display label with the raw model ID (e.g., `"MODEL_PLACEHOLDER_M16"`), resulting in 0 matched calls. Fix: introduced `modelIds` in `AccountSnapshot` and `ResetPool`, and updated all `isPoolArchived()`, `baselineForQuotaReset()`, and `archiveExpiredSessions()` handlers to match using stable, canonical Model IDs, while retaining display label fuzzy matching as a fallback for 100% matching coverage.
  模型额度重置时，如果反向查表失败，代码会回退到使用显示标签与调用记录里的原生 Model ID 直配导致匹配数为 0，数据直接丢失。修复：在 `AccountSnapshot` 和 `ResetPool` 中新增 `modelIds` 字段，并在重置和归档判定逻辑中一律优先改用最精确的原生 Model ID 进行比对匹配，保留 Label 的模糊包含匹配作为保底。

- **GM data loss during daily calendar archival / 每日归档漏写重置数据导致的数据丢失问题**:
  Midnight archival wrote only `gmTracker.getArchivalSummary()` (active cache) to the `DailyStore` calendar snapshot. However, intra-day baselined GM calls in `_pendingArchives` were completely ignored and cleared on `gmTracker.reset()`, causing all calls consumed prior to a quota reset to vanish from the calendar. If the IDE was reloaded or restarted, `_cache.calls` was cleared during serialization, producing zero-data calendar summaries. Fix: updated `performDailyArchival` to explicitly fetch and merge all entries from `gmTracker.getPendingArchives()` (including call counts, tokens, credits, and cost breakdown proportions) into the daily summary before saving to `DailyStore`, ensuring complete daily telemetry even after IDE restarts.
  凌晨归档仅将活跃缓存写入 `DailyStore`。但白天因额度重置转移到待归档区（`_pendingArchives`）的历史数据被遗漏并在 `reset()` 时清空导致丢失。并且，如果 IDE 中途重载或重启，缓存中的明细在序列化时被清空，导致归档为 0。修复：归档前强制提取并归并 `gmTracker.getPendingArchives()` 中保存的重置汇总数据，确保即便 IDE 经历重启，日历数据也完整精确。

- **Stale quota-reset jump misjudgment in QuotaTracker / 修复 QuotaTracker 额度重置判定漏洞与首帧防误触**:
  Removed the `Math.abs` absolute value check in `QuotaTracker.isCycleEnded` when evaluating resetTime drifts. Originally, any large drift (including timezone offsets or backward adjustments when switching conversations and initializing the language server) was mistakenly treated as a quota reset. Restricting the detection to positive forward jumps (`curMs - cycleMs > 30min`) prevents the "Today's Ledger" active counts from being prematurely settled into the "Settled" list, while still fully capturing genuine server-side resets even across IDE offline periods.
  移除了 `QuotaTracker.isCycleEnded` 在检测重置时间突变时对 `Math.abs` 绝对值的错误使用。原逻辑会将切换对话或 LS 首帧初始化时由于时区偏差、网络校正引起的“时间戳往前修正”误判定为额度重置。现在限制为仅捕获正向的大跨度跳跃（`curMs - cycleMs > 30分钟`），彻底解决了多轮对话或切对话时“今日累计”数据被提前冻结并误归档至“已结算”卡片的缺陷，同时完整保留了对真实服务端重置的精确捕获能力。

- **Startup archival fallback with maximum call telemetry / 启动归档时 active cache 为空的取大值兜底**:
  Implemented a robust fallback during startup archival in `performDailyArchival`. If the active cache was cleared due to an IDE reload, it compares the call counts between `liveSummary` and `lastGMSummary` and selects the maximum value, preventing stats from zeroing out after IDE restarts.
  在 `performDailyArchival` 中引入了启动归档的取大值兜底机制。若 IDE 重载或重启导致活跃缓存归零，系统会对比 `liveSummary` 和 `lastGMSummary` 的调用次数并取其较大值进行补算，避免重启造成历史日历数据的丢失。

### 🎨 UI / 界面

- **"Today's Ledger" and "Settled" panels in GM Data tab / GM 数据标签页新增"今日累计"和"已结算"面板**:
  Two new UI containers in the GM Data tab display real-time ledger data: a teal/cyan "Today's Ledger" panel showing active call accumulation per model, and an indigo/purple "Settled" panel showing data frozen by quota resets. Both panels clear at midnight after rollover.
  GM 数据标签页新增两个 UI 容器：teal/cyan 主题的"今日累计"面板显示当前活跃的模型调用累积，indigo/purple 主题的"已结算"面板显示配额重置后冻结的数据。午夜归档后两个面板均清零。

### 📊 Stats / 统计

- **Files changed**: 19 (`package.json`, `src/models.ts`, `src/extension.ts`, `src/statusbar.ts`, `src/webview-panel.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/webview-profile-tab.ts`, `src/webview-icons.ts`, `src/activity-panel.ts`, `src/quota-tracker.ts`, `src/daily-archival.ts`, `src/gm/parser.ts`, `src/gm/tracker.ts`, `src/daily-ledger.ts` *(new)*, `src/legacy-migration.ts` *(new)*, `src/daily-store.ts`, `src/gm/types.ts`, `tests/multi-account-archival.test.ts` *(new)*)
- **TypeScript compile**: Zero errors
- **Tests**: 8 files / 80 tests passing (`npm test` / `npx vitest run`)
---

## [1.16.10] - 2026-05-30

### 🐛 Fixed / 修复

- **Language selection now persists across sessions / 语言选择跨会话持久化** (thanks @Yeoman-Hamilton, #59): The webview language toggle (中文 / English / Bilingual) only wrote VS Code `globalState`, but the extension reads its custom `DurableState` JSON file as the source of truth on startup — so a webview language change was silently reset to "Bilingual" on every restart (the command-palette path was unaffected). `setLanguage()` now also writes the durable state bucket when invoked from the webview, so the choice survives restarts.
  webview 语言切换（中文 / English / 双语）此前仅写入 VS Code `globalState`，而扩展启动时以自定义的 `DurableState` JSON 文件为准，导致 webview 的语言更改在每次重启后被静默重置为"双语"（命令面板路径不受影响）。现在 `setLanguage()` 在 webview 调用时同步写入持久化状态桶，选择得以在重启后保留。

### ✨ Improved / 改进

- **Hardened webview language input validation / 强化 webview 语言输入校验**: Added an `isLanguage()` type guard; the webview `switchLanguage` handler now rejects invalid values instead of an unchecked `as Language` cast.
  新增 `isLanguage()` 类型守卫；webview `switchLanguage` 处理器现在拒绝非法值，移除了不安全的 `as Language` 强转。
- **Fixed latent DurableState cross-instance aliasing / 修复 DurableState 潜在跨实例别名**: `DurableState._load()` now returns fresh nested objects instead of shallow-spreading the shared `DEFAULT_STATE` singleton, preventing state bleed between instances (no impact in single-instance production, but required for reliable persistence tests).
  `DurableState._load()` 现在返回全新的嵌套对象，不再浅拷贝共享的 `DEFAULT_STATE` 单例，防止多实例间状态串话（生产单实例无影响，但为可靠的持久化测试所必需）。
- **Added persistence regression tests / 新增持久化回归测试**: New `tests/i18n-persistence.test.ts` (9 cases: round-trip, fallback double-write, webview path, corner cases, multi-instance isolation) using zero-mock real-file IO. Also fixed `.gitignore` erroneously ignoring the entire `tests/` directory, so test sources are now version-controlled.
  新增 `tests/i18n-persistence.test.ts`（9 个用例：持久化往返、fallback 双写、webview 路径、corner case、多实例隔离），采用零 mock 真实文件 IO。同时修复 `.gitignore` 误忽略整个 `tests/` 目录的问题，测试源码现已纳入版本控制。

## [1.16.9] - 2026-05-20

### ✨ Improved / 改进

- **Gemini 3.5 Flash model adaptation / Gemini 3.5 Flash 模型适配**: Added M20 (Gemini 3.5 Flash Medium) to `DEFAULT_CONTEXT_LIMITS` (128K), `KNOWN_QUOTA_POOLS` (`gemini-flash`), and `package.json` defaults. Updated M132 comments to reflect its new identity as "Gemini 3.5 Flash (High)".
  新增 M20（Gemini 3.5 Flash Medium）的上下文限制（128K）、额度池（`gemini-flash`）和 `package.json` 默认值。更新 M132 注释为 "Gemini 3.5 Flash (High)"。

- **Gemini 3.5 Flash pricing / Gemini 3.5 Flash 定价**: Added `gemini-3.5-flash` and `gemini-3-flash-a` pricing entries ($1.50/$9.00 per 1M input/output, AI Studio standard tier). `PRICING_LAST_UPDATED` updated to 2026-05-20.
  新增 `gemini-3.5-flash` 和 `gemini-3-flash-a` 定价条目（$1.50/$9.00，AI Studio 标准价）。定价更新日期更新为 2026-05-20。

- **About tab platform scope notice / 关于页平台适用说明**: Added Antigravity product line chips (IDE / Desktop / SDK / CLI) to the About tab hero section. IDE is highlighted as the active target; Desktop is marked as a separate companion project; SDK and CLI are not supported. All chips include ARIA accessibility attributes and flex-wrap for narrow viewports.
  About 标签页 Hero 区域新增 Antigravity 产品线标识（IDE / 桌面版 / SDK / CLI）。IDE 高亮标识为本插件的服务平台；桌面版标记为独立关联项目；SDK 和 CLI 不在支持范围。所有 chip 包含 ARIA 无障碍属性，窄屏下自动换行。

- **Error dedup normalization enhancement / 错误去重规则增强**: Expanded `normalizeErrorMessage()` with ~15 new rules to merge semantically identical errors that only differ in file paths, TCP endpoints, model names, token limits, or URL subdomains. Real-world 61-kind error catalog reduced to ~29 kinds.
  扩展 `normalizeErrorMessage()` 新增约 15 条规则，合并仅路径、TCP 端点、模型名、token 限制值或 URL 子域不同的语义相同错误。实测 61 种错误压缩至约 29 种。

### 🐛 Fixed / 修复

- **M133 display name fallback / M133 显示名兜底**: M133 (checkpoint ghost, `gemini-3-flash-b`) was not in `clientModelConfigs`, so its display name relied on M132's API label. After M132 was renamed to "Gemini 3.5 Flash (High)", M133 fell back to raw placeholder ID. Fix: M133 retains "Gemini 3 Flash" in `STATIC_MODEL_NAME_FALLBACKS` (its correct legacy identity), while M132 is "Gemini 3.5 Flash" and new M20 is "Gemini 3.5 Flash (Medium)" — all three have unique names to prevent reverse-lookup ambiguity.
  M133 不在 clientModelConfigs 中，显示名依赖 M132 的 API label。M132 改名后 M133 回退到原始 ID。修复：M133 保留 "Gemini 3 Flash"（其正确的历史名称），M132 为 "Gemini 3.5 Flash"，新增 M20 为 "Gemini 3.5 Flash (Medium)"——三者名称唯一，避免反向查找歧义。

- **Model DNA key resolution priority / 模型 DNA key 解析优先级**: `getModelDNAKey()` now resolves `responseModel` alias first (e.g. `gemini-3-flash-b` → `MODEL_PLACEHOLDER_M133`) before falling back to display name resolution. This prevents stale persisted entries (keyed by old display name "Gemini 3 Flash") from creating ghost "cached" cards in the Models tab that could not be merged with the current M133 entry.
  `getModelDNAKey()` 现在优先通过 responseModel 别名解析 key，防止旧持久化数据（以旧显示名 "Gemini 3 Flash" 为 key）在模型页产生无法合并的幽灵缓存卡片。

- **Legacy model name reverse lookup / 退役模型名反向查找**: `resolveModelId()` now includes reverse lookup for `LEGACY_MODEL_NAMES` values, allowing old display names persisted in model DNA and daily store to resolve back to their canonical model IDs.
  `resolveModelId()` 新增 `LEGACY_MODEL_NAMES` 值的反向查找，使持久化数据中的旧显示名能正确解析回模型 ID。

### 🛡️ Hardened / 加固

- **ReDoS protection in error normalization / 错误归一化 ReDoS 防护**: Added input length guard (2000 char cap) to `normalizeErrorMessage()` to prevent catastrophic regex backtracking on pathological input. 100K-char stress test: 16.6s → 9ms.
  `normalizeErrorMessage()` 新增输入长度守卫（2000 字符上限），防止病态输入导致正则灾难性回溯。100K 字符压力测试：16.6s → 9ms。

### 📊 Stats / 统计

- **Files changed**: 6 (`src/models.ts`, `src/pricing-store.ts`, `src/model-dna-store.ts`, `src/webview-about-tab.ts`, `src/gm/summary.ts`, `package.json`)
- **TypeScript compile**: Zero errors
- **Contributors**: Thanks to [@NightMin2002](https://github.com/NightMin2002) for the initial PR with Gemini 3.5 Flash adaptation, pricing updates, and error dedup enhancements.

---



## [1.16.8] - 2026-05-19

### ✨ Improved / 改进

- **Context limit corrections from API diagnostic data / 基于 API 诊断数据修正上下文限制**: Updated `DEFAULT_CONTEXT_LIMITS` in `models.ts` and `contextLimits` defaults in `package.json` based on real Checkpointer `max_token_limit` / `token_threshold` values extracted from `GetAvailableModels` RPC. Gemini 3.1 Pro: 120K -> 128K. Gemini 3 Flash (M133/M132/M84/M47): 160K -> 128K (matches observed compression trigger at ~128K). GPT-OSS 120B: 128K -> 80K (cp_limit=80000). Claude limits unchanged at 160K.
  根据从 `GetAvailableModels` RPC 提取的真实 Checkpointer 参数（`max_token_limit` / `token_threshold`），修正 `models.ts` 和 `package.json` 中的上下文限制默认值。Gemini 3.1 Pro: 120K -> 128K。Gemini 3 Flash (M133/M132/M84/M47): 160K -> 128K（实测约 128K 触发压缩）。GPT-OSS 120B: 128K -> 80K（cp_limit=80000）。Claude 保持 160K。

- **Gemini 3 Flash M132/M133 model transition / Gemini 3 Flash M132/M133 模型换代适配**: Gemini 3 Flash physical model IDs now include M133 (`gemini-3-flash-b`) and M132 (`gemini-3-flash-agent`). Added both to `DEFAULT_CONTEXT_LIMITS` (128K), `KNOWN_QUOTA_POOLS` (`gemini-flash`), and `package.json` defaults. Added static display fallbacks for current and legacy model IDs so startup/archive views do not expose raw internal IDs.
  Gemini 3 Flash 物理模型 ID 现在包含 M133（`gemini-3-flash-b`）和 M132（`gemini-3-flash-agent`）。两者已加入上下文限制（128K）、额度池映射（`gemini-flash`）和 `package.json` 默认值。当前与历史模型 ID 均提供静态显示名兜底，避免启动或归档视图裸显内部 ID。

- **Settings model limits "Restore Defaults" button / 设置页模型限制"恢复默认值"按钮**: Added a "Restore Defaults" button next to "Save All" in the Settings model limits section. Clicking it resets all model limit inputs to their `getContextLimit()` defaults and clears the explicit `contextLimits` override, so future built-in default changes are not masked by stale saved values. "Save All" now persists only values that differ from defaults. Input elements now carry `data-default` attributes for client-side default tracking.
  设置页模型限制区域新增"恢复默认值"按钮。点击后将所有输入框重置为 `getContextLimit()` 默认值，并清空显式 `contextLimits` 覆盖，避免后续内置默认值调整被旧保存值遮蔽。"全部保存"现在只持久化不同于默认值的项目。输入元素增加了 `data-default` 属性用于客户端默认值追踪。

### 🔧 Hardening / 加固

- **Quota pool grouping / 额度池分组**: Account snapshots and low-quota notifications now use the same stable `getQuotaPoolKey()` grouping as `QuotaTracker`, preventing unrelated known pools with identical `resetTime` strings from being merged.
  账号快照和低额度通知现在与 `QuotaTracker` 一样使用稳定的 `getQuotaPoolKey()` 分组，避免不同已知额度池仅因 `resetTime` 相同而被误合并。

- **Context limits migration v2 / 上下文限制迁移 v2**: Startup migration clears stale explicit defaults saved by older versions (`120K` Gemini Pro, `160K` Flash, `128K` GPT-OSS) so corrected v1.16.8 defaults can take effect while preserving unrelated custom limits.
  启动迁移会清除旧版本保存下来的过期显式默认值（Gemini Pro `120K`、Flash `160K`、GPT-OSS `128K`），让 v1.16.8 修正后的默认值生效，同时保留无关自定义上限。

### 📚 Documentation / 文档

- Updated `README.md`, `readme_CN.md`, `docs/technical_implementation.md`, and `docs/project_structure.md` to describe the v1.16.8 platform thresholds, restore-defaults behavior, and current test coverage.
  同步更新 `README.md`、`readme_CN.md`、`docs/technical_implementation.md` 和 `docs/project_structure.md`，说明 v1.16.8 平台阈值、恢复默认值行为与当前测试覆盖。

### 📊 Stats / 统计

- **Files changed**: 13 (`src/models.ts`, `src/extension.ts`, `src/webview-script.ts`, `src/webview-settings-tab.ts`, `src/webview-about-tab.ts`, `tests/extension-selection.test.ts`, `tests/webview-script.test.ts`, `package.json`, `README.md`, `readme_CN.md`, `docs/technical_implementation.md`, `docs/project_structure.md`, `CHANGELOG.md`)
- **TypeScript compile**: Zero errors
- **Tests**: 5 files / 63 tests passing (`npm test`)

---

## [1.16.7] - 2026-05-14

### ✨ Added / 新增

- **AI Credits status bar integration / 状态栏 AI 积分集成**: Status bar now shows real-time AI Credits balance (e.g. `⚡14,701`) as a new segment. Credits are fetched via `LanguageServerService/GetUserStatus` and displayed in full numeric format (no abbreviation). The segment is automatically hidden when credits are zero. Controlled by new `statusBar.showAiCredits` toggle in Settings (default: enabled).
  状态栏新增 AI 积分余额段（如 `⚡14,701`），通过 `GetUserStatus` 实时获取，使用完整数字格式。积分为零时自动隐藏。可在设置页通过 `statusBar.showAiCredits` 开关控制（默认开启）。

- **Status bar `||` separator format / 状态栏 `||` 分隔符格式**: All status bar segments are now wrapped with `||` on both sides, e.g. `|| ⚠ 121.2k/160k || 🟡40% || ⏳4h6m || ⚡14,701 ||`. The icon is inside the first `||` pair for visual consistency.
  状态栏段间分隔符改为 `||` 包裹格式，图标在第一个 `||` 内部。

- **Profile tab billing day setting / 个人页积分到期日设置**: Moved the monthly billing day configuration from Settings to the Profile tab as an inline input with spinner buttons, save button, and descriptive explanation text. Users can set their subscription renewal date (1-31) directly in the Profile page. Setting to 0 disables the countdown. The "Expiry date not set" badge links to the input below via smooth scroll.
  积分到期日设置从设置页迁移到个人页，提供内联输入框、加减按钮、保存按钮和说明文案。设为 0 关闭倒计时。"到期日未设置"徽章可平滑滚动到下方输入框。

- **Credits expiry countdown / 积分到期倒计时**: Profile tab shows a dynamic badge next to credits: "Expires today / 今日到期", "Xd until expiry / X天后到期", or "Expiry date not set / 到期日未设置". Status bar tooltip also displays the countdown. External "Activity Dashboard / 活动记录看板" link opens `antigravity.google/g1-activity`.
  个人页积分旁显示动态到期倒计时徽章（今日到期 / X天后到期 / 到期日未设置）。状态栏 tooltip 同步显示。外链"活动记录看板"可直达官方活动面板。

- **Zero-credits UI state / 无积分 UI 状态**: When credits are zero, status bar and tooltip hide the credits segment (no wasted space). Profile tab still shows "AI Credits: 0" with the expiry badge if billing day is configured, so users can track their cycle even without active credits.
  积分为零时状态栏和 tooltip 隐藏积分段。个人页仍显示 "AI 积分: 0" 和到期徽章（如已设日期），方便用户跟踪周期。

### ✨ Improved / 改进

- **Num-spinner body delegation / 数字 spinner 事件委托**: Migrated all `.num-spinner-btn` click handlers from direct `addEventListener` binding to `document.body` click delegation. This ensures spinner buttons work reliably across all tabs (including Profile) regardless of DOM rebuilds during polling refreshes.
  所有数字 spinner 按钮从直接绑定改为 body 级事件委托，确保轮询刷新重建 DOM 后仍然可用。

- **Profile billing day save via delegation / 个人页保存按钮事件委托**: The billing day save button uses body-level click delegation (same pattern as other panel buttons), ensuring it survives innerHTML replacements from polling updates.
  个人页到期日保存按钮使用 body 级事件委托，轮询刷新不影响功能。

- **Per-account billing day / 按账号独立到期日**: Each account now has its own billing day setting, stored as an `email → day` map. The account panel shows expiry countdown per-account (only if that account's billing day is configured).
  每个账号独立设置到期日（邮箱→日期映射），不再共用全局值。账号面板按账号显示到期倒计时（仅在该账号已设置时显示）。

- **Durable billing day storage / 到期日持久化存储**: Billing days are now stored in `durableFileGlobalState` (JSON file) instead of VS Code settings. Data survives extension uninstall/reinstall, consistent with how account snapshots are persisted.
  到期日存储从 VS Code settings 迁移到 durable state JSON 文件，卸载重装不丢失，与账号快照的持久化方式一致。

- **Instant billing day refresh on account switch / 切换账号立即刷新到期日**: When the active account changes, the status bar billing day countdown updates immediately without waiting for the next polling cycle.
  切换账号后立即刷新状态栏到期日倒计时，不再需要等待轮询或新对话。

- **Raw display for Context Intelligence / 上下文情报原生排版显示**: Removed the rudimentary Markdown rendering for all Context Intelligence items (MCP servers, checkpoints, system preambles, etc.) in favor of high-fidelity raw text blocks. Added a distinct dashed divider and "ORIGINAL USER PROMPT" label specifically to the "User Rules" section.
  取消了“上下文情报”中所有卡片（包括 MCP Server、Checkpoint、系统前导等）的简陋 Markdown 渲染逻辑，统一改为原样文本排版（保留原始换行和缩紧），以最贴近底层真实输入的形式展示。同时为“用户规则”增加了带有明显虚线与 `ORIGINAL USER PROMPT / 原始用户提示词` 的视觉前缀，避免与其他数据混淆。

### 🔧 Hardening (post-PR multi-model review) / 合并加固（多模型审查后）

- **DST-safe billing-day countdown / DST 安全的到期倒计时**: Extracted a shared helper `src/billing-day.ts` that computes the calendar-day delta using `Date.UTC(y,m,d)` instead of `Math.ceil(ms/86400000)`. Replaces three duplicated implementations in `statusbar.ts`, `webview-profile-tab.ts`, and `activity-panel.ts`. The previous logic added 1 extra day when the interval crossed a daylight-saving boundary (e.g. `TZ=Australia/Melbourne, 2026-03-31 → billingDay=30` returned 31 instead of 30).
  抽取共享 helper `src/billing-day.ts`，使用 `Date.UTC` 做纯日历日差，替换 3 处重复实现，修复跨夏令时多算 1 天的 bug。
- **Instant status bar refresh on save / 保存后状态栏即时刷新**: `setAccountBillingDay()` now calls `applyDisplayPrefs() + statusBar.update(currentUsage)` when the saved email is the current account, so users no longer have to wait for the next polling cycle.
  保存当前账号到期日后状态栏立即刷新，无需等下次轮询。
- **Input validation hardening / 输入验证加固**: `setAccountBillingDay()` now rejects non-integer days, untrimmed emails, and unknown accounts; `restoreBillingDays()` validates every entry from durable state and drops malformed records to prevent webview HTML injection via corrupted JSON.
  后端拒绝小数 / 未知账号；持久化恢复时逐项校验，防止数据损坏污染 webview。
- **A11y `prefers-reduced-motion` / 动画无障碍**: The `refreshPulse` animation on `gai-refresh-today` now respects `prefers-reduced-motion: reduce`, matching the other animations in this codebase (`starTwinkle`, `heartbeat`, `pauseBlink`).
  到期徽章脉冲动画尊重 `prefers-reduced-motion`，与其他动画行为一致。
- **Light theme overrides / 浅色主题适配**: Added `body.vscode-light` overrides for `.billing-day-inline` and `.gai-refresh-badge*` so the new UI remains visible on light themes (the original `rgba(255,255,255,0.02)` background blended into white).
  浅色主题下到期徽章与输入容器有专门覆盖样式，不再融入白色背景。
- **a-tag scroll-jacking fix / 滚动劫持修复**: `data-scroll-to` delegation now calls `e.preventDefault()` to stop the browser from running the `<a>` default action before smooth-scroll.
  阻止浏览器对 `<a data-scroll-to>` 执行默认跳转，避免页面闪烁。
- **Save feedback for invalid email / 异常邮箱保存反馈**: Profile billing-day save now shows a `!` feedback when the input lacks a `data-email`, instead of silently bailing out.
  空邮箱场景给出明确 UI 反馈，不再静默失败。
- **Durable persistence visibility / 持久化失败可见性**: `durableFileGlobalState.update()` now logs caught write errors instead of silently swallowing them; the in-memory mirror behavior is preserved.
  持久化写失败时输出 log，便于诊断；mirror 行为不变。

### 📊 Stats / 统计

- **Files changed**: 11 (`src/billing-day.ts` *(new)*, `src/statusbar.ts`, `src/extension.ts`, `src/activity-panel.ts`, `src/webview-panel.ts`, `src/webview-profile-tab.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/webview-styles.ts`, `src/durable-state.ts`, `package.json`)
- **TypeScript compile**: Zero errors
- **Tests**: 6 files / 57 tests passing (1 new `tests/billing-day.test.ts` covering 31-on-short-month, leap year, year boundary, today-is-billing-day, and DST transitions)
- **Review pipeline**: codex (backend) + gemini (frontend) + claude (orchestration) + codex adversarial-review (fix)

---

## [1.16.6] - 2026-05-12

### ✨ Improved / 改进

- **Gemini M16/M84 model ecosystem adaptation / Gemini M16/M84 模型生态适配**: Adapted to Gemini platform-level model remapping where M16 replaced M37 as Gemini 3.1 Pro (High) and M84 replaced M47 as Gemini 3 Flash. Added static context limits (M16: 120K, M84: 160K) and quota pool mappings to `models.ts`. Added `gemini-pro-default` pricing entry to `pricing-store.ts` to fix cost calculation for M16's responseModel.
  适配 Gemini 平台模型重映射：M16 取代 M37 成为 Gemini 3.1 Pro (High)，M84 取代 M47 成为 Gemini 3 Flash。在 `models.ts` 中添加静态上下文限额（M16: 120K，M84: 160K）和额度池映射。在 `pricing-store.ts` 中添加 `gemini-pro-default` 定价条目，修复 M16 的费用计算。

- **responseModel reverse alias resolution / responseModel 反向别名解析**: Added `responseModelAliases` registry and `registerResponseModelAlias()` in `models.ts`. When GM data reveals that `gemini-pro-default` maps to `MODEL_PLACEHOLDER_M16`, the alias is automatically registered so `normalizeModelDisplayName('gemini-pro-default')` correctly resolves to "Gemini 3.1 Pro (High)" instead of displaying the raw engine name. `resolveModelId()` now checks this alias map as an additional lookup layer. `gm/parser.ts` calls `registerResponseModelAlias()` during GM entry parsing to auto-learn mappings.
  在 `models.ts` 中新增 `responseModelAliases` 注册表和 `registerResponseModelAlias()` 函数。当 GM 数据揭示 `gemini-pro-default` 映射到 `MODEL_PLACEHOLDER_M16` 时，别名会自动注册，使 `normalizeModelDisplayName('gemini-pro-default')` 能正确解析为 "Gemini 3.1 Pro (High)"，而不是显示裸引擎名。`resolveModelId()` 现在会将此别名表作为额外查找层。`gm/parser.ts` 在解析 GM 条目时自动调用 `registerResponseModelAlias()` 学习映射关系。

- **Diagnostic short ID suffix on model display names / 模型显示名追加诊断短标识**: `normalizeModelDisplayName()` now appends the model's internal short ID as a suffix, e.g. "Gemini 3.1 Pro (High) (M16)", "Claude Opus 4.6 (Thinking) (M26)". This makes platform-level model ID changes (such as M37->M16 remapping) immediately visible in the Cost tab, GM Data, Model cards, and Monitor dashboard, serving as an early-warning canary for model ecosystem shifts. `resolveModelId()` automatically strips the suffix for backward compatibility with persisted data. **Disabled by default** — controlled via the new `showModelInternalId` setting (see below).
  `normalizeModelDisplayName()` 现在会在模型显示名后追加内部短标识后缀，如 "Gemini 3.1 Pro (High) (M16)"、"Claude Opus 4.6 (Thinking) (M26)"。平台级模型 ID 变更（如 M37->M16 重映射）能直接暴露在 UI 中作为早期预警。`resolveModelId()` 会自动剥离后缀以兼容历史数据。**默认关闭**——通过下方新增的 `showModelInternalId` 设置控制。

- **Show Model Internal ID setting / 显示模型内部 ID 设置项**: Added `antigravityContextMonitor.showModelInternalId` setting (default: `false`) with a toggle in the Settings tab under "Advanced Display". When enabled, all model display names append their internal short ID (e.g. `(M16)`, `(M26)`) and the status bar tooltip shows the shadow/checkpoint model identifier. Changes take effect immediately without reload.
  新增 `antigravityContextMonitor.showModelInternalId` 设置项（默认 `false`），在设置标签页「高级显示」区域提供开关。开启后所有模型名追加内部短标识（如 `(M16)`、`(M26)`），状态栏 tooltip 也会显示影子/检查点模型标识。修改即时生效，无需重新加载。

- **Cost aggregation merges same-model rows / 成本汇总合并同模型行**: `calculateCosts()` in `pricing-store.ts` and `buildMonthlyCostSummary()` in `pricing-panel.ts` now merge cost rows by base model name (via new `getModelBaseName()`). Models sharing the same display name but different internal IDs (e.g. M37 and M16 both being "Gemini 3.1 Pro (High)") are combined into a single cost row with summed totals, instead of appearing as separate entries.
  `pricing-store.ts` 的 `calculateCosts()` 和 `pricing-panel.ts` 的 `buildMonthlyCostSummary()` 现在按 base 模型名（通过新增的 `getModelBaseName()`）合并费用行。同一模型不同内部 ID（如 M37 和 M16 都是 "Gemini 3.1 Pro (High)"）会合并为一行统一显示总额，不再分开显示。

- **Legacy model name fallback / 退役模型名兜底**: Added `LEGACY_MODEL_NAMES` static map in `models.ts` for retired model IDs (M37 -> "Gemini 3.1 Pro (High)", M47 -> "Gemini 3 Flash"). Historical calendar and cost data that references these retired IDs now displays proper model names instead of raw placeholder strings.
  在 `models.ts` 中新增 `LEGACY_MODEL_NAMES` 静态映射表，为已退役模型 ID（M37 -> "Gemini 3.1 Pro (High)"，M47 -> "Gemini 3 Flash"）提供兜底显示名。引用这些退役 ID 的历史日历和成本数据现在能正确显示模型名而非裸占位符。

- **Account panel shows credits per account / 账号面板显示积分**: `AccountSnapshot` now stores `credits` (from `availableCredits`). Each account card in the popover displays credit chips (e.g. "GOOGLE ONE AI **18,350**") below the email line, making it easy to compare balances across multi-account setups.
  `AccountSnapshot` 现在存储 `credits`（来自 `availableCredits`）。弹窗中每个账号卡片在邮箱下方显示积分标签（如 "GOOGLE ONE AI **18,350**"），方便多账号场景下对比余额。

- **Account card layout overhaul / 账号卡片布局重排**: Identity section now shows 4 distinct rows: name + status, email, plan badge, and credits. Quota pool rows moved progress bar to far-right for consistent alignment. Removed popover-specific `flex-wrap: wrap` override that forced pools onto a separate line, eliminating the empty space at top-right.
  身份区域拆为四行：名字+状态、邮箱、会员计划、积分。配额池行将进度条移至最右侧对齐。移除 popover 的 `flex-wrap: wrap` 覆盖，池子不再独占一行，消除右上角空白。

### 📊 Stats / 统计

- **Files changed**: 10 (`src/models.ts`, `src/tracker.ts`, `src/extension.ts`, `src/pricing-store.ts`, `src/pricing-panel.ts`, `src/webview-settings-tab.ts`, `src/webview-script.ts`, `src/statusbar.ts`, `src/activity-panel.ts`, `src/webview-styles.ts`, `src/webview-panel.ts`, `package.json`)
- **TypeScript compile**: Zero errors

---


## [1.16.5] - 2026-05-07

### 🐛 Fixed / 修复

- **Workspace switch no longer leaves the monitor blank / 切换工作区后监控不再空掉**: When Antigravity keeps reporting a stale workspace URI after a project switch, the monitor now keeps current-workspace RUNNING conversations first, then falls back to a RUNNING conversation from the shared language server. This covers the real “new workspace is active but filtered out” failure without changing the normal priority order. The selected cross-workspace trajectory is also included in the recent usage scope so the WebView and persisted monitor snapshot stay consistent.
  当 Antigravity 切换项目后仍上报旧 workspace URI 时，监控现在会先保留当前工作区 RUNNING 对话优先级，再降级跟随共享语言服务器里正在 RUNNING 的对话。这样可以覆盖“新工作区已经活跃但被旧 workspace 过滤掉”的真实问题，同时不改变正常优先级。被选中的跨工作区 trajectory 也会进入 recent usage scope，避免 WebView 和持久化快照缺少当前会话。

### 🧪 Tests / 测试

- Added unit coverage for RUNNING trajectory selection: current-workspace RUNNING still wins, cross-workspace RUNNING fallback is explicit, the old no-workspace RUNNING path still works, and cross-workspace active usage is included in the recent usage list.
  新增 RUNNING trajectory 选择逻辑单测：当前工作区 RUNNING 仍然优先、跨工作区 RUNNING 降级路径显式覆盖、旧的无 workspace RUNNING 路径继续有效，并确保跨工作区当前会话会进入 recent usage 列表。

### 📝 Docs / 文档

- Updated README, Chinese README, technical implementation notes, and project structure notes for the v1.16.5 behavior. `CHANGELOG-v2.md` remains as an old-link compatibility pointer; new release notes still belong in `CHANGELOG.md` only. Thanks to @NightMin2002 for the original [PR 52](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/52).
  根据 v1.16.5 的真实行为更新英文 README、中文 README、技术实现说明和项目结构文档。`CHANGELOG-v2.md` 继续保留为旧链接兼容指针；新的发布记录仍只写入 `CHANGELOG.md`。感谢 @NightMin2002 提交原始 [PR 52](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/52)。

### ✅ Validation / 验证

- `npm test`: 56 tests passed across 5 test files.
- `npm run compile`: passed.
- `npm run package`: produced `antigravity-context-monitor-1.16.5.vsix`.
- Antigravity CLI isolated install probe listed `agi-is-going-to-arrive.antigravity-context-monitor@1.16.5`.

---

## [1.16.4] - 2026-05-06

### ✨ Improved / 改进

- **Cost tab visual hierarchy and safer pricing editor / Cost 标签页视觉层次与更安全的价格编辑器**: Refined the Cost tab with clearer sections, blue tab styling, structured notes, and row-based pricing editing. The pricing editor now shows called models plus built-in default pricing models, but only persists rows that are already custom or actually changed by the user.
  优化 Cost 标签页的分区、蓝色标签配色、结构化提示和行式价格编辑器。价格编辑器会展示已调用模型和内置默认价格模型，但只持久化已有自定义项或用户实际改动的行。

- **Models tab row layout / Models 标签页行式布局**: Reworked model info cards into full-width rows with compact stats on the left and expandable technical details on the right.
  模型信息卡片改为全宽行式布局，左侧展示紧凑统计，右侧展示可展开技术详情。

- **GM Data tool catalog UX / GM Data 工具目录体验**: Tool catalog is now collapsible, uses smarter chip tooltips, and includes a clear action that removes stale catalog entries without resetting tool ranking counts.
  工具目录现在可折叠，chip tooltip 会按文本截断情况展示，并提供只清空目录、不重置工具排行计数的清理入口。

### 🐛 Fixed / 修复

- **CHECKPOINT shadow model display / CHECKPOINT 影子模型显示**: CHECKPOINT steps no longer overwrite the user-visible model in the status bar. The internal checkpoint model is still shown as diagnostic context when available.
  CHECKPOINT 步骤不再覆盖状态栏中的用户可见模型；内部 checkpoint 模型仍会作为诊断信息显示。

- **Tool catalog clear persistence / 工具目录清空持久化**: Clearing the tool catalog now updates both normal tracker state and file-backed GM summary state, preventing old catalog entries from returning after reload.
  清空工具目录现在会同时更新普通 tracker 状态和文件型 GM summary 状态，避免重载后旧目录回填。

- **Empty `responseModel` pricing edge case / 空 `responseModel` 定价边界**: Placeholder GM data with an empty `responseModel` no longer hides all built-in pricing rows or renders editable rows with an empty model key.
  带空 `responseModel` 的 placeholder GM 数据不会再隐藏所有内置价格行，也不会渲染空模型 key 的编辑行。

### 📝 Docs / 文档

- Updated `README.md`, `readme_CN.md`, `CHANGELOG.md`, `docs/project_structure.md`, and `docs/technical_implementation.md` for the v1.16.4 code and validation state. `CHANGELOG.md` is now the canonical changelog; `CHANGELOG-v2.md` is kept only as an old-link compatibility pointer. Thanks to @NightMin2002 for the original [PR 51](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/51).
  根据 v1.16.4 的真实代码和验证结果更新 README、双语 README、主变更日志、项目结构文档和技术实现文档。`CHANGELOG.md` 现在是唯一主变更日志，`CHANGELOG-v2.md` 只保留为旧链接兼容指针。感谢 @NightMin2002 提交原始 [PR 51](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/51)。

### ✅ Validation / 验证

- `npm test`: 49 tests passed.
- `npm run compile`: passed.
- `npm run package`: produced `antigravity-context-monitor-1.16.4.vsix`.
- Antigravity CLI isolated install probe listed `agi-is-going-to-arrive.antigravity-context-monitor@1.16.4`.

---

## [1.16.3] - 2026-04-30

### 🐛 Fixed / 修复

- **🔥 Model quota showing 100% when actually exhausted (proto3 regression) / 额度耗尽时仍显示 100%（proto3 回归 bug）**: The v1.16.1 fix (`?? 0` → `?? 1`) corrected untouched-quota display but introduced a regression: when quota is truly exhausted, proto3 JSON serialization omits `remainingFraction` (default `0.0` is elided), and `?? 1` incorrectly treated this as "full". Fix: replaced blind `?? 1` with `resolveRemainingFraction()` that uses `resetTime` as discriminator — epoch `1970-01-01T00:00:00Z` (or empty) means untouched → 1.0; real future date means exhausted (proto3 default omission) → 0.0; explicit value used as-is.
  v1.16.1 的修复（`?? 0` → `?? 1`）解决了未初始化额度显示 0% 的问题，但引入了回归：额度真正耗尽时，proto3 JSON 序列化省略 `remainingFraction`（默认值 `0.0` 被省略），`?? 1` 错误地将其视为"满额"。修复：用 `resolveRemainingFraction()` 替代盲目的 `?? 1`，通过 `resetTime` 判断——epoch 时间戳或空值意味着未初始化（100%），真实未来时间意味着已耗尽（proto3 默认值省略 → 0%），显式值原样使用。

### 📝 Docs / 文档

- Updated version to 1.16.3 across `package.json`, `README.md`, `readme_CN.md`, and `CHANGELOG.md`.
  更新 `package.json`、`README.md`、`readme_CN.md` 和 `CHANGELOG.md` 中的版本号为 1.16.3。

---

## [1.16.2] - 2026-04-29

### 🧹 Refactor / 重构

- **Simplify Settings storage stats — remove 7 redundant cards (#49)**: Reduced Settings tab's "Persistent Storage" section from 9 stat cards to 2 (File Size + Calendar Days). Removed 7 cards that duplicated stats already shown in GM Data, Cost, and Calendar tabs: GM Calls, Input Tokens, Output Tokens, Credits Used, Est. Total Cost, Archival Days (identical to Calendar Days), Calendar Cycles (equivalent to days). Cleaned up dead code: `formatTokenCount()`, `computeAllTimeCost()`, and 7 `StorageDiagnostics` interface fields.
  精简 Settings 标签页「持久化存储」区域：9 个统计卡片减至 2 个（文件大小 + 日历天数）。移除 7 个与 GM 数据/成本/日历面板重复的卡片。清理死代码：`formatTokenCount()`、`computeAllTimeCost()` 和 7 个 `StorageDiagnostics` 接口字段。

### 📝 Docs / 文档

- Updated version to 1.16.2 across `package.json`, `README.md`, `readme_CN.md`, and `CHANGELOG.md`.
  更新 `package.json`、`README.md`、`readme_CN.md` 和 `CHANGELOG.md` 中的版本号为 1.16.2。

---

## [1.16.1] - 2026-04-28

### 🐛 Fixed / 修复

- **🔥 Model quota always showing 0% for full-quota users / 满额度用户模型配额始终显示 0%**: Fixed a critical bug where all model quotas displayed 0% even when the user had full credits (e.g., Pro plan with prompt=500, flow=100). Root cause: the Language Server omits the `remainingFraction` field from `quotaInfo` when quota is untouched (full), but the code incorrectly defaulted missing values to `0` (exhausted) instead of `1` (full). This caused false "Low quota" warnings and red indicators for every model. Fixed the default from `?? 0` to `?? 1` across 4 locations (`tracker.ts`, `quota-tracker.ts`, `extension.ts`), and corrected the `hasUsage` detection logic that also treated missing `remainingFraction` as "consumed".
  修复了一个严重 bug：所有模型配额显示为 0%，即使用户拥有满额度。根因：语言服务器在额度未消耗时不返回 `quotaInfo.remainingFraction` 字段，但代码错误地将缺失值默认为 `0`（已耗尽）而非 `1`（满额）。导致所有模型显示红色低额度警告。修复了 4 处 `?? 0` → `?? 1` 的默认值，并修正了 `hasUsage` 检测逻辑。

### 📝 Docs / 文档

- Updated version to 1.16.1 across `package.json`, `README.md`, `readme_CN.md`, and `CHANGELOG.md`.
  更新 `package.json`、`README.md`、`readme_CN.md` 和 `CHANGELOG.md` 中的版本号为 1.16.1。

---

## [1.16.0] - 2026-04-26

### 🚀 Major / 重大更新

- **Full-stack evolutionary improvements**: Merged 71 commits from contributor @NightMin2002 covering GM-only Timeline rewrite, full UI modernization, precise cost analysis, context intelligence, multi-account architecture, lossy persistence (~245MB → ~1MB state files), daily archival refactor, and code modularization (activity/ and gm/ modules).
  全栈进化改进：合并贡献者 @NightMin2002 的 71 个提交，涵盖 GM-only Timeline 重写、全面 UI 现代化、精确费用分析、上下文情报、多账号架构、有损持久化（~245MB → ~1MB 状态文件）、每日归档重构、代码模块化（activity/ 和 gm/ 模块）。

### 🐛 Fixed / 修复

- **creditCallCount double-counting**: Fixed duplicate `creditCallCount` increment in `gm/summary.ts` that inflated credit-bearing call counts by 2x.
  修复 `gm/summary.ts` 中 `creditCallCount` 重复递增导致计费调用数膨胀 2 倍的 bug。

- **recentErrors cap inconsistency**: Aligned hardcoded `30` in `gm/tracker.ts` to match `MAX_RECENT_ERRORS = 20` constant in `gm/summary.ts`.
  统一 `gm/tracker.ts` 中硬编码的 `30` 上限为 `gm/summary.ts` 中定义的 `MAX_RECENT_ERRORS = 20`。

- **Undefined CSS variable**: Added missing `--color-warn-border` CSS custom property to `:root` in `webview-styles.ts`, fixing invisible border on `.cost-chip-total` in dark theme.
  添加缺失的 `--color-warn-border` CSS 变量定义，修复暗色主题下 `.cost-chip-total` 边框不可见的问题。

- **Dead import cleanup**: Removed unused `toLocalDateKey` import from `extension.ts`.
  移除 `extension.ts` 中未使用的 `toLocalDateKey` 导入。

- **Redundant function call**: Removed duplicate `checkCachedAccountResets()` call inside try block (already called in finally block) in `extension.ts`.
  移除 `extension.ts` 中 try 块内多余的 `checkCachedAccountResets()` 调用（finally 块已覆盖）。

### 📝 Docs / 文档

- Updated version to 1.16.0 across `package.json`, `readme.md`, `readme_CN.md`, and `changelog.md`.
  更新 `package.json`、`readme.md`、`readme_CN.md` 和 `changelog.md` 中的版本号为 1.16.0。

---

## [1.15.1] - 2026-04-14

### 🐛 Fixed / 修复

- **Status Bar Plan Tier Cache / 状态栏计划层级缓存**: Fixed a stale hover-label bug where the status bar could keep showing an old secondary plan tier such as `Google AI Ultra` after Antigravity stopped returning the latest `userTierName`. `StatusBarManager.setPlanName()` now always overwrites the cached tier value, and an empty latest tier explicitly clears the old suffix.
  修复状态栏悬浮提示的计划层级缓存残留问题：当 Antigravity 不再返回最新 `userTierName` 时，状态栏仍可能继续显示旧的二级层级标签，例如 `Google AI Ultra`。现在 `StatusBarManager.setPlanName()` 每次都会覆盖缓存，最新 tier 为空时会显式清除旧后缀。

### 🧪 Tests / 测试

- **Status Bar Hover Regression Test / 状态栏悬浮回归测试**: Added a regression test covering the transition from `Pro · Google AI Ultra` to `Pro` when the newest tier field becomes empty.
  新增状态栏悬浮回归测试，覆盖最新 tier 字段变为空时，显示从 `Pro · Google AI Ultra` 正确回落为 `Pro` 的场景。

- **Timezone-Safe Reset-Time Tests / 时区安全的 reset-time 测试**: Updated `reset-time.test.ts` to derive expected absolute local time from the current runtime timezone instead of hardcoding a single timezone-specific clock value. This makes `npm test` pass consistently across environments.
  更新 `reset-time.test.ts`，不再把绝对时间预期写死为单一时区的固定时刻，而是根据当前运行环境的本地时区动态推导预期值，使 `npm test` 在不同环境下都能稳定通过。

### 📝 Docs / 文档

- Refreshed README, README_CN, and technical docs for the `v1.15.1` release. Thanks to contributor @NightMin2002 for surfacing the stale plan-tier behavior and helping narrow the safe merge scope.
  更新 README、README_CN 和技术文档以匹配 `v1.15.1` 发布内容。感谢 contributor @NightMin2002 帮助暴露状态栏计划层级残留问题，并协助缩小这次安全合并范围。

---

## [1.15.0] - 2026-04-10

### 🐛 Fixed / 修复

- **🔥 Stale LS Connection After Antigravity Update — workspace_id Architecture Change / Antigravity 更新后连接旧 LS — workspace_id 架构变更**: Fixed a critical bug where the context monitor stopped tracking real-time data after Antigravity updated to v1.22.2+. Root cause: Antigravity 1.22.2 changed its Language Server (LS) architecture from per-workspace processes (with `--workspace_id` argument) to a single shared LS process (without `--workspace_id`). When the IDE updated, the old LS process (with workspace_id) remained alive alongside the new shared LS (without workspace_id). The plugin's `selectMatchingProcessLine()` prioritized exact workspace_id matches, so it **always connected to the old stale LS** — which responded to RPC calls but returned frozen data (wrong step counts, no RUNNING status, missing new conversations). Fix: reversed the selection priority in `selectMatchingProcessLine()` — processes WITHOUT `--workspace_id` (new shared LS architecture) are now preferred over those WITH workspace_id (legacy per-workspace LS). Falls back to workspace_id matching only when no new-style LS exists, maintaining backward compatibility.
  修复一个严重 Bug：Antigravity 更新至 v1.22.2+ 后，上下文监控完全停止实时数据追踪。根因：Antigravity 1.22.2 将语言服务器（LS）从按工作区独立进程（带 `--workspace_id` 参数）改为单一共享 LS（不带 `--workspace_id`）。IDE 更新后，旧 LS 进程（带 workspace_id）仍然存活，与新 LS 共存。插件的 `selectMatchingProcessLine()` 优先精确匹配 workspace_id，因此**始终连接到旧的僵尸 LS**——该进程能正常响应 RPC 调用，但返回的数据完全过时（步数冻结、无 RUNNING 状态、新对话不可见）。修复：反转 `selectMatchingProcessLine()` 的选择优先级——无 `--workspace_id` 的进程（新架构共享 LS）现在优先于有 workspace_id 的进程（旧架构按工作区 LS）。当无新架构 LS 时仍回退到 workspace_id 匹配，保持向后兼容。

- **Periodic LS PID Re-validation / 定期 LS PID 重校验**: Added a periodic PID re-validation mechanism to the polling loop. Every ~30 seconds, the plugin re-runs `discoverLanguageServer()` and compares the current LS PID with the cached PID. If they differ (e.g., Antigravity spawned a new LS after a silent update), the plugin automatically reconnects without requiring a window reload.
  轮询循环中新增定期 PID 重校验机制。每约 30 秒自动重新发现 LS 并对比 PID，若 PID 已变（如 Antigravity 静默更新后生成了新 LS），插件自动重连，无需手动刷新窗口。

- **Staleness Heuristic for Zombie LS Detection / 僵尸 LS 检测启发式**: Added a secondary defense layer: if the plugin is tracking a conversation but the LS reports all conversations as IDLE for 4+ consecutive polls, the plugin assumes the LS is stale and forces a re-discovery attempt. This catches edge cases where the PID doesn't change but the LS data becomes outdated.
  新增二级防御：当插件正在追踪对话但 LS 连续 4+ 轮报告所有对话为 IDLE 时，插件判定 LS 已过时并强制重新发现。捕捉 PID 未变但数据已过期的边缘情况。

- **New Conversation First-Poll Delay / 新对话首轮延迟**: Fixed a UX issue where starting a new conversation required two poll cycles before data appeared. Root cause: the new-trajectory detection priority (`Priority 3`) was gated by `!trackedCascadeId` — it only switched to new conversations when NO cascade was being tracked. Since the plugin always has a sticky tracked cascade, new conversations were silently ignored on their first appearance. Fix: removed the `!trackedCascadeId` guard so new trajectories immediately take priority over sticky tracking.
  修复新对话需要两个轮询周期才能显示数据的体验问题。根因：新对话检测（Priority 3）受 `!trackedCascadeId` 条件限制——只有在没有任何被追踪对话时才会切换到新对话。由于插件始终有一个粘性追踪的对话，新对话在首次出现时被静默忽略。修复：移除 `!trackedCascadeId` 限制，使新对话立即获得优先级。

### ✨ Improved / 改进

- **Staleness Idle Guard / 僵尸检测空闲守卫**: Added `stalenessConfirmedIdle` flag to prevent the staleness heuristic from repeatedly calling `discoverLanguageServer()` on genuinely idle workspaces. After confirming the LS PID is unchanged (false alarm), the flag suppresses further staleness checks until activity resumes. Reduces idle-state discovery calls from ~15/min to ~2/min (PID revalidation only).
  新增 `stalenessConfirmedIdle` 标志，防止僵尸检测启发式在真正空闲的工作区上反复调用 `discoverLanguageServer()`。确认 LS PID 未变（误报）后，标志抑制后续僵尸检测直到活动恢复。空闲状态下发现调用从约 15 次/分钟降至约 2 次/分钟（仅 PID 重校验）。

- **Cascade Switch State Reset / 级联切换状态重置**: Reset `consecutiveIdlePolls` and `stalenessConfirmedIdle` when the tracked cascade changes. Prevents idle poll counts from one conversation carrying over to another, which could cause premature staleness detection for the newly tracked cascade.
  当追踪的级联切换时重置 `consecutiveIdlePolls` 和 `stalenessConfirmedIdle`。防止一个对话的空闲轮询计数延续到另一个对话，避免对新追踪的级联过早触发僵尸检测。

### 📊 Stats / 统计

- **Files changed**: 3 (`discovery.ts`, `extension.ts`, `discovery.test.ts`)
- **TypeScript compile**: Zero errors
- **Tests**: 85 discovery + state-machine tests passing

---

## [1.14.9] - 2026-04-08

### ✨ Improved / 改进

- **Panel Title Rename / 面板标题更名**: Renamed the WebView panel from "Context Monitor / 上下文监控" to "Antigravity Monitor / Antigravity 监控面板". The panel now hosts 9 feature tabs well beyond basic context monitoring, and the new name better reflects its role as a comprehensive monitoring dashboard.
  面板标题从「Context Monitor / 上下文监控」更名为「Antigravity Monitor / Antigravity 监控面板」。面板已集成 9 个功能标签页，早已超越基础上下文监控的范畴，新名称更准确反映其综合监控仪表盘的定位。

### ✨ Added / 新增

- **Monthly Total Cost Summary / 月度总成本汇总**: Added a new "Monthly Cost" summary section at the top of the Pricing tab. Features:
  - Displays the aggregated monthly total cost across all archived quota cycles **plus** the current active cycle's real-time cost, ensuring the total is always up-to-date.
  - Per-model cost breakdown with proportional bar visualization and token usage chips (input/output/thinking/calls).
  - Handles incomplete months: shows a note when data recording started mid-month.
  - "View History" button navigates directly to the Calendar tab for historical cost exploration via `data-switch-tab` delegation.
  - Architecture: new `DailyStore.getMonthCostBreakdown()` method aggregates per-model cost from `gmModelStats` in archived cycles; new `MonthModelCost` and `MonthCostBreakdown` exported types; `buildPricingTabContent()` signature extended with optional `monthBreakdown` and `currentCycleCost` parameters.
  在成本标签页顶部新增「月度总成本」汇总区域。功能包括：
  - 汇总当月所有已归档额度周期 + 当前活跃周期的实时费用，确保总额始终最新。
  - 按模型分拆费用，配有比例条形图和 token 用量标签（输入/输出/思考/调用次数）。
  - 处理不完整的月份：当数据从月中开始记录时显示提示。
  - 「查看历史」按钮通过 `data-switch-tab` 委托直接导航到日历标签页浏览历史费用。
  - 架构：`DailyStore` 新增 `getMonthCostBreakdown()` 方法从归档周期的 `gmModelStats` 聚合按模型费用；新增 `MonthModelCost` 和 `MonthCostBreakdown` 导出类型；`buildPricingTabContent()` 签名扩展可选参数 `monthBreakdown` 和 `currentCycleCost`。

### 🐛 Fixed / 修复

- **Stale Data Flash on Panel Re-Show / 面板恢复可见时闪旧数据**: Fixed a visual glitch where switching away from the WebView panel and returning would briefly display stale data before the next polling cycle refreshed it. Root cause: VS Code destroys the webview DOM when the panel is hidden (default `retainContextWhenHidden: false`), and restores from the last `webview.html` snapshot on re-show — which contains old data. Fix: added `panel.onDidChangeViewState` listener that immediately sends an `updateTabs` message with the latest cached data (`lastUsage`, `lastAllUsages`, `lastConfigs`, `lastUserInfo`, `lastQuotaTracker`) when the panel becomes visible again, eliminating the 5-second polling gap.
  修复切换离开 WebView 面板再返回时短暂显示旧数据的视觉问题。根因：VS Code 在面板隐藏时销毁 webview DOM（默认不启用 `retainContextWhenHidden`），恢复可见时从上次设置的 `webview.html` 快照中重建——那是旧数据。修复：新增 `panel.onDidChangeViewState` 监听器，面板重新可见时立即用最新缓存数据（`lastUsage`、`lastAllUsages`、`lastConfigs`、`lastUserInfo`、`lastQuotaTracker`）发送 `updateTabs` 消息，消除 5 秒轮询间隔。

- **Pause-Aware Visibility Refresh / 暂停状态下不刷新**: The `onDidChangeViewState` handler now respects the pause state — when paused, re-showing the panel no longer forces a data refresh, preserving the frozen snapshot the user expects.
  `onDidChangeViewState` 处理器现在尊重暂停状态——面板暂停时重新显示不再强制刷新数据，保留用户期望的冻结快照。

- **Monthly Cost Call Count Accuracy / 月度成本调用次数修正**: Improved call count attribution in the monthly cost summary when merging current cycle data with archived cycles.
  改进月度成本汇总中合并当前周期数据与归档周期时的调用次数归因准确性。

### 📊 Stats / 统计

- **Files changed**: 6 (`daily-store.ts`, `pricing-panel.ts`, `webview-panel.ts`, `i18n.ts`, `CHANGELOG.md`, `project_structure.md`)
- **TypeScript compile**: Zero errors

---

## [1.14.8] - 2026-04-02

### 🐛 Fixed / 修复

- **Light Theme — Session Panel Visibility / 浅色主题 — 会话面板可见性** (PR #40 by @NightMin2002): Fixed multiple visibility issues in the session history panel when using a light VS Code theme. Includes: search input text and placeholder color now properly contrast against light backgrounds; all cyan/blue-leaning Tab color tokens overridden with darker variants for light mode; shortcut card count bubble uses proper teal contrast; filter button active and focus-visible states added for light theme; workspace/repo/current/running badge colors unified with the CSS variable token system (`--lt-teal`, `--lt-blue`, `--lt-green`, `--lt-amber`).
  修复了会话历史面板在 VS Code 浅色主题下的多个可见性问题。包括：搜索输入框文本和占位符颜色现在在浅色背景上有正确对比度；所有偏青蓝的 Tab 颜色 token 被更深的浅色模式变体覆盖；快捷卡片数量气泡使用正确的 teal 对比色；筛选按钮激活态和 focus-visible 状态新增浅色适配；workspace/repo/current/running badge 颜色统一使用 CSS 变量 token 体系。

## [1.14.7] - 2026-04-02

### ✨ Added / 新增

- **Calendar Monthly Summary Toggle / 日历月度总计切换**: Added segmented toggle buttons (Monthly / All-Time) to the calendar summary section. Users can now instantly see current month's consumption breakdown alongside all-time stats. Default view is monthly. Empty-month states show friendly guidance. Toggle state survives poll refreshes via event delegation.
  日历汇总区域新增分段切换按钮（月度 / 全部），用户可快速查看本月消耗明细和历史总计。默认显示月度。空月份显示友好提示。通过事件委托机制在自动刷新后保持切换状态。

- **Tab Arrow Navigation / Tab 栏箭头导航**: Added left/right scroll arrow buttons flanking the tab bar. Arrows intelligently show/hide based on overflow state: no overflow = both faded, scrolled to start = left faded, scrolled to end = right faded, middle = both visible. Uses `opacity` + `pointer-events` fade transition (0.25s) instead of `display: none` to **preserve layout space and prevent accidental tab clicks** when an arrow disappears at scroll endpoints. Click scrolls 150px with smooth behavior.
  Tab 栏两端新增左右箭头滚动按钮，根据溢出状态智能显隐。使用 `opacity` + `pointer-events` 渐隐过渡（0.25s）而非 `display: none`，**保留占位空间防止箭头消失时误触旁边的 Tab**。点击平滑滚动 150px。

- **Quota Tracking Disabled State Feedback / 额度追踪关闭状态反馈**: When quota timeline tracking is disabled in Settings, the Quota Tracking tab now shows a clear “tracking is paused” message with a “Go to Settings” button that navigates directly to the Settings tab, instead of the misleading “No active quota consumption detected” empty state.
  关闭额度时间线追踪后，额度追踪标签页现在显示明确的「追踪已关闭」提示，并提供「前往设置」按钮一键跳转至设置页，替代此前误导性的「未检测到活跃额度消耗」空状态。

### ✨ Improved / 改进

- **Quota Tracking Toggle Migration / 额度追踪开关迁移**: Moved the quota timeline tracking toggle from the Quota Tracking tab to the Settings tab. Root cause: the polling mechanism (`innerHTML` replacement) destroyed the toggle's event listeners on every refresh cycle. The Settings tab is not subject to incremental DOM updates, ensuring stable state persistence. Default changed to enabled (`true`) since performance overhead is negligible.
  将额度时间线追踪开关从额度追踪标签页迁移至设置标签页。根因：轮询机制（`innerHTML` 替换）每次刷新都销毁 toggle 的事件监听。设置页不参与增量 DOM 更新，确保状态持久化稳定。默认值改为启用（`true`），性能开销极小。

- **Session Card Visual Overhaul / 会话卡片视觉升级**: Enhanced session history cards with modern aesthetics: `::before` pseudo-element top glow line for depth, 3px green left accent border for current sessions, enhanced multi-layer hover shadows (`4px+12px`), `translateY(-2px)` hover lift, spotlight card hover interactions, upgraded action buttons (`radius-md` + hover float + box-shadow), and comprehensive `body.vscode-light` theme overrides for all card components.
  会话历史卡片视觉全面升级：顶部柔光线增强层次感、当前会话左侧绿色强调边框、多层 hover 阴影、spotlight 卡片 hover 互动、操作按钮升级圆角 + 微浮效果，以及完整的浅色主题适配。

### 🐛 Fixed / 修复

- **Light Theme — Full Panel Visibility / 浅色主题 — 全面板可见性**: Fixed ~50 UI components that remained invisible or near-invisible when VS Code was set to a light theme. Root cause: hardcoded `rgba(255,255,255,X)` backgrounds (white overlays on dark backgrounds) became white-on-white in light mode. Fix: added comprehensive `body.vscode-light` CSS overrides across all three style sources — `webview-styles.ts`, `activity-panel.ts`, and `webview-calendar-tab.ts`. Covers: action buttons, stat cards, progress bar tracks, quota bars, model cards, timeline cards, pool badges, feature/MIME tags, chat history cards (including gradient replacements), monitor mini panel, activity card headers, timeline legend, GM perf items, X-ray visualization, rank bars, and calendar navigation.
  修复了约 50 个 UI 组件在 VS Code 浅色主题下不可见或几乎不可见的问题。根因：硬编码的 `rgba(255,255,255,X)` 背景在浅色模式下变成白色覆白色。修复：在三个样式源文件中添加了全面的 `body.vscode-light` CSS 覆盖。

- **Session Card Animation Re-Triggering / 会话卡片动画反复触发**: Removed the `historyRowSlideIn` staggered entry animation that re-triggered on every poll refresh. Root cause: CSS animations always fire on newly-inserted DOM elements, and the polling architecture replaces `innerHTML` entirely — creating new elements each cycle.
  移除了每次轮询刷新时反复触发的 `historyRowSlideIn` 交错入场动画。根因：CSS 动画在新插入的 DOM 元素上必然重新触发，而轮询架构每个周期都通过 `innerHTML` 替换创建全新元素。

- **GM Prompt Snippet Falling Back to Internal IDs / GM 提示摘要误回退到内部 ID**: Fixed cases where GM prompt extraction preferred opaque internal identifiers such as `bot-*`, `toolu_*`, `req_vrtx_*`, or `session-*` over actual prompt text. The extractor now filters internal identifier fields and keeps structural timeline rows focused on tool and step metadata.
  修复 GM prompt 摘要提取误把 `bot-*`、`toolu_*`、`req_vrtx_*`、`session-*` 这类内部标识当成真实提示文本的问题。现在提取器会过滤内部标识字段，让结构化时间线行只展示工具与步序元数据。

- **Quota History Clear Button / 已完成会话清理按钮**: Added a dedicated Clear button next to “Completed Sessions” in the Quota Tracking tab. The action is scoped to archived history only, while the existing “Active Tracking” clear button still clears runtime tracking state.
  在额度追踪标签页的「已完成会话」标题旁新增独立的清理按钮。该按钮只清除归档历史，不影响当前活跃追踪。

- **End-of-Content Fade-In Repeating on Poll Refresh / 「已到底」提示在轮询刷新时反复淡入**: Fixed by caching per-tab HTML, skipping unchanged pane swaps, preserving visible sentinel state across refreshes, and adding idempotent listener guards for `<details>` blocks and session catalog filters.
  通过缓存各标签页 HTML、跳过未变化 pane 的 DOM 替换、保留已可见 sentinel 状态、为 `<details>` 和会话筛选控件增加幂等监听保护来修复。

### 🧪 Tests / 测试

- **4 new regression tests**: GM prompt snippet filtering (prefers real text over internal IDs, drops bot-only snippets), activity tracker planner/gm_virtual structural integrity (no backfill of pseudo AI replies).
  **新增 4 项回归测试**：GM prompt 摘要过滤（优先真实文本、丢弃纯内部 ID）、activity tracker planner/gm_virtual 结构完整性（不回填伪 AI 回复）。

### 📊 Stats / 统计

- **TypeScript compile**: Zero errors

---

## [1.14.5] - 2026-04-01


### 🐛 Fixed / 修复

- **Multi-Window LS Discovery Failure / 多窗口语言服务器发现失败**: Fixed a critical bug where opening a second VS Code window with a different workspace caused permanent “LS not found” failure. Root cause: `selectMatchingProcessLine()` used a fail-closed strategy (v1.13.3), returning `null` when no exact `--workspace_id` match existed. Since Antigravity shares a single LS process across all windows, the second window's workspace_id never matched, making the context monitor completely unusable. Fix: `selectMatchingProcessLine()` now prefers an exact workspace_id match but **falls back to the first available LS** when no match exists, enabling all windows to connect to the shared LS.
  修复了一个严重 bug：打开第二个 VS Code 窗口（不同工作区）时，插件永久显示”LS not found”无法使用。根因：`selectMatchingProcessLine()`（v1.13.3）采用失败关闭策略，`--workspace_id` 不匹配时返回 `null`。由于 Antigravity 所有窗口共享同一个 LS 进程，第二个窗口的 workspace_id 永远匹配不上，导致上下文监控完全不可用。修复：`selectMatchingProcessLine()` 现在优先精确匹配 workspace_id，**匹配失败时回退到第一个可用的 LS**，使所有窗口都能连接共享 LS。

- **No-Workspace Window Always Shows 0k / 无工作区窗口始终显示 0k**: Fixed a bug where opening a window without any folder (no workspace) caused the context monitor to permanently show `0k/1M` even while conversations were active. Root cause: the trajectory filter used `t.workspaceUris.length === 0` for no-workspace windows, but Antigravity assigns workspace URIs to all conversations regardless, so every trajectory was filtered out. Fix: when no workspace is open, show **all trajectories** instead of filtering — since there is no folder to filter by.
  修复了无工作区窗口（未打开任何文件夹）中上下文监控始终显示 `0k/1M` 的 bug，即使对话已在进行中。根因：trajectory 过滤器对无工作区窗口使用 `t.workspaceUris.length === 0`，但 Antigravity 会给所有对话分配 workspace URI，导致所有 trajectory 被过滤掉。修复：无工作区时**显示所有 trajectory**，不做过滤。

- **LS Re-Discovery After RPC Failure Also Used Aggressive Backoff / RPC 失败后重新发现 LS 使用了过长的退避间隔**: When an RPC call failed and the extension attempted to re-discover the LS, a failed re-discovery (`handleLsFailure('LS connection lost')`) incorrectly used the 60-second RPC backoff cap instead of the faster 15-second discovery cap. Now correctly applies the discovery backoff.
  当 RPC 调用失败后扩展尝试重新发现 LS 时，`handleLsFailure('LS connection lost')` 错误地使用了 60 秒的 RPC 退避上限，而非更快的 15 秒发现退避上限。现已修正为使用发现退避。

- **Light-Theme Visibility — Timeline Tags / 浅色主题可见性 — 时间线标签**: Fixed near-invisible GM data tags, duration capsules, context labels, and credit indicators in light theme. Root cause: backgrounds used `rgba(255,255,255,0.xx)` (transparent white-on-white) and text colors used pastel hex values designed for dark backgrounds only. Fix: GM tag colors now default to dark-saturated variants (e.g., `#2563eb`, `#16a34a`, `#dc2626`), with `body.vscode-dark` overrides restoring the original pastel palette. Duration, tool-name, step-index, model, and context-marker backgrounds replaced with `var(--color-surface)` + `var(--color-border)`. Segment borders and checkpoint-model borders also updated.
  修复浅色主题下 GM 数据标签、时长胶囊、上下文标签和积分指示器几乎不可见的问题。根因：背景使用 `rgba(255,255,255,0.xx)`（白底上完全透明）、文字使用暗色主题专属淡色 hex 值。修复：GM 标签文字色默认改为深饱和色系；`body.vscode-dark` 选择器覆盖回原淡色调色板。时长、工具名、步序号、模型、上下文标签的背景统一改用 `var(--color-surface)` + `var(--color-border)`。

- **VS Code Theme Detection — `body.vscode-dark` vs `prefers-color-scheme` / VS Code 主题检测方法修正**: Replaced incorrect `@media (prefers-color-scheme: dark)` with `body.vscode-dark` selectors for dark-theme overrides. VS Code WebViews signal theme via body class (`vscode-dark` / `vscode-light`), not the CSS media query, which is unreliable in embedded Chromium WebViews.
  将错误的 `@media (prefers-color-scheme: dark)` 替换为 `body.vscode-dark` 选择器。VS Code WebView 通过 body class（`vscode-dark` / `vscode-light`）标识主题，而非 CSS 媒体查询——后者在嵌入式 Chromium WebView 中不可靠。

- **Quota Tracking Ghost-Session Loop / 额度追踪幽灵会话死循环**: Fixed an infinite loop where quota tracking would repeatedly create and immediately archive 0-second ghost sessions after a quota reset. Root cause: the API continues reporting the OLD `resetTime` (already in the past) for several minutes after a reset. `QuotaTracker` entered tracking with a stale `cycleResetTime`, causing `isCycleEnded()` to fire on the very next poll → archive → idle → re-enter tracking → loop. Each iteration also triggered `onQuotaReset`, causing duplicate Activity/GM archives. Fix: added a **stale-resetTime guard** at both idle→tracking entry paths — if `resetTime <= now`, the model stays idle until the API provides a future `resetTime` for the new cycle.
  修复额度重置后追踪器反复创建并立即归档 0 秒幽灵会话的无限循环。根因：API 在重置后数分钟内仍报告旧的 `resetTime`（已过期），追踪器用过期时间作为 `cycleResetTime` 进入 tracking → `isCycleEnded()` 下个 poll 立即判定周期结束 → 归档 → idle → 再进入 → 死循环。每次循环还触发 `onQuotaReset`，导致 Activity/GM 重复归档。修复：在两个 idle→tracking 入口添加**过期 resetTime 防护**——若 `resetTime <= now` 则保持 idle，等待 API 返回新周期的未来时间。

### ✨ Added / 新增

- **Scrollbar Hiding — Defense in Depth / 滚动条隐藏 — 纵深防御**: Implemented a three-layer scrollbar hiding mechanism to reliably override VS Code WebView's injected UA stylesheets:
  1. **Layer 1 — Static CSS**: `html[data-hide-scrollbar=”true”]` selectors with `scrollbar-width: none !important` + `::-webkit-scrollbar { display: none; width: 0; height: 0 }`.
  2. **Layer 2 — HTML attributes**: `data-hide-scrollbar` set on both `<html>` and `<body>` elements for full selector reach.
  3. **Layer 3 — Runtime JS injection**: `applyScrollbarHide()` dynamically creates a `<style id=”ag-scrollbar-override”>` element appended to `<head>` tail for maximum specificity, bypassing VS Code's injected stylesheets.
  Default is **hidden** (`showScrollbar: false`); users can re-enable scrollbars in Settings.
  实现三层纵深防御的滚动条隐藏机制，确保覆盖 VS Code WebView 注入的 UA 样式表：
  ① 静态 CSS：`html[data-hide-scrollbar]` 选择器 + `!important` + `-ms-overflow-style: none`；
  ② HTML 属性：`<html>` 和 `<body>` 同时设置 `data-hide-scrollbar=”true”`；
  ③ 运行时 JS 注入：`applyScrollbarHide()` 动态创建最高优先级 `<style>` 标签插入 `<head>` 末尾。
  默认**隐藏**。用户可在设置→滚动条外观中勾选”显示滚动条”恢复。

- **End-of-Content Sentinel / 到底提示**: Added persistent `— 已到底 —` indicator at the bottom of all tab panes. Sentinels are appended in `buildTabContents()` to survive `innerHTML` swaps during incremental updates. An `IntersectionObserver` shows/hides the sentinel with a fade-in animation, re-binding after every `updateTabs` poll refresh. Configurable via Settings (independent toggle for EOC indicator visibility).
  所有标签页底部新增「已到底」提示。标记在 `buildTabContents()` 中追加，确保增量更新的 `innerHTML` 替换后不丢失。`IntersectionObserver` 控制淡入显示/隐藏，在每次 `updateTabs` 轮询刷新后重新绑定。可在设置中独立启用/关闭。

- **Scrollbar Appearance Settings Card / 滚动条外观设置卡**: Added a “Scrollbar Appearance” card in the Settings tab with two independent toggles: scrollbar visibility and EOC indicator visibility. Preferences are persisted via `PanelHintPreferences` in `DurableState`.
  设置标签页新增「滚动条外观」卡片，提供两个独立开关：滚动条显示和到底提示显示。偏好通过 `DurableState` 持久化。

### ✨ Improved / 改进

- **Faster LS Discovery Backoff / 更快的 LS 发现退避**: Introduced a separate `MAX_DISCOVERY_BACKOFF_MS` (15 seconds) for LS discovery failures, distinct from the `MAX_BACKOFF_INTERVAL_MS` (60 seconds) used for RPC communication failures. This ensures the extension detects a newly started or restarted LS within ~15 seconds instead of ~60 seconds. Backoff sequence: 5s → 10s → 15s (capped) vs. the previous 5s → 10s → 20s → 40s → 60s.
  新增独立的 `MAX_DISCOVERY_BACKOFF_MS`（15 秒）用于 LS 发现失败，与 RPC 通信失败的 `MAX_BACKOFF_INTERVAL_MS`（60 秒）区分。确保扩展在 LS 启动或重启后 ~15 秒内检测到，而非之前的 ~60 秒。退避序列：5s → 10s → 15s（封顶）vs 之前的 5s → 10s → 20s → 40s → 60s。

- **WebView Panel Lightweight Mode / WebView 面板轻量化**: Removed `retainContextWhenHidden` from the WebView panel options. The panel now rebuilds its content when re-shown, reducing memory footprint and avoiding potential ServiceWorker scope conflicts in multi-window Electron environments.
  移除 WebView 面板的 `retainContextWhenHidden` 选项。面板重新显示时重建内容，减少内存占用并避免多窗口 Electron 环境下潜在的 ServiceWorker 作用域冲突。

- **Polling Overhead Reduction / 轮询开销优化**: The main polling loop now reuses cached `ContextUsage` for unchanged conversations instead of recomputing token usage every cycle. Recent-session background refresh also skips unchanged snapshots, reducing redundant `GetCascadeTrajectorySteps` RPC batches, repeated token estimation, and idle-time CPU spikes on long conversations.
  主轮询现在会复用未变化会话的 `ContextUsage`，而不是每个轮询周期都重新计算 token 用量。最近会话的后台刷新同样会跳过未变化快照，减少冗余的 `GetCascadeTrajectorySteps` 批量 RPC、重复 token 估算，以及长对话空闲期的 CPU 尖峰。

- **Fresh-Install GM Baseline / 首装 GM 基线修正**: New `GMTracker` instances now start in baseline mode, so existing historical GM calls are treated as pre-existing data on first install / first launch instead of being counted directly into the current cycle. This prevents the “first install immediately shows a huge amount of GM data” problem.
  新建 `GMTracker` 现在默认以 baseline 模式启动，因此首次安装 / 首次启动时，已有历史 GM 调用会被视为预存数据，而不会直接计入当前周期。修复了”刚安装就出现大量 GM 数据”的问题。

- **GM Snapshot Persistence De-duplication / GM 快照持久化去重**: `gmDetailedSummary`, Monitor GM conversation snapshots, and related model-DNA persistence now only update when GM aggregates actually change. This cuts repeated deep clones, repeated JSON serialization, and unnecessary external-state writes during idle polling.
  `gmDetailedSummary`、Monitor GM 会话快照以及相关 model DNA 持久化现在仅在 GM 聚合结果真实变化时才会更新，减少空闲轮询期间重复深拷贝、重复 JSON 序列化和不必要的外部状态写入。

- **Durable State Batched Writes / 持久化状态批量写入**: External `state-v1.json` persistence was changed from synchronous whole-file rewrites on every update to async debounced batch flushes with unchanged-content short-circuiting. This significantly lowers disk writes while preserving the same recovery model.
  外部 `state-v1.json` 持久化从”每次 update 都同步整文件重写”改为”异步防抖批量落盘 + 内容未变直接跳过”，在保持恢复模型不变的前提下显著降低磁盘写入。

### 🧪 Tests / 测试

- **21 new discovery tests** (50 total, was 29): Multi-window fallback simulation (2nd/3rd window different workspace), exact match preference, edge cases (empty URI, undefined URI), Windows-specific tests (drive letter encoding, CJK paths `%E6%95%B0%E6%8D%AE`, cross-workspace CJK fallback), WSL/vscode-remote URI tests, and backoff constant validation (discovery caps at 15s, RPC caps at 60s, custom base intervals).
  **新增 21 项发现测试**（共 50 项，原 29 项）：多窗口回退模拟（第二/第三窗口不同工作区）、精确匹配优先级、边界情况（空 URI、undefined URI）、Windows 特定测试（盘符编码、CJK 路径、跨工作区 CJK 回退）、WSL/vscode-remote URI 测试，以及退避常量验证（发现退避封顶 15s、RPC 退避封顶 60s、自定义基础间隔）。

### 📊 Stats / 统计

- **Files changed**: 15 (13 source + 2 tests)
- **TypeScript compile**: Zero errors
- **Vitest**: 12 files / 139 cases — 137 passing, 2 pre-existing timezone-related failures in `reset-time.test.ts`

---

## [1.14.3] - 2026-03-29

### ✨ Added / 新增

- **Session Catalog Tab / 会话目录标签页**: New `Sessions / 会话` tab displaying all Cascade conversations grouped by workspace/repository. Features include: session count & total credits summary, quick-access shortcut cards (current workspace / current repo / running / recordable), search bar with text filtering, filter toolbar (All / Current Workspace / Current Repo / Running / Recordable), and per-session action buttons to reveal workspace folders, brain directories, or raw `.pb` files. New file `webview-chat-history-tab.ts` (484 lines).
  新增「会话」标签页，按工作区/仓库分组展示所有 Cascade 对话。包含：会话数 & 总积分汇总、快捷卡片（当前工作区/当前仓库/运行中/可录制）、文本搜索框、筛选工具栏（全部/当前工作区/当前仓库/运行中/可录制），以及逐会话操作按钮（打开工作区文件夹、Brain 目录、原始 `.pb` 文件）。新增文件 `webview-chat-history-tab.ts`（484 行）。

- **Tab Scroll Hint / 标签栏溢出提示**: When the tab bar overflows horizontally (9 tabs), a hint banner appears below suggesting Shift+Scroll navigation. Users can dismiss the hint, and the preference is persisted via `DurableState`. A "Show hint now" button in Settings allows re-enabling it.
  当标签栏水平溢出（9 个标签）时，下方显示提示条建议使用 Shift+滚轮导航。用户可关闭提示，偏好通过 `DurableState` 持久化。设置中提供「立即显示一次提示」按钮可重新启用。

- **GM Credit Display in Activity Panel / GM 数据面板积分展示**: Conversation distribution section now shows total credit consumption per session, and session list entries display short cascade IDs alongside credit usage.
  对话分布区新增每会话积分消耗展示，会话列表条目显示短 cascadeId 和积分用量。

### ✨ Improved / 改进

- **Sessions Tab UI Overhaul / 会话标签页 UI 重设计**: Consolidated 6 stat cards into 3 compact dual-metric cards (Conversations·Groups / Workspace·Running / Recordable). Shortcut cards switched from `grid auto-fit` to `flex` equal-width layout with hidden redundant "固定入口" kicker. Removed verbose toolbar note paragraph. Reduced per-session footer from 3 timestamps to 2 (dropped "Last Input"). Spotlight sub-panels switched from `grid` to compact `flex` layout with reduced padding and font-weight. Action buttons downsized from large `flex: 1 1 140px` to small `inline-flex` with separator border-top.
  会话标签页统计卡从 6 个精简为 3 个双指标卡（对话·分组 / 工作区·运行中 / 可备份）。快捷入口从 `grid auto-fit` 改为 flex 等宽布局并隐藏冗余 kicker 文字。移除工具栏底部冗长说明。每条会话时间戳从 3 个减至 2 个。聚光灯子面板改为紧凑 flex 排列。操作按钮缩小并以 border-top 分隔。

- **Settings Button Upgrade / 设置按钮美化**: Global `.action-btn` upgraded from icon-only style (`padding: space-1`, transparent bg) to text+icon hybrid with proper `gap`, `font-size`, `font-weight`, gradient background, and hover shadow lift. Added `.stg-card .action-btn` override for increased padding and micro-gradient. Added `.danger-action` variant with red color scheme. `.storage-actions` children now respect `flex: 0 1 auto` sizing.
  全局 `.action-btn` 从图标按钮升级为文字+图标混合按钮，增加 `gap`、`font-size`、渐变背景和 hover 上浮阴影。设置面板内按钮增加内边距和微渐变。新增 `.danger-action` 红色样式变体。

- **Persistent Storage Diagnostics Expanded / 持久化存储诊断增强**: The Settings "Persistent Storage" card now displays the real external state file size and the current large-file open warning threshold. Users can see why the large-file guard triggers before attempting to open the JSON file, instead of guessing or blindly tuning values.
  设置中的「持久化存储」卡片现在直接显示外部状态文件的真实大小，以及当前“大文件打开警告”阈值。用户在尝试打开 JSON 前就能知道为什么会触发保护，不必靠猜测或盲目调值。

- **State File Open Flow Hardened / 状态文件打开链路加固**: WebView click handling now normalizes delegated targets and returns explicit success/failure feedback for "Open File" and "Reveal". The open path prefers command-level `vscode.open` and falls back to editor APIs only when needed, improving compatibility with non-standard VS Code-like hosts.
  WebView 对「打开文件 / 定位文件」的点击处理现在会先归一化委托目标，并把成功/失败结果明确反馈回设置页。打开路径优先走命令级 `vscode.open`，仅在必要时回退到编辑器 API，从而提升对非标准 VS Code-like 宿主的兼容性。

- **Large State File Safety Guard / 大状态文件保护**: Opening the external state JSON now checks the real file size first. Files at or above `1 MB` trigger a warning dialog with three outcomes: open anyway, reveal in file manager instead, or cancel. This reduces the chance of users freezing the editor by opening a very large JSON blob directly.
  现在在打开外部状态 JSON 前会先检查真实文件大小。文件达到或超过 `1 MB` 时，会先弹出警告对话框，提供「仍然打开 / 改为定位 / 取消」三种结果，减少用户直接打开超大 JSON 导致编辑器卡死的概率。

### ⚡ Refactored / 重构

- **`makePanelPayload()` Helper / 面板参数构建统一化**: Extracted a `makePanelPayload()` helper in `extension.ts` that constructs the full `PanelPayload` from cached state. Replaced 7 inline payload object literals across `showMonitorPanel` / `updateMonitorPanel` call sites, eliminating parameter duplication and ensuring consistent data delivery. Also added `lastTrajectories` caching to avoid redundant RPC calls.
  在 `extension.ts` 中提取 `makePanelPayload()` 辅助函数，从缓存状态构建完整 `PanelPayload`。替换 7 处内联 payload 字面量，消除参数重复，确保数据传递一致性。同时新增 `lastTrajectories` 缓存避免冗余 RPC 调用。

- **`restoreDetailsState()` Extraction / `<details>` 状态恢复提取**: Extracted `<details>` open/closed state restoration into a reusable `restoreDetailsState()` function in `webview-script.ts`, called both on initial load and after each `updateTabs` incremental refresh. Eliminates the previous pattern of duplicating restoration logic in two places.
  将 `<details>` 展开/收起状态恢复提取为 `webview-script.ts` 中的可复用函数 `restoreDetailsState()`，在初始加载和每次 `updateTabs` 增量刷新后统一调用，消除两处重复的恢复逻辑。

- **`formatFileSize()` Unified / 字节格式化函数统一**: Merged duplicate `formatFileSize()` (webview-panel.ts) and `formatStorageBytes()` (webview-settings-tab.ts) into a single canonical export in `webview-helpers.ts`. Both consumers now import from the shared module.
  合并 `webview-panel.ts` 中的 `formatFileSize()` 和 `webview-settings-tab.ts` 中的 `formatStorageBytes()` 到 `webview-helpers.ts` 统一导出，消除重复定义。

- **`reportStateFileError()` Extraction / 状态文件错误处理提取**: Extracted repeated 4-line catch-block pattern into a dedicated `reportStateFileError()` helper in `webview-panel.ts`. Replaced 3 duplicate catch blocks with single-line calls.
  将重复的 4 行 catch 块模式提取为 `webview-panel.ts` 中的 `reportStateFileError()` 辅助函数，3 处重复 catch 块简化为单行调用。

### 🐛 Fixed / 修复

- **Tab Scroll Hint Disappearing After "Show Now" / 点击「立即显示」后提示框闪现即消**: Fixed a race condition where clicking "Show hint now" in Settings triggered a `setPanelPref` message round-trip. The backend responded with `panelPrefUpdated`, which called `updateTabOverflowHint()` — this re-checked overflow width and hid the hint if tabs didn't overflow at that moment. Fix: introduced `data-force-show` attribute mechanism. When user manually shows the hint, the attribute is set on `#tabScrollHint`, and `updateTabOverflowHint()` skips auto-hide when it detects this attribute. The attribute is only removed when user explicitly clicks the dismiss button.
  修复竞态条件：在设置中点击「立即显示一次提示」触发 `setPanelPref` 消息往返，后端回复 `panelPrefUpdated` 调用 `updateTabOverflowHint()` 重新检测溢出量——若此时标签栏未溢出则立即隐藏提示。修复：引入 `data-force-show` 属性机制。用户手动显示时设置该属性，`updateTabOverflowHint()` 检测到后跳过自动隐藏。仅在用户点击关闭按钮时移除该属性。

- **Settings Hint Badge Not Updating in Real-Time / 设置界面提示状态徽章未实时更新**: Fixed the "Panel Tips" section in Settings where the enabled/disabled badge did not react to the `panelPrefUpdated` message when toggling the hint from the hint bar itself. The `configSaved` feedback path now correctly maps `panelShowTabScrollHint` to its feedback element.
  修复设置中「界面提示」区域的启用/禁用徽章在从提示条本身切换时不随 `panelPrefUpdated` 消息更新的问题。`configSaved` 反馈路径现已正确映射 `panelShowTabScrollHint` 到其反馈元素。

- **Settings "Open File" Button Silent No-Op / 设置中“打开文件”按钮静默无反应**: Fixed the Settings "Open File" action silently doing nothing in some hosts. Root cause was a combination of brittle delegated click targeting inside the WebView and host-specific differences in editor-opening behavior. The button now reliably posts its message, reports action status back to the UI, and opens through a host-tolerant command-first path.
  修复某些宿主环境下设置页「打开文件」按钮点击后静默无反应的问题。根因是 WebView 内部委托点击目标匹配过于脆弱，再叠加不同宿主对编辑器打开行为的差异。现在按钮会稳定发出消息、把动作结果回传到界面，并通过更耐宿主差异的“命令优先”路径打开文件。


### 🗑 Removed / 移除

- **Dead Code Cleanup / 死代码清理**: Removed `countPbFiles()` function (file system scan no longer needed after stat card consolidation). Removed ~30 lines of orphaned toolbar note HTML template.
  移除 `countPbFiles()`（统计卡合并后不再需要文件系统扫描）。移除约 30 行工具栏说明残留 HTML 模板。

### Changed / 变更

- **Tab Bar Compacted / 标签栏紧凑化**: Reduced tab bar `gap` (6px→4px), `padding` (6px→4px), tab button `padding` (10px 16px→7px 12px), `font-size` (0.8em→0.76em), `gap` (6px→5px), and slider inset (6px→4px) to better accommodate 9 tabs within typical VS Code panel widths.
  缩减标签栏 `gap`（6→4px）、`padding`（6→4px）、按钮内距（10px 16px→7px 12px）、字号（0.8→0.76em）、图标间距（6→5px）和滑块内缩（6→4px），使 9 个标签在 VS Code 面板宽度内更紧凑地排列。

- **Session Catalog Tab Label Shortened / 标签文字缩短**: Tab button text changed from `Session Catalog / 会话目录` to `Sessions / 会话` for horizontal space savings.
  标签按钮文字从「Session Catalog / 会话目录」缩短为「Sessions / 会话」，节省水平空间。

### 📊 Stats / 统计

- **Files changed**: 11 (10 modified + 1 new)
- **TypeScript compile**: Zero errors
- **Vitest**: 12 files / 117 cases — all passing
- **New file**: `src/webview-chat-history-tab.ts` (484 lines)
- **Net addition**: ~1754 lines across styles, script logic, and tab content

### Contributors / 贡献者

- Thanks to [@NightMin2002](https://github.com/NightMin2002) for the Sessions tab, UI improvements, state file hardening, and extensive code deduplication ([PR #36](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/36)).
  感谢 [@NightMin2002](https://github.com/NightMin2002) 提交会话标签页、UI 改进、状态文件打开加固及大量代码去重（[PR #36](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/36)）。

## [1.14.2] - 2026-03-28

### ⚡ Refactored / 重构

- **PanelPayload Interface — Parameter Object Refactoring / PanelPayload 接口化 — 参数对象重构**: Replaced the 17-positional-parameter signatures of `showMonitorPanel()` and `updateMonitorPanel()` with a single `PanelPayload` object interface. All 9 call sites in `extension.ts` updated. Added `buildPanelPayload()` helper to construct payloads from cached state. Improves readability, type safety, and extensibility — new fields can be added without touching call sites.
  将 `showMonitorPanel()` 和 `updateMonitorPanel()` 的 17 个位置参数签名替换为单一 `PanelPayload` 对象接口。`extension.ts` 中全部 9 处调用点已更新。新增 `buildPanelPayload()` 辅助函数从缓存状态构建 payload。提升可读性、类型安全和可扩展性——新增字段无需修改调用点。

- **Event Delegation — Eliminate Re-binding / 事件委托 — 消灭重复绑定**: Migrated 5 categories of button event handlers (Copy JSON, Pricing Save/Reset, Clear Active Tracking, Privacy Toggle, Tab Switching) from individual `addEventListener` bindings to a single `document.body`-level click delegation handler using `closest()` matching. Completely eliminated the ~130-line re-binding block inside the `updateTabs` message handler. Body-level delegation survives `innerHTML` swaps during incremental updates, so `updateTabs` now only needs to restore DOM visual state (privacy mask, active classes) without re-attaching any event listeners.
  将 5 类按钮事件处理器（复制 JSON、价格保存/重置、清理活跃追踪、隐私切换、Tab 切换）从逐个 `addEventListener` 绑定迁移为单一 `document.body` 级 click 委托，使用 `closest()` 匹配。完全消除 `updateTabs` 消息处理器中 ~130 行的重新绑定代码。body 级委托不受增量更新时 `innerHTML` 替换的影响，`updateTabs` 现在只需恢复 DOM 视觉状态（隐私遮罩、active 类），无需重新绑定任何事件监听器。

- **Light Theme Tokenization / 亮色主题 Token 化**: Replaced 60+ hardcoded `rgba()` and hex color values in the `body.vscode-light` CSS overrides with 18 semantic CSS variables (`--lt-green`, `--lt-green-text`, `--lt-green-deep`, `--lt-amber`, `--lt-blue`, `--lt-red`, `--lt-orange`, `--lt-teal` and their text/deep variants). Future light-mode color adjustments can be made in one place (the variable declarations) rather than across 80+ individual CSS rules.
  将 `body.vscode-light` CSS 覆盖中 60+ 个硬编码 `rgba()` 和 hex 颜色值替换为 18 个语义 CSS 变量（`--lt-green`、`--lt-green-text`、`--lt-green-deep`、`--lt-amber`、`--lt-blue`、`--lt-red`、`--lt-orange`、`--lt-teal` 及其 text/deep 变体）。未来亮色模式配色调整只需修改变量声明处，无需逐条修改 80+ 条 CSS 规则。

- **CSS Deduplication — Profile Tab Redundancy Removal / CSS 去重 — Profile Tab 冗余清理**: Removed ~50 lines of duplicate CSS declarations in the Profile Tab region (`.credit-header`, `.credit-bar-wrap`, `.credit-bar`, `.feature-tag`, `.feature-tag.enabled`, `.default-model`, `.mime-count`) where identical selectors appeared twice — later declarations silently overriding earlier ones. Unique properties from the later block were merged back into the first definition.
  删除 Profile Tab 区域 ~50 行重复 CSS 声明（`.credit-header`、`.credit-bar-wrap`、`.credit-bar`、`.feature-tag`、`.feature-tag.enabled`、`.default-model`、`.mime-count`），这些选择器出现了两次，后者静默覆盖前者。后者中的独有属性已合并回首次定义处。

### 🐛 Fixed / 修复

- **`::selection` Missing `color` Declaration / `::selection` 缺少 `color` 声明**: Added `color: var(--vscode-editor-selectionForeground, #fff)` to the global `::selection` rule. Previously only `background` was set, which could result in invisible selected text on certain VS Code themes where the selection background color is close to the default text color.
  为全局 `::selection` 规则补充 `color: var(--vscode-editor-selectionForeground, #fff)`。此前仅设置了 `background`，在某些 VS Code 主题下选中文本背景色接近默认文字色时，可能导致选中文本不可见。

- **Tab Slider Position Drift After Incremental Update / 增量更新后 Tab 滑块位置偏移**: Added `updateTabSlider()` call at the end of the `updateTabs` message handler. Previously, after `innerHTML` replacement changed tab button text width (e.g., due to language differences or dynamic content), the capsule slider position was not recalculated, causing it to drift from the active tab.
  在 `updateTabs` 消息处理末尾追加 `updateTabSlider()` 调用。此前 `innerHTML` 替换改变 tab 按钮文字宽度后（如语言差异或动态内容），胶囊滑块位置未重新计算，导致偏移。

### 📊 Stats / 统计

- **Net reduction**: ~230 lines removed across 4 files
- **TypeScript compile**: Zero errors
- **Vitest**: 12 files / 117 cases — all passing
- **Visual regression**: None — zero UI/UX changes

### Contributors / 贡献者

- Thanks to [@NightMin2002](https://github.com/NightMin2002) for the bug fix and code quality refactors ([PR #35](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/35)).
  感谢 [@NightMin2002](https://github.com/NightMin2002) 提交 Bug 修复和代码质量重构（[PR #35](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/35)）。

## [1.14.1] - 2026-03-28

### 🐛 Fixed / 修复

- **GM Data Persists After Quota Reset (Empty Cache Race) / 额度重置后 GM 数据残留（空缓存竞态）**: Fixed a critical data persistence bug where Gemini model statistics (call counts, tokens, credits, cards) remained visible in the UI after a quota reset. Root cause: `serialize()` strips `calls[]` to save space, so after an extension restart, `_cache.calls` is empty. When `onQuotaReset` fired before `fetchAll()` repopulated the cache, the per-call `_archivedCallIds` mechanism had nothing to archive — and when `fetchAll()` later returned old calls from the API, they passed through unfiltered. Fix: replaced the permanent model-level blacklist (`_archivedModelIds: Set<string>`) with a **timestamp-based cutoff mechanism** (`_archivedModelCutoffs: Map<string, string>`). `reset()` now records `new Date().toISOString()` as the cutoff for each resetting model. `_buildSummary()` compares each call's `createdAt` against its model's cutoff — calls created at or before the cutoff are filtered out, while new calls in subsequent quota cycles pass through normally. Cutoffs survive extension restarts via `serialize()`/`restore()`. Calls with missing or unparseable `createdAt` are treated as stale and filtered by default.
  修复额度重置后 Gemini 模型统计数据（调用次数、token、积分、卡片）未清零的严重 BUG。根因：`serialize()` 为节省空间会剥离 `calls[]`，扩展重启后 `_cache.calls` 为空。当 `onQuotaReset` 在 `fetchAll()` 回填缓存之前触发时，基于 callId 的归档机制无数据可归档——随后 `fetchAll()` 从 API 拿回旧调用时，它们会绕过过滤全量显示。修复：将永久模型级黑名单（`_archivedModelIds: Set<string>`）替换为**时间戳截止线机制**（`_archivedModelCutoffs: Map<string, string>`）。`reset()` 为每个重置模型记录 `new Date().toISOString()` 作为截止线。`_buildSummary()` 将每个调用的 `createdAt` 与其模型的截止线比较——截止线之前（含）的调用被过滤，新周期的新调用正常通过。截止线通过 `serialize()`/`restore()` 跨重启持久化。`createdAt` 缺失或无法解析的调用默认视为旧调用并过滤。

## [1.14.0] - 2026-03-28

### 🐛 Fixed / 修复

- **Workspace ID Mismatch for CJK (Chinese/Japanese/Korean) Folder Names / 中日韩文件夹名的工作区 ID 不匹配**: Fixed a critical bug where workspaces with non-ASCII folder names (e.g., `简历投递`, `テスト`) could never discover the Language Server, permanently showing "LS not found". Root cause: when percent-encoded CJK characters appear in the URI (e.g., `%E7%AE%80`), the directory separator `/` and the percent sign `%` are both replaced by `_`, producing adjacent double underscores (`__E7`). The Language Server collapses `__` → `_` on all platforms, but the plugin only performed this collapse on Windows/WSL, causing a permanent `workspace_id` mismatch on macOS and Linux. Fix: moved the `/__+/g` → `_` collapse out of the Windows-only branch so it executes on all platforms, exactly mirroring the LS behavior.
  修复严重 Bug：工作区文件夹名包含中日韩字符（如 `简历投递`、`テスト`）时，插件始终无法发现语言服务器，永久显示"LS not found"。根因：URI 中的 CJK 百分号编码（如 `%E7%AE%80`）在目录边界 `/%E7` 处，`/` 和 `%` 各自被替换为 `_`，产生相邻双下划线 `__E7`。语言服务器在所有平台都会折叠 `__` → `_`，但插件仅在 Windows/WSL 执行此折叠，导致 macOS 和 Linux 上 `workspace_id` 永久不匹配。修复：将 `/__+/g` → `_` 折叠从 Windows 专属分支移出，改为全平台执行，精确镜像 LS 行为。

### ✅ Tests / 测试

- Added 3 new `buildExpectedWorkspaceId()` tests in `discovery.test.ts`: Chinese folder names (`%E7%AE%80%E5%8E%86%E6%8A%95%E9%80%92`), mixed space + CJK paths (`linux%20do/%E7%AE%80%E5%8E%86`), and Japanese folder names (`%E3%83%86%E3%82%B9%E3%83%88`). All 25 discovery tests pass.
  在 `discovery.test.ts` 中新增 3 个 `buildExpectedWorkspaceId()` 测试：中文文件夹名、空格 + 中文混合路径、日文文件夹名。全部 25 个 discovery 测试通过。

## [1.13.91] - 2026-03-27

### 🐛 Fixed / 修复

- **GM Archive Resurrection / GM 归档后旧调用复活**: Fixed a quota-cycle bug where GM calls archived during a reset could reappear in the next poll if the same historical invocation came back with a different `executionId`. GM reset now keeps both the original `executionId` marker and a stable archive key built from step indices, model identity, and call timestamp, so old calls no longer leak back into `GM 数据`、`成本`、`模型`、`监控` after archive.
  修复 GM 归档后的“旧调用复活”问题。旧逻辑只靠 `executionId` 记录已归档调用，如果同一条历史调用下一轮被重新抓到但换了 `executionId`，它就会重新混进当前周期，导致 `GM 数据`、`成本`、`模型`、`监控` 看起来都没归零。现在归档过滤同时记录原始 `executionId` 和一份稳定归档键（步序号 + 模型身份 + 调用时间），旧调用不会再漏回当前周期。

- **Monitor GM Fallback No Longer Rehydrates Archived Data / 监控页不再用旧快照顶回已归档 GM 数据**: Tightened the Monitor tab fallback path so once live `gmSummary` exists, it no longer mixes in stale `monitor-store` GM conversation snapshots for the current cycle. This prevents post-reset monitor cards from being repopulated by historical per-conversation GM data.
  收紧了 `监控` 页的 GM fallback 逻辑：只要 live `gmSummary` 已经存在，就不再把 `monitor-store` 里的旧 GM 会话快照混进当前周期。这样额度归档后，监控页不会再被历史快照“顶回去”。

- **Calendar Import Backfill Completeness / 日历历史回填不完整**: Fixed `DailyStore.importArchives()` so when it encounters an existing cycle, it now backfills the missing fields instead of only patching `modelStats`. Older calendar entries can now补齐 `triggeredBy`、`gmTotalCalls`、`gmTotalCredits`、`gmTotalTokens`、`gmRetry*`、`estimatedCost`、`gmModelStats`，避免出现“活动统计有了，但 GM/费用/触发来源缺半边”的日历脏数据。
  修复 `DailyStore.importArchives()` 只补 `modelStats` 不补其他字段的问题。现在命中旧 cycle 后，会一并回填 `triggeredBy`、`gmTotalCalls`、`gmTotalCredits`、`gmTotalTokens`、`gmRetry*`、`estimatedCost`、`gmModelStats`，避免旧日历记录长期缺 GM / 费用 / 触发来源。

- **Calendar Cache Hit Rate Weighting / 日历缓存命中率加权偏高**: Fixed the calendar summary's GM cache-hit aggregation so `0%` hit cycles are no longer dropped from the denominator. Cache hit rates are now weighted by actual call count even when a cycle had zero cache hits, preventing the daily merged cache rate from being systematically inflated.
  修复日历里 GM 缓存命中率的加权错误。旧逻辑会把 `0%` 命中的周期直接跳过，导致日级汇总缓存命中率被系统性抬高。现在只要该周期有调用，就会按真实 `calls` 参与加权，`0%` 也会计入分母。

- **Dev Reset Simulation Now Clears Activity for Real / 模拟额度重置现在会真正清空 Activity 当前周期**: The dev reset button previously passed a fake model scope into `activityTracker.archiveAndReset()`, which meant GM/Cost/Model panes reset while `GM 数据` 里的 Activity 统计还残留。 The simulation path now performs a real global Activity archive/reset before rebuilding GM summaries, so the test result matches actual quota-cycle behavior.
  修复“模拟额度重置”按钮只重置 GM、不真正清空 Activity 当前周期的问题。旧实现给 `activityTracker.archiveAndReset()` 传了假的模型范围，导致 `GM 数据` 页里仍残留旧的推理 / 工具 / 步数统计。现在模拟路径会先做真正的全局 Activity 归档与清空，再重建 GM 摘要，测试结果终于和真实额度归档一致。

- **Gemini Recent Activity Duplicate / Replacement Fix / Gemini 最近操作重复与串行替换修复**: Fixed a timeline bug that was most visible on Gemini Pro conversations, where user messages could appear twice, earlier AI replies could be repeated, or GM exact data could make a user row look like it had been "replaced". The tracker no longer treats `stepIndex` as the only stable identity for recent-step deduplication. Real step rows now carry a stable fingerprint built from conversation, step type, and creation time, so recent activity remains consistent even when the visible steps window shifts.
  修复 Gemini Pro 对话里“最近操作”出现用户消息重复、AI 回复重复、甚至用户行看起来像被替换的问题。时间线现在不再把 `stepIndex` 当成最近步骤去重的唯一身份，而是给真实 step 行增加由对话、步骤类型和创建时间组成的稳定指纹。这样即使可见步骤窗口发生重映射，最近操作也不会再把同一条消息重复灌进去，或把不同步骤错误地贴到同一个编号上。

- **Startup Timeline Self-Healing / 启动时自动清洗历史脏时间线**: Added a startup repair pass for persisted recent activity state. When the extension restores old timeline data containing duplicated step rows or user rows polluted by GM metadata, it now compacts and sanitizes that state immediately and writes the cleaned result back to persistence, so users do not need to wait for later polls to gradually self-heal stale duplicates.
  新增启动时的历史时间线自愈。扩展恢复旧的最近操作状态时，如果发现持久化里已经存在重复 step 行，或者用户行被 GM 元数据污染，现在会立即完成压缩清洗并把修正后的结果回写到持久化状态里，不需要再等后续轮询慢慢自愈。

### Changed / 变更

- **Reset Test Tools Are Now Reversible / 重置测试工具支持回滚**: The Settings tab's debug tools now revolve around a single safe flow: `模拟额度重置` captures a snapshot first, performs the reset simulation, and exposes a shared `恢复快照` button to roll Activity / GM / Calendar back to the pre-test state in the same extension session.
  设置页里的调试工具现在统一走“先抓快照、后测试、可回滚”的安全流程。`模拟额度重置` 会先保存一份快照，再执行模拟归档；随后可通过同一区块里的 `恢复快照`，把 Activity / GM / Calendar 一并回滚到测试前状态。

- **Settings Tab Simplified / 设置页继续做减法**: Removed `活动设置` and `历史设置` from the Settings tab, and also removed the unreliable `初始化 GM 数据` test entry. The debug area now keeps only the reset simulation + restore pair, reducing confusion and lowering the chance of users accidentally mutating internal counters in unsupported ways.
  继续精简 `设置` 页：移除了 `活动设置`、`历史设置` 两整块 UI，也删掉了不稳定的 `初始化 GM 数据` 测试入口。现在调试区只保留“模拟额度重置 + 恢复快照”这一组，减少误操作和无效入口。

### ✅ Tests / 测试

- Added a new `daily-store.test.ts` to lock the calendar import/backfill behavior and ensure old cycles can recover missing GM and cost fields.
  新增 `daily-store.test.ts`，锁定日历历史导入与回填行为，确保旧 cycle 能正确补回缺失的 GM / 成本字段。

- Expanded `gm-tracker.test.ts` with a regression case covering archived GM calls being refetched under a different `executionId`, ensuring they stay hidden after reset.
  扩展 `gm-tracker.test.ts`，新增“同一条历史 GM 调用换了 `executionId` 再次被抓回”这一回归用例，确保归档后的旧调用不会再复活。

- Expanded `activity-tracker.test.ts` with Gemini-specific timeline regressions covering unstable `stepIndex` remapping, user-row GM pollution, and persisted duplicate cleanup on restore.
  扩展 `activity-tracker.test.ts`，新增 Gemini 时间线回归用例，覆盖 `stepIndex` 重映射导致的重复、用户行被 GM 数据污染，以及恢复旧状态时自动清理历史重复时间线。

## [1.13.9] - 2026-03-27

### 🐛 Fixed / 修复

- **Quota Pool Representative Stability / 额度池代表稳定性**: Fixed a pool-dedup edge case where an already-tracking representative model could be replaced by another member of the same shared `resetTime` pool on a later poll. Once replaced, the old representative stopped receiving cycle-end checks, so a session could remain stuck in "tracking" even after its `cycleResetTime` had already passed. Pool selection now prefers members that are already actively tracking, ensuring reset archival still fires on time.
  修复共享 `resetTime` 额度池中的代表模型切换问题：旧逻辑会在后续轮询中让同池其他成员抢走代表位，导致已经处于 tracking 的旧代表不再执行周期结束判定，进而出现 `cycleResetTime` 已经过了却仍卡在“追踪中”的情况。现在额度池会优先保留已经处于活跃追踪的成员作为代表，确保到期后仍能正常归档。

- **Quota Active-Session Sanitization / 额度活跃会话自愈**: Hardened restore and tracking-start logic against dirty persisted sessions. The tracker now clamps future `startTime` values, drops future/invalid snapshots, re-sorts restored snapshots, and recomputes elapsed durations so corrupted sessions no longer render impossible timelines such as `0s` duration with older snapshots beneath them.
  强化额度活跃会话的恢复与建档自愈逻辑。追踪器现在会钳制未来 `startTime`、丢弃未来或无效快照、重新排序恢复出来的快照，并重算持续时间，避免脏状态继续渲染出类似“顶部 0s、下面却挂着更早快照”的不可能时间线。

- **Explicit Quota-Pool Mapping / 显式额度池映射**: Replaced the old “same resetTime means same pool” assumption with explicit known pool rules. Gemini Pro High/Low now share one pool, Gemini Flash is tracked independently, and Claude Sonnet / Claude Opus / GPT-OSS remain in the same shared pool. This prevents independent models that happen to refresh at the same moment from being incorrectly archived together.
  用显式已知池规则替代了旧的“`resetTime` 相同就视为同池”的假设。现在 Gemini Pro High/Low 共池，Gemini Flash 独立追踪，Claude Sonnet / Claude Opus / GPT-OSS 继续共用同一池。这样就不会再把“只是恰好同一时刻刷新”的独立模型误归档到一起。

- **Targeted GM Residue Repair / 定向 GM 残留修复**: Startup-time GM repair is now limited to clearly provable historical contamination only. The extension only prunes GM calls when old quota history explicitly shows a session’s recorded `poolModels` contained models that do not belong to that model’s real pool, avoiding accidental removal of valid current-cycle counts before archive.
  启动时的 GM 修理逻辑已收窄为“仅处理有明确证据的历史污染”。只有当旧 quota 历史明确记录某条 session 的 `poolModels` 混入了不属于该真实额度池的模型时，扩展才会剪掉对应的旧 GM 调用，避免在归档前误清正常的当前周期计数。

### ✅ Tests / 测试

- Expanded `quota-tracker.test.ts` again to cover shared-pool representative stability and dirty active-session sanitization, including the case where a previously tracking pool member must remain the representative so `resetTime`-based archival still triggers correctly.
  继续扩展 `quota-tracker.test.ts`，覆盖共享额度池代表稳定性和脏 active session 自愈，特别是“已在 tracking 的池成员必须继续保留代表位，才能正确触发基于 `resetTime` 的归档”这一场景。

- Added pool-regression coverage so Gemini Flash and Gemini Pro remain separate even when their `resetTime` happens to be identical, and expanded GM tracker tests to verify only historically contaminated residual calls are repaired during startup.
  新增额度池回归测试，确保 Gemini Flash 与 Gemini Pro 即使 `resetTime` 完全相同也仍然分池；同时扩展 GM Tracker 测试，验证启动时只会修理历史污染留下的残留调用，不会误删当前周期的正常计数。

### ✨ Added / 新增

- **Model Tab + Persistent Model DNA / 模型标签页与持久化模型 DNA**: Added a dedicated `Models / 模型` tab to centralize model-related information. Personal model quota, default model, and GM-derived model DNA are now grouped together instead of being scattered across `Profile` and `Pricing`. Model DNA is now persisted independently from quota-cycle archives: static fields such as `responseModel`, provider, completion config, tool count, prompt sections, and system-prompt availability remain visible after archive, while current-cycle counters like calls, steps, credits, retries, and errors still reset normally with the quota cycle.
  新增独立的 `模型` 标签页，把模型相关信息集中起来展示。个人模型配额、默认模型和 GM 推导出的模型 DNA 不再分散在 `个人` 和 `价格` 页面里。模型 DNA 现在也会独立持久化：`responseModel`、提供商、completion config、工具数、prompt 分段、是否有 system prompt 这类静态信息在归档后仍然保留；而调用数、步骤数、积分、重试、错误等当前周期动态值仍然会随着额度归档正常清零。

- **Archive / GM Troubleshooting Map / 归档与 GM 排障地图文档**: Added a new document `docs/archive_gm_troubleshooting.md` to explain archive triggers, GM cycle boundaries, per-page data scope differences, related persisted state keys, and a symptom-to-module troubleshooting map for faster diagnosis of quota and GM issues.
  新增排障文档 `docs/archive_gm_troubleshooting.md`，专门说明归档触发链路、GM 当前周期边界、各页面口径差异、相关持久化键以及“出现什么现象该优先查哪个模块”的排障地图，方便后续快速定位额度和 GM 相关问题。

### Changed / 变更

- **Tab Order and Naming Cleanup / 标签页顺序与命名整理**: Reordered the main panel tabs to match daily usage priority: `Monitor → GM Data → Cost → Models → Quota Tracking → Calendar → Profile → Settings`. Renamed `Pricing / 价格` to `Cost / 成本` to better reflect that the page includes both estimation and editable pricing, and renamed `Quota / 额度` to `Quota Tracking / 额度追踪` to distinguish it from the current model quota cards now shown in the `Models` tab.
  重新整理主面板的标签页顺序，按日常使用频率调整为：`监控 → GM 数据 → 成本 → 模型 → 额度追踪 → 日历 → 个人 → 设置`。同时把 `价格` 改名为 `成本`，更贴合“费用估算 + 单价编辑”这页的实际内容；把 `额度` 改名为 `额度追踪`，避免与 `模型` 页里展示的当前模型配额卡片混淆。

- **Models Tab UI Cleanup / 模型页界面收口**: Simplified the new `Models` tab so it reads like product UI instead of a diagnostics console. Model quota cards now focus on quota and reset timing only, while MIME capability evidence was moved into the `Model Info / 模型信息` cards as expandable details. `Model DNA / 模型 DNA` was renamed to `Model Info / 模型信息`, the dense chip-style metadata strip was removed, raw model IDs were removed from quota cards, and low-value fields were collapsed into a `Technical Params / 技术参数` details section.
  继续收口新的 `模型` 标签页，让它更像产品界面而不是调试面板。模型配额卡片现在只关注额度和重置时间；MIME 能力证明已移到 `模型信息` 卡里，并通过可展开明细展示。`模型 DNA` 更名为 `模型信息`，移除了那排密集的气泡元数据，模型配额卡也不再展示原始模型 ID，低价值技术参数统一收进 `技术参数` 折叠区。

### 🐛 Fixed / 修复

- **Checkpoint Ghost Models Removed from GM Data Surface / GM 数据页不再暴露 CHECKPOINT 幽灵模型卡片**: Removed the `Sub-Agent Tokens / 子智能体消耗` card group from the GM Data tab. Those cards were primarily surfacing internal checkpoint-related models such as `MODEL_PLACEHOLDER_M50` and `MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE`, which are useful for low-level diagnostics but confusing in the main UI because they look like normal user-facing models and can be mistaken for archive residue or quota bugs.
  从 GM 数据页移除了 `子智能体消耗` 卡片组。那组卡片主要暴露的是 `MODEL_PLACEHOLDER_M50`、`MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE` 这类 CHECKPOINT 内部模型；它们适合低层排障，不适合直接作为主界面的用户可见模型卡展示，否则很容易被误解成正常模型调用、归档残留或额度异常。

- **Model Info Details Stay Open Across Auto-Refresh / 模型信息折叠项不再因自动刷新收起**: Added stable detail IDs for the `MIME Types` and `Technical Params` sections so WebView incremental refresh can restore their expanded state correctly instead of collapsing them after every `updateTabs` render.
  给 `MIME 类型` 和 `技术参数` 两个折叠区补上了稳定的 detail ID。这样 WebView 在 `updateTabs` 增量刷新后可以正确恢复展开状态，不会再每次自动刷新都把它们收起来。

- **Duplicate Model Cards Merged by Stable DNA Key / 模型信息重复卡片归并**: Tightened model-DNA key normalization so known models are keyed by stable internal model identity first, rather than allowing history to keep separate entries for display name, placeholder ID, and `responseModel`. This prevents the `Models` tab from showing duplicated “current + cached” cards for the same model after restore.
  收紧了模型 DNA 的 key 归一化逻辑。已知模型现在优先按稳定内部模型身份归并，不再让历史状态同时保留显示名、占位 ID 和 `responseModel` 三套 key。这样恢复状态后，`模型` 页就不会再把同一模型拆成“当前 + 已缓存”两张重复卡片。

### ✅ Tests / 测试

- Added `model-dna-store.test.ts` to lock the new persistence semantics: model DNA remains available after archive even when the current-cycle GM summary becomes empty, while the live counters still follow the active quota cycle.
  新增 `model-dna-store.test.ts`，锁定新的持久化语义：即使归档后当前周期 GM 汇总已经为空，模型 DNA 仍然保留；而实时计数继续跟随当前额度周期。

### Changed / 变更

- **Monitor Tab Upgraded from Session View to Overview Dashboard / 监控页从会话页升级为总览仪表盘**: Reworked the `Monitor / 监控` tab into a real overview surface instead of a quota-only landing page. The top section now combines four concise summaries: model quota health, GM totals, cost snapshot, and quota-tracking status, while the current session and other-session sections remain below. This makes the first tab answer the core questions immediately: "what am I using now, how much have I called, how much did it cost, and which quotas are still active?"
  将 `监控` 页从“只看配额和当前会话”的入口重组为真正的总览仪表盘。顶部现在集中展示模型配额、GM 总览、成本快照和额度追踪状态，下面再接当前会话与其他会话。这样首页就能直接回答最关键的几个问题：现在在用什么、这一周期调用了多少、花了多少、哪些额度还在追踪。

- **Quota Overview Simplified / 配额概览改成关键信息首页卡**: Removed the old `Details / 详情` 跳转按钮 and replaced the previous one-line quota pills with a denser quota-health card. The monitor page now shows all visible models directly, highlights the current model, lowest remaining model, and nearest reset, and keeps each model's reset countdown inside the card instead of pushing the user elsewhere for basic quota awareness.
  移除了旧的 `详情` 跳转按钮，把原来一排轻量 pill 的配额区改成更适合首页的关键信息卡。监控页现在会直接展示全部模型，突出当前模型、最低剩余额度模型和最近重置模型，并把每个模型自己的重置倒计时直接放进卡片里，不再要求用户为了看基础配额信息反复跳页。

- **Mini GM Summary + Dense Model Call Grid / GM 总览补充模型调用分布**: Added a compact GM overview card with calls, input, output, thinking, cache hit rate, and average TTFT, then filled the previously empty lower area with a dense top-4 model call grid. Each mini card now shows the model name, call count, and call-share percentage so the monitor page exposes useful GM trends without requiring users to jump into the full `GM 数据` tab for every glance.
  新增 GM 总览卡，集中显示调用、输入、输出、思考、缓存命中率和平均 TTFT；同时把原来偏空的下半区补成前四模型调用分布。每个小卡会展示模型名、调用次数和调用占比，让 `监控` 页也能承担 GM 趋势总览，而不是每次都要切去完整的 `GM 数据` 页。

- **Cost Snapshot Now Uses Total-Cost Share / 成本速览改成按总成本占比展示**: The cost list in the monitor tab no longer uses a "relative to the most expensive model" progress bar, which looked visually full even when the real share was much smaller. Bars now represent each model's share of the total cycle cost, and each row shows the model's call count, total-cost percentage, and final USD estimate. This makes the mini cost panel behave like a real bill summary rather than an ambiguous ranking strip.
  监控页里的成本列表不再使用“相对最高成本模型”的进度条，那种条宽会让用户误以为某个模型几乎占满总成本。现在每条进度条都表示“占本周期总成本的比例”，并在同一行直接展示调用次数、成本占比和美元估值，让这块更像真正的账单摘要，而不是语义模糊的排行榜。

- **Quota Tracking Snapshot Redesigned / 追踪快照重做为全宽状态卡**: The quota-tracking summary is no longer reduced to a single "lowest remaining" number. It has been redesigned as a full-width active-tracking card that lists each currently tracked model with status, remaining percentage, elapsed tracking time, reset countdown, and absolute reset time. This makes the monitor page much more useful for judging whether tracking is alive and whether archive timing still looks sane.
  `追踪快照` 不再只剩一个“最低剩余比例”数字，而是重做成一张全宽的活跃状态卡。现在它会列出每个正在追踪的模型，包含状态、剩余百分比、已追踪时长、重置倒计时和绝对重置时间，更适合在首页判断追踪系统是否在正常工作、归档节奏是否合理。

## [1.13.8] - 2026-03-26

### ✨ Added / 新增

- **Sticky TopBar — Fixed Navigation & Info Chips / 固定顶部栏 — 导航与信息容器化**: Consolidated header, three information banners (GitHub, multi-window notice, data disclaimer), and the capsule tab bar into a single `position: sticky` top container (`.panel-topbar`). The tab bar is now always visible during scrolling, enabling instant tab switching at any scroll depth. Fixed-area vertical footprint reduced from ~172px to ~92px (−47%).
  将标题栏、三个信息横幅（GitHub、多窗口提示、数据声明）和胶囊 Tab 栏合并进一个 `position: sticky` 的固定顶部容器（`.panel-topbar`）。Tab 栏在滚动时始终可见，任意深度均可即时切换标签。固定区垂直占用从 ~172px 降至 ~92px（−47%）。

- **Info Chips with Dropdown Panels / 信息胶囊与下拉面板**: Three banners compressed into compact chip buttons (`[GitHub ↗]` `[⚠ 提示]` `[ℹ 声明]`). Clicking a chip toggles its dropdown panel with mutually exclusive behavior (opening one auto-closes others). Expanded state persisted via `vscode.setState()` to survive auto-refresh and tab switches.
  三个占位横幅压缩为水平排列的信息胶囊按钮。点击展开/收起对应下拉面板，互斥逻辑确保同时只展开一个。展开状态通过 `vscode.setState()` 持久化，自动刷新和标签切换都不丢失。

- **Frosted Glass & Scroll Shadow / 毛玻璃与滚动阴影**: TopBar background uses `backdrop-filter: blur(16px)` with 92% opacity for frosted glass translucency. A subtle bottom shadow (`.scrolled` class) appears when `scrollY > 8px`, reinforcing the visual separation between fixed header and scrolling content.
  顶部栏背景使用 `backdrop-filter: blur(16px)` + 92% 透明度实现毛玻璃质感。滚动超过 8px 时底部出现柔和阴影（`.scrolled` 类），增强固定栏与滚动内容的视觉层级。

### 🐛 Fixed / 修复


- **Quota Tracker No Longer Assumes Another Pool's Window / 额度追踪不再误借别的池周期**: Removed the old "borrow the max `timeToReset` across all 100% models" behavior when backdating tracking start time. This could incorrectly project a short-window model or pool onto a different provider's longer window. `quota-tracker.ts` now only trusts the same model/pool's previously learned full-window duration (`knownWindowMs`), and otherwise falls back to conservative official `resetTime` observation instead of inventing a 5-hour-style start point.
  移除旧的“拿所有 100% 模型里最大的 `timeToReset` 来回推起点”的行为。旧逻辑会把别的 provider / 别的额度池的周期误套到当前模型上。现在 `quota-tracker.ts` 只使用同模型 / 同池已学到的完整窗口长度（`knownWindowMs`）；若没有可靠窗口，则保守依赖官方 `resetTime` 观测，不再伪造类似固定 5 小时的起点。

- **0% Rebound Handling / 0% 回弹处理**: A session that reaches `0%` is no longer locked into a stale completed state. If the service later reports quota rising again (for example `0% → 20%`) before the quota cycle truly ends, the tracker now clears the completed marker and resumes active tracking instead of splitting or corrupting the session.
  达到 `0%` 的会话不再被永久锁死在已完成状态。如果服务端在额度周期真正结束前又返回更高额度（例如 `0% → 20%`），追踪器现在会清除 completed 标记并恢复活跃追踪，避免会话拆裂或统计损坏。

- **Monitor Lifetime Call Counter Survives Rewind / Monitor 累计调用数不再随回退倒退**: Added per-conversation `lifetimeCalls` to GM conversation data and surfaced it in the Monitor tab. The current branch's call count may still shrink after rewind, but the new lifetime counter preserves cumulative usage history so users can distinguish "current visible calls" from "all calls ever made in this conversation".
  为 GM 对话数据新增 `lifetimeCalls`，并在 Monitor 标签页中展示。回退后当前分支调用数仍可能变少，但新增的累计调用数会保留整个对话历史中的总调用量，让用户能够区分“当前可见调用”和“历史累计调用”。

- **Reset Time Display Now Includes Date Context / 重置时间显示补上日期语义**: Reset UI no longer renders long-window resets as a misleading bare clock like `09:05`. Status bar, Profile, and Quota Tracking views now format reset information as countdown plus local date/time, e.g. `1d19h (03/28 09:05)`, making long rolling windows immediately understandable.
  重置时间显示不再把长周期重置渲染成容易误解的裸时分，例如 `09:05`。状态栏、Profile 和 Quota Tracking 现在统一显示为“倒计时 + 本地日期时间”，例如 `1d19h (03/28 09:05)`，长滚动窗口的语义更直观。

- **Recent Activity Late-Fill Recovery / 最近操作补票恢复**: Fixed a timeline gap where some models could surface a `PLANNER_RESPONSE` step before its final `response/modifiedResponse` text was filled in. The old tracker advanced `processedIndex` immediately, skipped the empty step, and never revisited it if `stepCount` stayed unchanged, causing user anchors to appear without the matching AI reply. `activity-tracker.ts` now keeps a short-lived pending set for empty planner steps, re-scans the visible tail even when `stepCount` does not grow, and repairs late-filled responses in place. This is model-agnostic and applies to any provider that emits placeholder planner steps first, although it was most visible on Gemini Pro conversations.
  修复“最近操作”时间线漏记问题：某些模型会先暴露 `PLANNER_RESPONSE` 步骤，再晚一点补上最终 `response/modifiedResponse` 文本。旧逻辑会立刻推进 `processedIndex`，把这个空步骤跳过；如果之后 `stepCount` 没变化，就永远不会回头补，结果表现为用户锚点已经出现，但对应 AI 回复缺失。现在 `activity-tracker.ts` 会为这类空 planner step 维护一个短生命周期的待补集合，并在 `stepCount` 不增长时也重扫可见尾部，把后补完成的回复原位修复。该修复是模型无关的，适用于任何先发占位 planner step、后补正文的 provider，只是此前在 Gemini Pro 对话里最明显。

- **Deterministic Recent-Activity Ordering / 最近操作确定性排序**: Added a render-time fallback sort in `activity-panel.ts` using `timestamp → stepIndex → source` so restored state, GM enrichment, and late repairs cannot accidentally shuffle the timeline order. The view remains a debugging-oriented execution timeline, but row order is now stable even when events are patched after the first render.
  在 `activity-panel.ts` 中新增渲染前兜底排序，按 `timestamp → stepIndex → source` 做确定性排序。这样即使遇到持久化恢复、GM 富化或后补修复，时间线也不会因为事件晚到而发生偶发乱序。视图仍然保持调试型执行时间线语义，但顺序更稳定。

- **Recent Activity Stale-Row Cleanup / 最近操作失效旧行清理**: Fixed another timeline corruption case where a later poll could insert internal non-rendered steps (such as image-generation or ephemeral system steps) before a final planner response, shifting the visible step numbers. The old repair logic added the new rows but failed to delete the obsolete reasoning row that previously occupied that `stepIndex`, making Claude conversations appear to "send the same AI message twice". `activity-tracker.ts` now removes stale `step` events whenever a tail re-scan proves that a given `stepIndex` now belongs to a non-rendered internal step. This is the same model-agnostic repair path used for step reordering, not a Claude-only special case.
  修复另一种“最近操作”时间线损坏场景：后续轮询可能会在最终 planner response 之前插入图片生成或系统瞬时消息等内部步骤，导致可见 `stepIndex` 重新排列。旧的修复逻辑只会补入新行，却不会删掉原本占据该 `stepIndex` 的旧推理行，于是 Claude 对话里会看起来像“同一句 AI 回复发了两次”。现在 `activity-tracker.ts` 在尾部重扫时，如果确认某个 `stepIndex` 现在属于不该渲染的内部步骤，就会主动移除对应的失效 `step` 事件。该修复走的是同一套模型无关的 step 重排修复路径，不是只对 Claude 特判。

- **Cross-Language Model Bucket Merge / 跨语言模型桶合并**: Fixed a persistence bug where Activity and GM summaries used localized display labels as internal keys. If stats were saved in English and later restored in Chinese (or vice versa), the same model could split into parallel buckets such as `Gemini 3.1 Pro (High)` and `Gemini 3.1 Pro (强)`, causing duplicate model cards and incomplete per-pool archival on quota reset. The tracker now normalizes `modelId / English label / Chinese label / bilingual label` to one canonical current-language display name before aggregation, restore, cache reuse, and archive filtering.
  修复 Activity / GM 汇总把本地化显示名直接当内部 key 的持久化问题。如果一段统计在英文模式保存、随后在中文模式恢复（或反之），同一模型会被拆成并行桶，例如 `Gemini 3.1 Pro (High)` 和 `Gemini 3.1 Pro (强)`，表现为模型卡片重复、额度重置时只归档其中一份。现在追踪器会在聚合、恢复、缓存复用和归档过滤前，把 `modelId / 英文名 / 中文名 / 双语名` 统一归一到当前语言下的唯一显示名。

### ✅ Tests / 测试

- Added `reset-time.test.ts` to lock the new reset-time formatting behavior and expanded `quota-tracker.test.ts` to cover `0%` completion persistence, genuine reset archival, and rebound recovery.
  新增 `reset-time.test.ts` 锁定新的重置时间格式化行为，并扩展 `quota-tracker.test.ts`，覆盖 `0%` 完成态保持、真实 reset 归档，以及额度回弹恢复追踪。

- Added `activity-tracker.test.ts` coverage for late-filled planner responses: one case verifies that an empty planner step is repaired when the same `stepIndex` later gains a real response without `stepCount` growth, and another verifies that short restored conversations self-heal on the next poll.
  新增 `activity-tracker.test.ts`，覆盖延迟补全文本的 planner response：一条用例验证同一 `stepIndex` 在 `stepCount` 不增长的情况下后补正文时可被修复，另一条验证短对话在恢复持久化状态后会于下一轮轮询自动自愈。

- Expanded `activity-tracker.test.ts` again to cover step-index shifts caused by later insertion of internal non-rendered steps. The test asserts that stale reasoning rows are removed and only the final, still-valid response remains visible in the timeline.
  继续扩展 `activity-tracker.test.ts`，覆盖“后续插入内部不可渲染步骤导致 stepIndex 重排”的场景。测试会断言旧的推理残留行会被清掉，时间线中只保留最终仍然有效的那条响应。

- Added cross-language restore regression coverage for model-key normalization: Activity restore now merges English and Chinese historical buckets into the current-language model card, and `gm-tracker.test.ts` verifies that restored GM summaries no longer surface duplicate model cards after language switching.
  新增跨语言恢复回归测试：Activity 恢复态现在会把英文/中文历史桶合并到当前语言模型卡片中，`gm-tracker.test.ts` 也会验证语言切换后恢复出来的 GM 汇总不再冒出重复模型卡片。

## [1.13.7] - 2026-03-26

### ✨ Added / 新增

- **Capsule Tab Bar with Color Themes / 胶囊彩色 Tab 导航栏**: Replaced the flat underline tab bar with a pill-shaped capsule container featuring a sliding indicator. Each tab has a unique theme color (Monitor=blue, Profile=green, GM Data=orange, Pricing=purple, Calendar=cyan, Quota=yellow, Settings=gray). The slider smoothly transitions between tabs with spring easing (`cubic-bezier(.34,1.56,.64,1)`) and its color dynamically follows the active tab's theme via CSS custom properties (`--tab-c`, `--slider-c`).
  将平面下划线 Tab 栏重构为胶囊容器 + 滑动指示器。7 个 Tab 各有专属主题色（监控=蓝、个人=绿、GM 数据=橙、价格=紫、日历=青、额度=黄、设置=灰）。滑块使用弹簧缓动平滑过渡，颜色通过 CSS 自定义属性动态跟随当前 Tab。

- **Heartbeat Animation / 心跳动画**: Added a pulsing heart icon (`ICON.heart`) with a double-peak CSS `@keyframes heartbeat` animation (1.4s cycle) to the GitHub support banner. The animation mimics a natural cardiac rhythm using `transform: scale()` keyframes.
  在 GitHub 支持横幅末尾新增心跳心形图标，使用双峰 `scale()` 关键帧模拟自然心跳节律。

- **Star Twinkle Animation / 星星闪烁动画**: Added a breathing `@keyframes starTwinkle` animation (2.4s cycle) to the star icon, using `opacity` and `transform: rotate()` oscillation. The desynchronized rhythm (1.4s vs 2.4s) prevents mechanical synchronization with the heartbeat.
  为星标图标添加呼吸式闪烁动画，与心跳节律刻意错开避免机械同步。

### Changed / 变更

- **Quota Tab Label Shortened / 额度 Tab 标签精简**: "Quota Tracking / 额度追踪" shortened to "Quota / 额度" for better fit in the capsule tab bar.
  "额度追踪"精简为"额度"以适配胶囊 Tab 栏宽度。

### Accessibility / 无障碍

- All new animations include `@media (prefers-reduced-motion: reduce)` overrides to disable motion for users who prefer reduced motion. Tab slider transition is also disabled under this preference.
  所有新增动画均包含 `prefers-reduced-motion` 降级，关闭运动偏好时禁用动画。胶囊滑块过渡同样在此偏好下禁用。

### 🐛 Fixed / 修复

- **Quota Tracker "Resurrection" Bug / 额度追踪"回光返照"问题**: Fixed a critical bug where reaching 0% immediately archived the session and entered a `done` state. If the API subsequently reported the fraction bouncing back (e.g., to 20%), the data would split and corrupt. Now, 0% only marks the session as `completed` while tracking continues until the actual quota cycle ends (detected via `cycleResetTime`).
  修复额度到 0% 后立即归档导致的"回光返照"数据分裂问题。现在 0% 仅标记完成，继续追踪直到周期实际结束。

- **Quota Tracker Stale "Tracking..." Bug / 额度追踪永久"追踪中"问题**: Fixed a bug where sessions stayed stuck in "追踪中" forever. Root cause: `lastResetTime` was overwritten every poll cycle, so if the API's `resetTime` transitioned from T1→T2 between two polls, the old value was lost and cycle-end could never be detected. Introduced `cycleResetTime` (locked at tracking start) as the immutable anchor for cycle-end detection.
  修复追踪永远卡在"追踪中"的问题。根因：`lastResetTime` 每次 poll 被覆盖。新增 `cycleResetTime` 锁定入场时的重置时间作为周期结束判定锚点。

- **Clear Active Tracking Button Not Responding / 清理按钮无响应**: The button lost its event listener after incremental poll updates (`innerHTML` swap). Added re-bind logic in the `updateTabs` message handler.
  清理按钮在增量刷新后失去事件监听器。在 `updateTabs` 处理中添加了事件重绑定。

- **Zoom Level Not Persisted / 界面缩放无法保存**: Fixed zoom settings being lost when the panel was closed or the extension was restarted. Previously stored only in webview-internal state (`vscode.getState()`), which is volatile. Now persisted to `DurableState` file (`%APPDATA%/Antigravity Context Monitor/state-v1.json`), surviving panel close, extension reload, VS Code updates, and even uninstall/reinstall.
  修复界面缩放设置关闭面板后丢失的问题。原先仅存 webview 内存态，现通过 `DurableState` 持久化到文件系统，卸载重装也不丢。

### ✨ Added / 新增 (cont.)

- **Clear Active Tracking Button / 清理活跃追踪按钮**: Added a "Clear" button next to the "Active Tracking" section header. Resets all tracking states without clearing archived history, useful for troubleshooting stuck sessions.
  在"活跃追踪"标题旁新增清理按钮。仅重置追踪状态，不清归档历史。

- **GM Data Scope Note / GM 数据范围说明**: Added a collapsible "Data Scope" info panel at the top of the GM Data tab. Explains that metrics accumulate per quota cycle (not per-session or per-day) and that each model pool (e.g., Claude+OSS vs Gemini Pro) resets independently.
  在 GM 数据 Tab 顶部新增可折叠「数据范围」说明，解释统计周期为额度周期且各模型池独立重置。

### Architecture / 架构

- **Eliminated `done` state from quota tracker**: Simplified state machine from `idle→tracking→done` to `idle→tracking→(archive)→idle`. Legacy `done` states are auto-migrated to `idle` on extension load.
  废除额度追踪的 `done` 状态。旧 `done` 状态在加载时自动迁移为 `idle`。

- **Extracted `startTracking()` helper**: Deduplicated 3 identical session-creation code paths into a single `startTracking()` method.
  提取 `startTracking()` 方法，合并 3 处重复的 session 创建逻辑。

- **Added `isCycleEnded()` method**: Centralizes cycle-end detection logic: (a) `cycleResetTime` has passed, or (b) API `resetTime` jumped >30 min.
  新增 `isCycleEnded()` 方法统一周期结束判定。

## [1.13.6] - 2026-03-25

### ⚡ Refactored / 重构

- **Unified Polling Loop / 轮询机制统一化**: Eliminated the redundant dual-loop polling architecture (`pollContextUsage` 5s + `pollActivity` 3s) and merged all data collection into a single global loop. Reduces `getAllTrajectories()` RPC calls from ~8 to ~3 per 15-second window, eliminating UI flickering caused by double WebView refreshes. Activity data processing now reuses the trajectory cache from the main poll instead of making independent RPC calls.
  消除了冗余的双轮询架构（`pollContextUsage` 5s + `pollActivity` 3s），将全部数据采集合并至单一全局循环。15 秒内 `getAllTrajectories()` RPC 调用从约 8 次降至约 3 次，消除了双重 WebView 刷新导致的 UI 闪烁。Activity 数据处理复用主轮询已获取的 Trajectory 缓存。

- **Dead Code Removal / 死代码清理**: Removed `activityPollingTimer`, `activityPollGeneration`, `isActivityPolling`, `pollActivity()`, `scheduleActivityPoll()` and a non-existent `statusBar.registerModelAliases()` call that was a latent compile risk.
  移除 `activityPollingTimer`、`activityPollGeneration`、`isActivityPolling`、`pollActivity()`、`scheduleActivityPoll()` 及不存在的 `statusBar.registerModelAliases()` 调用。

### Changed / 变更

- **Compression Warning Threshold Default / 压缩警告阈值默认值**: Lowered default `compressionWarningThreshold` from **200K** to **150K** tokens. Antigravity does not utilize the full 1M context window; actual effective context is roughly 128K–200K.
  默认压缩警告阈值从 **200K** 降至 **150K** Token。Antigravity 未适配 1M 上下文窗口，实际有效上下文大致 128K–200K。

- **Data Disclaimer Enhancements / 数据声明优化**:
  - Added `▸` indicator to "Click to expand" text for clearer interactive affordance.
    "点击展开详情"增加 `▸` 指示符，提升可点击感知。
  - Added **Context Window Limitation** section: documents that the effective context is ~128K–200K, not the model's nominal 1M.
    新增**上下文窗口限制**说明段落。
  - Added **Language Switching** hint: directs users to the 中文 | EN | 双语 buttons in the top-right corner.
    新增**语言切换**提示，指引用户使用面板右上角的语言按钮。

- **Status Bar Tooltip Enhancement / 状态栏提示增强**: The "Click to view details" line at the bottom of all tooltip variants (no conversation, idle, active) now renders with a `$(link-external)` icon, separator line, and **bold** Markdown formatting, making the clickable action immediately obvious.
  所有 tooltip 场景底部的"点击查看详情"现在带有 `$(link-external)` 图标、分隔线和**加粗** Markdown 格式，让可点击操作一目了然。

## [1.13.5] - 2026-03-24

### Fixed / 修复

- **🔥 Workspace ID Mismatch for Paths with Special Characters / 含特殊字符路径的工作区 ID 不匹配**: Fixed critical bug where `buildExpectedWorkspaceId()` called `decodeURIComponent()` before constructing the workspace ID, but the Language Server builds workspace IDs from the **raw** (percent-encoded) URI. For paths containing spaces (e.g., `linux%20do/final/test`), the extension produced `linux do` (with space) while the LS produced `linux_20do` (percent sign replaced by underscore, preserving the `20` digits). This mismatch caused `selectMatchingProcessLine()` to fail, making LS discovery permanently fail for any workspace path containing spaces, parentheses, or other special characters. Fix: removed `decodeURIComponent()` and replaced individual character substitutions (`/`, `-`, `%`) with a single catch-all regex `[^a-zA-Z0-9_]` → `_`, exactly mirroring the LS's workspace ID generation behavior. This comprehensively handles all special characters and prevents future mismatches.
  修复严重 Bug：`buildExpectedWorkspaceId()` 在构建工作区 ID 前调用 `decodeURIComponent()`，但语言服务器基于**原始**（百分号编码）URI 构建工作区 ID。路径含空格时（如 `linux%20do/final/test`），扩展生成 `linux do`（带空格），而 LS 生成 `linux_20do`（`%` 替换为 `_`，保留 `20` 数字）。此不匹配导致 `selectMatchingProcessLine()` 失败，使所有路径含空格、括号等特殊字符的工作区永久无法发现 LS。修复：移除 `decodeURIComponent()`，用通配正则 `[^a-zA-Z0-9_]` → `_` 替代逐字符替换，精确镜像 LS 的工作区 ID 生成行为，一次性覆盖所有特殊字符。

### Tests / 测试

- Added 4 new tests for `buildExpectedWorkspaceId()` in `discovery.test.ts`: percent-encoded spaces (`%20` → `_20`), multiple percent-encoded characters, parentheses/special chars, and `vscode-remote://` URIs.
  在 `discovery.test.ts` 中新增 4 个 `buildExpectedWorkspaceId()` 测试：百分号编码空格（`%20` → `_20`）、多个百分号编码字符、括号等特殊字符、`vscode-remote://` URI。

## [1.13.4] - 2026-03-24

### Added / 新增

- **Interface Zoom Control / 界面缩放控件**: New zoom control card in the Settings tab allows users to scale all WebView content (text, icons, spacing) from 60% to 150%. Features 6 preset buttons (80%–130%) and a fine-grained range slider (step 5%). Zoom level is persisted in WebView State (`vscode.getState()`) — survives poll refreshes, tab switches, language changes, and panel hide/reveal. Implementation uses CSS `zoom` on `<body>` (native Chromium support). New `ICON.zoom` (magnifier-plus SVG) and `data-accent="zoom"` purple accent (`#a78bfa`). Custom range slider thumb with hover scale animation and focus-visible ring.
  设置标签页新增界面缩放控件卡片，支持 60%–150% 等比缩放面板全部内容（文字、图标、间距）。6 个预设按钮（80%–130%）+ 精细 range 滑块（步进 5%）。缩放级别通过 WebView State 持久化，轮询刷新、标签切换、语言变更、面板隐藏/显示均不丢失。底层使用 CSS `zoom`（Chromium 原生支持）。新增 `ICON.zoom` 放大镜 SVG 图标和紫色 accent 主题色。自定义滑块 thumb 含 hover 缩放动画和 focus-visible 光环。

- **GitHub Project Banner / GitHub 项目链接**: Added an info banner above the data disclaimer crediting the original author (**AGI-is-going-to-arrive**) with a direct link to the GitHub repository. Includes an inline star icon as a gentle encouragement for users to support the project. New `ICON.externalLink` SVG icon. Styled with green accent border (`--color-ok`) and a compact link button with hover/focus/active states. Full light-theme overrides included.
  在数据声明上方新增 GitHub 项目信息条，署名原作者 **AGI-is-going-to-arrive** 并提供仓库直链。内联星标图标温和引导用户支持项目。新增 `ICON.externalLink` SVG 图标。绿色主题色边框 + 紧凑外链按钮（含 hover/focus/active 三态）。包含完整亮色主题覆盖。

- **Multi-Window Usage Warning / 多窗口使用提示**: Added an amber-toned info banner recommending single-window usage. Multi-window setups may cause data desync between extension instances (activity timeline, quota tracking, etc.). New `ICON.windows` SVG icon. Styled consistently with the GitHub banner using the `.info-banner` base class.
  新增琥珀色调信息条，建议用户使用单窗口运行。多窗口可能导致扩展实例间数据不同步（活动时间线、额度追踪等）。新增 `ICON.windows` SVG 图标。与 GitHub banner 共用 `.info-banner` 基础样式。

- **Daily Aggregation Summary / 每日跨周期聚合汇总**: `webview-calendar-tab.ts` now merges all quota cycles for a single day into a unified summary card. Per-model stats (reasoning, toolCalls, errors, estSteps, tokens) are summed across cycles; GM stats (calls, credits, tokens) are summed with TTFT and cache hit rate computed as call-weighted averages. When a day has >1 cycle, individual cycle cards collapse into a `<details>` element; single-cycle days render inline.
  日历日详情面板新增跨周期聚合：同一天的所有配额周期按模型合并统计，TTFT 和缓存率使用调用数加权平均。多周期时原始卡片折叠到 `<details>` 中。

- **Top Summary Bar Enhancements / 顶部汇总栏增强**: Added GM Calls, weighted-average Cache Hit Rate, and Errors (red) to the day summary bar. Token display now prefers GM token totals (precise per-call API data) over Activity Tracker estimates when available — fixes the 139.6k → 6.5M discrepancy.
  顶部汇总栏新增 GM 调用数、加权缓存率、错误数。Token 优先使用 GM 精确数据替代 Activity 估算。

### Changed / 变更

- **Calendar Grid Compaction / 日历格子紧凑化**: Removed `aspect-ratio: 1` constraint from calendar cells, switching to compact `padding: var(--space-1) 0` layout. Significantly reduces vertical footprint.
  移除格子正方形约束，改紧凑 padding 布局，大幅减少垂直占用。

- **Font Size Uplift / 字体增大**: Systematically increased font sizes across all calendar labels, chips, and stat values (e.g., `0.7em` → `0.85em+`) for improved readability.
  系统性增大日历全部标签、chip、统计值的字号。

- **All-Time Summary Position / 历史汇总位置**: Moved "All-Time Summary" section to the top of the Calendar tab for immediate visibility on tab switch.
  历史汇总移至日历 Tab 顶部，切换即可见。

- **Inline Style Cleanup / 内联样式清理**: Migrated remaining inline `style="..."` attributes to dedicated CSS classes (`.cal-clear-section`, `.cal-cycle-stats-spaced`, `.cal-day-total-danger`, `.cal-cycles-details`, `.cal-cycles-summary`).
  内联样式提取为 CSS class。

- **WebView Theme Color Refactoring / WebView 主题配色重构**: Full removal of hardcoded purple (`#a78bfa`, `#8b5cf6`, etc.) across 5 source files (~30 sites). Replaced with functional semantic colors: Output→teal (`#2dd4bf`), Thinking/Context Growth→orange (`#f97316`), neutral labels→`var(--color-text-dim)`. Added comprehensive `body.vscode-light` overrides in `webview-styles.ts` (~25 selectors) and `webview-calendar-tab.ts` (~12 selectors) ensuring all GM chips, timeline tags, calendar chips, and disclaimer banner use high-contrast dark text (e.g., `#1d4ed8`, `#15803d`, `#92400e`) on light backgrounds. Dark theme AI response previews changed from blue `var(--color-accent)` to warm orange `#fb923c`.
  全面清除 5 个源文件中约 30 处硬编码紫色。替换为功能语义色：输出→青绿、思考/上下文增长→橙色、中性标签→灰色。在 `webview-styles.ts`（~25 选择器）和 `webview-calendar-tab.ts`（~12 选择器）中新增完整的 `body.vscode-light` 浅色主题覆盖，确保所有 GM chips、时间线标签、日历 chips 和数据声明在浅色背景上使用高对比度深色文字。深色主题 AI 回复预览从蓝色改为暖橙色。

- **Hover Theme-Awareness Fix / 悬浮效果主题适配修复**: Introduced `--color-border-hover` and `--color-surface-hover` CSS tokens with dark/light/high-contrast definitions. Replaced ~30 hardcoded `rgba(255,255,255,...)` hover styles across `webview-styles.ts` (15 selectors: `.card`, `.call-card`, `.compress-card`, `.ts-card`, `.collapsible`, `.model-card`, `.session-summary-row`, `.num-spinner-btn`, `.radio-row`, `.timeline-card`), `webview-calendar-tab.ts` (`.cal-nav-btn`, `.cal-cycle`, `.cal-cell`), and `pricing-panel.ts` (`.prc-cost-card`, `.prc-edit-card`, `.prc-edit-input`, `.prc-btn`, `.prc-dna-field`, `.prc-viz-highlight`, `.prc-bar-track`, `.prc-section-tag`). Added 10 light-theme overrides for pricing-panel color tags. Fixes counter-intuitive behavior where card borders turned invisible/white on hover in light mode.
  新增 `--color-border-hover` / `--color-surface-hover` CSS token（暗色/浅色/高对比三套定义）。替换 `webview-styles.ts`（15 处）、`webview-calendar-tab.ts`（3 处）、`pricing-panel.ts`（11 处）中所有硬编码 `rgba(255,255,255,...)` 的 hover 样式。`pricing-panel.ts` 新增 10 条浅色主题覆盖。修复浅色模式下卡片 hover 边框变白/消失的反直觉效果。

- **Settings Panel Light Theme Fix / 设置面板浅色主题修复**: Replaced 8 hardcoded `rgba(255,255,255,...)` values with semantic tokens across Settings UI selectors (`.action-btn:hover`, `.num-spinner-btn`, `.preset-btn`, `.copy-btn`, `.storage-path-box`, `.storage-stat`). Added `--color-danger-border` / `--color-danger-surface` fallback tokens for `.danger-action`. Introduced 11 `body.vscode-light` overrides for `.toggle-track`, `.num-spinner`, `.threshold-input`, `.raw-json`, `.danger-action`, and `.storage-path-state` to ensure full light-theme readability.
  替换 8 处设置面板中硬编码 `rgba(255,255,255,...)` 为语义 token（`action-btn:hover`、`num-spinner-btn`、`preset-btn`、`copy-btn`、`storage-path-box`、`storage-stat`）。`danger-action` 边框改用 fallback token。新增 11 条 `body.vscode-light` 覆盖（toggle-track、num-spinner、threshold-input、raw-json、danger-action、storage-path-state），确保设置面板浅色主题全面可读。

- **Settings Panel UI Redesign / 设置面板 UI 重设计**: Introduced `.stg-card` card system replacing generic `.card` in Settings: colored left accent border (`::before`, 3px gradient), per-section data-accent attributes (10 colors: storage/warn/quota/poll/display/model/activity/privacy/history/debug), `.stg-header` with 28px circular icon background, `.storage-stat` upgrade (centered layout, hover translateY(-1px) + box-shadow, `--color-info` numerals), `.danger-action` refinement (font-weight 700, larger padding, border-radius). Full light-theme overrides for new components.
  新增 `.stg-card` 卡片系统替换设置面板的通用 `.card`：3px 彩色左边框装饰、10 种分区 accent 配色（data-accent 属性驱动）、28px 圆形图标背景 header、storage 统计卡片升级（居中 + hover 上浮 + 蓝色数值）、danger 按钮精修（更粗字重 + 更大内距 + 圆角）。浅色主题全面覆盖。

- **Privacy Mask Default-ON / 隐私遮罩默认开启**: Privacy mask now defaults to ON. Removed the Settings panel Privacy card and `privacy.defaultMask` configuration property from `package.json`. Hardcoded `data-privacy-default="true"` in panel body. Added `.privacy-hint` visible text below account info in Profile tab explaining how to toggle. Fixed incremental update (`updateTabs`) privacy restore bug: `!!privState.privacyMasked` returned `false` when state was `undefined` (user never clicked); now falls back to `data-privacy-default` attribute, matching initial-load logic.
  隐私遮罩现在默认开启。删除设置面板隐私卡片及 `package.json` 中 `privacy.defaultMask` 配置项。`data-privacy-default` 硬编码为 `"true"`。个人面板账户信息下方新增 `.privacy-hint` 常驻提示文字。修复增量刷新时遮罩丢失的 bug：`privacyMasked` 为 `undefined` 时 `!!undefined` = `false` 导致遮罩被移除，现在回退到 `data-privacy-default` 属性值，与初始加载逻辑一致。

### Changed / 变更

- **Sticky Current-Conversation Selection / 当前对话粘性保持**: `extension.ts` now keeps the already tracked cascade stable as long as it still exists, instead of letting unrelated conversations with step-count changes or newer timestamps steal the GM Data view. This reduces cross-conversation jumps in the monitor panel during parallel or resumed sessions.
  `extension.ts` 现在会尽量保持当前已跟踪对话，只要该对话仍然存在，就不会因为其他对话的步数变化或更新时间更近而轻易抢占 GM Data 视图，减少并行 / 恢复场景下的串对话问题。

- **Window-Outside Attribution Cleanup on Pool Reset / pool reset 时清理窗口外归属账本**: `activity-tracker.ts` now trims `_windowOutsideAttribution` during per-pool archival, removing or shrinking only the affected models' outside-window step attribution. This prevents archived pool data from leaking stale estimated steps back into active cycles after a reset.
  `activity-tracker.ts` 在 per-pool 归档时会同步清理 `_windowOutsideAttribution`，仅移除或收缩受影响模型的窗口外步数归属，避免已归档池的数据在下一周期继续污染活动统计。

- **Timeline Three-Zone Layout / 时间线三区布局**: Refactored timeline rows into fixed-left (time+stepIdx) / elastic-center (model+detail) / fixed-right (meta+GM+duration) layout with `text-overflow: ellipsis`. User rows now have a green dot indicator matching AI rows for visual alignment.
  重构时间线行为三区布局，用户行加绿色小圆点与 AI 行对齐。

- **Timeline Legend / 时间线图例**: Replaced `act-dist-note` with a collapsible `<details id="d-tl-legend">` table legend explaining 9 timeline elements. State persisted via existing `details[id]` restoration logic in webview-script.
  用可折叠表格图例替代静态说明，展开状态通过 webview 现有机制在 poll 刷新间保持。

- **Removed "Exact" Label / 移除"精确"标签**: Removed `act-tl-tag-exact` CSS and `buildMetaTags` rendering. Precision is conveyed through the legend.
  删除精确标签 CSS 和渲染逻辑。

- **Cache Token Label / 缓存 Token 标签**: Changed GM cache-read token suffix from `$` to `缓存` / `cache`.
  将缓存读取 token 后缀从 `$` 改为 `缓存`。

- **Timeline Legend UI Overhaul / 时间线图例 UI 全面升级**: Replaced `<table>` layout with flex-based `.act-tl-legend-row` card system. Groups wrapped in bordered+rounded containers with tinted header bars. Each row uses `.act-tl-legend-sample` (90px fixed) + `.act-tl-legend-desc` (fluid) two-column flex layout. Added hover highlight, border on info card and formula bar. Matches the card-based aesthetic of the information note.
  用 flex 行卡片系统替代 `<table>` 布局。分组容器加边框+圆角+着色标题栏。每行 90px 示例标签 + 流式说明文字双栏布局。新增 hover 高亮，信息卡片和公式条加外边框。与信息提示卡片的卡片化美学风格统一。

- **Monitor Panel Full Audit / 监控面板全面审查**:
  1. **Remove absolutism** — Replaced all "精确/Precise/Exact" labels with "GM" branding or softer "实际/Exact" phrasing. i18n `preciseShort` → `GM`.
  2. **Soften data disclaimer** — Rewrote disclaimer banner: "precise per-call values" → "higher per-call fidelity", added "All numbers are best-effort approximations" / "所有数值均为尽力计算的近似值".
  3. **LLM Call Details newest-first** — Reversed call detail rendering so latest calls appear at top instead of bottom.
  4. **Call-row → call-card** — Replaced flat `.call-row` dividers with bordered `.call-card` cards featuring left accent border, hover highlight, and tag-chip stat layout (`.call-chip`).
  5. **Context X-ray children chip-ified** — Replaced dense comma-separated `breakdown-children` text with `.breakdown-chip` tag system: each child gets a pill with colored left border, name, token count, and percentage.
  6. **Other Sessions badge** — Changed `✓/精` source badge to unified `GM` for non-estimated sessions.
  7. **Default-collapsed expert blocks** — Wrapped Output Breakdown, Cache Efficiency, GM Stats, and Context X-ray in `<details>` (default collapsed). Users can expand at will.
  8. **Compression History redesign** — Replaced plain `detail-row` with `.compress-card` cards: left warn-color accent, before/after progress bar, token counts with arrow.
  9. **Timestamps redesign** — Replaced flat rows with a 2×2 `.ts-grid` of `.ts-card` icon cards. Each card shows SVG icon + uppercase label + value. Cascade ID moved to a separate bottom strip.

- **Pricing Panel Card Redesign / 价格面板卡片化重构**: Cost breakdown table replaced from 7-column table to responsive card grid. Edit pricing table replaced from wide table to 2-column field cards. Font sizes systematically increased (0.68→0.78em, 0.72→0.82em). All text labels bilingualized (legends, tooltips, column headers, badges). Remaining inline `style="..."` migrated to CSS classes.
  费用明细从 7 列表格改为响应式卡片网格；编辑定价从宽表改为双列字段卡片。字体整体增大。全部文本双语化（图例/tooltip/列头/badge）。内联样式提取为 CSS class。

- **Quota Tracking Tab UI Overhaul / 额度追踪 Tab UI 全面升级**:
  - **Session Cards / Session 卡片**: Left border coloring by state (active=blue, completed=green, reset=yellow). New horizontal progress bar (current%→0%, breathing animation when active). Meta row redesigned from plain text to chip-style (icon + background + border). Header switched to `space-between` layout.
  - **History Summary / 历史汇总**: New stats bar showing average duration, fastest, slowest, completed count, and reset count with flex-distributed layout.
  - **Timeline Enhancements / 时间线优化**: Vertical track changed to gradient (green→yellow→red, 0.4 opacity). Long timelines (>6 nodes) auto-collapse middle entries with "+N more" indicator. Font sizes increased (tl-content 0.82→0.88em, tl-time 0.9→0.92em).
  - **Motion / 动效**: `prefers-reduced-motion` degradation disables progress bar and pulse animations. Progress bar fill uses 0.4s transition.

  Session 卡片左边框按状态着色 + 水平进度条（呼吸动画）+ chip 式 meta 行；历史汇总新增统计栏（平均/最快/最慢/完成数/重置数）；时间线垂直轨道渐变色 + 长时间线自动折叠 + 字号增大；reduced-motion 降级关闭动画。

### Bug Fixes / 修复

- **Timeline Step Deduplication / 时间线步骤去重**: Fixed bug where `_injectTimelineEvent()` in `activity-tracker.ts` injected the most recent 20 steps on every `statusChanged` (IDLE→RUNNING) transition without checking for existing entries. Since `_pushEvent()` only performs `push` + `sort` with no dedup, this caused identical step events to accumulate in `_recentSteps`, producing duplicate AI and user entries in the "Recent Activity" timeline when scrolling down. Fix: added `cascadeId` + `stepIndex` + `source='step'` dedup guard at the entry of `_injectTimelineEvent()`.
  修复 `activity-tracker.ts` 中 `_injectTimelineEvent()` 在每次 `statusChanged`（IDLE→RUNNING）转换时无条件注入最近 20 步、且 `_pushEvent()` 仅 push+sort 无去重逻辑，导致相同步骤事件在 `_recentSteps` 中重复累积的 Bug。修复：在 `_injectTimelineEvent()` 入口添加 `cascadeId` + `stepIndex` + `source='step'` 去重检查。

- **Estimated Event Placeholder / 估算事件占位符**: Replaced hardcoded `等待 GM...` with `estimatedModel` variable.
  将硬编码占位符替换为 `estimatedModel` 变量。

- **Estimated Event Deduplication / 估算事件去重**: Resolved estimated events are now removed from `_recentSteps` after GM data covers them (`estimatedResolved` flag).
  GM 覆盖后通过 `estimatedResolved` 标志移除已解析的 estimated 事件。

- **GM User Anchor Deduplication / GM 用户锚点去重**: Added text-based deduplication for `gm_user` anchors (trimmed first 120 chars) preventing duplicate user message rows from different GM calls with different `stepIndex` offsets. Also filters anchors whose text matches existing `step`-source user events.
  添加基于文本的 anchor 去重和 step 用户消息去重。

- **GM Data Resolution Latency / GM 数据解析延迟**: `injectGMData()` now returns `boolean` indicating whether it modified the timeline (estimated resolution or virtual event injection). `pollActivity()` in `extension.ts` uses this return value in its UI refresh condition (`activityChanged || gmChanged || timelineChanged`), ensuring the panel updates immediately when GM data resolves estimated events — previously required the next user message to trigger a refresh.
  `injectGMData()` 现在返回 `boolean` 表示是否修改了 timeline。`pollActivity()` 将此返回值加入 UI 刷新条件，确保 GM 数据解析 estimated 事件后立即刷新面板 —— 之前需等下一条用户消息才能触发。

- **User Message Text Extraction / 用户消息文本提取**: Fixed critical bug where `_processStep()` and `_injectTimelineEvent()` extracted user text from `userInput.items[0].text` (always empty in current API) instead of `userInput.userResponse`. User message rows were always blank. Added `userResponse` as fallback.
  修复严重 Bug：用户文本从 `userInput.items[0].text`（当前 API 始终为空）提取，导致用户消息行始终空白。增加 `userResponse` 作为 fallback。

- **User Message Expand Logic / 用户消息展开逻辑**: Replaced fixed character threshold (80/96) with "truncation implies expandable" logic. `fullUserInput` now always stores original text; `hasExpand` is naturally determined by `fullText.length > previewText.length` — if truncation happened, expand is available.
  移除固定字符门槛（80/96），改为「截断即可展开」：`fullUserInput` 始终存原始文本，`hasExpand` 由长度比较自然决定。

- **User Message Expand CSS Priority / 用户消息展开样式优先级**: Added `.act-tl-user.act-tl-expandable` CSS rule to override `.act-tl-user`'s `cursor: default`, enabling pointer cursor on expandable user messages.
  增加高优先级 CSS 规则覆盖 `.act-tl-user` 的 `cursor: default`。

- **GM Nearest-Neighbor Matching / GM 就近匹配**: Some `PLANNER_RESPONSE` steps share an LLM call with adjacent steps but are not listed in GM's `stepIndices`. Added ±3 step range fallback in `injectGMData()` so these "continuation" reasoning steps still receive token annotations.
  某些 `PLANNER_RESPONSE` 步骤与相邻步骤共享 LLM 调用但不在 GM `stepIndices` 中。增加 ±3 步范围 fallback，让这些「延续」推理步骤也获得 token 注解。

- **Expand Indicator False Positive / 展开指示器误显示**: `hasExpand` now strictly checks `fullText.length > previewText.length` rather than just `!!fullText`, eliminating dotted underlines on short messages that have no hidden content.
  `hasExpand` 严格比较完整文本与预览文本长度，消除短消息上的虚假展开指示器。

### Documentation / 文档

- **Project Structure Sync / 项目结构文档同步**: Updated `docs/project_structure.md` to reflect the current repository layout, refreshed `activity-tracker.ts` / `gm-tracker.ts` responsibilities, and aligned the Vitest count to **88 tests**.
  更新 `docs/project_structure.md`，同步当前仓库结构、刷新 `activity-tracker.ts` / `gm-tracker.ts` 的职责说明，并将 Vitest 数量更新为 **88 个测试**。

- **Bilingual UX Copy Audit / 双语体验文案审查**: Performed a user-visible wording audit across notifications, status bar tooltip, QuickPick details, Monitor / Profile / Pricing tabs, and `readme_CN.md`. Localized remaining labels and units such as `tokens`, `cr`, `Cascade ID`, pricing-unit subtitles, and WebView action feedback, while clarifying Chinese-facing terminology in the disclaimer and README.
  对通知、状态栏 tooltip、QuickPick 详情、Monitor / Profile / Pricing 标签页及 `readme_CN.md` 执行用户可见文案审查。补齐 `tokens`、`cr`、`Cascade ID`、价格单位副标题、WebView 操作反馈等残留文案的本地化，并同步优化免责声明与 README 的中文术语表述。

### Quality / 质量

- **Codebase Health Check / 代码库体检**: Re-ran `npm run compile` and `npm test` against the current workspace state. Result: compile passes, **88/88** tests pass. During this review the primary desync found was documentation drift (test counts / structure description lagging behind code), which is now synchronized in `docs/project_structure.md`.
  重新对当前工作区执行 `npm run compile` 与 `npm test`。结果：编译通过，**88/88** 测试通过。本轮体检发现的主要问题是文档与代码不同步（测试数、结构描述滞后），现已在 `docs/project_structure.md` 中同步。

### Fixed / 修复

- **🔥 Sub-Agent Data Loss on Restore — Key Mismatch / 恢复时子智能体数据丢失 — Key 不匹配**: Fixed critical bug where `restore()` used `entry.modelId` as the Map key when restoring `_subAgentTokens`, but creation used composite key `${rawModel}::${ownerModel}`. When the same sub-agent model served multiple parent models (e.g., Flash Lite for both Sonnet and Opus), restoration collapsed entries via last-write-wins, permanently losing data.
  修复严重 Bug：`restore()` 恢复 `_subAgentTokens` 时使用 `entry.modelId` 作为 Map key，但创建时使用复合 key `${rawModel}::${ownerModel}`。当同一子智能体模型服务多个父模型时（如 Flash Lite 同时服务 Sonnet 和 Opus），恢复时后者覆盖前者，数据永久丢失。

- **🔥 Sub-Agent Migration False Trigger — Ratio Threshold Too Aggressive / 子智能体迁移误触发 — 比例阈值过于激进**: Fixed bug where `needsSubAgentMigration` check used `subAgentTotalCount < totalCheckpoints * 0.5` — a ratio-based threshold that falsely triggered nuclear reset when sub-agent activity was legitimately low relative to checkpoints. Nuclear reset cleared all restored data and forced re-warm-up, which could only see ~500 steps per conversation via API window, permanently losing older historical sub-agent data. Now only triggers when sub-agent data is entirely absent (old format migration).
  修复 Bug：`needsSubAgentMigration` 使用 `subAgentTotalCount < totalCheckpoints * 0.5` 比例阈值，在子智能体活动合法偏低时误触发核弹重置。核弹重置清空所有已恢复数据并强制 re-warm-up，但 API 窗口每对话仅可见 ~500 步，导致更早的历史子智能体数据永久丢失。现仅在数据完全缺失（旧格式迁移）时触发。

- **Timeline Model Name Truncation / 时间线模型名被截断**: Fixed `.act-tl-model` CSS that used `white-space: nowrap; overflow: hidden; text-overflow: ellipsis` to truncate long model names. Changed to `word-break: break-word; overflow-wrap: anywhere` to allow natural wrapping, consistent with `.act-card-header` behavior.
  修复 `.act-tl-model` CSS 使用 `nowrap + ellipsis` 截断长模型名的问题。改为 `break-word + anywhere` 允许自然换行，与 `.act-card-header` 行为一致。

- **Conversation Breakdown Key Mismatch on Restore / 恢复时对话细分 Map key 不匹配**: Fixed bug where `restore()` used `ConversationBreakdown.id` (short 8-char ID) as Map key, but `_updateConversationBreakdown()` uses full `cascadeId` UUID. After restore, GM-based corrections in `injectGMData()` couldn't find entries. Now uses trajectory baselines to reconstruct full cascadeId keys on restore.
  修复 Bug：`restore()` 使用 `cb.id`（8 字符短 ID）作为 `_conversationBreakdown` Map key，但创建时使用完整 `cascadeId` UUID。恢复后 `injectGMData()` 的 GM 修正无法匹配条目。现通过 trajectory baselines 反查完整 cascadeId 重建 key。

### Added / 新增

- **Sub-Agent Conversation Attribution / 子智能体对话归属**: `SubAgentTokenEntry` interface extended with `cascadeIds?: string[]` field tracking which conversations generated the sub-agent consumption. `_processStep()` now receives `cascadeId` parameter, transparently passed from all 4 call sites in `processTrajectories()`. Activity panel sub-agent cards now display: conversation count row, owner model badge (`→ ownerModel`), and footer with conversation ID short tags.
  `SubAgentTokenEntry` 接口新增 `cascadeIds` 字段追踪消耗来源对话。`_processStep()` 新增 `cascadeId` 参数，从 `processTrajectories()` 的全部 4 个调用点透传。子智能体卡片新增：对话数量行、ownerModel 标签、底部对话短 ID 标签。

- **🚀 GM-Powered Sub-Agent Window Bypass / GM驱动的子智能体窗口突破**: `GetCascadeTrajectorySteps` API has a hard ~500 step window — sub-agent data from earlier steps is permanently lost on re-warm-up. New `injectGMData()` supplement uses `GetCascadeTrajectoryGeneratorMetadata` (no window limit) to extract sub-agent calls from OUTSIDE the step API window. Separate `_gmSubAgentTokens` Map (runtime-only, rebuilt each poll) is merged with CP-based `_subAgentTokens` in `getSummary()`. Dominant model is determined from trajectory cache or GM call frequency fallback. Pool resets and full resets correctly clear both Maps.
  `GetCascadeTrajectorySteps` API 有 ~500 步硬窗口限制——超出窗口的子智能体数据在 re-warm-up 后永久丢失。新增 `injectGMData()` 补充逻辑，利用 `GetCascadeTrajectoryGeneratorMetadata`（无窗口限制）提取步骤窗口外的子智能体调用。独立 `_gmSubAgentTokens` Map（仅运行时，每次 poll 重建）在 `getSummary()` 中与 CP 数据合并。主导模型从 trajectory 缓存或 GM 调用频率推断。Pool/全局 reset 正确清理两个 Map。

- **GM Conversation Steps Correction / GM对话步数修正**: `_conversationBreakdown.steps` was limited by the Steps API ~500 window — always capped at the number of steps returned. Now `injectGMData()` corrects step counts using `GMConversationData.totalSteps` which reflects the actual total without window limitation.
  `_conversationBreakdown.steps` 受 Steps API ~500 窗口限制，始终上限为 API 返回步数。现在 `injectGMData()` 使用 `GMConversationData.totalSteps`（无窗口限制的真实总数）修正步数。

- **GM Context Growth History Supplement / GM上下文增长历史补充**: `_checkpointHistory` was built only from CHECKPOINT steps within the API window, missing context growth from earlier steps. Now `injectGMData()` prepends virtual `CheckpointSnapshot` entries from `GMSummary.contextGrowth` data points that fall outside the step window, including compression detection. One-time injection guard prevents duplicate prepends across poll cycles.
  `_checkpointHistory` 仅从 API 窗口内的 CHECKPOINT 步骤构建，丢失更早步骤的上下文增长数据。现在 `injectGMData()` 将步骤窗口外的 `GMSummary.contextGrowth` 数据点转换为虚拟 `CheckpointSnapshot` 前置注入，包含压缩检测。一次性注入保护机制防止跨 poll 周期重复注入。

### Refactored / 重构

- **Monitor ↔ GM Data Deduplication / 监控与 GM 数据去重**: Removed 5 redundant data sections from the Monitor tab that overlap with the global-scope GM Data tab. Monitor now focuses exclusively on **current session** real-time status; all analytical/aggregated visualizations are delegated to GM Data.
  从监控面板移除 5 个与 GM 数据重叠的区块。监控现在专注于**当前会话**实时状态；所有分析/聚合型可视化交由 GM 数据管理。

  | 移除的区块 | 原因 |
  |---|---|
  | GM 统计 (Credits/TTFT/Stream/Calls/Retry) | GM 数据 tab 有更完整的全局版本 |
  | 异常停止标签 | 属于调用/重试范畴，GM 数据管理 |
  | 上下文 X 光 (Token Breakdown) | 已搬迁至 GM 数据的组成图中 |
  | 增长曲线 (Growth Curve) | GM 数据的渐变折线图更精致 |
  | 模型分布 (Model Distribution) | GM 数据的甜甜圈图更完整 |

  **净减 352 行** (222 行 TS 函数 + 131 行 CSS 样式)。

- **Context X-ray → GM Data Composition / 上下文 X 光搬迁至 GM 数据组成图**: Context X-ray detail view (per-group progress bars + child chip tags + total) relocated from Monitor tab to GM Data tab's "Context Composition" section. Rendered as a collapsible `<details>` beneath the donut chart — donut provides instant visual summary, expand reveals detailed per-group breakdown with progress bars and child chip tags.
  上下文 X 光详细视图（按组进度条 + 子项 chip 标签 + 合计）从监控面板搬迁至 GM 数据的「上下文组成」区块。渲染为甜甜圈图下方的可折叠 `<details>` — 甜甜圈提供即时视觉总览，展开后显示每组详细分解。

- **X-ray Detail Scroll Persistence / X 光详情滚动持久化**: `.xray-body` receives `max-height: 280px` + `overflow-y: auto` with themed 4px scrollbar. Added to `scrollableSelectors` array in `webview-script.ts` for automatic scroll position save/restore across DOM rebuilds.
  `.xray-body` 限制最大高度 280px + 滚动条。加入 `webview-script.ts` 的 `scrollableSelectors`，DOM 重建后自动恢复滚动位置。

## [1.13.3] - 2026-03-23

### Added / 新增

- **Profile Panel Data Mining / 个人面板深度挖掘**: Deep analysis of `GetUserStatus` response uncovered 227 leaf nodes and 3 previously unused fields: `userTier.description` (subscription status text), `upgradeSubscriptionText` (upgrade hint), and `clientModelSorts` (LS-recommended model ordering). Added `userTierDescription`, `upgradeSubscriptionText`, `modelSortOrder` to `UserStatusInfo` interface.
  深度分析 `GetUserStatus` 响应发现 227 个叶子节点和 3 个未使用字段：`userTier.description`（订阅状态描述）、`upgradeSubscriptionText`（升级提示）、`clientModelSorts`（LS 推荐模型排序）。在 `UserStatusInfo` 接口新增对应字段。

- **Profile Panel Model Card Grid / 个人面板模型卡片网格**: Model quota section redesigned as a responsive 2-column grid of `.model-card` components. Each card displays: model name with `tagTitle` badge (e.g., "New"), quota progress bar, MIME type categories (Docs/Code/Image/Media) with counts as `.mime-chip` tags, reset countdown, and full MIME list in collapsible section. Models sorted by LS-recommended `clientModelSorts` order.
  模型配额区重设计为响应式 2 列卡片网格。每张卡片展示：模型名 + `tagTitle` 标签、配额进度条、MIME 类型分类计数、重置倒计时、可折叠完整 MIME 列表。按 LS 推荐排序。

- **Profile Panel Subscription Hint / 个人面板订阅提示**: Account section now displays `upgradeSubscriptionText` as a `.subscription-hint` styled prompt, and Google AI Credits are inlined as `.gai-credits` badge.
  账户区新增 `upgradeSubscriptionText` 订阅提示和内联 Google AI Credits 显示。

- **Profile Panel Merged Sections / 个人面板合并区块**: Feature Flags and Team Config merged into a single "Features & Team" collapsible section for reduced clutter.
  功能开关和团队配置合并为单个可折叠区块。

- **Probe Data: Retry Overhead Tracking / 探针数据：重试开销追踪**: `GMCallEntry` now captures `retryTokensIn`, `retryTokensOut`, `retryCredits`, `retryErrors` from `retryInfos[]` in GeneratorMetadata. `GMSummary` aggregates `totalRetryTokens`, `totalRetryCredits`, `totalRetryCount`. A new "Retry" card in the Summary Bar and a dedicated Retry Overhead section display retry token waste, credit loss, and retry count. Stop reason distribution (`stopReasonCounts`) also tracked and visualized.
  `GMCallEntry` 新增从 `retryInfos[]` 提取的 `retryTokensIn/Out`、`retryCredits`、`retryErrors`。`GMSummary` 聚合 `totalRetryTokens/Credits/Count`。Summary Bar 新增"重试"卡片，独立重试开销区域展示 token 浪费、积分损失和重试次数。`stopReason` 分布也被追踪和可视化。

- **Probe Data: Token Breakdown Donut Chart / 探针数据：上下文组成环形图**: New `buildTokenBreakdownChart()` function renders a CSS donut chart visualizing the latest token composition (System Prompt, Chat Messages, MCP Tools, Rules, Skills, Native Tools, etc.) from `tokenBreakdown.groups[]`. Each segment has a distinct color from a predefined palette.
  新增 `buildTokenBreakdownChart()` 函数，渲染 CSS 环形图可视化最新的 token 组成（系统提示、对话消息、MCP 工具、规则、技能、原生工具等），每段使用预定义调色板的不同颜色。

- **Probe Data: stopReason & timeSinceLastInvocation / 探针数据：停止原因与调用间隔**: `GMCallEntry` now captures `stopReason` (from `plannerResponse.stopReason`) and `timeSinceLastInvocation` for richer per-call diagnostics.
  `GMCallEntry` 新增 `stopReason`（来自 `plannerResponse.stopReason`）和 `timeSinceLastInvocation` 字段，提供更丰富的逐调用诊断信息。

- **Durable External Persistence / 扩展外部持久化**: Added `durable-state.ts`, an external JSON-file persistence layer mirrored with VS Code state. Key Monitor / GM Data / Pricing / Calendar / Quota History state is now recoverable after uninstall/reinstall as long as the state file remains.
  新增 `durable-state.ts` 扩展外部 JSON 持久化层，并与 VS Code state 镜像。关键的 Monitor / GM Data / Pricing / Calendar / Quota History 数据在卸载 / 重装后可恢复。

- **Monitor Snapshot Store / 监控快照存储**: Added `monitor-store.ts` to persist `ContextUsage` plus per-conversation `GMConversationData` snapshots. The Monitor tab can now restore call counts, cache, retry, model distribution, compression history, and recent call details even when live `gmSummary` is unavailable.
  新增 `monitor-store.ts`，按对话持久化 `ContextUsage` 与 `GMConversationData` 快照。Monitor 标签页在实时 `gmSummary` 缺失时，也能恢复调用次数、缓存、重试、模型分布、压缩历史和最近调用明细。

- **Settings Storage Diagnostics / 设置中的持久化诊断**: The Settings tab now includes a "Persistent Storage" card showing the external state file path, existence status, and counters for Monitor / GM / Calendar / Pricing data. Added copy/open/reveal file actions for direct verification.
  设置标签页新增「持久化存储」诊断卡片，显示外部状态文件路径、存在状态，以及 Monitor / GM / Calendar / Pricing 相关计数，并提供复制路径、打开文件、定位文件按钮。

### Fixed / 修复

- **🔥 Privacy Toggle Broken After Refresh / 隐私按钮刷新后失效**: Fixed critical bug where the privacy shield button (name/email masking) stopped working after any auto-refresh cycle. Root cause: `updateTabs` incremental refresh replaced Profile tab `innerHTML`, destroying the old `#privacyToggle` button and its click event listener. The re-apply logic (line 609-617) only restored mask text state but never re-bound the click handler. Fix: `updateTabs` handler now re-creates the full click listener on the new `#privacyToggle` button, restores `.active` class, and properly toggles `privacyMasked` state via `vscode.setState()`.
  修复严重 Bug：隐私护盾按钮（遮罩姓名/邮箱）在任意自动刷新周期后停止工作。根因：`updateTabs` 增量刷新替换 Profile 标签 `innerHTML`，销毁旧 `#privacyToggle` 按钮及其 click 事件监听器。原有恢复逻辑仅重新应用了遮罩文本状态，未重新绑定 click 处理器。修复：`updateTabs` 中完整重建 click 监听器 + 恢复 `.active` 样式 + 正确切换 `privacyMasked` 状态。

- **🔥 Per-Pool Quota Reset Clears All Models' Data / 单池额度重置清空所有模型数据**: Fixed critical bug where a single model pool's quota reset (e.g., Gemini Pro) wiped GM data (call counts, tokens, credits) and Activity data (reasoning, tool calls, timeline events) for ALL models including unrelated ones (e.g., Claude). Root causes: (1) `gmTracker.reset()` was called globally without model IDs, clearing all call baselines; `dailyStore.addCycle()` archived all GM data regardless of pool. (2) `activityTracker.archiveAndReset()` cleared all `_modelStats`, timeline events, and GM breakdown even when `modelIds` were provided. Fix: (1) `GMTracker.reset(modelIds?)` now uses `_archivedCallIds` Set to track per-pool archived calls; `_buildSummary()` filters them out. (2) `ActivityTracker.archiveAndReset(modelIds?)` now converts model IDs to display names, builds filtered archive containing only pool models' stats/events, and preserves non-pool data. (3) `extension.ts` adds `expandToPool()` helper that groups models by `resetTime` and passes full pool member lists to both trackers.
  修复严重 Bug：单个模型池的额度重置（如 Gemini Pro）将所有模型（包括无关的 Claude）的 GM 数据（调用次数、token、积分）和 Activity 数据（推理、工具调用、时间线事件）全部清空。根因：① `gmTracker.reset()` 无模型 ID 参数全局清空基线；`dailyStore.addCycle()` 归档全部 GM 数据。② `activityTracker.archiveAndReset()` 即使传入 modelIds 也清空所有 `_modelStats`、时间线和 GM breakdown。修复：① `GMTracker.reset(modelIds?)` 新增 `_archivedCallIds` Set 按池追踪已归档调用，`_buildSummary()` 过滤。② `ActivityTracker.archiveAndReset(modelIds?)` 转换 modelId 为显示名，仅归档+清空匹配 pool 的数据。③ `extension.ts` 新增 `expandToPool()` 按 resetTime 分组扩展 pool 成员。

- **🔥 Pool Archival Boundary & Cross-Tab Pollution / 池级归档边界与跨标签页污染**: Fixed follow-up issues where one pool reset still leaked unrelated models' data into Calendar / Pricing archives, and some Activity-derived Monitor / GM Data metrics could appear mixed after pool resets. `extension.ts` now splits reset callbacks by reset-time pool, archives each pool independently using the matching `QuotaSession` time window, filters GM snapshots before cost calculation, and recalculates tool rankings from surviving per-model stats. `subAgentTokens` now carry `ownerModel` so pool resets only clear matching entries.
  修复后续问题：单池重置后，Calendar / Pricing 归档仍可能混入其他池数据，且部分 Activity 派生指标在 Monitor / GM Data 中可能出现混池。`extension.ts` 现按共享 resetTime 将回调拆成独立 pool，使用对应 `QuotaSession` 的时间边界逐池归档，在计算费用前先过滤 GM 快照；工具排行改为从剩余 per-model stats 即时重算。`subAgentTokens` 新增 `ownerModel`，池重置时仅清理对应条目。

- **🔥 Monitor Detail Loss After Restart/Reinstall / 重启或重装后监控细节丢失**: Fixed issue where Monitor tab could still show the session list but lose per-conversation GM details (calls, thinking split, cache, retry, model distribution, recent call rows) after reconnect, restart, or reinstall. `monitor-store.ts` now persists conversation-level GM snapshots, and `webview-monitor-tab.ts` falls back to them automatically when live GM data is not yet available.
  修复 Monitor 标签页在重连、重启或重装后虽然还能显示会话列表，但会丢失每对话 GM 细节（调用次数、思考拆分、缓存、重试、模型分布、最近调用明细）的问题。`monitor-store.ts` 现持久化对话级 GM 快照，`webview-monitor-tab.ts` 在实时 GM 数据尚未可用时自动回退到这些快照。

- **Settings Schema / UI Mismatch / 设置 Schema 与界面不一致**: Fixed anti-intuitive mismatch where UI text said `quotaNotificationThreshold=0` disables notifications, but `package.json` schema still enforced minimum `1`. Minimum is now `0`, and `setConfig` applies explicit normalization/clamping for quota notification, activity limits, privacy toggle, and context limit overrides.
  修复反直觉问题：界面文案说明 `quotaNotificationThreshold=0` 可禁用通知，但 `package.json` 的 schema 最小值仍为 `1`。现已改为 `0`，并在 `setConfig` 中对额度通知、活动限制、隐私开关、上下文覆盖值统一做归一化 / 限幅。

### Changed / 变更

- **Monitor Tab: LS Raw Data Section Removed / 监控标签页：LS 原始数据移除**: Removed `buildRawDataSection()` from `webview-monitor-tab.ts`. Raw LS data is now fully represented by enriched GM Data tab components, making the redundant raw dump unnecessary.
  从 `webview-monitor-tab.ts` 移除 `buildRawDataSection()`。LS 原始数据已被 GM Data 标签页的增强组件完全覆盖，冗余的原始转储不再需要。

- **Daily Store: Retry Archiving / 日历归档：重试数据**: `DailyCycleEntry` now includes `gmRetryTokens`, `gmRetryCredits`, `gmRetryCount` optional fields. `addCycle()` populates them from `GMSummary` during quota reset archiving, ensuring retry overhead is preserved in calendar history.
  `DailyCycleEntry` 新增 `gmRetryTokens`、`gmRetryCredits`、`gmRetryCount` 可选字段。`addCycle()` 在额度重置归档时从 `GMSummary` 填充，确保重试开销保留在日历历史中。

- **Profile Tab UI Overhaul / 个人面板 UI 全面重构**: Complete rewrite of `buildProfileContent()` in `webview-profile-tab.ts`. Account section integrates Google AI Credits inline. Model quota switches from flat list to card grid with MIME chips. Features and Team merged. New CSS classes added to `webview-styles.ts`: `.subscription-hint`, `.gai-credits`, `.model-grid`, `.model-card`, `.mime-chips`, `.mime-chip`.
  完全重写 `webview-profile-tab.ts` 的 `buildProfileContent()`。账户区内联 Credits。模型配额从平铺列表改为卡片网格 + MIME 分类。功能和团队合并。`webview-styles.ts` 新增 6 个 CSS 类。

- **Per-Pool Quota Reset Isolation / 额度重置 per-pool 隔离**: `onQuotaReset` callback now expands triggering model IDs to their full quota pool via `expandToPool()` (groups by `resetTime`). Both `gmTracker.reset(poolModelIds)` and `activityTracker.archiveAndReset(poolModelIds)` now only affect data for models within the resetting pool. `GMTrackerState` extended with `archivedCallIds` for cross-session persistence of per-pool archived call tracking.
  `onQuotaReset` 回调现通过 `expandToPool()` 将触发模型 ID 扩展到完整配额池（按 resetTime 分组）。`gmTracker.reset(poolModelIds)` 和 `activityTracker.archiveAndReset(poolModelIds)` 现仅影响重置 pool 内的数据。`GMTrackerState` 新增 `archivedCallIds` 支持跨会话持久化。

- **Monitor / GM Persistence Strategy / Monitor / GM 持久化策略**: `GMTracker.serialize()` still keeps a slim summary for fast baseline recovery, but `getDetailedSummary()` now exports a full `GMSummary` (with calls) to the external state file. This separates "lightweight cycle state" from "rich UI recovery state" and avoids forcing the WebView to wait for a fresh poll before restoring details.
  `GMTracker.serialize()` 仍保留轻量版 summary 用于快速恢复基线，但新增 `getDetailedSummary()` 将完整 `GMSummary`（含 calls）写入外部状态文件。这样将“轻量周期状态”和“富 UI 恢复状态”分离，避免 WebView 必须等待下一次轮询后才能恢复细节。

- **Settings UX / 设置交互体验**: Added success feedback mapping for quota notification, activity limits, quota-history max size, and persistent-state path copy action. Developer clear/reset actions now also refresh storage diagnostics immediately.
  设置交互体验改进：为额度通知、活动限制、历史上限和状态文件路径复制补充了保存成功反馈；开发用清空 / 重置操作也会立即刷新存储诊断数据。

- **Data Disclaimer Wording Update / 数据声明文案更新**: Disclaimer banner now clearly distinguishes data sources: items with a green **GM** badge are precise per-call values from Generator Metadata, while other metrics (context usage, token estimates) are derived from checkpoint snapshots or character-based heuristics. Previous wording implied all data was "estimated".
  数据声明横幅现明确区分数据来源：带绿色 **GM** 徽章的数据为 Generator Metadata 的逐调用精确值，其余指标（上下文用量、Token 估算）基于 Checkpoint 快照或字符启发式计算。旧版文案暗示所有数据均为“估算”。

- **Monitor Tab: GM Precision Sections / 监控标签页：GM 精确数据区块**: `buildMonitorSections()` now receives `GMSummary` and renders three new sections in the Monitor tab: ① **Output Split** — stacked bar chart showing input/output/cache/thinking token proportions per model, ② **Per-Call Detail** — expandable collapsible entries for each LLM call with full GM breakdown (tokens, TTFT, streaming speed, credits, stop reason, retry info), ③ **Stop Reason Distribution** — counts of each stop reason across all calls. New CSS classes in `webview-styles.ts`: `.gm-split-section`, `.gm-cache-section`, `.gm-stats-section`, `.output-split-bar`, `.call-row`, `.call-detail`.
  `buildMonitorSections()` 现接收 `GMSummary` 并在监控标签页渲染三个新区块：① **输出分拆** — 堆叠条形图展示每模型的 input/output/cache/thinking 比例；② **逐调用详情** — 可展开的每次 LLM 调用完整 GM 明细（token、TTFT、流速、积分、停止原因、重试信息）；③ **停止原因分布** — 各种 stopReason 的计数。`webview-styles.ts` 新增 6 个 CSS 类。





## [1.13.3] - 2026-03-23

### Fixed / 修复

- **🔥 WebView Disposed → Status Bar IDLE Loop / WebView 关闭后状态栏陷入 IDLE 循环**: Fixed critical bug where closing the Monitor Panel caused `panel.webview.postMessage()` to throw `Error: Webview is disposed`, which propagated to the `pollContextUsage()` catch block and triggered `handleLsFailure()` — creating an infinite backoff loop showing "不可用" in the status bar. Fix: introduced `safePostMessage()` wrapper that catches disposed errors at the source and calls `clearDisposedPanel()` to clean up state. All 11 `postMessage` call sites replaced.
  修复关键 Bug：关闭监控面板后 `panel.webview.postMessage()` 抛出 `Webview is disposed` 异常，异常冒泡到 `pollContextUsage()` 的 catch 块触发 `handleLsFailure()`，导致状态栏无限循环显示"不可用"。修复：引入 `safePostMessage()` 包装器在源头捕获 disposed 错误，并调用 `clearDisposedPanel()` 清理状态。全部 11 处 `postMessage` 调用已替换。

- **🔥 Multi-Workspace LS Cross-Binding / 多工作区 LS 错误绑定**: Fixed critical bug where multiple VS Code windows with different workspaces could bind to the same Language Server process. Root cause: three discovery functions (WSL, Windows, macOS/Linux) silently fell back to `lines[0]` (the first discovered LS) when no exact `workspace_id` match was found. Fix: introduced `selectMatchingProcessLine()` with fail-closed behavior — when a `workspaceUri` is provided but no matching LS process exists, returns `null` instead of falling back. Three inline matching blocks replaced.
  修复关键 Bug：多个 VS Code 窗口打开不同工作区时可能绑定到同一个语言服务器进程。根因：WSL、Windows、macOS/Linux 三个发现函数在找不到精确 `workspace_id` 匹配时静默回退到 `lines[0]`（第一个发现的 LS）。修复：引入 `selectMatchingProcessLine()`，失败关闭策略——提供了 `workspaceUri` 但无匹配 LS 时返回 `null`，不再回退。三处内联匹配替换。

### Added / 新增

- **`safePostMessage()` / 安全消息发送**: Sync try-catch wrapper for `panel.webview.postMessage()`. Catches disposed errors silently, re-throws non-disposed errors to preserve call stacks.
  `panel.webview.postMessage()` 的同步 try-catch 包装器。静默处理 disposed 错误，非 disposed 错误保留原调用栈重新抛出。

- **`selectMatchingProcessLine()` / 精确进程匹配**: New function for workspace-aware LS process selection. Without URI, falls back to first process (backward compat). With URI, performs exact `workspace_id` match and fails closed on mismatch.
  新增工作区感知的 LS 进程选择函数。无 URI 时回退到第一个进程（向后兼容）。有 URI 时执行精确 `workspace_id` 匹配，不匹配时返回 null。

- **`decodeURIComponent` defense in `buildExpectedWorkspaceId()` / 百分号解码防御**: Percent-encoded workspace URIs (e.g., `file:///c%3A/...`) are now decoded before workspace ID construction, preventing match failures when VS Code sends encoded paths.
  百分号编码的工作区 URI（如 `file:///c%3A/...`）现在在构建工作区 ID 前解码，防止 VS Code 发送编码路径时匹配失败。

### Tests / 测试

- Added 7 new tests for `selectMatchingProcessLine()` (6 branch tests) and `buildExpectedWorkspaceId()` (percent-encoded path test) in `discovery.test.ts`.
  在 `discovery.test.ts` 中新增 7 个测试：`selectMatchingProcessLine()` 6 个分支测试 + `buildExpectedWorkspaceId()` 百分号编码测试。

### Contributors / 贡献者

- Thanks to [@NightMin2002](https://github.com/NightMin2002) for identifying both bugs and proposing fixes ([PR #27](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/27)).
  感谢 [@NightMin2002](https://github.com/NightMin2002) 发现两个 Bug 并提出修复方案（[PR #27](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/27)）。

## [1.13.2] - 2026-03-23

### Added / 新增

- **Unified GM Data Tab / 统一 GM 数据标签页**: Merged the former "Activity" and "GM Data" tabs into a single "GM Data" tab. Activity tracking (timeline, tools, distribution) and GM precision data (performance, cache efficiency, context growth, conversations) now coexist in one view. Former `gm-panel.ts` deleted; all rendering consolidated into `activity-panel.ts` via `buildGMDataTabContent()`. Tab count reduced from 8 to 7.
  将「活动」和「GM 数据」两个标签页合并为统一的「GM 数据」标签页。Activity 追踪（时间线、工具、分布）与 GM 精确数据（性能、缓存效率、上下文增长、对话）共存于同一视图。原 `gm-panel.ts` 删除，全部渲染逻辑合并到 `activity-panel.ts`。标签数从 8 减至 7。

- **GM Call Baselines — Cycle Isolation / GM 调用基线 — 周期隔离**: `GMTracker` now tracks per-conversation call baselines (`_callBaselines` Map) to isolate quota cycles. `_buildSummary()` uses `calls.slice(baseline)` to count only current-cycle calls. Baselines are persisted in `GMTrackerState.callBaselines` and restored across sessions. `reset()` sets baselines and preserves cache stubs; `fullReset()` clears everything and sets `_needsBaselineInit` for zero-start counting.
  `GMTracker` 新增每对话调用基线（`_callBaselines` Map）实现额度周期隔离。`_buildSummary()` 使用 `calls.slice(baseline)` 仅计入当前周期调用。基线通过 `GMTrackerState.callBaselines` 跨会话持久化。`reset()` 设置基线并保留缓存；`fullReset()` 清空一切，设 `_needsBaselineInit` 从零计数。

- **Quota Pool Deduplication / 配额池去重**: `QuotaTracker.processUpdate()` now groups models sharing the same `resetTime` into pools. Only one representative per pool is tracked (lowest fraction, alphabetical tie-break), preventing duplicate sessions in history from same-pool models (e.g., Claude Sonnet/Opus sharing quota).
  `processUpdate()` 按 `resetTime` 分组识别共享配额池的模型，每个池仅追踪一个代表（最低 fraction → 字母排序），避免同池模型在历史记录中产生重复 session。

- **Quota Pool Model Labels / 配额池模型标签**: `QuotaSession` now includes `poolModels?: string[]` field collecting display labels of all models in the same quota pool. `processUpdate()` builds a `poolLabelsForModel` map and injects it into sessions at creation and during tracking updates. The Quota Tracking tab renders additional pool members as `.pool-badge` tags next to the primary model label.
  `QuotaSession` 新增 `poolModels` 字段，收集同配额池所有模型的显示标签。`processUpdate()` 构建 `poolLabelsForModel` 映射并注入到 session。额度追踪标签页将额外的池成员渲染为紫色 `.pool-badge` 标签。

- **Debug / Testing Section in Settings / 设置中的调试测试区块**: New section with two developer tools: "Simulate Quota Reset" (archives Activity + GM + Cost to Calendar, then resets baselines) and "Clear GM Data & Baselines" (nuclear reset, baselines all existing API data on next fetch).
  设置标签新增调试区块：「模拟额度重置」（归档当前数据到日历后重置基线）和「清除 GM 数据和基线」（核重置，下次获取时基线化所有 API 数据）。

- **Default Pricing Table / 默认价格表**: Pricing tab now shows an editable default pricing table even when no GM data is available, via `buildDefaultPricingTable()`. Users can configure custom prices before any AI conversations.
  Pricing 标签在无 GM 数据时也显示可编辑的默认价格表，用户可以提前配置自定义价格。

- **Immediate First Poll / 即时首轮询**: `activate()` now triggers `pollContextUsage()` → `pollActivity()` chain immediately, reducing panel data readiness from ~6s to ~1-2s. Scheduled polls continue in parallel; `isPolling`/`isActivityPolling` guards prevent duplication.
  `activate()` 末尾立即触发 poll 链，将面板数据就绪时间从 ~6s 降至 ~1-2s。常规定时轮询照常并行运行，防重入保护防止重复。

- **`devPersistActivity` Command / 持久化活动状态命令**: New internal command `antigravity-context-monitor.devPersistActivity` persists the current `activityTracker` state to `globalState`. Called by `clearActivityData` to ensure the cleared state survives extension reload/reinstall.
  新增内部命令，将当前 `activityTracker` 状态持久化到 `globalState`。由 `clearActivityData` 调用，确保清空状态在重载/重装后不被还原。

### Fixed / 修复

- **🔥 IDLE Conversations GM Data Lost After Restart / 重启后 IDLE 对话 GM 数据丢失**: Fixed critical bug where `serialize()` strips `calls[]` for storage efficiency, but `fetchAll()` skipped IDLE conversations with matching `totalSteps` — never re-fetching their calls. After restart, only RUNNING conversations had GM data; all IDLE conversations showed 0 calls. Fix: skip condition now requires `cached.calls.length > 0`, forcing a one-time re-fetch for restored stubs with empty calls.
  修复严重 Bug：`serialize()` 为节省空间剥离 `calls[]`，但 `fetchAll()` 跳过 `totalSteps` 匹配的 IDLE 对话，永不重新获取。重启后仅 RUNNING 对话有 GM 数据，所有 IDLE 对话显示 0 调用。修复：跳过条件增加 `calls.length > 0`，restore 后空 calls 的 IDLE 对话在首次 `fetchAll()` 时自动回填。

- **🔥 Settings Tab Buttons/Toggles Unresponsive / 设置标签按钮和开关无响应**: Fixed critical bug where `updateTabs` incremental refresh replaced Settings tab `innerHTML` every 3-5s, destroying all event listeners on toggles, dev buttons, and inputs. Fix: Settings tab excluded from `buildTabContents()` incremental updates; only rebuilt during full HTML renders (panel open, language switch, user actions).
  修复严重 Bug：`updateTabs` 增量刷新每 3-5 秒替换 Settings 标签的 `innerHTML`，销毁所有 toggle、按钮、输入框的事件监听器。修复：Settings 从增量更新中排除，仅在完整 HTML 重建时渲染。

- **Panel Shows Stale GM Data After Quota Reset / 额度重置后面板显示陈旧 GM 数据**: Fixed desync where `onQuotaReset` set `extension.ts lastGMSummary = null` but `pollContextUsage()`'s `updateMonitorPanel()` call didn't pass `lastGMSummary`, leaving the panel's cached copy unchanged. Both `updateMonitorPanel` calls in `pollContextUsage()` (idle path and normal path) now pass `lastGMSummary`.
  修复同步问题：`onQuotaReset` 清空了 `extension.ts` 的 `lastGMSummary`，但 `pollContextUsage()` 的 `updateMonitorPanel()` 不传该参数，面板缓存未更新。修复：两处 `updateMonitorPanel` 调用均补全 `lastGMSummary`。

- **GM Change Detection Failure on null→empty / null→空 summary 变更检测失败**: Fixed edge case where `lastGMSummary = null` after reset, then `fetchAll()` returns `totalCalls=0` — `0 !== (null?.totalCalls ?? 0)` evaluated to false, leaving `lastGMSummary` permanently null. Fix: explicit `!lastGMSummary` check triggers update when transitioning from null to any valid summary.
  修复边界情况：`lastGMSummary = null` 后 `fetchAll()` 返回 `totalCalls=0`，`0 !== (null?.x ?? 0)` 恒 false，`lastGMSummary` 永留 null。修复：`!lastGMSummary` 显式判断确保从 null 过渡到有效对象。

- **Old Version Upgrade Shows Archived Data / 旧版升级显示归档数据**: Fixed migration issue where upgrading from pre-callBaselines version (no `callBaselines` in persisted state) caused all historical API data to display unfiltered. `restore()` now sets `_needsBaselineInit = true` when `callBaselines` is absent, baselining all existing API data on first fetch.
  修复迁移问题：从无 `callBaselines` 的旧版升级后，所有 API 历史数据无过滤显示。`restore()` 检测到缺少 `callBaselines` 时设置 `_needsBaselineInit = true`，首次获取时自动基线化。

- **🔥 Calendar Data Persists After Clear + Reinstall / 清除后重装日历数据残留**: Fixed critical bug where calendar highlights reappeared after "Clear Activity Data" → extension reinstall. Root cause: `importArchives()` ran on every `activate()`, re-populating `DailyStore` from `activityTracker.getArchives()` unconditionally. Also `clearActivityData` was missing `dailyStore.clear()` and didn't persist the cleared `activityTracker` state. Fix: (1) `DailyStoreState` now includes `backfilled?: boolean` flag; `importArchives()` skips entirely when `_backfilled` is true, and sets it after first run. (2) `clear()` sets `_backfilled = true` to prevent re-import. (3) `clearActivityData` now calls `dailyStore.clear()` and `devPersistActivity`.
  修复严重 Bug：「清除活动数据」后重装插件，日历高亮重新出现。根因：`importArchives()` 在每次 `activate()` 时无条件从 `activityTracker.getArchives()` 回填日历。且 `clearActivityData` 未调用 `dailyStore.clear()`、未持久化清空后的 activityTracker 状态。修复：① `DailyStoreState` 新增 `backfilled` 标记，`importArchives()` 检测到后跳过，首次执行后设置；② `clear()` 设置 `backfilled=true` 阻止重新回填；③ `clearActivityData` 联动 `dailyStore.clear()` + `devPersistActivity`。

- **Calendar Data Duplication from Live Snapshot / live-snapshot 导致日历数据重复**: Removed the live-snapshot code path from `extension.ts activate()` that wrote current active session data into `DailyStore` on every activation. Calendar data is now written exclusively via `onQuotaReset` callback (authoritative) and `importArchives` one-time cold-start backfill, eliminating duplicate cycle entries.
  移除 `extension.ts activate()` 中的 live-snapshot 数据写入路径。日历数据现仅通过 `onQuotaReset` 回调（权威来源）和 `importArchives` 一次性冷启动回填写入，消除重复周期条目。

### Changed / 变更

- **Removed `gm-panel.ts` / 删除 GM 面板**: Content merged into `activity-panel.ts`. Functions `buildPerformanceChart`, `buildCacheEfficiency`, `buildContextGrowth`, `buildConversations` migrated. Exports renamed: `buildActivityTabContent` → `buildGMDataTabContent`, `getActivityTabStyles` → `getGMDataTabStyles`.
  内容合并到 `activity-panel.ts`。四个 GM 区块构建函数迁移。导出重命名。

- **Removed `statusBar.showActivity` and `activityDisplayMode` / 移除状态栏活动指标配置**: Removed `statusBar.showActivity` toggle and `activityDisplayMode` radio (global/currentModel) from both `package.json` configuration and Settings tab UI. Related script handlers also removed.
  从 `package.json` 和设置标签中移除 `statusBar.showActivity` 开关和 `activityDisplayMode` 单选框。相关脚本处理也一并移除。

- **`showActivityPanel` command now opens GM Data tab / 活动面板命令现在打开 GM 数据标签**: The command `antigravity-context-monitor.showActivityPanel` now sets `initialTab` to `'gmdata'` instead of `'activity'`.
  命令现在将 `initialTab` 设为 `'gmdata'`。

- **`clearActivityData` Full-Chain Cleanup / 清除活动数据全链路清理**: "Clear Activity Data" now also clears `DailyStore` (calendar data), persists the cleared `activityTracker` state to `globalState`, resets quota tracking states, clears quota history, and triggers `devClearGM`. All data subsystems are synchronized.
  「清除活动数据」现在联动清除 `DailyStore`（日历数据）、持久化清空后的 `activityTracker` 状态、重置额度追踪、清空额度历史、触发 `devClearGM`。所有数据子系统完全同步。

- **`importArchives` One-Time Migration / 归档导入一次性迁移**: `DailyStore.importArchives()` is now a one-time operation. Once backfill completes, a `backfilled` flag is persisted to `globalState`, preventing subsequent `activate()` calls from re-importing cleared data. `clear()` also sets this flag.
  `DailyStore.importArchives()` 现为一次性操作。回填完成后持久化 `backfilled` 标记到 `globalState`，防止后续 `activate()` 重新导入已清除的数据。`clear()` 也设置此标记。

### Tests / 测试

- Added `poolModels` population test in `quota-tracker.test.ts`.
  在 `quota-tracker.test.ts` 中新增 `poolModels` 填充测试。
- Total test count: 75 (was 67 in v1.12.2).
  测试总数：75（v1.12.2 为 67）。


## [1.13.0] - 2026-03-22

### Fixed / 修复

- **🔥 Remote-WSL LS Discovery / 远程 WSL 语言服务器发现**: When connected via Remote-WSL, the Antigravity IDE spawns a separate `language_server_linux_x64` process **inside** the WSL distro. Previously, the extension (running on the Windows UI side via `extensionKind`) only discovered the Windows-side LS, completely missing the WSL LS and its trajectory data. The extension now detects `vscode-remote://wsl+<distro>/...` workspace URIs, runs `wsl -d <distro> -- ps aux` to locate the LS inside WSL, extracts connection info (CSRF token, PID), discovers listening ports via `ss -tlnp`, and probes them from Windows via localhost (WSL2 auto-forwarding). This resolves the "idle / 0k/1M" display in Remote-WSL workspaces.
  通过 Remote-WSL 连接时，Antigravity IDE 会在 WSL 发行版**内部**启动独立的 `language_server_linux_x64` 进程。此前扩展（通过 `extensionKind` 运行在 Windows UI 端）只发现 Windows 端的 LS，完全遗漏了 WSL 内的 LS 及其对话数据。现在扩展检测到 `vscode-remote://wsl+<distro>/...` 工作区 URI 后，通过 `wsl -d <distro> -- ps aux` 定位 WSL 内的 LS，提取连接信息（CSRF token、PID），通过 `ss -tlnp` 发现监听端口，然后从 Windows 通过 localhost 探测（WSL2 自动端口转发）。解决了 Remote-WSL 工作区中显示"空闲 / 0k/1M"的问题。

### Added / 新增

- **`extractWslDistro()` helper**: Extracts WSL distro name from `vscode-remote://` URIs, handling both URL-encoded (`wsl%2Bubuntu`) and raw (`wsl+Ubuntu`) formats.
  新增 `extractWslDistro()` 辅助函数，从 `vscode-remote://` URI 中提取 WSL 发行版名称，兼容 URL 编码和原始格式。

- **`discoverWslLanguageServer()` function**: Complete WSL-side LS discovery pipeline: process scanning → workspace_id matching → CSRF/PID extraction → port discovery → RPC probing.
  新增 `discoverWslLanguageServer()` 函数，完整的 WSL 端 LS 发现流程：进程扫描 → workspace_id 匹配 → CSRF/PID 提取 → 端口发现 → RPC 探测。

## [1.13.1] - 2026-03-22

### Added / 新增

- **Incremental Refresh (PostMessage) / 增量刷新（PostMessage）**: Auto-refresh no longer replaces the entire WebView HTML. Instead, `updateMonitorPanel()` sends tab contents via `postMessage`, and the frontend updates each tab pane's `innerHTML` in-place. Scroll position, `<details>` expand states, disclaimer banner, and all UI state are preserved naturally. Full HTML rebuild only occurs on first show and user-initiated actions (language switch, clear data, etc.). Interactive elements (copy JSON, pricing save/reset, switch-tab links, privacy mask) are re-bound after each incremental update.
  自动刷新不再替换整个 WebView HTML。`updateMonitorPanel()` 通过 `postMessage` 发送标签页内容，前端仅更新各标签页的 `innerHTML`。滚动位置、`<details>` 展开状态、免责声明横幅等 UI 状态天然保持。

- **Kill Native Number Input Spinners / 消灭原生数字输入箭头**: Added global CSS to hide WebKit/Firefox native spinner buttons on `input[type="number"]`. Applies to pricing custom input fields.
  全局 CSS 隐藏 `input[type="number"]` 原生上下箭头。

- **Data Disclaimer Banner / 数据声明横幅**: Collapsible disclaimer banner at the top of the monitor panel. Explains that data is derived from internal interfaces, provided best-effort, and not officially endorsed. Uses `<details>` for keyboard accessibility, amber-toned styling. Collapsed by default. Bilingual via `tBi()`.
  监控面板顶部新增可折叠数据声明横幅。说明数据通过内部接口获取，为尽力估算，非官方认可。默认折叠，琥珀色调。

- **Calendar Tab — Daily History / 日历标签页 — 每日历史**: New 8th tab in WebView panel. Displays a 7×6 calendar grid with data indicators (dots on days with activity). Click any day to expand and view per-cycle details including Activity stats (reasoning/tools/tokens), GM data (calls/credits), and cost estimates. Month navigation with ◀/▶ buttons. All-time summary card with aggregated stats.
  WebView 面板新增第 8 个「日历」标签页。7×6 日历网格，有活动的日期显示圆点指示器。点击日期展开查看逐周期详情：活动统计、GM 数据、费用估算。支持月份前后导航。历史汇总卡片。

- **`daily-store.ts` — Daily Store Data Layer / 每日存储数据层**: New module managing per-day aggregation of Activity + GM + Pricing snapshots. Persisted via globalState. Auto-trims records older than 90 days. Snapshots captured automatically at quota reset (archiveAndReset hook).
  新增每日存储数据层：按天聚合 Activity + GM + Pricing 快照，globalState 持久化，90 天自动清理，配额重置时自动捕获。

- **`webview-calendar-tab.ts` — Calendar UI Builder / 日历 UI 构建器**: New module rendering Calendar tab HTML: month navigation, calendar grid, expandable day detail panels, cycle cards, overall summary.
  新增日历标签页 UI：月份导航、日历网格、可展开日期详情面板、周期卡片、历史汇总。

- **Retroactive Archive Import / 历史归档回溯导入**: `DailyStore.importArchives()` method imports existing `ActivityArchive` history into the calendar on startup. Uses `startTime`-based dedup for idempotent re-import across restarts. Also snapshots the current active session into today.
  新增 `importArchives()` 方法，启动时回溯导入已有活动归档到日历。按 `startTime` 去重，重启幂等。同时快照当前活跃会话到今天。

- **Calendar: Per-Model Cycle Detail / 日历: 逐模型周期详情**: Each cycle card now shows per-model breakdown rows with color-coded SVG stat chips: reasoning (purple), tools (blue), errors (red), est-steps (yellow), tokens (green). Data stored via new `ModelCycleStats` interface in `DailyCycleEntry.modelStats`.
  日历周期卡片增加逐模型细分行，含彩色 SVG 图标 stat chips（推理/工具/错误/步数估算/Token）。

- **Pricing: Cost Overview Visualization / 价格: 费用概览可视化**: New visual section above the cost table: 4 highlight cards (Total Cost, Top Spender, Avg/Call, Models) + stacked bar chart per model showing Input/Output/Cache/Thinking cost breakdown with color-coded segments and legend.
  价格标签新增费用概览可视化区域：4 个亮点卡片 + 逐模型堆叠条形图（Input/Output/Cache/Thinking 分色段 + 图例）。

- **GM Tracker Persistence / GM 追踪器持久化**: `GMTracker` now supports `serialize()` / `restore()` for cross-session persistence via globalState. `serialize()` strips raw `calls[]` arrays (~1.4KB vs 537KB full). Restored on activate, cached summary available instantly via `getCachedSummary()`.
  `GMTracker` 新增 `serialize()` / `restore()` 方法，通过 globalState 跨会话持久化。`serialize()` 剥离原始 `calls[]` 数组（体积 ~1.4KB vs 完整 537KB）。启动时恢复，`getCachedSummary()` 即时可用。

- **Calendar: GM Per-Model Breakdown / 日历: GM 逐模型明细**: Each cycle card now includes a GM Breakdown section showing per-model stats with color-coded chips: calls, credits, avg TTFT, cache hit rate, estimated cost (USD), and token counts (input/output/thinking). Data stored via new `GMModelCycleStats` interface in `DailyCycleEntry.gmModelStats`.
  日历周期卡片新增 GM Breakdown 区域，逐模型显示：调用次数、积分、平均 TTFT、缓存命中率、估算费用（USD）、token 数。数据存储于新的 `GMModelCycleStats` 接口。

### Fixed / 修复

- **🔥 GM Data Flickering Between Poll Paths / GM 数据在双轮询路径间闪烁**: Fixed critical bug where GM data in the model statistics panel flickered on/off every few seconds. Root cause: `pollContextUsage` (5s) called `updateMonitorPanel` *without* GM overrides, while `pollActivity` (3s) called it *with* GM data — the context poll overwrote the activity poll's GM data. Fix: `getSummary()` now uses persistent `_gmTotals`/`_gmModelBreakdown` caches populated by `injectGMData()`, and the redundant global override in `pollActivity()` was removed.
  修复严重 Bug：模型统计面板中的 GM 数据每隔几秒闪烁消失。根因：`pollContextUsage`（5s）和 `pollActivity`（3s）分别调用 `updateMonitorPanel`，前者不带 GM 数据，覆盖了后者注入的 GM 数据。修复：`getSummary()` 使用 `injectGMData()` 填充的持久缓存，移除 `pollActivity()` 中的冗余全局覆盖。

- **🔥 Sub-Agent Data Stale After Reload / 重载后子智能体数据过时**: Fixed critical bug where sub-agent data (FLASH_LITE) only showed data for the first checkpoint or went missing entirely after extension reload. `restore()` migration logic was too lenient — it didn't trigger re-warm-up when `subAgentTokens` contained stale data or when new GM persistence fields were absent. Now checks `subAgentTotalCount < totalCheckpoints * 0.5` and `!data.gmTotals` as additional nuclear reset triggers.
  修复严重 Bug：子智能体数据（FLASH_LITE）在扩展重载后仅显示第一个 checkpoint 数据或完全消失。`restore()` 迁移逻辑过于宽松。现在额外检查子智能体计数比和 GM 持久化字段缺失作为 nuclear reset 触发条件。

- **Nuclear Reset Missing `_sampleDist` Cleanup / Nuclear Reset 遗漏清理采样分布**: Fixed anti-intuitive bug where `archiveAndReset()` and the nuclear reset path in `restore()` did not clear `_sampleDist` and `_sampleTotal`. Stale sampling distribution ratios from before the reset could pollute step type estimation after re-warm-up.
  修复反直觉 Bug：`archiveAndReset()` 和 `restore()` 的 nuclear reset 路径未清理 `_sampleDist`/`_sampleTotal` 采样分布，导致旧的采样比例可能影响 re-warm-up 后的步骤类型估算。

- **🔥 GM Data Duplication on Quota Reset / 额度重置时 GM 数据重复**: Fixed critical bug where `gmTracker` and `lastGMSummary` were never reset during quota cycles. This caused the same full GM dataset and associated per-model costs to be archived into `dailyStore` on every quota reset, producing duplicate entries in the calendar. Now `gmTracker.reset()` + `lastGMSummary = null` are called after `dailyStore.addCycle()`, ensuring each cycle archives its own GM data and starts fresh.
  修复严重 Bug：`gmTracker` 和 `lastGMSummary` 在额度周期中从不清零，导致每次额度重置都将相同的完整 GM 数据和费用写入日历，产生重复记录。现在在 `dailyStore.addCycle()` 后调用 `gmTracker.reset()` + `lastGMSummary = null`，确保每个周期独立归档、从零开始。

- **GM Cache Full-Clear on Quota Reset / 额度重置时 GM 缓存完整清零**: `gmTracker.reset()` now clears `_cache` (all cached conversation GM data) in addition to `_lastSummary`. Previously, the cache was intentionally preserved to avoid re-fetching, but this caused the GM panel to re-aggregate ALL historical calls after a reset — appearing as if data never zeroed out. Activity Tracker correctly baselines per-cycle but GM did not. Calendar already archives the pre-reset GM snapshot via `dailyStore.addCycle()`, so no data is lost. The one-time RPC re-fetch cost on next poll is negligible (quota resets occur every 5h–7d).
  `gmTracker.reset()` 现在完整清空 `_cache`（所有缓存的 GM 对话数据）。此前缓存保留是为了避免重复拉取 RPC，但导致 GM 面板在重置后重新聚合全部历史调用——看起来永远不归零。Activity 正确按周期基线切割，GM 却没有。日历已通过 `dailyStore.addCycle()` 归档重置前快照。下次轮询的一次性 RPC 重拉代价可忽略。

- **Monitor Tab Scroll Jumping to Middle / 监控面板滚动跳到中间**: Fixed page-level scroll jumping to wrong position on Monitor tab during auto-refresh. Root cause: `innerHTML` replacement collapsed `<details>` elements (Raw JSON ~10KB), drastically shrinking page height. The subsequent `scrollTop` read on inner elements forced a browser layout at the wrong height, permanently adjusting page scroll. Fix: reordered the `updateTabs` handler to restore `details[id]` open states **immediately** after `innerHTML` swap, before any layout-forcing DOM reads.
  修复监控面板自动刷新时页面滚动跳到中间。根因：`innerHTML` 替换使 `<details>` 塌缩（Raw JSON ~10KB）→ 页面高度骤缩 → `scrollTop` 读取强制布局 → 浏览器调整滚动。修复：`updateTabs` 中 details 恢复提前到 innerHTML 替换紧跟之后。

- **Inner Scrollable Element State Loss / 内部可滚动元素状态丢失**: Fixed inner scroll position of `.raw-json`, `.act-timeline`, `.details-body` elements resetting to top on each auto-refresh. These elements have their own scrollbars (CSS `overflow`) — when their parent `innerHTML` is replaced, the new elements start at `scrollTop: 0`. Fix: save `scrollTop` of all known scrollable selectors before DOM swap, restore after details are reopened.
  修复 `.raw-json` 等内部可滚动元素的滚动位置在每次刷新时归零。在 DOM 替换前保存、details 恢复后还原。

- **Per-Tab Page Scroll Persistence / 逐标签页滚动位置保持**: `switchTab()` now saves the outgoing tab's `window.scrollY` into `tabScrolls[tab]` and restores the incoming tab's scroll position via double `requestAnimationFrame` + `setTimeout` fallback for layout stabilization. Guards against saving `scrollY = 0` during DOM teardown.
  `switchTab()` 切换标签页时保存/恢复逐标签页的页面滚动位置。双 `requestAnimationFrame` + `setTimeout` 后备确保布局稳定后再恢复。

- **🔥 stepIndex Absolute Index Alignment / stepIndex 绝对索引对齐**: Fixed critical bug where `_recentSteps` used 0-based array indices as `stepIndex` while GM `stepIndices` used absolute conversation indices. When Steps API returns a windowed subset (e.g., 416 of 576 steps), the array index `[0..415]` misaligned with GM's `[160..575]`. Now all 5 stepIndex assignment sites use `offset = totalSteps - fetchedSteps.length` to produce absolute indices, enabling correct GM annotation and virtual event generation.
  修复严重 Bug：`_recentSteps` 的 `stepIndex` 使用 0-based 数组下标，而 GM 使用绝对索引。当 Steps API 返回窗口子集时（如 576 步返回 416），数组下标 `[0..415]` 与 GM 的 `[160..575]` 无法对齐。现在 5 处 stepIndex 赋值全部使用 `offset = totalSteps - fetchedSteps.length` 计算绝对索引。

- **Timeline GM Tags Reasoning-Only / 时间线 GM 标签仅 reasoning 显示**: GM precision tags (IN/OUT/TTFT/cache) now only display on 🧠 reasoning steps. Tool steps sharing the same LLM call no longer show duplicate GM data, reducing visual noise.
  GM 精确数据标签（IN/OUT/TTFT/cache）现在仅在 🧠 reasoning 步骤显示。共享同一 LLM 调用的工具步骤不再重复显示。


### Changed / 变更

- **Sub-Agent Card Enhancement / 子智能体卡片增强**: `SubAgentTokenEntry` interface extended with `cacheReadTokens`, `compressionEvents`, and `lastInputTokens` fields. Activity panel sub-agent card now displays: Cache Read tokens, Avg Input per Checkpoint (computed), and compression event count (when > 0, shown in orange). Compression detection uses ≥30% inputTokens drop between consecutive checkpoints.
  `SubAgentTokenEntry` 接口新增 `cacheReadTokens`、`compressionEvents`、`lastInputTokens` 字段。活动面板子智能体卡片新增显示：缓存读取 token、每检查点平均输入（计算值）、压缩次数（>0 时橙色高亮）。压缩检测标准：相邻检查点 inputTokens 下降 ≥30%。

- **`daily-store.ts`**: Added `GMModelCycleStats` interface with `estimatedCost` field. `addCycle()` now accepts `costPerModel` parameter to archive per-model cost breakdown alongside GM model breakdown.
  新增 `GMModelCycleStats` 接口（含 `estimatedCost` 字段）。`addCycle()` 新增 `costPerModel` 参数，归档逐模型费用明细。

- **`extension.ts`**: `onQuotaReset` callback now extracts per-model costs from `pricingStore.calculateCosts()`, passes them to `dailyStore.addCycle()`, then resets GM state (`gmTracker.reset()` + `lastGMSummary = null` + persist). GM state also saved in dispose and 30s throttle.
  `onQuotaReset` 回调现提取逐模型费用并传入 `dailyStore.addCycle()`，随后清零 GM 状态并持久化。dispose 和 30s 节流中也保存 GM。

- **History Tab → Quota Tracking / 历史 → 额度追踪**: Renamed "History" tab to "Quota Tracking" (额度追踪). Removed archived quota sessions and usage history sections (migrated to Calendar). Tab now only contains quota tracking toggle and active tracking.
  「历史」标签更名为「额度追踪」。移除归档历史和使用历史区块（已迁移至日历）。标签仅保留额度追踪开关和活跃追踪。

- **Removed `buildArchiveHistory` / 移除归档历史构建函数**: Deleted `buildArchiveHistory()` and `formatDateShort()` from `activity-panel.ts`, along with Archive History CSS (~140 lines). Data now fully served by Calendar tab via `DailyStore`.
  从 `activity-panel.ts` 删除 `buildArchiveHistory()`、`formatDateShort()` 及 Archive History CSS（约 140 行）。数据已由日历标签的 `DailyStore` 完全承载。

- **`webview-panel.ts`**: Registered Calendar as 8th tab, added calendar CSS, DailyStore parameter, month navigation and clear history message handlers.
  注册日历为第 8 个标签页，集成 CSS、DailyStore 参数、月份导航和清空历史消息处理。

- **`webview-script.ts`**: Replaced per-element click handlers with event delegation on `document.body` using `target.closest()` for robust child-element detection. Added `calendarSelectedDate` to `vscode.setState()` persistence — expanded panel and cell highlight now survive auto-refresh. Restored panels skip `calFadeIn` animation to prevent visual flicker.
  使用 `document.body` 事件委托替代逐元素绑定，`closest()` 精确匹配。展开日期存入 `vscode.setState()` — 面板自动刷新不再丢失展开状态。恢复时跳过淡入动画避免闪烁。



### Added / 新增

- **Pricing Tab — Model DNA & Custom Pricing / 价格标签页 — 模型 DNA 与自定义定价**: New "Pricing" tab in WebView panel. Displays model DNA cards (completionConfig, tools, promptSections, systemPrompt indicator, error/retry counts), cost estimation table, and **editable** custom pricing inputs with globalState persistence.
  WebView 面板新增「价格」标签页。展示模型 DNA 卡片、费用估算表、**可编辑**自定义价格输入（通过 globalState 持久化）。

- **`pricing-store.ts` — Pricing Data Layer / 定价数据层**: New module managing pricing data: DEFAULT_PRICING table (5 active models, sourced from official Claude/Google Cloud docs as of 2026-03-22), 3-tier fuzzy model lookup, cost calculation engine, PricingStore class with globalState persistence.
  新增定价数据层：DEFAULT_PRICING 表（5 个活跃模型，来源官方定价文档 2026-03-22）、三级模糊匹配、费用计算引擎、globalState 持久化。

- **`pricing-panel.ts` — Pricing UI Builder / 定价 UI 构建器**: New module rendering Pricing tab HTML: model DNA grid cards, cost summary table, editable pricing form with save/reset buttons.
  新增渲染价格标签页 HTML：模型 DNA 网格卡片、费用概要表、可编辑价格表单（含保存/重置按钮）。

- **Model DNA Capture / 模型 DNA 捕获**: Extended `gm-tracker.ts` GMCallEntry/GMModelStats interfaces with: `completionConfig` (maxTokens, temperature, topK/topP, stopPatterns), `systemPromptSnippet`, `toolNames`/`toolCount`, `promptSectionTitles`, `retries`, `errorMessage`/`errorCount`. New `GMCompletionConfig` interface and `parseCompletionConfig()` parser.
  扩展 `gm-tracker.ts` 接口，新增模型 DNA 字段和解析器。

### Refactored / 重构

- **Pricing code migrated from `gm-panel.ts`**: Removed legacy `DEFAULT_PRICING` table, `ModelPricing` interface, `findPricing()`, `buildCostSummary()`, `buildPricingTable()`, and all related CSS from `gm-panel.ts` (552 → 279 lines). All pricing/cost functionality now lives in `pricing-store.ts` + `pricing-panel.ts`.
  价格代码从 `gm-panel.ts` 迁移：删除旧的 DEFAULT_PRICING、ModelPricing 接口、findPricing、buildCostSummary、buildPricingTable 及相关 CSS（552 → 279 行）。所有价格/费用功能现在位于独立模块。

- **Removed built-in pricing reference section**: Deleted `buildBuiltInReference()` collapsible table from `pricing-panel.ts`. Default prices now shown inline in the editable table with "Built-in" source indicator.
  删除内置价格参考折叠区块。默认价格现在在可编辑表格中内联显示，标注「内置」来源。



### Added / 新增

- **GM Data Tab — Generator Metadata Analytics / GM 数据标签页 — 生成器元数据分析**: New "GM Data" tab in the WebView panel that calls `GetCascadeTrajectoryGeneratorMetadata` to fetch per-LLM-call data across all conversations. Displays 8 UI sections: Summary Bar, Model Cards, Cost Estimate, Performance Baseline, Cache Efficiency, Context Growth, Conversation Distribution, and Pricing Reference Table.
  WebView 面板新增「GM Data」标签页，调用 `GetCascadeTrajectoryGeneratorMetadata` 获取所有对话的逐次 LLM 调用数据。展示 8 个 UI 区块：汇总栏、模型卡片、费用估算、性能基线、缓存效率、上下文增长、对话分布、价格参考表。

- **Cost Estimation / 费用估算**: Per-model cost breakdown table calculating USD costs from token counts × public API pricing. Supports 5 token types: Input, Output, Cache Read, Cache Write, Thinking. Hover tooltips show raw token counts and per-token prices. Grand Total aggregated across all models.
  按模型费用明细表，使用 token 数 × 公开 API 价格计算 USD 费用。支持 5 种 token 类型：输入、输出、缓存读取、缓存写入、思考。悬停提示显示原始 token 数和单价。跨模型汇总总计。

- **Dynamic Pricing Reference Table / 动态价格参考表**: Pricing table dynamically displays only models captured in the current session — no hardcoded model list. Auto-matches prices from `pricing-store.ts` `DEFAULT_PRICING`; unmatched models show $0 with editable inputs in the Pricing tab.
  价格参考表仅动态展示当前会话捕捉到的模型。自动从 `pricing-store.ts` 匹配价格；未匹配模型显示 $0，可在 Pricing 标签页编辑。

- **`gm-tracker.ts` — GM Data Layer / GM 数据层**: New module (325 lines) implementing `GMTracker` class. Calls `GetCascadeTrajectoryGeneratorMetadata` RPC, parses `generatorMetadata[]` entries (stepIndices, responseModel, usage, TTFT, streaming duration, cache tokens, consumed credits), aggregates per-model stats (`GMModelStats`) and per-conversation data (`GMConversationData`), produces `GMSummary` for the panel layer. Includes smart caching to avoid redundant RPC calls.
  新增模块（325 行），实现 `GMTracker` 类。调用 `GetCascadeTrajectoryGeneratorMetadata` RPC，解析 `generatorMetadata[]` 条目（stepIndices、responseModel、usage、TTFT、流式时长、缓存 token、消耗积分），聚合每模型统计和每对话数据，生成 `GMSummary` 供面板层使用。包含智能缓存避免重复 RPC 调用。

- **`gm-panel.ts` — GM Data Panel / GM 数据面板**: New module (~280 lines) generating HTML for the GM Data tab. 6 builder functions: `buildSummaryBar`, `buildModelCards`, `buildPerformanceBaseline`, `buildCacheEfficiency`, `buildContextGrowth`, `buildConversationList`. CSS variables for styling, SVG charts for cache/context visualizations.
  新增模块（~280 行），生成 GM Data 标签页的 HTML。6 个构建函数。CSS 变量样式体系，SVG 图表用于缓存/上下文可视化。

### Documentation / 文档

- Updated `docs/ls-monitor-technical-notes.md`: Added `GetCascadeTrajectoryGeneratorMetadata` to RPC endpoint table. Added 5 new tech notes (#27-#31): generatorMetadata full structure, responseModel vs generatorModel precision, consumedCredits rules, cost estimation design, cacheCreationTokens vs cacheReadTokens.
  更新技术文档：RPC 端点表新增 `GetCascadeTrajectoryGeneratorMetadata`。新增 5 条技术笔记（#27-#31）：generatorMetadata 完整结构、responseModel 精度差异、积分规则、费用估算设计、缓存 token 区别。

- Updated `docs/project_structure.md`: Added `gm-tracker.ts`, `gm-panel.ts` module descriptions. Updated dependency graph and data flow diagram. Added `diag-scripts/` directory.
  更新项目结构文档：新增 `gm-tracker.ts`、`gm-panel.ts` 模块说明。更新依赖关系图和数据流图。补充 `diag-scripts/` 目录。

## [1.12.2] - 2026-03-21

### Fixed / 修复

- **🔥 Quota Reset Archive Fragmentation / 额度重置归档碎片化**: Refactored `onQuotaReset` callback from parameterless `() => void` to `(modelIds: string[]) => void`. Previously, each model's quota reset independently triggered `archiveAndReset()`, causing fragmented archives when multiple models in the same quota pool (e.g., Gemini Pro High + Low) reset simultaneously. Now `processUpdate()` batches all resets into a single callback with the full list of reset model IDs.
  重构 `onQuotaReset` 回调签名，从无参 `() => void` 改为 `(modelIds: string[]) => void`。此前同配额池内多模型（如 Gemini Pro High + Low）同时重置时各自独立触发归档，产生碎片化归档。现在 `processUpdate()` 在循环结束后批量收集所有重置模型，一次性触发回调。

- **Archive Debounce for Cross-Pool Resets / 跨池重置防抖合并**: Added 5-minute debounce interval (`MIN_ARCHIVE_INTERVAL_MS`) to `archiveAndReset()`. When different quota pools (e.g., Gemini pool and Claude pool) reset within 5 minutes of each other, the second archive merges into the first instead of creating a separate entry. Beyond 5 minutes, independent archives are created correctly.
  `archiveAndReset()` 新增 5 分钟防抖间隔。不同配额池（如 Gemini 池和 Claude 池）在 5 分钟内先后重置时，第二次归档合并到第一条而非创建独立条目。超过 5 分钟则正确创建独立归档。

- **Remote WSL Workspace Matching / 远程 WSL 工作区匹配**: `normalizeUri()` now strips `vscode-remote://` scheme+authority (e.g., `vscode-remote://wsl+Ubuntu/path` → `/path`) before comparison, so trajectory workspace filtering works correctly when the extension runs on the local (UI) side via `extensionKind`. `buildExpectedWorkspaceId()` similarly reconstructs remote URIs as `file://` before transformation. Previously, workspace matching silently failed in Remote-WSL, causing the panel to show "idle" with 0k/1M even though the LS was successfully connected.
  `normalizeUri()` 现在会剥离 `vscode-remote://` 协议和 authority（如 `vscode-remote://wsl+Ubuntu/path` → `/path`），使得扩展在本地（UI 端）运行时工作区过滤正确匹配。`buildExpectedWorkspaceId()` 同样将远程 URI 重构为 `file://` 后再转换。此前远程 WSL 下工作区匹配静默失败，导致面板显示"空闲"和 0k/1M，尽管 LS 已成功连接。

### Added / 新增

- **Archive Trigger Source Tracking / 归档触发来源追踪**: `ActivityArchive` interface now includes `triggeredBy?: string[]` field recording which model ID(s) triggered each archive. Backward compatible with older archives lacking this field.
  `ActivityArchive` 接口新增 `triggeredBy?: string[]` 字段，记录每条归档由哪些模型 ID 触发。向后兼容不含此字段的旧归档。

### Improved / 改进

- **Activity Panel SVG Icon Consistency / 活动面板 SVG 图标统一**: Replaced all remaining Emojis (🧠⚡💾❌📊🪙⏱∑🌐🔍📂📄✏️📋) in model stats, timeline, archive history, and accuracy notes with consistent inline SVG icons. Only the main status bar retains native Emojis for maximum visibility.
  活动面板中模型统计、时间线、归档历史、精度说明的所有残余 Emoji 统一替换为内联 SVG 图标。仅主状态栏保留原生 Emoji 以确保最高可见性。

- **Activity Panel Four-Section Layout / 活动面板四板块布局**: Reorganized the Activity tab into four logical sections: ① Summary + Recent Activity, ② Model Stats, ③ Model Distribution + Tool Ranking, ④ Context Growth + Conversation Breakdown. Uses CSS Grid two-column layout with `auto-fit` responsive breakpoints.
  活动标签页重组为四个逻辑板块，使用 CSS Grid 双列布局 + `auto-fit` 响应式断点。

- **Summary Stat Tooltips / 快捷统计悬浮提示**: Each stat cell in the summary bar now has a `data-tooltip` hover tooltip (CSS `::after` pseudo-element) with bilingual descriptions.
  汇总栏每个统计格子新增 `data-tooltip` 悬浮提示（CSS `::after` 伪元素），中英双语说明。

- **Model Name Word-Wrap / 模型名自动换行**: Long model names in card headers now wrap instead of being truncated (`word-break: break-word; overflow-wrap: anywhere`).
  模型卡片标题中的超长模型名自动换行，不再被截断。

- **Archive Stat Chips / 归档统计气泡标签**: Per-model stats in usage history now use `.act-archive-stat-chip` bubble tags with rounded borders, subtle background, and hover highlight for visual separation.
  使用历史中的模型统计数字用气泡标签包裹（圆角边框 + 微妙背景 + hover 高亮），视觉上清晰分隔。

- **Context Growth Chart Enhancement / 上下文增长图表增强**: Fixed `height: 240px` with `flex: 1` fill. Increased SVG viewBox height, stronger gradient fill (`stop-opacity: 0.5`), and thicker stroke for better visual presence in split layouts.
  固定 240px 高度 + flex 填充。增大 SVG 高度、加深渐变填充、加粗折线，改善分栏布局中的视觉效果。

- **Monitor Panel Responsive Stat Grid / 监控面板响应式统计网格**: `.stat-grid` upgraded to `repeat(auto-fit, minmax(...))` for fluid column layout across different panel widths.
  `.stat-grid` 升级为流式自适应列布局。

### Removed / 移除

- **Activity Status Bar Item / 活动状态栏指标**: Removed the secondary status bar item (`ActivityStatusBarItem`) and its `statusBar.showActivity` configuration. The Activity tab is now accessed via the main status bar or command palette.
  移除第二状态栏指标及其 `statusBar.showActivity` 配置项。活动标签页现通过主状态栏或命令面板访问。

### Tests / 测试

- Added batching behavior test to `quota-tracker.test.ts`: verifies same-pool multi-model reset produces single callback with all model IDs.
  在 `quota-tracker.test.ts` 新增批量行为测试：验证同池多模型重置产生单次回调。
- Total test count: 67.
  测试总数：67。

## [1.12.1] - 2026-03-21

### Fixed / 修复

- **Remote WSL "LS not found" Fix / 远程 WSL「LS 未找到」修复**: Added `extensionKind: ["ui", "workspace"]` to `package.json`, telling VS Code to prefer running the extension on the **local (UI) side** where the Antigravity Language Server process lives. Previously, when connecting to WSL via VS Code Remote-WSL or Remote SSH, the extension defaulted to running on the remote side (`extensionKind` was missing, defaulting to `["workspace"]`), where no LS process exists — causing perpetual "LS not found" status. Users only need to reinstall the updated VSIX; no additional configuration required.
  在 `package.json` 中添加 `extensionKind: ["ui", "workspace"]`，告知 VS Code 优先在**本地（UI 端）**运行扩展——即 Antigravity 语言服务器进程所在的一侧。此前通过 VS Code Remote-WSL 或 Remote SSH 连接 WSL 时，扩展默认运行在远程端（`extensionKind` 缺失，默认为 `["workspace"]`），远程端没有 LS 进程，导致持续显示"LS not found"。用户只需重装新版 VSIX，无需额外配置。

### Improved / 改进

- **Remote Workspace URI Logging / 远程工作区 URI 日志**: `getWorkspaceUri()` now logs when a `vscode-remote://` workspace URI is detected, aiding diagnostics for remote connection scenarios.
  `getWorkspaceUri()` 现在在检测到 `vscode-remote://` 工作区 URI 时记录日志，便于远程连接场景的诊断排查。

## [1.12.0] - 2026-03-21

### Added / 新增

- **WSL (Windows Subsystem for Linux) Support / WSL 支持**: Full support for running the extension inside WSL via VS Code Remote-WSL. The extension now detects WSL environment via `/proc/version`, and uses Windows-side tools (`WMIC.exe`, `powershell.exe`, `netstat.exe`) through WSL interop for Language Server process and port discovery. Previously, the extension showed "LS not found" in WSL because Linux `ps` cannot see Windows host processes.
  WSL 环境下使用 VS Code Remote-WSL 时，扩展现已完全支持。扩展通过 `/proc/version` 检测 WSL 环境，并利用 WSL 互操作机制调用 Windows 端工具（`WMIC.exe`、`powershell.exe`、`netstat.exe`）进行语言服务器的进程和端口发现。此前在 WSL 中扩展因 Linux `ps` 无法看到 Windows 宿主进程而显示"LS not found"。

- **`isWSL()` Detection Function / `isWSL()` 检测函数**: New exported function in `discovery.ts` that detects WSL by reading `/proc/version` for Microsoft/WSL signatures. Result is cached for performance (file I/O only once).
  `discovery.ts` 中新增导出函数，通过读取 `/proc/version` 检测 Microsoft/WSL 签名。结果缓存以避免重复文件 I/O。

### Improved / 改进

- **Cross-Environment Process Discovery / 跨环境进程发现**: `discoverWindowsProcesses()` now dynamically selects executable paths — `/mnt/c/Windows/System32/wbem/WMIC.exe` in WSL vs `wmic` on native Windows. Port discovery similarly uses `/mnt/c/Windows/System32/netstat.exe` when in WSL.
  `discoverWindowsProcesses()` 现在动态选择可执行文件路径——WSL 中使用 `/mnt/c/Windows/System32/wbem/WMIC.exe`，原生 Windows 使用 `wmic`。端口发现同理，WSL 中使用 `/mnt/c/Windows/System32/netstat.exe`。

- **WSL-Aware Workspace ID / WSL 感知的工作区 ID**: `buildExpectedWorkspaceId()` now applies Windows-style transformations (colon hex-encoding `_3A_`, double-underscore collapse) when running in WSL, matching the Windows host LS's encoding.
  `buildExpectedWorkspaceId()` 在 WSL 中运行时应用 Windows 风格的转换（冒号十六进制编码 `_3A_`、连续下划线折叠），与 Windows 宿主 LS 的编码匹配。

### Tests / 测试

- Added `isWSL()` and `extractPortFromSs()` tests in `discovery.test.ts`.
  在 `discovery.test.ts` 中新增 `isWSL()` 和 `extractPortFromSs()` 测试。
- Total test count: 42 (was 40 in v1.11.3).
  测试总数：42（v1.11.3 为 40）。


## [1.11.3] - 2026-03-20

### Added / 新增

- **Independent Activity Polling / 独立 Activity 轮询**: Activity tracking now runs on a separate 3-second polling loop (`pollActivity()`), decoupled from the global 5-second poll. Changes trigger immediate UI refresh.
  Activity 追踪现在运行在独立的 3 秒轮询循环中（`pollActivity()`），与全局 5 秒轮询解耦。变化时立即刷新 UI。

- **Tool Name Display / 工具名称显示**: Timeline now prominently displays the tool name for each tool call (e.g., `gh/search_issues`, `view_file`, `run_command`). MCP tool names are extracted with namespace prefix.
  时间线现在为每个工具调用醒目显示工具名称（如 `gh/search_issues`、`view_file`）。MCP 工具名称提取含命名空间前缀。

- **Step Index Display / 步骤序号显示**: Each timeline entry shows its step index badge (e.g., `#142`), matching the LS internal step numbering for easier cross-referencing with diagnostic tools.
  时间线每条记录显示步骤序号标签（如 `#142`），与 LS 内部编号一致，方便与诊断工具交叉对照。

- **Diagnostic Scripts Documentation / 诊断脚本文档化**: Added comprehensive documentation for `diag-verify.ts` (static data integrity checks, 6 verification phases) and `diag-monitor.ts` (real-time step monitoring) in technical notes.
  在技术文档中新增 `diag-verify.ts`（静态完整性检查，6 个验证阶段）和 `diag-monitor.ts`（实时步骤监视）的完整文档。

- **Status Bar Activity Display Mode / 状态栏活动显示模式**: New `statusBar.activityDisplayMode` setting with radio buttons in the Settings tab. Choose between `global` (all models combined) and `currentModel` (stats for the active model only).
  新增 `statusBar.activityDisplayMode` 设置，设置页提供单选按钮切换。可选择「全局」（所有模型合计）或「当前模型」（仅显示当前使用模型的统计）。

- **Context Growth Trend / 上下文增长趋势图**: SVG area chart visualizing inputTokens across all CHECKPOINTs. Compression events (≥30% inputTokens drop) marked with red circles. Displayable when ≥2 checkpoints exist.
  SVG 面积图展示所有 CHECKPOINT 的 inputTokens 变化趋势。压缩事件（inputTokens 下降 ≥30%）以红色圆点标记。

- **Tool Ranking / 工具排行**: Top 10 tool usage visualized as CSS horizontal bar chart with 10-color rainbow palette (CSS classes, CSP-safe). Each bar's count displayed in matching color.
  Top 10 工具调用可视化为 CSS 水平条形图，10 色彩虹色阶（CSS class 定义，CSP 安全）。数字同色显示。

- **Conversation Breakdown / 对话分布**: Per-conversation stats showing step count and token usage (input/output). Tokens extracted from last CHECKPOINT cumulative snapshot.
  按对话维度统计步骤数和 token 用量（输入/输出），token 取自最后 CHECKPOINT 累积快照。

- **Summary Bar Enhancement / 汇总栏增强**: CSS Grid card layout with session duration, checkpoint count, toolReturnTokens. All emoji icons replaced with semantically accurate inline SVGs (lightbulb for reasoning, arrows for input/output).
  CSS Grid 卡片布局，新增会话时长、检查点数、工具返回 token。所有 emoji 图标替换为语义准确的 inline SVG（灯泡=推理、箭头=输入/输出）。

### Improved / 改进

- **RUNNING-Only Step Fetching / 仅拉取 RUNNING 对话步骤**: Incremental updates now only fetch steps for `RUNNING` conversations, skipping already-processed IDLE ones. Reduces unnecessary API calls.
  增量更新现在仅对 RUNNING 对话拉取步骤，跳过已处理的 IDLE 对话。减少不必要的 API 调用。

- **Precise Incremental Capture / 精确增量捕获**: Incremental path now re-fetches steps via `GetCascadeTrajectorySteps` instead of relying on `stepCount` delta estimation. Only steps beyond the API window (~500) use delta estimation.
  增量路径现在重新调用 `GetCascadeTrajectorySteps` 拉取步骤，而非依赖 `stepCount` delta 估算。仅超出 API 窗口的步骤使用估算。

- **Model Stats Accuracy Disclaimer / 模型统计精度说明**: When estimated steps exist, a note is shown below the "Model Stats" title clarifying that reasoning/tool/error counts are precisely recorded, while steps beyond the API window are estimates.
  当存在估算步骤时，在"模型统计"标题下方显示说明：推理回复、工具调用、错误等为精准记录；超出 API 窗口的为估算值。

- **Faster Quota Status Refresh / 额度状态快速刷新**: `STATUS_REFRESH_INTERVAL` reduced from 6 to 2 (user status now refreshes every ~10 seconds instead of ~30s), enabling quicker detection of quota changes reported by the API.
  `STATUS_REFRESH_INTERVAL` 从 6 降至 2（用户状态刷新间隔从约 30 秒缩短至约 10 秒），更快检测到 API 报告的额度变化。

### Fixed / 修复

- **Activity Panel Migration / 活动面板数据迁移**: Fixed missing data for context trend and conversation breakdown after upgrading. Three migration triggers in `restore()` force re-warm-up: missing subAgentTokens, empty checkpointHistory, or all-zero conversationBreakdown (caused by wrong field path `meta.cortexStepType` → corrected to `step.type`).
  修复升级后上下文趋势和对话分布数据缺失。`restore()` 中三个迁移条件强制 re-warm-up：缺少 subAgentTokens、checkpointHistory 为空、conversationBreakdown 全零（字段路径 `meta.cortexStepType` → 修正为 `step.type`）。

- **Tool Ranking Bar Rendering / 工具排行条形不渲染**: Fixed invisible bar chart caused by `<span>` elements lacking `display: block`. Added CSS class-based 10-color palette to avoid CSP-blocked inline styles.
  修复条形图不可见问题：`<span>` 元素缺少 `display: block` 导致 `width`/`height` 无效。颜色改用 CSS class 避免 CSP 阻止 inline style。

- **🔥 Ghost Model Attribution / 幽灵模型归属**: Fixed critical bug where `CHECKPOINT.modelUsage.model` always reported `MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE` regardless of the actual generating model, causing all token stats to be attributed to Flash Lite. Diagnosis across 5 conversations (29 CHECKPOINTs) confirmed 100% ghost attribution. Token attribution now uses `contextModel` (detected from `generatorModel` of surrounding steps) with priority: `contextModel` > `generatorModel` > `modelUsage.model` (fallback).
  修复关键 Bug：`CHECKPOINT.modelUsage.model` 始终报告 `FLASH_LITE`，与实际生成模型无关，导致所有 token 统计被错误归属。经 5 个对话（29 个 CHECKPOINT）诊断确认 100% 命中幽灵归属。Token 归属改用 `contextModel`（从相邻步骤的 `generatorModel` 检测），优先级：`contextModel` > `generatorModel` > `modelUsage.model`（兜底）。

- **🤖 Sub-Agent Token Transparency / 子智能体 Token 透明展示**: CHECKPOINT's `modelUsage.model` (e.g. Gemini 2.5 Flash Lite) is now tracked as sub-agent token consumption when it differs from the main generating model. A new "Sub-Agent Tokens" section appears in the Activity panel showing the sub-agent's display name, token counts (in/out), and checkpoint count. This makes the sub-agent's resource usage fully visible instead of hidden.
  当 CHECKPOINT 的 `modelUsage.model`（如 Flash Lite）与主生成模型不同时，现在作为子智能体 token 消耗单独追踪。活动面板新增"子智能体消耗"区域，展示模型名、Token 统计和检查点数量。子智能体资源消耗从此完全透明可见。

- **🔥 Instant Usage Detection at 100% / 100% 即时使用检测**: Completely reworked dynamic usage detection with three-layer strategy. **Layer 1 (Instant)**: On the very first poll, calculates `elapsedInCycle = maxTimeToReset − thisTimeToReset` across all models; if ≥10 min → model is immediately tracked with backDated startTime. **Layer 2 (Drift)**: If resetTime stays locked (no API refresh) for ≥10 min → model is tracked. **Layer 3 (Fraction)**: fraction < 100% → immediate tracking. Previously required waiting 10 minutes before any detection. *Verified over a full 5-hour live cycle with Claude + Flash models.*
  彻底重构动态使用检测，三层策略：**即时层**——首次 poll 即通过 `elapsedInCycle = maxTimeToReset − thisTimeToReset` 判断，≥10 分钟立即追踪并回溯开始时间；**Drift 层**——resetTime 锁定 10 分钟后触发；**Fraction 层**——fraction < 100% 直接追踪。此前需等待 10 分钟才能检测。*经 5 小时实机验证。*

- **Cycle Start Backdating / 周期开始时间回溯**: Both instant detection (100%) and fraction-drop detection (<100%) now backdate the session `startTime` to the estimated cycle start (`resetTime − maxTimeToReset`) instead of using the current poll time. Previously, sessions started at "now" which was misleading.
  即时检测（100%）和额度下降检测（<100%）路径现在都将 session 的 `startTime` 回溯到推算的周期开始时间（`resetTime − maxTimeToReset`），而非使用当前轮询时间。此前 session 从"当前时间"开始，具有误导性。

- **Persist/Restore Missing Fields / 持久化字段缺失**: Fixed `persist()` silently dropping `lastResetTime`, `baselineResetTime`, and `idleSince` from serialized ModelState. Added backward-compatible `restore()` backfill for older state data. Without these fields, dynamic detection logic produced incorrect drift calculations after extension reload.
  修复 `persist()` 序列化时静默丢失 `lastResetTime`、`baselineResetTime`、`idleSince` 三个字段的 Bug。为旧版状态数据添加了向后兼容的 `restore()` 回填逻辑。字段缺失导致重载后动态检测的 drift 计算完全错误。

- **Early Quota Tracking / 额度提前追踪**: Fixed critical delay where quota tracking only started after the fraction dropped below 100%. Now uses `isUnusedModel(resetTime)` to detect active models: when `resetTime` drifts more than 10 minutes from a full cycle (indicating usage), a tracking session is created immediately — even while the API still reports 100%. Previously, models could be used for 20+ minutes before any tracking began.
  修复额度追踪仅在 fraction 低于 100% 后才启动的严重延迟问题。现在通过 `isUnusedModel(resetTime)` 检测活跃模型：当 resetTime 偏离满周期超过 10 分钟（表明已被使用）时，立即创建追踪 session——即使 API 仍报告 100%。此前模型可能被使用 20 多分钟后追踪才开始。

- **Tracking State 100% Reset False Positive / 追踪状态 100% 误判重置**: Fixed bug where early-started tracking sessions (at 100%) were immediately archived on the next poll because `fraction >= 1.0` in the `tracking` state was unconditionally treated as a quota reset. Now checks `lastFraction`: if the previous fraction was also 100% (quota hasn't dropped yet), the session continues tracking instead of being falsely archived.
  修复提前启动的追踪 session（100%）在下一次轮询时被立即归档的 Bug。原因是 `tracking` 状态中 `fraction >= 1.0` 被无条件视为额度重置。现在检查 `lastFraction`：如果上一次 fraction 也是 100%（额度尚未下降），session 继续追踪而非被错误归档。

- **New Conversation First Message Delay / 新对话首消息延迟**: Fixed bug where new conversations with initial `stepCount=0` created empty tracking entries, causing the first message to be skipped until the second poll cycle.
  修复新对话 `stepCount=0` 时创建空的追踪条目，导致首条消息在第二次轮询才出现的 Bug。

- **Warm-up Swallows First Message / Warm-up 吞噬首消息**: Fixed warm-up phase consuming all existing steps with `emitEvent=false`, making the first user message invisible in "Recent Activity" timeline. Now injects last 30 steps from RUNNING conversations after warm-up using `_injectTimelineEvent()`.
  修复 Warm-up 阶段用 `emitEvent=false` 处理全部步骤导致首条用户消息不显示的问题。现在 warm-up 后对 RUNNING 对话注入最近 30 步。

- **Conversation Switch / Rollback / Resend Not Recorded / 切换/回退/重发对话不录入**: Fixed `statusChanged` detection being blocked by early skip logic (`currSteps <= processedIndex`). Now detects `IDLE→RUNNING` transitions before any skips, handles `stepCount` decrease (rollback/resend), and injects recent timeline events on conversation resume.
  修复 `statusChanged` 检测被早期跳过逻辑拦截的问题。现在在所有跳过之前检测状态变化，处理 stepCount 减少（回退/重发），切换对话时注入近期时间线事件。

- **Empty Reasoning Steps / 推理步骤空内容**: Reasoning timeline entries with empty `response` now show "正在思考" fallback text when `thinkingDuration` is present, instead of appearing blank.
  推理时间线条目 response 为空时，若存在 `thinkingDuration` 则显示"正在思考"回退文本，不再显示空白行。

- **Thinking Duration Removed from Timeline / 移除时间线思考时间**: Removed per-step thinking duration display from timeline as it was inaccurate with 3-second polling (captures partial values). Aggregate `thinkingTimeMs` in model stats retained.
  移除时间线中每步思考时间显示（3 秒轮询捕获的是部分值，不准确）。模型统计中的聚合 `thinkingTimeMs` 保留。

### Documentation / 文档

- Added gotcha #22 (Ghost Model Attribution) to `docs/ls-monitor-technical-notes.md`.
  在技术文档中新增踩坑记录 #22（幽灵模型归属）。

- Added `diag-conversation.ts` v2.0 diagnostic script with batch analysis capability.
  新增 `diag-conversation.ts` v2.0 诊断脚本，支持批量对话分析。

- Updated `docs/ls-monitor-technical-notes.md`: Architecture diagram reflects dual polling, added 9 new gotcha records (#12-#20), diagnostic scripts section, new step types (TASK_BOUNDARY, NOTIFY_USER).
  更新技术文档：架构图反映双轮询，新增 9 条踩坑记录（#12-#20），诊断脚本章节，新步骤类型。

- Updated `docs/project_structure.md`: Reflects independent polling, diagnostic scripts, 21 step types, tool detail extraction.
  更新项目结构文档：反映独立轮询、诊断脚本、21 种步骤类型、工具详情提取。


- **Model Activity Monitor Panel / 模型活动监控面板**: New Activity tab in the WebView panel that tracks real-time AI model usage across all conversations. Includes model stats cards, operation timeline, model distribution donut chart, and quota linkage view.
  新增活动标签页，实时追踪 AI 模型使用情况。包含模型统计卡片、操作时间线、模型分布环形图和额度联动视图。

- **Activity Status Bar Indicator / 活动状态栏指标**: Second status bar item showing live reasoning count (`🧠`), tool call count (`⚡`), and token consumption (`🪙`). Click to open the activity panel.
  第二个状态栏项，实时显示推理次数、工具调用次数和 Token 消耗。点击打开活动面板。

- **Activity Data Persistence / 活动数据持久化**: Activity tracking data is automatically saved to `globalState` and restored across VS Code sessions. Throttled to max once per 30 seconds to minimize I/O.
  活动追踪数据自动保存并跨会话恢复，写入频率限制为每 30 秒一次。

- **`statusBar.showActivity` Setting / 活动状态栏开关**: New configuration option to toggle the activity indicator visibility in the status bar.
  新增配置项控制状态栏活动指标的显示/隐藏。

- **Quota Reset Auto-Archive / 额度重置自动归档**: When model quota resets (fraction jumps back to 100%), the current activity session is automatically archived to history and stats are reset. Archives are displayed in the Activity tab's new "📋 Usage History" section.
  当模型额度重置（从低值恢复到 100%）时，自动将当前活动数据快照归档到历史，统计清零重新开始。归档记录显示在活动标签页的「📋 使用历史」区域。

- **Full Quota-Cycle Stats / 完整额度周期统计**: Warm-up now processes ALL conversations (including IDLE) to reflect full usage within the current quota cycle. Combined with auto-archive, each quota period produces a complete usage report.
  warm-up 现在处理所有对话（包括 IDLE）以反映当前额度周期内的完整使用情况。配合自动归档，每个额度周期生成一份完整使用报告。

- **Estimated Steps Tracking / 推算步数追踪**: When conversations exceed the LS API's ~500 step retrieval window, additional steps are tracked as a separate `estSteps` counter per model. Clearly distinguished from actual data in the UI with 📊 icon.
  当对话超过 LS API 约 500 步的获取窗口时，额外步骤作为独立的 `estSteps` 计数器按模型记录。在 UI 中以 📊 图标与实际数据明确区分。

- **Per-Trajectory Model Binding / 每对话模型绑定**: Each conversation trajectory now records its dominant model. Estimated steps are attributed directly to the correct model instead of being distributed proportionally across all models.
  每个对话轨迹现在记录其主模型。推算步数直接归属到正确模型，而非按比例分散到所有模型。

- **Estimated Steps Persistence / 推算步数持久化**: `estSteps` and per-trajectory `dominantModel` are now persisted across VS Code restarts via `globalState`.
  `estSteps` 和每条轨迹的 `dominantModel` 现在通过 `globalState` 跨重启持久化。

### Improved / 改进

- **Status Bar → Activity Tab Navigation / 状态栏→活动标签页导航**: Clicking the activity status bar item now correctly opens the monitor panel and switches to the Activity tab via `postMessage`.
  点击活动状态栏项现在会正确打开监控面板并切换到活动标签页。

- **Usage History Redesign / 使用历史重新设计**: Archived usage history now displays each model on its own row with right-aligned stats (🧠/⚡/📊), sorted by step count. Total steps show actual+estimated breakdown.
  使用历史归档现在每个模型独立一行显示，统计数字右对齐（🧠/⚡/📊），按步骤数排序。总计显示实际+推算分拆。

- **Quota Indicator Color Thresholds / 额度指示灯颜色阈值**: Adjusted from (≥60%/≥40%/<40%) to (80-100% 🟢 / 40-60% 🟡 / 0-20% 🔴) for more useful early warning.
  将额度指示灯颜色阈值从 (≥60%/≥40%/<40%) 调整为 (80-100% 🟢 / 40-60% 🟡 / 0-20% 🔴)，提供更有用的早期预警。

- **AI Response Preview Removed / 移除 AI 回复展开预览**: Removed the expandable `<details>` AI response preview from the timeline. Now only shows a brief inline excerpt. Full responses can be viewed in the official tool.
  移除了时间线中 AI 回复的可展开 `<details>` 预览。现在仅显示简短行内摘要，完整回复请使用官方工具查看。

- **WebView Module Split / WebView 模块拆分**: Refactored the monolithic `webview-panel.ts` (1200+ lines) into 8 focused modules: `webview-styles.ts`, `webview-script.ts`, `webview-helpers.ts`, `webview-icons.ts`, `webview-monitor-tab.ts`, `webview-settings-tab.ts`, `webview-profile-tab.ts`, `webview-history-tab.ts`.
  将 1200+ 行的 `webview-panel.ts` 拆分为 8 个职责明确的模块。

### Fixed / 修复

- **Archive Reset Data Integrity / 归档重置数据完整性**: Fixed critical bug where `archiveAndReset()` cleared trajectory baselines causing warm-up to re-count all historical steps.
  修复关键 Bug：`archiveAndReset()` 清除轨迹基线导致 warm-up 重新统计所有历史步骤。

- **Restore Duplicate Events / 恢复时事件重复**: Fixed bug where `restore()` kept old `recentSteps` then warm-up added duplicates.
  修复恢复时旧的 `recentSteps` 与 warm-up 新事件产生重复的 Bug。

- **Estimated Steps Misattribution / 推算步数错误归属**: Fixed bug where estimated steps were distributed proportionally across ALL models instead of only the trajectory's actual model.
  修复推算步数按比例分散到所有模型而非仅归属到对话实际模型的 Bug。

- **Removed Recheck Mechanism / 移除 recheck 机制**: Removed the processedIndex back-by-1 recheck logic for streaming AI responses (no longer needed after removing expandable preview).
  移除为流式 AI 回复设计的 recheck 机制（移除展开预览后不再需要）。

## [1.11.1] - 2026-03-19
### Improved / 改进
- **Card-Style Collapsible Panels / 卡片式折叠面板**: All collapsible sections (quota, features, sessions, raw data, etc.) upgraded from plain dividers to rounded card containers with hover highlights and a custom expand/collapse arrow button.
  所有折叠区域（配额、功能、会话详情、原始数据等）由分割线升级为圆角卡片容器，附带 hover 高亮和自定义展开/折叠箭头按钮。
- **Custom Number Spinners / 自定义数字微调器**: Replaced browser-default number input spinners with custom [−] [+] buttons for all numeric settings (compression threshold, polling interval, model limits).
  所有数字设置（压缩阈值、轮询间隔、模型上限）将浏览器默认上下箭头替换为自定义 [−] [+] 按钮。
### Contributors / 贡献者
- Thanks to [@NightMin2002](https://github.com/NightMin2002) for contributing UI polish ([PR #15](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/15)).
  感谢 [@NightMin2002](https://github.com/NightMin2002) 贡献 UI 美化（[PR #15](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/15)）。

## [1.11.0] - 2026-03-19
### Added / 新增
- **Interactive Settings Dashboard / 交互式设置仪表盘**: Split the WebView panel into dual tabs ('Monitor' and 'Settings'). The new settings page provides an intuitive UI to configure extension behaviors directly.
- **Custom Compression Warning Threshold / 自定义压缩警告阈值**: Added a UI setting to adjust the context compression warning threshold. Default 200K matches Antigravity's internal compression point.
- **Custom Model Context Limits / 自定义模型上下文限制**: Each model's context limit can now be independently overridden directly from the Settings tab.
- **Status Bar Quota Indicator / 状态栏额度指示灯**: Current model's quota percentage is now directly visible on the status bar.
- **Current-Model Reset Countdown / 当前模型重置倒计时**: The status bar countdown now tracks the reset time of the model you are currently using.
- **Status Bar Display Toggles / 状态栏显示开关**: Added toggle switches in the Settings panel for Context Usage, Quota Indicator, and Reset Countdown.
- **Polling Interval UI / 轮询间隔配置**: Modify the polling interval directly from the settings menu.
### Fixed / 修复
- **State Clean-up / 状态清理**: Fixed a minor timer leak by ensuring StatusBarManager properly disposes the reset countdown timer when the extension is deactivated.

## [1.10.3] - 2026-03-17

### Added / 新增

- **Status Bar Quota Summary / 状态栏配额摘要**: Tooltip now includes per-model quota percentages with color indicators (🟢≥60% / 🟡≥40% / 🔴<40%), reset countdown per model, and plan/tier display (Markdown table layout).
  悬浮提示现在包含每模型配额百分比（含颜色指示）、各模型重置倒计时和会员计划显示（Markdown 表格布局）。

- **Auto-Refresh User Status / 自动刷新用户状态**: Model quotas and plan info automatically refresh every ~60 seconds. Data is persisted via `globalState` for instant display on reload.
  模型配额和计划信息每 ~60 秒自动刷新。数据通过 `globalState` 持久化，重启后即时显示。

### Contributors / 贡献者

- Follow-up to [PR #10](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/10) — these changes were committed after the original merge and need to be applied separately.
  [PR #10](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/10) 的后续补充——这些改动在原始合并后提交，需要单独应用。

## [1.10.2] - 2026-03-17

### Fixed / 修复

- **Cross-Platform Workspace ID Hyphen Handling / 跨平台工作区 ID 连字符处理**: `buildExpectedWorkspaceId()` now replaces hyphens (`-`) with underscores (`_`) on **all platforms**, not just Windows. Previously, macOS and Linux users with hyphens in their project folder names (e.g., `my-project`, `schic-diff`) would experience workspace discovery matching the wrong LS process, causing stale data from a different workspace to be displayed.
  `buildExpectedWorkspaceId()` 现在在**所有平台**上将连字符（`-`）替换为下划线（`_`），而非仅在 Windows 上执行。此前，macOS 和 Linux 用户如果项目文件夹名包含连字符（如 `my-project`、`schic-diff`），会导致工作区发现匹配到错误的 LS 进程，显示其他工作区的过时数据。

### Tests / 测试

- Added cross-platform hyphen handling test in `discovery.test.ts`.
  在 `discovery.test.ts` 中新增跨平台连字符处理测试。
- Total test count: 38 (was 37 in v1.10.0).
  测试总数：38（v1.10.0 为 37）。

### Contributors / 贡献者

- Thanks to [@FlorianHuo](https://github.com/FlorianHuo) for reporting and fixing this issue ([PR #12](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/12)).
  感谢 [@FlorianHuo](https://github.com/FlorianHuo) 报告并修复此问题（[PR #12](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/12)）。

## [1.10.1] - 2026-03-16

### Added / 新增

- **WebView Monitor Panel / WebView 监控面板**: Click the status bar to open a full dashboard showing account info, Credits balance, model quotas, feature flags, team config, and Google AI credits — all from the existing `GetUserStatus` API (zero additional network calls).
  点击状态栏打开全景仪表盘，展示账户信息、Credits 余额、模型配额、功能开关、团队配置和 Google AI 额度——全部来自已有的 `GetUserStatus` API 调用（零额外网络请求）。

  [Screenshot from the original WebView release / 原版 WebView 截图](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/blob/72bb8f959c60e3d073d7716980885f8426594cbf/src/images/webview_panel_en.png)

- **Privacy Mask / 隐私遮罩**: Shield button in the panel header masks name and email. State persists across refreshes.
  面板顶部盾牌按钮可遮罩姓名和邮箱，状态跨刷新持久化。

- **Collapsible Sections / 可折叠区域**: Plan Limits, Feature Flags, Team Config, and Google AI Credits are hidden by default in collapsible sections. Open/close state persists.
  计划限制、功能开关、团队配置和 Google AI 额度默认折叠隐藏，展开/收起状态持久化。

- **Status Bar Quota Summary / 状态栏配额摘要**: Tooltip now includes per-model quota percentages with color indicators.
  悬浮提示现在包含每模型配额百分比和颜色指示。

### Changed / 变更

- **showDetails Command Now Opens WebView Panel / showDetails 命令改为 WebView 面板**: Clicking the status bar or running `Show Context Window Details` now opens the WebView side panel instead of the QuickPick popup. The old `showDetailsPanel()` method is preserved but no longer the default entry point.
  点击状态栏或执行 `Show Context Window Details` 命令现在打开 WebView 侧边面板，替代之前的 QuickPick 弹窗。旧的 `showDetailsPanel()` 方法保留但不再作为默认入口。

- **`models.ts` Interface Expansion / `models.ts` 接口扩展**: `ModelConfig` extended with `quotaInfo`, `allowedTiers`, `tagTitle`, `mimeTypeCount` fields. Added `QuotaInfo`, `PlanLimits`, `TeamConfig`, `CreditInfo`, `UserStatusInfo`, `FullUserStatus` interfaces mapping the full `GetUserStatus` API response.
  `ModelConfig` 新增 `quotaInfo`、`allowedTiers`、`tagTitle`、`mimeTypeCount` 字段。新增 `QuotaInfo`、`PlanLimits`、`TeamConfig`、`CreditInfo`、`UserStatusInfo`、`FullUserStatus` 接口，完整映射 `GetUserStatus` API 返回的用户状态数据。

- **`tracker.ts` Added `fetchFullUserStatus()` / `tracker.ts` 新增 `fetchFullUserStatus()`**: Added `fetchFullUserStatus()` to fetch complete user status (account, quotas, feature flags) for the WebView panel. Original `fetchModelConfigs()` marked as `@deprecated`.
  新增 `fetchFullUserStatus()` 函数，获取完整的用户状态信息（包括账户、配额、Feature Flags），供 WebView 面板使用。原有 `fetchModelConfigs()` 标记为 `@deprecated`。

### Contributors / 贡献者

- Thanks to [@NightMin2002](https://github.com/NightMin2002) for contributing this feature ([PR #10](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/10)).
  感谢 [@NightMin2002](https://github.com/NightMin2002) 贡献此功能（[PR #10](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/10)）。

## [1.10.0] - 2026-03-15

### Added / 新增

- **Language Switching / 语言切换**: New command `Switch Display Language` allows users to choose between Chinese-only, English-only, or bilingual display mode. Preference is persisted via `globalState`. Accessible directly from the details panel (Settings section).
  新增 `切换显示语言` 命令，用户可选择仅中文、仅英文或双语显示模式。偏好通过 `globalState` 持久化。可直接从详情面板底部切换。

- **i18n Module / 国际化模块**: Centralized translation system (`src/i18n.ts`) with `t(key)` and `tBi(en, zh)` helper functions. 80+ translation keys covering all user-facing strings.
  集中式翻译系统（`src/i18n.ts`），提供 `t(key)` 和 `tBi(en, zh)` 辅助函数。80+ 翻译 key 覆盖所有用户可见字符串。

### Changed / 变更

- **Claude 4.6 Context Limits Updated / Claude 4.6 上下文限制更新**: Both Claude Sonnet 4.6 (`MODEL_PLACEHOLDER_M35`) and Claude Opus 4.6 (`MODEL_PLACEHOLDER_M26`) context limits updated from 200K to **1M tokens**, reflecting the GA release on 2026-03-13.
  Claude Sonnet 4.6 和 Claude Opus 4.6 的上下文限制从 200K 更新为 **1M tokens**，反映 2026-03-13 正式发布的 1M 上下文窗口。

### Refactored / 重构

- **Module Extraction / 模块提取**: Broke down the 838-line `tracker.ts` into focused modules:
  - `src/rpc-client.ts` — RPC communication layer
  - `src/models.ts` — Model configuration and display names (with i18n support)
  - `src/constants.ts` — All magic strings and numeric constants centralized
  - `src/i18n.ts` — Internationalization system
  将 838 行的 `tracker.ts` 拆分为职责明确的模块。

- **processSteps() Decomposition / processSteps() 拆分**: Extracted helper functions from the 240-line monolithic function.
  从 240 行的单体函数中提取子函数。

- **Token Formatting Unified / Token 格式化统一**: Merged duplicate logic between `formatTokenCount` and `formatContextLimit` into a single `formatTokenValue()`.
  合并两个重复的格式化函数为统一的 `formatTokenValue()`。

- **Magic Strings → Constants / 魔法字符串 → 常量**: Extracted `CASCADE_RUN_STATUS_RUNNING`, `CORTEX_STEP_TYPE_*` and all numeric constants into `src/constants.ts`.
  所有散落的字面量提取到 `src/constants.ts`。

### Tests / 测试

- Added `src/tracker.test.ts` (16 tests) and `src/statusbar.test.ts` (11 tests).
  新增 `tracker.test.ts`（16 个测试）和 `statusbar.test.ts`（11 个测试）。

- Added `__mocks__/vscode.ts` and `vitest.config.ts` for proper VS Code API mocking in unit tests.
  新增 vscode 模块 mock 和 vitest 配置。

- Total test count: 37 (was 10 in v1.9.0).
  测试总数：37（v1.9.0 为 10）。

### Documentation / 文档

- **README.md & readme_CN.md Updated for v1.10.0 / README 更新**: Rewrote "Bilingual Interface" feature as "Language Switching" to reflect the new three-mode display (Chinese-only / English-only / bilingual). Updated Claude 4.6 context limits from 200K to 1M in the supported models table. Revised sub-agent switching note (no longer causes visible limit change). Added new "Commands" section listing all available commands. Version bumped to 1.10.0.
  将"中英双语"功能描述改写为"语言切换"，反映新的三种显示模式（仅中文/仅英文/双语）。在支持的模型表格中将 Claude 4.6 上下文上限从 200K 更新为 1M。修订子智能体切换说明（不再导致可见的上下文上限变化）。新增"命令"章节列出所有可用命令。版本号更新为 1.10.0。

- **Technical Implementation Docs Updated / 技术文档更新**: Updated `docs/technical_implementation.md` module list to include newly extracted modules (`rpc-client.ts`, `models.ts`, `constants.ts`, `i18n.ts`). Corrected test count to 37 (3 test files).
  更新 `docs/technical_implementation.md` 模块列表，加入新拆分的模块（`rpc-client.ts`、`models.ts`、`constants.ts`、`i18n.ts`）。更正测试总数为 37（3 个测试文件）。

## [1.9.0] - 2026-03-15

### Fixed (Critical) / 修复（严重）

- **Gemini 3 Flash Model ID Rename / Gemini 3 Flash 模型 ID 更名**: Gemini 3 Flash's internal model ID changed from `MODEL_PLACEHOLDER_M18` to `MODEL_PLACEHOLDER_M47` on the backend. Updated `DEFAULT_CONTEXT_LIMITS` and `modelDisplayNames` in `tracker.ts` to use M47 as the primary entry. `MODEL_PLACEHOLDER_M18` is preserved as a backward-compatible legacy alias so older trajectories still display correctly.
  Gemini 3 Flash 的内部模型 ID 由后端从 `MODEL_PLACEHOLDER_M18` 更改为 `MODEL_PLACEHOLDER_M47`。已更新 `tracker.ts` 中的 `DEFAULT_CONTEXT_LIMITS` 和 `modelDisplayNames`，以 M47 为主条目。`MODEL_PLACEHOLDER_M18` 保留为向后兼容的旧别名，确保历史轨迹仍能正确显示。

- **`package.json` Default Config / `package.json` 默认配置**: Added `MODEL_PLACEHOLDER_M47` to the default `contextLimits` configuration object so new installations automatically recognize the updated model ID.
  在默认 `contextLimits` 配置中添加了 `MODEL_PLACEHOLDER_M47`，确保新安装的用户自动识别更新后的模型 ID。

### Verified / 验证

- Confirmed via live LS probe (`GetUserStatus` RPC): M18 is absent from the server's `cascadeModelConfigData`, replaced by M47 with the same label "Gemini 3 Flash". All other model IDs (M37, M36, M35, M26, GPT-OSS 120B) remain unchanged.
  通过实时 LS 探测（`GetUserStatus` RPC）确认：M18 已从服务器的 `cascadeModelConfigData` 中移除，被 M47 替代，标签仍为 "Gemini 3 Flash"。其余所有模型 ID（M37、M36、M35、M26、GPT-OSS 120B）保持不变。

### Notes / 说明

- The `GetUserStatus` API does not expose context window limits — they remain hardcoded in `DEFAULT_CONTEXT_LIMITS`. Gemini 3 Flash (M47) context limit remains 1,000,000 tokens.
  `GetUserStatus` API 不提供上下文窗口上限信息——仍需在 `DEFAULT_CONTEXT_LIMITS` 中硬编码。Gemini 3 Flash (M47) 上下文上限仍为 1,000,000 tokens。

## [1.8.0] - 2026-03-15

### Added / 新增加
- **Priority 1b & 4 Fallbacks / 优先级 1b & 4 回退**: Added sophisticated trajectory selection fallbacks to handle "Idle" status and new conversations. Priority 1b detects running conversations that haven't registered a workspace URI yet (common in new chats), while Priority 4 falls back to the most recently modified trajectory in the workspace when all are idle. This ensures the context monitor stays active and accurate even between turns.
  新增了复杂的轨迹选择回退机制。优先级 1b 用于捕捉尚未注册工作区 URI 的新会话（常见于新对话起始阶段），优先级 4 在所有会话空闲时回退到该工作区最近修改的会话。这确保了监控器在回合之间也能保持活跃和准确。

### Fixed / 修复
- **Windows Process Discovery Cache / Windows 进程发现缓存**: Added caching for `wmic` availability and optimized PowerShell commands to reduce polling overhead on Windows systems.
  为 `wmic` 可用性增加了缓存并优化了 PowerShell 命令，大幅降低了 Windows 系统上的轮询开销。

### Known Issues & Notes / 已知问题与说明
- **Summarization Threshold / 总结阈值**: Antigravity IDE has a hardcoded 7500 token "Summarization Threshold" for checkpoint summaries. This may lead to slight calculation discrepancies during long conversations. Reference: [Reddit Post](https://www.reddit.com/r/google_antigravity/comments/1q7zcag/heres_how_to_find_which_mcp_tools_are_leading_to/)
  Antigravity IDE 对检查点总结有一个硬编码的 7500 token "总结阈值"。这可能会导致长对话期间的计算结果出现轻微偏差。参考：[Reddit 社区讨论](https://www.reddit.com/r/google_antigravity/comments/1q7zcag/heres_how_to_find_which_mcp_tools_are_leading_to/)
- **Dynamic Sub-Agent Switching / 子智能体动态切换**: When using Claude models, Antigravity may call Gemini 2.5 Flash Lite as a sub-agent for lightweight tasks. This causes the context limit to temporarily jump to 1M, returning to 200k when Claude resumes execution.
  使用 Claude 模型时，Antigravity 可能会调用 Gemini 2.5 Flash Lite 作为子智能体处理轻量任务。这会导致上下文上限临时跳到 1M，当 Claude 恢复执行任务时会回退到 200k。

## [1.7.1] - 2026-03-14

### Fixed (Critical) / 修复（严重）

- **Windows Workspace ID Matching / Windows 工作区 ID 匹配**: `buildExpectedWorkspaceId()` now correctly hex-encodes the drive-letter colon as `_3A_` and replaces hyphens with underscores on `win32`, matching the LS process's actual `--workspace_id` encoding. Previously, multi-workspace setups on Windows would connect to the wrong LS instance, causing "no conversation" or "idle" status.
  `buildExpectedWorkspaceId()` 现在在 Windows 上正确将驱动器冒号编码为 `_3A_` 并将连字符替换为下划线，与 LS 进程的实际 `--workspace_id` 编码匹配。此前多工作区 Windows 环境会连接到错误的 LS 实例，导致显示"无对话"或"空闲"。

- **Windows URI Normalization / Windows URI 规范化**: `normalizeUri()` now strips the leading `/` before Windows drive letters (e.g., `/c:/Users/...` → `c:/Users/...`) for semantically correct path comparison.
  `normalizeUri()` 现在去除 Windows 驱动器号前的多余 `/`（如 `/c:/Users/...` → `c:/Users/...`），确保语义正确的路径比较。

## [1.7.0] - 2026-03-14

### Added / 新增

- **Windows Platform Support / Windows 平台支持**: Full Windows compatibility for process discovery. `filterLsProcessLines()` dynamically selects binary name (`language_server_windows` for Windows, `language_server_linux` for Linux, `language_server_macos` for macOS) based on `process.platform`. Process discovery uses `wmic.exe` (native executable, no PowerShell startup overhead) with PowerShell `Get-CimInstance` fallback for future Windows versions that may deprecate wmic. Port discovery uses `netstat -ano` (~25ms, fastest available option). New `extractPortFromNetstat()` parser exported for unit testing.
  完整的 Windows 进程发现支持。`filterLsProcessLines()` 根据 `process.platform` 动态选择二进制名称。进程发现使用 `wmic.exe`（原生可执行文件，无 PowerShell 启动开销），端口发现使用 `netstat -ano`（约 25ms，最快方案）。新增 `extractPortFromNetstat()` 导出函数。

- **Windows Case-Insensitive Path Handling / Windows 大小写不敏感路径处理**: `normalizeUri()` in `tracker.ts` now applies `toLowerCase()` on both macOS (`darwin`) and Windows (`win32`), preserving case sensitivity only on Linux file systems.
  `tracker.ts` 中的 `normalizeUri()` 现在同时在 macOS 和 Windows 上执行 `toLowerCase()`，仅在 Linux 文件系统上保留大小写敏感性。

### Verified / 验证

- Tested on Windows 10/11 (x64) with Antigravity installed. Confirmed `language_server_windows_x64.exe` process discovery with correct `csrf_token` and port extraction via `wmic` + `netstat`. All RPC endpoints (GetUnleashData, GetUserStatus, GetAllCascadeTrajectories) verified working over HTTPS.
  在 Windows 10/11 (x64) 上安装 Antigravity 并测试通过。确认通过 `wmic` + `netstat` 正确发现 `language_server_windows_x64.exe` 进程及提取 `csrf_token` 和端口。所有 RPC 端点通过 HTTPS 验证正常。

## [1.6.0] - 2026-03-07

### Added / 新增

- **Linux Platform Support / Linux 平台支持**: Full Linux compatibility for process discovery. `filterLsProcessLines()` dynamically selects binary name (`language_server_linux` for Linux, `language_server_macos` for macOS) based on `process.platform`. Supports both x64 (`language_server_linux_x64`) and ARM64 (`language_server_linux_arm`) architectures.
  完整的 Linux 进程发现支持。`filterLsProcessLines()` 根据 `process.platform` 动态选择二进制名称。同时支持 x64 和 ARM64 架构。

- **`ss` Fallback for Port Discovery / `ss` 端口发现回退**: New `findListeningPorts()` function prioritizes `lsof` and falls back to `ss -tlnp` on Linux if `lsof` is unavailable. Includes dedicated `extractPortFromSs()` parser.
  新增 `findListeningPorts()` 函数，优先使用 `lsof`，Linux 上 `lsof` 不可用时回退到 `ss -tlnp`。包含专用的 `extractPortFromSs()` 解析器。

- **Case-Sensitive Path Handling / 大小写敏感路径处理**: `normalizeUri()` in `tracker.ts` now conditionally applies `toLowerCase()` only on macOS (`process.platform === 'darwin'`), preserving case sensitivity on Linux file systems.
  `tracker.ts` 中的 `normalizeUri()` 现在仅在 macOS 上执行 `toLowerCase()`，保留 Linux 文件系统的大小写敏感性。

### Changed / 变更

- **README Restructure / README 重构**: Split bilingual README into pure English `README.md` (default) and Chinese `readme_CN.md` with cross-links. Improved readability by eliminating mixed-language paragraphs.
  将双语 README 拆分为纯英文 `README.md`（默认）和中文 `readme_CN.md`，通过互相链接连接。消除混合语言段落，提升可读性。

### Verified / 验证

- Tested in Docker (Ubuntu 22.04 / ARM64) with Antigravity installed via APT. Confirmed `language_server_linux_arm` process discovery with correct `csrf_token` and `extension_server_port` extraction.
  在 Docker (Ubuntu 22.04 / ARM64) 中安装 Antigravity 并测试通过。确认 `language_server_linux_arm` 进程发现及 `csrf_token`、`extension_server_port` 的正确提取。

## [1.5.3] - 2026-02-22

### Fixed (Medium) / 修复（中等）

- **CR3-Fix2**: `discoverLanguageServer` workspace matching now delegates to the exported `extractWorkspaceId()` instead of duplicating the regex inline — eliminates regex drift risk between production code and tests
  `discoverLanguageServer` 工作区匹配现在调用已导出的 `extractWorkspaceId()`，消除了生产代码与测试之间的正则漂移风险

### Tests / 测试

- **CR3-Fix3**: Added `tests/extension.test.ts` (7 tests) covering polling race logic: `activate`/`deactivate` lifecycle, `disposed` guard, `isPolling` reentrance guard, `pollGeneration` orphan chain prevention, LS discovery failure recovery
  新增 `tests/extension.test.ts`（7 个测试），覆盖轮询竞态逻辑：生命周期、disposed 守卫、isPolling 重入防护、pollGeneration 孤链防护、LS 发现失败恢复
- Total test count: 78 (was 57 in v1.5.2)
  测试总数：78（v1.5.2 为 57）

## [1.5.2] - 2026-02-22

### Fixed (Critical) / 修复（严重）

- **CR2-Fix1**: `schedulePoll` generation counter — `restartPolling()` increments `pollGeneration` so the old chain's `finally` block silently exits instead of creating orphan parallel timers
  `schedulePoll` 代计数器——`restartPolling()` 时旧链的 `finally` 静默退出，防止孤儿并行定时器

- **CR2-Fix3**: `probePort` now handles response-side stream errors via `res.on('error')` — previously could hang until timeout on TCP RST or half-broken connections
  `probePort` 新增 `res.on('error')` 处理响应流异常——此前遇到 TCP RST 等情况会挂起直到超时

- **CR2-Fix4**: Extracted 6 parsing functions (`buildExpectedWorkspaceId`, `extractPid`, `extractCsrfToken`, `extractWorkspaceId`, `filterLsProcessLines`, `extractPort`) from `discoverLanguageServer()` as exports. Tests now import production code directly instead of reimplementing regex logic
  从 `discoverLanguageServer()` 提取 6 个解析函数为 export，测试直接导入生产代码

### Fixed (Medium) / 修复（中等）

- **CR2-Fix2**: Status bar main text now appends `⚠️` when `hasGaps` is true — previously gaps warning was only visible in tooltip
  状态栏主文本在 `hasGaps` 时追加 `⚠️`——此前仅在 tooltip 中显示

- **CR2-Fix5**: `pollContextUsage` captures `cachedLsInfo` to local `lsInfo` snapshot at entry — concurrent refresh command setting `cachedLsInfo=null` can no longer cause null to be passed to downstream RPC calls
  `pollContextUsage` 入口捕获 `cachedLsInfo` 到局部快照——refresh 竞态不再导致 null 传给下游 RPC

- **CR2-Fix6**: Batch step fetching now limited to `MAX_CONCURRENT_BATCHES=5` — prevents bursting hundreds of concurrent RPC calls on long conversations
  批量步骤拉取限制为 5 个并发——防止长对话时产生大量并行 RPC 请求

- **CR2-Fix7**: `effectiveModel` priority chain: `generatorModel → checkpoint muModel → requestedModel`. Checkpoint's `modelUsage.model` now correctly overrides `generatorModel`
  `effectiveModel` 优先级链：`generatorModel → checkpoint muModel → requestedModel`

### Fixed (Minor) / 修复（小修）

- **CR2-Fix8**: `getContextLimit` clamps custom limits to minimum 1; `formatContextLimit` clamps input to minimum 0 — prevents negative/zero context limits from user configuration
  `getContextLimit` 自定义限制 clamp 到最小 1；`formatContextLimit` clamp 到最小 0

### Tests / 测试

- Rewrote `discovery.test.ts` to import production parsing functions (16 tests)
  重写 `discovery.test.ts` 直接导入生产解析函数
- Added tests for negative/zero custom limits in `getContextLimit` and `formatContextLimit`
  新增 `getContextLimit` 和 `formatContextLimit` 的负数/零值测试
- Added test for checkpoint `modelUsage.model` priority in `processSteps`
  新增 `processSteps` 中 checkpoint `modelUsage.model` 优先级测试

## [1.5.1] - 2026-02-22

### Improved / 改进

- **Two-Layer Compression Detection / 双层压缩检测**: Primary layer compares consecutive checkpoint `inputTokens` in `processSteps()` — drop > 5000 tokens flags compression. Immune to Undo false positives (checkpoint data immutable). Fallback layer: cross-poll `contextUsed` comparison with Undo exclusion guard (skips when `stepCount` decreases). Both layers feed `compressionPersistCounters` (3 poll cycles ~15s)
  主检测层在 `processSteps()` 中比较连续 checkpoint `inputTokens`——下降超过 5000 tokens 标记为压缩，天然免疫 Undo 误报。降级层：跨轮询 `contextUsed` 比较带 Undo 排除守卫。两层共用持久化计数器

- **SYSTEM_PROMPT_OVERHEAD**: Updated from 2000 to 10,000 tokens based on real Antigravity LS measurement (~10K actual system prompt tokens)
  基于实测将系统提示词开销从 2000 更新为 10000 tokens

## [1.4.1] - 2026-02-22

### Fixed (Critical) / 修复（严重）

- **CR-C2**: `probePort` in `discovery.ts` now supports `AbortSignal` for cancellation on extension deactivate; uses `settled` guard pattern to prevent double resolution
  `discovery.ts` 的 `probePort` 现在支持 `AbortSignal`，用于扩展停用时取消请求；使用 `settled` 守卫模式防止重复 resolve

- **CR-C3**: Added `hasGaps` flag to `TokenUsageResult` and `ContextUsage` — when step batch fetching has gaps, UI shows "⚠️ Data may be incomplete / 数据可能不完整" in tooltip and `[⚠️Gaps/缺失]` tag in QuickPick
  新增 `hasGaps` 标志——当步骤批量获取有缺失时，提示框显示"数据可能不完整"警告

### Fixed (Medium) / 修复（中等）

- **CR-M2**: Renamed `const MODEL_DISPLAY_NAMES` to `let modelDisplayNames` to accurately reflect runtime mutability via `updateModelDisplayNames()`
  将 `const MODEL_DISPLAY_NAMES` 重命名为 `let modelDisplayNames`，准确反映运行时可变性

- **CR-M3**: `rpcCall` now uses `settled` flag with `safeResolve`/`safeReject` wrappers to prevent double reject from abort + error event overlap
  `rpcCall` 现在使用 `settled` 标志和 `safeResolve`/`safeReject` 包装器，防止 abort + error 事件重叠导致的双重 reject

- **CR-M5**: Polling interval now has `Math.max(1, ...)` lower bound — 0 or negative config values no longer cause excessive polling
  轮询间隔现在有 `Math.max(1, ...)` 下限保护——0 或负值配置不再导致过度轮询

### Improved / 改进

- **CR-m1**: `formatTokenCount` now displays `M` suffix for values ≥ 1,000,000 (e.g., `1.5M` instead of `1500k`) for better readability
  `formatTokenCount` 现在对 ≥ 100 万的值显示 `M` 后缀（如 `1.5M` 而非 `1500k`），提升可读性

- **CR-m5**: Added `discovery.test.ts` with 16 unit tests for parsing logic (workspace ID generation, PID/CSRF/port extraction, process line filtering)
  新增 `discovery.test.ts`，包含 16 个解析逻辑单元测试

## [1.4.0] - 2026-02-22

### Added / 新增

- **Content-Based Token Estimation / 基于内容的 Token 估算**: Replaced fixed constants (`USER_INPUT_OVERHEAD=500`, `PLANNER_RESPONSE_ESTIMATE=800`) with character-based estimates from actual step text content (`userInput.userResponse`, `plannerResponse.response/thinking/toolCalls`). Fixed constants remain as fallback.
  用实际步骤文本内容的字符估算替代固定常量，大幅提升 checkpoint 间隙的 token 精度。固定常量作为 fallback 保留。

- **Dynamic Model Display Names / 动态模型显示名称**: Fetch model configurations from `GetUserStatus` API on LS connection to dynamically update display names. Hardcoded names preserved as fallback.
  连接 LS 时通过 `GetUserStatus` API 动态获取模型显示名称。硬编码名称作为 fallback 保留。

- **Retry Token Observation / 重试 Token 观测**: Checkpoint `retryInfos[].usage` token data is now logged for analysis (observation mode — not yet counted toward totals pending verification of double-counting risk).
  Checkpoint 中 `retryInfos[].usage` 的 token 数据现以日志形式记录用于分析（观测模式——待验证是否与 modelUsage 重复计算后再决定是否计入总量）。

### Fixed / 修复

- **CR-C1**: Added `isPolling` reentrance lock to prevent concurrent `pollContextUsage()` execution when RPC calls exceed the polling interval
  添加 `isPolling` 重入锁，防止 RPC 调用超过轮询间隔时 `pollContextUsage()` 并发执行

- **CR-M2**: Fallback estimation formula (no checkpoint path) now uses accumulated `estimationOverhead` from content-based estimates instead of recalculating with fixed constants
  无 checkpoint 路径的 fallback 估算公式现在使用已累积的 `estimationOverhead`（基于内容估算），而非重新用固定常量计算

- **CR-m1**: `escapeMarkdown` now escapes `<` and `>` to prevent MarkdownString HTML interpretation
  `escapeMarkdown` 现在转义 `<` 和 `>`，防止 MarkdownString 将其解释为 HTML 标签

- **CR-m2**: `formatTokenCount` guards against negative values with `Math.max(0, count)`
  `formatTokenCount` 用 `Math.max(0, count)` 防护负值

- **CR-m3**: `previousContextUsedMap` now cleaned up in `updateBaselines` — stale entries for disappeared trajectories are removed
  `previousContextUsedMap` 现在在 `updateBaselines` 中清理——已消失的 trajectory 的过期条目会被删除

- **CR-m6**: `selectionReason` context preserved through cascade selection → display logic, improving debug log quality
  `selectionReason` 上下文从 cascade 选择逻辑保留到显示逻辑，提升调试日志质量

## [1.3.1] - 2026-02-21

### Fixed / 修复

- **C3 Fix**: Fixed `globalStepIdx` off-by-one bug in image generation detection — both stepType and model name checks now use the same step index, preventing duplicate counting
  修复了图片生成检测中 `globalStepIdx` 的 off-by-one bug——stepType 和模型名称两次检查现在使用同一个步骤索引，防止重复计数

### Improved / 改进

- **Bilingual CHANGELOG / 双语变更日志**: All CHANGELOG entries now include both English and Chinese descriptions
  所有变更日志条目现在包含中英双语说明
- **README limitations / README 限制说明**: Added documentation for known limitations (same-workspace multi-window, compression detection timing)
  在 README 中新增了已知限制的说明（同 workspace 多窗口、压缩检测时序）

## [1.3.0] - 2026-02-21

### Fixed (Critical) / 修复（严重）

- **C2**: `contextUsed` now includes `outputTokens` from the last checkpoint — both input and output tokens count toward context window occupation
  `contextUsed` 现在包含最后一个 checkpoint 的 `outputTokens`——输入和输出 token 都计入上下文窗口占用

- **C3**: Added real compression detection via cross-poll comparison. When `contextUsed` drops between polls, tooltip shows before/after values with 🗜 indicator
  新增了通过跨轮询对比的真实压缩检测。当 `contextUsed` 在两次轮询之间下降时，提示框显示压缩前/后的数值和 🗜 标识

### Fixed (Medium) / 修复（中等）

- **M1**: `globalStepIdx` now increments per step regardless of metadata presence, fixing potential image generation dedup index skew
  `globalStepIdx` 现在无论是否有元数据都按步骤递增，修复了潜在的图片生成去重索引偏移

- **M4**: `lastKnownModel` is now persisted to `workspaceState`, surviving extension restarts
  `lastKnownModel` 现在持久化到 `workspaceState`，在扩展重启后保留

- **M5**: README version synced to 1.3.0
  README 版本同步到 1.3.0

- **M7**: Internal model context limits kept at 1M (no LS API available to query them dynamically)
  内部模型上下文限制保持为 1M（没有可用的 LS API 动态查询）

### Improved / 改进

- **m5**: Added `escapeMarkdown` helper for tooltip content — special characters (`|`, `*`, `_`, etc.) no longer break MarkdownString rendering
  新增 `escapeMarkdown` 辅助函数用于提示框内容——特殊字符（`|`、`*`、`_` 等）不再破坏 MarkdownString 渲染

- **m6**: QuickPick detail now uses newline-separated layout for better readability
  QuickPick 详情现在使用换行分隔布局，提高可读性

- **Compression UX / 压缩用户体验**: Tooltip distinguishes between "compressing" (>100%) and "compressed" (detected drop) states with different messages
  提示框区分"正在压缩"（>100%）和"已压缩"（检测到下降）两种状态，显示不同消息

### Cleaned / 清理

- Removed all old `.vsix` build artifacts from project root
  移除了项目根目录下所有旧的 `.vsix` 构建产物
- Removed empty file `0` from project root
  移除了项目根目录下的空文件 `0`

## [1.2.0] - 2026-02-21

### Fixed (Critical) / 修复（严重）

- **C1**: Fixed `contextUsed` calculation — separated actual output tokens from estimation overhead (USER_INPUT_OVERHEAD, PLANNER_RESPONSE_ESTIMATE) to prevent potential double-counting
  修复了 `contextUsed` 计算——将实际输出 token 与估算开销分离，防止潜在的重复计算

- **C2**: Fixed `totalOutputTokens` to only include actual output tokens (toolCallOutputTokens + checkpoint outputTokens), not estimation overhead
  修复了 `totalOutputTokens` 只包含实际输出 token，不含估算开销

### Added / 新增

- **Image Generation Tracking / 图片生成追踪**: Explicit detection of image generation steps (by step type and model name). Shows 📷 indicator in tooltip and QuickPick panel when detected.
  显式检测图片生成步骤（通过步骤类型和模型名称）。检测到时在提示框和 QuickPick 面板显示 📷 标识。

- **Estimation Delta Display / 估算增量显示**: Tooltip now shows `estimatedDeltaSinceCheckpoint` when applicable, helping verify accuracy.
  提示框现在在适用时显示 `estimatedDeltaSinceCheckpoint`，帮助验证准确性。

- **Output Tokens Display / 输出 Token 显示**: Tooltip now explicitly shows output token count separate from total context usage.
  提示框现在明确显示输出 token 数，与总上下文使用量分开展示。

- **Exponential Backoff / 指数退避**: Polling backs off (5s → 10s → 20s → 60s) when LS discovery fails, resets on reconnect. Reduces CPU overhead when Antigravity is not running.
  轮询在 LS 发现失败时退避（5秒 → 10秒 → 20秒 → 60秒），重连后重置。减少 Antigravity 未运行时的 CPU 开销。

- **Manual Refresh Reset / 手动刷新重置**: "Refresh" command now resets backoff state immediately.
  "刷新"命令现在立即重置退避状态。

### Changed / 变更

- **Probe Endpoint / 探测端点**: Switched from `GetUserStatus` to lightweight `GetUnleashData` for port probing (per openusage reference docs).
  端口探测从 `GetUserStatus` 切换到更轻量的 `GetUnleashData`（参考 openusage 文档）。

- **RPC Timeout / RPC 超时**: `GetCascadeTrajectorySteps` now uses 30s timeout (was 10s) to handle large conversations.
  `GetCascadeTrajectorySteps` 现在使用 30 秒超时（原来 10 秒），以处理大型对话。

- **Context Limits Description / 上下文限制说明**: Settings now include model ID → display name mapping for user clarity.
  设置现在包含模型 ID → 显示名称映射，方便用户理解。

- **README**: Added macOS-only platform note. Added image generation tracking and exponential backoff to features.
  README 新增了 macOS 专用平台说明和图片生成追踪、指数退避等功能说明。

## [1.1.0] - 2026-02-21

### Fixed (Critical) / 修复（严重）

- Replaced ALL placeholder model IDs (`MODEL_PLACEHOLDER_M7`, `M8`, etc.) with real IDs discovered from live Antigravity LS (`MODEL_PLACEHOLDER_M37`, `M36`, `M18`, `MODEL_OPENAI_GPT_OSS_120B_MEDIUM`)
  替换了所有占位符模型 ID 为从实际 Antigravity LS 发现的真实 ID

- Fixed duplicate Claude Sonnet 4.6 model mapping (`334` vs `MODEL_PLACEHOLDER_M35`)
  修复了 Claude Sonnet 4.6 模型映射重复问题

- Undo/Rewind detection now catches stepCount **decrease** (not just increase), ensuring context usage immediately reflects undone steps
  Undo/Rewind 检测现在捕获 stepCount **减少**（不仅仅是增加），确保上下文使用量立即反映撤销的步骤

### Fixed (Medium) / 修复（中等）

- Context compression (>100%) now displays `~100% 🗜` with compression indicator instead of raw `>100%` value
  上下文压缩（>100%）现在显示 `~100% 🗜` 压缩标识，而非原始的 `>100%` 值

- Tooltip clarifies that "Used" includes both input and output tokens (total context window occupation)
  提示框明确说明"已用"包含输入和输出 token（总上下文窗口占用）

- Polling interval reduced from 15s to 5s for more responsive updates
  轮询间隔从 15 秒减少到 5 秒，提供更快的更新

- Status bar severity thresholds adjusted: critical at 95% (was 100%)
  状态栏严重程度阈值调整：95% 为严重（原来 100%）

### Fixed (Minor) / 修复（小修）

- `.vscodeignore` now excludes debug scripts and temp files from packaged extension
  `.vscodeignore` 现在排除调试脚本和临时文件

- Bilingual improvements across all user-facing strings
  所有用户可见字符串的双语改进

- Default status bar background returns `undefined` (not a ThemeColor) for 'ok' state
  正常状态下状态栏背景返回 `undefined`（不使用 ThemeColor）

## [1.0.2] - 2026-02-21

### Fixed / 修复

- Fixed bug where context usage displayed data from previous conversation after rewind
  修复了回退后上下文使用量显示上一次对话数据的 bug

## [1.0.1] - 2026-02-21

### Fixed / 修复

- Minor stability improvements
  小幅稳定性改进

## [1.0.0] - 2026-02-21

### Added / 新增

- Initial release with full context window monitoring
  首次发布，完整的上下文窗口监控
- Multi-window workspace isolation
  多窗口工作区隔离
- Bilingual UI (English + Simplified Chinese)
  双语用户界面（英文 + 简体中文）
- Undo/Rewind support
  支持 Undo/Rewind
- Context compression awareness
  上下文压缩感知

## [0.4.6] - 2026-02-21

### Fixed / 修复

- Fixed an issue where context usage would incorrectly display data from a previous conversation after rewinding/clearing the current conversation to an empty state.
  修复了将当前对话回退/清除到空状态后，上下文使用量错误显示上一次对话数据的问题。

---

## Detailed v1.15.2+ Maintenance Notes / v1.15.2+ 详细维护记录

The detailed notes that used to live in `CHANGELOG-v2.md` are now imported here as maintenance detail, not as a second release index. `CHANGELOG.md` is the only canonical changelog.

原来分散在 `CHANGELOG-v2.md` 中的详细记录现在作为维护细节统一导入这里，不再作为第二份发布索引。`CHANGELOG.md` 是唯一主变更日志。

### Imported detail: [1.16.4] UI polish, shadow checkpoint visibility, and safer catalog/pricing persistence — 2026-05-06

#### Added / 新增

- **Checkpoint shadow model visibility / Checkpoint 影子模型透明化**:
  The status bar tooltip now shows the latest checkpoint's internal model in a short form such as `(M50)`. This is shown as diagnostic context only; the main model row still follows the user-selected model.

  状态栏 tooltip 会在最近 checkpoint 行旁显示短化后的内部模型标识（如 `(M50)`）。这只是诊断信息，主模型行仍以用户选择的模型为准。

- **Tool catalog cleanup / 工具目录清理**:
  GM Data now has a collapsible tool catalog with smarter chip tooltips and a clear button. Clearing the catalog removes stale inventory entries only; tool ranking counts are not reset.

  GM Data 新增可折叠工具目录、按截断情况展示的 chip tooltip，以及清空目录按钮。清空只影响目录库存，不会重置工具调用排行。

- **Shared empty-state styling / 统一空状态样式**:
  `.empty-msg` is now available as a shared WebView empty-state style, including light-theme coverage.

  `.empty-msg` 现在作为 WebView 共享空状态样式使用，并补齐浅色主题适配。

#### Improved / 改进

- **Cost tab readability / Cost 标签页可读性**:
  The cost analysis area uses clearer sub-sections, chip-style totals, blue tab coloring, and structured info bars for notes and billing disclaimers.

  Cost 标签页改为更清楚的分区、chip 式金额展示、蓝色标签配色，以及结构化提示条。费用仍然是基于本地价格表的估算，不代表官方账单。

- **Pricing editor coverage / 价格编辑覆盖范围**:
  The pricing editor shows called models first and appends built-in default pricing models that were not called yet. Saving now persists only existing custom rows or rows the user actually changed, so untouched default prices stay as built-ins.

  价格编辑器先显示已调用模型，再补上尚未调用的内置默认价格模型。保存时只写入已有自定义项或用户实际改动的行，未编辑默认价格不会被误写成自定义覆盖。

- **Models tab layout / Models 标签页布局**:
  Model info cards moved from a two-column grid to full-width rows with compact stats on the left and expandable details on the right. Narrow screens still stack the sections vertically.

  模型信息卡片从双列网格改为全宽行式布局，左侧放紧凑统计，右侧放可展开详情；窄屏下自动上下堆叠。

- **Context Intelligence scrolling / 上下文情报滚动**:
  Context Intelligence scroll containers now contain overscroll inside the card/list instead of leaking wheel gestures to the whole WebView page.

  上下文情报容器现在会把滚动限制在内部卡片/列表中，不再把滚轮事件穿透到整个 WebView 页面。

#### Fixed / 修复

- **Shadow model pollution / 影子模型污染显示**:
  `CHECKPOINT` steps no longer overwrite the user-visible display model. They still provide token baselines and now flow separately through `checkpointModel`.

  `CHECKPOINT` 步骤不再覆盖用户可见的模型显示。它们仍作为 token 基线来源，并通过 `checkpointModel` 单独透传。

- **Empty `responseModel` pricing edge case / 空 `responseModel` 定价边界**:
  Placeholder GM data with an empty `responseModel` no longer marks every built-in price as covered and no longer renders editable rows with `data-model=""`.

  带空 `responseModel` 的 placeholder GM 数据不会再把所有内置价格误判为已覆盖，也不会渲染 `data-model=""` 的可编辑行。

- **Tool catalog reload persistence / 工具目录重载持久化**:
  Clearing the tool catalog now writes the cleared summary to both `gmTrackerState` and the file-backed `gmDetailedSummary`, preventing stale catalog entries from coming back after reload or reinstall.

  清空工具目录现在会同时写入 `gmTrackerState` 和文件持久化的 `gmDetailedSummary`，避免重载或重装后旧目录回填。

#### Validation / 验证

- **Tests**: 49 passed (`npm test`)
- **TypeScript compile**: passed (`npm run compile`)
- **Package**: passed (`npm run package`)
- **Antigravity CLI probe**: packaged VSIX installed and activated in an isolated Antigravity profile

#### Files / 文件

- **Code changed**: `src/activity-panel.ts`, `src/extension.ts`, `src/gm/tracker.ts`, `src/pricing-panel.ts`, `src/statusbar.ts`, `src/tracker.ts`, `src/webview-panel.ts`, `src/webview-script.ts`, `src/webview-styles.ts`
- **Tests added**: `tests/pricing-panel.test.ts`, `tests/webview-script.test.ts`, `tests/tool-catalog-clear.test.ts`
- **Docs updated**: `README.md`, `readme_CN.md`, `CHANGELOG.md`, `docs/project_structure.md`, `docs/technical_implementation.md`; `CHANGELOG-v2.md` is now an old-link compatibility pointer

---

### Imported detail: [1.16.2] Settings 持久化存储统计精简 — 2026-04-29

#### 移除 / Removed

- **7 个冗余存储统计卡片 / 7 Redundant Storage Stat Cards**:
  Settings 标签页「持久化存储」区域原有 9 个统计卡片，审查后精简为 2 个。移除的 7 个卡片均属于与其他标签页重复或数据源相同的冗余项。

  Reviewed 9 storage stat cards in the Settings tab's \"Persistent Storage\" section. Reduced to 2 after removing duplicates and stats already shown in other tabs.

  | 移除项 | 移除原因 |
  |--------|---------|
  | GM Calls (Cycle) | GM 数据标签页 Dashboard Grid 已显示 |
  | Input Tokens | 无归档时始终为 0，GM 数据面板已显示 |
  | Output Tokens | 同上 |
  | Credits Used | GM 数据面板已显示 |
  | Est. Total Cost | 成本标签页已显示 |
  | Archival Days | 与 Calendar Days 数据源完全相同（`dailyStore.totalDays`）|
  | Calendar Cycles | 一天一归档后与天数等价 |

  **保留项 / Retained**: File Size（文件大小）、Calendar Days（日历天数）

#### 清理 / Cleanup

- **`formatTokenCount()` 函数移除**: 该函数仅被已删除的 Input/Output Tokens 卡片使用，现为死代码
- **`computeAllTimeCost()` 函数移除**: 该函数仅被已删除的 Est. Total Cost 字段使用，现为死代码
- **`StorageDiagnostics` 接口精简**: 从 11 个字段减至 6 个（移除 `gmCallCount`、`gmTotalInputTokens`、`gmTotalOutputTokens`、`gmTotalCredits`、`estimatedCostAllTime`、`quotaResetCount`、`calendarCycleCount`）
- **`refreshLocalStorageDiagnostics()` 精简**: 移除 `calendarCycleCount` 遍历循环和 7 个冗余字段赋值（含内联 `estimatedCostAllTime` IIFE）

#### 统计 / Stats

- **Files changed**: 3 (`src/webview-settings-tab.ts`, `src/extension.ts`, `src/webview-panel.ts`)
- **Docs updated**: 1 (`docs/project_structure.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: About 兼容性验证 + 浅色主题上下文情报颜色适配 — 2026-04-26

#### 新增 / Added

- **About 标签页「兼容性验证」区块 / Compatibility Section in About Tab**:
  在「使用提示」和「免责声明」之间新增「兼容性验证」区块（盾牌勾选 SVG 图标 + 绿色左边框），记录贡献者实测通过的 Antigravity IDE 版本范围：
  - 最稳定版本：v1.18.4、v1.19.6
  - 验证范围：v1.19.6 → v1.20.6 → v1.23.2，全部正常运行
  - 末尾引导至免责声明，覆盖未来版本可能失效的情况

  New \"Compatibility\" section between Tips and Disclaimer in the About tab (shield-check SVG icon + green left border). Documents contributor-tested Antigravity IDE versions: most stable v1.18.4 & v1.19.6, tested range v1.19.6 → v1.23.2.

#### 修复 / Fixed

- **浅色主题 Context Intelligence 颜色不可读 / Light Theme CI Card Color Readability**:
  上下文情报卡片的 9 种类型颜色和 3 种 Model DNA 卡片颜色在浅色主题白色背景上可见性极差（尤其 `user_info` 的 `#4ade80` 浅绿几乎不可见）。

  **重构**: 所有卡片的 inline `color:${conf.color}` 改为 CSS 变量 `var(--ci-color)` 引用，每张卡片新增 `data-ci-type` 属性。在 `webview-styles.ts` 中为浅色主题按类型覆盖 `--ci-color` 为深色值。header badge 也添加 `ci-badge` class + `data-ci-type` 用于浅色主题颜色覆盖。

  Fix: Context Intelligence card colors were nearly invisible on light theme backgrounds (especially `user_info` green `#4ade80`). Refactored all inline colors to CSS variable `var(--ci-color)` with `data-ci-type` attribute per card. Added light theme overrides in `webview-styles.ts` with darker color values for all 12 card types.

  | 类型 | 暗色 | 浅色覆盖 |
  |---|---|---|
  | user_info | `#4ade80` | `#15803d` |
  | checkpoint | `#fbbf24` | `#b45309` |
  | context_injection | `#60a5fa` | `#2563eb` |
  | mcp_servers | `#2dd4bf` | `#0f766e` |
  | user_rules | `#06b6d4` | `#0e7490` |
  | workflows | `#f472b6` | `#be185d` |
  | artifacts | `#a78bfa` | `#7c3aed` |
  | dna_prompt | `#60a5fa` | `#2563eb` |
  | dna_config | `#f59e0b` | `#b45309` |
  | dna_tokens | `#f97316` | `#c2410c` |

- **About 兼容性验证浅色主题文字不可读 / About Compat Section Light Theme Fix**:
  `about-info-compat` 的 strong 文字使用 `var(--color-ok-light)` 在浅色主题下不可读。改用 `var(--color-ok)` + 浅色主题覆盖 `#15803d`。

  Fixed: compat section strong text used light green (`--color-ok-light`) unreadable on white. Changed to `--color-ok` with light theme override `#15803d`.

#### 统计 / Stats

- **Files changed**: 3 (`src/webview-about-tab.ts`, `src/activity-panel.ts`, `src/webview-styles.ts`)
- **Docs updated**: 1 (`docs/project_structure.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 错误种类去重增强：超长消息截断 + 文件路径归一化 — 2026-04-26

#### 改进 / Improved

- **超长错误消息截断 / Long Error Message Truncation**:
  `normalizeErrorMessage()` 新增 3 条规范化规则：
  1. `trying to unmarshal args to {TargetFile:... CodeContent:...整个文件内容...}` → `trying to unmarshal args to {…}`（截断嵌入的文件内容）
  2. `failed to read file: open e:/path/to/file.txt` → `failed to read file: open <path>`（文件路径归一化）
  3. 任何超过 300 字符的消息截断到 297 + `...`（通用兜底）

  New normalization rules: (1) truncate unmarshal errors embedding entire file contents, (2) normalize file paths in error messages, (3) general 300-char max-length truncation.

- **错误种类展示使用规范化消息 / Display Normalized Messages in Error Catalog**:
  错误种类目录的 `message` 字段从存储原始消息改为存储 `normalizeErrorMessage()` 结果。IP/端口/路径/超长内容等都在展示中归一化，不再显示冗长的原始文本。持久化数据在下次重建时自动清洗。

  Error type catalog now stores the normalized message for display instead of the raw original. Persisted data is automatically cleaned on next rebuild.

#### 统计 / Stats

- **Files changed**: 2 (`src/gm/summary.ts`, `src/gm/tracker.ts`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 移除重复的"上下文组成"区块 — 2026-04-26

#### 移除 / Removed

- **独立"上下文组成"饼图区块 / Standalone Context Composition Donut Chart**:
  删除 `buildTokenBreakdownChart()` 函数及其关联的 CSS（`act-legend-dot`、`act-xray-details`、`xray-*` 等约 200 行）。该区块与"上下文情报"标签内的"Token 组成"卡片（`buildContextIntelViewer()` 内）使用相同的 `GMSummary.latestTokenBreakdown` 数据源，属于重复渲染。

  Removed `buildTokenBreakdownChart()` and its associated CSS (~200 lines). This standalone donut chart + X-ray breakdown duplicated the "Token Composition" card already present inside `buildContextIntelViewer()`, both consuming the same `GMSummary.latestTokenBreakdown` data.

  清理项 / Cleanup items:
  - `buildTokenBreakdownChart()` 函数（饼图 SVG + 图例 + X-ray 可折叠详情）
  - 调用处两列布局（`act-two-col`）改为 `errorDetails` 单独渲染
  - CSS: `act-legend-dot`、`act-xray-details`、`xray-body/item/header/bar-wrap/bar/chips/chip/chip-val/total` + light theme 覆盖
  - `webview-script.ts`: `scrollableSelectors` 移除 `.xray-body`

#### 统计 / Stats

- **Files changed**: 2 (`src/activity-panel.ts`, `src/webview-script.ts`)
- **TypeScript compile**: Zero errors
- **Net change**: ~-200 行（CSS + 渲染函数 + light theme 覆盖）

---

### Imported detail: 错误种类 / 工具目录全局共享 + 去重增强 — 2026-04-25

#### 修复 / Fixed

- **错误种类 / 工具目录多账号未共享 / Error Types & Tool Catalog Not Shared Across Accounts**:
  「错误种类」(`uniqueErrors`) 和「工具目录」(`toolCatalog`) 的持久化以 per-account email 为 key 隔离存储，切换账号后显示不同数量的错误种类/工具。应作为全局共享的永久目录。

  Root cause: `_persistedUniqueErrorsByAccount` 和 `_persistedToolCatalogByAccount` 在 `_buildSummary()` 中仅读取当前 `_currentAccountEmail` 桶，写入也仅存当前桶。

  **修复**: 读取时聚合**所有**账号桶数据（含旧 per-account 桶），写入时合并到单一 `__shared__` 桶。旧 per-account 数据在首次重建时自动迁移，后续统一使用 `__shared__` 桶。切换账号后错误种类和工具目录数量保持一致。

  Error types and tool catalog were stored per-account, showing inconsistent counts when switching accounts. Fix: read phase aggregates ALL account buckets; write phase merges into a single `__shared__` bucket. Legacy per-account data is automatically migrated on first rebuild.

- **"关于"标签图标深色主题不可见 / About Tab Icon Invisible in Dark Theme**:
  标签栏"关于"按钮的 SVG 信息图标中，圆圈内"i"字形的 `<path>` 缺少 `fill="currentColor"`，使用默认黑色填充，在深色主题下不可见。

  Fix: Added `fill="currentColor"` to the second `<path>` in the About tab button SVG icon.

#### 改进 / Improved

- **错误去重增强：目标 IP 归一化 / Enhanced Error Dedup: Destination IP Normalization**:
  `normalizeErrorMessage()` 新增对 TCP 目标 IP:port 的归一化（`->198.18.0.57:443` → `->HOST:443`）。同一种 TCP 连接错误（如 `wsasend: connection forcibly closed`）因后端服务器 IP 不同而被识别为多个种类，现在正确合并。

  New normalization rule for TCP destination `IP:port` in `normalizeErrorMessage()`. Connection errors to different backend IPs (e.g., `.22` vs `.57`) are now correctly collapsed into a single error type.

#### 统计 / Stats

- **Files changed**: 3 (`src/gm/tracker.ts`, `src/gm/summary.ts`, `src/webview-panel.ts`)
- **Docs updated**: 1 (`docs/project_structure.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 账号面板视觉优化 — 2026-04-25

#### 改进 / Improved

- **账号面板去紫色化 / Account Popover De-purple**:
  Account Popover（触发按钮 + 下拉面板）全面清除残留的紫色调渐变，改为中性灰蓝色（slate `rgba(148,163,184,*)`）。下拉面板背景从冷紫调 `rgba(34,34,50)` 改为纯中性深灰 `rgb(24,24,30)`。Light theme 同步从 `rgba(124,58,237)` 紫色改为 slate 灰。

  Removed all purple-tinted gradients from Account Popover (trigger + dropdown). Replaced with neutral slate tones. Dark dropdown background changed from cold-purple to neutral dark gray `rgb(24,24,30)`. Light theme updated from purple to slate gray.

- **进度条对齐修复 / Quota Progress Bar Alignment Fix**:
  账号面板各模型池行的 countdown 文字（如 `1d5h`、`6d10h`、`已就绪`、`未使用`）因长度不同导致进度条和模型标签水平错位。统一设置 `font-size: 0.85em` + `min-width: 5em` + `text-align: right` + `flex-shrink: 0`，确保所有行右侧占位一致。

  Fixed misaligned quota bars caused by varying countdown text widths. Unified `font-size`, `min-width`, and `flex-shrink` across `.acct-reset-countdown` and `.acct-reset-idle` for consistent right-side spacing.

#### 统计 / Stats

- **Files changed**: 2 (`src/webview-styles.ts`, `src/activity-panel.ts`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 新增"关于"标签页 + 移除 TopBar Chips — 2026-04-24

#### 新增 / Added

- **"关于"标签页 / About Tab**:
  新增最末位的"关于"标签页，包含：
  - **Hero 头部**：插件名称 + 一句话简介 + 渐变橙色图标
  - **功能导航**：8 张可点击卡片（GM 数据、会话、成本、模型、额度追踪、日历、个人、设置），每张含彩色 SVG 图标 + 描述，点击直接跳转对应标签
  - **GitHub 开源**：作者链接 + Star 按钮
  - **使用提示**：单窗口建议
  - **免责声明**：数据来源、精度说明、上下文限制
  - **语言切换**：多语言支持提示

  New "About" tab at the end of the tab bar with feature navigation cards, GitHub info, tips, disclaimer, and language hints.

#### 移除 / Removed

- **TopBar Chips (GitHub / 提示 / 声明)**:
  从顶部栏移除三个下拉面板按钮（GitHub、Notice、Disclaimer），内容迁移至"关于"标签页常驻展示，减少顶栏视觉噪声。

  Removed GitHub/Notice/Disclaimer chip dropdowns from topbar; content relocated to the About tab for permanent display.

#### 修复 / Fixed

- **浅色主题可见性 / Light Theme Visibility**:
  关于页的功能导航卡片图标和 GitHub 链接按钮在浅色主题下颜色过淡。通过在 `.about-card-icon` 作用域内重定义 CSS 变量（`--color-ok-light` → `#16a34a` 等）和加深 GitHub 按钮色值（`#15803d`），确保所有信息区域的左侧彩色边框在浅色主题下同样醒目。

  Fix: CSS variable overrides scoped to `.about-card-icon` for light theme; GitHub link button and info boxes use darker accent colors.

- **免责声明修订 / Disclaimer Revision**:
  移除 GM 徽章描述（已无 GM 标记功能），将上下文窗口范围从 128K–200K 修正为 120K–160K。移除状态栏 tooltip 的数据来源标签行（`✅ 精确数据`）。

  Removed GM badge mention from disclaimer, updated context window range to 120K–160K, removed data source label from statusbar tooltip.

- **模型名暴露原始 ID / Raw Model ID Exposed in UI**:
  成本面板和 GM 数据面板的模型名直接显示内部 ID（如 `MODEL_PLACEHOLDER_M26`）。在 `calculateCosts` 和 `buildModelCards` 中对 `modelBreakdown` key 应用 `normalizeModelDisplayName()` 归一化，仅影响显示层，不改变存储。

  Fix: Apply `normalizeModelDisplayName()` to `modelBreakdown` keys in cost calculation and GM model cards. Display-only change; storage keys unchanged.

#### 清理 / Cleanup

- **TopBar Chips 死代码清理 / Dead Code Removal**:
  移除约 254 行已废弃代码：
  - `webview-styles.ts`: topbar-chips / info-chip / chip-dropdown / disclaimer-body / info-banner-link CSS + 浅色主题 overrides (~210行)
  - `webview-script.ts`: `bindChipToggles()` 函数 + `savedChip` 状态恢复 (~39行)
  - `statusbar.ts`: `dataSourceLabel` 变量 (3行)
  - `i18n.ts`: `tooltip.estimated` / `tooltip.precise` 翻译键 (2行)

  Removed ~254 lines of dead CSS, JS, and i18n keys from the former topbar chips system.

#### 统计 / Stats

- **New file**: `src/webview-about-tab.ts` (About tab builder + styles)
- **Files changed**: 7 (`webview-panel.ts`, `webview-script.ts`, `webview-about-tab.ts`, `webview-styles.ts`, `statusbar.ts`, `i18n.ts`, `pricing-store.ts`, `activity-panel.ts`)
- **Dead code removed**: ~254 lines
- **TypeScript compile**: Zero errors

---

### Imported detail: 错误种类去重增强 + API 重复消息清洗 — 2026-04-24

#### 修复 / Fixed

- **复合时间格式未归一化 / Compound Duration Not Normalized**:
  `normalizeErrorMessage()` 的正则 `/reset after \d+s/` 只能匹配纯秒数（如 `1s`），无法匹配 API 返回的复合时间格式（如 `19h22m14s`、`3h12m38s`）。导致同一种 429 额度耗尽错误因等待时间不同被记为多个"种类"。

  修正：正则改为 `/reset after \d+[hms][\dhms]*/`，覆盖所有时间组合，统一归一化为 `reset after <time>`。

  Fix: regex now matches compound durations (`19h22m14s`, `3h12m38s`, `1s`) instead of only seconds.

- **API 重复消息未折叠 / API Duplicated Error Messages Not Collapsed**:
  API 服务端 bug 返回 `MSG: MSG` 格式的重复错误消息（如 `UNAVAILABLE ...server: UNAVAILABLE ...server`）。旧逻辑仅检测 `.: ` 分隔符，无法处理 `server: UNAVAILABLE` 或 `canceled: request` 等分隔模式。

  修正：提取 `deduplicateApiErrorText()` 公共函数，遍历所有 `: ` 位置检测两半匹配，覆盖所有重复模式。

  Fix: new `deduplicateApiErrorText()` scans all `: ` positions for split-point matching, covering all duplication patterns.

- **持久化旧消息未清洗 / Persisted Messages Not Cleaned**:
  `_persistedUniqueErrorsByAccount` 中存储的旧消息（含未折叠的 API 重复）在 `_buildSummary()` 合并时因 `firstSeen` 更早而"赢"过新的已清洗消息，导致 UI 持续显示重复文本。

  修正：重建 `uniqueErrors` 时对所有持久化 message 应用 `deduplicateApiErrorText()` 清洗，并回写清洗后的版本。一次性自动修复所有历史脏数据。

  Fix: persisted messages are now cleaned through `deduplicateApiErrorText()` during merge, with cleaned versions written back to storage.

#### 统计 / Stats

- **Files changed**: 3 (`src/gm/summary.ts`, `src/gm/parser.ts`, `src/gm/tracker.ts`)
- **New export**: `deduplicateApiErrorText()` (parser.ts)
- **TypeScript compile**: Zero errors

---

### Imported detail: 移除监控标签页 + 账号面板额度进度条 — 2026-04-24

#### 移除 / Removed

- **监控标签页 / Monitor Tab**:
  完全移除"监控"标签页（`webview-monitor-tab.ts`，1008 行）。该标签页的所有功能已被 GM 数据面板全面覆盖，属于冗余。GM 数据标签页成为默认首页。

  Removed the entire "Monitor" tab (~1008 lines). All functionality was superseded by the GM Data dashboard. GM Data is now the default landing tab.

  移除内容：GM 总览卡片、成本速览卡片、额度概览/追踪卡片、当前/其他会话区块、压缩历史、调用明细、输出分拆、缓存效率。

- **monitor-\* CSS（约 300 行）**: 全部清除
- **Light Theme monitor 覆盖（7 行）**: 清除

#### 新增 / Added

- **账号面板额度进度条**: 在每个模型池行左侧显示 50px 迷你进度条，展示剩余额度百分比。颜色语义化：绿色 > 40%、橙色 20–40%、红色 < 20%。仅在有消耗的 active 池显示，idle/ready 状态不显示。数据来源为 `ModelConfig.quotaInfo.remainingFraction`（20% 步进精度）。

#### 统计 / Stats

- **Files deleted**: 1 (`src/webview-monitor-tab.ts`)
- **Files changed**: 5 (`src/webview-panel.ts`, `src/webview-styles.ts`, `src/webview-script.ts`, `src/activity-panel.ts`, `src/extension.ts`)
- **TypeScript compile**: Zero errors

---

#### 改进 / Improved

- **工具目录容器化 / Tool Catalog Container**:
  工具目录气泡区域从裸露散落改为与排行榜列表统一的容器样式（`background + border + border-radius + padding`），新增标题行：书本 SVG 图标 + "工具目录" 文字 + 数量 badge。

  Tool catalog chips now wrapped in a proper container matching the ranking list style, with header row (book icon + title + count badge).

- **气泡按调用次数排序 / Catalog Chips Sorted by Usage**:
  工具目录气泡按调用次数降序排列，与排行榜顺序一致。高频工具在前，低频/MCP 工具自然沉底。午夜 counts 清零后按 `firstSeen` 排序降级。

  Catalog chips sorted by call count descending (matching ranking order). After midnight reset, falls back to firstSeen order.

- **排行榜显示全部工具 / Ranking Shows All Tools**:
  移除 top 15 截断限制，排行榜显示所有工具的条形图。移除 "+X 个更多" 提示。

  Removed `entries.slice(0, 15)` limit — ranking now shows all tools. Removed "+X more" note.

- **Tooltip 字体修复 / Tooltip Font Size Fix**:
  工具目录气泡的 hover tooltip 从嵌套缩小的 `~0.53em` 修正为固定 `12px`，确保可读。

  Fixed tooltip font-size from nested-shrunk ~0.53em to fixed 12px for readability.

#### 修复 / Fixed

- **永久目录保护 / Permanent Catalog Persistence**:
  错误种类目录（`_persistedUniqueErrorsByAccount`）和工具目录（`_persistedToolCatalogByAccount`）改为永久持久化，不再被午夜 `reset()` 和额度重置 `baselineForQuotaReset()` 清除。仅 `fullReset()`（核弹级重置）清除。

  Unique error catalog and tool catalog are now permanent — NOT cleared by midnight `reset()` or quota `baselineForQuotaReset()`. Only `fullReset()` (nuclear) clears them.

  | 清除点 | 错误种类 | 工具目录 | 错误计数/日志 |
  |---|---|---|---|
  | `reset()`（午夜） | 保留 | 保留 | 清除 |
  | `baselineForQuotaReset()`（额度重置） | 保留 | 保留 | 清除 |
  | `fullReset()`（核弹级） | 清除 | 清除 | 清除 |

#### 统计 / Stats

- **Files changed**: 2 (`src/gm/tracker.ts`, `src/activity-panel.ts`)
- **TypeScript compile**: Zero errors
- **Tests**: 50 passed
- **New CSS classes**: `.tool-cat-section`, `.tool-cat-header`

---

#### 改进 / Improved

- **错误种类按消息内容去重 / Error Types Deduplicated by Message Content**:
  「错误种类」目录的去重逻辑从"按 error code 去重"（如 `429`/`500`/`unknown`）改为"按规范化消息内容去重"。不同内容的错误即使错误码相同，也会被记录为独立种类。

  Error type catalog deduplication changed from error-code-based to normalized-message-content-based. Different messages under the same error code are now tracked as separate error types.

  | 改前 | 改后 |
  |------|------|
  | 同 429 不同消息 → 合并为 1 种 | 同 429 不同消息 → 各自独立 |
  | `wsasend:14266` 和 `wsasend:5167` → 合并（同为 500） | 合并（TCP 源端口规范化） |
  | `reset after 0s` 和 `reset after 1s` → 合并（同为 429） | 合并（等待时间规范化） |
  | `context canceled` 和 `wsasend` → 合并（同为 500） | 独立（内容不同） |
  | `failed to read file` 和 `task scope too simple` → 合并（同为 unknown） | 独立（内容不同） |

- **错误种类跨账号可见 / Error Types Cross-Account Visibility**:
  错误种类目录收集逻辑移除账号过滤，跨所有账号收集（类似工具调用排行）。报错日志保持仅当前账号。

  Error type catalog now collects from ALL accounts (like tool call ranking). Error log remains current-account only.

#### 新增 / Added

- **`normalizeErrorMessage()` 规范化函数 / Error Message Normalization**:
  新增 `normalizeErrorMessage()`（`summary.ts`），将错误消息中的易变部分规范化后用作去重 key：
  - TCP 源端口号 `198.18.0.1:14266->` → `198.18.0.1:PORT->`
  - Quota reset 等待时间 `reset after 0s` → `reset after Ns`
  - 保留核心语义差异（不同文件路径、不同 URL、不同错误类型）

  New `normalizeErrorMessage()` strips volatile parts (port numbers, reset wait times) while preserving semantic identity for deduplication.

#### 修复 / Fixed

- **旧版持久化数据迁移 / Legacy Persisted Data Migration**:
  旧版 `persistedUniqueErrorsByAccount` 以 errorCode 为 key（如 `"500"` → `{message, firstSeen}`），新版以 `normalizeErrorMessage(msg)` 为 key。合并前所有旧条目通过 `normalizeErrorMessage()` 重新分桶，避免新旧 key 共存导致同一错误出现两条。

  Old persisted entries (keyed by errorCode) are migrated to normalized-message keys during merge, preventing duplicate entries from key format mismatch.

#### 统计 / Stats

- **Files changed**: 3 (`src/gm/types.ts`, `src/gm/tracker.ts`, `src/gm/summary.ts`)
- **UI updated**: 1 (`src/activity-panel.ts` — 注释更新)
- **TypeScript compile**: Zero errors
- **Tests**: 50 passed

---

### Imported detail: 状态栏上下文窗口精准化 — GM 数据驱动 — 2026-04-24

#### 变更 / Changed

- **上下文窗口限制改用平台截断阈值 / Context Limits Now Use Platform Truncation Thresholds**:
  `DEFAULT_CONTEXT_LIMITS` 从模型原生窗口（1M）改为 GM `plannerConfig.truncationThresholdTokens` 确认的平台实际截断值。

  | 模型 | 旧值 | 新值 | 依据 |
  |---|---|---|---|
  | Claude Opus/Sonnet | 1,000,000 | 160,000 | GM plannerConfig |
  | Gemini 3.1 Pro | 1,000,000 | 120,000 | 实测压缩触发点 ~125K |
  | Gemini Flash | 1,000,000 | 160,000 | GM plannerConfig |
  | GPT-OSS 120B | 128,000 | 128,000 | 不变 |

- **状态栏 contextUsed 改用 GM 精准数据 / Status Bar Uses GM Precision Data**:
  poll 循环中 GM 获取完成后，用 `contextTokensUsed`（来自 `contextWindowMetadata`）替换 step-based 估算值，确保状态栏与 Context Intelligence 面板数值一致。

  After GM fetch, `currentUsage.contextUsed` is overridden with GM's `contextTokensUsed` for precision.

- **旧版本自动迁移 / Automatic Migration for Old Versions**:
  新增一次性迁移逻辑，检测旧版 1M 默认值并自动清除，让新 `package.json` 默认值生效。使用 `inspect()` + `contextLimitsMigrationV` 标记确保只运行一次。

  One-time migration detects stale 1M defaults and resets to new platform thresholds.

#### 统计 / Stats

- **Files changed**: 3 (`src/models.ts`, `src/extension.ts`, `package.json`)
- **Impact**: 状态栏百分比从 `~13%` (基于1M) 变为 `~82%` (基于160K)，准确反映实际上下文压力

---

### Imported detail: Model DNA 会话隔离修复 — 2026-04-24

#### 修复 / Fixed

- **DNA 卡片跨会话污染 / Cross-session DNA Card Leakage**:
  修复了切换模型后，上下文情报同时显示所有历史模型（如 Claude + Gemini）DNA 卡片的问题。现在仅显示当前对话中使用过的模型。

  Fixed DNA cards showing models from all sessions. Now filtered to current conversation's models only via `primaryModels` set.

- **上下文窗口数据跨会话取值 / Context Window Cross-session Data**:
  修复了上下文窗口进度条的 `latestContextUsed` / `maxContextSeen` 从全账号对话取值导致数据错误的问题，改为仅从当前对话取值。

  Fixed context window progress bar pulling data from all conversations instead of the current one.

---

### Imported detail: 上下文情报升级 — Model DNA + 上下文窗口容量 — 2026-04-24

#### 新增 / Added

- **Artifacts 系统注入识别 / Artifacts System Context Classification**:
  `classifySystemContext()` 新增 `<artifacts>` 标签识别规则，`GMSystemContextType` 新增 `'artifacts'` 类型（紫色图标）。

  New `artifacts` classification for `<artifacts>` tags in system context with purple icon.

- **Model DNA 可视化面板 / Model DNA Visualization**:
  上下文情报（Context Intelligence）底部新增 3 张可折叠 Model DNA 卡片，展示模型运行时内部参数：

  New collapsible Model DNA cards at the bottom of Context Intelligence viewer:

  | 卡片 | 数据源 | 展示内容 |
  |------|--------|---------|
  | 系统提示词结构 | `promptSectionTitles` | 模型名 + 13 个 promptSection 彩色标签 + 工具/区段计数 |
  | 生成配置 | `completionConfig` + `contextWindowCapacity` | temperature/topK/maxOutputTokens/stopPatterns + 上下文窗口容量进度条 |
  | Token 组成 | `latestTokenBreakdown` | 上下文窗口 token 分布横向条形图（System Prompt / Chat / Tools 占比） |

- **上下文窗口容量直取 / Context Window Capacity from GM Data**:
  从 `gm.plannerConfig.truncationThresholdTokens` 提取真实的上下文窗口截断阈值（如 160000），不再使用启发式猜测。

  `contextWindowCapacity` extracted directly from `plannerConfig.truncationThresholdTokens` in GM data, no heuristic estimation.

  - 新增 `GMCallEntry.contextWindowCapacity` / `GMModelStats.contextWindowCapacity` 字段
  - `parseGMEntry()` → `tracker.ts` 聚合 → `summary.ts` 合并，全链路打通
  - 进度条标签从 `~200.0k`（估算）变为 `160.0k`（精确值），无波浪号

- **空状态提示 / Empty State Placeholder**:
  重装后 GM 数据尚未刷新时，上下文情报区域显示"等待 AI 回复中 — 上下文数据将在本次会话的首次模型调用后自动填充"提示，代替空白区域。

  Empty state hint shown when no context data is available (e.g., after reinstall before first AI response).

#### 统计 / Stats

- **Files changed**: 5 (`src/gm/types.ts`, `src/gm/parser.ts`, `src/gm/tracker.ts`, `src/gm/summary.ts`, `src/activity-panel.ts`)
- **TypeScript compile**: Zero errors
- **New fields**: `GMCallEntry.contextWindowCapacity`, `GMModelStats.contextWindowCapacity`
- **New CSS classes**: `.ci-dna-chips`, `.ci-dna-chip`, `.ci-cfg-grid`, `.ci-cfg-row`, `.ci-cfg-label`, `.ci-cfg-val`

---

### Imported detail: 全局颜色统一 + 去紫色化 — 2026-04-24

#### 改进 / Improved

- **全局颜色对齐**:
  时间线标签、Summary Bar 芯片、模型统计卡片三处数值颜色系统统一对齐，所有同类数据使用相同颜色。

  Unified color system across timeline tags, summary bar chips, and model stats card values.

  | 类别 | 颜色 | CSS 变量 |
  |---|---|---|
  | 调用 | 蓝 | `--color-info-light` |
  | 输入 | 蓝 | `--color-info-light` |
  | 输出 | 绿 | `--color-ok-light` |
  | 时间 (TTFT/流速) | 琥珀 | `--color-amber-light` |
  | 缓存 | 青绿 | `--color-teal-light` |
  | 费用 | 绿 | `--color-ok-light` |
  | 积分 | 红 | `--color-danger-light` |
  | 上下文 | 橙 | `--color-orange` |

- **去紫色化**:
  紫色作为 AI 象征色，从全局 UI 中移除。上下文标签→橙色，Ultra 徽章→青色，账号计数→蓝色，对话循环色→橙色。

  Removed purple (AI-symbolic color) globally: ctx→orange, Ultra badge→cyan, account count→info blue.

- **时间线标签添加边框**:
  所有 `.act-tl-gm-tag` 添加同色系半透明边框，与 Summary Bar 芯片风格统一。

  Added matching `border-color` to all timeline tags for visual consistency with summary bar chips.

- **工具图标 SVG 化**:
  🔧 emoji 替换为 `stroke="currentColor"` 的 SVG 扳手图标，解决浅色主题下不可见问题。

  Replaced wrench emoji with SVG icon using `currentColor` for theme-adaptive visibility.

- **浅色主题可见性修复**:
  工具标签在浅色主题下使用更深的颜色（深石板灰 / 深琥珀），确保白色背景下可见。

  Improved light theme contrast for tool tags with darker text colors.

- **数值芯片化**:
  模型卡片中所有数值和账号计数均添加同色系半透明背景 + 边框，形成与 Summary Bar 芯片一致的视觉层级感。

  All model card values and account counts now have chip-style backgrounds and borders matching summary bar chips.

#### 统计 / Stats

- **Files changed**: 1 (`src/activity-panel.ts`)
- **TypeScript compile**: Zero errors
- **Tests**: 50 passed
- **New CSS classes**: `.val-in`, `.val-out`, `.val-time`, `.val-calls`, `.val-cache`, `.val-cost`, `.val-hit`, `.val-credits`

---

### Imported detail: 工具目录气泡标签 — 2026-04-24

#### 新增 / Added

- **工具目录 / Tool Catalog**:
  工具调用排行底部新增工具目录气泡标签（flex-wrap chips），每个气泡为一个去重工具名，hover 弹出中文描述 tooltip。

  New tool catalog bubble tags at the bottom of the Tool Call Ranking section. Each bubble shows a unique tool name; hover displays a Chinese description tooltip.

  - 新增 `ToolCatalogEntry` 接口（`name` / `firstSeen` / `description?`）
  - `GMSummary.toolCatalog` 字段 + `GMTrackerState.persistedToolCatalogByAccount` 持久化
  - 在工具计数循环中同步收集 `firstSeen`（取最早 `call.createdAt`）
  - 与持久化数据合并（保留最早 firstSeen + 保留已有 description）
  - 跨重启保留、多账号隔离、额度重置 / 午夜归档同步清零
  - 内置 19 种 AI 编码助手工具中文描述映射表（`toolDesc`）
  - `data-tooltip` CSS tooltip 系统复用，hover 即时显示

#### 统计 / Stats

- **Files changed**: 5 (`src/gm/types.ts`, `src/gm/tracker.ts`, `src/gm/index.ts`, `src/gm-tracker.ts`, `src/activity-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Tests**: 50 passed
- **New types**: `ToolCatalogEntry`
- **New CSS classes**: `.tool-cat-chips`, `.tool-cat-chip`

---

### Imported detail: 错误种类档案 + 报错日志升级 — 2026-04-24

#### 新增 / Added

- **唯一错误种类档案 / Unique Error Type Catalog**:
  在「错误详情」区块新增「错误种类」可折叠子区块，按 error code（如 `429`/`503`/`stream_error`）去重，仅保留每种错误类型的首次触发记录（完整消息 + 时间戳）。方便调查"一共触发了哪几种错误"。

  New collapsible "Error Types" sub-section deduplicates errors by error code, keeping only the first occurrence of each type. Useful for investigating what varieties of errors have been encountered.

  - 新增 `UniqueErrorEntry` 接口（`code` / `message` / `firstSeen`）
  - `GMSummary.uniqueErrors` 字段 + `GMTrackerState.persistedUniqueErrorsByAccount` 持久化
  - 跨重启保留、多账号隔离、额度重置 / 午夜归档同步清零

- **结构化报错日志 / Structured Error Log**:
  普通报错从纯文本列表升级为结构化 `RecentErrorEntry[]`（`message` + `code` + `createdAt`），与错误种类使用完全一致的行格式：序号 + 颜色编码标签（限流/服务端/其他） + 时间戳 + 消息预览 → 展开查看完整内容。

  Recent errors upgraded from plain string array to structured `RecentErrorEntry[]` with parsed error code and timestamp. Uses the same row format as unique error types.

  - 新增 `RecentErrorEntry` 接口
  - 「报错日志」可独立折叠（默认展开），与「错误种类」双重折叠互不影响

- **一键复制全部错误 / Copy All Errors to Clipboard**:
  「错误详情」标题旁新增复制按钮（自定义 CSS tooltip 替代原生 `title`），一键复制全部错误数据到剪贴板，格式化为可读纯文本：

  ```
  --- 错误种类 (2 种) ---
  #1 [500] 04/24 06:29 request failed: ...
  #2 [429] 04/24 08:10 RESOURCE_EXHAUSTED...

  --- 报错日志 (4 条) ---
  #1 [429] 04/24 08:10 RESOURCE_EXHAUSTED...
  #2 [500] 04/24 07:45 request failed: ...
  ...

  1.2k token 浪费 | 0.5 credits 损耗
  ```

  方便直接粘贴给 AI 助手进行针对性优化。复制成功后按钮短暂闪绿反馈。

  Copy button with custom CSS tooltip copies all error data (types + log + overhead) to clipboard as formatted plain text.

#### 统计 / Stats

- **Files changed**: 6 (`src/gm/types.ts`, `src/gm/tracker.ts`, `src/gm/index.ts`, `src/gm-tracker.ts`, `src/activity-panel.ts`, `src/webview-script.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Tests**: 50 passed
- **New types**: `UniqueErrorEntry`, `RecentErrorEntry`
- **New CSS classes**: `.gm-ue-section`, `.gm-ue-header`, `.gm-ue-row`, `.gm-ue-copy-btn`, `.gm-ue-tooltip`

### Imported detail: 报错统计修复 + Tooltip 跳跃修复 — 2026-04-23

#### 修复 / Fixed

- **报错统计跨账号污染 / Error Count Cross-Account Contamination**:
  Summary Bar 顶部「报错」气泡显示的错误总数混入了其他账号的历史错误，与预期的「仅当前账号」不一致。积分和调用统计不受影响。

  Root cause: `_buildSummary()` 中 `retryErrorCodes` 从 `accountFilteredCalls`（已按当前账号过滤）正确聚合后，被 `_persistedRetryErrorCodesByAccount` 以 **max-wins** 策略无条件合并（取最大值），导致：
  1. 持久化数据只增不减：即使归档清除了实际调用，持久化的历史最大值仍保留
  2. 旧版全局数据迁移污染：`_persistedRetryErrorCodes`（混合多账号）被迁移到当前账号桶

  积分/调用不受影响是因为它们没有 max-wins 持久化机制——每次都从 `accountFilteredCalls` 实时重新计算。

  **修复**: max-wins 合并改为 **fallback-only** 模式——仅当 API 尚未回填数据（`freshErrorTotal === 0`，插件重启后首几次轮询）时使用持久化数据作为降级展示。API 数据已到位后直接使用实时计算结果，与积分/调用的行为一致。

  Error count mixed in other accounts' historical errors. `retryErrorCodes` was correctly aggregated from `accountFilteredCalls`, but then unconditionally inflated by max-wins merge with persisted data. Fix: persisted data now used only as fallback when fresh data is zero (API not yet repopulated after restart), matching how totalCalls/totalCredits work.

- **Tooltip 鼠标离开时跳跃 / Tooltip Jump on Mouse Leave**:
  Summary Bar 气泡元素的 tooltip 在鼠标离开时会瞬间跳到顶部再消失。

  Root cause: 两套 tooltip 样式冲突——全局 `[data-tooltip]::after` 使用 `bottom`（向上弹出）+ 过渡动画，而 `.act-stat` 只在 `:hover` 时覆盖为 `top`（向下弹出）。鼠标离开时 hover 覆盖消失，tooltip 跳回全局的 `bottom` 方向后再淡出。

  **修复**: 将 `.act-stat` 的 tooltip 方向覆盖从 `:hover` 提升到基础状态 `::after`（`bottom: auto; top: calc(100% + 6px)`），确保 tooltip 在 hover 和淡出时始终保持在元素下方，不再因样式层级切换而跳跃。边缘锚定同步更新。

  Two tooltip styles conflicted: global used `bottom` (upward) + transition, act-stat overrode to `top` (downward) only in `:hover`. On mouse leave, the hover override disappeared, tooltip jumped from bottom to top then faded out. Fix: override direction in base `::after` state so it's always consistent.

#### 统计 / Stats

- **Files changed**: 2 (`src/gm/tracker.ts`, `src/activity-panel.ts`)
- **TypeScript compile**: Zero errors

---

### Imported detail: Timeline 用户消息重复修复 — 2026-04-23

#### 修复 / Fixed

- **用户消息重复显示 / Duplicate User Messages in Timeline**:
  Timeline 中同一条用户消息出现在两个相邻的"轮"中（如第 3 轮底部和第 2 轮顶部同时显示 step #36 的用户消息），导致出现无统计数据的空"幽灵轮"。插件每次重启/重装后必现。

  **双层根因 / Two-Layer Root Cause**:

  1. **`_compactRecentSteps` dedup key 不稳定**: `gm_user` 事件的 dedup key 使用了 `buildLegacyStepEventIdentity()`，其中包含 `timestamp`。但用户锚点的时间戳依赖 `nextCall?.createdAt`（下一个 AI 调用的创建时间），随新调用出现而变化。时间戳漂移导致同一 `gm_user` 事件在不同轮询中产生不同的 dedup key → 重复。

  2. **step-source 与 gm_user 共存**: `injectGMData` 用纯文本匹配来过滤 step-source 用户事件（`gmUserTextSet.has(userText)`），但 Steps API warm-up 后 step-source 的 `userInput` 可能为空或截断不同 → 文本匹配失败 → step-source 用户事件与 gm_user 事件共存 → 重复。

  **修复 / Fix**:
  - `_compactRecentSteps`: `gm_user`/`gm_virtual` 事件改用 `cascadeId+stepIndex+category` 作为稳定的 dedup key
  - `injectGMData` step-source 过滤: 新增 `gmUserStepKeys`（`cascadeId:stepIndex`）作为兜底匹配条件，即使文本不一致也能去重

  Duplicate user messages appeared in adjacent turns (e.g., same step #36 in Turn 3 and Turn 2). Two-layer fix: (1) stable dedup key using cascadeId+stepIndex instead of drifting timestamp, (2) stepIndex-based fallback for filtering step-source user events when text matching fails.

#### 统计 / Stats

- **Files changed**: 1 (`src/activity/tracker.ts`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 成本标签页 UI 重构 — 2026-04-23

#### 重构 / Refactored

- **成本标签页 UI 重构 / Cost Tab UI Overhaul**:
  合并「费用概览」和「费用明细」为统一的「费用分析」面板，消除三处重复的 Grand Total 显示。CSS 命名从 `prc-viz-*` / `prc-cost-*` 双命名空间统一为 `cost-*`。

  Merged "Cost Overview" and "Cost Breakdown" into a unified "Cost Analysis" panel, eliminating triple Grand Total display. CSS namespace unified from `prc-viz-*` / `prc-cost-*` to `cost-*`.

  | 维度 | 改前 | 改后 |
  |------|------|------|
  | 费用总计 | 3 处显示（月汇总 + 4 卡片 highlight + Grand Total 卡片） | 1 处（summary bar 芯片） |
  | 费用概览 | 4 个独立 highlight 卡片（总费用/最高消费/平均/模型数） | 紧凑 summary bar 芯片条 |
  | 柱状图 | 保持，改进 tooltip（新增 token 数量显示） | 保持 |
  | 费用明细 | 独立 `prc-cost-grid` 卡片网格（per-model 2×2 grid） | 紧凑行式（模型名 + 分色分项 + 总费用），合入面板 |
  | Grand Total 卡片 | 独立黄色边框大卡片 | **移除**（summary bar 已显示） |
  | CSS 命名 | `prc-viz-*` + `prc-cost-*`（~180 行） | `cost-*`（~150 行） |

- **重复函数清理 / Duplicate Function Cleanup**:
  `fmtUsd` / `fmtCost` / `fmtTokensK` 三个格式化函数合并为文件级共享的 `fmtUsd()` + `fmtTok()`。`buildMonthlyCostSummary` 改用共享 `fmtUsd()`。

  Deduplicated three formatting functions into shared file-level `fmtUsd()` + `fmtTok()`.

#### 移除 / Removed

- `buildCostVisualization()` — 合并入 `buildCostPanel()`
- `buildCostSummary()` — 合并入 `buildCostPanel()`
- `fmtCost()` / `fmtTokensK()` — 用 `fmtUsd()` / `fmtTok()` 替代
- `prc-viz-*` CSS（~90 行 highlight + bar chart 样式）
- `prc-cost-*` CSS（~90 行 card grid 样式）
- 3 条 Light Theme 覆盖（`prc-cost-card-total` / `prc-cost-grand-val` / `prc-cost-card.prc-cost-grand`）

#### 统计 / Stats

- **Files changed**: 1 (`src/pricing-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Net lines**: ~-120
- **New CSS classes**: `cost-panel`, `cost-chips`, `cost-chip`, `cost-bar-*`, `cost-detail-*`, `cost-legend-*`, `cost-note`

---

### Imported detail: 会话标签页 UI 重构 — 2026-04-23

#### 重构 / Refactored

- **会话标签页 UI 全面重构 / Sessions Tab UI Overhaul**:
  将「会话」标签页的视觉风格与「GM 数据」面板统一，CSS 命名空间从 `history-*` 迁移至 `ses-*`。

  Sessions tab visual design unified with GM Data panel. CSS namespace migrated from `history-*` to `ses-*`.

  | 维度 | 改前 | 改后 |
  |------|------|------|
  | 卡片布局 | 7 层垂直堆叠 + spotlight 子卡片 | 4 行紧凑行式卡片（标题→上下文→指标→操作） |
  | Summary Bar | 3 列独立统计卡片 | **移除**（信息冗余） |
  | Shortcut | 大块渐变卡片 | 紧凑水平芯片按钮（`ses-shortcut`） |
  | 搜索/筛选 | 独立 `.card` 容器 + 双行布局 | 单行工具栏（圆角搜索框 + 内联筛选标签） |
  | 操作按钮 | 含文字的大按钮 | 纯图标紧凑按钮（12px SVG） |
  | 悬浮提示 | 浏览器原生 `title`（~1s 延迟） | CSS tooltip（`data-tooltip` + `::after`，即时 0.12s 淡入） |
  | CSS 命名 | `history-*`（~740 行） | `ses-*`（~250 行） |

- **会话行精简 / Session Row Simplification**:
  移除每行的调用次数、步骤数、积分、模型名芯片（这些信息已在 GM Data 面板显示）。每行仅保留：时间范围 + 存储标签（Brain/Rec/PB）。

  Removed calls, steps, credits, and model name chips from session rows (already shown in GM Data). Each row now shows: time range + storage tags only.

#### 新增 / Added

- **CSS Tooltip 系统 / CSS Tooltip System**:
  基于 `data-tooltip` 属性的纯 CSS tooltip，使用 `::after` 伪元素实现。hover 即时显示（0.12s 淡入 + scale 微动效），无 JS 依赖。支持 `disabled` 按钮自动隐藏、Light/Dark 主题、`focus-visible` 可访问性。

  Pure CSS tooltip via `data-tooltip` attribute + `::after` pseudo-element. Instant display on hover (0.12s fade-in + scale micro-animation), no JS needed. Supports disabled state, light/dark theme, and focus-visible accessibility.

#### 移除 / Removed

- **`history-*` 死代码清理 / Dead CSS Cleanup**:
  - 移除 ~740 行旧 `history-*` CSS（主块 + 文件末尾 ~75 行 light theme 覆盖）
  - 移除 `renderSummary()` 函数及其调用
  - 移除 `ses-summary-bar` / `ses-stat*` / `ses-ctx-model` / `ses-chip-credit` 死 CSS
  - `webview-script.ts` 更新 2 处选择器（`.history-filter-btn` → `.ses-filter-btn`，`.history-group` → `.ses-group`）

#### 统计 / Stats

- **Files changed**: 3 (`src/webview-chat-history-tab.ts`, `src/webview-styles.ts`, `src/webview-script.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **CSS net**: ~-740 行旧 `history-*` + ~250 行新 `ses-*` + ~35 行 CSS tooltip = **净减 ~455 行 CSS**
- **New CSS classes**: `ses-shortcut`, `ses-toolbar`, `ses-search-wrap`, `ses-row`, `ses-badge`, `ses-chip`, `ses-act-btn`, `[data-tooltip]`

---

### Imported detail: Thinking Tokens 费用修复 — 2026-04-23

#### 修复 / Fixed

- **Thinking Tokens 费用双重计算 / Thinking Token Double-Counting Bug**:
  `outputTokens` 已包含 `thinkingOutputTokens`（即 `output = responseOutput + thinking`），但费用公式同时使用了 `outputTokens × output_price` 和 `thinkingTokens × thinking_price`，造成 thinking 被计费两次。

  修正：所有 8 处费用计算统一改为 `respOut = outputTokens - thinkingTokens`，仅用 `respOut × output_price` 计算输出费用。

  对 Claude 无影响（`thinkingTokens` 始终为 0），对 Gemini 修正约 12-15%。

  Fix: `outputTokens` includes `thinkingOutputTokens`, but the cost formula was using both `outputTokens × output_price` AND `thinkingTokens × thinking_price`, double-charging thinking. All 8 cost calculation sites now use `respOut = outputTokens - thinkingTokens` for the output cost.

- **月费用总计未包含待归档区 / Monthly Cost Missing Pending Archive**:
  `buildMonthlyCostSummary` 仅汇总已归档周期 + 当前活跃周期，遗漏了待归档区的 `estimatedCost`。

  修正：`buildPricingTabContent` 新增 `pendingArchiveCost` 参数，`webview-panel.ts` 传入 `lastPendingArchives.reduce(estimatedCost)`。费用概览、费用明细、月总计三处统一纳入。

  Fix: Monthly cost now includes pending archive `estimatedCost` sum. All three cost display sections (overview, breakdown, monthly) unified.

#### 改进 / Improved

- **移除 Cache Write 费用显示 / Remove Cache Write Cost Display**:
  API 从未上报 `cacheCreationTokens`（858 次调用全部为 0），移除相关 UI 避免误导：
  - `ModelCostRow` 删除 `cacheWriteCost`、`cacheWriteTokens` 字段
  - 费用明细卡片删除「缓存写入」行
  - 费用柱状图不再包含 cacheWrite 段
  - 自定义价格编辑器隐藏 cacheWrite 字段

  Removed cacheWrite cost from all UI surfaces since API never reports `cacheCreationTokens`. `ModelPricing` and `DEFAULT_PRICING` retain the field for future use.

#### 统计 / Stats

- **Files changed**: 5 (`src/pricing-store.ts`, `src/pricing-panel.ts`, `src/activity-panel.ts`, `src/gm/tracker.ts`, `src/webview-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 模型卡片费用行 + 全量 GM 数据 — 2026-04-23

#### 修复 / Fixed

- **Cost 标签页仅显示当前账号费用 / Cost Tab Only Showing Active Account**:
  `GMTracker._buildSummary()` 默认按当前账号过滤 `modelBreakdown`，导致 Cost 标签页只反映活跃账号的费用。

  Fix: `PanelPayload` 新增 `gmFullSummary` 字段，通过 `gmTracker.getFullSummary()`（`skipAccountFilter=true`）获取全量数据。Cost 标签页和 Settings `estimatedCostAllTime` 改用 `lastGMFullSummary`。

#### 新增 / Added

- **模型卡片费用行 / Per-Model Cost Row in Model Cards**:
  每个模型卡片（普通 + GM-only）在 Credits 行下方新增绿色 **Cost / 费用** 行，使用 `findPricing(responseModel) || findPricing(displayName)` 双重查找。数据源为 `gm.modelBreakdown`（当前账号）。

  New green Cost row in each model card, showing current account's per-model estimated cost.

- **模型统计汇总行费用 / Cost in Model Stats Total Row**:
  Sigma 合计行新增绿色费用标签，遍历 `conversations[].calls` 计算跨账号未归档总费用。

  New cost chip in the model stats total row, aggregating active (non-archived) costs across all accounts.

- **待归档区费用 / Cost in Pending Archive Panel**:
  `PendingArchiveEntry` 新增 `estimatedCost?: number` 字段。`baselineForQuotaReset()` 在归档时用 `findPricing(call.responseModel)` 即时计算费用存入。待归档面板直接读取累加显示。

  New `estimatedCost` field in `PendingArchiveEntry`, pre-computed at baseline time using `responseModel` pricing. Pending archive panel displays the sum.

  > 已有历史 entries 无此字段，下次额度重置后新 entries 自动包含。

- **findPricing display name fallback / Display Name Matching Enhancement**:
  `findPricing()` 新增第四层匹配：当输入看起来像 display name（含大写/空格/括号）时，自动转为 kebab-case 重试（如 `Claude Opus 4.6 (Thinking)` → `claude-opus-4-6-thinking` → prefix match `claude-opus-4-6`）。同时增加空字符串保护。

  Enhanced `findPricing()` with display name fallback: auto-converts to kebab-case for retry matching. Added empty string guard.

#### 三层费用展示逻辑 / Three-Layer Cost Display

| 位置 / Location | 范围 / Scope | 数据源 / Source |
|---|---|---|
| 模型卡片 / Model Card | 当前账号 / Current account | `gm.modelBreakdown` |
| 汇总行 / Total Row | 全账号、未归档 / All accounts, active | `conversations[].calls` |
| 待归档区 / Pending Archive | 全账号、已归档 / All accounts, archived | `PendingArchiveEntry.estimatedCost` |
| Cost 标签页 / Cost Tab | 全账号、全量 / All accounts, all | `gmFullSummary.modelBreakdown` |

#### 统计 / Stats

- **Files changed**: 6 (`src/pricing-store.ts`, `src/activity-panel.ts`, `src/gm/types.ts`, `src/gm/tracker.ts`, `src/webview-panel.ts`, `src/extension.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **New CSS classes**: `.act-card-row-cost`, `.mst-item-cost`, `.pending-stat-cost`

---

### Imported detail: 上下文情报系统 — 2026-04-23

#### 新增 / Added

- **上下文情报系统 / Context Intelligence System**:
  全新的「上下文情报」查看器，替代原有的「上下文检查点」查看器，统一展示所有系统注入的上下文内容。

  New "Context Intelligence" viewer replacing the old "Context Checkpoints" viewer, unified display of all system-injected context.

  **类型系统 / Type System**:
  - `GMSystemContextType`: 8 种分类 — `checkpoint` | `context_injection` | `user_info` | `user_rules` | `mcp_servers` | `workflows` | `ephemeral` | `system_preamble`
  - `GMSystemContextItem`: 统一数据结构（type / stepIndex / tokens / label / fullText / checkpointNumber?）
  - `GMCallEntry` + `GMConversationData` 新增 `systemContextItems: GMSystemContextItem[]` 字段
  - clone / slim / persistence 工具函数同步更新

  **数据提取 / Data Extraction** (`parser.ts`):
  - `classifySystemContext()`: 从 USER 消息内容识别系统注入类型（`<user_information>` / `<user_rules>` / `<mcp_servers>` / `<workflows>` / `# Conversation History` / `{{ CHECKPOINT }}` 等）
  - `extractSystemContextItems()`: 从 `messagePrompts` 提取所有匹配项
  - 完整集成到数据流：`extractPromptData` → `parseGMEntry` → `mergeGMCallEntries` → `maybeEnrichCallsFromTrajectory`（广播所有 call）
  - `deduplicateSystemContextItems()` 在 conversation 级按 `type:stepIndex` 去重

  **UI 查看器 / UI Viewer** (`activity-panel.ts`):
  - `buildContextIntelViewer()` 替代 `buildCheckpointViewer()`
  - 每种类型独立 SVG 图标 + 颜色标识（金色 Checkpoint / 蓝色上下文注入 / 绿色用户信息 / 紫色用户规则 / 青色 MCP / 粉色工作流 / 灰色系统前导）
  - 外层 `<details id="ciSection">` 双重折叠（默认收缩），`restoreDetailsState()` 自动记忆展开状态
  - 卡片式边框 + 琥珀色主题 + hover 交互效果
  - 标题栏按类型统计 badge（数量为 1 时不显示数字）
  - `stepIndex < 0` 的初始注入项不显示 step 标签

- **时间线系统注入分类扩展 / Timeline System Injection Classification**:
  `injectGMData()` 用户锚点分类新增识别 `<user_information>`、`<user_rules>`、`<mcp_servers>`、`<workflows>`，归类为橙色系统事件（不再误判为绿色用户消息）。

  Extended system injection classification in `injectGMData()` to recognize user_information, user_rules, mcp_servers, and workflows as system events instead of user messages.

#### 重构 / Refactored

- **`.act-badge` 圆角升级 / Badge Border Radius**:
  全局 `.act-badge` 新增 `padding: 1px 6px` + `border-radius: var(--radius-sm)`，从方块变为圆角药丸形。

  Global `.act-badge` upgraded with padding and border-radius for rounded pill shape.

#### 统计 / Stats

- **Files changed**: 7 (`src/gm/types.ts`, `src/gm/parser.ts`, `src/gm/tracker.ts`, `src/gm/index.ts`, `src/gm-tracker.ts`, `src/activity/tracker.ts`, `src/activity-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Net lines**: +366 -27
- **New types**: `GMSystemContextType`, `GMSystemContextItem`
- **New CSS classes**: `.ci-section`, `.ci-section-header`, `.ci-badges`

---

### Imported detail: 时间线实时费用标签 — 2026-04-23

#### 新增 / Added

- **时间线实时费用标签 / Per-Call Cost Tags in Timeline**:
  每条 reasoning 事件行新增 USD 费用标签（`act-tl-gm-cost`，绿色美元符号 SVG），通过 `findPricing(gmModel)` 查定价表实时计算。公式：`(input × price.input + output × price.output + cacheRead × price.cacheRead + thinking × price.thinking) / 1M`。位于 tokenParts 最左侧（费用 → 缓存 → 输入 → 输出 → 上下文）。

  New per-call USD cost tag on each reasoning event row, calculated via `findPricing(gmModel)` using the pricing table. Green dollar-sign SVG icon, placed leftmost in tokenParts.

- **Turn Header 费用合计芯片 / Turn Header Cost Chip**:
  气泡组新增 `seg-chip-cost`（绿色加粗），`buildSegmentStats()` 逐 action 调用 `findPricing()` 累加费用。位于调用和缓存之间。

  New `seg-chip-cost` in Turn headers showing aggregated per-turn USD cost, placed between calls and cache chips.

- **待归档区缓存 Token 统计 / Pending Archive Cache Token Stats**:
  `PendingArchiveEntry` 新增 `totalCacheRead: number` 字段。`baselineForQuotaReset()` 两条聚合路径（summary/cache）均累加 `cacheReadTokens`。`buildPendingArchivePanel()` 在输出和积分之间渲染缓存芯片（`totalCache > 0` 时显示）。

  New `totalCacheRead` field in `PendingArchiveEntry`. Both aggregation paths in `baselineForQuotaReset()` accumulate `cacheReadTokens`. Cache chip rendered in pending archive stats between output and credits.

#### 重构 / Refactored

- **积分标签位置调整 / Credits Tag Repositioned**:
  事件行：积分从 tokenParts（右侧固定区）移到 statusParts（左侧偶现区），位于报错后面。Turn Header：积分从工具后面移到报错后面。最终顺序（左→右）：报错 → 积分 → 工具 → TTFT → 耗时 | 费用 → 缓存 → 输入 → 输出 → 上下文。

  Credits moved from tokenParts (right-anchored) to statusParts (occasional zone), placed after error. Final order: error → credits → tools → TTFT → duration | cost → cache → in → out → ctx.

#### 修复 / Fixed

- **待归档 Credits i18n 缺失 / Pending Archive Credits Missing i18n**:
  `buildPendingArchivePanel()` 中 Credits 标签从硬编码英文 `Credits` 改为 `tBi('Credits', '积分')`。

  Credits label in pending archive changed from hardcoded `Credits` to `tBi('Credits', '积分')`.

#### 统计 / Stats

- **Files changed**: 3 (`src/activity-panel.ts`, `src/gm/tracker.ts`, `src/gm/types.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **New CSS classes**: `.act-tl-gm-cost` (event row), `.seg-chip-cost` (turn header)
- **New import**: `findPricing` from `pricing-store.ts` into `activity-panel.ts`

---

### Imported detail: Turn Header 气泡组重排 — 2026-04-23

#### 重构 / Refactored

- **Turn Header 气泡组重排 / Turn Header Chip Reordering**:
  Timeline「最近操作」中每轮 Turn header 的气泡组（`seg-chips`）从左到右重新排序，基于右对齐稳定性原则：右侧边缘锚定最常出现的元素，左侧放置偶尔/罕见元素。消失的偶尔元素不会破坏右侧对齐。

  Turn header chips reordered for right-alignment stability: stable elements anchor the right edge, occasional items grow leftward when present.

  | 位置（左→右） | 气泡 | 出现频率 |
  |---|---|---|
  | 最左（罕见） | `error(N)` | 仅出错时 |
  | ← | `🔧N 工具` | 仅使用工具时 |
  | ← | `N.N 积分` | 仅积分计费时 |
  | → | `N 调用` | 几乎每轮 |
  | → | `Nk 缓存` | 几乎每轮 |
  | → | `Nk 输入 / Nk 输出` | 几乎每轮 |
  | 最右（锚定） | `上下文 Nk` | 几乎每轮 |

- **事件行标签重排 / Event Row Tag Reordering**:
  Timeline 每条 reasoning 事件行的右侧 GM 精确标签同步重排，从左到右：`缓存 → 输入 → 输出 → 上下文 → 积分`。上下文作为最右侧锚点，与 Turn header 对齐。

  Event row GM tags reordered (left→right): cache → in → out → ctx → credits. Context anchors the right edge, matching Turn headers.

#### 新增 / Added

- **上下文窗口气泡 / Context Window Chip**:
  Turn header 新增 `seg-chip-ctx`（紫色主题），显示该轮最后一条 reasoning 事件的 `gmContextTokensUsed`，标注格式 `上下文 Nk` / `Ctx Nk`。

  New `seg-chip-ctx` (purple theme) showing the last reasoning event's context window size per turn.

#### 移除 / Removed

- **耗时气泡 / Duration Chip**: 移除 `seg-chip-dur`（基于首尾事件时间差的秒数），因为不精确（1 次调用 = 0s）。同步移除 `buildSegmentStats()` 中的 `durationSec` / `minTime` / `maxTime` 计算。

  Removed imprecise duration chip (depended on first/last event timestamp diff). Removed `durationSec` calculation from `buildSegmentStats()`.

- **模型名气泡 / Model Name Chip**: 从 Turn header 移除 `seg-chip-model`，因为每条事件行内已通过 `act-tl-model` 显示模型名，header 重复显示无价值。

  Removed `seg-chip-model` from Turn headers — model name already displayed per-event-row via `act-tl-model`.

#### 统计 / Stats

- **Files changed**: 1 (`src/activity-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 模型信息卡 UI 重构 — 2026-04-23

#### 重构 / Refactored

- **模型信息卡 UI 重构 / Model Info Card UI Overhaul**:
  从 `prc-dna-card` 网格式小方块布局完全重构为 `act-model-card` 行式布局，与 GM 数据标签页的"模型统计"视觉风格统一：
  - 卡片结构：`act-card-header` + `act-card-body`（`act-card-row` 行式 icon+label+value） + `act-card-footer`（可折叠 MIME/技术参数）
  - 数据行带 SVG icon（调用/步骤/积分/重试/错误），分隔线分组，错误行红色高亮
  - 缓存模型使用 `act-checkpoint-model` 淡化样式 + `act-badge` 标签

  Rewrites model info cards from `prc-dna-card` grid layout to `act-model-card` row-based layout, matching the GM Data tab's "Model Stats" visual style.

- **同名模型去重 / Same-Name Model Deduplication**:
  `buildModelDNACards()` 在排序后按规范化 displayName（`.toLowerCase()`）合并重复条目。有当前 GM 数据的优先保留，persisted-only 的合并后丢弃。

  Deduplicates by normalized displayName after sorting. Entries with current GM data take priority; persisted-only duplicates are merged and discarded.

- **responseModel 智能隐藏 / Smart responseModel Suppression**:
  当 `responseModel`（如 `claude-opus-4-6-thinking`）与卡片标题（如 "Claude Opus 4.6 (Thinking)"）去标点比较后本质相同时，隐藏 `responseModel` 避免冗余显示。

  Hides `responseModel` when it's essentially the same as the card title after stripping punctuation/spaces.

- **Meta 信息条视觉升级 / Meta Bar Visual Enhancement**:
  `prc-dna-meta` → `prc-dna-meta-bar`：从纯文字行改为带蓝色左边框 + 半透明背景 + 圆角边框的容器，增加视觉层级感。深色/浅色主题完整适配。

  `prc-dna-meta` → `prc-dna-meta-bar`: from plain text to a container with blue left border, subtle background, and rounded border for better visual hierarchy.

#### 统计 / Stats

- **Files changed**: 2 (`src/pricing-panel.ts`, `docs/project_structure.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: 缓存账号追踪会话修复 — 2026-04-23

#### 修复 / Fixed

- **缓存账号追踪会话永不结束 / Cached Account Tracking Sessions Never Ending**:
  `processUpdate()` 只接收当前登录账号的 API configs，缓存账号的 `ModelState` 永远无法走到 `isCycleEnded()` 检查，导致追踪会话停留在 "追踪中" 状态直到用户手动切换到该账号。

  `processUpdate()` only receives API configs for the active account. Cached accounts' `ModelState` never reaches `isCycleEnded()`, leaving sessions stuck in "ACTIVE" until the user manually switches to that account.

  **修复**: `QuotaTracker` 新增 `archiveExpiredSessions(email, modelLabels)` 方法。`checkCachedAccountResets()` 在检测到缓存账号额度过期时（触发 GM baseline 的同时），同步调用此方法归档对应的追踪会话。通过 `stateKey` 前缀匹配账号 + `modelLabel`/`poolModels` 匹配池范围。

  Fix: New `archiveExpiredSessions()` method on `QuotaTracker`. Called by `checkCachedAccountResets()` alongside GM baselining when cached account quota expires. Matches by `stateKey` email prefix + `modelLabel`/`poolModels` pool scope.

#### 新增 / Added

- **当前账号追踪会话置顶高亮 / Current Account Session Pin & Highlight**:
  额度追踪标签页中，当前登录账号的活跃追踪会话自动置顶排序，并用绿色外观区分：

  | 元素 | 样式 |
  |------|------|
  | 左边框 | 绿色（`--color-ok`），其他账号为蓝色 |
  | 背景 | 半透明绿色 `rgba(74,222,128,0.06)` |
  | 边框 | 绿色细边框 `rgba(74,222,128,0.18)` |
  | 模型名 | 绿色文字 |

  **接口变更 / API Changes**:
  - `buildHistoryHtml()` 新增可选 `currentAccountEmail` 参数
  - `buildSessionCard()` 新增 `isCurrentAccount` 参数，控制 `qt-card-current` 类
  - 活跃会话排序：当前账号优先，然后按开始时间降序
  - 深色/浅色主题完整适配

#### 统计 / Stats

- **Files changed**: 4 (`src/quota-tracker.ts`, `src/extension.ts`, `src/webview-history-tab.ts`, `src/webview-panel.ts`, `src/webview-styles.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Root cause**: `processUpdate()` 只处理当前账号 configs → 缓存账号 `ModelState` 永远不 cycle-end → `archiveExpiredSessions()` 作为外部触发的归档入口

---

### Imported detail: 日历模块 GM-only 清理 — 2026-04-23

#### 重构 / Refactored

- **日历模块 GM-only 清理 / Calendar Module GM-Only Cleanup**:
  日历标签页全面移除过时的 Step API 数据渲染，统一为 GM 精确数据源。

  **汇总网格清理 / Summary Grid Cleanup**:
  | 项目 | 动作 | 原因 |
  |------|------|------|
  | 错误（Errors） | 移除 | Step API `totalErrors`，GM 有更精确的 `retryErrors` |
  | 周期（Cycles） | 移除 | 一天一条记录，恒等于天数，冗余 |
  | GM 调用 ×2 | 去重 | 复制粘贴 bug，同一块渲染了两次 |
  | 缓存命中率 | 从日摘要移除 | 技术效率指标，在日回顾中价值低（模型明细行保留） |

  **日详情面板清理 / Day Detail Panel Cleanup**:
  - 移除所有 Activity 变量（`totalReasoning`/`totalToolCalls`/`totalErrors`/`totalInput`/`totalOutput`）
  - 移除 `mergedModel` 聚合和 `mergedModelHtml` 渲染（Step API 模型汇总）
  - 移除 `displayTokens` 降级逻辑，直接使用 `gmTotalTokens`
  - 移除缓存命中率加权平均计算
  - Tokens 显示改为条件渲染（`gmTotalTokens > 0`）

  **死代码清理 / Dead Code Removal**:
  - 删除 `buildMergedModelRows()`（Activity 模型汇总，计算后未使用）
  - 删除 `buildCycleCard()`（旧多周期卡片，无调用方）
  - 删除 `buildPerModelRows()`（Activity per-model 行，无调用方）
  - 删除 `buildGMModelRows()`（仅被 `buildCycleCard` 调用）
  - 清理未使用的导入（`DailyCycleEntry`/`ModelCycleStats`/`GMModelCycleStats`/`formatShortTime`/`formatDuration`）

  **highActivity 判断修正 / High Activity Detection Fix**:
  月历格子的高活跃度指示器从过时的 `totalReasoning > 20`（Step API）改为 `gmCalls > 20`（GM 精确数据）。`MonthCellSummary` 新增 `gmCalls` 字段支持此判断。

#### 统计 / Stats

- **Files changed**: 2 (`src/webview-calendar-tab.ts`, `src/daily-store.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Net lines**: ~-155

---

### Imported detail: Credits 显示统一 — 2026-04-23

#### 重构 / Refactored

- **Credits 显示统一 (i18n) / Credits Display Unification**:
  全面统一 GM 数据面板中所有 credits/积分 的显示格式，从硬编码英文缩写 `cr` / `Credits` 改为 `tBi` 双语切换。

  | 位置 | 改前 | 改后 |
  |------|------|------|
  | Summary Bar 芯片 label | `Credits` | `tBi('Credits', '积分')` |
  | Summary Bar tooltip | `消耗的 credits` | `消耗的积分` |
  | 模型卡片 Credits 行 | `Credits` | `tBi('Credits', '积分')` |
  | Timeline 事件行 tag | `cr` | `tBi('credits', '积分')` |
  | Timeline segment header chip | `87.0 cr` | `87.0 credits/积分` |
  | Timeline 帮助面板示例 | `9 cr` | `9 credits/积分` |
  | 对话分布 credits chip | `cr` | `tBi('credits', '积分')` |

#### 新增 / Added

- **积分调用次数 / Credit Call Count**:
  模型卡片 Credits 行新增积分调用次数标注（橙色小字），显示消耗了积分的调用数。

  - 类型层: `GMModelStats` 新增 `creditCallCount: number`
  - 数据层: `tracker.ts` + `summary.ts` 三条聚合路径统计 `credits > 0` 的调用数
  - UI: `189.0 (22次)` — 括号内橙色小字，默认可见
  - CSS: 新增 `.act-credit-calls`（`font-size:0.82em`, `color:var(--color-orange-light)`, `opacity:0.7`）

- **对话分布账号贡献标注 / Per-Account Credit Annotation in Conversations**:
  对话分布中总积分保持全部账号累计（对话内可能切换账号），同时新增当前账号贡献的 `+x` 标注。

  - 类型层: `GMConversationData` 新增 `accountCredits?: number`
  - 数据层: `tracker.ts` 用 `accountFilteredCalls` 预计算当前账号贡献
  - UI: `821 积分 +292`（仅当部分来自当前账号时显示 `+x`）

#### 移除 / Removed

- **Timeline 冗余模型气泡 / Timeline Redundant Model Chip**:
  `buildMetaTags()` 不再输出 `act-tl-tag-model` 模型气泡（蓝色 `act-tl-model` 已在事件行内显示相同信息）

- **模型卡片冗余 responseModel footer / Model Card Redundant Footer Tag**:
  移除模型卡片底部的 `claude-opus-4-6-thinking` raw API 名称标签（卡片头部已显示 normalized 名称 `Claude Opus 4.6 (Thinking)`）。同时移除 GM-only 卡片的相同冗余标签。

#### 统计 / Stats

- **Files changed**: 4 (`src/activity-panel.ts`, `src/gm/types.ts`, `src/gm/tracker.ts`, `src/gm/summary.ts`)
- **TypeScript compile**: Zero errors
- **Net lines**: +38 -19

---

### Imported detail: GM Data 面板视觉精简 — 2026-04-23

#### 重构 / Refactored

- **GM Data 面板视觉精简 / GM Data Panel Visual Refinement**:
  全面清除面板中的信息冗余和视觉噪音，提升信噪比。

  | 维度 | 改前 | 改后 |
  |------|------|------|
  | GM 徽章 | ~20+ 处绿色 `gm-badge-real` 装饰标注 | 全部移除（数据源 100% GM，无需标注） |
  | Performance Baseline | 独立双列区块 | 移除（TTFT 数据已在 Model Cards 显示） |
  | Cache Efficiency | 独立双列区块 | 移除（Cache Hit Rate 已在 Model Cards 显示） |
  | GM 覆盖率 | Timeline 标题旁 `GM 85%` badge | 移除（无实际用途） |

- **时间线图例重设计 / Timeline Legend Redesign**:
  原占用 ~36 行页面高度的可折叠 `<details>` 图例块替换为标题右侧 18px 圆形 `(?)` 帮助按钮。hover 时弹出 280×260px 不透明浮动面板（`#1e1e2e` 实色背景 + `backdrop-filter: blur`），精简展示步骤基础和 Token 指标的样本+说明。

  Legend replaced from large collapsible block to a compact `(?)` hover tooltip button in the section title bar.

- **检查点查看器移入 Timeline / Checkpoint Viewer Embedded in Timeline**:
  从独立 section 移入「最近操作」区块顶部（标题 → 检查点 → 时间线事件流），与当前对话上下文贴合。同步移除了标题中冗余的对话标题文字（已在 Timeline badge 显示）。

  Checkpoint viewer moved from standalone section into the Timeline section header area.

- **对话分布卡片化重设计 / Conversation Cards Redesign**:
  扁平文本列表重设计为带彩色左边框的独立卡片（6 色循环：蓝/绿/黄/红/青/紫）：

  | 元素 | 改前 | 改后 |
  |------|------|------|
  | 标题 | `会话 xxxxxxxx`（截断 ID） | 实际对话标题气泡芯片（`act-conv-title-chip`） |
  | 布局 | 双行堆叠 | 单行水平（标题 `flex:1` 截断 + 右侧 `flex-shrink:0` 固定） |
  | 指标 | 调用 + 覆盖率% + 输入 token + credits | 调用次数 + credits + 日期范围 |
  | 日期 | 无 | `MM/DD HH:mm → MM/DD HH:mm`（从 calls.createdAt 提取） |
  | 交互 | 无 | hover 微位移 + 完整 cascadeId tooltip |
  | 滚动 | 固定 240px | max-height 300px + 自定义 4px 细滚动条 |

#### 新增 / Added

- **对话标题解析 / Conversation Title Resolution**:
  Timeline 标题 badge 和对话分布卡片从 `gmSummary.conversations` 查找实际对话标题（`GMConversationData.title`），无标题时 fallback 到 cascadeId 前 8 位。hover 显示完整 cascadeId。`buildTimeline()` 新增可选 `gm` 参数用于标题查找。

  Timeline title and conversation cards now resolve actual conversation titles from GM data.

#### 移除 / Removed

- 所有 `gm-badge-real` 装饰徽章（`activity-panel.ts` ~20 处 + `pricing-panel.ts` 2 处）
- Performance Baseline 独立区块（`buildPerformanceChart()` 调用入口）
- Cache Efficiency 独立区块（`buildCacheEfficiency()` 调用入口）
- 可折叠时间线图例 `<details>` 块 + ~140 行 `.act-tl-legend-*` CSS + 6 个 light theme override
- Summary Bar `gmTag` 逻辑
- Timeline `GM xx%` 覆盖率 badge
- Timeline「当前对话」四字标签
- 对话分布中的覆盖率百分比、输入 token、`会话` 前缀
- 检查点查看器标题中的对话标题文字

#### 统计 / Stats

- **Files changed**: 2 (`src/activity-panel.ts`, `src/pricing-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **CSS net**: 删除 ~140 行旧 legend CSS，新增 ~100 行 tooltip CSS + ~90 行 conversation card CSS
- **Design principle**: 信噪比优先 — 合并冗余指标、移除无意义装饰、将关联内容合并（检查点→Timeline）、按需展示（图例→tooltip）

#### 修复 / Fixed

- **错误详情展开/收缩交互修复 / Error Details Expand/Collapse Fix**:
  修复错误消息 `<details>/<summary>` 展开组件的多个交互缺陷：

  | # | 问题 | 原因 | 修复 |
  |---|------|------|------|
  | 1 | 展开后内容重复 | summary 和 full div 同时显示完整文本 | 展开时完全隐藏 summary |
  | 2 | 短消息不应可展开 | 所有消息无条件使用 `<details>` | JS 检测 `scrollWidth <= clientWidth`，未溢出加 `.no-overflow` 禁用箭头和点击 |
  | 3 | 长消息截断但无法展开 | summary 缺少 `display:block; min-width:0` | 补齐 CSS 使 `text-overflow:ellipsis` 正常工作 |
  | 4 | 展开后无法收缩 | summary 完全隐藏后无点击目标 | body 事件代理：点击展开后的完整文字即可收缩 |
  | 5 | 展开/收缩箭头消失致布局跳动 | `font-size:0` 导致 `0.65em` 箭头也为 0 | 折叠态 summary 显示 `▶`，展开态 `.gm-err-msg-full::before` 显示 `▼`，各自独立 |

  **最终交互**: 短消息无箭头直接显示全文；长消息 `▶ + 截断...` → 点击展开 → `▼ + 完整文字` → 点击收缩。

  Files changed: 2 (`src/activity-panel.ts`, `src/webview-script.ts`)

---

### Imported detail: 日历数据翻倍修复 — 2026-04-22

#### 修复 / Fixed

- **日历数据翻倍 / Calendar Data Duplication**:
  每次额度重置触发时（`onQuotaReset`/`checkCachedAccountResets`/`baselineExpiredPoolsForAccount`），代码先调用 `getFullSummary()` 获取当前全量未归档数据的完整快照，然后以 `append` 模式追加到 DailyStore 的同一天。日历渲染时将所有 cycles 的数据求和，导致同一天内发生多次额度重置时数据成倍增长（如 1124 → 2248 → 3372）。成本数据同步翻倍。

  Each quota reset event called `getFullSummary()` for a complete snapshot and appended it to DailyStore. Calendar rendering summed all cycles, causing N× duplication when N resets fired on the same day (e.g., 1124 → 2248 → 3372). Costs doubled accordingly.

  **修复**: 彻底重构归档数据流——额度重置时**只做 baseline**（标记调用为待归档），不再写 DailyStore。日历数据仅在午夜 `performDailyArchival()` 时一次性写入。

  Fix: Restructured archival data flow — quota resets only baseline calls (mark as pending archive), no DailyStore writes. Calendar data is written once at midnight by `performDailyArchival()`.

#### 新增 / Added

- **`getArchivalSummary()` 全量归档快照 / Full Archival Snapshot**:
  `GMTracker` 新增 `getArchivalSummary()` 方法，调用 `_buildSummary(skipAccountFilter=true, skipArchivalFilter=true)`。跳过账号过滤和归档过滤，返回当天全量数据（待归档区 + 活跃调用），确保午夜归档时 DailyStore 获得完整的一天数据。

  New `GMTracker.getArchivalSummary()` method bypasses both account filtering and archival filtering, returning complete day data (pending-archive + active calls) for midnight DailyStore writes.

- **`_buildSummary()` `skipArchivalFilter` 参数 / New Parameter**:
  `_buildSummary()` 新增第二参数 `skipArchivalFilter`（默认 `false`）。为 `true` 时跳过 `_archivedCallIds` 和 `_archivedAccountModelCutoffs` 过滤，直接使用 `sliced`（全部当前周期调用）。

  New `skipArchivalFilter` parameter for `_buildSummary()`. When `true`, skips archival filtering and uses all current-cycle calls.

#### 重构 / Refactored

- **额度重置预快照移除 / Pre-Reset Snapshot Removal**:
  从 `extension.ts` 的三处额度重置回调中完全移除 `addDailySnapshot` 预快照逻辑（约 75 行）。额度重置回调现在只调用 `baselineForQuotaReset()`，不再涉及日历数据。

  Removed ~75 lines of pre-baseline DailyStore snapshot code from all three quota reset callbacks in `extension.ts`.

- **午夜归档数据源 / Midnight Archival Data Source**:
  `performDailyArchival()` 从 `getFullSummary()`（排除已归档调用）切换为 `getArchivalSummary()`（包含全部调用），确保午夜归档包含当天的完整用量数据。

  `performDailyArchival()` switched from `getFullSummary()` to `getArchivalSummary()`, ensuring midnight archival captures complete daily usage including already-baselined calls.

#### 统计 / Stats

- **Files changed**: 3 (`src/extension.ts`, `src/gm/tracker.ts`, `src/daily-archival.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Root cause**: `getFullSummary()` 返回累积快照 + `append` 追加模式 → 同一天 N 次重置 = N 倍数据；修复后额度重置不写日历，午夜用 `getArchivalSummary()` 一次写入完整数据

---

### Imported detail: 模型标识系统现代化 — 2026-04-22

#### 重构 / Refactored

- **模型标识系统现代化 / Model Identity System Modernization**:
  从硬编码 i18n 显示名映射（`en`/`zh` 双语键）迁移为纯 API 驱动的动态命名架构。LS API `GetUserStatus` 返回的 `label` 字段成为唯一命名来源，`updateModelDisplayNames()` 在每次 API 轮询时动态填充 `modelDisplayNames` Record。

  Migrated from hardcoded i18n display name mappings (`en`/`zh` keys) to a purely API-driven dynamic naming architecture. The LS API `GetUserStatus` `label` field is now the single source of truth, dynamically populated via `updateModelDisplayNames()` on each API poll.

  **关键变更 / Key Changes**:
  | 维度 | 改前 | 改后 |
  |------|------|------|
  | 数据源 | 静态 `modelDisplayNames` 对象（`en`/`zh` 双键） | 动态 `Record<string, string>`，API 轮询时填充 |
  | i18n 依赖 | `tBi` + `getLanguage()` 选择语言 | 无 i18n 依赖，直接使用 API label |
  | 旧数据兼容 | 无 | `LEGACY_ZH_MODEL_NAMES` 映射表，自动清洗持久化中文名 |

- **持久化数据运行时清洗 / Runtime Data Normalization**:
  所有从 DailyStore / Model DNA / PricingStore 读取持久化数据的 UI 路径均集成 `normalizeModelDisplayName()` 运行时清洗，无需破坏性迁移已存储的 JSON 数据。

  All UI paths reading persisted data from DailyStore / Model DNA / PricingStore now apply `normalizeModelDisplayName()` at render time, avoiding destructive migration of stored JSON data.

  **覆盖路径 / Normalized Paths**:
  - `webview-calendar-tab.ts` — `buildPerModelRows` / `buildGMModelRows` / `buildMergedModelRows` / `buildMergedGMRows` / model chip
  - `daily-store.ts` — `getMonthCostBreakdown()` 聚合
  - `pricing-panel.ts` — `buildMonthlyCostSummary()` 合并 + `buildModelDNACards()` 卡片名
  - `model-dna-store.ts` — `clonePersistedEntry()` / `buildPersistedEntry()` / `restoreModelDNAState()`

#### 新增 / Added

- **`LEGACY_ZH_MODEL_NAMES` 遗留映射 / Legacy Chinese Name Mapping**:
  `models.ts` 新增静态映射表，将 5 个已知中文模型名（如 `Gemini 3.1 Pro (强)` → `MODEL_PLACEHOLDER_M37`）解析回 canonical model ID。`resolveModelId()` 在动态 map 查找失败后回退至此表，确保历史数据无缝归一化。

  New static mapping resolving 5 known Chinese model display names back to canonical model IDs. Used as fallback in `resolveModelId()` when dynamic map lookup fails.

#### 移除 / Removed

- **i18n 模型名依赖 / i18n Model Name Dependencies**:
  - `models.ts` 中移除 `tBi` 导入和所有 `zh` 字段映射
  - 测试文件移除 `setLanguage('zh')` 调用和跨语言合并测试
  - `extension.ts` 注释中的中文模型名示例替换为英文

#### 清理 / Cleanup

- **测试用例更新 / Test Suite Updates**:
  - `model-dna-store.test.ts` — 改用 `updateModelDisplayNames()` 注入动态名称
  - `gm-tracker.test.ts` — 移除跨语言 GM 恢复测试，`beforeEach` 注入英文名
  - `activity-tracker.test.ts` — 移除跨语言模型桶合并测试

#### 统计 / Stats

- **Files changed**: 7 (`src/models.ts`, `src/daily-store.ts`, `src/pricing-panel.ts`, `src/extension.ts`, `src/webview-calendar-tab.ts`, `tests/model-dna-store.test.ts`, `tests/gm-tracker.test.ts`, `tests/activity-tracker.test.ts`)
- **TypeScript compile**: Zero errors
- **Key design**: 持久化数据不做破坏性迁移，渲染层运行时清洗；`LEGACY_ZH_MODEL_NAMES` 作为有限回退表兜底历史数据

---

### Imported detail: GM-only Timeline 架构 — 2026-04-22

#### 重构 / Refactored

- **GM-only Timeline 架构 / GM-Only Timeline Architecture**:
  `injectGMData()` 从"GM 注解 step 事件"重构为"GM 全量替换 Timeline"。所有 `step` 和 `estimated` 源事件被删除，由 `gm_virtual`（reasoning）和 `gm_user`（用户锚点）完全替代。Timeline 不再依赖 Step API 的 `processedIndex`，免疫对话撤回导致的数据丢失。

  `injectGMData()` refactored from "GM annotates step events" to "GM replaces entire Timeline". All `step`/`estimated` events are purged and replaced by `gm_virtual` + `gm_user` events. Timeline no longer depends on Step API's `processedIndex`, immune to conversation rewind data loss.

- **Segment Header 轮次编号 / Turn Number Headers**:
  段落 Header 从重复用户消息预览改为轮次编号（`第 N 轮` / `Turn N`），用户消息仅在 body 中显示一次，消除重复信息。

  Segment headers changed from repeating user message preview to turn numbers (`第 N 轮` / `Turn N`). User message displayed once in the segment body only.

#### 修复 / Fixed

- **GM 最后一条调用丢失 / Last GM Call Missing**:
  `GMTracker.fetchAll()` 对 IDLE 对话跳过 re-fetch。当对话从 RUNNING → IDLE 转换时，最后一个 GM 调用可能还未被捕获，变 IDLE 后永远不再 re-fetch。修复：新增 `_lastRunningStatus` Map 跟踪运行状态，RUNNING → IDLE 转换时强制一次额外 re-fetch。

  `GMTracker.fetchAll()` skipped IDLE conversations. The last GM call might not have been captured during the final RUNNING poll; once IDLE, it was never re-fetched. Fix: new `_lastRunningStatus` Map tracks RUNNING→IDLE transition and forces one extra re-fetch.

- **Timeline 新步骤空白 / Timeline Blank on New Steps**:
  GM-only 替换代码无条件删除所有 step 事件，但 `injectGMData()` 仅在 `activityChanged || gmChanged` 时执行。如果两者都没变化，step 事件已删但 gm_virtual 未创建 → Timeline 空白。修复：`injectGMData()` 改为无条件执行（只要 `lastGMSummary` 存在）。

  GM-only replacement deleted all step events, but `injectGMData()` only ran when `activityChanged || gmChanged`. Fix: now runs unconditionally whenever `lastGMSummary` exists.

- **GM Coverage Boundary 保护 / Coverage Boundary Protection**:
  Steps API 比 GM API 更快，新 AI 回复立即创建 step 事件，但 GM 可能还没捕获。旧代码无条件删除所有 step 事件 → 空白。修复：计算每个对话的 `maxGMStep`，仅删除 `stepIndex ≤ maxGMStep` 的 step 事件，保留未覆盖的 step 作为临时占位。GM 追上后自动替换为更丰富的 gm_virtual 事件。

  Steps API is faster than GM API. Fix: compute `maxGMStep` per conversation, only remove step events within GM coverage range. Beyond-coverage step events are kept as temporary placeholders until GM catches up.

#### 新增 / Added

- **System 事件渲染 / System Event Rendering**:
  CHECKPOINT 和会话历史注入（`# Conversation History`）不再被过滤掉，改为创建 `category: 'system'` 事件。CHECKPOINT 显示为 `Checkpoint N`，会话历史显示为 `上下文注入`。专属 CSS 样式：橙色半透明背景 + 左侧橙色边条 + 剪贴板 SVG 图标。不打断 segment 分组（作为 action 内嵌显示）。EPHEMERAL 仍跳过。

  CHECKPOINT and Conversation History injections now create `category: 'system'` events with amber styling instead of being filtered out. EPHEMERAL still skipped.

- **卸载重装 Timeline Bootstrap / Reinstall Timeline Bootstrap**:
  `activate()` 启动时检测到全新安装（无 `activityTrackerState`）但有文件存储的 `gmDetailedSummary` 时，立即调用 `injectGMData()` 预填 Timeline。用户重装后立即看到历史调用结构（model、tokens、steps），文字预览在首次 poll 后补齐。

  `activate()` detects fresh install (no saved activity state) but existing file-backed GM summary, bootstrapping the timeline immediately. Text previews populate after the first poll cycle.

#### 移除 / Removed

- **展开功能 / Expand Feature**:
  移除用户消息和 AI 响应的展开功能（`hasExpand` 硬编码 `false`）。GM 架构下 `aiSnippetsByStep` 只有短预览，`fullAiResponse` 不再设置，展开无意义。用户消息截断至 40 字符已足够。

  Removed expandable full-text feature for both user messages and AI responses. Under GM-only architecture, expand has no useful content to show.

- **Estimated 事件 / Estimated Events**:
  从 `processTrajectories()` 中删除约 24 行 estimated 事件创建代码。从 `buildMetaTags()` 和 `buildSegmentStats()` 中清理所有 `estimated` 相关分支。Timeline 不再出现 "Estimated" 标签。

  Removed ~24 lines of estimated event creation from `processTrajectories()`. Cleaned up `estimated` branches from `buildMetaTags()` and `buildSegmentStats()`.

#### 统计 / Stats

- **Files changed**: 4 (`src/activity/tracker.ts`, `src/activity-panel.ts`, `src/extension.ts`, `src/gm/tracker.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Root cause chain**: Step API 构建的 Timeline 被 GM 数据全量替换 → Coverage Boundary 防止 GM 延迟时空白 → RUNNING→IDLE 过渡 re-fetch 防止最后调用丢失 → 无条件注入保证每次 poll 刷新

---

### Imported detail: 错误统计归属修复 — 2026-04-22

#### 修复 / Fixed

- **扩展重启后错误统计归属错误 / Error Attribution After Extension Restart**:
  扩展重启后 `_currentAccountEmail` 从持久化恢复为上一次的账号（可能已过时），但 `handleAccountSwitchIfNeeded()` 要等到第 2 个轮询周期才执行（`STATUS_REFRESH_INTERVAL = 2`）。在此期间，`gmTracker.fetchAll()` 会用旧账号标记所有新调用 → 这些调用后续被 `accountFilteredCalls` 过滤 → 错误统计少计。

  After extension restart, `_currentAccountEmail` restored from persistence with a stale account email. `handleAccountSwitchIfNeeded()` only runs every 2nd poll cycle, so the first `fetchAll()` tagged new calls with the wrong account. These calls were then filtered out of `accountFilteredCalls`, under-counting errors.

  **修复**: `pollContextUsage()` 中首次轮询（`!firstPollDone`）强制刷新用户状态，确保 `_currentAccountEmail` 在第一次 `fetchAll()` 前更新为实际登录账号。
  Fix: Force user status refresh on first poll (`!firstPollDone`), ensuring `_currentAccountEmail` is updated before the first `fetchAll()`.

#### 改进 / Improved

- **`_callAccountMap` key 改用调用身份标识 / Identity-Based Call Account Mapping**:
  `_callAccountMap` 的 key 从数组下标（`cascadeId:index`）改为调用身份（`exec:{executionId}` 或 `cascadeId:stepIndices:model` 回退）。数组下标依赖 API 返回的稳定顺序，如果调用顺序因增强/重新排序而变化，标记会错位。新 key 绑定调用本身而非位置，同时兼容 legacy key 迁移。

  `_callAccountMap` key changed from array index (`cascadeId:index`) to call identity (`exec:{executionId}` or `cascadeId:stepIndices:model` fallback). Array index depends on stable API ordering; identity-based keys are immune to reordering. Legacy key migration included.

#### 统计 / Stats

- **Files changed**: 2 (`src/extension.ts`, `src/gm/tracker.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Root cause**: `STATUS_REFRESH_INTERVAL(2)` 导致首次轮询跳过账号刷新 → `fetchAll()` 用 restore 的旧账号标记新调用 → 错误被归到错误账号

---

### Imported detail: 缓存账号归档修复 — 2026-04-22

#### 修复 / Fixed

- **缓存账号额度重置归档失效 / Cached Account Quota Reset Archival Failure**:
  `checkCachedAccountResets()` 之前被放置在 3 个 `try { ... } catch { /* Silent */ }` 块内部，当网络请求异常或函数本身抛错时被静默吞掉，导致归档逻辑从未执行。修复：移至 `pollContextUsage()` 的 `finally` 块中独立执行，包裹在自己的 try/catch 中记录异常。

  `checkCachedAccountResets()` was placed inside 3 silent `try/catch` blocks. Any exception (network failure or internal error) silently skipped it. Fix: moved to `finally` block with its own error-logging try/catch.

- **`isPoolArchived()` 旧周期残留阻止新归档 / Stale Cutoff Blocking New Archival**:
  旧逻辑仅检查 `_archivedAccountModelCutoffs` 中是否存在 key。上一额度周期的 cutoff entry 永久存在，导致新周期的归档被错误跳过。修复：改为扫描 `_cache` 中是否存在未归档的调用，只有所有调用都已归档才返回 `true`。

  Old logic only checked if a cutoff key existed. Stale entries from previous quota cycles permanently blocked new archival. Fix: now scans `_cache` for un-archived calls; returns `true` only when all calls are archived.

- **归档后错误计数膨胀 / Error Count Inflation After Archival**:
  `baselineForQuotaReset()` 归档调用后，`_persistedRetryErrorCodesByAccount` 仍保留旧的高值。`_buildSummary()` 的 max-wins 合并将已归档调用的错误恢复到活跃统计中。修复：归档时清空所有持久化错误基线，让后续 `_buildSummary()` 从实际剩余调用重新计算。

  `baselineForQuotaReset()` did not clear all persisted error baselines. The max-wins merge in `_buildSummary()` restored archived error counts. Fix: clear all persisted error data on archival, forcing recalculation from actual remaining calls.

- **`hasUsage` 检查缺失 / Missing hasUsage Guard**:
  `checkCachedAccountResets()` 未检查 `pool.hasUsage === false`，导致未使用的池（UI 无"已就绪"标记）也触发归档。修复：与 UI `hasAccountReadyPool()` 逻辑对齐。

  Added `hasUsage` check to prevent archiving unused pools, aligning with UI "Ready" indicator logic.

#### 新增 / Added

- **`baselineExpiredPoolsForAccount()` 账号切换归档 / Account Switch Archival**:
  新增函数，在 `handleAccountSwitchIfNeeded()` 中为切出和切入账号检查过期池并执行归档。解决切换后 `updateAccountSnapshot()` 用新 resetTime 覆盖旧过期时间导致归档窗口错过的问题。首次连接时也检查当前账号的过期池。

  New function called during account switches to baseline expired pools for both outgoing and incoming accounts, preventing missed archival windows.

#### 重构 / Refactored

- **Summary Bar 芯片化布局 / Summary Bar Chip Layout**:
  从 CSS Grid 统一面板（`grid-template-columns: auto-fill`）重构为居中 flex-wrap 芯片条（`justify-content: center`）。每个指标项从纵向堆叠改为横向 `icon + value + label` 紧凑排列。

  | 维度 | 改前 | 改后 |
  |------|------|------|
  | 布局 | CSS Grid 等宽网格 | flex-wrap 居中芯片 |
  | 单项 | 纵向 icon → value → label | 横向 icon + value + label |
  | 边框 | outline + 1px gap 分隔线 | 独立 border + border-radius |
  | SVG 图标 | 内联重复 | 提取为共享变量 |
  | 报错卡片 | 内联 IIFE 匿名函数 | 提取为 `buildErrorChip()` 复用 |

#### 移除 / Removed

- **"数据范围"折叠说明 / Data Scope Explanation**: 移除 GM Data 标签页顶部的 `gmScopeNote` details 折叠面板
- **"Step API 精度"注释 / Step API Accuracy Note**: 移除模型统计底部的 `act-dist-note` 估算步骤说明（已无估算数据源）
- **Distribution 图表 CSS / Distribution Chart CSS**: 移除 `act-dist-container`、`act-donut-chart`、`act-dist-legend`、`act-legend-item`、`act-legend-pct` 等已无引用的样式（保留 `act-legend-dot` 供 X-ray 使用）
- **冗余 Summary Bar 指标 / Redundant Summary Metrics**: 移除会话时长、消息数、模型数、步骤覆盖数（信息密度低或已在其他位置显示）
- **测试重置检测按钮 / Test Reset Detection Button**: 移除临时调试用的 `#acctTestResetBtn`（HTML、CSS、前端事件、后端消息处理、getter 导出）

#### 统计 / Stats

- **Files changed**: 5 (`src/extension.ts`, `src/gm/tracker.ts`, `src/activity-panel.ts`, `src/webview-script.ts`, `src/webview-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Root cause chain**: `checkCachedAccountResets` 从未执行（死代码 → silent catch 吞掉 → isPoolArchived 旧残留阻止）→ 移到 finally 块 + 重写 isPoolArchived + 清理错误基线

---

### Imported detail: 报错增量 + 模型报错统计 — 2026-04-22

#### 修复 / Fixed

- **报错增量 `+x` 大于总数 / Error Delta Exceeds Total**:
  `retryErrorCodesByConv`（per-conversation 错误增量）使用 `sliced`（未过滤账号和归档），而 `retryErrorCodes`（总数）使用 `accountFilteredCalls`（已过滤），导致 `+x` 可能大于总数。修复：`retryErrorCodesByConv` 改用 `accountFilteredCalls`，确保增量和总数使用相同数据源。

  `retryErrorCodesByConv` used `sliced` (no account/archive filtering) while `retryErrorCodes` used `accountFilteredCalls`, causing `+x` to exceed the total. Fix: both now use `accountFilteredCalls`.

- **额度重置后报错未清零 / Errors Not Cleared After Quota Reset**:
  `baselineForQuotaReset()` 归档调用后，`_persistedRetryErrorCodesByAccount` 和 `_persistedRecentErrorsByAccount` 仍保留旧值，max-wins 合并将已归档的错误计数恢复。修复：归档时清除目标账号的持久化错误数据。

  `baselineForQuotaReset()` did not clear persisted error data, causing max-wins merge to restore archived counts. Fix: delete target account's persisted error entries on archival.

#### 重构 / Refactored

- **待归档面板位置调整 / Pending Archive Panel Repositioned**:
  `buildPendingArchivePanel()` 从 GM Data 标签页**顶部**移至**模型统计合计行下方**，减少顶部视觉干扰，与统计数据上下文更贴合。

  Moved pending archive panel from tab top to below model stats total row.

#### 新增 / Added

- **模型卡片 per-model 报错次数 / Per-Model Error Counts in Model Cards**:
  新增 `accountErrorsByModel: Map<modelName, Map<email, errorCount>>`，遍历 `gm.conversations[].calls[]` 按模型 + 账号分桶统计每个调用的 `retryErrors.length` + 降级 `errorMessage`。每个模型卡片的账号行显示红色 `+N` 药丸标签（浅红背景 + 红色细边框），与该模型的调用次数并列显示。

  New per-model per-account error counting. Each account row in model cards shows a red `+N` pill badge alongside the call count, independently scoped to that model.

  **数据格式 / Format**: `调用次数` `+报错次数` → 例如 `15 +3`（15次调用，3次报错）

- **报错开关按钮 / Error Toggle Button**:
  「模型统计」标题行文字旁新增药丸形状的报错显隐开关（`#modelStatsErrToggle`）。

  | 维度 | 说明 |
  |------|------|
  | 默认 | 关闭（灰暗 `.is-off`），报错次数隐藏 |
  | 开启 | 红色高亮，所有模型卡片账号行显示 `+N` |
  | 条件渲染 | 仅在 `hasAnyAccountErrors = true` 时显示按钮 |
  | 持久化 | `vscode.getState().modelStatsShowErrors`，跨 poll 刷新和页面重载保持 |
  | CSS 机制 | `.act-cards-grid.model-stats-show-errors .gm-account-err { display: inline }` |
  | 增量刷新 | 双向显式恢复（on: 移除 `is-off` + 添加 `show-errors`；off: 确保 `is-off` + 移除 `show-errors`） |

#### 样式 / Styles

- **`.gm-account-err`** — 红色药丸报错标签（`display: none` 默认隐藏，浅红背景 + 红色细边框 + tabular-nums）
- **`.model-stats-err-toggle`** — 药丸开关按钮（红色激活态 / `.is-off` 灰暗态 / hover + light theme 适配）
- **`.model-stats-show-errors`** — 应用于 `.act-cards-grid` 的控制类，显示所有 `.gm-account-err` 元素

#### 统计 / Stats

- **Files changed**: 3 (`src/gm/tracker.ts`, `src/activity-panel.ts`, `src/webview-script.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Key fix**: `retryErrorCodesByConv` 和 `retryErrorCodes` 使用相同的 `accountFilteredCalls` 数据源；`baselineForQuotaReset()` 清除持久化错误数据防止 max-wins 恢复

---

### Imported detail: 账号面板全局化 — 2026-04-22

#### 重构 / Refactored

- **账号面板全局化 / Account Panel Globalization**:
  将"账号状态"面板从 GM Data 标签页内移出，迁移为全局悬浮 dropdown 面板，在所有标签页中均可访问。

  **调整概要 / Changes**:
  | 维度 | 改前 | 改后 |
  |------|------|------|
  | 位置 | GM Data 标签页内顶部 | topbar 标题栏旁的全局按钮 |
  | 交互 | 始终展开，占用标签页空间 | 点击触发，向下弹出 dropdown |
  | 刷新稳定性 | 随 tab-pane innerHTML 刷新重建 | 独立于 tab-pane，poll 刷新仅更新内容不影响开/关状态 |
  | 关闭方式 | — | 点击面板外任意区域自动关闭 |

  **触发按钮 / Trigger Button**:
  - 药丸形状，放置在 "Antigravity 监控面板" h1 标题右侧
  - 自定义 SVG 用户图标 + "账号面板" 文字
  - 额度就绪时显示红色脉冲圆点指示器（`hasAccountReadyPool()` 检测）

  **Dropdown 面板 / Dropdown Panel**:
  - 从 topbar 底部向下展开，`left/right: var(--space-3)` 水平撑满
  - 圆角卡片容器（`border-radius: 12px`），毛玻璃背景 + 阴影
  - `scaleY + translateY` 展开/收回动画，`transform-origin: top center`
  - `max-height: 70vh` 可滚动，内容自适应高度
  - 深色/浅色主题完整适配

  **增量刷新保护 / Incremental Refresh Protection**:
  - `buildTabContents()` 新增 `accountPopover`（HTML string）和 `accountPopoverHasReady`（boolean）字段
  - 客户端 `updateTabs` 消息处理中，仅更新 `acctPopoverBody.innerHTML`，不触碰 `hidden` / `is-visible` 状态
  - 红点指示器通过动态增删 DOM 元素同步，无需重建按钮

- **删除按钮内联化 / Delete Button Inline Redesign**:
  缓存账号的删除操作从独立 X 图标按钮改为名字行内的红色"移除"文字链接（`acct-delete-link`），常驻显示，更直观。活跃账号不显示删除操作，消除占位符 spacer。

#### 新增 / Added

- **`buildAccountStatusPanel()` 导出 / Exported Function**:
  原 `activity-panel.ts` 内部私有函数改为 `export`，供 `webview-panel.ts` topbar 区域和增量刷新链路复用。

- **`hasAccountReadyPool()` 红点检测 / Ready Pool Detection**:
  新增导出函数，遍历所有账号的 `resetPools`，检测是否存在已过期且有使用记录的额度池（`resetTime ≤ now && hasUsage !== false`）。用于触发按钮上的红色脉冲指示器。

#### 清理 / Cleanup

- 从 `buildGMDataTabContent()` 中移除 `buildAccountStatusPanel()` 调用和 `accountPanel` 变量
- 移除旧的 `acct-delete-btn` X 图标按钮样式（`opacity: 0` hover 渐显）和 `acct-delete-spacer` 占位符
- 卡片间距收紧：`gap: var(--space-3)` → `var(--space-2)`，`padding: var(--space-2)` → `6px`

#### 样式 / Styles

- **`.acct-popover-trigger`** — 药丸按钮（渐变背景 + hover/active 态 + is-open 态）
- **`.acct-popover-dot`** — 红色脉冲圆点（`@keyframes acctDotPulse`，减弱动画适配）
- **`.acct-popover-dropdown`** — 绝对定位 dropdown（topbar 子元素，毛玻璃 + 12px 圆角 + 阴影）
- **`.acct-popover-body .acct-card`** — flex-wrap 换行布局（身份信息 + 模型池分行展示）
- **`.acct-delete-link`** — 红色内联文字按钮（hover 下划线）
- 深色/浅色主题完整适配

#### 统计 / Stats

- **Files changed**: 4 (`src/activity-panel.ts`, `src/webview-panel.ts`, `src/webview-styles.ts`, `src/webview-script.ts`)
- **Docs updated**: 1 (`CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Key design**: dropdown 作为 `panel-topbar` 直接子元素，利用 sticky 定位的 containing block 实现相对定位；`updateTabs` 增量刷新只替换内容 HTML，不触碰浮层的开/关 DOM 状态

---

### Imported detail: 模型卡片账号分布重设计 — 2026-04-22

#### 重构 / Refactored

- **模型卡片账号分布重设计 / Model Card Account Breakdown Redesign**:
  将模型卡片 footer 中的紫色药丸气泡标签（`gm-account-tag`）重设计为 card-body 内的结构化数据行：
  - 分割线隔开统计区域和账号区域，与 GM 统计行风格统一
  - 每行使用用户 SVG 图标 + 邮箱前缀（左侧） + 紫色加粗调用次数（右侧）
  - `justify-content: space-between` 布局，与上方的调用/TTFT 等行视觉对齐

  Redesigned account breakdown from purple pill bubbles in card footer to structured data rows inside card body, with divider separator, user SVG icons, and consistent layout with other stat rows.

- **活跃账号高亮 / Active Account Highlight**:
  当前在线账号行以绿色选中态展示：2px 左竖线 + 绿色边框 + 微妙绿色背景 + 用户图标变绿 + 名字变亮白 + 数字变绿。自动置顶排序。通过 `accountSnapshots.find(s => s.isActive)` 获取当前账号并传入 `buildModelCards()`。

  Active account row highlighted with green selected state: left border + border + background + icon/text color change. Auto-sorted to top.

#### 新增 / Added

- **模型统计汇总行 / Model Stats Total Row**:
  模型卡片网格下方新增芯片条汇总行，显示跨全部账号的总调用数、模型数、输入/输出/缓存 token。数据从 `gm.conversations[].calls[]` 全量遍历计算（`allAccountTotalCalls` / `allAccountTotalIn` / `allAccountTotalOut` / `allAccountTotalCache`），不使用经 `accountFilteredCalls` 过滤的 `gm.totalCalls` 等字段。

  New summary chip-bar below model cards grid showing cross-account totals (calls, models, in/out/cache tokens), computed from raw `gm.conversations[].calls[]` to bypass account filtering.

  **视觉设计 / Visual Design**:
  - Sigma (Σ) SVG 图标 + 蓝色 "合计" 标签 + 独立芯片卡片（边框 + 背景 + 圆角 + hover 效果）
  - 浅色/深色主题完整适配
  - 各统计项内数值加粗、标签暗色，层次清晰

#### 移除 / Removed

- **卡片头部调用徽章 / Card Header Call Badge**:
  移除模型卡片头部的 `<span class="act-badge act-badge-total">xx 调用</span>` 和 GM-only 卡片的 `<span class="act-badge">xx calls</span>`。调用次数现在仅在卡片内统计行和账号分布区展示，消除冗余。

  Removed redundant call count badges from model card headers. Call counts are now shown only in the card body stats row and account breakdown section.

#### 清理 / Cleanup

- **死代码清理**: 移除 `totalLabel` 删除后遗留的 `gmStatsForLabel` 变量和从未使用的 `avgThink` 变量

#### 增强 / Enhanced

- **错误追踪分账号隔离 / Per-Account Error Isolation**:
  错误码持久化从全局单桶（`_persistedRetryErrorCodes`）重构为分账号独立存储（`_persistedRetryErrorCodesByAccount`: email → { code → count }）。切换账号时各账号的错误数据独立保存不丢失，切回时恢复。

  Error persistence refactored from global single-bucket to per-account isolated storage. Each account retains its own error history across account switches.

  **迁移逻辑**: `restore()` 检测旧版全局字段，自动归入当前账号桶。迁移完成后清空旧字段。
  Migration: `restore()` detects legacy global fields and attributes them to the current account.

- **错误增量显示 / Error Delta Display (+x)**:
  参照工具调用排行的 `+x` 增量模式，新增分对话错误统计：

  | 位置 | 显示 | 示例 |
  |------|------|------|
  | Summary Bar 报错卡片 | 红色 `+x` | `11 +6` |
  | Summary Bar tooltip | 每个错误码带 `(+x)` | `429 ×8 (+6), 500 ×2` |
  | 错误详情标题 | 红色 `+x 本对话` | `错误详情 探针 +6 本对话` |
  | 错误码标签 | 每个标签内红色 `+x` | `429 ×8 +6` |

  **数据源**: `GMSummary.retryErrorCodesByConv`（cascadeId → { errorCode → count }），使用 `accountFilteredCalls` 数据源（v1.17.4 修正，与总数一致）。仅在 ≥2 个对话有错误时显示增量。

  Mirrors the tool call ranking `+x` pattern for error tracking. Shows per-conversation error contribution in red across Summary Bar, tooltips, and Error Details section.

#### 统计 / Stats

- **Files changed**: 3 (`src/gm/types.ts`, `src/gm/tracker.ts`, `src/activity-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Key design**: 基础数字 = 当前账号所有对话总和（`retryErrorCodes` from `accountFilteredCalls`）；红色 `+x` = 当前对话贡献（`retryErrorCodesByConv[cascadeId]` from `sliced`）

---

### Imported detail: 错误报告现代化 — 2026-04-22

#### 修复 / Fixed

- **重试计数虚报 / Retry Count False Positive**:
  `parser.ts` 中 `cm.retries` 是 GM payload 的"总尝试次数"（成功一次 = `1`），不是"失败重试次数"。旧逻辑直接 `parseInt0(cm.retries)` 导致每个调用都有 `retries=1`，全部被计为重试。例如 43 次正常调用会显示为「43 重试」。
  `cm.retries` in the GM payload means "total attempts" (1 = first-try success), not "failed retry count". The old parser used this value directly, causing every call to have `retries=1`.

  **修复**: 改为只计算 `retryInfos[]` 中有 `error` 字段的条目数（与 `gm-live-watcher.ts` 诊断脚本逻辑一致）。当 `retryInfos` 不可用但 `cm.retries > 1` 时，使用 `cm.retries - 1` 作为降级值。
  Fix: Only count `retryInfos` entries with actual error messages as retries. Fallback: `cm.retries - 1` when no retryInfos available.

#### 重构 / Refactored

- **错误报告现代化 / Error Reporting Modernization**:
  重试中心化的诊断报告全面替换为错误码感知系统：

  **数据层**:
  - `GMSummary` 新增 `retryErrorCodes: Record<string, number>` 和 `recentErrors: string[]`
  - 新增 `parseErrorCode()` 从错误消息解析 HTTP 状态码或类别（`429`/`503`/`400`/`stream_error`/`timeout`/`unknown`）
  - `_buildSummary()`、`filterGMSummaryByModels()`、`buildSummaryFromConversations()` 三条汇总路径均聚合错误码
  - `getDetailedSummary()`/`getFullSummary()` 透传新字段

  **UI 改动**:
  | 区域 | 改前 | 改后 |
  |------|------|------|
  | Summary Bar | "N GM 重试" | "N 报错"（仅真实错误计数），tooltip 展示错误码分布 |
  | Timeline | `retry(1)⚠429` | `error(N)` |
  | Turn header | `retry(N)⚠429` | `error(N)` |
  | GM Data 面板 | 「重试开销」4 格卡片 (`buildRetryOverhead`) | 「错误详情」区块 (`buildErrorDetailsSection`)：错误码分类标签 + 开销统计 + 最近报错消息 |

#### 移除 / Removed

- **`buildRetryOverhead()` 函数**: 整个"重试开销"卡片（4 格 grid: token 浪费 / credits 损耗 / 重试次数 / 开销率 + stopReason 分布标签）移除，功能分散至 Summary Bar tooltip 和 `buildErrorDetailsSection()`
- **`retry429` 死 CSS**: 移除 `.act-tl-gm-retry429`、`.seg-chip-retry429` 及对应暗色主题覆盖
- **`has429` turn 变量**: `buildTimeline()` 中 turn header 不再单独追踪 429 状态
- **`StepEvent.gmRetryHas429`**: 标记为 `@deprecated`（保留以兼容序列化）

#### 统计 / Stats

- **Files changed**: 5 (`src/gm/parser.ts`, `src/gm/types.ts`, `src/gm/summary.ts`, `src/gm/tracker.ts`, `src/activity-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Key fix insight**: `retryInfos` 始终包含成功调用作为末尾 entry（无 error 字段），只有有 error 的 entry 才是真正的失败重试

#### 增强 / Enhanced

- **错误详情持久化与 UI 交互 / Error Details Persistence & UI**:

  **持久化**:
  - `GMTrackerState` 新增 `persistedRecentErrors` + `persistedRetryErrorCodes` 字段
  - 存入 `state-v1.json`（文件级），卸载重装后保留，午夜 `reset()` 清空
  - 合并策略：errorCodes 使用 max-wins，recentErrors 在新鲜数据为空时用持久化兜底

  **数据修复**:
  - 移除错误消息 `substring(0, 120)` 截断，完整捕获原文
  - API 返回的错误消息内部重复清洗（`"msg.: msg."` → `"msg."`）
  - `errorMessage` 与 `retryErrors` 双重计数修复：`errorMessage` 仅在 `retryErrors` 为空时降级收集
  - 推算步骤(estimated)排除 error 标签和 turn header 统计（防与 gm_virtual 双重计数）

  **UI 交互**:
  - 所有错误消息使用 `<details>` 可展开/收缩，CSS `text-overflow: ellipsis` 自动适配容器宽度
  - 展开状态通过 `id="d-err-N"` + `restoreDetailsState()` 在 poll 刷新后保持
  - 倒序排列（最新在顶部），序号 `#N` 按时间顺序编号（最大数字 = 最新）
  - 展示上限 10 条，内部缓存上限 30 条

---

### Imported detail: 工具调用排行数据源重构 — 2026-04-22

#### 🏗 Refactored / 重构

- **工具调用排行数据源重构 / Tool Call Ranking Data Source Overhaul**:
  `toolCallCounts` 统计从 `accountFilteredCalls`（受账号过滤 + 额度归档过滤）迁移至 `sliced`（仅排除 baseline 之前的旧周期数据）。
  Tool call counting migrated from `accountFilteredCalls` (account-filtered + archival-filtered) to `sliced` (post-baseline only).

  **变更前 / Before**: 工具统计在 `accountFilteredCalls` 循环内计算 → 白天额度重置后归档的调用会从统计中消失，且只统计当前账号的调用。
  **变更后 / After**: 工具统计使用独立的 `sliced` 循环 → 不受额度重置归档影响，统计范围为全账号。仅午夜 `reset()` 推进 baseline 时清零。

- **`+x` 增量改用 `cascadeId` 精确匹配 / Delta Uses Stable CascadeId**:
  `buildToolCallRanking()` 的"当前对话"识别从"遍历所有 `calls[].createdAt` 找最大时间"改为使用 `currentUsage.cascadeId` 精确匹配。`cascadeId` 是对话的唯一稳定标识，不受压缩/重命名/checkpoint 影响。
  Current conversation identification changed from "latest createdAt timestamp scan" to exact `currentUsage.cascadeId` match — stable across compressions, renames, and checkpoints.

- **`+x` 数据源预计算化 / Pre-Computed Delta Data**:
  `+x` 增量不再从 `gm.conversations[].calls` 现场遍历 `toolCallsByStep` 计算，改为直接读取 `GMSummary.toolCallCountsByConv[cascadeId]`（在 `_buildSummary()` 中与总数同步预计算）。消除了增量和总数使用不同数据源导致的不一致风险。
  Delta no longer computed live from `conversations[].calls`; reads pre-computed `toolCallCountsByConv` (same `sliced` source as totals).

#### ✨ Added / 新增

- **`GMSummary.toolCallCountsByConv`**:
  新增 `Record<cascadeId, Record<toolName, count>>` 可选字段，存储每个对话的工具调用分布。与 `toolCallCounts` 使用相同的 `sliced` 数据源，不受额度归档影响。UI 直接读取此字段渲染 `+x` 增量，无需现场计算。
  New optional field storing per-conversation tool call breakdown, immune to quota-reset archival.

- **`_persistedToolCounts` / `_persistedToolCountsByConv` 跨重启持久化**:
  新增两个持久化字段，通过 `serialize()`/`restore()` 跨扩展重启保留。`_buildSummary()` 中使用 **max-wins** 策略合并持久化基线与新计算值（取较大者），确保重启后即使 API 尚未返回完整数据也不丢失统计。午夜 `reset()` 和 `fullReset()` 清空。
  New persisted fields surviving restarts via serialize/restore. `_buildSummary()` merges with max-wins strategy.

- **`GMTrackerState.persistedToolCallCounts` / `persistedToolCallCountsByConv`**:
  序列化状态新增两个可选字段（v1.17.0），旧版本 state 无此字段时自动跳过（向后兼容）。
  Two new optional fields in serialized state (backward compatible).

#### 🏗 Improved / 改进

- **模型卡片 GM 数据过滤 / Model Card GM-Only Filter**:
  `buildModelCards()` 现在过滤掉没有 GM 精确数据（`callCount > 0`）的模型，不再显示 Step API 遗留的 "共 XX 步" 降级标签。
  Model cards now filter to GM-data-only entries, removing legacy "XX steps" fallback labels.

#### 📊 Stats / 统计

- **Files changed**: 3 (`src/gm/tracker.ts`, `src/gm/types.ts`, `src/activity-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Key design**: `sliced`（post-baseline, pre-archival）作为工具统计唯一数据源；max-wins 合并保障跨重启数据完整；`cascadeId` 替代 `createdAt` 时间戳作为对话标识

---

### Imported detail: 工具调用排行榜 — 2026-04-21

#### ✨ Added / 新增

- **工具调用排行榜 / Tool Call Ranking**:
  在 GM Data 面板新增工具调用频率排行榜（`buildToolCallRanking()`），直接从 GM `messagePrompts` SYSTEM 消息的 `toolCalls[]` 字段提取 AI 实际发起的工具调用名称和次数，按 stepIdx 全局去重后聚合。
  New tool call ranking section in the GM Data tab, extracting AI-invoked tool names from `messagePrompts` SYSTEM entries' `toolCalls[]` field, deduplicated by stepIdx.

  **数据管线 / Data Pipeline**:
  ```
  messagePrompts → SYSTEM messages with { stepIdx, toolCalls[{ functionName }] }
    → extractToolCallsByStep() → Record<stepIdx, toolName[]>
    → maybeEnrichCallsFromTrajectory() broadcasts to all calls
    → _buildSummary() aggregates → GMSummary.toolCallCounts
    → buildToolCallRanking() renders bar chart
  ```

  **特性 / Features**:
  - 水平条形图，6 色循环（蓝、绿、黄、红、青、紫），nth-child 自动轮替
  - 跨对话累加：当前计费周期内所有对话的工具调用合并统计
  - 绿色 `+x` 增量标注：当存在多对话数据时，最新活跃对话的贡献量以绿色增量显示
  - 当天持久化：`toolCallCounts` 通过 `GMSummary` 在 `serialize()/restore()` 中跨重启保留
  - 每日自动清零：daily archival `reset()` 清空 `_lastSummary`，工具统计从零重算
  - 最多显示 15 个工具，超出部分以 `+N 个更多` 提示
  - 底部汇总行显示工具种类数、总调用次数、参与对话数

- **`extractToolCallsByStep()` 解析函数 / Parser Function**:
  新增 `parser.ts` 中的工具调用提取函数，从 `messagePrompts` SYSTEM 消息中按 `stepIdx` 提取 `toolCalls[].functionName`，生成 `Record<number, string[]>` 映射。集成至 `extractPromptData()` 和 `parseGMEntry()` 输出，并在 `maybeEnrichCallsFromTrajectory()` 中广播至同对话所有调用。
  New parser function that extracts tool call names from SYSTEM messages by stepIdx. Integrated into the extraction pipeline and broadcast via trajectory enrichment.

#### 🏗 Improved / 改进

- **`GMCallEntry.toolCallsByStep`**:
  新增 `Record<number, string[]>` 字段存储每个 step 的 AI 工具调用列表。`slimCallForPersistence()` 中清空为 `{}`（运行时从 API 回填），不增加持久化文件体积。
  New field storing per-step tool call names. Cleared in `slimCallForPersistence()` to keep state file lean; repopulated from API on restart.

- **`GMSummary.toolCallCounts`**:
  新增 `Record<string, number>` 字段存储聚合的工具频率统计。`filterGMSummaryByModels()`、`normalizeGMSummary()`、`buildSummaryFromConversations()` 全部透传。
  New field for aggregated tool frequency counts, propagated through all summary functions.

#### 📊 Stats / 统计

- **Files changed**: 5 (`src/gm/types.ts`, `src/gm/parser.ts`, `src/gm/tracker.ts`, `src/gm/summary.ts`, `src/activity-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Key design**: 工具统计不持久化原始数据（`toolCallsByStep`），仅持久化聚合结果（`toolCallCounts`），重启后从 API 回填原始数据重新计算

---

### Imported detail: 待归档区持久化 + 跨池归档修复 — 2026-04-21

#### 修复 / Fixed

- **待归档区持久化 / PendingArchive Persistence**:
  `_pendingArchives` 之前是纯内存数据，插件重启即丢失。现在通过 `serialize()`/`restore()` 持久化至 `state-v1.json`（文件级存储，独立于插件安装目录），跨重启和重装保留。仅在午夜 `reset()` 时清空。
  `_pendingArchives` was pure in-memory data, lost on restart. Now persisted via `serialize()`/`restore()` to `state-v1.json` (file-level, independent of extension install dir). Only cleared on midnight `reset()`.

- **归档数量不准确 / Inaccurate Archive Count**:
  `baselineForQuotaReset()` 仅遍历 `_cache` 中已加载的 calls，导致部分对话调用被遗漏（实测 20 vs 126）。修复：优先从 `_lastSummary`（已聚合完整视图）统计准确数据；新增 `_archivedAccountModelCutoffs`（`email|model` → ISO 时间戳），以当前时间为截断点，确保即使 `_cache` 不完整，后续 `_buildSummary()` 也能正确过滤已归档调用。
  `baselineForQuotaReset()` only iterated loaded calls in `_cache`, missing conversations not yet re-fetched (observed 20 vs 126). Fix: prioritize `_lastSummary` for accurate stats; new `_archivedAccountModelCutoffs` (`email|model` → ISO timestamp) with cutoff at `now` ensures future `_buildSummary()` filters correctly even with incomplete cache.

- **跨池误归档 / Cross-Pool Over-Archival**:
  `baselineForQuotaReset()` 归档了账号下**所有**模型的调用，而非仅限已重置的额度池。例如 Claude+GPT 池重置时，Gemini Pro 和 Flash 池的调用也被一起归档。修复：新增 `poolModelFilter` 参数，通过 `normalizeModelDisplayName` 匹配，只归档池内模型。两个调用点——`onQuotaReset`（传 `modelIds`）和 `checkCachedAccountResets`（传 `pool.modelLabels`）——均已更新。
  `baselineForQuotaReset()` archived ALL models for an account instead of only the reset pool's models. Fix: new `poolModelFilter` parameter with `normalizeModelDisplayName` matching. Both callsites — `onQuotaReset` (passes `modelIds`) and `checkCachedAccountResets` (passes `pool.modelLabels`) — updated.

#### 改进 / Improved

- **缓存账号预快照 / Cached Account Pre-Baseline Snapshot**:
  缓存账号额度重置路径 (`checkCachedAccountResets`) 之前直接 baseline 不做 DailyStore 预快照，导致数据在午夜 `reset()` 时可能丢失。现在与在线账号行为一致：先 `preBaselineSummary → DailyStore`（append），再 `baselineForQuotaReset`。
  Cached account quota reset path now snapshots data to DailyStore before baselining (same as active account), preventing data loss at midnight `reset()`.

#### 重构 / Refactored

- **`PendingArchiveEntry` 类型迁移**:
  从 `gm/tracker.ts` 移至 `gm/types.ts`，消除 barrel 循环依赖风险。`gm/index.ts` 和 `gm-tracker.ts` 导出链已更新。
  `PendingArchiveEntry` moved from `gm/tracker.ts` to `gm/types.ts` to avoid circular dependency. Export chain updated.

#### 统计 / Stats

- **Files changed**: 4 (`src/gm/types.ts`, `src/gm/tracker.ts`, `src/gm/index.ts`, `src/extension.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors

---

### Imported detail: Step API 数据清除 — 2026-04-21

#### 🗑 Removed / 移除

- **Step API 不可信数据全面清除 / Step API Unreliable Data Purge**:
  从 Activity 面板和日历面板中彻底移除所有基于 Step API 的不精确统计数据。Step API 的步骤详情受 ~500 步窗口限制，长对话中早期数据会丢失，导致工具排行和模型分布等统计不准确。
  Removed all Step API-based imprecise statistics from both the Activity panel and Calendar panel. Step API step details are limited to a ~500-step window, causing data loss in long conversations.

  **Activity 面板移除项 / Activity Panel**:
  - `buildToolRanking()` — 基于 `globalToolStats` 的工具排行榜（函数 + 10 色 CSS 全删）
  - `buildDistribution()` — 基于 `modelStats` 的模型分布甜甜圈图（函数 + SVG 全删）
  - Summary Bar：推理、工具、错误、检查点、推算 共 5 个卡片
  - 模型卡片：推理回复、工具、检查点、错误、推算步数、平均思考、总推理耗时、总工具耗时 共 8 行
  - 模型卡片 footer：`toolBreakdown` 工具标签

  **日历面板移除项 / Calendar Panel (`webview-calendar-tab.ts`)**:
  - 日详情：推理、工具、错误 → 改为 GM 调用（置顶）
  - 概览 Grid：推理、工具 → 改为 GM 调用
  - 周期卡片：推理、工具、错误 → 改为 GM 调用
  - 周期模型明细：`buildPerModelRows()` 调用（只保留 GM 明细）
  - 日详情模型汇总：`mergedModelHtml`（只保留 GM 汇总）

#### ✨ Added / 新增

- **GM 重试统计 / GM Retry Stats**:
  Summary Bar 新增红色重试卡片，显示 `gm.totalRetryCount`（GM 徽章），tooltip 内联浪费 token 数（`gm.totalRetryTokens`）。合并了原来分开的卡片，减少布局溢出。
  New red retry stat card showing `gm.totalRetryCount` with GM badge. Tooltip includes wasted token count.

#### 🎨 Styles / 样式

- **Dashboard Grid 布局 / Dashboard Grid Layout**:
  Summary Bar 从 `flex-wrap` 松散卡片升级为 CSS Grid (`auto-fill, minmax(85px, 1fr)`) 统一面板：1px 间隙网格分隔线，`outline` 实现圆角容器（避免 `overflow: hidden` 裁剪 tooltip），hover 时背景柔和高亮。
  Summary Bar upgraded from loose flex-wrap cards to CSS Grid unified panel with 1px gap grid lines and outline-based rounded corners.

- **Tooltip 边缘适配 / Tooltip Edge Anchoring**:
  方向改为向下弹出避免顶部裁剪；支持换行 (`max-width: 220px`)；`:first-child` 靠左、`:last-child` 靠右，防止溢出 webview 边界。

- **模型卡片头部 / Model Card Headers**:
  步骤统计从 Step API `actualSteps+estSteps` 改为 GM `callCount`，GM 不可用时降级。

#### 📊 Stats / 统计

- **Files changed**: 3 (`src/activity-panel.ts`, `src/webview-calendar-tab.ts`, `docs/project_structure.md`)
- **Net change**: +57, −194 (net −137)
- **TypeScript compile**: Zero errors
- **Key decision**: 所有面向用户的统计数据完全源自 GM 精确数据，Step API 仅用于时间线事件降级补充

---

### Imported detail: QuotaTracker 使用检测重构 — 2026-04-21

#### 🏗 Refactored / 重构

- **QuotaTracker 使用检测策略重构 / Usage Detection Overhaul**:
  移除旧的 instant detect（基于 `knownWindowMs` 推算已消耗时间）和 observation window（10 分钟 resetTime 稳定性检测）两种猜测策略，均在 `remainingFraction` 20% 量化下不可靠且会产生幽灵 session。改为 GMTracker 辅助检测：调用方通过新增 `usedModelIds` 参数传入当前周期内有实际 LLM 调用的模型 ID 集合，frac=1.0 时若确认有调用则立即进入追踪。同时移除废弃常量 `ELAPSED_THRESHOLD_MS` 和 `OBSERVATION_WINDOW_MS`。
  Removed unreliable instant detect (elapsed time inference from `knownWindowMs`) and observation window (10-min resetTime stability check) strategies — both produced ghost sessions under 20% quantization. Replaced with GMTracker-assisted detection via new `usedModelIds` parameter. Removed unused `ELAPSED_THRESHOLD_MS` and `OBSERVATION_WINDOW_MS` constants.

- **QuotaTracker 按账号隔离 / Per-Account State Isolation**:
  `modelStates` key 从 `modelId` 变更为 `email:modelId`，切换账号后各账号的追踪状态完全独立——旧账号状态冻结在 Map 中不被覆盖，切回时恢复追踪。旧格式（无 `:` 前缀）的 key 保留在 Map 中，逐步自然淘汰。
  `modelStates` key changed from `modelId` to `email:modelId`. Each account's tracking state is fully independent — switching accounts freezes the old state in the map without overwriting, resuming when switching back.

- **公共 `buildUsedModelIds()` / Shared Helper**:
  从 `updateAccountSnapshot()` 中提取重复的 GMTracker 调用记录过滤逻辑为独立公共函数。按 `accountEmail` 过滤、使用语言无关的 `model` (model ID) 匹配，被 account snapshot 和 QuotaTracker 共同使用。
  Extracted duplicated GMTracker call filtering logic into a shared function, used by both account snapshot `hasUsage` detection and QuotaTracker early tracking entry.

#### ✨ Added / 新增

- **QuotaSession 账号归属 / Session Account Attribution**:
  `QuotaSession` 新增 `accountEmail?: string` 字段，每个追踪 session 记录所属账号。

- **追踪卡片账号标识 / Tracking Card Account Badge**:
  额度追踪标签页（`webview-history-tab.ts`）和监控标签页（`webview-monitor-tab.ts`）的 session 卡片均新增蓝色账号 badge，带用户 SVG 图标，显示邮箱前缀（如 `moonwolf200202`），一眼区分不同账号的追踪数据。
  Both the Quota Tracking tab and Monitor tab session cards now show a blue account badge with user SVG icon displaying the email prefix.

#### ✨ Improved / 改进

- **追踪描述文案更新 / Tracking Description Update**:
  活跃追踪区域的描述从"100% 模型回退到 resetTime 漂移观测（约 10 分钟）"更新为"100% 模型在 GMTracker 确认实际调用后开始追踪"，反映新的检测策略。

#### 📊 Stats / 统计

- **Files changed**: 4 (`src/extension.ts`, `src/quota-tracker.ts`, `src/webview-history-tab.ts`, `src/webview-monitor-tab.ts`)
- **Docs updated**: 1 (`docs/project_structure.md`)
- **TypeScript compile**: Zero errors
- **Key architectural decision**: GMTracker call records as the definitive usage signal at frac=1.0, replacing unreliable time-based heuristics

---

### Imported detail: 额度周期基线化 — 2026-04-21

#### ✨ Added / 新增

- **额度周期基线化 / Quota-Cycle Baselining**:
  新增 `baselineForQuotaReset(targetEmail?)` 方法，按账号标记当前额度周期的 GM 调用为已归档（`_archivedCallIds` + `_archivedModelCutoffs`），同时累加统计生成 `PendingArchiveEntry`，包含调用数、token、credits 和 per-model 分布。`getPendingArchives()` 暴露待归档列表供 UI 渲染。
  New `baselineForQuotaReset(targetEmail?)` marks current cycle's GM calls as archived by account, generating `PendingArchiveEntry` with per-model stats. `getPendingArchives()` exposes the pending list for UI rendering.

- **待归档面板 / Pending Archive Panel**:
  在 GM Data 标签页账号面板下方新增黄色主题待归档区域。显示已基线化周期的调用数、输入/输出 token、credits 和 per-model 芯片分布。仅在额度重置触发基线化后可见，为用户提供"数据已保存、等待午夜归档"的可视化确认。
  New amber-themed pending archive panel below the account status cards. Shows baselined cycle stats with per-model chip breakdown. Only visible after a quota reset triggers baselining.

- **缓存账号删除 / Cached Account Removal**:
  缓存（非在线）账号卡片右侧新增删除按钮（X），支持一键移除不再需要的历史账号快照。在线账号卡片使用等宽占位符保持视觉对齐。
  Cached account cards now have a delete button (X) on the right side. Active account cards use invisible spacers for alignment.

- **额度池未使用检测 / Idle Pool Detection**:
  `updateAccountSnapshot()` 新增 `hasUsage` 字段检测池内模型是否消耗了额度（`remainingFraction < 1.0`）。未消耗的池在账号卡片中以灰色半透明「未使用」标签显示，代替虚假的倒计时。
  `updateAccountSnapshot()` now tracks `hasUsage` per pool. Unused pools display a dimmed "Idle" label instead of a misleading countdown.

- **按账号过滤 GM 统计 / Per-Account GM Filtering**:
  `_buildSummary()` 新增 `accountFilteredCalls` 过滤，确保 `totalCalls` / `modelBreakdown` / `totalCredits` 等全局统计只计当前在线账号的调用。`conversations[]` 数组保留所有账号的调用，支持跨账号分布标签渲染。
  `_buildSummary()` now filters calls by `_currentAccountEmail` for global stats while keeping `conversations[]` unfiltered for cross-account breakdown tags.

#### 🏗 Improved / 改进

- **额度重置自动预快照 / Automatic Pre-Reset Snapshot**:
  在线账号额度重置时，`onQuotaReset` 回调先将当前 GM+Activity 数据以 `append` 模式写入 DailyStore，再执行基线化。确保旧额度周期的数据不会因清零而从日历中丢失。
  Active account quota resets now snapshot current data to DailyStore (append mode) before baselining, preventing data loss across quota cycles.

- **缓存账号额度过期自动基线化 / Cached Account Auto-Baselining**:
  `checkCachedAccountResets()` 在检测到缓存账号额度过期时，自动调用 `baselineForQuotaReset(email)` 标记该账号的调用为已归档，确保用户切回时不会看到旧周期的重复数据。
  Cached account quota expiry now automatically baselines that account's calls, preventing duplicate counts when switching back.

- **DailyStore 追加模式 / DailyStore Append Mode**:
  `addDailySnapshot()` 新增 `append` 参数。`append=true` 追加周期而非替换当天记录，支持同一天内多个额度重置产生的多个数据周期。`performDailyArchival` 也改为 append 模式，不覆盖白天额度重置写入的预快照。
  `addDailySnapshot()` now supports `append` mode. Both quota-reset pre-snapshots and midnight archival use append, preserving multiple cycles per day.

- **存储清理 / Storage Cleanup**:
  `_callAccountMap`（调用→账号映射）现随午夜 `reset()` 一同清空，防止从 3 月以来的历史映射无限增长导致状态文件膨胀。
  `_callAccountMap` is now cleared on `reset()`, preventing unbounded growth from historical call-to-account mappings.

#### 📊 Stats / 统计

- **Files changed**: 9 (`src/gm/tracker.ts`, `src/gm/index.ts`, `src/gm-tracker.ts`, `src/extension.ts`, `src/daily-store.ts`, `src/daily-archival.ts`, `src/activity-panel.ts`, `src/webview-panel.ts`, `src/webview-script.ts`)
- **Net change**: +398 lines, −18 lines
- **TypeScript compile**: Zero errors

---

### Imported detail: 跨账号配额隔离 — 2026-04-20

#### ✨ Added / 新增

- **跨账号配额隔离 / Cross-Account Quota Isolation**:
  完整实现多账号 GM 调用归属追踪与隔离。每个 LLM 调用通过 `_callAccountMap`（`cascadeId:index → email` 持久映射）永久记录其归属账号，跨 re-fetch 和 VS Code 重启稳定保留。
  Full multi-account GM call attribution and isolation. Each LLM call is permanently mapped to its originating account via `_callAccountMap` (`cascadeId:index → email`), surviving re-fetches and VS Code restarts.

- **账号切换防护 / Account Switch Guard**:
  `handleAccountSwitchIfNeeded()` 在三个 `fetchFullUserStatus` 入口点（初始发现、定期轮询、LS PID 重校验）检测账号切换，立即重置 `quotaTracker` 追踪状态防止旧 `resetTime` 触发误归档。
  `handleAccountSwitchIfNeeded()` detects account switches at all three `fetchFullUserStatus` entry points, immediately reseting `quotaTracker` to prevent stale `resetTime` from triggering false archival.

- **零用量归档卫兵 / Zero-Usage Archive Guard**:
  `onQuotaReset` 回调在归档前验证当前账号 GM 调用数 + Activity 步数均为零时跳过，防止切换账号时产生空归档。
  `onQuotaReset` verifies current account's GM calls + activity steps are both zero before archiving, preventing empty archives on account switches.

- **日历账号标记 / Calendar Account Tags**:
  `DailyCycleEntry` 新增 `accountEmail` 字段，`addCycle()` 从 `extension.ts` 接收当前账号参数。日历周期卡片标题尾部显示紫色 `.cal-account-tag` 账号标签，支持亮色/暗色主题。
  `DailyCycleEntry` now includes `accountEmail`. Calendar cycle cards show purple account tags at the end of the header line.

- **模型卡片账号分布 / Model Card Account Breakdown**:
  模型统计卡片 footer 区域垂直排列紫色药丸标签，按 `accountEmail` 分组显示各账号的调用次数，完整展示邮箱前缀。
  Model stat card footers show vertical purple pill tags grouped by account email with full prefix display.

#### 🗑 Removed / 移除

- **冗余模型标签 / Redundant Model Tags**:
  移除模型卡片中的「精确调用」「仅别名」行和 footer 区域的「别名 N」「ANTHROPIC VERTEX」等 API provider 标签，减少视觉噪音。
  Removed "Exact Calls", "Alias Only" rows and API provider / alias count tags from model card footers.

#### 🔧 Fixed / 修复

- **模拟额度重置缺少账号标记 / Dev Simulate Reset Missing Account Tag**:
  `devSimulateReset` 命令调用 `dailyStore.addCycle()` 时未传入 `currentAccountEmail`，导致日历归档缺少账号标记。
  Fixed `devSimulateReset` not passing `currentAccountEmail` to `dailyStore.addCycle()`.

---

### Imported detail: 每日归档架构重构 — 2026-04-20

#### 🏗 Refactored / 重构

- **每日归档架构重构 / Daily Archival Architecture**:
  将归档触发机制从复杂的「池级额度重置回调」彻底切换为简洁的「基于日期的每日归档」。系统不再依赖 `onQuotaReset` 回调进行分池归档，改为在每次轮询中检测本地日期变化，日期滚动时自动归档前一天的所有数据并全局重置 Tracker。
  Replaced the complex per-pool quota-reset callback archival with a streamlined daily date-based archival. The system no longer depends on `onQuotaReset` for per-pool archiving; instead, it detects local date changes on each poll and automatically archives the previous day's data with a global tracker reset.

  **架构变更 / Architecture changes**:

  | 组件 / Component | 变更 / Change |
  |---|---|
  | `daily-archival.ts` | **新增** — 可测试纯函数模块，所有依赖通过 `DailyArchivalContext` 注入，时间通过 `now` 参数可控 |
  | `extension.ts` | `performDailyArchival()` 改为委托调用；`onQuotaReset` 瘦身为仅日志记录 |
  | `daily-store.ts` | 新增 `addDailySnapshot()` 每日单快照接口；移除 `importArchives()` 和 `backfilled` 标志 |
  | `activity/tracker.ts` | `archiveAndReset()` 删除池级过滤分支（-145 行），仅保留全局重置 |
  | `gm/tracker.ts` | `reset()` 删除 per-pool 分支（-26 行），仅保留全局重置 |
  | `gm/summary.ts` | `filterGMSummaryByModels()` 移除 `accountEmail` 参数 |

  **归档触发规则 / Trigger rules**:
  - 首次运行：记录当前日期，不归档
  - 同日重复调用：无操作
  - 日期滚动（如 23:59→00:00）：归档昨日数据，重置 Tracker
  - Force 模式：跳过日期检查（dev 模拟按钮用）
  - 无数据日：跳过 DailyStore 写入，仍更新日期

#### ✨ Improved / 改进

- **日历 UI 简化 / Calendar UI Simplification**:
  移除多 cycle 折叠逻辑（`<details>` + 独立周期卡片），每天只显示一个聚合快照视图。高亮条件从 `cycleCount > 2` 改为 `totalCost > 0.5`。
  Removed multi-cycle collapsible details; each day now shows a single aggregated snapshot. High-activity highlight changed from cycle count to cost threshold.

- **Settings 文案更新 / Settings Copy Update**:
  「模拟额度重置」→「模拟每日归档」；「额度重置次数」→「归档天数」；所有描述文案同步更新。
  "Simulate Quota Reset" → "Simulate Daily Archival"; "Quota Resets" → "Archival Days"; all description copy updated.

- **存储诊断修正 / Storage Diagnostics Fix**:
  `quotaResetCount` 数据源从 `lastArchives.length` 修正为 `lastDailyStore.totalDays`。
  Fixed `quotaResetCount` data source from archive count to daily store day count.

#### 🗑 Removed / 移除

- **池级归档逻辑 / Per-Pool Archival Logic**:
  移除 `ActivityTracker.getCurrentStepCountForModels()`、`archiveAndReset()` 的 modelIds 参数、`GMTracker.reset()` 的 modelIds 参数、`filterGMSummaryByModels()` 的 accountEmail 参数。
  Removed pool-scoped archival methods and parameters that are no longer needed.

- **旧版 barrel export**:
  从 `activity/index.ts` 和 `activity-tracker.ts` 移除不再使用的 `sameTriggeredByScope` 导出。
  Removed unused `sameTriggeredByScope` export from barrel files.

- **`daily-archival-refactor-plan.md`**: 计划文档已完成，删除。

#### 🧪 Tests / 测试

- **`daily-archival.test.ts`**: 新增 13 个测试用例覆盖 `toLocalDateKey`（日期格式化、跨年、零填充）和 `performDailyArchival`（首次运行、同日、日期滚动、无数据、多日间隔、force、连续天数、23:59→00:00 午夜边界、无 DailyStore 容错）。
  13 new test cases covering date formatting, rollover detection, midnight boundary, force mode, and error resilience.

- **`daily-store.test.ts`**: 重写为 `addDailySnapshot` 测试（5 用例：写入与替换、无 GM、旧版 addCycle 兼容、序列化往返、clear）。
  Rewritten with 5 test cases for `addDailySnapshot`.

- **`activity-tracker.test.ts`**: 更新 `archiveAndReset()` 调用，移除不再需要的 modelIds 参数。

#### 📊 Stats / 统计

- **Files changed**: 11 (`src/daily-archival.ts` [new], `src/extension.ts`, `src/daily-store.ts`, `src/activity/tracker.ts`, `src/gm/tracker.ts`, `src/gm/summary.ts`, `src/webview-calendar-tab.ts`, `src/webview-settings-tab.ts`, `src/webview-panel.ts`, `src/activity/index.ts`, `src/activity-tracker.ts`)
- **TypeScript compile**: Zero errors
- **Key architectural decision**: Daily time-based archival replaces event-driven per-pool archival; testability achieved through dependency injection and injectable time

---

### Imported detail: 多账号状态面板 — 2026-04-20

#### ✨ Added / 新增

- **Multi-Account Status Panel / 多账号状态面板**:
  在 GM Data 标签页顶部新增多账号状态面板。每次 `fetchFullUserStatus` 成功后，自动从 `email` + `ModelConfig.quotaInfo.resetTime` 提取账号快照，按 email 存入 `Map<email, AccountSnapshot>` 并持久化至 `state-v1.json`。切换账号时，旧账号快照保留为「已缓存」状态，新账号标记为「在线」。
  New multi-account status panel at the top of the GM Data tab. On each successful `fetchFullUserStatus`, the current account's snapshot is upserted into a `Map<email, AccountSnapshot>` and persisted to `state-v1.json`. When switching accounts, the previous account remains as "cached" while the new one is marked "active".

  | 字段 / Field | 说明 / Description |
  |---|---|
  | 在线指示灯 / Active indicator | 绿色脉动 = 在线；灰色 = 已缓存 |
  | Plan 徽章 / Plan badge | Pro (蓝) / Ultra (紫) / Team (绿) / Free (灰) |
  | 模型池倒计时 / Per-pool countdown | 每个额度池独立倒计时，显示池内模型标签 |
  | 到期提示 / Expiry label | 倒计时到期后显示红色「已就绪」 |
  | 预警 / Warning | 倒计时 < 30 分钟时变黄色 |

- **Per-Pool Model Countdown / 按模型池独立倒计时**:
  新增 `ResetPool` 类型，每个池记录 `resetTime` + `modelLabels[]`。账号卡片右侧按池分行显示模型标签芯片和独立倒计时，而非单一笼统时间。例如：Claude + GPT 共享一个池，Gemini Pro 独立一个池，Gemini Flash 又是单独的池——各自显示独立的重置倒计时。
  New `ResetPool` type with `resetTime` + `modelLabels[]`. Each account card shows per-pool rows with model chips and independent countdowns. Models sharing the same `quotaInfo.resetTime` are automatically grouped into one pool — no hardcoded rules.

- **Cached Account Reset Notification / 缓存账号额度重置通知**:
  新增 `checkCachedAccountResets()`，在每次轮询中自动检查非在线缓存账号的额度池是否已重置。到期时弹出一次性 VS Code 通知：`✅ Night Min: Claude 3.5 Sonnet, GPT-4o 额度已重置，可以切换到该账号了。` 附带「打开监控」按钮。通过 `email:resetTime` 去重，每个重置事件只通知一次，无需额外设置。
  New `checkCachedAccountResets()` checks all cached accounts' quota pools on every poll cycle. When a pool expires, a one-time VS Code notification prompts the user to switch accounts. Deduplication via `email:resetTime` key ensures no spam.

#### 🏗 Technical / 技术细节

- **Data Flow / 数据流**:
  ```
  fetchFullUserStatus() → userInfo.email + configs[].quotaInfo.resetTime
    → updateAccountSnapshot()
      → poolMap: Map<resetTime, modelLabels[]>
      → AccountSnapshot { email, name, planName, resetPools, isActive, lastSeen }
      → persistAccountSnapshots() → durableFileGlobalState → state-v1.json
    → PanelPayload.accountSnapshots → buildGMDataTabContent()
      → buildAccountStatusPanel() → per-pool HTML with countdowns
  ```

- **New Types / 新增类型** (`activity-panel.ts`):
  - `ResetPool { resetTime: string; modelLabels: string[] }`
  - `AccountSnapshot { email, name, planName, tierName, earliestResetTime, allResetTimes, resetPools, isActive, lastSeen }`

- **Persistence Key / 持久化键**: `durableFileGlobalState → 'accountSnapshots'` (Array\<AccountSnapshot\>)

#### 🎨 Styles / 样式

- **Account Status Panel CSS / 账号状态面板样式**:
  - `.acct-panel` / `.acct-panel-header` — 容器 + 标题栏
  - `.acct-card` — 账号行（flex 布局，hover 反馈）
  - `.acct-indicator-active` — 绿色脉动动画 (`@keyframes acctPulse`)
  - `.acct-indicator-cached` — 灰色静态
  - `.acct-plan-pro/free/ultra/team` — Plan 徽章 4 色系
  - `.acct-pools` / `.acct-pool-row` / `.acct-pool-model` — 模型池布局 + 模型标签芯片
  - `.acct-reset-countdown-warn` — 黄色 (<30min)
  - `.acct-reset-countdown-expired` — 红色 (已到期)

#### 📊 Stats / 统计

- **Files changed**: 3 (`src/extension.ts`, `src/activity-panel.ts`, `src/webview-panel.ts`)
- **Docs updated**: 2 (`docs/project_structure.md`, `CHANGELOG-v2.md`)
- **TypeScript compile**: Zero errors
- **Net change**: ~280 lines added (types + snapshot management + UI + CSS + notification)
- **No settings required**: Account reset notifications work automatically with zero configuration

---

### Imported detail: 有损持久化架构 — 2026-04-20

#### 🏗 Refactored / 重构

- **Lossy Persistence — Slim-on-Write Architecture / 有损持久化 — 写盘瘦身架构**:
  Implemented a "slim-on-write" strategy that strips heavy, redundant metadata from GM and Activity data **only** at the serialization boundary (before writing to disk). Runtime memory remains fully intact — all stripped fields are dynamically re-fetched from the LS API on next poll cycle.
  实现了"写盘瘦身"策略：仅在序列化边界（写盘前）剥离 GM 和 Activity 数据中的重型冗余元数据。运行时内存完全不受影响——所有剥离字段在下次 poll 时从 LS API 动态重新填充。

  **State file size reduction / 状态文件瘦身效果**:
  - Before: ~245 MB (6670+ GM calls with full chat history, prompts, tool lists, token trees)
  - After: ~1 MB (structural stats only: token counts, credits, timestamps, step indices)

  **Layer 1 — GM Summary Slim / GM 汇总瘦身** (`gm/types.ts`):
  Three new persistence helpers strip heavy fields from `GMCallEntry` and `GMSummary`:

  | Function | Strips |
  |----------|--------|
  | `slimCallForPersistence()` | `promptSnippet`, `aiSnippetsByStep`, `checkpointSummaries`, `systemPromptSnippet`, `userMessageAnchors.text`, `tokenBreakdownGroups`, `tools`, `retryErrors` |
  | `slimSummaryForPersistence()` | Applies `slimCallForPersistence()` to all calls in all conversations |
  | `slimConversationForPersistence()` | Applies to a single conversation's calls |

  **Layer 2 — Activity Timeline Slim / 活动时间线瘦身** (`activity/helpers.ts`):

  | Function | Strips |
  |----------|--------|
  | `slimStepEventForPersistence()` | `fullUserInput`, `fullAiResponse`, `gmPromptSnippet`, `browserSub`; truncates `userInput`/`aiResponse`/`detail` to 40/60/80 chars |

  Applied in `ActivityTracker.serialize()` to both `summary.recentSteps` and all `archives[].recentSteps`.

  **Persistence Points Updated / 持久化点位更新**:
  - `extension.ts`: Centralized all 5 `gmDetailedSummary` writes into `persistGMSummaryToFile()` helper
  - `monitor-store.ts`: GM conversations slimmed via `slimConversationForPersistence()` before workspace state write
  - `activity/tracker.ts`: `serialize()` applies `slimStepEventForPersistence()` to all timeline events and archives

#### ✨ Improved / 改进

- **Settings Storage Diagnostics Redesign / 设置页存储诊断重新设计**:
  Replaced 11 confusing internal metrics (Monitor Sessions, GM Snapshots, GM Conversations, Quota History, Price Overrides, Open Warn At...) with 9 user-meaningful stats:
  替换了 11 个意义不明的内部指标为 9 个用户可理解的统计：

  | Stat | Description |
  |------|-------------|
  | File Size / 文件大小 | Current state file size |
  | GM Calls (Cycle) / GM 调用 (周期) | LLM invocations in current quota period |
  | Input Tokens / 输入 Tokens | Total input tokens this cycle |
  | Output Tokens / 输出 Tokens | Total output tokens this cycle |
  | Credits Used / 已用积分 | Credits consumed this cycle |
  | Est. Total Cost / 估算总费用 | All-time cost: archived cycles (dailyStore) + current cycle (pricingStore) |
  | Quota Resets / 额度重置次数 | Number of historical quota reset archives |
  | Calendar Days / 日历天数 | Days with recorded data |
  | Calendar Cycles / 日历周期 | Total archived quota cycles across all days |

- **All-Time Cost Calculation / 累计总费用计算**:
  New `computeAllTimeCost()` sums all `estimatedCost` from every archived cycle in `dailyStore` plus the current in-progress cycle's live cost from `pricingStore.calculateCosts()`.
  新增累计费用计算：遍历日历所有归档周期费用 + 当前进行中周期的实时费用。

- **File Stat Error Handling / 文件状态错误处理**:
  Wrapped `fs.statSync()` in try-catch in both `getStorageDiagnostics()` and `refreshLocalStorageDiagnostics()` to prevent crashes when the state file is temporarily locked or inaccessible.
  为文件大小读取添加异常保护，防止状态文件临时锁定时崩溃。

#### 🐛 Fixed / 修复

- **Test Fixture Missing Fields / 测试夹具缺失字段**:
  `activity-tracker.test.ts` fixtures were missing `aiSnippetsByStep` and `checkpointSummaries` fields (added in v1.15.3/v1.15.7), causing `Object.keys(undefined)` crashes in `buildGMVirtualPreview()`. Added empty defaults to all test GM call fixtures.
  测试夹具缺少 v1.15.3/v1.15.7 新增字段，导致 `buildGMVirtualPreview()` 崩溃。

#### 🗑 Removed / 移除

- **`webview-settings-tab.test.ts`**: Removed trivial UI snapshot test — the settings tab HTML is simple enough to validate visually.
  移除简单的 UI 快照测试。

#### 📊 Stats / 统计

- **Files changed**: 9 (`src/gm/types.ts`, `src/gm/index.ts`, `src/gm-tracker.ts`, `src/extension.ts`, `src/monitor-store.ts`, `src/activity/helpers.ts`, `src/activity/tracker.ts`, `src/webview-settings-tab.ts`, `src/webview-panel.ts`)
- **TypeScript compile**: Zero errors
- **Key architectural decision**: Lossy persistence is safe because all text content is re-fetched from API within 5 seconds of startup; only structural/statistical data needs to survive restarts

---

### Imported detail: 上下文检查点查看器 — 2026-04-18

#### ✨ Added / 新增

- **Context Checkpoint Viewer / 上下文检查点查看器**:
  New collapsible card section in the GM Data tab that renders the full content of system-injected `{{ CHECKPOINT N }}` compression summaries. Users can now read exactly what the AI "remembers" after context compression — making the previously opaque truncation process fully transparent.
  在 GM 数据标签页新增可折叠卡片区域，渲染系统注入的 `{{ CHECKPOINT N }}` 压缩摘要全文。用户现在可以直接阅读 AI 在上下文压缩后"记住"的内容，将原本不透明的截断过程完全透明化。

  **Data Pipeline / 数据管线**:
  ```
  GetCascadeTrajectory → embedded GM → messagePrompts
    → extractCheckpointSummaries() → GMCheckpointSummary[]
    → maybeEnrichCallsFromTrajectory() broadcasts to all calls
    → deduplicateCheckpoints() per conversation
    → buildCheckpointViewer() renders active conversation only
  ```

- **`GMCheckpointSummary` Type / 检查点类型**:
  New interface with `checkpointNumber`, `stepIndex`, `tokens`, and `fullText` fields, integrated into `GMCallEntry` and `GMConversationData`.
  新增接口，包含编号、步骤索引、token 数和全文字段，集成至 GM 调用和会话数据结构。

#### ✨ Improved / 改进

- **Active Conversation Detection / 活跃对话检测**:
  Checkpoint viewer identifies the currently active conversation by finding the one with the most recent `createdAt` timestamp on its calls, rather than the highest step count. This ensures the viewer always displays checkpoints for the *running* conversation, not a historical one.
  检查点查看器通过最新 `createdAt` 时间戳定位当前活跃对话，而非最高步数，确保始终显示*正在运行的*对话的检查点。

- **Enrichment Trigger on Checkpoint / 检查点触发增强**:
  `shouldEnrichConversation()` now triggers full trajectory fetch when `checkpointIndex > 0` is detected, ensuring compressed conversations automatically receive their checkpoint summaries.
  检测到 `checkpointIndex > 0` 时自动触发完整轨迹拉取，确保压缩对话能获取到摘要数据。

- **Scroll State Preservation / 滚动状态保留**:
  Added `.cp-viewer` and `.cp-card-body` to the incremental refresh scroll-preservation system, preventing loss of reading position when the panel auto-refreshes.
  将检查点容器加入增量刷新的滚动保护机制，防止自动刷新时丢失阅读位置。

- **Badge Shows Compression Count / 徽章显示压缩次数**:
  Section badge displays `#N` (the checkpoint number) instead of card count, so users can see total compression count at a glance.
  区域徽章显示 `#N`（检查点编号）而非卡片数量，一眼可见总压缩次数。

#### 🎨 Styles / 样式

- **Checkpoint Viewer CSS / 检查点查看器样式**:
  - `.cp-viewer` — amber-bordered scrollable container (max-height 400px) with thin custom scrollbar
  - `.cp-card` — collapsible `<details>` card with amber border, hover highlight
  - `.cp-card-header` — flex row with `📋 #N`, step/token chips
  - `.cp-card-body` — scrollable body (max-height 280px) with Markdown-like rendering (headings, bold, code)
  - `.cp-card-chip-step`, `.cp-card-chip-tok` — metadata chips (gray/amber)

#### 🔬 Verified / 验证

- **Checkpoint Persistence Behavior**: Deep diagnostic script confirmed that the API (`GetCascadeTrajectory`) only retains `messagePrompts` on the **latest** GM entry. Older CHECKPOINT texts (1,2,3...) are absorbed into each subsequent compression — only the newest survives. This is by design, not a data loss bug.
  深度诊断脚本确认 API 仅为最后一个 GM 条目保留 `messagePrompts`。旧 CHECKPOINT 文本被后续压缩吸收，仅最新一条存活——这是设计行为，非数据丢失。

#### 📊 Stats / 统计

- **Files changed**: 8 (`src/gm/types.ts`, `src/gm/parser.ts`, `src/gm/tracker.ts`, `src/gm/summary.ts`, `src/gm/index.ts`, `src/gm-tracker.ts`, `src/activity-panel.ts`, `src/webview-script.ts`)
- **TypeScript compile**: Zero errors
- **Net change**: +291 lines (data pipeline + UI + CSS)
- **Key discovery**: `messagePrompts` exists only on the last GM entry; `checkpointIndex` distribution records compression history

---

### Imported detail: Timeline 统一化 — 2026-04-18

#### 🏗 Refactored / 重构

- **Timeline Unification — GM-Only Truth / 时间线统一化 — GM 唯一事实源**:
  Replaced the dual Steps+GM event system with a single GM-driven timeline. All GM calls now generate virtual events covering the full conversation, not just the window-outside range. Steps API events with `stepIndex ≤ maxGMStep` are range-suppressed, eliminating all duplicates.
  用纯 GM 驱动的时间线替代了 Steps+GM 双事件系统。所有 GM 调用生成虚拟事件覆盖全量对话，范围抑制自动过滤 `stepIndex ≤ maxGMStep` 的 step-source 事件。

- **Right-Aligned Chip System — Two-Group Layout / 右对齐标签系统 — 双组布局**:
  Split right-side metadata into two independent flex containers:
  将右侧元数据拆为两个独立 flex 容器：

  | Group | CSS Class | Content | Alignment |
  |-------|-----------|---------|-----------|
  | **statusParts** | `.act-tl-gm-status` | retry, tools, TTFT, duration | 可选，左浮动 |
  | **tokenParts** | `.act-tl-gm` | 上下文, 输入, 输出, 缓存, 积分 | 固定，始终右对齐 |

  **statusParts order** (right→left): `duration → TTFT → 🔧tools → retry`
  **tokenParts order** (fixed): `Ctx → input → output → cache → credits`

  This ensures token columns stay vertically aligned across all rows, regardless of whether retry/tools/TTFT are present.
  确保 token 列在所有行间垂直对齐，不受 retry/工具/TTFT 有无影响。

#### ✨ Improved / 改进

- **Context Chip Regrouped / 上下文标签归位**:
  Moved `上下文 138k` from `buildMetaTags` (separated, misaligned) into `tokenParts` as the first element (purple `.act-tl-gm-ctx` chip). Now vertically aligned with other token data.
  将上下文 chip 从 `buildMetaTags`（分离导致错位）移入 `tokenParts` 首位。

- **TTFT Labeled / TTFT 加标签**:
  Changed ambiguous `2.5s` to `TTFT 2.5s` to distinguish from step duration.
  从模糊的 `2.5s` 改为 `TTFT 2.5s`，与总耗时区分。

- **Retry Format / 重试格式**:
  Changed cryptic `r1` to human-readable `retry(1)` / `retry(1)⚠429`. Orange color for 429, red for other errors.
  从抽象的 `r1` 改为可读的 `retry(1)` / `retry(1)⚠429`，429 用橙色，其他用红色。

- **Turn Header Enhanced / 轮次标题增强**:
  - Tools: `🔧N` count → `🔧16 工具` (accumulated from all calls)
  - Added summary retry chip: `retry(5)⚠429`
  - Tokens split: `15.2k tok` → `8.5k 输入 / 2.0k 输出`

- **GM-STRUCT/GM-TEXT Tags Removed / 移除 GM 标签**:
  Stripped redundant source tags from timeline rows — GM is now the only source.

#### 🐛 Fixed / 修复

- **Tool Name Extraction Bug / 工具名提取错误**:
  `buildGMVirtualPreview` was extracting tool names from `aiSnippetsByStep` `🔧` markers, which are **historical tool results in context** (dozens of tool definitions), not the **current call's tool invocations**. Fixed by computing tool count from `stepIndices.length - 1` (non-reasoning steps).
  `buildGMVirtualPreview` 从 snippet 的 🔧 标记提取工具名——这些是上下文中的**历史工具结果**（几十个），不是**当前调用的工具**。改为从 `stepIndices.length - 1` 计算工具数量。

- **Left-Side Tool Name Duplication / 左侧工具名重复**:
  When detail contained only tool names without `→` prefix, the left-side strip regex failed, showing raw tool names on both left and right. Fixed by always preserving the `→` prefix in `toolSuffix`.
  detail 只含工具名且无 `→` 前缀时，左侧 strip 失效导致工具名左右重复。修复：始终保留 `→` 前缀。

- **`gmRetryHas429` Structural Detection / 结构化 429 检测**:
  Added `gmRetryHas429: boolean` to `StepEvent`, populated from `retryErrors` array. Retry badge color now determined by structure, not by scanning detail text.
  新增 `gmRetryHas429` 字段，从 `retryErrors` 直接判断 429，不再依赖文本扫描。

#### 🎨 Styles / 样式

- **New CSS classes / 新 CSS 类**:
  - `.act-tl-gm-status` — status chips container (flex, min-width 7em, right-justified)
  - `.act-tl-gm-ctx` — context window chip (purple: `#8b5cf6` light / `#a78bfa` dark)
  - `.act-tl-gm-retry429` — 429 rate-limit retry chip (orange)
  - `.seg-chip-retry` / `.seg-chip-retry429` — turn header retry chips

#### 📊 Stats / 统计

- **Files changed**: 5 (`src/activity-panel.ts`, `src/activity/tracker.ts`, `src/activity/helpers.ts`, `src/activity/types.ts`, `src/webview-styles.ts`)
- **TypeScript compile**: Zero errors
- **Key architectural decision**: GM data as single source of truth; Steps API events serve only as fallback for the latest uncovered steps

---

### Imported detail: GM 驱动活动分类 — 2026-04-18

#### 🚀 Enhanced / 增强

- **GM-Driven Activity Classification / GM 驱动活动分类**:
  Replaced the blind `+N steps (estimated)` counters with precise GM-derived category counts.
  Each window-outside GM call is now classified into reasoning / toolCalls / errors / userInputs,
  feeding directly into `ModelActivityStats`. The status bar and activity panel now show real
  numbers instead of zeros for long conversations that exceed the ~500 Steps API window.
  用 GM 精确数据替代了空洞的"推算 +N 步"计数器。每个窗口外 GM 调用现在精确分类为
  推理/工具调用/错误/用户消息，直接写入 `ModelActivityStats`，状态栏和活动面板不再显示全零。

- **Timeline Retry / 429 Display / 时间线重试/429 显示**:
  Virtual GM timeline events now show retry and rate-limit information inline:
  `⚠️2×retry(429)` for rate-limited calls, `🔄1×retry` for other retries.
  GM 虚拟时间线事件现在内联显示重试和限流信息。

#### 🐛 Fixed / 修复

- **Retry Count Inflation / 重试计数虚高**:
  `retryInfos` array always includes the successful attempt as its last entry (no error).
  The parser now only counts entries with actual error messages as retries, fixing the bug
  where every GM call showed `retries=1` even without any failures.
  `retryInfos` 数组始终将成功调用作为末尾 entry，解析器现在只计算有错误消息的 entry 为 retry。

- **Category Counter Inflation / 分类计数无限膨胀**:
  `_normalizeModelState()` was stripping `categoriesByModel` from `_windowOutsideAttribution`
  on every poll, causing the reconciliation to skip reversal of old categories and add full
  new categories each cycle — inflating reasoning/toolCalls/userInputs indefinitely.
  Fixed by preserving `categoriesByModel` during normalization.
  `_normalizeModelState()` 每次 poll 丢弃 `categoriesByModel`，导致分类计数无限叠加。
  修复：规范化时保留 `categoriesByModel`。

#### 📊 Stats / 统计

- **Files changed**: 3 (`src/gm/parser.ts`, `src/activity/tracker.ts`, `src/extension.ts`)
- **TypeScript compile**: Zero errors
- **Key insight**: `retryInfos` always contains N+1 entries (N failures + 1 success)

---

### Imported detail: GM 模块化拆分 — 2026-04-18

#### 🏗 Refactored / 重构

- **GM Module Modularization / GM 模块化拆分**:
  Split `gm-tracker.ts` (1728 lines) into 5 focused sub-modules under `src/gm/`:
  将 `gm-tracker.ts`（1728 行）拆分为 `src/gm/` 下的 5 个专注子模块：

  | Module | Lines | Responsibility |
  |--------|:-----:|----------------|
  | `types.ts` | ~210 | 所有 GM 类型定义 + clone 工具 |
  | `parser.ts` | ~390 | 解析器 + 提取器 + 匹配/合并/增强 |
  | `summary.ts` | ~360 | 汇总构建 + 过滤 + 标准化 |
  | `tracker.ts` | ~500 | GMTracker 类核心 |
  | `index.ts` | ~50 | barrel re-export |

  Original `gm-tracker.ts` reduced to a ~40-line backward-compatible re-export shim.
  All 12 external import sites (`import { ... } from './gm-tracker'`) work unchanged.
  原 `gm-tracker.ts` 缩减为约 40 行的向后兼容 re-export，12 个外部 import 全部无需修改。

- **Interrupted Call Detection / 中断调用检测**:
  GM timeline rows for interrupted/cancelled calls (0 tokens in + 0 tokens out) now show `⚡ 已中断` instead of falling back to user message bubble or generic "GM 调用".
  中断/取消的 GM 调用现在显示 `⚡ 已中断`，而非回退到用户气泡或 "GM 调用"。

- **User Message Fallback Removed / 移除用户消息兜底**:
  GM rows no longer echo the user's input text as a fallback preview. GM rows should only display AI behavior (responses, tool calls, or status).
  GM 行不再将用户输入作为兜底预览，只显示 AI 行为。

- **Activity Module Modularization / Activity 模块化拆分**:
  Split `activity-tracker.ts` (2718 lines) into 3 focused sub-modules under `src/activity/`:
  将 `activity-tracker.ts`（2718 行）拆分为 `src/activity/` 下的 3 个专注子模块：

  | Module | Lines | Responsibility |
  |--------|:-----:|----------------|
  | `types.ts` | ~180 | 所有 Activity 类型定义 |
  | `helpers.ts` | ~280 | 工具函数（分类/提取/合并/预览构建） |
  | `tracker.ts` | ~2260 | ActivityTracker 类核心 |
  | `index.ts` | ~45 | barrel re-export |

  Original `activity-tracker.ts` reduced to a ~40-line backward-compatible re-export shim.
  All 4 external import sites (`import { ... } from './activity-tracker'`) work unchanged.
  原 `activity-tracker.ts` 缩减为约 40 行的向后兼容 re-export，4 个外部 import 全部无需修改。

#### 📊 Stats / 统计

- **Files changed**: 4 (`gm-tracker.ts`, `activity-tracker.ts`, `docs/project_structure.md`, `CHANGELOG-v2.md`)
- **Files created**: 9 (`src/gm/{types,parser,summary,tracker,index}.ts`, `src/activity/{types,helpers,tracker,index}.ts`)
- **TypeScript compile**: Zero errors
- **Net LOC**: ~80 (2 re-export shims) replaces ~4446 (2 monoliths) — zero logic change

---

### Imported detail: AI 回复逐步提取 — 2026-04-18

#### 🔬 Breakthrough / 技术突破

- **Per-Step AI Response Extraction / 逐步 AI 回复提取**:
  Discovered that `GetCascadeTrajectory` endpoint's embedded GM data contains `messagePrompts` with complete conversation history, where each SYSTEM message carries a `stepIdx` field. Built a `stepIdx → AI snippet` mapping system that enables each GM call to display its **own** AI response text or tool calls, rather than sharing identical previews.
  发现 `GetCascadeTrajectory` 端点的嵌入式 GM 数据包含完整 messagePrompts，每条 SYSTEM 消息自带 `stepIdx` 字段。建立了 `stepIdx → AI 片段` 映射系统，使每个 GM 调用能显示**自己的** AI 回复文本或工具调用名称。

  **Data Pipeline**:
  ```
  GetCascadeTrajectory → embedded GM → messagePrompts (array[180+])
    → SYSTEM messages with { stepIdx, prompt, toolCalls }
    → extractAISnippetsByStep() → Record<stepIdx, snippet>
    → maybeEnrichCallsFromTrajectory() broadcasts to ALL calls
    → buildGMVirtualPreview() lookups by call.stepIndices
  ```

#### ✨ Improved / 改进

- **GM Timeline Row Previews / GM 时间线行预览**:
  - AI text responses now show actual response content (e.g. "OK！", "读完了！v1.15.2...")
  - Tool-call-only steps show `🔧 view_file` instead of generic "GM 调用"
  - Combined steps show text + tool badge: `好的，让我看...  🔧grep_search`
  - Eliminated duplicate metrics in detail text (tokens/TTFT already shown as right-side chips)

  AI 文本回复现在显示实际内容，工具调用步骤显示 `🔧 工具名`，组合步骤同时显示文本和工具标记。消除了 detail 与右侧芯片的重复指标。

- **Data Model Upgrade / 数据模型升级**:
  `GMCallEntry.lastAISnippet: string` → `GMCallEntry.aiSnippetsByStep: Record<number, string>` — from single shared string to per-step indexed map, solving the "all rows show same text" problem.
  数据模型从单一共享字符串升级为逐步索引映射，解决了"所有行显示相同文本"的问题。

#### 🔧 Tools / 工具

- **`gm-live-watcher.ts` v3**: Real-time GM call monitor with dual-endpoint cross-validation (`GetCascadeTrajectoryGeneratorMetadata` vs `GetCascadeTrajectory`). Displays per-call AI response (📝), thinking preview (🧠), and tool invocations (🔧). Key diagnostic tool for validating data pipeline changes.
  实时 GM 调用监控器，双端点交叉验证，显示每次调用的 AI 回复、思考预览和工具调用。验证数据管道变更的关键诊断工具。

#### 📊 Stats / 统计

- **Files changed**: 3 (`gm-tracker.ts`, `activity-tracker.ts`, `diag-scripts/deep-dive/gm-live-watcher.ts`)
- **TypeScript compile**: Zero errors
- **Key discovery**: `GetCascadeTrajectoryGeneratorMetadata` has NO messagePrompts; only `GetCascadeTrajectory` embedded GM has them

---

### Imported detail: 可折叠轮次分组 — 2026-04-18

#### ✨ Added / 新增

- **Collapsible Turn Groups in Timeline / 时间线可折叠轮次分组**:
  Refactored the "Recent Activity" timeline from a flat segment list into collapsible `<details>` turn groups. Each group is anchored by the user's message and visually titled with a preview of the user input. The latest turn defaults to **open**; historical turns default to **collapsed**, dramatically reducing visual clutter on long conversations.
  将"最近操作"时间线从平铺的 segment 列表重构为可折叠的 `<details>` 轮次分组。每个分组以用户消息为锚点，标题行预览用户输入文本。最新轮次默认**展开**，历史轮次默认**折叠**，极大减少长对话下的视觉噪音。

- **Segment Summary Chips / 分组摘要标签**:
  Each turn header now shows a row of compact, color-coded chips aggregated from GM data within that turn:
  - 🔵 **Model** — dominant model name (filtered `MODEL_PLACEHOLDER_*`)
  - 🟢 **Calls** — number of reasoning calls
  - 🟡 **Tools** — tool invocation count (`🔧N`)
  - 🔴 **Tokens** — total input + output tokens (e.g. `15.2k tok`)
  - 🟤 **Cache** — cache read tokens
  - 🟠 **Credits** — credit consumption (`0.4 cr`)
  - ⚫ **Duration** — wall-clock span between first and last event (`2m14s`)

  每个轮次 header 右侧显示从 GM 数据聚合的彩色摘要 chip：模型、调用数、工具数、Token、缓存、积分、耗时。

#### ✨ Improved / 改进

- **User Anchor at Bottom / 用户消息移至底部**:
  Within each expanded turn, the user message (turn origin) now renders at the bottom, with the newest AI actions at the top. This matches the visual convention where top = newest, bottom = oldest, making the timeline read naturally from the most recent action downward to the triggering input.
  展开的分组内，用户消息（轮次起点）移到底部，AI 最新操作在顶部。视觉逻辑：顶部 = 最新 → 底部 = 起点，符合从结果向起因的阅读顺序。

#### 🗑 Removed / 移除

- **Alias / Placeholder / Basis Tags / 别名类标签**:
  Removed the `Alias (别名)`, `Summary (摘要)`, `Generator (生成器)`, and `Dominant (主模型)` tags from timeline rows. These were legacy indicators from the era before GM provided exact model identification via `responseModel`. Since GM now reliably returns exact model names, these ambiguous "model basis" labels are no longer needed.
  移除时间线行上的"别名""摘要""生成器""主模型"标签。这些是 GM 引入精确 `responseModel` 之前的遗留指示器，现在 GM 已提供精确模型名称，这些模糊的"模型来源"标签不再需要。

#### 🎨 Styles / 样式

- **Turn Group CSS / 轮次分组样式**:
  New `.act-tl-turn` / `.act-tl-turn-header` / `.seg-chip-*` CSS system with:
  - Smooth triangle arrow rotation (90° on open)
  - Green border highlight when expanded (`.act-tl-turn[open]`)
  - Hover background feedback
  - Full light theme (`body.vscode-light`) overrides for all 7 chip variants (`model`, `calls`, `tools`, `tok`, `cache`, `credits`, `dur`)

  新增可折叠分组 CSS 系统：平滑三角箭头旋转动画、展开态绿色边框高亮、hover 背景反馈，以及浅色主题下全部 7 种 chip 变体的完整适配。

- **Light Theme Fix / 浅色主题修复**:
  Fixed `seg-chip-dur` (duration) and `seg-chip-credits` being invisible on light backgrounds due to missing `body.vscode-light` overrides. Duration now uses `#334155` (dark slate), credits use `var(--lt-orange-text)`.
  修复浅色背景下耗时和积分 chip 不可见的问题，补全缺失的 light theme 覆盖。

#### 📊 Stats / 统计

- **Files changed**: 2 (`activity-panel.ts`, `webview-styles.ts`)
- **TypeScript compile**: Zero errors
- **Net change**: ~+100 lines (CSS) / ~+60 lines (render logic) / −30 lines (removed alias tags)

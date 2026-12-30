# Changelog / 变更日志

[1.18.4 and earlier · 历史记录与早期 v2 草案](docs/CHANGELOG_ARCHIVE.md)

## [2.0.9]

[English](docs/releases/2.0.9.md#english) · [中文](docs/releases/2.0.9.md#中文) · [#111](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/111)

- **App and IDE** prepare and verify large saves in smaller batches. Panel requests can run between batches. The v2 file format and full receipt checks stay in place.
- **App** requests smaller snapshots on refresh and after panel actions. Each tab’s content travels once. Older clients keep the original response format.

Thanks to [@DepravityDemo](https://github.com/DepravityDemo) for measuring the delays and duplicate data, and for contributing fixes and regression tests.

<a id="209-中文"></a>

### 中文

- **App 和 IDE** 保存大量历史记录时，将更多步骤分批执行，批次之间可处理面板请求。v2 文件格式不变，仍核验整条回执链。
- **App** 刷新面板或执行操作时，返回的快照中每个标签页的内容只传输一次。旧客户端仍可使用原有响应格式。

感谢 [@DepravityDemo](https://github.com/DepravityDemo) 测量保存延迟和重复传输的数据量，并提供改进方案和回归测试。

## [2.0.8]

[English](docs/releases/2.0.8.md#english) · [中文](docs/releases/2.0.8.md#中文) · [#109](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/109) · [#110](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/110)

- **App** returns update checks separately from dashboard snapshots and background saves. A timeout or unreadable response lets you retry. An upgrade recheck avoids a false “up to date” result from cached metadata.
- **App and IDE** check receipts and shards in batches during saves, giving other tasks time to run. Each integrity check still covers the full receipt chain. Verified, unchanged conversation data can be reused. The v2 file format is unchanged.

Thanks to [@DepravityDemo](https://github.com/DepravityDemo) for investigating both issues, improving App packaging and contributing fixes and tests.

<a id="208-中文"></a>

### 中文

- **App** 单独返回更新检查结果，无需等待整个面板快照和后台保存。遇到超时或无法解析的响应时可以重试。升级前重新查询版本，避免缓存导致的“已是最新版”误报。
- **App 和 IDE** 保存时分批检查回执与分片，让其他任务有机会运行。每次完整性核验仍覆盖整条回执链，可复用已核验且未变的会话数据。v2 文件格式保持不变。

感谢 [@DepravityDemo](https://github.com/DepravityDemo) 定位这两类问题、改进 App 打包方式，并提供修复方案和测试。

## [2.0.7]

[English](docs/releases/2.0.7.md#english) · [中文](docs/releases/2.0.7.md#中文) · [#108](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/108)

- **App and IDE** start reusing unchanged workspace snapshots at a smaller control file size. The first save can create more files, reducing repeated writes on later quota updates.
- **Weekly quota** saves alongside other telemetry. Both copies of the weekly history remain available. Settings keep their short save delay.
- **App** publishes the Sidecar instance record immediately and refreshes it every 60 seconds. Status checks still probe the running instance.

Thanks to [@zgat](https://github.com/zgat) for the measurements, changes and regression tests.

<a id="207-中文"></a>

### 中文

- **App 和 IDE** 在控制文件较小时就开始复用未变的工作区快照。首次保存可能创建更多文件，后续更新配额时可减少重复写入。
- **每周配额**随其他监控数据一起保存。两份每周历史记录均保留。设置仍按原来的短延迟保存。
- **App** 启动 Sidecar 时立即写入实例记录，随后每 60 秒更新一次。状态检查仍会直接探测运行中的实例。

感谢 [@zgat](https://github.com/zgat) 提供测量数据、改进方案和回归测试。

## [2.0.6]

[English](docs/releases/2.0.6.md#english) · [中文](docs/releases/2.0.6.md#中文) · [#105](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/105) · [#106](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/106) · [#107](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/107)

- **App** can resolve the selected conversation’s context in a verified workspace panel even when the host omits chat focus. It also reuses masking rules within each pass over large histories.
- **Requests** reduces redraws on refresh and scroll. Speed readings and CSV exports follow the selected speed mode.
- **Speed** excludes likely buffered bursts from decode samples while keeping usable end-to-end timings.

Thanks to [@DepravityDemo](https://github.com/DepravityDemo) for all three contributions and regression tests.

<a id="206-中文"></a>

### 中文

- **App** 在宿主未告知当前焦点会话时，仍可在已验证的工作区面板读取所选会话的上下文。处理大量历史时，每轮打码会复用本轮的规则。
- **请求**页减少刷新和滚动时的重复绘制。速度读数和 CSV 导出跟随所选速度口径。
- **速度统计**排除疑似集中返回造成的解码速度尖峰，保留计时有效的端到端速度。

感谢 [@DepravityDemo](https://github.com/DepravityDemo) 提交以上三项改进及回归测试。

## [2.0.5]

[English](docs/releases/2.0.5.md#english) · [中文](docs/releases/2.0.5.md#中文) · [#103](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/103) · [#104](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/104)

- **App and IDE** can skip repeated requests for an oversized first page. Reading the latest steps successfully clears the delay caused by that response and leaves more room for other conversations on later polls.
- **App** resumes the configured polling interval when you interact with a visible, verified panel. Hidden panels and passive refreshes do not signal activity.

Thanks to [@DepravityDemo](https://github.com/DepravityDemo) for both fixes and their regression tests.

<a id="205-中文"></a>

### 中文

- **App 和 IDE** 读到长会话的最新步骤后，会取消本轮因首页响应过大导致的等待。后续轮询可跳过重复的超大请求，为其他会话留出读取额度。
- **App** 在已验证的可见面板收到交互后，恢复设定的轮询间隔。隐藏面板和被动刷新不会上报活动。

感谢 [@DepravityDemo](https://github.com/DepravityDemo) 提交这两项修复和相应的回归测试。

## [2.0.4]

2026-12-22 · [English](docs/releases/2.0.4.md#english) · [中文](docs/releases/2.0.4.md#中文) · [#102](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/102)

- The [optional App top bar](docs/cdp-overlays.md#show-both-quota-periods-in-the-app-top-bar) can show five-hour and weekly quota together. Choose all pools, the current session’s pool, Gemini or the Premium pool shared by Claude and GPT.
- With both periods shown, the ring and warnings follow the one with less quota remaining. Click the quota to see the sources, including when only one reading fits.
- The App and IDE share these settings locally. The defaults remain **Follow quota period** and **All pools**. The IDE status bar and the ring beside the input keep their existing behavior.

<a id="204-中文"></a>

### 中文

- [App 顶栏悬浮层](docs/zh/cdp-overlays.md#在-app-顶栏同时查看两个配额周期)可并排显示 5 小时和每周配额。可查看全部配额池、当前会话所在的池、Gemini 或 Claude 与 GPT 共用的 Premium 池。
- 同时显示两个周期时，圆环和告警跟随剩余比例较低的一项。窄窗口只放得下一项时，仍可点击配额查看各项读数和来源。
- App 和 IDE 共享这两项本机设置，默认仍为**跟随配额周期**和**全部配额池**。IDE 状态栏和输入框旁的圆环保持原有行为。

## [2.0.3]

[English](docs/releases/2.0.3.md#english) · [中文](docs/releases/2.0.3.md#中文) · [Upgrade and rollback](docs/architecture.md#backup) · [升级与回退](docs/zh/architecture.md#backup)

- **The IDE** saves pending activity after a workspace switch. App and IDE pick up each other’s quota settlements and save calls retried across midnight.
- **Panels** discard late status and quota replies after an account or backend change. Hidden IDE panels defer routine updates and check the selected conversation again before showing details.
- **Estimates** distinguish a missing cache-write rate from a zero price. A weekly quota alone no longer produces a five-hour estimate.
- **Performance.** Synthetic App replays used less CPU time. Peak resident memory rose in some runs, particularly without workspace registration. See the release notes for measurements and limits.

<a id="203-中文"></a>

### 中文

- **IDE** 在切换工作区后仍会补存最后一次活动变更。App 与 IDE 会同步对方的配额结算，并保存跨午夜重试的调用。
- **面板**在切换账号或后端后丢弃迟到的状态和配额回复。IDE 面板隐藏时推迟常规更新，显示详情前重新核对所选会话。
- **费用估算**区分缺少缓存写入费率与明确零价。仅有周额度时，不再推算五小时额度。
- **App 合成回放**的 CPU 用时下降，部分轮次的常驻内存峰值上升，未登记工作区时尤为明显。测量条件与限制见发布说明。

## [2.0.2]

[English](docs/releases/2.0.2.md#english) · [中文](docs/releases/2.0.2.md#中文) · [Upgrade and rollback](docs/architecture.md#backup) · [升级与回退](docs/zh/architecture.md#backup)

- **Activity** retains v1.18.5 single-model checkpoints offline, replays saved system error markers once and merges independent App and IDE changes across reloads. The IDE can still register commands if verification fails.
- **Recovery** preserves rejected v1 data. Without a verified v2 generation, all monitor writes may stop. With one, unrelated saves may continue. Reopen older history only from a compatible backup.
- **Request replay** reuses per-conversation tool data, rejects ambiguous matches for tool and cache details, preserves measured zeros and retries gaps in the ledger.
- **Models** refresh locally when picker entries change. Gemini Helium has four picker levels. Historical Hydrogen worker labels remain distinct.
- **[API estimates](docs/telemetry-and-pricing.md#helium)** use dated rates or custom prices without remote lookups. Cache write fees require explicit 5-minute or 1-hour counts and matching rates. The shield masks private model aliases in pricing.

Thanks to [@gitstq](https://github.com/gitstq) for the startup report [#100](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/100) and proposed fix [#101](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/101), and to [@Slandes-Z](https://github.com/Slandes-Z) for the performance and error marker work in [#99](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/99).

<a id="202-中文"></a>

### 中文

- **活动历史**离线恢复时保留 v1.18.5 单模型检查点，已保存的系统错误标记只回放一次。重载后保留 App 与 IDE 各自的更改。核验失败时 IDE 仍可注册命令。
- **数据恢复**以保留原文件为先。v1 活动历史无效且没有已核验的 v2 数据时，监控器可能暂停全部写入。若已有通过核验的 v2 数据，其他独立更改仍可能保存。旧版历史仅从确认兼容的备份恢复。
- **请求回放**按会话复用工具数据，匹配有歧义时不补填工具或缓存明细。保留实测零值，漏记的调用仍可重试。
- **模型目录**随可选列表变化在本机刷新。Gemini Helium 支持四档思考强度。保留历史执行模型的 Hydrogen 标签。
- **[API 等效费用](docs/zh/telemetry-and-pricing.md#helium)** 按日期或自定义价格估算，不远程查价。缓存写入按明确上报的 5 分钟或 1 小时数量和对应费率计价。盾牌可隐藏计价面板中的私密模型别名。

感谢 [@gitstq](https://github.com/gitstq) 报告启动问题 [#100](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/100) 并提出修复方案 [#101](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/101)，感谢 [@Slandes-Z](https://github.com/Slandes-Z) 在 [#99](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/99) 中提出性能优化和错误标记修复方案。

## [2.0.1]

[English](docs/releases/2.0.1.md#english) · [中文](docs/releases/2.0.1.md#中文) · [Upgrade and rollback](docs/architecture.md#backup) · [升级与回退](docs/zh/architecture.md#backup)

- **App panels** keep the 15-second snapshot timeout active through the response body read. The panel requests cancellation when supported and ignores late results. A queued refresh can proceed if polling is active.
- **Polling and usage** reuse the content hash for unchanged, immutable snapshots. The monitor skips redundant quota history copies, indexes daily ledger matches by batch and reuses model lookups while checking applicable rates.
- **Account boundaries.** Two known accounts can no longer claim one another’s older execution records during a step-ID upgrade. The App and IDE wait for their own local connection if the backend is unavailable.
- **Before upgrading**, keep the previous packages and a consistent copy of the state file and all history shards. Upgrade both hosts together if they share data.

Thanks to [@Slandes-Z](https://github.com/Slandes-Z) for [#97](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/97) and [#98](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/98).

<a id="201-中文"></a>

### 中文

- **App 面板**的 15 秒快照超时覆盖响应正文读取。超时时，面板会在支持取消的环境中请求中止，并忽略迟到的结果。正文卡住时，排队的刷新可以继续。
- **轮询与用量核对**可复用未变快照的内容摘要，减少配额历史的重复复制，并按批次为每日账本建立索引。复用模型查询结果时仍会核对适用费率。
- **账号隔离。** 给旧执行记录补充步骤 ID 时，不再把已明确归属其他账号的记录当作重复调用。App 和 IDE 的本地连接不可用时会等待各自的后端恢复。
- **升级前**保留旧包，按同一时点备份状态文件和全部历史分片。两端共用数据时请一起升级。

感谢 [@Slandes-Z](https://github.com/Slandes-Z) 贡献 [#97](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/97) 和 [#98](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/98)。

## [2.0.0]

[GitHub Releases](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases) lists published versions and dates. 正式发布版本与日期以 GitHub Releases 为准。

[English](docs/releases/2.0.0.md#english) · [中文](docs/releases/2.0.0.md#中文) · [Upgrade and rollback](docs/architecture.md#backup) · [升级与回退](docs/zh/architecture.md#backup)

- **App and IDE** share seven tabs. Trace a time range from Overview to Requests or Sessions, compare context history with a call, and inspect the daily ledger separately. Local history can span accounts.
- **Storage** separates the state file from history shards, combines idle timestamp updates ([#94](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/94)) and reads eligible live SQLite databases in place ([#95](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/95)). Keep the state file and the entire `telemetry-v2/` directory together.
- **Display** adds a privacy shield, 36 palettes and custom colors. App panels pause independently. IDE status readings follow the selected conversation. App overlays prioritize current metrics when space is tight.

<a id="200-中文"></a>

### 中文

- **App 和 IDE** 共用七个标签。可从概览按时段查看请求或会话，从上下文历史定位一次请求，并单独核对每日账本。本机历史可能覆盖多个账号。
- **存储**将历史分片保存，合并空闲时的时间戳更新（#94），对符合条件的活动 SQLite 库直接只读查询（#95）。请一起保留状态文件和完整的 `telemetry-v2/` 目录。
- **显示**新增隐私盾牌、36 套配色和自定义颜色。App 两个面板可独立暂停。IDE 状态栏跟随所选会话。App 悬浮层空间不足时优先保留当前读数。

## [1.18.5] - 2026-12-09

[English](docs/releases/1.18.5.md) · [中文](docs/releases/1.18.5.md#中文)

- **#90** Remote-SSH overlay actions and focus via CDP binding · Remote-SSH 悬浮层操作与焦点回执。
- **#91** Optional panel hover cards with on-demand help · 可关闭自动悬停，保留按需帮助。
- **#92** Session compaction counts in Overview and the optional Composer Ring · 概览和可选输入框圆环显示会话压缩次数。

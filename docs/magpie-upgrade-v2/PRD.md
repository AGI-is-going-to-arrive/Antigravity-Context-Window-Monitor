# Antigravity Context Window Monitor v2.0 / v2.1 — 产品需求文档（PRD）

> **版本基线：** `v1.18.4` → **`v2.0.0 / v2.1`**（Magpie `v0.1.5853` 深度钻取对标 + SANROKstudio 纸墨印刷双模 + 零黑话通俗体验 + `v1.18.4` 100% 零回归）  
> **自包含跨文档一致性声明：** 本文件与同目录其余 5 份交付物（`README.md`、`ARCHITECTURE_DEV_SPEC.md`、`TEST_TOS_CROSSPLATFORM_PLAN.md` 及两份离线 HTML 原型）在 8 态 WCAG 2.1 AA CSS Token、12 套 SVG `<pattern>` ID、56 项双语域词典 Key、全量路由别名、实证配额池权重与数学公式上保持 **100% 逐字节零漂移同步**（凡针对 `v2.1` 新增 `src/` 代码的测试与打包校验均明确标识为 **待执行门禁 / Planned Gate**，与现网已实测基线数据严格区分）。  
> **适用宿主：** Antigravity App（官方 Sidecar `SIDEBAR` / `AUX_PANE` + 可选零魔改 CDP Shadow DOM 悬浮层） · Antigravity IDE（VSIX 扩展 + 状态栏富 SVG Hover） · `agy` CLI（纯 stdin `agy-statusline.mjs`）  
> **配套交付物：** [`README.md`](./README.md) · [`ARCHITECTURE_DEV_SPEC.md`](./ARCHITECTURE_DEV_SPEC.md) · [`TEST_TOS_CROSSPLATFORM_PLAN.md`](./TEST_TOS_CROSSPLATFORM_PLAN.md) · [`prototype-v2-full.html`](./prototype-v2-full.html)（100% 离线零外部 CDN 全量可交互原型） · [`widget-inline-preview.html`](./widget-inline-preview.html)（100% 离线零外部 CDN 紧凑组件预览，`>=720px` 高度 `<=410px`、`360px` 堆叠高度 `<=450px`）

---

## 1. 产品愿景、会话决策溯源与硬性发布指标（North-Star SLAs）

### 1.1 升级背景与定位
`v1.18.4` 已具备完整的本地 ConnectRPC 采集能力（`GMCallEntry`、`ContextBreakdownSnapshot`、`GetUserStatus`、`cli-usage-scanner`）、D9 三字段主对话焦点锁与 5 大宿主表面，但经对标 **Magpie `v0.1.5853`** 及现网实测发现以下结构性短板：
1. **底层存储与多进程稳定性债务（P0）：** `state-v1.json` 膨胀至 **`24.9 MB`–`27.33 MB`**——不仅每个工作区重复拷贝 `gmConversations`，且 `global.*` 单块自身即高达 **`8.96 MB`**（`dailyStoreState 2.82 MB`、`activityTrackerState 1.73 MB`、`quotaCapState 1.47 MB`、`gmTrackerState 1.45 MB`、`gmDetailedSummary 838 KB`、`dailyLedgerState 399 KB`），叠加 IDE 每 10 秒向 VS Code `context.globalState` 回写 **`5.52 MB`** 及部分旧序列化器将 40–80 字提示词/检查点正文落盘，引发 App Sidecar 与 IDE Extension Host 跨进程读写竞争（合计内存 `1.6–1.76 GB`、CPU 峰值 `67%–71%`、`44` 次 `ELOCKTIMEOUT`）。
2. **缓存模型失真（实证发现）：** 现行全局硬编码 `3m/5m` Prompt Cache 倒计时（`src/telemetry-metrics.ts:58-64`）对 Antigravity 主力模型 **Gemini 4 完全失真**。基于本机 **`18,148` 对连续请求**（`17,317` 对 Gemini 4 + `177` 对 Claude + `654` 对 Orchestrator / 其他模型）实测：Gemini 4 在 `5–10m` 命中率仍达 **`85.3%`**、`30–60m` 仍达 **`74.2%`**、最长完整前缀命中 **`126.8m`**，旧版导致大量虚假的“5 分钟即将过期/已变冷”告警；同时旧版混淆了 **Token 复用率** 与 **缓存净省费率**（未扣除 Claude `1.25×/2.0×` 缓存写入溢价）。
3. **高价值钻取视图与跨表面同步缺口：** `Model Calls` 硬上限 20 行且不可点击无耗时瀑布抽屉；`Sessions` 缺失累计计费汇总/习惯洞察网格，且 App Sidecar 因 `conversation_parents` 空表（`0` 行，真实 `356` 条父子边位于 `conversation_summaries.parent_conversation_id`）及 `immutable=1` 忽略 `.db-wal` 而漏掉活跃 Swarm Worker；`Context` 折叠在概览页且 Top-3/Top-5 截断；`82%–85%` 的 GM 调用缺失 `createdAt`；5 大常驻环境表面在切换 `512K ↔ 1M` 或切换独立 Claude 会话时存在口径失步。
4. **视觉克制与通俗可读性升级（v2.1 精修）：** 初版高饱和蓝橙绿撞色与裸露工程术语（`Fritsch-Carlson`、`OLS`、`Implicit LRU`、`Roll-up`）对日常用户阅读负担偏重，且需避免误把 `tok/s` 错译为量纲失真的 `字/秒`。

**v2.0 / v2.1 核心定位：** 在严格遵守 **`AGENTS.md` 全部 5 条强制安全边界与被动只读技术红线**、**100% 保留 `v1.18.4` 已发布全部能力零回归** 的前提下，先通过 **Phase-0** 分片存储与流式融合根治性能、隐私与数据精度问题，再以 **7 大主标签 + 3 大非模态持久化抽屉 + 5 大同步环境表面 + SANROKstudio 纸墨 8 态主题 + 零黑话双语域体系** 交付面向 Antigravity 原生多智能体场景的可观测性工作台。

---

### 1.2 硬性发布验收指标（North-Star SLAs）

| 指标维度 | `v1.18.4` 现网实测基线 | `v2.0.0 / v2.1` 硬性发布门槛（待执行开发门禁 / Planned Gate） |
| --- | --- | --- |
| **`state-v1.json` 体积与并发锁** | `24.9 MB`–`27.33 MB`（`global.*` `8.96 MB` + 工作区重复拷贝 + `44` 次 `ELOCKTIMEOUT`） | 刷盘前 UTF-8 编码硬上限 **`<= 1,500,000 B`（`<= 1.5 MB`，常态 `~350–600 KB`）**，**`0` 次 `ELOCKTIMEOUT`**，保持 `"version": 1` 与冒号分隔锁头前缀兼容 `v1.18.4` 无崩溃降级与并存 |
| **历史会话迁移无损度与零正文落盘** | 固定上限截断风险；旧序列化器残留 40–80 字提示词/检查点正文与 URL 凭据 | `telemetry-v2/conversations/<encodedId>.g<gen>.json`（无损 UTF-16 ID 哈希编码 + 不可变代数分片：**全平台［POSIX `darwin`/`linux` 与 Windows `win32` 一致］跨 `>= 2` 次已提交检查点［`>= 60,000 ms`］轮转保留 `telemetry-v2/manifest.prev.json` 并钉选 `retainedManifestRoots` `.g<prevGen>.json` 分片**，仅底层刷盘原语按平台分流——POSIX 执行 `rename` 前 `fsync(fileFd)` + `rename` 后目录描述符 `fsync(<appSupportDir>)`，`win32` 执行 `rename` 前文件 `FlushFileBuffers`［`handle.sync()`］；未瘦身 `state-v1.json` 恢复回退**严格仅限首次 `G0 -> G1` 迁移提交**［`manifest.prev.json` 生成前］，全平台每代均须有完整独立的同代脱敏恢复镜像（独立保存全部内容，不能共用主分片或其硬链接）。主根与镜像各自校验，并将代号与双摘要的提交高水位持久化后才可 ACK 或首次瘦身。恢复最新已确认代，双损坏时报不可恢复，不能用前一代代替已确认增量）**100% 无损保留 `435+` 会话及 `>120` 次调用**；所有落盘状态、解压后的 `v1-rollback.json.gz` 与 Memento **原始提示词/思考/工具正文 = `0` 字节** |
| **IDE `context.globalState` 体积** | `5.52 MB` / 每 10 秒 IPC 刷盘 | 鉴于升级前已加载进内存的 `v1.18.4` 扩展宿主无 `v2` 心跳且在获取 `state-v1.json.lock` 前先写 `globalState`（`src/durable-state.ts:3688`），而 VS Code `Memento.update(key, undefined)` 无原子 CAS：**所有在线运行中的 `v2` IDE 扩展宿主一律保持 `'deferred_coexistence'`**（停止写入膨胀键并由 `MEMENTO_FALLBACK_ALLOWLIST` 双向门控自身读写，**绝不在进程内在线调用 `Memento.update(key, undefined)`**）；按作用域精确匹配扩展命名空间行，只移除已迁移且摘要复核一致的已知遥测属性并更新原行（保留偏好、未知属性和其他行；不得整行删除或模糊匹配）；对精确扩展命名空间行的 **`COALESCE(SUM(length(CAST(value AS BLOB))), 0) <= 65536`（`<= 64 KiB`）** `ItemTable` 门禁**严格仅在离线零宿主 CLI/安装器维护通道（核实零活跃 IDE 扩展宿主/`state.vscdb` 写入进程且零已安装 `< 2.0.0` `v1` 扩展后，同时持有 `state.vscdb` 独占 SQLite `BEGIN IMMEDIATE` 写锁与 `state-v1.json.lock`）中执行** |
| **常驻稳态资源（空闲 / 最小化）** | Sidecar `644–840 MB` / IDE `772–920 MB`；CPU 峰值 `70.9%` | Sidecar RSS **`<= 180 MB`**（IDE 扩展宿主插件可归因增量 **`<= +60 MB`**），单核归一化空闲/最小化 CPU **`<= 2%`** |
| **产物体积硬上限（零外部 npm 运行时依赖）** | 本地发布产物实测基线：VSIX `623,628 B`（`609.0 KiB`，原始 `1,699,331 B`）；App ZIP `633,875 B`（`619.0 KiB`） | **IDE VSIX 压缩 `<= 696,320 B`（`680.0 KiB` / PR 软门禁 `650.0 KiB`）、原始未压缩总和 `<= 1,887,436 B`（`1.80 MiB`）**；**App Sidecar ZIP 压缩 `<= 713,031 B`（`0.68 MiB = 696.3 KiB` / PR 软门禁 `660.0 KiB`）** |
| **请求时间戳与工具名覆盖率** | `createdAt` `15.5%–17.7%`；`toolNames` `0%` | 存在本地可扫描无歧义 `transcript` 日志的会话经 GM + 流式融合后覆盖率 **`>= 99%`**（单会话最多保留 `256` 个工具名） |
| **Gemini 4 误报“5m 缓存过期”率** | `5–10m` 误报 `85.3%`；`30–60m` 误报 `74.2%` | **`0%`**（分供应商实证缓存状态机） |
| **8 态无障碍对比度与离线自包含** | 仅 4 主题（暗/亮/高对比），无纸墨与正交纹理 | `Paper / Ink / Light / Dark` × `色觉友好纹理` 共 8 态基线色板 `1,392 / 1,392` 项断言已通过（正文阈值 `< 24px` 常规 / `< 56/3 px`［`14pt ≈ 18.67px`］粗体 `>= 4.5:1`），且全部可触达组件交互态（含 `Ink` 选中行 `.hanko-alert >= 4.5:1`、方格/线框/刻线与 SVG 纹理描边对底色 `>= 3.0:1`）通过 DOM 对比度待执行门禁（保留 `hc-dark`/`hc-light`）；双原型 HTML **零外部 CDN** |
| **`AGENTS.md` 与被动安全边界违规数** | `0` | **`0`**（5 套新增专项测试套件执行产出报告后，由后置 `node scripts/verify-v2-gate-manifest.mjs [NEW v2.1]` Fail-Closed 校验） |

---

### 1.3 会话 `64f6c77f` 用户需求与 `/grill-me` 决策 100% 闭环索引

| 决策源 | 用户拍板结论摘要 | 本 PRD 规范落地章节 |
| --- | --- | --- |
| **`Q1`（主导航）** | 升级为 **7 大主标签** + 顶栏 `ⓘ 关于`；`360px` `AUX_PANE` 自动折叠为紧凑图标 + 短标签（零水平溢出、零 `1..7` 数字前缀），完整兼容全部旧路由与锚点 | **§5.1** |
| **`Q2`（配额独立页）** | `会话 / 用量与费用 / 配额` 三页分离；全局默认 **`剩余优先 (Left)`** 同步各 GUI 表面；双色光晕 `.q-elapsed` 时间竖线、`Pace ±%` 死区、匀速线 + Active/EWMA OLS 耗尽预测、`卡片 ↔ 周期对齐表`、真实字符串隐私打码 | **§2.3, §5.7, §5.8, §6** |
| **`Q3`（上下文一等工作区）** | 独立 `上下文` 页：诚实标注 `精确`（RPC 总量/空闲）vs `估算 (真值总和对齐)`（混合字节权重分区）；二级嵌套 `面积图 (share^0.35)` ↔ **恒定 `400` 格 Hamilton 方格图**；4 维健康环、`~N 轮` 预测、**模型上限感知省空间模拟器**、可搜索全量条目表 + 零落盘无条件脱敏 `ctxtext` 原文抽屉与瘦身定位跳转 | **§2.4, §5.6** |
| **`Q4`（请求虚拟化与瀑布）** | `>= 2,500` 行虚拟化账本 + `transcript` 融合；7 指标（含第 6 项 `空间增量` 与第 7 项 `缓存复用%`）`柱状图 ↔ 单调折线图`（非加性中位数底柱 + 形状刻标）；默认折叠 `每次发送内容占比`；`272px` Top-7 联动榜、借用筛选、安全 CSV 导出、窄屏渐进折列；**非模态持久化 5 段原生耗时瀑布抽屉**（不重叠计时 + 第 `k` 轮深链） | **§5.2, §5.4** |
| **`Q5`（会话树与习惯洞察）** | `会话列表树 ↔ 习惯洞察 (Activity Bento)`；5 源统一 Swarm 拓扑（3 级 WAL 感知 `conversation_summaries.parent_conversation_id` + 清单 + `topology-edges.json`）；`含并行助手合计 ↔ 仅当前对话`（累加去重计费 Token/花费并保留已终止 Worker，单窗口上下文 `%` 永不相加）；可点击阶梯火花线精确定位第 `k` 轮并打开非模态轮次轨迹抽屉 | **§3, §5.5** |
| **`Q6`（5 大同步环境表面）** | 单一 `ProjectedSessionObservation` 同步驱动 4 大 GUI 环境表面（右上角浮条保留 Claude 双池与 5 标签 Popover/TTFT 火花线；原生 **`28×28px`** 输入框双层环保证中心数字严格 **`>= 9px`** + 向上悬浮卡；IDE 状态栏编码 `showDetails` + 硬编码 Hex Base64 SVG `<= 3,200` 字符 + 7 标签深链；无 CDP `#nativeHudHost` 保留速度/TTFT/微抽屉）+ 纯 stdin 隔离与 CJK 2 列宽截断的 `agy-statusline.mjs` | **§5.2, §6.1–6.5** |
| **`Q7`（实证缓存与 Phase-0）** | 分供应商实证缓存引擎（Gemini 隐式 LRU vs Claude `~5m/1h`，严格分离复用率、前缀保留率与净省费率）+ Phase-0 `telemetry-v2/` 分片、`state-v1.json <= 1.5 MB`（`version: 1`）、`globalState <= 64 KB`、产物硬预算 | **§3, §4** |
| **`Refinement Q1`（石墨与矿物色）** | 石墨静谧骨架（健康 `< 65%` 上下文与 `5h`/`7d` 配额条统一石墨同色，`65%` 琥珀 / `85%` 陶红朱印）+ 低饱和矿物 9 色阶（`--c2` 松针绿 `skills`、`--c3` 暖沙赭 `rules`、柱宽 `<= 30 CSS px`、`>= 1 CSS px` 净空柱缝、`0.15` [`15%`] 折线平铺柔洗、默认折叠载荷胶囊） | **§7.1, §7.2** |
| **`Refinement Q2`（SANROK 纸墨）** | SANROKstudio `宣纸 Paper (#EDEAE4)` + `松烟 Ink (#1F2829)` + 实时 `matchMedia` 自动配对 + 正交 `色觉友好纹理`；纸墨全站（含抽屉/浮层/悬停块）`box-shadow: none`、统一 `1px` 极细线、零毛玻璃/渐变、同极性 `260ms linear` / 跨极性原子切换、`8+2` 套 SVG `<pattern>` 全图表覆盖、`1px` `●`/`○` 导轨与矩形朱印 `#A64336` | **§7.1, §7.2** |
| **`Refinement Q3`（通俗直白优先）** | `通俗直白 (plain) ↔ 开发者术语 (technical)` × `auto / zh / en / both`；`zh-CN` 通俗模式速率单位严格定为 **`词元/秒`**（技术模式与英文为 **`tok/s`**，禁用 `字/秒`）；6 大数据页结论先行横幅**每页必配可点击一键 CTA**；支持悬停+聚焦+点击钉选的双语底栏 `?` 双层解释卡；56 键统一词典与扩展 `PlainCopyLint` | **§7.3, §7.4** |

---

## 2. 技术安全边界、隐私脱敏与诚实数据溯源契约

### 2.1 工程安全定位（严守 `AGENTS.md` 与被动只读边界）
Magpie 面向自备 API Key（BYOK）的终端 Agent，通过本地 HTTP 反向代理重写 `ANTHROPIC_BASE_URL` / `OPENAI_BASE_URL` 截获线级请求体、HTTP 头与隐藏系统提示词。而 **Antigravity** 使用 **Google 账号 OAuth / 订阅会话** 经由官方签名宿主 `language_server` / `agy --hub` 直连后端。任何本地 MITM 代理、OAuth 令牌提取重放、宿主二进制/`app.asar` 修改或强杀宿主进程均违背 `AGENTS.md` 安全契约并带来账号与稳定性风险。

> **合规表述准则：** 所有产品界面、文档与 `ⓘ 关于` 面板均客观陈述本插件严格遵守 `AGENTS.md` 5 条安全边界与下文被动/本地只读技术约束，**不做越权的法律“100% 官方 ToS 认证”绝对化宣称**。

---

### 2.2 分级技术边界矩阵（GREEN / YELLOW / RED）

| 级别 | 机制 / 能力 | 状态 | 强制技术边界与安全要求 |
| --- | --- | --- | --- |
| **GREEN（官方接口与分片存储）** | 官方 Sidecar SDK（`AUX_PANE`、`SIDEBAR`、`events/*.json`）、VS Code/IDE 官方 API（`StatusBarItem`、`WebviewPanel`、`globalStorageUri`）、官方 `agy usage --json`、纯 stdin `agy-statusline.mjs`、`telemetry-v2/` 本地分片存储 | **核心允许** | 严守 `AGENTS.md` 全部 5 条红线；`state-v1.json` 保持 `"version": 1` 且 `<= 1,500,000 B`；`MEMENTO_FALLBACK_ALLOWLIST` 同时门控 Memento 读与写（`<= 64 KB`）。 |
| **GREEN（本地磁盘零副作用只读融合）** | 只读读取 `brain/<id>/.system_generated/logs/{transcript,transcript_full}.jsonl`、`.system_generated/swarm/{swarm,members}.json`、`subagents/*.json`、`conversation_summaries.db`、`~/.gemini/{config/,}{GEMINI,AGENTS}.md`、工作区 `AGENTS.md`、`SKILL.md` frontmatter、`mcp_config.json` 元数据 | **核心允许（严格脱敏与安全快照约束）** | 1. **SQLite 三级 WAL 感知只读打开（非可写前置校验 + `EROFS` 零原生直开 + 瞬态副本一致性校验且严格隔离于 `telemetry-v2/**` 之外）：** 先查询 `sqlite_master` 与列元数据，固定投影纯元数据列（不读取自由文本 `title`，用无歧义嵌套 Map 去重父子边）；**Tier 1（实时原生 `{ readOnly: true }`）**仅限 Node `>= 22.5` 且打开前 `stat`/`access` 同时确认 **`.db`、`.db-wal`、`.db-shm` 三者均已存在可读、`.db` / `.db-shm` / 父目录对当前进程均不可写（拒绝可写 `-shm` 或目录写权限）、且底层文件系统非 `EROFS`** 时，以 `DatabaseSync(dbPath, { readOnly: true })` + `PRAGMA query_only = ON; PRAGMA busy_timeout = 250;` 在 `BEGIN DEFERRED` 只读事务内读取实时 `.db-wal`（**凡 `.db`/`.db-shm`/父目录任一可写、缺失 `-shm` 或处于任何 `EROFS` 实时路径时，执行零次实时原生 `DatabaseSync` 打开，一律直接转入 Tier 3！**）；**Tier 2（`?mode=ro&immutable=1` URI，兼容 `\\server\share` 与 `//localhost/share` 生成 4 斜杠 `file:////...`）严格仅限扩展自有的已封存静态只读快照副本，绝不对任何宿主实时数据库路径使用（即便当前挂载点报 `EROFS` 亦禁止！）**；**Tier 3（位于 `telemetry-v2/**` 之外的私有 `0o700` 一致性瞬态快照副本）**将 `.db`（及存在的 `-wal`）流式拷贝至 **`<appSupportDir>/ephemeral-sqlite-tmp/<runUuid>/`**（`0o700` 权限，**严格位于 `<appSupportDir>/telemetry-v2/**` 之外，确保 `telemetry-v2/**` 在任意时刻均保持 `0` 条原始 SQLite `title` 行！**），**只接收可证来自同一只读事务、已封存的一致快照或可信原子文件系统快照。`(size, mtimeMs)` 与 `integrity_check` 仅能否决、不能证明 `.db` 与 WAL 来自同一已提交快照。缺少可信一致性边界时不读取/采用该副本，标记 `degraded`，改用本地 ConnectRPC/JSON；即使有边界，文件状态变动也必须否决（最多有界重试 `2` 次）**，只读打开查询后在 `finally` 中同步 `unlink` 销毁，并在启动时清扫 `> 60s` 陈旧孤儿目录（拷贝或引擎异常时平滑降级至 ConnectRPC/JSON 融合）。<br>2. **符号链接与路径沙箱：** `transcript` 强制校验 `brainRoot` 目录包含；已安装技能按宿主优先级规范 `slug + realpath` 去重（允许用户技能根目录下 `<= 256 KB` 常规 `.md` 符号链接，防止 `35` 个常见软链技能被误拒或双计）。<br>3. **零正文持久化：** 所有落盘分片仅允许白名单数值/枚举元数据，严禁落盘原始提示词、思考、命令详情、检查点正文或 URL 凭据。 |
| **YELLOW（仅本地回环 ConnectRPC）** | 仅连接 `127.0.0.1` 本地 `hub_<port>.json` 的 `language_server` / `agy --hub` ConnectRPC（`GetUserStatus`、`GetAvailableModels`、`GetAllCascadeTrajectories`、`GetCascadeTrajectoryGeneratorMetadata`、`GetCascadeTrajectorySteps`） | **允许（跨进程去重 + 空闲退避 + 熔断）** | 绝不直连 Google 云端；跨进程基于**跨进程一致的已验证账号/后端指纹**（绝不用各进程各自初始化的本地 `backendEpoch`）与栅栏租约文件协调 `< 45s` `GetUserStatus` 与 `agy usage` 新鲜度（绝不落盘 CSRF Token）；**App Sidecar `30s` 无活跃面板/浮层客户端租约时自动退避**（`GetUserStatus >= 180s`、轨迹扫描 `>= 60s`）；**IDE 窗口最小化/失焦时全链路退避**（`GetUserStatus >= 120s`、轨迹扫描 `>= 60s`）；基于结构化错误分类熔断隔离超大/超时单会话，消除无变更 10s 重复日志。 |
| **YELLOW（默认关闭的零魔改 CDP 悬浮层）** | 用户显式开启的零魔改 CDP Shadow DOM 悬浮层（`#acm-cdp-topbar-host` + `#acm-cdp-composer-host`）及跨平台外部独立启动器 | **允许（默认 OFF + 统一正向白名单）** | 零修改 `Antigravity.app` / `app.asar`；全套文档与代码统一锁定 `CdpWebSocketClient.send()` **唯一正向 CDP 方法白名单 `ALLOWED_CDP_METHODS = new Set(['Runtime.evaluate', 'Page.enable'])`**（`Runtime.evaluate` 仅用于 Shadow DOM 纯 DOM 渲染，`Page.enable` 仅用于 `src/app/cdp-injector.ts:1988` 页面重载导航生命周期重注入信号；任何白名单外方法——含全部 `Network.*`、`Fetch.*`、`Storage.*`、`DOMStorage.*`、`IndexedDB.*`、`Cookies.*`、`Page.captureScreenshot`、`Input.*`、`Debugger.*`——在写入 WebSocket 前一律同步抛出 `ECDPFORBIDDENMETHOD`）；Trusted Types 纯 DOM API（禁用 `innerHTML`/`eval`）；每个 Shadow DOM `<svg>` 内联自身所需 `<defs><pattern>` 以防宿主 `<base href>` 破坏 `url(#...)`；导入跨机配置备份时**强制剥离全部本机 CDP 授权与悬浮配置键族（`appTopBarEnabled`、`appComposerRingEnabled`、`cdpOverlay*`、`cdpTopBarDensity`）**，必须本机显式二次确认开启；macOS 独立伴侣启动器（精确匹配 `com.google.Antigravity`）保留前台确认弹窗且默认按钮为 **`取消 (Cancel)`**；**核心 7 标签与 `#nativeHudHost` 零 CDP 100% 可用**。 |
| **RED（绝对禁止红线）** | 架设本地 HTTP/HTTPS MITM 拦截代理、篡改进程代理环境变量、改写模型 `BASE_URL` 或注入 `NODE_EXTRA_CA_CERTS` 截获 LLM 流量（注：仅白名单 GitHub Release 更新器 `src/app/plugin-updater.ts:198` 与安装器 `install-app-plugin-entry.ts:611` 只读遵循用户已配置的出站 `HTTPS_PROXY`/`https_proxy`、`ALL_PROXY`/`all_proxy` 与 `NO_PROXY`/`no_proxy` 端到端 TLS 隧道访问官方 GitHub 域名属于合法支持能力）；提取/重放 Google OAuth Token 或轮询未公开云端 API；修改/重签名 `app.asar` / `Info.plist` / `language_server` / `agy`；终止正在运行的宿主 Antigravity App/IDE（测试套件仅可清理由测试自身拉起的隔离临时独立子进程句柄）；调用 `ALLOWED_CDP_METHODS` 之外的 CDP 方法；监听 `0.0.0.0`；将原始对话正文写入磁盘、回滚包或 Memento | **绝对禁止** | 由待执行门禁（Planned Gate：`tests/tos-compliance-guards.test.ts` 执行后经 `scripts/verify-v2-gate-manifest.mjs` Fail-Closed 核验，详见 `TEST_TOS_CROSSPLATFORM_PLAN.md`）静态与运行时双重阻断。 |

---

### 2.3 无条件凭据脱敏与真实字符串隐私打码契约（Zero-Blur & Unconditional Scrubbing）

1. **100% 无条件有状态跨块高危凭据与密钥脱敏（不受 `privacyMasked` 开关影响）：**
   - 无论用户是否开启「截图隐私打码」，所有内存流式预览（`ctxtext` 正文分片**与检视器条目 `title`/头部/参数/环境变量元数据路径**）、日志、快照、复制文本与导出文件必须**在分页切片或写入 DOM 前统一运行带跨块状态传递的流式凭据脱敏器**（对跨块未闭合可疑凭据跨度先行抑制缓存，且**绝不因字符串内已含既有脱敏占位符如 `[REDACTED_SECRET]` / `[已打码]` 而短路跳过或泄露占位符后的未闭合无引号尾部凭据**，脱敏完成后再按真实续接游标分页，彻底杜绝跨 `64 KB` / `512 KB` 边界劈裂泄密），**无条件**对以下全部高危类别执行实时替换：`Bearer` 令牌、各类 API Key（`sk-*`、`AIza*`、`ya29.*`、`1//*`、`rt_*`、`ghp_*`、`github_pat_*`、`xox[baprs]-*`、`AKIA*` 等）、**OAuth 刷新与会话令牌（`refresh_token` / `access_token` / `id_token` / `client_secret`）**、**敏感结构化 JSON / YAML 键值字段（含独立 `"key"`、`"token"`、`"dsn"`、多行 YAML 块标量 `key: |\n  secret`、行尾/EOF 未闭合引号值，以及匹配 `/(?:^|[_.-])(?:key|api[_-]?key|token|secret|password|passwd|pwd|cookie|session|credential|private(?:[_-]?key)?|authorization|auth|client[_-]?secret|refresh[_-]?token|access[_-]?token|id[_-]?token|dsn|connection[_-]?string)$/i` 的键值）**、**字面量 `ENV=` / `KEY=VALUE` 环境变量、dotenv 与 `--api-key=` CLI 参数赋值语句**、PEM 私钥块、以及 Git/HTTP URL `username:password` 与敏感查询参数；同时 `inspectContextItem` 的 `inspectRef` 必须绑定来自可信传输上下文的已验证会话主体身份（`principalId`）与单窗口能力句柄（`boundWindowId`）（IDE 走宿主直连 IPC，Sidecar SDK 缺省身份时 Fail-Closed 拒绝）及目标文件 `(inode, mtimeMs, recordOffset)` 代数。
   - **`mcp_config.json` 原文阻断规则（统一 6 字段结构化摘要）：** `mcp_config.json` 含本地明文 API Key 且从不原样发送给大模型；`ctxtext` 检视器**严禁流式读取或展示 `mcp_config.json` 原始文本或环境变量值**，全套文档与原型统一仅返回脱敏后的 **6 字段结构化元数据摘要**（`{ serverName, transport, enabled, commandBasename, argCount, envKeyNames[] }`，所有值恒为 `[REDACTED]`）。
2. **Phase-0 历史遗留明文与跨账号错误彻底清扫（对齐真实 `v1.18.4` DTO 字段名）：**
   - 将所有持久化写入器由黑名单/对象展开改为**严格元数据白名单投影**，并在 v2 迁移时一次性清洗真实 `v1.18.4` 序列化字段：**对缺失 `stepFingerprint` 的历史 `ActivityTracker` 事件，必须在剥离 `userInput` / `fullUserInput` / `detail` / `aiResponse` / `fullAiResponse` 原始文本之前先调用 `buildActivityStepFingerprint(rawEvent)`（`[NEW v2.1]`，`src/activity/helpers.ts:154` 的现有函数是 `buildLegacyStepEventIdentity`）计算脱敏单向指纹 `stepFingerprint`**。必须保留原 `source`；真实 v1 仅在 `source === 'step'` 分支读取 `stepFingerprint`（`src/activity/tracker.ts:659`），不得把缺省或 `estimated` 的来源改作 `step`。对脱敏、恢复、重放后的事件身份/条数及核算逐一比对，出现未能区分的旧事件时拒绝发布迁移，不瘦身、不覆盖原始数据。，随后剥离全部原始文本字段（`src/activity/tracker.ts:542`），并完整保留 `src/activity/tracker.ts:660,1065,1563` 与 `src/activity-panel.ts:4983-4985` 恢复去重及缓存/额度核算必需的脱敏身份与独立数值字段（`cascadeId`、`source`、`stepIndex`、**`stepFingerprint`**［绝不简写为裸 `fingerprint`］、`gmInputTokens`、`gmOutputTokens`、`thinkingTokens`、`gmResponseTokens`、**独立拆分的 `gmCacheReadTokens` 与 `gmCacheCreationTokens`**［绝不合并为单一 `cachedTokens`！］、**`gmCredits`**、`gmContextTokensUsed`、`gmExecutionId`、`gmTTFT`、`gmStreamingDuration`、`gmRetries`、`estimatedCount`、`estimatedResolved`）；清洗 `GMTracker` 会话摘要中的 **`checkpointSummaries`**（保留 v1 兼容结构 `{ checkpointNumber, stepIndex, tokens, fullText: "" }`）与 **`systemContextItems`**（保留 `{ type, stepIndex, label, tokens, fullText: "" }`，`src/gm/tracker.ts:1113`，彻底清空 `fullText`）；在采集入口剥离 **`ContextUsage.gitOriginUrl`**（`src/tracker.ts:386`）中的账号密码与查询令牌；将跨账号共享的 `__shared__` 自由文本报错替换为按账号隔离的结构化 `errorCode` + 计数；App Sidecar 为每个宿主新开窗口签发单次 `60s` 启动随机数（`nonceId -> verifiedPrincipalId`，经 `POST /api/session/exchange` 原子销毁换取绑定 `boundWindowId` 的会话，无有效宿主随机数的裸浏览器标签一律 `403` 拒绝），`sidecar-runtime.ts:5656` 快照缓存键显式纳入 `(effectiveRepresentation, includeTabs, privacyMasked, principalId, windowId)`，当 `privacyMasked === true` 时保留 `snapshot.tabs` 顶层键骨架（兼容 `host-bridge.ts:964`）并确保全部输出不含任何未脱敏会话标题或提示词。
3. **真实 DOM 字符串替换与已打开视图即时失效重绘（严禁可逆 CSS `filter: blur(4px)`）：**
   - 开启 GUI `privacyMasked`（「截图隐私打码」）后，必须在 **渲染进 DOM 之前、写入剪贴板之前、生成导出文件之前** 完成真实字符串替换（使用统一词典槽位 `privacy.maskedToken`：`[已打码]` / `[Masked]`，以及确定性编号 `Account 1`、`Session #1`、`<workspace>/...`），同步覆盖 **全部 7 大主标签、全部 4 大 GUI 常驻环境表面（Surface A1–A4）、全部 3 大滑出抽屉及设置备份导入预览抽屉（含可编辑 JSON / 导入前 Before / 导入后 After 对比视图）、顶部全局会话选择器与全局规则路径选择器（`<option>` 显示文本与 `value` 句柄均采用不透明索引句柄，不得暴露原始会话标题、`cascadeId` 或原始磁盘路径）、隐藏或展开中的 `#nativeHudBar` 微抽屉、本地工作区/文件路径、`/context` 与交接包复制文本、以及 Markdown/CSV/JSON 导出**（注：Surface A5 `agy-statusline.mjs` 为独立按次纯 stdin CLI 进程，由其自身 `--privacy-mask` 参数与输入流控制并同步脱敏 stdin 工作区路径，不与 GUI 跨进程耦合）。**严禁使用任何可通过浏览器 DevTools 轻易还原明文的 CSS `filter: blur(4px)` 伪打码！**
4. **打码切换即时失效（Live Mask-Transition Invalidation）、抽屉内存销毁与全角/空白前缀 CSV 公式防护：**
   - 当切换开启 `privacyMasked`（触发 `purgeRevealedPrivacyData()`）、关闭抽屉、或切换会话/账号时：立即通过 `AbortController` 中止在途 `ctxtext` 请求并递增代数计数器，**同步清空或以脱敏后数据源即时重绘所有已打开的视图、激活筛选条（如 `#clearLentFilterBtn` 与内部筛选状态必须仅存储不透明会话/助手句柄并按当前 `privacyMasked` 状态实时派生标签，严禁缓存打码前的原始会话标题或原始 ID！）与缓存节点**（包括已打开的 `#acmPersistentDrawerRoot` 请求瀑布/轮次轨迹/CSV 导出预览/备份导入 JSON 对比抽屉、已收起的 `#nativeHudBar` 微抽屉 DOM 节点及 `#globalSessionPicker`/规则路径选择器选项，严禁残留切换前的未打码快照文本！）；`vscode.setState()` 与 `sessionStorage` 仅允许保存不透明游标 `{ activeDrawer, inspectRef, page }`，**绝不存入任何 `textChunk` 或原文片段**；JSONL 流式解析异常仅记录 `{ cascadeId, lineNo, byteLen }`，**绝不打印可能夹带原始提示词片段的 V8 `SyntaxError.message`**。
   - 所有 CSV 导出（`请求` 全量过滤集导出与 `用量与费用` 报表导出）统一共用同一公式注入判定函数 `escapeCsvCell`：同时检查原始字符串以及剥离全部前导空白、控制字符与零宽字符（覆盖 JS Unicode `\s`、`U+0085` NEL、`U+3000` 全角空格、C0/C1 控制符 `\u0000-\u0020\u007F-\u00A0` 及零宽字符 `\u2000-\u200F\u2028-\u202F\uFEFF`）后的字符串，凡首字符属于半角或全角公式/管道/换行引导符 `[=+\-@|\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]`（`= + - @ | \t \r \n ＝ ＋ － ＠`）的单元格一律在双引号内强制前置单引号 `'`。

---

### 2.4 诚实数据溯源徽章规范（Truthful `DataProvenance` Contract）
在 `上下文`、`概览` 与 `请求` 模块中，所有指标严格绑定四值联合类型 **`DataProvenance = 'exact' | 'step_estimated' | 'reconciled_estimate' | 'unavailable'`**（对齐 `ARCHITECTURE_DEV_SPEC.md` §3.1 与 `src/gm/parser.ts:1166`），**严禁将步级估算或启发式字节/BPT 权重换算出的分区 Token 伪标为 `精确 (Exact)`，也严禁把精确空闲容量误标为估算**：
- **`精确` (`Exact`，`'exact'` / `ctx.prov.exact`)**：
  1. 直接来自宿主 ConnectRPC 线级真值（非 `estimatedTokensUsed` 回退步估算值——分子 `usedTokensProvenance` 与上限 `limitTokensProvenance` 独立维护，缺失时保持 `null` / `'unavailable'` 而绝不强转为 `0`，若分子源自步级估算则如实归为估算态 `'step_estimated'`）：**线级真值已用上下文 `usedTokens`、窗口容量上限 `limitTokens`、以及两者同为 `'exact'` 时的对应剩余可用空间 `freeTokens`**、单次请求 `uncachedInput` / `outputTokens` / `thinkingTokens` / `cacheReadTokens`、线级 `ttftMs` 与流式总耗时 `totalStreamingMs`、`CHECKPOINT` 事件边界；
  2. 本地规则/技能文件在磁盘上的**精确 UTF-8 文件字节数**（单独显示为如 `11.5 KB 精确文件字节`，与估算 Token 数明确区分）；
  3. 仅当未来宿主在 Priority-1 直接返回非负、互不重叠且完整覆盖全部已用量的服务端 `tokenBreakdownGroups` 时，对应分区 Token 方可标为 `精确`。
- **`步级估算` (`Step-Estimated`，`'step_estimated'`)**：当宿主未返回线级精确总锚而由检查点/步级回退估算器（如 `src/gm/parser.ts:1166` `estimatedTokensUsed`）提供步级上下文估算值时，诚实标记为 `'step_estimated'`（渲染估算标识 `~`，同时使依赖精确差值的 `freeTokens` 同步标为非 `'exact'` 估算态）。
- **`估算 (真值总和对齐)` (`Estimated (Reconciled to Exact Total)`，`ctx.prov.reconciled`)**：
  - 在当前无代理 Priority-2 混合融合模式下，全部 **7 个已用语义分区（`chat`、`skills`、`rules`、`tool_results`、`tool_calls`、`system`、`thinking`）** 的 Token 数均通过首轮静态基线钳位 + 自适应混合字符权重 + Hamilton 最大余数法精确对齐至 `sum(7 个已用分区) === T_used_exact`，因此界面统一诚实标注 **`估算 (真值总和对齐)`**（开发者模式：`~估算 (字节权重锚定总和)`）；
  - 5 段耗时瀑布中按思考 Token 占比拆分的 **段 3 `思考推演 (~估)`**、**段 4 `正文生成 (~估)`**（满足 `段 3 + 段 4 === totalStreamingMs`）以及未插桩轮间差值 **段 5 `工具执行间隔 (~估)`** 同样显式标注 `~估`。
- **`不可用` (`—`，`'unavailable'`)**：无 MITM 代理条件下本地 RPC 未提供的 HTTP 响应头、隐藏系统提示词明文或底层网关排队分段，统一干净显示 `—` 或自动折叠，绝不为获取它们引入代理。

---

## 3. Phase-0 基础架构与存储重构需求（先修根基，再建 v2 视图）

在合入任何 v2 新图表或悬浮组件前，必须完成以下 **Phase-0** 基础架构改造并通过硬门禁验收：

| 编号 | 级别 | 现网缺陷根因（经跨模型代码与实机审计核实） | v2.0 / v2.1 必须交付的修复结果与工程契约 |
| --- | --- | --- | --- |
| **P0-1** | **P0** | `state-v1.json` 达 `24.9–27.33 MB`：不仅 `workspaces[*].gmConversations` 重复拷贝，`global.*` 单块亦占 **`8.96 MB`**；若改为 `version: 2` 会导致 `v1.18.4` 报 `EINVALIDSTATE` 崩溃并在双版本并存时引发每 5 秒 `25 MB` 覆写拉锯战；若改为单文件 `400×120` 上限则会丢失 `435+` 会话中的 `35+` 个并产生 `36 MB` 重写风暴；死 `/tmp` 桶与 `.lock.init` 孤儿锁导致 `44` 次 `ELOCKTIMEOUT` | 1. **向后兼容 `version: 1` 信封与全平台前代清单根 + 跨平台掉电安全不可变代数分片：** 外层 `state-v1.json` 与内层 `MonitorStoreState`（保留真实字段名 `snapshots`、`lastSeenAt`、`customModelPricing`，兼容缺省 `lastSeenAt` 的旧记录）严格维持 `"version": 1`，将 v2 元数据存入 `global.v2StorageMeta`（`epoch: 2`、`manifestGeneration`、**`lastWriterFence`**、`writerHeartbeats`、`prunedWorkspaceTombstones`）。将 **全部 6 个重型 `global.*` 存储 + `workspaces[*].gmConversations`** 迁入 `<appSupportDir>/telemetry-v2/`：**全平台（POSIX `darwin`/`linux` 与 Windows `win32` 一致）均跨至少 `2` 次已提交检查点（`>= 60,000 ms`）轮转保留 `telemetry-v2/manifest.prev.json` 并钉选 `retainedManifestRoots` 前代分片 `.g<prevGen>.json`**，仅底层持久刷盘原语按平台分流——**POSIX（`darwin`/`linux`）在 `rename` 前执行 `fsync(fileFd)` 并在 `rename` 后对 `<appSupportDir>`（及更新子目录）执行目录描述符 `fsync()`，Windows（`win32`）在 `rename` 前执行文件 `FlushFileBuffers`（`handle.sync()`）；未瘦身 `state-v1.json` 恢复回退严格仅限首次 `G0 -> G1` 迁移提交（`manifest.prev.json` 尚未存在前），全平台每代均须有完整独立的同代脱敏恢复镜像（独立保存全部内容，不能共用主分片或其硬链接）。主根与镜像各自校验，并将代号与双摘要的提交高水位持久化后才可 ACK 或首次瘦身。恢复最新已确认代，双损坏时报不可恢复，不能用前一代代替已确认增量；保留的前代清单不独自覆盖本代 ACK**；分片包含 `manifest.json`（两阶段原子提交清单）、`conversations-index.json`（每页 **`2,500`** 会话轻量分页索引，全量 `435+` 会话零截断）、**`conversations/<encodedId>.g<gen>.json`（基于无损 UTF-16 码元序列哈希的防碰撞编码 + 不可变代数寻址分片；可达性 GC 始终保留最近 `2` 代已提交清单分片，且仅在新 `manifest.json` 及其全部引用分片摘要重校验持久化后才对旧代起算 `retiredAtMs >= 60,000 ms` 最小存活期并支持读端跨代重试，确保并发读者绝不遇 `ENOENT`）**、**`gm-accounting.json`（完整版本化恢复 `src/gm/tracker.ts:2580,2598` 的 `ledgerPositions`、`ledgerCallIdentities`、`needsStartupBaseline`、`pendingStartupBaselines` 等真实账本字段，重启首轮轮询零重复计费）**、`daily-archive/YYYY-MM.json` + `daily-ledger-active.json`（午夜归档确认 `receipt.committed === true` 后方可重置游标）、**`activity-recent.json`（在剥离原始文本前先经 `buildActivityStepFingerprint(rawEvent)` 计算补齐 `stepFingerprint`，保留 `windowOutsideAttribution` 及 `cascadeId`、`source`、`stepIndex`、`stepFingerprint`、独立 `gmCacheReadTokens` / `gmCacheCreationTokens` / `gmCredits`、`gmInputTokens`、`gmOutputTokens`、`thinkingTokens`、`gmResponseTokens`、`gmContextTokensUsed`、`gmExecutionId`、`gmTTFT`、`gmStreamingDuration`、`gmRetries`、`estimatedCount`、`estimatedResolved` 的纯数值脱敏事件投影，剥离全部原始文本字段）**、`quota-history.json`、`topology-edges.json`、`transcript-meta-cache.json`。<br>2. **硬字节上限、脱敏回滚包与双版本和平并存：** 刷盘前强制校验 `state-v1.json <= 1,500,000 B`（常态 `~350–600 KB`，`25/ws × 24 ws`）；基于**清洗脱敏后**的纯元数据构建 30 天压缩回滚包 `v1-rollback.json.gz`（解压后按 §2.3 及测试计划 §5.3 验证；真实 v1 外壳必须包含 `version: 1`、`global`、`workspaces`；分别按 `global.gmTrackerState.summary.conversations[]`、`global.activityTrackerState.summary.recentSteps[]` 及实际工作区桶路径核验，若字段按 v1 约定可缺省，须与源清单对照。用真实读取器恢复，验证事件身份/数量、独立计费数值及无原文；不能用错误层级、空壳或空数据冒充非空源数据迁移成功）；通过 `lastWriterFence` 未推进检测 `< 2.0.0` 同机写入，按稳定执行/步锚点（将无步号临时记录原地晋升至已落定步号身份而不分裂计费）及按字段规范摘要三路合并设置与账本增量，将重瘦身节流至 `5m`/次，并在概览/设置展示温和升级提示。<br>3. **兼容锁头、出入双向冻结与独立 `v2Workspaces` 命名空间：** `state-v1.json.lock` 保持 `v1.18.4` 兼容冒号分隔首行锁头（`src/durable-state.ts:2667`），全链路按 `(rank, canonicalKey)` 全局字典序加锁，对尚未写入 PID 的空无兄弟锁绝不禁凭年龄误删（`ELOCKDEFERRED`）；`DurableState` 在 `update()` 入口与 `get()` 出口双向深拷贝/深冻结；新工作区结构键 `v2ws:<sha256>` 存入与旧字面量 `workspaces` 物理隔离的独立 `v2Workspaces` 映射（保留含 `\|` 歧义旧桶不猜测拆分），安全清理 `> 24h` 无租约临时桶并写 14 天 `prunedWorkspaceTombstones`；Sidecar 切换工作区时重置 `MonitorStore`、`allTrajectoryUsages` 并按 `(windowId, workspaceGeneration)` 栅栏过滤在途异步 GM 回调。 |
| **P0-2** | **P0** | `src/durable-state.ts:3677,3686` 每 10 秒将 `5.52 MB` `globalBucket` 镜像写入 VS Code `context.globalState`，且第二个 IDE 窗口启动时会通过 `fallback.get()` 把旧大对象重新灌回内存；同时因磁盘升级前已驻留内存的 `v1.18.4` 扩展宿主不发 `v2` 心跳、在获取 `state-v1.json.lock` 前先写 `globalState`（`src/durable-state.ts:3688`）且 VS Code `Memento.update(key, undefined)` 无原子 CAS，任何在线进程内删键均无法排除并发 `v1` 写入丢失 | **绑定导入值哈希的 `sweptMementoScopes` 回执 + 双向门控 `MEMENTO_FALLBACK_ALLOWLIST` + 严格离线零宿主独占锁删键规则：** 只对已识别旧属性逐个核对导入；解析不明、摘要不符未重新持久化、归属不明或存在未知属性导致超过体积目标均不得声称清扫达标，更不得删整行来达标。迁移或工作区接入 `epoch >= 2` 时，先导入 `globalState` / `workspaceState` 未落盘增量并记录**绑定导入值摘要的 `sweptMementoScopes` 持久化回执**，同时严格阻断 v2 自身非白名单键的 **`fallback.get(key)`** 与 **`fallback.update(key, val)`**（Memento 白名单仅限 `< 1 KB` 纯标量 `languagePreference`、`displayLanguage`、`schemaMigratedV2`、`lastKnownVersion`，完整 `customModelPricing` 独占持久化于 `state-v1.json`）；**所有在线运行中的 `v2` IDE 扩展宿主一律保持 `'deferred_coexistence'`（停止写入膨胀键且绝不在线调用 `Memento.update(key, undefined)`），按作用域精确匹配扩展命名空间行，只移除已迁移且摘要复核一致的已知遥测属性并更新原行（保留偏好、未知属性和其他行；不得整行删除或模糊匹配）；对精确扩展命名空间行的 `COALESCE(SUM(length(CAST(value AS BLOB))), 0) <= 65536`（`<= 64 KiB`）`ItemTable` 大小门禁严格仅在离线零宿主 CLI/安装器维护通道（核实零活跃 IDE 扩展宿主/`state.vscdb` 写入进程且零已安装 `< 2.0.0` `v1` 扩展后，同时持有 `state.vscdb` 独占 SQLite `BEGIN IMMEDIATE` 写锁与 `state-v1.json.lock`）中执行**。 |
| **P0-3** | **P0** | 旧版 `ActivityTracker`、`GMTracker`（`checkpointSummaries`/`systemContextItems`）、`gitOriginUrl`、`__shared__` 及 `/tmp` SQLite 拷贝存在原始文本与凭据持久化风险 | 全面切换为 **白名单纯元数据投影** 并在迁移阶段彻底清洗上述真实 `v1.18.4` 明文字段与 URL 凭据（含 `v1-rollback.json.gz` 解压校验，详见 §2.2、§2.3）；彻底移除公共 `/tmp` SQLite 数据库复制（Tier 3 瞬态快照严格置于 `telemetry-v2/**` 之外的 `<appSupportDir>/ephemeral-sqlite-tmp/<runUuid>/` `0o700` 私有目录，要求可证同一提交边界；`(size, mtimeMs)` 与 `integrity_check` 仅能否决、不能证明 `.db` 与 WAL 来自同一已提交快照。缺少可信一致性边界时不读取/采用该副本，标记 `degraded`，改用本地 ConnectRPC/JSON，并在 `finally` 同步 `unlink` + 启动清扫 `> 60s` 孤儿）。 |
| **P1-1** | **P1** | GM 仅 `15.5%–17.7%` 含 `createdAt`，`0%` 含 `toolNames`；且单行 `> 512 KB`（最高 `20 MB+`）超大工具输出 JSONL 若硬截断会导致 `JSON.parse` 崩溃与 UTF-8/代理对劈裂 | 实现 **`O(1)` 内存 `64 KB` `StringDecoder('utf8')` 流式 `transcript` 扫描器**（支持 `brain/<id>/.system_generated/logs/` 下 App 与 CLI 日志）：将稳定文件身份 `(dev, ino, headHash)` 与追加游标及有界解码/词法状态分离持久化（追加写入绝不丢失已扫进度，首尾窗口共享单轮 `16 MiB` 扫描预算）；剥离 UTF-8 BOM、兼容 `\r\n`/`\n` 精确字节偏移、尾部未闭合行暂缓推进游标；单会话上限保留 **`256`** 个工具名，对无歧义可关联记录补齐 `>= 99%` `createdAt`、`tool_calls[].name` 与 `USER_INPUT.media` 多模态附件计数（未关联/未扫记录独立标记）。 |
| **P1-2** | **P1** | App Sidecar 与 IDE 的 Swarm/Subagent 拓扑发现割裂；现网实测 `conversation_parents` 表为 **`0` 行**（`312` 条 App + `44` 条 CLI 边均在 `conversation_summaries.parent_conversation_id`），且强制 `immutable=1` 会丢弃 `.db-wal` 中全部实时 Worker | 统一 **5 源拓扑融合器**：(1) 三级 WAL 感知只读查询：先探查 `sqlite_master` 与列结构，仅查纯元数据列并以 `conversation_summaries.parent_conversation_id` 优先合并存在的 `conversation_parents`；(2) `.system_generated/swarm/{swarm,members}.json`（优先判定 `killed === true \|\| phase === 'KILLED'`，递归解析 `added_by` 多级嵌套助手，对已删除 `worktrees/*` 自动继承主 Coordinator 工作区 URI）；(3) `subagents/*.json`；(4) Sidecar `events/*.json`；(5) `telemetry-v2/topology-edges.json` 持久化父子与已证实 `fork` 继承前缀账本，确保 App 与 IDE 拓扑及历史汇总花费 100% 一致。 |
| **P1-3** | **P1** | 并行子代理交错写入同一 `transcript.jsonl`（如现网 `0323401e` 含 `599` 次跨流跳步）会导致单栈回退算法误删 ~80% 正常步骤；且等步号 `step_index <= prev` 会误删同轮重试前的用户提问，`executionId` 单键会合并连续规划调用 | 1. **多流解复用回退状态机：** 先按 `(stepIndex, uncachedInput, outputTotal, cacheRead)` 复合指纹关联目标会话权威 GM 调用并按前缀缓存连续性跟踪分支头（多分支歧义记录保守归入未分配集绝不妄删），过滤非安全非负整数 `stepIndex`（`O(n)` `Map<number, Set<type>>`）。<br>2. **严格 `<` 回退、分叉下界保护与等步重试规则：** 仅当同流出现严格倒退 `ev.stepIndex < prev.stepIndex` 时弹出 `>= max(ev.stepIndex, forkStepIndex)` 的旧分支标记为 `isRewound = true`（剔除出**当前上下文占用**，保留在**会话历史累计计费**中）；同一步号 `k` 下保留 `SYSTEM_MESSAGE(k)/GENERIC(k) -> PLANNER_RESPONSE(k)` 正常续接，原地重试 `PLANNER_RESPONSE(k)` 仅替换尾部模型尝试而保留 `USER_INPUT(k)`，仅当重复出现 `USER_INPUT(k)` 时才重置整步 `k`。<br>3. **最小步锚点调用指纹：** 全链路遵循 `src/gm/tracker.ts:89` 最小有效步锚点（`exec:<id>\|step:<minValidStep>` + 同锚点出现序号回退）去重——既允许并行工具步骤从 `[3]` 扩展为 `[3,4]` 而不分裂为两条调用，又不合并同 `executionId` 下的多次独立调用，且不受延迟补齐 `createdAt` 影响。 |
| **P1-4** | **P1** | 空闲/最小化高频 ConnectRPC 轮询、多窗口 `(N+1)×` 重复请求、10s 重复模型日志；且当 Sidecar 事件循环假死（TCP 端口存活但 `/api/health` 超时）时 `--status` 误报 `reloadRequired: false` | 落地 §2.2 空闲租约退避、最小化全链路退避、基于已验证账号/后端指纹的跨进程 `< 45s` 状态去重与 `applyLiveModelStatus` 布尔变更守卫；安装器优先走官方 `agy plugin enable`（无独占把握时绝不直接覆写 `config.json`，提示用户手动开启）；升级 `install-app-plugin.mjs --status` 校验当前实例绑定的套接字归属与 `3s` `/api/health` 响应——确认本实例存活但健康检查超时输出 `processActive: true, healthResponsive: false, reloadRequired: true`（归属不明时如实报 `unknown`），引导用户通过 `customization://antigravity-context-monitor` 安全关闭再开启。 |
| **P1-5** | **P1/P2** | `buildContextIntelViewer` 会话串台；局部硬编码 `$` 与旧单价；状态栏 `50%` 阈值与全站脱节；`agy-statusline` 在两处按 UTF-16 截断劈裂中文/Emoji | 全部统一收敛至窗口绑定的单一观测投影 `ProjectedSessionObservation`、D5 `src/core/currency.ts` 10 币种引擎、全表面统一 `65% / 85% / 100%` 阈值、本地带时区偏移 ISO-8601 日志及 `Intl.Segmenter` + East Asian 2 列宽终端截断。 |
| **P0-B** | **预算** | 若延迟退场旧面板会导致中间包突破 `1.80 MiB` 原始 VSIX 红线；但 Phase 2 仍存活的旧 GM 时间线/增长图直接调用 `activity-panel.ts:4823` `buildContextIntelViewer` 与 `:784` `buildContextGrowth`，若提前删掉会导致编译或运行期断链；且门禁脚本必须在前置构建与测试跑出报告之后校验 | **零断链原子退场、前置 `build:bundles` 与三运行器 `executedMatchers > 0` 后置门禁核验：** 在 Phase 2（PR #4）先行抽离 `src/webview-account-popover.ts [NEW v2.1]`（保留 `buildAccountStatusPanel`、`hasAccountReadyPool`、`.acct-*`），并**完整保留 `buildContextIntelViewer` 与 `buildContextGrowth`（或同 PR 轻量适配器）直至 Phase 3（PR #5）新 `Requests` / `Sessions` 标签原子替换旧 GM 页时一并退场**——确保 Phase 2 与 Phase 3 每个构建包均 100% 编译运行无损且严格满足 **VSIX `<= 696,320 B`（原始 `<= 1,887,436 B`）、App ZIP `<= 713,031 B`**。待执行 CI 门禁按单条 `&&` 失败即停流水线分配唯一临时目录与 `RUN_ID`，依次运行类型检查（`npm run typecheck && npm run typecheck:client`）、**前置构建 `npm run build:bundles`**、3 套报告产出运行器（由 Vitest worker 端 `setupFiles` 钩子 `tests/setup-matcher-counter.mjs [NEW v2.1]` 包装 matcher 执行并仅在 matcher 实际完成时递增 `task.meta.executedMatchers`，再由 `scripts/vitest-assertion-reporter.mjs [NEW v2.1]` 读取校验 `testCase.meta().executedMatchers > 0` 产出 `vitest-unit.json` + `vitest-integration.json`，配合 `run-browser-e2e-gate.mjs` 产出 `browser-e2e.json`）与后置 `verify-v2-gate-manifest.mjs --scope lane --phase <N\|all> --run-id "$RUN_ID"`（强制执行：**① 静态 AST 规则禁止无链式 matcher 的裸 `expect(x)` 语句**、**② 严禁无条件跳过 `it.skip` / `describe.skip` / `test.todo`［`0` 允许］，对合法平台条件守卫如 `it.skipIf(isWin)` / `it.runIf(hasPwsh)`（`tests/install-app-plugin.test.ts:313`、`tests/integration/shell-launchers.integration.test.ts:33`）单平台三份报告只签 `lane`。发布须独立 `--scope matrix --phase all`，由 CI 三端共用 run ID 与输入摘要，收齐 `reports-dir/<os>/` 内 3 × 3 份报告，分别在 `darwin` / `win32` / `linux` 强制核验每个门禁 ID 在其指定 OS 通道均实测记录 `executedMatchers > 0`（矩阵并集 `0` 未执行门禁 ID）**、**③ 负向控制变异自测**，零依赖预递增计数的原始 `assertionCalls`），通过后方可执行 `--package-vsix → --require-all → test:dist`（详见 `ARCHITECTURE_DEV_SPEC.md` §8.2）。 |

---

## 4. 分供应商实证 Prompt Cache 引擎（核心算法与计费口径）

### 4.1 实证队列依据（本机 `18,148` 对连续调用 + Magpie `v0.1.5853` 交叉核验）
- **实证样本总账与来源说明（严格透明忠于原始摸底数据）：** 本机历史只读实测基线共覆盖 **`18,148` 对**全供应商同会话连续模型调用（`17,317 + 177 + 654 = 18,148`）：其中 **Gemini 4 空闲停顿分箱连续对 `n = 17,317`**（原始摸底表已显式排除跨模型切换；同期摸底报告汇总头打印 `18,145`、两款 Gemini 子模型分项小计 `17,273`，本规范忠实记录原始摸底表数值，不对原始记录未载明的分表计数差原因作额外臆测）、**Claude（Vertex / Anthropic）连续对 `n = 177`**、**`Orchestrator / 其他`（`Orchestrator/Other`）连续对 `n = 654`**。
- **Gemini 4 客户端实测前缀留存规律（`n = 17,317`）：** 5 分钟处**完全不存在过期悬崖**——`4–5m` 命中率 `86.3%` → `5–6m` `85.7%` → `6–8m` `87.1%` → `5–10m` `85.3%` → `10–15m` `81.2%` → `15–30m` `73.4%` → `30–60m` `74.2%` → `1–2h` `62.5%`（实测最长完整前缀命中 **`126.8m`** / `99.4%` 保留）→ `>= 6h` 回落至 `0.0%`。该客户端观测曲线表现出与 **隐式容量淘汰（LRU-like）前缀缓存** 高度一致的渐进衰减特征（注：作为客户端实证分类命名，不声称获知 Google 云端闭源内部淘汰实现）。
- **Claude 实测规律（`n = 177`）与 Magpie `v0.1.5853` 验证：** 本机 Claude 样本在长停顿后回落至静态前缀命中（因本机 `5–30m` 中间停顿分箱样本较少，界面采用保守的「约 5 分钟窗口 / 1 小时窗口」经验提示，并在本地 RPC 未拆分 `5m/1h` 写入字段时优先基于显式 `cacheWrite1h` 或实测 `>= 45m` 高保留命中温和识别）；且 Magpie `v0.1.5853` 自身从不在 UI 渲染硬编码 5 分钟倒计时秒表，并将 `5m vs 1h` 调优严格限定于 Claude 会话。

---

### 4.2 三大严格解耦指标（Token 复用率 vs 前缀保留率 vs 缓存净省费率）与边界防护

1. **输入消毒与未上报/中止调用剔除（废除有缺陷的 `- cacheUnknown` 公式）：**
   - 所有 Token 计数统一经 `safeTok(v) = (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(1e12, Math.floor(v)) : 0)` 消毒（全套规范统一上界 **`1e12`**），彻底杜绝 `NaN`、负数、超大畸形数或 `> 100%` 溢出；且当 `cacheCreation5m === 0` 或未拆分时完整保留聚合 `cacheCreation` 残差，绝不丢弃未拆分缓存写入量。
   - 在 Antigravity `transcript.jsonl` 与 GM `usage` 中，`uncachedInput`（`inputTokens`）与 `cacheRead`、`cacheWrite5m`、`cacheWrite1h`、`cacheWriteResidual` 为加法关系：`totalPrompt = uncachedInput + cacheRead + cacheWriteTotal`。
   - **全栈统一缓存统计资格真值表（与 `ARCHITECTURE_DEV_SPEC.md`、`TEST_TOS_CROSSPLATFORM_PLAN.md` 及双原型 100% 同构）：** (a) 凡 `totalPrompt > 0` 且观测到正向缓存计数（`cacheRead > 0 || cacheWriteTotal > 0`）的调用，即使 `cacheTelemetryAvailable === false` 或标志缺省，也**优先认可实测缓存观测并输出数值复用率**（其中 `cacheRead > 0` 时输出 `> 0%`；仅缓存写入而零读取 `cacheRead === 0 && cacheWriteTotal > 0` 时输出已上报数值 **`0%` / `'cold'`［`hitPct: 0`］** 并计入聚合有效分母）；(b) 当缓存读写计数均为 `0`（`cacheRead === 0 && cacheWriteTotal === 0`）时，**仅当显式 `cacheTelemetryAvailable === true` 且 `totalPrompt > 0` 时**才记为已确认 `0%` / `'cold'` 冷未命中；(c) 凡 `totalPrompt === 0`（取消、`429` 限流或评估前中止），或缓存读写计数均为 `0` 且 `cacheTelemetryAvailable` 为 `false` / `null` / `undefined`（含缺省该标志的历史旧记录）时，缓存复用指标统一标记为 `'unreported'`（`hitPct: null`，趋势图留白断线不画伪 `0%`、汇总指标呈 `—`）并同时从复用率分子与分母剔除（**已知输入/输出/思考的常规花费核算与缓存复用统计资格保持相互独立，绝不因缺省缓存标志抹零真实花费**），且绝不用 `0` Token 异常调用刷新缓存活跃时间戳。
2. **指标一：上文缓存复用率（Token Reuse %）与内部钳位规则：**
   - 单次/聚合 `rawRatio = cacheRead / totalPrompt`。
   - **未四舍五入分级：** 基于**未四舍五入**的 `rawRatio * 100` 判定温热等级（`warm >= 70%`、`partial >= 10%`、`cold < 10%`）。
   - **展示防误导钳位：** 当 `0 < rawRatio < 1` 时，1 位小数视图钳位至 **`[0.1%, 99.9%]`**，2 位小数账本表钳位至 **`[0.01%, 99.99%]`**（唯有精确全冷 `cacheRead === 0` 显示 `0.0%`，精确 100% 命中显示 `100.0%`）。
3. **指标二：前缀保留率（Prefix Retention %）：**
   - `prefixRetention = min(1, cacheRead / prevTotalPrompt)`（仅在同一 `(cascadeId, branchId, modelFamilyEpochId)` 连续有效轮次间计算；`>= 85%` 为完整前缀保留，`< 85%` 为部分/静态前缀保留；切换模型家族时递增连续世代号 `modelFamilyEpochId` 重置基线）。
4. **指标三：缓存净省费率（Net Cost Savings %）与写入净投入保护（100% 逐字对齐 `src/pricing-store.ts` 现存单价 + `[NEW v2.1]` 扩展字段）：**
   - 严格对齐 `src/pricing-store.ts` 现存公开 API 参考单价（每 `1M` tokens，`input / cacheRead / output`；官方目录中思考输出默认复用 `output` 费率，当自定义费率设置独立 `thinking` 单价时按 $r_{\text{think}} = r_{\text{thinking}} ?? r_{\text{out}}$ 单独核算非正文思考 Token $T_{\text{think}}$，与正文输出 $T_{\text{out}}$ 严格对齐 `src/pricing-store.ts:647` 及 `src/core/pricing-validation.ts:146`；例：全是思考输出时，100 个词元按 `$5 / 1M` 计，两个公式均得 `$0.0005`，这 100 个词元不重复计入正文）：
     - `Gemini 4 Carbon`：**`$4.00 / $0.20 / $20.00`**（`2026-12-01T00:00:00Z` 结束半价促销 `$2/$0.10/$10` 后恢复标准价，`0.05×` 缓存读，全 `1M` 平价无 `>200K` 加价）；
     - `Gemini 4 Argon`：**`$4.00 / $0.20 / $20.00`**（`0.05×` 缓存读，全 `1M` 平价）；
     - `Gemini 4 Neon`：**`$3.00 / $0.15 / $15.00`**（`0.05×` 缓存读，全 `1M` 平价）；
     - `Gemini 4 Hydrogen`：**`$1.50 / $0.075 / $7.50`**（`0.05×` 缓存读，全 `1M` 平价）；
     - `Claude Opus 5.5`（`src/pricing-store.ts:147`）：现存目录为 **`$4.00 / $0.20 / $20.00` + `cacheWrite: $5.00`**（`v2.1` 在 `ModelPricing` 接口新增显式 **`cacheWrite5m: $5.00 (1.25×)` / `cacheWrite1h: $8.00 (2.0×)` `[NEW v2.1]`** 字段以支持 `5m/1h` 分档核算）；
     - `Claude Sonnet 5.5`（`src/pricing-store.ts:151`）：现存目录为 **`$2.00 / $0.10 / $10.00` + `cacheWrite: $2.50`**（`v2.1` 新增显式 **`cacheWrite5m: $2.50 (1.25×)` / `cacheWrite1h: $4.00 (2.0×)` `[NEW v2.1]`** 字段）；
     - `GPT-OSS 120B`（`src/pricing-store.ts:153`）：**`$0.09 / $0 / $0.36`**（`cacheRead = 0`）。
     $$\text{costWithCache} = \frac{T_{\text{uncached}} r_{\text{in}} + T_{\text{read}} r_{\text{read}} + T_{\text{w5m}} r_{\text{w5m}} + T_{\text{w1h}} r_{\text{w1h}} + T_{\text{out}} r_{\text{out}} + T_{\text{think}} r_{\text{think}}}{1{,}000{,}000}$$
     $$\text{costWithoutCache} = \frac{(T_{\text{uncached}} + T_{\text{read}} + T_{\text{w5m}} + T_{\text{w1h}}) r_{\text{in}} + T_{\text{out}} r_{\text{out}} + T_{\text{think}} r_{\text{think}}}{1{,}000{,}000}$$
   - 当 `costWithCache <= costWithoutCache` 时展示节省额与节省百分比；当首轮/大写入轮次因 Claude `1.25×/2.0×` 写入溢价导致 **`costWithCache > costWithoutCache`** 时，界面必须诚实渲染 **`缓存写入净投入 +X%` / `Net cache write +$Y`（`cache.netWriteCost`）**，**绝不出现荒谬的 `"已省 -24.8%"`！**
5. **精确空闲时长锚点：** `idleSeconds = max(0, (nowMs - lastEligibleCallEndMs) / 1000)`，严格绑定 `(cascadeId, branchId, modelFamilyEpochId)` 的上一轮**流式结束时间 `endMs`**（忽略 `0` Token 中止与 Orchestrator 轻量路由调用）。

---

### 4.3 分供应商缓存状态机与 UI 呈现规格

| 供应商 / 模型族 | 缓存机制定位 | 空闲时长与实证分级逻辑 | UI 呈现契约（默认通俗直白，双层 `?` 卡底栏披露技术机制） |
| --- | --- | --- | --- |
| **Gemini 4 / Google Gemini** (`API_PROVIDER_GOOGLE_GEMINI`) | **自动记忆**<br>*(技术：`Implicit LRU`)* | 结合上一轮有效复用率与半开区间 `idleSeconds`（对齐 `ARCHITECTURE_DEV_SPEC.md` §4.2 与 `CC-10`）：<br>• `[0, 1h)` 温热保持段（细分 `[0, 15m)`［`< 900s`］**高命中区间** 实测 `> 81%` `--ed-good` 与 `[15m, 1h)`［`900s <= idleSeconds < 3,600s`］**温和保持** 实测 `~74%` `--c1`）<br>• `[1h, 2h)`（`3,600s <= idleSeconds < 7,200s`）：**逐步衰减**（实测 `~62.5%`，`--ed-warn`）<br>• `[2h, 6h)`（`7,200s <= idleSeconds < 21,600s`）：**低概率残留**（中性弱提醒）<br>• **`>= 6h`（`idleSeconds >= 21,600s`）：预计已失效**（中性灰，精确 `6h` 归入冷失效段） | 通俗模式（`cache.gemini`）：**`上次输入复用 97.8% · 自动记忆 · 停顿 8 分钟仍有效`**（技术模式：`实证隐式 LRU 复用 97.8% · 停顿 8 分钟`）。**全表面彻底废除 Gemini `3m/5m` 倒计时时钟与虚假红色过期告警！** |
| **Claude / Anthropic** (`API_PROVIDER_ANTHROPIC*`) | **临时记忆 / 长时记忆**<br>*(技术：`Ephemeral ~5m / 1h`)* | • 若含 `cacheWrite1h > 0`（**1 小时窗口，`3,600s` TTL**）：`[0, 2,700s)`（**`< 45m`，即 `75%` TTL**）温热保持、`[2,700s, 3,600s)`（`[45m, 60m)`）临近降温、`>= 3,600s` 预计过期（代码与文档统一锚定 **`2,700s / 45m / 75%`**，零歧义），悬停拆分 `5m / 1h` 写入量；<br>• 否则采用 **约 5 分钟窗口（`300s` 预估）**：`[0, 180s)` 温热、`[180s, 300s)` 临近降温、`>= 300s` 预计过期。 | 通俗模式（`cache.claude5m` / `cache.claude1h`）：**`上次输入复用 91.4% · 临时记忆（约 5 分钟窗口）`** 或 **`上次输入复用 94.0% · 长时记忆（1 小时窗口）`**，显式带“约/窗口”字样，不渲染伪精确逐秒倒计时。 |
| **未上报缓存模型 / 缺省标志零计数 / 评估前中止** | **未上报 (`unreported`)** | `totalPrompt === 0`，或缓存读写计数均为 `0` 且 `cacheTelemetryAvailable !== true`（`false` / `null` / `undefined`；注：若观测到 `cacheRead > 0 \|\| cacheWriteTotal > 0` 则输出已上报数值复用率——`cacheRead > 0` 为 `> 0%`、`cacheRead === 0 && cacheWriteTotal > 0` 为数值 `0%` / `'cold'`），从聚合分子与分母同步剔除 | 通俗模式（`cache.unreported`）：展示 `—`（趋势图留白断线）与 **`该模型未提供缓存复用统计`**，绝不拉低总复用率或画成虚假 `0%`。 |

---

## 5. 主面板信息架构、7 大主标签、3 大持久化抽屉与 `v1.18.4` 零回归契约

### 5.1 7 大主标签、全量向后兼容路由超集表（18 旧标签别名 + 7 锚点）与 `360px` 窄侧栏规范

v2.0 / v2.1 将主面板升级为 **7 大主标签** + 顶栏 **`ⓘ 关于 (About)`** 实用入口。`src/core/tab-routes.ts [NEW v2.1]` 统一收敛真实代码中的 `ALL_TAB_ALIASES`、`resolveTabAlias`（`src/webview-document.ts:174-209`，**完整兼容裸别名、`#<alias>`、旧版 `#tab-<alias>` 以及直接传入全部可见槽位/标题/卡片锚点名 `overview-context-heading`、`swarm-inspection-banner`、`slot-activity`、`req-ledger-heading`、`slot-pricing`、`slot-profile`、`model-quota-heading`、`profilebillingdayinput`、`updatesSettingsCard`、`settings-cdp-card`、`globalRulesCard`、`storageHealthCard`、`quotanotifyinput` 的归一化：在有会话数据的常规非空态［populated session state］下落点目标元素必须同时滚动到位并获得显式键盘焦点 `tabindex="-1"` + `.focus()`；在 `0` 会话全新空态［empty state］下路由干净切换至目标标签页并将焦点落于该页空态主操作按钮/面板标题如 `#ovRestoreSessionsBtn`，零报错**）、`TAB_ROUTES`（`webview-main.ts:700`）、`MONITOR_COMMAND_DESTINATIONS`（`extension.ts:1284`）与 `ALLOWED_OVERLAY_TARGET_TABS`（`cdp-injector.ts:99`、`sidecar-server.ts:122`、`sidecar-runtime.ts:769`），**100% 零遗漏保留 `v1.18.4` 全部 18 个历史标签别名与全部卡片/槽位锚点映射**：

| # | 规范 Tab ID (`CanonicalTabId`) | 宽屏标签 (`zh-CN` / `en`) | `<= 480px` 紧凑图标+短标签 (`zh-CN` / `en`) | 全量向后兼容别名（`ALL_TAB_ALIASES` + `resolveTabAlias` 超集，粗体为 `v1.18.4` 存量与锚点别名） | 锚点联动重映射 (`{ tab, anchor }`，非空态滚动并 `.focus()`) 与保留 DOM ID |
| --- | --- | --- | --- | --- | --- |
| **1** | `overview` | `概览` / `Overview` | `概览` / `Home` | **`overview`** *(v1)*, `home`, `summary`, `dashboard`, **`overview-context-heading`**, **`swarm-inspection-banner`** | 非空态映射并聚焦 `#overview-context-heading`（`0` 会话空态切至 `overview` 并聚焦空态主 CTA `#ovRestoreSessionsBtn`）；`'swarm-inspection-banner'` 切至 `tab: 'overview'`，在检视并行助手时聚焦 `#swarm-inspection-banner` 自身，未检视助手（横幅隐藏）时回退聚焦全局顶栏主控区的 `#lockRootBtn` |
| **2** | `requests` | `请求` / `Requests` | `请求` / `Calls` | **`gm`**, **`gmdata`**, **`gm-data`**, **`activity`** *(全部 4 个 v1 别名)*, **`slot-activity`**, **`req-ledger-heading`**, `requests`, `calls`, `ledger`, `model-calls`, `timeline` | `'activity' \| 'slot-activity' \| 'req-ledger-heading'` → `{ tab: 'requests', anchor: 'req-ledger-heading' }`（可见且可聚焦标题，兼容 `#slot-activity`） |
| **3** | `sessions` | `会话` / `Sessions` | `会话` / `Chats` | **`sessions`**, **`chats`**, **`chat-history`** *(全部 3 个 v1 别名)*, `history`, `swarm`, `conversations` | — |
| **4** | `context` | `上下文` / `Context` | `空间` / `Ctx` | `context`, `breakdown`, `ctx`, `intel`, `context-intel`, `anatomy` | — |
| **5** | `usage` | `用量与费用` / `Usage & Cost` | `用量` / `Usage` | **`calendar`**, **`usage`**, **`cost`**, **`pricing`** *(全部 4 个 v1 别名)*, **`slot-pricing`**, `heatmap` | `'cost' \| 'pricing' \| 'slot-pricing'` → `{ tab: 'usage', anchor: 'slot-pricing' }` |
| **6** | `quotas` | `配额` / `Quotas` | `配额` / `Quota` | **`models`**, **`profile`**, **`account`**, **`accounts`** *(全部 4 个 v1 别名)*, **`slot-profile`**, **`model-quota-heading`**, **`profilebillingdayinput`**, `quotas`, `quota`, `allowance` | `'profile' \| 'account' \| 'accounts' \| 'slot-profile'` → `{ tab: 'quotas', anchor: 'slot-profile' }`（`#model-quota-heading`、`#profileBillingDayInput` 可见且可聚焦） |
| **7** | `settings` | `设置` / `Settings` | `设置` / `Prefs` | **`settings`** *(v1)*, `prefs`, `updates`, **`aboutupdatessection`**, **`updatessettingscard`**, `cdp`, **`settings-cdp-card`**, **`appoverlayscard`**, `rules`, **`global-rules`**, **`globalrulescard`**, `backup`, **`storagehealthcard`**, `storage-health-card`, **`quotanotifyinput`** | `'updates' \| 'aboutupdatessection' \| 'updatessettingscard'` → `updatesSettingsCard`；`'cdp' \| 'settings-cdp-card' \| 'appoverlayscard'` → `settings-cdp-card`；`'rules' \| 'global-rules' \| 'globalrulescard'` → `globalRulesCard`；`'backup' \| 'storagehealthcard' \| 'storage-health-card'` → `storageHealthCard`；`'quotanotifyinput'` → `quotaNotifyInput`（直接滚动并聚焦阈值输入框 `src/webview-settings-tab.ts:1006`） |
| *顶栏* | `about` | `关于` / `About`（顶栏 `ⓘ`） | `ⓘ` | **`about`** *(v1)*, `info` | 打开顶栏 `ⓘ 关于` 详情层 |

**`AUX_PANE 360px` 窄侧栏防挤压与响应式硬约束：**
1. **主导航零数字前缀与紧凑短标签：** 主导航栏在任何视口下**严禁前置 `1. `..`7. ` 序号**（序号仅用于 IDE 状态栏 Hover 页脚紧凑深链）；在真实窄视口（`@media (max-width: 640px)` 与容器查询，绝不能仅靠原型合成属性 `[data-vp="aux"]` 触发！）下自动切换为 **`14px` 线性图标 + 上表短标签**（`概览 · 请求 · 会话 · 空间 · 用量 · 配额 · 设置` / `Home · Calls · Chats · Ctx · Usage · Quota · Prefs`），确保 `320px–360px` 宽度下 7 个标签一屏完整可点、**零水平滚动截断**。
2. **防 Flex 挤压保底宽度：** 顶部全局会话选择器（`#globalSessionPicker`）与账号胶囊、并行助手卡片列表、分段按钮组（`.btn-seg`）及终端状态行预览框均必须设置安全换行基数（如会话选择器与并行助手卡 `min-width: 180px` + `flex-wrap: wrap`），严禁在 `360×800` 下出现选择器被挤成 `1.97px` 或助手卡片被挤成 `32.7px` 单字竖排的布局崩塌。
3. **窄屏双语自动折叠：** 保持 `resolvePerViewEffectiveLanguage()` 契约——当用户全局语言设为 `'both'` 时，宽屏（`> 480px`）短标题渲染双语，窄屏（`<= 480px`）自动折叠为单语主语言而不修改用户持久化偏好。

---

### 5.2 D9 三字段主对话锁定（3-Field Swarm Root Lock）、单一观测投影与 3 大非模态持久化抽屉

1. **100% 保留 `v1.18.4` D9 三字段主对话焦点锁状态机（`SwarmFocusLockState`）：**
   - 每个面板/窗口独立维护三字段状态（对齐 `src/conversation-selector.ts:82,109-111` 与 `ARCHITECTURE_DEV_SPEC.md` §1）：`{ observedHostFocus: ObservedHostFocus | null, lockedRootId: string | null, inspectedMemberId: string | null }`——其中 **`observedHostFocus` 为结构化对象 `{ cascadeId, authority, focusRevision, observedAtMs, isFocusedPane, ... } | null`（携带权限等级 `'user_explicit' | 'host_sdk' | 'cdp_passive'`、单调焦点修订号、观测时间戳与分屏焦点证据，绝不用裸字符串以免陈旧或非焦点分屏观测抢占焦点！）**。
   - **防后台 Swarm 抢焦点：** 当用户开启顶栏 **`锁定主对话`（`lock.toggle`：`Lock to Main Chat`）** 后，即使后台 20+ 个并行 Swarm Worker 高频活跃切换 `observedHostFocus`，主面板与常驻悬浮表面始终稳固锚定在 `lockedRootId` 主 Coordinator 会话。
   - **临时检视并行助手横幅与一键返回：** 用户在概览并行协作条、会话树或右上角浮条/输入框圆环中点击任意子助手时，仅更新 `inspectedMemberId`（不篡改宿主焦点与 `lockedRootId`），同时在面板顶部常驻醒目的 **并行助手检视横幅**（`#swarm-inspection-banner`：`正在查看并行助手：{name}`）及一键 **`← 返回主对话`（`lock.backToMain`）** 按钮。
2. **单一会话展示投影（`ProjectedSessionObservation` — 全表面零失步）：**
   - 7 大主标签与 4 大 GUI 常驻表面统一由纯函数 `projectSessionDisplay(subject, basis, prefs)` 派生同一份不可变 `ProjectedSessionObservation`：
     - 切换 **`自动精简线 {cap}` ↔ `最大容量 {cap}`**（`basis: 'compaction' | 'native'`，如 Gemini `512K ↔ 1M`，Claude `200K`）时，主仪表 `%`、7 分区迷你条、剩余可聊 `~N 轮`（按 `Math.floor(remainingTokens / medianTurnGrowth)` 基于当前激活 `activeLimitTokens` 重算）、**`200K 长上下文参考线`（`200K Long-Ctx Ref`）+ `512K` 自动精简线双水位标尺**、`上下文` 页、`会话` 页以及 4 个 GUI 悬浮表面**毫秒级同步更新**（注：Gemini 4 全 `1M` 窗口为平价计费，**严禁在平价 `1M` 模型标尺上将 `200K` 误标为“计费分档刻度 / billing tier”**；计费阶梯刻度仅在实际存在 `>200K` 分档单价的模型上条件展示）；且当处于 `1M`（`native`）口径但 `rawCompactionPct >= warnPct` 时，保留温和的「临近 512K 自动精简线」提示，绝不掩盖压缩预警。
     - 选中独立 Claude 会话、未上报缓存（`cacheHit: null`）会话或 `0` 会话空态时，模型家族（`providerFamily`）、实证缓存状态（含 Claude `~5m` / `1h` 或 `unreported` 安全空值渲染，零空指针异常）、关联配额池（Claude `5h / 7d` 池）及归属当前 `rootCascadeId` 的并行助手列表全表面同步切换，绝不串台残留 Gemini 的隐式缓存或无关会话的 Worker 计数。
3. **Morphing-Safe 4 秒增量刷新与 3 大非模态持久化抽屉（`<aside id="acmPersistentDrawerRoot">`）：**
   - **DOM 骨架与逻辑焦点态保护：** 保留 `<div class="tab-pane" id="tab-<id>"><div class="tab-slot" id="slot-<id>" data-tab-slot="<id>">` 与 `#nativeHudHost` 宿主契约以兼容 `switchTab()`；每 4 秒后台轮询仅原位增量补丁数据节点——`#reqSearchInput`、筛选下拉控件、双层 `?` 触发按钮及悬浮控件保持稳定 DOM 身份或逻辑焦点（**打字与中文 IME 拼音组合期间零失焦、零光标跳动**），完整保持虚拟列表滚动锚点、横向 `scrollLeft`、面积图过渡动画及设置页全局规则未保存草稿，且当前打开的详情页/抽屉随被检视助手新数据同步刷新；双层 `?` 浮层（`#acmRichTipPopover`）通过 `showPopover?.()` / `hidePopover?.()` 配合实例唯一键 `data-popover-key="${tab}:${section}:${rowId}:${tipKey}"` 驱动，支持指针移入浮层阅读不闪退。
   - **3 大非模态持久化侧滑抽屉（绝不使用阻塞背景点击的模态 `showModal()`）：**
     1. **抽屉 1 — 请求 5 段原生耗时瀑布抽屉**（归属 `请求` 页）；
     2. **抽屉 2 — 会话 `第 k / N 轮` 轮次轨迹抽屉**（归属 `会话` 页）；
     3. **抽屉 3 — 上下文 `ctxtext` 实时原文检视抽屉**（归属 `上下文` 页）。
     - **统一交互契约：** 挂载于 `#slot-*` 外部的持久化 `<aside id="acmPersistentDrawerRoot" role="complementary">`（窄屏 `360px` 采用下半屏有界高度 Sheet 以免完全遮挡背后列表行切换）；抽屉打开时用户**可直接点击左侧表格另一行/另一轮次/另一分区无缝切换抽屉内容**；关闭或按 `Escape` 时通过**稳定选择器 `lastDrawerTriggerSelector` 重新查询当前存活 DOM 节点**精确归还键盘焦点（即使虚拟列表已重绘也绝不掉回 `document.body`！）；支持 **请求行（第 `k` 轮）→ 会话轨迹抽屉（自动定位高亮第 `k` 轮）→ 上下文页（完整传递 `{ cascadeId, branchId, turnIndex: k }` 展示该轮空间快照）** 全链路精确深链跳转。
   - **全键盘可访问、字号分层与触控目标下限：** 所有请求行、会话行、阶梯图节点、二级面积图子块、**400 格方格图同步联动的 `7+1` 分区图例/胶囊按钮**（高密度 `400` 格视觉方格单元保留指针悬停/点击直接联动快捷方式，将其键盘聚焦激活与 `>= 24×24 CSS px` WCAG 2.5.8 触控目标合规职责委托给等价同步的 `7+1` 分区图例/胶囊按钮，避免在 `360px AUX_PANE` `25` 列窄网格内强求物理不可能的 `25 × 24px = 600px` 单格宽度）、日历热力图全部 `371` 个真实自然日单元格（首尾非整周空白区为非交互 `aria-hidden="true"` 装饰格）及 `?` 帮助按钮均具备 `tabindex="0"`、`Enter`/`Space` 键盘激活、语义化 `aria-label`，交互热区尺寸 **`>= 24×24 CSS px`**；DOM 正文与辅助元数据字号 **`>= 11–12 CSS px`**，SVG 图表坐标轴在 `360px` 窄屏下实测字号 **`>= 9 CSS px`**，28px 输入框双层进度环中心数字 **`>= 9 CSS px`**。

---

### 5.3 Tab 1：`概览 (Overview)` — 当前对话实时状态
面向“一秒看懂当前状态与下一步动作”，完整保留 `v1.18.4` 全部概览工作流并升级石墨静谧视觉：
1. **首开引导横幅、版本并存提示与结论先行横幅（必配一键 CTA）：**
   - App 首次打开且未启用悬浮增强时展示可关闭的 **悬浮层与启动器快捷引导横幅**；若检测到同机 `< 2.0.0` 旧版实例心跳则展示温和升级提示。
   - **结论先行横幅（`1px` 细框 + 内置 `6px` 状态圆点，零 `3px` 粗左边框）：** 动态输出当前对话空间、剩余轮次与缓存节省判断，**右侧固定配备一键操作 CTA**（常规态：`查看空间明细 →` 跳转 Tab 4 `上下文`；`>= 85%` 高危态：`一键复制交接包` 或 `定位最大占用项 →`）。`0` 会话全新安装态优雅展示引导空态（绝不出现 `NaN%` 或虚假 `100/100` 健康分）。
2. **主控栏（会话切换器 + D9 `锁定主对话` + 并行助手检视横幅 + Orchestrator 路由胶囊）：**
   - 保留主会话下拉切换、`锁定主对话` 开关、临时检视子助手时的固定横幅与 `← 返回主对话` 按钮，以及 `v1.18.4` **Orchestrator 路由标识与 Orchestrator Split 摘要卡**。
3. **主上下文进度仪表（石墨静谧骨架 + 双水位线 + 同步容量切换）：**
   - 支持 **`自动精简线 {cap}` ↔ `最大容量 {cap}`**（`ctx.basis.compaction` / `ctx.basis.native`）实时全局同步切换；进度条在 Gemini 4 平价 `1M` 模型上同时标出 **`200K 长上下文参考线`（`200K Long-Ctx Ref`）** 与 **`512K` 自动精简水位线**（仅在确实含 `>200K` 阶梯加价的模型上标为计费分档线）。
   - **严格按未四舍五入 `rawDisplayPct` 着色：** `< 65%` 统一使用沉静石墨色 `--ed-chrome-fill`；`65–84%` 转暖琥珀 `--ed-warn`；`85–99%` 转陶红/朱印 `--ed-danger`；`>= 100%` 溢出朱印警示。
   - 内联 **`预计还可对话 ~{n} 轮`（`ctx.headroom`）**、`/compact` 提示，以及三项具有**独立结构化模板内容与真实一键剪贴板复制按钮**的操作入口：`/context` 空间诊断报告、**`Handoff Brief v2`（交接包 v2）** 与只读 **`Compaction Recovery Brief`（自动精简恢复简报）**。
4. **常显紧凑 7+1 分区空间构成条：**
   - 1 行带 `1px` 间隔的低饱和矿物色/纸墨纹理构成条（显式标注总量 `精确` 与分区 `估算 (真值总和对齐)` 及 Top-3 占用项），点击或按 `Enter` 直达 **Tab 4 `上下文`** 并高亮选中分区。
5. **核心运行指标条（全部附悬停/聚焦双层 `?` 解释卡）：**
   - **生成速度与首字响应：** `zh-CN` 通俗模式显示 **`生成速度 48.2 词元/秒 · 首字响应 2.1s`**（开发者模式与英文显示 **`48.2 tok/s · TTFT 2.1s`**，严禁写 `字/秒`）；
   - **分供应商实证缓存状态：** 如 `上次输入复用 97.8% · 自动记忆 · 停顿 8 分钟仍有效`；
   - **本会话 / 今日参考花费：** 严格遵循 D5 `src/core/currency.ts` 10 币种符号与小数位规则（存在未定价模型调用时追加醒目 **`+`** 部分计费标记并支持点击补齐单价）；
   - **4 维上下文健康评分：** `91 / 100`（点击直达 `上下文` 健康诊断卡）。
6. **并行协作子任务条（严格限定当前 `rootCascadeId`）：**
   - 展示主对话与活跃并行助手（`并行协作子任务（主对话 + {n} 个并行助手）`）的单窗口进度条与单窗口花费；点击任意成员即刻以 `inspectedMemberId` 检视该助手，右上附 `查看任务树 →`。
7. **底部主力配额摘要卡与 AI Credits 页脚：**
   - 当前会话匹配供应商的 `5h` 与 `7d` 配额条在健康态（`usedPct < 65%`）**统一采用同一石墨静谧色**（绝不左蓝右绿，也绝不因 `pace > 0` 把健康配额误染成黄色！），叠加 **双色光晕 `.q-elapsed` 时间进度竖线**（对比度 `>= 9.49:1`）、统一死区节奏文案、被动估算整周期 API 等效容量（`Est. API-Eqv Cap`）及 `v1.18.4` **AI Credits 余额页脚**。

---

### 5.4 Tab 2：`请求 (Requests)` — 虚拟化账本（`>= 2,500` 行）与 5 段原生耗时瀑布抽屉
深度对标 Magpie `v0.1.5853` 请求子模块并针对 Antigravity 原生轮次重构：
1. **状态感知结论先行横幅（必配一键 CTA）+ 全链路同源多维筛选 + 借用筛选（Lent Filter）：**
   - **单一过滤数据源铁律：** 顶部结论条、5 格核心 KPI、7 指标趋势图、`272px` 右侧排行榜、虚拟化表格行以及 **全量匹配行 CSV 导出**（绝不截断为前 100 行！）**必须 100% 同源派生自当前激活过滤集**（当筛选结果匹配 `0` 条请求时，KPI 与图表诚实归零并隐藏无关跳转 CTA，绝不残留全局静态常量！）。
   - **状态感知结论条：** 当过滤集存在报错/重试或慢首字异常时主动点明异常数并提供 **`仅看异常请求 →`** 一键 CTA；全健康态若含未定价模型则提供 **`补齐单价 →`** CTA，否则提供 **`检视最慢首字请求 →`**（精确打开当前过滤集内首字最慢行的瀑布抽屉）。
   - **多维筛选与列排序：** 时间范围（`1h / 今日 / 24h / 7d / 30d / 90d / 全部 / 自定义`，严格按各记录真实时间戳过滤桶位，与 Tab 5 `90d` 钻取 1:1 保持一致） · 来源（`全部 / App / IDE / CLI`） · 模型下拉 · 对话/并行助手下拉 · 异常快捷筛选（`全部 / 首字偏慢 / 生成偏慢 / 未命中缓存 / 有重试 / 触发精简 / 报错`） · 列头排序（花费列严格按解析后的当前自定义/目录有效花费排序） · **挂载于表格外的 IME 安全搜索框 `#reqSearchInput`** · **全量匹配集共用 `escapeCsvCell`（含前导空白/控制符/零宽字符及裸换行 `\n`、`|`、全角公式引导符前置 `'`，详见 §2.3 #4）的安全 CSV 导出**。
   - **借用筛选（Lent vs Owned）：** 从趋势图柱子、右侧排行榜或外部标签点击带入的筛选标记为 `lent`，离开 `请求` 标签时自动清空还原；用户通过筛选栏手动选择的条件则持久保留。
2. **5 格核心指标条 + 默认折叠的「每次发送内容占比」胶囊（`req.payloadChip`）：**
   - 5 格 KPI：**总用量（始终含缓存读取）** · **请求次数（内联可点击 `失败 / 重试 / 取消` 计数芯片）** · **参考花费（D5 10 币种，含未定价模型 `+` 提示与一键设价）** · **上文缓存复用率（自动剔除未上报调用）** · **中位生成速度（`词元/秒` / `tok/s`）+ 中位首字响应**。
   - **默认折叠载荷胶囊：** `每次发送内容占比` 默认收起为单行紧凑汇总胶囊，点击展开 5 段低饱和矿物比例条（`1px` 间隙）。
3. **双模式 7 指标趋势图 + `272px` 联动排行榜（被动无代理适配扩展）：**
   - **7 大切换指标（`req.metrics.7`）：** Magpie 原版第 6 项指标为依赖 MITM 代理的 HTTP 字节流量（`Traffic`）；Antigravity `v2.1` 在无代理架构下**主动将其原生适配为 `6. 空间增量 (Context Δ)`** 并新增第 7 项 **`7. 缓存复用% (Cache %)`**：
     `1. 用量 (Tokens)` · `2. 花费 (Cost)` · `3. 请求数 (Count)` · `4. 速度 (Decode)` · `5. 首字响应 (TTFT)` · **`6. 空间增量 (Context Δ)`** · `7. 缓存复用% (Cache %)`（通俗按钮上严禁出现 `(非加性)` 或 `Fritsch-Carlson`）。
   - **双图表样式（`柱状图 ↔ 折线图`）：**
     - 柱状图按容器实测 CSS 像素动态计算坐标系与柱宽，确保**屏幕实测单柱宽度严格 `<= 30 CSS px`、扣除描边后视觉净空缝隙 `>= 1 CSS px`、且在 `360px` 窄屏下 SVG 坐标轴文字实测尺寸 `>= 9 CSS px`**（绝不将 `640` 宽 SVG 等比硬缩成 `6.75px` 微字与 `0px` 贴死柱缝！）；`Paper`/`Ink` 或开启 `色觉友好纹理` 时自动填充 `acm-pat-*` SVG 纹理。
     - 折线图采用 **Fritsch-Carlson 单调三次切线插值**（严格消除波谷下冲越界与负值伪影），下方统一铺设不透明度 **`0.15`（`15%`）柔和单色平铺洗色**（零 `<linearGradient>`），开启色觉友好纹理时同步启用高辨识 `stroke-dasharray` 与带表面护边的几何节点标记（`● ■ ▲ ◆ ▼ ✚ ★`，保证多线交叠时各系列可辨识对比度 `>= 3.0:1`）。
     - 切换至非可加指标（`速度`、`首字响应`、`缓存复用%`）时，渲染**整体中位数（`中位数 / Median`，绝不误标为均值）中性底柱** + 各系列水平刻标与细引导茎，并在双层 `?` 卡中以一句话直白解释。
   - **`272px` 右侧联动排行榜与可展开 Orchestrator Split：** 排行榜基于当前时间/来源范围动态聚合 Top-7 系列（稳定映射 `--c1..--c7`）与可展开 `其他 (N)`，点击触发借用筛选；另完整提供**可展开的 `Orchestrator Split` 路由模型拆分表**。
4. **虚拟化 `>= 2,500` 行响应式账本表与窄屏渐进折列：**
   - 采用固定行高窗口虚拟化流畅承载 `2,500+` 条融合调用记录（由稳定 `computeGMCallFingerprint` 唯一标识；宽屏 `'both'` 双语模式下表头同步双语化）。
   - 核心列：`时间 (YYYY-MM-DD HH:mm:ss)` · `对话/角色` · `模型` · `新增输入` · `输出（含思考）` · `缓存复用` · `复用率` · `空间增量` · `首字响应` · `流式总耗时` · `生成速度` · `工具数` · `花费` · `状态（报错带 × 形状冗余符号，选中行下朱印徽章仍严格满足 >= 4.5:1 对比度；回退轮标 ↺）`。
   - **窄屏渐进折列（`data-all` / `data-ttft`）：** 窄视口隐藏独立缓存列时，输入列**实际合并渲染完整发送总输入量 `totalPrompt`（`data-all`，而非仅隐藏列却保留残缺未缓存输入）**；隐藏独立首字响应列时，将首字耗时内联展示于总耗时副行（`data-ttft`）。
5. **抽屉 1（非模态持久化）— Antigravity 5 段原生轮次耗时瀑布（零重叠计时 + 精确速率闭合）：**
   - 点击或键盘激活任意请求行打开 `#acmPersistentDrawerRoot`（`宣纸`/`松烟` 下以 **`1px` 竖向极细导轨 + 实心 `●` / 空心 `○` 节点** 呈现；在毫秒量化前先校验所有输入时长为非负有限数，非法/负值置为不可用 `null`），**严禁把思考耗时重复加到流式总耗时之上**：
     1. **段 1 — `停顿与缓存`（轮间前置上下文，精确时间戳差值）：** 距同流上一轮结束的非负停顿时长（重叠时间戳标为不可用，绝不渲染负值或与上一轮段 5 双计）、分供应商实证缓存状态与复用/未命中原因。
     2. **段 2 — `首字响应`（`ttftMs`，`精确`）：** 线级首字延迟与快慢判断。
     3. **段 3 — `思考推演 (~估)`（`thinkingMsEst`，`~估算`）：** 当 `outputTokens === 0 && thinkingTokens === 0`（即 `outputTotal === 0`）时严格返回 **`thinkingMsEst = 0`**；当存在正向输出/思考（`outputTokens > 0 || thinkingTokens > 0`，即 `outputTotal > 0`）但流式总耗时 `totalStreamingMs`（`streamingDuration`）缺失（`null`）时严格返回 **`thinkingMsEst = null`（`'unavailable'`，绝不把未知耗时伪造为 `0`！）**；当 `outputTotal > 0` 且 `totalStreamingMs !== null` 时为 `round(totalStreamingMs × clamp(thinkingTokens / outputTotal, 0, 1))`。
     4. **段 4 — `正文生成 (~估)`（`decodeMsEst`，`~估算`）：** 当 `totalStreamingMs !== null && thinkingMsEst !== null` 时取有界减法 `max(0, totalStreamingMs - thinkingMsEst)`（否则为 `null`）——在有效流式计时下数学恒等保证 **`activeCallDurationMs === ttftMs + totalStreamingMs === 段 2 + 段 3 + 段 4`**；任何耗时为 `0 ms` 的分段条宽严格渲染为 **`0%`**（绝不强行给 `>= 3%` 最小伪宽度）。流式生成速度定义为 `totalStreamingMs >= 300 && outputTotal >= 20 ? round1(outputTotal / (totalStreamingMs / 1000)) : null`（全量原型与实测数据严格满足 `|out / streamSec - speed| <= 0.1`，彻底消除 `10×` 速率错配）。
     5. **段 5 — `工具执行间隔 (~估)`（轮间后置上下文，`~估算`）：** 仅当 `toolCalls.length > 0` 且下一轮发起时间大于本轮结束时间时展示本轮调用的工具名清单与非负本地执行间隔。
   - **底部联动深链：** 展示本轮上下文前后增量、D5 精确单轮花费（或缓存写入净投入提示）、重试/错误码，以及带精确轮次号 `turnIndex = k` 的一键按钮：**`查看第 k 轮空间构成 →`** 与 **`打开对话轨迹（定位第 k 轮）→`**。

---

### 5.5 Tab 3：`会话 (Sessions)` — 会话列表树 + 习惯洞察（Activity Bento）+ 轮次轨迹抽屉
顶栏配备状态感知结论先行横幅（必配一键 CTA，例如 **`定位最高占用活跃对话 →`** 打开对应会话轮次轨迹抽屉，或习惯洞察态下 **`切换至请求明细 →`**）及子视图切换：**`会话列表树 ↔ 习惯洞察`（`sess.views`）**。

#### A. 子视图一：`会话列表树 (Conversation Tree)`
1. **工具栏与双汇总口径铁律（`含并行助手合计 ↔ 仅当前对话`，`team.scopeToggle`）：**
   - 支持 IME 安全搜索、状态筛选（`全部 / 进行中 / 空闲 / 已终止助手 / 触发过精简 / 含回退记录`）、工作区筛选、排序及安全已注册工作区系统目录定位（OS Reveal）。
   - **汇总计费与单窗口 `%` 铁律（零反例）：**
     - **`含并行助手合计 (Roll-up)`** 通过**任意深度递归多叉树遍历**（覆盖 `Coordinator → Worker → added_by Helper` 多层嵌套，上限深度 16 层防环，绝非仅过滤一层 `parentId === rootId`！）并按 `computeGMCallFingerprint` 集合去重，累加该主对话树下所有后代的**历史累计计费输入/输出/缓存 Token、累计参考花费与累计调用次数**（**严禁错误地把各成员当前瞬时窗口占用 `usedK` 相加充当累计计费 Token！**）；
     - **已终止与已清理工作树的助手 100% 保留账单归属：** 通过 `telemetry-v2/topology-edges.json` 持久化边账本、优先识别 `'killed'` 状态、支持 `added_by` 多级嵌套助手，并在临时 `worktrees/*` 目录删除后自动继承主对话工作区，确保已被 `kill` 的并行助手历史花费永不丢失；
     - **`fork` 分叉前祖先调用零双计：** 基于子会话分叉时实际继承的父调用前缀重数（proven inherited prefix with multiplicity）剔除分叉前历史调用，仅计入子助手分叉后新增付费调用（若历史旧记录缺少分叉前缀证明，则如实标记汇总为 `partial` 部分汇总而不盲目扣减或双计）；
     - **单窗口上下文 `%` 纯净不变量：** 无论处于何种汇总开关，每一行展示的上下文进度条与 `%` **永远只代表该单一对话窗口自身的真实水位**，绝不跨窗口相加。
2. **富指标树节点与可点击阶梯火花线（1:1 绑定真实 `turnIndex = k`）：**
   - 展示隐私安全会话标题、角色徽章（`主对话 / 并行助手 / 已终止助手 / 子任务`）、模型标签、石墨静谧上下文进度条（`<65%` 石墨、`65–84%` 琥珀、`>=85%` 陶红朱印，跟随全局 `512K ↔ 1M` 口径同步更新）、累计计费 Token、D5 10 币种花费、缓存复用率、调用次数，以及**可交互轮次爬升阶梯火花线**（清晰标出 **`↓` 自动精简回落点** 与 **`↺` 多流解复用回退点**）。
   - **精确 1:1 轮次记录绑定：** 火花线每个采样拐点直接携带真实 `turnIndex`（绝不用失真的比例映射缩放到短数组），点击第 `k` 轮拐点直接打开抽屉 2 并精确滚动高亮第 `k` 轮。
3. **抽屉 2（非模态持久化）— `第 k / N 轮` 对话轨迹抽屉：**
   - 支持左侧会话行直接点击切换；`宣纸`/`松烟` 下采用 `1px` 竖向导轨与 `●`/`○` 节点；顶部对比 `仅当前对话` vs `含并行助手合计` 账单、模型切换世代、精简与回退统计；中部渲染带轮次游标的爬升阶梯图与 `第 k / N 轮` 列表（含本轮工具调用耗时），点击 **`查看本轮空间构成 →`** 完整传递 `{ cascadeId, branchId, turnIndex: k }` 精确打开该轮历史空间快照。

#### B. 子视图二：`习惯洞察 (Usage Patterns / Activity Bento)`（100% 补齐 Magpie 宏观网格）
- **6 格规范核心指标条（零偷换语义）：** (1) 会话总数（附单会话中位 / P90 累计 Token） · (2) 总累计 Token（支持含/不含缓存联动） · (3) 总参考花费（D5 10 币种 + `+` 未定价标记） · (4) 整体上文缓存复用率 · (5) **实际专注编码时长**（仅累加同一会话内满足 `0 <= gapMs < 300,000` 即 `< 5 分钟` 的正向轮间活跃间隔，抵抗时钟回拨负间隔，阶梯字号展示如 `12h 34m`） · (6) 活跃工作区项目数。
- **自适应跨度活跃趋势图：** 时间跨度 `<= 100 天` 自动渲染日柱状图；`101–371 天` 自动切换日历热力图；`> 371 天` 自动聚合为周柱状图。
- **4 大双列洞察卡片（全量配备低饱和矿物色阶 `--c1..--c9` 与色觉友好 SVG 纹理）：**
  1. **`7×24` 活跃时段热力矩阵**（星期 × 本地小时）；
  2. **会话深度分布直方图**（`轮数 / 专注时长 / 单轮工具调用数` 三维可切换 6 分箱直方图）；
  3. **高频技能（Skills）排行榜**（按调用频次与关联会话数排行）；
  4. **9 类工具使用构成（`sess.toolCats.9`：`读文件 · 跑命令 · 改代码 · 搜内容 · 写文件 · 找路径 · 子任务 · 扩展工具 · 其他`，同时展示各类别**调用次数占比与累计执行耗时**，对应 `--c1..--c9` 与 `acm-pat-solid..acm-pat-grid` 9 套独立纹理）+ 过去 16 周工具演进趋势图**。

---

### 5.6 Tab 4：`上下文 (Context)` — 独立空间构成、逐项搜索检视与省空间模拟器

1. **结论先行横幅（必配精确匹配的一键 CTA）+ 顶栏同步控制栏：**
   - 顶部结论条直指当前全局第一大空间占用分区/条目与预计可释放轮数，右侧 **`定位最大占用项 →`（`ctx.cta.largest`）** 精确打开**当前全会话 Token 占用最高的第一条目**（确保横幅数字与打开条目 100% 一致；当初始规则超重时提供 **`编辑全局规则 →`** 直达设置页规则编辑器）。
   - 顶栏控制区：**对话/并行助手切换器** · **全局同步容量口径（`自动精简线 {cap}` ↔ `最大容量 {cap}`）** · **主视图切换（`面积图` ↔ `方格图`，`ctx.view.map` / `ctx.view.grid`）** · **诚实数据溯源图例（`精确` vs `估算 (真值总和对齐)`）** · 三项独立模板 + 一键剪贴板复制入口（`/context` 报告、**`Handoff Brief v2`** 与 **`Compaction Recovery Brief`**）。
2. **权威 7+1 语义分区融合模型（统一颜色槽位、SVG 纹理与诚实溯源）：**
   - **静态基线防溢出钳位与零 `NaN` 动态对齐：** 对 `> 32 MB` 超大日志采用 `256 KB` 首窗（统一维护三态有效首轮基线状态 **`'measured_turn1' | 'static_fallback_estimated' | 'unavailable'`**——存在真实第 1 轮 `PLANNER_RESPONSE` 时为 `'measured_turn1'`；已知 `usedTokens > 0` 但缺失首轮规划记录时以静态规则/技能估算值有界初始化 `B_fixed_turn1` 并标为 `'static_fallback_estimated'`；`usedTokens === null` 时为 `'unavailable'`；无检查点常规路径显式令 `B_fixed_raw = B_fixed_turn1`，杜绝未初始化或 `NaN`）+ 覆盖最新已完成压缩检查点的 `\n` 对齐活跃尾窗；单趟 $O(n)$ 扫描**显式剔除 `intent-only` 检查点**（`src/context-breakdown.ts:1129`），统一在事件入口将原始 `completed` 归一化为 `isCompactionCompleted`（同时兼容归一化字段 `isCompactionCompleted === true` 与原始夹具字段 `completed === true`）并遵循索引感知检查点基线规则（对齐 `ARCHITECTURE_DEV_SPEC.md` §3.2 与 `CC-17`）：**若活跃流首条记录（`i === 0`）即为已完成 `CHECKPOINT`（`isCompactionCompleted === true || completed === true`）且无前置 `PLANNER_RESPONSE`，直接确立初始压缩后基线；对于流中段（`i > 0`）的 `CHECKPOINT`，必须未显式处于未完成态（`isCompactionCompleted !== false && completed !== false`）且满足以下二者之一：`preTok === null` 并有显式完成标记及有效正 `postTok`；或前后计数可用且满足整数交叉乘积 `10 * post <= 7 * pre`（精确包容 `>= 30%` 降幅边界如 `90 -> 63`）降幅守卫**，方可按**事件序号 `idx > completedCheckpointIdx`** 更新 `B_fixed_post` 并取 `B_fixed_raw = min(B_fixed_turn1, B_fixed_post)`，执行**强制上界钳位 `B_fixed_eff = min(T_used_exact, max(0, B_fixed_raw))`**；动态余量 `T_dynamic = T_used_exact - B_fixed_eff` 采用中英自适应估算器 `ceil(asciiBytes / 3.8 + nonAsciiUtf8Bytes / 1.9)`（含多模态附件有界权重；Gemini 4 仅计入当前循环留存未剥离的思考字节 `W_thinking`）；当 `W_sum <= 0` 时安全回退 `100% T_dynamic → 'chat'`，否则经 Hamilton 最大余数法使 **`sum(7 个已用分区) === T_used_exact` 恒成立**。

   | 分区 Key (`ContextPartitionKey`) | 颜色槽位 | 矿物色名 | SVG 纹理 ID (`url(#...)`) | 折线虚线 / 形状标记 | 默认数据溯源（Priority-2 混合融合） | 通俗 `zh-CN` / `en` 标签 | 归因范围与防双计契约 |
   | --- | --- | --- | --- | --- | --- | --- | --- |
   | `'chat'` | `--c1` | 雾钢蓝 (`Fog Steel`) | `acm-pat-solid` | `none` / `●` | **`估算 (真值总和对齐)`** | `对话历史` / `Conversation` | 活跃分支 `USER_INPUT`、`PLANNER_RESPONSE.content`、`SYSTEM_MESSAGE`、压缩摘要及多模态附件权重 |
   | `'skills'` | `--c2` | 松针绿 (`Pine Sage`) | `acm-pat-sage` | `6 3` / `■` | **`估算 (真值总和对齐)`** *(附磁盘精确字节)* | `技能摘要目录` / `Skill Catalog` | **仅统计注入系统上下文的已安装 `SKILL.md` frontmatter 摘要目录**（按宿主优先级 `slug + realpath` 去重；对话中途通过工具读取的 `SKILL.md` 完整正文已计入 `'tool_results'`，**严禁在此重复计入**！） |
   | `'rules'` | `--c3` | 暖沙赭 (`Warm Sand`) | `acm-pat-hatch45` | `2 2` / `▲` | **`估算 (真值总和对齐)`** *(附磁盘精确字节)* | `项目与全局规则` / `Rules (GEMINI/AGENTS)` | 当前生效的全局规则文件 + 工作区层级 `AGENTS.md` / `GEMINI.md` |
   | `'tool_results'` | `--c4` | 尘陶红 (`Dusty Terracotta`) | `acm-pat-bayer` | `8 3 2 3` / `◆` | **`估算 (真值总和对齐)`** | `工具返回结果` / `Tool Outputs` | 活跃分支 `GENERIC` 工具返回输出（含按需读取的 `SKILL.md` 正文；同名工具聚合展示 `×N` 与单条展开） |
   | `'tool_calls'` | `--c5` | 岩青蓝 (`Slate Teal`) | `acm-pat-cross` | `12 3` / `▼` | **`估算 (真值总和对齐)`** | `工具调用与参数` / `Tool Calls & Args` | 活跃分支模型发起的 `tool_calls[].args` 调用参数权重（与静态工具 Schema 声明严格区分） |
   | `'system'` | `--c6` | 砾石灰 (`Stone Gray`) | `acm-pat-wash` | `4 4` / `✚` | **`估算 (真值总和对齐)`** | `系统与工具底座` / `System & Tool Schemas` | 钳位后静态基线 `B_fixed_eff` 扣除 `rules` 与 `skills` 目录后的系统提示词及内置/MCP 工具 Schema 残差 |
   | `'thinking'` | `--c7` | 浅雾灰 (`Cool Ash`) | `acm-pat-dots` | `1 3` / `★` | **`估算 (真值总和对齐)`** | `思考推理留存` / `Retained Thinking` | 当前上下文窗口内实际留存（未被宿主剥离）的思考推理内容占比 |
   | `'free'` | `--ed-control-border` | 空闲斜纹 (`Free Hatch`) | `acm-pat-free` | `-45°` 斜纹 | **`精确` (`Exact`)** *(当 `used` 与 `limit` 均为 `exact` 时)* | `剩余可用空间` / `Free Space` | `max(0, activeLimitTokens - usedTokens)`（`>= 100%` 溢出时为精确 `0`；任一操作数缺失为 `null` 时呈 `—`） |

3. **双切换主图（二级嵌套 `面积图` ↔ 恒定 `400` 格 `方格图`）+ 可读性无障碍联动：**
   - **面积图（`ctx.view.map`，二级嵌套 Squarify）：**
     - 有界感知缓动：`rawShare = limitTokens > 0 ? usedTokens / limitTokens : (usedTokens > 0 ? 1 : 0)`；`usedFrac = rawShare <= 0 ? 0 : (rawShare >= 1 ? 1 : Math.pow(rawShare, 0.35))`——`0%` 空会话渲染 100% `剩余可用空间` 块（零除零崩溃）；**`>= 100%` 溢出态下 `usedFrac = 1`，完全隐藏 `free` 块并在标题旁加盖 `1px` 矩形朱印 `已超上限 / Overflow` 徽章**。
     - 宽屏下渲染 **二级嵌套板块（分区框 → 内部均支持键盘 `tabindex="0"` / `Enter` 激活的 Top 具体文件/工具条目子块）**；当容器宽度 `< 480px` 或子块可用面积不足（`< subTileCount × 1500 px²`）时自动折叠为清晰的一级分区块，在 `<= 420px`（`360px AUX_PANE`）下转为双列/堆叠可读卡片（`[data-compact-tile="1"]`，**在色觉友好/纸墨模式下同样完整渲染对应 `<svg><rect fill="url(#acm-pat-*)"/></svg>` 纹理背景**），**确保每一个按钮块均有完整可读文字与 `aria-label`（零空白无名 `<button>`）**。
     - **悬停联动不降文字、纹理与方格对比度：** 启用 SVG `<pattern>` 纹理时，板块底衬统一采用纯实色 `--ed-surface` / `--ed-surface-well`（常态）与 `--ed-surface-active`（悬停/选中态）且叠加 **`0%` 同色相柔洗**（所有图案激活态门槛均为 `>= 3.00:1`；`Paper` 空闲纹 `acm-pat-free` 为 `3.184297:1`。仅图表系列标记激活态实测 **`>= 3.41:1`**——系列最差对为 `Light` 主题 `--c7` `#747D8C` `acm-pat-dots` 圆点纹对 `--ed-surface-active` `#E6E9EF` 实测 `3.4159:1`［四舍五入 `3.42:1`，`>= 3.00:1` WCAG 2.1 AA 1.4.11］）；悬停某一分区时（`.tm-dim`），面积图与方格图以高对比焦点外框/描边突出当前激活分区（仅在未启用 SVG 纹理的纯色模式下允许非焦点块微调纯色柔洗至 `--tile-wash-opacity: 0.04`，**绝不对已启用色觉友好/纸墨纹理的 `<svg><rect fill="url(#acm-pat-*)"/></svg>` 图案层施加低透明度淡化**），**严禁将非匹配文字、纹理笔画或有意义占据方格降透明度至 `< 3.0:1`！** 当叠加纸墨/色觉友好 SVG 纹理时，块内文字包裹 `90%` 表面色紧凑衬底以保证 `>= 4.88:1` 正文对比度。
   - **方格图（`ctx.view.grid`，`allocateWaffle400` 恒定 `400` 格分配器）：**
     - 宽屏 `50×8` / 窄屏 `25×16`（视觉紧凑网格支持指针悬停/点击联动，键盘 `tabindex="0"` 聚焦激活与 **`>= 24×24 CSS px`** WCAG 2.5.8 触控目标统一由紧邻同步的 **`7+1` 分区图例/胶囊按钮** 承载，彻底避免 `360px` 窄侧栏下 `25 × 24px = 600px` 的物理溢出冲突），严格区分权威确认零占用 `usedTokens === 0`（返回 `400` 格 `free`）与无任何观测证据的 `usedTokens == null` 且分区为空（返回 `null` / 不可用占位态，绝不把未知无数据伪渲染成 `400` 个空闲格！）；所有有效输入统一**按合并后单分区键及 `usedTokens`/`limitTokens` 逐项钳位至 `SAFE_TOK_CAP = 1e12`**（`7` 个已用分区总和 `partSum <= 7e12 << Number.MAX_SAFE_INTEGER`），若部分已分类分区之和小于权威 `usedTokens`（`0 < partSum < safeUsed`），先将未分类正残差归入 `'system'`（例如 `{ chat: 50 }, used: 80, limit: 100` 精确分配为 `{ chat: 200, system: 120, free: 80 }`）以对齐权威总占用，计算份额时先除后乘 `(tokens / denom) * 400`（防止 `1e308` 乘法溢出 `NaN` 及空闲格错配），占用格实色 `opacity: 1`。
     - 分母取 `denom = Math.max(usedTokens, limitTokens, 1)`：先为每个 `tokens > 0` 的非空分区保底分配 `1` 格（`tokens === 0` 的空桶与 `>= 100%` 溢出时的 `free` 桶严格为 **`0` 格**，绝不产生负数格！），剩余格数按 Hamilton 最大余数分配；若保底导致超出则从最大桶借回——**数学恒等保证在 `0%`、`99.7%`、`103.7%` 等任意输入下各分区与 `free` 桶比例精确且 `sum(cells) === 400` 恒成立**。
4. **4 维健康评分环（0–100）+ 显式加权公式 + 向下取整剩余轮次预测：**
   - 4 个子维度（`ctx.health.facets`）：`round(0.30 × 缓存复用 + 0.20 × 起步轻重 + 0.25 × 增长节奏 + 0.25 × 运行稳定)`（显示总分严格由四项子分按该权重公式实时算得，零手写脱节常量！）；`0` 调用新会话展示 `—` 待采样态而非虚假满分；剩余轮次严格按 `Math.floor(max(0, activeLimitTokens - usedTokens) / medianTurnGrowth)` 基于当前激活 `activeLimitTokens`（`PRD` 与 `ARCHITECTURE_DEV_SPEC` 统一口径）实时重算。
5. **可搜索全量逐项明细表 + 抽屉 3（非模态 `ctxtext` 实时本地文本与图片缩略图瞬态预览）：**
   - 彻底取消 Top-3/Top-5 截断，完整覆盖规则文件、技能目录、具体工具调用与返回、长对话轮次及本地多模态图片附件条目，支持分区芯片过滤、IME 安全关键词搜索与按估算 Token / 精确字节/轮次排序。
   - 点击任意行或二级面积子块打开非模态 `ctxtext` 抽屉：顶部固定徽章 **`实时读取本地内容 · 不另存副本`（`ctx.inspector.badge`）**；文本按 **`<= 20,000` UTF-16 码元字素安全切片分页**（第 1 页严格 `<= 20,000` 码元并自动避开高位代理项与组合音标边界），对本地 `brain` / `transcript` 关联的图片附件返回**纯内存瞬态本地缩略图预览**（`data:image/...` 内联限流 `<= 256 KiB`，零外部网络请求、**零磁盘或 Memento 持久化**；当 `privacyMasked === true` 时替换为 **`[已打码图片 / Masked Image]`** 占位卡片，关闭抽屉或开启打码时立即从 `#acmPersistentDrawerRoot` DOM 与内存中彻底销毁）；全路径执行 §2.3 跨块滑动窗口 100% 无条件全类别密钥脱敏、`mcp_config` 仅展脱敏键名摘要、`privacyMasked` 开启时同步替换为 `[已打码]` / `[Masked]`，底部提供**三类真实可触发瘦身操作**（规则项 → 跳至设置页全局规则编辑器对应文件；超大工具输出 → 一键带入省空间模拟器的裁剪档位并定位所属轮次；对话过深 → 一键复制 `Handoff Brief v2`）。
6. **模型压缩上限感知的「省空间建议模拟」（`ctx.tuning.title`，Counterfactual Space-Saving Simulator）：**
   - **严禁跨模型硬编码阈值（全套文档统一锚定 `compactionLimit`）：** 自动精简水位候选区间严格按当前会话模型的压缩上限 **`compactionLimit`** 动态缩放为 **`0.45 .. 0.92 × compactionLimit`**（例如在 `512K` 压缩上限的 Gemini 4 会话上无论当前切换 `512K` 或 `1M` 展示口径，候选压缩阈值均稳定在 **`~230K .. 471K`**；在 `200K` 上限的 Claude 会话上仅搜索 **`90K .. 184K`** 区间，**绝不推荐荒谬超界的 `260K`！**）。
   - **双调节维度与 `src/pricing-store.ts` 精确模型费率：** 同时支持 **(1) 自动精简触发水位模拟** 与 **(2) 超大工具返回结果裁剪阈值模拟（含 `不裁剪 / >32K / >16K / >8K / >4K` 完整档位）**；严格代入当前模型对应日期的真实 `input / cacheRead / cacheWrite / output` 费率（Gemini 4 Carbon `$4/$0.20/$20`、Neon `$3/$0.15/$15`、Claude Opus 5.5 `$4/$0.20/$20` + `cacheWrite5m $5/1h $8 [NEW v2.1]`、Sonnet 5.5 `$2/$0.10/$10` + `cacheWrite5m $2.50/1h $4 [NEW v2.1]`，绝不硬编码通用 `0.1×`），绘制不透明度 `0.15` 纯平铺单色面积收益图（零 `<linearGradient>`）并附显著免责声明：`"仅基于历史调用字数、费率与耗时回放估算，不评估精简后上下文细节保留质量"`。
   - **条件式 Claude 缓存窗口对比：** 仅当本地累计 `>= 50` 次 Claude 调用时才展示 `5 分钟 vs 1 小时` 缓存盈亏平衡分析；对 Gemini 4 会话永不显示。

---

### 5.7 Tab 5：`用量与费用 (Usage & Cost)` — 53 周本地日历热力图、10 币种与 `1×` 接口价省钱对账单
1. **状态感知结论先行横幅（必配精确执行的一键 CTA）+ 多维时间/来源筛选：**
   - **严格维持 `1×` 公开/自定义 API 列表价口径：** 本标签页所有花费、排行榜与高级订阅回本参考评估均严格按 **`1×` 公开 API 参考单价（或用户自定义单价）** 真实累加对账（**绝不乘以订阅配额池内部模型倍率 `3×`，也绝不用 `0.24` 缩放因子或反推比例伪造账单！**）。
   - 顶部结论条汇总所选周期真实累加参考花费与上文缓存净节省额（或净写入投入）；右侧**必配与文案严格一致的一键 CTA**（存在未定价模型调用时显示 **`补齐 N 个模型单价 →`** 打开设价弹窗；已全部定价时显示 **`导出当前账单 (CSV) →`** 直接执行真实账单导出）。支持 `今日 / 24h / 7d / 30d / 90d / 全部 / 自定义（30–3,650 天）` 与 `全部 / App / IDE / CLI`。
2. **过去一年活跃度（`371 个本地自然日` × `53–54` 周一对齐 ISO 周列 DST 安全热力图）：**
   - 使用本地日历算术 `new Date(y, m, d - offset)` 构建精确覆盖 `371` 个连续本地自然日的 **`7 行（周一 = 第 0 行 .. 周日 = 第 6 行）× 53–54 列`** 网格（当窗口首日恰为周一时为 `53` 列；首日为周二至周日时自动扩展为 `54` 列，**首尾非整周空白槽位渲染为非交互、不可聚焦的装饰占位格 `<div aria-hidden="true">`**），**确保全部 `371` 个真实日期按钮严格落入其真实本地星期行**（彻底杜绝按数组下标硬塞导致周二落入周一行的星期错位，并免疫夏令时 `23h/25h` 与 `UTC+05:30` 半时区漂移）；顶部带月份刻度头、挂载后自动滚至最新一周，星期缩写列为 `T/T` 与 `S/S` 提供完整无障碍 `aria-label`。
   - **`用量 / 花费 / 请求数` 三指标真实独立着色与单日钻取：** 严格按每日真实聚合的 Token、参考花费、请求次数独立计算四分位阶梯 `h0..h4`；**全部 `371` 个真实自然日单元格**均具备 `1px`（静默日 `lvl === 0` 采用 `--ed-control-border >= 3.18:1`、活跃日采用 `--h-stroke >= 3.15:1`）清晰边框、`>= 24×24 CSS px` 尺寸、`tabindex="0"` 键盘导航及含**完整星期名 + `YYYY-MM-DD` + 精确数值**的 `aria-label`，点击或按 `Enter` 展开该日期的分模型/分来源/分项目明细拆解。
   - **修复暗色/松烟反相图例措辞：** 图例统一采用 **`少 / 低活跃 [h0..h4 色块] 多 / 高活跃`**（`Less [h0..h4] More`，或“右端更亮/更醒目代表越活跃”），**严禁写 `"颜色越深越活跃" / "darker = more active"`**。
3. **真实逐笔对账的缓存省钱对比开关（`usage.costToggle`，零反推百分比）：**
   - **`实际参考花费（含缓存优惠）` ↔ `无缓存列表原价（省 {p}%）`**——两者均由底层真实调用记录分别按 `costWithCache` 与 `costWithoutCache` 逐笔求和（先求和再舍入）动态算得 `{p}%`（若为净写入投入则显示 `缓存写入净投入 +{p}%`；当存在部分未定价模型调用时，**含缓存实际花费与无缓存 `1×` 列表原价两个口径均必须同步保留 `+` 部分计费标记**）。
4. **完整 D5 10 币种契约、自定义价格表单校验与未定价模型透明核算：**
   - 100% 遵循 `src/core/currency.ts`（含 `standard` / `compact` / `call` / `rate` 全部微额模式精确对齐，不自行发明冲突的小数位规则）：`USD ($，2 位)`、`CNY (¥，标准与紧凑均为 2 位小数，src/core/currency.ts:121)`、`EUR (€，2 位)`、`JPY (JP¥，0 位小数)`、`GBP (£，2 位)`、`KRW (₩，0 位小数)`、`HKD (HK$，2 位)`、`TWD (NT$，标准 2 位 / 紧凑 0 位)`、`CAD (CA$，2 位)`、`AUD (A$，2 位)`。自定义设价弹窗中留空字段恢复默认/未定价（绝不把空字符串存成免费 `$0`！），支持缓存读/写单价配置，「取消」按钮采用 `type="button"` 不触发校验提交。
   - **未定价调用防误导规则：** 聚合账单同时携带 `pricedSubtotal` 与 `unpricedCallCount`——当存在部分未定价调用时显示 **`+` 部分计费徽章**；若某天/某筛选集**全部为未定价调用**，界面与 CSV/JSON/MD 导出必须输出 **`—` / `null`（未定价）**，**绝不伪造误导性的 `$0.00`！**
5. **100% 保留 `v1.18.4` 排行榜、高级订阅评估与安全导出：**
   - 完整保留 **项目/工作区花费榜**（历史无法归属行标为 `Unattributed`）、**并行协作任务组直接花费 vs 含子任务总花费**、**Orchestrator 映射计价 vs 严格计价模式（Mapped vs Strict）**、自定义费率表、**可折叠高级订阅回本参考评估（Advanced Plan ROI，附非官方账单参考免责声明）**、空白前缀安全的 **Markdown / CSV / JSON** 导出及两步确认清空历史保护。

---

### 5.8 Tab 6：`配额 (Quotas)` — 剩余优先、实证池权重双口径容量、Active/EWMA 预测与周期对齐表
1. **状态感知结论先行横幅（必配一键 CTA）+ 全局默认 `剩余优先 (Left)`：**
   - 顶部结论条汇总当前活跃账号各周期额度余裕或预警（当某池 `>= 85%` 已用时明确发出高危预警，绝不误报“健康”），右侧**必配一键 CTA**（存在高危/偏快池提供 **`查看消耗走势 →`**，充裕态提供 **`切换周期对齐表 →`** 或 **`校准配额 →`**）。
   - 提供 **`剩余优先 ↔ 已用占比`（`quota.direction`）** 全局切换，实时同步至全部 4 个 GUI 常驻表面。
2. **严格按 `usedPct` 着色、双色光晕 `.q-elapsed` 竖线与统一节奏死区：**
   - **配额条颜色严格仅由已用比例 `usedPct` 决定（零误报）：**
     - `usedPct < 65%`（即剩余 `> 35%`，含已用 `59%` / `64%` 的健康 Claude/Gemini 池）：**统一渲染沉静石墨色 `--ed-chrome-fill`**（**严禁因为 `pace > 0` 而将仅用 59% 的健康配额条误染成琥珀警告色！**）；
     - `65% <= usedPct < 85%`：转暖琥珀 `--ed-warn`（色觉友好/纸墨纹理下叠加 `acm-pat-warn-hatch` `45°` 斜纹）；
     - `usedPct >= 85%`：转高危陶红/朱印 `--ed-danger`（叠加 `acm-pat-danger-cross` 交叉纹 + `1px` 矩形朱印徽章）。
   - **双色光晕 `.q-elapsed` 已过时间竖线：** 采用 `1px` `--ed-ink` 核心线 + 两侧各 `1px` `--ed-surface` 护边光晕（上下微出挑 `±2px`），确保在所有 8 态下无论落在已填充条还是空底槽上双色组合的可辨识部件均清晰满足 `> 3.0:1` 无障碍非文本对比度（例如在 `Paper` 主题真实令牌下：`--ed-surface #EAE7E0` 浅色护边光晕对 `--ed-chrome-fill #2F3A3C` 石墨填充条达到 **`9.49:1`［`9.4930:1`］**，弥补 `--ed-ink #2B2A24` 深色核心线对 `#2F3A3C` 仅 **`1.23:1`［`1.2275:1`］**；而 `--ed-ink #2B2A24` 核心线对 `--ed-surface-well #E4E0D8` 凹槽底轨达 **`10.93:1`［`10.9311:1`］**、对 `--ed-surface-active #DDD8CE` 达 **`10.13:1`［`10.1331:1`］**、对 `--ed-border #CAC7C1` 未填充细轨达 **`8.53:1`［`8.5315:1`］**，全 8 态主填充与底槽有效对比度达 `8.53:1–14.87:1`）。
   - **全局统一节奏死区（Pace Deadband）：** 令 `paceDelta = usedPct - elapsedPct`：`|paceDelta| <= 5%` 显示 `消耗与时间进度一致`（`quota.pace.on`）；`paceDelta < -5%` 显示 `消耗比时间进度慢 {p}%（额度充裕）`（`quota.pace.under`）；`+5% < paceDelta <= +15%` 显示 `消耗比时间进度快 {p}%（注意节奏）`（`quota.pace.over`）；`paceDelta > +15%` 标记显著偏快提醒徽章。
3. **实证共享配额池权重模型与 `QuotaValuationBasis` 双口径容量折算（基于本机 `1,047` 次调用实证与社区交叉核验）：**
   - **Antigravity Gemini 共享池：样本与估值假设分列：**
     1. **全家族 1:1 共享池与 `7d ≈ 4.000× 5h` 实证标定比例：** `Gemini 4 Neon`、`Hydrogen`、`Carbon`、`Argon` 与 `Orchestrator` 共享同一订阅配额池（7 位小数 `remainingFraction` 与 `resetTime` 同步跳动），本机实测 `Δq_5h / Δq_7d = 3.99996×` 支持 **`7d = 4.000× 5h`** 标定比例（作为经实测支持的客户端校准模型，不宣称为官方永久固定承诺）；全 `1M` 上下文窗口扣额费率平坦（**不存在 `>200K` 长上文双倍加价**）。
     2. **池内模型与 Orchestrator 路由非对称扣额权重：** `Neon`（`$3/$0.15/$15`）与 `Hydrogen`（`$1.50/$0.075/$7.50`）以 **`w = 1.0×` 自身公开 API 价**作默认估值（本次 `1,047` 次样本只有 Carbon 与 Neon，未独立标定 Hydrogen）；**`Carbon`（`$4/$0.20/$20`）按 `w_Carbon ≈ 3.0×` 自身公开 API 价扣减配额**（等效 `~$12/$0.60/$60` 池基准单位，即每 Token 消耗约为 `Neon` 的 **`4.0×`**；`Argon` 默认取旗舰同级先验 `w_Argon = 3.0`，支持用户校准）。**`Orchestrator` 路由权重规则（对齐 `src/pricing-store.ts:185`）：** 在 `'mapped'` 映射计价模式下，`Orchestrator (Carbon)` / `Orchestrator (Argon)` 继承 **`w = 3.0`**，`Orchestrator (Neon)` / `Orchestrator (Hydrogen)` 继承 **`w = 1.0`**；在 `'strict'` 未定价路由模式下（或遇到未知模型权重、配对消耗 `ΣΔq === 0` 时），不作臆测除法，如实输出 `—`（不可用）或附 `+` 部分未定价路由标记。以 `Google AI Ultra (20x)` 为例，池基准容量约为 **`5h ~$600 / 7d ~$2,400`（`Neon 1×` 等效）**，若全用 `Carbon` 则折合 **`5h ~$200 / 7d ~$800`（`Carbon 1×` API-$）**（以下是社区套餐对照、非本机实测：`5x` 档约 `$158 / $633`，`1x Pro` 档约 `$30 / $120` Neon vs `$10 / $40` Carbon）。
     3. **冷缓存未命中在提示词输入侧的 `20×` 扣额倍率：** 因 Gemini 4 缓存读取享 `95%` 折扣（`0.05×` 输入价），**针对受影响的提示词输入 Token（prompt input tokens）而言**，`0%` 复用的冷未命中输入消耗的池配额是热缓存输入 Token 的 **`20×`**（注：严格限定于提示词输入部分，不夸大为含输出 Token 在内的整轮总费用倍数）。
   - **规范化双口径容量切换（`QuotaValuationBasis`：`actual_api_1x` ↔ `pool_baseline_weighted`）：**
     - **`按实测接口价 (1× API-$)`（`actual_api_1x`）：** 当已定价调用配对消耗 $\sum \Delta q > 0$ 时，$C_{\text{raw}} = \frac{\sum \Delta \text{cost}_m}{\sum \Delta q}$，反映按当前混合模型实际 `1×` 公开 API 价格跑出的等效美元上限；
     - **`按池基准额度 (Neon 1× 等效)`（`pool_baseline_weighted`）：** 当 $\sum \Delta q > 0$ 且当前活跃模型具备有效正权重 $w_{\text{active}} > 0$ 时：
       $$C_{\text{pool}} = \frac{\sum (w_m \cdot \Delta \text{cost}_m)}{\sum \Delta q}, \qquad \text{当前模型剩余可跑价值 (Active-Model Runway)} = \frac{q_{\text{rem}} \cdot C_{\text{pool}}}{w_{\text{active}}}$$
       既提供不受 `Neon ↔ Carbon` 比例波动干扰的稳定池基准容量 $C_{\text{pool}}$，又实时换算出按当前选中模型还能跑多少 `1×` API 美元工作量（对齐表格的容量列排序严格跟随当前选中的估值口径）。
   - **通俗双层 `?` 解释卡与非官方实测系数免责声明：** 通俗层（严守 `PlainCopyLint`）直白解释共享池内 `Carbon` 扣额速度约为 `Neon` 的 `3 倍接口价（每词元约 4 倍）`、冷缓存输入词元消耗为热缓存输入词元的 `20 倍`；技术底栏列出 $C_{\text{pool}}$ 公式并附显著声明：*“模型扣额权重（如 Carbon ~3× API 价、Argon 3× 先验）与 7d = 4× 5h 比例为客户端实测参考模型，非 Google 官方公布费率，平台可能随时动态调整；配额耗尽后使用 AI Credits（`<= 0%` 赠金超额段）的扣费倍率在无本地超额样本前保持未验证标注，不做臆测。”*
   - **`QuotaCapEstimator` v2 四项底层精度加固规格（`src/core/quota-cap-estimator.ts` & `quota-cap-runtime.ts`）：**
     1. **按池加权缩水判定与统一无缩放 `L1 >= 0.15 - 1e-9` 模型结构漂移识别：** 在 `QuotaCapSettledCycle` 上持久化紧凑 `modelCosts` 与加权配对花费；基于消除模型倍率干扰后的 $C_{\text{pool}}$ 判定 `'shrunk' / 'expanded'`，且**全套文档统一定义带 IEEE-754 浮点边界容差（`L1_MIX_SHIFT_EPS = 1e-9`）的无 `1/2` 缩放模型花费占比 L1 距离 $\text{L1} = \sum_m |s_{m,\text{cur}} - s_{m,\text{base}}| \ge 0.15 - 10^{-9}$**（`L1 >= 0.15 - 1e-9`，确保精确 `0.15` 迁移在浮点计算得 `0.14999999999999997` 时稳定触发；或平均权重漂移 $|\Delta \bar{w}| / \bar{w}_{\text{base}} \ge 0.15 - 10^{-9}$）时精确触发 `mix_shift_likely`（`model_shift`），彻底根除两次均以 `Carbon` 为主但占比变化时的虚假 `'shrunk'` 误报；
     2. **输出双投影字段：** 在 `QuotaCapProjection` 上同步暴露 `impliedPoolBaselineCapUsd` 与 `activeModelRemainingUsd`；
     3. **`7d` 周池两处 `10m → 60m` 滞后宽限期同步扩展：** 鉴于周池分数步进比 `5h` 池慢 `4×`，将 `src/core/quota-cap-estimator.ts` 中 **`L996-1005` 待配对挂起花费过期宽限（pending expiry）与 `L2831` 延迟采集丢弃阈值（late-ingestion discard）两处针对 `7d` 周池的门限同步从 `10m` 提升至 `60m`**（`5h` 池保持 `10m`，整体仍受 `2h` 离线断档上界保护）；
     4. **单已知账号本地 CLI 花费协同配对：** 当本机仅登录唯一经验证 Google 账号时，支持同时间窗 `~/.gemini/antigravity-cli` 本地调用参与配对（多账号环境隔离检疫或显式标记 `concurrentUnpairedCliActivity`），消除并行跑 `agy` CLI 导致 App 估算容量虚低 `15%–20%` 的偏差。
4. **`卡片视图 ↔ 周期对齐表格（5 小时 / 7 天 / 其他）` 双视图（100% 补齐 Magpie 对齐表）：**
   - 周期对齐表按账号与模型组对齐展示 **`5 小时` / `7 天` / `其他（月度/专项池）`** 三列，单元格内保留紧凑进度条与 `.q-elapsed` 时间刻线，支持 **3 态列头排序（默认 / 升序 / 降序，切换池不丢失键盘焦点）** 与多账号并排检视；英文模式下全面使用半角英文标点。
5. **账号隔离的配额消耗走势图（`quota.curve`）与显式严格优先级 Active-Segment / EWMA OLS 预测：**
   - **合法闭合 SVG 渲染：** 绘制剩余 `%` 随周期时间变化曲线（`7d` 周期严格使用 `10,080 分钟` 真实时间轴），包含 **`现在 (Now)` 垂直基准线**、**周期重置断线标记（Reset Break）**、**历史周期选择器**、**悬停十字准星读数（后台轮询重绘时保持当前激活准星百分比读数不丢失）** 及在含 `0.15` 底洗色重叠处未舍入对比度仍严格 `>= 3.00:1` 的 **实测走势线与虚线均匀消耗参考线 / 预测线**（通俗模式下图表 `aria-label` 严禁泄漏 `OLS` 缩写）。
   - **严格按账号/池/时间窗/周期键隔离：** 曲线键显式纳入时间窗口类型 **`windowKind`（`'5h' | '7d' | 'custom'`，`[EXTENDED IN v2.1]` 扩展 `src/quota-runway.ts:65,392,403` 的 `QuotaWindowKind` 与 `normalizeWindowKind` 以独立保留 `'custom'` 窗口而绝不将其坍缩为 `'5h'`）**，统一按四段竖线分隔键 **`${accountKey}|${poolId}|${windowKind}|${resetEpochKey}`**（即含 `accountHash`、`backend`/`poolId`、**`windowKind`** 与 `resetEpoch`）严格隔离存储——**彻底防止共享 Gemini 配额池在 `5h`、`7d` 或 `custom` 重置时刻恰巧重合时发生历史序列键碰撞**，同时切换账号绝不混算 Account A 与 B（未验证归属账号的纯 CLI `agy usage` 读数独立标记，绝不强行绑定到具名 App 账号会话）。
   - **严格自顶向下互斥的 7 态判定优先级（`[NEW v2.1]` 含第 4 级未知重置时刻前置拦截，100% 对齐 `README.md`、`ARCHITECTURE_DEV_SPEC.md` §5.2、`TEST_TOS_CROSSPLATFORM_PLAN.md` `CC-33` 与 `src/quota-runway.ts:58,953-958`）：**
     1. **`'reset_pending'`（`Number.isFinite(resetAtMs) && resetAtMs > 0 && nowMs >= resetAtMs`，对齐 `src/quota-runway.ts:953`）：** 周期已到重置时刻但宿主尚未刷新新周期，显示 **`"已到重置时间，等待配额刷新"` / `"Reset pending"`**（绝不在刚过重置时刻把旧平坦序列误判为新周期安全！）；
     2. **`'exhausted'`（`remainingPct <= 0`）：** 直接显示 **`"当前周期配额已耗尽，等待重置"` / `"Quota exhausted until reset"`**；
     3. **`'insufficient_samples'`：** 当前活跃周期内不同时间戳有效观测点 `< 3`、跨度不足（`5h` 池 `< 1h`、`7d` 池 `< 24h`）、方差 `S_xx <= 1e-6`、最新点距今 `> 30m`，或旧活跃段推算零点已过但余量尚多（`tZero !== null && tZero <= nowMs && remainingPct > 5`），显示 **`"采样积累或静置恢复中，待新样本更新"` / `"Collecting samples"`**；
     4. **`'reset_time_unknown'`（`!Number.isFinite(resetAtMs) || resetAtMs <= 0`，`[NEW v2.1]` 升级替换 v1 `src/quota-runway.ts:956-958` 未知重置时刻归入 `'at_risk'` 的旧分支，严格先于分支 5–7 判定；有限时钟算法分支并不等于可选 UI 状态；内联原型只提供 `Calm` / `Alert` 两个预设，本未知重置分支由生产 TypeScript 与 `CC-33` 门禁强制校核）：** 当宿主未返回有效有限重置时刻时，一律在此先行拦截并归为 **`'reset_time_unknown'`**（若满足采样门禁且 `tZero !== null && tZero > nowMs` 可展示不绑定重置对比的预计用尽时刻，否则提示 **`"重置时间未知，等待配额刷新"` / `"Reset time unknown"`**，**绝不落入 `'stale_projection_reanchoring'` 或 `'safe_until_reset'`！**）；
     5. **`'depletes_before_reset'`（`Number.isFinite(resetAtMs) && resetAtMs > nowMs && tZero !== null && nowMs < tZero && tZero < resetAtMs`）：** 在已确认有限未来 `resetAtMs > nowMs` 前提下计算整周期斜率 $m_{\text{cycle}}$ 与近期活跃段 / EWMA 斜率 $m_{\text{recent}}$，取 $m = \min(m_{\text{cycle}}, m_{\text{recent}})$；**仅当 `m < -1e-9` 时才计算整数毫秒 `tZero`**，凡预测零点位于已知未来的重置前区间 **`nowMs < tZero < resetAtMs`**（**包含剩余 `1%` 等低余量但零点仍在未来的新鲜消耗序列！**），一律优先输出 **`按当前消耗节奏预计 {time} 用完`（`quota.eta.deplete`）**；
     6. **`'stale_projection_reanchoring'`（`Number.isFinite(resetAtMs) && resetAtMs > nowMs && tZero !== null && tZero <= nowMs`）：** 在已知有限未来 `resetAtMs > nowMs` 下，严格仅限推算零点**已过或恰达当前时刻（`tZero <= nowMs`）**且当前低余量（`0 < remainingPct <= 5`）尚未归零的重锚定态，显示 **`"接近耗尽（随时可能触发限流）"`**（**绝不拦截未来 `tZero > nowMs` 的正常耗尽预测，也绝不误报 `"可撑至重置"`！**）；
     7. **`'safe_until_reset'`（对齐 `src/quota-runway.ts:58`）：** 仅在已知有限未来重置时刻（`Number.isFinite(resetAtMs) && resetAtMs > nowMs`）、`remainingPct > 0` 且 `tZero === null || tZero >= resetAtMs` 时触发，输出 **`按当前静默节奏可撑至重置`（`quota.eta.safe`）**。
6. **100% 保留 `v1.18.4` 账号与模型管理能力：**
   - 保留真实字符串脱敏的账号身份卡、**一键锁定/解锁基准（Pin / Unpin Baseline）**、**周活跃工时预测（Weekly Active-Hours Forecast，在本地自然日午夜、UTC 整点与时区偏移变化处三重切分，按 `(civilDate, utcHour, utcOffsetMin)` 保留浮点小时数，精确兼容夏令时、Lord Howe `+10:30/+11:00` 及 `UTC+05:30` 半时区，移除整数天-小时舍入）**、可折叠历史周期记录、**`agy usage --json` 一键校准**、AI Credits 与账单日设置、**实时 Orchestrator 设置**，以及**严格对齐 `src/pricing-store.ts` 现存单价（`$0.20/$0.10` Claude 缓存读）与池权重的可折叠完整模型规格目录**。

---

### 5.9 Tab 7：`设置 (Settings)` 与顶栏 `ⓘ 关于 (About)`
保留全部 7 个历史锚点 ID（`#updatesSettingsCard`、`#settings-cdp-card`、`#globalRulesCard`、`#storageHealthCard`、`#quotaNotifyInput` 等）：
1. **首卡 — 版本、更新与安全重载（`#updatesSettingsCard`）：**
   - 展示当前版本、`buildId`、远端 GitHub Release 更新检测、Sidecar 健康探针状态（含假死检测提示）及安全重载链接 `[Antigravity Context Monitor](customization://antigravity-context-monitor)`（提示用户**关闭再重新开启**，严禁强杀宿主）；检测到同机 `< 2.0.0` 旧版实例或旧版残留 VSIX 时展示非破坏性升级/清理指引。
2. **卡片二 — `Antigravity 悬浮增强启动器` 与悬浮入口（`#settings-cdp-card`，`settings.launcher`）：**
   - 通俗模式下标题采用零黑话友好名称 **`Antigravity 悬浮增强启动器`**（真实磁盘路径如 `/Applications/Antigravity (CDP).app` 独立置于 `<code>` 路径展示栏，不混入普通散文文案）；独立开关 `窗口右上角浮条` 与 `输入框进度环`（含 **`26px / 28px / 30px / 32px` 四档可选 CSS 尺寸预设**）。
   - **三平台零魔改启动器细节与冲突提醒：**
     - **macOS：** `/Applications/Antigravity (CDP).app`（无权限回退 `~/Applications` 并清理旧副本），`CDP` 角标 `.icns`，前台激活确认弹窗**默认按钮恒为 `取消 (Cancel)`**，15s 无竞态退出等待及访达拖入程序坞指引。
     - **Windows：** 自动探测本地与本地化 OneDrive 桌面（含 **`%OneDrive%\桌面`** 等多语种目录）、8.3 短路径规范化与显式 UTF-8 PowerShell 输出，生成直连 `.lnk` 快捷方式（校验新快捷方式落盘成功后再清理旧启动脚本）；**显式展示 Windows 托盘驻留冲突提示**：若无参数启动的 `Antigravity.exe` 仍驻留在系统托盘，直接双击 `.lnk` 会被已有进程静默吞掉调试端口参数，请用户先从系统托盘完全退出 Antigravity 再通过增强启动器打开，随后点击「重新检测」。
     - **Linux：** `.desktop`（`StartupWMClass=Antigravity` + Wayland `app_id` 说明）+ `~/.local/bin/antigravity-cdp`（全面覆盖标准安装、**Snap `current/common` `DevToolsActivePort`**、Flatpak 及持久化 `APPIMAGE` 环境变量路径，移除启动器时附桌面取消固定提醒）。
3. **卡片三 — 外观主题、正交色觉无障碍、双语域与显示偏好：**
   - **4 大主主题 + 实时跟随系统：** `亮色 (Light)` · `暗色 (Dark)` · **`宣纸 (Paper)`** · **`松烟 (Ink)`** + `跟随系统 (auto)`（绑定实时 `matchMedia('(prefers-color-scheme: dark)')` 监听器，支持用户任选配对 **`亮 ↔ 暗`** 或 **`宣纸 ↔ 松烟`**；当宿主开启系统/IDE 高对比度 `hc-dark` / `hc-light` / `forced-colors` 时自动以最高优先级接管）。
   - **独立正交无障碍开关：** **`色觉友好纹理`（`settings.a11y`，`data-a11y-pattern="true"`）**，可叠加于上述任意 4 大主题之上。
   - **文案表达风格：** **`通俗直白（默认） ↔ 开发者术语`（`settings.register`）** 全局即时切换（同步刷新打开中的抽屉、健康维度、图表标题与悬浮表面）。
   - **语言、币种与阈值：** 语言（`自动 auto / 简体中文 zh / English en / 双语 both`） · `剩余优先 / 已用占比` · D5 10 币种与自定义汇率 · 中文紧凑 `万/亿` 单位 · 统一告警阈值（默认 `65% / 85%`） · 原生面板顶栏开关（`appShowNativeHudBar` / `ideShowNativeHudBar`）与配额价值显示开关（`showQuotaValue`）。
4. **卡片四 — Antigravity 四路径全局规则单文件安全编辑器（`#globalRulesCard`）：**
   - 完整支持 4 个官方全局规则路径切换与单文件编辑：`~/.gemini/GEMINI.md`、`~/.gemini/AGENTS.md`、`~/.gemini/config/GEMINI.md`、`~/.gemini/config/AGENTS.md`（若展示工作区规则只读参考项如 `<repo>/AGENTS.md`，所有尖括号必须严格 HTML 转义，杜绝 `<repo>` 被解析为非法标签吞字！）。
   - **防误覆写与轮询保护：** 编辑框含未保存修改（dirty draft）时，4 秒后台轮询绝不重置编辑框内容；保存前执行 **空内容二次确认保护（Blank-Save Guard）** 与 **磁盘 `mtime` 版本冲突检测**，编辑前实时展示完整路径、UTF-8 精确字节数与估算上下文占用。
5. **卡片五 — 本地数据占用、清理与配置备份/诊断（`#storageHealthCard`，`settings.storage`）：**
   - 实时展示 `state-v1.json` 当前字节数（对照 `<= 1.5 MB` 门禁）、`telemetry-v2/` 分片健康度、IDE `globalState` 占用与清理屏障状态（**所有在线运行中的 `v2` IDE 扩展宿主恒保持 `'deferred_coexistence'`**，停止写入膨胀键且绝不在进程内调用 `Memento.update(key, undefined)`；仅在离线零宿主 CLI/安装器维护通道核实零活跃 IDE 扩展宿主/`state.vscdb` 写入进程且零已安装 `< 2.0.0` `v1` 扩展、并同时持有 `state.vscdb` 独占 SQLite `BEGIN IMMEDIATE` 写锁与 `state-v1.json.lock`，在精确的扩展命名空间 JSON 行中只删已迁移且摘要吻合的属性，保留同一行的偏好和未知成员及其他行；再对该扩展精确行范围校验 `COALESCE(SUM(length(CAST(value AS BLOB))), 0) <= 65536`）、活跃工作区数与栅栏锁状态；提供一键清理孤儿临时桶、白名单 JSON 配置导出/导入（**导入时通过共享解码器强制剥离 `appTopBarEnabled`、`appComposerRingEnabled`、`cdpOverlay*`、`cdpTopBarDensity` 整族本机 CDP 授权与密度键，杜绝跨机未经本机授权静默开启 CDP**）及全量脱敏诊断包导出。
6. **顶栏 `ⓘ 关于 (About)`：** 单一信息源版本与更新状态、`AGENTS.md` 一句话安装提示、三端支持徽章、7 标签功能导览、客观技术安全边界说明与 MIT 开源仓库链接。

---

### 5.10 `v1.18.4 → v2.1` 100% 零回归能力保留核对表

| `v1.18.4` 已发布核心能力（对照 `PRODUCT.md` / `DESIGN.md`） | `v2.0 / v2.1` 保留位置与增强状态 |
| --- | --- |
| **D9 三字段主对话焦点锁**（`observedHostFocus`、`lockedRootId`、`inspectedMemberId`、`锁定主对话`、子助手检视横幅、`← 返回主对话`） | **100% 保留**（§5.2、§5.3 顶栏与概览主控栏，联动 7 标签与悬浮表面） |
| **18 个历史标签别名 + 7 个设置/槽位锚点**（含 `'gm-data'`、`'chat-history'`、`'account'`、`'accounts'`、`slot-activity/pricing/profile` 等） | **100% 保留**（§5.1 `src/core/tab-routes.ts` 全量超集路由表） |
| **`Compaction Recovery Brief`、`Handoff Brief v2`、`/context` 报告一键复制** | **100% 保留并增强**（§5.3 `概览` 与 §5.6 `上下文` 双入口，接入真实字符串隐私打码） |
| **`Orchestrator Split` 路由标识、Mapped vs Strict 计价与实时 Orchestrator 设置** | **100% 保留**（§5.3 `概览`、§5.4 `请求`、§5.7 `用量与费用`、§5.8 `配额`） |
| **四路径全局规则编辑器**（`~/.gemini/{config/,}{GEMINI,AGENTS}.md`） | **100% 保留并加固**（§5.9 HTML 转义、4s 脏草稿保护、空保存拦截与 `mtime` 冲突检测） |
| **D5 `src/core/currency.ts` 10 币种契约**（`CA$`、`JP¥` 0 位、`NT$` 2/0 位、动态微额阈值、汇率绑定币种、先求和再舍入、`+` 部分未定价标记） | **100% 保留并全站统一**（消除旧面板与单轮花费局部硬编码 `$`） |
| **被动 `Est. API-Eqv Cap`、Pin/Unpin 基准、Workload Mix Shift、周活跃工时预测、AI Credits、`agy usage` 校准、完整模型规格表、高级订阅 ROI** | **100% 保留**（§5.3、§5.7、§5.8） |
| **IDE / OS 高对比度无障碍主题**（`hc-dark` / `hc-light` / `forced-colors`） | **100% 保留为最高优先级覆盖层**（§5.9、§7.2） |
| **顶栏 `ⓘ 关于`、首开可关闭引导横幅、白名单配置备份（导入剥离 `cdpOverlay*`）与脱敏诊断包** | **100% 保留并加固**（§5.3、§5.9） |

---

## 6. 五大同步常驻环境表面需求（Always-On Ambient Surfaces）

4 大 GUI 常驻环境表面（Surface A1–A4）严格订阅同一份 **`ProjectedSessionObservation`**，确保上下文 `%`、`512K ↔ 1M` 口径、剩余轮次、选中会话供应商缓存与配额池、`65% / 85%` 阈值、D5 10 币种、`剩余优先 / 已用占比`、8 态主题纹理与双语域文案 **100% 实时同步**；Surface A5（CLI `agy-statusline.mjs`）则严格遵守纯 stdin 进程隔离契约。

### 6.1 Surface A1 — 窗口右上角浮条（`#acm-cdp-topbar-host`）
- **形态、安全边界与完整发送信封真实 UTF-8 `< 1,843 B`（`< 1.8 KiB`，常态目标 `<= 1,800 B`）硬上限：** 默认 OFF、用户显式开启；真实宿主容器 ID `#acm-cdp-topbar-host`；4 级锚点降级 + Windows WCO `138px` 避让；Trusted Types 纯 DOM API + `<svg>` 内联 `<defs><pattern>`；对 `src/app/cdp-injector.ts:2082` **最终发往目标窗口的完整序列化 JSON 信封**按 `Buffer.byteLength < 1,843 B`（常态目标 `<= 1,800 B`）硬性限流（为 `resetText` 与含组合音标的助手显示名设定严格 UTF-8 字节上限，超限时逐级裁剪可选列表计入 `omittedWorkerCount`，并提供自身必定达标的保底极简回退载荷）。支持 `详细 ↔ 极简` 密度切换。
- **4 枚石墨静谧胶囊（保留活跃 Claude `5h/7d` 配额池联动）：**
  1. **配额胶囊：** 匹配当前选中对话供应商（Gemini 或 Claude `5h/7d` 池）的石墨迷你条（`usedPct < 65%` 石墨、`65–84%` 琥珀、`>= 85%` 朱印）+ `剩 68%` + 双色 `.q-elapsed` 竖线；
  2. **上下文胶囊：** 迷你环 + `42% · ~14 轮` + 分供应商实证缓存圆点（包含 Claude `1h` / `~5m` / `unreported` 与主面板 100% 同源一致，零虚假 5m 倒计时）；
  3. **速度胶囊：** `48.2 词元/秒`（`zh-CN` 通俗） / `48.2 tok/s`（技术/英文）；
  4. **花费胶囊：** `今日` ↔ `本会话`（D5 10 币种，含未定价 `+` 标记）。
- **完整 5 标签悬浮/钉选 Popover（`'quota' | 'context' | 'speed' | 'cost' | 'team'`，`444px` 宽）：**
  - 点击胶囊 1..4 或并行徽章分别精确打开对应标签（彻底补齐第四枚花费胶囊对应的 **`'cost'` 花费明细面板**，所有累计指标严格绑定当前观测会话 `subjectCascadeId`）：
    - `'quota'`：当前账号/供应商双池（含 Claude `5h/7d` 池）进度、`.q-elapsed`、双口径容量、节奏与耗尽预测；
    - `'context'`：7+1 矿物迷你构成条 + Top-3 占用项 + `~N 轮` + 实证缓存状态 + 一键打开 Tab 4 `上下文`；
    - `'speed'`：**近 10 次调用首字响应（TTFT）与流式速度双火花线** + **最近一轮 5 段不重叠耗时比例条**（点击直达最近一轮请求瀑布抽屉）；
    - `'cost'`：当前会话与今日 D5 10 币种账单、未定价 `+` 提示与缓存节省摘要 + 一键打开 Tab 5 `用量与费用`；
    - `'team'`：当前 `rootCascadeId` 下并行助手列表（使用按窗口/代数分配的防碰撞无歧义槽位句柄 `memberHandle` + 当前激活代数 `handleGen`，绝不截断为易碰撞的 8 位短十六进制前缀），点击任意助手经由**已验证的 CDP 目标到面板窗口绑定关系**发送 `POST /api/overlay/action` `{ command: 'openPanel', source: 'topbar', targetTab: 'context', memberHandle, handleGen }`（服务端严格校验当前激活 `handleGen === activeHandleGen`；若槽位如 `w0` 已被重新分配、代数过期或窗口绑定不明，一律返回 **`409 StaleMemberHandle`** 并给出非破坏性提示回退，绝不误导航到新助手或其他窗口且不篡改宿主焦点）。

---

### 6.2 Surface A2 — 输入框双层进度环（`#acm-cdp-composer-host`）
- **四档可选尺寸预设、双层几何与字号硬门槛（严禁大图 CSS 缩放导致 `< 9px` 糊字）：**
  - 真实宿主容器 ID `#acm-cdp-composer-host`；全套文档统一开放 **四档可选 CSS 按钮尺寸预设枚举**：`compact: 26×26px`、**`normal: 28×28px`（默认 / `Normal (28px, Default)`）**、`large: 30×30px`、`xlarge: 32×32px`（与 SVG 内部逻辑坐标系 `viewBox="0 0 32 32"` 明确区分，兼容 Windows `1.0× / 1.25× / 1.5×` 分数 DPI 锐利渲染）。
  - SVG 采用原生 `viewBox="0 0 32 32"`（`overflow: visible`，圆弧禁用导致锯齿的 `shape-rendering="crispEdges"`）：**外层配额细环** `r = 14.0, stroke-width = 1.3`（`usedPct < 65%` 统一石墨色）+ 双色光晕径向 `.q-elapsed` 刻线；**内层上下文分段/主进度环** `r = 10.8, stroke-width = 2.2`（留出 `19.4px` 净空内径，支持 7 分区着色或语义阈值着色）。
  - **中心数字严格 `>= 9px`：** 采用独立绝对居中 HTML `<span>` 以**真实 CSS 像素**排印（`26px: 9px`、**`28px: 9.5px`**、`30px: 10px`、`32px: 10.5px` —— **任何档位严格 `>= 9px`**，`tabular-nums` 粗体，`>= 100%` 显示 `"99+"`，**严禁以 `40px/46px` 绘制再用 CSS `transform: scale()` 缩成 `7.3px`！**）。保留分屏非焦点抑制与点击不抢输入框光标焦点。
- **向上弹出悬浮/点击卡片（`356px` 宽，同时支持 `mouseenter` 指针悬停、`focus` 键盘聚焦与点击钉选）：**
  - 展示 `预计还可对话 ~{n} 轮`、`200K 长上下文参考线 / 512K 自动精简线` 双水位上下文条、7+1 分区迷你条、Top-3 占用项、分供应商实证缓存状态、可滚动并行助手列表（限高 `max-height: 148px; overflow-y: auto`）、**`>= 85%` 高水位下一键复制 `Handoff Brief v2` 按钮** 及 **`查看空间明细 →`** 按钮。

---

### 6.3 Surface A3 — IDE 底部状态栏与富 SVG Hover（`src/statusbar.ts` + `src/tooltip-budget.ts`）
- **状态栏文本与阈值同步：** 统一 `65% / 85% / 100%` 阈值，完整支持 `auto / zh / en / both` × `plain / technical`，同步展示当前观测会话 `%`、主力剩余配额、缓存复用率与并行助手数。
- **已注册命令深链编码（修复未注册 `openTab` 失效链接）：**
  - 所有 Hover 深链统一使用已注册并列入 `tooltip.isTrusted = { enabledCommands: [MONITOR_COMMAND, REFRESH_COMMAND] }` 的精确命令名：**`command:antigravity-context-monitor.showDetails?${encodeURIComponent(JSON.stringify([destination]))}`**（如 `%5B%22context%22%5D`，严禁裸写未编码 `?["..."]` 或未注册的 `openTab`）。
- **精简硬编码 Hex Base64 SVG（原始 Base64 `<= 2,400` 字符、Data-URI 视觉预算 `<= 3,200` 字符）与 `TOOLTIP_MAX_CHARS_SVG = 5,200`（纯文本紧凑回退 `TOOLTIP_MAX_CHARS = 3,500`）外层上限：**
  - 全套文档与 `src/tooltip-budget.ts:913` 统一锁定三层硬性字符上限：富 SVG 模式下外层最终返回 `MarkdownString.value` 总长硬上限 **`TOOLTIP_MAX_CHARS_SVG = 5,200` 字符**（无 SVG 纯文本紧凑回退模式保持现存 **`TOOLTIP_MAX_CHARS = 3,500` 字符**不变）、两张图片合并完整 Data-URI 视觉预算硬上限 **`<= 3,200` 字符**、其中**两张图片原始 Base64 载荷总和硬上限严格 `<= 2,400` 字符**。
  - `src/core/statusbar-svg.ts [NEW v2.1]` 将当前激活主题（优先检测系统高对比度 / `forced-colors: active`，再解析 `light | dark | paper | ink | hc-dark | hc-light`）映射为**字面量 Hex 颜色值**，在纸墨或色觉友好纹理开启时内联激活且极简属性化的 `<pattern>` 定义，生成 1 条 7+1 上下文构成条 + 1 条带 `.q-elapsed` 刻线的主力配额条（全 8 态及 `512K / 1M` 双口径下均不突破 `<= 2,400` 原始 Base64 / `<= 3,200` Data-URI 预算），并订阅 `vscode.window.onDidChangeActiveColorTheme` 即时重绘。
  - `src/tooltip-budget.ts` 在两级截断流程（含 `:1106` 最终出口）均按完整序列化后的 Markdown 真实字符数校验，**优先预留底部 7 标签 + 刷新固定导航行**，并将所有 `data:image/` 图片行与 `command:` 链接行标记为**不可截断原子行**（超预算时整段平滑降级为 `TOOLTIP_MAX_CHARS = 3,500` 紧凑 Unicode `▰▱` 进度条，严禁腰斩 Base64 字符串）。
  - **7 标签 + 刷新页脚深链严格本地化（序列化 Markdown 与 HTML 预览均保留可见 `' · '` 分隔符）：** 中文模式下渲染 **`1.概览 · 2.请求 · 3.会话 · 4.上下文 · 5.用量 · 6.配额 · 7.设置 · 刷新`**（英文模式：**`1.Overview · 2.Requests · 3.Sessions · 4.Context · 5.Usage · 6.Quotas · 7.Settings · Refresh`**，其中 `刷新 / Refresh` 指向 `command:antigravity-context-monitor.refresh`）。

---

### 6.4 Surface A4 — 无 CDP 面板原生顶栏（`#nativeHudHost` / `#nativeHudBar`）
- 保留真实宿主容器 `#nativeHudHost`（内含 `#nativeHudBar`）与跨 App/IDE 统一的原位调和函数 `patchNativeHudInPlace()`，遵循 `appShowNativeHudBar`（默认 `true`，`概览` 页默认自动收起防重）与 `ideShowNativeHudBar`（默认 `false`）偏好。
- 采用当前主题柔和底色（`宣纸` / `亮色` 下绝不出现黑条），**完整保留全部实时动态芯片与可展开微抽屉（Micro-Drawer）**：(1) 上下文 `%` + 迷你条（→ `context`）；(2) **实时生成速度（`词元/秒` 或 `tok/s`，绝不写死静态数值或 `字/秒`）+ 首字响应 TTFT**（→ `requests`）；(3) 分供应商实证缓存芯片（→ `context`）；(4) 今日/本会话 D5 10 币种花费（→ `usage`）；(5) 主力配额 + `.q-elapsed` 刻线（→ `quotas`）；(6) 并行助手计数徽章（→ `sessions`）。

---

### 6.5 Surface A5 — 纯 stdin 终端状态行（`agy-statusline.mjs`）
- **纯 stdin 进程隔离铁律（解除与 GUI `DurableState` 的伪同步耦合）：**
  - `agy-statusline.mjs` 是由 `agy` CLI 按次调用的纯只读 stdin 过滤器（`64 KB` / `1,500 ms` 硬上限、ANSI/控制字符/bidi 消毒、绝不回退读取无关 App 会话或跨进程轮询 GUI `DurableState`！）。其参数优先级严格定为：**`显式 CLI 命令行参数（如 --quota-mode / --currency / --basis / --lang） > 调用方 stdin JSON 偏好字段 > 本地 CLI 默认值`**。
- **全阶段字素簇 + East Asian CJK 双列宽精确截断：**
  - 基于 `Intl.Segmenter`（字素簇级，零宽连接符 ZWJ / 变体选择符 / 组合音标计 `0` 额外列，Emoji 与 CJK 全角/宽字符 `eastAsianWidth` 计 **`2` 终端列**，剥离 ANSI 转义序列后计量）在 **入口字段清洗截断** 与 **最终 `--max-width` 总宽钳位** 两个阶段同步生效（彻底修复 30 个汉字在 `--max-width 32` 下输出 60 列撑爆终端以及劈裂代理对乱码的缺陷）。
- 完整支持 D5 10 币种（含 `CAD` `CA$`、`JPY` `JP¥`、`TWD` `NT$`）、`--basis <compaction|native>`、`--quota-mode <left|used>`、`--show-quota-value`、`--show-cache`、`--lang <en|zh>`、`--no-color` / `NO_COLOR`；面板设置页内的 `#cliStatusPreview` 预览框统一使用主题协调色 `--ed-cli-bg`，同样执行 ANSI 转义剥离与 CJK/Emoji 双列宽计量截断以保证在 `1440px` 与 `360px` 下**零横向滚动溢出**。

---

## 7. 视觉设计系统、8 态 WCAG 2.1 AA 色彩矩阵与双语域文案总表（v2.1 SSOT）

### 7.1 视觉不变量、石墨静谧骨架与 SANROKstudio 纸墨几何纪律
1. **8 种正交主题组合态 + 实时系统配对 + 高对比度最高优先级：**
   - `data-acm-theme="paper" | "ink" | "light" | "dark"` × `data-a11y-pattern="false" | "true"` 共 **8 种标准组合态**；`themeMode: 'auto'` 通过实时 `matchMedia('(prefers-color-scheme: dark)')` 按 `autoThemePair: 'light-dark' | 'paper-ink'` 自动切换；当检测到宿主 `body.vscode-high-contrast`（`hc-dark`）、`body.vscode-high-contrast-light`（`hc-light`）或 `@media (forced-colors: active)` 时以最高优先级接管。
2. **纸墨主题全站零阴影（Zero Shadow Invariant）与单一 `1px` 建筑细线：**
   - 在 **`宣纸 Paper`** 与 **`松烟 Ink`** 下，**所有卡片、分段按钮、下拉菜单、双层 `?` 浮层、弹窗、3 大持久化滑出抽屉（`#acmPersistentDrawerRoot`）及悬停面积块** 强制执行 `box-shadow: none !important`（悬停面积块使用 `outline: 1.5px solid var(--ed-ink); outline-offset: -1.5px;`，禁用内阴影）；在 `Light` 与 `Dark` 下普通卡片 `.card` 同样保持 `--ed-shadow-card: none`（单一 `1px` 边界纪律）。
   - 全站 CSS 基础重置显式声明 `border-width: 0; border-style: solid`（杜绝单边 `border-l` 虚线导轨在部分浏览器下回退成 `3px` 默认边框！），结构分割线严格统一为 **`1px`**（结论先行横幅禁用 `3px` 粗左边框，改用 `1px solid var(--ed-border)` + 内部 `6px` 状态圆点）；**全站零 `backdrop-filter: blur()` 毛玻璃、零 `<linearGradient>` 渐变**（折线与模拟器面积统一使用不透明度 `0.15` [`15%`] 平铺单色柔洗或 SVG 印刷 `<pattern>`）。
3. **石墨静谧骨架与统一图表几何：**
   - 激活标签指示线、分段选中态、`< 65%` 主上下文条、健康并行助手条及 **全部 `< 65%` 健康配额条（`5h` 与 `7d` 统一同色）** 均采用 `--ed-chrome-fill` 石墨/松烟色；语义琥珀与陶红/朱印仅在 `>= 65%` 与 `>= 85%`/异常时介入（在 `Ink` 选中/激活行底色 `--ed-surface-active` 上的 `.hanko-alert` 徽章采用实底或无半透明叠暗的 `--ed-danger-text`，确保选中态下对比度仍严格 `>= 4.50:1`）。
   - 柱状图实测 CSS 单柱宽 **`<= 30 CSS px`**、扣除描边后视觉净空缝隙 **`>= 1 CSS px`**、`360px` 下 SVG 坐标轴最小字号 **`>= 9 CSS px`**（DOM 正文/元数据最小字号 **`>= 11–12 CSS px`**），折线与面积图统一使用不透明度 **`0.15`（`15%`）** 平铺柔洗；进度条纤细高度 `4–6px`；所有数字强制 `font-variant-numeric: tabular-nums`；跨平台字体栈显式纳入 Linux 中文字体（`"Noto Sans SC"`, `"WenQuanYi Micro Hei"`, `"Droid Sans Fallback"`）。
   - **极性安全转场规则：** 同明暗极性主题切换（`Light ↔ Paper`、`Dark ↔ Ink`）采用 `transition: background-color 260ms linear, color 260ms linear, border-color 260ms linear`；**跨明暗反极性切换（`Paper ↔ Ink`、`Light ↔ Dark` 等）采用原子瞬时切换**（彻底避免线性插值中点出现 `~1.01:1` 灰糊不可读帧！），且在 `@media (prefers-reduced-motion: reduce)` 下全部动画强制归零为 `none !important`。
   - *根目录 `DESIGN.md` 演进说明：* 在 Phase 2（PR #4）合入 v2.1 界面时，同步在仓库根 `DESIGN.md` 增补 v2.1 演进章节，将旧版 6 标签钴蓝主色规范正式更新为本 7 标签石墨静谧 + 4 主题（`Light / Dark / Paper / Ink`）规范。

---

### 7.2 程序化验算通过的 8 态 CSS Token 总表与 WCAG 2.1 AA 审计矩阵（`1,392 / 1,392` 基线对全通过）

以下全部 Hex 色值与 `ARCHITECTURE_DEV_SPEC.md` 及两份离线 HTML 原型逐字节一致，在未舍入 sRGB 混合线性化空间下已完成 **`1,392` 项基线色板对比度断言（`0` 失败）**——满足 **WCAG 2.1 SC 1.4.3 正文（`< 24px` 常规 / `< 56/3 px`［`14pt ≈ 18.67px`］粗体）`>= 4.50:1`** 及 **SC 1.4.11 非文本 UI 控件边框、刻度、方格与图表系列 `>= 3.00:1`**（注：实际 DOM 渲染中的选中行、叠加洗色与纹理识别标记须同时通过 `tests/theme-contrast-and-motion.test.ts` 待执行组件态门禁）：

```css
/* 1. 宣纸 Paper (SANROKstudio 暖棉宣纸 — 全站零阴影) */
[data-acm-theme="paper"], [data-theme="paper"] {
  --ed-bg: #EDEAE4;
  --ed-surface: #EAE7E0;
  --ed-surface-well: #E4E0D8;
  --ed-surface-active: #DDD8CE;
  --ed-cli-bg: #E1DED6;
  --ed-border: #CAC7C1;          /* 仅用于装饰性 1px 结构网格分割线 */
  --ed-control-border: #7A766E;  /* 所有表面含 hover (#DDD8CE) >= 3.18:1 */
  --ed-ink: #2B2A24;
  --ed-ink-secondary: #4A4841;
  --ed-ink-muted: #534F49;       /* 所有表面、hover 及 16% 洗色底上 >= 4.88:1 */
  --ed-ink-faint: #76726A;       /* 所有表面图形刻度与图标 >= 3.41:1 */
  --ed-chrome-fill: #2F3A3C;
  --ed-chrome-sub: #525C59;
  --ed-cta-ink: #ECFAFB;
  --ed-accent: #596B5C;          /* 图形焦点/强调 (>= 4.10:1；禁用于 <24px 正文文字) */
  --ed-good: #3F634D;            /* 图形条/状态点 (>= 5.48:1) */
  --ed-good-text: #2D523B;       /* 所有表面及 good-soft 上 >= 6.53:1 */
  --ed-good-soft: rgba(45, 82, 59, 0.11);
  --ed-warn: #8A5E24;            /* 图形条/状态点 (>= 4.21:1) */
  --ed-warn-text: #694514;       /* 所有表面及 warn-soft 上 >= 5.79:1 */
  --ed-warn-soft: rgba(138, 94, 36, 0.12);
  --ed-danger: #A64336;          /* 朱印图形边框/进度条 (>= 4.30:1) */
  --ed-danger-text: #872F23;     /* 所有表面及 danger-soft 上 >= 5.56:1 */
  --ed-danger-soft: rgba(166, 67, 54, 0.10);
  --c1: #3B566B; /* Series 1: 雾钢蓝 Fog Steel        -> chat */
  --c2: #4E6B58; /* Series 2: 松针绿 Pine Sage        -> skills */
  --c3: #876229; /* Series 3: 暖沙赭 Warm Sand        -> rules */
  --c4: #9E4B3B; /* Series 4: 尘陶红 Dusty Terracotta -> tool_results */
  --c5: #42666C; /* Series 5: 岩青蓝 Slate Teal       -> tool_calls */
  --c6: #66635B; /* Series 6: 砾石灰 Stone Gray       -> system */
  --c7: #736F66; /* Series 7: 浅雾灰 Cool Ash         -> thinking / Other */
  --c8: #855550; /* Series 8: 梅陶褐 Plum Clay        -> Tool Mix 8 */
  --c9: #5D6B4D; /* Series 9: 苔橄榄 Moss Olive       -> Tool Mix 9 */
  --h0: #E2DED6; --h1: #C5CEC6; --h2: #97AA9C; --h3: #596B5C; --h4: #2F3A3C; --h-stroke: #76726A;
  --ed-shadow-card: none; --ed-shadow-seg: none; --ed-shadow-pop: none;
}

/* 2. 松烟 Ink (SANROKstudio 深松烟墨 — 全站零阴影，非纯黑 #000) */
[data-acm-theme="ink"], [data-theme="ink"] {
  --ed-bg: #1F2829;
  --ed-surface: #253031;
  --ed-surface-well: #283435;
  --ed-surface-active: #2F3C3D;
  --ed-cli-bg: #192122;
  --ed-border: #3B4445;
  --ed-control-border: #7D8A8B;  /* 所有表面含 hover (#2F3C3D) >= 3.21:1 */
  --ed-ink: #EEF3F1;
  --ed-ink-secondary: #C6D0CE;
  --ed-ink-muted: #B4BEBF;       /* 所有表面、hover 及 16% 洗色底上 >= 4.77:1 */
  --ed-ink-faint: #828F90;       /* 所有表面图形刻度与图标 >= 3.45:1 */
  --ed-chrome-fill: #E2E3DC;
  --ed-chrome-sub: #9FB0AD;
  --ed-cta-ink: #1B1A15;
  --ed-accent: #869E8B;
  --ed-good: #7BAE8F;
  --ed-good-text: #9BD1AF;       /* >= 6.46:1 */
  --ed-good-soft: rgba(123, 174, 143, 0.13);
  --ed-warn: #D4A55E;
  --ed-warn-text: #EAC07E;       /* >= 6.66:1 */
  --ed-warn-soft: rgba(212, 165, 94, 0.14);
  --ed-danger: #D97766;
  --ed-danger-text: #F7A698;     /* >= 4.98:1 */
  --ed-danger-soft: rgba(217, 119, 102, 0.14);
  --c1: #86ACC4; --c2: #86AB93; --c3: #D4AA6A; --c4: #DC8B78; --c5: #82ACB2;
  --c6: #9EA8A5; --c7: #889697; --c8: #D1958C; --c9: #9AB391;
  --h0: #293536; --h1: #3B4E49; --h2: #567063; --h3: #869E8B; --h4: #D8DDD4; --h-stroke: #828F90;
  --ed-shadow-card: none; --ed-shadow-seg: none; --ed-shadow-pop: none;
}

/* 3. 亮色 Light (石墨静谧骨架 + 低饱和矿物色阶) */
[data-acm-theme="light"], [data-theme="light"] {
  --ed-bg: #F4F5F7;
  --ed-surface: #FFFFFF;
  --ed-surface-well: #F1F3F6;
  --ed-surface-active: #E6E9EF;
  --ed-cli-bg: #EEF1F5;
  --ed-border: #E1E5EC;
  --ed-control-border: #778192;  /* >= 3.23:1 */
  --ed-ink: #1B1F26;
  --ed-ink-secondary: #454D5B;
  --ed-ink-muted: #525A68;       /* >= 4.88:1 */
  --ed-ink-faint: #768091;       /* >= 3.28:1 */
  --ed-chrome-fill: #2C333F;
  --ed-chrome-sub: #475569;
  --ed-cta-ink: #FFFFFF;
  --ed-accent: #456B94;
  --ed-good: #38725B;
  --ed-good-text: #265C47;       /* >= 6.08:1 */
  --ed-good-soft: rgba(38, 92, 71, 0.10);
  --ed-warn: #9A6A22;
  --ed-warn-text: #754E12;       /* >= 5.56:1 */
  --ed-warn-soft: rgba(154, 106, 34, 0.11);
  --ed-danger: #B54B3E;
  --ed-danger-text: #943226;     /* >= 5.39:1 */
  --ed-danger-soft: rgba(181, 75, 62, 0.10);
  --c1: #456B94; --c2: #467564; --c3: #946B2D; --c4: #A85C48; --c5: #46737E;
  --c6: #6A7180; --c7: #747D8C; --c8: #946071; --c9: #637A4A;
  --h0: #EAEDF2; --h1: #CFDBE8; --h2: #9DB7D1; --h3: #5B80A6; --h4: #355478; --h-stroke: #768091;
  --ed-shadow-card: none;
  --ed-shadow-seg: 0 1px 2px rgba(20, 26, 36, 0.08);
  --ed-shadow-pop: 0 12px 32px rgba(15, 23, 42, 0.12);
}

/* 4. 暗色 Dark (石墨银灰骨架 + 薄雾矿物色阶) */
[data-acm-theme="dark"], [data-theme="dark"] {
  --ed-bg: #111419;
  --ed-surface: #171B22;
  --ed-surface-well: #1E232C;
  --ed-surface-active: #262C37;
  --ed-cli-bg: #141920;
  --ed-border: #272E3A;
  --ed-control-border: #6D788D;  /* >= 3.15:1 */
  --ed-ink: #EDF0F5;
  --ed-ink-secondary: #BFC7D5;
  --ed-ink-muted: #A3ADBE;       /* >= 4.87:1 */
  --ed-ink-faint: #758095;       /* >= 3.49:1 */
  --ed-chrome-fill: #CBD5E1;
  --ed-chrome-sub: #94A3B8;
  --ed-cta-ink: #111419;
  --ed-accent: #7BA3CC;
  --ed-good: #6EB398;
  --ed-good-text: #8CD1B6;       /* >= 6.84:1 */
  --ed-good-soft: rgba(110, 179, 152, 0.13);
  --ed-warn: #D4A564;
  --ed-warn-text: #E6BB7E;       /* >= 6.91:1 */
  --ed-warn-soft: rgba(212, 165, 100, 0.14);
  --ed-danger: #DC7F71;
  --ed-danger-text: #F59F91;     /* >= 5.25:1 */
  --ed-danger-soft: rgba(220, 127, 113, 0.14);
  --c1: #7BA3CC; --c2: #74AD99; --c3: #D4A564; --c4: #CF8974; --c5: #73A6B3;
  --c6: #9AA3B2; --c7: #7D8799; --c8: #C493A3; --c9: #95B078;
  --h0: #1E232C; --h1: #24384E; --h2: #355678; --h3: #5883AD; --h4: #7BA3CC; --h-stroke: #758095;
  --ed-shadow-card: none;
  --ed-shadow-seg: 0 1px 2px rgba(0, 0, 0, 0.24);
  --ed-shadow-pop: 0 14px 36px rgba(0, 0, 0, 0.42);
}

/* 5. 正交色觉友好系列色阶覆盖 (SC 1.4.11 在亮底与暗底上均 >= 3.5:1) */
[data-acm-theme="paper"][data-a11y-pattern="true"],
[data-acm-theme="light"][data-a11y-pattern="true"],
[data-theme="paper"][data-a11y-pattern="1"],
[data-theme="light"][data-a11y-pattern="1"] {
  --c1: #005A8E; --c2: #006B4F; --c3: #8A5D00; --c4: #A64600; --c5: #1B6CA3;
  --c6: #526073; --c7: #8C436D; --c8: #7A4E00; --c9: #2E6930;
}

[data-acm-theme="ink"][data-a11y-pattern="true"],
[data-acm-theme="dark"][data-a11y-pattern="true"],
[data-theme="ink"][data-a11y-pattern="1"],
[data-theme="dark"][data-a11y-pattern="1"] {
  --c1: #56B4E9; --c2: #34D399; --c3: #E69F00; --c4: #F28149; --c5: #93C5FD;
  --c6: #98A6B8; --c7: #E29CC4; --c8: #F0B469; --c9: #8ED18A;
}

/* 6. 100% 保留 v1.18.4 宿主高对比度最高优先级覆盖（hc-dark 先继承 [data-acm-theme="dark"] 其余 27/42 个令牌、hc-light 先继承 [data-acm-theme="light"] 其余 27/42 个令牌，再应用以下 15 项高对比覆盖） */
body.vscode-high-contrast, [data-acm-theme="hc-dark"] {
  --ed-bg: #000000; --ed-surface: #0A0A0A; --ed-surface-well: #121212; --ed-surface-active: #1F1F1F;
  --ed-border: #6FC3DF; --ed-control-border: #FFFFFF; --ed-ink: #FFFFFF; --ed-ink-secondary: #F0F0F0;
  --ed-ink-muted: #E0E0E0; --ed-ink-faint: #C8C8C8; --ed-chrome-fill: #FFFFFF; --ed-cta-ink: #000000;
  --ed-shadow-card: none; --ed-shadow-seg: none; --ed-shadow-pop: none;
}
body.vscode-high-contrast-light, [data-acm-theme="hc-light"] {
  --ed-bg: #FFFFFF; --ed-surface: #FFFFFF; --ed-surface-well: #F5F5F5; --ed-surface-active: #EAEAEA;
  --ed-border: #0F4A85; --ed-control-border: #000000; --ed-ink: #000000; --ed-ink-secondary: #141414;
  --ed-ink-muted: #242424; --ed-ink-faint: #404040; --ed-chrome-fill: #000000; --ed-cta-ink: #FFFFFF;
  --ed-shadow-card: none; --ed-shadow-seg: none; --ed-shadow-pop: none;
}
@media (forced-colors: active) {
  * { forced-color-adjust: auto; box-shadow: none !important; }
}
```

**8 态 WCAG 2.1 AA 对比度验算汇总表（`1,392` 项断言全通过；宿主高对比度 `hc-dark`/`hc-light` 正文达 `>= 7.50:1`［AAA，实测 `>= 11.4:1`，`#E0E0E0` 对 `#1F1F1F` 为 `12.49:1`］、高对比主框架/激活态边框达 `>= 7.45:1`［最严激活态组合为 `hc-light` `--ed-border #0F4A85` 对 `--ed-surface-active #EAEAEA` 实测 `7.4644:1` 即 `7.46:1`，常态对 `--ed-surface #FFFFFF` 为 `8.9801:1` 即 `8.98:1`、对 `--ed-surface-well #F5F5F5` 为 `8.236842:1` 即 `8.24:1`］、继承自 `dark`/`light` 其余 `27/42` 基础令牌的 `--c1..--c9` 图表系列图形标记达 `>= 3.45:1`［`hc-light` `#747D8C` 对 `#EAEAEA` 实测 `3.4533:1` 即 `3.45:1`，`>= 3.00:1` WCAG 2.1 AA 1.4.11］；`Paper` 下 `--ed-ink #2B2A24` 核心线对 `--ed-surface-well #E4E0D8` 凹槽底轨为 `10.93:1`、对 `--ed-surface-active #DDD8CE` 为 `10.13:1`、对 `--ed-border #CAC7C1` 未填细轨为 `8.53:1`）：**

| 状态 (`主题 × 色觉纹理`) | 校验对数 | 最低正文对比度 (`>= 4.50:1` 门禁) | 最低正文边界组合 | 最低 UI/线框/系列对比度 (`>= 3.00:1` 门禁) | 最低 UI/系列边界组合 | 双色 `.q-elapsed` 刻线 (已填条光晕 / `surfaceWell` 底轨) | 结论 |
| --- | ---: | ---: | --- | ---: | --- | ---: | --- |
| **`1. Paper`** | 174 | **`4.93:1`** | `inkMuted (#534F49)` @ `16% c1 + surfaceWell` | **`3.18:1`** | `controlBorder (#7A766E)` @ `surfaceActive (#DDD8CE)` | `9.49:1` / `10.93:1` | **PASS** |
| **`2. Paper + CB`** | 174 | **`4.88:1`** | `inkMuted (#534F49)` @ `16% CB-c1 + surfaceWell` | **`3.18:1`** | `controlBorder (#7A766E)` @ `surfaceActive (#DDD8CE)` | `9.49:1` / `10.93:1` | **PASS** |
| **`3. Ink`** | 174 | **`4.98:1`** | `dangerText (#F7A698)` @ `dangerSoft + surfaceActive` | **`3.21:1`** | `controlBorder (#7D8A8B)` @ `surfaceActive (#2F3C3D)` | `10.52:1` / `11.47:1` | **PASS** |
| **`4. Ink + CB`** | 174 | **`4.77:1`** | `inkMuted (#B4BEBF)` @ `16% CB-c5 + surfaceWell` | **`3.21:1`** | `controlBorder (#7D8A8B)` @ `surfaceActive (#2F3C3D)` | `10.52:1` / `11.47:1` | **PASS** |
| **`5. Light`** | 174 | **`5.08:1`** | `inkMuted (#525A68)` @ `16% c1 + surfaceWell` | **`3.23:1`** | `controlBorder (#778192)` @ `surfaceActive (#E6E9EF)` | `12.71:1` / `14.87:1` | **PASS** |
| **`6. Light + CB`** | 174 | **`4.88:1`** | `inkMuted (#525A68)` @ `16% CB-c1 + surfaceWell` | **`3.23:1`** | `controlBorder (#778192)` @ `surfaceActive (#E6E9EF)` | `12.71:1` / `14.87:1` | **PASS** |
| **`7. Dark`** | 174 | **`5.16:1`** | `inkMuted (#A3ADBE)` @ `16% c3 + surfaceWell` | **`3.15:1`** | `controlBorder (#6D788D)` @ `surfaceActive (#262C37)` | `11.63:1` / `13.80:1` | **PASS** |
| **`8. Dark + CB`** | 174 | **`4.87:1`** | `inkMuted (#A3ADBE)` @ `16% CB-c5 + surfaceWell` | **`3.15:1`** | `controlBorder (#6D788D)` @ `surfaceActive (#262C37)` | `11.63:1` / `13.80:1` | **PASS** |

**统一 `8 + 2`（含 9 类工具扩展）SVG `<pattern>` 印刷与无障碍纹理集（全图表零遗漏覆盖）：**
- **8 套核心上下文与图表系列纹理（全部 12 套 `acm-pat-*` `<pattern>` 定义在 `prototype-v2-full.html ↔ widget-inline-preview.html` 间逐字节完全一致，并在 `ARCHITECTURE_DEV_SPEC.md ↔ prototype-v2-full.html ↔ widget-inline-preview.html` 三方间满足 `12/12` 规范化 XML 结构等价；所有纹理均通过真实 `<svg><rect fill="url(#acm-pat-*)"/></svg>` 绘制且禁用 `< 3:1` 半透明淡化）：** `acm-pat-solid`（`--c1` 实色墨块） · `acm-pat-sage`（`--c2` 松针横纹柔晕） · `acm-pat-hatch45`（`--c3` `45°` 雕版细斜纹） · `acm-pat-bayer`（`--c4` `4×4` 拜耳点阵） · `acm-pat-cross`（`--c5` `6×6` 交叉细网） · `acm-pat-wash`（`--c6` 竖向石纹水洗） · `acm-pat-dots`（`--c7` 疏圆点阵） · **`acm-pat-free`（`--ed-control-border` 不透明无衰减 `-45°` 空闲斜线，确保图案描边色对底色及色板对比度在全部 8 态与悬停非焦点态下均满足未舍入 `>= 3.15:1`！）**；以及 9 类工具分布第 8/9 槽位 `acm-pat-diag-rev`（`--c8` `-45°` 反斜纹）与 `acm-pat-grid`（`--c9` 正交方格网）。
- **2 套配额告警纹理：** `acm-pat-warn-hatch`（`65–84%` `--ed-warn` 底色 + 不透明 `--ed-surface` `45°` 警示斜纹）与 `acm-pat-danger-cross`（`>= 85%` `--ed-danger` 底色 + 不透明 `--ed-surface` 高危交叉纹，进度条内必须由真实内联 `<svg>` 绘制图案而绝不在普通 HTML `<div>` 上写无效 SVG paint-server URL）。
- **全图表覆盖范围：** 同步应用于 `概览` 7+1 构成条、`上下文` 面积图全部 7+1 板块与 400 格方格、`请求` 柱状图与载荷展开条、`会话` 9 类工具分布与 16 周趋势、`配额` 告警进度条；`用量` 53 周热力图活跃格叠加 `1px` `--h-stroke` 边框与按等级递增的内部点阵密度。

---

### 7.3 通俗直白优先架构、6 大数据页结论先行 CTA 契约与无障碍双层 `?` 解释卡

1. **四语言偏好（`LanguagePreference = 'auto' | 'zh' | 'en' | 'both'`）× 双语域（`CopyRegister = 'plain' | 'technical'`）与合法 TypeScript 签名：**
   - 统一编译期安全导出签名：
     ```ts
     export type InterpolationParams = Readonly<Record<string, string | number>>;
     export function tReg(key: GlossaryKey, params?: InterpolationParams, register?: CopyRegister, langOverride?: EffectiveLanguage): string;
     export function tRegHtml(key: GlossaryKey, params?: InterpolationParams, register?: CopyRegister, langOverride?: EffectiveLanguage): string;
     ```
   - `'auto'` 根据宿主 `vscode.env.language` / `navigator.language`（`/^zh/i` → `'zh'`，其余 → `'en'`）解析；`'both'` 在宽屏（`> 480px`）短标签/表头渲染 `EN` 主文案 + `.bi-zh` 副文案，而在**长句型结论先行横幅与双层 `?` 解释卡**以及窄屏（`<= 480px`）下自动折叠为单语主语言，防止胶囊与横幅长度翻倍换行。
2. **速率量纲勘误与完整 `PlainCopyLint` 禁词守卫（`zh-CN` + `plain`）：**
   - **速率单位铁律与门禁扫描范围：** 1 个大模型 Token 不等于 1 个汉字！`zh-CN` `plain`（通俗直白）模式下输出速率单位统一规范为 **`词元/秒`**（如 `48.2 词元/秒`）；`zh-CN` `technical`、`en` `plain` 与 `en` `technical` 统一使用 **`tok/s`**。渲染产物、i18n 字典与两份 HTML 原型（`src/**`、`app-plugin/**`、`docs/magpie-upgrade-v2/*.html`）严禁出现量纲错误的 `字/秒`（CI 零出现扫描门禁显式豁免 `docs/magpie-upgrade-v2/*.md` 规范文档中用于声明本禁令的说明性引述）。
   - **`zh-CN` `plain` 可见表层（含 `aria-label` / `title` / `placeholder`）完整禁用词表（待执行门禁 `PlainCopyLint` 自动扫描阻断）：**
     `字/秒`、`Fritsch-Carlson`、`Monotone-X`、`非加性`、`加性堆叠`、`OLS`、`quotaCurve`、`Implicit LRU`、`经验缓存`、`Mission Control`、`Payload Anatomy`、`Quartile Shading`、`Roll-up`、`Treemap`、`Waffle`、`华夫`、`TTFT`、`Decode`、`Swarm`、`Coordinator`、`Bento`、`ctxtext`、`Phase-0`、`ELOCKTIMEOUT`、`Opt-In DOM-Only`、`Zero-CDP`、`(CDP)`、`App ZIP`、`并发锁超时`、`Okabe-Ito`、`step_index`、`<th>Tokens</th>`、`1.overview`..`7.settings`（上述术语仅允许在 `technical` 语域、独立 `<code>` 真实磁盘路径框或双层 `?` 解释卡的 `[data-tooltip-layer="technical"]` 底栏中展示；切换语言或语域时必须同步刷新动态操作反馈提示与无障碍属性，严禁残留上一语种的状态消息）。
3. **6 大数据页结论先行横幅 + 强制可点击一键 CTA 契约表（零无动作纯文本横幅）：**

   | 数据标签页 | 状态感知结论先行文案逻辑（随真实数据与异常动态生成） | 强制配备的一键可点击 CTA 按钮与执行动作 |
   | --- | --- | --- |
   | **1. `概览 (Overview)`** | 当前对话已用 `%`、剩余可聊 `~N 轮` 与上文缓存复用表现（`>= 85%` 自动切换压缩/交接提醒） | 常规：**`查看空间明细 →`**（跳转 Tab 4 `上下文`）；`>= 85%`：**`一键复制交接包`** / **`定位最大占用项 →`** |
   | **2. `请求 (Requests)`** | 当前筛选集总请求数、真实错误/重试数（有错必报，绝不谎称全部顺畅）、缓存复用率与中位速度 | 有异常：**`仅看异常请求 →`**（应用异常筛选）；含未定价模型：**`补齐单价 →`**；全正常：**`检视最慢首字请求 →`**（打开瀑布抽屉） |
   | **3. `会话 (Sessions)`** | 活跃主对话与并行助手总数、最高窗口占用水位（习惯洞察态总结专注时长与主力工具） | 列表树：**`定位最高水位对话 →`**（打开对应会话轮次轨迹抽屉）；习惯洞察：**`查看关联请求明细 →`**（带借用筛选跳 Tab 2） |
   | **4. `上下文 (Context)`** | 当前第一大空间占用分区占比/Token 数及建议瘦身可多聊轮数 | 规则超重：**`编辑全局规则 →`**（跳 Tab 7 `#globalRulesCard`）；常规：**`定位最大占用项 →`**（滚至首项并打开 `ctxtext` 抽屉） |
   | **5. `用量与费用 (Usage)`** | 所选周期实际参考花费、缓存净节省额（或写入净投入）及未定价调用情况 | 含未定价模型：**`补齐 N 个模型单价 →`**（打开设价弹窗）；已全定价：**`导出当前账单 (CSV) →`** |
   | **6. `配额 (Quotas)`** | 当前活跃账号各池余裕判断、节奏快慢及最快耗尽预警 | `>= 65%` 或偏快：**`查看消耗走势 →`**（滚至并聚焦最高风险池曲线）；充裕态：**`切换周期对齐表 →`** 或 **`校准配额 →`** |

4. **无障碍双层 `?` 解释卡契约（全指标覆盖 + 悬停/聚焦/点击钉选 + 双语技术底栏）：**
   - 触发按钮热区 **`>= 24×24 CSS px`**，完整绑定 **`mouseenter`（指针悬停）、`focus`（键盘 Tab 聚焦）、`click`（点击钉选/取消钉选，实时同步更新 `aria-expanded="true" | "false"`）与 `Escape` 关闭**，全面覆盖概览、请求、会话、上下文健康 4 维、省空间模拟、用量热力图与配额预测全部核心指标。
   - **固定双层结构（杜绝中文模式下底栏只显示英文）：**
     - **上层（人话直白解释 + 行动阈值）：** `plainZh` / `plainEn`，1–2 句通俗说明该指标含义及何时需要干预；
     - **下层（`[data-tooltip-layer="technical"]` 本地化技术溯源底栏）：** 中文环境渲染 **`techZh`**（中文技术说明 + 精确公式/字段名），英文环境渲染 **`techEn`**。

---

### 7.4 统一双语双语域词典总表（Canonical 56-Key Glossary Catalog）

以下 **56 个规范词典 Key** 与 [`ARCHITECTURE_DEV_SPEC.md`](./ARCHITECTURE_DEV_SPEC.md) 及两份离线 HTML 原型（[`prototype-v2-full.html`](./prototype-v2-full.html)、[`widget-inline-preview.html`](./widget-inline-preview.html)）**100% 逐键逐字对齐**：

| Canonical Key | `zh-CN` `plain` (`通俗直白` — 默认) | `zh-CN` `technical` (`开发者术语`) | `en` `plain` (Default) | `en` `technical` (Developer) |
| --- | --- | --- | --- | --- |
| `nav.overview` | `概览` *(窄: `概览`)* | `概览` *(窄: `概览`)* | `Overview` *(narrow: `Home`)* | `Overview` *(narrow: `Home`)* |
| `nav.requests` | `请求` *(窄: `请求`)* | `请求` *(窄: `请求`)* | `Requests` *(narrow: `Calls`)* | `Requests` *(narrow: `Calls`)* |
| `nav.sessions` | `会话` *(窄: `会话`)* | `会话` *(窄: `会话`)* | `Sessions` *(narrow: `Chats`)* | `Sessions` *(narrow: `Chats`)* |
| `nav.context` | `上下文` *(窄: `空间`)* | `上下文` *(窄: `空间`)* | `Context` *(narrow: `Ctx`)* | `Context` *(narrow: `Ctx`)* |
| `nav.usage` | `用量与费用` *(窄: `用量`)* | `用量与费用` *(窄: `用量`)* | `Usage & Cost` *(narrow: `Usage`)* | `Usage & Cost` *(narrow: `Usage`)* |
| `nav.quotas` | `配额` *(窄: `配额`)* | `配额` *(窄: `配额`)* | `Quotas` *(narrow: `Quota`)* | `Quotas` *(narrow: `Quota`)* |
| `nav.settings` | `设置` *(窄: `设置`)* | `设置` *(窄: `设置`)* | `Settings` *(narrow: `Prefs`)* | `Settings` *(narrow: `Prefs`)* |
| `nav.about` | `关于` | `关于 (About)` | `About` | `About` |
| `overview.title` | `当前对话实时状态` | `实时总控台 (Mission Control)` | `Live Conversation Status` | `Live Mission Control` |
| `lock.toggle` | `锁定主对话` | `锁定 Root 会话 (Lock-to-Main)` | `Lock to Main Chat` | `Lock Root Session` |
| `lock.workerBanner` | `正在查看并行助手：{name}` | `临时检视 Worker：{name} (inspectedMemberId)` | `Inspecting helper: {name}` | `Inspecting worker: {name}` |
| `lock.backToMain` | `← 返回主对话` | `← 返回 Coordinator 主会话` | `← Back to Main Chat` | `← Back to Coordinator` |
| `ctx.basis.compaction` | `自动精简线 {cap}` | `压缩阈值 {cap} (Compaction)` | `Auto-Compact {cap}` | `Compaction Cap {cap}` |
| `ctx.basis.native` | `最大容量 {cap}` | `原生窗口 {cap} (Native)` | `Max Capacity {cap}` | `Native Window {cap}` |
| `ctx.cta.inspect` | `查看空间明细 →` | `打开上下文构成 →` | `Inspect Space →` | `Open Context Anatomy →` |
| `ctx.cta.largest` | `定位最大占用项 →` | `检视最大 Partition 条目 →` | `Locate Largest Item →` | `Inspect Top Partition Item →` |
| `ctx.view.map` | `面积图` | `Squarified Treemap (share^0.35)` | `Area Map` | `Squarified Treemap (share^0.35)` |
| `ctx.view.grid` | `方格图` | `400 格华夫图 (50×8 Waffle)` | `Block Grid` | `400-Cell Waffle (50×8)` |
| `ctx.prov.exact` | `精确` | `精确 (RPC 真值)` | `Exact` | `Exact (Host RPC)` |
| `ctx.prov.reconciled` | `估算 (真值总和对齐)` | `~估算 (字节权重锚定总和)` | `Estimated (Reconciled to Exact Total)` | `~Est. (Byte-Weighted Reconciled)` |
| `ctx.headroom` | `预计还可对话 ~{n} 轮` | `预测余量 ~{n} turns` | `~{n} turns remaining` | `~{n} turns headroom` |
| `ctx.health.facets` | `缓存复用 · 起步轻重 · 增长节奏 · 运行稳定` | `Cache · Lean Start · Pace · Reliability` | `Cache Reuse · Light Start · Growth Pace · Stability` | `Cache · Lean Start · Pace · Reliability` |
| `ctx.tuning.title` | `省空间建议模拟` | `反事实压缩与工具裁剪模拟 (Tuned for you)` | `Space-Saving Simulator` | `Counterfactual Compaction & Pruning` |
| `ctx.inspector.badge` | `实时读取本地内容 · 不另存副本` | `仅内存按需流式预览 (ctxtext) · 零落盘` | `Read live from disk · never stored` | `In-memory ctxtext stream · zero retention` |
| `perf.speedUnit` | `{v} 词元/秒` | `{v} tok/s` | `{v} tok/s` | `{v} tok/s` |
| `perf.speedTtft` | `生成速度 {v} 词元/秒 · 首字响应 {ttft}` | `解码速率 {v} tok/s · TTFT {ttft}` | `Output Speed {v} tok/s · First Token {ttft}` | `Decode {v} tok/s · TTFT {ttft}` |
| `cache.gemini` | `上次输入复用 {p}% · 自动记忆 · 停顿 {age} 仍有效` | `实证隐式 LRU 复用 {p}% · 停顿 {age}` | `Last input reused {p}% · Auto-cached · active ({age})` | `Implicit LRU reuse {p}% · {age} idle` |
| `cache.claude5m` | `上次输入复用 {p}% · 临时记忆（约 5 分钟窗口）` | `临时缓存 {p}% (Ephemeral ~5m 预估)` | `Last input reused {p}% · Short-term (~5m est.)` | `Ephemeral ~5m reuse {p}%` |
| `cache.claude1h` | `上次输入复用 {p}% · 长时记忆（1 小时窗口）` | `1h 显式缓存 {p}% (Ephemeral 1h)` | `Last input reused {p}% · 1h cache window` | `Ephemeral 1h reuse {p}%` |
| `cache.unreported` | `该模型未提供缓存复用统计` | `未上报缓存遥测（聚合分母已剔除）` | `Cache reuse not reported by model` | `Unreported cache telemetry (excluded)` |
| `cache.netWriteCost` | `缓存写入净投入 +{p}%` | `Cache Write 预热净增 +{p}%` | `Net cache write +{p}%` | `Cache write surcharge +{p}%` |
| `req.payloadChip` | `每次发送内容占比` | `上行载荷构成 (Payload Anatomy)` | `What Each Request Sends` | `Upstream Payload Anatomy` |
| `req.chartModes` | `柱状图 / 折线图` | `堆叠/刻标柱图 / Monotone-X 折线` | `Bars / Lines` | `Stacked/Marker Bars / Monotone-X` |
| `req.metrics.7` | `用量 · 花费 · 请求数 · 速度 · 首字响应 · 空间增量 · 缓存复用%` | `Tokens · Cost · Count · Decode · TTFT · Context Δ · Cache %` | `Volume · Cost · Requests · Speed · First Token · Space Δ · Cache %` | `Tokens · Cost · Count · Decode · TTFT · Context Δ · Cache %` |
| `wf.stages.5` | `1.停顿与缓存 · 2.首字响应 · 3.思考推演(~估) · 4.正文生成(~估) · 5.工具执行间隔` | `1.Idle & Cache · 2.TTFT · 3.Thinking(~Est) · 4.Decode(~Est) · 5.Tool Gap` | `1.Idle & Cache · 2.First Token · 3.Thinking(~Est) · 4.Streaming(~Est) · 5.Tool Gap` | `1.Idle & Empirical · 2.TTFT · 3.Thinking(~Est) · 4.Decode(~Est) · 5.Tool Gap` |
| `team.header` | `并行协作子任务（主对话 + {n} 个并行助手）` | `活跃 Swarm 拓扑 (Coordinator + {n}× Workers)` | `Parallel Team (Main + {n} helpers)` | `Swarm Topology (Coordinator + {n}×)` |
| `team.scopeToggle` | `含并行助手合计 ↔ 仅当前对话` | `含子代理汇总 (Roll-up) ↔ 仅自身 (Self)` | `With Parallel Helpers ↔ This Chat Only` | `Swarm Roll-up ↔ Self Only` |
| `sess.views` | `会话列表树 ↔ 习惯洞察` | `会话树 (Session Tree) ↔ 行为洞察 (Activity Bento)` | `Conversation Tree ↔ Usage Patterns` | `Session Tree ↔ Activity Bento` |
| `sess.badges` | `含回退记录 · 已自动精简` | `Rewind 分支回退 · Checkpoint 压缩` | `Rewound · Auto-Compacted` | `Branch Rewind · Checkpoint Compaction` |
| `sess.toolCats.9` | `读文件 · 跑命令 · 改代码 · 搜内容 · 写文件 · 找路径 · 子任务 · 扩展工具 · 其他` | `Read · Bash/Cmd · Edit · Grep · Write · Glob · Subagent · MCP · Other` | `Read File · Run Cmd · Edit Code · Search · Write File · Find Path · Subtasks · MCP Tools · Other` | `Read · Exec · Edit · Grep · Write · Glob · Subagent · MCP · Other` |
| `usage.heatmap` | `过去一年活跃度（53 周）` | `53 周四分位用量热力图 (Quartile)` | `Past Year Activity (53 Weeks)` | `53-Week Quartile Heatmap` |
| `usage.costToggle` | `实际参考花费（含缓存优惠） ↔ 无缓存列表原价（省 {p}%）` | `含缓存 API 等效费用 ↔ 无缓存基准原价` | `Est. Cost (w/ Cache) ↔ Uncached List ({p}% saved)` | `With-Cache API Equiv. ↔ Uncached Base` |
| `quota.direction` | `剩余优先 ↔ 已用占比` | `Left 剩余优先 ↔ Used 已用占比` | `Remaining First ↔ Used %` | `Left ↔ Used` |
| `quota.pace.under` | `消耗比时间进度慢 {p}%（额度充裕）` | `Pace -{p}%（低于均匀线）` | `{p}% under even pace (comfortable)` | `Pace -{p}%` |
| `quota.pace.on` | `消耗与时间进度一致` | `Pace 0%（贴合均匀线）` | `Right on even pace` | `Pace 0%` |
| `quota.pace.over` | `消耗比时间进度快 {p}%（注意节奏）` | `Pace +{p}%（高于均匀线）` | `{p}% ahead of even pace (watch burn)` | `Pace +{p}%` |
| `quota.eta.safe` | `按当前静默节奏可撑至重置` | `Active/EWMA OLS：预计撑过重置` | `On current quiet pace, lasts until reset` | `Active/EWMA OLS: lasts past reset` |
| `quota.eta.deplete` | `按当前消耗节奏预计 {time} 用完` | `Active/EWMA OLS：预计 {time} 耗尽` | `At current burn pace, runs out {time}` | `Active/EWMA OLS: depletes {time}` |
| `quota.curve` | `配额消耗走势` | `配额燃尽曲线 (quotaCurve + OLS)` | `Quota Burn Trend` | `quotaCurve (Even-Burn + OLS)` |
| `ambient.names` | `窗口右上角浮条 · 输入框进度环 · IDE 底部状态栏 · 面板顶栏 · 终端状态行` | `TopBar CDP Pill · Composer Ring · IDE Status Bar · #nativeHudHost · agy-statusline` | `Top Bar Pill · Composer Ring · IDE Status Bar · Panel HUD · Terminal Line` | `TopBar CDP Pill · Composer Ring · IDE Status Bar · #nativeHudHost · agy-statusline` |
| `settings.themes` | `亮色 · 暗色 · 宣纸 · 松烟` | `Light · Dark · Paper · Ink` | `Light · Dark · Paper · Ink` | `Light · Dark · Paper · Ink` |
| `settings.a11y` | `色觉友好纹理` | `色觉友好纹理 (Okabe-Ito + SVG Pattern)` | `Colorblind-Safe Patterns` | `A11y Patterns (Okabe-Ito + SVG)` |
| `settings.register` | `通俗直白 ↔ 开发者术语` | `copyRegister: plain ↔ technical` | `Plain Language ↔ Developer Terms` | `copyRegister: plain ↔ technical` |
| `settings.launcher` | `Antigravity 悬浮增强启动器` | `零魔改持久化 CDP 启动器` | `Antigravity Overlay Enhancer Launcher` | `Zero-Patch Persistent CDP Launcher` |
| `settings.storage` | `本地数据占用与清理` | `Phase-0 存储分片健康与死桶清理` | `Local Storage & Cleanup` | `Phase-0 Sharded Storage & GC` |
| `privacy.maskedToken` | `[已打码]` | `[已脱敏 / Masked]` | `[Masked]` | `[Redacted / Masked]` |

---

## 8. Magpie `v0.1.5853` 逐项功能对标处置矩阵（全量吸收 / 被动等价 / 合规排除 / 原生超越）

为确保对 Magpie `v0.1.5853` 的每一项子功能均有明确、可核验的产品决策，特制定以下逐项处置清单：

| Magpie `v0.1.5853` 具体子功能 | 处置分类 | `v2.0 / v2.1` 落地方案与差异化原因 |
| --- | --- | --- |
| **本地 HTTP MITM 反向代理抓包**（重写 `BASE_URL`、截获原始请求 JSON / HTTP 响应头 / 隐藏系统提示词 / 6 段网关排队分解） | **合规排除 (`Exclude`)** | Antigravity 为 Google OAuth/订阅直连宿主，代理抓包违反安全红线；全部改为只读本地 ConnectRPC + 流式 `transcript` 零副作用融合（§2.1、§2.2）。 |
| **网关代理多上游故障转移与请求体实时改写**（Proxy Routing / Header Injection） | **合规排除 (`Exclude`)** | 本产品为严格被动只读遥测仪器，绝不劫持、改写或转发任何模型网络流量。 |
| **`上下文` 二级嵌套面积图（`share^0.35`、`TILE_FLOOR 700px²`）+ `50×8` 400 格方格图** | **被动等价 + 数学加固 (`Passive Equivalent + Harden`)** | 基于 RPC 精确总锚 + 钳位静态基线 `B_fixed_eff` + 自适应混合字节权重对齐（诚实标 `估算 (真值总和对齐)`），补齐 `allocateWaffle400` 溢出/极值恒定 `400` 格保障与 `360px` 无空按钮响应式折叠（§5.6）。 |
| **`上下文` 4 维健康环、`~N turns` 余量、全量可搜索条目表、`ctxtext` 原文预览** | **被动等价 + 隐私超越 (`Passive Equivalent + Superior`)** | 零代理内存流式分页读取本地 `transcript`/规则/技能文件，新增 **100% 无条件凭据脱敏、`mcp_config` 原文阻断、抽屉关闭即刻销毁内存及一键跳转瘦身操作**（§2.3、§5.6）。 |
| **`"Tuned for you"` 反事实省空间模拟器 & Claude `5m vs 1h` 建议** | **全量吸收 + 模型压缩上限加固 (`Adopt + Harden`)** | 候选阈值严格按 `0.45..0.92 × compactionLimit` 缩放（Gemini `512K` 稳定在 `~230K–471K`，杜绝在 `200K` Claude 会话推荐 `260K`），增加**超大工具返回裁剪滑块（`>32K..>4K`）**并代入 `src/pricing-store.ts` 精确分期费率；Claude `5m vs 1h` 仅在 `>= 50` 次 Claude 调用时条件展示（§5.6）。 |
| **`请求` 虚拟化大表、窄屏 `data-all`/`data-ttft` 渐进折列、默认折叠 `#ledUp` 载荷胶囊、借用筛选、CSV 导出** | **全量吸收 (`Adopt`)** | 承载 `>= 2,500` 行，搜索框置于 `<tbody>` 外确保中文 IME 零失焦，CSV 增加全角/空白感知 OWASP 公式注入防护（§5.4）。 |
| **`请求` 6 指标（原第 6 项为代理 `Traffic` 字节流量）`柱状图 ↔ Fritsch-Carlson 单调折线` + 非加性中位数底柱刻标 + `272px` Top-7 联动榜** | **全量吸收 + 被动适配扩展为 7 指标 (`Adopt + Passive Adaptation`)** | 完整吸收前 5 项核心指标（`用量/花费/请求数/速度/首字响应`），将依赖代理抓包的第 6 项 `Traffic` **主动原生适配为 `空间增量 (Context Δ)`** 并新增第 7 项 `缓存复用%`；屏幕实测柱宽 `<= 30 CSS px`、描边后净空缝隙 `>= 1 CSS px`、`0.15`（`15%`）折线平铺洗色（§5.4）。 |
| **`请求` 单轮耗时瀑布抽屉** | **被动等价重构 (`Passive Equivalent`)** | 以 **Antigravity 5 段原生轮次耗时瀑布**（`停顿与缓存 · 首字响应 · 思考推演(~估) · 正文生成(~估) · 工具执行间隔(~估)`）替代代理网关瀑布，严格满足 `段 3 + 段 4 === totalStreamingMs` 不双计且支持直接点行切换与第 `k` 轮深链（§5.2、§5.4）。 |
| **`会话` 工作区树 + 阶梯火花线 + `Activity Bento`（6 指标/`<5m` 专注时长/自适应趋势/`7×24`/6 分箱直方图/Top 技能/9 类工具+16 周趋势）** | **全量吸收 + 多智能体超越 (`Adopt + Native Superiority`)** | 100% 吸收 Bento 全部子图表；在此之上独创 **D9 三字段主对话焦点锁**、5 源 WAL 感知 Swarm 拓扑融合、保留已终止 Worker 账单的去重 `Roll-up ↔ Self` 及精确跳至第 `k` 轮的非模态轨迹抽屉（§5.2、§5.5）。 |
| **`用量` `53 周` 四分位日历热力图（月份头/自动滚至最新周/悬停日期读数）+ 缓存省钱开关** | **全量吸收 + 跨时区/多币种超越 (`Adopt + Superior`)** | 本地日历 DST 安全 `371` 天网格、修复暗色图例措辞、真实独立三指标着色、支持写入净投入保护的动态省钱对账，叠加 D5 **10 币种**、未定价 `+`/`null` 诚实核算与 Orchestrator Split（§5.7）。 |
| **`配额` `剩余优先 (Left)`、`.q-elapsed` 时间竖线、`Pace ±%`、`卡片 ↔ 周期对齐表（3 态排序）`、`quotaCurve` + OLS 预测** | **全量吸收 + 实证池权重超越 (`Adopt + Empirical Pool-Weight Superiority`)** | 严格按 `usedPct`（`<65%` 石墨、`65%` 琥珀、`85%` 朱印）着色，双色光晕 `.q-elapsed`，按账号隔离的 **Active-Segment / EWMA OLS**（含耗尽态与 23h 空闲保护），并独创 **`按实测接口价 (1× API-$) ↔ 按池基准额度 (Neon 1× 等效，Carbon ~3× 权重)` 双口径容量折算** 与 `agy usage` 校准（§5.8）。 |
| **Prompt Cache 呈现（无硬编码 5m 倒计时，`hitPct` 防 `0%/100%` 误舍入）** | **实证深化超越 (`Empirical Superiority`)** | 基于本机 `18,148` 对调用实证建立 **Gemini 隐式 LRU vs Claude `~5m/1h`** 分供应商引擎，严格解耦复用率、前缀保留率与净省费率（§4）。 |
| **macOS 菜单栏原生托盘 + 极简深浅外观** | **三端五表面 + SANROK 纸墨双语域全面超越 (`Cross-Platform & Aesthetic Superiority`)** | 扩展为 **macOS / Windows / Linux 三端 5 大同步环境表面** + **SANROKstudio `宣纸 / 松烟 / 亮 / 暗` × 正交色觉纹理（8 态 `1,392` 项 WCAG AA 全通过）** + **`通俗直白 ↔ 开发者术语` 双语域与每页一键 CTA**（§6、§7）。 |

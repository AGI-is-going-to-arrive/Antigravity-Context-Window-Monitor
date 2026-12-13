# Antigravity 监控插件架构（v2.0.0）

[English](../architecture.md) · [中文首页](../../readme_CN.md)

Antigravity App 通过原生 Sidecar（`AUX_PANE` `/` 与 `SIDEBAR` `/full`）加载插件，Antigravity IDE 通过 VSIX 加载扩展，可选的 `agy` 命令行状态栏（`agy-statusline.mjs`）从当前终端会话的标准输入只读解析数据。三端共享同一套零外部 npm 运行时依赖的 TypeScript 核心架构。

## 1. 纯共享核心模块（`src/core/*`）

`src/core/` 下的所有模块均保持**零 `vscode` 运行时导入**与**零外部 npm 运行时依赖**：

| 模块 | 职责 |
| --- | --- |
| `src/core/context-display.ts` | 构建深度冻结的 `PublishedMonitorObservation`（`512K ↔ 1M`、`200K 长上下文参考线`、四维加权健康度 `0.30/0.20/0.25/0.25`、`~N 轮` 剩余空间），同源投影至概览、原生 HUD、CDP 顶栏、CDP 输入框双环与 IDE 状态栏。 |
| `src/core/transcript-scanner.ts` | 可恢复 `16 MiB`/拍 UTF-8 `StringDecoder` 流式 JSONL 扫描器（`20 MB` 超长行词法恢复、`256 KiB` 头部 + `15.75 MiB` 尾部快速窗口与全量回填、`realpathSync` 边界保护、`10 * post <= 7 * pre` 完整压缩判定、`O(n)` 分支回退切分与 `computeInheritedCallFingerprintCounts` 分支继承前缀指纹）。 |
| `src/core/static-context-sizer.ts` | 按规范化 `slug` 优先、`realpathSync` `(dev, ino)` 次之对静态技能前言去重计量，避免与 `tool_results` 中的 `SKILL.md` 正文重复统计。 |
| `src/core/context-anatomy.ts`、`context-tuning.ts` | 零 `NaN` 的 `7+1` 最大余额上下文分区融合、双层 `share^0.35` 树图（Squarified Treemap）布局、精确 `400` 格华夫图（`allocateWaffle400`）与 `0.45..0.92 × compactionLimit` 压缩线锚定瘦身模拟器。 |
| `src/core/ctxtext-inspector.ts` | `TOS-06b` 上下文条目检查器：校验已绑定会话与 `realpathSync` 路径边界，在分页前通过 `>= 512 B` 滑动窗口执行 18 类流式密钥脱敏，输出 6 字段 `mcp_config.json` 结构化摘要，支持 `<= 20,000` 字素安全分页与 `<= 256 KiB` 纯内存瞬态图片预览（`Cache-Control: no-store`）。 |
| `src/core/empirical-cache.ts` | 32 态实证提示词缓存引擎，支持 `2026-10-07` Claude Opus/Sonnet 5.5 分期 `cacheWrite5m`/`1h`（`$5/$8` 与 `$2.50/$4`）、复用率/留存率/净节省率解耦（`净缓存写入 +X%`）及 Gemini 4 `<1h / 1–2h / 2–6h / >=6h` 与 Claude `~5m` / `1h@2,700s` 温区。 |
| `src/core/quota-cap-estimator.ts`、`quota-cap-runtime.ts` | 双口径（`actual_api_1x` ↔ `pool_baseline_weighted`，`w_Carbon=3`、`w_Argon=3`、`w_Neon=1`、`w_Hydrogen=1`、`7d = 4.0× 5h`）被动 5 小时/每周配额估值器，带浮点容差 `L1 >= 0.15 - 1e-9` 结构变化提示、`60m` 周窗口宽限、固定基线与无损三方合并。 |
| `src/core/quota-curve.ts` | `'5h' \| '7d' \| 'custom'` 四段序列键、含 `reset_time_unknown` 的 7 态严格序 OLS 耗尽预测、`±5%` 步速死区与 `#quotaBurnSvg` 三轴消耗曲线生成。 |
| `src/core/sharded-json-store.ts`、`v2-state-projection.ts`、`v2-schemas.ts` | 代际分片存储 `telemetry-v2/`（脏分片 `<shard>.g<gen>.json`、`manifest.g<gen>.json`、`manifest.prev.json`、双高水位回执、`>= 2` 次检查点 / `>= 60s` GC 宽限、`v1-rollback.json.gz`）、无损 `v1.18.4 -> v2.0.0` 迁移与 `acct-<hmac>` 零明文邮箱落盘。 |
| `src/core/sqlite-readonly.ts` | 跨平台（`darwin`/`linux`/`win32`）三级只读 SQLite 门禁：一级在线 WAL 只读（`readOnly: true`、`query_only=ON`、`trusted_schema=OFF`、`cell_size_check=ON`、`busy_timeout=250`），二/三级在 `<appSupportDir>/ephemeral-sqlite-tmp/<uuid>`（位于 `telemetry-v2/` 之外）建立 `0o700` 无 WAL 私有快照（`finally` 同步删除、启动清理 `>60s` 孤儿副本、未恢复 WAL 自动 `degraded_fallback`）。 |
| `src/core/swarm-registry.ts`、`swarm-member-inventory.ts`、`topology-fusion.ts` | 只读白名单 `members.json` / `swarm.json` 注册表（单文件 `<= 512 KB`）、五源纯元数据 DAG 拓扑融合（SQL 零 `title` 读取、16 层防环、`topology-edges.json` 保留已终止 `killed` 成员）与公平预算调度器 `SwarmPollScheduler`。 |
| `src/core/poll-coordinator.ts`、`runtime-instance.ts` | 零子进程跨进程轮询租约 `shared-rpc-lease.json`（基于已认证 `(pid, port, useTls, sha256(csrfToken))` HMAC + `process.kill(pid, 0)`，覆盖 `GetUserStatus` `45s`、`RetrieveUserQuotaSummary` `45s`、`JetboxSubscribeToState` `45s`、`GetMendelFlags` `60s`、`GetAvailableModels` `5m` 与 `agy usage` `5m`）、`401/403` 流式熔断与 `<= 4.5s` 套接字归属校验。 |
| `src/core/svg-print-patterns.ts`、`statusbar-svg.ts`、`tab-routes.ts` | 12 种不透明 `acm-pat-*` 色盲安全矢量 `<pattern>`（图形对比度 `>= 3.00:1`）、8 态十六进制预解析 Base64 状态栏悬停 SVG（`2,400 / 3,200 / 5,200` 三级原子上限）与覆盖 7 主标签 + `about` 的 `186` 种深链路由解析器。 |
| `src/core/privacy-mask.ts`、`currency.ts`、`agy-usage-cli.ts`、`model-catalog-sync.ts`、`pricing-validation.ts`、`cdp-launcher-core.ts`、`release-security.ts`、`external-url.ts`、`version.ts` | 浏览器/Node 通用隐私脱敏、10 币种契约（含 `CAD`）、`agy usage --json` 调用器、零日模型与 Nano Banana 3（`M470`）目录同步、自定义单价校验、三平台持久化启动器、HTTPS `443` GitHub `SHA256SUMS.txt` 供应链校验、外部链接白名单与统一版本解析。 |

## 2. 统一冻结观测（`PublishedMonitorObservation`）与模型目录同步

每轮采集发布唯一冻结的 `PublishedMonitorObservation`，包含窗口作用域、实测模型、`512K ↔ 1M` 双上限（含 `200K 长上下文参考线` 与压缩线）、`~N 轮` 剩余空间、四维健康度、解码/端到端速度（中文通俗 `词元/秒` ↔ 术语 `tok/s`）、实证缓存读数与 10 币种会话费用。App Sidecar 与 IDE 统一通过 `applyModelCatalogSync` 同步实时模型目录，原生注册新一代主力图片生成模型 **Nano Banana 3**（`MODEL_PLACEHOLDER_M470` / `gemini-nano-banana-3`，`131,072` 上下文 / `65,536` 最大输出，`flags = 'I'`，独立 `image:MODEL_PLACEHOLDER_M470` 配额池，排序优先于并存的 `M21` `gemini-3.1-flash-image`）以及 Gemini 4 全系与 Claude 5.5 分期缓存写入费率。[遥测与计价](telemetry-and-pricing.md)

## 3. 窗口焦点、三字段根锁定与 16 层分支去重会话树

跨端偏好通过 `state-v1.json` 共享，每个窗口独立维护 `{ observedHostFocus, lockedRootId, inspectedMemberId }`：
1. **主会话绝对锁定：** 开启锁定后，后台成员活动、空白新对话和短暂缺失均不会抢占焦点；查看子成员时仅设置 `inspectedMemberId`，点击**返回主会话**即刻恢复原根会话。
2. **16 层分支前缀去重（`汇总 ↔ 自身`）：** `topology-fusion.ts` 与 `webview-chat-history-tab.ts` 支持最多 16 层防环遍历，利用 `inheritedCallFingerprintCounts` 扣除 fork 子成员继承的历史前缀调用，确保 `汇总` 费用每笔调用仅计一次，同时行内上下文 `%` 严格反映单窗口实时水位并保留已终止（`killed`）成员记录。

## 4. 7 主标签 + 3 常驻抽屉、SANROKstudio 8 态视觉与 5 大常驻表面

- **7 主标签 + 3 常驻非模态抽屉：** `src/webview-document.ts` 统一渲染 **1. 概览 · 2. 请求 · 3. 会话 · 4. 上下文 · 5. 用量与费用 · 6. 配额 · 7. 设置** + 顶栏 **`ⓘ 关于`** 及 `<aside id="acmPersistentDrawerRoot">`（抽屉 1：守恒五段请求瀑布流；抽屉 2：`Turn k / N` 逐轮轨迹；抽屉 3：`ctxtext` 预脱敏原文/媒体检查）。`webview-main.ts` 执行 4 秒键值增量 DOM 刷新，保留中文输入法组词、焦点、虚拟表滚动锚点（`requests-virtualizer.ts`）、未保存草稿与打开的抽屉（`drawer-shell.ts`），并无缝兼容全部 18 个 v1 历史深链别名。
- **SANROKstudio 8 态设计系统：** 主题和配色独立。没有已保存的偏好时，App 和 IDE 默认使用浅色主题和 **02 白底彩色**。[配色解析器](../../src/core/palette-resolver.ts)为浅色、深色、宣纸和松烟提供色值，高对比度优先。保留 12 种不透明 SVG 纹理、明暗瞬切和通俗／术语双语词表。
- **5 大常驻表面（A1–A5）：** A1 可选 App 顶栏有配额、上下文、速度、费用／累计和协作五个标签，跳转成员时校验 `handleGen`（`409 StaleMemberHandle`）。A2 可选输入框双环有 `26/28/30/32px` 四档，内环显示上下文，外环显示剩余比例最低窗口的已用量，不随 A1 所选窗口和方向变化。A3 IDE 状态栏 + 8 态 Base64 SVG 悬停卡（`2,400 / 3,200 / 5,200` 三级原子上限 + 7 标签跳转底栏）；A4 零 CDP 的 6 胶囊 `#nativeHudHost` 原生状态条；A5 纯 stdin `agy-statusline.mjs`（支持 `--show-cache`、`--quota-mode`、`--lang`、`--privacy-mask`、OSC-8 剥离与双列字素宽度）。[可选 CDP 悬浮层](cdp-overlays.md)
- **A1/A2 共享载荷：** [序列化器](../../src/app/cdp-injector.ts)将每个窗口的 UTF-8 整包限制为最多 1,842 字节。多成员会话超长时，优先保留观测对象、数据版本、模型、上下文、速度、首字延迟、缓存、用量、费用和配额，先裁剪成员与配额池明细。活跃人数和总人数取完整摘要，不从可见列表推算；未知数值保留为未知。紧急回退 `compactFallback` 不超过 640 字节。

## 5. 独立浏览器包、零明文 PII 分片存储与 Antigravity ToS 第 6 条边界

- **零运行时依赖构建与硬字节预算：** 浏览器端代码（`src/client/*`）经 `tsconfig.client.json` 独立类型检查后由 `esbuild` 打包并嵌入 16 位 `buildId`。生产宿主包通过 `scripts/build-bundles.mjs` 将静态 HTML 和 CSS 也纳入原有 Brotli 文本字典，构建时按顺序逐条比对解码结果和原文，宿主启动时还原文本表。打包与 `npm run test:dist` 严格约束 IDE VSIX 压缩 `<= 696,320 B`（`680 KiB`）/ 解压 `<= 1,887,436 B`（`1.80 MiB`）、App ZIP `<= 713,031 B`（`696.3 KiB`）并生成 `dist/SHA256SUMS.txt`。
- **合并写入（#94）：** App 和 IDE 在 GM 汇总未变时保留 `fetchedAt`。仅账号快照时间戳变化时，可随其他提交写入，或在满 30 分钟后的轮询中保存。配额跟踪的空闲心跳为 30 分钟；有待保存的配额预测通常在实质变化后按最短 30 秒间隔保存，否则间隔 15 分钟。退出时可补写待保存内容。三方合并时，仅时间戳更新不能覆盖另一端对账号的实质修改或删除。
- **账号恢复：** [DurableState](../../src/durable-state.ts) 核对安装密钥与已保存的分片代际后，才将当前账号与对应的哈希标识匹配。两端在内存中重新关联相应的 GM 记录、每日账本及迟到调用的合并基线，避免把重启误判为切换账号。未匹配时保留独立归属。
- **单次面板令牌与多窗口会话隔离（`TOS-08`）：** `sidecar-server.ts` 通过 `pendingLaunchNonces`（`MAX=32`，60 秒有效）为原生 `sidecar_sdk`（`/` 与 `/full` 正常返回 HTTP `200` 并完成单面板会话绑定）及独立回环 HTTP（`POST /api/session/exchange` 签发 `HttpOnly; SameSite=Strict; Path=/` Cookie，重放返回 `403`）提供多窗口隔离。
- **代际分片零明文 PII 存储与跨进程租约（`TOS-06`、`TOS-10`、`TOS-12`）：** `state-v1.json` 维持 `"version": 1` 轻量控制文件（`<= 1.5 MB`），重型历史按代写入 `telemetry-v2/`，磁盘与回滚包全链路采用 `acct-<hmac>`（零明文邮箱反查表，RPC 边界丢弃 `_rawResponse`）；开启隐私遮罩即时清空未脱敏 DOM 与抽屉，CSV 导出统一经 OWASP `escapeCsvCell` 防护；`poll-coordinator.ts` 在零子进程调用下执行活跃 `>= 60s` / 空闲 `>= 180s` 轮询下限与无消费方 `0 RPC/min` 休眠，全仓受 `scripts/gate-tos-audit.mjs` 10 规则 AST/产物门禁保护。

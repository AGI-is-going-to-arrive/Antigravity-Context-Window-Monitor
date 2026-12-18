# 架构与本地存储

[English](../architecture.md) · [安装](../../AGENTS.md#中文) · [指标](telemetry-and-pricing.md) · [验证](../qa/verification.md)

## 从宿主到面板

| 宿主 | 入口 | 职责 |
| --- | --- | --- |
| App Sidecar | [main.mjs](../../app-plugin/sidecars/context_monitor/main.mjs)、[服务端](../../src/app/sidecar-server.ts)、[运行时](../../src/app/sidecar-runtime.ts) | 按宿主窗口绑定面板。`/` 提供 `AUX_PANE` 窄面板，`/full` 提供 `SIDEBAR` 宽面板。 |
| IDE 扩展 | [激活入口](../../src/extension.ts)、[面板](../../src/webview-panel.ts)、[状态栏](../../src/statusbar.ts) | 跟踪该窗口的焦点，渲染 Webview，更新原生状态栏。 |
| CLI | [状态行](../../src/cli/agy-statusline-entry.ts)、[用量扫描](../../src/cli-usage-scanner.ts) | 可选状态行只读取当前标准输入。监控器可另行扫描本地 CLI 记录，计入每日账本。 |

[后端发现](../../src/discovery.ts)定位本机语言服务。[RPC 客户端](../../src/rpc-client.ts)和[轮询协调器](../../src/core/poll-coordinator.ts)减少多个进程对同一后端的重复请求。暂停一个面板后，其他面板、后台协调和健康检查仍可继续运行。

App 使用宿主为 Sidecar 注入的回环连接，IDE 通过当前窗口内置扩展提供的信息连接。连接不可用时，监控器等待恢复，不会切换账号或探测其他运行实例。实时数据暂不可用时，仍可能看到已保存的历史。无法提供连接信息的旧版 IDE，以及无法经回环地址连接后端的 WSL 环境，可能无法显示实时读数。可选的 `agy usage` 子进程使用 CLI 自身的环境，监控器会移除宿主控制凭据。

[App 面板桥接模块](../../src/app/host-bridge.ts)为每次快照轮询设置一次 15 秒超时，等待响应头和读取正文共用这段时间。超时后会忽略迟到的结果，在支持取消的环境中发出中止信号。只要轮询仍在进行，这期间排队的多次完整刷新就会合并为一次。IDE Webview 使用独立的更新流程。

对于不可变快照，仅轮询计数变化时，[Sidecar](../../src/app/sidecar-server.ts) 可以复用内容摘要。HTTP 校验标识（`ETag`）仍按请求所属的会话、窗口和视图生成。经过筛选的响应，如移除了标签内容的快照，须按实际返回的内容校验。

监控器区分宿主当前焦点、固定的主会话和正在查看的成员。[上下文读数](../../src/core/context-display.ts)属于选定对象与窗口。切换对象时应使旧读数失效。[请求历史](../../src/core/request-history.ts)和[每日账本](../../src/daily-ledger.ts)按各自的数据来源汇总。

两端共用[面板渲染](../../src/webview-document.ts)、[浏览器端源码](../../src/client/browser)和[标签路由](../../src/core/tab-routes.ts)。旧链接 `gm`、`calendar` 和 `models` 分别进入请求、用量与费用、配额。修改浏览器端源码后运行 `npm run build:bundles` 更新生成文件。发布包运行时无需额外 npm 包。

<a id="catalog"></a>

## 模型发现与计价

监控器从通过核验的宿主状态中读取可选模型列表。[刷新逻辑](../../src/core/model-catalog-refresh.ts)会比较平台 ID、模型 ID 和显示名称。增删选项或更名后，监控器会在后续轮询中重新尝试可选的 `GetAvailableModels` 查询。仅调整顺序、配额变化或切换到列表中已有的模型不会触发新一轮查询。每轮最多尝试五次，获得有效结果后停止，旧轮次迟到的响应会被忽略。

根据宿主返回的字段，[目录解析模块](../../src/core/model-catalog-sync.ts)可识别名称、别名、提供方、思考强度、原生窗口、输出上限、压缩参数和执行路由。多档共用的系列名无法唯一确定思考强度。元数据缺失时可能沿用备用上限或显示未知。刷新沿用宿主现有的本机连接，不下载代码或凭据，无需重新登录，也不在线获取价目表。GitHub 插件更新是独立流程。[API 等效费用](telemetry-and-pricing.md#helium)使用内置或自定义费率估算。

**执行路由。** 在 App 和 IDE 的目录样例中，Orchestrator (Carbon) `M667` 和 Orchestrator (Neon) `M537` 的 `plan-execute-config` 均将 `executionModel` 设为 `MODEL_PLACEHOLDER_M669`。对应条目标为 Helium，早期目录中的同一 ID 则对应 [Gemini 4 Hydrogen](telemetry-and-pricing.md#helium)。路由只描述配置，实际是否执行须查调用记录。

<a id="activity"></a>

## 启动时的活动历史

- **离线恢复。** 即使无法读取请求历史，[跟踪器](../../src/activity/tracker.ts)也会保留 v1.18.5 有效的单模型检查点、词元合计和已处理到的步骤。重新获取步骤后可单独回放以补全缺失明细。若检查点数或各模型用量与原记录不符，回放结果不会覆盖原值。
- **错误回放。** [校验模块](../../src/activity/helpers.ts)接受格式完全匹配的旧版系统错误标记 `ERROR_MESSAGE`，其标签固定为 `error`，没有步骤指纹。保存并重载后，当前时间线和每份归档中的两处记录都保留原标识。再次回放同一步骤不会重复计错。额外消息正文或意外指纹无法通过核验。
- **并发修改。** [写入模块](../../src/activity/persistence.ts)跳过未变化的时间线。[存储模块](../../src/durable-state.ts)重载后仍按原先的记录比对更改。刷新设置并再次保存后，App 和 IDE 分别新增的事件都保留，同一事件只计一次。

已保存的活动历史未通过核验时，IDE 会显示警告，仍可注册**显示上下文窗口详情**命令。App Sidecar 会记录失败日志。受影响的会话仅在内存中保留新活动，重载可能丢失这些事件。

**无效的 v1 活动历史会原样保留。** 若没有已通过核验的 v2 数据，监控器可能暂停**全部写入**，包括保存设置，以免改变原文件的任何字节。若已有通过核验的 v2 数据，语言偏好等独立更改仍可保存，无效的原文件和已核验的活动记录保持不变。请保留原文件，[只用确认兼容的备份恢复](#backup)。

<a id="replay"></a>

## 请求回放与账本重试

App 和 IDE 采用了 [#99](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/99) 中的部分 TypeScript 优化，未引入 Rust 或 WebAssembly。

- **工作区快照。** [跟踪器](../../src/gm/tracker.ts)先按工作区筛选会话，再复制选中的记录。[解析模块](../../src/gm/parser.ts)可让同一会话的多次请求共用按步骤整理的工具调用表。生成[只读快照](../../src/gm/types.ts)时，监控器只复制一次共享表，冻结副本，并仅在本次读取的同一会话内复用。实时数据仍可更新，普通读取仍获得独立副本。
- **调用匹配。** 只有两条记录能相互唯一匹配时，才补填工具和缓存明细。步骤完全一致优先于部分重合。缺少步骤时，同一执行 ID 在两边都只能对应一条调用。一条记录若同时匹配两条调用且无法区分，就不为任何一条补填明细。新的工具名称和实测缓存零值优先于旧数据。
- **变化检测。** [摘要比对](../../src/gm/summary.ts)忽略抓取时间，核对规范化后的内容。同一对共享表在每轮比对中只需检查一次。即使表的大小不变，更换工具名称也会被识别为变化。
- **账本重试。** 监控器在内存中按会话为已确认的调用标识建立索引，区分同一次执行中的不同步骤。即使后续步骤先获确认，前面待重试的调用也会保留。恢复时根据保存的标识重建索引。分支变化时，只保留分叉前未变部分的确认记录。详见[合成数据回放检查](../qa/verification.md#replay)。

## Antigravity 服务条款

请阅读 [Google 服务条款](https://policies.google.com/terms)和 [Antigravity 附加服务条款第 6 条](https://antigravity.google/terms)。第 6 条允许通过受支持的接口使用未经修改的运行时。App 端按官方文档通过[插件](https://antigravity.google/docs/plugins)加载 [Sidecar](https://antigravity.google/docs/sidecars)。官方支持这些接口不代表 Google 为本社区项目背书。仅凭静态检查无法判定合规。

不得在官方运行时之外的第三方软件或服务中直接使用 Antigravity 提供的凭据（如 OAuth 令牌）或权益，不得修改或绕过运行时，不得将 Antigravity 用作外部智能体循环或推理后端的底层模型代理，也不得在多个用户之间共享、合并或转售个人权益。

## 数据与权限

**独立调试。** 显式指定 `--standalone-port` 启动的进程会跳过宿主语言服务发现，不使用该服务的凭据，不自动运行 `agy usage`，也不继承 App 的顶部栏和输入框圆环两项 CDP 开关。该进程仍可读取本机监控数据。这些限制仅适用于独立调试进程，App 托管的 Sidecar 保留原有设置。

- [显示策略](../../src/core/display-identity.ts)取决于面板绑定和授权。已绑定的本机面板默认隐藏账号与完整路径，可以显示清理后的标题和项目短名。盾牌可将名称替换为别名，独立网页始终使用严格模式。显示设置不会改变已导出的文件。
- 监控器从本机读取遥测。[更新模块](../../src/app/plugin-updater.ts)可向 GitHub 查询版本和下载安装包。[可选 CDP 悬浮层](cdp-overlays.md)连接本机调试端口，其他本机程序也可能访问该端口。两个 App 面板均无需 CDP。
- [全局规则编辑器](../../src/global-rules.ts)可以修改选定的用户规则文件。先核对路径并备份，遇到并发修改请重新加载。仓库中的 `AGENTS.md` 在此编辑器中只读。不得覆写宿主的 `config.json` 启用插件。

新写入的配额和用量记录会对完整账号标识脱敏，包括邮箱本地部分含有 `|` 的情况。较早的副本可能包含部分地址。升级不会为清除早期片段而单独重写历史归档或私有备份。

<a id="backup"></a>

## 存储、升级与回退

[DurableState](../../src/durable-state.ts) 的默认目录如下。若设置了 `ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH`，实际使用的是该变量指定的**文件**路径，自定义文件名也可能改变配套分片目录名。复制前先在两端核实位置。

| 系统 | 监控器默认数据目录 |
| --- | --- |
| macOS | `~/Library/Application Support/Antigravity Context Monitor/` |
| Windows | `%APPDATA%\Antigravity Context Monitor\` |
| Ubuntu / Linux | `$XDG_STATE_HOME/antigravity-context-monitor/`，未指定有效目录时用 `~/.local/state/antigravity-context-monitor/` |

1. **升级前保存工作，保留已校验的旧包。** 补丁版本也要备份。复制期间确保 App 和 IDE 都不写入监控器状态。必要时停用两端插件，或使用同一时点的文件系统快照。仅暂停一个面板无法阻止其他写入。切勿强制退出宿主。
2. **成套备份。** 同时保留 `state-v1.json` 和已有的完整 `telemetry-v2/` 目录，包括 `installation.key`、清单、提交记录及各代分片。副本应私下保存在插件目录之外。标识符经过哈希处理，文件内容仍可能含有敏感信息。请勿将密钥或状态文件发到 issue。
3. **升级后再恢复使用。** 按[安装指引](../../AGENTS.md#中文)为两端安装兼容版本，核对运行构建、设置、近期请求和历史合计。校验失败时保留备份和现场。
4. **恢复或降级时**，先停止两端写入，另存当前文件。只用确认兼容的备份和配套的已校验安装包重新打开旧数据。早期构建可能无法读取新增分片。恢复后将看不到备份时点之后的变更。不要手工拼接不同代次的分片，也不要让旧版直接打开新数据。切勿为修复监控器历史而删除宿主数据库。

### 哪些情况仍会写盘

[v2 存储转换](../../src/core/v2-state-projection.ts)将控制文件和历史分开。大型工作区快照和配额账本各自保存为分片，更新时间戳或预测时可以复用原有内容。[存储模块](../../src/core/sharded-json-store.ts)写入变化的分片并提交配套元数据。`manifest.prev.json` 和 `v1-rollback.json.gz` 可辅助故障恢复，不能替代完整备份。首次迁移可能产生较多写入。

重复的相同读数无需重新保存。账号快照仅时间戳变化且在 30 分钟窗口内时，可并入后续保存。新调用、配额或账号变化仍可能触发提交。这减少了 [#94](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/94) 报告的空闲重写。

[配额协调器](../../src/core/quota-cap-runtime.ts)在复制历史数据准备保存前，会先检查估算器的状态是否变化。空闲轮询时可以跳过重复复制。定期心跳或正常退出时仍可能保存最近的观测时间。

针对 [#95](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/95)，[SQLite 读取模块](../../src/core/sqlite-readonly.ts)对满足条件的活动数据库及已有的预写日志（`-wal`）、共享内存（`-shm`）直接只读查询，避免反复复制活动数据库和预写日志。没有 WAL 的稳定数据库仍可能使用短期私有快照。数据库较多时，启动后可能需要多轮扫描，后续可复用未变文件的读取结果。macOS 上，同一磁盘卷内符合条件的大型独立数据库会优先尝试写时复制克隆。无法使用克隆时，私有快照仍可能需要完整复制。来源不安全、正忙、运行时不支持或超出预算时，可能只能看到部分数据或上次的读数。请保留 SQLite 配套文件，稍后重试。

CLI 用量扫描默认每轮共用 64 MiB 预算，活动库、WAL 和共享内存文件的大小合并计入剩余额度。独立快照和 JSON 另有每文件 16 MiB 的默认限制。这些数值只适用于 CLI 用量扫描。即使连接只读，SQLite 也可能更新已有共享内存文件中的读取标记。读取模块会跳过 WAL 配套文件不全或存在回滚日志的来源，扫描结果可保留上次完整结果或只显示已核实的来源。

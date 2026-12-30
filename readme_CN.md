# Antigravity 上下文窗口监控

[English](README.md) · [安装与升级](#安装与升级) · [2.0.9 版本说明](docs/releases/2.0.9.md#中文) · [变更日志](CHANGELOG.md#209-中文) · [智能体安装指引](AGENTS.md#中文) · [界面实景](#界面实景)

查看当前会话还剩多少空间，找出用量突增时的请求，核对配额何时重置。这个社区插件面向 macOS、Windows 和 Linux（含 Ubuntu）上的 Antigravity App 与 IDE，也为 `agy` 提供可选状态行。

<a id="界面实景"></a>

![v2 概览显示地图搜索会话的上下文余量、每天的请求数以及两组模型的 5 小时和每周配额](docs/images/zh/v2-overview.png)

*概览使用模拟数据。距自动整理参考线还剩 339,968 词元，柱状图显示最近七天的请求次数。*

<details>
<summary>展开查看同一会话的上下文构成</summary>

![上下文页用环图和八项分类展示占用构成，工具与结果占比最高，为 28.9%](docs/images/zh/v2-context.png)

分项合计包含最近一次回复，顶部用量按提示词计算，两处总量可能不同。

</details>

| 使用环境 | 安装内容 | 打开方式 |
| --- | --- | --- |
| Antigravity App | Sidecar 插件 | **+ → Context Monitor** 打开窄面板，**Plugins → Context Monitor** 打开宽面板 |
| Antigravity IDE | VSIX 扩展 | 点击状态栏，或在 macOS 按 `Cmd+Alt+M`、Windows/Linux 按 `Ctrl+Alt+M` |
| `agy` 终端 | App 插件自带的[可选状态行](docs/zh/telemetry-and-pricing.md#cli) | 在 `statusLine` 中填写脚本绝对路径，只读取当前 CLI 会话的输入 |

## 安装与升级

**升级前请保存工作并保留已校验的旧安装包，补丁版本也一样。** 在两端都停止写入后[一起备份状态文件和全部历史分片](docs/zh/architecture.md#backup)，或使用同一时点的文件系统快照。App 和 IDE 共用数据时请一起升级。回退需要旧包和配套备份。

**若活动历史未通过核验**，重载可能丢失新事件。v1 历史无效且没有已核验的 v2 数据时，监控器可能暂停全部写入。已有通过核验的 v2 数据时，其他独立更改仍可能保存。[请保留原文件，只用确认兼容的备份恢复](docs/zh/architecture.md#backup)。

### App

- **App 2.0.9**　待 [GitHub Releases](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases) 的 `v2.0.9` 标签和资产齐备，且[一行安装命令](AGENTS.md#bootstrap)已指定 `2.0.9` 后再执行。安装器会按 `SHA256SUMS.txt` 校验 App 的 ZIP 包。
- **使用本地源码**　按[本地构建步骤](AGENTS.md#local)安装。未指定版本的 `--upgrade` 会选取已发布版本，可能与本地代码不同。
- **请智能体安装**　可直接发送“请阅读 `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor` 中的 `AGENTS.md`，为我的 Antigravity App 安装或升级 Antigravity Context Monitor。”

安装前后均在可信源码目录执行 `node scripts/install-app-plugin.mjs --status --json`。核对插件已启用、Sidecar 进程活跃且健康检查通过，运行版本和构建标识与安装包一致。如需重载，在 **Customizations → Installed → Antigravity Context Monitor** 将插件**关闭再开启**，然后复查。请保持宿主运行。

### IDE

安装 2.0.9 时，请从同版 GitHub Release 获取 VSIX，并按指引[校验后安装](AGENTS.md#ide)。若从 [Open VSX](https://open-vsx.org/extension/AGI-is-going-to-arrive/antigravity-context-monitor) 安装，请先核对商店版本。保存工作后执行 **Developer: Reload Window**，在 **ⓘ 关于**核对版本。刷新快捷键为 `Cmd+Alt+Shift+R` 或 `Ctrl+Alt+Shift+R`。

App 的两个面板和原生状态条都无需 CDP。[可选 App 悬浮层](docs/zh/cdp-overlays.md)需要本机调试端口，默认关闭。

## 2.0.9 有哪些变化

- **大量历史记录。** App 和 IDE 分批准备和核验要保存的数据，批次之间可处理面板请求。两端仍核验完整的提交回执链，v2 文件格式不变。
- **App 刷新。** 窄面板和宽面板现在只请求每个标签页的一份内容。旧客户端仍可按原来的方式获取包含标签别名的响应。

## 使用面板

1. **查看当前窗口。** 在**概览**选择会话，或锁定主会话后检查 Swarm 成员，再点**返回主会话**。在**上下文**选中历史点，点**查看请求**。地图和方格显示当前构成。
2. **追查用量。** 展开**模型、会话与费用**，点时间柱或模型缩小范围。点会话数进入匹配的**会话**列表。点费用可查看同一时段的全部**请求**，含未计价项。
3. **查找旧请求。** 在已绑定的本机面板选择**请求 → 更多筛选 → 来源 → 本机历史**。历史可能包含本机不同账号的请求。查找时间未知的记录时，移除日期和时段条件，选**全部时间**。等历史核验完成后再导出。
4. **核对费用与配额。** **用量与费用**使用独立的每日账本，**配额**显示可用的重置周期。费用末尾有 `+` 表示仅部分请求可估价。[查看各项读数的含义](docs/zh/telemetry-and-pricing.md)。
5. **自选配色。** 在**设置 → 外观与语言**预览 [36 套配色](docs/magpie-upgrade-v2/PALETTES.md#中文)或自行调色。主题单独设置。未保存过偏好时默认使用**浅色**和 **02 白底彩色**，已保存的选择继续生效。

**共享屏幕前**请点盾牌，隐藏会话标题、项目名和计价面板中含隐私信息的模型别名。请另行检查导出文件，妥善保管监控数据和备份。

## 常见问题

| 情况 | 核对步骤 |
| --- | --- |
| 升级后找不到 App 面板 | 对照安装与运行中的 `buildId`。即使 `reloadRequired` 为假，也要核对 `processActive` 和 `healthResponsive`。按[重载步骤](AGENTS.md#中文)复查。 |
| App 升级超时 | 面板停止等待后，安装仍有可能完成。重试前请先运行 `node scripts/install-app-plugin.mjs --status --json` 核对状态。如文件校验失败，请停止安装，核对发布版本和对应的校验清单。 |
| App 提示已安装该版本 | 更新器会保留磁盘上的同版或更高版本。将插件关闭再开启，然后在 **ⓘ 关于**核对版本。 |
| IDE 快捷键无响应 | 将焦点移出终端，在命令面板运行**显示上下文窗口详情**。 |
| 列表为空或缺少费用 | 清除筛选，刷新并核对历史状态。缺少调用时间或当时单价会[影响汇总](docs/zh/telemetry-and-pricing.md)。 |
| 发现大量磁盘写入 | 先核对运行版本。迁移、新请求和配额变化仍会写盘。操作文件前先看[存储说明](docs/zh/architecture.md#backup)。 |

## 文档与协议

[产品规格](docs/zh/product.md) · [架构与备份](docs/zh/architecture.md) · [设计规范](docs/zh/design.md) · [指标和 CLI](docs/zh/telemetry-and-pricing.md) · [CDP](docs/zh/cdp-overlays.md) · [MIT 许可](docs/zh/license.md)

[早期截图](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/tree/cd6ddbd82917ef1e9215b3db72b0b6d508e65919/docs/images/zh) · [1.18.1 演示视频](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.18.1/acm-promo-07-sticker-zh.mp4) · [视频致谢](docs/video-credits.md#中文)

## 致谢

感谢 [@DepravityDemo](https://github.com/DepravityDemo) 测量保存大量历史记录时的卡顿和 App 快照重复传输的数据量，并在 [#111](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/111) 中提交改进方案和测试。

感谢 [@DepravityDemo](https://github.com/DepravityDemo) 定位 App 更新失败的原因并改进打包方式（[#109](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/109)），以及测量并改进大量历史记录保存时的卡顿（[#110](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/110)）。

感谢 [@zgat](https://github.com/zgat) 测量重复写盘的开销，并在 [#108](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/108) 中提交改进方案和回归测试。

感谢 [@DepravityDemo](https://github.com/DepravityDemo) 定位 App 上下文读数消失（[#105](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/105)）、隐私打码与列表滚动卡顿（[#106](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/106)）和速度读数失真（[#107](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/107)）的问题，并提交修复方案和测试。

感谢 [@DepravityDemo](https://github.com/DepravityDemo) 提交长会话刷新修复（[#103](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/103)）和 App 面板唤醒修复（[#104](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/104)），并为两项修复提供回归测试。

感谢 [@gitstq](https://github.com/gitstq) 报告 IDE 命令缺失问题（[#100](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/100)）并提出启动修复方案（[#101](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/101)）。感谢 [@Slandes-Z](https://github.com/Slandes-Z) 提供性能优化建议和旧版错误标记修复方案（[#99](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/99)）。

感谢 [@Slandes-Z](https://github.com/Slandes-Z) 修复快照轮询超时问题（[#97](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/97)），并减少轮询和用量核对中的重复计算（[#98](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/98)）。

感谢 @uzengo91 提供可复现的状态文件写入测量（[#94](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/94)），@bill-rocket 追查 SQLite 反复复制现象（[#95](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/95)），以及 @zgat 提供 macOS 实测、写时复制方案和会话历史筛选案例（[PR #96](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/96)）。

感谢 @gitstq 贡献全局规则编辑器与四路径探测方案（[PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78)、[PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)），感谢 @GHTGXL 提供超大会话与 Windows 升级排障记录（[Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79)），感谢 @orangeezhu 定位长会话尾部恢复场景（[Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86)、[PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)），以及感谢 [LINUX DO 社区](https://linux.do/)。

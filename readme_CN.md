# Antigravity 上下文窗口监控

**v2.0.0 候选版，尚未发布。** 在 Antigravity App 或 IDE 查看上下文余量、查找高费用请求、核对本地用量和配额。可选 `agy` 状态行只读标准输入。

[English](README.md) · [安装与升级](#三步安装与升级) · [AI 安装指引](AGENTS.md#中文) · [界面实景](#界面实景) · [本轮验收](docs/magpie-upgrade-v2/USAGE-REDESIGN.md) · [早期 v2 草案](docs/releases/2.0.0.md#中文) · [1.18.5](docs/releases/1.18.5.md#中文) · [1.18.4](docs/releases/1.18.4.md#中文) · [变更日志](CHANGELOG.md#200-中文)

**早期版本中文演示 · 54 秒**

https://github.com/user-attachments/assets/ec0e1ff2-88bd-43d3-8eda-c61b3712a47c

[下载高清原片（MP4）](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.18.1/acm-promo-07-sticker-zh.mp4)

## 能力矩阵

| 能力维度 | Antigravity App（侧边插件 Sidecar） | Antigravity IDE（VSIX 扩展） | `agy` CLI（`statusLine`） |
| --- | :---: | :---: | :---: |
| **宿主形态** | `AUX_PANE`（`/`，`360px`）+ `SIDEBAR`（`/full`）+ `SKILL.md` | 状态栏 + SVG 悬停卡 + Webview 面板 | 纯只读 stdin 管道（`agy-statusline.mjs`） |
| **主题与术语** | 跟随宿主或固定浅色、深色、宣纸、松烟 | 高对比度、可选纹理、通俗或术语表达 | `--lang <en\|zh>` · `--no-color` / `NO_COLOR` |
| **上下文与多智能体** | 窗口、逐次历史、地图与方格、脱敏检查 | 同源读数、主会话锁定与成员检查 | 上下文占比、分母基准、`sub:N` 子智能体数 |
| **常驻显示** | 原生 HUD、可选 CDP 顶栏和输入框圆环 | 状态栏、SVG 悬停卡、可选 HUD | `--show-cache` · `--quota-mode` · `--privacy-mask` |
| **5 大常驻表面（A1–A5）** | A4 原生 6 胶囊 HUD（默认开）+ 可选 CDP A1 顶栏与 A2 `26–32px` 7 弧圆环 | A3 状态栏 + 8 态 Base64 SVG 悬停卡 + A4 HUD | A5 `--show-cache` · `--quota-mode` · `--privacy-mask` |
| **分片存储、模型与账号安全** | `telemetry-v2/` 代际分片（`state-v1.json <= 1.5 MB`、`acct-<hmac>`）、Nano Banana 3 `M470` | 零子进程跨进程轮询租约 + 三级只读 SQLite | 零磁盘/数据库读取（`64 KB / 1500 ms` stdin） |
| **运行时依赖 / 宿主修改** | 零外部 npm 依赖 / 零 `app.asar` 或二进制补丁 | 零外部 npm 依赖 / 标准 VS Code VSIX API | 零外部 npm 依赖 / 纯 Node 内置模块 |

## 三步安装与升级

### 1. Antigravity App（原生侧边插件 — macOS / Windows / Linux）

以下命令安装 GitHub Release。试用本分支需用 `--local-dir` 和 `--no-remote-fallback` 指定已校验的本地产物。发布包仅从 GitHub 白名单域名经 HTTPS 443 获取，`SHA256SUMS.txt` 校验失败即停止。可请助手安装或自行运行安装器。

> 请阅读 `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor` 中的 `AGENTS.md`，为我的 Antigravity App 安装或升级 Antigravity Context Monitor。

```bash
# macOS / Linux（curl + node）
curl -fsSL https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/main/scripts/install-app-plugin.mjs -o /tmp/acm-install.mjs && node /tmp/acm-install.mjs --from-github && rm -f /tmp/acm-install.mjs
```

```powershell
# Windows PowerShell（irm + node）
$f = Join-Path $env:TEMP 'acm-install.mjs'; irm 'https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/main/scripts/install-app-plugin.mjs' -OutFile $f; node $f --from-github; Remove-Item $f -Force
```

在 **Customizations → Installed**（`customization://antigravity-context-monitor`）启用插件。用 `--status --json` 核对版本、buildId、启用与运行状态。需要重载时手动**关闭再开启**，切勿强杀宿主。点侧栏 **+** 打开窄面板，或从 **Plugins → Context Monitor** 打开宽面板。本地安装及可选 `--check-remote` 见 [AGENTS.md](AGENTS.md#中文)。

### 2. Antigravity IDE（VSIX 扩展 — macOS / Windows / Linux / WSL）

从 [Open VSX](https://open-vsx.org/extension/AGI-is-going-to-arrive/antigravity-context-monitor) 安装，或下载 [GitHub Releases](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases) 的 `antigravity-context-monitor-<version>.vsix`，用同版本 `SHA256SUMS.txt` 核对 SHA-256 后执行下方命令。

```bash
antigravity-ide --install-extension antigravity-context-monitor-<version>.vsix --force
```

在 IDE 内执行 **Developer: Reload Window** 安全重载。使用 `Cmd+Alt+M`（macOS）/ `Ctrl+Alt+M`（Windows/Linux）打开面板，`Cmd+Alt+Shift+R` / `Ctrl+Alt+Shift+R` 刷新连接。

### 3. 按需开启的可选增强（零二进制修改）

- **App 悬浮层（默认关闭）。** 两个侧边面板和原生 HUD 都不需要 CDP。要启用可选顶栏和输入框圆环，请选**设置 → 悬浮层与 CDP → 一键生成持久化启动器**，或运行 `node scripts/install-app-plugin.mjs --setup-cdp-launcher`。详见 [CDP 悬浮层指南](docs/zh/cdp-overlays.md)和[兼容性检查](docs/magpie-upgrade-v2/USAGE-REDESIGN.md#compat)。
- **可选只读 `agy` CLI `statusLine`：** 在 `~/.gemini/antigravity-cli/settings.json` 中指向 `~/.gemini/config/plugins/antigravity-context-monitor/bin/agy-statusline.mjs`（支持 `--show-quota-value`、`--show-cache`、`--quota-mode <left|used>`、`--lang <en|zh>`、`--privacy-mask`），详见 [CLI 状态行与遥测指南](docs/zh/telemetry-and-pricing.md)。

## v2.0.0 更新亮点

- **[已记录用量](docs/magpie-upgrade-v2/USAGE-REDESIGN.md#recorded-usage)** 可包含本机不同账号的请求，隐去账号身份。在已绑定的本机 App（SDK）或 IDE 面板中，打开**请求 → 筛选 → 来源 → 本机历史**。要查时间未知的请求，请选**全部时间**，并移除仍在生效的时段标签。
- **追查用量。** 在概览点会话数，只看所示时段内有请求的会话。点**请求次数**或 **API 估算费用**，都能查看同一时段的全部请求，含未计价项。点时间柱或模型可缩小范围。会话行的**全部请求**覆盖该会话所有时段和所有可见来源。
- **核对数据。** 只有调用时间有效、响应型号精确且有当时适用的费率，才估算历史请求的 API 参考金额。费用尾随 `+` 表示部分计价。**用量与费用**日历采用独立账本，请求有记录时日历仍可能为空。输入含缓存读写，输出含推理。
- **查旧记录。** 标题和项目取决于各端能核实的信息。同一面板内可用 `#短码` 搜索请求和会话，短码可能重复。没有匹配项时清空筛选。整表为空时，历史可能仍在校验，先刷新并核对来源和总数再导出。
- **共享屏幕。** 已绑定的本机面板默认显示清理后的标题与项目短名，账号和完整路径默认打码。点顶栏盾牌切到严格模式，以别名代替标题和项目名。独立网页始终严格。在**设置 → 外观与语言**选主题或关闭自动悬停提示，仍可点击 `?` 或按 Enter、空格查阅。相关复核见 [1.18.5 #90–92](docs/releases/1.18.5.md#中文)。

## 界面实景

视频和图集取自早期版本。当前操作和核对步骤见[本轮验收说明](docs/magpie-upgrade-v2/USAGE-REDESIGN.md)。

[![概览中的会话上下文和配额](docs/images/zh/hero-overview.webp)](docs/images/zh/hero-overview.webp)

### 概览 · 多智能体
展开 Swarm 成员查看实测模型、单窗口上下文占比与去重后的整组费用，或一键切入成员详情并通过**返回主会话**恢复根锁定。
[![概览 · 多智能体](docs/images/zh/overview-swarm.webp)](docs/images/zh/overview-swarm.webp)

### 请求（原模型调用）
选择指标，按状态或模型筛选虚拟化明细，点开一行核对实测和估算耗时。
[![请求](docs/images/zh/model-calls.webp)](docs/images/zh/model-calls.webp)

### 会话与上下文解剖
按标题或项目找会话。在上下文页选中时间点，再点**查看请求**。原记录仍可用时，点**返回上下文**回到原点。地图与方格展示当前构成。
[![会话](docs/images/zh/aux-pane-sessions.webp)](docs/images/zh/aux-pane-sessions.webp)

### 用量与费用
按来源核对活动日历、API 参考金额、缓存净收益、工作区排行和自定义费率，支持十币种。
[![用量与费用](docs/images/zh/usage-cost.webp)](docs/images/zh/usage-cost.webp)

### 配额与模型目录
查看 5 小时和每周剩余配额、重置时间及各档读数。可展开 Nano Banana 3（M470）等模型规格，条件允许时用 `agy usage` 校准。
[![配额](docs/images/zh/models-quotas.webp)](docs/images/zh/models-quotas.webp)

### 设置
App 和 IDE 默认使用**浅色**主题和 **02 白底彩色**，保留已保存的偏好。打开**设置 → 外观与语言 → [配色方案](docs/magpie-upgrade-v2/PALETTES.md#中文)**，从 36 套配色中点选预览，再点**应用**。想用深色或跟随 Antigravity，在**主题**中单独选择。编辑全局规则前先核对当前路径，保留空保存拦截、冲突保护与本地备份。
[![设置](docs/images/zh/settings-global-rules.webp)](docs/images/zh/settings-global-rules.webp)

### Antigravity IDE
在面板中固定会话，或选择**跟随活跃会话**。将鼠标悬停在 IDE 状态栏上查看详情。要在状态栏直接显示生成速度、输入复用比例或会话估算费用，请在**设置 → 外观与语言 → IDE 状态栏**中开启对应选项。
[![Antigravity IDE](docs/images/zh/ide-light.webp)](docs/images/zh/ide-light.webp)

### App 悬浮层
点开可选顶栏或输入框圆环，查看上下文、生成速度、首字延迟、缓存命中率和估算费用。看到**精简显示**时，请打开面板查看详情。暂停一个 App 面板的自动刷新，不影响另一个面板。
[![App 悬浮层](docs/images/zh/cdp-overlays.webp)](docs/images/zh/cdp-overlays.webp)

## 阈值速查与常见排错

| 指标 / 现象 | 阈值或行为说明 | 快速排查建议 |
| --- | --- | --- |
| **上下文压力** | 平稳 `<65%` · 偏高 `65–79%` · 高压 `≥80%` · 溢出 `≥100%`，先核对分母 | 打开**上下文**看历史与分类，复制**交接指令 v2** 或自行执行 `/compact` |
| **实证提示词缓存** | Gemini 4 `<1h / 1–2h / 2–6h / >=6h` 温区；Claude `~5m` 与 `1h@2700s`（`cacheWrite5m`/`1h`） | 对照复用率、留存率与 `含缓存估算 ↔ 无缓存目录价`（写入大于节省时诚实标注 `净缓存写入 +X%`） |
| **配额续航** | 预测依赖采样和重置时间，池基准与 API 估算口径不同 | 对照剩余和已用，有条件时用 `agy usage` 校准 |
| **升级后提示 `reloadRequired`** | 磁盘已安装版本/`buildId` 与运行中 Sidecar 不同 | 打开 `customization://antigravity-context-monitor` 将插件**关闭再重新开启**（严禁强杀宿主） |
| **`CDP 未就绪` / `host_missing_flag`** | 已开启可选 CDP 悬浮层但宿主未带 `--remote-debugging-port` | 在**设置**页一键生成持久化启动器，完全退出宿主（macOS `Cmd+Q` 后等约 5 秒）重启并点击「重新检测」 |
| **超大轨迹 / 分片存储** | 可恢复 `16 MiB`/拍流式 JSONL 扫描；`state-v1.json <= 1.5 MB` + `telemetry-v2/` 代际分片 | 超大会话自动增量回填；非当前活跃历史账号在磁盘与界面统一呈现确定性 `acct-<hmac>` 脱敏标识 |

## 架构与技术合规边界

| 维度 | 客观技术事实 |
| --- | --- |
| **宿主边界** | 通过 Sidecar SDK、IDE VSIX、`SKILL.md` 与 `agy` 集成。严禁修改或重签名 `app.asar`、`Info.plist`、`language_server`、`agy`。只用 `agy plugin enable` 启用，禁止手改 `~/.gemini/config/config.json` |
| **账号哈希与只读 SQLite** | `telemetry-v2/` 采用代际分片与 `acct-<hmac>` 磁盘哈希（不落盘明文邮箱反查表，RPC 解析边界直接丢弃 `_rawResponse`），`ctxtext` 分页前执行 18 类流式密钥脱敏，SQLite 采用三级只读门禁（`query_only=ON`，私有 `0o700` 临时副本位于 `telemetry-v2/` 之外） |
| **零子进程跨进程轮询租约与网络边界** | `shared-rpc-lease.json` 跨进程协调全部状态/配额/目录 RPC 与 `agy usage`（活跃 `>=60s` / 空闲 `>=180s`，无活跃 UI/HUD/CDP 消费方时休眠至 `0 RPC/min`）；不提取 OAuth 凭据、不外传遥测，唯一可选外网请求为带 ETag 节流的 HTTPS `443` GitHub Releases 更新检查 |
| **可选 CDP 与 CLI** | CDP 默认关闭，仅调用 `Page.enable`、`Page.getFrameTree`、`Runtime.enable`、`Runtime.addBinding`、`Runtime.evaluate`。按目标核验操作和焦点回执，可回退到带鉴权的回环桥，不读 Cookie 或输入内容。`agy-statusline.mjs` 仅读取有界 stdin（`64 KB / 1500 ms`） |
| **运行时依赖与开源协议** | 零外部运行时 npm 依赖（纯 Node.js 内置模块 + 满足严格字节上限的 `esbuild` 打包产物）；采用 **MIT** 许可证的独立开源代码库 |

## 进阶文档与协议

项目由 **AGI-is-going-to-arrive** 维护。[架构设计](docs/zh/architecture.md) · [遥测、计价与 CLI 状态行](docs/zh/telemetry-and-pricing.md) · [CDP 悬浮层](docs/zh/cdp-overlays.md) · [设计系统](docs/zh/design.md) · [产品规格](docs/zh/product.md) · [MIT 许可证说明](docs/zh/license.md)

## 致谢

感谢 @gitstq 贡献全局规则编辑器与四路径探测方案（[PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78)、[PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)），感谢 @GHTGXL 提供超大会话与 Windows 升级排障记录（[Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79)），感谢 @orangeezhu 定位长会话尾部恢复场景（[Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86)、[PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)），以及感谢 [LINUX DO 社区](https://linux.do/)。

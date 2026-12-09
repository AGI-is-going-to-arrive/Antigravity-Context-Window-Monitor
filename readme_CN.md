# Antigravity 上下文窗口监控

面向 **Antigravity App**、**Antigravity IDE** 与 **`agy` CLI** 状态行的本地只读遥测工作台：提供 `7+1` 上下文空间解剖、请求级五段瀑布流、分支前缀去重的 Swarm 会话树、实证提示词缓存与 10 币种 API 等效账单，以及池权重校准的 5 小时 / 每周配额消耗预测。

[English](README.md) · [安装与升级](#三步安装与升级) · [AI 安装指引](AGENTS.md#中文) · [界面实景](#界面实景) · [v2.0.0 发布说明](docs/releases/2.0.0.md#中文) · [v1.18.4 发布说明](docs/releases/1.18.4.md#中文) · [变更日志](CHANGELOG.md#200-中文)

**中文演示 · 54 秒**

https://github.com/user-attachments/assets/ec0e1ff2-88bd-43d3-8eda-c61b3712a47c

[下载高清原片（MP4）](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.18.1/acm-promo-07-sticker-zh.mp4)

## 能力矩阵

| 能力维度 | Antigravity App（侧边插件 Sidecar） | Antigravity IDE（VSIX 扩展） | `agy` CLI（`statusLine`） |
| --- | :---: | :---: | :---: |
| **宿主形态** | `AUX_PANE`（`/`，`360px`）+ `SIDEBAR`（`/full`）+ `SKILL.md` | 状态栏 + SVG 悬停卡 + Webview 面板 | 纯只读 stdin 管道（`agy-statusline.mjs`） |
| **7 主标签 + 3 常驻抽屉 + `ⓘ`** | `概览 · 请求 · 会话 · 上下文 · 用量与费用 · 配额 · 设置` | 完整 7 标签 + 3 非模态抽屉 + 18 历史别名 | 单行终端摘要（剥离 ANSI / OSC-8） |
| **SANROKstudio 8 态视觉系统** | `宣纸 #EDEAE4` · `松烟 #1F2829` · `浅色` · `深色` + 高对比 × 12 色盲矢量纹理 | 8 态 WCAG 2.1 AA + 通俗（`词元/秒`）↔ 术语切换 | `--lang <en\|zh>` · `--no-color` / `NO_COLOR` |
| **空间解剖与多智能体拓扑** | `7+1` 树图 ↔ `400` 格华夫图、瘦身模拟器、`ctxtext` 抽屉、`汇总 ↔ 自身` 树 | 同源 `PublishedMonitorObservation` + 三字段根锁定 | 上下文占比、分母基准、`sub:N` 子智能体数 |
| **5 大常驻表面（A1–A5）** | A4 原生 6 胶囊 HUD（默认开）+ 可选 CDP A1 顶栏与 A2 `26–32px` 7 弧圆环 | A3 状态栏 + 8 态 Base64 SVG 悬停卡 + A4 HUD | A5 `--show-cache` · `--quota-mode` · `--privacy-mask` |
| **分片存储、模型与账号安全** | `telemetry-v2/` 代际分片（`state-v1.json <= 1.5 MB`、`acct-<hmac>`）、Nano Banana 3 `M470` | 零子进程跨进程轮询租约 + 三级只读 SQLite | 零磁盘/数据库读取（`64 KB / 1500 ms` stdin） |
| **运行时依赖 / 宿主修改** | 零外部 npm 依赖 / 零 `app.asar` 或二进制补丁 | 零外部 npm 依赖 / 标准 VS Code VSIX API | 零外部 npm 依赖 / 纯 Node 内置模块 |

## 三步安装与升级

### 1. Antigravity App（原生侧边插件 — macOS / Windows / Linux）

将下面这一句话发送给任意 AI 编程助手（Antigravity、Claude Code、Codex），或直接运行零克隆安装命令（强制 HTTPS `443` GitHub 域名白名单与 fail-closed `SHA256SUMS.txt` 校验）：

> 请阅读 `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor` 中的 `AGENTS.md`，为我的 Antigravity App 安装或升级 Antigravity Context Monitor。

```bash
# macOS / Linux（curl + node）
curl -fsSL https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/main/scripts/install-app-plugin.mjs -o /tmp/acm-install.mjs && node /tmp/acm-install.mjs --from-github && rm -f /tmp/acm-install.mjs
```

```powershell
# Windows PowerShell（irm + node）
$f = Join-Path $env:TEMP 'acm-install.mjs'; irm 'https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/main/scripts/install-app-plugin.mjs' -OutFile $f; node $f --from-github; Remove-Item $f -Force
```

在 **Customizations → Installed**（`customization://antigravity-context-monitor`）中启用 **Antigravity Context Monitor**，随后通过侧边栏 **`+`** 菜单（`AUX_PANE`）或左侧 **Plugins → Context Monitor**（`SIDEBAR`）打开。覆盖升级运行中的 Sidecar 时，请手动**关闭再重新开启**插件——绝不强杀正在运行的 Antigravity 进程。本地显式安装（`--local-dir` / `--no-remote-fallback`）与状态核验（`--status --check-remote`）详见 [AGENTS.md](AGENTS.md#中文)。

### 2. Antigravity IDE（VSIX 扩展 — macOS / Windows / Linux / WSL）

通过 [Open VSX](https://open-vsx.org/extension/AGI-is-going-to-arrive/antigravity-context-monitor) 安装，或从 [GitHub Releases](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases) 下载 `antigravity-context-monitor-<version>.vsix` 与 `SHA256SUMS.txt` 后执行：

```bash
antigravity-ide --install-extension antigravity-context-monitor-<version>.vsix --force
```

在 IDE 内执行 **Developer: Reload Window** 安全重载。使用 `Cmd+Alt+M`（macOS）/ `Ctrl+Alt+M`（Windows/Linux）打开面板，`Cmd+Alt+Shift+R` / `Ctrl+Alt+Shift+R` 刷新连接。

### 3. 按需开启的可选增强（零二进制修改）

- **持久化 CDP 悬浮层（App 端，默认关闭）：** 核心侧边面板（`AUX_PANE` / `SIDEBAR`）与 A4 原生 HUD 完全无需 CDP。**设置 → 悬浮层与 CDP** 提供**一键生成持久化启动器**（支持 `26/28/30/32px` 输入框圆环尺寸预设；或运行 `node scripts/install-app-plugin.mjs --setup-cdp-launcher`），详见 [CDP 悬浮层指南](docs/zh/cdp-overlays.md)。
- **可选只读 `agy` CLI `statusLine`：** 在 `~/.gemini/antigravity-cli/settings.json` 中指向 `~/.gemini/config/plugins/antigravity-context-monitor/bin/agy-statusline.mjs`（支持 `--show-quota-value`、`--show-cache`、`--quota-mode <left|used>`、`--lang <en|zh>`、`--privacy-mask`），详见 [CLI 状态行与遥测指南](docs/zh/telemetry-and-pricing.md)。

## v2.0.0 更新亮点

- **7 主标签 + 3 常驻抽屉工作台与 SANROKstudio 8 态视觉系统：** 升级为 `概览 · 请求 · 会话 · 上下文 · 用量与费用 · 配额 · 设置` + 顶栏 `ⓘ 关于`（4s 增量 DOM 补丁不打断中文输入法/滚动/草稿，兼容全部 18 个历史深链别名），覆盖 `宣纸 Paper #EDEAE4`、`松烟 Ink #1F2829`、`浅色`、`深色` 与高对比度 × 12 种 `acm-pat-*` 色盲安全矢量 `<pattern>`，内置 56 键**通俗直白（`词元/秒`）↔ 开发者术语（`tok/s`）**双语词表。
- **上下文解剖（标签 4）、虚拟化请求账本（标签 2）与 Swarm 会话树（标签 3）：** 提供 `7+1` 空间分区双层 `share^0.35` 树图 ↔ `400` 格最大余额华夫图、压缩线锚定瘦身模拟器与 18 类流式预脱敏 `ctxtext` 检查抽屉；新增 `>= 2,500` 行虚拟化请求表（7 指标图表、Top-7 榜单、守恒五段耗时瀑布流抽屉、OWASP 防注入 CSV 导出）以及 16 层分支前缀去重的 Swarm `汇总 ↔ 自身` 会话树 + `Activity Bento` + 逐轮轨迹抽屉。
- **实证缓存、池权重配额、Nano Banana 3 与 5 大常驻表面：** 支持 `1× API-$ ↔ 池基准（Neon 1× 等效）` 配额估值（`Carbon/Argon w=3`、`7d ≈ 4× 5h`）、7 态严格序 OLS 耗尽预测、`371` 天周一对齐四分位热力图（10 币种），率先支持 **Nano Banana 3**（`gemini-nano-banana-3` / `MODEL_PLACEHOLDER_M470`，`131,072` 上下文 / `65,536` 最大输出）及 Gemini 4 与 Claude 5.5 分期 `5m`/`1h` 缓存写入费率，同步升级 A1–A5 五大常驻表面与 `telemetry-v2/` 零明文邮箱分片存储（`state-v1.json <= 1.5 MB`、`acct-<hmac>`）。完整说明见 [v2.0.0 发布说明](docs/releases/2.0.0.md#中文)。

## 界面实景

[![概览中的会话上下文和配额](docs/images/zh/hero-overview.webp)](docs/images/zh/hero-overview.webp)

### 概览 · 多智能体
展开 Swarm 成员查看实测模型、单窗口上下文占比与去重后的整组费用，或一键切入成员详情并通过**返回主会话**恢复根锁定。
[![概览 · 多智能体](docs/images/zh/overview-swarm.webp)](docs/images/zh/overview-swarm.webp)

### 请求（原模型调用）
筛选 `>= 2,500` 行虚拟化请求明细，联动 7 指标趋势图、Top-7 排行与守恒五段耗时瀑布流抽屉。
[![请求](docs/images/zh/model-calls.webp)](docs/images/zh/model-calls.webp)

### 会话与上下文解剖
在 16 层分支前缀去重的 `汇总 ↔ 自身` 会话树（含逐轮轨迹抽屉）、`Activity Bento` 与标签 4 **上下文**（树图 ↔ `400` 格华夫图 + 瘦身模拟器）间无缝切换。
[![会话](docs/images/zh/aux-pane-sessions.webp)](docs/images/zh/aux-pane-sessions.webp)

### 用量与费用
按 `1×` API 参考单价与 10 币种核对 `371` 天周一对齐四分位热力图、工作区排行榜、缓存净收益/写入溢价及自定义费率。
[![用量与费用](docs/images/zh/usage-cost.webp)](docs/images/zh/usage-cost.webp)

### 配额与模型目录
默认**剩余优先**展示 `5h`/`7d` 共享配额池（支持 `1× API-$ ↔ 池基准 Neon 1× 等效` 切换）、7 态 OLS 消耗曲线、`agy usage` 校准及含 Nano Banana 3（`M470`）的模型规格。
[![配额](docs/images/zh/models-quotas.webp)](docs/images/zh/models-quotas.webp)

### 设置
切换 8 态 SANROK 主题与 `+CB` 色盲矢量纹理、通俗/术语表达、四路径全局规则编辑器（含空保存拦截与 `mtime` 冲突保护）及脱敏备份。
[![设置](docs/images/zh/settings-global-rules.webp)](docs/images/zh/settings-global-rules.webp)

### Antigravity IDE
从 IDE 状态栏查看 8 态 Base64 SVG 悬停卡（`<= 2,400 / 3,200 / 5,200` 三级原子预算）与完整 7 标签 Webview 面板。
[![Antigravity IDE](docs/images/zh/ide-light.webp)](docs/images/zh/ide-light.webp)

### App 悬浮层
默认提供零 CDP 的 6 胶囊 `#nativeHudHost` 原生状态条；按需开启 `< 1,843 B` 5 标签顶栏胶囊组与 `26–32px` 7 弧段输入框圆环。
[![App 悬浮层](docs/images/zh/cdp-overlays.webp)](docs/images/zh/cdp-overlays.webp)

## 阈值速查与常见排错

| 指标 / 现象 | 阈值或行为说明 | 快速排查建议 |
| --- | --- | --- |
| **上下文压力** | 平稳 `<65%` · 偏高 `65%–79%` · 高压 `>=80%` · 溢出 `>=100%`（`512K ↔ 1M` + `200K 长上下文参考线`） | 打开**上下文**页（树图 ↔ `400` 格华夫图 + 瘦身模拟器），或复制**交接指令 v2** / 执行 `/compact` |
| **实证提示词缓存** | Gemini 4 `<1h / 1–2h / 2–6h / >=6h` 温区；Claude `~5m` 与 `1h@2700s`（`cacheWrite5m`/`1h`） | 对照复用率、留存率与 `含缓存估算 ↔ 无缓存目录价`（写入大于节省时诚实标注 `净缓存写入 +X%`） |
| **配额与 OLS 续航** | 已用占比石墨色 `<65%` · 琥珀 `65%–84%` · 朱砂 `>=85%`；`±5%` 步速死区；7 态严格序 OLS | 切换 `1× API-$ ↔ 池基准（Neon 1× 等效）`、固定基线，或点击**通过 `agy usage` 校准配额** |
| **升级后提示 `reloadRequired`** | 磁盘已安装版本/`buildId` 与运行中 Sidecar 不同 | 打开 `customization://antigravity-context-monitor` 将插件**关闭再重新开启**（严禁强杀宿主） |
| **`CDP 未就绪` / `host_missing_flag`** | 已开启可选 CDP 悬浮层但宿主未带 `--remote-debugging-port` | 在**设置**页一键生成持久化启动器，完全退出宿主（macOS `Cmd+Q` 后等约 5 秒）重启并点击「重新检测」 |
| **超大轨迹 / 分片存储** | 可恢复 `16 MiB`/拍流式 JSONL 扫描；`state-v1.json <= 1.5 MB` + `telemetry-v2/` 代际分片 | 超大会话自动增量回填；非当前活跃历史账号在磁盘与界面统一呈现确定性 `acct-<hmac>` 脱敏标识 |

## 架构与技术合规边界

| 维度 | 客观技术事实 |
| --- | --- |
| **Antigravity ToS 第 6 条边界对齐** | 严格通过官方扩展机制（`sidecar_sdk`、IDE VSIX、`SKILL.md`、`agy` CLI）运行；零修改、零补丁、零重签名 `app.asar`、`Info.plist`、`language_server`、`agy` 或 `~/.gemini/config/config.json`（仅调用官方 `agy plugin enable`） |
| **零明文 PII 分片存储与只读 SQLite** | `telemetry-v2/` 采用代际分片与 `acct-<hmac>` 磁盘哈希（不落盘明文邮箱反查表，RPC 解析边界直接丢弃 `_rawResponse`），`ctxtext` 分页前执行 18 类流式密钥脱敏，SQLite 采用三级只读门禁（`query_only=ON`，私有 `0o700` 临时副本位于 `telemetry-v2/` 之外） |
| **零子进程跨进程轮询租约与网络边界** | `shared-rpc-lease.json` 跨进程协调全部状态/配额/目录 RPC 与 `agy usage`（活跃 `>=60s` / 空闲 `>=180s`，无活跃 UI/HUD/CDP 消费方时休眠至 `0 RPC/min`）；不提取 OAuth 凭据、不外传遥测，唯一可选外网请求为带 ETag 节流的 HTTPS `443` GitHub Releases 更新检查 |
| **可选 CDP 与纯只读 CLI** | CDP 悬浮层默认关闭，WebSocket 严格白名单限制为 `{'Runtime.evaluate', 'Page.enable'}`，零 `innerHTML`/`.value`/Cookie 读取且单包 `< 1,843 B`；`agy-statusline.mjs` 仅读取有界 stdin（`64 KB / 1500 ms`） |
| **运行时依赖与开源协议** | 零外部运行时 npm 依赖（纯 Node.js 内置模块 + 满足严格字节上限的 `esbuild` 打包产物）；采用 **MIT** 许可证的独立开源代码库 |

## 进阶文档与协议

项目由 **AGI-is-going-to-arrive** 维护。[架构设计](docs/zh/architecture.md) · [遥测、计价与 CLI 状态行](docs/zh/telemetry-and-pricing.md) · [CDP 悬浮层](docs/zh/cdp-overlays.md) · [设计系统](docs/zh/design.md) · [产品规格](docs/zh/product.md) · [MIT 许可证说明](docs/zh/license.md)

## 致谢

感谢 @gitstq 贡献全局规则编辑器与四路径探测方案（[PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78)、[PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)），感谢 @GHTGXL 提供超大会话与 Windows 升级排障记录（[Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79)），感谢 @orangeezhu 定位长会话尾部恢复场景（[Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86)、[PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)），以及感谢 [LINUX DO 社区](https://linux.do/)。

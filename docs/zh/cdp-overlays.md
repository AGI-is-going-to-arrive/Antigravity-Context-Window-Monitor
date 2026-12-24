# App 悬浮层与 CDP 启动器

[English](../cdp-overlays.md) · [中文首页](../../readme_CN.md)

在 Antigravity App 中，点侧栏 **+** 打开窄面板（`AUX_PANE`），或从 **Plugins → Context Monitor** 打开宽面板（`SIDEBAR`）。两个面板和面板内的原生状态条（HUD）都不依赖 CDP。两处可选悬浮层位于 **App 工作区**，不在面板内。

**两项悬浮层默认关闭。** 仅在用户明确选择后启用悬浮层或创建启动器。在**设置 → 悬浮层与 CDP** 中，可勾选**显示输入框旁的圆环**、**显示窗口右上角浮条与配额看板**，或同时勾选两项。

悬浮层需要本机调试端口。其他本机程序可能通过该端口查看或控制 App。请遵守 [Antigravity 服务条款第 6 条](https://antigravity.google/terms)，不得使用 CDP 绕过运行时或服务限制。官方[插件](https://antigravity.google/docs/plugins)和 [Sidecar](https://antigravity.google/docs/sidecars) 指南未单独确认支持本项目的 CDP 实现。

## 侧栏正常，但看不到悬浮层

1. 核对两个开关，再看**重新检测**按钮上方的提示。仅凭「CDP 未就绪」不能确定原因。启动器「已创建」也不表示这次打开的 App 已启用 CDP。
2. 若提示未找到主窗口，打开有聊天输入框的工作区，等加载完成后点**重新检测**。它会重试已勾选的悬浮层，和面板的普通「刷新」不同，不改开关、不创建启动器，也不重启 App。
3. 若提示本次启动未启用 CDP 或连接无响应（旧残留），关闭再开启插件只能重载插件，无法改变 App 的启动方式。先保存工作，由你自行完全退出 App（macOS 用 `Cmd+Q`），再从已有的 **Antigravity (CDP)** 启动器打开，无需重复创建。工作区加载后重新检测，核对已勾选的控件是否出现。不要强制退出正在对话的宿主。

## 创建、定位和移除启动器

打开**设置 → 悬浮层与 CDP**创建、定位或移除启动器。也可在可信源码目录中只运行所需操作对应的命令。

| 操作 | 命令 |
| --- | --- |
| 查看说明 | `node scripts/install-app-plugin.mjs --print-cdp-guide` |
| 创建启动器 | `node scripts/install-app-plugin.mjs --setup-cdp-launcher` |
| 移除启动器 | `node scripts/install-app-plugin.mjs --remove-cdp-launcher` |

| 平台 | 生成的位置与行为 |
| --- | --- |
| macOS | 优先生成 `/Applications/Antigravity (CDP).app`，无写权限时使用 `~/Applications/`。启动器带 CDP 角标，确认框默认选中「取消」。用户确认后等待原进程退出，最多 15 秒；自动化权限不足时显示提示。如需固定到程序坞，从访达拖入生成的启动器。 |
| Windows | 在桌面和开始菜单创建带角标的 `.lnk` 快捷方式，兼容 OneDrive 桌面路径。目标直接指向带参数的 `Antigravity.exe`，可固定到任务栏。 |
| Linux | 安装 `~/.local/share/applications/antigravity-cdp.desktop`、`~/.local/bin/antigravity-cdp` 与 SVG 图标。支持常规安装、Snap 和 AppImage；已有实例占用时显示提示。 |

移除启动器不会退出正在运行的 App。要关闭本机调试端口，请保存工作，自行退出 App 后从普通图标重新打开。仅关闭悬浮层不能关闭宿主的调试端口。

## 手动启动与重新检测

先保存工作，由你自行完全退出 Antigravity App。macOS 用户可按 `Cmd+Q`。随后只需运行适合本机的一组命令。

**macOS**

```bash
while pgrep -f '^/Applications/Antigravity\.app/Contents/MacOS/Antigravity($| )' >/dev/null; do
  sleep 0.5
done
open -a "/Applications/Antigravity.app" --args --remote-debugging-port=0
```

**Windows PowerShell**

```powershell
& "$env:LOCALAPPDATA\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=0
```

**Windows 命令提示符**

```cmd
"%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=0
```

**Linux**

```bash
antigravity --remote-debugging-port=0
```

启动后点击「设置 → 悬浮层与 CDP → 重新检测」。

## 阅读与操作悬浮层

点击输入框旁的**圆环**查看用量。点击**右上角浮条**的速度读数，或先点配额再选**速度**。窄窗口可点 **···（更多遥测指标）→ 生成速度**。关闭悬停提示后仍可点击。面板内 HUD 的「速度」打开**请求**页，不是浮条的速度详情。

与主面板核对时，先确认是同一会话或同一位多智能体成员，等两边刷新后再比。核对模型，并确认上下文分母是自动压缩上限还是原生窗口上限。确认空白的新会话可以显示 `0%`；`—` 表示暂无读数。

| 读数 | 如何核对 |
| --- | --- |
| 速度 | **最近一次调用**是单次样本。**会话加权**和**平均**按有效样本的输出总量除以总耗时。解码速度只计流式生成时间，端到端速度还计入首字延迟（TTFT）。[疑似集中返回](telemetry-and-pricing.md#speed)时，解码速度可能缺测，端到端速度仍可能有效。「等待首字」「短样本」都表示计时样本不足。 |
| 缓存 | **近期缓存命中**通常看最近一轮的首次模型调用，低于 10% 标为**冷启动**。平均值与 HUD 看当前会话中有读数的调用，按提示词元总量计算缓存读取占比。冷启动与高平均值可以并存。宿主未上报缓存读取量时，首个调用也可能显示 `0%`，不能单凭该值断定未命中。 |
| 配额 | 顶栏遵循所选的**剩余**或**已用**方向。输入框旁的外环始终显示全部配额池中剩余比例最低的周期的**已用**比例。可选的等效金额是估算值。 |

多智能体会话内容过长时，悬浮层优先保留当前模型、上下文、速度、首字延迟、缓存、用量、费用和活跃人数／总人数，先省略成员名称或配额池明细。「精简显示」表示部分明细省略，不代表会话空闲。到**配额**页核对各池，到**请求**页查看单次调用。

在**设置 → 外观与语言 → [配色方案](../magpie-upgrade-v2/PALETTES.md#中文)**选好颜色后点**应用**。未保存过偏好时默认使用**浅色**主题和 **02 白底彩色**。主题单独选择；字号、圆环尺寸和高对比度在**悬浮层与 CDP** 中调整。

### 在 App 顶栏同时查看两个配额周期

在**设置 → 悬浮层与 CDP** 中，将 **App 顶栏配额周期**改为 **5 小时 + 每周**。默认的**跟随配额周期**沿用全局选择。**App 顶栏配额池**默认选中**全部配额池**，也可以选**当前会话**、**Gemini** 或 **Premium (Claude / GPT)**。选择**当前会话**时，顶栏跟随所选会话的模型所在的配额池。

App 和 IDE 共用本机数据时，两端共享这两项偏好。若 IDE 在后台，切回前台可查看 App 中的更改。顶栏沿用已有的配额读数。修改偏好不会开启 CDP，也不会改变面板 HUD 或 IDE 状态栏。

同时显示两个周期并选择全部配额池时，每个周期分别取剩余比例最低的池。例如 `96% 5h | 83% wk` 两项可能分别来自 Gemini 和 Premium。切换为**已用**后显示 `4% 5h | 17% wk`。此例中顶栏圆环、告警和可用的配额估值都对应每周读数。点击配额可核对来源并查看全部可用配额池。

缺少一个周期时只显示另一项。所选池没有读数时显示 `—`。窗口过窄时，顶栏可能只显示剩余比例较低的周期，点击可查看另一项读数和可用的配额估值。

## 多窗口与连接限制

注入器先核对目标是否属于当前 Antigravity Hub 会话，再建立连接。显式指定的调试端口优先于旧端口文件。每个窗口使用与自身来源绑定的有限授权，只能执行打开面板、刷新、暂停或恢复，以及同步会话焦点。窗口导航、断开、关闭功能和重启均会撤销该授权。更新的悬浮层通过内容哈希识别。

macOS 上关闭所有窗口后，如果 App 仍在程序坞中运行，重开窗口时会以约 2.5 秒间隔重试查找 Hub。两个开关都关闭时，悬浮层停止探测端口、宿主进程和 WebSocket 连接。[显示规则与数据来源](telemetry-and-pricing.md)

# App 悬浮层与 CDP 启动器

[English](../cdp-overlays.md) · [中文首页](../../readme_CN.md)

App 的侧栏视图、宽屏面板和原生 HUD 可以直接使用。输入框上下文环和右上角状态栏默认关闭；只有需要这两个悬浮层时，才需要通过 Chrome DevTools Protocol（CDP）连接 App。

## 创建、定位和移除启动器

打开「设置 → 悬浮层与 CDP」，选择创建持久化启动器，可在同一卡片中定位或移除。源码仓库也提供以下命令。

```bash
node scripts/install-app-plugin.mjs --setup-cdp-launcher
node scripts/install-app-plugin.mjs --remove-cdp-launcher
node scripts/install-app-plugin.mjs --print-cdp-guide
```

| 平台 | 生成的位置与行为 |
| --- | --- |
| macOS | 优先生成 `/Applications/Antigravity (CDP).app`，无写权限时使用 `~/Applications/`。启动器带 CDP 角标，确认框默认选中「取消」。用户确认后等待原进程退出，最多 15 秒；自动化权限不足时显示提示。如需固定到程序坞，从访达拖入生成的启动器。 |
| Windows | 在桌面和开始菜单创建带角标的 `.lnk` 快捷方式，兼容 OneDrive 桌面路径。目标直接指向带参数的 `Antigravity.exe`，可固定到任务栏。 |
| Linux | 安装 `~/.local/share/applications/antigravity-cdp.desktop`、`~/.local/bin/antigravity-cdp` 与 SVG 图标。支持常规安装、Snap 和 AppImage；已有实例占用时显示提示。 |

这些启动器独立于宿主程序，保留原 App 的文件和签名。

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

输入框上下文环、顶栏、概览和原生 HUD 读取同一份观测。查看同一个会话和数据版本时，各处采用相同的窗口分母、数值及超限显示规则。会话发生过上下文压缩（`N >= 1`）时，输入框上下文环的 `/compact` 行会显示压缩次数徽章（如 `已压缩 N 次` / `Compacted ×N`）及对应三语提示。「配额」「上下文」「速度」「总量」四种详情可以切换，详情浮层展示 5 小时与每周**估算等效配额**、数据来源、基线对比与调用结构变化提示；开启 `showQuotaValue` 后，顶栏配额胶囊还会追加精简等效配额金额（默认关闭，保持 4 胶囊紧凑布局）。「打开面板」跳转到相应标签，也兼容旧版链接名称。

悬浮层识别分屏中获得焦点的聊天。点击图标会保留输入框焦点；流式回复的正文更新跳过布局重算。悬停约 250 毫秒打开详情，相邻项目之间有 350 毫秒切换宽限。设置里可选择紧凑、标准、大号字体和高对比度配色。弹窗使用浏览器顶层显示，按可用空间定位。新会话的 0% 与缺少读数时的 `—` 分别显示。

## 多窗口与连接限制

注入器先核对目标是否属于当前 Antigravity Hub 会话，再建立连接。显式指定的调试端口优先于旧端口文件。悬浮层动作（刷新、打开面板、暂停或恢复）与 `focusConversation` 会话焦点同步优先通过双向 CDP WebSocket 绑定（`Runtime.enable` + `Runtime.addBinding` 注册 `__acmOverlayActionV1` + `Runtime.bindingCalled`）通信，并通过受来源校验保护的 `Runtime.evaluate` 返回异步执行回执（`deliverActionResult`）；无需从渲染进程发起 `fetch()`，从而在 Remote-SSH（`capo`）窗口中彻底避开 Electron 对 `http://127.0.0.1:<port>` 的回环拦截（修复按钮「未连接 / Offline」与圆环卡在 `No active model` / `0 / 0`），并在无 CDP 绑定时自动回退至带鉴权的本地回环 HTTP `/api/overlay/action` 桥。每个窗口使用与自身来源绑定的 256-bit 有限授权（恒定时间校验 + 主框架 `executionContextId` 隔离，拦截子框架/iframe 调用），窗口导航时即时轮换并在断开、关闭功能和重启时撤销。更新的悬浮层通过内容哈希识别。

macOS 上关闭所有窗口后，如果 App 仍在程序坞中运行，重开窗口时会以约 2.5 秒间隔重试查找 Hub。两个开关都关闭时，悬浮层停止探测端口、宿主进程和 WebSocket 连接。[显示规则与数据来源](telemetry-and-pricing.md)

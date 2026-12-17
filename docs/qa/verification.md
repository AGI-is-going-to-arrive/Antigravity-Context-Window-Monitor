# Verifying a v2 build · v2 构建验证

[Installation](../../AGENTS.md#english) · [安装](../../AGENTS.md#中文) · [Backup](../architecture.md#backup) · [备份](../zh/architecture.md#backup)

This is a checklist. Record results per commit, build ID, platform, runtime and host version. Keep synthetic checks, packaged artifact checks and live host observations separate. Mark skipped or unavailable checks explicitly. Never publish raw logs containing local paths, accounts or conversations.

本页提供复测步骤。按提交、构建标识、平台、运行时和宿主版本记录结果。区分合成数据测试、安装包测试和原生宿主实测，注明跳过或未能执行的项目。不要发布含本机路径、账号或会话内容的原始日志。

## Local checks · 本地检查

Use a disposable full Git checkout with a supported [Node version](../../package.json). Run each step only after the previous step succeeds. Packaging rebuilds bundles. `--require-all` produces a manifest for the App ZIP, App tarball and IDE VSIX together.

使用完整的独立 Git 克隆和[项目指定的 Node 版本](../../package.json)，前一步成功后再执行下一步。打包会重新生成构建产物。`--require-all` 为 App ZIP、App tar.gz 和 IDE VSIX 生成同一份校验清单。

The 2.0.1 release limits the App ZIP to 704 KiB (720,896 bytes). The IDE VSIX limits remain 680 KiB compressed and 1.80 MiB unpacked. Both packaging and distribution checks enforce these limits.

2.0.1 的 App ZIP 上限为 704 KiB（720,896 字节）。IDE VSIX 仍限制为压缩后 680 KiB、解压后 1.80 MiB。打包和分发检查都会核对这些上限。

The distribution check reads the v1.18.5 installer from Git history for backward compatibility. In a shallow clone, fetch the v1.18.5 tag and its objects first. A source ZIP alone lacks that history.

发行包兼容性检查会从 Git 历史读取 v1.18.5 安装器。浅克隆需先取回 v1.18.5 标签及相应 Git 对象。源码 ZIP 不包含这段历史。

```sh
npm ci
npm run typecheck
npm run typecheck:client
npm run typecheck:tests
npm run build:bundles
npm run gate:ast
npm run gate:tos
npm run test:all
npm run package
node scripts/package-app-plugin.mjs --require-all
npm run test:dist
```

Where the official CLI is installed, run `agy plugin validate --strict --json dist/antigravity-context-monitor-app`. Compare the ZIP, tarball and VSIX SHA-256 values to `dist/SHA256SUMS.txt`. A local App-only build does not validate the VSIX. [Browser fixtures](../../tests/e2e) use synthetic data. Static checks only establish the rules they inspect.

已安装官方 CLI 的环境还可运行 `agy plugin validate --strict --json dist/antigravity-context-monitor-app`。核对三件产物与 `dist/SHA256SUMS.txt`。仅构建 App 无法验证 VSIX。[浏览器夹具](../../tests/e2e)使用合成数据。静态检查只能验证所检查的规则。

## Runtime evidence · 运行证据

The optional [manifest verifier](../../scripts/verify-v2-gate-manifest.mjs) checks one full native run (`lane`) or the three native systems together (`matrix`). This replaces the old phase reports. To collect evidence, run the commands below in place of `npm run test:all` after a clean build. Use an empty output directory outside the repository. Install or locate a compatible browser and `agent-browser` before the dashboard run. Use `ACM_GATE_CHROMIUM` to select a local browser.

[清单验证工具](../../scripts/verify-v2-gate-manifest.mjs)可核对单平台完整运行（`lane`）或三个原生系统的组合结果（`matrix`），旧阶段报告已停用。需要留存证据时，完成干净构建后用以下命令代替 `npm run test:all`。输出目录须在仓库外且为空。浏览器检查需要本机浏览器和 `agent-browser`，可用 `ACM_GATE_CHROMIUM` 指定浏览器。

On macOS or Ubuntu, start a fresh run in a shell. / macOS 或 Ubuntu 在终端初始化新一轮运行。

```sh
export ACM_GATE_RUN_ID="$(node -p 'require("node:crypto").randomUUID()')"
REPORTS="$(mktemp -d)"
```

On Windows, use PowerShell. / Windows 使用 PowerShell。

```powershell
$env:ACM_GATE_RUN_ID = [guid]::NewGuid().ToString()
$REPORTS = (New-Item -ItemType Directory -Path (Join-Path $env:TEMP $env:ACM_GATE_RUN_ID)).FullName
$ACM_GATE_RUN_ID = $env:ACM_GATE_RUN_ID
```

Run in the same shell. / 在同一终端依次运行。

```sh
npm test -- --reporter=default --reporter=./scripts/vitest-assertion-reporter.mjs --outputFile="$REPORTS/vitest-unit.json"
npm run test:integration -- --reporter=default --reporter=./scripts/vitest-assertion-reporter.mjs --outputFile="$REPORTS/vitest-integration.json"
node scripts/run-browser-e2e-gate.mjs --run-id "$ACM_GATE_RUN_ID" --output "$REPORTS/browser-e2e.json"
node scripts/verify-v2-gate-manifest.mjs --scope lane --run-id "$ACM_GATE_RUN_ID" --reports-dir "$REPORTS"
```

For `--scope matrix`, share one fresh run ID and byte-identical source inputs across all jobs. Put their respective reports in `darwin/`, `linux/` and `win32/` under a common reports directory and pass that parent to the verifier. Each job may set a distinct `ACM_GATE_JOB_ID`. Never copy one platform’s reports into another. A passing manifest covers the automated checks only.

运行 `--scope matrix` 时，三个原生系统共用同一新运行标识和逐字节一致的源码输入。在汇总目录的 `darwin/`、`linux/`、`win32/` 下分别放入对应平台的报告，将汇总目录传给验证工具。每个任务可设置独立的 `ACM_GATE_JOB_ID`。不得跨平台复用结果。通过清单只表示自动化检查通过。

Vitest requires at least one assertion in each passing test. The report records observed `assertionCalls`. The AST check finds incomplete `expect` chains and disabled tests. The browser runner counts its own checks. The verifier rejects missing suites, undeclared skips, duplicated cases, stale reports and input changes. A platform-specific skip leaves that behavior unverified on that system.

Vitest 要求通过的用例至少执行一次断言。报告记录实测 `assertionCalls`，静态检查负责发现不完整的 `expect` 调用链和停用的用例，浏览器独立计数。缺失套件、未声明的跳过、重复用例、过期报告或输入变化都会被拒绝。按平台跳过的行为在该平台仍属未验证。

## Regression checks · 回归检查

- **Storage / 存储** — Seed a disposable v1 state with large workspace snapshots, migrate and warm up. Repeat identical and timestamp-only account updates, advancing `lastSeen` by 15 seconds over two minutes. Count state and shard writes separately from process-wide I/O. Change quota, restart and verify data. Race a timestamp update with a second writer’s quota change, switch or removal. / 使用含大型工作区快照的临时 v1 状态。迁移并预热后，重复提交相同读数，再每 15 秒推进一次 `lastSeen`，持续两分钟。分别统计状态与分片写入和进程总 I/O。更新配额并重启核验，再复测双端并发更新、切号和移除。
- **SQLite** — Use temporary databases with rows in the main file and a live WAL. Check both scanner paths for current rows, bytes copied, invalidation after a commit, missing shared memory, concurrent writes and budget limits. Leave user databases alone. / 使用主库与 WAL 分别含有记录的临时数据库，核对同步和异步路径的读数、复制量、新提交后的缓存失效、缺少共享内存、并发写入和预算限制。不要改动用户数据库。
- **History / 历史** — Seed a session with model A on one day and model B on another. Check combined filters, undated legacy calls, repeated step identifiers, local midnight and return navigation. Verify partial pricing, pending history and unavailable exports. / 构造跨日更换模型的会话，核对组合筛选、无日期旧记录、重复步骤标识、本地午夜和返回定位。检查部分计价、历史核验中和暂不可导出状态。
- **Privacy and settings / 隐私与设置** — Use synthetic names. Toggle the shield before a delayed refresh, then check visible labels, accessible names, tooltips and details. Use disposable rules files for conflicts, blank saves and changed paths. / 用虚构名称测试迟到刷新，切换盾牌后核对可见文本、无障碍名称、提示和详情。用临时规则文件验证编辑冲突、空保存和路径变化。

## Optional native IDE test · 可选原生 IDE 测试

After packaging and generating `dist/SHA256SUMS.txt`, run `npm run test:ide` on a desktop with Antigravity IDE installed. This separate [smoke test](../../tests/installed-ide-ui.cjs) opens a dedicated IDE test window. It checks the VSIX checksum and compares the installed extension with `dist-stage/ide/extension.js`. It uses a temporary home, user data directory and extensions directory. The test host checks activation and registration of the four commands. It requests each of the seven tab destinations, refreshes and runs the activity shortcut, checking that the same panel stays open. Verify the selected tab and rendered content separately in the running IDE.

完成打包并生成 `dist/SHA256SUMS.txt` 后，可在装有 Antigravity IDE 的桌面运行 `npm run test:ide`。[这项实机检查](../../tests/installed-ide-ui.cjs)单独执行，打开专用 IDE 测试窗口。脚本核验 VSIX 摘要，将安装后的扩展与 `dist-stage/ide/extension.js` 对照，使用临时主目录、用户数据目录与扩展目录。测试宿主检查扩展激活和四个命令的注册情况，依次请求七个标签页，执行刷新和活动面板快捷命令，并核对面板复用。另在运行中的 IDE 检查标签选中状态与显示内容。

| OS | Executable / 启动路径 |
| --- | --- |
| macOS, Ubuntu / Linux | Use `antigravity-ide` on `PATH` or set `ACM_IDE_CLI` to the CLI executable path. / 使用 `PATH` 中的 `antigravity-ide`，也可用 `ACM_IDE_CLI` 指定 CLI 可执行文件路径。 |
| Windows | Set `ACM_IDE_CLI` to the absolute path of the IDE’s `.exe`. / 必须将 `ACM_IDE_CLI` 设为 IDE 的 `.exe` 绝对路径。 |

This flow passed on macOS during 2.0 development. It checks native commands and panel reuse. Verify rendered data, live conversations, other platforms and the App separately.

2.0 开发期间，此流程已在 macOS 实测通过。结论限于原生命令和面板复用。面板数据、实时会话、其他平台及 App 仍须分别验证。

## Native hosts · 原生宿主

Repeat with the same verified artifacts on Windows, macOS and Ubuntu. Record each App and IDE result independently. Only exercise optional integrations with permission.

在 Windows、macOS 和 Ubuntu 上使用同一批已校验产物，分别记录 App 与 IDE 结果。仅在授权后检查可选集成。

| Surface / 入口 | What to verify / 核对项目 |
| --- | --- |
| App | Installed and running build IDs, enabled plugin, responsive Sidecar, both **+** and **Plugins**, independent pause and manual refresh. / 核对安装及运行构建、启用和健康状态、两个面板入口、独立暂停与手动刷新。 |
| IDE | Activation after reload, status bar, hover, keyboard shortcut, detail panel, switching windows and pinned sessions. / 核对重载激活、状态栏、悬停、快捷键、详情面板、多窗口切换和会话锁定。 |
| Both / 两端 | Seven tabs, **ⓘ About**, empty and populated views, unavailable data, narrow and wide layouts, keyboard, locale, high contrast and saved preferences after restart. / 核对七个标签、关于、空白与非空、缺数据、窄宽布局、键盘、语言、高对比度及重启后的偏好。 |
| Optional / 可选 | CLI stdin boundaries, authorized App overlays, Remote-SSH focus and graceful fallback. / 核对 CLI 标准输入边界、已授权的 App 悬浮层、Remote-SSH 焦点和降级。 |

Use [the v2 guide](../magpie-upgrade-v2/USAGE-REDESIGN.md) for detailed navigation and [the 1.18.5 regression scenarios](../magpie-upgrade-v2/USAGE-REDESIGN.md#compat) for hover help, overlay actions and compaction counts. Earlier host observations do not verify a new build.

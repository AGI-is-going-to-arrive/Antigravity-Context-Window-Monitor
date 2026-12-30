# Verifying 2.0.9 · 2.0.9 构建验证

[Installation](../../AGENTS.md#english) · [安装](../../AGENTS.md#中文) · [Backup](../architecture.md#backup) · [备份](../zh/architecture.md#backup)

This is a checklist. Record results per commit, build ID, platform, runtime and host version. Keep synthetic checks, packaged artifact checks and live host observations separate. Mark skipped or unavailable checks explicitly. Never publish raw logs containing local paths, accounts or conversations.

本页提供复测步骤。按提交、构建标识、平台、运行时和宿主版本记录结果。区分合成数据测试、安装包测试和原生宿主实测，注明跳过或未能执行的项目。不要发布含本机路径、账号或会话内容的原始日志。

## Local checks · 本地检查

Use a disposable full Git clone with a supported [Node version](../../package.json). Run each step only after the previous step succeeds. Packaging rebuilds bundles. `--require-all` produces a manifest for the App ZIP, App tarball and IDE VSIX together.

使用完整的独立 Git 克隆和[项目指定的 Node 版本](../../package.json)，前一步成功后再执行下一步。打包会重新生成构建产物。`--require-all` 为 App ZIP、App tar.gz 和 IDE VSIX 生成同一份校验清单。

Check the [packager](../../scripts/package-app-plugin.mjs) and [distribution limits](../../scripts/test-dist.mjs). The App ZIP limit is 708 KiB (724,992 bytes) for both App-only builds and full releases. Verify that 724,992 bytes passes and 724,993 bytes fails. The IDE VSIX allows 696,320 bytes compressed and 1,887,436 bytes unpacked. Measure README and changelog after link rewriting. The packager uses 20,480 bytes as its README size threshold.

核对[打包](../../scripts/package-app-plugin.mjs)和[分发限制](../../scripts/test-dist.mjs)。单独构建 App 和完整发布时，App ZIP 上限均为 708 KiB（724,992 字节）。确认 724,992 字节可通过，724,993 字节会被拒绝。IDE VSIX 压缩后上限为 696,320 字节，解压后为 1,887,436 字节。按包内链接改写后的 README 和变更日志核算大小，包内 README 的阈值为 20,480 字节。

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

Compare the SHA-256 of the rebuilt `scripts/install-app-plugin.mjs` with the [pinned command](../../AGENTS.md#bootstrap). Check that its tag and installer arguments target the same version as both manifests.

对照[一行安装命令](../../AGENTS.md#bootstrap)，核验重新构建的 `scripts/install-app-plugin.mjs` 的 SHA-256。确认固定标签和安装参数均与两端清单版本一致。

Where the official CLI is installed, run `agy plugin validate --strict --json dist/antigravity-context-monitor-app`. Compare the ZIP, tarball and VSIX SHA-256 values to `dist/SHA256SUMS.txt`. A local App-only build does not validate the VSIX. [Browser fixtures](../../tests/e2e) use synthetic data. Static checks only establish the rules they inspect.

已安装官方 CLI 的环境还可运行 `agy plugin validate --strict --json dist/antigravity-context-monitor-app`。核对三件产物与 `dist/SHA256SUMS.txt`。仅构建 App 无法验证 VSIX。[浏览器夹具](../../tests/e2e)使用合成数据。静态检查只能验证所检查的规则。

Only after release approval, use the four assets named in the [2.0.9 notes](../releases/2.0.9.md#english) for GitHub. Verify the exact filenames and all three checksums. A local build gives no evidence of publication.

仅在发布获批后，才可向 GitHub 发布 [2.0.9 说明](../releases/2.0.9.md#中文)列出的四项资产。逐一核对文件名和三项摘要。本地构建无法证明已经发布。

## Browser checks and runtime evidence · 浏览器检查与运行证据

For a release run, replace `npm run test:all` above with the commands below, then resume at `npm run package`. The [report checker](../../scripts/verify-v2-gate-manifest.mjs) reads unit, integration and dashboard reports for one native system (`lane`) or all three (`matrix`). Use an empty report directory outside the repository. Record the separate palette result alongside the run, outside that directory.

发布验证时，用下方命令替换上文的 `npm run test:all`，完成后从 `npm run package` 继续。[清单验证工具](../../scripts/verify-v2-gate-manifest.mjs)核对一个原生系统（`lane`）或全部三个系统（`matrix`）的单测、集成测试和仪表盘报告。使用仓库外的空目录保存报告，配色编辑器结果另存于该目录之外。

Both browser runners use a local Chrome or Chromium executable, Node with `--permission` support and the native `agent-browser` executable on `PATH` (`agent-browser.exe` on Windows). Set `ACM_GATE_CHROMIUM` to the browser executable’s absolute path if needed. On Ubuntu, check that the selected browser can launch with its sandbox enabled. Check the integration report for browser skips even when Vitest exits successfully.

两套浏览器脚本均需本地 Chrome 或 Chromium、支持 `--permission` 的 Node，以及 `PATH` 中的原生 `agent-browser` 可执行文件（Windows 为 `agent-browser.exe`）。必要时将 `ACM_GATE_CHROMIUM` 设为浏览器可执行文件的绝对路径。在 Ubuntu 上确认所选浏览器能在启用沙箱时启动。即使 Vitest 正常退出，也要核对集成测试中跳过的浏览器用例。

For a single system, use the setup for your shell below. For a matrix, generate the UUID once and supply that same value to each job. Each job needs its own report directory.

单平台使用下方对应的终端命令。三平台联合验证时只生成一次 UUID，在各任务中使用同一值，每个任务单独创建报告目录。

**macOS / Ubuntu**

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

Run at the repository root in the same shell. / 在同一终端的仓库根目录依次运行。

```sh
agent-browser --version
npm test -- --reporter=default --reporter=./scripts/vitest-assertion-reporter.mjs --outputFile="$REPORTS/vitest-unit.json"
npm run test:integration -- --maxWorkers=1 --reporter=default --reporter=./scripts/vitest-assertion-reporter.mjs --outputFile="$REPORTS/vitest-integration.json"
node scripts/run-browser-e2e-gate.mjs --run-id "$ACM_GATE_RUN_ID" --output "$REPORTS/browser-e2e.json"
node tests/e2e/palette-editor-e2e.mjs
node scripts/verify-v2-gate-manifest.mjs --scope lane --run-id "$ACM_GATE_RUN_ID" --reports-dir "$REPORTS"
```

The [palette runner](../../tests/e2e/palette-editor-e2e.mjs) uses temporary offline profiles. Require exit code 0 and six completed scenarios each for the Chinese App and English IDE fixtures (12 results, 1,152 checks). It waits for each page’s completion marker, including the real 12-second timeout case. A successful dashboard report alone leaves these scenarios unverified.

[配色编辑器脚本](../../tests/e2e/palette-editor-e2e.mjs)使用临时离线配置。要求退出码为 0，中文 App 和英文 IDE 模拟界面各完成 6 个场景，共 12 项结果、1,152 次检查。脚本会等待每页的完成标记，包括实际等待 12 秒超时的场景。仅有仪表盘报告无法核验这些场景。

For `--scope matrix`, share one fresh run ID and byte-identical source inputs across all jobs. Put their respective reports in `darwin/`, `linux/` and `win32/` under a common reports directory and pass that parent to the report checker. Each job may set a distinct `ACM_GATE_JOB_ID`. Never copy one platform’s reports into another. A passing manifest covers the automated checks only.

运行 `--scope matrix` 时，三个原生系统共用同一新运行标识和逐字节一致的源码输入。在汇总目录的 `darwin/`、`linux/`、`win32/` 下分别放入对应平台的报告，将汇总目录传给验证工具。每个任务可设置独立的 `ACM_GATE_JOB_ID`。不得跨平台复用结果。通过清单只表示自动化检查通过。

Vitest requires at least one assertion in each passing test. The report records observed `assertionCalls`. The AST check finds incomplete `expect` chains and disabled tests. The browser runner counts its own checks. The report checker rejects missing suites, undeclared skips, duplicated cases, stale reports and input changes. A platform-specific skip leaves that behavior unverified on that system.

Vitest 要求通过的用例至少执行一次断言。报告记录实测 `assertionCalls`，静态检查负责发现不完整的 `expect` 调用链和停用的用例，浏览器独立计数。缺失套件、未声明的跳过、重复用例、过期报告或输入变化都会被拒绝。按平台跳过的行为在该平台仍属未验证。

## 2.0.9 large saves and App snapshots · 2.0.9 大量历史保存与 App 快照验证

Use the same synthetic history with 2.0.8 and 2.0.9 in separate temporary directories. Compare the first save and repeated saves separately. Keep damage and interruption tests away from real data. / 将相同的模拟历史分别放入两个临时目录，用 2.0.8 和 2.0.9 对比首次保存和后续保存。损坏和中断测试只用模拟数据。

| Area / 范围 | What to verify / 核对项目 |
| --- | --- |
| [Save and restore](../../tests/durable-state-v2-dedup.test.ts) / 保存与恢复 | Record the longest event loop delay, total save time and peak memory. Check that timers run during large saves. Reopen after saving equivalent copies, editing one conversation and merging concurrent updates. Compare all histories and totals. / 记录最长事件循环延迟、保存总时长和内存峰值。确认保存大量历史时定时器能运行。分别保存内容相同的副本、修改单个会话、合并并发更新。重新打开后核对各项历史和合计。 |
| Integrity / 完整性 | Compare the digests of nested objects with reordered keys, arrays, Unicode strings and large inputs across versions. Corrupt a previously verified shard and repeat the receipt recovery checks below. / 跨版本比对嵌套对象键序变化、数组、Unicode 字符串和大输入的摘要。破坏已核验过的分片，重复下方的回执恢复检查。 |
| [Snapshots](../../tests/snapshot-publication.test.ts) / 快照 | Request the same view with and without `canonicalTabs=1`. Compare response bytes and check Requests, Sessions, Usage & Cost and Quotas for missing content. Try absent tabs, aliases with different content or without a primary name, and a change to the poll counter alone. / 分别携带和省略 `canonicalTabs=1` 请求同一视图。比较响应字节数，核对请求、会话、用量与费用、配额的内容。测试无标签、别名内容不同、只有别名和仅轮询计数变化的情况。 |
| [App bridge](../../tests/app-sidecar-sync-and-bridge.test.ts) / App 桥接 | In both App panels, refresh, change tabs and trigger an action that returns a snapshot. Compare the action validator with the next unchanged poll. Check for HTTP 304 only with a matching validator. Change the response format, window or privacy state and check again. / 在两个 App 面板中分别刷新、切换标签并执行会返回快照的操作。将操作响应的校验标识与下次内容未变的轮询对照。仅当标识匹配时才应收到 HTTP 304。切换响应格式、窗口或隐私状态后复查。 |

## 2.0.8 update and save checks · 2.0.8 更新与保存验证

Use a temporary installation and simulated GitHub responses for update and failure cases. In a live host, check the version and test **Check for Updates** without replacing a newer local build. / 更新和故障场景使用临时安装目录与模拟 GitHub 响应。实机上核对版本并使用**检查更新**，保留本地较新构建。

| Area / 范围 | What to verify / 核对项目 |
| --- | --- |
| [App panel](../../tests/app-sidecar-sync-and-bridge.test.ts) / App 面板 | Hold a save open and check for updates. The result should arrive without a full dashboard snapshot. Refresh the panel and check that feedback stays readable. Try a network interruption, an unreadable HTTP 502 body, an error without messages and a late response after timeout. Confirm the controls recover. / 暂停一次测试保存并检查更新。结果应能单独返回，无需整页面板快照。刷新面板，核对反馈仍可读。模拟断网、无法解析的 502 响应、缺少消息的错误和超时后迟到的响应，确认控件恢复可用。 |
| [Release checks](../../tests/updater-and-supply-chain.test.ts) / 版本核验 | Simulate a known newer release and a conditional HTTP 304. Confirm a recheck can still find the update. Distinguish a GitHub API rate limit from an ordinary 403. Try a preview-only feed, wrong repository or tag, missing checksum file and mismatched ZIP. Reject unverified packages and compare the previous installation byte for byte. / 模拟有可用更新时条件请求收到 304，确认复查仍能找到更新。区分 GitHub API 限流和普通 403。测试只有预发布版本的订阅源、错误仓库或标签、缺少校验清单及 ZIP 摘要不符。拒绝未核验的安装包，逐字节对照原安装目录。 |
| [Large histories](../../tests/durable-state-v2-dedup.test.ts) / 大量历史 | Compare the same synthetic history across builds. Record conversation and generation counts, save time, longest event loop delay and peak memory. Confirm a timer can run between batches of receipt and shard reads. Test reuse of unchanged conversations, a single edit and two writers. Compare settings and history totals after reopening. / 在不同构建中使用同一份模拟历史，记录会话数、代次数、保存耗时、最长事件循环延迟和内存峰值。检查分批读取回执和分片时定时器能否在批次间运行。测试未变会话的复用、单项变更和双端写入，重开后核对设置和历史合计。 |
| Recovery / 恢复 | Interrupt a save between the two receipt writes. Verify recovery from one intact copy. Keep the latest receipt intact. In separate fixtures, corrupt both copies of an earlier receipt or a previously read shard. The next integrity check must detect the damage. / 在写入两份回执之间中断保存，核对能从完好副本恢复。保持最新回执完好，另用独立样本分别损坏早期回执的两份副本或已读取的分片，确认下次完整性核验能发现损坏。 |

## 2.0.7 storage and Sidecar checks · 2.0.7 存储和 Sidecar 验证

Use disposable profiles and the same synthetic history in both versions. Measure the first save separately from subsequent quota updates. Record file counts and bytes written, including the measurement method. / 两个版本使用独立临时配置和相同的模拟历史。分开测量首次保存和后续配额更新，记录文件数量、写入字节数和测量方法。

| Area / 范围 | What to verify / 核对项目 |
| --- | --- |
| [Workspace snapshots](../../tests/issue108-workspace-snapshots.test.ts) / 工作区快照 | Try both sides of 128 KiB, the hard limit, many small workspaces and identical copies. Update quota alone, then change one workspace. Check shard reuse, the control file size and every workspace after reopening. Verify that a missing or damaged shard fails verification. / 测试 128 KiB 阈值两侧、硬上限、大量小工作区和相同副本。先只更新配额，再更改一个工作区。检查分片复用、控制文件大小和重开后各工作区的数据。确认分片缺失或损坏时核验失败。 |
| [Save timers](../../tests/issue94-persistence-coalescing.test.ts) / 保存定时器 | With default timers, queue both weekly fields. Check that a lone batch waits three seconds. Repeat with a settings change and with an explicit flush. Check the 150 ms settings delay, receipts, generation count and saved values. / 默认计时下同时更新两个每周字段，确认单独一批等待 3 秒。再分别尝试更改设置和主动保存，核对设置的 150 毫秒延迟、提交回执、代次数和保存值。 |
| Concurrent saves / 并发保存 | Let two writers add observations for different hours to the same weekly series. Reopen and compare the hourly samples, including the auxiliary history. Keep real profiles out of mixed-version tests. / 两个写入端向同一每周序列分别增加不同时段的观测记录。重新打开后对照各小时样本和辅助历史。混合版本测试仅用模拟数据。 |
| [Sidecar](../../tests/app-sidecar-runtime.test.ts) | Check immediate publication, no heartbeat rewrite at 59,999 ms and a refresh at 60,000 ms under a fake clock. Replace the instance and verify that the old timer cannot overwrite it. Check a live Sidecar with `--status --json` before and after one interval. / 用模拟时钟确认启动即写入，59,999 毫秒时未重写，60,000 毫秒时刷新。切换实例后旧定时器不得覆盖新记录。对运行中的 Sidecar 在一个周期前后分别执行 `--status --json`。 |

## 2.0.6 panel and speed checks · 2.0.6 面板与速度验证

Use synthetic calls for exact timing and privacy checks. In each installed host, identify which cases occurred naturally and record unavailable conditions separately. / 精确计时和打码检查使用合成调用。安装后分别记录各宿主实际出现的场景，注明未能触发的条件。

| Area / 范围 | What to verify / 核对项目 |
| --- | --- |
| [App focus](../../tests/context-jump-and-selection.test.ts) / App 焦点 | Open and reopen the wide panel with a verified workspace but no focus callback. Select a second chat, then pin and refresh it. Keep the narrow panel explicitly focused on the first chat. Switch accounts or workspaces while a read is pending and reject late results. / 在已验证工作区、没有焦点回调的条件下打开和重开宽面板。切换、固定并刷新另一会话，确认窄面板中宿主明确指定的焦点仍在原会话。请求未完成时切换账号或工作区，核对迟到的结果被丢弃。 |
| [Masking](../../src/app/sidecar-runtime.ts) / 打码 | Use a large shared history with synthetic names, email addresses, encoded file URLs, drive letters, UNC paths and overlapping path prefixes. Check both `/full` and `/api/snapshot` for leaks and response times. Change the identity, roots and shield, then render the same records again. / 使用含模拟姓名、邮箱、编码文件网址、盘符、UNC 路径和重叠路径前缀的大量历史。检查两个接口的打码和响应耗时。切换身份、工作区根目录和盾牌后重新渲染同一批记录。 |
| [Requests](../../tests/webview-requests-ledger.test.ts) / 请求 | Scroll through a long list, navigate by keyboard and resize during repeated identical polls. Check for blank sections, stale rows and lost focus. Change a single row, the privacy mode or the time filter. A request must age out of a rolling range even while the source stays unchanged. / 重复返回相同数据，滚动长列表，用键盘导航并调整窗口尺寸。核对列表无空白、过期行或焦点丢失。分别更改单行、隐私模式或时段。即使数据源不变，超出相对时段的请求也应移出结果。 |
| [Speed](../../tests/telemetry-and-runway.test.ts) / 速度 | Combine a regular call with the [12,000-token example](../telemetry-and-pricing.md#speed). Expect one valid decode sample and two E2E samples. Check fast streaming with a short wait, short output, absent timings and late timing corrections. Token and cost totals should survive mode changes. / 将正常调用与[输出 12,000 词元的示例](../zh/telemetry-and-pricing.md#speed)合并。应有一个有效解码样本和两个端到端样本。另测短等待的真实高速输出、短回复、缺少计时和迟到的计时修正。切换口径不应改变词元和费用合计。 |
| Export / 导出 | Switch modes with the same filters and an open request. Compare the table, sort order, median, trends, rankings and details against CSV. Verify `Speed_tps` versus `E2E_Speed_tps`, a blank for missing speed and no change to the original timing columns. / 保留筛选并打开一条请求，切换口径。对照列表、排序、中位数、趋势、排行、详情和 CSV。核对速度列名、缺测速率留空和原始计时列不变。 |

## 2.0.5 refresh checks · 2.0.5 刷新验证

Start with synthetic replies. In each running host, record whether a first-page response actually exceeded the limit. A normally sized conversation cannot verify recovery. / 先用合成响应验证。在两端实测时，分别记录是否真的出现首页响应超限。普通大小的会话无法验证恢复路径。

| Area / 范围 | What to verify / 核对项目 |
| --- | --- |
| [Long conversations](../../tests/rpc-tracker-and-selector.test.ts) / 长会话 | Return an oversized first page and a readable tail. Advance the conversation across three polls. Check the newest step, earlier gaps, the number of first-page requests and the budget left for a second conversation. Keep retry delays when even the last step cannot fit or when a concurrent read fails. / 模拟第一页过大但能读到结尾的情况。让会话连续三轮增长，核对最新步骤、前面的缺口、首页请求次数和留给另一会话的额度。若连最后一步也无法读取，或并发读取出现错误，核对重试延迟仍然有效。 |
| [Activity and metadata](../../tests/trajectory-poll-recovery.test.ts) / 活动和元数据 | Trigger oversized activity and full metadata responses separately and together. Verify that later polls still update the live context and lightweight metadata while failed requests back off. / 分别及同时模拟活动和完整元数据响应过大，确认失败的请求延后重试，后续轮询仍会更新上下文和轻量元数据。 |
| Cache / 缓存 | Reduce the step count, raise the byte limit, change the backend or let the entry expire. Each case should allow a new first-page request. Check that a depleted budget alone does not suppress the next request. / 分别减少步骤数、提高字节上限、更换后端或等待缓存到期，确认均可重新请求第一页。仅耗尽本轮额度不应阻止下一轮请求。 |
| [App panels](../../tests/sidecar-idle-backoff-and-gm-cache.test.ts) / App 面板 | In each panel, use a five-second interval and wait 45 seconds without interacting. Check that idle polling slows, then returns to five seconds on a click, keypress, wheel event or focus. Repeat with a hidden or paused panel. Distinguish the runtime interval from the panel’s own snapshot timer. / 两种面板分别设为每 5 秒轮询，静置 45 秒后确认轮询放慢。点击、按键、滚动或切回焦点后，应恢复为 5 秒。另测隐藏与暂停状态，区分运行时轮询间隔与面板请求快照的间隔。 |
| Session / 会话校验 | Try passive snapshots, an absent, invalid or mismatched SDK session and a standalone HTTP query with only the activity flag. None should wake idle polling. Check a valid session as the positive case. / 分别测试被动快照、SDK 会话缺失、无效或不匹配，以及只在查询参数中声明活动的独立 HTTP 请求。均不应唤醒轮询，再用有效会话核对正常唤醒。 |

## 2.0.4 App top bar checks · 2.0.4 App 顶栏验证

Use synthetic data first. Run the browser suites serially so simultaneous Chrome launches do not compete for resources. Keep the original deadlines. / 先用合成数据验证。串行运行浏览器集成测试，减少同时启动 Chrome 时的资源竞争。保留原有超时限制。

| Area / 范围 | What to verify / 核对项目 |
| --- | --- |
| [Preferences](../../tests/v118-features.test.ts) / 偏好 | Change the pool from one panel and the period from the other. Check pause, hide, reopen and restart. Neither control should start CDP or enable the overlay. / 两端分别更改配额池和周期，检查暂停、隐藏、重开及重启后的同步。两项偏好均不得开启 CDP 或悬浮层。 |
| [Selection](../../tests/topbar-quota-selection.test.ts) / 读数 | Put the lowest remaining values in different pools. Check both directions, a weekly-only pool, missing and zero readings, and [compact messages](../../tests/cdp-overlay-payload.test.ts). A filtered value must belong to the selected pool. / 让两个周期的最低剩余值分属不同的池。核对已用与剩余、仅周额度、缺失、零值及精简消息。筛选后不得借用其他池的值。 |
| [Layout](../../tests/integration/cdp-overlay-popovers.integration.test.ts) / 布局 | Check 1366, 720 and 360 px, right-to-left layout, zoom, high contrast and the Team badge. Check [keyboard labels, estimates and time marks](../../tests/topbar-quota-render.test.ts). Keep both readings accessible when the bar collapses. / 核对三种宽度、从右到左布局、缩放、高对比度、团队徽标、无障碍标签、估值与时间刻度。顶栏收窄后仍可从详情查看已有的两项读数。 |

## 2.0.3 regression checks · 2.0.3 回归检查

Use temporary profiles, synthetic history and mocked host replies. Record App and IDE results separately. / 使用临时配置、合成历史和模拟宿主响应，分开记录 App 与 IDE 结果。

| Area / 范围 | What to verify / 核对项目 |
| --- | --- |
| [IDE activity](../../tests/host-activity-checkpoint.test.ts) / IDE 活动 | Record events at 0 and 5 seconds. Let the 30-second save fall during a workspace change, disconnect or failed write. Check the last event with a separate reader before shutdown. / 第 0 秒和第 5 秒各记录一项活动。在 30 秒保存到期时切换工作区、断开连接或模拟写入失败，停用前用独立读取器核对末次活动。 |
| [Shared ledger](../../tests/host-ledger-refresh.test.ts) / 共享账本 | Settle the last account while the other host has a pending call. Retry a call across local midnight, change a setting in the other host and reopen. Each call must count once. / 一端结算最后一个活跃账号，另一端仍有待保存的调用。跨本地午夜重试调用，在另一端更改偏好并重开，每笔只计一次。 |
| [IDE panel](../../tests/ui-refresh-panel.test.ts) / IDE 面板 | Pause, inspect another member, hide and reveal, then unmask before the matching reply. Check the title, selection, history and clipboard. Verify old and new panel clients. / 暂停后查看另一成员，隐藏再恢复面板，在对应回复到达前解除遮罩。核对标题、选中项、历史和剪贴板，兼测旧版与新版面板。 |
| [Polling](../../tests/poll-recovery-leases.test.ts) / 轮询 | Cancel a shared read, change accounts A → B → A and deliver the old response late. Check that the next reader can proceed and that stale quota stays out. Split a [stream frame](../../tests/poll-recovery-stream.test.ts) across chunks and stall discovery after the headers. / 取消共享读取，切换账号 A → B → A 后再送达旧响应。确认后续读取能继续且旧配额未显示。分块传送[流式首帧](../../tests/poll-recovery-stream.test.ts)，模拟后端发现收到响应头后停滞。 |
| [Pricing and quota](../../tests/gm-read-usage-cost.test.ts) / 计价与配额 | Distinguish a measured zero from missing write rates. Verify weekly-only quota, strict pricing and per-call dates before and after settlement. / 区分实测零值与缺失费率。核对仅有周配额的情况、严格计价及结算前后每笔调用的日期。 |
| [CLI](../../tests/cli-observation-runner.test.ts) / 命令行 | Cancel one waiter while another still needs the result. Roll the clock back and check [scan limits](../../tests/cli-observation-budgets.test.ts), retry timing and cache refresh. / 一名调用方取消等待时，另一方仍应收到结果。回拨时钟，核对[扫描限额](../../tests/cli-observation-budgets.test.ts)、重试时间与缓存刷新。 |
| [Recovery](../../tests/storage-history-work.test.ts) / 数据恢复 | Damage one copy of a receipt in a fixture. Repair it only after verifying the whole chain. Simulate a [stale update](../../tests/updater-and-supply-chain.test.ts) and keep a newer installed package intact. / 在测试数据中损坏一份回执，确认完整链条核验通过后才修复。模拟[过期更新](../../tests/updater-and-supply-chain.test.ts)，确认已安装的较新版本保持不变。 |

### Model and migration checks · 模型与迁移检查

- **Picker / 可选模型** — Add, rename and remove entries. Delay the old catalog reply and verify that it cannot replace the new metadata. Vary only order, selection or quota and check that this does not restart discovery. Simulate an unavailable catalog and check the [retry limit](../architecture.md#catalog). Inspect requests for any code, credential or price downloads. / 增删选项并更名，延迟返回旧目录，确认它不会覆盖新元数据。只改变顺序、选中项或配额，确认不会重新发起发现流程。模拟目录不可用，核对[重试上限](../zh/architecture.md#catalog)。检查刷新过程中是否下载代码、凭据或价目表。
- **Identity / 模型身份** — Check the [four Helium levels and two inactive tiered routes](../telemetry-and-pricing.md#helium). A duplicate route label must not add a picker option or replace a picker ID. Compare old and new Carbon, Neon and Hydrogen names. Keep a bare family ambiguous. Compare a saved Hydrogen worker with a verified live Helium worker sharing M669. / 核对 [Helium 四档和两条未启用的分级路由](../zh/telemetry-and-pricing.md#helium)。同名路由不得增加可选项或替换原选项的 ID。对照 Carbon、Neon、Hydrogen 的新旧名称。只有系列名时不得推断档位。对照共用 M669 的历史 Hydrogen 与实时目录已核实的 Helium 执行模型。
- **Routing / 路由** — For M667 and M537 in both host fixtures, use `{"executionModel":"MODEL_PLACEHOLDER_M669"}` as the `plan-execute-config` string. Supply the Helium worker catalog entry separately. Check that changing descriptive text alone cannot reroute a planner or add a worker call to the ledger. / 在两端测试数据中，将 M667 和 M537 的 `plan-execute-config` 字符串设为 `{"executionModel":"MODEL_PLACEHOLDER_M669"}`，另提供 Helium 执行模型的目录条目。检查仅修改描述文字不会改变规划模型的路由或在账本中增加执行调用。
- **Pricing / 计价** — With no overrides, test Helium just before and at 2026-12-18 00:00 UTC, then with a missing timestamp. Reproduce the $0.2265 example before display rounding. Check strict and mapped worker pricing. For a newly discovered model with no matching rate, verify that the price fields are blank and editable. Enter an exact custom price, reset it and check that the fields return to blank without a remote lookup. / 清空临时配置中的自定义价格，测试 2026-12-18 00:00 UTC 前后及时间缺失的 Helium 调用。核对显示舍入前的 0.2265 美元算例。检查执行模型的严格与映射计价。对缺少匹配单价的新模型，核对价格栏留空且可编辑。填写精确匹配的自定义价格再重置，确认价格栏恢复为空，且未远程查价。
- **Cache writes / 缓存写入** — Check the [four rates](../telemetry-and-pricing.md#gemini-4-writes) just before and at 2027-01-12 00:00 UTC. Verify that 400,000 measured five-minute Neon writes contribute $1.50 after the change. Repeat with a missing lifetime, one-hour writes and an undated call. None should inherit the five-minute fee. Switch M669 between Hydrogen and Helium and verify that Helium remains outside this schedule. / 在 2027-01-12 00:00 UTC 前一刻和生效时刻核对[四项费率](../zh/telemetry-and-pricing.md#gemini-4-writes)。生效后，Neon 明确上报的 400,000 个 5 分钟缓存写入词元应计 1.50 美元。分别测试有效期缺失、1 小时写入和无日期调用，均不应套用 5 分钟费率。将 M669 在 Hydrogen 和 Helium 间切换，确认 Helium 不受此次调价影响。
- **Custom prices / 自定义价格** — With the shield on, check [live aliases, tooltips and input attributes](../../tests/pricing-recognition.test.ts). Edit a safe model ID. An unresolved private key must prevent saving over existing prices. / 开启盾牌，核对[实时别名、提示和输入框属性](../../tests/pricing-recognition.test.ts)。使用安全的模型标识编辑价格。若私密键无法解析，应阻止保存，避免覆盖已有价格。
- **Write lifetimes / 写入有效期** — Test [separate counts](../../tests/gm-cache-write-ttl.test.ts) across settlement, reload and repricing. With no overrides, check that the Claude 5.5 write rates are unavailable just before 2026-10-07 00:00 UTC. At that time, charge each lifetime once and leave any unsplit remainder unclassified. / [分别记录两档写入量](../../tests/gm-cache-write-ttl.test.ts)，核对结算、重载和重新计价结果。无自定义价格时，核对 Claude 5.5 在 2026-10-07 UTC 零时前一刻无适用写入费率，生效时两档写入各计一次，未分类的余量不分摊。
- **Offline restore / 离线恢复** — Restore the [v1.18.5 single-model fixture](../../tests/activity-v1185-preservation.test.ts) without request history. Save and reopen twice. Replay overlapping steps and check checkpoint counts, token totals, cursor and the [serialized error marker](../../tests/legacy-error-step-projection.test.ts) in current and archived timelines. / 在没有请求历史时恢复 [v1.18.5 单模型样例](../../tests/activity-v1185-preservation.test.ts)，保存并重开两次。回放重叠步骤，检查检查点数、词元合计、进度和当前及归档时间线中的[已保存错误标记](../../tests/legacy-error-step-projection.test.ts)。
- **Concurrent edits / 并发修改** — Use [two writers](../../tests/activity-storage-conflicts.test.ts). Save separate events, reload settings with a pending edit, save again and reopen. Require each event once, including in both copies of a shared archive. / 用[两个写入端](../../tests/activity-storage-conflicts.test.ts)分别新增事件，有待保存更改时重载设置，再次保存并重开。每个事件应各出现一次，共用归档的两处记录也要分别核对。
- **Invalid activity / 无效活动历史** — Inject extra text or an unexpected fingerprint. Check the IDE warning and commands and the [Sidecar log](../../tests/sidecar-idle-backoff-and-gm-cache.test.ts). Compare the original v1 bytes after a settings save and shutdown. Without a verified v2 generation the save must fail. With one, an independent language preference can persist without replacing the verified timeline. / 分别加入多余正文或意外指纹。检查 IDE 警告和命令以及 [Sidecar 日志](../../tests/sidecar-idle-backoff-and-gm-cache.test.ts)。保存设置并关闭后逐字节核对 v1 原文件。若没有已核验的 v2 数据，此次保存应失败。若已有，独立的语言偏好可保存，已核验的时间线应保持不变。
- **Recovery / 恢复** — Rehearse a [rollback](../architecture.md#backup) with both writers inactive. Save the newer fixture separately, restore the old packages and matching state plus shards, then check the running builds, recent calls and historical totals. / 两端停止写入后，用临时数据演练[回退](../zh/architecture.md#backup)。另存新版数据，配套恢复旧包、状态文件及全部分片，再核对运行构建、近期请求与历史合计。

<a id="replay"></a>

### Synthetic replay · 合成数据回放

Run the [replay tests](../../tests/gm-replay.test.ts) and [benchmark](../../scripts/benchmark-gm-replay.mjs) in a disposable source copy with development dependencies installed. The benchmark uses mock replies. / 在已安装开发依赖的临时源码副本中执行[回放测试](../../tests/gm-replay.test.ts)和[基准测试](../../scripts/benchmark-gm-replay.mjs)。基准测试使用模拟响应。

```sh
npm test -- tests/gm-replay.test.ts tests/gm-replay-tables.test.ts tests/gm-replay-integrity.test.ts
npm test -- tests/activity-v1185-preservation.test.ts tests/legacy-error-step-projection.test.ts tests/activity-storage-conflicts.test.ts
npm test -- tests/pricing-recognition.test.ts tests/gm-cache-write-ttl.test.ts tests/request-cache-write-splits.test.ts
node --expose-gc scripts/benchmark-gm-replay.mjs
```

Check that a read-only table stays within one conversation and one read. Detect same-size edits. Match one tool and cache record against two competing calls and verify neither inherits it. A fresh zero must replace an older positive count. Confirm calls 1 and 3, restore and retry call 2. After a branch change, discard confirmations after the split.

核对只读表仅在同一次读取的同一会话内复用，能识别大小不变的修改。一条工具和缓存记录同时匹配两条调用且有歧义时，两条调用都不应继承该明细。新的实测零值应替换旧的正数。确认第 1、3 条调用后，恢复并重试第 2 条。替换分支后，分叉点之后的旧确认记录应失效。

For comparisons against v2.0.2, use the same script, Node version, machine and fixture date. Alternate run order and report paired results. For memory checks, separate post-GC JavaScript heap, sampled RSS and process peak RSS. Check the summary digests and tool table counts before comparing medians for idle and active polls, snapshots and retries with and without step IDs. Synthetic timings cannot establish a speedup in either host.

与 v2.0.2 对比时使用相同脚本、Node 版本、机器和样本日期。交替调换顺序，报告配对结果。内存检查应区分回收后的 JavaScript 堆、采样 RSS 与进程峰值 RSS。先核对摘要哈希和工具调用表数量，再比较空闲与活动轮询、快照读取，以及有无步骤 ID 时重试耗时的中位数。合成数据耗时无法证明任一宿主的实际提速幅度。

## Regression checks · 回归检查

- **Storage / 存储** — Seed a disposable v1 state with large workspace snapshots, migrate and warm up. Repeat identical and timestamp-only account updates, advancing `lastSeen` by 15 seconds over two minutes. Count state and shard writes separately from process-wide I/O. Change quota, restart and verify data. Race a timestamp update with a second writer’s quota change, switch or removal. / 使用含大型工作区快照的临时 v1 状态。迁移并预热后，重复提交相同读数，再每 15 秒推进一次 `lastSeen`，持续两分钟。分别统计状态与分片写入和进程总 I/O。更新配额并重启核验，再复测双端并发更新、切号和移除。
- **SQLite** — Use temporary databases with rows in the main file and a live WAL. Check both scanner paths for current rows, bytes copied, invalidation after a commit, missing shared memory, concurrent writes and budget limits. Leave user databases alone. / 使用主库与 WAL 分别含有记录的临时数据库，核对同步和异步路径的读数、复制量、新提交后的缓存失效、缺少共享内存、并发写入和预算限制。不要改动用户数据库。
- **History / 历史** — Seed a session with model A on one day and model B on another. Check combined filters, undated legacy calls, repeated step identifiers, local midnight and return navigation. Verify partial pricing, pending history and unavailable exports. / 构造跨日更换模型的会话，核对组合筛选、无日期旧记录、重复步骤标识、本地午夜和返回定位。检查部分计价、历史核验中和暂不可导出状态。
- **Privacy and settings / 隐私与设置** — Use synthetic names. Toggle the shield before a delayed refresh, then check visible labels, accessible names, tooltips and details. Use disposable rules files for conflicts, blank saves and changed paths. / 用虚构名称测试迟到刷新，切换盾牌后核对可见文本、无障碍名称、提示和详情。用临时规则文件验证编辑冲突、空保存和路径变化。

## Optional installed App smoke test · 可选 App 安装包冒烟测试

After `node scripts/package-app-plugin.mjs --require-all`, run `npm run test:app` with the official `agy` CLI available. The runner verifies the App ZIP against `dist/SHA256SUMS.txt`, installs it in an isolated temporary home and enables the local plugin with `agy`. A synthetic host exercises the installed runtime’s narrow (`/`) and full (`/full`) panels. Verify a signed-in account separately in the running App.

执行 `node scripts/package-app-plugin.mjs --require-all` 后，在已安装官方 `agy` CLI 的环境中运行 `npm run test:app`。脚本按 `dist/SHA256SUMS.txt` 校验 App ZIP，在隔离的临时主目录中安装插件，并通过 `agy` 在本机启用。模拟宿主通过安装后的运行时检查窄面板（`/`）和宽面板（`/full`）。实际账号仍需在运行中的 App 内登录后另行验证。

## Optional native IDE test · 可选原生 IDE 测试

After `--require-all`, run `npm run test:ide` on a desktop with Antigravity IDE installed. The [runner](../../tests/installed-ide-ui.cjs) verifies the VSIX checksum and compares the installed extension with `dist-stage/ide/extension.js`. It opens a dedicated test window with temporary home, profile and extension directories. For privacy, this profile disables the monitor’s automatic GitHub update checks and `agy usage` queries.

执行 `--require-all` 后，在装有 Antigravity IDE 的桌面运行 `npm run test:ide`。[脚本](../../tests/installed-ide-ui.cjs)校验 VSIX 摘要，将安装后的扩展与 `dist-stage/ide/extension.js` 对照。专用测试窗口使用临时主目录、用户配置和扩展目录。为保护隐私，该配置会关闭监控器的 GitHub 自动更新检查和 `agy usage` 自动查询。

Check activation, four registered commands and panel reuse across seven tab destinations, refresh and the activity shortcut. Verify tab selection and rendered content separately in the running IDE.

核对扩展激活、四个命令的注册情况，以及切换七个标签页、刷新和执行活动快捷命令时是否复用面板。在运行中的 IDE 另行核对标签选中状态和显示内容。

| OS | Executable / 启动路径 |
| --- | --- |
| macOS, Ubuntu / Linux | Use `antigravity-ide` on `PATH` or set `ACM_IDE_CLI` to the CLI executable path. / 使用 `PATH` 中的 `antigravity-ide`，也可用 `ACM_IDE_CLI` 指定 CLI 可执行文件路径。 |
| Windows | Set `ACM_IDE_CLI` to the absolute path of the IDE’s `.exe`. / 必须将 `ACM_IDE_CLI` 设为 IDE 的 `.exe` 绝对路径。 |

On Ubuntu 24.04, a fresh extraction of the official IDE may exit before the extension host starts. Check the editor's own sandbox diagnostics and preserve the vendor's file permissions. If user namespaces are restricted, follow [Ubuntu's per-application guidance](https://documentation.ubuntu.com/release-notes/24.04/) for the verified IDE executable. Keep Chromium sandboxing and system-wide restrictions enabled. A headless runner also needs a display such as Xvfb.

在 Ubuntu 24.04 上，新解压的官方 IDE 可能在扩展宿主启动前退出。请检查编辑器自身的沙箱诊断信息，保留官方文件权限。若系统限制用户命名空间，请按 [Ubuntu 的单应用指引](https://documentation.ubuntu.com/release-notes/24.04/) 处理已核验的 IDE 可执行文件，保留 Chromium 沙箱和系统级限制。无桌面的测试机还需要 Xvfb 等显示环境。

### Legacy error migration · 旧版错误标记迁移

Check the exit code after the test profile is removed. Windows retries transient removal failures. A `profile-cleanup` failure still fails the run even if history verification passed. / 测试配置清理后再核对退出码。Windows 会重试暂时无法删除的文件。即使历史核验通过，若 `profile-cleanup` 失败，整轮测试仍未通过。

Run `npm run test:ide -- --legacy-error` separately with the same VSIX and checksum manifest. The runner seeds a fresh temporary profile with the [v1.18.5 single-model fixture](../../tests/fixtures/released-activity.ts) before activation. After the standard checks, it requires `telemetry-v2/manifest.json` and verifies that the active timeline, archived steps and archive summary retain the `ERROR_MESSAGE` marker without a step fingerprint. The active totals must remain **1 checkpoint, 75 input tokens and 5 output tokens**. Require exit code 0 and `"legacyHistoryPreserved": true` in the final JSON.

使用同一份 VSIX 和校验清单，单独运行 `npm run test:ide -- --legacy-error`。脚本在激活前向全新的临时配置写入 [v1.18.5 单模型样例](../../tests/fixtures/released-activity.ts)。完成常规检查后，脚本会确认 `telemetry-v2/manifest.json` 存在，并核对当前时间线、归档步骤和归档摘要均保留不含步骤指纹的 `ERROR_MESSAGE` 标记。当前合计须保持为 **1 个检查点、75 个输入词元和 5 个输出词元**。要求退出码为 0，且最终 JSON 含 `"legacyHistoryPreserved": true`。

## Native hosts · 原生宿主

Use the same verified 2.0.9 packages on Windows, macOS and Ubuntu. Record App and IDE independently. Match the running Sidecar build ID to the package and confirm the loaded IDE version under **ⓘ About** after a safe reload. Only exercise optional integrations with permission.

在 Windows、macOS 和 Ubuntu 上使用同一批已校验的 2.0.9 安装包，分别记录 App 与 IDE 结果。确认运行中的 Sidecar 构建标识与安装包一致，安全重载后在 **ⓘ 关于** 核对 IDE 实际加载的版本。仅在授权后检查可选集成。

| Surface / 入口 | What to verify / 核对项目 |
| --- | --- |
| App | Installed and running build IDs, enabled plugin, responsive Sidecar, both **+** and **Plugins**, independent pause and manual refresh. / 核对安装及运行构建、启用和健康状态、两个面板入口、独立暂停与手动刷新。 |
| IDE | Activation after reload, status bar, hover, keyboard shortcut, detail panel, switching windows and pinned sessions. / 核对重载激活、状态栏、悬停、快捷键、详情面板、多窗口切换和会话锁定。 |
| Both / 两端 | Seven tabs, **ⓘ About**, empty and populated views, unavailable data, narrow and wide layouts, keyboard, locale, high contrast and saved preferences after restart. / 核对七个标签、关于、空白与非空、缺数据、窄宽布局、键盘、语言、高对比度及重启后的偏好。 |
| Optional / 可选 | CLI stdin boundaries, authorized App overlays, Remote-SSH focus and graceful fallback. / 核对 CLI 标准输入边界、已授权的 App 悬浮层、Remote-SSH 焦点和降级。 |

Use [the v2 guide](../magpie-upgrade-v2/USAGE-REDESIGN.md) for detailed navigation and [the 1.18.5 regression scenarios](../magpie-upgrade-v2/USAGE-REDESIGN.md#compat) for hover help, overlay actions and compaction counts. Earlier host observations do not verify a new build.

# Antigravity Context Window Monitor · Agent installation guide

[English](#english) · [中文](#中文) · [One command / 一行安装](#bootstrap) · [GitHub Releases](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases)

## English

> Read `AGENTS.md` in `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor` and install or upgrade Antigravity Context Monitor for my Antigravity App.

### Safety boundaries

1. Never patch `app.asar`, `Info.plist`, `language_server`, `agy` or any host binary. Never re-sign Antigravity. Use the official Sidecar directory or an IDE VSIX.
2. **NEVER kill or force-quit Antigravity App or IDE.** Never run `kill`, `pkill`, `killall`, `taskkill`, `Stop-Process` or a script to quit the host. An active chat and unsaved work can be lost. Guide the user through a safe reload.
3. Fetch release assets only from this repository over HTTPS 443 on `github.com`, `api.github.com`, `objects.githubusercontent.com` or `release-assets.githubusercontent.com`. Use `install-app-plugin.mjs` for the App. Stop if repository, tag, asset, `SHA256SUMS.txt` or extraction checks fail. Verify a downloaded VSIX against the same release’s manifest before installing it.
4. **Never overwrite `~/.gemini/config/config.json` by hand.** Use the v2 installer’s official `agy plugin enable antigravity-context-monitor` path. If unavailable or unsuccessful, leave configuration untouched and ask the user to enable it in Customizations.
5. The installer, Sidecar, IDE extension and CLI status line use Node built-ins at runtime. Use system Node, bundled `agy-node` or an Antigravity Electron helper with `ELECTRON_RUN_AS_NODE=1`. Only source builds require development dependencies.

### Choose the requested source

**Before switching versions**, save work and keep the previous verified packages. Follow the [backup steps](docs/architecture.md#backup). With neither host writing, copy the state file and the entire shard directory together, including `installation.key` if present, or take a point-in-time filesystem snapshot. Keep the copy private. Pausing one panel does not stop all writes.

If App and IDE share data, coordinate compatible upgrades before resuming use. To roll back, stop monitor writes and save the newer data separately. Restore the previous packages and their matching backup together. The restored view excludes later changes.

- **App 2.0.6** — once the `v2.0.6` tag and release assets are available, use the [pinned bootstrap](#bootstrap) or run `node scripts/install-app-plugin.mjs --from-github --version 2.0.6` from trusted matching source. Unpinned `--upgrade` and `--from-github` select a published GitHub Release. Never substitute these for a requested local build.
- **Local v2 build** — use the [build and install commands](#local). If the local artifact is absent or invalid, stop. The App installs into `~/.gemini/config/plugins/antigravity-context-monitor`.
- **IDE only when requested** — use the [VSIX steps](#ide). Keep optional overlays, launchers and CLI settings unchanged unless requested.

### Verify the running plugin

Run `node scripts/install-app-plugin.mjs --status --json` before and after from the trusted source directory. Use `--check-remote` only for a GitHub comparison. Keep paths, account data and raw status local.

- Check `appPlugin.installed` and `appPlugin.enabled`, then match `version` and `buildId` to the selected App package. Cross-check `agy plugin list --json` when available.
- Require `sidecar.processActive`, `healthResponsive` and matching `runningVersion` and `runningBuildId`. If `reloadRequired` is true or health is missing, report the difference and guide the user to [Antigravity Context Monitor](customization://antigravity-context-monitor) → **Off → On**. Recheck status. A false reload flag alone cannot prove readiness.
- Only for a responsive Sidecar, offer [Context Monitor](sidecar://antigravity-context-monitor/context_monitor/) or **+** for the narrow pane. **Plugins → Context Monitor** opens the wide panel. Use the shield before sharing. Check the selected path before editing a single Global Rules file.

## 中文

> 请阅读 `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor` 中的 `AGENTS.md`，为我的 Antigravity App 安装或升级 Antigravity Context Monitor。

### 安全边界

1. 严禁修改 `app.asar`、`Info.plist`、`language_server`、`agy` 或任何宿主二进制，也不得重签名。只使用官方 Sidecar 目录或 IDE 的 VSIX 扩展。
2. **严禁强杀或代用户退出 Antigravity App 或 IDE。** 禁止使用 `kill`、`pkill`、`killall`、`taskkill`、`Stop-Process` 或脚本退出宿主，以免丢失对话或未保存的工作。引导用户安全重载。
3. 发布产物仅允许从本仓库经 HTTPS 443 下载，域名限 `github.com`、`api.github.com`、`objects.githubusercontent.com` 和 `release-assets.githubusercontent.com`。App 使用 `install-app-plugin.mjs`，仓库、标签、资产、`SHA256SUMS.txt` 或解压路径任一校验失败即停止。下载的 VSIX 也须先通过同版清单校验。
4. **绝不手动覆写 `~/.gemini/config/config.json`。** v2 安装器通过官方 `agy plugin enable antigravity-context-monitor` 启用插件。若命令不可用或失败，保留原配置，引导用户在自定义面板启用。
5. 安装器、Sidecar、IDE 扩展和 CLI 状态行运行时仅需 Node 内置模块。可用系统 Node、内置 `agy-node` 或设置了 `ELECTRON_RUN_AS_NODE=1` 的 Antigravity Electron 辅助程序。只有源码构建需要开发依赖。

### 选择来源

**升级前**保存工作并保留已核验的旧安装包。按[备份步骤](docs/zh/architecture.md#backup)操作。在两端都停止写入时，一起复制状态文件和完整分片目录，含已有的 `installation.key`，或使用同一时点的文件系统快照。备份请私下保管。只暂停一个面板仍可能有其他写入。

App 和 IDE 共用数据时，先协调两端升级到兼容版本，再恢复使用。若需回退，先停止监控器写入，另存新版数据，再一起恢复旧安装包和配套备份。恢复后将看不到备份时点之后的变更。

- **App 2.0.6** 待 `v2.0.6` 标签和发布资产齐备后，可用[一行安装](#bootstrap)，或在同版可信源码目录运行 `node scripts/install-app-plugin.mjs --from-github --version 2.0.6`。未锁定版本的 `--upgrade` 和 `--from-github` 跟随 GitHub Release，不能代替指定的本地构建。
- **本地 v2 构建** 按[本地安装](#local)执行，缺失或无效即停止。App 安装目录为 `~/.gemini/config/plugins/antigravity-context-monitor`。
- **IDE** 按用户要求执行 [VSIX 安装](#ide)。未经要求不要启用悬浮层、创建启动器或配置 CLI。

### 核验运行状态

在可信代码目录安装前后运行 `node scripts/install-app-plugin.mjs --status --json`。仅需与 GitHub 比较时加 `--check-remote`。账号、路径和原始状态留在本机。

- 核对 `appPlugin.installed`、`appPlugin.enabled`，以及 `version`、`buildId` 是否匹配所选 App 包。可用时再以 `agy plugin list --json` 复核。
- 确认 `sidecar.processActive`、`healthResponsive` 均为真，`runningVersion` 和 `runningBuildId` 一致。若 `reloadRequired` 为真或健康检查失败，说明差异，引导用户打开[插件管理](customization://antigravity-context-monitor)**关闭再开启**，然后复查。单凭 `reloadRequired: false` 无法判定就绪。
- 仅在 Sidecar 响应正常时提供 [Context Monitor](sidecar://antigravity-context-monitor/context_monitor/) 链接，或从 **+** 打开窄面板。**Plugins → Context Monitor** 打开宽面板。共享屏幕前点盾牌，编辑全局规则前核对路径，每次只改一个文件。

<a id="bootstrap"></a>

## One command for App 2.0.6 · App 一行安装 2.0.6

**Use only after the v2.0.6 tag and release assets are published.** This [GitHub API](https://docs.github.com/en/rest/repos/contents#get-repository-content) bootstrap checks the installer digest, executes it from a temporary directory, then prints status. Run with Node in a trusted directory after [backing up](docs/architecture.md#backup). Never fall back to a different branch on failure.

**仅在 v2.0.6 标签和发布资产齐备后使用。** 先[备份](docs/zh/architecture.md#backup)，再在可信目录运行。下方命令适用于 Windows、macOS 和 Ubuntu，通过 GitHub API 获取固定标签的安装器，核对摘要后在临时目录执行并输出状态。失败时不要改用其他分支。

```sh
node -e "const fs=require('node:fs'),p=require('node:path'),run=require('node:child_process').execFileSync;fetch('https://api.github.com/repos/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/contents/scripts/install-app-plugin.mjs?ref=v2.0.6',{headers:{Accept:'application/vnd.github.raw+json'},redirect:'error',signal:AbortSignal.timeout(30000)}).then(async r=>{if(r.ok===false)throw Error('GitHub HTTP '+r.status);const b=Buffer.from(await r.arrayBuffer());if(require('node:crypto').createHash('sha256').update(b).digest('hex')==='5495180cee34f744e787a075955ebb43e51f6429958ad89a54d5cab20c5bd179'){const d=fs.mkdtempSync(p.join(require('node:os').tmpdir(),'acm-')),f=p.join(d,'install.mjs');try{fs.writeFileSync(f,b,{flag:'wx',mode:0o600});for(const args of [['--status','--json'],['--from-github','--version','2.0.6'],['--status','--json']])run(process.execPath,[f,...args],{stdio:'inherit'})}finally{fs.rmSync(d,{recursive:true,force:true})}}else throw Error('Installer checksum mismatch')}).catch(e=>{console.error(e.message);process.exitCode=1})"
```

<a id="local"></a>

## Local build · 本地安装

Use [the project Node version](package.json) and a trusted source directory. Run each command only if the previous one succeeds. For an already verified App build, start at the install command after checking the current status.

使用[项目指定的 Node 版本](package.json)和可信代码。前一步成功才执行下一步。已有已核验的 App 构建时，先核验现有状态，再从安装命令开始。

```sh
node scripts/install-app-plugin.mjs --status --json
npm ci
npm run build:bundles
node scripts/package-app-plugin.mjs --app-only
node scripts/install-app-plugin.mjs --install --local-dir dist/antigravity-context-monitor-app --no-remote-fallback
node scripts/install-app-plugin.mjs --status --json
```

<a id="ide"></a>

## Antigravity IDE · VSIX

For a local build, use `npm ci`, `npm run package` and `node scripts/package-app-plugin.mjs --require-all` from the same source directory. Check `dist/SHA256SUMS.txt`. For a published VSIX, download it and `SHA256SUMS.txt` from the same release. Compare the exact filename and SHA-256 using `shasum -a 256` (macOS), `sha256sum` (Ubuntu) or `Get-FileHash -Algorithm SHA256` (PowerShell). Stop on a mismatch. Run the command in the verified package directory.

本地构建在同一代码目录依次执行 `npm ci`、`npm run package`、`node scripts/package-app-plugin.mjs --require-all` 并核对 `dist/SHA256SUMS.txt`。已发布的 VSIX 从同版 Release 获取清单，按文件名逐一核对 SHA-256。校验不符即停止。切换到已校验的包所在目录执行下方命令。

```sh
antigravity-ide --install-extension antigravity-context-monitor-2.0.6.vsix --force
```

Save work and ask the user to run **Developer: Reload Window**. Open **Show Context Window Details** with `Cmd+Alt+M` on macOS or `Ctrl+Alt+M` on Windows/Linux. Verify the version under **ⓘ About**.

保存工作并引导用户运行 **Developer: Reload Window**。macOS 按 `Cmd+Alt+M`、Windows/Linux 按 `Ctrl+Alt+M` 打开详情，在 **ⓘ 关于**核对版本。

## Optional actions · 可选操作

- [CLI status line](docs/telemetry-and-pricing.md#cli) · [CLI 状态行](docs/zh/telemetry-and-pricing.md#cli) — `agy-statusline.mjs` reads stdin only. 脚本仅读取标准输入。
- [CDP launcher](docs/cdp-overlays.md) · [CDP 启动器](docs/zh/cdp-overlays.md) — Never enable automatically. The macOS dialog defaults to **Cancel**. Only the user may quit the App for a relaunch. 禁止自动开启，macOS 默认选中取消，由用户自行退出后重开。
- `node scripts/install-app-plugin.mjs --uninstall` removes the App plugin when explicitly requested. 仅在明确要求时卸载 App 插件。

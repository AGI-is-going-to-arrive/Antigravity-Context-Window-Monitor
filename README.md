# Antigravity Context Window Monitor

**v2.0.0 candidate · Unreleased.** Check your context headroom, find expensive requests and compare local usage with quota in Antigravity App or IDE. The optional `agy` status line reads stdin only.

[中文文档](readme_CN.md) · [Install](#3-step-install--upgrade) · [Agent guide](AGENTS.md) · [Gallery](#interface-gallery) · [Current checks](docs/magpie-upgrade-v2/USAGE-REDESIGN.md) · [Earlier v2 draft](docs/releases/2.0.0.md) · [1.18.5](docs/releases/1.18.5.md) · [1.18.4](docs/releases/1.18.4.md) · [Changelog](CHANGELOG.md)

**Earlier walkthrough · English · 54 seconds**

https://github.com/user-attachments/assets/2a84844d-1f4a-4b27-b5b8-ffdc964f80cb

[Download the full-quality MP4](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.18.1/acm-promo-07-sticker-en.mp4)

## Capability Matrix

| Capability | Antigravity App (Sidecar) | Antigravity IDE (VSIX) | `agy` CLI (`statusLine`) |
| --- | :---: | :---: | :---: |
| **Integration Surface** | `AUX_PANE` (`/`, `360px`) + `SIDEBAR` (`/full`) + `SKILL.md` | Status Bar + SVG Hover + Webview Panel | Pure-stdin pipe (`agy-statusline.mjs`) |
| **Themes and terms** | Follow host or fix Light, Dark, Paper or Ink | High contrast, optional patterns, Plain or Technical | `--lang <en\|zh>` · `--no-color` / `NO_COLOR` |
| **Context and Swarm** | Window, request history, ring/map/400 cells, scrubbed inspector | Shared observation, main chat lock and worker inspection | Context %, basis (`compaction` or `native`), `sub:N` |
| **Ambient surfaces** | Native HUD, optional CDP TopBar and Composer Ring | Status bar, SVG hover and optional HUD | `--show-cache` · `--quota-mode` · `--privacy-mask` |
| **Ambient Surfaces (A1–A5)** | A4 6-chip Native HUD (`on`) + Opt-In CDP A1 TopBar & A2 `26–32px` 7-arc Ring (`off`) | A3 Status Bar + 8-state Base64 SVG Hover + A4 HUD | A5 `--show-cache` · `--quota-mode` · `--privacy-mask` |
| **Storage, Models & ToS Safety** | Sharded `telemetry-v2/` (`state-v1.json <= 1.5 MB`, `acct-<hmac>`), Nano Banana 3 `M470` | Cross-process poll lease + read-only SQLite | Zero disk/DB reads (`64 KB / 1500 ms` stdin) |
| **Runtime Deps / Host Patching** | Zero npm deps / Zero `app.asar` or binary patches | Zero npm deps / Standard VS Code VSIX API | Zero npm deps / Pure Node built-ins |

## 3-Step Install & Upgrade

### 1. Antigravity App (Native Sidecar Plugin — macOS / Windows / Linux)

The commands below install a GitHub Release. For this branch use the verified local artifact with `--local-dir` and `--no-remote-fallback`. Release assets require allowlisted GitHub HTTPS on port 443 and valid `SHA256SUMS.txt`. Ask an agent or run the installer directly.

> Read `AGENTS.md` in `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor` and install/upgrade Antigravity Context Monitor for my Antigravity App.

```bash
# macOS / Linux (curl + node)
curl -fsSL https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/main/scripts/install-app-plugin.mjs -o /tmp/acm-install.mjs && node /tmp/acm-install.mjs --from-github && rm -f /tmp/acm-install.mjs
```

```powershell
# Windows PowerShell (irm + node)
$f = Join-Path $env:TEMP 'acm-install.mjs'; irm 'https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/main/scripts/install-app-plugin.mjs' -OutFile $f; node $f --from-github; Remove-Item $f -Force
```

Enable **Antigravity Context Monitor** in **Customizations → Installed** (`customization://antigravity-context-monitor`). Verify `--status --json`, including version, buildId, enabled and running state. If a reload is required, toggle **Off → On**. Never force-quit the host. Open **+** for the side pane or **Plugins → Context Monitor** for the dashboard. See [AGENTS.md](AGENTS.md) for local installs and optional `--check-remote`.

### 2. Antigravity IDE (VSIX Extension — macOS / Windows / Linux / WSL)

Install from [Open VSX](https://open-vsx.org/extension/AGI-is-going-to-arrive/antigravity-context-monitor) or verify the SHA-256 of `antigravity-context-monitor-<version>.vsix` against `SHA256SUMS.txt` from the same [GitHub Release](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases) before running

```bash
antigravity-ide --install-extension antigravity-context-monitor-<version>.vsix --force
```

Reload the IDE window (`Developer: Reload Window`). Open the panel anytime with `Cmd+Alt+M` (macOS) / `Ctrl+Alt+M` (Windows/Linux) or refresh with `Cmd+Alt+Shift+R` / `Ctrl+Alt+Shift+R`.

### 3. Optional Opt-In Enhancements (Zero Binary Patching)

- **App overlays (off by default).** Neither Sidecar panel nor the native HUD needs CDP. For the optional TopBar and Composer Ring, choose **Settings → Overlays & CDP → Create Persistent Launcher** or run `node scripts/install-app-plugin.mjs --setup-cdp-launcher`. See the [CDP overlay guide](docs/cdp-overlays.md) and [compatibility checks](docs/magpie-upgrade-v2/USAGE-REDESIGN.md#compat).
- **Opt-In `agy` CLI `statusLine`:** Point `~/.gemini/antigravity-cli/settings.json` at `~/.gemini/config/plugins/antigravity-context-monitor/bin/agy-statusline.mjs` (`--show-quota-value`, `--show-cache`, `--quota-mode <left|used>`, `--lang <en|zh>`, `--privacy-mask`). See [v1.18.4 CLI guide](docs/telemetry-and-pricing.md).

## Highlights in v2.0.0

- **[Recorded usage](docs/magpie-upgrade-v2/USAGE-REDESIGN.md#recorded-usage)** can span accounts on this machine. Account names stay hidden. In a bound App (SDK) or IDE panel, open **Requests → More filters → Source → Local history**. For undated calls, select **All time** and remove date and time chips.
- **Trace usage.** In Overview, expand **Models, sessions and cost**. The session count opens sessions with calls in that period. **Requests** and **Est. API cost** include all calls, even unpriced ones. Select a bar or model to narrow the list. In Sessions, **All requests** spans all dates and visible sources for that session.
- **Read the numbers.** Historical API estimates require a valid timestamp, an exact response model and a rate in effect at the time. A trailing `+` marks a partial estimate. The **Usage & Cost** calendar uses a separate ledger and can be empty even when Requests has data. Input includes cache reads and writes. Output includes thinking.
- **Check older records.** Hosts may verify different titles and projects. Search Requests and Sessions by `#` code in the same panel. Codes can repeat. Clear filters if nothing matches. Pending or unavailable history pauses CSV copy and export. Refresh and check source and total.
- **Share your screen.** Bound local panels show cleaned titles and project names by default. Accounts and full paths are masked by default. Use the topbar shield for strict mode, which replaces titles and project names with aliases. Standalone views always use strict mode. **Settings → Appearance & Language** controls themes and hover help. With automatic tips off, click `?` or use Enter or Space. See [1.18.5 checks](docs/releases/1.18.5.md) for #90–92.

## Interface gallery

The video and gallery show earlier builds. For current behavior see the [v2 acceptance guide](docs/magpie-upgrade-v2/USAGE-REDESIGN.md).

[![Overview with session context and quota](docs/images/en/hero-overview.webp)](docs/images/en/hero-overview.webp)

### Overview · swarm members
Expand a Swarm member to inspect its model, single-window context load, and deduplicated group cost, or jump into worker inspection and return via **Back to Main**.
[![Overview · swarm members](docs/images/en/overview-swarm.webp)](docs/images/en/overview-swarm.webp)

### Requests (Model Calls)
Select a metric, narrow the virtualized ledger by outcome or model and open a request to inspect measured and estimated timings.
[![Requests](docs/images/en/model-calls.webp)](docs/images/en/model-calls.webp)

### Sessions & Context
Search by title or project. In Context, select a point, then click **View request**. **Back to context** returns to the selected point if it is still available. Map and grid show the current composition.
[![Sessions](docs/images/en/aux-pane-sessions.webp)](docs/images/en/aux-pane-sessions.webp)

### Usage & Cost
Compare local activity by source, API-equivalent cost, cache savings, project totals and custom rates in ten currencies.
[![Usage & Cost](docs/images/en/usage-cost.webp)](docs/images/en/usage-cost.webp)

### Quotas & Model Catalog
Check remaining 5h and weekly quotas, reset times and individual model readings. Expand model specs including Nano Banana 3 (M470). Use `agy usage` calibration when available.
[![Quotas](docs/images/en/models-quotas.webp)](docs/images/en/models-quotas.webp)

### Settings
App and IDE start with **02 Pop** on **Light** unless you’ve saved a preference. Open **Settings → Appearance & Language → [Palette](docs/magpie-upgrade-v2/PALETTES.md#english)**, preview one of 36 presets, then choose **Apply**. Set **Theme** separately to use Dark or Follow Antigravity. Check the selected Global Rules path before editing. Blank-save and concurrent edit guards protect the file. Keep a local backup.
[![Settings](docs/images/en/settings-global-rules.webp)](docs/images/en/settings-global-rules.webp)

### Antigravity IDE
Pin a conversation in the panel or choose **Follow Active**. Hover over the IDE status bar for details. To show speed, input reuse or estimated session cost directly on the bar, enable them in **Settings → Appearance & Language → IDE status bar**.
[![Antigravity IDE](docs/images/en/ide-light.webp)](docs/images/en/ide-light.webp)

### App overlays
Click the optional TopBar or Composer Ring to check context, speed, first-token latency, cache reuse and estimated cost. If you see **Summary only**, open the panel for details. Pausing automatic updates in one App panel leaves the other running.
[![App overlays](docs/images/en/cdp-overlays.webp)](docs/images/en/cdp-overlays.webp)

## Thresholds & Quick Troubleshooting

| Signal / Symptom | Threshold or Behavior | Quick Resolution |
| --- | --- | --- |
| **Context pressure** | Default alerts at 65% and 80% of the selected limit or auto-summary guide. Basic Overview uses 65% and 85%. | Inspect Context history and categories, copy **Handoff v2** or use `/compact` yourself |
| **Empirical Prompt Cache** | Gemini 4 `<1h / 1–2h / 2–6h / >=6h` epochs; Claude `~5m` & `1h@2700s` (`cacheWrite5m`/`1h`) | Compare Reuse %, Retention %, and `Est. Cost (w/ Cache) ↔ Uncached List` (`Net cache write +X%`) |
| **Quota runway** | Forecasts depend on samples and reset times. Pool equivalents differ from API estimates. | Compare used or remaining and each reset. Use **Check latest quota** if available |
| **`reloadRequired` After Upgrade** | On-disk plugin version/`buildId` differs from running Sidecar | Open `customization://antigravity-context-monitor` and toggle **Off → On** (never force-quit Antigravity) |
| **`CDP Inactive` / `host_missing_flag`** | Opt-in CDP overlays enabled without `--remote-debugging-port` | Run **Create Persistent Launcher** in **Settings**, quit cleanly (`Cmd+Q` + ~5s wait on macOS), relaunch, click **Recheck CDP** |
| **Huge Transcripts / Storage** | Resumable `16 MiB`/tick JSONL scanner; `state-v1.json <= 1.5 MB` + generation-sharded `telemetry-v2/` | Oversized transcripts backfill seamlessly; historical non-active accounts render deterministic `acct-<hmac>` masked handles |

## Architecture & Technical Compliance Boundaries

| Boundary | Technical Fact |
| --- | --- |
| **Host boundaries** | Sidecar SDK, IDE VSIX, `SKILL.md` and `agy`. Never patch or re-sign `app.asar`, `Info.plist`, `language_server` or `agy`. Use `agy plugin enable` only, never hand-edit `~/.gemini/config/config.json` |
| **Account hashing & SQLite** | `telemetry-v2/` stores generation-addressed shards with `acct-<hmac>` disk hashing (zero persisted plaintext email lookup tables, `_rawResponse` dropped at RPC parse), `18`-category `ctxtext` pre-pagination secret scrubbing, and 3-tier read-only SQLite (`query_only=ON`, private `0o700` scratch outside `telemetry-v2/`) |
| **Zero-Subprocess Poll Leases & Network** | Cross-process `shared-rpc-lease.json` coordinates `GetUserStatus`/`RetrieveUserQuotaSummary`/`JetboxSubscribeToState`/`GetMendelFlags`/`GetAvailableModels`/`agy usage` (`>=60s` active / `>=180s` idle, `0 RPC/min` when no UI/HUD/CDP consumer is active); zero OAuth extraction or telemetry upload (only ETag-throttled HTTPS `443` GitHub Releases checks) |
| **Opt-in CDP and CLI** | Off by default. Only `Page.enable`, `Page.getFrameTree`, `Runtime.enable`, `Runtime.addBinding` and `Runtime.evaluate`. Target-bound actions and focus receipts, authenticated loopback fallback, no cookie or input reads. `agy-statusline.mjs` reads stdin only (`64 KB / 1500 ms`) |
| **Runtime Dependencies & License** | Zero external runtime npm dependencies (pure Node.js built-ins + `esbuild` bundles within hard VSIX/ZIP byte budgets); independent clean-room **MIT** codebase |

## Guides and license

Maintained by **AGI-is-going-to-arrive**. [Architecture](docs/architecture.md) · [Telemetry, pricing and CLI status line (v1.18.4)](docs/telemetry-and-pricing.md) · [CDP overlays](docs/cdp-overlays.md) · [Design system](DESIGN.md) · [Product specification](PRODUCT.md) · [MIT License](LICENSE)

## Acknowledgments

Thank you to @gitstq for the Global Rules editor and four-path detection ([PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78), [PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)), @GHTGXL for large-session and Windows upgrade diagnostics ([Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79)), @orangeezhu for Recent Activity tail recovery ([Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86), [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)), and the [LINUX DO community](https://linux.do/).

# Antigravity Context Window Monitor

Real-time context anatomy, request waterfall telemetry, fork-deduplicated Swarm session trees, empirical prompt-cache & 10-currency API-equivalent accounting, and pool-weighted 5-hour / weekly quota forecasting across **Antigravity App**, **Antigravity IDE**, and the **`agy` CLI** status line.

[中文文档](readme_CN.md) · [Install](#3-step-install--upgrade) · [AI agent instructions](AGENTS.md) · [Interface gallery](#interface-gallery) · [v2.0.0 release notes](docs/releases/2.0.0.md) · [v1.18.4 release notes](docs/releases/1.18.4.md) · [Changelog](CHANGELOG.md)

**English walkthrough · 54 seconds**

https://github.com/user-attachments/assets/2a84844d-1f4a-4b27-b5b8-ffdc964f80cb

[Download the full-quality MP4](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.18.1/acm-promo-07-sticker-en.mp4)

## Capability Matrix

| Capability | Antigravity App (Sidecar) | Antigravity IDE (VSIX) | `agy` CLI (`statusLine`) |
| --- | :---: | :---: | :---: |
| **Integration Surface** | `AUX_PANE` (`/`, `360px`) + `SIDEBAR` (`/full`) + `SKILL.md` | Status Bar + SVG Hover + Webview Panel | Pure-stdin pipe (`agy-statusline.mjs`) |
| **7-Tab + 3-Drawer Shell + `ⓘ`** | `Overview · Requests · Sessions · Context · Usage & Cost · Quotas · Settings` | Full 7-tab + 3 non-modal drawers + 18 aliases | Single-line ANSI / OSC-8-stripped summary |
| **SANROKstudio 8-State Visuals** | `Paper #EDEAE4` · `Ink #1F2829` · `Light` · `Dark` + HC × 12 `+CB` SVG patterns | 8-state WCAG 2.1 AA + Plain ↔ Technical copy | `--lang <en\|zh>` · `--no-color` / `NO_COLOR` |
| **Context Anatomy & Swarm Trees** | `7+1` Treemap ↔ `400`-cell Waffle, Simulator, `ctxtext` Drawer, `Roll-up ↔ Self` | Identical `PublishedMonitorObservation` + 3-field lock | Context `%`, basis (`compaction\|native`), `sub:N` |
| **Ambient Surfaces (A1–A5)** | A4 6-chip Native HUD (`on`) + Opt-In CDP A1 TopBar & A2 `26–32px` 7-arc Ring (`off`) | A3 Status Bar + 8-state Base64 SVG Hover + A4 HUD | A5 `--show-cache` · `--quota-mode` · `--privacy-mask` |
| **Storage, Models & ToS Safety** | Sharded `telemetry-v2/` (`state-v1.json <= 1.5 MB`, `acct-<hmac>`), Nano Banana 3 `M470` | Cross-process poll lease + read-only SQLite | Zero disk/DB reads (`64 KB / 1500 ms` stdin) |
| **Runtime Deps / Host Patching** | Zero npm deps / Zero `app.asar` or binary patches | Zero npm deps / Standard VS Code VSIX API | Zero npm deps / Pure Node built-ins |

## 3-Step Install & Upgrade

### 1. Antigravity App (Native Sidecar Plugin — macOS / Windows / Linux)

Paste this sentence to any AI coding agent (Antigravity, Claude Code, Codex), or run the zero-clone installer directly (HTTPS `443` GitHub allowlist + fail-closed `SHA256SUMS.txt` verification):

> Read `AGENTS.md` in `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor` and install/upgrade Antigravity Context Monitor for my Antigravity App.

```bash
# macOS / Linux (curl + node)
curl -fsSL https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/main/scripts/install-app-plugin.mjs -o /tmp/acm-install.mjs && node /tmp/acm-install.mjs --from-github && rm -f /tmp/acm-install.mjs
```

```powershell
# Windows PowerShell (irm + node)
$f = Join-Path $env:TEMP 'acm-install.mjs'; irm 'https://raw.githubusercontent.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/main/scripts/install-app-plugin.mjs' -OutFile $f; node $f --from-github; Remove-Item $f -Force
```

Enable **Antigravity Context Monitor** in **Customizations → Installed** (`customization://antigravity-context-monitor`), then open via the side panel **`+`** menu (`AUX_PANE`) or **Plugins → Context Monitor** (`SIDEBAR`). When upgrading over a running sidecar, toggle **Off → On** safely — never kill the running Antigravity process. See [AGENTS.md](AGENTS.md) for local builds (`--local-dir` / `--no-remote-fallback`) and `--status --check-remote`.

### 2. Antigravity IDE (VSIX Extension — macOS / Windows / Linux / WSL)

Install from [Open VSX](https://open-vsx.org/extension/AGI-is-going-to-arrive/antigravity-context-monitor) or download `antigravity-context-monitor-<version>.vsix` + `SHA256SUMS.txt` from [GitHub Releases](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases) and run:

```bash
antigravity-ide --install-extension antigravity-context-monitor-<version>.vsix --force
```

Reload the IDE window (`Developer: Reload Window`). Open the panel anytime with `Cmd+Alt+M` (macOS) / `Ctrl+Alt+M` (Windows/Linux) or refresh with `Cmd+Alt+Shift+R` / `Ctrl+Alt+Shift+R`.

### 3. Optional Opt-In Enhancements (Zero Binary Patching)

- **Persistent CDP Overlays (App, default `OFF`):** Core Sidecar (`AUX_PANE` / `SIDEBAR`) and A4 Native HUD work with zero CDP. **Settings → Overlays & CDP** provides 1-click **Create Persistent Launcher** (`26/28/30/32px` Composer Ring presets; or run `node scripts/install-app-plugin.mjs --setup-cdp-launcher`). See [docs/cdp-overlays.md](docs/cdp-overlays.md).
- **Opt-In `agy` CLI `statusLine`:** Point `~/.gemini/antigravity-cli/settings.json` at `~/.gemini/config/plugins/antigravity-context-monitor/bin/agy-statusline.mjs` (`--show-quota-value`, `--show-cache`, `--quota-mode <left|used>`, `--lang <en|zh>`, `--privacy-mask`). See [docs/telemetry-and-pricing.md](docs/telemetry-and-pricing.md).

## Highlights in v2.0.0

- **7-Tab + 3-Persistent-Drawer Shell & SANROKstudio 8-State System:** Expands to `Overview · Requests · Sessions · Context · Usage & Cost · Quotas · Settings` + `ⓘ About` (keyed 4s incremental DOM patcher surviving IME/scroll/drafts, 18 legacy aliases) across `宣纸 Paper #EDEAE4`, `松烟 Ink #1F2829`, `Light`, `Dark`, and High Contrast × 12 colorblind-safe `acm-pat-*` SVG `<pattern>`s, with a 56-key Plain (`词元/秒`) ↔ Technical (`tok/s`) glossary.
- **Context Anatomy (`Tab 4`), Virtualized Requests (`Tab 2`) & Swarm Sessions (`Tab 3`):** Reconciles `7+1` context partitions across a 2-level `share^0.35` Squarified Treemap ↔ `400`-cell Hamilton Waffle, Space-Saving Simulator (`0.45..0.92 × compactionLimit`), and 18-category pre-redacted `ctxtext` Drawer 3; adds a `>= 2,500`-row virtualized Request ledger (7-metric chart, Top-7 leaderboard, conserved 5-stage Waterfall Drawer 1, OWASP CSV export) and depth-16 fork-deduplicated Swarm `Roll-up ↔ Self` trees + `Activity Bento` + Turn-`k` Drawer 2.
- **Empirical Cache, Pool-Weighted Quotas, Nano Banana 3 & 5 Ambient Surfaces:** Adds `1× API-$ ↔ Pool-Baseline (Neon 1× Eqv)` quota valuation (`Carbon/Argon w=3`, `7d ≈ 4× 5h`), 7-state ordered OLS forecast, `371`-day Monday-aligned quartile heatmap (10 currencies), **Nano Banana 3** (`gemini-nano-banana-3` / `MODEL_PLACEHOLDER_M470`, `131,072` / `65,536`) alongside Gemini 4 & dated Claude 5.5 `5m`/`1h` cache write tiers, A1–A5 ambient surfaces (`< 1,843 B` TopBar + 5-tab Popover, `26–32px` 7-arc Ring, 8-state SVG IDE Hover, 6-chip `#nativeHudHost`, CLI flags), and sharded zero-PII `telemetry-v2/` storage (`state-v1.json <= 1.5 MB`, `acct-<hmac>`). Full details in [v2.0.0 release notes](docs/releases/2.0.0.md).

## Interface gallery

[![Overview with session context and quota](docs/images/en/hero-overview.webp)](docs/images/en/hero-overview.webp)

### Overview · swarm members
Expand a Swarm member to inspect its model, single-window context load, and deduplicated group cost, or jump into worker inspection and return via **Back to Main**.
[![Overview · swarm members](docs/images/en/overview-swarm.webp)](docs/images/en/overview-swarm.webp)

### Requests (Model Calls)
Filter `>= 2,500` virtualized calls across 7 metrics, Top-7 rankings, and the 5-stage conserved latency Waterfall drawer.
[![Requests](docs/images/en/model-calls.webp)](docs/images/en/model-calls.webp)

### Sessions & Context
Switch between depth-16 fork-deduplicated `Roll-up ↔ Self` Swarm trees (`Turn k` drawer), `Activity Bento`, and Tab 4 `Context` (`Treemap ↔ 400-Waffle` + Simulator).
[![Sessions](docs/images/en/aux-pane-sessions.webp)](docs/images/en/aux-pane-sessions.webp)

### Usage & Cost
Reconcile `1×` API-equivalent spend across 10 currencies, the `371`-day Monday-aligned quartile heatmap, Workspace Leaderboard, and custom tariffs.
[![Usage & Cost](docs/images/en/usage-cost.webp)](docs/images/en/usage-cost.webp)

### Quotas & Model Catalog
Compare `5h`/`7d` pools in `Remaining First` mode (`1× API-$ ↔ Pool-Baseline Neon 1× Eqv`), 7-state OLS burn curves, `agy usage` calibration, and model specs incl. Nano Banana 3 (`M470`).
[![Quotas](docs/images/en/models-quotas.webp)](docs/images/en/models-quotas.webp)

### Settings
Configure 8-state SANROK themes + `+CB` SVG patterns, Plain ↔ Technical copy, 4-path Global Rules (`mtime`/blank-save guarded), and storage backups.
[![Settings](docs/images/en/settings-global-rules.webp)](docs/images/en/settings-global-rules.webp)

### Antigravity IDE
Inspect the 8-state Base64 SVG status-bar hover (`<= 2,400 / 3,200 / 5,200` caps) and full 7-tab Webview alongside your editor.
[![Antigravity IDE](docs/images/en/ide-light.webp)](docs/images/en/ide-light.webp)

### App overlays
Use the zero-CDP 6-chip `#nativeHudHost` bar, or opt into the `< 1,843 B` 5-tab TopBar pill cluster and `26–32px` 7-arc Composer Ring.
[![App overlays](docs/images/en/cdp-overlays.webp)](docs/images/en/cdp-overlays.webp)

## Thresholds & Quick Troubleshooting

| Signal / Symptom | Threshold or Behavior | Quick Resolution |
| --- | --- | --- |
| **Context Pressure** | Calm `<65%` · Elevated `65%–79%` · High `>=80%` · Overflow `>=100%` (`512K ↔ 1M` + `200K Long-Ctx Ref`) | Open **Context** (`Treemap ↔ 400-Waffle` + Simulator) or copy **Handoff v2** / `/compact` |
| **Empirical Prompt Cache** | Gemini 4 `<1h / 1–2h / 2–6h / >=6h` epochs; Claude `~5m` & `1h@2700s` (`cacheWrite5m`/`1h`) | Compare Reuse %, Retention %, and `Est. Cost (w/ Cache) ↔ Uncached List` (`Net cache write +X%`) |
| **Quotas & OLS Runway** | `usedPct` Graphite `<65%` · Amber `65%–84%` · Vermilion `>=85%`; `±5%` pace deadband; 7-state OLS | Toggle `1× API-$ ↔ Pool-Baseline (Neon 1× Eqv)`, pin baseline, or click **Calibrate via `agy usage`** |
| **`reloadRequired` After Upgrade** | On-disk plugin version/`buildId` differs from running Sidecar | Open `customization://antigravity-context-monitor` and toggle **Off → On** (never force-quit Antigravity) |
| **`CDP Inactive` / `host_missing_flag`** | Opt-in CDP overlays enabled without `--remote-debugging-port` | Run **Create Persistent Launcher** in **Settings**, quit cleanly (`Cmd+Q` + ~5s wait on macOS), relaunch, click **Recheck CDP** |
| **Huge Transcripts / Storage** | Resumable `16 MiB`/tick JSONL scanner; `state-v1.json <= 1.5 MB` + generation-sharded `telemetry-v2/` | Oversized transcripts backfill seamlessly; historical non-active accounts render deterministic `acct-<hmac>` masked handles |

## Architecture & Technical Compliance Boundaries

| Boundary | Technical Fact |
| --- | --- |
| **Antigravity ToS Clause 6 Alignment** | Operates strictly through official customization surfaces (`sidecar_sdk`, IDE VSIX, `SKILL.md`, `agy` CLI) with zero modification or patching of `app.asar`, `Info.plist`, `language_server`, `agy`, or `~/.gemini/config/config.json` (`agy plugin enable` only) |
| **Zero-PII Sharded Storage & SQLite** | `telemetry-v2/` stores generation-addressed shards with `acct-<hmac>` disk hashing (zero persisted plaintext email lookup tables, `_rawResponse` dropped at RPC parse), `18`-category `ctxtext` pre-pagination secret scrubbing, and 3-tier read-only SQLite (`query_only=ON`, private `0o700` scratch outside `telemetry-v2/`) |
| **Zero-Subprocess Poll Leases & Network** | Cross-process `shared-rpc-lease.json` coordinates `GetUserStatus`/`RetrieveUserQuotaSummary`/`JetboxSubscribeToState`/`GetMendelFlags`/`GetAvailableModels`/`agy usage` (`>=60s` active / `>=180s` idle, `0 RPC/min` when no UI/HUD/CDP consumer is active); zero OAuth extraction or telemetry upload (only ETag-throttled HTTPS `443` GitHub Releases checks) |
| **Opt-In CDP & Pure-Stdin CLI** | CDP overlays default `OFF` and restrict WebSocket calls to `{'Runtime.evaluate', 'Page.enable'}` with zero `innerHTML`/`.value`/cookie reads and `< 1,843 B` envelopes; `agy-statusline.mjs` reads bounded stdin only (`64 KB / 1500 ms`) |
| **Runtime Dependencies & License** | Zero external runtime npm dependencies (pure Node.js built-ins + `esbuild` bundles within hard VSIX/ZIP byte budgets); independent clean-room **MIT** codebase |

## Guides and license

Maintained by **AGI-is-going-to-arrive**. [Architecture](docs/architecture.md) · [Telemetry, pricing and CLI status line](docs/telemetry-and-pricing.md) · [CDP overlays](docs/cdp-overlays.md) · [Design system](DESIGN.md) · [Product specification](PRODUCT.md) · [MIT License](LICENSE)

## Acknowledgments

Thank you to @gitstq for the Global Rules editor and four-path detection ([PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78), [PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)), @GHTGXL for large-session and Windows upgrade diagnostics ([Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79)), @orangeezhu for Recent Activity tail recovery ([Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86), [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)), and the [LINUX DO community](https://linux.do/).

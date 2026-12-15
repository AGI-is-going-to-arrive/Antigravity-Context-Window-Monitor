---
name: context-monitor
description: >-
  Open or upgrade Antigravity Context Monitor. Use for context limits,
  request timing, session or Swarm usage, prompt cache, API cost estimates,
  remaining quota and model capabilities.
---

# Antigravity Context Monitor

## Opening the Monitor Panel

When `antigravity-context-monitor` is enabled and its `context_monitor` sidecar is responsive,
present this clickable pill to toggle the side pane (`AUX_PANE`):

[Context Monitor](sidecar://antigravity-context-monitor/context_monitor/)

Users can also open the full-width 7-tab dashboard (`SIDEBAR`, `/full`) from
**Plugins → Context Monitor**. The **+** menu opens the side pane. Neither needs CDP.

## If the Panel Is Not Enabled Yet

Do not emit a dead `sidecar://` link if the sidecar is stopped. Guide the user to:

1. Open [Antigravity Context Monitor](customization://antigravity-context-monitor).
2. Enable the plugin and toggle on the **Context Monitor** sidecar.
3. Open **Context Monitor** from **Plugins** or the **`+`** menu.

## v2 panel guide

Bound local App and IDE panels show cleaned session titles and project short names by default. Before sharing, use the topbar shield for strict aliases. Accounts and full paths stay masked by default. Standalone views stay strict. Never quote private labels or inspect raw content without permission.

1. **Overview** shows current context, quota and Swarm. For all sessions use **Sessions** or **Browse sessions**. For the period use **Models, sessions and cost** → session count. Inspect a worker and use **Back to Main** to keep the root lock. Check compactions in session diagnostics. Offer `/context`, **Handoff v2** or **Compaction Recovery Brief** for a handoff.
2. **Requests** (formerly **Model Calls**, `gm`) filters by time, session, project, model and outcome. Open a row for timing. Local history can span accounts. Clear interval filters to include undated calls. CSV covers matches after verification.
3. **Sessions** combines search with project and model filters. Open a session for its request history, then **Back to sessions**. Expand activity analysis as needed.
4. **Context** shows current shares by **Ring**, **Map** or **400 cells**. Inspect scrubbed items where available. For past estimates select a point, then **View request** and **Back to context**.
5. **Usage & Cost** (`usage`, alias `calendar`) compares App, IDE and CLI activity, project totals, cache costs and custom rates in ten currencies. Input includes cache reads and writes. Output includes thinking. A dash means missing data and a trailing `+` means partial pricing. API estimates are separate from subscription charges. Review Markdown, CSV and JSON exports locally.
6. **Quotas** (formerly **Models & Quotas**, `models`) shows used or remaining quota, resets and specs including Nano Banana 3. Check sample coverage before quoting forecasts. Use `agy usage` calibration only on request.
7. **Settings** includes Version & Updates, Appearance & Language, Overlays & CDP, Global Rules and backups. Confirm the selected path before editing rules. With automatic hover tips off, click `?` or use Enter or Space. Topbar **ⓘ About** is separate.

## Status, Upgrading & Opt-In CLI `statusLine`

- **From a trusted checkout**, choose the requested source. Before switching versions keep the previous packages and a private, consistent backup of `state-v1.json` and the entire `telemetry-v2/` directory, including `installation.key` if present. App and IDE can share these files. Downgrading requires matching data and packages.
  - `node scripts/install-app-plugin.mjs --status --json` before and after. Verify version, buildId, enabled state, sidecar health and running build.
  - `node scripts/install-app-plugin.mjs --upgrade` selects a GitHub Release (HTTPS 443, required `SHA256SUMS.txt`). Add `--version 2.0.0` only for that specific published version.
  - `node scripts/install-app-plugin.mjs --install --local-dir dist/antigravity-context-monitor-app --no-remote-fallback` requires a verified local build.
- **Safe reload rule:** Never kill the host, patch its binaries or overwrite `config.json`. If `agy plugin enable` fails, leave configuration untouched. Guide the user to open [Antigravity Context Monitor](customization://antigravity-context-monitor) and toggle **Off → On**.
- **Opt-in read-only `agy` CLI `statusLine`:** Preserve other settings in `~/.gemini/antigravity-cli/settings.json`. Use `node` with the absolute path to the installed `bin/agy-statusline.mjs` (`--currency`, `--basis`, `--show-quota-value`, `--no-color`).

## Optional CDP Desktop Overlays (Strictly Opt-In, Zero Binary Patching)

Core `AUX_PANE`, `SIDEBAR`, and the Native Compact HUD require zero CDP. Only the optional TopBar and Composer Ring use CDP. Other local programs may also access the debugging port. Remote-SSH actions and focus prefer a verified main-frame binding with authenticated loopback fallback when absent.

- **1-click persistent launcher:** Run `node scripts/install-app-plugin.mjs --setup-cdp-launcher` (or click **Create Persistent Launcher** in **Settings → Overlays & CDP**; macOS confirmation dialog defaults to **`Cancel`**).
- **Manual relaunch:** Ask the user to quit Antigravity App completely first (`Cmd+Q` + ~5s wait; never kill it yourself), relaunch with `--remote-debugging-port=0`, and click **Recheck CDP** in Settings.

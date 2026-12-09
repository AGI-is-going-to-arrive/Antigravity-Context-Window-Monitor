---
name: context-monitor
description: >-
  Open the Antigravity Context Monitor v2.0 sidecar panel to inspect real-time
  7+1 context window anatomy (Treemap, 400-cell Waffle, Space-Saving Simulator,
  pre-redacted ctxtext inspector), virtualized Requests & 5-stage Waterfalls,
  Swarm Sessions & Activity Bento, empirical prompt cache & 10-currency Usage &
  Cost, pool-weighted 5h/7d Quotas with 7-state OLS forecasting, and model specs
  including Nano Banana 3 (M470). Use when the user asks about context usage,
  token limits, Swarm workers, quota remaining or implied quota caps, cache
  efficiency, or wants to open or upgrade the Context Monitor panel.
---

# Antigravity Context Monitor

Inspect live context window anatomy, request waterfalls, Swarm/subagent activity,
prompt cache diagnostics, model quota runway, and 10-currency workspace spend inside
Antigravity App.

## Opening the Monitor Panel

When `antigravity-context-monitor` and its `context_monitor` sidecar are running,
present this clickable pill to toggle the side pane (`AUX_PANE`):

[Context Monitor](sidecar://antigravity-context-monitor/context_monitor/)

Users can also open the full-width 7-tab dashboard (`SIDEBAR`, `/full`) from
**Plugins > Context Monitor** in the left sidebar or the side panel **`+`** menu
(zero CDP required).

## If the Panel Is Not Enabled Yet

Do not emit a dead `sidecar://` link if the sidecar is stopped. Guide the user to:

1. Open [Antigravity Context Monitor](customization://antigravity-context-monitor).
2. Enable the plugin and toggle on the **Context Monitor** sidecar.
3. Open **Context Monitor** from **Plugins** or the **`+`** menu.

## Seven Dashboard Tabs & Three Persistent Drawers in v2.0.0

All 18 historical v1 tab IDs (including `Model Calls` / `gm` and `Models & Quotas` / `models`) route via `tab-routes.ts`:

1. **Overview (`overview`):** Immutable `PublishedMonitorObservation`, `512K ↔ 1M` meter (`200K` tick + `~N turns`), `7+1` partition bar, **Swarm / Subagent Tracking Strip** (one-click **Inspect**, pinned banner, **Back to Main** preserving `lockedRootId`), **3-Field Root Lock**, copyable `/context`, **Handoff v2**, **Compaction Recovery Brief**, Context Health score, `5h`/`7d` quota summary with **Est. API-Eqv Cap**, and AI credits.
2. **Requests (`requests`, legacy alias `Model Calls` / `gm`) + Drawer 1:** Virtualized ledger (`<= 60` DOM rows), filter KPIs, 7-metric chart, Top-7 Leaderboard, Orchestrator Split, CSV export, and **Drawer 1** (5-stage Waterfall).
3. **Sessions (`sessions`) + Drawer 2:** Depth-16 fork-deduplicated Swarm `Roll-up ↔ Self` Conversation Tree (preserving `'killed'` workers), 1:1 turn-`k` staircase sparkline, **Drawer 2** (`Turn k / N` trajectory), and **Activity Bento** (`7×24` matrix, depth histogram, top skills, 9-category Tool Mix).
4. **Context (`context`) + Drawer 3:** `7+1` Squarified Treemap ↔ `400`-cell Hamilton Waffle, Context Health Ring, Space-Saving Simulator (`Off/32K/16K/8K/4K` + Claude `5m vs 1h`), searchable item table, and **Drawer 3** (`ctxtext` 18-category pre-pagination scrubber & 6-field `mcp_config.json` summary).
5. **Usage & Cost (`calendar`):** `1×` API-$ reconciled bill across **10 currencies** (incl. **`CAD`** `CA$`), `371`-day Monday-aligned heatmap (`All / App / IDE / CLI`), `Est. Cost (w/ Cache) ↔ Uncached List`, Workspace Leaderboard, Plan ROI, custom tariffs, and **Markdown / CSV / JSON** exports.
6. **Quotas (`quotas`, legacy alias `Models & Quotas` / `models`):** `Remaining First` `5h`/`7d` pools (`1× API-$ ↔ Neon 1× Eqv`), 7-state OLS burn curve, **Pin / Unpin Baseline**, **`agy usage --json`** calibration, Orchestrator Settings, and model catalog featuring **Nano Banana 3 (`MODEL_PLACEHOLDER_M470`, `131,072` / `65,536`)**, Gemini 4, and Claude 5.5.
7. **Settings (`settings`) & Topbar `ⓘ About` (`about`):** Version & Updates, 8-state SANROKstudio themes (`Paper` · `Ink` · `Light` · `Dark` + HC × 12 `+CB` SVG `<pattern>`s), Plain ↔ Technical copy register, opt-in Overlays & CDP, four-path Global Rules editor, and `telemetry-v2/` storage diagnostics.

## Status, Upgrading & Opt-In CLI `statusLine`

- **CLI status & upgrade:**
  - `node scripts/install-app-plugin.mjs --status --check-remote` (add `--json` for `version` & `buildId`)
  - `node scripts/install-app-plugin.mjs --upgrade`
  - `node scripts/install-app-plugin.mjs --install --local-dir dist/antigravity-context-monitor-app --no-remote-fallback`
- **Safe reload rule:** Never kill the running Antigravity App process during an active session. Guide the user to open [Antigravity Context Monitor](customization://antigravity-context-monitor) and toggle **Off → On**.
- **Opt-in read-only `agy` CLI `statusLine`:** Configure `~/.gemini/antigravity-cli/settings.json` to run `~/.gemini/config/plugins/antigravity-context-monitor/bin/agy-statusline.mjs` (`--currency`, `--basis`, `--show-quota-value`, `--no-color`).

## Optional CDP Desktop Overlays (Strictly Opt-In, Zero Binary Patching)

Core `AUX_PANE`, `SIDEBAR`, and the Native Compact HUD require zero CDP. For opt-in TopBar Pill Cluster (`< 1,843 B`) or `26–32px` Composer Dual-Ring overlays:

- **1-click persistent launcher:** Run `node scripts/install-app-plugin.mjs --setup-cdp-launcher` (or click **Create Persistent Launcher** in **Settings → Overlays & CDP**; macOS confirmation dialog defaults to **`Cancel`**).
- **Manual relaunch:** Ask the user to quit Antigravity App completely first (`Cmd+Q` + ~5s wait; never kill it yourself), relaunch with `--remote-debugging-port=0`, and click **Recheck CDP** in Settings.

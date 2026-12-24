# App overlays and the CDP launcher

[简体中文](zh/cdp-overlays.md) · [Home](../README.md)

In Antigravity App, open **+** for the narrow panel (`AUX_PANE`) or **Plugins → Context Monitor** for the wide panel (`SIDEBAR`). Both panels and their native status strip (HUD) work without CDP. The two optional overlays appear in the **App workspace**, not inside the panel.

**Both overlays are off by default.** Enable an overlay or create a launcher only at the user’s explicit request. In **Settings → Overlays & CDP**, select **Show a ring beside the input**, **Show the window bar and quota panel**, or both.

The overlays require a local debugging port. Other local programs may use it to inspect or control the App. Follow [clause 6 of the Antigravity terms](https://antigravity.google/terms) and never use CDP to bypass runtime or service restrictions. The official [plugin](https://antigravity.google/docs/plugins) and [Sidecar](https://antigravity.google/docs/sidecars) guides do not specifically confirm support for this project’s CDP implementation.

## The panel works but the overlays are missing

1. Check the two switches and read the message above **Recheck CDP**. **CDP Inactive** alone does not identify the cause. **Installed** refers to the launcher, not the running App.
2. If no main window was found, open a workspace with a chat input, let it load and click **Recheck CDP**. This retries the selected overlays, not the ordinary panel refresh. It does not change switches, create a launcher or restart the App.
3. If the App started without CDP or the message says the previous connection is stale, reloading the plugin with **Off → On** cannot change how the App started. Save your work, quit the App yourself (`Cmd+Q` on macOS) and reopen it with the existing **Antigravity (CDP)** launcher. No need to recreate it. Once the workspace loads, recheck and look for the controls you enabled. Never force-quit an active chat.

## Create, locate or remove a launcher

Open **Settings → Overlays & CDP** to create, locate or remove the launcher. From a trusted source directory, run only the command for the action you want.

| Action | Command |
| --- | --- |
| Show instructions | `node scripts/install-app-plugin.mjs --print-cdp-guide` |
| Create a launcher | `node scripts/install-app-plugin.mjs --setup-cdp-launcher` |
| Remove the launcher | `node scripts/install-app-plugin.mjs --remove-cdp-launcher` |

| Platform | Launcher location and behavior |
| --- | --- |
| macOS | `/Applications/Antigravity (CDP).app`, with `~/Applications/` as a fallback. The dialog defaults to **Cancel**. After confirmation, the launcher waits up to 15 seconds for the previous instance to exit. To pin it, drag the generated app from Finder to the Dock. |
| Windows | Desktop and Start Menu shortcuts point directly to `Antigravity.exe` with the debugging flag. The launcher supports OneDrive desktops. Pin the generated shortcut to the taskbar. |
| Ubuntu / Linux | `~/.local/share/applications/antigravity-cdp.desktop`, `~/.local/bin/antigravity-cdp` and an SVG icon. The launcher checks for existing instances, including Snap and AppImage. |

Removing a launcher leaves the current process running. To stop exposing the debugging port, save your work, quit the App yourself and reopen it from the regular icon. Disabling the overlays alone does not close the host’s debugging port.

## Manual launch and recheck

Always **quit Antigravity App completely first** (never kill an active session from an AI agent):
- **macOS (`Cmd+Q`, wait ~5s for background `language_server` teardown):**
  ```bash
  while pgrep -f '^/Applications/Antigravity\.app/Contents/MacOS/Antigravity($| )' >/dev/null; do sleep 0.5; done; open -a "/Applications/Antigravity.app" --args --remote-debugging-port=0
  ```
- **Windows (PowerShell):**
  ```powershell
  & "$env:LOCALAPPDATA\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=0
  ```
- **Windows (CMD / Shortcut target):**
  ```cmd
  "%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe" --remote-debugging-port=0
  ```
- **Linux:**
  ```bash
  antigravity --remote-debugging-port=0
  ```
Then open **Settings → Overlays & CDP** and click **Recheck CDP**.

## Read and compare the overlays

Click the **ring** beside the chat input for usage details. In the **top-right bar**, click the speed reading or open **Quota → Speed**. In a narrow window use **··· (More telemetry) → Speed**. Clicks still work with hover tips off. The panel HUD’s **Speed** button opens **Requests**, not the floating Speed view.

Compare the same chat or Swarm member after the same refresh. Check the model and whether context is measured against the compaction limit or the native window. A confirmed empty chat can show `0%`; `—` means no reading is available.

| Reading | What to compare |
| --- | --- |
| Speed | **Latest call** is one sample. **Chat weighted** and **Avg** use total output divided by total time across valid samples. Decode uses streaming time. End-to-end also includes time to first token (TTFT). A [suspected burst of buffered output](telemetry-and-pricing.md#speed) can have a valid end-to-end speed even when decode speed is unavailable. **Waiting for first token** and **Short sample** indicate insufficient timing data. |
| Cache | **Recent Cache Hit** normally describes the first model call of the latest turn. Below 10% counts as **Cold**. The average and HUD use the share of prompt tokens read from cache across measured calls in this chat. A cold start can coexist with a high average. If cache reads were not reported, the first call can still show `0%`; that alone does not prove a miss. |
| Quota | The bar follows your chosen **remaining** or **used** direction. The outer ring beside the input always shows **used** for the window with the least remaining across all pools. Optional amounts are estimates. |

For large Swarms, the overlays prioritize the current model, context, speed, TTFT, cache, usage, cost and active/total counts over member names and pool details. **Summary only** means details were omitted, not that activity stopped. Check **Quotas** for pool details and **Requests** for individual calls.

Use **Settings → Appearance & Language → [Palette](magpie-upgrade-v2/PALETTES.md#english) → Apply** to change colors. The default is **02 Pop** on **Light** unless you saved a preference. Theme is separate. **Overlays & CDP** controls size and high contrast.

### Show both quota periods in the App top bar

In **Settings → Overlays & CDP**, choose **App top bar period → 5h + week**. The default **Follow quota period** uses the existing global period. Under **App top bar pool**, keep **All pools** or select **Current session**, **Gemini** or **Premium (Claude / GPT)**. **Current session** follows the pool used by the selected conversation’s model.

The App and IDE share these choices when they use the same local data. If the IDE was in the background, bring it forward to see changes made in the App. The top bar reuses existing quota readings. Changing these preferences leaves CDP, the panel HUD and the IDE status bar unchanged.

With both periods and all pools selected, each period shows its own lowest remaining percentage. For example, `96% 5h | 83% wk` may come from Gemini and Premium respectively. Switching to **used** shows `4% 5h | 17% wk`. The top bar ring, alerts and any matching estimate follow the weekly reading in this example. Click the quota to check the sources and all available pools.

If only one period is available, the bar shows just that period. If the selected pool has no reading, it shows `—`. In a narrow window the bar may show only the period with less quota remaining. Click to see both available readings and any matching estimate.

## Multiple windows and connection limits

The monitor checks that a window belongs to the current Antigravity Hub session before connecting. It excludes Sidecar and DevTools windows and prefers an explicit launch port over stale launch information. Each window has separate, origin-bound permission to open the panel, refresh, pause or resume updates, and sync chat focus. Navigation, disconnection, disabling overlays or restarting revokes that permission. The overlays use Trusted Types-compatible Shadow DOM and a content hash identifies each build.

If the App stays in the macOS Dock with all windows closed, the monitor retries about every 2.5 seconds while waiting for a workspace window. With both switches off, the overlays stop checking for the host and making CDP connections. See [Telemetry and pricing](telemetry-and-pricing.md).

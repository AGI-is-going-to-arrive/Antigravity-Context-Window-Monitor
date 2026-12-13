# App overlays and the CDP launcher

[简体中文](zh/cdp-overlays.md) · [Home](../README.md)

In the **v2 candidate**, open **+** for the narrow panel (`AUX_PANE`) or **Plugins → Context Monitor** for the wide panel (`SIDEBAR`). Both panels and their native status strip (HUD) work without CDP. The two optional overlays appear in the **App workspace**, not inside the panel.

In **Settings → Overlays & CDP**, choose **Show a ring beside the input** or **Show the window bar and quota panel**, or both. Both are off by default. They require a local debugging port that other local programs may also access. No host binaries are modified.

## The panel works but the overlays are missing

1. Check the two switches and read the message above **Recheck CDP**. **CDP Inactive** alone does not identify the cause. **Installed** refers to the launcher, not the running App.
2. If no main window was found, open a workspace with a chat input, let it load and click **Recheck CDP**. This retries the selected overlays, not the ordinary panel refresh. It does not change switches, create a launcher or restart the App.
3. If the App started without CDP or the message says the previous connection is stale, reloading the plugin with **Off → On** cannot change how the App started. Save your work, quit the App yourself (`Cmd+Q` on macOS) and reopen it with the existing **Antigravity (CDP)** launcher. No need to recreate it. Once the workspace loads, recheck and look for the controls you enabled. Never force-quit an active chat.

## Create, locate or remove a launcher

Create or remove the persistent launcher from **Settings → Overlays & CDP** (**Create Persistent Launcher** / **Reveal in Finder / Explorer / Folder** / **Remove Launcher**) or via CLI:

```bash
node scripts/install-app-plugin.mjs --setup-cdp-launcher
node scripts/install-app-plugin.mjs --remove-cdp-launcher
node scripts/install-app-plugin.mjs --print-cdp-guide
```

| Platform | Generated Artifacts | Behavior & Safety Notes |
| --- | --- | --- |
| **macOS** | `/Applications/Antigravity (CDP).app` (falls back to `~/Applications/Antigravity (CDP).app`, cleaning up stale duplicates) | Native `CDP`-badged `.icns` icon, `LSUIElement=true`, foreground-activated confirmation dialog with **`Cancel` as the default button** (safe against accidental Enter), Automation TCC fallback alert, and a 15-second race-free teardown wait loop before passing `--remote-debugging-port=0`. **Dock pinning:** drag `Antigravity (CDP).app` from Finder onto the Dock — do **not** click *Options → Keep in Dock* on the running `Antigravity` icon. |
| **Windows** | OneDrive-aware Desktop & Start Menu direct `.lnk` shortcuts + `CDP`-badged `.ico` | Points directly to `Antigravity.exe --remote-debugging-port=0` with `WindowStyle=1` (native Pin to Taskbar, zero CMD flash); automatically cleans up legacy `launch-antigravity-cdp.cmd`. |
| **Linux** | `~/.local/share/applications/antigravity-cdp.desktop` + `~/.local/bin/antigravity-cdp` + `~/.local/share/icons/hicolor/scalable/apps/antigravity-cdp.svg` | Detects running standard, Snap, and AppImage Antigravity processes while excluding helpers/IDE, shows a non-killing conflict notice (`zenity` → `kdialog` → `notify-send` → `stderr`), sets `StartupWMClass=Antigravity`, escapes Freedesktop `Exec=`, and runs best-effort `update-desktop-database`. |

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
| Speed | **Latest call** is one sample. **Chat weighted** and **Avg** use total output divided by total time across valid samples. Decode uses streaming time; end-to-end also includes time to first token (TTFT). **Waiting for first token** and **Short sample** are not zero speed. |
| Cache | **Recent Cache Hit** normally describes the first model call of the latest turn. Below 10% counts as **Cold**. The average and HUD use the share of prompt tokens read from cache across measured calls in this chat. A cold start can coexist with a high average. If cache reads were not reported, the first call can still show `0%`; that alone does not prove a miss. |
| Quota | The bar follows your chosen window and direction. The outer ring shows **used** for the window with the least remaining across pools. **5-hour remaining** and **weekly used** need not add up to 100%. Optional dollar figures are estimates, not bills. |

For large Swarms, the overlays prioritize the current model, context, speed, TTFT, cache, usage, cost and active/total counts over member names and pool details. **Summary only** means details were omitted, not that activity stopped. Check **Quotas** for pool details and **Requests** for individual calls.

Use **Settings → Appearance & Language → [Palette](magpie-upgrade-v2/PALETTES.md#english) → Apply** to change colors. The default is **02 Pop** on **Light** unless you saved a preference. Theme is separate. **Overlays & CDP** controls size and high contrast.

## Multiple windows and connection limits

The monitor checks that a window belongs to the current Antigravity Hub session before connecting. It excludes Sidecar and DevTools windows and prefers an explicit launch port over stale launch information. Each window has separate, origin-bound permission to open the panel, refresh, pause or resume updates, and sync chat focus. Navigation, disconnection, disabling overlays or restarting revokes that permission. The overlays use Trusted Types-compatible Shadow DOM and a content hash identifies each build.

If the App stays in the macOS Dock with all windows closed, the monitor retries about every 2.5 seconds while waiting for a workspace window. With both switches off, the overlays stop checking for the host and making CDP connections. See [Telemetry and pricing](telemetry-and-pricing.md).

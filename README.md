# Antigravity Context Window Monitor

[简体中文](readme_CN.md) · [Install](#install) · [2.0.9 notes](docs/releases/2.0.9.md#english) · [Changelog](CHANGELOG.md) · [Agent guide](AGENTS.md) · [Gallery](#gallery)

See how much room is left in a conversation, find the requests behind a spike in usage and check when quota resets. This community plugin runs in Antigravity App and IDE on macOS, Windows and Linux, including Ubuntu. The optional `agy` status line reads the current CLI session.

<a id="gallery"></a>

![v2 Overview showing remaining context for Map search, requests by day and two model pools with 5-hour and weekly quotas](docs/images/en/v2-overview.png)

*Overview with sample data. The conversation has 339,968 tokens left before the auto-summary guide. The chart covers the last seven days.*

<details>
<summary>See how the Context tab breaks down this conversation</summary>

![Context tab with a ring chart and eight categories. Tools and results occupy the largest share at 28.9 percent.](docs/images/en/v2-context.png)

The breakdown includes the latest reply. The top meter counts the prompt, so the two totals can differ.

</details>

| Where you work | What to install | How to open it |
| --- | --- | --- |
| Antigravity App | Sidecar plugin | **+ → Context Monitor** for the side pane or **Plugins → Context Monitor** for the full dashboard |
| Antigravity IDE | VSIX extension | Click the status bar or press `Cmd+Alt+M` on macOS, `Ctrl+Alt+M` on Windows/Linux |
| `agy` terminal | [Optional status line](docs/telemetry-and-pricing.md#cli) bundled with the App plugin | Configure `statusLine` with the absolute script path |

## Install

**Before upgrading, even for a patch**, save your work and keep the previous verified packages. [Back up the state file and all history shards together](docs/architecture.md#backup) while neither host is writing, or take a point-in-time snapshot. If App and IDE share data, upgrade both. A rollback needs the matching packages and backup.

**If activity fails verification**, new events can be lost on reload. Invalid v1 history can block all monitor writes without a verified v2 generation. With one, unrelated saves may continue. [Keep the original files and recover from a compatible backup](docs/architecture.md#backup).

### App

- **App 2.0.9** — use the [one-command installer](AGENTS.md#bootstrap) only when it targets `2.0.9` and the `v2.0.9` tag and assets are available in [GitHub Releases](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases). The installer verifies the App ZIP against `SHA256SUMS.txt`.
- **Local source** — use the [local build steps](AGENTS.md#local). Unpinned `--upgrade` selects a published release, which may differ from your local source.
- **With an agent**, ask “Read `AGENTS.md` in `https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor` and install or upgrade Antigravity Context Monitor for my Antigravity App.”

From a trusted source directory, run `node scripts/install-app-plugin.mjs --status --json` before and after installation. Check that the plugin is enabled, the Sidecar is active and healthy, and the running version and build ID match the installed package. If a reload is needed, toggle **Off → On** in **Customizations → Installed → Antigravity Context Monitor** and recheck. Leave the host running.

### IDE

For 2.0.9, [verify and install the VSIX](AGENTS.md#ide) from the matching GitHub release. Check the version before installing from [Open VSX](https://open-vsx.org/extension/AGI-is-going-to-arrive/antigravity-context-monitor). Save your work, run **Developer: Reload Window**, then check **ⓘ About**. Refresh with `Cmd+Alt+Shift+R` or `Ctrl+Alt+Shift+R`.

Both App panels and the native status strip work without CDP. The [optional App overlays](docs/cdp-overlays.md) require a local debugging port and are off by default.

## What changed in 2.0.9

- **Large histories.** App and IDE prepare and check large saves in smaller batches so panel requests can run in between. Both hosts still verify the full chain of save receipts. The v2 file format is unchanged.
- **App refreshes.** The side pane and full dashboard now request one copy of each tab’s content. Older clients can still request the original response with its extra tab names.

## Explore the dashboard

1. **Check the current window.** In **Overview**, choose a conversation or pin the main one while inspecting a Swarm member. **Back to Main** restores the main view. In **Context**, select a history point and open **View request**. The map and grid describe the current composition.
2. **Trace usage.** Expand **Models, sessions and cost**. Select a bar or model to narrow the period or model. Select the session count to open matching **Sessions**. Select the cost to see **Requests** for that period, including unpriced calls.
3. **Find older requests.** In a bound local panel, use **Requests → More filters → Source → Local history**. Records can span accounts on this machine. To include undated calls, clear date and time filters and select **All time**. Export waits for history verification.
4. **Compare cost and quota.** **Usage & Cost** has a separate daily ledger. **Quotas** shows the available reset windows. A trailing `+` marks a partial API estimate. [Learn how to compare the numbers](docs/telemetry-and-pricing.md).
5. **Set your colors.** In **Settings → Appearance & Language**, preview one of [36 palettes](docs/magpie-upgrade-v2/PALETTES.md#english) or edit your own. Theme is separate. New panels start on **Light** with **02 Pop**. Saved choices persist.

**Before sharing**, use the shield to mask session titles, project names and private model aliases in pricing. Check exports separately. Keep monitor data and backups private.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| App panel missing after an upgrade | Compare installed and running `buildId`. Verify `processActive` and `healthResponsive` even if `reloadRequired` is false. Follow the [reload steps](AGENTS.md#english). |
| An App upgrade timed out | Run `node scripts/install-app-plugin.mjs --status --json` before retrying. The install may have finished after the panel stopped waiting. If file verification failed, stop and check the release and its checksum manifest. |
| App says the version is already installed | The updater keeps an equal or newer version on disk. Toggle the plugin off and on, then check **ⓘ About**. |
| IDE shortcut does nothing | Move focus out of the terminal and run **Show Context Window Details** from the command palette. |
| Empty table or missing cost | Clear filters, refresh and check history status. Missing timestamps or rates can [limit what appears](docs/telemetry-and-pricing.md). |
| Unexpected disk writes | Check which build is running. A migration, new requests and quota changes can still write data. See [storage behavior](docs/architecture.md#backup) before changing files. |

## Guides and license

[Product](PRODUCT.md) · [Architecture and backups](docs/architecture.md) · [Design](DESIGN.md) · [Metrics and CLI](docs/telemetry-and-pricing.md) · [CDP](docs/cdp-overlays.md) · [MIT license](LICENSE)

[Earlier screenshots](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/tree/cd6ddbd82917ef1e9215b3db72b0b6d508e65919/docs/images/en) · [1.18.1 walkthrough](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/releases/download/v1.18.1/acm-promo-07-sticker-en.mp4) · [Video credits](docs/video-credits.md)

## Acknowledgments

Thanks to [@DepravityDemo](https://github.com/DepravityDemo) for measuring pauses during large saves and duplicate tab content in App snapshots, and for contributing fixes and tests in [#111](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/111).

Thanks to [@DepravityDemo](https://github.com/DepravityDemo) for tracing App update failures and improving packaging ([#109](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/109)), and for measuring and reducing delays when saving large histories ([#110](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/110)).

Thanks to [@zgat](https://github.com/zgat) for measuring repeated disk writes and contributing improvements and regression tests in [#108](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/108).

Thanks to [@DepravityDemo](https://github.com/DepravityDemo) for investigating App context loss ([#105](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/105)), privacy masking and scrolling delays ([#106](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/106)) and misleading speed readings ([#107](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/107)), and for contributing fixes and tests.

Thanks to [@DepravityDemo](https://github.com/DepravityDemo) for contributing the long conversation fix ([#103](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/103)) and the App panel refresh fix ([#104](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/104)), along with regression tests for both.

Thanks to [@gitstq](https://github.com/gitstq) for reporting the missing IDE command ([#100](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/100)) and proposing a startup fix ([#101](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/101)). Thanks to [@Slandes-Z](https://github.com/Slandes-Z) for the performance proposals and the legacy error marker fix ([#99](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/99)).

Thanks to [@Slandes-Z](https://github.com/Slandes-Z) for the snapshot timeout fix ([#97](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/97)) and for reducing repeated work in polling and usage reconciliation ([#98](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/98)).

Thank you to @uzengo91 for the reproducible state-write measurements ([#94](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/94)), @bill-rocket for tracing repeated SQLite copies ([#95](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/95)) and @zgat for the macOS measurements, copy-on-write proposal and history filtering cases ([PR #96](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/96)).

Thank you to @gitstq for the Global Rules editor and four-path detection ([PR #78](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/78), [PR #85](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/85)), @GHTGXL for large-session and Windows upgrade diagnostics ([Issue #79](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/79)), @orangeezhu for Recent Activity tail recovery ([Issue #86](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/issues/86), [PR #87](https://github.com/AGI-is-going-to-arrive/Antigravity-Context-Window-Monitor/pull/87)), and the [LINUX DO community](https://linux.do/).

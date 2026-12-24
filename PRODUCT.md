# Product

<!-- impeccable:product-schema 1 -->

[简体中文](docs/zh/product.md) · [Home](README.md) · [Design](DESIGN.md) · [Architecture](docs/architecture.md)

## Platform

web

The same dashboard runs in Antigravity App Sidecar panels and the IDE Webview. The App bundles an optional `agy` terminal status line. The standalone programming SDK has no monitor panel.

## Users

Developers working in one chat or coordinating several agents need to see the current conversation, remaining headroom and quota while they code. They sometimes need to explain an unexpected change in usage. The dashboard must support quick checks in a narrow pane and longer investigations in a wide view.

## Product purpose

Help a user trace a reading back to its session, period, source and measurement. Keep the selected conversation stable while other workers run. Make missing measurements, estimates and partial totals visible.

| Tab | Primary task | Details |
| --- | --- | --- |
| Overview | Check the current window and recorded usage | Pin the main chat, inspect a worker, return with **Back to Main**, or open matching sessions and requests for the period. |
| Requests | Find expensive or slow calls | Combine source, date, outcome, model, project and session filters. Inspect tokens, cache, timing and pricing. Compare and export speeds using the [selected timing mode](docs/telemetry-and-pricing.md#speed). |
| Sessions | Find a conversation | Search by title, project or model. Compare the current selection with the whole session. Open an individual request and return to the list. |
| Context | Check remaining capacity | Compare the selected limit and the model window. Open historical request estimates separately from the current ring, map or grid. |
| Usage & Cost | Review the daily ledger | Compare App, IDE and CLI activity, workspace totals and API estimates. Set currency or custom rates, then export a selected range. |
| Quotas | Plan around reset windows | Check reported model pools, used or remaining percentages and reset times. Inspect estimate coverage or calibrate with `agy usage` where available. |
| Settings | Manage display, updates and local data | Choose language, themes, palettes and hover help. Configure optional surfaces. Verify the selected Global Rules path before editing. |

Topbar **ⓘ About** shows version and project information. The IDE adds a native status item and hover details. The App’s narrow and wide panels can pause automatic updates independently. Optional CDP overlays only apply to the App.

A verified App workspace panel can follow a selected conversation without a host focus signal. Opening a second panel preserves explicit host focus. A missing or mismatched reading stays unavailable.

An idle App panel can refresh less often. Clicking, scrolling, pressing a key or refocusing a visible, verified panel restores its normal cadence unless polling is paused or backing off after an error. Both hosts can show the latest steps of a long conversation even when earlier steps are unavailable.

Under **Settings → Overlays & CDP**, either host can configure the [App top bar](docs/cdp-overlays.md#show-both-quota-periods-in-the-app-top-bar) to show both quota periods or track one pool. These choices leave the panel HUD and IDE status bar unchanged.

## Scope and privacy

App and IDE discover their own backends. Sharing a local state file and its shards lets them reuse settings and recorded data. History can span accounts. The latest request, current session, Swarm total and daily ledger can cover different calls. [Reading the numbers](docs/telemetry-and-pricing.md) explains the distinctions.

Bound local panels can display cleaned titles and project names by default. Users can switch to aliases with the shield while keeping account and path masking on. Standalone views remain strict. A user decides when to edit rules, share exports or enable optional overlays.

## Accessibility and language

Support English, Simplified Chinese and bilingual display. New panels open with **02 Pop** on **Light**, unless a saved choice or system high contrast applies. Provide visible focus and keyboard access to tabs, details and on-demand help. Honor reduced motion. [Palette guide](docs/magpie-upgrade-v2/PALETTES.md#english)

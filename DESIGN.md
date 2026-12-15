---
name: Antigravity Context Window Monitor
description: Layout B, 02 Pop on Light by default, Dark, Paper and Ink, high contrast and optional chart patterns. Local CJK and Latin type, tabular numerals, Plain and Technical wording.
colors:
  sanrok-paper-canvas: "#EDEAE4"
  sanrok-paper-surface: "#EAE7E0"
  sanrok-ink-canvas: "#1F2829"
  neon-light-bg: "#FFFFFF"
  neon-light-paper: "#FFFFFF"
  neon-light-pane: "#F4F4F4"
  neon-light-ink: "#191A1C"
  neon-light-sub: "#45474A"
  neon-light-muted: "#62656A"
  neon-light-line: "#D6D6D6"
  neon-light-track: "#E8E8E8"
  neon-light-accent: "#456300"
  neon-light-soft: "#F2FDC8"
  neon-light-highlight: "#456300"
  neon-light-meter: "#E51986"
  neon-light-short: "#0090B6"
  neon-light-week: "#6D9100"
  neon-light-bar: "#204BFF"
  neon-light-selected: "#E51986"
  neon-light-focus: "#28292C"
  neon-light-ok: "#237245"
  neon-light-retry: "#875600"
  neon-light-fail: "#B5223D"
  neon-light-c0: "#F0F0F0"
  neon-light-c1: "#E51986"
  neon-light-c2: "#007B9C"
  neon-light-c3: "#5C7A00"
  neon-light-c4: "#204BFF"
  neon-light-c5: "#BB5400"
  neon-light-c6: "#00825E"
  neon-light-stripe: "#6C6E71"
  neon-light-warning: "#9D5700"
  neon-light-critical: "#C51229"
  neon-light-unknown: "#63656B"
  neon-dark-bg: "#141516"
  neon-dark-paper: "#1C1D1F"
  neon-dark-pane: "#262628"
  neon-dark-ink: "#F6F6F6"
  neon-dark-sub: "#D2D4D6"
  neon-dark-muted: "#B1B4BA"
  neon-dark-line: "#4C4C4E"
  neon-dark-track: "#3D3E3F"
  neon-dark-accent: "#D2FF51"
  neon-dark-soft: "#39421E"
  neon-dark-highlight: "#D2FF51"
  neon-dark-meter: "#FF72BC"
  neon-dark-short: "#28D5FE"
  neon-dark-week: "#C1F629"
  neon-dark-bar: "#769CFF"
  neon-dark-selected: "#FF72BC"
  neon-dark-focus: "#F9F9F9"
  neon-dark-ok: "#88DBA8"
  neon-dark-retry: "#FFD071"
  neon-dark-fail: "#FF92A0"
  neon-dark-c0: "#333436"
  neon-dark-c1: "#FF72BC"
  neon-dark-c2: "#28D5FE"
  neon-dark-c3: "#C1F629"
  neon-dark-c4: "#769CFF"
  neon-dark-c5: "#FF932D"
  neon-dark-c6: "#46E6A0"
  neon-dark-stripe: "#A3A6AA"
  neon-dark-warning: "#FFC14F"
  neon-dark-critical: "#FF848A"
  neon-dark-unknown: "#AEAFB5"
  light-ink-muted: "#5C5F64"
typography:
  display:
    fontFamily: 'ui-rounded, "SF Pro Rounded", "Avenir Next", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", sans-serif'
    fontSize: "1.5rem"
    fontWeight: 550
    lineHeight: 1.24
    letterSpacing: "-0.02em"
  metric-hero:
    fontFamily: 'ui-rounded, "SF Pro Rounded", "Avenir Next", -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "clamp(32px, 4.5cqi, 48px)"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-0.03em"
    fontFeature: '"tnum" 1, "lnum" 1'
  headline:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.012em"
  title:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.38
    letterSpacing: "-0.008em"
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.54
    letterSpacing: "0em"
  label:
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.01em"
  mono:
    fontFamily: 'ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace'
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0em"
rounded:
  xs: "4px"
  sm: "8px"
  md: "10px"
  lg: "12px"
  pill: "9999px"
spacing:
  1: "4px"
  2: "8px"
  3: "12px"
  4: "16px"
  5: "20px"
  6: "24px"
  8: "32px"
components:
  button-primary-light:
    backgroundColor: "{colors.neon-light-accent}"
    textColor: "{colors.neon-light-paper}"
    rounded: "{rounded.sm}"
    padding: "6px 14px"
    height: "32px"
  button-primary-dark:
    backgroundColor: "{colors.neon-dark-accent}"
    textColor: "{colors.neon-dark-bg}"
    rounded: "{rounded.sm}"
    padding: "6px 14px"
    height: "32px"
  button-secondary-light:
    backgroundColor: "{colors.neon-light-paper}"
    textColor: "{colors.neon-light-ink}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
    height: "32px"
  button-secondary-dark:
    backgroundColor: "{colors.neon-dark-paper}"
    textColor: "{colors.neon-dark-ink}"
    rounded: "{rounded.sm}"
    padding: "6px 12px"
    height: "32px"
  card-light:
    backgroundColor: "{colors.neon-light-paper}"
    textColor: "{colors.neon-light-ink}"
    rounded: "{rounded.md}"
    padding: "16px 18px"
  card-dark:
    backgroundColor: "{colors.neon-dark-paper}"
    textColor: "{colors.neon-dark-ink}"
    rounded: "{rounded.md}"
    padding: "16px 18px"
  input-light:
    backgroundColor: "{colors.neon-light-paper}"
    textColor: "{colors.neon-light-ink}"
    rounded: "{rounded.sm}"
    padding: "6px 10px"
    height: "32px"
  input-dark:
    backgroundColor: "{colors.neon-dark-pane}"
    textColor: "{colors.neon-dark-ink}"
    rounded: "{rounded.sm}"
    padding: "6px 10px"
    height: "32px"
  segmented-track-light:
    backgroundColor: "{colors.neon-light-pane}"
    textColor: "{colors.light-ink-muted}"
    rounded: "{rounded.sm}"
    padding: "2px"
  segmented-track-dark:
    backgroundColor: "{colors.neon-dark-pane}"
    textColor: "{colors.neon-dark-muted}"
    rounded: "{rounded.sm}"
    padding: "2px"
---

# Design system

[简体中文](docs/zh/design.md) · [Product](PRODUCT.md) · [Palette guide](docs/magpie-upgrade-v2/PALETTES.md#english)

## Overview

App and IDE share a dashboard. Put the current reading beside its subject, unit and limit or time range. Keep the main answer and recovery action visible without hover. Let users expand secondary charts, diagnostic evidence and settings in place.

Distinguish **measured zero**, **no matches**, **pending verification** and **unavailable**. A partial cost carries a trailing `+` or an explicit label. An unavailable metric must not inherit the previous conversation’s value.

## Colors

The [palette catalog](src/core/palette-profile.ts) defaults to **02 Pop** on **Light**. The [resolver](src/core/palette-resolver.ts) applies the chosen palette over the **35 Neon** base described by the `neon-*` reference tokens in the front matter. The theme controls light and dark variants. Paper and Ink keep their own background treatment. Host high contrast and forced colors take priority.

| Role | 02 Pop on Light | CSS |
| --- | --- | --- |
| Page and cards | `#FFFFFF` | `--ed-bg`, `--ed-surface` |
| Main reading | `#191A1C` | `--ed-highlight` |
| Context and 5-hour quota | `#0090B5` | `--ed-meter`, `--ed-short` |
| Weekly quota | `#D93380` | `--ed-week` |
| Trend columns | `#B17B00` | `--ed-bar` |

Use the semantic roles even where two colors match. Pair warnings with words or symbols. Give every series a name and value. Offer patterns as an additional cue. Aim for at least 4.5:1 contrast for body text and 3:1 for meaningful control outlines and graphics.

## Typography

Use local UI fonts with appropriate CJK fallbacks. Use tabular numbers for changing values and monospace for technical identifiers. Let units and secondary language labels recede while keeping their contrast legible. In a narrow pane, the primary language can take priority without discarding the bilingual preference. Keep accessible names meaningful in all three language modes.

## Layout

- Put the current conversation and primary metrics near the top of Overview. Keep the request list reachable in short windows. Collapse secondary analytics first. A wide panel can show more comparisons at once.
- Use thin borders and spacing for related content. Reserve shadows for floating tips, popovers and active controls. Keep meters bounded at their edges and show the true percentage in text when over capacity.
- Keep selections and scroll position stable across refreshes. Preserve distinct identities for sessions or projects with identical display names. A historical context point should return to the same request when still available.

## Interaction

Provide keyboard access, visible focus and an escape path from details. Restore focus to the trigger when it still exists. Disabling automatic hover tips must leave on-demand help available. Honor `prefers-reduced-motion`.

Inspect narrow and wide panels in English, Chinese and bilingual modes, with light, dark and high contrast themes. Check empty, partial, overflow and error states alongside populated data. The [verification checklist](docs/qa/verification.md) separates fixture tests from host checks.

See [shared panel styles](src/webview-editorial-styles.ts), [palette styles](src/webview-palette-styles.ts) and [App theme integration](src/app/theme-adapter.ts).

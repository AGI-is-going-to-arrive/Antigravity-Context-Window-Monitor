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

# Design System: Antigravity Context Window Monitor

## Overview

**v2.0 candidate design targets.** Use the [current usage and acceptance guide](docs/magpie-upgrade-v2/USAGE-REDESIGN.md) with the rendered App Sidecar and IDE Webview. The old Magpie 0.1.5853 plan and static prototypes predate the 0.1.6250 observations. The colors and dimensions below are design targets. Record verification separately.

**Layout B · 02 Pop (白底彩色).** In the IDE Webview and App Sidecar, lead with the answer to the current question. Pair the largest figure with its unit, subject and time range or limit. Use space and thin rules to divide related rows. Keep the most useful detail one click, tap or key activation away. Let tables, settings and diagnostics expand in place. The seven tabs and three non-modal drawers keep their existing routes.

This is an **Operate-mode** instrument. Keep status, scope and recovery visible without hover. Separate a confirmed zero, no matches, pending verification and an unavailable reading. Show the next useful action beside the explanation. Preserve selectable text, accessible names and focus in the narrow pane.

**Visual patterns to avoid**
- Keep warm editorial tones confined to Paper and Ink. Keep Light and Dark neutral behind the colored data.
- Giant heavy bold `Georgia` headings that trigger jagged **Songti SC / SimSun** CJK fallback and overpower telemetry numbers.
- Muddy brown/sienna progress bars, toggles, and active controls (`#8C4A1F`, `#D6986A`).
- Cluttered, equal-weight `English / 中文` bilingual strings with shouting bold slashes, redundant repeated brand names, or literal machine-translated Chinese labels for `tokens`.
- Avoid walls of equally weighted cards, nested panels and decorative stripes. Keep headings close to their content and give adjacent sections room.

**Key Characteristics:**
- Studio-neutral 4-tier surface hierarchy (`Canvas → Surface → Well → Floating Overlay`) harmonizing cleanly with VS Code / Antigravity Light, Dark, and High-Contrast chrome.
- Use the active palette’s reading, action, context and quota roles. Label each series, even when the colors match. Pair alerts with words or symbols.
- Zero-Songti CJK/Latin font engineering with structured bilingual subordination that preserves exact DOM `textContent` and accessibility names.
- Tactile, brisk micro-interactions (`150–240ms`), universal keyboard focus rings, strict `prefers-reduced-motion` support, and zero horizontal overflow from `320px` to `1440px`.

---

## Colors

The [palette catalogue](src/core/palette-profile.ts) defaults to **02 Pop**. In Light it uses white (`#FFFFFF`), dark readings (`#191A1C`), cyan context and five-hour quota (`#0090B5`), pink weekly quota (`#D93380`) and gold trend columns (`#B17B00`). The [resolver](src/core/palette-resolver.ts) applies the selected palette over the calibrated **35 Neon** base. The `neon-*` tokens and tables below document that base, not the first-run selection. Use roles even where two values match.

### Primary (Interactive Accent)

| Role | CSS | Light | Dark |
| --- | --- | --- | --- |
| Primary action, link | `--ed-accent` | `#456300` | `#D2FF51` |
| Main reading | `--ed-highlight` | `#456300` | `#D2FF51` |
| Active background | `--ed-soft` | `#F2FDC8` | `#39421E` |
| Keyboard focus | `--ed-focus` | `#28292C` | `#F9F9F9` |
| Text on a primary button | `--ed-accent-ink` via `--ed-cta-ink` | `#FFFFFF` | `#141516` |

### Semantic Status & Data Series

| Role | CSS | Light | Dark |
| --- | --- | --- | --- |
| Normal context use | `--ed-meter` | `#E51986` | `#FF72BC` |
| Five-hour quota | `--ed-short` | `#0090B6` | `#28D5FE` |
| Weekly quota | `--ed-week` | `#6D9100` | `#C1F629` |
| Trend column | `--ed-bar` | `#204BFF` | `#769CFF` |
| Selected data point | `--ed-selected` | `#E51986` | `#FF72BC` |
| Unclassified amount, hatch | `--ed-other`, `--ed-stripe` | `#F0F0F0`, `#6C6E71` | `#333436`, `#A3A6AA` |
| Unknown reading | `--ed-unknown` | `#63656B` | `#AEAFB5` |
| Success, retry, failure text | `--ed-ok`, `--ed-retry`, `--ed-fail` | `#237245`, `#875600`, `#B5223D` | `#88DBA8`, `#FFD071`, `#FF92A0` |
| Warning and critical text | `--ed-warn-text`, `--ed-danger-text` | `#875600`, `#B5223D` | `#FFD071`, `#FF92A0` |
| Warning and critical marks | `--ed-warn`, `--ed-danger` | `#9D5700`, `#C51229` | `#FFC14F`, `#FF848A` |

[`contextCategory`](src/webview-context-tab.ts) maps the reported keys `rules_skills`, `tools`, `system`, `assistant_thinking`, `subagents` and `plugins_mcp` to `--c1` through `--c6` in order. User content uses `--c7` and media uses `--c9`. The standard palette derives `c7`, `c8` and `c9` from `stripe`, `fail` and `retry`. Keep the category list and graphic in sync. Give unclassified tokens a permanent hatch and a count. Unused capacity and missing evidence have separate meanings.

The cost chart aliases `--ed-chart-input`, `--ed-chart-output`, `--ed-chart-cache` and `--ed-chart-thinking` resolve to `--c1`, `--c5`, `--c2` and `--c7`. Always keep a text key close to the chart.

### Neutral Surfaces & Ink

| Role | CSS | Light | Dark |
| --- | --- | --- | --- |
| Page | `--ed-bg` | `#FFFFFF` | `#141516` |
| Content and overlays | `--ed-surface` | `#FFFFFF` | `#1C1D1F` |
| Recessed controls | `--ed-surface-well` | `#F4F4F4` | `#262628` |
| Unfilled meter | `--ed-track` | `#E8E8E8` | `#3D3E3F` |
| Section rule | `--ed-border` | `#D6D6D6` | `#4C4C4E` |
| Control boundary | `--ed-control-border` | `#6C6E71` | `#A3A6AA` |
| Primary text | `--ed-ink` | `#191A1C` | `#F6F6F6` |
| Secondary text | `--ed-ink-secondary` | `#45474A` | `#D2D4D6` |
| Muted labels | `--ed-ink-muted` | `#5C5F64` | `#B1B4BA` |

The base `muted` swatch is `#62656A` in Light. `standardPalette` keeps it for `--ed-ink-faint` and darkens muted labels on tinted wells. Use the derived text role there.

#### High-Contrast Themes (`vscode-high-contrast` & `vscode-high-contrast-light`)

Host high contrast takes precedence over a fixed choice or an automatic pair. `resolveThemeTokenPalette` applies 15 overrides to the 42-slot palette, retaining the optional chart series. Keep outlines, hatching, readable numbers and keyboard focus visible when fills are suppressed. Check contrast on the actual surface. Targets include WCAG 2.1 AA, high-contrast borders ≥ 7.45:1 and high-contrast text ≥ 7.50:1.

### Concrete CSS Custom Property Contract (`src/webview-editorial-styles.ts`)

- `resolveEffectiveThemeId` selects the effective theme. `paletteToCssVariablesMap` exposes the base tokens. `renderPaletteTokenCssLines` adds the reading, meter, focus, series and state roles above. `getEditorialStyles()` supplies derived aliases for existing controls.
- `renderPanelPalette` uses `data-acm-theme` with a `data-theme` fallback, `data-theme-mode`, `data-auto-theme-pair` and host theme selectors. Match the effective ground when applying `data-a11y-pattern`. Use the shared palette for literal colors in standalone SVGs.
- Keep `--ed-surface-hover`, `--ed-surface-overlay`, `--ed-border-strong` and the existing `--ed-*-soft`, `--ed-*-tint` and `--ed-*-border` aliases derived from the active theme. Use `--ed-highlight` for foreground figures and `--ed-soft` for active backgrounds.

### Named Rules
**Theme pairs.** Follow Antigravity defaults to Light / Dark. Paper (`宣纸 #EDEAE4 / #EAE7E0`) and Ink (`松烟 #1F2829`) form an alternate, flat pair. All four can be fixed individually. Preserve the saved selection through high contrast. Use `[data-polarity-switching="1"]` for an instant change between light and dark grounds and respect reduced motion during the same-polarity `260ms` transition.

**Patterns.** Preserve the 12 opaque `acm-pat-*` SVG patterns in `src/core/svg-print-patterns.ts`. Pattern mode can change series colors on each ground. Check the ring, map, 400 cells, heatmap, request and quota graphics and standalone SVGs. Target ≥ 3.00:1 contrast for marks and ≥ 3.41:1 for active series. Keep the unclassified hatch even with optional patterns off.

**Thresholds.** In the panel, normal readings keep their data color. Warning and critical states take precedence and include a text cue. Use the source value before rounding and keep unknown readings unfilled. See [context pressure](src/core/context-display.ts) and [quota display](src/webview-profile-tab.ts) for the two independent scales.

---

## Typography

**Display and numbers.** `--ed-display-latin` resolves to `--ed-numbers`, with `ui-rounded`, "SF Pro Rounded", "Avenir Next" and finally `--ed-sans`.
**UI & CJK Sans Font:** `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Noto Sans CJK SC", system-ui, sans-serif`.
**Mono / Code Font:** `var(--vscode-editor-font-family, ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace)`.

Use local fonts, tabular lining numerals and a readable CJK fallback. The subject, unit and comparison basis should remain legible beside the main reading.

### Hierarchy (responsive panel scale)
- **Primary reading.** Use `--ed-numbers` and `--ed-highlight`. The Context figure (`.cx-remaining strong`) uses `clamp(32px, 4.5cqi, 48px)` at weight 650. Keep the unit visible. Supporting totals take less space.
- **Page Title / Display** (`550` EN / `600` ZH, `1.5rem` / `24px`, line-height `1.24`, tracking `-0.02em`): Top-of-pane page titles only (`.overview-header h2`, `.ed-pane-title`, `.about-hero-title`, `.profile-identity h2`). Compact (`1.3rem`) at `≤ 640px`.
- **Section Headline** (`600`, `0.9375rem` / `15px`, line-height `1.35`, tracking `-0.012em`, `--ed-sans`): Card and ledger section titles (`.card h2`, `.act-section-title`, `.stg-header h2`, `.about-section-title`, `.overview-section-heading`).
- **Card / Row Title** (`600`, `0.875rem` / `14px`, line-height `1.38`, tracking `-0.008em`, `--ed-sans`): Model names, session titles, workspace group headings, profile subsections.
- **Body** (`400`, `0.8125rem` / `13px`, line-height `1.54`, `--ed-sans`): Descriptions, ledger rows, settings explanations. Prose measure capped at `65–72ch`.
- **Label / Metadata** (`500`, `0.75rem` / `12px`, line-height `1.4`, `--ed-sans`): Metric labels, timestamps, reset schedules, table captions. Never use ALL-CAPS micro-text below `11px`.
- **Micro Badge / Code** (`500–600`, `0.6875rem–0.75rem` / `11–12px`, `--ed-sans` for status pills / `--ed-mono` strictly for IDs, paths, and token examples).

### Bilingual Subordination & Language-Scoped Typography

Use `body[data-lang]` (`zh`, `en` or `both`) alongside `html[lang]` in the shared [panel document](src/webview-document.ts).

1. **Structured Bilingual HTML Helper (`tBiHtml(en, zh)` in `src/i18n.ts`):**
   - Keep `tBi(en, zh)` unchanged for plain-text contexts (`aria-label`, `title`, `placeholder`, `<option>`, VS Code status bar & Markdown tooltips, `panel.title`).
   - Add `tBiHtml(en, zh)` for visible HTML headings, tabs, buttons, labels, and copy:
     - In `zh` mode: returns `esc(zh)`.
     - In `en` mode: returns `esc(en)`.
     - In `both` mode: if `en === zh`, returns `esc(en)` (zero duplication); otherwise returns:
       ```html
       <span class="bi-en">Context &amp; quota</span><span class="bi-sep"> / </span><span class="bi-zh">上下文与配额</span>
       ```
   - **Critical Accessibility & Test Preservation:** Because the DOM text nodes remain `"Context & quota"` + `" / "` + `"上下文与配额"`, computed `element.textContent` and screen-reader / `agent-desktop` accessibility names remain identical to `"Context & quota / 上下文与配额"`.
   - **Visual Subordination CSS:**
     ```css
     .bi-sep {
       font-family: var(--ed-sans);
       font-weight: 400;
       font-size: 0.78em;
       color: var(--ed-ink-muted);
       opacity: 0.55;
       margin-inline: 0.05em;
     }
     .bi-zh {
       font-family: var(--ed-sans-cjk);
       font-weight: 450;
       font-size: 0.86em;
       color: var(--ed-ink-secondary);
       letter-spacing: 0;
     }
     /* Use the local display stack for Latin titles and the CJK sans stack for Chinese */
     body[data-lang="en"] :is(.overview-header h2, .ed-pane-title, .about-hero-title, .profile-identity h2),
     body[data-lang="both"] :is(.overview-header h2, .ed-pane-title, .about-hero-title, .profile-identity h2) .bi-en {
       font-family: var(--ed-display-latin);
       font-weight: 550;
       letter-spacing: -0.02em;
     }
     body[data-lang="both"] :is(.overview-header h2, .ed-pane-title, .about-hero-title, .profile-identity h2) .bi-zh {
       font-size: 0.70em;
       font-weight: 500;
       color: var(--ed-ink-secondary);
     }
     /* Compact tabs & buttons: keep secondary language subtle so 7 tabs stay scannable */
     .tab-btn .bi-zh,
     .ses-filter-btn .bi-zh,
     .cal-summary-btn .bi-zh {
       font-size: 0.88em;
       font-weight: 450;
       color: var(--ed-ink-muted);
     }
     .tab-btn.active .bi-zh { color: var(--ed-ink-secondary); }
     .prc-btn-primary .bi-sep,
     .prc-btn-primary .bi-zh { color: inherit; opacity: 0.82; }
     ```
2. **Mandatory Idiomatic Copy Cleanups:**
   - In plain Chinese use 词元 for tokens, 等待首次输出 for time to first output and 自动整理前 for the compaction basis. Technical labels include Token, TTFT and 压缩上限. Keep units and denominators visible in both registers.
   - Render the topbar brand once or subordinate the translation. Retain its accessible name.
   - End-of-content sentinel (`.eoc-sentinel-text`): render clean `tBiHtml('End of content', '已到底')` with horizontal hairline rules drawn purely via `::before` / `::after` — remove literal `—` dashes inside the string so bilingual mode never prints `— End of content — / — 已到底 —`.

### Named Rules
**CJK fallback.** End the local display stack with `var(--ed-sans)` so Chinese text uses the same sans-serif fallback as the interface.

**Bilingual hierarchy.** In a bilingual label, keep the primary language at full scale and reduce the separator and secondary text. On narrow panels, preserve the saved bilingual preference when showing one language.

**The Quiet Title, Loud Telemetry Rule.** Never use kickers/eyebrows above headings, never add decorative section numbers (`01 / 02`), and never set UI labels, buttons, tabs, badges, or numeric data in a display serif. Let the live metrics dominate visual hierarchy.

---

## Layout

- **Reading width.** Keep the main column fluid. Reserve room for the values, truncate labels within their own cells and give overflow controls to the chart or table that needs them.
- **Spacing.** Keep related labels and controls close. Use `--ed-column` (1072px maximum), `--ed-gutter` (`clamp(12px, 4vw, 48px)`), `--ed-gap` and `--ed-pad` for the main column. Separate groups with whitespace and fine rules.
- **Navigation.** Keep account controls, language, the privacy shield, pause, refresh and About reachable. Place session selection and the main lock together. On a narrow screen let them wrap to their own row above the seven tabs. Keep the active text and indicator visible.
- **1200 px dashboard.** Keep remaining context prominent alongside recent activity. Give the Requests chart and rankings room without pushing the first results out of reach. Let Settings use two columns below Version & Updates.
- **360 px side pane.** Shorten tabs, collapse optional charts and secondary filters and show the first results early. Use two lines per request and wrap labels beside their figures. Keep touch and keyboard targets accessible. Constrain scrolling to the table or chart when needed.

- **Browser Surface Polish (Craft Floor):**
  - `::selection { background: var(--ed-accent); color: var(--ed-accent-ink); }`
  - `:is(input, textarea) { caret-color: var(--ed-accent); }`
  - `:is(input, textarea)::placeholder { color: var(--ed-ink-muted); opacity: 1; }`
  - `a { color: var(--ed-accent); text-underline-offset: 0.2em; text-decoration-thickness: 1px; }`
  - Thin 6px themed scrollbar (`--ed-border-strong` thumb, `--ed-ink-muted` on hover; respects `data-hide-scrollbar="true"`).

---

## Elevation & Depth

This system uses **Crisp Tonal Layering + Single Hairline Borders** at rest, reserving soft ambient shadows strictly for floating overlays (`L3`).

- **L0 Canvas (`--ed-bg`):** Base page and sticky masthead ground.
- **L1 Content (`--ed-surface`).** Put the main figure and supporting controls in one band. Use hairlines between rows. Reserve framed groups for related controls or details.
- **L2 Inset (`--ed-surface-well`).** Use recessed fills for control tracks, steppers, paths, code and table headers. Avoid nested cards.
- **L3 Floating Overlay (`--ed-surface-overlay` + `1px solid var(--ed-border-strong)` + ambient shadow):** Only `.acct-popover-dropdown` and `[data-tooltip]::after`.

### Shadow Vocabulary (floating overlays)
- **Popover Elevation** (`box-shadow: var(--ed-shadow-popover)`): `.acct-popover-dropdown` when expanded over page content.
- **Tooltip Elevation** (`box-shadow: var(--ed-shadow-tooltip)`): `[data-tooltip]::after` floating callouts.
- **Selected segment.** The `--ed-shadow-segment` alias resolves to `none` in Light and Dark. Use fill, text and a distinct focus outline.

### Named Rules
**Section boundaries.** Use space or a single hairline between sections. Keep resting rows and cards free of shadows.

**The No-Rainbow-Stripe Rule.** Eliminate all legacy `border-left: 3px solid ...` decorative strips on `.stg-card::before`, `.about-info-*`, `.dna-row-card`, `.empty-msg`, `.call-card`, `.compress-card`, `.timeline-card`, and `.ses-row.is-current`. Communicate status via clean semantic pill badges, icons, or subtle `--ed-*-tint` background washes.

---

## Shapes

- **Micro / Inline Code & Status Tags (`4px` / `--ed-radius-xs`):** Inline `<code>`, model short IDs, storage tags (`Brain`, `PB`), micro count tags.
- **Interactive Controls (`8px` / `--ed-radius-sm`).** Buttons, inputs, numeric steppers, selects, segmented tracks, day cells and summaries.
- **Grouped surfaces (`10px` / `--ed-radius-md`).** Use rounding only where a group has its own surface. Keep horizontal sections open.
- **Floating Overlays (`12px` / `--ed-radius-lg`):** `.acct-popover-dropdown`.
- **Capsules (`9999px` / `--ed-radius-pill`):** Progress/quota meter tracks & fills (`6px` height), toggle switch tracks (`34×18px`) & thumbs (`14×14px`), status dots (`7–8px`), compact filter/status pills.
- **Iconography Discipline:** Single-weight clean SVG icons (`14px` in controls/headers, `16px` in section/about titles, `stroke-width: 1.65` for stroked SVGs), inheriting `currentColor` (`--ed-ink-muted` at rest, `--ed-accent` or `--ed-ink` in section headers/active states). Zero emoji or raw Unicode arrows standing in for icons.

---

## Components

Every interactive component specifies **default, hover, focus-visible, active, disabled, and semantic states**. Motion stays brisk (`150ms–220ms`, `--ed-ease: cubic-bezier(0.2, 0, 0, 1)`), conveys state only, never delays content visibility on load, and collapses to `none` under `@media (prefers-reduced-motion: reduce)`.

### Navigation & Masthead (`.panel-topbar`, `.tab-bar`, `.tab-slider`)
- **Tabs (`.tab-btn`).** Keep seven text labels, using compact labels with icons in the narrow pane. Put About in the topbar. Follow `CANONICAL_TABS` for language-specific names and keep keyboard focus distinct from selection.
- **Hover:** `color: var(--ed-ink)`, `background: var(--ed-surface-hover)` (`150ms`).
- **Active (`.tab-btn.active`):** `color: var(--ed-ink)`, `font-weight: 600`; `.tab-slider` sits flush on the bottom border (`height: 2px`, `border-radius: 2px 2px 0 0`, `background: var(--ed-accent)`, `transition: left 200ms var(--ed-ease), width 200ms var(--ed-ease)`).
- **Focus:** `outline: 2px solid var(--ed-focus); outline-offset: -3px;`.
- **Tab Pane Reveal:** Keep instant content availability with a crisp subtle `140ms` opacity fade (`@keyframes edTabIn` `opacity: 0.7 → 1`, disabled under `prefers-reduced-motion`).

### Segmented Controls (`.lang-switcher`, `.cal-summary-toggle`)
- **Track:** `background: var(--ed-surface-well)`, `border: 1px solid var(--ed-border)`, `border-radius: var(--ed-radius-sm)`, `padding: 2px`, `gap: 2px`.
- **Item:** `border: none`, `border-radius: 4px`, `padding: 3px 9px`, `font-size: 11.5px`, `font-weight: 500`, `color: var(--ed-ink-muted)`, `background: transparent`.
- **Hover (inactive):** `color: var(--ed-ink)`, `background: var(--ed-surface-hover)`.
- **Selected segment.** Keep the active label legible on the selected surface. Preserve pressed state, a boundary and the keyboard outline without relying on a shadow.

### Buttons
- **Unified Height & Radius:** `height: 32px` (compact toolbar buttons `28px`), `border-radius: var(--ed-radius-sm)` (`8px`), `font-size: 12.5px`, `font-weight: 550`, `transition: background 150ms, border-color 150ms, color 150ms, transform 100ms`. Active press: `transform: scale(0.98)`.
- **Primary (`.prc-btn-primary`, primary `Save` where appropriate):** `background: var(--ed-accent)`, `color: var(--ed-accent-ink)`, `border: 1px solid transparent`. Hover: `background: var(--ed-accent-hover)`.
- **Secondary (`.action-btn`, `.prc-btn`, `.acct-popover-trigger`, `.cal-nav-btn`, `.about-github-link`):** `background: var(--ed-surface)`, `color: var(--ed-ink)`, `border: 1px solid var(--ed-control-border)`. Hover: `background: var(--ed-surface-hover)`, `border-color: var(--ed-ink-muted)`. Open/Paused active state (`.is-open`, `.paused`): `background: var(--ed-accent-tint)`, `border-color: var(--ed-accent-border)`, `color: var(--ed-accent)`.
- **Inline Link Action (`.overview-action`, `.profile-activity`, `.prc-monthly-calendar-link`):** `background: transparent`, `color: var(--ed-accent)`, `border: 1px solid transparent`, `padding: 5px 8px`, `border-radius: 6px`, `font-weight: 550`. Hover: `background: var(--ed-accent-tint)`, trailing arrow slides `translateX(2px)` (`150ms var(--ed-ease)`).
- **Destructive (`.cal-clear-btn`, `.danger-action`):** `background: transparent`, `color: var(--ed-danger-text)`, `border: 1px solid var(--ed-danger-border)`. Hover: `background: var(--ed-danger-tint)`, `border-color: var(--ed-danger)`.
- **Disabled:** `opacity: 0.45`, `cursor: not-allowed`, zero hover shift.

### Precision Telemetry Meters (`.overview-meter`, `.quota-bar-wrap`, `.prc-monthly-bar-wrap`, `.cost-bar-track`, `.tool-rank-bar-wrap`, `.telemetry-bar-track`, `.telemetry-cache-bar-track`)
- **Track:** `height: 6px` (`8px` for Cost Distribution 4-segment stacked chart, Prompt Cache 3-segment stacked bar `.telemetry-cache-bar-track`, and Tool Ranking bars), `border-radius: var(--ed-radius-pill)`, `background: var(--ed-track)`, `overflow: hidden`. In High-Contrast modes, `.telemetry-bar-track` and `.telemetry-cache-bar-track` receive a `1px solid var(--ed-border)` outline, and adjacent `.telemetry-cache-seg` segments separate via `border-inline-start: 1px solid var(--ed-bg)`.
- **Fill:** `height: 100%`, `border-radius: var(--ed-radius-pill)`, `transition: width 260ms var(--ed-ease)`, flat solid semantic fill (zero gradients, zero muddy brown).
- **Context pressure.** Use `--ed-meter` in the normal range. Shared observations use the more severe pressure from the selected basis and the auto-summary guide, with default warning and high thresholds of 65% and 80%. The basic Overview fallback uses 65% and 85%. Preserve the reported percentage above 100% and clamp free space to zero. The host decides when to summarize.
- **Quota.** Five-hour and weekly bars use `--ed-short` and `--ed-week`. The panel, App TopBar, Composer Ring and IDE quota hover use the unrounded share consumed. At 65% used switch to `--ed-warn` and at 85% used to `--ed-danger`. Where shown, TopBar and IDE hover ticks follow the displayed direction, elapsed for used and time left for remaining. Keep this test independent of remaining/used display direction and notification preferences. Zero fill has zero width. Keep unavailable values distinct from zero.

### Modern Toggle Switches (`.toggle-row`, `.toggle-track`, `.toggle-thumb`)
- **Row:** `display: flex; align-items: center; gap: 12px; padding: 10px 4px; border-bottom: 1px solid var(--ed-border);` (last row border-bottom none). Hover illuminates row gently (`background: var(--ed-surface-hover); border-radius: 6px;`).
- **Track:** `width: 34px; height: 18px; border-radius: 9999px; background: var(--ed-track); border: 1px solid var(--ed-control-border); transition: background 180ms var(--ed-ease), border-color 180ms var(--ed-ease);`.
- **Thumb:** `width: 12px; height: 12px; top: 2px; left: 2px; border-radius: 50%; background: var(--ed-ink-muted); transition: transform 200ms var(--ed-ease-spring), background 180ms var(--ed-ease);`.
- **Checked.** Use `--ed-accent-track` and move the thumb to the checked end. Preserve thumb contrast in both polarities and high contrast.
- **Focus:** `outline: 2px solid var(--ed-focus); outline-offset: 2px;`.

### Inputs, Steppers & Selects
- **Text / Number Inputs & Search (`.ses-search-wrap`, `.threshold-input`, `.prc-edit-input`):** `height: 32px`, `background: var(--ed-surface-well)` (Dark) / `var(--ed-surface)` (Light), `border: 1px solid var(--ed-control-border)`, `border-radius: var(--ed-radius-sm)`, `color: var(--ed-ink)`, `font-variant-numeric: tabular-nums`. Focus: `border-color: var(--ed-accent); outline: 2px solid var(--ed-focus); outline-offset: 1px;` (or crisp inner box-shadow + outline).
- **Numeric Stepper (`.num-spinner`):** Unified `32px` height pill-edged group (`border: 1px solid var(--ed-control-border); border-radius: 6px; overflow: hidden; background: var(--ed-surface);`). `−` and `+` buttons `width: 30px; height: 30px; background: var(--ed-surface-well); color: var(--ed-ink);` with hairline side borders and crisp hover (`var(--ed-surface-hover)`). Remove legacy `transform: scale(0.9)` shrink hack in `.billing-day-input-group .num-spinner`.
- **Native Select (`.stg-select-row select`):** `height: 32px; padding: 0 28px 0 10px; border: 1px solid var(--ed-control-border); border-radius: 6px; background-color: var(--ed-surface); color: var(--ed-ink);` with crisp inline data-URI chevron SVG and clean hover/focus states.

### Collapsible Disclosures (`<details>`)
- **Examples:** `.overview-details`, `.profile-technical`, `.model-quota-details`, `.ses-group`, `.act-tl-turn`, `.cal-cycles-details`.
- **Summary Header:** `list-style: none` (hide default `::-webkit-details-marker`), flexbox row with crisp CSS/SVG right-pointing chevron (`transition: transform 160ms var(--ed-ease)` → `rotate(90deg)` when `[open]`), `padding: 9px 10px`, `font-weight: 550`, `color: var(--ed-ink)`, hover `background: var(--ed-surface-hover); border-radius: 6px;`.
- **Body:** Crisp top hairline (`1px solid var(--ed-border)`), `padding: 12px 10px 4px`, smooth subtle fade-in (`160ms`) when opened.

### Status Badges & Filter Pills
- **Semantic Badges (`.ses-badge`, `.storage-path-state`, `.feature-tag`, `.model-tag-badge`, `.cal-chip`, `.acct-plan`):**
  - Compact `padding: 2px 8px; border-radius: var(--ed-radius-pill)` (or `4px` for technical tags), `font-size: 11px; font-weight: 600; line-height: 1.45; border: 1px solid`.
  - Healthy/Enabled/Current: `background: var(--ed-good-tint); color: var(--ed-good-text); border-color: var(--ed-good-border);`
  - Running/Caution/Partial: `background: var(--ed-warn-tint); color: var(--ed-warn-text); border-color: var(--ed-warn-border);`
  - Error/Critical: `background: var(--ed-danger-tint); color: var(--ed-danger-text); border-color: var(--ed-danger-border);`
  - Workspace/Info/Selected: `background: var(--ed-accent-tint); color: var(--ed-accent); border-color: var(--ed-accent-border);`
  - Neutral/Idle/Disabled: `background: var(--ed-surface-well); color: var(--ed-ink-muted); border-color: var(--ed-border);`

### Selector Hygiene & Precedence Strategy
Because `src/webview-panel.ts` injects base `getStyles()`, per-tab styles, and finally `getEditorialStyles()`, Wave 2 authors MUST:
1. Use `getEditorialStyles()` to resolve theme precedence. Respect explicit choices, the active follow pair, high contrast and optional patterns, including in legacy tab styles.
2. Strip hardcoded dark/light `rgba(255,255,255,...)`, `rgba(0,0,0,...)`, `#ea580c`, `#fb923c`, and `backdrop-filter: blur(...)` overrides wherever `--ed-*` tokens apply.
3. Preserve all existing interactive IDs, `data-*` attributes, and ARIA attributes relied upon by `webview-script.ts` and `tests/installed-ide-ui.cjs`.
4. **Harness & Copy Alignment Notes (from QA/Audit):**
   - Compare the effective colors with the selected palette, including 02 Pop on first use. Check fixed themes against opposing host classes, Paper and Ink, both high-contrast modes and transitions with patterns enabled.
   - Check accessible names on steppers, status and duration labels, calendar empty states, weekdays and About text in English, Chinese and bilingual mode. Keep `tBi()` separators out of the individual translations.

---

### Dashboard Layout in v2.0.0 (7 Primary Tabs + 3 Persistent Drawers + Topbar `ⓘ About`)

Use `src/core/tab-routes.ts` for routes. Keep `gm`, `calendar` and `models` as aliases for `requests`, `usage` and `quotas`. The topbar opens About independently.

**Names and focus.** In a host-bound IDE or SDK panel, use `DisplayIdentity` labels for readable local titles and short project names. Keep the account and full path masked by default. Use handles for selection and focus restoration, including same-name projects. The shield hides names, clears identifying searches and closes open details. Restore names only on host confirmation. Unbound and standalone views stay strict. Confirm that names are absent from tips, hidden templates and accessible text in strict mode.

#### 1. Overview (`overview` — `src/webview-overview-tab.ts`)
- **Current window.** Lead with the selected session, used tokens, active limit, remaining space and the link to Context. Keep **Lock to Main Chat**, worker inspection and **Back to Main**. Keep diagnostics, composition, `/context`, **Handoff v2** and **Compaction Recovery Brief** available when supported. Show zero compactions in diagnostics and positive counts on the badge.
- **Recorded activity.** Put the dated request count and time range above the proportional trend. **View requests** opens the period. The failed and retried links narrow it by outcome. **Models, sessions and cost** exposes input, output, cache, estimates, price coverage and rankings. The session count opens sessions with calls in that period. Keep **View quotas**, diagnostics and handoff actions available.

#### 2. Requests (`requests` / legacy alias `gm` — `src/webview-requests-tab.ts` + `src/client/browser/requests-virtualizer.ts`, retiring v1 `activity-panel.ts` HTML builders)
- **Requests.** Keep count, typical wait, outcome filters, cost, currency and coverage close to the list. **More filters** exposes Source and sorting. A wait over four seconds can end in success. Keep failures, successes after retry and unknown outcomes distinct. The combined filter counts each matching call once. On short screens, keep the first rows visible and secondary metrics one action away. Preserve token, cache, speed, first-output and context-change metrics. Selecting a trend interval narrows the rows while the chart retains its broader time range.
- **Detail.** Open a row for the five-stage waterfall. Separate recorded timings from the estimated thinking/decode split. Preserve unknown samples and partial costs. CSV covers matching rows beyond the virtualized region with formula protection. Disable bulk CSV copy and export when no rows match, history is pending or unavailable, or the scope needs review. After a scope change, let users filter again or choose **Use current scope**.

#### 3. Sessions (`sessions` — `src/webview-chat-history-tab.ts`, slot `#slot-sessions`)
- **Search first.** Keep date, search, project, model and session status ahead of the list. Allow project and model ranks to intersect. Keep the list, project grouping and conditional parent tree separate from the activity disclosure. Preserve management actions only for eligible rows.
- **Detail.** Keep **Matching** and **Whole session** distinct. Preserve selection by handle in `src/webview-sessions-view.ts` and `src/client/browser/sessions-controller.ts`. **Back to sessions** restores the list. Keep **Summary & charts** and activity analysis independent, including daily and top-session measures.
- **Return path.** [`webview-main.ts`](src/client/browser/webview-main.ts) uses `captureView()` when a request opens its session. **Back to original request** restores the query and focuses that row. **Locate in Requests** opens the session across dates with **Back to original filters** for this path. **All requests** starts a fresh session query. Validate both handles and discard stale returns on privacy changes.

#### 4. Context (`context` — `src/webview-context-tab.ts` + `src/client/browser/context-treemap.ts`)
- **Window first.** Start with estimated space remaining, used tokens, percentage and limit. Show **Auto-summary** and **Model capacity** only when both limits are available and distinct. Place the current breakdown before request history. When readings exist, **View changes by request** jumps to history, or **View request readings** if no delta is available. Separate current cache readings from per-request estimates. **View request** opens the selected call, **Back to context** restores a still-valid point and **Latest** resumes following updates. A falling estimate alone cannot establish compaction.
- **Current breakdown.** Default to **Ring**. Allocate angles and **Map** areas in direct proportion to the reported category total, excluding free space. **400 cells** uses largest-remainder allocation. Keep every category selectable in the external list, including those rounded to zero cells. Show unclassified tokens, never scale up a small category for its label, and explain discrepancies with the window reading. The optional Overview budget view includes free space.
- **Inspect.** Select a category in the graphic or list to filter items. Preserve the selection across views. Support search, sort, **Show all** beyond eight rows and the permission-checked inspector with pre-pagination secret scrubbing. Item **% of limit** uses the selected window limit. Historical points never change the current breakdown.

#### 5. Usage & Cost (`usage` / legacy alias `calendar` — `src/webview-calendar-tab.ts` + `src/pricing-panel.ts`, slots `#slot-calendar` + `#slot-pricing`)
- **Usage scope.** The daily **Usage ledger** has its own App, IDE, CLI and combined sources. Keep source controls reachable on empty days. Preserve local dates, the seven-day trend and 371-day heatmap. Rank projects by tokens or known API estimates. Indicate coverage in the unit actually available, such as priced days or models. Keep confirmed zero, partial, unpriced and unverified totals separate.
- **Cost and exports.** Calendar filters leave the monthly estimate and current ledger unchanged. Preserve ten currencies, cache savings and write premiums, custom rates, direct and group costs and plan comparison. Separate estimates from actual charges. Label range and **This day only** exports for Markdown, CSV and JSON. Require host authorization and a readable archive, except for an independently authorized CLI source. Keep source totals separate from partial model details.
- **Ledger amounts.** Preserve numeric zero. Leave both CSV amount fields blank for unknown costs. Prefix partial amounts with `Partial subtotal` as text. Markdown uses `Unknown` or the same prefix. In [JSON](src/cli-usage-scanner.ts), `costStatus` is `unknown` with null amounts or `partial` with numeric subtotals. Complete amounts omit the flag. Incomplete summaries include `daysWithCost` and `partialCostDays` and leave both daily cost averages and `subscriptionRoi` null.

#### 6. Quotas (`quotas` / legacy alias `models` — `src/webview-models-tab.ts` + `src/webview-profile-tab.ts`, slots `#slot-models` + `#slot-profile`)
- **Quota windows.** Label the direction and reset for each window separately. The tick tracks time left or elapsed in the same direction as the quota bar. Preserve model differences. Keep model specs, estimate basis and cycle history accessible and account details masked by default. **Check latest quota** uses `agy usage` where available. A check updates readings only. Show sample and reset limitations beside forecasts. Keep pool estimates separate from API prices, credits and subscription charges.

#### 7. Settings (`settings` — `src/webview-settings-tab.ts`) & Topbar `ⓘ About` (`about` — `src/webview-about-tab.ts`)
- **Settings.** Keep Version & Updates first. **Appearance & Language** defaults to Light and 02 Pop unless saved preferences exist. **Default 02** previews Pop; **Apply** confirms the palette without changing the theme. Follow Antigravity remains optional. High contrast overrides temporarily. Keep patterns and terminology independent. With hover cards off, explicit `?` help remains keyboard accessible. Keep opt-in Overlays & CDP, pricing, telemetry, path-checked Global Rules and backup controls separate.
- **Topbar `ⓘ About`:** 7-tab IA directory, 1-sentence `AGENTS.md` prompt, supported host badges, objective Antigravity ToS Clause 6 & technical boundaries, and community credits.

---

## Five Ambient Surfaces (A1–A5) & v2.0 Keyed Shell Architecture

1. **Surface A1 — Opt-In CDP App TopBar (`#acm-cdp-topbar-host`, `src/app/cdp-injector.ts`, `src/client/browser/cdp-overlay-main.ts`):** `Page.enable`, `Page.getFrameTree`, `Runtime.enable`, `Runtime.addBinding` and `Runtime.evaluate` only. Require verified main-frame binding receipts or an authenticated loopback bridge when the binding is absent. Keep inert views read-only. whole serialized envelope `< 1,843 B` (`<= 1,842 B`) with `<= 640 B` discriminated `compactFallback: true` (`authMode: 'bridge' | 'inert'`); Trusted-Types DOM-only Shadow DOM (`0` `innerHTML`, per-SVG `<defs><pattern>`); 4 status pills + **5-tab Popover (`quota · context · speed · cost · team`)**; active-generation `handleGen` (`409 StaleMemberHandle`) worker jump validation.
2. **Surface A2 — Opt-In CDP Composer Dual-Ring (`#acm-cdp-composer-host`):** `26 / 28 [default] / 30 / 32 px` presets (`viewBox="0 0 32 32"`, zero `crispEdges`), outer arc for the **used** share of the tightest available quota with an elapsed-time tick when known, inner 7-segment context ring, center HTML `<span> >= 9 CSS px` (`9 / 9.5 / 10 / 10.5px`), and upward `356px` hover/focus/click card with `>= 85%` Handoff CTA. For #92 show a positive compaction count only for the matched conversation.
3. **Surface A3 — IDE Status Bar & 8-State Base64 SVG Hover (`src/core/statusbar-svg.ts`, `src/statusbar.ts`, `src/tooltip-budget.ts`):** Hex-resolved 8-state (`Paper/Ink/Light/Dark × +CB`) + HC Base64 SVGs (7+1 context bar + quota bar with `.q-elapsed` & `<pattern>` fills) governed by 3 hard atomic caps (`rawB64 <= 2,400`, `URI <= 3,200`, `TOOLTIP_MAX_CHARS_SVG = 5,200` / compact `<= 3,500`) so `data:image/` URIs and localized 7-tab + Refresh `command:antigravity-context-monitor.showDetails?...` footer links are never sliced.
4. **Surface A4 — Zero-CDP `#nativeHudHost` 6-Chip HUD:** Live `Context`, `Speed+TTFT` (`词元/秒` / `tok/s`), `Cache`, `Cost`, `Quota` and `Team` chips. When present, the quota mini-bar encodes use and its tick encodes elapsed time, even if the primary label shows remaining quota. Purge the microdrawer on privacy changes.
5. **Surface A5 — Pure-Stdin `agy-statusline.mjs` (`src/cli/agy-statusline-entry.ts`) & Inline Widget (`:where(#acm-inline-root)`):** Pure-stdin (`64 KB / 1,500 ms`, `0` `DurableState` reads) supporting `--currency`, `--basis`, `--quota-mode <left|used>`, `--show-quota-value`, `--show-cache`, `--lang <en|zh>`, `--privacy-mask`, `--no-color`, ANSI CSI + OSC-8 stripping, and 2-stage `Intl.Segmenter` 2-col grapheme width; `:where(#acm-inline-root)` zero-specificity compact widget preview rules.

### Keyed 4s Incremental Shell, Persistent Drawers & Account-Masked Sharded Storage
- **Keyed 4s Patcher & `<aside id="acmPersistentDrawerRoot">` (`src/client/browser/webview-main.ts`, `src/client/browser/drawer-shell.ts`):** Preserves CJK IME composition, keyboard focus, scroll offsets, dirty drafts, and open drawers across 4-second polling updates; enforces `<= 1` open popover (`aria-expanded="true"`), `17` localized dual-layer `?` explain cards (`#acmRichTipPopover`), and instant `AbortController` + full-DOM purge on **Privacy Mask** activation.
- **Per-Panel Session Binding & Account-Masked `telemetry-v2/` (`src/app/sidecar-server.ts`, `src/core/sharded-json-store.ts`, `src/core/poll-coordinator.ts`):** `pendingLaunchNonces` (`MAX=32`, 60s TTL) bind each `AUX_PANE` / `SIDEBAR` / standalone HTTP session without blocking `sidecar_sdk`; `telemetry-v2/` stores dirty-only `<shard>.g<gen>.json` generations (`state-v1.json <= 1.5 MB`, `acct-<hmac>` disk hashing, `_rawResponse` dropped); `poll-coordinator.ts` coordinates cross-process RPC leases with zero subprocess spawns.

---

## Do's and Don'ts

### Do:
- **Do** keep Light (`#FFFFFF` / `#FFFFFF` / `#F4F4F4`) and Dark (`#141516` / `#1C1D1F` / `#262628`) neutral. Preserve flat Paper and Ink surfaces. Check WCAG 2.1 AA across the four themes with and without patterns and in both high-contrast modes.
- **Do** pair every multi-series chart, composition ring, linear map, 400-cell grid, 371-day Heatmap, Base64 status-bar SVG, and Shadow DOM SVG with the 12 opaque `acm-pat-*` `<pattern>` definitions (`>= 3.00:1` mark contrast, `>= 3.41:1` active series) when `+CB` is active, embedding local `<defs><pattern>` inside standalone/Shadow DOM SVGs.
- **Do** retain local sans-serif fallbacks and the Plain (`词元/秒`) and Technical (`tok/s`) terminology options.
- **Do** apply `font-variant-numeric: tabular-nums lining-nums` to every token count, percentage, currency figure, latency, date, and countdown, and use `[data-polarity-switching="1"]` for synchronous `0ms` opposite-polarity theme swaps.
- **Do** enforce SVG bar width `<= 30px`, post-stroke segment gap `>= 1px`, `>= 9.5px` SVG axis text at `360px`, `>= 24×24px` `?` triggers, and `0` horizontal overflow across all 7 tabs from `360px` (`320px–1440px`) in `zh`, `en`, and `both`.

### Don't:
- **Don't** leak warm sepia/brown tints into `Light` or `Dark` themes, add `<linearGradient>` washes, or put resting drop shadows on `Paper` / `Ink` cards.
- **Don't** place generic `serif` at the end of a display font stack, and never use bold `700+` Georgia or Songti SC / SimSun on headings.
- **Don't** use CSS `filter: blur(...)` as fake privacy redaction — always replace private strings prior to DOM serialization (`redactPrivacyString` / `acct-<hmac>`).
- **Don't** nest `<button>` inside `<button>` on Treemap tiles, slice `data:image/` URIs or `command:` Markdown links in status-bar hovers, or allow >1 simultaneous `aria-expanded="true"` popover.
- **Don't** use `backdrop-filter: blur(...)` in VS Code webviews or load external web fonts/CDN scripts (violates offline CSP).
- **Don't** display legacy `Prompt` or `Flow` quota bars, or fabricate `0` / `$0.00` for unreported AI credits or unpriced models (such as Nano Banana 3 `M470` / `M21` image generation without custom tariffs).

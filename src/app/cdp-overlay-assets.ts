/**
 * Studio-Telemetry Shadow DOM overlay assets for Antigravity App opt-in CDP injection.
 *
 * Security & Trusted Types Contract (NON-NEGOTIABLE):
 * - ZERO `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, or `new Function`.
 * - Every DOM and SVG node is constructed strictly via `document.createElement`,
 *   `document.createElementNS`, `textContent`, and `setAttribute`.
 * - All styles are isolated inside Shadow DOM roots so host styles never bleed in or out.
 * - Quick actions use the authenticated CDP binding or loopback HTTP bridge.
 *   Both transports require the current target's 256-bit grant.
 */

import { createHash } from 'node:crypto';
import type { CdpOverlayActionReceipt } from '../client/browser/cdp-overlay-bridge';
import { CDP_PAINT_SLOTS, validOverlayPaint } from '../client/browser/cdp-overlay-types';
export { CDP_ACTION_BINDING_NAME, type CdpOverlayActionReceipt } from '../client/browser/cdp-overlay-bridge';
import { MONITOR_COLORS } from '../core/monitor-colors';
import { parsePaletteView } from '../core/palette-profile';
import { resolveNativePalette } from '../core/palette-resolver';
import { getRuntimeVersion } from '../core/version';
import {
    LINUX_SAFE_CJK_FONT_STACK,
    SANROK_BASE_PALETTES,
    SANROK_CB_SERIES,
    SANROK_HC_OVERRIDES,
    paletteToCssVariablesMap,
    resolveThemeTokenPalette,
    type SanrokSeriesOverlay,
    type SanrokTokenPalette,
} from '../webview-editorial-styles';
import type { CdpOverlayBoundedEnvelope, CdpOverlayExtendedPayload } from './cdp-injector';
import type { CdpOverlayPayload, CdpOverlayToggles } from './sidecar-types';
import {
    CDP_OVERLAY_CLIENT_BUILD_ID,
    CDP_OVERLAY_CLIENT_BUNDLE,
} from '../client/generated/client-bundles.generated';

export {
    LINUX_SAFE_CJK_FONT_STACK,
    SANROK_BASE_PALETTES,
    SANROK_CB_SERIES,
    SANROK_HC_OVERRIDES,
    resolveThemeTokenPalette,
};

export const CDP_OVERLAY_SCRIPT_VERSION = getRuntimeVersion();
export const CDP_COMPOSER_HOST_ID = 'acm-cdp-composer-host';
export const CDP_TOPBAR_HOST_ID = 'acm-cdp-topbar-host';
export const CDP_RUNTIME_GLOBAL_KEY = '__ACM_CDP_OVERLAY_V1__';

export interface CdpOverlayBootstrapConfig {
    scriptVersion?: string;
    buildId?: string;
    composerHostId?: string;
    topBarHostId?: string;
}

/**
 * Serialize a JS value safely for embedding inside a script expression.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 so no string can break script boundaries.
 */
export function safeJsonForScript(value: unknown): string {
    return JSON.stringify(value)
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

function formatSanrokPaletteVars(palette: SanrokTokenPalette): string {
    return Object.entries(paletteToCssVariablesMap(palette))
        .map(([k, v]) => `  ${k}: ${v};`)
        .join('\n');
}

function formatSanrokSeriesVars(series: SanrokSeriesOverlay): string {
    return Object.entries(series)
        .map(([k, v]) => `  --${k}: ${v};`)
        .join('\n');
}

// A paint message includes every RGB slot. Keep the original translucent
// badges and control colours on a chart-only edit. Style queries read the
// resolved shadow host, without extra wire fields or page-level selectors.
function projectedControls(mode: 'light' | 'dark'): string {
    const p = SANROK_BASE_PALETTES[mode];
    const host = `:host([data-acm-paint][data-acm-theme="${mode}"])`;
    return `
@container not (style(--ed-surface: ${p.surface}) and style(--ed-surface-well: ${p.surfaceWell}) and style(--ed-surface-active: ${p.surfaceActive}) and style(--ed-good-text: ${p.goodText}) and style(--ed-warn-text: ${p.warnText})) {
  ${host} > * {
    --acm-good-tint: var(--ed-surface);
    --acm-warn-tint: var(--ed-surface);
    --acm-danger-tint: var(--ed-surface);
  }
}
@container not style(--ed-accent: ${p.accent}) {
  ${host} .acm-btn.is-primary { --acm-accent-ink: var(--ed-surface); }
}
@container not style(--ed-ink-muted: ${p.inkMuted}) {
  ${host} .acm-cache-dot { --ed-ink-faint: var(--ed-ink-muted); }
}`;
}

/**
 * Shared SANROKstudio 8-State + D08 High-Contrast CSS tokens matching DESIGN.md & ARCHITECTURE_DEV_SPEC.md.
 */
export function getSharedOverlayThemeCss(): string {
    const dataColors = (c: typeof MONITOR_COLORS[keyof typeof MONITOR_COLORS]) =>
        `--ed-meter:${c.meter};--ed-short:${c.short};--ed-week:${c.week};--ed-track:${c.track};--ed-unknown:${c.unknown};--ed-focus:${c.focus};`;
    const darkVars = formatSanrokPaletteVars(SANROK_BASE_PALETTES.dark);
    const lightVars = formatSanrokPaletteVars(SANROK_BASE_PALETTES.light);
    const paperVars = formatSanrokPaletteVars(SANROK_BASE_PALETTES.paper);
    const inkVars = formatSanrokPaletteVars(SANROK_BASE_PALETTES.ink);
    const hcDarkVars = formatSanrokPaletteVars(resolveThemeTokenPalette('hc-dark'));
    const hcLightVars = formatSanrokPaletteVars(resolveThemeTokenPalette('hc-light'));
    const cbDarkVars = formatSanrokSeriesVars(SANROK_CB_SERIES.darkGround);
    const cbLightVars = formatSanrokSeriesVars(SANROK_CB_SERIES.lightGround);

    return `
:host {
  --acm-sans-cjk: ${LINUX_SAFE_CJK_FONT_STACK};
  --acm-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", var(--acm-sans-cjk);
  --acm-mono: ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace;

${darkVars}
${dataColors(MONITOR_COLORS.dark)}

  /* Compatibility aliases bridged to SANROKstudio tokens */
  --acm-bg: var(--ed-bg);
  --acm-surface: var(--ed-surface);
  --acm-surface-solid: var(--ed-surface);
  --acm-well: var(--ed-surface-well);
  --acm-hover: var(--ed-surface-active);
  --acm-track: var(--ed-track);
  --ed-ring: var(--ed-meter);
  --ed-inner: var(--ed-meter);
  --ed-outer: var(--ed-short);
  --ed-outer-week: var(--ed-week);
  --ed-highlight: var(--ed-accent);
  --acm-border: var(--ed-border);
  --acm-border-strong: var(--ed-border);
  --acm-control-border: var(--ed-control-border);

  --acm-ink: var(--ed-ink);
  --acm-ink-secondary: var(--ed-ink-secondary);
  --acm-ink-muted: var(--ed-ink-muted);

  --acm-accent: var(--ed-accent);
  --acm-accent-text: var(--acm-accent);
  --ed-accent-text: var(--acm-accent-text);
  --acm-accent-hover: var(--ed-chrome-fill);
  --acm-accent-ink: var(--ed-cta-ink);
  --acm-accent-tint: var(--ed-surface-active);
  --acm-accent-border: var(--ed-accent);

  --acm-good: var(--ed-good-text);
  --acm-good-fill: var(--ed-good);
  --acm-good-tint: var(--ed-good-soft);
  --acm-good-border: var(--ed-good);

  --acm-warn: var(--ed-warn-text);
  --acm-warn-fill: var(--ed-warn);
  --acm-warn-tint: var(--ed-warn-soft);
  --acm-warn-border: var(--ed-warn);

  --acm-danger: var(--ed-danger-text);
  --acm-danger-fill: var(--ed-danger);
  --acm-danger-tint: var(--ed-danger-soft);
  --acm-danger-border: var(--ed-danger);

  --acm-shadow: var(--ed-shadow-pop);
  --acm-ease: cubic-bezier(0.2, 0, 0, 1);

  /* Typography & Composer Ring scale tokens (4 presets: compact=26px/9px, normal=28px/9.5px, large=30px/10px, xlarge=32px/10.5px) */
  --acm-fs-xs: 10px;
  --acm-fs-sm: 10.5px;
  --acm-fs-pill: 11px;
  --acm-fs-base: 11.5px;
  --acm-fs-md: 12px;
  --acm-fs-title: 12.5px;
  --acm-fs-lg: 13px;
  --acm-fs-hero: 22px;
  --acm-pill-h: 22px;
  --acm-btn-h: 26px;
  --acm-ring-size: 28px;
  --acm-ring-pct-fs: 9.5px;

  font-family: var(--acm-sans);
  font-size: var(--acm-fs-md);
  line-height: 1.45;
  color: var(--acm-ink);
  font-variant-numeric: tabular-nums lining-nums;
  overflow-wrap: anywhere;
  color-scheme: dark;
  -webkit-font-smoothing: antialiased;
  box-sizing: border-box;
}

:host([data-font-size="compact"]) {
  --acm-fs-xs: 9px;
  --acm-fs-sm: 9.5px;
  --acm-fs-pill: 10px;
  --acm-fs-base: 10.5px;
  --acm-fs-md: 11px;
  --acm-fs-title: 11.5px;
  --acm-fs-lg: 12px;
  --acm-fs-hero: 19px;
  --acm-pill-h: 20px;
  --acm-btn-h: 24px;
  --acm-ring-size: 26px;
  --acm-ring-pct-fs: 9px;
  font-size: var(--acm-fs-md);
}

:host([data-font-size="normal"]) {
  --acm-ring-size: 28px;
  --acm-ring-pct-fs: 9.5px;
}

:host([data-font-size="large"]) {
  --acm-fs-xs: 11.5px;
  --acm-fs-sm: 12px;
  --acm-fs-pill: 12.5px;
  --acm-fs-base: 13px;
  --acm-fs-md: 13.5px;
  --acm-fs-title: 14px;
  --acm-fs-lg: 15px;
  --acm-fs-hero: 25px;
  --acm-pill-h: 26px;
  --acm-btn-h: 30px;
  --acm-ring-size: 30px;
  --acm-ring-pct-fs: 10px;
  font-size: var(--acm-fs-md);
}

:host([data-font-size="xlarge"]) {
  --acm-fs-xs: 12px;
  --acm-fs-sm: 12.5px;
  --acm-fs-pill: 13px;
  --acm-fs-base: 13.5px;
  --acm-fs-md: 14px;
  --acm-fs-title: 15px;
  --acm-fs-lg: 16px;
  --acm-fs-hero: 27px;
  --acm-pill-h: 28px;
  --acm-btn-h: 32px;
  --acm-ring-size: 32px;
  --acm-ring-pct-fs: 10.5px;
  font-size: var(--acm-fs-md);
}

:host([data-theme="dark"]),
:host([data-acm-theme="dark"]) {
${darkVars}
  color-scheme: dark;
}

:host([data-theme="light"]),
:host([data-acm-theme="light"]) {
${lightVars}
${dataColors(MONITOR_COLORS.light)}
  color-scheme: light;
}

:host([data-theme="paper"]),
:host([data-acm-theme="paper"]) {
${paperVars}
  --acm-accent-tint: rgba(89, 107, 92, 0.12);
  --acm-shadow: none;
  color-scheme: light;
}

:host([data-theme="ink"]),
:host([data-acm-theme="ink"]) {
${inkVars}
  --acm-accent-tint: rgba(134, 158, 139, 0.14);
  --acm-shadow: none;
  color-scheme: dark;
}

/* Explicit High-Contrast Dark Mode (D08: 27/42 Dark + 15 HC overrides) */
:host([data-contrast="high"]),
:host([data-acm-theme="hc-dark"]) {
${hcDarkVars}
  --acm-accent-tint: #0A2540;
  --acm-shadow: none;
  color-scheme: dark;
}

/* Explicit High-Contrast Light Mode (D08: 27/42 Light + 15 HC overrides) */
:host([data-theme="light"][data-contrast="high"]),
:host([data-theme="paper"][data-contrast="high"]),
:host([data-acm-theme="hc-light"]) {
${hcLightVars}
  --acm-accent-tint: #E6EEFF;
  --acm-shadow: none;
  color-scheme: light;
}

:host([data-acm-theme="ink"]), :host([data-acm-theme="paper"]) {
  --ed-meter: var(--c1);
  --ed-short: var(--c5);
  --ed-week: var(--c2);
  --ed-accent-text: color-mix(in srgb, var(--ed-accent) 70%, var(--ed-ink));
}
:host([data-contrast="high"]), :host([data-acm-theme="ink"]), :host([data-acm-theme="paper"]) {
  --ed-track: var(--ed-surface-well);
  --ed-focus: var(--ed-ink);
  --ed-unknown: var(--ed-ink-muted);
}

/* Orthogonal +CB Color-Blind Okabe-Ito Series Overlay */
:host([data-a11y-pattern="true"]) {
${cbDarkVars}
}

:host([data-theme="light"][data-a11y-pattern="true"]),
:host([data-theme="paper"][data-a11y-pattern="true"]),
:host([data-acm-theme="light"][data-a11y-pattern="true"]),
:host([data-acm-theme="paper"][data-a11y-pattern="true"]),
:host([data-acm-theme="hc-light"][data-a11y-pattern="true"]) {
${cbLightVars}
}

${projectedControls('light')}
${projectedControls('dark')}
:host([data-acm-paint]:is([data-acm-theme="light"], [data-acm-theme="dark"])) {
  --ed-chrome-fill: var(--ed-accent);
  --ed-chrome-sub: var(--ed-ink-secondary);
  --ed-good: var(--ed-good-text);
}
:host([data-acm-paint][data-a11y-pattern="false"]:is([data-acm-theme="light"], [data-acm-theme="dark"])) {
  --c7: var(--ed-control-border);
  --c9: var(--ed-warn-text);
}
${getSharedOverlayCoreCss()}
`.trim();
}

export function getSharedOverlayCoreCss(): string {
    return `
.acm-num, button { font-variant-numeric: tabular-nums lining-nums; }
.acm-popover, .acm-quota-popover {
  overscroll-behavior: contain;
  scroll-padding: 90px 0 12px;
  scrollbar-color: var(--acm-control-border) var(--acm-surface);
}
.acm-btn[data-action="close"] {
  min-width: var(--acm-btn-h);
  font-size: 16px;
}
@media (min-height: 420px) {
  .acm-pop-header, .acm-qp-head {
    position: sticky;
    top: -14px;
    z-index: 4;
    padding: 10px 0 5px;
    margin-top: -10px;
    background: var(--acm-surface);
  }
}

[data-quota-horizon] { --quota-color: var(--ed-unknown); }
[data-quota-horizon="5h"] { --quota-color: var(--ed-short); }
[data-quota-horizon="7d"] { --quota-color: var(--ed-week); }
:host([data-acm-paint]) .acm-key {
  border-inline-start: 5px solid;
  padding-inline-start: 5px;
}

:host([data-polarity-switching="1"]),
:host([data-polarity-switching="1"]) *,
:host([data-polarity-switching="1"]) *::before,
:host([data-polarity-switching="1"]) *::after {
  transition: none !important;
}

*, *::before, *::after {
  box-sizing: border-box;
  border-width: 0;
  border-style: solid;
  border-color: var(--ed-border);
}

.acm-mono {
  font-family: var(--acm-mono);
  font-variant-numeric: tabular-nums lining-nums;
}

.acm-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: var(--acm-btn-h);
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid var(--acm-control-border);
  background: var(--acm-well);
  color: var(--acm-ink);
  font-family: var(--acm-sans);
  font-size: var(--acm-fs-pill);
  font-weight: 550;
  cursor: pointer;
  transition: background 150ms var(--acm-ease), border-color 150ms var(--acm-ease), color 150ms var(--acm-ease);
  white-space: nowrap;
}

.acm-btn:hover {
  background: var(--acm-hover);
  border-color: var(--acm-ink-muted);
}

.acm-btn:focus-visible {
  outline: 2px solid var(--ed-focus);
  outline-offset: 2px;
}

.acm-btn.is-primary {
  background: var(--acm-accent);
  border-color: transparent;
  color: var(--acm-accent-ink);
}

.acm-btn.is-primary:hover {
  background: var(--acm-accent-hover);
}

.acm-pill-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 9999px;
  font-size: var(--acm-fs-sm);
  font-weight: 600;
  border: 1px solid var(--acm-border-strong);
  background: var(--acm-well);
  color: var(--acm-ink-secondary);
  white-space: nowrap;
}

.acm-pill-badge.is-good {
  background: var(--acm-good-tint);
  color: var(--acm-good);
  border-color: var(--acm-good-border);
}

.acm-pill-badge.is-warn {
  background: var(--acm-warn-tint);
  color: var(--acm-warn);
  border-color: var(--acm-warn-border);
}

.acm-pill-badge.is-danger {
  background: var(--acm-danger-tint);
  color: var(--acm-danger);
  border-color: var(--acm-danger-border);
}

.acm-pill-badge.is-accent {
  background: var(--acm-accent-tint);
  color: var(--ed-accent-text);
  border-color: var(--acm-accent-border);
}

.acm-pill-badge.acm-has-tip {
  position: relative;
  cursor: help;
  pointer-events: auto;
}

.acm-pill-badge.acm-has-tip:focus-visible {
  outline: 1.5px solid var(--ed-focus);
  outline-offset: 2px;
}

.acm-pill-badge.acm-has-tip::after {
  content: attr(data-tooltip);
  position: absolute;
  bottom: calc(100% + 6px);
  right: 0;
  left: auto;
  width: max-content;
  max-width: 268px;
  padding: 5px 8px;
  border-radius: 7px;
  border: 1px solid var(--acm-border-strong);
  background: var(--acm-surface-solid);
  color: var(--acm-ink);
  font-family: var(--acm-sans);
  font-size: var(--acm-fs-pill);
  font-weight: 500;
  line-height: 1.38;
  white-space: normal;
  text-align: left;
  box-shadow: var(--acm-shadow);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: 25;
  transition: opacity 120ms var(--acm-ease);
}

:host(:not([data-hide-hover-tips="true"])) .acm-pill-badge.acm-has-tip:hover::after,
.acm-pill-badge.acm-has-tip:focus-visible::after {
  opacity: 1;
  visibility: visible;
}

.acm-compact-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
}

.acm-compact-row[data-compact-state] {
  flex-wrap: wrap;
  row-gap: 4px;
}

.acm-compact-row .acm-compact-badge {
  max-width: 100%;
  min-width: 0;
  margin-inline-start: auto;
  border-radius: 8px;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.4;
}

.acm-swarm-sec {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.acm-swarm-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.acm-swarm-root {
  font-size: var(--acm-fs-sm);
  color: var(--acm-ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acm-swarm-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 148px;
  overflow-y: auto;
}

.acm-swarm-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 4px 7px;
  border-radius: 6px;
  background: var(--acm-well);
  border: 1px solid var(--acm-border);
  font-family: var(--acm-sans);
  font-size: var(--acm-fs-sm);
  color: var(--acm-ink);
  text-align: left;
  min-width: 0;
}

.acm-swarm-row.is-clickable {
  cursor: pointer;
  transition: background 140ms var(--acm-ease), border-color 140ms var(--acm-ease);
}

.acm-swarm-row.is-clickable:hover {
  background: var(--acm-hover);
  border-color: var(--acm-control-border);
}

.acm-swarm-row.is-clickable:focus-visible {
  outline: 2px solid var(--ed-focus);
  outline-offset: 1px;
}

.acm-stale-notice {
  margin-top: 6px;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--acm-warn-border);
  background: var(--acm-warn-tint);
  color: var(--acm-warn);
  font-size: var(--acm-fs-sm);
  line-height: 1.38;
}

.acm-swarm-row.is-inspected {
  border-color: var(--acm-accent-border);
  background: var(--acm-accent-tint);
}

.acm-swarm-name {
  font-weight: 600;
  color: var(--acm-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow-wrap: anywhere;
  min-width: 0;
  flex: 1;
}

.acm-swarm-meta {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.acm-swarm-phase {
  font-size: var(--acm-fs-xs);
  color: var(--acm-ink-muted);
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.acm-swarm-more {
  font-size: var(--acm-fs-xs);
  color: var(--acm-ink-muted);
  text-align: right;
}

.acm-quota-mode-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}

@media (prefers-contrast: more) {
  :host {
    --acm-border: #B8C4D4;
    --acm-border-strong: #FFFFFF;
    --acm-control-border: #FFFFFF;
    --acm-ink: #FFFFFF;
    --acm-ink-secondary: #EDF2F9;
    --acm-ink-muted: #CED7E5;
  }
  :host([data-theme="light"]) {
    --acm-border: #1E2430;
    --acm-border-strong: #000000;
    --acm-control-border: #000000;
    --acm-ink: #000000;
    --acm-ink-secondary: #111318;
    --acm-ink-muted: #222630;
  }
}

@media (forced-colors: active) {
  :host {
    forced-color-adjust: auto;
    --acm-bg: Canvas;
    --acm-surface: Canvas;
    --acm-surface-solid: Canvas;
    --acm-well: Canvas;
    --acm-hover: Highlight;
    --acm-track: Canvas;
    --acm-border: ButtonBorder;
    --acm-border-strong: CanvasText;
    --acm-control-border: ButtonText;
    --acm-ink: CanvasText;
    --acm-ink-secondary: CanvasText;
    --acm-ink-muted: GrayText;
    --acm-accent: Highlight;
    --acm-accent-hover: Highlight;
    --acm-accent-ink: HighlightText;
    --acm-accent-border: Highlight;
    --acm-good-fill: Highlight;
    --acm-warn-fill: Highlight;
    --acm-danger-fill: Highlight;
  }
  .acm-popover,
  .acm-quota-popover,
  .acm-overflow-menu,
  .acm-bar-cluster,
  .acm-btn,
  .acm-pill-badge,
  .acm-meter-wrap,
  .acm-qp-meter-wrap,
  .acm-qp-track,
  .acm-swarm-row {
    border: 1px solid CanvasText !important;
    background: Canvas !important;
    color: CanvasText !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }
  .acm-meter-fill,
  .acm-qp-meter-fill,
  .acm-qp-fill {
    background: Highlight !important;
    forced-color-adjust: none;
  }
  .acm-ring-quota-arc,
  .acm-ring-seg,
  .acm-ring-arc,
  .acm-mini-arc {
    stroke: Highlight !important;
  }
  .acm-ring-quota-track,
  .acm-ring-track,
  .acm-mini-track {
    stroke: CanvasText !important;
  }
  :focus-visible {
    outline: 2px solid Highlight !important;
    outline-offset: 2px !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition: none !important;
    animation: none !important;
  }
}
`.trim();
}

/**
 * Shadow DOM stylesheet for the Composer Context Ring and hover/pinned popover.
 */
export function getComposerOverlayCss(): string {
    return `${getSharedOverlayThemeCss()}

:host {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  vertical-align: middle;
  margin: 0;
  position: relative;
  -webkit-app-region: no-drag;
}

.acm-ring-trigger {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: var(--acm-ring-size);
  height: var(--acm-ring-size);
  margin-right: 2px;
  padding: 0;
  border-radius: 9999px;
  border: 1px solid transparent;
  background: var(--acm-surface);
  font-family: var(--acm-sans);
  color: var(--acm-ink);
  cursor: pointer;
  transition: background 150ms var(--acm-ease), border-color 150ms var(--acm-ease);
}

.acm-ring-trigger:hover {
  background: var(--acm-hover);
  border-color: var(--acm-border-strong);
}

.acm-ring-trigger.is-pinned {
  background: var(--acm-accent-tint);
  border-color: var(--acm-accent-border);
}

.acm-ring-trigger:focus-visible {
  outline: 2px solid var(--ed-focus);
  outline-offset: 2px;
}

.acm-ring-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
  display: block;
}

.acm-ring-quota-track {
  fill: none;
  stroke: var(--acm-track);
  stroke-width: 1.3;
}

.acm-ring-quota-arc {
  fill: none;
  stroke: var(--quota-color);
  stroke-width: 1.3;
  stroke-linecap: butt;
  transition: stroke-dashoffset 220ms var(--acm-ease), stroke 180ms var(--acm-ease);
}

.acm-ring-quota-arc[data-quota-horizon="5h"] { --quota-color: var(--ed-outer); }
.acm-ring-quota-arc[data-quota-horizon="7d"] { --quota-color: var(--ed-outer-week); }
.acm-ring-quota-arc.is-warn { stroke: var(--ed-warn); }
.acm-ring-quota-arc.is-danger { stroke: var(--ed-danger); }

.acm-ring-track {
  fill: none;
  stroke: var(--acm-track);
  stroke-width: 2.2;
}

.acm-ring-arc {
  fill: none;
  stroke: var(--ed-inner);
  stroke-width: 2.2;
  stroke-linecap: butt;
  transition: stroke-dashoffset 220ms var(--acm-ease), stroke 180ms var(--acm-ease);
}

.acm-ring-arc.is-warn { stroke: var(--ed-warn); }
.acm-ring-arc.is-danger { stroke: var(--ed-danger); }

.acm-ring-seg {
  fill: none;
  stroke-width: 2.2;
  stroke-linecap: butt;
  transition: stroke-dasharray 220ms var(--acm-ease), stroke-dashoffset 220ms var(--acm-ease);
}
:host([data-acm-paint]) .acm-ring-arc.is-warn + .acm-ring-segments .acm-ring-seg { stroke: var(--ed-warn); }
:host([data-acm-paint]) .acm-ring-arc.is-danger + .acm-ring-segments .acm-ring-seg { stroke: var(--ed-danger); }

.q-elapsed-halo {
  stroke: var(--ed-surface);
  stroke-width: 2.6;
  stroke-linecap: round;
}

.q-elapsed-core {
  stroke: var(--ed-ink);
  stroke-width: 1.3;
  stroke-linecap: round;
}

.acm-ring-pct {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--acm-ring-pct-fs);
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.04em;
  color: var(--ed-ink);
  pointer-events: none;
}

.acm-popover {
  position: fixed;
  inset: auto;
  margin: 0;
  z-index: 2147483600;
  width: min(356px, calc(100vw - 20px));
  max-height: calc(100vh - 24px);
  overflow-y: auto;
  padding: 14px 15px 12px;
  border-radius: 12px;
  border: 1px solid var(--acm-border-strong);
  background: var(--acm-surface);
  box-shadow: var(--acm-shadow);
  color: var(--acm-ink);
  display: none;
}

.acm-popover.is-open {
  display: block;
}

.acm-pop-header, .acm-pop-header-right, .acm-actions, .acm-kv {
  flex-wrap: wrap;
}
.acm-kv .acm-v, .acm-kv .acm-k {
  white-space: normal;
  max-width: 100%;
}
.acm-pop-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.acm-pop-title {
  font-size: var(--acm-fs-title);
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--acm-ink);
}

.acm-pop-header-right {
  display: flex;
  margin-left: auto;
  align-items: center;
  gap: 6px;
}

.acm-model-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.acm-model-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--acm-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acm-ring-key {
  white-space: pre-line;
  font-size: var(--acm-fs-base);
  color: var(--acm-ink-secondary);
  margin-bottom: 9px;
}
.acm-pct-hero {
  font-size: var(--acm-fs-hero);
  font-weight: 700;
  color: var(--ed-highlight);
  flex-shrink: 0;
}

.acm-pct-hero.is-warn { color: var(--acm-warn); }
.acm-pct-hero.is-danger { color: var(--acm-danger); }

.acm-meter-wrap {
  position: relative;
  height: 7px;
  border-radius: 9999px;
  background: var(--acm-track);
  overflow: visible;
  margin-bottom: 5px;
}

.acm-meter-fill {
  height: 100%;
  border-radius: 2px;
  background: var(--ed-meter);
  transition: width 220ms var(--acm-ease), background 180ms var(--acm-ease);
}

.acm-meter-fill.is-warn { background: var(--acm-warn-fill); }
.acm-meter-fill.is-danger { background: var(--acm-danger-fill); }

.acm-watermark-tick {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 10px;
  transform: translateX(-5px);
  background: transparent;
  pointer-events: auto;
  cursor: help;
  z-index: 2;
}

.acm-watermark-tick::before {
  content: "";
  position: absolute;
  top: 1px;
  bottom: 1px;
  left: 50%;
  width: 2px;
  border-radius: 1px;
  transform: translateX(-1px);
  pointer-events: none;
}

.acm-watermark-tick.is-compaction::before {
  background: var(--acm-warn);
}

.acm-watermark-tick.is-tier200k::before {
  background: var(--acm-ink-muted);
}

.acm-watermark-tick:focus-visible {
  outline: 1.5px solid var(--ed-focus);
  outline-offset: 1px;
  border-radius: 3px;
}

.acm-watermark-tick::after {
  content: attr(data-tooltip);
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: 280px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--acm-border-strong);
  background: var(--acm-surface-solid);
  color: var(--acm-ink);
  font-family: var(--acm-sans);
  font-size: var(--acm-fs-pill);
  font-weight: 550;
  line-height: 1.3;
  white-space: normal;
  text-align: left;
  box-shadow: var(--acm-shadow);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: 20;
  transition: opacity 120ms var(--acm-ease);
}

.acm-watermark-tick.is-align-left::after {
  left: 0;
  right: auto;
  transform: none;
}

.acm-watermark-tick.is-align-right::after {
  left: auto;
  right: 0;
  transform: none;
}

:host(:not([data-hide-hover-tips="true"])) .acm-watermark-tick:hover::after,
.acm-watermark-tick:focus-visible::after {
  opacity: 1;
  visibility: visible;
}

.acm-meter-caption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--acm-fs-pill);
  color: var(--acm-ink-muted);
  margin-bottom: 10px;
}

.acm-section {
  padding-top: 8px;
  margin-top: 8px;
  border-top: 1px solid var(--acm-border);
}

.acm-section-label {
  font-size: var(--acm-fs-pill);
  font-weight: 600;
  color: var(--acm-ink-muted);
  margin-bottom: 5px;
  letter-spacing: 0.01em;
}

.acm-kv-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
}

.acm-kv {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.acm-k {
  font-size: var(--acm-fs-base);
  color: var(--acm-ink-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.acm-v {
  font-size: var(--acm-fs-base);
  font-weight: 600;
  color: var(--acm-ink);
  white-space: nowrap;
  flex-shrink: 0;
  text-align: right;
}

.acm-v-sub {
  font-size: var(--acm-fs-sm);
  font-weight: 500;
  color: var(--acm-ink-muted);
  margin-left: 4px;
}

.acm-footer-pill {
  margin-top: 10px;
  padding: 6px 9px;
  border-radius: 8px;
  background: var(--acm-well);
  border: 1px solid var(--acm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.acm-summary-text {
  font-size: var(--acm-fs-pill);
  font-weight: 550;
  color: var(--acm-ink-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acm-actions {
  display: flex;
  position: sticky;
  bottom: -12px;
  padding-block: 5px 8px;
  z-index: 3;
  background: var(--acm-surface);
  align-items: center;
  gap: 6px;
  margin-top: 9px;
}

.acm-actions .acm-btn {
  flex: 1;
}

.acm-minibar-wrap {
  margin-top: 6px;
  margin-bottom: 6px;
}

.acm-minibar-svg {
  width: 100%;
  height: 10px;
  border-radius: 5px;
  display: block;
  overflow: hidden;
}

.acm-top3-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 5px;
}

.acm-top3-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--acm-fs-sm);
}

.acm-top3-left {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.acm-top3-swatch {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  flex-shrink: 0;
}

.acm-handoff-banner {
  margin-top: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--acm-danger-border);
  background: var(--acm-danger-tint);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
`.trim();
}

/**
 * Shadow DOM stylesheet for the Top-Right Header Status Cluster, WCO spacer,
 * narrow-window overflow menu, and Model Quota Board Popover.
 */
export function getTopBarOverlayCss(): string {
    return `${getSharedOverlayThemeCss()}

:host {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  min-width: 0;
  max-width: min(100%, calc(100vw - 20px));
  gap: 5px;
  -webkit-app-region: no-drag;
  position: relative;
}

:host([data-anchor-tier="pane-toolbar"]) {
  margin-right: 4px;
}

:host([data-anchor="fixed"]) {
  /* Keep the window-control spacer on the physical right under RTL ancestors. */
  direction: ltr;
  position: fixed;
  top: 6px;
  right: 10px;
  z-index: 2147483000;
}

.acm-bar-cluster {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
  gap: 4px;
  padding: 2px 4px;
  border-radius: 8px;
  border: 1px solid var(--acm-border);
  background: var(--acm-surface);
  -webkit-app-region: no-drag;
}

.acm-bar-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: var(--acm-pill-h);
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--acm-ink);
  font-family: var(--acm-sans);
  font-size: var(--acm-fs-pill);
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms var(--acm-ease), border-color 140ms var(--acm-ease);
}

.acm-bar-pill[data-view="quota"] { min-width: 0; }
.acm-bar-pill[data-view="quota"] span:first-of-type {
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 4ch;
}
.acm-bar-cluster.is-narrow [data-view="quota"] .acm-bar-tag { display: none; }
:host([data-density="detailed"]) .is-roomy [data-caption]::after,
:host([data-density="detailed"]) .is-narrow [data-brief]::after {
  content: attr(data-caption);
  font-weight: 500;
  color: var(--acm-ink-secondary);
}
:host([data-density="detailed"]) .is-narrow [data-brief]::after {
  content: attr(data-brief);
  overflow: hidden;
  text-overflow: ellipsis;
}
.acm-bar-pill + .acm-bar-pill:not(:hover):not(.is-active) {
  border-inline-start: 1px solid var(--acm-border);
  border-start-start-radius: 0;
  border-end-start-radius: 0;
}

.acm-bar-pill:hover {
  background: var(--acm-hover);
  border-color: var(--acm-border-strong);
}

.acm-bar-pill.is-active {
  background: var(--acm-accent-tint);
  border-color: var(--acm-accent-border);
}

.acm-bar-pill:focus-visible {
  outline: 2px solid var(--ed-focus);
  outline-offset: 1px;
}

.acm-bar-pill.is-hidden {
  display: none;
}

.acm-bar-cluster.is-sizing .acm-bar-pill:not([data-team-pill]) {
  display: inline-flex;
  flex: none;
}

[data-quota-scope] span:first-of-type { direction: ltr; }
.acm-bar-cluster.is-tight:not(.is-sizing) .acm-bar-pill {
  padding-inline: 2px;
  gap: 2px;
}

.acm-bar-tag {
  font-size: var(--acm-fs-pill);
  font-weight: 500;
  color: var(--acm-ink-secondary);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.acm-bar-pill.is-warn {
  color: var(--acm-warn);
}

.acm-bar-pill.is-danger {
  color: var(--acm-danger);
}

.acm-mini-ring {
  width: 14px;
  height: 14px;
  display: block;
  overflow: visible;
  flex-shrink: 0;
}

.acm-mini-track {
  fill: none;
  stroke: var(--acm-track);
  stroke-width: 2.2;
}

.acm-mini-arc {
  fill: none;
  stroke: var(--quota-color);
  stroke-width: 2.2;
  stroke-linecap: butt;
  transition: stroke-dashoffset 220ms var(--acm-ease), stroke 180ms var(--acm-ease);
}

[data-view="context"] .acm-mini-arc:not(.is-warn):not(.is-danger) { stroke: var(--ed-ring); }
.acm-mini-arc.is-warn { stroke: var(--ed-warn); }
.acm-mini-arc.is-danger { stroke: var(--ed-danger); }

.q-elapsed-halo {
  stroke: var(--ed-surface);
  stroke-width: 2.4;
  stroke-linecap: round;
}

.q-elapsed-core {
  stroke: var(--ed-ink);
  stroke-width: 1.2;
  stroke-linecap: round;
}

.acm-cache-dot {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  background: var(--ed-ink-faint);
  flex-shrink: 0;
}

.acm-cache-dot.is-hit { background: var(--ed-good); }
.acm-cache-dot.is-partial { background: var(--ed-accent); }
.acm-cache-dot.is-miss { background: var(--ed-warn); }
.acm-cache-dot.is-cold { background: var(--ed-chrome-sub); }

:host([data-density="minimal"]) .acm-bar-tag {
  display: none;
}

:host([data-density="minimal"]) .acm-bar-pill {
  padding: 0 5px;
  gap: 3px;
}

.acm-wco-spacer {
  display: none;
  flex-shrink: 0;
  height: 1px;
  pointer-events: none;
}

.acm-overflow-menu {
  position: fixed;
  inset: auto;
  margin: 0;
  z-index: 2147483605;
  min-width: 196px;
  padding: 6px;
  border-radius: 10px;
  border: 1px solid var(--acm-border-strong);
  background: var(--acm-surface);
  box-shadow: var(--acm-shadow);
  display: none;
}

.acm-overflow-menu.is-open {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.acm-overflow-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  font-family: var(--acm-sans);
  font-size: var(--acm-fs-pill);
  color: var(--acm-ink-secondary);
  text-align: left;
  cursor: pointer;
  transition: background 140ms var(--acm-ease), border-color 140ms var(--acm-ease), color 140ms var(--acm-ease);
}

.acm-overflow-row:hover {
  background: var(--acm-hover);
  border-color: var(--acm-border-strong);
  color: var(--acm-ink);
}

.acm-overflow-row:focus-visible {
  outline: 2px solid var(--ed-focus);
  outline-offset: 1px;
}

.acm-overflow-row strong {
  color: var(--acm-ink);
  font-weight: 600;
  white-space: nowrap;
}

.acm-quota-popover {
  position: fixed;
  inset: auto;
  margin: 0;
  z-index: 2147483610;
  width: min(444px, calc(100vw - 20px));
  max-height: min(620px, calc(100vh - 56px));
  overflow-y: auto;
  padding: 14px 16px 13px;
  border-radius: 12px;
  border: 1px solid var(--acm-border-strong);
  background: var(--acm-surface);
  box-shadow: var(--acm-shadow);
  color: var(--acm-ink);
  display: none;
}

.acm-quota-popover.is-open {
  display: block;
}

.acm-qp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--acm-border);
}

.acm-qp-title {
  font-size: var(--acm-fs-lg);
  font-weight: 650;
  letter-spacing: -0.01em;
}

.acm-qp-meta {
  font-size: var(--acm-fs-sm);
  color: var(--acm-ink-muted);
  margin-top: 2px;
}

.acm-qp-head-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.acm-qp-tabs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 3px;
  margin-top: 10px;
  padding: 3px;
  border-radius: 8px;
  background: var(--acm-well);
  border: 1px solid var(--acm-border);
}

.acm-qp-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 26px;
  padding: 3px 0;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--acm-ink-secondary);
  font-family: var(--acm-sans);
  font-size: clamp(11px, 3.3vw, var(--acm-fs-pill));
  font-weight: 550;
  cursor: pointer;
  white-space: normal;
  word-break: keep-all;
  letter-spacing: -0.015em;
  text-wrap: balance;
  transition: background 140ms var(--acm-ease), border-color 140ms var(--acm-ease), color 140ms var(--acm-ease);
}

.acm-qp-tab:hover {
  background: var(--acm-hover);
  color: var(--acm-ink);
}

.acm-qp-tab.is-active {
  background: var(--acm-accent-tint);
  border-bottom: 2px solid var(--acm-accent);
  color: var(--ed-accent-text);
  font-weight: 650;
}

.acm-qp-tab:focus-visible {
  outline: 2px solid var(--ed-focus);
  outline-offset: 1px;
}

.acm-qp-body {
  display: flex;
  flex-direction: column;
}

.acm-qp-section {
  margin-top: 11px;
}

.acm-qp-section + .acm-qp-section, .acm-pool-card + .acm-pool-card {
  padding-top: 10px;
  border-top: 1px solid var(--acm-border);
}

.acm-qp-head, .acm-qp-session-model, .acm-qp-bar-meta, .acm-pool-top, .acm-pool-right,
.acm-meter-caption, .acm-qp-kv-row, .acm-qp-head-actions, .acm-qp-hero-metric-row {
  flex-wrap: wrap;
}
.acm-pool-right, .acm-qp-head-actions, .acm-qp-bar-meta .acm-v, .acm-qp-kv-row .acm-v {
  max-width: 100%;
  white-space: normal;
}
.acm-qp-bar-meta .acm-k { white-space: normal; }
.acm-qp-bar-row + .acm-qp-bar-row { margin-top: 4px; }

.acm-qp-section-title {
  font-size: var(--acm-fs-pill);
  font-weight: 600;
  color: var(--acm-ink-muted);
  margin-bottom: 7px;
}

.acm-k {
  font-size: var(--acm-fs-base);
  color: var(--acm-ink-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.acm-v {
  font-size: var(--acm-fs-base);
  font-weight: 600;
  color: var(--acm-ink);
  white-space: nowrap;
  flex-shrink: 0;
  text-align: right;
}

.acm-v-sub {
  font-size: var(--acm-fs-sm);
  font-weight: 500;
  color: var(--acm-ink-muted);
  margin-left: 4px;
}

.acm-qp-hero-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.acm-qp-hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.acm-qp-hero-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--acm-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.acm-qp-hero-metric-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.acm-qp-hero-value {
  font-size: var(--acm-fs-hero);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: var(--acm-ink);
}

.acm-qp-hero-value.is-accent { color: var(--ed-highlight); }
.acm-qp-hero-value.is-good { color: var(--acm-good); }
.acm-qp-hero-value.is-warn { color: var(--acm-warn); }
.acm-qp-hero-value.is-danger { color: var(--acm-danger); }

.acm-qp-hero-unit {
  font-size: var(--acm-fs-pill);
  font-weight: 550;
  color: var(--acm-ink-muted);
  margin-left: 5px;
}

.acm-qp-hero-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--acm-fs-pill);
  color: var(--acm-ink-muted);
}

.acm-qp-meter-wrap {
  position: relative;
  height: 7px;
  border-radius: 9999px;
  background: var(--acm-track);
  overflow: visible;
}

.acm-qp-meter-fill {
  height: 100%;
  border-radius: 2px;
  background: var(--ed-meter);
  transition: width 220ms var(--acm-ease), background 180ms var(--acm-ease);
}

.acm-qp-meter-fill.is-warn { background: var(--acm-warn-fill); }
.acm-qp-meter-fill.is-danger { background: var(--acm-danger-fill); }

.acm-qp-watermark-tick {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 10px;
  transform: translateX(-5px);
  background: transparent;
  pointer-events: auto;
  cursor: help;
  z-index: 2;
}

.acm-qp-watermark-tick::before {
  content: "";
  position: absolute;
  top: 1px;
  bottom: 1px;
  left: 50%;
  width: 2px;
  border-radius: 1px;
  transform: translateX(-1px);
  pointer-events: none;
}

.acm-qp-watermark-tick.is-compaction::before {
  background: var(--acm-warn);
}

.acm-qp-watermark-tick.is-tier200k::before {
  background: var(--acm-ink-muted);
}

.acm-qp-watermark-tick:focus-visible {
  outline: 1.5px solid var(--ed-focus);
  outline-offset: 1px;
  border-radius: 3px;
}

.acm-qp-watermark-tick::after {
  content: attr(data-tooltip);
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: 280px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--acm-border-strong);
  background: var(--acm-surface-solid);
  color: var(--acm-ink);
  font-family: var(--acm-sans);
  font-size: var(--acm-fs-pill);
  font-weight: 550;
  line-height: 1.3;
  white-space: normal;
  text-align: left;
  box-shadow: var(--acm-shadow);
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: 20;
  transition: opacity 120ms var(--acm-ease);
}

.acm-qp-watermark-tick.is-align-left::after {
  left: 0;
  right: auto;
  transform: none;
}

.acm-qp-watermark-tick.is-align-right::after {
  left: auto;
  right: 0;
  transform: none;
}

:host(:not([data-hide-hover-tips="true"])) .acm-qp-watermark-tick:hover::after,
.acm-qp-watermark-tick:focus-visible::after {
  opacity: 1;
  visibility: visible;
}

.acm-qp-stat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.acm-qp-stat-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.acm-qp-stat-label {
  font-size: var(--acm-fs-pill);
  color: var(--acm-ink-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.acm-qp-stat-val {
  font-size: 13px;
  font-weight: 650;
  color: var(--acm-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.acm-qp-stat-sub {
  font-size: var(--acm-fs-pill);
  color: var(--acm-ink-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.acm-qp-kv-card {
  display: flex;
  flex-direction: column;
}

.acm-qp-kv-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px solid var(--acm-border);
  min-width: 0;
}

.acm-qp-kv-row:last-child {
  border-bottom: none;
}

.acm-qp-roi-row {
  margin-top: 7px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--acm-accent-tint);
  border: 1px solid var(--acm-accent-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--acm-fs-pill);
  color: var(--acm-ink);
}

.acm-qp-roi-label {
  font-weight: 600;
  color: var(--acm-accent-text);
  white-space: nowrap;
  flex-shrink: 0;
}

.acm-qp-roi-val {
  font-weight: 600;
  color: var(--acm-ink);
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acm-qp-session-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.acm-qp-session-model {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
}

.acm-qp-bar-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.acm-qp-bar-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--acm-fs-pill);
}

.acm-qp-track {
  height: 6px;
  border-radius: 2px;
  background: var(--acm-track);
  overflow: hidden;
}

.acm-qp-fill {
  height: 100%;
  background: var(--quota-color);
  transition: width 220ms var(--acm-ease);
}

.acm-qp-fill.is-warn { background: var(--acm-warn-fill); }
.acm-qp-fill.is-danger { background: var(--acm-danger-fill); }
.acm-qp-fill.is-unknown { background: var(--acm-border-strong); }

.acm-pool-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.acm-pool-card.is-current .acm-pool-name {
  color: var(--acm-accent-text);
}

.acm-pool-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 5px;
}

.acm-pool-name {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--acm-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.acm-pool-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.acm-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.acm-model-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--acm-border);
  background: var(--acm-surface-solid);
  color: var(--acm-ink-secondary);
  font-size: 10px;
  font-weight: 500;
}

.acm-qp-footer {
  margin-top: 11px;
  padding-top: 9px;
  border-top: 1px solid var(--acm-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: var(--acm-fs-pill);
  color: var(--acm-ink-muted);
}

.acm-sparkline-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}

.acm-sparkline-card {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--acm-well);
  border: 1px solid var(--acm-border);
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.acm-sparkline-svg {
  width: 100%;
  height: 28px;
  display: block;
  overflow: visible;
}

.acm-waterfall-svg {
  width: 100%;
  height: 10px;
  border-radius: 5px;
  display: block;
  overflow: hidden;
}

.acm-waterfall-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-top: 5px;
  font-size: 10px;
  color: var(--acm-ink-muted);
}
`.trim();
}

/**
 * Deterministic content-hash build identifier combining the independently bundled
 * CDP overlay JS runtime and both Shadow DOM stylesheets so same-version rebuilds
 * cleanly hot-reinject instead of skipping on semver equality.
 */
function computeCdpOverlayBuildId(): string {
    return createHash('sha256')
        .update(CDP_OVERLAY_CLIENT_BUILD_ID + '\n' + getComposerOverlayCss() + '\n' + getTopBarOverlayCss(), 'utf8')
        .digest('hex')
        .slice(0, 16);
}

export const CDP_OVERLAY_BUILD_ID: string = /*#__PURE__*/ computeCdpOverlayBuildId();

/**
 * Build the idempotent Shadow DOM runtime bootstrap script evaluated in the Antigravity Hub page.
 * Consumes the independently typechecked & esbuild-bundled browser client
 * (`src/client/browser/cdp-overlay-main.ts`) and installs `window.__ACM_CDP_OVERLAY_V1__`
 * with `.applyState(payload, toggles)`, `.unmount(slot)`, `.getStatus()`, and `.buildId`.
 *
 * Strictly Trusted-Types safe: uses ZERO `innerHTML`, `outerHTML`, `insertAdjacentHTML`,
 * `document.write`, `eval`, or `new Function`.
 */
export function buildOverlayBootstrapScript(config: CdpOverlayBootstrapConfig = {}): string {
    const scriptVersion = config.scriptVersion || CDP_OVERLAY_SCRIPT_VERSION;
    const buildId = config.buildId || CDP_OVERLAY_BUILD_ID;
    const composerHostId = config.composerHostId || CDP_COMPOSER_HOST_ID;
    const topBarHostId = config.topBarHostId || CDP_TOPBAR_HOST_ID;
    const composerCss = getComposerOverlayCss();
    const topBarCss = getTopBarOverlayCss();

    const runtimeConfig = {
        globalKey: CDP_RUNTIME_GLOBAL_KEY,
        scriptVersion,
        buildId,
        composerHostId,
        topBarHostId,
        composerCss,
        topBarCss,
    };

    return `(function(){${CDP_OVERLAY_CLIENT_BUNDLE};return __ACM_CDP_OVERLAY_FACTORY__.mountCdpOverlayRuntime(${safeJsonForScript(runtimeConfig)});})();`;
}

export interface OverlayUpdateScriptOptions {
    expectedBuildId?: string;
    paint?: string | null;
}

/** Node only. Resolve both polarities before the per-target envelope is trimmed. */
export function overlayPaint(payload: CdpOverlayBoundedEnvelope): string | null {
    if (!('paletteView' in payload) || !Object.hasOwn(payload, 'paletteView')) { return null; }
    const view = parsePaletteView(payload.paletteView);
    if (!view) { return null; }
    if (view.base === 'neon' && !Object.keys(view.light).length && !Object.keys(view.dark).length) {
        return null;
    }
    const theme = payload.v2?.effectiveTheme || payload.effectiveTheme || payload.theme || 'auto';
    const print = theme === 'paper' || theme === 'ink' || (theme === 'auto' && payload.autoThemePair === 'paper-ink');
    const pattern = payload.v2?.a11yPatternOverlay === true || payload.a11yPatternOverlay === true;
    let hex = '';
    const modes = print ? ['paper', 'ink'] as const : ['light', 'dark'] as const;
    for (const mode of modes) {
        // A one-sided Neon edit must leave the opposite side on its original
        // stylesheet, including print, pattern and translucent badge rules.
        const paint = resolveNativePalette(view, mode, pattern);
        if (!paint) {
            hex += '000000'.repeat(Object.keys(CDP_PAINT_SLOTS).length);
            continue;
        }
        const { colors, outerWeek } = paint;
        for (const role of Object.values(CDP_PAINT_SLOTS)) {
            const rgb = role === 'outerWeek' ? outerWeek : colors[role];
            if (!/^#[0-9a-fA-F]{6}$/.test(rgb)) { return null; }
            hex += rgb.slice(1);
        }
    }
    const paint = '1' + Buffer.from(hex, 'hex').toString('base64');
    return validOverlayPaint(paint) ? paint : null;
}

export interface OverlayActionReceiptScriptOptions {
    globalKey?: string;
}

/** Deliver a binding receipt to the current overlay, without evaluating page-supplied code. */
export function buildOverlayActionReceiptScript(
    receipt: CdpOverlayActionReceipt,
    options: OverlayActionReceiptScriptOptions = {},
): string {
    return `(function() {
  var rt = window[${safeJsonForScript(options.globalKey || CDP_RUNTIME_GLOBAL_KEY)}];
  var delivered = false;
  if (rt && typeof rt.deliverActionResult === 'function') {
    try { delivered = Boolean(rt.deliverActionResult(${safeJsonForScript(receipt)})); } catch (_e) {}
  }
  return { ok: delivered, origin: window.location && window.location.origin || '' };
})();`;
}

/**
 * Build the lightweight incremental state-update expression evaluated via CDP `Runtime.evaluate`.
 */
export function buildOverlayUpdateScript(
    payload: CdpOverlayPayload | CdpOverlayBoundedEnvelope,
    toggles: CdpOverlayToggles,
    options: OverlayUpdateScriptOptions = {},
): string {
    // Direct callers can pass the private, even non-enumerable view. Only the
    // manager may omit an unchanged paint after a successful delivery.
    const { paletteView: _view, paletteProfile: _profile, paint: _paint, ...business } =
        payload as CdpOverlayExtendedPayload & { paint?: unknown; paletteProfile?: unknown };
    const paint = Object.hasOwn(options, 'paint') ? options.paint : overlayPaint(payload);
    const buildCheck = options.expectedBuildId
        ? `if (rt.buildId !== ${safeJsonForScript(options.expectedBuildId)}) { return { ok: false, missingRuntime: true, buildIdMismatch: true }; }`
        : '';
    return `(function() {
  var rt = window[${safeJsonForScript(CDP_RUNTIME_GLOBAL_KEY)}];
  if (!rt || typeof rt.applyState !== 'function') { return { ok: false, missingRuntime: true }; }
  ${buildCheck}
  return rt.applyState(${safeJsonForScript(business)}, ${safeJsonForScript({
      appComposerRingEnabled: Boolean(toggles.appComposerRingEnabled),
      appTopBarEnabled: Boolean(toggles.appTopBarEnabled),
      paint: paint === undefined || validOverlayPaint(paint) ? paint : null,
  })});
})();`;
}

/**
 * Build the guaranteed-cleanup unmount expression evaluated when toggles turn off or on dispose.
 * Removes Shadow DOM roots even if the runtime global is absent.
 */
export function buildOverlayUnmountScript(
    slot: 'composer' | 'topbar' | 'all' = 'all',
): string {
    return `(function() {
  var slot = ${safeJsonForScript(slot)};
  var rt = window[${safeJsonForScript(CDP_RUNTIME_GLOBAL_KEY)}];
  if (rt && typeof rt.unmount === 'function') {
    try { rt.unmount(slot); } catch (_e) {}
  }
  var ids = slot === 'composer'
    ? [${safeJsonForScript(CDP_COMPOSER_HOST_ID)}]
    : (slot === 'topbar'
      ? [${safeJsonForScript(CDP_TOPBAR_HOST_ID)}]
      : [${safeJsonForScript(CDP_COMPOSER_HOST_ID)}, ${safeJsonForScript(CDP_TOPBAR_HOST_ID)}]);
  for (var i = 0; i < ids.length; i++) {
    var node = document.getElementById(ids[i]);
    if (node && node.parentNode) { node.parentNode.removeChild(node); }
  }
  return { ok: true, unmounted: slot };
})();`;
}

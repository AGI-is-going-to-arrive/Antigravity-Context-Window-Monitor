// ─── WebView Panel Base Styles ────────────────────────────────────────────────
// Structural layout primitives and shared component geometry for the WebView
// monitor panel. See buildMonitorShellHtml for the order of shared and tab styles.

export function getStyles(): string {
    return `
        :root {
            --radius-full: 9999px;
            --space-2: 8px;
            --space-3: 12px;
            --z-sticky: 200;
            --font-mono: var(--vscode-editor-font-family, ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace);
        }

        * {
            margin: 0;
            padding: 0;
        }

        body {
            -webkit-tap-highlight-color: transparent;
            -webkit-font-smoothing: antialiased;
        }
        :where(button, summary, select, a) {
            touch-action: manipulation;
        }
        html {
            scrollbar-color: var(--ed-control-border) var(--ed-surface);
            scrollbar-width: thin;
        }

        /* ─── Thin Themed Scrollbar ─── */
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb {
            background: var(--ed-border-strong);
            border-radius: var(--radius-full);
            transition: background var(--ed-dur-fast) var(--ed-ease);
        }
        @media (hover: hover) {
            ::-webkit-scrollbar-thumb:hover {
                background: var(--ed-ink-muted);
            }
        }

        /* ─── Scrollbar Hide Mode ─── */
        html[data-hide-scrollbar="true"],
        html[data-hide-scrollbar="true"] body,
        html[data-hide-scrollbar="true"] * {
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
        }
        html[data-hide-scrollbar="true"]::-webkit-scrollbar,
        html[data-hide-scrollbar="true"] body::-webkit-scrollbar,
        html[data-hide-scrollbar="true"] *::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
            background: transparent !important;
        }

        /* ─── Kill Native Number Spinners ─── */
        input[type="number"]::-webkit-inner-spin-button,
        input[type="number"]::-webkit-outer-spin-button {
            -webkit-appearance: none;
            margin: 0;
        }
        input[type="number"] {
            appearance: textfield;
            -moz-appearance: textfield;
        }

        /* ─── Icons ─── */
        .icon { width: 14px; height: 14px; flex-shrink: 0; }

        /* ─── Empty State Messages ─── */
        .empty-msg {
            display: flex;
            align-items: center;
            gap: var(--space-2);
            margin: var(--space-3) 0;
            padding: 12px 14px;
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            font-size: 0.92em;
            color: var(--ed-ink-muted);
            line-height: 1.54;
        }
        .empty-msg::before {
            content: '';
            flex-shrink: 0;
            width: 15px;
            height: 15px;
            color: var(--ed-accent);
            background: currentColor;
            -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Ccircle cx='12' cy='12' r='10'/%3E%3Cline x1='12' y1='16' x2='12' y2='12'/%3E%3Cline x1='12' y1='8' x2='12.01' y2='8'/%3E%3C/svg%3E") center / contain no-repeat;
            mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'%3E%3Ccircle cx='12' cy='12' r='10'/%3E%3Cline x1='12' y1='16' x2='12' y2='12'/%3E%3Cline x1='12' y1='8' x2='12.01' y2='8'/%3E%3C/svg%3E") center / contain no-repeat;
        }

        /* ─── End-of-Content Sentinel ─── */
        .eoc-sentinel {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 12px;
            padding: 20px 0 8px;
            margin-top: 16px;
            opacity: 0;
            transition: opacity 260ms var(--ed-ease);
            pointer-events: none;
            user-select: none;
        }
        .eoc-sentinel.eoc-visible { opacity: 1; }
        .eoc-sentinel.eoc-no-transition { transition: none; }
        .eoc-sentinel::before,
        .eoc-sentinel::after {
            content: '';
            flex: 1;
            height: 1px;
            background: var(--ed-border);
        }
        .eoc-sentinel-text {
            font-size: 0.85em;
            color: var(--ed-ink-muted);
            white-space: nowrap;
        }
        body[data-hide-eoc="true"] .eoc-sentinel {
            display: none;
        }

        /* ─── Sticky Masthead & Tab Chrome ─── */
        .panel-topbar {
            position: sticky;
            top: 0;
            z-index: var(--z-sticky);
            display: grid;
            grid-template-columns: minmax(0, 1fr);
            gap: 5px 14px;
            align-items: center;
            padding: 7px max(var(--ed-gutter), (100% - var(--ed-column)) / 2);
            background: var(--ed-surface);
            border-bottom: 1px solid var(--ed-border);
            transition: border-color 180ms var(--ed-ease);
        }
        .panel-topbar.scrolled {
            border-bottom-color: var(--ed-border-strong);
        }

        .topbar-title {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 5px 10px;
            min-width: 0;
        }
        .topbar-title-left {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
        }
        .topbar-title h1 {
            display: flex;
            align-items: center;
            gap: 7px;
            font-family: var(--ed-numbers);
            font-size: clamp(15px, 1.5vw, 18px);
            font-weight: 620;
            letter-spacing: -0.02em;
            line-height: 1.35;
            color: var(--ed-ink);
            min-width: 0;
            overflow-wrap: anywhere;
        }
        .topbar-title h1 .icon {
            color: var(--ed-accent);
            width: 20px;
            height: 20px;
        }
        .topbar-brand-text {
            min-width: 0;
        }

        .header-actions {
            display: flex;
            align-items: center;
            gap: 4px;
            max-width: 100%;
        }

        .update-time {
            color: var(--ed-ink-muted);
            font-size: 0.88em;
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
            padding-inline-start: 4px;
        }

        .paused-indicator {
            display: inline-flex;
            align-items: center;
            padding: 1px 6px;
            border-radius: var(--ed-radius-xs);
            background: var(--ed-accent-tint);
            border: 1px solid var(--ed-accent-border);
            color: var(--ed-accent-text);
            font-size: 0.86em;
            font-weight: 600;
            margin-inline-end: 6px;
        }

        .lang-switcher { flex-shrink: 0; }
        .lang-btn {
            padding: 2px 8px;
            min-height: 24px;
            white-space: nowrap;
            transition: background-color var(--ed-dur-fast) var(--ed-ease);
        }

        /* ─── Action & Toolbar Buttons ─── */
        .action-btn {
            appearance: none;
            min-height: var(--ed-control-height);
            padding: 4px 11px;
            max-width: 100%;
            background: var(--ed-surface);
            color: var(--ed-ink);
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            column-gap: 0;
            font-family: inherit;
            font-size: 12.5px;
            font-weight: 550;
            line-height: 1.35;
            overflow-wrap: anywhere;
            transition: background var(--ed-dur-fast) var(--ed-ease),
                        color var(--ed-dur-fast) var(--ed-ease),
                        border-color var(--ed-dur-fast) var(--ed-ease),
                        transform 100ms var(--ed-ease);
        }
        .action-btn[hidden] { display: none !important; }
        .panel-topbar .action-btn {
            width: 30px;
            height: 30px;
            min-height: 30px;
            padding: 0;
            background: transparent;
            border-color: transparent;
            color: var(--ed-ink-secondary);
        }
        .panel-topbar .action-btn.paused,
        .panel-topbar #displayPrivacyToggle[aria-pressed="true"],
        .panel-topbar .topbar-util-btn.active,
        .panel-topbar .topbar-util-btn[aria-pressed="true"] {
            color: var(--ed-accent-text);
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
        }
        .panel-topbar #displayPrivacyToggle { flex-shrink: 0; }
        .panel-topbar #displayPrivacyToggle[aria-busy="true"] { cursor: progress; }
        .panel-topbar #displayPrivacyToggle svg[fill="none"] { fill: none; }
        .action-btn svg {
            width: 16px;
            height: 16px;
            fill: currentColor;
            flex-shrink: 0;
        }
        .action-btn > svg:first-child:not(:last-child) { margin-inline-end: 6px; }
        .action-btn > svg:last-child:not(:first-child) { margin-inline-start: 6px; }
        .action-btn:active:not(:disabled) { transform: scale(0.98); }
        .action-btn:disabled {
            cursor: not-allowed;
            color: var(--ed-ink-muted);
        }

        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .action-btn.spinning svg { animation: spin 550ms var(--ed-ease); }

        /* Put the session controls between identity and actions only when all fit. */
        @media (min-width: 1120px) {
            .panel-topbar { grid-template-columns: auto minmax(0, 1fr) auto; }
            .panel-topbar:has(.paused-indicator) .acct-popover-trigger > span:not(.acct-popover-dot) {
                position: absolute;
                width: 1px;
                height: 1px;
                clip-path: inset(50%);
            }
            .topbar-title { display: contents; }
            .topbar-title-left { grid-area: 1 / 1; }
            .masthead-context-bar { grid-area: 1 / 2; }
            .panel-topbar:has(.stale-badge) .masthead-context-bar { grid-area: 2 / 1 / 3 / -1; }
            [data-lang="both"] .panel-topbar :is(.topbar-brand-text, .acct-popover-trigger > span:not(.acct-popover-dot), .lock-main-btn > span) {
                display: grid;
                line-height: 1.15;
                text-align: start;
            }
            [data-lang="both"] .topbar-brand-text { font-size: 15px; }
            [data-lang="both"] .panel-topbar :is(.topbar-title-left, .lock-main-btn) .bi-sep { display: none; }
            [data-lang="both"] .panel-topbar :is(.topbar-title-left, .lock-main-btn) .bi-zh {
                font-size: 11px;
                font-weight: 450;
            }
            .header-actions { grid-area: 1 / 3; }
            .tab-bar-wrapper { grid-column: 1 / -1; }
        }

        /* Keep a single row, with room for the longer usage label. */
        .tab-bar-wrapper {
            display: flex;
            align-items: center;
            position: relative;
            min-width: 0;
            max-width: 100%;
            overflow-x: clip;
        }
        .tab-bar {
            display: grid;
            grid-template-columns: repeat(7, minmax(0, 1fr));
            align-items: stretch;
            gap: clamp(2px, .5vw, 6px);
            padding: 0;
            position: relative;
            overflow: hidden;
            flex: 1;
            min-width: 0;
        }
        .tab-slider {
            position: absolute;
            top: auto;
            bottom: 4px;
            clip-path: inset(0 37% round 2px);
            height: 1px;
            border-radius: 2px 2px 0 0;
            background: var(--ed-accent);
            transition: left 200ms var(--ed-ease), width 200ms var(--ed-ease), opacity 150ms ease;
            pointer-events: none;
            z-index: 2;
        }
        .tab-btn {
            appearance: none;
            background: transparent;
            border: none;
            color: var(--ed-ink-secondary);
            font-family: inherit;
            font-size: clamp(13px, 1.25vw, 15px);
            font-weight: 520;
            min-height: 39px;
            padding: 3px 2px;
            line-height: 1.14;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 7px;
            min-width: 0;
            border-radius: var(--ed-radius-sm);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            position: relative;
            z-index: 1;
            transition: color var(--ed-dur-fast) var(--ed-ease), background var(--ed-dur-fast) var(--ed-ease);
        }
        .tab-btn .tab-label,
        .tab-btn .tab-label-wide { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .tab-btn .tab-label-short { display: none; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .tab-btn .tab-icon { display: inline-flex; width: 1.2em; height: 1.2em; flex-shrink: 0; }
        .tab-btn .tab-icon svg { width: 100%; height: 100%; }
        .tab-btn.active,
        .tab-btn[aria-selected="true"] {
            color: var(--ed-accent-text);
            background: var(--ed-soft);
            font-weight: 650;
        }
        .tab-btn:focus-visible {
            outline: 2px solid var(--ed-focus);
            outline-offset: -2px;
        }
        .tab-btn:active { transform: scale(0.98); }

        /* Narrow 360x800 AUX_PANE 7-Tab Responsive Layout: 14px icon + short label, 0 horizontal overflow */
        #globalSessionPicker {
            flex: 1 1 180px;
            min-width: min(180px, 100%);
            max-width: 100%;
        }
        @media (min-width: 761px) {
            .tab-bar { grid-template-columns: repeat(4, minmax(0, 1fr)) minmax(0, 1.28fr) repeat(2, minmax(0, 1fr)); }
            .tab-label-wide:has(.bi-zh) { display: grid; }
            .tab-btn .bi-sep { display: none; }
        }
        @media (min-width: 761px) and (max-width: 860px) {
            .tab-btn { font-size: 12px; gap: 4px; }
        }
        @media (max-width: 760px) {
            .panel-topbar {
                padding-block: 5px;
                gap: 4px;
            }
            .tab-bar { gap: 1px; }
            .tab-slider { bottom: 3px; }
            .tab-btn .tab-icon { width: 14px; height: 14px; }
            .tab-btn {
                flex-direction: column;
                gap: 2px;
                padding: 4px 1px 6px;
                font-size: 11.5px;
                line-height: 1.2;
                min-height: 40px;
            }
            /* Keep the full accessible name. Short labels are aria-hidden. */
            .tab-btn:has(.tab-label-short) .tab-label-wide {
                position: absolute;
                width: 1px;
                height: 1px;
                overflow: hidden;
                clip-path: inset(50%);
                white-space: nowrap;
            }
            .tab-btn .tab-label-short {
                display: block;
                max-width: 100%;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
        }
        @media (max-width: 920px) {
            [data-lang="both"] .topbar-brand-text,
            [data-lang="both"] .acct-popover-trigger > span:not(.acct-popover-dot) {
                position: absolute;
                clip-path: inset(50%);
                width: 1px;
                height: 1px;
                overflow: hidden;
            }
        }
        @media (max-width: 700px) {
            .topbar-brand-text,
            .acct-popover-trigger > span:not(.acct-popover-dot) {
                position: absolute;
                width: 1px;
                height: 1px;
                overflow: hidden;
                clip-path: inset(50%);
                white-space: nowrap;
            }
            .topbar-title { column-gap: 4px; }
            .topbar-title-left { gap: 4px; }
            .header-actions { flex: 1; justify-content: flex-end; gap: 3px; }
            .lang-switcher { margin-inline-end: auto; }
            .lang-btn { padding-inline: 5px; }
            .panel-topbar .acct-popover-trigger { padding-inline: 6px; }
            .panel-topbar .acct-popover-dot { position: absolute; top: 2px; right: 2px; }
            .update-time { padding-inline-start: 2px; font-size: 11px; }
        }
        @media (max-width: 420px) {
            .header-actions:has(#displayPrivacyToggle:not([hidden])) .update-time { display: none; }
        }
        @media (max-width: 420px) and (pointer: coarse) {
            .panel-topbar .header-actions { gap: 1px; }
            .panel-topbar .lang-btn { padding-inline: 3px; }
        }
        @media (max-width: 350px) {
            .topbar-title-left h1 { position: absolute; clip-path: inset(50%); }
            .lang-btn { padding-inline: 3px; }
        }
        @media (max-width: 310px) {
            .update-time { display: none; }
        }

        .tab-pane { display: none; }
        .tab-pane.active { display: block; }
        .tab-slot-secondary { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--ed-border); }
        .tab-slot[hidden] { display: none; }

        /* ─── Account Popover (L3 Floating Overlay) ─── */
        .acct-popover-anchor { position: relative; }
        .acct-popover-trigger {
            position: relative;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 28px;
            padding: 0 10px 0 8px;
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
            color: var(--ed-ink);
            font-family: inherit;
            font-size: 12px;
            font-weight: 550;
            cursor: pointer;
            white-space: nowrap;
            transition: background var(--ed-dur-fast) var(--ed-ease),
                        border-color var(--ed-dur-fast) var(--ed-ease),
                        color var(--ed-dur-fast) var(--ed-ease);
        }
        .acct-popover-trigger svg {
            flex-shrink: 0;
            color: var(--ed-ink-muted);
            transition: color var(--ed-dur-fast) var(--ed-ease);
        }
        .acct-popover-trigger.is-open {
            background: var(--ed-accent-tint);
            border-color: var(--ed-accent-border);
            color: var(--ed-accent-text);
        }
        .acct-popover-trigger.is-open svg { color: var(--ed-accent); }
        .acct-popover-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: var(--ed-good);
            flex-shrink: 0;
        }

        .acct-popover-dropdown {
            position: absolute;
            top: calc(100% + 6px);
            inset-inline: var(--ed-gutter);
            max-width: var(--ed-column);
            margin-inline: auto;
            z-index: 800;
            max-height: 70vh;
            overflow-y: auto;
            overscroll-behavior: contain;
            border: 1px solid var(--ed-border-strong);
            border-radius: var(--ed-radius-lg);
            background: var(--ed-surface-overlay);
            box-shadow: var(--ed-shadow-popover);
            transform-origin: top center;
            transform: translateY(-4px);
            opacity: 0;
            transition: transform 180ms var(--ed-ease),
                        opacity var(--ed-dur-fast) var(--ed-ease);
            pointer-events: none;
        }
        .acct-popover-dropdown.is-visible {
            transform: translateY(0);
            opacity: 1;
            pointer-events: auto;
        }
        .acct-popover-body { padding: 10px; }
        .acct-popover-body .acct-panel { margin-bottom: 0; }
        .acct-popover-body .acct-card { gap: 8px; padding: 10px 12px; }
        .acct-popover-body .acct-identity { flex: 1 1 140px; min-width: 140px; }
        .acct-popover-body .acct-pools { flex: 0 1 auto; min-width: 0; }
        .acct-popover-body .acct-pool-model { max-width: 180px; }

        /* ─── Cards & Sections (L1 Surface Grammar) ─── */
        .card {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            padding: 16px 18px;
            margin-bottom: 16px;
        }
        .card h2 {
            margin-bottom: 12px;
            display: flex;
            align-items: baseline;
            flex-wrap: wrap;
            column-gap: 0;
            row-gap: 4px;
        }
        .card h2 > :is(.icon, .act-icon, svg) {
            align-self: center;
            margin-inline-end: 8px;
        }
        .card.empty {
            text-align: center;
            padding: 28px 20px;
            color: var(--ed-ink-muted);
        }
        .card.empty h2 { justify-content: center; }
        .empty-desc {
            font-size: 0.94em;
            color: var(--ed-ink-muted);
            margin-top: 8px;
            line-height: 1.54;
        }
        /* ─── Generic Badges ─── */
        .badge {
            display: inline-flex;
            align-items: center;
            font-size: 11px;
            padding: 2px 8px;
            border-radius: var(--ed-radius-pill);
            font-weight: 600;
            line-height: 1.4;
            border: 1px solid var(--ed-border);
        }
        .info-badge {
            background: var(--ed-accent-tint);
            color: var(--ed-accent-text);
            border-color: var(--ed-accent-border);
        }

        /* ─── Shared Collapsible Disclosure (<details>) ─── */
        .collapsible {
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            margin-top: 8px;
            background: var(--ed-surface-well);
            overflow: hidden;
            transition: border-color var(--ed-dur-fast) var(--ed-ease);
        }
        .collapsible summary {
            cursor: pointer;
            font-size: 12.5px;
            font-weight: 550;
            padding: 9px 10px;
            color: var(--ed-ink);
            list-style: none;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            column-gap: 0;
            row-gap: 2px;
            user-select: none;
            transition: background var(--ed-dur-fast) var(--ed-ease);
        }
        .collapsible summary::-webkit-details-marker { display: none; }
        /* Keep the focus indicator inside disclosure cards with clipped edges. */
        :is(.collapsible, .profile-technical, .stg-group) > summary:focus-visible {
            outline-offset: -2px;
        }
        .collapsible summary::before {
            content: '';
            display: inline-block;
            flex-shrink: 0;
            width: 6px;
            height: 6px;
            border-right: 1.6px solid var(--ed-ink-muted);
            border-bottom: 1.6px solid var(--ed-ink-muted);
            transform: rotate(-45deg);
            margin-inline-end: 9px;
            transition: transform 160ms var(--ed-ease),
                        border-color 160ms var(--ed-ease);
        }
        .collapsible[open] > summary::before {
            transform: rotate(45deg);
            border-color: var(--ed-accent);
        }
        .details-body {
            padding: 10px 12px 12px;
            border-top: 1px solid var(--ed-border);
        }

        /* ─── Default Model & Technical Specs (Models Tab) ─── */
        .default-model {
            font-size: 0.94em;
            color: var(--ed-ink-secondary);
            display: flex;
            align-items: baseline;
            flex-wrap: wrap;
            column-gap: 0;
            row-gap: 6px;
        }
        .default-model strong {
            font-weight: 600;
            padding: 2px 9px;
            margin-inline-start: 8px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-accent-tint);
            border: 1px solid var(--ed-accent-border);
            color: var(--ed-accent-text);
            font-size: 0.94em;
            overflow-wrap: anywhere;
        }

        .model-info-section h2 {
            display: flex;
            align-items: baseline;
            flex-wrap: wrap;
            column-gap: 0;
            row-gap: 4px;
        }
        .spec-description {
            margin: 0 0 14px;
            color: var(--ed-ink-secondary);
            font-size: 0.94em;
            line-height: 1.54;
            max-width: 72ch;
        }
        .spec-catalog-summary,
        .spec-header {
            display: flex;
            align-items: center;
            gap: 9px;
            list-style: none;
            cursor: pointer;
        }
        .spec-catalog-summary::-webkit-details-marker,
        .spec-header::-webkit-details-marker { display: none; }
        .spec-catalog-summary::before,
        .spec-header::before {
            content: '';
            flex: 0 0 6px;
            height: 6px;
            box-sizing: border-box;
            border: solid currentColor;
            border-width: 0 1.5px 1.5px 0;
            transform: rotate(-45deg);
            color: var(--ed-ink-secondary);
        }
        :is(.spec-catalog, .spec-card)[open] > summary::before { transform: rotate(45deg); }
        .spec-catalog-summary { padding-block: 8px; }
        .spec-catalog-summary h2 { margin: 0; }
        .spec-count {
            font-variant-numeric: tabular-nums;
            font-size: .8em;
            color: var(--ed-ink-secondary);
            margin-inline-start: 8px;
        }
        .spec-grid {
            display: grid;
            align-items: start;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
            gap: 14px;
        }
        .spec-card {
            display: block;
            min-width: 0;
            padding: 0;
            color: var(--ed-ink);
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            overflow-wrap: anywhere;
            transition: border-color var(--ed-dur-fast) var(--ed-ease);
        }
        .spec-header { padding: 10px 14px; border-radius: inherit; }
        .spec-header:hover { background: var(--ed-surface-well); }
        .spec-header:focus-visible, .spec-catalog-summary:focus-visible {
            outline: 2px solid var(--ed-focus);
            outline-offset: -2px;
        }
        .spec-body { padding: 0 14px 14px; }
        .spec-body > .spec-provider { margin: 0 0 10px; }
        .spec-name {
            margin: 0;
            font-size: 0.875rem;
            font-weight: 600;
            line-height: 1.38;
            letter-spacing: -0.008em;
            color: var(--ed-ink);
        }
        .spec-provider {
            margin-top: 3px;
            font-size: 12px;
            line-height: 1.4;
            color: var(--ed-ink-muted);
        }
        .spec-metrics {
            display: grid;
            gap: 7px;
            margin-top: auto;
            font-size: 12.5px;
            line-height: 1.45;
        }
        .spec-metric {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 4px 12px;
            min-width: 0;
        }
        .spec-metric dt {
            flex: 1 1 110px;
            color: var(--ed-ink-muted);
        }
        .spec-metric dd {
            margin: 0;
            min-width: 0;
            max-width: 100%;
            font-weight: 550;
            color: var(--ed-ink);
        }
        .spec-limit {
            padding-bottom: 8px;
            border-bottom: 1px solid var(--ed-border);
        }
        .spec-limit dd {
            font-weight: 650;
            font-size: 1.04em;
        }
        .spec-thinking dd { font-size: 12px; }
        .spec-orchestration {
            margin-top: 12px;
            padding: 10px 12px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            font-size: 12px;
            line-height: 1.5;
            color: var(--ed-ink-secondary);
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .spec-orchestration strong { color: var(--ed-ink); }
        .spec-orchestration code {
            font-family: var(--ed-mono);
            font-size: 11.5px;
            color: var(--ed-ink);
        }
        .spec-identity {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 4px 8px;
            margin-top: 12px;
            padding-top: 10px;
            border-top: 1px solid var(--ed-border);
            line-height: 1.45;
        }
        .spec-identity code {
            min-width: 0;
            font-family: var(--ed-mono);
            font-size: 11.5px;
            color: var(--ed-ink-muted);
            overflow-wrap: anywhere;
        }
        .spec-short-id {
            flex-shrink: 0;
            padding: 1px 6px;
            border-radius: var(--ed-radius-xs);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            color: var(--ed-ink-secondary);
        }

        /* ─── Shared Model Quota Grid & Capsule Meters ─── */
        .model-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 264px), 1fr));
            gap: var(--ed-gap);
        }
        .model-card {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            padding: var(--ed-pad);
            min-width: 0;
            transition: border-color var(--ed-dur-fast) var(--ed-ease);
        }
        .model-card-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            flex-wrap: wrap;
            gap: 6px 12px;
            margin-bottom: 8px;
            min-width: 0;
        }
        .model-card-name {
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--ed-ink);
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 6px;
            min-width: 0;
            flex: 1 1 108px;
        }
        .model-card-name-text {
            min-width: 0;
            overflow-wrap: anywhere;
            word-break: break-word;
        }
        .model-card-pct {
            display: flex;
            align-items: flex-end;
            flex-direction: column;
            max-width: 100%;
            margin-inline-start: auto;
            font-variant-numeric: tabular-nums lining-nums;
            font-size: 1.125rem;
            line-height: 1.3;
            font-weight: 650;
            color: var(--ed-ink);
            overflow-wrap: anywhere;
        }
        .model-card-pct .quota-mode-badge {
            color: var(--ed-ink-secondary);
            font-weight: 500;
            font-size: 11.5px;
            text-align: end;
        }
        .model-card-pct.is-unknown {
            color: var(--ed-ink-muted);
            font-weight: 500;
            font-size: 0.875rem;
        }
        .model-tag-badge {
            font-size: 11px;
            padding: 1px 7px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-accent-tint);
            color: var(--ed-accent-text);
            border: 1px solid var(--ed-accent-border);
            font-weight: 600;
            line-height: 1.45;
            flex-shrink: 0;
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .model-card-efforts {
            margin-bottom: 8px;
            color: var(--ed-ink-muted);
            font-size: 12px;
            overflow-wrap: anywhere;
        }
        .model-quota-members {
            list-style: none;
            padding: 0;
            margin: 0 0 10px;
        }
        .model-quota-members li {
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: baseline;
            gap: 4px 10px;
            padding: 3px 0;
            font-size: 12.5px;
            color: var(--ed-ink-secondary);
            overflow-wrap: anywhere;
        }
        .model-quota-members .model-card-efforts {
            font-size: 11.5px;
            margin: 0;
            color: var(--ed-ink-muted);
        }
        .quota-bar-wrap {
            position: relative;
            height: 9px;
            background: var(--ed-track);
            border-radius: var(--ed-radius-pill);
            overflow: hidden;
            margin: 8px 0 6px;
        }
        .quota-bar-wrap.is-unknown {
            outline: 1px dashed var(--ed-unknown);
            outline-offset: -1px;
        }
        .quota-bar {
            height: 100%;
            border-radius: 0;
            background: var(--quota-color, var(--ed-short));
        }
        :where([data-quota-window="weekly"], [data-quota-horizon="7d"], [data-quota-effective-window="7d"]) {
            --quota-color: var(--ed-week);
        }
        :where([data-quota-window="5h"], [data-quota-horizon="5h"]) { --quota-color: var(--ed-short); }
        .quota-bar.is-warn { background: var(--ed-warn-fill); }
        .quota-bar.is-attention { background: var(--ed-danger-fill); }

        .model-card-meta {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-top: 4px;
        }
        .model-card-reset {
            font-size: 12px;
            color: var(--ed-ink-muted);
            overflow-wrap: anywhere;
        }
        .model-quota-notice {
            margin: 8px 0 4px;
            font-size: 12px;
            color: var(--ed-warn-text);
        }
        .model-quota-details {
            margin-top: 8px;
            padding-top: 8px;
            border-top: 1px solid var(--ed-border);
            font-size: 12px;
        }
        .model-quota-details summary {
            cursor: pointer;
            color: var(--ed-ink-secondary);
            font-weight: 550;
            list-style: none;
            display: inline-flex;
            align-items: center;
            flex-wrap: wrap;
            column-gap: 0;
            padding: 3px 6px;
            margin-inline-start: -6px;
            border-radius: var(--ed-radius-sm);
        }
        .model-quota-details summary::-webkit-details-marker { display: none; }
        .model-quota-details summary::before {
            content: '';
            display: inline-block;
            flex-shrink: 0;
            width: 5px;
            height: 5px;
            border-right: 1.5px solid var(--ed-ink-muted);
            border-bottom: 1.5px solid var(--ed-ink-muted);
            transform: rotate(-45deg);
            margin-inline-end: 7px;
            transition: transform 160ms var(--ed-ease);
        }
        .model-quota-details[open] > summary::before {
            transform: rotate(45deg);
            border-color: var(--ed-accent);
        }
        .model-quota-details ul {
            list-style: none;
            margin: 8px 0 0;
            padding: 0;
        }
        .model-quota-details li {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            gap: 2px 12px;
            padding: 5px 0;
            border-top: 1px solid var(--ed-border);
            overflow-wrap: anywhere;
        }
        .model-quota-details li > span:nth-child(2) {
            text-align: right;
            font-weight: 600;
            color: var(--ed-ink);
        }
        .model-quota-reading-reset {
            grid-column: 1 / -1;
            color: var(--ed-ink-muted);
            font-size: 11.5px;
        }

        /* ─── Profile Tab (Complete Modern Contract) ─── */
        .profile-page {
            display: flex;
            flex-direction: column;
            gap: 20px;
            padding-top: 6px;
        }
        .profile-identity {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 12px 16px;
            padding: 18px 20px;
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
        }
        .profile-identity > div { min-width: 0; }
        .profile-identity h2 {
            margin: 0 0 6px;
        }
        .account-info {
            display: flex;
            align-items: baseline;
            flex-wrap: wrap;
            gap: 4px 10px;
            margin-bottom: 8px;
        }
        .account-name {
            font-weight: 600;
            font-size: 0.875rem;
            color: var(--ed-ink);
            overflow-wrap: anywhere;
        }
        .account-email {
            font-family: var(--ed-mono);
            font-size: 12px;
            color: var(--ed-ink-muted);
            overflow-wrap: anywhere;
        }
        .profile-plan-name {
            display: inline-flex;
            align-items: center;
            padding: 2px 9px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-accent-tint);
            color: var(--ed-accent-text);
            border: 1px solid var(--ed-accent-border);
            font-size: 11.5px;
            font-weight: 600;
            line-height: 1.45;
        }
        .privacy-btn {
            appearance: none;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 30px;
            padding: 0 11px;
            border-radius: var(--ed-radius-sm);
            border: 1px solid var(--ed-control-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            font-family: inherit;
            font-size: 12px;
            font-weight: 550;
            cursor: pointer;
            transition: background var(--ed-dur-fast) var(--ed-ease),
                        border-color var(--ed-dur-fast) var(--ed-ease),
                        color var(--ed-dur-fast) var(--ed-ease);
        }
        .privacy-btn.active,
        .privacy-btn[aria-pressed="true"] {
            background: var(--ed-good-tint);
            border-color: var(--ed-good-border);
            color: var(--ed-good-text);
        }
        .privacy-btn:active { transform: scale(0.98); }

        .profile-body-grid {
            display: grid;
            grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
            gap: 16px;
            align-items: start;
        }
        .profile-ai {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            padding: 18px 20px;
            min-width: 0;
        }
        .profile-section-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px 12px;
            margin-bottom: 14px;
            padding-bottom: 10px;
            border-bottom: 1px solid var(--ed-border);
        }
        .profile-section-header h2 {
            margin: 0;
        }
        .profile-activity {
            display: inline-flex;
            align-items: center;
            flex-wrap: wrap;
            column-gap: 0;
            row-gap: 2px;
            font-size: 12px;
            font-weight: 550;
            color: var(--ed-accent-text);
            text-decoration: none;
            padding: 4px 8px;
            border-radius: var(--ed-radius-sm);
            transition: background var(--ed-dur-fast) var(--ed-ease);
        }
        .profile-activity > svg { margin-inline-start: 5px; flex-shrink: 0; }
        .profile-credit-balances {
            display: flex;
            flex-direction: column;
            gap: 10px;
            padding: 12px 14px;
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            border-radius: 8px;
            margin: 0 0 16px;
        }
        .profile-credit-balance {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .profile-credit-balance + .profile-credit-balance {
            padding-top: 10px;
            border-top: 1px solid var(--ed-border);
        }
        .profile-credit-balance dt {
            font-size: 12px;
            font-weight: 500;
            color: var(--ed-ink-muted);
        }
        .profile-credit-balance dd.gai-value {
            margin: 0;
            font-size: 1.375rem;
            font-weight: 650;
            letter-spacing: -0.02em;
            line-height: 1.2;
            color: var(--ed-ink);
        }
        .profile-credit-balance dd.gai-value.is-unreported {
            font-size: 0.875rem;
            font-weight: 500;
            color: var(--ed-ink-muted);
            letter-spacing: 0;
        }
        .billing-day-label {
            display: block;
            font-size: 12.5px;
            font-weight: 600;
            color: var(--ed-ink);
            margin-bottom: 8px;
        }
        .billing-day-input-group {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
        }
        .billing-day-input-group .threshold-input {
            width: 56px;
            text-align: center;
        }
        .profile-expiry {
            margin-top: 10px;
            font-size: 12px;
            line-height: 1.5;
            color: var(--ed-ink-muted);
        }

        .profile-technical {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            overflow: hidden;
        }
        .profile-technical > summary {
            list-style: none;
            cursor: pointer;
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            column-gap: 0;
            row-gap: 2px;
            padding: 13px 18px;
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--ed-ink);
            user-select: none;
            transition: background var(--ed-dur-fast) var(--ed-ease);
        }
        .profile-technical > summary::-webkit-details-marker { display: none; }
        .profile-technical > summary::before {
            content: '';
            display: inline-block;
            flex-shrink: 0;
            width: 6px;
            height: 6px;
            border-right: 1.6px solid var(--ed-ink-muted);
            border-bottom: 1.6px solid var(--ed-ink-muted);
            transform: rotate(-45deg);
            margin-inline-end: 10px;
            transition: transform 160ms var(--ed-ease),
                        border-color 160ms var(--ed-ease);
        }
        .profile-technical[open] > summary::before {
            transform: rotate(45deg);
            border-color: var(--ed-accent);
        }
        .profile-technical-body {
            padding: 16px 20px 18px;
            border-top: 1px solid var(--ed-border);
            display: flex;
            flex-direction: column;
            gap: 18px;
        }
        .profile-tech-section {
            min-width: 0;
        }
        .profile-sub-heading {
            display: flex;
            align-items: baseline;
            flex-wrap: wrap;
            column-gap: 0;
            row-gap: 2px;
            font-size: 0.875rem;
            font-weight: 600;
            letter-spacing: -0.008em;
            line-height: 1.38;
            color: var(--ed-ink);
            margin: 0 0 10px;
        }
        .profile-sub-heading > :is(.icon, svg) {
            color: var(--ed-accent);
            width: 14px;
            height: 14px;
            align-self: center;
            margin-inline-end: 7px;
            flex-shrink: 0;
        }
        .profile-two-col {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
            gap: 18px;
        }
        .profile-panel-card { min-width: 0; }
        .profile-metric-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 275px), 1fr));
            gap: 0 20px;
            margin: 0;
        }
        .profile-metric-card {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 4px 8px;
            padding-block: 8px;
            border-bottom: 1px solid var(--ed-border);
            min-width: 0;
        }
        .profile-metric-label {
            font-size: 11.5px;
            font-weight: 500;
            color: var(--ed-ink-muted);
        }
        .profile-metric-value {
            margin: 0;
            font-variant-numeric: tabular-nums;
            font-size: 0.9375rem;
            font-weight: 650;
            color: var(--ed-ink);
            line-height: 1.35;
            overflow-wrap: anywhere;
        }
        .profile-chip-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
        }
        .feature-tag {
            display: inline-flex;
            align-items: center;
            font-size: 11.5px;
            font-weight: 550;
            padding: 3px 9px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-surface-well);
            color: var(--ed-ink-muted);
            border: 1px solid var(--ed-border);
            line-height: 1.4;
        }
        .feature-tag.enabled {
            background: var(--ed-good-tint);
            color: var(--ed-good-text);
            border-color: var(--ed-good-border);
        }

        /* ─── Settings Tab Controls & Cards ─── */
        .stg-card {
            background: var(--ed-surface);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-md);
            padding: var(--ed-pad);
            margin-bottom: var(--ed-gap);
            min-width: 0;
        }
        .stg-header {
            display: flex;
            align-items: center;
            margin-bottom: 12px;
        }
        .stg-header-icon {
            width: 28px;
            height: 28px;
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            color: var(--ed-accent);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .stg-header-icon svg {
            width: 14px;
            height: 14px;
            fill: currentColor;
        }
        .stg-header h2 {
            margin: 0;
        }
        .raw-desc {
            font-size: 0.94em;
            color: var(--ed-ink-secondary);
            margin-bottom: 12px;
            line-height: 1.54;
            max-width: 72ch;
        }
        .setting-row label {
            font-size: 12.5px;
            font-weight: 600;
            color: var(--ed-ink);
            display: block;
            margin-bottom: 6px;
        }
        .stg-select-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px 12px;
            margin-top: 12px;
            padding-top: 12px;
            border-top: 1px solid var(--ed-border);
            font-size: 12.5px;
            font-weight: 550;
            color: var(--ed-ink);
        }
        .stg-select-row select {
            height: 32px;
            padding-inline: 8px;
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            background-color: var(--ed-input-bg);
            color: var(--ed-ink);
            max-width: 100%;
            font-family: inherit;
            font-size: 12.5px;
            font-weight: 500;
            cursor: pointer;
            transition: border-color var(--ed-dur-fast) var(--ed-ease),
                        background-color var(--ed-dur-fast) var(--ed-ease);
        }

        .threshold-input-row {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
            margin-bottom: 4px;
        }
        .threshold-input {
            appearance: none;
            -moz-appearance: textfield;
            height: 32px;
            background: var(--ed-input-bg);
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            color: var(--ed-ink);
            font-family: var(--ed-mono);
            font-size: 12.5px;
            padding: 0 10px;
            width: 110px;
            transition: border-color var(--ed-dur-fast) var(--ed-ease);
        }
        .num-spinner {
            display: inline-flex;
            align-items: center;
            height: 32px;
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            overflow: hidden;
            background: var(--ed-input-bg);
            transition: border-color var(--ed-dur-fast) var(--ed-ease);
        }
        .num-spinner .threshold-input {
            border: none;
            border-radius: 0;
            background: transparent;
            height: 30px;
            width: 68px;
            padding: 0 6px;
            text-align: center;
        }
        .num-spinner-btn {
            appearance: none;
            border: none;
            background: var(--ed-surface-well);
            color: var(--ed-ink);
            font-size: 14px;
            font-weight: 600;
            width: 30px;
            height: 30px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            user-select: none;
            transition: background var(--ed-dur-fast) var(--ed-ease),
                        color var(--ed-dur-fast) var(--ed-ease);
        }
        .num-spinner-btn.decrement { border-right: 1px solid var(--ed-border); }
        .num-spinner-btn.increment { border-left: 1px solid var(--ed-border); }
        .num-spinner-btn:active { transform: scale(0.96); }

        .zoom-presets {
            display: flex;
            gap: 6px;
            flex-wrap: wrap;
        }
        .preset-btn {
            appearance: none;
            height: 28px;
            padding: 0 10px;
            background: var(--ed-surface);
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            color: var(--ed-ink-secondary);
            font-size: 12px;
            font-weight: 550;
            font-family: inherit;
            cursor: pointer;
            transition: background-color var(--ed-dur-fast) var(--ed-ease);
        }
        .preset-btn:active { transform: scale(0.98); }
        .zoom-preset.is-active,
        .preset-btn.active {
            background: var(--ed-accent-tint);
            color: var(--ed-accent-text);
            border-color: var(--ed-accent);
            font-weight: 600;
        }

        .threshold-feedback {
            font-size: 12px;
            color: var(--ed-good-text);
            font-weight: 600;
            opacity: 0;
            transition: opacity var(--ed-dur-med) var(--ed-ease);
        }

        /* ─── Zoom Control ─── */
        .zoom-control {
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .zoom-slider-row {
            display: flex;
            align-items: center;
            gap: 12px;
        }
        .zoom-range {
            -webkit-appearance: none;
            appearance: none;
            flex: 1;
            min-width: 0;
            height: 4px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-track);
        }
        .zoom-range:focus-visible { outline: 2px solid var(--ed-focus); outline-offset: 6px; }
        .zoom-range::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            width: 15px;
            height: 15px;
            border-radius: 50%;
            background: var(--ed-accent);
            border: 2px solid var(--ed-surface);
            cursor: pointer;
            transition: transform var(--ed-dur-fast) var(--ed-ease);
        }
        .zoom-value {
            font-family: var(--ed-mono);
            font-size: 12.5px;
            font-weight: 650;
            color: var(--ed-accent-text);
            min-width: 3.5em;
            text-align: right;
        }

        /* Toggle switches */
        .toggle-group {
            display: flex;
            flex-direction: column;
        }
        .toggle-row {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 8px 6px;
            margin-inline: -6px;
            border-bottom: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            cursor: pointer;
            font-size: 0.94em;
            color: var(--ed-ink);
            transition: background var(--ed-dur-fast) var(--ed-ease);
        }
        .toggle-row:last-child { border-bottom: none; }
        .toggle-cb {
            opacity: 0;
            position: absolute;
            width: 0;
            height: 0;
        }
        .toggle-track {
            position: relative;
            width: 34px;
            height: 18px;
            border-radius: var(--ed-radius-pill);
            background: var(--ed-track);
            border: 1px solid var(--ed-control-border);
            flex-shrink: 0;
            transition: background 180ms var(--ed-ease),
                        border-color 180ms var(--ed-ease);
        }
        .toggle-thumb {
            position: absolute;
            top: 2px;
            left: 2px;
            width: 12px;
            height: 12px;
            border-radius: 50%;
            background: var(--ed-ink-muted);
            transition: transform 200ms var(--ed-ease-spring),
                        background 180ms var(--ed-ease);
        }
        .toggle-cb:checked + .toggle-track {
            background: var(--ed-accent-track);
            border-color: transparent;
        }
        .toggle-cb:checked + .toggle-track .toggle-thumb {
            transform: translateX(16px);
            background: var(--ed-accent-ink);
        }
        .toggle-cb:focus-visible + .toggle-track {
            outline: 2px solid var(--ed-focus);
            outline-offset: 2px;
        }
        .toggle-row code {
            font-family: var(--ed-mono);
            font-size: 11.5px;
            padding: 1px 6px;
            margin-inline-start: 4px;
            border-radius: var(--ed-radius-xs);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            color: var(--ed-ink-secondary);
        }

        /* ─── Storage Diagnostics (Settings) ─── */
        .storage-path-box {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 10px 12px;
            margin-bottom: 12px;
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            min-width: 0;
        }
        .storage-path-text {
            flex: 1;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-family: var(--ed-mono);
            font-size: 12px;
            color: var(--ed-ink);
        }
        .storage-path-state {
            flex-shrink: 0;
            padding: 2px 8px;
            border-radius: var(--ed-radius-pill);
            font-size: 11px;
            font-weight: 600;
            line-height: 1.45;
            border: 1px solid var(--ed-border);
        }
        .storage-path-state.is-ready {
            background: var(--ed-surface);
            color: var(--ed-good-text);
            border-color: var(--ed-good-border);
        }
        .storage-path-state.is-missing {
            background: var(--ed-surface);
            color: var(--ed-danger-text);
            border-color: var(--ed-danger-border);
        }
        .storage-actions {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            margin-bottom: 14px;
        }
        .storage-stat-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(min(100%, 130px), 1fr));
            gap: 10px;
        }
        .storage-stat {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 3px;
            padding: 10px 12px;
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            border-radius: 8px;
            min-width: 0;
        }
        .storage-stat-val {
            font-size: 1.125rem;
            font-weight: 650;
            color: var(--ed-ink);
        }
        .storage-stat-label {
            font-size: 11.5px;
            font-weight: 500;
            color: var(--ed-ink-muted);
        }

        /* ─── Raw JSON & Copy Button ─── */
        .raw-json {
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            border-radius: var(--ed-radius-sm);
            padding: 12px;
            font-family: var(--ed-mono);
            font-size: 11.5px;
            line-height: 1.48;
            overflow-x: auto;
            max-height: 460px;
            overflow-y: auto;
            white-space: pre;
            color: var(--ed-ink-secondary);
            tab-size: 2;
        }
        .raw-json code { font-family: inherit; }

        /* Session management and swarm groups. The list layout lives in webview-sessions-styles.ts. */
        .ses-group-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px 12px;
            flex: 1;
            min-width: 0;
        }
        .ses-group-labels {
            display: flex;
            flex-direction: column;
            gap: 2px;
            flex: 1;
            min-width: 0;
        }
        .ses-group-title {
            color: var(--ed-ink);
            font-size: 0.875rem;
            font-weight: 600;
            line-height: 1.35;
        }
        .ses-group-chips {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            flex-shrink: 0;
        }
        .ses-group-chip {
            display: inline-flex;
            align-items: center;
            padding: 2px 8px;
            border-radius: var(--ed-radius-pill);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-muted);
            font-size: 11px;
            font-weight: 600;
            white-space: nowrap;
        }
        .ses-group-chip.is-run {
            color: var(--ed-warn-text);
            border-color: var(--ed-warn-border);
            background: var(--ed-warn-tint);
        }
        .ses-row-head {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 8px 12px;
        }
        .ses-row-title {
            font-size: 0.875rem;
            font-weight: 600;
            color: var(--ed-ink);
            line-height: 1.42;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            word-break: break-word;
            min-width: 0;
            flex: 1;
        }
        .ses-row-badges {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
            flex-shrink: 0;
            max-width: 100%;
        }
        .ses-badge {
            display: inline-flex;
            align-items: center;
            padding: 2px 8px;
            border-radius: var(--ed-radius-pill);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-muted);
            font-size: 11px;
            font-weight: 600;
            text-transform: none;
            white-space: nowrap;
            max-width: 100%;
            line-height: 1.4;
        }
        .ses-badge.is-current {
            color: var(--ed-good-text);
            border-color: var(--ed-good-border);
            background: var(--ed-good-tint);
        }
        .ses-badge.is-workspace {
            color: var(--ed-accent-text);
            border-color: var(--ed-accent-border);
            background: var(--ed-accent-tint);
        }
        .ses-badge.is-running {
            color: var(--ed-warn-text);
            border-color: var(--ed-warn-border);
            background: var(--ed-warn-tint);
        }
        .ses-badge.is-finished,
        .ses-badge.is-idle {
            color: var(--ed-ink-muted);
        }

        .ses-row-ctx {
            margin-top: 4px;
            font-size: 12px;
            color: var(--ed-ink-muted);
            line-height: 1.45;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .ses-ctx-sep { margin: 0 4px; }
        .ses-ctx-branch svg {
            width: 11px;
            height: 11px;
            vertical-align: -1px;
        }
        .ses-row-metrics {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 6px 10px;
            margin-top: 8px;
        }
        .ses-chips {
            display: flex;
            flex-wrap: wrap;
            gap: 5px;
        }
        .ses-chip {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 8px;
            border-radius: var(--ed-radius-pill);
            border: 1px solid var(--ed-border);
            background: var(--ed-surface-well);
            color: var(--ed-ink-secondary);
            font-size: 11.5px;
            font-weight: 500;
            white-space: nowrap;
        }
        .ses-chip svg { width: 11px; height: 11px; color: var(--ed-ink-muted); }
        .ses-chip-time { color: var(--ed-ink-muted); }

        .ses-storage {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
            flex-shrink: 0;
            max-width: 100%;
        }
        .ses-storage-tag {
            padding: 1px 6px;
            border-radius: var(--ed-radius-xs);
            background: var(--ed-surface-well);
            border: 1px solid var(--ed-border);
            color: var(--ed-ink-muted);
            font-size: 11px;
            font-weight: 600;
            line-height: 1.5;
        }
        .ses-row-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 8px;
            padding-top: 8px;
            border-top: 1px solid var(--ed-border);
        }
        .ses-act-btn {
            appearance: none;
            width: 28px;
            height: 28px;
            padding: 0;
            border: 1px solid var(--ed-control-border);
            border-radius: var(--ed-radius-sm);
            background: var(--ed-surface);
            color: var(--ed-ink-secondary);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            transition: border-color var(--ed-dur-fast) var(--ed-ease),
                        background var(--ed-dur-fast) var(--ed-ease),
                        color var(--ed-dur-fast) var(--ed-ease);
        }
        .ses-act-btn svg { width: 13px; height: 13px; }
        .ses-act-accent {
            color: var(--ed-accent);
            border-color: var(--ed-accent-border);
        }
        .ses-act-btn:active:not(:disabled) { transform: scale(0.96); }
        .ses-act-btn:disabled { cursor: not-allowed; opacity: 0.4; }

        /* ─── Legacy CSS Tooltip Neutralized (replaced by body-level #acmRichTipPopover) ─── */
        [data-tooltip]::after {
            content: none !important;
            display: none !important;
        }

        @media (max-width: 640px) {
            .ses-group-head { flex-direction: column; align-items: flex-start; gap: 6px; }
            .ses-row-head { flex-direction: column; }
            .ses-row-badges { justify-content: flex-start; }
        }
    `;
}

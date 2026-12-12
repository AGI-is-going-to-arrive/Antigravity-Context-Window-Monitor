/**
 * Sidecar preload bridge. Styles are injected after the shared stylesheet.
 * Keep host fallbacks at zero specificity: the dashboard's resolved palette,
 * including manual themes, HC and pattern colors, owns all editorial tokens.
 */
export function getThemeAdapterStyles(): string {
    const light = `
            --vscode-editor-background: var(--background, #FAFBFC);
            --vscode-editorWidget-background: var(--card, #FFFFFF);
            --vscode-foreground: var(--foreground, #111318);
            --vscode-descriptionForeground: var(--muted-foreground, #5A6475);
            --vscode-widget-border: var(--border, #E4E8EF);
            --vscode-contrastBorder: var(--border, transparent);
            --vscode-focusBorder: var(--ring, var(--primary, #1D4ED8));
            --vscode-textLink-foreground: var(--primary, #1D4ED8);
            --vscode-progressBar-background: var(--primary, #1D4ED8);
            --vscode-list-hoverBackground: var(--accent, #E9EEF5);
            --vscode-toolbar-hoverBackground: var(--accent, #E9EEF5);
            --vscode-errorForeground: var(--destructive, #C02430);
            --vscode-editorError-foreground: var(--destructive, #C02430);
            --vscode-editorWarning-foreground: var(--warning, #945605);
            --vscode-scrollbarSlider-background: var(--border, rgba(90, 100, 117, 0.28));
            --ed-bg: var(--background, #FAFBFC);
            --ed-surface: var(--card, #FFFFFF);
            --ed-surface-well: var(--secondary, #F2F4F8);
            --ed-surface-hover: var(--accent, #E9EEF5);
            --ed-surface-overlay: var(--popover, #FFFFFF);
            --ed-input-bg: var(--card, #FFFFFF);
            --ed-track: #E2E7EF;
            --ed-border: var(--border, #E4E8EF);
            --ed-border-strong: #C8D0DC;
            --ed-control-border: #8792A4;
            --ed-ink: var(--foreground, #111318);
            --ed-ink-secondary: #454D5B;
            --ed-ink-muted: var(--muted-foreground, #5A6475);
            --ed-accent: var(--primary, #1D4ED8);
            --ed-accent-hover: #1E40AF;
            --ed-accent-track: var(--primary, #1D4ED8);
            --ed-accent-ink: #FFFFFF;
            --ed-accent-tint: rgba(29, 78, 216, 0.10);
            --ed-accent-border: rgba(29, 78, 216, 0.28);
            --ed-good: #0E7448;
            --ed-good-fill: #128052;
            --ed-good-tint: rgba(14, 116, 72, 0.10);
            --ed-good-border: rgba(14, 116, 72, 0.28);
            --ed-warn: #945605;
            --ed-warn-fill: #B46909;
            --ed-warn-tint: rgba(217, 119, 6, 0.12);
            --ed-warn-border: rgba(180, 105, 9, 0.30);
            --ed-danger: var(--destructive, #C02430);
            --ed-danger-fill: #D02B37;
            --ed-danger-tint: rgba(220, 38, 38, 0.10);
            --ed-danger-border: rgba(192, 36, 48, 0.30);
            --ed-chart-input: #4E6588;
            --ed-chart-output: #2563EB;
            --ed-chart-cache: #0D7A64;
            --ed-chart-thinking: #7C3AED;
            --ctx-cat-system: #475569;
            --ctx-cat-rules-skills: #C2410C;
            --ctx-cat-plugins-mcp: #0E7490;
            --ctx-cat-subagents: #BE185D;
            --ctx-cat-user: #1D4ED8;
            --ctx-cat-assistant: #7E22CE;
            --ctx-cat-tools: #A16207;
            --ctx-cat-media: #15803D;
            --ctx-cat-other: #78716C;
            --ctx-cat-free: var(--ed-track);
            --ed-shadow-popover: 0 12px 30px rgba(17, 19, 24, 0.12), 0 2px 8px rgba(17, 19, 24, 0.06);
            --ed-shadow-tooltip: 0 4px 12px rgba(17, 19, 24, 0.14);
            --ed-shadow-segment: 0 1px 2px rgba(17, 19, 24, 0.08);
            color-scheme: light;`;
    return `
        /* Legacy and first-paint fallbacks, scoped to the Sidecar document. */
        :where(body[data-acm-theme="dark"][data-acm-surface="app-sidecar"]),
        :where(body[data-acm-surface="app-sidecar"]:not([data-acm-theme])) {
            --vscode-editor-background: var(--background, #0D1014);
            --vscode-editorWidget-background: var(--card, #14181F);
            --vscode-foreground: var(--foreground, #F2F4F8);
            --vscode-descriptionForeground: var(--muted-foreground, #8C98A9);
            --vscode-widget-border: var(--border, #232A35);
            --vscode-contrastBorder: var(--border, transparent);
            --vscode-focusBorder: var(--ring, var(--primary, #5B9CF6));
            --vscode-textLink-foreground: var(--primary, #5B9CF6);
            --vscode-progressBar-background: var(--primary, #5B9CF6);
            --vscode-list-hoverBackground: var(--accent, #222A36);
            --vscode-toolbar-hoverBackground: var(--accent, #222A36);
            --vscode-errorForeground: var(--destructive, #F87171);
            --vscode-editorError-foreground: var(--destructive, #F87171);
            --vscode-editorWarning-foreground: var(--warning, #FBBF24);
            --vscode-scrollbarSlider-background: var(--border, rgba(140, 152, 169, 0.28));
            --ed-bg: var(--background, #0D1014);
            --ed-surface: var(--card, #14181F);
            --ed-surface-well: var(--secondary, #1B212B);
            --ed-surface-hover: var(--accent, #222A36);
            --ed-surface-overlay: var(--popover, #181E27);
            --ed-input-bg: var(--card, #12161D);
            --ed-track: #252E3C;
            --ed-border: var(--border, #232A35);
            --ed-border-strong: #323C4C;
            --ed-control-border: #4B586E;
            --ed-ink: var(--foreground, #F2F4F8);
            --ed-ink-secondary: #C5CDD8;
            --ed-ink-muted: var(--muted-foreground, #8C98A9);
            --ed-accent: var(--primary, #5B9CF6);
            --ed-accent-hover: #7BB1FA;
            --ed-accent-tint: rgba(91, 156, 246, 0.14);
            --ed-accent-border: rgba(91, 156, 246, 0.36);
            --ed-warn: #FBBF24;
            --ed-warn-tint: rgba(251, 191, 36, 0.14);
            --ed-danger: var(--destructive, #F87171);
            --ed-danger-tint: rgba(248, 113, 113, 0.15);
            --ctx-cat-system: #7C8798;
            --ctx-cat-user: #5B9CF6;
            --ctx-cat-assistant: #A78BFA;
            --ctx-cat-tools: #F59E0B;
            --ctx-cat-other: #64748B;
            color-scheme: dark;
        }
        :where(body[data-acm-theme="light"][data-acm-surface="app-sidecar"]) {${light}
        }
        :where(body[data-acm-theme="hc"][data-acm-surface="app-sidecar"]),
        :where(body[data-acm-theme="hc-dark"][data-acm-surface="app-sidecar"]) {
            --vscode-editor-background: var(--background, #000000);
            --vscode-editorWidget-background: var(--card, #0C141F);
            --vscode-foreground: var(--foreground, #FFFFFF);
            --vscode-descriptionForeground: var(--muted-foreground, #FFFFFF);
            --vscode-widget-border: var(--border, #6FC3DF);
            --vscode-contrastBorder: var(--border, #FFFFFF);
            --vscode-focusBorder: var(--ring, #F38518);
            --vscode-textLink-foreground: var(--primary, #75BEFF);
            --vscode-progressBar-background: var(--primary, #75BEFF);
            --vscode-list-hoverBackground: var(--accent, #1A1A1A);
            --vscode-toolbar-hoverBackground: var(--accent, #1A1A1A);
            --vscode-errorForeground: var(--destructive, #FF6B6B);
            --vscode-editorError-foreground: var(--destructive, #FF6B6B);
            --vscode-editorWarning-foreground: var(--warning, #FFD700);
            --ed-bg: var(--background, #000000);
            --ed-surface: var(--background, #000000);
            --ed-surface-well: var(--background, #000000);
            --ed-surface-hover: var(--accent, #1A1A1A);
            --ed-surface-overlay: var(--background, #000000);
            --ed-input-bg: var(--background, #000000);
            --ed-track: var(--background, #000000);
            --ed-border: var(--border, #6FC3DF);
            --ed-border-strong: var(--border, #FFFFFF);
            --ed-control-border: var(--border, #FFFFFF);
            --ed-ink: var(--foreground, #FFFFFF);
            --ed-ink-secondary: var(--foreground, #FFFFFF);
            --ed-ink-muted: var(--foreground, #FFFFFF);
            --ed-accent: var(--primary, #75BEFF);
            --ed-accent-hover: #9CDCFE;
            --ed-accent-track: var(--primary, #75BEFF);
            --ed-accent-ink: #000000;
            --ed-accent-tint: #1A1A1A;
            --ed-accent-border: #6FC3DF;
            --ed-good: #89D185;
            --ed-good-fill: #89D185;
            --ed-good-tint: #000000;
            --ed-good-border: #89D185;
            --ed-warn: #FFD700;
            --ed-warn-fill: #FFD700;
            --ed-warn-tint: #000000;
            --ed-warn-border: #FFD700;
            --ed-danger: var(--destructive, #FF6B6B);
            --ed-danger-fill: #FF6B6B;
            --ed-danger-tint: #000000;
            --ed-danger-border: #FF6B6B;
            --ed-chart-cache: #89D185;
            --ed-shadow-popover: none;
            --ed-shadow-tooltip: none;
            --ed-shadow-segment: none;
            color-scheme: dark;
        }
        :where(body[data-acm-theme="hc-light"][data-acm-surface="app-sidecar"]) {
            --vscode-editor-background: var(--background, #FFFFFF);
            --vscode-editorWidget-background: var(--card, #FFFFFF);
            --vscode-foreground: var(--foreground, #000000);
            --vscode-descriptionForeground: var(--muted-foreground, #000000);
            --vscode-widget-border: var(--border, #0F4A85);
            --vscode-contrastBorder: var(--border, #000000);
            --vscode-focusBorder: var(--ring, #006BBD);
            --vscode-textLink-foreground: var(--primary, #0F4A85);
            --vscode-progressBar-background: var(--primary, #0F4A85);
            --vscode-list-hoverBackground: var(--accent, #E6EEF7);
            --vscode-toolbar-hoverBackground: var(--accent, #E6EEF7);
            --vscode-errorForeground: var(--destructive, #B5200D);
            --vscode-editorError-foreground: var(--destructive, #B5200D);
            --vscode-editorWarning-foreground: var(--warning, #7A4F01);
            --ed-bg: var(--background, #FFFFFF);
            --ed-surface: var(--background, #FFFFFF);
            --ed-surface-well: var(--background, #FFFFFF);
            --ed-surface-hover: var(--accent, #E6EEF7);
            --ed-surface-overlay: var(--background, #FFFFFF);
            --ed-input-bg: var(--background, #FFFFFF);
            --ed-track: var(--background, #FFFFFF);
            --ed-border: var(--border, #0F4A85);
            --ed-border-strong: var(--border, #000000);
            --ed-control-border: var(--border, #000000);
            --ed-ink: var(--foreground, #000000);
            --ed-ink-secondary: var(--foreground, #000000);
            --ed-ink-muted: var(--foreground, #000000);
            --ed-accent: var(--primary, #0F4A85);
            --ed-accent-hover: #003A70;
            --ed-accent-track: var(--primary, #0F4A85);
            --ed-accent-ink: #FFFFFF;
            --ed-accent-tint: #E6EEF7;
            --ed-accent-border: #0F4A85;
            --ed-good: #005A32;
            --ed-good-fill: #005A32;
            --ed-good-tint: #FFFFFF;
            --ed-good-border: #005A32;
            --ed-warn: #7A4F01;
            --ed-warn-fill: #7A4F01;
            --ed-warn-tint: #FFFFFF;
            --ed-warn-border: #7A4F01;
            --ed-danger: var(--destructive, #B5200D);
            --ed-danger-fill: #B5200D;
            --ed-danger-tint: #FFFFFF;
            --ed-danger-border: #B5200D;
            --ed-chart-cache: #005A32;
            --ed-shadow-popover: none;
            --ed-shadow-tooltip: none;
            --ed-shadow-segment: none;
            color-scheme: light;
        }
        @media (prefers-color-scheme: light) {
            :where(body[data-acm-surface="app-sidecar"]:not([data-acm-theme], .vscode-dark, .vscode-high-contrast)) {${light}
            }
        }

        /* The same host-facing variables must follow the resolved theme, even
         * when the host keeps sending a conflicting background or accent. */
        body[data-acm-surface="app-sidecar"][data-editorial] {
            --vscode-editor-background: var(--ed-bg);
            --vscode-editorWidget-background: var(--ed-surface);
            --vscode-foreground: var(--ed-ink);
            --vscode-descriptionForeground: var(--ed-ink-muted);
            --vscode-widget-border: var(--ed-border);
            --vscode-contrastBorder: var(--ed-control-border);
            --vscode-focusBorder: var(--ed-accent);
            --vscode-textLink-foreground: var(--ed-accent-text);
            --vscode-progressBar-background: var(--ed-accent);
            --vscode-list-hoverBackground: var(--ed-surface-hover);
            --vscode-toolbar-hoverBackground: var(--ed-surface-hover);
            --vscode-errorForeground: var(--ed-danger-text);
            --vscode-editorError-foreground: var(--ed-danger-text);
            --vscode-editorWarning-foreground: var(--ed-warn-text);
            --vscode-scrollbarSlider-background: var(--ed-control-border);
            --vscode-font-size: 13px;
            --vscode-editor-font-family: var(--font-mono, ui-monospace, "SF Mono", "JetBrains Mono", "Cascadia Mono", Menlo, Consolas, monospace);
        }

        /* Override /preload.js inline body colors; leave host custom properties intact. */
        body[data-acm-surface="app-sidecar"] {
            background: var(--ed-bg) !important;
            color: var(--ed-ink) !important;
        }

        /* One gutter per row, shared with the IDE's split and full panels. */
        @media (max-width: 520px) {
            body[data-acm-view="aux"] .stg-form-grid {
                grid-template-columns: minmax(0, 1fr);
            }
        }
        @media (min-width: 900px) {
            body[data-acm-view="sidebar"] #nativeHudHost {
                max-width: calc(var(--ed-column) + 2 * var(--ed-gutter));
            }
        }
    `;
}

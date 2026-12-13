import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getThemeAdapterStyles } from '../../src/app/theme-adapter';
import {
    buildMonitorMastheadControlsHtml, buildMonitorShellHtml, buildNativeHudHtml,
} from '../../src/webview-document';
import { paletteToCssVariablesMap, resolveThemeTokenPalette } from '../../src/webview-editorial-styles';

// Exercise Chromium's cascade, including media queries and custom-property cycles.
// No host process, live account, client bundle execution or browser download.
const chrome = [
    process.env.ACM_GATE_CHROMIUM,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    ...[process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
        .map(base => join(base!, 'Google/Chrome/Application/chrome.exe')),
].find((path): path is string => Boolean(path && existsSync(path)));

function fixture(): string {
    const pop = { base: 'pop', light: {}, dark: {} };
    const themes = ['paper', 'ink', 'light', 'dark', 'hc-light', 'hc-dark'] as const;
    const expected = Object.fromEntries(themes.map(theme => [
        theme, [false, true].map(cb => paletteToCssVariablesMap(resolveThemeTokenPalette(theme, cb, pop))),
    ]));
    const shell = buildMonitorShellHtml({
        extras: { surface: 'ide' },
        paused: false,
        initialTab: 'settings',
        panelHintPrefs: { showTabScrollHint: false, showScrollbar: false, showEndOfContent: false },
        zoomLevel: 100,
        accountSnapshots: [],
        billingDays: {},
        lastUpdatedTime: '12:34:56',
        settingsHtml: '<button id="nested" data-theme="ink">Sample</button>',
        tabs: {
            overview: '', requests: '', gm: '', gmdata: '', sessions: '', chats: '', context: '',
            usage: '', pricing: '', quotas: '', models: '', calendar: '', profile: '', about: '',
            accountPopover: '', accountPopoverHasReady: false,
            mastheadControls: buildMonitorMastheadControlsHtml({ surface: 'ide' }),
            nativeHud: buildNativeHudHtml({ usage: null, modelConfigs: [] }),
        },
    });
    return shell.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:">')
        .replace('</head>', () => `<style>${getThemeAdapterStyles()}</style></head>`)
        .replace('</body>', () => `<script>
            const errors = [];
            const check = (ok, msg) => { if (!ok && errors.length < 12) errors.push(msg); };
            const palettes = ${JSON.stringify(expected)};
            const body = document.body;
            const css = getComputedStyle(body);
            const attr = body.dataset;
            const root = document.documentElement;
            body.className = 'vscode-dark';
            check(attr.themeMode === 'light' && root.dataset.themeMode === 'light', 'expected fixed Light');
            check(css.backgroundColor === 'rgb(255, 255, 255)' && css.getPropertyValue('--ed-meter').trim() === '#0090B5',
                'expected white Pop before client initialization on a dark host');
            root.dataset.polaritySwitching = '1';
            root.style.setProperty('--background', '#123456');
            root.style.setProperty('--foreground', '#654321');
            for (const host of ['ide', 'app-sidecar']) {
                attr.acmSurface = host;
                attr.acmView = innerWidth <= 520 ? 'aux' : 'sidebar';
                body.style.background = host === 'app-sidecar' ? '#fafafa' : '';
                body.style.color = host === 'app-sidecar' ? '#333' : '';
                const verify = (theme, cb) => {
                    const prefix = host + '/' + attr.themeMode + '/' + theme + '/cb=' + cb + ' ';
                    attr.a11yPattern = String(cb);
                    const palette = palettes[theme][Number(cb)];
                    for (const [key, value] of Object.entries(palette)) {
                        check(css.getPropertyValue(key).trim() === value, prefix + key);
                    }
                    const probe = document.createElement('span');
                    probe.style.color = palette['--ed-bg'];
                    body.append(probe);
                    check(css.backgroundColor === getComputedStyle(probe).color, prefix + 'canvas');
                    probe.remove();
                    check(css.getPropertyValue('--ed-mono').trim(), prefix + 'mono');
                    const categories = {
                        'rules-skills': 1, tools: 2, system: 3, assistant: 4,
                        subagents: 5, 'plugins-mcp': 6, user: 7, media: 9,
                    };
                    for (const [category, slot] of Object.entries(categories)) {
                        check(css.getPropertyValue('--ctx-cat-' + category).trim() === palette['--c' + slot], prefix + category);
                    }
                    const other = css.getPropertyValue('--ctx-cat-other').trim();
                    const base = theme === 'light' ? '#F0F0F0' : theme === 'dark' ? '#333436' : palette['--ed-surface-well'];
                    check(other === 'repeating-linear-gradient(120deg, ' + base + ' 0 5px, '
                        + palette['--ed-control-border'] + ' 5px 7px)', prefix + 'unsplit stripes');
                    check(getComputedStyle(document.querySelector('#nested')).getPropertyValue('--ed-bg').trim()
                        === palette['--ed-bg'], prefix + 'nested data-theme leaked');
                    check(css.colorScheme === (['ink','dark','hc-dark'].includes(theme) ? 'dark' : 'light'), prefix + 'native controls');
                };

                for (const cb of [false, true]) {
                    for (const hostKind of ['light', 'dark']) {
                        body.className = 'vscode-' + hostKind;
                        attr.acmTheme = hostKind;
                        attr.theme = hostKind === 'dark' ? 'light' : 'dark';
                        for (const mode of ['light','paper','dark','ink']) {
                            attr.themeMode = mode;
                            verify(mode, cb);
                        }
                        attr.themeMode = 'auto';
                        attr.autoThemePair = 'paper-ink';
                        verify(hostKind === 'dark' ? 'ink' : 'paper', cb);
                        attr.autoThemePair = 'light-dark';
                        verify(hostKind, cb);
                    }
                    attr.themeMode = 'paper';
                    body.className = 'vscode-high-contrast';
                    verify('hc-dark', cb);
                    body.className = 'vscode-high-contrast-light';
                    verify('hc-light', cb);
                    body.className = '';
                    attr.acmTheme = 'hc';
                    verify('hc-dark', cb);
                    attr.acmTheme = 'light';
                    verify('paper', cb);
                }
                const tabs = Array.from(document.querySelectorAll('#tabBar .tab-btn'));
                check(tabs.length === 7 && new Set(tabs.map(t => t.offsetTop)).size === 1, host + ' tab row');
                for (const tab of tabs) {
                    const wide = tab.querySelector('.tab-label-wide').getBoundingClientRect().width > 1;
                    const short = tab.querySelector('.tab-label-short').getBoundingClientRect().width > 1;
                    check(wide !== short && (innerWidth > 760) === wide, host + ' duplicate or missing ' + tab.id);
                }
                check(root.scrollWidth <= innerWidth, host + ' overflow');
                const header = document.querySelector('.panel-topbar');
                check(header.offsetHeight <= (innerWidth < 500 ? 125 : 96), host + ' masthead ' + header.offsetHeight);
                check(document.querySelector('#nativeHudHost').offsetHeight <= 96, host + ' HUD');
            }
            parent.document.body.textContent = 'theme-check=' + innerWidth + ':' + JSON.stringify(errors);
        </script></body>`);
}

describe.skipIf(!chrome)('Shared dashboard styles in offline Chromium', () => {
    it.each([360, 1200])('keeps both host palettes, HUD and tab labels consistent at %ipx', width => {
        const dir = mkdtempSync(join(tmpdir(), 'acm-theme-'));
        try {
            const path = join(dir, 'panel.html');
            // Desktop Chrome can clamp --window-size to 500px. A frame guarantees
            // that the narrow test really enters the 360px Webview breakpoint.
            const srcdoc = fixture().replaceAll('&', '&amp;').replaceAll('"', '&quot;');
            writeFileSync(path, `<!doctype html><body><iframe width="${width}" height="840" srcdoc="${srcdoc}"></iframe>`);
            const html = execFileSync(chrome!, [
                '--headless', '--no-first-run', '--disable-background-networking', '--disable-component-update',
                '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain', '--password-store=basic',
                '--user-data-dir=' + join(dir, 'profile'),
                '--dump-dom', pathToFileURL(path).href,
            ], { encoding: 'utf8', timeout: 15_000, maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
            expect(html.match(/theme-check=(\d+:\[[^<]*\])\s*<\/body>/)?.[1], html.slice(-400)).toBe(width + ':[]');
        } finally {
            rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        }
    });
});

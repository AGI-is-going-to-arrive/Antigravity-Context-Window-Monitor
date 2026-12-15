/**
 * Offline Headless Chromium Browser E2E Suite for Antigravity Context Monitor v2.0
 * (`tests/e2e/v2-dashboard-e2e.mjs`).
 *
 * Exercises:
 *   1. `navigation` (10 checks): offline CSP isolation, client buildId, EN/ZH locale,
 *      all 7 primary tabs (`overview`, `requests`, `sessions`, `context`, `usage`, `quotas`,
 *      `settings`) + topbar `ⓘ About`, ARIA selection, and zero horizontal overflow at `1280×860`.
 *   2. `themes_and_drawers` (8 checks): 8-state SANROK Editorial Theme System
 *      (`Paper #EDEAE4`, `Ink #1F2829`, `Light`, `Dark` × 12 `+CB` SVG `<pattern>` overlays
 *      & `0ms` cross-polarity cut) and all 3 persistent non-modal drawers (`request` Waterfall,
 *      `session` Turn-k trajectory, `context` `ctxtext` inspector) surviving 4s polling updates
 *      and restoring focus on `Escape`.
 *   3. `narrow_aux_and_m470` (6 checks): `320×800` and `360×800` narrow `AUX_PANE` navigation
 *      and Nano Banana 3 (`MODEL_PLACEHOLDER_M470` / `gemini-nano-banana-3`, `131,072 / 65,536`)
 *      rendering ahead of `M21` with `Not reported by host` / `宿主未上报` thinking capability.
 *   4. `keyboard` (6 checks): `Home`, `ArrowRight`, `Enter` keyboard tab switching,
 *      zero external `http(s):` fetches, and zero uncaught page/console errors.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { computeBuildId, sanitizeInlineScriptBundle } from '../../scripts/build-bundles.mjs';
import { root } from '../../scripts/gate-evidence.mjs';

function resolveChromiumPath() {
    const candidates = [
        process.env.ACM_GATE_CHROMIUM,
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
    ];
    if (process.platform === 'win32') {
        for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)) {
            candidates.push(
                join(base, 'Google/Chrome/Application/chrome.exe'),
                join(base, 'Microsoft/Edge/Application/msedge.exe'),
            );
        }
    }
    const found = candidates.find(candidate => candidate && existsSync(candidate));
    assert.ok(found, 'Local Chromium/Chrome required; set ACM_GATE_CHROMIUM (zero downloads allowed).');
    return found;
}

export function makeBrowserScratch(temp, session) {
    const base = realpathSync(temp);
    const socketPath = dir => join(dir, `${session}.stream.sock`);
    const parents = process.platform === 'win32' ? [base] : [base, tmpdir(), '/tmp'];
    for (const parent of new Set(parents)) {
        if (!existsSync(parent)) { continue; }
        const prefix = join(realpathSync(parent), 'ab-');
        if (process.platform === 'win32' || Buffer.byteLength(socketPath(`${prefix}XXXXXX`)) <= 103) {
            return mkdtempSync(prefix);
        }
    }
    throw new Error('No short private directory available for browser IPC');
}

export function renderRestrictedFixture(bundle, lang, temp, env) {
    return execFileSync(process.execPath, ['--permission', '--input-type=commonjs', '-', lang], {
        cwd: realpathSync(temp),
        env,
        input: bundle,
        maxBuffer: 16 * 1024 * 1024,
    });
}

// Keep the fixture's real renderer, pricing and opaque handles across 4-second snapshots.
// Only the test entrypoint uses this transport. No production module is patched.
function renderDashboardFixture(params, render, renderTabs, hostSource) {
    const updates = [1, 2, 3].map(tick => {
        const advance = row => ({ ...row, stepCount: row.stepCount + tick });
        const { contextBreakdown: context, gmSummary } = params;
        const addTokens = item => ({ ...item, tokens: item.tokens + tick * 100 });
        const tabs = renderTabs({
            ...params,
            now: params.now + 4000 * tick,
            currentUsage: advance(params.currentUsage),
            allTrajectoryUsages: params.allTrajectoryUsages.map(advance),
            allTrajectories: params.allTrajectories.map(advance),
            gmSummary: {
                ...gmSummary,
                conversations: gmSummary.conversations.map(conv => ({
                    ...conv, calls: conv.calls.map(call => ({ ...call, retries: tick })),
                })),
            },
            contextBreakdown: {
                ...context, largestItems: context.largestItems.map(addTokens),
                segments: context.segments.map(segment => ({ ...segment, topItems: segment.topItems.map(addTokens) })),
            },
        });
        return {
            command: 'updateTabs', privacyMasked: true, displayPolicy: 'strict',
            time: '12:00:' + String(4 * tick).padStart(2, '0'),
            tabs: { requests: tabs.requests, sessions: tabs.sessions, context: tabs.context },
        };
    });
    const data = JSON.stringify(updates).replaceAll('<', '\\u003c');
    return render({ ...params, extraHeadHtml: params.extraHeadHtml + '<script>(' + hostSource + ')(' + data + ')</script>' });
}

function offlinePanelHost(updates) {
    let state = {};
    const send = data => window.dispatchEvent(new MessageEvent('message', { source: window, data }));
    window.acquireVsCodeApi = () => ({
        getState: () => state,
        setState: next => { state = next; },
        postMessage(message) {
            if (message.command === 'setAppSetting') {
                const { key, value } = message;
                queueMicrotask(() => send({ command: 'configSaved', key, value }));
            } else if (message.command === 'refresh') {
                const update = updates.shift();
                if (!update) { throw new Error('Unexpected extra refresh'); }
                setTimeout(() => send(update), 4000);
            }
        },
    });
}

export async function runV2DashboardE2e(temp, runId) {
    temp = realpathSync(temp);
    const chrome = resolveChromiumPath();
    const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
    const env = {
        HOME: temp,
        USERPROFILE: temp,
        APPDATA: join(temp, 'AppData', 'Roaming'),
        LOCALAPPDATA: join(temp, 'AppData', 'Local'),
        TMPDIR: temp,
        TMP: temp,
        TEMP: temp,
        XDG_CONFIG_HOME: temp,
        XDG_CACHE_HOME: temp,
        XDG_STATE_HOME: temp,
        PATH: process.env.PATH,
        ACM_APP_VERSION: version,
        ...Object.fromEntries(['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'ProgramFiles', 'ProgramFiles(x86)']
            .filter(key => process.env[key]).map(key => [key, process.env[key]])),
        AGENT_BROWSER_NO_WEBMCP: '1',
        AGENT_BROWSER_NO_VERSION_CHECK: '1',
    };
    // On Windows the browser cannot start when both profile directories alias USERPROFILE.
    for (const dir of [env.APPDATA, env.LOCALAPPDATA]) { mkdirSync(dir, { recursive: true }); }

    const client = await build({
        entryPoints: [join(root, 'src/client/browser/webview-main.ts')],
        bundle: true,
        write: false,
        platform: 'browser',
        format: 'iife',
        globalName: '__ACM_WEBVIEW_FACTORY__',
        target: ['es2022', 'chrome120'],
        minify: true,
        charset: 'utf8',
        legalComments: 'none',
    });
    const js = sanitizeInlineScriptBundle(client.outputFiles[0].text).trim();
    const expectedBuildId = computeBuildId(js);

    const renderer = await build({
        entryPoints: [join(root, 'tests/e2e/v2-render-fixture.ts')],
        bundle: true,
        write: false,
        external: ['vscode'],
        platform: 'node',
        format: 'cjs',
        define: {
            __ACM_APP_VERSION__: JSON.stringify(version),
        },
        plugins: [{
            name: 'fresh-webview-client',
            setup(builder) {
                builder.onResolve({ filter: /\/webview-document$/ }, ({ importer }) =>
                    importer === join(root, 'tests/e2e/v2-render-fixture.ts')
                        ? { path: 'dashboard-host', namespace: 'fixture' } : undefined);
                builder.onLoad({ filter: /^dashboard-host$/, namespace: 'fixture' }, () => ({
                    resolveDir: root,
                    contents: `
                        import { buildMonitorDocumentHtml as render, buildMonitorTabsPayload as tabs } from './src/webview-document';
                        const build = ${renderDashboardFixture.toString()};
                        export const buildMonitorDocumentHtml = params => build(params, render, tabs, ${JSON.stringify(offlinePanelHost.toString())});
                    `,
                }));
                builder.onLoad({ filter: /client-bundles\.generated\.ts$/ }, () => ({
                    contents: [
                        `export const WEBVIEW_CLIENT_BUNDLE = ${JSON.stringify(js)};`,
                        `export const WEBVIEW_CLIENT_BUILD_ID = ${JSON.stringify(expectedBuildId)};`,
                        'export const CDP_OVERLAY_CLIENT_BUNDLE = "";',
                        'export const CDP_OVERLAY_CLIENT_BUILD_ID = "0000000000000000";',
                    ].join('\n'),
                }));
            },
        }],
    });

    const evidence = [];
    // Keep profile state, page errors and the browser process private to each locale.
    for (const lang of ['en', 'zh']) {
        const bytes = renderRestrictedFixture(renderer.outputFiles[0].contents, lang, temp, env);
        const outPath = join(temp, `v2-${lang}.html`);
        writeFileSync(outPath, bytes, { mode: 0o600, flag: 'wx' });
        const url = pathToFileURL(outPath).href;
        const session = `v2-${runId.slice(0, 8)}-${lang}`;
        const scratch = makeBrowserScratch(temp, session);
        const browserEnv = {
            ...env,
            AGENT_BROWSER_SOCKET_DIR: scratch,
            TMPDIR: scratch,
            TMP: scratch,
            TEMP: scratch,
        };
        const args = [
            '--session', session,
            '--executable-path', chrome,
            '--profile', join(scratch, 'profile'),
            '--allow-file-access',
            '--args', '--disable-background-networking,--disable-component-update,--no-first-run,--host-resolver-rules=MAP * ~NOTFOUND',
            '--json',
        ];
        const browser = (command, input) => {
            let raw;
            try {
                raw = execFileSync('agent-browser', [...args, ...command], {
                    cwd: temp,
                    env: browserEnv,
                    input,
                    windowsHide: true,
                    encoding: 'utf8',
                    timeout: 30_000,
                    maxBuffer: 2 * 1024 * 1024,
                });
            } catch (error) {
                // Report the failed operation even if a Windows profile handle delays cleanup.
                console.error(lang, command[0], error.code ?? error.status, error.stdout?.slice(0, 300));
                throw error;
            }
            const reply = JSON.parse(raw);
            assert.equal(reply.success, true, `Browser command failed: ${command.join(' ')}`);
            return reply.data;
        };
        const evaluate = expression => browser(['eval', '--stdin'], expression).result;
        const page = (fn, ...values) => evaluate('(' + fn.toString() + ')(...' + JSON.stringify(values) + ')');
        let opened = false;

        try {
            browser(['open', 'about:blank']);
            opened = true;
            browser(['set', 'offline', 'on']);

            const flow = (name, fn) => {
                let executedMatchers = 0;
                fn((actual, wanted, detail = '') => {
                    assert.deepEqual(actual, wanted, `${lang}/${name}${detail ? `: ${detail}` : ''}`);
                    executedMatchers += 1;
                });
                evidence.push({ id: `${lang}/${name}`, name, state: 'passed', executedMatchers });
            };

            browser(['set', 'viewport', '1280', '860']);
            browser(['open', url]);
            browser(['set', 'offline', 'on']);

            // Flow 1: All 7 primary tabs + topbar ⓘ About navigation & zero overflow at 1280x860 (10 checks)
            flow('navigation', check => {
                check(evaluate('location.href'), url, 'url');
                check(evaluate('navigator.onLine'), false, 'offline');
                check(evaluate('window.__ACM_WEBVIEW_CLIENT__?.buildId'), expectedBuildId, 'client buildId');
                check(evaluate('document.documentElement.lang'), lang === 'en' ? 'en' : 'zh-CN', 'html lang');
                check(evaluate('document.body.dataset.acmSurface'), 'app-sidecar', 'surface');
                check(
                    evaluate('Array.from(document.querySelectorAll("#tabBar [role=tab]")).map(b => b.dataset.tab).join(",")'),
                    'overview,requests,sessions,context,usage,quotas,settings',
                    '7 canonical primary tabs rendered in exact order',
                );
                check(evaluate('document.body.dataset.activeTab'), 'overview', 'initial activeTab');

                // Cycle through every single primary tab + ⓘ About and verify pane visibility & zero horizontal overflow
                let allViewsClean = true;
                for (const tabId of ['overview', 'requests', 'sessions', 'context', 'usage', 'quotas', 'settings']) {
                    browser(['click', `#tabBtn-${tabId}`]);
                    const ok = evaluate(`document.body.dataset.activeTab === ${JSON.stringify(tabId)} && document.querySelector(${JSON.stringify(`#tab-${tabId}`)})?.getBoundingClientRect().height > 0 && document.documentElement.scrollWidth <= 1280`);
                    if (!ok) { allViewsClean = false; break; }
                }
                browser(['click', '#topbarAboutBtn']);
                if (!evaluate('document.body.dataset.activeTab === "about" && document.querySelector("#tab-about")?.getBoundingClientRect().height > 0 && document.documentElement.scrollWidth <= 1280')) {
                    allViewsClean = false;
                }
                browser(['click', '#tabBtn-settings']);
                check(allViewsClean, true, 'all 7 primary tabs + About render with 0 horizontal overflow at 1280x860');
                check(
                    evaluate('document.querySelector("#tabBtn-settings")?.getAttribute("aria-selected")'),
                    'true',
                    'settings aria-selected',
                );
                check(
                    evaluate('Boolean(document.querySelector("#topbarAboutBtn")) && document.querySelector("#tab-settings").getBoundingClientRect().height > 0 && document.querySelector("#tab-overview").getBoundingClientRect().height === 0'),
                    true,
                    'settings visible & about utility button present',
                );
            });

            // Flow 2: sample the actual setting change at the window bubble phase, after
            // the panel's delegated handler and before the next animation frame.
            flow('themes_and_drawers', check => {
                const palette = {
                    paper: ['rgb(237, 234, 228)', 'light', '#007594'],
                    ink: ['rgb(31, 40, 41)', 'dark', '#31CEFF'],
                    light: ['rgb(255, 255, 255)', 'light', '#007B9B'],
                    dark: ['rgb(20, 21, 22)', 'dark', '#31CEFF'],
                };
                const hostScheme = evaluate(`matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'`);
                const sequence = ['ink', 'paper', 'dark', 'light'];
                const byTheme = Object.fromEntries(sequence.map(name => [name, []]));
                const measure = () => page(() => {
                    window.themeAtChange = null;
                    window.addEventListener('change', event => {
                        const style = getComputedStyle(document.body);
                        const sample = document.querySelector('#settingsGroupDisplay [data-partition-key="rules"] svg rect:last-child');
                        const grid = Array.from(document.querySelectorAll('#ctxWaffleStage .wf-cell'));
                        const unsplit = grid.filter(cell => cell.dataset.partitionKey === 'other');
                        const replies = grid.filter(cell => cell.dataset.partitionKey === 'assistant_thinking');
                        window.themeAtChange = {
                            selected: event.target.value,
                            theme: document.body.dataset.theme,
                            surface: document.documentElement.dataset.acmTheme,
                            scheme: style.colorScheme,
                            background: style.backgroundColor,
                            duration: style.transitionDuration,
                            patterns: document.querySelector('#toggleA11yPatternOverlay').checked,
                            series: style.getPropertyValue('--c1').trim(),
                            fill: sample?.getAttribute('fill'),
                            cells: grid.length,
                            unsplit: unsplit.length,
                            striped: unsplit.filter(cell => getComputedStyle(cell).backgroundImage.startsWith('repeating-linear-gradient(')).length,
                            replies: replies.length,
                            bayer: replies.filter(cell => cell.querySelector('rect[fill="url(#acm-pat-bayer)"]')).length,
                            textured: document.querySelectorAll('#ctxWaffleStage .wf-cell rect[fill^="url(#acm-pat-"]').length,
                        };
                    }, { once: true });
                });
                const patternToggle = 'label:has(#toggleA11yPatternOverlay)';
                for (const patterns of [false, true]) {
                    if (patterns) { browser(['click', patternToggle]); }
                    for (const theme of sequence) {
                        measure();
                        browser(['select', '#themeModeSelect', theme]);
                        byTheme[theme].push(evaluate('window.themeAtChange'));
                    }
                }
                for (const [theme, [background, scheme, series]] of Object.entries(palette)) {
                    check(byTheme[theme], [false, true].map(patterns => ({
                        selected: theme, theme, surface: theme, scheme, background, duration: '0s', patterns,
                        series: patterns ? (scheme === 'dark' ? '#56B4E9' : '#005A8E') : series,
                        fill: patterns ? 'url(#acm-pat-hatch45)' : 'var(--c3)',
                        // The fixture reports 184,320 unsplit prompt tokens and 2,400 reply tokens.
                        // All 400 cells are accounted for. Only the reply texture toggles.
                        cells: 400, unsplit: 395, striped: 395, replies: 5,
                        bayer: patterns ? 5 : 0, textured: patterns ? 5 : 0,
                    })), theme + ' and patterned ' + theme + ' use the correct palette with a synchronous polarity cut');
                }
                browser(['click', patternToggle]);
                browser(['select', '#themeModeSelect', 'auto']);
                check(page(() => {
                    const defs = Array.from(document.querySelectorAll('pattern[id^="acm-pat-"]'));
                    return [new Set(defs.map(p => p.id)).size >= 12, defs.every(p => p.children.length > 0),
                        document.querySelector('#toggleA11yPatternOverlay').checked,
                        document.querySelector('#autoThemePairSelect').getBoundingClientRect().width > 0,
                        getComputedStyle(document.body).colorScheme];
                }), [true, true, false, true, hostScheme], '12 distinct SVG patterns, actual toggle off and switch to Auto');

                // Test the actual hit target, including when the fixture's unbound shield is disabled.
                const hit = selector => page(sel => {
                    const el = document.querySelector(sel);
                    const r = el.getBoundingClientRect();
                    return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
                }, selector);
                const inspect = () => page(() => {
                    const drawer = document.getElementById('acmPersistentDrawerRoot');
                    const detail = drawer.querySelector('[data-req-id], [data-turn-drawer="true"], [data-ctx-inspector-item]');
                    return {
                        kind: !drawer.hidden && detail ? drawer.dataset.drawerKind : null,
                        key: drawer.dataset.drawerKey,
                        view: document.body.dataset.activeTab,
                        request: detail?.dataset.reqId || detail?.dataset.requestId,
                        session: detail?.dataset.sessionHandle,
                        item: detail?.dataset.ctxInspectorItem,
                        stages: Array.from(drawer.querySelectorAll('[data-wf-stage]'), el => el.dataset.wfStage),
                        tokens: drawer.querySelector('#wfJumpCtxBtn')?.getAttribute('aria-expanded'),
                        text: drawer.innerText,
                    };
                });
                const refresh = time => {
                    browser(['click', '#refreshBtn']);
                    const accepted = page(expected => new Promise(resolve => {
                        const clock = document.querySelector('.update-time');
                        const changed = () => clock?.textContent.includes(expected);
                        if (!clock || changed()) { resolve(Boolean(clock)); return; }
                        const observer = new MutationObserver(() => {
                            if (changed()) { observer.disconnect(); clearTimeout(timeout); resolve(true); }
                        });
                        const timeout = setTimeout(() => { observer.disconnect(); resolve(false); }, 10_000);
                        observer.observe(clock, { childList: true, subtree: true, characterData: true });
                    }), time);
                    if (!accepted) { throw new Error(lang + ': no refresh received for ' + time); }
                    return inspect();
                };
                const close = () => {
                    browser(['press', 'Escape']);
                    return page(() => {
                        const focus = document.activeElement;
                        return {
                            closed: document.getElementById('acmPersistentDrawerRoot').hidden,
                            id: focus?.id, row: focus?.dataset.openWf, session: focus?.dataset.sxOpen,
                        };
                    });
                };
                browser(['click', '#tabBtn-requests']);
                browser(['hover', '[data-req-m="ctxDelta"]']);
                const preview = page(() => {
                    const tip = document.getElementById('acmRichTipPopover');
                    return !tip.hidden && getComputedStyle(tip).pointerEvents === 'none';
                });
                const filtersReachable = hit('#reqMoreFiltersBtn');
                browser(['click', '#reqMoreFiltersBtn']);
                const expanded = evaluate('document.getElementById("reqMoreFiltersBtn").getAttribute("aria-expanded")');
                browser(['click', '#reqMoreFiltersBtn']);
                const row = page(() => {
                    const el = document.querySelector('#reqListBody tr[data-open-wf]');
                    return { request: el.dataset.openWf, session: el.dataset.sessionHandle };
                });
                const requestSelector = '#reqListBody tr[data-open-wf=' + JSON.stringify(row.request) + ']';
                browser(['click', requestSelector]);
                browser(['click', '#reqTableHeading .req-help']);
                browser(['click', '#acmRichTipBody']);
                const pinned = evaluate('document.querySelector("#acmRichTipPopover:not([hidden])")?.dataset.pinned');
                browser(['press', 'Escape']);
                const tipFocus = page(() => document.getElementById('acmRichTipPopover').hidden
                    && !document.getElementById('acmPersistentDrawerRoot').hidden
                    && document.activeElement.matches('#reqTableHeading .req-help'));
                browser(['click', '#wfJumpCtxBtn']);
                const request = inspect();
                const nextRequest = refresh('12:00:04');
                const requestFocus = close();
                const stages = ['idle_cache', 'ttft', 'thinking_est', 'decode_est', 'tool_gap_est'];
                check([request, nextRequest].map(d => [d.view, d.kind, d.request, d.stages, d.tokens]).concat([
                    [preview, filtersReachable, expanded, pinned, tipFocus],
                    [request.key === nextRequest.key, request.text !== nextRequest.text, requestFocus.closed, requestFocus.row],
                ]), [
                    ['requests', 'request', row.request, stages, 'true'],
                    ['requests', 'request', row.request, stages, 'true'],
                    [true, true, 'true', 'true', true],
                    [true, true, true, row.request],
                ], 'hover passes through, pinned help owns Escape, five stages, refreshed tokens and exact row focus');

                browser(['press', 'Enter']);
                browser(['click', '#wfJumpTurnKBtn']);
                const sessionDrawer = inspect();
                const shieldHits = [hit('#displayPrivacyToggle')];
                browser(['set', 'viewport', '360', '800']);
                shieldHits.push(hit('#displayPrivacyToggle'));
                browser(['set', 'viewport', '1280', '860']);
                const nextSession = refresh('12:00:08');
                const sessionFocus = close();
                check([sessionDrawer, nextSession].map(d => [d.view, d.kind, d.session, d.request]).concat([
                    shieldHits,
                    [sessionDrawer.key === nextSession.key, sessionDrawer.text !== nextSession.text, sessionFocus.closed, sessionFocus.session],
                ]), [
                    ['sessions', 'session', row.session, row.request],
                    ['sessions', 'session', row.session, row.request],
                    [true, true],
                    [true, true, true, row.session],
                ], 'session drawer leaves shield reachable at both widths, preserves selection and returns focus');

                browser(['click', '#tabBtn-context']);
                const trigger = '#ctxLocateLargestBtn[data-action="inspectContextItem"]';
                const item = page(selector => document.querySelector(selector).dataset.ctxItemId, trigger);
                browser(['click', trigger]);
                const context = inspect();
                const nextContext = refresh('12:00:12');
                const contextFocus = close();
                check([context, nextContext].map(d => [d.view, d.kind, d.item]).concat([
                    [context.key === nextContext.key, context.text !== nextContext.text, contextFocus.closed, contextFocus.id],
                ]), [
                    ['context', 'context', item],
                    ['context', 'context', item],
                    [true, true, true, 'ctxLocateLargestBtn'],
                ], 'live context item refresh and focus restoration to the replacement trigger');
            });

            // Flow 3: narrow navigation, viewport recovery and image model metadata.
            flow('narrow_aux_and_m470', check => {
                const narrowTabs = [];
                for (const width of [320, 360]) {
                    browser(['set', 'viewport', String(width), '800']);
                    const visited = [];
                    for (const tab of ['overview', 'requests', 'sessions', 'context', 'usage', 'settings', 'quotas']) {
                        browser(['click', '#tabBtn-' + tab]);
                        const result = page(async (id, w) => {
                            // The selected label changes weight, and the client restores
                            // scroll and the tab indicator on consecutive frames.
                            await document.fonts.ready;
                            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                            const tabs = Array.from(document.querySelectorAll('#tabBar [role=tab]'));
                            const visible = document.getElementById('tab-' + id);
                            if (innerWidth !== w || document.documentElement.scrollWidth > w) { return id + ': overflow'; }
                            if (document.body.dataset.activeTab !== id || visible.getBoundingClientRect().height <= 0
                                || document.getElementById('tabBtn-' + id).getAttribute('aria-selected') !== 'true') {
                                return id + ': activation';
                            }
                            const tops = tabs.map(t => t.getBoundingClientRect().top);
                            if (tabs.length !== 7 || Math.max(...tops) - Math.min(...tops) > 1) { return id + ': tab row'; }
                            for (const button of tabs) {
                                const rect = button.getBoundingClientRect();
                                const label = button.querySelector('.tab-label-short');
                                if (rect.left < 0 || rect.right > w || rect.width < 36 || rect.height < 38
                                    || !label?.textContent.trim() || !label.clientWidth || label.scrollWidth > label.clientWidth + 1
                                    || label.getAttribute('aria-hidden') !== 'true'
                                    || !button.querySelector('.tab-label-wide')?.textContent.trim()) {
                                    return { id, clipped: button.id, rect: rect.toJSON(), label: label?.textContent,
                                        width: label?.clientWidth, scroll: label?.scrollWidth, available: innerWidth,
                                        text: button.querySelector('.tab-label-wide')?.textContent, hidden: label?.getAttribute('aria-hidden') };
                                }
                            }
                            return id;
                        }, tab, width);
                        visited.push(result);
                    }
                    narrowTabs.push(visited);
                }
                check(evaluate('window.innerWidth'), 360, '360px width');
                check(evaluate('window.innerHeight'), 800, '800px height');
                check(narrowTabs, [320, 360].map(() => ['overview', 'requests', 'sessions', 'context', 'usage', 'settings', 'quotas']),
                    'all seven tabs activate, remain legible and fit a single row at 320px and 360px');
                check(
                    evaluate(`(() => {
                        const imgSpecs = document.getElementById('model-specs-image')?.textContent || '';
                        const m470Pos = imgSpecs.indexOf('Nano Banana 3');
                        const m21Pos = imgSpecs.indexOf('Gemini 3.1 Flash Image');
                        const hasLimits = (imgSpecs.includes('131,072') || imgSpecs.includes('128K')) && (imgSpecs.includes('65,536') || imgSpecs.includes('64K'));
                        const hasThinkingNote = imgSpecs.includes('Not reported by host') || imgSpecs.includes('宿主未上报');
                        return m470Pos >= 0 && m21Pos > m470Pos && hasLimits && hasThinkingNote;
                    })()`),
                    true,
                    'Nano Banana 3 (M470, 131,072/65,536) renders ahead of M21 with host-unreported thinking note',
                );
                browser(['click', '#tabBtn-overview']);
                check(
                    evaluate('document.body.dataset.activeTab === "overview" && document.documentElement.scrollWidth <= 360'),
                    true,
                    'overview tab clickable & zero overflow at 360px',
                );
                browser(['set', 'viewport', '1280', '860']);
                check(evaluate('window.innerWidth'), 1280, 'restored wide viewport');
            });

            // Flow 4: Keyboard roving/activation + zero network + zero errors (6 checks)
            flow('keyboard', check => {
                browser(['focus', '#tabBtn-settings']);
                browser(['press', 'Home']);
                check(evaluate('document.activeElement?.id'), 'tabBtn-overview', 'Home focuses overview tab');
                browser(['press', 'ArrowRight']);
                const secondTabId = evaluate('document.querySelectorAll("#tabBar [role=tab]")[1]?.id');
                check(evaluate('document.activeElement?.id'), secondTabId, 'ArrowRight focuses 2nd tab');
                browser(['press', 'Enter']);
                const expectedSecondKey = String(secondTabId || '').replace(/^tabBtn-/, '');
                check(evaluate('document.body.dataset.activeTab'), expectedSecondKey, 'Enter activates 2nd tab');
                check(
                    evaluate(`document.querySelector(${JSON.stringify(`#tab-${expectedSecondKey}`)})?.getBoundingClientRect().height > 0`),
                    true,
                    '2nd tab pane visible',
                );
                check(
                    evaluate('performance.getEntriesByType("resource").filter(entry => /^https?:/.test(entry.name)).length'),
                    0,
                    'zero outbound http/https resources',
                );
                check(browser(['errors']).errors, [], 'zero runtime browser errors');
            });
        } finally {
            try {
                if (opened) { browser(['close']); }
            } finally {
                rmSync(scratch, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 });
            }
        }
    }

    return evidence;
}

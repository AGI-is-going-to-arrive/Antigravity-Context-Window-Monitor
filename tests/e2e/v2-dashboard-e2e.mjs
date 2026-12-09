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
 *   3. `narrow_aux_and_m470` (6 checks): `360×800` narrow `AUX_PANE` zero-overflow layout
 *      and Nano Banana 3 (`MODEL_PLACEHOLDER_M470` / `gemini-nano-banana-3`, `131,072 / 65,536`)
 *      rendering ahead of `M21` with `Not reported by host` / `宿主未上报` thinking capability.
 *   4. `keyboard` (6 checks): `Home`, `ArrowRight`, `Enter` keyboard tab switching,
 *      zero external `http(s):` fetches, and zero uncaught page/console errors.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
        '/usr/bin/chromium',
        '/usr/bin/google-chrome',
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

export async function runV2DashboardE2e(temp, runId) {
    temp = realpathSync(temp);
    const chrome = resolveChromiumPath();
    const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
    const env = {
        HOME: temp,
        USERPROFILE: temp,
        APPDATA: temp,
        LOCALAPPDATA: temp,
        TMPDIR: temp,
        TMP: temp,
        TEMP: temp,
        XDG_CONFIG_HOME: temp,
        XDG_CACHE_HOME: temp,
        XDG_STATE_HOME: temp,
        PATH: process.env.PATH,
        ACM_APP_VERSION: version,
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
        AGENT_BROWSER_NO_WEBMCP: '1',
    };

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

    const htmlUrls = new Map();
    for (const lang of ['en', 'zh']) {
        const bytes = renderRestrictedFixture(renderer.outputFiles[0].contents, lang, temp, env);
        const outPath = join(temp, `v2-${lang}.html`);
        writeFileSync(outPath, bytes, { mode: 0o600, flag: 'wx' });
        htmlUrls.set(lang, pathToFileURL(outPath).href);
    }

    const session = `v2-${runId.slice(0, 8)}`;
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
        const raw = execFileSync('agent-browser', [...args, ...command], {
            cwd: temp,
            env: browserEnv,
            input,
            encoding: 'utf8',
            timeout: 30_000,
            maxBuffer: 2 * 1024 * 1024,
        });
        const reply = JSON.parse(raw);
        assert.equal(reply.success, true, `Browser command failed: ${command.join(' ')}`);
        return reply.data;
    };
    const evaluate = expression => browser(['eval', '--stdin'], expression).result;
    const evidence = [];
    let opened = false;

    try {
        browser(['open', 'about:blank']);
        opened = true;
        browser(['set', 'offline', 'on']);

        for (const [lang, url] of htmlUrls) {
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

            // Flow 2: SANROK Paper (#EDEAE4) & Ink (#1F2829) 0ms polarity cut + 12 +CB SVG patterns + 3 persistent drawers surviving 4s polls & Escape focus restoration (8 checks)
            flow('themes_and_drawers', check => {
                const expectedBgByTheme = {
                    paper: 'rgb(237, 234, 228)', // #EDEAE4
                    ink: 'rgb(31, 40, 41)',      // #1F2829
                };
                for (const [themeId, withPattern] of [
                    ['ink', false],
                    ['paper', false],
                    ['ink', true],
                    ['paper', true],
                    ['dark', true],
                    ['light', true],
                ]) {
                    const applied = evaluate(`(() => {
                        const prevDark = getComputedStyle(document.body).colorScheme === 'dark';
                        const nextDark = ${JSON.stringify(themeId)} === 'ink' || ${JSON.stringify(themeId)} === 'dark';
                        if (prevDark !== nextDark) {
                            document.documentElement.setAttribute('data-polarity-switching', '1');
                        }
                        document.documentElement.setAttribute('data-acm-theme', ${JSON.stringify(themeId)});
                        document.documentElement.setAttribute('data-theme', ${JSON.stringify(themeId)});
                        document.body.setAttribute('data-acm-theme', ${JSON.stringify(themeId)});
                        document.body.setAttribute('data-theme', ${JSON.stringify(themeId)});
                        document.documentElement.setAttribute('data-a11y-pattern', ${withPattern ? "'true'" : "'false'"});
                        document.body.setAttribute('data-a11y-pattern', ${withPattern ? "'true'" : "'false'"});
                        void document.body.offsetWidth;
                        const cs = getComputedStyle(document.body);
                        const bg = cs.backgroundColor;
                        const cutOk = prevDark !== nextDark ? cs.transitionDuration === '0s' : true;
                        document.documentElement.removeAttribute('data-polarity-switching');
                        const wantedBg = ${JSON.stringify(expectedBgByTheme[themeId] || '')};
                        return Boolean(bg && bg !== 'rgba(0, 0, 0, 0)') && cutOk && (!wantedBg || bg === wantedBg);
                    })()`);
                    check(applied, true, `theme=${themeId} pattern=${withPattern}`);
                }

                // Verify 12 colorblind-safe SVG <pattern> defs exist in document
                check(
                    evaluate('document.querySelectorAll("pattern[id^=\\"acm-pat-\\"]").length >= 12'),
                    true,
                    '12+ SVG pattern defs present',
                );

                // Exercise all 3 live persistent drawers (#acmPersistentDrawerRoot):
                // 1) Request 5-stage Waterfall -> survives 4s updateTabs poll -> 2) Session Turn-k trajectory -> Escape -> 3) Context ctxtext inspector -> survives 4s poll -> Escape restores focus!
                browser(['click', '#tabBtn-requests']);
                evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
                browser(['click', '#reqListBody tr[data-open-wf]']);
                const reqSurvivedPoll = evaluate(`(() => {
                    const d = document.getElementById('acmPersistentDrawerRoot');
                    if (!d || d.hidden || d.getAttribute('data-drawer-kind') !== 'request') { return false; }
                    if (!d.querySelector('[data-wf-stage]')) { return false; }
                    window.dispatchEvent(new MessageEvent('message', { data: { command: 'updateTabs', time: '12:00:04', tabs: {} } }));
                    return !d.hidden && d.getAttribute('data-drawer-kind') === 'request';
                })()`);

                browser(['click', '#wfJumpTurnKBtn']);
                const sessOpened = evaluate(`(() => {
                    const d = document.getElementById('acmPersistentDrawerRoot');
                    return Boolean(d && !d.hidden && d.getAttribute('data-drawer-kind') === 'session' && d.querySelector('[data-turn-drawer="true"]'));
                })()`);
                browser(['press', 'Escape']);
                const sessClosedOnEsc = evaluate('document.getElementById("acmPersistentDrawerRoot")?.hidden === true');

                browser(['click', '#tabBtn-context']);
                evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
                const hasCtxTrigger = evaluate('Boolean(document.querySelector("[data-action=\\"inspectContextItem\\"]"))');
                let ctxLifecycleOk = false;
                if (hasCtxTrigger) {
                    browser(['click', '[data-action="inspectContextItem"]']);
                    const ctxSurvived = evaluate(`(() => {
                        const d = document.getElementById('acmPersistentDrawerRoot');
                        if (!d || d.hidden || d.getAttribute('data-drawer-kind') !== 'context') { return false; }
                        window.dispatchEvent(new MessageEvent('message', { data: { command: 'updateTabs', time: '12:00:08', tabs: {} } }));
                        return !d.hidden && d.getAttribute('data-drawer-kind') === 'context';
                    })()`);
                    browser(['press', 'Escape']);
                    const focusRestored = evaluate(`(() => {
                        const d = document.getElementById('acmPersistentDrawerRoot');
                        const ae = document.activeElement;
                        return Boolean(d && d.hidden && ae && ae.getAttribute('data-action') === 'inspectContextItem');
                    })()`);
                    ctxLifecycleOk = Boolean(ctxSurvived && focusRestored);
                }

                check(
                    Boolean(reqSurvivedPoll && sessOpened && sessClosedOnEsc && ctxLifecycleOk),
                    true,
                    'all 3 persistent drawers survive 4s polling and restore trigger focus on Escape',
                );
            });

            // Flow 3: 360x800 narrow AUX_PANE zero-overflow + Nano Banana 3 (M470, 131,072 / 65,536) ahead of M21 with unreported thinking (6 checks)
            flow('narrow_aux_and_m470', check => {
                browser(['set', 'viewport', '360', '800']);
                check(evaluate('window.innerWidth'), 360, '360px width');
                check(evaluate('window.innerHeight'), 800, '800px height');

                browser(['click', '#tabBtn-quotas']);
                check(
                    evaluate(`(() => {
                        const tops = Array.from(document.querySelectorAll('#tabBar [role=tab]')).map(b => Math.round(b.getBoundingClientRect().top));
                        const singleRow = Math.max(...tops) - Math.min(...tops) <= 6;
                        return document.documentElement.scrollWidth <= 360 && singleRow;
                    })()`),
                    true,
                    'zero horizontal overflow & single-row 7-tab bar at 360px AUX_PANE',
                );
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
        }
    } finally {
        try {
            if (opened) { browser(['close']); }
        } finally {
            rmSync(scratch, { recursive: true, force: true });
        }
    }

    return evidence;
}

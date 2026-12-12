import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { getLanguage, setLanguageInMemory } from '../../src/i18n-core';
import { buildContextTabContent, getContextTabStyles } from '../../src/webview-context-tab';
import { getEditorialStyles } from '../../src/webview-editorial-styles';
import { buildSvgPatternDefsHtml } from '../../src/core/svg-print-patterns';

const chrome = [
    process.env.ACM_GATE_CHROMIUM,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    ...[process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
        .map(root => join(root!, 'Google/Chrome/Application/chrome.exe')),
].find((path): path is string => !!path && existsSync(path));

function fixture(lang: 'en' | 'zh') {
    const sessionHandle = 's:' + 'a'.repeat(24);
    const html = buildContextTabContent({
        usedTokens: 2100, compactionLimitTokens: 8000, nativeLimitTokens: 16000, a11yPatternOverlay: true,
        activeIdentity: { sessionHandle, sessionLabel: '', workspaceHandle: '', workspaceLabel: '' },
        requests: Array.from({ length: 90 }, (_, i) => ({
            sessionHandle, id: 'r:' + i.toString(16).padStart(24, '0'), turnIndex: i + 1, model: '',
            contextTokensUsed: 400 + i * 20, compacted: i === 11,
        })),
        partitions: { chat: 500, tool_results: 1600 },
        items: Array.from({ length: 12 }, (_, i) => ({
            id: String(i), title: 'secret title', partitionKey: i < 10 ? 'tool_results' : 'chat',
            stepIndex: i + 1, tokens: (i + 1) * 10, diskBytes: 300 - i,
        })),
    });
    const client = buildSync({
        stdin: { contents: `
            export { mountContextTabController } from './context-treemap';
            export { createPersistentDrawerController } from './drawer-shell';
        `, resolveDir: join(__dirname, '../../src/client/browser') },
        platform: 'browser', bundle: true, format: 'iife', globalName: 'contextTest', write: false,
    }).outputFiles[0].text;
    return `<!doctype html><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
        <style>${getEditorialStyles()}${getContextTabStyles()}</style>
        <body data-theme-mode="dark" data-lang="${lang}" data-a11y-pattern="true" data-hide-hover-tips="true">
        ${buildSvgPatternDefsHtml()}<main>${html}</main>
        <script>${client.replace(/<\/script/gi, '<\\/script')}</script>
        <script>
        const host = document.querySelector('main');
        const initial = host.innerHTML;
        const drawer = contextTest.createPersistentDrawerController(document);
        const ctrl = contextTest.mountContextTabController({ container: host, drawer });
        const $ = selector => document.querySelector(selector);
        const check = (value, message) => { if (!value) throw Error(message); };
        const number = () => host.querySelectorAll('tbody tr:not([hidden])').length;
        const event = type => new Event(type, { bubbles: true });
        try {
            const point = () => $('.cx-point[aria-pressed=true]');
            check(!host.querySelector('[title]'), 'native title on disabled mount');
            check(point().getAttribute('aria-label').includes('${lang === 'en' ? 'Request' : '请求'}'), 'point name');
            point().focus();
            point().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
            check(document.activeElement === point() && point().dataset.ctxPoint === '88', 'point keyboard');
            check(!host.querySelector('[title]'), 'native title after keyboard change');
            const tips = enabled => {
                document.body.dataset.hideHoverTips = String(!enabled);
                ctrl.syncHoverTips();
            };
            tips(true);
            for (const el of host.querySelectorAll('[data-ctx-nav], .cx-point')) {
                check(el.title && el.title === el.getAttribute('aria-label'), 'restore native label');
            }
            check($('.wf-cell').title, 'grid title');
            ctrl.patchInPlace(initial);
            check(point().title && $('.wf-cell').title, 'enabled after poll');
            tips(false);
            check(!host.querySelector('[title]'), 'disable existing titles');
            ctrl.patchInPlace(initial);
            check(!host.querySelector('[title]'), 'disabled after poll');
            $('[data-ctx-nav=latest]').click();
            for (const width of [1200, 360, 300]) {
                host.style.width = width + 'px';
                check(host.scrollWidth <= width, 'overflow ' + width);
            }
            check(number() === 8, 'first eight');
            $('#ctxShowAll').click();
            check(number() === 12, 'expand');
            $('[data-ctx-filter=tool_results]').click();
            check(number() === 8, 'filter collapses');
            $('#ctxShowAll').click();
            check(number() === 10, 'expand filter');
            $('#ctxShowAll').click();
            check(number() === 8, 'collapse');
            $('[data-ctx-viz-mode=grid]').click();
            check(!$('#ctxWaffleStage').hidden && $('.wf-cell.is-selected'), 'grid selection');
            $('#ctxItemSort').value = 'asc';
            $('#ctxItemSort').dispatchEvent(event('change'));
            check($('tbody tr').dataset.tokens === '10', 'sort numeric');
            $('[data-ctx-nav=older]').click();
            $('[data-ctx-nav=compression]').click();
            check($('.cx-point[aria-pressed=true]').dataset.compressed === 'true', 'seek compression');
            const request = $('#ctxOpenRequest').dataset.ctxRequest;
            const input = $('#ctxItemSearchInput');
            input.focus();
            input.dispatchEvent(event('compositionstart'));
            input.value = '匹配';
            check(!ctrl.patchInPlace(initial) && document.activeElement === input, 'IME');
            input.dispatchEvent(event('compositionend'));
            check(!$('#ctxNoMatch').hidden, 'empty search');
            check(ctrl.patchInPlace(initial), 'poll');
            check(document.activeElement.value === '匹配', 'search focus');
            check($('#ctxOpenRequest').dataset.ctxRequest === request, 'selection after poll');
            check(!$('#ctxWaffleStage').hidden && $('#ctxItemSort').value === 'asc', 'poll state');
            $('[data-action=clearContextFilter]').click();
            $('#ctxLocateLargestBtn').click();
            check(drawer.isOpen() && $('.ctx-inspector-stats').innerText.includes('1.50%'), 'real item share');
            ctrl.patchInPlace(initial);
            check(drawer.isOpen(), 'inspector survives poll');
            $('[data-ctx-show-category]').click();
            check(!drawer.isOpen() && number() === 2, 'inspect category');
            $('#ctxLocateLargestBtn').click();
            ctrl.patchInPlace(initial.replaceAll('${sessionHandle}', 's:' + 'b'.repeat(24)));
            check(!drawer.isOpen() && number() === 8, 'session reset');
            check($('#ctxOpenRequest').dataset.ctxRequest !== request, 'discard old point');
            ctrl.dispose(); drawer.dispose();
            parent.document.body.textContent = 'context-ok';
        } catch (error) { parent.document.body.textContent = 'failed-' + error.message; }
        </script>`;
}

describe.skipIf(!chrome)('Offline Chromium context controls', () => {
    it.each(['en', 'zh'] as const)('keeps accessible context controls and scoped state across polls (%s)', lang => {
        const dir = mkdtempSync(join(tmpdir(), 'acm-context-ui-'));
        const previous = getLanguage();
        try {
            setLanguageInMemory(lang);
            const path = join(dir, 'context.html');
            const srcdoc = fixture(lang).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
            writeFileSync(path, `<!doctype html><body><iframe width="1210" height="800" srcdoc="${srcdoc}"></iframe>`);
            const result = execFileSync(chrome!, [
                '--headless', '--no-first-run', '--disable-background-networking', '--disable-component-update',
                '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain', '--password-store=basic',
                '--user-data-dir=' + join(dir, 'profile'), '--dump-dom', pathToFileURL(path).href,
            ], { encoding: 'utf8', timeout: 15_000, maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
            expect(result.slice(-250)).toContain('<body>context-ok</body>');
        } finally {
            setLanguageInMemory(previous);
            rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        }
    });
});

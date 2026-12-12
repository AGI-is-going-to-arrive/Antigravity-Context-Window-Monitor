import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { buildDisplayMetadata, withDisplayMetadata } from '../../src/core/display-identity';
import { DailyStore } from '../../src/daily-store';
import { parseGMEntry } from '../../src/gm/parser';
import { getLanguage, setLanguageInMemory } from '../../src/i18n-core';
import { buildCalendarDashboardContent, buildCalendarExportData, type CalendarSourceFilter } from '../../src/webview-calendar-tab';
import { buildMonitorDocumentHtml, buildMonitorTabsPayload } from '../../src/webview-document';

// Exercise the working tree without rewriting the shared generated bundle.
vi.mock('../../src/client/generated/client-bundles.generated', async () => {
    const { buildSync } = await import('esbuild');
    const { resolve } = await import('node:path');
    const client = buildSync({
        entryPoints: [resolve(__dirname, '../../src/client/browser/webview-main.ts')],
        bundle: true, write: false, minify: true, platform: 'browser', format: 'iife',
        globalName: '__ACM_WEBVIEW_FACTORY__', target: ['es2022', 'chrome120'],
    });
    return { WEBVIEW_CLIENT_BUNDLE: client.outputFiles[0].text, WEBVIEW_CLIENT_BUILD_ID: 'offline-dashboard' };
});

const chrome = [
    process.env.ACM_GATE_CHROMIUM,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    ...[process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
        .map(root => join(root!, 'Google/Chrome/Application/chrome.exe')),
].find((path): path is string => !!path && existsSync(path));

const now = new Date(2026, 10, 27, 12);
const dates = ['2026-11-24', '2026-11-26'];
function fixture(lang: 'en' | 'zh', store: DailyStore) {
    const params = (count: number, strict = false, inputTokens = 10) => withDisplayMetadata({
        surface: 'ide' as const, now: now.getTime(), privacyMasked: true, backendStatus: 'connected' as const,
        dailyStore: store, calendarOptions: { now, sourceFilter: 'ide' as const, selectedDates: dates, selectedDate: dates[0] },
    }, buildDisplayMetadata({
        scope: { host: 'ide', windowId: 'panel', explicitPrivacy: strict }, language: lang, secret: new Uint8Array(32).fill(3),
    }, {
        trajectories: [], fallbacks: [], active: [], settled: [],
        requestHistory: Array.from({ length: count }, (_, i) => ({ cascadeId: 'private-' + i, calls: [
            { ...parseGMEntry({ chatModel: { model: 'gemini-4-carbon' }, stepIndices: [1] }),
                executionId: 'stable', inputTokens, createdAt: now.toISOString(), modelDisplay: 'Gemini 4 Carbon' },
        ] })),
    }));
    const patch = (count: number, strict = false, input?: number) => {
        const { overview, sessions, requests } = buildMonitorTabsPayload(params(count, strict, input));
        return { overview, sessions, requests };
    };
    const frames = {
        corrected: patch(1, true, 5000), two: patch(2), three: patch(3), strict: patch(1, true), empty: patch(0, true),
        noDays: { calendar: buildCalendarDashboardContent(store, 2026, 11, { now, sourceFilter: 'ide', selectedDates: [] }) },
        year: { calendar: buildCalendarDashboardContent(store, 2026, 11, {
            now, sourceFilter: 'ide', periodMode: 'year', selectedDate: dates[0],
        }) },
        day: { calendar: buildCalendarDashboardContent(store, 2026, 11, {
            now, sourceFilter: 'ide', selectedDate: dates[0], exportSelectedDateOnly: true,
        }) },
    };
    return buildMonitorDocumentHtml({
        ...params(1), initialTab: 'usage',
        extraHeadHtml: `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">
        <script>
        const sent = [];
        let state = {}, finish;
        window.acquireVsCodeApi = () => ({ getState: () => state, setState: v => state = v, postMessage: m => sent.push(m) });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => new Promise((_, reject) => finish = reject) } });
        </script>`,
        extraBodyEndHtml: `<script>
        (async () => {
            const frames = ${JSON.stringify(frames).replaceAll('<', '\\u003c')};
            const errors = [];
            const check = (ok, label) => { if (!ok) errors.push(label); };
            const $ = s => document.querySelector(s);
            const update = (tabs, displayPolicy = 'local') => window.dispatchEvent(new MessageEvent('message', {
                data: { command: 'updateTabs', tabs, displayPolicy, privacyMasked: true }
            }));
            const settle = () => new Promise(resolve => setTimeout(resolve, 0));
            for (const button of document.querySelectorAll('[data-cal-export]')) {
                check(button.getAttribute('aria-label') && button.tabIndex === 0, 'export accessible');
                button.click();
            }
            $('[data-action=calendarFilterSource][data-cal-source=all]').click();
            update(frames.noDays);
            $('[data-cal-export=json]').click();
            update(frames.year);
            $('[data-cal-export=csv]').click();
            update(frames.day);
            $('[data-cal-export=markdown]').click();
            $('#tabBtn-sessions').click();
            const search = $('#historySearchInput');
            search.focus();
            search.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
            search.value = 'Gemini';
            search.setSelectionRange(2, 2);
            search.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
            update(frames.two);
            update(frames.three);
            check(search === document.activeElement && search.value === 'Gemini', 'IME interrupted');
            search.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
            await settle();
            check(document.activeElement === $('#historySearchInput') && document.activeElement.value === 'Gemini', 'committed search');
            check(document.activeElement.selectionStart === 2, 'IME caret');
            check(document.querySelectorAll('.sx-row').length === 3, 'latest session patch');
            // A return to the displayed payload supersedes a pending change.
            const again = $('#historySearchInput');
            again.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
            update(frames.two);
            update(frames.three);
            again.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
            check(document.querySelectorAll('.sx-row').length === 3, 'reverted change');
            $('#tabBtn-overview').click();
            $('[data-overview-drill=sessions]').click();
            check(document.querySelectorAll('.sx-row').length === 3 && !$('#historySearchInput').value, 'overview drill');
            const directory = () => {
                $('#tabBtn-overview').click();
                $('#ovRestoreSessionsBtn').click();
            };
            const full = n => document.body.dataset.activeTab === 'sessions'
                && !$('#historySearchInput').value && !$('.sx-chips button')
                && $('#sx-span-0').getAttribute('aria-pressed') === 'true'
                && document.querySelectorAll('.sx-row').length === n;
            $('#tabBtn-overview').click();
            $('#tabBtn-sessions').click();
            check(!!$('#sx-clear-overview'), 'ordinary tab keeps overview scope');
            directory();
            check(full(3), 'explicit directory clears overview scope');
            $('#sx-span-1').click();
            const composing = $('#historySearchInput');
            composing.focus();
            composing.value = '无匹配';
            composing.dispatchEvent(new InputEvent('input', { bubbles: true }));
            $('#tabBtn-overview').click();
            $('#tabBtn-sessions').click();
            check(!$('.sx-row') && composing.value === '无匹配', 'ordinary tab keeps manual search');
            composing.focus();
            composing.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
            update(frames.two);
            directory();
            check(full(2), 'directory uses latest accepted rows during composition');
            composing.value = '迟到的输入';
            composing.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
            composing.dispatchEvent(new InputEvent('input', { bubbles: true }));
            check(full(2), 'late IME does not reinstate a cleared search');
            update(frames.three);
            directory();
            check(full(3), 'repeated directory uses the new authorized set');
            const abandoned = $('#historySearchInput');
            abandoned.focus();
            abandoned.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
            directory();
            abandoned.value = '过期';
            abandoned.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
            check(full(3), 'late composition without a pending refresh cannot narrow the directory');
            const field = $('#historySearchInput');
            field.focus();
            field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
            update(frames.two);
            $('#tabBtn-requests').click();
            $('#reqExportCsvBtn').click();
            $('#displayPrivacyToggle').click();
            update(frames.strict, 'strict');
            document.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
            check(document.querySelectorAll('.sx-row').length === 1, 'pending local session after masking');
            finish();
            await settle();
            check(!$('#reqFeedback textarea') && document.body.dataset.displayPolicy === 'strict', 'old local CSV');
            $('#reqExportCsvBtn').click();
            update(frames.empty, 'strict');
            finish();
            await settle();
            check($('#reqExportCsvBtn').disabled, 'revoked rows');
            check(!$('#reqFeedback textarea'), 'stale strict CSV');
            update(frames.strict, 'strict');
            $('#reqExportCsvBtn').click();
            finish();
            await settle();
            const fallback = $('#reqFeedback textarea');
            check(fallback && fallback.value.includes('Gemini') && !fallback.value.includes('private-')
                && fallback === document.activeElement && fallback.getAttribute('aria-label'), 'current CSV fallback');
            $('.req-vrow .rq-model button').click();
            const key = $('.req-waterfall-drawer').dataset.reqId;
            $('[data-req-copy=row]').click();
            update(frames.corrected, 'strict');
            check($('.req-waterfall-drawer').dataset.reqId === key, 'drawer key changed');
            finish();
            await settle();
            check(!$('#reqDrawerFeedback textarea'), 'stale single row');
            check(document.documentElement.scrollWidth <= innerWidth, 'overflow');
            parent.document.body.textContent = JSON.stringify({ errors, commands: sent.filter(m => m.command.startsWith('calendarExport')) });
        })().catch(e => parent.document.body.textContent = 'failed-' + e.message);
        </script>`,
    });
}

describe.skipIf(!chrome)('Dashboard scope in offline Chromium', () => {
    it.each([['zh', 320], ['en', 1100]] as const)('keeps visible exports and IME edits across refresh (%s, %i)', (lang, width) => {
        const dir = mkdtempSync(join(tmpdir(), 'acm-scope-'));
        const previous = getLanguage();
        try {
            setLanguageInMemory(lang);
            const store = new DailyStore();
            store.restoreSnapshot({ version: 1, records: Object.fromEntries(
                [...dates, '2026-11-25', '2026-11-27'].map((date, i) => [date, { date, cycles: [{
                    startTime: date + 'T06:00:00Z', endTime: date + 'T07:00:00Z', surface: i === 3 ? 'app' : 'ide',
                    totalReasoning: 0, totalToolCalls: 0, totalErrors: 0, totalInputTokens: 80, totalOutputTokens: 20,
                    estSteps: 1, modelNames: [], gmTotalCalls: 1, gmTotalTokens: 100, estimatedCost: 0.42,
                }] }]),
            ) });
            const html = fixture(lang, store).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
            const file = join(dir, 'page.html');
            writeFileSync(file, `<!doctype html><body><iframe width="${width}" height="600" srcdoc="${html}"></iframe>`);
            const output = execFileSync(chrome!, [
                '--headless', '--no-first-run', '--disable-background-networking', '--disable-component-update',
                '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain', '--password-store=basic',
                '--user-data-dir=' + join(dir, 'profile'), '--virtual-time-budget=1200', '--dump-dom', pathToFileURL(file).href,
            ], { encoding: 'utf8', timeout: 17_000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
            const result = output.match(/<body>([^<]*)<\/body>/)?.[1] ?? output.slice(-160);
            expect(result.slice(0, 160)).toMatch(/^\{/);
            const { errors, commands } = JSON.parse(result) as { errors: string[]; commands: {
                command: string; surfaceFilter?: CalendarSourceFilter; selectedDates?: string[]; startDate?: string; endDate?: string;
            }[] };
            expect.soft(errors).toEqual([]);
            expect(commands.map(m => m.command)).toEqual([
                'calendarExportMarkdown', 'calendarExportCsv', 'calendarExportJson', 'calendarExportJson',
                'calendarExportCsv', 'calendarExportMarkdown',
            ]);
            expect(commands[4]).toMatchObject({ startDate: '2026-01-01', endDate: '2026-11-27' });
            const expected = [dates, dates, dates, [], [dates[0], '2026-11-25', dates[1]], [dates[0]]];
            // Host filters changed to all while publication was pending.
            for (const [i, msg] of commands.entries()) {
                const bundle = buildCalendarExportData(store, 2026, 11, {
                    now, periodMode: 'all', sourceFilter: msg.surfaceFilter ?? 'all', selectedDates: msg.selectedDates,
                    rangeStart: msg.startDate, rangeEnd: msg.endDate,
                });
                expect.soft(bundle.meta.sourceFilter).toBe('ide');
                expect.soft(bundle.rows.map(row => row.date)).toEqual(expected[i]);
            }
        } finally {
            setLanguageInMemory(previous);
            rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        }
    });
});

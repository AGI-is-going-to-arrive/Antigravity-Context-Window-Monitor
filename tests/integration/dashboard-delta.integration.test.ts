import { chrome, renderOffline } from '../helpers/offline-chromium';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createSidecarRuntimeProvider } from '../../src/app/sidecar-runtime';
import { inPanelScope } from '../../src/app/sidecar-types';
import { getHostBridgeScript } from '../../src/app/host-bridge';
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
    return {
        WEBVIEW_CLIENT_BUNDLE: client.outputFiles[0].text, WEBVIEW_CLIENT_BUILD_ID: 'offline-dashboard',
        CDP_OVERLAY_CLIENT_BUILD_ID: 'offline-overlay', CDP_OVERLAY_CLIENT_BUNDLE: '',
    };
});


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
            update({ accountPopoverHasReady: true });
            update(frames.noDays);
            check($('.acct-popover-dot'), 'calendar delta cleared account readiness');
            update({ accountPopoverHasReady: false });
            check(!$('.acct-popover-dot'), 'stale account readiness');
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
            $('#tabBtn-settings').click();
            const section = $('#settingsGroupTelemetry');
            const toggle = () => new Promise(resolve => {
                section.addEventListener('toggle', resolve, { once: true });
                section.querySelector('summary').click();
            });
            await toggle();
            check(state.detailsOpen[section.id] === section.open, 'missing native toggle');
            window.__ACM_WEBVIEW_CLIENT__.unmount();
            await toggle();
            check(state.detailsOpen[section.id] !== section.open, 'disposed client still saved toggles');
            parent.document.body.textContent = JSON.stringify({ errors, commands: sent.filter(m => m.command.startsWith('calendarExport')) });
        })().catch(e => parent.document.body.textContent = 'failed-' + e.message);
        </script>`,
    });
}

describe.skipIf(!chrome)('Dashboard scope in offline Chromium', () => {
    it.each(['app-sidecar', 'ide'] as const)('keeps %s currency edits and tab navigation working across panel snapshots', async surface => {
        const dir = mkdtempSync(join(tmpdir(), 'acm-rate-'));
        const provider = createSidecarRuntimeProvider({
            statePath: join(dir, 'state.json'), autoStart: false, disableCliScan: true, enableAutoUpdateCheck: false,
            enableAgyUsageAutoFallback: false, deps: { homedir: () => dir, discoverLS: async () => null },
        });
        try {
            const frame = async (displayCurrency: string) => {
                const reply = await provider.handleAction({ command: 'setAppSetting', key: 'displayCurrency', value: displayCurrency, viewMode: 'aux' });
                expect(reply.ok).toBe(true);
                const { tabs, data } = await provider.getSnapshot({
                    subject: inPanelScope({ verifiedPrincipalId: 'fixture', boundWindowId: 'panel', sessionId: 'sidebar' }, 'sdk'),
                    viewMode: 'sidebar', authScope: 'sdk', includeTabs: true,
                });
                expect(tabs).not.toHaveProperty('settings');
                const requests = tabs?.requests;
                expect(requests).toContain('data-req-m="cost"');
                if (!data || typeof data !== 'object' || !('appSettings' in data)) {
                    throw new Error('Missing app settings in the sidebar snapshot');
                }
                expect(data.appSettings).toMatchObject({ displayCurrency });
                return { tabs: { requests }, data: { appSettings: data.appSettings }, privacyMasked: true, displayPolicy: 'strict' };
            };
            const frames = [await frame('CAD'), await frame('JPY')];
            const app = surface === 'app-sidecar';
            const html = buildMonitorDocumentHtml({
                surface, initialTab: 'settings', privacyMasked: true, appSettings: { displayCurrency: 'CAD' },
                extraHeadHtml: `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">
                <script>
                const sent = [], frames = ${JSON.stringify(frames).replaceAll('<', '\\u003c')};
                const replies = [];
                let index = 0;
                const app = ${app};
                if (app) {
                    window.sidecar = { fetch: async (url, options) => {
                        if (!options.body) return { ok: true, status: 200, json: async () =>
                            ({ unchanged: false, snapshot: structuredClone(frames[index]) }) };
                        sent.push(JSON.parse(options.body));
                        const response = new Promise(resolve => replies.push(resolve));
                        return { ok: true, status: 200, json: () => response };
                    } };
                } else {
                    window.acquireVsCodeApi = () => ({ getState: () => ({}), setState() {}, postMessage: message => sent.push(message) });
                }
                </script>${app ? `<script>${getHostBridgeScript({ autoPoll: false, viewMode: 'sidebar' })}</script>` : ''}`,
                extraBodyEndHtml: `<script>
                (async () => {
                    const errors = [];
                    const check = (ok, message) => { if (!ok) errors.push(message); };
                    const field = id => document.getElementById(id);
                    const select = field('displayCurrencySelect'), input = field('customFxRateInput');
                    const feedback = field('customFxRateFeedback');
                    const edit = value => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
                    const key = value => input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: value }));
                    const post = data => window.dispatchEvent(new MessageEvent('message', { data }));
                    const changes = () => sent.filter(message => message.key === 'customFxRate');
                    // Keep the exchange in the load event's microtask checkpoint. Chrome
                    // can dump the result without advancing a virtual clock.
                    await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
                    const update = async next => {
                        index = next;
                        if (app) await window.__ACM_BRIDGE__.pollNow(true);
                        else post({ command: 'updateTabs', tabs: frames[index].tabs, ...frames[index].data.appSettings, privacyMasked: true });
                    };
                    const finish = async (ok, customFxRate, setting = 'customFxRate') => {
                        const result = { command: ok ? 'configSaved' : 'configSaveFailed', key: setting };
                        const sync = { command: 'syncSettingsControls', ...frames[index].data.appSettings,
                            customFxCurrency: customFxRate ? 'JPY' : null, customFxRate };
                        if (!app) { post(result); post(sync); return; }
                        if (!select.disabled || replies.length !== 1 || sent.at(-1)?.key !== setting) {
                            throw Error('unexpected pending write: ' + setting);
                        }
                        // finishCurrency unlocks the selector after the bridge applies the reply.
                        await new Promise(resolve => {
                            const observer = new MutationObserver(() => {
                                if (select.disabled) return;
                                observer.disconnect();
                                resolve();
                            });
                            observer.observe(select, { attributes: true, attributeFilter: ['disabled'] });
                            replies.shift()({ ok, messages: [result, sync] });
                        });
                    };
                    field('costCurrencyHistoryCard').open = true;
                    await update(0);
                    check(input.placeholder === '1.38' && select.value === 'CAD', 'initial CAD');
                    await update(1);
                    check(document.querySelector('[data-req-m=cost] span').textContent.includes('JPY'), 'JPY header');
                    check(input.placeholder === '154' && select.value === 'JPY' && !input.value, 'JPY settings');
                    await update(0);
                    input.focus();
                    edit('1.4');
                    await update(1);
                    key('Enter');
                    check(select.value === 'JPY' && input.value === '1.4' && input.readOnly && !changes().length
                        && feedback.textContent.includes('CAD') && input.dataset.customFxCurrency === 'CAD', 'unsubmitted CAD draft');
                    await update(0);
                    key('Enter');
                    check(changes().at(-1)?.expectedCurrency === 'CAD' && changes().at(-1)?.value === 1.4, 'CAD retry');
                    Object.assign(frames[1].data.appSettings, { customFxCurrency: 'JPY', customFxRate: 150 });
                    await update(1);
                    await finish(false, app ? 141 : 150);
                    check(input.readOnly && input.value === '1.4' && feedback.getAttribute('role') === 'alert', 'stale reply');
                    key('Escape');
                    check(!input.readOnly && input.value === '150' && input.dataset.customFxCurrency === 'JPY', 'use latest JPY');
                    edit('');
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    check(changes().at(-1)?.expectedCurrency === 'JPY' && changes().at(-1)?.value === null, 'JPY clear');
                    await finish(true, null);
                    check(!input.value && !input.readOnly && !input.dataset.customFxCurrency, 'clear confirmed');
                    edit('152');
                    key('Enter');
                    key('Enter');
                    check(changes().length === 3 && changes().at(-1)?.value === 152, 'no duplicate write');
                    await finish(true, 152);
                    check(input.value === '152' && !input.readOnly && select.value === 'JPY', 'JPY saved');
                    if (app) {
                        edit('153');
                        key('Enter');
                        frames[1].data.appSettings.customFxRate = 156;
                        await update(1);
                        await finish(true, 153);
                        check(input.value === '156' && !input.readOnly, 'late receipt replaced newer JPY rate: ' + input.value);
                    }
                    for (const accepted of [false, true]) {
                        const prior = input.value;
                        select.value = 'CAD';
                        select.dispatchEvent(new Event('change', { bubbles: true }));
                        check(select.disabled && input.readOnly && sent.at(-1).value === 'CAD' && !sent.at(-1).expectedCurrency, 'switch pending');
                        if (accepted) index = 0;
                        await finish(accepted, accepted ? null : Number(prior), 'displayCurrency');
                        check(!select.disabled && !input.readOnly && select.value === (accepted ? 'CAD' : 'JPY')
                            && input.value === (accepted ? '' : prior) && input.placeholder === (accepted ? '1.38' : '154'), 'switch receipt');
                    }
                    // About is a utility view. Re-selecting it should leave
                    // primary tabs operable, including after a host refresh.
                    for (const tab of document.querySelectorAll('#tabBar .tab-btn')) {
                        tab.click();
                        check(tab.getAttribute('aria-selected') === 'true' &&
                            field('tab-' + tab.dataset.tab).classList.contains('active'), 'tab ' + tab.dataset.tab);
                    }
                    const about = field('topbarAboutBtn');
                    about.click();
                    about.click();
                    await update(0);
                    check(about.getAttribute('aria-pressed') === 'true' &&
                        field('tab-about').offsetHeight > 0, 'About after refresh');
                    field('tabBtn-overview').click();
                    check(about.getAttribute('aria-pressed') === 'false' && !field('tab-about').offsetHeight &&
                        field('tabBtn-overview').getAttribute('aria-selected') === 'true' &&
                        field('tab-overview').offsetHeight > 0, 'Overview after About');
                    check(!replies.length, 'unanswered action');
                    parent.document.body.textContent = JSON.stringify(errors);
                })().catch(error => parent.document.body.textContent = 'failed-' + error.message);
                </script>`,
            });
            const output = renderOffline(html, app ? 360 : 1100, 800);
            expect(output.match(/<body>([^<]*)<\/body>/)?.[1] ?? output.slice(-160)).toBe('[]');
        } finally {
            await provider.dispose();
            rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        }
    });

    it.each([['zh', 320], ['en', 1100]] as const)('keeps visible exports and IME edits across refresh (%s, %i)', (lang, width) => {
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
            const output = renderOffline(fixture(lang, store), width, 600, 1200);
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
        }
    });
});

/**
 * Run from the repository root with node tests/e2e/palette-editor-e2e.mjs
 * (Node with --permission, agent-browser and local Chrome/Chromium or ACM_GATE_CHROMIUM).
 * No host, downloads, build output, real profiles or saved palette files.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { computeBuildId, sanitizeInlineScriptBundle } from '../../scripts/build-bundles.mjs';
import { root } from '../../scripts/gate-evidence.mjs';
import { makeBrowserScratch, renderRestrictedFixture } from './v2-dashboard-e2e.mjs';

// Build both sides in memory, including ungenerated changes to the production entry point.
async function bundleFixture() {
    const client = await build({
        entryPoints: [join(root, 'src/client/browser/webview-main.ts')],
        bundle: true, write: false, platform: 'browser', format: 'iife', globalName: '__ACM_WEBVIEW_FACTORY__',
        target: ['es2022', 'chrome120'], minify: true, charset: 'utf8', legalComments: 'none',
    });
    const js = sanitizeInlineScriptBundle(client.outputFiles[0].text).trim();
    const id = computeBuildId(js);
    const renderer = await build({
        stdin: {
            resolveDir: root,
            contents: `
                import { buildMonitorDocumentHtml } from './src/webview-document';
                import { setLanguageInMemory } from './src/i18n-core';
                const lang = process.argv[2];
                setLanguageInMemory(lang);
                const app = lang === 'zh';
                const base = app ? 'neon' : 'silver';
                process.stdout.write(buildMonitorDocumentHtml({
                    surface: app ? 'app-sidecar' : 'ide', languagePreference: lang, primaryCompactLang: lang,
                    initialTab: 'overview', privacyMasked: true,
                    paletteView: { rev: 7, activeId: base, base, light: {}, dark: {} },
                    cspNonce: 'PaletteFixture',
                    extraHeadHtml: '<meta http-equiv="Content-Security-Policy" content="img-src data:">' +
                        '<script nonce="PaletteFixture">' + ${JSON.stringify('(' + offlineHost + ')')} + '(' + app + ')</script>',
                    extraBodyEndHtml: '<script nonce="PaletteFixture">' +
                        ${JSON.stringify('(' + exerciseEditor + ')(' + JSON.stringify(id) + ')')} + '</script>',
                }));
            `,
        },
        bundle: true, write: false, platform: 'node', format: 'cjs', external: ['vscode'],
        plugins: [{
            name: 'in-memory-webview',
            setup(builder) {
                builder.onResolve({ filter: /\/client-bundles\.generated$/ }, () => ({ path: 'current', namespace: 'fixture' }));
                builder.onLoad({ filter: /^current$/, namespace: 'fixture' }, () => ({
                    contents: `export const WEBVIEW_CLIENT_BUNDLE = ${JSON.stringify(js)};
                        export const WEBVIEW_CLIENT_BUILD_ID = ${JSON.stringify(id)};`,
                }));
            },
        }],
    });
    return renderer.outputFiles[0].contents;
}

// Only replace the transport. Queue the actual outbound payloads and reply explicitly.
function offlineHost(app) {
    document.documentElement.dataset.acmHostTheme = 'dark';
    const out = [], downloads = [], errors = [], states = [];
    let state = {};
    addEventListener('error', event => errors.push(event.message));
    addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
    addEventListener('securitypolicyviolation', event => errors.push(event.violatedDirective));
    const api = {
        getState: () => state,
        setState(next) { state = structuredClone(next); states.push(state); },
        postMessage(message) {
            if (message.command === 'exportPalette') { downloads.push(message); }
            else { out.push({ message: structuredClone(message) }); }
        },
    };
    if (app) {
        window.__ACM_BRIDGE__ = {
            surface: 'app-sidecar', asVsCodeApi: () => api,
            isTrustedHostEvent: event => event.source === window && event.data?.trusted === true,
            sendAction: message => new Promise(resolve => out.push({ message: structuredClone(message), resolve })),
            downloadFile(filename, json, mime) { downloads.push({ filename, json, mime }); return true; },
        };
    } else {
        window.acquireVsCodeApi = () => api;
        window.__ACM_CONSUME_HOST_NONCE__ = () => 'fixture-nonce';
    }
    function send(data, trusted = true) {
        const identity = app ? { trusted } : { __acmHostNonce: trusted ? 'fixture-nonce' : 'wrong' };
        window.dispatchEvent(new MessageEvent('message', { source: window, data: { ...identity, ...data } }));
    }
    window.fixture = { app, out, downloads, errors, states, send };
}

async function exerciseEditor(buildId) {
    const { app, out, downloads, errors = [], states, send } = window.fixture ?? {};
    const result = { scenario: location.hash.slice(1), passed: [], checks: 0 };
    let section;
    function begin(label) {
        document.documentElement.dataset.paletteStep = label;
        if (errors.length) { throw Error(errors.join(', ')); }
        if (section) { result.passed.push(section); }
        section = label;
    }
    function check(ok, detail) {
        if (!ok) { throw Error(detail); }
        result.checks++;
    }
    const get = selector => {
        const node = document.querySelector(selector);
        if (!node) { throw Error('Missing ' + selector); }
        return node;
    };
    const pe = name => get('#paletteEditor [data-pe="' + name + '"]');
    const usable = node => node.checkVisibility() && !node.matches(':disabled') && !node.closest('[inert]');
    function click(node) {
        check(usable(node), 'Unavailable ' + (node.dataset.pe || node.id));
        node.focus();
        node.click();
    }
    const press = name => click(pe(name));
    const tab = id => click(get('#tabBtn-' + id));
    const pick = id => click(get('[data-palette-id="' + id + '"]'));
    function input(name, value) {
        const field = pe(name);
        check(usable(field), 'Cannot edit ' + name);
        field.focus();
        field.value = value;
        check(field.value === value, 'Invalid option ' + value);
        field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
        return field;
    }
    const key = (key, isComposing = false) => document.activeElement.dispatchEvent(
        new KeyboardEvent('keydown', { key, isComposing, bubbles: true, cancelable: true }));
    const focused = name => document.activeElement === pe(name);
    const checked = () => get('#paletteEditor [role=radio][aria-checked=true]').dataset.paletteId;
    const choices = () => Array.from(document.querySelectorAll('#paletteEditor [role=radio]'), el => el.dataset.paletteId);
    let style;
    const confirmed = () => JSON.parse(style.dataset.view);
    const meter = () => getComputedStyle(document.body).getPropertyValue('--ed-meter').trim();
    const alert = () => get('#paletteEditor [role=alert]').textContent;
    const paint = () => style.textContent;
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const requests = () => out.filter(entry => entry.message.type === 'palette');
    let cursor = 0;
    const idle = () => check(requests().length === cursor, 'Unprompted library request');
    function take(op) {
        check(requests().length === cursor + 1, 'Expected one ' + (op || 'read') + ' request');
        const entry = requests()[cursor++];
        const { type, command, change, requestId, expectedRev } = entry.message;
        check(type === 'palette' && (app ? !!entry.resolve : command === 'palette'), 'Wrong channel');
        check(requestId && new Set(requests().map(x => x.message.requestId)).size === cursor, 'Reused request ID');
        check(change?.op === op && expectedRev === (op ? profile.rev : undefined), 'Wrong mutation or revision');
        return entry;
    }
    async function reply(entry, payload) {
        const result = { type: 'paletteResult', requestId: entry.message.requestId, ...payload };
        if (app) { entry.resolve({ ok: !result.error, result }); }
        else { send({ command: 'paletteResult', ...result }); }
        await Promise.resolve();
    }
    let profile = { v: 1, rev: 7, activeId: app ? 'neon' : 'silver', items: [] };
    async function open() {
        press('toggle');
        await reply(take(), { profile });
        check(focused('group') && checked() === profile.activeId, 'Open at confirmed choice');
    }
    async function commit(entry, activeId, items = profile.items) {
        check(confirmed().rev === profile.rev, 'Premature acknowledgement');
        profile = { ...profile, activeId, items, rev: profile.rev + 1 };
        await reply(entry, { profile });
        check(confirmed().rev === profile.rev && confirmed().activeId === activeId, 'Receipt did not commit');
        idle();
    }
    try {
        begin('initial rendering and lazy read');
        if (!window.fixture) { throw Error('Missing offline host'); }
        style = get('#acm-palette');
        check(window.__ACM_WEBVIEW_CLIENT__?.buildId === buildId, 'Stale client');
        check(document.body.dataset.acmSurface === (app ? 'app-sidecar' : 'ide'), 'Wrong surface');
        check(confirmed().activeId === profile.activeId && confirmed().rev === 7, 'Missing initial view');
        check(Boolean(paint()) === !app && Boolean(meter()), 'Initial palette CSS');
        check(document.body.dataset.acmTheme === 'light' && get('#themeModeSelect').value === 'light'
            && getComputedStyle(document.body).backgroundColor === 'rgb(255, 255, 255)', 'Dark host replaced default Light');
        const settings = get('#tab-settings').innerHTML;
        idle();
        tab('settings');
        check(pe('toggle').textContent === (app ? '配色方案' : 'Palette'), 'Locale');
        check(pe('toggle').getAttribute('aria-expanded') === 'false', 'Library already expanded');
        idle();
        if (location.hash === '#language') {
            const target = app ? 'en' : 'zh';
            const header = get('.lang-btn[data-lang="' + target + '"]');
            const select = get('#languagePreferenceSelect');
            const languageRequests = () => out.map(entry => entry.message).filter(m =>
                m.command === 'switchLanguage' || m.key === 'languagePreference');
            function changeLanguage() {
                select.focus();
                select.value = target;
                select.dispatchEvent(new Event('change', { bubbles: true }));
            }
            function blocked(control) {
                const original = select.value;
                const count = languageRequests().length;
                if (control === header) { click(header); } else { changeLanguage(); }
                check(languageRequests().length === count, 'Language request escaped with an unfinished edit');
                check(select.value === original && document.activeElement === control, 'Language control not restored');
                const hint = get('#paletteLanguageHint[role=alert]');
                check(hint.checkVisibility() && (app ? /先应用或取消/ : /apply or cancel/i).test(hint.textContent),
                    'Missing localized apply-or-cancel guidance');
                idle();
            }
            begin('language guard for names, partial HEX and off-tab previews');
            await open();
            press('save');
            input('name', 'Fixture pending');
            blocked(header);
            blocked(select);
            check(pe('name').value === 'Fixture pending' && usable(pe('confirm')), 'Lost unsubmitted name');
            press('back');
            send({ command: 'syncSettingsControls', languagePreference: 'auto' });
            check(select.value === 'auto', 'Updated language preference did not reach the dropdown');
            press('edit');
            press('light');
            input('role', 'meter');
            input('hex', '#12');
            blocked(header);
            blocked(select);
            check(pe('hex').value === '#12' && pe('hex').ariaInvalid === 'true', 'Lost incomplete HEX');
            input('hex', '#145362');
            blocked(select);
            tab('overview');
            blocked(header);
            tab('settings');
            check(pe('hex').value === '#145362' && meter().toUpperCase() === '#145362', 'Lost preview');
            press('cancel');
            press('confirm');
            click(header);
            check(languageRequests().length === 1 && languageRequests()[0].lang === target, 'Cancel did not unlock header');

            begin('language guard during apply, then immediate change after receipt');
            await open();
            input('group', 'all');
            pick('rose');
            press('apply');
            const pending = take('apply');
            blocked(header);
            blocked(select);
            check(!usable(pe('apply')) && confirmed().activeId === profile.activeId, 'Apply lost its pending state');
            await commit(pending, 'rose');
            changeLanguage();
            const sent = languageRequests();
            check(sent.length === 2 && sent[1].command === 'setAppSetting'
                && sent[1].key === 'languagePreference' && sent[1].value === target, 'Clean editor blocked dropdown');
            begin('complete');
            return;
        }
        if (location.hash === '#contrast-preview') {
            begin('high contrast simulation stays inside the sample');
            await open();
            press('edit');
            press('light');
            input('role', 'meter');
            input('hex', '#145362');
            const sample = () => getComputedStyle(get('.pe-preview .pe-sample')).backgroundColor;
            const normal = sample(), css = paint(), ratio = get('#paletteRatio').textContent;
            check(pe('hc').value === 'auto', 'Simulation enabled by default');
            input('hc', 'light');
            const light = sample();
            input('hc', 'dark');
            const dark = sample();
            check(light !== dark && dark !== normal && pe('hcStatus').textContent, 'Simulation did not update preview');
            check(paint() === css && get('#paletteRatio').textContent === ratio
                && pe('hex').value === '#145362' && pe('light').ariaPressed === 'true', 'Simulation changed the draft');
            press('zoom');
            check(getComputedStyle(get('dialog[open] .pe-sample')).backgroundColor === dark, 'Zoom ignored simulation');
            press('close');
            input('hc', 'auto');
            check(sample() === normal && paint() === css, 'Auto did not restore normal sample');
            idle();
            begin('complete');
            return;
        }
        if (location.hash === '#read-race') {
            begin('fresh projection overtakes first library read without a draft');
            press('toggle');
            const earlier = take();
            const remote = { rev: 8, activeId: 'rose', base: 'rose', light: {}, dark: {} };
            send({ command: 'syncSettingsControls', paletteView: remote });
            const freshMeter = meter();
            await reply(earlier, { profile });
            check(confirmed().rev === 8 && alert() && usable(pe('reload')), 'Stale read accepted');
            profile = { ...profile, rev: 8, activeId: 'rose' };
            press('reload');
            await reply(take(), { profile });
            check(meter() === freshMeter && !usable(pe('apply')) && checked() === 'rose',
                'Retry created a phantom draft: ' + JSON.stringify({
                    applied: confirmed().activeId, expectedMeter: freshMeter, actualMeter: meter(),
                    selected: document.querySelector('[data-palette-id][aria-checked=true]')?.dataset.paletteId ?? null,
                    applyEnabled: usable(pe('apply')), status: get('#paletteEditor .pe-actions [role=status]').textContent,
                }));
            idle();
            begin('complete');
            return;
        }
        if (location.hash === '#invalid-receipt' || location.hash === '#wrong-apply') {
            const apply = location.hash === '#wrong-apply';
            begin(apply ? 'save and apply receipt for a different palette' : 'matching ID and revision with missing saved item');
            await open();
            press('edit');
            press('light');
            input('role', 'meter');
            input('hex', '#145362');
            press(apply ? 'apply' : 'save');
            input('name', 'Fixture 甲');
            press('confirm');
            const pending = take('save');
            check(pending.message.change.apply === apply, 'Unexpected save operation');
            // Fault injection. The shape, revision and request ID are valid, but the
            // result is missing the saved item or did not activate it as requested.
            const items = apply ? [pending.message.change.item] : [];
            await reply(pending, { profile: { ...profile, items, rev: profile.rev + 1 } });
            await delay(10);
            check(alert() && confirmed().rev === 7 && usable(pe('confirm'))
                && pe('name').value === 'Fixture 甲' && meter().toUpperCase() === '#145362',
                'Mismatched save receipt did not leave a recoverable draft: ' + JSON.stringify({
                    rev: confirmed().rev, retryEnabled: usable(pe('confirm')), alert: alert(),
                    active: confirmed().activeId, status: get('#paletteEditor .pe-actions [role=status]').textContent,
                }));
            begin('complete');
            return;
        }
        press('toggle');
        await reply(take(), { error: 'storage' });
        check(alert() && focused('reload'), 'Missing read retry');
        press('reload');
        await reply(take(), { profile });
        check(checked() === profile.activeId && focused('group'), 'Library not restored');

        begin('grouping, search and keyboard');
        input('group', 'mine');
        check(!choices().length && usable(pe('clear')), 'Empty personal list');
        input('group', 'all');
        const ids = choices();
        check(ids.length === 36 && ids[1] === 'pop' && ids[34] === 'neon' && new Set(ids).size === 36, 'Palette catalogue');
        const groups = Array.from(pe('group').options, option => option.value).filter(v => v !== 'all' && v !== 'mine');
        const grouped = groups.flatMap(group => { input('group', group); return choices(); });
        check(groups.length === 6 && grouped.join() === ids.join(), 'Overlapping or missing groups');
        for (const q of ['01', '银灰', 'SiLvEr']) {
            input('search', q);
            check(choices().join() === 'silver', 'Cross-group search ' + q);
        }
        input('search', 'no-such-palette');
        check(!choices().length, 'Empty search');
        key('Escape');
        check(!pe('search').value && focused('search') && choices().length > 0, 'Escape search');
        input('group', 'all');
        pick('rose');
        for (const [button, id] of [['Home', ids[0]], ['ArrowLeft', ids[35]], ['ArrowRight', ids[0]], ['End', ids[35]]]) {
            key(button);
            check(checked() === id && document.activeElement.dataset.paletteId === id
                && get('#paletteEditor [role=radio][tabindex="0"]') === document.activeElement, button);
        }
        idle();
        press('cancel');
        check(focused('toggle') && !get('#paletteEditor').hasAttribute('data-open'), 'Cancel focus');
        await open();

        begin('preview, settings refresh and cancellation');
        const originalMeter = meter(), originalCss = paint();
        input('group', 'all');
        pick('rose');
        const previewMeter = meter();
        check(previewMeter !== originalMeter && confirmed().activeId === profile.activeId, 'Preview not isolated');
        tab('overview');
        check(meter() === originalMeter, 'Preview leaked into overview');
        tab('settings');
        check(meter() === previewMeter && checked() === 'rose', 'Lost preview on tab return');
        press('edit');
        press('light');
        input('role', 'meter');
        const field = input('hex', '#12');
        check(!usable(pe('apply')) && !usable(pe('export')) && field.ariaInvalid === 'true'
            && meter() === previewMeter, 'Partial HEX changed preview or enabled save');
        field.setSelectionRange(1, 2);
        for (let tick = 1; tick <= 2; tick++) {
            send({ command: 'updateTabs', privacyMasked: true, displayPolicy: 'strict',
                tabs: { settings: settings + '<span id="poll">' + tick + '</span>' }, paletteView: confirmed() });
            check(get('#poll').textContent === String(tick), 'Refresh never applied');
            check(field === pe('hex') && focused('hex') && field.value === '#12'
                && field.selectionStart === 1 && field.selectionEnd === 2, 'Refresh detached editor or lost selection');
        }
        input('hex', '#145362');
        check(meter().toUpperCase() === '#145362', 'Valid edit did not update CSS');
        press('cancel');
        check(focused('back'), 'Discard must be explicit');
        key('Escape');
        check(focused('cancel') && pe('hex').value === '#145362', 'Escape discarded edits');
        press('cancel');
        press('confirm');
        check(focused('toggle') && paint() === originalCss, 'Cancel did not restore committed style');
        idle();
        await open();

        begin('per-mode overrides, swaps, reset and undo');
        press('edit');
        press('light');
        input('role', 'meter');
        const light = pe('hex').value;
        input('hex', '#145362');
        press('dark');
        const dark = pe('hex').value;
        check(dark !== '#145362', 'Light leaked to dark');
        input('hex', '#DEFAFF');
        press('light');
        check(pe('hex').value === '#145362', 'Lost light override');
        input('role', 'week');
        const week = pe('hex').value;
        input('role', 'meter');
        press('exchange');
        for (const name of ['role', 'other']) {
            check(!Array.from(pe(name).options).some(o => ['ok','retry','fail','warning','critical','unknown'].includes(o.value)),
                'Exposed locked state');
        }
        input('other', 'week');
        press('swap');
        check(pe('hex').value === week, 'Swap source');
        input('role', 'week');
        check(pe('hex').value === '#145362', 'Swap target');
        press('undo');
        check(pe('role').value === 'meter' && pe('hex').value === '#145362', 'Undo swap');
        press('both');
        check(pe('hex').value === '#DEFAFF', 'Swap both modes');
        press('dark');
        check(pe('hex').value === '#145362', 'Swap dark mode');
        press('undo');
        check(pe('hex').value === '#145362', 'Undo both modes');
        key('Escape');
        check(focused('exchange') && !usable(pe('swap')), 'Escape swap');
        press('one');
        check(pe('hex').value === light, 'Reset role');
        press('dark');
        check(pe('hex').value === '#DEFAFF', 'Reset changed other side');
        press('undo');
        press('reset');
        press('dark');
        check(pe('hex').value === dark && !usable(pe('apply')), 'Reset both');
        press('undo');
        press('light');
        input('role', 'ink');
        input('hex', '#FFFFFF');
        check(get('#paletteRatio').textContent.includes('#FFFFFF') && usable(pe('correct')), 'Missing contrast adjustment');
        press('correct');
        check(pe('hex').value !== '#FFFFFF', 'Use shown colour');
        press('one');
        idle();

        begin('save only, rejected receipts, retry and reopen');
        press('save');
        check(focused('name'), 'Save prompt focus');
        input('name', '../invalid');
        key('Enter');
        check(alert() && focused('name'), 'Invalid name accepted');
        input('name', 'Fixture 甲');
        key('Enter', true);
        idle();
        key('Enter');
        const save = take('save');
        const item = save.message.change.item;
        check(!save.message.change.apply && item.name === 'Fixture 甲' && item.base === profile.activeId
            && item.id.startsWith('u-') && JSON.stringify(item.light) === '{"meter":"#145362"}'
            && JSON.stringify(item.dark) === '{"meter":"#DEFAFF"}', 'Save must contain only independent differences');
        const draftCss = paint();
        const ack = { type: 'paletteResult', requestId: save.message.requestId,
            profile: { ...profile, rev: 8, items: [item] } };
        send(ack, false);
        send({ ...ack, requestId: 'other' });
        check(confirmed().rev === 7 && !usable(pe('confirm')), 'Accepted untrusted or unrelated receipt');
        await reply(save, { error: 'storage' });
        const kept = () => check(alert() && confirmed().rev === 7 && paint() === draftCss
            && focused('name') && pe('name').value === item.name, 'Failure lost edits or reported success');
        kept();
        press('confirm');
        await reply(take('save'), { profile });
        kept();
        press('confirm');
        const retry = take('save');
        send(ack);
        check(confirmed().rev === 7 && !usable(pe('confirm')), 'Previous receipt completed retry');
        const saved = retry.message.change.item;
        check(saved.light.meter === '#145362' && saved.dark.meter === '#DEFAFF', 'Retry changed draft');
        await commit(retry, profile.activeId, [saved]);
        check(checked() === saved.id && usable(pe('apply')), 'Save applied implicitly');
        press('cancel');
        check(paint() === originalCss && meter() === originalMeter, 'Save-only changed committed CSS');
        await open();
        input('group', 'mine');
        check(choices().join() === saved.id, 'Saved palette missing on reopen');
        pick(saved.id);
        check(paint() === draftCss, 'Reopened preview changed');
        press('apply');
        const apply = take('apply');
        check(apply.message.change.id === saved.id, 'Wrong palette applied');
        await commit(apply, saved.id);
        check(!usable(pe('delete')) && !usable(pe('apply')), 'Active palette should be locked');
        tab('overview');
        check(meter().toUpperCase() === '#145362', 'Confirmed CSS absent outside settings');
        tab('settings');

        begin('editing an active custom palette and declining overwrite');
        press('edit');
        press('dark');
        input('role', 'meter');
        check(pe('hex').value === '#DEFAFF', 'Saved dark override missing');
        press('exchange');
        input('other', 'short');
        press('swap');
        input('role', 'short');
        check(pe('hex').value === '#DEFAFF', 'Custom swap lost override');
        press('light');
        input('role', 'meter');
        check(pe('hex').value === '#145362', 'Custom swap affected light side');
        press('apply');
        check(focused('back') && !usable(pe('name')), 'Missing overwrite confirmation');
        idle();
        key('Escape');
        check(focused('apply'), 'Overwrite Escape focus');
        press('apply');
        press('confirm');
        const overwrite = take('save');
        const edited = overwrite.message.change.item;
        check(overwrite.message.change.apply && edited.id === saved.id && edited.light.meter === '#145362'
            && edited.dark.short === '#DEFAFF', 'Overwrite did not target existing custom palette');
        await reply(overwrite, { error: 'storage' });
        check(alert() && usable(pe('confirm')) && confirmed().dark.meter === '#DEFAFF', 'Failed overwrite published');
        press('back');
        press('cancel');
        press('confirm');
        check(paint() === draftCss, 'Failed overwrite survived cancellation');
        await open();

        begin('single-palette export and UTF-8 import');
        press('export');
        const exported = downloads.shift();
        const transfer = JSON.parse(exported.json);
        check(app ? exported.filename === 'acm-palette-v1.json' && exported.mime === 'application/json;charset=utf-8'
            : exported.command === 'exportPalette' && Object.keys(exported).sort().join() === 'command,json', 'Export channel');
        check(Object.keys(transfer).sort().join() === 'base,dark,light,name,v' && transfer.v === 1
            && transfer.name === saved.name && transfer.base === saved.base
            && transfer.light.meter === '#145362' && transfer.dark.meter === '#DEFAFF', 'Invalid transfer');
        async function upload(bytes) {
            const files = new DataTransfer();
            files.items.add(new File([bytes], 'palette.json', { type: 'application/json' }));
            const file = pe('file');
            file.files = files.files;
            file.dispatchEvent(new Event('change', { bubbles: true }));
            // Observe file completion even when success replaces the whole fieldset.
            if (!usable(pe('import'))) {
                await new Promise(resolve => {
                    const observer = new MutationObserver(() => {
                        if (!usable(pe('import'))) { return; }
                        observer.disconnect();
                        resolve();
                    });
                    observer.observe(get('#paletteEditor'), {
                        subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'],
                    });
                });
            }
            check(usable(pe('import')) && !file.value, 'Import did not finish or retained file selection');
            idle();
        }
        const imported = { ...transfer, name: 'Fixture 乙', light: { meter: '#382945' } };
        const json = JSON.stringify(imported);
        for (const bad of [new Uint8Array([0xFF]), json.padEnd(8193),
            JSON.stringify({ ...imported, path: '/file' }), JSON.stringify({ ...imported, light: { warning: '#ABCDEF' } })]) {
            await upload(bad);
            check(alert().includes('UTF-8') && paint() === draftCss && confirmed().rev === 9, 'Bad import accepted');
        }
        await upload(json);
        check(!alert() && focused('role') && confirmed().activeId === saved.id && meter().toUpperCase() === '#382945',
            'Import must be an unsaved preview');
        press('export');
        const roundtrip = JSON.parse(downloads.shift().json);
        check(roundtrip.name === imported.name && roundtrip.light.meter === '#382945'
            && roundtrip.dark.meter === '#DEFAFF', 'Import/export round trip');
        press('apply');
        check(pe('name').value === imported.name, 'Imported name');
        idle();
        press('confirm');
        const pending = take('save');
        check(pending.message.change.apply && pending.message.change.item.id !== saved.id, 'Import replaced existing item');

        begin('deadline, late success and concurrent snapshot');
        await delay(12100);
        check(alert() && usable(pe('confirm')) && confirmed().rev === 9 && pe('name').value === imported.name,
            'Timeout lost draft');
        press('confirm');
        const current = take('save');
        const late = pending.message.change.item;
        await reply(pending, { profile: { ...profile, activeId: late.id, rev: 10, items: [saved, late] } });
        check(confirmed().rev === 9 && !usable(pe('confirm')), 'Late success accepted');
        const newer = { rev: 11, activeId: 'rose', base: 'rose', light: {}, dark: {} };
        send({ command: 'updateTabs', snapshot: { data: { paletteView: newer } } });
        const stale = current.message.change.item;
        await reply(current, { profile: { ...profile, activeId: stale.id, rev: 10, items: [saved, stale] } });
        check(confirmed().rev === 11 && confirmed().activeId === 'rose' && focused('reload')
            && alert() && pe('name').value === imported.name && meter().toUpperCase() === '#382945', 'Conflict lost draft');
        profile = { ...profile, rev: 11, activeId: 'rose' };
        press('reload');
        await reply(take(), { profile });
        check(focused('save') && !alert() && !usable(pe('delete')), 'Conflict must detach old draft');
        press('apply');
        check(pe('name').value === imported.name, 'Refresh lost imported name');
        press('confirm');
        const copy = take('save');
        const added = copy.message.change.item;
        check(copy.message.change.apply && added.id !== saved.id && added.light.meter === '#382945'
            && added.dark.meter === '#DEFAFF', 'Conflict retry overwrote existing palette');
        await commit(copy, added.id, [saved, added]);

        begin('reset, cancel to latest committed view, ignore stale snapshots');
        check(pe('default').textContent === (app ? '↶ 默认 02' : '↶ Default 02'), 'Wrong default label');
        press('default');
        check(checked() === 'pop' && meter() === '#0090B5' && confirmed().activeId === added.id, 'Reset was not a preview');
        for (const [scene, reading, label] of [
            ['unknown', '—', app ? '暂无数据' : 'No data'],
            ['warning', '84%', app ? '预警' : 'Warning'],
            ['critical', '96%', app ? '接近上限' : 'Near limit'],
        ]) {
            input('scene', scene);
            const sample = get('.pe-preview .pe-sample');
            check(sample.querySelector('.pe-ring').textContent === reading && sample.textContent.includes(label),
                'Missing Pop preview status: ' + scene);
            check(confirmed().activeId === added.id && meter() === '#0090B5', 'Sample changed applied palette');
        }
        input('scene', 'meter');
        idle();
        press('cancel');
        check(meter().toUpperCase() === '#382945', 'Cancel reset lost custom palette');
        await open();
        press('default');
        press('apply');
        const reset = take('apply');
        check(reset.message.change.id === 'pop', 'Wrong default');
        await commit(reset, 'pop');
        input('group', 'mine');
        check(choices().length === 2 && meter() === '#0090B5', 'Reset removed library');
        send({ command: 'syncSettingsControls', themeMode: 'auto' });
        check(get('#themeModeSelect').value === 'auto' && meter() === '#3CD4FC', 'Follow did not select dark Pop');
        press('default');
        check(!usable(pe('apply')) && document.body.dataset.themeMode === 'auto' && meter() === '#3CD4FC', 'Reset changed theme');
        send({ command: 'syncSettingsControls', themeMode: 'light' });
        input('group', 'mine');
        pick(saved.id);
        const remote = { rev: 14, activeId: 'rose', base: 'rose', light: {}, dark: {} };
        send({ command: 'syncSettingsControls', paletteView: remote });
        check(alert() && !usable(pe('apply')) && meter().toUpperCase() === '#145362', 'Stale draft not guarded');
        press('cancel');
        check(meter() === previewMeter && confirmed().rev === 14, 'Cancel must restore latest confirmed projection');
        send({ command: 'updateTabs', paletteView: newer });
        check(confirmed().rev === 14 && meter() === previewMeter, 'Old snapshot accepted');
        idle();
        check(!JSON.stringify(states).includes('Fixture') && !JSON.stringify(states).includes('#145362')
            && !out.some(({ message }) => message.command === 'setAppSetting'), 'Palette leaked to preferences');
        await delay(10);
        begin('complete');
    } catch (error) {
        result.failure = section + ': ' + String(error.message);
        result.errors = errors;
    } finally {
        const summary = document.createElement('pre');
        summary.id = 'palette-result';
        result.complete = section === 'complete' && !result.failure;
        summary.textContent = encodeURIComponent(JSON.stringify(result));
        document.body.replaceChildren(summary);
    }
}

const chrome = [
    process.env.ACM_GATE_CHROMIUM, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
        .flatMap(base => [join(base, 'Google/Chrome/Application/chrome.exe'), join(base, 'Microsoft/Edge/Application/msedge.exe')]),
].find(path => path && existsSync(path));
assert.ok(chrome, 'Set ACM_GATE_CHROMIUM to an existing Chrome or Chromium binary');
// A truncated run or the wrong page must never pass on a success marker alone.
const scenarios = [
    ['main', 360, 9], ['read-race', 23, 2], ['invalid-receipt', 32, 2],
    ['wrong-apply', 32, 2], ['language', 93, 3], ['contrast-preview', 36, 2],
];
const fixture = await bundleFixture();
for (const lang of ['zh', 'en']) {
    const dir = mkdtempSync(join(tmpdir(), 'acm-palette-editor-'));
    const session = 'palette-' + randomUUID().slice(0, 8) + '-' + lang;
    let scratch;
    try {
        scratch = makeBrowserScratch(dir, session);
        const env = {
            HOME: dir, USERPROFILE: dir, APPDATA: join(dir, 'AppData', 'Roaming'), LOCALAPPDATA: join(dir, 'AppData', 'Local'),
            TMP: scratch, TEMP: scratch, TMPDIR: scratch, AGENT_BROWSER_SOCKET_DIR: scratch,
            AGENT_BROWSER_NO_WEBMCP: '1', AGENT_BROWSER_NO_VERSION_CHECK: '1', AGENT_BROWSER_DEFAULT_TIMEOUT: '25000',
            XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir, XDG_STATE_HOME: dir, PATH: process.env.PATH,
            ...Object.fromEntries(['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT', 'ProgramFiles', 'ProgramFiles(x86)']
                .filter(key => process.env[key]).map(key => [key, process.env[key]])),
        };
        for (const folder of [env.APPDATA, env.LOCALAPPDATA]) { mkdirSync(folder, { recursive: true }); }
        const path = join(dir, 'panel.html');
        writeFileSync(path, renderRestrictedFixture(fixture, lang, dir, env), { flag: 'wx', mode: 0o600 });
        const flags = ['--no-first-run', '--disable-background-networking', '--disable-component-update',
            '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain', '--password-store=basic'];
        if (process.platform === 'darwin') { flags.push('--disable-gpu'); }
        function browser(...command) {
            const reply = JSON.parse(execFileSync('agent-browser', [
                '--session', session, '--executable-path', chrome, '--profile', join(scratch, 'profile'),
                '--allow-file-access', '--args', flags.join(','), '--json', ...command,
            ], { env, cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 1024 * 1024 }));
            assert.equal(reply.success, true, lang + ': ' + command[0]);
            return reply.data;
        }
        browser('open', 'about:blank');
        try {
            browser('set', 'offline', 'on');
            for (const [scenario, checks, sections] of scenarios) {
                // A fragment alone would reuse the previous document. The
                // marker waits for native file reads and the real 12-second deadline.
                browser('open', pathToFileURL(path).href + '?case=' + scenario + '#' + scenario);
                try {
                    browser('wait', '#palette-result', '--state', 'attached');
                } catch (error) {
                    const stage = browser('eval', '({ready:document.readyState,fixture:!!window.fixture,step:document.documentElement.dataset.paletteStep})');
                    throw Error('No completed browser result for ' + lang + '/' + scenario + ': ' + JSON.stringify(stage.result), { cause: error });
                }
                const encoded = browser('get', 'text', '#palette-result').text;
                const result = JSON.parse(decodeURIComponent(encoded));
                assert.equal(result.scenario, scenario, 'Stale palette document');
                console.log(lang, scenario, JSON.stringify(result));
                if (result.failure) { process.exitCode = 1; continue; }
                assert.equal(result.complete, true, lang + '/' + scenario + ' did not finish');
                assert.equal(result.checks, checks, lang + '/' + scenario + ' checks');
                assert.equal(result.passed.length, sections, lang + '/' + scenario + ' sections');
            }
        } finally {
            browser('close');
        }
    } finally {
        const cleanup = { recursive: true, force: true, maxRetries: 6, retryDelay: 200 };
        try { if (scratch) { rmSync(scratch, cleanup); } }
        finally { rmSync(dir, cleanup); }
    }
}

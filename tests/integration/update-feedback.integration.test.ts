import { describe, expect, it } from 'vitest';
import { chrome, renderOffline } from '../helpers/offline-chromium';
import { buildMonitorDocumentHtml } from '../../src/webview-document';
import { getHostBridgeScript } from '../../src/app/host-bridge';

describe.skipIf(!chrome)('Update controls in offline Chromium', () => {
    it.each(['app-sidecar', 'ide'] as const)('keeps %s feedback and busy state across settings replacement', surface => {
        const app = surface === 'app-sidecar';
        const html = buildMonitorDocumentHtml({
            surface, initialTab: 'settings', privacyMasked: false,
            extraHeadHtml: `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">
            <script>
            const sent = [], app = ${app};
            let reply, frame = { unchanged: true };
            if (app) {
                window.sidecar = { fetch: async (url, options) => {
                    if (!options.body) {
                        const pending = frame;
                        return { ok: true, status: 200, json: () => pending };
                    }
                    const command = JSON.parse(options.body).command;
                    sent.push(command);
                    if (command === 'setPrivacyMask') return new Promise(() => {});
                    const payload = new Promise(resolve => reply = resolve);
                    return { ok: true, status: 200, json: () => payload };
                } };
            } else {
                window.acquireVsCodeApi = () => ({ getState: () => ({}), setState() {}, postMessage: m => sent.push(m.command) });
            }
            </script>${app ? `<script>${getHostBridgeScript({ autoPoll: false, viewMode: 'sidebar' })}</script>` : ''}`,
            extraBodyEndHtml: `<script>
            window.addEventListener('load', async () => {
                try {
                    const errors = [];
                    const check = (ok, name) => { if (!ok) errors.push(name); };
                    const byId = id => document.getElementById(id);
                    const button = () => byId('settingsCheckUpdatesBtn');
                    const apply = () => byId('settingsUpgradeNowBtn');
                    const pill = () => byId('updateStatusPill');
                    const notice = () => byId('updatesFeedback').textContent;
                    const post = data => window.dispatchEvent(new MessageEvent('message', { data }));
                    const settings = byId('tab-settings').innerHTML;
                    const snapshot = (mark, updateStatus) => ({
                        privacyMasked: false, displayPolicy: 'strict',
                        tabs: { settings: settings + '<!--' + mark + '-->' }, data: { updateStatus },
                    });
                    const refresh = async (mark, status) => {
                        const next = snapshot(mark, status);
                        if (!app) return post({ command: 'updateTabs', ...next, updateStatus: status });
                        frame = { unchanged: false, snapshot: next };
                        await window.__ACM_BRIDGE__.pollNow(true);
                    };
                    const delayedPoll = status => {
                        if (!app) return () => {};
                        let release;
                        frame = new Promise(resolve => release = resolve);
                        const pending = window.__ACM_BRIDGE__.pollNow(true);
                        return () => {
                            release({ unchanged: false, snapshot: snapshot('stale', status) });
                            return pending;
                        };
                    };
                    const finish = async result => {
                        if (!app) return post(result);
                        await new Promise(resolve => {
                            const observer = new MutationObserver(() => {
                                if (!button().disabled) { observer.disconnect(); resolve(); }
                            });
                            observer.observe(button(), { attributes: true, attributeFilter: ['disabled'] });
                            reply({ ok: result.ok !== false, messages: [result] });
                        });
                    };
                    const first = button();
                    first.click();
                    const busy = notice();
                    await refresh('checking');
                    check(button() !== first && button().disabled && busy && notice() === busy, 'busy across patch');
                    button().click();
                    check(sent.filter(c => c === 'checkForUpdates').length === 1, 'duplicate click');
                    const available = { status: 'update_available', latestVersion: '8.0.0' };
                    const stale = delayedPoll({ status: 'up_to_date', currentVersion: '2.0.8' });
                    await finish({ command: 'updateCheckResult', ...available });
                    await stale();
                    check(!button().disabled && notice().includes('8.0.0') && pill().textContent.includes('8.0.0'), 'check completed');
                    const applied = { status: 'applied', requiresReload: true };
                    if (app) {
                        check(!apply().hidden && !apply().disabled, 'upgrade available');
                        const older = delayedPoll(available);
                        apply().click();
                        check(button().disabled && apply().disabled, 'upgrade busy');
                        await finish({ command: 'pluginUpdateResult', ok: true, message: 'reload pending', updateStatus: applied });
                        await older();
                        check(apply().hidden && !button().disabled && notice() === 'reload pending' &&
                            pill().dataset.updateStatus === 'applied', 'upgrade completed');
                    } else {
                        check(!apply(), 'no App upgrade in IDE');
                    }
                    const done = notice();
                    await refresh('result', app ? applied : available);
                    check(notice() === done && !button().disabled, 'result across patch');
                    button().click();
                    await finish({ command: 'updateCheckResult', ok: false, status: 'error', error: 'provider failed' });
                    check(notice() === 'provider failed' && !button().disabled &&
                        pill().dataset.tipBody === 'provider failed', 'retry after error');
                    const shield = byId('privacyToggle') || document.body.appendChild(document.createElement('button'));
                    shield.id = 'privacyToggle';
                    shield.click();
                    check(sent.includes('setPrivacyMask') && !notice() && !pill().hasAttribute('data-tip-body'),
                        'immediate mask before reply');
                    parent.document.body.textContent = JSON.stringify(errors);
                } catch (error) { parent.document.body.textContent = 'failed-' + error.message; }
            });
            </script>`,
        });
        const output = renderOffline(html, app ? 360 : 1100, 800);
        expect(output.match(/<body>([^<]*)<\/body>/)?.[1] ?? output.slice(-160)).toBe('[]');
    });
});

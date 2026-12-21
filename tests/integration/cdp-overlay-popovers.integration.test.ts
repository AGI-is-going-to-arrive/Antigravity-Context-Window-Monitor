import { chrome, renderOffline } from '../helpers/offline-chromium';
import { describe, expect, it, vi } from 'vitest';
import { serializeBoundedOverlayEnvelope, type CdpOverlayBoundedEnvelope, type CdpOverlayExtendedPayload } from '../../src/app/cdp-injector';
import {
    buildOverlayBootstrapScript, buildOverlayUpdateScript, CDP_ACTION_BINDING_NAME, CDP_COMPOSER_HOST_ID,
    CDP_OVERLAY_BUILD_ID, CDP_RUNTIME_GLOBAL_KEY, CDP_TOPBAR_HOST_ID,
} from '../../src/app/cdp-overlay-assets';
import { makeSwarmOverlayPayload } from '../helpers/cdp-overlay-payload';

vi.mock('../../src/client/generated/client-bundles.generated', async () => {
    const { buildSync } = await import('esbuild');
    const { resolve } = await import('node:path');
    const client = buildSync({
        entryPoints: [resolve(__dirname, '../../src/client/browser/cdp-overlay-main.ts')],
        bundle: true, write: false, minify: true, platform: 'browser', format: 'iife', charset: 'utf8',
        globalName: '__ACM_CDP_OVERLAY_FACTORY__', target: ['es2022', 'chrome120'],
    });
    return { CDP_OVERLAY_CLIENT_BUNDLE: client.outputFiles[0].text, CDP_OVERLAY_CLIENT_BUILD_ID: 'offline-popovers' };
});


function update(payload: CdpOverlayBoundedEnvelope) {
    const wire = serializeBoundedOverlayEnvelope(payload);
    expect(Buffer.byteLength(JSON.stringify(wire))).toBeLessThanOrEqual('compactFallback' in wire ? 640 : 1842);
    return buildOverlayUpdateScript(wire, { appComposerRingEnabled: true, appTopBarEnabled: true },
        { expectedBuildId: CDP_OVERLAY_BUILD_ID });
}

function fixture(language: 'en' | 'zh') {
    const live = makeSwarmOverlayPayload({ language, topBarCostScope: 'session' });
    const refreshed = makeSwarmOverlayPayload({ language, dataRevision: 33, displaySpeedTps: 186.5, outputSpeedTps: 186.5,
        speedSampleScope: 'conversation_weighted', speedMode: 'e2e', speedMetricMode: 'e2e', topBarCostScope: 'today',
        ttftMs: 840, recentCacheHitPct: 0, turnCacheState: 'cold', estCostUsd: 0, estCostFormatted: '$0.00',
        localCostFormatted: null, outputTokens: 0, cacheReadTokens: 0, totalTokens: live.inputTokens,
        swarmSummary: { activeCount: 0, totalCount: 9, members: [] } });
    const compact = serializeBoundedOverlayEnvelope(live, 700);
    if (!('compactFallback' in compact)) { throw Error('Expected emergency compact envelope'); }
    const { totalWorkerCount: _unknown, ...legacy } = compact;
    const other = {
        language, updatedAt: live.updatedAt, subjectCascadeId: 'other', modelName: 'Another model',
        contextUsedTokens: 0, contextEffectiveLimit: 100000, contextPct: 0, isZeroStepFresh: true,
        speedSampleScope: 'none' as const, outputSpeedTps: null, avgOutputSpeedTps: null, ttftMs: null, isShortSample: false,
        recentCacheHitPct: null, avgCacheHitPct: null, turnCacheState: 'unknown' as const,
        inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, totalTokens: 0, estCostUsd: null,
        cumulativeRecordedTokens: 0, tightestQuotaPct: null, quotaPools: [],
    };
    return `<!doctype html><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
        <style>body{margin:0} footer{position:fixed;bottom:10px} header,footer{display:flex;justify-content:end}</style>
        <header data-testid="pane-titlebar-toolbar"><button data-testid="toggle-aux-sidebar">Panel</button></header>
        <footer><button data-testid="permissions-selector-trigger">Turbo</button></footer>
        <script>${buildOverlayBootstrapScript().replace(/<\/script/gi, '<\\/script')}</script>
        <script>
        const runtime = window.${CDP_RUNTIME_GLOBAL_KEY};
        const refreshes = [];
        window.${CDP_ACTION_BINDING_NAME} = raw => {
            const {command, source, reqId} = JSON.parse(raw);
            if (command === 'refresh') refreshes.push(source);
            runtime.deliverActionResult({reqId, command, ok:true});
        };
        const check = (condition, label) => { if (!condition) throw Error(label); };
        const live = () => ${update(live)}
        const refresh = () => ${update(refreshed)}
        const noToday = () => ${update({ ...live, topBarCostScope: 'today' as const, todayCostFormatted: null })}
        const noSession = () => ${update({ ...live, estCostFormatted: '—', estCostUsd: null, localCostFormatted: null })}
        const waiting = () => ${update({ ...other, isZeroStepFresh: false, contextPct: 10, contextUsedTokens: 10000,
            isWaitingTtft: true, displaySpeedTps: null, outputSpeedTps: 223.4 })}
        const short = () => ${update({ ...other, isZeroStepFresh: false, contextPct: 10, contextUsedTokens: 10000,
            isShortSample: true, displaySpeedTps: null, outputSpeedTps: 223.4 })}
        const missing = () => ${update({ ...other, isZeroStepFresh: false, isIncomplete: true, primaryPct: null,
            modelName: '', contextEffectiveLimit: 0 })}
        const compact = () => ${update(compact)}
        const legacy = () => ${update(legacy)}
        const other = () => ${update(other)}
        const show = (push, expectedCompact = false) => {
            const result = push();
            check(result.ok && result.composerMounted && result.topBarMounted, 'mount');
            check(result.compactFallback === expectedCompact, 'unexpected compact state: ' + push.name);
        };
        const click = (parentNode, selector) => {
            const button = parentNode.querySelector(selector);
            check(button && button.offsetWidth > 0, 'hidden: ' + selector);
            button.click();
        };
        const visible = (node, ...expected) => {
            const rect = node.getBoundingClientRect();
            check(node.matches(':popover-open') && rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth
                && rect.top >= 0 && rect.bottom <= innerHeight && node.scrollWidth <= node.clientWidth,
                node.className + ' bounds ' + node.scrollWidth + '/' + node.clientWidth);
            for (const text of expected) check(node.innerText.includes(text), 'missing ' + text + ' in ' + node.className);
        };
        const checkMarker = node => {
            const tick = node.querySelector('.is-tier200k[data-tooltip]');
            check(tick && tick.offsetWidth > 0 && getComputedStyle(tick).pointerEvents === 'auto', 'inactive tier marker');
            check(tick.tabIndex === 0 && tick.getAttribute('aria-label') === tick.dataset.tooltip, 'marker label');
            tick.focus();
            check(node.getRootNode().activeElement === tick, 'marker keyboard focus');
        };
        const absent = (node, ...items) => {
            for (const text of items) check(!node.innerText.includes(text), 'unexpected ' + text);
        };
        try {
            show(live);
            const bar = document.getElementById('${CDP_TOPBAR_HOST_ID}').shadowRoot;
            const ring = document.getElementById('${CDP_COMPOSER_HOST_ID}').shadowRoot;
            const previousSize = ring.host.dataset.fontSize;
            const trigger = ring.querySelector('.acm-ring-trigger');
            const label = ring.querySelector('.acm-ring-pct');
            for (const [preset, size] of [['compact', 26], ['normal', 28], ['large', 30], ['xlarge', 32]]) {
                ring.host.dataset.fontSize = preset;
                check(trigger.offsetWidth === size && trigger.offsetHeight === size, 'ring dimensions: ' + preset);
                check(parseFloat(getComputedStyle(label).fontSize) >= 9, 'ring type size: ' + preset);
            }
            ring.host.dataset.fontSize = previousSize;
            const panel = bar.querySelector('.acm-quota-popover');
            const composer = ring.querySelector('.acm-popover');
            const costPill = bar.querySelector('[data-view=total]');
            const checkCost = (scope, amount) => {
                check(costPill.dataset.costScope === scope && costPill.textContent === amount, 'cost pill: ' + scope);
                const menu = bar.querySelector('[data-overflow-view=cost]');
                check(menu?.querySelector('strong')?.textContent === amount, 'overflow cost: ' + scope);
            };
            const model = '${live.modelName}';
            const brief = '${language === 'zh' ? '精简显示' : 'Summary only'}';
            const refreshSelector = '[aria-label="${language === 'zh' ? '刷新' : 'Refresh'}"]';
            const speed = [model, '248.3 tok/s', '156.8 tok/s', '5.55s', '97.1%', '96.2%',
                '${language === 'zh' ? '最近一次调用' : 'Latest call'}'];
            const next = ['186.5 tok/s', '840ms', '0%', 'E2E', '${language === 'zh' ? '会话加权' : 'Chat weighted'}'];
            const checkSamples = popover => {
                show(waiting);
                visible(popover, '${language === 'zh' ? '等待首字' : 'Waiting'}');
                absent(popover, '223.4', '248.3');
                show(short);
                visible(popover, '${language === 'zh' ? '短样本' : 'Short sample'}');
                absent(popover, '223.4', '248.3');
                show(missing);
                for (const host of [bar.host, ring.host]) {
                    check(host.dataset.observationPct === '—', 'missing context shown as zero');
                    check(host.dataset.observationHealth === 'incomplete', 'missing context reported healthy');
                }
                absent(popover, model, '248.3', '5.55s', '97.1%', '7/9', '$13.52', 'A$20.17');
            };
            const context = [model, '45.3%', '116k / 256k', '7/9', '18k / 6.4k', '777k', '801k'];
            for (const host of [bar.host, ring.host]) {
                check(host.dataset.observationSubject === '${live.subjectCascadeId}', 'subject');
                check(host.dataset.observationDataRev === '${live.dataRevision}', 'data revision');
            }
            checkCost('session', '$13.52');
            check(bar.querySelector('[data-view=quota]').textContent.includes('84%'), '5h remaining');
            if (innerWidth < 600) {
                click(bar, '[data-action=overflow]');
                click(bar, '[data-overflow-view=speed]');
            } else {
                click(bar, '[data-view=speed]');
            }
            visible(panel, ...speed, '6.4k tok');
            click(panel, refreshSelector);
            show(refresh);
            checkCost('today', 'A$39.14');
            visible(panel, ...next, '0 tok');
            absent(panel, '248.3', '5.55s', '97.1%');
            show(noToday);
            checkCost('today', '—');
            show(noSession);
            checkCost('session', '—');
            show(live);
            click(panel, '[data-tab-view=context]');
            visible(panel, ...context, '$13.52');
            checkMarker(panel);
            click(panel, '[data-canonical-tab=cost]');
            visible(panel, '$13.52', 'A$20.17', '801k');
            click(panel, '[data-tab-view=team]');
            visible(panel, '7/9');
            click(panel, '[data-tab-view=speed]');
            show(compact, true);
            visible(panel, brief);
            absent(panel, model, '248.3', '5.55s', '97.1%', 'Idle', '空闲');
            show(live);
            visible(panel, ...speed);
            checkSamples(panel);
            show(other);
            visible(panel, 'Another model', '—');
            check(!costPill.hasAttribute('data-cost-scope') && costPill.textContent === '0', 'default cumulative tokens');
            absent(panel, model, '248.3', '5.55s', '97.1%', '7/9');
            show(live);
            click(ring, '.acm-ring-trigger');
            visible(composer, ...speed, ...context, '$13.52', 'A$20.17', '36%');
            checkMarker(composer);
            click(composer, refreshSelector);
            check(refreshes.join(',') === 'topbar,composer', 'refresh actions');
            show(refresh);
            visible(composer, '0/9', ...next, '$0.00');
            absent(composer, '7/9', '248.3', '5.55s', '97.1%', '$13.52', 'A$20.17');
            show(compact, true);
            visible(composer, brief, '45.3%', '7/9');
            absent(composer, '暂无活跃模型', 'No active model', '186.5', '$0.00');
            show(legacy, true);
            visible(composer, '${language === 'zh' ? '7 活跃' : '7 active'}');
            absent(composer, '7/7', '7/9');
            show(live);
            visible(composer, ...speed, ...context);
            checkSamples(composer);
            show(other);
            visible(composer, 'Another model', '0%', '0 / 100k', '0 / 0');
            absent(composer, model, '248.3', '5.55s', '97.1%', '7/9', '$13.52', 'A$20.17');
            for (const host of [bar.host, ring.host]) {
                check(host.dataset.observationSubject === 'other', 'stale subject');
                check(host.dataset.observationDataRev === '0', 'stale revision');
            }
            parent.document.body.textContent = 'popovers-ok';
        } catch (error) { parent.document.body.textContent = 'failed: ' + error.message; }
        </script>`;
}

// Exercise layout with native controls on either side and a standalone pane toolbar.
function quotaFixture(layout: 'left-controls' | 'right-controls' | 'pane-toolbar', language: 'en' | 'zh' | 'both') {
    const gemini = { poolKey: 'gemini', label: 'Gemini', modelChips: [], remainingPct: 42, windowTag: '5h',
        weeklyRemainingPct: 80, fiveHourCompactValueText: '~$19' };
    const premium = { poolKey: 'premium', label: 'Premium', modelChips: [], remainingPct: 89, windowTag: '5h',
        weeklyRemainingPct: 46, isCurrentSessionModel: true, weeklyCompactValueText: '~$31' };
    const legacy: CdpOverlayExtendedPayload = {
        language, updatedAt: '2026-01-02T03:04:05.000Z', modelName: 'Premium Pro',
        contextUsedTokens: 12345, contextEffectiveLimit: 100000, contextPct: 12.3,
        outputSpeedTps: 117, avgOutputSpeedTps: 90, ttftMs: 550, isShortSample: false,
        recentCacheHitPct: 93, avgCacheHitPct: 90, turnCacheState: 'warm', inputTokens: 60, outputTokens: 40,
        cacheReadTokens: 0, totalTokens: 100, estCostUsd: 2, cumulativeRecordedTokens: 500,
        quotaWindowMode: '5h', quotaDirectionMode: 'remaining', sessionQuota5hPct: 89, sessionQuotaWeeklyPct: 46,
        tightestQuotaPct: 42, tightestQuotaWindowTag: '5h', tightestQuotaPoolKey: 'gemini', quotaPools: [gemini, premium],
        cdpOverlayFontSize: 'large', cdpOverlayHighContrast: true, showPanelHoverTooltips: false,
        topBarDensity: layout === 'right-controls' ? 'minimal' : 'detailed',
    };
    const dual = { ...legacy, cdpOverlayTopBarQuotaMode: 'dual', showQuotaValue: true } as const;
    const scoped = { ...dual, cdpOverlayTopBarQuotaScope: 'gemini' } as const;
    const chromeControls = layout === 'right-controls'
        ? '<div id="right" data-testid="window-controls-reserve" style="position:fixed;right:0;width:138px;height:32px"></div>'
        : layout === 'pane-toolbar'
            ? '<header data-testid="pane-titlebar-toolbar" style="zoom:1.25"><button id="right">Menu</button></header>'
            : '<header><button id="right" data-testid="toggle-aux-sidebar">Panel</button></header>';
    return `<!doctype html><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
        <style>body{margin:0}header{display:flex;justify-content:end}footer{position:fixed;bottom:10px}</style>
        <button id="left" data-testid="sidebar-toggle" style="position:fixed;left:0;width:${layout === 'left-controls' ? 88 : 32}px">≡</button>
        ${chromeControls}
        <footer><button data-testid="permissions-selector-trigger">Turbo</button></footer>
        <script>${buildOverlayBootstrapScript().replace(/<\/script/gi, '<\\/script')}</script>
        <script>
        const legacy = () => ${update(legacy)}
        const all = () => ${update(dual)}
        const current = () => ${update({ ...dual, cdpOverlayTopBarQuotaScope: 'current' })}
        const gemini = () => ${update(scoped)}
        const used = () => ${update({ ...dual, cdpOverlayTopBarQuotaScope: 'premium', quotaDirectionMode: 'used' })}
        const team = () => ${update({ ...dual, swarmSummary: { activeCount: 7, totalCount: 9, members: [] }, v2: {
            handleGen: 1, topBarDensity: 'minimal', topBarCostScope: 'session', effectiveTheme: 'ink',
            a11yPatternOverlay: false, copyRegister: 'plain', contextWarnPct: 65, contextCriticalPct: 85,
            cacheState: { providerModel: 'gemini_implicit_lru', band: 'high', lastHitPct: 90, idleSec: 5, remSec: 70 },
            contextMini: null, quotaPace: null, recentCallsSparkline: [], swarmWorkers: [], omittedWorkerCount: 9,
        } })}
        const weekly = () => ${update({ ...scoped, quotaPools: [{ ...gemini, remainingPct: null, weeklyRemainingPct: 0 }, premium],
            tightestQuotaPct: 0, tightestQuotaWindowTag: '7d' })}
        const exhausted = () => ${update({ ...scoped, quotaDirectionMode: 'used', tightestQuotaPct: 0,
            quotaPools: [{ ...gemini, remainingPct: 0 }, premium] })}
        const missing = () => ${update({ ...scoped, quotaPools: [premium], tightestQuotaPct: 46,
            tightestQuotaWindowTag: '7d', tightestQuotaPoolKey: 'premium' })}
        const check = (condition, label) => { if (!condition) throw Error(label); };
        try {
            check(legacy().topBarMounted, 'legacy mount');
            const root = document.getElementById('${CDP_TOPBAR_HOST_ID}').shadowRoot;
            const pill = root.querySelector('button[data-view=quota]');
            const panel = root.querySelector('.acm-quota-popover');
            const cluster = root.querySelector('.acm-bar-cluster');
            const rect = selector => document.querySelector(selector).getBoundingClientRect();
            const values = text => (text.match(/\\d+%/g) || []).join(',');
            const show = (push, expected, primary) => {
                check(push().ok && root.querySelectorAll('button[data-view=quota]').length === 1, 'single quota button');
                const visible = values(pill.innerText);
                const label = pill.getAttribute('aria-label');
                const tag = push.name + ': ' + pill.innerText;
                check(visible === expected || (innerWidth < 400 && visible === primary), 'wrong visible values ' + tag);
                check(values(label) === expected, 'incorrect accessible values ' + label);
                const box = cluster.getBoundingClientRect();
                check(box.left >= rect('#left').right - 1 && box.right <= rect('#right').left + 1, 'native controls ' + tag);
                const bounds = pill.getBoundingClientRect();
                check(bounds.width > 0 && bounds.left >= box.left && bounds.right <= box.right, 'hidden pill ' + tag);
                for (const part of [cluster, pill, ...pill.querySelectorAll('span')]) {
                    if (part.clientWidth) check(part.scrollWidth <= part.clientWidth + 1, 'clipped ' + tag);
                }
                if (expected.includes(',')) {
                    const short = expected.startsWith(primary);
                    check(pill.querySelector('[data-quota-horizon]').dataset.quotaHorizon === (short ? '5h' : '7d'), 'ring ' + tag);
                    check(/5h|5[ -]?hour|5 ?小时/i.test(label) && /wk|week|7d|周/i.test(label), 'unlabelled periods ' + label);
                    check(pill.innerText.includes(short ? '5h' : 'wk'), 'missing limiting period ' + tag);
                    if (visible === expected) check(/5h.*\\|.*wk/.test(pill.innerText), 'periods ' + tag);
                }
            };
            show(legacy, '89%');
            show(all, '42%,46%', '42%');
            const initial = pill.innerText;
            show(all, '42%,46%', '42%');
            check(initial === pill.innerText, 'layout shifted on refresh');
            // Scale the toolbar independently, then exercise the popover at normal viewport coordinates.
            const toolbar = document.querySelector('[data-testid=pane-titlebar-toolbar]');
            if (toolbar) {
                toolbar.style.zoom = '';
                show(all, '42%,46%', '42%');
            }
            check(root.host.dataset.fontSize === 'large' && root.host.dataset.contrast === 'high', 'theme');
            pill.focus();
            check(root.activeElement === pill, 'quota keyboard focus');
            pill.click();
            const board = (expected, amount) => {
                check(panel.matches(':popover-open') && pill.getAttribute('aria-expanded') === 'true', 'quota board closed');
                const summary = panel.querySelector('[data-topbar-quota-summary]');
                check(summary && values(summary.innerText) === expected, 'quota summary ' + summary?.innerText);
                check((summary.innerText.match(/~\\$\\d+/g) || []).join() === amount, 'estimate ' + summary.innerText);
                const box = panel.getBoundingClientRect();
                check(box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight
                    && panel.scrollWidth <= panel.clientWidth + 1 && summary.scrollWidth <= summary.clientWidth + 1, 'board overflow');
                check([...panel.querySelectorAll('.acm-pool-name')].map(n => n.innerText).join() === 'Gemini,Premium',
                    'filtered the detail board');
            };
            board('42%,46%', '~$19');
            check(/Gemini.*42%.*Premium.*46%/.test(pill.getAttribute('aria-label')), 'quota owners');
            show(current, '89%,46%', '46%');
            board('89%,46%', '~$31');
            show(gemini, '42%,80%', '42%');
            board('42%,80%', '~$19');
            show(used, '11%,54%', '54%');
            board('11%,54%', '~$31');
            pill.click();
            check(!panel.matches(':popover-open'), 'pinned board did not close');
            show(weekly, '0%');
            check(/wk|周/i.test(pill.innerText), 'unlabelled weekly zero');
            root.host.dir = 'rtl';
            show(exhausted, '100%,20%', '100%');
            check(getComputedStyle(pill.querySelector('span')).direction === 'ltr', 'reversed quota order in RTL');
            root.host.removeAttribute('dir');
            if (root.host.dataset.anchor === 'fixed') {
                document.body.dir = 'rtl';
                show(exhausted, '100%,20%', '100%');
                document.body.removeAttribute('dir');
            }
            show(missing, '');
            check(pill.innerText.includes('—'), 'absent pool');
            show(team, '42%,46%', '42%');
            const badge = root.querySelector('[data-team-pill]');
            check(badge.offsetWidth && badge.innerText === '7/9', 'missing team count');
            show(legacy, '89%');
            check(pill.dataset.quotaWindow === '5h' && !pill.hasAttribute('data-quota-scope'), 'stale dual state');
            parent.document.body.textContent = 'quota-ok';
        } catch (error) { parent.document.body.textContent = 'failed: ' + error.message; }
        </script>`;
}

describe.skipIf(!chrome)('Offline Chromium overlay updates', () => {
    it.each([[1366, 'zh'], [360, 'en']] as const)('shows bounded swarm telemetry at %i px (%s)', (width, language) => {
        const result = renderOffline(fixture(language), width);
        expect(result.slice(-250)).toContain('<body>popovers-ok</body>');
    });

    it.each([[1366, 'left-controls', 'en'], [360, 'right-controls', 'zh'], [720, 'pane-toolbar', 'both']] as const)(
        'keeps both quota periods accessible at %i px with %s (%s)', (width, layout, language) => {
            expect(renderOffline(quotaFixture(layout, language), width).slice(-350)).toContain('<body>quota-ok</body>');
        });
});

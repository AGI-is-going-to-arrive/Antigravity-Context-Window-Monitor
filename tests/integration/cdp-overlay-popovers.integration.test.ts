import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { serializeBoundedOverlayEnvelope, type CdpOverlayBoundedEnvelope } from '../../src/app/cdp-injector';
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

const chrome = [
    process.env.ACM_GATE_CHROMIUM,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    ...[process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
        .map(root => join(root!, 'Google/Chrome/Application/chrome.exe')),
].find((path): path is string => !!path && existsSync(path));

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
        const absent = (node, ...items) => {
            for (const text of items) check(!node.innerText.includes(text), 'unexpected ' + text);
        };
        try {
            show(live);
            const bar = document.getElementById('${CDP_TOPBAR_HOST_ID}').shadowRoot;
            const ring = document.getElementById('${CDP_COMPOSER_HOST_ID}').shadowRoot;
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

describe.skipIf(!chrome)('Offline Chromium overlay updates', () => {
    it.each([[1366, 'zh'], [360, 'en']] as const)('shows bounded swarm telemetry at %i px (%s)', (width, language) => {
        const dir = mkdtempSync(join(tmpdir(), 'acm-popovers-'));
        try {
            const path = join(dir, 'hub.html');
            const srcdoc = fixture(language).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
            writeFileSync(path, `<!doctype html><body><iframe width="${width}" height="800" srcdoc="${srcdoc}"></iframe>`);
            const result = execFileSync(chrome!, [
                '--headless', '--no-first-run', '--disable-background-networking', '--disable-component-update',
                '--host-resolver-rules=MAP * ~NOTFOUND', '--use-mock-keychain', '--password-store=basic',
                '--user-data-dir=' + join(dir, 'profile'), '--dump-dom', pathToFileURL(path).href,
            ], { encoding: 'utf8', timeout: 15_000, maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
            expect(result.slice(-250)).toContain('<body>popovers-ok</body>');
        } finally {
            rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        }
    });
});

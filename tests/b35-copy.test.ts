import { afterEach, describe, expect, it } from 'vitest';
import {
    DUAL_LAYER_TIP_TOPICS, DUAL_LAYER_TIPS, getCopyRegister, getLanguage,
    lintPlainCopy, renderDualLayerTipCardInnerHtml, setCopyRegisterInMemory,
    setLanguageInMemory, t, tBi, tReg, type CopyRegister,
} from '../src/i18n-core';
import { buildAboutTabContent } from '../src/webview-about-tab';
import { buildMonitorDocumentHtml } from '../src/webview-document';
import { getScript } from '../src/webview-script';
import { buildSettingsContent, buildUpdateStatusPillHtml, DEFAULT_MONITOR_DOCUMENT_SETTINGS } from '../src/webview-settings-tab';
import { extractAttributeValues } from './helpers/rich-tip-contract';

const language = getLanguage();
const register = getCopyRegister();

afterEach(() => {
    setLanguageInMemory(language);
    setCopyRegisterInMemory(register);
});

// Inspect the JSON passed to the client without running the bundle or a host.
function strings(copyRegister?: CopyRegister): Record<string, string> {
    const source = getScript({ copyRegister });
    const prefix = '__ACM_WEBVIEW_FACTORY__.mountWebviewClient(';
    const start = source.lastIndexOf(prefix);
    expect(start).toBeGreaterThan(0);
    return JSON.parse(source.slice(start + prefix.length, source.lastIndexOf(');})();'))).strings;
}

describe('Settings and shared wording', () => {
    it.each(['en', 'zh', 'both'] as const)('keeps quota action labels in the selected register in %s', lang => {
        setLanguageInMemory(lang);
        setCopyRegisterInMemory('technical');
        const plain = strings('plain');
        const technical = strings();
        expect(plain.quotaCopyRegister).toBe('plain');
        expect(technical.quotaCopyRegister).toBe('technical');
        for (const [key, label, term] of [
            ['pinBaselineText', tBi('Save as reference', '保存为参考值'), t('quota.action.pinBaseline')],
            ['unpinBaselineText', tBi('Unpin reference', '取消固定参考值'), t('quota.action.unpinBaseline')],
            ['agyCalibrateBtnText', tBi('Check latest quota', '核对最新配额'), t('quota.agyUsage.calibrate')],
            ['agyCalibratingText', tBi('Checking…', '正在核对…'), t('quota.agyUsage.calibrating')],
            ['agyCalibratedText', tBi('Quota checked', '已核对'), t('quota.agyUsage.calibrated')],
        ]) {
            expect(plain[key]).toBe(label);
            expect(technical[key]).toBe(term);
            expect(plain[key + 'Alt']).toBe(term);
            expect(technical[key + 'Alt']).toBe(label);
        }
        expect(plain.agyCooldownText).toBe(t('quota.agyUsage.cooldown'));
        expect(plain.agyNotFoundText).toBe(t('quota.agyUsage.notFound'));
        expect(plain.baselineUnpinnedText).not.toBe(plain.unpinBaselineText);
    });

    it.each(['en', 'zh'] as const)('distinguishes context pressure, quota and waiting in %s', lang => {
        for (const topic of DUAL_LAYER_TIP_TOPICS) {
            expect(lintPlainCopy(renderDualLayerTipCardInnerHtml(topic, lang))).toEqual([]);
        }
        const cap = renderDualLayerTipCardInnerHtml('cap', lang);
        expect(cap).toContain('65% / 80%');
        expect(cap).toContain('65% / 85%');
        const pace = renderDualLayerTipCardInnerHtml('pace', lang);
        expect(pace).toContain('65% / 85%');
        expect(pace).not.toContain('80%');
        expect(renderDualLayerTipCardInnerHtml('speed', lang)).toMatch(/succeed|成功/);
        expect(renderDualLayerTipCardInnerHtml('cache', lang)).toMatch(/zeros|零/);
        expect(DUAL_LAYER_TIPS.treemap.techProvenanceEn).not.toContain('^0.35');
        expect(tReg('ctx.basis.native', { cap: '—' }, 'plain', lang)).toMatch(/Model capacity|模型总容量/);
        expect(tReg('ctx.basis.compaction', { cap: '—' }, 'plain', lang)).toMatch(/Auto-summary|自动整理前/);
    });

    it.each(['ide', 'app-sidecar'] as const)('keeps unknown storage separate from measured zeros in %s', surface => {
        setLanguageInMemory('zh');
        const options = { surface, settings: { showPanelHoverTooltips: false, quotaDirectionMode: 'used' as const } };
        const storageCard = (html: string) => {
            const card = html.match(/<details[^>]*id="settingsBackupCard"[^>]*>[\s\S]*?<\/details>/)?.[0] ?? '';
            expect(card).toContain('id="storageHealthCard"');
            expect(card).not.toMatch(/示例|45k\/1M|Cache 84%/);
            return card;
        };
        const missing = buildSettingsContent([], undefined, undefined, options);
        const unknown = storageCard(missing);
        expect(unknown).toContain('data-state-within-budget="unknown"');
        expect(unknown).toContain('class="storage-stat-val">未知 / 1.50 MB</span>');
        expect(unknown).not.toMatch(/0 B \/ 1\.50 MB|data-orphan-count="0"|class="storage-stat-val">0</);
        expect(missing).toContain('aria-describedby="panelHoverTooltipsHint"');
        expect(missing).toContain('aria-describedby="backupScope"');
        expect(missing).toContain('本机悬浮层授权');
        expect(missing).toMatch(/id="toggleQuotaLabel">已用配额<\/span><code>15%<\/code>/);
        const empty = storageCard(buildSettingsContent([], {
            stateFileExists: true, stateFilePath: '[masked]', stateFileSizeBytes: 0,
            stateFileOpenWarnBytes: 1024, calendarDayCount: 0,
        }, undefined, { ...options, orphanBucketCount: 0 }));
        expect(empty).toContain('class="storage-stat-val">0 B / 1.50 MB</span>');
        expect(empty).toContain('class="storage-stat-val">0 B</span><span class="storage-stat-label">文件大小');
        expect(empty).toContain('class="storage-stat-val">0</span><span class="storage-stat-label">日历天数');
        expect(empty).toContain('data-orphan-count="0"');
        expect(empty).toContain('data-state-within-budget="true"');
    });

    it.each(['en', 'zh', 'both'] as const)('keeps all seven format examples out of live readings in %s', lang => {
        setLanguageInMemory(lang);
        const formats = ['45k/1M', '85%', '4h32m', '14,701', '64 tok/s', 'Cache 84%', '$0.27'];
        for (const surface of ['ide', 'app-sidecar'] as const) {
            const html = buildMonitorDocumentHtml({
                surface, currentUsage: null,
                settings: { ...DEFAULT_MONITOR_DOCUMENT_SETTINGS, ideShowNativeHudBar: true, appShowNativeHudBar: true },
            });
            const settings = html.slice(html.indexOf('id="tab-settings"'), html.indexOf('id="tab-about"'));
            const preview = settings.match(/<details id="settings-ide-status-bar"[^>]*>[\s\S]*?<\/details>/)?.[0] ?? '';
            expect(preview).toContain('aria-describedby="statusBarFormatNote"');
            const caption = preview.match(/id="statusBarFormatNote">([\s\S]*?)<\/p>/)?.[1] ?? '';
            if (lang !== 'zh') { expect(caption).toContain('Format preview only'); }
            if (lang !== 'en') { expect(caption).toContain('数字仅演示显示格式'); }
            expect([...preview.matchAll(/<code>([^<]+)<\/code>/g)].map(m => m[1])).toEqual(formats);
            const live = html.slice(html.indexOf('id="nativeHudHost"'), html.indexOf('id="tab-requests"'));
            expect(live).toContain('data-hud-enabled="true"');
            expect(live).toContain('id="tab-overview"');
            const hud = live.slice(0, live.indexOf('id="tab-overview"'));
            expect(extractAttributeValues(hud, 'data-hud-metric')).toEqual([
                'context', 'speed', 'ttft', 'cache', 'cost', 'quota', 'team',
            ]);
            // Flatten translated spans before checking the TTFT accessible name and drawer values.
            const values = hud.replace(/<span class="bi-(?:en|sep|zh)"[^>]*>([^<]*)<\/span>/g, '$1')
                .replace(/<span class="sr-only">([^<]*)<\/span>/g, '$1');
            expect([...values.matchAll(/class="native-hud-chip-val(?: tnum)?">([^<]*)<\/span>/g)].map(m => m[1]))
                .toEqual(['—', '—', tBi('First token', '首字响应') + '—', '—', '—', '—', '—']);
            expect([...values.matchAll(/class="native-hud-card-val">([^<]*)<\/span>/g)].map(m => m[1]))
                .toEqual(['—', '— · —', '—', tBi('Session', '会话') + ' —']);

            // Only the context help metadata may describe the 85% high-usage threshold.
            const context = hud.match(/<button\b[^>]*data-hud-metric="context"[^>]*>/)?.[0] ?? '';
            const thresholds = tBi('Warn ≥65% · High ≥85%', '预警 ≥65% · 高危 ≥85%');
            expect(extractAttributeValues(context, 'data-tip-body')).toEqual([tBi('Not reported', '未上报')]);
            expect(extractAttributeValues(context, 'data-tip-meta')).toEqual([thresholds]);
            expect(live.match(/85%/g)).toEqual(thresholds.match(/85%/g));

            const text = live.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
            const labels = ['aria-label', 'aria-valuetext', 'alt', 'data-tip-title', 'data-tip-body']
                .flatMap(attr => extractAttributeValues(live, attr));
            const otherMeta = extractAttributeValues(live.replace(context, ''), 'data-tip-meta');
            for (const format of formats) {
                expect(text).not.toContain(format);
                expect([...labels, ...otherMeta].join('\n')).not.toContain(format);
            }
        }
    });

    it.each(['checking', 'applying', 'applied', 'throttled', 'error'] as const)(
        'does not infer a current release from a timestamp while %s', status => {
            setLanguageInMemory('both');
            const view = { status, checkedAt: 1234 };
            const result = buildUpdateStatusPillHtml('2.0.0', view);
            expect(result.updateAvailable).toBe(false);
            expect(result.pillHtml).not.toMatch(/已是最新|up to date/i);
            const about = buildAboutTabContent('2.0.0', { updateStatus: view });
            expect(about).not.toContain('data-about-update-status="up_to_date"');
            expect(about).toContain('data-navigate-tab="updates"');
        },
    );
});

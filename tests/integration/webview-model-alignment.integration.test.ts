import { describe, expect, it } from 'vitest';
import { getLanguage, setLanguageInMemory } from '../../src/i18n-core';
import { resolveOrchestratorSettings } from '../../src/models';
import { buildContextTabContent, getContextTabStyles } from '../../src/webview-context-tab';
import { getEditorialStyles } from '../../src/webview-editorial-styles';
import { buildModelsTabContent, getModelsTabStyles } from '../../src/webview-models-tab';
import { getStyles } from '../../src/webview-styles';
import { makeModelConfig, makeUserStatusInfo } from '../helpers/factories';
import { chrome, renderOffline } from '../helpers/offline-chromium';

describe.skipIf(!chrome)('Offline model details and quota layout', () => {
    it.each([320, 1200])('keeps bilingual details usable at %ipx', width => {
        const previous = getLanguage();
        try {
            setLanguageInMemory('both');
            const configs = [556, 557, 558, 559, 535, 667].map(n => makeModelConfig('MODEL_PLACEHOLDER_M' + n));
            const long = 'Future' + 'Model'.repeat(22);
            configs.push(makeModelConfig('MODEL_PLACEHOLDER_M9919', { label: long, modelId: long.toLowerCase() }));
            const models = buildModelsTabContent(makeUserStatusInfo({ defaultModelLabel: long }), configs, {
                privacyMasked: true, orchestratorSettings: resolveOrchestratorSettings({}, {
                    orchestrators: ['gemini-4-neon'], executors: ['gemini-helium'],
                }, configs),
            });
            const context = buildContextTabContent({ modelId: configs[3].model, usedTokens: 222_222,
                nativeLimitTokens: 1_048_576, compactionLimitTokens: 512_000 });
            const html = renderOffline(`<!doctype html><meta charset="utf-8">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
                <style>${getStyles()}${getContextTabStyles()}${getEditorialStyles()}${getModelsTabStyles()}</style>
                <body data-lang="both" data-theme-mode="light"><main class="tab-pane active">
                <div id="slot-models">${models}</div>${context}</main>
                <script>
                    const errors = [];
                    const toggle = selector => {
                        const el = document.querySelector(selector);
                        el.querySelector('summary').click();
                        if (!el.open || el.offsetHeight <= el.querySelector('summary').offsetHeight) errors.push(selector);
                    };
                    for (const id of ['#modelRoles', '#model-specs-chat', '#ctxBasisHelp']) toggle(id);
                    for (const el of document.querySelectorAll('.spec-card')) toggle('#' + el.id);
                    const focused = document.querySelector('[data-popover-key="context:limit"]');
                    focused.focus();
                    if (document.activeElement !== focused || !focused.dataset.tipTitle.includes('Helium')) errors.push('focus');
                    for (const el of document.querySelectorAll('main, .spec-card, .model-card, .orch-role-row, .cx-summary, .default-model')) {
                        if (!el.clientWidth || el.scrollWidth > el.clientWidth + 1) errors.push(el.className + '=' + el.scrollWidth);
                    }
                    parent.document.body.textContent = 'model-layout=' + innerWidth + JSON.stringify(errors);
                </script>`, width);
            expect(html.slice(-240)).toContain('model-layout=' + width + '[]');
        } finally {
            setLanguageInMemory(previous);
        }
    });
});

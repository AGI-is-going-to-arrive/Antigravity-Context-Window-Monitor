import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildPublishedMonitorObservation } from '../src/core/context-display';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import {
    applyModelCatalogSync, clearLiveModelSyncProvenance, getCatalogModelSpec,
    resolveOrchestratorSettings, updateModelDisplayNames,
} from '../src/models';
import { buildQuotaCapUiSummary } from '../src/monitor-overview';
import { buildContextTabContent, computeSpaceSavingSimulation } from '../src/webview-context-tab';
import { buildModelInfoGrid, buildModelsTabContent } from '../src/webview-models-tab';
import { buildModelQuotaGrid } from '../src/webview-profile-tab';
import { makeModelConfig, makeUserStatusInfo } from './helpers/factories';
import { assertFrozenRichTipContract } from './helpers/rich-tip-contract';

const language = getLanguage();
const id = (n: number) => 'MODEL_PLACEHOLDER_M' + n;
const picker = [
    [556, 'Helium', 'High'], [557, 'Helium', 'Medium'], [558, 'Helium', 'Low'], [559, 'Helium', 'XHigh'],
    [535, 'Neon', 'XHigh'], [427, 'Carbon', 'High'], [528, 'Hydrogen', 'XHigh'],
] as const;
const configs = picker.map(([n, family, effort]) => makeModelConfig(id(n), {
    label: `Gemini ${family} (${effort})`, modelId: getCatalogModelSpec(id(n))!.modelId,
}));
const custom = { input: 11, output: 21, thinking: 15, cacheRead: 1, cacheWrite: 0 };
beforeEach(() => {
    setLanguageInMemory('en');
    updateModelDisplayNames(configs, { authoritative: true });
});
afterEach(() => {
    clearLiveModelSyncProvenance();
    setLanguageInMemory(language);
});

describe('Picker, quota and model details', () => {
    it.each([['en', 'Extra High'], ['zh', '超高'], ['both', 'Extra High / 超高']] as const)(
        'localizes actual tiers and defaults without turning hidden routes into choices (%s)', (lang, effort) => {
            setLanguageInMemory(lang);
            const settings = resolveOrchestratorSettings({}, {
                orchestrators: ['gemini-4-neon'], executors: ['gemini-helium'],
            }, configs);
            const html = buildModelsTabContent(makeUserStatusInfo({ defaultModelLabel: 'Gemini Helium (XHigh)' }),
                [...configs, makeModelConfig('gemini-helium-xhigh')], { orchestratorSettings: settings });
            assertFrozenRichTipContract(html, lang);
            expect(html.match(/class="spec-card"/g)).toHaveLength(configs.length);
            expect(html.match(/data-quota-pool="gemini"/g)).toHaveLength(1);
            expect(html.match(/class="model-quota-members">[\s\S]*?<\/ul>/)?.[0].match(/<li>/g)).toHaveLength(4);
            expect(html).toContain(`<h3 class="spec-name">Gemini Helium (${effort})</h3>`);
            expect(html).toContain(`>Gemini Helium (${effort})</strong>`);
            expect(html).toContain('gemini-4-neon-xhigh');
            expect(html).toContain('gemini-4-carbon-high');
            expect(html).not.toMatch(/Gemini 4 (?:Helium|Neon|Carbon|Hydrogen)|M561|M562|M669/);
            const carbon = html.match(/<span>Gemini Carbon<\/span>[\s\S]*?<\/li>/)?.[0];
            expect(carbon).toBeDefined();
            expect(carbon).not.toMatch(/Extra High|超高|Low|低/);
        });

    it('reports the selected SKU, limits, effort and official or overridden rates', () => {
        const html = buildModelsTabContent(null, [configs[3]]);
        for (const value of ['1,048,576', '262,144', '512,000', '50,000', 'thinkingLevel = 100',
            'data-pricing-provenance="official"', '$1.5/M', '$7.5/M', '$0.075/M', 'Thinking uses the output rate']) {
            expect(html).toContain(value);
        }
        const override = buildModelsTabContent(null, [configs[3]], { customPricing: { 'gemini-helium-xhigh': custom } });
        expect(override).toContain('data-pricing-provenance="custom"');
        expect(override).toContain('Think $15/M');
        expect(override).not.toContain('$0.075/M');
    });

    it.each(['Gemini Helium', 'Gemini 4 Hydrogen'])('uses the reported worker for %s and honors strict and custom routes', family => {
        const displayName = family + ' (Orchestrator)';
        const slug = 'gemini-flash-worker-agy';
        applyModelCatalogSync({ models: { [slug]: {
            model: id(669), modelId: slug, displayName, apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
            maxTokens: 1_048_576, maxOutputTokens: 262_144, thinkingLevel: 100, supportsThinking: true,
        } } });
        const route = buildModelsTabContent(null, [makeModelConfig(id(667))]);
        expect(route).toContain(displayName);
        expect(route).toContain(slug);
        expect(route).toContain(`base model rate (${family})`);
        const strictRoute = buildModelsTabContent(null, [makeModelConfig(id(667))], {
            orchestratorPricingMode: 'strict', customPricing: { 'gemini-helium': custom },
        });
        expect(strictRoute).not.toContain('/M');
        const customRoute = buildModelsTabContent(null, [makeModelConfig(id(667))], {
            orchestratorPricingMode: 'strict', customPricing: { [slug]: custom },
        });
        expect(customRoute).toContain('Worker rates · In $11/M');
        expect(route).not.toContain(`data-model-id="${id(669)}"`);
        const worker = getCatalogModelSpec(id(669))!;
        const strict = buildModelInfoGrid([worker], 'chat', { orchestratorPricingMode: 'strict' });
        expect(strict).toContain('data-price-state="unpriced"');
        expect(strict).not.toContain('/M');
        const mapped = buildModelInfoGrid([worker], 'chat', { orchestratorPricingMode: 'mapped' });
        expect(mapped).toContain('data-price-state="mapped"');
        expect(mapped).toContain(`base model rate (${family})`);
        const exact = buildModelInfoGrid([worker], 'chat', { orchestratorPricingMode: 'strict', customPricing: { [slug]: custom } });
        expect(exact).toContain('data-pricing-provenance="custom"');
        expect(exact).toContain('$11/M');
    });

    it('uses a new family’s picker name and description independently of pricing and route identity', () => {
        const future = makeModelConfig(id(9976), {
            modelId: 'gemini-example-high', label: 'Gemini Example (High)',
            tagDescription: 'Uses <worker> for some tasks. Contact private@example.test',
        });
        updateModelDisplayNames([future], { authoritative: true });
        applyModelCatalogSync({ models: { 'gemini-example-high': {
            model: future.model, displayName: future.label, apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
            maxTokens: 644_000, maxOutputTokens: 16_000, supportsThinking: true, thinkingLevel: 3,
        } } });
        const settings = resolveOrchestratorSettings({}, { orchestrators: ['gemini-example'], executors: [] }, [future]);
        setLanguageInMemory('zh');
        const html = buildModelsTabContent(null, [future], { privacyMasked: true, orchestratorSettings: settings });
        expect(html).toContain('Gemini Example (高)');
        expect(html).toContain('<dd>Gemini Example</dd>');
        expect(html).toContain('644,000');
        expect(html).toContain('Uses &lt;worker&gt;');
        expect(html).toContain('未定价');
        expect(html).not.toMatch(/private@example|<worker>|spec-orchestration|512,000|\/M/);
    });

    it('keeps an unseen picker label unpriced, without guessing limits or exposing account strings', () => {
        const label = 'private@example.test <script>';
        const html = buildModelsTabContent(makeUserStatusInfo({ defaultModelLabel: label, userTierDescription: label }),
            [makeModelConfig(id(9987), { label, tagTitle: 'Notice', tagDescription: label })],
            { privacyMasked: true, showEmpiricalDisclaimer: true, copyRegister: 'technical' });
        expect(html).not.toMatch(/private@example|<script>|512,000|20×|Carbon|Neon/);
        expect(html).toContain('data-price-state="unpriced"');
        expect(html).toContain('Not reported by host');
        expect(html).toContain('Missing rates or weights');
    });

    it('uses each estimator projection and leaves missing weights unavailable', () => {
        const summary = buildQuotaCapUiSummary(null, { configs });
        const { fiveHour, weekly } = summary.pools.gemini;
        Object.assign(fiveHour.projection, { impliedCapUsd: 10, impliedPoolBaselineCapUsd: 17 });
        Object.assign(weekly.projection, { impliedCapUsd: 50, impliedPoolBaselineCapUsd: null });
        const render = () => buildModelQuotaGrid(configs, {
            quotaView: 'table', quotaCapSummary: summary, quotaValuationBasis: 'pool_baseline_weighted',
        });
        expect(render()).toContain('5h $17');
        expect(render()).not.toMatch(/\$(?:21|50|105)/);
        fiveHour.projection.impliedPoolBaselineCapUsd = null;
        expect(render()).toContain('5h Unavailable');
    });
});

describe('Measured context', () => {
    it('attributes the active comparison to the measured model and honors the observed override', () => {
        const observation = buildPublishedMonitorObservation({
            backendEpoch: 1, windowId: 'private-window', selectionRevision: 2, dataRevision: 3,
            measuredModel: id(559), usedTokens: 400, compactionLimit: 800, nativeLimit: 2000,
            compactionLimitProvenance: 'explicit_override', requestedBasis: 'compaction',
        });
        const html = buildContextTabContent({ observation, usedTokens: 30, compactionLimitTokens: 900,
            modelId: id(535), modelLabel: 'private@example.test', privacyMasked: true });
        expect(html).toContain('data-ctx-limit="800"');
        expect(html).toContain('50%');
        expect(html).toContain('Gemini Helium (Extra High)');
        expect(html).toContain('Manual override');
        expect(html).not.toMatch(/Neon|M559|private|512,000/);
    });

    it('uses no family price or assumed threshold for unknown models', () => {
        const input = { modelId: 'unverified', compactionLimitTokens: 20_000, usedTokens: 1000,
            toolResultsTokens: 0, sessionCallCount: 60 };
        const missing = computeSpaceSavingSimulation(input);
        expect(missing.maxThresholdTokens).toBe(18_400);
        expect(missing.points.every(p => p.projectedCostUsd === null && p.savingsPct === null)).toBe(true);
        expect(missing.recommendedPoint).toBeNull();
        expect(computeSpaceSavingSimulation({ ...input, compactionLimitTokens: 0 }).points).toEqual([]);
        expect(computeSpaceSavingSimulation({ ...input, modelId: 'claude-4-5-sonnet' }).claudeTtlComparison).toBeNull();
        const current = computeSpaceSavingSimulation({ ...input, modelId: id(559) });
        const explicit = computeSpaceSavingSimulation({ ...input, inputPricePer1MUsd: 1.5, cacheReadMultiplier: 0.05 });
        expect(current.points).toEqual(explicit.points);
        expect(current.recommendedPoint).not.toBeNull();
    });
});

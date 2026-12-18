import { afterEach, describe, expect, it, vi } from 'vitest';
import { computePromptCacheMetrics, resolveCacheModelFamily } from '../src/core/empirical-cache';
import { parseGMEntry } from '../src/gm/parser';
import { getModelDNAKey } from '../src/model-dna-store';
import { groupModelQuotas } from '../src/model-quota';
import { createBatchPricingLookup, findPricingForDate } from '../src/pricing-store';
import { rpcCall } from '../src/rpc-client';
import { selectQuotaRows } from '../src/tooltip-budget';
import { fetchFullUserStatus, parseUserQuotaSummary } from '../src/tracker';
import {
    applyModelCatalogSync, clearLiveModelSyncProvenance, expandKnownQuotaPoolModelIds,
    getCatalogModelSpec, getContextLimit, getLiveOrchestratorWorkerFamily, getModelCatalogRevision,
    getModelDisplayName, getModelEffortFamily, getModelSpecs, getModelThinkingEffortLabel, getQuotaPoolKey, isImageGenerationModel,
    localizePickerEffortLabel, memoizeCatalogLookup, normalizeModelDisplayName, registerResponseModelAlias,
    resolveModelContextLimits, resolveModelId, resolveOrchestratorSettings, updateModelDisplayNames, type ModelConfig,
} from '../src/models';

vi.mock('../src/rpc-client', () => ({ rpcCall: vi.fn() }));

const id = (n: number) => `MODEL_PLACEHOLDER_M${n}`;
const tiers = [
    [558, 'low', 'Low', '低', 1], [557, 'medium', 'Medium', '中', 2],
    [556, 'high', 'High', '高', 3], [559, 'xhigh', 'XHigh', '超高', 100],
] as const;

function config(n: number, modelId: string, label: string): ModelConfig {
    return { model: id(n), modelId, label, isRecommended: false, supportsImages: true,
        allowedTiers: [], supportedMimeTypes: [], mimeTypeCount: 0,
        quotaInfo: { remainingFraction: 0.7, resetTime: '2031-01-01T12:00:00Z' } };
}

// Synthetic limits deliberately differ from the shipped fallbacks.
function row(n: number, displayName: string, thinkingLevel: number, limit = 600_000) {
    return { model: id(n), displayName, apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', supportsThinking: true,
        thinkingLevel, maxTokens: '1400000', maxOutputTokens: 80000,
        ...(limit ? { modelExperiments: { experiments: { CASCADE_USE_EXPERIMENT_CHECKPOINTER: {
            stringValue: JSON.stringify({ max_token_limit: limit, token_threshold: '32000' }),
        } } } } : {}) };
}

function call(responseModel: string, model?: string) {
    return parseGMEntry({ chatModel: { model, responseModel, usage: {} }, stepIndices: [1] });
}

afterEach(clearLiveModelSyncProvenance);

describe('Adaptive model identity', () => {
    it.each(tiers)('keeps Helium M%i distinct in localized aliases, GM and history', (n, slug, label, zh, level) => {
        const catalog = `gemini-helium-${slug}`;
        const en = slug === 'xhigh' ? 'Extra High' : label;
        for (const name of [catalog, id(n), `Gemini Helium（${zh}）`, `Gemini Helium (${en} / ${zh}) (M${n})`]) {
            expect(resolveModelId(name)).toBe(id(n));
            expect(getCatalogModelSpec(name)).toMatchObject({ modelId: catalog, thinkingLevel: level,
                cpLimit: 512000, cpThreshold: 50000, maxTokens: 1048576, maxOutputTokens: 262144 });
            expect(getContextLimit(name)).toBe(511000);
            expect(getModelThinkingEffortLabel(name, 'both')).toBe(`${en} / ${zh}`);
            expect(getQuotaPoolKey(name)).toBe('gemini');
            expect(resolveCacheModelFamily(name).canonicalFamilyKey).toBe('gemini-helium');
        }
        expect(call(catalog).model).toBe(id(n));
        const direct = call('gemini-helium', id(n));
        expect(getModelDNAKey(direct.modelDisplay, direct.responseModel)).toBe(id(n));
        expect(call('gemini-helium').model).toBe('');
    });

    it('keeps duplicate host labels on tiered routes separate from the four quota readings', () => {
        const picker = tiers.map(([n, slug, en]) => config(n, `gemini-helium-${slug}`, `Gemini Helium (${en})`));
        updateModelDisplayNames(picker, { authoritative: true });
        const models = Object.fromEntries(tiers.map(([n, slug, en, , level]) =>
            [`gemini-helium-${slug}`, row(n, `Gemini Helium (${en})`, level)]));
        applyModelCatalogSync({ response: { models: { ...models,
            'gemini-helium-tiered-high': row(561, 'Gemini Helium (High)', 3),
            'gemini-helium-tiered-xhigh': row(562, 'Gemini Helium (XHigh)', 100),
        } } });
        expect(call('gemini-helium-tiered-high').model).toBe(id(561));
        expect(call('Gemini Helium (High)').model).toBe(id(556));
        expect(getModelDNAKey(normalizeModelDisplayName(id(562)))).toBe(id(562));
        expect(resolveModelId('Gemini Helium (Tiered Extra High / 分级超高)')).toBe(id(562));
        expect(getModelEffortFamily(id(562))).toEqual({ stem: 'gemini-helium-tiered', effort: 'xhigh' });
        expect(localizePickerEffortLabel(id(559), picker[3].label, 'both')).toBe('Gemini Helium (Extra High / 超高)');
        const [pool] = groupModelQuotas(picker);
        expect(pool).toMatchObject({ pool: 'gemini', minimum: 0.7, maximum: 0.7,
            members: [{ label: 'Gemini Helium', efforts: ['low', 'medium', 'high', 'xhigh'] }] });
        expect(pool.readings.map(r => r.model)).toEqual(picker.map(c => c.model));
        expect(expandKnownQuotaPoolModelIds([id(559)]).modelIds.has(id(562))).toBe(true);
    });

    it.each([['Neon', 532], ['Carbon', 427], ['Hydrogen', 525]] as const)(
        'accepts renamed Gemini %s labels and keeps the original SKU', (family, n) => {
            const slug = `gemini-4-${family.toLowerCase()}-high`;
            const label = `Gemini ${family} (High)`;
            expect(resolveModelId(label)).toBe(id(n));
            updateModelDisplayNames([config(n, slug, label)], { authoritative: true });
            expect(normalizeModelDisplayName(slug)).toBe(label);
            expect(resolveModelId(`Gemini 4 ${family} (高)`)).toBe(id(n));
            expect(resolveModelId(`Gemini ${family} (High / 高)`)).toBe(id(n));
            expect(localizePickerEffortLabel(id(n), label, 'zh')).toBe(`Gemini ${family} (高)`);
            expect(getModelEffortFamily(id(n))?.stem).toBe(slug.slice(0, -5));
        });

    it('requires explicit worker evidence and does not reclassify the archived Hydrogen label', () => {
        const current = 'Gemini Helium (Orchestrator)', old = 'Gemini 4 Hydrogen (Orchestrator)';
        const worker = 'gemini-flash-worker-agy';
        expect(getLiveOrchestratorWorkerFamily()).toBeUndefined();
        applyModelCatalogSync({ models: { [worker]: row(669, current, 100) } });
        expect(getLiveOrchestratorWorkerFamily()).toBe('gemini-helium');
        expect(normalizeModelDisplayName(worker)).toBe(current);
        expect(normalizeModelDisplayName(old)).toBe(old);
        expect(resolveCacheModelFamily(worker).canonicalFamilyKey).toBe('gemini-helium');
        expect(resolveCacheModelFamily(old).canonicalFamilyKey).toBe('gemini-4-hydrogen');
        expect(getModelEffortFamily(id(669))).toBeUndefined();
        applyModelCatalogSync({ models: { [worker]: row(669, old, 100) } });
        expect(getLiveOrchestratorWorkerFamily()).toBe('gemini-4-hydrogen');
        expect(normalizeModelDisplayName(current)).toBe(current);
        applyModelCatalogSync({ models: { [worker]: row(669, current + ' preview', 100) } });
        expect(getLiveOrchestratorWorkerFamily()).toBeUndefined();
        clearLiveModelSyncProvenance();
        expect(getModelDisplayName(id(669))).toBe(old);
    });

    it('resolves a future catalog through GM, quota, execution defaults, native limits and refresh', () => {
        const sku = 'gemini-fixture-nova-extra-high', display = 'Fixture Nova (Extra High)';
        const lookup = memoizeCatalogLookup(resolveModelId, 'batch');
        expect(lookup(sku)).toBeUndefined();
        const initial = getModelCatalogRevision();
        const picker = [config(9901, 'gemini-fixture-nova-high', 'Fixture Nova (High)'), config(9902, sku, display)];
        updateModelDisplayNames(picker, { authoritative: true });
        expect(lookup(sku)).toBe(id(9902));
        const models = {
            'gemini-fixture-nova-high': { ...row(9901, picker[0].label, 3), modelId: 'shared-route' },
            [sku]: { ...row(9902, display, 100), modelId: 'shared-route' },
        };
        applyModelCatalogSync({ models });
        expect(getModelCatalogRevision()).toBeGreaterThan(initial);
        expect(call('shared-route').model).toBe('');
        expect(call('gemini-fixture-nova').model).toBe('');
        expect(call('Fixture Nova (Extra High / 超高)').model).toBe(id(9902));
        expect(getModelEffortFamily(sku)).toEqual({ stem: 'gemini-fixture-nova', effort: 'xhigh' });
        expect(getModelThinkingEffortLabel(sku)).toBe('Extra High');
        expect(resolveModelContextLimits('Fixture Nova (超高)')).toMatchObject({
            compactionLimit: 600000, compactionThreshold: 32000, compactionLimitProvenance: 'live_checkpointer',
            nativeLimit: 1400000, nativeLimitProvenance: 'live_catalog',
        });
        expect(resolveOrchestratorSettings({}, { executors: ['gemini-fixture-nova'], orchestrators: [] }, picker)
            ?.effectiveExecutorModel).toBe(id(9902));
        expect(groupModelQuotas(picker)[0]).toMatchObject({ pool: 'gemini', members: [{ efforts: ['high', 'xhigh'] }] });
        expect(expandKnownQuotaPoolModelIds([id(558)]).modelIds.has(id(9901))).toBe(true);
        expect(applyModelCatalogSync({ models: {} }).hasEffectiveUpdates).toBe(false);
        expect(getContextLimit(sku)).toBe(600000);
        updateModelDisplayNames([], { authoritative: true });
        expect(applyModelCatalogSync({ models: { [sku]: row(9903, 'Replacement (XHigh)', 100, 0) } }).hasEffectiveUpdates).toBe(true);
        expect(lookup(sku)).toBe(id(9903));
        expect(resolveModelId('Fixture Nova (超高)')).toBeUndefined();
        expect(getModelDisplayName(id(9902))).toBe(display);
        expect(resolveModelContextLimits(id(9902)).compactionLimit).toBeNull();
        expect(getContextLimit(sku)).toBe(1400000);
        expect(resolveModelContextLimits(sku)).toMatchObject({ isNativeOnly: true, compactionLimit: null });
        registerResponseModelAlias('fixture-response', id(9903));
        expect(call('fixture-response').model).toBe(id(9903));
        clearLiveModelSyncProvenance();
        expect(lookup(sku)).toBeUndefined();
        expect(resolveModelId(id(9902))).toBeUndefined();
        expect(resolveModelId('fixture-response')).toBeUndefined();
        expect(getCatalogModelSpec(id(9903))).toBeUndefined();
        expect(getContextLimit('gemini-helium-low')).toBe(511000);
    });

    it('does not admit inherited keys, ambiguous samples or near matches', () => {
        for (const name of ['constructor', '__proto__', 'toString', 'prototype']) {
            const result = applyModelCatalogSync({ models: { [name]: row(9988, name, 1) } });
            expect(result.hasEffectiveUpdates).toBe(false);
            updateModelDisplayNames([config(9988, name, name)], { authoritative: true });
        }
        for (const name of ['constructor', 'toString', 'prototype', '__proto__', 'gemini-4-helium-high',
            'gemini-helium-highest', 'Gemini Helium (High / 低)', 'Gemini Helium (Medium) (M556)',
            'gemini-helium-tiered-low', 'gemini-helium', 'Gemini Helium (High', 'MODEL_PLACEHOLDER_M5560']) {
            registerResponseModelAlias(name, id(556));
            expect(resolveModelId(name), name).toBeUndefined();
        }
        registerResponseModelAlias('opaque-shared', id(556));
        registerResponseModelAlias('opaque-shared', id(558));
        expect(resolveModelId('opaque-shared')).toBeUndefined();
    });

    it('accepts only safe picker/group keys and keeps distinct quotas with identical reset times', async () => {
        const label = 'Gemini Helium (XHigh)';
        const modelId = 'gemini-helium-xhigh';
        const level = { thinkingSuffix: 'xhigh', thinkingDisplayName: 'Extra High' };
        const group = { displayName: 'Gemini Helium', supportedThinkingLevels: [level, { ...level, thinkingSuffix: 'constructor' }] };
        vi.mocked(rpcCall).mockResolvedValueOnce({ userStatus: { cascadeModelConfigData: {
            clientModelConfigs: [
                { label, modelId, modelOrAlias: { model: id(559) }, quotaInfo: { remainingFraction: 0.7 } },
                { label, modelOrAlias: { model: '__proto__' } }, null,
            ],
            groupedModels: { 'gemini-helium': group, ['__proto__']: group, constructor: group },
        } } });
        const status = await fetchFullUserStatus({ pid: 1, port: 1, csrfToken: 'fixture', useTls: false });
        expect(status.configs).toHaveLength(1);
        expect(status.groupedModels).toEqual({ 'gemini-helium': { ...group, supportedThinkingLevels: [level] } });
        updateModelDisplayNames(status.configs, { authoritative: true });
        const low = config(558, 'gemini-helium-low', 'Gemini Helium (Low)');
        const models = [low, ...status.configs, { ...low, model: modelId }, config(9980, 'a', 'A'), config(9981, 'b', 'B')];
        const rows = selectQuotaRows(models, 'Gemini Helium (超高)', 4);
        expect(rows.total).toBe(3);
        expect(rows.rows[0]).toMatchObject({ model: id(559), poolSize: 2 });
        const summary = parseUserQuotaSummary({ groups: [{ displayName: 'Unrelated', buckets: [
            { bucketId: 'geminified-5h', remainingFraction: 0.2 },
        ] }] });
        expect(summary?.groups[0]).toBeDefined();
        expect(summary?.groups[0].pool).toBeUndefined();
    });

    it('drops a prior checkpoint and label when a native-only SKU takes over the same ID', () => {
        const model = id(9944);
        applyModelCatalogSync({ models: { 'fixture-old-low': row(9944, 'First family (Low)', 1) } });
        expect(getContextLimit('First family (Low)')).toBe(600000);
        const { displayName: _unused, ...replacement } = row(9944, '', 2, 0);
        applyModelCatalogSync({ models: { 'fixture-new-medium': replacement } });
        expect(resolveModelId('First family (Low)')).toBeUndefined();
        expect(resolveModelId('fixture-old-low')).toBeUndefined();
        expect(getModelDisplayName(model)).toBe('Fixture New (Medium)');
        expect(resolveModelContextLimits(model)).toMatchObject({ isNativeOnly: true, compactionLimit: null });
        expect(getContextLimit(model)).toBe(1400000);
    });

    it('keeps the original reading label while grouping only by catalog identity', () => {
        const configs = [config(437, 'gemini-4-carbon-medium', 'Account Carbon (Medium)'),
            config(427, 'gemini-4-carbon-high', 'Gemini 4 Argon (High)')];
        updateModelDisplayNames(configs, { authoritative: true });
        const [pool] = groupModelQuotas(configs);
        expect(pool.members).toMatchObject([{ key: 'family:gemini-4-carbon', efforts: ['medium', 'high'] }]);
        expect(pool.readings[1]).toMatchObject({ model: id(427), label: 'Gemini 4 Argon (High)', effort: 'high' });
        expect(resolveModelId('gemini-4-argon-high')).toBe(id(417));
    });

    it('does not carry image aliases or capability across a changed SKU', () => {
        const vision = { apiProvider: 'GOOGLE_GEMINI', supportsImages: true, maxTokens: 50000, maxOutputTokens: 512 };
        applyModelCatalogSync({ imageGenerationModelIds: ['fixture-art'], models: {
            'fixture-art': { ...vision, model: id(9921), displayName: 'Old Art' },
            'fixture-vision': { ...vision, model: id(9922), displayName: 'Input Only' },
        } });
        expect(isImageGenerationModel('Old Art')).toBe(true);
        expect(resolveModelId('fixture-vision')).toBeUndefined();
        registerResponseModelAlias('old-art-route', id(9921));
        expect(isImageGenerationModel('old-art-route')).toBe(true);
        applyModelCatalogSync({ imageGenerationModelIds: [], models: {
            'gemini-fixture-talk-low': row(9921, 'New Chat (Low)', 1),
        } });
        expect(resolveModelId('fixture-art')).toBeUndefined();
        expect(resolveModelId('old-art-route')).toBeUndefined();
        expect(isImageGenerationModel('Old Art')).toBe(false);
        expect(isImageGenerationModel(id(9921))).toBe(false);
        expect(getQuotaPoolKey('gemini-fixture-talk-low')).toBe('gemini');
    });
});

describe('Catalog trust and renumbering', () => {
    const at = '2027-01-12';
    const neon = 'gemini-4-neon-high';
    const name = 'Gemini 4 Neon (High)';

    it('keeps verified tiers and separate quotas when picker IDs report just the family', () => {
        const picker = [
            config(535, 'gemini-4-neon', 'Gemini 4 Neon (XHigh)'),
            config(401, 'claude-opus-5-5', 'Claude Opus 5.5 (Medium)'),
        ];
        updateModelDisplayNames(picker, { authoritative: true });
        const checkPools = () => {
            expect(groupModelQuotas(picker)).toMatchObject([
                { pool: 'gemini', readings: [{ model: id(535), effort: 'xhigh' }] },
                { pool: 'premium', readings: [{ model: id(401), effort: 'medium' }] },
            ]);
            for (const entry of picker) {
                expect(resolveModelId(entry.modelId!)).toBeUndefined();
                expect(call(entry.modelId!).model).toBe('');
            }
        };
        checkPools();
        expect(getCatalogModelSpec(id(535))?.modelId).toBe('gemini-4-neon-xhigh');
        expect(getCatalogModelSpec(id(401))?.modelId).toBe('claude-opus-5-5-medium');
        expect(getContextLimit(id(535))).toBe(511000);
        expect(getContextLimit(id(401))).toBe(255000);
        const result = applyModelCatalogSync({ models: {
            'gemini-4-neon-xhigh': row(535, picker[0].label, 100, 610000),
            'claude-opus-5-5-medium': { ...row(401, picker[1].label, 2, 250000), apiProvider: 'ANTHROPIC_VERTEX' },
        } });
        expect(result.entries).toHaveLength(2);
        checkPools();
        expect(getContextLimit(id(535))).toBe(610000);
        expect(getContextLimit(id(401))).toBe(250000);
    });

    it('keeps one shared family ambiguous without admitting adjacent or mismatched SKUs', () => {
        const picker = [config(558, 'gemini-helium', 'Gemini Helium (Low)'),
            config(559, 'gemini-helium', 'Gemini Helium (XHigh)')];
        updateModelDisplayNames(picker, { authoritative: true });
        expect(groupModelQuotas(picker)).toMatchObject([{ pool: 'gemini', efforts: ['low', 'xhigh'] }]);
        expect(resolveOrchestratorSettings({}, { orchestrators: [], executors: ['gemini-helium'] }, picker)
            ?.effectiveExecutorModel).toBe(id(559));
        expect(resolveModelId('gemini-helium')).toBeUndefined();
        const lookup = createBatchPricingLookup();
        expect(lookup(id(558), at)?.input).toBe(1.5);
        for (const sku of ['gemini-helium-tiered-low', 'gemini-helium-preview', 'gemini-future']) {
            updateModelDisplayNames([config(558, sku, 'Gemini Helium (Low)')], { authoritative: true });
            expect(getQuotaPoolKey(id(558)), sku).toBe(id(558));
            expect(lookup(id(558), at), sku).toBeNull();
            expect(resolveModelContextLimits(id(558)).compactionLimit).toBeNull();
        }
        clearLiveModelSyncProvenance();
        expect(getQuotaPoolKey(id(558))).toBe('gemini');
        expect(lookup(id(558), at)?.input).toBe(1.5);
    });

    it('leaves an unpriced SKU, its cached aliases and limits unchanged on an incomplete reassignment', () => {
        const sku = 'gemini-other-high';
        applyModelCatalogSync({ models: { [sku]: row(9920, 'Gemini Other (High)', 3) } });
        const lookup = createBatchPricingLookup();
        expect(lookup(id(9920), at)).toBeNull();
        const revision = getModelCatalogRevision();
        const rejected = applyModelCatalogSync({ models: { 'gemini-4-carbon-high': { model: id(9920) } } });
        expect(rejected.hasEffectiveUpdates).toBe(false);
        expect(getModelCatalogRevision()).toBe(revision);
        expect(getCatalogModelSpec(id(9920))?.modelId).toBe(sku);
        for (const key of [sku, id(9920), 'Gemini Other (高)']) {
            expect(lookup(key, at)).toBeNull();
            expect(getContextLimit(key)).toBe(600000);
        }
        expect(resolveModelId('gemini-4-carbon-high')).toBe(id(427));
        // A valid sibling makes the snapshot effective, but the rejected row
        // still cannot relabel or erase its last verified identity.
        const mixed = applyModelCatalogSync({ models: {
            'gemini-4-carbon-high': { model: id(9920) },
            'gemini-helium-high': row(556, 'Gemini Helium (High)', 3, 620000),
        } });
        expect(mixed.hasEffectiveUpdates).toBe(true);
        expect(getContextLimit('gemini-helium-high')).toBe(620000);
        expect(getContextLimit(sku)).toBe(600000);
        expect(resolveModelId(sku)).toBe(id(9920));
        expect(lookup(id(9920), at)).toBeNull();
    });

    it.each([
        ['gemini-helium-tiered-low', 'gemini-helium-low', 1],
        ['gemini-nova-high', neon, 3],
        ['gemini-nova-high', 'gemini-4-carbon-low', 3],
    ] as const)('rejects %s claiming the different SKU %s', (key, claim, level) => {
        const original = resolveModelId(claim);
        const result = applyModelCatalogSync({ models: { [key]: { ...row(9904, 'Fixture', level), modelId: claim } } });
        expect(result.hasEffectiveUpdates).toBe(false);
        expect(resolveModelId(claim)).toBe(original);
        expect(getContextLimit(claim)).toBe(511000);
        for (const candidate of [id(9904), key]) {
            expect(resolveModelId(candidate)).toBeUndefined();
            expect(findPricingForDate(candidate, {}, at)).toBeNull();
        }
    });

    it('uses the exact replacement SKU for all spellings, preserving old concrete identities and archived suffixes', () => {
        expect(resolveModelId(neon)).toBe(id(532));
        const replacement = config(9903, neon, name);
        updateModelDisplayNames([replacement], { authoritative: true });
        applyModelCatalogSync({ models: { [neon]: row(9903, name, 3, 610000) } });
        for (const key of [id(9903), neon, name, 'Gemini Neon (High / 高)', 'GEMINI_4_NEON_HIGH']) {
            expect(resolveModelId(key), key).toBe(id(9903));
            expect(getContextLimit(key)).toBe(610000);
            expect(resolveModelContextLimits(key)).toMatchObject({ compactionLimitProvenance: 'live_checkpointer' });
            expect(getQuotaPoolKey(key)).toBe('gemini');
            expect(findPricingForDate(key, {}, at)?.input).toBe(3);
        }
        expect(call(neon).model).toBe(id(9903));
        expect(groupModelQuotas([replacement, { ...replacement, model: neon }])[0].readings).toHaveLength(1);
        for (const archived of [id(532), name + ' (M532)']) {
            expect(resolveModelId(archived)).toBe(id(532));
            expect(getContextLimit(archived)).toBe(511000);
        }
        expect(resolveModelId(name + ' (M533)')).toBeUndefined();
        clearLiveModelSyncProvenance();
        expect(resolveModelId(neon)).toBe(id(532));
    });

    it('keeps known aliases stable on wrong-provider, incomplete and ambiguous renumbers', () => {
        const replacement = row(9903, name, 3, 610000);
        const conflict = { 'gemini-example-high': row(9903, 'Gemini Example (High)', 3, 200000) };
        const { maxOutputTokens: _unused, ...partial } = replacement;
        for (const models of [
            { [neon]: { ...replacement, apiProvider: 'ANTHROPIC_VERTEX' } },
            { [neon]: partial },
            { [neon]: replacement, ...conflict },
            { ...conflict, [neon]: replacement },
        ]) {
            const sync = applyModelCatalogSync({ models });
            expect(sync.hasEffectiveUpdates).toBe(false);
            expect(sync.contextLimitOverrides).toEqual({});
            expect(resolveModelId(neon)).toBe(id(532));
            expect(resolveModelId(name)).toBe(id(532));
            expect(getContextLimit(name)).toBe(511000);
            expect(findPricingForDate(id(9903), {}, at)).toBeNull();
        }
    });

    it('does not inherit a reused placeholder’s prior SKU and limits while discovery is pending', () => {
        updateModelDisplayNames([config(532, neon, name)], { authoritative: true });
        applyModelCatalogSync({ models: { [neon]: row(532, name, 3, 604000) } });
        const next = 'gemini-nova-high';
        updateModelDisplayNames([config(532, next, 'Gemini Nova (High)')], { authoritative: true });
        expect(getModelSpecs().find(spec => spec.placeholderId === id(532))).toMatchObject({ modelId: next, cpLimit: 0, maxTokens: 0 });
        applyModelCatalogSync({ models: { [next]: { model: id(532), apiProvider: 'GOOGLE_GEMINI', maxTokens: 100000 } } });
        for (const candidate of [id(532), next]) {
            expect(findPricingForDate(candidate, {}, at)).toBeNull();
            expect(resolveModelContextLimits(candidate).compactionLimit).toBeNull();
            expect(getContextLimit(candidate)).not.toBe(604000);
        }
        clearLiveModelSyncProvenance();
        expect(getContextLimit(id(532))).toBe(511000);
    });

    it('keeps a borrowed display name from taking over another provider’s identity or rate', () => {
        const sku = 'gemini-nova-high';
        const label = 'Claude Opus 5.5 (High)';
        updateModelDisplayNames([config(9902, sku, label)], { authoritative: true });
        expect(resolveModelId(label)).toBe(id(402));
        for (const candidate of [id(9902), sku]) { expect(findPricingForDate(candidate, {}, at)).toBeNull(); }
    });
});

describe('Model cache-write tariffs', () => {
    const neon = { model: 'Gemini Neon (High)', createdAt: '2027-01-12T00:00:00Z' };
    it.each([
        ['claude-opus-5-5-high', '2026-10-06T23:59:59.999Z'],
        ['claude-sonnet-5-5-high', '2026-10-07T00:59:59+01:00'],
        ['gemini-4-neon-high', 'unknown'],
        [id(528), ''],
        ['Gemini Neon (High)', '2027-02-30'],
    ])('does not assign a five-minute price or savings without a verified tariff for %s at %s', (model, createdAt) => {
        expect(computePromptCacheMetrics({ model, createdAt, cacheCreation5mTokens: 1_000_000 }))
            .toMatchObject({ isPriced: false, actualTotalCostUsd: null, netCacheSavingsUsd: null,
                baselineNoCacheTotalCostUsd: null, netPromptCostSavingsPct: null });
    });
    it('counts unidentified writes in occupancy only, including after the Gemini cutover', () => {
        const unknown = { ...neon, cacheCreationTokens: 1_000_000 };
        expect(computePromptCacheMetrics(unknown)).toMatchObject({
            isPriced: false, actualTotalCostUsd: null, netCacheSavingsUsd: null,
            totalPromptTokens: 1_000_000, effectiveWrite5mTokens: 0, writeTtlAttribution: 'unclassified',
        });
        expect(computePromptCacheMetrics({ ...unknown, inputTokens: 1_000_000 })).toMatchObject({
            actualTotalCostUsd: 3, baselineNoCacheTotalCostUsd: 3, netCacheSavingsUsd: 0,
        });
        expect(computePromptCacheMetrics({ ...unknown, cacheCreation5mTokens: 400_000 })).toMatchObject({
            actualTotalCostUsd: 1.5, baselineNoCacheTotalCostUsd: 1.2, unclassifiedWriteTokens: 600_000,
        });
    });

    it('honors the exact Claude cutover, invariant input rates and intentional custom rates', () => {
        const model = 'claude-opus-5-5-high';
        const writes = { model, cacheCreation5mTokens: 1_000_000 };
        expect(computePromptCacheMetrics({ ...writes, createdAt: '2026-10-07T01:00:00+01:00' }).actualTotalCostUsd).toBe(5);
        expect(computePromptCacheMetrics({ ...writes, createdAt: 'unknown' }).actualTotalCostUsd).toBeNull();
        expect(computePromptCacheMetrics({ model, inputTokens: 1_000_000 }).actualTotalCostUsd).toBe(4);
        expect(computePromptCacheMetrics({ model: neon.model, inputTokens: 1_000_000 }).actualTotalCostUsd).toBe(3);
        const customPricing = { [model]: { input: 5, output: 10, thinking: 10, cacheRead: 1, cacheWrite: 7 } };
        expect(computePromptCacheMetrics({ ...writes, customPricing }).actualTotalCostUsd).toBe(7);
    });

    it('applies only the dated five-minute rate to explicit five-minute tokens', () => {
        const writes = { ...neon, cacheCreation5mTokens: 1_000_000 };
        expect(computePromptCacheMetrics(writes).actualTotalCostUsd).toBe(3.75);
        expect(computePromptCacheMetrics({ ...writes, createdAt: '2027-01-11T23:59:59Z' }).actualTotalCostUsd).toBe(0);
        expect(computePromptCacheMetrics({ ...writes, model: 'gemini-helium-high' }).actualTotalCostUsd).toBe(0);
        expect(computePromptCacheMetrics({ ...writes, cacheCreation1hTokens: 1 })).toMatchObject({
            isPriced: false, actualTotalCostUsd: null, baselineNoCacheTotalCostUsd: null, netCacheSavingsUsd: null,
        });
    });

    it('prices the reported Claude TTL alone and preserves residual write counts', () => {
        const writes = { model: 'claude-opus-5-5-high', createdAt: '2026-11-10', inputTokens: 10_000,
            cacheCreationTokens: 100_000, cacheCreation1hTokens: 60_000 };
        const metrics = computePromptCacheMetrics(writes);
        expect(metrics).toMatchObject({ totalPromptTokens: 110_000, unclassifiedWriteTokens: 40_000,
            effectiveWrite5mTokens: 0, effectiveWrite1hTokens: 60_000, writeTtlAttribution: 'unclassified',
            actualTotalCostUsd: 0.52, baselineNoCacheTotalCostUsd: 0.28 });
        expect(metrics.netCacheSavingsUsd).toBeCloseTo(-0.24);
        expect(computePromptCacheMetrics({ ...writes, createdAt: '2026-10-06' }).actualTotalCostUsd).toBeNull();
        expect(computePromptCacheMetrics({ ...writes, cacheCreation5mTokens: 40_000 })).toMatchObject({
            writeTtlAttribution: 'exact_split', actualTotalCostUsd: 0.72,
        });
    });
});

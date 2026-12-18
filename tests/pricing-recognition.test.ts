import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseGMEntry } from '../src/gm/parser';
import { buildSummaryFromConversations, normalizeGMSummary } from '../src/gm/summary';
import { buildMonitorTabsPayload } from '../src/webview-document';
import { collectPricingInputOverrides } from '../src/client/pricing-overrides';
import { applyModelCatalogSync, clearLiveModelSyncProvenance, updateModelDisplayNames, updateModelSpec } from '../src/models';
import { buildPricingTabContent, computeCacheVsUncachedSummary } from '../src/pricing-panel';
import {
    calculateCosts, calculateLedgerModelCosts, cacheWriteRates, hasUnavailableCacheWrites, selectPricingModel,
    calculateUsageCosts, costFromTokens, createBatchPricingLookup, DEFAULT_PRICING, findPricing, findPricingForDate, findPricingWithCustom,
    type ModelPricing, PricingStore, resolveModelPoolWeight, resolvePricingDetail,
} from '../src/pricing-store';
import { resolveRequestRowCost } from '../src/webview-requests-tab';

afterEach(() => {
    vi.useRealTimers();
    clearLiveModelSyncProvenance();
});

const custom: ModelPricing = { input: 17, output: 31, thinking: 23, cacheRead: 0.0125, cacheWrite: 0 };
const helium = [
    ['556', 'high', 'High'], ['557', 'medium', 'Medium'], ['558', 'low', 'Low'],
    ['559', 'xhigh', 'XHigh'], ['561', 'tiered-high', 'Tiered High'], ['562', 'tiered-xhigh', 'Tiered XHigh'],
] as const;

describe('Pricing for exact host model identities', () => {
    it.each(helium)('keeps the M%s override separate from other efforts and worker routes', (number, suffix, label) => {
        const id = 'MODEL_PLACEHOLDER_M' + number;
        const key = 'gemini-helium-' + suffix;
        const overrides = { 'gemini-helium': DEFAULT_PRICING['gemini-4-neon'], [key]: custom };
        for (const alias of [id, key, key.replaceAll('-', '_').toUpperCase(), 'Gemini Helium (' + label + ')']) {
            expect(findPricingForDate(alias, overrides, ''), alias).toBe(custom);
            expect(resolvePricingDetail(alias, overrides, { orchestratorPricingMode: 'strict' }).provenance).toBe('custom');
        }
        expect(findPricingWithCustom('gemini-helium', overrides)).not.toBe(custom);
        for (const [other] of helium) {
            if (other !== number) {
                expect(findPricingWithCustom('MODEL_PLACEHOLDER_M' + other, overrides)).not.toBe(custom);
            }
        }
        expect(resolveModelPoolWeight(id).weight).toBeNull();
    });

    it('retains dated rates for old and renamed picker labels, including localized efforts', () => {
        for (const [family, id, tiers] of [['Carbon', '427', 3], ['Neon', '532', 4], ['Hydrogen', '525', 4]] as const) {
            const key = 'gemini-4-' + family.toLowerCase();
            const short = 'Gemini ' + family;
            const long = 'Gemini 4 ' + family;
            const labels = ['High', 'Medium', 'Low', 'XHigh'].slice(0, tiers);
            const configs = labels.map((tier, index) => ({
                model: 'MODEL_PLACEHOLDER_M' + (family === 'Carbon' && index ? 436 + index : Number(id) + index),
                label: short + ' (' + tier + ')', supportsImages: true, allowedTiers: [],
                mimeTypeCount: 0, supportedMimeTypes: [], isRecommended: false,
            }));
            try {
                updateModelDisplayNames(configs, { authoritative: true });
                for (const at of ['2026-11-30', '2026-12-01']) {
                    const rate = findPricingForDate(key, {}, at);
                    expect(rate).not.toBeNull();
                    for (const alias of [short, long, short + '（高）', ...configs.flatMap(c => [c.model, c.label])]) {
                        expect(findPricingForDate(alias, {}, at), alias).toBe(rate);
                    }
                }
                expect(findPricingWithCustom(short + ' (High)', { [long + ' (高)']: custom })).toBe(custom);
            } finally {
                updateModelDisplayNames([], { authoritative: true });
            }
        }
    });

    it('keeps worker labels distinct from direct families and preserves strict mode', () => {
        const family = { 'gemini-helium': custom };
        for (const name of ['gemini-flash-worker-agy', 'MODEL_PLACEHOLDER_M669', 'Gemini Helium (Orchestrator)']) {
            expect(resolvePricingDetail(name, family, { orchestratorPricingMode: 'strict' }).pricing).toBeNull();
            expect(resolvePricingDetail(name, family, { orchestratorPricingMode: 'mapped' }).provenance).toBe('mapped_base');
            expect(findPricingWithCustom(name, { 'gemini-flash-worker-agy': custom }, DEFAULT_PRICING, 'strict')).toBe(custom);
        }
    });

    it.each([
        'gemini-helium-high-extra', 'gemini-helium-high-v2', 'gemini-helium-tiered-low', 'gemini-helium-latest',
        'gemini-4-helium', 'gemini-helium-image', 'gemini-helium-preview', 'gemini-helium-20261218',
        'gemini-helium-sonar', 'gemini-helium-orchestrator', 'gemini-helium-max', 'gemini-helium-xhighest',
        'Gemini Helium (High', 'Gemini Helium (High / 低)', 'Gemini Helium (M556)', 'Gemini Helium (High) test',
        'Gemini Carbon (XHigh)', 'Gemini Neon (Maximum)', 'Gemini Hydrogen (Sonar)', 'MODEL_PLACEHOLDER_M5560',
        'claude-sonnet-5-5-high-extra', 'gemini-3.8-flash-low-image', 'constructor', '__proto__',
    ])('rejects %s even with a family override, allowing intentional exact custom prices', name => {
        const overrides = { 'gemini-helium': custom, 'gemini-4-neon': custom, 'gemini-4-carbon': custom };
        expect(findPricing(name)).toBeNull();
        expect(findPricingWithCustom(name, overrides)).toBeNull();
        expect(findPricingWithCustom(name, { [name]: custom })).toBe(custom);
    });

    it('rechecks a changed catalog, including conflicting providers and images, within a batch', () => {
        const id = 'MODEL_PLACEHOLDER_M9750';
        const lookup = createBatchPricingLookup();
        const at = '2026-11-30';
        expect(lookup(id, at)).toBeNull();
        updateModelSpec(id, { modelId: 'gemini-4-carbon-high', apiProvider: 'GOOGLE_GEMINI', displayName: 'Renamed model' });
        expect(lookup(id, at)).toBe(findPricingForDate('gemini-4-carbon', {}, at));
        updateModelSpec(id, { apiProvider: 'ANTHROPIC_VERTEX' });
        expect(lookup(id, at)).toBeNull();
        updateModelSpec(id, { apiProvider: 'GOOGLE_GEMINI', isImageGeneration: true });
        expect(lookup(id, at)).toBeNull();
        updateModelSpec(id, { isImageGeneration: false, modelId: 'unverified-sku', displayName: 'Gemini Helium (High)' });
        expect(lookup(id, at)).toBeNull();
        expect(findPricingWithCustom(id, { 'gemini-helium-high': custom })).toBeNull();
        updateModelSpec(id, { displayName: 'Claude Opus 5.5 (High)' });
        expect(lookup(id, at)).toBeNull();
    });
});

describe('Custom pricing on live catalog discovery', () => {
    it('edits an unknown model before its first call without persisting defaults or inventing a price', async () => {
        const model = 'MODEL_PLACEHOLDER_M9751';
        const slug = 'gemini-future-high';
        const store = new PricingStore();
        applyModelCatalogSync({ models: { [slug]: {
            model, displayName: 'New <model>', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI',
            maxTokens: 1000, maxOutputTokens: 100, thinkingLevel: 3, supportsThinking: true,
        } } }, { isInLivePicker: id => id === model });
        const html = buildPricingTabContent(null, store);
        expect(html).toContain('New &lt;model&gt;');
        expect(html).toContain('Price unavailable');
        expect(resolvePricingDetail(model)).toMatchObject({ pricing: null, provenance: 'unpriced' });
        const fields = [...html.matchAll(/<input [^>]*data-model="gemini-future-high"[^>]*>/g)].map(([input]) => {
            const attrs = new Map([...input.matchAll(/([\w-]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));
            return { value: attrs.get('value')!, getAttribute: (key: string) => attrs.get(key) ?? null };
        });
        expect(fields.map(field => field.value)).toEqual(['', '', '', '']);
        expect(collectPricingInputOverrides(fields)).toEqual({});
        fields[0].value = '1';
        expect(() => collectPricingInputOverrides(fields)).toThrow('INVALID_PRICING');
        for (const field of fields) { field.value = String(custom[field.getAttribute('data-field') as keyof ModelPricing]); }
        await store.setAll(collectPricingInputOverrides(fields));
        expect(resolvePricingDetail(model, store.getCustom())).toMatchObject({ pricing: custom, provenance: 'custom' });
        expect(buildPricingTabContent(null, store).match(/data-model="gemini-future-high"/g)).toHaveLength(4);
        fields[0].value = '-1';
        expect(() => collectPricingInputOverrides(fields)).toThrow('INVALID_PRICING');
        await store.reset();
        expect(resolvePricingDetail(slug, store.getCustom()).pricing).toBeNull();
    });
});

const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, thinkingTokens: 250_000, cacheReadTokens: 1_000_000 };
const heliumRate = { input: 1.5, output: 7.5, thinking: 7.5, cacheRead: 0.075, cacheWrite: 0 };

describe('Gemini Helium standard API pricing', () => {
    it.each(helium)('prices M%s and its aliases independently of Hydrogen', (number, suffix, label) => {
        for (const alias of [
            'MODEL_PLACEHOLDER_M' + number, 'gemini-helium-' + suffix, 'Gemini Helium (' + label + ')',
            'Gemini Helium (' + label + ') (M' + number + ')',
        ]) {
            expect(resolvePricingDetail(alias, {}, { at: '2026-12-18', orchestratorPricingMode: 'strict' }), alias)
                .toMatchObject({ pricing: heliumRate, provenance: 'official' });
            expect(findPricingForDate(alias, {}, '2027-01-12'), alias).toEqual(heliumRate);
            expect(findPricingForDate(alias, {}, '2026-12-17'), alias).toBeNull();
        }
    });

    it('charges thinking once, uses USD per million, and refuses unverified dates', () => {
        for (const name of ['gemini-helium', 'Gemini Helium', 'GEMINI_HELIUM', 'Gemini Helium (超高)', 'Gemini Helium（高）']) {
            expect(findPricing(name), name).toEqual(heliumRate);
            expect(findPricing(name)).not.toBe(DEFAULT_PRICING['gemini-4-hydrogen']);
            expect(costFromTokens(usage, findPricing(name)!)).toBeCloseTo(9.075, 10);
            expect(findPricingForDate(name, {}, '2026-12-18T10:59:59+11:00')).toBeNull();
            expect(findPricingForDate(name, {}, '2026-12-18T11:00:00+11:00')).toEqual(heliumRate);
            for (const at of ['', '2026-12-32', '2026-12-01']) {
                expect(findPricingForDate(name, {}, at)).toBeNull();
                expect(findPricingForDate(name, { 'gemini-helium': custom }, at)).toBe(custom);
            }
        }
        const model = 'gemini-helium';
        const partial = calculateUsageCosts(model, usage, {}, {
            calls: [{ model, ...usage, inputTokens: 0, createdAt: '2026-12-18' }],
        });
        expect(partial.totalCost).toBeCloseTo(7.575, 10);
        expect(partial.pricing).toBeNull();
        expect(calculateUsageCosts(model, usage, {}, { at: '2026-12-17', frozenCost: 42 }))
            .toMatchObject({ totalCost: 42, pricing: null, costBreakdownUnavailable: true });
        const historical = { at: '2026-12-18', calls: [{ model, ...usage, createdAt: '2026-12-17T23:30:00Z' }] };
        expect(calculateUsageCosts(model, usage, {}, historical)).toMatchObject({ totalCost: 0, pricing: null });
        expect(calculateUsageCosts(model, usage, { [model]: custom }, historical).totalCost).toBe(costFromTokens(usage, custom));
    });

    it('renders verified units, source links and an editable family without creating custom overrides', () => {
        const html = buildPricingTabContent(null, new PricingStore());
        expect(html).toContain('https://aistudio.google.com/docs/pricing#gemini-helium');
        expect(html).toContain('https://aistudio.google.com/docs/caching#gemini-4-caching-pricing-changes');
        expect(html).toContain('2026-12-18');
        expect(html).toContain('2027-01-12');
        expect(html).toContain('Gemini Helium 标准 API 参考价');
        expect(html).toContain('USD per 1M tokens');
        expect(html).toContain('1.25×');
        expect(html.match(/data-model="gemini-helium"/g)).toHaveLength(4);
        expect(html).toContain('data-model="gemini-helium" data-field="cacheRead" data-original-value="0.075" data-was-custom="0"');
    });

    it.each(['opus', 'sonnet'])('matches only the observed Claude %s Vertex default family', family => {
        const key = 'claude-' + family + '-5-5';
        expect(findPricing(key + '@default')).toBe(DEFAULT_PRICING[key]);
        expect(findPricingWithCustom(key + '@default', { [key + '-high']: custom })).toBe(DEFAULT_PRICING[key]);
        expect(findPricing(key + '@default-new')).toBeNull();
    });
});

describe('Gemini 4 paid cache write schedule', () => {
    const before = '2027-01-12T10:59:59.999+11:00';
    const start = '2027-01-12T11:00:00+11:00';
    it.each([
        ['gemini-4-neon', 3.75], ['Gemini Carbon (High)', 5], ['gemini-4-argon-low', 5],
        ['MODEL_PLACEHOLDER_M528', 1.875], ['gemini-4-hydrogen-tiered-high', 1.875],
        ['MODEL_PLACEHOLDER_M537', 3.75], ['MODEL_PLACEHOLDER_M667', 5], ['MODEL_PLACEHOLDER_M681', 5],
        ['Gemini 4 Hydrogen (Orchestrator)', 1.875],
    ] as const)('preserves all other unit prices across the UTC boundary for %s', (model, write) => {
        const lookup = createBatchPricingLookup({}, 'mapped');
        const previous = lookup(model, before)!;
        expect(previous.cacheWrite).toBe(0);
        expect(previous.cacheWrite5m).toBeUndefined();
        const next = lookup(model, start)!;
        expect(next).toEqual({ ...previous, cacheWrite: write, cacheWrite5m: write });
        expect(next.cacheWrite1h).toBeUndefined();
        expect(lookup(model, '2027-01-11')).toBe(previous);
        expect(lookup(model, '2027-01-12')).toBe(next);
        expect(lookup(model, '')?.cacheWrite5m).toBeUndefined();
        expect(findPricingForDate(model, { [model]: custom }, start)).toBe(custom);
        expect(costFromTokens(usage, next)).toBe(costFromTokens(usage, previous));
    });

    it('switches the live defaults without restarting or mutating historical dates and custom prices', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(before));
        const store = new PricingStore();
        expect(store.getMerged()['gemini-4-neon'].cacheWrite).toBe(0);
        vi.setSystemTime(new Date(start));
        expect(store.getMerged()['gemini-4-neon'].cacheWrite5m).toBe(3.75);
        expect(findPricingForDate('gemini-4-carbon', {}, '2026-11-30')?.input).toBe(2);
        expect(findPricingForDate('gemini-4-carbon', {}, before)?.cacheWrite5m).toBeUndefined();
        expect(findPricingForDate('MODEL_PLACEHOLDER_M537', {}, start, DEFAULT_PRICING, 'strict')).toBeNull();
        expect(findPricingForDate('gemini-3.8-flash', {}, start)).toEqual(findPricingForDate('gemini-3.8-flash', {}, before));
        expect(findPricingForDate('gemini-helium', {}, start)).toEqual(heliumRate);
        expect(findPricingForDate('gemini-4-neon', { 'gemini-4-neon': custom }, start)).toBe(custom);
    });

    it('only applies the write rate to evidenced five-minute tokens and excludes unknown TTL', () => {
        const model = 'gemini-4-neon';
        const rate = findPricingForDate(model, {}, start)!;
        const row = { id: 'write', model, cacheCreationTokens: 1_000_000, tariff: {
            inUsd: rate.input, outUsd: rate.output, cacheWrite5mUsd: rate.cacheWrite5m, cacheWrite1hUsd: rate.cacheWrite1h,
        } };
        expect(resolveRequestRowCost(row).costWithCacheUsd).toBeNull();
        expect(resolveRequestRowCost({ ...row, uncachedInput: 1_000_000 }).costWithCacheUsd).toBe(3);
        expect(resolveRequestRowCost({ ...row, cacheCreation5mTokens: 400_000 }).costWithCacheUsd).toBe(1.5);
        expect(resolveRequestRowCost({ ...row, cacheCreation1hTokens: 400_000 }).costWithCacheUsd).toBeNull();
    });

    it('maps M669 from exact live catalog evidence without applying a global migration date', () => {
        const worker = 'MODEL_PLACEHOLDER_M669';
        const key = 'gemini-flash-worker-agy';
        const hydrogen = 'Gemini 4 Hydrogen (Orchestrator)';
        const heliumLabel = 'Gemini Helium (Orchestrator)';
        const sync = (displayName: string) => applyModelCatalogSync({ models: { [key]: {
            model: worker, displayName, apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', maxTokens: 1000, maxOutputTokens: 100,
        } } });
        const lookup = createBatchPricingLookup({}, 'mapped');
        const detail = (model: string, at: string) => resolvePricingDetail(model, {}, { at, orchestratorPricingMode: 'mapped' });
        sync(hydrogen);
        expect(lookup(worker, start)?.cacheWrite5m).toBe(1.875);
        sync(heliumLabel);
        expect(lookup(worker, start)).toEqual(heliumRate);
        expect(lookup(key, start)).toEqual(heliumRate);
        expect(detail(worker, start)).toMatchObject({ mappedBaseLabel: 'Gemini Helium', provenance: 'mapped_base' });
        expect(detail(worker, '2026-12-17').mappedBaseLabel).toBe('Gemini 4 Hydrogen');
        expect(detail(hydrogen, start).pricing?.cacheWrite5m).toBe(1.875);
        expect(calculateUsageCosts(hydrogen, usage, {}, {
            calls: [{ model: worker, createdAt: start, ...usage }],
        })).toMatchObject({ mappedBaseLabel: 'Gemini 4 Hydrogen', pricing: { cacheWrite5m: 1.875 } });
        expect(detail(heliumLabel, '2026-12-17').pricing).toBeNull();
        expect(calculateUsageCosts(worker, usage, {}, { at: '2026-12-17' }).mappedBaseLabel).toBe('Gemini 4 Hydrogen');
        expect(findPricingForDate(worker, { 'gemini-helium': custom }, start)).toEqual(heliumRate);
        expect(createBatchPricingLookup({}, 'strict')(worker, start)).toBeNull();
        expect(createBatchPricingLookup({ [key]: custom }, 'strict')(worker, start)).toBe(custom);
        sync(hydrogen);
        expect(lookup(worker, start)?.cacheWrite5m).toBe(1.875);
        expect(detail(heliumLabel, start).mappedBaseLabel).toBe('Gemini Helium');
    });
});

const beforeLaunch = '2026-12-17T23:59:59Z';
const postChange = '2027-01-12T00:00:00Z';
const beforeChange = '2027-01-11T23:59:59Z';
const worker = 'MODEL_PLACEHOLDER_M669';
const workerSku = 'gemini-flash-worker-agy';
const hydrogenWorker = 'Gemini 4 Hydrogen (Orchestrator)';
const heliumWorker = 'Gemini Helium (Orchestrator)';
const neon = 'gemini-4-neon-high';
const million = 1_000_000;
const inputOnly = { inputTokens: million, outputTokens: 0, cacheReadTokens: 0, thinkingTokens: 0 };
const writes = { ...inputOnly, inputTokens: 0, cacheCreationTokens: million, cacheCreation5mTokens: million };

function liveRow(model: string, displayName: string) {
    return { model, displayName, apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', maxTokens: 100_000, maxOutputTokens: 10_000 };
}

function reviewedCall(model: string, responseModel: string, createdAt: string, tokens = inputOnly) {
    return parseGMEntry({ executionId: createdAt, stepIndices: [1], chatModel: {
        model, responseModel, usage: tokens, chatStartMetadata: { createdAt },
    } });
}

function reviewedSummary(...calls: ReturnType<typeof parseGMEntry>[]) {
    return buildSummaryFromConversations([{ cascadeId: 'fixture', title: 'fixture', totalSteps: calls.length,
        calls, coveredSteps: calls.length, coverageRate: 1, checkpointSummaries: [] }], postChange)!;
}

describe('Pricing review regressions', () => {
    it.each([
        ['Gemini 4 Neon (High)', neon],
        ['Gemini Neon (High)', neon],
        ['Gemini Helium (High)', 'gemini-helium-high'],
        ['Gemini Helium (Tiered High)', 'gemini-helium-tiered-high'],
        ['Gemini Helium (Tiered XHigh)', 'gemini-helium-tiered-xhigh'],
        ['Gemini 4 Hydrogen (Tiered High)', 'gemini-4-hydrogen-tiered-high'],
    ])('does not expand the saved %s price to unknown variants', (label, sku) => {
        for (const key of [label, sku]) {
            const table = { [key]: custom };
            expect(findPricingWithCustom(sku, table)).toBe(custom);
            expect(findPricingWithCustom(label + ' (Low)', table)).toBeNull();
            expect(findPricingWithCustom(label.replace('(', ''), table)).toBeNull();
            expect(findPricingWithCustom(label.replace(')', ''), table)).toBeNull();
            for (const suffix of ['-preview', '-latest', '-20261218', '-low', '-high', '-thinking']) {
                const variant = sku + suffix;
                expect(findPricingWithCustom(variant, table), variant).toBeNull();
                expect(selectPricingModel(variant, sku, table)).toBe(variant);
                expect(findPricingWithCustom(variant, { [variant]: custom })).toBe(custom);
            }
        }
    });

    it('rejects mismatched live coordinator IDs, borrowed labels and nonstandard legacy variants', () => {
        const sku = 'gemini-pro-orchestrator-nova';
        applyModelCatalogSync({ models: { [sku]: liveRow('MODEL_PLACEHOLDER_M537', 'Orchestrator (Nova)') } });
        for (const name of [sku, 'MODEL_PLACEHOLDER_M537', 'Gemini 3.8 Flash (Batch)',
            'Claude Opus 5.5 (Batch)', 'Claude Opus 5.5 (High / 低)']) {
            expect(findPricingForDate(name, {}, postChange), name).toBeNull();
        }
    });

    it('keeps both worker eras after normalization and isolates their retained calls', () => {
        const old = { ...reviewedCall(worker, workerSku, beforeLaunch), modelDisplay: hydrogenWorker };
        const saved = reviewedSummary(old);
        applyModelCatalogSync({ models: { [workerSku]: liveRow(worker, heliumWorker) } });
        expect(findPricingForDate(worker, {}, beforeLaunch)?.input).toBe(1.5);
        const recovered = calculateCosts(normalizeGMSummary(saved), {});
        expect(recovered.grandTotal).toBe(1.5);
        expect(recovered.rows[0].mappedBaseLabel).toBe('Gemini 4 Hydrogen');
        const synthesized = reviewedSummary(reviewedCall(worker, workerSku, beforeLaunch));
        expect(calculateCosts(synthesized, {}).grandTotal).toBe(1.5);
        const recent = { ...reviewedCall(worker, workerSku, postChange), modelDisplay: heliumWorker };
        const mixed = reviewedSummary(old, recent);
        const result = calculateCosts(mixed, {});
        expect(result.grandTotal).toBe(3);
        expect(result.rows.map(row => row.totalCost)).toEqual([1.5, 1.5]);
        expect(result.rows.map(row => row.mappedBaseLabel).sort()).toEqual(['Gemini 4 Hydrogen', 'Gemini Helium']);
        expect(calculateCosts(mixed, {}, 'strict').grandTotal).toBe(0);
        expect(calculateCosts(mixed, { [worker]: custom }, 'strict').grandTotal).toBe(34);
        const recordedCalls = [hydrogenWorker, heliumWorker].map((modelKey, i) => ({
            ...inputOnly, modelKey, modelId: worker, callId: String(i), createdAt: i ? postChange : beforeLaunch,
            createdAtMs: 0, cacheCreationTokens: 0, credits: 0, estimatedCost: 0,
        }));
        for (const call of recordedCalls) {
            expect(calculateLedgerModelCosts(call.modelKey, { ...call, calls: 1 }, { recordedCalls }, {}).totalCost).toBe(1.5);
        }
    });

    it('charges classified writes exactly once in the GM summary, cost rows and dated ledger', () => {
        const calls = [beforeChange, postChange].map(at => reviewedCall('MODEL_PLACEHOLDER_M532', neon, at, writes));
        const summary = reviewedSummary(...calls);
        const result = calculateCosts(summary, {});
        expect(result.grandTotal).toBe(3.75);
        expect(result.rows[0]).toMatchObject({ cacheWriteTokens: 2 * million, cacheWriteCost: 3.75, inputCost: 0, cacheCost: 0 });
        const recordedCalls = calls.map((call, index) => ({
            ...writes, modelId: call.model, modelKey: neon, callId: String(index),
            createdAtMs: 0, createdAt: call.createdAt, credits: 0, estimatedCost: 0,
        }));
        const stats = { ...writes, calls: 2, cacheCreationTokens: 2 * million, cacheCreation5mTokens: 2 * million,
            credits: 0, estimatedCost: 0 };
        expect(calculateLedgerModelCosts(neon, stats, { recordedCalls }, {}, postChange).totalCost).toBe(3.75);
        expect(calculateLedgerModelCosts(neon, stats, { recordedCalls: [] }, {}, postChange).totalCost).toBe(7.5);
        expect(calculateLedgerModelCosts(neon, stats, { recordedCalls }, { [neon]: { ...custom, cacheWrite: 12 } }).totalCost).toBe(24);
        expect(calculateUsageCosts(neon, { ...writes, cacheCreation5mTokens: undefined }, {}, { calls: [calls[1]] }).totalCost).toBe(3.75);
        expect(calculateUsageCosts(neon, writes, {}, { at: postChange, calls: [{ ...writes, model: 'invalid', createdAt: postChange }] }))
            .toMatchObject({ pricing: null, totalCost: 0 });
        expect(buildPricingTabContent(summary, new PricingStore())).toContain('$3.75');
        expect(buildPricingTabContent(summary, new PricingStore())).toContain('Cache write');
        expect(computeCacheVsUncachedSummary(result.rows)).toMatchObject({ costWithCacheUsd: 3.75, costWithoutCacheUsd: 6 });
    });

    it('keeps the full-input comparison at each dated rate across both Carbon changes', () => {
        const calls = ['2026-11-30', '2026-12-01', postChange].map(at =>
            reviewedCall('MODEL_PLACEHOLDER_M427', 'gemini-4-carbon-high', at, writes));
        const result = calculateCosts(reviewedSummary(...calls), {});
        expect(result.grandTotal).toBe(5);
        expect(computeCacheVsUncachedSummary(result.rows)).toMatchObject({
            costWithCacheUsd: 5, costWithoutCacheUsd: 10, savedUsd: 5,
        });
    });

    it('keeps unknown lifetimes out of estimates and rejects missing tariffs including pre-effective dates', () => {
        const price = findPricingForDate(neon, {}, postChange)!;
        expect(hasUnavailableCacheWrites(writes, price)).toBe(false);
        expect(hasUnavailableCacheWrites(writes, findPricingForDate(neon, {}, ''))).toBe(true);
        expect(hasUnavailableCacheWrites(writes, findPricingForDate(neon, {}, beforeChange))).toBe(false);
        expect(hasUnavailableCacheWrites(writes, findPricingForDate('claude-opus-5-5', {}, '2026-10-06'))).toBe(true);
        expect(cacheWriteRates(findPricingForDate('gemini-helium', {}, postChange)!).cacheWrite5m).toBe(0);
        const both = { ...inputOnly, cacheCreationTokens: 5 * million, cacheCreation5mTokens: million, cacheCreation1hTokens: million };
        expect(hasUnavailableCacheWrites(both, price)).toBe(true);
        expect(calculateUsageCosts(neon, both, {}, { at: postChange })).toMatchObject({ pricing: null, provenance: 'unpriced' });
        expect(calculateUsageCosts(neon, { ...writes, cacheCreation5mTokens: undefined }, {}, { at: postChange }).pricing).toBeNull();
        expect(costFromTokens({ ...inputOnly, cacheCreationTokens: million }, price)).toBe(3);
        expect(costFromTokens({ ...both, cacheCreation1hTokens: undefined }, price)).toBe(6.75);
        const override = { ...custom, cacheWrite: 8, cacheWrite5m: 10, cacheWrite1h: 12 };
        expect(costFromTokens(both, override)).toBe(39);
        expect(calculateUsageCosts(neon, both, { [neon]: override }).totalCost).toBe(39);
        expect(hasUnavailableCacheWrites({ cacheCreation5mTokens: -1 }, price)).toBe(true);
    });
});

describe('Masked pricing identities', () => {
    const id = 'MODEL_PLACEHOLDER_M9758';
    const label = 'Fixture user demo@example.test (High)';
    const slug = 'gemini-fixture-high';
    const unsafe = /demo@example|demo%40example|demo[-_]example|Fixture user|private@example|Users\/sensitive/i;
    function sync(key = slug) {
        applyModelCatalogSync({ models: { [key]: liveRow(id, label) } }, { isInLivePicker: model => model === id });
    }

    it('masks titles, tooltip metadata and input attributes while keeping a safe SKU editable', async () => {
        sync();
        const pricingStore = new PricingStore();
        const masked = buildMonitorTabsPayload({ pricingStore, privacyMasked: true }).pricing;
        expect(masked).not.toMatch(unsafe);
        expect(buildMonitorTabsPayload({ pricingStore }).pricing).not.toMatch(unsafe);
        expect(buildMonitorTabsPayload({ pricingStore, privacyMasked: false }).pricing).toContain(label);
        const fields = [...masked.matchAll(/<input [^>]*data-model="gemini-fixture-high"[^>]*>/g)].map(([input]) => {
            const attrs = new Map([...input.matchAll(/([\w-]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));
            return { value: String(custom[attrs.get('data-field') as keyof ModelPricing]),
                getAttribute: (key: string) => attrs.get(key) ?? null };
        });
        expect(fields).toHaveLength(4);
        await pricingStore.setAll(collectPricingInputOverrides(fields));
        expect(resolvePricingDetail(id, pricingStore.getCustom())).toMatchObject({ pricing: custom, provenance: 'custom' });
        const gmFullSummary = reviewedSummary(reviewedCall(id, slug, postChange));
        const billed = buildMonitorTabsPayload({ gmFullSummary, pricingStore, privacyMasked: true }).pricing;
        expect(billed).not.toMatch(unsafe);
        expect(billed).toContain('data-was-custom="1"');
        expect(billed).toContain('$17.00');
    });

    it('uses a safe placeholder for private keys and masks labels after monthly identity resolution', async () => {
        const privateSku = 'private@example.test';
        sync(privateSku);
        const store = new PricingStore();
        await store.set(label, custom);
        const html = buildPricingTabContent(null, store, {
            year: 2027, month: 1, cycleCount: 1, earliestDate: '2027-01-01', grandTotal: 5,
            models: [id, label, privateSku, '/Users/sensitive/project'].map(name => ({
                name, totalCost: 1.25, inputTokens: 10, outputTokens: 0, thinkingTokens: 0, calls: 1, credits: 0,
            })),
        }, undefined, undefined, false, { privacyMasked: true });
        expect(html).not.toMatch(unsafe);
        expect(html).toContain('data-model="MODEL_PLACEHOLDER_M9758" data-field="input" data-original-value="17" data-was-custom="1"');
        expect(html.match(/data-model="MODEL_PLACEHOLDER_M9758"/g)).toHaveLength(4);
        expect(store.getCustom()).toEqual({ [label]: custom });
    });

    it('never overwrites an unresolved private override with its redacted label', async () => {
        const store = new PricingStore();
        await store.set(label, custom);
        const html = buildMonitorTabsPayload({ pricingStore: store, privacyMasked: true }).pricing;
        expect(html).not.toMatch(unsafe);
        expect(html).not.toContain('id="pricingSaveBtn"');
        expect(html).toContain('A saved model key is private');
        expect(store.getCustom()).toEqual({ [label]: custom });
    });
});

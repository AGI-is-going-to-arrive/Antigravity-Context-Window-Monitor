import { describe, expect, it, vi } from 'vitest';
import {
    getCatalogModelSpec, getModelSpecs, isImageGenerationModel, memoizeCatalogLookup,
    registerResponseModelAlias, resolveModelId, updateModelDisplayNames, updateModelSpec,
} from '../src/models';
import {
    calculateUsageCosts, createBatchPricingLookup, DEFAULT_PRICING, findPricing, findPricingForDate,
    findPricingWithCustom, getOrchestratorBaseMapping, type ModelPricing,
} from '../src/pricing-store';

describe('Repeated model and price lookups', () => {
    it('bounds entries including misses and bypasses oversized names', () => {
        const read = vi.fn((key: string) => key === 'missing' ? undefined : key);
        const lookup = memoizeCatalogLookup(read);
        expect(lookup('missing')).toBeUndefined();
        expect(lookup('missing')).toBeUndefined();
        expect(read).toHaveBeenCalledTimes(1);
        for (let i = 1; i <= 256; i++) { lookup(String(i)); }
        lookup('missing');
        expect(read).toHaveBeenCalledTimes(258);
        for (const length of [256, 257]) {
            const key = 'x'.repeat(length);
            lookup(key);
            lookup(key);
        }
        expect(read).toHaveBeenCalledTimes(261);
    });

    it('limits batch entries and total key length without evicting earlier rules', () => {
        const read = vi.fn((name: string) => name.length);
        const lookup = memoizeCatalogLookup(read, 'batch');
        const long = 'x'.repeat(256 * 256);
        expect(lookup(long)).toBe(long.length);
        lookup('overflow');
        lookup('overflow');
        lookup(long);
        expect(read).toHaveBeenCalledTimes(3);
        updateModelDisplayNames([], { authoritative: true });
        read.mockClear();
        for (let i = 0; i <= 256; i++) { lookup(String(i)); }
        lookup('256');
        lookup('0');
        expect(read).toHaveBeenCalledTimes(258);
    });

    it('rechecks catalog fallback and image classification for nonempty custom tables', () => {
        const id = 'MODEL_PLACEHOLDER_M532';
        const original = getCatalogModelSpec(id)!;
        const custom = { 'gemini-4-neon': { ...DEFAULT_PRICING['gemini-4-neon'], input: 71 } };
        const query = () => findPricingWithCustom(id, custom, null);
        try {
            updateModelDisplayNames([{ model: id, label: 'Other account name', supportsImages: false,
                allowedTiers: [], mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [] }], { authoritative: true });
            expect(query()).toBe(custom['gemini-4-neon']);
            expect(query()).toBe(custom['gemini-4-neon']);
            updateModelSpec(id, { modelId: 'gemini-4-hydrogen-high' });
            expect(query()).toBeNull();
            updateModelSpec(id, { modelId: original.modelId, isImageGeneration: true });
            expect(isImageGenerationModel(id)).toBe(true);
            expect(query()).toBeNull();
            updateModelSpec(id, { isImageGeneration: false });
            expect(isImageGenerationModel(id)).toBe(false);
            expect(query()).toBe(custom['gemini-4-neon']);
        } finally {
            updateModelDisplayNames([], { authoritative: true });
            updateModelSpec(id, { ...original, isImageGeneration: original.isImageGeneration });
            getModelSpecs();
        }
    });

    it('invalidates positive and negative results on a live catalog replacement', () => {
        const label = 'Renamed model';
        const batch = createBatchPricingLookup();
        const config = { label, supportsImages: false, allowedTiers: [], mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [] };
        expect(resolveModelId(label)).toBeUndefined();
        expect(findPricing(label)).toBeNull();
        expect(batch(label, '2026-11-30')).toBeNull();
        try {
            for (const [model, family] of [['MODEL_PLACEHOLDER_M532', 'gemini-4-neon'], ['MODEL_PLACEHOLDER_M525', 'gemini-4-hydrogen']]) {
                updateModelDisplayNames([{ ...config, model }], { authoritative: true });
                expect(resolveModelId(label)).toBe(model);
                expect(findPricing(label)).toEqual(findPricing(family));
                expect(batch(label, '2026-11-30')).toBe(DEFAULT_PRICING[family]);
            }
        } finally {
            updateModelDisplayNames([], { authoritative: true });
            getModelSpecs();
        }
        expect(findPricing(label)).toBeNull();
        expect(batch(label, '2026-11-30')).toBeNull();
    });

    it('rechecks image-only aliases when the catalog refreshes display names', () => {
        const label = 'gemini-3.7-flash-latest';
        const model = 'MODEL_PLACEHOLDER_M21';
        updateModelDisplayNames([{ model, label, supportsImages: true, allowedTiers: [],
            mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [] }], { authoritative: true });
        getModelSpecs();
        updateModelDisplayNames([], { authoritative: true });
        expect(findPricing(label)).toBeNull();
        getModelSpecs();
        expect(findPricing(label)).toEqual(findPricing('gemini-3.7-flash'));
    });

    it('respects a change in the set of built-in keys', () => {
        const name = 'added-family';
        expect(findPricing(name)).toBeNull();
        try {
            DEFAULT_PRICING[name] = DEFAULT_PRICING['gemini-4-neon'];
            expect(findPricing(name)).toBe(DEFAULT_PRICING[name]);
        } finally {
            delete DEFAULT_PRICING[name];
        }
        expect(findPricing(name)).toBeNull();
    });

    it('recognizes a previously unseen alias and a newly synced spec', () => {
        const response = 'learned-catalog-response';
        const id = 'MODEL_PLACEHOLDER_M9898';
        expect(resolveModelId(id)).toBeUndefined();
        expect(findPricing(response)).toBeNull();
        updateModelSpec(id, { displayName: 'Gemini 4 Neon (High)' });
        expect(resolveModelId(id)).toBe(id);
        registerResponseModelAlias(response, id);
        expect(resolveModelId(response)).toBe(id);
        expect(findPricing(response)).toEqual(findPricing('gemini-4-neon'));
    });

    it('keeps mode, wall-clock rate changes and historical usage time independent', () => {
        const id = 'MODEL_PLACEHOLDER_M667';
        vi.useFakeTimers();
        try {
            vi.setSystemTime(new Date('2026-11-30'));
            expect(findPricing(id, undefined, 'mapped')?.input).toBe(2);
            expect(findPricing(id, undefined, 'strict')).toBeNull();
            vi.setSystemTime(new Date('2026-12-01'));
            expect(findPricing(id, undefined, 'mapped')?.input).toBe(4);
            expect(findPricingForDate(id, {}, '2026-11-30', undefined, 'mapped')?.input).toBe(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it('reads the live Orchestrator mapping only after a strict lookup misses', () => {
        const id = 'MODEL_PLACEHOLDER_M667';
        const mapping = getOrchestratorBaseMapping(id)!;
        const original = mapping.baseKey;
        const mapped = () => findPricing(id, undefined, 'mapped');
        const batch = createBatchPricingLookup({}, 'mapped');
        expect(batch(id, '2026-11-30')?.input).toBe(2);
        expect(mapped()).toBe(DEFAULT_PRICING[original]);
        try {
            mapping.baseKey = 'gemini-4-neon';
            const rate = DEFAULT_PRICING[mapping.baseKey];
            expect(mapped()).toBe(rate);
            expect(batch(id, '2026-11-30')).toBe(rate);
            expect(findPricing(id, undefined, 'strict')).toBeNull();
            expect(findPricing('gemini-pro-orchestrator-unknown', undefined, 'mapped')).toBeNull();
            const exact = { ...rate, input: 91 };
            expect(findPricing(id, { [id]: exact, [mapping.baseKey]: rate }, 'mapped')).toBe(exact);
            expect(findPricing(id, {}, 'mapped')).toBeNull();
        } finally {
            mapping.baseKey = original;
        }
        expect(mapped()).toBe(DEFAULT_PRICING[original]);
        expect(batch(id, '2026-12-01')?.input).toBe(4);
    });

    it('preserves calendar, offset, invalid-date and frozen total fallbacks without calls', () => {
        const id = 'MODEL_PLACEHOLDER_M667';
        const tokens = { inputTokens: 1_000_000, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0 };
        const cost = (at: string, frozenCost?: number) =>
            calculateUsageCosts(id, tokens, {}, { at, frozenCost, orchestratorPricingMode: 'mapped' });
        expect(cost('2026-12-01').totalCost).toBe(4);
        expect(cost('2026-12-01T00:10:00+01:00').totalCost).toBe(2);
        expect(cost('2026-11-31')).toMatchObject({ pricing: null, provenance: 'unpriced' });
        expect(cost('', 13)).toMatchObject({ totalCost: 13, costBreakdownUnavailable: true });
        expect(calculateUsageCosts(id, tokens, {}, { frozenCost: 13, orchestratorPricingMode: 'strict' }))
            .toMatchObject({ totalCost: 0, pricing: null, provenance: 'unpriced' });
        const custom = { [id]: { ...DEFAULT_PRICING['gemini-4-neon'], input: 71 } };
        expect(calculateUsageCosts(id, tokens, custom, { at: '', frozenCost: 13, orchestratorPricingMode: 'strict' }))
            .toMatchObject({ totalCost: 71, provenance: 'custom' });
    });

    it('keeps normalized custom matches live across replacement, reordering and removal', () => {
        const name = 'gemini-3.7-flash-latest';
        const rate = DEFAULT_PRICING['gemini-3.7-flash'];
        const custom: Record<string, ModelPricing> = {
            'Gemini 3.7 Flash': { ...rate, input: 71 }, 'gemini-3-7-flash': { ...rate, input: 72 },
        };
        const query = () => findPricingWithCustom(name, custom);
        expect(query()?.input).toBe(71);
        custom['Gemini 3.7 Flash'] = { ...rate, input: 73 };
        expect(query()?.input).toBe(73);
        delete custom['Gemini 3.7 Flash'];
        custom['Gemini 3.7 Flash'] = { ...rate, input: 74 };
        expect(query()?.input).toBe(72);
        delete custom['gemini-3-7-flash'];
        expect(query()?.input).toBe(74);
        delete custom['Gemini 3.7 Flash'];
        expect(query()).toBe(rate);
    });

    it('observes custom prices added, changed and removed in place', () => {
        const custom: Record<string, ModelPricing> = {};
        const name = 'gemini-4-neon-high';
        const original = findPricingWithCustom(name, custom)!;
        custom[name] = { ...original, input: 91 };
        expect(findPricingWithCustom(name, custom)?.input).toBe(91);
        custom[name].input = 92;
        expect(findPricingForDate(name, custom, '2026-12-01')?.input).toBe(92);
        delete custom[name];
        expect(findPricingWithCustom(name, custom)).toEqual(original);
    });
});

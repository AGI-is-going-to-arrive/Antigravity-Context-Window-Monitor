import { describe, expect, it, vi } from 'vitest';
import {
    getModelSpecs, registerResponseModelAlias, resolveModelId, updateModelDisplayNames, updateModelSpec,
} from '../src/models';
import { DEFAULT_PRICING, findPricing, findPricingForDate, findPricingWithCustom, getOrchestratorBaseMapping, type ModelPricing } from '../src/pricing-store';

describe('Repeated model and price lookups', () => {
    it('invalidates positive and negative results on a live catalog replacement', () => {
        const label = 'Renamed model';
        const config = { label, supportsImages: false, allowedTiers: [], mimeTypeCount: 0, isRecommended: false, supportedMimeTypes: [] };
        expect(resolveModelId(label)).toBeUndefined();
        expect(findPricing(label)).toBeNull();
        try {
            for (const [model, family] of [['MODEL_PLACEHOLDER_M532', 'gemini-4-neon'], ['MODEL_PLACEHOLDER_M525', 'gemini-4-hydrogen']]) {
                updateModelDisplayNames([{ ...config, model }], { authoritative: true });
                expect(resolveModelId(label)).toBe(model);
                expect(findPricing(label)).toEqual(findPricing(family));
            }
        } finally {
            updateModelDisplayNames([], { authoritative: true });
        }
        expect(findPricing(label)).toBeNull();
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
        expect(mapped()).toBe(DEFAULT_PRICING[original]);
        try {
            mapping.baseKey = 'gemini-4-neon';
            const rate = DEFAULT_PRICING[mapping.baseKey];
            expect(mapped()).toBe(rate);
            expect(findPricing(id, undefined, 'strict')).toBeNull();
            expect(findPricing('gemini-pro-orchestrator-unknown', undefined, 'mapped')).toBeNull();
            const exact = { ...rate, input: 91 };
            expect(findPricing(id, { [id]: exact, [mapping.baseKey]: rate }, 'mapped')).toBe(exact);
            expect(findPricing(id, {}, 'mapped')).toBeNull();
        } finally {
            mapping.baseKey = original;
        }
        expect(mapped()).toBe(DEFAULT_PRICING[original]);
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

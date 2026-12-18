import { getCatalogModelSpec, getModelDisplayName, getModelEffortFamily, memoizeCatalogLookup, resolveModelId } from './models';
import { familyStem } from './core/model-effort';
import type { ModelPricing } from './pricing-store';

// Bundled reference data only. Neither host reports USD rates in its catalog.
// Launch: https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-helium/
export const HELIUM_STANDARD_API = {
    source: 'https://aistudio.google.com/docs/pricing#gemini-helium',
    launchDate: '2026-12-18',
    usdPerMillion: { input: 1.50, output: 7.50, thinking: 7.50, cacheRead: 0.075, cacheWrite: 0 } satisfies ModelPricing,
};

// Only exact catalog SKUs inherit a named family's API rate. A new effort,
// tool or worker requires separate review, even when its label looks familiar.
const efforts = ['low', 'medium', 'high'];
const fourEfforts = [...efforts, 'xhigh'];
const tieredEfforts = [...fourEfforts, 'tiered-high', 'tiered-xhigh'];
const families = [
    { key: 'gemini-helium', efforts: tieredEfforts },
    { key: 'gemini-4-neon', efforts: fourEfforts, label: 'gemini neon' },
    { key: 'gemini-4-hydrogen', efforts: tieredEfforts, label: 'gemini hydrogen' },
    { key: 'gemini-4-carbon', efforts, label: 'gemini carbon' },
    { key: 'gemini-4-argon', efforts },
];

const catalogKeys = new Map<string, string>();
const familyLabels = new Map<string, string>();
for (const { key, efforts, label } of families) {
    catalogKeys.set(key, key);
    for (const effort of efforts) { catalogKeys.set(`${key}-${effort}`, key); }
    familyLabels.set(key, key);
    if (label) { familyLabels.set(familyStem(label), key); }
}

/** A bare response family is shared across efforts. Never choose a concrete tier for it. */
export function namedPricingFamily(value: string): string | undefined {
    return familyLabels.get(familyStem(value));
}

// This is a rejection boundary only. Once exact matching has failed, even
// malformed versions of a known family must stay out of legacy suffix removal.
const protectedPrefixes = [...familyLabels.keys()].map(key => `${key}-`);
export function isNamedPricingKey(value: string): boolean {
    const stem = familyStem(value);
    return familyLabels.has(stem) || protectedPrefixes.some(prefix => stem.startsWith(prefix));
}

/** Account labels can change without a new SKU. Prefer the catalog to the
 * label, including when a new identifier borrows an old display name. */
export const catalogPricingFamily = memoizeCatalogLookup((value: string): string | undefined => {
    const id = resolveModelId(value);
    if (!id) {
        // The two Claude Vertex identifiers are shared across all efforts.
        const vertex = /^(claude-(?:opus|sonnet)-5-5)@default$/.exec(value.trim());
        return vertex?.[1] ?? namedPricingFamily(value);
    }
    const spec = getCatalogModelSpec(id);
    if (spec?.isImageGeneration || (spec?.apiProvider && spec.apiProvider !== 'GOOGLE_GEMINI')) {
        return undefined;
    }
    const tier = getModelEffortFamily(id);
    if (tier) {
        const sku = `${tier.stem}-${tier.effort}`;
        return !spec?.modelId || spec.modelId === sku ? catalogKeys.get(sku) : undefined;
    }
    if (spec?.modelId) { return familyLabels.has(spec.modelId) ? catalogKeys.get(spec.modelId) : undefined; }
    // Older, incomplete records sometimes retain only an exact known picker
    // label. Require that it independently identifies a registered SKU.
    const display = getModelDisplayName(id);
    const fallback = display && display !== id ? getCatalogModelSpec(display) : undefined;
    return fallback && !fallback.isImageGeneration && fallback.apiProvider === 'GOOGLE_GEMINI'
        ? catalogKeys.get(fallback.modelId) : undefined;
});

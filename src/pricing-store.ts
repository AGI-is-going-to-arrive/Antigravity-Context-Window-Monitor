// ─── Pricing Store ───────────────────────────────────────────────────────────
// Manages model pricing data: default built-in prices, user custom overrides
// persisted via globalState, lookup helpers, and cost calculation.
//
// Extracted from gm-panel.ts to enable the dedicated Pricing tab.

import type { GMSummary } from './gm-tracker';
import type { LedgerAccountBucket, LedgerModelStats } from './daily-ledger';
import {
    normalizeModelDisplayName, getModelBaseName, resolveModelId, getModelDisplayName, getCatalogModelSpec,
    getLiveOrchestratorWorkerFamily, getModelSpecs, isImageGenerationModel, memoizeCatalogLookup,
} from './models';
import { catalogPricingFamily, HELIUM_STANDARD_API, isNamedPricingKey, namedPricingFamily } from './pricing-families';
import { canonicalizeModelKey } from './core/model-catalog-sync';
import { familyStem } from './core/model-effort';

// ─── Types ───────────────────────────────────────────────────────────────────

export type OrchestratorPricingMode = 'mapped' | 'strict';
export type PricingProvenance = 'official' | 'mapped_base' | 'custom' | 'unpriced';

export interface OrchestratorBaseMapping {
    placeholderId: string;
    catalogId: string;
    baseKey: string;
    baseLabel: string;
    note: string;
}

export interface ResolvedPricingInfo {
    pricing: ModelPricing | null;
    provenance: PricingProvenance;
    /** Base model pricing key when provenance === 'mapped_base' (or when strict hides an available mapping). */
    mappedBaseKey?: string;
    /** Human-readable base model family label (e.g. 'Gemini 4 Neon'). */
    mappedBaseLabel?: string;
    /** True when the underlying built-in rate has a UTC scheduled cutover. */
    isScheduled?: boolean;
}

export interface ModelPricing {
    input: number;       // $ per 1M input tokens
    output: number;      // $ per 1M output tokens
    cacheRead: number;   // $ per 1M cache read tokens
    cacheWrite: number;  // Legacy 5-minute tariff in USD per 1M written tokens.
    /** The usage date does not establish even the legacy write tariff. */
    cacheWriteUnavailable?: true;
    /** Optional 5-minute ephemeral cache-write tariff ($ per 1M tokens, e.g. Claude 5.5 1.25x input effective 2026-10-07). */
    cacheWrite5m?: number;
    /** Optional 1-hour ephemeral cache-write tariff ($ per 1M tokens, e.g. Claude 5.5 2.0x input effective 2026-10-07). */
    cacheWrite1h?: number;
    thinking: number;    // $ per 1M thinking tokens
}

export interface CacheWriteUsage {
    cacheCreation5mTokens?: number | null;
    cacheCreation1hTokens?: number | null;
}

/** Only the 5-minute tier has a legacy rate. Zero is an evidenced rate. */
export function cacheWriteRates(pricing: ModelPricing): Pick<ModelPricing, 'cacheWrite5m' | 'cacheWrite1h'> {
    if (pricing.cacheWriteUnavailable) { return {}; }
    const rate = (value?: number) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
    return {
        cacheWrite5m: rate(pricing.cacheWrite5m ?? pricing.cacheWrite),
        cacheWrite1h: rate(pricing.cacheWrite1h),
    };
}

/** A total creation count alone cannot identify a lifetime. Check only the
 * explicitly measured splits, without extrapolating to residual tokens. */
export function hasUnavailableCacheWrites(usage: CacheWriteUsage, pricing: ModelPricing | null): boolean {
    const five = usage.cacheCreation5mTokens ?? 0;
    const hour = usage.cacheCreation1hTokens ?? 0;
    if (five === 0 && hour === 0) { return false; }
    if (!pricing || !Number.isSafeInteger(five) || !Number.isSafeInteger(hour) || five < 0 || hour < 0) { return true; }
    const rates = cacheWriteRates(pricing);
    return (five > 0 && rates.cacheWrite5m === undefined) || (hour > 0 && rates.cacheWrite1h === undefined);
}

export interface ModelCostRow {
    name: string;
    responseModel: string;
    inputCost: number;
    outputCost: number;      // cost of responseOutputTokens only (excludes thinking)
    cacheCost: number;
    thinkingCost: number;
    totalCost: number;
    inputTokens: number;
    outputTokens: number;    // responseOutputTokens (= totalOutputTokens - totalThinkingTokens)
    cacheTokens: number;
    cacheWriteTokens?: number;
    cacheWriteCost?: number;
    /** Same measured prompt tokens at each call's full input rate. */
    uncachedPromptCost?: number;
    thinkingTokens: number;
    pricing: ModelPricing | null;
    /** Rate provenance for transparent UI badging ('official' | 'mapped_base' | 'custom' | 'unpriced'). */
    provenance?: PricingProvenance;
    /** Mapped base family label when provenance === 'mapped_base'. */
    mappedBaseLabel?: string;
    /** A frozen total survives, but its historical per-token price split does not. */
    costBreakdownUnavailable?: boolean;
    /** Components use dated rates, so a single current-price multiplication is misleading. */
    usesHistoricalRates?: boolean;
}

// ─── Default Pricing Table (per 1M tokens, USD) ─────────────────────────────
// Source: https://platform.claude.com/docs/en/about-claude/pricing
//         https://aistudio.google.com/docs/pricing
//         https://aistudio.google.com/docs/pricing#gemini-nano-banana-3
//         https://cloud.google.com/vertex-ai/generative-ai/pricing
//         https://cloud.google.com/model-garden/partner-models/pricing
// Verified 2026-12-08:
//   - Gemini 4 Neon ($3/$15/$0.15/$0), Carbon & Argon ($4/$20/$0.20/$0 post-2026-12-01),
//     Hydrogen ($1.50/$7.50/$0.075/$0), Gemini 3.6 Flash bounded promo (2026-08-13..2026-12-31).
//   - Claude Opus 5.5 ($4/$20/$0.20 + dated 2026-10-07 cacheWrite5m $5.00 [1.25x] / cacheWrite1h $8.00 [2.0x])
//     & Claude Sonnet 5.5 ($2/$10/$0.10 + dated 2026-10-07 cacheWrite5m $2.50 [1.25x] / cacheWrite1h $4.00 [2.0x]).
//   - Nano Banana 3 (`MODEL_PLACEHOLDER_M470` / `gemini-nano-banana-3`, GA 2026-12-08,
//     https://aistudio.google.com/docs/pricing#gemini-nano-banana-3):
//     $1.50/1M input, $7.50/1M text & thinking output, $30.00/1M image output
//     ($0.0336 @ 1K [1,120 tok], $0.0504 @ 2K [1,680 tok], $0.113 @ 4K [3,780 tok], $0.3402 @ 8K [11,340 tok]).
//     Kept out of DEFAULT_PRICING (unpriced unless custom-overridden) because Antigravity
//     generate_image steps do not split image-output tokens from text/thinking output tokens.
// Thinking: = output price (Claude extended thinking / Gemini reasoning output)

export const PRICING_LAST_UPDATED = '2026-12-18';
const HELIUM_LAUNCH_DAY = Date.parse(HELIUM_STANDARD_API.launchDate);
export const GEMINI_4_WRITE_CHANGE = {
    effectiveDate: '2027-01-12',
    inputMultiplier: 1.25,
    source: 'https://aistudio.google.com/docs/caching#gemini-4-caching-pricing-changes',
};
const GEMINI_4_WRITE_START = Date.parse(GEMINI_4_WRITE_CHANGE.effectiveDate);

export const CLAUDE_55_CACHE_WRITE_EFFECTIVE_DATE = '2026-10-07';
export const CLAUDE_55_CACHE_WRITE_EFFECTIVE_MS = Date.parse('2026-10-07T00:00:00Z');

export type PricingDate = string | number | Date;

export interface UpcomingRateChange {
    /** Canonical pricing key (e.g. 'gemini-4-carbon'). */
    modelKey: string;
    /** Human-readable model family name. */
    familyLabel: string;
    /** Effective UTC date string 'YYYY-MM-DD'. */
    effectiveDate: string;
    /** Effective UTC timestamp in ms. */
    effectiveTimestampMs: number;
    /** Whole days remaining (ceil, >= 1 while upcoming). */
    daysRemaining: number;
    /** Current introductory rate. */
    currentPricing: ModelPricing;
    /** Post-cutover standard rate. */
    nextPricing: ModelPricing;
    /** Price multiplier (e.g. 2 for 2x). */
    multiplier: number;
}

// Keep rate objects stable for batch lookups and across UTC boundaries. The
// write rate is a tariff for measured writes, never a markup on all input.
const gemini4Rules = new Map<ModelPricing, PricingRule>();
function gemini4Schedule(standard: ModelPricing, intro?: { until: number; rate: ModelPricing }): () => ModelPricing {
    const write = standard.input * GEMINI_4_WRITE_CHANGE.inputMultiplier;
    const withWrites = { ...standard, cacheWrite: write, cacheWrite5m: write };
    const undated: ModelPricing = { ...standard, cacheWriteUnavailable: true };
    const rateAt = (time: number) => time >= GEMINI_4_WRITE_START ? withWrites
        : intro && time < intro.until ? intro.rate : standard;
    const rule: PricingRule = at => {
        const time = pricingTimestamp(at);
        // Undated usage can still use invariant input/output/read rates.
        // Never assign the new write tariff or choose an introductory era.
        return time === null ? (intro ? null : undated) : rateAt(time);
    };
    gemini4Rules.set(standard, rule);
    gemini4Rules.set(withWrites, rule);
    if (intro) { gemini4Rules.set(intro.rate, rule); }
    return () => rateAt(Date.now());
}

const currentNeon = gemini4Schedule({ input: 3, output: 15, cacheRead: 0.15, cacheWrite: 0, thinking: 15 });
const currentHydrogen = gemini4Schedule({ input: 1.50, output: 7.50, cacheRead: 0.075, cacheWrite: 0, thinking: 7.50 });
const CARBON_RATE_CHANGE = Date.parse('2026-12-01T00:00:00Z');
const CARBON_INTRO_PRICING: ModelPricing = { input: 2, output: 10, cacheRead: 0.10, cacheWrite: 0, thinking: 10 };
const CARBON_STANDARD_PRICING: ModelPricing = { input: 4, output: 20, cacheRead: 0.20, cacheWrite: 0, thinking: 20 };
const ARGON_RATE_CHANGE = Date.parse('2026-12-01T00:00:00Z');
const ARGON_INTRO_PRICING: ModelPricing = { input: 2, output: 10, cacheRead: 0.10, cacheWrite: 0, thinking: 10 };
const ARGON_STANDARD_PRICING: ModelPricing = { input: 4, output: 20, cacheRead: 0.20, cacheWrite: 0, thinking: 20 };
const currentCarbon = gemini4Schedule(CARBON_STANDARD_PRICING, { until: CARBON_RATE_CHANGE, rate: CARBON_INTRO_PRICING });
const currentArgon = gemini4Schedule(ARGON_STANDARD_PRICING, { until: ARGON_RATE_CHANGE, rate: ARGON_INTRO_PRICING });
const FLASH_RATE_CHANGE = Date.parse('2027-01-01T00:00:00Z');
const FLASH_INTRO_PRICING: ModelPricing = { input: 0.75, output: 3.75, cacheRead: 0.075, cacheWrite: 0.9375, thinking: 3.75 };
const FLASH_STANDARD_PRICING: ModelPricing = { input: 1.50, output: 7.50, cacheRead: 0.15, cacheWrite: 1.875, thinking: 7.50 };
const FLASH36_PROMO_START = Date.parse('2026-08-13T00:00:00Z');
const FLASH36_INTRO_PRICING: ModelPricing = { input: 0.75, output: 3.75, cacheRead: 0.075, cacheWrite: 0.9375, thinking: 3.75 };
const FLASH36_STANDARD_PRICING: ModelPricing = { input: 1.50, output: 7.50, cacheRead: 0.15, cacheWrite: 1.875, thinking: 7.50 };

/** Calendar-only archive keys keep their stored day; full timestamps use UTC. */
function pricingTimestamp(at: PricingDate): number | null {
    if (at instanceof Date) { return Number.isFinite(at.getTime()) ? at.getTime() : null; }
    if (typeof at === 'number') { return Number.isFinite(at) && Number.isFinite(new Date(at).getTime()) ? at : null; }
    if (!/^\d{4}-\d{2}-\d{2}(?:$|T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$)/i.test(at)) { return null; }
    const day = at.slice(0, 10);
    const dayTime = Date.parse(`${day}T00:00:00Z`);
    if (!Number.isFinite(dayTime) || new Date(dayTime).toISOString().slice(0, 10) !== day) { return null; }
    if (at.length === 10) { return dayTime; }
    const timestamp = Date.parse(at);
    return Number.isFinite(timestamp) ? timestamp : null;
}

export const DEFAULT_PRICING: Record<string, ModelPricing> = {
    // Standard API, not subscription credits. Keep a distinct rate object
    // even though Hydrogen and Helium currently have identical unit prices.
    'gemini-helium': HELIUM_STANDARD_API.usdPerMillion,
    // https://aistudio.google.com/docs/whats-new-gemini-4-neon & https://cloud.google.com/vertex-ai/generative-ai/pricing (2026-11-22).
    // Standard API reference, flat across full 1M context, all four efforts.
    get 'gemini-4-neon'() { return currentNeon(); },
    // https://aistudio.google.com/docs/pricing#gemini-4-hydrogen (2026-11-13, re-verified 2026-11-22).
    // Standard API reference, all four efforts, implicit caching.
    get 'gemini-4-hydrogen'() { return currentHydrogen(); },
    // Carbon has its own verified schedule, independent of Argon's equal rates.
    // https://aistudio.google.com/docs/pricing#gemini-4-carbon (2026-11-11, re-verified 2026-11-22).
    // Standard API reference; implicit cache reads only, no explicit cache writes.
    get 'gemini-4-carbon'() { return currentCarbon(); },
    // Google standard API reference, not Batch/Flex/Priority or subscription credits.
    // https://ai.google.dev/gemini-api/docs/pricing#gemini-4-argon (2026-10-31, re-verified 2026-11-22).
    get 'gemini-4-argon'() { return currentArgon(); },
    // ── Claude (platform.claude.com/docs/en/about-claude/pricing) ─────
    'claude-opus-4-6': { input: 5, output: 25, cacheRead: 0.50, cacheWrite: 6.25, thinking: 25 },
    'claude-sonnet-4-6': { input: 3, output: 15, cacheRead: 0.30, cacheWrite: 3.75, thinking: 15 },
    // https://platform.claude.com/docs/en/about-claude/pricing & Anthropic rate card PDF (2026-10-07, re-verified 2026-11-22), all effort tiers.
    'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.20, cacheWrite: 5, cacheWrite5m: 5, cacheWrite1h: 8, thinking: 20 },
    // https://platform.claude.com/docs/en/about-claude/pricing, https://www.anthropic.com/claude-sonnet-5-5,
    // Anthropic rate card PDF (2026-10-07), and https://cloud.google.com/model-garden/partner-models/pricing (verified 2026-11-22).
    // Cache read is 0.05× input ($0.10/1M), half of Sonnet 5's $0.20/1M.
    'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.10, cacheWrite: 2.50, cacheWrite5m: 2.50, cacheWrite1h: 4, thinking: 10 },
    // ── GPT-OSS (cloud.google.com/model-garden/partner-models/pricing) ─
    'gpt-oss-120b': { input: 0.09, output: 0.36, cacheRead: 0, cacheWrite: 0, thinking: 0.36 },
    // ── Gemini 3.x (cloud.google.com/vertex-ai/generative-ai/pricing) ─
    'gemini-3.1-pro': { input: 2, output: 12, cacheRead: 0.20, cacheWrite: 2.50, thinking: 12 },
    'gemini-3-flash': { input: 0.50, output: 3, cacheRead: 0.05, cacheWrite: 0.625, thinking: 3 },     // Gemini 3 Flash (M133=gemini-3-flash-b)
    // ── Gemini 3.5 Flash (ai.google.dev/gemini-api/docs/pricing) ────────
    'gemini-3.5-flash': { input: 1.50, output: 9, cacheRead: 0.15, cacheWrite: 1.875, thinking: 9 },
    // ── Gemini 3.6 Flash (aistudio.google.com/docs/pricing#gemini-3.6-flash + Vertex AI, verified 2026-11-22) ──
    // Bounded promotional pricing: $0.75 input / $3.75 output / $0.075 cacheRead from 2026-08-13 through 2026-12-31 UTC;
    // standard $1.50 / $7.50 / $0.15 applies before 2026-08-13 and starting 2027-01-01 UTC.
    get 'gemini-3.6-flash'() {
        const now = Date.now();
        return now >= FLASH36_PROMO_START && now < FLASH_RATE_CHANGE
            ? FLASH36_INTRO_PRICING : FLASH36_STANDARD_PRICING;
    },
    // ── Gemini 3.7 Flash (blog.google introduction post + AI Studio + Vertex AI, re-verified 2026-11-22) ──
    // INTRODUCTORY pricing, exactly half of standard: $0.75 input / $3.75 output per 1M tokens,
    // context caching $0.075. Google's footnote: "Introductory pricing expires on December 31, 2026.
    // Starting January 1, 2027, $1.50/1M input tokens and $7.50/1M output tokens will apply."
    // The getter rolls to the published post-introductory rate automatically;
    // dated calls retain their introductory rate during historical calculations.
    // cacheWrite derived at 1.25× input, consistent with how the 3.5/3.6 Flash rows were derived.
    get 'gemini-3.7-flash'() { return Date.now() < FLASH_RATE_CHANGE ? FLASH_INTRO_PRICING : FLASH_STANDARD_PRICING; },
    // ── Gemini 3.8 Flash (aistudio.google.com/docs/pricing#gemini-3.8-flash + Vertex AI, re-verified 2026-11-22) ──
    // Same introductory rate and expiry as 3.7 Flash: $0.75 input / $3.75 output through 2026-12-31;
    // from 2027-01-01 the rates become $1.50 / $7.50. Cache rates follow the existing Flash policy.
    get 'gemini-3.8-flash'() { return Date.now() < FLASH_RATE_CHANGE ? FLASH_INTRO_PRICING : FLASH_STANDARD_PRICING; },
};

// ─── Orchestrator Base-Model Mapping & Mode ──────────────────────────────────
// Legacy fixed-route Orchestrator placeholder IDs have no standalone published
// API rate card. M669 historically shared base MODEL_PLACEHOLDER_M432 with
// Gemini 4 Hydrogen. A confirmed Helium worker is handled separately below.
// In default 'mapped' mode, these 4 verified IDs resolve to their base family's
// rates (honoring UTC dated cutovers and letting user custom overrides win).
// In 'strict' mode, they stay unpriced unless explicitly custom-overridden.

export const ORCHESTRATOR_BASE_PRICE_MAP: Readonly<Record<string, OrchestratorBaseMapping>> = {
    MODEL_PLACEHOLDER_M537: {
        placeholderId: 'MODEL_PLACEHOLDER_M537',
        catalogId: 'gemini-pro-orchestrator-neon',
        baseKey: 'gemini-4-neon',
        baseLabel: 'Gemini 4 Neon',
        note: 'Maps Orchestrator (Neon) to Gemini 4 Neon base rates.',
    },
    MODEL_PLACEHOLDER_M667: {
        placeholderId: 'MODEL_PLACEHOLDER_M667',
        catalogId: 'gemini-pro-orchestrator',
        baseKey: 'gemini-4-carbon',
        baseLabel: 'Gemini 4 Carbon',
        note: 'Maps Orchestrator (Carbon) to Gemini 4 Carbon dated base rates.',
    },
    MODEL_PLACEHOLDER_M681: {
        placeholderId: 'MODEL_PLACEHOLDER_M681',
        catalogId: 'gemini-pro-orchestrator-argon',
        baseKey: 'gemini-4-argon',
        baseLabel: 'Gemini 4 Argon',
        note: 'Maps Orchestrator (Argon) to Gemini 4 Argon dated base rates.',
    },
    MODEL_PLACEHOLDER_M669: {
        placeholderId: 'MODEL_PLACEHOLDER_M669',
        catalogId: 'gemini-flash-worker-agy',
        baseKey: 'gemini-4-hydrogen',
        baseLabel: 'Gemini 4 Hydrogen',
        note: 'Shares base model MODEL_PLACEHOLDER_M432 with Gemini 4 Hydrogen.',
    },
};

let activeOrchestratorPricingMode: OrchestratorPricingMode = 'mapped';

export function normalizeOrchestratorPricingMode(value: unknown): OrchestratorPricingMode {
    return value === 'strict' ? 'strict' : 'mapped';
}

export function getOrchestratorPricingMode(): OrchestratorPricingMode {
    return activeOrchestratorPricingMode;
}

export function setOrchestratorPricingMode(mode: OrchestratorPricingMode): void {
    activeOrchestratorPricingMode = normalizeOrchestratorPricingMode(mode);
}

const HELIUM_WORKER: OrchestratorBaseMapping = {
    placeholderId: 'MODEL_PLACEHOLDER_M669',
    catalogId: 'gemini-flash-worker-agy',
    baseKey: 'gemini-helium',
    baseLabel: 'Gemini Helium',
    note: 'The host identifies its Orchestrator worker as Gemini Helium.',
};

function namedWorkerMapping(model: string): OrchestratorBaseMapping | undefined {
    const label = canonicalizeModelKey(model, { stripDiagnosticSuffix: true });
    if (/^Gemini Helium \(Orchestrator\)$/i.test(label)) { return HELIUM_WORKER; }
    if (/^Gemini 4 Hydrogen \(Orchestrator\)$/i.test(label)) {
        return ORCHESTRATOR_BASE_PRICE_MAP[HELIUM_WORKER.placeholderId];
    }
    return undefined;
}

/** M669 spans two backends. The launch day can rule out Helium, but cannot
 * prove that an account migrated. Explicit saved labels take precedence. */
export function getOrchestratorBaseMapping(model: string, at?: PricingDate): OrchestratorBaseMapping | null {
    if (!model || !model.trim()) { return null; }
    const modelId = resolveModelId(model);
    if (typeof modelId !== 'string') { return null; }
    if (!Object.hasOwn(ORCHESTRATOR_BASE_PRICE_MAP, modelId)) { return null; }
    const original = ORCHESTRATOR_BASE_PRICE_MAP[modelId];
    const spec = getCatalogModelSpec(modelId);
    if (modelId !== HELIUM_WORKER.placeholderId) {
        return spec?.modelId === original.catalogId && !spec.isImageGeneration && spec.apiProvider === 'GOOGLE_GEMINI'
            ? original : null;
    }
    const explicit = namedWorkerMapping(model);
    if (explicit) { return explicit; }
    const time = at === undefined ? null : pricingTimestamp(at);
    if (time !== null && time < HELIUM_LAUNCH_DAY) { return original; }
    if (spec?.modelId !== original.catalogId || spec.apiProvider !== 'GOOGLE_GEMINI' || spec.isImageGeneration) {
        return null;
    }
    const live = getLiveOrchestratorWorkerFamily();
    if (live === HELIUM_WORKER.baseKey) { return HELIUM_WORKER; }
    if (live === original.baseKey) { return original; }
    const fallback = getModelDisplayName(modelId);
    return fallback === 'Gemini 4 Hydrogen (Orchestrator)' || fallback === 'Gemini Flash (Orchestrator Worker)'
        ? original : null;
}

function isScheduledPricingRate(pricing: ModelPricing | null, base: Record<string, ModelPricing>): boolean {
    if (!pricing) { return false; }
    return gemini4Rules.has(pricing)
        || pricing === FLASH36_INTRO_PRICING || pricing === FLASH36_STANDARD_PRICING || pricing === base['gemini-3.6-flash']
        || pricing === FLASH_INTRO_PRICING || pricing === FLASH_STANDARD_PRICING
        || pricing === base['gemini-3.7-flash'] || pricing === base['gemini-3.8-flash'];
}

// ─── Pricing Lookup ──────────────────────────────────────────────────────────

// Cache the matched key only. Reading the rate on each call preserves scheduled
// price changes. Custom tables may change in place, so always search them live.
const defaultKeys = Object.keys(DEFAULT_PRICING);
const legacyFamilies = new Set(defaultKeys.filter(key => !isNamedPricingKey(key))
    .map(key => key.replace(/(\d+)\.(\d+)/g, '$1-$2')));
const builtInKey = memoizeCatalogLookup(name => findStrictPricingKey(name, DEFAULT_PRICING));
const catalogPricingId = memoizeCatalogLookup(id => getCatalogModelSpec(id)?.modelId);

/** Find pricing for a model by exact identity or a complete family-name prefix.
 *  Partial/substring matching is unsafe: 'claude-opus-5-6' must never inherit a
 *  5.5 price, and a custom Low-tier rate must never price the High tier. */
export function findPricing(
    responseModel: string,
    table: Record<string, ModelPricing> = DEFAULT_PRICING,
    orchestratorPricingMode: OrchestratorPricingMode = getOrchestratorPricingMode(),
): ModelPricing | null {
    // DEFAULT_PRICING is exported. A caller can add, delete or reorder rows.
    const keys = table === DEFAULT_PRICING ? Object.keys(table) : undefined;
    const standard = keys && keys.length === defaultKeys.length && keys.every((key, i) => key === defaultKeys[i]);
    const key = standard ? builtInKey(responseModel) : findStrictPricingKey(responseModel, table);
    if (key !== null) { return table[key]; }

    // The exported Orchestrator mappings can change independently of the catalog.
    if (orchestratorPricingMode !== 'mapped') { return null; }
    const mapping = getOrchestratorBaseMapping(responseModel);
    return mapping && Object.hasOwn(table, mapping.baseKey) ? table[mapping.baseKey] || null : null;
}

function findStrictPricingKey(
    responseModel: string,
    table: Record<string, ModelPricing>,
): string | null {
    if (!responseModel.trim()) { return null; }
    if (Object.hasOwn(table, responseModel) && table[responseModel]) {
        return table === DEFAULT_PRICING && isImageGenerationModel(responseModel) ? null : responseModel;
    }
    const modelId = resolveModelId(responseModel);
    const imageModel = isImageGenerationModel(responseModel);
    // A coordinator remains a separate identity even if a live alias changes.
    if (modelId && Object.hasOwn(ORCHESTRATOR_BASE_PRICE_MAP, modelId)) { return null; }
    const catalogId = modelId && catalogPricingId(modelId);
    const family = !imageModel && catalogPricingFamily(responseModel);
    if (family) {
        if (catalogId && Object.hasOwn(table, catalogId)) { return catalogId; }
        if (Object.hasOwn(table, family)) { return family; }
        return Object.keys(table).find(key => namedPricingFamily(key) === family) ?? null;
    }
    const clean = responseModel.trim();
    if (/^(?:orchestrator|编排模型|编排器|协调器|gemini[-_ ]pro[-_ ]orchestrator)/i.test(clean) && !modelId) {
        return null;
    }
    const candidates: string[] = [];
    // A live model with a new SKU must not borrow an unrelated price through
    // its display label. Retain the legacy agent aliases whose labels carry
    // the actual API family, and archived records without a catalog entry.
    if (catalogId && !imageModel && modelId !== 'MODEL_UNSPECIFIED'
        && catalogId !== 'gemini-3-flash-agent' && catalogId !== 'gemini-pro-agent'
        && catalogId !== 'gemini-3.5-flash-extra-low') {
        candidates.push(...kebabCandidates(catalogId));
    } else if (typeof modelId === 'string') {
        const displayName = getModelDisplayName(modelId);
        if (typeof displayName === 'string' && displayName && displayName !== modelId) {
            candidates.push(...kebabCandidates(displayName));
        }
    }
    if (!catalogId || imageModel) { candidates.push(...kebabCandidates(responseModel)); }
    for (const candidate of new Set(candidates)) {
        // Legacy aliases may strip localized parentheses. They must never
        // bypass the exact family lookup or turn an unknown effort into one.
        if (isNamedPricingKey(candidate)) { continue; }
        if (Object.prototype.hasOwnProperty.call(table, candidate) && table[candidate]
            && (!imageModel || isImageGenerationModel(candidate))) { return candidate; }
        for (const key of Object.keys(table)) {
            if (isNamedPricingKey(key) || (imageModel && !isImageGenerationModel(key))) { continue; }
            // Normalize decimals on both sides, but keep the table row's tier.
            // Removing a custom row's tier would turn its rate into a family rate.
            const normalizedKey = kebabCandidates(key)[0];
            const suffix = normalizedKey && candidate.startsWith(`${normalizedKey}-`)
                ? candidate.slice(normalizedKey.length + 1) : '';
            // Only model variants may extend a price key. A numeric continuation
            // is another version: Sonnet 5.5 cannot use a Sonnet 5 row.
            const isVariant = /^(?:low|medium|high|thinking|tiered|preview|latest|\d{8}|xhigh|extra(?:-high)?)$/.test(suffix);
            if (normalizedKey && (candidate === normalizedKey || (isVariant && legacyFamilies.has(normalizedKey)))) {
                return key;
            }
        }
    }
    return null;
}

/**
 * Spellings of a display name to try against the pricing table, best first.
 *
 * Two things make a single spelling insufficient:
 *  - The built-in keys disagree about decimals. Claude rows dash them
 *    ('claude-opus-4-6'), Gemini rows keep the dot ('gemini-3.1-pro'), so a fixed
 *    "4.6 → 4-6" rewrite finds the Claude rows and misses every Gemini row.
 *  - A tier suffix is only resolvable while it is in English. `resolveModelId`
 *    above knows "Gemini 3.1 Pro (High)" but not its localized form, and the
 *    localized suffix survives kebab-casing, so "Gemini 3.1 Pro (高)" reached the
 *    end of this function with no match and the model's cost silently read $0 for
 *    every user running a non-English UI. Dropping the trailing parenthetical
 *    recovers the base name, which is locale-independent.
 */
const kebabCandidates = memoizeCatalogLookup((displayName: string): readonly string[] => {
    const kebab = (s: string, dashDecimals: boolean): string => {
        // Family-only response identifiers can use constant-style underscores,
        // even though they intentionally cannot resolve to a concrete effort.
        const base = s.replace(/[()]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-');
        return dashDecimals ? base.replace(/(\d+)\.(\d+)/g, '$1-$2') : base;
    };
    // Strip only complete legacy effort labels. Batch or contradictory
    // bilingual labels must not turn into a Standard API tariff.
    const withoutTier = displayName.replace(/\s*[（(](?:low|medium|high|thinking|tiered|低|中|高|强|弱|思考|分级)[)）]\s*$/i, '').trim();
    const out = [kebab(displayName, true), kebab(displayName, false)];
    if (withoutTier && withoutTier !== displayName) {
        out.push(kebab(withoutTier, false), kebab(withoutTier, true));
    }
    return out.filter((v, i) => v && out.indexOf(v) === i);
});

/**
 * Resolve pricing for a model, letting the user's custom prices win.
 *
 * Merging the two tables into one and calling `findPricing` does NOT work, for two
 * separate reasons that both had to be fixed here:
 *  - Insertion order. The prefix and fuzzy passes in `findPricing` walk keys in order,
 *    so the built-in 'gemini-3.7-flash' is reached before any custom row and wins for
 *    every variant id that starts with it. A custom row could never take effect.
 *  - Key namespace. The Pricing tab labels its editable rows with the ledger's model
 *    key — a display name such as "Gemini 3.7 Flash (High)" — while the ledger and GM
 *    data look pricing up by catalog id such as 'gemini-3.7-flash-high'. The two
 *    spellings never meet by string matching alone, so the query is also tried under
 *    the canonical display name of whatever model id it resolves to.
 */
export function findPricingWithCustom(
    responseModel: string,
    custom: Record<string, ModelPricing>,
    base: Record<string, ModelPricing> | null = DEFAULT_PRICING,
    orchestratorPricingMode: OrchestratorPricingMode = getOrchestratorPricingMode(),
): ModelPricing | null {
    if (responseModel && Object.keys(custom).length > 0) {
        for (const alias of pricingLookupAliases(responseModel)) {
            if (Object.prototype.hasOwnProperty.call(custom, alias) && custom[alias]) { return custom[alias]; }
        }
        // Persisted custom prices can use a localized tier label or a diagnostic
        // suffix from a previous session. Compare concrete identities as well.
        const modelId = resolveModelId(responseModel);
        if (typeof modelId === 'string') {
            for (const [key, pricing] of Object.entries(custom)) {
                if (resolveModelId(key) === modelId) { return pricing; }
            }
        }
        // Never map base-family custom overrides onto legacy Orchestrator identities;
        // explicit overrides on the Orchestrator identity itself still match above.
        const viaCustom = findPricing(responseModel, custom, 'strict');
        if (viaCustom) { return viaCustom; }
    }
    // A null base requests only custom prices. Never search an empty fallback table.
    return base && findPricing(responseModel, base, orchestratorPricingMode);
}

/** Resolve the standard rate at usage time, while every explicit custom rate wins. */
export function findPricingForDate(
    model: string,
    custom: Record<string, ModelPricing> = {},
    at: PricingDate = new Date(),
    base: Record<string, ModelPricing> = DEFAULT_PRICING,
    orchestratorPricingMode: OrchestratorPricingMode = getOrchestratorPricingMode(),
): ModelPricing | null {
    return resolvePricingRule(model, custom, base, orchestratorPricingMode)(at);
}

type PricingRule = (at: PricingDate) => ModelPricing | null;

/** One batch per custom price set and mode. Recheck catalog revisions and
 * mutable route targets, and always evaluate the exact usage instant. */
export function createBatchPricingLookup(
    custom: Record<string, ModelPricing> = {},
    mode: OrchestratorPricingMode = getOrchestratorPricingMode(),
): (model: string, at: PricingDate) => ModelPricing | null {
    const rules = memoizeCatalogLookup(model => {
        const resolve = () => resolvePricingRule(model, custom, DEFAULT_PRICING, mode);
        let rule = resolve();
        const mapping = mode === 'mapped' && getOrchestratorBaseMapping(model);
        if (!mapping) { return rule; }
        let baseKey: string | undefined = mapping.baseKey;
        return (at: PricingDate) => {
            const current = getOrchestratorBaseMapping(model)?.baseKey;
            if (current !== baseKey) {
                rule = resolve();
                baseKey = current;
            }
            return rule(at);
        };
    }, 'batch');
    return (model, at) => rules(model)(at);
}

function resolvePricingRule(
    model: string,
    custom: Record<string, ModelPricing>,
    base: Record<string, ModelPricing>,
    mode: OrchestratorPricingMode,
): PricingRule {
    const override = findPricingWithCustom(model, custom, null, 'strict');
    if (override) { return () => override; }
    if (mode === 'mapped' && resolveModelId(model) === HELIUM_WORKER.placeholderId) {
        return at => {
            const route = getOrchestratorBaseMapping(model, at);
            return route && Object.hasOwn(base, route.baseKey) ? ruleForRate(base[route.baseKey], base)(at) : null;
        };
    }
    return ruleForRate(findPricing(model, base, mode), base);
}

function ruleForRate(pricing: ModelPricing | null, base: Record<string, ModelPricing>): PricingRule {
    if (!pricing) { return () => null; }
    if (pricing === base['gemini-helium']) {
        return at => {
            const time = pricingTimestamp(at);
            return time !== null && time >= HELIUM_LAUNCH_DAY ? pricing : null;
        };
    }
    const gemini4Rule = gemini4Rules.get(pricing);
    if (gemini4Rule) { return gemini4Rule; }
    const isFlash36 = pricing === FLASH36_INTRO_PRICING || pricing === FLASH36_STANDARD_PRICING
        || pricing === base['gemini-3.6-flash'];
    const isFlash = pricing === FLASH_INTRO_PRICING || pricing === FLASH_STANDARD_PRICING
        || pricing === base['gemini-3.7-flash'] || pricing === base['gemini-3.8-flash'];
    const isClaude55 = pricing === base['claude-opus-5-5'] || pricing === base['claude-sonnet-5-5'];
    if (isClaude55) {
        const { cacheWrite5m: _w5, cacheWrite1h: _w1, ...legacy } = pricing;
        const withoutSplitWrites: ModelPricing = { ...legacy, cacheWriteUnavailable: true };
        return at => {
            const time = pricingTimestamp(at);
            return time === null || time < CLAUDE_55_CACHE_WRITE_EFFECTIVE_MS ? withoutSplitWrites : pricing;
        };
    }
    if (!isFlash36 && !isFlash) { return () => pricing; }
    return at => {
        const time = pricingTimestamp(at);
        // An invalid historic timestamp is not evidence that today's rate applied.
        if (time === null) { return null; }
        if (isFlash36) {
            return time >= FLASH36_PROMO_START && time < FLASH_RATE_CHANGE
                ? FLASH36_INTRO_PRICING : FLASH36_STANDARD_PRICING;
        }
        return time < FLASH_RATE_CHANGE ? FLASH_INTRO_PRICING : FLASH_STANDARD_PRICING;
    };
}

/**
 * Resolve pricing along with transparent rate provenance:
 * - `'custom'`: explicit user custom override (always wins in both mapped and strict modes)
 * - `'official'`: built-in verified standard API rate
 * - `'mapped_base'`: mapped via verified base family rate (in `'mapped'` mode)
 * - `'unpriced'`: no rate available (or strict mode without custom override, or missing date on scheduled cutover)
 */
export function resolvePricingDetail(
    model: string,
    custom: Record<string, ModelPricing> = {},
    options: {
        at?: PricingDate;
        base?: Record<string, ModelPricing>;
        orchestratorPricingMode?: OrchestratorPricingMode;
    } = {},
): ResolvedPricingInfo {
    const base = options.base ?? DEFAULT_PRICING;
    const mode = options.orchestratorPricingMode ?? getOrchestratorPricingMode();
    if (!model || !model.trim()) {
        return { pricing: null, provenance: 'unpriced' };
    }
    const mapping = getOrchestratorBaseMapping(model, options.at);

    // 1. User custom override always wins.
    const customMatch = findPricingWithCustom(model, custom, null, 'strict');
    if (customMatch) {
        return {
            pricing: customMatch,
            provenance: 'custom',
            ...(mapping ? { mappedBaseKey: mapping.baseKey, mappedBaseLabel: mapping.baseLabel } : {}),
            isScheduled: false,
        };
    }

    // 2. Direct official built-in rate (strict lookup).
    const officialMatch = options.at !== undefined
        ? findPricingForDate(model, {}, options.at, base, 'strict')
        : findPricing(model, base, 'strict');
    if (officialMatch) {
        return {
            pricing: officialMatch,
            provenance: 'official',
            isScheduled: isScheduledPricingRate(officialMatch, base),
        };
    }

    // 3. Base-model mapped rate for the 4 verified Orchestrator placeholders (mapped mode only).
    if (mode === 'mapped' && mapping) {
        const mappedMatch = options.at !== undefined
            ? findPricingForDate(model, {}, options.at, base, 'mapped')
            : findPricing(model, base, 'mapped');
        if (mappedMatch) {
            return {
                pricing: mappedMatch,
                provenance: 'mapped_base',
                mappedBaseKey: mapping.baseKey,
                mappedBaseLabel: mapping.baseLabel,
                isScheduled: isScheduledPricingRate(mappedMatch, base),
            };
        }
    }

    return {
        pricing: null,
        provenance: 'unpriced',
        ...(mapping ? { mappedBaseKey: mapping.baseKey, mappedBaseLabel: mapping.baseLabel } : {}),
    };
}

const MS_PER_DAY = 86_400_000;

const SCHEDULED_RATE_CHANGES: readonly {
    modelKey: string;
    familyLabel: string;
    effectiveDate: string;
    effectiveTimestampMs: number;
    promoStartMs?: number;
    currentPricing: ModelPricing;
    nextPricing: ModelPricing;
}[] = [
    {
        modelKey: 'gemini-4-carbon',
        familyLabel: 'Gemini 4 Carbon',
        effectiveDate: '2026-12-01',
        effectiveTimestampMs: CARBON_RATE_CHANGE,
        currentPricing: CARBON_INTRO_PRICING,
        nextPricing: CARBON_STANDARD_PRICING,
    },
    {
        modelKey: 'gemini-4-argon',
        familyLabel: 'Gemini 4 Argon',
        effectiveDate: '2026-12-01',
        effectiveTimestampMs: ARGON_RATE_CHANGE,
        currentPricing: ARGON_INTRO_PRICING,
        nextPricing: ARGON_STANDARD_PRICING,
    },
    {
        modelKey: 'gemini-3.8-flash',
        familyLabel: 'Gemini 3.8 Flash',
        effectiveDate: '2027-01-01',
        effectiveTimestampMs: FLASH_RATE_CHANGE,
        currentPricing: FLASH_INTRO_PRICING,
        nextPricing: FLASH_STANDARD_PRICING,
    },
    {
        modelKey: 'gemini-3.7-flash',
        familyLabel: 'Gemini 3.7 Flash',
        effectiveDate: '2027-01-01',
        effectiveTimestampMs: FLASH_RATE_CHANGE,
        currentPricing: FLASH_INTRO_PRICING,
        nextPricing: FLASH_STANDARD_PRICING,
    },
    {
        modelKey: 'gemini-3.6-flash',
        familyLabel: 'Gemini 3.6 Flash',
        effectiveDate: '2027-01-01',
        effectiveTimestampMs: FLASH_RATE_CHANGE,
        promoStartMs: FLASH36_PROMO_START,
        currentPricing: FLASH36_INTRO_PRICING,
        nextPricing: FLASH36_STANDARD_PRICING,
    },
];

/**
 * Return verified upcoming list-price cutovers occurring within `withinDays` of `nowMs`.
 * Single source of truth shared by the status bar hover tooltip and Pricing tab.
 */
export function getUpcomingRateChanges(
    nowMs: number = Date.now(),
    withinDays: number = 30,
): UpcomingRateChange[] {
    if (!Number.isFinite(nowMs) || !Number.isFinite(withinDays) || withinDays < 0) {
        return [];
    }
    const maxDeltaMs = withinDays * MS_PER_DAY;
    const out: UpcomingRateChange[] = [];
    for (const item of SCHEDULED_RATE_CHANGES) {
        if (item.promoStartMs !== undefined && nowMs < item.promoStartMs) { continue; }
        const remainingMs = item.effectiveTimestampMs - nowMs;
        if (remainingMs <= 0 || remainingMs > maxDeltaMs) { continue; }
        const multiplier = item.currentPricing.input > 0
            ? Number((item.nextPricing.input / item.currentPricing.input).toFixed(2))
            : 1;
        out.push({
            modelKey: item.modelKey,
            familyLabel: item.familyLabel,
            effectiveDate: item.effectiveDate,
            effectiveTimestampMs: item.effectiveTimestampMs,
            daysRemaining: Math.max(1, Math.ceil(remainingMs / MS_PER_DAY)),
            currentPricing: item.currentPricing,
            nextPricing: item.nextPricing,
            multiplier,
        });
    }
    out.sort((a, b) => a.effectiveTimestampMs - b.effectiveTimestampMs || a.modelKey.localeCompare(b.modelKey));
    return out;
}

/**
 * Return the upcoming verified rate change for a specific model identifier,
 * or `null` if none applies (or if a user custom rate overrides the built-in schedule).
 */
export function getUpcomingRateChangeForModel(
    model: string,
    custom: Record<string, ModelPricing> = {},
    nowMs: number = Date.now(),
    withinDays: number = 30,
    orchestratorPricingMode: OrchestratorPricingMode = getOrchestratorPricingMode(),
): UpcomingRateChange | null {
    if (!model || !model.trim()) { return null; }
    if (findPricingWithCustom(model, custom, null, 'strict')) { return null; }
    const upcoming = getUpcomingRateChanges(nowMs, withinDays);
    if (upcoming.length === 0) { return null; }
    // Match against a single-entry probe table so exact variant & alias rules apply identically.
    for (const change of upcoming) {
        if (findPricing(model, { [change.modelKey]: change.currentPricing }, orchestratorPricingMode)) {
            return change;
        }
    }
    return null;
}

/** The spellings a single model answers to: as given, its model id, its display name. */
function pricingLookupAliases(responseModel: string): string[] {
    const out = [responseModel];
    const modelId = resolveModelId(responseModel);
    if (typeof modelId === 'string') {
        out.push(modelId);
        const displayName = getModelDisplayName(modelId);
        if (typeof displayName === 'string' && displayName && resolveModelId(displayName) === modelId) {
            out.push(displayName);
        }
    }
    return out.filter((v, i) => v && out.indexOf(v) === i);
}

function writeCount(value: number | null | undefined): number {
    return value && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function cacheWriteCharge(usage: CacheWriteUsage, pricing: ModelPricing): number {
    if (!usage.cacheCreation5mTokens && !usage.cacheCreation1hTokens) { return 0; }
    const { cacheWrite5m, cacheWrite1h } = cacheWriteRates(pricing);
    return writeCount(usage.cacheCreation5mTokens) * (cacheWrite5m ?? 0)
        + writeCount(usage.cacheCreation1hTokens) * (cacheWrite1h ?? 0);
}

/** Numeric subtotal of measured, priced components. GM input is fresh input.
 * Reads and explicit writes are additive, thinking is a subset of output.
 * Coverage-aware callers must check hasUnavailableCacheWrites first. */
export function costFromTokens(
    t: PricingTokenUsage,
    pricing: ModelPricing,
): number {
    const responseOutput = Math.max(0, (t.outputTokens || 0) - (t.thinkingTokens || 0));
    return (
        (t.inputTokens || 0) * pricing.input +
        responseOutput * pricing.output +
        (t.cacheReadTokens || 0) * pricing.cacheRead +
        cacheWriteCharge(t, pricing) +
        (t.thinkingTokens || 0) * pricing.thinking
    ) / 1_000_000;
}

interface PricingTokenUsage extends CacheWriteUsage {
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens?: number;
}

/** Alerts and quota calibration need a usable call price, not an incomplete
 * subtotal. A measured, explicitly free tier still has a numeric price. */
export function measuredCallCost(usage: PricingTokenUsage, pricing: ModelPricing | null): number | null {
    if (!pricing || hasUnavailableCacheWrites(usage, pricing)) { return null; }
    if (usage.cacheCreationTokens && !usage.cacheCreation5mTokens && !usage.cacheCreation1hTokens
        && !usage.inputTokens && !usage.outputTokens && !usage.thinkingTokens && !usage.cacheReadTokens) {
        return null;
    }
    return costFromTokens(usage, pricing);
}

interface DatedPricingUsage extends PricingTokenUsage {
    model: string;
    modelDisplay?: string;
    modelDisplayName?: string;
    modelKey?: string;
    createdAt: PricingDate;
}

type CostBreakdown = Pick<ModelCostRow,
    'inputCost' | 'outputCost' | 'cacheCost' | 'cacheWriteTokens' | 'cacheWriteCost' | 'uncachedPromptCost' | 'thinkingCost'
    | 'totalCost' | 'pricing' | 'provenance' | 'mappedBaseLabel' | 'costBreakdownUnavailable' | 'usesHistoricalRates'>;

/** Match concrete tiers without letting a shared response family merge them. */
export function samePricingModel(left: string, right: string): boolean {
    if (left === right) { return true; }
    const leftId = resolveModelId(left);
    const rightId = resolveModelId(right);
    if (typeof leftId === 'string' && typeof rightId === 'string') {
        if (leftId !== rightId) { return false; }
        if (leftId !== HELIUM_WORKER.placeholderId) { return true; }
        const a = namedWorkerMapping(left), b = namedWorkerMapping(right);
        return !a || !b || a.baseKey === b.baseKey;
    }
    const leftName = getModelBaseName(left);
    const rightName = getModelBaseName(right);
    return typeof leftName === 'string' && typeof rightName === 'string'
        && leftName.toLowerCase() === rightName.toLowerCase();
}

/** Match the entire custom SKU or display spelling for an unregistered host
 * ID. A known route or model must never inherit a different model's rate. */
function customKeyForUnknownId(model: string, response: string, custom: Record<string, ModelPricing>): string | undefined {
    if (!/^MODEL_/i.test(model.trim()) || !response || resolveModelId(model)
        || !Object.keys(custom).length || resolveModelId(response) || findPricing(response)) { return undefined; }
    if (Object.hasOwn(custom, response)) { return response; }
    const stem = familyStem(response);
    return Object.keys(custom).find(name => familyStem(name) === stem && !resolveModelId(name));
}

/** A response label can recover a missing identity, but cannot replace a known model. */
export function selectPricingModel(model: string, responseModel: string, custom: Record<string, ModelPricing> = {}): string {
    if (resolveModelId(model) || findPricingWithCustom(model, custom)) { return model; }
    const key = customKeyForUnknownId(model, responseModel, custom);
    if (key) { return key; }
    // An unresolved request SKU is evidence of a distinct identity. Only
    // missing identities and historical prose labels may use a response SKU.
    return /^(?:MODEL_(?!UNSPECIFIED$)|(?:gemini|claude|gpt)[-_ ])/i.test(model.trim()) ? model : responseModel || model;
}

function tokenCostBreakdown(tokens: PricingTokenUsage, pricing: ModelPricing): CostBreakdown {
    const responseOutput = Math.max(0, tokens.outputTokens - tokens.thinkingTokens);
    const inputCost = tokens.inputTokens * pricing.input / 1_000_000;
    const outputCost = responseOutput * pricing.output / 1_000_000;
    const cacheCost = tokens.cacheReadTokens * pricing.cacheRead / 1_000_000;
    const cacheWriteTokens = writeCount(tokens.cacheCreation5mTokens) + writeCount(tokens.cacheCreation1hTokens);
    const cacheWriteCost = cacheWriteCharge(tokens, pricing) / 1_000_000;
    const uncachedPromptCost = (tokens.inputTokens + tokens.cacheReadTokens + cacheWriteTokens) * pricing.input / 1_000_000;
    const thinkingCost = tokens.thinkingTokens * pricing.thinking / 1_000_000;
    return { inputCost, outputCost, cacheCost, cacheWriteCost, cacheWriteTokens, uncachedPromptCost, thinkingCost,
        totalCost: inputCost + outputCost + cacheCost + cacheWriteCost + thinkingCost, pricing };
}

/** A derived display label can be refreshed by today's catalog. For a
 * pre-launch M669 request the raw ID still establishes the older route. */
function workerUsageIdentity(model: string, call: DatedPricingUsage): string {
    const raw = call.model || model;
    if (resolveModelId(raw) !== HELIUM_WORKER.placeholderId || namedWorkerMapping(raw)) { return raw; }
    if (call.modelDisplayName && namedWorkerMapping(call.modelDisplayName)) { return call.modelDisplayName; }
    const time = pricingTimestamp(call.createdAt);
    if (time !== null && time < HELIUM_LAUNCH_DAY) { return raw; }
    for (const name of [call.modelKey, call.modelDisplay, model]) {
        if (name && namedWorkerMapping(name)) { return name; }
    }
    return raw;
}

/** Price complete per-call evidence, otherwise use the archived day or a frozen total. */
export function calculateUsageCosts(
    model: string,
    tokens: PricingTokenUsage,
    custom: Record<string, ModelPricing>,
    options: {
        at?: PricingDate;
        calls?: readonly DatedPricingUsage[];
        callCount?: number;
        frozenCost?: number;
        orchestratorPricingMode?: OrchestratorPricingMode;
    } = {},
): CostBreakdown {
    const mode = options.orchestratorPricingMode ?? getOrchestratorPricingMode();
    const calls = options.calls || [];
    const fields = ['inputTokens', 'outputTokens', 'thinkingTokens', 'cacheReadTokens'] as const;
    // A retrieval/snapshot time is never a usage date. Only a caller supplying
    // an actual archived calendar day may price the otherwise undated remainder.
    // A current worker mapping may differ from an archived day's worker.
    const worker = resolveModelId(model) === HELIUM_WORKER.placeholderId;
    const detailModel = worker && calls.length ? workerUsageIdentity(model, calls[0]) : model;
    const detail = resolvePricingDetail(detailModel, custom, {
        orchestratorPricingMode: mode,
        at: worker ? calls[0]?.createdAt ?? options.at : undefined,
    });
    const lookup = calls.length ? createBatchPricingLookup(custom, mode) : undefined;
    const pricing = lookup ? lookup(model, options.at ?? '')
        : detail.provenance === 'custom' ? detail.pricing
        : ruleForRate(detail.pricing, DEFAULT_PRICING)(options.at ?? '');
    const usableCalls = calls.length > 0 && (options.callCount === undefined || calls.length <= options.callCount)
        && fields.every(field => calls.every(call => Number.isFinite(call[field]) && call[field] >= 0)
            && calls.reduce((sum, call) => sum + call[field], 0) <= tokens[field]);
    // Older archives may retain split counters only on the calls. Use them
    // once, subtracting from any split totals that the summary also retained.
    const remainder = {
        ...tokens,
        cacheCreation5mTokens: writeCount(tokens.cacheCreation5mTokens),
        cacheCreation1hTokens: writeCount(tokens.cacheCreation1hTokens),
    };
    const parts: CostBreakdown[] = [];
    let unavailableDatedCall = false;
    if (lookup && usableCalls) {
        for (const call of calls) {
            const identity = worker ? workerUsageIdentity(model, call) : call.model || model;
            const callPricing = lookup(identity, call.createdAt)
                ?? (detail.provenance === 'custom' && customKeyForUnknownId(identity, model, custom) ? detail.pricing : null);
            if (callPricing && !hasUnavailableCacheWrites(call, callPricing)) {
                parts.push(tokenCostBreakdown(call, callPricing));
            } else if (pricingTimestamp(call.createdAt) === null && !call.cacheCreation5mTokens && !call.cacheCreation1hTokens
                && samePricingModel(identity, model)) {
                continue;
            } else {
                // Never apply a later archive day's rate to an unpriced call.
                unavailableDatedCall ||= fields.some(field => call[field] > 0)
                    || !!call.cacheCreation5mTokens || !!call.cacheCreation1hTokens;
            }
            for (const field of fields) { remainder[field] -= call[field]; }
            remainder.cacheCreation5mTokens = Math.max(0, remainder.cacheCreation5mTokens - writeCount(call.cacheCreation5mTokens));
            remainder.cacheCreation1hTokens = Math.max(0, remainder.cacheCreation1hTokens - writeCount(call.cacheCreation1hTokens));
        }
    }
    const hasRemainder = fields.some(field => remainder[field] > 0)
        || remainder.cacheCreation5mTokens > 0 || remainder.cacheCreation1hTokens > 0;
    const unsupportedWrites = hasUnavailableCacheWrites(remainder, pricing);
    const onlyUnclassified = !!tokens.cacheCreationTokens && !hasRemainder && !fields.some(field => tokens[field] > 0)
        && !parts.some(part => part.cacheWriteTokens);
    const unavailable = unavailableDatedCall || unsupportedWrites || onlyUnclassified;
    const override = detail.provenance === 'custom';
    const builtIn = detail.pricing;
    const scheduled = detail.isScheduled;
    const strictUnpricedRoute = mode === 'strict' && detail.provenance === 'unpriced' && (!!detail.mappedBaseKey || worker);
    if (!strictUnpricedRoute && !override && (unavailable || (hasRemainder && (scheduled || !pricing)))
        && Number.isFinite(options.frozenCost) && (options.frozenCost || 0) > 0) {
        // A pool/day aggregate may cross a UTC price boundary. Preserve its
        // already-recorded total instead of inventing a split between rate eras.
        const effPricing = unavailable ? null : pricing || (scheduled ? builtIn : null);
        const prov: PricingProvenance = effPricing ? detail.provenance : 'unpriced';
        return {
            inputCost: 0, outputCost: 0, cacheCost: 0, thinkingCost: 0,
            totalCost: options.frozenCost!, pricing: effPricing, provenance: prov,
            ...(detail.mappedBaseLabel ? { mappedBaseLabel: detail.mappedBaseLabel } : {}),
            costBreakdownUnavailable: true,
        };
    }
    if (hasRemainder && pricing && !unsupportedWrites) { parts.push(tokenCostBreakdown(remainder, pricing)); }
    const incomplete = unavailable || (hasRemainder && !pricing);
    // Show a rate actually used by this row. A fallback for an undated
    // remainder must not replace a complete call's dated write tariff.
    const displayedPricing = incomplete ? null : parts[0]?.pricing || pricing || detail.pricing;
    const displayedProvenance: PricingProvenance = displayedPricing ? detail.provenance : 'unpriced';
    const usesHistoricalRates = parts.some(part => part.pricing !== displayedPricing);
    return parts.reduce<CostBreakdown>((total, part) => ({
        inputCost: total.inputCost + part.inputCost, outputCost: total.outputCost + part.outputCost,
        cacheCost: total.cacheCost + part.cacheCost, thinkingCost: total.thinkingCost + part.thinkingCost,
        cacheWriteCost: (total.cacheWriteCost ?? 0) + (part.cacheWriteCost ?? 0),
        cacheWriteTokens: (total.cacheWriteTokens ?? 0) + (part.cacheWriteTokens ?? 0),
        uncachedPromptCost: (total.uncachedPromptCost ?? 0) + (part.uncachedPromptCost ?? 0),
        totalCost: total.totalCost + part.totalCost, pricing: displayedPricing,
        provenance: displayedProvenance,
        ...(detail.mappedBaseLabel ? { mappedBaseLabel: detail.mappedBaseLabel } : {}),
        usesHistoricalRates,
    }), {
        inputCost: 0, outputCost: 0, cacheCost: 0, thinkingCost: 0, totalCost: 0,
        pricing: displayedPricing, provenance: displayedProvenance,
        ...(detail.mappedBaseLabel ? { mappedBaseLabel: detail.mappedBaseLabel } : {}),
        usesHistoricalRates,
    });
}

/** Shared ledger/archival/UI pricing path, with per-call timestamps when retained. */
export function calculateLedgerModelCosts(
    modelKey: string,
    stats: LedgerModelStats,
    bucket: Pick<LedgerAccountBucket, 'recordedCalls'>,
    custom: Record<string, ModelPricing>,
    date?: PricingDate,
    orchestratorPricingMode?: OrchestratorPricingMode,
): CostBreakdown {
    const calls = (bucket.recordedCalls || []).filter(call => samePricingModel(call.modelKey, modelKey));
    return calculateUsageCosts(modelKey, stats, custom, {
        at: date,
        callCount: stats.calls,
        frozenCost: stats.estimatedCost,
        orchestratorPricingMode,
        // createdAtMs can be the ledger's ingestion-time fallback, so it is not
        // evidence of when a historical provider call was actually made.
        calls: calls.map(call => ({ ...call, model: call.modelId || call.modelKey || modelKey, createdAt: call.createdAt || '' })),
    });
}

// ─── Cost Calculation ────────────────────────────────────────────────────────

export function calculateCosts(
    summary: GMSummary,
    customPricing: Record<string, ModelPricing>,
    orchestratorPricingMode: OrchestratorPricingMode = getOrchestratorPricingMode(),
): { rows: ModelCostRow[]; grandTotal: number } {
    const entries = Object.entries(summary.modelBreakdown);
    // Merge rows by base model name (e.g. M37 + M16 both → "Gemini 3.1 Pro (High)")
    const mergedRows = new Map<string, ModelCostRow>();
    let grandTotal = 0;

    for (const [name, ms] of entries) {
        const displayName = normalizeModelDisplayName(name);
        const baseName = getModelBaseName(name) || displayName;
        const model = selectPricingModel(name, ms.responseModel, customPricing);
        const calls = (summary.conversations || []).flatMap(conversation => conversation.calls)
            .filter(call => samePricingModel(call.modelDisplay || call.model || call.responseModel, model));
        const costs = calculateUsageCosts(model, {
            inputTokens: ms.totalInputTokens, outputTokens: ms.totalOutputTokens,
            thinkingTokens: ms.totalThinkingTokens, cacheReadTokens: ms.totalCacheRead,
            cacheCreationTokens: ms.totalCacheCreation,
            cacheCreation5mTokens: ms.totalCacheCreation5m, cacheCreation1hTokens: ms.totalCacheCreation1h,
        }, customPricing, { calls, callCount: ms.callCount, orchestratorPricingMode });
        const { pricing, provenance, mappedBaseLabel, inputCost, outputCost, cacheCost, thinkingCost, totalCost } = costs;
        const responseOutputTokens = Math.max(0, ms.totalOutputTokens - ms.totalThinkingTokens);
        grandTotal += totalCost;

        const existing = mergedRows.get(baseName);
        if (existing) {
            existing.inputCost += inputCost;
            existing.outputCost += outputCost;
            existing.cacheCost += cacheCost;
            existing.cacheWriteTokens = (existing.cacheWriteTokens ?? 0) + (costs.cacheWriteTokens ?? 0);
            existing.cacheWriteCost = (existing.cacheWriteCost ?? 0) + (costs.cacheWriteCost ?? 0);
            existing.uncachedPromptCost = (existing.uncachedPromptCost ?? 0) + (costs.uncachedPromptCost ?? 0);
            existing.thinkingCost += thinkingCost;
            existing.totalCost += totalCost;
            existing.inputTokens += ms.totalInputTokens;
            existing.outputTokens += responseOutputTokens;
            existing.cacheTokens += ms.totalCacheRead;
            existing.thinkingTokens += ms.totalThinkingTokens;
            existing.usesHistoricalRates ||= costs.usesHistoricalRates;
            if (!pricing) {
                existing.pricing = null;
                existing.provenance = 'unpriced';
            }
        } else {
            mergedRows.set(baseName, {
                name: displayName, responseModel: ms.responseModel,
                inputCost, outputCost, cacheCost, thinkingCost, totalCost,
                cacheWriteTokens: costs.cacheWriteTokens, cacheWriteCost: costs.cacheWriteCost,
                uncachedPromptCost: costs.uncachedPromptCost,
                inputTokens: ms.totalInputTokens, outputTokens: responseOutputTokens,
                cacheTokens: ms.totalCacheRead,
                thinkingTokens: ms.totalThinkingTokens, pricing: pricing || null,
                provenance: pricing ? (provenance ?? 'official') : 'unpriced',
                ...(mappedBaseLabel ? { mappedBaseLabel } : {}),
                usesHistoricalRates: costs.usesHistoricalRates,
            });
        }
    }

    const rows = [...mergedRows.values()].sort((a, b) => b.totalCost - a.totalCost);
    return { rows, grandTotal };
}

// ─── Pricing Store (globalState persistence) ─────────────────────────────────

const STORAGE_KEY = 'customModelPricing';
const ORCHESTRATOR_MODE_STORAGE_KEY = 'orchestratorPricingMode';

export class PricingStore {
    private _custom: Record<string, ModelPricing> = {};
    private _orchestratorPricingMode: OrchestratorPricingMode = 'mapped';
    private _modeExplicit = false;
    private _globalState: { get<T>(k: string, d: T): T; update(k: string, v: unknown): PromiseLike<void> } | null = null;

    /** Initialize from globalState */
    init(globalState: { get<T>(k: string, d: T): T; update(k: string, v: unknown): PromiseLike<void> }): void {
        this._globalState = globalState;
        this._custom = globalState.get<Record<string, ModelPricing>>(STORAGE_KEY, {});
        this._orchestratorPricingMode = normalizeOrchestratorPricingMode(
            globalState.get<unknown>(ORCHESTRATOR_MODE_STORAGE_KEY, 'mapped'),
        );
        this._modeExplicit = true;
        setOrchestratorPricingMode(this._orchestratorPricingMode);
    }

    /** Get current Orchestrator pricing mode ('mapped' default vs 'strict'). */
    getOrchestratorPricingMode(): OrchestratorPricingMode {
        return this._modeExplicit ? this._orchestratorPricingMode : getOrchestratorPricingMode();
    }

    /** Update Orchestrator pricing mode synchronously (in-memory + active module default). */
    setOrchestratorPricingModeSync(mode: OrchestratorPricingMode): void {
        this._orchestratorPricingMode = normalizeOrchestratorPricingMode(mode);
        this._modeExplicit = true;
        setOrchestratorPricingMode(this._orchestratorPricingMode);
    }

    /** Update Orchestrator pricing mode and persist to globalState. */
    async setOrchestratorPricingMode(mode: OrchestratorPricingMode): Promise<void> {
        this._orchestratorPricingMode = normalizeOrchestratorPricingMode(mode);
        this._modeExplicit = true;
        setOrchestratorPricingMode(this._orchestratorPricingMode);
        if (this._globalState) {
            await this._globalState.update(ORCHESTRATOR_MODE_STORAGE_KEY, this._orchestratorPricingMode);
        }
    }

    /** Get merged pricing table (custom overrides default) */
    getMerged(): Record<string, ModelPricing> {
        return { ...DEFAULT_PRICING, ...this._custom };
    }

    /** Get user custom overrides only */
    getCustom(): Record<string, ModelPricing> {
        return { ...this._custom };
    }

    /** Update custom pricing for a model and persist */
    async set(responseModel: string, pricing: ModelPricing): Promise<void> {
        this._custom[responseModel] = pricing;
        await this._persist();
    }

    /** Bulk set custom pricing and persist */
    async setAll(custom: Record<string, ModelPricing>): Promise<void> {
        this._custom = { ...custom };
        await this._persist();
    }

    /** Reload custom pricing from committed globalState into memory without writing back. */
    reloadFromStorage(): void {
        if (this._globalState) {
            this._custom = { ...this._globalState.get<Record<string, ModelPricing>>(STORAGE_KEY, {}) };
        }
    }

    /** Reset all custom pricing to defaults */
    async reset(): Promise<void> {
        this._custom = {};
        await this._persist();
    }

    /** Calculate costs using current merged pricing & Orchestrator pricing mode */
    calculateCosts(summary: GMSummary): { rows: ModelCostRow[]; grandTotal: number } {
        return calculateCosts(summary, this._custom, this.getOrchestratorPricingMode());
    }

    private async _persist(): Promise<void> {
        if (this._globalState) {
            await this._globalState.update(STORAGE_KEY, this._custom);
        }
    }
}

// ─── USD Formatting Helpers ──────────────────────────────────────────────────

export interface FormatUsdOptions {
    /**
     * - `'standard'` (default): totals & panels ($0.00, $0.0042 for <0.01, $1.42 for >=0.01)
     * - `'call'`: per-call telemetry ($0.00, $0.0004 for <0.001, $0.065 for <1, $1.25 for >=1)
     * - `'rate'`: list or effective per-1M rate ($3, $0.15, $0.075)
     */
    precision?: 'standard' | 'call' | 'rate';
    /** Preserve negative sign instead of clamping negative numbers to 0. */
    allowNegative?: boolean;
}

function trimTrailingZeros(fixed: string, minDecimals = 0): string {
    if (!fixed.includes('.')) { return fixed; }
    const [whole, frac] = fixed.split('.');
    let end = frac.length;
    while (end > minDecimals && frac[end - 1] === '0') {
        end--;
    }
    return end === 0 ? whole : `${whole}.${frac.slice(0, end)}`;
}

function formatUsdMagnitude(
    absAmount: number,
    precision: 'standard' | 'call' | 'rate',
): string {
    if (absAmount === 0) {
        return precision === 'rate' ? '0' : '0.00';
    }
    if (precision === 'rate') {
        if (absAmount < 0.01 && Number(absAmount.toFixed(4)) < 0.01) {
            return trimTrailingZeros(absAmount.toFixed(4));
        }
        if (absAmount < 1 && Number(absAmount.toFixed(3)) < 1) {
            return trimTrailingZeros(absAmount.toFixed(3), 2);
        }
        return trimTrailingZeros(absAmount.toFixed(2));
    }
    if (precision === 'call') {
        if (absAmount < 0.001 && Number(absAmount.toFixed(4)) < 0.001) {
            return absAmount.toFixed(4);
        }
        if (absAmount < 1 && Number(absAmount.toFixed(3)) < 1) {
            return absAmount.toFixed(3);
        }
        return absAmount.toFixed(2);
    }
    // 'standard'
    if (absAmount < 0.01 && Number(absAmount.toFixed(4)) < 0.01) {
        return absAmount.toFixed(4);
    }
    return absAmount.toFixed(2);
}

/**
 * Format a USD cost amount safely.
 * Returns `'—'` for non-finite inputs (`NaN`, `Infinity`, `-Infinity`).
 */
export function formatUsdCost(
    usdAmount: number,
    options: FormatUsdOptions = {},
): string {
    if (!Number.isFinite(usdAmount)) { return '—'; }
    const precision = options.precision ?? 'standard';
    const allowNegative = options.allowNegative ?? false;
    const normalized = !allowNegative && usdAmount < 0 ? 0 : (Object.is(usdAmount, -0) ? 0 : usdAmount);
    const formatted = formatUsdMagnitude(Math.abs(normalized), precision);
    const isRoundedZero = /^0(?:\.0+)?$/.test(formatted);
    const sign = normalized < 0 && !isRoundedZero ? '-' : '';
    return `${sign}$${formatted}`;
}

/**
 * Format positive USD cache savings with a leading minus sign (e.g. `-$0.45`).
 * Returns `'—'` when `usdSaved` is non-finite, `<= 0`, or rounds to zero at display precision.
 */
export function formatUsdSavings(
    usdSaved: number,
    options: Omit<FormatUsdOptions, 'allowNegative'> = {},
): string {
    if (!Number.isFinite(usdSaved) || usdSaved <= 0) { return '—'; }
    const formatted = formatUsdCost(-usdSaved, { ...options, allowNegative: true });
    return formatted.startsWith('-') ? formatted : '—';
}

/**
 * Format a USD per-million-token rate (e.g. `$3/M`, `$0.15/M`, `$0.075/M`).
 * Returns `'—'` for non-finite or negative inputs.
 */
export function formatUsdPerMillion(usdPerMillion: number): string {
    if (!Number.isFinite(usdPerMillion) || usdPerMillion < 0) { return '—'; }
    return `${formatUsdCost(usdPerMillion, { precision: 'rate' })}/M`;
}

// ─── Empirical Pool Baseline Weights (v2 Quota Valuation) ────────────────────

/**
 * Empirically calibrated relative pool-burn multipliers per `$1` of official 1x API spend.
 * - Gemini 4 Carbon & Argon consume ~3.0x shared Gemini pool budget per `$1` API spend vs Neon/Hydrogen (1.0x).
 * - Gemini 7d pool capacity empirically scales at ~4.000x the 5h pool baseline.
 */
export const GEMINI_7D_TO_5H_RATIO = 4.0;

export const EMPIRICAL_POOL_WEIGHTS: Readonly<Record<string, number>> = Object.freeze({
    'gemini-4-carbon': 3.0,
    'gemini-4-argon': 3.0,
    'gemini-4-neon': 1.0,
    'gemini-4-hydrogen': 1.0,
    'gemini-3.8-flash': 1.0,
    'gemini-3.7-flash': 1.0,
    'gemini-3.6-flash': 1.0,
    'gemini-3.5-flash': 1.0,
    'gemini-3.5-flash-lite': 1.0,
    'gemini-3.1-pro': 1.0,
    'gemini-3.1-flash-lite': 1.0,
    'gemini-3-flash': 1.0,
    'gemini-2.5-flash': 1.0,
    'gemini-2.5-flash-lite': 1.0,
    'claude-opus-5-5': 1.0,
    'claude-sonnet-5-5': 1.0,
    'claude-opus-4-6-thinking': 1.0,
    'claude-sonnet-4-6': 1.0,
    'gpt-oss-120b': 1.0,
});

export type ModelPoolWeightUnavailableReason = 'unpriced_strict_route' | 'unknown_model_weight';

export interface ModelPoolWeightResolution {
    weight: number | null;
    pool: 'gemini' | 'premium' | null;
    baseKey: string | null;
    resolvedModelId: string;
    unavailableReason: ModelPoolWeightUnavailableReason | null;
}

const ORDERED_POOL_WEIGHT_FAMILIES: ReadonlyArray<{
    baseKey: string;
    pool: 'gemini' | 'premium';
    patterns: readonly RegExp[];
}> = [
    { baseKey: 'gemini-4-carbon', pool: 'gemini', patterns: [/^gemini-4-carbon(?:\b|[-_\s(])/i, /^gemini 4 carbon(?:\b|[\s(])/i] },
    { baseKey: 'gemini-4-argon', pool: 'gemini', patterns: [/^gemini-4-argon(?:\b|[-_\s(])/i, /^gemini 4 argon(?:\b|[\s(])/i] },
    { baseKey: 'gemini-4-neon', pool: 'gemini', patterns: [/^gemini-4-neon(?:\b|[-_\s(])/i, /^gemini 4 neon(?:\b|[\s(])/i] },
    { baseKey: 'gemini-4-hydrogen', pool: 'gemini', patterns: [/^gemini-4-hydrogen(?:\b|[-_\s(])/i, /^gemini 4 hydrogen(?:\b|[\s(])/i] },
    { baseKey: 'gemini-3.8-flash', pool: 'gemini', patterns: [/^gemini-3\.8-flash(?:\b|[-_\s(])/i, /^gemini 3\.8 flash(?:\b|[\s(])/i] },
    { baseKey: 'gemini-3.7-flash', pool: 'gemini', patterns: [/^gemini-3\.7-flash(?:\b|[-_\s(])/i, /^gemini 3\.7 flash(?:\b|[\s(])/i] },
    { baseKey: 'gemini-3.6-flash', pool: 'gemini', patterns: [/^gemini-3\.6-flash(?:\b|[-_\s(])/i, /^gemini 3\.6 flash(?:\b|[\s(])/i] },
    { baseKey: 'gemini-3.5-flash-lite', pool: 'gemini', patterns: [/^gemini-3\.5-flash-lite(?:\b|[-_\s(])/i, /^gemini 3\.5 flash lite(?:\b|[\s(])/i] },
    { baseKey: 'gemini-3.5-flash', pool: 'gemini', patterns: [/^gemini-3(?:\.5)?-flash(?:-agent|-low|-extra-low)?$/i, /^gemini-3\.5-flash(?:\b|[-_\s(])/i, /^gemini 3\.5 flash(?:\b|[\s(])/i] },
    { baseKey: 'gemini-3.1-flash-lite', pool: 'gemini', patterns: [/^gemini-3\.1-flash-lite$/i, /^gemini 3\.1 flash lite(?:\b|[\s(])/i] },
    { baseKey: 'gemini-3.1-pro', pool: 'gemini', patterns: [/^gemini-pro-agent$/i, /^gemini-3\.1-pro(?:\b|[-_\s(])/i, /^gemini 3\.1 pro(?:\b|[\s(])/i] },
    { baseKey: 'gemini-2.5-flash-lite', pool: 'gemini', patterns: [/^gemini-2\.5-flash-lite$/i, /^gemini 2\.5 flash lite(?:\b|[\s(])/i] },
    { baseKey: 'gemini-2.5-flash', pool: 'gemini', patterns: [/^gemini-2\.5-flash(?:-thinking)?$/i, /^gemini 2\.5 flash(?:\b|[\s(])/i] },
    { baseKey: 'claude-opus-5-5', pool: 'premium', patterns: [/^claude-opus-5[.-]5(?:\b|[-_\s(])/i, /^claude opus 5\.5(?:\b|[\s(])/i] },
    { baseKey: 'claude-sonnet-5-5', pool: 'premium', patterns: [/^claude-sonnet-5[.-]5(?:\b|[-_\s(])/i, /^claude sonnet 5\.5(?:\b|[\s(])/i] },
    { baseKey: 'claude-opus-4-6-thinking', pool: 'premium', patterns: [/^claude-opus-4[.-]6(?:\b|[-_\s(])/i, /^claude opus 4\.6(?:\b|[\s(])/i] },
    { baseKey: 'claude-sonnet-4-6', pool: 'premium', patterns: [/^claude-sonnet-4(?:[.-]6|-\d{8})?(?:\b|[-_\s(])/i, /^claude sonnet 4(?:\.6)?(?:\b|[\s(])/i] },
    { baseKey: 'gpt-oss-120b', pool: 'premium', patterns: [/^gpt-oss-120b(?:\b|[-_\s(])/i, /^gpt-oss 120b(?:\b|[\s(])/i] },
];

/**
 * Pre-resolve `MODEL_PLACEHOLDER_*`, response slugs, and Orchestrator route modes into an
 * empirical pool weight (`w_m`), failing closed (`weight: null`) on unpriced `'strict'`
 * Orchestrator routes and unknown/custom/image models (never defaulting unknown models to Carbon `w=3`).
 */
export function resolveModelPoolWeight(
    model: string,
    options: {
        custom?: Record<string, ModelPricing>;
        orchestratorPricingMode?: OrchestratorPricingMode;
    } = {},
): ModelPoolWeightResolution {
    const raw = typeof model === 'string' ? model.trim() : '';
    if (!raw || isImageGenerationModel(raw)) {
        return {
            weight: null,
            pool: null,
            baseKey: null,
            resolvedModelId: raw,
            unavailableReason: 'unknown_model_weight',
        };
    }

    const mode = options.orchestratorPricingMode ?? getOrchestratorPricingMode();
    const resolvedId = resolveModelId(raw) || raw;
    const detail = resolvePricingDetail(raw, options.custom ?? {}, { orchestratorPricingMode: mode });

    if (detail.mappedBaseKey) {
        if (detail.provenance === 'unpriced' && mode === 'strict') {
            return {
                weight: null,
                pool: 'gemini',
                baseKey: detail.mappedBaseKey,
                resolvedModelId: resolvedId,
                unavailableReason: 'unpriced_strict_route',
            };
        }
        const mappedWeight = EMPIRICAL_POOL_WEIGHTS[detail.mappedBaseKey];
        if (typeof mappedWeight === 'number') {
            return {
                weight: mappedWeight,
                pool: 'gemini',
                baseKey: detail.mappedBaseKey,
                resolvedModelId: resolvedId,
                unavailableReason: null,
            };
        }
    }

    const spec = getModelSpecs().find(s => s.placeholderId === resolvedId || s.modelId === raw);
    if (spec?.isImageGeneration) {
        return {
            weight: null,
            pool: null,
            baseKey: null,
            resolvedModelId: resolvedId,
            unavailableReason: 'unknown_model_weight',
        };
    }

    const candidates = [
        spec?.modelId || '',
        spec?.displayName || '',
        resolvedId !== raw ? getModelDisplayName(resolvedId) : '',
        raw,
    ].filter(Boolean);

    for (const candidate of candidates) {
        for (const entry of ORDERED_POOL_WEIGHT_FAMILIES) {
            if (entry.patterns.some(re => re.test(candidate))) {
                return {
                    weight: EMPIRICAL_POOL_WEIGHTS[entry.baseKey],
                    pool: entry.pool,
                    baseKey: entry.baseKey,
                    resolvedModelId: resolvedId,
                    unavailableReason: null,
                };
            }
        }
    }

    return {
        weight: null,
        pool: null,
        baseKey: null,
        resolvedModelId: resolvedId,
        unavailableReason: 'unknown_model_weight',
    };
}

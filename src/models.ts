// ─── Model Context Limits & Display Names ────────────────────────────────────
// Extracted from tracker.ts for single-responsibility.
//
// Model display names are populated dynamically from the LS GetUserStatus API
// (`cascadeModelConfigData.clientModelConfigs[].label`). Static names provide
// cold-start and archived-data fallbacks; live labels remain authoritative.
//
// Static limits cover startup before GetAvailableModels metadata arrives; known
// quota pools supplement the catalog's provider metadata.

import type { Language } from './i18n';
import { invalidateIdePollIdentity } from './core/poll-coordinator';
import {
    extractModelShortId,
    isPlatformModelId,
    normalizeZeroDayModelDisplayName,
    parseAvailableModelsSyncPayload,
    resolveModelLimitsWithProvenance,
    type ModelCatalogSyncOptions,
    type ModelCatalogSyncResult,
    type ResolvedModelLimitsWithProvenance,
} from './core/model-catalog-sync';

export type {
    ContextLimitProvenance,
    ModelCatalogSyncOptions,
    ModelCatalogSyncResult,
    ResolvedModelLimitsWithProvenance,
} from './core/model-catalog-sync';
export { normalizeZeroDayModelDisplayName } from './core/model-catalog-sync';

/** External model identifiers must never read inherited Object prototype members. */
function ownValue<T>(table: Record<string, T>, key: string): T | undefined {
    return Object.hasOwn(table, key) ? table[key] : undefined;
}

// Optional effort must be separated or enclosed in a complete pair of parentheses
// (including bilingual localized picker forms like "Gemini 4 Neon (Extra High / 超高)").
const FOUR_EFFORT_GEMINI_4_NAME_PATTERN = /^gemini[\s_-]+4[\s_-]+(hydrogen|neon)(?:[\s_-]+(low|medium|high|xhigh|extra(?:[\s_-]+high)?|低|中|高|超高|极高)|[\s_-]*\(\s*(low|medium|high|xhigh|extra(?:[\s_-]+high)?|低|中|高|超高|极高)(?:\s*\/\s*(low|medium|high|xhigh|extra(?:[\s_-]+high)?|低|中|高|超高|极高))?\s*\))?$/i;
const GEMINI_4_NAME_PATTERN = /^gemini[\s_-]+4[\s_-]+(carbon|argon)(?:[\s_-]+(low|medium|high|低|中|高)|[\s_-]*\(\s*(low|medium|high|低|中|高)(?:\s*\/\s*(low|medium|high|低|中|高))?\s*\))?$/i;
const GEMINI_4_FAMILY_PATTERN = /^gemini[\s_-]+4[\s_-]+(?:neon|hydrogen|carbon|argon)$/i;
const ORCHESTRATOR_WORKER_NAME_PATTERN = /^(?:gemini[-_ ]flash[-_ ]worker[-_ ]agy|gemini flash \(orchestrator worker\)|gemini 4 hydrogen \(orchestrator\))$/i;

/** Named coordinators have their own identities, separate from Gemini effort tiers. */
function resolveOrchestratorAlias(value: string): string | undefined {
    const name = value.trim().replace(/（/g, '(').replace(/）/g, ')');
    if (/^(?:orchestrator|编排模型|编排器|协调器)(?:[\s_-]+carbon|\s*\(\s*carbon\s*\))?$|^gemini[-_ ]pro[-_ ]orchestrator$/i.test(name)) {
        return 'MODEL_PLACEHOLDER_M667';
    }
    if (/^(?:orchestrator|编排模型|编排器|协调器)(?:[\s_-]+argon|\s*\(\s*argon\s*\))$|^gemini[-_ ]pro[-_ ]orchestrator[-_ ]argon$/i.test(name)) {
        return 'MODEL_PLACEHOLDER_M681';
    }
    if (/^(?:orchestrator|编排模型|编排器|协调器)(?:[\s_-]+neon|\s*\(\s*neon\s*\))$|^gemini[-_ ]pro[-_ ]orchestrator[-_ ]neon$/i.test(name)) {
        return 'MODEL_PLACEHOLDER_M537';
    }
    return undefined;
}

// ─── Default Context Limits, Aliases, Pools & Fallback Names ─────────────────
// Packed as tab-delimited catalog strings (>=64B) so build-bundles.mjs includes
// them in the zero-dep Brotli dictionary while preserving exact insertion order.

const CONTEXT_LIMITS_CATALOG = `MODEL_PLACEHOLDER_M532\t511000
MODEL_PLACEHOLDER_M533\t511000
MODEL_PLACEHOLDER_M534\t511000
MODEL_PLACEHOLDER_M535\t511000
MODEL_PLACEHOLDER_M537\t511000
MODEL_PLACEHOLDER_M667\t511000
MODEL_PLACEHOLDER_M681\t511000
MODEL_PLACEHOLDER_M669\t511000
MODEL_PLACEHOLDER_M525\t511000
MODEL_PLACEHOLDER_M526\t511000
MODEL_PLACEHOLDER_M527\t511000
MODEL_PLACEHOLDER_M528\t511000
MODEL_PLACEHOLDER_M530\t511000
MODEL_PLACEHOLDER_M531\t511000
MODEL_PLACEHOLDER_M427\t511000
MODEL_PLACEHOLDER_M437\t511000
MODEL_PLACEHOLDER_M438\t511000
MODEL_PLACEHOLDER_M417\t511000
MODEL_PLACEHOLDER_M418\t511000
MODEL_PLACEHOLDER_M419\t511000
MODEL_PLACEHOLDER_M318\t255000
MODEL_PLACEHOLDER_M319\t255000
MODEL_PLACEHOLDER_M320\t255000
MODEL_PLACEHOLDER_M322\t255000
MODEL_PLACEHOLDER_M298\t255000
MODEL_PLACEHOLDER_M299\t255000
MODEL_PLACEHOLDER_M300\t255000
MODEL_PLACEHOLDER_M71\t255000
MODEL_PLACEHOLDER_M72\t255000
MODEL_PLACEHOLDER_M73\t255000
MODEL_PLACEHOLDER_M264\t255000
MODEL_PLACEHOLDER_M265\t255000
MODEL_PLACEHOLDER_M266\t255000
MODEL_PLACEHOLDER_M196\t255000
MODEL_PLACEHOLDER_M16\t127000
MODEL_PLACEHOLDER_M37\t127000
MODEL_PLACEHOLDER_M36\t127000
MODEL_PLACEHOLDER_M84\t255000
MODEL_PLACEHOLDER_M20\t255000
MODEL_PLACEHOLDER_M187\t255000
MODEL_PLACEHOLDER_M133\t127000
MODEL_PLACEHOLDER_M132\t127000
MODEL_PLACEHOLDER_M47\t127000
MODEL_PLACEHOLDER_M18\t127000
MODEL_PLACEHOLDER_M198\t127000
MODEL_PLACEHOLDER_M50\t127000
MODEL_GOOGLE_GEMINI_2_5_FLASH\t127000
MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE\t127000
MODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING\t127000
MODEL_PLACEHOLDER_M400\t255000
MODEL_PLACEHOLDER_M401\t255000
MODEL_PLACEHOLDER_M402\t255000
MODEL_PLACEHOLDER_M403\t255000
MODEL_PLACEHOLDER_M404\t255000
MODEL_PLACEHOLDER_M405\t255000
MODEL_PLACEHOLDER_M35\t159000
MODEL_PLACEHOLDER_M26\t159000
MODEL_OPENAI_GPT_OSS_120B_MEDIUM\t79000`;

export const DEFAULT_CONTEXT_LIMITS: Record<string, number> = Object.fromEntries(
    CONTEXT_LIMITS_CATALOG.split('\n').map(line => {
        const [k, v] = line.split('\t');
        return [k, Number(v)];
    }),
);

export const DEFAULT_CONTEXT_LIMIT = 159_000;

let modelDisplayNames: Record<string, string> = {};

const RESPONSE_MODEL_ALIASES_CATALOG = `gemini-pro-orchestrator\tMODEL_PLACEHOLDER_M667
gemini-pro-orchestrator-argon\tMODEL_PLACEHOLDER_M681
gemini-pro-orchestrator-neon\tMODEL_PLACEHOLDER_M537
gemini-flash-worker-agy\tMODEL_PLACEHOLDER_M669
gemini-nano-banana-3\tMODEL_PLACEHOLDER_M470
gemini-3.1-flash-image\tMODEL_PLACEHOLDER_M21
gemini-3.1-flash-image-preview\tMODEL_PLACEHOLDER_M21
gemini-4-neon-high\tMODEL_PLACEHOLDER_M532
gemini-4-neon-medium\tMODEL_PLACEHOLDER_M533
gemini-4-neon-low\tMODEL_PLACEHOLDER_M534
gemini-4-neon-xhigh\tMODEL_PLACEHOLDER_M535
gemini-4-hydrogen-high\tMODEL_PLACEHOLDER_M525
gemini-4-hydrogen-medium\tMODEL_PLACEHOLDER_M526
gemini-4-hydrogen-low\tMODEL_PLACEHOLDER_M527
gemini-4-hydrogen-xhigh\tMODEL_PLACEHOLDER_M528
gemini-4-hydrogen-tiered-high\tMODEL_PLACEHOLDER_M530
gemini-4-hydrogen-tiered-xhigh\tMODEL_PLACEHOLDER_M531
gemini-4-hydrogen-sonar\tMODEL_PLACEHOLDER_M578
gemini-4-carbon-high\tMODEL_PLACEHOLDER_M427
gemini-4-carbon-medium\tMODEL_PLACEHOLDER_M437
gemini-4-carbon-low\tMODEL_PLACEHOLDER_M438
gemini-4-argon-high\tMODEL_PLACEHOLDER_M417
gemini-4-argon-medium\tMODEL_PLACEHOLDER_M418
gemini-4-argon-low\tMODEL_PLACEHOLDER_M419
gemini-pro-default\tMODEL_PLACEHOLDER_M16
gemini-pro-agent\tMODEL_PLACEHOLDER_M16
gemini-3.1-pro-high\tMODEL_PLACEHOLDER_M37
gemini-3.1-pro-low\tMODEL_PLACEHOLDER_M36
gemini-3-flash-a\tMODEL_PLACEHOLDER_M132
gemini-3-flash-agent\tMODEL_PLACEHOLDER_M84
gemini-3-flash-b\tMODEL_PLACEHOLDER_M133
gemini-3.5-flash-low\tMODEL_PLACEHOLDER_M20
gemini-3.5-flash-lite\tMODEL_PLACEHOLDER_M198
gemini-3.1-flash-lite\tMODEL_PLACEHOLDER_M50
gemini-3-flash\tMODEL_PLACEHOLDER_M18
gemini-2.5-flash\tMODEL_GOOGLE_GEMINI_2_5_FLASH
gemini-2.5-flash-lite\tMODEL_GOOGLE_GEMINI_2_5_FLASH_LITE
gemini-2.5-flash-thinking\tMODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING
tab_flash_lite_preview\tMODEL_PLACEHOLDER_M19
tab_jump_flash_lite_preview\tMODEL_PLACEHOLDER_M28
gemini-3.8-flash-high\tMODEL_PLACEHOLDER_M318
gemini-3.8-flash-medium\tMODEL_PLACEHOLDER_M319
gemini-3.8-flash-low\tMODEL_PLACEHOLDER_M320
gemini-3.8-flash-tiered\tMODEL_PLACEHOLDER_M322
gemini-3.7-flash-high\tMODEL_PLACEHOLDER_M298
gemini-3.7-flash-medium\tMODEL_PLACEHOLDER_M299
gemini-3.7-flash-low\tMODEL_PLACEHOLDER_M300
gemini-3.6-flash-high\tMODEL_PLACEHOLDER_M71
gemini-3.6-flash-medium\tMODEL_PLACEHOLDER_M72
gemini-3.6-flash-low\tMODEL_PLACEHOLDER_M73
gemini-3.6-flash-tiered\tMODEL_PLACEHOLDER_M196
claude-opus-5-5-low\tMODEL_PLACEHOLDER_M400
claude-opus-5-5-medium\tMODEL_PLACEHOLDER_M401
claude-opus-5-5-high\tMODEL_PLACEHOLDER_M402
claude-sonnet-5-5-low\tMODEL_PLACEHOLDER_M403
claude-sonnet-5-5-medium\tMODEL_PLACEHOLDER_M404
claude-sonnet-5-5-high\tMODEL_PLACEHOLDER_M405
claude-opus-4-6-thinking\tMODEL_PLACEHOLDER_M26
claude-opus-4-6\tMODEL_PLACEHOLDER_M26
claude-sonnet-4-6\tMODEL_PLACEHOLDER_M35
gpt-oss-120b-medium\tMODEL_OPENAI_GPT_OSS_120B_MEDIUM
gpt-oss-120b\tMODEL_OPENAI_GPT_OSS_120B_MEDIUM`;

let responseModelAliases: Record<string, string> = Object.fromEntries(
    RESPONSE_MODEL_ALIASES_CATALOG.split('\n').map(line => line.split('\t') as [string, string]),
);
let showModelShortId = false;

// Format per row: id \t pool \t fallbackDisplayName
const MODEL_POOL_AND_NAME_CATALOG = `MODEL_PLACEHOLDER_M667\tgemini\tOrchestrator (Carbon)
MODEL_PLACEHOLDER_M681\tgemini\tOrchestrator (Argon)
MODEL_PLACEHOLDER_M537\tgemini\tOrchestrator (Neon)
MODEL_PLACEHOLDER_M669\tgemini\tGemini 4 Hydrogen (Orchestrator)
MODEL_PLACEHOLDER_M470\t\tNano Banana 3
MODEL_PLACEHOLDER_M21\t\tGemini 3.1 Flash Image
MODEL_PLACEHOLDER_M532\tgemini\tGemini 4 Neon (High)
MODEL_PLACEHOLDER_M533\tgemini\tGemini 4 Neon (Medium)
MODEL_PLACEHOLDER_M534\tgemini\tGemini 4 Neon (Low)
MODEL_PLACEHOLDER_M535\tgemini\tGemini 4 Neon (XHigh)
MODEL_PLACEHOLDER_M525\tgemini\tGemini 4 Hydrogen (High)
MODEL_PLACEHOLDER_M526\tgemini\tGemini 4 Hydrogen (Medium)
MODEL_PLACEHOLDER_M527\tgemini\tGemini 4 Hydrogen (Low)
MODEL_PLACEHOLDER_M528\tgemini\tGemini 4 Hydrogen (XHigh)
MODEL_PLACEHOLDER_M530\tgemini\tGemini 4 Hydrogen (Tiered High)
MODEL_PLACEHOLDER_M531\tgemini\tGemini 4 Hydrogen (Tiered XHigh)
MODEL_PLACEHOLDER_M578\tgemini\tGemini 4 Hydrogen (Sonar)
MODEL_PLACEHOLDER_M427\tgemini\tGemini 4 Carbon (High)
MODEL_PLACEHOLDER_M437\tgemini\tGemini 4 Carbon (Medium)
MODEL_PLACEHOLDER_M438\tgemini\tGemini 4 Carbon (Low)
MODEL_PLACEHOLDER_M417\tgemini\tGemini 4 Argon (High)
MODEL_PLACEHOLDER_M418\tgemini\tGemini 4 Argon (Medium)
MODEL_PLACEHOLDER_M419\tgemini\tGemini 4 Argon (Low)
MODEL_PLACEHOLDER_M16\tgemini\tGemini 3.1 Pro (High)
MODEL_PLACEHOLDER_M37\tgemini\tGemini 3.1 Pro (High)
MODEL_PLACEHOLDER_M36\tgemini\tGemini 3.1 Pro (Low)
MODEL_PLACEHOLDER_M318\tgemini\tGemini 3.8 Flash (High)
MODEL_PLACEHOLDER_M319\tgemini\tGemini 3.8 Flash (Medium)
MODEL_PLACEHOLDER_M320\tgemini\tGemini 3.8 Flash (Low)
MODEL_PLACEHOLDER_M322\tgemini\tGemini 3.8 Flash (Tiered)
MODEL_PLACEHOLDER_M298\tgemini\tGemini 3.7 Flash (High)
MODEL_PLACEHOLDER_M299\tgemini\tGemini 3.7 Flash (Medium)
MODEL_PLACEHOLDER_M300\tgemini\tGemini 3.7 Flash (Low)
MODEL_PLACEHOLDER_M71\tgemini\tGemini 3.6 Flash (High)
MODEL_PLACEHOLDER_M72\tgemini\tGemini 3.6 Flash (Medium)
MODEL_PLACEHOLDER_M73\tgemini\tGemini 3.6 Flash (Low)
MODEL_PLACEHOLDER_M264\tgemini\tGemini 3.6 Flash (High)
MODEL_PLACEHOLDER_M265\tgemini\tGemini 3.6 Flash (Medium)
MODEL_PLACEHOLDER_M266\tgemini\tGemini 3.6 Flash (Low)
MODEL_PLACEHOLDER_M196\tgemini\tGemini 3.6 Flash (Tiered)
MODEL_PLACEHOLDER_M133\tgemini\tGemini 3.5 Flash (High)
MODEL_PLACEHOLDER_M132\tgemini\tGemini 3.5 Flash (High)
MODEL_PLACEHOLDER_M187\tgemini\tGemini 3.5 Flash (Low)
MODEL_PLACEHOLDER_M20\tgemini\tGemini 3.5 Flash (Medium)
MODEL_PLACEHOLDER_M84\tgemini\tGemini 3.5 Flash (High)
MODEL_PLACEHOLDER_M47\tgemini\tGemini 3 Flash
MODEL_PLACEHOLDER_M18\tgemini\tGemini 3 Flash
MODEL_PLACEHOLDER_M198\tgemini\tGemini 3.5 Flash Lite
MODEL_PLACEHOLDER_M50\tgemini\tGemini 3.1 Flash Lite
MODEL_GOOGLE_GEMINI_2_5_FLASH\tgemini\tGemini 2.5 Flash
MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE\tgemini\tGemini 2.5 Flash Lite
MODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING\tgemini\tGemini 2.5 Flash (Thinking)
MODEL_PLACEHOLDER_M19\tgemini\tGemini Flash Lite (Tab)
MODEL_PLACEHOLDER_M28\tgemini\tGemini Flash Lite (Tab Jump)
MODEL_PLACEHOLDER_M400\tpremium\tClaude Opus 5.5 (Low)
MODEL_PLACEHOLDER_M401\tpremium\tClaude Opus 5.5 (Medium)
MODEL_PLACEHOLDER_M402\tpremium\tClaude Opus 5.5 (High)
MODEL_PLACEHOLDER_M403\tpremium\tClaude Sonnet 5.5 (Low)
MODEL_PLACEHOLDER_M404\tpremium\tClaude Sonnet 5.5 (Medium)
MODEL_PLACEHOLDER_M405\tpremium\tClaude Sonnet 5.5 (High)
MODEL_PLACEHOLDER_M35\tpremium\tClaude Sonnet 4.6 (Thinking)
MODEL_PLACEHOLDER_M26\tpremium\tClaude Opus 4.6 (Thinking)
MODEL_OPENAI_GPT_OSS_120B_MEDIUM\tpremium\tGPT-OSS 120B (Medium)`;

const KNOWN_QUOTA_POOLS: Record<string, string> = {};
const STATIC_MODEL_NAME_FALLBACKS: Record<string, string> = {};
for (const line of MODEL_POOL_AND_NAME_CATALOG.split('\n')) {
    const [id, pool, name] = line.split('\t');
    if (pool) { KNOWN_QUOTA_POOLS[id] = pool; }
    if (name) { STATIC_MODEL_NAME_FALLBACKS[id] = name; }
}

const ZH_ALIASES_CATALOG = `Gemini 3.8 Flash (高)\tMODEL_PLACEHOLDER_M318
Gemini 3.8 Flash (中)\tMODEL_PLACEHOLDER_M319
Gemini 3.8 Flash (低)\tMODEL_PLACEHOLDER_M320
Gemini 3.1 Pro (强)\tMODEL_PLACEHOLDER_M37
Gemini 3.1 Pro (弱)\tMODEL_PLACEHOLDER_M36
Claude Sonnet 4.6 (思考)\tMODEL_PLACEHOLDER_M35
Claude Opus 4.6 (思考)\tMODEL_PLACEHOLDER_M26
GPT-OSS 120B (中)\tMODEL_OPENAI_GPT_OSS_120B_MEDIUM`;

const ZH_MODEL_NAME_ALIASES: Record<string, string> = Object.fromEntries(
    ZH_ALIASES_CATALOG.split('\n').map(line => line.split('\t') as [string, string]),
);

// IDs superseded by an active model that shares the same display label.
// Reverse label lookups must prefer the active ID so chained cpLimit/spec
// lookups don't land on a stale (retired) spec.
const RETIRED_PLACEHOLDER_IDS = new Set<string>([
    'MODEL_PLACEHOLDER_M133',  // retired 3.5 Flash (High), replaced by M84
    'MODEL_PLACEHOLDER_M132',  // retired 3.5 Flash (High), replaced by M84
    'MODEL_PLACEHOLDER_M47',   // retired 3 Flash (older ID), superseded by M18
    'MODEL_PLACEHOLDER_M37',   // retired 3.1 Pro (High), replaced by M16
    // 3.6 Flash renumber (2026-08 live): the platform moved the three tiers off M264/M265/M266
    // onto M71/M72/M73. Both numbers share a display label, so the reverse label lookup must
    // prefer the active one — otherwise a fresh capture would resolve to a pre-renumber spec.
    'MODEL_PLACEHOLDER_M264',  // retired 3.6 Flash (High), renumbered to M71
    'MODEL_PLACEHOLDER_M265',  // retired 3.6 Flash (Medium), renumbered to M72
    'MODEL_PLACEHOLDER_M266',  // retired 3.6 Flash (Low), renumbered to M73
]);

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * 启发式智能未知大模型家族推导预测
 * Predict cpLimit, cpThreshold, and maxTokens based on model keywords.
 * Prevents unknown future models from blindly inheriting a generic 160K fallback.
 */
const mkLimitSpec = (cpLimit: number, cpThreshold: number, maxTokens: number, supportsThinking = true) => ({
    cpLimit,
    cpThreshold,
    maxTokens,
    supportsThinking,
});

const PLACEHOLDER_GUESS_GROUPS = `512000\t50000\t1048576\t1\tm532,m533,m534,m535,m537,m667,m681,m669,m525,m526,m527,m528,m530,m531,m427,m437,m438,m417,m418,m419
0\t0\t1048576\t1\tm578
256000\t50000\t1048576\t1\tm318,m319,m320
256000\t50000\t1000000\t1\tm400,m401,m402,m403,m404,m405
160000\t50000\t250000\t1\tm35,m26
128000\t50000\t1048576\t1\tm18,m50,m198,m16,m37,m36
0\t0\t16384\t0\tm19,m28
256000\t140000\t1048576\t1\tm322,m298,m299,m300,m71,m72,m73,m196,m84,m20,m187,m264,m265,m266,m133,m132`;

const PLACEHOLDER_GUESS_MAP: ReadonlyMap<string, ReturnType<typeof mkLimitSpec>> = (() => {
    const map = new Map<string, ReturnType<typeof mkLimitSpec>>();
    for (const row of PLACEHOLDER_GUESS_GROUPS.split('\n')) {
        const [cpL, cpT, maxT, think, ids] = row.split('\t');
        const spec = mkLimitSpec(Number(cpL), Number(cpT), Number(maxT), think === '1');
        for (const id of ids.split(',')) { map.set(id, spec); }
    }
    return map;
})();

export function guessContextLimitSpec(modelId: string): { cpLimit: number; cpThreshold: number; maxTokens: number; supportsThinking: boolean } {
    if (Object.hasOwn(Object.prototype, modelId.trim())) {
        return mkLimitSpec(0, 0, 0, false);
    }
    const imageSpec = getImageGenerationSpec(modelId);
    if (imageSpec) {
        return mkLimitSpec(imageSpec.cpLimit, imageSpec.cpThreshold, imageSpec.maxTokens, imageSpec.supportsThinking);
    }
    const extImageSlug = resolveKnownExternalImageSlug(modelId);
    if (extImageSlug) {
        const extMax = extImageSlug === 'gemini-nano-banana-2.1' ? 131072 : 65536;
        return mkLimitSpec(0, 0, extMax, false);
    }
    const idLower = modelId.toLowerCase();

    const placeholderMatch = idLower.match(/^model_placeholder_(m\d+)$/);
    if (placeholderMatch) {
        const hit = PLACEHOLDER_GUESS_MAP.get(placeholderMatch[1]);
        return hit ? { ...hit } : mkLimitSpec(0, 0, 0, false);
    }

    const normalizedGeminiName = idLower.trim().replace(/（/g, '(').replace(/）/g, ')');
    const coordinator = resolveOrchestratorAlias(normalizedGeminiName);
    const fourEffortGemini = normalizedGeminiName.match(FOUR_EFFORT_GEMINI_4_NAME_PATTERN);
    if (coordinator
        || ORCHESTRATOR_WORKER_NAME_PATTERN.test(normalizedGeminiName)
        || /^gemini[-_ ]4[-_ ]hydrogen[-_ ]tiered[-_ ](?:high|xhigh)$/.test(normalizedGeminiName)
        || fourEffortGemini || GEMINI_4_NAME_PATTERN.test(normalizedGeminiName)) {
        return mkLimitSpec(512000, 50000, 1048576);
    }
    if (/^gemini[-_ ]4[-_ ]hydrogen[-_ ]sonar$/.test(normalizedGeminiName)) {
        return mkLimitSpec(0, 0, 1048576);
    }
    if (/^gemini[\s_-]+3[._-]8[\s_-]+flash[\s_-]*\(?\s*(?:high|medium|low)\s*\)?$/.test(idLower)) {
        return mkLimitSpec(256000, 50000, 1048576);
    }
    if (/^gemini[\s_-]+3[._-](?:1|5)[\s_-]+flash[\s_-]+lite$/.test(normalizedGeminiName)) {
        return mkLimitSpec(128000, 50000, 1048576);
    }
    if (/^tab_(?:jump_)?flash_lite_preview$|^gemini[\s_-]+flash[\s_-]+lite[\s_-]*\(\s*tab(?:\s+jump)?\s*\)$/.test(normalizedGeminiName)) {
        return mkLimitSpec(0, 0, 16384, false);
    }

    if (idLower.includes('claude') || idLower.includes('opus') || idLower.includes('sonnet')) {
        return /(?:^|[-_\s])5[._-]5(?:$|[-_\s(])/.test(idLower)
            ? mkLimitSpec(256000, 50000, 1000000)
            : mkLimitSpec(160000, 50000, 250000);
    }
    if (idLower.includes('pro')) {
        return mkLimitSpec(128000, 50000, 1048576);
    }
    if (idLower.includes('flash') || idLower.includes('lite') || idLower.includes('unspecified')) {
        const versionMatch = idLower.match(/(\d+\.\d+)/) || idLower.match(/_(\d+)_(\d+)_/);
        const version = versionMatch
            ? parseFloat(versionMatch.length > 2 ? `${versionMatch[1]}.${versionMatch[2]}` : versionMatch[1])
            : NaN;
        if (!Number.isNaN(version) && version < 3.5) {
            return mkLimitSpec(128000, 50000, 1048576, false);
        }
        return mkLimitSpec(256000, 140000, 1048576);
    }
    if (idLower.includes('gpt') || idLower.includes('oss')) {
        return mkLimitSpec(80000, 50000, 131072);
    }
    return mkLimitSpec(0, 0, 0, false);
}

/**
 * Get the context limit for a model.
 */
export function getContextLimit(
    model: string,
    customLimits?: Record<string, number>
): number {
    // Image generation has a native capacity, but no inferred chat compression
    // limit. Never apply the text-model fallback or its -1K diagnostic offset.
    const imageSpec = getImageGenerationSpec(model);
    if (imageSpec) { return imageSpec.cpLimit > 0 ? imageSpec.cpLimit : imageSpec.maxTokens; }
    const extImageSlug = resolveKnownExternalImageSlug(model);
    if (extImageSlug) { return extImageSlug === 'gemini-nano-banana-2.1' ? 131072 : 65536; }
    const directLimit = ownValue(DEFAULT_CONTEXT_LIMITS, model);
    if (directLimit !== undefined) { return directLimit; }
    // Resolve raw catalog/responseModel names (e.g. 'gemini-3-flash') to their
    // registered placeholder so both name forms of one logical model return the
    // same limit. resolveModelId never calls back into getContextLimit — no cycle.
    const resolvedId = resolveModelId(model);
    const resolvedLimit = resolvedId ? ownValue(DEFAULT_CONTEXT_LIMITS, resolvedId) : undefined;
    if (resolvedLimit !== undefined) { return resolvedLimit; }
    const guessed = guessContextLimitSpec(model);
    return guessed.cpLimit > 0 ? (guessed.cpLimit - 1000) : DEFAULT_CONTEXT_LIMIT;
}

const liveCheckpointerOverrideIds = new Set<string>();
const liveCatalogSyncedIds = new Set<string>();

/** Clear live checkpointer/catalog sync provenance on backend reconnect or account switch. */
export function clearLiveModelSyncProvenance(): void {
    invalidateIdePollIdentity();
    liveCheckpointerOverrideIds.clear();
    liveCatalogSyncedIds.clear();
}

/**
 * Dynamically override context limits based on official checkpointer parameters.
 */
export function overrideContextLimits(overrides: Record<string, number>): void {
    for (const [model, limit] of Object.entries(overrides)) {
        if (limit > 0) {
            DEFAULT_CONTEXT_LIMITS[model] = limit;
            liveCheckpointerOverrideIds.add(model);
            const resolved = resolveModelId(model);
            if (resolved) {
                liveCheckpointerOverrideIds.add(resolved);
            }
        }
    }
}

/**
 * Apply a raw `GetAvailableModels` LS RPC payload via the shared `src/core/model-catalog-sync.ts`
 * parser, updating aliases, model specs, image-generation availability, and checkpointer limits.
 */
export function applyModelCatalogSync(
    resp: unknown,
    options?: { isInLivePicker?: (resolvedId: string) => boolean },
): ModelCatalogSyncResult {
    const syncOptions: ModelCatalogSyncOptions = {
        resolveKnownModelId: resolveModelId,
        getExistingSpec: (resolvedId) => ownValue(activeModelSpecs, resolvedId) ?? ownValue(CATALOG_ONLY_MODEL_SPECS, resolvedId),
        isInLivePicker: options?.isInLivePicker,
    };
    const result = parseAvailableModelsSyncPayload(resp, syncOptions);

    for (const entry of result.entries) {
        registerResponseModelAlias(entry.responseModelAlias, entry.resolvedId);
        updateModelSpec(entry.resolvedId, entry.specPatch);
        if (entry.specPatch.maxTokens && entry.specPatch.maxTokens > 0) {
            liveCatalogSyncedIds.add(entry.resolvedId);
        }
    }
    if (result.hasImageModelList) {
        setAvailableImageModelIds(result.imageModelIds);
    }
    if (Object.keys(result.contextLimitOverrides).length > 0) {
        overrideContextLimits(result.contextLimitOverrides);
    }
    return result;
}

/**
 * Resolve both compaction limit and native context limit with explicit provenance
 * (`live_checkpointer` / `live_catalog` / `static_verified` / `heuristic_guess` / `none`)
 * using the shared `resolveModelLimitsWithProvenance` contract.
 */
export function resolveModelContextLimits(
    model: string,
    options?: { explicitOverride?: number | null },
): ResolvedModelLimitsWithProvenance {
    const clean = (model || '').trim();
    const resolvedId = resolveModelId(clean) || clean;
    const imageSpec = getImageGenerationSpec(clean);
    const spec = imageSpec || (resolvedId ? (ownValue(activeModelSpecs, resolvedId) ?? ownValue(CATALOG_ONLY_MODEL_SPECS, resolvedId)) : undefined);
    const guessed = guessContextLimitSpec(resolvedId || clean);

    const hasLiveCp = Boolean(
        (resolvedId && liveCheckpointerOverrideIds.has(resolvedId))
        || (clean && liveCheckpointerOverrideIds.has(clean)),
    );
    const hasLiveCatalog = Boolean(
        (resolvedId && liveCatalogSyncedIds.has(resolvedId))
        || (clean && liveCatalogSyncedIds.has(clean)),
    );

    const defaultTableLimit = (resolvedId ? ownValue(DEFAULT_CONTEXT_LIMITS, resolvedId) : undefined)
        ?? (clean ? ownValue(DEFAULT_CONTEXT_LIMITS, clean) : undefined);
    const explicitNativeOnly = Boolean(
        (imageSpec && (!imageSpec.cpLimit || imageSpec.cpLimit <= 0))
        || (spec !== undefined && spec.cpLimit === 0 && spec.maxTokens > 0),
    );

    const liveCpLimit = hasLiveCp
        ? (defaultTableLimit && defaultTableLimit > 0
            ? defaultTableLimit
            : (spec && spec.cpLimit > 0 ? spec.cpLimit : null))
        : null;
    const liveCpThreshold = hasLiveCp && spec && spec.cpThreshold > 0 ? spec.cpThreshold : null;

    const staticCpLimit = spec
        ? spec.cpLimit
        : (!hasLiveCp && defaultTableLimit && defaultTableLimit > 0 ? defaultTableLimit : null);
    const staticCpThreshold = spec && spec.cpThreshold > 0 ? spec.cpThreshold : null;

    return resolveModelLimitsWithProvenance({
        customCompactionOverride: options?.explicitOverride ?? null,
        liveCheckpointerLimit: liveCpLimit,
        liveCheckpointerThreshold: liveCpThreshold,
        staticCompactionLimit: staticCpLimit,
        staticCompactionThreshold: staticCpThreshold,
        heuristicCompactionLimit: guessed.cpLimit > 0 ? guessed.cpLimit : null,
        heuristicCompactionThreshold: guessed.cpThreshold > 0 ? guessed.cpThreshold : null,
        liveNativeLimit: hasLiveCatalog && spec && spec.maxTokens > 0 ? spec.maxTokens : null,
        staticNativeLimit: !hasLiveCatalog && spec && spec.maxTokens > 0 ? spec.maxTokens : null,
        heuristicNativeLimit: guessed.maxTokens > 0 ? guessed.maxTokens : null,
        explicitNativeOnly,
    });
}

/**
 * Get display name for a model.
 * Returns the API-provided label, or the raw model ID if not yet loaded.
 */
export function getModelDisplayName(model: string): string {
    return ownValue(modelDisplayNames, model) || ownValue(STATIC_MODEL_NAME_FALLBACKS, model)
        || (isConcreteAliasTarget(model) ? ownValue(activeModelSpecs, model)?.displayName : '') || model || 'Unknown Model';
}

const FOUR_EFFORT_PICKER_LABELS: Record<string, readonly [string, string]> = {
    Low: ['Low', '低'],
    Medium: ['Medium', '中'],
    High: ['High', '高'],
    XHigh: ['Extra High', '超高'],
    Extra: ['Extra High', '超高'],
    'Extra High': ['Extra High', '超高'],
    'Tiered High': ['Tiered High', '分级高'],
    'Tiered XHigh': ['Tiered Extra High', '分级超高'],
    'Tiered Extra High': ['Tiered Extra High', '分级超高'],
};

/** Localize explicit picker effort suffixes for known model IDs without changing stored API labels. */
export function localizePickerEffortLabel(modelId: string, label: string, language: Language): string {
    if (!Object.hasOwn(activeModelSpecs, modelId) && !Object.hasOwn(CATALOG_ONLY_MODEL_SPECS, modelId)) { return label; }
    const match = label.match(/^(Gemini 4 (?:Neon|Hydrogen|Carbon|Argon)) \((Low|Medium|High|XHigh|Extra(?: High)?|Tiered (?:High|XHigh|Extra High))\)(\s+\(M\d+\))?$/);
    if (!match) { return label; }
    const [en, zh] = FOUR_EFFORT_PICKER_LABELS[match[2]];
    const effort = language === 'en' ? en : language === 'zh' ? zh : `${en} / ${zh}`;
    return `${match[1]} (${effort})${match[3] || ''}`;
}

/** Backward-compatible alias for localizePickerEffortLabel. */
export function localizeNeonPickerLabel(modelId: string, label: string, language: Language): string {
    return localizePickerEffortLabel(modelId, label, language);
}

/**
 * Extract a short diagnostic ID from a model placeholder.
 * e.g. MODEL_PLACEHOLDER_M16 → "M16", MODEL_OPENAI_GPT_OSS_120B_MEDIUM → "OSS-120B"
 */
export function getModelShortId(modelId: string): string {
    const direct = extractModelShortId(modelId);
    if (direct) { return direct; }
    const m = modelId.match(/MODEL_PLACEHOLDER_(M\d+)/);
    return m ? m[1] : '';
}

// A history can contain thousands of rows but only a handful of model identities.
// Cache successful and missing lookups for one catalog revision. Unknown telemetry
// must not make a long-lived sidecar retain arbitrarily many (or large) strings.
let catalogRevision = 0;
const MAX_LOOKUP_ENTRIES = 256;
const MAX_LOOKUP_NAME_LENGTH = 256;

export function memoizeCatalogLookup<T>(
    lookup: (name: string) => T,
    scope: 'catalog' | 'batch' = 'catalog',
): (name: string) => T {
    const results = new Map<string, T>();
    let revision = catalogRevision;
    let batchChars = 0;
    return name => {
        if (revision !== catalogRevision) {
            results.clear();
            batchChars = 0;
            revision = catalogRevision;
        }
        if (scope === 'catalog' && name.length > MAX_LOOKUP_NAME_LENGTH) { return lookup(name); }
        if (results.has(name)) { return results.get(name)!; }
        const result = lookup(name);
        if (scope === 'batch') {
            // A short-lived projection can reuse long labels within the same total
            // key budget. Keep its early hits when a long tail of unique names arrives.
            if (results.size >= MAX_LOOKUP_ENTRIES
                || batchChars + name.length > MAX_LOOKUP_ENTRIES * MAX_LOOKUP_NAME_LENGTH) { return result; }
            batchChars += name.length;
        } else if (results.size >= MAX_LOOKUP_ENTRIES) {
            results.clear();
        }
        results.set(name, result);
        return result;
    };
}

/**
 * Resolve a model ID or display label back to the canonical model ID.
 */
export const resolveModelId = memoizeCatalogLookup((modelOrDisplay: string): string | undefined => {
    const clean = modelOrDisplay.trim();
    if (!clean) { return undefined; }
    // Direct model ID match (API-registered or retired)
    if (ownValue(modelDisplayNames, clean) !== undefined || ownValue(STATIC_MODEL_NAME_FALLBACKS, clean) !== undefined
        || (isConcreteAliasTarget(clean) && ownValue(activeModelSpecs, clean) !== undefined)) { return clean; }
    // Reverse lookup: display label → model ID (prefer active over retired IDs so
    // chained cpLimit/spec lookups don't land on a stale spec — see RETIRED_PLACEHOLDER_IDS).
    let retiredMatch: string | undefined;
    for (const [modelId, label] of Object.entries(modelDisplayNames)) {
        if (label === clean) {
            if (!RETIRED_PLACEHOLDER_IDS.has(modelId)) { return modelId; }
            retiredMatch = retiredMatch ?? modelId;
        }
    }
    // Reverse lookup: legacy display label → model ID (persisted data migration)
    for (const [modelId, label] of Object.entries(STATIC_MODEL_NAME_FALLBACKS)) {
        if (label === clean) {
            if (!RETIRED_PLACEHOLDER_IDS.has(modelId)) { return modelId; }
            retiredMatch = retiredMatch ?? modelId;
        }
    }
    if (retiredMatch) { return retiredMatch; }
    // responseModel alias lookup (e.g. "gemini-pro-default" → "MODEL_PLACEHOLDER_M16")
    const fromResponseModel = ownValue(responseModelAliases, clean);
    if (fromResponseModel) { return fromResponseModel; }
    // These are single identities, not effort tiers; do not accept suffix variants.
    const orchestratorId = resolveOrchestratorAlias(clean);
    if (orchestratorId) { return orchestratorId; }
    if (ORCHESTRATOR_WORKER_NAME_PATTERN.test(clean.replace(/（/g, '(').replace(/）/g, ')'))) { return 'MODEL_PLACEHOLDER_M669'; }
    // Legacy Chinese name fallback (pre-v1.16 persisted data migration)
    const legacyId = ownValue(ZH_MODEL_NAME_ALIASES, clean);
    if (legacyId) { return legacyId; }
    // Accept readable/localized tiers and both catalog decimal spellings. A bare
    // human label defaults to Medium, as in the IDE picker. A bare responseModel
    // such as "claude-opus-5-5" intentionally has no tier: the backend can share it
    // across efforts, so it must never override a concrete chatModel/trajectory ID.
    const claude55 = clean.replace(/[（]/g, '(').replace(/[）]/g, ')').match(
        /^claude[\s_-]+(opus|sonnet)[\s_-]+5[._-]5(?:[\s_-]*\(?\s*(low|medium|high|低|中|高)\s*\)?)?$/i,
    );
    if (claude55 && (claude55[2] || /\s/.test(clean))) {
        const tier = (claude55[2] || 'medium').toLowerCase();
        const offset = tier === 'low' || tier === '低' ? 0 : tier === 'high' || tier === '高' ? 2 : 1;
        return `MODEL_PLACEHOLDER_M${(claude55[1].toLowerCase() === 'opus' ? 400 : 403) + offset}`;
    }
    // Gemini 4 effort is part of its identity. A shared family responseModel must
    // remain unassigned: guessing a tier would merge distinct effort telemetry.
    const geminiName = clean.replace(/（/g, '(').replace(/）/g, ')');
    const gemini4 = geminiName.match(FOUR_EFFORT_GEMINI_4_NAME_PATTERN) || geminiName.match(GEMINI_4_NAME_PATTERN);
    if (gemini4 && (gemini4[2] || gemini4[3])) {
        const canonicalTier = (raw: string): 'low' | 'medium' | 'high' | 'xhigh' => {
            const t = raw.toLowerCase();
            if (t === 'low' || t === '低') { return 'low'; }
            if (t === 'medium' || t === '中') { return 'medium'; }
            if (t === 'high' || t === '高') { return 'high'; }
            return 'xhigh';
        };
        const tier = canonicalTier(gemini4[2] || gemini4[3]);
        // Reject contradictory bilingual labels such as "(High / 低)".
        if (!gemini4[4] || canonicalTier(gemini4[4]) === tier) {
            if (gemini4[1].toLowerCase() === 'neon') {
                if (tier === 'low') { return 'MODEL_PLACEHOLDER_M534'; }
                if (tier === 'medium') { return 'MODEL_PLACEHOLDER_M533'; }
                if (tier === 'high') { return 'MODEL_PLACEHOLDER_M532'; }
                return 'MODEL_PLACEHOLDER_M535';
            }
            if (gemini4[1].toLowerCase() === 'hydrogen') {
                if (tier === 'low') { return 'MODEL_PLACEHOLDER_M527'; }
                if (tier === 'medium') { return 'MODEL_PLACEHOLDER_M526'; }
                if (tier === 'high') { return 'MODEL_PLACEHOLDER_M525'; }
                return 'MODEL_PLACEHOLDER_M528';
            }
            if (gemini4[1].toLowerCase() === 'carbon') {
                return tier === 'high' ? 'MODEL_PLACEHOLDER_M427'
                    : tier === 'medium' ? 'MODEL_PLACEHOLDER_M437'
                    : 'MODEL_PLACEHOLDER_M438';
            }
            return tier === 'high' ? 'MODEL_PLACEHOLDER_M417'
                : tier === 'medium' ? 'MODEL_PLACEHOLDER_M418'
                : 'MODEL_PLACEHOLDER_M419';
        }
    }
    // Strip trailing diagnostic suffix "(Mxx)" and retry — handles persisted keys
    // that include the short ID appended by normalizeModelDisplayName()
    const suffixStripped = clean.replace(/（/g, '(').replace(/）/g, ')').replace(/\s*\(M\d+\)$/, '').replace(/\s*\(OSS-120B\)$/, '');
    if (suffixStripped !== clean && suffixStripped) {
        return resolveModelId(suffixStripped);
    }
    return undefined;
});

/**
 * Exact allowlist of official historical/API Nano Banana & Gemini Image catalog slugs
 * without a local `MODEL_PLACEHOLDER_*` entry. Strictly exact catalog IDs — NEVER
 * substring `'image'` matching — so vision-only or unrelated slugs stay false.
 */
export const KNOWN_EXTERNAL_IMAGE_MODEL_SLUGS: Readonly<Record<string, string>> = Object.freeze({
    'gemini-nano-banana-2.1': 'Nano Banana 2.1',
    'gemini-3.1-flash-lite-image': 'Gemini 3.1 Flash Lite Image',
    'gemini-3-pro-image': 'Nano Banana Pro',
    'gemini-3-pro-image-preview': 'Nano Banana Pro',
    'gemini-2.5-flash-image': 'Gemini 2.5 Flash Image',
    'gemini-2.5-flash-image-preview': 'Gemini 2.5 Flash Image',
    'gemini-3.1-flash-image-preview': 'Gemini 3.1 Flash Image',
});

function resolveKnownExternalImageSlug(raw: string): string | null {
    const lower = (raw || '').trim().toLowerCase();
    if (!lower) { return null; }
    return Object.hasOwn(KNOWN_EXTERNAL_IMAGE_MODEL_SLUGS, lower) ? lower : null;
}

/** Format known bare multi-tier backend responseModel slugs without inventing an effort tier ID. */
function formatKnownBareFamilySlug(clean: string): string | null {
    const externalImageSlug = resolveKnownExternalImageSlug(clean);
    if (externalImageSlug) {
        return KNOWN_EXTERNAL_IMAGE_MODEL_SLUGS[externalImageSlug];
    }
    const g4 = clean.match(/^gemini-4-(neon|hydrogen|carbon|argon)$/i);
    if (g4) {
        const fam = g4[1].charAt(0).toUpperCase() + g4[1].slice(1).toLowerCase();
        return `Gemini 4 ${fam}`;
    }
    const gFlash = clean.match(/^gemini-(3\.(?:8|7|6|5))-flash$/i);
    if (gFlash) {
        return `Gemini ${gFlash[1]} Flash`;
    }
    if (/^gemini-3\.1-pro$/i.test(clean)) {
        return 'Gemini 3.1 Pro';
    }
    const c55 = clean.match(/^claude-(opus|sonnet)-5[.-]5$/i);
    if (c55) {
        const fam = c55[1].charAt(0).toUpperCase() + c55[1].slice(1).toLowerCase();
        return `Claude ${fam} 5.5`;
    }
    return null;
}

/**
 * Normalize a model ID or display label to the canonical display name.
 * Unknown values are returned unchanged.
 */
export function normalizeModelDisplayName(modelOrDisplay: string): string {
    const clean = modelOrDisplay.trim();
    if (!clean) { return ''; }
    const modelId = resolveModelId(clean);
    if (!modelId) { return formatKnownBareFamilySlug(clean) || clean; }
    const displayName = getModelDisplayName(modelId);
    const shortId = getModelShortId(modelId);
    // Append diagnostic short ID when enabled and display name is resolved
    if (showModelShortId && shortId && displayName !== modelId && !displayName.includes(`(${shortId})`)) {
        return `${displayName} (${shortId})`;
    }
    return displayName;
}

/**
 * Get the base display name WITHOUT the diagnostic (Mxx) suffix.
 * Used as a stable aggregation key for cost/pricing merging, so that the
 * same model under different internal IDs (e.g. M37 and M16 both being
 * "Gemini 3.1 Pro (High)") can be merged into a single cost row.
 */
export function getModelBaseName(modelOrDisplay: string): string {
    const clean = modelOrDisplay.trim();
    if (!clean) { return ''; }
    const modelId = resolveModelId(clean);
    if (!modelId) { return formatKnownBareFamilySlug(clean) || clean; }
    return getModelDisplayName(modelId);
}

/**
 * Return a stable quota-pool key for models known to share quota.
 * Falls back to resetTime/modelId for unknown future models.
 */
export function getQuotaPoolKey(modelId: string, resetTime?: string): string {
    const imageSpec = getImageGenerationSpec(modelId);
    if (imageSpec) { return `image:${imageSpec.placeholderId}`; }
    const externalImageSlug = resolveKnownExternalImageSlug(modelId);
    if (externalImageSlug) { return `image:${externalImageSlug}`; }
    const fixedPool = ownValue(KNOWN_QUOTA_POOLS, modelId);
    if (fixedPool) {
        return fixedPool;
    }
    // Bare Claude 5.5 response names identify the shared pool even though they do
    // not identify an effort tier (see resolveModelId). Explicit Orchestrator UI
    // labels referencing Claude 5.5 also consume the Claude/GPT premium pool.
    const trimmed = modelId.trim().replace(/（/g, '(').replace(/）/g, ')');
    if (/^claude-(?:opus|sonnet)-5[.-]5$/i.test(trimmed)) { return 'premium'; }
    if (/^(?:orchestrator|编排模型|编排器|协调器)[\s_-]*\(?\s*claude[\s_-]+(?:opus|sonnet)[\s_-]+5[._-]5/i.test(trimmed)) { return 'premium'; }
    if (GEMINI_4_FAMILY_PATTERN.test(trimmed)) { return 'gemini'; }
    if (/^gemini-(?:3[._-](?:8|7|6|5)-flash|3[._-]1-pro|2[._-]5-flash)$/i.test(trimmed)) { return 'gemini'; }
    // KNOWN_QUOTA_POOLS is keyed by placeholder ID, but callers also hold catalog model_ids
    // ('gemini-3.7-flash-high') and display labels ('Gemini 3.7 Flash (High)'). Without this
    // normalization those forms silently fall through to the resetTime branch — and resetTime is a
    // poor pool key: it drifts. Probed 2026-08-14, the same models reported 23:27:33 via
    // GetUserStatus and 23:31:25 via GetAvailableModels minutes apart, so two members of one pool
    // recorded from different samples land in different buckets and one shared Gemini quota renders
    // as several phantom pools.
    const resolvedId = resolveModelId(modelId);
    if (resolvedId) {
        const resolvedPool = ownValue(KNOWN_QUOTA_POOLS, resolvedId);
        if (resolvedPool) {
            return resolvedPool;
        }
    }

    // A provider alone is not a quota contract: orchestrators can use the same
    // backend while retaining their own allowance. Preserve future/renumbered
    // branded chat tiers only when their effort-specific catalog and provider agree;
    // arbitrary live display labels must not manufacture family membership.
    const specKey = resolvedId || modelId;
    const spec = specKey.includes('UNSPECIFIED') ? undefined : (ownValue(activeModelSpecs, specKey) ?? ownValue(CATALOG_ONLY_MODEL_SPECS, specKey));
    const provider = (spec?.apiProvider || '').replace(/^API_PROVIDER_/i, '').toUpperCase();
    const catalog = spec?.modelId.trim() || '';
    const hasChatEffort = /[-_\s](?:low|medium|high|xhigh|extra(?:[-_\s]high)?)$/i.test(catalog);
    if (hasChatEffort && /^gemini[-_\s]/i.test(catalog) && /^(?:GOOGLE(?:_GEMINI)?|GEMINI)$/.test(provider)) { return 'gemini'; }
    if (hasChatEffort && /^claude[-_\s]/i.test(catalog) && /^ANTHROPIC(?:_VERTEX)?$/.test(provider)) { return 'premium'; }
    if (hasChatEffort && /^gpt[-_\s]oss[-_\s]/i.test(catalog) && /^OPENAI(?:_VERTEX)?$/.test(provider)) { return 'premium'; }
    // Keep the legacy reset-time fallback for callers that explicitly request it;
    // the model quota UI omits resetTime and keeps unverified models independent.
    return resetTime || modelId;
}

/**
 * Expand a list of model IDs or display labels to include all known members of any shared
 * named quota pool (`'gemini'` / `'premium'`) they belong to, so catalog-only models
 * (e.g. `M530` Gemini 4 Hydrogen Tiered High, `M578` Sonar, `M50`/`M198` Flash Lite)
 * never escape quota-reset archival when picker-only model lists trigger a reset.
 */
export function expandKnownQuotaPoolModelIds(
    modelsOrLabels: readonly string[],
): { modelIds: Set<string>; sharedPools: Set<string> } {
    const modelIds = new Set<string>();
    const sharedPools = new Set<string>();
    for (const raw of modelsOrLabels) {
        const clean = (raw || '').trim();
        if (!clean) { continue; }
        const resolved = resolveModelId(clean) || clean;
        modelIds.add(resolved);
        const pool = getQuotaPoolKey(clean);
        if (pool === 'gemini' || pool === 'premium') {
            sharedPools.add(pool);
        }
    }
    if (sharedPools.size > 0) {
        for (const [id, pool] of Object.entries(KNOWN_QUOTA_POOLS)) {
            if (sharedPools.has(pool)) {
                modelIds.add(id);
            }
        }
    }
    return { modelIds, sharedPools };
}

// ─── Model Config from GetUserStatus ─────────────────────────────────────────

export interface QuotaInfo {
    remainingFraction: number;
    resetTime: string;
}

export interface GroupedModelThinkingLevel {
    thinkingSuffix: string;
    thinkingDisplayName: string;
}

export interface GroupedModelInfo {
    displayName: string;
    supportedThinkingLevels: GroupedModelThinkingLevel[];
    defaultThinkingSuffix?: string;
}

export interface ModelConfig {
    model: string;
    label: string;
    supportsImages: boolean;
    quotaInfo?: QuotaInfo;
    allowedTiers: string[];
    tagTitle?: string;
    tagDescription?: string;
    modelId?: string;
    mimeTypeCount: number;
    isRecommended: boolean;
    supportedMimeTypes: string[];
}

export interface PlanLimits {
    maxNumChatInputTokens: number | null;
    maxNumPremiumChatMessages: number | null;
    maxCustomChatInstructionCharacters: number | null;
    maxNumPinnedContextItems: number | null;
    maxLocalIndexSize: number | null;
    monthlyFlexCreditPurchaseAmount: number | null;
}

export interface TeamConfig {
    allowMcpServers: boolean;
    allowAutoRunCommands: boolean;
    allowBrowserExperimentalFeatures: boolean;
}

export interface CreditInfo {
    creditType: string;
    creditAmount: number | null;
    minimumCreditAmountForUsage: number;
}

export interface UserStatusInfo {
    name: string;
    email: string;
    planName: string;
    teamsTier: string;
    userTierName: string;
    userTierId: string;
    defaultModelLabel: string;
    planLimits: PlanLimits;
    teamConfig: TeamConfig;
    availableCredits: CreditInfo[];
    // Feature flags
    canBuyMoreCredits: boolean;
    browserEnabled: boolean;
    cascadeWebSearchEnabled: boolean;
    knowledgeBaseEnabled: boolean;
    canGenerateCommitMessages: boolean;
    cascadeCanAutoRunCommands: boolean;
    canAllowCascadeInBackground: boolean;
    hasAutocompleteFastMode: boolean;
    allowStickyPremiumModels: boolean;
    allowPremiumCommandModels: boolean;
    hasTabToJump: boolean;
    canCustomizeAppIcon: boolean;
    // ─── Deep-mined fields (discovered via diag-deep-mine-profile) ────────
    /** Tier description from userTier.description (e.g. "Google AI Ultra") */
    userTierDescription: string;
    /** Subscription status text from userTier.upgradeSubscriptionText */
    upgradeSubscriptionText: string;
    /** LS recommended model sort order from clientModelSorts */
    modelSortOrder: string[];
    /** Raw LS GetUserStatus response — for diagnostic Raw Data panel */
    _rawResponse?: Record<string, unknown>;
}

export interface FullUserStatus {
    configs: ModelConfig[];
    userInfo: UserStatusInfo | null;
    /** Grouped thinking-level families from cascadeModelConfigData.groupedModels */
    groupedModels?: Record<string, GroupedModelInfo>;
    /** Raw LS response for diagnostic / transparency display */
    rawResponse?: Record<string, unknown>;
}

/**
 * Populate model display names from LS API model configs.
 * Always overwrites — the API `label` field is the single source of truth.
 */
export function updateModelDisplayNames(
    configs: ModelConfig[],
    opts: { authoritative?: boolean } = {},
): void {
    // Polls often repeat an entire live catalog. Keep derived lookups only
    // for a complete, nonempty match in reverse-lookup order. Even an empty
    // replacement of an empty table is an explicit reset.
    if (opts.authoritative && configs.length) {
        const keys = Object.keys(modelDisplayNames);
        if (keys.length === configs.length && keys.every((key, i) => {
            const { model, label } = configs[i];
            return !!model && key === model && typeof label === 'string' && !!label && modelDisplayNames[key] === label;
        })) { return; }
    }
    catalogRevision++;
    // An authoritative update comes from a live language-server fetch and REPLACES the table, because
    // the reverse label lookup below iterates in insertion order and returns the first non-retired
    // match. Merging instead would let an identifier read off disk — persisted before a platform
    // renumber, and not yet known to be retired — outrank the live one for a whole session, and that
    // wrong ID then chains into getContextLimit() and getQuotaPoolKey(). Retired IDs stay resolvable
    // regardless: they live in STATIC_MODEL_NAME_FALLBACKS, which this never touches.
    if (opts.authoritative) {
        modelDisplayNames = {};
    }
    for (const c of configs) {
        if (c.model && c.label) {
            modelDisplayNames[c.model] = c.label;
        }
    }
}

function isConcreteAliasTarget(modelId: string): boolean {
    return isPlatformModelId(modelId);
}

/**
 * Register a responseModel → placeholder ID alias.
 * Called from GM data processing when we discover the mapping.
 * e.g. registerResponseModelAlias('gemini-pro-default', 'MODEL_PLACEHOLDER_M16')
 * Allows resolveModelId('gemini-pro-default') → 'MODEL_PLACEHOLDER_M16' → "Gemini 3.1 Pro (High)"
 */
export function registerResponseModelAlias(responseModel: string, placeholderId: string): void {
    const responseKey = responseModel.trim();
    const target = placeholderId.trim();
    if (!responseKey || !target || responseKey === target || !isConcreteAliasTarget(target)) {
        return;
    }
    if (/^claude-(?:opus|sonnet)-5[.-]5$/i.test(responseKey)
        || GEMINI_4_FAMILY_PATTERN.test(responseKey)) { return; }
    // Resolve all known spellings before learning a telemetry alias. Checking
    // only the raw key lets case/localization variants override a known effort.
    // Live labels retain the resolver's precedence during a platform renumber.
    const existing = resolveModelId(responseKey);
    if (existing && existing !== target) {
        // responseModel can be less stable than chatModel.model; do not let one
        // conflicting sample remap all future response-only records.
        return;
    }
    if (ownValue(responseModelAliases, responseKey) !== target) {
        responseModelAliases[responseKey] = target;
        catalogRevision++;
    }
}

/**
 * Enable/disable the diagnostic short ID suffix on normalizeModelDisplayName().
 * When enabled, model names display as "Gemini 3.1 Pro (High) (M16)" etc.
 */
export function setShowModelShortId(enabled: boolean): void {
    showModelShortId = enabled;
}

/** Check whether the diagnostic short ID suffix is currently enabled. */
export function isShowModelShortId(): boolean {
    return showModelShortId;
}

export interface ModelSpec {
    modelId: string;
    placeholderId: string;
    displayName: string;
    apiProvider: string;
    /** Explicit catalog capability; accepting image inputs does not imply generation. */
    isImageGeneration?: boolean;
    /** Image-tool catalogs may omit thinking capabilities even when the public API supports them. */
    thinkingCapabilityReported?: boolean;
    maxTokens: number;
    maxOutputTokens: number;
    thinkingBudget: number;
    supportsThinking: boolean;
    /** Adaptive thinking is independent of a fixed token budget. */
    supportsAdaptiveThinking?: boolean;
    /** Platform effort level: 1 = Low, 2 = Medium, 3 = High, 100 = XHigh (Extra High). */
    thinkingLevel?: number;
    /** Configured delegation target, not evidence that a particular call used it. */
    executionModelId?: string;
    cpLimit: number;
    cpThreshold: number;
}

// Format per row: placeholderId \t modelId \t displayName \t provider(G|A|O) \t maxTokens \t maxOut \t budget \t think(0|1) \t cpLimit \t cpThresh \t level \t flags(I=image+noThinkCap,D=adaptive,E:<id>=exec)
const ACTIVE_SPECS_CATALOG = `MODEL_PLACEHOLDER_M470\tgemini-nano-banana-3\tNano Banana 3\tG\t131072\t65536\t0\t0\t0\t0\t\tI
MODEL_PLACEHOLDER_M21\tgemini-3.1-flash-image\tGemini 3.1 Flash Image\tG\t65536\t65536\t0\t0\t0\t0\t\tI
MODEL_PLACEHOLDER_M537\tgemini-pro-orchestrator-neon\tOrchestrator (Neon)\tG\t1048576\t262144\t0\t1\t512000\t50000\t100\tE:MODEL_PLACEHOLDER_M669
MODEL_PLACEHOLDER_M667\tgemini-pro-orchestrator\tOrchestrator (Carbon)\tG\t1048576\t262144\t0\t1\t512000\t50000\t3\tE:MODEL_PLACEHOLDER_M669
MODEL_PLACEHOLDER_M681\tgemini-pro-orchestrator-argon\tOrchestrator (Argon)\tG\t1048576\t65536\t0\t1\t512000\t50000\t3\tE:MODEL_PLACEHOLDER_M669
MODEL_PLACEHOLDER_M669\tgemini-flash-worker-agy\tGemini 4 Hydrogen (Orchestrator)\tG\t1048576\t262144\t0\t1\t512000\t50000\t100\t
MODEL_PLACEHOLDER_M532\tgemini-4-neon-high\tGemini 4 Neon (High)\tG\t1048576\t262144\t0\t1\t512000\t50000\t3\t
MODEL_PLACEHOLDER_M533\tgemini-4-neon-medium\tGemini 4 Neon (Medium)\tG\t1048576\t262144\t0\t1\t512000\t50000\t2\t
MODEL_PLACEHOLDER_M534\tgemini-4-neon-low\tGemini 4 Neon (Low)\tG\t1048576\t262144\t0\t1\t512000\t50000\t1\t
MODEL_PLACEHOLDER_M535\tgemini-4-neon-xhigh\tGemini 4 Neon (XHigh)\tG\t1048576\t262144\t0\t1\t512000\t50000\t100\t
MODEL_PLACEHOLDER_M525\tgemini-4-hydrogen-high\tGemini 4 Hydrogen (High)\tG\t1048576\t262144\t0\t1\t512000\t50000\t3\t
MODEL_PLACEHOLDER_M526\tgemini-4-hydrogen-medium\tGemini 4 Hydrogen (Medium)\tG\t1048576\t262144\t0\t1\t512000\t50000\t2\t
MODEL_PLACEHOLDER_M527\tgemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)\tG\t1048576\t262144\t0\t1\t512000\t50000\t1\t
MODEL_PLACEHOLDER_M528\tgemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)\tG\t1048576\t262144\t0\t1\t512000\t50000\t100\t
MODEL_PLACEHOLDER_M427\tgemini-4-carbon-high\tGemini 4 Carbon (High)\tG\t1048576\t262144\t0\t1\t512000\t50000\t3\t
MODEL_PLACEHOLDER_M437\tgemini-4-carbon-medium\tGemini 4 Carbon (Medium)\tG\t1048576\t262144\t0\t1\t512000\t50000\t2\t
MODEL_PLACEHOLDER_M438\tgemini-4-carbon-low\tGemini 4 Carbon (Low)\tG\t1048576\t262144\t0\t1\t512000\t50000\t1\t
MODEL_PLACEHOLDER_M417\tgemini-4-argon-high\tGemini 4 Argon (High)\tG\t1048576\t65536\t0\t1\t512000\t50000\t3\t
MODEL_PLACEHOLDER_M418\tgemini-4-argon-medium\tGemini 4 Argon (Medium)\tG\t1048576\t65536\t0\t1\t512000\t50000\t2\t
MODEL_PLACEHOLDER_M419\tgemini-4-argon-low\tGemini 4 Argon (Low)\tG\t1048576\t65536\t0\t1\t512000\t50000\t1\t
MODEL_PLACEHOLDER_M318\tgemini-3.8-flash-high\tGemini 3.8 Flash (High)\tG\t1048576\t65536\t0\t1\t256000\t50000\t3\t
MODEL_PLACEHOLDER_M319\tgemini-3.8-flash-medium\tGemini 3.8 Flash (Medium)\tG\t1048576\t65536\t0\t1\t256000\t50000\t2\t
MODEL_PLACEHOLDER_M320\tgemini-3.8-flash-low\tGemini 3.8 Flash (Low)\tG\t1048576\t65536\t0\t1\t256000\t50000\t1\t
MODEL_PLACEHOLDER_M298\tgemini-3.7-flash-high\tGemini 3.7 Flash (High)\tG\t1048576\t65536\t-1\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M299\tgemini-3.7-flash-medium\tGemini 3.7 Flash (Medium)\tG\t1048576\t65536\t4000\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M300\tgemini-3.7-flash-low\tGemini 3.7 Flash (Low)\tG\t1048576\t65536\t1000\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M71\tgemini-3.6-flash-high\tGemini 3.6 Flash (High)\tG\t1048576\t65536\t-1\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M72\tgemini-3.6-flash-medium\tGemini 3.6 Flash (Medium)\tG\t1048576\t65536\t4000\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M73\tgemini-3.6-flash-low\tGemini 3.6 Flash (Low)\tG\t1048576\t65536\t1000\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M84\tgemini-3-flash-agent\tGemini 3.5 Flash (High)\tG\t1048576\t65536\t-1\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M133\tgemini-3-flash-agent\tGemini 3.5 Flash (High)\tG\t1048576\t65536\t0\t0\t128000\t50000\t\t
MODEL_PLACEHOLDER_M20\tgemini-3.5-flash-low\tGemini 3.5 Flash (Medium)\tG\t1048576\t65536\t4000\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M187\tgemini-3.5-flash-extra-low\tGemini 3.5 Flash (Low)\tG\t1048576\t65536\t1000\t1\t256000\t140000\t\t
MODEL_UNSPECIFIED\tgemini-3.5-flash-extra-low (UNSPECIFIED)\tGemini 3.5 Flash (Low)\tG\t1048576\t65536\t1000\t1\t256000\t140000\t\t
MODEL_PLACEHOLDER_M16\tgemini-pro-agent\tGemini 3.1 Pro (High)\tG\t1048576\t65535\t10001\t1\t128000\t50000\t\t
MODEL_PLACEHOLDER_M36\tgemini-3.1-pro-low\tGemini 3.1 Pro (Low)\tG\t1048576\t65535\t1001\t1\t128000\t50000\t\t
MODEL_PLACEHOLDER_M400\tclaude-opus-5-5-low\tClaude Opus 5.5 (Low)\tA\t1000000\t128000\t0\t1\t256000\t50000\t1\tD
MODEL_PLACEHOLDER_M401\tclaude-opus-5-5-medium\tClaude Opus 5.5 (Medium)\tA\t1000000\t128000\t0\t1\t256000\t50000\t2\tD
MODEL_PLACEHOLDER_M402\tclaude-opus-5-5-high\tClaude Opus 5.5 (High)\tA\t1000000\t128000\t0\t1\t256000\t50000\t3\tD
MODEL_PLACEHOLDER_M403\tclaude-sonnet-5-5-low\tClaude Sonnet 5.5 (Low)\tA\t1000000\t128000\t0\t1\t256000\t50000\t1\tD
MODEL_PLACEHOLDER_M404\tclaude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)\tA\t1000000\t128000\t0\t1\t256000\t50000\t2\tD
MODEL_PLACEHOLDER_M405\tclaude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)\tA\t1000000\t128000\t0\t1\t256000\t50000\t3\tD
MODEL_PLACEHOLDER_M35\tclaude-sonnet-4-6\tClaude Sonnet 4.6 (Thinking)\tA\t250000\t64000\t1024\t1\t160000\t50000\t\t
MODEL_PLACEHOLDER_M26\tclaude-opus-4-6-thinking\tClaude Opus 4.6 (Thinking)\tA\t250000\t64000\t1024\t1\t160000\t50000\t\t
MODEL_OPENAI_GPT_OSS_120B_MEDIUM\tgpt-oss-120b-medium\tGPT-OSS 120B (Medium)\tO\t131072\t32768\t8192\t1\t80000\t50000\t\t`;

const CATALOG_ONLY_SPECS_RAW = `MODEL_PLACEHOLDER_M530\tgemini-4-hydrogen-tiered-high\tGemini 4 Hydrogen (Tiered High)\tG\t1048576\t262144\t0\t1\t512000\t50000\t3\t
MODEL_PLACEHOLDER_M531\tgemini-4-hydrogen-tiered-xhigh\tGemini 4 Hydrogen (Tiered XHigh)\tG\t1048576\t262144\t0\t1\t512000\t50000\t100\t
MODEL_PLACEHOLDER_M578\tgemini-4-hydrogen-sonar\tGemini 4 Hydrogen (Sonar)\tG\t1048576\t65536\t0\t1\t0\t0\t1\t
MODEL_PLACEHOLDER_M322\tgemini-3.8-flash-tiered\tGemini 3.8 Flash (Tiered)\tG\t1048576\t65536\t0\t1\t256000\t50000\t3\t
MODEL_PLACEHOLDER_M198\tgemini-3.5-flash-lite\tGemini 3.5 Flash Lite\tG\t1048576\t65535\t0\t1\t128000\t50000\t1\t
MODEL_PLACEHOLDER_M50\tgemini-3.1-flash-lite\tGemini 3.1 Flash Lite\tG\t1048576\t65535\t0\t1\t128000\t50000\t1\t
MODEL_PLACEHOLDER_M18\tgemini-3-flash\tGemini 3 Flash\tG\t1048576\t65536\t0\t1\t128000\t50000\t\t
MODEL_GOOGLE_GEMINI_2_5_FLASH\tgemini-2.5-flash\tGemini 2.5 Flash\tG\t1048576\t65535\t0\t0\t128000\t50000\t\t
MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE\tgemini-2.5-flash-lite\tGemini 2.5 Flash Lite\tG\t1048576\t65535\t0\t0\t128000\t50000\t\t
MODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING\tgemini-2.5-flash-thinking\tGemini 2.5 Flash (Thinking)\tG\t1048576\t65535\t0\t1\t128000\t50000\t1\t
MODEL_PLACEHOLDER_M19\ttab_flash_lite_preview\tGemini Flash Lite (Tab)\tG\t16384\t4096\t0\t0\t0\t0\t\t
MODEL_PLACEHOLDER_M28\ttab_jump_flash_lite_preview\tGemini Flash Lite (Tab Jump)\tG\t16384\t4096\t0\t0\t0\t0\t\t`;

function parseSpecCatalog(raw: string): Record<string, ModelSpec> {
    const providers: Record<string, string> = { G: 'GOOGLE_GEMINI', A: 'ANTHROPIC_VERTEX', O: 'OPENAI_VERTEX' };
    const out: Record<string, ModelSpec> = {};
    for (const line of raw.split('\n')) {
        const [placeholderId, modelId, displayName, prov, maxT, maxOut, budget, think, cpL, cpT, level, flags] = line.split('\t');
        const spec: ModelSpec = {
            modelId,
            placeholderId,
            displayName,
            apiProvider: providers[prov] || prov,
            maxTokens: Number(maxT),
            maxOutputTokens: Number(maxOut),
            thinkingBudget: Number(budget),
            supportsThinking: think === '1',
            cpLimit: Number(cpL),
            cpThreshold: Number(cpT),
        };
        if (level) { spec.thinkingLevel = Number(level); }
        if (flags === 'I') { spec.isImageGeneration = true; spec.thinkingCapabilityReported = false; }
        if (flags === 'D') { spec.supportsAdaptiveThinking = true; }
        if (flags?.startsWith('E:')) { spec.executionModelId = flags.slice(2); }
        out[placeholderId] = spec;
    }
    return out;
}

let activeModelSpecs: Record<string, ModelSpec> = parseSpecCatalog(ACTIVE_SPECS_CATALOG);
export const CATALOG_ONLY_MODEL_SPECS: Readonly<Record<string, ModelSpec>> = parseSpecCatalog(CATALOG_ONLY_SPECS_RAW);

export function getCatalogModelSpec(modelOrId: string): ModelSpec | undefined {
    const clean = (modelOrId || '').trim();
    if (!clean) { return undefined; }
    const resolved = resolveModelId(clean) || clean;
    const found = ownValue(activeModelSpecs, resolved) ?? ownValue(CATALOG_ONLY_MODEL_SPECS, resolved);
    return found ? { ...found } : undefined;
}

export function updateModelSpec(placeholderId: string, spec: Partial<ModelSpec>): void {
    if (!isConcreteAliasTarget(placeholderId) && placeholderId !== 'MODEL_UNSPECIFIED') { return; }
    catalogRevision++;
    if (!ownValue(activeModelSpecs, placeholderId)) {
        const seed = ownValue(CATALOG_ONLY_MODEL_SPECS, placeholderId);
        activeModelSpecs[placeholderId] = {
            ...(seed || {
                modelId: '', placeholderId, displayName: getModelDisplayName(placeholderId),
                apiProvider: '', maxTokens: 0, maxOutputTokens: 0, thinkingBudget: 0,
                supportsThinking: false, cpLimit: 0, cpThreshold: 0,
            }),
            ...spec,
            placeholderId,
            displayName: spec.displayName || seed?.displayName || getModelDisplayName(placeholderId),
        };
    } else {
        activeModelSpecs[placeholderId] = { ...activeModelSpecs[placeholderId], ...spec };
    }
}

const MODEL_SPECS_ORDER_RAW = `MODEL_PLACEHOLDER_M537\nMODEL_PLACEHOLDER_M667\nMODEL_PLACEHOLDER_M681\nMODEL_PLACEHOLDER_M669\nMODEL_PLACEHOLDER_M535\nMODEL_PLACEHOLDER_M532\nMODEL_PLACEHOLDER_M533\nMODEL_PLACEHOLDER_M534\nMODEL_PLACEHOLDER_M528\nMODEL_PLACEHOLDER_M525\nMODEL_PLACEHOLDER_M526\nMODEL_PLACEHOLDER_M527\nMODEL_PLACEHOLDER_M531\nMODEL_PLACEHOLDER_M530\nMODEL_PLACEHOLDER_M578\nMODEL_PLACEHOLDER_M427\nMODEL_PLACEHOLDER_M437\nMODEL_PLACEHOLDER_M438\nMODEL_PLACEHOLDER_M417\nMODEL_PLACEHOLDER_M418\nMODEL_PLACEHOLDER_M419\nMODEL_PLACEHOLDER_M318\nMODEL_PLACEHOLDER_M319\nMODEL_PLACEHOLDER_M320\nMODEL_PLACEHOLDER_M322\nMODEL_PLACEHOLDER_M298\nMODEL_PLACEHOLDER_M299\nMODEL_PLACEHOLDER_M300\nMODEL_PLACEHOLDER_M71\nMODEL_PLACEHOLDER_M72\nMODEL_PLACEHOLDER_M73\nMODEL_PLACEHOLDER_M84\nMODEL_PLACEHOLDER_M20\nMODEL_PLACEHOLDER_M187\nMODEL_PLACEHOLDER_M198\nMODEL_PLACEHOLDER_M50\nMODEL_PLACEHOLDER_M18\nMODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING\nMODEL_GOOGLE_GEMINI_2_5_FLASH\nMODEL_GOOGLE_GEMINI_2_5_FLASH_LITE\nMODEL_PLACEHOLDER_M19\nMODEL_PLACEHOLDER_M28\nMODEL_UNSPECIFIED\nMODEL_PLACEHOLDER_M16\nMODEL_PLACEHOLDER_M36\nMODEL_PLACEHOLDER_M400\nMODEL_PLACEHOLDER_M401\nMODEL_PLACEHOLDER_M402\nMODEL_PLACEHOLDER_M403\nMODEL_PLACEHOLDER_M404\nMODEL_PLACEHOLDER_M405\nMODEL_PLACEHOLDER_M35\nMODEL_PLACEHOLDER_M26\nMODEL_OPENAI_GPT_OSS_120B_MEDIUM\nMODEL_PLACEHOLDER_M470\nMODEL_PLACEHOLDER_M21`;

export function getModelSpecs(): ModelSpec[] {
    const order = MODEL_SPECS_ORDER_RAW.split('\n');
    const ordered: ModelSpec[] = [];
    for (const key of order) {
        if (activeModelSpecs[key]) {
            const spec = activeModelSpecs[key];
            // Only adopt a resolved name. getModelDisplayName() falls back to the raw key when it
            // knows nothing, and this assignment mutates the shared spec object — so an unresolvable
            // key (MODEL_UNSPECIFIED is in neither the API map nor the static fallbacks) would
            // permanently overwrite the spec's own displayName with the placeholder string.
            const resolvedName = getModelDisplayName(key);
            if (resolvedName && resolvedName !== key && spec.displayName !== resolvedName) {
                spec.displayName = resolvedName;
                catalogRevision++;
            }
            ordered.push(spec);
        }
    }
    for (const [key, spec] of Object.entries(activeModelSpecs)) {
        if (!order.includes(key)) {
            // Only adopt a resolved name. getModelDisplayName() falls back to the raw key when it
            // knows nothing, and this assignment mutates the shared spec object — so an unresolvable
            // key (MODEL_UNSPECIFIED is in neither the API map nor the static fallbacks) would
            // permanently overwrite the spec's own displayName with the placeholder string.
            const resolvedName = getModelDisplayName(key);
            if (resolvedName && resolvedName !== key && spec.displayName !== resolvedName) {
                spec.displayName = resolvedName;
                catalogRevision++;
            }
            ordered.push(spec);
        }
    }
    return ordered;
}

/** Available image tools are account/catalog state, separate from historical identities. */
let availableImageModelIds = new Set<string>();

function getImageGenerationSpec(identity: string): ModelSpec | undefined {
    const clean = identity.trim();
    const id = resolveModelId(clean) || clean;
    const spec = ownValue(activeModelSpecs, id);
    if (spec?.isImageGeneration) { return spec; }
    return Object.values(activeModelSpecs).find(item => item.isImageGeneration
        && (item.modelId === clean || item.displayName === clean));
}

export const isImageGenerationModel = memoizeCatalogLookup((identity: string): boolean => {
    if (getImageGenerationSpec(identity)) { return true; }
    return resolveKnownExternalImageSlug(identity) !== null;
});

/** Call with [] when the authenticated account/backend changes. */
export function setAvailableImageModelIds(ids: readonly string[]): void {
    availableImageModelIds = new Set(ids.flatMap(id => {
        const spec = getImageGenerationSpec(id);
        return spec ? [spec.placeholderId] : [];
    }));
}

export function getAvailableImageModelSpecs(): ModelSpec[] {
    return getModelSpecs().filter(spec => spec.isImageGeneration && availableImageModelIds.has(spec.placeholderId));
}

// ─── Orchestrator Settings & Dual-Window Quota Contracts ─────────────────────

export interface OrchestratorModelRoles {
    /** Family stems eligible for the Orchestrator (planner) role, in priority order. */
    orchestrators: string[];
    /** Family stems eligible for the Executor role, in priority order. */
    executors: string[];
}

export interface OrchestratorSettings {
    /** Raw configured Orchestrator model enum from Jetbox UserSettings ("" or MODEL_UNSPECIFIED = default). */
    configuredOrchestratorModel: string;
    /** Raw configured Executor model enum from Jetbox UserSettings ("" or MODEL_UNSPECIFIED = default). */
    configuredExecutorModel: string;
    /** Effective resolved Orchestrator model enum (explicit override or default highest effort of first role family). */
    effectiveOrchestratorModel: string;
    /** Effective resolved Executor model enum (explicit override or default highest effort of first role family). */
    effectiveExecutorModel: string;
    /** Display label for the effective Orchestrator model. */
    effectiveOrchestratorLabel: string;
    /** Display label for the effective Executor model. */
    effectiveExecutorLabel: string;
    /** True when the user explicitly pinned a custom Orchestrator model. */
    isCustomOrchestrator: boolean;
    /** True when the user explicitly pinned a custom Executor model. */
    isCustomExecutor: boolean;
    /** Overall selection mode: 'custom' if either role is explicitly pinned, otherwise 'default'. */
    mode: 'default' | 'custom';
    /** Role candidate family stems from GetMendelFlags ('orchestrator-model-roles'). */
    roles: OrchestratorModelRoles;
    /** Expanded live picker model IDs eligible for Orchestrator role. */
    orchestratorCandidates: string[];
    /** Expanded live picker model IDs eligible for Executor role. */
    executorCandidates: string[];
    /** Optional diagnostic lastSelectedAgentModel from Jetbox appState. */
    lastSelectedAgentModel?: string;
    /** Optional AI Credit overage preference from Jetbox UserSettings or ~/.gemini/config/config.json. */
    useAiCredits?: boolean;
    /** Provenance of the resolved settings ('rpc' | 'config_fallback' | 'merged'). */
    settingsSource?: 'rpc' | 'config_fallback' | 'merged';
}

export interface QuotaWindowSummary {
    bucketId: string;
    window: 'weekly' | '5h' | string;
    displayName: string;
    description?: string;
    remainingFraction: number | null;
    resetTime: string | null;
    resetAt: number | null;
}

export interface QuotaPoolSummary {
    pool?: 'gemini' | 'premium';
    displayName: string;
    description?: string;
    fiveHour?: QuotaWindowSummary;
    weekly?: QuotaWindowSummary;
    buckets: QuotaWindowSummary[];
}

export interface UserQuotaSummary {
    groups: QuotaPoolSummary[];
    description?: string;
}

const ORCHESTRATOR_EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
const ORCHESTRATOR_EFFORT_SUFFIX = /-(low|medium|high|xhigh|max)$/i;

function isFixedCoordinatorCatalogId(modelId: string | undefined): boolean {
    if (!modelId) { return false; }
    return modelId === 'gemini-pro-coordinator'
        || modelId === 'gemini-pro-orchestrator'
        || modelId.startsWith('gemini-pro-orchestrator-');
}

function isUnspecifiedModelValue(value: string | undefined): boolean {
    const clean = (value || '').trim().toUpperCase();
    return !clean || clean === 'MODEL_UNSPECIFIED' || clean === 'MODEL_PLACEHOLDER_UNSPECIFIED';
}

function catalogIdForConfig(config: ModelConfig, specMap: Map<string, ModelSpec>): string {
    if (config.modelId && config.modelId.trim()) {
        return config.modelId.trim().toLowerCase();
    }
    const resolved = resolveModelId(config.model) || config.model.trim();
    const spec = specMap.get(resolved);
    return spec?.modelId ? spec.modelId.trim().toLowerCase() : '';
}

function effortRankForCatalogId(catalogId: string): number {
    const match = ORCHESTRATOR_EFFORT_SUFFIX.exec(catalogId);
    if (!match) { return -1; }
    return ORCHESTRATOR_EFFORT_ORDER.indexOf(match[1].toLowerCase() as typeof ORCHESTRATOR_EFFORT_ORDER[number]);
}

function resolveRoleCandidates(
    roleFamilies: readonly string[],
    configs: readonly ModelConfig[],
    specMap: Map<string, ModelSpec>,
): Array<{ model: string; label: string; catalogId: string; stem: string }> {
    const familySet = new Set(roleFamilies.map(f => f.trim().toLowerCase()).filter(Boolean));
    if (familySet.size === 0) { return []; }
    const out: Array<{ model: string; label: string; catalogId: string; stem: string }> = [];
    const seen = new Set<string>();
    for (const config of configs) {
        const model = resolveModelId(config.model) || config.model.trim();
        if (!model || isUnspecifiedModelValue(model) || seen.has(model)) { continue; }
        const catalogId = catalogIdForConfig(config, specMap);
        if (!catalogId || isFixedCoordinatorCatalogId(catalogId)) { continue; }
        const stem = catalogId.replace(ORCHESTRATOR_EFFORT_SUFFIX, '');
        if (!familySet.has(stem)) { continue; }
        seen.add(model);
        out.push({ model, label: config.label.trim() || getModelDisplayName(model), catalogId, stem });
    }
    return out;
}

function pickDefaultRoleCandidate(
    roleFamilies: readonly string[],
    candidates: ReadonlyArray<{ model: string; label: string; catalogId: string; stem: string }>,
): { model: string; label: string } | undefined {
    for (const rawFamily of roleFamilies) {
        const family = rawFamily.trim().toLowerCase();
        const matches = candidates.filter(c => c.stem === family);
        if (matches.length === 0) { continue; }
        const best = matches.reduce((prev, curr) =>
            effortRankForCatalogId(curr.catalogId) > effortRankForCatalogId(prev.catalogId) ? curr : prev);
        return { model: best.model, label: best.label };
    }
    return undefined;
}

/**
 * Resolve effective Orchestrator Model & Executor Model from Jetbox UserSettings,
 * Mendel `orchestrator-model-roles` families, and live picker ModelConfig entries.
 * Mirrors the Antigravity IDE webview (`cW`, `aW`, `eW` in main.js):
 * - When unset or MODEL_UNSPECIFIED, defaults to the highest thinking level of
 *   the first eligible family in each role list (e.g. Neon XHigh + Hydrogen XHigh).
 * - Returns null when neither role metadata nor explicit settings are available.
 */
export function resolveOrchestratorSettings(
    rawPrefs: {
        orchestratorModel?: string;
        orchestratorExecutorModel?: string;
        lastSelectedAgentModel?: string;
        useAiCredits?: boolean;
        settingsSource?: 'rpc' | 'config_fallback' | 'merged';
    } | null | undefined,
    roles: OrchestratorModelRoles | null | undefined,
    configs: readonly ModelConfig[],
): OrchestratorSettings | null {
    const cleanRoles: OrchestratorModelRoles = {
        orchestrators: (roles?.orchestrators || []).map(s => s.trim()).filter(Boolean),
        executors: (roles?.executors || []).map(s => s.trim()).filter(Boolean),
    };
    const specMap = new Map(getModelSpecs().map(s => [s.placeholderId, s]));
    const orchCandidates = resolveRoleCandidates(cleanRoles.orchestrators, configs, specMap);
    const execCandidates = resolveRoleCandidates(cleanRoles.executors, configs, specMap);

    const defaultOrch = pickDefaultRoleCandidate(cleanRoles.orchestrators, orchCandidates);
    const defaultExec = pickDefaultRoleCandidate(cleanRoles.executors, execCandidates);

    const rawOrch = (rawPrefs?.orchestratorModel || '').trim();
    const rawExec = (rawPrefs?.orchestratorExecutorModel || '').trim();
    const configuredOrch = isUnspecifiedModelValue(rawOrch) ? '' : (resolveModelId(rawOrch) || rawOrch);
    const configuredExec = isUnspecifiedModelValue(rawExec) ? '' : (resolveModelId(rawExec) || rawExec);

    // Match IDE eW() semantics when role candidates are known; if role metadata
    // was unavailable on an older/degraded LS, honor an explicitly pinned model.
    const validOrchOverride = configuredOrch
        && (orchCandidates.length === 0 || orchCandidates.some(c => c.model === configuredOrch))
        ? configuredOrch : '';
    const validExecOverride = configuredExec
        && (execCandidates.length === 0 || execCandidates.some(c => c.model === configuredExec))
        ? configuredExec : '';

    const effectiveOrchestratorModel = validOrchOverride || defaultOrch?.model || '';
    const effectiveExecutorModel = validExecOverride || defaultExec?.model || '';
    if (!effectiveOrchestratorModel && !effectiveExecutorModel) {
        return null;
    }

    const labelFor = (modelId: string, fallback?: string): string => {
        if (!modelId) { return ''; }
        const cfg = configs.find(c => (resolveModelId(c.model) || c.model) === modelId);
        return cfg?.label?.trim() || fallback || getModelDisplayName(modelId);
    };

    const isCustomOrchestrator = !!validOrchOverride;
    const isCustomExecutor = !!validExecOverride;
    const rawLastSelected = (rawPrefs?.lastSelectedAgentModel || '').trim();

    return {
        configuredOrchestratorModel: configuredOrch,
        configuredExecutorModel: configuredExec,
        effectiveOrchestratorModel,
        effectiveExecutorModel,
        effectiveOrchestratorLabel: labelFor(effectiveOrchestratorModel, defaultOrch?.label),
        effectiveExecutorLabel: labelFor(effectiveExecutorModel, defaultExec?.label),
        isCustomOrchestrator,
        isCustomExecutor,
        mode: (isCustomOrchestrator || isCustomExecutor) ? 'custom' : 'default',
        roles: cleanRoles,
        orchestratorCandidates: orchCandidates.map(c => c.model),
        executorCandidates: execCandidates.map(c => c.model),
        ...(rawLastSelected && !isUnspecifiedModelValue(rawLastSelected)
            ? { lastSelectedAgentModel: resolveModelId(rawLastSelected) || rawLastSelected } : {}),
        ...(typeof rawPrefs?.useAiCredits === 'boolean' ? { useAiCredits: rawPrefs.useAiCredits } : {}),
        ...(rawPrefs?.settingsSource ? { settingsSource: rawPrefs.settingsSource } : {}),
    };
}

/**
 * Resolve a concise human-readable thinking/effort level label for a model ID or catalog ID
 * (e.g. 'Extra High', 'High', 'Medium', 'Low', or 'Adaptive').
 */
export function getModelThinkingEffortLabel(model: string, language: Language = 'en'): string {
    const resolved = resolveModelId(model) || model.trim();
    if (!resolved) { return ''; }
    const spec = getModelSpecs().find(s => s.placeholderId === resolved || s.modelId === resolved) ?? getCatalogModelSpec(resolved);
    const catalogId = (spec?.modelId || resolved).toLowerCase();
    const match = ORCHESTRATOR_EFFORT_SUFFIX.exec(catalogId);
    const labels: Record<string, readonly [string, string]> = {
        low: ['Low', '低'],
        medium: ['Medium', '中'],
        high: ['High', '高'],
        xhigh: ['Extra High', '超高'],
        max: ['Max', '最高'],
    };
    const pick = (en: string, zh: string): string => (language === 'zh' ? zh : language === 'both' ? `${en} / ${zh}` : en);
    if (match) {
        const pair = labels[match[1].toLowerCase()];
        if (pair) { return pick(pair[0], pair[1]); }
    }
    if (spec?.thinkingLevel === 100) { return pick('Extra High', '超高'); }
    if (spec?.thinkingLevel === 3) { return pick('High', '高'); }
    if (spec?.thinkingLevel === 2) { return pick('Medium', '中'); }
    if (spec?.thinkingLevel === 1) { return pick('Low', '低'); }
    if (spec?.supportsAdaptiveThinking) { return pick('Adaptive', '自适应'); }
    if (spec?.supportsThinking) { return pick('Thinking', '思考'); }
    return '';
}

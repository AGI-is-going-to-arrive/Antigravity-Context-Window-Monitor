// ─── Pricing Tab Content Builder ─────────────────────────────────────────────
// Renders the "Pricing" tab: cost estimation and editable pricing table.

import { getCopyRegister, getLanguage, tBi } from './i18n';
import type { GMSummary } from './gm-tracker';
import {
    PricingStore,
    GEMINI_4_WRITE_CHANGE,
    PRICING_LAST_UPDATED,
    calculateCosts,
    findPricing,
    resolvePricingDetail,
    calculateLedgerModelCosts,
    selectPricingModel,
    samePricingModel,
    getUpcomingRateChanges,
    getOrchestratorPricingMode,
    formatUsdCost,
    formatUsdPerMillion,
    formatUsdSavings,
    type ModelPricing,
    type ModelCostRow,
    type OrchestratorPricingMode,
    type PricingProvenance,
} from './pricing-store';
import { HELIUM_STANDARD_API } from './pricing-families';
import { esc, richTipAttrs, tBiHtml, toSafeTipKey } from './webview-helpers';
import { ICON } from './webview-icons';
import {
    formatCurrencyAmount,
    resolveAppCurrencyConfig,
    resolveCurrencyConfig,
    type CurrencyCode,
    type CurrencyInput,
} from './core/currency';
import type { MonthCostBreakdown } from './daily-store';
import {
    normalizeModelDisplayName,
    getModelBaseName,
    resolveModelId,
    getModelDisplayName,
    getModelSpecs,
    getModelThinkingEffortLabel,
    localizePickerEffortLabel,
    type OrchestratorSettings,
} from './models';
import { isPlatformModelId } from './core/model-catalog-sync';
import { isSafeModelKey } from './core/model-effort';
import { maskedOutputKeys } from './core/privacy-mask';
import type { LedgerSettledEntry, LedgerAccountBucket } from './daily-ledger';

export type PricingCostBasis = 'with_cache' | 'uncached_list';

export const OFFICIAL_NANO_BANANA_3_PRICING_URL = 'https://ai.google.dev/gemini-api/docs/pricing#gemini-nano-banana-3';
export const OFFICIAL_GEMINI_31_FLASH_IMAGE_PRICING_URL = 'https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-image';

/**
 * Resolves the official Gemini API image pricing documentation URL.
 * Defaults to Nano Banana 3 (`#gemini-nano-banana-3`) unless `imageModelIds`
 * exclusively references legacy `MODEL_PLACEHOLDER_M21` / `gemini-3.1-flash-image`.
 */
export function resolveOfficialImagePricingUrl(imageModelIds?: readonly string[]): string {
    if (Array.isArray(imageModelIds) && imageModelIds.length > 0) {
        const allLegacyM21 = imageModelIds.every(raw => {
            const clean = (raw || '').trim();
            if (!clean) { return false; }
            const resolved = resolveModelId(clean) || clean;
            return clean === 'MODEL_PLACEHOLDER_M21'
                || clean === 'gemini-3.1-flash-image'
                || resolved === 'MODEL_PLACEHOLDER_M21'
                || resolved === 'gemini-3.1-flash-image';
        });
        if (allLegacyM21) {
            return OFFICIAL_GEMINI_31_FLASH_IMAGE_PRICING_URL;
        }
    }
    return OFFICIAL_NANO_BANANA_3_PRICING_URL;
}

export interface CacheVsUncachedSummary {
    basis: PricingCostBasis;
    hasPriced: boolean;
    hasUnpriced: boolean;
    allNoEvidence: boolean;
    allUnpriced: boolean;
    costWithCacheUsd: number | null;
    costWithoutCacheUsd: number | null;
    shownCostUsd: number | null;
    savedUsd: number | null;
    netSavingsPct: number | null;
    isNetCacheWriteSurcharge: boolean;
    surchargePct: number;
    effectiveDisplay: string;
    uncachedDisplay: string;
    shownDisplay: string;
    deltaDisplay: string;
}

function uncachedCost(row: ModelCostRow): number {
    if (!row.pricing || row.costBreakdownUnavailable) { return row.totalCost; }
    const tokens = row.inputTokens + row.cacheTokens + (row.cacheWriteTokens ?? 0);
    const prompt = row.uncachedPromptCost ?? (tokens * row.pricing.input / 1_000_000);
    return prompt + row.outputCost + row.thinkingCost;
}

export function computeCacheVsUncachedSummary(
    rows: readonly ModelCostRow[],
    options: {
        currency?: CurrencyInput;
        costBasis?: PricingCostBasis;
        hasUnmeteredImageUsage?: boolean;
    } = {},
): CacheVsUncachedSummary {
    const basis: PricingCostBasis = options.costBasis ?? 'with_cache';
    const currencyCfg = resolveCurrencyConfig(options.currency ?? 'USD');
    let hasPriced = false;
    let hasUnpriced = Boolean(options.hasUnmeteredImageUsage);
    let anyEvidence = false;
    let effSum = 0;
    let listSum = 0;

    for (const r of rows) {
        const rowTokens = (r.inputTokens || 0)
            + (r.outputTokens || 0)
            + (r.cacheTokens || 0)
            + (r.thinkingTokens || 0)
            + (r.cacheWriteTokens || 0);
        if (rowTokens > 0 || (r.totalCost || 0) > 0) {
            anyEvidence = true;
        }
        if (!r.pricing) {
            if (rowTokens > 0) {
                hasUnpriced = true;
            }
            continue;
        }
        if (rowTokens <= 0 && (r.totalCost || 0) <= 0) {
            continue;
        }
        hasPriced = true;
        const rowEff = Math.max(0, Number(r.totalCost) || 0);
        effSum += rowEff;
        listSum += uncachedCost(r);
    }

    const allNoEvidence = !anyEvidence && !hasPriced && !hasUnpriced;
    const allUnpriced = !hasPriced && hasUnpriced;

    if (allNoEvidence || (!hasPriced && !hasUnpriced)) {
        return {
            basis,
            hasPriced: false,
            hasUnpriced: false,
            allNoEvidence: true,
            allUnpriced: false,
            costWithCacheUsd: null,
            costWithoutCacheUsd: null,
            shownCostUsd: null,
            savedUsd: null,
            netSavingsPct: null,
            isNetCacheWriteSurcharge: false,
            surchargePct: 0,
            effectiveDisplay: '—',
            uncachedDisplay: '—',
            shownDisplay: '—',
            deltaDisplay: '—',
        };
    }

    if (allUnpriced) {
        const unpricedLabel = tBi('Unpriced', '未定价');
        return {
            basis,
            hasPriced: false,
            hasUnpriced: true,
            allNoEvidence: false,
            allUnpriced: true,
            costWithCacheUsd: null,
            costWithoutCacheUsd: null,
            shownCostUsd: null,
            savedUsd: null,
            netSavingsPct: null,
            isNetCacheWriteSurcharge: false,
            surchargePct: 0,
            effectiveDisplay: unpricedLabel,
            uncachedDisplay: unpricedLabel,
            shownDisplay: unpricedLabel,
            deltaDisplay: '—',
        };
    }

    const effClean = Number(effSum.toFixed(8));
    const listClean = Number(listSum.toFixed(8));
    const shownUsd = basis === 'uncached_list' ? listClean : effClean;
    const savedUsd = Number((listClean - effClean).toFixed(8));
    const isNetCacheWriteSurcharge = effClean > listClean + 1e-12 && listClean > 0;
    const netSavingsPct = listClean > 0 ? ((listClean - effClean) / listClean) * 100 : 0;
    const surchargePct = isNetCacheWriteSurcharge ? ((effClean - listClean) / listClean) * 100 : 0;

    const effectiveDisplay = `${formatCurrencyAmount(effClean, currencyCfg, { mode: 'standard' })}${hasUnpriced ? '+' : ''}`;
    const uncachedDisplay = `${formatCurrencyAmount(listClean, currencyCfg, { mode: 'standard' })}${hasUnpriced ? '+' : ''}`;
    const shownDisplay = basis === 'uncached_list' ? uncachedDisplay : effectiveDisplay;

    let deltaDisplay = '—';
    if (isNetCacheWriteSurcharge) {
        const surchargeAmt = formatCurrencyAmount(Math.abs(savedUsd), currencyCfg, {
            mode: Math.abs(savedUsd) < 0.1 ? 'call' : 'standard',
        });
        deltaDisplay = tBi(
            `Net cache write +${surchargePct.toFixed(1)}% (+${surchargeAmt})`,
            `缓存写入净投入 +${surchargePct.toFixed(1)}% (+${surchargeAmt})`,
        );
    } else if (listClean > 0) {
        const savedAmt = formatCurrencyAmount(Math.max(0, savedUsd), currencyCfg, { mode: 'standard' });
        const pctStr = savedUsd > 1e-12 ? netSavingsPct.toFixed(1) : '0.0';
        deltaDisplay = tBi(
            `Cache saved ${savedAmt} (${pctStr}%)`,
            `缓存净省 ${savedAmt} (${pctStr}%)`,
        );
    }

    return {
        basis,
        hasPriced: true,
        hasUnpriced,
        allNoEvidence: false,
        allUnpriced: false,
        costWithCacheUsd: effClean,
        costWithoutCacheUsd: listClean,
        shownCostUsd: shownUsd,
        savedUsd,
        netSavingsPct,
        isNetCacheWriteSurcharge,
        surchargePct,
        effectiveDisplay,
        uncachedDisplay,
        shownDisplay,
        deltaDisplay,
    };
}

export function buildCustomTariffModalHtml(
    modelKey: string,
    custom: Record<string, ModelPricing> = {},
    options: { mode?: OrchestratorPricingMode } = {},
): string {
    const mode = options.mode ?? getOrchestratorPricingMode();
    const detail = resolvePricingDetail(modelKey, custom, { orchestratorPricingMode: mode });
    const existing = custom[modelKey];
    const displayName = normalizeModelDisplayName(modelKey) || modelKey;
    const fields: Array<{ key: keyof ModelPricing | 'cacheWrite5m' | 'cacheWrite1h'; en: string; zh: string; val: string; ph: string }> = [
        {
            key: 'input',
            en: 'Input ($ / 1M)',
            zh: '新输入 ($ / 百万)',
            val: existing?.input !== undefined ? String(existing.input) : '',
            ph: detail.pricing ? String(detail.pricing.input) : tBi('Leave blank for unpriced', '留空保持未定价'),
        },
        {
            key: 'cacheRead',
            en: 'Cache Read ($ / 1M)',
            zh: '缓存读取 ($ / 百万)',
            val: existing?.cacheRead !== undefined ? String(existing.cacheRead) : '',
            ph: detail.pricing ? String(detail.pricing.cacheRead) : tBi('Leave blank for unpriced', '留空保持未定价'),
        },
        {
            key: 'cacheWrite5m',
            en: 'Cache Write 5m ($ / 1M)',
            zh: '5m 缓存写入 ($ / 百万)',
            val: (existing as (ModelPricing & { cacheWrite5m?: number }) | undefined)?.cacheWrite5m !== undefined
                ? String((existing as ModelPricing & { cacheWrite5m?: number }).cacheWrite5m)
                : (existing?.cacheWrite !== undefined ? String(existing.cacheWrite) : ''),
            ph: detail.pricing?.cacheWrite !== undefined ? String(detail.pricing.cacheWrite) : tBi('Leave blank for default', '留空保持默认'),
        },
        {
            key: 'cacheWrite1h',
            en: 'Cache Write 1h ($ / 1M)',
            zh: '1h 缓存写入 ($ / 百万)',
            val: (existing as (ModelPricing & { cacheWrite1h?: number }) | undefined)?.cacheWrite1h !== undefined
                ? String((existing as ModelPricing & { cacheWrite1h?: number }).cacheWrite1h)
                : '',
            ph: tBi('Leave blank for default', '留空保持默认'),
        },
        {
            key: 'output',
            en: 'Output ($ / 1M)',
            zh: '输出 ($ / 百万)',
            val: existing?.output !== undefined ? String(existing.output) : '',
            ph: detail.pricing ? String(detail.pricing.output) : tBi('Leave blank for unpriced', '留空保持未定价'),
        },
        {
            key: 'thinking',
            en: 'Thinking ($ / 1M)',
            zh: '思考 ($ / 百万)',
            val: existing?.thinking !== undefined ? String(existing.thinking) : '',
            ph: detail.pricing ? String(detail.pricing.thinking) : tBi('Leave blank for output rate', '留空同输出费率'),
        },
    ];

    const inputsHtml = fields.map(f => `<label class="prc-modal-field">
        <span class="prc-edit-field-label">${tBiHtml(f.en, f.zh)}</span>
        <input type="number" step="any" min="0" class="prc-edit-input" data-tariff-model="${esc(modelKey)}" data-tariff-field="${esc(String(f.key))}" value="${esc(f.val)}" placeholder="${esc(f.ph)}" aria-label="${esc(`${displayName} ${tBi(f.en, f.zh)}`)}" />
    </label>`).join('');

    return `<div class="prc-tariff-modal" id="customTariffDialog" role="dialog" aria-modal="true" aria-labelledby="customTariffDialogTitle" data-tariff-target="${esc(modelKey)}">
        <h3 id="customTariffDialogTitle">${tBiHtml(`Custom 1× API Tariff — ${displayName}`, `自定义 1× 接口单价 — ${displayName}`)}</h3>
        <p class="cost-note">${tBiHtml('Blank fields preserve built-in defaults or unpriced audit status — blank is never coerced to $0.00.', '留空字段将保留内置默认单价或未定价审计状态，绝不会按 $0.00 免费计入。')}</p>
        <div class="prc-modal-grid">${inputsHtml}</div>
        <div class="prc-edit-actions">
            <button type="button" class="prc-btn" id="priceDialogCancelBtn">${tBiHtml('Cancel', '取消')}</button>
            <button type="button" class="prc-btn prc-btn-primary" id="priceDialogSaveBtn">${tBiHtml('Save Tariff', '保存单价')}</button>
        </div>
    </div>`;
}

export interface PricingTabOptions {
    /** Project model names and editor keys only after resolving prices. */
    privacyMasked?: boolean;
    /** Same clock as the host's monthly archive query. */
    now?: number;
    /** Recorded ledger day for settled usage without individual call times. */
    ledgerDateKey?: string;
    orchestratorSettings?: OrchestratorSettings | null;
    orchestratorPricingMode?: OrchestratorPricingMode;
    /** Optional 10-currency display configuration (supports all 10 currencies incl. CAD & bound FX). Default: `'USD'`. */
    currency?: CurrencyInput;
    /** Optional custom FX rate override (used when `currency` is passed as a bare CurrencyCode string). */
    customFxRate?: number | null;
    /** Currency code to which `customFxRate` is bound (mismatched rates are rejected per D5). */
    customFxCurrency?: CurrencyCode | string | null;
    /** Optional detected image-generation model IDs (defaults link to Nano Banana 3 `#gemini-nano-banana-3`; uses `#gemini-3.1-flash-image` only when exclusively M21). */
    imageModelIds?: readonly string[];
    /** Optional v2 pricing basis toggle (`'with_cache'` default vs `'uncached_list'`). */
    costBasis?: PricingCostBasis;
    /** Optional copy register (`'plain'` default vs `'technical'`). */
    copyRegister?: 'plain' | 'technical';
}

function resolvePricingTabCurrency(options?: PricingTabOptions): CurrencyInput {
    const raw = options?.currency;
    if (raw && typeof raw === 'object') {
        const merged = {
            ...raw,
            ...(raw.customRatePerUsd === undefined && options?.customFxRate !== undefined
                ? { customRatePerUsd: options.customFxRate }
                : {}),
            ...(raw.customFxCurrency === undefined && options?.customFxCurrency !== undefined
                ? { customFxCurrency: options.customFxCurrency }
                : {}),
        };
        const resolved = resolveCurrencyConfig(merged);
        return {
            code: resolved.preset.code,
            customRatePerUsd: resolved.isCustomRate ? resolved.ratePerUsd : null,
            customFxCurrency: resolved.customFxCurrency,
        };
    }
    const resolved = resolveAppCurrencyConfig({
        displayCurrency: raw ?? 'USD',
        customFxRate: options?.customFxRate,
        ...(options?.customFxCurrency !== undefined ? { customFxCurrency: options.customFxCurrency } : {}),
    });
    return {
        code: resolved.preset.code,
        customRatePerUsd: resolved.isCustomRate ? resolved.ratePerUsd : null,
        customFxCurrency: resolved.customFxCurrency,
    };
}

// ─── Public API ──────────────────────────────────────────────────────────────

// An account label, SKU or stored display key may itself carry an email or
// local path. Never use a redacted label as a persistence key. A platform ID
// is safe when it round-trips to that same model.
function publicPricingKey(value: string): string {
    if (/^claude-(?:opus|sonnet)-5-5@default$/.test(value)) { return value; }
    if (!/[@\\]|%40|(?:^|\s)(?:[A-Za-z]:)?\/\S|:\/\//i.test(value)) { return value; }
    const id = resolveModelId(value);
    return isPlatformModelId(id) ? id : '';
}

function publicPricingLabel(value: string): string {
    return publicPricingKey(value) || tBi('Private model', '已隐藏的模型');
}

export function buildPricingTabContent(
    summary: GMSummary | null | undefined,
    store: PricingStore,
    monthBreakdown?: MonthCostBreakdown,
    ledgerSettled?: LedgerSettledEntry[],
    todayLedgerActive?: LedgerAccountBucket[],
    hasUnmeteredImageUsage = false,
    options?: PricingTabOptions,
): string {
    const mode: OrchestratorPricingMode = options?.orchestratorPricingMode
        ?? store.getOrchestratorPricingMode?.()
        ?? getOrchestratorPricingMode();
    const now = new Date(options?.now ?? Date.now());
    const technical = (options?.copyRegister ?? getCopyRegister()) === 'technical';
    const custom = store.getCustom();
    const masked = options?.privacyMasked === true;
    let pendingArchiveCost = 0;
    const hasActive = !!((todayLedgerActive && todayLedgerActive.some(b => b.totalCalls > 0)) || (summary && summary.totalCalls > 0));
    const hasSettled = !!(ledgerSettled && ledgerSettled.length > 0);
    const hasGM = hasActive || hasSettled;
    const parts: string[] = [];

    const mergedRowsMap = new Map<string, ModelCostRow>();
    let activeGrandTotal = 0;

    // Both active and modern settled ledgers retain the per-model token totals.
    // Use call timestamps when present to preserve rates across a UTC cutover.
    function addLedgerModelRows(
        modelStats: LedgerAccountBucket['modelStats'],
        recordedCalls: LedgerAccountBucket['recordedCalls'],
        ledgerDateKey?: string,
    ): number {
        let subtotal = 0;
        for (const [modelKey, ms] of Object.entries(modelStats)) {
            if (ms.calls <= 0) { continue; }
            const displayName = normalizeModelDisplayName(modelKey);
            const baseName = getModelBaseName(modelKey) || displayName;
            // Retained call timestamps keep rate changes from re-pricing old
            // usage; custom prices still apply consistently to every call.
            const { pricing, provenance, mappedBaseLabel, inputCost, outputCost, cacheCost, cacheWriteTokens, cacheWriteCost,
                uncachedPromptCost, thinkingCost, totalCost, costBreakdownUnavailable, usesHistoricalRates } =
                calculateLedgerModelCosts(modelKey, ms, { recordedCalls }, custom, ledgerDateKey, mode);
            subtotal += totalCost;

            const existing = mergedRowsMap.get(baseName);
            if (existing) {
                existing.inputCost += inputCost;
                existing.outputCost += outputCost;
                existing.cacheCost += cacheCost;
                existing.cacheWriteTokens = (existing.cacheWriteTokens ?? 0) + (cacheWriteTokens ?? 0);
                existing.cacheWriteCost = (existing.cacheWriteCost ?? 0) + (cacheWriteCost ?? 0);
                existing.uncachedPromptCost = (existing.uncachedPromptCost ?? 0) + (uncachedPromptCost ?? 0);
                existing.thinkingCost += thinkingCost;
                existing.totalCost += totalCost;
                existing.inputTokens += ms.inputTokens;
                existing.outputTokens += Math.max(0, ms.outputTokens - ms.thinkingTokens);
                existing.cacheTokens += ms.cacheReadTokens;
                existing.thinkingTokens += ms.thinkingTokens;
                existing.costBreakdownUnavailable ||= costBreakdownUnavailable;
                existing.usesHistoricalRates ||= usesHistoricalRates;
                if (!pricing) {
                    existing.pricing = null;
                    existing.provenance = 'unpriced';
                }
            } else {
                mergedRowsMap.set(baseName, {
                    name: displayName, responseModel: modelKey, cacheWriteTokens, cacheWriteCost, uncachedPromptCost,
                    inputCost, outputCost, cacheCost, thinkingCost, totalCost,
                    inputTokens: ms.inputTokens,
                    outputTokens: Math.max(0, ms.outputTokens - ms.thinkingTokens),
                    cacheTokens: ms.cacheReadTokens,
                    thinkingTokens: ms.thinkingTokens,
                    pricing: pricing || null,
                    provenance: pricing ? (provenance ?? 'official') : 'unpriced',
                    ...(mappedBaseLabel ? { mappedBaseLabel } : {}),
                    costBreakdownUnavailable,
                    usesHistoricalRates,
                });
            }
        }
        return subtotal;
    }

    if (todayLedgerActive && todayLedgerActive.length > 0) {
        for (const bucket of todayLedgerActive) {
            activeGrandTotal += addLedgerModelRows(bucket.modelStats, bucket.recordedCalls);
        }
    } else {
        // 没有任何今日活跃账本（极罕见），降级使用活跃 Summary 的统计
        const costResult = summary
            ? (options?.orchestratorPricingMode !== undefined
                ? calculateCosts(summary, custom, mode)
                : store.calculateCosts(summary))
            : { rows: [] as ModelCostRow[], grandTotal: 0 };
        activeGrandTotal = costResult.grandTotal;
        for (const r of costResult.rows) {
            mergedRowsMap.set(r.name, { ...r });
        }
    }

    // 归并已结算账本中的模型明细数据
    if (ledgerSettled && ledgerSettled.length > 0) {
        for (const entry of ledgerSettled) {
            if (entry.totalCalls <= 0) { continue; }
            if (entry.modelStats && Object.keys(entry.modelStats).length) {
                pendingArchiveCost += addLedgerModelRows(entry.modelStats, entry.settledCalls ?? [], options?.ledgerDateKey);
                continue;
            }
            // Legacy archives retain only pool totals and per-model call counts.
            pendingArchiveCost += entry.totalEstimatedCost || 0;
            for (const [modelKey, calls] of Object.entries(entry.modelCalls)) {
                const ratio = calls / entry.totalCalls;
                const inputTokens = Math.round(entry.totalInputTokens * ratio);
                const outputTokens = Math.round(entry.totalOutputTokens * ratio);
                const cacheTokens = Math.round(entry.totalCacheRead * ratio);
                const totalCost = (entry.totalEstimatedCost || 0) * ratio;

                const displayName = normalizeModelDisplayName(modelKey);
                const baseName = getModelBaseName(modelKey) || displayName;
                const detail = resolvePricingDetail(modelKey, custom, { at: entry.settledAt, orchestratorPricingMode: mode });
                const pricing = detail.pricing;

                // Only a frozen pool total survives settlement; a rate at its
                // end time cannot reconstruct historical per-token cost parts.
                const inputCost = 0;
                const outputCost = 0;
                const cacheCost = 0;
                const thinkingCost = 0;

                const existing = mergedRowsMap.get(baseName);
                if (existing) {
                    existing.inputCost += inputCost;
                    existing.outputCost += outputCost;
                    existing.cacheCost += cacheCost;
                    existing.totalCost += totalCost;
                    existing.inputTokens += inputTokens;
                    existing.outputTokens += outputTokens;
                    existing.cacheTokens += cacheTokens;
                    existing.costBreakdownUnavailable = true;
                    if (!pricing) {
                        existing.pricing = null;
                        existing.provenance = 'unpriced';
                    }
                } else {
                    mergedRowsMap.set(baseName, {
                        name: displayName, responseModel: modelKey,
                        inputCost, outputCost, cacheCost, thinkingCost, totalCost,
                        inputTokens, outputTokens, cacheTokens,
                        thinkingTokens: 0, pricing: pricing || null,
                        provenance: pricing ? detail.provenance : 'unpriced',
                        ...(detail.mappedBaseLabel ? { mappedBaseLabel: detail.mappedBaseLabel } : {}),
                        costBreakdownUnavailable: true,
                    });
                }
            }
        }
    }

    const rows = [...mergedRowsMap.values()].sort((a, b) => b.totalCost - a.totalCost);

    const currency: CurrencyInput = resolvePricingTabCurrency(options);

    if (hasUnmeteredImageUsage) {
        const url = esc(resolveOfficialImagePricingUrl(options?.imageModelIds));
        parts.push(`<p class="prc-info-bar prc-info-warn image-cost-unavailable"><span>${tBiHtml(
            'Estimates exclude image-generation fees because separate usage was unavailable.',
            '未上报独立用量，估算未计入图片生成费用。',
        )} <a data-action="openExternalUrl" data-url="${url}" href="${url}" target="_blank" rel="noopener noreferrer">${tBiHtml('Official image pricing reference', '官方图片价格参考')}</a></span></p>`);
    }
    const source = [
        todayLedgerActive?.length ? tBi('Active ledger', '活动账本') : summary?.totalCalls ? tBi('Session summary', '会话汇总') : '',
        hasSettled ? tBi('Settled cycles', '已结算周期') : '',
    ].filter(Boolean).join(' + ');
    const ledgerDay = /^\d{4}-\d{2}-\d{2}$/.test(options?.ledgerDateKey ?? '') ? options?.ledgerDateKey : '';
    const scope = [ledgerDay, source].filter(Boolean).join(' · ');
    parts.push(`<div class="prc-scope">${tBiHtml(
        'API estimates · Separate from your subscription. Calendar filters do not apply below.',
        '按 API 单价估算，与订阅扣费分开。以下金额不随日历筛选变化。',
    )} · ${esc(resolveCurrencyConfig(currency).preset.code)}</div><div class="prc-overview">`);
    if (monthBreakdown) {
        parts.push(buildMonthlyCostSummary(monthBreakdown, activeGrandTotal, rows, pendingArchiveCost, hasUnmeteredImageUsage, currency, now, scope, masked));
    }

    // Highlight the actual called model's editor even if the response uses a
    // shared family or names a different model.
    const calledModelKeys = new Set<string>();
    for (const r of rows) {
        if (r.totalCost > 0 || r.inputTokens > 0 || r.outputTokens > 0 || r.thinkingTokens > 0 || r.cacheTokens > 0 || r.cacheWriteTokens) {
            const model = selectPricingModel(r.name, r.responseModel, custom);
            calledModelKeys.add(samePricingModel(model, r.responseModel) ? r.responseModel : model);
        }
    }

    const hasCosts = hasGM && rows.length > 0;
    const displayRows = masked ? rows.map(row => ({
        ...row, name: publicPricingLabel(row.name), responseModel: publicPricingKey(row.responseModel),
    })) : rows;
    parts.push(hasCosts
        ? buildCostPanel(displayRows, activeGrandTotal + pendingArchiveCost, summary, ledgerSettled, todayLedgerActive, hasUnmeteredImageUsage, currency, options?.costBasis ?? 'with_cache', scope, technical)
        : `<p class="prc-scope">${esc(scope)} ${tBiHtml('No model details in the current ledger.', '当前账本暂无可展示的模型明细。')}</p>`);

    parts.push('</div>', buildUpcomingRateChangeBanner(now.getTime()));

    const count = Object.keys(custom).length;
    const merged = store.getMerged();
    parts.push(`<details id="usagePricing" class="card usage-fold">
        <summary>${tBiHtml('Adjust model prices & orchestrator estimates', '校准模型单价与编排估算')}
            <small>${tBiHtml(`${count} custom · ${mode === 'strict' ? 'Strict' : 'Mapped'}`, `自定义 ${count} 项 · ${mode === 'strict' ? '严格模式' : '按底座估算'}`)}</small>
        </summary>
        ${buildActiveOrchestratorPricingCard(options?.orchestratorSettings, custom, mode, masked)}
        ${buildEditablePricingTable(hasCosts ? calledModelKeys : null, merged, custom, mode, masked)}
    </details>`);

    return parts.join('');
}

export function getPricingTabStyles(): string {
    return `
    /* Independent monthly archive and current ledger. */
    .prc-overview { display:grid; grid-template-columns:minmax(0,1fr); gap:var(--ed-gap); margin-top:var(--ed-gap); }
    .prc-overview > * { min-width:0; }
    .prc-monthly-header, .prc-monthly-header h2, .prc-monthly-grand, .prc-monthly-calendar-link, .cost-chips,
    .cost-sub-header, .cost-legend, .cost-legend-item, .cost-detail-items, .cost-detail-item, .prc-edit-actions,
    .prc-orch-head, .prc-orch-title, .prc-orch-toggle, .prc-orch-role-head, .prc-orch-role-model, .prc-orch-rates, .prc-edit-card-name {
        display:flex; align-items:center; flex-wrap:wrap; gap:6px 10px;
    }
    .prc-monthly-header, .prc-orch-head { justify-content:space-between; gap:6px; }
    .prc-monthly-header h2, .prc-overview h2.act-section-title, .prc-orch-title { margin:0; font-size:1.08rem; line-height:1.35; min-height:32px; }
    .prc-monthly-header svg, .cost-sub-header svg, .prc-info-bar svg { width:15px; height:15px; color:var(--ed-accent-text); flex:none; }
    .prc-monthly-grand, .cost-chips { gap:6px 14px; margin-block:10px; }
    .prc-scope, .prc-unit-note, .prc-monthly-grand-label, .prc-monthly-grand-breakdown, .prc-monthly-note, .prc-monthly-empty,
    .cost-legend, .cost-note, .cost-share-sub, .cost-chip, .prc-info-bar, .prc-orch-note, .prc-mapped-sub, .prc-orch-effort {
        font-size:.81rem; line-height:1.55; color:var(--ed-ink-secondary);
    }
    .prc-monthly-grand-val, .cost-chip-total {
        font-size:clamp(1.55rem,3vw,2.2rem); line-height:1.2; font-weight:700; letter-spacing:-.02em; color:var(--ed-highlight);
    }
    .prc-monthly-grand-breakdown, .cost-chip-total { flex-basis:100%; }
    .cost-chip-total small { font-size:.85rem; font-weight:600; letter-spacing:normal; color:var(--ed-warn-text); }
    .prc-monthly-grand-val.is-unavailable, .prc-cost-unavailable { color:var(--ed-unknown); }
    .prc-monthly-grand-label.is-partial, .prc-cost-partial-tag, .cost-note, .prc-info-warn, .prc-unpriced-badge { color:var(--ed-warn-text); }
    .prc-monthly-note, .cost-note, .prc-scope { margin:6px 0; }
    .prc-monthly-card, .cost-bar-row, .cost-detail-row, .prc-edit-row, .prc-orch-card { border-bottom:1px solid var(--ed-border); }
    .prc-monthly-card > summary, .cost-bar-row {
        display:grid; grid-template-columns:minmax(0,1fr) minmax(50px,1fr) fit-content(36%);
        align-items:center; gap:5px 10px; padding:10px 0; font-size:.88rem;
    }
    .prc-monthly-card > summary { grid-template-columns:10px minmax(0,1fr) minmax(48px,1fr) fit-content(36%); }
    .prc-monthly-card > summary::-webkit-details-marker { display:none; }
    .prc-monthly-card > summary::before {
        content:""; width:6px; height:6px; border-right:1.5px solid currentColor; border-bottom:1.5px solid currentColor;
        transform:rotate(-45deg); color:var(--ed-accent-text);
    }
    .prc-monthly-card[open] > summary::before { transform:rotate(45deg); }
    .prc-monthly-model-cost, .cost-bar-val, .cost-detail-total { font-weight:650; text-align:end; }
    .prc-monthly-bar-wrap, .cost-bar-track {
        display:flex; height:9px; border-radius:4px; overflow:hidden; background:var(--ed-track);
    }
    .prc-monthly-bar-fill { background:var(--ed-bar); }
    .cost-seg-input { background:var(--c1); }
    .cost-seg-output { background:var(--c4); }
    .cost-seg-cache { background:var(--c2); }
    .cost-seg-think { background:var(--c3); }
    .cost-seg-historical { background:var(--ed-unknown); }
    [data-a11y-pattern=true] :is(.cost-seg-cache,.cal-tok-seg.is-cache,.cal-tok-dot.is-cache) { background-image:repeating-linear-gradient(45deg,transparent 0 3px,var(--ed-surface) 3px 4px); }
    [data-a11y-pattern=true] :is(.cost-seg-output,.cal-tok-seg.is-output,.cal-tok-dot.is-output) { background-image:repeating-linear-gradient(90deg,transparent 0 2px,var(--ed-surface) 2px 3px); }
    [data-a11y-pattern=true] :is(.cost-seg-think,.cal-tok-seg.is-cwrite,.cal-tok-dot.is-cwrite) { background-image:repeating-linear-gradient(135deg,transparent 0 4px,var(--ed-surface) 4px 5px); }
    .cost-sub-header { margin-top:18px; color:var(--ed-ink-secondary); font-size:.84rem; font-weight:600; }
    .cost-legend { margin:8px 0; }
    .cost-legend-item, .cost-detail-item { gap:5px; }
    .cost-legend-dot { display:inline-block; width:9px; height:9px; border-radius:2px; }
    .cost-detail-row { display:grid; grid-template-columns:1fr auto; align-items:start; gap:8px; padding-block:12px; font-size:.875rem; }
    .cost-detail-total { grid-column:2; grid-row:1; max-width:10em; }
    .cost-detail-items { grid-column:1/-1; color:var(--ed-ink-secondary); }
    .cost-detail-saved, .cost-chip-saved { color:var(--ed-good-text); }
    .prc-comparison { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; color:var(--ed-ink-secondary); font-size:.81rem; }
    .prc-comparison strong { display:block; color:var(--ed-ink); font-size:1.08rem; }
    .prc-info-bar { display:flex; align-items:flex-start; gap:8px; margin-block:12px; }
    .prc-info-bar svg { margin-top:3px; color:inherit; }
    .prc-info-bar-body ul { margin:0; padding-inline-start:16px; }
    .prc-info-bar-body li + li { margin-top:6px; }
    .image-cost-unavailable a { color:var(--ed-accent-text); text-decoration:underline; }
    .usage-fold > summary {
        cursor:pointer; color:var(--ed-accent-text); font-weight:600; padding-block:7px;
        line-height:1.45; overflow-wrap:anywhere;
    }
    .usage-fold > summary small { margin-inline-start:10px; color:var(--ed-ink-muted); font-weight:450; }
    .usage-fold > summary svg { width:1em; height:1em; margin-inline-end:6px; vertical-align:middle; }

    /* Keep labels next to real inputs, including when the price catalog reflows. */
    .prc-edit-row, .prc-edit-row-right, .prc-edit-field, .prc-orch-grid { display:grid; gap:10px; min-width:0; }
    .prc-edit-row { grid-template-columns:minmax(0,1fr); align-items:center; padding-block:14px; }
    .prc-edit-card-name, .prc-orch-role-model { font-size:.92rem; font-weight:600; }
    .prc-edit-card-name-text { min-width:0; }
    .prc-edit-row-right { grid-template-columns:repeat(4,minmax(0,1fr)); }
    .prc-edit-field { gap:4px; grid-template-rows:1fr auto; grid-template-columns:minmax(0,1fr); }
    .prc-edit-field-label { font-size:.81rem; align-self:end; color:var(--ed-ink-secondary); }
    .prc-edit-input {
        min-width:0; width:100%; min-height:34px; padding:6px; border-radius:var(--ed-radius-sm);
        border:1px solid var(--ed-control-border); background:var(--ed-surface-well); color:var(--ed-ink);
        font:inherit; font-variant-numeric:tabular-nums;
    }
    body[data-acm-theme="light"] .prc-edit-input { background:var(--ed-surface); }
    .prc-edit-input::placeholder { color:var(--ed-ink-muted); opacity:1; }
    .prc-edit-input:invalid { border-color:var(--ed-danger); }
    .prc-edit-actions { margin-block:14px; }
    .prc-btn, .prc-orch-toggle-btn, .prc-monthly-calendar-link {
        font:inherit; font-size:.84rem; min-height:32px; max-width:100%; border:1px solid var(--ed-control-border);
        color:var(--ed-ink); background:none; border-radius:var(--ed-radius-sm); padding:5px 9px; overflow-wrap:anywhere;
    }
    .prc-monthly-calendar-link { color:var(--ed-accent-text); border-color:transparent; gap:6px; }
    .prc-btn-primary { color:var(--ed-accent-ink); background:var(--ed-accent); border-color:var(--ed-accent); }
    .prc-orch-toggle-btn.is-active { background:var(--ed-soft); color:var(--ed-accent-text); border-color:var(--ed-accent); font-weight:650; }
    .prc-btn:disabled, .prc-edit-input:disabled { color:var(--ed-ink-muted); background:var(--ed-surface-well); cursor:default; }
    #pricingResetBtn, .prc-feedback[role=alert] { color:var(--ed-danger-text); }
    .prc-feedback { color:var(--ed-good-text); font-size:.88rem; }
    .prc-feedback[role=alert] { opacity:1 !important; }
    .prc-custom-badge, .prc-called-badge, .prc-mapped-badge, .prc-unpriced-badge {
        display:inline-block; padding:2px 6px; border-radius:4px; font-size:.78rem; font-weight:500;
    }
    .prc-called-badge, .prc-custom-badge { background:var(--ed-soft); color:var(--ed-accent-text); }
    .prc-mapped-badge { background:var(--ed-surface-well); color:var(--ed-ink-secondary); }
    body .tab-pane :is(.prc-btn-primary,.prc-called-badge,.prc-custom-badge,.prc-mapped-badge,.cost-chip-total) :is(.bi-sep,.bi-zh) { color:inherit; }
    .prc-orch-card { padding-block:12px; margin-bottom:18px; }
    .prc-orch-grid { grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr)); margin-block:12px; }
    .prc-orch-role { min-width:0; }
    .prc-orch-role-head, .prc-orch-rates { color:var(--ed-ink-secondary); font-size:.81rem; }
    .prc-orch-role-model { margin-block:4px; }
    .prc-orch-note { margin:10px 0 0; }
    #slot-pricing :focus-visible { outline:2px solid var(--ed-focus); outline-offset:1px; }
    #slot-pricing .cost-bar-seg:focus-visible { outline-color:var(--ed-surface); outline-offset:-2px; }
    @media (forced-colors:active) {
        :is(.prc-monthly-bar-fill,.cost-bar-seg,.cost-legend-dot,.cal-tok-seg,.cal-tok-dot) {
            forced-color-adjust:none; background-color:CanvasText!important; --ed-surface:Canvas;
        }
        :is(.cost-bar-seg,.cal-tok-seg) + * { border-inline-start:1px solid Canvas; }
    }
    @media (hover:hover) {
        .prc-monthly-card > summary:hover, .cost-bar-row:hover, .prc-edit-row:hover { background:var(--ed-surface-hover); }
        .prc-btn:enabled:hover, .prc-orch-toggle-btn:hover, .prc-monthly-calendar-link:hover { text-decoration:underline; }
    }
    @media (min-width:960px) {
        .prc-overview:has(.prc-monthly-section):has(.cost-panel) { grid-template-columns:minmax(0,1fr) minmax(0,1.12fr); }
        .prc-monthly-section + section { padding-inline-start:var(--ed-gap); border-inline-start:1px solid var(--ed-border); }
        .prc-edit-row { grid-template-columns:minmax(0,1fr) minmax(0,2fr); }
    }
    @media (max-width:959px) {
        .prc-monthly-section + section { padding-top:var(--ed-gap); border-top:1px solid var(--ed-border); }
    }
    @media (max-width:580px) {
        .prc-edit-row-right, .cost-bar-row { grid-template-columns:repeat(2,minmax(0,1fr)); }
        .prc-monthly-card > summary { grid-template-columns:10px minmax(0,1fr) minmax(0,1fr); }
        .prc-monthly-bar-wrap, .cost-bar-track { grid-column:1/-1; grid-row:2; }
        .cost-detail-row { grid-template-columns:minmax(0,1fr) minmax(0,.7fr); }
    }
    `;
}

// ─── Shared Cost Formatters ──────────────────────────────────────────────────

function fmtCost(n: number, currency: CurrencyInput = 'USD'): string {
    if (!Number.isFinite(n)) { return '—'; }
    const resolved = resolveCurrencyConfig(currency);
    if (resolved.preset.code === 'USD' && !resolved.isCustomRate) {
        const abs = Math.abs(n);
        const precision = abs > 0 && abs < 0.01 ? 'standard' : 'call';
        return formatUsdCost(n, { precision });
    }
    return formatCurrencyAmount(n, currency, { mode: 'standard' });
}

function fmtSavedMagnitude(usd: number, currency: CurrencyInput = 'USD'): string | null {
    if (!Number.isFinite(usd) || usd < 0.0001) { return null; }
    const resolved = resolveCurrencyConfig(currency);
    if (resolved.preset.code === 'USD' && !resolved.isCustomRate) {
        const signed = formatUsdSavings(usd);
        if (signed === '—') { return null; }
        return signed.replace(/^-/, '');
    }
    return formatCurrencyAmount(usd, currency, { mode: 'standard' });
}

function renderProvenanceBadge(
    provenance: PricingProvenance | undefined,
    mappedBaseLabel?: string,
    keySuffix = 'badge',
): string {
    const safeKey = toSafeTipKey(keySuffix);
    if (provenance === 'custom') {
        const tip = richTipAttrs(
            `prc-prov-custom-${safeKey}`,
            tBi('Custom Override', '自定义价格'),
            tBi(
                'Uses the custom per-1M token rates you saved below, overriding all built-in API reference rates.',
                '使用你在下方保存的自定义每百万 Token 单价，优先级高于所有内置 API 参考价。',
            ),
            tBi('Clear all fields in a row to restore built-in rates', '清空该行全部字段即可恢复内置参考价'),
        );
        return `<span class="prc-custom-badge" data-pricing-provenance="custom" ${tip} tabindex="0">${tBiHtml('Custom', '自定义')}</span>`;
    }
    if (provenance === 'mapped_base') {
        const baseTextEn = mappedBaseLabel
            ? `Estimated via ${mappedBaseLabel} public API reference rates (Mapped Base Pricing).`
            : 'Estimated via the mapped base model public API reference rates (Mapped Base Pricing).';
        const baseTextZh = mappedBaseLabel
            ? `按底座模型 ${mappedBaseLabel} 的公开 API 参考价估算（按底座估算模式）。`
            : '按对应底座模型的公开 API 参考价估算（按底座估算模式）。';
        const metaText = tBi(
            'Mapped Base Pricing estimates legacy orchestrator usage via its base model; Strict Mode leaves it unpriced unless custom-overridden.',
            '按底座估算会自动套用底座费率；切换严格模式后将保持待确认，仅在手动自定义后计费。',
        );
        const tip = richTipAttrs(
            `prc-prov-mapped-${safeKey}`,
            tBi('Est. via Base Model', '按底座估算'),
            tBi(baseTextEn, baseTextZh),
            metaText,
        );
        return `<span class="prc-mapped-badge" data-pricing-provenance="mapped_base" ${tip} tabindex="0">${tBiHtml('Est. via Base Model', '按底座估算')}</span>`;
    }
    if (provenance === 'unpriced') {
        const tip = richTipAttrs(
            `prc-prov-unpriced-${safeKey}`,
            tBi('Price Unavailable', '价格待确认'),
            tBi(
                'No verified public API rate (or call timestamp for a dated rate change) applies to this model, so its usage is excluded from totals.',
                '该模型暂无已核实的公开 API 单价（或缺少调价所需的调用日期），因此暂未计入总费用。',
            ),
            tBi('Missing prices are never treated as $0; enter custom rates below to include', '缺失单价不会按 $0 计算；可在下方自定义单价计入'),
        );
        return `<span class="prc-unpriced-badge" data-pricing-provenance="unpriced" ${tip} tabindex="0">${tBiHtml('Price unavailable', '价格待确认')}</span>`;
    }
    return '';
}

/**
 * Active Orchestrator Pricing Banner & Mode Toggle card.
 * Shows currently configured Orchestrator Model + Executor Model (with thinking effort &
 * effective input/output/cache/thinking rates) and a toggle between Mapped Base Pricing (Default)
 * and Strict Mode. Exported for standalone tests and Phase B integration.
 */
export function buildActiveOrchestratorPricingCard(
    orchestratorSettings: OrchestratorSettings | null | undefined,
    customPricing: Record<string, ModelPricing> = {},
    mode: OrchestratorPricingMode = getOrchestratorPricingMode(),
    masked = false,
): string {
    const lang = getLanguage();
    const orchSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><path d="M8.5 7.5 11 15.5"/><path d="M15.5 7.5 13 15.5"/></svg>`;

    const renderRoleCard = (
        roleKey: 'orchestrator' | 'executor',
        titleEn: string,
        titleZh: string,
        modelId: string,
        rawLabel: string,
    ): string => {
        const label = localizePickerEffortLabel(modelId, rawLabel || getModelDisplayName(modelId) || modelId, lang);
        const effort = getModelThinkingEffortLabel(modelId, lang);
        const detail = resolvePricingDetail(modelId, customPricing, { orchestratorPricingMode: mode });
        const badge = renderProvenanceBadge(detail.provenance, detail.mappedBaseLabel, `orch-card-${roleKey}`);
        const effortHtml = effort
            ? `<span class="prc-orch-effort" ${richTipAttrs(
                `prc-orch-effort-${roleKey}`,
                tBi('Thinking Effort Tier', '思考深度档位'),
                tBi(
                    'Controls how much reasoning effort the model spends per turn. Published per-1M token rates are identical across effort tiers.',
                    '控制模型每轮投入的思考深度；同一模型家族各思考档位的每百万 Token 公开参考单价一致。',
                ),
                tBi(`Active tier: ${effort}`, `当前档位：${effort}`),
            )}>${esc(effort)}</span>`
            : '';
        const ratesHtml = detail.pricing
            ? `<div class="prc-orch-rates">
                <span>${tBiHtml('In', '输入')} ${esc(formatUsdPerMillion(detail.pricing.input))}</span>
                <span>${tBiHtml('Out', '输出')} ${esc(formatUsdPerMillion(detail.pricing.output))}</span>
                <span>${tBiHtml('Cache', '缓存')} ${esc(formatUsdPerMillion(detail.pricing.cacheRead))}</span>
                <span>${tBiHtml('Think', '思考')} ${esc(formatUsdPerMillion(detail.pricing.thinking))}</span>
            </div>`
            : `<div class="prc-orch-rates"><span>${tBiHtml('No verified price (set override below)', '暂无核实价格（可在下方自定义）')}</span></div>`;

        return `<div class="prc-orch-role" data-orch-pricing-role="${roleKey}">
            <div class="prc-orch-role-head">
                <span>${tBiHtml(titleEn, titleZh)}</span>
                ${badge}
            </div>
            <div class="prc-orch-role-model">
                <span>${esc((masked ? publicPricingLabel(label) : label) || '—')}</span>
                ${effortHtml}
            </div>
            ${ratesHtml}
        </div>`;
    };

    const rolesGrid = orchestratorSettings && (orchestratorSettings.effectiveOrchestratorModel || orchestratorSettings.effectiveExecutorModel)
        ? `<div class="prc-orch-grid">
            ${orchestratorSettings.effectiveOrchestratorModel
                ? renderRoleCard('orchestrator', 'Orchestrator Model', '编排模型', orchestratorSettings.effectiveOrchestratorModel, orchestratorSettings.effectiveOrchestratorLabel)
                : ''}
            ${orchestratorSettings.effectiveExecutorModel
                ? renderRoleCard('executor', 'Executor Model', '执行模型', orchestratorSettings.effectiveExecutorModel, orchestratorSettings.effectiveExecutorLabel)
                : ''}
        </div>`
        : '';

    const noteHtml = mode === 'mapped'
        ? tBiHtml(
            'Mapped Base Pricing (Default): Legacy server-managed Orchestrator (Neon, Carbon, Argon) and Orchestrator Worker models estimate costs via their verified Gemini 4 base family rates (honoring UTC cutovers). Custom overrides below always win.',
            '按底座估算（默认）：旧版服务端托管编排模型（Neon、Carbon、Argon）与执行工作模型按对应 Gemini 4 底座模型费率估算（遵循 UTC 调价日期）。下方自定义价格始终优先。',
        )
        : tBiHtml(
            'Strict Mode: Legacy server-managed Orchestrator (Neon, Carbon, Argon) and Orchestrator Worker models remain unpriced unless you enter a custom override below. Custom Orchestrator Mode continues billing automatically via concrete base models.',
            '严格模式：旧版服务端托管编排模型（Neon、Carbon、Argon）与执行工作模型保持待确认状态，仅在下方填写自定义单价后计费；自定义编排模式仍按具体底座模型自动计费。',
        );

    const mappedBtnTip = richTipAttrs(
        'prc-orch-mode-mapped',
        tBi('Mapped Base Pricing (Default)', '按底座估算（默认）'),
        tBi(
            'Estimates legacy server-managed Orchestrator and Worker calls using their underlying Gemini 4 base family API rates.',
            '将旧版服务端托管编排模型与执行工作模型映射到对应 Gemini 4 底座模型参考价进行估算。',
        ),
        tBi('Honors scheduled UTC cutover dates; custom overrides always take precedence', '遵循官方 UTC 调价日期；自定义单价始终优先生效'),
    );
    const strictBtnTip = richTipAttrs(
        'prc-orch-mode-strict',
        tBi('Strict Mode', '严格模式'),
        tBi(
            'Leaves legacy server-managed Orchestrator and Worker calls unpriced unless you explicitly enter custom prices below.',
            '旧版服务端托管编排与工作模型保持未定价状态，仅在手动填入自定义单价后计费。',
        ),
        tBi('Custom Orchestrator concrete models still price automatically', '自定义编排模式下的具体底座模型仍自动计费'),
    );

    return `<section class="prc-orch-card" id="activeOrchestratorPricingCard" data-orchestrator-pricing-mode="${mode}">
        <div class="prc-orch-head">
            <h2 class="prc-orch-title">${orchSvg}<span>${tBiHtml('Orchestrator Pricing', '编排计费')}</span></h2>
            <div class="prc-orch-toggle" role="radiogroup" aria-label="${esc(tBi('Orchestrator pricing mode', '编排计费模式'))}">
                <button type="button" class="prc-orch-toggle-btn${mode === 'mapped' ? ' is-active' : ''}" id="orchPricingModeMapped" data-action="setOrchestratorPricingMode" data-mode="mapped" role="radio" aria-checked="${mode === 'mapped' ? 'true' : 'false'}" ${mappedBtnTip}>${tBiHtml('Mapped Base Pricing (Default)', '按底座估算（默认）')}</button>
                <button type="button" class="prc-orch-toggle-btn${mode === 'strict' ? ' is-active' : ''}" id="orchPricingModeStrict" data-action="setOrchestratorPricingMode" data-mode="strict" role="radio" aria-checked="${mode === 'strict' ? 'true' : 'false'}" ${strictBtnTip}>${tBiHtml('Strict Mode', '严格模式')}</button>
            </div>
        </div>
        ${rolesGrid}
        <p class="prc-orch-note">${noteHtml}</p>
    </section>`;
}

function buildUpcomingRateChangeBanner(nowMs: number): string {
    const changes = getUpcomingRateChanges(nowMs, 45);
    if (changes.length === 0) { return ''; }
    // Group by effective date so Carbon + Argon (2026-12-01) and Flash 3.6/3.7/3.8 (2027-01-01) read cleanly.
    const byDate = new Map<string, typeof changes>();
    for (const change of changes) {
        const list = byDate.get(change.effectiveDate) || [];
        list.push(change);
        byDate.set(change.effectiveDate, list);
    }
    const items: string[] = [];
    for (const [date, group] of byDate.entries()) {
        const names = group.map(g => g.familyLabel).join(', ');
        const days = group[0].daysRemaining;
        const mult = group[0].multiplier;
        const sample = group[0];
        items.push(`<li><strong>${esc(names)}</strong>: ${tBiHtml(
            `intro rate ($${sample.currentPricing.input}/$${sample.currentPricing.output}) ends before ${date} (${days}d left → ${mult}× standard $${sample.nextPricing.input}/$${sample.nextPricing.output})`,
            `优惠价（$${sample.currentPricing.input}/$${sample.currentPricing.output}）将于 ${date} 结束（剩余 ${days} 天 → ${mult}× 标准价 $${sample.nextPricing.input}/$${sample.nextPricing.output}）`,
        )}</li>`);
    }
    const clockSvg = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    const bannerTip = richTipAttrs(
        'prc-rate-change-banner',
        tBi('Scheduled API Rate Changes', '官方定时调价说明'),
        tBi(
            'Prices are listed as Input / Output USD per 1M tokens. Calls before the effective date keep their historical intro rate.',
            '括号内价格格式为「输入 / 输出（每百万 Token 美元）」，调价日期前的历史调用会继续按旧优惠价计算。',
        ),
        tBi('Cutover rule: automatic transition at 00:00 UTC on the effective date', '生效规则：按官方公布日期的 UTC 00:00 自动切换'),
    );
    return `<div class="rate-change-banner" role="note">
        <div class="rate-change-banner-head" ${bannerTip} tabindex="0">${clockSvg}<span>${tBiHtml('Upcoming Scheduled Rate Changes', '官方定时调价提醒')}</span></div>
        <ul class="rate-change-banner-list">${items.join('')}</ul>
    </div>`;
}

function fmtTok(n: number): string {
    if (n >= 1_000_000) { return (n / 1_000_000).toFixed(1) + 'M'; }
    if (n >= 1_000) { return (n / 1_000).toFixed(1) + 'k'; }
    return String(n);
}

function fmtTokPrice(tokens: number, price: number): string {
    return tBi(
        `${fmtTok(tokens)} tokens × $${price} per 1M`,
        `${fmtTok(tokens)} tokens × $${price} 每百万`,
    );
}

// ─── Unified Cost Panel ──────────────────────────────────────────────────────

function buildCostPanel(
    rows: import('./pricing-store').ModelCostRow[],
    grandTotal: number,
    summary: GMSummary | null | undefined,
    ledgerSettled?: LedgerSettledEntry[],
    todayLedgerActive?: LedgerAccountBucket[],
    hasUnmeteredImageUsage = false,
    currency: CurrencyInput = 'USD',
    costBasis: PricingCostBasis = 'with_cache',
    scope = '',
    technical = false,
): string {
    const priced = rows.filter(r => r.pricing);
    const unpriced = rows.filter(r => !r.pricing);
    if (priced.length === 0 && unpriced.length === 0 && grandTotal <= 0) { return ''; }

    const basisSummary = computeCacheVsUncachedSummary(rows, {
        currency,
        costBasis,
        hasUnmeteredImageUsage,
    });
    const effectiveGrandTotal = costBasis === 'uncached_list' && basisSummary.costWithoutCacheUsd !== null
        ? basisSummary.costWithoutCacheUsd
        : grandTotal;

    const topModel = priced.length > 0 ? priced[0] : null;
    const totalCalls = (todayLedgerActive?.length ? todayLedgerActive.reduce((s, e) => s + (e.totalCalls || 0), 0) : (summary?.totalCalls || 0))
        + (ledgerSettled ? ledgerSettled.reduce((s, e) => s + (e.totalCalls || 0), 0) : 0);
    const avgPerCall = totalCalls > 0 ? effectiveGrandTotal / totalCalls : 0;
    const isPartial = unpriced.length > 0 || hasUnmeteredImageUsage;
    const allUnavailable = !Number.isFinite(grandTotal) || (unpriced.length > 0 && priced.length === 0 && grandTotal <= 0) || (basisSummary.allNoEvidence && grandTotal <= 0);

    const totalCacheSavedUsd = basisSummary.savedUsd ?? 0;
    let totalThinkingCostUsd = 0;
    for (const r of priced) {
        if (!r.costBreakdownUnavailable && r.pricing) {
            totalThinkingCostUsd += r.thinkingCost;
        }
    }

    const resolvedCurrency = resolveCurrencyConfig(currency);
    let html = `<section><h2 class="act-section-title"><span>${tBiHtml('Current ledger', '当前账本')}</span></h2>
        <div class="prc-scope">${esc(scope)}</div>`;
    html += `<div class="cost-panel" data-cost-basis="${costBasis}" data-currency="${esc(resolvedCurrency.preset.code)}" data-currency-symbol="${esc(resolvedCurrency.preset.symbol)}" data-fx-rate="${esc(String(resolvedCurrency.ratePerUsd))}" data-fx-custom="${resolvedCurrency.isCustomRate ? 'true' : 'false'}">`;
    // ── Summary chips (inline, compact, frozen #acmRichTipPopover) ──
    html += '<div class="cost-chips">';
    const totalLabel = basisSummary.allNoEvidence && grandTotal <= 0
        ? '<span>—</span>'
        : allUnavailable
            ? `<span>${tBiHtml('Not available', '暂无法估算')}</span>`
            : `<span>${esc(fmtCost(effectiveGrandTotal, currency))}</span>${isPartial ? ` <small>${tBiHtml('Partial total', '已知小计')}</small>` : ''}`;
    const totalTip = allUnavailable
        ? richTipAttrs(
            'prc-cost-chip-total',
            tBi('Cost Not Available', '暂无法估算'),
            tBi(
                'None of the active models have a verified public API price or valid usage date yet, so an API reference total cannot be computed.',
                '当前已调用模型均缺少已核实公开 API 单价或调价所需的调用日期，因此暂无法估算费用。',
            ),
            tBi('Trigger: 0 priced models and $0 known total · Set custom prices below', '触发条件：无已定价模型且已知费用为 0 · 可在下方填写自定义单价'),
        )
        : isPartial
            ? richTipAttrs(
                'prc-cost-chip-total',
                tBi('Partial Total (API Reference)', '已知小计（API 参考估算）'),
                tBi(
                    'Only includes models with verified public API rates; unpriced models or unmetered image-generation fees are excluded. This is an API reference estimate, not your subscription bill.',
                    '仅汇总了有核实 API 单价的模型费用，未计入未定价模型或未上报的图片生成费用；此数值为公开 API 参考估算，并非订阅实际账单。',
                ),
                tBi(
                    `Trigger: ${unpriced.length > 0 ? `${unpriced.length} unpriced model(s)` : ''}${unpriced.length > 0 && hasUnmeteredImageUsage ? ' + ' : ''}${hasUnmeteredImageUsage ? 'unmetered image usage' : ''}`,
                    `触发条件：${unpriced.length > 0 ? `${unpriced.length} 个未定价模型` : ''}${unpriced.length > 0 && hasUnmeteredImageUsage ? ' + ' : ''}${hasUnmeteredImageUsage ? '未计费生图用量' : ''}`,
                ),
            )
            : richTipAttrs(
                'prc-cost-chip-total',
                tBi('Estimated API Reference Cost', 'API 参考估算总费用'),
                tBi(
                    `Estimated ${resolvedCurrency.preset.code} equivalent if billed at public per-1M token API list rates — not your actual Antigravity subscription charge.`,
                    `按各模型公开每百万 Token API 标价折算的 ${resolvedCurrency.preset.code} 参考费用，并非你的 Antigravity 订阅实际扣费。`,
                ),
                tBi('Sum of active today ledger + settled quota cycles', '口径：今日活跃账本 + 已结算配额周期之和'),
            );
    html += `<span class="cost-chip cost-chip-total${isPartial ? ' is-partial' : ''}" ${totalTip} tabindex="0">${totalLabel}</span>`;
    if (topModel && Number.isFinite(topModel.totalCost)) {
        const topTip = richTipAttrs(
            'prc-cost-chip-top',
            tBi('Top Spender', '最高消费模型'),
            tBi(
                `${topModel.name} accounts for the largest share of API reference cost in this view (${fmtCost(topModel.totalCost, currency)}).`,
                `${topModel.name} 在当前统计窗口内占 API 参考估算费用最高（${fmtCost(topModel.totalCost, currency)}）。`,
            ),
            topModel.responseModel && topModel.responseModel !== topModel.name
                ? `${topModel.name} · ${topModel.responseModel}`
                : tBi(`Ranked by total reference ${resolvedCurrency.preset.code} cost`, '按模型估算总费用降序排列'),
        );
        html += `<span class="cost-chip" ${topTip} tabindex="0"><span>${esc(topModel.name)} ${esc(fmtCost(topModel.totalCost, currency))}</span></span>`;
    }
    if (!isPartial && !allUnavailable && totalCalls > 0) {
        const avgTip = richTipAttrs(
            'prc-cost-chip-avg',
            tBi('Average Cost per Call', '平均单次调用费用'),
            tBi(
                'Average API reference cost across every recorded model call in this period.',
                '当前统计窗口内平均每次模型调用折合的 API 参考费用。',
            ),
            tBi(
                `Formula: ${fmtCost(effectiveGrandTotal, currency)} ÷ ${totalCalls} ${totalCalls === 1 ? 'call' : 'calls'}`,
                `计算公式：${fmtCost(effectiveGrandTotal, currency)} ÷ ${totalCalls} 次调用`,
            ),
        );
        html += `<span class="cost-chip" ${avgTip} tabindex="0"><span>${esc(fmtCost(avgPerCall, currency))} ${tBiHtml('per call', '每次')}</span></span>`;
    }
    const totalSavedLabel = fmtSavedMagnitude(totalCacheSavedUsd, currency);
    if (basisSummary.isNetCacheWriteSurcharge) {
        const surchargeTip = richTipAttrs(
            'prc-cost-chip-surcharge',
            tBi('Net Cache Write Investment', '缓存写入净投入'),
            tBi(
                'Cache write fees exceeded cache read discounts in this window. Write rates depend on the model, date and cache lifetime.',
                '当前统计窗口内，缓存写入费用高于读取折扣。写入单价取决于模型、日期和缓存有效期。',
            ),
            tBi('Signed delta: shown honestly as Net cache write +X%, never negative savings', '有符号差额：诚实显示为「缓存写入净投入 +X%」，绝不渲染负号节省'),
        );
        html += `<span class="cost-chip cost-chip-surcharge" data-cache-net-write="true" ${surchargeTip} tabindex="0"><span>${esc(basisSummary.deltaDisplay)}</span></span>`;
    } else if (totalSavedLabel) {
        const savedTip = richTipAttrs(
            'prc-cost-chip-saved',
            tBi('Prompt Cache Savings', '提示词缓存节省'),
            tBi(
                'Estimated savings from cache reads after accounting for measured cache writes.',
                '按缓存读取折扣和已确认的缓存写入费用计算的预计节省金额。',
            ),
            tBi('Uncached list cost minus the estimated cost with caching', '按全价输入估算的费用减去含缓存的估算费用'),
        );
        html += `<span class="cost-chip cost-chip-saved" ${savedTip} tabindex="0"><span>${tBiHtml('Estimated cache difference', '缓存估算差额')} ${esc(totalSavedLabel)}</span></span>`;
    }
    if (totalThinkingCostUsd > 0 && grandTotal > 0) {
        const thinkSharePct = Math.round((totalThinkingCostUsd / grandTotal) * 100);
        if (thinkSharePct > 0) {
            const thinkTip = richTipAttrs(
                'prc-cost-chip-thinking',
                tBi('Thinking Cost Share', '思考费用占比'),
                tBi(
                    'Portion of total API reference cost spent on internal reasoning/thinking tokens.',
                    '总参考费用中由模型内部思考（Thinking）Token 产生的费用占比。',
                ),
                tBi(
                    `Thinking (${fmtCost(totalThinkingCostUsd, currency)}) is priced separately and excluded from Output to prevent double-counting`,
                    `思考费用（${fmtCost(totalThinkingCostUsd, currency)}）单独计价且已从输出费用中剔除，不会重复计算`,
                ),
            );
            html += `<span class="cost-chip" ${thinkTip} tabindex="0"><span>${tBiHtml('Thinking', '思考占比')} ${thinkSharePct}%</span></span>`;
        }
    }
    const modelsTip = richTipAttrs(
        'prc-cost-chip-models',
        tBi('Priced Models', '已定价模型数'),
        tBi(
            'Number of called models that currently have a verified, mapped-base, or custom price applied.',
            '当前窗口内已匹配到官方参考价、底座映射价或自定义单价的模型数量。',
        ),
        unpriced.length > 0
            ? tBi(`${unpriced.length} additional model(s) unpriced`, `另有 ${unpriced.length} 个模型暂未定价`)
            : tBi('All called models are priced', '所有已调用模型均有单价'),
    );
    html += `<span class="cost-chip" ${modelsTip} tabindex="0"><span>${tBiHtml('Models priced', '已计价模型')} ${priced.length}/${rows.length}</span></span>`;
    if (totalCalls > 0) {
        const callsTip = richTipAttrs(
            'prc-cost-chip-calls',
            tBi('Total Model Calls', '模型调用总数'),
            tBi(
                'Total model invocations aggregated across today’s live ledger and settled quota-reset windows.',
                '今日实时账本与已结算配额周期累计统计的模型调用总次数。',
            ),
        );
        html += `<span class="cost-chip" ${callsTip} tabindex="0"><span>${totalCalls} ${tBiHtml(totalCalls === 1 ? 'call' : 'calls', '调用')}</span></span>`;
    }
    html += '</div>';

    if (!allUnavailable) {
        html += `<div class="prc-comparison">
            <div data-up="effective">${tBiHtml('With cache', '含缓存估算')} <strong>${esc(basisSummary.effectiveDisplay)}</strong></div>
            <div data-up="raw">${tBiHtml('Uncached list', '无缓存原价')} <strong>${esc(basisSummary.uncachedDisplay)}</strong></div>
        </div>`;
    }

    // ── Bar chart (proportional per-model) ──
    const chartSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`;
    const detailSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
    if (priced.some(r => Number.isFinite(r.totalCost))) {
        html += `<div class="cost-bar-section">`;
        html += `<div class="cost-sub-header">${chartSvg}<span>${tBiHtml('By model · relative to highest cost', '各模型费用 · 按最高金额对比')}</span></div>`;
        const maxCost = priced.reduce((max, r) => Math.max(max, r.totalCost || 0), 0);
        for (let ri = 0; ri < priced.length; ri++) {
            const r = priced[ri];
            const rowSlug = `${toSafeTipKey(r.name)}-${ri}`;
            const pct = maxCost > 0 && r.totalCost > 0 ? (r.totalCost / maxCost) * 100 : 0;
            const total = r.totalCost || 1;
            const inputPct = (r.inputCost / total) * pct;
            const outputPct = (r.outputCost / total) * pct;
            const cachePct = ((r.cacheCost + (r.cacheWriteCost ?? 0)) / total) * pct;
            const thinkPct = (r.thinkingCost / total) * pct;

            const barLabelTip = richTipAttrs(
                `prc-bar-label-${rowSlug}`,
                r.name,
                tBi(
                    `Estimated API reference total: ${fmtCost(r.totalCost, currency)} (${pct.toFixed(0)}% of top model).`,
                    `该模型 API 参考估算合计 ${fmtCost(r.totalCost, currency)}（占最高模型 ${pct.toFixed(0)}%）。`,
                ),
                r.responseModel && r.responseModel !== r.name ? r.responseModel : undefined,
            );
            const segHistTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-hist`,
                tBi('Historical Total', '历史汇总费用'),
                tBi(
                    'Preserved frozen cost from settled cycles where per-token cost components are no longer split.',
                    '来自已结算归档周期的冻结总费用，无法再拆分为各类 Token 明细。',
                ),
                tBi(`Recorded total: ${fmtCost(r.totalCost, currency)}`, `已记录合计：${fmtCost(r.totalCost, currency)}`),
            );
            const segInTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-in`,
                tBi('Input Cost', '输入费用'),
                tBi(
                    `Fresh (non-cached) prompt input tokens billed at the standard input rate: ${fmtCost(r.inputCost, currency)}.`,
                    `未命中缓存的新增提示词输入费用：${fmtCost(r.inputCost, currency)}。`,
                ),
                r.usesHistoricalRates
                    ? `${tBi('Priced at each call date', '按每次调用日期计价')} · ${fmtTok(r.inputTokens)} tokens`
                    : fmtTokPrice(r.inputTokens, r.pricing!.input),
            );
            const segOutTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-out`,
                tBi('Output Cost (Visible)', '输出费用（可见正文）'),
                tBi(
                    `Visible response tokens excluding thinking tokens: ${fmtCost(r.outputCost, currency)}.`,
                    `可见回复正文 Token 费用（已排除思考 Token，避免重复计费）：${fmtCost(r.outputCost, currency)}。`,
                ),
                r.usesHistoricalRates
                    ? `${tBi('Priced at each call date', '按每次调用日期计价')} · ${fmtTok(r.outputTokens)} tokens`
                    : fmtTokPrice(r.outputTokens, r.pricing!.output),
            );
            const segCacheTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-cache`,
                tBi('Cache Cost', '缓存费用'),
                tBi(
                    `Cache reads ${fmtCost(r.cacheCost, currency)} · Classified writes ${fmtCost(r.cacheWriteCost ?? 0, currency)}`,
                    `缓存读取 ${fmtCost(r.cacheCost, currency)} · 已知有效期的写入 ${fmtCost(r.cacheWriteCost ?? 0, currency)}`,
                ),
                r.cacheWriteTokens ? tBi(`${fmtTok(r.cacheTokens)} read · ${fmtTok(r.cacheWriteTokens)} written`,
                    `读取 ${fmtTok(r.cacheTokens)} · 写入 ${fmtTok(r.cacheWriteTokens)}`) : r.usesHistoricalRates
                    ? `${tBi('Priced at each call date', '按每次调用日期计价')} · ${fmtTok(r.cacheTokens)} tokens`
                    : fmtTokPrice(r.cacheTokens, r.pricing!.cacheRead),
            );
            const segThinkTip = richTipAttrs(
                `prc-bar-seg-${rowSlug}-think`,
                tBi('Thinking Cost', '思考费用'),
                tBi(
                    `Internal reasoning tokens priced separately and excluded from Output above: ${fmtCost(r.thinkingCost, currency)}.`,
                    `内部思考 Token 费用，单独计价且不重复计入上方输出：${fmtCost(r.thinkingCost, currency)}。`,
                ),
                r.usesHistoricalRates
                    ? `${tBi('Priced at each call date', '按每次调用日期计价')} · ${fmtTok(r.thinkingTokens)} tokens`
                    : fmtTokPrice(r.thinkingTokens, r.pricing!.thinking),
            );

            html += `<div class="cost-bar-row">
                <span class="cost-bar-label" ${barLabelTip} tabindex="0">${esc(r.name)}</span>
                <div class="cost-bar-track">
                    ${r.costBreakdownUnavailable ? `<div class="cost-bar-seg cost-seg-historical" style="width:${pct}%" ${segHistTip} tabindex="0"></div>` : `
                    ${inputPct > 0 ? `<div class="cost-bar-seg cost-seg-input" style="width:${inputPct}%" ${segInTip} tabindex="0"></div>` : ''}
                    ${outputPct > 0 ? `<div class="cost-bar-seg cost-seg-output" style="width:${outputPct}%" ${segOutTip} tabindex="0"></div>` : ''}
                    ${cachePct > 0 ? `<div class="cost-bar-seg cost-seg-cache" style="width:${cachePct}%" ${segCacheTip} tabindex="0"></div>` : ''}
                    ${thinkPct > 0 ? `<div class="cost-bar-seg cost-seg-think" style="width:${thinkPct}%" ${segThinkTip} tabindex="0"></div>` : ''}`}
                </div>
                <span class="cost-bar-val">${esc(fmtCost(r.totalCost, currency))}</span>
            </div>`;
        }

        // Legend with structured explanations (Output vs Thinking exclusion, Cache Write / 5m TTL note)
        const legInTip = richTipAttrs(
            'prc-legend-input',
            tBi('Input', '输入'),
            tBi('Fresh prompt tokens not served from prompt cache.', '未命中缓存、需完整重新计算的新增输入 Token。'),
        );
        const legOutTip = richTipAttrs(
            'prc-legend-output',
            tBi('Output', '输出'),
            tBi(
                'Visible assistant reply tokens. Thinking tokens are already subtracted here so they are never double-counted.',
                '助手输出的可见正文 Token；已扣除思考 Token，不会与下方思考费用重复计价。',
            ),
            tBi('Formula: max(0, outputTokens − thinkingTokens)', '口径：总输出 Token − 思考 Token'),
        );
        const legCacheTip = richTipAttrs(
            'prc-legend-cache',
            tBi('Cache', '缓存'),
            tBi(
                'Includes cache reads and writes with a reported lifetime and an applicable rate.',
                '包括缓存读取，以及已上报有效期且有适用费率的缓存写入。',
            ),
        );
        const legThinkTip = richTipAttrs(
            'prc-legend-thinking',
            tBi('Thinking', '思考'),
            tBi(
                'Internal reasoning tokens generated before the final answer, priced at the model’s thinking rate and shown separately from Output.',
                '模型在给出正文前产生的内部思考 Token，按思考单价计费，并在费用明细中独立于输出展示。',
            ),
        );
        html += `<div class="cost-legend">
            <span class="cost-legend-item" ${legInTip} tabindex="0"><span class="cost-legend-dot cost-seg-input"></span><span>${tBiHtml('Input', '输入')}</span></span>
            <span class="cost-legend-item" ${legOutTip} tabindex="0"><span class="cost-legend-dot cost-seg-output"></span><span>${tBiHtml('Output', '输出')}</span></span>
            <span class="cost-legend-item" ${legCacheTip} tabindex="0"><span class="cost-legend-dot cost-seg-cache"></span><span>${tBiHtml('Cache', '缓存')}</span></span>
            <span class="cost-legend-item" ${legThinkTip} tabindex="0"><span class="cost-legend-dot cost-seg-think"></span><span>${tBiHtml('Thinking', '思考')}</span></span>
        </div>`;
        html += `</div>`; // cost-bar-section
    }

    // ── Per-model cost breakdown ──
    if (priced.length > 0) {
        html += `<details class="cost-detail-section usage-fold" id="usageModelBreakdown">`;
        html += `<summary>${detailSvg}${technical ? tBiHtml('Token cost breakdown', 'Token 费用明细') : tBiHtml('How costs add up', '费用明细')} · ${priced.length}</summary>`;
        html += '<div class="cost-detail-rows">';
        for (let ri = 0; ri < priced.length; ri++) {
            const r = priced[ri];
            const rowSlug = `${toSafeTipKey(r.name)}-${ri}`;
            const rateMeta = (tokens: number, rate: number): string => r.usesHistoricalRates
                ? `${tBi('Priced at each call date', '按每次调用日期计价')} · ${fmtTok(tokens)} tokens`
                : fmtTokPrice(tokens, rate);
            const rowSavedUsd = uncachedCost(r) - r.totalCost;
            const rowSavedLabel = fmtSavedMagnitude(rowSavedUsd, currency);
            const rowThinkShare = !r.costBreakdownUnavailable && r.thinkingCost > 0 && r.totalCost > 0
                ? Math.round((r.thinkingCost / r.totalCost) * 100)
                : 0;
            const provBadge = r.provenance === 'mapped_base'
                ? ` ${renderProvenanceBadge('mapped_base', r.mappedBaseLabel, `detail-${rowSlug}`)}`
                : '';
            const nameTip = richTipAttrs(
                `prc-detail-name-${rowSlug}`,
                r.name,
                r.responseModel && r.responseModel !== r.name
                    ? tBi(`Matched backend response model: ${r.responseModel}`, `匹配到的后端响应模型：${r.responseModel}`)
                    : tBi('Per-category API reference cost breakdown for this model.', '此模型按 Token 类别拆分的 API 参考费用明细。'),
                tBi(`Total: ${fmtCost(r.totalCost, currency)}`, `合计：${fmtCost(r.totalCost, currency)}`),
            );
            const detInTip = richTipAttrs(
                `prc-detail-in-${rowSlug}`,
                tBi('Input Cost', '输入费用'),
                tBi('Fresh non-cached input tokens billed at standard input pricing.', '未命中缓存的新增输入 Token 费用。'),
                rateMeta(r.inputTokens, r.pricing!.input),
            );
            const detOutTip = richTipAttrs(
                `prc-detail-out-${rowSlug}`,
                tBi('Output Cost (excl. Thinking)', '输出费用（不含思考）'),
                tBi('Visible output tokens only; thinking tokens are excluded here and itemized separately.', '仅计入可见正文输出 Token；思考 Token 已剔除并单独列项。'),
                rateMeta(r.outputTokens, r.pricing!.output),
            );
            const detCacheTip = richTipAttrs(
                `prc-detail-cache-${rowSlug}`,
                tBi('Cache Read Cost', '缓存读取费用'),
                tBi('Cached prompt tokens billed at the discounted read rate.', '按折扣费率计算的缓存读取费用。'),
                rateMeta(r.cacheTokens, r.pricing!.cacheRead),
            );
            const detThinkTip = richTipAttrs(
                `prc-detail-think-${rowSlug}`,
                tBi('Thinking Cost', '思考费用'),
                tBi('Reasoning/thinking tokens billed separately and excluded from Output above.', '内部思考 Token 费用，单独计费且不计入上方输出。'),
                rateMeta(r.thinkingTokens, r.pricing!.thinking),
            );
            const detSavedTip = richTipAttrs(
                `prc-detail-saved-${rowSlug}`,
                tBi('Saved by Prompt Cache', '缓存预计节省'),
                tBi('Uncached list cost minus estimated cost with measured reads and writes.', '按全价输入估算的费用减去已计入缓存读写的估算费用。'),
            );
            html += `<div class="cost-detail-row">
                <span class="cost-detail-name" ${nameTip} tabindex="0">${esc(r.name)}${provBadge}</span>
                <div class="cost-detail-items">
                    ${r.costBreakdownUnavailable ? `<span class="cost-note">${tBiHtml('Historical total; token cost breakdown unavailable', '历史总费用；各类 Token 费用明细不可用')}</span>` : `
                    <span class="cost-detail-item" ${detInTip} tabindex="0">
                        <span class="cost-legend-dot cost-seg-input"></span>${tBiHtml('Input', '输入')} ${esc(fmtCost(r.inputCost, currency))}
                    </span>
                    <span class="cost-detail-item" ${detOutTip} tabindex="0">
                        <span class="cost-legend-dot cost-seg-output"></span>${tBiHtml('Output', '输出')} ${esc(fmtCost(r.outputCost, currency))}
                    </span>
                    <span class="cost-detail-item" ${detCacheTip} tabindex="0">
                        <span class="cost-legend-dot cost-seg-cache"></span>${tBiHtml('Cache read', '缓存读取')} ${esc(fmtCost(r.cacheCost, currency))}
                    </span>
                    ${r.cacheWriteTokens ? `<span class="cost-detail-item"><span class="cost-legend-dot cost-seg-cache"></span>${tBiHtml('Cache write', '缓存写入')} ${esc(fmtCost(r.cacheWriteCost ?? 0, currency))}</span>` : ''}
                    ${r.thinkingTokens > 0 ? `<span class="cost-detail-item" ${detThinkTip} tabindex="0">
                        <span class="cost-legend-dot cost-seg-think"></span>${tBiHtml('Thinking', '思考')} ${esc(fmtCost(r.thinkingCost, currency))}${rowThinkShare > 0 ? ` <span class="cost-share-sub">(${rowThinkShare}%)</span>` : ''}
                    </span>` : ''}
                    ${rowSavedLabel ? `<span class="cost-detail-saved" ${detSavedTip} tabindex="0">${tBiHtml('Est. difference', '估算差额')} ${esc(rowSavedLabel)}</span>` : ''}`}
                </div>
                <span class="cost-detail-total">${esc(fmtCost(r.totalCost, currency))}</span>
            </div>`;
        }
        html += '</div>';
        html += '</details>'; // cost-detail-section
    }

    // Unpriced models note
    if (unpriced.length > 0) {
        html += `<p class="cost-note">${tBiHtml(
            unpriced.length === 1
                ? '1 model has calls that lack verified prices or usage dates'
                : `${unpriced.length} models lack verified prices or usage dates`,
            `${unpriced.length} 个模型缺少已核实价格或调用日期`,
        )}: ${unpriced.map(r => esc(r.name)).join(', ')}. ${tBiHtml(
            'The total is incomplete. Set custom prices below to include this usage.',
            '总费用尚不完整，请在下方设置自定义价格以计入这些用量。',
        )}</p>`;
    }

    html += `<div class="prc-info-bar">${PRC_INFO_SVG}<span class="prc-info-bar-body">${tBiHtml(
        'Estimates use published or custom rates. The cache comparison only covers priced models.',
        '估算采用公开或自定义单价。缓存对比只统计可计价的模型。',
    )}</span></div>`;

    html += '</div></section>';
    return html;
}

const PRC_INFO_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;

const FIELD_LABELS: Record<string, [string, string]> = {
    input: ['Input', '输入'],
    output: ['Output', '输出'],
    cacheRead: ['Cache Read', '缓存读取'],
    cacheWrite: ['Cache Write', '缓存写入'],
    thinking: ['Thinking', '思考'],
};

function pricingDisplayName(model: string): string {
    const claude = model.match(/^claude-(opus|sonnet)-(\d+)-(\d+)$/);
    if (claude) { return `Claude ${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}.${claude[3]}`; }
    return model.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function editablePriceKeys(merged: Record<string, ModelPricing>): string[] {
    const keys = Object.keys(merged);
    const configuredIds = new Set(keys.map(resolveModelId));
    // A newly discovered chat model can be priced before the first call.
    // Keep existing localized overrides and the four mapped routes editable.
    // Shared response aliases must never become a tier-specific editor key.
    for (const { placeholderId, modelId, isImageGeneration } of getModelSpecs()) {
        if (!isPlatformModelId(placeholderId) || isImageGeneration || configuredIds.has(placeholderId)
            || findPricing(placeholderId, undefined, 'strict')) { continue; }
        const key = isSafeModelKey(modelId) && resolveModelId(modelId) === placeholderId ? modelId : placeholderId;
        keys.push(key);
        configuredIds.add(placeholderId);
    }
    return keys;
}

function orchestratorPricingNote(mode: OrchestratorPricingMode = getOrchestratorPricingMode()): string {
    const leadEn = 'Custom Orchestrator Mode executes on concrete Orchestrator and Executor models (e.g. Gemini 4 Neon/Carbon/Argon, Claude Opus 5.5, Gemini 4 Hydrogen, Claude Sonnet 5.5) and bills each call automatically at its base model rate with no orchestration surcharge. ';
    const leadZh = '自定义编排模式会直接调用具体的编排模型与执行模型（如 Gemini 4 Neon/Carbon/Argon、Claude Opus 5.5、Gemini 4 Hydrogen、Claude Sonnet 5.5），按每次调用实际记录的底座模型自动计费，无额外编排加价。';
    const tailEn = mode === 'mapped'
        ? 'Mapped Base Pricing uses the verified base model. The worker may use Gemini Helium or Gemini 4 Hydrogen depending on the recorded label and host catalog.'
        : 'In Strict Mode, legacy server-managed Orchestrator (Neon/Carbon/Argon) and Orchestrator Worker entries remain unpriced unless custom-overridden.';
    const tailZh = mode === 'mapped'
        ? '“按底座估算”使用已核实的底座单价。执行工作模型可以是 Gemini Helium 或 Gemini 4 Hydrogen，具体取决于记录的名称和宿主模型目录。'
        : '在严格模式下，旧版服务端托管编排模型（Neon/Carbon/Argon）与执行工作模型仅在自定义单价后计费。';
    return `<li>${tBiHtml(leadEn + tailEn, leadZh + tailZh)}</li>`;
}

function heliumPricingNote(): string {
    const { source, launchDate, usdPerMillion: rates } = HELIUM_STANDARD_API;
    return `<li>${tBiHtml(
        `Gemini Helium standard API reference from ${launchDate} (USD per 1M tokens). Input $${rates.input.toFixed(2)}, output including thinking $${rates.output.toFixed(2)}, implicit cache reads $${rates.cacheRead}. No cache write fee.`,
        `Gemini Helium 标准 API 参考价（自 ${launchDate} 起，每百万 tokens，USD）。输入 $${rates.input.toFixed(2)}，输出（含思考）$${rates.output.toFixed(2)}，隐式缓存读取 $${rates.cacheRead}。缓存写入不收费。`,
    )} <a data-action="openExternalUrl" data-url="${source}" href="${source}" target="_blank" rel="noopener noreferrer">${tBiHtml('Official pricing', '官方价格')}</a></li>`;
}

function gemini4CacheWriteNote(): string {
    const { effectiveDate, inputMultiplier, source } = GEMINI_4_WRITE_CHANGE;
    return `<li>${tBiHtml(
        `From ${effectiveDate} UTC, Gemini 4 Neon, Hydrogen, Carbon and Argon charge ${inputMultiplier}× the Standard input rate for tokens written to cache with a minimum 5-minute TTL. This change excludes Helium and Batch. The estimate here omits write fees when write counts or lifetimes are unknown.`,
        `自 ${effectiveDate}（UTC）起，Gemini 4 Neon、Hydrogen、Carbon 和 Argon 按标准输入单价的 ${inputMultiplier} 倍收取缓存写入费，默认有效期至少 5 分钟。此调整不含 Helium 和 Batch。写入量或有效期未知时，此处估算不计写入费。`,
    )} <a data-action="openExternalUrl" data-url="${source}" href="${source}" target="_blank" rel="noopener noreferrer">${tBiHtml('Cache pricing', '缓存价格')}</a></li>`;
}

function cutoverGemini4PricingNote(modelName: string, url: string): string {
    return `<li>${tBiHtml(
        `${modelName} standard API reference (USD per 1M tokens): input $2, output including thinking $10, implicit cache reads $0.10 through 2026-11-30; $4, $20, $0.20 from 2026-12-01. Automatic changes use UTC dates; day-only archives use their saved calendar day. Explicit caching is not supported. These are not Batch/Flex rates or Antigravity subscription charges.`,
        `${modelName} 标准 API 参考价（每百万 tokens，USD）：截至 2026-11-30，输入 $2、输出（含思考）$10、隐式缓存读取 $0.10；自 2026-12-01 起为 $4、$20、$0.20。自动切价按 UTC 日期，只有日期的归档按保存的日历日期计价。不支持显式缓存。这不是 Batch/Flex 费率，也不是 Antigravity 订阅收费。`,
    )} <a data-action="openExternalUrl" data-url="${url}" href="${url}" target="_blank" rel="noopener noreferrer">${tBiHtml('Official pricing', '官方价格')}</a></li>`;
}

function neonPricingNote(): string {
    return `<li>${tBiHtml(
        'Gemini 4 Neon standard API reference (USD per 1M tokens), verified 2026-11-22: input $3.00, output including thinking $15.00, implicit cache reads $0.15 (95% off), flat across the full 1M context window. The same rates apply to Low, Medium, High, and Extra High (XHigh). Explicit caching is currently unsupported.',
        'Gemini 4 Neon 标准 API 参考价（每百万 tokens，USD），2026-11-22 核实：输入 $3.00、输出（含思考）$15.00、隐式缓存读取 $0.15（95% 折扣），1M 上下文全窗口统一费率。Low、Medium、High 和 Extra High（XHigh）四档使用相同费率。当前不支持显式缓存。',
    )} <a data-action="openExternalUrl" data-url="https://aistudio.google.com/docs/whats-new-gemini-4-neon" href="https://aistudio.google.com/docs/whats-new-gemini-4-neon" target="_blank" rel="noopener noreferrer">${tBiHtml('Official pricing', '官方价格')}</a></li>`;
}

function hydrogenPricingNote(): string {
    return `<li>${tBiHtml(
        'Gemini 4 Hydrogen standard API reference (USD per 1M tokens), verified 2026-11-13: input $1.50, output including thinking $7.50, implicit cache reads $0.075. The same rates apply to Low, Medium, High and Extra High (XHigh). Explicit caching is not supported. These are not Batch/Flex rates or Antigravity subscription charges.',
        'Gemini 4 Hydrogen 标准 API 参考价（每百万 tokens，USD），2026-11-13 核实：输入 $1.50、输出（含思考）$7.50、隐式缓存读取 $0.075。Low、Medium、High 和 Extra High（XHigh）四档使用相同费率。不支持显式缓存。这不是 Batch/Flex 费率，也不是 Antigravity 订阅收费。',
    )} <a data-action="openExternalUrl" data-url="https://aistudio.google.com/docs/pricing#gemini-4-hydrogen" href="https://aistudio.google.com/docs/pricing#gemini-4-hydrogen" target="_blank" rel="noopener noreferrer">${tBiHtml('Official pricing', '官方价格')}</a></li>`;
}

function carbonPricingNote(): string {
    return cutoverGemini4PricingNote('Gemini 4 Carbon', 'https://aistudio.google.com/docs/pricing#gemini-4-carbon');
}

function argonPricingNote(): string {
    return cutoverGemini4PricingNote('Gemini 4 Argon', 'https://ai.google.dev/gemini-api/docs/pricing#gemini-4-argon');
}

interface PricingEditorRowSpec {
    name: string;
    responseModel: string;
    isCalled: boolean | null;
    originalKey?: string;
}

function renderPricingEditorSection(
    entries: PricingEditorRowSpec[],
    custom: Record<string, ModelPricing>,
    mode: OrchestratorPricingMode,
    isDefaultTable: boolean,
): string {
    if (entries.length === 0) { return ''; }
    const fields: (keyof ModelPricing)[] = ['input', 'output', 'cacheRead', 'thinking'];
    const pfx = isDefaultTable ? 'def' : 'edit';
    const unitNoteTip = richTipAttrs(
        isDefaultTable ? 'prc-default-unit-note' : 'prc-edit-unit-note',
        tBi('API Reference Unit', 'API 参考计价单位'),
        tBi(
            'All rates are in USD per 1,000,000 tokens for API reference estimates — separate from Antigravity subscription pricing.',
            '所有价格均以「美元 / 百万 Token」为单位，用于计算公开 API 参考估算值，与 Antigravity 订阅费用无关。',
        ),
    );
    let html = `<h2 class="act-section-title"><span>${tBiHtml('Custom Pricing', '自定义价格')}</span> <span class="prc-unit-note" ${unitNoteTip} tabindex="0">(${tBiHtml('USD per 1M tokens', '每百万 tokens (USD)')})</span></h2><div class="prc-edit-section">
        <p class="prc-scope">${tBiHtml('Enter all four rates per model. Leave a row blank to use its default. Changes affect estimates only.',
            '每个模型请填全四项单价。整行留空则使用默认设置。修改只影响费用估算。')}</p><div class="prc-edit-list">`;

    // Keep active and overridden models visible, even when the rest of the catalog is closed.
    const isPrimary = (e: PricingEditorRowSpec) => e.isCalled || Object.hasOwn(custom, e.originalKey ?? e.responseModel);
    const primary = entries.filter(isPrimary);
    const ordered = primary.length ? [...primary, ...entries.filter(e => !isPrimary(e))] : entries;
    for (let i = 0; i < ordered.length; i++) {
        if (i && i === primary.length) {
            html += `<details class="usage-fold" id="usagePriceCatalog"><summary>${tBiHtml('Other models', '其他模型')} · ${ordered.length - i}</summary>`;
        }
        const entry = ordered[i];
        const slug = `${toSafeTipKey(entry.responseModel)}-${i}`;
        const key = entry.originalKey ?? entry.responseModel;
        const detail = resolvePricingDetail(key, custom, { orchestratorPricingMode: mode });
        const pricing = detail.pricing;
        const isCustom = Object.hasOwn(custom, key);
        const isMapped = detail.provenance === 'mapped_base';
        const rowStateClass = entry.isCalled === null ? '' : (entry.isCalled ? ' prc-edit-called' : ' prc-edit-uncalled');
        const provBadge = isCustom
            ? renderProvenanceBadge('custom', undefined, `${pfx}-${slug}`)
            : isMapped
                ? renderProvenanceBadge('mapped_base', detail.mappedBaseLabel, `${pfx}-${slug}`)
                : !pricing
                    ? renderProvenanceBadge('unpriced', undefined, `${pfx}-${slug}`)
                    : '';
        const mappedSub = isMapped && detail.mappedBaseLabel
            ? `<span class="prc-mapped-sub">→ ${esc(detail.mappedBaseLabel)}</span>`
            : '';
        const cardNameTip = richTipAttrs(
            `prc-${pfx}-name-${slug}`,
            entry.name,
            entry.responseModel && entry.responseModel !== entry.name
                ? tBi(`Pricing key: ${entry.responseModel}`, `价格表键值：${entry.responseModel}`)
                : tBi('Edit per-1M token USD rates to override built-in reference pricing for this model.', '可编辑每百万 Token 美元单价，覆盖此模型的内置参考价。'),
            isMapped && detail.mappedBaseLabel
                ? tBi(`Currently mapped to ${detail.mappedBaseLabel} (leave blank to keep mapped rate)`, `当前按 ${detail.mappedBaseLabel} 底座估算（留空则保持自动映射）`)
                : undefined,
        );
        const calledBadge = entry.isCalled
            ? `<span class="prc-called-badge" ${richTipAttrs(
                `prc-edit-active-${slug}`,
                tBi('Active Model', '当前已调用'),
                tBi('This model has recorded usage in the current cost window.', '此模型在当前费用统计窗口内存在调用记录。'),
            )}>${tBiHtml('Active', '已调用')}</span>`
            : '';

        html += `<div class="prc-edit-row${rowStateClass}" data-pricing-provenance="${detail.provenance}"><div class="prc-edit-row-left"><span class="prc-edit-card-name" ${cardNameTip} tabindex="0"><span class="prc-edit-card-name-text">${esc(entry.name)}</span>${calledBadge}${provBadge}${mappedSub}</span></div><div class="prc-edit-row-right">`;
        for (const f of fields) {
            const [en, zh] = FIELD_LABELS[f] || [f, f];
            const value = pricing && !isMapped ? String(pricing[f]) : '';
            const placeholder = isMapped && pricing ? String(pricing[f]) : tBi('Not set', '未设置');
            const mappedAttr = isMapped && pricing ? ` data-mapped-value="${esc(String(pricing[f]))}"` : '';
            html += `<label class="prc-edit-field"><span class="prc-edit-field-label">${tBiHtml(en, zh)}</span><input type="number" class="prc-edit-input pricing-input" data-model="${esc(entry.responseModel)}" data-field="${f}" data-original-value="${esc(value)}" data-was-custom="${isCustom ? '1' : '0'}" data-cache-write="${pricing?.cacheWrite ?? 0}"${mappedAttr} value="${esc(value)}" placeholder="${esc(placeholder)}" step="any" min="0" aria-label="${esc(entry.name)} ${esc(tBi(en, zh))}"></label>`;
        }
        html += `</div></div>`;
    }

    if (primary.length && primary.length < ordered.length) { html += '</details>'; }
    const resetLine = tBiHtml('To remove one override, clear its entire row and save. Missing prices are not zero prices.',
        '清空整行再保存可移除该模型的自定义单价。缺少价格不代表免费。');
    html += `</div><div class="prc-edit-actions"><button type="button" class="prc-btn prc-btn-primary" id="pricingSaveBtn"><span>${tBiHtml('Save Prices', '保存价格')}</span></button><details class="usage-fold"><summary>${tBiHtml('Restore defaults', '恢复默认')}</summary>
        <button type="button" class="prc-btn" id="pricingResetBtn"><span>${tBiHtml('Remove all custom prices', '移除所有自定义价格')}</span></button></details><span class="prc-feedback" id="pricingFeedback" role="status"></span></div>`;
    html += `<div class="prc-info-bar">${PRC_INFO_SVG}<div class="prc-info-bar-body"><ul><li>${tBiHtml('Edit prices above and click Save. Changes persist across sessions.', '编辑上方价格后点击“保存”，修改跨会话持久化。')}</li><li>${resetLine}</li>${orchestratorPricingNote(mode)}${heliumPricingNote()}${neonPricingNote()}${hydrogenPricingNote()}${carbonPricingNote()}${argonPricingNote()}${gemini4CacheWriteNote()}<li>${tBiHtml('Only reported 5-minute TTL or 1-hour writes with a verified or custom rate are priced. Unclassified writes are excluded from both estimates.', '仅对已上报 5 分钟或 1 小时有效期且有已核实或自定义费率的写入计价。有效期未知的写入不计入两种估算。')}</li><li>${tBiHtml('Default prices last updated:', '默认价格最后更新：')} <span class="prc-info-date">${PRICING_LAST_UPDATED}</span></li></ul></div></div></div>`;
    return html;
}

function buildEditablePricingTable(
    calledModelKeys: Set<string> | null,
    merged: Record<string, ModelPricing>,
    custom: Record<string, ModelPricing>,
    mode: OrchestratorPricingMode,
    masked: boolean,
): string {
    const editableKeys = editablePriceKeys(merged);
    const editorKeyById = new Map(editableKeys.map(key => [resolveModelId(key), key]));
    const calledEditorKeys = new Set(Array.from(calledModelKeys ?? [], key => {
        const id = resolveModelId(key);
        return id && !editableKeys.includes(key) ? editorKeyById.get(id) || key : key;
    }));
    const allEntries: PricingEditorRowSpec[] = [];
    for (const responseModel of calledEditorKeys) {
        allEntries.push({ name: normalizeModelDisplayName(responseModel), responseModel, isCalled: true });
    }
    for (const model of editableKeys) {
        if (!calledEditorKeys.has(model)) {
            const resolved = resolveModelId(model);
            allEntries.push({ name: resolved ? getModelDisplayName(resolved) : pricingDisplayName(model), responseModel: model, isCalled: calledModelKeys ? false : null });
        }
    }
    if (!masked) { return renderPricingEditorSection(allEntries, custom, mode, !calledModelKeys); }
    const safeEntries = new Map<string, PricingEditorRowSpec>();
    for (const entry of allEntries) {
        const originalKey = entry.responseModel;
        const responseModel = publicPricingKey(originalKey);
        const previous = safeEntries.get(responseModel);
        const saved = Object.hasOwn(custom, originalKey);
        const previousSaved = previous && Object.hasOwn(custom, previous.originalKey ?? previous.responseModel);
        // Save replaces the complete override table. Do not let an unresolved
        // private key or alias collision silently drop a saved override.
        if (saved && (!responseModel || previousSaved)) {
            return `<p class="prc-scope">${tBiHtml('A saved model key is private. Turn off the shield to edit prices.', '已保存的模型键含隐私信息。请关闭隐私保护后再编辑价格。')}</p>`;
        }
        if (!responseModel || previousSaved) { continue; }
        safeEntries.set(responseModel, {
            ...entry, originalKey, responseModel, name: publicPricingLabel(entry.name),
        });
    }
    return renderPricingEditorSection([...safeEntries.values()], custom, mode, !calledModelKeys);
}

// ─── Monthly Cost Summary Builder ────────────────────────────────────────────

const MONTH_NAMES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_NAMES_ZH = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

const CALENDAR_LINK_ICON = ICON.clock;
const DOLLAR_ICON = ICON.chart;

/** Build the monthly cost summary section for the Pricing tab. */
function buildMonthlyCostSummary(
    breakdown: MonthCostBreakdown,
    currentCycleCost: number,
    currentCycleRows: ModelCostRow[],
    pendingArchiveCost: number,
    hasUnmeteredImageUsage: boolean,
    currency: CurrencyInput,
    now: Date,
    scope: string,
    masked: boolean,
): string {
    const monthEn = MONTH_NAMES_EN[breakdown.month - 1];
    const monthZh = MONTH_NAMES_ZH[breakdown.month - 1];
    const isCurrentMonth = breakdown.year === now.getFullYear() && breakdown.month === (now.getMonth() + 1);

    // Merge archived data with current live cycle
    const mergedModels = new Map<string, { name: string; totalCost: number; inputTokens: number; outputTokens: number; thinkingTokens: number }>();

    // The archive folds absent estimates into zero. Today's list price cannot verify a historic zero.
    const unpricedNames = new Set<string>();
    for (const m of breakdown.models) {
        const cleanName = getModelBaseName(m.name) || m.name;
        if (!Number.isFinite(m.totalCost) || m.totalCost <= 0) { unpricedNames.add(cleanName); }
        const existing = mergedModels.get(cleanName);
        if (existing) {
            existing.totalCost += m.totalCost;
            existing.inputTokens += m.inputTokens;
            existing.outputTokens += m.outputTokens;
            existing.thinkingTokens += m.thinkingTokens;
        } else {
            mergedModels.set(cleanName, {
                name: cleanName,
                totalCost: m.totalCost,
                inputTokens: m.inputTokens,
                outputTokens: m.outputTokens,
                thinkingTokens: m.thinkingTokens,
            });
        }
    }

    // 2. Current live cycle (not yet archived)
    if (isCurrentMonth && currentCycleRows.length > 0) {
        for (const row of currentCycleRows) {
            const key = getModelBaseName(row.name) || row.name;
            if (!row.pricing) { unpricedNames.add(key); }
            const existing = mergedModels.get(key);
            if (existing) {
                existing.totalCost += row.totalCost;
                existing.inputTokens += row.inputTokens;
                existing.outputTokens += row.outputTokens;
                existing.thinkingTokens += row.thinkingTokens;
            } else {
                mergedModels.set(key, {
                    name: key,
                    totalCost: row.totalCost,
                    inputTokens: row.inputTokens,
                    outputTokens: row.outputTokens,
                    thinkingTokens: row.thinkingTokens,
                });
            }
        }
    }

    const grandTotal = breakdown.grandTotal + (isCurrentMonth ? currentCycleCost : 0) + (isCurrentMonth ? pendingArchiveCost : 0);
    const includesCurrent = isCurrentMonth && (currentCycleRows.length > 0 || currentCycleCost + pendingArchiveCost > 0);
    const models = [...mergedModels.values()].sort((a, b) => b.totalCost - a.totalCost);
    const maxCost = models.reduce((max, m) => Math.max(max, m.totalCost || 0), 0);

    // Determine if data is incomplete (started mid-month)
    let dataCoverageNote = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(breakdown.earliestDate)) {
        const dayNum = parseInt(breakdown.earliestDate.split('-')[2], 10);
        if (dayNum > 1) {
            dataCoverageNote = tBiHtml(
                `First archived day · ${breakdown.earliestDate}`,
                `本月最早归档日 · ${breakdown.earliestDate}`,
            );
        }
    }

    let html = `<section class="prc-monthly-section">`;

    // Header with title and calendar link
    html += `<div class="prc-monthly-header">
        <h2>${DOLLAR_ICON} <span>${tBiHtml(`${monthEn} ${breakdown.year} estimate`, `${breakdown.year} 年 ${monthZh}估算费用`)}</span></h2>
        <button type="button" class="prc-monthly-calendar-link" data-scroll-to="slot-calendar">
            ${CALENDAR_LINK_ICON} <span>${tBiHtml('View History', '查看历史')}</span>
        </button>
    </div>`;

    if (models.length === 0 && grandTotal === 0 && !breakdown.cycleCount && !includesCurrent) {
        html += `<p class="prc-monthly-empty">${tBiHtml(
            'No cost data recorded for this month yet.',
            '本月暂无费用数据。',
        )}</p>`;
        html += `</section>`;
        return html;
    }

    // Grand total highlight
    const archivedLabel = tBiHtml(`${breakdown.cycleCount} archived cycles`, `已归档 ${breakdown.cycleCount} 个周期`)
        + (includesCurrent ? ' + ' + esc(scope || tBi('current ledger', '当前账本')) : '');
    const pricedCount = models.length - unpricedNames.size;
    const allUnavailable = !Number.isFinite(grandTotal) || (!pricedCount && grandTotal <= 0);
    const isPartial = unpricedNames.size > 0 || hasUnmeteredImageUsage || !!dataCoverageNote;
    const coverage = models.length
        ? tBiHtml(`Models without known gaps ${pricedCount}/${models.length}`, `估价无已知缺项 ${pricedCount}/${models.length} 个模型`)
        : tBiHtml('No model breakdown', '无模型拆分');

    const monthlyValTip = richTipAttrs(
        'prc-monthly-grand-val',
        tBi('Monthly API estimate', '按月估算的 API 费用'),
        tBi('Archived amounts plus any included current ledger. Subscription fees are separate.',
            '合并当月归档金额和纳入统计的当前账本，订阅费单独计算。'),
    );
    const monthlyLabelTip = richTipAttrs(
        'prc-monthly-grand-label',
        tBi('Estimate coverage', '估价覆盖范围'),
        tBi('An archived zero can mean a missing amount. Coverage counts models, not individual calls.',
            '归档里的零可能表示缺少金额。覆盖情况按模型统计，历史调用未必能逐次核实。'),
    );
    const cyclesTip = richTipAttrs(
        'prc-monthly-cycles',
        tBi('Archived cycles', '已归档周期'),
        tBi('Each cycle ends at a quota reset or local midnight.', '按额度重置或本地午夜划分周期。'),
    );
    html += `<div class="prc-monthly-grand">
        <span class="prc-monthly-grand-val${allUnavailable ? ' is-unavailable' : ''}" ${monthlyValTip} tabindex="0">${allUnavailable ? tBiHtml('Not available', '暂无法估算') : esc(fmtCost(grandTotal, currency))}</span>
        <span class="prc-monthly-grand-label${isPartial ? ' is-partial' : ''}" ${monthlyLabelTip} tabindex="0">${isPartial && !allUnavailable ? tBiHtml('Partial total', '已知小计') + ' · ' : ''}${coverage}</span>
        <span class="prc-monthly-grand-breakdown" ${cyclesTip} tabindex="0">${archivedLabel}${dataCoverageNote ? ' · ' + dataCoverageNote : ''}</span>
    </div>`;
    if (models.length) {
        html += `<div class="cost-sub-header">${tBiHtml('By model · relative to highest cost', '各模型费用 · 按最高金额对比')}</div>`;
    }

    // Per-model rows with proportional bar
    html += `<div class="prc-monthly-models">`;
    const label = masked ? maskedOutputKeys(mergedModels.keys(), publicPricingLabel) : (name: string) => name;
    for (let mi = 0; mi < models.length; mi++) {
        const m = models[mi];
        const name = label(m.name);
        const mSlug = `${toSafeTipKey(name)}-${mi}`;
        const isUnpriced = !Number.isFinite(m.totalCost) || unpricedNames.has(m.name);
        const pct = maxCost > 0 && m.totalCost > 0 ? m.totalCost / maxCost * 100 : 0;
        const partialTagTip = richTipAttrs(
            `prc-monthly-partial-${mSlug}`,
            tBi('Partial Model Total', '该模型已知小计'),
            tBi(
                'Part of this model’s monthly usage lacked a verified price or usage date and is excluded from the subtotal.',
                '该模型本月有部分调用缺少核实价格或调用日期，因此仅统计已知部分。',
            ),
        );
        const unavailTip = richTipAttrs(
            `prc-monthly-unavail-${mSlug}`,
            tBi('Cost Unavailable', '费用暂不可用'),
            tBi(
                'The amount, rate or call date could not be verified.',
                '无法核实金额、单价或调用日期。',
            ),
        );
        const costHtml = isUnpriced
            ? (m.totalCost > 0
                ? `${esc(fmtCost(m.totalCost, currency))} <span class="prc-cost-partial-tag" ${partialTagTip} tabindex="0">· ${tBiHtml('Partial', '已知小计')}</span>`
                : `<span class="prc-cost-unavailable" ${unavailTip} tabindex="0">${tBiHtml('Cost unavailable', '费用暂不可用')}</span>`)
            : esc(fmtCost(m.totalCost, currency));
        const modelNameTip = richTipAttrs(
            `prc-monthly-model-${mSlug}`,
            name,
            tBi(
                `Monthly API reference cost: ${isUnpriced && m.totalCost <= 0 ? 'unavailable' : fmtCost(m.totalCost, currency)}.`,
                `本月 API 参考估算费用：${isUnpriced && m.totalCost <= 0 ? '暂不可用' : fmtCost(m.totalCost, currency)}。`,
            ),
            tBi(
                `In ${fmtTok(m.inputTokens)} · Out ${fmtTok(m.outputTokens)}${m.thinkingTokens > 0 ? ` · Think ${fmtTok(m.thinkingTokens)}` : ''}`,
                `输入 ${fmtTok(m.inputTokens)} · 输出 ${fmtTok(m.outputTokens)}${m.thinkingTokens > 0 ? ` · 思考 ${fmtTok(m.thinkingTokens)}` : ''}`,
            ),
        );
        html += `<details class="prc-monthly-card" id="prc-month-${mSlug}">
            <summary><span class="prc-monthly-model-name" ${modelNameTip}>${esc(name)}</span>
                <span class="prc-monthly-bar-wrap" aria-hidden="true">${pct > 0 ? `<span class="prc-monthly-bar-fill" style="width:${pct}%"></span>` : ''}</span>
                <span class="prc-monthly-model-cost">${costHtml}</span>
            </summary>
            <div class="prc-scope">${tBiHtml('Input', '输入')} ${fmtTok(m.inputTokens)} · ${tBiHtml('Output', '输出')} ${fmtTok(m.outputTokens)} · ${tBiHtml('Thinking', '思考')} ${fmtTok(m.thinkingTokens)} Token</div>
        </details>`;
    }
    html += `</div>`;
    if (unpricedNames.size > 0) {
        html += `<p class="prc-monthly-note"><span>${tBiHtml(
            'Some amounts, prices or call dates could not be verified.',
            '部分金额、单价或调用日期无法核实。',
        )}</span></p>`;
    }

    html += `</section>`;
    return html;
}

import { calculateSettledEntryCosts } from '../daily-archival';
import type { DailyLedger } from '../daily-ledger';
import type { GMCallEntry, GMSummary } from '../gm-tracker';
import {
    calculateLedgerModelCosts, costFromTokens, createBatchPricingLookup, findPricingForDate,
    selectPricingModel, type ModelPricing, type OrchestratorPricingMode,
} from '../pricing-store';

type Prices = Record<string, ModelPricing>;

/** A published observation only needs this conversation, never the whole day's ledger. */
export function sessionCosts(calls: readonly GMCallEntry[], custom: Prices, mode: OrchestratorPricingMode) {
    let sessionCostUsd = 0;
    let sessionHasUnpriced = false;
    const lookup = calls.length > 1 ? createBatchPricingLookup(custom, mode) : undefined;
    for (const call of calls) {
        const model = selectPricingModel(call.model || call.modelDisplay, call.responseModel, custom);
        const at = call.createdAt || '';
        const rate = lookup ? lookup(model, at) : findPricingForDate(model, custom, at, undefined, mode);
        if (rate) { sessionCostUsd += costFromTokens(call, rate); }
        else { sessionHasUnpriced = true; }
    }
    return { sessionCostUsd, sessionHasUnpriced };
}

export function todayCosts(ledger: DailyLedger | undefined, custom: Prices, mode: OrchestratorPricingMode) {
    let todayCostUsd = 0;
    let todayHasUnpriced = false;
    if (ledger) {
        for (const bucket of ledger.getTodayActive()) {
            for (const [model, stats] of Object.entries(bucket.modelStats)) {
                if (stats.calls <= 0) { continue; }
                const cost = calculateLedgerModelCosts(model, stats, bucket, custom, undefined, mode);
                todayCostUsd += cost.totalCost;
                if (!cost.pricing) { todayHasUnpriced = true; }
            }
        }
        for (const entry of ledger.getSettledEntries()) {
            todayCostUsd += calculateSettledEntryCosts(entry, ledger.dateKey, custom, mode).totalCost;
            if (!todayHasUnpriced && entry.totalCalls > 0 && entry.modelCalls) {
                todayHasUnpriced = Object.entries(entry.modelCalls).some(([model, count]) =>
                    count > 0 && !findPricingForDate(model, custom, entry.settledAt, undefined, mode));
            }
        }
    }
    return { todayCostUsd, todayHasUnpriced };
}

export function liveCosts(
    ledger: DailyLedger | undefined, summary: GMSummary | null, activeId: string | undefined,
    custom: Prices, mode: OrchestratorPricingMode,
) {
    // A new or not-yet-visible conversation must never borrow another conversation's cost.
    const calls = activeId ? summary?.conversations.find(c => c.cascadeId === activeId)?.calls : undefined;
    return { ...todayCosts(ledger, custom, mode), ...sessionCosts(calls ?? [], custom, mode) };
}

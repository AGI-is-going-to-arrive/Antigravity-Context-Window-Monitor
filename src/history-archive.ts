import type { ActivityArchive } from './activity-tracker';
import type { DailyStoreState } from './daily-store';
import { canonicalLogicalCallId, toLocalDateKey } from './daily-ledger';
import type { HistoryFacet } from './client/history-index';
import { ledgerDedupKey } from './gm/tracker';
import type { GMCallEntry } from './gm-tracker';

export function localDay(iso: string): string {
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? toLocalDateKey(new Date(ms)) : '';
}

/**
 * Sidecar-only. Cycles publish a new recordedCallIds array on a merge and
 * archives are immutable. Reuse the projection across polls, dropping removed
 * days/archives on the next read. Never forward call IDs or step text to HTML.
 */
export class HistoryArchive {
    private sources: readonly (object | string | number)[] = [];
    private readonly byCall = new Map<string, string>();
    private readonly sessions = new Map<string, Map<string, HistoryFacet>>();

    refresh(store: DailyStoreState, archives: ActivityArchive[]): this {
        const lists: [string, string[]][] = [];
        for (const day of Object.values(store.records)) {
            for (const cycle of day.cycles) {
                if (cycle.recordedCallIds?.length) { lists.push([day.date, cycle.recordedCallIds]); }
            }
        }
        const sources = [...archives, ...lists.flatMap(([day, ids]) => [day, ids, ids.length])];
        if (sources.length === this.sources.length && sources.every((item, i) => item === this.sources[i])) {
            return this;
        }
        this.sources = sources;
        this.byCall.clear();
        this.sessions.clear();
        const add = (id: string, day: string, model: string) => {
            let facts = this.sessions.get(id);
            if (!facts) { facts = new Map(); this.sessions.set(id, facts); }
            facts.set(day + '|' + model, [day, model]);
        };
        for (const [day, ids] of lists) {
            for (const raw of ids) {
                const key = canonicalLogicalCallId(raw);
                const prior = this.byCall.get(key);
                this.byCall.set(key, prior === undefined || prior === day ? day : '');
                const split = key.indexOf('|');
                if (split > 0) { add(key.slice(0, split), day, ''); }
            }
        }
        for (const archive of archives) {
            for (const step of archive.recentSteps || []) {
                if (!step.cascadeId || step.modelBasis !== 'gm_exact' || !step.model || step.source === 'estimated') { continue; }
                const day = localDay(step.timestamp);
                if (day) { add(step.cascadeId, day, step.model); }
            }
        }
        return this;
    }

    facets(id: string): ReadonlyMap<string, HistoryFacet> | undefined {
        return this.sessions.get(id);
    }

    day(id: string, call: GMCallEntry): string {
        return this.byCall.get(ledgerDedupKey(id, call)) || '';
    }

    /** v1.18.3 recorded an entire execution under one key, without a step. */
    legacyDay(id: string, executionId: string): string {
        return this.byCall.get(id + '|' + encodeURIComponent('exec:' + executionId)) || '';
    }
}

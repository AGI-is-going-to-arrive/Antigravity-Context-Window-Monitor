/** Compact per-session facts, not the original call records. Empty key = any. */
export type HistoryFacet = [localDate: string, model: string];

export interface HistorySearchRow {
    text: string;
    facets: HistoryFacet[];
    flags: string[];
}

/** A row may contain multiple models on different days. Keep the pair intact. */
export class HistoryIndex {
    private readonly buckets = new Map<string, Set<number>>();
    private readonly flags = new Map<string, Set<number>>();
    private readonly text: string[] = [];
    private readonly all = new Set<number>();
    private readonly empty = new Set<number>();

    constructor(rows: HistorySearchRow[]) {
        const add = (index: Map<string, Set<number>>, key: string, id: number) => {
            let matches = index.get(key);
            if (!matches) { matches = new Set(); index.set(key, matches); }
            matches.add(id);
        };
        rows.forEach(({ text, facets, flags }, id) => {
            this.text.push(text.toLowerCase());
            this.all.add(id);
            for (const flag of flags) { add(this.flags, flag, id); }
            for (const [date, model] of facets) {
                if (date) { add(this.buckets, date + '|', id); }
                if (model) { add(this.buckets, '|' + model, id); }
                if (date && model) { add(this.buckets, date + '|' + model, id); }
            }
        });
    }

    find(date: string, model: string, flag: string, text: string): ReadonlySet<number> {
        const hits = date || model ? this.buckets.get(date + '|' + model) || this.empty : this.all;
        const allowed = flag === 'all' ? this.all : this.flags.get(flag) || this.empty;
        const query = text.trim().toLowerCase();
        if (!query && allowed === this.all) { return hits; }
        if (!query && hits === this.all) { return allowed; }
        const [small, other] = hits.size <= allowed.size ? [hits, allowed] : [allowed, hits];
        const result = new Set<number>();
        for (const id of small) {
            if (other.has(id) && (!query || this.text[id].includes(query))) { result.add(id); }
        }
        return result;
    }
}

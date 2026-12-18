/** Only a catalog or picker can establish the ID behind one of these spellings. */
export type ModelEffort = 'low' | 'medium' | 'high' | 'xhigh';

export interface ModelEffortFamily {
    stem: string;
    effort: ModelEffort;
}

export const THINKING_LEVELS: Record<ModelEffort, number> = { low: 1, medium: 2, high: 3, xhigh: 100 };

export function isSafeModelKey(key: string): boolean {
    return !!key && key !== 'prototype' && !Object.hasOwn(Object.prototype, key) && !/[\x00-\x1f\x7f]/.test(key);
}

export function familyStem(value: string): string {
    return value.trim().toLowerCase().replace(/\s+|_/g, '-');
}

function effortKey(value: string): ModelEffort | undefined {
    switch (familyStem(value)) {
        case 'low': case '低': return 'low';
        case 'medium': case '中': return 'medium';
        case 'high': case '高': return 'high';
        case 'extra': case 'extra-high': case 'xhigh': case '超高': case '极高': return 'xhigh';
        default: return undefined;
    }
}

/** Match a complete suffix only. Both halves of a bilingual label must agree. */
export function parseModelEffort(value: string): ModelEffortFamily | undefined {
    const clean = value.trim().replace(/（/g, '(').replace(/）/g, ')');
    const label = /\(([^()/]+)(?:\/([^()/]+))?\)$/.exec(clean);
    const match = label ?? /[-_\s](extra[-_\s]high|xhigh|extra|low|medium|high|低|中|高|超高|极高)$/i.exec(clean);
    if (!match) { return undefined; }
    const tiered = /^(?:tiered\s+|分级)/i;
    const first = match[1].trim();
    const second = label?.[2]?.trim();
    const isTiered = tiered.test(first);
    const effort = effortKey(first.replace(tiered, ''));
    if (!effort || (second !== undefined && (tiered.test(second) !== isTiered
        || effortKey(second.replace(tiered, '')) !== effort))) { return undefined; }
    const stem = familyStem(clean.slice(0, match.index)) + (isTiered ? '-tiered' : '');
    if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(stem) || !isSafeModelKey(stem)) { return undefined; }
    return { stem, effort };
}

/** A null entry is intentionally ambiguous (a family or a shared alias). */
export class ModelAliasIndex {
    private readonly ids = new Map<string, string | null>();
    private readonly families = new Set<string>();

    add(name: string, id: string): void {
        if (!isSafeModelKey(name) || /^MODEL_/i.test(name)) { return; }
        const tier = parseModelEffort(name);
        if (!tier && /[（(][^()（）]*\/[^()（）]*[）)]$/.test(name)) { return; }
        if (tier) { this.families.add(tier.stem); }
        const key = tier ? `${tier.stem}-${tier.effort}` : name;
        const previous = this.ids.get(key);
        this.ids.set(key, previous === undefined || previous === id ? id : null);
    }

    lookup(name: string): string | undefined | null {
        if (this.families.has(familyStem(name))) { return null; }
        const tier = parseModelEffort(name);
        return this.ids.get(tier ? `${tier.stem}-${tier.effort}` : name);
    }
}

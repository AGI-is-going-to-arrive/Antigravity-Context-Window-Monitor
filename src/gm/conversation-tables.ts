import type { GMCallEntry } from './types';

// One field of one conversation. Always create a fresh projector per
// snapshot, so no state can flow across presentations or accounts.
export function mapOnce<T extends object>(project: (value: T) => T, share = true) {
    if (!share) { return project; }
    const views = new WeakMap<T, T>();
    return (value: T): T => {
        // Some legacy tables are scalars. Preserve the original projection
        // (e.g. Object.entries(false)) without using a primitive WeakMap key.
        if (value === null || typeof value !== 'object') { return project(value); }
        let result = views.get(value);
        if (result === undefined) {
            result = project(value);
            views.set(value, result);
        }
        return result;
    };
}

export function conversationMask(scrub: (text: string) => string) {
    return {
        snippets: mapOnce<GMCallEntry['aiSnippetsByStep']>(entries =>
            Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, scrub(String(v ?? ''))]))),
        anchors: mapOnce<GMCallEntry['userMessageAnchors']>(rows =>
            rows.map(row => ({ ...row, text: scrub(row.text || '') }))),
        checkpoints: mapOnce<GMCallEntry['checkpointSummaries']>(rows =>
            rows.map(row => ({ ...row, fullText: row.fullText ? '[Redacted]' : '' }))),
        context: mapOnce<GMCallEntry['systemContextItems']>(rows =>
            rows.map(row => ({ ...row, label: scrub(row.label || ''), fullText: row.fullText ? '[Redacted]' : '' }))),
    };
}

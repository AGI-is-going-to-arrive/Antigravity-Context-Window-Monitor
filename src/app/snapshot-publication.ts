import { snapshotDimensions, type SidecarSnapshotPayload } from './sidecar-types';

// The runtime owns the bounded view cache. Never memoize arbitrary provider
// results, which can be mutated in place, or a request's authorization context.
interface Publication {
    hash?: string;
    compact?: { hash?: string; tabs: NonNullable<SidecarSnapshotPayload['tabs']> };
}
const publications = new WeakMap<SidecarSnapshotPayload, Publication>();

export function isPublishedSnapshot(payload: SidecarSnapshotPayload): boolean {
    return publications.has(payload);
}

/** Materialize an untrusted provider's wire values once, before yielding to another request. */
export function captureProviderSnapshot(payload: SidecarSnapshotPayload): SidecarSnapshotPayload {
    if (isPublishedSnapshot(payload)) { return payload; }
    const snapshot: SidecarSnapshotPayload = JSON.parse(JSON.stringify(payload));
    const dimensions = payload[snapshotDimensions];
    if (dimensions) {
        snapshot[snapshotDimensions] = { ...dimensions, subject: { ...dimensions.subject } };
    }
    return snapshot;
}

/** Detach the JSON projection before freezing it. Live telemetry stays writable. */
export function publishSnapshot(payload: SidecarSnapshotPayload): SidecarSnapshotPayload {
    let plain = true;
    function copy(value: unknown): unknown {
        // A callable toJSON may close over mutable data, even on a frozen object.
        if (typeof value === 'function') { plain = false; }
        if (value === null || typeof value !== 'object') { return value; }
        if (Array.isArray(value)) {
            const items = [];
            for (let i = 0; i < value.length; i++) { items.push(copy(value[i])); }
            return Object.freeze(items);
        }
        const proto = Object.getPrototypeOf(value);
        if (proto !== Object.prototype && proto !== null) {
            plain = false;
            return value;
        }
        const result: Record<PropertyKey, unknown> = { ...value };
        // Preserve symbol-keyed representation dimensions as well as JSON fields.
        for (const key of Reflect.ownKeys(result)) { result[key] = copy(result[key]); }
        return Object.freeze(result);
    }

    const snapshot = copy(payload) as SidecarSnapshotPayload;
    if (!plain) { return payload; }
    publications.set(snapshot, {});
    return snapshot;
}

/** Share only invariant tab fields and a separate digest across pollCount ticks. */
export function withCanonicalTabs(snapshot: SidecarSnapshotPayload): SidecarSnapshotPayload {
    if (!snapshot.tabs || typeof snapshot.tabs !== 'object' || Array.isArray(snapshot.tabs)) { return snapshot; }
    const publication = publications.get(snapshot);
    let compact = publication?.compact;
    if (!compact) {
        const tabs = { ...snapshot.tabs };
        for (const [key, alias] of [['requests', 'gm'], ['requests', 'gmdata'], ['sessions', 'chats'], ['calendar', 'usage'], ['models', 'quotas']]) {
            if (typeof tabs[key] === 'string' && tabs[key] === tabs[alias]) { delete tabs[alias]; }
        }
        if (!publication) { return { ...snapshot, tabs }; }
        compact = publication.compact = { tabs: Object.freeze(tabs) };
    }
    const view = Object.freeze({ ...snapshot, tabs: compact.tabs });
    publications.set(view, compact);
    return view;
}

/** pollCount is explicitly excluded from the content hash. */
export function withPollCount(snapshot: SidecarSnapshotPayload, pollCount: number): SidecarSnapshotPayload {
    const updated = { ...snapshot, meta: { ...snapshot.meta, pollCount } };
    const publication = publications.get(snapshot);
    if (publication && snapshot.meta && typeof snapshot.meta === 'object' && !Array.isArray(snapshot.meta)) {
        Object.freeze(updated.meta);
        Object.freeze(updated);
        publications.set(updated, publication);
    }
    return updated;
}

export function snapshotContentHash(
    snapshot: SidecarSnapshotPayload,
    compute: (value: SidecarSnapshotPayload) => string,
): string {
    const publication = publications.get(snapshot);
    if (!publication) { return compute(snapshot); }
    return publication.hash ??= compute(snapshot);
}

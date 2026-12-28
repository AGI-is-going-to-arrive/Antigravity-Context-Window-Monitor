import { snapshotDimensions, type SidecarSnapshotPayload } from './sidecar-types';

// The runtime owns the bounded view cache. Never memoize arbitrary provider
// results, which can be mutated in place, or a request's authorization context.
const publications = new WeakMap<SidecarSnapshotPayload, { hash?: string }>();
const canonicalViews = new WeakMap<SidecarSnapshotPayload, SidecarSnapshotPayload>();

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

/** Keep the two wire representations and their content digests separate. */
export function withCanonicalTabs(snapshot: SidecarSnapshotPayload): SidecarSnapshotPayload {
    if (!snapshot.tabs || typeof snapshot.tabs !== 'object') { return snapshot; }
    const cached = canonicalViews.get(snapshot);
    if (cached) { return cached; }
    const tabs = { ...snapshot.tabs };
    for (const [key, alias] of [['requests', 'gm'], ['requests', 'gmdata'], ['sessions', 'chats'], ['calendar', 'usage'], ['models', 'quotas']]) {
        if (typeof tabs[key] === 'string') { delete tabs[alias]; }
    }
    const view = { ...snapshot, tabs };
    if (isPublishedSnapshot(snapshot)) {
        Object.freeze(tabs);
        Object.freeze(view);
        publications.set(view, {});
        canonicalViews.set(snapshot, view);
    }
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
        const view = canonicalViews.get(snapshot);
        if (view) { canonicalViews.set(updated, withPollCount(view, pollCount)); }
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

import { createHash } from 'node:crypto';
import type { DurableState, StateBucket } from '../durable-state';
import { ActivityTracker, type ActivityTrackerConfig } from './tracker';
import type { ActivityTrackerState } from './types';

function digest(snapshot: ActivityTrackerState): string {
    return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

/** Reloading settings can advance the store's baseline past this window's
 * tracker. An unchanged tracker must not replace another window's timeline. */
export class ActivityHistoryWriter {
    private committed: string | undefined;
    private revision = 0;

    constructor(tracker: ActivityTracker) {
        this.committed = digest(tracker.serialize());
    }

    /** True only for an unchanged or committed snapshot. Failures remain retryable. */
    async save(state: DurableState, tracker: ActivityTracker, log: (message: string) => void): Promise<boolean> {
        try {
            const snapshot = tracker.serialize();
            const next = digest(snapshot);
            if (next === this.committed) { return true; }
            // A pending write can still fail. Never suppress its shutdown retry.
            this.committed = undefined;
            const revision = ++this.revision;
            // Queue synchronously so a following shutdown flush includes this write.
            const receipt = await state.updateGlobalWithReceipt('activityTrackerState', snapshot);
            if (receipt.committed) {
                if (revision === this.revision) { this.committed = next; }
                return true;
            } else {
                log('Activity history write was not committed.');
            }
        } catch {
            log('Activity history could not be saved. Keeping the in-memory timeline.');
        }
        return false;
    }
}

/** A rejected timeline must never be overwritten by its in-memory replacement. */
export function loadActivityHistory(state: StateBucket, config?: ActivityTrackerConfig) {
    try {
        const saved = state.get<ActivityTrackerState | undefined>('activityTrackerState', undefined);
        // restore() intentionally returns a fresh tracker for unknown versions.
        if (saved == null || saved.version === 1) {
            const tracker = saved == null ? new ActivityTracker(config) : ActivityTracker.restore(saved, config);
            return { tracker, restored: saved != null, writer: new ActivityHistoryWriter(tracker) };
        }
    } catch {
        // Neither malformed records nor raw projection errors belong in host logs.
    }
    return { tracker: new ActivityTracker(config), restored: false, writer: undefined };
}

import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import type { ModelConfig } from '../models';

type PickerRow = Pick<ModelConfig, 'model' | 'modelId' | 'label'>;

export function modelPickerFingerprint(configs: readonly PickerRow[]): string {
    const rows = configs.map(c => JSON.stringify([c.model, c.modelId, c.label])).sort();
    return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}

// Carry the accepted picker through the existing host RPC callbacks without
// putting local cache state in the request body or sharing it between polls.
interface CatalogLoad {
    picker?: string;
    lastReceipt?: string;
}

const catalogLoad = new AsyncLocalStorage<CatalogLoad>();
export const currentCatalogLoad = () => catalogLoad.getStore();

function newRound(picker?: string) {
    const catalog: CatalogLoad = { picker };
    return { catalog, attempts: 0, pending: false, synced: false };
}

/** GetAvailableModels is optional. Retry on subsequent polls, up to five times
 * per picker. Late replies from a previous picker must not repopulate it. */
export class ModelCatalogRefresh {
    private round = newRound();

    reset(): void {
        this.round = newRound();
    }

    /** Observe accepted status only. Quota and display order change independently. */
    observe(configs: readonly ModelConfig[]): void {
        const picker = modelPickerFingerprint(configs);
        if (picker !== this.round.catalog.picker) {
            this.round = newRound(picker);
        }
    }

    async sync(load: (current: () => boolean) => Promise<boolean>, exhausted?: () => void): Promise<void> {
        const round = this.round;
        if (round.pending || round.synced || round.attempts >= 5) { return; }
        round.pending = true;
        round.attempts++;
        const current = () => round === this.round;
        try {
            round.synced = await catalogLoad.run(round.catalog, () => load(current));
        } catch {
            // Keep the last usable catalog when optional discovery fails.
        } finally {
            round.pending = false;
        }
        if (current() && !round.synced && round.attempts === 5) { exhausted?.(); }
    }
}

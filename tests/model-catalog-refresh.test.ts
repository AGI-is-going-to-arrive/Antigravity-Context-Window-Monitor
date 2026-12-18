import { describe, expect, it, vi } from 'vitest';
import { ModelCatalogRefresh } from '../src/core/model-catalog-refresh';
import type { ModelConfig } from '../src/models';

const row: ModelConfig = {
    model: 'MODEL_PLACEHOLDER_M9876', modelId: 'gemini-example-low', label: 'Gemini Example (Low)',
    supportsImages: false, supportedMimeTypes: [], mimeTypeCount: 0, allowedTiers: [], isRecommended: false,
};

describe('model catalog refresh', () => {
    it('bounds consecutive failures and retries only on a changed picker or reset', async () => {
        const refresh = new ModelCatalogRefresh();
        const exhausted = vi.fn();
        const load = vi.fn(async () => { throw new Error('offline'); });
        for (let i = 0; i < 9; i++) {
            refresh.observe([{ ...row, isRecommended: i % 2 === 0 }]);
            await refresh.sync(load, exhausted);
        }
        expect(load).toHaveBeenCalledTimes(5);
        expect(exhausted).toHaveBeenCalledTimes(1);
        refresh.observe([]);
        await refresh.sync(load, exhausted);
        refresh.reset();
        await refresh.sync(load, exhausted);
        expect(load).toHaveBeenCalledTimes(7);
    });

    it('coalesces a poll and discards a late reply even if the picker returns to the same label', async () => {
        const refresh = new ModelCatalogRefresh();
        const applied: string[] = [];
        let resolve!: () => void;
        const paused = new Promise<void>(done => { resolve = done; });
        const load = vi.fn(async (current: () => boolean) => {
            await paused;
            if (current()) { applied.push('old'); }
            return true;
        });
        refresh.observe([row]);
        const old = refresh.sync(load);
        await refresh.sync(load);
        expect(load).toHaveBeenCalledTimes(1);
        refresh.observe([{ ...row, label: 'Renamed' }]);
        refresh.observe([row]);
        resolve();
        await old;
        await refresh.sync(async current => { if (current()) { applied.push('new'); } return true; });
        await refresh.sync(load);
        expect(applied).toEqual(['new']);
        expect(load).toHaveBeenCalledTimes(1);
    });
});

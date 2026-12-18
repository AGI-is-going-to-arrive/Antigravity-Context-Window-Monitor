import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelCatalogRefresh } from '../src/core/model-catalog-refresh';
import { PollLeaseDeferred, pollAuxiliaryRpc, pollUserStatus, registerPollBackend } from '../src/core/poll-coordinator';
import type { LSInfo } from '../src/discovery';
import {
    applyModelCatalogSync, clearLiveModelSyncProvenance, getContextLimit, updateModelDisplayNames,
    type ModelConfig,
} from '../src/models';

const body = { metadata: { ideName: 'antigravity', extensionName: 'antigravity' } };
const account = 'catalog-fixture@example.test';
type Reply = Record<string, unknown>;
const picker = (n: number) => ({
    model: `MODEL_PLACEHOLDER_M${n}`, modelId: `gemini-nova-${n}-high`, label: `Nova ${n} (High)`,
    isRecommended: false, allowedTiers: [], supportedMimeTypes: [], mimeTypeCount: 0, supportsImages: false,
});
const first = picker(9301), second = picker(9302);

function status(rows: ModelConfig[], email = account) {
    return { userStatus: { email, cascadeModelConfigData: {
        clientModelConfigs: rows.map(({ model, modelId, label, quotaInfo }) => ({
            modelOrAlias: { model }, modelId, label, ...(quotaInfo ? { quotaInfo } : {}),
        })),
    } } };
}

function catalog(row = first, limit = 609301) {
    return { models: { [row.modelId]: {
        model: row.model, displayName: row.label, apiProvider: 'GOOGLE_GEMINI',
        maxTokens: 1400000, maxOutputTokens: 60000, supportsThinking: true, thinkingLevel: 3,
        modelExperiments: { experiments: { CASCADE_USE_EXPERIMENT_CHECKPOINTER: {
            stringValue: JSON.stringify({ max_token_limit: limit }),
        } } },
    } } };
}

let dir: string, now: number, ls: LSInfo;
function backend(): LSInfo {
    const instance = { pid: process.pid, port: 1, useTls: false, csrfToken: 'catalog-fixture-only' };
    registerPollBackend(instance, dir);
    return instance;
}

function models(instance: LSInfo, load: () => Promise<Reply>) {
    return pollAuxiliaryRpc(instance, 'GetAvailableModels', body, undefined, load, 10_000);
}

function sync(refresh: ModelCatalogRefresh, load: () => Promise<Reply>) {
    return refresh.sync(async current => {
        const reply = await models(ls, load);
        return current() && applyModelCatalogSync(reply).hasEffectiveUpdates;
    });
}

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'acm-catalog-poll-'));
    now = Date.UTC(2026, 0, 1);
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    ls = backend();
});

afterEach(() => {
    vi.restoreAllMocks();
    clearLiveModelSyncProvenance();
    rmSync(dir, { recursive: true, force: true });
});

describe('catalog polling through the shared lease', () => {
    it('refreshes the new model at +50s and keeps its limit after another 310s', async () => {
        const refresh = new ModelCatalogRefresh();
        let reads = 0;
        for (const [delta, row, limit] of [[0, first, 609301], [50_000, second, 609302], [310_000, second, 609302]] as const) {
            now += delta;
            const accepted = await pollUserStatus(ls, body, undefined, async () => status([row]));
            expect(accepted).toMatchObject(status([row]));
            refresh.observe([row]);
            updateModelDisplayNames([row], { authoritative: true });
            await sync(refresh, async () => { reads++; return catalog(row, limit); });
            expect(getContextLimit(row.model)).toBe(limit);
        }
        expect(reads).toBe(2);
    });

    it('shares status and catalogs across instances, including after membership, SKU and label changes', async () => {
        const peer = backend();
        let rows: ModelConfig[] = [first];
        const getStatus = vi.fn(async () => status(rows));
        const poll = (instance: LSInfo) => pollUserStatus(instance, body, undefined, getStatus);
        const load = vi.fn(async () => catalog(first, 600000 + getStatus.mock.calls.length));
        await poll(ls);
        await poll(peer);
        const original = await models(ls, load);
        expect(await models(peer, load)).toEqual(original);
        rows = [first, second];
        now += 44_999;
        expect(await poll(peer)).toMatchObject(status([first]));
        expect(await models(peer, load)).toEqual(original);
        expect(getStatus).toHaveBeenCalledTimes(2);

        const changed = { ...second, modelId: 'gemini-nova-replacement-high' };
        const renamed = { ...changed, label: 'Replacement (High)' };
        now++;
        for (const next of [[first, second], [first, changed], [first, renamed], [renamed]]) {
            rows = next;
            const expected = catalog(first, 600001 + getStatus.mock.calls.length);
            await poll(ls);
            expect(await poll(peer)).toMatchObject(status(rows));
            // The peer learned the new picker from a receipt. Let it lead the catalog fetch.
            expect(await models(peer, load)).toEqual(expected);
            expect(await models(ls, load)).toEqual(expected);
            now += 45_000;
        }
        expect(getStatus).toHaveBeenCalledTimes(6);
        expect(load).toHaveBeenCalledTimes(5);
    });

    it('keeps one 300s receipt across reordering, quota changes and concurrent calls', async () => {
        const peer = backend();
        const load = vi.fn(async () => catalog());
        await pollUserStatus(ls, body, undefined, async () => status([first, second]));
        await pollUserStatus(peer, body, undefined, async () => status([second, first]));
        await Promise.all([models(ls, load), models(ls, load), models(peer, load)]);
        now += 50_000;
        await pollUserStatus(ls, body, undefined, async () => status([
            { ...second, quotaInfo: { remainingFraction: 0.4, resetTime: '' } }, first,
        ]));
        now += 249_999;
        expect(await models(ls, load)).toEqual(catalog());
        expect(load).toHaveBeenCalledTimes(1);
        now++;
        await models(ls, load);
        expect(load).toHaveBeenCalledTimes(2);
    });

    it('never joins a pending request for the previous picker or lets its late reply replace the new one', async () => {
        const refresh = new ModelCatalogRefresh();
        await pollUserStatus(ls, body, undefined, async () => status([first]));
        refresh.observe([first]);
        let started!: () => void, release!: () => void;
        const ready = new Promise<void>(resolve => { started = resolve; });
        const pending = new Promise<void>(resolve => { release = resolve; });
        const old = sync(refresh, async () => { started(); await pending; return catalog(); });
        await ready;
        const names = readdirSync(join(dir, 'poll-claims'));
        expect(names.filter(name => name.endsWith('.claim'))).toEqual([expect.stringMatching(/^GetAvailableModels\.[a-f0-9]{24}\.claim$/)]);
        now += 50_000;
        await pollUserStatus(ls, body, undefined, async () => status([second]));
        refresh.observe([second]);
        updateModelDisplayNames([second], { authoritative: true });
        const load = vi.fn(async () => catalog(second, 609302));
        // The replacement must complete without waiting for the old wire call.
        try {
            await sync(refresh, load);
            expect(getContextLimit(second.model)).toBe(609302);
        } finally {
            release();
            await old;
        }
        expect(getContextLimit(second.model)).toBe(609302);
        expect(await models(ls, load)).toEqual(catalog(second, 609302));
        expect(load).toHaveBeenCalledTimes(1);
        const ledger = readFileSync(join(dir, 'poll-claims', 'shared-rpc-lease.json'), 'utf8');
        expect(ledger).not.toContain(account);
        expect(ledger).not.toContain(ls.csrfToken);
        expect(ledger).not.toContain(first.modelId);
    });

    it('does not rejoin an old request when the picker changes away and back', async () => {
        await pollUserStatus(ls, body, undefined, async () => status([first]));
        let started!: () => void, release!: () => void;
        const ready = new Promise<void>(resolve => { started = resolve; });
        const pending = new Promise<void>(resolve => { release = resolve; });
        const old = models(ls, async () => { started(); await pending; return catalog(first, 123456); });
        await ready;
        for (const row of [second, first]) {
            now += 50_000;
            await pollUserStatus(ls, body, undefined, async () => status([row]));
        }
        const fresh = models(ls, async () => catalog());
        release();
        await expect(old).rejects.toBeInstanceOf(PollLeaseDeferred);
        expect(await fresh).toEqual(catalog());
    });

    it('retries empty, malformed and ineffective responses on the wire and caches the first useful result', async () => {
        await pollUserStatus(ls, body, undefined, async () => status([first]));
        const refresh = new ModelCatalogRefresh();
        refresh.observe([first]);
        updateModelDisplayNames([first], { authoritative: true });
        const load = vi.fn<() => Promise<Reply>>()
            .mockResolvedValueOnce({ models: {}, imageGenerationModelIds: [] })
            .mockResolvedValueOnce({ response: { models: { bad: null, invalid: {} } } })
            .mockResolvedValueOnce({ models: { [first.modelId]: { model: first.model, maxTokens: -1 } } })
            .mockResolvedValueOnce({ models: { [first.modelId]: { model: first.model, maxTokens: 1400000 } } })
            .mockResolvedValue(catalog());
        for (let i = 0; i < 7; i++) { await sync(refresh, load); }
        expect(getContextLimit(first.model)).toBe(609301);
        expect(await models(ls, load)).toEqual(catalog());
        expect(load).toHaveBeenCalledTimes(5);
    });

    it('does not replay a structurally valid catalog rejected by the host for an obsolete SKU', async () => {
        const replacement = { ...first, modelId: 'gemini-replacement-high' };
        await pollUserStatus(ls, body, undefined, async () => status([replacement]));
        const refresh = new ModelCatalogRefresh();
        refresh.observe([replacement]);
        updateModelDisplayNames([replacement], { authoritative: true });
        const load = vi.fn(async () => catalog(replacement, 609303)).mockResolvedValueOnce(catalog());
        await sync(refresh, load);
        await sync(refresh, load);
        expect(load).toHaveBeenCalledTimes(2);
        expect(getContextLimit(first.model)).toBe(609303);
    });

    it('isolates identical pickers on the same backend across verified accounts', async () => {
        const load = vi.fn(async () => catalog()).mockResolvedValueOnce(catalog(first, 123456));
        await pollUserStatus(ls, body, undefined, async () => status([first]));
        expect(await models(ls, load)).toEqual(catalog(first, 123456));
        now += 50_000;
        await pollUserStatus(ls, body, undefined, async () => status([first], 'other@example.test'));
        expect(await models(ls, load)).toEqual(catalog());
        expect(load).toHaveBeenCalledTimes(2);
    });
});

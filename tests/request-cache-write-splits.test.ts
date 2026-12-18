import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDisplayMetadata, withDisplayMetadata } from '../src/core/display-identity';
import type { RequestHistory } from '../src/core/request-history';
import { DurableState } from '../src/durable-state';
import { parseGMEntry } from '../src/gm/parser';
import type { GMCallEntry, GMConversationData } from '../src/gm/types';
import { tBiHtml } from '../src/i18n-core';
import { buildMonitorTabsPayload, type MonitorDocumentBuildParams } from '../src/webview-document';
import { summarizeOverviewActivity } from '../src/webview-overview-activity';
import {
    buildRequestsExportCsv, buildRequestWaterfallDrawerHtml, computeRequestCacheSharePct, decodeRequestRows, normalizeRequestTokens,
    resolveRequestRowCost, summarizeFilteredRequests, type RequestLedgerRow, type RequestRowsIsland,
} from '../src/webview-requests-tab';
import { projectSessionCall } from '../src/webview-sessions-data';
import { createTempDirTracker } from './helpers/factories';

const dirs = createTempDirTracker('acm-request-write-');
afterEach(() => dirs.cleanup());
const million = 1_000_000;
const neon = 'gemini-4-neon-high';
const claude = 'claude-opus-5-5';
const at = '2027-01-12T00:00:00Z';
const now = Date.parse('2027-01-13T00:00:00Z');
const five = { cacheCreation5mTokens: million };
const hour = { cacheCreation1hTokens: million };

function call(step: number, usage: Record<string, number>, createdAt = at, model = neon): GMCallEntry {
    return parseGMEntry({ executionId: 'private-execution', stepIndices: [step], chatModel: {
        model, responseModel: model, usage, chatStartMetadata: { createdAt }, systemPrompt: 'private-prompt',
    } });
}

function conversation(cascadeId: string, calls: GMCallEntry[]): GMConversationData {
    return { cascadeId, title: 'private-title', calls, coveredSteps: calls.length, totalSteps: calls.length,
        coverageRate: 1, checkpointSummaries: [] };
}

function render(live: GMCallEntry[], requestHistory: RequestHistory = [], extra: MonitorDocumentBuildParams = {}) {
    const conv = conversation('private-live', live);
    const display = buildDisplayMetadata({
        scope: { host: 'ide', windowId: 'fixture', explicitPrivacy: true }, secret: new Uint8Array(32).fill(4), language: 'en',
    }, {
        trajectories: [{ cascadeId: conv.cascadeId, summary: conv.title, workspaceUris: ['file:///private-workspace'] }],
        active: [], settled: [], fallbacks: [], requestHistory,
    });
    const { requests } = buildMonitorTabsPayload(withDisplayMetadata({
        now, privacyMasked: true, gmConversations: { [conv.cascadeId]: conv }, ...extra,
    }, display));
    const island: RequestRowsIsland = JSON.parse(requests.match(/id="acmRequestsRowsJson"[^>]*>(.*?)<\/template>/s)![1]);
    return { requests, island, rows: decodeRequestRows(island) };
}

describe('measured cache writes in requests', () => {
    it.each(['app-sidecar', 'ide'] as const)('applies the UTC write cutover on %s, including free and unsupported writes', surface => {
        const { rows } = render([
            call(1, five, '2027-01-12T09:59:59.999+10:00'),
            call(2, five, '2027-01-12T10:00:00+10:00'),
            call(3, { ...hour, inputTokens: million }),
            call(4, five, ''),
            call(5, five, '2026-10-06T23:59:59.999Z', claude),
            call(6, { ...five, ...hour, cacheCreationTokens: 3 * million }, '2026-10-07T00:00:00Z', claude),
        ], [], { surface });
        expect(rows[0].source).toBe(surface === 'ide' ? 'ide' : 'app');
        expect(rows.map(r => resolveRequestRowCost(r).costWithCacheUsd)).toEqual([0, 3.75, null, null, null, 13]);
        expect(rows.map(r => resolveRequestRowCost(r).costWithoutCacheUsd)).toEqual([3, 3, null, null, null, 8]);
        expect(rows[4].tariff).not.toHaveProperty('cacheWrite5mUsd');
        expect(normalizeRequestTokens(rows[5])).toMatchObject({ totalWrite: 3 * million, w5m: million, w1h: million });
        expect(summarizeFilteredRequests(rows)).toMatchObject({
            pricedCount: 3, unpricedCount: 3, pricedSpendUsd: 16.75, uncachedListSpendUsd: 14,
        });
    });

    it('round trips only reported counts through verified storage and sparse tuples, preserving zero and privacy', async () => {
        const calls = [
            call(1, { inputTokens: 10 }), call(2, { inputTokens: 10, cacheCreation5mTokens: 0 }),
            call(3, hour, at, claude), call(4, { ...five, cacheCreation1hTokens: 0 }),
            call(5, { cacheCreationTokens: million }),
        ];
        const conv = conversation('private-history', calls);
        const state = new DurableState(join(dirs.make(), 'state-v1.json'));
        try {
            void state.workspaceBucket('/private-workspace').update('monitorSnapshotState', {
                version: 1, snapshots: {}, gmConversations: { [conv.cascadeId]: conv },
            });
            expect((await state.flush()).committed).toBe(true);
            const history = state.getRequestHistory();
            expect(history[0].calls[0]).not.toHaveProperty('cacheCreation5mTokens');
            expect(history[0].calls[1].cacheCreation5mTokens).toBe(0);
            expect(JSON.stringify(history)).not.toMatch(/private-|executionId|systemPrompt/);
            const { requests, island, rows } = render(calls, history);
            const tuples = island.history!.sessions[0][1];
            expect(tuples.map(t => t.slice(14))).toEqual([[], [0], [null, million], [million, 0], []]);
            expect(tuples[0]).toHaveLength(14);
            expect(requests).not.toMatch(/private-|executionId|systemPrompt/);
            for (const group of [rows.slice(0, 5), rows.slice(5)]) {
                expect(group[0]).not.toHaveProperty('cacheCreation5mTokens');
                expect(group[0].cacheTelemetryAvailable).toBe(false);
                expect(group[1]).toMatchObject({ cacheTelemetryAvailable: true, cacheCreation5mTokens: 0 });
                expect(group[1]).not.toHaveProperty('cacheCreation1hTokens');
                expect(group.slice(0, 2).map(r => computeRequestCacheSharePct(r))).toEqual([null, 0]);
                expect(group[2]).toMatchObject(hour);
                expect(group[2]).not.toHaveProperty('cacheCreation5mTokens');
                expect(group[3]).toMatchObject({ ...five, cacheCreation1hTokens: 0 });
                expect(group.slice(2).map(r => resolveRequestRowCost(r).costWithCacheUsd)).toEqual([8, 3.75, null]);
                expect(group.slice(2).map(r => projectSessionCall(r, String).cost)).toEqual([8, 3.75, null]);
                const overview = summarizeOverviewActivity(group, now).total;
                expect(overview).toMatchObject({ count: 5, priced: 4, tokens: 3 * million + 20 });
                expect(overview.cost).toBeCloseTo(11.75006, 6);
                const drawer = buildRequestWaterfallDrawerHtml(group[1], { privacyMasked: true });
                expect(drawer).toContain(tBiHtml('Cache read', '缓存读取') + '</dt><dd>—</dd>');
                expect(drawer).toContain(tBiHtml('Cache write', '缓存写入') + '</dt><dd>0</dd>');
                const { csv } = buildRequestsExportCsv(group, { privacyMasked: true });
                expect(csv).not.toMatch(/private-/);
                expect(csv.split('\n').slice(1).map(line => line.split(',').at(-7))).toEqual(['', '0', '1000000', '1000000', '1000000']);
            }
        } finally { state.dispose(); }
    });

    it('prices history only by the exact dated response, keeping the requested label and ignoring caller fallbacks', () => {
        const entry = { ...call(1, five, at, claude), model: 'MODEL_PLACEHOLDER_M532', modelDisplay: 'Gemini Neon (High)' };
        const calls = [
            entry, { ...entry, stepIndices: [2], createdAt: '2026-10-06T23:59:59Z' },
            { ...entry, stepIndices: [3], modelAccuracy: 'placeholder' as const },
            { ...entry, stepIndices: [4], createdAt: '' },
            { ...entry, stepIndices: [5], createdAt: '2027-01-14T00:00:00Z' },
            { ...entry, stepIndices: [6], responseModel: 'MODEL_UNKNOWN_SKU' },
        ];
        const customPricing = { [neon]: { input: 2, output: 4, thinking: 4, cacheRead: 1, cacheWrite: 7, cacheWrite5m: 8 } };
        const masked = { ...entry, modelDisplay: 'Gemini Neon user@example.test', responseModel: 'private@example.test' };
        const { rows, requests } = render([masked], [{ cascadeId: 'private-old', calls }], { customPricing });
        expect(requests).not.toMatch(/private-|example\.test/);
        expect(rows[1]).toMatchObject({ source: 'history', model: entry.modelDisplay, responseModel: claude });
        expect(rows[3].responseModel).toBeUndefined();
        const fallback = { [entry.modelDisplay]: { inUsd: 9, outUsd: 9, cacheWrite5mUsd: 19 } };
        expect(rows.map(r => resolveRequestRowCost(r, fallback).costWithCacheUsd)).toEqual([8, 5, null, null, null, null, null]);
        expect(summarizeFilteredRequests(rows).priceableUnpricedModels).toEqual([]);
    });

    it('keeps unclassified writes out of both estimates and preserves explicit CLI costs', () => {
        const tariff = { inUsd: 2, outUsd: 4, thinkingUsd: 6, cacheReadUsd: 1, cacheWrite5mUsd: 8, cacheWrite1hUsd: 12 };
        const row: RequestLedgerRow = {
            id: 'fixture', source: 'cli', model: 'Custom CLI', cacheCreationTokens: 4 * million, inferredWriteTtl: '1h',
        };
        const rates = { [row.model]: tariff };
        expect(resolveRequestRowCost(row, rates).reason).toBe('no_evidence');
        const mixed = { ...row, ...five, ...hour, uncachedInput: million, cacheReadTokens: million,
            outputTokens: million, thinkingTokens: million / 2 };
        expect(normalizeRequestTokens(mixed)).toMatchObject({ totalPrompt: 6 * million, wholeTokens: 7 * million });
        expect(resolveRequestRowCost(mixed, rates)).toEqual({ reason: 'priced', costWithCacheUsd: 28, costWithoutCacheUsd: 13 });
        expect(resolveRequestRowCost({ ...mixed, tariff: { ...tariff, cacheWrite1hUsd: undefined } }, rates))
            .toEqual({ reason: 'unpriced', costWithCacheUsd: null, costWithoutCacheUsd: null });
        expect(resolveRequestRowCost({ ...mixed, costUsdWithCache: 0, costUsdWithoutCache: 1 }, rates))
            .toEqual({ reason: 'priced', costWithCacheUsd: 0, costWithoutCacheUsd: 1 });
    });
});

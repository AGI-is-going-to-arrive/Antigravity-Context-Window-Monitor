import { describe, expect, it, vi } from 'vitest';
import { buildDisplayMetadata, withDisplayMetadata } from '../src/core/display-identity';
import { parseGMEntry } from '../src/gm/parser';
import type { GMCallEntry, GMConversationData } from '../src/gm/types';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { getAvailableImageModelSpecs, setAvailableImageModelIds } from '../src/models';
import { findPricingForDate } from '../src/pricing-store';
import { buildMonitorTabsPayload, type MonitorDocumentBuildParams } from '../src/webview-document';
import {
    computeRequestCacheSharePct, normalizeRequestTokens, resolveRequestRowCost, type RequestLedgerRow,
} from '../src/webview-requests-tab';

function readRows(html: string): RequestLedgerRow[] {
    const island = /<template id="acmRequestsRowsJson"[^>]*>([\s\S]*?)<\/template>/.exec(html);
    if (!island) { throw new Error('Missing request data island'); }
    return JSON.parse(island[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')).rows;
}

function call(id: string, step: number, usage: Record<string, number> = {}): GMCallEntry {
    return parseGMEntry({
        executionId: id, stepIndices: [step],
        chatModel: { model: 'gemini-4-carbon', responseModel: 'gemini-4-carbon',
            usage: { inputTokens: 230, outputTokens: 95, ...usage },
            chatStartMetadata: { createdAt: '2026-12-01T00:00:00Z' } },
    });
}

function conversation(cascadeId: string, calls: GMCallEntry[]): GMConversationData {
    return { cascadeId, title: 'stale title', totalSteps: 10, coveredSteps: 10, calls, coverageRate: 1, checkpointSummaries: [] };
}

function render(convs: GMConversationData[], strict = false, extra: MonitorDocumentBuildParams = {}) {
    const display = buildDisplayMetadata({
        scope: { host: 'ide', windowId: 'fixture', explicitPrivacy: strict }, secret: new Uint8Array(32).fill(3), language: 'zh',
    }, {
        trajectories: convs.map(conv => ({
            cascadeId: conv.cascadeId, summary: '检查缓存统计',
            workspaceUris: ['file:///Users/protected/private/' + (conv.cascadeId.endsWith('3') ? 'beta' : 'alpha')],
        })),
        fallbacks: [], active: [], settled: [],
    });
    const input = withDisplayMetadata({
        privacyMasked: true,
        gmConversations: Object.fromEntries(convs.map(conv => [conv.cascadeId, conv])),
        ...extra,
    }, display);
    const html = buildMonitorTabsPayload(input).requests;
    return { html, input, rows: readRows(html) };
}

describe('request data projected by the real document renderer', () => {
    it('keeps provider omissions distinct from measured zero and ignores declared tools and unrelated steps', () => {
        const dictionary = { 2: ['read_file'], 5: ['run_command'] };
        const base = { toolNames: ['edit_file'], toolCallsByStep: dictionary };
        const { rows } = render([conversation('cascade-1', [
            { ...call('a', 1), ...base },
            { ...call('b', 2, { cacheReadTokens: 0 }), ...base },
            { ...call('c', 2, { cacheCreationTokens: 17 }), ...base },
        ])]);
        expect(rows[0]).toMatchObject({ cacheTelemetryAvailable: false, cacheReadTokens: null, cacheCreationTokens: null });
        expect(rows[1]).toMatchObject({ cacheTelemetryAvailable: true, cacheReadTokens: 0, cacheCreationTokens: null });
        expect(rows[2]).toMatchObject({ cacheTelemetryAvailable: true, cacheReadTokens: null, cacheCreationTokens: 17 });
        expect(rows.map(r => computeRequestCacheSharePct(r))).toEqual([null, 0, 0]);
        expect(rows.map(r => r.toolCategory)).toEqual([undefined, 'read', undefined]);
        expect(JSON.stringify(rows)).not.toMatch(/edit_file|run_command/);
    });

    it('preserves opaque joins across reorder, insertion, duplicate provider IDs, and privacy changes', () => {
        const first = conversation('cascade-1', [call('private-exec', 1), call('private-exec', 2)]);
        const other = conversation('cascade-2', [call('private-exec', 1)]);
        const third = conversation('cascade-3', [call('private-exec', 1)]);
        const before = render([first, other, third]);
        const after = render([other, { ...first, calls: [call('new', 0), ...first.calls] }, third], true);
        expect(new Set(before.rows.map(row => row.id)).size).toBe(4);
        for (const row of before.rows) {
            expect(row.id).toMatch(/^r:[a-f0-9]{24}$/);
            expect(row.callKey).toBe(row.id);
            expect(row.sessionHandle).toBe(row.display?.sessionHandle);
            expect(row.workspaceHandle).toBe(row.display?.workspaceHandle);
            expect(after.rows.find(r => r.id === row.id)?.sessionHandle).toBe(row.sessionHandle);
        }
        expect(before.rows[0].workspaceHandle).toBe(before.rows[2].workspaceHandle);
        expect(before.rows[0].workspaceHandle).not.toBe(before.rows[3].workspaceHandle);
        expect(before.rows[0].display).toMatchObject({ sessionLabel: '检查缓存统计', workspaceLabel: 'alpha' });
        expect(before.html).not.toMatch(/private-exec|Users\/protected|stale title/);
        expect(after.html).not.toMatch(/alpha|beta|检查缓存统计|private-exec/);
        const mixed = buildMonitorTabsPayload({ ...before.input, displayPolicy: 'strict' });
        expect(mixed.requests).not.toMatch(/alpha|beta|检查缓存统计/);
    });

    it('looks up the rate at the call instant and isolates custom prices to the current render', () => {
        const times = ['2026-12-01T09:59:59+10:00', '2026-12-01T10:00:00+10:00', ''];
        const batch = [conversation('cascade-1', times.map((createdAt, i) => ({
            ...call('call-' + i, i), model: 'gemini-4-carbon', createdAt,
        })))];
        const rates = render(batch).rows.map(row => row.tariff?.inUsd ?? null);
        expect(rates).toEqual(times.map(at => findPricingForDate('gemini-4-carbon', {}, at)?.input ?? null));
        expect(rates[0]).not.toBe(rates[1]);
        expect(rates[2]).toBeNull();
        const customPricing = { 'gemini-4-carbon': { input: 77, output: 9, thinking: 2, cacheRead: 1, cacheWrite: 3 } };
        expect(render(batch, false, { customPricing }).rows.map(row => row.tariff?.inUsd)).toEqual([77, 77, 77]);
        expect(render(batch).rows.map(row => row.tariff?.inUsd ?? null)).toEqual(rates);
    });

    it('renders the actual v2 E2E fixture with additive prompts and does not double-count thinking', async () => {
        const argv = process.argv;
        const language = getLanguage();
        const imageModels = getAvailableImageModelSpecs().map(spec => spec.placeholderId);
        let html = '';
        const output = vi.spyOn(process.stdout, 'write').mockImplementation(chunk => {
            if (typeof chunk === 'string' && chunk.startsWith('<!DOCTYPE html>')) { html = chunk; }
            return true;
        });
        try {
            process.argv = [argv[0], 'v2-render-fixture.ts', 'zh'];
            await import('./e2e/v2-render-fixture');
        } finally {
            process.argv = argv;
            output.mockRestore();
            setLanguageInMemory(language);
            setAvailableImageModelIds(imageModels);
        }
        const rows = readRows(html);
        expect(rows.map(row => normalizeRequestTokens(row).totalPrompt)).toEqual([184320, 146000, 32768]);
        expect(rows.map(row => normalizeRequestTokens(row).wholeTokens)).toEqual([186720, 149200, 40960]);
        expect(rows[1]).toMatchObject({ uncachedInput: 42000, cacheReadTokens: 92000, cacheCreationTokens: 12000 });
        expect(resolveRequestRowCost(rows[1]).costWithCacheUsd).toBeGreaterThan(0);
        expect(html).toContain('data-all="146000"');
    });
});

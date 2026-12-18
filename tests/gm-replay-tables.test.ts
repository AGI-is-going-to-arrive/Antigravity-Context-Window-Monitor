import { describe, expect, it, vi } from 'vitest';
import {
    matchGMCalls, maybeEnrichCallsFromTrajectory, mergeGMCallEntries, mergeMatchedGMCalls, parseGMEntry,
} from '../src/gm/parser';
import { buildSummaryFromConversations, sameGMSummaryContent } from '../src/gm/summary';
import { cloneConversationData, cloneReadOnlyConversationData } from '../src/gm/types';
import type { GMCallEntry, GMConversationData } from '../src/gm/types';

function call(stepIndices: number[], executionId = 'E') {
    return parseGMEntry({ executionId, stepIndices, chatModel: { model: 'MODEL_PLACEHOLDER_M419' } });
}

function extra(steps: number[], cache = 88, names = ['read']) {
    return parseGMEntry({
        executionId: 'E', stepIndices: steps,
        chatModel: {
            model: 'MODEL_PLACEHOLDER_M419', usage: { cacheReadTokens: cache, cacheCreationTokens: cache },
            tools: names.map(name => ({ name })),
            chatStartMetadata: { createdAt: '2026-12-01T12:00:00Z' },
        },
    });
}

function conversation(calls: GMCallEntry[]): GMConversationData {
    return {
        cascadeId: 'fixture', title: 'Fixture', totalSteps: calls.length, calls,
        coveredSteps: calls.length, coverageRate: 1, checkpointSummaries: [],
    };
}

function summary(calls: GMCallEntry[]) {
    return buildSummaryFromConversations([conversation(calls)], '')!;
}

describe('GM call-specific enrichment', () => {
    it('rejects a broad embedded row claimed by two calls while keeping conversation tables', () => {
        const embedded = { ...extra([1, 2]), aiSnippetsByStep: { 1: 'one', 2: 'two' } };
        const rows = maybeEnrichCallsFromTrajectory([call([1]), call([2])], [embedded]);
        expect(summary(rows)).toMatchObject({ totalCalls: 2, totalCacheRead: 0, totalCacheCreation: 0 });
        for (const row of rows) {
            expect(row).toMatchObject({ cacheReadTokensNullable: null, createdAt: '', toolNames: [] });
            expect(row.aiSnippetsByStep).toBe(embedded.aiSnippetsByStep);
        }
    });

    it.each([
        { left: [[1, 2]], right: [[1], [2]] },
        { left: [[1], [1]], right: [[1]] },
        { left: [[1]], right: [[1], [1]] },
        { left: [[1], [1]], right: [[1, 2]] },
        { left: [[]], right: [[], [1]] },
        { left: [[], [1]], right: [[]] },
        { left: [[]], right: [[], []] },
        { left: [[1]], right: [[2]] },
    ])('rejects ambiguous or disjoint steps $left against $right', ({ left, right }) => {
        const rows = maybeEnrichCallsFromTrajectory(left.map(s => call(s)), right.map(s => extra(s)));
        expect(rows.map(row => row.cacheReadTokensNullable)).toEqual(left.map(() => null));
    });

    it('counts repeated references as duplicate rows, even without an execution ID', () => {
        for (const executionId of ['E', '']) {
            const primary = call([2, 1], executionId);
            const embedded = { ...extra([2, 1]), executionId };
            const enrich = maybeEnrichCallsFromTrajectory;
            expect(enrich([primary, primary], [embedded]).map(r => r.cacheReadTokens)).toEqual([0, 0]);
            expect(enrich([primary], [embedded, embedded])[0].cacheReadTokens).toBe(0);
            expect(enrich([primary], [embedded])[0].cacheReadTokens).toBe(88);
        }
        expect(matchGMCalls([call([], '')], [call([], '')])).toEqual([undefined]);
    });

    it('keeps unique exact, overlapping and legacy stepless matches', () => {
        const rows = maybeEnrichCallsFromTrajectory(
            [call([1]), call([1, 2]), call([4, 5]), call([9], 'other')],
            [extra([5, 6], 23), extra([2, 1, 1], 88), extra([9], 12)],
        );
        expect(rows.map(row => row.cacheReadTokens)).toEqual([0, 88, 23, 0]);
        for (const [left, right] of [[[], []], [[], [1]], [[1], []]]) {
            expect(maybeEnrichCallsFromTrajectory([call(left)], [extra(right)])[0].cacheReadTokens).toBe(88);
        }
    });

    it('keeps freshly measured zero and replaces stale tool names before filling missing data', () => {
        const cached = extra([1], 88, ['old', 'retired']);
        const [fresh] = maybeEnrichCallsFromTrajectory([call([1])], [extra([1], 0, ['new'])]);
        expect(mergeGMCallEntries(fresh, cached)).toMatchObject({
            cacheReadTokens: 0, cacheCreationTokens: 0, cacheTelemetryAvailable: true,
            cacheReadTokensNullable: 0, cacheCreationTokensNullable: 0, toolNames: ['new'], toolCount: 1,
        });
        expect(mergeGMCallEntries(call([1]), cached)).toMatchObject({
            cacheReadTokens: 88, cacheCreationTokens: 88, toolNames: ['old', 'retired'], toolCount: 2,
        });
    });

    it('checks shared fresh tables once per fallback batch and rechecks them after mutation', () => {
        let visits = 0;
        const table: Record<number, string[]> = new Proxy({ 1: ['edit'] }, {
            ownKeys(target) { visits++; return Reflect.ownKeys(target); },
        });
        const fresh = Array.from({ length: 128 }, (_, i) => ({ ...call([i]), toolCallsByStep: table }));
        const cached = fresh.map(row => ({ ...row, toolCallsByStep: { 1: ['read'] } }));
        const matches = matchGMCalls(fresh, cached);
        expect(mergeMatchedGMCalls(fresh, matches).every(row => row.toolCallsByStep === table)).toBe(true);
        expect(visits).toBe(1);
        delete table[1];
        expect(mergeMatchedGMCalls(fresh, matches).every(row => row.toolCallsByStep[1][0] === 'read')).toBe(true);
        expect(visits).toBe(2);
    });
});

describe('GM broadcast table snapshots', () => {
    it('copies string tables without structured cloning their payload for each mutable row', () => {
        const table = { 1: 'a'.repeat(120), 2: 'b'.repeat(120) };
        const row = { ...call([1]), aiSnippetsByStep: table };
        const source = conversation([row, row]);
        const clone = vi.spyOn(globalThis, 'structuredClone');
        try {
            const [a, b] = cloneConversationData(source).calls;
            expect(clone).not.toHaveBeenCalledWith(table);
            a.aiSnippetsByStep[1] = 'changed';
            expect(b.aiSnippetsByStep[1]).toBe('a'.repeat(120));
            expect(table[1]).toBe('a'.repeat(120));
        } finally {
            clone.mockRestore();
        }
    });

    it('detaches nested legacy values and recursively freezes only the shared copies', () => {
        const legacy = { parts: [{ text: 'original' }] };
        const sparse: unknown[] = [];
        sparse[4] = legacy;
        const row = { ...call([4]), aiSnippetsByStep: sparse as GMCallEntry['aiSnippetsByStep'] };
        const source = conversation([row, row]);
        const value = (r: GMCallEntry) => r.aiSnippetsByStep[4] as unknown as typeof legacy;
        const [a, b] = cloneConversationData(source).calls;
        const [first, second] = cloneReadOnlyConversationData(source).calls;
        expect(first.aiSnippetsByStep).toBe(second.aiSnippetsByStep);
        expect(Array.isArray(first.aiSnippetsByStep)).toBe(true);
        expect(Object.keys(first.aiSnippetsByStep)).toEqual(['4']);
        const frozen = value(first);
        for (const node of [frozen, frozen.parts, frozen.parts[0]]) {
            expect(Object.isFrozen(node)).toBe(true);
        }
        expect(() => { frozen.parts[0].text = 'forbidden'; }).toThrow();
        value(a).parts[0].text = 'mutable';
        legacy.parts[0].text = 'source';
        expect(value(b).parts[0].text).toBe('original');
        expect(frozen.parts[0].text).toBe('original');
        expect(value(cloneReadOnlyConversationData(source).calls[0]).parts[0].text).toBe('source');
    });

    it('serializes each alternating identity pair at most once per comparison', () => {
        const visits = [0, 0, 0];
        const table = (i: number) => new Proxy({ 1: 'same' }, {
            ownKeys(target) { visits[i]++; return Reflect.ownKeys(target); },
        });
        const shared = table(0);
        const split = [table(1), table(2)];
        const rows = Array.from({ length: 256 }, (_, i) => call([i]));
        const left = summary(rows.map(row => ({ ...row, aiSnippetsByStep: shared })));
        const right = summary(rows.map((row, i) => ({ ...row, aiSnippetsByStep: split[i % 2] })));
        expect(sameGMSummaryContent(left, right)).toBe(true);
        expect(visits).toEqual([2, 1, 1]);
        split[1][1] = 'edit';
        expect(sameGMSummaryContent(left, right)).toBe(false);
    });
});

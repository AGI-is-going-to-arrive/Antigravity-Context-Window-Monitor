import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DailyLedger, type LedgerCallEntry } from '../src/daily-ledger';
import { computeGMCallFingerprint, GMTracker } from '../src/gm/tracker';
import type { GMCallEntry, GMConversationData } from '../src/gm/types';
import { rpcCall } from '../src/rpc-client';
import { makeGMCall } from './helpers/factories';
import { makeMockLS } from './helpers/host-sync';

vi.mock('../src/rpc-client', () => ({ rpcCall: vi.fn() }));

const noon = new Date(2026, 10, 18, 12).getTime();
const iso = (seconds: number) => new Date(noon + seconds * 1000).toISOString();
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(noon); });
afterEach(() => { vi.useRealTimers(); vi.mocked(rpcCall).mockReset(); });

function hydrate(tracker: GMTracker, calls: GMCallEntry[]) {
    const cache = (tracker as unknown as { _cache: Map<string, GMConversationData> })._cache;
    cache.set('c', {
        cascadeId: 'c', title: 'Fixture', totalSteps: 4, calls, hydrated: true,
        coveredSteps: calls.length, coverageRate: calls.length / 4, checkpointSummaries: [],
    });
}

describe('step-less ledger replay', () => {
    const rowFor = (executionId: string) => (createdAt: string) => makeGMCall({ executionId, stepIndices: [], createdAt });
    const other = () => makeGMCall({ executionId: 'other', createdAt: iso(3) });

    it.each([
        ['', false], ['', true], ['turn', false], ['turn', true],
    ] as const)('repairs the prefix without swallowing a retryable call (execution "%s", restore %s)', (executionId, restore) => {
        const row = rowFor(executionId);
        let tracker = new GMTracker();
        const ledger = new DailyLedger();
        const record = (entries: LedgerCallEntry[]) => {
            const { statuses } = ledger.recordCallsDetailed(entries);
            expect(statuses).toEqual(['added']);
            tracker.markLedgerEntriesRecorded(entries, statuses);
        };
        hydrate(tracker, [row('')]);
        record(tracker.getNewCallsSinceLastRecord().entries);
        if (restore) { tracker = GMTracker.restore(tracker.serialize()); }

        const calls = [row(iso(1)), row(iso(2)), other()];
        hydrate(tracker, calls);
        const batch = tracker.getNewCallsSinceLastRecord();
        expect(batch.revertedCascadeIds).toEqual([]);
        expect.soft(batch.entries.map(e => e.callIndex)).toEqual([1, 2]);
        record(batch.entries.filter(e => e.callIndex === 2));
        const state = tracker.serialize();
        expect.soft(state.ledgerPositions?.c).toBe(1);
        expect.soft(state.ledgerCallIdentities?.c).toEqual([
            computeGMCallFingerprint(calls[0]), '', computeGMCallFingerprint(calls[2]),
        ]);
        tracker = GMTracker.restore(state);
        hydrate(tracker, calls);
        const retry = tracker.getNewCallsSinceLastRecord().entries;
        expect(retry.map(e => e.callIndex)).toEqual([1]);
        record(retry);
        ledger.reconcileRecordedCalls(tracker.getLedgerReconciliationEntries());
        expect(ledger.getTodayDetailedTotals().totalCalls).toBe(3);
        expect(tracker.serialize().ledgerPositions?.c).toBe(3);
        expect(tracker.getNewCallsSinceLastRecord().entries).toEqual([]);
    });

    it.each(['', 'turn'])('repairs an out-of-order slot during cursor advancement (execution "%s")', executionId => {
        const row = rowFor(executionId);
        const tracker = new GMTracker();
        hydrate(tracker, [other(), row('invalid')]);
        const entries = tracker.getNewCallsSinceLastRecord().entries;
        tracker.markLedgerEntriesRecorded(entries, ['retryable', 'added']);
        hydrate(tracker, [other(), row(iso(1)), row(iso(2))]);
        tracker.markLedgerEntriesRecorded([entries[0]]);
        expect(tracker.serialize().ledgerPositions?.c).toBe(2);
        expect(tracker.getNewCallsSinceLastRecord().entries.map(e => e.callIndex)).toEqual([2]);
    });

    it.each(['', 'turn'])('repairs a returned slot after a rewind to zero (execution "%s")', executionId => {
        const row = rowFor(executionId);
        const tracker = new GMTracker();
        hydrate(tracker, [row('')]);
        tracker.markLedgerEntriesRecorded(tracker.getNewCallsSinceLastRecord().entries);
        hydrate(tracker, []);
        expect(tracker.getNewCallsSinceLastRecord().revertedCascadeIds).toEqual(['c']);
        hydrate(tracker, [row(iso(1)), row(iso(2))]);
        expect(tracker.getNewCallsSinceLastRecord().entries.map(e => e.callIndex)).toEqual([1]);
    });

    it.each(['', 'turn'])('repairs sparse acknowledgements before checking earlier retryable slots (execution "%s")', executionId => {
        const row = rowFor(executionId);
        const tracker = new GMTracker();
        hydrate(tracker, [row(iso(1)), row('')]);
        tracker.markLedgerEntriesRecorded(tracker.getNewCallsSinceLastRecord().entries, ['retryable', 'added']);
        const state = tracker.serialize();
        expect(state.ledgerPositions?.c ?? 0).toBe(0);
        const restored = GMTracker.restore(state);
        hydrate(restored, [row(iso(1)), row(iso(2)), other()]);
        expect(restored.getNewCallsSinceLastRecord().entries.map(e => e.callIndex)).toEqual([0, 2]);
    });

    it.each(['', 'turn'])('keeps a second undated slot until that slot is repaired too (execution "%s")', executionId => {
        const row = rowFor(executionId);
        const tracker = new GMTracker();
        hydrate(tracker, [row(''), row('')]);
        tracker.markLedgerEntriesRecorded(tracker.getNewCallsSinceLastRecord().entries);
        hydrate(tracker, [row(iso(1)), row(''), row(iso(3))]);
        expect(tracker.getNewCallsSinceLastRecord().entries).toEqual([]);
        hydrate(tracker, [row(iso(1)), row(iso(2)), row(iso(3)), row(iso(1).replace('Z', '+00:00'))]);
        expect(tracker.getNewCallsSinceLastRecord().entries.map(e => e.callIndex)).toEqual([2]);
    });
});

describe('running trajectory refresh', () => {
    const ls = makeMockLS();
    const running = [{ cascadeId: 'c', title: 'Fixture', stepCount: 4, status: 'CASCADE_RUN_STATUS_RUNNING' }];
    function raw(stepIndices: number[], usage: Record<string, number> = {}, tools: string[] = [], stepTool = tools[0]) {
        return {
            executionId: 'turn', stepIndices,
            chatModel: {
                model: 'MODEL_PLACEHOLDER_M419', responseModel: 'gemini-4-argon',
                chatStartMetadata: { createdAt: iso(0) }, usage: { inputTokens: 100, outputTokens: 20, ...usage },
                tools: tools.map(name => ({ name })),
                messagePrompts: stepTool ? [{
                    stepIdx: 2, source: 'CHAT_MESSAGE_SOURCE_SYSTEM', toolCalls: [{ name: stepTool }],
                }] : [],
            },
        };
    }

    async function poll(tracker: GMTracker, lightweight: ReturnType<typeof raw>[], full: ReturnType<typeof raw>[]) {
        const rpc = vi.mocked(rpcCall).mockClear();
        rpc.mockResolvedValueOnce({ generatorMetadata: lightweight })
            .mockResolvedValueOnce({ trajectory: { generatorMetadata: full, steps: [] } });
        await tracker.fetchAll(ls, running);
        expect(rpc.mock.calls.map(args => args[1])).toEqual(['GetCascadeTrajectoryGeneratorMetadata', 'GetCascadeTrajectory']);
    }

    it('updates fetchedAt even when the only fresh fields are a measured zero and a same-size step table', async () => {
        const tracker = new GMTracker();
        await tracker.fetchAll(ls, []);
        await poll(tracker, [raw([2])], [raw([2], { cacheReadTokens: 42 }, [], 'read')]);
        expect(tracker.getDetailedSummary()!.fetchedAt).toBe(iso(0));
        vi.setSystemTime(iso(1));
        await poll(tracker, [raw([2])], [raw([2], { cacheReadTokens: 0 }, [], 'edit')]);
        for (const summary of [tracker.getDetailedSummary()!, tracker.getUiSummary()!]) {
            expect(summary.fetchedAt).toBe(iso(1));
            expect(summary.conversations[0].calls[0]).toMatchObject({
                cacheReadTokens: 0, cacheReadTokensNullable: 0, toolCallsByStep: { 2: ['edit'] },
            });
        }
    });

    it('uses fresh zero and tool data in both views, falling back only for missing fields', async () => {
        const tracker = new GMTracker();
        await tracker.fetchAll(ls, []); // Complete startup before observing the live call.
        const light = [raw([2])];
        await poll(tracker, light, [raw([2], { cacheReadTokens: 42, cacheCreationTokens: 7 }, ['read', 'list'])]);
        const first = tracker.getDetailedSummary('readonly')!;
        expect(first.conversations[0].calls[0]).toMatchObject({ cacheReadTokens: 42, toolCallsByStep: { 2: ['read'] } });
        vi.setSystemTime(iso(1));
        await poll(tracker, light, [raw([2], { cacheReadTokens: 0 }, ['edit'])]);
        function checkViews() {
            for (const summary of [tracker.getDetailedSummary('readonly')!, tracker.getUiSummary('readonly')!,
                tracker.getUiFullSummary('readonly')!]) {
                expect(summary.fetchedAt).toBe(iso(1));
                expect(summary.totalCacheRead).toBe(0);
                expect(summary.toolCallCountsByConv!.c.edit).toBe(1);
                expect(summary.conversations[0].calls[0]).toMatchObject({
                    cacheReadTokens: 0, cacheReadTokensNullable: 0, cacheTelemetryAvailable: true,
                    cacheCreationTokens: 7, cacheCreationTokensNullable: 7,
                    toolNames: ['edit'], toolCount: 1, toolCallsByStep: { 2: ['edit'] },
                });
            }
        }
        checkViews();
        vi.setSystemTime(iso(2));
        await poll(tracker, light, [raw([2])]);
        checkViews();
        expect(first.conversations[0].calls[0].toolCallsByStep).toEqual({ 2: ['read'] });
    });

    it('keeps the previous fields when checkpoint enrichment fails, without losing fresh lightweight usage', async () => {
        const tracker = new GMTracker();
        const row = raw([2]);
        const checkpoint = { ...row, chatModel: { ...row.chatModel, chatStartMetadata: { createdAt: iso(0), checkpointIndex: 1 } } };
        await poll(tracker, [checkpoint], [raw([2], { cacheReadTokens: 42 }, ['read'])]);
        checkpoint.chatModel.usage.outputTokens = 70;
        const rpc = vi.mocked(rpcCall).mockClear();
        rpc.mockResolvedValueOnce({ generatorMetadata: [checkpoint] }).mockRejectedValueOnce(new Error('fixture'));
        await tracker.fetchAll(ls, running);
        expect(rpc.mock.calls.map(args => args[1])).toEqual(['GetCascadeTrajectoryGeneratorMetadata', 'GetCascadeTrajectory']);
        expect(tracker.getAllConversationData()[0].calls[0]).toMatchObject({
            outputTokens: 70, cacheReadTokens: 42, toolCallsByStep: { 2: ['read'] },
        });
    });

    it.each([
        { before: [[1]], after: [[2]] },
        { before: [[], []], after: [[], []] },
        { before: [[1, 2]], after: [[1], [2]] },
    ])('does not inherit cache telemetry for disjoint or ambiguous $before → $after', async ({ before, after }) => {
        const tracker = new GMTracker();
        await poll(tracker, before.map(steps => raw(steps, { cacheReadTokens: 42 })), []);
        await poll(tracker, after.map(steps => raw(steps)), []);
        const calls = tracker.getAllConversationData()[0].calls;
        expect(calls.map(c => c.cacheReadTokensNullable)).toEqual(after.map(() => null));
    });
});

describe('summary ownership', () => {
    it.each(['getFullSummary', 'getArchivalSummary', 'getCachedSummary'] as const)('isolates restored %s from serialized state', getter => {
        const tracker = new GMTracker();
        hydrate(tracker, [makeGMCall({ toolCallsByStep: { 2: ['read'] } })]);
        const restored = GMTracker.restore(tracker.serialize());
        const before = structuredClone(restored.serialize());
        const view = restored[getter]()!;
        view.toolCallCountsByConv!.c.read = 100;
        expect(view.toolCallCountsByConv!.c.read).toBe(100);
        expect(restored.serialize()).toStrictEqual(before);
        expect(restored[getter]()!.toolCallCountsByConv!.c.read).toBe(1);
    });

    it('shares frozen archival tables only within a read-only snapshot', () => {
        const tracker = new GMTracker();
        const table = { 2: ['read'] };
        hydrate(tracker, [2, 3].map(step => makeGMCall({ stepIndices: [step], toolCallsByStep: table })));
        const [a, b] = tracker.getArchivalSummary('readonly')!.conversations[0].calls;
        expect(a.toolCallsByStep).toBe(b.toolCallsByStep);
        expect(a.toolCallsByStep).not.toBe(table);
        expect(Object.isFrozen(a.toolCallsByStep)).toBe(true);
        expect(() => a.toolCallsByStep[2].push('edit')).toThrow();
        const [x, y] = tracker.getArchivalSummary()!.conversations[0].calls;
        x.toolCallsByStep[2].push('edit');
        expect(y.toolCallsByStep[2]).toEqual(['read']);
        expect(tracker.getArchivalSummary('readonly')!.conversations[0].calls[0].toolCallsByStep).not.toBe(a.toolCallsByStep);
        expect(table[2]).toEqual(['read']);
    });
});

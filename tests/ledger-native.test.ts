import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collapseLegacyExecRecordedCalls, DailyLedger, type LedgerCallEntry } from '../src/daily-ledger';
import { mergeLateCallsIntoCycle, type DailyCycleEntry, type DailyMergedLateCall } from '../src/daily-store';
import { parseGMEntry } from '../src/gm/parser';
import { getOrchestratorPricingMode, setOrchestratorPricingMode } from '../src/pricing-store';

const at = new Date(2026, 11, 8, 9).toISOString();
const gemini = 'MODEL_PLACEHOLDER_M16';
const premium = 'MODEL_PLACEHOLDER_M26';

function id(exec: string, scope = '', step?: number) {
    const key = 'exec:' + exec + (step === undefined ? '' : '|step:' + step);
    return scope ? scope + '|' + encodeURIComponent(key) : key;
}

function entry(exec: string, scope = '', step?: number, model = gemini): LedgerCallEntry {
    const call = parseGMEntry({
        executionId: exec, stepIndices: [step ?? 0],
        chatModel: { model, usage: { inputTokens: 256, outputTokens: 32 } },
    });
    return { dedupKey: id(exec, scope, step), call: { ...call, accountEmail: 'reader', createdAt: at } };
}

function recorded(callId: string): DailyMergedLateCall {
    return {
        callId, modelId: gemini, modelKey: gemini, createdAt: at, createdAtMs: Date.parse(at),
        inputTokens: 256, outputTokens: 32, thinkingTokens: 0, cacheReadTokens: 0,
        cacheCreationTokens: 0, credits: 0, estimatedCost: 0,
    };
}

describe('Daily ledger batch boundaries', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 11, 8, 12));
    });
    afterEach(() => { vi.useRealTimers(); });

    it('keeps concrete IDs distinct under a shared display key and applies the exact reset cutoff', () => {
        const ledger = new DailyLedger();
        const entries = [gemini, premium, premium].map((model, i) => entry('turn', 'one', i, model));
        for (const e of entries) { e.call.modelDisplay = 'shared label'; }
        entries[2].call.createdAt = new Date(Date.parse(at) + 1).toISOString();
        ledger.recordCalls(entries);
        expect(ledger.hasActiveCallsForPool([premium], 'reader')).toBe(true);
        const reset = ledger.settleForQuotaReset([premium], 'reader', Date.parse(at));
        expect(reset?.recordedCallIds).toEqual([entries[1].dedupKey]);
        expect(ledger.getAccountActive('reader')?.recordedCalls.map(c => c.callId))
            .toEqual([entries[0].dedupKey, entries[2].dedupKey]);
        expect(ledger.settleForQuotaReset([premium], 'reader')?.totalCalls).toBe(1);
        expect(ledger.hasActiveCallsForPool([premium], 'reader')).toBe(false);
        expect(ledger.hasActiveCallsForPool([gemini], 'reader')).toBe(true);
    });

    it('retains timestamp-only upgrades and resolves pricing again after a mode change', () => {
        const saved = getOrchestratorPricingMode();
        try {
            setOrchestratorPricingMode('strict');
            const ledger = new DailyLedger();
            const rows = ['a', 'b'].map(exec => entry(exec, 'one', 0, 'MODEL_PLACEHOLDER_M667'));
            ledger.recordCalls(rows.map(r => ({ ...r, call: { ...r.call, createdAt: '' } })));
            expect(ledger.reconcileRecordedCalls(rows)).toBe(2);
            expect(ledger.getAccountActive('reader')?.recordedCalls.map(c => c.createdAt)).toEqual([at, at]);
            expect(ledger.getTodayTotals()).toEqual({ totalCalls: 2, totalCost: 0 });
            expect(ledger.reconcileRecordedCalls(rows)).toBe(0);
            setOrchestratorPricingMode('mapped');
            expect(ledger.reconcileRecordedCalls(rows)).toBe(2);
            expect(ledger.getTodayTotals().totalCost).toBeGreaterThan(0);
            expect(ledger.reconcileRecordedCalls(rows)).toBe(0);
        } finally {
            setOrchestratorPricingMode(saved);
        }
    });

    it('rechecks price evidence after growth and fills out-of-order gaps without adding usage', () => {
        const ledger = new DailyLedger();
        const rows = ['a', 'b', 'c', 'd'].map((exec, i) => entry(exec, 'batch', i));
        ledger.recordCalls(rows);
        const state = ledger.serialize();
        const bucket = state.accounts.reader;
        const expectedCosts = bucket.recordedCalls.map(row => row.estimatedCost);
        for (const row of bucket.recordedCalls) { row.estimatedCost = 0; row.unpriced = true; }
        bucket.totalEstimatedCost = 0;
        bucket.modelStats[bucket.recordedCalls[0].modelKey].estimatedCost = 0;

        const restored = DailyLedger.restore(state);
        const growth = { ...rows[2], call: { ...rows[2].call, outputTokens: 64 } };
        expect(restored.reconcileRecordedCalls([rows[3], rows[0], growth, rows[1]])).toBe(4);
        const final = restored.serialize().accounts.reader;
        expect(final.totalCalls).toBe(4);
        expect(final.totalOutputTokens).toBe(160);
        expect(final.recordedCalls[2].estimatedCost).toBeGreaterThan(expectedCosts[2]);
        expectedCosts[2] = final.recordedCalls[2].estimatedCost;
        expect(final.recordedCalls.map(row => row.estimatedCost)).toEqual(expectedCosts);
        expect(final.recordedCalls.some(row => row.unpriced)).toBe(false);
        expect(restored.reconcileRecordedCalls(rows)).toBe(0);
    });

    it.each([false, true])('does not promote ambiguous exact matches (settled=%s)', settled => {
        const ledger = new DailyLedger();
        const row = entry('a', 'one', 7);
        ledger.recordCalls([row]);
        if (settled) { ledger.settleForQuotaReset([gemini], 'reader'); }
        const state = ledger.serialize();
        const records = settled ? state.settled[0].settledCalls! : state.accounts.reader.recordedCalls;
        records.push({ ...records[0] });
        const restored = DailyLedger.restore(state);
        const before = restored.serialize();
        const growth = { ...row, call: { ...row.call, outputTokens: 128 } };
        expect(restored.reconcileRecordedCalls([growth])).toBe(0);
        expect(restored.serialize()).toEqual(before);
    });

    it('sees promotions and appended calls immediately during both directions of a mixed replay', () => {
        const ledger = new DailyLedger();
        const result = ledger.recordCallsDetailed([
            entry('a'), entry('a', 'one', 4), entry('a', 'one'),
            entry('b'), entry('b', 'two', 5), entry('b', 'two'),
            entry('c', 'three', 1), entry('c'), entry('c', 'other'),
        ]);
        expect(result).toEqual({
            added: 4, contiguousAdvanceCount: 9,
            statuses: [
                'added', 'duplicate', 'duplicate', 'added', 'duplicate',
                'duplicate', 'added', 'duplicate', 'added',
            ],
        });
        expect(ledger.getAccountActive('reader')?.recordedCallIds).toEqual([
            id('a', 'one', 4), id('b', 'two', 5), id('c', 'three', 1), id('c', 'other'),
        ]);
    });

    it('uses row ownership when a numeric suffix changes the interpretation of a scope', () => {
        const ledger = new DailyLedger();
        const first = entry('turn', 'exec:1:2');
        const step = entry('turn', 'exec', 0);
        expect(ledger.recordCallsDetailed([first, step]).statuses).toEqual(['added', 'duplicate']);
        expect(ledger.getAccountActive('reader')?.recordedCallIds).toEqual([step.dedupKey]);
    });

    it('promotes the first canonical ID even when several old slots have different numeric suffixes', () => {
        const ledger = new DailyLedger();
        ledger.recordCalls([entry('a', 'one:1'), entry('b', 'one:2')]);
        const state = ledger.serialize();
        state.accounts.reader.recordedCallIds.push(id('a', 'one:3'));
        const restored = DailyLedger.restore(state);
        const rows = [entry('b', 'one', 8), entry('a', 'one', 7)];
        expect(restored.reconcileRecordedCalls(rows)).toBe(2);
        expect(restored.getAccountActive('reader')?.recordedCallIds).toEqual([
            rows[1].dedupKey, rows[0].dedupKey, id('a', 'one:3'),
        ]);
        expect(restored.recordCallsDetailed(rows).statuses).toEqual(['duplicate', 'duplicate']);
    });

    it('ranks exact scope before ordinals and preserves order for equal step anchors', () => {
        const rows = [
            { ...recorded(id('a', 'one')), workspace: 'first' },
            { ...recorded(id('a')), workspace: 'second' },
            { ...recorded(id('a', 'one', 0)), execStepOrdinal: 1 },
            { ...recorded(id('a', '', 2)), execStepOrdinal: 0 },
            recorded(id('a', 'one', 1)),
            { ...recorded(id('a', 'one:3', 7)), execStepOrdinal: 0 },
            { ...recorded(id('a', 'one:4', 7)), execStepOrdinal: 0 },
            recorded(id('b', 'one', 0)),
        ];
        const before = structuredClone(rows);
        const collapsed = collapseLegacyExecRecordedCalls(rows);
        expect(rows).toEqual(before);
        expect(collapsed.map(c => c.workspace)).toEqual([undefined, 'second', undefined, 'first', undefined, undefined]);
        expect(collapsed.map(c => c.callId)).toEqual(rows.slice(2).map(c => c.callId));
    });

    it('prunes late-day bare IDs once and appends claimed IDs in arrival order', () => {
        const bare = id('a', 'one');
        const other = id('a', 'other');
        const cycle: DailyCycleEntry = {
            startTime: at, endTime: at, totalReasoning: 0, totalToolCalls: 0, totalErrors: 0,
            totalInputTokens: 0, totalOutputTokens: 0, estSteps: 0, modelNames: [gemini],
            gmTotalCalls: 3, recordedCallIds: [bare, id('b'), other, id('a')],
            lateMergedCalls: { [bare]: recorded(bare) },
        };
        const before = structuredClone(cycle);
        const b = recorded(id('b', 'two', 0));
        const a = recorded(id('a', 'one', 4));
        const merged = mergeLateCallsIntoCycle(cycle, [b, a, b, a]);
        expect(cycle).toEqual(before);
        expect(merged.appliedIds).toEqual([]);
        expect(merged.cycle.recordedCallIds).toEqual([other, b.callId, a.callId]);
        expect(merged.cycle.lateMergedCalls).toEqual({ [a.callId]: a });
        expect(mergeLateCallsIntoCycle(merged.cycle, [a, b])).toEqual(merged);
    });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DailyLedger, type LedgerCallEntry } from '../src/daily-ledger';
import { parseGMEntry } from '../src/gm/parser';

const at = new Date(2026, 10, 18, 10).toISOString();
const model = 'MODEL_PLACEHOLDER_M532';
const bare = 'exec:turn';
const stepped = 'exec:turn|step:2';
const scoped = (scope: string, id: string) => scope + '|' + encodeURIComponent(id);

function row(dedupKey: string, createdAt = at, outputTokens = 12, accountEmail = 'primary'): LedgerCallEntry {
    const call = parseGMEntry({
        executionId: 'turn', stepIndices: [2],
        chatModel: { model, usage: { inputTokens: 100, outputTokens } },
    });
    return { dedupKey, call: { ...call, createdAt, accountEmail } };
}

describe('Daily ledger reconciliation identities', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 10, 18, 12));
    });
    afterEach(() => { vi.useRealTimers(); });

    it('prefers an exact ID when a bare legacy execution also matches', () => {
        const ledger = new DailyLedger();
        const local = scoped('worker', bare);
        expect(ledger.recordCalls([row(bare, ''), row(local, '')])).toBe(2);
        expect(ledger.reconcileRecordedCalls([row(scoped('worker:3', bare))])).toBe(0);
        expect(ledger.reconcileRecordedCalls([row(local)])).toBe(1);
        const calls = ledger.getAccountActive('primary')!.recordedCalls;
        expect(calls.map(call => call.createdAt)).toEqual(['', at]);
    });

    it('counts one row once when its canonical and legacy identities both match', () => {
        const ledger = new DailyLedger();
        ledger.recordCalls([row(scoped('tool:0', bare), '')]);
        const moved = row(scoped('tool:9', bare));
        expect(ledger.reconcileRecordedCalls([row(scoped('parent:9', bare))])).toBe(0);
        expect(ledger.reconcileRecordedCalls([moved])).toBe(1);
        expect(ledger.reconcileRecordedCalls([moved])).toBe(0);
        expect(ledger.getTodayTotals().totalCalls).toBe(1);
    });

    it('tracks the new step ID immediately after a legacy upgrade in the same batch', () => {
        const ledger = new DailyLedger();
        ledger.recordCalls([row(bare, '')]);
        const later = row('exec:turn|step:3');
        const first = row(stepped);
        const growth = row(stepped, at, 28);
        expect(ledger.reconcileRecordedCalls([{ ...later, execStepOrdinal: 1 }, first, later, growth])).toBe(2);
        expect(ledger.getAccountActive('primary')!.recordedCalls).toMatchObject([
            { callId: stepped, outputTokens: 28, createdAt: at },
        ]);
        expect(ledger.recordCalls([first, later])).toBe(1);
    });

    it('fills a missing nostep timestamp only for the matching worker and account', () => {
        const ledger = new DailyLedger();
        const id = (date: string) => 'exec:turn|nostep|created:' + date + '|in:100|out:12';
        const a = scoped('worker', id(at));
        ledger.recordCalls([row(scoped('worker', id('')), ''), row(scoped('peer', id('')), '', 12, 'peer')]);
        expect(ledger.reconcileRecordedCalls([row(a, at, 12, 'peer'), row(scoped('peer', id(at)))])).toBe(0);
        expect(ledger.reconcileRecordedCalls([row(a), row(a)])).toBe(1);
        expect(ledger.getAccountActive('peer')!.recordedCalls[0].createdAt).toBe('');
    });

    it('rejects ambiguous undated archives stored in both plain and encoded form', () => {
        const ledger = new DailyLedger();
        const id = (date: string) => 'archive|steps:2|created:' + date + '|in:100|out:12';
        expect(ledger.recordCalls([row('root|' + id(''), ''), row(scoped('root', id('')), '')])).toBe(2);
        expect(ledger.reconcileRecordedCalls([row(scoped('root', id(at)))])).toBe(0);
        expect(ledger.getAccountActive('primary')!.recordedCalls.map(call => call.createdAt)).toEqual(['', '']);
    });

    it('updates a settled step once after a cursor move without changing an active sibling', () => {
        const ledger = new DailyLedger();
        ledger.recordCalls([row(scoped('root:1', stepped))]);
        expect(ledger.settleForQuotaReset([model], 'primary', Date.now())).toBeTruthy();
        ledger.recordCalls([row(scoped('worker', stepped))]);
        const final = row(scoped('root:8', stepped), at, 40);
        expect(ledger.reconcileRecordedCalls([final, final])).toBe(1);
        expect(ledger.getSettledEntries()[0].totalOutputTokens).toBe(40);
        expect(ledger.getAccountActive('primary')!.totalOutputTokens).toBe(12);
        expect(ledger.getTodayTotals().totalCalls).toBe(2);
    });
});

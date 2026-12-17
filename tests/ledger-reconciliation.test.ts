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

    it('removes a promoted bare execution before matching a scoped sibling in the same batch', () => {
        const ledger = new DailyLedger();
        expect(ledger.recordCalls([row(bare, ''), row(scoped('peer', bare), '')])).toBe(2);
        const root = row(scoped('root', stepped));
        const peer = row(scoped('peer', stepped));
        const batch = [root, peer, row(scoped('root:3', stepped), at, 20), peer];
        expect(ledger.reconcileRecordedCalls(batch)).toBe(3);
        expect(ledger.reconcileRecordedCalls(batch)).toBe(0);
        expect(ledger.getAccountActive('primary')!.recordedCalls).toMatchObject([
            { callId: root.dedupKey, outputTokens: 20 }, { callId: peer.dedupKey, outputTokens: 12 },
        ]);
    });

    it('retires a legacy claim with a numeric scope suffix while preserving later steps', () => {
        const ledger = new DailyLedger();
        const old = scoped('engine:7:3', bare);
        const first = scoped('engine:7:3', stepped);
        const moved = row(scoped('engine:7:4', stepped), at, 24);
        expect(ledger.recordCalls([row(old)])).toBe(1);
        expect(ledger.reconcileRecordedCalls([row(first), moved, moved])).toBe(2);
        expect(ledger.getAccountActive('primary')!.recordedCallIds).toEqual([first]);
        const next = row(scoped('engine:7:5', 'exec:turn|step:3'), at, 24);
        next.call.stepIndices = [3];
        expect(ledger.recordCalls([next, next])).toBe(1);
        expect(ledger.getAccountActive('primary')!.totalOutputTokens).toBe(48);
    });

    it.each([false, true])('rejects other accounts, adjacent days and shrinking totals (settled=%s)', settled => {
        const ledger = new DailyLedger();
        const id = scoped('root:5', stepped);
        const midnight = new Date(2026, 10, 18).toISOString();
        ledger.recordCalls([row(scoped('root:1', stepped), '')]);
        if (settled) { expect(ledger.settleForQuotaReset([model], 'primary')).toBeTruthy(); }
        const before = ledger.serialize();
        expect(ledger.reconcileRecordedCalls([
            row(id, new Date(2026, 10, 17, 23, 59, 59, 999).toISOString(), 30),
            row(id, new Date(2026, 10, 19).toISOString(), 30),
            row(id, midnight, 30, 'peer'),
            row(id, 'invalid', 30),
        ])).toBe(0);
        expect(ledger.serialize()).toEqual(before);
        const growth = row(id, midnight, 24);
        expect(ledger.reconcileRecordedCalls([growth, row(id, midnight, 18), growth])).toBe(1);
        const bucket = settled ? ledger.getSettledEntries()[0] : ledger.getAccountActive('primary')!;
        expect(bucket.totalOutputTokens).toBe(24);
        expect(DailyLedger.restore(ledger.serialize()).reconcileRecordedCalls([growth])).toBe(0);
    });

    it('preserves the original bare call when a different owner records the same execution', () => {
        const ledger = new DailyLedger();
        const a = row(bare, at, 12, 'a');
        const b = row(scoped('worker', stepped), at, 12, 'b');
        const result = ledger.recordCallsDetailed([a, b, b]);
        expect(result.statuses).toEqual(['added', 'added', 'duplicate']);
        expect(ledger.getAccountActive('a')?.recordedCallIds).toEqual([bare]);
        expect(ledger.getAccountActive('b')?.recordedCallIds).toEqual([b.dedupKey]);
        const saved = ledger.serialize();
        const restored = DailyLedger.restore(saved);
        expect(restored.recordCalls([a, b])).toBe(0);
        expect(restored.serialize()).toEqual(saved);
        expect(restored.getTodayTotals().totalCalls).toBe(2);
    });

    it.each(['inferred old', 'inferred new', 'unknown', 'email case'])('preserves legacy dedup for %s ownership', mode => {
        const ledger = new DailyLedger();
        const a = row(bare, at, 12, mode === 'unknown' ? '' : 'a@example.test');
        const b = row(scoped('worker', stepped), at, 12, mode === 'email case' ? 'A@example.test' : 'b@example.test');
        if (mode === 'inferred old') { a.call.accountInferred = true; }
        if (mode === 'inferred new') { b.call.accountInferred = true; }
        expect(ledger.recordCalls([a, b])).toBe(1);
        expect(DailyLedger.restore(ledger.serialize()).recordCalls([b])).toBe(0);
    });

    it('avoids counting a replay before the restored owner can be rebound', () => {
        const owner = 'acct-' + '0'.repeat(64);
        const email = 'a@example.test';
        const original = new DailyLedger();
        original.recordCalls([row(bare, at, 12, owner)]);
        const ledger = DailyLedger.restore(original.serialize());
        const same = row(scoped('root', stepped), at, 12, email);
        expect(ledger.recordCalls([same])).toBe(0);
        expect(ledger.serialize()).toEqual(original.serialize());
        ledger.rebindRestoredAccount(owner, email);
        expect(ledger.getAccountActive(email)?.totalCalls).toBe(1);
        expect(ledger.recordCalls([same])).toBe(0);
        expect(ledger.getAccountActive(email)?.recordedCallIds).toEqual([same.dedupKey]);
    });

    it.each([true, false])('keeps later steps from blocking a pending hash rebind (same owner=%s)', same => {
        const owner = 'acct-' + 'b'.repeat(64);
        const ledger = new DailyLedger();
        ledger.recordCalls([row(bare, at, 12, owner)]);
        const first = { ...row(scoped('root', stepped)), execStepOrdinal: 0 };
        const next = { ...row(scoped('root', 'exec:turn|step:3'), at, 19), execStepOrdinal: 1 };
        next.call.stepIndices = [3];
        const before = ledger.serialize();
        expect(ledger.recordCallsDetailed([next, first]).statuses).toEqual(['retryable', 'retryable']);
        expect(ledger.serialize()).toEqual(before);
        const restored = DailyLedger.restore(before);
        restored.rebindRestoredAccount(owner, same ? 'primary' : 'peer');
        expect(restored.recordCallsDetailed([next, first]).statuses).toEqual(['added', same ? 'duplicate' : 'added']);
        expect(restored.getTodayTotals().totalCalls).toBe(same ? 2 : 3);
        expect(restored.recordCalls([first, next])).toBe(0);
    });

    it.each(['inferred', 'projected', 'ID-only'])('leaves a confirmed claim intact during an ambiguous %s replay', mode => {
        const original = new DailyLedger();
        const owner = mode === 'projected' ? 'acct-' + 'a'.repeat(64) : 'primary';
        original.recordCalls([row(bare, at, 12, owner)]);
        if (mode === 'ID-only') { original.settleForQuotaReset([model], owner); }
        const saved = original.serialize();
        if (mode === 'ID-only') { delete saved.settled[0].settledCalls; }
        const ledger = DailyLedger.restore(saved);
        const other = row(scoped('worker', stepped), at, 12, 'peer');
        const uncertain = { ...other, accountInferred: mode !== 'projected' };
        expect(ledger.recordCallsDetailed([uncertain, uncertain])).toMatchObject({
            added: 0, statuses: ['retryable', 'retryable'], contiguousAdvanceCount: 0,
        });
        expect(ledger.serialize()).toEqual(saved);
        if (mode === 'projected') { ledger.rebindRestoredAccount(owner, 'primary'); }
        expect(ledger.recordCalls([other, other])).toBe(1);
        expect(ledger.recordCalls([row(scoped('home', stepped))])).toBe(0);
        expect(ledger.getTodayTotals().totalCalls).toBe(2);
    });

    it('does not promote confirmed history from the reconciliation pass while a match is inferred', () => {
        const ledger = new DailyLedger();
        ledger.recordCalls([row(bare)]);
        const saved = ledger.serialize();
        const first = row(scoped('root', stepped));
        const inferred = { ...first, call: { ...first.call, accountInferred: true } };
        expect(ledger.recordCallsDetailed([inferred]).statuses).toEqual(['retryable']);
        expect(ledger.reconcileRecordedCalls([inferred])).toBe(0);
        expect(ledger.serialize()).toEqual(saved);
        expect(ledger.recordCallsDetailed([first]).statuses).toEqual(['duplicate']);
        expect(ledger.getAccountActive('primary')?.recordedCallIds).toEqual([first.dedupKey]);
    });

    it('preserves the ingestion-level inferred flag when restoring an older call', () => {
        const ledger = new DailyLedger();
        ledger.recordCalls([{ ...row(bare), accountInferred: true }]);
        const restored = DailyLedger.restore(ledger.serialize());
        expect(restored.getAccountActive('primary')?.recordedCalls[0].accountInferred).toBe(true);
        expect(restored.recordCalls([row(scoped('root', stepped), at, 12, 'peer')])).toBe(0);
    });

    it.each([false, true])('uses the ingestion account override for reconciliation (settled=%s)', settled => {
        const ledger = new DailyLedger();
        const id = scoped('root', stepped);
        ledger.recordCalls([{ ...row(id), account: 'primary' }]);
        if (settled) { ledger.settleForQuotaReset([model], 'primary'); }
        expect(ledger.reconcileRecordedCalls([{ ...row(id, at, 40), account: 'peer' }])).toBe(0);
        const growth = row(id, at, 24, 'peer');
        expect(ledger.reconcileRecordedCalls([{ ...growth, accountEmail: ' primary ' }])).toBe(1);
        const bucket = settled ? ledger.getSettledEntries()[0] : ledger.getAccountActive('primary')!;
        expect(bucket.totalOutputTokens).toBe(24);
    });

    it.each(['restored', 'settled', 'settle after restore', 'ids only'])('preserves the original %s claim after rebinding', mode => {
        let ledger = new DailyLedger();
        ledger.recordCalls([row(bare)]);
        if (mode === 'settled' || mode === 'ids only') { ledger.settleForQuotaReset([model], 'primary'); }
        const saved = ledger.serialize();
        if (!saved.settled.length) { delete saved.accounts.primary.recordedCalls[0].account; }
        if (mode === 'ids only') { delete saved.settled[0].settledCalls; }
        ledger = DailyLedger.restore(saved);
        if (mode === 'settle after restore') { ledger.settleForQuotaReset([model], 'primary'); }
        ledger.rebindRestoredAccount('primary', 'rebound');
        const peer = { ...row(scoped('worker', stepped)), account: 'peer' };
        expect(ledger.recordCalls([peer, peer])).toBe(1);
        expect(ledger.getAccountActive('peer')?.totalCalls).toBe(1);
        const own = row(scoped('root', stepped), at, 12, 'rebound');
        expect(ledger.recordCalls([own])).toBe(0);
        const owner = mode === 'restored' ? ledger.getAccountActive('rebound')! : ledger.getSettledEntries()[0];
        expect(owner.recordedCallIds).toContain(own.dedupKey);
        expect(owner.recordedCallIds).not.toContain(peer.dedupKey);
        expect(DailyLedger.restore(ledger.serialize()).recordCalls([own, peer])).toBe(0);
        expect(ledger.getTodayTotals().totalCalls).toBe(2);
    });

    it.each(['primary', 'acct-' + 'a'.repeat(64)])('keeps an ID-only claim for %s when another owner has a step', owner => {
        const primary = new DailyLedger();
        primary.recordCalls([row(bare, at, 12, owner)]);
        primary.settleForQuotaReset([model], owner);
        const peer = new DailyLedger();
        peer.recordCalls([row(stepped, at, 12, 'peer')]);
        const saved = peer.serialize();
        saved.settled = primary.serialize().settled;
        delete saved.settled[0].settledCalls;
        const restored = DailyLedger.restore(saved);
        const own = row(scoped('root', stepped));
        if (owner !== 'primary') {
            expect(restored.recordCallsDetailed([own]).statuses).toEqual(['retryable']);
            restored.rebindRestoredAccount(owner, 'primary');
        }
        expect(restored.recordCallsDetailed([own]).statuses).toEqual(['duplicate']);
        expect(restored.getTodayTotals().totalCalls).toBe(2);
    });

    it('uses an ID-only bare claim once across restart and preserves other steps and scopes', () => {
        const original = new DailyLedger();
        original.recordCalls([row(bare)]);
        original.settleForQuotaReset([model], 'primary');
        const saved = original.serialize();
        delete saved.settled[0].settledCalls;
        const ledger = DailyLedger.restore(saved);
        const first = { ...row(scoped('worker', stepped)), execStepOrdinal: 0 };
        const later = { ...row(scoped('worker', 'exec:turn|step:3')), execStepOrdinal: 1 };
        later.call.stepIndices = [3];
        expect(ledger.recordCallsDetailed([later, first]).statuses).toEqual(['added', 'duplicate']);
        const restored = DailyLedger.restore(ledger.serialize());
        const other = { ...row(scoped('peer', stepped)), execStepOrdinal: 0 };
        expect(restored.recordCallsDetailed([later, first, other, other]).statuses)
            .toEqual(['duplicate', 'duplicate', 'added', 'duplicate']);
        expect(restored.getTodayTotals().totalCalls).toBe(3);
    });

    it('keeps a bare execution from another owner distinct from a step', () => {
        const ledger = new DailyLedger();
        ledger.recordCalls([row(scoped('root', stepped))]);
        const peer = row(bare, at, 12, 'peer');
        expect(ledger.recordCallsDetailed([{ ...peer, accountInferred: true }]).statuses).toEqual(['retryable']);
        expect(ledger.recordCalls([peer])).toBe(1);
        expect(ledger.getAccountActive('peer')?.totalCalls).toBe(1);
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

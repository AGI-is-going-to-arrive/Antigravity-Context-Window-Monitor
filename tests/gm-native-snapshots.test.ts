import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseGMEntry } from '../src/gm/parser';
import { GMTracker } from '../src/gm/tracker';
import type { GMCallEntry, GMConversationData } from '../src/gm/types';
import { isShowModelShortId, normalizeModelDisplayName, setShowModelShortId } from '../src/models';

const noon = new Date(2026, 9, 21, 12);
const timestamp = noon.toISOString();
const ls = { pid: 1, port: 1, csrfToken: 'fixture-only', useTls: false };

function makeCall(createdAt = timestamp, executionId = 'run', stepIndices = [0]): GMCallEntry {
    return parseGMEntry({
        executionId, stepIndices,
        chatModel: { model: 'MODEL_PLACEHOLDER_M419', chatStartMetadata: { createdAt }, usage: { inputTokens: 12 } },
    });
}

function seed(tracker: GMTracker, calls: GMCallEntry[], id = 'one'): void {
    const cache = (tracker as unknown as { _cache: Map<string, GMConversationData> })._cache;
    cache.set(id, {
        cascadeId: id, title: id, calls, totalSteps: calls.length, coveredSteps: calls.length,
        coverageRate: 1, checkpointSummaries: [], systemContextItems: [],
    });
}

describe('GM snapshot and ledger invariants', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(noon); });
    afterEach(() => { vi.useRealTimers(); });

    it('shares detached tables only inside an individual read-only conversation', () => {
        const tracker = new GMTracker();
        const source = makeCall();
        source.aiSnippetsByStep = { 0: 'snippet' };
        source.toolCallsByStep = { 0: ['tool'] };
        source.userMessageAnchors = [{ stepIndex: 0, text: 'anchor' }];
        source.checkpointSummaries = [{ stepIndex: 0, checkpointNumber: 1, tokens: 2, fullText: 'checkpoint' }];
        source.systemContextItems = [{ type: 'user_info', label: 'info', stepIndex: 0, fullText: 'test', tokens: 1 }];
        const rows = [source, { ...source, stepIndices: [1] }];
        seed(tracker, rows);
        seed(tracker, rows, 'two');
        const first = tracker.getAllConversationData('readonly');
        const next = tracker.getAllConversationData('readonly');
        const mutable = tracker.getAllConversationData();
        expect(JSON.stringify(first)).toBe(JSON.stringify(mutable));
        const [a, b] = first[0].calls;
        const [c, d] = mutable[0].calls;
        for (const key of ['aiSnippetsByStep', 'toolCallsByStep', 'userMessageAnchors',
            'checkpointSummaries', 'systemContextItems'] as const) {
            expect(a[key]).toBe(b[key]);
            expect(a[key]).not.toBe(first[1].calls[0][key]);
            expect(a[key]).not.toBe(next[0].calls[0][key]);
            expect(a[key]).not.toBe(source[key]);
            expect(Object.isFrozen(a[key])).toBe(true);
            expect(c[key]).not.toBe(d[key]);
        }
        expect(() => a.toolCallsByStep[0].push('changed')).toThrow();
        expect(() => { a.userMessageAnchors[0].text = 'changed'; }).toThrow();
        c.toolCallsByStep[0].push('changed');
        c.aiSnippetsByStep[0] = 'changed';
        c.checkpointSummaries[0].fullText = 'changed';
        source.userMessageAnchors[0].text = 'source changed';
        expect(d.toolCallsByStep[0]).toEqual(['tool']);
        expect(d.aiSnippetsByStep[0]).toBe('snippet');
        expect(d.checkpointSummaries[0].fullText).toBe('checkpoint');
        expect(a.userMessageAnchors[0].text).toBe('anchor');
    });

    it('never freezes unexpected nested snippets owned by the caller', () => {
        const tracker = new GMTracker();
        const source = makeCall();
        const nested = { value: 'legacy' };
        source.aiSnippetsByStep = { 0: nested as unknown as string };
        seed(tracker, [source]);
        const copy = tracker.getAllConversationData('readonly')[0].calls[0];
        expect(Object.isFrozen(nested)).toBe(false);
        nested.value = 'changed';
        expect(copy.aiSnippetsByStep[0]).toEqual({ value: 'legacy' });
    });

    it('keeps the same wire data for every summary and strips calls on a persistence round trip', () => {
        const tracker = new GMTracker();
        const source = makeCall();
        source.toolCallsByStep = { 0: ['read'] };
        seed(tracker, [source, { ...source, stepIndices: [1] }]);
        for (const key of ['getUiSummary', 'getUiFullSummary', 'getDetailedSummary',
            'getFullSummary', 'getArchivalSummary'] as const) {
            const snapshot = tracker[key]('readonly')!;
            expect(JSON.stringify(snapshot)).toBe(JSON.stringify(tracker[key]()));
            const calls = snapshot.conversations[0].calls;
            expect(calls[0].toolCallsByStep).toBe(calls[1].toolCallsByStep);
        }
        const restored = GMTracker.restore(JSON.parse(JSON.stringify(tracker.serialize())));
        expect(restored.getUiSummary('readonly')).toBeNull();
        expect(restored.getFullSummary('readonly')?.conversations[0].calls).toEqual([]);
    });

    it('detects nested changes, ignores undefined properties and resets comparison state on every poll', async () => {
        const tracker = new GMTracker();
        const source = makeCall();
        source.toolCallsByStep = { 0: ['read'] };
        seed(tracker, [source, { ...source, stepIndices: [1] }]);
        const poll = () => tracker.fetchAll(ls, []);
        const first = await poll();
        const previous = tracker.getDetailedSummary()!;
        previous.conversations[0].calls[0].modelDisplayName = undefined;
        tracker.setDetailedSummary(previous);
        vi.setSystemTime(+noon + 1_000);
        expect((await poll()).fetchedAt).toBe(first.fetchedAt);
        const altered = tracker.getDetailedSummary()!;
        altered.conversations[0].calls[1].toolCallsByStep[0][0] = 'write';
        tracker.setDetailedSummary(altered);
        vi.setSystemTime(+noon + 2_000);
        expect((await poll()).fetchedAt).toBe(new Date().toISOString());
    });

    it('compares large shared checkpoints once per table without building a giant string', async () => {
        const tracker = new GMTracker();
        const text = 'x'.repeat(320 * 1024);
        const count = 2_048;
        let reads = 0;
        const makeRows = (fullText: string) => {
            const call = makeCall();
            call.checkpointSummaries = [{
                checkpointNumber: 1, stepIndex: 0, tokens: 1,
                get fullText() {
                    // A regressed implementation fails immediately, before a
                    // 640 MiB projection can approach the host string limit.
                    if (++reads > 16) { throw new Error('Repeated checkpoint expansion'); }
                    return fullText;
                },
            }];
            return Array.from({ length: count }, (_, i) => ({ ...call, stepIndices: [i] }));
        };
        seed(tracker, makeRows(text));
        const initial = await tracker.fetchAll(ls, []);
        vi.setSystemTime(+noon + 1_000);
        seed(tracker, makeRows(text));
        expect((await tracker.fetchAll(ls, [])).fetchedAt).toBe(initial.fetchedAt);
        vi.setSystemTime(+noon + 2_000);
        seed(tracker, makeRows(text + 'x'));
        expect((await tracker.fetchAll(ls, [])).fetchedAt).toBe(new Date().toISOString());
        expect(reads).toBeGreaterThan(0);
        expect(reads).toBeLessThanOrEqual(16);
    });

    it('rechecks day boundaries and in-place changes to missing, valid and invalid dates', () => {
        const tracker = new GMTracker();
        const undated = makeCall('');
        const old = makeCall(new Date(2026, 9, 20, 12).toISOString());
        const current = makeCall();
        seed(tracker, [undated, old, current]);
        const total = () => tracker.getUiSummary('readonly')!.totalCalls;
        expect(total()).toBe(1);
        old.createdAt = timestamp;
        expect(total()).toBe(3);
        vi.setSystemTime(new Date(2026, 9, 22, 12));
        expect(total()).toBe(0);
        current.createdAt = 'invalid';
        expect(total()).toBe(1);
        seed(tracker, [undated, old, undated]);
        expect(total()).toBe(2);
    });

    it('retains the comparison snapshot through model label changes and in-place edits', async () => {
        const prior = isShowModelShortId();
        try {
            setShowModelShortId(false);
            const tracker = new GMTracker();
            seed(tracker, [makeCall()]);
            const first = await tracker.fetchAll(ls, []);
            setShowModelShortId(true);
            const view = tracker.getDetailedSummary('readonly')!;
            expect(view.conversations[0].calls[0].modelDisplay)
                .toBe(normalizeModelDisplayName(first.conversations[0].calls[0].modelDisplay));
            setShowModelShortId(false);
            vi.setSystemTime(+noon + 1_000);
            const same = await tracker.fetchAll(ls, []);
            expect(same.fetchedAt).toBe(first.fetchedAt);
            tracker.getDetailedSummary('readonly');
            same.conversations[0].calls[0].promptSnippet = 'replacement';
            vi.setSystemTime(+noon + 2_000);
            expect((await tracker.fetchAll(ls, [])).fetchedAt).toBe(new Date().toISOString());
        } finally {
            setShowModelShortId(prior);
        }
    });

    it('notices late metadata on stepless calls even in the same millisecond', async () => {
        const tracker = new GMTracker();
        const call = makeCall(timestamp, 'late', []);
        seed(tracker, [call]);
        await tracker.fetchAll(ls, []);
        tracker.getDetailedSummary('readonly');
        const before = tracker.getDetailedSummary('readonly')!;
        expect(before.conversations[0].calls[0].latestStableMessageIndex).not.toBe(2);
        call.latestStableMessageIndex = 2;
        await tracker.fetchAll(ls, []);
        const after = tracker.getDetailedSummary('readonly')!;
        expect(after.fetchedAt).toBe(timestamp);
        expect(after.conversations[0].calls[0].latestStableMessageIndex).toBe(2);
        expect(before.conversations[0].calls[0].latestStableMessageIndex).not.toBe(2);
    });

    it('keeps sparse arrays sparse and mutable when a snapshot crosses the public boundary', () => {
        const tracker = new GMTracker();
        const call = makeCall();
        call.toolCallsByStep[5] = ['Read', 'Edit'];
        call.userMessageAnchors[3] = { stepIndex: 3, text: 'row' };
        call.aiSnippetsByStep[11] = '';
        seed(tracker, [call, { ...call }]);
        const [a, b] = tracker.getAllConversationData()[0].calls;
        expect(Object.keys(a.userMessageAnchors)).toEqual(['3']);
        expect(Object.keys(a.toolCallsByStep)).toEqual(['5']);
        expect(Object.keys(b.aiSnippetsByStep)).toEqual(['11']);
        a.toolCallsByStep[5].push('changed');
        a.userMessageAnchors[3].text = 'changed';
        expect(b.toolCallsByStep[5]).toEqual(['Read', 'Edit']);
        expect(b.userMessageAnchors[3].text).toBe('row');
        const sparse: string[] = [];
        sparse[3] = 'three';
        call.aiSnippetsByStep = sparse;
        call.toolCallsByStep = [];
        const [readonly] = tracker.getAllConversationData('readonly')[0].calls;
        expect(Array.isArray(readonly.aiSnippetsByStep)).toBe(true);
        expect(Object.keys(readonly.aiSnippetsByStep)).toEqual(['3']);
        expect(Array.isArray(readonly.toolCallsByStep)).toBe(false);
        expect(JSON.stringify(readonly)).toBe(JSON.stringify(tracker.getAllConversationData()[0].calls[0]));
        Reflect.deleteProperty(call, 'aiSnippetsByStep');
        expect(Object.hasOwn(tracker.getAllConversationData('readonly')[0].calls[0], 'aiSnippetsByStep')).toBe(false);
    });

    it('borrows exactly the UI call sequence for quota without dropping cross-account and previous-day evidence', () => {
        const tracker = new GMTracker();
        const rows = [
            makeCall(timestamp, 'baseline', [0]),
            makeCall(timestamp, 'archived', [1]),
            makeCall(new Date(2026, 9, 20, 12).toISOString(), 'old', [2]),
            makeCall(timestamp, 'other-account', [3]),
        ];
        rows[1].accountEmail = 'owner';
        rows[2].modelDisplay = rows[2].model;
        rows[3].accountEmail = 'other';
        seed(tracker, [makeCall('', 'first')], 'short');
        seed(tracker, rows, 'long');
        seed(tracker, [makeCall('', 'second')], 'equal');
        (tracker as unknown as { _callBaselines: Map<string, number> })._callBaselines.set('long', 1);
        tracker.setCurrentAccount('owner');
        tracker.baselineForQuotaReset('owner');
        const quota = tracker.getQuotaConversations()!;
        const order = (items: GMConversationData[]) => items.map(c => [c.cascadeId, c.calls.map(r => r.executionId)]);
        expect(quota.normalizeQuotaModels).toBe(true);
        expect(order(quota.conversations)).toEqual(order(tracker.getUiSummary()!.conversations));
        expect(order(quota.conversations)).toEqual([
            ['long', ['old', 'other-account']], ['short', ['first']], ['equal', ['second']],
        ]);
        expect(quota.conversations[0].calls[0]).toBe(rows[2]);
        expect(tracker.getArchivalSummary()!.conversations[0].calls[0].executionId).toBe('archived');
        expect(GMTracker.restore(tracker.serialize()).getQuotaConversations()).toBeNull();
    });

    it('preserves the UI tool and error bookkeeping on a quota-only observation', () => {
        const observe = (view: 'getUiSummary' | 'getQuotaConversations') => {
            const tracker = new GMTracker();
            const row = makeCall();
            row.accountEmail = 'account';
            row.hasError = true;
            row.errorMessage = 'UNAVAILABLE';
            row.toolCallsByStep = { 0: ['read'] };
            tracker.setCurrentAccount('account');
            seed(tracker, [row]);
            tracker[view]();
            return tracker.serialize();
        };
        expect(observe('getQuotaConversations')).toEqual(observe('getUiSummary'));
    });

    it.each([0, 64])('inherits only the unambiguous cached row or positional fallback (%i extra calls)', async extra => {
        const tracker = new GMTracker();
        const old = [
            makeCall(timestamp, 'multi', [1, 2]),
            makeCall(timestamp, 'multi', [3]),
            makeCall(timestamp, 'old', [4]),
            makeCall(timestamp, 'single', [5]),
            makeCall(timestamp, '', []),
            makeCall(timestamp, 'duplicate', [8]),
            makeCall(timestamp, 'duplicate', [8]),
            makeCall(timestamp, 'position', [11]),
        ];
        const fresh = [
            makeCall(timestamp, 'multi', [3, 7]),
            makeCall(timestamp, 'multi', [1, 3]),
            makeCall(timestamp, 'new', [4]),
            makeCall(timestamp, 'single', [6]),
            makeCall(timestamp, '', []),
            makeCall(timestamp, 'duplicate', [8]),
            makeCall(timestamp, 'duplicate', [8, 9]),
            makeCall(timestamp, '', [11]),
        ];
        for (let i = 0; i < extra; i++) {
            old.push(makeCall(timestamp, 'repeat', [20 + i]));
            fresh.push(makeCall(timestamp, 'repeat', [20 + i, 100 + i]));
        }
        old.forEach((call, i) => { call.systemPromptSnippet = 'source-' + i; });
        seed(tracker, old);
        await tracker.fetchAll(ls, [{
            cascadeId: 'one', title: 'one', stepCount: 200, manifestMember: true, status: 'CASCADE_RUN_STATUS_RUNNING',
        }], undefined, undefined, async () => fresh.map(({ stepIndices, executionId, model }) => ({
            executionId, stepIndices,
            chatModel: { model, usage: { inputTokens: 24 }, chatStartMetadata: { createdAt: timestamp } },
        })));
        const calls = tracker.getAllConversationData('readonly')[0].calls;
        expect(calls.slice(0, 8).map(call => call.systemPromptSnippet)).toEqual([
            'source-1', '', '', 'source-3', 'source-4', 'source-5', '', 'source-7',
        ]);
        expect(calls.slice(8).every((call, i) => call.systemPromptSnippet === 'source-' + (8 + i))).toBe(true);
    });

    it.each(['', 'shared'])('preserves date wildcard, instant and rewind semantics for executionId="%s"', id => {
        const tracker = new GMTracker();
        const row = (date: string) => makeCall(date, id, []);
        const calls = [row('2026-10-21T12:00:00Z')];
        seed(tracker, calls);
        const pending = () => tracker.getNewCallsSinceLastRecord();
        tracker.markLedgerEntriesRecorded(pending().entries);
        calls.push(row('2026-10-21T13:00:00+01:00'), row('invalid'), row('2026-10-21T12:00:01Z'));
        expect(pending().entries.map(e => e.callIndex)).toEqual([3]);
        const restored = GMTracker.restore(JSON.parse(JSON.stringify(tracker.serialize())));
        seed(restored, calls);
        expect(restored.getNewCallsSinceLastRecord().entries.map(e => e.callIndex)).toEqual([3]);
        calls[0] = { ...row(''), outputTokens: 2 };
        const rewound = pending();
        expect(rewound.revertedCascadeIds).toEqual(['one']);
        expect(rewound.entries.map(e => e.callIndex)).toEqual([0, 1, 2, 3]);
        tracker.markLedgerEntriesRecorded([rewound.entries[2]]);
        expect(pending().entries.map(e => e.callIndex)).toEqual([0]);
    });
});

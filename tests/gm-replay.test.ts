import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { maybeEnrichCallsFromTrajectory } from '../src/gm/parser';
import { normalizeGMSummary, sameGMSummaryContent } from '../src/gm/summary';
import { GMTracker } from '../src/gm/tracker';
import type { GMCallEntry, GMConversationData, GMSummary } from '../src/gm/types';
import { makeGMCall } from './helpers/factories';

const midday = new Date(2026, 10, 18, 12).getTime();
const iso = (delta = 0) => new Date(midday + delta).toISOString();

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(midday); });
afterEach(() => { vi.useRealTimers(); });

function fill(tracker: GMTracker, calls: GMCallEntry[], cascadeId = 'fixture') {
    const cache = (tracker as unknown as { _cache: Map<string, GMConversationData> })._cache;
    cache.set(cascadeId, {
        cascadeId, title: 'Fixture', totalSteps: calls.length, calls, coveredSteps: calls.length,
        coverageRate: 1, checkpointSummaries: [], systemContextItems: [], hydrated: true,
    });
}

function broadcast() {
    const rich = makeGMCall({
        toolCallsByStep: { 2: ['read'], 3: ['edit'] },
        aiSnippetsByStep: { 2: 'one', 3: 'two' },
        userMessageAnchors: [{ stepIndex: 1, text: 'question' }],
        checkpointSummaries: [{ stepIndex: 1, checkpointNumber: 1, tokens: 3, fullText: 'text' }],
        systemContextItems: [{ type: 'user_rules', stepIndex: 1, tokens: 2, label: 'rules', fullText: 'rules' }],
    });
    return maybeEnrichCallsFromTrajectory([makeGMCall(), makeGMCall({ stepIndices: [3] })], [rich]);
}

describe('GM replay snapshots', () => {
    it('shares detached frozen tables only inside one conversation of a read-only view', () => {
        const tracker = new GMTracker();
        const calls = broadcast();
        fill(tracker, calls);
        fill(tracker, calls, 'second');
        const view = tracker.getDetailedSummary('readonly')!;
        const [first, second] = view.conversations[0].calls;
        const next = tracker.getDetailedSummary('readonly')!.conversations[0].calls[0];
        for (const field of ['toolCallsByStep', 'aiSnippetsByStep', 'userMessageAnchors',
            'checkpointSummaries', 'systemContextItems'] as const) {
            expect(first[field]).toBe(second[field]);
            expect(first[field]).not.toBe(calls[0][field]);
            expect(first[field]).not.toBe(view.conversations[1].calls[0][field]);
            expect(first[field]).not.toBe(next[field]);
            expect(Object.isFrozen(first[field])).toBe(true);
        }
        expect(() => first.toolCallsByStep[2].push('write')).toThrow();
        expect(() => { first.checkpointSummaries[0].tokens++; }).toThrow();
        expect(() => { first.systemContextItems[0].label = 'edit'; }).toThrow();
        expect(() => { first.userMessageAnchors[0].text = 'edit'; }).toThrow();
        first.stepIndices.push(99);
        first.completionConfig!.maxTokens = 1;
        first.tokenBreakdownGroups[0].tokens = 0;
        view.toolCallCountsByConv!.fixture.read = 9;
        Object.values(view.modelBreakdown)[0].promptSectionTitles.length = 0;
        const fresh = tracker.getDetailedSummary('readonly')!;
        expect(fresh.toolCallCountsByConv!.fixture.read).toBe(1);
        expect(Object.values(fresh.modelBreakdown)[0].promptSectionTitles).toEqual(calls[0].promptSectionTitles);
        expect(fresh.conversations[0].calls[0]).toStrictEqual(calls[0]);
        expect(tracker.getAllConversationData('readonly', new Set(['second'])).map(c => c.cascadeId)).toEqual(['second']);
        expect(tracker.getAllConversationData('readonly', new Set())).toEqual([]);
        expect(tracker.serialize().summary.conversations.every(c => !c.calls.length)).toBe(true);
    });

    it('keeps ordinary reads mutable and independent, including sparse legacy snippets', () => {
        const tracker = new GMTracker();
        const sparse: string[] = [];
        sparse[4] = 'old';
        const call = makeGMCall({ aiSnippetsByStep: sparse, toolCallsByStep: { 4: ['read'] } });
        fill(tracker, [call, call]);
        const snapshot = tracker.getUiSummary('readonly')!;
        const standard = tracker.getUiSummary()!;
        expect(JSON.stringify(snapshot)).toBe(JSON.stringify(standard));
        expect(Object.keys(snapshot.conversations[0].calls[0].aiSnippetsByStep)).toEqual(['4']);
        const [a, b] = standard.conversations[0].calls;
        a.aiSnippetsByStep[4] = 'changed';
        a.toolCallsByStep[4].push('added');
        expect(b.aiSnippetsByStep[4]).toBe('old');
        expect(b.toolCallsByStep[4]).toEqual(['read']);
        call.toolCallsByStep[4][0] = 'late';
        expect(snapshot.conversations[0].calls[0].toolCallsByStep[4]).toEqual(['read']);
        expect(tracker.getUiFullSummary('readonly')!.conversations[0].calls[0].toolCallsByStep[4]).toEqual(['late']);
    });

    it('selects the first richest table, preserves ties and recounts after mutation', () => {
        const a = makeGMCall({ toolCallsByStep: { 1: ['first'] } });
        const b = makeGMCall({ toolCallsByStep: { 1: ['tie'] } });
        const c = Object.freeze(makeGMCall({ executionId: 'unmatched' }));
        const enrich = () => maybeEnrichCallsFromTrajectory([a, b, c], [makeGMCall({ executionId: 'other' })]);
        expect(enrich().map(row => row.toolCallsByStep[1])).toEqual([['first'], ['tie'], ['first']]);
        b.toolCallsByStep[2] = ['new'];
        expect(enrich().every(row => row.toolCallsByStep === b.toolCallsByStep)).toBe(true);
        expect(c.toolCallsByStep).toEqual({});
    });

    it('agrees with normalized JSON for shared, split and changed tables across comparisons', () => {
        const tracker = new GMTracker();
        fill(tracker, broadcast());
        const original = tracker.getDetailedSummary('readonly')!;
        const other = structuredClone(original);
        const reference = (summary: GMSummary) => JSON.stringify({ ...normalizeGMSummary(summary), fetchedAt: '' });
        const compare = () => expect(sameGMSummaryContent(original, other)).toBe(reference(original) === reference(other));
        other.fetchedAt = 'ignored';
        other.conversations[0].calls[0].executionModel = undefined;
        compare();
        const [a, b] = other.conversations[0].calls;
        b.toolCallsByStep = structuredClone(a.toolCallsByStep);
        compare();
        b.toolCallsByStep[2][0] = 'same size change';
        compare();
        b.toolCallsByStep[2][0] = 'read';
        a.aiSnippetsByStep[3] = 'new';
        compare();
        a.aiSnippetsByStep[3] = 'two';
        b.completionConfig!.temperature = 0;
        compare();
        b.completionConfig!.temperature = 1;
        compare();
        other.conversations[0].title = 'renamed';
        compare();
    });

    it('checks shared table content once per pair, even with hundreds of calls', () => {
        const tracker = new GMTracker();
        fill(tracker, Array.from({ length: 256 }, () => makeGMCall()));
        const left = tracker.getDetailedSummary()!;
        const right = structuredClone(left);
        let visits = 0;
        const table = new Proxy({ 2: ['read'] }, {
            ownKeys(target) { visits++; return Reflect.ownKeys(target); },
        });
        const copy = { 2: ['read'] };
        for (const row of left.conversations[0].calls) { row.toolCallsByStep = table; }
        for (const row of right.conversations[0].calls) { row.toolCallsByStep = copy; }
        expect(sameGMSummaryContent(left, right)).toBe(true);
        expect(visits).toBe(1);
        copy[2][0] = 'edit';
        expect(sameGMSummaryContent(left, right)).toBe(false);
    });

    it('rechecks in-place timestamp repairs, suffix bounds and midnight on every read', () => {
        const tracker = new GMTracker();
        const last = makeGMCall({ createdAt: iso(-86_400_000) });
        fill(tracker, [makeGMCall({ createdAt: '' }), last]);
        const count = () => tracker.getUiSummary('readonly')!.totalCalls;
        expect(count()).toBe(0);
        last.createdAt = iso();
        expect(count()).toBe(2);
        vi.setSystemTime(midday + 86_400_000);
        expect(count()).toBe(0);
        last.createdAt = '2026-11-31T10:00:00Z';
        expect(count()).toBe(2);
    });
});

describe('GM retry acknowledgements', () => {
    it.each(['', 'workflow'])('preserves instant and unknown-time matches across restore for "%s"', executionId => {
        const row = (createdAt: string) => makeGMCall({ executionId, stepIndices: [], createdAt });
        const tracker = new GMTracker();
        const calls = [row(iso()), row(iso(1000))];
        fill(tracker, calls);
        tracker.markLedgerEntriesRecorded(tracker.getNewCallsSinceLastRecord().entries);
        const restored = GMTracker.restore(tracker.serialize());
        fill(restored, [...calls, row(iso().replace('Z', '+00:00')), row(iso(1000)), row(''), row(iso(2000))]);
        expect(restored.getNewCallsSinceLastRecord().entries.map(e => e.callIndex)).toEqual([5]);

        const unknown = new GMTracker();
        const missing = row('invalid');
        fill(unknown, [missing]);
        unknown.markLedgerEntriesRecorded(unknown.getNewCallsSinceLastRecord().entries);
        fill(unknown, [missing, row(iso()), row(iso(1000))]);
        expect(unknown.getNewCallsSinceLastRecord().entries).toEqual([]);
    });

    it('keeps retryable gaps open and discards stale acknowledgements on branch replacement', () => {
        const tracker = new GMTracker();
        const calls = [0, 1, 2].map(i => makeGMCall({ executionId: 'turn', stepIndices: [i] }));
        fill(tracker, calls);
        tracker.markLedgerEntriesRecorded(tracker.getNewCallsSinceLastRecord().entries, ['added', 'retryable', 'duplicate']);
        const saved = tracker.serialize();
        expect(saved.ledgerPositions?.fixture).toBe(1);
        const restored = GMTracker.restore(saved);
        fill(restored, calls);
        const pending = restored.getNewCallsSinceLastRecord().entries;
        expect(pending.map(e => e.callIndex)).toEqual([1]);
        restored.markLedgerEntriesRecorded(pending);
        expect(restored.serialize().ledgerPositions?.fixture).toBe(3);
        fill(restored, [calls[0], makeGMCall({ executionId: 'replacement' }), calls[2]]);
        const rewind = restored.getNewCallsSinceLastRecord();
        expect(rewind.revertedCascadeIds).toEqual(['fixture']);
        expect(rewind.entries.map(e => e.callIndex)).toEqual([1, 2]);
    });
});

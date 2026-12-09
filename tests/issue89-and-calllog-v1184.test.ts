import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
    workspace: {
        getConfiguration: () => ({
            get: <T>(_key: string, defaultValue: T): T => defaultValue,
        }),
    },
    Uri: {
        parse: (raw: string) => ({
            scheme: raw.startsWith('file://') ? 'file' : 'untitled',
            fsPath: raw.replace(/^file:\/\//, ''),
            toString: () => raw,
        }),
    },
}));

import {
    CATALOG_ONLY_MODEL_SPECS,
    expandKnownQuotaPoolModelIds,
    getCatalogModelSpec,
    getContextLimit,
    getModelDisplayName,
    getModelSpecs,
    getQuotaPoolKey,
    guessContextLimitSpec,
    localizePickerEffortLabel,
    normalizeModelDisplayName,
    resolveModelContextLimits,
    resolveModelId,
    updateModelSpec,
} from '../src/models';
import {
    GMTracker,
    computeGMCallFingerprint,
    computeSuffixMinValidTimestamps,
    extractValidStepAnchor,
    ledgerDedupKey,
    type GMCallEntry,
    type GMConversationData,
    type GMSummary,
    type GMTrackerState,
} from '../src/gm/tracker';
import {
    DailyLedger,
    aggregateWorkspaceLeaderboard,
    collapseLegacyExecRecordedCalls,
    isLegacyExecOnlyDedupId,
    legacyRecordedCallMatchesIncoming,
    normalizeWorkspaceKey,
    parseExecDedupIdentity,
    pruneCollapsedLegacyRecordedCallIds,
    toLocalDateKey,
    type DailyLedgerState,
    type LedgerRecordedCall,
} from '../src/daily-ledger';
import {
    mergeLateCallsIntoCycle,
    type DailyCycleEntry,
    type DailyMergedLateCall,
} from '../src/daily-store';
import {
    CliUsageScanner,
    decodeCliGenMetadataBlob,
} from '../src/cli-usage-scanner';
import { computeCallTelemetry } from '../src/telemetry-metrics';
import {
    formatDateTimeParts,
    formatFullDateMinute,
    formatFullDateTime,
} from '../src/webview-helpers';
import {
    buildGMDataTabContent,
    getGMDataTabStyles,
} from '../src/activity-panel';
import { buildChatHistoryTabContent } from '../src/webview-chat-history-tab';
import { getEditorialStyles } from '../src/webview-editorial-styles';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';

// ─── Protobuf wire helpers for CLI SQLite gen_metadata blobs ────────────────

function encodeVarint(n: number): number[] {
    const out: number[] = [];
    let v = BigInt(Math.max(0, Math.floor(n)));
    while (v >= 0x80n) {
        out.push(Number((v & 0x7fn) | 0x80n));
        v >>= 7n;
    }
    out.push(Number(v));
    return out;
}

function encodeTag(fieldNo: number, wireType: number): number[] {
    return encodeVarint((fieldNo << 3) | wireType);
}

function encodeString(fieldNo: number, str: string): number[] {
    const bytes = Array.from(Buffer.from(str, 'utf8'));
    return [...encodeTag(fieldNo, 2), ...encodeVarint(bytes.length), ...bytes];
}

function encodeSubmessage(fieldNo: number, inner: number[]): number[] {
    return [...encodeTag(fieldNo, 2), ...encodeVarint(inner.length), ...inner];
}

function encodePackedSteps(fieldNo: number, steps: number[]): number[] {
    const packed: number[] = [];
    for (const s of steps) {
        packed.push(...encodeVarint(s));
    }
    return encodeSubmessage(fieldNo, packed);
}

function buildGenMetadataBlob(opts: {
    executionId: string;
    stepIndices: number[];
    inputTokens: number;
    outputTokens: number;
    thinkingTokens?: number;
    cacheReadTokens?: number;
    responseModel?: string;
    modelDisplayName?: string;
    createdAtSec: number;
}): Uint8Array {
    const usage = [
        ...encodeTag(2, 0), ...encodeVarint(opts.inputTokens),
        ...encodeTag(3, 0), ...encodeVarint(opts.outputTokens),
        ...encodeTag(5, 0), ...encodeVarint(opts.cacheReadTokens ?? 0),
        ...encodeTag(9, 0), ...encodeVarint(opts.thinkingTokens ?? 0),
    ];
    const ts = [...encodeTag(1, 0), ...encodeVarint(opts.createdAtSec)];
    const csm = encodeSubmessage(4, ts);
    const cm = [
        ...encodeSubmessage(4, usage),
        ...encodeString(6, opts.responseModel ?? 'gemini-4-neon-high'),
        ...encodeSubmessage(9, csm),
        ...encodeString(13, opts.modelDisplayName ?? 'Gemini 4 Neon (High)'),
    ];
    const root = [
        ...encodeSubmessage(1, cm),
        ...(opts.stepIndices.length > 0 ? encodePackedSteps(2, opts.stepIndices) : []),
        ...encodeString(4, opts.executionId),
    ];
    return new Uint8Array(root);
}

function makeCall(overrides: Partial<GMCallEntry> = {}): GMCallEntry {
    return {
        stepIndices: overrides.stepIndices ?? [1],
        executionId: overrides.executionId !== undefined ? overrides.executionId : 'exec-default',
        model: overrides.model ?? 'MODEL_PLACEHOLDER_M532',
        modelDisplay: overrides.modelDisplay ?? 'Gemini 4 Neon (High)',
        responseModel: overrides.responseModel ?? 'gemini-4-neon-high',
        modelAccuracy: 'exact',
        inputTokens: overrides.inputTokens ?? 2_000,
        outputTokens: overrides.outputTokens ?? 400,
        thinkingTokens: overrides.thinkingTokens ?? 100,
        responseTokens: overrides.responseTokens ?? 300,
        cacheReadTokens: overrides.cacheReadTokens ?? 20_000,
        cacheCreationTokens: overrides.cacheCreationTokens ?? 0,
        apiProvider: overrides.apiProvider ?? 'API_PROVIDER_GOOGLE_GEMINI',
        ttftSeconds: overrides.ttftSeconds ?? 0.9,
        streamingSeconds: overrides.streamingSeconds ?? 2.0,
        credits: overrides.credits ?? 0,
        creditType: '',
        hasError: overrides.hasError ?? false,
        errorMessage: overrides.errorMessage ?? '',
        contextTokensUsed: overrides.contextTokensUsed ?? 22_000,
        completionConfig: null,
        systemPromptSnippet: '',
        toolCount: 0,
        toolNames: [],
        promptSectionTitles: [],
        promptSnippet: '',
        promptSource: 'none',
        messagePromptCount: 0,
        messageMetadataKeys: [],
        responseHeaderKeys: [],
        userMessageAnchors: [],
        aiSnippetsByStep: {},
        retries: overrides.retries ?? 0,
        stopReason: overrides.stopReason ?? 'STOP_REASON_END_TURN',
        retryTokensIn: 0,
        retryTokensOut: 0,
        retryCredits: 0,
        retryErrors: [],
        timeSinceLastInvocation: 0,
        tokenBreakdownGroups: [],
        createdAt: overrides.createdAt !== undefined ? overrides.createdAt : '2026-12-04T09:15:30.000Z',
        latestStableMessageIndex: 0,
        startStepIndex: overrides.startStepIndex ?? 0,
        checkpointIndex: 0,
        checkpointSummaries: [],
        systemContextItems: [],
        accountEmail: overrides.accountEmail ?? 'user@example.com',
        toolCallsByStep: overrides.toolCallsByStep ?? {},
        toolCallCounts: {},
        contextWindowCapacity: overrides.contextWindowCapacity ?? 512_000,
        isRetry: false,
        retryOf: '',
        ttft: 900,
        streamDuration: 2000,
        toolCalls: [],
    } as GMCallEntry;
}

function makeConversation(cascadeId: string, calls: GMCallEntry[], title = 'Swarm Session'): GMConversationData {
    return {
        cascadeId,
        title,
        totalSteps: Math.max(calls.length * 3, 10),
        calls,
        lifetimeCalls: calls.length,
        coveredSteps: calls.reduce((sum, c) => sum + c.stepIndices.length, 0),
        coverageRate: 0.8,
        checkpointSummaries: [],
        systemContextItems: [],
    };
}

function makeMockGlobalState(lang: 'en' | 'zh' | 'both' = 'en') {
    const store = new Map<string, unknown>([['language', lang]]);
    return {
        get: <T>(key: string, fallback?: T): T => (store.has(key) ? (store.get(key) as T) : (fallback as T)),
        update: async (key: string, val: unknown) => { store.set(key, val); },
    };
}

describe('[v1.18.4] Issue #89 Multi-Step Deduplication, Upgrade Migration, Model Registry & Full Timestamps', () => {
    const originalSpecs = new Map(getModelSpecs().map(s => [s.placeholderId, { ...s }]));
    const savedLang = getLanguage();
    const tmpDirs: string[] = [];

    beforeEach(() => {
        vi.useRealTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        setLanguageInMemory(savedLang);
        while (tmpDirs.length > 0) {
            fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
        }
        expect(getModelSpecs().length).toBeGreaterThanOrEqual(originalSpecs.size);
    });

    describe('1. Issue #89 Multi-Step Tool-Use Fingerprinting & Streaming Stability', () => {
        it('records all 7 sequential LLM calls sharing one executionId in a multi-step tool-use turn', () => {
            vi.useFakeTimers();
            const now = new Date(2026, 11, 4, 14, 0, 0);
            vi.setSystemTime(now);
            const dateKey = toLocalDateKey(now);

            const sharedExecId = 'b9e769b6-1356-4d00-afbd-6cd6e9192603';
            const stepGroups = [[6], [9, 10], [11], [13, 14, 15], [16], [25], [32]];
            const calls = stepGroups.map((steps, idx) => makeCall({
                executionId: sharedExecId,
                stepIndices: steps,
                inputTokens: 10_000 + idx * 5_000,
                outputTokens: 500 + idx * 100,
                thinkingTokens: 100,
                cacheReadTokens: 80_000 + idx * 10_000,
                createdAt: new Date(now.getTime() - (10 - idx) * 15_000).toISOString(),
            }));

            const tracker = new GMTracker();
            tracker.setCurrentAccount('user@example.com');
            ((tracker as any)._cache as Map<string, GMConversationData>).set(
                '2ba35998-feed-4b00-9000-000000000001',
                makeConversation('2ba35998-feed-4b00-9000-000000000001', calls),
            );

            const ledger = new DailyLedger(dateKey, 'app');
            const batch = tracker.getNewCallsSinceLastRecord();
            expect(batch.entries).toHaveLength(7);
            expect(new Set(batch.entries.map(e => e.dedupKey)).size).toBe(7);
            expect(batch.entries[0].dedupKey).toContain(encodeURIComponent(`exec:${sharedExecId}|step:6`));
            expect(batch.entries[3].dedupKey).toContain(encodeURIComponent(`exec:${sharedExecId}|step:13`));

            const res = ledger.recordCallsDetailed(batch.entries, 'app');
            expect(res.added).toBe(7);
            expect(res.statuses).toEqual(Array(7).fill('added'));
            tracker.markLedgerEntriesRecorded(batch.entries, res.statuses);

            // Subsequent poll produces 0 duplicates
            expect(tracker.getNewCallsSinceLastRecord().entries).toHaveLength(0);

            const totals = ledger.getTodayDetailedTotals();
            expect(totals.totalCalls).toBe(7);
            expect(totals.totalInputTokens).toBe(calls.reduce((s, c) => s + c.inputTokens, 0));
            expect(totals.totalOutputTokens).toBe(calls.reduce((s, c) => s + c.outputTokens, 0));
            expect(totals.totalCacheRead).toBe(calls.reduce((s, c) => s + c.cacheReadTokens, 0));

            // Telemetry uniqueCallKey also distinguishes every step within the shared executionId
            const uniqueTelemetryKeys = new Set(calls.map(c => computeCallTelemetry(c).uniqueCallKey));
            expect(uniqueTelemetryKeys.size).toBe(7);
        });

        it('keeps computeGMCallFingerprint invariant when parallel tool steps append during streaming', () => {
            expect(extractValidStepAnchor([8, 9, 10])).toBe(8);
            expect(extractValidStepAnchor([-1, NaN, 12, 15])).toBe(12);
            expect(extractValidStepAnchor([])).toBeNull();

            const initial = makeCall({ executionId: 'stream-exec-1', stepIndices: [12], outputTokens: 50 });
            const grown = makeCall({ executionId: 'stream-exec-1', stepIndices: [12, 13, 14, 15], outputTokens: 420 });
            expect(computeGMCallFingerprint(initial)).toBe('exec:stream-exec-1|step:12');
            expect(computeGMCallFingerprint(grown)).toBe('exec:stream-exec-1|step:12');
        });

        it('distinguishes multi-step calls with empty createdAt and identical startStepIndex (e4246671) and bridges later timestamp enrichment', () => {
            vi.useFakeTimers();
            const now = new Date(2026, 11, 4, 15, 0, 0);
            vi.setSystemTime(now);
            const dateKey = toLocalDateKey(now);

            const callA = makeCall({
                executionId: 'e424-shared',
                stepIndices: [358, 359],
                startStepIndex: 221,
                createdAt: '',
                inputTokens: 15_000,
                outputTokens: 300,
            });
            const callB = makeCall({
                executionId: 'e424-shared',
                stepIndices: [360],
                startStepIndex: 221,
                createdAt: '',
                inputTokens: 18_500,
                outputTokens: 450,
            });

            const tracker = new GMTracker();
            tracker.setCurrentAccount('user@example.com');
            const conv = makeConversation('e4246671-conv', [callA, callB]);
            ((tracker as any)._cache as Map<string, GMConversationData>).set('e4246671-conv', conv);

            const ledger = new DailyLedger(dateKey, 'ide');
            const batch1 = tracker.getNewCallsSinceLastRecord();
            expect(batch1.entries).toHaveLength(2);
            const res1 = ledger.recordCallsDetailed(batch1.entries, 'ide');
            expect(res1.added).toBe(2);
            tracker.markLedgerEntriesRecorded(batch1.entries, res1.statuses);

            // Enrich missing createdAt on next trajectory step fetch -> zero duplicate emission, clean reconciliation
            conv.calls[0] = { ...callA, createdAt: new Date(now.getTime() - 20_000).toISOString() };
            conv.calls[1] = { ...callB, createdAt: new Date(now.getTime() - 10_000).toISOString() };
            const batch2 = tracker.getNewCallsSinceLastRecord();
            expect(batch2.entries).toHaveLength(0);
            expect(batch2.revertedCascadeIds).toEqual([]);

            const reconciled = ledger.reconcileRecordedCalls(tracker.getLedgerReconciliationEntries());
            expect(reconciled).toBe(2);
            expect(ledger.getTodayDetailedTotals().totalCalls).toBe(2);

            // Also verify nostep fallback (`stepIndices: []`) bridges empty-to-valid createdAt
            const noStepUndated = makeCall({ executionId: 'nostep-exec', stepIndices: [], createdAt: '', inputTokens: 900, outputTokens: 90 });
            const noStepDated = { ...noStepUndated, createdAt: new Date(now.getTime() - 5_000).toISOString() };
            const noStepConv = makeConversation('nostep-conv', [noStepUndated]);
            ((tracker as any)._cache as Map<string, GMConversationData>).set('nostep-conv', noStepConv);
            const nsBatch1 = tracker.getNewCallsSinceLastRecord();
            expect(nsBatch1.entries).toHaveLength(1);
            const nsRes = ledger.recordCallsDetailed(nsBatch1.entries, 'ide');
            expect(nsRes.added).toBe(1);
            tracker.markLedgerEntriesRecorded(nsBatch1.entries, nsRes.statuses);

            noStepConv.calls[0] = noStepDated;
            expect(tracker.getNewCallsSinceLastRecord().entries).toHaveLength(0);
            expect(ledger.reconcileRecordedCalls(tracker.getLedgerReconciliationEntries())).toBe(1);
            expect(ledger.getTodayDetailedTotals().totalCalls).toBe(3);
        });

        it('defers trailing zero-usage in-flight stubs while CASCADE_RUN_STATUS_RUNNING and records once populated', () => {
            vi.useFakeTimers();
            const now = new Date(2026, 11, 4, 16, 0, 0);
            vi.setSystemTime(now);

            const completedStep1 = makeCall({
                executionId: 'inflight-exec',
                stepIndices: [2],
                inputTokens: 4_000,
                outputTokens: 250,
                createdAt: new Date(now.getTime() - 5_000).toISOString(),
            });
            const zeroUsageStubStep2 = makeCall({
                executionId: 'inflight-exec',
                stepIndices: [5],
                inputTokens: 0,
                outputTokens: 0,
                thinkingTokens: 0,
                responseTokens: 0,
                cacheReadTokens: 0,
                cacheCreationTokens: 0,
                credits: 0,
                ttftSeconds: 0,
                streamingSeconds: 0,
                createdAt: new Date(now.getTime() - 1_000).toISOString(),
            });

            const tracker = new GMTracker();
            tracker.setCurrentAccount('user@example.com');
            const conv = makeConversation('conv-running', [completedStep1, zeroUsageStubStep2]);
            ((tracker as any)._cache as Map<string, GMConversationData>).set('conv-running', conv);
            ((tracker as any)._lastRunningStatus as Map<string, boolean>).set('conv-running', true);

            const ledger = new DailyLedger(toLocalDateKey(now), 'app');
            const poll1 = tracker.getNewCallsSinceLastRecord();
            expect(poll1.entries).toHaveLength(1);
            expect(poll1.entries[0].callIndex).toBe(0);
            const res1 = ledger.recordCallsDetailed(poll1.entries, 'app');
            tracker.markLedgerEntriesRecorded(poll1.entries, res1.statuses);
            expect(ledger.getTodayDetailedTotals().totalCalls).toBe(1);

            // Next poll: step 2 finishes streaming with real token usage
            conv.calls[1] = { ...zeroUsageStubStep2, inputTokens: 6_200, outputTokens: 380, streamingSeconds: 1.5 };
            ((tracker as any)._lastRunningStatus as Map<string, boolean>).set('conv-running', false);

            const poll2 = tracker.getNewCallsSinceLastRecord();
            expect(poll2.entries).toHaveLength(1);
            expect(poll2.entries[0].callIndex).toBe(1);
            const res2 = ledger.recordCallsDetailed(poll2.entries, 'app');
            tracker.markLedgerEntriesRecorded(poll2.entries, res2.statuses);

            expect(ledger.getTodayDetailedTotals().totalCalls).toBe(2);
            expect(ledger.getTodayDetailedTotals().totalInputTokens).toBe(4_000 + 6_200);
        });

        it('bounds undated calls (createdAt === "") by suffix minimum valid timestamp so week-old undated calls never leak into today', () => {
            vi.useFakeTimers();
            const now = new Date(2026, 11, 4, 16, 30, 0);
            vi.setSystemTime(now);

            const ancientUndated = makeCall({
                executionId: 'old-undated-1',
                stepIndices: [6],
                createdAt: '',
                inputTokens: 99_000,
            });
            const ancientDated = makeCall({
                executionId: 'old-dated-2',
                stepIndices: [9],
                createdAt: '2026-11-26T22:55:27.000Z', // 8 days old (>48h)
                inputTokens: 50_000,
            });
            const todayUndated = makeCall({
                executionId: 'today-undated-3',
                stepIndices: [15],
                createdAt: '',
                inputTokens: 3_500,
            });

            const suffix = computeSuffixMinValidTimestamps([ancientUndated, ancientDated, todayUndated]);
            expect(suffix[0]).toBe(Date.parse('2026-11-26T22:55:27.000Z'));
            expect(suffix[1]).toBe(Date.parse('2026-11-26T22:55:27.000Z'));
            expect(suffix[2]).toBe(Infinity);

            const tracker = new GMTracker();
            tracker.setCurrentAccount('user@example.com');
            ((tracker as any)._cache as Map<string, GMConversationData>).set(
                '0323401e-conv',
                makeConversation('0323401e-conv', [ancientUndated, ancientDated, todayUndated]),
            );

            // Neither ancientUndated nor ancientDated may enter today's ledger OR today's UI modelBreakdown
            const extracted = tracker.getNewCallsSinceLastRecord();
            expect(extracted.entries.map(e => e.call.executionId)).toEqual(['today-undated-3']);

            const uiSummary = tracker.getUiSummary()!;
            expect(uiSummary.totalCalls).toBe(1);
            expect(uiSummary.totalInputTokens).toBe(3_500);
        });
    });

    describe('2. v1.18.3 -> v1.18.4 Upgrade Migration (Zero Call #1 Double-Counting + Full Recovery)', () => {
        it('migrates persisted v1.18.3 state-v1.json (including buried _ledgerPositions slots like 631f7705) without false rewind or Call #1 double-counting', () => {
            vi.useFakeTimers();
            const now = new Date(2026, 11, 4, 17, 0, 0);
            vi.setSystemTime(now);
            const dateKey = toLocalDateKey(now);
            const mkIso = (secAgo: number) => new Date(now.getTime() - secAgo * 1000).toISOString();

            // Conversation 1 (631f7705 pattern): 2 multi-step turns (3 calls each = 6 calls).
            // Under v1.18.3:
            //   - Turn 1 (`20e0`): Call #1 recorded, Calls #2 & #3 dropped as 'duplicate' -> ledgerPositions advanced to 3!
            //   - Turn 2 (`5f34`): Call #4 recorded, Calls #5 & #6 arrived right after -> ledgerPositions = 4, aligned = ["exec:20e0", "exec:20e0", "exec:20e0", "exec:5f34"]!
            const c1Calls = [
                makeCall({ executionId: '20e0', stepIndices: [6], inputTokens: 1_000, outputTokens: 100, createdAt: mkIso(300) }),
                makeCall({ executionId: '20e0', stepIndices: [9], inputTokens: 2_000, outputTokens: 200, createdAt: mkIso(280) }),
                makeCall({ executionId: '20e0', stepIndices: [13], inputTokens: 3_000, outputTokens: 300, createdAt: mkIso(260) }),
                makeCall({ executionId: '5f34', stepIndices: [16], inputTokens: 4_000, outputTokens: 400, createdAt: mkIso(200) }),
                makeCall({ executionId: '5f34', stepIndices: [18], inputTokens: 5_000, outputTokens: 500, createdAt: mkIso(180) }),
                makeCall({ executionId: '5f34', stepIndices: [20], inputTokens: 6_000, outputTokens: 600, createdAt: mkIso(160) }),
            ];

            // Conversation 2: has pre-baseline calls (indices 0..1 from yesterday's reset) + 2 multi-step calls today
            const c2Calls = [
                makeCall({ executionId: 'pre-base', stepIndices: [1], inputTokens: 50_000, outputTokens: 1_000, createdAt: mkIso(90_000) }),
                makeCall({ executionId: 'pre-base', stepIndices: [3], inputTokens: 60_000, outputTokens: 1_000, createdAt: mkIso(89_900) }),
                makeCall({ executionId: 'today-turn', stepIndices: [10], inputTokens: 7_000, outputTokens: 700, createdAt: mkIso(120) }),
                makeCall({ executionId: 'today-turn', stepIndices: [14], inputTokens: 8_000, outputTokens: 800, createdAt: mkIso(100) }),
            ];

            // Build authentic v1.18.3 persisted DailyLedgerState (only Call #1 of each executionId was recorded!)
            const v1183Ledger = new DailyLedger(dateKey, 'app');
            expect(v1183Ledger.recordCalls([
                { call: c1Calls[0], dedupKey: `conv-631f|${encodeURIComponent('exec:20e0')}`, cascadeId: 'conv-631f' },
                { call: c1Calls[3], dedupKey: `conv-631f|${encodeURIComponent('exec:5f34')}`, cascadeId: 'conv-631f' },
                { call: c2Calls[2], dedupKey: `conv-base|${encodeURIComponent('exec:today-turn')}`, cascadeId: 'conv-base' },
            ], 'app')).toBe(3);
            const persistedLedgerState: DailyLedgerState = v1183Ledger.serialize();
            expect(v1183Ledger.getTodayDetailedTotals().totalCalls).toBe(3);
            expect(v1183Ledger.getTodayDetailedTotals().totalInputTokens).toBe(1_000 + 4_000 + 7_000);

            // Build authentic v1.18.3 persisted GMTrackerState
            const emptySlimSummary: GMSummary = {
                conversations: [
                    { ...makeConversation('conv-631f', []), lifetimeCalls: 6 },
                    { ...makeConversation('conv-base', []), lifetimeCalls: 4 },
                ],
                totalCalls: 3,
                totalStepsCovered: 3,
                totalCredits: 0,
                totalInputTokens: 12_000,
                totalOutputTokens: 1_200,
                totalCacheRead: 60_000,
                totalCacheCreation: 0,
                totalThinkingTokens: 300,
                contextGrowth: [],
                modelBreakdown: {},
                fetchedAt: mkIso(90),
                latestTokenBreakdown: [],
                stopReasonCounts: {},
                totalRetryTokens: 0,
                totalRetryCredits: 0,
                totalRetryCount: 0,
                retryErrorCodes: {},
                recentErrors: [],
            };
            const v1183TrackerState: GMTrackerState = {
                version: 1,
                summary: emptySlimSummary,
                baselines: { 'conv-631f': 25, 'conv-base': 20 },
                callBaselines: { 'conv-631f': 0, 'conv-base': 2 },
                currentAccountEmail: 'user@example.com',
                callAccountMap: {
                    'exec:20e0': 'user@example.com',
                    'exec:5f34': 'user@example.com',
                    'exec:today-turn': 'user@example.com',
                },
                ledgerPositions: { 'conv-631f': 4, 'conv-base': 4 },
                ledgerCallIdentities: {
                    'conv-631f': ['exec:20e0', 'exec:20e0', 'exec:20e0', 'exec:5f34'],
                    'conv-base': ['exec:pre-base', 'exec:pre-base', 'exec:today-turn', 'exec:today-turn'],
                },
            };

            // Upgrade to v1.18.4: restore both GMTracker and DailyLedger, then hydrate live calls
            const tracker = GMTracker.restore(v1183TrackerState);
            const ledger = DailyLedger.restore(persistedLedgerState);

            const cache = (tracker as any)._cache as Map<string, GMConversationData>;
            cache.set('conv-631f', makeConversation('conv-631f', c1Calls));
            cache.set('conv-base', makeConversation('conv-base', c2Calls));

            const delta = tracker.getNewCallsSinceLastRecord();
            // ZERO false rewind! Pre-baseline calls [0, 1] in conv-base untouched!
            expect(delta.revertedCascadeIds).toEqual([]);
            expect(((tracker as any)._callBaselines as Map<string, number>).get('conv-base')).toBe(2);

            // Exactly the 5 previously dropped calls (#2, #3 of 20e0; #2, #3 of 5f34; #2 of today-turn) are emitted!
            expect(delta.entries).toHaveLength(5);
            const res = ledger.recordCallsDetailed(delta.entries, 'app');
            expect(res.added).toBe(5);
            tracker.markLedgerEntriesRecorded(delta.entries, res.statuses);

            // Total calls = 3 (from v1.18.3) + 5 (recovered) = 8 exact calls (6 from conv-631f + 2 post-baseline from conv-base)
            const upgradedTotals = ledger.getTodayDetailedTotals();
            expect(upgradedTotals.totalCalls).toBe(8);
            expect(upgradedTotals.totalInputTokens).toBe(
                1_000 + 2_000 + 3_000 + 4_000 + 5_000 + 6_000 + 7_000 + 8_000,
            );
            expect(tracker.getNewCallsSinceLastRecord().entries).toHaveLength(0);
        });

        it('deduplicates 1-to-1 in DailyStore.mergeLateCallsIntoCycle and collapses mixed-version 3-way merge call lists', () => {
            // 1. DailyStore 48h archived cycle migration
            const legacyCycle: DailyCycleEntry = {
                cycleStart: '2026-12-03T00:00:00.000Z',
                cycleEnd: '2026-12-03T23:59:59.000Z',
                modelNames: ['Gemini 4 Neon (High)'],
                totalReasoning: 2,
                totalToolCalls: 4,
                totalErrors: 0,
                totalEstSteps: 6,
                totalInputTokens: 2_000,
                totalOutputTokens: 400,
                gmTotalCalls: 1,
                gmTotalTokens: 2_400,
                gmTotalCredits: 0,
                estimatedCost: 0.02,
                recordedCallIds: ['conv-arch|exec%3Aarch-exec'],
                lateMergedCalls: {
                    'conv-arch|exec%3Aarch-exec': {
                        fromDaySnapshot: true,
                        callId: 'conv-arch|exec%3Aarch-exec',
                        createdAt: '2026-12-03T21:00:00.000Z',
                        createdAtMs: Date.parse('2026-12-03T21:00:00.000Z'),
                        modelId: 'MODEL_PLACEHOLDER_M532',
                        modelKey: 'Gemini 4 Neon (High)',
                        inputTokens: 2_000,
                        outputTokens: 400,
                        thinkingTokens: 100,
                        cacheReadTokens: 10_000,
                        cacheCreationTokens: 0,
                        credits: 0,
                        estimatedCost: 0.02,
                        surface: 'app',
                    },
                },
            };

            const lateCall1: DailyMergedLateCall = {
                callId: 'conv-arch|exec%3Aarch-exec%7Cstep%3A3',
                createdAt: '2026-12-03T21:00:00.000Z',
                createdAtMs: Date.parse('2026-12-03T21:00:00.000Z'),
                modelId: 'MODEL_PLACEHOLDER_M532',
                modelKey: 'Gemini 4 Neon (High)',
                inputTokens: 2_000,
                outputTokens: 400,
                thinkingTokens: 100,
                cacheReadTokens: 10_000,
                cacheCreationTokens: 0,
                credits: 0,
                estimatedCost: 0.02,
                surface: 'app',
            };
            const lateCall2: DailyMergedLateCall = {
                ...lateCall1,
                callId: 'conv-arch|exec%3Aarch-exec%7Cstep%3A7',
                inputTokens: 5_000,
                outputTokens: 800,
                estimatedCost: 0.05,
            };

            const merged = mergeLateCallsIntoCycle(legacyCycle, [lateCall1, lateCall2], { defaultSurface: 'app' });
            expect(merged.appliedIds).toEqual(['conv-arch|exec%3Aarch-exec%7Cstep%3A7']);
            expect(merged.cycle.gmTotalCalls).toBe(2);
            // Activity totalInputTokens stays untouched (2,000), while GM tokens add Call #2 (2,400 + 5,800 = 8,200) without double-counting Call #1!
            expect(merged.cycle.totalInputTokens).toBe(2_000);
            expect(merged.cycle.gmTotalTokens).toBe(2_400 + 5_800);

            // 2. Stage-2 pure helpers for 3-way durable-state merge
            expect(isLegacyExecOnlyDedupId('conv-arch|exec%3Aarch-exec')).toBe(true);
            expect(isLegacyExecOnlyDedupId('conv-arch|exec%3Aarch-exec%7Cstep%3A3')).toBe(false);
            expect(parseExecDedupIdentity('conv-arch|exec%3Aarch-exec%7Cstep%3A3')).toEqual({
                scope: 'conv-arch',
                execId: 'arch-exec',
                isLegacyExecOnly: false,
                groupKey: 'conv-arch|exec:arch-exec',
            });
            expect(legacyRecordedCallMatchesIncoming(lateCall1, lateCall1)).toBe(true);
            expect(legacyRecordedCallMatchesIncoming(lateCall1, lateCall2)).toBe(false);

            const unionCalls: LedgerRecordedCall[] = [
                {
                    callId: 'conv-arch|exec%3Aarch-exec',
                    createdAt: '2026-12-03T21:00:00.000Z',
                    createdAtMs: Date.parse('2026-12-03T21:00:00.000Z'),
                    modelId: 'MODEL_PLACEHOLDER_M532',
                    modelKey: 'Gemini 4 Neon (High)',
                    inputTokens: 2_000,
                    outputTokens: 400,
                    thinkingTokens: 100,
                    cacheReadTokens: 10_000,
                    cacheCreationTokens: 0,
                    credits: 0,
                    estimatedCost: 0.02,
                    workspace: '/Users/dev/project',
                },
                {
                    callId: 'conv-arch|exec%3Aarch-exec%7Cstep%3A3',
                    createdAt: '',
                    createdAtMs: 0,
                    modelId: 'MODEL_PLACEHOLDER_M532',
                    modelKey: 'Gemini 4 Neon (High)',
                    inputTokens: 2_000,
                    outputTokens: 400,
                    thinkingTokens: 100,
                    cacheReadTokens: 10_000,
                    cacheCreationTokens: 0,
                    credits: 0,
                    estimatedCost: 0,
                },
                {
                    callId: 'conv-arch|exec%3Aarch-exec%7Cstep%3A7',
                    createdAt: '2026-12-03T21:01:00.000Z',
                    createdAtMs: Date.parse('2026-12-03T21:01:00.000Z'),
                    modelId: 'MODEL_PLACEHOLDER_M532',
                    modelKey: 'Gemini 4 Neon (High)',
                    inputTokens: 5_000,
                    outputTokens: 800,
                    thinkingTokens: 100,
                    cacheReadTokens: 10_000,
                    cacheCreationTokens: 0,
                    credits: 0,
                    estimatedCost: 0.05,
                },
            ];
            const collapsed = collapseLegacyExecRecordedCalls(unionCalls);
            expect(collapsed).toHaveLength(2);
            expect(collapsed.map(c => c.callId)).toEqual([
                'conv-arch|exec%3Aarch-exec%7Cstep%3A3',
                'conv-arch|exec%3Aarch-exec%7Cstep%3A7',
            ]);
            // Enriched metadata from legacy Call #1 is preserved onto step:3
            expect(collapsed[0].createdAt).toBe('2026-12-03T21:00:00.000Z');
            expect(collapsed[0].estimatedCost).toBe(0.02);
            expect(collapsed[0].workspace).toBe('/Users/dev/project');

            const prunedIds = pruneCollapsedLegacyRecordedCallIds(
                ['conv-arch|exec%3Aarch-exec', 'conv-arch|exec%3Aarch-exec%7Cstep%3A3', 'conv-arch|exec%3Aarch-exec%7Cstep%3A7'],
                collapsed,
            );
            expect(prunedIds).toEqual([
                'conv-arch|exec%3Aarch-exec%7Cstep%3A3',
                'conv-arch|exec%3Aarch-exec%7Cstep%3A7',
            ]);
        });
    });

    describe('3. CliUsageScanner Multi-Step Deduplication & Cross-Platform Workspace Attribution', () => {
        it('counts all multi-step SQLite gen_metadata blobs sharing executionId while deduplicating sibling transcript.jsonl', () => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cli-issue89-'));
            tmpDirs.push(root);
            const convDir = path.join(root, 'conversations');
            const brainLogDir = path.join(root, 'brain', 'sess-multi', '.system_generated', 'logs');
            fs.mkdirSync(convDir, { recursive: true });
            fs.mkdirSync(brainLogDir, { recursive: true });

            const tsSec = Math.floor(new Date(2026, 11, 4, 11, 0, 0).getTime() / 1000);
            const blobStep1 = buildGenMetadataBlob({
                executionId: 'cli-shared-turn',
                stepIndices: [4],
                inputTokens: 12_000,
                outputTokens: 600,
                cacheReadTokens: 40_000,
                createdAtSec: tsSec,
            });
            const blobStep2 = buildGenMetadataBlob({
                executionId: 'cli-shared-turn',
                stepIndices: [8, 9],
                inputTokens: 28_000,
                outputTokens: 1_400,
                cacheReadTokens: 52_000,
                createdAtSec: tsSec + 12,
            });

            // Low-level callId stays backwards-compatible while dedupKey is step-qualified
            const decoded1 = decodeCliGenMetadataBlob(blobStep1, 'sess-multi', 0, 0)!;
            const decoded2 = decodeCliGenMetadataBlob(blobStep2, 'sess-multi', 1, 0)!;
            expect(decoded1.callId).toBe('cli-shared-turn');
            expect(decoded1.dedupKey).toBe('exec:cli-shared-turn|step:4');
            expect(decoded2.dedupKey).toBe('exec:cli-shared-turn|step:8');

            const dbPath = path.join(convDir, 'sess-multi.db');
            const producer = new DatabaseSync(':memory:');
            try {
                producer.exec('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB)');
                const insert = producer.prepare('INSERT INTO gen_metadata VALUES (?, ?)');
                insert.run(0, blobStep1); insert.run(1, blobStep2);
                producer.prepare('VACUUM INTO ?').run(dbPath);
            } finally { producer.close(); }
            fs.writeFileSync(
                path.join(brainLogDir, 'transcript.jsonl'),
                [
                    JSON.stringify({
                        execution_id: 'cli-shared-turn',
                        created_at: new Date(tsSec * 1000).toISOString(),
                        model: 'gemini-4-neon-high',
                        usage: { input_tokens: 999_999, output_tokens: 1 },
                    }),
                    JSON.stringify({
                        execution_id: 'cli-jsonl-turn',
                        step_indices: [2],
                        created_at: new Date((tsSec + 30) * 1000).toISOString(),
                        model: 'gemini-4-neon-high',
                        usage: { input_tokens: 5_000, output_tokens: 200 },
                    }),
                    JSON.stringify({
                        execution_id: 'cli-jsonl-turn',
                        step_indices: [5],
                        created_at: new Date((tsSec + 45) * 1000).toISOString(),
                        model: 'gemini-4-neon-high',
                        usage: { input_tokens: 8_000, output_tokens: 300 },
                    }),
                ].join('\n'),
                'utf8',
            );

            const scanner = new CliUsageScanner();
            const options = {cliRootDir: root, appSupportDir: root, now: new Date(2026, 11, 4, 12, 0, 0)};
            const expectedJsonOnly = { sqliteLineageStatus: 'degraded_fallback', sqliteCalls: 0, evidenceSources: ['json'],
                days: [{ calls: 3, inputTokens: 999_999 + 5_000 + 8_000 }] };
            expect(scanner.scan({...options, sqliteOpen: null})).toMatchObject(expectedJsonOnly);
            const scanRes = scanner.scan(options);
            expect(scanRes).toMatchObject({sqliteLineageStatus: 'verified', sqliteCalls: 2, evidenceSources: ['sqlite', 'json']});

            expect(scanRes.days).toHaveLength(1);
            // 2 SQLite multi-step calls + 2 JSONL multi-step calls (sibling transcript for cli-shared-turn deduped!) = 4 calls
            expect(scanRes.days[0].calls).toBe(4);
            expect(scanRes.days[0].inputTokens).toBe(12_000 + 28_000 + 5_000 + 8_000);
            expect(scanner.scan({...options, sqliteOpen: null})).toMatchObject(expectedJsonOnly);

            // Verify explicit callId takes precedence over shared executionId across JSONL records
            const explicitRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cli-explicit-'));
            tmpDirs.push(explicitRoot);
            fs.mkdirSync(path.join(explicitRoot, 'usage'), { recursive: true });
            fs.writeFileSync(
                path.join(explicitRoot, 'usage', 'explicit.jsonl'),
                [
                    JSON.stringify({
                        callId: 'unique-call-uuid-1',
                        executionId: 'shared-exec-uuid',
                        createdAt: new Date(tsSec * 1000).toISOString(),
                        model: 'gemini-4-neon-high',
                        inputTokens: 100,
                        outputTokens: 20,
                    }),
                    JSON.stringify({
                        callId: 'unique-call-uuid-2',
                        executionId: 'shared-exec-uuid',
                        createdAt: new Date(tsSec * 1000).toISOString(),
                        model: 'gemini-4-neon-high',
                        inputTokens: 100,
                        outputTokens: 20,
                    }),
                ].join('\n'),
                'utf8',
            );
            const explicitRes = new CliUsageScanner().scan({
                cliRootDir: explicitRoot,
                now: new Date(2026, 11, 4, 12, 0, 0),
                disableSqlite: true,
            });
            expect(explicitRes.days[0].calls).toBe(2);
        });

        it('attributes multi-step ledger calls accurately across macOS, Windows, and Linux/WSL workspaces', () => {
            vi.useFakeTimers();
            const now = new Date(2026, 11, 4, 18, 0, 0);
            vi.setSystemTime(now);
            const dateKey = toLocalDateKey(now);

            expect(normalizeWorkspaceKey('file:///Users/alice/app/')).toBe('/Users/alice/app');
            expect(normalizeWorkspaceKey('file:///C:/Users/alice/repo/')).toBe('C:/Users/alice/repo');
            expect(normalizeWorkspaceKey('/home/alice/service/', 'wsl+ubuntu')).toBe('wsl+ubuntu::/home/alice/service');

            const ledger = new DailyLedger(dateKey, 'ide');
            const mkStepCall = (step: number, inTok: number) => makeCall({
                executionId: 'xplat-turn',
                stepIndices: [step],
                inputTokens: inTok,
                outputTokens: 200,
                createdAt: now.toISOString(),
            });

            const res = ledger.recordCallsDetailed([
                { call: mkStepCall(1, 1_000), dedupKey: ledgerDedupKey('c-mac', mkStepCall(1, 1_000)), workspace: 'file:///Users/alice/app/', surface: 'app' },
                { call: mkStepCall(4, 2_000), dedupKey: ledgerDedupKey('c-mac', mkStepCall(4, 2_000)), workspace: 'file:///Users/alice/app/', surface: 'app' },
                { call: mkStepCall(1, 3_000), dedupKey: ledgerDedupKey('c-win', mkStepCall(1, 3_000)), workspace: 'file:///C:/Users/alice/repo/', surface: 'ide' },
                { call: mkStepCall(3, 4_000), dedupKey: ledgerDedupKey('c-wsl', mkStepCall(3, 4_000)), workspace: '/home/alice/service/', authority: 'wsl+ubuntu', surface: 'cli' },
            ]);
            expect(res.added).toBe(4);

            const lb = aggregateWorkspaceLeaderboard({ ledger });
            expect(lb.totals.calls).toBe(4);
            expect(lb.rows.map(r => r.workspaceKey).sort()).toEqual([
                '/Users/alice/app',
                'C:/Users/alice/repo',
                'wsl+ubuntu::/home/alice/service',
            ]);
        });
    });

    describe('4. Call-Log 7-Day Leak Fix, Model Registry Closure & Quota-Pool Archival (#10)', () => {
        it('GMTracker.reset() sets callBaselines using lifetimeCalls when restored stubs have stripped calls=[]', () => {
            const tracker = new GMTracker();
            tracker.setCurrentAccount('user@example.com');
            const calls = [
                makeCall({ executionId: 'old-1', stepIndices: [1], createdAt: '2026-11-28T10:00:00.000Z' }),
                makeCall({ executionId: 'old-2', stepIndices: [3], createdAt: '2026-11-28T10:05:00.000Z' }),
            ];
            ((tracker as any)._cache as Map<string, GMConversationData>).set(
                'conv-7d-stub',
                makeConversation('conv-7d-stub', calls, '7-Day Old Session'),
            );
            (tracker as any)._lastSummary = (tracker as any)._buildSummary(true, true);

            // Serialize (strips calls to [] while keeping lifetimeCalls = 2) -> restore -> midnight reset()
            const serialized = tracker.serialize();
            expect(serialized.summary.conversations[0].calls).toHaveLength(0);
            expect(serialized.summary.conversations[0].lifetimeCalls).toBe(2);

            const restored = GMTracker.restore(serialized);
            restored.reset();

            // Baseline MUST be 2 (not missing/0!), so when fetchAll re-hydrates those 2 old calls, 0 leak into UI!
            expect(((restored as any)._callBaselines as Map<string, number>).get('conv-7d-stub')).toBe(2);
            ((restored as any)._cache as Map<string, GMConversationData>).set(
                'conv-7d-stub',
                makeConversation('conv-7d-stub', calls, '7-Day Old Session'),
            );
            (restored as any)._hasFetchedCalls = true;
            const ui = restored.getUiSummary()!;
            expect(ui.conversations.find(c => c.cascadeId === 'conv-7d-stub')?.calls).toHaveLength(0);
        });

        it('archives catalog-only M530 (Gemini 4 Hydrogen Tiered High) & M50/M198 when picker Gemini pool resets, while sparing Claude Premium', () => {
            vi.useFakeTimers();
            const now = new Date(2026, 11, 4, 15, 0, 0);
            vi.setSystemTime(now);

            const m530Call = makeCall({
                executionId: 'm530-exec',
                stepIndices: [2],
                model: 'MODEL_PLACEHOLDER_M530',
                modelDisplay: 'MODEL_PLACEHOLDER_M530',
                responseModel: 'gemini-4-hydrogen-tiered-high',
                createdAt: new Date(now.getTime() - 120_000).toISOString(),
            });
            const m198Call = makeCall({
                executionId: 'm198-exec',
                stepIndices: [5],
                model: 'MODEL_PLACEHOLDER_M198',
                modelDisplay: 'Gemini 3.5 Flash Lite',
                responseModel: 'gemini-3.5-flash-lite',
                createdAt: new Date(now.getTime() - 90_000).toISOString(),
            });
            const claudeCall = makeCall({
                executionId: 'claude-exec',
                stepIndices: [8],
                model: 'MODEL_PLACEHOLDER_M26',
                modelDisplay: 'Claude Opus 4.6 (Thinking)',
                responseModel: 'claude-opus-4-6',
                createdAt: new Date(now.getTime() - 60_000).toISOString(),
            });

            const tracker = new GMTracker();
            tracker.setCurrentAccount('user@example.com');
            ((tracker as any)._cache as Map<string, GMConversationData>).set(
                'conv-mixed',
                makeConversation('conv-mixed', [m530Call, m198Call, claudeCall]),
            );
            (tracker as any)._lastSummary = (tracker as any)._buildSummary(true, true);

            // Picker-only Gemini labels (M530 and M198 are NOT in this array!)
            const pickerGeminiLabels = ['Gemini 4 Neon (High)', 'Gemini 4 Hydrogen (High)', 'Gemini 3.8 Flash (High)'];
            const expanded = expandKnownQuotaPoolModelIds(pickerGeminiLabels);
            expect(expanded.modelIds.has('MODEL_PLACEHOLDER_M530')).toBe(true);
            expect(expanded.modelIds.has('MODEL_PLACEHOLDER_M198')).toBe(true);
            expect(expanded.modelIds.has('MODEL_PLACEHOLDER_M26')).toBe(false);

            const archivedCount = tracker.baselineForQuotaReset('user@example.com', pickerGeminiLabels, now.toISOString());
            expect(archivedCount).toBe(2);
            expect(tracker.isPoolArchived('user@example.com', pickerGeminiLabels)).toBe(true);

            const ui = tracker.getUiSummary()!;
            expect(ui.totalCalls).toBe(1);
            expect(ui.conversations[0].calls.map(c => c.executionId)).toEqual(['claude-exec']);
        });

        it('resolves all new v1.18.4 catalog-only models, Flash Lite / 2.5 Flash / Tab models, bare aliases, and Tiered effort labels', () => {
            // Catalog-only & background model registrations
            expect(resolveModelId('gemini-3.1-flash-lite')).toBe('MODEL_PLACEHOLDER_M50');
            expect(resolveModelId('gemini-3.5-flash-lite')).toBe('MODEL_PLACEHOLDER_M198');
            expect(getModelDisplayName('MODEL_PLACEHOLDER_M50')).toBe('Gemini 3.1 Flash Lite');
            expect(getModelDisplayName('MODEL_PLACEHOLDER_M198')).toBe('Gemini 3.5 Flash Lite');
            expect(getContextLimit('MODEL_PLACEHOLDER_M50')).toBe(127_000);
            expect(getContextLimit('gemini-3.5-flash-lite')).toBe(127_000);
            expect(guessContextLimitSpec('MODEL_PLACEHOLDER_M198')).toEqual({
                cpLimit: 128_000, cpThreshold: 50_000, maxTokens: 1_048_576, supportsThinking: true,
            });

            expect(resolveModelId('gemini-2.5-flash')).toBe('MODEL_GOOGLE_GEMINI_2_5_FLASH');
            expect(resolveModelId('gemini-2.5-flash-lite')).toBe('MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE');
            expect(resolveModelId('gemini-2.5-flash-thinking')).toBe('MODEL_GOOGLE_GEMINI_2_5_FLASH_THINKING');
            expect(getContextLimit('MODEL_GOOGLE_GEMINI_2_5_FLASH')).toBe(127_000);
            expect(getQuotaPoolKey('MODEL_GOOGLE_GEMINI_2_5_FLASH_LITE', 'other-reset')).toBe('gemini');

            expect(resolveModelId('tab_flash_lite_preview')).toBe('MODEL_PLACEHOLDER_M19');
            expect(resolveModelId('tab_jump_flash_lite_preview')).toBe('MODEL_PLACEHOLDER_M28');
            expect(getQuotaPoolKey('tab_flash_lite_preview', 'other-reset')).toBe('gemini');

            expect(resolveModelId('claude-opus-4-6')).toBe('MODEL_PLACEHOLDER_M26');
            expect(resolveModelId('gpt-oss-120b')).toBe('MODEL_OPENAI_GPT_OSS_120B_MEDIUM');

            // Bare multi-tier family slugs humanize in normalizeModelDisplayName without inventing an effort ID
            expect(resolveModelId('gemini-4-carbon')).toBeUndefined();
            expect(normalizeModelDisplayName('gemini-4-carbon')).toBe('Gemini 4 Carbon');
            expect(normalizeModelDisplayName('gemini-4-hydrogen')).toBe('Gemini 4 Hydrogen');
            expect(normalizeModelDisplayName('claude-opus-5-5')).toBe('Claude Opus 5.5');
            expect(getQuotaPoolKey('gemini-3.8-flash', 'other-reset')).toBe('gemini');

            // Catalog-only specs & Tiered effort localization
            expect(CATALOG_ONLY_MODEL_SPECS['MODEL_PLACEHOLDER_M530'].cpLimit).toBe(512_000);
            expect(getCatalogModelSpec('gemini-4-hydrogen-tiered-xhigh')?.thinkingLevel).toBe(100);
            expect(getCatalogModelSpec('MODEL_PLACEHOLDER_M578')?.maxOutputTokens).toBe(65_536);
            expect(getCatalogModelSpec('MODEL_PLACEHOLDER_M322')?.cpThreshold).toBe(50_000);
            expect(resolveModelContextLimits('MODEL_PLACEHOLDER_M530').compactionLimit).toBe(512_000);

            expect(localizePickerEffortLabel('MODEL_PLACEHOLDER_M530', 'Gemini 4 Hydrogen (Tiered High)', 'en')).toBe('Gemini 4 Hydrogen (Tiered High)');
            expect(localizePickerEffortLabel('MODEL_PLACEHOLDER_M530', 'Gemini 4 Hydrogen (Tiered High)', 'zh')).toBe('Gemini 4 Hydrogen (分级高)');
            expect(localizePickerEffortLabel('MODEL_PLACEHOLDER_M531', 'Gemini 4 Hydrogen (Tiered XHigh)', 'both')).toBe('Gemini 4 Hydrogen (Tiered Extra High / 分级超高)');

            // Live catalog sync promotes M530 with full verified seed defaults
            updateModelSpec('MODEL_PLACEHOLDER_M530', { modelId: 'gemini-4-hydrogen-tiered-high' });
            expect(getModelSpecs().find(s => s.placeholderId === 'MODEL_PLACEHOLDER_M530')?.maxOutputTokens).toBe(262_144);
        });
    });

    describe('5. Full YYYY-MM-DD HH:mm:ss Timestamps, Friendly Model Names & Today/All Scope Toggle UI', () => {
        it('formats local YYYY-MM-DD HH:mm:ss timestamps cleanly and handles invalid/empty inputs safely', () => {
            const localSample = new Date(2026, 11, 4, 9, 5, 7);
            const iso = localSample.toISOString();
            const parts = formatDateTimeParts(iso);
            expect(parts).toEqual({
                date: '2026-12-04',
                time: '09:05:07',
                full: '2026-12-04 09:05:07',
            });
            expect(formatFullDateTime(iso)).toBe('2026-12-04 09:05:07');
            expect(formatFullDateMinute(iso)).toBe('2026-12-04 09:05');
            expect(formatFullDateTime('')).toBe('—');
            expect(formatFullDateTime('<bad>')).toBe('&lt;bad&gt;');
            expect(formatFullDateMinute('')).toBe('');
        });

        it('renders friendly localized model names, <time class="rc-time"> YYYY-MM-DD HH:mm:ss, rich tooltips, and Today/All scope toggle across en/zh/both', () => {
            const refNow = new Date(2026, 11, 4, 14, 30, 0).getTime();
            const todayIso = new Date(2026, 11, 4, 10, 12, 45).toISOString();
            const oldIso = new Date(2026, 10, 28, 21, 4, 9).toISOString();

            const todayM530 = makeCall({
                executionId: 'today-m530',
                stepIndices: [3],
                model: 'MODEL_PLACEHOLDER_M530',
                modelDisplay: 'MODEL_PLACEHOLDER_M530',
                responseModel: 'gemini-4-hydrogen-tiered-high',
                createdAt: todayIso,
            });
            const crossDayNeon = makeCall({
                executionId: 'old-neon',
                stepIndices: [1],
                model: 'MODEL_PLACEHOLDER_M532',
                modelDisplay: 'Gemini 4 Neon (High)',
                responseModel: 'gemini-4-neon-high',
                createdAt: oldIso,
            });

            const gm: GMSummary = {
                conversations: [
                    makeConversation('abcdef12-3456-7890-abcd-ef1234567890', [crossDayNeon, todayM530], 'Audit Investigation'),
                ],
                totalCalls: 2,
                totalStepsCovered: 2,
                totalCredits: 0,
                totalInputTokens: 4_000,
                totalOutputTokens: 800,
                totalCacheRead: 40_000,
                totalCacheCreation: 0,
                totalThinkingTokens: 200,
                contextGrowth: [],
                modelBreakdown: {},
                fetchedAt: todayIso,
                latestTokenBreakdown: [],
                stopReasonCounts: {},
                totalRetryTokens: 0,
                totalRetryCredits: 0,
                totalRetryCount: 0,
                retryErrorCodes: { '429': 1 },
                recentErrors: ['429 rate limit'],
                uniqueErrors: [{ code: '429', message: '429 Resource Exhausted', firstSeen: todayIso }],
            };

            for (const lang of ['en', 'zh', 'both'] as const) {
                setLanguageInMemory(lang);
                const html = buildGMDataTabContent(null, gm, null, undefined, undefined, undefined, {}, undefined, {
                    nowMs: refNow,
                });

                // Default scope is Today / Active Cycle with CSS + JS toggle controls
                expect(html).toContain('id="recentCallsLedger" data-rc-scope="today" data-rc-today-count="1" data-rc-all-count="2"');
                expect(html).toContain('data-action="toggleRecentCallsScope" data-rc-scope-value="today"');
                expect(html).toContain('data-action="toggleRecentCallsScope" data-rc-scope-value="all"');
                expect(html).toContain('data-rc-scope-row="today"');
                expect(html).toContain('data-rc-scope-row="cross-day"');

                // Full YYYY-MM-DD HH:mm:ss <time> element + rich tooltip containing Session + UTC ISO
                expect(html).toContain('<time class="rc-time"');
                expect(html).toContain('<span class="rc-date">2026-12-04</span> <span class="rc-hms">10:12:45</span>');
                expect(html).toContain('<span class="rc-date">2026-11-28</span> <span class="rc-hms">21:04:09</span>');
                expect(html).toContain('Audit Investigation (abcdef12)');

                // Friendly display name rendered in cell, raw responseModel preserved in tooltip
                if (lang === 'en') {
                    expect(html).toContain('Gemini 4 Hydrogen (Tiered High)');
                } else if (lang === 'zh') {
                    expect(html).toContain('Gemini 4 Hydrogen (分级高)');
                } else {
                    expect(html).toContain('Gemini 4 Hydrogen (Tiered High / 分级高)');
                }
                expect(html).toContain('gemini-4-hydrogen-tiered-high');

                // Conversations & Error catalog also use full YYYY-MM-DD dates
                expect(html).toContain('2026-11-28 21:04 → 2026-12-04 10:12');
                expect(html).toContain('<span class="gm-ue-time">2026-12-04 10:12:45</span>');
            }

            // Responsive <=640px 2-line stacked timestamp rules exist in both style sheets
            expect(getGMDataTabStyles()).toContain('.rc-time .rc-date');
            expect(getEditorialStyles()).toContain('.rc-time .rc-date');
            expect(getGMDataTabStyles()).toContain('#rcScopeTodayRadio:checked ~ .recent-calls-table-wrap tr[data-rc-scope-row="cross-day"]');

            // Sessions tab renders friendly model name + full YYYY-MM-DD HH:mm timestamps
            setLanguageInMemory('en');
            const sessionsHtml = buildChatHistoryTabContent(
                [{
                    cascadeId: 'abcdef12-3456-7890-abcd-ef1234567890',
                    summary: 'Audit Investigation',
                    stepCount: 12,
                    status: 'CASCADE_RUN_STATUS_IDLE',
                    requestedModel: 'MODEL_PLACEHOLDER_M530',
                    generatorModel: 'MODEL_PLACEHOLDER_M530',
                    createdTime: oldIso,
                    lastModifiedTime: todayIso,
                    workspaceUris: ['file:///Users/alice/app'],
                } as any],
                null,
                gm,
            );
            expect(sessionsHtml).toContain('2026-11-28 21:04 → 2026-12-04 10:12');
            expect(sessionsHtml).toContain('Gemini 4 Hydrogen (Tiered High)');
            expect(sessionsHtml).toContain('Responded by gemini-4-hydrogen-tiered-high');
        });
    });
});

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
    QuotaCapEstimator,
    mergeQuotaCapState3Way,
    normalizePersistedState,
} from '../src/core/quota-cap-estimator';
import {
    QuotaCapStateCoordinator,
    collectPoolCallsForQuotaCap,
    formatCalibrateAgyUsageActionPayload,
    observeQuotaCapFromTelemetry,
    resolveQuotaCapPoolForCall,
} from '../src/core/quota-cap-runtime';
import {
    UNVERIFIED_CLI_ACCOUNT_KEY,
    createAgyUsageCliRunner,
    isSafeAgyBinaryPath,
    redactCliDiagnosticText,
    resolveAgyCliBinary,
    resolveAgyUsageAccountScope,
    runAgyUsageOnce,
    type AgyExecFileLike,
} from '../src/core/agy-usage-cli';
import { parseUserQuotaSummary } from '../src/tracker';
import {
    CliUsageScanner,
    decodeCliGenMetadataBlob,
} from '../src/cli-usage-scanner';
import {
    GMTracker,
    ledgerDedupKey,
    type GMCallEntry,
    type GMConversationData,
    type GMSummary,
} from '../src/gm/tracker';
import {
    DailyLedger,
    toLocalDateKey,
    type DailyLedgerState,
    type LedgerRecordedCall,
} from '../src/daily-ledger';
import {
    DailyStore,
    type DailyCycleEntry,
    type DailyMergedLateCall,
    type DailyStoreState,
} from '../src/daily-store';
import {
    DurableState,
    mergeDailyLedgerState3Way,
    mergeSettledEntries,
} from '../src/durable-state';
import type { ModelConfig } from '../src/models';

// ─── Test Helpers ────────────────────────────────────────────────────────────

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

function makeGMCall(overrides: Partial<GMCallEntry> = {}): GMCallEntry {
    return {
        stepIndices: overrides.stepIndices ?? [1],
        executionId: overrides.executionId !== undefined ? overrides.executionId : 'exec-default',
        model: overrides.model ?? 'MODEL_PLACEHOLDER_M532',
        modelDisplay: overrides.modelDisplay ?? 'Gemini 4 Neon (High)',
        responseModel: overrides.responseModel ?? 'gemini-4-neon-high',
        modelAccuracy: 'exact',
        inputTokens: overrides.inputTokens !== undefined ? overrides.inputTokens : 2_000,
        outputTokens: overrides.outputTokens !== undefined ? overrides.outputTokens : 400,
        thinkingTokens: overrides.thinkingTokens !== undefined ? overrides.thinkingTokens : 100,
        responseTokens: overrides.responseTokens !== undefined ? overrides.responseTokens : 300,
        cacheReadTokens: overrides.cacheReadTokens !== undefined ? overrides.cacheReadTokens : 20_000,
        cacheCreationTokens: overrides.cacheCreationTokens !== undefined ? overrides.cacheCreationTokens : 0,
        apiProvider: overrides.apiProvider ?? 'API_PROVIDER_GOOGLE_GEMINI',
        ttftSeconds: overrides.ttftSeconds !== undefined ? overrides.ttftSeconds : 0.9,
        streamingSeconds: overrides.streamingSeconds !== undefined ? overrides.streamingSeconds : 2.0,
        credits: overrides.credits !== undefined ? overrides.credits : 0,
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
        stopReason: overrides.stopReason !== undefined ? overrides.stopReason : 'STOP_REASON_END_TURN',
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
        accountEmail: overrides.accountEmail !== undefined ? overrides.accountEmail : 'alice@corp.com',
        toolCallsByStep: overrides.toolCallsByStep ?? {},
        toolCallCounts: {},
        contextWindowCapacity: overrides.contextWindowCapacity ?? 512_000,
        isRetry: false,
        retryOf: '',
        ttft: 900,
        streamDuration: 2000,
    };
}

function makeLedgerRecordedCall(overrides: Partial<LedgerRecordedCall> & { callId: string }): LedgerRecordedCall {
    const createdAt = overrides.createdAt ?? '2026-12-04T09:15:30.000Z';
    return {
        callId: overrides.callId,
        createdAt,
        createdAtMs: overrides.createdAtMs ?? (Date.parse(createdAt) || 0),
        modelId: overrides.modelId ?? 'MODEL_PLACEHOLDER_M532',
        modelKey: overrides.modelKey ?? 'Gemini 4 Neon (High)',
        inputTokens: overrides.inputTokens ?? 2_000,
        outputTokens: overrides.outputTokens ?? 400,
        thinkingTokens: overrides.thinkingTokens ?? 100,
        cacheReadTokens: overrides.cacheReadTokens ?? 0,
        cacheCreationTokens: overrides.cacheCreationTokens ?? 0,
        credits: overrides.credits ?? 0,
        estimatedCost: overrides.estimatedCost ?? 0.10,
        ...(overrides.account !== undefined ? { account: overrides.account } : { account: 'alice@corp.com' }),
        ...(overrides.surface !== undefined ? { surface: overrides.surface } : {}),
        ...(overrides.workspace !== undefined ? { workspace: overrides.workspace } : {}),
        ...(overrides.authority !== undefined ? { authority: overrides.authority } : {}),
        ...(overrides.cascadeId !== undefined ? { cascadeId: overrides.cascadeId } : {}),
        ...(overrides.execStepOrdinal !== undefined ? { execStepOrdinal: overrides.execStepOrdinal } : {}),
    };
}

function makeConversationData(id: string, calls: GMCallEntry[], lifetimeCalls?: number): GMConversationData {
    return {
        cascadeId: id,
        title: `Conv ${id}`,
        trajectoryId: `traj-${id}`,
        totalSteps: calls.length * 2,
        calls,
        ...(lifetimeCalls !== undefined ? { lifetimeCalls } : {}),
        coveredSteps: calls.length,
        coverageRate: 1,
        checkpointSummaries: [],
        systemContextItems: [],
    };
}

// ─── Codex Adversarial Remediation Suite (Core) ──────────────────────────────

describe('Codex Review Remediation — Core P1 & P2 Regression Suite', () => {
    const tmpDirs: string[] = [];

    afterEach(() => {
        while (tmpDirs.length > 0) {
            const dir = tmpDirs.pop();
            if (dir) {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        }
    });

    describe('#1 (P1): Estimator >500 calls infinite spend replay loop & __rollup__ 3-way merge', () => {
        it('never replays compacted calls across >500 full-day call resubmissions or cross-host 3-way merges', () => {
            const estA = new QuotaCapEstimator();
            const baseMs = Date.parse('2026-12-04T08:00:00.000Z');
            const resetIso = new Date(baseMs + 5 * 3600_000).toISOString();
            const account = 'alice@corp.com';

            // Fresh-reset anchor at 1.00
            estA.observe({
                account,
                pool: 'gemini',
                window: '5h',
                remainingFraction: 1.0,
                resetTime: resetIso,
                isFreshReset: true,
                observedAtMs: baseMs,
                calls: [],
            });

            // Build 650 full-day recorded calls (> 500 ledger compaction limit), each costing $0.10 ($65 total)
            const fullDayCalls: LedgerRecordedCall[] = [];
            for (let i = 0; i < 650; i++) {
                const tsMs = baseMs + (i + 1) * 1_000;
                fullDayCalls.push(makeLedgerRecordedCall({
                    callId: `conv-swarm|exec%3Aturn-${i}%7Cstep%3A1`,
                    createdAt: new Date(tsMs).toISOString(),
                    createdAtMs: tsMs,
                    estimatedCost: 0.10,
                    account,
                }));
            }

            const callsMap = collectPoolCallsForQuotaCap({
                accountEmail: account,
                dailyLedger: {
                    active: [{
                        accountEmail: account,
                        totalCalls: 650,
                        totalInputTokens: 650 * 2000,
                        totalOutputTokens: 650 * 400,
                        totalThinkingTokens: 0,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 65,
                        modelStats: {},
                        recordedCallIds: fullDayCalls.map(c => c.callId),
                        recordedCalls: fullDayCalls,
                    }],
                    settled: [],
                },
                nowMs: baseMs + 700_000,
            });
            const collected1 = callsMap.get('gemini') ?? [];
            expect(collected1).toHaveLength(650);
            const perCallCostUsd = collected1[0].costUsd!;
            expect(perCallCostUsd).toBeGreaterThan(0);

            estA.observe({
                account,
                pool: 'gemini',
                window: '5h',
                remainingFraction: 0.50,
                resetTime: resetIso,
                observedAtMs: baseMs + 700_000,
                calls: collected1,
            });

            // Simulate 6 subsequent 5-second polls resubmitting the ENTIRE 650-call full-day list
            // (with 1 genuinely new call arriving on poll 3 alongside the 0.50 -> 0.35 drop)
            const call650 = {
                callId: 'conv-swarm|exec%3Aturn-650%7Cstep%3A1',
                costUsd: perCallCostUsd,
                isPriced: true,
                timestampMs: baseMs + 714_000,
            };
            for (let poll = 1; poll <= 6; poll++) {
                estA.observe({
                    account,
                    pool: 'gemini',
                    window: '5h',
                    remainingFraction: poll >= 3 ? 0.35 : 0.50,
                    resetTime: resetIso,
                    observedAtMs: baseMs + 700_000 + poll * 5_000,
                    calls: poll >= 3 ? [...collected1, call650] : collected1,
                });
            }

            const activeA = estA.getActiveCycle({ account, pool: 'gemini', window: '5h' });
            const projA = estA.project({ account, pool: 'gemini', window: '5h' });
            expect(activeA).not.toBeNull();
            // Total spend across 651 distinct calls is strictly 651 * perCallCostUsd (never inflated by replay!)
            const expected651Cost = 651 * perCallCostUsd;
            expect(activeA!.pairedCostUsd).toBeCloseTo(expected651Cost, 6);
            expect(activeA!.pairedBurnFraction).toBeCloseTo(0.65, 6);
            expect(projA.impliedCapUsd).toBeCloseTo(expected651Cost / 0.65, 4);

            // Cross-host 3-way merge: Host B holds uncompacted call:0..99 plus 9 brand-new calls 651..659
            const estB = new QuotaCapEstimator();
            estB.observe({
                account,
                pool: 'gemini',
                window: '5h',
                remainingFraction: 1.0,
                resetTime: resetIso,
                isFreshReset: true,
                observedAtMs: baseMs,
                calls: [],
            });
            const hostBCalls = [
                ...collected1.slice(0, 100),
                ...Array.from({ length: 9 }, (_, k) => ({
                    callId: `conv-swarm|exec%3Aturn-${651 + k}%7Cstep%3A1`,
                    costUsd: perCallCostUsd,
                    isPriced: true,
                    timestampMs: baseMs + (731 + k) * 1_000,
                })),
            ];
            estB.observe({
                account,
                pool: 'gemini',
                window: '5h',
                remainingFraction: 0.34,
                resetTime: resetIso,
                observedAtMs: baseMs + 750_000,
                calls: hostBCalls,
            });

            const mergedState = mergeQuotaCapState3Way(
                undefined,
                estA.serialize(),
                estB.serialize(),
            );
            const estMerged = QuotaCapEstimator.deserialize(mergedState);
            const projMerged = estMerged.project({ account, pool: 'gemini', window: '5h' });
            // 650 calls + 10 new calls = 660 * perCallCostUsd (compacted 0..99 NEVER double-counted onto __rollup__!)
            const expected660Cost = 660 * perCallCostUsd;
            expect(projMerged.pairedCostUsd).toBeCloseTo(expected660Cost, 5);
            expect(projMerged.pairedBurnFraction).toBeCloseTo(0.66, 5);
            expect(projMerged.impliedCapUsd).toBeCloseTo(expected660Cost / 0.66, 3);
        });
    });

    describe('#2 (P1): Same-epoch stale peer reading never settles active cycle or unfreezes 0%', () => {
        it('ignores upward fraction jumps when resetEpoch matches within tolerance and preserves frozenAtZero', () => {
            const est = new QuotaCapEstimator();
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const resetT = t0 + 5 * 3600_000;
            const resetIso = new Date(resetT).toISOString();
            const resetJitterIso = new Date(resetT + 15_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'premium', window: '5h' as const };

            est.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: resetIso,
                observedAtMs: t0,
                calls: [],
            });
            est.observe({
                ...key,
                remainingFraction: 0.80,
                resetTime: resetIso,
                observedAtMs: t0 + 10_000,
                calls: [{ callId: 'c-1', costUsd: 5, isPriced: true, timestampMs: t0 + 5_000 }],
            });

            // Stale peer reports 0.86 (+6% >= 5%) with the SAME resetEpoch (within 60s jitter)
            est.observe({
                ...key,
                remainingFraction: 0.86,
                resetTime: resetJitterIso,
                observedAtMs: t0 + 15_000,
                calls: [],
            });

            expect(est.getSettledHistory(key)).toHaveLength(0);
            expect(est.getActiveCycle(key)!.monotonicFraction).toBeCloseTo(0.80, 6);

            // Hit 0% overage freeze on the same epoch
            est.observe({
                ...key,
                remainingFraction: 0.0,
                resetTime: resetIso,
                observedAtMs: t0 + 25_000,
                calls: [],
            });
            // Stale peer reports 0.06 at the same resetEpoch -> must NOT unfreeze or settle!
            est.observe({
                ...key,
                remainingFraction: 0.06,
                resetTime: resetIso,
                observedAtMs: t0 + 30_000,
                calls: [{ callId: 'c-overage', costUsd: 9, isPriced: true, timestampMs: t0 + 28_000 }],
            });

            expect(est.getSettledHistory(key)).toHaveLength(0);
            const activeAfterZero = est.getActiveCycle(key)!;
            expect(activeAfterZero.frozenAtZero).toBe(true);
            expect(activeAfterZero.monotonicFraction).toBe(0);
            expect(activeAfterZero.overageIgnoredCostUsd).toBeCloseTo(9, 6);
        });

        it('still rolls over on >=5% upward jump when resetEpoch is null (epoch-less source)', () => {
            const est = new QuotaCapEstimator();
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };
            est.observe({ ...key, remainingFraction: 0.90, resetTime: null, observedAtMs: t0, calls: [] });
            est.observe({
                ...key, remainingFraction: 0.80, resetTime: null, observedAtMs: t0 + 10_000,
                calls: [{ callId: 'c-null-1', costUsd: 10, isPriced: true, timestampMs: t0 + 5_000 }],
            });
            est.observe({ ...key, remainingFraction: 1.0, resetTime: null, observedAtMs: t0 + 20_000, calls: [] });
            expect(est.getSettledHistory(key)).toHaveLength(1);
            expect(est.getActiveCycle(key)!.monotonicFraction).toBe(1.0);
        });
    });

    describe('#3 (P1): 3-way self-merge of 0%-frozen cycle & cross-host disjoint-drop interval union', () => {
        it('preserves $10 implied cap when merging a 0%-frozen cycle with itself or a peer', () => {
            const est = new QuotaCapEstimator();
            const t0 = Date.parse('2026-12-04T11:00:00.000Z');
            const resetIso = new Date(t0 + 5 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            // Anchor 0.90 -> pair $1 down to 0.80 (cap = $10) -> hit 0% unpaid
            est.observe({ ...key, remainingFraction: 0.90, resetTime: resetIso, observedAtMs: t0, calls: [] });
            est.observe({
                ...key, remainingFraction: 0.80, resetTime: resetIso, observedAtMs: t0 + 10_000,
                calls: [{ callId: 'call-1usd', costUsd: 1.0, isPriced: true, timestampMs: t0 + 5_000 }],
            });
            est.observe({ ...key, remainingFraction: 0.0, resetTime: resetIso, observedAtMs: t0 + 20_000, calls: [] });

            const state = est.serialize();
            const selfMerged = mergeQuotaCapState3Way(state, state, state);
            const peerClone = JSON.parse(JSON.stringify(state)) as typeof state;
            // Mutate active lastObservedAtMs so non-identical branch of mergeSameEpochActiveCycles ALSO runs
            peerClone.activeCycles['alice@corp.com|gemini|5h'].lastObservedAtMs = t0 + 25_000;
            const nonIdenticalMerged = mergeQuotaCapState3Way(undefined, state, peerClone);

            for (const merged of [selfMerged, nonIdenticalMerged]) {
                const check = QuotaCapEstimator.deserialize(merged);
                const proj = check.project(key);
                expect(proj.pairedBurnFraction).toBeCloseTo(0.10, 6);
                expect(proj.unattributedBurnFraction).toBeCloseTo(0.80, 6);
                expect(proj.impliedCapUsd).toBeCloseTo(10.0, 5);
            }
        });

        it('unions disjoint cross-host paired burn intervals [0.90->0.80] + [0.80->0.70] accurately for both active and pre-sync settled cycles', () => {
            const t0 = Date.parse('2026-12-04T12:00:00.000Z');
            const reset1Iso = new Date(t0 + 5 * 3600_000).toISOString();
            const reset2Iso = new Date(t0 + 10 * 3600_000).toISOString();
            const key = { account: 'a@b.com', pool: 'premium', window: '5h' as const };

            // Host A pairs $10 on 0.90 -> 0.80, then sees 0.70 unpaid (>45s after local turn so not local-tail)
            const hostA = new QuotaCapEstimator();
            hostA.observe({ ...key, remainingFraction: 0.90, resetTime: reset1Iso, observedAtMs: t0, calls: [] });
            hostA.observe({
                ...key, remainingFraction: 0.80, resetTime: reset1Iso, observedAtMs: t0 + 10_000,
                calls: [{ callId: 'app-call', costUsd: 10, isPriced: true, timestampMs: t0 + 5_000 }],
            });
            hostA.observe({ ...key, remainingFraction: 0.70, resetTime: reset1Iso, observedAtMs: t0 + 120_000, calls: [] });

            // Host B sees 0.90 -> 0.80 unpaid, then pairs $10 on 0.80 -> 0.70
            const hostB = new QuotaCapEstimator();
            hostB.observe({ ...key, remainingFraction: 0.90, resetTime: reset1Iso, observedAtMs: t0, calls: [] });
            hostB.observe({ ...key, remainingFraction: 0.80, resetTime: reset1Iso, observedAtMs: t0 + 10_000, calls: [] });
            hostB.observe({
                ...key, remainingFraction: 0.70, resetTime: reset1Iso, observedAtMs: t0 + 120_000,
                calls: [{ callId: 'ide-call', costUsd: 10, isPriced: true, timestampMs: t0 + 115_000 }],
            });

            // 1. Active disjoint merge -> $20 / 0.20 = $100 cap (NOT $200!)
            const activeMerged = QuotaCapEstimator.deserialize(mergeQuotaCapState3Way(
                undefined,
                hostA.serialize(),
                hostB.serialize(),
            ));
            const activeProj = activeMerged.project(key);
            expect(activeProj.pairedCostUsd).toBeCloseTo(20, 6);
            expect(activeProj.pairedBurnFraction).toBeCloseTo(0.20, 6);
            expect(activeProj.unattributedBurnFraction).toBeCloseTo(0, 6);
            expect(activeProj.impliedCapUsd).toBeCloseTo(100, 5);

            // 2. Both hosts roll over to reset2 BEFORE syncing -> settled cycles merge disjoint spend & intervals!
            hostA.observe({ ...key, remainingFraction: 1.0, resetTime: reset2Iso, observedAtMs: t0 + 180_000, calls: [] });
            hostB.observe({ ...key, remainingFraction: 1.0, resetTime: reset2Iso, observedAtMs: t0 + 180_000, calls: [] });

            const settledMerged = QuotaCapEstimator.deserialize(mergeQuotaCapState3Way(
                undefined,
                hostA.serialize(),
                hostB.serialize(),
            ));
            const settledHistory = settledMerged.getSettledHistory(key);
            expect(settledHistory).toHaveLength(1);
            expect(settledHistory[0].pairedCostUsd).toBeCloseTo(20, 6);
            expect(settledHistory[0].pairedBurnFraction).toBeCloseTo(0.20, 6);
            expect(settledHistory[0].impliedCapUsd).toBeCloseTo(100, 5);
        });
    });

    describe('#6 (P1): Catalog-only M530 calls settle with Gemini & cross-host shared-pool merge canonicalizes', () => {
        it('expands picker-only Gemini modelIds in DailyLedger and canonicalizes shared-pool settled merges', () => {
            const ledger = new DailyLedger('2026-12-04', 'app');
            const m530Call = makeGMCall({
                executionId: 'teamwork-m530',
                stepIndices: [2],
                model: 'MODEL_PLACEHOLDER_M530',
                modelDisplay: 'Gemini 4 Hydrogen Tiered (High)',
                responseModel: 'gemini-4-hydrogen-tiered-high',
                createdAt: '2026-12-04T09:00:00.000Z',
                accountEmail: 'alice@corp.com',
            });
            ledger.recordCallsDetailed([{
                call: m530Call,
                dedupKey: ledgerDedupKey('conv-m530', m530Call),
                cascadeId: 'conv-m530',
                execStepOrdinal: 0,
            }]);

            // Picker-only Gemini IDs omit catalog-only MODEL_PLACEHOLDER_M530!
            const pickerGeminiIds = ['MODEL_PLACEHOLDER_M16', 'MODEL_PLACEHOLDER_M18'];
            expect(ledger.hasActiveCallsForPool(pickerGeminiIds, 'alice@corp.com')).toBe(true);

            const cutoffMs = Date.parse('2026-12-04T09:30:00.000Z');
            const settled = ledger.settleForQuotaReset(pickerGeminiIds, 'alice@corp.com', cutoffMs);
            expect(settled).not.toBeNull();
            expect(settled!.totalCalls).toBe(1);
            expect(ledger.hasActiveCallsForPool(pickerGeminiIds, 'alice@corp.com')).toBe(false);
            expect(ledger.isPoolSettled(pickerGeminiIds, 'alice@corp.com', cutoffMs)).toBe(true);
            expect(ledger.isPoolSettled(['MODEL_PLACEHOLDER_M530'], 'alice@corp.com', cutoffMs)).toBe(true);

            // Cross-host settlement merge with differing picker model lists must NOT duplicate settled calls
            const hostASettled = {
                ...JSON.parse(JSON.stringify(settled)),
                poolModelIds: ['MODEL_PLACEHOLDER_M16'],
            };
            const hostBSettled = {
                ...JSON.parse(JSON.stringify(settled)),
                poolModelIds: ['MODEL_PLACEHOLDER_M16', 'MODEL_PLACEHOLDER_M18', 'MODEL_PLACEHOLDER_M530'],
                settledCutoffTime: cutoffMs + 5_000,
            };
            const mergedSettled = mergeSettledEntries([hostASettled], [hostBSettled]);
            expect(mergedSettled).toHaveLength(1);
            expect((mergedSettled[0] as { totalCalls: number }).totalCalls).toBe(1);
        });
    });

    describe('#7 (P1): Issue #89 streaming in-flight deferral & monotonic step token/cost reconciliation', () => {
        it('defers in-flight nostep calls while RUNNING and reconciles monotonic upward token/cost deltas on step-qualified calls', () => {
            const tracker = new GMTracker() as unknown as {
                _cache: Map<string, GMConversationData>;
                _lastRunningStatus: Map<string, boolean>;
                getNewCallsSinceLastRecord: GMTracker['getNewCallsSinceLastRecord'];
                getLedgerReconciliationEntries: GMTracker['getLedgerReconciliationEntries'];
            };
            const ledger = new DailyLedger(toLocalDateKey(new Date()), 'app');
            const nowIso = new Date().toISOString();

            // Part A: Running conversation with streaming nostep call (inputTokens > 0, no stopReason, streamingSeconds = 0)
            const streamingNoStep = makeGMCall({
                executionId: 'exec-stream-nostep',
                stepIndices: [],
                inputTokens: 4_000,
                outputTokens: 12,
                thinkingTokens: 0,
                streamingSeconds: 0,
                ttftSeconds: 0.4,
                stopReason: '',
                createdAt: nowIso,
            });
            tracker._cache.set('conv-run', makeConversationData('conv-run', [streamingNoStep]));
            tracker._lastRunningStatus.set('conv-run', true);

            const poll1 = tracker.getNewCallsSinceLastRecord();
            expect(poll1.entries).toHaveLength(0);

            // Stream completes with stepIndices + final tokens + stopReason
            const completedStep = makeGMCall({
                executionId: 'exec-stream-nostep',
                stepIndices: [3],
                inputTokens: 4_000,
                outputTokens: 320,
                thinkingTokens: 80,
                streamingSeconds: 2.5,
                stopReason: 'STOP_REASON_END_TURN',
                createdAt: nowIso,
            });
            tracker._cache.set('conv-run', makeConversationData('conv-run', [completedStep]));
            const poll2 = tracker.getNewCallsSinceLastRecord();
            expect(poll2.entries).toHaveLength(1);
            const recRes = ledger.recordCallsDetailed(poll2.entries.map(e => ({
                ...e,
                workspace: '/Users/dev/project-alpha',
            })));
            expect(recRes.added).toBe(1);

            // Part B: Step-qualified call recorded early with partial outputTokens (320) reconciles monotonically to 1,320
            const enrichedFinal = makeGMCall({
                executionId: 'exec-stream-nostep',
                stepIndices: [3],
                inputTokens: 4_000,
                outputTokens: 1_320,
                thinkingTokens: 180,
                credits: 4,
                streamingSeconds: 4.0,
                stopReason: 'STOP_REASON_END_TURN',
                createdAt: nowIso,
            });
            tracker._cache.set('conv-run', makeConversationData('conv-run', [enrichedFinal]));
            const beforeCost = ledger.getLiveDaySnapshot().accounts['alice@corp.com'].totalEstimatedCost;
            const changedUp = ledger.reconcileRecordedCalls(tracker.getLedgerReconciliationEntries());
            expect(changedUp).toBe(1);

            const snapAfterUp = ledger.getLiveDaySnapshot().accounts['alice@corp.com'];
            expect(snapAfterUp.totalCalls).toBe(1);
            expect(snapAfterUp.totalOutputTokens).toBe(1_320);
            expect(snapAfterUp.totalCredits).toBe(4);
            expect(snapAfterUp.totalEstimatedCost).toBeGreaterThan(beforeCost);
            expect(snapAfterUp.surfaceBreakdown?.app?.outputTokens).toBe(1_320);
            expect(snapAfterUp.workspaceBreakdown?.['/Users/dev/project-alpha']?.outputTokens).toBe(1_320);

            // Downward corrupted token count must be REJECTED (immutability preserved)
            const corruptedDown = makeGMCall({
                ...enrichedFinal,
                outputTokens: 200,
            });
            tracker._cache.set('conv-run', makeConversationData('conv-run', [corruptedDown]));
            expect(ledger.reconcileRecordedCalls(tracker.getLedgerReconciliationEntries())).toBe(0);
            expect(ledger.getLiveDaySnapshot().accounts['alice@corp.com'].totalOutputTokens).toBe(1_320);
        });
    });

    describe('#8a, #8b, #8c, #8d (P1): Issue #89 upgrade & concurrent v1.18.3 edge cases', () => {
        it('#8a: DailyLedger.restore collapses v1.18.3 bare exec:<E> written alongside exec:<E>|step:* and recomputes totals', () => {
            const c1Legacy = makeLedgerRecordedCall({
                callId: 'c1|exec%3Ashared-e',
                inputTokens: 3_000,
                outputTokens: 500,
                estimatedCost: 0.05,
                surface: 'ide',
                workspace: '/repo/one',
            });
            const c1Step = makeLedgerRecordedCall({
                callId: 'c1|exec%3Ashared-e%7Cstep%3A1',
                inputTokens: 3_000,
                outputTokens: 500,
                estimatedCost: 0.05,
                surface: 'ide',
                workspace: '/repo/one',
            });
            const c2Step = makeLedgerRecordedCall({
                callId: 'c1|exec%3Ashared-e%7Cstep%3A2',
                inputTokens: 6_000,
                outputTokens: 700,
                estimatedCost: 0.08,
                surface: 'ide',
                workspace: '/repo/one',
            });

            const corruptedState: DailyLedgerState = {
                version: 1,
                dateKey: '2026-12-04',
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: 3,
                        totalInputTokens: 12_000,
                        totalOutputTokens: 1_700,
                        totalThinkingTokens: 300,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 0.18,
                        modelStats: {
                            'Gemini 4 Neon (High)': {
                                calls: 3,
                                inputTokens: 12_000,
                                outputTokens: 1_700,
                                thinkingTokens: 300,
                                cacheReadTokens: 0,
                                cacheCreationTokens: 0,
                                credits: 0,
                                estimatedCost: 0.18,
                            },
                        },
                        recordedCallIds: [c1Step.callId, c2Step.callId, c1Legacy.callId],
                        recordedCalls: [c1Step, c2Step, c1Legacy],
                    },
                },
                settled: [],
            };

            const restored = DailyLedger.restore(corruptedState);
            const bucket = restored.getLiveDaySnapshot().accounts['alice@corp.com'];
            expect(bucket.totalCalls).toBe(2);
            expect(bucket.totalInputTokens).toBe(9_000);
            expect(bucket.totalOutputTokens).toBe(1_200);
            expect(bucket.totalEstimatedCost).toBeCloseTo(0.13, 6);
            expect(bucket.recordedCalls.map(c => c.callId)).toEqual([c1Step.callId, c2Step.callId]);
            expect(bucket.recordedCallIds).toEqual([c1Step.callId, c2Step.callId]);
        });

        it('#8b: DailyStore.mergeLateDayCalls persists alias-only Call #1 upgrade so Call #2 with identical tokens is not dropped', () => {
            let persistedState: DailyStoreState | undefined;
            const fakeMemento = {
                get: <T>(_k: string, def: T): T => (persistedState as unknown as T) ?? def,
                update: async (_k: string, val: unknown) => {
                    persistedState = JSON.parse(JSON.stringify(val)) as DailyStoreState;
                },
            };

            const baseCycle: DailyCycleEntry = {
                startTime: '2026-12-03T10:00:00.000Z',
                endTime: '2026-12-03T15:00:00.000Z',
                totalReasoning: 1,
                totalToolCalls: 0,
                totalErrors: 0,
                totalInputTokens: 2_000,
                totalOutputTokens: 400,
                estSteps: 1,
                modelNames: ['Gemini 4 Neon (High)'],
                gmTotalCalls: 1,
                gmTotalTokens: 2_400,
                gmTotalAllTokens: 2_400,
                estimatedCost: 0.05,
                accountEmail: 'alice@corp.com',
                recordedCallIds: ['c1|exec%3Alate-turn'],
            };
            persistedState = {
                version: 1,
                records: {
                    '2026-12-03': {
                        date: '2026-12-03',
                        cycles: [baseCycle],
                    },
                },
            };

            const store1 = new DailyStore();
            store1.init(fakeMemento);
            const call1Qualified: DailyMergedLateCall = {
                callId: 'c1|exec%3Alate-turn%7Cstep%3A1',
                createdAt: '2026-12-03T12:00:00.000Z',
                createdAtMs: Date.parse('2026-12-03T12:00:00.000Z'),
                modelId: 'MODEL_PLACEHOLDER_M532',
                modelKey: 'Gemini 4 Neon (High)',
                inputTokens: 2_000,
                outputTokens: 400,
                thinkingTokens: 100,
                cacheReadTokens: 0,
                cacheCreationTokens: 0,
                credits: 0,
                estimatedCost: 0.05,
                accountEmail: 'alice@corp.com',
                execStepOrdinal: 0,
            };

            // Flush 1: Call #1 alone -> alias upgrade only (appliedCalls = 0), MUST persist!
            const res1 = store1.mergeLateDayCalls('2026-12-03', [call1Qualified]);
            expect(res1.appliedCalls).toBe(0);
            expect(res1.persisted).toBe(true);

            // Reload fresh DailyStore from persistedMemento and flush Call #2 (even with identical tokens!)
            const store2 = new DailyStore();
            store2.init(fakeMemento);
            const call2Qualified: DailyMergedLateCall = {
                ...call1Qualified,
                callId: 'c1|exec%3Alate-turn%7Cstep%3A2',
                execStepOrdinal: 1,
            };
            const res2 = store2.mergeLateDayCalls('2026-12-03', [call2Qualified]);
            expect(res2.appliedCalls).toBe(1);
            expect(store2.getRecord('2026-12-03')?.cycles[0].gmTotalCalls).toBe(2);
        });

        it('#8c: GMTracker.restore clears post-baseline duplicate bare exec:<E> on baseline-straddling turns & Step #2 never steals skipped Step #1 legacy slot', () => {
            // 1. Baseline-straddling turn in GMTracker.restore (baseline = 1, idx 0 pre-baseline & idx 1 post-baseline share exec:straddle)
            const baseState = new GMTracker().serialize();
            const restoredTracker = GMTracker.restore({
                ...baseState,
                callBaselines: { 'conv-straddle': 1 },
                ledgerPositions: { 'conv-straddle': 2 },
                ledgerCallIdentities: { 'conv-straddle': ['exec:straddle', 'exec:straddle'] },
            }) as unknown as {
                _ledgerPositions: Map<string, number>;
            };
            expect(restoredTracker._ledgerPositions.get('conv-straddle')).toBe(1);

            // 2. Step #2 with identical tokens & timestamp must NEVER claim Step #1's bare legacy slot when execStepOrdinal > 0
            const ledger = new DailyLedger('2026-12-04', 'app');
            const step1 = makeGMCall({
                executionId: 'equal-tok-turn',
                stepIndices: [1],
                inputTokens: 5_000,
                outputTokens: 300,
                createdAt: '2026-12-04T09:00:00.000Z',
            });
            ledger.recordCallsDetailed([{
                call: step1,
                dedupKey: 'conv-eq|exec%3Aequal-tok-turn',
                cascadeId: 'conv-eq',
            }]);
            expect(ledger.getLiveDaySnapshot().accounts['alice@corp.com'].totalCalls).toBe(1);

            // Tracker cursor skipped Step #1 and submits Step #2 (execStepOrdinal = 1) with identical tokens
            const step2SameTokens = makeGMCall({
                executionId: 'equal-tok-turn',
                stepIndices: [2],
                inputTokens: 5_000,
                outputTokens: 300,
                createdAt: '2026-12-04T09:00:00.000Z',
            });
            const step2Res = ledger.recordCallsDetailed([{
                call: step2SameTokens,
                dedupKey: ledgerDedupKey('conv-eq', step2SameTokens),
                cascadeId: 'conv-eq',
                callIndex: 1,
                execStepOrdinal: 1,
            }]);
            expect(step2Res.added).toBe(1);
            expect(ledger.getLiveDaySnapshot().accounts['alice@corp.com'].totalCalls).toBe(2);
        });

        it('#8d: DurableState mergeDailyLedgerState3Way reconciles active step-qualified Call #1 against ID-only settled bare exec:<E>', () => {
            const cutoffMs = Date.parse('2026-12-04T10:00:00.000Z');
            const diskWithIdOnlySettled = {
                version: 1,
                dateKey: '2026-12-04',
                accounts: {},
                settled: [{
                    settledAt: '2026-12-04T10:00:05.000Z',
                    settledCutoffTime: cutoffMs,
                    accountEmail: 'alice@corp.com',
                    poolModelIds: ['MODEL_PLACEHOLDER_M532'],
                    poolModelLabels: ['Gemini 4 Neon (High)'],
                    totalCalls: 1,
                    totalInputTokens: 2_000,
                    totalOutputTokens: 400,
                    totalThinkingTokens: 100,
                    totalCacheRead: 0,
                    totalCacheCreation: 0,
                    totalCredits: 0,
                    totalEstimatedCost: 0.10,
                    modelCalls: { 'Gemini 4 Neon (High)': 1 },
                    recordedCallIds: ['c1|exec%3Aid-only-turn'],
                }],
            };

            const c1Active = makeLedgerRecordedCall({
                callId: 'c1|exec%3Aid-only-turn%7Cstep%3A1',
                createdAt: '2026-12-04T09:55:00.000Z',
                createdAtMs: Date.parse('2026-12-04T09:55:00.000Z'),
                execStepOrdinal: 0,
            });
            const c2Active = makeLedgerRecordedCall({
                callId: 'c1|exec%3Aid-only-turn%7Cstep%3A2',
                createdAt: '2026-12-04T09:56:00.000Z',
                createdAtMs: Date.parse('2026-12-04T09:56:00.000Z'),
                execStepOrdinal: 1,
            });
            const localWithQualifiedActive = {
                version: 1,
                dateKey: '2026-12-04',
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: 2,
                        totalInputTokens: 4_000,
                        totalOutputTokens: 800,
                        totalThinkingTokens: 200,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 0.20,
                        modelStats: {
                            'Gemini 4 Neon (High)': {
                                calls: 2,
                                inputTokens: 4_000,
                                outputTokens: 800,
                                thinkingTokens: 200,
                                cacheReadTokens: 0,
                                cacheCreationTokens: 0,
                                credits: 0,
                                estimatedCost: 0.20,
                            },
                        },
                        recordedCallIds: [c1Active.callId, c2Active.callId],
                        recordedCalls: [c1Active, c2Active],
                    },
                },
                settled: [],
            };

            const merged = mergeDailyLedgerState3Way(
                undefined,
                diskWithIdOnlySettled,
                localWithQualifiedActive,
            ) as unknown as DailyLedgerState;

            expect(merged.settled).toHaveLength(1);
            expect(merged.settled[0].totalCalls).toBe(1);
            expect(merged.accounts['alice@corp.com'].totalCalls).toBe(1);
            expect(merged.accounts['alice@corp.com'].recordedCalls.map(c => c.callId)).toEqual([c2Active.callId]);
        });
    });

    describe('#9 (P1): GMTracker.reset() baselines hydrated conversations at live calls.length after branch rewind', () => {
        it('clamps pre-rewind lifetimeCalls so post-midnight calls at indices 3..9 are never hidden', () => {
            const tracker = new GMTracker() as unknown as {
                _cache: Map<string, GMConversationData>;
                _callBaselines: Map<string, number>;
                reset: GMTracker['reset'];
                getNewCallsSinceLastRecord: GMTracker['getNewCallsSinceLastRecord'];
            };
            const nowIso = new Date().toISOString();

            const rewoundCalls = [0, 1, 2].map(idx => makeGMCall({
                executionId: `pre-midnight-${idx}`,
                stepIndices: [idx + 1],
                createdAt: nowIso,
            }));
            tracker._cache.set('conv-rewind', makeConversationData('conv-rewind', rewoundCalls, 10));
            tracker._cache.set('conv-stub', makeConversationData('conv-stub', [], 5));

            tracker.reset();
            expect(tracker._callBaselines.get('conv-rewind')).toBe(3);
            expect(tracker._callBaselines.get('conv-stub')).toBe(5);

            const postMidnightCalls = [
                ...rewoundCalls,
                ...[3, 4, 5].map(idx => makeGMCall({
                    executionId: `post-midnight-${idx}`,
                    stepIndices: [idx + 1],
                    createdAt: nowIso,
                })),
            ];
            tracker._cache.set('conv-rewind', makeConversationData('conv-rewind', postMidnightCalls));
            const newEntries = tracker.getNewCallsSinceLastRecord();
            expect(newEntries.entries).toHaveLength(3);
            expect(newEntries.entries.map(e => e.call.executionId)).toEqual([
                'post-midnight-3',
                'post-midnight-4',
                'post-midnight-5',
            ]);
        });
    });

    describe('#10 (P1): Undated & ownerless calls in collectPoolCallsForQuotaCap / observeQuotaCapFromTelemetry', () => {
        it('rejects undated calls lacking proven >= startedAtMs bounds, blocks ownerless cross-account bleed, and canonicalizes mutable index callIds', () => {
            const est = new QuotaCapEstimator();
            const cycleStartMs = Date.parse('2026-12-04T10:00:00.000Z');
            const resetIso = new Date(cycleStartMs + 5 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            est.observe({
                ...key,
                remainingFraction: 1.0,
                resetTime: resetIso,
                isFreshReset: true,
                observedAtMs: cycleStartMs,
                calls: [],
            });

            const gmSummary: GMSummary = {
                conversations: [
                    makeConversationData('conv-mixed', [
                        makeGMCall({ executionId: 'ancient-undated', stepIndices: [1], createdAt: '', accountEmail: 'alice@corp.com' }),
                        makeGMCall({ executionId: 'ancient-dated', stepIndices: [2], createdAt: new Date(cycleStartMs - 3600_000).toISOString(), accountEmail: 'alice@corp.com' }),
                        makeGMCall({ executionId: 'in-cycle-dated-1', stepIndices: [3], createdAt: new Date(cycleStartMs + 10_000).toISOString(), accountEmail: 'alice@corp.com' }),
                        makeGMCall({ executionId: 'in-cycle-sandwiched-undated', stepIndices: [4], createdAt: '', accountEmail: 'alice@corp.com' }),
                        makeGMCall({ executionId: 'in-cycle-dated-2', stepIndices: [5], createdAt: new Date(cycleStartMs + 20_000).toISOString(), accountEmail: 'alice@corp.com' }),
                    ]),
                    makeConversationData('conv-standalone-undated', [
                        makeGMCall({ executionId: 'unbounded-undated', stepIndices: [1], createdAt: '', accountEmail: 'alice@corp.com' }),
                    ]),
                    makeConversationData('conv-ownerless', [
                        makeGMCall({ executionId: 'ownerless-call', stepIndices: [1], createdAt: new Date(cycleStartMs + 15_000).toISOString(), accountEmail: '' }),
                    ]),
                ],
                totalCalls: 7,
                totalInputTokens: 14_000,
                totalOutputTokens: 2_800,
                totalThinkingTokens: 700,
                totalResponseTokens: 2_100,
                totalCacheRead: 0,
                totalCacheCreation: 0,
                totalCredits: 0,
                modelBreakdown: {},
                fetchedAt: cycleStartMs + 30_000,
                totalSteps: 14,
                totalCoveredSteps: 7,
                overallCoverage: 1,
                totalRetries: 0,
                totalRetryTokens: 0,
                totalRetryCredits: 0,
                retryBreakdown: {},
                toolUsage: {},
                promptSectionTitles: [],
                contextGrowth: [],
                recentErrors: [],
                uniqueErrors: [],
                subagentSpawns: 0,
            };

            const mutableIndexDuplicate = makeLedgerRecordedCall({
                callId: 'conv-mixed:0|exec%3Ain-cycle-dated-1%7Cstep%3A3',
                createdAt: new Date(cycleStartMs + 10_000).toISOString(),
                createdAtMs: cycleStartMs + 10_000,
                estimatedCost: 2.0,
                account: 'alice@corp.com',
            });

            observeQuotaCapFromTelemetry({
                estimator: est,
                account: 'alice@corp.com',
                quotaSummary: parseUserQuotaSummary({
                    groups: [{
                        displayName: 'Gemini Models',
                        buckets: [{
                            bucketId: 'gemini-5h',
                            window: '5h',
                            displayName: '5h',
                            remainingFraction: 0.94,
                            resetTime: resetIso,
                        }],
                    }],
                }),
                dailyLedger: {
                    active: [{
                        accountEmail: 'alice@corp.com',
                        totalCalls: 1,
                        totalInputTokens: 2_000,
                        totalOutputTokens: 400,
                        totalThinkingTokens: 100,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 2.0,
                        modelStats: {},
                        recordedCallIds: [mutableIndexDuplicate.callId],
                        recordedCalls: [mutableIndexDuplicate],
                    }],
                    settled: [],
                },
                gmSummary,
                nowMs: cycleStartMs + 30_000,
            });

            const active = est.getActiveCycle(key)!;
            // Exactly 3 calls accepted: in-cycle-dated-1 (deduped across :0| and canonical!), in-cycle-sandwiched-undated, in-cycle-dated-2!
            expect(active.seenCallIds).toHaveLength(3);
            expect(active.pairedCostUsd).toBeGreaterThan(0);
        });
    });

    describe('#11 & #5 (P1): agy usage account verification, single-flight scope isolation & calibrate payload privacy', () => {
        it('keeps email-less single-account CLI output unverified, isolates concurrent caller scopes, and redacts estimatorAccountKey by default', async () => {
            const unverifiedSingle = resolveAgyUsageAccountScope({
                knownAccountCount: 1,
                activeAccountEmail: 'alice@corp.com',
            });
            expect(unverifiedSingle.accountVerified).toBe(false);
            expect(unverifiedSingle.estimatorAccountKey).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);

            const mockExec: AgyExecFileLike = (_f, _a, _o, cb) => {
                setTimeout(() => {
                    cb(null, JSON.stringify({
                        groups: [{
                            displayName: 'Gemini Models',
                            buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.75, resetTime: '2026-12-04T15:00:00Z' }],
                        }],
                    }), '');
                }, 15);
            };
            const runner = createAgyUsageCliRunner({
                platform: 'darwin',
                explicitBinaryPath: '/usr/local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                execFileImpl: mockExec,
            });

            const [callerVerifiedAlice, callerUnverifiedBob] = await Promise.all([
                runner.run({ trigger: 'manual', activeAccountEmail: 'alice@corp.com', accountVerified: true }),
                runner.run({ trigger: 'auto_fallback', activeAccountEmail: 'bob@corp.com', knownAccountCount: 1 }),
            ]);
            expect(callerVerifiedAlice.accountVerified).toBe(true);
            expect(callerVerifiedAlice.estimatorAccountKey).toBe('alice@corp.com');
            expect(callerUnverifiedBob.accountVerified).toBe(false);
            expect(callerUnverifiedBob.estimatorAccountKey).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);
            callerVerifiedAlice.summary!.groups[0].buckets[0].remainingFraction = 0.11;
            expect(callerUnverifiedBob.summary!.groups[0].buckets[0].remainingFraction).toBe(0.75);

            // formatCalibrateAgyUsageActionPayload fails closed (redacts raw email even when options omitted!)
            const payloadNoOpts = formatCalibrateAgyUsageActionPayload(callerVerifiedAlice);
            expect(payloadNoOpts.estimatorAccountKey).not.toContain('alice@corp.com');
            expect(payloadNoOpts.estimatorAccountKey).toBe('****@redacted');

            const payloadMaskedWithHandle = formatCalibrateAgyUsageActionPayload(callerVerifiedAlice, {
                privacyMasked: true,
                accountHandle: 'Account #1',
            });
            expect(payloadMaskedWithHandle.estimatorAccountKey).toBe('Account #1');
        });
    });

    describe('#12 (P2): Idle 5s poll never marks QuotaCapStateCoordinator dirty while preserving 2h offline gap detection', () => {
        it('performs zero disk updates on unchanged 5s polls and still detects >2h offline gaps', async () => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cap-thrash-'));
            tmpDirs.push(dir);
            const durable = new DurableState({ stateFilePath: path.join(dir, 'state-v1.json') });
            const coordinator = new QuotaCapStateCoordinator(durable);

            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const resetIso = new Date(t0 + 5 * 3600_000).toISOString();
            const summary = parseUserQuotaSummary({
                groups: [{
                    displayName: 'Gemini Models',
                    buckets: [{
                        bucketId: 'gemini-5h',
                        window: '5h',
                        displayName: '5h',
                        remainingFraction: 0.85,
                        resetTime: resetIso,
                    }],
                }],
            })!;

            observeQuotaCapFromTelemetry({
                estimator: coordinator.estimator,
                account: 'alice@corp.com',
                quotaSummary: summary,
                nowMs: t0,
            });
            expect(coordinator.persistIfDirty(durable)).toBe(true);
            expect(coordinator.persistIfDirty(durable)).toBe(false);

            const updateSpy = vi.spyOn(durable, 'updateQuotaCapState');
            for (let i = 1; i <= 10; i++) {
                observeQuotaCapFromTelemetry({
                    estimator: coordinator.estimator,
                    account: 'alice@corp.com',
                    quotaSummary: summary,
                    nowMs: t0 + i * 5_000,
                });
                expect(coordinator.persistIfDirty(durable)).toBe(false);
            }
            expect(updateSpy).toHaveBeenCalledTimes(0);

            // Advance 3 hours (> 2h OFFLINE_GAP_MS) from last runtime poll and drop fraction to 0.70 with a call -> must mark offline gap unattributed!
            const afterGapMs = t0 + 50_000 + 3 * 3600_000;
            observeQuotaCapFromTelemetry({
                estimator: coordinator.estimator,
                account: 'alice@corp.com',
                quotaSummary: parseUserQuotaSummary({
                    groups: [{
                        displayName: 'Gemini Models',
                        buckets: [{
                            bucketId: 'gemini-5h',
                            window: '5h',
                            displayName: '5h',
                            remainingFraction: 0.70,
                            resetTime: resetIso,
                        }],
                    }],
                }),
                gmSummary: {
                    conversations: [makeConversationData('c-gap', [
                        makeGMCall({
                            executionId: 'gap-call',
                            stepIndices: [1],
                            createdAt: new Date(afterGapMs - 5_000).toISOString(),
                            accountEmail: 'alice@corp.com',
                        }),
                    ])],
                    totalCalls: 1, totalInputTokens: 2000, totalOutputTokens: 400, totalThinkingTokens: 100,
                    totalResponseTokens: 300, totalCacheRead: 0, totalCacheCreation: 0, totalCredits: 0,
                    modelBreakdown: {}, fetchedAt: afterGapMs, totalSteps: 2, totalCoveredSteps: 1, overallCoverage: 1,
                    totalRetries: 0, totalRetryTokens: 0, totalRetryCredits: 0, retryBreakdown: {}, toolUsage: {},
                    promptSectionTitles: [], contextGrowth: [], recentErrors: [], uniqueErrors: [], subagentSpawns: 0,
                },
                nowMs: afterGapMs,
            });
            expect(coordinator.persistIfDirty(durable)).toBe(true);
            const active = coordinator.estimator.getActiveCycle({ account: 'alice@corp.com', pool: 'gemini', window: '5h' })!;
            expect(active.unattributedBurnFraction).toBeCloseTo(0.15, 6);
        });
    });

    describe('#13 (P2): CliUsageScanner stepless .db rows, multi-step .jsonl retention & null stepIndices guard', () => {
        it('disambiguates stepless .db rows by rowIdx, retains later .jsonl steps for same executionId, and rejects null/empty stepIndices', () => {
            const root = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-cli-fix13-'));
            tmpDirs.push(root);
            const convDir = path.join(root, 'conversations');
            const brainDir = path.join(root, 'brain', 'sess-13', '.system_generated', 'logs');
            fs.mkdirSync(convDir, { recursive: true });
            fs.mkdirSync(brainDir, { recursive: true });

            const tsSec = Math.floor(new Date(2026, 11, 4, 11, 0, 0).getTime() / 1000);
            const steplessDb0 = buildGenMetadataBlob({
                executionId: 'stepless-db-turn',
                stepIndices: [],
                inputTokens: 1_000,
                outputTokens: 100,
                createdAtSec: tsSec,
            });
            const steplessDb1 = buildGenMetadataBlob({
                executionId: 'stepless-db-turn',
                stepIndices: [],
                inputTokens: 2_000,
                outputTokens: 200,
                createdAtSec: tsSec + 5,
            });
            expect(decodeCliGenMetadataBlob(steplessDb0, 'sess-13', 0, 0)?.dedupKey).toBe('exec:stepless-db-turn|row:0');
            expect(decodeCliGenMetadataBlob(steplessDb1, 'sess-13', 1, 0)?.dedupKey).toBe('exec:stepless-db-turn|row:1');

            const mixedDbStep1 = buildGenMetadataBlob({
                executionId: 'mixed-turn',
                stepIndices: [1],
                inputTokens: 3_000,
                outputTokens: 300,
                createdAtSec: tsSec + 10,
            });

            fs.writeFileSync(path.join(convDir, 'sess-13.db'), 'SQLite format 3\0');
            fs.writeFileSync(path.join(brainDir, 'transcript.jsonl'), [
                JSON.stringify({
                    execution_id: 'mixed-turn',
                    step_indices: [1],
                    created_at: new Date((tsSec + 10) * 1000).toISOString(),
                    model: 'gemini-4-neon-high',
                    usage: { input_tokens: 3_000, output_tokens: 300 },
                }),
                JSON.stringify({
                    execution_id: 'mixed-turn',
                    step_indices: [2],
                    created_at: new Date((tsSec + 12) * 1000).toISOString(),
                    model: 'gemini-4-neon-high',
                    usage: { input_tokens: 4_000, output_tokens: 400 },
                }),
                JSON.stringify({
                    execution_id: 'null-step-turn',
                    step_indices: [null, '', false],
                    created_at: new Date((tsSec + 20) * 1000).toISOString(),
                    model: 'gemini-4-neon-high',
                    usage: { input_tokens: 5_000, output_tokens: 500 },
                }),
                JSON.stringify({
                    execution_id: 'null-step-turn',
                    step_index: null,
                    created_at: new Date((tsSec + 25) * 1000).toISOString(),
                    model: 'gemini-4-neon-high',
                    usage: { input_tokens: 6_000, output_tokens: 600 },
                }),
            ].join('\n'), 'utf8');

            const scanner = new CliUsageScanner();
            const res = scanner.scan({
                cliRootDir: root,
                now: new Date(2026, 11, 4, 12, 0, 0),
                sqliteOpen: () => ({
                    prepare: (sql: string) => ({
                        all: () => (sql.includes('gen_metadata')
                            ? [
                                { idx: 0, data: steplessDb0 },
                                { idx: 1, data: steplessDb1 },
                                { idx: 2, data: mixedDbStep1 },
                            ]
                            : []),
                    }),
                    close: () => {},
                }),
            });

            expect(res.days).toHaveLength(1);
            expect(res.days[0].calls).toBe(6);
            expect(res.days[0].inputTokens).toBe(1_000 + 2_000 + 3_000 + 4_000 + 5_000 + 6_000);
        });
    });

    describe('#15 (P2): Independent model pools (model:<id> / family:<x>) pair spend cleanly', () => {
        it('normalizes independent model pool keys and pairs spend against standalone model quotas', () => {
            const est = new QuotaCapEstimator();
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const resetIso = new Date(t0 + 5 * 3600_000).toISOString();

            const standaloneConfig: ModelConfig = {
                model: 'MODEL_IMAGEN_3_FAST',
                label: 'Imagen 3 Fast',
                supportsImages: true,
                allowedTiers: [],
                mimeTypeCount: 0,
                isRecommended: false,
                supportedMimeTypes: [],
                quotaInfo: {
                    remainingFraction: 0.90,
                    resetTime: resetIso,
                },
            };

            expect(resolveQuotaCapPoolForCall('MODEL_IMAGEN_3_FAST', undefined, 'Imagen 3 Fast')).toBe('model:model_imagen_3_fast');
            expect(resolveQuotaCapPoolForCall('image:MODEL_IMAGEN_3_FAST', undefined, 'Imagen 3 Fast')).toBe('model:model_imagen_3_fast');

            observeQuotaCapFromTelemetry({
                estimator: est,
                account: 'alice@corp.com',
                configs: [standaloneConfig],
                nowMs: t0,
            });

            const standaloneCall = makeLedgerRecordedCall({
                callId: 'c-img|exec%3Aimg-1%7Cstep%3A1',
                modelId: 'MODEL_IMAGEN_3_FAST',
                modelKey: 'Imagen 3 Fast',
                createdAt: new Date(t0 + 5_000).toISOString(),
                createdAtMs: t0 + 5_000,
                estimatedCost: 2.5,
                account: 'alice@corp.com',
            });

            observeQuotaCapFromTelemetry({
                estimator: est,
                account: 'alice@corp.com',
                configs: [{
                    ...standaloneConfig,
                    quotaInfo: { remainingFraction: 0.65, resetTime: resetIso },
                }],
                dailyLedger: {
                    active: [{
                        accountEmail: 'alice@corp.com',
                        totalCalls: 1,
                        totalInputTokens: 2000,
                        totalOutputTokens: 400,
                        totalThinkingTokens: 0,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 2.5,
                        modelStats: {},
                        recordedCallIds: [standaloneCall.callId],
                        recordedCalls: [standaloneCall],
                    }],
                    settled: [],
                },
                nowMs: t0 + 10_000,
            });

            const proj = est.project({ account: 'alice@corp.com', pool: 'model:model_imagen_3_fast', window: '5h' });
            expect(proj.pairedCostUsd).toBeCloseTo(2.5, 6);
            expect(proj.pairedBurnFraction).toBeCloseTo(0.25, 6);
            expect(proj.impliedCapUsd).toBeCloseTo(10.0, 5);
        });
    });

    describe('#16 & #17 (P2): Windows (x86) .cmd/.bat paths, structured secret scrubbing & empty-bucket rejection', () => {
        it('accepts Program Files (x86) .cmd/.bat shims, blocks shell metacharacters, scrubs key=value secrets, and rejects empty-bucket payloads', async () => {
            const x86Cmd = 'C:\\Program Files (x86)\\Antigravity\\bin\\agy.cmd';
            const corpBat = 'C:\\Users\\Alice (Corp)\\AppData\\Local\\bin\\agy.bat';
            expect(isSafeAgyBinaryPath(x86Cmd, 'win32')).toBe(true);
            expect(isSafeAgyBinaryPath(corpBat, 'win32')).toBe(true);
            for (const bad of ['&', '|', ';', '<', '>', '^', '%', '!', '"', '`']) {
                expect(isSafeAgyBinaryPath(`C:\\Program Files (x86)\\bad${bad}dir\\agy.cmd`, 'win32')).toBe(false);
            }

            const resolvedBat = resolveAgyCliBinary({
                platform: 'win32',
                explicitBinaryPath: corpBat,
                existsSync: () => true,
                isExecutableFile: () => true,
            });
            expect(resolvedBat?.isWindowsCmdShim).toBe(true);

            const dirtyDiag = [
                'refresh_token=1//0gSecretRefreshTokenValue',
                'client_secret: "GOCSPX-super-secret"',
                '{"api_key":"secret_json_api_key","access_token":"tok_abc123"}',
                'https://oauth2:myPassw0rd@api.example.com/v1?api_key=querySecret99',
            ].join(' ');
            const scrubbed = redactCliDiagnosticText(dirtyDiag, 500);
            expect(scrubbed).not.toContain('1//0gSecretRefreshTokenValue');
            expect(scrubbed).not.toContain('GOCSPX-super-secret');
            expect(scrubbed).not.toContain('secret_json_api_key');
            expect(scrubbed).not.toContain('tok_abc123');
            expect(scrubbed).not.toContain('myPassw0rd');
            expect(scrubbed).not.toContain('querySecret99');

            expect(parseUserQuotaSummary({
                groups: [{ displayName: 'Gemini Models', buckets: [] }],
            })).toBeNull();
            expect(parseUserQuotaSummary({
                groups: [{ displayName: 'Gemini Models', buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 'not-a-number' }] }],
            })).toBeNull();

            const emptyGroupCliRes = await runAgyUsageOnce({
                platform: 'win32',
                env: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
                explicitBinaryPath: x86Cmd,
                existsSync: () => true,
                isExecutableFile: () => true,
                execFileImpl: (_f, _a, _o, cb) => cb(null, JSON.stringify({
                    groups: [{ displayName: 'Gemini Models', buckets: [] }],
                }), ''),
            });
            expect(emptyGroupCliRes.ok).toBe(false);
            expect(emptyGroupCliRes.status).toBe('unrecognized_schema');
        });
    });

    describe('#21 (P2): Per-entry 10m pending expiry, offline-gap rollover order & out-of-range settledAtMs guard', () => {
        it('expires stale >10m pending entries individually, checks >2h offline gap before pairing on rollover, and guards out-of-range timestamps', () => {
            const est = new QuotaCapEstimator();
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const reset1Iso = new Date(t0 + 5 * 3600_000).toISOString();
            const reset2Iso = new Date(t0 + 10 * 3600_000).toISOString();
            const key = { account: 'a@b.com', pool: 'gemini', window: '5h' as const };

            // 1. Per-entry 10m expiry in steady-state (<1.0): call A at t=0 ($5) + call B at t=9m ($2), quota drops at t=11m
            est.observe({ ...key, remainingFraction: 0.90, resetTime: reset1Iso, observedAtMs: t0, calls: [] });
            est.observe({
                ...key, remainingFraction: 0.90, resetTime: reset1Iso, observedAtMs: t0 + 1_000,
                calls: [{ callId: 'old-call', costUsd: 5.0, isPriced: true, timestampMs: t0 + 1_000 }],
            });
            est.observe({
                ...key, remainingFraction: 0.90, resetTime: reset1Iso, observedAtMs: t0 + 9 * 60_000,
                calls: [{ callId: 'fresh-call', costUsd: 2.0, isPriced: true, timestampMs: t0 + 9 * 60_000 }],
            });
            est.observe({
                ...key, remainingFraction: 0.88, resetTime: reset1Iso, observedAtMs: t0 + 11 * 60_000,
                calls: [],
            });

            const proj1 = est.project(key);
            expect(proj1.pairedCostUsd).toBeCloseTo(2.0, 6);
            expect(proj1.pairedBurnFraction).toBeCloseTo(0.02, 6);
            expect(proj1.impliedCapUsd).toBeCloseTo(100.0, 4);

            // 2. Offline-gap rollover order: go offline 3h (> 2h), advance resetEpoch, observe 0.90 with a $10 call -> MUST NOT pair 1-0.90!
            const rolloverAfter3h = t0 + 11 * 60_000 + 3 * 3600_000;
            est.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: reset2Iso,
                observedAtMs: rolloverAfter3h,
                calls: [{ callId: 'post-gap-call', costUsd: 10.0, isPriced: true, timestampMs: rolloverAfter3h - 5_000 }],
            });
            const activeAfterGapRollover = est.getActiveCycle(key)!;
            expect(activeAfterGapRollover.anchoredFromFreshReset).toBe(false);
            expect(activeAfterGapRollover.anchorFraction).toBeCloseTo(0.90, 6);
            expect(activeAfterGapRollover.pairedBurnFraction).toBe(0);
            expect(activeAfterGapRollover.pairedCostUsd).toBe(0);

            // 3. Out-of-range settledAtMs (> 8.64e15 Date max) never throws RangeError and sanitizes cleanly
            const normalized = normalizePersistedState({
                version: 1,
                activeCycles: {},
                pinnedBaselines: {},
                settledCycles: {
                    'a@b.com|gemini|5h': [{
                        resetEpoch: t0 + 5 * 3600_000,
                        settledAtMs: 9e16,
                        pairedCostUsd: 10,
                        pairedBurnFraction: 0.2,
                        impliedCapUsd: 50,
                        confidence: 'calibrated',
                        cacheHitPct: null,
                        outputSharePct: null,
                        dominantModel: null,
                        contaminated: null,
                    }],
                },
            });
            const settledCycle = normalized.settledCycles['a@b.com|gemini|5h'][0];
            expect(() => new Date(settledCycle.settledAtMs).toISOString()).not.toThrow();
            expect(settledCycle.settledAtMs).toBe(t0 + 5 * 3600_000);
        });
    });
});

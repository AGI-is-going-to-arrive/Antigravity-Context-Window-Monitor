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
    LIVENESS_HEARTBEAT_INTERVAL_MS,
    QuotaCapEstimator,
    mergeQuotaCapState3Way,
    normalizePersistedState,
} from '../src/core/quota-cap-estimator';
import {
    QuotaCapStateCoordinator,
    collectPoolCallsForQuotaCap,
    formatCalibrateAgyUsageActionPayload,
    observeQuotaCapFromTelemetry,
    redactQuotaCapSummaryForPrivacy,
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
import { flushLateDaysToDailyStoreAsync } from '../src/daily-archival';
import { buildQuotaCapUiSummary } from '../src/monitor-overview';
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
        ...(overrides.accountInferred !== undefined ? { accountInferred: overrides.accountInferred } : {}),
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
        ...(overrides.ttftSeconds !== undefined ? { ttftSeconds: overrides.ttftSeconds } : {}),
        ...(overrides.streamingSeconds !== undefined ? { streamingSeconds: overrides.streamingSeconds } : {}),
        ...(overrides.account !== undefined ? { account: overrides.account } : { account: 'alice@corp.com' }),
        ...(overrides.surface !== undefined ? { surface: overrides.surface } : {}),
        ...(overrides.workspace !== undefined ? { workspace: overrides.workspace } : {}),
        ...(overrides.authority !== undefined ? { authority: overrides.authority } : {}),
        ...(overrides.cascadeId !== undefined ? { cascadeId: overrides.cascadeId } : {}),
        ...(overrides.execStepOrdinal !== undefined ? { execStepOrdinal: overrides.execStepOrdinal } : {}),
        ...(overrides.unpriced !== undefined ? { unpriced: overrides.unpriced } : {}),
        ...(overrides.accountInferred !== undefined ? { accountInferred: overrides.accountInferred } : {}),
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
            const t0 = new Date(2026, 11, 4, 9, 0, 0).getTime();
            vi.useFakeTimers({ toFake: ['Date'] });
            try {
                vi.setSystemTime(t0 + 60_000);
                const ledger = new DailyLedger('2026-12-04', 'app');
                const m530Call = makeGMCall({
                    executionId: 'teamwork-m530',
                    stepIndices: [2],
                    model: 'MODEL_PLACEHOLDER_M530',
                    modelDisplay: 'Gemini 4 Hydrogen Tiered (High)',
                    responseModel: 'gemini-4-hydrogen-tiered-high',
                    createdAt: new Date(t0).toISOString(),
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

                const cutoffMs = t0 + 30 * 60_000;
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
            } finally {
                vi.useRealTimers();
            }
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
            const tStep = new Date(2026, 11, 4, 9, 0, 0).getTime();
            vi.useFakeTimers({ toFake: ['Date'] });
            try {
                vi.setSystemTime(tStep + 60_000);
                const ledger = new DailyLedger('2026-12-04', 'app');
                const step1 = makeGMCall({
                    executionId: 'equal-tok-turn',
                    stepIndices: [1],
                    inputTokens: 5_000,
                    outputTokens: 300,
                    createdAt: new Date(tStep).toISOString(),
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
                    createdAt: new Date(tStep).toISOString(),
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
            } finally {
                vi.useRealTimers();
            }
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
            const durable = new DurableState(path.join(dir, 'state-v1.json'));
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

    // ─── Round-2 Adversarial Delta Regression Suite (#39.1 .. #39.25) ─────────

    describe('Round-2 Codex Adversarial Delta Suite (#39.1 .. #39.25)', () => {
        it('#39.1 & #39.13: disjoint/overlapping peer __rollup__ merges union folded spend accurately (501 + 501 -> $1,002) and equal-ms sibling IDs survive compaction', () => {
            const t0 = Date.parse('2026-12-04T08:00:00.000Z');
            const resetIso = new Date(t0 + 5 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            const hostA = new QuotaCapEstimator();
            const hostB = new QuotaCapEstimator();
            hostA.observe({ ...key, remainingFraction: 1.0, resetTime: resetIso, isFreshReset: true, observedAtMs: t0, calls: [] });
            hostB.observe({ ...key, remainingFraction: 1.0, resetTime: resetIso, isFreshReset: true, observedAtMs: t0, calls: [] });

            // Host A pairs 501 distinct $1 calls; Host B pairs 501 completely disjoint $1 calls (from empty base)
            const callsA = Array.from({ length: 501 }, (_, i) => ({
                callId: `host-a-call-${i}`,
                costUsd: 1.0,
                isPriced: true,
                timestampMs: t0 + 10_000, // all at equal ms to exercise #39.13!
            }));
            const callsB = Array.from({ length: 501 }, (_, i) => ({
                callId: `host-b-call-${i}`,
                costUsd: 1.0,
                isPriced: true,
                timestampMs: t0 + 10_000,
            }));

            hostA.observe({ ...key, remainingFraction: 0.50, resetTime: resetIso, observedAtMs: t0 + 20_000, calls: callsA });
            hostB.observe({ ...key, remainingFraction: 0.50, resetTime: resetIso, observedAtMs: t0 + 20_000, calls: callsB });

            // #39.13: Equal-ms unseen sibling call arriving AFTER >500 compaction must NOT be dropped by watermark!
            hostA.observe({
                ...key,
                remainingFraction: 0.49,
                resetTime: resetIso,
                observedAtMs: t0 + 25_000,
                calls: [...callsA, { callId: 'host-a-sibling-same-ms', costUsd: 1.0, isPriced: true, timestampMs: t0 + 10_000 }],
            });
            expect(hostA.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(502, 6);

            // #39.1: Merge 502 (Host A) + 501 disjoint (Host B) from empty base -> $1,003!
            const mergedDisjoint = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, hostA.serialize(), hostB.serialize()),
            );
            expect(mergedDisjoint.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(1003, 5);

            // Partial overlap: Host C shares 100 calls with Host B + 401 distinct calls -> 501 + 401 = $902
            const hostC = new QuotaCapEstimator();
            hostC.observe({ ...key, remainingFraction: 1.0, resetTime: resetIso, isFreshReset: true, observedAtMs: t0, calls: [] });
            const callsC = [
                ...callsB.slice(0, 100),
                ...Array.from({ length: 401 }, (_, i) => ({
                    callId: `host-c-call-${i}`,
                    costUsd: 1.0,
                    isPriced: true,
                    timestampMs: t0 + 12_000,
                })),
            ];
            hostC.observe({ ...key, remainingFraction: 0.50, resetTime: resetIso, observedAtMs: t0 + 20_000, calls: callsC });
            const mergedPartial = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, hostB.serialize(), hostC.serialize()),
            );
            expect(mergedPartial.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(902, 5);
        });

        it('#39.2: settled-cycle >500-call partial-overlap merge unions per-ID callCosts ($1,001) and callIdsTruncated blocks false strictlyDisjoint summing', () => {
            const t0 = Date.parse('2026-12-04T08:00:00.000Z');
            const reset1Iso = new Date(t0 + 5 * 3600_000).toISOString();
            const reset2Iso = new Date(t0 + 10 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'premium', window: '5h' as const };

            const hostA = new QuotaCapEstimator();
            const hostB = new QuotaCapEstimator();
            hostA.observe({ ...key, remainingFraction: 1.0, resetTime: reset1Iso, isFreshReset: true, observedAtMs: t0, calls: [] });
            hostB.observe({ ...key, remainingFraction: 1.0, resetTime: reset1Iso, isFreshReset: true, observedAtMs: t0, calls: [] });

            const sharedCall = { callId: 'shared-0', costUsd: 1.0, isPriced: true, timestampMs: t0 + 1_000 };
            const callsA = [
                sharedCall,
                ...Array.from({ length: 500 }, (_, i) => ({
                    callId: `settled-a-${i}`,
                    costUsd: 1.0,
                    isPriced: true,
                    timestampMs: t0 + 2_000 + i,
                })),
            ];
            const callsB = [
                sharedCall,
                ...Array.from({ length: 500 }, (_, i) => ({
                    callId: `settled-b-${i}`,
                    costUsd: 1.0,
                    isPriced: true,
                    timestampMs: t0 + 3_000 + i,
                })),
            ];

            hostA.observe({ ...key, remainingFraction: 0.50, resetTime: reset1Iso, observedAtMs: t0 + 20_000, calls: callsA });
            hostB.observe({ ...key, remainingFraction: 0.50, resetTime: reset1Iso, observedAtMs: t0 + 20_000, calls: callsB });
            hostA.observe({ ...key, remainingFraction: 1.0, resetTime: reset2Iso, observedAtMs: t0 + 60_000, calls: [] });
            hostB.observe({ ...key, remainingFraction: 1.0, resetTime: reset2Iso, observedAtMs: t0 + 60_000, calls: [] });

            const merged = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, hostA.serialize(), hostB.serialize()),
            );
            const settled = merged.getSettledHistory(key);
            expect(settled).toHaveLength(1);
            expect(settled[0].pairedCostUsd).toBeCloseTo(1001, 5);

            // Truncated settled cycles without callCosts must NEVER sum via strictlyDisjoint
            const sA = hostA.serialize();
            const sB = hostB.serialize();
            const cA = sA.settledCycles['alice@corp.com|premium|5h'][0];
            const cB = sB.settledCycles['alice@corp.com|premium|5h'][0];
            delete cA.callCosts;
            delete cB.callCosts;
            cA.callIds = ['tail-a-1'];
            cB.callIds = ['tail-b-1'];
            cA.callIdsTruncated = true;
            cB.callIdsTruncated = true;
            const mergedTrunc = mergeQuotaCapState3Way(undefined, sA, sB);
            expect(mergedTrunc.settledCycles['alice@corp.com|premium|5h'][0].pairedCostUsd).toBeCloseTo(501, 5);
        });

        it('#39.3: GMTracker defers RUNNING trailing calls without executionId so mutable archive fingerprints never double-count', () => {
            const tracker = new GMTracker() as unknown as {
                _cache: Map<string, GMConversationData>;
                _lastRunningStatus: Map<string, boolean>;
                getNewCallsSinceLastRecord: GMTracker['getNewCallsSinceLastRecord'];
                markLedgerEntriesRecorded: GMTracker['markLedgerEntriesRecorded'];
            };
            const nowIso = new Date().toISOString();
            const partialNoExec = makeGMCall({
                executionId: '',
                stepIndices: [1],
                inputTokens: 2_000,
                outputTokens: 25,
                thinkingTokens: 0,
                streamingSeconds: 0,
                stopReason: '',
                createdAt: nowIso,
            });
            tracker._cache.set('conv-no-exec', makeConversationData('conv-no-exec', [partialNoExec]));
            tracker._lastRunningStatus.set('conv-no-exec', true);

            expect(tracker.getNewCallsSinceLastRecord().entries).toHaveLength(0);

            const finalizedNoExec = makeGMCall({
                ...partialNoExec,
                outputTokens: 420,
                streamingSeconds: 3.1,
                stopReason: 'STOP_REASON_END_TURN',
            });
            tracker._cache.set('conv-no-exec', makeConversationData('conv-no-exec', [finalizedNoExec]));
            const res = tracker.getNewCallsSinceLastRecord();
            expect(res.entries).toHaveLength(1);
            expect(res.entries[0].call.outputTokens).toBe(420);
            tracker.markLedgerEntriesRecorded(res.entries);
            expect(tracker.getNewCallsSinceLastRecord().entries).toHaveLength(0);
        });

        it('#39.4: mergeDailyLedgerState3Way preserves finalized streaming tokens/cost over stale partial peer snapshots', () => {
            const partialCall = makeLedgerRecordedCall({
                callId: 'c1|exec%3Astream-1%7Cstep%3A2',
                inputTokens: 4_000,
                outputTokens: 100,
                thinkingTokens: 20,
                credits: 1,
                estimatedCost: 0.05,
                streamingSeconds: 0.8,
            });
            const finalizedCall = makeLedgerRecordedCall({
                callId: 'c1|exec%3Astream-1%7Cstep%3A2',
                inputTokens: 4_000,
                outputTokens: 1_000,
                thinkingTokens: 200,
                credits: 5,
                estimatedCost: 0.50,
                streamingSeconds: 3.6,
            });
            const peerExtraCall = makeLedgerRecordedCall({
                callId: 'c2|exec%3Aother-1%7Cstep%3A1',
                inputTokens: 1_000,
                outputTokens: 200,
                thinkingTokens: 0,
                estimatedCost: 0.10,
            });

            const makeState = (calls: LedgerRecordedCall[]): Record<string, unknown> => ({
                version: 1,
                dateKey: '2026-12-04',
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: calls.length,
                        totalInputTokens: calls.reduce((s, c) => s + c.inputTokens, 0),
                        totalOutputTokens: calls.reduce((s, c) => s + c.outputTokens, 0),
                        totalThinkingTokens: calls.reduce((s, c) => s + c.thinkingTokens, 0),
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: calls.reduce((s, c) => s + c.credits, 0),
                        totalEstimatedCost: calls.reduce((s, c) => s + c.estimatedCost, 0),
                        modelStats: {},
                        recordedCallIds: calls.map(c => c.callId),
                        recordedCalls: calls,
                    },
                },
                settled: [],
            });

            const base = makeState([partialCall]);
            const diskStaleWithExtra = makeState([partialCall, peerExtraCall]);
            const localFinalized = makeState([finalizedCall]);

            const merged1 = mergeDailyLedgerState3Way(base, diskStaleWithExtra, localFinalized) as unknown as DailyLedgerState;
            const merged2 = mergeDailyLedgerState3Way(base, localFinalized, diskStaleWithExtra) as unknown as DailyLedgerState;

            for (const m of [merged1, merged2]) {
                const bucket = m.accounts['alice@corp.com'];
                expect(bucket.totalCalls).toBe(2);
                expect(bucket.totalOutputTokens).toBe(1_200);
                expect(bucket.totalCredits).toBe(5);
                expect(bucket.totalEstimatedCost).toBeCloseTo(0.60, 6);
                const target = bucket.recordedCalls.find(c => c.callId === finalizedCall.callId)!;
                expect(target.outputTokens).toBe(1_000);
                expect(target.estimatedCost).toBeCloseTo(0.50, 6);
                expect(target.streamingSeconds).toBeCloseTo(3.6, 6);
            }
        });

        it('#39.5, #39.6, #39.7 & #39.18: execStepOrdinal > 0 never steals bare exec:E across restore, late archival, or mixed settled entries, and breakdowns rebuild cleanly', async () => {
            // 1. #39.5: bare exec:E (Call #1) + qualified exec:E|step:5 (Call #2, execStepOrdinal: 1) with equal tokens -> BOTH survive!
            const bareCall1 = makeLedgerRecordedCall({
                callId: 'c1|exec%3Aord-test',
                inputTokens: 2_000,
                outputTokens: 300,
                estimatedCost: 0.10,
            });
            const stepCall2 = makeLedgerRecordedCall({
                callId: 'c1|exec%3Aord-test%7Cstep%3A5',
                inputTokens: 2_000,
                outputTokens: 300,
                estimatedCost: 0.10,
                execStepOrdinal: 1,
            });
            const restored = DailyLedger.restore({
                version: 1,
                dateKey: '2026-12-04',
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: 2,
                        totalInputTokens: 4_000,
                        totalOutputTokens: 600,
                        totalThinkingTokens: 200,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 0.20,
                        modelStats: {},
                        recordedCallIds: [bareCall1.callId, stepCall2.callId],
                        recordedCalls: [bareCall1, stepCall2],
                    },
                },
                settled: [],
            });
            expect(restored.getLiveDaySnapshot().accounts['alice@corp.com'].totalCalls).toBe(2);

            // 2. #39.18: collapsing $1 bare legacy into $0 unpriced step:1 survivor preserves $1 in surfaceBreakdown & workspaceBreakdown
            const unpricedStep1: LedgerRecordedCall = {
                ...makeLedgerRecordedCall({
                    callId: 'c1|exec%3Aenrich-bd%7Cstep%3A1',
                    estimatedCost: 0,
                    surface: 'app',
                    workspace: '/ws/proj',
                }),
                unpriced: true,
            };
            const pricedLegacy1 = makeLedgerRecordedCall({
                callId: 'c1|exec%3Aenrich-bd',
                estimatedCost: 1.0,
                surface: 'app',
                workspace: '/ws/proj',
            });
            const bdRestored = DailyLedger.restore({
                version: 1,
                dateKey: '2026-12-04',
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        surface: 'app',
                        totalCalls: 2,
                        totalInputTokens: 4_000,
                        totalOutputTokens: 800,
                        totalThinkingTokens: 200,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 1.0,
                        modelStats: {
                            'Gemini 4 Neon (High)': {
                                calls: 2, inputTokens: 4_000, outputTokens: 800, thinkingTokens: 200,
                                cacheReadTokens: 0, cacheCreationTokens: 0, credits: 0, estimatedCost: 1.0,
                            },
                        },
                        surfaceBreakdown: {
                            app: {
                                calls: 2, inputTokens: 4_000, outputTokens: 800, thinkingTokens: 200,
                                cacheReadTokens: 0, cacheCreationTokens: 0, credits: 0, estimatedCost: 1.0,
                            },
                        },
                        workspaceBreakdown: {
                            '/ws/proj': {
                                calls: 2, inputTokens: 4_000, outputTokens: 800, thinkingTokens: 200,
                                cacheReadTokens: 0, cacheCreationTokens: 0, credits: 0,
                                knownCostUsd: 1.0, unpricedCalls: 1,
                                bySurface: {
                                    app: {
                                        calls: 2, inputTokens: 4_000, outputTokens: 800, thinkingTokens: 200,
                                        cacheReadTokens: 0, cacheCreationTokens: 0, credits: 0, estimatedCost: 1.0,
                                    },
                                },
                            },
                        },
                        recordedCallIds: [unpricedStep1.callId, pricedLegacy1.callId],
                        recordedCalls: [unpricedStep1, pricedLegacy1],
                    },
                },
                settled: [],
            });
            const bdBucket = bdRestored.getLiveDaySnapshot().accounts['alice@corp.com'];
            expect(bdBucket.totalCalls).toBe(1);
            expect(bdBucket.totalEstimatedCost).toBeCloseTo(1.0, 6);
            expect(bdBucket.surfaceBreakdown?.app?.estimatedCost).toBeCloseTo(1.0, 6);
            expect(bdBucket.workspaceBreakdown?.['/ws/proj']?.knownCostUsd).toBeCloseTo(1.0, 6);
            expect(bdBucket.workspaceBreakdown?.['/ws/proj']?.unpricedCalls).toBe(0);

            // 3. #39.6: Late archival threads execStepOrdinal: 1 into DailyStore so late Call #2 appends to yesterday's bare exec:E
            let storeData: DailyStoreState = {
                version: 1,
                records: {
                    '2026-12-03': {
                        date: '2026-12-03',
                        cycles: [{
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
                            recordedCallIds: ['conv-y|exec%3Ayesterday-turn'],
                        }],
                    },
                },
            };
            const store = new DailyStore();
            store.init({
                get: <T>(_k: string, def: T): T => (storeData as unknown as T) ?? def,
                update: async (_k: string, v: unknown) => { storeData = JSON.parse(JSON.stringify(v)) as DailyStoreState; },
            });
            const yesterdayLocalEndMs = new Date(2026, 11, 3, 23, 59, 30).getTime();
            const todayLocalAfterMidnightMs = new Date(2026, 11, 4, 0, 2, 0).getTime();
            vi.useFakeTimers();
            try {
                vi.setSystemTime(todayLocalAfterMidnightMs);
                const todayLedger = new DailyLedger('2026-12-04', 'app');
                const lateCall2 = makeGMCall({
                    executionId: 'yesterday-turn',
                    stepIndices: [5],
                    inputTokens: 2_000,
                    outputTokens: 400,
                    createdAt: new Date(yesterdayLocalEndMs).toISOString(),
                    accountEmail: 'alice@corp.com',
                });
                todayLedger.recordCallsDetailed([{
                    call: lateCall2,
                    dedupKey: ledgerDedupKey('conv-y', lateCall2),
                    cascadeId: 'conv-y',
                    execStepOrdinal: 1,
                }]);
                const flushed = await flushLateDaysToDailyStoreAsync(todayLedger, store);
                expect(flushed).toBe(1);
                expect(store.getRecord('2026-12-03')!.cycles[0].gmTotalCalls).toBe(2);
            } finally {
                vi.useRealTimers();
            }

            // 4. #39.7: Mixed settled entry (has detailed X + ID-only bare exec:E) still deduplicates active Call #1 (exec:E|step:1)
            const detailedX = makeLedgerRecordedCall({ callId: 'c-x|exec%3Aother-x%7Cstep%3A1' });
            const activeCall1 = makeLedgerRecordedCall({ callId: 'c-e|exec%3Amixed-e%7Cstep%3A1', execStepOrdinal: 0, createdAt: '2026-12-04T09:00:00.000Z' });
            const activeCall2 = makeLedgerRecordedCall({ callId: 'c-e|exec%3Amixed-e%7Cstep%3A2', execStepOrdinal: 1, createdAt: '2026-12-04T09:00:05.000Z' });
            const mixedMerged = mergeDailyLedgerState3Way(
                undefined,
                {
                    version: 1,
                    dateKey: '2026-12-04',
                    accounts: { 'alice@corp.com': { accountEmail: 'alice@corp.com', totalCalls: 0, modelStats: {}, recordedCallIds: [], recordedCalls: [] } },
                    settled: [{
                        settledAt: '2026-12-04T09:30:00.000Z',
                        settledCutoffTime: Date.parse('2026-12-04T09:30:00.000Z'),
                        accountEmail: 'alice@corp.com',
                        poolModelIds: ['MODEL_PLACEHOLDER_M532'],
                        poolModelLabels: ['Gemini 4 Neon (High)'],
                        totalCalls: 2,
                        totalInputTokens: 4_000,
                        totalOutputTokens: 800,
                        totalThinkingTokens: 200,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 0.20,
                        modelCalls: { 'Gemini 4 Neon (High)': 2 },
                        settledCalls: [detailedX],
                        recordedCallIds: [detailedX.callId, 'c-e|exec%3Amixed-e'],
                    }],
                },
                {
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
                            modelStats: {},
                            recordedCallIds: [activeCall1.callId, activeCall2.callId],
                            recordedCalls: [activeCall1, activeCall2],
                        },
                    },
                    settled: [],
                },
            ) as unknown as DailyLedgerState;
            expect(mixedMerged.accounts['alice@corp.com'].recordedCalls.map(c => c.callId)).toEqual([activeCall2.callId]);
        });

        it('#39.8: post-switch historical GM hydrations are flagged accountInferred and excluded from named-account quota-cap pairing', async () => {
            const tracker = new GMTracker();
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const dummyLs = { pid: 1, port: 1, csrfToken: 't', useTls: false };

            // Seed initial baseline under Alice, then switch to Bob at t0 + 60s
            await tracker.fetchAll(dummyLs, []);
            tracker.setCurrentAccount('alice@corp.com', t0);
            tracker.setCurrentAccount('bob@corp.com', t0 + 60_000);
            (tracker as unknown as { _callBaselines: Map<string, number> })._callBaselines.set('conv-hist', 0);
            (tracker as unknown as { _callBaselines: Map<string, number> })._callBaselines.set('conv-live', 0);

            const fetchedSummary = await tracker.fetchAll(
                dummyLs,
                [
                    { cascadeId: 'conv-hist', title: 'Historical', stepCount: 2, status: 'CASCADE_RUN_STATUS_IDLE', manifestMember: true },
                    { cascadeId: 'conv-live', title: 'Live Bob', stepCount: 2, status: 'CASCADE_RUN_STATUS_RUNNING', manifestMember: true },
                ],
                undefined,
                undefined,
                async (cid) => cid === 'conv-hist'
                    ? [{
                        executionId: 'hist-alice-unmapped',
                        stepIndices: [1],
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M532',
                            responseModel: 'gemini-4-neon-high',
                            usage: { inputTokens: 2_000, outputTokens: 400 },
                            chatStartMetadata: { createdAt: new Date(t0 + 30_000).toISOString() },
                        },
                    }]
                    : [{
                        executionId: 'live-bob-verified',
                        stepIndices: [1],
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M532',
                            responseModel: 'gemini-4-neon-high',
                            usage: { inputTokens: 2_000, outputTokens: 400 },
                            chatStartMetadata: { createdAt: new Date(t0 + 90_000).toISOString() },
                        },
                    }],
            );

            const histConv = fetchedSummary.conversations.find(c => c.cascadeId === 'conv-hist')!;
            const liveConv = fetchedSummary.conversations.find(c => c.cascadeId === 'conv-live')!;
            expect(histConv.calls[0].accountEmail).toBe('bob@corp.com');
            expect(histConv.calls[0].accountInferred).toBe(true);
            expect(liveConv.calls[0].accountEmail).toBe('bob@corp.com');
            expect(liveConv.calls[0].accountInferred).toBe(false);

            const bobCalls = collectPoolCallsForQuotaCap({
                accountEmail: 'bob@corp.com',
                gmSummary: fetchedSummary,
                activeCycleStartedAtByPool: { gemini: t0 },
                nowMs: t0 + 100_000,
            }).get('gemini') ?? [];
            expect(bobCalls).toHaveLength(1);
            expect(bobCalls[0].callId).toContain('live-bob-verified');
        });

        it('#39.12b: redactQuotaCapSummaryForPrivacy scrubs pinnedBaseline.label across projections and UI windows', () => {
            const est = new QuotaCapEstimator();
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            est.pinBaseline(
                { account: 'alice@secret.org', pool: 'gemini', window: '5h' },
                {
                    impliedCapUsd: 50,
                    dominantModel: 'alice@secret.org-custom',
                    label: 'Pinned by alice@secret.org on corp-ws',
                },
                t0,
            );
            const rawSummary = buildQuotaCapUiSummary(est, {
                account: 'alice@secret.org',
                privacyMasked: false,
            });
            const redacted = redactQuotaCapSummaryForPrivacy(rawSummary, {
                redactFn: (s: string) => s.replace(/alice@secret\.org/g, '<masked>'),
            });
            expect(redacted.pools.gemini.fiveHour.projection.pinnedBaseline?.label).toBe('Pinned by <masked> on corp-ws');
            expect(redacted.pools.gemini.fiveHour.projection.pinnedBaseline?.dominantModel).toBe('<masked>-custom');
        });

        it('#39.14, #39.15, #39.16, #39.20 & #39.22: frozenAtZero projection clamp, plateau promotion, pre-upgrade interval seed, rollover seenCallIds carryover, and >10m call skip', () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const reset1Iso = new Date(t0 + 5 * 3600_000).toISOString();
            const reset2Iso = new Date(t0 + 10 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            // 1. #39.14: Frozen cycle projects $0 remaining even when passed stale remainingFraction > 0 override
            const estFrozen = new QuotaCapEstimator();
            estFrozen.observe({ ...key, remainingFraction: 1.0, resetTime: reset1Iso, isFreshReset: true, observedAtMs: t0, calls: [] });
            estFrozen.observe({
                ...key, remainingFraction: 0.50, resetTime: reset1Iso, observedAtMs: t0 + 5_000,
                calls: [{ callId: 'burn-half', costUsd: 12.5, isPriced: true, timestampMs: t0 + 3_000 }],
            });
            estFrozen.observe({
                ...key, remainingFraction: 0.0, resetTime: reset1Iso, observedAtMs: t0 + 10_000,
                calls: [{ callId: 'burn-overage', costUsd: 25, isPriced: true, timestampMs: t0 + 8_000 }],
            });
            const frozenProj = estFrozen.project(key, { remainingFraction: 0.08 });
            expect(frozenProj.impliedCapUsd).toBeCloseTo(25, 5);
            expect(frozenProj.remainingFraction).toBe(0);
            expect(frozenProj.impliedRemainingUsd).toBe(0);

            // 2. #39.15: Plateau promotion on 3-way merge transfers [0.90, 1.0] drop from unattributedIntervals to pairedIntervals
            const platA = new QuotaCapEstimator();
            const platB = new QuotaCapEstimator();
            platA.observe({ ...key, remainingFraction: 1.0, resetTime: reset1Iso, isFreshReset: true, observedAtMs: t0, calls: [] });
            platB.observe({ ...key, remainingFraction: 1.0, resetTime: reset1Iso, isFreshReset: true, observedAtMs: t0, calls: [] });
            platA.observe({
                ...key, remainingFraction: 1.0, resetTime: reset1Iso, observedAtMs: t0 + 5_000,
                calls: [{ callId: 'plat-call', costUsd: 1.0, isPriced: true, timestampMs: t0 + 4_000 }],
            });
            platB.observe({ ...key, remainingFraction: 0.90, resetTime: reset1Iso, observedAtMs: t0 + 10_000, calls: [] });
            const platMerged = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, platA.serialize(), platB.serialize()),
            );
            const platProj = platMerged.project(key);
            expect(platProj.pairedCostUsd).toBeCloseTo(1.0, 6);
            expect(platProj.pairedBurnFraction).toBeCloseTo(0.10, 6);
            expect(platProj.impliedCapUsd).toBeCloseTo(10.0, 5);

            // 3. #39.16: Pre-upgrade active cycle lacking pairedIntervals preserves legacy scalar burn on subsequent drops
            const legacyRaw = platMerged.serialize();
            const rawActive = legacyRaw.activeCycles['alice@corp.com|gemini|5h'] as unknown as Record<string, unknown>;
            delete rawActive.pairedIntervals;
            delete rawActive.unattributedIntervals;
            const upgradedEst = QuotaCapEstimator.deserialize(legacyRaw);
            upgradedEst.observe({
                ...key, remainingFraction: 0.80, resetTime: reset1Iso, observedAtMs: t0 + 20_000,
                calls: [{ callId: 'post-upgrade-call', costUsd: 1.0, isPriced: true, timestampMs: t0 + 18_000 }],
            });
            expect(upgradedEst.project(key).pairedBurnFraction).toBeCloseTo(0.20, 6);
            expect(upgradedEst.project(key).impliedCapUsd).toBeCloseTo(10.0, 5);

            // 4. #39.20: Rollover seeds seenCallIds so pre-reset call within 60s grace is NOT paired again!
            const rollTime = t0 + 30_000;
            const preResetCall = { callId: 'pre-reset-18s', costUsd: 5.0, isPriced: true, timestampMs: rollTime - 10_000 };
            upgradedEst.observe({
                ...key, remainingFraction: 0.70, resetTime: reset1Iso, observedAtMs: rollTime - 5_000,
                calls: [preResetCall],
            });
            upgradedEst.observe({
                ...key, remainingFraction: 0.95, resetTime: reset2Iso, observedAtMs: rollTime,
                calls: [preResetCall],
            });
            expect(upgradedEst.getActiveCycle(key)!.pairedCostUsd).toBe(0);

            // 5. #39.22: Newly arriving >10m-old stale call in steady-state is skipped and marked seen
            const steadyNow = rollTime + 20 * 60_000;
            upgradedEst.observe({
                ...key, remainingFraction: 0.90, resetTime: reset2Iso, observedAtMs: steadyNow,
                calls: [{ callId: 'stale-15m-call', costUsd: 9.0, isPriced: true, timestampMs: steadyNow - 15 * 60_000 }],
            });
            expect(upgradedEst.getActiveCycle(key)!.pairedCostUsd).toBe(0);
        });

        it('#39.17: strict orchestrator pricing ignores stale frozen cost, estimator updates upward call cost, and DailyLedger reconciles streamingSum & settled/undated steps', () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const resetIso = new Date(t0 + 5 * 3600_000).toISOString();

            // 1. #39.17a: strict orchestrator pricing mode must NOT use stale rc.estimatedCost on unmapped placeholder
            const unmappedOrch = makeLedgerRecordedCall({
                callId: 'c-orch|exec%3Aorch-1%7Cstep%3A1',
                modelId: 'MODEL_PLACEHOLDER_ORCHESTRATOR',
                modelKey: 'Agent Orchestrator',
                estimatedCost: 0.42,
                createdAt: new Date(t0 + 5_000).toISOString(),
                createdAtMs: t0 + 5_000,
            });
            const strictCollected = collectPoolCallsForQuotaCap({
                accountEmail: 'alice@corp.com',
                orchestratorPricingMode: 'strict',
                dailyLedger: {
                    active: [{
                        accountEmail: 'alice@corp.com',
                        totalCalls: 1, totalInputTokens: 2000, totalOutputTokens: 400, totalThinkingTokens: 0,
                        totalCacheRead: 0, totalCacheCreation: 0, totalCredits: 0, totalEstimatedCost: 0.42,
                        modelStats: {}, recordedCallIds: [unmappedOrch.callId], recordedCalls: [unmappedOrch],
                    }],
                    settled: [],
                },
                nowMs: t0 + 10_000,
            });
            const allStrict = [...strictCollected.values()].flat();
            for (const c of allStrict) {
                expect(c.isPriced).toBe(false);
                expect(c.costUsd).toBeNull();
            }

            // 2. #39.17b: Estimator updates active.ledgerEntries['call:' + id] upward when streaming cost grows
            const est = new QuotaCapEstimator();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };
            est.observe({ ...key, remainingFraction: 1.0, resetTime: resetIso, isFreshReset: true, observedAtMs: t0, calls: [] });
            est.observe({
                ...key, remainingFraction: 0.90, resetTime: resetIso, observedAtMs: t0 + 10_000,
                calls: [{ callId: 'stream-grow', costUsd: 0.10, isPriced: true, outputTokens: 50, timestampMs: t0 + 5_000 }],
            });
            est.observe({
                ...key, remainingFraction: 0.90, resetTime: resetIso, observedAtMs: t0 + 15_000,
                calls: [{ callId: 'stream-grow', costUsd: 0.50, isPriced: true, outputTokens: 500, timestampMs: t0 + 5_000 }],
            });
            expect(est.project(key).pairedCostUsd).toBeCloseTo(0.50, 6);
            expect(est.project(key).impliedCapUsd).toBeCloseTo(5.0, 5);

            // 3. #39.17c: DailyLedger explicit surface:'unknown', streamingSum delta, undated & settled step reconciliation
            const ledger = new DailyLedger('2026-12-04', 'unknown');
            const cUnknown = makeGMCall({
                executionId: 'u-step',
                stepIndices: [1],
                outputTokens: 100,
                streamingSeconds: 1.5,
                createdAt: '', // undated worker call
                accountEmail: 'alice@corp.com',
            });
            ledger.recordCallsDetailed([{
                call: cUnknown,
                dedupKey: ledgerDedupKey('conv-u', cUnknown),
                cascadeId: 'conv-u',
            }]);
            expect(ledger.getLiveDaySnapshot().accounts['alice@corp.com'].recordedCalls[0].surface).toBe('unknown');

            // Grow undated active call (100 -> 300 outputTokens, 1.5s -> 4.0s streamingSeconds)
            const cUnknownGrown = makeGMCall({ ...cUnknown, outputTokens: 300, streamingSeconds: 4.0 });
            expect(ledger.reconcileRecordedCalls([{ call: cUnknownGrown, dedupKey: ledgerDedupKey('conv-u', cUnknownGrown) }])).toBe(1);
            expect(ledger.getLiveDaySnapshot().accounts['alice@corp.com'].modelStats['Gemini 4 Neon (High)'].streamingSum).toBeCloseTo(4.0, 6);

            // Settle pool, then grow settled call further (300 -> 600 outputTokens)
            ledger.settleForQuotaReset(['MODEL_PLACEHOLDER_M532'], 'alice@corp.com');
            const cSettledGrown = makeGMCall({ ...cUnknown, outputTokens: 600, streamingSeconds: 6.0 });
            expect(ledger.reconcileRecordedCalls([{ call: cSettledGrown, dedupKey: ledgerDedupKey('conv-u', cSettledGrown) }])).toBe(1);
            expect(ledger.getLiveDaySnapshot().settled[0].totalOutputTokens).toBe(600);
        });

        it('#39.19: empty rewind (calls -> []) on hydrated conversation clears stale _callBaselines across getNewCallsSinceLastRecord and reset()', () => {
            const tracker = new GMTracker() as unknown as {
                _cache: Map<string, GMConversationData>;
                _callBaselines: Map<string, number>;
                getNewCallsSinceLastRecord: GMTracker['getNewCallsSinceLastRecord'];
                reset: GMTracker['reset'];
            };
            const initialCalls = [
                makeGMCall({ executionId: 'e1', stepIndices: [1] }),
                makeGMCall({ executionId: 'e2', stepIndices: [2] }),
                makeGMCall({ executionId: 'e3', stepIndices: [3] }),
            ];
            tracker._cache.set('conv-rw', { ...makeConversationData('conv-rw', initialCalls, 3), hydrated: true });
            tracker.reset();
            expect(tracker._callBaselines.get('conv-rw')).toBe(3);

            // Hydrate empty rewind (0 calls, hydrated: true) -> reset() must delete stale baseline 3!
            tracker._cache.set('conv-rw', { ...makeConversationData('conv-rw', [], 0), hydrated: true });
            expect(tracker.getNewCallsSinceLastRecord().entries).toHaveLength(0);
            expect(tracker._callBaselines.has('conv-rw')).toBe(false);
            tracker.reset();
            expect(tracker._callBaselines.has('conv-rw')).toBe(false);

            // Next live call is immediately captured (not hidden behind stale baseline 3!)
            const freshCall = makeGMCall({ executionId: 'e-fresh', stepIndices: [1], createdAt: new Date().toISOString() });
            tracker._cache.set('conv-rw', { ...makeConversationData('conv-rw', [freshCall], 1), hydrated: true });
            expect(tracker.getNewCallsSinceLastRecord().entries).toHaveLength(1);
        });

        it('#39.21 & #39.30: coordinator stays write-free on 5s idle polls, checkpoints liveness at 30m / shutdown, and rolls back cleanly on failed flush', async () => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-r2-liveness-'));
            tmpDirs.push(dir);
            const stateFile = path.join(dir, 'durable-state.json');
            const ds = new DurableState(stateFile, { debounceMs: 5 });
            const coord = new QuotaCapStateCoordinator(ds);

            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const resetIso = new Date(t0 + 5 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            // Initial anchor persists
            coord.estimator.observe({ ...key, remainingFraction: 0.90, resetTime: resetIso, observedAtMs: t0, calls: [] });
            const w0 = coord.persistIfDirty(ds);
            expect(w0).toBe(true);
            await ds.flush();

            // 5s idle polls do NOT write to disk
            coord.estimator.observe({ ...key, remainingFraction: 0.90, resetTime: resetIso, observedAtMs: t0 + 5_000, calls: [] });
            expect(coord.persistIfDirty(ds)).toBe(false);

            // 30m heartbeat DOES checkpoint liveness so restarts after >2h idle polling don't trigger false offline gap
            coord.estimator.observe({
                ...key, remainingFraction: 0.90, resetTime: resetIso,
                observedAtMs: t0 + LIVENESS_HEARTBEAT_INTERVAL_MS + 5_000, calls: [],
            });
            expect(coord.persistIfDirty(ds)).toBe(true);
            await ds.flush();

            // Advance runtime liveness by 10m and verify checkpointForShutdown flushes it
            coord.estimator.observe({
                ...key, remainingFraction: 0.90, resetTime: resetIso,
                observedAtMs: t0 + LIVENESS_HEARTBEAT_INTERVAL_MS + 10 * 60_000, calls: [],
            });
            expect(coord.checkpointForShutdown(ds)).toBe(true);
            await ds.flush();
            expect(ds.getQuotaCapState().activeCycles['alice@corp.com|gemini|5h'].lastObservedAtMs)
                .toBe(t0 + LIVENESS_HEARTBEAT_INTERVAL_MS + 10 * 60_000);

            // Simulate failed flush on pinBaseline -> rolls back BOTH estimator and DurableState without hanging!
            const flushSpy = vi.spyOn(ds, 'flush').mockResolvedValueOnce({
                committed: false,
                revision: 1,
                pendingRevision: 2,
                status: 'failed',
                error: 'Simulated EACCES',
                errorCode: 'EACCES',
                retryScheduled: false,
            });
            coord.pinBaseline({
                ...key,
                impliedCapUsd: 99,
                nowMs: t0 + 100_000,
            });
            const failRes = await coord.persistAndFlush(ds);
            expect(failRes.committed).toBe(false);
            expect(coord.estimator.getPinnedBaseline(key)).toBeNull();
            expect(ds.getQuotaCapState().pinnedBaselines['alice@corp.com|gemini|5h']).toBeUndefined();
            flushSpy.mockRestore();
            ds.dispose();
        });

        it('#39.23a, #39.24 & #39.25: single-flight context isolation, CLI .db/.jsonl 1-to-1 & non-conflicting exec dedup, URL userinfo scrub order, and window validation', async () => {
            // 1. #39.25a: URL userinfo with `@`-like suffix (`p4ss!ret@host.com`) is scrubbed before EMAIL_REDACT_RE
            const scrubbed = redactCliDiagnosticText('Proxy failed: https://admin:p4ss!ret@proxy.corp.io:8443/v1');
            expect(scrubbed).not.toContain('p4ss');
            expect(scrubbed).not.toContain('admin');
            expect(scrubbed).toContain('https://<redacted-secret>@proxy.corp.io:8443/v1');

            // 2. #39.25b: parseUserQuotaSummary & runAgyUsageOnce reject groups lacking 5h/weekly window fractions
            const monthlyOnlyPayload = {
                groups: [{
                    displayName: 'Gemini Models',
                    buckets: [{ bucketId: 'gemini-monthly', window: 'monthly', remainingFraction: 0.75 }],
                }],
            };
            expect(parseUserQuotaSummary(monthlyOnlyPayload)).toBeNull();

            // 3. #39.23a: Single-flight runner isolates distinct authEnv contexts AND refuses cross-account attestation on join
            let spawnCount = 0;
            const slowExec: AgyExecFileLike = (_f, _a, _o, cb) => {
                spawnCount++;
                setTimeout(() => {
                    cb(null, JSON.stringify({
                        groups: [{
                            displayName: 'Gemini Models',
                            buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.80 }],
                        }],
                    }), '');
                }, 15);
            };
            const runner = createAgyUsageCliRunner({
                platform: 'darwin',
                explicitBinaryPath: '/usr/local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                execFileImpl: slowExec,
            });

            // Same env, Alice launches (verified) while Bob joins mid-flight -> 1 spawn, Bob downgraded to unverified_cli!
            const [resAlice, resBobJoin] = await Promise.all([
                runner.run({
                    trigger: 'manual',
                    env: { AGY_ACCOUNT: 'default' },
                    activeAccountEmail: 'alice@corp.com',
                    accountVerified: true,
                    nowMs: 1_000,
                }),
                runner.run({
                    trigger: 'manual',
                    env: { AGY_ACCOUNT: 'default' },
                    activeAccountEmail: 'bob@corp.com',
                    accountVerified: true,
                    nowMs: 1_005,
                }),
            ]);
            expect(spawnCount).toBe(1);
            expect(resAlice.accountVerified).toBe(true);
            expect(resAlice.estimatorAccountKey).toBe('alice@corp.com');
            expect(resBobJoin.accountVerified).toBe(false);
            expect(resBobJoin.estimatorAccountKey).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);

            // Distinct AGY_ACCOUNT env spawns separate subprocess
            runner.resetCooldowns();
            await Promise.all([
                runner.run({ trigger: 'manual', env: { AGY_ACCOUNT: 'work' }, nowMs: 20_000 }),
                runner.run({ trigger: 'manual', env: { AGY_ACCOUNT: 'personal' }, nowMs: 20_000 }),
            ]);
            expect(spawnCount).toBe(3);

            // 4. #39.24: CliUsageScanner matches stepless .db <-> step-qualified .jsonl 1-to-1 AND keeps conflicting non-empty rawExecutionIds
            const cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-r2-cli-'));
            tmpDirs.push(cliDir);
            fs.mkdirSync(path.join(cliDir, 'conversations'), { recursive: true });
            fs.mkdirSync(path.join(cliDir, 'sessions'), { recursive: true });
            const sec = Math.floor(Date.parse('2026-12-04T10:00:00.000Z') / 1000);
            const iso = new Date(sec * 1000).toISOString();

            // Session s1: .db has stepless exec-A (100/50) + stepless exec-E1 (200/80)
            const blobA = buildGenMetadataBlob({
                executionId: 'exec-A',
                stepIndices: [],
                inputTokens: 100,
                outputTokens: 50,
                createdAtSec: sec,
            });
            const blobE1 = buildGenMetadataBlob({
                executionId: 'exec-E1',
                stepIndices: [],
                inputTokens: 200,
                outputTokens: 80,
                createdAtSec: sec,
            });
            fs.writeFileSync(path.join(cliDir, 'conversations', 's1.db'), 'SQLite format 3\0');
            // .jsonl has step-qualified exec-A step 1 (matches stepless .db 1-to-1!), exec-A step 2 (kept!), AND stepless exec-E2 with identical 200/80 tokens at same sec (conflicting execId -> kept!)
            fs.writeFileSync(
                path.join(cliDir, 'sessions', 's1.jsonl'),
                [
                    JSON.stringify({ execution_id: 'exec-A', step_indices: [1], model: 'gemini-4-neon-high', created_at: iso, usage: { input_tokens: 100, output_tokens: 50 } }),
                    JSON.stringify({ execution_id: 'exec-A', step_indices: [2], model: 'gemini-4-neon-high', created_at: iso, usage: { input_tokens: 150, output_tokens: 60 } }),
                    JSON.stringify({ execution_id: 'exec-E2', step_indices: [], model: 'gemini-4-neon-high', created_at: iso, usage: { input_tokens: 200, output_tokens: 80 } }),
                ].join('\n') + '\n',
            );

            const scanner = new CliUsageScanner();
            const sqliteMock = () => ({
                prepare: (sql: string) => ({
                    all: () => (sql.includes('gen_metadata')
                        ? [{ idx: 0, data: blobA }, { idx: 1, data: blobE1 }]
                        : []),
                }),
                close: () => {},
            });
            const syncRes = scanner.scan({
                cliRootDir: cliDir,
                now: new Date(sec * 1000 + 5_000),
                sqliteOpen: sqliteMock as never,
            });
            scanner.clearCache();
            const asyncRes = await scanner.scanAsync({
                cliRootDir: cliDir,
                now: new Date(sec * 1000 + 5_000),
                sqliteOpen: sqliteMock as never,
            });
            // Expected calls: exec-A step 1 (1x), exec-A step 2 (1x), exec-E1 (1x), exec-E2 (1x) = 4 calls total!
            expect(syncRes.days).toHaveLength(1);
            expect(syncRes.days[0].calls).toBe(4);
            expect(syncRes.days[0].inputTokens).toBe(100 + 150 + 200 + 200);
            expect(asyncRes.days).toHaveLength(1);
            expect(asyncRes.days[0].calls).toBe(4);
            expect(asyncRes.days[0].inputTokens).toBe(100 + 150 + 200 + 200);
        });
    });

    // ─── Round-3 Codex Adversarial Delta Suite (#R3.1 .. #R3.19) ─────────────

    describe('Round-3 Codex Adversarial Delta Suite (#R3.1 .. #R3.19)', () => {
        it('#R3.1: redactQuotaCapSummaryForPrivacy scrubs comparison dominant models, pool labels & cli.isolatedQuotaText cleanly', () => {
            const est = new QuotaCapEstimator();
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const r1 = new Date(t0 + 5 * 3600_000).toISOString();
            const r2 = new Date(t0 + 10 * 3600_000).toISOString();
            const key = { account: 'secret-user@corp.internal', pool: 'gemini', window: '5h' as const };

            // Calibrate cycle 1 dominated by `secret-corp-model-baseline` and pin it
            est.observe({ ...key, remainingFraction: 1.0, resetTime: r1, isFreshReset: true, observedAtMs: t0, calls: [] });
            est.observe({
                ...key,
                remainingFraction: 0.50,
                resetTime: r1,
                observedAtMs: t0 + 10_000,
                calls: [{
                    callId: 'c-base',
                    costUsd: 25,
                    isPriced: true,
                    timestampMs: t0 + 5_000,
                    modelKey: 'secret-corp-model-baseline',
                    inputTokens: 10_000,
                    outputTokens: 5_000,
                }],
            });
            est.observe({ ...key, remainingFraction: 1.0, resetTime: r2, isFreshReset: true, observedAtMs: t0 + 60_000, calls: [] });
            est.pinBaseline(key, {
                impliedCapUsd: 50,
                resetEpoch: Date.parse(r1),
                dominantModel: 'secret-corp-model-baseline',
                label: 'Pin for secret-user@corp.internal',
            });

            // Calibrate cycle 2 dominated by `secret-corp-model-subject` so `comparison` is populated
            est.observe({
                ...key,
                remainingFraction: 0.60,
                resetTime: r2,
                observedAtMs: t0 + 70_000,
                calls: [{
                    callId: 'c-subj',
                    costUsd: 20,
                    isPriced: true,
                    timestampMs: t0 + 65_000,
                    model: 'secret-corp-model-subject',
                    inputTokens: 8_000,
                    outputTokens: 4_000,
                }],
            });

            const rawUi = buildQuotaCapUiSummary(est, {
                account: 'secret-user@corp.internal',
                configs: [],
                quotaSummary: {
                    groups: [{
                        pool: 'gemini',
                        displayName: 'Gemini Models',
                        fiveHour: { bucketId: 'g-5h', remainingFraction: 0.60, resetTime: r2, resetAt: null },
                        weekly: null,
                        buckets: [],
                    }],
                },
                cliInfo: {
                    available: true,
                    source: 'agy_cli',
                    accountVerified: false,
                    accountScope: 'unverified_cli',
                    lastFetchedAt: new Date(t0 + 70_000).toISOString(),
                    status: 'ok',
                    manualCooldownRemainingMs: 0,
                    isolatedQuotaText: 'Quota for secret-user@corp.internal on secret-corp-model-subject: 60%',
                },
            });
            rawUi.pools.gemini.label = 'Pool secret-corp-model-subject';
            rawUi.agyUsageCliStatus = {
                available: true,
                source: 'agy_cli',
                accountVerified: false,
                accountScope: 'unverified_cli',
                lastFetchedAt: new Date(t0 + 70_000).toISOString(),
                status: 'ok',
                manualCooldownRemainingMs: 0,
                lastError: null,
                statusText: 'CLI ok for secret-user@corp.internal',
                isolatedQuotaText: 'Quota for secret-user@corp.internal on secret-corp-model-subject: 60%',
            };
            expect(rawUi.pools.gemini.fiveHour.projection.comparison.baselineDominantModel).toBe('secret-corp-model-baseline');
            expect(rawUi.pools.gemini.fiveHour.projection.comparison.subjectDominantModel).toBe('secret-corp-model-subject');

            const redacted = redactQuotaCapSummaryForPrivacy(rawUi, {
                accountHandle: 'acct_opaque_1',
                redactFn: (t) => t
                    .replace(/secret-user@corp\.internal/g, '[redacted-email]')
                    .replace(/secret-corp-model-(baseline|subject)/g, '[redacted-model]'),
            });
            const serialized = JSON.stringify(redacted);
            expect(serialized).not.toContain('secret-user@corp.internal');
            expect(serialized).not.toContain('secret-corp-model-baseline');
            expect(serialized).not.toContain('secret-corp-model-subject');
            expect(redacted.pools.gemini.fiveHour.projection.comparison.baselineDominantModel).toBe('[redacted-model]');
            expect(redacted.pools.gemini.fiveHour.projection.comparison.subjectDominantModel).toBe('[redacted-model]');
            expect(redacted.agyUsageCliStatus?.isolatedQuotaText).toContain('[redacted-email]');
        });

        it('#R3.6a, #R3.6b & #R3.6c: skips accountInferred LedgerRecordedCalls, defers RUNNING streaming GM calls, and supports injected GMTracker clock + live post-switch manifestMember turns', async () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const dateKey = toLocalDateKey(new Date(t0));
            let restoredLedger: DailyLedger;
            vi.useFakeTimers({ toFake: ['Date'] });
            try {
                vi.setSystemTime(t0 + 10_000);
                const ledger = new DailyLedger(dateKey);

                // #R3.6a: Record one inferred call and one verified call, settle, 3-way merge, and collect for named account
                ledger.recordCalls([
                    {
                        dedupKey: 'conv-inf|exec:inf-1|step:1',
                        cascadeId: 'conv-inf',
                        callIndex: 0,
                        call: makeGMCall({
                            executionId: 'inf-1',
                            stepIndices: [1],
                            model: 'MODEL_PLACEHOLDER_M37',
                            estimatedCost: 5.0,
                            accountEmail: 'alice@corp.com',
                            accountInferred: true,
                            createdAt: new Date(t0 + 1_000).toISOString(),
                        }),
                    },
                    {
                        dedupKey: 'conv-ver|exec:ver-1|step:1',
                        cascadeId: 'conv-ver',
                        callIndex: 0,
                        call: makeGMCall({
                            executionId: 'ver-1',
                            stepIndices: [1],
                            model: 'MODEL_PLACEHOLDER_M37',
                            estimatedCost: 2.0,
                            accountEmail: 'alice@corp.com',
                            createdAt: new Date(t0 + 2_000).toISOString(),
                        }),
                    },
                ]);
                expect(ledger.getAccountActive('alice@corp.com')!.recordedCalls.find(c => c.callId.includes('inf-1'))?.accountInferred).toBe(true);

                // Settle and run through 3-way merge to verify `accountInferred` survives settlement & merge
                ledger.settleForQuotaReset(['MODEL_PLACEHOLDER_M37'], 'alice@corp.com', t0 + 5_000);
                const mergedState = mergeDailyLedgerState3Way(
                    undefined,
                    ledger.serialize() as unknown as Record<string, unknown>,
                    ledger.serialize() as unknown as Record<string, unknown>,
                ) as unknown as DailyLedgerState;
                restoredLedger = DailyLedger.restore(mergedState);
            } finally {
                vi.useRealTimers();
            }

            // #R3.6b: Running GM summary with a trailing unfinalized nostep / no-executionId call is deferred
            const runningConv: GMConversationData = {
                ...makeConversationData('conv-running', [
                    makeGMCall({
                        executionId: '',
                        stepIndices: [],
                        model: 'MODEL_PLACEHOLDER_M37',
                        inputTokens: 1_000,
                        outputTokens: 15,
                        thinkingTokens: 0,
                        streamingSeconds: 0,
                        stopReason: '',
                        estimatedCost: 0.50,
                        accountEmail: 'alice@corp.com',
                        createdAt: new Date(t0 + 6_000).toISOString(),
                    }),
                ]),
                isRunning: true,
            };
            const gmSummary: GMSummary = {
                conversations: [runningConv],
                totalCalls: 1,
                totalSteps: 1,
                totalInputTokens: 1_000,
                totalOutputTokens: 15,
                totalThinkingTokens: 0,
                totalCacheRead: 0,
                totalCacheCreation: 0,
                totalCredits: 0,
                modelBreakdown: {},
                fetchedAt: new Date(t0 + 6_500).toISOString(),
                coveredSteps: 1,
                coverageRate: 1,
            };

            const callsMap = collectPoolCallsForQuotaCap({
                accountEmail: 'alice@corp.com',
                dailyLedger: {
                    active: restoredLedger.getTodayActive(),
                    settled: restoredLedger.serialize().settled ?? [],
                },
                gmSummary,
                activeCycleStartedAtByPool: new Map([['gemini', t0]]),
                nowMs: t0 + 7_000,
            });
            const collected = callsMap.get('gemini') ?? [];
            // Inferred call AND running unfinalized streaming call are both excluded; only verified call remains!
            expect(collected).toHaveLength(1);
            expect(collected[0].callId).toContain('ver-1');

            // #R3.6c: GMTracker injected clock (`now`) + post-switch live `manifestMember` worker turns
            let fakeNow = t0;
            const gm = new GMTracker({ now: () => fakeNow });
            const dummyLs = { pid: 1, port: 12345, csrfToken: 'tok', useTls: false };

            // Initial startup under alice@corp.com clears `#needsBaselineInit`
            gm.setCurrentAccount('alice@corp.com', t0);
            await gm.fetchAll(dummyLs, []);

            // Switch account to bob@corp.com at t0 + 20_000;
            // `historical-pre-switch` (`manifestMember: true`, created 2 days BEFORE switch) MUST be startup-baselined & marked `accountInferred`,
            // while `live-swarm-worker` (`manifestMember: true`, created at t0 + 25_000 >= switch) MUST NOT be startup-baselined or marked `accountInferred`!
            fakeNow = t0 + 30_000;
            gm.setCurrentAccount('bob@corp.com', t0 + 20_000);
            await gm.fetchAll(
                dummyLs,
                [
                    { cascadeId: 'historical-unhydrated', title: 'Hist', stepCount: 1, status: 'CASCADE_RUN_STATUS_IDLE', manifestMember: true },
                    { cascadeId: 'live-swarm-worker', title: 'Worker', stepCount: 1, status: 'CASCADE_RUN_STATUS_IDLE', manifestMember: true },
                ],
                undefined,
                undefined,
                async (cid) => cid === 'historical-unhydrated'
                    ? [{
                        stepIndices: [0],
                        executionId: 'old-exec-1',
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M37',
                            usage: { inputTokens: 500, outputTokens: 100 },
                            chatStartMetadata: { createdAt: new Date(t0 - 2 * 86_400_000).toISOString() },
                        },
                    }]
                    : [{
                        stepIndices: [0],
                        executionId: 'worker-exec-1',
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M37',
                            usage: { inputTokens: 800, outputTokens: 200 },
                            chatStartMetadata: { createdAt: new Date(t0 + 25_000).toISOString() },
                        },
                    }],
            );

            const newCalls = gm.getNewCallsSinceLastRecord();
            // `live-swarm-worker` (createdAt t0 + 25_000 >= accountSwitchedAtMs t0 + 20_000) MUST NOT be startup-baselined and MUST be verified (not accountInferred)!
            const workerEntry = newCalls.entries.find(e => e.cascadeId === 'live-swarm-worker');
            expect(workerEntry).toBeDefined();
            expect(workerEntry!.call.accountEmail).toBe('bob@corp.com');
            expect(workerEntry!.call.accountInferred).not.toBe(true);
            // `historical-unhydrated` (2 days before switch) MUST be startup-baselined and marked `accountInferred: true` (never verified via any 24h heuristic)!
            expect(newCalls.entries.find(e => e.cascadeId === 'historical-unhydrated')).toBeUndefined();
            const histConv = ((gm as unknown as { _cache: Map<string, GMConversationData> })._cache).get('historical-unhydrated')!;
            expect(histConv.calls[0].accountInferred).toBe(true);
        });

        it('#R3.7: folded calls in compactedCallMeta reconcile upward finalization deltas (+$4) in extractActivityForActive and mergeSameEpochActiveCycles', () => {
            const t0 = Date.parse('2026-12-04T09:00:00.000Z');
            const resetIso = new Date(t0 + 5 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            const hostA = new QuotaCapEstimator();
            hostA.observe({ ...key, remainingFraction: 1.0, resetTime: resetIso, isFreshReset: true, observedAtMs: t0, calls: [] });

            // Pair 501 calls so call-0 ($1, 100 out tokens) is folded into `__rollup__` + `compactedCallMeta['call-0']`
            const baseCalls = Array.from({ length: 501 }, (_, i) => ({
                callId: `call-${i}`,
                costUsd: 1.0,
                isPriced: true,
                timestampMs: t0 + 1_000 + i,
                inputTokens: 1_000,
                outputTokens: 100,
            }));
            hostA.observe({ ...key, remainingFraction: 0.50, resetTime: resetIso, observedAtMs: t0 + 10_000, calls: baseCalls });
            expect(hostA.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(501, 6);
            expect(hostA.getActiveCycle(key)!.compactedCallMeta?.['call-0']?.costUsd).toBeCloseTo(1.0, 6);

            // Clone Host A before live finalization to also test cross-host merge against Host B!
            const hostABeforeLiveDelta = QuotaCapEstimator.deserialize(hostA.serialize());

            // 1. Live re-observation on Host A where folded `call-0` finalized at $5.0 (+$4 delta, 500 out tokens)
            const finalizedCalls = baseCalls.map((c, idx) => idx === 0
                ? { ...c, costUsd: 5.0, outputTokens: 500 }
                : c);
            hostA.observe({ ...key, remainingFraction: 0.50, resetTime: resetIso, observedAtMs: t0 + 15_000, calls: finalizedCalls });
            expect(hostA.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(505, 6);
            expect(hostA.getActiveCycle(key)!.outputTokens).toBe(500 * 100 + 500);

            // Idempotent & monotonic: re-observing $5.0 or stale $2.0 adds $0
            hostA.observe({ ...key, remainingFraction: 0.50, resetTime: resetIso, observedAtMs: t0 + 20_000, calls: finalizedCalls });
            hostA.observe({ ...key, remainingFraction: 0.50, resetTime: resetIso, observedAtMs: t0 + 25_000, calls: baseCalls });
            expect(hostA.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(505, 6);

            // 2. Cross-host merge: Host A folded `call-0` at $1, Host B has unfolded `call:call-0` at $5 -> merged = $505!
            const hostBUnfolded = new QuotaCapEstimator();
            hostBUnfolded.observe({ ...key, remainingFraction: 1.0, resetTime: resetIso, isFreshReset: true, observedAtMs: t0, calls: [] });
            hostBUnfolded.observe({
                ...key,
                remainingFraction: 0.50,
                resetTime: resetIso,
                observedAtMs: t0 + 15_000,
                calls: [{ callId: 'call-0', costUsd: 5.0, isPriced: true, timestampMs: t0 + 1_000, inputTokens: 1_000, outputTokens: 500 }],
            });
            const mergedUnfolded = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, hostABeforeLiveDelta.serialize(), hostBUnfolded.serialize()),
            );
            expect(mergedUnfolded.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(505, 6);

            // 3. Cross-host merge: Host A folded `call-0` at $1, Host A' folded `call-0` at $5 -> merged = $505!
            const mergedFolded = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, hostABeforeLiveDelta.serialize(), hostA.serialize()),
            );
            expect(mergedFolded.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(505, 6);
        });

        it('#R3.8: pre-94ab87e settled cycles with 2,000 callIds and no callCosts mark callIdsTruncated and refuse false strictlyDisjoint summing', () => {
            const resetEpoch = Date.parse('2026-12-04T15:00:00.000Z');
            const makeLegacy2000Settled = (prefix: string): Record<string, unknown> => ({
                version: 1,
                activeCycles: {},
                pinnedBaselines: {},
                settledCycles: {
                    'alice@corp.com|gemini|5h': [{
                        resetEpoch,
                        settledAtMs: resetEpoch,
                        pairedCostUsd: 250,
                        pairedBurnFraction: 0.5,
                        impliedCapUsd: 500,
                        confidence: 'calibrated',
                        cacheHitPct: null,
                        outputSharePct: null,
                        dominantModel: null,
                        contaminated: false,
                        // Legacy MAX_SETTLED_CALL_IDS = 2000 tail without `callCosts` or `callIdsTruncated`
                        callIds: Array.from({ length: 2_000 }, (_, i) => `${prefix}-${i}`),
                    }],
                },
            });

            const normA = normalizePersistedState(makeLegacy2000Settled('tail-a'));
            const normB = normalizePersistedState(makeLegacy2000Settled('tail-b'));
            expect(normA.settledCycles['alice@corp.com|gemini|5h'][0].callIdsTruncated).toBe(true);

            const merged = mergeQuotaCapState3Way(undefined, normA, normB);
            // Must NOT sum 250 + 250 = 500 via strictlyDisjoint because 2,000-ID legacy tails dropped earlier shared calls!
            expect(merged.settledCycles['alice@corp.com|gemini|5h'][0].pairedCostUsd).toBeCloseTo(250, 6);
        });

        it('#R3.9: mergeDailyLedgerState3Way upgrades settled partial calls with finalized active tokens/cost/telemetry before removing active copy', () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const partialSettledCall = makeLedgerRecordedCall({
                callId: 'conv-1|exec%3Ax-1%7Cstep%3A1',
                modelKey: 'Gemini 4 Neon',
                inputTokens: 2_000,
                outputTokens: 100,
                thinkingTokens: 10,
                credits: 1,
                estimatedCost: 0.05,
                createdAt: new Date(t0).toISOString(),
            });
            const finalizedActiveCall = makeLedgerRecordedCall({
                callId: 'conv-1|exec%3Ax-1%7Cstep%3A1',
                modelKey: 'Gemini 4 Neon',
                inputTokens: 2_000,
                outputTokens: 1_000,
                thinkingTokens: 200,
                credits: 5,
                estimatedCost: 0.50,
                ttftSeconds: 0.8,
                streamingSeconds: 4.0,
                createdAt: new Date(t0).toISOString(),
            });

            const hostASettled: Record<string, unknown> = {
                version: 1,
                dateKey: '2026-12-04',
                accounts: {},
                settled: [{
                    settledAt: new Date(t0 + 5_000).toISOString(),
                    settledCutoffTime: t0 + 5_000,
                    accountEmail: 'alice@corp.com',
                    poolModelIds: ['MODEL_PLACEHOLDER_M37'],
                    poolModelLabels: ['Gemini 4 Neon'],
                    totalCalls: 1,
                    totalInputTokens: 2_000,
                    totalOutputTokens: 100,
                    totalThinkingTokens: 10,
                    totalCacheRead: 0,
                    totalCacheCreation: 0,
                    totalCredits: 1,
                    totalEstimatedCost: 0.05,
                    modelCalls: { 'Gemini 4 Neon': 1 },
                    modelStats: {
                        'Gemini 4 Neon': {
                            calls: 1,
                            inputTokens: 2_000,
                            outputTokens: 100,
                            thinkingTokens: 10,
                            cacheReadTokens: 0,
                            cacheCreationTokens: 0,
                            credits: 1,
                            estimatedCost: 0.05,
                        },
                    },
                    settledCalls: [partialSettledCall],
                    recordedCallIds: [partialSettledCall.callId],
                }],
            };
            const hostBActive: Record<string, unknown> = {
                version: 1,
                dateKey: '2026-12-04',
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: 1,
                        totalInputTokens: 2_000,
                        totalOutputTokens: 1_000,
                        totalThinkingTokens: 200,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 5,
                        totalEstimatedCost: 0.50,
                        modelStats: {},
                        recordedCallIds: [finalizedActiveCall.callId],
                        recordedCalls: [finalizedActiveCall],
                    },
                },
                settled: [],
            };

            const merged = mergeDailyLedgerState3Way(undefined, hostASettled, hostBActive) as unknown as DailyLedgerState;
            expect(merged.accounts['alice@corp.com']?.totalCalls ?? 0).toBe(0);
            expect(merged.settled).toHaveLength(1);
            const settled = merged.settled[0];
            expect(settled.totalCalls).toBe(1);
            expect(settled.totalOutputTokens).toBe(1_000);
            expect(settled.totalThinkingTokens).toBe(200);
            expect(settled.totalCredits).toBe(5);
            expect(settled.totalEstimatedCost).toBeCloseTo(0.50, 6);
            expect(settled.modelStats?.['Gemini 4 Neon']?.outputTokens).toBe(1_000);
            expect(settled.modelTelemetry?.['Gemini 4 Neon']?.ttftCount).toBe(1);
            expect(settled.modelTelemetry?.['Gemini 4 Neon']?.streamingSum).toBeCloseTo(4.0, 6);
            expect(settled.settledCalls?.[0]?.outputTokens).toBe(1_000);
        });

        it('#R3.10: DailyLedger.restore indexes uncovered bare settled exec:E per ID even when settledCalls is non-empty, and reverse legacy match preserves bare exec:E against execStepOrdinal > 0', () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const dateKey = toLocalDateKey(new Date(t0));
            const unrelatedSettledCall = makeLedgerRecordedCall({
                callId: 'conv-1|exec%3Aother%7Cstep%3A1',
                inputTokens: 500,
                outputTokens: 50,
                estimatedCost: 0.02,
                createdAt: new Date(t0).toISOString(),
            });

            // 1. Settled entry has `settledCalls: [unrelatedSettledCall]` PLUS an ID-only bare `conv-1|exec%3Ashared` in `recordedCallIds`
            const restored = DailyLedger.restore({
                version: 1,
                dateKey,
                accounts: {},
                settled: [{
                    settledAt: new Date(t0 + 5_000).toISOString(),
                    settledCutoffTime: t0 + 10_000,
                    accountEmail: 'alice@corp.com',
                    poolModelIds: ['MODEL_PLACEHOLDER_M37'],
                    poolModelLabels: ['Gemini 4 Neon'],
                    totalCalls: 2,
                    totalInputTokens: 1_500,
                    totalOutputTokens: 150,
                    totalThinkingTokens: 0,
                    totalCacheRead: 0,
                    totalCacheCreation: 0,
                    totalCredits: 0,
                    totalEstimatedCost: 0.07,
                    modelCalls: { 'Gemini 4 Neon': 2 },
                    settledCalls: [unrelatedSettledCall],
                    recordedCallIds: [unrelatedSettledCall.callId, 'conv-1|exec%3Ashared'],
                }],
            });
            // Recording step-qualified Call #1 (`execStepOrdinal: 0`) <= cutoff claims the ID-only bare `exec:shared` -> 0 new calls!
            const added = restored.recordCalls([{
                dedupKey: 'conv-1|exec%3Ashared%7Cstep%3A1',
                cascadeId: 'conv-1',
                callIndex: 0,
                execStepOrdinal: 0,
                call: makeGMCall({
                    executionId: 'shared',
                    stepIndices: [1],
                    inputTokens: 1_000,
                    outputTokens: 100,
                    estimatedCost: 0.05,
                    accountEmail: 'alice@corp.com',
                    createdAt: new Date(t0 + 2_000).toISOString(),
                }),
            }]);
            expect(added).toBe(0);

            // 2. Reverse legacy match in `mergeDailyLedgerState3Way` & `DailyStore.mergeLateCalls`:
            // Settled/archived step-qualified Call #2 (`execStepOrdinal: 1`) must NEVER discard active/late bare `exec:E` (Call #1)!
            const settledStep2 = makeLedgerRecordedCall({
                callId: 'conv-2|exec%3Arev%7Cstep%3A5',
                inputTokens: 1_000,
                outputTokens: 200,
                estimatedCost: 0.10,
                execStepOrdinal: 1,
                createdAt: new Date(t0 + 1_000).toISOString(),
            });
            const activeBare1 = makeLedgerRecordedCall({
                callId: 'conv-2|exec%3Arev',
                inputTokens: 1_000,
                outputTokens: 200,
                estimatedCost: 0.10,
                createdAt: new Date(t0 + 500).toISOString(),
            });
            const mergedRev = mergeDailyLedgerState3Way(
                undefined,
                {
                    version: 1,
                    dateKey,
                    accounts: {},
                    settled: [{
                        settledAt: new Date(t0 + 5_000).toISOString(),
                        accountEmail: 'alice@corp.com',
                        poolModelIds: ['MODEL_PLACEHOLDER_M37'],
                        poolModelLabels: ['Gemini 4 Neon'],
                        totalCalls: 1,
                        totalInputTokens: 1_000,
                        totalOutputTokens: 200,
                        totalThinkingTokens: 0,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 0.10,
                        modelCalls: { 'Gemini 4 Neon': 1 },
                        settledCalls: [settledStep2],
                        recordedCallIds: [settledStep2.callId],
                    }],
                },
                {
                    version: 1,
                    dateKey,
                    accounts: {
                        'alice@corp.com': {
                            accountEmail: 'alice@corp.com',
                            totalCalls: 1,
                            totalInputTokens: 1_000,
                            totalOutputTokens: 200,
                            totalThinkingTokens: 0,
                            totalCacheRead: 0,
                            totalCacheCreation: 0,
                            totalCredits: 0,
                            totalEstimatedCost: 0.10,
                            modelStats: {},
                            recordedCallIds: [activeBare1.callId],
                            recordedCalls: [activeBare1],
                        },
                    },
                    settled: [],
                },
            ) as unknown as DailyLedgerState;
            expect(mergedRev.accounts['alice@corp.com']?.totalCalls).toBe(1);

            let storeData: DailyStoreState = {
                version: 1,
                records: {
                    [dateKey]: {
                        date: dateKey,
                        cycles: [{
                            startTime: new Date(t0).toISOString(),
                            endTime: new Date(t0 + 10_000).toISOString(),
                            totalReasoning: 1,
                            totalToolCalls: 0,
                            totalErrors: 0,
                            totalInputTokens: 1_000,
                            totalOutputTokens: 200,
                            estSteps: 1,
                            modelNames: ['Gemini 4 Neon'],
                            gmTotalCalls: 1,
                            gmTotalTokens: 1_200,
                            gmTotalAllTokens: 1_200,
                            estimatedCost: 0.10,
                            accountEmail: 'alice@corp.com',
                            recordedCallIds: [settledStep2.callId],
                            lateMergedCalls: {
                                [settledStep2.callId]: {
                                    callId: settledStep2.callId,
                                    createdAt: settledStep2.createdAt,
                                    createdAtMs: t0 + 1_000,
                                    modelId: 'MODEL_PLACEHOLDER_M37',
                                    modelKey: 'Gemini 4 Neon',
                                    inputTokens: 1_000,
                                    outputTokens: 200,
                                    thinkingTokens: 0,
                                    cacheReadTokens: 0,
                                    cacheCreationTokens: 0,
                                    credits: 0,
                                    estimatedCost: 0.10,
                                    accountEmail: 'alice@corp.com',
                                    execStepOrdinal: 1,
                                },
                            },
                        }],
                    },
                },
            };
            const store = new DailyStore();
            store.init({
                get: <T>(_k: string, def: T): T => (storeData as unknown as T) ?? def,
                update: async (_k: string, v: unknown) => { storeData = JSON.parse(JSON.stringify(v)) as DailyStoreState; },
            });
            const lateRes = store.mergeLateDayCalls(dateKey, [{
                callId: activeBare1.callId,
                createdAt: activeBare1.createdAt,
                createdAtMs: t0 + 500,
                modelId: 'MODEL_PLACEHOLDER_M37',
                modelKey: 'Gemini 4 Neon',
                inputTokens: 1_000,
                outputTokens: 200,
                thinkingTokens: 0,
                cacheReadTokens: 0,
                cacheCreationTokens: 0,
                credits: 0,
                estimatedCost: 0.10,
                accountEmail: 'alice@corp.com',
            }]);
            expect(lateRes.appliedCalls).toBe(1);
        });

        it('#R3.11a: QuotaCapStateCoordinator per-series rollback preserves concurrent series & DurableState stages rollback when _flushInFlight already snapshotted dirty state', async () => {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-r3-pin-'));
            tmpDirs.push(dir);
            const stateFile = path.join(dir, 'state.json');
            const ds = new DurableState(stateFile, { debounceMs: 5, retryDelayMs: 5, maxRetryAttempts: 0 });

            const coord = new QuotaCapStateCoordinator();
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const r1 = new Date(t0 + 5 * 3600_000).toISOString();
            const r2 = new Date(t0 + 10 * 3600_000).toISOString();
            const keyGem = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };
            const keyPrem = { account: 'alice@corp.com', pool: 'premium', window: '5h' as const };

            for (const k of [keyGem, keyPrem]) {
                coord.estimator.observe({ ...k, remainingFraction: 1.0, resetTime: r1, isFreshReset: true, observedAtMs: t0, calls: [] });
                coord.estimator.observe({
                    ...k,
                    remainingFraction: 0.50,
                    resetTime: r1,
                    observedAtMs: t0 + 5_000,
                    calls: [{ callId: `${k.pool}-1`, costUsd: 50, isPriced: true, timestampMs: t0 + 1_000 }],
                });
                coord.estimator.observe({ ...k, remainingFraction: 1.0, resetTime: r2, isFreshReset: true, observedAtMs: t0 + 10_000, calls: [] });
            }
            // Commit initial calibrated state + Gemini pin to disk
            coord.estimator.pinBaseline(keyGem, { impliedCapUsd: 100, resetEpoch: Date.parse(r1), label: 'GemPin' });
            expect((await coord.persistAndFlush(ds)).committed).toBe(true);

            // Simulate failed disk commit on `pin(keyPrem)` while an active observation also arrived on `keyGem`:
            // rolling back ONLY `keyPrem` must preserve `keyGem`'s active observation AND `GemPin`!
            coord.estimator.observe({
                ...keyGem,
                remainingFraction: 0.90,
                resetTime: r2,
                observedAtMs: t0 + 20_000,
                calls: [{ callId: 'gem-live-2', costUsd: 10, isPriced: true, timestampMs: t0 + 15_000 }],
            });
            const premSnap = coord.estimator.getPinSnapshot(keyPrem);
            coord.estimator.pinBaseline(keyPrem, { impliedCapUsd: 100, resetEpoch: Date.parse(r1), label: 'PremPinShouldRollback' });

            const failingDs = {
                getQuotaCapState: () => coord.estimator.serialize(),
                updateQuotaCapState: async (s: unknown) => normalizePersistedState(s),
                updateQuotaCapStateWithReceipt: async (s: unknown) => ({
                    state: normalizePersistedState(s),
                    receipt: { committed: false, revision: 1, pendingRevision: 2, status: 'failed' as const, retryScheduled: false },
                }),
                flush: async () => ({ committed: false, revision: 1, pendingRevision: 2, status: 'failed' as const, retryScheduled: false }),
            } as unknown as DurableState;

            const failedReceipt = await coord.persistAndFlush(failingDs, premSnap);
            expect(failedReceipt.committed).toBe(false);
            // `keyPrem` pin rolled back to null, while `keyGem` pin AND live $10 active spend remain intact!
            expect(coord.estimator.getPinSnapshot(keyPrem).prevPin).toBeNull();
            expect(coord.estimator.getPinSnapshot(keyGem).prevPin?.label).toBe('GemPin');
            expect(coord.estimator.getActiveCycle(keyGem)?.pairedCostUsd).toBeCloseTo(10, 6);

            // DurableState in-flight flush guard: if `_flushInFlight` already snapshotted a dirty state,
            // rolling back to `baseData` while `_flushInFlight` is active MUST stage a newer revision and flush it to disk!
            const baseState = ds.getQuotaCapState();
            const dirtyState = coord.estimator.serialize();
            dirtyState.pinnedBaselines['alice@corp.com|premium|5h'] = {
                impliedCapUsd: 100,
                pinnedAtMs: t0 + 30_000,
                sourceResetEpoch: Date.parse(r1),
                label: 'BadInFlightPin',
            };

            let releaseWriteGate!: () => void;
            const writeGate = new Promise<void>(r => { releaseWriteGate = r; });
            const origWriteFile = fs.promises.writeFile.bind(fs.promises);
            let gatedOnce = false;
            const writeSpy = vi.spyOn(fs.promises, 'writeFile').mockImplementation((async (...args: Parameters<typeof fs.promises.writeFile>) => {
                if (!gatedOnce && String(args[0]).includes('state.json')) {
                    gatedOnce = true;
                    await writeGate;
                }
                return origWriteFile(...args);
            }) as typeof fs.promises.writeFile);

            try {
                void ds.updateQuotaCapStateWithReceipt(dirtyState);
                const inFlightFlush = ds.flush();
                // Wait until `_flushInFlight` enters the gated `writeFile`
                await new Promise(r => setTimeout(r, 20));
                const rollbackPromise = ds.updateQuotaCapStateWithReceipt(baseState);
                releaseWriteGate();
                const [, rbRes] = await Promise.all([inFlightFlush, rollbackPromise]);
                expect(rbRes.receipt.committed).toBe(true);
            } finally {
                writeSpy.mockRestore();
                ds.dispose();
            }

            const reloaded = new DurableState(stateFile);
            expect(reloaded.getQuotaCapState().pinnedBaselines['alice@corp.com|premium|5h']).toBeUndefined();
            reloaded.dispose();
        });

        it('#R3.12: manual run() populates actual cooldownRemainingMs, blocks empty-launch flight attestation for named joiners, and verifies CLI-email matches on undefined joiner/cooldown', async () => {
            let nowMs = 1_700_000_000_000;
            let cliEmail: string | undefined;
            const runner = createAgyUsageCliRunner({
                platform: 'darwin',
                explicitBinaryPath: '/usr/local/bin/agy',
                existsSync: () => true,
                isExecutableFile: () => true,
                now: () => nowMs,
                execFileImpl: (_f, _a, _o, cb) => {
                    setTimeout(() => {
                        nowMs += 25;
                        cb(null, JSON.stringify({
                            ...(cliEmail ? { email: cliEmail } : {}),
                            groups: [{
                                displayName: 'Gemini Models',
                                buckets: [{ bucketId: 'g-5h', window: '5h', remainingFraction: 0.8, resetTime: '2026-12-04T15:00:00Z' }],
                            }],
                        }), '');
                    }, 10);
                },
            });

            // 1. Fresh manual run returns actual positive cooldownRemainingMs (~9,975ms, NOT 0!)
            const manualFresh = await runner.run({ trigger: 'manual', nowMs });
            expect(manualFresh.ok).toBe(true);
            expect(manualFresh.cooldownRemainingMs).toBeGreaterThan(9_000);
            expect(manualFresh.cooldownRemainingMs).toBeLessThanOrEqual(10_000);

            // 2. Empty-launch flight (`activeAccountEmail` omitted) joined by named Alice (`accountVerified: true`) with email-less CLI -> unverified!
            runner.resetCooldowns();
            nowMs += 20_000;
            const [emptyLaunch, namedJoiner] = await Promise.all([
                runner.run({ trigger: 'auto_fallback', nowMs }),
                runner.run({ trigger: 'manual', activeAccountEmail: 'alice@corp.com', accountVerified: true, nowMs }),
            ]);
            expect(emptyLaunch.ok && namedJoiner.ok).toBe(true);
            expect(namedJoiner.accountVerified).toBe(false);
            expect(namedJoiner.estimatorAccountKey).toBe(UNVERIFIED_CLI_ACCOUNT_KEY);

            // 3. Same-account joiner & cached cooldown with `accountVerified: undefined` STILL verify when CLI JSON emits matching `email`!
            runner.resetCooldowns();
            nowMs += 20_000;
            cliEmail = 'alice@corp.com';
            const [aliceLaunch, aliceUndefinedJoin] = await Promise.all([
                runner.run({ trigger: 'auto_fallback', activeAccountEmail: 'alice@corp.com', accountVerified: true, nowMs }),
                runner.run({ trigger: 'auto_fallback', activeAccountEmail: 'alice@corp.com', nowMs }),
            ]);
            expect(aliceLaunch.accountVerified).toBe(true);
            expect(aliceUndefinedJoin.accountVerified).toBe(true);
            expect(aliceUndefinedJoin.estimatorAccountKey).toBe('alice@corp.com');

            // Cached cooldown hit with `accountVerified: undefined` also verifies via cached `cliAccountEmail`!
            nowMs += 1_000;
            const aliceCooldown = await runner.run({ trigger: 'auto_fallback', activeAccountEmail: 'alice@corp.com', nowMs });
            expect(aliceCooldown.status).toBe('cooldown');
            expect(aliceCooldown.accountVerified).toBe(true);
            expect(aliceCooldown.estimatorAccountKey).toBe('alice@corp.com');
        });

        it('#R3.14a & #R3.18a-d: estimator rejects stale-epoch project() overrides, uses minEvictedTs-1, preserves legacyPairedBurnFloor & firstPostPlateauFraction, and downgrades strict-mode pending calls', () => {
            const t0 = Date.parse('2026-12-04T08:00:00.000Z');
            const r1Epoch = t0 + 5 * 3600_000;
            const r2Epoch = t0 + 10 * 3600_000;
            const r2Iso = new Date(r2Epoch).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            // #R3.14a: Stale `resetEpoch` override in `project()` is ignored so new cycle at 1.0 isn't projected at old cycle's 0.10!
            const est = new QuotaCapEstimator();
            est.observe({
                ...key,
                remainingFraction: 1.0,
                resetTime: new Date(r1Epoch).toISOString(),
                isFreshReset: true,
                observedAtMs: t0,
                calls: [],
            });
            est.observe({
                ...key,
                remainingFraction: 0.50,
                resetTime: new Date(r1Epoch).toISOString(),
                observedAtMs: t0 + 5_000,
                calls: [{ callId: 'c1', costUsd: 50, isPriced: true, timestampMs: t0 + 2_000 }],
            });
            est.observe({ ...key, remainingFraction: 1.0, resetTime: r2Iso, isFreshReset: true, observedAtMs: t0 + 10_000, calls: [] });
            const staleOverrideProj = est.project(key, { remainingFraction: 0.10, resetEpoch: r1Epoch });
            expect(staleOverrideProj.impliedRemainingUsd).toBeCloseTo(100, 5);
            const currentOverrideProj = est.project(key, { remainingFraction: 0.80, resetEpoch: r2Epoch });
            expect(currentOverrideProj.impliedRemainingUsd).toBeCloseTo(80, 5);

            // #R3.18a: Evicting >20,000 compactedCallIds uses `minEvictedTs - 1` (NOT `maxEvictedTs - 1`)
            const evictEst = new QuotaCapEstimator();
            evictEst.observe({ ...key, remainingFraction: 0.90, resetTime: r2Iso, observedAtMs: t0, calls: [] });
            // Insert call-early (t0 + 1_000) and call-late (t0 + 50_000) first so FIFO evicts BOTH when 20,502 total paired calls fold >20,000 IDs,
            // while an unseen call at t0 + 25_000 (between minEvictedTs=t0+1_000 and maxEvictedTs=t0+50_000) arrives afterwards!
            const batch20502 = [
                { callId: 'evict-first-early', costUsd: 1, isPriced: true, timestampMs: t0 + 1_000 },
                { callId: 'evict-second-late', costUsd: 1, isPriced: true, timestampMs: t0 + 50_000 },
                ...Array.from({ length: 20_500 }, (_, i) => ({
                    callId: `keep-${i}`,
                    costUsd: 0.01,
                    isPriced: true,
                    timestampMs: t0 + 60_000 + i,
                })),
            ];
            evictEst.observe({ ...key, remainingFraction: 0.80, resetTime: r2Iso, observedAtMs: t0 + 90_000, calls: batch20502 });
            expect(evictEst.getActiveCycle(key)!.evictedCallTimestampWatermarkMs).toBe(t0 + 1_000 - 1);
            evictEst.observe({
                ...key,
                remainingFraction: 0.79,
                resetTime: r2Iso,
                observedAtMs: t0 + 95_000,
                calls: [{ callId: 'unseen-middle-ts', costUsd: 10, isPriced: true, timestampMs: t0 + 25_000 }],
            });
            expect(evictEst.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(1 + 1 + 205 + 10, 4);

            // #R3.18b: Legacy active cycle whose `pairedBurnFraction` (0.40) exceeds `anchorFraction - monotonicFraction` (0.90 - 0.80 = 0.10)
            const legacyNorm = normalizePersistedState({
                version: 1,
                pinnedBaselines: {},
                settledCycles: {},
                activeCycles: {
                    'alice@corp.com|gemini|5h': {
                        resetEpoch: r2Epoch,
                        startedAtMs: t0,
                        lastObservedAtMs: t0 + 5_000,
                        anchorFraction: 0.90,
                        anchoredFromFreshReset: false,
                        lastObservedFraction: 0.80,
                        monotonicFraction: 0.80,
                        pairedBurnFraction: 0.40,
                        unattributedBurnFraction: 0,
                        pairedCostUsd: 40,
                        pricedCalls: 1,
                        unpricedCalls: 0,
                        inputTokens: 1_000,
                        outputTokens: 500,
                        thinkingTokens: 0,
                        cacheReadTokens: 0,
                        cacheCreationTokens: 0,
                        modelCosts: { 'Gemini 4 Neon': 40 },
                        seenCallIds: ['leg-1'],
                        pendingEntries: [],
                    },
                },
            });
            const legEst = QuotaCapEstimator.deserialize(legacyNorm);
            expect(legEst.getActiveCycle(key)!.pairedBurnFraction).toBeCloseTo(0.40, 6);
            expect(legEst.project(key).impliedCapUsd).toBeCloseTo(100, 5);

            // #R3.18c: `firstPostPlateauFraction` transfers ONLY `[0.85, 1.0]` (0.15) on cross-host plateau promotion, keeping `[0.60, 0.85]` unattributed
            const hostDrop = new QuotaCapEstimator();
            const hostPlat = new QuotaCapEstimator();
            hostDrop.observe({ ...key, remainingFraction: 1.0, resetTime: r2Iso, isFreshReset: true, observedAtMs: t0, calls: [] });
            hostPlat.observe({ ...key, remainingFraction: 1.0, resetTime: r2Iso, isFreshReset: true, observedAtMs: t0, calls: [] });
            // HostDrop sees unpaid drop 1.0 -> 0.85 (leaving plateau at 0.85), then unpaid drop 0.85 -> 0.60
            hostDrop.observe({ ...key, remainingFraction: 0.85, resetTime: r2Iso, observedAtMs: t0 + 5_000, calls: [] });
            hostDrop.observe({ ...key, remainingFraction: 0.60, resetTime: r2Iso, observedAtMs: t0 + 10_000, calls: [] });
            expect(hostDrop.getActiveCycle(key)!.firstPostPlateauFraction).toBeCloseTo(0.85, 6);
            // HostPlat buffered a $15 call while still on the 1.0 plateau
            hostPlat.observe({
                ...key,
                remainingFraction: 1.0,
                resetTime: r2Iso,
                observedAtMs: t0 + 3_000,
                calls: [{ callId: 'plat-call', costUsd: 15, isPriced: true, timestampMs: t0 + 2_000 }],
            });
            const mergedPlat = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, hostDrop.serialize(), hostPlat.serialize()),
            );
            expect(mergedPlat.getActiveCycle(key)!.pairedBurnFraction).toBeCloseTo(0.15, 6);
            expect(mergedPlat.getActiveCycle(key)!.unattributedBurnFraction).toBeCloseTo(0.25, 6);
            expect(mergedPlat.project(key).impliedCapUsd).toBeCloseTo(100, 5);

            // #R3.18d: Switching mapped -> strict (`isPriced: false`) downgrades buffered pending entry in place before pairing!
            const strictEst = new QuotaCapEstimator();
            strictEst.observe({ ...key, remainingFraction: 0.90, resetTime: r2Iso, observedAtMs: t0, calls: [] });
            strictEst.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: r2Iso,
                observedAtMs: t0 + 2_000,
                calls: [{ callId: 'orch-1', costUsd: 12, isPriced: true, timestampMs: t0 + 1_000 }],
            });
            // User switches pricing mode to strict before quota drops -> `orch-1` resubmitted with `isPriced: false, costUsd: 0`
            strictEst.observe({
                ...key,
                remainingFraction: 0.80,
                resetTime: r2Iso,
                observedAtMs: t0 + 5_000,
                calls: [{ callId: 'orch-1', costUsd: 0, isPriced: false, timestampMs: t0 + 1_000 }],
            });
            expect(strictEst.getActiveCycle(key)!.pairedCostUsd).toBe(0);
            expect(strictEst.getActiveCycle(key)!.unpricedCallCount).toBe(1);
            expect(strictEst.project(key).contaminated).toBe('partial_unpriced');
        });

        it('#R3.19: preserves dominant.unpriced at $0, upgrades unknown surface & settled timing telemetry, protects unhydrated GM stubs, and reserves exact CliUsageScanner JSONL matches in Pass 1', async () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const dateKey = toLocalDateKey(new Date(t0));

            // 1. `chooseRicherRecordedCall` preserves `dominant.unpriced === true` at $0 in both merge directions
            const staleZeroPlaceholder = makeLedgerRecordedCall({
                callId: 'c1|exec%3Aunp%7Cstep%3A1',
                inputTokens: 10,
                outputTokens: 0,
                estimatedCost: 0,
            });
            const dominantUnpriced = makeLedgerRecordedCall({
                callId: 'c1|exec%3Aunp%7Cstep%3A1',
                inputTokens: 1_000,
                outputTokens: 500,
                estimatedCost: 0,
                unpriced: true,
            });
            const wrapState = (c: LedgerRecordedCall): Record<string, unknown> => ({
                version: 1,
                dateKey,
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: 1,
                        totalInputTokens: c.inputTokens,
                        totalOutputTokens: c.outputTokens,
                        totalThinkingTokens: 0,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 0,
                        modelStats: {},
                        recordedCallIds: [c.callId],
                        recordedCalls: [c],
                    },
                },
                settled: [],
            });
            const mDir1 = mergeDailyLedgerState3Way(undefined, wrapState(staleZeroPlaceholder), wrapState(dominantUnpriced)) as unknown as DailyLedgerState;
            const mDir2 = mergeDailyLedgerState3Way(undefined, wrapState(dominantUnpriced), wrapState(staleZeroPlaceholder)) as unknown as DailyLedgerState;
            expect(mDir1.accounts['alice@corp.com'].recordedCalls[0].unpriced).toBe(true);
            expect(mDir2.accounts['alice@corp.com'].recordedCalls[0].unpriced).toBe(true);

            // 2. DailyLedger upgrades `'unknown'` surface on legacy collapse AND reconciles timing-only finalization on settled entries
            vi.useFakeTimers({ toFake: ['Date'] });
            try {
                vi.setSystemTime(t0 + 10_000);
                const ledger = new DailyLedger(dateKey);
                ledger.recordCalls([{
                    dedupKey: 'c1|exec:surf-1',
                    cascadeId: 'c1',
                    callIndex: 0,
                    surface: 'unknown',
                    call: makeGMCall({
                        model: 'MODEL_PLACEHOLDER_M37',
                        modelDisplay: 'Gemini 4 Neon',
                        executionId: 'surf-1',
                        stepIndices: [],
                        inputTokens: 500,
                        outputTokens: 100,
                        ttftSeconds: 0,
                        streamingSeconds: 0,
                        accountEmail: 'alice@corp.com',
                        createdAt: new Date(t0 + 1_000).toISOString(),
                    }),
                }]);
                ledger.recordCalls([{
                    dedupKey: 'c1|exec:surf-1|step:1',
                    cascadeId: 'c1',
                    callIndex: 0,
                    execStepOrdinal: 0,
                    surface: 'app',
                    call: makeGMCall({
                        model: 'MODEL_PLACEHOLDER_M37',
                        modelDisplay: 'Gemini 4 Neon',
                        executionId: 'surf-1',
                        stepIndices: [1],
                        inputTokens: 500,
                        outputTokens: 100,
                        ttftSeconds: 0,
                        streamingSeconds: 0,
                        accountEmail: 'alice@corp.com',
                        createdAt: new Date(t0 + 1_000).toISOString(),
                    }),
                }]);
                expect(ledger.getAccountActive('alice@corp.com')!.recordedCalls[0].surface).toBe('app');

                // Settle, then reconcile timing-only finalization (`ttftSeconds: 0.7`, `streamingSeconds: 2.5` with unchanged tokens/cost)
                ledger.settleForQuotaReset(['MODEL_PLACEHOLDER_M37'], 'alice@corp.com', t0 + 5_000);
                const reconciledTiming = ledger.reconcileRecordedCalls([{
                    dedupKey: 'c1|exec:surf-1|step:1',
                    cascadeId: 'c1',
                    callIndex: 0,
                    execStepOrdinal: 0,
                    surface: 'app',
                    call: makeGMCall({
                        model: 'MODEL_PLACEHOLDER_M37',
                        modelDisplay: 'Gemini 4 Neon',
                        executionId: 'surf-1',
                        stepIndices: [1],
                        inputTokens: 500,
                        outputTokens: 100,
                        ttftSeconds: 0.7,
                        streamingSeconds: 2.5,
                        accountEmail: 'alice@corp.com',
                        createdAt: new Date(t0 + 1_000).toISOString(),
                    }),
                }]);
                expect(reconciledTiming).toBe(1);
                const settledEntry = ledger.serialize().settled?.[0];
                const settledTel = settledEntry?.modelTelemetry ? Object.values(settledEntry.modelTelemetry)[0] : undefined;
                expect(settledTel?.ttftCount).toBe(1);
                expect(settledTel?.streamingSum).toBeCloseTo(2.5, 6);

                // 3. Unhydrated GMTracker stub (`hydrated: false, calls: []`, `lastRecorded = 3`) does NOT trigger false REVERT
                const seedGm = new GMTracker();
                ((seedGm as unknown as { _cache: Map<string, GMConversationData> })._cache).set(
                    'conv-stub',
                    makeConversationData('conv-stub', [
                        makeGMCall({ executionId: 's1' }),
                        makeGMCall({ executionId: 's2' }),
                        makeGMCall({ executionId: 's3' }),
                    ]),
                );
                seedGm.markLedgerEntriesRecorded(seedGm.getNewCallsSinceLastRecord().entries);
                const gm = GMTracker.restore(seedGm.serialize());
                const stubPoll = gm.getNewCallsSinceLastRecord();
                expect(stubPoll.revertedCascadeIds).toEqual([]);
                expect(((gm as unknown as { _ledgerPositions: Map<string, number> })._ledgerPositions).get('conv-stub')).toBe(3);
            } finally {
                vi.useRealTimers();
            }

            // 4. CliUsageScanner Pass-1 exact reservation: `.db` has ONLY `exec:E|step:2`; `.jsonl` has stepless `exec:E` BEFORE `exec:E|step:2` -> BOTH survive (2 calls)!
            const cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-r3-cli-'));
            tmpDirs.push(cliDir);
            fs.mkdirSync(path.join(cliDir, 'conversations'), { recursive: true });
            fs.mkdirSync(path.join(cliDir, 'sessions'), { recursive: true });
            const sec = Math.floor(t0 / 1000);
            const iso = new Date(sec * 1000).toISOString();
            const blobStep2 = buildGenMetadataBlob({
                executionId: 'exec-pass1',
                stepIndices: [2],
                inputTokens: 100,
                outputTokens: 50,
                createdAtSec: sec,
            });
            fs.writeFileSync(path.join(cliDir, 'conversations', 's-pass1.db'), 'SQLite format 3\0');
            fs.writeFileSync(
                path.join(cliDir, 'sessions', 's-pass1.jsonl'),
                [
                    // Earlier stepless call in same executionId + same second + same tokens!
                    JSON.stringify({ execution_id: 'exec-pass1', step_indices: [], model: 'gemini-4-neon-high', created_at: iso, usage: { input_tokens: 100, output_tokens: 50 } }),
                    // Exact match for `.db`'s `exec:exec-pass1|step:2`!
                    JSON.stringify({ execution_id: 'exec-pass1', step_indices: [2], model: 'gemini-4-neon-high', created_at: iso, usage: { input_tokens: 100, output_tokens: 50 } }),
                ].join('\n') + '\n',
            );
            const scanner = new CliUsageScanner();
            const scanRes = await scanner.scanAsync({
                cliRootDir: cliDir,
                now: new Date(sec * 1000 + 5_000),
                sqliteOpen: (() => ({
                    prepare: (sql: string) => ({
                        all: () => (sql.includes('gen_metadata') ? [{ idx: 0, data: blobStep2 }] : []),
                    }),
                    close: () => {},
                })) as never,
            });
            expect(scanRes.days).toHaveLength(1);
            expect(scanRes.days[0].calls).toBe(2);
            expect(scanRes.days[0].inputTokens).toBe(200);
        });
    });

    // ─── Round-4 Core P2 Closeout Suite (#53.1 .. #53.11) ────────────────────

    describe('Round-4 Core P2 Closeout Suite (#53.1 .. #53.11)', () => {
        it('#53.1: mergeDailyLedgerState3Way upgrades settled X when base already held active X (dropped from merged.accounts)', () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const partialX = makeLedgerRecordedCall({
                callId: 'conv-b|exec%3Abase-x%7Cstep%3A1',
                modelKey: 'Gemini 4 Neon',
                inputTokens: 2_000,
                outputTokens: 100,
                estimatedCost: 0.05,
                createdAt: new Date(t0).toISOString(),
            });
            const finalizedX = makeLedgerRecordedCall({
                ...partialX,
                outputTokens: 1_000,
                estimatedCost: 0.50,
                streamingSeconds: 3.2,
            });
            const makeActiveState = (c: LedgerRecordedCall): Record<string, unknown> => ({
                version: 1,
                dateKey: '2026-12-04',
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: 1,
                        totalInputTokens: c.inputTokens,
                        totalOutputTokens: c.outputTokens,
                        totalThinkingTokens: c.thinkingTokens,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: c.estimatedCost,
                        modelStats: {},
                        recordedCallIds: [c.callId],
                        recordedCalls: [c],
                    },
                },
                settled: [],
            });
            const base = makeActiveState(partialX);
            const hostASettled: Record<string, unknown> = {
                version: 1,
                dateKey: '2026-12-04',
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: 0,
                        totalInputTokens: 0,
                        totalOutputTokens: 0,
                        totalThinkingTokens: 0,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: 0,
                        modelStats: {},
                        recordedCallIds: [],
                        recordedCalls: [],
                    },
                },
                settled: [{
                    settledAt: new Date(t0 + 5_000).toISOString(),
                    settledCutoffTime: t0 + 5_000,
                    accountEmail: 'alice@corp.com',
                    poolModelIds: ['MODEL_PLACEHOLDER_M37'],
                    poolModelLabels: ['Gemini 4 Neon'],
                    totalCalls: 1,
                    totalInputTokens: 2_000,
                    totalOutputTokens: 100,
                    totalThinkingTokens: 100,
                    totalCacheRead: 0,
                    totalCacheCreation: 0,
                    totalCredits: 0,
                    totalEstimatedCost: 0.05,
                    modelCalls: { 'Gemini 4 Neon': 1 },
                    modelStats: {
                        'Gemini 4 Neon': {
                            calls: 1,
                            inputTokens: 2_000,
                            outputTokens: 100,
                            thinkingTokens: 100,
                            cacheReadTokens: 0,
                            cacheCreationTokens: 0,
                            credits: 0,
                            estimatedCost: 0.05,
                        },
                    },
                    settledCalls: [partialX],
                    recordedCallIds: [partialX.callId],
                }],
            };
            const hostBFinalized = makeActiveState(finalizedX);

            const m1 = mergeDailyLedgerState3Way(base, hostASettled, hostBFinalized) as unknown as DailyLedgerState;
            const m2 = mergeDailyLedgerState3Way(base, hostBFinalized, hostASettled) as unknown as DailyLedgerState;
            for (const m of [m1, m2]) {
                expect(m.accounts['alice@corp.com']?.totalCalls ?? 0).toBe(0);
                expect(m.settled[0].totalOutputTokens).toBe(1_000);
                expect(m.settled[0].totalEstimatedCost).toBeCloseTo(0.50, 6);
                expect(m.settled[0].settledCalls?.[0]?.outputTokens).toBe(1_000);
            }
        });

        it('#53.2, #53.7, #53.8 & #53.9: estimator upgrades uncompacted row from peer compactedCallMeta, preserves floor with pairedIntervals, sets firstPostPlateauFraction on >2h gap, and preserves strictUnpriced across merge', () => {
            const t0 = Date.parse('2026-12-04T08:00:00.000Z');
            const rIso = new Date(t0 + 6 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            // 1. #53.2: Both hosts have `__rollup__`; `winAct` (`ours`, larger rollup = $600) still holds explicit `call:target-x` at $1,
            // while `otherAct` (`theirs`, smaller rollup = $505) folded `target-x` into `compactedCallMeta['target-x']` at $5!
            const hostWin = new QuotaCapEstimator();
            const hostOther = new QuotaCapEstimator();
            hostWin.observe({ ...key, remainingFraction: 1.0, resetTime: rIso, isFreshReset: true, observedAtMs: t0, calls: [] });
            hostOther.observe({ ...key, remainingFraction: 1.0, resetTime: rIso, isFreshReset: true, observedAtMs: t0, calls: [] });

            // HostWin pairs 600 $1 calls (t0+1000..t0+1599) + `target-x` ($1 at t0+90_000, so `target-x` stays uncompacted in `ledgerEntries`!)
            const winCalls = [
                ...Array.from({ length: 600 }, (_, i) => ({
                    callId: `shared-${i}`,
                    costUsd: 1.0,
                    isPriced: true,
                    timestampMs: t0 + 1_000 + i,
                })),
                { callId: 'target-x', costUsd: 1.0, isPriced: true, timestampMs: t0 + 90_000, outputTokens: 100 },
            ];
            hostWin.observe({ ...key, remainingFraction: 0.50, resetTime: rIso, observedAtMs: t0 + 95_000, calls: winCalls });
            expect(hostWin.getActiveCycle(key)!.ledgerEntries['call:target-x']?.costUsd).toBeCloseTo(1.0, 6);

            // HostOther pairs `target-x` FIRST at $5 (t0+500) + first 500 `shared-0..499` ($1 each at t0+1000..1499),
            // so `target-x` ($5) IS folded into `otherAct.compactedCallMeta['target-x']` while `otherRollup` ($5) < `winRollup` ($101)!
            const otherCalls = [
                { callId: 'target-x', costUsd: 5.0, isPriced: true, timestampMs: t0 + 500, outputTokens: 500 },
                ...Array.from({ length: 500 }, (_, i) => ({
                    callId: `shared-${i}`,
                    costUsd: 1.0,
                    isPriced: true,
                    timestampMs: t0 + 1_000 + i,
                })),
            ];
            hostOther.observe({ ...key, remainingFraction: 0.50, resetTime: rIso, observedAtMs: t0 + 95_000, calls: otherCalls });
            expect(hostOther.getActiveCycle(key)!.compactedCallMeta?.['target-x']?.costUsd).toBeCloseTo(5.0, 6);

            const mergedMetaUpgrade = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, hostWin.serialize(), hostOther.serialize()),
            );
            // Total = 600 * $1 + $5 (`target-x`) = $605 (NOT $601!)
            expect(mergedMetaUpgrade.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(605, 5);

            // 2. #53.7: State that ALREADY has `pairedIntervals: [[0.80, 0.90]]` alongside `pairedBurnFraction: 0.40` preserves 0.40 (not 0.10 or 0.50!)
            const existingIntervalsNorm = normalizePersistedState({
                version: 1,
                pinnedBaselines: {},
                settledCycles: {},
                activeCycles: {
                    'alice@corp.com|gemini|5h': {
                        resetEpoch: Date.parse(rIso),
                        startedAtMs: t0,
                        lastObservedAtMs: t0 + 5_000,
                        anchorFraction: 0.90,
                        monotonicFraction: 0.80,
                        anchoredFromFreshReset: false,
                        pairedBurnFraction: 0.40,
                        unattributedBurnFraction: 0,
                        pairedCostUsd: 40,
                        pricedCallCount: 1,
                        unpricedCallCount: 0,
                        inputTokens: 1_000,
                        outputTokens: 500,
                        cacheReadTokens: 0,
                        cacheCreationTokens: 0,
                        modelCosts: { 'Gemini 4 Neon': 40 },
                        seenCallIds: ['leg-1'],
                        pairedIntervals: [[0.80, 0.90]],
                        ledgerEntries: {
                            'call:leg-1': {
                                id: 'call:leg-1',
                                timestampMs: t0 + 1_000,
                                costUsd: 40,
                                pricedCalls: 1,
                                unpricedCalls: 0,
                                inputTokens: 1_000,
                                outputTokens: 500,
                                cacheReadTokens: 0,
                                cacheCreationTokens: 0,
                                phase: 'paired',
                            },
                        },
                    },
                },
            });
            expect(existingIntervalsNorm.activeCycles['alice@corp.com|gemini|5h'].legacyPairedBurnFloor).toBeCloseTo(0.40, 6);
            const peerCopy = normalizePersistedState({
                ...existingIntervalsNorm,
                activeCycles: {
                    'alice@corp.com|gemini|5h': {
                        ...existingIntervalsNorm.activeCycles['alice@corp.com|gemini|5h'],
                        lastObservedAtMs: t0 + 10_000,
                    },
                },
            });
            const mergedFloor = mergeQuotaCapState3Way(undefined, existingIntervalsNorm, peerCopy);
            expect(mergedFloor.activeCycles['alice@corp.com|gemini|5h'].pairedBurnFraction).toBeCloseTo(0.40, 6);

            // 3. #53.8: >2h offline wakeup from 1.0 -> 0.85 sets `firstPostPlateauFraction = 0.85`
            const gapHost = new QuotaCapEstimator();
            const platHost = new QuotaCapEstimator();
            gapHost.observe({ ...key, remainingFraction: 1.0, resetTime: rIso, isFreshReset: true, observedAtMs: t0, calls: [] });
            platHost.observe({ ...key, remainingFraction: 1.0, resetTime: rIso, isFreshReset: true, observedAtMs: t0, calls: [] });
            platHost.observe({
                ...key,
                remainingFraction: 1.0,
                resetTime: rIso,
                observedAtMs: t0 + 2_000,
                calls: [{ callId: 'plat-before-gap', costUsd: 15, isPriced: true, timestampMs: t0 + 1_000 }],
            });
            // GapHost wakes after 3h (>2h) at 0.85, then sees another unpaid drop to 0.60
            gapHost.observe({ ...key, remainingFraction: 0.85, resetTime: rIso, observedAtMs: t0 + 3 * 3600_000, calls: [] });
            expect(gapHost.getActiveCycle(key)!.firstPostPlateauFraction).toBeCloseTo(0.85, 6);
            gapHost.observe({ ...key, remainingFraction: 0.60, resetTime: rIso, observedAtMs: t0 + 3 * 3600_000 + 5_000, calls: [] });
            const mergedGapPlat = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(undefined, gapHost.serialize(), platHost.serialize()),
            );
            expect(mergedGapPlat.getActiveCycle(key)!.pairedBurnFraction).toBeCloseTo(0.15, 6);
            expect(mergedGapPlat.getActiveCycle(key)!.unattributedBurnFraction).toBeCloseTo(0.25, 6);

            // 4. #53.9: Mapped -> strict downgrade sets `strictUnpriced: true` and survives 3-way merge against stale mapped $12 peer
            const strictHost = new QuotaCapEstimator();
            strictHost.observe({ ...key, remainingFraction: 0.90, resetTime: rIso, observedAtMs: t0, calls: [] });
            strictHost.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 2_000,
                calls: [{ callId: 'strict-c1', costUsd: 12, isPriced: true, timestampMs: t0 + 1_000 }],
            });
            const preSwitchPeer = strictHost.serialize();
            // Switch to strict (`isPriced: false, costUsd: 0`) while still pending at 0.90
            strictHost.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 4_000,
                calls: [{ callId: 'strict-c1', costUsd: 0, isPriced: false, timestampMs: t0 + 1_000 }],
            });
            expect(strictHost.getActiveCycle(key)!.ledgerEntries['call:strict-c1']?.strictUnpriced).toBe(true);
            for (const mergedStrict of [
                mergeQuotaCapState3Way(preSwitchPeer, preSwitchPeer, strictHost.serialize()),
                mergeQuotaCapState3Way(preSwitchPeer, strictHost.serialize(), preSwitchPeer),
            ]) {
                const rehydrated = QuotaCapEstimator.deserialize(mergedStrict);
                expect(rehydrated.getActiveCycle(key)!.ledgerEntries['call:strict-c1']?.costUsd).toBe(0);
                expect(rehydrated.getActiveCycle(key)!.ledgerEntries['call:strict-c1']?.strictUnpriced).toBe(true);
            }
        });

        it('#53.3 & #53.4: GMTracker persists accountSwitchedAtMs across reload for new manifest workers and defers status="unknown" manifest worker trailing nostep frames', async () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            let fakeNow = t0;
            const dummyLs = { pid: 1, port: 12345, csrfToken: 'tok', useTls: false };

            const gm1 = new GMTracker({ now: () => fakeNow });
            gm1.setCurrentAccount('alice@corp.com', t0);
            await gm1.fetchAll(dummyLs, []);
            fakeNow = t0 + 20_000;
            gm1.setCurrentAccount('bob@corp.com', t0 + 20_000);

            // Reload while on Bob (`t0 + 22_000`), then spawn a new manifest worker with 1 completed call at `t0 + 25_000`
            // PLUS a trailing unfinalized `nostep` streaming frame (`status: 'unknown'`, `killed: false`)!
            fakeNow = t0 + 22_000;
            const gmReloaded = GMTracker.restore(gm1.serialize(), { now: () => fakeNow });
            fakeNow = t0 + 30_000;
            const summary = await gmReloaded.fetchAll(
                dummyLs,
                [{ cascadeId: 'worker-post-reload', title: 'Worker', stepCount: 2, status: 'unknown', manifestMember: true, killed: false }],
                undefined,
                undefined,
                async () => [
                    {
                        stepIndices: [0],
                        executionId: 'w-done-1',
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M37',
                            usage: { inputTokens: 1_000, outputTokens: 250 },
                            chatStartMetadata: { createdAt: new Date(t0 + 25_000).toISOString() },
                        },
                    },
                    {
                        stepIndices: [],
                        executionId: 'w-streaming-2',
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M37',
                            usage: { inputTokens: 1_200, outputTokens: 30 },
                            chatStartMetadata: { createdAt: new Date(t0 + 29_000).toISOString() },
                        },
                    },
                ],
            );

            // #53.3: Completed call #1 was NOT startup-baselined away after reload!
            const newEntries = gmReloaded.getNewCallsSinceLastRecord().entries;
            expect(newEntries.some(e => e.call.executionId === 'w-done-1' && !e.call.accountInferred)).toBe(true);

            // #53.4: `status: 'unknown'` live manifest worker sets `deferTrailingInFlight: true`, deferring trailing `nostep` `w-streaming-2`!
            expect(summary.conversations[0].deferTrailingInFlight).toBe(true);
            const collected = collectPoolCallsForQuotaCap({
                accountEmail: 'bob@corp.com',
                gmSummary: summary,
                activeCycleStartedAtByPool: new Map([['gemini', t0 + 20_000]]),
                nowMs: t0 + 30_000,
            }).get('gemini') ?? [];
            expect(collected).toHaveLength(1);
            expect(collected[0].callId).toContain('w-done-1');
        });

        it('#53.5 & #53.11: DailyLedger.restore active execStepOrdinal > 0 never suppresses ID-only settled Call #1, and single-call surface upgrade initializes surfaceBreakdown on multi-call buckets', () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const dateKey = toLocalDateKey(new Date(t0));

            // 1. #53.5: ID-only settled bare `c1|exec%3Asplit` (Call #1) + active `c1|exec%3Asplit%7Cstep%3A5` (`execStepOrdinal: 1`, Call #2)
            const activeCall2 = makeLedgerRecordedCall({
                callId: 'c1|exec%3Asplit%7Cstep%3A5',
                execStepOrdinal: 1,
                createdAt: new Date(t0 + 8_000).toISOString(),
            });
            const restored = DailyLedger.restore({
                version: 1,
                dateKey,
                accounts: {
                    'alice@corp.com': {
                        accountEmail: 'alice@corp.com',
                        totalCalls: 1,
                        totalInputTokens: activeCall2.inputTokens,
                        totalOutputTokens: activeCall2.outputTokens,
                        totalThinkingTokens: activeCall2.thinkingTokens,
                        totalCacheRead: 0,
                        totalCacheCreation: 0,
                        totalCredits: 0,
                        totalEstimatedCost: activeCall2.estimatedCost,
                        modelStats: {},
                        recordedCallIds: [activeCall2.callId],
                        recordedCalls: [activeCall2],
                    },
                },
                settled: [{
                    settledAt: new Date(t0 + 5_000).toISOString(),
                    settledCutoffTime: t0 + 5_000,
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
                    recordedCallIds: ['c1|exec%3Asplit'],
                }],
            });

            // Replaying step-qualified Call #1 (`execStepOrdinal: 0`) claims settled bare `c1|exec%3Asplit` -> 0 added!
            const addedCall1 = restored.recordCalls([{
                dedupKey: 'c1|exec%3Asplit%7Cstep%3A1',
                cascadeId: 'c1',
                callIndex: 0,
                execStepOrdinal: 0,
                call: makeGMCall({
                    executionId: 'split',
                    stepIndices: [1],
                    accountEmail: 'alice@corp.com',
                    createdAt: new Date(t0 + 2_000).toISOString(),
                }),
            }]);
            expect(addedCall1).toBe(0);

            // 2. #53.11: Multi-call `'unknown'` bucket (`totalCalls = 2`, no `surfaceBreakdown`) upgrading 1 call to `'app'` builds `{ unknown: 1, app: 1 }`!
            vi.useFakeTimers({ toFake: ['Date'] });
            try {
                vi.setSystemTime(t0 + 10_000);
                const multiLedger = new DailyLedger(dateKey);
                multiLedger.recordCalls([
                    {
                        dedupKey: 'c1|exec:m1',
                        cascadeId: 'c1',
                        callIndex: 0,
                        surface: 'unknown',
                        call: makeGMCall({ executionId: 'm1', stepIndices: [], inputTokens: 100, outputTokens: 50, accountEmail: 'alice@corp.com', createdAt: new Date(t0 + 1_000).toISOString() }),
                    },
                    {
                        dedupKey: 'c1|exec:m2',
                        cascadeId: 'c1',
                        callIndex: 1,
                        surface: 'unknown',
                        call: makeGMCall({ executionId: 'm2', stepIndices: [], inputTokens: 300, outputTokens: 150, accountEmail: 'alice@corp.com', createdAt: new Date(t0 + 2_000).toISOString() }),
                    },
                ]);
                expect(multiLedger.getAccountActive('alice@corp.com')!.surfaceBreakdown).toBeUndefined();

                // Claim `m1` alone with `surface: 'app'`
                multiLedger.recordCalls([{
                    dedupKey: 'c1|exec:m1|step:1',
                    cascadeId: 'c1',
                    callIndex: 0,
                    execStepOrdinal: 0,
                    surface: 'app',
                    call: makeGMCall({ executionId: 'm1', stepIndices: [1], inputTokens: 100, outputTokens: 50, accountEmail: 'alice@corp.com', createdAt: new Date(t0 + 1_000).toISOString() }),
                }]);
                const multiBucket = multiLedger.getAccountActive('alice@corp.com')!;
                expect(multiBucket.surfaceBreakdown?.app?.calls).toBe(1);
                expect(multiBucket.surfaceBreakdown?.unknown?.calls).toBe(1);
                expect(multiBucket.surfaceBreakdown?.unknown?.inputTokens).toBe(300);
            } finally {
                vi.useRealTimers();
            }
        });

        it('#53.6 & #53.10: persistAndFlush honors pUpdate commit receipt + live merged rollback base, and CliUsageScanner buffers brain/ + sessions/ JSONL before 2-pass matching', async () => {
            const t0 = Date.parse('2026-12-04T10:00:00.000Z');
            const r1 = Date.parse('2026-12-04T15:00:00.000Z');
            const keyGem = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };
            const keyPrem = { account: 'alice@corp.com', pool: 'premium', window: '5h' as const };

            // 1a. #53.6: `pUpdate` committed (rev 1) + merged peer's `PremPeerPin`, while `flush()` returned `committed: false` on a later unrelated write!
            const coord1 = new QuotaCapStateCoordinator();
            coord1.estimator.pinBaseline(keyGem, { impliedCapUsd: 100, resetEpoch: r1, label: 'LocalGemPin' });
            const mergedWithPeer = coord1.estimator.serialize();
            mergedWithPeer.pinnedBaselines['alice@corp.com|premium|5h'] = {
                impliedCapUsd: 200,
                pinnedAtMs: t0,
                resetEpoch: r1,
                label: 'PeerPremPin',
            };
            const dsPartialFlush = {
                getQuotaCapState: () => mergedWithPeer,
                updateQuotaCapState: async (s: unknown) => normalizePersistedState(s),
                updateQuotaCapStateWithReceipt: async () => ({
                    state: mergedWithPeer,
                    receipt: { committed: true, revision: 1, pendingRevision: 2, status: 'committed' as const, retryScheduled: false },
                }),
                flush: async () => ({ committed: false, revision: 1, pendingRevision: 2, status: 'failed' as const, retryScheduled: false }),
            } as unknown as DurableState;

            const rec1 = await coord1.persistAndFlush(dsPartialFlush, { seriesKey: 'alice@corp.com|gemini|5h', prevPin: null });
            expect(rec1.committed).toBe(true);
            expect(coord1.estimator.getPinnedBaseline(keyGem)?.label).toBe('LocalGemPin');
            expect(coord1.estimator.getPinnedBaseline(keyPrem)?.label).toBe('PeerPremPin');

            // 1b. #53.6: When `pUpdate` fails, rollback uses `durableState.getQuotaCapState()` (preserving `PeerPremPin`) instead of stale `lastSyncedState`!
            const coord2 = new QuotaCapStateCoordinator();
            const snapGem = coord2.estimator.getPinSnapshot(keyGem);
            coord2.estimator.pinBaseline(keyGem, { impliedCapUsd: 100, resetEpoch: r1, label: 'ShouldRollback' });
            let rolledBackArg: unknown = null;
            const dsLivePeerBase = {
                getQuotaCapState: () => mergedWithPeer,
                updateQuotaCapState: async (s: unknown) => {
                    rolledBackArg = s;
                    return normalizePersistedState(s);
                },
                updateQuotaCapStateWithReceipt: async () => ({
                    state: mergedWithPeer,
                    receipt: { committed: false, revision: 0, pendingRevision: 1, status: 'failed' as const, retryScheduled: false },
                }),
                flush: async () => ({ committed: false, revision: 0, pendingRevision: 1, status: 'failed' as const, retryScheduled: false }),
            } as unknown as DurableState;

            const rec2 = await coord2.persistAndFlush(dsLivePeerBase, snapGem);
            expect(rec2.committed).toBe(false);
            const rbNorm = normalizePersistedState(rolledBackArg);
            expect(rbNorm.pinnedBaselines['alice@corp.com|gemini|5h']).toBeUndefined();
            expect(rbNorm.pinnedBaselines['alice@corp.com|premium|5h']?.label).toBe('PeerPremPin');

            // 2. #53.10: `brain/s-buf/transcript.jsonl` has stepless `exec-buf`, `sessions/s-buf.jsonl` has exact `exec-buf|step:2`,
            // and `conversations/s-buf.db` has ONLY `exec-buf|step:2` -> BOTH survive (2 calls) in `scan` and `scanAsync`!
            const cliDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-r4-cli-'));
            tmpDirs.push(cliDir);
            fs.mkdirSync(path.join(cliDir, 'conversations'), { recursive: true });
            fs.mkdirSync(path.join(cliDir, 'brain', 's-buf'), { recursive: true });
            fs.mkdirSync(path.join(cliDir, 'sessions'), { recursive: true });
            const sec = Math.floor(t0 / 1000);
            const iso = new Date(sec * 1000).toISOString();
            const blobStep2 = buildGenMetadataBlob({
                executionId: 'exec-buf',
                stepIndices: [2],
                inputTokens: 100,
                outputTokens: 50,
                createdAtSec: sec,
            });
            fs.writeFileSync(path.join(cliDir, 'conversations', 's-buf.db'), 'SQLite format 3\0');
            fs.writeFileSync(
                path.join(cliDir, 'brain', 's-buf', 'transcript.jsonl'),
                JSON.stringify({ execution_id: 'exec-buf', step_indices: [], model: 'gemini-4-neon-high', created_at: iso, usage: { input_tokens: 100, output_tokens: 50 } }) + '\n',
            );
            fs.writeFileSync(
                path.join(cliDir, 'sessions', 's-buf.jsonl'),
                JSON.stringify({ execution_id: 'exec-buf', step_indices: [2], model: 'gemini-4-neon-high', created_at: iso, usage: { input_tokens: 100, output_tokens: 50 } }) + '\n',
            );
            const sqliteMock = () => ({
                prepare: (sql: string) => ({
                    all: () => (sql.includes('gen_metadata') ? [{ idx: 0, data: blobStep2 }] : []),
                }),
                close: () => {},
            });
            const scanner = new CliUsageScanner();
            const syncRes = scanner.scan({ cliRootDir: cliDir, now: new Date(sec * 1000 + 5_000), sqliteOpen: sqliteMock as never });
            scanner.clearCache();
            const asyncRes = await scanner.scanAsync({ cliRootDir: cliDir, now: new Date(sec * 1000 + 5_000), sqliteOpen: sqliteMock as never });
            expect(syncRes.days[0].calls).toBe(2);
            expect(asyncRes.days[0].calls).toBe(2);
        });

        it('#62.1: GMTracker keeps persistent #postReloadDiscoveredMembers across multi-poll nostep -> step:3 finalization and clears on account switch', async () => {
            const t0 = Date.parse('2026-12-04T11:00:00.000Z');
            let fakeNow = t0;
            const dummyLs = { pid: 1, port: 12345, csrfToken: 'tok', useTls: false };

            // Simulate restored post-switch state where `hasSwitchedAccount: true` and `accountSwitchedAtMs` is absent (`0`)
            const gmInit = new GMTracker({ now: () => fakeNow });
            gmInit.setCurrentAccount('bob@corp.com', t0);
            const rawSaved = gmInit.serialize();
            delete rawSaved.accountSwitchedAtMs;
            rawSaved.hasSwitchedAccount = true;
            rawSaved.needsStartupBaseline = false;

            fakeNow = t0 + 20_000;
            const gmReloaded = GMTracker.restore(rawSaved, { now: () => fakeNow });

            // Poll 1 (`t0 + 25_000`): new post-reload `status: 'unknown'` manifest worker first reports `nostep` streaming frame
            fakeNow = t0 + 25_000;
            await gmReloaded.fetchAll(
                dummyLs,
                [{ cascadeId: 'worker-multi-poll', title: 'Worker', stepCount: 1, status: 'unknown', manifestMember: true, killed: false }],
                undefined,
                undefined,
                async () => [
                    {
                        stepIndices: [],
                        executionId: 'w-turn-finalize',
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M37',
                            usage: { inputTokens: 1_500, outputTokens: 40 },
                            chatStartMetadata: { createdAt: new Date(t0 + 24_000).toISOString() },
                        },
                    },
                ],
            );

            // Poll 2 (`t0 + 30_000`): `#postStartupPendingMembers` was cleared on Poll 1, and `w-turn-finalize` finalizes to `stepIndices: [3]`!
            fakeNow = t0 + 30_000;
            const summary2 = await gmReloaded.fetchAll(
                dummyLs,
                [{ cascadeId: 'worker-multi-poll', title: 'Worker', stepCount: 3, status: 'unknown', manifestMember: true, killed: true }],
                undefined,
                undefined,
                async () => [
                    {
                        stepIndices: [3],
                        executionId: 'w-turn-finalize',
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M37',
                            usage: { inputTokens: 1_500, outputTokens: 380, stopReason: 'STOP_REASON_END_TURN' },
                            chatStartMetadata: { createdAt: new Date(t0 + 24_000).toISOString() },
                        },
                    },
                ],
            );

            const finalizedCall = summary2.conversations[0]?.calls[0];
            expect(finalizedCall?.executionId).toBe('w-turn-finalize');
            expect(finalizedCall?.accountEmail).toBe('bob@corp.com');
            expect(finalizedCall?.accountInferred).toBe(false);

            const deltaEntries = gmReloaded.getNewCallsSinceLastRecord().entries;
            expect(deltaEntries).toHaveLength(1);
            expect(deltaEntries[0].call.accountInferred).toBe(false);

            const collected = collectPoolCallsForQuotaCap({
                accountEmail: 'bob@corp.com',
                gmSummary: summary2,
                activeCycleStartedAtByPool: new Map([['gemini', t0 + 15_000]]),
                nowMs: t0 + 30_000,
            }).get('gemini') ?? [];
            expect(collected).toHaveLength(1);
            expect(collected[0].callId).toContain('w-turn-finalize');

            // Subsequent switch to Charlie (`t0 + 40_000`) clears `#postReloadDiscoveredMembers` and respects Charlie's switch timestamp
            fakeNow = t0 + 40_000;
            gmReloaded.setCurrentAccount('charlie@corp.com', t0 + 40_000);
            fakeNow = t0 + 45_000;
            const summary3 = await gmReloaded.fetchAll(
                dummyLs,
                [{ cascadeId: 'worker-multi-poll', title: 'Worker', stepCount: 4, status: 'unknown', manifestMember: true, killed: true }],
                undefined,
                undefined,
                async () => [
                    {
                        stepIndices: [3],
                        executionId: 'w-turn-finalize',
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M37',
                            usage: { inputTokens: 1_500, outputTokens: 380, stopReason: 'STOP_REASON_END_TURN' },
                            chatStartMetadata: { createdAt: new Date(t0 + 24_000).toISOString() },
                        },
                    },
                    {
                        stepIndices: [4],
                        executionId: 'w-pre-charlie',
                        chatModel: {
                            model: 'MODEL_PLACEHOLDER_M37',
                            usage: { inputTokens: 900, outputTokens: 120, stopReason: 'STOP_REASON_END_TURN' },
                            chatStartMetadata: { createdAt: new Date(t0 + 35_000).toISOString() },
                        },
                    },
                ],
            );
            const preCharlieCall = summary3.conversations[0]?.calls.find(c => c.executionId === 'w-pre-charlie');
            expect(preCharlieCall?.accountInferred).toBe(true);
        });

        it('#62.2: mergeQuotaCapState3Way unifies synthetic pre-intervals without double-counting overlaps and preserves excessAboveOne on disjoint drops', () => {
            const t0 = Date.parse('2026-12-04T12:00:00.000Z');
            const rIso = new Date(t0 + 5 * 3600_000).toISOString();
            const rEpoch = Date.parse(rIso);
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };
            const seriesKey = 'alice@corp.com|gemini|5h';

            // Case A: Host A has `[0.70, 0.80]` + `0.20` unrep (`0.30` total -> synthetic `[0.80, 1.00]`),
            // while Host B already recorded `[0.70, 1.00]` (`0.30` total). Union MUST equal `0.30` (NOT `0.50`)!
            const hostAOverlap = normalizePersistedState({
                version: 1,
                pinnedBaselines: {},
                settledCycles: {},
                activeCycles: {
                    [seriesKey]: {
                        resetEpoch: rEpoch,
                        startedAtMs: t0,
                        lastObservedAtMs: t0 + 10_000,
                        anchorFraction: 0.80,
                        monotonicFraction: 0.70,
                        anchoredFromFreshReset: false,
                        pairedBurnFraction: 0.30,
                        unattributedBurnFraction: 0,
                        pairedCostUsd: 30,
                        pricedCallCount: 1,
                        unpricedCallCount: 0,
                        inputTokens: 1_000,
                        outputTokens: 500,
                        cacheReadTokens: 0,
                        cacheCreationTokens: 0,
                        modelCosts: { 'Gemini 4 Neon': 30 },
                        seenCallIds: ['shared-burn'],
                        pairedIntervals: [[0.70, 0.80]],
                        ledgerEntries: {
                            'call:shared-burn': {
                                id: 'call:shared-burn',
                                timestampMs: t0 + 2_000,
                                costUsd: 30,
                                pricedCalls: 1,
                                unpricedCalls: 0,
                                inputTokens: 1_000,
                                outputTokens: 500,
                                cacheReadTokens: 0,
                                cacheCreationTokens: 0,
                                phase: 'paired',
                            },
                        },
                    },
                },
            });
            const hostBOverlap = new QuotaCapEstimator();
            hostBOverlap.observe({ ...key, remainingFraction: 1.0, resetTime: rIso, isFreshReset: true, observedAtMs: t0, calls: [] });
            hostBOverlap.observe({
                ...key,
                remainingFraction: 0.70,
                resetTime: rIso,
                observedAtMs: t0 + 12_000,
                calls: [{ callId: 'shared-burn', costUsd: 30, isPriced: true, timestampMs: t0 + 2_000, inputTokens: 1_000, outputTokens: 500 }],
            });

            for (const m of [
                mergeQuotaCapState3Way(undefined, hostAOverlap, hostBOverlap.serialize()),
                mergeQuotaCapState3Way(undefined, hostBOverlap.serialize(), hostAOverlap),
            ]) {
                const proj = QuotaCapEstimator.deserialize(m).project(key);
                expect(proj.pairedBurnFraction).toBeCloseTo(0.30, 6);
                expect(proj.pairedCostUsd).toBeCloseTo(30, 6);
                expect(proj.impliedCapUsd).toBeCloseTo(100, 5);
            }

            // Case B: Migrated `0.40` seeded `[0.80, 0.90]` (`unrep = 0.30` -> synthetic `[0.90, 1.00]` + `excessAboveOne = 0.20`)
            // + disjoint `[0.70, 0.80]` on Host A & `[0.60, 0.70]` on Host B = `0.40 + 0.20 = 0.60`!
            const migratedSeed = normalizePersistedState({
                version: 1,
                pinnedBaselines: {},
                settledCycles: {},
                activeCycles: {
                    [seriesKey]: {
                        resetEpoch: rEpoch,
                        startedAtMs: t0,
                        lastObservedAtMs: t0 + 5_000,
                        anchorFraction: 0.90,
                        monotonicFraction: 0.80,
                        anchoredFromFreshReset: false,
                        pairedBurnFraction: 0.40,
                        unattributedBurnFraction: 0,
                        pairedCostUsd: 40,
                        pricedCallCount: 1,
                        unpricedCallCount: 0,
                        inputTokens: 1_000,
                        outputTokens: 500,
                        cacheReadTokens: 0,
                        cacheCreationTokens: 0,
                        modelCosts: { 'Gemini 4 Neon': 40 },
                        seenCallIds: ['mig-c0'],
                        pairedIntervals: [[0.80, 0.90]],
                        ledgerEntries: {
                            'call:mig-c0': {
                                id: 'call:mig-c0',
                                timestampMs: t0 + 1_000,
                                costUsd: 40,
                                pricedCalls: 1,
                                unpricedCalls: 0,
                                inputTokens: 1_000,
                                outputTokens: 500,
                                cacheReadTokens: 0,
                                cacheCreationTokens: 0,
                                phase: 'paired',
                            },
                        },
                    },
                },
            });
            const hostADisjoint = QuotaCapEstimator.deserialize(migratedSeed);
            hostADisjoint.observe({
                ...key,
                remainingFraction: 0.70,
                resetTime: rIso,
                observedAtMs: t0 + 15_000,
                calls: [{ callId: 'disjoint-a', costUsd: 10, isPriced: true, timestampMs: t0 + 14_000 }],
            });

            const hostBDisjoint = new QuotaCapEstimator();
            hostBDisjoint.observe({ ...key, remainingFraction: 0.70, resetTime: rIso, observedAtMs: t0 + 15_000, calls: [] });
            hostBDisjoint.observe({
                ...key,
                remainingFraction: 0.60,
                resetTime: rIso,
                observedAtMs: t0 + 25_000,
                calls: [{ callId: 'disjoint-b', costUsd: 10, isPriced: true, timestampMs: t0 + 24_000 }],
            });

            for (const m of [
                mergeQuotaCapState3Way(migratedSeed, hostADisjoint.serialize(), hostBDisjoint.serialize()),
                mergeQuotaCapState3Way(migratedSeed, hostBDisjoint.serialize(), hostADisjoint.serialize()),
            ]) {
                const proj = QuotaCapEstimator.deserialize(m).project(key);
                expect(proj.pairedBurnFraction).toBeCloseTo(0.60, 6);
                expect(proj.pairedCostUsd).toBeCloseTo(60, 6);
                expect(proj.impliedCapUsd).toBeCloseTo(100, 5);
            }
        });

        it('#62.3: mergeQuotaCapState3Way resolves strictUnpriced 3-way bidirectionally across both live and compacted __rollup__ entries', () => {
            const t0 = Date.parse('2026-12-04T13:00:00.000Z');
            const rIso = new Date(t0 + 5 * 3600_000).toISOString();
            const key = { account: 'alice@corp.com', pool: 'gemini', window: '5h' as const };

            // 1. Live uncompacted reverse switch (`base` has `strict $0` -> Host A switches back to `mapped $12`, Host B touches unrelated call)
            const hostStrictBase = new QuotaCapEstimator();
            hostStrictBase.observe({ ...key, remainingFraction: 0.90, resetTime: rIso, observedAtMs: t0, calls: [] });
            hostStrictBase.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 1_000,
                calls: [{ callId: 'bi-live', costUsd: 12, isPriced: true, timestampMs: t0 + 500, model: 'Gemini 4 Neon' }],
            });
            hostStrictBase.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 2_000,
                calls: [{ callId: 'bi-live', costUsd: 0, isPriced: false, timestampMs: t0 + 500, model: 'Gemini 4 Neon' }],
            });
            const baseStrictLive = hostStrictBase.serialize();
            expect(baseStrictLive.activeCycles['alice@corp.com|gemini|5h'].ledgerEntries['call:bi-live']?.strictUnpriced).toBe(true);

            const hostAMappedBack = QuotaCapEstimator.deserialize(baseStrictLive);
            hostAMappedBack.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 4_000,
                calls: [{ callId: 'bi-live', costUsd: 12, isPriced: true, timestampMs: t0 + 500, model: 'Gemini 4 Neon' }],
            });
            const hostBUnrelated = QuotaCapEstimator.deserialize(baseStrictLive);
            hostBUnrelated.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 5_000,
                calls: [{ callId: 'other-call', costUsd: 3, isPriced: true, timestampMs: t0 + 4_500, model: 'Gemini 4 Neon' }],
            });

            for (const m of [
                mergeQuotaCapState3Way(baseStrictLive, hostAMappedBack.serialize(), hostBUnrelated.serialize()),
                mergeQuotaCapState3Way(baseStrictLive, hostBUnrelated.serialize(), hostAMappedBack.serialize()),
            ]) {
                const entry = m.activeCycles['alice@corp.com|gemini|5h'].ledgerEntries['call:bi-live'];
                expect(entry?.costUsd).toBeCloseTo(12, 6);
                expect(entry?.pricedCalls).toBe(1);
                expect(entry?.unpricedCalls).toBe(0);
                expect(entry?.strictUnpriced).toBeUndefined();
            }

            // 2. Compacted forward switch (`base` has `mapped $12` -> Host A switches `fold-target` to `strict $0` and compacts into `__rollup__`,
            // while Host B finalizes `fold-target` at `1,000` outputTokens (`$18`) + touches an unrelated call -> `__rollup__` keeps `$0` for `fold-target`
            // AND reconciles the `+900` upward token delta cleanly (#62.3 / #69.1)!)
            const hostMappedBase = new QuotaCapEstimator();
            hostMappedBase.observe({ ...key, remainingFraction: 0.90, resetTime: rIso, observedAtMs: t0, calls: [] });
            hostMappedBase.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 1_000,
                calls: [{ callId: 'fold-target', costUsd: 12, isPriced: true, outputTokens: 100, timestampMs: t0 + 100, model: 'Gemini 4 Neon' }],
            });
            const baseMapped = hostMappedBase.serialize();

            const hostAFoldedStrict = QuotaCapEstimator.deserialize(baseMapped);
            // Switch `fold-target` mapped -> strict while pending, then pair + compact with 505 `$1` calls
            hostAFoldedStrict.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 2_000,
                calls: [{ callId: 'fold-target', costUsd: 0, isPriced: false, outputTokens: 100, timestampMs: t0 + 100, model: 'Gemini 4 Neon' }],
            });
            const fillerCalls = Array.from({ length: 505 }, (_, i) => ({
                callId: `fill-${i}`,
                costUsd: 1.0,
                isPriced: true,
                timestampMs: t0 + 3_000 + i,
                model: 'Gemini 4 Neon',
            }));
            hostAFoldedStrict.observe({
                ...key,
                remainingFraction: 0.60,
                resetTime: rIso,
                observedAtMs: t0 + 20_000,
                calls: fillerCalls,
            });
            expect(hostAFoldedStrict.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.strictUnpriced).toBe(true);
            expect(hostAFoldedStrict.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(505, 6);

            const hostBStaleMapped = QuotaCapEstimator.deserialize(baseMapped);
            hostBStaleMapped.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 21_000,
                calls: [
                    { callId: 'fold-target', costUsd: 18, isPriced: true, outputTokens: 1_000, timestampMs: t0 + 100, model: 'Gemini 4 Neon' },
                    { callId: 'b-extra', costUsd: 2.0, isPriced: true, timestampMs: t0 + 20_500, model: 'Gemini 4 Neon' },
                ],
            });

            for (const m of [
                mergeQuotaCapState3Way(baseMapped, hostAFoldedStrict.serialize(), hostBStaleMapped.serialize()),
                mergeQuotaCapState3Way(baseMapped, hostBStaleMapped.serialize(), hostAFoldedStrict.serialize()),
            ]) {
                const rehyd = QuotaCapEstimator.deserialize(m);
                expect(rehyd.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(505, 6);
                expect(rehyd.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.strictUnpriced).toBe(true);
                expect(rehyd.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.costUsd).toBe(0);
                expect(rehyd.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.outputTokens).toBe(1_000);
                expect(rehyd.getActiveCycle(key)!.outputTokens).toBe(1_000);
            }

            // Timestamp-only advance `#71.1`: equal tokens (`100 === 100`) on strict `$0` compacted `fold-target` with newer `timestampMs` (`t0 + 9_999`)
            const hostBNewerTsSameTokens = QuotaCapEstimator.deserialize(baseMapped);
            hostBNewerTsSameTokens.observe({
                ...key,
                remainingFraction: 0.90,
                resetTime: rIso,
                observedAtMs: t0 + 21_500,
                calls: [{ callId: 'fold-target', costUsd: 0, isPriced: false, outputTokens: 100, timestampMs: t0 + 9_999, model: 'Gemini 4 Neon' }],
            });
            // Force `ledgerEntries['call:fold-target'].timestampMs = t0 + 9_999` on peer copy to verify timestamp-only delta into `__rollup__`
            const rawNewerTs = hostBNewerTsSameTokens.serialize();
            rawNewerTs.activeCycles['alice@corp.com|gemini|5h'].ledgerEntries['call:fold-target'].timestampMs = t0 + 9_999;
            const mergedTsOnly = QuotaCapEstimator.deserialize(
                mergeQuotaCapState3Way(baseMapped, hostAFoldedStrict.serialize(), rawNewerTs),
            );
            expect(mergedTsOnly.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.timestampMs).toBe(t0 + 9_999);
            expect(mergedTsOnly.getActiveCycle(key)!.ledgerEntries.__rollup__?.timestampMs).toBeGreaterThanOrEqual(t0 + 9_999);

            // Both-folded `#69.1`: Host B ALSO compacts `fold-target` at `$18` + `1,000` outputTokens -> merge still keeps `$505` + `1,000` outputTokens!
            const hostBFoldedMapped = QuotaCapEstimator.deserialize(baseMapped);
            hostBFoldedMapped.observe({
                ...key,
                remainingFraction: 0.60,
                resetTime: rIso,
                observedAtMs: t0 + 22_000,
                calls: [
                    { callId: 'fold-target', costUsd: 18, isPriced: true, outputTokens: 1_000, timestampMs: t0 + 100, model: 'Gemini 4 Neon' },
                    ...fillerCalls,
                ],
            });
            for (const mBoth of [
                mergeQuotaCapState3Way(baseMapped, hostAFoldedStrict.serialize(), hostBFoldedMapped.serialize()),
                mergeQuotaCapState3Way(baseMapped, hostBFoldedMapped.serialize(), hostAFoldedStrict.serialize()),
            ]) {
                const rehyd = QuotaCapEstimator.deserialize(mBoth);
                expect(rehyd.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(505, 6);
                expect(rehyd.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.strictUnpriced).toBe(true);
                expect(rehyd.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.costUsd).toBe(0);
                expect(rehyd.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.outputTokens).toBe(1_000);
                expect(rehyd.getActiveCycle(key)!.outputTokens).toBe(1_000);
            }

            // 3. Compacted reverse switch (`baseCompactedStrict` has `fold-target` folded with `strictUnpriced: true` at `$0`,
            // Host A upgrades `fold-target` back to `mapped $12`, while Host B touches an unrelated call -> `$505 + $12 = $517` wins!)
            const baseCompactedStrict = hostAFoldedStrict.serialize();
            const hostACompactedUpgrade = QuotaCapEstimator.deserialize(baseCompactedStrict);
            hostACompactedUpgrade.observe({
                ...key,
                remainingFraction: 0.60,
                resetTime: rIso,
                observedAtMs: t0 + 25_000,
                calls: [{ callId: 'fold-target', costUsd: 12, isPriced: true, timestampMs: t0 + 100, model: 'Gemini 4 Neon' }],
            });
            expect(hostACompactedUpgrade.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(517, 6);
            expect(hostACompactedUpgrade.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.strictUnpriced).toBeUndefined();

            const hostBCompactedPeer = QuotaCapEstimator.deserialize(baseCompactedStrict);
            hostBCompactedPeer.observe({
                ...key,
                remainingFraction: 0.60,
                resetTime: rIso,
                observedAtMs: t0 + 26_000,
                calls: [{ callId: 'b-post-compact', costUsd: 4.0, isPriced: true, timestampMs: t0 + 25_500, model: 'Gemini 4 Neon' }],
            });

            for (const m of [
                mergeQuotaCapState3Way(baseCompactedStrict, hostACompactedUpgrade.serialize(), hostBCompactedPeer.serialize()),
                mergeQuotaCapState3Way(baseCompactedStrict, hostBCompactedPeer.serialize(), hostACompactedUpgrade.serialize()),
            ]) {
                const rehyd = QuotaCapEstimator.deserialize(m);
                expect(rehyd.getActiveCycle(key)!.pairedCostUsd).toBeCloseTo(517, 6);
                expect(rehyd.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.costUsd).toBeCloseTo(12, 6);
                expect(rehyd.getActiveCycle(key)!.compactedCallMeta?.['fold-target']?.strictUnpriced).toBeUndefined();
            }
        });
    });
});

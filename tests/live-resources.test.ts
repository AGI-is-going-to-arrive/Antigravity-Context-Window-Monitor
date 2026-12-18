import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { liveTotals } from '../src/core/native-monitor';
import { canonical } from '../src/core/sharded-json-store';
import { jsonCopy } from '../src/core/v2-schemas';
import { projectV1State, restoreV1Projection, restoreWorkspaceState } from '../src/core/v2-state-projection';
import { buildSummaryFromConversations } from '../src/gm/summary';
import { slimSummaryForPersistence, type GMCallEntry, type GMSummary } from '../src/gm/types';
import { calculateSessionCost, costFromTokens, findPricingForDate, selectPricingModel } from '../src/pricing-store';
import { computeLiveTelemetry, computePrimaryTelemetry, computeTelemetrySummary } from '../src/telemetry-metrics';
import { analyzeTurnDiagnostics, type TurnDiagnosticsInputItem } from '../src/turn-diagnostics';
import { makeGMCall } from './helpers/factories';

const stamp = '2026-08-09T12:00:00Z';
const conversation = (calls: GMCallEntry[], id = 'active') => ({
    cascadeId: id, title: '', totalSteps: calls.length, coveredSteps: calls.length,
    calls, coverageRate: 1, checkpointSummaries: [],
});

function checkReadings(summary: GMSummary, activeCascadeId?: string) {
    const opts = { activeCascadeId };
    const { primary, primaryScope } = computeTelemetrySummary(summary, opts);
    expect(computePrimaryTelemetry(summary, opts)).toEqual({ primary, primaryScope });
    const live = computeLiveTelemetry(summary, opts);
    expect(live.primaryScope).toBe(primaryScope);
    for (const [key, value] of Object.entries(live.primary)) {
        expect(value, key).toEqual(primary[key as keyof typeof primary]);
    }
}

describe('Live observation parity', () => {
    it('compares every displayed field with the full report on mixed and missing measurements', () => {
        expect(liveTotals(32, rows => rows.fill(NaN))?.[0]).toBe(-1);
        let seed = 76;
        const choose = <T>(values: T[]) => {
            seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
            return values[Math.floor(seed * values.length / 0x100000000)];
        };
        const summary = buildSummaryFromConversations([conversation([makeGMCall()])], stamp)!;
        for (let run = 0; run < 48; ++run) {
            const calls = Array.from({ length: 32 + run }, (_, i) => makeGMCall({
                executionId: run === 0 || i % 13 === 0 ? 'compaction:1' : 'turn-' + i,
                createdAt: run === 1 ? '' : choose(['', 'bad', stamp, '1960-01-01T12:00:00Z', '2027-01-01T00:00:00Z']),
                ttftSeconds: choose([0, 0.002, 0.7, NaN, undefined]),
                streamingSeconds: choose([0, 0.049, 0.05, 1.5, 32, undefined]),
                outputTokens: choose([0, 1, 2, 100.1, 2048, -1, NaN]),
                cacheReadTokens: choose([0, 27, 3027, NaN]),
                cacheCreationTokens: choose([0, 320]),
                cacheReadTokensNullable: choose([null, undefined, 582, 0]),
                cacheCreationTokensNullable: choose([null, undefined, 0, 7]),
                cacheTelemetryAvailable: choose([true, false, undefined]),
            }));
            const active = conversation(calls);
            summary.conversations = [conversation([makeGMCall()], 'other'), active];
            checkReadings(summary, 'active');
            if (run < 4) {
                checkReadings(summary, 'missing');
                checkReadings(summary, '  ');
                checkReadings(summary);
                summary.conversations.push(conversation([makeGMCall()]));
                checkReadings(summary, 'active');
            }
        }
    });

    it('retains failed pricing and date-specific rates without borrowing another session', () => {
        const calls = ['MODEL_PLACEHOLDER_M535', 'gemini-4-carbon', 'unknown', 'gemini-4-carbon'].map((model, i) =>
            makeGMCall({ model, createdAt: i === 1 ? '2026-01-01' : '2028-01-01', responseModel: '' }));
        const summary = buildSummaryFromConversations([conversation(calls), conversation(calls.slice(0, 1), 'other')], stamp)!;
        for (const mode of ['mapped', 'strict'] as const) {
            let sessionCostUsd = 0;
            let sessionHasUnpriced = false;
            for (const call of calls) {
                const rate = findPricingForDate(selectPricingModel(call.model, call.responseModel), {}, call.createdAt, undefined, mode);
                if (rate) { sessionCostUsd += costFromTokens(call, rate); }
                else { sessionHasUnpriced = true; }
            }
            expect(calculateSessionCost(summary, 'active', {}, mode)).toEqual({ sessionCostUsd, sessionHasUnpriced });
            expect(calculateSessionCost(summary, 'absent', {}, mode)).toEqual({ sessionCostUsd: 0, sessionHasUnpriced: false });
        }
    });

    it('retains whole-session totals and the boundary delta even with gaps and a zero-sized window', () => {
        const rows = Array.from({ length: 160 }, (_, i) => i % 7 === 0 ? null : i % 11 === 0 ? [] : {
            inputTokens: i * 1100, outputTokens: i, cacheReadTokens: i % 2 ? null : 2200,
            stepIndices: [i, i - 1], streamingSeconds: '3s', model: 'test',
        }) as TurnDiagnosticsInputItem[];
        for (const cacheSemantics of ['additive', 'inclusive'] as const) {
            const all = analyzeTurnDiagnostics(rows, { maxTurns: rows.length, cacheSemantics });
            for (const maxTurns of [0, 1, 2, 50, 87, 200]) {
                expect(analyzeTurnDiagnostics(rows, { maxTurns, cacheSemantics })).toEqual({
                    ...all, turns: maxTurns ? all.turns.slice(-maxTurns) : [],
                });
            }
        }
    });
});

describe('Private projection memory', () => {
    it('preserves the canonical rollback hash, privacy and every distinct historical variant', () => {
        const tools = { 1: ['readFile'], 3: ['tool 🎛️'] };
        const calls = Array.from({ length: 100 }, (_, i) => makeGMCall({
            executionId: 'e' + i, stepIndices: [i], toolCallsByStep: tools,
            retryErrors: ['sensitive path (code 429)', 'stream error', ''],
            userMessageAnchors: [{ stepIndex: 1, text: 'plaintext' }],
        }));
        const summary = buildSummaryFromConversations([conversation(calls)], stamp)!;
        const changed = conversation([{ ...calls[0], toolCallsByStep: { 1: ['alternate'] } }, ...calls.slice(1)]);
        const projection = projectV1State({
            version: 1, global: {
                gmTrackerState: { version: 1, summary }, gmDetailedSummary: { ...summary, conversations: [changed] },
                other: { 'strange"key': '\uD800' + '😀'.repeat(18000), bool: false },
            }, workspaces: {},
        }, Buffer.alloc(32, 7));
        const { control, shards, rollback } = projection;
        const decoded = restoreWorkspaceState(control, shards);
        for (const tree of [rollback, decoded]) {
            const first = (tree.global as { gmTrackerState: { summary: GMSummary } }).gmTrackerState.summary;
            const rows = first.conversations[0].calls;
            expect(rows[0].toolCallsByStep).not.toBe(rows[1].toolCallsByStep);
        }
        const standalone = slimSummaryForPersistence(summary).conversations[0].calls;
        expect(standalone[0].toolCallsByStep).not.toBe(standalone[1].toolCallsByStep);
        const staged = slimSummaryForPersistence(summary, 'readonly').conversations[0].calls;
        expect(staged[0].toolCallsByStep).toBe(staged[1].toolCallsByStep);
        const expected = createHash('sha256').update(canonical(rollback)).digest('hex');
        expect((control.global as { v2StorageMeta: { projectionDigest: string } }).v2StorageMeta.projectionDigest).toBe(expected);
        expect(JSON.stringify(projection)).not.toMatch(/plaintext|sensitive path/);
        const restored = restoreV1Projection(control, shards);
        const global = restored.global as { gmTrackerState: { summary: GMSummary }; gmDetailedSummary: GMSummary };
        const retained = global.gmTrackerState.summary.conversations[0].calls;
        expect(retained[0].toolCallsByStep).toEqual(tools);
        expect(global.gmDetailedSummary.conversations[0].calls[0].toolCallsByStep).toEqual({ 1: ['alternate'] });
        retained[0].toolCallsByStep[1].push('edit');
        expect(retained[1].toolCallsByStep).toEqual(tools);
        expect(restoreV1Projection(control, shards)).toEqual(rollback);
    });

    it('allows legacy scalar tool tables through the same projection rules', () => {
        const summary = buildSummaryFromConversations([conversation([makeGMCall()])], stamp)!;
        for (const [input, expected] of [[false, {}], [0, {}], ['ab', { 0: ['a'], 1: ['b'] }]] as const) {
            Object.assign(summary.conversations[0].calls[0], { toolCallsByStep: input });
            const state = { version: 1, global: { gmDetailedSummary: summary }, workspaces: {} };
            const { rollback } = projectV1State(state, Buffer.alloc(32), 'readonly');
            const saved = (rollback.global as { gmDetailedSummary: GMSummary }).gmDetailedSummary;
            expect(saved.conversations[0].calls[0].toolCallsByStep).toEqual(expected);
        }
    });

    it('rejects accessors, cycles, excessive re-use depth and unsafe keys even with table sharing', () => {
        let reads = 0;
        const getter = Object.defineProperty({}, 'idx', { get() { reads++; return 7; }, enumerable: true });
        const cycle: unknown[] = [];
        cycle.push(cycle);
        const tools = { 0: ['abc'] };
        let deep: unknown = { toolCallsByStep: tools };
        for (let i = 0; i < 79; i++) { deep = [deep]; }
        for (const value of [getter, cycle, { toolCallsByStep: tools, deep }, JSON.parse('{"__proto__":true}'), { constructor: true }]) {
            expect(() => jsonCopy(value, 0, new WeakMap())).toThrow('Unverifiable');
        }
        // Descriptor enumeration must not ask a proxy for the same field twice.
        let calls = 0;
        const drifting = new Proxy({ data: true }, {
            getOwnPropertyDescriptor: () => ++calls === 1
                ? { enumerable: true, configurable: true, get: () => true }
                : { enumerable: true, configurable: true, value: true },
        });
        expect(() => jsonCopy(drifting)).toThrow('Unverifiable');
        expect(calls).toBe(1);
        expect(reads).toBe(0);
    });
});

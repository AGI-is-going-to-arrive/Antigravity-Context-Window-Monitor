import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { aggregateCliCallsByDay, CliUsageScanner, decodeCliGenMetadataBlob } from '../src/cli-usage-scanner';
import { parseGMEntry } from '../src/gm/parser';
import { analyzeUserTurnCacheStates } from '../src/orchestrator-attribution';
import { analyzeTurnDiagnostics } from '../src/turn-diagnostics';
import { buildTestGenMetadataBlob, pbBytes, pbVarint } from './helpers/factories';

const count = 200_000;

describe('Large step lists', () => {
    it('keeps the earliest finite step and the existing fallbacks in both turn views', () => {
        const stepIndices = Array<number>(count).fill(42);
        stepIndices.push(NaN, -1, Infinity, 3.5);
        const call = { ...parseGMEntry({}), inputTokens: 10, stepIndices, startStepIndex: 7 };
        expect(analyzeTurnDiagnostics([call]).turns[0].stepIndex).toBe(3.5);
        expect(analyzeUserTurnCacheStates([call]).latestTurn?.firstStepIndex).toBe(3.5);
        const invalid = { ...call, stepIndices: [-1, NaN] };
        expect(analyzeTurnDiagnostics([invalid]).turns[0].stepIndex).toBeUndefined();
        expect(analyzeUserTurnCacheStates([invalid]).latestTurn?.firstStepIndex).toBe(7);
    });

    it('uses wire order for CLI timestamps and the minimum for the dedup key', () => {
        const blob = Buffer.concat([
            buildTestGenMetadataBlob({ executionId: 'run', inputTokens: 11, outputTokens: 1 }),
            pbVarint(2, 8), pbBytes(2, Buffer.alloc(count, 7)), pbVarint(2, 3),
        ]);
        const now = Date.UTC(2026, 11, 1);
        const timestamps = new Map([[7, now], [3, now + 1]]);
        expect(decodeCliGenMetadataBlob(blob, 'session', 0, now + 2, timestamps)).toMatchObject({
            createdAtMs: now, stepAnchor: 3, dedupKey: 'exec:run|step:3',
        });
    });

    it('retains the large JSONL record and deduplicates its string step anchor', () => {
        const root = mkdtempSync(join(tmpdir(), 'acm-steps-'));
        try {
            mkdirSync(join(root, 'usage'));
            const row = { executionId: 'run', createdAt: '2026-12-01T12:00:00Z', usage: { inputTokens: 11 } };
            const steps = Array<number | string>(count).fill(7);
            steps.push(-1, 0.5, '2x', ' 3 ');
            writeFileSync(join(root, 'usage', 'sample.jsonl'), [
                JSON.stringify({ ...row, step_indices: steps }),
                JSON.stringify({ ...row, stepIndex: 3, usage: { inputTokens: 12 } }),
                JSON.stringify({ ...row, stepIndex: 7 }),
            ].join('\n'));
            const result = new CliUsageScanner().scan({ cliRootDir: root });
            expect(result.days).toMatchObject([{ calls: 2, inputTokens: 22 }]);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});

it('prices CLI calls at the usage instant with model fallback and per-scan overrides', () => {
    const at = Date.parse('2026-12-01T00:00:00Z');
    const calls = [at - 1, at].map((createdAtMs, i) => ({
        callId: String(i), sessionId: 's', dateKey: '2026-12-01', createdAtMs,
        modelKey: 'gemini-4-carbon', responseModel: 'unknown-response',
        inputTokens: 1_000_000, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0,
        cacheCreationTokens: 0, credits: 0, ttftSeconds: 0, streamingSeconds: 0,
    }));
    expect(aggregateCliCallsByDay(calls)[0].estimatedCost).toBe(6);
    const rate = { input: 9, output: 0, cacheRead: 0, cacheWrite: 0, thinking: 0 };
    expect(aggregateCliCallsByDay(calls, { 'unknown-response': rate })[0].estimatedCost).toBe(18);
    expect(aggregateCliCallsByDay(calls)[0].estimatedCost).toBe(6);
});

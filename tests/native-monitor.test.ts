import { createHash } from 'node:crypto';
import { brotliDecompressSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildGMMatchKey, maybeEnrichCallsFromTrajectory } from '../src/gm/parser';
import { mergeConversationCallsLossless } from '../src/core/v2-state-projection';
import { monitorWasm } from '../src/core/monitor-wasm.generated';
import { embeddedMatches, firstGreater, liveTotals, orderTimeline, settledSlots, trajectoryTimes } from '../src/core/native-monitor';
import { makeGMCall } from './helpers/factories';

function generator(seed: number) {
    return (limit: number) => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return Math.floor(seed * limit / 0x100000000);
    };
}

describe('Rust monitor kernel', () => {
    it('keeps sparse inputs and malformed frame lengths on the scalar path', () => {
        const sparse = [2, 4, 8];
        delete sparse[1];
        expect(firstGreater(sparse, Array(32).fill(5))).toBeUndefined();
        expect(firstGreater(Array(32).fill(5), sparse)).toBeUndefined();
        for (const n of [NaN, -1, 32.001, Infinity]) {
            expect(liveTotals(n, () => { throw new Error('invalid frame'); })).toBeUndefined();
        }
    });

    it('ships the exact checked import-free image and caps scratch growth', () => {
        const bytes = brotliDecompressSync(Buffer.from(monitorWasm, 'base64'));
        const source = readFileSync('src/core/monitor-wasm.generated.ts', 'utf8');
        expect(source).toContain(createHash('sha256').update(bytes).digest('hex'));
        const core = new WebAssembly.Module(bytes);
        expect(WebAssembly.Module.imports(core)).toEqual([]);
        const { memory, reserve, run } = new WebAssembly.Instance(core).exports as {
            memory: WebAssembly.Memory;
            reserve: (...args: number[]) => number;
            run: (...args: number[]) => number;
        };
        expect(memory.buffer.byteLength).toBe(65536);
        expect(run(1, 512, 128, 0)).toBe(0);
        expect(reserve(3, 0xffffffff, 2, 0)).toBe(0);
        expect(reserve(3, 400000, 100000, 0)).toBe(0);
        expect(reserve(1, 2048, 512, 0)).toBe(65536);
        expect(memory.buffer.byteLength).toBe(131072);
        expect(() => memory.grow(64)).toThrow();
    });

    it('uses stable numeric order and retains host locale tie-breaking across growth', () => {
        const random = generator(7);
        const data = Array.from({ length: 2039 }, () => ({
            timestamp: new Date((random(11) - 6) * 1000).toISOString(),
            stepIndex: random(5) - 1,
            source: ['step', 'gm_user', 'gm_virtual', 'estimated', undefined][random(5)],
            cascadeId: ['a', 'A', 'z', '中', 'e\u0301', 'é'][random(6)],
        }));
        const rank = (source: string | undefined) => ['step', 'gm_user', 'gm_virtual', 'estimated', undefined].indexOf(source);
        const order = orderTimeline(data);
        const expected = data.map((_, i) => i).sort((a, b) =>
            Date.parse(data[a].timestamp) - Date.parse(data[b].timestamp)
            || data[a].stepIndex - data[b].stepIndex
            || rank(data[a].source) - rank(data[b].source)
            || data[a].cascadeId.localeCompare(data[b].cascadeId));
        expect(Array.from(order!)).toEqual(expected);
        const grown = firstGreater(Array.from({ length: 50000 }, (_, i) => i), [-1, 0, 121, 49999]);
        expect(Array.from(grown!)).toEqual([0, 1, 122, -1]);
        expect(Array.from(order!)).toEqual(expected);
        expect(orderTimeline([...data, { timestamp: 'invalid' }])).toBeUndefined();
        expect(firstGreater([NaN], Array(100).fill(1))).toBeUndefined();
        expect(firstGreater([Infinity], Array(100).fill(1))?.[0]).toBe(0);
    });

    it('preserves the earliest overlapping slot without coalescing older records', () => {
        const head = [[0], [1, 2], [0, 1], [2], [1]];
        const calls = Array.from({ length: 40 }, (_, i) => ({
            executionId: 'one', stepIndices: head[i] ?? [i], inputTokens: i,
        }));
        expect(Array.from(settledSlots(calls)!.slice(0, 5))).toEqual([1, 2, 1, 2, 1]);
        const actual = mergeConversationCallsLossless([{ calls }]);
        expect(actual.slice(0, 2).map(c => c.stepIndices)).toEqual([[0, 1], [1, 2]]);
        const large = [...calls, { executionId: 'one', stepIndices: [Number.MAX_SAFE_INTEGER] }];
        expect(settledSlots(large)).toBeUndefined();
        expect(mergeConversationCallsLossless([{ calls: large }]).at(-1)?.stepIndices).toEqual([Number.MAX_SAFE_INTEGER]);
    });

    it('keeps wide-step fallback and native settlement identical across variant boundaries', () => {
        const random = generator(31);
        const convert = (step: number) => step + 2 ** 42;
        const wide = (row: { executionId: string; stepIndices: number[] }) =>
            ({ ...row, stepIndices: row.stepIndices.map(convert) });
        for (let round = 0; round < 40; round++) {
            const variants = Array.from({ length: 4 }, () => ({
                calls: Array.from({ length: 44 }, (_, i) => ({
                    executionId: String(random(3)), stepIndices: Array.from({ length: random(4) }, () => random(70)),
                    inputTokens: i,
                })),
            }));
            const normal = mergeConversationCallsLossless(variants);
            const actual = mergeConversationCallsLossless(variants.map(v => ({ calls: v.calls.map(wide) })));
            expect(actual).toStrictEqual(normal.map(row => ({
                ...row, stepIndices: (row.stepIndices as number[]).map(convert),
            })));
        }
    });

    it('matches reference intersections for absent, duplicate, conflicting and provisional evidence', () => {
        const rnd = generator(411);
        for (let trial = 0; trial < 100; trial++) {
            const make = () => ({
                executionId: ['', 'a', 'b', 'c', 'd', 'd|steps:9'][rnd(6)],
                stepIndices: Array.from({ length: rnd(5) }, () => rnd(18)),
                model: 'fixture', responseModel: '',
            });
            const calls = Array.from({ length: 39 }, make);
            const embedded = Array.from({ length: 35 }, make);
            const times = embedded.map(c => ({
                executionId: c.executionId, stepIndex: rnd(18), timestamp: 't' + rnd(5),
            }));
            const matches = embeddedMatches(calls, embedded, buildGMMatchKey);
            const stamps = trajectoryTimes(calls, times);
            const expected = calls.map(c => {
                const single = !!c.executionId && calls.filter(x => x.executionId === c.executionId).length === 1;
                const exact = embedded.filter(x => buildGMMatchKey(x) === buildGMMatchKey(c));
                if (exact.length) {
                    return exact.length === 1 && (single || c.stepIndices.length) ? embedded.indexOf(exact[0]) + 1 : 0;
                }
                if (!c.executionId) { return 0; }
                const candidates = embedded.filter(x => x.executionId === c.executionId);
                const overlaps = candidates.filter(x => x.stepIndices.some(i => c.stepIndices.includes(i)));
                if (overlaps.length === 1) { return embedded.indexOf(overlaps[0]) + 1; }
                return single && candidates.length === 1 && (!c.stepIndices.length || !candidates[0].stepIndices.length)
                    ? embedded.indexOf(candidates[0]) + 1 : 0;
            });
            expect(Array.from(matches!)).toEqual(expected);
            expect(Array.from(embeddedMatches(calls, embedded, buildGMMatchKey, 'inherit')!)).toEqual(calls.map(c => {
                const exact = embedded.filter(x => buildGMMatchKey(x) === buildGMMatchKey(c));
                if (exact.length === 1) { return embedded.indexOf(exact[0]) + 1; }
                if (!c.executionId) { return 0; }
                const byExec = embedded.filter(x => x.executionId === c.executionId);
                if (byExec.length === 1 && calls.filter(x => x.executionId === c.executionId).length === 1) {
                    return embedded.indexOf(byExec[0]) + 1;
                }
                const overlap = byExec.filter(x => x.stepIndices.some(i => c.stepIndices.includes(i)));
                return overlap.length === 1 ? embedded.indexOf(overlap[0]) + 1 : 0;
            }));
            expect(stamps).toEqual(calls.map(c => {
                const candidates = times.filter(t => c.executionId && t.executionId === c.executionId);
                const chosen = candidates.length
                    ? candidates.filter(t => !c.stepIndices.length || c.stepIndices.includes(t.stepIndex))
                    : times.filter(t => c.stepIndices.includes(t.stepIndex) && (!c.executionId || !t.executionId));
                const unique = new Set(chosen.map(t => t.timestamp));
                return unique.size === 1 ? chosen[0].timestamp : '';
            }));
        }
    });

    it('broadcasts only strictly richer metadata and keeps empty and ambiguous inputs intact', () => {
        const calls = Array.from({ length: 60 }, (_, i) => makeGMCall({
            executionId: 'exec', stepIndices: [i], aiSnippetsByStep: i ? {} : { 1: 'first' },
        }));
        const embedded = [makeGMCall({ executionId: 'other', stepIndices: [2], aiSnippetsByStep: { 2: 'tie' } })];
        const result = maybeEnrichCallsFromTrajectory(calls, embedded);
        expect(result.every(c => c.aiSnippetsByStep === result[0].aiSnippetsByStep)).toBe(true);
        expect(result[0].aiSnippetsByStep).toEqual({ 1: 'first' });
        expect(maybeEnrichCallsFromTrajectory(calls, [])).toBe(calls);
    });

    it('falls back permanently after a host denies scratch memory', async () => {
        vi.resetModules();
        const reserve = vi.fn(() => { throw new RangeError('memory limit'); });
        vi.stubGlobal('WebAssembly', {
            Module: WebAssembly.Module,
            Instance: class { exports = { reserve }; },
        });
        try {
            const core = await import('../src/core/native-monitor');
            for (let i = 0; i < 2; i++) {
                expect(core.firstGreater(Array(32).fill(4), [2])).toBeUndefined();
            }
            expect(reserve).toHaveBeenCalledOnce();
        } finally {
            vi.unstubAllGlobals();
            vi.resetModules();
        }
    });

    it('declines native operations when runtime compilation is unavailable', async () => {
        vi.resetModules();
        vi.stubGlobal('WebAssembly', undefined);
        try {
            const core = await import('../src/core/native-monitor');
            const calls = Array.from({ length: 128 }, (_, i) => ({ executionId: 'e', stepIndices: [i] }));
            expect(core.settledSlots(calls)).toBeUndefined();
            expect(core.orderTimeline(calls.map(() => ({ stepIndex: 0 })))).toBeUndefined();
            const fallback = await import('../src/core/v2-state-projection');
            expect(fallback.mergeConversationCallsLossless([{ calls }])).toEqual(calls);
        } finally {
            vi.unstubAllGlobals();
            vi.resetModules();
        }
    });
});

import { brotliDecompressSync } from 'node:zlib';
import { monitorWasm } from './monitor-wasm.generated';

// Only the Node hosts import this adapter. Do not add DOM types to the extension.
// Rust sees numeric rows and request-local ids only, never strings or objects.
interface Engine {
    memory: { buffer: ArrayBuffer };
    reserve(op: number, words: number, count: number, other: number): number;
    run(op: number, words: number, count: number, other: number): number;
}
interface Wasm {
    Module: new (bytes: Uint8Array) => object;
    Instance: new (module: object) => { exports: Engine };
}
const enum Operation { Timeline = 1, FirstGreater, Settle, Enrich, Timestamps, Inherit, Live }
const capacity = 1 << 20;
const cutoff = 32;
let instance: Batch | null | undefined;
let busy = false;

class Batch {
    words!: Uint32Array;
    numbers!: Float64Array;
    constructor(private readonly core: Engine) {}

    reserve(op: Operation, used: number, count: number, other = 0): boolean {
        if (used + count > capacity) { return false; }
        try {
            const start = this.core.reserve(op, used, count, other);
            if (!start) { return false; }
            // Growing wasm memory detaches the previous buffer and its views.
            if (this.words?.buffer !== this.core.memory.buffer) {
                this.words = new Uint32Array(this.core.memory.buffer, start);
                this.numbers = new Float64Array(this.core.memory.buffer, start);
            }
            return true;
        } catch {
            // A host can allow compilation but deny memory growth.
            instance = null;
            return false;
        }
    }

    run(op: Operation, used: number, count: number, other = 0): Uint32Array | undefined {
        if (used + count > capacity) { return; }
        try {
            if (this.core.run(op, used, count, other)) {
                // Never hand out a view into scratch memory.
                return this.words.slice(used, used + count);
            }
        } catch {
            // A restricted or incompatible host must retain full functionality.
            instance = null;
        }
        return;
    }
}

function create(): Batch | null {
    try {
        const wasm = (globalThis as unknown as { WebAssembly?: Wasm }).WebAssembly;
        if (!wasm || new Uint8Array(Uint32Array.of(1).buffer)[0] !== 1) { return null; }
        const bytes = brotliDecompressSync(Buffer.from(monitorWasm, 'base64'), { maxOutputLength: 65536 });
        return new Batch(new wasm.Instance(new wasm.Module(bytes)).exports);
    } catch {
        return null;
    }
}

// The lease is strictly synchronous. Nested calls (including getters on unusual
// fixture objects) use the reference path instead of overwriting an active batch.
function compute<T>(work: (batch: Batch) => T | undefined): T | undefined {
    if (busy) { return; }
    if (instance === undefined) { instance = create(); }
    if (!instance) { return; }
    busy = true;
    try { return work(instance); } finally { busy = false; }
}

// Seven f64s per call, fourteen f64 totals. Only the detached output
// escapes the synchronous batch. The producer writes directly into scratch.
export function liveTotals(n: number, fill: (rows: Float64Array) => void): Float64Array | undefined {
    if (!Number.isInteger(n) || n < cutoff || n * 14 + 28 > capacity) { return; }
    return compute(batch => {
        if (!batch.reserve(Operation.Live, n * 14, 28, n)) { return; }
        fill(batch.numbers);
        const out = batch.run(Operation.Live, n * 14, 28, n);
        return out && new Float64Array(out.buffer);
    });
}

type Event = { timestamp?: string; stepIndex?: number; source?: string; cascadeId?: string };
export function orderTimeline(events: readonly Event[]): Uint32Array | undefined {
    const n = events.length;
    if (n < cutoff || n * 6 > capacity) { return; }
    return compute(batch => {
        if (!batch.reserve(Operation.Timeline, 4 * n, n)) { return; }
        const { words, numbers } = batch;
        for (let i = 0; i < n; i++) {
            const row = events[i];
            const ms = row.timestamp ? new Date(row.timestamp).getTime() : 0;
            const step = (row.stepIndex ?? -1) + 1;
            if (!Number.isFinite(ms) || !Number.isInteger(row.stepIndex ?? -1) || step !== (step >>> 0)) { return; }
            numbers[2 * i] = ms;
            words[4 * i + 2] = step;
            words[4 * i + 3] = row.source === 'step' ? 0 : row.source === 'gm_user' ? 1
                : row.source === 'gm_virtual' ? 2 : row.source === 'estimated' ? 3 : 4;
        }
        const order = batch.run(Operation.Timeline, 4 * n, n);
        if (!order) { return; }
        // Preserve the host's locale and its stable order, including equivalent labels.
        for (let start = 0, end; start < n; start = end) {
            const p = order[start] * 4;
            end = start + 1;
            while (end < n) {
                const q = order[end] * 4;
                if (numbers[p / 2] !== numbers[q / 2] || words[p + 2] !== words[q + 2]
                    || words[p + 3] !== words[q + 3]) { break; }
                end++;
            }
            if (end > start + 1) {
                order.subarray(start, end).sort((a, b) =>
                    (events[a].cascadeId || '').localeCompare(events[b].cascadeId || ''));
            }
        }
        return order;
    });
}

export function firstGreater(values: readonly number[], thresholds: readonly number[]): Int32Array | undefined {
    const n = values.length, count = thresholds.length;
    const invalid = (v: number) => typeof v !== 'number' || Number.isNaN(v);
    if (n * count < cutoff || 2 * n + 3 * count > capacity) { return; }
    // Array.some skips holes, which a typed-array copy would turn into NaN.
    for (const value of values) { if (invalid(value)) { return; } }
    for (const value of thresholds) { if (invalid(value)) { return; } }
    return compute(batch => {
        if (!batch.reserve(Operation.FirstGreater, 2 * (n + count), count, n)) { return; }
        batch.numbers.set(values);
        batch.numbers.set(thresholds, n);
        const found = batch.run(Operation.FirstGreater, 2 * (n + count), count, n);
        return found && new Int32Array(found.buffer);
    });
}

type Call = { executionId: string; stepIndices: readonly number[] };
type Time = { executionId: string; stepIndex: number; timestamp: string };

function intern(ids: Map<string, number>, value: string): number {
    let id = ids.get(value);
    if (id === undefined) { ids.set(value, id = ids.size + 1); }
    return id;
}

// Each row is [execution id, exact key or timestamp id, count, ...step+1].
// Zero is reserved for missing ids. Preserve JS's full integer domain by
// declining batches that cannot be represented losslessly in the numeric ABI.
function match<T extends Call>(
    op: Operation, calls: readonly T[], embedded: readonly T[], times: readonly Time[],
    labels: Map<string, number>, exact?: (call: T) => string,
): Uint32Array | undefined {
    const n = calls.length, other = embedded.length + times.length;
    if (n + other < cutoff || 4 * n + 3 * other + times.length > capacity) { return; }
    return compute(batch => {
        let used = 3 * (n + other) + times.length;
        for (const rows of [embedded, calls]) {
            for (const row of rows) { used += row.stepIndices.length; }
        }
        if (!batch.reserve(op, used, n, other)) { return; }
        const executions = new Map<string, number>();
        const { words } = batch;
        let p = 0;
        function header(exec: string, value: number, count: number) {
            words[p++] = exec ? intern(executions, exec) : 0;
            words[p++] = value;
            words[p++] = count;
        }
        for (const row of times) {
            const step = row.stepIndex + 1;
            if (!Number.isInteger(row.stepIndex) || !step || step !== (step >>> 0)) { return; }
            header(row.executionId, intern(labels, row.timestamp), 1);
            words[p++] = step;
        }
        for (const rows of [embedded, calls]) {
            for (const row of rows) {
                if (typeof row.executionId !== 'string') { return; }
                const steps = row.stepIndices;
                if (p + 3 + steps.length > used) { return; }
                header(row.executionId, exact ? intern(labels, exact(row)) : 0, steps.length);
                for (const raw of steps) {
                    const step = raw + 1;
                    if (!Number.isInteger(raw) || !step || step !== (step >>> 0)) { return; }
                    words[p++] = step;
                }
            }
        }
        return p === used ? batch.run(op, p, n, other) : undefined;
    });
}

/** One-based settled slot within the execution, in original encounter order. */
export function settledSlots(calls: readonly Call[]): Uint32Array | undefined {
    return match(Operation.Settle, calls, [], [], new Map());
}

/** One-based embedded row index, zero if missing or ambiguous. */
export function embeddedMatches<T extends Call>(
    calls: readonly T[], embedded: readonly T[], exact: (call: T) => string, policy?: 'inherit',
): Uint32Array | undefined {
    return match(policy === 'inherit' ? Operation.Inherit : Operation.Enrich, calls, embedded, [], new Map(), exact);
}

export function trajectoryTimes(calls: readonly Call[], times: readonly Time[]): string[] | undefined {
    if (!times.length) { return; }
    const ids = new Map<string, number>();
    const result = match(Operation.Timestamps, calls, [], times, ids);
    if (!result) { return; }
    const labels = ['', ...ids.keys()];
    return Array.from(result, id => labels[id]);
}

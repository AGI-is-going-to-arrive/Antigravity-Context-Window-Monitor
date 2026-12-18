#!/usr/bin/env node
// From a checkout with dependencies: node --expose-gc scripts/benchmark-gm-replay.mjs
// To compare revisions, run this same script from each source root.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from 'esbuild';

async function loadTracker() {
    const dir = mkdtempSync(join(process.cwd(), '.gm-bench-'));
    try {
        const outfile = join(dir, 'tracker.cjs');
        await build({
            entryPoints: ['src/gm/tracker.ts'], bundle: true, platform: 'node', external: ['vscode'], outfile,
            plugins: [{
                name: 'fixture-only',
                setup(builder) {
                    builder.onLoad({ filter: /[/\\]rpc-client\.ts$/ }, () => ({
                        contents: `
                            export const rpcCall = async (fixture, method) => fixture[method]();
                            export const rpcStreamFirstFrame = () => { throw Error('Unexpected RPC'); };
                        `,
                    }));
                },
            }],
        });
        return createRequire(import.meta.url)(outfile).GMTracker;
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

const GMTracker = await loadTracker();
const samples = 7;
const midday = new Date().setHours(12, 0, 0, 0);

async function medianMs(action) {
    for (let i = 0; i < 3; i++) { await action(); }
    global.gc?.();
    const times = [];
    for (let i = 0; i < samples; i++) {
        const start = performance.now();
        await action();
        times.push(performance.now() - start);
    }
    return Number(times.sort((a, b) => a - b)[Math.floor(samples / 2)].toFixed(2));
}

async function replay(size, tools) {
    const rows = Array.from({ length: size }, (_, i) => ({
        stepIndices: [i], executionId: 'turn-' + Math.floor(i / 4),
        chatModel: {
            model: 'MODEL_PLACEHOLDER_M419', responseModel: 'gemini-4-argon',
            chatStartMetadata: {
                createdAt: new Date(midday + 1000 * i).toISOString(),
                checkpointIndex: tools ? 1 : 0, startStepIndex: i,
                contextWindowMetadata: { estimatedTokensUsed: 500 + i },
            },
            usage: { inputTokens: 500 + i, outputTokens: 23, cacheReadTokens: 100 },
        },
    }));
    const rich = structuredClone(rows);
    rich.at(-1).chatModel.messagePrompts = [
        { source: 'CHAT_MESSAGE_SOURCE_USER', stepIdx: 0, prompt: 'Replay fixture' },
        ...(tools ? rows.map((_, stepIdx) => ({
            source: 'CHAT_MESSAGE_SOURCE_SYSTEM', stepIdx, prompt: 'Synthetic reply ' + stepIdx,
            toolCalls: [{ name: 'tool_' + stepIdx % 8 }],
        })) : []),
    ];
    let reads = 0;
    const fixture = {
        GetCascadeTrajectoryGeneratorMetadata() { reads++; return { generatorMetadata: rows }; },
        GetCascadeTrajectory() { return { trajectory: { generatorMetadata: rich, steps: [] } }; },
    };
    let now = midday;
    const tracker = new GMTracker({ now: () => now });
    const trajectory = { cascadeId: 'replay', title: 'Fixture', stepCount: size, status: 'CASCADE_RUN_STATUS_IDLE' };
    await tracker.fetchAll(fixture, []); // Complete startup before this conversation appears.
    const poll = () => { now += 1000; return tracker.fetchAll(fixture, [trajectory]); };
    const views = () => [
        tracker.getDetailedSummary('readonly'), tracker.getUiSummary('readonly'),
        tracker.getUiFullSummary('readonly'), tracker.getAllConversationData('readonly'),
    ];
    const initial = await poll();
    assert.equal(initial.totalCalls, size);
    assert.equal(Object.values(initial.toolCallCounts).reduce((a, b) => a + b, 0), tools ? size : 0);
    const idle = await medianMs(poll);
    assert.equal(reads, 1);
    assert.equal((await poll()).fetchedAt, initial.fetchedAt);
    const snapshots = await medianMs(views);
    const steady = await medianMs(async () => {
        assert.equal((await poll()).fetchedAt, initial.fetchedAt);
        views();
        tracker.serialize();
    });
    assert.equal(reads, 1);
    const detail = views()[0];
    const calls = detail.conversations[0].calls;
    const tables = new Set(calls.map(c => c.toolCallsByStep)).size;
    const digest = createHash('sha256').update(JSON.stringify(detail)).digest('hex').slice(0, 16);
    trajectory.status = 'CASCADE_RUN_STATUS_RUNNING';
    const active = await medianMs(async () => {
        rows.at(-1).chatModel.usage.outputTokens++;
        const current = await poll();
        assert.equal(current.totalOutputTokens, 23 * (size - 1) + rows.at(-1).chatModel.usage.outputTokens);
        views();
    });
    const final = tracker.getDetailedSummary('readonly');
    const activeDigest = createHash('sha256').update(JSON.stringify(final)).digest('hex').slice(0, 16);
    console.log({ size, tools, idle, snapshots, steady, active, tables, digest, activeDigest });
}

console.log({ node: process.version, samples, unit: 'median ms', date: new Date(midday).toISOString() });
await replay(320, false);
await replay(320, true);

// A partial durable write leaves an acknowledged prefix and a retryable tail.
// Re-reading proposals must preserve the gap and must not advance the cursor.
async function retryTail(withSteps) {
    const count = 1024;
    const tracker = new GMTracker({ now: () => midday });
    const generatorMetadata = Array.from({ length: count }, (_, i) => ({
        stepIndices: withSteps ? [i] : [], executionId: 'e-' + i,
        chatModel: {
            model: 'MODEL_PLACEHOLDER_M419', responseModel: 'gemini-4-argon',
            chatStartMetadata: { createdAt: new Date(midday + 1000 * i).toISOString() },
            usage: { inputTokens: i, outputTokens: 23 },
        },
    }));
    const fixture = {
        GetCascadeTrajectoryGeneratorMetadata: () => ({ generatorMetadata }),
        GetCascadeTrajectory: () => ({ trajectory: {} }),
    };
    await tracker.fetchAll(fixture, []);
    await tracker.fetchAll(fixture, [{ cascadeId: 'gap', title: 'Retry', stepCount: count, status: 'CASCADE_RUN_STATUS_IDLE' }]);
    const { entries } = tracker.getNewCallsSinceLastRecord();
    assert.equal(entries.length, count);
    tracker.markLedgerEntriesRecorded(entries.slice(0, count / 2));
    const retry = await medianMs(() => {
        const pending = tracker.getNewCallsSinceLastRecord().entries;
        assert.equal(pending.length, count / 2);
        assert.equal(pending[0].callIndex, count / 2);
    });
    console.log({ withSteps, count, retry });
}

await retryTail(true);
await retryTail(false);

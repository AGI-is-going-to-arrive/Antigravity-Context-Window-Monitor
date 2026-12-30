import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import * as http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    applySettings,
    buildOverlay,
    canonical,
    canonicalSettingSlotDigest,
    commitGeneration,
    digest,
    encodeShardId,
    installationKey,
    loadGeneration,
    parseLegacyBytes,
    prepareShardLocks,
    privateDirectory,
    readInstallationKey,
    repairGeneration,
    retireGenerations,
    scanAsync,
    scanSha256Canonical,
    sha256Canonical,
    type Generation,
} from '../src/core/sharded-json-store';
import {
    clearLiveAccountEmailsForTesting,
    computeAccountHmacId,
    formatAccountDisplayLabel,
    getLiveAccountEmails,
    projectV1State,
    registerLiveAccountEmail,
    restoreWorkspaceState,
    scanWireEnvelope,
    wire,
} from '../src/core/v2-state-projection';

let directory: string;
let root: string;
let file: string;
beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-v2-fixture-'));
    root = path.join(directory, 'telemetry-v2');
    file = path.join(directory, 'state-v1.json');
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

const fence = async (): Promise<void> => {};

async function checkpoint(previous: Generation | null, count: number, guard = fence): Promise<Generation> {
    privateDirectory(root);
    const generation = (previous?.receipt.generation ?? 0) + 1;
    const control = {version: 1, global: {languagePreference: 'en'}, workspaces: {}};
    const shards = { 'conversations/fixture': { calls: Array.from({length: count}, (_, index) => ({index, tokens: index + 1})) }, 'gm-accounting': {baseline: 4} };
    return commitGeneration(root, previous, {control, shards, rollback: control}, digest('fixture'),
        {totalCalls: count}, guard, (readControl, readShards) => {
            if (canonical(readControl) !== canonical(control) || canonical(readShards) !== canonical(shards)) { throw Error('fixture parity'); }
        }, 0, buildOverlay(generation, digest('fixture'), generation, control.global, control.global, null, 0, 0));
}

describe('Phase 0 immutable generation storage on a disposable filesystem', () => {
    it('retains immutable shards without monolithic recovery dumps and restores manifest.json from manifest.g<N>.json', async () => {
        const first = await checkpoint(null, 1);
        const second = await checkpoint(first, 2);
        // Zero monolithic recovery.g<N> dumps are written on commit
        expect(fs.existsSync(path.join(root, 'recovery.g1'))).toBe(false);
        expect(fs.existsSync(path.join(root, 'recovery.g2'))).toBe(false);
        const unchanged = first.manifest.shardPaths['gm-accounting'];
        expect(second.manifest.shardPaths['gm-accounting']).toBe(unchanged);
        expect(first.manifest.shardPaths['conversations/fixture']).not.toBe(second.manifest.shardPaths['conversations/fixture']);
        expect(JSON.parse(fs.readFileSync(path.join(root, 'manifest.prev.json'), 'utf8')).generationId).toBe(1);
        // Damage primary manifest.json -> recovers from immutable manifest.g2.json
        fs.writeFileSync(path.join(root, 'manifest.json'), 'damaged manifest');
        const recovered = loadGeneration(root)!;
        expect(recovered).toMatchObject({primaryOK: false, imageOK: true, receipt: {generation: 2}});
        expect(recovered.shards).toEqual(second.shards);
        await repairGeneration(root, recovered, fence);
        expect(loadGeneration(root)).toMatchObject({primaryOK: true, imageOK: true});
        // Damaging a live shard fails closed immediately
        const shard = path.join(root, unchanged);
        fs.writeFileSync(shard, 'damaged fixture');
        expect(() => loadGeneration(root)).toThrow('ESTORAGEUNAVAILABLE');
        expect(fs.existsSync(path.join(root, 'manifest.g1.json'))).toBe(true);
    });

    it('never treats the unreceipted head as committed; one durable decision survives interruption and repairs its twin', async () => {
        const first = await checkpoint(null, 1);
        const interrupt = async () => {
            if (JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).generationId === 2) { throw Error('interrupted before decision'); }
        };
        await expect(checkpoint(first, 2, interrupt)).rejects.toThrow('before decision');
        expect(loadGeneration(root)?.receipt.generation).toBe(1);
        const afterDecision = async () => {
            if (fs.existsSync(path.join(root, 'receipts-a', '2.json'))) { throw Error('interrupted after decision'); }
        };
        await expect(checkpoint(first, 2, afterDecision)).rejects.toThrow('after decision');
        const head = loadGeneration(root)!;
        expect(head.receipt.generation).toBe(2);
        expect(fs.existsSync(path.join(root, 'receipts-b', '2.json'))).toBe(false);
        await repairGeneration(root, head, fence);
        expect(fs.readFileSync(path.join(root, 'receipts-b', '2.json'))).toEqual(fs.readFileSync(path.join(root, 'receipts-a', '2.json')));
        for (const stream of ['receipts-a', 'receipts-b']) { fs.writeFileSync(path.join(root, stream, '2.json'), 'damaged fixture'); }
        expect(() => loadGeneration(root)).toThrow('ESTORAGEUNAVAILABLE');
    });

    it('rejects competing checksummed receipts, a chain gap and a stale writer trying to reuse a generation', async () => {
        const first = await checkpoint(null, 1);
        const second = await checkpoint(first, 2);
        await expect(checkpoint(first, 99)).rejects.toThrow('ELOCKLOST');
        const replica = path.join(root, 'receipts-b', '2.json');
        const competing = {...second.receipt, image: digest('different fixture')};
        competing.checksum = digest(JSON.stringify([competing.generation, competing.predecessor, competing.primary, competing.image]));
        fs.writeFileSync(replica, JSON.stringify(competing));
        expect(() => loadGeneration(root)).toThrow('ESTORAGEUNAVAILABLE');
        fs.writeFileSync(replica, JSON.stringify(second.receipt));
        for (const stream of ['receipts-a', 'receipts-b']) { fs.unlinkSync(path.join(root, stream, '1.json')); }
        expect(() => loadGeneration(root)).toThrow('ESTORAGEUNAVAILABLE');
    });

    it('reopens the decided generation after a separate writer exits between the two receipt publications', async () => {
        const {build} = await import('esbuild');
        await checkpoint(null, 1);
        const bundle = path.join(directory, 'fixture-writer.cjs');
        await build({entryPoints: ['src/core/sharded-json-store.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: bundle});
        const script = `
            const {commitGeneration, loadGeneration} = require(process.argv[1]);
            const fs = require('node:fs'); const path = require('node:path');
            const root = process.argv[2]; const previous = loadGeneration(root);
            const candidate = {control: previous.manifest.control, shards: {'gm-accounting': {uniqueAfterRestart: 19}}, rollback: {}};
            commitGeneration(root, previous, candidate, previous.manifest.sourceDigest, {totalCalls: 19}, async () => {
                if (fs.existsSync(path.join(root, 'receipts-a', '2.json'))) process.exit(73);
            }, () => {}).catch(() => process.exit(74));
        `;
        const child = spawnSync(process.execPath, ['-e', script, bundle, root], {env: { HOME: directory, USERPROFILE: directory }, timeout: 10_000});
        expect(child.status).toBe(73);
        expect(fs.existsSync(path.join(root, 'receipts-b', '2.json'))).toBe(false);
        const recovered = loadGeneration(root)!;
        expect(recovered.shards).toEqual({'gm-accounting': {uniqueAfterRestart: 19}});
        await repairGeneration(root, recovered, fence);
        expect(fs.existsSync(path.join(root, 'receipts-b', '2.json'))).toBe(true);
    });

    it('starts grace after verified retirement, pins two checkpoints and never deletes a shared live shard', async () => {
        const first = await checkpoint(null, 1);
        const second = await checkpoint(first, 2);
        const retirement = Date.now();
        const firstManifest = path.join(root, 'manifest.g1.json');
        const sharedShard = path.join(root, first.manifest.shardPaths['gm-accounting']);
        fs.utimesSync(firstManifest, 1, 1);
        await retireGenerations(root, second, fence, retirement);
        const third = await checkpoint(second, 3);
        await retireGenerations(root, third, fence, retirement + 59_999);
        expect(fs.existsSync(firstManifest)).toBe(true);
        await retireGenerations(root, third, fence, retirement + 60_000);
        expect(fs.existsSync(firstManifest)).toBe(false);
        expect(fs.existsSync(path.join(root, first.manifest.shardPaths['conversations/fixture']))).toBe(false);
        // Shared unchanged shard from g1 is still live in g2/g3 and MUST stay intact
        expect(fs.existsSync(sharedShard)).toBe(true);
        expect(fs.existsSync(path.join(root, 'manifest.g2.json'))).toBe(true);
        expect(fs.existsSync(path.join(root, 'receipts-b', '1.json'))).toBe(true);
        expect(loadGeneration(root)?.shards).toEqual(third.shards);
    });

    it('resumes an interrupted retirement without leaking old roots or deleting live shards', async () => {
        const first = await checkpoint(null, 1);
        const second = await checkpoint(first, 2);
        const third = await checkpoint(second, 3);
        const fourth = await checkpoint(third, 4);
        const start = Date.now();
        await retireGenerations(root, fourth, fence, start);
        const interrupted = async () => {
            if (!fs.existsSync(path.join(root, 'manifest.g1.json'))) { throw new Error('interrupted'); }
        };
        await expect(retireGenerations(root, fourth, interrupted, start + 60_000)).rejects.toThrow('interrupted');
        expect(fs.existsSync(path.join(root, 'manifest.g2.json'))).toBe(true);
        await retireGenerations(root, fourth, fence, start + 60_001);
        expect(fs.existsSync(path.join(root, 'manifest.g2.json'))).toBe(false);
        expect(loadGeneration(root)?.shards).toEqual(fourth.shards);
    });

    it('uses stable private installation bytes, unique case-safe filenames, and fails closed on a missing key', async () => {
        privateDirectory(root);
        const key = await installationKey(root, fence);
        expect(key.byteLength).toBe(32);
        expect(await installationKey(root, fence)).toEqual(key);
        if (process.platform === 'win32') { expect(readInstallationKey(root)).toEqual(key); }
        else { expect(fs.statSync(path.join(root, 'installation.key')).mode & 0o777).toBe(0o600); }
        expect(new Set(['ABC', 'abc', '\ud800', '\ud801', '../x', '/x'].map(encodeShardId)).size).toBe(6);
        await checkpoint(null, 1);
        fs.unlinkSync(path.join(root, 'installation.key'));
        await expect(installationKey(root, fence)).rejects.toThrow('EINSTALLATIONKEY');
    });

    it('distinguishes structured, absent and null settings in cold three-way reconciliation', () => {
        const base = {appSettings: {lastUpdateCheck: null, old: 2, addedLater: false, complex: {right: 3, left: 4}}};
        const overlay = buildOverlay(2, digest('control'), 1, base, {appSettings: {lastUpdateCheck: null, addedLater: true, complex: {left: 4, right: 3}}}, null, 100_000, 500);
        const disk = {appSettings: {old: 2, addedLater: false, other: null, complex: {right: 3, left: 4}}};
        expect(applySettings({}, disk, overlay, 900)).toEqual({appSettings: {addedLater: true, other: null, complex: {left: 4, right: 3}}});
        expect(canonicalSettingSlotDigest({}, 'other')).toBe('ABSENT');
        expect(canonicalSettingSlotDigest({other: null}, 'other')).toBe(`PRESENT:${digest('null')}`);
    });

    it('rejects ambiguous legacy input before a lossy JS parse can become the new baseline', () => {
        for (const source of ['{"languagePreference":"en","\\u006canguagePreference":"zh"}', '{"tokens":9007199254740993}', '[1e500]']) {
            expect(() => parseLegacyBytes(Buffer.from(source))).toThrow('EINVALIDSTATE');
        }
        expect(() => parseLegacyBytes(Buffer.from([34, 192, 128, 34]))).toThrow('EINVALIDSTATE');
        expect(parseLegacyBytes(Buffer.from('{"nested":[{},[],"\\ud800",1.25]}'))).toEqual({nested: [{}, [], '\ud800', 1.25]});
    });
});

describe('incremental v2 persistence', () => {
    it('streams the same canonical UTF-8 digest across chunk boundaries and nested keys', () => {
        const sample = {
            z: [1, true, null, 'hello\n"世界"\\', { b: 2, a: [3, 4] }],
            a: { nested: { k2: 0, k1: 'v1' }, empty: {}, list: [] },
            repeated: Array.from({ length: 48 }, (_, i) => ({ i, value: 'x'.repeat(1023) + '𐐷\ud800' })),
        };
        expect(sha256Canonical(sample)).toBe(digest(canonical(sample)));
        const state = projectV1State({ version: 1, global: { fixture: sample }, workspaces: {} }, Buffer.alloc(32, 7));
        expect(state.control.global).toMatchObject({ v2StorageMeta: { projectionDigest: digest(canonical(state.rollback)) } });
    });

    it('does not trust externally frozen objects or lose validation depth by nesting an immutable copy', async () => {
        const { immutableJson, jsonCopy } = await import('../src/core/v2-schemas');
        const original = { nested: { n: 7 } };
        const detached = immutableJson(original);
        original.nested.n = 3;
        expect(detached).toEqual({ nested: { n: 7 } });
        expect(Object.isFrozen(detached.nested)).toBe(true);
        expect(() => jsonCopy(detached, 79)).toThrow();
        expect(() => jsonCopy(Object.freeze({ nested: { bad: NaN } }))).toThrow();
        expect(() => jsonCopy(Object.freeze(JSON.parse('{"__proto__":1}')))).toThrow();
        let reads = 0;
        const accessor = Object.freeze({ get account() { reads++; return 1; } });
        expect(() => jsonCopy(accessor)).toThrow();
        expect(reads).toBe(0);
    });

    it('invalidates immutable conversation views when owners, installation or shard contents change', async () => {
        const { parseGMEntry, buildSummaryFromConversations } = await import('../src/gm-tracker');
        const email = 'live@fixture.invalid';
        const key = Buffer.alloc(32, 7);
        const at = '2026-01-01T01:02:03Z';
        const call = { ...parseGMEntry({ executionId: 'one', stepIndices: [1],
            chatModel: { model: 'MODEL_PLACEHOLDER_M132', usage: { inputTokens: '31', outputTokens: '7' } } }), accountEmail: email };
        const summary = buildSummaryFromConversations([{ cascadeId: 'fixture-gm', title: 'private', calls: [call],
            totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [] }], at)!;
        const state = projectV1State({ version: 1, global: { gmDetailedSummary: summary }, workspaces: {} }, key);
        const restore = (secret = key) => restoreWorkspaceState(state.control, state.shards, secret, true);
        const first = () => (restore().global as { gmDetailedSummary: typeof summary }).gmDetailedSummary.conversations[0];
        clearLiveAccountEmailsForTesting();
        try {
            expect(JSON.stringify(restore())).not.toContain(email);
            registerLiveAccountEmail(email);
            const live = first();
            expect(live.calls[0].accountEmail).toBe(email);
            expect(first()).toBe(live);
            expect(Object.isFrozen(live.calls[0])).toBe(true);
            expect(JSON.stringify(projectV1State(restore(), key))).not.toContain(email);
            expect(JSON.stringify(restore(Buffer.alloc(32, 9)))).not.toContain(email);
            clearLiveAccountEmailsForTesting();
            expect(JSON.stringify(restore())).not.toContain(email);
            const shard = state.shards['telemetry-v2/conversations/fixture-gm.json'] as { variants: { calls: number[] }[] };
            shard.variants[0].calls[0] = 999;
            expect(() => restore()).toThrow();
        } finally { clearLiveAccountEmailsForTesting(); }
    });

    it('revalidates a damaged historical receipt even when a later verified head is unchanged', async () => {
        const first = await checkpoint(null, 1);
        const second = await checkpoint(first, 2);
        for (const stream of ['receipts-a', 'receipts-b']) {
            fs.writeFileSync(path.join(root, stream, '1.json'), 'damaged');
        }
        await expect(checkpoint(second, 3)).rejects.toThrow('ESTORAGEUNAVAILABLE');
        await expect(retireGenerations(root, second, fence)).rejects.toThrow('ESTORAGEUNAVAILABLE');
        expect(fs.existsSync(path.join(root, 'receipts-a', '3.json'))).toBe(false);
    });

    it('keeps peer settings and workspace changes across repeated commits', async () => {
        const { DurableState } = await import('../src/durable-state');
        const writer = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect((await writer.updateGlobalWithReceipt('languagePreference', 'en')).committed).toBe(true);
        const wsBucket = writer.bindWorkspace(['file:///repo/review-mutability'], { windowId: 'win-1', workspaceGeneration: 1 });
        expect((await wsBucket.updateWithReceipt('lastKnownModel', 'MODEL_A')).committed).toBe(true);
        const peer = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect((await peer.updateGlobalWithReceipt('languagePreference', 'zh')).committed).toBe(true);
        peer.dispose();
        expect(writer.reloadIfChanged()).toBe(true);
        expect((await wsBucket.updateWithReceipt('lastKnownModel', 'MODEL_B')).committed).toBe(true);
        writer.dispose();
        const head = loadGeneration(root);
        expect(head?.receipt.generation).toBe(4);
        expect(head?.manifest.control.global).toMatchObject({ languagePreference: 'zh' });
    });

    it('rejects an async parity failure before publishing either receipt and can retry the same generation', async () => {
        const first = await checkpoint(null, 1);
        const next = { control: first.manifest.control, shards: first.shards, rollback: {} };
        await expect(commitGeneration(root, first, next, digest('fixture'), {}, fence, async () => {
            await Promise.resolve();
            throw Error('staged parity failure');
        })).rejects.toThrow('staged parity failure');
        for (const stream of ['receipts-a', 'receipts-b']) {
            expect(fs.existsSync(path.join(root, stream, '2.json'))).toBe(false);
        }
        expect(loadGeneration(root)?.receipt).toEqual(first.receipt);
        expect((await checkpoint(first, 2)).receipt.generation).toBe(2);
    });

    it('rechecks mutable shard references when reading a cached generation, locking and committing', async () => {
        const first = await checkpoint(null, 1);
        const key = 'gm-accounting';
        (first.shards[key] as { baseline: number }).baseline = 5;
        expect(loadGeneration(root, 1, first)?.shards[key]).toEqual({ baseline: 4 });
        const candidate = { control: first.manifest.control, shards: { ...first.shards }, rollback: {} };
        expect(prepareShardLocks(candidate.shards, first)).toHaveLength(1);
        const next = await commitGeneration(root, first, candidate, digest('fixture'), {}, fence, () => {});
        expect(next.manifest.shardPaths[key]).not.toBe(first.manifest.shardPaths[key]);
        expect(loadGeneration(root)?.shards[key]).toEqual({ baseline: 5 });
    });

    it('uses the same key and descriptor checks during cooperative envelope copies', async () => {
        const envelope = { version: 1, global: { '': { nested: [1] } }, workspaces: {} };
        const copied = await scanAsync(scanWireEnvelope(envelope));
        expect(copied).toEqual(wire(envelope));
        expect(copied.global).not.toBe(envelope.global);
        let reads = 0;
        const accessor = { get secret() { reads++; return 2; } };
        for (const global of [accessor, JSON.parse('{"__proto__":1}'), { a: NaN }]) {
            await expect(scanAsync(scanWireEnvelope({ ...envelope, global }))).rejects.toThrow();
        }
        expect(reads).toBe(0);
    });

    it('streams deep canonical payloads without joining entire subtrees between yields', async () => {
        const deepSample = {
            global: {
                v2StorageMeta: {
                    v2Workspaces: {
                        'v2ws:000000000000000000000001': {
                            monitorSnapshotState: {
                                gmConversations: {
                                    deep: { calls: Array.from({ length: 48 }, () => ({ payload: 'a'.repeat(12_000) + '𐐷' })) },
                                },
                            },
                        },
                    },
                },
            },
        };
        let yields = 0;
        const gen = scanSha256Canonical(deepSample);
        let step = gen.next();
        while (!step.done) { yields++; step = gen.next(); }
        expect(yields).toBeGreaterThan(2);
        expect(step.value).toBe(digest(canonical(deepSample)));
        expect(await scanAsync(scanSha256Canonical(deepSample))).toBe(step.value);
    });

    it('preserves unchanged conversation shards across fresh-clone commits', async () => {
        const { DurableState } = await import('../src/durable-state');
        const { parseGMEntry, buildSummaryFromConversations } = await import('../src/gm-tracker');
        const at = '2026-04-10T01:00:00Z';
        const makeConv = (id: string, tokens: number) => ({
            cascadeId: id, title: '', totalSteps: 1, coveredSteps: 1, coverageRate: 1, checkpointSummaries: [],
            calls: [parseGMEntry({ executionId: `exec-${id}`, stepIndices: [1],
                chatModel: { model: 'MODEL_PLACEHOLDER_M132', usage: { inputTokens: String(tokens), outputTokens: '10' }, chatStartMetadata: { createdAt: at } } })],
        });
        const writer = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        const summary1 = buildSummaryFromConversations([makeConv('conv-unchanged', 100), makeConv('conv-active', 200)], at)!;
        expect((await writer.updateGlobalWithReceipt('gmDetailedSummary', summary1)).committed).toBe(true);
        const gen1 = loadGeneration(root)!;
        const unchanged = 'telemetry-v2/conversations/conv-unchanged.json';
        const unchangedPath1 = gen1.manifest.shardPaths[unchanged];
        expect(unchangedPath1).toBeTruthy();

        // Fresh JSON clone where only conv-active changed (simulating periodic poll serialization)
        const summary2 = structuredClone(summary1);
        summary2.conversations[1].calls[0].outputTokens = 42;
        summary2.totalOutputTokens = 52;
        expect((await writer.updateGlobalWithReceipt('gmDetailedSummary', summary2)).committed).toBe(true);
        writer.dispose();

        const gen2 = loadGeneration(root, 1, gen1)!;
        expect(gen2.shards[unchanged]).toBe(gen1.shards[unchanged]);
        expect(Object.isFrozen(gen2.shards[unchanged])).toBe(true);
        expect(gen2.receipt.generation).toBe(2);
        expect(gen2.manifest.shardPaths[unchanged]).toBe(unchangedPath1);
        expect(gen2.manifest.shardPaths['telemetry-v2/conversations/conv-active.json']).not.toBe(gen1.manifest.shardPaths['telemetry-v2/conversations/conv-active.json']);
        expect(gen2.manifest.totals).toMatchObject({ totalConversations: 2, totalCalls: 2, totalOutputTokens: 52 });
    });
});

describe('production DurableState read and write path', () => {
    it('counts a proven provisional-to-settled promotion once without removing either v1 source variant', async () => {
        const {DurableState} = await import('../src/durable-state');
        const {parseGMEntry, buildSummaryFromConversations} = await import('../src/gm-tracker');
        const at = '2026-02-01T00:00:00Z';
        const variant = (steps: number[], output: number) => ({cascadeId: 'cascade-7', title: '', totalSteps: 2, coveredSteps: 1, coverageRate: 0.5,
            checkpointSummaries: [], calls: [parseGMEntry({executionId: 'same-exec', stepIndices: steps,
                chatModel: {model: 'MODEL_PLACEHOLDER_M132', usage: {inputTokens: '123', outputTokens: String(output)}, chatStartMetadata: {createdAt: at}}})]});
        const partial = variant([], 12);
        const settled = variant([3], 320);
        const input = {version: 1, global: {gmDetailedSummary: buildSummaryFromConversations([partial], at)}, workspaces: {
            '/fixture': {monitorSnapshotState: {version: 1, currentCascadeId: null, snapshots: {}, gmConversations: {'cascade-7': settled}}},
        }};
        fs.writeFileSync(file, JSON.stringify(input));
        const writer = new DurableState(file, {debounceMs: 0, maxRetryAttempts: 0});
        expect(await writer.updateGlobalWithReceipt('languagePreference', 'en')).toMatchObject({committed: true});
        expect(loadGeneration(root)?.manifest.totals).toMatchObject({totalConversations: 1, totalCalls: 1, totalOutputTokens: 320});
        const backup = JSON.parse(gunzipSync(fs.readFileSync(path.join(root, 'v1-rollback.json.gz'))).toString());
        expect(backup.global.gmDetailedSummary.conversations[0].calls[0].outputTokens).toBe(12);
        expect(backup.workspaces['/fixture'].monitorSnapshotState.gmConversations['cascade-7'].calls[0].stepIndices).toEqual([3]);
        writer.dispose();
    });

    it('recovers a later GM call with its own counters and excludes original previews from the gunzipped rollback', async () => {
        const {DurableState} = await import('../src/durable-state');
        const {parseGMEntry, buildSummaryFromConversations} = await import('../src/gm-tracker');
        const at = '2026-01-01T01:02:03Z';
        const summary = (count: number) => {
            const calls = Array.from({length: count}, (_, index) => parseGMEntry({executionId: `exec-${index}`, stepIndices: [index + 1],
                chatModel: {model: 'MODEL_PLACEHOLDER_M132', usage: {inputTokens: '31', outputTokens: '7', cacheReadTokens: '11', thinkingOutputTokens: '2'},
                    chatStartMetadata: {createdAt: at, startStepIndex: index + 1}}}));
            return buildSummaryFromConversations([{cascadeId: 'fixture-gm', title: 'PRIVATE_FIXTURE_PREVIEW', calls, totalSteps: count, coveredSteps: count,
                coverageRate: 1, checkpointSummaries: []}], at)!;
        };
        fs.writeFileSync(file, JSON.stringify({version: 1, global: {gmDetailedSummary: summary(1)}, workspaces: {}}));
        const options = {debounceMs: 0, maxRetryAttempts: 0};
        const writer = new DurableState(file, options);
        expect(await writer.updateGlobalWithReceipt('languagePreference', 'en')).toMatchObject({committed: true});
        const raw = gunzipSync(fs.readFileSync(path.join(root, 'v1-rollback.json.gz'))).toString();
        expect(raw).not.toContain('PRIVATE_FIXTURE_PREVIEW');
        expect(JSON.parse(raw).global.gmDetailedSummary.conversations[0].calls).toHaveLength(1);
        expect(await writer.updateGlobalWithReceipt('gmDetailedSummary', summary(2))).toMatchObject({committed: true});
        const generation = loadGeneration(root)!;
        expect(generation.manifest.totals).toEqual({totalConversations: 1, totalCalls: 2, totalInputTokens: 62, totalOutputTokens: 14, totalCacheReadTokens: 22, totalThinkingTokens: 4});
        fs.writeFileSync(path.join(root, 'manifest.json'), 'damaged root');
        const reader = new DurableState(file, options);
        expect(reader.globalBucket().get('gmDetailedSummary', null)).toMatchObject({conversations: [{cascadeId: 'fixture-gm', calls: [{executionId: 'exec-0'}, {executionId: 'exec-1', inputTokens: 31}]}]});
        writer.dispose(); reader.dispose();
    });

    it('preserves G2 daily bucket without reviving G1 total, recovers manifest damage, and fails closed on corrupted shard', async () => {
        const {DurableState} = await import('../src/durable-state');
        const day = '2026-01-01';
        const daily = (input: number) => ({version: 1, records: {[day]: {date: day, cycles: [{startTime: `${day}T00:00:00Z`, endTime: `${day}T01:00:00Z`, totalInputTokens: input}]}}});
        fs.writeFileSync(file, JSON.stringify({version: 1, global: {dailyStoreState: daily(31)}, workspaces: {}}));
        const options = {debounceMs: 0, maxRetryAttempts: 0};
        const writer = new DurableState(file, options);
        expect(await writer.updateGlobalWithReceipt('languagePreference', 'en')).toMatchObject({committed: true});
        expect(JSON.parse(fs.readFileSync(file, 'utf8')).global.dailyStoreState).toBeUndefined();
        expect(JSON.parse(gunzipSync(fs.readFileSync(path.join(root, 'v1-rollback.json.gz'))).toString()).global.dailyStoreState).toEqual(daily(31));
        expect(await writer.updateGlobalWithReceipt('dailyStoreState', daily(47))).toMatchObject({committed: true});
        const generation = loadGeneration(root)!;
        const slot = Object.keys(generation.shards).find(key => JSON.stringify(generation.shards[key]).includes('"totalInputTokens":47'));
        expect(slot).toBeDefined();
        fs.writeFileSync(path.join(root, 'manifest.json'), 'damaged manifest');
        const after = new DurableState(file, options);
        expect(after.globalBucket().get('dailyStoreState', null)).toEqual(daily(47));
        fs.writeFileSync(path.join(root, generation.manifest.shardPaths[slot!]), 'damaged disposable shard');
        expect(() => new DurableState(file, options)).toThrow('ESTORAGEUNAVAILABLE');
        writer.dispose(); after.dispose();
    });

    it('reads a settings-only legacy edit after restart, then keeps the raw legacy file untouched while the overlay is active', async () => {
        const {DurableState} = await import('../src/durable-state');
        const options = {debounceMs: 0, maxRetryAttempts: 0};
        const writer = new DurableState(file, options);
        expect((await writer.updateGlobalWithReceipt('languagePreference', 'en')).committed).toBe(true);
        const legacy = JSON.parse(fs.readFileSync(file, 'utf8'));
        legacy.global.languagePreference = 'both';
        const externallyWritten = JSON.stringify(legacy, null, 2);
        fs.writeFileSync(file, externallyWritten);
        const restarted = new DurableState(file, options);
        expect(restarted.globalBucket().get('languagePreference', '')).toBe('both');
        expect((await restarted.updateGlobalWithReceipt('languagePreference', 'zh')).committed).toBe(true);
        expect(fs.readFileSync(file, 'utf8')).toBe(externallyWritten);
        expect(new DurableState(file, options).globalBucket().get('languagePreference', '')).toBe('zh');
        writer.dispose(); restarted.dispose();
    });

    it('does not mistake a post-ack legacy rewrite of the exact original bytes for a crash-before-slim', async () => {
        const {DurableState} = await import('../src/durable-state');
        const original = '{"version":1,"global":{"languagePreference":"en"},"workspaces":{}}';
        fs.writeFileSync(file, original);
        const writer = new DurableState(file, {debounceMs: 0, maxRetryAttempts: 0});
        expect((await writer.updateGlobalWithReceipt('languagePreference', 'zh')).committed).toBe(true);
        fs.writeFileSync(file, original);
        const reader = new DurableState(file, {debounceMs: 0, maxRetryAttempts: 0});
        expect(reader.globalBucket().get('languagePreference', '')).toBe('en');
        expect((await reader.updateGlobalWithReceipt('displayLanguage', 'both')).committed).toBe(true);
        expect(fs.readFileSync(file, 'utf8')).toBe(original);
        writer.dispose(); reader.dispose();
    });

    it('imports registered legacy telemetry through the actual reader without mirroring it to live Memento', async () => {
        const {DurableState} = await import('../src/durable-state');
        const {ActivityTracker} = await import('../src/activity-tracker');
        const telemetry = JSON.parse(JSON.stringify(new ActivityTracker().serialize()));
        const mementoFile = path.join(directory, 'fixture-memento.json');
        fs.writeFileSync(mementoFile, JSON.stringify({activityTrackerState: telemetry, unrelated: 'keep private'}));
        const keysRead: string[] = [];
        const keysWritten: string[] = [];
        const memento = {
            get<T>(key: string, fallback: T): T {
                keysRead.push(key);
                const snapshot = JSON.parse(fs.readFileSync(mementoFile, 'utf8'));
                return Object.hasOwn(snapshot, key) ? snapshot[key] : fallback;
            },
            async update(key: string, value: unknown): Promise<void> {
                keysWritten.push(key);
                fs.writeFileSync(mementoFile, JSON.stringify({...JSON.parse(fs.readFileSync(mementoFile, 'utf8')), [key]: value}));
            },
        };
        const writer = new DurableState(file, {debounceMs: 0, maxRetryAttempts: 0});
        const bucket = writer.globalBucket(memento);
        expect((await writer.flush()).committed).toBe(true);
        expect(bucket.get('unrelated', null)).toBeNull();
        expect(keysRead).not.toContain('unrelated');
        expect(bucket.get('activityTrackerState', null)).toMatchObject({version: 1, warmedUp: telemetry.warmedUp});
        await bucket.update('languagePreference', 'zh');
        expect(keysWritten).toEqual(['languagePreference']);
        expect(JSON.parse(fs.readFileSync(mementoFile, 'utf8')).activityTrackerState).toEqual(telemetry);
        const meta = JSON.parse(fs.readFileSync(file, 'utf8')).global.v2StorageMeta;
        expect(Object.values(meta.sweptMementoScopes)).toEqual([expect.objectContaining({importCommitted: true, cleanupCompleted: false, cleanupStatus: 'deferred_coexistence'})]);
        writer.dispose();
    });

    it('publishes a v1-readable rollback and a bounded control only after dual receipts; restarts and merges disjoint writers', async () => {
        const {DurableState} = await import('../src/durable-state');
        const source = {version: 1, global: {languagePreference: 'en'}, workspaces: {}};
        fs.writeFileSync(file, JSON.stringify(source));
        const settings = {debounceMs: 0, maxRetryAttempts: 0};
        const writer = new DurableState(file, settings);
        const peer = new DurableState(file, settings);
        expect((await writer.updateGlobalWithReceipt('languagePreference', 'zh')).committed).toBe(true);
        const control = JSON.parse(fs.readFileSync(file, 'utf8'));
        expect(control).toMatchObject({version: 1, global: {v2StorageMeta: {epoch: 2, manifestGeneration: 1}}});
        expect(fs.statSync(file).size).toBeLessThanOrEqual(1_500_000);
        expect(JSON.parse(gunzipSync(fs.readFileSync(path.join(root, 'v1-rollback.json.gz'))).toString())).toMatchObject({version: 1, workspaces: {}});
        expect((await peer.updateGlobalWithReceipt('displayLanguage', 'en')).committed).toBe(true);
        expect(new DurableState(file, settings).globalBucket().get('languagePreference', 'auto')).toBe('zh');
        expect(loadGeneration(root)?.receipt.generation).toBe(2);
        writer.dispose(); peer.dispose();
    });

    it('does not serialize unsupported v1 data, even when a local update replaces the offending key', async () => {
        const {DurableState} = await import('../src/durable-state');
        const original = JSON.stringify({version: 1, global: {activityTrackerState: {version: 77, unexpectedContent: 'FORBIDDEN_FIXTURE'}}, workspaces: {}});
        fs.writeFileSync(file, original);
        const store = new DurableState(file, {debounceMs: 0, maxRetryAttempts: 0});
        expect((await store.updateGlobalWithReceipt('activityTrackerState', null)).committed).toBe(false);
        expect(fs.readFileSync(file, 'utf8')).toBe(original);
        expect(fs.existsSync(path.join(root, 'manifest.json'))).toBe(false);
        expect(fs.existsSync(path.join(root, 'v1-rollback.json.gz'))).toBe(false);
        store.dispose();
    });

    it('defers on an old empty v1 lock and keeps the original envelope unchanged', async () => {
        const {DurableState} = await import('../src/durable-state');
        const source = '{"version":1,"global":{},"workspaces":{}}';
        fs.writeFileSync(file, source);
        fs.writeFileSync(`${file}.lock`, '');
        fs.utimesSync(`${file}.lock`, 1, 1);
        const writer = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0, lockOptions: {timeoutMs: 10} });
        expect(await writer.updateGlobalWithReceipt('languagePreference', 'zh')).toMatchObject({committed: false, errorCode: 'ELOCKDEFERRED'});
        expect(fs.readFileSync(`${file}.lock`, 'utf8')).toBe('');
        expect(fs.readFileSync(file, 'utf8')).toBe(source);
        expect(writer.hasPendingWrites()).toBe(true);
        writer.dispose();
    });

    it('migrates real-world multi-step shared executionId, compound MIME types, null globals, and single + multi-root workspaces cleanly', async () => {
        const {DurableState} = await import('../src/durable-state');
        const {parseGMEntry, buildSummaryFromConversations} = await import('../src/gm-tracker');
        const at = '2026-03-10T12:00:00Z';
        const call = (steps: number[], input: number, output: number) => parseGMEntry({
            executionId: 'shared-turn-exec',
            stepIndices: steps,
            chatModel: {
                model: 'MODEL_PLACEHOLDER_M132',
                usage: { inputTokens: String(input), outputTokens: String(output) },
                chatStartMetadata: { createdAt: at, startStepIndex: steps[0] ?? 0 },
            },
        });
        // Multi-step tool turn sharing one executionId across step [1] and step [4], plus a stale provisional [] in workspace snapshot
        const settledConv = {
            cascadeId: 'cascade-multistep',
            title: 'Sensitive Title',
            totalSteps: 6,
            coveredSteps: 2,
            coverageRate: 2 / 6,
            checkpointSummaries: [],
            calls: [call([1], 1000, 120), call([4], 1500, 280)],
        };
        const staleWorkspaceConv = {
            ...settledConv,
            calls: [call([1], 1000, 120), call([], 1500, 15)],
        };
        // Stripped calls:[] inside gmTrackerState.summary (real GMTracker.serialize() behavior that previously caused EV1INCOMPLETE)
        const fullSummary = buildSummaryFromConversations([settledConv], at)!;
        const strippedTrackerState = {
            version: 1,
            conversations: { 'cascade-multistep': settledConv },
            summary: {
                ...fullSummary,
                conversations: fullSummary.conversations.map(c => ({ ...c, calls: [] })),
            },
        };
        const cachedModelConfigs = [
            {
                model: 'MODEL_PLACEHOLDER_M132',
                label: 'Gemini 4 Pro',
                supportsImages: true,
                supportedMimeTypes: {
                    'image/png': true,
                    'image/svg+xml': true,
                    'video/audio/mp4': true,
                    'video/text/plain': true,
                    'video/videoframe/jpeg': true,
                },
            },
        ];
        const v1Payload = {
            version: 1,
            global: {
                gmTrackerState: strippedTrackerState,
                gmDetailedSummary: fullSummary,
                cachedModelConfigs,
                accountBillingDays: null,
                unknownPreferenceFlag: { nestedKeep: true },
            },
            workspaces: {
                '/repo/single': {
                    lastKnownModel: 'MODEL_PLACEHOLDER_M132',
                    monitorSnapshotState: {
                        version: 1,
                        currentCascadeId: 'cascade-multistep',
                        snapshots: {},
                        gmConversations: { 'cascade-multistep': staleWorkspaceConv },
                    },
                },
                '/repo/multi-a|/repo/multi-b': {
                    lastKnownModel: 'MODEL_PLACEHOLDER_M132',
                },
            },
        };
        fs.writeFileSync(file, JSON.stringify(v1Payload));
        const store = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect(await store.updateGlobalWithReceipt('languagePreference', 'en')).toMatchObject({ committed: true });

        const gen = loadGeneration(root)!;
        // Step [1] (120 out) + settled Step [4] (280 out) = 2 calls, 400 outputTokens (provisional [] merged into [4], not double-counted or EV1AMBIGUOUS)
        expect(gen.manifest.totals).toMatchObject({
            totalConversations: 1,
            totalCalls: 2,
            totalInputTokens: 2500,
            totalOutputTokens: 400,
        });

        const diskControl = JSON.parse(fs.readFileSync(file, 'utf8'));
        expect(diskControl.global.unknownPreferenceFlag).toEqual({ nestedKeep: true });
        expect(diskControl.global.accountBillingDays).toBeNull();
        const v2Workspaces = diskControl.global.v2StorageMeta.v2Workspaces as Record<string, Record<string, unknown>>;
        const v2WsKeys = Object.keys(v2Workspaces);
        expect(v2WsKeys).toHaveLength(2);
        expect(v2WsKeys.every(k => k.startsWith('v2ws:'))).toBe(true);
        store.dispose();
    });

    it('enforces TOS-F04 zero plaintext email persistence on disk/rollback, clean cold-start Account #xxxx fallback, and drops _rawResponse', async () => {
        const {DurableState} = await import('../src/durable-state');
        const {fetchFullUserStatus} = await import('../src/tracker');
        clearLiveAccountEmailsForTesting();

        // 1. Verify fetchFullUserStatus drops _rawResponse / rawResponse and registers live email in memory only
        const server = http.createServer((_req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                userStatus: {
                    name: 'Alice',
                    email: 'alice.secret@gmail.com',
                    unprojectedInternalToken: 'DO_NOT_PERSIST_SECRET_999',
                    planStatus: { planInfo: { planName: 'Pro', teamsTier: 'PRO' } },
                },
            }));
        });
        await new Promise<void>(resolve => server.listen(0, '127.0.0.1', () => resolve()));
        try {
            const port = (server.address() as { port: number }).port;
            const status = await fetchFullUserStatus({ port, csrfToken: 'test-csrf', pid: process.pid, useTls: false });
            expect(status.ok).toBe(true);
            expect(status.userInfo?.email).toBe('alice.secret@gmail.com');
            expect('_rawResponse' in (status.userInfo as unknown as Record<string, unknown>)).toBe(false);
            expect('rawResponse' in (status.userInfo as unknown as Record<string, unknown>)).toBe(false);
            expect(JSON.stringify(status)).not.toContain('DO_NOT_PERSIST_SECRET_999');
            expect(getLiveAccountEmails()).toContain('alice.secret@gmail.com');
        } finally {
            await new Promise<void>(resolve => server.close(() => resolve()));
        }

        // 2. Persist state with account emails -> verify ZERO plaintext email anywhere in state-v1.json, shards, or v1-rollback.json.gz
        fs.writeFileSync(file, JSON.stringify({
            version: 1,
            global: {
                accountBillingDays: { 'alice.secret@gmail.com': 15 },
                accountSnapshots: [{ email: 'alice.secret@gmail.com', planName: 'Pro', savedAt: '2026-04-01T00:00:00Z' }],
            },
            workspaces: {},
        }));
        const store = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect((await store.updateGlobalWithReceipt('languagePreference', 'en')).committed).toBe(true);
        store.dispose();

        const key = readInstallationKey(root);
        const expectedAcctId = computeAccountHmacId('alice.secret@gmail.com', key);
        expect(fs.readFileSync(file, 'utf8')).not.toContain('alice.secret@gmail.com');
        expect(JSON.parse(fs.readFileSync(file, 'utf8')).global.v2StorageMeta.owners).toBeUndefined();
        const rollbackText = gunzipSync(fs.readFileSync(path.join(root, 'v1-rollback.json.gz'))).toString('utf8');
        expect(rollbackText).not.toContain('alice.secret@gmail.com');
        expect(rollbackText).toContain(expectedAcctId);
        for (const entry of fs.readdirSync(root, { recursive: true }).map(String)) {
            const full = path.join(root, entry);
            if (fs.statSync(full).isFile() && !entry.endsWith('.gz') && entry !== 'installation.key') {
                expect(fs.readFileSync(full, 'utf8')).not.toContain('alice.secret@gmail.com');
            }
        }

        // 3. Cold-start when signed out (no live GetUserStatus email in memory): returns acct-<hmac> & formats clean Account #<4hex>
        clearLiveAccountEmailsForTesting();
        const coldReader = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        const coldBilling = coldReader.globalBucket().get<Record<string, number>>('accountBillingDays', {});
        expect(coldBilling).toEqual({ [expectedAcctId]: 15 });
        expect(formatAccountDisplayLabel(expectedAcctId)).toBe(`Account #${expectedAcctId.slice(5, 9)}`);
        coldReader.dispose();
    });

    it('prunes >24h unclaimed /tmp workspaces, >14d missing local workspaces, and >14d expired tombstones via DurableState.pruneWorkspaces', async () => {
        const {DurableState} = await import('../src/durable-state');
        const {canonicalWorkspaceRoots, workspaceKeyForRoots} = await import('../src/monitor-store');
        const liveWorkspace = path.join(directory, 'active-project');
        const missingLocal = path.resolve(path.parse(directory).root, 'nonexistent-acm-workspace-fixture', 'deleted-project');
        const staleTmp = path.join(directory, 'ephemeral-tmp-ws');
        fs.mkdirSync(liveWorkspace);
        fs.mkdirSync(staleTmp, { recursive: true });

        const liveId = workspaceKeyForRoots(canonicalWorkspaceRoots([liveWorkspace]));
        const missingId = workspaceKeyForRoots(canonicalWorkspaceRoots([missingLocal]));
        const tmpId = workspaceKeyForRoots(canonicalWorkspaceRoots([staleTmp]));

        const seed = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect((await seed.bindWorkspace([liveWorkspace], { windowId: 'w-live', workspaceGeneration: 1 }).updateWithReceipt('lastKnownModel', 'M1')).committed).toBe(true);
        expect((await seed.bindWorkspace([missingLocal], { windowId: 'w-del', workspaceGeneration: 1 }).updateWithReceipt('lastKnownModel', 'M2')).committed).toBe(true);
        expect((await seed.bindWorkspace([staleTmp], { windowId: 'w-tmp', workspaceGeneration: 1 }).updateWithReceipt('lastKnownModel', 'M3')).committed).toBe(true);
        seed.dispose();

        fs.rmSync(staleTmp, { recursive: true, force: true });

        const store = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        // An active window must rebind on restart, even if the whole checkout
        // lives in TMPDIR (CI archives and disposable worktrees).
        store.bindWorkspace([liveWorkspace], { windowId: 'w-live', workspaceGeneration: 1 });
        const baseNow = Date.now();
        // Step 1 (+25h): unclaimed /tmp bucket (>24h) is pruned into a tombstone (1) AND missingLocal (<14d) is stamped missingSinceMs (1) -> 2 metadata changes
        const t25h = baseNow + 25 * 3_600_000;
        expect(store.pruneWorkspaces(t25h)).toBe(2);
        expect((await store.flush()).committed).toBe(true);
        let diskMeta = JSON.parse(fs.readFileSync(file, 'utf8')).global.v2StorageMeta;
        expect(Object.keys(diskMeta.v2Workspaces).sort()).toEqual([liveId, missingId].sort());
        expect(diskMeta.prunedWorkspaceTombstones[tmpId]).toBeDefined();

        // Step 2 (+16 days after t25h): missingLocal (>14d missing) is pruned into a tombstone, AND tmpId tombstone (>14d old) expires!
        const t16d = t25h + 16 * 86_400_000;
        expect(store.pruneWorkspaces(t16d)).toBe(2);
        expect((await store.flush()).committed).toBe(true);
        diskMeta = JSON.parse(fs.readFileSync(file, 'utf8')).global.v2StorageMeta;
        expect(Object.keys(diskMeta.v2Workspaces)).toEqual([liveId]);
        expect(diskMeta.prunedWorkspaceTombstones[missingId]).toBeDefined();
        expect(diskMeta.prunedWorkspaceTombstones[tmpId]).toBeUndefined();
        store.dispose();
    });

    it('never rolls back a peer workspace when pruning a stale view of temporary roots', async () => {
        const { DurableState } = await import('../src/durable-state');
        const bind = (state: InstanceType<typeof DurableState>, root: string) =>
            state.bindWorkspace([root], { windowId: root, workspaceGeneration: 1 });
        // Resolve the Windows runner's 8.3 TMP alias before adding missing children.
        const tempRoot = fs.realpathSync.native(directory);
        const roots = [tempRoot];
        // TMPDIR can be redirected. Also exercise the native Unix aliases.
        if (process.platform !== 'win32') { roots.push('/tmp/' + path.basename(directory)); }
        if (process.platform === 'darwin') { roots.push('/private/tmp/' + path.basename(directory)); }
        const stale = [...new Set(roots)].map((root, index) => path.join(root, 'old-' + index));
        const peer = new DurableState(file, { debounceMs: 0 });
        const targets = stale.map(root => bind(peer, root));
        await Promise.all(targets.map(target => target.update('lastKnownModel', 'seed')));
        const pruner = new DurableState(file, { debounceMs: 0 });
        const added = path.join(tempRoot, 'added');
        await Promise.all([
            targets[0].update('lastKnownModel', 'reopened'),
            bind(peer, added).update('lastKnownModel', 'new'),
        ]);
        expect(pruner.pruneWorkspaces(Date.now() + 25 * 3_600_000)).toBe(stale.length);
        expect((await pruner.flush()).committed).toBe(true);
        const reader = new DurableState(file);
        expect(bind(reader, stale[0]).get('lastKnownModel', '')).toBe('reopened');
        expect(bind(reader, added).get('lastKnownModel', '')).toBe('new');
        for (const root of stale.slice(1)) { expect(bind(reader, root).get('lastKnownModel', null)).toBeNull(); }
        for (const writer of [peer, pruner, reader]) { writer.dispose(); }
    });

    it('losslessly heals mixed v1.18.4 + v2.0.0 coexistence (floor === generation): re-injected shards, 6->3 email+HMAC accountSnapshots, shifted quotaHistory, preserved v2 conversations, and 0 PII', async () => {
        const {DurableState} = await import('../src/durable-state');
        const {parseGMEntry, buildSummaryFromConversations} = await import('../src/gm-tracker');
        clearLiveAccountEmailsForTesting();

        const emails = ['owner.one@gmail.com', 'owner.two@gmail.com', 'owner.three@gmail.com'];
        const at = '2026-04-08T10:00:00Z';
        const makeConv = (id: string, outTok: number) => ({
            cascadeId: id,
            title: '',
            totalSteps: 4,
            coveredSteps: 1,
            coverageRate: 0.25,
            checkpointSummaries: [],
            calls: [
                parseGMEntry({
                    executionId: `exec-${id}`,
                    stepIndices: [1],
                    chatModel: {
                        model: 'MODEL_PLACEHOLDER_M132',
                        usage: { inputTokens: '500', outputTokens: String(outTok), cacheReadTokens: '2000' },
                        chatStartMetadata: { createdAt: at, startStepIndex: 1 },
                    },
                }),
            ],
        });
        const conv1 = makeConv('cascade-v2-1', 110);
        const conv2 = makeConv('cascade-v2-2', 220);
        const fullSummary = buildSummaryFromConversations([conv1, conv2], at)!;
        const gmTrackerState = {
            version: 1,
            summary: { ...fullSummary, conversations: fullSummary.conversations.map(c => ({ ...c, calls: [] })) },
            baselines: { 'cascade-v2-1': 4, 'cascade-v2-2': 4 },
            callBaselines: { 'cascade-v2-1': 1, 'cascade-v2-2': 1 },
            archivedCallIds: ['exec-old-1'],
        };
        const makeQuotaSession = (idx: number, email: string) => ({
            id: `MODEL_PLACEHOLDER_M132_${1700000000000 + idx * 3600_000}`,
            modelId: 'MODEL_PLACEHOLDER_M132',
            modelLabel: 'Gemini 4 Pro',
            startTime: new Date(1700000000000 + idx * 3600_000).toISOString(),
            endTime: new Date(1700000000000 + idx * 3600_000 + 1800_000).toISOString(),
            cycleResetTime: new Date(1700000000000 + idx * 3600_000 + 1800_000).toISOString(),
            totalDurationMs: 1800_000,
            snapshots: [{ timestamp: new Date(1700000000000 + idx * 3600_000).toISOString(), fraction: 0.8, percent: 80, elapsedMs: 0 }],
            completed: false,
            accountEmail: email,
        });
        // Newest-first ring buffer [s19, s18, ..., s0]
        const initialQuotaHistory = Array.from({ length: 20 }, (_, i) => makeQuotaSession(19 - i, emails[0]));
        const initialModelConfigs = [
            {
                model: 'MODEL_PLACEHOLDER_M132',
                label: 'Gemini 4 Pro',
                supportsImages: true,
                quotaInfo: { resetTime: '2026-04-08T15:00:00Z', remainingFraction: 0.85 },
            },
        ];
        const initialV1State = {
            version: 1,
            global: {
                languagePreference: 'zh',
                displayLanguage: 'zh',
                appSettings: { displayCurrency: 'CAD', pollingInterval: 5, subscriptionPlan: 'google-ai-ultra-20x' },
                customModelPricing: { 'Gemini 4 Pro': { input: 1.25, output: 10 } },
                accountSnapshots: emails.map((email, idx) => ({
                    email,
                    name: `User ${idx}`,
                    planName: 'Pro',
                    tierName: 'Google AI Ultra',
                    earliestResetTime: '2026-04-08T15:00:00Z',
                    allResetTimes: ['2026-04-08T15:00:00Z'],
                    resetPools: [{ resetTime: '2026-04-08T15:00:00Z', models: ['Gemini 4 Pro'], remainingPercent: 85, hasUsage: true }],
                    isActive: idx === 0,
                    lastSeen: '2026-04-08T10:00:00.000Z',
                })),
                cachedModelConfigs: initialModelConfigs,
                gmTrackerState,
                gmDetailedSummary: fullSummary,
                dailyStoreState: {
                    version: 1,
                    records: {
                        '2026-04-07': {
                            date: '2026-04-07',
                            cycles: [{ startTime: '2026-04-07T00:00:00Z', endTime: '2026-04-07T23:59:59Z', gmTotalCalls: 4949, totalInputTokens: 100_000, totalOutputTokens: 20_000 }],
                        },
                        '2026-04-08': {
                            date: '2026-04-08',
                            cycles: [{ startTime: '2026-04-08T00:00:00Z', endTime: '2026-04-08T10:00:00Z', gmTotalCalls: 2, recordedCallIds: ['cascade-v2-1|exec%3A1'], totalInputTokens: 1000, totalOutputTokens: 330 }],
                        },
                    },
                },
                quotaHistory: initialQuotaHistory,
                quotaMaxHistory: 20,
                quotaActiveTracking: {
                    [`${emails[0]}:MODEL_PLACEHOLDER_M132`]: {
                        state: 'tracking',
                        lastFraction: 0.85,
                        last100Time: '2026-04-08T09:50:00.000Z',
                        lastResetTime: '2026-04-08T15:00:00.000Z',
                        baselineResetTime: '2026-04-08T15:00:00.000Z',
                        idleSince: '2026-04-08T09:50:00.000Z',
                        knownWindowMs: 18_000_000,
                        currentSession: {
                            id: 'active-1',
                            modelId: 'MODEL_PLACEHOLDER_M132',
                            modelLabel: 'Gemini 4 Pro',
                            startTime: '2026-04-08T09:55:00.000Z',
                            cycleResetTime: '2026-04-08T15:00:00.000Z',
                            completed: false,
                            accountEmail: emails[0],
                            snapshots: [{ timestamp: '2026-04-08T10:00:00.000Z', fraction: 0.85, percent: 85, elapsedMs: 0 }],
                        },
                    },
                },
                quotaRunwayState: {
                    version: 1,
                    pools: {
                        gemini: {
                            poolKey: 'gemini',
                            lastObservedAtMs: 1_775_642_400_000,
                            lastResetTimeMs: 1_775_660_400_000,
                            recoveredAtMs: null,
                            samples: [{ remainingFraction: 0.85, timestampMs: 1_775_642_400_000, resetTimeMs: 1_775_660_400_000 }],
                        },
                    },
                },
                quotaCapState: { version: 1, activeCycles: {}, settledCycles: {}, pinnedBaselines: {} },
            },
            workspaces: {
                'file:///repo/project-a': {
                    lastKnownModel: 'MODEL_PLACEHOLDER_M132',
                    monitorSnapshotState: {
                        version: 1,
                        currentCascadeId: 'cascade-v2-1',
                        snapshots: {
                            'cascade-v2-1': { cascadeId: 'cascade-v2-1', stepCount: 4, contextUsed: 2500, lastModifiedTime: '2026-04-08T10:00:00Z' },
                        },
                        gmConversations: {
                            'cascade-v2-1': conv1,
                            'cascade-v2-2': conv2,
                        },
                    },
                },
            },
        };

        fs.writeFileSync(file, JSON.stringify(initialV1State));
        const appV2 = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect((await appV2.updateGlobalWithReceipt('panelZoomLevel', 100)).committed).toBe(true);
        appV2.dispose();

        // Confirm g1 slimmed state-v1.json stripped sharded global keys & workspace gmConversations
        const slimDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
        expect(slimDisk.global.v2StorageMeta).toMatchObject({ epoch: 2, manifestGeneration: 1, lastWriterFence: 1 });
        expect(slimDisk.global.gmTrackerState).toBeUndefined();
        expect(slimDisk.global.gmDetailedSummary).toBeUndefined();
        expect(slimDisk.global.quotaHistory).toBeUndefined();
        expect(slimDisk.workspaces['file:///repo/project-a'].monitorSnapshotState.gmConversations).toBeUndefined();

        // Simulate coexisting v1.18.4 IDE flushing state-v1.json 1 minute later:
        // - Preserves v2StorageMeta (manifestGeneration: 1)
        // - Unions 3 plaintext-email accountSnapshots with 3 acct-<hmac> entries (len 3 -> 6), updating account[1]
        // - Updates cachedModelConfigs quotaInfo
        // - Shifts quotaHistory ring buffer (prepends session #20, drops session #0) & re-injects quota/daily keys
        // - Leaves gmTrackerState / gmDetailedSummary / workspace gmConversations absent!
        const legacyFlush = structuredClone(slimDisk);
        const plaintextSnaps = emails.map((email, idx) => ({
            email,
            name: `Plaintext Name ${idx}`,
            planName: 'Pro',
            tierName: 'Google AI Ultra',
            earliestResetTime: idx === 1 ? '2026-04-08T16:30:00Z' : '2026-04-08T15:00:00Z',
            allResetTimes: idx === 1 ? ['2026-04-08T16:30:00Z'] : ['2026-04-08T15:00:00Z'],
            resetPools: [{
                resetTime: idx === 1 ? '2026-04-08T16:30:00Z' : '2026-04-08T15:00:00Z',
                models: ['Gemini 4 Pro'],
                remainingPercent: idx === 1 ? 72 : 85,
                hasUsage: true,
            }],
            isActive: idx === 1,
            lastSeen: idx === 1 ? '2026-04-08T10:02:00.000Z' : '2026-04-08T09:59:00.000Z',
        }));
        legacyFlush.global.accountSnapshots = [...slimDisk.global.accountSnapshots, ...plaintextSnaps];
        expect(legacyFlush.global.accountSnapshots).toHaveLength(6);
        legacyFlush.global.cachedModelConfigs = [
            {
                ...initialModelConfigs[0],
                quotaInfo: { resetTime: '2026-04-08T15:00:00Z', remainingFraction: 0.72 },
            },
        ];
        const shiftedQuotaHistory = [makeQuotaSession(20, emails[0]), ...initialQuotaHistory.slice(0, 19)];
        legacyFlush.global.quotaHistory = shiftedQuotaHistory;
        legacyFlush.global.quotaActiveTracking = {
            [`${emails[0]}:MODEL_PLACEHOLDER_M132`]: {
                ...initialV1State.global.quotaActiveTracking[`${emails[0]}:MODEL_PLACEHOLDER_M132`],
                lastFraction: 0.72,
                currentSession: {
                    ...initialV1State.global.quotaActiveTracking[`${emails[0]}:MODEL_PLACEHOLDER_M132`].currentSession,
                    snapshots: [
                        { timestamp: '2026-04-08T10:00:00.000Z', fraction: 0.85, percent: 85, elapsedMs: 0 },
                        { timestamp: '2026-04-08T10:02:00.000Z', fraction: 0.72, percent: 72, elapsedMs: 120_000 },
                    ],
                },
            },
        };
        legacyFlush.global.quotaRunwayState = {
            version: 1,
            pools: {
                gemini: {
                    poolKey: 'gemini',
                    lastObservedAtMs: 1_775_642_520_000,
                    lastResetTimeMs: 1_775_660_400_000,
                    recoveredAtMs: null,
                    samples: [{ remainingFraction: 0.72, timestampMs: 1_775_642_520_000, resetTimeMs: 1_775_660_400_000 }],
                },
            },
        };
        legacyFlush.global.dailyStoreState = {
            version: 1,
            records: {
                '2026-04-07': {
                    date: '2026-04-07',
                    cycles: [{
                        startTime: '2026-04-07T00:00:00Z',
                        endTime: '2026-04-07T23:59:59Z',
                        gmTotalCalls: 3998,
                        recordedCallIds: ['legacy-1', 'legacy-2'],
                        lateMergedCalls: {
                            'legacy-1': { callId: 'legacy-1', modelKey: 'Gemini 4 Pro', modelId: 'MODEL_PLACEHOLDER_M132', inputTokens: 10, outputTokens: 5 },
                        },
                    }],
                },
                '2026-04-08': {
                    date: '2026-04-08',
                    cycles: [{
                        startTime: '2026-04-08T00:00:00Z',
                        endTime: '2026-04-08T10:02:00Z',
                        gmTotalCalls: 3,
                        recordedCallIds: ['cascade-v2-1|exec%3A1', 'cascade-v1-ide|exec%3A2'],
                        lateMergedCalls: {
                            'cascade-v1-ide|exec%3A2': { callId: 'cascade-v1-ide|exec%3A2', modelKey: 'Gemini 4 Pro', modelId: 'MODEL_PLACEHOLDER_M132', inputTokens: 200, outputTokens: 40 },
                        },
                    }],
                },
            },
        };
        fs.writeFileSync(file, JSON.stringify(legacyFlush));
        // Backdate mtime >5m so post-upgrade v2 flush immediately re-slims & scrubs state-v1.json
        const past = new Date(Date.now() - 360_000);
        fs.utimesSync(file, past, past);

        clearLiveAccountEmailsForTesting();
        const healed = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect(healed.getCommitStatus()).toMatchObject({ committed: true });
        const gb = healed.globalBucket();

        // 1. Stripped v2 conversations & workspace gmConversations were NOT deleted!
        expect(gb.get<{ conversations: unknown[] } | null>('gmDetailedSummary', null)?.conversations).toHaveLength(2);
        expect(gb.get<{ summary: { conversations: unknown[] } } | null>('gmTrackerState', null)?.summary.conversations).toHaveLength(2);
        const wsMon = healed.workspaceBucket('file:///repo/project-a').get<{ gmConversations?: Record<string, unknown> } | null>('monitorSnapshotState', null);
        expect(Object.keys(wsMon?.gmConversations ?? {}).sort()).toEqual(['cascade-v2-1', 'cascade-v2-2']);

        // 2. accountSnapshots deduplicated 6 -> 3 HMAC IDs with newer v1.18.4 resetPools on account[1] and 0 plaintext emails!
        const instKey = readInstallationKey(root);
        const expectedIds = emails.map(e => computeAccountHmacId(e, instKey));
        const snaps = gb.get<Array<Record<string, unknown>>>('accountSnapshots', []);
        expect(snaps).toHaveLength(3);
        expect(snaps.map(s => s.email)).toEqual(expectedIds);
        const snap1 = snaps.find(s => s.email === expectedIds[1])!;
        expect(snap1.lastSeen).toBe('2026-04-08T10:02:00.000Z');
        expect((snap1.resetPools as Array<{ remainingPercent: number }>)[0].remainingPercent).toBe(72);

        // 3. Shifted quotaHistory ring buffer, cachedModelConfigs, quotaRunwayState, dailyStoreState, and settings merged losslessly!
        const mergedHistory = gb.get<Array<{ id: string }>>('quotaHistory', []);
        expect(mergedHistory).toHaveLength(20);
        expect(mergedHistory[0].id).toBe(makeQuotaSession(20, emails[0]).id);
        const mergedModels = gb.get<Array<{ quotaInfo?: { remainingFraction?: number } }>>('cachedModelConfigs', []);
        expect(mergedModels[0].quotaInfo?.remainingFraction).toBe(0.72);
        const mergedRunway = gb.get<{ pools: { gemini: { samples: unknown[] } } } | null>('quotaRunwayState', null);
        expect(mergedRunway?.pools.gemini.samples).toHaveLength(2);
        const mergedDaily = gb.get<{ records: Record<string, { cycles: Array<{ gmTotalCalls: number }> }> } | null>('dailyStoreState', null);
        expect(mergedDaily?.records['2026-04-07'].cycles[0].gmTotalCalls).toBe(4949);
        expect(mergedDaily?.records['2026-04-08'].cycles[0].gmTotalCalls).toBe(3);
        expect(gb.get('appSettings', null)).toMatchObject({ displayCurrency: 'CAD', subscriptionPlan: 'google-ai-ultra-20x' });
        expect(gb.get('customModelPricing', null)).toEqual({ 'Gemini 4 Pro': { input: 1.25, output: 10 } });

        // 4. Flush Generation 2 and verify state-v1.json is re-slimmed with ZERO plaintext emails across all files!
        expect((await healed.updateGlobalWithReceipt('displayLanguage', 'zh')).committed).toBe(true);
        healed.dispose();

        const gen2 = loadGeneration(root)!;
        expect(gen2.receipt.generation).toBe(2);
        expect(gen2.manifest.totals).toMatchObject({ totalConversations: 2, totalCalls: 2, totalOutputTokens: 330 });
        const slimmedText = fs.readFileSync(file, 'utf8');
        for (const email of emails) {
            expect(slimmedText).not.toContain(email);
        }
        for (const entry of fs.readdirSync(root, { recursive: true }).map(String)) {
            const full = path.join(root, entry);
            if (fs.statSync(full).isFile() && entry !== 'installation.key') {
                const content = entry.endsWith('.gz')
                    ? gunzipSync(fs.readFileSync(full)).toString('utf8')
                    : fs.readFileSync(full, 'utf8');
                for (const email of emails) {
                    expect(content).not.toContain(email);
                }
            }
        }
    });

    it('merges floor < generation coexistence losslessly and still fails closed with ELEGACYCONFLICT on forged floor or tampered v2StorageMeta', async () => {
        const {DurableState} = await import('../src/durable-state');
        const {parseGMEntry, buildSummaryFromConversations} = await import('../src/gm-tracker');
        const at = '2026-04-09T08:00:00Z';
        const makeConv = (id: string, outTok: number) => ({
            cascadeId: id,
            title: '',
            totalSteps: 2,
            coveredSteps: 1,
            coverageRate: 0.5,
            checkpointSummaries: [],
            calls: [
                parseGMEntry({
                    executionId: `exec-${id}`,
                    stepIndices: [1],
                    chatModel: {
                        model: 'MODEL_PLACEHOLDER_M132',
                        usage: { inputTokens: '100', outputTokens: String(outTok) },
                        chatStartMetadata: { createdAt: at, startStepIndex: 1 },
                    },
                }),
            ],
        });
        const convG1 = makeConv('conv-g1', 50);
        const convG2 = makeConv('conv-g2', 70);
        const convLegacyIde = makeConv('conv-legacy-ide', 90);

        fs.writeFileSync(file, JSON.stringify({
            version: 1,
            global: {
                gmDetailedSummary: buildSummaryFromConversations([convG1], at),
                dismissedRecoveryBriefKeys: ['brief-g1'],
            },
            workspaces: {
                'file:///repo/shared': {
                    monitorSnapshotState: {
                        version: 1,
                        currentCascadeId: 'conv-g1',
                        snapshots: { 'conv-g1': { cascadeId: 'conv-g1', stepCount: 2, contextUsed: 100, lastModifiedTime: at } },
                        gmConversations: { 'conv-g1': convG1 },
                    },
                },
            },
        }));

        // Commit Generation 1 (floor = 1)
        const appWriter = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect((await appWriter.updateGlobalWithReceipt('languagePreference', 'en')).committed).toBe(true);
        const g1SlimSnapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
        expect(g1SlimSnapshot.global.v2StorageMeta.manifestGeneration).toBe(1);

        // Advance v2 store to Generation 2 (adding conv-g2 and brief-g2) BEFORE legacy v1.18.4 flushes its floor=1 base!
        expect((await appWriter.updateGlobalWithReceipt('gmDetailedSummary', buildSummaryFromConversations([convG1, convG2], '2026-04-09T08:01:00Z'))).committed).toBe(true);
        expect((await appWriter.updateGlobalWithReceipt('dismissedRecoveryBriefKeys', ['brief-g1', 'brief-g2'])).committed).toBe(true);
        appWriter.dispose();
        expect(loadGeneration(root)?.receipt.generation).toBe(3);

        // Legacy v1.18.4 flushes state-v1.json still carrying floor = 1 (< generation 3), adding conv-legacy-ide & brief-legacy!
        const legacyAtFloor1 = structuredClone(g1SlimSnapshot);
        legacyAtFloor1.global.dismissedRecoveryBriefKeys = ['brief-g1', 'brief-legacy'];
        legacyAtFloor1.workspaces['file:///repo/shared'].monitorSnapshotState.gmConversations = {
            'conv-g1': convG1,
            'conv-legacy-ide': convLegacyIde,
        };
        fs.writeFileSync(file, JSON.stringify(legacyAtFloor1));

        const mergedReader = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        expect([...mergedReader.globalBucket().get<string[]>('dismissedRecoveryBriefKeys', [])].sort()).toEqual(['brief-g1', 'brief-g2', 'brief-legacy']);
        const sharedWsMon = mergedReader.workspaceBucket('file:///repo/shared').get<{ gmConversations: Record<string, unknown> } | null>('monitorSnapshotState', null);
        expect(Object.keys(sharedWsMon?.gmConversations ?? {}).sort()).toEqual(['conv-g1', 'conv-legacy-ide']);
        expect(mergedReader.globalBucket().get<{ conversations: Array<{ cascadeId: string }> } | null>('gmDetailedSummary', null)?.conversations.map(c => c.cascadeId).sort()).toEqual(['conv-g1', 'conv-g2']);
        expect((await mergedReader.updateGlobalWithReceipt('panelZoomLevel', 110)).committed).toBe(true);
        mergedReader.dispose();
        expect(loadGeneration(root)?.manifest.totals).toMatchObject({ totalConversations: 3, totalCalls: 3, totalOutputTokens: 210 });

        // Integrity Guard 1: Forged floor > this._generation MUST fail closed with ELEGACYCONFLICT
        const forgedFloor = structuredClone(legacyAtFloor1);
        forgedFloor.global.v2StorageMeta.manifestGeneration = 99;
        forgedFloor.global.v2StorageMeta.lastWriterFence = 99;
        fs.writeFileSync(file, JSON.stringify(forgedFloor));
        expect(() => new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 })).toThrow('ELEGACYCONFLICT');

        // Integrity Guard 2: Tampered v2StorageMeta at valid floor = 1 MUST fail closed with ELEGACYCONFLICT
        const tamperedMeta = structuredClone(legacyAtFloor1);
        tamperedMeta.global.v2StorageMeta.projectionDigest = '0'.repeat(64);
        fs.writeFileSync(file, JSON.stringify(tamperedMeta));
        expect(() => new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 })).toThrow('ELEGACYCONFLICT');
    });
});

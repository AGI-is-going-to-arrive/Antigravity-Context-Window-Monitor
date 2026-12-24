import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { loadGeneration } from '../src/core/sharded-json-store';
import { projectV1State, restoreV1Projection } from '../src/core/v2-state-projection';
import { DurableState } from '../src/durable-state';

const key = Buffer.alloc(32, 17);
const prefix = 'telemetry-v2/workspace-snapshots/';
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const bucket = (size: number) => ({
    monitorSnapshotState: {
        version: 1,
        snapshots: { a: { cascadeId: 'a', title: '', padding: 'x'.repeat(size) } },
    },
});

function sizedControl(workspaces: object, target: number) {
    const state = { version: 1, global: { padding: '' }, workspaces };
    const overhead = bytes(projectV1State(state, key).control);
    state.global.padding = 'x'.repeat(target - overhead);
    return projectV1State(state, key);
}

it('measures the 128 KiB threshold in serialized bytes and preserves the full rollback', () => {
    const workspaces = { 'file:///projects/工作区': bucket(4096) };
    const inline = sizedControl(workspaces, 128 * 1024);
    expect(bytes(inline.control)).toBe(128 * 1024);
    expect(inline.control.workspaces).toEqual(workspaces);
    const split = sizedControl(workspaces, 128 * 1024 + 1);
    expect(Object.keys(split.shards).filter(name => name.startsWith(prefix))).toHaveLength(1);
    expect(split.rollback.workspaces).toEqual(workspaces);
    expect(restoreV1Projection(split.control, split.shards, key).workspaces).toEqual(workspaces);
});

it('keeps tiny snapshots inline when long references would break the control byte budget', () => {
    const workspaces = { ['file:///projects/' + '长'.repeat(400)]: bucket(1) };
    const image = sizedControl(workspaces, 1_499_800);
    expect(bytes(image.control)).toBe(1_499_800);
    expect(image.control.workspaces).toEqual(workspaces);
    expect(image.control.global).not.toHaveProperty('v2StorageMeta.snapshotRefs');
    expect(() => sizedControl(workspaces, 1_500_001)).toThrow();
});

it('still moves smaller maps when required to fit the control and its writer fence', () => {
    const workspaces = { 'file:///projects/tight': bucket(380) };
    const image = sizedControl(workspaces, 1_500_100);
    expect(bytes(image.control)).toBeLessThanOrEqual(1_500_000 - 128);
    expect(restoreV1Projection(image.control, image.shards, key).workspaces).toEqual(workspaces);
});

it('publishes and reopens a 2.0.6 control at the exact byte limit, including its first bound reference', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acm-issue108-limit-'));
    const file = join(dir, 'state-v1.json');
    const writer = new DurableState(file, { debounceMs: 30_000, maxRetryAttempts: 0 });
    let reader: DurableState | undefined;
    try {
        // The bound map saves just one byte when it is the first entry (no comma).
        const snapshot = bucket(54).monitorSnapshotState;
        const padding = 'x'.repeat(1_499_316);
        const pending = [
            writer.updateGlobalWithReceipt('padding', padding),
            writer.workspaceBucket('file:///a').update('monitorSnapshotState', snapshot),
        ];
        expect((await writer.flush()).committed).toBe(true);
        await Promise.all(pending);
        expect(statSync(file).size).toBe(1_500_000);
        reader = new DurableState(file);
        expect(reader.globalBucket().get('padding', '')).toBe(padding);
        expect(reader.workspaceBucket('file:///a').get('monitorSnapshotState', null)).toEqual(snapshot);
    } finally {
        reader?.dispose();
        writer.dispose();
        rmSync(dir, { recursive: true, force: true });
    }
});

it('reuses unchanged shards across quota commits and reopens both inline and sharded workspaces', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acm-issue108-'));
    const file = join(dir, 'state-v1.json');
    const writer = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
    const paths = () => Object.entries(loadGeneration(join(dir, 'telemetry-v2'))!.manifest.shardPaths)
        .filter(([name]) => name.startsWith(prefix));
    const workspaces = { 'file:///small': bucket(1), 'file:///alpha': bucket(40_000), 'file:///beta': bucket(41_000) };
    let reader: DurableState | undefined;
    try {
        const pending = Object.entries(workspaces).map(([name, data]) =>
            writer.workspaceBucket(name).update('monitorSnapshotState', data.monitorSnapshotState));
        expect((await writer.flush()).committed).toBe(true);
        await Promise.all(pending);
        const before = paths();
        expect(before).toHaveLength(2);
        expect(statSync(file).size).toBeLessThan(128 * 1024);
        expect((await writer.updateGlobalWithReceipt('quotaHistory', [])).committed).toBe(true);
        expect(paths()).toEqual(before);
        reader = new DurableState(file);
        expect(reader.globalBucket().get('quotaHistory', null)).toEqual([]);
        for (const [name, data] of Object.entries(workspaces)) {
            expect(reader.workspaceBucket(name).get('monitorSnapshotState', null)).toEqual(data.monitorSnapshotState);
        }
    } finally {
        reader?.dispose();
        writer.dispose();
        rmSync(dir, { recursive: true, force: true });
    }
});

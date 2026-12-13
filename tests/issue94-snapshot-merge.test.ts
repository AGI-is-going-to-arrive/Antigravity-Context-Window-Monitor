import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { clearLiveAccountEmailsForTesting, DurableState } from '../src/durable-state';

let directory: string;
const writers: DurableState[] = [];
const key = 'accountSnapshots';
const first = 'first@example.invalid';
const second = 'second@example.invalid';

function snapshot(seconds: number, remaining = 100, isActive = true, email = first) {
    return {
        email, name: '', planName: 'Pro', isActive,
        lastSeen: new Date(Date.UTC(2026, 10, 27, 10, 0, seconds)).toISOString(),
        resetPools: [{ remainingPercent: remaining, hasUsage: remaining < 100 }],
    };
}

type Snapshots = ReturnType<typeof snapshot>[];

async function sharedStore(initial: Snapshots = [snapshot(0)]) {
    directory = mkdtempSync(join(tmpdir(), 'acm-snapshot-merge-'));
    const open = () => {
        const writer = new DurableState(join(directory, 'state-v1.json'), { debounceMs: 5 });
        writers.push(writer);
        return writer;
    };
    const read = (writer = open()) => writer.globalBucket().get<Snapshots>(key, []);
    const save = async (writer: DurableState, value: Snapshots) => {
        await writer.globalBucket().update(key, value);
        expect((await writer.flush()).committed).toBe(true);
    };
    const generation = () => JSON.parse(readFileSync(join(directory, 'telemetry-v2/manifest.json'), 'utf8')).generationId;
    const primary = open();
    await save(primary, initial);
    return { primary, open, read, save, generation };
}

afterEach(() => {
    while (writers.length) { writers.pop()!.dispose(); }
    clearLiveAccountEmailsForTesting();
    rmSync(directory, { recursive: true, force: true });
});

it.each(['piggyback', 'reload', 'pending'] as const)('does not let a deferred clock roll back quota on %s', async mode => {
    const { primary, open, read, save, generation } = await sharedStore();
    const peer = open();
    await save(peer, [snapshot(1, 80)]);
    const committed = generation();
    const unrelated = () => primary.globalBucket().update('cachedPlanName', 'Updated');
    if (mode === 'pending') {
        await Promise.all([unrelated(), primary.globalBucket().update(key, [snapshot(2)])]);
    } else {
        await save(primary, [snapshot(2)]);
        expect(primary.hasPendingWrites()).toBe(false);
        expect(generation()).toBe(committed);
        expect(read()).toEqual([snapshot(1, 80)]);
        if (mode === 'reload') {
            expect(primary.reloadIfChanged()).toBe(true);
            expect(read(primary)).toEqual([snapshot(1, 80)]);
        }
        await unrelated();
    }
    expect((await primary.flush()).committed).toBe(true);
    expect(generation()).toBe(committed + 1);
    expect(read()).toEqual([snapshot(1, 80)]);
    expect(read(primary)).toEqual(read());
    await save(primary, [snapshot(3, 60)]);
    expect(read()).toEqual([snapshot(3, 60)]);
});

it.each(['switch', 'remove'] as const)('does not undo a peer account %s after an idle heartbeat', async mode => {
    const { primary, open, read, save, generation } = await sharedStore();
    const initial = generation();
    await save(primary, [snapshot(2)]);
    expect(generation()).toBe(initial);
    const next = [snapshot(3, 75, true, second)];
    if (mode === 'switch') { next.unshift(snapshot(0, 100, false)); }
    await save(open(), next);
    expect(read()).toEqual(next);
    await primary.globalBucket().update('cachedPlanName', 'Updated');
    expect(read()).toEqual(next);
    expect(read(primary)).toEqual(next);
});

it('keeps a local mutation or deletion against a peer timestamp, without dropping a new account', async () => {
    const { primary, open, read, save } = await sharedStore([snapshot(0), snapshot(0, 70, false, second)]);
    const peer = open();
    const added = snapshot(1, 50, false, 'third@example.invalid');
    await save(peer, [snapshot(3), snapshot(3, 70, false, second), added]);
    await save(primary, [snapshot(2, 80)]);
    expect(read()).toEqual([snapshot(2, 80), added]);
});

it('retains the newest heartbeat when neither writer changes the account data', async () => {
    const { primary, open, read, save, generation } = await sharedStore();
    const peer = open();
    const initial = generation();
    await save(primary, [snapshot(2)]);
    await save(peer, [snapshot(3)]);
    expect(generation()).toBe(initial);
    await peer.globalBucket().update('cachedPlanName', 'Peer');
    await primary.globalBucket().update('cachedPlanName', 'Updated');
    expect(read()).toEqual([snapshot(3)]);
});

it('keeps the newer of two genuine readings and lets a later reset restore full quota', async () => {
    const { primary, open, read, save } = await sharedStore();
    const peer = open();
    await save(peer, [snapshot(2, 60)]);
    await save(primary, [snapshot(1, 80)]);
    expect(read()).toEqual([snapshot(2, 60)]);
    await save(primary, [snapshot(3)]);
    expect(read()).toEqual([snapshot(3)]);
});

it('does not duplicate or overwrite the rebound account with a deferred cold-start alias', async () => {
    const { open, read, save } = await sharedStore();
    clearLiveAccountEmailsForTesting();
    const cold = open();
    const [restored] = read(cold);
    expect(restored.email).toMatch(/^acct-/);
    await save(cold, [{ ...restored, lastSeen: snapshot(2).lastSeen }]);
    const peer = open();
    expect(peer.restoredAccountId(first)).toBe(restored.email);
    await save(peer, [snapshot(1, 80)]);
    await cold.globalBucket().update('cachedPlanName', 'Updated');
    expect(read()).toEqual([snapshot(1, 80)]);
});

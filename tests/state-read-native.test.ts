import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLiveAccountEmails, projectV1State, registerLiveAccountEmailsFromValue, restoreV1Projection } from '../src/core/v2-state-projection';
import { clearLiveAccountEmailsForTesting, DurableState, mergeDailyLedgerState3Way } from '../src/durable-state';

const date = '2026-02-01';
const daily = (input: number) => ({
    version: 1, records: { [date]: { date, cycles: [{ totalInputTokens: input }] } },
});

describe('immutable telemetry reads', () => {
    let file: string;
    const stores: DurableState[] = [];
    const open = () => {
        const store = new DurableState(file, { debounceMs: 0, maxRetryAttempts: 0 });
        stores.push(store);
        return store;
    };
    beforeEach(() => {
        file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'acm-views-')), 'state-v1.json');
    });
    afterEach(() => {
        clearLiveAccountEmailsForTesting();
        for (const store of stores.splice(0)) { store.dispose(); }
        fs.rmSync(path.dirname(file), { recursive: true, force: true });
    });

    it('revisits a shared table when it moves inside the email detection depth limit', () => {
        clearLiveAccountEmailsForTesting();
        const rows = [{ text: 'fixture@example.invalid' }];
        const known = { userMessageAnchors: rows };
        const deeper = [[[[[[known]]]]]];
        registerLiveAccountEmailsFromValue({ deeper });
        expect(getLiveAccountEmails()).toEqual([]);
        registerLiveAccountEmailsFromValue({ deeper, left: known, right: known });
        expect(getLiveAccountEmails()).toEqual(['fixture@example.invalid']);
    });

    it('isolates a staged write, a committed snapshot and a subsequent publication by a peer', async () => {
        const writer = open();
        const bucket = writer.globalBucket();
        const input = Object.freeze(daily(31));
        const pending = writer.updateGlobalWithReceipt('dailyStoreState', input);
        input.records[date].cycles[0].totalInputTokens = 99;
        const staged = bucket.get('dailyStoreState', daily(0));
        expect(staged).toStrictEqual(daily(31));
        expect(staged).not.toBe(input);
        expect(bucket.get('dailyStoreState', null)).toBe(staged);
        expect(() => { staged.records[date].cycles[0].totalInputTokens = 101; }).toThrow();
        expect((await pending).committed).toBe(true);

        const reader = open();
        const current = () => reader.globalBucket().get('dailyStoreState', daily(0));
        const before = current();
        expect(before).toStrictEqual(daily(31));
        expect(current()).toBe(before);
        expect((await writer.updateGlobalWithReceipt('dailyStoreState', daily(47))).committed).toBe(true);
        expect(reader.reloadIfChanged()).toBe(true);
        const after = current();
        expect(after).toStrictEqual(daily(47));
        expect(current()).toBe(after);
        expect(before).toStrictEqual(daily(31));
        expect(reader.hasPendingWrites()).toBe(false);
    });

    it('merges the latest clean telemetry when a stale reader saves only a setting', async () => {
        const source = open();
        expect((await source.updateGlobalWithReceipt('dailyStoreState', daily(31))).committed).toBe(true);
        const reader = open();
        const stale = reader.globalBucket().get('dailyStoreState', daily(0));
        expect((await source.updateGlobalWithReceipt('dailyStoreState', daily(47))).committed).toBe(true);
        expect((await reader.updateGlobalWithReceipt('languagePreference', 'zh')).committed).toBe(true);
        expect(stale).toStrictEqual(daily(31));
        expect(reader.globalBucket().get('dailyStoreState', null)).toStrictEqual(daily(47));
        const recovered = open().globalBucket();
        expect(recovered.get('dailyStoreState', null)).toStrictEqual(daily(47));
        expect(recovered.get('languagePreference', '')).toBe('zh');
    });

    it('restores a verified archive without changing or retaining its source objects', () => {
        const key = Buffer.alloc(32, 7);
        const email = 'reader@example.invalid';
        registerLiveAccountEmailsFromValue(email);
        const incoming = daily(31);
        Object.assign(incoming.records[date].cycles[0], { accountEmail: email, extras: [{ marker: 7 }] });
        const ledger = { version: 1, dateKey: date, accounts: { [email]: { accountEmail: email, tags: ['a'] } } };
        const fixture = { version: 1, global: { dailyStoreState: incoming, dailyLedgerState: ledger }, workspaces: {} };
        const { control, shards } = projectV1State(fixture, key);
        const initial = JSON.stringify([control, shards]);
        expect(initial).not.toContain(email);
        const restored = restoreV1Projection(control, shards, key, 'readonly');
        expect(restored).toStrictEqual(restoreV1Projection(control, shards, key));
        const { dailyStoreState, dailyLedgerState } = restored.global as {
            dailyStoreState: { records: Record<string, { cycles: { extras: { marker: number }[] }[] }> };
            dailyLedgerState: typeof ledger;
        };
        dailyStoreState.records[date].cycles[0].extras[0].marker = 11;
        dailyLedgerState.accounts[email].tags[0] = 'b';
        expect(JSON.stringify([control, shards])).toBe(initial);
    });


    it('keeps settings private and workspace views scoped to their current binding', () => {
        const snapshot = { version: 1, currentCascadeId: null, snapshots: {} };
        fs.writeFileSync(file, JSON.stringify({
            version: 1, global: { appSettings: { paletteProfile: { rev: 3 }, languagePreference: 'en' } },
            workspaces: { fixture: { monitorSnapshotState: snapshot } },
        }));
        const store = open();
        expect(store.globalBucket().get('appSettings', null)).toStrictEqual({ languagePreference: 'en' });
        const legacy = store.workspaceBucket('fixture');
        const view = legacy.get('monitorSnapshotState', null);
        expect(view).toStrictEqual(snapshot);
        expect(legacy.get('monitorSnapshotState', null)).toBe(view);
        const a = store.bindWorkspace(['fixture:a'], { windowId: 'window', workspaceGeneration: 1 });
        void a.updateWithReceipt('monitorSnapshotState', snapshot);
        const old = a.get('monitorSnapshotState', snapshot);
        expect(old).not.toBe(snapshot);
        expect(Object.isFrozen(old.snapshots)).toBe(true);
        const b = store.bindWorkspace(['fixture:b'], { windowId: 'window', workspaceGeneration: 2 });
        expect(a.get('monitorSnapshotState', null)).toBeNull();
        expect(b.get('monitorSnapshotState', null)).toBeNull();
    });

    it('shares only bound snapshot leaves and still accepts subsequent workspace updates', async () => {
        const initial = { version: 1, currentCascadeId: null, snapshots: {} };
        const binding = { windowId: 'window', workspaceGeneration: 1 };
        const writer = open().bindWorkspace(['fixture:bound'], binding);
        expect((await writer.updateWithReceipt('monitorSnapshotState', initial)).committed).toBe(true);
        const reader = open().bindWorkspace(['fixture:bound'], binding);
        const original = reader.get('monitorSnapshotState', initial);
        expect(original).toStrictEqual(initial);
        expect(reader.get('monitorSnapshotState', null)).toBe(original);
        const next = { ...initial, currentCascadeId: 'updated' };
        expect((await reader.updateWithReceipt('monitorSnapshotState', next)).committed).toBe(true);
        expect(reader.get('monitorSnapshotState', null)).toStrictEqual(next);
        expect(original).toStrictEqual(initial);
    });

    function replaceFile(bytes: Buffer | string) {
        fs.writeFileSync(file + '.next', bytes);
        fs.renameSync(file + '.next', file);
    }

    it('compares the accepted wire image, preserving order sensitivity and pending local changes', () => {
        const envelope = { version: 1, global: { displayLanguage: 'en', dailyStoreState: daily(31) }, workspaces: {} };
        fs.writeFileSync(file, JSON.stringify(envelope));
        const store = open();
        void store.updateGlobalWithReceipt('dailyStoreState', daily(32));
        replaceFile(JSON.stringify(envelope, null, 2));
        expect(store.reloadIfChanged()).toBe(false);
        expect(store.globalBucket().get('dailyStoreState', null)).toStrictEqual(daily(32));
        replaceFile(JSON.stringify({ ...envelope, global: { dailyStoreState: daily(31), displayLanguage: 'en' } }));
        expect(store.reloadIfChanged()).toBe(true);
        expect(store.hasPendingWrites()).toBe(true);
        expect(store.reloadIfChanged()).toBe(false);
    });

    it('compares a reloaded ledger against its rebound account baseline', async () => {
        const email = 'reader@example.invalid';
        const ledger = { version: 1, dateKey: date, accounts: { [email]: { accountEmail: email } }, settled: [] };
        try {
            expect((await open().updateGlobalWithReceipt('dailyLedgerState', ledger)).committed).toBe(true);
            clearLiveAccountEmailsForTesting();
            const reader = open();
            const prior = reader.globalBucket().get('dailyLedgerState', null);
            expect(JSON.stringify(prior)).not.toContain(email);
            expect(reader.restoredAccountId(email)).toMatch(/^acct-/);
            expect(reader.globalBucket().get('dailyLedgerState', null)).toStrictEqual(ledger);
            replaceFile(fs.readFileSync(file));
            expect(reader.reloadIfChanged()).toBe(false);
            expect(JSON.stringify(prior)).not.toContain(email);
        } finally { clearLiveAccountEmailsForTesting(); }
    });

    it('checks the deepest occurrence of a shared node, rejects cycles and preserves invalid write errors', () => {
        const store = open();
        const shared = { value: 1 };
        const chain = (levels: number) => {
            let deep: object = shared;
            for (let i = 0; i < levels; i++) { deep = { deep }; }
            return { first: shared, second: shared, deep };
        };
        const cycle: Record<string, unknown> = {};
        cycle.self = cycle;
        for (const invalid of [chain(99), cycle, new Date(), [undefined], Object.assign(new Array(1), { meta: 1 }), NaN, Infinity, 2 ** 53, 1n]) {
            expect(() => store.updateGlobalWithReceipt('gmTrackerState', invalid)).toThrow('EINVALIDSTATE');
        }
        expect(() => store.updateGlobalWithReceipt('gmTrackerState', [1n, new Uint8Array([1])])).toThrow(TypeError);
        expect(store.hasPendingWrites()).toBe(false);
        const limit = chain(98);
        void store.updateGlobalWithReceipt('gmTrackerState', limit);
        const read = store.globalBucket().get('gmTrackerState', limit);
        expect(read.first).toBe(read.second);
        expect(read.first).not.toBe(shared);
        expect(Object.isFrozen(read.first)).toBe(true);
    });

    it('compares both sides of shared rows and ignores only undefined object fields', () => {
        const store = open();
        const stage = (changed: boolean, value = 1, omitNote = false) => {
            const a = { totalInputTokens: value, ...(omitNote ? {} : { note: undefined }) };
            const b = { totalInputTokens: 2 };
            const cycles = [a, changed ? b : a, b, b];
            void store.updateGlobalWithReceipt('dailyStoreState', { version: 1, records: { [date]: { date, cycles } } });
            return store.getCommitStatus().pendingRevision;
        };
        expect(stage(false)).toBe(1);
        expect(stage(false, 1, true)).toBe(1);
        expect(stage(true)).toBe(2);
        expect(stage(true, 0)).toBe(3);
        expect(stage(true, -0)).toBe(4);
    });

    it('isolates mutable internal slots even inside an otherwise frozen array', () => {
        // Array metadata survives structuredClone before JSON publication.
        const extra = Object.assign([], { clock: new Date(42), ids: new Map([['a', 1]]) });
        const store = open();
        void store.updateGlobalWithReceipt('gmDetailedSummary', { extra });
        const read = () => store.globalBucket().get('gmDetailedSummary', { extra });
        const first = read();
        first.extra.clock.setTime(99);
        first.extra.ids.set('b', 2);
        const second = read();
        expect(second.extra.clock.getTime()).toBe(42);
        expect([...second.extra.ids]).toStrictEqual([['a', 1]]);
        void store.updateGlobalWithReceipt('activityTrackerState', Object.assign([1], { every: null }));
        expect(() => store.updateGlobalWithReceipt('activityTrackerState', [1])).toThrow(TypeError);
    });
});

describe('ordered settlement candidates', () => {
    const email = 'fixture@example.invalid';
    const call = (callId: string, fields: Record<string, number> = {}) => ({
        callId, modelKey: 'gemini', inputTokens: 100, outputTokens: 2, thinkingTokens: 0,
        cacheReadTokens: 0, cacheCreationTokens: 0, ...fields,
    });
    type Call = ReturnType<typeof call>;
    function join(settled: Call[], active: Call[], recordedCallIds = settled.map(c => c.callId)) {
        const disk = {
            version: 1, dateKey: date, accounts: {}, settled: [{ accountEmail: email, settledAt: date + 'T00:00:00Z',
                settledCalls: settled, recordedCallIds, settledCutoffTime: 100 }],
        };
        const local = {
            version: 1, dateKey: date, settled: [],
            accounts: { [email]: { accountEmail: email, recordedCalls: active, recordedCallIds: active.map(c => c.callId) } },
        };
        const joined = mergeDailyLedgerState3Way(undefined, disk, local) as { settled: typeof disk.settled; accounts: typeof local.accounts };
        return { settled: joined.settled[0], active: joined.accounts[email].recordedCalls.map(c => c.callId) };
    }

    it('claims each legacy row in order, including wildcard scopes, without absorbing a later step', () => {
        const legacy = [call('one|exec%3AA'), call('exec:A'), call('three|exec%3AA')];
        const active = [
            call('one|exec%3AA%7Cstep%3A1', { ttftSeconds: 9 }),
            call('two|exec%3AA%7Cstep%3A1', { ttftSeconds: 8 }),
            call('three|exec%3AA%7Cstep%3A1', { execStepOrdinal: 1 }),
        ];
        const result = join(legacy, active);
        expect(result.settled.settledCalls).toMatchObject([active[0], active[1], legacy[2]]);
        expect(result.active).toEqual([active[2].callId]);
        expect(join([legacy[1], legacy[0], legacy[2]], active).active).toEqual([active[1].callId, active[2].callId]);
    });

    it('distinguishes aggregate evidence from a conflicting detailed row or a different scope', () => {
        const detail = call('one|exec%3AB%7Cstep%3A1');
        const result = join([detail], [
            call('two|exec%3AB'), call('one|exec%3AB', { inputTokens: 200 }), call('one|exec%3AC'), call('one|exec%3AD'),
        ], [detail.callId, 'one|exec%3AC%7Cstep%3A2', 'two|exec%3AD%7Cstep%3A3']);
        expect(result.active).toEqual(['two|exec%3AB', 'one|exec%3AB', 'one|exec%3AD']);
    });

    it('rejects claims after the settlement cutoff or for noninitial ordinals', () => {
        const calls = [
            call('one|exec%3AE%7Cstep%3A8', { createdAtMs: 50 }),
            call('one|exec%3AF%7Cstep%3A9', { createdAtMs: 150 }),
            call('one|exec%3AG%7Cstep%3A1', { execStepOrdinal: 1 }),
            call('one|exec%3AH%7Cstep%3A1', { createdAtMs: 100 }),
        ];
        const result = join([], calls, ['one|exec%3AH', 'one|exec%3AE', 'one|exec%3AF', 'one|exec%3AG']);
        expect(result.active).toStrictEqual([calls[1].callId, calls[2].callId]);
        expect(result.settled.recordedCallIds).toStrictEqual(['one|exec%3AF', 'one|exec%3AG', calls[0].callId, calls[3].callId]);
    });
});

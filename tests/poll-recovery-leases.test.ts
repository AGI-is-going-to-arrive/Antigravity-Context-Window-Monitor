import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import {
    forgetPollBackend, pollAuxiliaryRpc, pollUserStatus, registerPollBackend, verifiedPollScope, withPollLease,
} from '../src/core/poll-coordinator';
import { createTempDirTracker } from './helpers/factories';

const temp = createTempDirTracker();
const backend = (dir: string) => {
    const ls = { pid: process.pid, port: 12345, useTls: false, csrfToken: 'fixture' };
    registerPollBackend(ls, dir);
    return ls;
};
const status = (name: string) => ({ userStatus: { email: name + '@example.test' } });

afterEach(() => { vi.restoreAllMocks(); temp.cleanup(); });

it('releases an aborted leader immediately and never publishes its result', async () => {
    const dir = temp.make();
    const controller = new AbortController();
    const lease = (signal: AbortSignal, work: () => Promise<number>) => withPollLease({
        signal, work, identity: { lsPid: process.pid, backendAuthDigest: 'a'.repeat(64) },
        supportDir: dir, method: 'GetUserStatus', project: value => value,
        current: () => true, reuse: value => Number(value),
    });
    await expect(lease(controller.signal, async () => { controller.abort(); return 1; })).rejects.toThrow();
    expect(readdirSync(join(dir, 'poll-claims'))).toEqual([]);
    expect(await lease(new AbortController().signal, async () => 2)).toBe(2);
});

it('discards an unverified catalog reply from a forgotten backend', async () => {
    const ls = backend(temp.make());
    const late = pollAuxiliaryRpc(ls, 'GetAvailableModels', {}, undefined, async () => {
        forgetPollBackend(ls);
        return { models: [] };
    }, 10000);
    await expect(late).rejects.toThrow();
});

it('rechecks the backend after waiting to publish the first status receipt', async () => {
    const dir = temp.make();
    const ls = backend(dir);
    const locks = join(dir, 'poll-claims');
    mkdirSync(locks, { mode: 0o700 });
    const lock = join(locks, 'ledger.lock');
    writeFileSync(lock, JSON.stringify({ pid: process.pid, untilMs: Date.now() + 60000 }), { mode: 0o600 });
    const late = pollUserStatus(ls, {}, undefined, async () => status('a'));
    await vi.waitFor(() => expect(verifiedPollScope(ls)).toBeTruthy());
    forgetPollBackend(ls);
    rmSync(lock);
    await expect(late).rejects.toThrow();
});

it.each(['b', 'back to a'])('rejects an old quota reply after a verified account switch to %s', async target => {
    const ls = backend(temp.make());
    let clock = Date.UTC(2026, 0, 1);
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const change = (name: string) => {
        clock += 50000;
        return pollUserStatus(ls, {}, undefined, async () => status(name));
    };
    await change('a');
    const late = pollAuxiliaryRpc(ls, 'RetrieveUserQuotaSummary', {}, undefined, async () => {
        await change('b');
        if (target === 'back to a') { await change('a'); }
        return { groups: [] };
    }, 10000);
    await expect(late).rejects.toThrow();
});

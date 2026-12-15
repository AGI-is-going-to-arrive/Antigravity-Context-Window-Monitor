import * as fs from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { patchClone, stageStateFile, tryCloneFile } from '../src/core/clone-stage';
import { createFastDurableState, createTempDirTracker } from './helpers/factories';

const dirs = createTempDirTracker('acm-clone-');
afterEach(() => { vi.restoreAllMocks(); dirs.cleanup(); });

const payload = {
    version: 1,
    global: { accountSnapshots: [{ lastSeen: '1' }], value: 1, history: { 略: '⚙️' } },
    workspaces: { main: { records: 'a'.repeat(540_000) } },
};

function fixture(): string {
    const file = join(dirs.make(), 'state-v1.json');
    fs.writeFileSync(file, JSON.stringify(payload, null, 1), { mode: 0o600 });
    return file;
}

describe('durable state staging', () => {
    it.each([0, 1, 4095, 4096, 4097, 8192, 8193, 16384, 19999])('reconstructs exactly %i arbitrary bytes', async n => {
        const file = join(dirs.make(), 'test');
        const before = Buffer.alloc(16384, 65);
        fs.writeFileSync(file, before);
        const next = Buffer.alloc(n, 65);
        if (n) { next[n - 1] = 99; }
        if (n > 4099) { next.write('测', 4095, 'utf8'); }
        const fd = await fs.promises.open(file, 'r+');
        try {
            const written = await patchClone(fd, next);
            expect(written).toBeLessThanOrEqual(n);
            expect(fs.readFileSync(file).equals(next)).toBe(true);
        } finally { await fd.close(); }
    });

    it('coalesces adjacent changed blocks, skips clean blocks, and handles short writes', async () => {
        const old = Buffer.alloc(4096 * 32, 1);
        const next = Buffer.from(old);
        next[4095] = next[4096] = next[40000] = 2;
        const write = vi.fn(async (b: Buffer, from: number, len: number, at: number) => {
            const n = Math.min(len, 6000);
            b.copy(old, at, from, from + n);
            return { bytesWritten: n, buffer: b };
        });
        const file = { readFile: async () => Buffer.from(old), write } as unknown as fs.promises.FileHandle;
        expect(await patchClone(file, next)).toBe(3 * 4096);
        expect(write.mock.calls.map(c => [c[2], c[3]])).toEqual([[8192, 0], [2192, 6000], [4096, 9 * 4096]]);
        expect(old.equals(next)).toBe(true);
        expect(await patchClone(file, next)).toBe(0);
        write.mockResolvedValueOnce({ bytesWritten: 0, buffer: next });
        await expect(patchClone(file, Buffer.from('other'))).rejects.toThrow(/Short write/);
    });

    it('never rewrites a legacy file on an unchanged update, even just after creation', async () => {
        const file = fixture();
        const state = createFastDurableState(file);
        const before = fs.statSync(file);
        expect((await state.updateGlobalWithReceipt('value', 1)).committed).toBe(true);
        expect(fs.statSync(file).ino).toBe(before.ino);
        expect(fs.readFileSync(file, 'utf8')).toBe(JSON.stringify(payload, null, 1));
        state.dispose();
    });

    it('keeps the original inode intact and replaces it with private UTF-8 JSON', async () => {
        const file = fixture();
        const held = fs.openSync(file, 'r');
        const state = createFastDurableState(file);
        try {
            const next = [{ lastSeen: '2026-01-01', label: '模型 🧩' }];
            await state.globalBucket().update('accountSnapshots', next);
            expect(fs.fstatSync(held).ino).not.toBe(fs.statSync(file).ino);
            expect(fs.readFileSync(held, 'utf8')).toBe(JSON.stringify(payload, null, 1));
            if (process.platform !== 'win32') { expect(fs.statSync(file).mode & 0o777).toBe(0o600); }
            const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
            expect(stored).toEqual({ ...payload, global: { ...payload.global, accountSnapshots: next } });
            expect(Object.keys(stored.global).at(-1)).toBe('accountSnapshots');
        } finally { fs.closeSync(held); state.dispose(); }
    });

    it('preserves independent concurrent writers and later data while staging asynchronously', async () => {
        const file = fixture();
        const first = createFastDurableState(file);
        const second = createFastDurableState(file);
        const a = first.updateGlobalWithReceipt('left', 'L');
        const staged = first.flush();
        const b = first.updateGlobalWithReceipt('right', 'R');
        const c = second.updateGlobalWithReceipt('other', 'O');
        await staged;
        for (const receipt of await Promise.all([a, b, c])) { expect(receipt.committed).toBe(true); }
        const result = JSON.parse(fs.readFileSync(file, 'utf8'));
        expect(result.global).toMatchObject({ ...payload.global, left: 'L', right: 'R', other: 'O' });
        expect(result.workspaces).toEqual(payload.workspaces);
        first.dispose(); second.dispose();
    });

    it('fails closed on serialization and rename errors, keeps the old bytes, and retries cleanly', async () => {
        const file = fixture();
        const state = createFastDurableState(file, { maxRetryAttempts: 0 });
        const initial = fs.readFileSync(file);
        const cycle: Record<string, unknown> = {};
        cycle.self = cycle;
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect((await state.updateGlobalWithReceipt('bad', cycle)).committed).toBe(false);
        expect(state.hasPendingWrites()).toBe(true);
        const fail = vi.spyOn(fs.promises, 'rename').mockRejectedValueOnce(Object.assign(new Error('full'), { code: 'ENOSPC' }));
        expect(await state.updateGlobalWithReceipt('bad', 'valid')).toMatchObject({ committed: false, errorCode: 'ENOSPC' });
        fail.mockRestore();
        expect(fs.readFileSync(file).equals(initial)).toBe(true);
        expect(fs.readdirSync(join(file, '..'))).toEqual(['state-v1.json']);
        expect((await state.flush()).committed).toBe(true);
        expect(JSON.parse(fs.readFileSync(file, 'utf8')).global.bad).toBe('valid');
        state.dispose();
    });

    it('falls back for small files, and never overwrites an existing fallback target', async () => {
        const file = join(dirs.make(), 'tiny');
        const tmp = file + '.tmp';
        fs.writeFileSync(file, 'abc');
        const stat = fs.statSync(file);
        expect(await tryCloneFile(file, tmp, stat)).toBe(false);
        await stageStateFile(file, tmp, stat, 'xyz');
        await expect(stageStateFile(file, tmp, stat, '123')).rejects.toMatchObject({ code: 'EEXIST' });
        expect(fs.readFileSync(tmp, 'utf8')).toBe('xyz');
        expect(fs.readFileSync(file, 'utf8')).toBe('abc');
    });

    it.skipIf(process.platform === 'win32')('does not clone symlinks or propagate lax file permissions', async () => {
        const file = fixture();
        const tmp = file + '.tmp';
        fs.symlinkSync(file, file + '.link');
        expect(await tryCloneFile(file + '.link', tmp, fs.statSync(file))).toBe(false);
        fs.chmodSync(file, 0o644);
        await stageStateFile(file, tmp, fs.statSync(file), 'abc');
        expect(fs.statSync(tmp).mode & 0o777).toBe(0o600);
    });
});

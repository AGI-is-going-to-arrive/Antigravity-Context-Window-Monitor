import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const BLOCK = 4096;
const MIN_CLONE_BYTES = 512 * 1024;

/**
 * libuv's copyFile(FICLONE) can silently copy all bytes on macOS. The system
 * cp -c requests clonefile(2) on APFS. Only use a fresh, private sibling or
 * a fresh file in the scanner's private snapshot directory. No shell.
 */
export async function tryCloneFile(source: string, target: string, stat: fs.Stats): Promise<boolean> {
    if (process.platform !== 'darwin' || stat.size < MIN_CLONE_BYTES || !stat.isFile()) { return false; }
    try {
        const link = await fs.promises.lstat(source);
        if (!link.isFile() || link.dev !== stat.dev || link.ino !== stat.ino) { return false; }
        await run('/bin/cp', ['-cn', resolve(source), resolve(target)], { timeout: 5000, env: {} });
        return true;
    } catch {
        // The caller uses exclusive creation for the fallback. A partial file
        // from a failed clone must never be mistaken for a usable snapshot.
        return false;
    }
}

/** Modify the unpublished copy, never the live file. Offsets refer to UTF-8 bytes. */
export async function patchClone(file: fs.promises.FileHandle, next: Buffer): Promise<number> {
    const prior = await file.readFile();
    let bytes = 0;
    let start = -1;
    for (let pos = 0; pos <= next.length; pos += BLOCK) {
        const end = Math.min(pos + BLOCK, next.length);
        const equal = pos === next.length || (end <= prior.length && prior.compare(next, pos, end, pos, end) === 0);
        if (!equal && start < 0) { start = pos; }
        if (start < 0 || (!equal && end < next.length)) { continue; }
        const stop = equal ? pos : end;
        while (start < stop) {
            const { bytesWritten } = await file.write(next, start, stop - start, start);
            if (!bytesWritten) { throw new Error('Short write staging durable state'); }
            bytes += bytesWritten;
            start += bytesWritten;
        }
        start = -1;
    }
    if (next.length < prior.length) { await file.truncate(next.length); }
    return bytes;
}

export async function stageStateFile(source: string, target: string, stat: fs.Stats | undefined, data: string): Promise<void> {
    if (stat && (stat.mode & 0o7777) === 0o600 && stat.uid === process.getuid?.()
        && await tryCloneFile(source, target, stat)) {
        const fd = await fs.promises.open(target, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW);
        try {
            const clone = await fd.stat();
            if (!clone.isFile() || clone.nlink !== 1 || clone.ino === stat.ino || clone.uid !== stat.uid
                || clone.dev !== stat.dev || (clone.mode & 0o7777) !== 0o600 || clone.size !== stat.size) {
                throw new Error('Unexpected durable state staging file');
            }
            await patchClone(fd, Buffer.from(data, 'utf8'));
        } finally {
            await fd.close();
        }
        return;
    }
    await fs.promises.writeFile(target, data, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
}

import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { commitGeneration, digest, loadGeneration, repairGeneration, type Generation } from '../src/core/sharded-json-store';

vi.mock('node:fs', async importOriginal => {
    const io = await importOriginal<typeof import('node:fs')>();
    return { ...io, readFileSync: vi.fn(io.readFileSync) };
});

const fence = async () => {};
let root: string;
let head: Generation;
const replica = (stream: 'a' | 'b', generation: number) => join(root, 'receipts-' + stream, generation + '.json');

beforeEach(async () => {
    root = fs.mkdtempSync(join(tmpdir(), 'acm-history-'));
    let previous: Generation | null = null;
    for (let n = 1; n <= 3; n++) {
        previous = await commitGeneration(root, previous, { control: { n }, shards: {}, rollback: {} },
            digest('fixture'), {}, fence, () => {});
    }
    head = loadGeneration(root)!;
});

afterEach(() => {
    vi.clearAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
});

it('checks each healthy replica once during repair and heals either side of an older decision', async () => {
    const reads = vi.mocked(fs.readFileSync).mockClear();
    await repairGeneration(root, head, fence);
    for (const stream of ['a', 'b'] as const) {
        for (let n = 1; n <= 3; n++) {
            expect(reads.mock.calls.filter(([path]) => path === replica(stream, n))).toHaveLength(1);
        }
    }
    const first = fs.readFileSync(replica('b', 1));
    const second = fs.readFileSync(replica('a', 2));
    fs.writeFileSync(replica('a', 1), 'damaged');
    fs.unlinkSync(replica('b', 2));
    await repairGeneration(root, head, fence);
    expect(fs.readFileSync(replica('a', 1))).toEqual(first);
    expect(fs.readFileSync(replica('b', 2))).toEqual(second);
    expect(loadGeneration(root)?.receipt).toEqual(head.receipt);
});

it('does not repair earlier copies until the entire chain has been validated', async () => {
    fs.unlinkSync(replica('a', 1));
    const broken = { ...head.receipt, predecessor: digest('wrong predecessor') };
    broken.checksum = digest(JSON.stringify([broken.generation, broken.predecessor, broken.primary, broken.image]));
    for (const stream of ['a', 'b'] as const) { fs.writeFileSync(replica(stream, 3), JSON.stringify(broken)); }
    await expect(repairGeneration(root, head, fence)).rejects.toThrow('ESTORAGEUNAVAILABLE');
    expect(fs.existsSync(replica('a', 1))).toBe(false);
});

import { EventEmitter, getEventListeners } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { discoverHostLanguageServer } from '../src/discovery';
import { createTempDirTracker } from './helpers/factories';
import { rpcStreamFirstFrame } from '../src/rpc-client';

const transport = vi.hoisted(() => ({ send: vi.fn<(response: EventEmitter) => void>(), destroy: vi.fn() }));
vi.mock('http', async importOriginal => ({
    ...await importOriginal<typeof import('http')>(),
    request: (_options: unknown, handle: (res: EventEmitter) => void) => Object.assign(new EventEmitter(), {
        write() {}, destroy: transport.destroy,
        end() {
            const response = Object.assign(new EventEmitter(), { statusCode: 200 });
            handle(response);
            transport.send(response);
        },
    }),
}));

const dirs = createTempDirTracker();
const ls = { pid: 1, port: 12345, useTls: false, csrfToken: 'fixture' };
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); transport.destroy.mockClear(); dirs.cleanup(); });

it('reassembles a split Connect header and multibyte payload with bounded copying, returning only frame one', async () => {
    const payload = { text: '中文'.repeat(1024) };
    const data = Buffer.from(JSON.stringify(payload));
    const header = Buffer.alloc(5);
    header.writeUInt32BE(data.length, 1);
    const tail = Buffer.concat([data.subarray(-1), header, data]);
    transport.send.mockImplementationOnce(res => {
        for (const b of header) { res.emit('data', Buffer.from([b])); }
        for (let i = 0; i < data.length - 1; i += 29) {
            res.emit('data', data.subarray(i, Math.min(i + 29, data.length - 1)));
        }
        res.emit('data', tail);
    });
    const copy = vi.spyOn(Buffer, 'concat');
    const result = await rpcStreamFirstFrame(ls, 'Fixture');
    const copied = copy.mock.results.reduce((bytes, item) => bytes + (item.type === 'return' ? item.value.length : 0), 0);
    copy.mockRestore();
    expect(result).toEqual(payload);
    expect(copied).toBeLessThanOrEqual((header.length + data.length) * 3);
    expect(transport.destroy).toHaveBeenCalledOnce();
});

it('discards late chunks after the stream deadline and detaches its abort listener', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    let response!: EventEmitter;
    transport.send.mockImplementationOnce(res => { response = res; res.emit('data', Buffer.alloc(3)); });
    const pending = rpcStreamFirstFrame(ls, 'Fixture', {}, 1000, controller.signal);
    const result = expect(pending).rejects.toThrow('RPC stream timeout');
    await vi.advanceTimersByTimeAsync(1000);
    await result;
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
    response.emit('data', Buffer.alloc(2));
    controller.abort();
    expect(transport.destroy).toHaveBeenCalledOnce();
});

it('bounds discovery by elapsed time even when a partial response keeps the socket active', async () => {
    vi.useFakeTimers();
    let response!: EventEmitter;
    transport.send.mockImplementationOnce(res => { response = res; });
    const controller = new AbortController();
    const discovering = discoverHostLanguageServer('app', {
        daemonDir: dirs.make(), signal: controller.signal,
        env: { ANTIGRAVITY_LS_ADDRESS: 'http://127.0.0.1:12345', ANTIGRAVITY_CSRF_TOKEN: 'fixture' },
    });
    for (const chunk of ['{', ' ', ' ']) {
        response.emit('data', chunk);
        await vi.advanceTimersByTimeAsync(1000);
    }
    response.emit('data', '}');
    response.emit('end');
    expect(await discovering).toBeNull();
    expect(transport.destroy).toHaveBeenCalledOnce();
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
});

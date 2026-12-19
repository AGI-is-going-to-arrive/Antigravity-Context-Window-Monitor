import { expect, it, vi } from 'vitest';
import { createAgyUsageCliRunner } from '../src/core/agy-usage-cli';

const binary = {
    platform: 'linux' as const, explicitBinaryPath: '/fixture/agy', env: {},
    existsSync: () => true, isExecutableFile: () => true,
};

const usage = JSON.stringify({ status: 'SUCCESS', command: { name: 'usage', data: {
    groups: [{ name: 'Gemini Models', buckets: [{
        id: 'gemini-5h', name: 'Five Hour Limit Remaining', window: '5h', remaining_fraction: 0.8,
    }] }],
} } });

it('cancels a waiting caller without ending the shared CLI run or returning its late response', async () => {
    let launches = 0;
    let complete!: () => void;
    const runner = createAgyUsageCliRunner({
        ...binary, execFileImpl(_file, _args, _opts, cb) {
            launches++;
            complete = () => cb(null, usage, '');
        },
    });
    const first = runner.run({ trigger: 'manual' });
    const controller = new AbortController();
    const joined = runner.run({ signal: controller.signal });
    controller.abort();
    const early = await Promise.race([joined, new Promise<null>(resolve => setImmediate(() => resolve(null)))]);
    const stillRunning = runner.isRunning();
    complete();
    expect(await first).toMatchObject({ status: 'ok', ok: true });
    expect(early).toMatchObject({ status: 'aborted', ok: false, summary: null, cachedFromAtMs: null });
    expect(stillRunning).toBe(true);
    expect(launches).toBe(1);
    expect(runner.isRunning()).toBe(false);
});

it('keeps both cooldowns bounded and advancing across a backward wall clock correction', async () => {
    vi.useFakeTimers();
    try {
        let launches = 0;
        const runner = createAgyUsageCliRunner({
            ...binary, execFileImpl(_file, _args, _opts, cb) { launches++; cb(null, usage, ''); },
        });
        const start = Date.now();
        await runner.run({ trigger: 'manual' });
        vi.setSystemTime(start - 600_000);
        expect(runner.getStatus()).toMatchObject({ manualCooldownRemainingMs: 10_000, autoCooldownRemainingMs: 300_000 });
        await vi.advanceTimersByTimeAsync(9_000);
        expect(await runner.run({ trigger: 'manual' })).toMatchObject({ status: 'cooldown', cooldownRemainingMs: 1_000 });
        expect(await runner.run()).toMatchObject({ status: 'cooldown', cooldownRemainingMs: 291_000 });
        await vi.advanceTimersByTimeAsync(291_000);
        expect(runner.getStatus()).toMatchObject({ manualCooldownRemainingMs: 0, autoCooldownRemainingMs: 0 });
        expect((await runner.run()).status).toBe('ok');
        expect(launches).toBe(2);
    } finally {
        vi.useRealTimers();
    }
});

it('does not consume a manual cooldown when the caller has already cancelled', async () => {
    let attempts = 0;
    const runner = createAgyUsageCliRunner({
        ...binary, execFileImpl(_file, _args, _opts, cb) { attempts++; cb(null, '', ''); },
    });
    const manual = { trigger: 'manual' as const, nowMs: 1_000 };
    const controller = new AbortController();
    controller.abort();
    expect(await runner.run({ ...manual, signal: controller.signal })).toMatchObject({ status: 'aborted', summary: null });
    expect(attempts).toBe(0);
    expect(runner.getStatus(1_000)).toMatchObject({ inFlight: false, manualCooldownRemainingMs: 0 });
    expect((await runner.run(manual)).status).toBe('invalid_json');
    expect(attempts).toBe(1);
});

it('reports synchronous process launch errors without passing private diagnostics to the host', async () => {
    const runner = createAgyUsageCliRunner({
        ...binary, execFileImpl() { throw new Error('private fixture'); },
    });
    const result = await runner.run();
    expect(result).toMatchObject({ ok: false, status: 'spawn_error', summary: null });
    expect(result.errorMessage).not.toContain('private fixture');
    expect(runner.isRunning()).toBe(false);
});

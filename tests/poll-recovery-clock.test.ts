import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { createSidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { CliUsageScanner } from '../src/cli-usage-scanner';
import { CascadeStatus } from '../src/constants';
import * as rpc from '../src/rpc-client';
import { refreshWorkflowImageUsage, resetImageWorkflowCache } from '../src/tracker';
import { createTempDirTracker } from './helpers/factories';
import { makeMockLS, makeTrajectory, makeUsage } from './helpers/host-sync';

const dirs = createTempDirTracker();
afterEach(() => { vi.restoreAllMocks(); resetImageWorkflowCache(); dirs.cleanup(); });

it('rescans CLI usage on both the background and render paths when the wall clock rolls back', async () => {
    const dir = dirs.make();
    const scanner = new CliUsageScanner();
    const read = vi.spyOn(scanner, 'scanAsync').mockResolvedValue(scanner.scan({ cliRootDir: dir, disableSqlite: true }));
    let now = Date.now();
    const app = createSidecarRuntimeProvider({
        statePath: join(dir, 'state-v1.json'), autoStart: false, enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: { homedir: () => dir, discoverLS: async () => null, now: () => now, cliUsageScanner: scanner },
    });
    try {
        await app.pollNow(true);
        await app.pollNow(true);
        expect(read).toHaveBeenCalledTimes(1);
        now -= 1_000;
        await app.pollNow(true);
        expect(read).toHaveBeenCalledTimes(2);
        now -= 1_000;
        await app.renderHtml({ viewMode: 'aux', pathname: '/', isSidecarEnv: true, version: '2.0.2' });
        expect(read).toHaveBeenCalledTimes(3);
    } finally { await app.dispose(); }
});

it('invalidates idle child image observations on a backwards clock step', async () => {
    const fetch = vi.spyOn(rpc, 'rpcCall').mockResolvedValue({ status: CascadeStatus.IDLE, trajectory: { steps: [] } });
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    const ls = makeMockLS();
    const usage = makeUsage(makeTrajectory());
    usage.imageWorkflow = { directStepCount: 0, directModels: [], linkedCascadeIds: ['child'] };
    await refreshWorkflowImageUsage(ls, usage);
    await refreshWorkflowImageUsage(ls, usage);
    expect(fetch).toHaveBeenCalledOnce();
    clock.mockReturnValue(now - 1);
    await refreshWorkflowImageUsage(ls, usage);
    expect(fetch).toHaveBeenCalledTimes(2);
});

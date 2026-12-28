import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import * as updater from '../src/app/plugin-updater';
import * as backend from '../src/backend-connection';
import { createSidecarRuntimeProvider, type SidecarRuntimeProvider } from '../src/app/sidecar-runtime';
import { activate, checkIdeReleaseUpdates, deactivate, flushDurableState, getSharedAppSettings,
    syncFromDurableStateIfChanged } from '../src/extension';
import { InMemoryStateBucket } from './helpers/factories';

it('shares only matching API validators across IDE → Atom → App → API → IDE checks', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acm-update-cache-'));
    const statePath = join(dir, 'state.json');
    const workspace = vscode.workspace as unknown as Record<string, unknown>;
    const onChange = workspace.onDidChangeWorkspaceFolders;
    const seen: Array<string | null | undefined> = [];
    const realCheck = updater.checkForUpdates;
    let app: SidecarRuntimeProvider | undefined;
    let phase = 0;
    const transport: updater.HttpsRequestTransport = async url => {
        if (url.href === updater.GITHUB_RELEASES_ATOM_URL) {
            const href = 'https://github.com/' + updater.APPROVED_GITHUB_REPO_SLUG + '/releases/tag/v2.2.0';
            return { statusCode: 200, headers: {}, body: Buffer.from(`<feed><entry><link href="${href}"/></entry></feed>`) };
        }
        if (phase === 1) { return { statusCode: 429, headers: {}, body: Buffer.alloc(0) }; }
        if (phase === 2 || phase === 4) { return { statusCode: 304, headers: {}, body: Buffer.alloc(0) }; }
        const tag = phase === 0 ? 'v2.1.0' : 'v2.3.0';
        return { statusCode: 200, headers: { etag: tag }, body: Buffer.from(JSON.stringify({ tag_name: tag })) };
    };
    const check = vi.spyOn(updater, 'checkForUpdates').mockImplementation(options => {
        seen.push(options.etag);
        return realCheck({ ...options, transport, throttleMs: 0 });
    });
    try {
        vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', statePath);
        vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValue(null);
        workspace.onDidChangeWorkspaceFolders = () => ({ dispose() {} });
        activate({ subscriptions: [], globalState: new InMemoryStateBucket(), workspaceState: new InMemoryStateBucket(),
            extension: { packageJSON: { version: '2.0.7' } } } as unknown as vscode.ExtensionContext);
        await checkIdeReleaseUpdates(true);
        expect(getSharedAppSettings().lastUpdateCheck?.etag).toBe('v2.1.0');
        phase = 1;
        await checkIdeReleaseUpdates(true);
        expect(getSharedAppSettings().lastUpdateCheck).toMatchObject({ latestVersion: '2.2.0', etag: null });
        expect((await flushDurableState()).committed).toBe(true);

        app = createSidecarRuntimeProvider({
            statePath, version: '2.0.7', autoStart: false, disableCliScan: true, enableAutoUpdateCheck: false,
            deps: { checkForUpdates: check },
        });
        expect(app.getDurableState().getAppSettings().lastUpdateCheck?.latestVersion).toBe('2.2.0');
        phase = 2;
        const unexpected = await app.handleAction({ command: 'checkForUpdates', force: false });
        expect(unexpected.ok).toBe(false);
        phase = 3;
        const fresh = await app.handleAction({ command: 'checkForUpdates', force: true });
        expect(fresh.result).toMatchObject({ latestVersion: '2.3.0' });
        expect((await app.getDurableState().flush()).committed).toBe(true);

        syncFromDurableStateIfChanged(false);
        expect(getSharedAppSettings().lastUpdateCheck?.etag).toBe('v2.3.0');
        phase = 4;
        const cached = await checkIdeReleaseUpdates(false);
        expect(cached).toMatchObject({ status: 'not_modified', latestVersion: '2.3.0' });
        expect(seen).toEqual([null, null, null, null, 'v2.3.0']);
    } finally {
        await app?.dispose();
        await deactivate();
        if (onChange === undefined) { delete workspace.onDidChangeWorkspaceFolders; }
        else { workspace.onDidChangeWorkspaceFolders = onChange; }
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        rmSync(dir, { recursive: true, force: true });
    }
});

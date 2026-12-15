import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { createSidecarRuntimeProvider } from '../../src/app/sidecar-runtime';
import { startStandaloneServer } from '../../src/app/sidecar-server';
import type { CdpStatus } from '../../src/app/sidecar-types';
import { createTempDirTracker, makeUserStatusInfo } from '../helpers/factories';
import { makeMockLS, makeTrajectory, makeUsage } from '../helpers/host-sync';

const temp = createTempDirTracker();
afterEach(() => { vi.unstubAllEnvs(); temp.cleanup(); });

it('isolates standalone identity, exports and cached HTML across two pairings with the same window hint', async () => {
    const home = temp.make('acm-private-home-');
    for (const key of ['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA']) { vi.stubEnv(key, home); }
    vi.stubEnv('ANTIGRAVITY_CONVERSATION_ID', '');
    const statePath = join(home, 'private-owner-903', 'state-v1.json');
    const userInfo = makeUserStatusInfo({ name: 'Private Owner 903', email: 'q@private-account-903.test' });
    const workspace = 'file:///workspace/private-project-903';
    const session = { ...makeTrajectory('active'), summary: 'Private discussion 903',
        gitRootUri: workspace, workspaceUris: [workspace], repositoryName: 'private-project-903' };
    const disabled: CdpStatus = { state: 'disabled', composerEnabled: false, topBarEnabled: false,
        platformGuide: { platform: 'linux', command: '', en: '', zh: '' } };
    // Only external inputs are synthetic. Authentication, rendering, masking and exports are production code.
    const provider = createSidecarRuntimeProvider({
        dataDir: home, statePath, autoStart: false, disableCliScan: true,
        enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: {
            homedir: () => home, discoverLS: async () => makeMockLS(),
            fetchFullUserStatus: async () => ({ ok: true, configs: [], userInfo }),
            getAllTrajectories: async () => [session], getContextUsage: async () => makeUsage(session),
            refreshWorkflowImageUsage: async (_, usage) => usage, fetchTrajectoryGeneratorMetadata: async () => [],
            fetchTrajectorySteps: async () => ({ steps: [], hasGaps: false }), processActivity: async () => false,
            fetchGM: async () => null, fetchOrchestratorSettings: async () => null,
            fetchAvailableModels: async () => null, fetchUserQuotaSummary: async () => null,
            createCdpOverlayManager: () => ({ getStatus: () => disabled, updatePayload: async () => disabled,
                setToggles: async () => disabled, dispose: async () => {} }),
        },
    });
    const server = await startStandaloneServer(provider);
    try {
        await provider.pollNow(true);
        const origin = server.url;
        const request = (route: string, token = '', body?: Record<string, unknown>, etag?: string) =>
            fetch(origin + route, {
                method: body ? 'POST' : 'GET', redirect: 'error',
                headers: { Origin: origin, ...(token ? { 'X-Monitor-Session': token } : {}),
                    ...(body ? { 'Content-Type': 'application/json' } : {}), ...(etag ? { 'If-None-Match': etag } : {}) },
                body: body && JSON.stringify(body),
            });
        const masked = (text: string) => {
            expect(text.match(/private-(?:owner|account|project)-903|Private (?:Owner|discussion) 903/i)).toBeNull();
        };
        const pair = async (code: string) => {
            const response = await request('/api/auth/pair', '', { pairingCode: code, windowHint: 'same-window' });
            expect(response.status).toBe(200);
            const { sessionToken, boundWindowId } = await response.json() as { sessionToken: string; boundWindowId: string };
            expect(boundWindowId).toBe('same-window');
            return sessionToken;
        };
        const first = await pair(server.bootstrapPairing!.code);
        const second = await pair(server.mintLaunchNonce().nonce);
        const action = async (token: string, command: string, fields = {}) => {
            const response = await request('/api/action', token, { command, ...fields });
            expect(response.status, command).toBe(200);
            const text = await response.text();
            expect(JSON.parse(text).ok, command).toBe(true);
            return text;
        };
        const snapshot = async (token: string, privacyMasked: boolean, etag?: string) => {
            const response = await request('/api/snapshot?includeHtml=1', token, undefined, etag);
            expect(response.status).toBe(200);
            const text = await response.text();
            const payload = JSON.parse(text);
            expect(payload.snapshot.privacyMasked).toBe(privacyMasked);
            expect(payload.snapshot.displayPolicy).toBe('strict');
            expect(payload.html.includes('data-acm-host-bridge')).toBe(true);
            if (privacyMasked) { masked(text); }
            else { expect(payload.snapshot.data.userInfo.email).toBe(userInfo.email); }
            const next = response.headers.get('etag');
            expect(next).toBeTruthy();
            expect(next).not.toBe(etag);
            return next!;
        };

        const initial = await snapshot(first, true);
        await action(first, 'setPrivacyMask', { masked: false });
        const revealed = await snapshot(first, false, initial);
        expect(JSON.parse(await action(first, 'copyStatePath')).text).toBe(statePath);
        await snapshot(second, true, revealed);
        for (const route of ['/', '/full']) {
            const response = await request(route, second);
            expect(response.status).toBe(200);
            const html = await response.text();
            expect(html.includes('data-acm-host-bridge')).toBe(true);
            masked(html);
        }
        for (const command of ['copyStatePath', 'previewHandoffV2', 'exportSettingsBackup', 'exportRedactedDiagnostics']) {
            masked(await action(second, command));
        }
        const local = await request('/api/action', second, { command: 'setPrivacyMask', masked: true, displayPolicy: 'local' });
        expect(local.status).toBe(403);
        await action(first, 'setPrivacyMask', { masked: true });
        await snapshot(first, true, revealed);
        masked(await action(first, 'copyStatePath'));
    } finally {
        await server.close();
    }
});

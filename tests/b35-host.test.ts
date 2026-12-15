import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { serializeBoundedOverlayEnvelope } from '../src/app/cdp-injector';
import { createSidecarRuntimeProvider, type SidecarRuntimeDeps } from '../src/app/sidecar-runtime';
import { actionSubject, getIdeV118HostHooks, inPanelScope, projectionWindowId, type CdpStatus } from '../src/app/sidecar-types';
import * as backend from '../src/backend-connection';
import { DurableState } from '../src/durable-state';
import { activate, deactivate, flushDurableState, getPublishedMonitorObservation } from '../src/extension';
import { getIdePanelHostBridge, registerIdePanelHostBridge } from '../src/ide-panel-types';
import { selectOverlayQuota } from '../src/client/browser/cdp-overlay-types';
import type { ModelConfig, UserQuotaSummary, UserStatusInfo } from '../src/models';
import * as rpc from '../src/rpc-client';
import { StatusBarManager } from '../src/statusbar';
import * as tracker from '../src/tracker';
import { buildAccountStatusPanel, type AccountSnapshot } from '../src/webview-account-popover';
import * as panel from '../src/webview-panel';

let dir: string;
const model = 'MODEL_PLACEHOLDER_M535';
const userInfo: UserStatusInfo = {
    name: 'Test', email: 'host@example.invalid', planName: 'Pro', teamsTier: '', userTierName: 'Pro', userTierId: '',
    defaultModelLabel: '', availableCredits: [], userTierDescription: '', upgradeSubscriptionText: '', modelSortOrder: [],
    planLimits: { maxNumChatInputTokens: null, maxNumPremiumChatMessages: null, maxCustomChatInstructionCharacters: null,
        maxNumPinnedContextItems: null, maxLocalIndexSize: null, monthlyFlexCreditPurchaseAmount: null },
    teamConfig: { allowMcpServers: false, allowAutoRunCommands: false, allowBrowserExperimentalFeatures: false },
    canBuyMoreCredits: false, browserEnabled: false, cascadeWebSearchEnabled: false, knowledgeBaseEnabled: false,
    canGenerateCommitMessages: false, cascadeCanAutoRunCommands: false, canAllowCascadeInBackground: false,
    hasAutocompleteFastMode: false, allowStickyPremiumModels: false, allowPremiumCommandModels: false,
    hasTabToJump: false, canCustomizeAppIcon: false,
};
const ls = { pid: 42, port: 12345, csrfToken: 'fixture', useTls: false };
const time = '2026-12-12T00:00:00Z';
const conversation: tracker.TrajectorySummary = {
    cascadeId: 'host-test', trajectoryId: 'trajectory', summary: 'Test', stepCount: 3, status: 'CASCADE_RUN_STATUS_IDLE',
    lastModifiedTime: time, createdTime: time, lastUserInputTime: time, lastUserInputStepIndex: 0,
    requestedModel: model, generatorModel: model, workspaceUris: ['file:///host-fixture'], repositoryName: '', gitOriginUrl: '', gitRootUri: '', branchName: '',
};
const usage: tracker.ContextUsage = {
    ...conversation, title: 'Test', model, modelDisplayName: 'Gemini 4 Neon', contextUsed: 2000, contextLimit: 200000,
    usagePercent: 1, totalOutputTokens: 42, totalToolCallOutputTokens: 0, isEstimated: false, lastModelUsage: null,
    estimatedDeltaSinceCheckpoint: 0, imageGenStepCount: 0, compressionDetected: false, checkpointCompressionDrop: 0,
    checkpointModel: '', hasGaps: false,
};
const reset = '2099-01-01T01:00:00Z';
const subject = { verifiedPrincipalId: 'fixture', sessionId: 'panel', boundWindowId: 'window' };
function config(model: string, remainingFraction: number, resetTime = reset): ModelConfig {
    return { model, label: model, supportsImages: false, supportedMimeTypes: [], mimeTypeCount: 0,
        allowedTiers: [], isRecommended: false, quotaInfo: { remainingFraction, resetTime } };
}
const configs = [1, NaN, 0.351, 0.35, 0.151, 0.15, 0].map((fraction, i) =>
    config('fixture-' + i, fraction, reset.replace('01:00', '0' + (i + 1) + ':00')));

function checkPools(accounts: AccountSnapshot[]) {
    const pools = accounts[0].resetPools;
    expect(pools.map(pool => pool.hasUsage)).toEqual([false, false, true, true, true, true, true]);
    expect(pools.map(pool => pool.remainingPercent)).toEqual([100, undefined, expect.closeTo(35.1, 10), 35, expect.closeTo(15.1, 10), 15, 0]);
    const html = buildAccountStatusPanel(accounts, {}, { privacyMasked: true, quotaDirectionMode: 'used' });
    expect(html).not.toContain(userInfo.email);
    expect(html).toContain('width:64.9%;background:var(--ed-short)');
    expect(html).toContain('width:84.9%;background:var(--ed-warn)');
    expect(html).toContain('class="acct-quota-pct">64.9%</span>');
    expect(html).toContain('class="acct-quota-pct is-warn">84.9%</span>');
    expect([...html.matchAll(/class="acct-quota-pct([^"]*)"/g)].map(m => m[1].trim())).toEqual([
        '', 'is-unknown', '', 'is-warn', 'is-warn', 'is-danger', 'is-danger',
    ]);
}

function app(models: ModelConfig[], summary: UserQuotaSummary | null = null, deps: Partial<SidecarRuntimeDeps> = {}) {
    const status: CdpStatus = { state: 'disabled', composerEnabled: false, topBarEnabled: false,
        platformGuide: { platform: 'linux', command: '', en: '', zh: '' } };
    return createSidecarRuntimeProvider({
        dataDir: dir, statePath: join(dir, 'state.json'), autoStart: false, disableCliScan: true,
        enableAutoUpdateCheck: false, enableAgyUsageAutoFallback: false,
        deps: {
            homedir: () => dir, now: () => Date.parse(time), discoverLS: async () => ls,
            fetchFullUserStatus: async () => ({ configs: models, userInfo, ok: true }),
            getAllTrajectories: async () => [conversation], getContextUsage: async () => usage,
            refreshWorkflowImageUsage: async (_, u) => u, fetchTrajectoryGeneratorMetadata: async () => [],
            fetchTrajectorySteps: async () => ({ ok: true, steps: [], hasGaps: false }),
            fetchOrchestratorSettings: async () => null, fetchAvailableModels: async () => null,
            fetchUserQuotaSummary: async () => summary, processActivity: async () => false, fetchGM: async () => null,
            createCdpOverlayManager: () => ({
                getStatus: () => status, updatePayload: async () => status, setToggles: async () => status,
                dispose: async () => {},
            }),
            ...deps,
        },
    });
}

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'acm-host-'));
    vi.stubEnv('HOME', dir);
    vi.stubEnv('USERPROFILE', dir);
    vi.stubEnv('ANTIGRAVITY_CLI_DATA_DIR', dir);
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
});

describe('B35 host projections', () => {
    it.each([['auto', 'zh'], ['both', 'en']] as const)('persists topbar language from %s to %s across App surfaces', async (previous, lang) => {
        const runtime = app([]);
        try {
            expect(await runtime.handleAction({ command: 'setAppSetting', key: 'languagePreference', value: previous })).toMatchObject({ ok: true });
            expect(await runtime.handleAction({ command: 'switchLanguage', lang })).toMatchObject({
                ok: true, reload: true, result: { language: lang, committed: true },
            });
            expect(runtime.getAppSettings().languagePreference).toBe(lang);
            expect(runtime.buildOverlayPayload().language).toBe(lang);
        } finally { await runtime.dispose(); }
        const restored = app([]);
        try {
            expect(restored.getAppSettings().languagePreference).toBe(lang);
            expect(restored.buildOverlayPayload().language).toBe(lang);
            for (const viewMode of ['aux', 'sidebar'] as const) {
                const html = await restored.renderHtml({ viewMode, pathname: viewMode === 'aux' ? '/' : '/full', isSidecarEnv: true, version: '2.0.0' });
                expect(html).toContain(`data-lang="${lang}" data-lang-pref="${lang}"`);
            }
        } finally { await restored.dispose(); }
    });

    it('keeps the topbar language and save failure contract on an invalid or uncommitted switch', async () => {
        const runtime = app([]);
        try {
            await runtime.handleAction({ command: 'setAppSetting', key: 'languagePreference', value: 'both' });
            expect(await runtime.handleAction({ command: 'switchLanguage', lang: 'auto' })).toMatchObject({ ok: false, statusCode: 400 });
            const state = runtime.getDurableState();
            vi.spyOn(state, 'flush').mockResolvedValueOnce({ ...state.getCommitStatus(), committed: false, status: 'failed' });
            expect(await runtime.handleAction({ command: 'switchLanguage', lang: 'en' })).toMatchObject({
                ok: false, statusCode: 503, messages: [{ command: 'configSaveFailed', key: 'displayLanguage' }],
            });
            expect(runtime.getAppSettings().languagePreference).toBe('both');
            expect(runtime.buildOverlayPayload().language).toBe('both');
        } finally { await runtime.dispose(); }
    });

    it.each([false, true])('does not borrow picker quota for a weekly-only group (explicit missing 5h: %s)', async missing => {
        const weekly = { window: 'weekly', bucketId: 'weekly', displayName: 'weekly', remainingFraction: .68,
            resetTime: reset, resetAt: Date.parse(reset) };
        const fiveHour = missing ? { ...weekly, window: '5h', bucketId: '5h', remainingFraction: null,
            resetTime: null, resetAt: null } : undefined;
        const runtime = app([config(model, .351)], { groups: [{
            pool: 'gemini', displayName: 'Gemini', weekly, fiveHour, buckets: fiveHour ? [weekly, fiveHour] : [weekly],
        }] });
        try {
            await runtime.pollNow();
            const p = runtime.buildOverlayPayload();
            expect(p.sessionQuota5hPct).toBeNull();
            expect(p.sessionQuota5hReset).toBeUndefined();
            expect(p.quotaPools[0].resetAtIso).toBeUndefined();
            expect(p.primaryCompactWindow).toBeUndefined();
            expect(selectOverlayQuota(p, '5h').rem).toBeNull();
            expect(selectOverlayQuota(p, 'tightest')).toMatchObject({ rem: 68, win: '7d' });
            expect(serializeBoundedOverlayEnvelope(p, 700)).toMatchObject({
                quotaPrimaryPct: null, quotaUsedPct: 32, tightestWin: '7d',
            });
        } finally { await runtime.dispose(); }
    });

    it('keeps unidentified picker and quota responses away from a named account until verification', async () => {
        let verified = true, remaining = .85;
        const list = vi.fn(async () => [conversation]);
        const runtime = app([], null, {
            getAllTrajectories: list,
            fetchFullUserStatus: async () => ({ ok: true, userInfo: verified ? userInfo : null, configs: [config(model, remaining)] }),
            fetchUserQuotaSummary: async () => ({ groups: [{ pool: 'gemini', displayName: 'Gemini', buckets: [],
                weekly: { bucketId: 'wk', displayName: 'week', window: 'weekly', remainingFraction: remaining, resetAt: null, resetTime: null },
            }] }),
        });
        try {
            await runtime.pollNow();
            const before = runtime.getQuotaCapEstimator().serialize();
            remaining = .09;
            verified = false;
            await runtime.pollNow();
            const snapshot = await runtime.getSnapshot({ subject });
            expect(snapshot.data).toMatchObject({ modelConfigs: [], quotaSummary: null });
            expect(snapshot.isStale).toBe(true);
            expect(runtime.buildOverlayPayload()).toMatchObject({ quotaPools: [], tightestQuotaPct: null });
            expect(runtime.getQuotaCapEstimator().serialize()).toEqual(before);
            expect(list).toHaveBeenCalledTimes(1);
            remaining = .72;
            verified = true;
            await runtime.pollNow();
            expect(runtime.buildOverlayPayload()).toMatchObject({ sessionQuota5hPct: null, sessionQuotaWeeklyPct: 72 });
            expect(runtime.getState().modelConfigs[0]?.quotaInfo?.remainingFraction).toBe(.72);
        } finally { await runtime.dispose(); }
    });

    it('excludes an expired short window without treating a missing weekly reset as expired', async () => {
        const old = '2026-12-11T23:59:59Z';
        const fiveHour = { window: '5h', bucketId: 'short', displayName: 'Short', remainingFraction: 0, resetTime: old, resetAt: Date.parse(old) };
        const weekly = { window: 'weekly', bucketId: 'week', displayName: 'Week', remainingFraction: .68, resetTime: null, resetAt: null };
        const runtime = app([config(model, .01)], { groups: [{
            pool: 'gemini', displayName: 'Gemini', fiveHour, weekly, buckets: [fiveHour, weekly],
        }] });
        try {
            await runtime.pollNow();
            expect(runtime.buildOverlayPayload()).toMatchObject({
                sessionQuota5hPct: null, sessionQuotaWeeklyPct: 68, tightestQuotaWindowTag: '7d', tightestQuotaPct: 68,
            });
            expect(runtime.getState().quotaSummary?.groups[0].fiveHour).toEqual(fiveHour);
        } finally { await runtime.dispose(); }
    });

    it('retires both windows immediately on an account switch and fences late pin reads through failure and recovery', async () => {
        const second = { ...userInfo, email: 'other@example.invalid' };
        let owner = userInfo;
        const list = vi.fn(async () => [conversation]);
        const read = vi.fn(async () => ({ ...usage, contextUsed: owner === userInfo ? 2000 : 5300,
            compressionDetected: owner === userInfo, checkpointCompressionDrop: owner === userInfo ? 5000 : 0 }));
        const runtime = app([], null, {
            fetchFullUserStatus: async () => ({ ok: true, userInfo: owner, configs: [config(model, owner === userInfo ? .85 : .09)] }),
            getAllTrajectories: list, getContextUsage: read,
        });
        const windows = [subject, { ...subject, boundWindowId: 'default' }];
        const checkWaiting = async () => {
            for (const who of windows) {
                const snapshot = await runtime.getSnapshot({ subject: who, privacyMasked: true });
                expect(snapshot).toMatchObject({ activeConversationId: null, recoveryBrief: null, promptCacheTtl: null,
                    data: { usage: null, modelConfigs: [{ quotaInfo: { remainingFraction: .09 } }] } });
                expect(snapshot.conversations).toEqual([]);
                expect(JSON.stringify(snapshot.data)).not.toMatch(/host@example|other@example|host-test/);
            }
            expect(runtime.buildOverlayPayload()).toMatchObject({
                subjectCascadeId: null, isIncomplete: true, primaryPct: null, compactionCount: 0, estCostUsd: null,
            });
        };
        try {
            await runtime.pollNow();
            expect(runtime.getState().recoveryBrief?.dropTokens).toBe(5000);
            for (const who of windows) {
                expect((await runtime.getSnapshot({ subject: who })).data).toMatchObject({ usage: { contextUsed: 2000 } });
            }
            let releaseOld!: (value: tracker.ContextUsage) => void;
            read.mockImplementationOnce(() => new Promise(resolve => { releaseOld = resolve; }));
            const old = runtime.handleAction({ command: 'pinConversation', conversationId: conversation.cascadeId });
            await vi.waitFor(() => expect(releaseOld).toBeDefined());
            owner = second;
            let fail!: () => void;
            list.mockImplementationOnce(() => new Promise((_, reject) => { fail = () => reject(new Error('timeout')); }));
            list.mockRejectedValueOnce(new Error('offline'));
            const poll = runtime.pollNow();
            await vi.waitFor(() => expect(fail).toBeDefined());
            await checkWaiting();
            fail();
            await poll;
            await checkWaiting();
            expect(runtime.getState().pinnedConversationId).toBe(conversation.cascadeId);
            list.mockResolvedValueOnce([]);
            await runtime.pollNow();
            await checkWaiting();
            await runtime.pollNow();
            releaseOld({ ...usage, compressionDetected: true });
            expect((await old).result).toMatchObject({ superseded: true });
            expect(runtime.getState().pinnedConversationId).toBe(conversation.cascadeId);
            for (const who of windows) {
                expect((await runtime.getSnapshot({ subject: who })).data).toMatchObject({ usage: { contextUsed: 5300 } });
            }
            expect(runtime.buildOverlayPayload()).toMatchObject({ contextUsedTokens: 5300, sessionQuota5hPct: 9, compactionCount: 0 });
            expect(runtime.getState().recoveryBrief).toBeNull();
            expect(list).toHaveBeenCalledTimes(5);
        } finally { await runtime.dispose(); }
    });

    it('does not replay the other SDK window’s stored sample or lock as a live reading after a switch', async () => {
        let next = false;
        const runtime = app([], null, {
            fetchFullUserStatus: async () => ({
                ok: true, userInfo: next ? { ...userInfo, email: 'new@example.invalid' } : userInfo,
                configs: [config(model, next ? .09 : .85)],
            }),
            getAllTrajectories: async () => next ? [] : [conversation],
            getContextUsage: async () => ({ ...usage }),
        });
        const windows = ['a', 'b'].map(boundWindowId => {
            const sdk = { authScope: 'sdk', subject: inPanelScope({ ...subject, boundWindowId }, 'sdk') };
            const windowId = projectionWindowId(sdk.subject);
            const send = (command: string, args: object) => runtime.handleAction({ command, windowId, [actionSubject]: sdk, ...args });
            return { send, snapshot: () => runtime.getSnapshot(sdk) };
        });
        try {
            for (const window of windows) {
                expect((await window.send('registerWorkspaces', { workspaceUris: conversation.workspaceUris })).ok).toBe(true);
                expect((await window.send('syncHostFocus', { conversationId: conversation.cascadeId, focusRevision: 1 })).ok).toBe(true);
                await runtime.pollNow();
                expect((await window.send('setLockToMainAgent', { locked: true })).ok).toBe(true);
                expect((await window.snapshot()).data).toMatchObject({ usage: { contextUsed: 2000 } });
            }
            next = true;
            await runtime.pollNow();
            for (const window of windows) {
                const snapshot = await window.snapshot();
                expect(snapshot).toMatchObject({ activeConversationId: null, lockToMainAgent: true, data: { usage: null } });
            }
            expect(runtime.buildOverlayPayload()).toMatchObject({ subjectCascadeId: null, primaryPct: null, rootCascadeId: null });
        } finally { await runtime.dispose(); }
    });
    it('leaves missing legacy percentages unknown, regardless of recorded usage', async () => {
        const legacy = {
            email: userInfo.email, name: '', planName: '', tierName: '', isActive: false, lastSeen: time,
            earliestResetTime: reset, allResetTimes: [reset],
            resetPools: [false, true].map(hasUsage => ({ hasUsage, resetTime: reset, modelLabels: [], modelIds: [] })),
        };
        await new DurableState(join(dir, 'state.json')).globalBucket().update('accountSnapshots', [legacy]);
        const runtime = app([]);
        try {
            const snapshot = await runtime.getSnapshot({ subject, includeTabs: true });
            const html = String(snapshot.tabs?.accountPopover);
            expect(html.match(/acct-quota-pct is-unknown/g)).toHaveLength(2);
            expect(html).not.toContain('class="acct-quota-fill"');
        } finally { await runtime.dispose(); }
    });

    it('preserves full, unknown, fractional and empty readings in the App account popover', async () => {
        const runtime = app(configs);
        try {
            await runtime.pollNow(true);
            const snapshot = await runtime.getSnapshot({ subject, includeTabs: true });
            const data = snapshot.data as { accountSnapshots: AccountSnapshot[] };
            checkPools(data.accountSnapshots);
            const pools = runtime.buildOverlayPayload().quotaPools;
            expect(configs.map(c => pools.find(p => p.modelChips.includes(c.label))?.health)).toEqual([
                'good', 'unknown', 'good', 'warn', 'warn', 'danger', 'danger',
            ]);
            expect(snapshot.tabs?.accountPopover).toContain('width:35.1%;background:var(--ed-short)');
            expect(snapshot.tabs?.accountPopover).toContain('class="acct-quota-pct">35.1%</span>');
            expect(snapshot.tabs?.accountPopover).toContain('class="acct-quota-pct is-warn">15.1%</span>');
        } finally { await runtime.dispose(); }
    });

    it('only forwards disabled hover and keeps the chosen window separate from the tightest in compact mode', async () => {
        const bucket = (window: string, remainingFraction: number) => ({
            window, bucketId: window, displayName: window, remainingFraction, resetTime: reset, resetAt: Date.parse(reset),
        });
        const fiveHour = bucket('5h', .84), weekly = bucket('weekly', .37);
        const runtime = app([config(model, .84)],
            { groups: [{ pool: 'gemini', displayName: 'Gemini', fiveHour, weekly, buckets: [fiveHour, weekly] }] });
        try {
            await runtime.pollNow(true);
            expect(runtime.buildOverlayPayload()).not.toHaveProperty('showPanelHoverTooltips');
            const set = async (key: string, value: boolean | string) =>
                expect((await runtime.handleAction({ command: 'setAppSetting', key, value })).ok).toBe(true);
            await set('showPanelHoverTooltips', false);
            const full = runtime.buildOverlayPayload();
            expect(full).toMatchObject({ showPanelHoverTooltips: false, quotaWindowMode: '5h', quotaDirectionMode: 'remaining',
                sessionQuota5hPct: 84, sessionQuotaWeeklyPct: 37, tightestQuotaPct: 37, tightestQuotaWindowTag: '7d' });
            const compact = serializeBoundedOverlayEnvelope(full, 700);
            expect(compact).toMatchObject({ noHover: true, quotaMode: '5h', quotaPrimaryPct: 84, tightestWin: '7d', quotaUsedPct: 63 });
            expect(Buffer.byteLength(JSON.stringify(compact))).toBeLessThanOrEqual(640);
            await set('quotaWindowMode', '7d');
            await set('quotaDirectionMode', 'used');
            await set('showPanelHoverTooltips', true);
            const weeklyUsed = runtime.buildOverlayPayload();
            expect(weeklyUsed).not.toHaveProperty('showPanelHoverTooltips');
            expect(serializeBoundedOverlayEnvelope(weeklyUsed, 700)).toMatchObject({
                quotaMode: '7d', quotaDir: 'used', quotaPrimaryPct: 63, tightestWin: '7d', quotaUsedPct: 63,
            });
            await set('quotaWindowMode', 'tightest');
            expect(serializeBoundedOverlayEnvelope(runtime.buildOverlayPayload(), 700)).toMatchObject({
                quotaDir: 'used', quotaPrimaryPct: 63, tightestWin: '7d', quotaUsedPct: 63,
            });
            expect(runtime.getCdpStatus().state).toBe('disabled');
        } finally { await runtime.dispose(); }
    });

    it.each(['empty list', 'account switch'])('preserves IDE history, lock and pin across an %s', async scenario => {
        const file = join(dir, 'state.json');
        vi.stubEnv('ANTIGRAVITY_CONTEXT_MONITOR_STATE_PATH', file);
        await new DurableState(file).globalBucket().update('legacyMigrationDone', true);
        const { workspaceFolders, onDidChangeWorkspaceFolders } = vscode.workspace;
        Object.assign(vscode.workspace, { onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
            workspaceFolders: [{ uri: { toString: () => conversation.workspaceUris[0] } }] });
        const discover = vi.spyOn(backend, 'discoverPreferredBackend').mockResolvedValue(ls);
        vi.spyOn(panel, 'isMonitorPanelVisible').mockReturnValue(true);
        const publish = vi.spyOn(panel, 'updateMonitorPanel').mockImplementation(() => {});
        vi.spyOn(rpc, 'rpcCall').mockResolvedValue({});
        vi.spyOn(tracker, 'fetchFullUserStatus').mockResolvedValue({ ok: true, configs, userInfo });
        vi.spyOn(tracker, 'fetchUserQuotaSummary').mockResolvedValue(null);
        vi.spyOn(tracker, 'fetchOrchestratorSettings').mockResolvedValue(null);
        const list = vi.spyOn(tracker, 'getAllTrajectories').mockResolvedValue([conversation]);
        vi.spyOn(tracker, 'getContextUsage').mockResolvedValue(scenario === 'account switch'
            ? { ...usage, compressionDetected: true, checkpointCompressionDrop: 5000 } : usage);
        vi.spyOn(tracker, 'refreshWorkflowImageUsage').mockImplementation(async (_, u) => u);
        vi.spyOn(tracker, 'fetchTrajectoryGeneratorMetadataResult').mockResolvedValue({ ok: true, metadata: [] });
        vi.spyOn(tracker, 'fetchTrajectorySteps').mockResolvedValue({ ok: true, steps: [], hasGaps: false });
        const clock = performance.now.bind(performance);
        let offset = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => clock() + offset);
        try {
            const state = { get: (_key: string, fallback?: unknown) => fallback, update: async () => {} };
            activate({ subscriptions: [], globalState: state, workspaceState: state,
                extension: { packageJSON: { version: '2.0.0' } } } as unknown as vscode.ExtensionContext);
            // Activation can include cold filesystem migration and backend discovery.
            await vi.waitFor(() => expect(getPublishedMonitorObservation()?.subjectCascadeId).toBe(conversation.cascadeId),
                { timeout: 5_000 });
            await flushDurableState();
            const accounts = new DurableState(file).globalBucket().get<AccountSnapshot[]>('accountSnapshots', []);
            checkPools(accounts);
            const bridge = getIdePanelHostBridge();
            bridge.selectPinnedConversation(conversation.cascadeId);
            bridge.setLockToMainAgent(true);
            const empty = vi.spyOn(StatusBarManager.prototype, 'showNoConversation');
            const disconnected = vi.spyOn(StatusBarManager.prototype, 'showDisconnected');
            const stale = vi.spyOn(StatusBarManager.prototype, 'setStaleState');
            let release!: (value: tracker.TrajectorySummary[]) => void;
            list.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
            if (scenario === 'account switch') {
                expect(getIdeV118HostHooks()?.getRecoveryBrief?.()?.dropTokens).toBe(5000);
                const second = { ...userInfo, email: 'second@example.invalid' };
                const next = [config(model, .09)];
                const status = vi.mocked(tracker.fetchFullUserStatus);
                status.mockResolvedValueOnce({ ok: true, configs: next, userInfo: null });
                offset += 120_000;
                bridge.refreshSelection?.();
                await vi.waitFor(() => expect(publish).toHaveBeenCalledWith(expect.objectContaining({
                    modelConfigs: [], quotaSummary: null, staleState: expect.objectContaining({ isStale: true }),
                })));
                expect(list).toHaveBeenCalledTimes(1);
                publish.mockClear();
                status.mockResolvedValue({ ok: true, configs: next, userInfo: second });
                vi.mocked(tracker.getContextUsage).mockResolvedValue({ ...usage, contextUsed: 7200, usagePercent: 3.6 });
                offset += 120_000;
                bridge.refreshSelection?.();
                await vi.waitFor(() => expect(release).toBeDefined());
                expect(getPublishedMonitorObservation()).toBeNull();
                expect(getIdeV118HostHooks()?.getCurrentObservationMeta?.().subjectCascadeId).toBeNull();
                expect(publish).toHaveBeenCalledWith(expect.objectContaining({
                    monitorStatus: { state: 'connecting' }, currentUsage: null, publishedObservation: null,
                    activeConversationId: null, modelConfigs: next, userInfo: second, contextBreakdown: null,
                    pinnedConversationId: conversation.cascadeId, lockToMainAgent: true,
                }));
                release([conversation]);
                await vi.waitFor(() => expect(getPublishedMonitorObservation()?.usedTokens).toBe(7200));
                expect(getIdeV118HostHooks()?.getRecoveryBrief?.()).toBeNull();
                expect(bridge.getPinnedConversationId?.()).toBe(conversation.cascadeId);
                expect(bridge.getLockToMainAgent()).toBe(true);
                return;
            }
            bridge.refreshSelection?.();
            await vi.waitFor(() => expect(release).toBeDefined());
            expect(getPublishedMonitorObservation()?.usedTokens).toBe(2000);
            expect(empty).not.toHaveBeenCalled();
            release([]);
            await vi.waitFor(() => expect(empty).toHaveBeenCalledTimes(1));
            expect(getPublishedMonitorObservation()).toBeNull();
            const bar = empty.mock.contexts[0] as StatusBarManager;
            expect(bar.getPublishedObservation()).toBeNull();
            const hooks = getIdeV118HostHooks();
            expect(hooks?.getCurrentObservationMeta?.().subjectCascadeId).toBeNull();
            expect(hooks?.getPromptCacheTtl?.()).toBeNull();
            expect(publish).toHaveBeenCalledWith(expect.objectContaining({
                currentUsage: null, publishedObservation: null, activeConversationId: null, contextBreakdown: null,
                monitorStatus: { state: 'empty' }, pinnedConversationId: conversation.cascadeId, lockToMainAgent: true,
            }));
            expect(bridge.getPinnedConversationId?.()).toBe(conversation.cascadeId);
            expect(bridge.getLockToMainAgent()).toBe(true);
            await flushDurableState();
            const bucket = new DurableState(file).bindWorkspace(conversation.workspaceUris, { windowId: 'test', workspaceGeneration: 1 });
            expect(bucket.get('monitorSnapshotState', null)).toMatchObject({ snapshots: {
                [conversation.cascadeId]: { contextUsed: 2000 },
            } });
            const recover = async (contextUsed: number) => {
                vi.mocked(tracker.getContextUsage).mockResolvedValue({ ...usage, contextUsed, usagePercent: contextUsed / 2000 });
                bridge.refreshSelection?.();
                await vi.waitFor(() => expect(getPublishedMonitorObservation()).toMatchObject({
                    subjectCascadeId: conversation.cascadeId, usedTokens: contextUsed,
                }));
            };
            await recover(4000);
            list.mockRejectedValueOnce(new Error('timeout'));
            discover.mockResolvedValueOnce(null);
            bridge.refreshSelection?.();
            await vi.waitFor(() => expect(disconnected).toHaveBeenCalledWith('LS connection lost'));
            expect(stale).toHaveBeenCalledWith(expect.objectContaining({ isStale: true }));
            expect(publish).toHaveBeenCalledWith(expect.objectContaining({
                monitorStatus: { state: 'disconnected', backendIssue: 'lost' },
                staleState: expect.objectContaining({ isStale: true }),
            }));
            expect(empty).toHaveBeenCalledTimes(1);
            expect(bridge.getPinnedConversationId?.()).toBe(conversation.cascadeId);
            await recover(6000);
        } finally {
            await deactivate();
            Object.assign(vscode.workspace, { onDidChangeWorkspaceFolders, workspaceFolders });
        }
    });
});

describe('IDE calendar export deadline', () => {
    it.each(['ready', 'pending', 'blocked', 'generation', 'remask', 'cleared', 'unbound', 'workspace', 'closed'] as const)(
        'sends only a data-free notice after a verified, same-reader recovery (%s)', async change => {
            const original = getIdePanelHostBridge();
            const state = new DurableState(join(dir, 'export.json'));
            let scope: object | undefined = {};
            let status: 'ready' | 'pending' | 'blocked' | 'cleared' = 'ready';
            let generation = 7;
            vi.spyOn(state, 'historyPublication', 'get').mockImplementation(() => ({ generation, status }));
            vi.spyOn(state, 'pendingHistoryPublication').mockReturnValue(new Promise(() => {}));
            registerIdePanelHostBridge({
                ...original, syncDurableStateFromDisk: () => false,
                getHistorySource: () => scope ? { scope, store: state } : undefined,
            });
            let receive!: (m: { command: string }) => Promise<void>;
            let close!: () => void;
            const sent: unknown[] = [];
            const dialog = vi.fn();
            const oldDialog = vscode.window.showSaveDialog;
            Object.assign(vscode.window, { showSaveDialog: dialog });
            vi.spyOn(vscode.window, 'createWebviewPanel').mockReturnValue({
                visible: true, webview: {
                    html: '', postMessage: async (m: { command: string }) => {
                        if (m.command.startsWith('calendarExport')) { sent.push(m); }
                        return true;
                    },
                    onDidReceiveMessage: (cb: typeof receive) => { receive = cb; },
                },
                onDidChangeViewState() {}, onDidDispose: (cb: typeof close) => { close = cb; },
            } as unknown as vscode.WebviewPanel);
            try {
                panel.showMonitorPanel({ currentUsage: null, allTrajectoryUsages: [], modelConfigs: [], userInfo: null });
                vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
                status = 'pending';
                const request = receive({ command: 'calendarExportJson' });
                await vi.advanceTimersByTimeAsync(999);
                expect(sent).toEqual([]);
                status = change === 'blocked' || change === 'cleared' || change === 'pending' ? change : 'ready';
                if (change === 'generation') { generation++; }
                if (change === 'remask') { panel.setIdePanelPrivacyMasked(true); }
                if (change === 'unbound') { scope = undefined; }
                if (change === 'workspace') { scope = {}; }
                if (change === 'closed') { close(); }
                await vi.advanceTimersByTimeAsync(1);
                await request;
                // The standard authenticated host envelope is mandatory even for a content-free message.
                expect(sent).toEqual(change === 'ready' ? [{
                    command: 'calendarExportUnavailable', __acmHostNonce: expect.stringMatching(/^[a-f0-9]{48}$/),
                }] : []);
                expect(dialog).not.toHaveBeenCalled();
            } finally {
                vi.useRealTimers();
                if (change !== 'closed') { close?.(); }
                registerIdePanelHostBridge(original);
                Object.assign(vscode.window, { showSaveDialog: oldDialog });
                state.dispose();
            }
        },
    );
});

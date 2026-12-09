import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    DEFAULT_APP_SETTINGS,
    DurableState,
    mergeDailyLedgerState3Way,
    mergeQuotaCapState3Way,
    mergeSettledEntries,
    normalizeAppSettings,
    normalizeQuotaCapPersistedState,
} from '../src/durable-state';
import { QuotaCapEstimator } from '../src/core/quota-cap-estimator';
import { DailyLedger } from '../src/daily-ledger';
import { loadGeneration } from '../src/core/sharded-json-store';
import {
    normalizeQuotaValueDisplaySettings,
    validateShowQuotaValue,
    validateStatusBarShowQuotaValue,
} from '../src/core/pricing-validation';
import { createFastDurableState } from './helpers/factories';

describe('v1.18.4 DurableState 3-Way Merge: Cross-Version Issue #89 Dedup, QuotaCapState & Settings', () => {
    const tmpDirs: string[] = [];

    function makeTempStateFile(name = 'state-v1.json'): string {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acm-v1184-merge-'));
        tmpDirs.push(dir);
        return path.join(dir, name);
    }

    afterEach(() => {
        while (tmpDirs.length > 0) {
            const d = tmpDirs.pop();
            if (d) {
                fs.rmSync(d, { recursive: true, force: true });
            }
        }
    });

    function makeLedgerCall(overrides: Record<string, unknown> & { callId: string }): Record<string, unknown> {
        return {
            modelKey: 'Gemini 4 Argon (Low)',
            modelId: 'MODEL_PLACEHOLDER_M419',
            inputTokens: 10_000,
            outputTokens: 500,
            thinkingTokens: 100,
            cacheReadTokens: 2_000,
            cacheCreationTokens: 0,
            credits: 0,
            estimatedCost: 0.05,
            ttftSeconds: 0.4,
            streamingSeconds: 2.0,
            createdAt: '2026-12-04T09:00:00.000Z',
            createdAtMs: Date.parse('2026-12-04T09:00:00.000Z'),
            surface: 'app',
            workspace: 'file:///workspace/alpha',
            authority: 'local',
            ...overrides,
        };
    }

    function makeBucketFromCalls(accountEmail: string, calls: Array<Record<string, unknown>>): Record<string, unknown> {
        return {
            accountEmail,
            totalCalls: calls.length,
            totalInputTokens: calls.reduce((s, c) => s + Number(c.inputTokens || 0), 0),
            totalOutputTokens: calls.reduce((s, c) => s + Number(c.outputTokens || 0), 0),
            totalThinkingTokens: calls.reduce((s, c) => s + Number(c.thinkingTokens || 0), 0),
            totalCacheRead: calls.reduce((s, c) => s + Number(c.cacheReadTokens || 0), 0),
            totalCacheCreation: calls.reduce((s, c) => s + Number(c.cacheCreationTokens || 0), 0),
            totalCredits: 0,
            totalEstimatedCost: calls.reduce((s, c) => s + Number(c.estimatedCost || 0), 0),
            modelStats: {
                'Gemini 4 Argon (Low)': {
                    calls: calls.length,
                    inputTokens: calls.reduce((s, c) => s + Number(c.inputTokens || 0), 0),
                    outputTokens: calls.reduce((s, c) => s + Number(c.outputTokens || 0), 0),
                    thinkingTokens: calls.reduce((s, c) => s + Number(c.thinkingTokens || 0), 0),
                    cacheReadTokens: calls.reduce((s, c) => s + Number(c.cacheReadTokens || 0), 0),
                    cacheCreationTokens: calls.reduce((s, c) => s + Number(c.cacheCreationTokens || 0), 0),
                    credits: 0,
                    estimatedCost: calls.reduce((s, c) => s + Number(c.estimatedCost || 0), 0),
                },
            },
            recordedCallIds: calls.map(c => String(c.callId)),
            recordedCalls: calls,
        };
    }

    describe('1. Mixed v1.18.3 + v1.18.4 DailyLedger 3-Way Merge (Issue #89 Cross-Version Dedup)', () => {
        it.each(['App', 'IDE'])('deduplicates Call #1 across v1.18.4 (exec|step) and v1.18.3 (bare exec) while preserving Calls #2..N (%s flushes first)', async firstWriter => {
            const email = 'dev@example.com';
            // Un-reloaded IDE v1.18.3 only recorded Call #1 under bare `conv-1:0|exec%3Aexec-89`
            // (and omitted zero-valued thinkingTokens/cacheCreationTokens to verify numeric normalization)
            const ideCall1Legacy = {
                callId: 'conv-1:0|exec%3Aexec-89',
                modelKey: 'Gemini 4 Argon (Low)',
                modelId: 'MODEL_PLACEHOLDER_M419',
                inputTokens: 12_000,
                outputTokens: 400,
                cacheReadTokens: 3_000,
                estimatedCost: 0.06,
                ttftSeconds: 0.5,
                streamingSeconds: 1.8,
                createdAt: '2026-12-04T09:10:00.000Z',
                surface: 'ide',
                workspace: 'file:///workspace/ide-proj',
                authority: 'local',
            };

            // App v1.18.4 recorded all 3 calls of the multi-step turn under step-qualified keys
            const appCall1Step = makeLedgerCall({
                callId: 'conv-1:0|exec%3Aexec-89%7Cstep%3A1',
                inputTokens: 12_000,
                outputTokens: 400,
                thinkingTokens: 0,
                cacheReadTokens: 3_000,
                cacheCreationTokens: 0,
                estimatedCost: 0.06,
                createdAt: '2026-12-04T09:10:00.000Z',
                surface: 'unknown',
                workspace: '__unattributed__',
            });
            const appCall2Step = makeLedgerCall({
                callId: 'conv-1:1|exec%3Aexec-89%7Cstep%3A4',
                inputTokens: 15_000,
                outputTokens: 600,
                thinkingTokens: 200,
                cacheReadTokens: 10_000,
                estimatedCost: 0.08,
                createdAt: '2026-12-04T09:10:15.000Z',
            });
            const appCall3Step = makeLedgerCall({
                callId: 'conv-1:2|exec%3Aexec-89%7Cstep%3A8',
                inputTokens: 18_000,
                outputTokens: 800,
                thinkingTokens: 300,
                cacheReadTokens: 14_000,
                estimatedCost: 0.10,
                createdAt: '2026-12-04T09:10:35.000Z',
            });

            const retiredEmail = 'retired@example.com';
            const baseLedger = {...new DailyLedger('2026-12-04').serialize(), accounts: {
                [retiredEmail]: makeBucketFromCalls(retiredEmail, [makeLedgerCall({callId: 'conv-old|exec%3Aold'})]),
            }};
            const ideLedger = {
                ...baseLedger,
                accounts: { ...baseLedger.accounts, [email]: makeBucketFromCalls(email, [ideCall1Legacy]) },
                settled: [],
            };
            const appLedger = {
                ...baseLedger,
                accounts: { [email]: makeBucketFromCalls(email, [appCall1Step, appCall2Step, appCall3Step]) },
                settled: [],
            };

            const [firstLedger, secondLedger] = firstWriter === 'App' ? [appLedger, ideLedger] : [ideLedger, appLedger];
            const expectedIds = [appCall1Step, appCall2Step, appCall3Step].map(call => String(call.callId));
            const expectedAccount = {totalCalls: 3, totalInputTokens: 45_000, totalOutputTokens: 1800};
            const direct = mergeDailyLedgerState3Way(baseLedger, firstLedger, secondLedger);
            const accounts = direct.accounts as Record<string, Record<string, unknown>>;
            expect(Object.keys(accounts)).toEqual([email]);
            expect(accounts[email]).toMatchObject(expectedAccount);
            expect(accounts[email].totalEstimatedCost).toBeCloseTo(0.24, 6);
            expect((accounts[email].recordedCallIds as string[]).slice().sort()).toEqual(expectedIds);
            const calls = accounts[email].recordedCalls as Array<Record<string, unknown>>;
            expect(calls.map(call => call.callId).sort()).toEqual(expectedIds);
            expect(calls.find(call => call.callId === expectedIds[0])).toMatchObject({surface: 'ide', workspace: 'file:///workspace/ide-proj'});
            const stateFile = makeTempStateFile();
            fs.writeFileSync(stateFile, JSON.stringify({version: 1, global: {dailyLedgerState: baseLedger}, workspaces: {}}));
            const first = createFastDurableState(stateFile);
            const second = createFastDurableState(stateFile);
            try {
                const committed = {committed: true, status: 'committed', revision: 1, pendingRevision: 1, retryScheduled: false};
                expect(await first.updateGlobalWithReceipt('dailyLedgerState', firstLedger)).toEqual(committed);
                expect(await second.updateGlobalWithReceipt('dailyLedgerState', secondLedger)).toEqual(committed);
                const generation = loadGeneration(path.join(path.dirname(stateFile), 'telemetry-v2'), 2);
                expect(generation).toMatchObject({primaryOK: true, imageOK: true, receipt: {generation: 2}});
                const reader = createFastDurableState(stateFile);
                try {
                    const ledger = DailyLedger.restore(reader.globalBucket().get('dailyLedgerState', null)).serialize();
                    expect(Object.keys(ledger.accounts)).toEqual([email]);
                    const account = ledger.accounts[email];
                    expect(account).toMatchObject(expectedAccount);
                    expect(account.totalEstimatedCost).toBeCloseTo(0.24, 6);
                    expect(account.recordedCallIds.slice().sort()).toEqual(expectedIds);
                    expect(account.recordedCalls.map(call => call.callId).sort()).toEqual(expectedIds);
                    expect(account.recordedCalls.find(call => call.callId === expectedIds[0])).toMatchObject({surface: 'ide', workspace: 'file:///workspace/ide-proj'});
                } finally { reader.dispose(); }
            } finally {
                first.dispose(); second.dispose();
            }
        });

        it('deduplicates mixed v1.18.3 + v1.18.4 settled entries (both settledCalls and aggregate-only) and active-vs-settled boundaries', () => {
            const email = 'dev@example.com';
            const cutoff = Date.parse('2026-12-04T10:00:00.000Z');
            const call1Bare = makeLedgerCall({
                callId: 'conv-2|exec%3Aexec-100',
                inputTokens: 20_000,
                outputTokens: 500,
                thinkingTokens: 0,
                cacheReadTokens: 5_000,
                estimatedCost: 0.09,
                createdAt: '2026-12-04T09:50:00.000Z',
            });
            const call1Step = makeLedgerCall({
                callId: 'conv-2|exec%3Aexec-100%7Cstep%3A1',
                inputTokens: 20_000,
                outputTokens: 500,
                thinkingTokens: 0,
                cacheReadTokens: 5_000,
                estimatedCost: 0.09,
                createdAt: '2026-12-04T09:50:00.000Z',
            });
            const call2Step = makeLedgerCall({
                callId: 'conv-2|exec%3Aexec-100%7Cstep%3A5',
                inputTokens: 24_000,
                outputTokens: 700,
                thinkingTokens: 100,
                cacheReadTokens: 18_000,
                estimatedCost: 0.11,
                createdAt: '2026-12-04T09:50:30.000Z',
            });

            // 1. Settled entries with `settledCalls`
            const ideSettled = {
                settledAt: '2026-12-04T10:00:01.000Z',
                settledCutoffTime: cutoff,
                accountEmail: email,
                poolModelIds: ['MODEL_PLACEHOLDER_M419'],
                totalCalls: 1,
                totalInputTokens: 20_000,
                totalOutputTokens: 500,
                settledCalls: [call1Bare],
                recordedCallIds: ['conv-2|exec%3Aexec-100'],
            };
            const appSettled = {
                settledAt: '2026-12-04T10:00:05.000Z',
                settledCutoffTime: cutoff + 2_000,
                accountEmail: email,
                poolModelIds: ['MODEL_PLACEHOLDER_M419'],
                totalCalls: 2,
                totalInputTokens: 44_000,
                totalOutputTokens: 1_200,
                settledCalls: [call1Step, call2Step],
                recordedCallIds: ['conv-2|exec%3Aexec-100%7Cstep%3A1', 'conv-2|exec%3Aexec-100%7Cstep%3A5'],
            };

            const mergedSettledList = mergeSettledEntries([ideSettled], [appSettled]) as Array<Record<string, unknown>>;
            expect(mergedSettledList).toHaveLength(1);
            expect(mergedSettledList[0].totalCalls).toBe(2);
            expect(mergedSettledList[0].totalInputTokens).toBe(44_000);
            expect((mergedSettledList[0].settledCalls as unknown[]).length).toBe(2);
            expect((mergedSettledList[0].recordedCallIds as string[])).toEqual([
                'conv-2|exec%3Aexec-100%7Cstep%3A1',
                'conv-2|exec%3Aexec-100%7Cstep%3A5',
            ]);

            // 2. Aggregate-only settled entries (no `settledCalls`) must NOT treat bare vs step-qualified as strictlyDisjointIds
            const ideAggOnly = {
                settledAt: '2026-12-04T10:00:01.000Z',
                settledCutoffTime: cutoff,
                accountEmail: email,
                poolModelIds: ['MODEL_PLACEHOLDER_M419'],
                totalCalls: 1,
                totalInputTokens: 20_000,
                modelCalls: { 'Gemini 4 Argon (Low)': 1 },
                recordedCallIds: ['conv-2|exec%3Aexec-100'],
            };
            const appAggOnly = {
                settledAt: '2026-12-04T10:00:05.000Z',
                settledCutoffTime: cutoff + 2_000,
                accountEmail: email,
                poolModelIds: ['MODEL_PLACEHOLDER_M419'],
                totalCalls: 2,
                totalInputTokens: 44_000,
                modelCalls: { 'Gemini 4 Argon (Low)': 2 },
                recordedCallIds: ['conv-2|exec%3Aexec-100%7Cstep%3A1', 'conv-2|exec%3Aexec-100%7Cstep%3A5'],
            };
            const mergedAggList = mergeSettledEntries([ideAggOnly], [appAggOnly]) as Array<Record<string, unknown>>;
            expect(mergedAggList).toHaveLength(1);
            expect(mergedAggList[0].totalCalls).toBe(2);
            expect(mergedAggList[0].recordedCallIds).toEqual([
                'conv-2|exec%3Aexec-100%7Cstep%3A1',
                'conv-2|exec%3Aexec-100%7Cstep%3A5',
            ]);

            // 3. Active-vs-settled boundary: IDE settled Call #1 (`call1Bare`) while App still has `[call1Step, call2Step]` active
            //    -> Call #1 is stripped from active bucket (already settled) while Call #2 stays active!
            const mergedMixedSettlement = mergeDailyLedgerState3Way(
                { dateKey: '2026-12-04', accounts: {}, settled: [] },
                { dateKey: '2026-12-04', accounts: {}, settled: [ideSettled] },
                {
                    dateKey: '2026-12-04',
                    accounts: { [email]: makeBucketFromCalls(email, [call1Step, call2Step]) },
                    settled: [],
                },
            );
            const activeAfterIdeSettle = (mergedMixedSettlement.accounts as Record<string, Record<string, unknown>>)[email];
            expect(activeAfterIdeSettle.totalCalls).toBe(1);
            expect(activeAfterIdeSettle.totalInputTokens).toBe(24_000);
            expect((mergedMixedSettlement.settled as Array<Record<string, unknown>>)[0].totalCalls).toBe(1);

            // 4. Reverse active-vs-settled + base step settlement: App settled `[call1Step, call2Step]` from base,
            //    while un-reloaded IDE replayed `call1Bare` in active bucket -> active bucket has 0 resurrected calls!
            const baseWithSteps = {
                dateKey: '2026-12-04',
                accounts: { [email]: makeBucketFromCalls(email, [call1Step, call2Step]) },
                settled: [],
            };
            const mergedNoResurrect = mergeDailyLedgerState3Way(
                baseWithSteps,
                { dateKey: '2026-12-04', accounts: { [email]: makeBucketFromCalls(email, []) }, settled: [appSettled] },
                { dateKey: '2026-12-04', accounts: { [email]: makeBucketFromCalls(email, [call1Bare]) }, settled: [] },
            );
            const activeAfterAppSettle = (mergedNoResurrect.accounts as Record<string, Record<string, unknown>>)[email];
            expect(activeAfterAppSettle.totalCalls).toBe(0);
            expect(activeAfterAppSettle.recordedCalls).toEqual([]);

            // 5. Midnight rollover: base had `call1Bare` on 2026-12-04; App rolled over to 2026-12-05 while another writer
            //    upgraded 2026-12-04 to `[call1Step, call2Step]` -> ONLY `call2Step` queues into `lateDays['2026-12-04']`!
            const rolloverMerged = mergeDailyLedgerState3Way(
                { dateKey: '2026-12-04', accounts: { [email]: makeBucketFromCalls(email, [call1Bare]) }, settled: [] },
                { dateKey: '2026-12-05', accounts: {}, settled: [] },
                { dateKey: '2026-12-04', accounts: { [email]: makeBucketFromCalls(email, [call1Step, call2Step]) }, settled: [] },
            );
            expect(rolloverMerged.dateKey).toBe('2026-12-05');
            const lateDayBucket = ((rolloverMerged.lateDays as Record<string, Record<string, unknown>>)['2026-12-04'])[email] as Record<string, unknown>;
            expect(lateDayBucket.totalCalls).toBe(1);
            expect(lateDayBucket.totalInputTokens).toBe(24_000);
        });
    });

    describe('2. QuotaCapState Persistence, Normalization & Idempotent 3-Way Merge', () => {
        it('3-way merges concurrent App active spend + idle IDE unattributed drops, pins/unpins, and rollovers idempotently on disk', async () => {
            const stateFile = makeTempStateFile('quota-cap-merge.json');
            const resetEpoch = Date.parse('2026-12-04T14:00:00.000Z');
            const t0 = Date.parse('2026-12-04T09:00:00.000Z');
            const key = { account: 'alice@example.com', pool: 'gemini' as const, window: '5h' as const };

            // Seed base state with initial cycle anchor (1.00) and a pinned baseline on 7d
            const seedEst = new QuotaCapEstimator();
            seedEst.observe({
                ...key,
                remainingFraction: 1.0,
                resetEpoch,
                isFreshReset: true,
                observedAtMs: t0,
            });
            seedEst.pinBaseline(
                { account: 'alice@example.com', pool: 'gemini', window: '7d' },
                { impliedCapUsd: 180, label: 'Initial 7d Pin' },
                t0,
            );

            const seedDs = createFastDurableState(stateFile);
            await seedDs.updateQuotaCapState(seedEst.serialize());
            await seedDs.flush();

            const appDs = createFastDurableState(stateFile);
            const ideDs = createFastDurableState(stateFile);

            // App observes $4.00 priced local spend as remainingFraction drops 1.00 -> 0.90 (implied cap = $40)
            // and pins 5h baseline at $40
            const appEst = QuotaCapEstimator.deserialize(appDs.getQuotaCapState());
            appEst.observe({
                ...key,
                remainingFraction: 0.90,
                resetEpoch,
                observedAtMs: t0 + 60_000,
                calls: [
                    {
                        callId: 'call-app-1',
                        timestampMs: t0 + 30_000,
                        model: 'Gemini 4 Hydrogen',
                        costUsd: 4.0,
                        isPriced: true,
                        inputTokens: 200_000,
                        outputTokens: 10_000,
                        cacheReadTokens: 150_000,
                    },
                ],
            });
            appEst.pinBaseline(key, { impliedCapUsd: 40, label: 'App 5h Baseline' }, t0 + 65_000);

            // Concurrent idle IDE observes the same 1.00 -> 0.90 drop with 0 local calls (unattributed drop on IDE)
            // AND unpins the 7d baseline!
            const ideEst = QuotaCapEstimator.deserialize(ideDs.getQuotaCapState());
            ideEst.observe({
                ...key,
                remainingFraction: 0.90,
                resetEpoch,
                observedAtMs: t0 + 70_000,
                localCallCount: 0,
                costUsdDelta: 0,
            });
            ideEst.unpinBaseline({ account: 'alice@example.com', pool: 'gemini', window: '7d' }, t0 + 75_000);

            await appDs.updateQuotaCapState(appEst.serialize());
            await appDs.flush();

            // Simulate an unrelated settings reload on IDE before IDE flushes its QuotaCapEstimator
            await ideDs.patchAppSettings({ quotaDirectionMode: 'used' });
            await ideDs.flush();

            // IDE now flushes its stale-base QuotaCapEstimator state; `_unseenExternalGlobal` + 3-way merge MUST preserve App's paired spend!
            await ideDs.updateQuotaCapState(ideEst.serialize());
            await ideDs.flush();

            const verifyDs = new DurableState(stateFile, { debounceMs: 5 });
            const mergedState = verifyDs.getQuotaCapState();
            const mergedEst = QuotaCapEstimator.deserialize(mergedState);

            const proj5h = mergedEst.project(key);
            expect(proj5h.provenance).toBe('live_cycle');
            expect(proj5h.confidence).toBe('calibrated');
            expect(proj5h.impliedCapUsd).toBeCloseTo(40, 5);
            expect(mergedEst.getPinnedBaseline(key)?.impliedCapUsd).toBe(40);
            // IDE's unpin tombstone on 7d was honored without losing App's 5h pin
            expect(mergedEst.getPinnedBaseline({ account: 'alice@example.com', pool: 'gemini', window: '7d' })).toBeNull();
            verifyDs.dispose();

            // Strict idempotence & associativity checks on `mergeQuotaCapState3Way`
            const baseNorm = seedEst.serialize();
            const appNorm = appEst.serialize();
            const ideNorm = ideEst.serialize();
            const m1 = mergeQuotaCapState3Way(baseNorm, ideNorm, appNorm);
            const m2 = mergeQuotaCapState3Way(baseNorm, m1, appNorm);
            const m3 = mergeQuotaCapState3Way(baseNorm, m1, ideNorm);
            const mSelf = mergeQuotaCapState3Way(m1, m1, m1);
            expect(m2).toEqual(m1);
            expect(m3).toEqual(m1);
            expect(mSelf).toEqual(m1);
            expect(normalizeQuotaCapPersistedState(m1)).toEqual(m1);
        });

        it('normalizes malformed on-disk quotaCapState payloads safely on load', () => {
            const stateFile = makeTempStateFile('corrupt-quota-cap.json');
            fs.writeFileSync(
                stateFile,
                JSON.stringify({
                    version: 1,
                    global: {
                        quotaCapState: {
                            version: 999,
                            activeCycles: { 'invalid-key': { foo: 'bar' } },
                            settledCycles: 'corrupt-not-an-object',
                            pinnedBaselines: {
                                'alice@example.com|gemini|5h': { impliedCapUsd: 42.5, pinnedAtMs: 1700000000000 },
                                'alice@example.com|gemini|7d': { impliedCapUsd: -10, pinnedAtMs: 1700000000000 },
                            },
                        },
                    },
                    workspaces: {},
                }),
                'utf8',
            );

            const ds = new DurableState(stateFile, { debounceMs: 5 });
            const state = ds.getQuotaCapState();
            expect(state.version).toBe(1);
            expect(state.activeCycles).toEqual({});
            expect(state.settledCycles).toEqual({});
            expect(Object.keys(state.pinnedBaselines)).toEqual(['alice@example.com|gemini|5h']);
            expect(state.pinnedBaselines['alice@example.com|gemini|5h'].impliedCapUsd).toBe(42.5);
            ds.dispose();
        });
    });

    describe('3. showQuotaValue & statusBarShowQuotaValue Validation and 3-Way Settings Merge', () => {
        it('validates boolean quota-value settings strictly and normalizes defaults & aliases cleanly', () => {
            expect(validateShowQuotaValue(true)).toEqual({ ok: true, value: true });
            expect(validateShowQuotaValue(false)).toEqual({ ok: true, value: false });
            expect(validateShowQuotaValue('true').ok).toBe(false);
            expect(validateStatusBarShowQuotaValue(true)).toEqual({ ok: true, value: true });
            expect(validateStatusBarShowQuotaValue(null).ok).toBe(false);

            expect(DEFAULT_APP_SETTINGS.showQuotaValue).toBe(false);
            expect(DEFAULT_APP_SETTINGS.statusBarShowQuotaValue).toBe(false);
            expect(DEFAULT_APP_SETTINGS.statusbarShowQuotaValue).toBe(false);

            expect(normalizeQuotaValueDisplaySettings({})).toEqual({
                showQuotaValue: false,
                statusBarShowQuotaValue: false,
                statusbarShowQuotaValue: false,
            });
            expect(normalizeQuotaValueDisplaySettings({ statusbarShowQuotaValue: true })).toEqual({
                showQuotaValue: false,
                statusBarShowQuotaValue: true,
                statusbarShowQuotaValue: true,
            });
            expect(normalizeAppSettings({ showQuotaValue: true, statusbarShowQuotaValue: true })).toMatchObject({
                showQuotaValue: true,
                statusBarShowQuotaValue: true,
                statusbarShowQuotaValue: true,
            });
        });

        it('merges concurrent App showQuotaValue and IDE statusBarShowQuotaValue patches without clobbering', async () => {
            const stateFile = makeTempStateFile('quota-value-settings.json');
            const seed = createFastDurableState(stateFile);
            await seed.updateAppSettings({ ...DEFAULT_APP_SETTINGS });
            await seed.flush();

            const appDs = createFastDurableState(stateFile);
            const ideDs = createFastDurableState(stateFile);

            await appDs.patchAppSettings({ showQuotaValue: true, displayCurrency: 'CAD' });
            await appDs.flush();

            await ideDs.patchAppSettings({ statusbarShowQuotaValue: true, quotaWindowMode: 'tightest' });
            await ideDs.flush();

            const merged = createFastDurableState(stateFile).getAppSettings();
            expect(merged.showQuotaValue).toBe(true);
            expect(merged.statusBarShowQuotaValue).toBe(true);
            expect(merged.statusbarShowQuotaValue).toBe(true);
            expect(merged.displayCurrency).toBe('CAD');
            expect(merged.quotaWindowMode).toBe('tightest');
        });
    });
});

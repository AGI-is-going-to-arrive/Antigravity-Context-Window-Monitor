import { MiniDoc, MiniEl } from './helpers/ui-refresh-dom';
import { makeModelConfig, makeUserStatusInfo } from './helpers/factories';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CURRENCY_CODES } from '../src/core/currency';
import { QUOTA_CAP_DISCLAIMER_EN, QuotaCapEstimator } from '../src/core/quota-cap-estimator';
import {
    getLanguage,
    setLanguageInMemory,
    t,
    tHtml,
    type Language,
} from '../src/i18n-core';
import {
    buildQuotaCapUiSummary,
    selectMonitorQuotaGroups,
} from '../src/monitor-overview';
import {
    buildOverviewTabContent,
    buildQuotaCard,
    getOverviewStyles,
} from '../src/webview-overview-tab';
import { buildModelsTabContent } from '../src/webview-models-tab';
import { buildModelQuotaGrid } from '../src/webview-profile-tab';
import {
    buildCalendarExportData,
    buildCalendarTabContent,
} from '../src/webview-calendar-tab';
import {
    buildSettingsContent,
    normalizeMonitorDocumentSettings,
} from '../src/webview-settings-tab';
import { buildAccountStatusPanel, type AccountSnapshot } from '../src/activity-panel';
import {
    formatContextTextReport,
    type ContextBreakdownSnapshot,
} from '../src/context-breakdown';
import {
    buildMonitorDocumentHtml,
    buildNativeHudHtml,
    CANONICAL_MAIN_TABS,
} from '../src/webview-document';
import { getEditorialStyles } from '../src/webview-editorial-styles';
import { getScript } from '../src/webview-script';
import { mountWebviewClient } from '../src/client/browser/webview-main';
import type { ModelConfig, UserQuotaSummary, UserStatusInfo } from '../src/models';

const REF_NOW = Date.parse('2026-12-04T10:30:00.000Z');
const RESET_5H = '2026-12-04T14:30:00.000Z';
const RESET_7D = '2026-12-10T10:30:00.000Z';

function makeConfigs(): ModelConfig[] {
    return [
        makeModelConfig('MODEL_PLACEHOLDER_M535', {
            modelId: 'gemini-4-neon',
            label: 'Gemini 4 Neon',
            allowedTiers: ['TEAMS_TIER_ULTRA'],
            quotaInfo: { remainingFraction: 0.90, resetTime: RESET_5H },
        }),
        makeModelConfig('MODEL_PLACEHOLDER_M530', {
            modelId: 'gemini-4-hydrogen-tiered-high',
            label: 'Gemini 4 Hydrogen (Tiered High)',
            allowedTiers: ['TEAMS_TIER_ULTRA'],
            quotaInfo: { remainingFraction: 0.90, resetTime: RESET_5H },
        }),
        makeModelConfig('MODEL_PLACEHOLDER_M37', {
            modelId: 'claude-sonnet-4-6',
            label: 'Claude Sonnet 4.6',
            allowedTiers: ['TEAMS_TIER_ULTRA'],
            quotaInfo: { remainingFraction: 1.0, resetTime: '' },
        }),
    ];
}

function makeQuotaSummary(overrides?: { gemini5h?: number; gemini7d?: number; premium5h?: number; premium7d?: number }): UserQuotaSummary {
    function bucket(id: string, window: '5h' | 'weekly', remainingFraction: number, resetTime: string | null) {
        return {
            bucketId: id + '-' + window, window, displayName: window === '5h' ? '5-Hour' : 'Weekly',
            remainingFraction, resetTime, resetAt: resetTime === null ? null : Date.parse(resetTime),
        };
    }
    return { groups: [
        {
            pool: 'gemini', displayName: 'Gemini Models', buckets: [],
            fiveHour: bucket('gemini', '5h', overrides?.gemini5h ?? .90, RESET_5H),
            weekly: bucket('gemini', 'weekly', overrides?.gemini7d ?? .92, RESET_7D),
        },
        {
            pool: 'premium', displayName: 'Claude and GPT models', buckets: [],
            fiveHour: bucket('3p', '5h', overrides?.premium5h ?? 1, null),
            weekly: bucket('3p', 'weekly', overrides?.premium7d ?? .80, RESET_7D),
        },
    ] };
}

function makeSeededEstimator(account = 'alice.secret@example.com'): QuotaCapEstimator {
    const est = new QuotaCapEstimator();
    // Two settled 5h cycles (~$50, ~$52), a smaller active 5h cycle (~$39) and
    // an independent weekly cycle (~$160). Each pair spans 30 minutes.
    const first = Date.parse('2026-12-03T18:00:00.000Z');
    const second = Date.parse('2026-12-04T02:00:00.000Z');
    const short = (resetEpoch: number) => ({ window: '5h' as const, resetEpoch });
    const weekly = { window: '7d' as const, resetTime: RESET_7D };
    for (const { cycle, at, left, cost, calls, input, cache, output } of [
        { cycle: short(first), at: first - 1_800_000, left: .80, cost: 10, calls: 8, input: 20_000, cache: 80_000, output: 5_000 },
        { cycle: short(second), at: second - 1_800_000, left: .80, cost: 10.4, calls: 9, input: 18_000, cache: 82_000, output: 6_000 },
        { cycle: short(Date.parse(RESET_5H)), at: REF_NOW, left: .90, cost: 3.9, calls: 6, input: 15_000, cache: 65_000, output: 4_000 },
        { cycle: weekly, at: REF_NOW, left: .92, cost: 12.8, calls: 20, input: 40_000, cache: 160_000, output: 12_000 },
    ]) {
        const key = { account, pool: 'gemini', ...cycle };
        est.observe({ ...key, remainingFraction: 1, isFreshReset: true, observedAtMs: at - 1_800_000 });
        est.observe({
            ...key, remainingFraction: left, observedAtMs: at, costUsdDelta: cost, localCallCount: calls,
            inputTokensDelta: input, cacheReadTokensDelta: cache, outputTokensDelta: output,
            dominantModelHint: 'gemini-4-neon',
        });
    }

    // Premium 5h: untouched 1.0, with pinned baseline $18.00
    est.pinBaseline({ account, pool: 'premium', window: '5h' }, { impliedCapUsd: 18.0 }, REF_NOW - 10_000);

    // Premium 7d: preliminary (2% burn for $1.20 => ~$60.00 cap, remaining 0.80 => ~$48.00 left)
    est.observe({
        account,
        pool: 'premium',
        window: '7d',
        remainingFraction: 0.82,
        resetTime: RESET_7D,
        observedAtMs: REF_NOW - 1_800_000,
    });
    est.observe({
        account,
        pool: 'premium',
        window: '7d',
        remainingFraction: 0.80,
        resetTime: RESET_7D,
        observedAtMs: REF_NOW,
        costUsdDelta: 1.2,
        localCallCount: 3,
        dominantModelHint: 'claude-sonnet-4-6',
    });

    return est;
}

function makeUserInfo(email = 'alice.secret@example.com'): UserStatusInfo {
    return makeUserStatusInfo({
        name: 'Alice Secret',
        email,
        planName: 'Google AI Ultra',
        userTierName: 'Ultra',
        userTierDescription: 'Ultra Tier',
        defaultModelLabel: 'Gemini 4 Neon',
        modelSortOrder: ['Gemini 4 Neon', 'Gemini 4 Hydrogen (Tiered High)', 'Claude Sonnet 4.6'],
        availableCredits: [{ creditType: 'GOOGLE_ONE_AI', creditAmount: 5000, minimumCreditAmountForUsage: 0 }],
        planLimits: {
            maxNumChatInputTokens: 1_000_000,
            maxNumPremiumChatMessages: -1,
            maxCustomChatInstructionCharacters: 20_000,
            maxNumPinnedContextItems: 20,
            maxLocalIndexSize: 100_000,
            monthlyFlexCreditPurchaseAmount: 0,
        },
    });
}

function buildRecentCallsDomSubtree(doc: MiniDoc, parent: MiniEl): void {
    const card = doc.createElement('div');
    card.className = 'recent-calls-card';
    card.setAttribute('id', 'recentCallsLedger');
    card.setAttribute('data-rc-scope', 'today');

    const bar = doc.createElement('div');
    bar.className = 'rc-scope-bar';
    for (const [scope, suffix] of [['today', 'Today'], ['all', 'All']]) {
        const radio = card.appendChild(doc.createElement('input'));
        radio.type = 'radio';
        radio.id = 'rcScope' + suffix + 'Radio';
        radio.checked = scope === 'today';
        const option = bar.appendChild(doc.createElement('label'));
        option.id = 'rcScopeBtn' + suffix;
        option.setAttribute('for', radio.id);
        option.setAttribute('data-action', 'toggleRecentCallsScope');
        option.setAttribute('data-rc-scope-value', scope);
        option.classList.toggle('is-active', radio.checked);
    }
    card.appendChild(bar);
    for (const [id, scope] of [['rcRowToday', 'today'], ['rcRowCrossDay', 'cross-day']]) {
        const row = card.appendChild(doc.createElement('tr'));
        row.id = id;
        row.setAttribute('data-rc-scope-row', scope);
        row.setAttribute('data-gm-anomalies', '');
    }

    const emptyBanner = doc.createElement('div');
    emptyBanner.className = 'rc-empty-today-banner';
    emptyBanner.setAttribute('id', 'rcEmptyTodayBanner');
    emptyBanner.setAttribute('data-rc-empty-today', 'true');
    card.appendChild(emptyBanner);

    parent.appendChild(card);
}

describe('[webview-quota-cap-v1184] Panels, HUD, Settings, Exports & Client Interactivity', () => {
    const initialLang = getLanguage();

    beforeEach(() => {
        setLanguageInMemory('en');
    });

    afterEach(() => {
        setLanguageInMemory(initialLang);
    });

    describe('1. Shared View-Model Builder (buildQuotaCapUiSummary)', () => {
        it('projects 5h & 7d pools across all 10 currencies, bound FX, privacyMask, remaining/used, and narrow <=360px', () => {
            const est = makeSeededEstimator('alice.secret@example.com');
            const summary = makeQuotaSummary();
            const configs = makeConfigs();

            // 10 currencies + expected symbols
            const expectedSymbols: Record<string, string> = {
                USD: '$',
                CNY: '¥',
                EUR: '€',
                JPY: 'JP¥',
                GBP: '£',
                KRW: '₩',
                HKD: 'HK$',
                TWD: 'NT$',
                CAD: 'CA$',
                AUD: 'A$',
            };
            expect(CURRENCY_CODES).toHaveLength(10);
            for (const code of CURRENCY_CODES) {
                const ui = buildQuotaCapUiSummary(est, {
                    account: 'alice.secret@example.com',
                    configs,
                    quotaSummary: summary,
                    displayCurrency: code,
                    quotaWindowMode: 'tightest',
                    quotaDirectionMode: 'remaining',
                    privacyMask: true,
                    language: 'en',
                });
                expect(ui.currency).toBe(code);
                expect(ui.displayAccount).toBe('a***@***.com');
                expect(ui.displayAccount).not.toContain('alice.secret');
                expect(ui.pools.gemini.fiveHour.projection.provenance).toBe('live_cycle');
                expect(ui.pools.gemini.fiveHour.projection.confidence).toBe('calibrated');
                expect(ui.pools.gemini.fiveHour.valueText).toContain(expectedSymbols[code]);
                expect(ui.pools.gemini.fiveHour.compactChipValueText).toContain(expectedSymbols[code]);
                expect(ui.pools.premium.fiveHour.projection.provenance).toBe('pinned_baseline');
                expect(ui.pools.premium.weekly.projection.provenance).toBe('live_cycle');
                expect(ui.pools.premium.weekly.projection.confidence).toBe('preliminary');
            }

            // Unmasked privacy vs masked privacy
            const unmasked = buildQuotaCapUiSummary(est, {
                account: 'alice.secret@example.com',
                privacyMask: false,
                language: 'en',
            });
            expect(unmasked.displayAccount).toBe('alice.secret@example.com');

            // Used direction vs Remaining direction + Bilingual narrow compacting at <=360px
            const usedBothWide = buildQuotaCapUiSummary(est, {
                account: 'alice.secret@example.com',
                configs,
                quotaSummary: summary,
                quotaDirectionMode: 'used',
                language: 'both',
                primaryCompactLang: 'zh',
                viewportWidthPx: 900,
            });
            expect(usedBothWide.effectiveLanguage).toBe('both');
            expect(usedBothWide.isNarrow360).toBe(false);
            expect(usedBothWide.pools.gemini.fiveHour.valueText).toContain('~$3.90 used / ~$39.00 est.');
            expect(usedBothWide.pools.gemini.fiveHour.valueText).toContain('约用 $3.90 / 总配额 ~$39.00');

            const narrow360 = buildQuotaCapUiSummary(est, {
                account: 'alice.secret@example.com',
                configs,
                quotaSummary: summary,
                quotaDirectionMode: 'remaining',
                language: 'both',
                primaryCompactLang: 'zh',
                viewportWidthPx: 340,
            });
            expect(narrow360.effectiveLanguage).toBe('zh');
            expect(narrow360.isNarrow360).toBe(true);
            expect(narrow360.pools.gemini.fiveHour.valueText).toBe('~$35.10 / ~$39.00');
            expect(narrow360.pools.gemini.fiveHour.compactBaselineBadgeText).toContain('↓');

            // Bound customFxRate: honored when customFxCurrency matches CAD, rejected on mismatch
            const cadCustom = buildQuotaCapUiSummary(est, {
                account: 'alice.secret@example.com',
                configs,
                quotaSummary: summary,
                displayCurrency: 'CAD',
                customFxRate: 2.0,
                customFxCurrency: 'CAD',
                language: 'en',
            });
            expect(cadCustom.isCustomFxRate).toBe(true);
            expect(cadCustom.pools.gemini.fiveHour.projection.formattedCap).toBe('~CA$78.00');

            const eurMismatch = buildQuotaCapUiSummary(est, {
                account: 'alice.secret@example.com',
                configs,
                quotaSummary: summary,
                displayCurrency: 'EUR',
                customFxRate: 2.0,
                customFxCurrency: 'CAD',
                language: 'en',
            });
            expect(eurMismatch.isCustomFxRate).toBe(false);

            // Calibrating state on fresh empty estimator
            const freshUi = buildQuotaCapUiSummary(new QuotaCapEstimator(), {
                account: 'alice.secret@example.com',
                configs,
                quotaSummary: summary,
                language: 'zh',
            });
            expect(freshUi.pools.gemini.fiveHour.projection.provenance).toBe('calibrating');
            expect(freshUi.pools.gemini.fiveHour.valueText).toBe(t('quota.provenance.calibrating', 'zh'));
        });
    });

    describe('2. Overview Tab (buildQuotaCard & buildOverviewTabContent)', () => {
        it.each(['en', 'zh', 'both'] as Language[])(
            'renders dual-track 5h & 7d implied values, baseline delta badge, rich popover details & narrow <=360px compacting in %s',
            (lang) => {
                setLanguageInMemory(lang);
                const est = makeSeededEstimator();
                const configs = makeConfigs();
                const quotaSummary = makeQuotaSummary();
                const groups = selectMonitorQuotaGroups(configs, 'MODEL_PLACEHOLDER_M535', quotaSummary);

                const wideCard = buildQuotaCard(groups, {
                    quotaWindowMode: 'tightest',
                    quotaDirectionMode: 'remaining',
                    quotaCapEstimator: est,
                    account: 'alice.secret@example.com',
                    displayCurrency: 'USD',
                    viewportWidthPx: 900,
                    now: REF_NOW,
                });

                expect(wideCard).toContain('data-quota-cap-window="5h"');
                expect(wideCard).toContain('data-quota-cap-window="7d"');
                expect(wideCard).toContain('data-quota-cap-provenance="live_cycle"');
                expect(wideCard).toContain('data-quota-cap-provenance="pinned_baseline"');
                expect(wideCard).toContain('data-quota-cap-baseline="shrunk"');
                expect(wideCard).toContain('~$39.00');
                expect(wideCard).toContain('~$160.00');
                expect(wideCard).toContain('~$18.00');
                expect(wideCard).toContain('~$60.00');
                // Rich popover includes Δcost / Δquota, dominant model, cache hit %, and disclaimer
                expect(wideCard).toContain('Δcost / Δquota: $3.90 / 10.0%');
                expect(wideCard).toContain('Gemini 4 Neon');
                expect(wideCard).toContain('81%');
                if (lang !== 'zh') {
                    expect(wideCard).toContain('Reference API-equivalent estimate only');
                } else {
                    expect(wideCard).toContain('仅为 API 等效配额参考估值');
                }

                // Narrow <=360px hides secondary family list & compacts cap text
                const narrowOv = buildOverviewTabContent(
                    null,
                    configs,
                    makeUserInfo(),
                    15,
                    { state: 'idle' },
                    REF_NOW,
                    {
                        quotaSummary,
                        quotaCapEstimator: est,
                        account: 'alice.secret@example.com',
                        viewportWidthPx: 340,
                    },
                );
                expect(narrowOv).toContain('overview-quota is-narrow-360');
                expect(narrowOv).not.toContain('overview-model-families');
                expect(narrowOv).toContain('~$35.10 / ~$39.00');
                expect(getOverviewStyles()).toContain('@media (max-width: 360px)');
            },
        );
    });

    describe('3. Models & Quotas Tab (webview-models-tab.ts & webview-profile-tab.ts)', () => {
        it('renders provenance pills, baseline badges, Pin/Unpin buttons, agy usage calibrate button, mix-shift note, and Cycle Quota History table', () => {
            // Trigger a mix-shift on Gemini 7d by adding two historical cycles with Claude/different cache hit
            const histEst = makeSeededEstimator('alice.secret@example.com');
            const g7Ep1 = Date.parse('2026-11-19T10:30:00.000Z');
            const g7Ep2 = Date.parse('2026-11-26T10:30:00.000Z');
            const mixEst = new QuotaCapEstimator();
            for (const [ep, cost] of [[g7Ep1, 20], [g7Ep2, 21]] as const) {
                mixEst.observe({
                    account: 'alice.secret@example.com',
                    pool: 'gemini',
                    window: '7d',
                    remainingFraction: 1.0,
                    resetEpoch: ep,
                    isFreshReset: true,
                    observedAtMs: ep - 100_000,
                });
                mixEst.observe({
                    account: 'alice.secret@example.com',
                    pool: 'gemini',
                    window: '7d',
                    remainingFraction: 0.90,
                    resetEpoch: ep,
                    observedAtMs: ep - 50_000,
                    costUsdDelta: cost,
                    localCallCount: 10,
                    inputTokensDelta: 90_000,
                    cacheReadTokensDelta: 10_000,
                    dominantModelHint: 'gemini-4-neon',
                });
            }
            // Live cycle with 85% cache hit (+75% shift >= 20%) and higher cap ($30 / 0.10 = $300 vs $205 median)
            mixEst.observe({
                account: 'alice.secret@example.com',
                pool: 'gemini',
                window: '7d',
                remainingFraction: 1.0,
                resetTime: RESET_7D,
                isFreshReset: true,
                observedAtMs: REF_NOW - 10_000,
            });
            mixEst.observe({
                account: 'alice.secret@example.com',
                pool: 'gemini',
                window: '7d',
                remainingFraction: 0.90,
                resetTime: RESET_7D,
                observedAtMs: REF_NOW,
                costUsdDelta: 30,
                localCallCount: 12,
                inputTokensDelta: 15_000,
                cacheReadTokensDelta: 85_000,
                dominantModelHint: 'gemini-4-neon',
            });

            for (const lang of ['en', 'zh', 'both'] as const) {
                setLanguageInMemory(lang);
                const html = buildModelsTabContent(makeUserInfo(), makeConfigs(), {
                    quotaSummary: makeQuotaSummary(),
                    quotaCapEstimator: histEst,
                    account: 'alice.secret@example.com',
                    agyUsageCliStatus: {
                        inFlight: false,
                        lastRunAtMs: REF_NOW - 5_000,
                        lastSuccessAtMs: REF_NOW - 5_000,
                        cooldownRemainingMs: 0,
                        lastStatus: 'ok',
                        accountVerified: false,
                    },
                });

                // Provenance pills & Pin / Unpin controls
                expect(html).toContain('data-action="pinQuotaCapBaseline" data-pool="gemini" data-window="5h"');
                expect(html).toContain('data-action="unpinQuotaCapBaseline" data-pool="premium" data-window="5h"');
                expect(html).toContain('data-quota-cap-provenance="live_cycle" data-quota-cap-confidence="calibrated"');
                expect(html).toContain('data-quota-cap-provenance="live_cycle" data-quota-cap-confidence="preliminary"');
                expect(html).toContain('data-quota-cap-provenance="pinned_baseline"');
                expect(html).toContain('data-action="calibrateAgyUsage"');
                expect(html).toContain(t('quota.agyUsage.unverifiedAccount', lang));

                // Collapsible Cycle Quota History per pool + settled cycle rows
                expect(html).toContain('class="model-quota-details quota-cycle-history-details"');
                expect(html).toContain(tHtml('quota.cycleHistoryTitle', lang));
                expect(html).toContain('~$50.00');
                expect(html).toContain('~$52.00');
                expect(html).toContain('20.0%');
                expect(html).toContain('Gemini 4 Neon');
            }

            // Mix-shift attribution note rendered in grid
            setLanguageInMemory('en');
            const mixGridHtml = buildModelQuotaGrid(makeConfigs(), {
                quotaSummary: makeQuotaSummary({ gemini7d: 0.90 }),
                quotaCapEstimator: mixEst,
                account: 'alice.secret@example.com',
            });
            expect(mixGridHtml).toContain('data-quota-cap-baseline="mix_shift_likely"');
            expect(mixGridHtml).toContain('data-quota-mix-note="true"');
            expect(mixGridHtml).toContain(tHtml('quota.baseline.mixCacheNote', 'en'));
        });
    });

    describe('4. Usage & Cost ROI/Export, Settings, Account Popover & /context Report', () => {
        it('surfaces 5h & 7d pool caps in #calPlanRoiAdvanced + JSON/MD exports, Settings toggle, Account popover & /context report', () => {
            const est = makeSeededEstimator('alice.secret@example.com');
            const usage = { calls: 5, inputTokens: 50_000, outputTokens: 10_000, thinkingTokens: 2_000,
                cacheReadTokens: 100_000, cacheCreationTokens: 0, estimatedCost: 4.5, credits: 2 };
            const cliDays = [{
                ...usage, date: '2026-12-04', sessions: 1, surface: 'cli' as const, totalTokens: 160_000,
                models: { 'gemini-4-neon': { ...usage, avgTTFT: 0.8, cacheHitRate: 0.6 } },
            }];

            const calHtml = buildCalendarTabContent(undefined, 2026, 12, {
                cliDays,
                now: REF_NOW,
                currency: 'CAD',
                subscription: { planId: 'google-ai-ultra-20x', monthlyFee: 199.99, feeCurrency: 'USD' },
                quotaCapEstimator: est,
                account: 'alice.secret@example.com',
                language: 'both',
            });
            expect(calHtml).toContain('id="calPlanRoiAdvanced"');
            expect(calHtml).toContain('data-cal-quota-caps="true"');
            expect(calHtml).toContain('~CA$53.82'); // $39 * 1.38 CAD

            const exported = buildCalendarExportData(undefined, 2026, 12, {
                cliDays,
                now: REF_NOW,
                currency: 'CAD',
                subscription: { planId: 'google-ai-ultra-20x', monthlyFee: 199.99, feeCurrency: 'USD' },
                quotaCapEstimator: est,
                account: 'alice.secret@example.com',
            });
            const parsedJson = JSON.parse(exported.json);
            expect(parsedJson.summary.estimatedCostUsd).toBe(4.5);
            expect(parsedJson.summary.quotaPoolCaps.gemini.fiveHour.impliedCapUsd).toBeCloseTo(39, 2);
            expect(parsedJson.summary.quotaPoolCaps.gemini.fiveHour.formattedCap).toBe('~CA$53.82');
            expect(parsedJson.summary.quotaPoolCaps.gemini.disclaimer).toBe(QUOTA_CAP_DISCLAIMER_EN);
            expect(exported.markdown).toContain('## Estimated Quota Pool Caps');
            expect(exported.markdown).toContain('~CA$53.82');

            // Settings tab showQuotaValue toggle
            expect(normalizeMonitorDocumentSettings({}).showQuotaValue).toBeUndefined();
            expect(normalizeMonitorDocumentSettings({ showQuotaValue: true }).showQuotaValue).toBe(true);
            const stgHtml = buildSettingsContent([], undefined, undefined, {
                surface: 'app-sidecar',
                settings: { showQuotaValue: true },
            });
            expect(stgHtml).toContain('id="toggleShowQuotaValue"');
            expect(stgHtml).toContain('data-app-setting="showQuotaValue"');
            expect(stgHtml).toContain('checked');

            // Topbar Account Popover
            const snapshots: AccountSnapshot[] = [{
                email: 'alice.secret@example.com',
                accountHandle: 'acct-0',
                name: 'Alice Secret',
                planName: 'Ultra',
                tierName: 'Google AI Ultra',
                earliestResetTime: RESET_5H,
                allResetTimes: [RESET_5H],
                resetPools: [{
                    pool: 'gemini',
                    resetTime: RESET_5H,
                    modelLabels: ['Gemini 4 Neon'], modelIds: ['MODEL_PLACEHOLDER_M535'],
                    hasUsage: true,
                    remainingPercent: 90,
                }],
                isActive: true,
                lastSeen: '2026-12-04T10:29:00.000Z',
            }];
            const acctHtml = buildAccountStatusPanel(snapshots, {}, {
                privacyMasked: true,
                quotaCapEstimator: est,
                displayCurrency: 'USD',
            });
            expect(acctHtml).toContain('data-acct-quota-caps="true"');
            expect(acctHtml).toContain('~$35.10 / ~$39.00');
            expect(acctHtml).not.toContain('alice.secret@example.com');

            // /context text report
            const breakdownSnap: ContextBreakdownSnapshot = {
                model: 'gemini-4-neon',
                modelDisplayName: 'Gemini 4 Neon',
                usedTokens: 42_000,
                effectiveBudgetTokens: 200_000,
                nativeLimitTokens: 1_000_000,
                hasDualCap: true,
                effectivePct: 21,
                nativePct: 4.2,
                measurementState: 'measured',
                attributionSource: 'prompt_sections',
                segments: [],
                compactionCheckpoints: [],
                largestItems: [],
                stepCount: 8,
                hasPromptSections: true,
            };
            const report = formatContextTextReport({
                snapshot: breakdownSnap,
                quotaSummary: [{
                    poolName: 'Gemini',
                    remainingPct: 90,
                    impliedValueLabel: '~$35.10 left / ~$39.00 est.',
                    baselineLabel: '-24% ↓',
                    resetCountdown: '4h',
                }],
            }, 'en');
            expect(report).toContain('Gemini: 90% | ~$35.10 left / ~$39.00 est. | -24% ↓ | resets in 4h');
        });
    });

    describe('5. Native Ambient HUD (src/webview-document.ts)', () => {
        it('always renders 5h/7d pool caps in #nativeHudDrawer and appends · ~$35 on Quota chip only when showQuotaValue=true on wide viewports', () => {
            const est = makeSeededEstimator('alice.secret@example.com');
            const configs = makeConfigs();
            const quotaSummary = makeQuotaSummary({ gemini5h: 0.90, premium7d: 0.95 });

            // showQuotaValue = false: drawer shows caps, chip omits · ~$35
            const hudOff = buildNativeHudHtml({
                usage: null,
                modelConfigs: configs,
                quotaSummary,
                quotaCapEstimator: est,
                account: 'alice.secret@example.com',
                showQuotaValue: false,
                viewportWidthPx: 900,
                now: REF_NOW,
            });
            expect(hudOff).toContain('data-hud-quota-caps="true"');
            expect(hudOff).toContain('Gemini: 5h ~$35.10 / ~$39.00');
            expect(hudOff).not.toContain('data-hud-quota-value="true"');

            // showQuotaValue = true on wide viewport: chip appends · ~$35
            const hudOnWide = buildNativeHudHtml({
                usage: null,
                modelConfigs: configs,
                quotaSummary,
                quotaCapEstimator: est,
                account: 'alice.secret@example.com',
                showQuotaValue: true,
                viewportWidthPx: 900,
                now: REF_NOW,
            });
            expect(hudOnWide).toContain('data-hud-quota-caps="true"');
            expect(hudOnWide).toContain('data-hud-quota-value="true"> · ~$35</span>');

            // showQuotaValue = true on narrow <=480px viewport: chip omits inline dollar suffix
            const hudOnNarrow = buildNativeHudHtml({
                usage: null,
                modelConfigs: configs,
                quotaSummary,
                quotaCapEstimator: est,
                account: 'alice.secret@example.com',
                showQuotaValue: true,
                viewportWidthPx: 360,
                now: REF_NOW,
            });
            expect(hudOnNarrow).toContain('data-hud-quota-caps="true"');
            expect(hudOnNarrow).not.toContain('data-hud-quota-value="true"');
            expect(getEditorialStyles()).toContain('body .native-hud-chip-cap { display: none; }');

            // Full document shell threads quotaCapEstimator into overview, models, calendar, accountPopover & nativeHud
            const fullDoc = buildMonitorDocumentHtml({
                surface: 'app-sidecar',
                modelConfigs: configs,
                quotaSummary,
                userInfo: makeUserInfo(),
                accountSnapshots: [{
                    email: 'alice.secret@example.com',
                    accountHandle: 'acct-0',
                    name: 'Alice Secret',
                    planName: 'Ultra',
                    tierName: 'Google AI Ultra',
                    earliestResetTime: RESET_5H,
                    allResetTimes: [RESET_5H],
                    resetPools: [],
                    isActive: true,
                    lastSeen: '2026-12-04T10:29:00.000Z',
                }],
                quotaCapEstimator: est,
                showQuotaValue: true,
                viewportWidthPx: 920,
                now: REF_NOW,
            });
            expect(fullDoc).toContain('data-hud-quota-value="true"');
            expect(fullDoc).toContain('data-action="pinQuotaCapBaseline"');
            expect(fullDoc).toContain('data-acct-quota-caps="true"');
        });
    });

    describe('6. Webview Client Interactivity (IDE postMessage + App Sidecar Bridge + Morph Persistence)', () => {
        afterEach(() => { vi.unstubAllGlobals(); });

        function extractBootstrapConfig(buildId: string) {
            const script = getScript({ buildId });
            const marker = 'mountWebviewClient(';
            const idx = script.lastIndexOf(marker);
            expect(idx).toBeGreaterThan(0);
            const jsonText = script.slice(idx + marker.length, script.lastIndexOf(');})();'));
            return JSON.parse(jsonText);
        }

        function mountTestClient(mode: 'ide' | 'sidecar', buildId: string) {
            const doc = new MiniDoc();
            doc.body.setAttribute('data-acm-surface', mode === 'sidecar' ? 'app-sidecar' : 'ide');
            doc.body.setAttribute('data-lang', 'en');
            doc.body.setAttribute('data-primary-lang', 'en');
            doc.body.setAttribute('data-view-lang', 'en');
            doc.body.setAttribute('data-active-tab', 'overview');
            doc.body.setAttribute('data-privacy-default', 'true');
            doc.body.setAttribute('data-privacy-masked', 'true');

            const topbar = doc.createElement('div');
            topbar.className = 'panel-topbar';
            doc.body.appendChild(topbar);
            const tabBar = doc.createElement('nav');
            tabBar.setAttribute('id', 'tabBar');
            tabBar.setAttribute('role', 'tablist');
            topbar.appendChild(tabBar);
            for (const id of CANONICAL_MAIN_TABS) {
                const b = doc.createElement('button');
                b.setAttribute('id', `tabBtn-${id}`);
                b.setAttribute('data-tab', id);
                tabBar.appendChild(b);
            }

            const main = doc.createElement('main');
            main.setAttribute('id', 'monitor-content');
            doc.body.appendChild(main);

            const gmPane = doc.createElement('div');
            gmPane.setAttribute('id', 'tab-gm');
            gmPane.className = 'tab-pane';
            const slotGm = doc.createElement('div');
            slotGm.setAttribute('id', 'slot-gm');
            slotGm.onInnerHtmlAssigned = (_html, el) => {
                // Simulate fresh server-rendered Recent Calls card defaulting back to data-rc-scope="today"
                buildRecentCallsDomSubtree(doc, el);
            };
            buildRecentCallsDomSubtree(doc, slotGm);
            gmPane.appendChild(slotGm);
            main.appendChild(gmPane);

            const modelsPane = doc.createElement('div');
            modelsPane.setAttribute('id', 'tab-models');
            modelsPane.className = 'tab-pane';

            const pinBtn = doc.createElement('button');
            pinBtn.setAttribute('id', 'pinGemini5hBtn');
            pinBtn.setAttribute('data-action', 'pinQuotaCapBaseline');
            pinBtn.setAttribute('data-pool', 'gemini');
            pinBtn.setAttribute('data-window', '5h');
            pinBtn.setAttribute('aria-pressed', 'false');
            const pinSpan = doc.createElement('span');
            pinSpan.textContent = 'Pin Baseline';
            pinBtn.appendChild(pinSpan);
            modelsPane.appendChild(pinBtn);

            const calBtn = doc.createElement('button');
            calBtn.setAttribute('id', 'calibrateAgyUsageBtn');
            calBtn.setAttribute('data-action', 'calibrateAgyUsage');
            const calSpan = doc.createElement('span');
            calSpan.textContent = 'Calibrate via agy usage';
            calBtn.appendChild(calSpan);
            modelsPane.appendChild(calBtn);

            const calStatus = doc.createElement('span');
            calStatus.setAttribute('id', 'agyUsageCalibrateStatus');
            modelsPane.appendChild(calStatus);
            main.appendChild(modelsPane);

            const stgPane = doc.createElement('div');
            stgPane.setAttribute('id', 'tab-settings');
            stgPane.className = 'tab-pane';
            const showQvCb = doc.createElement('input');
            showQvCb.type = 'checkbox';
            showQvCb.setAttribute('id', 'toggleShowQuotaValue');
            showQvCb.setAttribute('data-app-setting', 'showQuotaValue');
            showQvCb.setAttribute('data-feedback-id', 'telemetryMetricsFeedback');
            stgPane.appendChild(showQvCb);
            const fb = doc.createElement('span');
            fb.setAttribute('id', 'telemetryMetricsFeedback');
            stgPane.appendChild(fb);
            main.appendChild(stgPane);

            const liveRegion = doc.createElement('div');
            liveRegion.setAttribute('id', 'acmLiveRegion');
            doc.body.appendChild(liveRegion);

            const posted: Array<Record<string, unknown>> = [];
            const bridgeActions: Array<Record<string, unknown>> = [];
            let resolvePendingCalibrate: ((res: Record<string, unknown>) => void) | null = null;
            let stateObj: Record<string, unknown> = {};
            const winListeners = new Map<string, Array<(e: any) => void>>();

            const win: Record<string, any> = {
                document: doc,
                Element: MiniEl,
                Node: MiniEl,
                innerWidth: 960,
                innerHeight: 720,
                scrollY: 0,
                scrollTo: () => {},
                location: { origin: 'http://127.0.0.1:43210', href: 'http://127.0.0.1:43210/panel', search: '', hash: '' },
                navigator: { clipboard: { writeText: async () => {} } },
                requestAnimationFrame: (cb: () => void) => cb(),
                setTimeout: () => 1,
                clearTimeout: () => {},
                acquireVsCodeApi: () => ({
                    getState: () => stateObj,
                    setState: (next: Record<string, unknown>) => { stateObj = next; },
                    postMessage: (m: Record<string, unknown>) => { posted.push(m); },
                }),
                addEventListener: (type: string, fn: (e: any) => void) => {
                    const arr = winListeners.get(type) || [];
                    arr.push(fn);
                    winListeners.set(type, arr);
                },
                removeEventListener: (type: string, fn: (e: any) => void) => {
                    const arr = winListeners.get(type);
                    if (!arr) { return; }
                    const idx = arr.indexOf(fn);
                    if (idx >= 0) { arr.splice(idx, 1); }
                },
                dispatchWin: (type: string, data: Record<string, unknown>) => {
                    for (const fn of winListeners.get(type) || []) {
                        fn({ type, origin: 'http://127.0.0.1:43210', source: win, data });
                    }
                },
            };
            win.window = win;

            if (mode === 'sidecar') {
                win.__ACM_BRIDGE__ = {
                    surface: 'app-sidecar',
                    isTrustedHostEvent: () => true,
                    asVsCodeApi: () => ({
                        getState: () => stateObj,
                        setState: (next: Record<string, unknown>) => { stateObj = next; },
                        postMessage: (m: Record<string, unknown>) => { bridgeActions.push(m); },
                    }),
                    sendAction: (payload: Record<string, unknown>) => {
                        bridgeActions.push(payload);
                        if (payload.command === 'calibrateAgyUsage') {
                            return new Promise<Record<string, unknown>>((resolve) => {
                                resolvePendingCalibrate = resolve;
                            });
                        }
                        return Promise.resolve({ ok: true });
                    },
                };
            }

            vi.stubGlobal('window', win);
            vi.stubGlobal('document', doc);
            vi.stubGlobal('Element', MiniEl);
            vi.stubGlobal('Node', MiniEl);

            const cfg = extractBootstrapConfig(buildId);
            const handle = mountWebviewClient(cfg);
            return {
                doc,
                win,
                posted,
                bridgeActions,
                handle,
                getState: () => stateObj,
                resolveCalibrate: (res: Record<string, unknown>) => resolvePendingCalibrate?.(res),
            };
        }

        it('wires toggleRecentCallsScope (persisting across DOM morph), pin/unpin baseline, calibrateAgyUsage & showQuotaValue in IDE and App Sidecar', async () => {
            // ── A. IDE Webview mode (vscode.postMessage) ──
            const ide = mountTestClient('ide', 'test-ide-v1184');

            // Initially scope='today' hides cross-day row
            expect(ide.doc.getElementById('rcRowCrossDay')!.hidden).toBe(true);
            expect(ide.doc.getElementById('rcRowToday')!.hidden).toBe(false);

            // Click 'all' scope pill -> reveals cross-day row, updates radio & ledger attr, hides empty-today banner
            ide.doc.getElementById('rcScopeBtnAll')!.dispatch('click');
            expect(ide.doc.getElementById('recentCallsLedger')!.getAttribute('data-rc-scope')).toBe('all');
            expect(ide.doc.getElementById('rcScopeAllRadio')!.checked).toBe(true);
            expect(ide.doc.getElementById('rcScopeTodayRadio')!.checked).toBe(false);
            expect(ide.doc.getElementById('rcRowCrossDay')!.hidden).toBe(false);
            expect(ide.doc.getElementById('rcEmptyTodayBanner')!.hidden).toBe(true);
            expect(ide.getState().recentCallsScope).toBe('all');

            // Simulate host incremental DOM morph replacing slot-gm HTML (which defaults back to 'today')
            ide.win.dispatchWin('message', {
                command: 'updateTabs',
                tabs: { gm: '<div id="recentCallsLedger">morphed</div>' },
            });
            // Preference 'all' MUST survive the DOM morph!
            expect(ide.doc.getElementById('recentCallsLedger')!.getAttribute('data-rc-scope')).toBe('all');
            expect(ide.doc.getElementById('rcScopeAllRadio')!.checked).toBe(true);
            expect(ide.doc.getElementById('rcRowCrossDay')!.hidden).toBe(false);

            // Pin & Unpin baseline in IDE mode
            const idePinBtn = ide.doc.getElementById('pinGemini5hBtn')!;
            idePinBtn.dispatch('click');
            expect(ide.posted).toContainEqual({
                command: 'pinQuotaCapBaseline',
                type: 'pinQuotaCapBaseline',
                pool: 'gemini',
                window: '5h',
            });
            expect(idePinBtn.getAttribute('data-action')).toBe('unpinQuotaCapBaseline');
            expect(idePinBtn.getAttribute('aria-pressed')).toBe('true');

            idePinBtn.dispatch('click');
            expect(ide.posted).toContainEqual({
                command: 'unpinQuotaCapBaseline',
                type: 'unpinQuotaCapBaseline',
                pool: 'gemini',
                window: '5h',
            });
            expect(idePinBtn.getAttribute('data-action')).toBe('pinQuotaCapBaseline');

            // Calibrate via agy usage in IDE mode (busy while running -> cleared on host result message)
            const ideCalBtn = ide.doc.getElementById('calibrateAgyUsageBtn')!;
            ideCalBtn.dispatch('click');
            expect(ide.posted).toContainEqual({
                command: 'calibrateAgyUsage',
                type: 'calibrateAgyUsage',
            });
            expect(ideCalBtn.disabled).toBe(true);
            expect(ideCalBtn.getAttribute('aria-busy')).toBe('true');

            ide.win.dispatchWin('message', {
                command: 'calibrateAgyUsageResult',
                ok: true,
                status: 'ok',
            });
            expect(ideCalBtn.disabled).toBe(false);
            expect(ideCalBtn.getAttribute('aria-busy')).toBeNull();
            expect(ide.doc.getElementById('agyUsageCalibrateStatus')!.getAttribute('data-agy-cli-status')).toBe('ok');

            // showQuotaValue setting toggle + syncSettingsControls
            const ideQvCb = ide.doc.getElementById('toggleShowQuotaValue')!;
            ideQvCb.checked = true;
            ideQvCb.dispatch('change');
            expect(ide.posted).toContainEqual({
                command: 'setAppSetting',
                type: 'updateSetting',
                key: 'showQuotaValue',
                value: true,
            });
            ide.win.dispatchWin('message', {
                command: 'syncSettingsControls',
                showQuotaValue: false,
            });
            expect(ideQvCb.checked).toBe(false);
            ide.handle.unmount();

            // ── B. App Sidecar mode (__ACM_BRIDGE__.sendAction) ──
            const app = mountTestClient('sidecar', 'test-app-v1184');
            const appPinBtn = app.doc.getElementById('pinGemini5hBtn')!;
            appPinBtn.dispatch('click');
            await Promise.resolve();
            expect(app.bridgeActions).toContainEqual({
                command: 'pinQuotaCapBaseline',
                type: 'pinQuotaCapBaseline',
                pool: 'gemini',
                window: '5h',
            });
            expect(appPinBtn.getAttribute('data-action')).toBe('unpinQuotaCapBaseline');

            const appCalBtn = app.doc.getElementById('calibrateAgyUsageBtn')!;
            appCalBtn.dispatch('click');
            expect(appCalBtn.disabled).toBe(true);
            expect(appCalBtn.getAttribute('aria-busy')).toBe('true');
            expect(app.bridgeActions).toContainEqual({
                command: 'calibrateAgyUsage',
                type: 'calibrateAgyUsage',
            });

            app.resolveCalibrate({ ok: true, status: 'ok', cooldownRemainingMs: 0 });
            await Promise.resolve();
            await Promise.resolve();
            expect(appCalBtn.disabled).toBe(false);
            expect(appCalBtn.getAttribute('aria-busy')).toBeNull();

            const appQvCb = app.doc.getElementById('toggleShowQuotaValue')!;
            appQvCb.checked = true;
            appQvCb.dispatch('change');
            expect(app.bridgeActions).toContainEqual({
                command: 'setAppSetting',
                type: 'updateSetting',
                key: 'showQuotaValue',
                value: true,
            });
            app.handle.unmount();
        });
    });
});

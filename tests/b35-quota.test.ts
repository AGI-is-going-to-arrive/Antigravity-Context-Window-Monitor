import { afterEach, describe, expect, it } from 'vitest';
import { getLanguage, setLanguageInMemory, t } from '../src/i18n-core';
import { buildQuotaCapUiSummary } from '../src/monitor-overview';
import type { QuotaWindowSummary, UserQuotaSummary } from '../src/models';
import { buildAccountStatusPanel, type AccountSnapshot } from '../src/webview-account-popover';
import { buildModelsTabContent } from '../src/webview-models-tab';
import type { WeeklyQuotaRunwayEstimate } from '../src/quota-runway';
import { buildModelQuotaGrid, resolveQuotaUsedBarVisual } from '../src/webview-profile-tab';

const originalLanguage = getLanguage();
afterEach(() => setLanguageInMemory(originalLanguage));
const nowMs = Date.UTC(2030, 1, 10);
function windows(short: number | null, week: number | null): UserQuotaSummary {
    const win = (window: string, remainingFraction: number | null, hours: number): QuotaWindowSummary => {
        const resetAt = nowMs + hours * 3_600_000;
        return { window, remainingFraction, resetAt, resetTime: new Date(resetAt).toISOString(), displayName: window, bucketId: window };
    };
    return { groups: [{ pool: 'gemini', displayName: 'Gemini', buckets: [],
        fiveHour: win('5h', short, 4), weekly: win('weekly', week, 42) }] };
}

describe('Quota reading and estimate disclosure', () => {
    it.each(['remaining', 'used'] as const)('keeps both windows, labels, scale and clock in sync in %s mode', mode => {
        setLanguageInMemory('en');
        const html = buildModelQuotaGrid([], { nowMs, quotaDirectionMode: mode, quotaSummary: windows(1, 0.37) });
        const left = mode === 'remaining';
        expect(html).toContain('data-quota-effective-window="7d"');
        expect(html).not.toContain('class="model-card-pct');
        expect([...html.matchAll(/class="quota-dual-pct-val">([^<]*)/g)].map(m => m[1]))
            .toEqual(left ? ['100%', '37%'] : ['0%', '63%']);
        expect(html).toContain(`width:${left ? 100 : 0}%;background:var(--ed-short)`);
        expect(html).toContain(`width:${left ? 37 : 63}%;background:var(--ed-week)`);
        expect(html).toContain(`aria-valuenow="${left ? 37 : 63}"`);
        expect(html).toContain(`data-elapsed-pct="20.0" style="left:${left ? 80 : 20}.0%`);
        expect(html).toContain(`data-elapsed-pct="75.0" style="left:${left ? 25 : 75}.0%`);
    });

    it('distinguishes missing, invalid, exhausted and tiny positive values', () => {
        setLanguageInMemory('en');
        const summary = windows(0, null);
        delete summary.groups[0].weekly;
        const html = buildModelQuotaGrid([], { quotaSummary: summary, nowMs });
        expect(html.match(/aria-valuenow=/g)).toHaveLength(1);
        expect(html).toContain('aria-valuenow="0"');
        expect(html).toContain('is-unknown">Unknown');
        expect(html).toContain('Reset time unavailable');
        expect(html).toContain('Used ≥85%');
        const tiny = buildModelQuotaGrid([], { quotaSummary: windows(0.00001, 1.1), nowMs });
        expect(tiny).toContain('&lt;1%');
        expect(tiny).not.toContain('aria-valuenow="0"');
        expect(tiny).toContain('quota-bar-wrap is-unknown');
        expect(buildModelQuotaGrid([])).toContain('Waiting for model quota data.');
    });

    it('classifies unrounded usage in cards, table and popover', () => {
        const quotaSummary = windows(0.35001, 0.15001);
        for (const quotaView of ['cards', 'table'] as const) {
            const html = buildModelQuotaGrid([], { quotaSummary, quotaView, a11yPatternOverlay: true });
            expect(html).toContain('var(--ed-short)');
            expect(html).toContain('var(--ed-warn)');
            expect(html).not.toContain('var(--ed-danger)');
            expect(html).toContain('acm-pat-warn-hatch');
            expect(html).not.toContain('url(#acm-pat-solid)');
        }
        expect(resolveQuotaUsedBarVisual(35).barTone).toBe('is-warn');
        expect(resolveQuotaUsedBarVisual(15, '7d').barTone).toBe('is-attention');
        const snapshot: AccountSnapshot = {
            email: 'secret@example.invalid', name: 'secret', tierName: '', planName: '', isActive: true, lastSeen: '',
            earliestResetTime: '', allResetTimes: [], resetPools: [35.1, 15.1, 0, undefined].map(remainingPercent => ({
                modelLabels: ['A', 'B', 'C', '<D>'], modelIds: [], resetTime: '', remainingPercent,
            })),
        };
        const panel = buildAccountStatusPanel([snapshot], {}, { quotaDirectionMode: 'used', privacyMasked: true });
        expect(panel).toContain('width:64.9%;background:var(--ed-short)');
        expect(panel).toContain('width:84.9%;background:var(--ed-warn)');
        expect(panel).toContain('width:100%;background:var(--ed-danger)');
        expect(panel).toContain('acct-quota-pct is-unknown');
        expect(panel).toContain('</summary>&lt;D&gt;</details>');
        expect(panel).not.toMatch(/secret|<D>/);
    });

    it('offers independent disclosures and keeps weekly history even with twelve later short periods', () => {
        setLanguageInMemory('zh');
        const quotaSummary = windows(0.62, 0.53);
        const cap = buildQuotaCapUiSummary(null, { quotaSummary });
        const pool = cap.pools.gemini;
        const cycle = {
            resetEpoch: 1, settledAtMs: 1, settledTimeText: '12/18', pairedCostUsd: 1, pairedBurnFraction: .1,
            burnPctText: '10%', impliedCapUsd: 10, formattedCap: '~$10', formattedPairedCost: '$1',
            confidence: 'calibrated', cacheHitPct: null, cacheHitText: '—', outputSharePct: null,
            dominantModel: null, dominantModelLabel: '<weekly>', contaminated: null,
        } as const;
        pool.weekly.settledCycles = [cycle];
        pool.fiveHour.settledCycles = Array.from({ length: 12 }, (_, i) => ({
            ...cycle, settledAtMs: i + 2, dominantModelLabel: 'short',
        }));
        const html = buildModelQuotaGrid([], { quotaSummary, quotaCapSummary: cap });
        expect(html).toContain('查看 Gemini 历史');
        expect(html).toContain('Gemini · ' + t('quota.cycleHistoryTitle'));
        expect(html).toContain('实测的是配额变动');
        expect(html).toContain('保存为参考值');
        expect(html).toMatch(/<details id="quota-models-gemini">[\s\S]*?<\/details>\s*<details class="model-quota-details quota-cycle-history-details"/);
        expect(html.match(/data-cycle-window=/g)).toHaveLength(13);
        expect(html).toContain('data-label="主力模型">&lt;weekly&gt;');
    });

    it('does not report exhaustion when a weekly forecast lacks a reset time', () => {
        setLanguageInMemory('en');
        const forecast: WeeklyQuotaRunwayEstimate = {
            account: 'acct', pool: 'gemini', window: '7d', resetEpoch: 0, status: 'reset_time_unknown',
            burnRatePctPerActiveHour: 2, avgActiveHoursPerDay: 2, projectedDailyBurnPct: 4,
            estRemainingActiveHours: 10, estExhaustMs: null, timeToResetMs: null, latestRemainingFraction: .2,
            coverage: { activeHours: 6, activeHourBuckets: 8, activeDays: 3, observedSpanHours: 55,
                minActiveHours: 2, minActiveDays: 2, minSpanHours: 24, meetsThreshold: true },
            dailySummaries: [], offlineGapCount: 0, fractionalResetCount: 0, epochsConsidered: 1,
        };
        const html = buildModelsTabContent(null, [], { weeklyRunways: [forecast] });
        expect(html).toContain('data-weekly-status="reset_time_unknown">Reset time unavailable');
        expect(html).not.toContain('Exhausted');
    });

    it('keeps the local command in help and technical copy, and preserves unverified status', () => {
        setLanguageInMemory('zh');
        const agyUsageCliStatus = { lastStatus: 'ok', accountVerified: true };
        const plain = buildModelQuotaGrid([], { agyUsageCliStatus, copyRegister: 'plain' });
        expect(plain).toContain('>核对最新配额</span>');
        expect(plain).toContain('>已核对</span>');
        expect(plain).toMatch(/id="q-check-help"[\s\S]*?agy usage --json[\s\S]*?不重置配额/);
        const technical = buildModelQuotaGrid([], { agyUsageCliStatus, copyRegister: 'technical' });
        expect(technical).toMatch(/<span>[^<]*agy usage[^<]*<\/span>/);
        const unverified = buildModelQuotaGrid([], { agyUsageCliStatus: { ...agyUsageCliStatus, accountVerified: false } });
        expect(unverified).toContain(t('quota.agyUsage.unverifiedAccount'));
        expect(unverified).not.toContain('>已核对</span>');
    });
});

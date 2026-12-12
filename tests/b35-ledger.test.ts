import { afterEach, describe, expect, it } from 'vitest';
import { aggregateCliCallsByDay, buildCalendarExportCsv } from '../src/cli-usage-scanner';
import { DailyStore, type GMModelCycleStats } from '../src/daily-store';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { buildPricingTabContent } from '../src/pricing-panel';
import { PricingStore } from '../src/pricing-store';
import { buildCalendarDashboardContent, buildCalendarExportData, buildCalendarTabContent } from '../src/webview-calendar-tab';

const now = new Date(2026, 10, 27, 12);
const days = ['2026-11-25', '2026-11-26', '2026-11-27'];
const date = days[2];
const base = { now, sourceFilter: 'ide', language: 'en', selectedDate: date } as const;
const initial = getLanguage();
afterEach(() => { setLanguageInMemory(initial); });

function ledger() {
    const model = (inputTokens: number, estimatedCost?: number): GMModelCycleStats => ({
        calls: 1, credits: 0, inputTokens, outputTokens: 1, thinkingTokens: 0, estimatedCost,
        avgTTFT: .4, cacheHitRate: 0, cacheReadTokens: 0,
    });
    const store = new DailyStore();
    store.restoreSnapshot({ version: 1, records: Object.fromEntries(days.map(day => [day, {
        date: day, cycles: [{
            startTime: day + 'T01:00:00Z', endTime: day + 'T02:00:00Z', surface: 'ide' as const,
            totalReasoning: 0, totalToolCalls: 0, totalErrors: 0, estSteps: 1,
            totalInputTokens: 9997, totalOutputTokens: 3, modelNames: [], gmTotalCalls: 3,
            estimatedCost: 4, gmModelStats: { A: model(1, 3), B: model(2, 1), C: model(9994) },
        }],
    }])) });
    return store;
}

describe('B35 calendar and pricing scopes', () => {
    it('keeps the full range despite an open day and pins each day action to one date', () => {
        const store = ledger();
        const html = buildCalendarDashboardContent(store, 2026, 11, base);
        expect(html).toContain('data-surface-filter="ide" data-start-date="2025-12-01" data-end-date="2026-11-27"');
        expect(html).toContain('Daily totals · IDE · 2025-12-01 – 2026-11-27');
        const panel = html.slice(html.indexOf('id="cal-detail-' + date + '"')).split('class="cal-day-summary"')[0];
        expect(panel).toContain('data-surface-filter="ide" data-selected-dates="' + date + '"');
        expect(panel).toContain('This day only · IDE · ' + date);
        expect(panel.match(/data-day-export="(markdown|csv|json)"/g)).toHaveLength(3);
        expect(buildCalendarExportData(store, 2026, 11, base).rows.map(r => r.date)).toEqual(days);
        expect(buildCalendarExportData(store, 2026, 11, { ...base, selectedDates: [date] }).rows.map(r => r.date)).toEqual([date]);
    });

    it('preserves sparse dates, an explicit empty selection, and export refusal on both entry points', () => {
        const store = ledger();
        const sparse = buildCalendarDashboardContent(store, 2026, 11, { ...base, selectedDates: [days[0], date] });
        expect(sparse).toContain('Daily totals · IDE · 2026-11-25, 2026-11-27');
        expect(sparse).toContain('data-selected-dates="2026-11-25,2026-11-27"');
        const empty = buildCalendarDashboardContent(store, 2026, 11, { ...base, selectedDates: [] });
        expect(empty).toContain('data-selected-dates=""');
        expect(empty).toContain('Empty selection · 0 rows');
        const denied = buildCalendarTabContent(store, 2026, 11, { ...base, canExport: false, rolling371: true });
        expect(denied.match(/data-action="calendarExport\w+"[^>]* disabled/g)).toHaveLength(13);
        expect(denied).not.toMatch(/data-action="calendarExport\w+"(?![^>]+disabled)/);
    });

    it('keeps source controls outside empty details and isolates independent CLI exports', () => {
        const store = ledger();
        const empty = buildCalendarDashboardContent(store, 2026, 11, { ...base, sourceFilter: 'app' });
        expect(empty.split('id="calEmpty"')[0].match(/data-action="calendarFilterSource"/g)).toHaveLength(4);
        const cliDays = [{ date, surface: 'cli' as const, calls: 1, sessions: 1, totalTokens: 5,
            inputTokens: 4, outputTokens: 1, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0,
            credits: 0, estimatedCost: 2, models: {} }];
        const options = { ...base, archiveState: 'checking', canExport: true, cliDays } as const;
        const mixed = buildCalendarDashboardContent(store, 2026, 11, { ...options, sourceFilter: 'all' });
        expect(mixed).toContain('Partial total');
        expect(mixed).not.toMatch(/data-day-export|data-cli-only|0 rows/);
        const only = buildCalendarDashboardContent(store, 2026, 11, { ...options, sourceFilter: 'cli' });
        expect(only).toContain('data-surface-filter="cli" data-cli-only data-selected-dates="' + date + '"');
    });

    it('never mixes missing prices with token counts or forces minimum share widths', () => {
        const html = buildCalendarDashboardContent(ledger(), 2026, 11, { ...base, metricMode: 'cost' });
        const panel = html.split('id="cal-detail-' + date + '"')[1].split('class="cal-cycles-details"')[0];
        expect(panel.match(/cal-model-bar-fill" style="width:[^"]+/g)).toEqual([
            'cal-model-bar-fill" style="width:75%', 'cal-model-bar-fill" style="width:25%',
        ]);
        expect(panel).toContain('cal-tok-seg is-output" style="width:0.03%"');
        expect(panel).toContain('Partial total');
        expect(panel).toContain('Input reused');
    });

    it('shares matching notices without conflating unpriced, partial and zero-cost periods', () => {
        const store = ledger();
        const header = (copyRegister: 'plain' | 'technical' = 'plain') =>
            buildCalendarDashboardContent(store, 2026, 11, { ...base, language: 'zh', copyRegister }).split('</section>')[0];
        const common = header();
        expect(common.match(/已知小计/g)).toHaveLength(1);
        expect(common.match(/aria-describedby="calCostCoverage"/g)).toHaveLength(4);
        expect(common).toContain('<span>词元</span>');
        expect(header('technical')).toContain('<span>Token</span>');
        expect(common).not.toContain('按日汇总');
        const snapshot = store.serialize();
        for (const day of days) {
            const cycle = snapshot.records[day].cycles[0];
            delete cycle.gmModelStats;
            delete cycle.estimatedCost;
        }
        store.restoreSnapshot(snapshot);
        const none = header();
        expect(none.match(/暂无估价/g)).toHaveLength(1);
        expect(none).not.toMatch(/已知小计|\$0\.00/);
        snapshot.records[date].cycles[0].estimatedCost = 0;
        store.restoreSnapshot(snapshot);
        const mixed = header();
        expect(mixed).not.toContain('id="calCostCoverage"');
        const today = mixed.split('data-cal-kpi="today"')[1].split('</article>')[0];
        expect(today).toContain('$0.00');
        expect(today).not.toMatch(/暂无估价|已知小计/);
        expect(mixed.split('data-cal-kpi="month"')[1].split('</article>')[0]).toContain('已知小计 · 1/3 天有金额');
    });

    it('distinguishes an explicit zero from missing day costs and preserves absent-period gaps', () => {
        const store = ledger();
        const snapshot = store.serialize();
        const cycle = snapshot.records[date].cycles[0];
        delete cycle.gmModelStats;
        cycle.estimatedCost = 0;
        store.restoreSnapshot(snapshot);
        const render = () => buildCalendarDashboardContent(store, 2026, 11, { ...base, metricMode: 'cost', periodMode: 'year' });
        const today = () => render().split('data-cal-kpi="today"')[1].split('</article>')[0];
        expect(today()).toContain('$0.00');
        delete cycle.estimatedCost;
        store.restoreSnapshot(snapshot);
        expect(today()).not.toContain('$0.00');
        expect(today()).toContain('No estimate');
        expect(render()).toContain('2/3 days with amounts');
        expect(render()).toContain('No records');
        const missing = buildCalendarDashboardContent(store, 2026, 11, {
            ...base, metricMode: 'cost', selectedDates: [date], subscription: { planId: 'google-ai-pro' },
        });
        expect(missing).toContain('data-cal-date="2026-11-27" data-cal-level="0"');
        expect(missing).toContain('class="cal-roi-summary-pill">—');
        expect(missing).not.toContain('0.00×');
    });

    it.each(['en', 'zh', 'both'] as const)('keeps monthly amounts when the current ledger is empty (%s)', lang => {
        setLanguageInMemory(lang);
        const html = buildPricingTabContent(null, new PricingStore(), ledger().getMonthCostBreakdown(2026, 11),
            [], [], false, { ledgerDateKey: date, now: +now });
        expect(html).toContain('$12.00');
        expect(html).toContain('2/3');
        expect(html).toContain(lang === 'zh' ? '当前账本暂无可展示的模型明细' : 'No model details in the current ledger');
        expect(html).not.toMatch(/first recorded call|首笔|\+ current|\+ 当前/);
        expect(html).toContain('id="pricingResetBtn"');
        expect(html).toContain('class="prc-monthly-card"');
    });
});

describe('B35 calendar export price evidence', () => {
    const options = { ...base, exportSelectedDateOnly: true,
        subscription: { planId: 'google-ai-pro' as const },
        currency: { code: 'CAD' as const, customRatePerUsd: 1.25, customFxCurrency: 'CAD' as const },
    };
    function exportOne(cost?: number) {
        const store = ledger();
        const state = store.serialize();
        const cycle = state.records[date].cycles[0];
        delete cycle.gmModelStats;
        if (cost === undefined) { delete cycle.estimatedCost; } else { cycle.estimatedCost = cost; }
        store.restoreSnapshot(state);
        return buildCalendarExportData(store, 2026, 11, options);
    }

    it('keeps a missing daily estimate distinct from zero in all formats, peak, averages, and plan comparison', () => {
        const missing = exportOne();
        const zero = exportOne(0);
        const values = (csv: string) => csv.split('\n')[1].split(',').slice(11, 14);
        expect(missing.rows[0].estimatedCostUsd).toBeNull();
        expect(values(missing.csv)).toEqual(['', 'CAD', '']);
        expect(values(zero.csv)).toEqual(['0.000000', 'CAD', '0.0000']);
        expect(missing.csv.split('\n')[0]).toBe(zero.csv.split('\n')[0]);
        expect(missing.markdown).toContain('| Unknown | Unknown |');
        expect(zero.markdown).toContain('| $0.00 | CA$0.00 |');
        const unknown = JSON.parse(missing.json);
        const amount = { estimatedCostUsd: null, estimatedCostLocal: null, costStatus: 'unknown',
            cost: { currency: 'CAD', fxRatePerUsd: 1.25, amountUsd: null, convertedAmount: null, classification: 'unknown' } };
        expect(unknown.days[0]).toMatchObject(amount);
        expect(unknown.summary).toMatchObject({ ...amount, subscriptionRoi: null, calendarDailyAvgCostUsd: null,
            activeDayAvgCostUsd: null, peakDay: { date, estimatedCostUsd: null, costStatus: 'unknown' } });
        expect(JSON.parse(zero.json).summary).toMatchObject({ estimatedCostUsd: 0, estimatedCostLocal: 0,
            calendarDailyAvgCostUsd: 0, activeDayAvgCostUsd: 0, subscriptionRoi: { roiMultiple: 0 },
            cost: { amountUsd: 0, classification: 'zero' } });
        expect(buildCalendarExportCsv(missing.rows, missing.meta)).toBe(missing.csv);
    });

    it('marks known subtotals and unavailable models without dropping tokens or synthesizing ROI', () => {
        const store = ledger();
        const out = buildCalendarExportData(store, 2026, 11, options);
        const json = JSON.parse(out.json);
        expect(json.days[0]).toMatchObject({ costStatus: 'partial', estimatedCostUsd: 4, estimatedCostLocal: 5,
            totalTokens: 10000, models: { A: { estimatedCostUsd: 3 }, C: { estimatedCostUsd: null, costStatus: 'unknown' } } });
        expect(json.summary).toMatchObject({ costStatus: 'partial', estimatedCostUsd: 4, daysWithCost: 1, partialCostDays: 1,
            activeDayAvgCostUsd: null, calendarDailyAvgCostUsd: null, subscriptionRoi: null,
            peakDay: { date, costStatus: 'partial', estimatedCostUsd: 4 } });
        expect(out.markdown).toContain('| Partial subtotal $4.00 | Partial subtotal CA$5.00 |');
        expect(out.csv.split('\n')[1].split(',').slice(11, 14)).toEqual(['Partial subtotal 4.000000', 'CAD', 'Partial subtotal 5.0000']);
        expect(buildCalendarExportCsv(out.rows, out.meta)).toBe(out.csv);
        const html = buildCalendarDashboardContent(store, 2026, 11, options);
        expect(html).toContain('class="cal-roi-summary-pill">—');
        expect(html).toContain('class="cal-range-sub">— · 1d');
    });

    it('tracks mixed days, sums unrounded amounts and leaves fully priced exports unchanged', () => {
        const store = ledger();
        const state = store.serialize();
        for (const day of days) {
            const entry = state.records[day].cycles[0];
            delete entry.gmModelStats;
            entry.estimatedCost = 0.0000004;
        }
        delete state.records[date].cycles[0].estimatedCost;
        store.restoreSnapshot(state);
        const render = () => JSON.parse(buildCalendarExportData(store, 2026, 11, { ...options, exportSelectedDateOnly: false }).json);
        const mixed = render();
        expect(mixed.summary).toMatchObject({ totalTokens: 30000, estimatedCostUsd: .000001, costStatus: 'partial',
            daysWithCost: 2, partialCostDays: 0,
            cost: { amountUsd: .0000008 }, subscriptionRoi: null });
        expect(mixed.days[2].estimatedCostUsd).toBeNull();
        const priced = exportOne(4);
        expect(priced.csv).toContain(',4.000000,CAD,5.0000,');
        expect(priced.markdown).toContain('| $4.00 | CA$5.00 |');
        expect(priced.json).not.toContain('costStatus');
        expect(JSON.parse(priced.json).summary).toMatchObject({ estimatedCostUsd: 4,
            calendarDailyAvgCostUsd: 4, activeDayAvgCostUsd: 4, subscriptionRoi: { planId: 'google-ai-pro' } });
    });

    it('keeps exact source filtering and escaping for incomplete model prices', () => {
        const store = ledger();
        const state = store.serialize();
        const cycles = state.records[date].cycles;
        const model = cycles[0].gmModelStats!.A;
        const name = '＝formula|[model]<tag>';
        cycles[0].gmModelStats = { [name]: model };
        cycles[0].estimatedCost = 3;
        const missing = { ...model };
        delete missing.estimatedCost;
        const next = { ...cycles[0], gmModelStats: { [name]: missing } };
        delete next.estimatedCost;
        cycles.push(next, { ...cycles[0], surface: 'app', estimatedCost: 66 });
        store.restoreSnapshot(state);
        const out = buildCalendarExportData(store, 2026, 11, options);
        const day = JSON.parse(out.json).days[0];
        expect(day).toMatchObject({ estimatedCostUsd: 3, costStatus: 'partial', sources: ['ide'] });
        expect(Object.values(day.models)).toMatchObject([{ estimatedCostUsd: 3, costStatus: 'partial' }]);
        expect(out.csv).toContain('"\'＝formula');
        expect(out.markdown).toContain('＝formula\\|\\[model\\]&lt;tag&gt;');
    });
});

describe('B35 per-source projections', () => {
    const shared = { credits: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
    const ide = { ...shared, calls: 1, inputTokens: 7, outputTokens: 1, estimatedCost: 1 };
    const app = { ...shared, calls: 2, inputTokens: 9990, outputTokens: 2, estimatedCost: 3 };
    const range = { ...base, selectedDates: [date] };

    it('preserves unknown and mixed prices from the real CLI day aggregator without scanning files', () => {
        const call = {
            callId: 'a', sessionId: 'fixture', dateKey: date, createdAtMs: +now, inputTokens: 5000, outputTokens: 250,
            modelKey: 'no-public-price', responseModel: 'no-public-price', ttftSeconds: 1, streamingSeconds: 1, ...shared,
        };
        const exportCli = (priced: boolean) => buildCalendarExportData(undefined, 2026, 11, {
            ...range, sourceFilter: 'cli', canExport: true,
            cliDays: aggregateCliCallsByDay(priced
                ? [call, { ...call, callId: 'b', modelKey: 'Claude Opus 4.6', responseModel: 'claude-opus-4-6' }]
                : [call]),
        });
        const missing = exportCli(false);
        expect(missing.rows[0]).toMatchObject({ sources: ['cli'], costStatus: 'unknown', estimatedCostUsd: null });
        expect(missing.csv).toContain(',,USD,,');
        const mixed = exportCli(true);
        expect(mixed.rows[0].estimatedCostUsd).toBeGreaterThan(0);
        expect(JSON.parse(mixed.json).summary).toMatchObject({ totalCalls: 2, costStatus: 'partial', partialCostDays: 1 });
        expect(mixed.markdown).toContain('Partial subtotal');
    });

    it('never expands partial late calls into a complete per-source model or price breakdown', () => {
        const store = ledger();
        const state = store.serialize();
        const c = state.records[date].cycles[0];
        c.surfaceBreakdown = { app, ide: { ...ide, calls: 2, cacheReadTokens: 3, cacheCreationTokens: 2, credits: 4 } };
        const late = {
            ...shared, callId: 'one', modelId: 'ideLate', modelKey: 'ideLate', createdAt: now.toISOString(),
            createdAtMs: +now, inputTokens: 2, outputTokens: 1, credits: 1, estimatedCost: 0, unpriced: true,
        };
        c.lateMergedCalls = {
            one: { ...late, surface: 'ide' },
            two: { ...late, callId: 'two', surface: 'app', modelKey: 'appOnly', modelId: 'appOnly', inputTokens: 8888 },
        };
        store.restoreSnapshot(state);
        const out = buildCalendarExportData(store, 2026, 11, range);
        expect(out.rows[0]).toMatchObject({ calls: 2, inputTokens: 7, outputTokens: 1, cacheReadTokens: 3,
            cacheCreationTokens: 2, totalTokens: 13, credits: 4, estimatedCostUsd: 1, costStatus: 'partial' });
        expect(JSON.parse(out.json).days[0]).not.toHaveProperty('cacheHitRate');
        expect(Object.values(out.rows[0].models)).toMatchObject([
            { calls: 1, inputTokens: 2, outputTokens: 1, totalTokens: 3, credits: 1, estimatedCostUsd: null },
        ]);
        expect(out.json + out.markdown + out.csv).not.toMatch(/appOnly|8888/);
        const appOnly = buildCalendarExportData(store, 2026, 11, { ...range, sourceFilter: 'app' });
        expect(appOnly.rows[0]).toMatchObject({ inputTokens: 9990, outputTokens: 2, totalTokens: 9992, calls: 2 });
        expect(appOnly.json).not.toContain('ideLate');
        const html = buildCalendarDashboardContent(store, 2026, 11, range);
        const detail = html.split('id="cal-detail-' + date + '"')[1].split('</section>')[0];
        expect(detail).toContain('1/2 calls with model details');
        expect(detail).not.toMatch(/appOnly|8888/);
    });

    it('uses only the requested surface when the archive has no model breakdown', () => {
        const store = ledger();
        const state = store.serialize();
        const cycle = state.records[date].cycles[0];
        delete cycle.gmModelStats;
        cycle.surfaceBreakdown = { ide, app };
        cycle.gmRetryCount = 67;
        cycle.triggeredBy = ['OtherSourceTrigger'];
        store.restoreSnapshot(state);
        const before = store.serialize();
        for (const sourceFilter of ['ide', 'app', 'all'] as const) {
            const opts = { ...range, sourceFilter };
            const { rows, json, csv, markdown } = buildCalendarExportData(store, 2026, 11, opts);
            const expected = sourceFilter === 'ide' ? ide : sourceFilter === 'app' ? app
                : { calls: 3, inputTokens: 9997, outputTokens: 3, estimatedCost: 4 };
            const { calls, inputTokens, outputTokens, estimatedCost } = expected;
            const totalTokens = inputTokens + outputTokens;
            expect(rows[0]).toMatchObject({ inputTokens, outputTokens, totalTokens, calls, estimatedCostUsd: estimatedCost, models: {} });
            expect(JSON.parse(json).summary).toMatchObject({ inputTokens, outputTokens, totalTokens, totalCalls: calls });
            expect(csv.split('\n')[1].split(',').slice(5, 10)).toEqual([totalTokens, inputTokens, 0, 0, outputTokens].map(String));
            expect(markdown).toContain('| ' + calls + ' | ' + totalTokens + ' |');
            const day = buildCalendarDashboardContent(store, 2026, 11, opts).split('id="cal-detail-' + date + '"')[1].split('</section>')[0];
            if (sourceFilter === 'ide') {
                expect(day).toContain('class="cal-tok-seg is-input" style="width:87.5%"');
                expect(day).toContain('class="cal-tok-seg is-output" style="width:12.5%"');
            }
            if (sourceFilter !== 'all') { expect(day).not.toMatch(/67 retries|OtherSourceTrigger/); }
        }
        expect(store.serialize()).toEqual(before);
    });

    it('keeps the source cache, thinking and credits apart from unrelated combined model metrics', () => {
        const store = ledger();
        const state = store.serialize();
        const c = state.records[date].cycles[0];
        c.surfaceBreakdown = { app, ide: { ...ide, cacheReadTokens: 5, cacheCreationTokens: 3, thinkingTokens: 1, credits: 4 } };
        c.gmRetryCount = 567;
        store.restoreSnapshot(state);
        const { rows, json } = buildCalendarExportData(store, 2026, 11, range);
        expect(rows[0]).toMatchObject({ sources: ['ide'], totalTokens: 16, inputTokens: 7, outputTokens: 1,
            cacheReadTokens: 5, cacheCreationTokens: 3, thinkingTokens: 1, credits: 4, models: {} });
        const exported = JSON.parse(json).days[0];
        expect(exported).not.toHaveProperty('avgTTFT');
        expect(exported).not.toHaveProperty('avgGenTokPerSec');
        expect(exported).not.toHaveProperty('cacheHitRate');
    });

    it('retains a confirmed pure-surface zero but does not promote a zero placeholder into a price', () => {
        const store = ledger();
        const state = store.serialize();
        const c = state.records[date].cycles[0];
        delete c.gmModelStats;
        c.estimatedCost = 0;
        c.surfaceBreakdown = { ide: { ...ide, calls: 3, inputTokens: 9997, outputTokens: 3, estimatedCost: 0 } };
        store.restoreSnapshot(state);
        const today = () => buildCalendarDashboardContent(store, 2026, 11, range)
            .split('data-cal-kpi="today"')[1].split('</article>')[0];
        expect(today()).toContain('$0.00');
        expect(buildCalendarExportData(store, 2026, 11, range).rows[0].estimatedCostUsd).toBe(0);
        delete c.estimatedCost;
        store.restoreSnapshot(state);
        expect(today()).toContain('No estimate');
        expect(buildCalendarExportData(store, 2026, 11, range).rows[0].estimatedCostUsd).toBeNull();
    });
});

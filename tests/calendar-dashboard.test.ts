import { describe, expect, it, vi } from 'vitest';
import { DailyLedger } from '../src/daily-ledger';
import { DailyStore } from '../src/daily-store';
import { PricingStore } from '../src/pricing-store';
import { parseGMEntry } from '../src/gm/parser';
import { buildCalendarDashboardContent, buildCalendarExportData, buildCalendarTabContent } from '../src/webview-calendar-tab';
import { buildMonitorTabsPayload } from '../src/webview-document';

const now = new Date(2026, 10, 27, 12);
const date = '2026-11-27';
const cliDays = [{ date, surface: 'cli' as const, calls: 2, sessions: 1, inputTokens: 200, outputTokens: 20,
    thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0, totalTokens: 220, credits: 0, estimatedCost: .12, models: {} }];

function recordedDay() {
    const store = new DailyStore();
    store.restoreSnapshot({ version: 1, records: { [date]: { date, cycles: [{
        startTime: now.toISOString(), endTime: now.toISOString(), surface: 'ide',
        totalReasoning: 0, totalToolCalls: 0, totalErrors: 0, totalInputTokens: 80, totalOutputTokens: 20,
        estSteps: 1, modelNames: [], gmTotalCalls: 1, gmTotalTokens: 100, estimatedCost: .42,
    }] } } });
    return store;
}

describe('daily publication and independent records', () => {
    it.each(['checking', 'unavailable'] as const)('withdraws the archive and all summaries while %s', archiveState => {
        const dailyStore = recordedDay();
        const pricingStore = new PricingStore();
        const read = vi.spyOn(dailyStore, 'getMonthCostBreakdown');
        const render = (state?: typeof archiveState) => buildMonitorTabsPayload({
            surface: 'app-sidecar', now: now.getTime(), dailyStore, pricingStore,
            historyState: 'unavailable', calendarOptions: { now, archiveState: state, language: 'en' },
        });
        // A request-only denial does not withhold a verified calendar.
        const before = render();
        expect(before.calendar).toContain('$0.42');
        expect(before.pricing).toContain('prc-monthly-section');
        const waiting = render(archiveState);
        expect(read).toHaveBeenCalledTimes(1);
        expect(waiting.usage).toBe(waiting.calendar);
        expect(waiting.calendar).toContain('role="status"');
        expect(waiting.calendar).toContain('data-cal-retry');
        expect(waiting.calendar.match(/class="cal-kpi-val">—/g)).toHaveLength(4);
        expect(waiting.calendar.match(/data-cal-export="\w+" disabled/g)).toHaveLength(3);
        expect(waiting.calendar).not.toMatch(/calEmpty|cal-range|cal-activity-card|clearCalendarBtn|0 calls|\$0\.42/);
        expect(waiting.pricing).not.toMatch(/prc-monthly-section|\$0\.42/);
        expect(render().calendar).toBe(before.calendar);
    });

    it('keeps live and CLI subtotals, isolates scanner-only exports and leaves genuine empty days alone', () => {
        const store = recordedDay();
        const liveLedger = new DailyLedger(date, 'app');
        vi.useFakeTimers();
        try {
            vi.setSystemTime(now);
            liveLedger.recordCalls([{ call: parseGMEntry({ executionId: 'live', stepIndices: [1], createdAt: now.toISOString(),
                chatModel: { model: 'gemini-4-carbon', usage: { inputTokens: 30, outputTokens: 10 } } }),
                dedupKey: 'fixture:1', surface: 'app' }]);
        } finally { vi.useRealTimers(); }
        const opts = { now, liveLedger, cliDays, archiveState: 'checking', language: 'en' } as const;
        const mixed = buildCalendarDashboardContent(store, 2026, 11, opts);
        expect(mixed).toContain('class="cal-kpi-val">260<');
        expect(mixed).not.toContain('$0.42');
        expect(mixed.match(/data-cal-export="\w+" disabled/g)).toHaveLength(3);
        const cli = buildCalendarDashboardContent(store, 2026, 11, { ...opts, sourceFilter: 'cli', canExport: true });
        expect(cli).toContain('class="cal-kpi-val">220<');
        expect(cli).not.toMatch(/data-cal-export="\w+" disabled|\$0\.42/);
        const none = buildCalendarDashboardContent(new DailyStore(), 2026, 11, { now });
        expect(none).toContain('id="calEmpty"');
        expect(none).toContain('class="cal-kpi-val">0<');
    });
});

describe('calendar dashboard and preview', () => {
    it('weights speed by measured decode output while keeping old cycles and full token totals', () => {
        const store = new DailyStore();
        const cycles = [
            { calls: 2, outputTokens: 1100, avgGenTokPerSec: 100, timedOutputTokens: 100, timedStreamingSeconds: 1 },
            { calls: 1, outputTokens: 100, avgGenTokPerSec: 50 },
        ].map((row, i) => ({
            startTime: new Date(+now - (2 - i) * 60_000).toISOString(), endTime: new Date(+now - (1 - i) * 60_000).toISOString(),
            totalReasoning: 0, totalToolCalls: 0, totalErrors: 0, totalInputTokens: 0, totalOutputTokens: row.outputTokens,
            estSteps: 1, modelNames: ['Model'], gmTotalCalls: row.calls, gmTotalTokens: row.outputTokens,
            gmModelStats: { Model: { ...row, credits: 0, inputTokens: 0, thinkingTokens: 0, cacheHitRate: 0, avgTTFT: 1 } },
        }));
        store.restoreSnapshot({ version: 1, records: { [date]: { date, cycles } } });
        const [row] = buildCalendarExportData(store, 2026, 11, { now }).rows;
        expect(row.outputTokens).toBe(1200);
        expect(row.avgGenTokPerSec).toBeCloseTo(200 / 3);
    });

    it.each(['ide', 'app-sidecar'] as const)('keeps the standard heatmap and day selection on %s', surface => {
        const store = new DailyStore();
        const date = '2026-11-27';
        store.restoreSnapshot({ version: 1, records: {
            [date]: { date, cycles: [{
                startTime: now.toISOString(), endTime: now.toISOString(), surface: surface === 'ide' ? 'ide' : 'app',
                totalReasoning: 0, totalToolCalls: 0, totalErrors: 0, totalInputTokens: 80, totalOutputTokens: 20,
                estSteps: 1, modelNames: [], gmTotalCalls: 1, gmTotalTokens: 100, estimatedCost: 0.42,
            }] },
        } });
        const calendarOptions = { now, selectedDate: date, metricMode: 'cost', viewMode: 'heatmap', heatmapWeeks: 13 } as const;
        const dashboard = buildCalendarDashboardContent(store, 2026, 11, calendarOptions);
        expect(dashboard).toBe(buildCalendarTabContent(store, 2026, 11, calendarOptions));
        const tabs = buildMonitorTabsPayload({ surface, dailyStore: store, now: now.getTime(), calendarOptions });
        expect(tabs.usage).toBe(tabs.calendar);
        expect(tabs.calendar.match(/class="cal-hm-col"/g)).toHaveLength(13);
        expect(tabs.calendar).toMatch(/class="cal-hm-cell has-data [^"]*selected is-cost" data-action="calendarSelectDate"/);
        expect(tabs.calendar).toContain('id="cal-detail-2026-11-27" style="display:block"');
        expect(tabs.calendar).not.toContain('class="cal-grid"');
    });

    it('uses 52 weeks by default and preserves explicit preview options', () => {
        const store = new DailyStore();
        const dashboard = buildCalendarDashboardContent(store, 2026, 11, { now });
        expect(dashboard).toBe(buildCalendarTabContent(store, 2026, 11, { now, rolling371: false }));
        expect(dashboard.match(/class="cal-hm-col"/g)).toHaveLength(52);
        expect(dashboard).toContain('class="cal-grid"');
        const preview = buildCalendarTabContent(store, 2026, 11, {
            now, rolling371: true, heatmapMetric: 'cost', unpricedModelCount: 2,
        });
        expect(preview.match(/data-heat-idx="/g)).toHaveLength(371);
        expect(preview).toContain('cal-hm-swatch cal-lvl-0 is-cost');
        expect(preview).toContain('data-cta-mode="price"');
    });
});

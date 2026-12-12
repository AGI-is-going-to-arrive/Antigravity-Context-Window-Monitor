import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseContextBreakdown } from '../src/context-breakdown';
import { buildPublishedMonitorObservation, type BuildObservationInput } from '../src/core/context-display';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { summarizeQuotaReadings, type ModelQuotaGroup } from '../src/model-quota';
import type { QuotaWindowSummary } from '../src/models';
import type { ContextUsage } from '../src/tracker';
import { buildOverviewActivity, summarizeOverviewActivity } from '../src/webview-overview-activity';
import { buildContextBreakdownCard, buildOverviewTabContent, buildQuotaCard, type OverviewExtras } from '../src/webview-overview-tab';
import { filterAndSortRequests, type RequestLedgerRow } from '../src/webview-requests-tab';

const lang = getLanguage();
const now = new Date(2026, 11, 12, 16).getTime();
const stamp = new Date(now).toISOString();
const session: ContextUsage = {
    cascadeId: 'test', title: 'A & B', model: 'M', modelDisplayName: 'M',
    contextUsed: 82, totalOutputTokens: 4, totalToolCallOutputTokens: 0, contextLimit: 100,
    usagePercent: 82, stepCount: 1, lastModifiedTime: stamp, status: 'RUNNING',
    isEstimated: false, lastModelUsage: null, estimatedDeltaSinceCheckpoint: 0,
    imageGenStepCount: 0, compressionDetected: false, checkpointCompressionDrop: 0,
    hasGaps: false, checkpointModel: '', createdTime: stamp, lastUserInputTime: stamp,
    lastUserInputStepIndex: 0, repositoryName: '', gitOriginUrl: '', branchName: '', gitRootUri: '',
};

function observe(patch: Partial<BuildObservationInput> = {}) {
    return buildPublishedMonitorObservation({
        backendEpoch: 1, windowId: 'w', subjectCascadeId: session.cascadeId, dataRevision: 2,
        selectionRevision: 1, usedTokens: 82, compactionLimit: 100, nativeLimit: 200, ...patch,
    });
}

function overview(extra: OverviewExtras = {}) {
    return buildOverviewTabContent(session, [], null, 0, { state: 'active' }, now, extra);
}

function quota(short: number | null, weekly: number | null): ModelQuotaGroup {
    const win = (window: string, remainingFraction: number | null, hours: number): QuotaWindowSummary => ({
        window, remainingFraction, bucketId: window, displayName: window,
        resetTime: new Date(now + hours * 3600_000).toISOString(), resetAt: null,
    });
    return {
        key: 'pool', label: 'Pool', readings: [], members: [], efforts: [], ...summarizeQuotaReadings([]),
        fiveHourQuota: win('5h', short, 2), weeklyQuota: win('weekly', weekly, 50),
    };
}

describe('B35 overview', () => {
    beforeEach(() => setLanguageInMemory('en'));
    afterEach(() => setLanguageInMemory(lang));

    it('retains shared health at 82%, including on the native axis, without changing the basic 65/85 rule', () => {
        expect(overview()).toContain('overview-meter is-warn');
        const html = overview({ observation: observe({ requestedBasis: 'native', nativeLimitProvenance: 'model_guess' }) });
        expect(html).toContain('overview-meter is-attention');
        expect(html).toContain('data-observation-basis="native"');
        expect(html).toContain('aria-valuenow="41"');
        expect(html).toContain('<strong>118</strong>');
        expect(html).toContain('≈ 200');
        expect(html).toMatch(/data-setting-value="native" aria-pressed="true"/);
        expect(overview({ observation: observe({ highPressureThresholdPct: 90 }) })).toContain('overview-meter is-warn');
        expect(overview({ observation: observe({ usedTokens: 124 }) })).toContain('aria-valuenow="100" aria-valuetext="124%"');
    });

    it('distinguishes missing, fresh and measured zero and never borrows another subject’s categories', () => {
        const parts = { partitionTokens: { tools: 7 } };
        const missing = overview({ ...parts, observation: observe({ isIncomplete: true }) });
        expect(missing).toContain('data-observation-incomplete="true"');
        expect(missing).not.toMatch(/role="meter"|data-partition-slice|overview-precision-pill/);
        const fresh = overview({ ...parts, observation: observe({ isZeroStepFresh: true }) });
        expect(fresh).toContain('<strong>100</strong>');
        expect(fresh).toContain('aria-valuenow="0"');
        expect(fresh).not.toContain('data-partition-slice');
        const worker = overview({ ...parts, observation: observe({ subjectCascadeId: 'worker', usedTokens: 0 }) });
        expect(worker).not.toMatch(/data-partition-slice|A &amp; B/);
        expect(worker).toContain('aria-valuenow="0"');
    });

    it('uses the raw category sum, never padding tools or system to usage or capacity', () => {
        const partitionTokens = { other: 2, unknown: 3, tools: 1, subagents: 2, media_files: 2, free: 20 };
        for (const requestedBasis of ['native', 'compaction'] as const) {
            const html = overview({ partitionTokens, observation: observe({ requestedBasis }) });
            const widths = Object.fromEntries(Array.from(html.matchAll(/data-partition-slice="(\w+)" x="[^"]+" width="([^"]+)"/g), m => [m[1], Number(m[2])]));
            expect(widths).toEqual({ other: 180, tools: 36, subagents: 72, media_files: 72 });
            expect(html).toContain('var(--ed-stripe)');
        }
    });

    it('keeps tiny budget slices proportional, with keyboard alternatives in both views', () => {
        const snap = parseContextBreakdown({
            effectiveBudgetTokens: 100_000, nativeLimitTokens: 200_000, model: 'M',
            generatorMetadata: [{ stepIndices: [1], chatModel: { model: 'M',
                promptSections: [{ title: 'Tools', tokenType: 'TOKEN_TYPE_TOOL_RESULT', numTokens: 100 }],
                usage: { inputTokens: 100, outputTokens: 20 },
            } }],
        });
        const html = buildContextBreakdownCard(snap);
        expect(html).toContain('class="ctx-seg-bar" role="group"');
        expect(html).toMatch(/class="ctx-seg-slice" data-ctx-cat="tools" tabindex="0" role="button"[^>]*width:0\.1%/);
        expect(html).toContain('class="ctx-legend-item" data-ctx-cat="free"');
        expect(html.match(/class="ctx-dot(?: is-free)?"/g)).toHaveLength(100);
    });

    it('uses raw fractions for both reset windows, highlights the tighter one independently of direction', () => {
        const html = buildQuotaCard([quota(0.9, 0.35001)], { now, quotaDirectionMode: 'used', quotaWindowMode: 'tightest' });
        expect(html).toContain('data-quota-win-tag="7d"');
        expect(html).toContain('aria-current="true">Weekly · Tighter');
        expect(html).toContain('Reset in 2h');
        expect(html).toContain('Reset in 2d 2h');
        expect(html).not.toContain('overview-meter is-warn');
        const partial = buildQuotaCard([quota(null, 0)], { now });
        expect(partial).toContain('overview-meter is-unknown');
        expect(partial).toContain('aria-valuenow="0"');
        expect(partial).not.toContain('Tighter');
        const full = buildQuotaCard([quota(1, 1)], { now, quotaDirectionMode: 'used' });
        expect(full.match(/style="width:0%"/g)).toHaveLength(2);
        expect(full).not.toContain('Tighter');
    });

    it('plots counts linearly and sends separate failed and retried filters over the same local days', () => {
        const first = new Date(2026, 11, 6).getTime();
        const rows: RequestLedgerRow[] = Array.from({ length: 201 }, (_, i) => ({
            id: String(i), timestampMs: i ? now : first, model: 'M', uncachedInput: i ? 1 : 10000,
            source: i === 3 ? 'history' : 'ide', retries: i < 4 ? 1 : 0,
            status: i === 1 ? 'failed' : undefined,
        }));
        const a = summarizeOverviewActivity(rows, now);
        expect(a).toMatchObject({ retried: 2, failed: 1, unknown: 1 });
        const html = buildOverviewActivity(rows, now);
        const primary = html.split('id="ovUsage"')[0];
        expect(primary).toContain('height:0.5%;background:var(--ed-bar)');
        expect(primary).toContain('height:100%;background:var(--ed-bar)');
        expect(primary).toContain('Unknown outcome');
        for (const status of ['failed', 'retried'] as const) {
            expect(primary).toContain(`data-req-from="${first}" data-req-to="${now}" data-req-status="${status}"`);
            expect(filterAndSortRequests(rows, { bucket: { fromMs: first, toMs: now }, statusFilter: status })).toHaveLength(a[status]);
        }
    });
});


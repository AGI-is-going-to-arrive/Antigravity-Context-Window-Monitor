import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import { buildPublishedMonitorObservation } from '../src/core/context-display';
import { buildContextTabContent, buildCtxInspectorDrawerHtml, type ContextTabBuildInput } from '../src/webview-context-tab';
import { contextPoints, renderHistory } from '../src/webview-context-history';
import type { RequestLedgerRow } from '../src/webview-requests-tab';

const identity = {
    sessionHandle: 's:' + 'a'.repeat(24), workspaceHandle: 'w:' + 'b'.repeat(24),
    sessionLabel: 'Local <label>', workspaceLabel: 'project-not-in-context',
};
const req = (n: number, fields: Partial<RequestLedgerRow> = {}): RequestLedgerRow => ({
    id: 'r:' + n.toString(16).padStart(24, '0'), turnIndex: n, sessionHandle: identity.sessionHandle,
    model: 'not-published', timestampMs: 1_750_000_000_000 + n,
    contextTokensUsed: n * 100, uncachedInput: 120, cacheReadTokens: 60, cacheCreationTokens: 20, ...fields,
});
const input: ContextTabBuildInput = { activeIdentity: identity, usedTokens: 200, compactionLimitTokens: 1000 };
const previous = getLanguage();
beforeEach(() => setLanguageInMemory('en'));
afterEach(() => setLanguageInMemory(previous));

describe('Context request counts', () => {
    it('restricts the payload to matching opaque handles and computes changes from actual samples', () => {
        const rows = [
            req(4, { contextTokensUsed: 10, contextDeltaTokens: 1200 }),
            req(2, { contextTokensUsed: null, cacheTelemetryAvailable: false, cacheReadTokens: null, cacheCreationTokens: null }),
            req(1, { sessionTitle: 'hidden-title', toolNames: ['hidden-tool'] }),
            req(7, { display: { ...identity, sessionHandle: 's:' + 'e'.repeat(24) } }),
            req(8, { id: 'sensitive raw ID' }),
            req(9, { sessionHandle: 's:1' }),
        ];
        const points = contextPoints(rows, identity.sessionHandle);
        expect(points.map(p => [p.turn, p.used, p.delta])).toEqual([[1, 100, null], [2, null, null], [4, 10, -90]]);
        expect(points[0]).toMatchObject({ rate: 30, read: 60, fresh: 120, write: 20 });
        expect(points[1]).toMatchObject({ read: null, rate: null, write: null });
        expect(points[2].compacted).toBe(false);
        expect(contextPoints(rows, 's:1')).toEqual([]);
        const html = buildContextTabContent({ ...input, requests: rows });
        expect(html).not.toMatch(/hidden-title|hidden-tool|sensitive raw ID|not-published|Local|project-not-in-context/);
        expect(html).toContain('data-ctx-request="' + rows[0].id + '"');
        expect(html).not.toMatch(/data-compressed|data-ctx-viz-mode/);
    });

    it('selects older pages by id and distinguishes compression evidence, missing counts and real zero', () => {
        const rows = Array.from({ length: 80 }, (_, i) => req(i + 1, i ? {} : {
            compacted: true, cacheReadTokens: 0, cacheCreationTokens: 0, cacheTelemetryAvailable: true,
        }));
        const points = contextPoints(rows, identity.sessionHandle);
        expect(points[0].rate).toBe(0);
        const latest = renderHistory(points);
        expect(latest.match(/class="cx-point"/g)).toHaveLength(36);
        expect(latest).not.toContain('data-compressed');
        const early = renderHistory(points, points[0].id);
        expect(early).toContain('data-compressed="true"');
        expect(early).toContain('Only request counts are historical');
        expect(early).toContain('data-ctx-request="' + points[0].id + '"');
        expect(renderHistory(points, 'missing')).toEqual(latest);
    });

    it('does not fabricate an active session, an unreported limit, or an estimated health score', () => {
        const empty = buildContextTabContent({ usedTokens: null, compactionLimitTokens: null });
        expect(empty).toContain('data-ctx-empty="true"');
        const unknown = buildContextTabContent({ ...input, compactionLimitTokens: null });
        expect(unknown).toContain('Limit unknown');
        const equal = buildContextTabContent({ ...input, nativeLimitTokens: 1000 });
        expect(equal).not.toContain('data-setting-switch');
        const overflow = buildContextTabContent({ ...input, nativeLimitTokens: 2000, usedTokens: 1100 });
        expect(overflow).toContain('data-setting-switch');
        expect(overflow).toContain('110%');
        expect(overflow).toContain('Over by');
        expect(empty + unknown + equal + overflow).not.toMatch(/512,000|ctx-health|ctx-sim|Simulator|NaN|Infinity/);
    });

    it('uses the canonical basis and suppresses stale requests and attribution on a confirmed fresh session', () => {
        const base = { backendEpoch: 1, windowId: 'test', selectionRevision: 1, dataRevision: 1,
            subjectCascadeId: 'internal-only', compactionLimit: 1000, nativeLimit: 2000, requestedBasis: 'native' as const };
        const observation = buildPublishedMonitorObservation({ ...base, usedTokens: 400, tokenSource: 'step_estimate' });
        const html = buildContextTabContent({ ...input, observation });
        expect(html).toContain('data-ctx-limit="2000"');
        expect(html).toContain('20%');
        expect(html).toContain('Step estimate');
        const fresh = buildContextTabContent({ ...input, partitions: { chat: 400 }, requests: [req(1)],
            observation: buildPublishedMonitorObservation({ ...base, isZeroStepFresh: true, usedTokens: 0 }) });
        expect(fresh).toContain('No context used yet');
        expect(fresh).not.toMatch(/data-ctx-request|ctxTreemapStage|internal-only/);
    });
});

describe('Context categories, estimates and privacy', () => {
    it('retains native categories, deduplicates overlapping top lists and limits the initial view to eight', () => {
        const keys = ['user', 'tools', 'assistant_thinking', 'rules_skills', 'media_files', 'other', 'subagents', 'system', 'plugins_mcp'];
        const items = keys.map((category, stepIndex) => ({ category, title: '/Users/sensitive/person', tokens: 100, stepIndex }));
        const html = buildContextTabContent({ ...input, usedTokens: 900, a11yPatternOverlay: true,
            legacyBreakdown: {
                usedTokens: 900, effectiveBudgetTokens: 1000, nativeLimitTokens: 2000, attributionSource: 'steps',
                segments: items.map(i => ({ key: i.category, tokens: 100, topItems: [i] })), largestItems: items.slice(0, 5),
                measurementState: 'estimated_post_compaction',
                compactionCheckpoints: [{ stepIndex: 2, beforeTokens: 991, afterTokens: 456 }],
            } });
        expect(html).toContain('991 → ≈ 456');
        expect(html).not.toContain('sensitive');
        for (const key of keys) { expect(html).toContain(`data-ctx-filter="${key}"`); }
        expect(html.match(/class="wf-cell"/g)).toHaveLength(400);
        expect(html.match(/<tr data-ctx-explorer-row[^>]+>/g)?.filter(s => !s.includes(' hidden'))).toHaveLength(8);
        expect(html.match(/<tr data-ctx-explorer-row/g)).toHaveLength(9);
        expect(html).toContain('url(#acm-pat-grid)');
        expect(html).not.toContain('data-partition-key="tool_calls"');
    });

    it('keeps the prompt total separate from reply accounting even when their sum differs from usage', () => {
        const html = buildContextTabContent({ ...input, legacyBreakdown: {
            usedTokens: 250, effectiveBudgetTokens: 1000, nativeLimitTokens: 2000,
            attributionSource: 'steps', measurementState: 'measured',
            segments: [{ key: 'other', tokens: 200 }, { key: 'assistant_thinking', tokens: 50 }],
            largestItems: [{ category: 'other', title: 'Measured prompt context', tokens: 200 },
                { category: 'assistant_thinking', title: 'Latest assistant output', tokens: 50 }],
        } });
        expect(html).toContain('Prompt (unsplit)');
        expect(html).toContain('Last reply');
        expect(html).toContain('Window usage above counts only the prompt');
        expect(html).toContain('data-measure="exact"');
        expect(html).not.toContain('Estimated from steps');
    });

    it('never serializes raw item ids, titles under a mask, or masked preview content', () => {
        const params = { ...input, partitions: { rules: 200 },
            items: [{ id: 'private-path', title: '<b>hidden-text</b>', partitionKey: 'rules' as const, tokens: 200 }] };
        expect(buildContextTabContent({ ...params, displayPolicy: 'strict', privacyMasked: false }))
            .not.toMatch(/private-path|hidden-text|Local/);
        const local = buildContextTabContent({ ...params, displayPolicy: 'local', privacyMasked: true });
        expect(local).toContain('Local &lt;label&gt;');
        expect(local).not.toMatch(/private-path|hidden-text/);
        const drawer = buildCtxInspectorDrawerHtml({ itemId: 'a', title: 'test', tokens: 200, partitionKey: 'rules',
            privacyMasked: true, redactedText: 'hidden-text', shareOfLimitPct: null });
        expect(drawer).not.toMatch(/hidden-text|0\.00%|Simulate|Read live/);
    });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLanguage, setLanguageInMemory } from '../src/i18n-core';
import {
    allocateWaffle400, buildContextTabContent, contextCategory, renderPartition7BarSvgHtml, squarifyLayout,
} from '../src/webview-context-tab';
import { recentCache } from '../src/webview-context-history';

const language = getLanguage();
beforeEach(() => setLanguageInMemory('en'));
afterEach(() => setLanguageInMemory(language));
const input = { usedTokens: 11001, compactionLimitTokens: 20000, nativeLimitTokens: 60000 };
const partitions = { other: 10000, tools: 1000, subagents: 1 };
const area = (r: { w: number; h: number }) => r.w * r.h;

describe('Context proportions', () => {
    it('keeps the same denominator and all filter targets when switching views or limits', () => {
        for (const vizMode of ['ring', 'map', 'grid'] as const) {
            const html = buildContextTabContent({ ...input, partitions, vizMode, basis: 'native' });
            expect(html).toContain(`data-ctx-viz-active="${vizMode}"`);
            expect(html).toContain('data-ctx-limit="60000"');
            expect(html.match(/data-ctx-filter=/g)).toHaveLength(3);
            expect(html).toContain('data-ctx-filter="subagents"');
            expect(html).toContain('&lt;0.1%');
            expect(html.match(/class="wf-cell"/g)).toHaveLength(400);
            expect(html).not.toContain('class="wf-cell" data-partition-key="subagents"');
            const tiles = Array.from(html.matchAll(/class="tm-tile"[^>]* width="([\d.e+-]+)" height="([\d.e+-]+)"/g),
                m => Number(m[1]) * Number(m[2]));
            expect(tiles).toHaveLength(3);
            expect(tiles[0] / tiles[1]).toBeCloseTo(10, 8);
            expect(tiles[1] / tiles[2]).toBeCloseTo(1000, 6);
            expect(tiles.reduce((a, b) => a + b, 0)).toBeCloseTo(300 * 240, 7);
        }
        const single = buildContextTabContent({ ...input, partitions: { other: 11001 } });
        expect(single).toContain('data-ctx-viz-active="ring"');
        expect(single).toContain('<circle');
        expect(single).toContain('100%');
        expect(single).toContain('url(#cx-stripe)');
    });

    it('weights children linearly, leaving the unreported share of a parent uncovered', () => {
        const tiles = squarifyLayout([{
            id: 'a', label: 'a', tokens: 1000, partitionKey: 'chat',
            children: [{ id: 'b', label: 'b', tokens: 100 }, { id: 'c', label: 'c', tokens: 10 }],
        }, { id: 'd', label: 'd', tokens: 100, partitionKey: 'skills' }], 1100, 1100);
        expect(area(tiles[0]) / area(tiles[1])).toBeCloseTo(10);
        expect(area(tiles[0].children[0]) / area(tiles[0])).toBeCloseTo(0.1);
        expect(area(tiles[0].children[1]) / area(tiles[0])).toBeCloseTo(0.01);
    });

    it('uses original source keys and ratios for the Overview strip without assigning gaps to system', () => {
        const keys = ['rules_skills', 'tools', 'system', 'assistant_thinking', 'subagents', 'plugins_mcp'];
        keys.forEach((key, i) => expect(contextCategory(key).color).toBe(`var(--c${i + 1})`));
        const legacy = ['chat', 'skills', 'rules', 'tool_results', 'tool_calls', 'system', 'thinking'];
        expect(new Set(legacy.map(key => contextCategory(key).color)).size).toBe(legacy.length);
        const source = { ...partitions, user: 15, plugins_mcp: 22, assistant_thinking: 10, media_files: 33 };
        const allocation = allocateWaffle400(source, 12500, 20000)!;
        expect(allocation.reconciledTokens.system).toBe(0);
        expect(allocation.reconciledTokens.tool_calls).toBe(0);
        expect(allocation.reconciledTokens.other).toBe(12500 - 1000 - 1 - 15 - 22 - 10 - 33);
        expect(allocation.cells).toHaveLength(400);
        const html = renderPartition7BarSvgHtml({ allocation });
        expect(html).toEqual(renderPartition7BarSvgHtml({ partitions: source }));
        for (const key of Object.keys(source)) { expect(html).toContain(`data-partition-slice="${key}"`); }
        expect(html).not.toMatch(/data-partition-slice="(tool_calls|system|free)"/);
        const widths = Array.from(html.matchAll(/data-partition-slice="(\w+)"[^>]* width="([\d.e+-]+)"/g));
        const total = Object.values(source).reduce((a, b) => a + b);
        for (const [, key, width] of widths) {
            expect(Number(width) / 360).toBeCloseTo(source[key as keyof typeof source] / total, 10);
        }
        expect(widths).toHaveLength(Object.keys(source).length);
    });

    it('does not present missing cache samples as zero, and shows a known zero write', () => {
        expect(recentCache()).toBe('');
        const html = recentCache({ id: '', turn: 4, time: null, used: null, delta: null,
            read: 0, write: 0, fresh: 10, rate: 0, output: null, compacted: false });
        expect(html).toContain('0%');
        expect(html).toContain('Cache write <b>0</b>');
    });

    it('names the unsplit amount and separates measured usage from estimated attribution', () => {
        setLanguageInMemory('zh');
        const html = buildContextTabContent({ ...input, legacyBreakdown: {
            usedTokens: 11001, effectiveBudgetTokens: 20000, nativeLimitTokens: 60000,
            measurementState: 'measured', attributionSource: 'prompt_sections',
            segments: Object.entries(partitions).map(([key, tokens]) => ({ key, tokens })),
        } });
        expect(html).toContain('10,000</b> 词元暂时无法细分，已计入总量。');
        expect(html).toContain('实测');
        expect(html).toContain('估算');
        expect(html).not.toContain('其余内容');
    });
});

describe('Current context before per-request history', () => {
    const sessionHandle = 's:' + 'a'.repeat(24);
    const context = {
        ...input,
        activeIdentity: { sessionHandle, sessionLabel: '', workspaceHandle: '', workspaceLabel: '' },
        legacyBreakdown: {
            usedTokens: input.usedTokens, effectiveBudgetTokens: 20000, nativeLimitTokens: 60000,
            measurementState: 'measured', attributionSource: 'prompt_sections',
            segments: Object.entries(partitions).map(([key, tokens]) => ({ key, tokens })),
            largestItems: [{ category: 'tools', tokens: 1000, title: 'Local tool' }],
            compactionCheckpoints: [{ stepIndex: 1, beforeTokens: 9000, afterTokens: 2100 }],
        },
    };
    const requests = [1, 2].map(turnIndex => ({
        sessionHandle, turnIndex, id: 'r:' + String(turnIndex).padStart(24, '0'), model: '',
        contextTokensUsed: turnIndex * 2000, compacted: turnIndex === 1,
        cacheReadTokens: 0, cacheCreationTokens: 0, cacheTelemetryAvailable: true, uncachedInput: 10,
    }));

    it('puts the history shortcut, chart controls and item table in reading and keyboard order', () => {
        const html = buildContextTabContent({ ...context, requests, inspectedTurnIndex: 1, copyRegister: 'plain' });
        const positions = ['class="cx-summary"', 'data-scroll-to="ctxHistory"', 'id="ctxRingStage"',
            'data-ctx-filter="tools"', 'id="ctxHistory" tabindex="-1"', 'data-ctx-point="0"',
            'id="ctxOpenRequest"', 'Input reuse <b>0%</b>', '9,000 → 2,100', 'id="ctxItemSearchInput"']
            .map(marker => html.indexOf(marker));
        expect(positions[0]).toBeGreaterThan(0);
        for (let i = 1; i < positions.length; i++) { expect(positions[i]).toBeGreaterThan(positions[i - 1]); }
        expect(html).toContain('data-compressed="true"');
        expect(html).toContain('View changes by request');
        expect(html).toContain(`data-ctx-request="${requests[0].id}"`);
        expect(html).toContain('session peak 4,000');
        expect(html).toContain('Only request counts are historical');
        expect(html).not.toContain('Cache hit rate');
    });

    it('keeps technical cache wording and distinguishes an unavailable rate from a measured zero', () => {
        setLanguageInMemory('zh');
        const technical = buildContextTabContent({ ...context, requests, copyRegister: 'technical' });
        expect(technical).toContain('缓存命中率 <b>0%</b>');
        const missing = buildContextTabContent({ ...context, copyRegister: 'plain',
            requests: [{ ...requests[0], cacheReadTokens: null, cacheTelemetryAvailable: false }] });
        expect(missing).toContain('输入复用 <b>—</b>');
        expect(missing).toContain('查看请求读数');
        expect(missing).not.toContain('缓存命中率');
    });

    it('leaves current items and a separate checkpoint available without an empty history shortcut', () => {
        const html = buildContextTabContent(context);
        expect(html).toContain('id="ctxRingStage"');
        expect(html).toContain('9,000 → 2,100');
        expect(html).toContain('No per-request readings');
        expect(html).toContain('id="ctxLocateLargestBtn"');
        expect(html).not.toMatch(/data-scroll-to="ctxHistory"|data-ctx-point=|id="ctxOpenRequest"/);
    });
});

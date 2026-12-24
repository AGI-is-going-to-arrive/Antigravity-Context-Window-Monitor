import { expect, it, vi } from 'vitest';
import { readRequestsIsland, readRequestsUpdate } from '../src/client/browser/requests-island';
import { buildDisplayMetadata, withDisplayMetadata } from '../src/core/display-identity';
import { parseGMEntry } from '../src/gm/parser';
import { buildMonitorTabsPayload } from '../src/webview-document';
import { REQUESTS_ISLAND_OPEN } from '../src/webview-requests-tab';

const root = (raw?: string, state?: string) => ({
    querySelector: (selector: string) => selector === '#acmRequestsRowsJson'
        ? raw && { content: { textContent: raw } } : { getAttribute: () => state },
}) as unknown as ParentNode;

it('reuses only the same complete request island across polls, even when the surrounding tab changes', () => {
    const stage = vi.fn(() => root());
    const display = buildDisplayMetadata({
        scope: { host: 'ide', windowId: 'fixture' }, secret: new Uint8Array(32).fill(3), language: 'en',
    }, {
        trajectories: [{ cascadeId: 'c', summary: 'A </template> & B' }],
        fallbacks: [], active: [], settled: [],
    });
    const call = parseGMEntry({
        executionId: 'exec', stepIndices: [1],
        chatModel: { model: 'gemini-4-carbon', usage: { inputTokens: 60, outputTokens: 400 } },
    });
    const now = Date.parse('2026-12-07T00:00:00Z');
    const render = (time: number, speedMetricMode: 'decode' | 'e2e', streamingSeconds = 2) => buildMonitorTabsPayload(
        withDisplayMetadata({ now: time, speedMetricMode, privacyMasked: true, gmConversations: {
            c: { cascadeId: 'c', title: 'fixture', totalSteps: 1, coveredSteps: 1, checkpointSummaries: [], coverageRate: 1,
                calls: [{ ...call, createdAt: new Date(now - 1_000).toISOString(), streamingSeconds, ttftSeconds: 1 }] },
        } }, display),
    ).requests;
    const initial = render(now, 'decode');
    const current = readRequestsUpdate(initial, null, stage);
    expect(current?.rows).toHaveLength(1);
    expect(current?.rows[0]).toMatchObject({ timestampMs: now - 1_000 });
    expect(current?.rows[0]).not.toHaveProperty('ageMin');
    expect(current?.speedMetricMode).toBe('decode');
    expect(readRequestsUpdate('<!-- changed -->' + render(now + 4_000, 'decode'), current, stage)).toBe(current);
    const e2e = render(now + 8_000, 'e2e');
    expect(e2e).toContain('133.3');
    const changed = readRequestsUpdate(e2e, current, stage);
    expect(changed?.speedMetricMode).toBe('e2e');
    expect(readRequestsUpdate(render(now + 9_000, 'e2e', 4), changed, stage)?.rows[0].streamingSeconds).toBe(4);
    expect(readRequestsUpdate(e2e, null, stage)).not.toBe(changed);
    expect(stage).not.toHaveBeenCalled();
});

it('revokes missing, truncated and malformed payloads, and does not cache legacy preferences by row bytes', () => {
    const raw = '{"rows":[{"id":"id","model":"Gemini"}]}';
    const original = readRequestsIsland(root(raw, '{"currency":"CAD","speedMetricMode":"decode"}'));
    const next = readRequestsUpdate(REQUESTS_ISLAND_OPEN + raw + '</template>', original,
        () => root(raw, '{"currency":"USD","speedMetricMode":"e2e"}'));
    expect(next).toMatchObject({ currency: 'USD', speedMetricMode: 'e2e' });
    for (const html of ['', REQUESTS_ISLAND_OPEN, REQUESTS_ISLAND_OPEN + '{</template>',
        REQUESTS_ISLAND_OPEN + '{"rows":[{}]}</template>', REQUESTS_ISLAND_OPEN + '{"rows":[],"history":{}}</template>']) {
        expect(readRequestsUpdate(html, original, () => root())).toBeNull();
    }
});

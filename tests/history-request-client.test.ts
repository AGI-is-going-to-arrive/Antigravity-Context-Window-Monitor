import { expect, it } from 'vitest';
import { mountRequestsVirtualizer } from '../src/client/browser/requests-virtualizer';
import { decodeRequestRows, requestRowHeight, type RequestHistoryTable } from '../src/webview-requests-tab';

const display = {
    sessionHandle: 's:' + 'a'.repeat(24), workspaceHandle: 'w:' + 'b'.repeat(24),
    sessionLabel: 'Local fixture', workspaceLabel: 'Fixture project',
};
const now = Date.UTC(2026, 5, 1, 12);
const call = (i: number, at: number | null): RequestHistoryTable['sessions'][number][1][number] =>
    ['r:' + i.toString(16).padStart(24, '0'), 0, null, at, 20, 8, 2, null, null, null, null, false, 0];

it('never exports a partial ledger or restores stale rows from a mixed island', () => {
    const history: RequestHistoryTable = { models: ['Gemini'], sessions: [[display, [call(1, now)]]] };
    const live = { id: 'r:' + 'c'.repeat(24), source: 'ide', model: 'Gemini', timestampMs: now } as const;
    const partial = decodeRequestRows({ rows: [live], history, historyState: 'checking' });
    expect(partial).toEqual([live]);
    const body = { innerHTML: '' }, count = { setAttribute() {}, textContent: '' };
    const container = { clientWidth: 320, addEventListener() {}, removeEventListener() {},
        querySelector: (s: string) => s === '#reqListBody' ? body : s === '#reqCountReadout' ? count : null,
    } as unknown as HTMLElement;
    const ctrl = mountRequestsVirtualizer({ container, initialRows: partial, historyState: 'checking' });
    expect(count.textContent).toBe('1 / —');
    expect(ctrl.exportFullCsv().rowCount).toBe(0);
    ctrl.updateRows([], { historyState: 'unavailable' });
    expect(count.textContent).toBe('—');
    expect(body.innerHTML).toMatch(/History unavailable|历史暂不可用/);
    ctrl.updateRows(decodeRequestRows({ rows: [live], history }));
    expect(count.textContent).toBe('2 / 2');
    expect(ctrl.exportFullCsv().rowCount).toBe(2);
    ctrl.updateRows([]);
    expect(count.textContent).toBe('0 / 0');
    ctrl.dispose();
});

it('keeps an explicit history filter, scroll anchor and opaque identities across empty and mixed polls', () => {
    const calls = Array.from({ length: 10_000 }, (_, i) => call(i, i % 3 ? null : now - i));
    const history: RequestHistoryTable = { models: ['Gemini'], sessions: [[display, calls]] };
    const live = { id: 'r:' + 'c'.repeat(24), source: 'ide', model: 'Gemini', timestampMs: now } as const;
    const body = { innerHTML: '' };
    const scroller = { scrollTop: 0, clientHeight: 320, addEventListener() {}, removeEventListener() {} };
    const container = {
        clientWidth: 360, addEventListener() {}, removeEventListener() {},
        querySelector: (s: string) => s === '#reqListBody' ? body : s === '#requestsVirtualScroller' ? scroller : null,
    } as unknown as HTMLElement;
    const ctrl = mountRequestsVirtualizer({
        container, privacyMasked: true, initialRows: decodeRequestRows({ rows: [], history }),
    });
    expect(ctrl.getFilteredRows()).toHaveLength(10_000);
    expect(ctrl.getMountedRowCount()).toBeLessThanOrEqual(38);
    ctrl.setFilter({ sourceFilter: 'history', timeRange: '24h', nowMs: now });
    expect(ctrl.getFilteredRows()).toHaveLength(3334);
    const height = requestRowHeight(360);
    scroller.scrollTop = 500 * height + 4;
    const anchor = ctrl.getFilteredRows()[500].id;
    calls.unshift(call(10_001, now));
    ctrl.updateRows(decodeRequestRows({ rows: [live], history }));
    expect(scroller.scrollTop).toBe(501 * height + 4);
    expect(body.innerHTML).toContain(anchor);
    expect(ctrl.getFilteredRows().every(r => r.source === 'history' && r.tariff === null)).toBe(true);
    ctrl.updateRows([live]);
    expect(ctrl.getFilteredRows()).toHaveLength(0);
    expect(body.innerHTML).not.toContain(anchor);
    ctrl.updateRows(decodeRequestRows({ rows: [live], history }));
    expect(ctrl.getFilteredRows()).toHaveLength(3335);
    ctrl.setPrivacyMasked(true);
    expect(body.innerHTML).not.toMatch(/Local fixture|Fixture project/);
    expect(ctrl.getFilteredRows().every(r => !r.display)).toBe(true);
    ctrl.updateRows([]);
    expect(body.innerHTML).not.toContain('data-open-wf');
    ctrl.dispose();
});

import { expect, it } from 'vitest';
import { mountRequestsVirtualizer } from '../src/client/browser/requests-virtualizer';
import { requestRowHeight, type RequestLedgerRow } from '../src/webview-requests-tab';

const sessionHandle = 's:' + 'a'.repeat(24);
const row = (i: number, extra: Partial<RequestLedgerRow> = {}): RequestLedgerRow => ({
    id: 'r:' + i.toString(16).padStart(24, '0'), sessionHandle, model: 'Alpha',
    timestampMs: 1000 + i, source: 'ide', retries: 1, ...extra,
});

function ledger(initialRows: RequestLedgerRow[]) {
    const body = { innerHTML: '' };
    const scroller = { scrollTop: 0, clientHeight: 320, addEventListener() {}, removeEventListener() {} };
    const container = {
        clientWidth: 360, addEventListener() {}, removeEventListener() {},
        querySelector: (s: string) => s === '#reqListBody' ? body : s === '#requestsVirtualScroller' ? scroller : null,
    } as unknown as HTMLElement;
    return { body, scroller, ctrl: mountRequestsVirtualizer({ container, initialRows }) };
}

it('returns to the filtered identity and fractional scroll anchor after an insertion and a full-session detour', () => {
    const rows = Array.from({ length: 240 }, (_, i) => row(i));
    rows.push(row(251, { source: 'app' }), row(252, { status: 'failed' }), row(253, { model: 'Beta' }), row(301));
    const { ctrl, scroller, body } = ledger(rows);
    ctrl.setFilter({ bucket: { fromMs: 1001, toMs: 1300 }, sourceFilter: 'ide', searchQuery: 'Alp',
        modelFilter: 'Alpha', statusFilter: 'retried', sortCol: 'time', sortDir: 'desc' });
    expect(ctrl.getFilteredRows()).toHaveLength(239);
    const anchor = ctrl.getFilteredRows()[112].id;
    const h = requestRowHeight(360);
    scroller.scrollTop = 112 * h + 7;
    const restore = ctrl.captureView();
    ctrl.setFilter({ sessionFilter: sessionHandle, timeRange: 'all' }, true);
    expect(ctrl.getFilteredRows()).toHaveLength(rows.length);
    ctrl.updateRows([row(300), ...rows]);
    expect(restore(anchor)).toBe(true);
    expect(ctrl.getFilteredRows()).toHaveLength(240);
    expect(ctrl.getFilteredRows()[113].id).toBe(anchor);
    expect(scroller.scrollTop).toBe(113 * h + 7);
    expect(body.innerHTML).toContain(anchor);
    expect(ctrl.getMountedRowCount()).toBeLessThanOrEqual(60);
    ctrl.dispose();
});

it('rejects unavailable or corrected requests without applying old filters and invalidates returns on remasking', () => {
    const { ctrl } = ledger([row(1), row(2)]);
    ctrl.setFilter({ statusFilter: 'retried', searchQuery: 'Alpha' });
    const restore = ctrl.captureView();
    ctrl.resetAllFilters();
    ctrl.updateRows([row(2)]);
    expect(restore(row(1).id)).toBe(false);
    ctrl.updateRows([row(1, { status: 'failed' }), row(2)]);
    expect(restore(row(1).id)).toBe(false);
    expect(ctrl.getFilteredRows()).toHaveLength(2);
    ctrl.setPrivacyMasked(true);
    expect(restore()).toBe(false);
    const after = ctrl.captureView();
    ctrl.dispose();
    expect(after()).toBe(false);
});

it('keeps a user selection within its session when a different origin is withdrawn, including retry and CSV', () => {
    const origin = row(1);
    const target = row(2, { model: 'Shared' });
    const peer = row(3, { sessionHandle: 's:' + 'b'.repeat(24), model: 'Shared' });
    const { ctrl, body } = ledger([origin, target, peer]);
    ctrl.setFilter({ sessionFilter: sessionHandle }, true);
    ctrl.setFilter({ searchQuery: 'Shared' });
    for (const rows of [[origin, target, peer], [peer, target]]) {
        ctrl.updateRows(rows);
        expect(ctrl.hasScope()).toBe(true);
        expect(ctrl.getFilteredRows().map(r => r.id)).toEqual([target.id]);
        expect(body.innerHTML).toContain(target.id);
        expect(ctrl.exportFullCsv().rowCount).toBe(1);
        expect(ctrl.exportFullCsv().csv).not.toContain(peer.id);
    }
    ctrl.updateRows([peer]);
    expect(ctrl.getFilteredRows()).toHaveLength(0);
    expect(ctrl.exportFullCsv().rowCount).toBe(0);
    ctrl.updateRows([target, peer], { historyState: 'unavailable' });
    expect(ctrl.exportFullCsv().rowCount).toBe(0);
    ctrl.updateRows([peer, target]);
    expect(ctrl.exportFullCsv().csv.split('\n')[1]).toContain(target.id);
    ctrl.setPrivacyMasked(true);
    expect(ctrl.getFilteredRows()).toHaveLength(2);
    ctrl.setFilter({ sortCol: 'time', sortDir: 'asc' });
    expect(ctrl.exportFullCsv().rowCount).toBe(0);
    ctrl.setFilter({ sessionFilter: peer.sessionHandle });
    expect(ctrl.exportFullCsv().rowCount).toBe(1);
    expect(ctrl.exportFullCsv().csv).not.toContain(target.id);
    ctrl.dispose();
});

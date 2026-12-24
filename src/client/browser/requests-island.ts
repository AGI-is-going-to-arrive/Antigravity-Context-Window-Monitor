import { decodeRequestRows, REQUESTS_ISLAND_OPEN, type RequestRowsIsland } from '../../webview-requests-tab';

type RequestsData = Omit<RequestRowsIsland, 'history'> & { raw: string; selfContained: boolean };

function parseIsland(raw: string, fallback: () => ParentNode): RequestsData | null {
    try {
        const parsed = JSON.parse(raw) as RequestRowsIsland;
        if (!Array.isArray(parsed?.rows)) { return null; }
        const rows = decodeRequestRows(parsed);
        if (rows.some(r => typeof r?.id !== 'string' || typeof r.model !== 'string')) { return null; }
        let { currency, speedMetricMode } = parsed;
        const selfContained = currency != null && speedMetricMode != null;
        if (!selfContained) {
            // Old hosts kept display settings in the surrounding HTML.
            const state = fallback().querySelector('[data-req-state]')?.getAttribute('data-req-state');
            if (state) {
                const settings = JSON.parse(state) as RequestRowsIsland;
                currency ??= settings.currency;
                speedMetricMode ??= settings.speedMetricMode;
            }
        }
        return {
            raw, rows, currency, selfContained, tariffs: parsed.tariffs, historyState: parsed.historyState,
            speedMetricMode: speedMetricMode === 'e2e' || speedMetricMode === 'decode' ? speedMetricMode : undefined,
        };
    } catch { return null; }
}

export function readRequestsIsland(root: ParentNode): RequestsData | null {
    const tpl = root.querySelector<HTMLTemplateElement>('#acmRequestsRowsJson');
    const raw = tpl?.content?.textContent || tpl?.textContent || '';
    return raw ? parseIsland(raw, () => root) : null;
}

/** Only called after the host frame has passed the privacy check. The renderer appends a
 * single JSON template and escapes HTML metacharacters. Older markup uses the DOM path. */
export function readRequestsUpdate(
    html: string, current: RequestsData | null, stage: (html: string) => ParentNode,
): RequestsData | null {
    const start = html.indexOf(REQUESTS_ISLAND_OPEN);
    const end = '</template>';
    if (start < 0 || !html.endsWith(end)) { return readRequestsIsland(stage(html)); }
    const raw = html.slice(start + REQUESTS_ISLAND_OPEN.length, -end.length);
    if (raw.includes('<') || raw.includes('&')) { return readRequestsIsland(stage(html)); }
    if (current?.selfContained && current.raw === raw) { return current; }
    return parseIsland(raw, () => stage(html));
}

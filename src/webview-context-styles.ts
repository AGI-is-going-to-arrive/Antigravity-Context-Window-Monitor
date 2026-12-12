/** Styles shared by the Sidecar and IDE Context panes. */
export function getContextTabStyles(): string {
    return `
.ctx-v2-tab {
    container:context / inline-size; color:var(--ed-ink); font-size:14px; line-height:1.5;
    font-variant-numeric:tabular-nums; overflow-wrap:anywhere;
}
.ctx-v2-tab [hidden] { display:none; }
.ctx-v2-tab :is(h2,h3,p) { margin:0; color:inherit; }
.ctx-v2-tab h2 { font-size:21px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1 1 6em; }
.ctx-v2-tab h3 { font-size:18px; }
.ctx-v2-tab :is(button,select,input),#ctxBackToContext {
    min-height:34px; min-width:0; max-width:100%; font:inherit; font-size:13px; line-height:1.35;
    padding:5px 10px; border:1px solid var(--ed-control-border); border-radius:var(--ed-radius-sm);
    background:var(--ed-surface); color:var(--ed-ink); cursor:pointer; white-space:normal; overflow-wrap:anywhere;
}
.ctx-v2-tab input { cursor:text; caret-color:var(--ed-accent-text); }
.ctx-v2-tab input::placeholder { color:var(--ed-ink-muted); opacity:1; }
.ctx-v2-tab :is(button,input,select,summary):focus-visible,#ctxBackToContext:focus-visible {
    outline:2px solid var(--ed-focus); outline-offset:1px;
}
.ctx-v2-tab button:hover:not(:disabled),#ctxBackToContext:hover { background:var(--ed-surface-well); }
.ctx-v2-tab button:disabled { color:var(--ed-ink-muted); cursor:default; }
.cx-line,.cx-group,.cx-counts,.cx-capacity,.cx-remaining { display:flex; align-items:center; flex-wrap:wrap; gap:8px; min-width:0; }
.cx-line { justify-content:space-between; }
.cx-group { gap:4px; }
.cx-group button { border-color:transparent; background:transparent; font-weight:550; }
.cx-group button[aria-pressed=true],.cx-group button[aria-pressed=true]:hover:not(:disabled) {
    color:var(--ed-accent-text); background:var(--ed-soft); text-decoration:underline; text-underline-offset:3px;
}
.cx-summary { margin:20px 0 0; }
.cx-capacity { gap:clamp(16px,5cqi,64px); }
.cx-remaining { font-size:16px; align-items:baseline; }
.cx-remaining strong {
    font-family:var(--ed-numbers,inherit); font-size:clamp(32px,4.5cqi,48px); font-weight:650;
    letter-spacing:-.03em; line-height:1.3; color:var(--ed-highlight);
}
.cx-meter { flex:1 1 290px; min-width:0; color:var(--ed-ink-secondary); }
.cx-meter .cx-line { gap:2px 5px; justify-content:start; }
.cx-meter .cx-line span+span { margin-inline-start:auto; }
.cx-meter b,.cx-legend b { font-size:16px; color:var(--ed-ink); font-weight:650; }
.cx-track { height:9px; border-radius:5px; background:var(--ed-track); margin-bottom:9px; overflow:hidden; }
.cx-track i { display:block; height:100%; background:var(--cx-signal,var(--ed-meter)); }
.cx-summary[data-tone=warn] { --cx-signal:var(--ed-warn); --cx-alert:var(--ed-warn-text); }
.cx-summary[data-tone=danger] { --cx-signal:var(--ed-danger); --cx-alert:var(--ed-danger-text); }
.cx-summary .cx-note b { color:var(--cx-alert); }
.cx-counts { gap:4px 16px; color:var(--ed-ink-secondary); font-size:13px; margin-top:8px; }
.cx-counts b { color:var(--ed-ink); }
.ctx-v2-tab .cx-note,#ctxBasisHelp,.cx-part { color:var(--ed-ink-muted); font-size:13px; margin-top:6px; }
.cx-summary .cx-note,#ctxBasisHelp { display:inline-block; }
#ctxBasisHelp summary { color:var(--ed-accent-text); cursor:pointer; padding:3px 6px; }
#ctxBasisHelp[open] { display:block; }
#ctxHistoryLink { color:var(--ed-accent-text); border:0; padding:4px 6px; text-decoration:underline; text-underline-offset:3px; }
.cx-summary:has(#ctxHistoryLink) + .ctx-v2-viz-card { margin-top:6px; }
.cx-compression,.cx-selection { background:var(--ed-surface-well); border-radius:var(--ed-radius-sm); padding:8px 12px; margin-top:8px; }
.cx-compression b { color:var(--ed-warn-text); }
#ctxHistory,.cx-explore { border-top:1px solid var(--ed-border); margin-top:20px; padding-top:16px; }
#ctxHistory .cx-group button { min-width:34px; border-color:var(--ed-border); }
.cx-bars { display:flex; gap:2px; overflow-x:auto; height:96px; scrollbar-width:thin; margin-top:6px; }
.cx-bars .cx-point { position:relative; flex:1 0 24px; border:0; padding:16px 0 1px; display:flex; align-items:end; justify-content:center; background:transparent; }
.cx-bars:not(:has(i)) { height:44px; }
.cx-bars .cx-point:is(:focus-visible,[aria-pressed=true]) { outline:2px solid var(--ed-focus); outline-offset:-2px; background:var(--ed-soft); }
.cx-point i { display:block; width:70%; max-width:52px; background:var(--ed-bar); }
.cx-point[aria-pressed=true] i { background:var(--ed-selected); }
.cx-point[data-compressed] span:first-child { position:absolute; top:2px; color:var(--ed-warn-text); font-size:10px; }
#ctxOpenRequest,#ctxLocateLargestBtn,#ctxShowAll,#ctxBackToContext,.cx-part button { color:var(--ed-accent-text); font-weight:600; }
#ctxBackToContext { margin-bottom:var(--ed-gap); }
.cx-panel { margin-top:clamp(22px,4cqi,48px); }
.ctx-v2-viz-card { background:var(--ed-surface); padding-block:14px; }
.cx-group small,.cx-meter small { font-size:12px; background:var(--ed-surface-well); padding:2px 6px; color:var(--ed-ink-secondary); border-radius:4px; margin-left:5px; }
.cx-visual { display:grid; grid-template-columns:41% minmax(0,1fr); gap:4%; align-items:start; margin-top:12px; }
.cx-figure { display:flex; flex-direction:column; align-items:center; gap:18px; text-align:center; padding-top:18px; }
#ctxRingStage { width:min(100%,clamp(218px,26cqi,275px)); aspect-ratio:1; position:relative; }
#ctxRingStage svg,.cx-map { width:100%; display:block; }
.cx-center { position:absolute; inset:15%; display:flex; flex-direction:column; justify-content:center; pointer-events:none; }
.cx-center span,.cx-caption { color:var(--ed-ink-secondary); text-wrap:balance; }
.cx-center b { font-size:clamp(30px,4cqi,42px); font-weight:600; line-height:1.25; letter-spacing:-.03em; }
.cx-caption { line-height:1.75; max-width:26em; }
.cx-caption b { color:var(--ed-ink); }
.cx-visual [data-partition-key] { cursor:pointer; }
#ctxTreemapStage,#ctxWaffleStage { width:min(100%,340px); }
.ctx-v2-tab .ctx-waffle-400 { display:grid; grid-template-columns:repeat(20,1fr); grid-template-rows:repeat(20,1fr); gap:2px; aspect-ratio:1; }
.ctx-v2-tab .wf-cell { min-width:0; min-height:0; overflow:hidden; background:var(--cx-color); }
.ctx-v2-tab .wf-cell[data-partition-key=other] { background:var(--ctx-cat-other); }
.ctx-v2-tab .wf-cell:has(svg) { background:var(--ed-surface); }
.ctx-v2-tab .wf-cell[data-partition-key=other] rect { fill:url(#cx-stripe); }
.ctx-v2-tab .wf-cell.is-selected { outline:1px solid var(--ed-ink); outline-offset:-1px; }
[data-a11y-pattern=false] rect[style*="--cx-pattern"] { fill:var(--cx-color); }
[data-a11y-pattern=true] rect[style*="--cx-pattern"] { fill:var(--cx-pattern); }
[data-a11y-pattern=false] #ctxRingStage [data-partition-key] { stroke:var(--cx-color); }
[data-a11y-pattern=true] #ctxRingStage [data-partition-key] { stroke:var(--cx-pattern); }
.cx-legend .ctx-v2-legend-btn {
    display:grid; grid-template-columns:12px minmax(0,1fr) auto 4.3em 12px; align-items:center;
    gap:12px; width:100%; text-align:right; font-size:15px; min-height:55px; padding:6px 14px;
    border:0; border-radius:0; background:transparent;
}
.ctx-v2-legend-btn + .cx-part + button { border-top:1px solid var(--ed-border); }
.cx-legend .ctx-v2-legend-btn span:first-of-type { text-align:left; font-weight:550; }
.ctx-v2-legend-btn::after { content:""; height:6px; width:6px; border:solid var(--ed-accent); border-width:0 1.5px 1.5px 0; transform:rotate(45deg); }
.ctx-v2-legend-btn[aria-expanded=true]::after { transform:rotate(225deg); }
.ctx-v2-legend-btn[aria-expanded=false]+.cx-part { display:none; }
.cx-part { margin:0 0 10px 14px; }
.cx-legend .ctx-v2-legend-btn:is(.cx-preview,[aria-pressed=true]) { background:var(--ed-soft); }
.cx-tools { margin-top:var(--ed-gap-sm); }
.cx-tools input { flex:1 1 150px; }
.cx-table { max-height:440px; overflow:auto; margin-top:6px; }
.cx-table table { width:100%; table-layout:fixed; border-collapse:collapse; font-size:12px; }
.cx-table :is(th,td) { padding:5px; border-bottom:1px solid var(--ed-border); text-align:right; overflow-wrap:anywhere; }
.cx-table th { position:sticky; top:0; background:var(--ed-surface-well); color:var(--ed-ink-secondary); font-weight:500; z-index:1; }
.cx-table :is(th,td):first-child { width:38%; text-align:left; }
.cx-table .cx-cat-name { width:21%; text-align:left; color:var(--ed-ink-secondary); }
.cx-table tbody tr { cursor:pointer; }
.cx-table tbody tr:is(:hover,:focus-within,[data-inspecting=true]) { background:var(--ed-soft); }
.ctx-v2-tab .ctx-item-open-btn { display:flex; align-items:center; gap:6px; text-align:left; padding:1px; min-height:24px; width:100%; background:transparent; color:var(--ed-accent-text); border:0; }
.ctx-item-open-btn svg { flex:none; }
.ctx-item-open-btn span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
#ctxShowAll { width:100%; margin-top:var(--ed-gap-sm); }
.ctx-inspector-drawer { display:grid; gap:var(--ed-gap); overflow-wrap:anywhere; }
.ctx-inspector-live-badge { font-size:12px; color:var(--ed-ink-muted); }
.ctx-inspector-stats,.ctx-inspector-pager { display:flex; gap:var(--ed-gap-sm); flex-wrap:wrap; align-items:center; }
.ctx-inspector-chip { border-radius:var(--ed-radius-sm); background:var(--ed-surface-well); padding:6px 10px; }
.ctx-inspector-pre { white-space:pre-wrap; overflow:auto; max-height:52vh; }
.ctx-mcp-meta-grid > div { display:flex; justify-content:space-between; gap:var(--ed-gap); }
.ctx-transient-media-box img { max-width:100%; }
@container context (max-width:740px) {
    .cx-table .cx-bytes { display:none; }
    .cx-visual { grid-template-columns:minmax(0,1fr); gap:12px; }
    .cx-figure { flex-direction:row; gap:14px; padding:0; justify-content:center; }
    #ctxRingStage { width:min(43%,185px); flex:none; }
    .cx-center b { font-size:clamp(19px,6.3cqi,28px); }
    .cx-center span,.cx-caption { font-size:13px; }
    .cx-center span { line-height:1.25; overflow:hidden; text-overflow:ellipsis; }
    .cx-caption { max-width:45%; text-align:left; }
    #ctxWaffleStage,#ctxTreemapStage { width:min(50%,240px); }
    .cx-remaining { font-size:14px; gap:6px; }
    .cx-legend .ctx-v2-legend-btn { gap:7px; min-height:47px; font-size:14px; padding:6px 5px; }
    .cx-legend b { font-size:15px; }
}
@container context (max-width:540px) {
    .ctx-v2-tab h2 { font-size:16px; }
    .ctx-v2-tab h3 { font-size:17px; }
    .cx-group button { font-size:12px; padding:4px 6px; }
    .cx-group { gap:2px; }
    .cx-capacity { display:block; }
    .cx-meter { margin-top:10px; font-size:13px; }
    .cx-meter b { font-size:14px; }
    .cx-meter small { margin:0; }
    .cx-summary { margin-top:14px; }
    .cx-selection .cx-counts { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
    .cx-selection .cx-counts b { display:block; }
    .cx-bars { height:80px; }
    .cx-table .cx-cat-name { display:none; }
    .cx-table :is(th,td):first-child { width:48%; }
    .cx-table :is(th,td):nth-child(4) { width:21%; }
    .cx-table :is(th,td) { padding:5px 2px; }
    .ctx-v2-tab .ctx-item-open-btn span { white-space:normal; }
    .ctx-v2-tab .ctx-item-open-btn:focus-visible { outline-offset:-2px; }
}
@container context (max-width:270px) {
    .cx-figure { flex-direction:column; }
    .cx-caption { max-width:100%; }
    #ctxRingStage,#ctxWaffleStage,#ctxTreemapStage { width:min(100%,180px); }
    .cx-legend .ctx-v2-legend-btn { grid-template-columns:12px 1fr auto 12px; }
    .ctx-v2-legend-btn span:first-of-type { grid-column:2/-1; }
    .ctx-v2-legend-btn b { grid-column:2; }
}
@media (forced-colors:active) {
    .ctx-v2-tab :is(svg *, .wf-cell,.cx-track,.cx-track i,.cx-point i),.ctx-7bar-svg * { forced-color-adjust:none; }
    .cx-track { outline:1px solid CanvasText; background:Canvas; }
    .cx-track i { background:CanvasText; }
    .ctx-v2-tab button[aria-pressed=true] { outline:2px solid Highlight; outline-offset:-2px; }
}
    `;
}

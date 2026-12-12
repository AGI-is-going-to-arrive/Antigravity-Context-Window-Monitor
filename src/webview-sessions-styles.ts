/** Shared App pane / IDE WebView styles. Compact layouts follow pane width. */
export function getSessionsStyles(): string {
    return `
.sx, .sx-detail { color:var(--ed-ink); font-size:12.5px; font-variant-numeric:tabular-nums; min-width:0; overflow-wrap:anywhere }
.sx { container:sessions / inline-size; display:grid; grid-template-columns:minmax(0,1fr); gap:var(--ed-gap-sm) }
.sx :is(div,article,span,details,button,select,input), .sx-detail :is(div,button) { min-width:0 }
.sx [hidden], .sx :is([data-sx-error],.sx-chips):empty, .sx-detail [data-sx-error]:empty { display:none }
[data-sx-status] { color:var(--ed-unknown) }
.sx [data-sx-error], .sx-detail [data-sx-error], [data-sx-status=failed] { color:var(--ed-danger-text) }
[data-sx-status=retried] { color:var(--ed-warn-text) }
[data-sx-status=ok] { color:var(--ed-good-text) }
.sx :is(h3,dt,dd,dl), .sx-detail :is(dl,dt,dd,h4,p) { margin:0 }
.sx h3, .sx-detail h4 { font-size:15px; font-weight:650 }
.sx small, .sx dt, .sx-detail dt, .sx-detail p { color:var(--ed-ink-muted); font-size:12px; line-height:1.5; font-weight:450 }
.sx button, .sx-detail button { cursor:pointer; line-height:1.35 }
.sx button:disabled, .sx-detail button:disabled { cursor:default; opacity:.5 }
.sx-toolbar, .sx-head, .sx-list-tools, .sx-analysis-bar, .sx-chips { display:flex; flex-wrap:wrap; gap:var(--ed-gap-sm); align-items:center }
.sx-toolbar { display:grid; grid-template-columns:minmax(186px,1fr) fit-content(36%) repeat(3,minmax(108px,.52fr)) }
.sx-toolbar :is(input,select), .sx-analysis select, .sx-trend select { width:100%; text-overflow:ellipsis; background:var(--ed-surface) }
.sx-toolbar input { caret-color:var(--ed-accent); font-size:14px }
.sx-toolbar input::placeholder { color:var(--ed-ink-muted); opacity:1 }
.sx-switch { display:flex; flex-wrap:wrap; padding:3px; gap:2px; border-radius:var(--ed-radius-sm); background:var(--ed-surface-well) }
.sx-switch button { flex:1 0 auto; max-width:100%; min-height:max(26px,calc(var(--ed-control-height) - 6px)); padding:2px 8px; border:0; background:transparent; border-radius:var(--ed-radius-xs); color:var(--ed-ink-secondary); font-size:12px }
.sx-switch button[aria-pressed=true], .sx-rank > button[aria-pressed=true] { background:var(--ed-soft); color:var(--ed-accent-text); font-weight:680; text-decoration:underline; text-underline-offset:3px }
.sx .sx-chips button { display:flex; align-items:center; gap:6px; min-height:25px; max-width:min(100%,240px); border-radius:var(--ed-radius-pill); padding:2px 9px; color:var(--ed-accent-text); background:var(--ed-accent-tint); border-color:var(--ed-accent-border) }
.sx-chips span, .sx-title strong, .sx-rank > button span { white-space:nowrap; text-overflow:ellipsis; overflow:hidden }
.sx #historyGroups, .sx-detail dl { border-block-start:1px solid var(--ed-border) }
.sx-summary { display:grid; grid-template-columns:1fr 1.2fr 1.2fr 1.35fr 1fr 1fr; gap:var(--ed-gap); padding-block:var(--ed-gap-sm) var(--ed-gap) }
.sx-summary dd { margin:3px 0; font:700 clamp(18px,2cqi,24px)/1.18 var(--ed-numbers); letter-spacing:-.025em }
.sx-summary > div:first-child dd { font-size:clamp(24px,3.7cqi,40px); color:var(--ed-highlight) }
.sx-amount { font-family:var(--ed-numbers) }
.sx-summary small { display:block }
.sx-charts, .sx-analysis { display:grid; grid-template-columns:minmax(0,1.8fr) repeat(2,minmax(0,1fr)); border-top:1px solid var(--ed-border) }
.sx-charts { gap:var(--ed-gap); padding-block:var(--ed-gap) }
.sx:not([data-charts=true]) :is(.sx-charts,.sx-pending .sx-summary) { display:none }
.sx-analysis > div { padding:var(--ed-gap) }
.sx-head, .sx-analysis-bar, .sx-rank h3 { justify-content:space-between }
.sx-rank h3 { display:flex; align-items:center; margin:0 0 5px; gap:5px }
.sx-rank > button, .sx-bin { width:100%; display:flex; align-items:center; gap:var(--ed-gap-sm); padding:4px; border:0; min-height:32px; background:transparent; font-size:12px; text-align:start }
.sx-rank > button span { flex:1 }
.sx-rank strong { font-weight:580; text-align:end; min-width:36px }
.sx-rank i, .sx-bin i { width:30%; background:var(--ed-track); border-radius:3px; height:5px; overflow:hidden }
.sx-bin b, .sx-rank b { display:block; height:100%; background:var(--ed-bar) }
.sx-bars, .sx-timeline { display:flex; gap:2px; height:100px; position:relative; border-bottom:1px solid var(--ed-border); margin:var(--ed-gap-sm) 0 4px; background:linear-gradient(transparent 49%,var(--ed-border) 50%,transparent 51%) }
.sx-bars button, .sx-timeline button { flex:1; display:flex; align-items:flex-end; justify-content:center; background:transparent; min-width:0; padding:0; border:0; border-radius:var(--ed-radius-xs) }
.sx-bars i, .sx-timeline i { width:74%; max-width:36px; background:var(--ed-bar); border-radius:3px 3px 0 0 }
.sx-bars { margin-top:24px }
.sx-bars i { position:relative }
.sx-bars b { position:absolute; bottom:100%; left:50%; transform:translateX(-50%); font:600 11px/1.65 var(--ed-numbers); white-space:nowrap; color:var(--ed-ink) }
:is(.sx-bars,.sx-timeline,.sx-heat) button[aria-pressed=true] { outline:1px solid var(--ed-ink); outline-offset:-1px }
:is(.sx-bars,.sx-timeline) button[aria-pressed=true] i { background:var(--ed-selected) }
:is(.sx-bars,.sx-timeline,.sx-heat) button:focus-visible { outline:2px solid var(--ed-focus); outline-offset:1px }
.sx-bars button span { display:none; z-index:1; position:absolute; inset:auto 0 calc(100% + 20px); pointer-events:none; background:var(--ed-surface); padding:3px; color:var(--ed-ink); text-align:start }
.sx-bars button:focus-visible span, body:not([data-hide-hover-tips=true]) .sx-bars button:hover span { display:block }
.sx-analysis-bar { justify-content:flex-end }
.sx-analysis-bar small { margin-inline-end:auto }
.sx-analysis-bar button, .sx-jump, .sx-manage summary { background:transparent; border:0; color:var(--ed-accent-text); padding:4px 6px; font-size:12px; font-weight:550; min-height:var(--ed-control-height); border-radius:var(--ed-radius-sm) }
.sx-analysis-bar button::after { content:''; display:inline-block; width:6px; height:6px; margin:0 2px 2px 8px; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(45deg) }
.sx-analysis-bar button[aria-expanded=true]::after { transform:rotate(225deg) }
.sx-analysis { grid-template-columns:repeat(2,minmax(0,1fr)); gap:1px; background:var(--ed-border) }
.sx-analysis > * { background:var(--ed-surface) }
.sx-analysis > small { grid-column:1/-1; padding:var(--ed-gap) }
.sx-analysis .sx-head { margin-bottom:var(--ed-gap-sm) }
.sx-bin span { min-width:68px }
.sx-bin i { flex:1 }
.sx-heat { display:grid; grid-template-columns:auto repeat(24,minmax(0,1fr)); gap:2px; margin:var(--ed-gap-sm) 0 }
.sx-heat small { font-size:10px }
.sx-heat button { padding:0; min-height:16px; background:color-mix(in srgb,var(--ed-bar) var(--sx-weight),var(--ed-surface-well)); border-radius:2px; border:0 }
body:not([data-a11y-pattern=true]) :is([data-adaptive-cal-lvl],[data-bento-heat-lvl]) { background:var(--sx-heat) }
.sx-list-tools { margin-top:4px }
.sx-list-tools h3 { margin-inline-end:auto }
.sx-list-tools h3 span { font-weight:500; color:var(--ed-ink-muted) }
.sx-row { display:grid; gap:0 var(--ed-gap-sm); grid-template-columns:minmax(0,1fr) auto auto; align-items:center; padding:6px var(--ed-gap-sm); margin-inline-start:calc(var(--sx-depth,0) * var(--ed-gap)); border-bottom:1px solid var(--ed-border) }
.sx-row:last-child { border-bottom:none }
.sx-row[data-current=true] { background:var(--ed-soft) }
.sx-open { background:transparent; color:var(--ed-ink); border:0; text-align:start; padding:4px 0; display:flex; align-items:center; gap:var(--ed-gap); width:100% }
.sx-title { flex:1; display:flex; flex-wrap:wrap; align-items:center; gap:2px 6px }
.sx-title b { color:var(--ed-good-text); font-size:11.5px; font-weight:550 }
.sx-title strong, .sx-amount { font-size:14px; font-weight:630 }
.sx-title small { flex:1 0 100%; white-space:nowrap; text-overflow:ellipsis; overflow:hidden }
.sx-amount { text-align:end }
.sx-amount small { display:block; margin-top:2px }
.sx-manage summary { display:flex; align-items:center; cursor:pointer; color:var(--ed-ink-secondary); list-style:none }
.sx-manage summary::after { content:'⌄'; margin-inline-start:4px }
.sx-manage[open] { grid-column:1/-1 }
.sx-manage[open] summary::after { content:'⌃' }
.sx-files { padding:var(--ed-gap); background:var(--ed-surface-well); border-radius:var(--ed-radius-sm) }
.sx-files .ses-row-actions { margin-top:var(--ed-gap-sm) }
.sx-group > summary { padding:var(--ed-gap); background:var(--ed-surface-well); border-bottom:1px solid var(--ed-border); color:var(--ed-ink-secondary); font-weight:620 }
.sx-empty { padding:var(--ed-pad); text-align:center }
.sx-detail { display:grid; grid-template-columns:minmax(0,1fr); gap:var(--ed-gap-sm) }
.sx-detail h4 { margin-top:6px }
.sx-detail dl { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); padding-top:var(--ed-gap); gap:var(--ed-gap) }
.sx-detail dd { font-size:13px; font-weight:610 }
.sx :is(.sx-row,.sx-switch button:enabled,.sx-rank > button,.sx-manage summary,.sx-bars button):hover, .sx-detail button:enabled:hover { background-color:var(--ed-soft) }
.sx-open:hover strong { color:var(--ed-accent-text) }
@container sessions (min-width:601px) {
    #historyGroups { display:grid; grid-template-columns:minmax(0,1fr) auto auto }
    #historyGroups > .sx-row { grid-template-columns:subgrid }
    #historyGroups > * { grid-column:1/-1 }
    .sx-manage:not([open]) { grid-column:3 }
}
@media (forced-colors:active) {
    :is(.sx-bars,.sx-timeline) i, .sx-bin b, .sx-rank b, .sx-heat button:enabled { forced-color-adjust:none; background:CanvasText !important }
    :is(.sx-bars,.sx-timeline,.sx-heat) button[aria-pressed=true] { outline:2px solid Highlight }
}
@container sessions (max-width:960px) {
    .sx-toolbar { grid-template-columns:repeat(6,minmax(0,1fr)) }
    .sx-toolbar .sx-range, .sx-toolbar input { grid-column:span 3 }
    .sx-toolbar select { grid-column:span 2 }
    .sx-charts { grid-template-columns:repeat(2,minmax(0,1fr)) }
    .sx-trend { grid-column:1/-1; border-bottom:1px solid var(--ed-border) }
    .sx-summary { grid-template-columns:repeat(3,minmax(0,1fr)); row-gap:var(--ed-gap) }
}
@container sessions (max-width:600px) {
    .sx-toolbar { grid-template-columns:repeat(3,minmax(0,1fr)); gap:4px }
    .sx-toolbar select, .sx-list-tools select { grid-column:auto; padding-inline:2px; font-size:12px }
    .sx .sx-switch button { padding-inline:5px }
    .sx-summary { gap:6px }
    .sx-summary dd { font-size:17px }
    .sx:not([data-charts=true]) .sx-summary :is(small,div:nth-child(n+4)) { display:none }
    .sx-analysis, .sx-charts { grid-template-columns:minmax(0,1fr) }
    .sx-list-tools, .sx-analysis-bar { gap:4px }
    .sx-list-tools select { max-width:36%; flex:1 0 66px; text-overflow:ellipsis }
    .sx-row { grid-template-columns:minmax(0,1fr) auto; gap:0 4px; padding:4px var(--ed-gap-sm) }
    .sx-open { grid-column:1/-1; gap:6px }
    .sx-title strong, .sx-amount { font-size:13px }
    .sx-title strong { white-space:normal; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical }
    .sx-title small { white-space:normal; font-size:11px }
    .sx-amount { max-width:44% }
    .sx-jump { justify-self:start; padding-inline-start:0 }
    .sx-manage { justify-self:end; grid-column:2 }
    .sx-manage[open] { justify-self:stretch }
    .sx-manage[open] summary { justify-content:flex-end }
    @media (max-height:680px) {
        .sx:not([data-charts=true]) .sx-summary { display:none }
        .sx-toolbar { row-gap:2px }
        .sx-switch, .sx-row { padding-block:1px }
        .sx-list-tools { margin-top:0 }
        .sx-open { display:block; padding-block:2px }
        .sx-amount { display:block; max-width:none; text-align:start }
        .sx-amount small { float:right; margin:0 }
        .sx-title small { white-space:nowrap }
    }
}
@container sessions (max-width:330px) {
    .sx-bars b { display:none }
}
@media (max-width:620px) and (max-height:680px) {
    #slot-sessions > .ed-pane-header { position:absolute; clip-path:inset(50%) }
    .sx { gap:1px; margin-block-start:-8px }
}
`;
}

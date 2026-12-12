/** Request ledger and its persistent drawer. Scope to the actual panel, not the host window. */
export function getRequestsTabStyles(): string {
    return `
.req-tab-root {
    container: requests / inline-size;
    display:grid; grid-template-columns:minmax(0,1fr); gap:10px; min-width:0; color:var(--ed-ink);
    font-size:13px; line-height:1.4; font-variant-numeric:tabular-nums;
}
:is(.req-tab-root,.req-waterfall-drawer) [hidden] {display:none!important}
:is(.req-tab-root,.req-waterfall-drawer) :is(button,input,select) {
    min-width:0; margin:0; padding:5px 9px; min-height:28px; border:1px solid var(--ed-control-border);
    font:inherit; line-height:1.25; color:var(--ed-ink); background:var(--ed-surface);
    border-radius:var(--ed-radius-sm); box-sizing:border-box;
}
:is(.req-tab-root,.req-waterfall-drawer) :is(button,select) {cursor:pointer; font-weight:500}
:is(.req-tab-root,.req-waterfall-drawer) button:not(:disabled):hover,
.req-tab-root select:hover {background-color:var(--ed-surface-well)}
:is(.req-tab-root,.req-waterfall-drawer) button:disabled {color:var(--ed-ink-muted);cursor:default}
:is(.req-tab-root,.req-waterfall-drawer) button:is([aria-pressed="true"],[aria-expanded="true"]) {
    color:var(--ed-ink); font-weight:650; border-color:var(--ed-accent); background:var(--ed-soft);
}
:is(.req-tab-root,.req-waterfall-drawer) :is(button,select,input,[tabindex]):focus-visible {
    outline:2px solid var(--ed-focus); outline-offset:-2px; z-index:1;
}
.req-tab-root :is(select,button,input) {max-width:100%; text-overflow:ellipsis; overflow:hidden; white-space:nowrap}
.req-tab-root :where(.req-toolbar,.req-pickers,#reqCustomDates,#reqFilterMore,.req-tags,#reqFilterChipsSlot,
.req-more,.req-order,.req-export,#reqSummaryStatus,#req-ledger-heading,#reqChartControlsSlot,
#reqChartLegend,.rq-seg) {display:flex;align-items:center;min-width:0;gap:6px}
.req-toolbar {flex-wrap:wrap; padding-block:8px 12px}
#reqSearchInput::placeholder {color:var(--ed-ink-muted);opacity:1}
#reqTimeRange {max-width:35%}
.req-toolbar > :is(select,button,input),.req-pickers select {height:32px}
#reqSearchInput {flex:1 1 180px}
.req-pickers {flex:1.3 1 200px}
#reqModelFilter {width:15%; max-width:170px}
.req-pickers select {width:0;flex:1}
.req-pickers #reqSessionFilter {flex:1.3}
.req-tab-root button[data-req-toggle] i {
    display:inline-block; width:6px; height:6px; margin:0 2px 2px 7px;
    border:solid currentColor; border-width:0 1px 1px 0; transform:rotate(45deg);
}
.req-tab-root button[data-req-toggle][aria-expanded="true"] i {transform:rotate(225deg); margin-bottom:-1px}
#reqCustomDates,#reqFilterMore,.req-tags {flex:1 0 100%; flex-wrap:wrap}
#reqCustomDates label {display:flex;align-items:center;gap:5px}
#reqDateError {color:var(--ed-danger-text)}
.req-tab-root .req-tags:has(#reqFilterChipsSlot:empty) {display:none}
#reqFilterChipsSlot {flex-wrap:wrap; flex:1}
#reqFilterChipsSlot button {display:flex; align-items:center; gap:6px; max-width:min(100%,240px); background:var(--ed-soft); border-color:var(--ed-accent)}
#reqFilterChipsSlot span {overflow:hidden;text-overflow:ellipsis}
.req-tab-root .rq-seg {gap:2px; background:var(--ed-surface-well); padding:2px; border:1px solid var(--ed-border); border-radius:var(--ed-radius-sm)}
#reqSummaryStatus,.req-tab-root .rq-seg {flex-wrap:wrap}
.req-tab-root .rq-seg button {min-height:26px; padding:3px 7px; border:1px solid transparent; border-radius:var(--ed-radius-xs); color:var(--ed-ink-secondary); background:transparent}
.req-tab-root .rq-seg button[aria-pressed="true"] {color:var(--ed-accent-text);background:var(--ed-soft);text-decoration:underline;text-underline-offset:3px}
.req-kpi-grid {
    display:grid; grid-template-columns:1fr 1fr 1.08fr; grid-template-areas:"count wait cost" "result median cost" "metrics metrics metrics";
    align-items:center; column-gap:2.5%; padding-top:8px
}
#reqTotal,#slotActivityKpis,#reqExtraMetrics,#reqExtraMetrics[open]::details-content {display:contents}
#reqMetricsLabel {display:none}
.req-history {grid-column:1/-1}
#slot-activity button:not(#reqToList,[data-req-cta]) {
    border:0; background:transparent; text-align:left; white-space:normal;
    padding:4px; line-height:1.4; overflow-wrap:anywhere
}
.req-kpi-grid [data-req-m][aria-pressed=true] span {text-decoration:underline;text-underline-offset:4px;text-decoration-color:var(--ed-accent)}
#slot-activity button[data-req-f][aria-pressed=true] {background:var(--ed-soft); text-decoration:underline}
.req-kpi-grid :is(strong,b) {font-family:var(--ed-numbers); font-size:16px; letter-spacing:-.02em; color:var(--ed-ink)}
.req-kpi-grid small,.req-history,#reqChartScope,#reqReadout,#reqFilterMore>span {font-size:12px; color:var(--ed-ink-secondary)}
.req-kpi-grid [data-req-m=requests] {grid-area:count}
.req-kpi-grid [data-req-m=requests] :is(span,small) {color:inherit; font-size:15px}
.req-kpi-grid [data-req-m=requests] strong {font-size:clamp(29px,4cqw,39px);line-height:1.15;color:var(--ed-highlight)}
#reqSummaryStatus {grid-area:result}
.req-kpi-grid b {white-space:nowrap}
#reqSummaryStatus [data-req-f=failed],.req-state[data-state=failed] {color:var(--ed-fail)}
#reqSummaryStatus [data-req-f=retried],.req-state[data-state=retried] {color:var(--ed-retry)}
.req-kpi-grid [data-req-f=slow] {grid-area:wait;font-size:14px}
.req-kpi-grid [data-req-m=ttft] {grid-area:median}
.req-price {grid-area:cost}
.req-kpi-grid [data-req-m=cost] {font-size:14px}
.req-kpi-grid [data-req-m=cost] small {display:block;margin-top:5px}
.req-kpi-grid :is([data-req-f=slow] b,[data-req-m=cost] strong) {font-size:22px}
.req-metrics {grid-area:metrics;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-top:10px; border-top:1px solid var(--ed-border);padding-top:6px}
.req-metrics small {display:block}
.req-history {display:flex;align-items:center;gap:5px;flex-wrap:wrap}
#reqToList {margin-left:auto; border:0;color:var(--ed-accent-text);background:none}
.req-tab-root:has(#slotActivityKpis:empty) :is(#reqToList,#reqExtraMetrics,.req-chart-split,.req-ledger-card),
.req-chart-split:has(#reqChartScope:empty),#reqChartStage:has(#reqChartSvgHost:empty),
.req-ledger-card:has(.req-empty-cell) :is(#reqThead,.req-more,.req-order) {display:none}
.req-chart-split {display:grid;grid-template-columns:minmax(0,1fr);margin:5px 0 12px}
.req-chart-card,.req-ledger-card {min-width:0}
#reqChartControlsSlot {justify-content:space-between;flex-wrap:wrap}
#reqChartLabel {font-size:18px; font-weight:600; white-space:normal; text-align:left}
#reqTrendToggle {background:transparent; color:var(--ed-ink); margin-right:auto; border:0; padding:2px;display:flex;align-items:center;justify-content:start;flex:1;min-width:36px}
#reqTrendToggle:disabled i {display:none}
#reqTrendToggle:enabled:hover {background:var(--ed-surface-well)}
#reqTrendToggle i {flex:none}
#reqChartControlsSlot:has(#reqTrendToggle[aria-expanded="false"]) .rq-seg,
.req-chart-card:not(:has(.req-chart-hit)) :is(.rq-seg,#reqReadout,#reqChartLegend),.req-chart-split:has(#reqRankSlot:empty) #reqRankToggle {display:none}
#reqChartSvgHost {min-width:0; margin:8px 0 5px;overflow-x:auto}
#reqReadout {min-height:19px;text-align:right;overflow-wrap:anywhere;max-height:5.6em;overflow:auto}
#reqReadout:empty::after {content:attr(data-hint)}
#reqChartScope {margin:2px 0}
.req-chart-svg {display:block; width:100%;height:auto; min-width:260px}
.req-chart-svg text {fill:var(--ed-ink-muted); font:11px var(--ed-sans);pointer-events:none}
.req-chart-hit[role="button"] {cursor:pointer}
.req-chart-svg text.req-amount {fill:var(--ed-ink);font-weight:650;font-size:12px}
.req-chart-hit[aria-pressed=true] {stroke:var(--ed-selected);stroke-width:2}
.req-chart-svg .req-chart-hit:focus-visible,body:not([data-hide-hover-tips=true]) .req-chart-hit:hover {stroke:var(--ed-focus);stroke-dasharray:4 3;outline:none}
#reqChartLegend {gap:4px; flex-wrap:wrap; justify-content:center}
#reqChartLegend :is(button,span) {padding:2px 5px; min-height:26px; max-width:min(100%,220px); background:transparent; border:0; color:var(--ed-ink-secondary);font-size:11px}
#reqChartLegend button:is(:hover,[aria-pressed="true"]) {background:var(--ed-soft); color:var(--ed-ink)}
#reqChartLegend i {font-style:normal;margin-right:3px}
#reqRankSlot {display:none;min-width:0;padding:8px 0}
[data-rank-open=true] #reqRankSlot {display:block}
@container requests (width >= 820px) {
    [data-rank-open=true] .req-chart-split:has(#reqLeaderboardHost) {grid-template-columns:minmax(0,1fr) 272px;gap:20px}
}
.req-leaderboard .rq-seg button {flex:1 0 auto; padding-inline:4px;font-size:11.5px}
.req-lb-list {display:grid;gap:1px; margin-top:6px; overflow:auto; max-height:194px}
.req-lb-list button.req-lb-item {
    display:grid; grid-template-columns:minmax(0,1fr) auto; gap:4px 7px;
    min-height:36px; text-align:left; padding:5px; border:0; background:transparent;
}
.req-lb-item [data-lb-lbl] {text-overflow:ellipsis;overflow:hidden}
.req-lb-item[aria-pressed="true"] [data-lb-lbl]::before {content:'✓ '}
.req-lb-track {display:block;grid-column:1/-1; height:4px;background:var(--ed-track)}
.req-lb-track i {display:block;height:100%}
.req-muted,.req-empty-cell,#reqCountReadout {color:var(--ed-ink-muted)}
.req-tab-root #req-ledger-heading {flex-wrap:wrap; gap:6px 9px}
#reqTableHeading {font-size:18px}
#reqTableHeading .req-help {padding:0; width:24px;min-height:24px;font-size:13px; border-radius:50%;color:var(--ed-ink-secondary);vertical-align:middle}
.req-tab-root .req-order {display:none}
.req-export {margin-left:auto}
.req-export svg {display:none;width:14px;height:14px;stroke:currentColor;stroke-width:1.4;fill:none;stroke-linecap:round;stroke-linejoin:round}
#reqDownloadCsvBtn {color:var(--ed-accent-text);border-color:var(--ed-accent)}
#reqDrawerFeedback:has(textarea) {width:100%;min-width:0}
:is(#reqDrawerFeedback,#reqFeedback) textarea {display:block; width:100%; margin-top:5px; resize:vertical; font:11px var(--ed-mono); background:var(--ed-surface); color:var(--ed-ink); border:1px solid var(--ed-control-border)}
#reqFeedback:not(:empty) {padding:5px 12px 8px; color:var(--ed-ink-secondary); text-align:right}
#requestsVirtualScroller {overflow:auto;max-height:clamp(270px,52vh,590px);min-width:0;overflow-anchor:none;scroll-padding-top:36px}
#requestsVirtualScroller :is(table,thead,tbody,tr,td,th) {
    display:block; margin:0; padding:0; min-width:0; border:0; line-height:1.35; color:inherit;
}
#requestsVirtualScroller table {width:100%;font-variant-numeric:tabular-nums}
#reqThead {position:sticky;top:0;z-index:2;background:var(--ed-surface-well)}
#requestsVirtualScroller :is(.req-vrow,thead tr) {
    display:grid; align-items:center; box-sizing:border-box; padding:0 7px;
    grid-template-columns:9% minmax(0,1fr) 16% 11% 8% 9% 7% 8% 8% 9%;
    grid-template-areas:"time session model status ttft tokens cache speed delta cost";
    border-block-end:1px solid var(--ed-border);
}
#requestsVirtualScroller :is(th,td) {padding-inline:6px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#requestsVirtualScroller [data-virtual-spacer] td {padding:0}
#requestsVirtualScroller .req-vrow {cursor:pointer}
#requestsVirtualScroller .req-vrow:hover {background:var(--ed-surface-well)}
#requestsVirtualScroller .req-vrow:is(:focus-within,.is-active-drawer-row) {background:var(--ed-soft); box-shadow:inset 3px 0 var(--ed-accent)}
#reqThead th button {
    width:100%; min-height:33px; border:0; border-radius:0; color:var(--ed-ink-secondary); background:transparent;
    text-align:inherit; padding:3px 0; font-size:11.5px; font-weight:550;
}
#reqThead th button {white-space:normal;text-wrap:balance}
#reqThead th button span {margin-left:3px}
#reqThead th[aria-sort] button {color:var(--ed-ink);font-weight:700}
#requestsVirtualScroller .rq-time {grid-area:time;text-align:left}
#requestsVirtualScroller .rq-model {grid-area:model;text-align:left}
#requestsVirtualScroller .rq-session {grid-area:session;text-align:left}
.rq-tokens {grid-area:tokens}
.rq-cache {grid-area:cache}
.rq-ttft {grid-area:ttft}
.rq-speed {grid-area:speed}
.rq-delta {grid-area:delta}
.rq-cost {grid-area:cost}
.rq-status {grid-area:status}
.req-vrow td > :is(span,small) {display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.req-vrow .rq-model button {
    display:block; min-height:23px; padding:0; border:0; background:none; font-weight:600;
    color:var(--ed-ink); text-decoration:underline; text-underline-offset:2px;
}
.req-vrow small {margin-top:2px;color:var(--ed-ink-muted);font-size:11px}
.rq-time small + small {margin:0;line-height:1.2}
.req-vrow .rq-cost small,.req-vrow .rq-speed small {display:none}
#requestsVirtualScroller .req-warn {color:var(--ed-warn-text)}
.req-state {color:var(--ed-ok);font-weight:550}
:is(.req-vrow,.req-waterfall-drawer) small[data-state=unknown] {color:var(--ed-unknown)}
.req-vrow .rq-session>span {font-weight:600}
body[data-view-lang="both"] .req-vrow .req-state :is(.bi-en,.bi-zh) {color:inherit;font-size:11px}
body[data-view-lang="both"] .req-vrow .req-state .bi-sep {display:none}
body[data-view-lang="both"] .req-vrow .req-state .bi-zh {display:block}
body[data-view-lang="both"] .req-vrow .rq-cost span,
body[data-view-lang="both"] .req-vrow .req-state {white-space:normal;line-height:1.25;text-wrap:balance}
.req-state i {display:inline-block; width:6px;height:6px;margin:0 4px 1px 0; background:currentColor;border-radius:50%}
#requestsVirtualScroller .req-empty-cell {width:100%;padding:19px 8px;text-align:center;color:var(--ed-ink-secondary);white-space:normal}
.req-more {padding:8px 12px; flex-wrap:wrap}
.req-more button {border:0; background:var(--ed-surface-well)}
.req-edges {display:flex;gap:4px;margin-left:auto}
#reqPayloadSlot,#reqOrchSplitSlot {flex:1 0 100%; padding:5px 0}
.req-token-grid {display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:8px;margin:4px 0}
.req-token-grid i {display:block;height:4px;margin-top:5px}
.req-waterfall-drawer {display:grid;gap:12px;font-size:12px;line-height:1.45;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.req-waterfall-drawer > * {min-width:0}
.req-waterfall-drawer .wf-actions {display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.req-waterfall-drawer h3 {margin:6px 0;font-size:15px;line-height:1.35}
.req-waterfall-drawer small {display:block;font-size:11px;color:var(--ed-ink-secondary)}
.wf-id {font-family:var(--ed-mono);margin:3px 0 6px;user-select:all}
.wf-stats {display:grid;grid-template-columns:1fr 1fr;margin:0;border-block:1px solid var(--ed-border)}
.wf-stats div {padding:7px 2px}
.wf-stats dd {margin:3px 0 0;font-size:15px;font-weight:650}
.wf-stats dt,.wf-caption,.wf-stage-detail {font-size:11.5px;color:var(--ed-ink-secondary)}
.wf-stage-card {padding:8px 0;border-top:1px solid var(--ed-border)}
.wf-stage-head {display:flex;flex-wrap:wrap;gap:2px 9px;justify-content:space-between}
.wf-stage-track {position:relative;height:6px;background:var(--ed-track);margin:6px 0}
.wf-stage-fill {height:100%;position:absolute;border-radius:inherit}
@container requests (width < 975px) {
    #requestsVirtualScroller :is(.req-vrow,thead tr) {
        grid-template-areas:"time session model status ttft tokens cache speed cost";
        grid-template-columns:11% minmax(0,1fr) 18% 13% 9% 10% 8% 8% 10%;
    }
    #requestsVirtualScroller .rq-delta {display:none}
    .req-tab-root .req-order {display:flex;gap:3px}
    .req-order select {max-width:105px}
}
@container requests (width < 820px) {
    #reqRankSlot .req-leaderboard {max-width:none!important}
    .req-kpi-grid {grid-template-columns:1fr 1fr;grid-template-areas:"count result" "wait cost" "median cost" "metrics metrics"}
    #reqSummaryStatus {justify-content:end}
    .req-metrics {grid-template-columns:repeat(2,minmax(0,1fr))}
    #requestsVirtualScroller :is(.req-vrow,thead tr) {grid-template-areas:"time session model status ttft cost";grid-template-columns:13% minmax(0,1fr) 21% 17% 11% 15%}
    #requestsVirtualScroller :is(.rq-cache,.rq-speed,.rq-tokens) {display:none}
    .req-vrow .rq-cost small {display:block;margin:0 0 2px}
}
@container requests (width < 690px) {
    .req-toolbar .req-pickers {display:none;order:2;flex:1 0 100%}
    #reqModelFilter {flex:1 1 80px;max-width:none}
    #reqSearchInput {order:1;flex-basis:110px}
    .req-toolbar #reqPickers[data-open="true"] {display:flex;flex-wrap:wrap}
    #reqFilterMore {order:3}
    .req-pickers select {flex:1 1 95px}
    .req-pickers #reqSessionFilter {flex:1.3 1 110px}
}
@container requests (width < 570px) {
    .req-toolbar {gap:4px;padding-block:5px}
    #reqTimeRange {max-width:29%}
    .req-toolbar :is(button,select) {font-size:12px;padding-inline:5px}
    .req-kpi-grid {padding-top:0;grid-template-areas:"count result" "wait wait" "median median" "cost cost" "metrics metrics";grid-template-columns:minmax(0,1fr) minmax(36%,auto);gap:0}
    #reqSummaryStatus {display:grid;gap:0}
    #reqSummaryStatus button {text-align:right}
    .req-kpi-grid [data-req-m=requests] span {display:block}
    #slotActivityKpis button[data-req-f=slow] {border-top:1px solid var(--ed-border);border-radius:0;margin-top:5px;padding-top:5px;display:flex;align-items:center;justify-content:space-between}
    .req-kpi-grid :is([data-req-f=slow] b,[data-req-m=cost] strong) {font-size:19px}
    .req-chart-split {margin:0}
    .req-history button {min-height:24px;padding:3px 5px}
    .req-kpi-grid [data-req-m=cost] small {margin-top:2px}
    .req-metrics {font-size:12px;margin-top:4px;padding-top:3px}
    #slot-activity button:not(#reqToList,[data-req-cta]) {padding:2px}
    #reqStatusOptions {flex:1 1 auto;justify-content:space-around}
    .req-metrics small {display:none}
    .req-metrics strong {font-size:14px}
    #reqChartLabel,#reqTableHeading {font-size:16px}
    .req-export svg {display:block}
    .req-export span {display:none}
    .req-tab-root .req-export button {display:grid;place-items:center;min-width:28px}
    #reqChartControlsSlot .rq-seg {flex-basis:100%;justify-content:space-evenly}
    #requestsVirtualScroller #reqThead {display:none}
    #requestsVirtualScroller {scroll-padding-top:0}
    #requestsVirtualScroller .req-vrow {
        padding:4px 1px; grid-template-areas:"session status" "model time" "model cost";
        grid-template-columns:minmax(0,1fr) minmax(0,44%);grid-template-rows:1fr 1fr 1fr;column-gap:6px
    }
    #requestsVirtualScroller .req-vrow td {padding:0}
    #requestsVirtualScroller :is(.rq-ttft,.rq-model small) {display:none}
    #requestsVirtualScroller :is(.rq-time,.rq-cost,.rq-session) {display:flex;align-items:center;justify-content:end;gap:4px;font-size:12px}
    #requestsVirtualScroller .rq-time {flex-direction:row-reverse;justify-content:start}
    #requestsVirtualScroller .rq-session {justify-content:start;font-size:13px}
    .req-vrow small {margin:0}
    .req-vrow .rq-cost small {flex:none}
    .req-vrow .rq-model button {font-weight:450}
}
@media (max-width:690px) {
    .req-tab-root {gap:5px}
}
@media (max-width:690px) and (max-height:700px) {
    .req-tab-root {grid-template-columns:minmax(0,1fr) auto auto;gap:3px}
    .req-tab-root .req-tags,#reqFilterChipsSlot {flex-wrap:nowrap}
    #reqFilterChipsSlot {overflow-x:auto}
    .req-tags button {flex:none;min-height:24px;padding-block:2px}
    #reqExtraMetrics:not([open]) {grid-column:1/3}
    .req-tags,.req-ledger-card,#reqExtraMetrics[open],#slot-activity:has(details[open])+.req-chart-split,.req-chart-split:has(#reqChartStage:not([hidden]),#reqTrendToggle:disabled) {grid-column:1/-1}
    #slot-activity {display:contents}
    #reqTotal {display:block}
    #reqTotal span {display:none}
    #reqSummaryStatus {display:flex;grid-area:auto;grid-column:2/-1;gap:4px}
    #reqToList,.req-history:has(#reqScope:empty):has(#reqHistoryRetry:empty),
    .req-chart-split:has(#reqTrendToggle:enabled[aria-expanded=false]) :is(#reqChartScope,#reqRankSlot,#reqRankToggle),
    .req-toolbar:has(#reqFilterMore[hidden]) #reqStatusOptions {display:none}
    #reqExtraMetrics {display:block;min-width:0}
    #reqMetricsLabel {display:list-item;cursor:pointer;color:var(--ed-accent-text);line-height:28px}
    #reqMetricsLabel:focus-visible {outline:2px solid var(--ed-focus)}
    #reqExtraMetrics[open] #slotActivityKpis {display:grid;grid-template-areas:"wait" "median" "cost" "metrics"}
    .req-chart-split,.req-toolbar {margin:0;padding:0}
    .req-toolbar > :is(select,button,input) {height:28px}
}
@media (max-width:690px) and (max-height:550px) {
    .req-tab-root {row-gap:1px}
    #reqMetricsLabel {line-height:24px}
    #reqTrendToggle {min-height:24px}
    #slot-activity #reqTotal button {padding-block:0}
}
@media (forced-colors:active) {
    .req-tab-root [aria-pressed=true] {outline:2px solid Highlight;outline-offset:-2px}
    .req-chart-hit:focus,.req-chart-hit[aria-pressed=true] {stroke:Highlight}
    .req-state i,.req-token-grid i {forced-color-adjust:none;background:CanvasText!important}
    .req-chart-svg,#reqChartLegend i {forced-color-adjust:none;background:var(--ed-surface)}
    .req-chart-svg :is(rect:not(.req-chart-hit),path,line,g,circle),.wf-stage-track,.wf-stage-fill,.req-lb-track,[data-lb-bar] {forced-color-adjust:none}
}
`;
}

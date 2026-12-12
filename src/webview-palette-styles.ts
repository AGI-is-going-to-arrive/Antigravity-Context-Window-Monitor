/** Scoped to the settings editor. A closed editor keeps the existing two-column layout. */
export function paletteEditorStyles(): string {
    return `
#tab-settings .stg-categories:has(#settingsGroupDisplay[open] #paletteEditor[data-open]) > .stg-column { display:contents }
#settingsGroupDisplay:has(#paletteEditor[data-open]) { grid-column:1/-1 }
#paletteEditor {
  container:palette / inline-size; margin-block:12px; min-width:0; color:var(--ed-ink);
  font:500 12.5px/1.5 var(--ed-sans); font-variant-numeric:tabular-nums; overflow-wrap:anywhere;
  --pe-rule:1px solid var(--ed-border); --pe-top:var(--acm-topbar-h,118px);
}
#paletteEditor:empty, #paletteEditor [hidden], #paletteEditor .pe-note:empty, #paletteEditor .pe-error:empty { display:none }
#paletteEditor * { min-width:0; box-sizing:border-box }
#paletteEditor :is(button,select,input) {
  font:inherit; font-weight:600; line-height:1.3; max-width:100%; min-height:34px; padding:5px 9px;
  color:var(--ed-ink); background:var(--ed-input-bg); border:1px solid var(--ed-control-border);
  border-radius:7px; scroll-margin-block:calc(var(--pe-top) + 162px) 70px;
}
#paletteEditor button { cursor:pointer; background:transparent; white-space:normal }
#paletteEditor button.pe-link { color:var(--ed-accent-text); border-color:transparent; padding-inline:2px }
#paletteEditor button[aria-expanded]::before { content:'›'; display:inline-block; margin-inline-end:6px; font-size:15px }
#paletteEditor button[aria-expanded=true]::before { transform:rotate(90deg) }
#paletteEditor button:enabled:hover { background:var(--ed-surface-well) }
#paletteEditor :is([aria-checked=true],[aria-pressed=true]):is(button,button:hover) {
  background:var(--ed-soft); border-color:var(--ed-accent); color:var(--ed-accent-text); text-decoration:underline; text-underline-offset:3px;
}
#paletteEditor button.pe-primary:is(button,button:hover) { background:var(--ed-accent); color:var(--ed-accent-ink); border-color:var(--ed-accent) }
#paletteEditor :disabled { cursor:default; opacity:.6 }
#paletteEditor :focus-visible { outline:2px solid var(--ed-focus); outline-offset:2px }
#paletteEditor :is(.pe-error,[aria-invalid=true]) { color:var(--ed-danger-text,var(--ed-ink)); border-color:currentColor }
#paletteEditor fieldset { padding:0; margin:0; border:0 }
#paletteEditor .pe-note { color:var(--ed-ink-secondary); font-size:12px; margin-block:5px }
.pe-body { display:grid; gap:10px; align-items:start }
.pe-row { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-block:6px }
.pe-row > .pe-row { margin:0 }
.pe-fill { flex:1 1 0 }
#paletteEditor .pe-row:not(.pe-bars) > :last-child:not(:first-child) { margin-inline-start:auto }
.pe-split > * { width:calc(50% - 3px) }
.pe-list { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,232px),1fr)); gap:4px 10px }
#paletteEditor button.pe-choice { width:100%; display:flex; align-items:center; gap:6px; text-align:start; min-height:54px; border-color:transparent }
.pe-check { width:1em }
.pe-bands { display:grid; width:92px; border:var(--pe-rule); border-radius:4px; overflow:hidden }
.pe-bands span { display:grid; gap:2px; padding:3px 4px; grid-template-columns:1.35fr repeat(4,1fr) }
.pe-bands i { height:10px; border-radius:1px }
#paletteEditor > .pe-row .pe-bands { width:72px }
#paletteAdvanced, .pe-preview, .pe-actions, #paletteChoices { border-top:var(--pe-rule) }
#paletteEditor input[type=color] { padding:2px; width:46px; height:36px; cursor:pointer }
#paletteEditor [data-pe=hex] { font-family:monospace; min-width:min(105px,100%) }
.pe-chips { display:grid; grid-template-columns:repeat(6,1fr); gap:2px }
#paletteEditor .pe-chips button { padding:4px; border-color:transparent }
.pe-chips i { height:22px; border-radius:3px; display:block; outline:var(--pe-rule) }
#paletteEditor .pe-chips [aria-pressed=true] i { outline:2px solid currentColor }
.pe-well { padding:9px; border-radius:8px; background:var(--ed-surface-well) }
#paletteEditor [data-pe=name] { display:block; width:100%; margin-top:8px }
.pe-actions { background:var(--ed-surface); padding:1px 0 }
.pe-actions button { min-width:60px }
.pe-actions .pe-fill { color:var(--ed-accent-text); font-weight:650 }
.pe-preview { background:var(--ed-surface); z-index:2; padding-block:2px; border-bottom:var(--pe-rule); font-size:11.5px }
.pe-preview > .pe-row { margin:3px 0 }
#paletteEditor .pe-preview :is(button,select) { min-height:28px; padding:3px 5px }
#paletteEditor [data-pe=scene] { max-width:35%; text-overflow:ellipsis }
#paletteRatio i, .pe-row > i:not(.pe-bars i) { display:inline-block; width:17px; height:12px; border-radius:2px; outline:var(--pe-rule); vertical-align:middle }
.pe-sample { padding:4px 2px; font-size:11px }
.pe-sample .pe-row { margin:0; gap:4px }
.pe-sample .pe-hero { margin-bottom:6px; flex-wrap:nowrap; gap:8px }
.pe-read b { font-size:clamp(16px,6.8cqi,24px); line-height:1.3; font-weight:850 }
.pe-track { height:5px; border-radius:5px; position:relative; min-width:12px }
.pe-track i:first-child { display:block; height:100%; border-radius:inherit }
.pe-track i+i { position:absolute; top:-2px; bottom:-2px; width:1px }
.pe-ring { display:grid; place-items:center; position:relative; flex:none; width:43px; height:43px; font-weight:800 }
.pe-ring i { position:absolute; inset:0; border-radius:50%; mask:radial-gradient(closest-side,transparent calc(100% - 2px),black 0) }
.pe-ring i+i { inset:5px; mask:radial-gradient(closest-side,transparent calc(100% - 3px),black 0) }
.pe-bars { align-items:flex-end }
.pe-bars i { width:8px; border-radius:2px 2px 0 0; font-style:normal }
.pe-period { display:none }
.pe-zoom { padding:16px; border:1px solid var(--ed-control-border); width:min(1100px,96vw); max-height:92vh; background:var(--ed-surface); color:var(--ed-ink) }
.pe-zoom::backdrop { background:rgb(0 0 0/.45) }
.pe-compare { display:grid; gap:16px; grid-template-columns:repeat(auto-fit,minmax(min(100%,405px),1fr)) }
.pe-large { padding:10px; font-size:12.5px }
.pe-large .pe-read b { font-size:clamp(24px,4cqi,46px); letter-spacing:-.04em }
.pe-large .pe-row { gap:8px; margin-block:10px }
.pe-count { font-weight:850; font-size:28px; line-height:1 }
.pe-large .pe-columns { align-items:start }
.pe-large .pe-track { height:8px }
.pe-large .pe-bars { height:98px; justify-content:space-around; border-bottom:1px solid var(--pe-line) }
.pe-large .pe-bars i { display:block; width:10%; text-align:center; line-height:0 }
.pe-large .pe-bars span { display:block; transform:translateY(-10px) }
.pe-large .pe-quotas { display:block; border-inline-start:1px solid var(--pe-line); padding-inline-start:15px }
.pe-large .pe-quotas > .pe-row { display:grid; grid-template-columns:1fr auto; margin-block:13px }
.pe-large .pe-quotas .pe-track { grid-area:2/1/3/3 }
.pe-large .pe-quotas b { font-size:17px }
.pe-large .pe-foot { display:flex; border-block:1px solid var(--pe-line); padding-block:12px }
.pe-large .pe-foot .pe-fill { min-width:min(150px,100%) }
.pe-large .pe-foot .pe-dot { width:9px; height:9px; border-radius:50% }
.pe-parts { display:flex; height:12px; gap:2px }
.pe-parts i { flex-shrink:1 }
@media(min-height:431px) {
  #paletteEditor[data-long] .pe-actions { position:sticky; bottom:0; z-index:3 }
  .pe-preview { position:sticky; top:var(--pe-top) }
}
@container palette (min-width:816px) {
  .pe-body { grid-template-columns:1fr 1fr; gap:24px }
  .pe-controls { grid-area:1/1 }
  .pe-preview { grid-area:1/2; border-bottom:0; font-size:13px }
  .pe-period { display:flex }
  #paletteEditor :is(button,select,input) { scroll-margin-top:calc(var(--pe-top) + 10px) }
}
@container palette (max-width:380px) {
  #paletteEditor button { padding-inline:6px }
  #paletteEditor .pe-row { font-size:12px }
  #paletteEditor .pe-sample .pe-row { font-size:11px }
}
@media(max-width:480px) {
  .pe-large .pe-columns { display:block }
  .pe-large .pe-quotas { padding:0; border:0 }
}
`;
}

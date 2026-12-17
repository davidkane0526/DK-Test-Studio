#!/usr/bin/env node
'use strict';
// Inventory, not a CSS rewriter. SDK lint, actual runtime observations and
// migration candidates are separate records. None grants a waiver.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {file,pin}=require('./dkds-source.cjs');
const {inspectPluginCss,ruleBlocks}=require(file('sdk/visual-contract.js'));
const native=path.resolve(__dirname,'../integrations/dkds-native');
const sum=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const tally=(rows,select)=>rows.reduce((out,r)=>{const k=select(r);out[k]=(out[k]||0)+1;return out;},{});
const owners={
 A:{owner:'DKDS Unit / Theme',target:'existing public role, variant, token or part',action:'keep'},
 B:{owner:'DKTS rule + observed Unit writer',target:'existing Unit Layout track, gap or sizing',action:'review every matching state before removing any override'},
 C:{owner:'DKTS selector near standard controls',target:'verify public variant/parameter or request a generic one',action:'review; a selector alone does not establish a violation'},
 D:{owner:'DKTS domain',target:'DKTS panel/plot or semantic placement',action:'retain pending owner review'},
 E:{owner:'DKTS compatibility candidate',target:'host capability after parity on every supported host',action:'retain pending cross-host tests'}
};
// Only these individual declarations are fallbacks. Do not exempt an entire
// marker selector, other values, or unguarded graph geometry from review.
const compatibilitySlots=new Map([
 ['plot-layout',new Map([
  ['display',['display','flex']],['flexDirection',['flex-direction','column']],
  ['minWidth',['min-width','0']],['minHeight',['min-height','0']],
  ['overflowX',['overflow-x','hidden']],['overflowY',['overflow-y','hidden']],
  ['rowGap',['row-gap','8px','5px']],['columnGap',['column-gap','8px','5px']]
 ])],
 ['port-layout',new Map([
  ['display',['display','flex']],['alignItems',['align-items','center']],['minWidth',['min-width','0']],
  ['rowGap',['row-gap','7px']],['columnGap',['column-gap','7px']]
 ])],
 ['shrink',new Map([['minWidth',['min-width','0']],['minHeight',['min-height','0']]])],
 // Fields the host did not size (no Core size 'content' or widthPolicy); see panel-dc.js legacyFieldSize.
 ['field-size',new Map([['fieldSizing',['field-sizing','content']],
  ['minInlineSize',['min-inline-size','calc(2ch + 2 * var(--dkds-field-control-padding-inline,8px) + 2px)']]])],
 // Title-bar row buttons on hosts before DKDS 3.72.37 (no --dkds-row-button-size); see ui-shell.js markRowButtonSize.
 ['row-button',new Map([['rowGlyph',['--dkds-row-glyph','8px']],['inlineSize',['inline-size','20px']]])]
]);
// Match each original selector and value exactly. A field fallback marker never
// waives other slots or geometry on other controls.
const inlineFallback=new Map([
 ['.dkts-port-map-row select','fill'],
 ['#dktsKeithley4200Page .dkts-segment-footer select','fill'],
 ['#dktsKeithley4200Page .dkts-waveform-voltage-link :is(input,select)','fill'],
 ['#dktsKeithley4200Page .dkts-dc-reference :is(input,select)','unbounded'],
 ['#dktsKeithley4200Page .dkts-dc-terminal .dkts-dc-terminal-id>.dkts-native-field>:dkds(field-control)','unbounded'],
 ['#dktsKeithley4200Page .dkts-page-reference .dkts-dc-preset select','preset']
]);
const inlineFallbackValues={
 fill:{'inline-size':'100%','min-inline-size':'0','max-inline-size':'none'},
 unbounded:{'max-inline-size':'none'},
 preset:{'min-inline-size':'136px','max-inline-size':'min(210px,100%)'}
};
// Only the original directional slots under an explicit capability marker.
const containerFitFallback=new Map([
 ['#dktsKeithley4200Page .dkts-dc-terminal-id>.dkts-native-field:where([data-dkts-legacy-field-container-fit="accessory"])',{'margin-block-start':'0',flex:'0 1 146px'}],
 ['#dktsKeithley4200Page .dkts-dc-terminal .dkts-dc-terminal-id>.dkts-native-field:where([data-dkts-legacy-field-container-fit="accessory"])',{'inline-size':'auto',flex:'0 1 118px'}],
 ['#dktsKeithley4200Page [data-dkts-bias-row]:where([data-dkts-legacy-field-container-fit="bias"]) :dkds(field-control)',{
  'inline-size':'100%',width:'100%','max-inline-size':'none','min-inline-size':'0'
 }]
]);
// Verified Field shell, Panel body and field grid slots only; there is no general marker exemption.
const editorFlowFallback=new Map([
 ['.dkts-dc-reference .dkts-native-field:where([data-dkts-legacy-field-shell="inline"])',{'grid-template-columns':['auto minmax(0,1fr)','minmax(0,1fr)'],'align-items':['center']}],
 ['.dkts-page-reference .dkts-native-field:where([data-dkts-legacy-field-shell="inline"])',{'grid-template-columns':['auto minmax(0,1fr)'],'align-items':['center']}],
 ['.dkts-dc-segment-fields>.dkts-native-field:where([data-dkts-legacy-field-shell="segment"])',{flex:['1 1 58px']}],
 ['.dkts-dc-segment-fields>.dkts-native-field:has(select):where([data-dkts-legacy-field-shell="segment"])',{flex:['1 1 82px']}],
 ['[data-dkts-editor-kind="dc"] .dkts-dc-segment-fields>.dkts-native-field:where([data-dkts-legacy-field-shell="segment"])',{flex:['1 1 48px'],'min-width':['40px']}],
 ['[data-dkts-editor-kind="dc"] .dkts-dc-segment-fields>.dkts-native-field:has(select):where([data-dkts-legacy-field-shell="segment"])',{flex:['1.2 1 84px']}],
 ['.dkts-smu-pulse-options .dkts-timing-fields>.dkts-native-field:where([data-dkts-legacy-field-shell="timing"])',{'grid-template-columns':['auto minmax(48px,1fr)'],'grid-auto-flow':['column'],'align-items':['center'],flex:['1 1 180px','1 1 0'],'column-gap':['5px']}],
 ['.dkts-page-editor .dkts-smu-pulse-options .dkts-timing-fields>.dkts-native-field:where([data-dkts-legacy-field-shell="timing"])',{'grid-template-columns':['auto minmax(48px,1fr)'],'grid-template-rows':['auto']}],
 ['.dkts-smu-pulse-options .dkts-dc-limits :dkds(panel-body):where([data-dkts-legacy-panel-row-flow])',{display:['flex'],'flex-wrap':['wrap','nowrap'],gap:['8px']}],
 ['.dkts-timing-panel>:dkds(panel-body)>.dkts-endurance-fields:where([data-dkts-legacy-endurance-grid])',{'grid-template-columns':['repeat(auto-fit,minmax(min(100%,88px),1fr))']}],
 ['.dkts-timing-panel>:dkds(panel-body)>.dkts-endurance-fields:has(>:nth-child(4)):where([data-dkts-legacy-endurance-grid])',{'grid-template-columns':['repeat(4,minmax(0,1fr))']}],
 ['.dkts-timing-panel>:dkds(panel-body)>.dkts-endurance-fields:has(>:nth-child(5)):where([data-dkts-legacy-endurance-grid])',{'grid-template-columns':['repeat(5,minmax(0,1fr))']}]
].map(([selector,props])=>['#dktsKeithley4200Page '+selector,props]));
// Full, exact selector and value map of the earlier Panel part declarations. A marker alone never exempts a rule.
const panelPartFallback=new Map([
 ["#dktsKeithley4200Page .dkts-sweep-axis :dkds(surface-header):where([data-dkts-legacy-panel-header=\"axis\"])",{"min-height":["40px"],"padding":["6px 10px"],"flex-wrap":["wrap"],"gap":["4px"]}],
 ["#dktsKeithley4200Page [data-dkts-dc-editor=sweep] .dkts-dc-bottom>*>:dkds(surface-header):where([data-dkts-legacy-panel-header=\"dc-sweep\"])",{"min-block-size":["35px"],"padding-block":["4px"]}],
 ["#dktsKeithley4200Page .dkts-history-panel>:dkds(surface-header):where([data-dkts-legacy-panel-header=\"history\"])",{"min-height":["34px"],"height":["auto"],"padding":["2px 9px"],"gap":["5px"],"flex-wrap":["wrap"]}],
 ["#dktsKeithley4200Page .dkts-page-editor :is(.dkts-time-workspace,.dkts-bias-step-layout)>:dkds(surface)>:dkds(surface-header):where([data-dkts-legacy-panel-header=\"timeline\"])",{"height":["35px"],"min-height":["35px"]}],
 ["#dktsKeithley4200Page .dkts-input-settings>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"settings-input\"])",{"padding":["9px 10px"]}],
 ["#dktsKeithley4200Page .dkts-fixed-bias-panel>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"settings-bias\"])",{"padding":["9px 11px"]}],
 ["#dktsKeithley4200Page .dkts-terminal-settings>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"settings-terminal\"])",{"padding":["9px 11px"]}],
 ["#dktsKeithley4200Page .dkts-sweep-options>:dkds(template)>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"sweep-option\"])",{"padding":["8px 10px"]}],
 ["#dktsKeithley4200Page .dkts-sweep-options>.dkts-spec-panel>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"sweep-option\"])",{"padding":["12px"]}],
 ["#dktsKeithley4200Page .dkts-history-panel :dkds(header-meta-placement-inline):where([data-dkts-legacy-header-meta-gap])",{"margin-inline-start":["6px"]}],
 ["#dktsKeithley4200Page .dkts-history-panel>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"history\"])",{"padding":["0"],"overflow":["auto"],"position":["relative"]}],
 ["#dktsKeithley4200Page .dkts-target-panel>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"target\"])",{"padding":["12px 14px 14px"]}],
 ["#dktsKeithley4200Page .dkts-strategy-panel>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"strategy\"])",{"padding":["12px 14px 14px"]}],
 ["#dktsKeithley4200Page .dkts-dc-input-panel>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"dc-input\"])",{"gap":["0"]}],
 ["#dktsKeithley4200Page :is(.dkts-dc-limits,.dkts-dc-plot,.dkts-dc-quote,.dkts-dc-specs) :dkds(panel-body):where(:not([data-dkts-core-panel-row-flow])):where([data-dkts-legacy-panel-box=\"dc-default\"])",{"display":["grid"],"gap":["5px"]}],
 ["#dktsKeithley4200Page .dkts-time-panel>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"time\"])",{"display":["grid"],"gap":["8px"],"padding":["8px 11px"]}],
 ["#dktsKeithley4200Page .dkts-pulse-channel-panel>:dkds(panel-body):where([data-dkts-legacy-panel-box=\"pulse-channels\"])",{"display":["grid"],"gap":["8px"],"padding":["8px 10px"]}],
 ["#dktsKeithley4200Page .dkts-dc-plot :dkds(panel-body):where([data-dkts-legacy-panel-box=\"dc-default\"])",{"grid-template-columns":["repeat(2,minmax(0,1fr))"],"column-gap":["12px"],"row-gap":["8px"]}],
 ["#dktsKeithley4200Page .dkts-dc-quote :dkds(panel-body):where([data-dkts-legacy-panel-box=\"dc-default\"])",{"gap":["4px"]}]
]);
// Unit19 compatibility is declared for only these exact old slots and selectors.
const navigationFallback=new Map([
 ["#dktsKeithley4200Page .dkts-tab-bar:where([data-dkts-legacy-tabs-chrome]) [role=tab]:focus-visible",{"text-decoration":"underline","text-underline-offset":"4px"}],
 ["#dktsKeithley4200Page [data-dkds-nav-rail=\"true\"]:where([data-dkts-legacy-tree-chrome]) [data-dkts-nav] [data-dkts-workspace-heading] :dkds(surface-actions)",{"grid-area":"1/1","margin":"0"}],
 ["#dktsKeithley4200Page [data-dkds-nav-rail=\"true\"]:where([data-dkts-legacy-tree-chrome]) [data-dkts-nav] [data-dkts-workspace-heading] :dkds(surface-heading-stack)",{"display":"none"}],
 ["#dktsKeithley4200Page [data-dkds-nav-rail=\"true\"]:where([data-dkts-legacy-tree-chrome]) :is([data-dkts-nav] :dkds(list-item-content),:dkds(tree-more),:dkds(tree-view),:dkds(tree-run),[data-dkts-nav] [data-dkts-workspace-heading] :dkds(surface-title),[data-dkts-nav] [data-dkts-workspace-heading] :dkds(meta))",{"display":"none"}],
 ["#dktsKeithley4200Page .dkts-test-library>button:where([data-dkts-legacy-action-entry])",{"width":"100%","min-width":"0","white-space":"nowrap","overflow":"hidden","text-overflow":"ellipsis","text-align":"start","justify-content":"flex-start"}],
 ["#dktsKeithley4200Page .dkts-tab-bar:where([data-dkts-legacy-tabs-chrome])",{"min-height":"37px"}],
 ["#dktsKeithley4200Page [data-dkds-nav-rail=\"true\"]:where([data-dkts-legacy-tree-chrome]) :dkds(list-item-leading):not(:dkds(grouped-check))",{"margin":"0"}],
 ["#dktsKeithley4200Page :where([data-dkts-legacy-tree-chrome]) .dkts-navigation-scroll>:dkds(tree)",{"flex":"0 0 auto"}],
 ["#dktsKeithley4200Page :where([data-dkts-legacy-tree-chrome]) :dkds(tree-branch)",{"flex":"0 0 auto"}],
 ["#dktsKeithley4200Page :where([data-dkts-legacy-tree-chrome]) :dkds(tree-groups)",{"flex":"0 0 auto"}],
 ["#dktsKeithley4200Page :where([data-dkts-legacy-tree-chrome]) :dkds(tree-group)",{"flex":"0 0 auto"}],
 ["#dktsKeithley4200Page :where([data-dkts-legacy-tree-chrome]) :dkds(tree-leaves)",{"flex":"0 0 auto"}],
 ["#dktsKeithley4200Page [data-dkts-test-icon]:where([data-dkts-legacy-leading-icon])>:dkds(list-item-leading)",{"display":"inline-block","content":"''","flex":"0 0 16px","height":"16px","min-width":"16px","vertical-align":"middle","-webkit-mask":"var(--dkds-unit-icon) center/16px 16px no-repeat","mask":"var(--dkds-unit-icon) center/16px 16px no-repeat"}],
 ["#dktsKeithley4200Page [data-dkds-nav-rail=\"true\"]:where([data-dkts-legacy-tree-chrome]) .dkts-navigation-scroll :is(:dkds(tree-branch),:dkds(tree-groups),:dkds(tree-group),:dkds(tree-leaves))",{"--dkts-tree-gap":"0px","margin":"0","padding":"0"}],
 ["#dktsKeithley4200Page [data-dkds-nav-rail=\"true\"]:where([data-dkts-legacy-tree-chrome]) .dkts-navigation-scroll :dkds(tree-row):dkds(tree-row)::before",{"content":"none","display":"none"}],
 ["#dktsKeithley4200Page [data-dkds-nav-rail=\"true\"]:where([data-dkts-legacy-tree-chrome]) :is(.dkts-navigation-scroll,:dkds(tree),:dkds(tree-branch),:dkds(tree-groups),:dkds(tree-leaves),:dkds(tree-row),:dkds(tree-row)>:dkds(list))",{"inline-size":"100%","scrollbar-width":"none"}],
 ["#dktsKeithley4200Page [data-dkds-nav-rail=\"true\"]:where([data-dkts-legacy-tree-chrome]) .dkts-project-navigation.dkts-project-navigation :is(.dkts-navigation-scroll,:dkds(tree))",{"overflow-x":"hidden"}],
 ["#dktsKeithley4200Page :where([data-dkts-legacy-tree-chrome]) .dkts-test-library[data-dkts-template-tree=true] :dkds(tree-leaves)[hidden]",{"display":"none"}]
]);
// Unit20 exact Field declarations and known instrument-only placement/annotation.
const fieldChromeFallback=new Map([
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-fspro-target-row :dkds(field-label-row)",{"display":["none"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-sweep-segment :dkds(field-label-row)",{"display":["none","flex","none"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-terminal-setting>.dkts-native-field",{"display":["grid"],"grid-row":["1/span 2","auto"],"grid-template-rows":["subgrid","auto auto"],"align-self":["stretch"],"grid-auto-columns":["minmax(0,1fr)"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-terminal-setting>.dkts-native-field>:dkds(field-label-row)",{"align-self":["end"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-dc-terminal-id>.dkts-native-field",{"align-items":["center"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-native-field input[readonly]",{"--dkui-component-field-surface":["transparent"],"--dkui-component-field-text":["var(--dkui-text-muted,#6b7a90)"],"cursor":["default"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-time-signal~.dkts-time-signal :dkds(field-label-row)",{"display":["none"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-smu-pulse-options .dkts-timing-fields :dkds(field-label-row)",{"margin":["0"]}],
 [":where([data-dkts-legacy-field-chrome]) .dkts-pmu-setup :dkds(field-label-row)>*",{"flex":["none"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-dc-editor .dkts-dc-strategy-fields .dkts-native-field :is(input,select)",{"max-width":["none"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-dc-editor .dkts-dc-plot .dkts-native-field :is(input,select)",{"width":["100%"],"min-width":["0"],"max-width":["none"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-page-editor .dkts-native-field>:dkds(field-label-row)",{"margin-bottom":["3px"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-dc-terminal .dkts-dc-terminal-id>.dkts-native-field",{"grid-template-columns":["minmax(0,1fr)"],"max-width":["none"],"inline-size":["100%"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-dc-terminal .dkts-dc-terminal-id>.dkts-native-field>:dkds(field-label-row)",{"inset-inline-start":["0"],"margin":["0"],"padding-inline":["7px 5px"],"pointer-events":["none"],"z-index":["1"],"inset-block":["0"],"block-size":["14px"],"margin-block":["auto"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-dc-terminal .dkts-dc-terminal-id>.dkts-native-field>:dkds(field-control)",{"grid-row":["1"],"text-indent":["31px"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-dc-terminal-field>:dkds(field-label-row)>:dkds(field-label)",{"margin-inline-end":["auto"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-segment-footer .dkts-native-field",{"inline-size":["85px"],"min-width":["0"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-editor-tabs>.dkts-page-reference>.dkts-dc-reference-fields>.dkts-native-field:not(:last-child)",{"flex":["0 0 auto"]}],
 ["#dktsKeithley4200Page:where([data-dkts-legacy-field-chrome]) .dkts-editor-tabs>.dkts-page-reference>.dkts-dc-reference-fields>.dkts-native-field:last-child",{"flex":["1 0 auto"]}]
]);
const terminalFieldDomain=new Map([
 ["#dktsKeithley4200Page .dkts-input-reference",{"padding-inline":"8px","flex-wrap":"nowrap"}],
 ["#dktsKeithley4200Page .dkts-dc-mode-fields>.dkts-native-field",{"grid-column":"1","grid-row":"1"}],
 ["#dktsKeithley4200Page .dkts-dc-terminal-modes>.dkts-native-field",{"grid-column":"2","grid-row":"1"}],
 ["#dktsKeithley4200Page :is(.dkts-dc-mode-fields>.dkts-native-field:last-child,.dkts-dc-terminal-id>.dkts-native-field)",{"grid-row":"2","margin-block-start":"8px"}],
 ["#dktsKeithley4200Page [data-dkts-pulse-terminal]:not([data-dkts-pulse-role=\"smu-bias\"]) .dkts-dc-mode-fields>.dkts-native-field:only-child",{"grid-row":"1","margin-block-start":"0"}],
 ["#dktsKeithley4200Page .dkts-dc-terminal .dkts-dc-terminal-id:has(>.dkts-dc-terminal-label)>.dkts-native-field",{"align-self":"start","margin-block-start":"12px"}]
]);
const unitCloseoutFallback=new Map([
 ["#dktsKeithley4200Page .dkts-sweep-remove button:where([data-dkts-legacy-action-presentation=\"center-text\"] *)",{"text-align":"center"}],
 ["#dktsKeithley4200Page .dkts-dc-segment-actions :dkds(action-button):where([data-dkts-legacy-action-presentation=\"compact-row\"])",{"display":"inline-grid","text-align":"center"}],
 ["#dktsKeithley4200Page .dkts-history-actions button:where([data-dkts-legacy-action-presentation=\"shrink\"],[data-dkts-legacy-action-presentation=\"shrink\"] *)",{"min-width":"0"}],
 ["#dktsKeithley4200Page :is(.dkts-plot-toolbar select,[data-dkts-project-ports] select.dkts-terminal-field):where([data-dkts-legacy-select-fit])",{"width":"auto","min-width":"0"}],
 [".dkts-axis-picker:dkds(fixed-popover):where([data-dkts-legacy-picker-chrome~=\"foreground-picker\"])",{"z-index":"2147483000"}],
 [".dkts-axis-column button:where([data-dkts-legacy-action-presentation^=\"choice-\"])",{"justify-content":"flex-start","text-align":"start","inline-size":"100%"}],
 [".dkts-axis-column.dkts-outputs-grid button:where([data-dkts-legacy-action-presentation=\"choice-center\"])",{"justify-content":"center","text-align":"center"}],
 ["#dktsKeithley4200Page [data-dkts-plot-frame]>:dkds(panel-body):where([data-dkts-legacy-plot-body])",{"display":"flex","flex-direction":"column","min-height":"0","overflow":"visible","flex":"1"}],
 ["#dktsKeithley4200Page [data-dkts-plot-host]:where([data-dkts-legacy-plot-legend]) :dkds(plot-legend-item)",{"flex":"none"}],
 ["#dktsKeithley4200Page .dkts-plot-toolbar select:where([data-dkts-legacy-select-fit=\"bounded\"])",{"width":"auto","min-width":"0","max-width":"100%","field-sizing":"content"}],
 ["#dktsKeithley4200Page .dkts-row-actions:where([data-dkts-legacy-row-action-chrome=\"cluster\"])",{"align-self":"end","justify-content":"end","min-block-size":"28px"}],
 ["#dktsKeithley4200Page .dkts-row-action-cell:has(>button:disabled):where([data-dkts-legacy-row-action-chrome=\"cell\"])",{"opacity":".4"}],
 [".dkts-port-scan-popover:where([data-dkts-legacy-picker-chrome~=\"fixed-header\"])>:not(:dkds(popover-body-any))",{"flex":"none"}],
 ["#dktsKeithley4200Page [data-dkts-project-ports] select.dkts-terminal-field.dkts-terminal-field.dkts-terminal-field:where([data-dkts-legacy-select-fit=\"unbounded\"])",{"max-width":"none","field-sizing":"content"}],
 ["#dktsKeithley4200Page :is(.dkts-dc-segment-actions button,.dkts-bias-step-row>button,.dkts-time-segment>button):where([data-dkts-legacy-action-presentation=\"compact-row\"])",{"--dkds-field-control-min-height":"28px"}],
 [".dkts-port-map-actions button:where([data-dkts-legacy-action-presentation=\"stretch\"] *)",{"width":"100%"}],
 [".dkts-outputs-picker:where([data-dkts-legacy-picker-chrome~=\"compact-body\"])>:dkds(popover-body-any)",{"padding":"6px"}]
]);
const unitCloseoutDomain=new Map([
 ["#dktsKeithley4200Page .dkts-terminal-choice:has(select[data-dkts-terminal-choice]:not([data-dkts-terminal-choice=\"\"]))::after",{"content":"\"\"","position":"absolute","inset-inline-end":"9px","bottom":"13px","transform":"rotate(45deg)","pointer-events":"none"}],
 ["#dktsKeithley4200Page .dkts-dc-input-panel>:dkds(surface-header)",{"z-index":"1"}],
 ["#dktsKeithley4200Page .dkts-sweep-axis :dkds(surface-title)::before",{"content":"attr(data-dkts-axis)","display":"grid","place-items":"center","width":"19px","height":"19px"}],
 ["#dktsKeithley4200Page [data-dkts-psweep-off]>:dkds(panel-body)",{"display":"none"}],
 ["#dktsKeithley4200Page .dkts-bias-step-row>:is(button,.dkts-row-actions)",{"grid-column":"2","grid-row":"1","justify-self":"end"}],
 ["#dktsKeithley4200Page :is(.dkts-bias-step-table,.dkts-time-panel,.dkts-time-inputs):has(.dkts-row-actions)",{"--dkts-row-action-column":"var(--dkts-row-actions-width)"}],
 ["#dktsKeithley4200Page .dkts-time-inputs>:dkds(panel-body)>:last-child:not(.dkts-time-table)",{"justify-self":"start"}],
 ["#dktsKeithley4200Page .dkts-bias-step-table .dkts-bias-step-row>.dkts-row-actions:last-child",{"grid-row":"1/3","grid-column":"5","align-self":"center"}],
 ["#dktsKeithley4200Page .dkts-timing-panel>:dkds(panel-body)>.dkts-timing-fields:not(.dkts-arb-sequence-controls,.dkts-waveform-edge-controls,.dkts-segment-duration-controls,.dkts-endurance-fields)",{"grid-template-columns":"repeat(auto-fit,minmax(min(100%,96px),1fr))"}],
 ["#dktsKeithley4200Page .dkts-dc-terminal-field>:dkds(field-control)",{"--dkts-terminal-mark":"calc(var(--dkds-field-control-min-height,28px) - 8px)"}],
 ["#dktsKeithley4200Page .dkts-pmu-port-button",{"--dkds-field-control-min-height":"20px"}],
 ["#dktsKeithley4200Page .dkts-time-setup .dkts-time-settings .dkts-time-grid-fields.dkts-time-grid-fields :is(input,select)",{"field-sizing":"content"}],
 ["#dktsKeithley4200Page .dkts-retention-workspace .dkts-timing-panel>:dkds(panel-body)>.dkts-timing-fields",{"grid-template-columns":"repeat(3,minmax(0,1fr))"}],
 ["#dktsKeithley4200Page .dkts-retention-workspace .dkts-timing-panel>:dkds(panel-body)>.dkts-timing-fields.dkts-retention-timeline",{"grid-template-columns":"repeat(4,minmax(0,1fr))"}],
 ["#dktsKeithley4200Page .dkts-timing-panel>:dkds(panel-body)>.dkts-timing-fields.dkts-retention-input",{"grid-template-columns":"repeat(auto-fit,minmax(min(100%,84px),1fr))"}]
]);
function classify(selector,prop,value){
 if(unitCloseoutFallback.get(selector)?.[prop]===value)return 'E';
 if(unitCloseoutDomain.get(selector)?.[prop]===value)return 'D';
 if(fieldChromeFallback.get(selector)?.[prop]?.includes(value))return 'E';
 if(terminalFieldDomain.get(selector)?.[prop]===value)return 'D';
 if(navigationFallback.get(selector)?.[prop]===value)return 'E';
 if(panelPartFallback.get(selector)?.[prop]?.includes(value))return 'E';
 if(editorFlowFallback.get(selector)?.[prop]?.includes(value))return 'E';
 if(containerFitFallback.get(selector)?.[prop]===value)return 'E';
 const inline=/^(.*):where\(\[data-dkts-legacy-field-inline-size="(fill|unbounded|preset)"\]\)$/.exec(selector);
 if(inline&&inlineFallback.get(inline[1])===inline[2]&&inlineFallbackValues[inline[2]][prop]===value)return 'E';
 // A repeated plain attribute only restores precedence; it names no other slot.
 const legacy=/^#dktsKeithley4200Page \[data-dkts-legacy-([a-z-]+)~="([a-zA-Z]+)"\](?:\[data-dkts-legacy-\1\])?$/.exec(selector);
 const labelFallback=/^#dktsKeithley4200Page (?:\[data-dkts-time-wide\] )?\.(?:dkts-time-segment|dkts-bias-step-row):where\(\[data-dkts-legacy-column-labels\]\) :dkds\(field-label-row\)$/.test(selector);
 if(labelFallback&&({'position':['absolute','static'],'inline-size':['1px','auto'],'block-size':['1px','auto'],'overflow':['hidden','visible'],'clip-path':['inset(50%)','none']})[prop]?.includes(value))return 'E';
 const fallback=legacy&&compatibilitySlots.get(legacy[1])?.get(legacy[2]);
 if(fallback&&fallback[0]===prop&&fallback.slice(1).includes(value))return 'E';
 if(['--dkds-look','--dkds-tone','--dkds-unit-icon'].includes(prop))return 'A';
 // Legacy Layout clears the declared flex alignment. The marker is absent on capable hosts.
 if(selector==='#dktsKeithley4200Page [data-dkts-legacy-segment-align]'&&prop==='align-items'&&value==='center')return 'E';
 // Explicit review shortlist from the mounted 4200 audit, not inferred from
 // a generic rule like "all gap declarations are illegal".
 if(selector==='#dktsKeithley4200Page .dkts-project-plot-area'&&(
   prop==='gap'&&['8px','6px'].includes(value)||prop==='overflow'&&value==='visible'||prop==='min-height'&&value==='360px'))return 'B';
 if(selector==='#dktsKeithley4200Page [data-dkts-view="graph"]'&&prop==='gap'&&value==='5px')return 'B';
 if(prop==='min-height'&&value==='max-content'&&/:dkds\(tree(?:-branch|-groups|-group|-leaves)?\)$/.test(selector))return 'B';
 if(/:dkds\(|\b(?:input|select|button|textarea)\b|\.dkts-(?:native-field|row-actions|terminal-field|tab-bar)/.test(selector))return 'C';
 return 'D';
}
function sourceInventory(){
 const files=[],css=[],calls=[],lint=[];
 for(const name of fs.readdirSync(native).filter(s=>/^(?:panel-.*\.js|plugin\.js|ui-(?:shell|page)\.css)$/.test(s)).sort()){
  const source=fs.readFileSync(path.join(native,name),'utf8');
  const item={name,sha256:sum(source)};files.push(item);
  if(name.endsWith('.css')){
   const blocks=ruleBlocks(source),result=inspectPluginCss(source,{path:name});
   lint.push(...result.issues);
   item.selectorOccurrences=blocks.length;item.declarations=0;
   for(const [index,{selector,declarations}] of blocks.entries()){
    for(const {prop,value} of declarations){
     item.declarations++;
     css.push({name,selectorOccurrence:index+1,selector,prop,value,candidate:classify(selector,prop,value)});
    }
   }
  }else{
   let hits=0;
   for(const [index,line] of source.split(/\r?\n/).entries()){
    if(/^\s*\/\//.test(line))continue;
    const sites=line.match(/\b(?:units\.\w+(?:\.\w+)?|(?:ctx\.ui\.parts|uiParts)\.\w+|popoverWithBody(?=\()|dcLayout|dcPanel|dcSelect|dcInput|dcField|fsproField|numericField|validatedField|markRowButton|spacedXTicks|yLabelRoom|tickLabelWidth)\b/g)||[];
    const classes=[...new Set(line.match(/\b(?:data-)?dkts-[a-z][a-z0-9-]*/g)||[])];
    if(!sites.length&&!classes.length)continue;
    const candidate=sites.some(s=>['spacedXTicks','yLabelRoom','tickLabelWidth'].includes(s))?'E':
     // popoverWithBody is units.popover.create with Core bodyGeometry (R-20261217-018).
     sites.some(s=>/^(?:units\.|uiParts\.|ctx\.ui\.parts\.|popoverWithBody$)/.test(s))?'A':'D';
    calls.push({name,line:index+1,sites,classes,candidate});hits++;
   }
   item.sourceHints=hits;
  }
 }
 return {pin:pin.commit,scope:'Authored declarations per SDK selector occurrence, not unique rules. JS references are lexical hints, not a dynamic call graph.',
  owners,files,css,calls,lint,counts:{css:tally(css,r=>r.candidate),calls:tally(calls,r=>r.candidate)}};
}
function runtimeInventory(dir,owner){
 const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
 const report=read('report');
 if(report.failures.length)throw Error('Incomplete capture');
 const controls=new Map(),screens=[];
 for(const {name,sha256} of report.devices.flatMap(d=>d.captures)){
  if(!/^[a-zA-Z0-9-]+$/.test(name)||sum(fs.readFileSync(path.join(dir,name+'.png')))!==sha256)throw Error('Missing or changed screenshot');
  const frame=read(name);
  for(const c of frame.controls){
   const key=JSON.stringify([c.scope,c.tag,c.kind,c.part,c.group,c.unit]);
   if(!controls.has(key))controls.set(key,{scope:c.scope,tag:c.tag,kind:c.kind,part:c.part,group:c.group,unit:c.unit,count:0,firstSeen:name});
   const row=controls.get(key);row.count++;
  }
  screens.push({name,sha256,version:frame.version,editor:frame.editor,controls:frame.controls.length,references:frame.references,actions:frame.actions});
 }
 const audit=JSON.parse(fs.readFileSync(owner,'utf8'));
 const signatures=new Map(),all=audit.results.flatMap(row=>row.findings);
 for(const row of audit.results){
  for(const f of row.findings.filter(x=>x.severity==='ERROR')){
   const key=JSON.stringify([f.code,f.selector,f.slot,f.value,f.writer?.value,f.computed]);
   if(!signatures.has(key))signatures.set(key,{...f,count:0,frames:[]});
   const current=signatures.get(key);current.count++;
   if(!current.frames.includes(row.name))current.frames.push(row.name);
  }
 }
 return {scope:'Observed synthetic controls only. The trace is a separate read-only observation pass, not a pixel baseline.',
  screens,controls:[...controls.values()],audit:{states:audit.results.length,complete:audit.results.every(r=>r.complete),
   errors:audit.report.devices.flatMap(d=>d.errors),counts:tally(all,f=>f.code),conflicts:[...signatures.values()]}};
}
function main([dir,owner,out]){
 if(!dir||!owner||!out)throw Error('Expected: CAPTURE_DIR OWNER_AUDIT_JSON NEW_REPORT_JSON');
 const source=sourceInventory(),observations=runtimeInventory(dir,owner);
 fs.writeFileSync(out,JSON.stringify({source,observations},null,1)+'\n',{flag:'wx'});
 console.log(JSON.stringify({files:source.files.length,counts:source.counts,observedGroups:observations.controls.length,
  audit:observations.audit.counts,conflicts:observations.audit.conflicts.length}));
 if(source.lint.length||observations.audit.errors.length||!observations.audit.complete||observations.audit.conflicts.length)process.exitCode=1;
}
if(require.main===module)main(process.argv.slice(2));
module.exports={sourceInventory,runtimeInventory,classify};

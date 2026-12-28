'use strict';
// Exercise the actual plugin registration and Unit-first rendering contract.
// This is a mock DKDS Core runtime, not evidence of a real GUI host install.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.resolve(__dirname,'../integrations/dkds-native');
const registry=new Map(),definitions=[],capabilityRegistrations=new Map();
const sandbox={
 window:{matchMedia:()=>({matches:false}),DKDSPluginModules:{define:(id,name,value)=>registry.set(id+':'+name,value),
  require:(id,name)=>registry.get(id+':'+name)}},
 DKDSPlugins:{define:(manifest,activate)=>definitions.push({manifest,activate})},
 document:{querySelectorAll:()=>[],querySelector:()=>null,createElement:()=>el(),addEventListener(){},removeEventListener(){},body:{appendChild(){}}},
 console,AbortController
};
for(const file of ['hardware-capabilities.js','kxci-protocol.js','identity-core.js',
 'measurement-plan.js','kxci-measurement.js','model.js','plot-lod.js','plot-live.js','measurement-data.js',
 'measurement-runtime.js','offline-parameters.js','offline-routine.js','paired-smu-time-policy.js','ai-workflow.js','workspace-recovery.js','acquisition-chunks.js','language-en.js','ui-shell.js','panel-context.js','panel-results.js','panel-edit.js','panel-connection.js','panel-run.js','panel-numeric-pad.js','panel-fields.js','panel-controls.js','panel-pulse.js','panel-preview.js','panel-waveform.js','panel-mixed-timeline.js','panel-plan-check.js','panel-dc.js','panel-time.js','panel-settings.js','panel-plots.js','panel-history.js','panel-ordering.js','panel-navigation.js','panel-render.js','panel-editor.js','plugin-update.js','paired-test-context.js','paired-routine-bridge.js','paired-archive-recovery.js','plugin.js'])
 vm.runInNewContext(fs.readFileSync(dir+'/'+file,'utf8'),sandbox,{filename:file});
// The real framework parts, not a mock of them.
for(const file of ['ui/language-translate.js','ui/language-runtime.js','ui/look.js','ui/parts-runtime.js','project/recovery-runtime.js','plugins/package-check-runtime.js'])
 vm.runInNewContext(fs.readFileSync(require('../tools/dkds-source.cjs').file('src/core/'+file),'utf8'),sandbox,{filename:file});
assert.equal(definitions.length,1);
const record={actions:[],fields:[],panels:[],plots:[],plotViews:[],headers:[],layoutSpecs:[],dividers:[],summaries:[],metrics:[],
 listItems:[],notes:[],noteRows:[],popovers:[],plotGroups:[],tables:[],closedPads:0,top:null,activity:null,composed:null,disposals:0,captures:0,status:[],pageHeaders:0,fullReads:0,exports:[]};
const el=()=>({children:[],textContent:'',dataset:{},attributes:{},hidden:false,classList:{add(){},remove(){},toggle(){}},setAttribute(k,v){this.attributes[k]=String(v);},getAttribute(k){return this.attributes[k]??null;},removeAttribute(k){delete this.attributes[k];},appendChild(node){this.children.push(node);return node;},prepend(node){this.children.unshift(node);},querySelector(){return null;},querySelectorAll(){return[];},replaceChildren(...nodes){this.children=nodes;}});
// Only these exact ownership transfers. The 3/5 px responsive gaps must remain in domain CSS.
const segmentLayouts=new Map([
 ['dkts-dc-segment-actions',{display:'flex',alignItems:'center',minWidth:'0',justifyContent:'center'}],
 ['dkts-dc-segment-actions dkts-row-actions',{display:'flex',alignItems:'center',minWidth:'0'}],
 ['dkts-row-action-cell',{display:'flex',alignItems:'center'}]
]);
const progressLayouts=new WeakMap();
const setChrome=(node,part,value,result=node)=>{
 assert.ok(node,'expected a '+part+' unit');
 (record.chrome??=[]).push({part,value,node});
 return result;
};
const units={
 // The façade records which actual Core capabilities the plugin requests. The separate
 // staged-browser proof exercises the unmocked facade and computed styles.
 pageHeader:{create:()=>{record.pageHeaders++;return {actions:el()}}},page:{create:()=>({element:el()})},
 header:{create:(host,spec)=>{record.headers.push(spec);return{element:el(),title:el(),actions:el()}},
  panelChrome:(header,spec)=>setChrome(header.element,'panel-header',spec,header),
  railChrome:(header,enabled)=>setChrome(header.element,'rail-header',enabled,header)},
 plotView:{adopt:(id,card,spec)=>{record.plotViews.push({id,spec});return {dispose:()=>record.disposals++}},
  legendChrome:(view,preset)=>setChrome(view,'plot-legend',preset)},
  table:{mount:(id,host,spec)=>{
   const row={id,spec,updates:[],setData:(columns,rows)=>row.updates.push({columns,rows}),
    dispose:()=>record.disposals++};record.tables.push(row);return row;
  }},
  plotGroup:{create:(host,spec)=>{record.plotGroups.push(spec);return{
   adoptPlot:(id,card,config)=>{record.plotViews.push({id,spec:config});return{dispose:()=>record.disposals++}},
   setColumns:count=>{record.groupColumns=count},dispose:()=>record.disposals++};}},
 popover:{create:(host,spec)=>{record.popovers.push(spec);return {
  body:el(),element:el(),close:()=>{record.closedPads++;}}},
  chrome:(pop,spec)=>setChrome(pop.element,'popover',spec,pop)},
 layout:{treeChrome:(node,role)=>setChrome(node,'tree',role),
  rowActionChrome:(node,role)=>setChrome(node,'row-action',role),fieldGrid:(node,spec)=>setChrome(node,'field-grid',spec),
  apply:(host,spec)=>{
  if(spec.responsiveGeometry)assert.equal(spec.responsiveGeometry[0].maxWidth,310);
  else assert.equal(spec.variant,'identity');
  return host;
 },create:(host,spec)=>{
   record.layouts=(record.layouts||[]);record.layouts.push(spec.variant);record.layoutSpecs.push(spec);
   // The pinned SDK allows canonical layout recipes; arbitrary geometry
   // values are not guaranteed and previously failed real Core activation.
   assert.ok(['identity','form-grid-2','form-grid-4','row-wrap','two-card-grid',
     'stack-comfortable','stack-compact','sidebar-main-compact','sidebar-main-standard','content-actions','scroll-pane','row',
     'responsive-two-column','plot-card-fill','action-grid-4','grid','overlay-center','surface-header-stack'].includes(spec.variant),
     'Unknown DKDS Unit layout recipe: '+String(spec.variant));
   if(spec.variant==='form-grid-4'&&spec.responsiveGeometry){
    assert.deepEqual(Array.from(spec.responsiveGeometry,row=>Number(row.maxWidth)),[620,520]);
    assert.equal(spec.responsiveGeometry[0].geometry.gridTemplateColumns,
     'repeat(4,minmax(0,1fr))');
    assert.equal(spec.responsiveGeometry[1].geometry.gridTemplateColumns,
     'repeat(2,minmax(0,1fr))');
   }
   if(spec.variant==='responsive-two-column'){
    assert.ok(['minmax(0,1.25fr) minmax(320px,.75fr)',
      'repeat(2,minmax(0,1fr))'].includes(spec.geometry?.gridTemplateColumns));
    assert.equal(spec.responsiveGeometry?.[0]?.maxWidth,680);
    assert.equal(spec.responsiveGeometry?.[0]?.geometry?.gridTemplateColumns,
     'minmax(0,1fr)');
   }else if(spec.variant==='sidebar-main-compact'){
    assert.equal(spec.geometry.gap,'8px');
    assert.equal(spec.responsiveGeometry?.[0]?.maxWidth,900,
     'the Core Unit Layout owns the responsive one-column drawer geometry');
    assert.equal(spec.responsiveGeometry[0].geometry.gridTemplateColumns,'minmax(0,1fr)');
   }else if(spec.variant==='sidebar-main-standard'){
    assert.equal(spec.geometry.gridTemplateColumns,'260px minmax(0,1fr)');
   }else if(['dkts-terminal-control-group','dkts-terminal-toolbar'].includes(spec.className)) {
    assert.equal(spec.variant,'row');
    assert.deepEqual({...spec.geometry},{placeItems:'center'});
    assert.equal(spec.responsiveGeometry,undefined);
   }else if(segmentLayouts.has(spec.className)){
    assert.equal(spec.variant,'identity');
    assert.deepEqual({...spec.geometry},segmentLayouts.get(spec.className));
    assert.equal(spec.responsiveGeometry,undefined);
    assert.equal(spec.responsiveTarget,undefined);
   }else if(spec.className==='dkts-template-icon'){
    // R-20261217-015: the template icon's inline box is Core Layout geometry, not plugin CSS.
    assert.equal(spec.variant,'identity');
    assert.deepEqual({...spec.geometry},{display:'inline-block'});
    assert.equal(spec.responsiveGeometry,undefined);
   }else if(['dkts-plot-progress','dkts-plot-progress-center','dkts-plot-progress-content'].includes(spec.className)){
    // Explicit local PlotView ownership: only these exact public Unit recipes,
    // accepted geometry values and parent/child roles, never arbitrary CSS.
    const expected={
     'dkts-plot-progress':['identity',{position:'absolute',inset:'0'},undefined],
     'dkts-plot-progress-center':['overlay-center',{position:'absolute',padding:'12px'},'dkts-plot-progress'],
     'dkts-plot-progress-content':['surface-header-stack',{width:'100%',maxWidth:'190px'},'dkts-plot-progress-center']
    }[spec.className];
    assert.equal(spec.variant,expected[0]);
    assert.deepEqual({...spec.geometry},expected[1]);
    assert.equal(progressLayouts.get(host),expected[2]);
    assert.equal(spec.responsiveGeometry,undefined);
    assert.equal(spec.responsiveTarget,undefined);
    const node=el();progressLayouts.set(node,spec.className);host.children.push(node);return node;
   }else if(spec.className==='dkts-project-plot-area'){
    assert.equal(spec.variant,'stack-comfortable');
    assert.deepEqual({...spec.geometry},{display:'flex',flexDirection:'column',minWidth:'0',
     minHeight:'0',flex:'1 1 auto',overflow:'hidden',gap:'0px'});
    assert.equal(spec.responsiveGeometry,undefined);
   }else{
    assert.equal(spec.geometry,undefined,
     'DKTS native plugin must not introduce unregistered layout geometry');
    if(spec.responsiveGeometry)
     assert.deepEqual(Array.from(spec.responsiveGeometry,row=>Number(row.maxWidth)),[620,520]);
   }
   return el();
 }},
 status:{contribute:spec=>{
  record.runStatus={...spec};
  return {element:el(),update:patch=>Object.assign(record.runStatus,patch)};
 }},
 toolbar:{
  create:(host,spec)=>{const element=el();host.children.push(element);record.nativeCommands=spec;return {element,actionGroup:{update(){}}};},
  contribute:spec=>{record.toolbar??=[];const button=el();record.toolbar.push({spec,button});return button;}
 },
 splitHandle:{create:(host,spec)=>{const element=el();element.spec=spec;host.children.push(element);return element;}},
 splitPane:{adopt:spec=>{record.splits??=[];record.splits.push(spec);return {handle:spec.handle};}},
 action:{presentation:(action,preset)=>setChrome(action.element,'action',preset,action),
  listEntry:(action,mode)=>setChrome(action.element,'list-entry',mode,action),create:(host,spec)=>{
  record.actions.push(spec);
  host?.children?.push(spec);
  const element=el();
  spec.element=element;
  return {element};
 }},
 tabs:{create:(host,spec)=>{record.tabs=record.tabs||[];record.tabs.push(spec);
  host?.children?.push(spec);return{element:el()}},chrome:(handle,spec)=>setChrome(handle.element,'tabs',spec,handle)},
 list:{leadingIcon:(row,mode)=>setChrome(row,'leading-icon',mode),create:host=>{const list=el();host.children.push(list);return {
  item:spec=>{record.listItems.push(spec);list.children.push(spec);return spec;}
 }}},
 meter:{create:(host,spec)=>{
  assert.equal(progressLayouts.get(host),'dkts-plot-progress-content');
  assert.equal(spec.variant,'thin');assert.equal(spec.min,0);assert.equal(spec.max,100);
  const element=el();host.children.push(element);return {element,setValue(value){element.setAttribute('aria-valuenow',value);}};
 }},
 note:{create:(host,spec)=>{const n=el();n.textContent=spec.text;record.notes.push(spec.text);record.noteRows.push({host,spec,node:n});host?.children?.push(n);return n}},
 divider:{create:(host,spec)=>{record.dividers.push(spec);const n=el();host.children.push(n);return n}},
 emptyState:{create:(host,spec)=>{host.children.push(spec);return{element:el()}}},
 summary:{create:(host,spec)=>{record.summaries.push(spec);const element=el();host.children.push(element);return{element}}},
 metric:{create:(host,spec)=>{record.metrics.push(spec);const element=el();host.children.push(element);return{element,label:el(),value:el()}}},
 panel:{bodyBox:(body,spec)=>setChrome(body,'panel-body',spec),
  bodyRowFlow:(body,spec)=>setChrome(body,'panel-row-flow',spec),
  fillColumn:(body,enabled)=>setChrome(body,'panel-fill',enabled),detached:spec=>({element:el(),body:el()}),create:(host,spec)=>{
   assert.ok(['plain','headed','portable','control-card','plot-card','accepted-portable']
     .includes(spec.variant||'plain'),'Unknown DKDS SDK panel variant: '+String(spec.variant));
   record.panels.push(spec);
   const body=el(),element=el(),title=el(),actionHost=el(),header={element:el(),title,actionHost,actions:actionHost};
   if(host?.children)host.children.push(element);return{body,element,header,actions:spec.actions||[]}
 }},
 check:{create:(host,spec)=>{const element=el(),input={checked:spec.checked};record.checks??=[];record.checks.push({spec,input});host?.children?.push(element);return{element,input}}},
 field:{selectFit:(field,policy)=>setChrome(field.control,'select-fit',policy,field),
  columnLabels:(row,spec)=>setChrome(row,'column-labels',spec),
  presentation:(field,spec)=>setChrome(field.element,'field',spec,field),
  controlInlineSize:(field,spec)=>setChrome(field.control,'field-control-inline-size',spec,field),
  containerFit:(node,spec)=>setChrome(node,'field-container-fit',spec),
  shellLayout:(node,spec)=>setChrome(node,'field-shell-layout',spec),
  create:(host,spec)=>{const control={...el(),tagName:spec.kind==='select'?'SELECT':'INPUT',value:spec.value,disabled:spec.disabled};
   record.fields.push({spec,control});host?.children?.push(control);return{control,element:el(),setOptions(options,{value}={}){control.options=options;control.value=value;}}}},
 scientificPlot:{create:(host,spec)=>{record.plots.push(spec);return{
   requestRender:()=>{record.refreshCount=(record.refreshCount||0)+1;},
   dispose:()=>record.disposals++}}},
 prime:{build:spec=>spec},
 workspace:{create:()=>({compose:spec=>{record.composed=spec},dispose:()=>record.disposals++})}
};
let state;
const artifacts=[{artifactId:'a1',name:'Raw IV',assignments:['com.dkts.keithley-4200']}];
const rawId='dkts:kxci:native',isTableId=id=>id==='a1'||id===rawId;
let showNative=false;
const nativeMeta={id:rawId,name:'原生采集',rowCount:3,metadata:{rawInstrumentResponse:true,
 dktsScope:{pageId:'page-1',routineId:'routine-1'},acquisition:{runId:'native',timestamp:'2026-12-01T11:10:00Z'},dktsRun:{runState:'completed'}}};
const table={kind:'data.table',rowCount:3,name:'Raw IV',columns:[
 {id:'v',key:'VdSet',role:'x',values:[0,0.1,0.2]},
 {id:'i',key:'Id',role:'y',values:[1e-9,2e-9,3e-9]}
]};
const reads=[];
let revision=1;
const artifactStore={
 listMetadata:({id,kind}={})=>showNative&&(id===rawId||kind==='data.table')?[nativeMeta]:id==='a1'?[{id,rowCount:3,metadata:{dktsScope:{pageId:'page-1',routineId:'routine-1',pageName:'Raw IV'}}}]:[],
 get:id=>{record.fullReads++;return isTableId(id)?table:null;},
 artifactRevision:()=>revision,
 columnMetadata:id=>isTableId(id)?table.columns.map(x=>({
   id:x.id,key:x.key,role:x.role,length:x.values.length
 })):null,
 readColumnRange:(id,key,{start,limit})=>{
  reads.push({id,key,start,limit});
  const column=table.columns.find(x=>x.id===key||x.key===key);
  return isTableId(id)&&column?{values:column.values.slice(start,start+limit)}:null;
 }
};
const ctx={
 modules:{require:name=>registry.get('com.dkts.keithley-4200:'+name)},
 commands:{register:()=>{}},
 state:{create:(init,options)=>{
  if(options.projectSlice==='ai-workflow'){let journal=init;return {get:()=>journal,patch:delta=>{journal={...journal,...delta};}};}
  assert.equal(options.projectSlice,'settings');
  assert.deepEqual(Array.from(init.pages,page=>page.kind),['dc','time']);
  state=ctx.modules.require('model').editPage(init,{kind:'iv'});
  return {get:()=>state,patch:delta=>{state={...state,...delta};},set:value=>{state=value;}}}},
 project:{current:()=>({id:'test-project-tab',projectId:'project-'+'1'.repeat(32)}),capture:()=>record.captures++},
 status:{set:text=>record.status.push(text)},
 workspace:{openPage:id=>record.opened=id},
 events:{emit(){},on:(kind,cb)=>{record.onEvent={kind,cb};(record.eventHandlers??=new Map()).set(kind,cb);return()=>record.disposals++}},
 io:{names:{safe:name=>name},csv:{table:({columns,rowCount})=>[
  columns.map(c=>c.name||c.key).join(','),
  ...Array.from({length:rowCount},(_,i)=>columns.map(c=>c.values[i]??'').join(',')),
 ].join('\n')},saveCsv:async(text,name)=>{assert.equal(typeof text,'string');record.exports.push({text,name});return name;}},
 data:{sources:{list:()=>artifacts},artifacts:artifactStore,
  model:{rows:table=>table.columns[0].values.map((_,i)=>Object.fromEntries(
   table.columns.map(col=>[col.key,col.values[i]])))}},
 recovery:sandbox.window.DKDSRecovery,packages:sandbox.window.DKDSPackageCheck.forPlugin("com.dkts.keithley-4200"),
 ui:{unitTemplates:units,interactions:{sortable:(root,spec)=>{assert.equal(typeof spec.onMove,'function');return {dispose(){}};}},parts:sandbox.window.DKDSUIParts,
  settings:{define:(id,spec)=>({get:key=>key===undefined?{...spec.defaults}:spec.defaults[key],set:()=>{},open:()=>{record.settingsOpened=id;}})},
  dialogs:{confirm:async spec=>{record.confirmations??=[];record.confirmations.push(spec);return false;},
   alert:async spec=>{record.alerts??=[];record.alerts.push(spec);}},
  activities:{add:spec=>{record.activity=spec}},
  pages:{add:()=>el()},
  edit:{register:spec=>{record.edit=spec},changed:()=>{}},
  topWorkspace:{register:spec=>{record.top=spec}}},
 capabilities:{register:(id,spec)=>{capabilityRegistrations.set(id,spec);},invoke:async()=>{throw Error('Mock TCP not connected');},
  get:id=>id==='network.tcp'?{id,methods:['open','exchange','close']}:null}
 };
(async()=>{
 const autoPlot=require('./helpers/plot-autobind-host.cjs'),tap=autoPlot.observe(ctx);
 const instance=await definitions[0].activate(ctx);
 const readOnlyContext=capabilityRegistrations.get('dkts.paired-test-context');
 assert.equal(readOnlyContext.remote,false);
 assert.equal(readOnlyContext.version,definitions[0].manifest.version);
 assert.deepEqual(Object.keys(readOnlyContext.methods),['snapshot']);
 assert.deepEqual(JSON.parse(JSON.stringify(readOnlyContext.methods.snapshot())),
  {schema:1,connection:'disconnected',selectedTestKind:'iv',activeRun:null,shutdownUnknown:false});
 if(process.env.DKTS_ACTIVATE_ONLY){console.log('activated');return;}
 assert.equal(record.top.activity,'dkts-keithley-4200');
 assert.ok(record.layoutSpecs.some(row=>row.className==='dkts-main-grid'&&row.variant==='identity'));
 assert.ok(record.layoutSpecs.some(row=>row.className==='dkts-work-region'&&row.variant==='identity'));
 assert.ok(record.layoutSpecs.some(row=>row.className==='dkts-sweep-segment'&&row.variant==='identity'));
 assert.ok(record.layoutSpecs.some(row=>row.className==='dkts-terminal-setting'&&row.variant==='identity'));
 assert.ok(record.headers.some(row=>row.title==='工程导航'));
 assert.ok(!record.headers.some(row=>row.title==='I–V 扫描'),'no test title bar');
 assert.ok(record.layoutSpecs.some(row=>row.className==='dkts-terminal-toolbar'&&row.variant==='row'));
 assert.deepEqual(record.chrome.filter(row=>row.part==='tree').map(row=>row.value).slice(0,3),['rail','panel','viewport']);
 assert.equal(record.chrome.filter(row=>row.part==='panel-fill'&&row.value===true).length,4);
 assert.equal(record.chrome.filter(row=>row.part==='plot-legend'&&row.value==='fixed-items').length,4);
 assert.ok(record.chrome.some(row=>row.part==='select-fit'&&row.value==='bounded'));
 assert.ok(record.chrome.some(row=>row.part==='select-fit'&&row.value==='unbounded'));
 assert.ok(record.fields.some(row=>row.spec.label==='源极 · S'&&row.control.value==='GNDU'));
 assert.ok(record.fields.some(row=>row.spec.label==='漏极 · D'&&row.control.value==='SMU1'));
 assert.ok(record.fields.some(row=>row.spec.label==='栅极 · G'&&row.control.value==='SMU2'));
 assert.ok(record.fields.some(row=>row.spec.label==='体端 · B'&&row.control.value==='None'));
 assert.deepEqual(record.toolbar.map(row=>row.spec.id),['dkts-workspace-connect','dkts-workspace-scan','dkts-workspace-smu-integration','dkts-workspace-protection']);
 assert.equal(record.runStatus.id,'dkts-run-status');
 assert.equal(record.runStatus.side,'right');
 assert.equal(record.runStatus.hidden,true);
 assert.ok(record.toolbar.every(row=>['quiet','destructive'].includes(row.spec.variant)&&row.spec.section==='instrument'));
 assert.deepEqual(Array.from(record.nativeCommands.actions,row=>row.id),record.toolbar.map(row=>row.spec.id));
 assert.equal(record.nativeCommands.activity,'dkts-keithley-4200');
 assert.ok(record.actions.some(row=>row.id==='dkts-toggle-templates'));
 assert.ok(!record.listItems.some(row=>row.attributes?.['data-action-id']==='library-iv'));
 assert.equal(record.toolbar.find(row=>row.spec.id==='dkts-workspace-scan').button.disabled,false);
 assert.ok(!record.actions.some(row=>row.id==='dkts-return-data-plots'));
 assert.ok(record.actions.some(row=>row.id==='dkts-page-view-page-1'&&row.label==='⚙︎'));
 const paintOf=id=>record.actions.findLast(row=>row.id===id)?.element;
 for(const [id,icon] of [['dkts-routine-menu-routine-1','settings'],['dkts-page-view-page-1','settings'],['dkts-run-page-1','run']]){
  const button=paintOf(id);
  assert.equal(button?.getAttribute('data-dkts-tree-glyph'),icon,id+' uses a font-independent centered mark');
  assert.ok(button?.getAttribute('aria-label'),id+' keeps the localized accessible label');
 }
 const groupToggle=paintOf('dkts-template-toggle-builtIn'), before=groupToggle.getAttribute('aria-expanded');
 record.actions.findLast(row=>row.id==='dkts-template-toggle-builtIn').onInvoke();
 assert.notEqual(groupToggle.getAttribute('aria-expanded'),before);
 record.actions.findLast(row=>row.id==='dkts-template-toggle-builtIn').onInvoke();
 assert.equal(groupToggle.getAttribute('aria-expanded'),before);

 assert.deepEqual(Array.from(record.fields.find(row=>row.spec.label==='漏极 · D').spec.options,row=>row.value),
  ['None','GNDU','SMU1','SMU2','SMU3','SMU4','PMU1-1','PMU1-2','PMU2-1','PMU2-2','PMU3-1','PMU3-2','PMU4-1','PMU4-2']);
 assert.ok(record.actions.some(row=>row.id.startsWith('dkts-run-')));
 assert.equal(record.tabs.at(-1).items.length,3);
 assert.deepEqual(Array.from(record.tabs.at(-1).items,row=>row.id),
  ['sweep','target','strategy']);
 assert.equal(record.panels.some(row=>row.title==='Xsweep'),true);
 assert.equal(record.panels.some(row=>row.title==='Psweep'),true);
 assert.equal(record.panels.some(row=>row.title==='端子量程与保护'),true);
 assert.equal(record.panels.some(row=>row.title==='固定偏置'),true);
 assert.deepEqual(record.splits.map(row=>[row.id,row.axis]),[['template','y'],['navigation','x'],['history','y']]);
 assert.equal(record.plotGroups[0].responsive,false);
 assert.equal(record.groupColumns,2);
 assert.equal(record.plotGroups.length,1);
 assert.equal(record.plotViews.length,4);
 assert.equal(record.tables.length,4);
 assert.equal(record.plots.length,4);
 assert.ok(record.plotViews.every(view=>!view.spec.detailGeometry));
 // Target has one sample row and never exposes None/GNDU as a measurement channel.
 const beforeTarget=record.fields.length;
 record.tabs.at(-1).onChange('target');
 const targetFields=record.fields.slice(beforeTarget);
 const targetChannel=targetFields.find(row=>row.spec.label==='通道');
 assert.ok(targetChannel);
 assert.deepEqual(Array.from(targetChannel.spec.options,row=>row.value),['D','G']);
 const targetPanel=[...record.panels].reverse().find(row=>row.title==='测量目标');
 assert.ok(targetPanel?.actions?.some(row=>row.id==='add-target'));
 targetPanel.actions.find(row=>row.id==='add-target').onInvoke();
 assert.equal(state.pages[0].targets.length,2);
 // Strategy is independent and commits its own values to the project model.
 const beforeStrategy=record.fields.length;
 record.tabs.at(-1).onChange('strategy');
 const strategyFields=record.fields.slice(beforeStrategy);
 for(const label of ['扫描模式','测试速度','点间延迟 (ms)','循环次数','页面名称','测试类型','器件名称','备注'])
  assert.ok(strategyFields.some(row=>row.spec.label===label));
 strategyFields.find(row=>row.spec.label==='点间延迟 (ms)').spec.onBlur({target:{value:'25'}});
 assert.equal(state.pages[0].sweep.pointDelay,'25');
 assert.ok(state.pages[0].sweep.xSegments.every(row=>row.delayMs==='25'));
 // Limits and Page Var remain in Scan; the unused spec feature is absent.
 const beforeLimits=record.fields.length;
 record.tabs.at(-1).onChange('sweep');
 assert.ok(record.fields.length>beforeLimits);
 const varsPanel=[...record.panels].reverse().find(row=>row.title==='变量');
 assert.ok(varsPanel?.actions?.some(row=>row.id==='add-var'));
 varsPanel.actions.find(row=>row.id==='add-var').onInvoke();
 assert.equal(state.pages[0].variables.length,1);
 assert.ok(!record.panels.some(row=>row.title==='关联规格'));
 assert.ok(!record.actions.some(row=>['add-spec','add-spec-inline','dc-add-spec'].includes(row.id)));
 assert.equal(state.specs.length,0);
 assert.equal(state.pages[0].associateSpecId,null);
 // Sweep retains the seven-column FS-Pro table and independent X/P controls.
 record.tabs.at(-1).onChange('strategy');
 const beforeSweep=record.fields.length;
 record.tabs.at(-1).onChange('sweep');
 const sweepFields=record.fields.slice(beforeSweep);
 assert.ok(sweepFields.some(row=>row.spec.label==='本段电流量程 (A)'));
 assert.ok(sweepFields.some(row=>row.spec.label==='速度'));
 assert.ok(sweepFields.some(row=>row.spec.label==='量程模式'));
 assert.ok(sweepFields.some(row=>row.spec.label==='电流量程 (A)'));
 assert.ok(sweepFields.some(row=>row.spec.label==='电流保护模式'));
 assert.ok(sweepFields.some(row=>row.spec.label==='电流保护值 (A)'));
 assert.ok(record.layoutSpecs.some(row=>row.className==='dkts-sweep-segment-head'&&row.variant==='identity'));
 assert.ok(record.layoutSpecs.some(row=>row.className==='dkts-sweep-segment'&&row.variant==='identity'));
 const addSegment=record.actions.find(row=>row.id==='add-segment-X');
 assert.ok(addSegment);addSegment.onInvoke();
 assert.equal(state.pages[0].sweep.xSegments.length,2);
 const removeSegment=[...record.actions].reverse().find(row=>row.id==='remove-X-1');
 assert.ok(removeSegment);removeSegment.onInvoke();
 assert.equal(state.pages[0].sweep.xSegments.length,1);
 const psweepEnable=record.checks.find(row=>row.spec.className==='dkts-psweep-enable');
 assert.ok(psweepEnable);
 psweepEnable.spec.onChange({target:{checked:true}});
 assert.equal(state.pages[0].sweep.pEnabled,true);
 assert.equal(state.pages[0].terminals.find(row=>row.logical==='G').role,'P');
 // The Data Center plot pipeline remains mounted and independent of the editor.
 assert.equal(record.plotGroups.length,1);
 assert.equal(record.plotViews.length,4);
 assert.equal(record.tables.length,4);
 assert.equal(record.plots.length,4);
 assert.equal(record.plots[0].getCurves().length,1);
 assert.equal(record.fullReads,0);
 const exportAction=record.actions.find(row=>row.id==='dkts-frame-data-1');
 assert.ok(exportAction?.menu);
 const exportOriginal=exportAction.items().find(row=>row.id==='export-original');
 assert.ok(exportOriginal);
 await exportOriginal.onInvoke();
 assert.equal(record.exports.length,1);
 assert.equal(record.exports[0].text,'VdSet,Id\n0.000000,1.000000e-09\n0.1000000,2.000000e-09\n0.2000000,3.000000e-09','R-20261210-023: reference-file number format');
 assert.equal(record.fullReads,1);
 record.listItems.find(row=>row.title==='I–V 扫描').onInvoke();
 assert.equal(record.plots[0].getCurves().length,1,'test scope exposes its own run');
 const historyRow=id=>record.listItems.findLast(row=>(row.attributes||{})['data-dkts-history-id']===id);
 showNative=true;
 assert.deepEqual(Array.from(record.plots[0].getCurves(),curve=>curve.artifactId),[rawId]);
 assert.equal(record.plots[1].getCurves().length,0,'other frames require an explicitly selected result');
 assert.ok(historyRow('a1'),'prior data remains in history');
 nativeMeta.metadata.excluded=true;
 assert.deepEqual(Array.from(record.plots[0].getCurves(),curve=>curve.artifactId),['a1']);
 showNative=false;

 assert.deepEqual(Array.from(record.actions.find(row=>row.id==='dkts-frame-kind-1').items(),row=>row.id),
  ['kind-iv','kind-it','kind-raw','kind-custom']);
 const historyAction=()=>record.actions.findLast(row=>row.id==='dkts-history-plot');
 assert.equal(historyAction().variant,'quiet');
 assert.equal(historyAction().enabled,false);
 historyRow('a1').onInvoke();
 assert.equal(historyAction().enabled,true);
 historyAction().items()[1].onInvoke();
 assert.equal(state.ui.scopedGraphs['page-1'].sources[1],'a1');
 record.actions.findLast(row=>row.id==='add-routine').onInvoke();
 assert.equal(record.plots[0].getCurves().length,0,'a separate routine does not inherit another test history');
 record.listItems.findLast(row=>row.attributes?.['data-action-id']==='library-retention').onInvoke();
 assert.ok(record.fields.some(row=>row.spec.attributes?.['data-dkts-timing-field']==='firstS'));
 assert.deepEqual(Array.from(record.actions.find(row=>row.id==='dkts-frame-kind-1').items(),row=>row.id),
  ['kind-rt','kind-it','kind-vt','kind-raw','kind-custom']);
 record.listItems.findLast(row=>row.attributes?.['data-action-id']==='library-pulse').onInvoke();
 const pulseType=()=>record.fields.findLast(row=>row.spec.attributes?.['data-dkts-dc-field']==='preset');
 const pulseTiming=()=>state.pages.find(page=>page.id===state.activeId).timing;
 const arbitraryField=path=>record.fields.findLast(row=>row.spec.attributes?.['data-dkts-parameter-path']===path);
 const setPort=(logical,value)=>record.fields.findLast(row=>row.spec.attributes?.['aria-label']?.includes('('+logical+') 端口'))
  .spec.onChange({target:{value}});
 assert.equal(pulseType().control.value,'pulse');
 assert.deepEqual(Array.from(pulseType().spec.options,row=>row.value),['optimized','point-by-point','pulse','pulse-smu','pulse-sequence']);
 assert.equal(arbitraryField('smu.onMs').control.value,'5');
 assert.ok(pulseType().spec.options.some(row=>row.value==='pulse-sequence'));
 pulseType().spec.onChange({target:{value:'pulse-sequence'}});
 assert.equal(pulseTiming().testMode,'sequence');
 assert.equal(pulseTiming().mode,'waveform','R-20261209-019: arbitrary waveform defaults to Waveform');
 // R-20261212-007: switching opens on the arbitrary-waveform parent's defaults (the same pulse, 10 mA and
 // automatic edges as a new arbitrary-waveform test).
 assert.equal(pulseTiming().currentRangeA,'0.01');
 assert.equal(pulseTiming().arbEdgeMode,'auto');
 assert.equal(arbitraryField('arb.segments.0.stopV').control.value,'1');
 assert.equal(arbitraryField('arb.segments.0.durationUs'),undefined,'the editable table omits edge durations');
 assert.equal(arbitraryField('arb.segments.1.durationUs').control.value,'100','the pulse row shows its 100 µs total');
 pulseType().spec.onChange({target:{value:'pulse'}});
 assert.equal(pulseTiming().mode,'spot','Pulse I–V defaults to Spot mean');
 assert.equal(arbitraryField('smu.onMs').control.value,'5');
 // R-20261209-031: the arbitrary waveform keeps its own settings while Pulse I–V is shown.
 assert.equal(state.pages.find(page=>page.id===state.activeId).pulseAlternate.arb.blocks[0].segments[1].measure,true);
 assert.equal(pulseTiming().arb??null,null,'Pulse I–V does not carry the arbitrary waveform segments');
 const pulseRoleFields=record.fields.length;
 setPort('D','PMU1-1');
 // With the drain on a PMU, a gate on an SMU is a fixed bias: its role cell is a fixed Condition (R-20261210-019).
 const biasRole=record.fields.slice(pulseRoleFields).findLast(row=>row.spec.attributes?.['data-dkts-dc-field']==='pulse-role-G');
 assert.equal(biasRole?.spec.disabled,true);
 assert.deepEqual(Array.from(biasRole.spec.options,row=>row.value),['condition']);
 setPort('G','PMU1-2');
 const gatePulseRole=()=>record.fields.findLast(row=>row.spec.attributes?.['data-dkts-dc-field']==='pulse-role-G');
 assert.deepEqual(Array.from(gatePulseRole().spec.options,row=>row.value),['off','x','psweep','condition']);
 gatePulseRole().spec.onChange({target:{value:'condition'}});
 arbitraryField('secondary.conditionV').spec.onInput({target:{value:'1.2'}});
 assert.equal(pulseTiming().secondary.terminal,'G');
 assert.equal(pulseTiming().secondary.conditionV,'1.2');
 const run=()=>record.actions.findLast(row=>row.id==='dkts-run-'+state.activeId).element;
 assert.equal(run().disabled,false,'a gate on its own PMU channel may run');
 gatePulseRole().spec.onChange({target:{value:'psweep'}});
 setPort('G','SMU2');
 setPort('D','SMU1');
 assert.equal(run().disabled,true);
 assert.match(run().title,/伴随扫描.*需要 4225/);
 gatePulseRole().spec.onChange({target:{value:'condition'}});
 assert.equal(arbitraryField('smu.gateV').control.value,'1.2');
 const on=arbitraryField('smu.onMs');
 on.spec.onInput({target:{value:'0.05'}});
 assert.equal(run().disabled,true);
 assert.match(run().title,/5–20,000/);
 on.spec.onInput({target:{value:'10'}});
 assert.equal(run().disabled,false);
 assert.equal(pulseTiming().smu.onMs,'10');
 const drainCompliance=arbitraryField('smu.drainLimitA');
 assert.equal(drainCompliance.spec.attributes['aria-label'],'D I (A)');
 drainCompliance.spec.onInput({target:{value:'0'}});
 assert.equal(run().disabled,true);
 assert.equal(pulseTiming().smu.drainLimitA,'0.001');
 drainCompliance.spec.onInput({target:{value:'0.002'}});
 arbitraryField('smu.gateLimitA').spec.onInput({target:{value:'0.003'}});
 assert.equal(run().disabled,false);
 assert.equal(pulseTiming().smu.drainLimitA,'0.002');
 assert.equal(pulseTiming().smu.gateLimitA,'0.003');
 arbitraryField('smu.start').spec.onInput({target:{value:'0.2'}});
 arbitraryField('smu.gateV').spec.onInput({target:{value:'1.4'}});
 setPort('D','PMU1-1');
 setPort('G','PMU1-2');
 assert.equal(pulseType().control.value,'pulse');
 assert.equal(arbitraryField('start').control.value,'0.2');
 assert.equal(arbitraryField('secondary.conditionV').control.value,'1.4');
 // Since a1c83fb the PMU load is a dropdown defaulting to 1 MΩ, so no missing-load block remains.
 assert.equal(run().title,'执行测试');
 const segmentAction=id=>record.actions.findLast(row=>row.id===id);
 segmentAction('pulse-segment-add').onInvoke();
 arbitraryField('xSegments.0.start').spec.onInput({target:{value:'0.3'}});
 assert.equal(pulseTiming().xSegments[0].start,'0.3');
 assert.deepEqual(Array.from(gatePulseRole().spec.options,row=>row.value),['off','psweep','condition']);
 gatePulseRole().spec.onChange({target:{value:'psweep'}});
 segmentAction('pulse-p-segment-add').onInvoke();
 arbitraryField('secondary.segments.0.fixedV').spec.onInput({target:{value:'0.2'}});
 assert.equal(pulseTiming().secondary.segments[0].fixedV,'0.2');
 gatePulseRole().spec.onChange({target:{value:'condition'}});
 setPort('D','SMU1');
 assert.equal(arbitraryField('smu.segments.0.start').control.value,'0.3');
 setPort('G','SMU2');
 assert.equal(arbitraryField('smu.onMs').control.value,'10');
 assert.equal(arbitraryField('smu.gateV').control.value,'1.4');
 assert.equal(arbitraryField('smu.drainLimitA').control.value,'0.002');
 assert.equal(arbitraryField('smu.gateLimitA').control.value,'0.003');
 segmentAction('smu-pulse-segment-remove-1').onInvoke();
 assert.equal(pulseTiming().smu.segments.length,0);
 pulseType().spec.onChange({target:{value:'pulse-smu'}});
 assert.equal(pulseType().control.value,'pulse-smu');
 assert.equal(pulseTiming().autoRoutePulse,false);
 setPort('D','PMU1-1');
 assert.equal(pulseType().control.value,'pulse-smu');
 assert.equal(run().disabled,true,'An explicitly pinned SMU executor rejects a PMU port');
 assert.match(run().title,/独立 SMU/);
 pulseType().spec.onChange({target:{value:'pulse'}});
 assert.equal(pulseTiming().autoRoutePulse,true);
 assert.equal(pulseType().control.value,'pulse');
 setPort('D','SMU1');
 // Adding a DC test exposes its own controls and retains the existing I–V test.
 const oldIv=JSON.stringify(state.pages[0]);
 const beforeDc=record.fields.length,beforeDcNotes=record.noteRows.length;
 record.listItems.findLast(row=>row.attributes?.['data-action-id']==='library-dc').onInvoke();
 const dcFields=record.fields.slice(beforeDc);
 const dcRefs=dcFields.filter(row=>row.spec.attributes?.['data-dkts-dc-field']==='ref');
 assert.deepEqual(dcRefs.map(row=>row.spec.attributes?.['aria-label']).sort(),['D 参考','G 参考'],
  'The two SMUs retain their editable reference controls.');
 assert.ok(dcRefs.every(row=>!row.spec.disabled),'Neither SMU reference is replaced by a read-only summary.');
 const groundDetails=record.noteRows.slice(beforeDcNotes).filter(row=>row.spec.className==='dkts-dc-ground-detail');
 assert.equal(groundDetails.length,1,'Exactly one GNDU summary for this configured terminal.');
 const ground=groundDetails[0];
 assert.equal(ground.host.getAttribute('data-dkts-dc-terminal'),'S');
 assert.equal(ground.host.getAttribute('data-dkts-dc-ground-summary'),'true');
 assert.equal(ground.spec.variant,'meta');
 assert.equal(ground.node.textContent,'Common · Condition · Constant · 参考 GND · 0 V');
 assert.equal(state.pages.find(row=>row.id===state.activeId).terminals.find(row=>row.logical==='S').resource,'GNDU');
 assert.ok(!dcFields.some(row=>row.spec.attributes?.['aria-label']?.startsWith('S ')&&['ref','mode','role','method','value'].includes(row.spec.attributes?.['data-dkts-dc-field'])),
  'The fixed ground must stay visible as a real summary rather than manufacture disabled editors.');
 const methodFor=terminal=>dcFields.find(row=>row.spec.attributes?.['data-dkts-dc-field']==='method'&&
  row.spec.attributes?.['aria-label'].startsWith(terminal+' '));
 assert.equal(methodFor('G').control.value,'constant');
 assert.deepEqual(Array.from(methodFor('D').spec.options,option=>option.label),
  ['Linear Step','Linear Points','Log Points','List']);
 methodFor('D').spec.onChange({target:{value:'points'}});
 const preset=dcFields.find(row=>row.spec.attributes?.['data-dkts-dc-field']==='preset');
 assert.deepEqual(Array.from(preset.spec.options,option=>option.value),['optimized','point-by-point','pulse','pulse-smu','pulse-sequence']);
 preset.spec.onChange({target:{value:'pulse-sequence'}});
 assert.equal(pulseTiming().testMode,'sequence');
 arbitraryField('arb.segments.1.durationUs').spec.onBlur({target:{value:'11'}});
 pulseType().spec.onChange({target:{value:'optimized'}});
 assert.equal(state.pages.find(row=>row.id===state.activeId).ivAlternate.arb.blocks[0].segments[1].durationUs,'10.96');
 assert.equal(state.portMapping.D,'SMU1');
 pulseType().spec.onChange({target:{value:'point-by-point'}});
 assert.ok(record.fields.some(row=>row.spec.attributes?.['data-dkts-dc-field']==='range'&&row.control.value==='auto'));
 // R-20261209-028: Point By Point starts from its own settings (Linear Step), not the DC Linear Points.
 const pbpMethod=record.fields.findLast(row=>row.spec.attributes?.['data-dkts-dc-field']==='method'&&row.spec.attributes?.['aria-label'].startsWith('D '));
 assert.equal(pbpMethod.control.value,'step');
 pbpMethod.spec.onChange({target:{value:'points'}});
 const dcPoints=record.fields.findLast(row=>row.spec.attributes?.['data-dkts-dc-field']==='points');
 const dcRun=record.actions.findLast(row=>row.id==='dkts-run-'+state.activeId).element;
 dcPoints.spec.onInput({target:{value:'0'}});
 assert.equal(dcRun.disabled,true);
 await record.actions.findLast(row=>row.id==='dkts-run-'+state.activeId).onInvoke();
 assert.equal(record.alerts?.length||0,0,'the execution entry also blocks an invalid draft');
 assert.equal(state.pages.find(row=>row.id===state.activeId).dc.terminals.D.segments[0].points,'11');
 dcPoints.spec.onInput({target:{value:'9'}});
 assert.equal(dcRun.disabled,false);
 assert.equal(state.pages.find(row=>row.id===state.activeId).dc.terminals.D.segments[0].points,'9');
 assert.equal(JSON.stringify(state.pages[0]),oldIv);
 // R-20261211-019: + Page lists each base test with its derived tests, no headings; a base folded in the
 // template tree shows alone.
 const pageMenu=()=>record.actions.findLast(row=>row.id==='add-test-page').items({});
 const menuIds=()=>Array.from(pageMenu().filter(item=>item.id),item=>item.id);
 assert.deepEqual(menuIds().slice(0,5),['add-test-dc','add-test-transfer','add-test-output','add-test-dualgate','add-test-dualgate-sync']);
 assert.ok(pageMenu().some(item=>item.type==='separator'));
 assert.ok(!pageMenu().some(item=>/[├└]/.test(item.label||'')));
 record.actions.findLast(row=>row.id==='dkts-template-category-dc').onInvoke();
 assert.ok(!menuIds().includes('add-test-transfer')&&menuIds().includes('add-test-dc'));
 record.actions.findLast(row=>row.id==='dkts-template-category-dc').onInvoke();
 assert.ok(menuIds().includes('add-test-transfer'));
 // R-20261211-019: adding a test and editing a value can be undone and redone; selection alone is not an edit.
 const pagesBefore=state.pages.length;
 record.listItems.findLast(row=>row.attributes?.['data-action-id']==='library-output').onInvoke();
 assert.equal(state.pages.length,pagesBefore+1);
 assert.equal(record.edit.historyState().past.at(-1).label,'添加测试');
 assert.ok(record.edit.undo());
 assert.equal(state.pages.length,pagesBefore);
 assert.ok(record.edit.canRedo()&&record.edit.redo());
 assert.equal(state.pages.length,pagesBefore+1);
 assert.equal(record.edit.canRedo(),false);
 // R-20261211-012/013: a dual-gate sync template opens point by point on its own Generator: ratio and offset
 // boxes write k*getx()+b, and B picks its measurement range.
 record.listItems.findLast(row=>row.attributes?.['data-action-id']==='library-dualgate-sync').onInvoke();
 pulseType().spec.onChange({target:{value:'point-by-point'}});
 const bField=key=>record.fields.findLast(row=>row.spec.attributes?.['data-dkts-dc-field']===key&&row.spec.attributes?.['aria-label'].startsWith('B '));
 assert.ok(bField('ratio')&&bField('offset')&&bField('range'));
 bField('ratio').spec.onInput({target:{value:'0.5'}});
 bField('offset').spec.onInput({target:{value:'-1'}});
 assert.equal(state.pages.find(row=>row.id===state.activeId).dc.terminals.B.segments[0].formula,'0.5*getx()-1');
 // R-20261211-019: the Generator also takes a function of getx(), such as a sine.
 bField('generator-form').spec.onChange({target:{value:'function'}});
 assert.ok(!bField('ratio')||record.fields.indexOf(bField('formula'))>record.fields.indexOf(bField('ratio')));
 bField('formula').spec.onInput({target:{value:'0.5*sin(getx())'}});
 assert.equal(state.pages.find(row=>row.id===state.activeId).dc.terminals.B.segments[0].formula,'0.5*sin(getx())');
 assert.equal(bField('generator-form').control.value,'function');
 const beforeTime=record.fields.length;
 record.listItems.findLast(row=>row.attributes?.['data-action-id']==='library-time').onInvoke();
 assert.ok(record.plotViews.some(view=>view.id.startsWith('dkts-plan-')&&view.spec.images));
 const timeMode=record.fields.findLast(row=>row.spec.attributes?.['data-dkts-dc-field']==='time-mode');
 assert.equal(timeMode.spec.kind,'select');
 assert.equal(timeMode.control.value,'smu-bias');
 assert.deepEqual(Array.from(timeMode.spec.options,item=>item.value),['smu-bias','pmu-segmented','linear-step']);
 const fieldAt=path=>record.fields.findLast(row=>row.spec.attributes?.['data-dkts-parameter-path']===path);
 const currentTime=()=>state.pages.find(row=>row.id===state.activeId).timing;
 // R-20261207-009: one SMU time mode, set by segment duration and sampling interval.
 assert.equal(currentTime().mode,'smu-timed');
 assert.ok(!fieldAt('events.0.points'),'no reading counts in the segment-duration mode');
 assert.ok(!record.fields.slice(beforeTime).some(row=>row.spec.attributes?.['data-dkts-dc-field']==='time-current-range'));
 const timeAction=id=>record.actions.findLast(row=>row.id===id).onInvoke();
 // R-20261216-006: only the newly rendered controls count, not a previous editable row.
 const verifyTimePreview=()=>{
  const before=JSON.stringify(currentTime());
  const switchRows=view=>{
   const first=record.actions.length;
   timeAction('dkts-arb-segment-view-'+view);
   return record.actions.slice(first).filter(row=>row.id.startsWith('time-segment-'));
  };
  const ids=Array.from(currentTime().segments,(_,i)=>['time-segment-'+i+'-remove','time-segment-'+i+'-add']).flat();
  const preview=switchRows(1);
  assert.deepEqual(preview.map(row=>row.id),ids);
  for(const row of preview){
   assert.equal(row.enabled,false);
   assert.equal(row.onInvoke,undefined,'the preview must not register an edit callback');
  }
  assert.equal(JSON.stringify(currentTime()),before);
  const editable=switchRows(0);
  assert.deepEqual(editable.map(row=>row.id),ids);
  for(const row of editable){
   assert.equal(row.enabled,row.id.endsWith('-remove')?currentTime().segments.length>1:currentTime().segments.length<64);
   assert.equal(typeof row.onInvoke,'function');
  }
  assert.equal(JSON.stringify(currentTime()),before);
 };
 verifyTimePreview();
 timeAction('time-segment-0-add');
 assert.equal(currentTime().mode,'smu-timed');
 assert.deepEqual(Array.from(currentTime().segments,segment=>segment.durationS),['1','1']);
 fieldAt('segments.1.durationS').spec.onInput({target:{value:'0.02'}});
 assert.equal(currentTime().segments[1].durationS,'0.02');
 verifyTimePreview();
 timeAction('time-segment-1-remove');
 assert.equal(currentTime().segments.length,1);
 const reference=fieldAt('reference');
 assert.equal(reference.spec.kind,'select');
 assert.deepEqual(Array.from(reference.spec.options,option=>option.value),['GND','S']);
 reference.spec.onChange({target:{value:'GND'}});
 assert.equal(currentTime().reference,'GND');
 const integration=record.toolbar.find(row=>row.spec.id==='dkts-workspace-smu-integration');
 assert.equal(integration.button.textContent,'积分');
 integration.spec.onClick({currentTarget:integration.button});
 assert.equal(record.popovers.at(-1).className,'dkts-smu-integration-popover');
 assert.equal(record.popovers.at(-1).anchor,integration.button);
 record.fields.findLast(row=>row.spec.label==='工程默认').spec.onChange({target:{value:'long'}});
 assert.equal(state.smuIntegration,'long');
 integration.spec.onClick({currentTarget:integration.button});
 record.fields.findLast(row=>row.spec.label==='当前时间扫描').spec.onChange({target:{value:'short'}});
 assert.equal(currentTime().integrationPreset,'short');
 const beforeTimeTarget=record.fields.length;
 record.tabs.at(-1).onChange('target');
 assert.ok(!record.fields.slice(beforeTimeTarget).some(row=>row.spec.attributes?.['data-dkts-parameter-path']==='events.0.points'));
 record.actions.findLast(row=>row.id==='time-event-0-add').onInvoke();
 assert.equal(currentTime().events.length,2);
 record.tabs.at(-1).onChange('sweep');
 const isSwitchStep=row=>row.spec.attributes?.['data-dkts-timing-field']==='switchStepS';
 assert.ok(!record.fields.slice(beforeTime).some(isSwitchStep));
 const beforeLinearPlan=record.fields.length;
 fieldAt('mode').spec.onChange({target:{value:'linear-step'}});
 const timeRun=record.actions.findLast(row=>row.id==='dkts-run-'+state.activeId).element;
 assert.equal(timeRun.disabled,true);
 assert.match(timeRun.title,/线性步进仅用于规划/);
 assert.ok(record.fields.slice(beforeLinearPlan).some(isSwitchStep));
 assert.ok(!record.fields.slice(beforeLinearPlan).some(row=>row.spec.attributes?.['data-dkts-dc-field']==='time-stop'));
 const timeField=key=>record.fields.findLast(row=>row.spec.attributes?.['data-dkts-dc-field']===key);
 assert.equal(timeField('time-segments').control.value,'10');
 assert.equal(timeField('time-points').control.value,'10');
 record.fields.findLast(row=>row.spec.attributes?.['data-dkts-dc-field']==='time-source-D').spec.onChange({target:{value:'current'}});
 record.fields.findLast(row=>row.spec.attributes?.['data-dkts-parameter-path']==='segments.0.currentBias.D').spec.onInput({target:{value:'0.001'}});
 record.actions.findLast(row=>row.id==='time-segment-0-add').onInvoke();
 const plan=state.pages.find(row=>row.id===state.activeId).timing;
 assert.equal(plan.sourceModes.D,'current');
 assert.equal(plan.segments[1].currentBias.D,'0.001');
 assert.equal(plan.segments[1].bias.D,'0');
 assert.equal(timeField('time-segments').control.value,'20');
 fieldAt('segments.1.durationS').spec.onInput({target:{value:'2'}});
 assert.equal(timeField('time-segments').control.value,'30');
 assert.equal(timeField('time-points').control.value,'30');
 verifyTimePreview();
 assert.ok(!record.actions.some(row=>/^dkts-save-(dc|time|timing)$/.test(row.id)));

 // R-20261216-009: the saved native clock edits as a single transaction.
 const legacy=require('./fixtures/4200-legacy-106-project.json');
 state=JSON.parse(JSON.stringify(legacy.plugins['com.dkts.keithley-4200'].settings));
 const oldPage=()=>state.pages.find(row=>row.kind==='time');
 const savedTiming=()=>oldPage().timing;
 const replaced=JSON.stringify(savedTiming());
 const oldView=record.actions.findLast(row=>row.id==='dkts-page-view-'+oldPage().id);
 assert.ok(oldView);oldView.onInvoke();
 const act=id=>record.actions.findLast(row=>row.id===id).onInvoke();
 const enter=(path,value)=>fieldAt(path).spec.onInput({target:{value}});
 const tab=id=>record.tabs.at(-1).onChange(id);
 const apply=()=>act('legacy-time-apply'),cancel=()=>act('legacy-time-cancel');
 const originalCaptures=record.captures;
 const inactive=JSON.stringify(state.pages.find(row=>row.kind==='dc'));
 const obsoleteApply=record.actions.findLast(row=>row.id==='legacy-time-apply').onInvoke;
 assert.equal(fieldAt('events.0.points').control.value,'9');
 enter('events.0.points','10');enter('events.0.intervalS','0');enter('cycles','2');
 assert.equal(JSON.stringify(savedTiming()),replaced);cancel();
 assert.equal(JSON.stringify(savedTiming()),replaced);
 assert.equal(record.captures,originalCaptures);
 for(const invalid of ['4097','0','1e-','-1']){
  enter('events.0.points',invalid);apply();
  assert.equal(JSON.stringify(savedTiming()),replaced);
  assert.equal(record.captures,originalCaptures);cancel();
 }
 enter('events.0.startS','0.2');enter('events.0.intervalS','0.15');enter('events.0.points','3');
 tab('target');act('time-event-0-add');
 fieldAt('events.1.terminal').spec.onChange({target:{value:'G'}});
 enter('events.1.startS','0.15');enter('events.1.intervalS','0.1');enter('events.1.points','4');
 tab('strategy');enter('events.0.averageS','0.025');tab('sweep');
 assert.equal(JSON.stringify(savedTiming()),replaced);obsoleteApply();
 assert.equal(JSON.stringify(savedTiming()),replaced);apply();
 assert.equal(record.captures,originalCaptures+1);
 assert.equal(savedTiming().mode,'native-fixed');
 assert.equal(savedTiming().events.length,2);
 assert.deepEqual(Array.from(savedTiming().events,e=>[e.startS,e.intervalS,e.points,e.averageS]),
  [['0.2','0.15','3','0.025'],['0.15','0.1','4','0.025']]);
 assert.equal(JSON.stringify(state.pages.find(row=>row.kind==='dc')),inactive);
 assert.equal(fieldAt('mode').spec.disabled,true);
 tab('target');act('time-event-1-remove');tab('sweep');
 fieldAt('mode').spec.onChange({target:{value:'native-list'}});
 assert.equal(savedTiming().mode,'native-fixed');
 act('time-segment-0-add');enter('segments.1.listPoints','5');
 enter('segments.1.bias.D','0.1');enter('listDelayS','0.125');enter('cycles','3');
 apply();assert.equal(savedTiming().mode,'native-list');
 assert.deepEqual(Array.from(savedTiming().segments,seg=>[seg.listPoints,seg.bias.D]),[['3','0'],['5','0.1']]);
 assert.equal(savedTiming().cycles,'3');assert.equal(savedTiming().listDelayS,'0.125');
 assert.equal(JSON.stringify(state.pages.find(row=>row.kind==='dc')),inactive);
 const savedList=JSON.stringify(savedTiming());
 enter('listDelayS','7');apply();assert.equal(JSON.stringify(savedTiming()),savedList);cancel();
 act('time-segment-1-remove');cancel();assert.equal(JSON.stringify(savedTiming()),savedList);
 autoPlot.replay(tap,{record,ctx,artifacts});
 await instance.deactivate();
 assert.ok(record.disposals>=1);
 console.log('Core-host native plugin: LabExpress main tabs, Unit extensions, X/P rows, Terminal, Fixed Bias, Target/Strategy/Limits/Page Var/Spec, Data Center and four PlotViews PASS');
})().catch(error=>{console.error(error);process.exitCode=1;});

'use strict';
// Genuine installed 4200 UI code, local renderer + synthetic in-memory data only.
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{isolate,openTest}=require('./verify-4200-layout.cjs');
const ROOT='#dktsKeithley4200Page',PLUGIN='com.dkts.keithley-4200';
const profiles={desktop:{width:1591,height:900},narrow:{width:620,height:850},
 phone:{width:390,height:844,touch:true},rtl:{width:940,height:850,rtl:true}};
const compare=(a,b,k='',out=[])=>{
 if(Object.is(a,b))return out;
 if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const n of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[n],b[n],k+'/'+n,out);}
 else out.push([k,a??null,b??null]);
 return out;
};
const style=['display','position','z-index','font-size','line-height','overflow-x','overflow-y','min-width','max-width','inline-size',
 'min-inline-size','max-inline-size','min-height','min-block-size','max-block-size','padding','margin','flex','flex-direction',
 'justify-content','align-items','align-self','justify-self','text-align','opacity','field-sizing','grid-row','grid-column','gap',
 'direction','color','background-color','--dkds-field-control-min-height'];
const selectors={graph:'#dktsKeithley4200Page :is(.dkts-plot-toolbar select,[data-dkts-project-ports] select,[data-dkts-plot-frame],[data-dkts-plot-frame]>[data-dkds-unit-panel-body],[data-dkts-plot-header],.dkts-frame-actions,.dkds-plot-view-actions>span:empty,[data-dkts-plot-host],[data-dkts-raw-host],.dkds-plot-legend-item,.dkts-history-actions button,[data-dkts-history-id])',
 picker:'.dkts-axis-picker,.dkts-axis-picker [data-dkds-unit-popover-body],.dkts-axis-picker button',
 editor:'#dktsKeithley4200Page :is(.dkts-dc-segment-actions,.dkts-sweep-remove button,.dkts-row-action-cell,.dkts-dc-segment-actions button,[data-dkts-dc-field="outputs"],.dkts-pmu-port-button,.dkts-time-panel .dkts-segment-footer,[data-dkts-sweep-panel="P"]>[data-dkds-unit-panel-body])',
 ports:'#dktsKeithley4200Page :is([data-dkts-project-ports] select,.dkts-terminal-control-group,.dkts-terminal-toolbar),.dkts-dc-port-popover,.dkts-port-map-row select,.dkts-port-map-actions button,.dkts-port-scan-popover,.dkts-port-scan-popover>*,.dkts-port-scan-popover button'};
const marks={
 core:['dkds-panel-fill-column','dkds-plot-legend-chrome','dkds-field-select-fit','dkds-popover-chrome','dkds-action-presentation','dkds-row-action-chrome'],
 legacy:['dkts-legacy-plot-body','dkts-legacy-plot-legend','dkts-legacy-select-fit','dkts-legacy-picker-chrome','dkts-legacy-action-presentation','dkts-legacy-row-action-chrome']};
function snapshot({selector,style,marks,PLUGIN}){
 const round=x=>Math.round(x*64)/64;
 // Only anonymize the native Field IDs generated from Math.random; stable Action IDs and
 // all original labels/references remain observable. Preserve identity, uniqueness and association.
 const generated=[...document.querySelectorAll('[id^="dkds-unit-field-"]')].map(n=>n.id).filter(id=>/^dkds-unit-field-[a-z0-9]+$/.test(id));
 if(new Set(generated).size!==generated.length)throw Error('Duplicate generated Field IDs');
 const names=new Map(generated.map((id,i)=>[id,'@field-'+i]));
 const id=s=>names.get(s)||s;
 const refs=(n,k)=>{const v=n.getAttribute(k);return v===null?null:v.split(/\s+/).map(id).join(' ');};
 const node=n=>{const c=getComputedStyle(n),r=n.getBoundingClientRect();
  return {tag:n.tagName,id:n.dataset.actionId??id(n.id)??null,role:n.getAttribute('role'),title:n.title||null,tagClass:n.className??null,
   labelledBy:refs(n,'aria-labelledby'),describedBy:refs(n,'aria-describedby'),controls:refs(n,'aria-controls'),
   labels:[...(n.labels||[])].map(l=>[l.textContent,refs(l,'for'),l.control===n]),
   text:n.matches('button,.dkds-plot-legend-item')?n.textContent.trim():null,value:n.value??null,
   disabled:!!n.disabled,readOnly:!!n.readOnly,pressed:n.getAttribute('aria-pressed'),aria:n.getAttribute('aria-label'),
   focused:document.activeElement===n,focusVisible:n.matches(':focus-visible'),tabIndex:n.tabIndex,
   options:[...(n.options||[])].map(o=>[o.value,o.label,o.disabled,o.selected]),
   css:Object.fromEntries(style.map(k=>[k,c.getPropertyValue(k)])),rect:[r.x,r.y,r.width,r.height].map(round),
   scroll:[n.scrollLeft,n.scrollTop,n.clientHeight,n.scrollHeight,n.clientWidth,n.scrollWidth]};
 };
 const settings=window.DKDSPlugins.project.serialize({})[PLUGIN]?.settings;
 const active=settings?.pages.find(p=>p.id===settings.activeId);
 const states={page:active?{kind:active.kind,dc:active.dc,timing:active.timing,sweep:active.sweep}:null,ports:settings?.portMapping};
 const owners=Object.fromEntries(Object.entries(marks).map(([k,attrs])=>[k,attrs.map(a=>document.querySelectorAll('[data-'+a+']').length)]));
 return {nodes:[...document.querySelectorAll(selector)].map(node),states,owners};
}
function createImportedData({PLUGIN}){
 const D=window.DKDSData,K=window.DKDSKernel;
 return Promise.all(Array.from({length:8},(_,n)=>{
  const id='table:unit21-synthetic:'+n,N=8+n,deci=0.12345678901234567;
  const values=[Array.from({length:N},(_,i)=>i*deci),Array.from({length:N},(_,i)=>i*deci*1e-9),
   Array.from({length:N},(_,i)=>i*deci*0.7)];
  const item=D.createTable({id,name:'Offline source '+n,source:{path:'fixtures/source-'+n+'.csv'},
   semanticType:'science.transport.iv',metadata:{importedSource:true,synthetic:true,seriesPath:id,dataAssignments:[PLUGIN],
    dktsScope:{pageName:'Offline comparison',runId:'unit21-'+n,timestamp:new Date(Date.UTC(2026,11,17,12,n)).toISOString(),runState:'completed'}},
   columns:[['drainVoltageV','Vd','x','V'],['drainCurrentA','Id','y','A'],['gateVoltageV','Vg','x','V']].map(([id,name,role,unit],i)=>
    ({id,name,role,unit,dtype:'float64',values:values[i]}))});
  return K.call('data.artifacts.upsert',{artifact:item,label:'Offline 4200 UI input'});
 }));
}
// Exercise the actual connection-panel picker renderer with a self-contained, inert
// port inventory. The injected runtime has no connect/send/socket API at all.
async function fakeScan(){
 const P='com.dkts.keithley-4200',root=document.createElement('div'),anchor=document.createElement('button');
 root.id='unit21-fixture-root';document.body.append(root);root.append(anchor);
 anchor.style.cssText='position:fixed;left:24px;top:53px;width:100px;height:24px';
 const scope=window.DKDSUI.createScope('unit21-local-picker-scan',{root}),units=scope.unitTemplates,ws={};
 const rows=Array.from({length:24},(_,i)=>({id:'Fixture '+(i+1),family:'SMU',model:'Offline synthetic',slot:i+1,verified:true}));
 const connection={phase:'connected',inventory:{slots:rows.map(p=>({slot:p.slot}))},identity:{model:'Offline fixture',serial:'No instrument'}};
 let count=0;
 const measurementRuntime={status:()=>({connection,run:{running:false}}),inspectModules:async()=>{count++;},setTopologyProfile:()=>{}};
 const tr=(zh,en)=>en||zh,t=source=>source;
 const ctx={status:{set(){}},modules:{require:()=>({portCatalog:()=>rows,topologySignature:()=>''})}};
 const app={model:{visible:()=>[]},units,measurementRuntime,connectionSettings:{get:()=>({})},wiringPreferences:{get:()=>null},
  popoverWithBody(host,spec,bodyGeometry,chrome){
   const pop=units.popover.create(host,{...spec,bodyGeometry});
   if(chrome?.fixedHeader)units.popover.chrome(pop,chrome);
   pop.reposition();
   return pop;
  }};
 const late={tr,t,popoverShouldSkip:()=>false,popoverOpened(){},popoverClosed(){},syncInstrumentButtons(){},render(){},active:()=>null};
 window.DKDSPluginModules.require(P,'connectionPanel').attach({ctx,app,late,ws});
 await app.scanPorts(anchor);
 window.unit21CloseSyntheticScan=()=>{ws.portScanPopover?.close();scope.dispose();root.remove();delete window.unit21CloseSyntheticScan;};
 return {rows:rows.length,inspections:count};
}
async function capture(browser,host,profile,mode,output){
 const {width,height,touch=false,rtl=false}=profile,c=await browser.newContext({viewport:{width,height},locale:'en',
  isMobile:touch,hasTouch:touch,deviceScaleFactor:1,colorScheme:'light',serviceWorkers:'block',acceptDownloads:false});
 const blocked=[],errors=[],scenes={},facts={},ownership={};
 try{
  await c.addInitScript(()=>localStorage.setItem('dkds.language','en'));
  const p=await c.newPage();p.setDefaultTimeout(12500);p.on('pageerror',e=>errors.push(String(e)));
  await p.clock.setFixedTime(new Date('2026-12-18T01:18:00+08:00'));
  await isolate(c,path.resolve(host),blocked);await p.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''));
  const q=s=>p.locator(ROOT+' '+s).first(),v=s=>p.locator(ROOT+' '+s).filter({visible:true}).first();
  const act=id=>v('[data-action-id="'+id+'"]'),popup=s=>p.locator(s).filter({visible:true}).first();
  await q('[data-dkts-template-tree]').waitFor({state:'attached'});
  if(rtl)await p.evaluate(()=>document.documentElement.dir='rtl');
  const settle=()=>p.evaluate(async()=>{await document.fonts.ready;for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);});
  const take=async(name,groups)=>{
   await settle();const {owners,...scene}=await p.evaluate(snapshot,{selector:groups.map(g=>selectors[g]).join(','),style,marks,PLUGIN});
   scenes[name]=scene;ownership[name]=owners;
  };
  const photo=async(name,el)=>{
   if(output)await el.screenshot({path:path.join(output,name+'.png'),animations:'disabled',caret:'hide'});
  };
  const dismiss=async(el)=>{await p.keyboard.press('Escape');await el.waitFor({state:'hidden'});};
  const closeDrawer=async()=>{
   const open=act('close-project-drawer');if(await open.isVisible())await open.evaluate(n=>n.click());
   await settle();
  };
  const open=async kind=>{await openTest(p,kind);await closeDrawer();};
  const read=(n,k)=>n.evaluate((el,k)=>getComputedStyle(el).getPropertyValue(k),k);
  await closeDrawer();await take('home',['graph','ports']);
  facts.sharedPortRowAlignment=await p.locator(ROOT+' :is(.dkts-terminal-control-group,.dkts-terminal-toolbar)').evaluateAll(
   ns=>ns.map(n=>getComputedStyle(n).alignItems));
  A.deepEqual(facts.sharedPortRowAlignment,['center','center']);
  const toolbar=v('.dkts-plot-toolbar select');
  const frame=v('[data-dkts-plot-frame="1"]');
  A.equal(await read(toolbar,'max-width'),'190px');
  A.equal(await read(frame.locator(':scope>[data-dkds-unit-panel-body]'),'flex'),'1 1 auto');
  const empty=frame.locator('.dkds-plot-view-actions>span:empty');
  A.ok(await empty.count());A.equal(await read(empty.first(),'display'),'none');
  await toolbar.selectOption('4');await take('four-frames',['graph']);
  await toolbar.selectOption('1');await take('one-frame',['graph']);
  if(width===1591){
   const previous=await frame.evaluate(e=>e.style.cssText);facts.frame=[];
   for(const w of [309.75,310,310.25]){
    await frame.evaluate((e,w)=>Object.assign(e.style,{width:w+'px',minWidth:w+'px',maxWidth:w+'px',boxSizing:'content-box'}),w);
    await settle();const m=await frame.evaluate(e=>[parseFloat(getComputedStyle(e).width),getComputedStyle(e.querySelector('.dkts-frame-actions')).display]);
    A.deepEqual(m,[w,w<=310?'contents':'flex']);facts.frame.push(m);await take('plot-frame-'+w,['graph']);
   }
   await frame.evaluate((e,s)=>e.style.cssText=s,previous);
  }
  const checkTop=async(pop)=>{
   const verify=()=>pop.evaluate(n=>{const r=n.getBoundingClientRect(),probe=n.querySelector('button:not(:disabled)'),s=probe.getBoundingClientRect();
    return [r.left>=7,r.right<=innerWidth-7,r.top>=7,r.bottom<=innerHeight-7,getComputedStyle(n).zIndex,
     n.contains(document.elementFromPoint(s.left+s.width/2,s.top+s.height/2))];});
   const base=await verify();A.deepEqual(base,[true,true,true,true,'2147483000',true]);
   // Real host overlay styling, inert contents only; no prompt workflow or device handler invoked.
   await p.evaluate(()=>{const e=document.createElement('div');e.className='dkds-overlay';e.dataset.dkdsOverlayStack='foreground';e.id='unit21-inert-overlay';document.body.append(e);});
   A.deepEqual(await verify(),base);
   await p.evaluate(()=>document.getElementById('unit21-inert-overlay').remove());
   return base;
  };
  await act('dkts-frame-kind-1').click();await p.getByRole('menuitem',{name:/Choose X \/ Y/}).click();
  const axis=popup('.dkts-axis-picker:not(.dkts-outputs-picker)');
  facts.axisTop=await checkTop(axis);await take('axis-open',['picker']);
  await photo('axis',axis);
  const x=axis.locator('[data-action-id="axis-x-0-drainCurrentA"]'),y=axis.locator('[data-action-id="axis-y-0-drainCurrentA"]');
  await x.focus();await p.keyboard.press('Enter');A.equal(await x.getAttribute('aria-pressed'),'true');A.ok(await y.isDisabled());
  const apply=axis.locator('[data-action-id="axis-apply-0"]');A.ok(await apply.isDisabled());
  await axis.locator('[data-action-id="axis-y-0-gateVoltageV"]').click();A.ok(await apply.isEnabled());
  await take('axis-changed',['picker']);await apply.click();await axis.waitFor({state:'hidden'});
  await createImportedDataIn(p);
  await p.waitForFunction(ROOT=>document.querySelectorAll(ROOT+' [data-dkts-history-id]').length===8,ROOT);
  await v('[data-dkts-history-id]').click();
  await p.locator(ROOT+' [data-dkts-history-id]').nth(1).click({modifiers:['Control']});await take('history-selected',['graph']);
  facts.historyRows=await p.evaluate(ROOT=>{
   const rows=[...document.querySelectorAll(ROOT+' .dkts-history-panel .dkds-list-item')];
   const shape=()=>rows.map(n=>[getComputedStyle(n).minHeight,getComputedStyle(n).minBlockSize,n.getBoundingClientRect().height]);
   const prior=shape(),all=[];
   const visit=rs=>{for(const r of rs){if(r.selectorText?.includes('.dkts-history-panel .dkds-list-item')&&r.style.getPropertyValue('min-height')==='27px')all.push(r);if(r.cssRules)visit(r.cssRules);}};
   for(const sheet of document.styleSheets){try{visit(sheet.cssRules);}catch(e){if(e.name!=='SecurityError')throw e;}}
   for(const r of all)r.style.removeProperty('min-height');
   const neutral=shape();
   for(const r of all)r.style.setProperty('min-height','27px');
   return {prior,neutral,found:all.length};
  },ROOT);
  if(mode==='original')A.ok(facts.historyRows.found<=1);else A.equal(facts.historyRows.found,0);
  A.deepEqual(facts.historyRows.prior,facts.historyRows.neutral);
  A.ok(facts.historyRows.prior.every(([h,b])=>h==='26px'&&b==='26px'));
  delete facts.historyRows.found;
  await p.locator(ROOT+' [data-dkts-history-id]').first().scrollIntoViewIfNeeded();
  await photo('history',v('.dkts-history-panel'));
  // Keyboard entry is stable when the old narrow History sticky columns overlap
  // the button's pointer target or a touch menu repositions on automatic scroll.
  await act('dkts-history-plot').evaluate(n=>n.focus({preventScroll:true}));await p.keyboard.press('Enter');
  const pickFrame=p.getByRole('menuitem',{name:/Plot 1/});
  await pickFrame.evaluate(n=>n.focus({preventScroll:true}));await p.keyboard.press('Enter');await settle();
  const legend=frame.locator('.dkds-plot-legend-item').filter({visible:true}).first();
  await legend.waitFor({state:'visible'});A.equal(await read(legend,'flex'),'0 0 auto');
  const scientific=frame.locator('[data-dkts-plot-host] svg').first();A.ok(await scientific.count());
  const frameScience=()=>frame.locator('[data-dkts-plot-host]').evaluate(n=>{
   const svg=n.querySelector('svg');return {values:n.querySelectorAll('.dkds-plot-legend-item').length,
    axes:[...(svg?.querySelectorAll('text')||[])].map(t=>t.textContent),
    curves:[...(svg?.querySelectorAll('path')||[])].map(p=>p.getAttribute('d')).filter(Boolean)};
  });
  facts.science=await frameScience();A.ok(facts.science.axes.length&&facts.science.curves.length&&facts.science.values);
  await take('real-plot-legend',['graph']);await photo('plot',frame);
  await act('dkts-frame-kind-1').click();await p.getByRole('menuitem',{name:/Data Table/}).click();await settle();
  A.ok(await frame.locator('[data-dkts-raw-host]').isVisible());await take('raw-table',['graph']);


  await open('dc');const input=v('[data-dkts-dc-field="outputs"]');await input.click();
  const outputs=popup('.dkts-outputs-picker');facts.outputsTop=await checkTop(outputs);
  A.equal(await read(outputs.locator('>[data-dkds-unit-popover-body]'),'padding'),'6px');
  const chosen=outputs.locator('button[data-action-id^="outputs-"][aria-pressed="false"]').first();
  const id=await chosen.getAttribute('data-action-id');
  await chosen.focus();await p.keyboard.press('Space');A.equal(await outputs.locator('[data-action-id="'+id+'"]').getAttribute('aria-pressed'),'true');
  await take('outputs-changed',['picker','editor']);await photo('outputs',outputs);await dismiss(outputs);
  await take('dc-segment',['editor']);
  const add=act('dc-add-D'),remove=act('dc-remove-D-0');A.ok(await remove.isDisabled());A.ok(await add.isEnabled());
  await add.focus();await p.keyboard.press('Enter');await remove.waitFor({state:'visible'});
  A.ok(await remove.isEnabled());await take('dc-after-add',['editor']);
  await remove.click();A.ok(await remove.isDisabled());await take('dc-after-remove',['editor']);
  await photo('dc-pair',v('.dkts-dc-segment-actions'));
  if(touch){
   const map=act('mobile-port-map');await map.click();const dialog=popup('.dkts-dc-port-popover');
   await dialog.waitFor({state:'visible'});await take('mobile-port-map',['ports']);
   await photo('mobile-ports',dialog);
   const buttons=dialog.locator('.dkts-port-map-actions button');
   A.equal(await buttons.count(),2);await dialog.locator('[data-action-id="cancel-port-map"]').click();
   await dialog.waitFor({state:'hidden'});await take('mobile-port-cancel',['ports']);
  }
  await open('cv');await take('legacy-sweep',['editor']);
  const toggle=q('[data-dkts-sweep-panel="P"] input[type=checkbox]');
  if(await toggle.count()){
   const state=()=>q('[data-dkts-sweep-panel="P"]>[data-dkds-unit-panel-body]').evaluate(n=>getComputedStyle(n).display);
   A.equal(await state(),'none');await toggle.evaluate(n=>n.click());A.notEqual(await state(),'none');
   await take('legacy-p-on',['editor']);await toggle.evaluate(n=>n.click());A.equal(await state(),'none');
  }

  await open('time');await take('time-segment',['editor']);
  const timeAdd=act('time-segment-0-add'),timeRemove=act('time-segment-0-remove');
  A.ok(await timeRemove.isDisabled());A.equal(await read(timeRemove.locator('..'),'opacity'),'0.4');
  A.ok(await timeAdd.isEnabled());await timeAdd.click();A.ok(await timeRemove.isEnabled());await take('time-after-add',['editor']);
  await timeRemove.click();A.ok(await timeRemove.isDisabled());
  const timeDetail=v('.dkts-time-inputs [data-action-id="dkts-arb-segment-view-1"]');
  await timeDetail.click();A.ok(await timeAdd.isDisabled());A.ok(await timeRemove.isDisabled());
  facts.readonlyTiming=await v('.dkts-time-segment .dkts-row-actions').locator('button').evaluateAll(nodes=>nodes.map(n=>[n.disabled,getComputedStyle(n.parentElement).opacity]));
  A.deepEqual(facts.readonlyTiming,[[true,'0.4'],[true,'0.4']]);await take('time-readonly',['editor']);
  await photo('time-readonly',v('.dkts-time-segment .dkts-row-actions'));
  await v('.dkts-time-inputs [data-action-id="dkts-arb-segment-view-0"]').click();A.ok(await timeAdd.isEnabled());
  // No instrument is selected or connected; this changes only the offline timing template.
  await v('[data-dkts-dc-field="time-mode"]').selectOption('pmu-segmented');
  const table=v('.dkts-bias-step-table'),pair=table.locator('.dkts-row-actions').first();
  await pair.waitFor({state:'visible'});await take('pmu-timing',['editor']);
  if(width===1591){
   const prev=await table.evaluate(e=>e.style.cssText);facts.table=[];
   for(const w of [329.75,330,330.25]){
    await table.evaluate((e,w)=>Object.assign(e.style,{width:w+'px',minWidth:w+'px',maxWidth:w+'px',boxSizing:'content-box'}),w);
    await settle();const m=await pair.evaluate(n=>{const s=getComputedStyle(n);
     return [parseFloat(getComputedStyle(n.closest('.dkts-bias-step-table')).width),s.gridColumn,s.gridRow,s.alignSelf,s.justifySelf];});
    A.deepEqual(m,[w,...(w<=330?['5','1 / 3','center','end']:['auto','auto','end','auto'])]);
    facts.table.push(m);await take('pmu-table-'+w,['editor']);
    if(w===330)await photo('pmu-narrow',table);
   }
   await table.evaluate((e,s)=>e.style.cssText=s,prev);
  }
  const detail=v('.dkts-bias-step-layout [data-action-id="dkts-arb-segment-view-1"]');
  if(await detail.isVisible()){
   await detail.click();const row=v('.dkts-bias-step-table .dkts-row-actions');
   const disabled=await row.locator('button').evaluateAll(nodes=>nodes.map(n=>[n.disabled,getComputedStyle(n.parentElement).opacity]));
   facts.pmuManualRow=disabled;await take('pmu-manual-editor',['editor']);
   await photo('pmu-manual-editor',row);
  }

  if(width===1591||touch){
   A.deepEqual(await p.evaluate(fakeScan),{rows:24,inspections:1});
   const scanner=popup('.dkts-port-scan-popover');
   const scroll=()=>scanner.evaluate(n=>{const head=n.querySelector('.dkds-fixed-popover-header'),body=n.querySelector('[data-dkds-unit-popover-body]');
    return [n.children.length,getComputedStyle(head).flex,getComputedStyle(n).zIndex,head.getBoundingClientRect().top,body.clientHeight,body.scrollHeight,body.scrollTop];});
   const initial=await scroll();
   A.deepEqual(initial.slice(0,3),[2,'0 0 auto','1450']);A.ok(initial[5]>initial[4]);
   await scanner.locator('[data-dkds-unit-popover-body]').evaluate(n=>n.scrollTop=75);
   const after=await scroll();A.equal(after[3],initial[3]);A.equal(after[6],75);
   facts.scan=[initial,after];await take('synthetic-port-scan-scroll',['ports']);
   await photo('port-scan',scanner);await p.evaluate(()=>window.unit21CloseSyntheticScan());await scanner.waitFor({state:'hidden'});
  }
  if(errors.length)throw Error(errors.join('\n'));
  A.deepEqual(blocked,[]);
  const seen=key=>Object.values(ownership).reduce((a,b)=>a.map((v,i)=>Math.max(v,b[key][i])),Array(6).fill(0));
  if(mode==='core'){
   A.ok(seen('core').every(Boolean)&&seen('legacy').every(x=>!x),JSON.stringify(seen('core')));
   A.equal(await p.locator(ROOT).evaluate(root=>[root,...root.querySelectorAll('*')].some(n=>[...n.attributes].some(
    a=>a.name.startsWith('data-dkts-legacy-')||a.name==='data-dkts-tree-layout'))),false);
  }
  if(mode==='fallback')A.ok(seen('legacy').every(Boolean)&&seen('core').every(x=>!x),JSON.stringify(seen('legacy')));
  return {scenes,facts,ownership};
 }finally{await c.close();}
}
const createImportedDataIn=p=>p.evaluate(createImportedData,{PLUGIN});
async function main(){
 const [base,newer,mode,out]=process.argv.slice(2);
 if(!base||!newer||!['core','fallback'].includes(mode))throw Error('verify-4200-control-chrome.cjs BEFORE_HOST AFTER_HOST core|fallback [OUT]');
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']});
 const report={mode,profiles:{}};
 try{
  for(const [key,profile] of Object.entries(profiles)){
   if(process.env.DKTS_CHROME_VIEW&&key!==process.env.DKTS_CHROME_VIEW)continue;
   const dir=side=>out&&path.join(out,key,side);
   if(out)for(const side of ['before','after'])fs.mkdirSync(dir(side),{recursive:true});
   console.error('Batch21',key,'before');
   const A0=await capture(browser,base,profile,'original',dir('before'));
   console.error('Batch21',key,mode);
   const B=await capture(browser,newer,profile,mode,dir('after'));
   const differences=compare(A0.scenes,B.scenes),factsDiff=compare(A0.facts,B.facts);
   const n=Object.values(B.scenes).reduce((n,row)=>n+row.nodes.length,0);
   report.profiles[key]={cases:Object.keys(B.scenes),nodes:n,differences,factsDiff,facts:B.facts,owners:B.ownership};
   console.log(JSON.stringify({key,mode,cases:Object.keys(B.scenes).length,n,differences:differences.length,factsDiff,facts:B.facts}));
   if(out)fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(report,null,2)+'\n');
   if(differences.length)console.error(JSON.stringify(differences.slice(0,32),null,1));
  }
 }finally{await browser.close();}
 A.equal(Object.values(report.profiles).reduce((n,r)=>n+r.differences.length+r.factsDiff.length,0),0,'actual Plot/Picker/Row chrome parity');
}
main().catch(err=>{console.error(err);process.exitCode=1;});

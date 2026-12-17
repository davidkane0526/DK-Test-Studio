'use strict';
// Only local staged renderers, synthetic editor settings and DOM interaction. No Run, device or network.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{isolate,openTest}=require('./verify-4200-layout.cjs');
const ROOT='#dktsKeithley4200Page',PLUGIN='com.dkts.keithley-4200';
const profiles={
 desktop:{width:1591,height:900,language:'en'},
 narrow:{width:620,height:780,language:'en'},
 phone:{width:390,height:844,language:'zh-CN',touch:true},
 rtl:{width:940,height:760,language:'en',rtl:true}
};
const settle=p=>p.evaluate(async()=>{await document.fonts.ready;for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r));});
const diff=(a,b,key='',out=[])=>{
 if(Object.is(a,b))return out;
 if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const n of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[n],b[n],key+'/'+n,out);}
 else out.push([key,a??null,b??null]);
 return out;
};
const kinds=['display','position','inline-size','block-size','min-width','max-width','min-inline-size','max-inline-size',
 'margin','padding','align-content','align-items','align-self','justify-content','grid-row','grid-column',
 'grid-template-rows','grid-template-columns','grid-auto-columns','row-gap','column-gap','flex',
 'inset-inline-start','inset-block','pointer-events','z-index','text-indent','text-align','white-space','cursor',
 'direction','field-sizing','background-color','color','overflow-x','overflow-y','line-height'];
function snapshot({ROOT,PLUGIN,kinds}){
 const root=document.querySelector(ROOT);
 const props=n=>{
  const c=getComputedStyle(n),r=n.getBoundingClientRect(),round=x=>Math.round(x*64)/64;
  return {box:[r.x,r.y,r.width,r.height].map(round),style:Object.fromEntries(kinds.map(k=>[k,c.getPropertyValue(k)])),
   scroll:[n.clientWidth,n.clientHeight,n.scrollWidth,n.scrollHeight,n.scrollTop,n.scrollLeft]};
 };
 const rows=[...root.querySelectorAll('.dkts-native-field,.dkts-input-reference')].map(n=>{
  const ctl=n.matches('input,select,textarea')?n:n.querySelector(':scope>.dkds-field-control');
  const row=n.querySelector(':scope>.dkds-field-label-row');
  const lc=row?.querySelector('.dkds-field-label');
  return {tag:n.tagName,className:n.className,key:ctl?.dataset.dktsParameterPath||ctl?.dataset.dktsDcField||ctl?.dataset.dktsSweepKey||null,
   label:lc?.textContent||null,linked:!!(lc&&lc.htmlFor&&ctl?.id===lc.htmlFor),shape:props(n),
   row:row?{style:props(row),children:[...row.children].map(c=>[c.className,c.textContent,props(c)])}:null,
   control:ctl?{style:props(ctl),value:ctl.value??null,text:ctl.matches('input,select,textarea')?null:ctl.textContent,
    disabled:!!ctl.disabled,readonly:!!ctl.readOnly,ariaLabel:ctl.getAttribute('aria-label'),ariaInvalid:ctl.getAttribute('aria-invalid'),
    tabIndex:ctl.tabIndex,tag:ctl.tagName,type:ctl.type??null,isFocused:document.activeElement===ctl,
    options:[...(ctl.options||[])].map(o=>[o.value,o.label,o.selected,o.disabled])}:null};
 });
 const state=window.DKDSPlugins.project.serialize({})[PLUGIN].settings,active=state.pages.find(p=>p.id===state.activeId);
 const focus=['tagName','className'].map(k=>document.activeElement[k]);
 return {rows,focus,data:active?{name:active.name,kind:active.kind,template:active.template,terminals:active.terminals,
  sweep:active.sweep,timing:active.timing,dc:active.dc}:null};
}
function mounted({ROOT}){
 const root=document.querySelector(ROOT),part='data-dkds-field-presentation';
 const marked=[...root.querySelectorAll('['+part+']')];
 const tokens={};for(const n of marked)for(const t of n.getAttribute(part).split(' '))tokens[t]=(tokens[t]||0)+1;
 return {legacy:root.hasAttribute('data-dkts-legacy-field-chrome'),tokens};
}
function seed({ROOT,PLUGIN,kind,variant}){
 const m=window.DKDSPluginModules.require(PLUGIN,'model');let s=m.add(m.initial(),kind);
 if(variant==='smu')s=m.setIvType(s,'pulse-smu');
 if(kind==='iv'){
  s=m.edit(s,'S',{resource:'GNDU'});
  s=m.addSegment(s,'X'); // real linked second start is a native readonly input.
 }
 if(kind==='arb'){
  const p=s.pages.find(x=>x.id===s.activeId),block=p.timing.arb.blocks[0];
  block.segments=Array.from({length:35},(_,i)=>({startV:'0',stopV:'0',durationUs:'100',
   measure:i===34,measureStartUs:'0',measureStopUs:'100'}));
 }
 if(kind==='dc'){
  const p=s.pages.find(x=>x.id===s.activeId);
  p.dc.target.x='-0.00000012345678901234567';
  p.dc.strategy.mode='local';
 }
 window.DKDSPlugins.project.restore({[PLUGIN]:{settings:m.validate(s)}});
 document.querySelector(ROOT+' [data-dkts-page-select="'+s.activeId+'"] [data-dkts-page-item]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
}
function stock(){
 const host=document.createElement('div');host.style.cssText='position:fixed;visibility:hidden;width:320px';
 document.body.append(host);
 const scope=window.DKDSUI.createScope('offline-ordinary-field-presentation',{root:host}),u=scope.unitTemplates;
 try{
  const a=u.field.create(host,{label:'Ordinary',value:'0.12345678901234567',kind:'input'});
  const b=u.field.create(host,{label:'Inactive',value:'0',kind:'input',readOnly:true});
  const props=(n,ks)=>ks.map(k=>getComputedStyle(n).getPropertyValue(k));
  const now=()=>({label:props(a.labelRow,['display','margin-bottom']),shell:props(a.element,['inline-size','min-width']),
   read:props(b.control,['color','background-color','cursor']),linked:a.label.htmlFor===a.control.id,raw:a.control.value});
  const before=now();
  if(typeof u.field.presentation!=='function')return {before};
  u.field.presentation(a,{label:{marginBottomPx:3},inlineSizePx:85,minWidthPx:0,controlWidth:'native-fill'});
  u.field.presentation(b,{readonlyAppearance:'muted-plain'});
  const apply=now();
  u.field.presentation(a,null);u.field.presentation(b,null);
  return {before,apply,reset:now()};
 }finally{scope.dispose();host.remove();}
}
async function capture(browser,host,profile,id,mode,output){
 const {width,height,language,rtl=false,touch=false}=profile;
 const context=await browser.newContext({viewport:{width,height},locale:language,isMobile:touch,hasTouch:touch,
  deviceScaleFactor:1,colorScheme:'light',serviceWorkers:'block',acceptDownloads:false});
 const blocked=[],errors=[],states={},owners={},facts={};
 try{
  await context.addInitScript(lang=>localStorage.setItem('dkds.language',lang),language);
  const p=await context.newPage();p.setDefaultTimeout(21000);p.on('pageerror',e=>errors.push(e.stack));
  p.on('console',msg=>{if(msg.type()==='error'&&msg.text().includes('DKDS plugin activation'))errors.push(msg.text());});
  await p.clock.setFixedTime(new Date('2026-12-18T00:57:00+08:00'));
  await isolate(context,host,blocked);await p.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''));
  const q=s=>p.locator(ROOT+' '+s).first(),act=k=>q('[data-action-id="'+k+'"]');
  try{await q('[data-dkts-template-tree]').waitFor({state:'attached'});}
  catch(e){if(errors.length)throw Error(errors.join('\n'),{cause:e});throw e;}
  if(rtl)await p.locator(ROOT).evaluate(el=>el.setAttribute('dir','rtl'));
  const take=async name=>{
   await settle(p);states[name]=await p.evaluate(snapshot,{ROOT,PLUGIN,kinds});owners[name]=await p.evaluate(mounted,{ROOT});
   if(mode==='core')assert.ok(!owners[name].legacy&&Object.keys(owners[name].tokens).length,name+' modern Field owner');
   else if(mode==='fallback')assert.ok(owners[name].legacy&&!Object.keys(owners[name].tokens).length,name+' old capability fallback');
   else assert.ok(!owners[name].legacy&&!Object.keys(owners[name].tokens).length,name+' previous stage');
  };
  const tab=async i=>{await p.locator(ROOT+' .dkts-fspro-tablist [role=tab]').nth(i).evaluate(e=>e.click());await settle(p);};
  const photo=async(name,selector)=>{
   if(output)await q(selector).screenshot({path:path.join(output,id+'-'+name+'.png'),animations:'disabled',caret:'hide'});
  };
  const fixture=async(kind,variant)=>{await p.evaluate(seed,{ROOT,PLUGIN,kind,variant});await settle(p);};
  const sdk=await p.evaluate(stock);if(sdk.apply){assert.equal(sdk.apply.label[1],'3px');assert.equal(sdk.apply.shell[0],'85px');assert.deepEqual(sdk.reset,sdk.before);}
  await openTest(p,'cv');await take('cv-sweep');
  if(id==='desktop'){
   const group=q('.dkts-sweep-segments'),saved=await group.evaluate(el=>el.style.cssText);
   facts.container=[];
   for(const w of [619.75,620,620.25,620.75,621,621.25]){
    await group.evaluate((el,w)=>Object.assign(el.style,{width:w+'px',minWidth:w+'px',maxWidth:w+'px',boxSizing:'content-box'}),w);
    await settle(p);
    const measured=await group.evaluate(el=>[parseFloat(getComputedStyle(el).width),getComputedStyle(el.querySelector('.dkds-field-label-row')).display]);
    assert.deepEqual(measured,[w,w>=621?'none':'flex']);facts.container.push(measured);await take('cv-container-'+w);
   }
   await group.evaluate((el,s)=>el.style.cssText=s,saved);
  }
  await tab(1);await take('cv-target');await photo('cv-target','.dkts-target-panel');
  if(id==='desktop'){
   facts.viewport=[];
   for(const w of [619,620,621]){
    await p.setViewportSize({width:w,height});await settle(p);
    const measured=await q('.dkts-fspro-target-row .dkds-field-label-row').evaluate(el=>[innerWidth,getComputedStyle(el).display,
     getComputedStyle(el.closest('.dkts-target-panel').querySelector('.dkts-fspro-target-head')).display]);
    assert.deepEqual(measured,[w,w>=621?'none':'flex',w>=621?'grid':'none']);facts.viewport.push(measured);await take('cv-viewport-'+w);
   }
   await p.setViewportSize({width,height});
  }
  await fixture('iv');await take('legacy-terminal-settings');await photo('shared-rows','.dkts-terminal-settings');
  const legacyField=q('.dkts-terminal-setting>.dkts-native-field');
  const legacyShape=await legacyField.evaluate(n=>[getComputedStyle(n).gridRow,getComputedStyle(n).gridTemplateRows,getComputedStyle(n.querySelector('.dkds-field-label-row')).alignSelf]);
  assert.equal(legacyShape[2],'end');
  if(width>620)assert.match(legacyShape[1],/^subgrid/);else assert.equal(legacyShape[0],'auto');
  facts.legacy=legacyShape;
  const linked=q('[data-dkts-parameter-path="X.1.start"]');
  const linkedState=()=>linked.evaluate(n=>[n.value,n.readOnly,n.disabled,n.tabIndex,getComputedStyle(n).cursor,n.getAttribute('aria-label')]);
  const linkedBefore=await linkedState();assert.deepEqual(linkedBefore.slice(1,5),[true,false,0,'default']);
  await linked.focus();await p.keyboard.press('Control+a');await p.keyboard.type('7.123');
  assert.deepEqual(await linkedState(),linkedBefore);await take('legacy-readonly-focus');facts.readonlyLinked=linkedBefore;

  await fixture('dc');await take('dc-sweep');
  const overlay=q('.dkts-dc-terminal-id>.dkts-native-field:has(select:not(:disabled))'),label=overlay.locator('>.dkds-field-label-row').first();
  await overlay.scrollIntoViewIfNeeded();await settle(p);
  const hit=await label.evaluate(n=>{
   const c=getComputedStyle(n),r=n.getBoundingClientRect(),control=n.parentElement.querySelector('select');
   return [c.position,c.pointerEvents,c.blockSize,getComputedStyle(control).textIndent,document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===control,
    n.querySelector('label').htmlFor===control.id,getComputedStyle(control).direction];
  });
  assert.deepEqual(hit,['absolute','none','14px','31px',true,true,rtl?'rtl':'ltr']);facts.overlay=hit;
  await take('dc-inset-hit');await photo('dc-inset','.dkts-dc-terminal-id');
  if(id==='desktop'){
   const editor=q('[data-dkts-editor]'),saved=await editor.evaluate(n=>n.style.cssText);
   facts.insetWidths=[];
   for(const w of [439.75,440,440.25]){
    await editor.evaluate((el,w)=>Object.assign(el.style,{width:w+'px',minWidth:w+'px',maxWidth:w+'px',boxSizing:'content-box'}),w);
    await settle(p);
    const m=await overlay.evaluate(el=>[parseFloat(getComputedStyle(el.closest('[data-dkts-editor]')).width),getComputedStyle(el).flex,
     getComputedStyle(el).marginBlockStart,getComputedStyle(el).inlineSize]);
    assert.equal(m[0],w);assert.equal(m[1],w<=440?'0 1 118px':'0 1 auto');assert.equal(m[2],'8px');
    facts.insetWidths.push(m);await take('dc-inset-width-'+w);
   }
   await editor.evaluate((el,css)=>el.style.cssText=css,saved);
  }
  await tab(1);const plotField=q('.dkts-dc-plot [data-dkts-dc-field="plot-x"]');
  assert.equal(await plotField.inputValue(),'-0.00000012345678901234567');await take('dc-plot-fields');
  const readState=()=>plotField.evaluate(n=>{const c=getComputedStyle(n);return [n.value,n.readOnly,n.disabled,c.backgroundColor,c.color,c.cursor,n.tabIndex];});
  const editable=await readState();assert.deepEqual(editable.slice(1,3),[false,false]);
  // The *same* already-mounted Field can acquire or lose readonly; appearance follows actual state.
  await plotField.evaluate(n=>n.readOnly=true);const readonly=await readState();assert.equal(readonly[3],'rgba(0, 0, 0, 0)');
  assert.deepEqual(readonly.slice(1,3),[true,false]);assert.equal(readonly[5],'default');assert.equal(readonly[6],editable[6]);
  await take('dc-plot-live-readonly');await plotField.evaluate(n=>n.readOnly=false);assert.deepEqual(await readState(),editable);
  facts.rawAndReadonly={editable,readonly,saved:states['dc-plot-live-readonly'].data.dc.target.x};
  assert.equal(facts.rawAndReadonly.saved,editable[0]);
  await tab(2);await take('dc-strategy-size');
  assert.ok(await q('.dkts-dc-strategy-fields select').isVisible());

  await fixture('pulse','smu');await take('smu-timing-labels');await photo('smu-timing','.dkts-smu-pulse-options');
  const margin=await q('.dkts-smu-pulse-options .dkts-timing-fields .dkds-field-label-row').evaluate(n=>getComputedStyle(n).marginBottom);
  assert.equal(margin,'3px');
  await openTest(p,'endurance');await take('pmu-endurance-labels');
  const pmu=await q('.dkts-pmu-setup .dkds-field-label-row>.dkds-field-label').evaluate(n=>getComputedStyle(n).flex);
  assert.equal(pmu,'0 0 auto');facts.margins={smu:margin,pmu};

  await openTest(p,'time');await tab(1);
  for(const i of [0,1]){await act('time-event-'+i+'-add').evaluate(n=>n.click());await settle(p);}
  const repeated=await p.locator(ROOT+' .dkts-time-signal .dkds-field-label-row').evaluateAll(n=>n.map(el=>getComputedStyle(el).display));
  assert.deepEqual(repeated,Array(6).fill('flex'));facts.signals=repeated;await take('time-repeated-labels');
  await photo('time-signals','.dkts-time-panel');

  await fixture('arb');const pager=q('.dkts-segment-footer select');
  await pager.waitFor({state:'visible'});await take('arb-35-rows');
  const pagerWidth=await pager.evaluate(n=>getComputedStyle(n.closest('.dkts-native-field')).inlineSize);
  assert.equal(pagerWidth,'85px');await pager.selectOption('1');await settle(p);
  assert.equal(await pager.inputValue(),'1');facts.pager={width:pagerWidth,secondPage:await pager.inputValue()};
  await take('arb-second-page');await photo('arb-pager','.dkts-segment-footer');
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {states,facts,sdk,owners};
 }finally{await context.close();}
}
async function main(){
 const [before,after,mode,output]=process.argv.slice(2);
 if(!before||!after||!['core','fallback'].includes(mode))throw Error('Usage: verify-4200-field-presentation.cjs BEFORE AFTER core|fallback [EVIDENCE_DIR]');
 if(output)for(const side of ['before','after'])fs.mkdirSync(path.join(output,side),{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']});
 const report={mode,profiles:{}};
 try{
  for(const [id,profile] of Object.entries(profiles)){
   if(process.env.DKTS_FIELD_VIEW&&id!==process.env.DKTS_FIELD_VIEW)continue;
   console.error('fields',id,'before');
   const a=await capture(browser,path.resolve(before),profile,id,'original',output&&path.join(output,'before'));
   console.error('fields',id,mode);
   const b=await capture(browser,path.resolve(after),profile,id,mode,output&&path.join(output,'after'));
   const mismatches=diff(a.states,b.states),factsDiff=diff(a.facts,b.facts),sdkDiff=diff(a.sdk.before,b.sdk.before);
   const sceneNames=Object.keys(b.states),rows=Object.values(b.states).reduce((n,r)=>n+r.rows.length,0);
   report.profiles[id]={profile,sceneNames,rows,facts:b.facts,ownership:b.owners,mismatches,factsDiff,sdkDiff};
   console.log(JSON.stringify({id,mode,scenes:sceneNames.length,rows,mismatches:mismatches.length,factsDiff,sdkDiff}));
   if(output)fs.writeFileSync(path.join(output,'receipt.json'),JSON.stringify(report,null,2)+'\n');
   if(mismatches.length)console.error(JSON.stringify(mismatches.slice(0,40),null,1));
  }
 }finally{await browser.close();}
 assert.equal(Object.values(report.profiles).reduce((n,r)=>n+r.mismatches.length+r.factsDiff.length+r.sdkDiff.length,0),0,'Field parity');
}
main().catch(e=>{console.error(e);process.exitCode=1;});

'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{isolate,openTest}=require('./verify-4200-layout.cjs');
const ROOT='#dktsKeithley4200Page',PLUGIN='com.dkts.keithley-4200';
const PROBE='[data-unit17-probe]';
const CASES={
 reference:{selector:'.dkts-dc-reference',name:'dkts-dc-page',alias:'dkds-unit-editor-flow',edges:[560,940],mode:'inline'},
 segment:{selector:'.dkts-dc-segment-fields:has(>.dkds-field select)',name:'dkts-dc-page',alias:'dkds-unit-editor-flow',edges:[670],mode:'segment'},
 pulseSegment:{selector:'.dkts-dc-segment-fields',name:'dkts-dc-page',alias:'dkds-unit-editor-flow',edges:[670],mode:'segment'},
 timing:{selector:'.dkts-smu-pulse-options .dkts-timing-fields',name:'dkts-dc-page',alias:'dkds-unit-editor-flow',edges:[560],mode:'timing'},
 limits:{selector:'.dkts-smu-pulse-options .dkts-dc-limits>[data-dkds-unit-panel-body]',name:'dkts-dc-page',alias:'dkds-unit-editor-flow',edges:[560],mode:'panel'},
 endurance:{selector:'.dkts-endurance-fields:has([data-dkts-parameter-path="endurance.readType"])',name:'dkts-pulse-page',alias:'dkds-unit-field-grid-editor',edges:[850],mode:'grid'},
 shortGrid:{selector:'.dkts-endurance-fields:not(:has(>:nth-child(4)))',name:'dkts-pulse-page',alias:'dkds-unit-field-grid-editor',edges:[850],mode:'grid'}
};
const VIEWS=[{width:1591,height:900,touch:false},{width:570,height:840,touch:false},{width:390,height:844,touch:true}];
const settle=page=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
function mountProbe({ROOT,config}){
 const workbench=document.querySelector(ROOT);
 const subject=[...workbench.querySelectorAll(config.selector)].find(el=>el.getClientRects().length);
 if(!subject)throw Error('No visible production target: '+config.selector);
 const names=el=>getComputedStyle(el).containerName.split(/\s+/);
 const field=[...subject.querySelectorAll('.dkds-field')],tested=field.filter(el=>el.getClientRects().length);
 if(!tested.length)throw Error('No visible Field in target: '+config.selector);
 const primary=subject.querySelector('.dkds-field:has(select)')||tested[0];
 const probe=['panel','grid'].includes(config.mode)?subject:primary;
 let editor=subject.parentElement;while(editor&&!names(editor).includes(config.name))editor=editor.parentElement;
 if(!editor)throw Error('No original named container: '+config.name);
 const near=config.mode==='panel'?subject.parentElement.parentElement:subject.parentElement;
 if(near===editor||!editor.contains(near))throw Error('No distinct real parent to measure');
 const save=[editor,near].map(el=>[el,el.style.cssText]);
 const css=['display','align-items','align-content','justify-items','grid-template-columns','grid-template-rows','grid-auto-flow',
  'flex-wrap','flex-grow','flex-shrink','flex-basis','min-width','min-inline-size','width','inline-size','height',
  'row-gap','column-gap','field-sizing','padding-inline-start','padding-inline-end','margin-bottom','white-space','overflow-x'];
 function snapshot(node){
  const s=getComputedStyle(node),r=node.getBoundingClientRect();
  return {style:Object.fromEntries(css.map(k=>[k,s.getPropertyValue(k)])),box:[r.x,r.y,r.width,r.height].map(x=>Math.round(x*64)/64)};
 }
 function trace(f){
  const native=f.querySelector('.dkds-field-control'),label=f.querySelector('label'),labelRow=f.querySelector('.dkds-field-label-row');
  if(!native)throw Error('Missing genuine native field control');
  return {field:snapshot(f),label:label?.textContent,accessible:!!label&&(label.htmlFor===native.id||native.getAttribute('aria-labelledby')===label.id),
   labelRow:labelRow?snapshot(labelRow):null,control:snapshot(native),type:native.tagName,value:native.value??native.textContent,
   inputMode:native.inputMode??null,disabled:!!native.disabled,readOnly:!!native.readOnly,aria:native.getAttribute('aria-label'),
   options:[...(native.options||[])].map(o=>[o.value,o.textContent,o.disabled,o.selected])};
 }
 const readPayload=()=>tested.map(f=>trace(f)).map(t=>[t.value,t.options,t.disabled,t.readOnly]);
 const unchanged=JSON.stringify(readPayload());
 const focus=subject.querySelector('select:not(:disabled),button:not(:disabled),input[readonly]:not(:disabled)')||
  workbench.querySelector('.dkts-fspro-tablist button[aria-selected="true"]');
 if(!focus?.getClientRects().length)throw Error('No actual focus target: '+config.selector);
 focus.focus({preventScroll:true});
 const setWidth=(el,width)=>
  Object.assign(el.style,{boxSizing:'border-box',minWidth:'0',maxWidth:'none',width:(width+7.75)+'px',
   flex:'none',paddingLeft:'3.25px',paddingRight:'2.5px',borderLeft:'1px solid transparent',borderRight:'1px solid transparent'});
 const width=el=>{const style=getComputedStyle(el),border=el.getBoundingClientRect().width;
  return [border-['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].map(k=>parseFloat(style[k])).reduce((a,b)=>a+b,0),border];};
 const core={inline:'data-dkds-field-shell-layout',segment:'data-dkds-field-shell-layout',timing:'data-dkds-field-shell-layout',
  panel:'data-dkds-panel-body-row-flow',grid:'data-dkds-layout-field-grid'}[config.mode];
 const legacy={inline:'data-dkts-legacy-field-shell',segment:'data-dkts-legacy-field-shell',timing:'data-dkts-legacy-field-shell',
  panel:'data-dkts-legacy-panel-row-flow',grid:'data-dkts-legacy-endurance-grid'}[config.mode];
 const relevant=['panel','grid'].includes(config.mode)?[subject]:tested;
 probe.setAttribute('data-unit17-probe','');
 window.unit17Probe={
  read(params){
   setWidth(editor,params.e);
   setWidth(near,params.a);near.style.containerType='inline-size';near.style.containerName=params.named?config.name+' '+config.alias:'none';
   return {allocated:[width(editor),width(near)],subject:snapshot(subject),children:subject.children.length,
    editorClass:[!!subject.closest('.dkts-page-editor'),subject.closest('[data-dkts-editor-kind]')?.dataset.dktsEditorKind],
    fields:tested.map(trace),focus:document.activeElement===focus,unchanged:JSON.stringify(readPayload())===unchanged,
    viewport570:matchMedia('(max-width:570px)').matches};
  },
  close(){
   probe.removeAttribute('data-unit17-probe');for(const [el,value] of save)el.style.cssText=value;
   delete window.unit17Probe;
  }
 };
 return {markers:relevant.map(x=>[x.getAttribute(core),x.getAttribute(legacy)]),names:names(editor)};
}
function sdkDefaults(){
 const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:700px;visibility:hidden;container:dkds-unit-editor-flow dkds-unit-field-grid-editor / inline-size';
 document.body.appendChild(host);
 const scope=window.DKDSUI.createScope('offline-editor-flow-fixture',{root:host}),u=scope.unitTemplates;
 const f=u.field.create(host,{id:'unit-editor-flow',label:'Voltage',value:'001.2345678901234500',disabled:true});
 const panel=u.panel.create(host,{title:'Ordinary panel',sizing:'fill'});
 const g=u.layout.create(panel.body,{variant:'identity',geometry:{display:'grid'}});
 for(let i=0;i<5;i++)u.field.create(g,{label:'Sample '+i,value:String(i)});
 f.element.style.setProperty('outline-offset','2px');panel.body.style.setProperty('align-items','center');
 const field=()=>[...['gridTemplateColumns','gridTemplateRows','gridAutoFlow','flex','columnGap','minWidth','alignItems','outlineOffset'].map(k=>getComputedStyle(f.element)[k]),
  f.control.value,f.control.disabled,f.label.textContent,f.label.htmlFor===f.control.id,getComputedStyle(f.control).fieldSizing];
 const read=()=>({field:field(),panel:['display','flexWrap','gap','alignItems','flex','minHeight'].map(k=>getComputedStyle(panel.body)[k]),
  grid:getComputedStyle(g).gridTemplateColumns});
 try{
  const def=read();
  if(!u.field.shellLayout)return {def};
  u.field.shellLayout(f.element,{inlineLabel:{controlMinPx:48,singleRow:true},track:{basisPx:58,atOrAbovePx:670,expanded:{basisPx:48}}});
  u.panel.bodyRowFlow(panel.body,{gapPx:5,atOrAbovePx:560,expandedGapPx:8});
  u.layout.fieldGrid(g,{minCellPx:88,wide:{atOrAbovePx:850,columns:'four-or-five'}});
  const on=read();
  u.field.shellLayout(f.element,null);u.panel.bodyRowFlow(panel.body,null);u.layout.fieldGrid(g,null);
  return {def,on,reset:read()};
 }finally{scope.dispose();host.remove();}
}
async function matched(cdp,mode){
 const {root}=await cdp.send('DOM.getDocument',{depth:0});
 const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:PROBE});assert.ok(nodeId);
 const {matchedCSSRules}=await cdp.send('CSS.getMatchedStylesForNode',{nodeId});
 return [...new Set((matchedCSSRules||[]).flatMap(({rule})=>{
  const sel=rule.selectorList.text,core=/data-dkds-(?:field-shell-layout|panel-body-row-flow|layout-field-grid)/.test(sel),
   legacy=/data-dkts-legacy-(?:field-shell|panel-row-flow|endurance-grid)/.test(sel);
  if(mode==='core'?!core:mode==='fallback'?!legacy:core||legacy)return [];
  return (rule.containerQueries||[]).map(q=>String(q.text).match(/(?:max|min)-width:\s*(560|670|850|940)px/)?.[1]).filter(Boolean);
 }))].sort();
}
const range=edge=>[
 {e:edge-.25,a:edge+70,named:false},{e:edge,a:edge-70,named:false},{e:edge+.25,a:edge-70,named:false},
 {e:edge-.25,a:edge+.25,named:true},{e:edge+.25,a:edge-.25,named:true}
];
async function verify(browser,host,view,mode,output){
 const {width,height,touch}=view,ctx=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,
  locale:'zh-CN',colorScheme:'light',serviceWorkers:'block',acceptDownloads:false,deviceScaleFactor:1});
 const blocked=[],errors=[];
 try{
  const page=await ctx.newPage();page.setDefaultTimeout(16000);page.on('pageerror',e=>errors.push(String(e)));
  await page.clock.setFixedTime(new Date('2026-12-14T04:00:00.000Z'));
  await isolate(ctx,path.resolve(host),blocked);
  await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''));
  await page.locator(ROOT+' [data-dkts-template-tree]').first().waitFor({state:'attached'});
  const cdp=await ctx.newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
  const persisted=()=>page.evaluate(PLUGIN=>{
   const data=window.DKDSPlugins.project.serialize({})[PLUGIN]?.settings;
   const p=data?.pages.find(x=>x.id===data.activeId);
   if(!p)throw Error('No active synthetic page');
   return {kind:p.kind,settings:p.dc||p.timing,terminals:p.terminals};
  },PLUGIN);
  const collapseDrawer=async()=>{
   if(!touch)return;
   const close=page.locator(ROOT+' [data-action-id="close-project-drawer"]:visible').first();
   if(await close.isVisible())await close.evaluate(el=>el.click());
   await settle(page);await page.waitForTimeout(250);
  };
  const open=async kind=>{await openTest(page,kind);await collapseDrawer();};
  const shots=async(name,selector)=>{
   if(!output)return;
   const node=page.locator(ROOT+' '+selector).filter({visible:true}).first();
   await node.screenshot({path:path.join(output,width+'-'+name+'.png'),caret:'hide',animations:'disabled'});
  };
  const cases={};
  async function check(name,configKey){
   const config=CASES[configKey];
   await page.waitForFunction(({ROOT,config})=>Array.from(document.querySelector(ROOT).querySelectorAll(config.selector)).some(n=>n.getClientRects().length),{ROOT,config});
   await settle(page);
   const beforeScience=await persisted(),probe=await page.evaluate(mountProbe,{ROOT,config});
   assert.ok(probe.markers.every(([core,old])=>!!core===(mode==='core')&&!!old===(mode==='fallback')),name+' wrong style owner: '+JSON.stringify(probe));
   if(mode!=='original')assert.ok(probe.names.includes(config.alias),'missing alias on same original container');
   const results=[];
   try{
    for(const edge of config.edges)for(const variant of range(edge)){
     const actual=await page.evaluate(params=>window.unit17Probe.read(params),variant);
     assert.deepEqual(actual.allocated,[[variant.e,variant.e+7.75],[variant.a,variant.a+7.75]]);
     assert.ok(actual.unchanged&&actual.focus,name+' geometry must not change parameters, options or focus');
     const hit=await matched(cdp,mode);
     const queryWidth=variant.named?variant.a:variant.e;
     if(configKey==='reference'){
      assert.ok(actual.fields.every(f=>f.field.style['grid-template-columns'].split(' ').length===2),'retain two real reference tracks, not a new <=560 stack');
      if(mode!=='original')assert.deepEqual(hit,mode==='core'?[]:[560,940].filter(x=>queryWidth<=x).map(String));
     }else if(mode!=='original'){
      const expected=queryWidth>=edge&&configKey!=='pulseSegment'&&(configKey!=='shortGrid'&&configKey!=='endurance'||actual.children>=4)?[String(edge)]:[];
      assert.deepEqual(hit,expected,`${name} ${JSON.stringify(variant)} native rule not equivalent`);
     }
     results.push({edge,variant,actual});
    }
   }finally{await page.evaluate(()=>window.unit17Probe?.close());}
   assert.deepEqual(await persisted(),beforeScience,'width changes must not modify the serialized test');
   cases[name]={results,science:beforeScience};
  }
  await open('dc');await shots('dc-reference','.dkts-dc-reference');
  await check('dc-reference','reference');
  // The real range select belongs to the Point By Point preset, not Optimized.
  await page.locator(ROOT+' select[data-dkts-dc-field="preset"]').evaluate(el=>{
   el.value='point-by-point';el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.locator(ROOT+' select[data-dkts-dc-field="range"]').first().waitFor({state:'visible'});
  await shots('dc-segment',CASES.segment.selector);
  await check('dc-segment','segment');
  await open('pulse');
  await check('pulse-reference','reference');await check('pulse-segment','pulseSegment');
  // Change only the isolated in-memory fixture. Select the genuine SMU pulse editor; never Run or connect.
  await page.evaluate(({PLUGIN,ROOT})=>{
   const m=window.DKDSPluginModules.require(PLUGIN,'model');
   const s=m.setIvType(m.add(m.initial(),'pulse'),'pulse-smu'),p=s.pages.find(x=>x.id===s.activeId);
   p.timing.smu.drainLimitA='0.0012345678901234567';
   window.DKDSPlugins.project.restore({[PLUGIN]:{settings:m.validate(s)}});
   document.querySelector(ROOT+' [data-dkts-page-select="'+s.activeId+'"] [data-dkts-page-item]')?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  },{PLUGIN,ROOT});
  await collapseDrawer();
  await page.locator(ROOT+' .dkts-smu-pulse-options .dkts-timing-panel').waitFor({state:'visible'});
  await shots('smu-limits-timing','.dkts-smu-pulse-options');
  assert.equal((await persisted()).settings.smu.drainLimitA,'0.0012345678901234567');
  await check('smu-timing','timing');await check('smu-limits','limits');
  await open('endurance');
  await shots('endurance','.dkts-endurance-pair');
  await check('endurance-resistance','endurance');await check('endurance-short','shortGrid');
  const readout=page.locator(ROOT+' select[data-dkts-parameter-path="endurance.readType"]');
  const orig=await readout.inputValue();
  const change=value=>readout.evaluate((s,v)=>{s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));},value);
  for(const [name,value] of [['endurance-polarization','pund'],['endurance-restored',orig]]){
   await change(value);await settle(page);
   assert.equal((await persisted()).settings.endurance.readType,value);
   await check(name,'endurance');
  }
  const sdk=await page.evaluate(sdkDefaults);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {cases,sdk};
 }catch(e){e.message+=` (${mode} ${width}px)`;throw e;}finally{await ctx.close();}
}
async function main([before,after,mode,out]){
 if(!before||!after||!['core','fallback'].includes(mode))throw Error('Usage: BEFORE_HOST AFTER_HOST core|fallback [SCREENSHOT_DIR]');
 const paths=out?['before','after'].map(s=>path.resolve(out,s)):[undefined,undefined];
 for(const p of paths)if(p)fs.mkdirSync(p,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking','--disable-sync']});
 const reports=[];
 try{
  for(const view of VIEWS){
   if(process.env.DKTS_FLOW_VIEW&&view.width!==Number(process.env.DKTS_FLOW_VIEW))continue;
   const base=await verify(browser,before,view,'original',paths[0]);
   const next=await verify(browser,after,view,mode,paths[1]);
   for(const [name,n] of Object.entries(next.cases)){
    const b=base.cases[name];
    assert.deepEqual(n.science,b.science,view.width+' '+name+' science');
    assert.equal(n.results.length,b.results.length);
    for(let i=0;i<n.results.length;i++){
     const a=n.results[i],prior=b.results[i];const id=[view.width,name,JSON.stringify(a.variant)].join(' ');
     assert.deepEqual({...a.actual,fields:undefined},{...prior.actual,fields:undefined},id+' group');
     assert.equal(a.actual.fields.length,prior.actual.fields.length,id+' Field count');
     for(let j=0;j<a.actual.fields.length;j++)assert.deepEqual(a.actual.fields[j],prior.actual.fields[j],id+' Field '+j);
    }
   }
   assert.deepEqual(next.sdk.def,base.sdk.def,'non-plugin default Field and Panel unchanged');
   if(mode==='core'){
    assert.deepEqual(next.sdk.reset,next.sdk.def,'clears only this capability; keeps unrelated Core slots and real field values');
    assert.deepEqual(next.sdk.on.field.slice(2,7),['column','1 1 48px','4px','0px','center']);
    assert.deepEqual(next.sdk.on.panel.slice(0,4),['flex','nowrap','8px','center']);
   }else assert.deepEqual(next.sdk,base.sdk,'old host never gained Core markers');
   const rows=Object.values(next.cases).flatMap(x=>x.results);
   reports.push({viewport:view.width,mode,states:rows.length,fieldObservations:rows.reduce((sum,x)=>sum+x.actual.fields.length,0),
    modes:Object.fromEntries(Object.entries(next.cases).map(([k,v])=>[k,{states:v.results.length,
     sizes:[...new Set(v.results.map(r=>r.actual.children))],editor:v.results[0].actual.editorClass,
     atEdge:v.results.filter(r=>r.variant.e===r.edge&&!r.variant.named).map(r=>({edge:r.edge,
      flow:[r.actual.subject.style.display,r.actual.subject.style['flex-wrap'],r.actual.subject.style['column-gap']],
      fields:r.actual.fields.map(f=>[f.type,f.field.style['flex-basis'],f.field.style['min-width'],f.field.style['column-gap']])}))}]))});
   console.log(JSON.stringify(reports.at(-1)));
  }
 }finally{await browser.close();}
}
main(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});

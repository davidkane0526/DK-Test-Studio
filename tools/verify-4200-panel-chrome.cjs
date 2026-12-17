'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),{isolate,openTest}=require('./verify-4200-layout.cjs');
const ROOT='#dktsKeithley4200Page',PLUGIN='com.dkts.keithley-4200';
const selectors={
 history:'.dkts-history-panel',sweep:'.dkts-sweep-axis',input:'.dkts-input-settings',fixed:'.dkts-fixed-bias-panel',
 terminal:'.dkts-terminal-settings',legacyOptions:'.dkts-sweep-options>[data-dkds-unit-template="panel-v2"]',
 target:'.dkts-target-panel',strategy:'.dkts-strategy-panel',dcInput:'.dkts-dc-input-panel',
 dcBottom:'.dkts-dc-bottom>[data-dkds-unit-template="panel-v2"]',time:'.dkts-time-panel,.dkts-time-workspace>.dkts-plan-plot-card',
 bias:'.dkts-bias-step-layout>[data-dkds-unit-template="panel-v2"]',pmu:'.dkts-pulse-channel-panel',
 heading:'[data-dkts-workspace-heading]'
};
const settle=p=>p.evaluate(async()=>{await document.fonts.ready;for(let n=0;n<3;n++)await new Promise(r=>requestAnimationFrame(r));});
function read({ROOT,selectors,PLUGIN}){
 const root=document.querySelector(ROOT),nodes=[...new Set(Object.values(selectors).flatMap(s=>[...root.querySelectorAll(s)]))];
 const props=['display','min-height','height','min-block-size','padding','row-gap','column-gap','flex-wrap',
  'position','z-index','overflow-x','overflow-y','grid-template-columns','grid-template-rows','align-items','justify-content',
  'margin-inline-start','padding-block-start','padding-inline-start','color','background-color'];
 const box=n=>{
  if(!n)return null;const c=getComputedStyle(n),r=n.getBoundingClientRect();
  return {box:[r.x,r.y,r.width,r.height].map(x=>Math.round(x*64)/64),style:Object.fromEntries(props.map(k=>[k,c.getPropertyValue(k)])),
   scroll:[n.clientWidth,n.clientHeight,n.scrollWidth,n.scrollHeight,n.scrollTop,n.scrollLeft]};
 };
 function sig(n){
  const label=n.labels?.[0]?.textContent||n.getAttribute('aria-label')||n.textContent||'';
  return [n.tagName,n.getAttribute('role'),n.getAttribute('data-action-id'),n.value??null,!!n.disabled,!!n.readOnly,
   n.getAttribute('aria-selected'),n.getAttribute('aria-pressed'),label.trim().slice(0,160),
   [...(n.options||[])].map(o=>[o.value,o.textContent,o.disabled,o.selected]),box(n),n===document.activeElement];
 }
 const rows=[],ownership=[];
 for(const node of nodes){
  const header=node.matches('[data-dkts-workspace-heading]')?node:node.querySelector(':scope>.dkds-surface-header');
  const body=node.querySelector(':scope>[data-dkds-unit-panel-body]');
  const meta=header?.querySelector('[data-dkds-unit-header-meta-placement="inline"]');
  const title=header?.querySelector('.dkds-surface-title'),heading=header?.querySelector('.dkds-surface-heading-stack');
  const id=node.getAttribute('class')||'';
  const core=[header?.getAttribute('data-dkds-panel-header-chrome'),body?.getAttribute('data-dkds-panel-body-box'),meta?.getAttribute('data-dkds-panel-header-meta-gap')].map(x=>x??null);
  const legacy=[header?.getAttribute('data-dkts-legacy-panel-header'),body?.getAttribute('data-dkts-legacy-panel-box'),meta?.getAttribute('data-dkts-legacy-header-meta-gap')].map(x=>x??null);
  if(core.some(Boolean)||legacy.some(Boolean))ownership.push([id,core,legacy]);
  rows.push({id,title:title?.textContent??null,header:box(header),body:box(body),meta:box(meta),metaText:meta?.textContent??null,
   heading:box(heading),buttons:[...(header?.querySelectorAll('button,input,select,[role="button"]')||[])].map(sig),
   fields:[...(body?.querySelectorAll('input,select,textarea')||[])].map(sig)});
 }
 const state=window.DKDSPlugins.project.serialize({})[PLUGIN]?.settings;
 const active=state?.pages.find(p=>p.id===state.activeId);
 const sp=active?{kind:active.kind,sweep:active.sweep,timing:active.timing,dc:active.dc,terminals:active.terminals}:null;
 return {rows,ownership,science:sp};
}
async function mountFixture(page,kind,{pmu=false,smu=false}={}){
 await page.evaluate(({ROOT,PLUGIN,kind,pmu,smu})=>{
  const m=window.DKDSPluginModules.require(PLUGIN,'model');let s=m.add(m.initial(),kind);
  if(pmu)s=m.edit(s,'D',{resource:'PMU1-1'});
  if(smu)s=m.setIvType(s,'pulse-smu');
  window.DKDSPlugins.project.restore({[PLUGIN]:{settings:m.validate(s)}});
  document.querySelector(ROOT+' [data-dkts-page-select="'+s.activeId+'"] [data-dkts-page-item]')?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
 },{ROOT,PLUGIN,kind,pmu,smu});
 await settle(page);
}
function ordinaryPanel(){
 const root=document.createElement('div');root.style.cssText='position:fixed;width:330px;visibility:hidden';
 document.body.appendChild(root);const scope=window.DKDSUI.createScope('offline-ordinary-panel-fixture',{root}),u=scope.unitTemplates;
 const panel=u.panel.create(root,{title:'Standard',meta:'Metadata',sizing:'fill',actionHost:true});
 const [h,b,m]=[panel.header.element,panel.body,panel.header.meta];const style=(el,ks)=>ks.map(k=>getComputedStyle(el).getPropertyValue(k));
 const now=()=>({h:style(h,['padding','min-height','height','flex-wrap','gap']),b:style(b,['padding','display','overflow','position','gap']),
  meta:style(m,['margin-inline-start']),labels:[panel.header.title.textContent,m.textContent]});
 try{
  const def=now();
  if(!u.header.panelChrome)return {def};
  u.header.panelChrome(panel.header,{minHeightPx:34,height:'auto',paddingPx:[2,9],gapPx:5,wrap:'always',inlineMetaGapPx:6});
  u.panel.bodyBox(b,{paddingPx:[8,10],grid:2,gapPx:[8,12],scroll:'local'});
  const after=now();u.header.panelChrome(panel.header,null);u.panel.bodyBox(b,null);return {def,after,reset:now()};
 }finally{scope.dispose();root.remove();}
}
async function capture(browser,host,device,mode,output){
 const {width,height,touch,language='zh-CN'}=device,ctx=await browser.newContext({viewport:{width,height},locale:language,
  isMobile:touch,hasTouch:touch,deviceScaleFactor:1,colorScheme:'light',serviceWorkers:'block',acceptDownloads:false});
 const blocked=[],errors=[],captures={},facts={};
 try{
  const p=await ctx.newPage();p.setDefaultTimeout(16000);p.on('pageerror',e=>errors.push(e.message));
  await ctx.addInitScript(lang=>localStorage.setItem('dkds.language',lang),language);
  await p.clock.setFixedTime(new Date('2026-12-14T04:00:00.000Z'));
  await isolate(ctx,path.resolve(host),blocked);await p.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''));
  await p.locator(ROOT+' [data-dkts-template-tree]').first().waitFor({state:'attached'});await settle(p);
  const snapshot=()=>p.evaluate(read,{ROOT,selectors,PLUGIN});
  const take=async(name,wantOwned=true)=>{
   await settle(p);const {ownership,...scene}=await snapshot();
   if(mode==='original')assert.deepEqual(ownership,[],name);
   else if(wantOwned){
    assert.ok(ownership.length,name+' was not rendered');
    assert.ok(ownership.every(([,core,legacy])=>mode==='core'?core.some(Boolean)&&!legacy.some(Boolean):legacy.some(Boolean)&&!core.some(Boolean)),name+' has wrong owner');
   }
   captures[name]=scene;
  };
  const shot=async(name,selector)=>{
   if(output)await p.locator(ROOT+' '+selector).filter({visible:true}).first().screenshot({path:path.join(output,width+'-'+name+'.png'),animations:'disabled',caret:'hide'});
  };
  const closeDrawer=async()=>{
   if(touch){
    const button=p.locator(ROOT+' [data-action-id="close-project-drawer"]:visible').first();
    if(await button.isVisible())await button.evaluate(n=>n.click());await p.waitForTimeout(250);
   }
   await settle(p);
  };
  const open=async kind=>{await openTest(p,kind);await closeDrawer();};
  const tab=async i=>{await p.locator(ROOT+' .dkts-fspro-tablist [role=tab]').nth(i).evaluate(e=>e.click());await settle(p);};
  const sdk=await p.evaluate(ordinaryPanel);
  await take('home');

  if(width===1591||width===390){
   // Disposable imported data with explicit fixture IDs, no instrument, no native acquisition writer.
   await p.evaluate(async(PLUGIN)=>{
    const D=window.DKDSData,K=window.DKDSKernel;
    for(let n=0;n<22;n++){
     const id='table:chromium-panel-fixture:'+n,group='Synthetic history '+(n%2?'Group A':'Group B'),N=n%3?64:14;
     const source={path:'fixtures/'+id+'.csv',name:'Synthetic-'+n+'.csv'};
     const item=D.createTable({id,name:'Fixture '+n,source,semanticType:'science.transport.iv',
      metadata:{importedSource:true,seriesPath:id,dataAssignments:[PLUGIN],synthetic:true,dktsScope:{pageName:group,runId:'fixture-'+n,
       timestamp:new Date(Date.UTC(2026,11,14,3,n)).toISOString(),runState:'completed'}},columns:[
      {id:'Vd',name:'Vd',role:'x',unit:'V',dtype:'float64',values:Array.from({length:N},(_,i)=>i/100)},
      {id:'Id',name:'Id',role:'y',unit:'A',dtype:'float64',values:Array.from({length:N},(_,i)=>i*(n+1)*1e-10)}]});
     await K.call('data.artifacts.upsert',{artifact:item,label:'Synthetic Panel UI fixture'});
    }
   },PLUGIN);
   await p.waitForFunction(ROOT=>document.querySelectorAll(ROOT+' [data-dkts-history-id]').length===22,ROOT);
   await take('history-populated');
   const body=p.locator(ROOT+' .dkts-history-panel>[data-dkds-unit-panel-body]');
   const scroll=()=>body.evaluate(el=>[el.scrollTop,el.clientHeight,el.scrollHeight]);
   assert.ok((await scroll())[2]>(await scroll())[1],'the real populated history must overflow its local body');
   const row=p.locator(ROOT+' [data-dkts-history-id]').first();
   await row.evaluate(el=>el.click());await settle(p);
   await p.waitForFunction(ROOT=>document.querySelector(ROOT+' [data-action-id="dkts-history-clear"]'),ROOT);
   await take('history-selected');await shot('history','.dkts-history-panel');
   await body.evaluate(el=>{el.scrollTop=68;});const prev=await scroll();assert.equal(prev[0],68);
   const filter=()=>p.locator(ROOT+' [data-action-id="dkts-history-column-rows"]').first();
   await filter().evaluate(el=>el.click());await settle(p);
   await p.getByRole('menuitem',{name:/50.*行|50.*rows/i}).first().evaluate(el=>el.click());await settle(p);
   const count=await p.locator(ROOT+' [data-dkts-history-id]').count();
   assert.equal(count,14,'the published fixture has 14 data sources with at least 50 rows');
   const after=await scroll();
   assert.equal(after[0],prev[0],'rebuilding the filtered body restores a real previous scroll position');
   facts.history={prev,after,count,selected:captures['history-selected'].rows.find(r=>r.id.includes('dkts-history-panel'))?.metaText};
   await take('history-filtered');
   await p.locator(ROOT+' [data-action-id="dkts-history-clear"]').evaluate(el=>el.click());await settle(p);
   assert.equal(await p.locator(ROOT+' [data-action-id="dkts-history-clear"]').count(),0);
   await take('history-cleared');
  }

  await open('cv');await take('cv-sweep');await shot('cv-input','.dkts-input-settings');
  if(width===1591){
   // Hold the same actual editor element at one width while changing the viewport.
   const editor=p.locator(ROOT+' [data-dkts-editor]');
   const old=await editor.evaluate(el=>{const old=el.style.cssText;el.style.width='410px';el.style.minWidth='410px';el.style.maxWidth='410px';return old;});
   const results=[];
   for(const vw of [619,620,621]){
    await p.setViewportSize({width:vw,height});await settle(p);
    const row=await p.locator(ROOT+' .dkts-sweep-axis>.dkds-surface-header').first().evaluate(el=>{
     const s=getComputedStyle(el),r=el.closest('[data-dkts-editor]').getBoundingClientRect();return [innerWidth,r.width,s.flexWrap,s.gap];
    });
    assert.deepEqual(row,[vw,410,vw<=620?'wrap':'nowrap','8px']);results.push(row);
   }
   facts.viewportWrap=results;
   await p.setViewportSize({width,height});await editor.evaluate((el,s)=>el.style.cssText=s,old);await settle(p);
  }
  assert.equal(captures['cv-sweep'].rows.find(r=>r.title?.startsWith('Xsweep')).header.style['flex-wrap'],width<=620?'wrap':'nowrap');
  await tab(1);await take('cv-target');await tab(2);await take('cv-strategy');
  await mountFixture(p,'iv');await closeDrawer();await take('legacy-iv-sweep');
  const toggle=p.locator(ROOT+' [data-dkts-sweep-panel="P"] input[type=checkbox]');
  await toggle.evaluate(el=>el.click());await settle(p);
  assert.equal(await p.locator(ROOT+' [data-dkts-sweep-panel="P"][data-dkts-psweep-off]').count(),0);await take('legacy-psweep-on');
  await toggle.evaluate(el=>el.click());await settle(p);
  assert.equal(await p.locator(ROOT+' [data-dkts-sweep-panel="P"][data-dkts-psweep-off]').count(),1);await take('legacy-psweep-off');

  await open('dc');await take('dc-sweep');await shot('dc-sweep','.dkts-dc-bottom');
  await tab(1);await take('dc-target');await shot('dc-plot-settings','.dkts-dc-plot');
  await mountFixture(p,'pulse',{pmu:true});await closeDrawer();await take('pulse-pmu');
  await mountFixture(p,'pulse',{smu:true});await closeDrawer();await take('pulse-smu');
  assert.ok(captures['pulse-smu'].rows.some(r=>r.id.includes('dkts-dc-limits')&&r.body.style.display==='flex'));
  await open('time');await take('time-smu');await shot('timeline-panel','.dkts-time-inputs');
  const timed=p.locator(ROOT+' [data-dkts-time-editor]');
  const original=await timed.evaluate(el=>el.style.cssText),widths=[];
  for(const content of [599.75,600,600.25]){
   const row=await timed.evaluate((el,w)=>{
    Object.assign(el.style,{boxSizing:'border-box',minWidth:'0',maxWidth:'none',width:(w+7.75)+'px',paddingLeft:'3.25px',paddingRight:'2.5px',
     borderLeft:'1px solid transparent',borderRight:'1px solid transparent',flex:'none'});
    const b=el.querySelector('.dkts-time-settings>[data-dkds-unit-panel-body]'),r=el.getBoundingClientRect();
    return [r.width,r.width-7.75,getComputedStyle(b).display];
   },content);
   assert.deepEqual(row,[content+7.75,content,content<600?'grid':'flex']);widths.push(row);
  }
  await timed.evaluate((el,s)=>el.style.cssText=s,original);facts.timeContentBox=widths;
  const modeField=p.locator(ROOT+' select[data-dkts-dc-field="time-mode"]');
  await modeField.evaluate(el=>{el.value='pmu-segmented';el.dispatchEvent(new Event('change',{bubbles:true}));});await settle(p);
  await take('time-pmu-bias');
  const switcher=p.locator(ROOT+' .dkts-bias-step-layout [data-action-id="dkts-arb-segment-view-1"]').first();
  await switcher.evaluate(el=>el.click());await settle(p);await take('time-pmu-detail');
  await open('arb');await take('arb');await shot('arb-timing','.dkts-bias-step-layout>.dkts-timing-panel');
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {captures,facts,sdk};
 }catch(e){e.message+=` (${mode} ${width}px)`;throw e;}finally{await ctx.close();}
}

async function main([old,next,mode,out]){
 if(!old||!next||!['core','fallback'].includes(mode))throw Error('Usage: BEFORE_HOST AFTER_HOST core|fallback [SCREENSHOT_DIR]');
 const folders=out?['old','new'].map(side=>path.resolve(out,side)):[undefined,undefined];
 for(const dir of folders)if(dir)fs.mkdirSync(dir,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking','--disable-sync']});
 try{
  for(const view of [{width:1591,height:900,touch:false},{width:621,height:900,touch:false,language:'en'},{width:620,height:900,touch:false},{width:390,height:844,touch:true}]){
   if(process.env.DKTS_PANEL_VIEW&&view.width!==Number(process.env.DKTS_PANEL_VIEW))continue;
   const a=await capture(browser,old,view,'original',folders[0]),b=await capture(browser,next,view,mode,folders[1]);
   assert.deepEqual(Object.keys(b.captures),Object.keys(a.captures));
   for(const [name,capture] of Object.entries(b.captures)){
    const reference=a.captures[name];
    assert.deepEqual(capture.science,reference.science,`${view.width} ${name} model`);
    assert.equal(capture.rows.length,reference.rows.length,`${view.width} ${name} panel count`);
    for(const [i,r] of capture.rows.entries())assert.deepEqual(r,reference.rows[i],`${view.width} ${name} ${r.id}`);
   }
   assert.deepEqual(b.facts,a.facts,'actual wrap, scroll and filter output');
   assert.deepEqual(b.sdk.def,a.sdk.def,'ordinary non-opt-in SDK appearance unchanged');
   if(mode==='core'){
    assert.deepEqual(b.sdk.reset,b.sdk.def,'clears only owned slots');
    assert.deepEqual(b.sdk.after.h.slice(-2),['wrap','5px']);
    assert.deepEqual(b.sdk.after.b,['8px 10px','grid','auto','relative','8px 12px']);
    assert.deepEqual(b.sdk.after.meta,['6px']);
   }else assert.deepEqual(b.sdk,a.sdk);
   console.log(JSON.stringify({viewport:view.width,language:view.language||'zh-CN',mode,scenes:Object.keys(b.captures).length,
    partObservations:Object.values(b.captures).reduce((n,c)=>n+c.rows.length,0),...b.facts}));
  }
 }finally{await browser.close();}
}
main(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});

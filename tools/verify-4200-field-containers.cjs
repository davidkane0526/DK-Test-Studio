'use strict';
// Compare the real staged workbench in two independent browser contexts. No
// instrument, local listener, user profile or external fetch. The fixture
// resizes a real container, not a window proxy or replacement editor.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright'),{isolate,openTest}=require('./verify-4200-layout.cjs');
const ROOT='#dktsKeithley4200Page',PLUGIN='com.dkts.keithley-4200',PROBE='[data-unit16-probe]';
const settle=page=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
const WINDOW_CASES=[{width:1591,height:900,touch:false},{width:390,height:844,touch:true}];
function fixture({kind,ROOT}){
 const root=document.querySelector(ROOT);
 const band=kind==='accessory'?root.querySelector('.dkts-dc-terminal'):root.querySelector('.dkts-bias-step-table [data-dkts-bias-row]');
 if(!band)throw Error('No real production row: '+kind);
 const getNamed=(part,name)=>{for(let el=part?.parentElement;el;el=el.parentElement)if(getComputedStyle(el).containerName.split(' ').includes(name))return el;};
 const table=kind==='bias'?getNamed(band,'dkts-pmu-bias'):null;
 const editor=getNamed(band,'dkts-dc-page');
 if(!editor||kind==='bias'&&!table)throw Error('Original named ancestor missing');
 const accessory=band.querySelector('.dkts-dc-terminal-id>.dkds-field'),control=kind==='accessory'?accessory:band.querySelector('.dkds-field-control');
 if(!control)throw Error('No reachable actual Field/Control');
 const parent=band.parentElement,after=band.nextSibling;
 const original=[editor,table].filter(Boolean).map(el=>[el,el.style.cssText]);
 const anonymous=document.createElement('div');
 anonymous.style.containerType='inline-size';parent.insertBefore(anonymous,band);anonymous.append(band);
 // Avoid invoking the existing touch numeric keypad as a side effect of the
 // focus probe; use a visible field select (or real row action) in the same row.
 const focus=['select:not(:disabled)','button:not(:disabled)','input:not(:disabled):not([data-dkds-numeric])']
  .flatMap(selector=>[...band.querySelectorAll(selector)])
  .find(node=>node.getClientRects().length&&getComputedStyle(node).visibility==='visible');
 if(!focus)throw Error('No actual input to focus');
 focus.focus({preventScroll:true});
 control.setAttribute('data-unit16-probe','');
 const fitted=accessory||band;
 const initial={
  core:fitted.getAttribute('data-dkds-field-container-fit'),
  legacy:fitted.getAttribute('data-dkts-legacy-field-container-fit'),
  editor:getComputedStyle(editor).containerName.split(' '),
  table:table?getComputedStyle(table).containerName.split(' '):[],
  controls:band.querySelectorAll('.dkds-field-control').length
 };
 const contentWidth=node=>{
  const style=getComputedStyle(node);
  return node.getBoundingClientRect().width-['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth'].map(k=>parseFloat(style[k])).reduce((sum,x)=>sum+x,0);
 };
 const size=(el,width)=>Object.assign(el.style,{boxSizing:'border-box',minWidth:'0',maxWidth:'none',width:(width+7.75)+'px',flex:'none',
  paddingLeft:'3.25px',paddingRight:'2.5px',borderLeft:'1px solid transparent',borderRight:'1px solid transparent'});
 const props=['inline-size','min-inline-size','max-inline-size','width','min-width','max-width','flex-basis',
  'flex-grow','flex-shrink','margin-block-start','grid-column','grid-row','position','padding-inline-start','padding-inline-end'];
 const rect=node=>{const r=node.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(x=>Math.round(x*64)/64);};
 const values=()=>[...band.querySelectorAll('.dkds-field-control')].map(el=>{
  const label=el.closest('.dkds-field')?.querySelector('label'),style=getComputedStyle(el);
  return {tag:el.tagName,disabled:!!el.disabled,readOnly:!!el.readOnly,value:el.value??el.textContent,
   aria:el.getAttribute('aria-label'),label:label?.textContent||'',hasAssociation:!!label&&(label.htmlFor===el.id||el.getAttribute('aria-labelledby')===label.id),
   choices:[...(el.options||[])].map(x=>[x.value,x.textContent,x.disabled,x.selected]),box:rect(el),style:props.map(k=>style.getPropertyValue(k))};
 });
 const payload=()=>[...band.querySelectorAll('.dkds-field-control')].map(x=>[x.value??x.textContent,x.disabled,x.readOnly]);
 const savedPayload=JSON.stringify(payload());
 window.__dktsFieldContainers={
  read({e,t,a,named}){
   size(editor,e);
   if(table)size(table,t);
   size(anonymous,a);
   anonymous.style.containerName=named?(table?'dkts-pmu-bias dkds-field-fit-table':'dkts-dc-page dkds-field-fit-editor'):'none';
   const css=getComputedStyle(fitted);
   return {width:[contentWidth(editor),table?contentWidth(table):null,contentWidth(anonymous)],
    borderBox:[editor.getBoundingClientRect().width,table?.getBoundingClientRect().width??null,anonymous.getBoundingClientRect().width],
    box:rect(fitted),style:props.map(k=>css.getPropertyValue(k)),controls:values(),focus:document.activeElement===focus,
    valuesUnchanged:JSON.stringify(payload())===savedPayload};
  },
  close(){
   control.removeAttribute('data-unit16-probe');parent.insertBefore(band,after);anonymous.remove();
   for(const [el,css] of original)el.style.cssText=css;
   delete window.__dktsFieldContainers;
  }
 };
 return initial;
}
async function hitConditions(client){
 const {root}=await client.send('DOM.getDocument',{depth:0});
 const {nodeId}=await client.send('DOM.querySelector',{nodeId:root.nodeId,selector:PROBE});
 assert.ok(nodeId,'CDP must identify the exact measured production control');
 const {matchedCSSRules}=await client.send('CSS.getMatchedStylesForNode',{nodeId});
 return [...new Set((matchedCSSRules||[]).flatMap(({rule})=>{
  const selector=rule.selectorList.text,source=selector.includes('data-dkds-field-container-fit')?'core':
   selector.includes('data-dkts-legacy-field-container-fit')?'fallback':
   (selector.includes('dkts-native-field')||selector.includes('data-dkts-bias-row'))?'original':'other';
  if(source==='other')return [];
  return (rule.containerQueries||[]).map(q=>{
   const tag=String(q.text).match(/(max|min)-width:\s*(330|440|600)px/);
   return tag?[source,tag[1]+tag[2]].join(':'):null;
  }).filter(Boolean);
 }))].sort();
}
function scenarios(kind){
 const out=[];
 if(kind==='accessory'){
  for(const e of [439.5,439.75,440,440.25,440.5])out.push({e,t:null,a:e<=440?480:399,named:false});
  out.push({e:440.25,t:null,a:439.75,named:true},{e:439.75,t:null,a:440.25,named:true});
 }else{
  for(const e of [599.75,600,600.25])for(const t of [329.75,330,330.25])out.push({e,t,a:t<=330?360:300,named:false});
  out.push({e:600,t:329.75,a:330.25,named:true},{e:599.75,t:330.25,a:329.75,named:true});
 }
 return out;
}
async function runView(browser,host,device,mode,output){
 const ctx=await browser.newContext({viewport:{width:device.width,height:device.height},hasTouch:device.touch,isMobile:device.touch,deviceScaleFactor:1,
  locale:'zh-CN',colorScheme:'light',serviceWorkers:'block',acceptDownloads:false});
 const errors=[],blocked=[];
 try{
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(String(e)));page.setDefaultTimeout(10000);
  await page.clock.setFixedTime(new Date('2026-12-14T04:00:00.000Z'));
  await isolate(ctx,path.resolve(host),blocked);
  await page.goto('http://127.0.0.1:4200/src/index.html'+(device.touch?'?reactNative=1':''));
  await page.locator(ROOT+' [data-dkts-template-tree]').first().waitFor({state:'attached'});
  const cdp=await ctx.newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
  const check=async(kind,label,selector)=>{
   await page.locator(ROOT+' '+selector).first().waitFor({state:'visible'});await settle(page);
   if(output)await page.locator(ROOT+' '+selector).first().screenshot({path:path.join(output,label+'.png'),animations:'disabled',caret:'hide'});
   const initial=await page.evaluate(fixture,{kind,ROOT}),results=[];
   try{
    assert.equal(initial.core,mode==='core'?(kind==='accessory'?'accessory-440':'table-330 editor-600'):null);
    assert.equal(initial.legacy,mode==='fallback'?kind:null);
    assert.equal(initial.editor.includes('dkds-field-fit-editor'),mode!=='original');
    if(kind==='bias')assert.equal(initial.table.includes('dkds-field-fit-table'),mode!=='original');
    for(const data of scenarios(kind)){
     const actual=await page.evaluate(d=>window.__dktsFieldContainers.read(d),data);
     assert.deepEqual(actual.width,[data.e,data.t,data.a]);
     for(const [j,n] of actual.width.entries())if(n!==null)assert.equal(actual.borderBox[j],n+7.75,'Not a border-box or clientWidth threshold');
     assert.ok(actual.valuesUnchanged,'Raw values changed at '+label+' '+JSON.stringify(data));
     assert.ok(actual.focus,'Existing focus was lost at '+label+' '+JSON.stringify(data));
     const {e,t,a,named}=data,expected=kind==='accessory'?[(named?a:e)<=440?'max440':null]:
      [(named?a:t)<=330?'max330':null,e>=600?'min600':null];
     // CDP reports matched rules after the native container queries were applied.
     const hits=(await hitConditions(cdp)).filter(h=>h.startsWith(mode+':')).map(h=>h.split(':')[1]).sort();
     assert.deepEqual(hits,expected.filter(Boolean).sort(),label+' '+JSON.stringify(data));
     results.push({data,actual,hits});
    }
   }finally{await page.evaluate(()=>window.__dktsFieldContainers?.close());}
   return results;
  };
  await openTest(page,'dc');
  const dc=await check('accessory','dc-terminal','.dkts-dc-terminal');
  await openTest(page,'pulse');
  const pulse=await check('accessory','pulse-terminal','.dkts-dc-terminal');
  await openTest(page,'time');
  const modeField=page.locator(ROOT+' [data-dkts-dc-field="time-mode"]').first();
  await modeField.evaluate(s=>{s.value='pmu-segmented';s.dispatchEvent(new Event('change',{bubbles:true}));});
  const readScience=()=>page.evaluate(id=>{
   const state=window.DKDSPlugins.project.serialize({})[id]?.settings;
   const serial=state?.pages.find(p=>p.id===state.activeId)?.timing;
   if(!serial?.pmu?.biasSteps)throw Error('Missing persisted synthetic PMU bias program');
   return serial;
  },PLUGIN);
  const dataBefore=await readScience();
  const bias=await check('bias','pmu-bias','.dkts-bias-step-table [data-dkts-bias-row]');
  assert.deepEqual(await readScience(),dataBefore,'Geometry must not edit the bias program');
  // The stock detail control deliberately expresses edge times separately
  // from holds. Compare the whole persisted result across versions, rather
  // than expecting the product's explicit edit to be a no-op.
  await page.locator(ROOT+' [data-action-id="dkts-arb-segment-view-1"]').first().evaluate(el=>el.click());
  const dataDetailed=await readScience();
  const details=await check('bias','pmu-bias-details','.dkts-bias-step-table [data-dkts-bias-row]');
  assert.deepEqual(await readScience(),dataDetailed,'Geometry must not edit the detailed program');
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {views:{dc,pulse,bias,details},science:{dataBefore,dataDetailed}};
 }finally{await ctx.close();}
}
async function main([before,after,mode,output]){
 if(!before||!after||!['core','fallback'].includes(mode))throw Error('Usage: BEFORE_HOST AFTER_HOST core|fallback [SCREENSHOTS]');
 const browser=await chromium.launch({executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking']});
 const results=[];
 try{
  for(const [i,viewport] of WINDOW_CASES.entries()){
   const dirs=output?['before','after'].map(k=>path.join(output,k,String(viewport.width))):[undefined,undefined];
   for(const dir of dirs)if(dir)fs.mkdirSync(dir,{recursive:true});
   const a=await runView(browser,before,viewport,'original',dirs[0]),b=await runView(browser,after,viewport,mode,dirs[1]);
   assert.deepEqual(b.science,a.science,'Stage mode, values, and saved edge/hold arrays');
   for(const [name,after] of Object.entries(b.views))assert.deepEqual(after,a.views[name],name+' '+viewport.width+' (layout, access and values)');
   results.push({viewport:viewport.width,mode,cases:Object.fromEntries(Object.entries(b.views).map(([name,rows])=>[name,rows.length])),
    observations:Object.values(b.views).flat().reduce((n,row)=>n+row.actual.controls.length,0)});
  }
  console.log(JSON.stringify(results));
 }finally{await browser.close();}
}
main(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});

'use strict';
// The staged offline 4200 entry, its real editor/port map/pager, and a stock
// SDK Field identity fixture. No listeners, measurements or external network.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{isolate,openTest}=require('./verify-4200-layout.cjs');
const ROOT='#dktsKeithley4200Page',PLUGIN='com.dkts.keithley-4200';
const WIDTH_SLOTS=['inline-size','min-inline-size','max-inline-size'];
const MATRIX={
 preset:['.dkts-dc-preset select','preset'],
 references:['.dkts-dc-reference-fields :is(input,select)','unbounded'],
 terminal:['.dkts-dc-terminal-id select','unbounded'],
 port:['.dkts-port-map-row select','boundedFill'],
 pager:['.dkts-segment-footer select','contentFill'],
 relation:['.dkts-waveform-voltage-link select','fill'],
 formula:['.dkts-waveform-voltage-link input','fill']
};
const settle=async page=>page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
function readControl({selector,ROOT,slots}){
 const root=document.querySelector(ROOT),trace=window.__unitInlineAudit;
 const xywh=n=>{const b=n.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(v=>Math.round(v*64)/64);};
 return [...root.querySelectorAll(selector)].map(control=>{
  const wrap=control.closest('.dkds-field'),label=wrap?.querySelector('label'),style=getComputedStyle(control);
  return {legacy:control.getAttribute('data-dkts-legacy-field-inline-size'),
   ownerSlots:trace.rowsForElement(control).filter(x=>x.owner==='core.unit-template.field-inline').map(x=>x.slot).sort(),
   ui:{tag:control.tagName,label:label?.textContent||'',associated:!!control.id&&label?.htmlFor===control.id,
    ariaLabel:control.getAttribute('aria-label'),value:control.value,disabled:control.disabled,readOnly:control.readOnly,focused:document.activeElement===control,
    choices:[...(control.options||[])].map(x=>[x.value,x.textContent,x.selected,x.disabled]),box:xywh(control),wrapper:wrap?xywh(wrap):null,
    style:[...slots,'width','min-width','max-width','height','min-height','max-height','block-size',
     'field-sizing','writing-mode','direction','box-sizing','grid-row','padding-inline-start','padding-inline-end'].map(k=>[k,style.getPropertyValue(k)])}};
 });
}
function fieldFixture(){
 const root=document.createElement('section');
 root.style.cssText='position:fixed;top:8px;left:8px;width:260px;height:260px;display:block;visibility:hidden;';
 document.body.appendChild(root);
 const scope=window.DKDSUI.createScope('offline-inline-size-fixture',{root}),unit=scope.unitTemplates;
 const out=[];
 const snapshot=f=>{
  const e=f.control,c=getComputedStyle(e),b=e.getBoundingClientRect();
  return {box:[b.width,b.height],value:e.value,disabled:e.disabled,label:f.label?.textContent,associated:f.label?.htmlFor===e.id,
   inlineSize:c.inlineSize,minInlineSize:c.minInlineSize,maxInlineSize:c.maxInlineSize,
   width:c.width,height:c.height,minWidth:c.minWidth,minHeight:c.minHeight,maxWidth:c.maxWidth,maxHeight:c.maxHeight,
   fieldSizing:c.fieldSizing,fieldMode:f.element.dataset.dkdsFieldSize??null,inline:e.style.cssText};
 };
 try{
  for(const [mode,direction] of [['horizontal-tb','ltr'],['horizontal-tb','rtl'],['vertical-rl','ltr'],['vertical-lr','rtl']]){
   root.style.writingMode=mode;root.style.direction=direction;
   for(const content of [false,true]){
    const f=unit.field.create(root,{id:'unit-inline-fixture',label:'Voltage',value:'001.23456789012345',disabled:true,...(content?{widthPolicy:{min:14,max:190}}:{})});
    f.element.style.cssText='display:block;inline-size:170px;block-size:60px';
    f.control.style.setProperty('outline-offset','2px');
    const def=snapshot(f),result={mode,direction,content,def};
    if(unit.field.controlInlineSize){
     unit.field.controlInlineSize(f,{fill:true,minPx:0,maxPx:null});result.fill=snapshot(f);
     unit.field.controlInlineSize(f,{minPx:12,maxPx:210,capAtParent:true});result.bound=snapshot(f);
     f.element.style.inlineSize='90px';result.narrow=snapshot(f);f.element.style.inlineSize='170px';
     unit.field.controlInlineSize(f,null);result.reset=snapshot(f);
    }
    out.push(result);f.element.remove();
   }
  }
  return out;
 }finally{scope.dispose();root.remove();}
}
function inspectFixture(base,next){
 for(const [i,x] of next.entries()){
  const y=base[i],h=x.mode==='horizontal-tb';assert.deepEqual(x.def,y.def,'defaults, including content sizing, match before '+x.mode);
  assert.deepEqual(x.def,x.reset,'reset leaves label, value, default sizing and unrelated outline intact');
  assert.equal(x.fill.minInlineSize,'0px');assert.equal(x.fill.maxInlineSize,'none');assert.equal(x.fill.inlineSize,'170px');
  assert.equal(x.fill.box[h?0:1],170,'inline axis can be physical height');assert.equal(x.fill[h?'minWidth':'minHeight'],'0px');
  assert.equal(x.fill[h?'maxWidth':'maxHeight'],'none');assert.equal(x.bound.minInlineSize,'12px');
  assert.match(x.bound.maxInlineSize,/min\((?:210px, 100%|100%, 210px)\)/);
  assert.ok(x.narrow.box[h?0:1]<=90,'cap follows the available inline track');
  assert.ok(!x.bound.inline.includes(' inline-size:'),'changing to bounds drops the prior fill slot');
  for(const cur of [x.fill,x.bound,x.narrow])for(const k of ['value','disabled','label','associated','fieldSizing','fieldMode'])assert.equal(cur[k],x.def[k],k);
 }
}
async function verify(browser,host,{width,height,touch,output}){
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,locale:'zh-CN',colorScheme:'light',
  serviceWorkers:'block',acceptDownloads:false,deviceScaleFactor:1});
 const blocked=[],errors=[];
 try{
  await isolate(ctx,path.resolve(host),blocked);
  const page=await ctx.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(String(e)));
  await page.clock.setFixedTime(new Date('2026-12-14T04:00:00.000Z'));
  await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''));
  await page.locator(ROOT+' [data-dkts-template-tree]').first().waitFor({state:'attached'});
  await page.evaluate(()=>{window.__unitInlineAudit=window.DKDSUI.beginInlineTrace();});
  await openTest(page,'dc');
  const result={};
  const take=async(kind,key=kind)=>{
   await settle(page);
   const selector=MATRIX[kind][0],rows=await page.evaluate(readControl,{selector,ROOT,slots:WIDTH_SLOTS});
   assert.ok(rows.length,`No actual ${kind} controls at ${width}`);
   result[key]={kind,rows};
  };
  await take('preset');await take('references');await take('terminal');
  if(output&&!touch)await page.locator(ROOT+' .dkts-dc-reference').first().screenshot({path:output+'/dc-reference.png',animations:'disabled',caret:'hide'});
  if(touch){
   await page.locator(ROOT+' [data-action-id=mobile-port-map]').first().evaluate(el=>el.click());
   await page.locator(ROOT+' .dkts-port-map-row select').first().waitFor();
   await take('port');
   if(output)await page.locator(ROOT+' .dkts-dc-port-popover').first().screenshot({path:output+'/mobile-port-map.png',animations:'disabled',caret:'hide'});
   await page.keyboard.press('Escape');
  }
  await openTest(page,'arb');
  await page.evaluate(({PLUGIN,ROOT})=>{
   const m=window.DKDSPluginModules.require(PLUGIN,'model'),s=m.add(m.initial(),'arb'),p=s.pages.find(x=>x.id===s.activeId);
   const arb=p.timing.arb,block=arb?.blocks?.[0];
   if(!block?.segments?.length)throw Error('No existing ARB model template to extend');
   // More than 32 ordinary segments only to reveal the real paging control;
   // this offline workspace is ephemeral and does not execute the plan.
   block.segments=Array.from({length:35},(_,i)=>({startV:'0',stopV:'0',durationUs:'100',
    measure:i===34,measureStartUs:'0',measureStopUs:'100'}));
   window.DKDSPlugins.project.restore({[PLUGIN]:{settings:m.validate(s)}});
   document.querySelector(ROOT+' [data-dkts-page-select="'+s.activeId+'"] [data-dkts-page-item]')?.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  },{PLUGIN,ROOT});
  const pager=page.locator(ROOT+' .dkts-segment-footer select');
  await pager.waitFor();await take('pager');
  await pager.evaluate(x=>{x.value='1';x.dispatchEvent(new Event('change',{bubbles:true}));});
  await take('pager','pagerSecond');
  assert.equal(result.pagerSecond.rows[0].ui.value,'1','the real second page is selected, not a mock');
  await page.locator(ROOT+' [data-action-id=dkts-pmu-port-add]').evaluate(el=>el.click());
  const relation=page.locator(ROOT+' .dkts-waveform-voltage-link select');
  await relation.waitFor();await take('relation');
  await relation.evaluate(x=>{x.value='function';x.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.locator(ROOT+' .dkts-waveform-voltage-link input').waitFor();await take('relation','relationDerived');await take('formula');
  assert.equal(result.relationDerived.rows[0].ui.value,'function');
  assert.equal(result.formula.rows[0].ui.value,'getx()');
  const fixture=await page.evaluate(fieldFixture);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {result,fixture};
 }finally{await ctx.close();}
}
async function main([before,after,mode,output]){
 if(!before||!after||!['core','fallback'].includes(mode))throw Error('Usage: BEFORE_HOST AFTER_HOST core|fallback [SCREENSHOT_DIR]');
 const browser=await chromium.launch({executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--disable-background-networking']});
 const outputDirs=output?['base','new'].map(d=>path.join(output,d)):[undefined,undefined];
 for(const dir of outputDirs)if(dir)fs.mkdirSync(dir,{recursive:true});
 try{
  const reports=[];
  for(const device of [{width:1591,height:900,touch:false},{width:390,height:844,touch:true}]){
   const b=await verify(browser,before,{...device,output:outputDirs[0]}),n=await verify(browser,after,{...device,output:outputDirs[1]});
   assert.deepEqual(Object.keys(n.result),Object.keys(b.result));
   if(mode==='core')inspectFixture(b.fixture,n.fixture);
   else assert.deepEqual(b.fixture,n.fixture,'old hosts created no new opt-in style');
   const result=Object.fromEntries(Object.entries(n.result).map(([name,{kind,rows}])=>{
    const policy=MATRIX[kind][1],slots=policy==='fill'?[...WIDTH_SLOTS]:policy==='preset'?WIDTH_SLOTS.slice(1):
     policy==='contentFill'?WIDTH_SLOTS.filter(slot=>slot!=='min-inline-size'):
     policy==='boundedFill'?WIDTH_SLOTS.slice(0,2):WIDTH_SLOTS.slice(2);
    for(const row of rows){
     assert.equal(row.legacy,mode==='fallback'?(['contentFill','boundedFill'].includes(policy)?'fill':policy):null);
     assert.deepEqual(row.ownerSlots,mode==='core'?slots.sort():[]);
    }
    assert.deepEqual(rows.map(x=>x.ui),b.result[name].rows.map(x=>x.ui),`${device.width} ${name} control sizes, values and accessibility`);
    return [name,rows.length];
   }));
   reports.push({width:device.width,mode,checks:result,writingModes:n.fixture.map(({mode,direction,content})=>[mode,direction,content])});
  }
  console.log(JSON.stringify(reports));
 }finally{await browser.close();}
}
main(process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});

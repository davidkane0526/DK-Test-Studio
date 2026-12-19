'use strict';
// Run against build-same-source-preview.cjs output. Only the fixture setup uses
// offline project commands. Every order edit enters through the real tree/gear.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),{isolate}=require('../tools/verify-4200-layout.cjs');
const pin=require('../tools/dkds-pin.json'),id='com.dkts.keithley-4200';
const root='#dktsKeithley4200Page',dialog='.dkts-routine-settings:visible';
async function run(browser,host,{width,height,touch,theme,reduced},out){
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,
  locale:'zh-CN',colorScheme:theme,reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block',acceptDownloads:false});
 const errors=[],blocked=[],proof=[];let page;
 try{
  await isolate(context,host,blocked);await context.addInitScript(theme=>{
   localStorage.setItem('dkds.language','zh-CN');localStorage.setItem('dkds.appearance.v1',theme);
  },theme);
  page=await context.newPage();page.setDefaultTimeout(4500);page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{timeout:30000});await page.locator(root+' [data-dkts-template-tree]').first().waitFor({state:'attached'});
  const fixture=await page.evaluate(async()=>{
   const ask=(id,args)=>window.DKDSKernel.call(id,args||{},{source:'ai-agent'});
   const list=()=>ask('dkts.device_list');const key=async()=>{const {tabId,revision}=await list();return {tabId,revision};};
   const s=await list(),dev=s.devices[0].id,rid=s.routines[0].id;
   for(const [name,templateId] of [['转移特性 A','transfer'],['保持特性 B','retention']])await ask('dkts.page_create',{...await key(),routineId:rid,name,templateId});
   const second=await ask('dkts.routine_create',{...await key(),deviceId:dev,name:'参照流程',templateId:'time'});
   const other=await ask('dkts.device_create',{...await key(),name:'参照器件',templateId:'transfer'});
   return {dev,rid,second:second.routineId,otherDev:other.deviceId,pages:(await list()).pages.filter(p=>p.routineId===rid).map(p=>p.id)};
  });
  await page.evaluate(()=>{
   const actual=Element.prototype.animate;window.__orderFlip=[];
   Element.prototype.animate=function(frames,opts){
    if(this.matches('[data-dkts-order-id],[data-dkts-order-key]')&&Array.isArray(frames)&&frames[0].transform)
     window.__orderFlip.push({transform:frames[0].transform,duration:opts.duration});
    return actual.call(this,frames,opts);
   };
  });
  const {rid,pages:[A,B,C,D]}=fixture;
  const state=()=>page.evaluate(id=>JSON.parse(JSON.stringify(window.DKDSPlugins.project.serialize()[id].settings)),id);
  const base=await state(),shape=(s,which='pages')=>({...s,[which]:s[which].slice().sort((a,b)=>a.id.localeCompare(b.id))});
  const pageOrder=async()=> (await state()).pages.filter(p=>p.routineId===rid).map(p=>p.id);
  const onTree=()=>page.locator(root+' [data-dkts-routine="'+rid+'"] [data-dkts-page-select]').evaluateAll(els=>els.map(e=>e.dataset.dktsPageSelect));
  const group=page.locator(dialog+' .dkts-routine-sort-list'),item=id=>group.locator('[data-dkts-order-id="'+id+'"]');
  const choice=id=>item(id).locator('[data-dkts-order-check]'),handle=id=>item(id).locator('[data-sort-handle]');
  const draft=()=>group.locator('[data-dkts-order-id]').evaluateAll(els=>els.map(e=>e.dataset.dktsOrderId));
  const tree=(kind,id)=>page.locator(root+' [data-dkts-order-key="'+kind+':'+id+'"]');
  const gear=page.locator(root+' [data-action-id="dkts-routine-menu-'+rid+'"]');
  const open=async()=>{await page.waitForTimeout(465); // existing Core anchor re-open debounce
   if(!await gear.isVisible()){
    const toggle=page.locator(root+' [data-action-id="dkts-project-toggle"]');await toggle.evaluate(e=>e.click());
   }await gear.scrollIntoViewIfNeeded();await gear.click();await group.waitFor();};
  const snap=async(name,loc)=>{if(!out)return;const dest=path.join(out,theme+'-'+width+'-'+name+'.png');
   if(loc)await loc.screenshot({path:dest});else await page.screenshot({path:dest});};
  const touchSession=touch?await context.newCDPSession(page):null;
  const dispatch=(type,p)=>touchSession.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,radiusX:3,radiusY:3,force:1,id:1}]:[]});
  const xy=async(loc,ratio=.5)=>{const b=await loc.boundingBox();assert.ok(b&&b.width>0&&b.height>0,'visible hit region');
   return {x:b.x+b.width/2,y:b.y+b.height*ratio};};
  const drag=async(from,to,after,{count,shot,cancel,foreign=false,previewAt}={})=>{
   await to.scrollIntoViewIfNeeded();const a=await xy(from),b=await xy(to,after?.78:.22),target=previewAt?await xy(previewAt,.7):b;
   if(touch){await dispatch('touchStart',a);await dispatch('touchMove',{x:a.x+9,y:a.y+3});await dispatch('touchMove',target);}
   else{await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(a.x+8,a.y+2,{steps:2});await page.mouse.move(target.x,target.y,{steps:7});}
   await page.locator('.dkds-sort-ghost').waitFor({state:'visible'});await page.waitForTimeout(35);
   const ghost=page.locator('.dkds-sort-ghost'),insertion=page.locator('.dkds-sort-insert');
   if(count)assert.equal(await ghost.locator('b').innerText(),String(count));
   if(foreign)assert.equal(await insertion.isVisible(),false);else await insertion.waitFor({state:'visible'});
   if(shot){
    await snap(shot);
    if(out&&count){
     const colors=await ghost.evaluate(el=>[el,el.querySelector('b')].map(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return {background:s.backgroundColor,color:s.color,opacity:s.opacity,x:r.x,y:r.y,width:r.width,height:r.height};}));
     fs.writeFileSync(path.join(out,theme+'-'+width+'-lift-style.json'),JSON.stringify(colors,null,2));
    }
    if(out){
     const scope=shot==='tree-lift'?page.locator(root+' [data-dkts-routine="'+rid+'"]'):page.locator(dialog);
     const boxes=await Promise.all([scope,ghost,insertion].map(loc=>loc.boundingBox()));
     const pad=8,x=Math.max(0,Math.floor(Math.min(...boxes.map(r=>r.x)))-pad),y=Math.max(0,Math.floor(Math.min(...boxes.map(r=>r.y)))-pad);
     const right=Math.min(width,Math.ceil(Math.max(...boxes.map(r=>r.x+r.width)))+pad),bottom=Math.min(height,Math.ceil(Math.max(...boxes.map(r=>r.y+r.height)))+pad);
     await page.screenshot({path:path.join(out,theme+'-'+width+'-'+shot+'-crop.png'),clip:{x,y,width:right-x,height:bottom-y}});
    }
   }
   if(previewAt){if(touch)await dispatch('touchMove',b);else await page.mouse.move(b.x,b.y,{steps:6});await page.waitForTimeout(30);}
   if(cancel)await page.keyboard.press('Escape');
   if(touch)await dispatch('touchEnd');else await page.mouse.up();
   await ghost.waitFor({state:'detached'});await page.waitForTimeout(160);
  };
  await open();assert.deepEqual(await draft(),[A,B,C,D]);
  assert.equal(await group.locator('button').filter({hasText:/^[↑↓]$/}).count(),0);
  if(touch)assert.equal(await handle(A).evaluate(el=>getComputedStyle(el).touchAction),'none','true Android shell must not scroll on drag grip');
  const dimensions=await page.locator(dialog).boundingBox();assert.ok(dimensions.x>=-1&&dimensions.x+dimensions.width<=width+1);
  if(touch){await item(A).locator('.dkts-order-name').tap();await item(C).locator('.dkts-order-name').tap();}
  else{await item(A).locator('.dkts-order-name').click();await item(C).locator('.dkts-order-name').click({modifiers:['Control']});}
  assert.ok(await choice(A).isChecked());assert.ok(await choice(C).isChecked());assert.ok(!await choice(B).isChecked());
  await snap('flow',page.locator(dialog));
  await drag(handle(C),item(D),true,{count:2,shot:'lift',previewAt:item(B)});
  assert.deepEqual(await draft(),[B,D,A,C]);assert.deepEqual(await pageOrder(),[A,B,C,D]);
  const flips=await page.evaluate(()=>window.__orderFlip);if(reduced)assert.deepEqual(flips,[]);else assert.ok(flips.some(e=>e.duration>0),'real reflow animation');
  await page.locator(dialog).getByRole('button',{name:'取消',exact:true}).click();assert.deepEqual(await state(),base);
  proof.push('noncontiguous group, preserved source order, visible ghost/count/insertion, cancel leaves project byte-equivalent');
  await open();await choice(A).click();await choice(C).click();
  await drag(handle(B),item(D),true);assert.deepEqual(await draft(),[A,C,D,B]);assert.ok(await choice(A).isChecked()&&await choice(C).isChecked());
  await page.locator(dialog+' [data-action-id="dkts-apply-routine-order"]').click();
  assert.deepEqual(await pageOrder(),[A,C,D,B]);assert.deepEqual(await onTree(),[A,C,D,B]);assert.deepEqual(shape(await state()),shape(base));
  const applied=await state(),history=async cmd=>page.evaluate(cmd=>window.DKDSKernel.call('history.'+cmd,{},{source:'ai-agent'}),cmd);
  assert.ok(await history('undo'));assert.deepEqual(await state(),base);
  assert.ok(await history('redo'));assert.deepEqual(await state(),applied);assert.deepEqual(await onTree(),[A,C,D,B]);
  proof.push('unselected drag only moves its own row; Apply updates project/tree; one Undo/Redo returns the exact project');

  await open();
  if(!touch){await item(C).locator('.dkts-order-name').click();await item(B).locator('.dkts-order-name').click({modifiers:['Shift']});
   assert.ok(await choice(C).isChecked()&&await choice(D).isChecked()&&await choice(B).isChecked()&&!await choice(A).isChecked());}
  await page.locator(dialog).getByRole('button',{name:'取消',exact:true}).click();
  await tree('page',B).locator('[data-sort-handle]').focus();await page.keyboard.press('Alt+ArrowUp');
  assert.deepEqual(await pageOrder(),[A,C,B,D]);assert.deepEqual(await onTree(),[A,C,B,D]);
  assert.equal(await tree('page',B).locator('[data-sort-handle]').evaluate(e=>e===e.ownerDocument.activeElement),true);
  await open();assert.deepEqual(await draft(),[A,C,B,D]);await page.locator(dialog).getByRole('button',{name:'取消',exact:true}).click();
  assert.deepEqual(shape(await state()),shape(base));proof.push('keyboard drop retains focus and active measurement; modal reopens in tree order');
  if(touch){
   await drag(tree('page',B).locator('[data-sort-handle]'),tree('page',A),false,{shot:'tree-lift'});
   assert.deepEqual(await pageOrder(),[B,A,C,D]);assert.deepEqual(shape(await state()),shape(base));
   proof.push('native Android-mode touch also reorders the real navigation tree');
  }
  if(!touch){
   // Press on a non-active row label, not a grip: a real drag must never
   // invoke that label. Drop over a sibling action without invoking it either.
   const before=await state(),dialogCount=await page.locator('[role="dialog"]:visible').count();await drag(tree('page',A).locator('[data-dkts-order-label]'),tree('page',B).locator('[data-action-id^="dkts-run-"]'),true,{shot:'tree-lift'});
   assert.equal(await page.locator('[role="dialog"]:visible').count(),dialogCount,'dropping on Run opened a dialog');
   assert.deepEqual(await onTree(),[C,B,A,D]);assert.deepEqual(shape(await state()),shape(before));
   assert.equal(await page.locator(dialog).count(),0);
   await drag(tree('page',A).locator('[data-sort-handle]'),tree('routine',rid),false,{foreign:true});
   assert.deepEqual(await onTree(),[C,B,A,D]);
   await drag(tree('page',A).locator('[data-sort-handle]'),tree('page',C),false,{cancel:true});
   assert.deepEqual(await onTree(),[C,B,A,D]);
   const orderOf=(s,kind)=>s[kind].map(x=>x.id);
   const oldR=await state();await tree('routine',fixture.second).locator('[data-sort-handle]').focus();await page.keyboard.press('Alt+ArrowUp');
   const newR=await state();assert.deepEqual(shape(newR,'routines'),shape(oldR,'routines'));
   assert.deepEqual(newR.routines.filter(r=>r.deviceId===fixture.dev).map(r=>r.id),[fixture.second,rid]);
   const oldD=await state();await tree('device',fixture.otherDev).locator('[data-sort-handle]').focus();await page.keyboard.press('Alt+ArrowUp');
   const newD=await state();assert.deepEqual(shape(newD,'devices'),shape(oldD,'devices'));assert.deepEqual(orderOf(newD,'devices'),orderOf(oldD,'devices').reverse());
   proof.push('tree label drag over run does not invoke it; cross-level/Escape inert; sibling routines/devices keep their children');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {width,height,touch,theme,reduced,proof,errors,blocked};
 }catch(error){if(page&&out){await page.screenshot({path:path.join(out,'failure-'+theme+'-'+width+'.png')}).catch(()=>{});}throw error;}
 finally{await context.close();}
}
(async()=>{
 const preview=path.resolve(process.argv[2]),out=process.argv[3]&&path.resolve(process.argv[3]);
 if(out)fs.mkdirSync(out,{recursive:true});
 const m=JSON.parse(fs.readFileSync(path.join(preview,'PREVIEW-MANIFEST.json'),'utf8'));
 assert.equal(m.dkts.nativePluginId,id);assert.equal(m.preview.hardwareOutput,false);assert.equal(m.preview.realInstrumentConnection,false);
 if(process.env.DKTS_LOCAL_CORE_PREVIEW==='1')assert.equal(m.dkds.baseCommit,pin.commit);
 else{assert.equal(m.dkds.verified,true);assert.equal(m.dkds.commit,pin.commit);}
 const host=path.join(preview,'host'),src=path.join(host,'src/plugins/dkts-4200a');
 for(const file of ['plugin.json','model.js','panel-navigation.js','panel-ordering.js','panel-render.js','ui-shell.css'])
  assert.deepEqual(fs.readFileSync(path.join(src,file)),fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',file)),file);
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-sync']});
 try{const cases=[];for(const c of [{width:1280,height:800,theme:'dark',touch:false},{width:1100,height:780,theme:'light',touch:false},
  {width:390,height:844,theme:'light',touch:true,reduced:true}])cases.push(await run(browser,host,c,out));
  console.log(JSON.stringify({chromium:browser.version(),cases},null,2));}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

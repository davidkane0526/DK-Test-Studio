'use strict';
// Isolated real tree / real dialog. Only create offline fixture objects through
// the project API; never execute an instrument tool, change a port or run a test.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const pw=require('playwright'),{isolate}=require('../tools/verify-4200-layout.cjs');
const plugin='com.dkts.keithley-4200',root='#dktsKeithley4200Page',marker='.dkds-context-menu:visible';
const stage=process.env.DKTS_RENAME_STAGE||path.resolve(__dirname,'../dist/.same-source-preview-stage');
const dir=process.env.DKTS_RENAME_PROOF||fs.mkdtempSync(path.join(os.tmpdir(),'dkts-rename-'));
fs.mkdirSync(dir,{recursive:true});
async function exercise(page,{touch=false,mobileBundle=false,nativeFile=null}={}){
 const problems=[];page.on('pageerror',e=>problems.push(e.message));page.setDefaultTimeout(5500);
 const ready=()=>page.waitForFunction(id=>window.DKDSPlugins?.manager?.get(id)?.active,plugin);
 await ready();
 const version=await page.evaluate(id=>DKDSPlugins.manager.get(id).version,plugin);
 assert.equal(version,require('../integrations/dkds-native/plugin.json').version);
 const state=()=>page.evaluate(id=>DKDSPlugins.project.serialize()[id].settings,plugin);
 const fixture=await page.evaluate(async id=>{
  const k=(n,a={})=>DKDSKernel.call(n,a,{source:'ai-agent'}),list=()=>k('dkts.device_list');
  const create=async(n,params)=>{for(let i=0;i<40;i++){try{return await k(n,{...await key(),...params});}
   catch(e){if(!String(e).includes('工程尚未就绪')||i===39)throw e;await new Promise(resolve=>setTimeout(resolve,125));}}};
  const key=async()=>{const {tabId,revision}=await list();return {tabId,revision};};
  const base=await list(),r=base.routines[0],d=base.devices[0];
  const pages=Object.fromEntries(DKDSPlugins.project.serialize()[id].settings.pages.filter(p=>p.routineId===r.id).map(p=>[p.kind,p.id]));
  for(const [name,templateId] of [['Retention fixture','retention'],['Pulse fixture','pulse']]){
   const a=await create('dkts.page_create',{routineId:r.id,name,templateId});pages[templateId]=a.pageId;
  }
  const s=await create('dkts.routine_create',{deviceId:d.id,name:'Other workflow',templateId:'time',loops:3});
  return {pages,routine:r.id,other:s.routineId};
 },plugin);
 const artifactId='dkts:kxci:rename-ui-fixture';
 await page.evaluate(async({fixture,artifactId})=>{
  const scope={deviceId:'device-1',routineId:fixture.routine,pageId:fixture.pages.dc};
  const artifact=DKDSData.createTable({id:artifactId,name:'Offline rename fixture',columns:[{key:'n',name:'fixture',values:[0,3,7,11]}],
   metadata:{dktsScope:scope,dktsRun:{...scope,runId:'rename-ui-fixture',pageName:'Original acquisition label'}}});
  await DKDSKernel.call('data.artifacts.upsert',{artifact},{source:'ai-agent'});
 },{fixture,artifactId});
 const table=()=>page.evaluate(id=>DKDSKernel.call('data.artifacts.get',{id},{source:'ai-agent'}),artifactId);
 const origTable=await table();
 const row=(kind,id)=>page.locator(root+' [data-dkts-order-key="'+kind+':'+id+'"] [data-dkts-order-label]');
 const menu=page.locator(marker),dialog=page.locator('.dkds-dialog:visible'),buttons=menu.getByRole('menuitem');
 async function ensure(k,id){const el=row(k,id);
  if(!await el.isVisible())await page.locator(root+' [data-action-id="dkts-project-toggle"]').click();
  await el.scrollIntoViewIfNeeded();return el;}
 async function right(k,id){await (await ensure(k,id)).click({button:'right'});await menu.waitFor();}
 async function keyboard(k,id){await (await ensure(k,id)).focus();await page.keyboard.press('Shift+F10');await menu.waitFor();}
 const history=cmd=>page.evaluate(c=>DKDSKernel.call('history.'+c,{},{source:'ai-agent'}),cmd);
 async function modal(k,id,op=right){await op(k,id);await menu.locator('[data-value="'+(k==='routine'?'routine-rename':'rename')+'"]').click();await dialog.waitFor();}
 const input=dialog.locator('input'),submit=()=>dialog.locator('footer .primary').click();
 async function edit(n){await input.fill(n);await submit();}
 const waiter=async()=>{try{await dialog.waitFor({state:'hidden'});}catch(e){
  throw Error(e.message+' / dialogs='+JSON.stringify(await dialog.allTextContents())+' failures='+problems.join(';'));}};
 async function matchRename(k,id,n,before){const next=structuredClone(before);
  next[k==='routine'?'routines':'pages'].find(r=>r.id===id).name=n;
  assert.deepEqual(await state(),next);
  assert.equal((await row(k,id).textContent()).replace(/[\u2060]/g,'').trim(),n);
  return next;
 }
 const projection=await state(),menuProof={};
 if(touch&&!await page.locator(root+' [data-action-id^="dkts-routine-menu-"]').first().isVisible()){
  await page.locator(root+' [data-action-id="dkts-project-toggle"]').evaluate(el=>el.click());
 }
 const ids=Object.values(fixture.pages);
 assert.ok(ids.length>=4);assert.notEqual(projection.activeRoutineId,fixture.routine);
 await page.evaluate(()=>DKDSLanguage.set('zh-CN'));
 for(const [kind,id] of Object.entries(fixture.pages)){
  await right('page',id);
  const labels=await buttons.allTextContents(),actual=await buttons.evaluateAll(els=>els.map(b=>b.dataset.value));
  assert.deepEqual(actual,['test-copy','test-template','edit','rename','remove']);
  assert.deepEqual(labels,['复制','保存为模板','编辑页面','重命名测试','删除页面']);menuProof[kind]=labels;
  if(kind==='dc'||kind==='time')await page.screenshot({path:path.join(dir,(touch?'touch-':'electron-')+kind+'-menu.png')});
  await menu.locator('[data-value="rename"]').click();assert.equal(await dialog.locator('.dkds-dialog-title').textContent(),'重命名测试');
  const before=await state();assert.equal(await input.inputValue(),before.pages.find(p=>p.id===id).name);
  await edit('  '+kind+' 新名称  ');await waiter();await matchRename('page',id,kind+' 新名称',before);
 }
 await keyboard('routine',fixture.routine);assert.equal(await page.evaluate(()=>document.activeElement?.dataset.value),'routine-execute');
 for(let i=0;i<4;i++)await page.keyboard.press('ArrowDown');
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset.value),'routine-rename');await page.keyboard.press('Enter');await dialog.waitFor();
 assert.equal(await dialog.locator('.dkds-dialog-title').innerText(),'重命名流程');
 const before=await state(),otherName=before.routines.find(r=>r.id===fixture.other).name;
 await edit('   ');await dialog.getByText('请输入 1 至 64 个字符的单行名称。',{exact:true}).waitFor();assert.deepEqual(await state(),before);
 await edit(' '+otherName+' ');await dialog.getByText('此器件下已有同名流程。',{exact:true}).waitFor();assert.deepEqual(await state(),before);
 await page.keyboard.press('Escape');await waiter();assert.deepEqual(await state(),before);
 await modal('routine',fixture.routine);await edit('  栅极复测 🌱  ');await waiter();
 const changed=await matchRename('routine',fixture.routine,'栅极复测 🌱',before);
 await history('undo');assert.deepEqual(await state(),before);await history('redo');assert.deepEqual(await state(),changed);
 await right('page',fixture.pages.time);await menu.locator('[data-value="edit"]').click();
 const editor=page.locator(root+' [data-dkts-editor]'),info=editor.getByRole('tab',{name:'策略',exact:true});
 assert.deepEqual(await editor.getByRole('tab').allTextContents(),['扫描','目标','策略']);
 await info.click();const meta=editor.locator('.dkts-page-info');
 assert.ok(await meta.isVisible());assert.equal(await meta.locator('textarea').count(),1);
 await meta.locator('textarea').fill('保留备注，切换菜单不丢失');await meta.locator('textarea').press('Tab');
 assert.equal((await state()).pages.find(p=>p.id===fixture.pages.time).note,'保留备注，切换菜单不丢失');
 const afterMeta=await state();
 await page.evaluate(()=>DKDSLanguage.set('en'));
 await right('page',fixture.pages.time);assert.deepEqual(await buttons.allTextContents(),['Copy','Save as template','Edit page','Rename test','Delete page']);
 await menu.locator('[data-value="rename"]').click();await dialog.getByText('Rename test',{exact:true}).waitFor();
 await edit('dc 新名称');await dialog.getByText('This routine already has a test with that name.',{exact:true}).waitFor();await page.keyboard.press('Escape');
 await right('routine',fixture.routine);assert.equal(await menu.locator('[data-value="routine-rename"]').textContent(),'Rename routine');
 await page.screenshot({path:path.join(dir,(touch?'touch':'electron')+'-routine-menu.png')});
 await menu.locator('[data-value="routine-rename"]').click();await dialog.getByText('Rename routine',{exact:true}).waitFor();await page.keyboard.press('Escape');
 let stationary=false,dragged=false;
 if(touch){
  const cdp=await page.context().newCDPSession(page);
  const start=(x,y)=>cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:33}]});
  const move=(x,y)=>cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y,id:33}]});
  const up=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const point=async(k,id)=>{const {x,y,width,height}=await (await ensure(k,id)).boundingBox();return {x:x+Math.min(35,width/2),y:y+height/2};};
  const a=await point('routine',fixture.routine);await start(a.x,a.y);await page.waitForTimeout(650);await up();
  await menu.locator('[data-value="routine-rename"]').waitFor();assert.deepEqual(await state(),afterMeta);stationary=true;
  await menu.locator('[data-value="routine-rename"]').tap();await dialog.getByText('Rename routine',{exact:true}).waitFor();await dialog.getByRole('button',{name:'Cancel',exact:true}).tap();
  // Use neighboring tests: both must be visible while a finger slides.
  const firstId=fixture.pages.dc,secondId=fixture.pages.time;const dest=await point('page',secondId),src=await point('page',firstId);
  await start(src.x,src.y);await page.waitForTimeout(415);await page.locator('.dkds-sort-ghost').waitFor();
  for(let i=1;i<=8;i++)await move(src.x+(dest.x-src.x)*i/8,src.y+(dest.y+5-src.y)*i/8);
  await page.locator('.dkds-sort-insert').waitFor();await up();
  assert.ok(!await menu.isVisible());assert.equal((await state()).pages.findIndex(p=>p.id===firstId)>(await state()).pages.findIndex(p=>p.id===secondId),true);dragged=true;
  await history('undo');assert.deepEqual(await state(),afterMeta);await cdp.detach();
 }else{
  await (await ensure('routine',fixture.routine)).focus();await page.keyboard.press('Alt+ArrowDown');
  const ordered=await state();assert.deepEqual(ordered,{...afterMeta,routines:[afterMeta.routines[1],afterMeta.routines[0]]});
  await history('undo');assert.deepEqual(await state(),afterMeta);dragged=true;
 }
 assert.equal(await page.locator(root+' [data-dkts-order-key] .dkds-sort-grip').count(),0);
 assert.deepEqual(await table(),origTable);
 if(nativeFile){
  // Drive the genuine toolbar save, disk serialization, reload and open handler.
  // Only the headless OS file chooser is replaced with an isolated, known path.
  await page.locator('#saveProjectBtn').click();
  await page.locator('#projectSaveAsBtn').click();
  await page.waitForFunction(()=>document.querySelector('#projectSaveChoiceDialog')?.hidden||!document.querySelector('#projectSaveChoiceDialog')?.getClientRects().length);
  for(let i=0;i<40&&!fs.existsSync(nativeFile);i++)await page.waitForTimeout(125);
  assert.ok(fs.existsSync(nativeFile),'native save did not produce a file');
  const stored=await page.evaluate(bytes=>DKDSProjectFormat.parseProjectBytes(Uint8Array.from(bytes)).project,Array.from(fs.readFileSync(nativeFile)));
  assert.deepEqual(stored.plugins[plugin].settings,afterMeta);assert.ok(stored.dataModel.artifacts.some(a=>a.id===artifactId));
  await page.reload();await ready();
  await page.evaluate(()=>DKDSKernel.call('project.open',{},{source:'ai-agent'}));
  assert.deepEqual(await table(),origTable);
 }else{
  const saved=await page.evaluate(()=>{
   const f=DKDSProjectFormat;return f.serializeProject({format:f.FORMAT,schemaVersion:f.SCHEMA_VERSION,plugins:DKDSPlugins.project.serialize()});
  });
  const savePath=path.join(dir,'android-saved.dkds.json');fs.writeFileSync(savePath,saved);
  await page.reload();await ready();await page.evaluate(bytes=>{
   const f=DKDSProjectFormat,saved=f.parseProjectBytes(Uint8Array.from(bytes)).project;DKDSPlugins.project.restore(saved.plugins);
  },Array.from(fs.readFileSync(savePath)));
 }
 assert.deepEqual(await state(),afterMeta);assert.equal((await row('routine',fixture.routine).textContent()).replace(/[\u2060]/g,'').trim(),'栅极复测 🌱');
 assert.deepEqual(problems,[]);
 return {version,touch,mobileBundle,menus:Object.keys(menuProof),rightClickActions:menuProof.dc,renameKeptExactProject:true,undoRedo:true,english:true,information:true,savedReload:true,nativeFileWriteRead:!!nativeFile,ownedTablePreserved:true,stationary,dragged,instrument:false};
}
(async()=>{
 const mode=process.argv[2]||'electron';
 if(mode==='electron'){
  const app=await pw._electron.launch({executablePath:process.env.DKTS_ELECTRON||require('electron'),cwd:stage,
   args:[stage,'--ozone-platform=headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE localhost','--user-data-dir='+fs.mkdtempSync(path.join(dir,'electron-profile-'))],timeout:30000});
  try{const ctx=app.context();await ctx.route(/^https?:/,r=>r.abort());await ctx.routeWebSocket('**/*',s=>s.close());
   const page=await app.firstWindow();await page.setViewportSize({width:1440,height:900});
   const nativeFile=path.join(dir,'actual-save-'+Date.now()+'.dkds.json');
   await app.evaluate(({dialog},target)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:target});dialog.showOpenDialog=async()=>({canceled:false,filePaths:[target]});},nativeFile);
   const versions=await app.evaluate(({app})=>({app:app.getVersion(),electron:process.versions.electron}));
   console.log(JSON.stringify({versions,...await exercise(page,{nativeFile})}));}finally{await app.close();}
 }else{
  const browser=await pw.chromium.launch({executablePath:process.env.DKTS_CHROMIUM||undefined,headless:true,args:['--no-sandbox','--disable-background-networking']});
  try{const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'zh-CN',serviceWorkers:'block'}),blocked=[];
   const mobile=process.env.DKTS_RENAME_MOBILE;
   if(mobile){assert.ok(fs.existsSync(path.join(mobile,'mobile-bundle.json')));await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url()),f=path.resolve(mobile,'.'+decodeURIComponent(u.pathname));
    if(u.origin==='http://127.0.0.1:4200'&&f.startsWith(mobile+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile())return r.fulfill({path:f});
    blocked.push(r.request().resourceType());return r.abort();});await ctx.routeWebSocket('**/*',s=>s.close());
   }else await isolate(ctx,process.env.DKTS_RENAME_PREVIEW,blocked);
   const page=await ctx.newPage();await page.goto('http://127.0.0.1:4200/'+(mobile?'index.html':'src/index.html')+'?reactNative=1');
   console.log(JSON.stringify({chromium:browser.version(),...await exercise(page,{touch:true,mobileBundle:!!mobile})}));}finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1;});

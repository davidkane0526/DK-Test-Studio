'use strict';
// Exercise the staged UI, project format, Web adapter and Kernel. Only the OS
// file handle is replaced by a single in-memory file; all network requests are isolated.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),{isolate}=require('../tools/verify-4200-layout.cjs');
const {verifyHost}=require('./dkts-offline-create-browser.cjs');
const root='#dktsKeithley4200Page';
async function check(browser,host,touch){
 const width=touch?940:1591,height=touch?627:900,source=touch?'ai-agent':'mcp';
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,
  locale:touch?'zh-CN':'en',serviceWorkers:'block',acceptDownloads:false});
 const blocked=[],errors=[];
 try{
  await isolate(ctx,host,blocked);
  const page=await ctx.newPage();page.setDefaultTimeout(5000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.clock.setFixedTime(new Date('2026-12-15T01:00:00.000Z'));
  await page.exposeFunction('tickFixture',()=>page.clock.setFixedTime(new Date('2026-12-15T01:00:00.001Z')));
  await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{waitUntil:'load'});
  await page.locator(root+' [data-dkts-template-tree]').first().waitFor({state:'attached'});
  const result=await page.evaluate(async({root,touch,source})=>{
   const kernel=window.DKDSKernel,owner='com.dkts.keithley-4200';
   let serial=0;
   const ask=async(id,args={})=>{
    if(touch||!id.startsWith('dkts.'))return kernel.call(id,args,{source});
    const {result,error}=await window.DKDSMcpRuntime.handle(JSON.stringify({jsonrpc:'2.0',id:++serial,method:'tools/call',
     params:{name:kernel.get(id).mcpName,arguments:args}}));
    if(error||result.isError)throw Error(error?.message||result.content[0].text);
    return result.structuredContent;
   };
   const verify=(ok,note)=>{if(!ok)throw Error(note);};
   const deny=async fn=>{try{await fn();}catch(err){return err.message;}throw Error('unexpected acceptance');};
   const key=({tabId,revision})=>({tabId,revision}),list=()=>ask('dkts.device_list');
   const settings=()=>window.DKDSPlugins.project.serialize()[owner].settings;
   const contract=kernel.get('dkts.page_rename');
   verify(contract?.mcpName==='dkts_page_rename'&&contract.destructive&&!contract.readOnly,'wrong tool boundary');
   await ask('project.new',{title:'Rename fixture'});
   const d=await ask('dkts.device_create',{...key(await list()),name:'Offline',templateId:'transfer'});
   await ask('dkts.page_create',{...key(d),routineId:d.routineId,templateId:'retention',name:'Other'});
   const id='dkts:kxci:synthetic-rename';
   const meta={deviceId:d.deviceId,routineId:d.routineId,pageId:d.pageId};
   const artifact=window.DKDSData.createTable({id,name:'Original, untouched',columns:[{key:'n',name:'n',values:[0,3,7,11]}],
    metadata:{rawInstrumentResponse:true,dktsScope:meta,dktsRun:{...meta,runId:'synthetic-rename',pageName:'Captured name'}}});
   await ask('data.artifacts.upsert',{artifact});
   const read=async()=>JSON.stringify(await ask('data.artifacts.get',{id}));
   const original=await read(),before=await list(),saved=JSON.stringify(settings()),target=before.pages.find(p=>p.id===d.pageId);
   verify(JSON.parse(original).metadata.dktsRun.pageId===target.id,'missing original');
   const request={...key(before),pageId:d.pageId,name:'转移 A 🧪'};
   await deny(()=>kernel.call('dkts.page_rename',request,{source:'mcp-resource'}));
   for(const extra of [{revision:d.revision},{name:' Other '},{name:target.name},{name:'  '},{name:'X\nY'},
    {tabId:'other'},{pageId:'gone'},{grant:true},{run:true},{routineId:d.routineId}])
    await deny(()=>ask('dkts.page_rename',{...request,...extra}));
   verify(saved===JSON.stringify(settings())&&original===await read()&&(await list()).revision===before.revision,'rejection mutated data');
   // Avoid a tie with the earlier independent project-history artifact event.
   await window.tickFixture();
   const h=await ask('history.state');
   // Force one render failure after the synchronous store commit and capture.
   // Recovery must preserve both histories and the table, and invalidate the cursor.
   const old=Element.prototype.replaceChildren;
   let tripped=false;
   Element.prototype.replaceChildren=function(...args){
    if(!tripped&&this.closest(root)&&this.querySelector('[data-dkts-device]')){
     tripped=true;throw Error('fixture: post-capture rename render failed');
    }
    return old.apply(this,args);
   };
   try{
    const failure=await deny(()=>ask('dkts.page_rename',{...request,name:'Roll back'}));
    verify(tripped&&failure.includes('post-capture'),'render failure not reached');
   }finally{Element.prototype.replaceChildren=old;}
   const rolledBack=await list();
   verify(rolledBack.revision>before.revision&&saved===JSON.stringify(settings())&&original===await read()&&
    JSON.stringify(h.workspace)===JSON.stringify((await ask('history.state')).workspace),'rollback lost state or history');
   await deny(()=>ask('dkts.page_rename',request));
   request.revision=rolledBack.revision;
   const race=await Promise.allSettled(['转移 A 🧪','转移 B 🧪'].map(name=>ask('dkts.page_rename',{...request,name})));
   const successes=race.filter(r=>r.status==='fulfilled').map(r=>r.value);
   verify(successes.length===1&&race.some(r=>r.reason?.message.includes('revision')),'CAS');
   const [receipt]=successes,after=await list(),name=receipt.name;
   verify(receipt.renamed===true&&receipt.pageId===d.pageId&&receipt.routineId===d.routineId&&receipt.deviceId===d.deviceId&&
    receipt.templateId==='transfer'&&!receipt.hardwareVerified&&!receipt.canExecute&&after.revision===request.revision+1,'rename receipt');
   const expected=JSON.parse(saved);
   verify(expected.activeId!==d.pageId,'expected an inactive source');
   expected.pages.find(p=>p.id===d.pageId).name=name;
   const changed=JSON.stringify(expected);
   const checkLabel=()=>{
    const node=document.querySelector(root+' [data-dkts-page-select="'+d.pageId+'"] [data-dkts-page-item]');
    verify(node?.title!==target.name,'stale previous title');
    verify(node?.querySelector('.dkds-list-item-title')?.textContent===name,'stale tree label '+JSON.stringify({
     title:node?.title,text:node?.textContent,expected:name}));
   };
   verify(changed===JSON.stringify(settings())&&original===await read(),'settings or table mutated');checkLabel();
   const history=await ask('history.state');
   verify(history.undoSource==='workspace'&&history.workspace.past.length===h.workspace.past.length+1,'split rename edit');
   const record=(await ask('commands.history',{limit:128})).find(entry=>entry.executionId===receipt.executionId);
   verify(record?.status==='completed'&&record.source==='studio-'+source&&record.destructive&&!record.replayable&&
    record.parameters.pageId===d.pageId&&record.parameters.revision===request.revision,'rename audit');
   await deny(()=>ask('commands.replay',{executionId:receipt.executionId}));
   verify(await ask('history.undo')&&saved===JSON.stringify(settings())&&original===await read(),'undo changed source');
   verify(await ask('history.redo')&&changed===JSON.stringify(settings())&&original===await read(),'redo changed source');checkLabel();
   // Persist the whole project through the existing web adapter. Every byte
   // stays in this one disposable browser context, never an OS file or grant.
   let file=null,writes=0,reads=0;
   const handle={name:'rename-fixture.dkds.json',async createWritable(){
    return {async write(bytes){file=new File([bytes],handle.name,{type:'application/json'});writes++;},async close(){}};
   },async getFile(){reads++;return file;}};
   window.showSaveFilePicker=async()=>handle;window.showOpenFilePicker=async()=>[handle];
   verify(window.isSecureContext&&window.electronAPI.isWebClient,'no isolated Web file adapter');
   const saveFile=async()=>{
    const saving=ask('project.save');
    for(let i=0;i<15&&document.querySelector('#projectSaveChoiceDialog').classList.contains('hidden');i++)
     await new Promise(resolve=>requestAnimationFrame(resolve));
    const btn=document.querySelector('#projectSaveCurrentBtn');
    verify(btn.getClientRects().length!==0,'save mode not shown');btn.click();
    await saving;
   };
   await saveFile();
   verify(file?.size>0&&writes===1,'no complete project produced');
   verify(await ask('project.open'),'reopen failed');
   const current=await list();
   verify(reads===1&&current.tabId!==before.tabId&&changed===JSON.stringify(settings()),'rename did not reopen');checkLabel();
   verify((await ask('data.artifacts.list')).length===1&&original===await read(),'table or association changed on reopen');
   await deny(()=>ask('dkts.page_rename',{...request,revision:current.revision,name:'Wrong tab'}));
   // Move the same measured test in the reopened project. The active
   // retention test is the anchor. Its configuration and ID must not change.
   const beforeMove=await ask('dkts.status'),orderTool=kernel.get('dkts.routine_reorder');
   verify(orderTool?.mcpName==='dkts_routine_reorder'&&orderTool.destructive&&!orderTool.readOnly,'wrong move boundary');
   const local=layout=>layout.pages.filter(p=>p.routineId===d.routineId).map(p=>p.id);
   const [pageId,anchorPageId]=local(current),routineId=d.routineId;
   const move={...key(current),routineId,pageId,anchorPageId,position:'after'};
   verify(pageId===d.pageId&&anchorPageId===expected.activeId,'wrong saved fixture');
   const initialOrder=await ask('history.state');
   await deny(()=>kernel.call('dkts.routine_reorder',move,{source:'mcp-resource'}));
   for(const extra of [{tabId:before.tabId},{revision:move.revision+1},{anchorPageId:current.pages[0].id},
    {position:'before'},{position:'last'},{anchorPageId:pageId},{loops:3},{run:true},{grant:true}])
    await deny(()=>ask('dkts.routine_reorder',{...move,...extra}));
   verify(changed===JSON.stringify(settings())&&original===await read()&&(await list()).revision===current.revision,'move denial changed data');
   const competing=await Promise.allSettled([1,2].map(()=>ask('dkts.routine_reorder',move)));
   const wins=competing.filter(x=>x.status==='fulfilled').map(x=>x.value),[moved]=wins;
   verify(wins.length===1&&competing.some(x=>x.reason?.message.includes('revision')),'move CAS');
   const targetOrder=[anchorPageId,pageId];
   verify(moved.reordered&&moved.futureRunsOnly&&moved.started===false&&!moved.canExecute&&!moved.hardwareVerified&&
    moved.revision===current.revision+1&&moved.deviceId===d.deviceId&&JSON.stringify(moved.pageIds)===JSON.stringify(targetOrder),'move receipt');
   const reordered=JSON.parse(changed);
   const a=reordered.pages.findIndex(p=>p.id===pageId),b=reordered.pages.findIndex(p=>p.id===anchorPageId);
   [reordered.pages[a],reordered.pages[b]]=[reordered.pages[b],reordered.pages[a]];
   const checkOrder=async()=>{
    const rows=Array.from(document.querySelectorAll(root+' [data-dkts-page-select]'),n=>n.dataset.dktsPageSelect);
    verify(JSON.stringify(local(await list()))===JSON.stringify(targetOrder)&&
     JSON.stringify(rows.filter(id=>targetOrder.includes(id)))===JSON.stringify(targetOrder),'tree/order mismatch');
    verify(JSON.stringify(reordered)===JSON.stringify(settings())&&original===await read(),'move changed settings/table');
    checkLabel();
   };
   await checkOrder();
   const entry=(await ask('commands.history',{limit:128})).find(x=>x.executionId===moved.executionId);
   verify(entry?.status==='completed'&&entry.source==='studio-'+source&&entry.destructive&&!entry.replayable&&
    Object.keys(move).every(k=>entry.parameters[k]===move[k]),'move audit');
   await deny(()=>ask('commands.replay',{executionId:moved.executionId}));
   const movedHistory=await ask('history.state');
   verify(movedHistory.undoSource==='workspace'&&movedHistory.workspace.past.length===initialOrder.workspace.past.length+1,'split move');
   verify(await ask('history.undo')&&changed===JSON.stringify(settings())&&original===await read(),'move undo');
   verify(await ask('history.redo'),'move redo');await checkOrder();
   await saveFile();
   verify(writes===2&&await ask('project.open')&&reads===2&&(await list()).tabId!==current.tabId,'move reopen');
   await checkOrder();
   await deny(async()=>ask('dkts.routine_reorder',{...move,revision:(await list()).revision,position:'before'}));
   // Edit just the loop count on the reordered, already measured routine.
   const edit='dkts.routine_edit',loopTool=kernel.get(edit),layout=await list();
   verify(loopTool?.mcpName==='dkts_routine_edit'&&loopTool.destructive&&!loopTool.readOnly,'wrong edit boundary');
   const editRequest={...key(layout),routineId,loops:3},prior=await ask('history.state');
   await deny(()=>kernel.call(edit,editRequest,{source:'mcp-resource'}));
   for(const extra of [{loops:1},{loops:'3'},{loops:0},{loops:10001},{revision:layout.revision+1},
    {tabId:current.tabId},{pageId},{run:true},{grant:true},{routineId:'missing'}])
    await deny(()=>ask(edit,{...editRequest,...extra}));
   await checkOrder();
   const results=await Promise.allSettled([3,4].map(loops=>ask(edit,{...editRequest,loops})));
   const accepted=results.filter(x=>x.status==='fulfilled').map(x=>x.value),[updated]=accepted;
   verify(accepted.length===1&&results.some(x=>x.reason?.message.includes('revision')),'loops CAS');
   verify(updated.edited&&updated.previousLoops===1&&[3,4].includes(updated.loops)&&updated.routineId===routineId&&
    updated.deviceId===d.deviceId&&updated.revision===layout.revision+1&&updated.futureRunsOnly&&updated.started===false&&
    updated.canExecute===false&&updated.hardwareVerified===false,'loop receipt');
   const newSettings=JSON.parse(JSON.stringify(reordered));
   newSettings.routines.find(r=>r.id===routineId).loops=String(updated.loops);
   const checkEdited=async()=>{
    const now=await list(),r=now.routines.find(r=>r.id===routineId);
    verify(r.loops===String(updated.loops)&&JSON.stringify(newSettings)===JSON.stringify(settings())&&
     original===await read(),'loop count edit touched unrelated data');checkLabel();
    const single=await ask('dkts.offline_compile',{...key(now),pageId});
    verify(!single.compiled&&single.issue.path==='routine.loops','repeat passed as a single test');
   };
   await checkEdited();
   const audit=(await ask('commands.history',{limit:128})).find(x=>x.executionId===updated.executionId);
   verify(audit?.status==='completed'&&audit.destructive&&!audit.replayable&&audit.source==='studio-'+source&&
    audit.parameters.routineId===routineId&&audit.parameters.loops===updated.loops,'loop audit');
   await deny(()=>ask('commands.replay',{executionId:updated.executionId}));
   const edited=await ask('history.state');
   verify(edited.undoSource==='workspace'&&edited.workspace.past.length===prior.workspace.past.length+1,'split loop edit');
   verify(await ask('history.undo'),'loop undo');await checkOrder();
   verify(await ask('history.redo'),'loop redo');await checkEdited();
   await saveFile();
   verify(writes===3&&await ask('project.open')&&reads===3&&(await list()).tabId!==layout.tabId,'loop reopen');
   await checkEdited();
   await deny(async()=>ask(edit,{...editRequest,revision:(await list()).revision,loops:5}));
   const status=await ask('dkts.status');
   verify(JSON.stringify(beforeMove.authorization)===JSON.stringify(status.authorization)&&
    (await ask('data.artifacts.list')).length===1&&original===await read(),'authorization or attachment changed');
   verify(status.connection==='disconnected'&&!status.run&&!status.authorization.active,'unexpected operation');
   return {pageId:d.pageId,name,workspaceEdits:1,concurrentAccepted:successes.length,originalTableOnly:true,undoRedo:true,
    reorder:{from:local(current),to:moved.pageIds,concurrentAccepted:wins.length,workspaceEdits:1,undoRedo:true,reopened:true,
     authorityUnchanged:true,futureRunsOnly:moved.futureRunsOnly,started:moved.started},
    loopEdit:{from:updated.previousLoops,to:updated.loops,concurrentAccepted:accepted.length,workspaceEdits:1,
     undoRedo:true,reopened:true,started:updated.started,singleCompileStillGuarded:true},
    rollback:true,selectionUnchanged:true,fullProjectBytes:file.size,writes,reads,grant:status.authorization.active};
  },{root,touch,source});
  // A second fresh project exercises the unchanged menu, including Cancel.
  await page.reload({waitUntil:'load'});
  await page.locator(root+' [data-dkts-template-tree]').first().waitFor({state:'attached'});
  const call=(id,args={})=>page.evaluate(({id,args,source})=>window.DKDSKernel.call(id,args,{source}),{id,args,source});
  await call('project.new',{title:'Manual rename fixture'});
  const initial=await call('dkts.device_list'),dc=initial.pages.find(p=>p.kind==='dc');
  const row=page.locator(root+' [data-dkts-page-select="'+dc.id+'"] [data-dkts-page-item]');
  if(!await row.isVisible())await page.locator('[data-action-id="dkts-project-toggle"]:visible').first().click();
  await row.scrollIntoViewIfNeeded();
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  await page.waitForTimeout(350);
  for(const confirm of [false,true]){
   await row.dispatchEvent('contextmenu',{button:2,clientX:120,clientY:190});
   await page.locator('.dkds-context-menu button[data-value="rename"]').click();
   const dialog=page.locator('.dkds-dialog-overlay .dkds-dialog:visible');
   const field=dialog.locator('input[type=text]');
   assert.equal(await field.inputValue(),dc.name);
   await field.fill('Manual rename');
   await dialog.locator('button.dkds-dialog-action.'+(confirm?'primary':'secondary')).click();
   const current=await call('dkts.device_list');
   if(!confirm)assert.deepEqual(current,initial);
   else{
    assert.equal(current.pages.find(p=>p.id===dc.id).name,'Manual rename');
    assert.equal(await call('history.undo'),true);assert.deepEqual((await call('dkts.device_list')).pages,initial.pages);
    assert.equal(await call('history.redo'),true);assert.deepEqual((await call('dkts.device_list')).pages,current.pages);
   }
  }
  // Real settings popover. While a manual order draft is open, the new
  // command cannot overwrite it, even with a valid current cursor.
  await page.clock.setFixedTime(new Date('2026-12-15T01:00:03.000Z'));
  const saved=await call('dkts.device_list'),[first,second]=saved.pages;
  const action=id=>page.locator('[data-action-id="dkts-'+id+'"]:visible').first();
  for(const apply of [false,true]){
   await action('routine-menu-'+first.routineId).click();
   await action('sort-'+first.id+'-down').click();
   assert.deepEqual(await call('dkts.device_list'),saved);
   await assert.rejects(call('dkts.routine_reorder',{tabId:saved.tabId,revision:saved.revision,routineId:first.routineId,
    pageId:first.id,anchorPageId:second.id,position:'after'}),/工程尚未就绪/);
   if(apply)await action('apply-routine-order').click();
   else{
    await page.keyboard.press('Escape');
    await page.locator('.dkts-routine-settings:visible').waitFor({state:'hidden'});
    // Advance the frozen clock beyond the existing popover's anti-reopen window.
    await page.clock.setFixedTime(new Date('2026-12-15T01:00:04.000Z'));
    assert.deepEqual(await call('dkts.device_list'),saved);
   }
  }
  const moved=await call('dkts.device_list');
  assert.deepEqual(moved.pages,[second,first]);
  assert.equal(await call('history.undo'),true);assert.deepEqual((await call('dkts.device_list')).pages,saved.pages);
  assert.equal(await call('history.redo'),true);assert.deepEqual((await call('dkts.device_list')).pages,moved.pages);
  // Open the actual numeric prompt. Closing the popover to edit its count
  // does not give the Agent a window to replace a user's pending input.
  const {tabId,revision}=await call('dkts.device_list');
  const edit={tabId,revision,routineId:first.routineId,loops:7};
  await call('dkts.routine_edit',edit);
  const ai=await call('dkts.device_list');
  const count=layout=>layout.routines.find(r=>r.id===first.routineId).loops;
  assert.equal(count(ai),'7');
  for(const confirm of [false,true]){
   await page.clock.setFixedTime(new Date('2026-12-15T01:00:0'+(confirm?6:5)+'.000Z'));
   await action('routine-menu-'+first.routineId).click();
   const button=page.locator('.dkts-routine-settings:visible .dkts-routine-sort-actions button').filter({hasText:/Loop count|循环次数/});
   assert.match(await button.innerText(),/7/);await button.click();
   const dialog=page.locator('.dkds-dialog-overlay .dkds-dialog:visible'),field=dialog.locator('input');
   assert.equal(await field.inputValue(),'7');await field.fill('9');
   await assert.rejects(call('dkts.routine_edit',{...edit,revision:ai.revision,loops:8}),/工程尚未就绪/);
   assert.deepEqual(await call('dkts.device_list'),ai);
   assert.equal(await field.inputValue(),'9');
   await dialog.locator('button.dkds-dialog-action.'+(confirm?'primary':'secondary')).click();
   await dialog.waitFor({state:'hidden'});
   if(!confirm)assert.deepEqual(await call('dkts.device_list'),ai);
  }
  assert.equal(count(await call('dkts.device_list')),'9');
  assert.equal(await call('history.undo'),true);assert.equal(count(await call('dkts.device_list')),'7');
  assert.equal(await call('history.redo'),true);assert.equal(count(await call('dkts.device_list')),'9');
  const latest=await call('dkts.device_list');
  await call('dkts.routine_edit',{...edit,revision:latest.revision,loops:1});
  assert.equal(count(await call('dkts.device_list')),'1');
  result.manual={cancelNoChange:true,confirmed:true,undoRedo:true,orderDraftProtected:true,orderCancelApplyUndoRedo:true,
   loopPromptProtected:true,loopCancelApplyUndoRedo:true,aiValueReflectedInMenu:true,promptLockReleased:true};
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {width,height,source,...result,errors,blocked};
 }finally{await ctx.close();}
}
async function main(){
 if(process.argv.length!==3)throw Error('Usage: node tests/dkts-offline-rename-browser.cjs PREVIEW_DIR');
 const host=verifyHost(path.resolve(process.argv[2]));
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-background-networking','--disable-features=Translation','--disable-sync','--disable-breakpad','--no-first-run']});
 try{
  const cases=[];for(const touch of [false,true])cases.push(await check(browser,host,touch));
  console.log(JSON.stringify({chromium:browser.version(),cases},null,2));
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});

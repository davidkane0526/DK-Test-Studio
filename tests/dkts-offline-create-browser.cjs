'use strict';
// Manual integration test against build-same-source-preview output. No live
// account, OS bridge, network server, external service or measurement runner.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright'),{isolate,openTest}=require('../tools/verify-4200-layout.cjs');
const pin=require('../tools/dkds-pin.json');
const plugin='com.dkts.keithley-4200',root='#dktsKeithley4200Page';
function verifyHost(preview){
 const m=JSON.parse(fs.readFileSync(path.join(preview,'PREVIEW-MANIFEST.json'),'utf8'));
 assert.equal(m.dkds.commit,pin.commit);assert.equal(m.dkds.sourceTreeSha256,pin.sourceTreeSha256);
 assert.equal(m.dkds.verified,true);assert.equal(m.dkts.nativePluginId,plugin);
 for(const key of ['hardwareOutput','electronIpc','automaticUpdates','realInstrumentConnection','realKxciMeasurement'])
  assert.equal(m.preview[key],false);
 const host=path.join(preview,'host');
 for(const file of ['ai-workflow.js','model.js','plugin.js','panel-navigation.js']){
  const staged=path.join(host,'src/plugins/dkts-4200a',file);
  assert.deepEqual(fs.readFileSync(staged),fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',file)),file);
 }
 return host;
}
async function check(browser,host,touch){
 const width=touch?940:1591,height=touch?627:900;
 const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1,
  locale:touch?'zh-CN':'en',serviceWorkers:'block',acceptDownloads:false});
 const blocked=[],errors=[];
 try{
  await isolate(ctx,host,blocked);
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
  // Freeze Date.now only: three edits occur inside the normal typing merge interval.
  await page.clock.setFixedTime(new Date('2026-12-14T04:00:00.000Z'));
  // Project history wins equal timestamps over workspace history in the pinned
  // host. Keep the table write and subsequent clone one millisecond apart.
  await page.exposeFunction('nextFixtureTick',()=>page.clock.setFixedTime(new Date('2026-12-14T04:00:00.001Z')));
  await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{waitUntil:'load'});
  await page.locator(root+' [data-dkts-template-tree]').first().waitFor({state:'attached'});
  const result=await page.evaluate(async({root,touch})=>{
   const kernel=window.DKDSKernel,source=touch?'ai-agent':'mcp';
   let serial=0;
   const rpc=(method,params)=>window.DKDSMcpRuntime.handle(JSON.stringify({jsonrpc:'2.0',id:++serial,method,params}));
   const ask=async(name,args={})=>{
    if(touch||!name.startsWith('dkts.'))return kernel.call(name,args,{source});
    const {result,error}=await rpc('tools/call',{name:kernel.get(name).mcpName,arguments:args});
    if(error||result.isError)throw Error(error?.message||result.content[0].text);
    return result.structuredContent;
   };
   const snapshot=()=>ask('dkts.device_list');
   const key=({tabId,revision})=>({tabId,revision});
   const shape=({devices,routines,pages,ports})=>JSON.stringify({devices,routines,pages,ports});
   const counts=layout=>[layout.devices.length,layout.routines.length,layout.pages.length];
   const verify=(value,label)=>{if(!value)throw Error(label);};
   const reject=async fn=>{try{await fn();}catch(error){return String(error.message);}throw Error('accepted invalid request');};
   const checkDom=layout=>{
    const n=document.querySelector(root);
    for(const [attr,items] of [['data-dkts-device',layout.devices],['data-dkts-routine',layout.routines],['data-dkts-page-select',layout.pages]]){
     const actual=[...n.querySelectorAll('['+attr+']')].map(row=>row.getAttribute(attr)).sort();
     verify(JSON.stringify(actual)===JSON.stringify(items.map(row=>row.id).sort()),'stale navigation '+attr);
    }
   };
   const commands=kernel.list({domain:'studio'});
   for(const suffix of ['device_list','device_create','routine_create','page_create','page_clone']){
    const tool=commands.find(t=>t.id==='dkts.'+suffix);
    const read=suffix==='device_list';
    verify(tool?.mcpName==='dkts_'+suffix&&tool.readOnly===read&&tool.destructive===!read,'missing '+suffix);
    verify(kernel.list({readOnly:true,id:tool.id}).length===Number(read),'read-only exposure');
   }
   await ask('project.new',{title:'Offline fixture'});
   const start=await snapshot(),all=[start],out=[];
   verify(JSON.stringify(counts(start))==='[1,1,2]','expected fresh DKTS editor defaults');
   checkDom(start);
   const statusBefore=await ask('dkts.status');
   verify(statusBefore.connection==='disconnected'&&!statusBefore.authorization.active,'not offline');
   const req={...key(start),name:'Denied',templateId:'dc'};
   const resource=await rpc('resources/read',{uri:'dkds://device_create',arguments:req});
   verify(resource.error?.code===-32002,'invalid MCP resource');
   await reject(()=>kernel.call('dkts.device_create',req,{source:'mcp-resource'}));
   for(const invalid of [{...req,run:true},{...req,revision:String(req.revision)},{...req,templateId:'iv'},
    {...req,grant:true},{...req,tabId:'wrong'}])await reject(()=>ask('dkts.device_create',invalid));
   await reject(()=>ask('dkts.routine_create',{...req,deviceId:'device-1',loops:0}));
   verify((await snapshot()).revision===start.revision,'rejection mutated the project');
   const create=async(name,options)=>{
    const prev=all.at(-1);
    const row=await ask('dkts.'+name,{...key(prev),...options});
    verify(row?.created&&row.canExecute===false&&row.hardwareVerified===false&&row.revision>prev.revision,'incomplete receipt: '+name);
    const layout=await snapshot();all.push(layout);
    verify(layout.revision===row.revision&&layout.pages.length===prev.pages.length+1,'unexpected edit: '+name);
    checkDom(layout);
    const plan=await ask('dkts.preview',{pageId:row.pageId});
    verify(plan.modelValid&&plan.canExecute===false&&plan.hardwareVerified===false&&plan.templateId===options.templateId,'offline preview: '+name);
    out.push({device:row.deviceId,routine:row.routineId,page:row.pageId,template:plan.templateId});
    return row;
   };
   const d=await create('device_create',{templateId:'transfer',name:'Fixture A'});
   const r=await create('routine_create',{deviceId:d.deviceId,name:'Fixture B',templateId:'pund',loops:3});
   const p=await create('page_create',{routineId:r.routineId,name:'Fixture C',templateId:'retention'});
   const last=all.at(-1);
   verify(last.routines.at(-1).loops==='3'&&d.deviceId===r.deviceId&&r.routineId===p.routineId,'incorrect ownership');
   const format=window.DKDSProjectFormat,project=window.DKDSPlugins.project;
   const bytes=new TextEncoder().encode(format.serializeProject({format:format.FORMAT,schemaVersion:format.SCHEMA_VERSION,plugins:project.serialize()}));
   const saved=format.parseProjectBytes(bytes).project;
   const history=await ask('history.state');
   verify(history.workspace.past.length===3&&history.undoSource==='workspace','edits merged or unavailable');
   const restore=[];
   for(const [action,order] of [['undo',[2,1,0]],['redo',[1,2,3]]]){
    for(const i of order){
     verify(await ask('history.'+action),action+' failed');
     const next=await snapshot();checkDom(next);
     verify(shape(next)===shape(all[i]),action+' did not restore '+i);restore.push(counts(next));
     if(action==='undo'&&i===2){
      // Throw once inside the real navigation render, after store.patch,
      // recordEdit and capture. No production test hook or mock project.
      const old=Element.prototype.replaceChildren;
      const checkpoint=JSON.stringify((await ask('history.state')).workspace);
      let tripped=false;
      Element.prototype.replaceChildren=function(...args){
       if(!tripped&&this.closest(root)&&this.querySelector('[data-dkts-device]')){
        tripped=true;throw Error('fixture: post-capture render failed');
       }
       return old.apply(this,args);
      };
      try{
       const failure=await reject(()=>ask('dkts.page_create',{...key(next),routineId:r.routineId,templateId:'dc',name:'Fail once'}));
       verify(tripped&&failure.includes('post-capture'),'injection did not reach render');
      }finally{Element.prototype.replaceChildren=old;}
      const again=await snapshot();checkDom(again);
      verify(again.revision>next.revision&&shape(again)===shape(next),'rollback lost content or reused cursor');
      verify(checkpoint===JSON.stringify((await ask('history.state')).workspace),'rollback lost undo or redo history');
     }
    }
   }
   const stale=await reject(()=>ask('dkts.page_create',{...key(last),routineId:r.routineId,templateId:'dc'}));
   verify(stale.includes('revision'),'stale input not identified');
   const now=await snapshot();
   const unsupported=await reject(()=>ask('dkts.page_create',{...key(now),routineId:r.routineId,templateId:'dualgate'}));
   verify(unsupported.includes('portMapping'),'unreviewed shared wiring changes allowed');
   const log=await ask('commands.history',{limit:128});
   const created=log.filter(x=>x.command.id.endsWith('_create')&&x.status==='completed');
   verify(created.length===3&&created.every(x=>!x.replayable&&x.destructive&&x.source==='studio-'+source),'command history');
   verify([d,r,p].every(x=>created.some(y=>y.executionId===x.executionId&&y.arguments.revision===x.revision-1&&
     y.parameters.revision===y.arguments.revision&&y.parameters.operation===y.command.id.slice(5)&&y.parameters.offline)),'uncorrelated execution');
   verify(log.some(x=>x.command.id==='dkts.page_create'&&x.status==='failed'&&x.error.includes('post-capture')),'no failed command record');
   await reject(()=>ask('commands.replay',{executionId:created[0].executionId}));
   verify((await snapshot()).revision===now.revision,'denial changed the project');
   await ask('project.new',{title:'Another tab'});
   const other=await snapshot();
   await reject(()=>ask('dkts.page_create',{...key(now),routineId:'routine-1',templateId:'time'}));
   verify(shape(await snapshot())===shape(start)&&other.tabId!==now.tabId,'tab isolation');
   const race=await Promise.allSettled(['Race A','Race B'].map(name=>ask('dkts.page_create',
    {...key(other),name,routineId:'routine-1',templateId:'dc'})));
   verify(race.filter(x=>x.status==='fulfilled').length===1&&race.some(x=>x.reason?.message.includes('revision')),'concurrent writes accepted');
   verify((await snapshot()).pages.length===3&&await ask('history.undo')&&shape(await snapshot())===shape(other),'concurrent edit undo');
   project.restore(saved.plugins);
   const restored=await snapshot();checkDom(restored);
   verify(shape(restored)===shape(last)&&restored.tabId===other.tabId,'serialization/restore lost layout');
   await reject(()=>ask('dkts.page_create',{...key(now),routineId:r.routineId,templateId:'time'}));
   await ask('project.switch',{id:now.tabId});
   const reopened=await snapshot();
   verify(shape(reopened)===shape(last),'lost project slice');checkDom(reopened);
   const statusAfter=await ask('dkts.status');
   verify(statusAfter.connection==='disconnected'&&!statusAfter.run&&!statusAfter.authorization.active,'unexpected run or authorization');
   const artifacts=await ask('data.artifacts.list');
   verify(!artifacts.length,'unexpected artifacts');
   // Represent a deleted routine and a page undone after acquisition, using
   // inert, local tables only. The original IDs must not acquire new owners.
   const collisions=[];
   for(const [action,pageId,routineId] of [['page_create','page-3','routine-1'],
    ['routine_create','page-91','routine-2'],['device_create','page-92','routine-2']]){
    await ask('project.new',{title:'Detached scope fixture'});
    const id='dkts:kxci:synthetic-'+action;
    const artifact=window.DKDSData.createTable({id,name:'Synthetic detached table',columns:[{key:'n',name:'n',values:[7,11]}],
     metadata:{rawInstrumentResponse:true,dktsScope:{pageId,routineId},acquisition:{runId:'synthetic-'+action}}});
    await ask('data.artifacts.upsert',{artifact});
    const read=async()=>JSON.stringify(await ask('data.artifacts.get',{id}));
    const bytesBefore=await read(),before=await snapshot();
    verify(bytesBefore&&JSON.parse(bytesBefore)?.metadata?.dktsScope?.pageId===pageId,'missing scope fixture');
    const parent=action==='device_create'?{}:action==='routine_create'?{deviceId:'device-1'}:{routineId:'routine-1'};
    let denial='',receipt;
    try{receipt=await ask('dkts.'+action,{...key(before),...parent,name:'New target',templateId:'dc'});}
    catch(error){denial=error.message;}
    verify(denial.includes('已有记录'),action+' claimed an archived scope '+JSON.stringify({pageId,routineId,receipt,denial}));
    verify(bytesBefore===await read()&&JSON.stringify(before)===JSON.stringify(await snapshot()),'archive or layout changed');
    if(action==='page_create'){
     const denied=await reject(()=>ask('dkts.page_clone',{...key(before),pageId:'page-1'}));
     verify(denied.includes('已有记录')&&bytesBefore===await read()&&JSON.stringify(before)===JSON.stringify(await snapshot()),
      'clone claimed a detached page id');
    }
    if(action==='routine_create'){
     const added=await ask('dkts.page_create',{...key(before),routineId:'routine-1',templateId:'dc'});
     verify(added.pageId==='page-3'&&bytesBefore===await read(),'unrelated page or table affected');
    }
    collisions.push(action);
   }
   await ask('project.switch',{id:now.tabId});
   // Copy an inactive, non-default preset. A real table remains bound only to its source page.
   const tableId='dkts:kxci:synthetic-source';
   await ask('data.artifacts.upsert',{artifact:window.DKDSData.createTable({id:tableId,name:'Synthetic original',
    columns:[{key:'n',name:'n',values:[7,11]}],metadata:{dktsScope:{pageId:d.pageId,routineId:d.routineId}}})});
   const table=async()=>JSON.stringify(await ask('data.artifacts.get',{id:tableId}));
   const original=await table(),parent=await snapshot(),copyArgs={...key(parent),pageId:d.pageId};
   verify(JSON.parse(original).metadata.dktsScope.pageId===d.pageId,'source scope missing');
   await reject(()=>kernel.call('dkts.page_clone',copyArgs,{source:'mcp-resource'}));
   for(const extra of [{tabId:other.tabId},{revision:parent.revision-1},{count:2},{run:true},{templateId:'dc'}])
    await reject(()=>ask('dkts.page_clone',{...copyArgs,...extra}));
   const past=(await ask('history.state')).workspace.past.length;
   await window.nextFixtureTick();
   const cloneRace=await Promise.allSettled([1,2].map(()=>ask('dkts.page_clone',copyArgs)));
   const copies=cloneRace.filter(x=>x.status==='fulfilled').map(x=>x.value);
   verify(copies.length===1&&cloneRace.some(x=>x.reason?.message.includes('revision')),'clone CAS failed');
   const [cloned]=copies,after=await snapshot(),src=parent.pages.findIndex(q=>q.id===d.pageId);
   verify(cloned.sourcePageId===d.pageId&&cloned.pageId===after.pages[src+1].id&&cloned.routineId===d.routineId&&
    cloned.deviceId===d.deviceId&&cloned.templateId==='transfer'&&!cloned.canExecute&&!cloned.hardwareVerified&&
    cloned.revision===parent.revision+1&&cloned.revision===after.revision,'wrong clone identity or ownership');
   verify(shape({...after,pages:after.pages.filter(q=>q.id!==cloned.pageId)})===shape(parent),'clone changed existing setup');
   checkDom(after);
   const preview=await ask('dkts.preview',{pageId:cloned.pageId});
   verify(preview.modelValid&&preview.templateId==='transfer'&&!preview.canExecute,'copy preview');
   const audit=(await ask('commands.history',{limit:128})).find(x=>x.executionId===cloned.executionId);
   verify(audit?.status==='completed'&&audit.source==='studio-'+source&&!audit.replayable&&audit.destructive&&
    audit.parameters.pageId===d.pageId&&audit.parameters.revision===parent.revision,'missing clone audit');
   await reject(()=>ask('commands.replay',{executionId:cloned.executionId}));
   const cloneHistory=await ask('history.state');
   verify(cloneHistory.undoSource==='workspace'&&cloneHistory.workspace.past.length===past+1,'missing or split workspace edit');
   verify(await ask('history.undo')&&shape(await snapshot())===shape(parent)&&original===await table(),'clone undo');
   verify(await ask('history.redo')&&shape(await snapshot())===shape(after)&&original===await table(),'clone redo');
   const encoded=new TextEncoder().encode(format.serializeProject({format:format.FORMAT,schemaVersion:format.SCHEMA_VERSION,plugins:project.serialize()}));
   await ask('project.new',{title:'Copied test round trip'});
   project.restore(format.parseProjectBytes(encoded).project.plugins);
   const loaded=await snapshot();checkDom(loaded);
   verify(loaded.tabId!==parent.tabId&&shape(loaded)===shape(after),'reopen copied test');
   await reject(()=>ask('dkts.page_clone',copyArgs));
   await ask('project.switch',{id:parent.tabId});
   verify((await ask('data.artifacts.list')).length===1&&original===await table(),'clone duplicated or changed table');
   const end=await ask('dkts.status');
   verify(!end.run&&end.connection==='disconnected'&&!end.authorization.active,'unexpected copy side effect');
   const clone={workspaceEdits:cloneHistory.workspace.past.length-past,pageId:cloned.pageId,sourcePageId:d.pageId,templateId:cloned.templateId,undoRedo:true,
    concurrentAccepted:copies.length,originalTableOnly:true,reopenedBytes:encoded.length};
   return {clone,source,dispatch:touch?'kernel.call':'MCP tools/call',steps:all.map(counts),out,restore,history:created.length,stale:true,replayDenied:true,
    rollback:true,concurrentAccepted:1,resourceDenied:true,serializedBytes:bytes.length,restored:true,collisions,
    crossTab:true,remapDenied:true,artifacts:artifacts.length,connection:statusAfter.connection,grant:statusAfter.authorization.active};
  },{root,touch});
  // Exercise the actual project-tree menu and confirmation dialog (no Run action).
  await page.reload({waitUntil:'load'});
  await page.locator(root+' [data-dkts-template-tree]').first().waitFor({state:'attached'});
  const manual=await page.evaluate(async source=>{
   await window.DKDSKernel.call('project.new',{title:'Manual copy fixture'},{source});
   const ask=(id,args={})=>window.DKDSKernel.call('dkts.'+id,args,{source});
   const {tabId,revision}=await ask('device_list');
   const target=await ask('device_create',{tabId,revision,templateId:'bti',name:'Manual fixture'});
   return {pageId:target.pageId,before:await ask('device_list')};
  },result.source);
  const item=page.locator(root+' [data-dkts-page-select="'+manual.pageId+'"] [data-dkts-page-item="true"]');
  if(!await item.isVisible())await page.locator('[data-action-id="dkts-project-toggle"]:visible').first().click();
  await item.waitFor({state:'visible',timeout:2500});
  await item.scrollIntoViewIfNeeded();
  // Scroll dismisses the native menu; finish the real list scroll before opening it.
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  await page.waitForTimeout(350);
  await item.dispatchEvent('contextmenu',{button:2,clientX:120,clientY:190});
  await page.locator('.dkds-context-menu button[data-value="test-copy"]').click({timeout:2000});
  const dialog=page.locator('.dkds-dialog-overlay .dkds-dialog:visible');
  assert.equal(await dialog.locator('input[type=number]').inputValue(),'1');
  await dialog.locator('button.dkds-dialog-action.primary').click();
  await page.waitForFunction(({root,n})=>document.querySelectorAll(root+' [data-dkts-page-select]').length===n,
   {root,n:manual.before.pages.length+1});
  result.manual=await page.evaluate(async({source,before,pageId})=>{
   const ask=(id,args={})=>window.DKDSKernel.call(id,args,{source});
   const after=await ask('dkts.device_list'),origin=before.pages.find(p=>p.id===pageId);
   const copy=after.pages[before.pages.findIndex(p=>p.id===pageId)+1],status=await ask('dkts.status');
   if(copy.id===pageId||copy.templateId!=='bti'||copy.routineId!==origin.routineId||
    status.run||status.connection!=='disconnected'||status.authorization.active)throw Error('manual clone failed');
   const samePages=async target=>JSON.stringify((await ask('dkts.device_list')).pages)===JSON.stringify(target.pages);
   if(!(await ask('history.undo'))||!(await samePages(before))||!(await ask('history.redo'))||!(await samePages(after)))
    throw Error('manual clone identity or undo lost');
   return {sourcePageId:pageId,pageId:copy.id,templateId:copy.templateId,menu:'test-copy',undoRedo:true};
  },{source:result.source,...manual});
  await openTest(page,'time');
  const field=page.locator(root+' [data-dkts-editor] .dkts-time-grid-fields input:not(:disabled)').first();
  result.draftPreserved=await field.evaluate(async(control,source)=>{
   control.focus();
   control.value='1E-';control.dispatchEvent(new Event('input',{bubbles:true}));
   const ask=(id,args={})=>window.DKDSKernel.call('dkts.'+id,args,{source});
   const before=await ask('device_list');
   let error;
   try{await ask('device_create',{name:'Do not overwrite',tabId:before.tabId,revision:before.revision,templateId:'time'});}
   catch(err){error=err.message;}
   try{await ask('page_clone',{tabId:before.tabId,revision:before.revision,pageId:before.pages[0].id});return false;}
   catch(err){if(!err.message.includes('未完成的输入'))return false;}
   try{await ask('page_rename',{tabId:before.tabId,revision:before.revision,pageId:before.pages[0].id,name:'Blocked'});return false;}
   catch(err){if(!err.message.includes('未完成的输入'))return false;}
   const [first,second]=before.pages;
   try{await ask('routine_reorder',{tabId:before.tabId,revision:before.revision,routineId:first.routineId,
    pageId:first.id,anchorPageId:second.id,position:'after'});return false;}
   catch(err){if(!err.message.includes('未完成的输入'))return false;}
   const after=await ask('device_list');
   return !!error?.includes('未完成的输入')&&control.isConnected&&control.value==='1E-'&&JSON.stringify(after)===JSON.stringify(before);
  },result.source);
  assert.equal(result.draftPreserved,true);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {width,height,...result,errors,blocked};
 }finally{await ctx.close();}
}
async function main(){
 if(process.argv.length!==3)throw Error('Usage: node tests/dkts-offline-create-browser.cjs PREVIEW_DIR');
 const host=verifyHost(path.resolve(process.argv[2]));
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-background-networking','--disable-features=Translation','--disable-sync','--disable-breakpad','--no-first-run']});
 try{
  const cases=[];for(const touch of [false,true])cases.push(await check(browser,host,touch));
  console.log(JSON.stringify({chromium:browser.version(),cases},null,2));
 }finally{await browser.close();}
}
module.exports={verifyHost};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});

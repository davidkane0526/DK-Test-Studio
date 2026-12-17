'use strict';
// Same-source local preview only. The desktop uses serialized MCP JSON-RPC;
// the touch viewport uses the real Studio Agent kernel. No network fallback.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {verify}=require('./dkts-offline-replay.cjs');
const {isolate}=require('../tools/verify-4200-layout.cjs');
async function proof(browser,host,source){
 const touch=source==='ai-agent',errors=[],blocked=[];
 const ctx=await browser.newContext({viewport:touch?{width:940,height:627}:{width:1591,height:900},
  hasTouch:touch,isMobile:touch,serviceWorkers:'block',acceptDownloads:false});
 try{
  await isolate(ctx,host,blocked);
  const page=await ctx.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{waitUntil:'load'});
  await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:10000});
  const result=await page.evaluate(async source=>{
   const kernel=window.DKDSKernel,owner='com.dkts.keithley-4200',wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
   const ok=(flag,note)=>{if(!flag)throw Error(note);};
   const denied=async action=>{try{await action();}catch{return;}throw Error('unexpectedly accepted request');};
   let serial=0;
   async function call(id,args={}){
    if(source!=='mcp'||!id.startsWith('dkts.'))return kernel.call(id,args,{source});
    const {result,error}=await window.DKDSMcpRuntime.handle(JSON.stringify({jsonrpc:'2.0',id:++serial,method:'tools/call',
     params:{name:kernel.get(id).mcpName,arguments:args}}));
    if(error||result.isError)throw Error(error?.message||result.content[0].text);
    return result.structuredContent;
   }
   const ask=(name,args={})=>call('dkts.'+name,args);
   const cursor=({tabId,revision})=>({tabId,revision}),list=()=>ask('device_list');
   const snapshot=()=>window.DKDSPlugins.project.serialize()[owner].settings;
   const run=(action,args)=>ask('offline_routine_'+action,args);
   const ref=j=>({tabId:j.basis.tabId,simulationId:j.simulationId});
   const terminal=async j=>{
    for(let i=0;i<150;i++){
     const progress=await run('status',ref(j));
     if(progress.state!=='running')return progress;
     await wait(30);
    }
    throw Error('Stalled fixture');
   };
   for(const name of ['device_edit','device_context','device_annotate','run_data','page_delete','offline_page_get','offline_page_edit','offline_literature_check',
    ...['estimate','begin','status','read','analyze','archive','cancel','list'].map(n=>'offline_routine_'+n)]){
    const t=kernel.get('dkts.'+name);
    ok(t?.mcpName==='dkts_'+name&&!t.network&&!t.filesystem,'unregistered tool: '+name);
   }
   await call('project.new',{title:'Offline synthetic replay'});
   const start=await list();
   const device=await ask('device_create',{...cursor(start),templateId:'dc',name:'Synthetic'});
   const rename={...cursor(device),deviceId:device.deviceId,name:'Synthetic XYZ'};
   await ask('device_edit',rename);await denied(()=>ask('device_edit',rename));
   ok((await list()).devices.at(-1).name===rename.name,'device rename');
   await call('history.undo');ok((await list()).devices.at(-1).name==='Synthetic','device undo');
   await call('history.redo');ok((await list()).devices.at(-1).name===rename.name,'device redo');
   const context=()=>ask('device_context',{deviceId:device.deviceId});
   const note=await ask('device_annotate',{...cursor(await list()),deviceId:device.deviceId,
    fields:{material:'Synthetic only',geometry:'geometry A',limitsNote:'Not a consent token'}});
   ok(!note.canExecute&&!(await context()).limitsAuthorized,'metadata elevated to consent');
   await call('history.undo');ok((await context()).contextVersion===0,'note undo');
   await call('history.redo');ok((await context()).fields.material==='Synthetic only','note redo');
   const r=await ask('routine_create',{...cursor(await list()),deviceId:device.deviceId,name:'Replay',templateId:'output',loops:2});
   const routineId=r.routineId;
   const p=await ask('page_create',{...cursor(r),routineId,templateId:'transfer'});
   const pageId=p.pageId,d='dc.terminals.G.segments.0.stop';
   const pageRequest=async()=>({...cursor(await list()),pageId});
   const runRequest=async()=>({...cursor(await list()),routineId});
   const begin=async(requestId,extra={})=>run('begin',{...await runRequest(),requestId,seed:17,...extra});
   const rejectEdit=await ask('offline_page_edit',{...await pageRequest(),edits:[{path:d,value:211,unit:'V'}]});
   ok(rejectEdit.issue.code==='RANGE'&&(await list()).revision===p.revision,'range accepted');
   const draft=await ask('offline_literature_check',{...await pageRequest(),conditions:[{path:d,value:2,unit:'V',source:'Synthetic §4'}]});
   ok(!draft.readyForFixture&&draft.missing.length>0,'fabricated missing conditions');
   const estimate=await run('estimate',await runRequest());
   ok(estimate.totalPoints===88&&!estimate.hardwareVerified&&!estimate.canExecute&&estimate.estimatedRunTimeS===null,'bad preview');
   const first=await begin('initial',{scenario:'quality'});
   const duplicate=await begin('initial',{scenario:'quality'});
   ok(first.simulationId===duplicate.simulationId,'duplicate simulation');
   const done=await terminal(first);
   ok(done.state==='completed'&&done.processed===88&&done.received===80&&done.quality.compliance===4&&
    done.quality.unknown===4&&done.quality.missing===4&&done.quality.parseErrors===4&&!done.complete,'expected missing and parse errors');
   const read=async j=>run('read',{...ref(j),settingsStage:2,limit:128});
   const prior=await read(first);
   ok(prior.rows.length===88&&prior.rows[3].fixtureIdA===null&&prior.rows[33].pageId===pageId&&prior.rows[44].loop===2,'grid or nulls');
   const fields=await ask('offline_page_get',await pageRequest());
   const conditions=fields.fields.filter(f=>f.active).map(f=>({path:f.path,value:f.path===d?2:f.inputValue,
    ...(f.unit?{unit:f.unit}:{}),source:'Synthetic §4'}));
   const literature={pageId,conditions};
   const paper=await ask('offline_literature_check',{...await pageRequest(),conditions});
   ok(paper.readyForFixture&&paper.plan.points===21&&!paper.sourceVerified,'paper preflight');
   const refused=await begin('not-applied',{literature});
   ok(refused.state==='rejected'&&refused.issue.code==='NOT_APPLIED','paper silently applied');
   const edit=await ask('offline_page_edit',{...await pageRequest(),edits:paper.edits});
   ok(edit.edited&&edit.validation.points===21,'edit did not persist');
   const field=()=>document.querySelector('#dktsKeithley4200Page [data-dkts-parameter-path="G.segments.0.stop"]');
   const current=()=>snapshot().pages.find(t=>t.id===pageId).dc.terminals.G.segments[0].stop;
   ok(current()==='2'&&field()?.value==='2','stale visible field after edit '+field()?.value);
   await call('history.undo');ok(current()==='1'&&field()?.value==='1','parameter undo');
   await call('history.redo');ok(current()==='2'&&field()?.value==='2','parameter redo');
   const second=await begin('rerun',{scenario:'quality',literature});
   ok((await terminal(second)).processed===108,'incomplete rerun');
   const comparison=await run('analyze',{...ref(second),stageIndex:2,compareWith:first.simulationId});
   ok(comparison.models.length===2&&comparison.comparison.matched===11&&comparison.comparison.paired===9&&
     comparison.comparison.sameFixture&&comparison.available===21,'curve pairing');
   const revised=await read(second);
   ok(revised.literature.known.length===conditions.length&&JSON.stringify(await read(first))===JSON.stringify(prior),'prior results altered');
   const artifacts=()=>call('data.artifacts.list');
   ok(!(await artifacts()).length,'simulations wrote to the data store');
   const archiveArgs={...ref(second),comparison:{stageIndex:2,compareWith:first.simulationId}};
   const archived=await run('archive',archiveArgs),id=archived.resultArtifactId;
   ok(id&&id===(await run('archive',archiveArgs)).resultArtifactId&&(await artifacts()).length===1,'archive duplication');
   const audit=(await call('commands.history',{limit:32})).find(r=>r.command.id==='dkts.offline_routine_archive');
   ok(audit?.outputs?.[0]?.artifactId===id&&!audit.replayable,'missing analysis history link');
   const fetchRecord=()=>call('data.artifacts.get',{id});
   const record=await fetchRecord();
   ok(record.kind==='result.analysis'&&record.metadata.synthetic&&!record.metadata.rawInstrumentResponse&&
     JSON.stringify(record.tables[0].rows)===JSON.stringify(revised.rows),'archive mislabel or precision loss');
   ok(record.payload.analysis.comparison.paired===9&&record.tables[2].rows[3].residualA.every(v=>v===null),'lost comparison or filled missing row');
   const archiveBytes=JSON.stringify(record);
   // Verify the native edit transaction cannot delete or rewrite results.
   await wait(5);
   const deleted=await ask('page_delete',await pageRequest());
   ok(deleted.deleted&&!deleted.measurementsDeleted&&!(await list()).pages.some(t=>t.id===pageId),'page not removed');
   await call('history.undo');ok((await list()).pages.some(t=>t.id===pageId),'page delete undo');
   await call('history.redo');ok(!(await list()).pages.some(t=>t.id===pageId),'page delete redo');
   await call('history.undo');ok(archiveBytes===JSON.stringify(await fetchRecord()),'archive changed during edit');
   await ask('routine_edit',{...await runRequest(),loops:100});
   const cancelTarget=await begin('cancel');
   await wait(120);
   const cancelled=await run('cancel',ref(cancelTarget));
   ok(cancelled.state==='cancelled'&&cancelled.processed>0&&cancelled.processed<cancelled.expected,'no partial cancel');
   await wait(160);ok(cancelled.processed===(await run('cancel',ref(cancelTarget))).processed,'late callback');
   const switching=await begin('switch');
   await wait(120);
   await call('project.new',{title:'Unrelated isolated fixture'});
   const other=await list();
   await denied(()=>run('read',ref(switching)));
   ok(!(await run('list',{tabId:other.tabId})).length,'cross-tab exposure');
   await call('project.switch',{id:start.tabId});
   const interrupted=await run('status',ref(switching));
   ok(interrupted.state==='interrupted'&&interrupted.processed>0&&interrupted.processed<interrupted.expected,'lost interrupted data');
   ok(archiveBytes===JSON.stringify(await fetchRecord()),'switch modified saved artifact');
   // Exercise mixed saved programs through the actual editor transactions,
   // not only a module-level fixture. No measurement grant or physical output.
   const request=async()=>({...cursor(await list()),routineId:device.routineId});
   const add=async templateId=>(await ask('page_create',{...await request(),templateId})).pageId;
   const time=await add('time'),retention=await add('retention'),pulse=await add('pulse');
   const match=await ask('validate',{pageId:time,compareHardware:true});
   ok(match.hardwareMatch==='unknown'&&!match.canExecute&&match.modelValid,'offline was reported as verified hardware');
   const mixedPlan=await run('estimate',await request());
   ok(mixedPlan.compiled&&!mixedPlan.instrumentCompiled&&mixedPlan.totalPoints===51,'mixed fixture plan '+JSON.stringify(mixedPlan.issue));
   const simulate=async requestId=>terminal(await run('begin',{...await request(),requestId,scenario:'quality'}));
   const original=await simulate('clock-1');
   const edits=async(pageId,path,value,unit)=>{
    const receipt=await ask('offline_page_edit',{...cursor(await list()),pageId,edits:[{path,value,unit}]});
    ok(receipt.edited&&receipt.validation.instrumentCompiled===false,'editor commit '+path+': '+JSON.stringify(receipt.issue));
   };
   await edits(time,'timing.sampleStepS',0.2,'s');
   await edits(retention,'timing.rateHz',20,'Hz');
   await edits(pulse,'timing.smu.onMs',8,'ms');
   const updated=await simulate('clock-2');
   const timing=await run('read',{...ref(updated),limit:128,settingsStage:4});
   ok(updated.processed===66&&timing.stageSnapshot.profile.onMs===8,'mixed rerun');
   const oldClock=await run('read',{...ref(original),limit:128,settingsStage:4});
   ok(oldClock.stageSnapshot.profile.onMs===5&&oldClock.rows.length===51,'old schedule overwritten');
   const fit=await run('analyze',{...ref(updated),stageIndex:2,compareWith:original.simulationId});
   ok(fit.xUnit==='s'&&fit.models.length===2&&fit.models.every(m=>Number.isFinite(m.slopeAperS)),'time units or models');
   const status=await ask('status');
   ok(!status.run&&status.connection==='disconnected'&&!status.authorization.active,'unexpected measurement or consent');
   // Real project serializer, volatile file handle, no access to user files.
   let file=null;
   const handle={name:'synthetic-closure.dkds.json',async createWritable(){
    return {async write(bytes){file=new File([bytes],handle.name,{type:'application/json'});},async close(){}};
   },async getFile(){return file;}};
   window.showSaveFilePicker=async()=>handle;window.showOpenFilePicker=async()=>[handle];
   const saving=call('project.save');
   for(let i=0;i<20&&document.querySelector('#projectSaveChoiceDialog').classList.contains('hidden');i++)
    await new Promise(resolve=>requestAnimationFrame(resolve));
   document.querySelector('#projectSaveCurrentBtn').click();await saving;
   ok(file?.size>0&&await call('project.open'),'archive reopen failed');
   const reopened=await fetchRecord();
   ok((await context()).fields.material==='Synthetic only','device context did not round-trip');
   ok(JSON.stringify(reopened.tables)===JSON.stringify(record.tables)&&JSON.stringify(reopened.payload)===JSON.stringify(record.payload),
    'saved samples, analysis or setting snapshot mutated');
   ok(!(await run('list',{tabId:(await list()).tabId})).length,'restored auto-run');
   return {source,mixed:[original.processed,updated.processed],deviceRoundTrip:true,timeModels:fit.models.map(m=>m.equation),first:done.processed,rerun:revised.processed,quality:done.quality,matched:comparison.comparison.matched,paired:comparison.comparison.paired,
    models:comparison.models.map(m=>m.equation),cancelledAt:cancelled.processed,interruptedAt:interrupted.processed,
    archiveBytes:file.size,archiveCount:(await artifacts()).length,archiveRoundTrip:true,visibleInput:true,undoRedo:true,grant:false};
  },source);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {...result,errors,blocked};
 }finally{await ctx.close();}
}
async function main(){
 if(process.argv.length!==3)throw Error('Usage: node tests/dkts-offline-routine-browser.cjs PREVIEW_DIR');
 const host=verify(path.resolve(process.argv[2])),{chromium}=require('playwright');
 for(const file of ['offline-parameters.js','offline-routine.js'])assert.deepEqual(fs.readFileSync(path.join(host,'src/plugins/dkts-4200a',file)),fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',file)));
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-background-networking','--disable-features=Translation','--disable-sync','--disable-breakpad','--no-first-run']});
 try{
  const evidence=[];
  for(const source of ['mcp','ai-agent'])evidence.push(await proof(browser,host,source));
  console.log(JSON.stringify({chromium:browser.version(),evidence},null,2));
 }finally{await browser.close();}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});

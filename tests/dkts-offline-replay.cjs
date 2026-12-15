'use strict';
// Test-only handoff: a saved Studio slice goes to an isolated compiler/decoder.
// This is neither a simulator for a physical DUT nor a product execution API.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const owner='com.dkts.keithley-4200',plain=x=>JSON.parse(JSON.stringify(x));
const files=['hardware-capabilities','measurement-plan','kxci-protocol','model','measurement-runtime','kxci-measurement','measurement-data'];
const root=path.resolve(__dirname,'../integrations/dkds-native');
const noTickets=value=>{
 if(!value||typeof value!=='object')return;
 for(const [key,v] of Object.entries(value)){
  assert.ok(!/^(token|runId|planId|grantId|sessionId|lease|authorization)$/i.test(key),'unexpected ticket: '+key);
  noTickets(v);
 }
};
function bench(){
 // No fetch, sockets, bridge, controller or runner. Use only public module
 // methods. Neither createRuntime/prepare/start nor task execution is called.
 const registry=new Map(),window={DKDSPluginModules:{define:(id,k,v)=>registry.set(k,v),require:(id,k)=>registry.get(k)}};
 for(const name of files)vm.runInNewContext(fs.readFileSync(path.join(root,name+'.js'),'utf8'),{window},{filename:name});
 const m=registry.get('model'),k=registry.get('dkts-kxci-measurement'),source=registry.get('measurementRuntime');
 const caps=registry.get('dkts-capabilities'),publisher=registry.get('measurementData');
 function seed(templateId,stop){
  const state=m.addDevice(m.initial(),templateId);
  if(stop===undefined)return state;
  const page=state.pages.at(-1),dc=plain(page.dc);
  dc.terminals[m.dcSummary(page).x].segments[0].stop=String(stop);
  return m.editDc(state,dc);
 }
 function compile(state,pageId,templateId,slotCount=2){
  const s=m.validate(state),page=s.pages.find(p=>p.id===pageId);
  assert.ok(page&&page.kind==='dc'&&!page.stress&&['dc','transfer','output'].includes(templateId)&&
   templateId===m.templateOf(page),'not a supported DC fixture');
  const routine=s.routines.find(r=>r.id===page.routineId);
  assert.equal(routine?.loops,'1','fixture covers one page, not a repeated routine');
  const plan=plain(m.dcSummary(page));
  assert.equal(plan.preset,'optimized');assert.deepEqual(plan.outputs,['Id']);
  const input=source.pageToSweepProgram(page,m,s.smuIntegration);
  assert.equal(input.executionMode,'system');noTickets(input);
  // Minimal, explicitly unverified topology. No identity/rating/approval bits.
  assert.ok([null,1,2].includes(slotCount));
  const inventory=slotCount===null?undefined:{slots:Array.from({length:slotCount},(_,i)=>({family:'SMU',channel:i+1}))};
  const compiled=k.compileSweep(input,{inventory,capabilities:caps});
  noTickets(compiled);
  assert.equal(compiled.physicalVerified,false);assert.equal(compiled.capabilityVerified,false);
  assert.equal(compiled.canExecute,false);
  const system=compiled.system;
  assert.equal(system.cycles,1);assert.equal(system.count,compiled.totalPoints);
  assert.ok(system.count>0&&system.count<=33,'fixture bound');
  assert.equal(system.signals.length,1);
  const sig=system.signals[0];
  assert.equal(sig.role,'drain');assert.equal(sig.quantity,'I');
  assert.deepEqual(plain(system.requestedOutputs),plan.outputs);
  const names={D:'drain',G:'gate'};
  assert.equal(system.xRole,names[plan.x]);assert.equal(system.pRole,plan.p?names[plan.p]:null);
  // Never return the compiled object, device instructions, native row source
  // labels or raw readings. Only a source-marked diagnostic may escape.
  Object.freeze(plan.outputs);Object.freeze(plan);
  const shape=Object.freeze({deviceId:routine.deviceId,routineId:page.routineId,pageId,templateId,
   mode:'offline-fixture',scope:'one-page-one-cycle',synthetic:true,hardwareVerified:false,
   canExecute:false,plan,expected:system.count,x:system.xValues.length,p:system.pValues.length});
  function replay({times,values}){
   assert.ok([times,values].every(s=>typeof s==='string'&&s.length<=512),'fixture input bound');
   const columns={[system.timestamp]:k.parseSystemValues(times),[sig.name]:k.parseSystemValues(values)};
   const valid=k.acquiredColumnPrefix(system,columns),native=k.systemRows(system,valid,1,0);
   const samples=Array.from(native,row=>{
    assert.equal(row.xVoltageV,undefined,'an Id-only read must not invent measured X voltage');
    if(plan.p)assert.equal(row.pVoltageV,undefined,'an Id-only read must not invent measured P voltage');
    return {index:row.sequence,timeS:row.timeS,fixtureIdA:row.drainCurrentA,status:row.measurementStatus};
   });
   const result={...shape,received:samples.length,missing:shape.expected-samples.length,
    coverage:samples.length===shape.expected?'all-fixture-points':'fixture-prefix',samples};
   noTickets(result);return Object.freeze(result);
  }
  return {shape,replay};
 }
 function handoff(state,receipt){
  noTickets(receipt);
  const {created,deviceId,routineId,pageId,templateId,canExecute,hardwareVerified}=receipt;
  assert.ok(created===true&&canExecute===false&&hardwareVerified===false,'not an offline creation receipt');
  // IDs alone are project-local. The browser also checks its tab and revision
  // before passing this single, in-memory project to the fixture.
  assert.ok(state.routines.some(r=>r.id===routineId&&r.deviceId===deviceId)&&
   state.pages.some(p=>p.id===pageId&&p.routineId===routineId),'fixture ownership mismatch');
  return compile(state,pageId,templateId);
 }
 function rejectPublication(result){
  const forbidden=()=>assert.fail('synthetic data entered the real table writer');
  const ctx={data:{model:{createTable:forbidden},artifacts:{publish:forbidden}}};
  // Explicitly synthetic projection, never native decoder rows.
  assert.throws(()=>publisher.publishRun(ctx,{serial:'fixture-only',runId:'fixture-only',runState:'completed',
   rows:result.samples.map(row=>({...row,source:'offline-fixture'}))}),/synthetic/);
 }
 return {seed,compile,handoff,rejectPublication};
}
// Arbitrary parser test vectors, not a device response or a physical model.
function frame(n){
 assert.ok(Number.isInteger(n)&&n>0&&n<=34);
 const make=fn=>Array.from({length:n},(_,i)=>fn(i)).join(',');
 return {times:make(i=>((i+1)/100).toFixed(2)),values:make(i=>(i===1?'C':i===2?'':'N')+(i+1)+'E-8')};
}
function verify(preview){
 const pin=require('../tools/dkds-pin.json'),manifest=JSON.parse(fs.readFileSync(path.join(preview,'PREVIEW-MANIFEST.json')));
 assert.equal(manifest.dkds.commit,pin.commit);assert.equal(manifest.dkds.sourceTreeSha256,pin.sourceTreeSha256);
 assert.equal(manifest.dkds.verified,true);assert.equal(manifest.dkts.nativePluginId,owner);
 for(const key of ['hardwareOutput','realKxciMeasurement','realInstrumentConnection','automaticUpdates','electronIpc'])
  assert.equal(manifest.preview[key],false);
 const host=path.join(preview,'host');
 for(const file of [...files,'plugin','ai-workflow'])
  assert.deepEqual(fs.readFileSync(path.join(host,'src/plugins/dkts-4200a',file+'.js')),fs.readFileSync(path.join(root,file+'.js')),file);
 return host;
}
async function browserProof(browser,host,source){
 const {isolate}=require('../tools/verify-4200-layout.cjs');
 const touch=source==='ai-agent',blocked=[],errors=[];
 const context=await browser.newContext({viewport:touch?{width:940,height:627}:{width:1591,height:900},
  hasTouch:touch,isMobile:touch,serviceWorkers:'block',acceptDownloads:false});
 try{
  await isolate(context,host,blocked);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4200/src/index.html'+(touch?'?reactNative=1':''),{waitUntil:'load'});
  await page.locator('#dktsKeithley4200Page [data-dkts-template-tree]').first().waitFor({state:'attached',timeout:9000});
  const packet=await page.evaluate(async({owner,source})=>{
   const kernel=window.DKDSKernel;
   let id=0;
   const ask=async(key,args={})=>{
    if(source!=='mcp'||!key.startsWith('dkts.'))return kernel.call(key,args,{source});
    const reply=await window.DKDSMcpRuntime.handle(JSON.stringify({id:++id,jsonrpc:'2.0',method:'tools/call',
     params:{name:kernel.get(key).mcpName,arguments:args}}));
    if(reply.error||reply.result.isError)throw Error(reply.error?.message||reply.result.content[0].text);
    return reply.result.structuredContent;
   };
   const cursor=({tabId,revision})=>({tabId,revision});
   await ask('project.new',{title:'Synthetic compiler handoff'});
   const initial=await ask('dkts.device_list');
   const d=await ask('dkts.device_create',{...cursor(initial),name:'Fixture A',templateId:'transfer'});
   const r=await ask('dkts.routine_create',{...cursor(d),deviceId:d.deviceId,name:'Fixture B',templateId:'dc'});
   const p=await ask('dkts.page_create',{...cursor(r),routineId:r.routineId,templateId:'output'});
   const previews=[],saved=()=>window.DKDSPlugins.project.serialize()[owner].settings;
   const snapshot=JSON.stringify(saved()),tool=kernel.get('dkts.offline_compile');
   if(!tool?.readOnly||tool.destructive||tool.mcpName!=='dkts_offline_compile'||
    kernel.list({readOnly:true,id:tool.id}).length!==1)throw Error('bad offline tool metadata');
   for(const receipt of [d,r,p]){
    const pageId=receipt.pageId,preview=await ask('dkts.preview',{pageId});
    const compiled=await ask('dkts.offline_compile',{...cursor(p),pageId});
    previews.push({receipt,preview,compiled});
   }
   for(const args of [{...cursor(r),pageId:r.pageId},{...cursor(p),pageId:p.pageId,inventory:{slots:[]}}]){
    let rejected=false;
    try{await ask('dkts.offline_compile',args);}catch{rejected=true;}
    if(!rejected)throw Error('accepted a stale cursor or injected inventory');
   }
   if(snapshot!==JSON.stringify(saved()))throw Error('offline compiler mutated the project');
   const current=await ask('dkts.device_list'),format=window.DKDSProjectFormat;
   const serialized=format.serializeProject({format:format.FORMAT,schemaVersion:format.SCHEMA_VERSION,
    plugins:{[owner]:{settings:window.DKDSPlugins.project.serialize()[owner].settings}}});
   const state=format.parseProjectBytes(new TextEncoder().encode(serialized)).project.plugins[owner].settings;
   const chain=[initial,d,r,p];
   if(chain.some((c,i)=>c.tabId!==current.tabId||c.revision!==initial.revision+i)||
    current.revision!==p.revision||initial.pages.length!==2||current.pages.length!==5)throw Error('stale handoff');
   if(d.deviceId!==r.deviceId||r.deviceId!==p.deviceId||d.routineId===r.routineId||
    p.routineId!==r.routineId||new Set([d.pageId,r.pageId,p.pageId]).size!==3)throw Error('incorrect ownership');
   // Use the same saved DC and output pages; no transferred plan or caller
   // loop count. Keep the original one-page packet above for parser checks.
   const key='dkts.offline_routine_compile',spec=kernel.get(key);
   if(!spec?.readOnly||spec.destructive||spec.mcpName!=='dkts_offline_routine_compile'||
    kernel.list({readOnly:true,id:spec.id}).length!==1)throw Error('bad routine tool metadata');
   const first={...cursor(current),routineId:r.routineId};
   const once=await ask(key,first),unsupported=await ask(key,{...first,routineId:initial.routines[0].id});
   if(unsupported.compiled!==false||unsupported.issue?.stageIndex!==2||unsupported.issue.code!=='UNSUPPORTED'||
    'stages' in unsupported||'totalPoints' in unsupported)throw Error('unsupported stage yielded a partial routine');
   if(snapshot!==JSON.stringify(saved()))throw Error('routine compiler mutated settings');
   const moved=await ask('dkts.routine_reorder',{...first,pageId:p.pageId,anchorPageId:r.pageId,position:'before'});
   const changed=await ask('dkts.routine_edit',{...cursor(moved),routineId:r.routineId,loops:3});
   const edited=JSON.stringify(saved()),request={...cursor(changed),routineId:r.routineId};
   for(const args of [first,{...request,loops:5},{...request,stages:[]}]){
    let rejected=false;
    try{await ask(key,args);}catch{rejected=true;}
    if(!rejected)throw Error('stale or caller-supplied sequence accepted');
   }
   const repeated=await ask(key,request);
   if(edited!==JSON.stringify(saved()))throw Error('repeat mutated settings');
   return {state,previews,cursor:cursor(current),lastCursor:cursor(changed),routine:{once,repeated,unsupported}};
  },{owner,source});
  const lab=bench(),out=[];
  for(const {receipt,preview,compiled} of packet.previews){
   assert.equal(preview.mode,'offline-model');assert.equal(preview.source,'saved-page');
   assert.equal(preview.hardwareVerified,false);assert.equal(preview.canExecute,false);
   assert.equal(preview.modelValid,true);assert.equal(preview.templateId,receipt.templateId);noTickets(preview);
   assert.equal(preview.estimatedRunTimeS,null);
   const proof=lab.handoff(packet.state,receipt);
   assert.deepEqual(proof.shape.plan,preview.plan);
   noTickets(compiled);
   assert.equal(compiled.mode,'offline-compile');assert.equal(compiled.compiled,true);
   assert.equal(compiled.syntheticTopology,true);assert.equal(compiled.canExecute,false);assert.equal(compiled.hardwareVerified,false);
   assert.deepEqual(compiled.basis,{...packet.cursor,savedPageId:receipt.pageId});
   assert.equal(compiled.points,proof.shape.expected);assert.equal(compiled.templateId,receipt.templateId);
   assert.deepEqual([compiled.x.points,compiled.p?.points??0],[proof.shape.x,proof.shape.p]);
   assert.deepEqual([compiled.x.terminal,compiled.p?.terminal??null,compiled.outputs],
    [preview.plan.x,preview.plan.p,preview.plan.outputs]);
   const full=proof.replay(frame(proof.shape.expected)),prefix=proof.replay(frame(3));
   assert.equal(full.missing,0);assert.equal(prefix.received,3);assert.ok(prefix.missing>0);
   lab.rejectPublication(full);lab.rejectPublication(prefix);
   out.push({...proof.shape,offlineCompile:{mode:compiled.mode,points:compiled.points,x:compiled.x,p:compiled.p,fixed:compiled.fixed},
    full:full.received,prefix:prefix.received,missing:prefix.missing,publicationRejected:true});
  }
  const {once,repeated,unsupported}=packet.routine;
  const dc=packet.previews[1],output=packet.previews[2];
  for(const [report,order,loops,pointTotal] of [[once,[dc,output],1,44],[repeated,[output,dc],3,132]]){
   noTickets(report);assert.equal(report.compiled,true);assert.equal(report.hardwareVerified,false);
   assert.equal(report.canExecute,false);assert.equal(report.syntheticTopology,true);
   assert.equal(report.pointsPerLoop,44);assert.equal(report.totalPoints,pointTotal);assert.equal(report.loops,loops);
   assert.deepEqual(report.stages,order.map(({receipt,compiled},i)=>({index:i+1,savedPageId:receipt.pageId,
    templateId:receipt.templateId,points:compiled.points})));
  }
  noTickets(unsupported);
  const after=await page.evaluate(async({cursor,source})=>{
   const ask=(id,args={})=>window.DKDSKernel.call(id,args,{source});
   const s=await ask('dkts.status'),layout=await ask('dkts.device_list'),history=await ask('commands.history',{limit:128});
   const reads=history.filter(r=>r.command.id==='dkts.offline_compile');
   if(reads.filter(r=>r.status==='completed').length!==3||
    reads.some(r=>r.replayable||r.destructive||r.outputs.length||r.arguments.inventory))throw Error('unexpected compile history');
   const routines=history.filter(r=>r.command.id==='dkts.offline_routine_compile');
   if(routines.filter(r=>r.status==='completed').length!==3||
    routines.some(r=>r.replayable||r.destructive||r.outputs.length))throw Error('unexpected routine history');
   return {offline:s.connection==='disconnected',idle:!s.run,grant:!!s.authorization.active,
    sameCursor:cursor.tabId===layout.tabId&&cursor.revision===layout.revision,
    artifacts:(await ask('data.artifacts.list')).length,
    writes:history.filter(row=>row.command.id.startsWith('dkts.')&&row.destructive).map(r=>r.command.id).sort()};
  },{cursor:packet.lastCursor,source});
  assert.deepEqual(after,{offline:true,idle:true,grant:false,sameCursor:true,artifacts:0,
   writes:['dkts.device_create','dkts.page_create','dkts.routine_create','dkts.routine_edit','dkts.routine_reorder']});
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  return {source,out,routine:packet.routine,after,blocked,errors};
 }finally{await context.close();}
}
async function main(){
 if(process.argv.length!==3)throw Error('Usage: node tests/dkts-offline-replay.cjs PREVIEW_DIR');
 const host=verify(path.resolve(process.argv[2])),{chromium}=require('playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.DKTS_CHROMIUM||undefined,
  args:['--disable-background-networking','--disable-features=Translation','--disable-sync','--disable-breakpad','--no-first-run']});
 try{
  const evidence=[];
  for(const source of ['mcp','ai-agent'])evidence.push(await browserProof(browser,host,source));
  console.log(JSON.stringify({chromium:browser.version(),evidence},null,2));
 }finally{await browser.close();}
}
module.exports={bench,frame,verify};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});

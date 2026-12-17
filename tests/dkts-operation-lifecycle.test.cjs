'use strict';
// Safety controls and lifecycle at the actual Domain Command boundary. No
// socket, transport, live resource, browser profile or external credentials.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native');
function fixture(){
 const modules=new Map(),commands=new Map(),events=[],timers=[],calls=[];
 const window={DKDSPluginModules:{define:(id,name,api)=>modules.set(name,api)}};
 let now=1700000000000;
 class Clock extends Date{static now(){return now;}}
 for(const file of ['model','ai-workflow'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,file+'.js'),'utf8'),{window,console:{warn:()=>{}},Date:Clock},{filename:file});
 const model=modules.get('model'),a={id:'A',history:{}},b={id:'B',history:{}};
 const s={status:{connection:{phase:'connected',sessionId:'fixture-session',identity:{serial:'fake-serial',version:'F'},
  inventory:{slots:[{family:'SMU'}]}},run:{running:false}},project:a,state:model.validate(model.initial()),approval:true};
 const ctx={project:{current:()=>s.project,capture:()=>{}},events:{emit:(id,data)=>events.push({id,data})},
  commands:{register:(id,handler,meta)=>commands.set(id,{handler,meta})},
  capabilities:{register:(id,cap)=>s.cap=cap},
  state:{create(initial){a.log=structuredClone(initial);b.log=structuredClone(initial);
   return {get:()=>s.project.log,patch:patch=>Object.assign(s.project.log,patch)};}},
  ui:{dom:{timeout:(tick,ms)=>{const handle={tick,ms};timers.push(handle);return ()=>{handle.cancelled=true;};}}}};
 const start=(p)=>{
  calls.push('start');if(s.fault)throw Error('launch uncertain');
  const runId='fixture-'+calls.length;
  Object.assign(s.status,{runId,run:{running:true,state:'running'},activeProjectRun:true,runInfo:{pageId:p.id,routineId:p.routineId}});
  flow.recordStart(s.status);return {runId};
 };
 const prepare=()=>{calls.push('prepare');return {ready:true,canExecute:!s.blocked,pointCount:5,reason:s.blocked?'blocked':''};};
 const runtime={status:()=>s.status,prepare,prepareRoutine:prepare,start,startRoutine:pages=>start(pages[0]),
  stop:()=>{calls.push('stop');s.status.run.running=false;}};
 const flow=modules.get('aiWorkflow').create(ctx,{model,runtime,state:()=>s.state,
  refresh:()=>{if(s.uiFault)throw Error('display unavailable');},protection:()=>s.protection,confirmGrant:x=>{s.review=x;return s.approval;},
  save:next=>{s.state=model.validate(next);}});
 const call=(id,args={},source='studio-ai-agent')=>commands.get('dkts.'+id).handler(args,{source,executionId:'native'});
 const grant=(runs=2)=>s.cap.methods.authorize({runs,minutes:1});
 const finish=(shutdown='commands-sent',state='completed')=>{
  s.status.run={running:false,state,shutdown};
  const event={...s.status,published:{artifactId:'dkts:kxci:'+s.status.runId},commandTrace:[{command:'fixture'}]};
  flow.recordFinish(event);return event;
 };
 return {a,b,ctx,flow,s,events,calls,timers,commands,grant,call,finish,advance:ms=>{now+=ms;}};
}
const pageId='page-1',target={pageId,requestId:'job-1'};
test('operation provider is metadata-only, same registered Domain Commands and all lifecycle roles',()=>{
 const {s,commands,calls}=fixture(),index=s.cap.metadata.operationProvider,tools=s.cap.methods.tools();
 assert.equal(index.schema,1);const roles=new Set(),ids=new Set();
 for(const {id,role} of index.operations){
  assert.ok(!ids.has(id));ids.add(id);roles.add(role);
  const op=commands.get(id).meta.domainCommand,tool=tools.find(t=>t.id===id);
  assert.equal(op.inputSchema,tool.inputSchema);assert.equal(op.replayable,false);
 }
 for(const role of 'identity session schema validate preview plan start status stop event result error'.split(' '))assert.ok(roles.has(role),role);
 assert.deepEqual(calls,[]);
});
test('native approval binds one saved recipe including expert settings; race, cancel, stale plan and session rejected',async()=>{
 const {s,call,calls,grant,flow}=fixture();
 s.approval=false;assert.equal(await grant(),false);assert.equal(flow.grantStatus().active,false);
 let resolve;s.approval=new Promise(r=>{resolve=r;});
 const pending=grant();s.state.pages[0].dc.terminals.D.limitI='0.002';resolve(true);
 await assert.rejects(pending,e=>e.code==='STALE_APPROVAL');
 s.approval=true;const old=call('plan',{pageId});await grant();
 assert.equal(s.review.device.id,s.state.activeDeviceId);
 s.protection={range:'changed'};
 assert.throws(()=>call('start',target),e=>e.code==='OUTSIDE_APPROVAL');
 s.protection=undefined;s.state.pages[0].dc.terminals.D.limitI='0.004';
 assert.throws(()=>call('start',target),e=>e.code==='OUTSIDE_APPROVAL');
 await grant();assert.throws(()=>call('start',{planId:old.id}),e=>e.code==='STALE_PLAN');
 s.status.connection.inventory.slots[0].family='changed';
 assert.throws(()=>call('start',target),e=>e.code==='OUTSIDE_APPROVAL');
 s.status.connection.sessionId='replaced';assert.throws(()=>call('start',target),/重新授权/);
 assert.equal(flow.grantStatus().active,false);assert.equal(calls.includes('start'),false);
});
test('no double start or duplicate event, even if a late old completion follows the next run',async()=>{
 const {s,call,calls,grant,flow,finish,a,events}=fixture();await grant();
 s.cap.methods.conversation();
 const req={...target,continueOnFinish:true},one=call('start',req);
 assert.equal(call('start',req).runId,one.runId);
 assert.throws(()=>call('start',req,'studio-mcp'),e=>e.code==='REQUEST_CONFLICT');
 const event=finish('checked-on-instrument');flow.recordFinish(event);
 assert.equal(events.filter(e=>e.id==='studio:ai-run-finished').length,1);
 assert.equal(a.log.runs.length,1);
 assert.equal(call('run_record',{runId:one.runId}).shutdownEvidence,'confirmed');
 assert.throws(()=>call('start',{pageId,continueOnFinish:true}),e=>e.code==='ALREADY_STARTED');
 const two=call('start',{pageId,requestId:'job-2'});
 flow.recordFinish(event);finish('commands-sent');
 assert.equal(call('start',req).replayed,true);
 assert.equal(a.log.runs.length,2);assert.equal(a.log.runs[1].id,two.runId);
 const diagnostics=call('run_diagnostics',{runId:two.runId});
 assert.equal(diagnostics.issues[0].code,'SHUTDOWN_UNKNOWN');assert.equal(diagnostics.canExecute,false);
 assert.equal(a.log.runs[1].shutdownEvidence,'unknown');assert.equal(flow.grantStatus().active,false);
 assert.equal(calls.filter(c=>c==='start').length,2);
});
test('timeout stops first, interrupted launch is not retried, and explicit stop revokes authorization',async()=>{
 const {s,call,calls,grant,flow,finish,timers,advance}=fixture();await grant();
 const active=call('start',target);advance(60001);timers[0].tick();
 assert.equal(calls.at(-1),'stop');assert.equal(flow.grantStatus().active,false);
 finish('unconfirmed','stopped');assert.equal(call('run_record',{runId:active.runId}).state,'stopped');
 await grant();s.fault=true;
 const failed={pageId,requestId:'interrupted'};
 assert.throws(()=>call('start',failed),/launch uncertain/);assert.equal(calls.at(-1),'stop');
 assert.throws(()=>call('start',failed),e=>e.code==='START_UNCERTAIN');
 s.fault=false;await grant();const next=call('start',{pageId,requestId:'next'});
 call('stop',{runId:next.runId});assert.equal(calls.at(-1),'stop');assert.equal(flow.grantStatus().active,false);
});
test('project switch invalidates AI lease; late AI and manual results return only to originating journal',async()=>{
 const {s,call,calls,grant,flow,finish,a,b}=fixture();await grant();
 const ai=call('start',target);
 s.project=b;flow.invalidateAuthorization();assert.equal(calls.at(-1),'stop');
 finish('checked-on-instrument');assert.equal(b.log.runs.length,0);
 s.project=a;flow.flush();assert.equal(a.log.runs[0].id,ai.runId);
 flow.recordStart({runId:'manual',runInfo:{pageId,routineId:'routine-1'}});
 s.project=b;flow.recordFinish({runId:'manual',run:{state:'stopped',shutdown:'failed'},publicationDeferred:true});
 assert.equal(b.log.runs.length,0);s.project=a;flow.flush();
 const restored={runId:'manual',published:{artifactId:'manual-id'}};
 flow.recordRestore(restored);flow.recordRestore(restored);
 assert.equal(a.log.runs.length,2);assert.equal(a.log.runs[1].source,'manual');
 assert.equal(a.log.runs[1].shutdownEvidence,'failed');assert.equal(a.log.runs[1].artifactIds[0],'manual-id');
 assert.equal(flow.grantStatus().active,false);
});
test('editing through the live endpoint cannot reparent tests or write into inherited or sparse paths',()=>{
 const {s,call}=fixture(),before=JSON.stringify(s.state);
 for(const key of ['routineId','dc..terminals.D','dc.terminals.D.segments.length','dc.terminals.D.segments.01.stop','dc.constructor','dc.__proto__.x'])
  assert.throws(()=>call('page_edit',{pageId,set:{[key]:'bad'}}));
 assert.equal(JSON.stringify(s.state),before);
});

test('a failed display refresh cannot suppress the physical stop request or attach a failed result to a new project',async()=>{
 const {s,flow,grant,call,finish,calls}=fixture();
 await grant();const id=call('start',target).runId;
 s.uiFault=true;flow.invalidateAuthorization();
 assert.equal(calls.at(-1),'stop');assert.equal(flow.grantStatus().active,false);
 finish('failed','failed');
 assert.equal(call('run_diagnostics',{runId:id}).issues[0].code,'SHUTDOWN_FAILED');
});

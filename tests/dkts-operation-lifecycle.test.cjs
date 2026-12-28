'use strict';
// Safety controls and lifecycle at the actual Domain Command boundary. No
// socket, transport, live resource, browser profile or external credentials.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native');
function fixture(promptOnStart=false){
 const modules=new Map(),commands=new Map(),events=[],timers=[],calls=[];
 const window={DKDSPluginModules:{define:(id,name,api)=>modules.set(name,api)}};
 let now=1700000000000;
 class Clock extends Date{static now(){return now;}}
 for(const file of ['model','ai-workflow'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,file+'.js'),'utf8'),{window,console:{warn:()=>{}},Date:Clock},{filename:file});
 const model=modules.get('model'),a={id:'A',history:{}},b={id:'B',history:{}};
 const s={status:{connection:{phase:'connected',sessionId:'fixture-session',identity:{serial:'fake-serial',version:'F'},
  inventory:{slots:[{family:'SMU'}]}},run:{running:false,state:'idle'},saving:false,closing:false,shutdownUnknown:false},project:a,state:model.validate(model.initial()),approval:true};
 const ctx={project:{current:()=>s.project,capture:()=>{if(s.captureFault)throw Error('fixture capture failure');if(s.captureSilentlySkipped)return;s.project.durable=structuredClone(s.project.log);s.project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':structuredClone(s.project.durable)}};}},events:{emit:(id,data)=>events.push({id,data})},
  commands:{register:(id,handler,meta)=>commands.set(id,{handler,meta})},
  capabilities:{register:(id,cap)=>s.cap=cap},
  state:{create(initial){a.log??=structuredClone(initial);b.log??=structuredClone(initial);
   return {get:()=>s.project.log,snapshot:()=>structuredClone(s.project.log),patch:patch=>Object.assign(s.project.log,patch)};}},
  ui:{dom:{timeout:(tick,ms)=>{const handle={tick,ms};timers.push(handle);return ()=>{handle.cancelled=true;};}}}};
 const start=(p)=>{
  calls.push('start');if(s.fault)throw Error('launch uncertain');
  const runId='fixture-'+calls.length;
  Object.assign(s.status,{runId,run:{running:true,state:'running'},activeProjectRun:true,runInfo:{pageId:p.id,routineId:p.routineId}});
  flow.recordStart(s.status);return {runId};
 };
 const prepare=()=>{calls.push('prepare');return {ready:true,canExecute:!s.blocked,pointCount:5,reason:s.blocked?'blocked':''};};
 const runtime={status:()=>s.status,hotUpdateHeld:()=>s.held===true,prepare,prepareRoutine:prepare,start,startRoutine:pages=>start(pages[0]),
  stop:()=>{calls.push('stop');s.status.run.running=false;}};
 const createFlow=()=>modules.get('aiWorkflow').create(ctx,{model,runtime,promptOnStart,state:()=>s.state,standingSerial:()=>s.savedSerial,clearStanding:()=>{s.savedSerial='';},
  hasSavedInstrument:()=>s.savedConnection===true,connectSaved:async()=>{
   calls.push('connect-saved');
   s.status.connection={...s.status.connection,phase:'connected',identity:{serial:'fake-serial'}};
   return {alreadyConnected:false};
  },
  refresh:()=>{if(s.uiFault)throw Error('display unavailable');},protection:()=>s.protection,confirmGrant:x=>{s.review=x;return s.approval;},
  canRetireHotHistory:()=>s.archivePending!==true,save:next=>{s.state=model.validate(next);}});
 let flow=createFlow();
 const reload=()=>{s.project.log=structuredClone(s.project.durable??s.project.log);flow=createFlow();return flow;};
 const call=(id,args={},source='studio-ai-agent')=>commands.get('dkts.'+id).handler(args,{source,executionId:'native'});
 const grant=(runs=2)=>s.cap.methods.authorize({runs,minutes:1});
 const finish=(shutdown='commands-sent',state='completed')=>{
  s.status.run={running:false,state,shutdown,totalRows:s.finishRows??0};
  const event={...s.status,rows:s.finishRows??0,published:{artifactId:'dkts:kxci:'+s.status.runId},commandTrace:[{command:'fixture'}]};
  flow.recordFinish(event);return event;
 };
 return {a,b,ctx,get flow(){return flow;},reload,s,events,calls,timers,commands,grant,call,finish,advance:ms=>{now+=ms;}};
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
 assert.equal(diagnostics.issues[0].code,'SHUTDOWN_COMMANDS_SENT');assert.equal(diagnostics.canExecute,false);assert.equal(diagnostics.manualShutdownCheckRequired,false);
 assert.equal(a.log.runs[1].shutdownEvidence,'unknown');assert.equal(flow.grantStatus().active,false);
 assert.equal(calls.filter(c=>c==='start').length,2);
});
test('unlimited MCP grants survive ordinary commands-sent without claiming physical readback or chaining',async()=>{
 const {a,s,call,calls,flow,finish,events}=fixture();
 await s.cap.methods.authorize({runs:null,minutes:null});
 s.cap.methods.conversation();
 const first=call('start',{...target,continueOnFinish:true},'studio-mcp');
 finish('commands-sent');
 const row=call('run_record',{runId:first.runId},'studio-mcp');
 assert.equal(row.shutdownEvidence,'unknown');
 assert.equal(row.continuation,false);
 assert.equal(flow.grantStatus().active,true);
 assert.equal(flow.grantStatus().remaining,null);
 assert.equal(flow.grantStatus().expiresAt,null);
 const second=call('start',{pageId,requestId:'job-2',continueOnFinish:true},'studio-ai-agent');
 finish('commands-sent');
 assert.equal(events.filter(e=>e.id==='studio:ai-run-finished').length,0);
 assert.equal(a.log.runs[1].id,second.runId);
 assert.equal(flow.grantStatus().active,true);
 assert.equal(calls.filter(c=>c==='start').length,2);
});
test('a normal manual run leaves an existing grant untouched and does not spend it',async()=>{
 const {s,call,flow,finish}=fixture();
 await s.cap.methods.authorize({runs:2,minutes:null});
 s.status.runId='manual-fixture';
 flow.recordStart(s.status);finish('commands-sent');
 assert.equal(flow.grantStatus().remaining,2);
 call('start',target,'studio-mcp');finish('commands-sent');
 assert.equal(flow.grantStatus().remaining,1);
});
test('a real shutdown interlock still blocks use even if a terminal receipt claimed commands sent',async()=>{
 const {s,call,calls,flow,finish}=fixture();
 await s.cap.methods.authorize({runs:null,minutes:null});
 call('start',target,'studio-mcp');
 s.status.shutdownUnknown=true;
 finish('commands-sent');
 assert.equal(flow.grantStatus().active,false);
 assert.throws(()=>call('start',{pageId,requestId:'next'},'studio-mcp'));
 assert.equal(calls.filter(c=>c==='start').length,1);
});
test('a failed shutdown, finite exhaustion and explicit revocation still end the grant',async()=>{
 for(const [remaining,shutdown,state] of [[null,'failed','failed'],[null,'unconfirmed','completed'],[1,'commands-sent','completed']]){
  const {s,call,flow,finish}=fixture();
  await s.cap.methods.authorize({runs:remaining,minutes:null});
  call('start',target,'studio-mcp');
  finish(shutdown,state);
  assert.equal(flow.grantStatus().active,false);
 }
 const {s,call,flow,finish}=fixture();
 await s.cap.methods.authorize({runs:null,minutes:null});
 call('start',target,'studio-mcp');finish('commands-sent');
 flow.revoke();assert.equal(flow.grantStatus().active,false);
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

test('MCP status separates consent from the physical interlock and never starts a test',async()=>{
 const {s,call,calls,finish}=fixture();
 const status=()=>call('status',{},'studio-mcp');
 assert.equal(status().nextRun.blocker,'NOT_AUTHORIZED');
 s.status.connection.phase='disconnected';
 assert.equal(status().nextRun.blocker,'DISCONNECTED');
 s.status.connection.phase='connected';
 await s.cap.methods.authorize({runs:null,minutes:null});
 assert.equal(status().nextRun.blocker,null);
 assert.equal(status().nextRun.requiresPreflight,true);
 assert.deepEqual(calls,[]);
 call('start',target,'studio-mcp');
 assert.equal(status().nextRun.blocker,'BUSY');
 finish('commands-sent');
 assert.equal(status().run.shutdownEvidence,'unknown');
 assert.equal(status().nextRun.manualShutdownCheckRequired,false);
 assert.equal(status().authorization.active,true);
 assert.equal(status().nextRun.blocker,null);
 s.status.shutdownUnknown=true;
 assert.equal(status().nextRun.blocker,'SHUTDOWN_INTERLOCK');
 assert.equal(status().nextRun.manualShutdownCheckRequired,true);
 assert.equal(call('run_diagnostics',{runId:s.status.runId}).manualShutdownCheckRequired,true);
 assert.equal(status().authorization.active,true);
 assert.throws(()=>call('start',{pageId,requestId:'new'},'studio-mcp'),/关断未确认/);
 assert.equal(calls.filter(c=>c==='start').length,1);
});

const afterDialog=()=>new Promise(resolve=>setImmediate(resolve));
test('first MCP start opens one local approval; approval resumes the original request exactly once',async()=>{
 const {s,flow,call,calls,finish,advance}=fixture(true);
 let accept,dialogs=0;
 s.approval={then(resolve){++dialogs;accept=resolve;}};
 assert.equal(call('status').nextRun.startCanPromptForApproval,true);
 const first=call('start',target,'studio-mcp');
 assert.equal(first.approval,'pending');
 assert.equal(call('status').nextRun.blocker,'APPROVAL_PENDING');
 assert.equal(call('start',target,'studio-mcp').approval,'pending');
 assert.throws(()=>call('start',{...target,requestId:'rival'},'studio-mcp'),e=>e.code==='APPROVAL_PENDING');
 await afterDialog();assert.equal(dialogs,1);assert.equal(calls.filter(x=>x==='start').length,0);
 accept(true);await afterDialog();
 assert.equal(call('start',target,'studio-mcp').replayed,true);
 assert.equal(flow.grantStatus().scope,'instrument');assert.equal(flow.grantStatus().remaining,null);
 finish();advance(10*60*60*1000);
 const r2=structuredClone(s.state.routines[0]),p2=structuredClone(s.state.pages[0]);
 r2.id='routine-other';p2.id='page-other';p2.routineId=r2.id;
 s.state.routines.push(r2);s.state.pages.push(p2);
 const connection=s.status.connection;
 s.status.connection={phase:'disconnected'};flow.connectionChanged();
 assert.equal(call('status').nextRun.blocker,'DISCONNECTED');
 s.status.connection={...connection,sessionId:'new-session'};flow.connectionChanged();
 assert.equal(flow.grantStatus().active,true);
 call('start',{pageId:p2.id,requestId:'new-routine'},'studio-mcp');
 assert.equal(calls.filter(x=>x==='start').length,2);assert.equal(dialogs,1);
});
test('declining approval or changing the instrument, recipe, or interlock while the prompt is open never starts',async()=>{
 for(const change of ['decline','replace','edit','lock','revoke']){
  const {s,flow,call,calls}=fixture(true);let accept;
  s.approval=new Promise(resolve=>{accept=resolve});
  assert.equal(call('start',target,'studio-mcp').approval,'pending');
  if(change==='replace'){s.status.connection.sessionId='new-session';flow.connectionChanged();}
  if(change==='edit')s.state.pages[0].dc.terminals.D.limitI='0.002';
  if(change==='lock')s.status.shutdownUnknown=true;
  if(change==='revoke')flow.revoke();
  accept(change!=='decline');await afterDialog();
  assert.equal(call('start',target,'studio-mcp').approval,change==='decline'?'declined':'blocked',change);
  assert.equal(calls.includes('start'),false,change);
 }
});
test('physical interlock and a different serial cannot inherit ongoing consent',async()=>{
 const {s,flow,call,calls}=fixture(true);
 await s.cap.methods.authorize({runs:null,minutes:null});
 s.status.shutdownUnknown=true;
 assert.throws(()=>call('start',target,'studio-mcp'),/关断未确认/);
 s.status.shutdownUnknown=false;s.status.connection.identity.serial='different-serial';
 flow.connectionChanged();s.approval=false;
 assert.equal(call('start',target,'studio-mcp').approval,'pending');
 await afterDialog();
 assert.equal(call('start',target,'studio-mcp').approval,'declined');
 assert.equal(calls.includes('start'),false);
});

test('local saved consent defaults to ongoing, survives reconnect and does not invoke the approval UI',()=>{
 const {s,flow,call,calls,finish,advance}=fixture(true);
 s.savedSerial='fake-serial';
 s.approval={then(){throw Error('The saved consent must not open a popup');}};
 assert.equal(flow.grantStatus().standing,true);
 assert.deepEqual(JSON.parse(JSON.stringify(s.cap.methods.authorization().defaults)),{runs:null,minutes:null});
 call('start',target,'studio-mcp');finish();advance(30*60*60*1000);
 s.status.connection.sessionId='reconnected';flow.connectionChanged();
 call('start',{...target,requestId:'new-run'},'studio-mcp');finish();
 assert.equal(calls.filter(x=>x==='start').length,2);
 assert.equal(s.cap.methods.revokeAuthorization(),true);
 assert.equal(s.savedSerial,'');assert.equal(flow.grantStatus().active,false);
});
test('a saved local grant cannot bypass interlock, validate another serial, or authorize a rejected plan',async()=>{
 const {s,flow,call,calls}=fixture(true);
 s.savedSerial='fake-serial';s.status.shutdownUnknown=true;
 assert.throws(()=>call('start',target,'studio-mcp'),/关断未确认/);
 s.status.shutdownUnknown=false;s.blocked=true;
 assert.throws(()=>call('start',target,'studio-mcp'),/blocked/);
 s.blocked=false;s.status.connection.identity.serial='different';s.approval=false;
 assert.equal(flow.grantStatus().active,false);
 assert.equal(call('start',target,'studio-mcp').approval,'pending');
 await afterDialog();assert.equal(call('start',target,'studio-mcp').approval,'declined');
 assert.equal(calls.includes('start'),false);
});

test('AI can connect the verified saved instrument without an address or measurement start',async()=>{
 const {s,call,calls,commands}=fixture();
 s.status.connection.phase='disconnected';
 const native=commands.get('dkts.connect_saved');
 assert.equal(native.meta.domainCommand.inputSchema.additionalProperties,false);
 await assert.rejects(()=>call('connect_saved',{host:'caller-controlled'}),/不接受任何地址/);
 await assert.rejects(()=>native.handler({}, {source:'offline-fixture',executionId:'native'}),/授权/);
 assert.equal(call('status').savedConnectionAvailable,false);
 await assert.rejects(()=>call('connect_saved'),/没有已保存/);
 s.savedConnection=true;
 s.status.shutdownUnknown=true;await assert.rejects(()=>call('connect_saved'),/关断未确认/);
 assert.deepEqual(calls,[]);
 s.status.shutdownUnknown=false;
 const receipt=await call('connect_saved');
 assert.equal(receipt.connection,'connected');
 assert.equal(receipt.started,false);
 assert.equal(receipt.authorization.active,false);
 assert.deepEqual(calls,['connect-saved']);
 assert.equal(s.status.run.running,false);
});

test('hot prepare can retire a durably terminal finite request without changing saved journal or replaying it',async()=>{
 const {s,flow,call,calls,finish,a}=fixture();await s.cap.methods.authorize({runs:1,minutes:null});
 s.finishRows=5;const one=call('start',target,'studio-mcp');finish();
 assert.equal(flow.grantStatus().active,false);
 assert.equal(a.durable.runs[0].id,one.runId);
 assert.equal(flow.hotUpdateIdle(),true,'durably completed receipt is historical, not active AI work');
 const saved=structuredClone(a.durable);
 assert.equal(flow.retireHotUpdateHistory(),false,'passive readiness may not clear session');
 s.held=true;assert.equal(flow.retireHotUpdateHistory(),true);s.held=false;
 assert.deepEqual(a.durable,saved);
 assert.equal(call('start',target,'studio-mcp').runId,one.runId);
 assert.equal(call('start',target,'studio-mcp').replayed,true);
 assert.equal(calls.filter(c=>c==='start').length,1);
});
test('saved historical plan alone is not an active AI session',()=>{
 const {call,flow,a,s}=fixture();const plan=call('plan',{pageId});
 assert.equal(a.durable.plans[0].id,plan.id);
 assert.equal(flow.hotUpdateIdle(),true,'a journaled plan has never started hardware');
 const saved=structuredClone(a.durable);
 s.held=true;assert.equal(flow.retireHotUpdateHistory(),true);s.held=false;
 assert.deepEqual(a.durable,saved);
 s.savedSerial='fake-serial';
 assert.throws(()=>call('start',{planId:plan.id,requestId:'old-signature'}),e=>e.code==='STALE_PLAN');
});
test('idle saved standing authorization after a completed run is not an active session',()=>{
 const {s,flow,call,finish,a}=fixture(true);s.savedSerial='fake-serial';s.finishRows=5;
 const run=call('start',target,'studio-mcp');finish();assert.equal(a.durable.runs[0].id,run.runId);
 assert.equal(flow.grantStatus().standing,true);
 assert.equal(flow.hotUpdateIdle(),true,'standing consent is permission, not a running activity');
 assert.equal(s.savedSerial,'fake-serial');
 s.held=true;assert.equal(flow.retireHotUpdateHistory(),true);s.held=false;
 assert.equal(s.savedSerial,'fake-serial');assert.equal(flow.grantStatus().standing,true);
});


test('137 completed requests retain exact replay identities after hot retirement and fresh restored instance',()=>{
 const f=fixture(true),{s,call,finish,a,calls}=f;s.savedSerial='fake-serial';s.finishRows=5;
 const runs=[];
 for(let i=0;i<137;i++){
  const requestId='long-'+i,one=call('start',{pageId,requestId},'studio-mcp');runs.push(one.runId);finish();
 }
 assert.equal(a.durable.runs.length,100,'existing detailed history bound unchanged');
 assert.equal(a.durable.startReceipts.length,137,'no arbitrary request history bound');
 const saved=structuredClone(a.durable);
 assert.equal(f.flow.hotUpdateIdle(),true);s.held=true;assert.equal(f.flow.retireHotUpdateHistory(),true);s.held=false;
 assert.deepEqual(a.durable,saved);assert.equal(s.savedSerial,'fake-serial');
 const receipt=call('start',{pageId,requestId:'long-0'},'studio-mcp');
 assert.equal(receipt.runId,runs[0]);assert.equal(receipt.replayed,true);assert.equal(receipt.started,false);
 const restarted=f.reload();assert.equal(restarted.hotUpdateIdle(),true);
 for(const i of [0,36,136]){
  const replay=call('start',{pageId,requestId:'long-'+i},'studio-mcp');
  assert.equal(replay.runId,runs[i]);assert.equal(replay.started,false);assert.equal(replay.replayed,true);
 }
 assert.throws(()=>call('start',{pageId,requestId:'long-0',continueOnFinish:true},'studio-mcp'),e=>e.code==='REQUEST_CONFLICT');
 assert.throws(()=>call('start',{pageId,requestId:'long-0'},'studio-ai-agent'),e=>e.code==='REQUEST_CONFLICT');
 s.status.connection.sessionId='other-session';s.status.connection.identity.serial='different';
 assert.equal(call('start',{pageId,requestId:'long-0'},'studio-mcp').started,false,'historical ID never re-launches on another session/device');
 assert.equal(calls.filter(c=>c==='start').length,137);
 assert.deepEqual(a.durable,saved);
});

test('actual live, standing cache, archive, unknown shutdown and pending authorization gates remain independent',async()=>{
 const f=fixture(true),{s,flow,call,finish}=f;s.savedSerial='fake-serial';
 call('start',target,'studio-mcp');assert.equal(flow.hotUpdateIdle(),false);
 s.held=true;assert.equal(flow.retireHotUpdateHistory(),false);s.held=false;
 finish();assert.equal(flow.hotUpdateIdle(),true);
 for(const field of ['saving','closing','shutdownUnknown','archivePending']){
  const owner=field==='archivePending'?s:s.status;owner[field]=true;assert.equal(flow.hotUpdateIdle(),false,field);owner[field]=false;
 }
 assert.equal(flow.hotUpdateIdle(),true);
 const independent=fixture();await independent.grant();assert.equal(independent.flow.hotUpdateIdle(),false,'untransferred nonstanding grant');
 const pending=fixture(true);let resolve;pending.s.approval=new Promise(r=>{resolve=r;});
 assert.equal(pending.call('start',target).approval,'pending');assert.equal(pending.flow.hotUpdateIdle(),false);
 resolve(false);await afterDialog();assert.equal(pending.flow.hotUpdateIdle(),true,'definitely declined no-start receipt is durable history');
 assert.equal(pending.call('start',target).approval,'declined');
 const direct=fixture();let resolveDirect;direct.s.approval=new Promise(r=>{resolveDirect=r;});
 const grant=direct.grant();assert.equal(direct.flow.hotUpdateIdle(),false,'explicit authorization dialog in flight');
 resolveDirect(false);await grant;assert.equal(direct.flow.hotUpdateIdle(),true);
});

test('request reservation and terminal archive stay fail closed across capture failure and restored checkpoint',async()=>{
 const f=fixture(true),{a,s,call,calls,finish}=f;s.savedSerial='fake-serial';s.finishRows=5;
 s.captureFault=true;
 assert.throws(()=>call('start',target,'studio-mcp'),/fixture capture failure/);
 assert.equal(calls.includes('start'),false);assert.equal(f.flow.hotUpdateIdle(),false);
 const silent=fixture(true);silent.s.savedSerial='fake-serial';silent.s.captureSilentlySkipped=true;
 assert.throws(()=>silent.call('start',target,'studio-mcp'),/收据保存不一致/);
 assert.equal(silent.calls.includes('start'),false);assert.equal(silent.flow.hotUpdateIdle(),false);
 // Separate fixture: actual start succeeds, then final capture fails. The
 // durable checkpoint still carries accepted, not a false terminal claim.
 const other=fixture(true);other.s.savedSerial='fake-serial';other.s.finishRows=5;
 other.call('start',target,'studio-mcp');assert.equal(other.a.durable.startReceipts[0].state,'accepted');
 other.s.captureFault=true;assert.throws(()=>other.finish(),/fixture capture failure/);
 assert.equal(other.flow.hotUpdateIdle(),false);other.s.captureFault=false;
 const restarted=other.reload();assert.equal(restarted.hotUpdateIdle(),false);
 assert.throws(()=>other.call('start',target,'studio-mcp'),e=>e.code==='START_UNCERTAIN');
 assert.equal(other.calls.filter(c=>c==='start').length,1);
 // An uncertain launch has no terminal row and older requests are not
 // silently retired even after a stop/connection cleanup reports idle.
 const unknown=fixture(true);unknown.s.savedSerial='fake-serial';unknown.s.fault=true;
 assert.throws(()=>unknown.call('start',target,'studio-mcp'),/launch uncertain/);
 assert.equal(unknown.flow.hotUpdateIdle(),false);
 unknown.reload();assert.equal(unknown.flow.hotUpdateIdle(),false);
 assert.throws(()=>unknown.call('start',target,'studio-mcp'),e=>e.code==='START_UNCERTAIN');
});

test('deferred publication cannot retire until exact restored run and raw archive are both ready',()=>{
 const f=fixture(true),{s,call,finish,a}=f;s.savedSerial='fake-serial';s.finishRows=5;
 const result=call('start',target,'studio-mcp');
 // Construct the same terminal event as the runtime with deferred publication.
 s.status.run={running:false,state:'completed',shutdown:'commands-sent'};
 f.flow.recordFinish({...s.status,rows:5,publicationDeferred:true,publishError:'fixture archive delay'});
 assert.equal(a.durable.startReceipts[0].publicationDeferred,true);
 assert.equal(f.flow.hotUpdateIdle(),false);
 f.flow.recordRestore({runId:result.runId,published:{artifactId:'fixture-restored'}});
 assert.equal(a.durable.startReceipts[0].publicationDeferred,false);
 s.archivePending=true;assert.equal(f.flow.hotUpdateIdle(),false);
 s.archivePending=false;assert.equal(f.flow.hotUpdateIdle(),true);
});

test('compact identities stay project-local; an exact legacy .288 slice without them is unchanged and replays retained runs',()=>{
 const f=fixture(true),{s,call,finish,a,b}=f;s.savedSerial='fake-serial';const first=call('start',target,'studio-mcp');finish();
 f.flow.invalidateAuthorization();s.project=b;const second=call('start',target,'studio-mcp');finish();
 assert.notEqual(first.runId,second.runId);assert.equal(b.log.startReceipts[0].id,second.runId);
 f.flow.invalidateAuthorization();s.project=a;assert.equal(call('start',target,'studio-mcp').runId,first.runId);
 assert.equal(f.flow.hotUpdateIdle(),true);
 // Real old slices have no ledger. The original detailed run remains a
 // valid replay record; do not invent entries or alter checkpoint bytes.
 delete a.log.startReceipts;delete a.durable.startReceipts;
 const legacy=structuredClone(a.durable),restarted=f.reload();
 assert.deepEqual(restarted.hotUpdateSnapshot(),legacy);
 assert.equal(restarted.hotUpdateIdle(),true);
 assert.equal(call('start',target,'studio-mcp').runId,first.runId);
 assert.deepEqual(a.durable,legacy);
 assert.equal(f.calls.filter(c=>c==='start').length,2);
 for(let i=0;i<101;i++){
  call('start',{pageId,requestId:'migrated-'+i},'studio-mcp');finish();
 }
 assert.equal(a.durable.runs.length,100);assert.equal(a.durable.startReceipts.length,102);
 f.reload();assert.equal(call('start',target,'studio-mcp').runId,first.runId);
 assert.equal(f.calls.filter(c=>c==='start').length,103);
});

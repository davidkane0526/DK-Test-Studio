'use strict';
// Actual ai-workflow private facade and model; fake local runtime/native
// authority only. No transport/device/network, no real measurement values.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native');
const tok=n=>n.toString(16).padStart(32,'0'),plain=x=>JSON.parse(JSON.stringify(x));
function fixture(enabled=true,deferControl=false,requireDurablePublication=false,stableIdentity=false){
 const modules=new Map(),commands=new Map(),events=[],calls=[],receipts=[],timers=[];
 const window={DKDSPluginModules:{define:(id,name,api)=>modules.set(name,api)}};
 for(const file of ['model','ai-workflow'])vm.runInNewContext(fs.readFileSync(path.join(dir,file+'.js'),'utf8'),{window,console:{warn(){}},Date},{filename:file});
 const model=modules.get('model'),a={id:'tab-A',projectId:'project-A',history:{}},b={id:'tab-B',projectId:'project-B',history:{}};
 const initial=model.validate(model.initial()),dcOnly=model.validate({...initial,pages:initial.pages.filter(p=>p.kind==='dc')});
 const s={project:a,state:dcOnly,revision:0,savedSerial:'fake-serial',nativeCurrent:true,nativeApprove:true,
  status:{connection:{phase:'connected',sessionId:'synthetic-session',identity:{serial:'fake-serial',version:'F'},inventory:{slots:[{family:'SMU'}]}},
    run:{running:false,state:'idle',totalRows:0},runId:null,activeProjectRun:false,saving:false,closing:false,shutdownUnknown:false},
  existing:[{artifact:'keep-old-raw',rows:[17,23]}],published:[],nativeArchiveMarkerCalls:[],nativeArchiveMarkers:[]};
 const logs=new Map();let nextToken=100,runCount=0,flow;
 const ctx={project:{current:()=>s.project,capture:()=>{if(!s.failCapture)s.project.pluginState={'com.dkts.keithley-4200':{'ai-workflow':plain(logs.get(s.project))}};}},events:{emit:(name,data)=>events.push({name,data})},
  commands:{register:(name,handler,meta)=>commands.set(name,{handler,meta})},
  capabilities:{register:(name,cap)=>{s.cap=cap;}},
  state:{create(initial){for(const p of [a,b])logs.set(p,structuredClone(initial));return{get:()=>logs.get(s.project),patch:patch=>Object.assign(logs.get(s.project),patch),restore:value=>logs.set(s.project,structuredClone(plain(value)))};}},
  ui:{dom:{timeout:(fn,ms)=>{timers.push({fn,ms});return ()=>{};}}}};
 const runtime={status:()=>s.status,hotUpdateHeld:()=>!!s.hold,
   prepareRoutine:(pages,loops)=>{
    calls.push('preflight');
    const mode=s.mode||'system';
    const entries=pages.map(page=>({input:{executionMode:mode},scope:{pageId:page.id,routineId:page.routineId}}));
    const compiled=entries.map(entry=>({scope:entry.scope,compiled:{canExecute:true,physicalVerified:true,capabilityVerified:true,
      requiresInterlock:false,system:mode==='system'?{}:undefined,plan:{kind:'dc'},...(s.stageStop?{stopCapability:{mode:'deferred'}}:{})}}));
    return {ready:true,canExecute:!s.blocked,pointCount:5,input:{executionMode:'routine',repeat:Number(loops),stages:entries},
      compiled:{canExecute:!s.blocked,physicalVerified:!s.unverified,capabilityVerified:true,requiresInterlock:false,stages:compiled,...(s.globalStop?{stopCapability:{mode:'stage-dependent'}}:{})}};
   },prepare:()=>({ready:true,canExecute:true,pointCount:5}),
   startRoutine:(pages,loops,confirmed,name,privateIdentity)=>{
    assert.equal(confirmed,true);calls.push('start');assert.ok(pages.length&&pages.every(p=>p.kind==='dc'));
    if(s.failBefore)throw Error('synthetic before launch');
    const order=++runCount,runId=stableIdentity?'dkts-routine-paired-'+privateIdentity.pairedRunToken:'synthetic-run-'+order;
    Object.assign(s.status,{connection:s.status.connection,runId,run:{running:true,state:'running',totalRows:0,totalPoints:5},
       activeProjectRun:true,runInfo:{kind:'routine',name,routineId:pages[0].routineId}});
    flow.recordStart(s.status);
    if(s.failAfter)throw Error('lost exact owner start reply');
    return {runId};
   },stop:()=>{calls.push('stop');if(s.failStop)throw Error('synthetic uncertain stop');s.status.run={...s.status.run,state:'stopping',running:true};}};
 flow=modules.get('aiWorkflow').create(ctx,{model,runtime,pairedControlEnabled:enabled,durablePublicationReady:()=>s.durableReady!==false,state:()=>s.state,
   persistPairedHistory:async proof=>{s.persistedHistoryCalls=(s.persistedHistoryCalls||[]).concat([plain({projectId:proof.projectId,row:proof.row})]);
    if(s.historyFailure)return false;if(s.historyGate)await s.historyGate;return true;},
   markPairedArchiveAcknowledged:proof=>{
    s.nativeArchiveMarkerCalls.push(plain(proof));
    assert(Object.isFrozen(proof)&&Object.isFrozen(proof.artifactIds));
    if(s.throwNativeMarker)throw Error('synthetic synchronous journal write failure');
    if(s.waitNativeMarker)return s.waitNativeMarker.then(()=>{s.nativeArchiveMarkers.push(plain(proof));return true;});
    s.nativeArchiveMarkers.push(plain(proof));return true;
   },
   editRevision:()=>s.revision,promptOnStart:true,standingSerial:()=>s.savedSerial,clearStanding:()=>{s.savedSerial='';calls.push('clear-standing');},
   confirmGrant:()=>true,topology:()=>s.topology,protection:()=>s.protection,refresh(){},started:()=>{s.revision++;flow.observePairedOwner();}});
 const authority={requireDurablePublication,approve:async data=>{calls.push('native-approve');s.approved=plain(data);return s.nativeApprove?{leaseToken:tok(++nextToken),selectionToken:tok(++nextToken)}:null;},
   current:()=>s.nativeCurrent===true,
   claimStart:async data=>{calls.push('native-claim');if(s.claimWait)return s.claimWait;return s.nativeCurrent?{commitToken:tok(++nextToken),runToken:tok(++nextToken)}:null;},
   claimStop:async()=>{calls.push('native-stop-claim');return s.nativeCurrent===true;},
   record:async event=>{receipts.push(plain(event));if(s.recordWait?.match(event.receipt))return s.recordWait.promise;return s.failRecord!==event.receipt.state;}};
 let control;if(enabled&&!deferControl)control=flow.createPairedRoutineControl(authority);
 const finish=({shutdown='commands-sent',state='completed',pending=false,rows=3}={})=>{
    s.status.run={running:false,state,shutdown,totalRows:rows,totalPoints:5};s.status.shutdownUnknown=shutdown==='unconfirmed'||shutdown==='failed';
    const published=pending||!rows?null:{artifactId:stableIdentity?'dkts:kxci:'+s.status.runId+'-c1-s1':'synthetic-result-'+s.status.runId};
    if(published)s.published.push({artifact:published.artifactId,source:'fixture-only',rows:[1,2,3]});
    const update={...s.status,rows,published,publicationDeferred:pending,publishError:'',commandTrace:[]};
    flow.recordFinish(update);return update;
 };
 const open=async()=>plain(await control.open()),start=(selection,n)=>control.start({requestId:tok(n),selectionToken:selection.selectionToken});
 return {control,flow,authority,s,a,b,logs,calls,receipts,events,commands,runtime,finish,open,start};
}
test('private gate absent without explicit candidate; no generic source or command grants control',async()=>{
 const f=fixture(false);assert.throws(()=>f.flow.createPairedRoutineControl(f.authority),/unavailable/);
 assert.equal(f.s.cap.methods.createPairedRoutineControl,undefined);
 assert(![...f.commands.keys()].some(k=>k.includes('paired')));
 assert.throws(()=>f.commands.get('dkts.start').handler({routineId:f.s.state.activeRoutineId,requestId:'bad'},{source:'paired-selected-routine'}),/支持测量隔离/);
 assert.deepEqual(f.calls,[]);
});
test('requires explicit independent local native consent and existing unlimited local authorization',async()=>{
 const f=fixture();f.s.savedSerial='';await assert.rejects(f.open(),/unavailable/);assert.deepEqual(f.calls,[]);
 f.s.savedSerial='fake-serial';f.s.nativeApprove=false;await assert.rejects(f.open(),/unavailable/);
 assert(!f.calls.includes('start'));f.s.nativeApprove=true;const selected=await f.open();
 assert.deepEqual(Object.keys(selected).sort(),['blocker','canStart','loopCount','selectionToken','steps','stopCapability']);
 assert.equal(selected.canStart,true);assert.equal(selected.blocker,'none');assert.deepEqual(selected.steps,['dc-system']);assert.equal(selected.stopCapability,'owned-run-only');
 const preflights=f.calls.filter(x=>x==='preflight').length;f.control.describe();f.control.describe();assert.equal(f.calls.filter(x=>x==='preflight').length,preflights);
 assert.equal(f.s.approved.serial,'fake-serial');assert(!JSON.stringify(selected).includes('fake-serial'));
});
test('same request repeated during native claim starts exactly once; finite repeated exact recipe after terminal archive',async()=>{
 const f=fixture(),sel=await f.open();let resolve;f.s.claimWait=new Promise(r=>{resolve=r;});
 const first=f.start(sel,1);await until(()=>f.calls.includes('native-claim'));const duplicates=await Promise.all(Array.from({length:20},()=>f.start(sel,1)));
 assert(duplicates.every(x=>x.state==='reserved'));assert.equal(f.calls.filter(x=>x==='native-claim').length,1);
 resolve({commitToken:tok(800),runToken:tok(801)});const result=await first;
 assert.equal(result.state,'running');assert.equal(result.runToken,tok(801));assert.equal(f.calls.filter(x=>x==='start').length,1);
 assert.equal((await f.start(sel,1)).runToken,tok(801));assert.equal(f.calls.filter(x=>x==='start').length,1);
 const initial=plain(f.s.existing);f.finish();assert.equal(f.control.hotUpdateIdle(),false);await f.control.waitDurable();const final=f.control.status({startRequestId:tok(1)});
 assert.equal(final.state,'terminal');assert.equal(final.shutdown,'commands-sent');assert.equal(final.archive,'archived');assert.equal(final.rows,3);
 assert.deepEqual(f.s.existing,initial);assert.equal(f.s.published.length,1);assert.equal(f.logs.get(f.a).runs[0].source,'paired-selected-routine');
 assert.equal(f.control.hotUpdateIdle(),true);assert.equal(f.flow.hotUpdateIdle(),true);
 f.s.claimWait=null;assert.equal(f.control.describe().canStart,true);const second=await f.start(sel,2);assert.equal(second.state,'running');assert.equal(f.calls.filter(x=>x==='start').length,2);
 assert(!f.calls.includes('clear-standing'));assert.equal(f.s.savedSerial,'fake-serial');
});
test('strict no extra fields or arbitrary recipe; conflicting request id rejected',async()=>{
 const f=fixture(),sel=await f.open();for(const args of [{requestId:tok(1),selectionToken:sel.selectionToken,loops:9},{requestId:tok(2),selectionToken:tok(99)},{requestId:tok(0),selectionToken:sel.selectionToken},{requestId:tok(3),routineId:f.s.state.activeRoutineId}])await assert.rejects(f.control.start(args),/unavailable/);
 const run=await f.start(sel,5);assert.equal(run.state,'running');await assert.rejects(f.control.stop({requestId:tok(5),runToken:run.runToken}),/unavailable/);
 await assert.rejects(f.control.stop({requestId:tok(6),runToken:tok(888)}),/unavailable/);assert.equal(f.calls.filter(x=>x==='stop').length,0);
});
test('unsupported/deferred stages and missing verified limits refuse before approval or launch',async()=>{
 for(const flags of [{mode:'smu-timed'},{globalStop:true},{stageStop:true},{unverified:true},{blocked:true}]){
  const f=fixture();Object.assign(f.s,flags);await assert.rejects(f.open(),/unavailable/);
  assert(!f.calls.includes('native-approve')&&!f.calls.includes('start'));
 }
});
test('local saved recipe changed during native modal -> no scope',async()=>{
 const f=fixture();let resolve;f.authority.approve=()=>new Promise(r=>{resolve=r;});
 const opened=f.control.open();f.s.state.pages[0].dc.terminals.D.limitI='0.002';f.flow.observePairedOwner();
 resolve({leaseToken:tok(700),selectionToken:tok(701)});await assert.rejects(opened,/unavailable/);assert(!f.calls.includes('start'));
});
test('revoke or project/recipe change before/after native claim never launches reserved work',async()=>{
 for(const change of ['revoke','project','recipe']){
  const f=fixture(),sel=await f.open();let resolve;f.s.claimWait=new Promise(r=>{resolve=r;});const pending=f.start(sel,1);
  if(change==='revoke')f.control.revoke();else if(change==='project'){f.s.project=f.b;f.flow.observePairedOwner();}else{f.s.state.pages[0].dc.terminals.D.limitI='0.004';f.flow.observePairedOwner();}
  resolve({commitToken:tok(800),runToken:tok(801)});const answer=await pending;assert.equal(answer.state,'rejected');assert(!f.calls.includes('start'));
  assert.throws(()=>f.control.describe(),/unavailable/);
 }
});
test('remote stop only exact owned run; repeats do not stop unrelated local run or clear standing',async()=>{
 const f=fixture(),sel=await f.open(),run=await f.start(sel,1);
 const stopped=await f.control.stop({requestId:tok(2),runToken:run.runToken});assert.equal(stopped.state,'stopping');assert.equal(stopped.stopRequested,true);
 await f.control.stop({requestId:tok(2),runToken:run.runToken});await f.control.stop({requestId:tok(3),runToken:run.runToken});assert.equal(f.calls.filter(x=>x==='stop').length,1);
 f.finish({state:'stopped'});assert.equal(f.control.status({runToken:run.runToken}).state,'terminal');
 f.s.status.runId='ordinary-later-run';f.s.status.run={running:true,state:'running'};f.s.status.runInfo={kind:'routine',routineId:f.s.state.activeRoutineId};
 await assert.rejects(f.control.stop({requestId:tok(4),runToken:run.runToken}),/unavailable/);assert.equal(f.calls.filter(x=>x==='stop').length,1);
 assert(!f.calls.includes('clear-standing'));assert.equal(f.s.savedSerial,'fake-serial');
});
test('explicit local revoke after ownership binding requests exactly one stop; no live monitor disappears',async()=>{
 const f=fixture(),sel=await f.open(),run=await f.start(sel,1);f.control.revoke();f.control.revoke();
 assert.equal(f.calls.filter(x=>x==='stop').length,1);assert.equal(f.control.hotUpdateIdle(),false);assert.throws(()=>f.control.status({runToken:run.runToken}),/unavailable/);
 f.finish({state:'stopped'});await f.control.waitDurable();assert.equal(f.control.hotUpdateIdle(),true);assert.equal(f.s.savedSerial,'fake-serial');
});
test('local recipe or grant invalidation stops exactly the already-owned run, not a different one',async()=>{
 const f=fixture(),sel=await f.open();await f.start(sel,1);f.s.savedSerial='';f.flow.observePairedOwner();
 assert.equal(f.calls.filter(x=>x==='stop').length,1);f.finish({state:'stopped'});await f.control.waitDurable();assert.equal(f.control.hotUpdateIdle(),true);
 const g=fixture(),sg=await g.open();await g.start(sg,1);g.s.status.runId='different-local-run';g.s.project=g.b;g.flow.observePairedOwner();
 assert.equal(g.calls.filter(x=>x==='stop').length,0);assert.equal(g.control.hotUpdateIdle(),false);
});
test('uncertain local launch response keeps exact ownership and requests stop; no second dispatch',async()=>{
 const f=fixture(),sel=await f.open();f.s.failAfter=true;const receipt=await f.start(sel,1);
 assert.equal(receipt.state,'uncertain');assert.equal(receipt.stopRequested,true);assert.equal(f.calls.filter(x=>x==='start').length,1);
 assert.equal(f.calls.filter(x=>x==='stop').length,1);assert.equal(f.control.hotUpdateIdle(),false);await assert.rejects(f.start(sel,2),/unavailable/);
});
test('raw archive pending blocks hot update and start; only original successful restoration retires receipt',async()=>{
 const f=fixture(),sel=await f.open(),run=await f.start(sel,1);const event=f.finish({pending:true});
 assert.equal(f.control.status({runToken:run.runToken}).archive,'pending');assert.equal(f.control.hotUpdateIdle(),false);
 await assert.rejects(f.start(sel,2),/unavailable/);
 f.flow.recordRestore({runId:event.runId,published:{artifactId:'fixture-restored'},publishError:''});await f.control.waitDurable();
 assert.equal(f.control.status({runToken:run.runToken}).archive,'archived');assert.equal(f.control.hotUpdateIdle(),true);
 assert.equal(f.logs.get(f.a).runs[0].publicationDeferred,false);
});
test('unknown output or unconfirmed native receipt stays blocked and never fabricates safe release',async()=>{
 const f=fixture(),sel=await f.open();await f.start(sel,1);f.finish({shutdown:'unconfirmed',state:'failed'});assert.equal(f.control.hotUpdateIdle(),false);
 await assert.rejects(f.start(sel,2),/unavailable/);
 const g=fixture(),gs=await g.open();g.s.failRecord='committed';const noLaunch=await g.start(gs,1);assert.equal(noLaunch.state,'uncertain');assert(!g.calls.includes('start'));assert.equal(g.control.hotUpdateIdle(),false);
});

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const until=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,1));}assert.fail('Expected exact async native receipt stage');};
test('async reserve acknowledgement is mandatory; revoke while waiting cannot issue the claim or launch',async()=>{
 const f=fixture(),sel=await f.open(),d=deferred();
 f.s.recordWait={match:r=>r.state==='reserved',promise:d.promise};
 const start=f.start(sel,1);await until(()=>f.receipts.some(e=>e.receipt.state==='reserved'));
 assert.equal(f.calls.filter(c=>c==='native-claim').length,0);assert.equal((await f.start(sel,1)).state,'reserved');
 f.control.revoke();assert.equal(f.control.hotUpdateIdle(),false);
 d.resolve(true);const r=await start;await f.control.waitDurable();
 assert.equal(r.state,'rejected');assert.equal(f.calls.filter(c=>c==='native-claim'||c==='start').length,0);assert.equal(f.control.hotUpdateIdle(),true);
 assert.deepEqual(f.receipts.map(e=>e.receipt.state),['reserved','rejected']);
});
test('async committed acknowledgement and local revoke are linearized; no late physical invocation',async()=>{
 const f=fixture(),sel=await f.open(),d=deferred();
 f.s.recordWait={match:r=>r.state==='committed',promise:d.promise};
 const start=f.start(sel,1);await until(()=>f.receipts.some(e=>e.receipt.state==='committed'));
 assert.equal(f.calls.filter(c=>c==='native-claim').length,1);assert(!f.calls.includes('start'));
 f.control.revoke();d.resolve(true);const r=await start;await f.control.waitDurable();
 assert.equal(r.state,'rejected');assert(!f.calls.includes('start'));assert.equal(f.control.hotUpdateIdle(),true);
 assert.deepEqual(f.receipts.map(e=>e.receipt.state),['reserved','committed','rejected']);
});
test('lost native commit response remains unresolved instead of known no-launch',async()=>{
 const f=fixture(),sel=await f.open();f.authority.claimStart=async()=>{throw Error('simulated transport loss after durable native commit');};
 const result=await f.start(sel,1);await f.control.waitDurable();
 assert.equal(result.state,'uncertain');assert(!f.calls.includes('start'));assert(!f.receipts.some(e=>e.receipt.state==='rejected'));assert.equal(f.control.hotUpdateIdle(),false);
});
test('async terminal then archive receipt ack: original publication may already exist, never claim archived/idle before durable confirmations',async()=>{
 const f=fixture(),sel=await f.open(),r=await f.start(sel,1),terminal=deferred(),archived=deferred(),old=plain(f.s.existing);
 f.authority.record=async event=>{
  f.receipts.push(plain(event));
  return event.receipt.state==='terminal'?(event.receipt.archive==='pending'?terminal.promise:archived.promise):true;
 };
 f.finish();await until(()=>f.receipts.some(e=>e.receipt.state==='terminal'));
 assert.equal(f.control.status({runToken:r.runToken}).archive,'pending');assert.equal(f.control.hotUpdateIdle(),false);
 assert.equal(f.s.published.length,1);assert.deepEqual(f.s.existing,old);assert(!f.receipts.some(e=>e.receipt.archive==='archived'));
 terminal.resolve(true);await until(()=>f.receipts.some(e=>e.receipt.archive==='archived'));
 assert.equal(f.control.status({runToken:r.runToken}).archive,'pending');assert.equal(f.control.hotUpdateIdle(),false);
 await assert.rejects(f.start(sel,2),/unavailable/);archived.resolve(true);await f.control.waitDurable();
 assert.equal(f.control.status({runToken:r.runToken}).archive,'archived');assert.equal(f.control.hotUpdateIdle(),true);
});
test('archive acknowledgement failure never hides the original result or permits a second measurement',async()=>{
 const f=fixture(),sel=await f.open();await f.start(sel,1);const old=plain(f.s.existing);
 f.authority.record=async event=>event.receipt.archive!=='archived';
 f.finish();await f.control.waitDurable();
 assert.equal(f.s.published.length,1);assert.deepEqual(f.s.existing,old);assert.equal(f.control.hotUpdateIdle(),false);
 await assert.rejects(f.start(sel,2),/unavailable/);assert.equal(f.calls.filter(c=>c==='start').length,1);
});

const {createBridge}=require('./fixtures/paired-run-control-renderer-bridge.cjs');
const {webcrypto}=require('node:crypto');
function actualBridge(){
 const f=fixture(true,true),nativeCalls=[],lease=tok(900),selection=tok(901),session=tok(902);let count=1000;
 const native={
  approve:async p=>{nativeCalls.push({op:'approve',p:plain(p)});return {leaseToken:lease,selectionToken:selection};},
  claimStart:async p=>{nativeCalls.push({op:'claimStart',p:plain(p)});return {commitToken:tok(++count),runToken:tok(++count)};},
  claimStop:async p=>{nativeCalls.push({op:'claimStop',p:plain(p)});return true;},
  record:async p=>{nativeCalls.push({op:'record',p:plain(p)});return true;},
  complete:async p=>{nativeCalls.push({op:'complete',p:plain(p)});return true;}
 };
 const bridge=createBridge({enabled:true,session,native,cryptoImpl:webcrypto,createControl:authority=>f.flow.createPairedRoutineControl(authority)});
 return {...f,bridge,native,nativeCalls,lease,selection,session,openBridge:()=>bridge.deliver({kind:'open',ticket:tok(100)}),packet:(kind,ticket,requestId,tokenValue)=>({kind,ticket:tok(ticket),leaseToken:lease,requestId:tok(requestId),[kind==='start'?'selectionToken':'runToken']:tokenValue})};
}
test('fixed local renderer mailbox drives the actual private workflow and hides raw local recipe/run/archive details',async()=>{
 const f=actualBridge(),s=await f.openBridge();assert.equal(s.selectionToken,f.selection);
 const approved=f.nativeCalls.find(x=>x.op==='approve').p;assert.deepEqual(Object.keys(approved).sort(),['binding','loops','ownerHint','recipe','session','steps','ticket']);
 assert(/^[0-9a-f]{64}$/.test(approved.recipe)&&/^[0-9a-f]{64}$/.test(approved.binding));
 assert(!JSON.stringify(approved).includes('fake-serial'));
 for(const p of [{kind:'kernel_call',ticket:tok(101),leaseToken:f.lease},{kind:'start',ticket:tok(102),leaseToken:tok(999),requestId:tok(1),selectionToken:f.selection},{...f.packet('start',103,1,f.selection),voltage:5}]){
  await assert.rejects(f.bridge.deliver(p),/unavailable/);
 }
 const pkt=f.packet('start',104,1,f.selection),run=await f.bridge.deliver(pkt);
 assert.equal(run.state,'running');assert.equal(f.calls.filter(x=>x==='start').length,1);
 await assert.rejects(f.bridge.deliver(pkt),/unavailable/);
 await assert.rejects(f.bridge.deliver(f.packet('start',105,1,f.selection)),/unavailable/);
 const order=f.nativeCalls.filter(x=>x.op==='record'||x.op==='claimStart').map(x=>x.op==='record'?x.p.receipt.state:x.op);
 assert.deepEqual(order,['reserved','claimStart','committed','running']);
 const bound=f.nativeCalls.find(x=>x.op==='record'&&x.p.receipt.state==='running').p;
 assert(/^[0-9a-f]{64}$/.test(bound.runFingerprint));assert.equal(bound.archiveFingerprint,null);
 assert(!JSON.stringify(f.nativeCalls).includes('synthetic-run-1'));
 await assert.rejects(f.bridge.deliver(f.packet('stop',106,2,tok(555))),/unavailable/);assert(!f.calls.includes('stop'));
 const stop=await f.bridge.deliver(f.packet('stop',107,3,run.runToken));assert.equal(stop.stopRequested,true);
 f.finish({state:'stopped'});await until(()=>f.bridge.hotUpdateIdle());
 const archived=f.nativeCalls.filter(x=>x.op==='record'&&x.p.receipt.archive==='archived').map(x=>x.p);
 assert.equal(archived.length,2);assert.equal(archived[0].runFingerprint,bound.runFingerprint);
 assert.equal(archived[1].runFingerprint,bound.runFingerprint);assert.equal(archived[0].archiveFingerprint,archived[1].archiveFingerprint);
 assert(/^[0-9a-f]{64}$/.test(archived[0].archiveFingerprint));assert(!JSON.stringify(f.nativeCalls).includes('synthetic-result-'));
 assert.deepEqual(f.s.existing,fixture(true,true).s.existing);
});
test('fixed mailbox revoke during asynchronous committed acknowledgement never launches and does not fake idle',async()=>{
 const f=actualBridge();await f.openBridge();const d=deferred(),prior=f.native.record;
 f.native.record=async p=>{await prior(p);if(p.receipt.state==='committed')return d.promise;return true;};
 const start=f.bridge.deliver(f.packet('start',104,1,f.selection));await until(()=>f.nativeCalls.some(x=>x.op==='record'&&x.p.receipt.state==='committed'));
 const retire=f.bridge.deliver({kind:'revoke',ticket:tok(105),leaseToken:f.lease});
 assert.equal(f.bridge.hotUpdateIdle(),false);assert(!f.calls.includes('start'));d.resolve(true);
 const r=await start,ended=await retire;assert.equal(r.state,'rejected');assert.equal(ended.idle,true);
 assert.equal(f.calls.filter(x=>x==='start').length,0);assert.equal(f.bridge.hotUpdateIdle(),true);
});
test('lost fixed mailbox completion cannot reissue a local run; the old result central archive survives',async()=>{
 const f=actualBridge();await f.openBridge();const prior=f.native.complete;
 f.native.complete=async p=>{await prior(p);return p.ticket!==tok(104);};
 const pkt=f.packet('start',104,1,f.selection);await assert.rejects(f.bridge.deliver(pkt),/unavailable/);
 assert.equal(f.calls.filter(x=>x==='start').length,1);
 await assert.rejects(f.bridge.deliver(pkt),/unavailable/);
 f.finish();await until(()=>f.bridge.hotUpdateIdle());assert.equal(f.s.published.length,1);
 assert.equal(f.calls.filter(x=>x==='start').length,1);
});

test('actual .289 captured original project remains authority after switching during native archive acknowledgement',async()=>{
 const f=fixture(),sel=await f.open();await f.start(sel,1);const d=deferred();
 f.s.recordWait={match:r=>r.state==='terminal'&&r.archive==='pending',promise:d.promise};
 f.finish();await until(()=>f.receipts.some(e=>e.receipt.state==='terminal'));
 assert.equal(f.a.pluginState['com.dkts.keithley-4200']['ai-workflow'].runs.length,1);
 f.s.project=f.b;f.flow.observePairedOwner();assert.equal(f.control.hotUpdateIdle(),false);
 d.resolve(true);await f.control.waitDurable();
 assert.equal(f.control.hotUpdateIdle(),true);assert.equal(f.logs.get(f.b).runs.length,0);
 assert.equal(f.logs.get(f.a).runs.length,1);assert(f.receipts.some(e=>e.receipt.archive==='archived'));
});
test('missing original .289 project capture readback never admits native archive confirmation',async()=>{
 const f=fixture(),sel=await f.open();await f.start(sel,1);f.s.failCapture=true;f.finish();await f.control.waitDurable();
 assert.equal(f.s.published.length,1);assert.equal(f.control.hotUpdateIdle(),false);
 assert(!f.receipts.some(e=>e.receipt.archive==='archived'));assert(f.receipts.some(e=>e.receipt.state==='uncertain'));
});

test('native mailbox packet queued before local revoke is explicitly completed as failure, duplicate admitted ticket is not re-acknowledged',async()=>{
 const f=actualBridge();await f.openBridge();const first={kind:'selected',ticket:tok(105),leaseToken:f.lease};
 await f.bridge.deliver(first);await assert.rejects(f.bridge.deliver(first),/unavailable/);
 assert.equal(f.nativeCalls.filter(x=>x.op==='complete'&&x.p.ticket===first.ticket).length,1);
 f.bridge.revokeLocal();const pending={kind:'selected',ticket:tok(106),leaseToken:f.lease};
 await assert.rejects(f.bridge.deliver(pending),/unavailable/);
 assert.equal(f.nativeCalls.filter(x=>x.op==='complete'&&x.p.ticket===pending.ticket&&x.p.ok===false).length,1);
 assert.equal(f.calls.filter(c=>c==='start').length,0);
});

test('same-tab selected recipe change immediately revokes exact native lease without repeat measurement or blocking exact local stop',async()=>{
 const f=fixture(),sel=await f.open(),d=deferred(),leases=[];f.authority.revokeLocal=async lease=>{leases.push(lease);return d.promise;};
 await f.start(sel,1);f.s.state.pages[0].dc.terminals.D.limitI='0.004';f.flow.observePairedOwner();f.flow.observePairedOwner();
 assert.equal(f.calls.filter(x=>x==='stop').length,1);assert.equal(leases.length,1);
 assert.equal(f.control.hotUpdateIdle(),false);assert.throws(()=>f.control.describe(),/unavailable/);
 f.finish({state:'stopped'});assert.equal(f.control.hotUpdateIdle(),false);
 d.resolve(true);await f.control.waitDurable();
 assert.equal(f.control.hotUpdateIdle(),true);assert.equal(f.s.savedSerial,'fake-serial');assert.equal(leases.length,1);
});
test('native local-revoke acknowledgement loss never pretends idle; exact observed revoke retires notice uncertainty only',async()=>{
 const f=fixture(),sel=await f.open(),leases=[];f.authority.revokeLocal=async t=>{leases.push(t);throw Error('lost native retire response');};
 f.s.state.pages[0].dc.terminals.D.limitI='0.004';f.flow.observePairedOwner();await f.control.waitDurable();
 assert.equal(f.control.hotUpdateIdle(),false);assert.equal(leases.length,1);
 assert.equal(f.control.ackNativeRevoked(tok(999)),false);assert.equal(f.control.hotUpdateIdle(),false);
 assert.equal(f.control.ackNativeRevoked(leases[0]),true);assert.equal(f.control.hotUpdateIdle(),true);
 const fresh=await f.open();assert.notEqual(fresh.selectionToken,sel.selectionToken);assert.equal(f.calls.filter(x=>x==='start').length,0);
});

test('private production scope stays pending until actual durable recovery proof, even after captured result',async()=>{
 const f=fixture(true,false,true),selection=await f.open(),r=await f.start(selection,1),u=f.finish();await f.control.waitDurable();
 assert.equal(f.control.status({runToken:r.runToken}).archive,'pending');
 assert.equal(f.control.hotUpdateIdle(),false);
 assert.equal(f.control.ownsRun(u.runId),true);
 assert.equal(f.control.publicationSettled({runId:'other',projectId:'project-A',rows:3,artifactIds:[u.published.artifactId]}),false);
 assert.equal(f.control.publicationSettled({runId:u.runId,projectId:'project-A',rows:3,artifactIds:[u.published.artifactId]}),true);
 await f.control.waitDurable();assert.equal(f.control.hotUpdateIdle(),true);
 assert.equal(f.control.ownsRun(u.runId),false);
 assert.equal(f.control.status({runToken:r.runToken}).archive,'archived');
});
test('private durable receipt mismatch refuses archive and must not launch a second fake run',async()=>{
 const f=fixture(true,false,true),sel=await f.open();await f.start(sel,1);const u=f.finish();await f.control.waitDurable();
 assert.equal(f.control.publicationSettled({runId:u.runId,projectId:'project-A',rows:3,artifactIds:['wrong']}),false);
 await f.control.waitDurable();assert.equal(f.control.hotUpdateIdle(),false);
 assert(!f.receipts.some(e=>e.receipt.archive==='archived'));assert(f.receipts.some(e=>e.receipt.state==='uncertain'));
 assert.equal(f.calls.filter(c=>c==='start').length,1);
});
test('zero-row native stop requires exact finalized empty receipt, no invented table',async()=>{
 const f=fixture(true,false,true),sel=await f.open(),r=await f.start(sel,1);f.finish({state:'stopped',rows:0});await f.control.waitDurable();
 assert.equal(f.control.status({runToken:r.runToken}).archive,'pending');
 assert.equal(f.s.published.length,0);
 assert.equal(f.control.publicationSettled({runId:f.s.status.runId,projectId:'project-A',rows:0,artifactIds:[]}),true);
 await f.control.waitDurable();assert.equal(f.control.status({runToken:r.runToken}).archive,'archived');assert.equal(f.control.hotUpdateIdle(),true);
});
test('actual project switch blocks until original history captured and raw receipt both complete',async()=>{
 const f=fixture(true,false,true),sel=await f.open();await f.start(sel,1);
 f.s.project=f.b; f.flow.observePairedOwner();const u=f.finish({state:'stopped',pending:true,rows:3});await f.control.waitDurable();
 assert.equal(f.logs.get(f.b).runs.length,0);assert.equal(f.control.hotUpdateIdle(),false);
 f.s.project=f.a;f.flow.flush();
 const id='restored-'+u.runId;
 f.flow.recordRestore({runId:u.runId,rows:3,published:{artifactId:id},publishError:''});
 await f.control.waitDurable();assert.equal(f.control.hotUpdateIdle(),false);
 assert.equal(f.control.publicationSettled({runId:u.runId,projectId:'project-A',rows:3,artifactIds:[id]}),true);
 await f.control.waitDurable();assert.equal(f.control.hotUpdateIdle(),true);assert.equal(f.logs.get(f.b).runs.length,0);
 assert.equal(f.logs.get(f.a).runs[0].artifactIds[0],id);
});

test('unavailable durable recovery cannot approve or dispatch private production run',async()=>{
 const f=fixture(true,false,true);f.s.durableReady=false;await assert.rejects(f.open(),/unavailable/);
 assert(!f.calls.includes('native-approve'));f.s.durableReady=true;const sel=await f.open();
 f.s.durableReady=false;await assert.rejects(f.start(sel,1),/unavailable/);assert(!f.calls.includes('native-claim'));
 f.s.durableReady=true;const old=f.authority.claimStart;f.authority.claimStart=async x=>{const v=await old(x);f.s.durableReady=false;return v;};
 const r=await f.start(sel,2);await f.control.waitDurable();assert.equal(r.state,'rejected');assert(!f.calls.includes('start'));
});

test('one plugin mount may bind a fresh independent native scope only after exact old scope retirement',async()=>{
 const f=fixture(true,false,true),sel=await f.open();
 assert.throws(()=>f.flow.createPairedRoutineControl(f.authority),/unavailable/);
 const old=await f.start(sel,1),u=f.finish();await f.control.waitDurable();f.control.revoke();
 assert.throws(()=>f.flow.createPairedRoutineControl(f.authority),/unavailable/);
 assert.equal(f.flow.publicationSettled({runId:u.runId,projectId:'project-A',rows:3,artifactIds:[u.published.artifactId]}),true);
 await f.control.waitDurable();const next=f.flow.createPairedRoutineControl(f.authority);
 await assert.rejects(f.control.open(),/unavailable/);assert.throws(()=>f.control.status({runToken:old.runToken}),/unavailable/);
 const again=await next.open();assert.notEqual(again.selectionToken,sel.selectionToken);
});

test('actual production pairedRoutineBridge uses real private flow, durable receipt, explicit old close and fresh native session',async()=>{
 const f=fixture(true,true,true);let module;
 const {TextEncoder}=require('node:util');
 vm.runInNewContext(fs.readFileSync(path.join(dir,'paired-routine-bridge.js'),'utf8'),{TextEncoder,window:{DKDSPluginModules:{define:(owner,id,api)=>{if(id==='pairedRoutineBridge')module=api;}}}});
 assert.equal(typeof module?.createBridge,'function');
 const nativeCalls=[];let count=2000;
 function bind(session,lease,sel){
  const native={approve:async p=>{nativeCalls.push({op:'approve',p:plain(p)});return {leaseToken:lease,selectionToken:sel};},
   claimStart:async p=>{nativeCalls.push({op:'claimStart',p:plain(p)});return{commitToken:tok(++count),runToken:tok(++count)};},
   claimStop:async p=>{nativeCalls.push({op:'claimStop',p:plain(p)});return true;},
   record:async p=>{nativeCalls.push({op:'record',p:plain(p)});return true;},
   revokeLocal:async p=>{nativeCalls.push({op:'retire',p:plain(p)});return true;},
   complete:async p=>{nativeCalls.push({op:'complete',p:plain(p)});return true;}
  };
  return module.createBridge({enabled:true,session,native,cryptoImpl:webcrypto,createControl:authority=>f.flow.createPairedRoutineControl({...authority,requireDurablePublication:true})});
 }
 const S=tok(1100),L=tok(1101),R=tok(1102),oldRaw=plain(f.s.existing),bridge=bind(S,L,R);
 await bridge.deliver({kind:'open',ticket:tok(1103)});
 const start=await bridge.deliver({kind:'start',ticket:tok(1104),leaseToken:L,requestId:tok(1105),selectionToken:R});
 assert.equal(start.state,'running');const update=f.finish();
 await until(()=>nativeCalls.some(x=>x.op==='record'&&x.p.receipt.state==='terminal'));
 assert.equal(bridge.hotUpdateIdle(),false);assert(!nativeCalls.some(x=>x.op==='record'&&x.p.receipt.archive==='archived'));
 assert.equal(f.flow.publicationSettled({projectId:'project-A',runId:update.runId,rows:update.rows,artifactIds:[update.published.artifactId]}),true);
 await until(()=>bridge.hotUpdateIdle());
 const revoke=await bridge.deliver({kind:'revoke',ticket:tok(1106),leaseToken:L});assert.equal(revoke.idle,true);
 await bridge.dispose({nativeClosed:true});assert.equal(nativeCalls.filter(x=>x.op==='retire').length,0);
 const S2=tok(1200),L2=tok(1201),R2=tok(1202),next=bind(S2,L2,R2);
 assert.equal((await next.deliver({kind:'open',ticket:tok(1203)})).selectionToken,R2);
 await assert.rejects(bridge.deliver({kind:'selected',ticket:tok(1107),leaseToken:L}),/unavailable/);
 assert.deepEqual(f.s.existing,oldRaw);
 assert.equal(nativeCalls.filter(x=>x.op==='claimStart').length,1);
 assert(nativeCalls.find(x=>x.op==='record'&&x.p.receipt.archive==='archived').p.archiveFingerprint);
});


test('actual private native terminal plus start and owned-stop durable ACKs mark exact original archive only after all succeed',async()=>{
 const f=fixture(true,false,true,true),sel=await f.open(),run=await f.start(sel,1),stop=await f.control.stop({requestId:tok(2),runToken:run.runToken});
 assert.equal(stop.stopRequested,true);
 const lastStopAck=deferred(),slowLocalFlag=deferred();
 f.s.waitNativeMarker=slowLocalFlag.promise;
 const record=f.authority.record;
 f.authority.record=async e=>{
  const ok=await record(e);
  return e.requestId===tok(2)&&e.receipt.archive==='archived'?lastStopAck.promise:ok;
 };
 const u=f.finish({state:'stopped'}),original=plain(f.s.existing);
 assert.equal(f.control.publicationSettled({runId:u.runId,projectId:'project-A',rows:3,artifactIds:[u.published.artifactId]}),true);
 await until(()=>f.receipts.some(e=>e.requestId===tok(2)&&e.receipt.archive==='archived'));
 assert.equal(f.s.nativeArchiveMarkerCalls.length,0,'start archive ACK alone is insufficient');
 assert.equal(f.control.hotUpdateIdle(),false);
 // The already captured exact original tab is retained even if the user
 // switches during native ACK; the current tab is NOT the receipt owner.
 f.s.project=f.b;f.flow.observePairedOwner();
 lastStopAck.resolve(true);await f.control.waitDurable();
 assert.equal(f.control.hotUpdateIdle(),true,'optional local flag write cannot extend active native scope');
 assert.equal(f.s.nativeArchiveMarkers.length,0,'local IDB flag has not yet become durable');
 assert.deepEqual(f.s.nativeArchiveMarkerCalls,[{runId:'dkts-routine-paired-'+run.runToken,projectId:'project-A',rows:3,artifactIds:[u.published.artifactId],state:'stopped',shutdown:'commands-sent'}]);
 assert.deepEqual(f.s.existing,original);assert.equal(f.logs.get(f.b).runs.length,0);
 slowLocalFlag.resolve(true);await until(()=>f.s.nativeArchiveMarkers.length===1);
 assert.deepEqual(f.s.nativeArchiveMarkers,f.s.nativeArchiveMarkerCalls);
 assert.equal(f.s.savedSerial,'fake-serial');
});

test('native archive ACK rejection or mismatched original durable publication never marks local pruning eligibility',async()=>{
 for(const mode of ['failed-native-archive','wrong-owner','unknown-shutdown','non-stable-id']){
  const f=fixture(true,false,true,mode!=='non-stable-id'),sel=await f.open();
  const run=await f.start(sel,1);
  if(mode==='failed-native-archive'){
   const record=f.authority.record;f.authority.record=async e=>{await record(e);return e.receipt.archive!=='archived';};
  }
  const u=f.finish(mode==='unknown-shutdown'?{shutdown:'unconfirmed',state:'failed'}:{});
  f.control.publicationSettled({runId:u.runId,projectId:mode==='wrong-owner'?'project-B':'project-A',rows:3,artifactIds:[u.published.artifactId]});
  await f.control.waitDurable();
  assert.equal(f.s.nativeArchiveMarkerCalls.length,0,mode);
  assert.equal(f.s.nativeArchiveMarkers.length,0,mode);
  if(mode==='non-stable-id')assert.equal(f.control.status({runToken:run.runToken}).archive,'archived');
 }
});

test('local marker rejection or throw after actual native ACK only retains evidence; no new control or hot-update gate',async()=>{
 for(const mode of ['throw','reject','zero']){
  const f=fixture(true,false,true,true),sel=await f.open(),run=await f.start(sel,1);
  let pending;
  if(mode==='throw')f.s.throwNativeMarker=true;
  if(mode==='reject'){pending=deferred();f.s.waitNativeMarker=pending.promise;}
  const u=f.finish(mode==='zero'?{rows:0,state:'stopped',shutdown:'not-started'}:{});
  assert.equal(f.control.publicationSettled({runId:u.runId,projectId:'project-A',rows:u.rows,artifactIds:u.published?[u.published.artifactId]:[]}),true);
  await f.control.waitDurable();
  assert.equal(f.control.status({runToken:run.runToken}).archive,'archived');
  assert.equal(f.control.hotUpdateIdle(),true);assert.equal(f.flow.hotUpdateIdle(),true);
  assert.equal(f.s.nativeArchiveMarkerCalls.length,1);
  if(mode==='reject'){pending.reject(Error('synthetic IDB strict transaction failed'));await new Promise(r=>setImmediate(r));}
  assert.equal(f.s.nativeArchiveMarkers.length,mode==='zero'?1:0);
  if(mode==='zero')assert.deepEqual(f.s.nativeArchiveMarkers[0],{runId:u.runId,projectId:'project-A',rows:0,artifactIds:[],state:'stopped',shutdown:'not-started'});
  assert.equal(f.s.savedSerial,'fake-serial');
 }
});

// Raw journal ACK alone is no longer enough: native archive advertisement
// follows strict storage of the original detailed project workflow slice.
test('paired native archive waits for the exact detailed history save even when raw receipt settled',async()=>{
 const f=fixture(true,false,true),selection=await f.open(),run=await f.start(selection,1),u=f.finish();
 let resolve;f.s.historyGate=new Promise(r=>resolve=r);
 assert.equal(f.control.publicationSettled({runId:u.runId,projectId:'project-A',rows:u.rows,artifactIds:[u.published.artifactId]}),true);
 for(let n=0;n<10&&!f.s.persistedHistoryCalls?.length;n++)await new Promise(r=>setImmediate(r));
 assert.equal(f.s.persistedHistoryCalls.length,1);assert.equal(f.s.persistedHistoryCalls[0].projectId,'project-A');
 assert.equal(f.s.persistedHistoryCalls[0].row.id,u.runId);assert.equal(f.s.persistedHistoryCalls[0].row.rows,u.rows);
 assert.equal(f.control.status({runToken:run.runToken}).archive,'pending');
 assert(!f.receipts.some(e=>e.receipt.archive==='archived'));assert.equal(f.control.hotUpdateIdle(),false);
 assert.equal(f.s.nativeArchiveMarkerCalls.length,0);resolve();await f.control.waitDurable();
 assert.equal(f.control.status({runToken:run.runToken}).archive,'archived');assert.equal(f.s.nativeArchiveMarkerCalls.length,0); // synthetic ID not native stable
 assert.equal(f.control.hotUpdateIdle(),true);
});
test('failed detailed history write never advertises archived or prunes original acquisition evidence',async()=>{
 for(const zero of [false,true]){
  const f=fixture(true,false,true,true),sel=await f.open(),r=await f.start(sel,1),u=f.finish({state:zero?'stopped':'completed',rows:zero?0:3});
  f.s.historyFailure=true;
  f.control.publicationSettled({runId:u.runId,projectId:'project-A',rows:u.rows,artifactIds:u.published?[u.published.artifactId]:[]});
  await f.control.waitDurable();assert(!f.receipts.some(e=>e.receipt.archive==='archived'));
  assert.equal(f.s.nativeArchiveMarkerCalls.length,0);assert.equal(f.control.hotUpdateIdle(),false);
  assert.equal(f.logs.get(f.a).runs[0].id,u.runId);assert.equal(f.logs.get(f.b).runs.length,0);
 }
});
test('recover exact complete detailed history and replay receipts, without creating runtime authority',async()=>{
 const f=fixture(true,false,true,true),sel=await f.open(),r=await f.start(sel,1),u=f.finish();
 f.control.publicationSettled({runId:u.runId,projectId:'project-A',rows:u.rows,artifactIds:[u.published.artifactId]});
 await f.control.waitDurable();const original=f.flow.recoveryJournal();assert.equal(original.runs.length,1);
 const copy=fixture();assert.equal(copy.flow.recoveryJournalEmpty(),true);copy.flow.restoreRecoveryJournal(plain(original));
 assert.equal(copy.flow.recoveryJournalEmpty(),false);assert.deepEqual(plain(copy.flow.recoveryJournal()),plain(original));
 assert.deepEqual(plain(copy.flow.readRunRecord(u.runId)),plain(original.runs[0]));assert(!copy.calls.includes('start'));
 // A forged authority/session is not a project workflow slice. Old slices
 // may omit the optional compact ledger; no empty ledger is invented.
 assert.throws(()=>copy.flow.validateRecoveryJournal({...plain(original),grant:{remaining:999}}),/Invalid workflow/);
 assert.throws(()=>copy.flow.validateRecoveryJournal({...plain(original),startReceipts:[{bad:true}]}),/Invalid workflow/);
 assert.deepEqual(plain(copy.flow.recoveryJournal()),plain(original));
});

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const plain=x=>JSON.parse(JSON.stringify(x)),dir=path.resolve(__dirname,'../integrations/dkds-native');
function fixture(template='transfer',{dom,clock}={}){
 const modules=new Map(),commands=new Map(),effects=[];
 const window={DKDSPluginModules:{define:(id,k,v)=>modules.set(k,v),require:(id,k)=>modules.get(k)}};
 for(const key of ['hardware-capabilities','measurement-plan','kxci-protocol','model','measurement-runtime','kxci-measurement','ai-workflow'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,key+'.js'),'utf8'),{window,...(clock?{Date:{now:()=>clock.now}}:{})},{filename:key});
 const model=modules.get('model'),caps=modules.get('dkts-capabilities'),compiler=modules.get('dkts-kxci-measurement');
 const state=model.addDevice(model.initial(),template),page=state.pages.at(-1);
 page.name='PRIVATE_NAME';page.note='PRIVATE_NOTE';
 const memory={hotUpdateHeld:false,tab:'tab-A',revision:7,reads:0,compiles:0,sequences:0,afterCompile:v=>v};let methods;
 const forbidden=key=>()=>{effects.push(key);throw Error('Unexpected '+key);};
 // Never provide an instrument, session, live runtime, data APIs or execution methods.
 const deny=prefix=>new Proxy({},{get:(_,key)=>forbidden(prefix+String(key))()});
 const available={measurementRuntime:{pageToSweepProgram:modules.get('measurementRuntime').pageToSweepProgram},
  'dkts-capabilities':caps,'dkts-kxci-measurement':{compileSweep(input,hardware){
   memory.compiles++;
   if(input.executionMode==='routine'){
    memory.sequences++;
    assert.deepEqual(Object.keys(input).sort(),['executionMode','repeat','stages']);
    for(const stage of input.stages){
     assert.equal(stage.input.executionMode,'system');assert.equal(stage.input.pageKind,'dc');
     assert.deepEqual(Object.keys(stage.scope).sort(),['pageId','routineId']);
    }
   }else{assert.equal(input.executionMode,'system');assert.equal(input.pageKind,'dc');}
   assert.equal(hardware.capabilities,caps);
   assert.deepEqual(plain(hardware.inventory),{slots:[{family:'SMU',channel:1},{family:'SMU',channel:2}]});
   const compiled=compiler.compileSweep(input,hardware);
   assert.equal(compiled.physicalVerified,false);assert.equal(compiled.capabilityVerified,false);
   assert.equal(compiled.canExecute,false);
   return memory.afterCompile(compiled);
  }}};
 const ctx={ui:{dom},modules:{require:key=>available[key]||forbidden('module:'+key)()},
  commands:{register:(id,handler,meta)=>commands.set(id,{handler,meta})},
  state:{create:()=>({get:()=>({}),patch:forbidden('journal')})},
  project:{current:()=>memory.tab?{id:memory.tab,history:memory.history}:null,capture:forbidden('capture')},
  capabilities:{register:(id,spec)=>{methods=spec.methods;},invoke:forbidden('provider')},
  io:deny('io.'),data:deny('data.'),events:deny('events.')};
 const flow=modules.get('aiWorkflow').create(ctx,{runtime:new Proxy({hotUpdateHeld:()=>memory.hotUpdateHeld},{get:(o,key)=>key in o?o[key]:forbidden('runtime.'+String(key))()}),model,
  state:()=>{memory.reads++;return model.validate(state);},editRevision:()=>memory.revision,
  newTestKinds:model.KINDS.filter(x=>x.id!=='iv'),planOnlyKinds:new Set(['cv']),
  save:forbidden('save'),refresh:forbidden('render'),started:forbidden('started')});
 const input={tabId:memory.tab,revision:memory.revision,pageId:page.id};
 const call=(args=input,source='studio-ai-agent')=>{
  const cmd=commands.get('dkts.offline_compile');assert.ok(cmd,'missing offline_compile');
  const result=plain(cmd.handler(args,{source}));
  assert.equal(result.schema,'dkts.offline-compile.v1');assert.equal(result.includesDrafts,false);
  assert.equal(result.canExecute,false);assert.equal(result.hardwareVerified,false);
  assert.equal(result.estimatedRunTimeS,null);assert.equal(result.mode,'offline-compile');
  assert.equal(result.syntheticTopology,true);assert.equal(result.source,'saved-page');
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|4200A-KXCI|rawKxci|serial|sessionId|token|runId|planId|grantId|lease|setup|cleanup|"reads"|"rows"|"pageId"|"routineId"/i);
  return result;
 };
 return {call,input,state,page,effects,commands,methods,memory,flow,model};
}
test('the offline compiler is a distinct read-only non-replayable command without a presence or run target',()=>{
 const {commands,methods,input,effects}=fixture();
 const id='dkts.offline_compile',spec=methods.tools().find(t=>t.id===id);
 assert.ok(spec);assert.equal(spec.readOnly,true);assert.equal(spec.inputSchema.additionalProperties,false);
 assert.deepEqual(plain(spec.inputSchema.required).sort(),['pageId','revision','tabId']);
 assert.deepEqual(Object.keys(spec.inputSchema.properties).sort(),['pageId','revision','tabId']);
 const command=commands.get(id).meta.domainCommand;
 assert.equal(command.destructive,false);assert.equal(command.replayable,false);
 assert.deepEqual(plain(command.inputSchema),plain(spec.inputSchema));
 assert.equal(methods.presenceTarget(id,input),null);assert.match(methods.guide(),/dkts_offline_compile/);
 assert.deepEqual(effects,[]);
});
for(const [template,x,p,count] of [['dc','D',null,11],['transfer','G',null,11],['output','D','G',33]]){
 test(template+': compile the requested saved page, not the active selection; do not touch the runtime or journal',()=>{
  const {call,commands,memory,input,state,effects,flow}=fixture(template);
  const first=state.pages[0];state.activeId=first.id;state.activeRoutineId=first.routineId;state.activeDeviceId=state.devices[0].id;
  const old=JSON.stringify(state),grant=plain(flow.grantStatus());
  const preview=()=>plain(commands.get('dkts.preview').handler({pageId:input.pageId}));
  const before=preview();assert.equal(before.mode,'offline-model');assert.equal(memory.compiles,0);
  for(const source of ['studio-ai-agent','studio-mcp']){
   const o=call(input,source);assert.equal(o.compiled,true);assert.equal(o.templateId,template);
   assert.equal(o.basis.savedPageId,input.pageId);assert.equal(o.basis.revision,input.revision);assert.equal(o.basis.tabId,input.tabId);
   assert.equal(o.points,count);assert.equal(o.scope,'single-page-single-cycle');
   assert.equal(o.x.terminal,x);assert.equal(o.x.terminal,before.plan.x);assert.equal(o.x.unit,'V');
   assert.deepEqual([o.x.start,o.x.stop,o.x.step,o.x.points],[0,1,0.1,11]);
   if(p)assert.deepEqual([o.p.terminal,o.p.unit,o.p.step,o.p.points],[p,'V',0.5,3]);else assert.equal(o.p,null);
   assert.equal(o.p?.terminal??null,before.plan.p);assert.equal(o.preset,before.plan.preset);
   assert.deepEqual(o.outputs,before.plan.outputs);
   if(p)assert.equal(o.fixed,null);else assert.deepEqual([o.fixed.terminal,o.fixed.unit,o.fixed.value],x==='D'?['G','V',0]:['D','V',0.1]);
  }
  assert.equal(memory.compiles,2);assert.deepEqual(preview(),before);
  assert.equal(JSON.stringify(state),old);assert.deepEqual(plain(flow.grantStatus()),grant);assert.deepEqual(effects,[]);
 });
}
test('only three exact parameters are accepted; stale project, missing page and injected identities fail closed',()=>{
 const {call,input,memory,effects}=fixture();
 for(const args of [null,[],{},'bad',{...input,pageId:''},{...input,pageId:123},{...input,tabId:'tab-B'},
  {...input,revision:6},{...input,revision:'7'},...['templateId','token','hardware','inventory','project','source','capabilities',
   'adjustments','planId','fixture','canExecute','authorization','rows','start','continueOnFinish'].map(key=>({...input,[key]:true}))])
  assert.throws(()=>call(args));
 assert.equal(memory.reads,0);
 assert.throws(()=>call({...input,pageId:'page-404'}),/pageId/);
 memory.tab=null;assert.throws(()=>call(input));assert.equal(memory.compiles,0);assert.deepEqual(effects,[]);
});
test('calculated points track the real grid and changing the committed version invalidates the old request',()=>{
 const {call,input,page,memory,effects}=fixture('output'),x=page.dc.terminals.D.segments[0];
 assert.equal(call().points,33);x.stop='0.2';memory.revision++;
 assert.throws(()=>call(input),/revision/);
 const next=call({...input,revision:memory.revision});assert.equal(next.points,9);
 x.method='points';x.start='0.5';x.stop='0';x.points='6';memory.revision++;
 const reverse=call({...input,revision:memory.revision});assert.equal(reverse.points,18);
 assert.deepEqual([reverse.x.start,reverse.x.stop,reverse.x.step,reverse.x.points],[0.5,0,-0.1,6]);
 assert.equal(memory.compiles,3);assert.deepEqual(effects,[]);
});
test('unsupported page, method, port, signal and repeats report an explicit issue without reaching the compiler',()=>{
 for(const [template,change] of [['time',()=>{}],['pund',()=>{}],['dc',f=>{f.state.routines.at(-1).loops='2';}],
  ['dc',f=>{f.page.sweep.loops='2';}],['dc',f=>{f.page.dc.preset='point-by-point';}],
  ['dc',f=>{f.page.dc.terminals.D.mode='current';}],['dc',f=>{f.page.dc.outputs='Id Ig';}],
  ['dc',f=>{f.page.dc.strategy.direction='bipolar';}],['dc',f=>{f.page.dc.target.y='Id';}],
  ['dc',f=>{f.state.portMapping.D='SMU3';for(const row of f.state.pages)row.terminals.find(t=>t.logical==='D').resource='SMU3';}]]){
  const f=fixture(template);change(f);const o=f.call();assert.equal(o.compiled,false);
  assert.ok(o.issue.code&&o.issue.reason&&o.issue.suggestion);assert.ok(!('points' in o));
  assert.equal(f.memory.compiles,0);assert.deepEqual(f.effects,[]);
 }
});
test('distinguish invalid settings, a grid rejected by the compiler and a valid smaller grid; hide raw error detail',()=>{
 const {call,page,memory,effects}=fixture('dc'),seg=page.dc.terminals.D.segments[0];
 seg.stop='PRIVATE_INPUT +';let o=call();assert.equal(o.compiled,false);assert.equal(o.issue.code,'MODEL_CHECK');
 assert.equal(o.issue.path,'dc.terminals.D.segments.0.stop');assert.equal(memory.compiles,0);
 seg.stop='1';seg.step='0.3';o=call();assert.equal(o.compiled,false);assert.equal(o.issue.code,'COMPILE_REJECTED');
 assert.match(o.issue.reason,/步长/);assert.equal(memory.compiles,1);
 seg.step='0.5';assert.equal(call().points,3);assert.deepEqual(effects,[]);
});
test('the saved mapping and evaluated constant are used even when D and G are swapped',()=>{
 const {state,page,input,call,memory,effects}=fixture();
 Object.assign(state.portMapping,{D:'SMU2',G:'SMU1'});
 page.variables=[{name:'bias',value:'0.25',unit:'V'}];
 page.dc.terminals.D.segments[0].value='bias * 2';
 const saved=JSON.stringify(state),o=call(input);
 assert.equal(o.compiled,true);assert.equal(o.x.resource,'SMU1');assert.equal(o.x.terminal,'G');
 assert.deepEqual(o.fixed,{terminal:'D',resource:'SMU2',unit:'V',value:0.5});
 assert.equal(JSON.stringify(state),saved);assert.doesNotMatch(JSON.stringify(o),/bias/);
 memory.afterCompile=v=>({...v,system:{...v.system,channels:{drain:1,gate:2}}});
 assert.equal(call().issue.code,'COMPILER_CONTRACT');assert.deepEqual(effects,[]);
});
test('the real compiler accepts a bounded 128 x 32 grid but rejects excess samples and P steps; never truncates',()=>{
 const {call,page,memory,effects}=fixture('output');
 for(const [x,p,ok] of [[128,32,true],[129,32,false],[2,33,false]]){
  for(const [k,n] of [['D',x],['G',p]])Object.assign(page.dc.terminals[k].segments[0],{method:'points',points:String(n)});
  const o=call();assert.equal(o.compiled,ok);
  if(ok){assert.equal(o.points,4096);assert.ok(JSON.stringify(o).length<1024);}
  else{assert.equal(o.issue.code,'COMPILE_REJECTED');assert.ok(!('points' in o));}
 }
 assert.equal(memory.compiles,3);assert.deepEqual(effects,[]);
});
test('reject a bad settings snapshot without forwarding project labels or trying to repair it',()=>{
 const {call,state,memory,effects}=fixture();state.pages[0].variables=[{name:'PRIVATE_NAME',value:'bad',unit:'V'}];
 assert.throws(()=>call(),e=>/快照/.test(e.message)&&!/PRIVATE/.test(e.message));
 assert.equal(memory.compiles,0);assert.deepEqual(effects,[]);
});
test('reject an unexpected executable, verified, or inconsistent compiler response; never echo nested internals',()=>{
 const {call,memory,effects}=fixture();
 for(const delta of [{canExecute:true},{physicalVerified:true},{capabilityVerified:true},{totalPoints:99},{system:null}]){
  memory.afterCompile=result=>({...result,...delta});
  const o=call();assert.equal(o.compiled,false);assert.equal(o.issue.code,'COMPILER_CONTRACT');assert.ok(!('points' in o));
 }
 memory.afterCompile=()=>{throw Error('PRIVATE_MESSAGE');};
 assert.equal(call().issue.code,'COMPILE_REJECTED');assert.deepEqual(effects,[]);
});
test('a project switch or edit during compilation revokes the response including failure details',()=>{
 for(const mutate of [m=>{m.tab='tab-X';},m=>{m.revision++;throw Error('PRIVATE_MESSAGE');}]){
  const {call,memory,effects}=fixture();memory.afterCompile=result=>{mutate(memory);return result;};
  assert.throws(()=>call(),/revision/);assert.equal(memory.compiles,1);assert.deepEqual(effects,[]);
 }
});

// The product fixture must agree with an independently executed parser, but
// never hand out its native-source rows, device status or instrument timing.
function simulation(template){
 const f=fixture(template),id='dkts.offline_simulate',cmd=f.commands.get(id);
 assert.ok(cmd,'missing offline_simulate');
 const simulate=(args,source='studio-ai-agent')=>{
  const result=plain(cmd.handler(args,{source}));
  assert.equal(result.schema,'dkts.offline-simulation.v1');assert.equal(result.mode,'offline-simulation');
  assert.equal(result.source,'offline-fixture');assert.equal(result.synthetic,true);
  assert.equal(result.hardwareVerified,false);assert.equal(result.canExecute,false);
  assert.equal(result.estimatedRunTimeS,null);assert.equal(result.includesDrafts,false);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|4200A-KXCI|rawKxci|serial|session|token|runId|planId|grant|lease|setup|cleanup|measurementCompleteness|drainCurrentA|"(timeS|sequence|rows|pageId|routineId|artifactId|complete|shutdown)"/i);
  assert.deepEqual(f.effects,[]);
  return result;
 };
 return {...f,cmd,simulate};
}
test('offline_simulate is a separate read-only command, never an execution or UI target',()=>{
 const {cmd,methods,input,effects}=simulation('dc'),id='dkts.offline_simulate';
 const spec=methods.tools().find(t=>t.id===id),d=cmd.meta.domainCommand;
 assert.equal(spec.readOnly,true);assert.equal(d.destructive,false);assert.equal(d.replayable,false);
 assert.deepEqual(plain(spec.inputSchema),plain(d.inputSchema));assert.equal(d.inputSchema.additionalProperties,false);
 assert.deepEqual(plain(d.inputSchema.required).sort(),['pageId','revision','scenario','tabId']);
 assert.deepEqual(Object.keys(d.inputSchema.properties).sort(),['cancelAfter','pageId','revision','scenario','tabId']);
 assert.deepEqual(plain(d.inputSchema.properties.scenario.enum),['full','short-read','cancel']);
 assert.equal(methods.presenceTarget(id,input),null);assert.match(methods.guide(),/dkts_offline_simulate/);
 assert.deepEqual(effects,[]);
});
for(const [template,expected] of [['dc',11],['transfer',11],['output',33]]){
 test('offline_simulate '+template+': full and partial samples match the independent parser and cannot enter real tables',()=>{
  const {bench,frame}=require('./dkts-offline-replay.cjs'),lab=bench();
  const {input,state,call,simulate,flow,memory}=simulation(template);
  const planned=call(),old=JSON.stringify(state),grant=plain(flow.grantStatus());
  const independent=lab.compile(state,input.pageId,template);
  const unused=()=>assert.fail('synthetic data reached Data Center');
  const modules=new Map(),window={DKDSPluginModules:{define:(id,k,v)=>modules.set(k,v)}};
  vm.runInNewContext(fs.readFileSync(path.join(dir,'measurement-data.js'),'utf8'),{window});
  const publish=rows=>modules.get('measurementData').publishRun({data:{model:{createTable:unused},artifacts:{publish:unused}}},
   {serial:'fixture-only',runId:'fixture-only',runState:'completed',rows});
  for(const source of ['studio-ai-agent','studio-mcp']){
   for(const [scenario,count] of [['full',expected],['short-read',3],['cancel',2],['cancel',0]]){
    const o=simulate({...input,scenario,...(scenario==='cancel'?{cancelAfter:count}:{})},source);
    assert.equal(o.simulated,true);assert.equal(o.scenario,scenario);
    assert.deepEqual(o.basis,planned.basis);assert.equal(o.templateId,template);
    assert.deepEqual([o.x,o.p,o.fixed],[planned.x,planned.p,planned.fixed]);
    assert.deepEqual([o.expected,o.received,o.missing,o.samples.length],[expected,count,expected-count,count]);
    assert.equal(o.outcome,scenario==='full'?'fixture-full':scenario==='cancel'?'fixture-cancelled':'fixture-partial');
    const oracle=count?independent.replay(frame(count)).samples:[];
    assert.deepEqual(o.samples,oracle.map(({index,timeS,fixtureIdA,status})=>({
     source:'offline-fixture',synthetic:true,index,xIndex:(index-1)%11+1,pIndex:template==='output'?Math.ceil(index/11):null,
     fixtureTimeS:timeS,fixtureIdA,fixtureStatus:status
    })));
    assert.deepEqual(o.fixtureStatusCounts,{N:oracle.filter(p=>p.status==='N').length,
     C:oracle.filter(p=>p.status==='C').length,unknown:oracle.filter(p=>p.status==='unknown').length});
    assert.throws(()=>publish(o.samples),count?/synthetic/:/No actual/);
    assert.throws(()=>publish(o.samples.map(row=>({...row,source:'4200A-KXCI-DO'}))),count?/synthetic/:/No actual/);
   }
  }
  assert.equal(memory.compiles,9);assert.equal(JSON.stringify(state),old);assert.deepEqual(plain(flow.grantStatus()),grant);
 });
}
test('offline_simulate cancellation is a deterministic cut, never a stop command; repeat calls share no result',()=>{
 const {simulate,input,state,memory}=simulation('output'),old=JSON.stringify(state);
 const full=()=>simulate({...input,scenario:'full'}),reference=full(),copy=full();
 copy.samples[1].fixtureIdA=0;copy.x.points=1;
 for(let n=0;n<33;n++){
  const cancelled=simulate({...input,scenario:'cancel',cancelAfter:n});
  assert.equal(cancelled.outcome,'fixture-cancelled');assert.equal(cancelled.missing,33-n);
  assert.deepEqual(cancelled.samples,reference.samples.slice(0,n));
 }
 assert.deepEqual(full(),reference);assert.equal(memory.compiles,36);assert.equal(JSON.stringify(state),old);
});
test('offline_simulate rejects payloads, fake plans, extra fields and contradictory or out-of-range cancellation',()=>{
 const {input,simulate,effects,memory}=simulation('dc'),valid={...input,scenario:'full'};
 for(const bad of [null,[],{},input,{...valid,scenario:'start'},{...valid,cancelAfter:0},{...valid,scenario:'short-read',cancelAfter:1},
   {...valid,scenario:'cancel'},...[-1,0.5,null,'1',33,Infinity].map(cancelAfter=>({...valid,scenario:'cancel',cancelAfter})),
   ...['hardware','inventory','signals','fixture','samples','raw','plan','planId','runId','token','canExecute','start','continueOnFinish',
   'sessionId','provider','repeat','authorization','rows','constructor','__proto__'].map(key=>({...valid,[key]:true}))])
  assert.throws(()=>simulate(bad));
 assert.equal(memory.reads,0);assert.equal(memory.compiles,0);assert.deepEqual(effects,[]);
 for(const n of [11,12,32]){
  const o=simulate({...input,scenario:'cancel',cancelAfter:n});
  assert.equal(o.simulated,false);assert.equal(o.issue.path,'cancelAfter');assert.ok(!('samples' in o));
 }
});
test('offline_simulate recompiles on every call, handles a shorter page and fails closed on missing or stale targets',()=>{
 const {input,simulate,memory,page,effects}=simulation('dc'),args={...input,scenario:'short-read'};
 assert.equal(simulate(args).missing,8);
 page.dc.terminals.D.segments[0].stop='0.2';memory.revision++;
 assert.throws(()=>simulate(args),/revision/);args.revision++;
 const short=simulate(args);assert.deepEqual([short.expected,short.received,short.missing],[3,2,1]);
 assert.equal(short.outcome,'fixture-partial');assert.deepEqual(short.fixtureStatusCounts,{N:1,C:1,unknown:0});
 assert.throws(()=>simulate({...args,pageId:'missing'}),/pageId/);
 assert.throws(()=>simulate({...args,tabId:'other'}),/revision/);
 memory.afterCompile=value=>{memory.revision++;return value;};
 assert.throws(()=>simulate(args),/revision/);assert.deepEqual(effects,[]);
});
test('offline_simulate rejects unsupported, invalid, executable, or oversized grids instead of inventing or clipping samples',()=>{
 for(const [template,change,code] of [['time',()=>{},'UNSUPPORTED'],
   ['dc',f=>{f.page.dc.terminals.D.segments[0].step='0.3';},'COMPILE_REJECTED'],
   ['dc',f=>{f.memory.afterCompile=o=>({...o,canExecute:true});},'COMPILER_CONTRACT'],
   ['dc',f=>{Object.assign(f.page.dc.terminals.D.segments[0],{method:'points',points:'34'});},'FIXTURE_LIMIT']]){
  const f=simulation(template);change(f);
  for(const scenario of ['full','short-read','cancel']){
   const o=f.simulate({...f.input,scenario,...(scenario==='cancel'?{cancelAfter:0}:{})});
   assert.equal(o.simulated,false);assert.equal(o.issue.code,code);assert.ok(!('samples' in o));
   assert.ok(o.issue.reason&&o.issue.suggestion);assert.ok(!('outcome' in o));
  }
 }
});

// Deterministic delivery, with explicit late and duplicate callbacks. The browser
// replay also uses the real pinned SDK clock and both channels.
function timeline(template='output'){
 const clock={now:1000,pending:[],disarms:0},dom={timeout(fn,ms){
  assert.equal(ms,250);assert.equal(clock.pending.length,0);
  if(clock.broken==='throw')throw Error('PRIVATE_SCHEDULER');
  if(clock.broken==='inline')fn();
  if(clock.broken==='invalid')return null;
  clock.pending.push(fn);
  return ()=>{clock.disarms++;clock.pending=clock.pending.filter(f=>f!==fn);};
 }};
 const tick=()=>{assert.equal(clock.pending.length,1);clock.now+=250;const fn=clock.pending.shift();fn();return fn;};
 const f=fixture(template,{dom,clock}),base='dkts.offline_simulation_';
 let serial=0;
 function call(action,args,source='studio-mcp'){
  const c=f.commands.get(base+action);assert.ok(c,'missing '+action);
  const result=plain(c.handler(args,{source,executionId:'cmd-fixture-'+(++serial)}));
  assert.equal(result.schema,'dkts.offline-simulation-task.v1');assert.equal(result.source,'offline-fixture');
  assert.equal(result.synthetic,true);assert.equal(result.canExecute,false);assert.equal(result.hardwareVerified,false);
  assert.equal(result.estimatedRunTimeS,null);assert.equal(result.includesDrafts,false);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|4200A-KXCI|rawKxci|serial|session|token|runId|planId|grant|lease|setup|cleanup|drainCurrentA|"(timeS|sequence|rows|pageId|routineId|artifactId|complete|shutdown)"/i);
  assert.deepEqual(f.effects,[]);
  return result;
 }
 const sync=()=>plain(f.commands.get('dkts.offline_simulate').handler({...f.input,scenario:'full'}));
 const ref=o=>({tabId:o.basis.tabId,revision:o.basis.revision,simulationId:o.simulationId});
 return {...f,clock,tick,call,base,sync,ref,begin:()=>call('begin',f.input),status:r=>call('status',r),cancel:r=>call('cancel',r)};
}
test('async fixture exposes write begin/cancel, read-only status and no UI, measurement or replay route',()=>{
 const {base,commands,methods,input,clock,memory,call,effects}=timeline();
 for(const name of ['begin','status','cancel']){
  const id=base+name,cmd=commands.get(id),spec=methods.tools().find(t=>t.id===id);
  assert.ok(cmd,'missing '+name);
  const domain=cmd.meta.domainCommand,keys=['revision',name==='begin'?'pageId':'simulationId','tabId'].sort();
  assert.equal(domain.destructive,name!=='status');assert.equal(spec.readOnly,name==='status');assert.equal(domain.replayable,false);
  assert.equal(spec.inputSchema.additionalProperties,false);assert.deepEqual(plain(spec.inputSchema),plain(domain.inputSchema));
  assert.deepEqual(plain(spec.inputSchema.required).sort(),keys);assert.deepEqual(Object.keys(spec.inputSchema.properties).sort(),keys);
  assert.equal(methods.presenceTarget(id,input),null);assert.ok(methods.guide().includes(id.replace('.','_')));
  for(const execution of [undefined,{},...['plugin','script','studio-mcp-resource'].map(source=>({source,executionId:'not-studio'})),
   {source:'studio-mcp',executionId:' '}])assert.throws(()=>cmd.handler(input,execution));
 }
 for(const field of ['inventory','grant','device','samples','start','token','planId','cancelAfter','scenario','continueOnFinish'])
  assert.throws(()=>call('begin',{...input,[field]:true}));
 assert.throws(()=>call('begin',{...input,revision:0}),/revision/);
 assert.equal(memory.compiles,0);assert.equal(clock.pending.length,0);assert.deepEqual(effects,[]);
});
test('async fixture begins empty, takes one callback per point, retains the actual prefix and cancels exactly once',()=>{
 const {begin,ref,tick,status,cancel,clock,sync,state,flow,memory}=timeline(),old=JSON.stringify(state),grant=plain(flow.grantStatus());
 const job=begin(),id=ref(job);assert.deepEqual([job.state,job.received,job.expected,job.samples],['running',0,33,[]]);
 assert.throws(begin);assert.equal(memory.compiles,1);
 const stale=tick();stale();assert.equal(status(id).received,1);
 for(let i=1;i<13;i++)tick();
 const copy=status(id),expected=sync().samples.slice(0,13);assert.deepEqual(copy.samples,expected);
 copy.samples[0].fixtureIdA=1;copy.fixtureStatusCounts.N=0;copy.x.points=0;
 const late=clock.pending[0],halt=cancel(id);late();
 assert.deepEqual([halt.state,halt.received,halt.missing,halt.x.points],['cancelled',13,20,11]);
 assert.deepEqual(halt.samples,expected);assert.deepEqual(halt.fixtureStatusCounts,{N:11,C:1,unknown:1});
 assert.deepEqual(cancel(id),halt);assert.deepEqual(status(id),halt);
 assert.equal(clock.disarms,1);assert.equal(clock.pending.length,0);assert.equal(memory.compiles,2);
 const next=ref(begin());assert.notEqual(next.simulationId,id.simulationId);
 assert.throws(()=>status(id));assert.throws(()=>cancel(id));late();assert.equal(status(next).received,0);
 assert.deepEqual(cancel(next).samples,[]);assert.equal(clock.pending.length,0);
 assert.equal(JSON.stringify(state),old);assert.deepEqual(plain(flow.grantStatus()),grant);
});
test('async fixture completes once, is byte-stable against the synchronous fixture and does not resurrect on late cancel',()=>{
 for(const template of ['dc','transfer','output']){
  const {begin,ref,status,cancel,tick,clock,sync}=timeline(template),job=begin(),id=ref(job),oracle=sync();
  let last;
  for(let n=0;n<oracle.expected;n++){assert.equal(status(id).state,'running');last=tick();}
  const completed=status(id);last();assert.deepEqual(cancel(id),completed);
  assert.deepEqual([completed.state,completed.received,completed.missing],['completed',oracle.expected,0]);
  for(const key of ['basis','x','p','fixed','samples','fixtureStatusCounts'])
   assert.equal(JSON.stringify(completed[key]),JSON.stringify(oracle[key]));
  assert.equal(clock.pending.length,0);assert.equal(clock.disarms,0);
 }
});
test('async fixture rejects wrong owner, version, task, injected arguments and cross-channel control',()=>{
 const {begin,ref,call,status,cancel,clock,flow,commands,input}=timeline(),id=ref(begin());
 for(const name of ['status','cancel']){
  for(const bad of [{},null,[],{...id,tabId:'tab-X'},{...id,revision:'7'},{...id,simulationId:'wrong'},{...id,token:'x'}])
   assert.throws(()=>call(name,bad));
  assert.throws(()=>call(name,id,'studio-ai-agent'));
 }
 assert.equal(status(id).state,'running');assert.equal(clock.pending.length,1);cancel(id);
 // No stale reference can resolve a replacement, even with a duplicate caller-side ID.
 const duplicate=()=>ref(commands.get('dkts.offline_simulation_begin').handler(input,{source:'studio-mcp',executionId:'cmd-dup'}));
 const first=duplicate();cancel(first);const second=duplicate();
 assert.notEqual(first.simulationId,second.simulationId);assert.throws(()=>cancel(first));cancel(second);
 assert.equal(flow.grantStatus().active,false);
});
test('async fixture invalidates on switch, edit, reset and disposal including late callbacks and same-ID reuse',()=>{
 for(const mode of ['switch','history','edit','reset','unload']){
  const {begin,ref,tick,status,cancel,clock,memory,flow}=timeline(),owner={};memory.history=owner;
  const id=ref(begin());tick();const queued=clock.pending[0];
  if(mode==='switch')memory.tab='tab-B';
  if(mode==='history')memory.history={};
  if(mode==='edit')memory.revision++;
  if(mode==='reset')flow.invalidateSimulation();
  if(mode==='unload')flow.disposeSimulation();
  assert.throws(()=>status(id));assert.throws(()=>cancel(id));queued();
  assert.equal(clock.pending.length,0);memory.tab='tab-A';memory.history=owner;memory.revision=7;
  assert.throws(()=>status(id));assert.throws(()=>cancel(id));
  if(mode==='unload')assert.throws(begin);
  else{const next=ref(begin());queued();assert.equal(status(next).received,0);cancel(next);}
 }
});
test('async fixture does not fabricate data on scheduler refusal, timeout, unsupported template or compiler denial',()=>{
 for(const mode of ['throw','invalid','inline','timeout','reversed','delayed-control']){
  const {begin,ref,tick,status,cancel,clock,sync}=timeline(),id=ref(begin());
  tick();const stalled=clock.pending[0],timer=['throw','invalid','inline'].includes(mode);
  if(timer)clock.broken=mode;else clock.now=mode==='reversed'?0:16000;
  if(mode!=='delayed-control')tick();
  const result=status(id);assert.equal(result.state,'failed');
  assert.equal(result.issue.code,timer?'FIXTURE_TIMER':'FIXTURE_TIMEOUT');
  assert.deepEqual(result.samples,sync().samples.slice(0,timer?2:1));
  stalled();assert.deepEqual(cancel(id),result);assert.equal(clock.pending.length,0);
 }
 for(const [template,change,code] of [['time',()=>{},'UNSUPPORTED'],
  ['dc',f=>{f.memory.afterCompile=c=>({...c,canExecute:true});},'COMPILER_CONTRACT'],
  ['output',f=>Object.assign(f.page.dc.terminals.D.segments[0],{method:'points',points:'12'}),'FIXTURE_LIMIT']]){
  const f=timeline(template);change(f);const failure=f.begin();
  assert.equal(failure.state,'rejected');assert.equal(failure.issue.code,code);
  assert.ok(!('simulationId' in failure||'samples' in failure));assert.equal(f.clock.pending.length,0);
 }
});
test('async fixture cancels at every 33-point prefix; it cannot be used as the input of a real run or stop',()=>{
 const {file}=require('../tools/dkds-source.cjs');
 const {validate}=require(file('src/core/plugins/kernel/modules/commands/domain.js'));
 const {begin,ref,tick,cancel,clock,sync,commands,effects}=timeline(),oracle=sync();
 for(let count=0;count<33;count++){
  const id=ref(begin());
  for(let i=0;i<count;i++)tick();
  const late=clock.pending[0],done=cancel(id);
  late();assert.deepEqual(cancel(id),done);
  assert.equal(done.state,'cancelled');assert.equal(done.missing,33-count);
  assert.deepEqual(done.samples,oracle.samples.slice(0,count));assert.equal(clock.pending.length,0);
  // Only parse schemas. No execution of any instrument-facing handler.
  for(const command of ['dkts.plan','dkts.start','dkts.stop']){
   const schema=commands.get(command).meta.domainCommand.inputSchema;
   for(const request of [id,done,{simulationId:id.simulationId}])assert.throws(()=>validate(schema,request));
  }
 }
 assert.deepEqual(effects,[]);
});
test('async fixture rejects a broken first clock without generating a sample or silently starting over',()=>{
 for(const mode of ['throw','invalid','inline']){
  const {begin,ref,status,cancel,clock,memory,effects}=timeline();
  clock.broken=mode;const failure=begin(),id=ref(failure);
  assert.equal(failure.state,'failed');assert.equal(failure.issue.code,'FIXTURE_TIMER');
  assert.deepEqual(failure.samples,[]);assert.equal(failure.missing,33);
  assert.deepEqual(status(id),failure);assert.deepEqual(cancel(id),failure);
  assert.equal(memory.compiles,1);assert.equal(clock.pending.length,0);assert.deepEqual(effects,[]);
 }
});

function routineFixture(templates=['transfer','output','dc'],loops=3){
 const f=fixture(templates[0]),{model,state,page,input,commands}=f;
 const routineId=page.routineId,id='dkts.offline_routine_compile',cmd=commands.get(id);
 assert.ok(cmd,'missing offline_routine_compile');
 for(const t of templates.slice(1))Object.assign(state,model.add(state,t,routineId));
 Object.assign(state,model.setRoutineLoops(state,routineId,loops));
 const pages=()=>state.pages.filter(p=>p.routineId===routineId);
 const request={tabId:input.tabId,revision:input.revision,routineId};
 const compile=(args=request,source='studio-ai-agent')=>{
  const o=plain(cmd.handler(args,{source}));
  assert.equal(o.schema,'dkts.offline-routine-compile.v1');assert.equal(o.mode,'offline-routine-compile');
  assert.equal(o.includesDrafts,false);assert.equal(o.source,'saved-routine');assert.equal(o.syntheticTopology,true);
  assert.equal(o.canExecute,false);assert.equal(o.hardwareVerified,false);assert.equal(o.estimatedRunTimeS,null);
  assert.deepEqual(o.basis,{tabId:args.tabId,revision:args.revision,savedRoutineId:args.routineId});
  assert.doesNotMatch(JSON.stringify(o),/PRIVATE|4200A-KXCI|rawKxci|serial|sessionId|token|runId|planId|grantId|lease|setup|cleanup|"reads"|"rows"|"pageId"|"routineId"|"input"|"commands"/i);
  if(!o.compiled)for(const k of ['totalPoints','pointsPerLoop','stages'])assert.ok(!(k in o),k);
  return o;
 };
 return {...f,id,cmd,request,pages,compile};
}
test('offline_routine_compile uses the saved order and loop count in one production sequence, without expanding loops or touching hardware',()=>{
 const {id,cmd,request,state,pages,memory,effects,compile,methods,flow,call}=routineFixture();
 const spec=methods.tools().find(t=>t.id===id),domain=cmd.meta.domainCommand;
 assert.equal(spec.readOnly,true);assert.equal(domain.replayable,false);assert.equal(domain.destructive,false);
 assert.equal(spec.inputSchema.additionalProperties,false);assert.deepEqual(plain(spec.inputSchema),plain(domain.inputSchema));
 assert.deepEqual(plain(spec.inputSchema.required).sort(),['revision','routineId','tabId']);
 assert.equal(methods.presenceTarget(id,request),null);assert.match(methods.guide(),/dkts_offline_routine_compile/);
 const ids=Array.from(pages(),p=>p.id),grant=plain(flow.grantStatus());
 state.activeId=state.pages[0].id;state.activeRoutineId=state.pages[0].routineId;state.activeDeviceId=state.devices[0].id;
 const snapshot=JSON.stringify(state);
 for(const source of ['studio-ai-agent','studio-mcp']){
  const o=compile(request,source);
  assert.equal(o.compiled,true);assert.equal(o.loops,3);assert.equal(o.pointsPerLoop,55);assert.equal(o.totalPoints,165);
  assert.deepEqual(o.stages,ids.map((savedPageId,i)=>({index:i+1,savedPageId,templateId:['transfer','output','dc'][i],points:[11,33,11][i]})));
 }
 assert.equal(memory.compiles,2);assert.equal(memory.sequences,2);
 assert.equal(call().issue.path,'routine.loops');assert.equal(memory.compiles,2);
 assert.equal(JSON.stringify(state),snapshot);assert.deepEqual(plain(flow.grantStatus()),grant);assert.deepEqual(effects,[]);
});
test('offline_routine_compile accepts only an exact saved cursor, never supplied pages, wiring, stage order, loops or approval',()=>{
 const {compile,request,memory,effects}=routineFixture();
 for(const args of [null,[],{},...Object.keys(request).map(k=>Object.fromEntries(Object.entries(request).filter(([n])=>n!==k))),
  ...[{tabId:'other'},{revision:6},{revision:'7'},{routineId:''},{routineId:1},{routineId:null},
   ...['pageId','templateId','ports','inventory','stages','loops','repeat','canExecute','grant','run','authorization','token','input','planId']
    .map(key=>({[key]:true}))].map(extra=>({...request,...extra}))])assert.throws(()=>compile(args));
 assert.equal(memory.reads,0);
 assert.throws(()=>compile({...request,routineId:'unknown'}),/routineId/);
 assert.equal(memory.compiles,0);assert.deepEqual(effects,[]);
});
test('offline_routine_compile never reports a partial point count and names the offending stage without echoing input',()=>{
 for(const [template,mutate,code,path] of [
  ['time',()=>{},'UNSUPPORTED','templateId'],['pund',()=>{},'UNSUPPORTED','templateId'],
  ['dc',p=>{p.sweep.loops='2';},'UNSUPPORTED','sweep.loops'],
  ['dc',p=>{p.dc.terminals.D.segments[0].stop='PRIVATE +';},'MODEL_CHECK','dc.terminals.D.segments.0.stop'],
  ['dc',p=>{p.dc.terminals.D.segments[0].step='0.3';},'COMPILE_REJECTED','dc.terminals.D.segments.0.step']]){
  const {compile,pages,memory,effects}=routineFixture(['transfer',template,'output']);
  const second=pages()[1];mutate(second);const result=compile();
  assert.equal(result.compiled,false);assert.equal(result.issue.code,code);assert.equal(result.issue.path,path);
  assert.equal(result.issue.stageIndex,2);assert.equal(result.issue.savedPageId,second.id);
  if(code!=='COMPILE_REJECTED')assert.equal(memory.compiles,0);
  assert.deepEqual(effects,[]);
 }
});
test('offline_routine_compile invalidates after reorder and re-evaluates the actual grid without materializing 10000 repetitions',()=>{
 const {compile,pages,model,state,request,memory,effects}=routineFixture(['dc','output'],10000);
 const [a,b]=pages();Object.assign(b.dc.terminals.D.segments[0],{stop:'0.2'});
 const o=compile();assert.equal(o.totalPoints,200000);assert.equal(o.pointsPerLoop,20);assert.equal(o.loops,10000);
 assert.equal(o.stages.length,2);assert.ok(JSON.stringify(o).length<1024);
 Object.assign(state,model.moveRoutinePage(state,{routineId:request.routineId,pageId:b.id,anchorPageId:a.id,position:'before'}));
 memory.revision++;assert.throws(()=>compile(request),/revision/);
 const next=compile({...request,revision:memory.revision});assert.equal(next.totalPoints,200000);
 assert.deepEqual(next.stages.map(s=>[s.savedPageId,s.points]),[[b.id,9],[a.id,11]]);
 assert.equal(memory.compiles,2);assert.deepEqual(effects,[]);
});
test('offline_routine_compile refuses excessive stage counts without truncating a routine',()=>{
 const {compile,memory,effects}=routineFixture(Array(33).fill('dc'),1);
 const result=compile();assert.equal(result.compiled,false);assert.equal(result.issue.path,'routine.pages');
 assert.equal(memory.compiles,0);assert.deepEqual(effects,[]);
});
test('offline_routine_compile rejects wrong counts, stage order and any executable or hardware-verified result, including nested ones',()=>{
 const {compile,memory,effects}=routineFixture();
 for(const alter of [o=>null,o=>({...o,plan:{kind:'routine',executable:true}}),
   o=>({...o,plan:{kind:'routine',hardwareVerified:true}}),o=>({...o,repeat:5}),o=>({...o,totalPoints:33}),o=>({...o,physicalVerified:true}),
   o=>({...o,canExecute:true}),o=>({...o,capabilityVerified:true}),o=>({...o,stages:null}),o=>({...o,stages:o.stages.slice(0,1)}),
   o=>({...o,stages:[...o.stages].reverse()}),o=>({...o,stages:o.stages.map(s=>({...s,index:1}))}),
   o=>({...o,stages:o.stages.map(s=>({...s,scope:{...s.scope,routineId:'wrong'}}))}),
   ...[{canExecute:true},{physicalVerified:true},{capabilityVerified:true},{totalPoints:17},{system:null}].map(delta=>o=>({...o,
    stages:o.stages.map(s=>({...s,compiled:{...s.compiled,...delta}}))}))]){
  memory.afterCompile=alter;const o=compile();assert.equal(o.compiled,false);assert.equal(o.issue.code,'COMPILER_CONTRACT');
 }
 memory.afterCompile=()=>{throw Error('PRIVATE_MESSAGE');};
 assert.equal(compile().issue.code,'COMPILE_REJECTED');assert.deepEqual(effects,[]);
});
test('offline_routine_compile revokes a stale result even if the sequence compiler throws',()=>{
 for(const throws of [false,true]){
  const {compile,memory,effects}=routineFixture();
  memory.afterCompile=v=>{memory.revision++;if(throws)throw Error('PRIVATE');return v;};
  assert.throws(()=>compile(),/revision/);assert.deepEqual(effects,[]);
 }
});

test('offline_routine_compile honors the exact stage and page grid boundaries without counting an invalid stage',()=>{
 const {compile,pages,memory,effects}=routineFixture([...Array(31).fill('dc'),'output'],2);
 const {D,G}=pages().at(-1).dc.terminals;
 Object.assign(D.segments[0],{method:'points',points:'128'});
 Object.assign(G.segments[0],{method:'points',points:'32'});
 const valid=compile();
 assert.equal(valid.stages.length,32);assert.equal(valid.stages[31].points,4096);
 assert.equal(valid.totalPoints,2*(31*11+4096));assert.equal(memory.compiles,1);
 D.segments[0].points='129';memory.revision++;
 const invalid=compile({tabId:memory.tab,revision:memory.revision,routineId:pages()[0].routineId});
 assert.equal(invalid.issue.code,'COMPILE_REJECTED');assert.equal(invalid.issue.stageIndex,32);
 assert.deepEqual(effects,[]);
});

test('diagnoseAll is strictly optional: legacy requests and successful plans keep the same result and one sequence compile',()=>{
 const {compile,request,memory,effects,id,cmd,methods}=routineFixture();
 const action=methods.tools().find(t=>t.id===id),schema=action.inputSchema;
 assert.equal(schema.properties.diagnoseAll.type,'boolean');
 assert.ok(!schema.required.includes('diagnoseAll'));
 assert.deepEqual(plain(cmd.meta.domainCommand.inputSchema),plain(schema));
 for(const diagnoseAll of [undefined,null,0,1,'true','false',{},[]])
  assert.throws(()=>compile({...request,diagnoseAll}),/diagnoseAll/);
 assert.equal(memory.reads,0);assert.equal(memory.compiles,0);
 const legacy=compile();
 assert.deepEqual(compile({...request,diagnoseAll:false}),legacy);
 assert.deepEqual(compile({...request,diagnoseAll:true},'studio-mcp'),legacy);
 assert.equal(legacy.pointsPerLoop,55);assert.equal(legacy.totalPoints,165);
 assert.equal(memory.sequences,3);assert.equal(memory.compiles,3);assert.deepEqual(effects,[]);
});

test('diagnoseAll reports unsupported, model and grid errors together in saved order, never partially compiling a routine',()=>{
 const {compile,request,pages,state,memory,effects}=routineFixture(['dc','time','output','dc','pund','transfer'],4);
 const [badStep,unsupported,badModel,badOutputs,pulse,okay]=pages();
 badStep.dc.terminals.D.segments[0].step='0.3';
 badModel.dc.terminals.D.segments[0].stop='PRIVATE_EXPRESSION +';
 badOutputs.dc.outputs='Id Ig';
 for(const p of [badStep,unsupported,badModel,badOutputs,pulse,okay])p.note='PRIVATE_NOTE';
 const snapshot=JSON.stringify(state);
 const legacy=compile();
 assert.equal(legacy.issue.stageIndex,2);
 assert.ok(!Object.hasOwn(legacy,'issues'));
 assert.deepEqual(compile({...request,diagnoseAll:false}),legacy);
 assert.equal(memory.compiles,0);
 const failures=compile({...request,diagnoseAll:true},'studio-mcp');
 assert.equal(failures.compiled,false);
 assert.deepEqual(failures.issue,failures.issues[0]);
 assert.deepEqual(failures.issues.map(({stageIndex,savedPageId,templateId,code,path})=>[stageIndex,savedPageId,templateId,code,path]),[
  [1,badStep.id,'dc','COMPILE_REJECTED','dc.terminals.D.segments.0.step'],
  [2,unsupported.id,'time','UNSUPPORTED','templateId'],
  [3,badModel.id,'output','MODEL_CHECK','dc.terminals.D.segments.0.stop'],
  [4,badOutputs.id,'dc','UNSUPPORTED','dc.outputs'],
  [5,pulse.id,'pund','UNSUPPORTED','templateId']
 ]);
 assert.ok(failures.issues.every(o=>o.reason&&o.suggestion&&Object.keys(o).length===7));
 for(const k of ['loops','totalPoints','pointsPerLoop','points','stages','x','p','fixed'])assert.ok(!Object.hasOwn(failures,k),k);
 assert.equal(memory.sequences,0);assert.equal(memory.compiles,2);
 assert.equal(state.activeId,okay.id);assert.equal(JSON.stringify(state),snapshot);assert.deepEqual(effects,[]);
});

test('diagnoseAll isolates every bad grid after the native sequence fails, and retains no partial plans',()=>{
 const {compile,request,pages,memory,effects}=routineFixture(['dc','output','transfer','output'],10000);
 const [x,p,valid,z]=pages();
 x.dc.terminals.D.segments[0].step='0.3';
 p.dc.terminals.G.segments[0].step='0.3';
 z.dc.terminals.D.segments[0].points='129';
 z.dc.terminals.D.segments[0].method='points';
 Object.assign(z.dc.terminals.G.segments[0],{method:'points',points:'32'});
 const r=compile({...request,diagnoseAll:true});
 assert.equal(r.compiled,false);
 assert.deepEqual(r.issue,r.issues[0]);
 assert.deepEqual(r.issues.map(o=>[o.stageIndex,o.savedPageId,o.code,o.path]),[
  [1,x.id,'COMPILE_REJECTED','dc.terminals.D.segments.0.step'],
  [2,p.id,'COMPILE_REJECTED','dc.terminals.G.segments.0.step'],
  [4,z.id,'COMPILE_REJECTED','dc']
 ]);
 assert.ok(!r.issues.some(o=>o.savedPageId===valid.id));
 assert.equal(memory.sequences,1);assert.equal(memory.compiles,5);assert.deepEqual(effects,[]);
});

test('diagnoseAll distinguishes projected stage failures from corrupt sequence identity or aggregate-only failure',()=>{
 const {compile,request,pages,memory,effects}=routineFixture();
 const requestAll={...request,diagnoseAll:true};
 memory.afterCompile=o=>o.plan.kind==='routine'?({...o,stages:o.stages.map((s,i)=>i===1?s:({...s,compiled:{...s.compiled,physicalVerified:true}}))}):o;
 const local=compile(requestAll);
 assert.equal(local.compiled,false);
 assert.deepEqual(local.issues.map(v=>[v.stageIndex,v.savedPageId,v.code]),[[1,pages()[0].id,'COMPILER_CONTRACT'],[3,pages()[2].id,'COMPILER_CONTRACT']]);
 assert.equal(memory.compiles,1);
 for(const update of [o=>({...o,stages:[...o.stages].reverse()}),o=>({...o,totalPoints:-1}),()=>{throw Error('PRIVATE_REASON')}]) {
  memory.afterCompile=o=>o.plan.kind==='routine'?update(o):o;
  const r=compile(requestAll);
  assert.equal(r.compiled,false);assert.deepEqual(r.issues,[r.issue]);assert.equal(r.issue.path,'routine');
  assert.ok(!Object.hasOwn(r.issue,'stageIndex'));assert.match(r.issue.code,/^(COMPILER_CONTRACT|COMPILE_REJECTED)$/);
 }
 assert.equal(memory.sequences,4);assert.equal(memory.compiles,7);assert.deepEqual(effects,[]);
});

test('diagnoseAll never bypasses the exact cursor or the 32-page cap, and revokes all diagnostics on a mid-read edit',()=>{
 for(const templates of [['dc','time','output'],['dc','dc','output']])for(const mode of ['switch','edited']){
  const {compile,request,pages,memory,effects}=routineFixture(templates);
  const requestAll={...request,diagnoseAll:true};
  assert.throws(()=>compile({...requestAll,revision:6}),/revision/);
  assert.throws(()=>compile({...requestAll,tabId:'tab-B'}),/revision/);
  assert.throws(()=>compile({...requestAll,pages:[]}));
  assert.equal(memory.reads,0);
  if(templates[1]==='dc')pages()[1].dc.terminals.D.segments[0].step='0.3';
  memory.afterCompile=o=>{
   if(mode==='switch')memory.tab='tab-C';else {memory.revision++;throw Error('PRIVATE');}
   return o;
  };
  assert.throws(()=>compile(requestAll),/revision/);
  assert.equal(memory.compiles,templates[1]==='dc'?2:1);assert.deepEqual(effects,[]);
 }
 for(const n of [32,33]){
  const {compile,request,memory,effects}=routineFixture(Array(n).fill('time'),1);
  const o=compile({...request,diagnoseAll:true});
  assert.equal(o.compiled,false);
  if(n===32){
   assert.equal(o.issues.length,32);assert.ok(o.issues.every((r,i)=>r.stageIndex===i+1&&r.code==='UNSUPPORTED'));
   assert.ok(JSON.stringify(o).length<16384);
  }else{assert.deepEqual(o.issues,[o.issue]);assert.equal(o.issue.path,'routine.pages');}
  assert.equal(memory.reads,1);assert.equal(memory.compiles,0);assert.deepEqual(effects,[]);
 }
});

// The offline test double exposes only the read-only admission witness.
test('offline compiler honors an accepted cooperative hot-update lease',()=>{
 const {call,memory,effects}=fixture();
 memory.hotUpdateHeld=true;
 assert.throws(()=>call(),/DKTS_PLUGIN_UPDATE_PENDING/);
 assert.equal(memory.compiles,0);assert.equal(memory.reads,0);assert.deepEqual(effects,[]);
 memory.hotUpdateHeld=false;assert.equal(call().compiled,true);
});

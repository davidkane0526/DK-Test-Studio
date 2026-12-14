'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const plain=x=>JSON.parse(JSON.stringify(x)),dir=path.resolve(__dirname,'../integrations/dkds-native');
function fixture(template='transfer'){
 const modules=new Map(),commands=new Map(),effects=[];
 const window={DKDSPluginModules:{define:(id,k,v)=>modules.set(k,v),require:(id,k)=>modules.get(k)}};
 for(const key of ['hardware-capabilities','measurement-plan','kxci-protocol','model','measurement-runtime','kxci-measurement','ai-workflow'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,key+'.js'),'utf8'),{window},{filename:key});
 const model=modules.get('model'),caps=modules.get('dkts-capabilities'),compiler=modules.get('dkts-kxci-measurement');
 const state=model.addDevice(model.initial(),template),page=state.pages.at(-1);
 page.name='PRIVATE_NAME';page.note='PRIVATE_NOTE';
 const memory={tab:'tab-A',revision:7,reads:0,compiles:0,afterCompile:v=>v};let methods;
 const forbidden=key=>()=>{effects.push(key);throw Error('Unexpected '+key);};
 // Never provide an instrument, session, live runtime, data APIs or execution methods.
 const deny=prefix=>new Proxy({},{get:(_,key)=>forbidden(prefix+String(key))()});
 const available={measurementRuntime:{pageToSweepProgram:modules.get('measurementRuntime').pageToSweepProgram},
  'dkts-capabilities':caps,'dkts-kxci-measurement':{compileSweep(input,hardware){
   memory.compiles++;
   assert.equal(input.executionMode,'system');assert.equal(input.pageKind,'dc');
   assert.equal(hardware.capabilities,caps);
   assert.deepEqual(plain(hardware.inventory),{slots:[{family:'SMU',channel:1},{family:'SMU',channel:2}]});
   const compiled=compiler.compileSweep(input,hardware);
   assert.equal(compiled.physicalVerified,false);assert.equal(compiled.capabilityVerified,false);
   assert.equal(compiled.canExecute,false);
   return memory.afterCompile(compiled);
  }}};
 const ctx={modules:{require:key=>available[key]||forbidden('module:'+key)()},
  commands:{register:(id,handler,meta)=>commands.set(id,{handler,meta})},
  state:{create:()=>({get:()=>({}),patch:forbidden('journal')})},
  project:{current:()=>memory.tab?{id:memory.tab}:null,capture:forbidden('capture')},
  capabilities:{register:(id,spec)=>{methods=spec.methods;},invoke:forbidden('provider')},
  io:deny('io.'),data:deny('data.'),events:deny('events.')};
 const flow=modules.get('aiWorkflow').create(ctx,{runtime:deny('runtime.'),model,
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

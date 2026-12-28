'use strict';
// The actual DKTS compiler and runner, with a synthetic KXCI adapter. No real instrument.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const k=require('../integrations/dkds-native/kxci-measurement.js');
const capabilities=require('../integrations/dkds-native/hardware-capabilities.js');
const inventory={physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[
 {family:'SMU',channel:1,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,
  ratingsVerified:true,powerClass:'medium',preamplifier:false}
]};
const hardware={inventory,capabilities};
const timed={executionMode:'smu-timed',token:1,smuTimed:{cycles:1,signals:[{terminal:'D',quantity:'Current'}],
 channels:[{role:'drain',resource:'SMU1',mode:'voltage',levels:[0.1],limit:0.001}],
 plan:{channels:1,signals:1,segments:[{durationMs:60000,startMs:0,firstReadMs:17,readings:600}],cycleMs:60000,readsPerCycle:600,
  ranges:{D:{rangeA:0.001,preamp:false}},plc:0.01,readMs:11,stepMs:100}}};
const routine={executionMode:'routine',repeat:2,stages:[
 {scope:{pageId:'time-1',routineId:'r'},input:timed},{scope:{pageId:'time-2',routineId:'r'},input:timed}]};
function latch(){
 let enter,resume;
 return {entered:new Promise(r=>{enter=r;}),waiting:new Promise(r=>{resume=r;}),enter:()=>enter(),resume:()=>resume()};
}
function setup(blocks={}){
 const program=k.compileSweep(timed,hardware).smuPulse,commands=[],lease={active:0};
 const signature=program.signature.split(';').map(x=>x.replaceAll(':',',')).join(';');
 let didExecute=false,busy=false;
 const controller={status:()=>({phase:'connected'}),beginSystemProgram(){},endSystemProgram(){},
  async measurementExchange(command){
   commands.push(command);
   if(blocks.before&&command===program.description){blocks.before.enter();await blocks.before.waiting;}
   if(command===program.description){if(blocks.gdReadError)throw Error('GD fixture: peer reset');return blocks.badGd?'wrong ABI':signature;}
   if(command===program.moduleExecute){didExecute=true;busy=true;return 'ACK';}
   if(command==='SP')return busy?'16':'0';
   if(command===program.receipt){blocks.read?.enter();await blocks.read?.waiting;return '1';}
   if(command==='GN skipped')return '0';
   if(command==='GN rv 600')return Array(600).fill('N 1E-6').join(';');
   if(command==='GN rt 600')return Array.from({length:600},(_,i)=>String(17+i*100)).join(';');
   if(command==='GN rd 600')return Array(600).fill('11').join(';');
   if(command==='GN et 2')return '0;60000';
   if(command==='GN ed 2')return '0;0';
   if(command==='ZE'){
    blocks.shut?.enter();await blocks.shut?.waiting;
    if(blocks.failZe)throw Error('ZE unavailable');
   }
   return 'ACK';
  }};
 const runner=k.createRunner({controller,execution:{begin(){lease.active++;return {end(){lease.active--;}};}},
  async wait(){
   assert.ok(didExecute&&busy);
   blocks.module?.enter();await blocks.module?.waiting;busy=false;
  }});
 return {commands,runner,lease,start:input=>runner.start(input,hardware,'CONFIRM_WIRING_AND_OUTPUT')};
}
for(const [label,input] of [['single',timed],['routine',routine]]){
 test(label+': timed stop waits for the module, retains 600 readings, and reports shutdown acknowledgment only',{timeout:2000},async()=>{
  const module=latch(),read=latch(),shut=latch();
  const {commands,runner,lease,start}=setup({module,read,shut});
  const initial=start(input);
  assert.equal(initial.stopCapability.mode,label==='single'?'deferred':'stage-dependent');
  assert.equal(initial.stopCapability.guaranteedShutdownWithinMs,null);
  if(label==='routine')assert.equal(initial.stopCapability.deferredStages.length,2);
  await module.entered;
  const stopped=runner.stop();
  assert.equal(stopped.state,'stopping');
  assert.equal(stopped.shutdown,'pending');
  assert.equal(stopped.stopPhase,'waiting-for-module');
  assert.equal(stopped.activeStopCapability.plannedModuleDurationMs,60000);
  assert.ok(stopped.stopRequestedAt);
  assert.equal(runner.stop().stopRequestedAt,stopped.stopRequestedAt);
  assert.ok(!commands.some(c=>['AB','ME4','ZE'].includes(c)));
  assert.equal(lease.active,1);
  assert.throws(()=>start(input),/执行或关断尚未完成/);
  module.resume();
  await read.entered;
  assert.equal(runner.status().stopPhase,'reading-results');
  read.resume();
  await shut.entered;
  assert.equal(runner.status().stopPhase,'sending-shutdown');
  assert.equal(runner.status().totalRows,600);
  assert.equal(runner.status().shutdown,'pending');
  shut.resume();
  const end=await runner.waitForCompletion();
  assert.equal(end.state,'stopped');
  assert.equal(end.shutdown,'commands-sent');
  assert.equal(end.stopPhase,undefined);
  assert.equal(end.timedModuleCompletedBeforeStop,true);
  assert.equal(end.stopRequestedAt,stopped.stopRequestedAt);
  assert.equal(end.totalRows,600);
  assert.equal(runner.status(599).rows[0].timeS,59.917);
  assert.equal(lease.active,0);
  const commandsOnly=commands.filter(c=>c!=='SP');
  assert.deepEqual(commandsOnly.slice(-3),['DE','SS','ZE']);
  assert.equal(commandsOnly.filter(c=>c.startsWith('EX DKTSsmu ')).length,1);
  assert.ok(!commands.some(c=>['AB','ME4'].includes(c)));
 });
}
test('a stop before EX prevents timed output',{timeout:2000},async()=>{
 const before=latch();
 const {commands,runner,start}=setup({before});
 start(timed);
 await before.entered;
 assert.equal(runner.stop().stopPhase,'before-module');
 before.resume();
 const end=await runner.waitForCompletion();
 assert.deepEqual([end.state,end.shutdown,end.totalRows],['stopped','not-started',0]);
 assert.equal(end.timedModuleCompletedBeforeStop,undefined);
 assert.ok(!commands.some(c=>c.startsWith('EX DKTSsmu ')));
});
test('ZE failure keeps an unconfirmed shutdown lock and the acquired rows',{timeout:2000},async()=>{
 const module=latch();
 const {runner,start}=setup({module,failZe:true});
 start(timed);
 await module.entered;
 runner.stop();
 module.resume();
 const end=await runner.waitForCompletion();
 assert.deepEqual([end.state,end.shutdown,end.totalRows],['failed','unconfirmed',600]);
 assert.match(end.error,/ZE unavailable/);
 assert.throws(()=>start(timed),/关断未获确认/);
});
test('DKTS MCP plan, start, stop, status, and stored run report deferred status without claiming an output reading',{timeout:2000},async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 let workflowModule;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/ai-workflow.js'),'utf8'),
  {window:{DKDSPluginModules:{define(id,name,value){workflowModule=value;}}},console});
 const module=latch(),{runner,start}=setup({module});
 const compiled=k.compileSweep(timed,hardware);
 const commands=new Map(),project={id:'fixture-project'};
 const page={id:'p1',kind:'time',routineId:'r1',name:'Timed fixture'};
 const projectState={pages:[page],routines:[{id:'r1',deviceId:'d1',loops:'1'}],
  devices:[{id:'d1',name:'Fixture'}],activeRoutineId:'r1'};
 const ctx={state:{create(value){return {get:()=>value,patch:patch=>Object.assign(value,patch)};}},
  project:{current:()=>project},data:{artifacts:{listMetadata:()=>[]}},
  capabilities:{register(){}},commands:{register:(name,handler)=>commands.set(name,handler)},events:{emit(){}}};
 let started=false,standing='test-4200';
 const runtime={prepare:()=>({ready:true,canExecute:true,pointCount:600,stopCapability:compiled.stopCapability}),
  status:()=>({connection:{phase:'connected',identity:{serial:'test-4200'}},run:runner.status(),runId:'fixture-run',
   activeProjectRun:started,shutdownUnknown:runner.status().shutdown==='unconfirmed'}),
  start(){started=true;start(timed);return {runId:'fixture-run'};},stop:()=>runner.stop()};
 const workflow=workflowModule.create(ctx,{model:{},runtime,state:()=>projectState,standingSerial:()=>standing,clearStanding:()=>{standing='';}});
 const call=(id,args)=>commands.get('dkts.'+id)(args||{},{source:'studio-mcp'});
 const plan=call('plan',{pageId:'p1'});
 assert.equal(plan.preview.stopCapability.mode,'deferred');
 assert.equal(plan.preview.stopCapability.guaranteedShutdownWithinMs,null);
 assert.equal(call('start',{planId:plan.id}).stopCapability.mode,'deferred');
 await module.entered;
 const status=call('stop',{runId:'fixture-run'});
 assert.equal(status.run.stopPhase,'waiting-for-module');
 assert.equal(status.run.shutdownEvidence,'unknown');
 assert.equal(status.nextRun.blocker,'BUSY');
 assert.ok(status.run.stopRequestedAt);
 module.resume();
 const final=await runner.waitForCompletion();
 workflow.recordFinish({runId:'fixture-run',run:final,rows:final.totalRows});
 const stored=call('run_record',{runId:'fixture-run'});
 assert.equal(stored.stopCapability.mode,'deferred');
 assert.equal(stored.stopRequestedAt,status.run.stopRequestedAt);
 assert.equal(stored.shutdown,'commands-sent');
 assert.equal(stored.shutdownEvidence,'unknown');
 assert.equal(stored.timedModuleCompletedBeforeStop,true);
});

test('Smutimed runner archives signed Ib and Vb separately from the planned B bias',async()=>{
 const hw={...hardware,inventory:{...inventory,slots:[...inventory.slots,{...inventory.slots[0],channel:2}]}};
 const t=timed.smuTimed,p0=t.plan;
 const input={...timed,smuTimed:{...t,signals:[...t.signals,{terminal:'B',quantity:'Current'},{terminal:'B',quantity:'Voltage'}],
  channels:[...t.channels,{role:'body',resource:'SMU2',mode:'voltage',levels:[-0.25],limit:0.001}],
  plan:{...p0,channels:2,signals:3,ranges:{...p0.ranges,B:p0.ranges.D},readsPerCycle:1,cycleMs:100,
   segments:[{durationMs:100,startMs:0,firstReadMs:17,readings:1}]}}};
 const p=k.compileSweep(input,hw).smuPulse,commands=[];
 const replies=new Map([[p.description,p.signature.replaceAll(':',',')],[p.receipt,'1'],['GN skipped','0'],
  ['GN rv 3','N 1E-6;N -3E-8;N -2.4E-1'],['GN rt 1','17'],['GN rd 1','33'],['GN et 2','0;100'],['GN ed 2','0;0']]);
 const runner=k.createRunner({controller:{status:()=>({phase:'connected'}),beginSystemProgram(){},endSystemProgram(){},
  async measurementExchange(c){commands.push(c);return c==='SP'?'0':replies.get(c)??'ACK';}},
  execution:{begin(){return {end(){}};}},wait:async()=>{}});
 runner.start(input,hw,'CONFIRM_WIRING_AND_OUTPUT');
 const result=await runner.waitForCompletion();
 assert.equal(result.state,'completed',result.error);
 const [row]=runner.status(0).rows;
 assert.deepEqual([row.drainCurrentA,row.bodyCurrentA,row.bodyVoltageV,row.plannedBodyVoltageV],[1e-6,-3e-8,-0.24,-0.25]);
 assert.equal(commands.filter(c=>c===p.moduleExecute).length,1);
 assert.ok(commands.includes('ZE'));
});

// Re-enter the real runner after a failed GD; never synthesize an installation or replay EX.
for(const [failure,detail] of [['read','GD fixture: peer reset'],['mismatch','不匹配']]){
 test('KULT SMU '+failure+' shows the instrument-local plugin card without starting EX; explicit next run recovers',async()=>{
  const blocks=failure==='read'?{gdReadError:true}:{badGd:true};const f=setup(blocks);
  f.start(timed);const r=await f.runner.waitForCompletion();assert.equal(r.state,'failed');assert.ok(r.error.includes('GD DKTSsmu Smutimed'));assert.ok(r.error.includes(detail));
  assert.match(r.error,/4200A 本机/);assert.match(r.error,/插件管理器 → Keithley 4200A/);assert.match(r.error,/远程电脑/);assert.doesNotMatch(r.error,/install-.*\.cmd/i);assert.ok(!f.commands.some(c=>c.startsWith('EX ')));
  blocks.gdReadError=blocks.badGd=false;f.start(timed);const next=await f.runner.waitForCompletion();assert.equal(next.state,'completed');assert.equal(next.totalRows,600);assert.equal(f.commands.filter(c=>c.startsWith('EX ')).length,1);
 });
}

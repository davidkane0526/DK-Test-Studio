'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const modules=new Map(),window={DKDSPluginModules:{define:(_o,n,value)=>modules.set(n,value),require:(_o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities','measurement-plan','model','kxci-measurement','measurement-runtime','measurement-data'])
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',file+'.js'),'utf8'),{window,console});
const h=modules.get('dkts-capabilities'),k=modules.get('dkts-kxci-measurement'),m=modules.get('model'),r=modules.get('measurementRuntime');
const inventory={physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[
 {family:'PMU',channel:1,type:'PMU',physicalType:'PMU',rpmCount:0,rpmChannels:[],physicalIdentityVerified:true,ratingsVerified:true},
 {family:'SMU',channel:3,type:'SMU',physicalType:'SMU',powerClass:'medium',preamplifier:false,physicalIdentityVerified:true,ratingsVerified:true}]};
const hw={inventory,capabilities:h};
function program(){
 let s=m.add(m.validate(m.initial()),'pmu-smu-hybrid');
 s=m.edit(s,'D',{resource:'SMU3'});s=m.edit(s,'G',{resource:'PMU1-1'});s=m.edit(s,'B',{resource:'PMU1-2'});
 const p=s.pages.find(x=>x.id===s.activeId),v=p.timing;
 assert.equal(p.template,'pmu-smu-hybrid');
 assert.equal(v.terminal,'G');assert.equal(v.arbPartner.terminal,'B');
 for(const arb of [v.arb,v.arbPartner.arb])arb.blocks.push({...arb.blocks[0]});
 const input={executionMode:'pulse',settings:v,resource:'PMU1-1',wiringConfirmed:true,
  smuBias:[{channel:3,voltageV:0.1,complianceA:0.001,logical:'D'}],
  arbPartner:{settings:{...v,...v.arbPartner},resource:'PMU1-2',wiringConfirmed:true}};
 return {executionMode:'routine',repeat:1,stages:r.planHybridStages(p,input,{pageName:p.name})};
}
test('hybrid template compiles two independently timed PMU bursts and direct D post-reads',()=>{
 const input=program();
 assert.deepEqual(Array.from(input.stages,x=>x.scope.hybrid.phase),['burst','post-burst','burst','post-burst']);
 const c=k.compileSweep(input,hw);
 assert.equal(c.canExecute,true);
 assert.deepEqual(Array.from(c.stages,x=>Boolean(x.compiled.pulse)),[true,false,true,false]);
 assert.deepEqual(Array.from(c.stages[1].compiled.userReads,x=>[x.role,x.current,x.voltage]),[['drain',true,true]]);
 assert.equal(c.stages[1].compiled.totalPoints,1);
 assert.equal(c.stages[0].compiled.pulse.drainPreTriggerRead,undefined);
});

test('post-read follows positive idle and OFF receipts, keeps real D rows separate and skips reading on failed PMU cleanup',async()=>{
 for(const failOff of [false,true]){
  const trace=[],rows=[];
  const c=k.compileSweep(program(),hw);
  let pulseActive=false,ends=0;
  const result=await k.executeNativeSequence(c,{
   command:async cmd=>{
    trace.push(cmd);
    if(cmd===':PMU:EXECUTE')pulseActive=true;
    if(cmd===':PMU:TEST:STATUS?'){if(pulseActive){ends++;pulseActive=false;}return '0';}
    if(failOff&&cmd===':PMU:OUTPUT:STATE 1,0')throw Error('disconnect');
    if(cmd.startsWith(':PMU:DATA:COUNT?'))return '1';
    if(cmd.startsWith(':PMU:DATA:GET '))return '0.5,1E-9,0.0005,0';
    if(cmd==='TV3')return 'NCV+1.0000E-01';
    if(cmd==='SP')return '0';
    return 'ACK';
   },
   executeUser:async (stage,push)=>{
    assert.equal(pulseActive,false);
    assert.equal(trace.filter(x=>x===':PMU:OUTPUT:STATE 1,0').length,ends);
    assert.equal(trace.filter(x=>x===':PMU:OUTPUT:STATE 2,0').length,ends);
    assert.equal(stage.channels.drain,3);
    trace.push('independent-D-read');
    push([{drainCurrentA:-2e-9,drainVoltageV:0.099}]);
    return {state:'completed',shutdown:'commands-sent'};
   },
   cancelled:()=>false,wait:async()=>{},onBatch:b=>rows.push(...b),beginProgram(){},endProgram(){},onPreview(){}
  });
  if(failOff){
   assert.equal(result.shutdown,'unconfirmed');
   assert.ok(!trace.includes('independent-D-read'));
  }else{
   assert.equal(result.state,'completed',result.error);
   const actual=rows.filter(row=>row.pulseReadPhase==='post-burst');
   assert.equal(actual.length,2);
   assert.deepEqual(actual.map(x=>x.pulseBurst),[1,2]);
   assert.ok(actual.every(x=>x.drainCurrentA===-2e-9&&x.drainVoltageV===0.099&&x.timeS>=0&&x.timeOrigin==='host-observed-pmu-idle'));
   assert.ok(rows.filter(r=>r.pulseResource).every(r=>r.pulseReadPhase===undefined));
  }
 }
});

test('one PMU/SMU scan supports opposite ramps, zero crossings and independently fixed D bias',()=>{
 let state=m.add(m.validate(m.initial()),'pmu-smu-interleave');
 state=m.edit(state,'D',{resource:'SMU3'});state=m.edit(state,'G',{resource:'PMU1-1'});state=m.edit(state,'B',{resource:'PMU1-2'});
 const page=state.pages.find(x=>x.id===state.activeId);
 const timing=page.timing;
 timing.interleave={...timing.interleave,steps:'3',gateStartV:'-0.2',gateStopV:'0.2',
  bodyStartV:'0.3',bodyStopV:'-0.3',drainStartV:'-0.1',drainStopV:'-0.1'};
 const points=m.interleavePlan(timing);
 const input=program().stages[0].input;
 const stages=r.planHybridStages(page,{...input,settings:timing,arbPartner:{...input.arbPartner,
  settings:{...timing,...timing.arbPartner}}},{pageName:page.name},points);
 const result=k.compileSweep({executionMode:'routine',stages,repeat:1},hw);
 assert.equal(result.canExecute,true);
 assert.deepEqual(Array.from(points,x=>[x.gateV,x.bodyV,x.drainV]),[[-0.2,0.3,-0.1],[0,0,-0.1],[0.2,-0.3,-0.1]]);
 assert.deepEqual(Array.from(result.stages,x=>x.scope.hybrid.phase),['burst','post-burst','burst','post-burst','burst','post-burst']);
 assert.deepEqual(Array.from(result.stages.filter(x=>x.compiled.pulse),x=>x.compiled.pulse.segments[1].stopV),[-0.2,0,0.2]);
 assert.deepEqual(Array.from(result.stages.filter(x=>!x.compiled.pulse),x=>x.compiled.plan.xSweep.segments[0].startV),[-0.1,-0.1,-0.1]);
 timing.interleave={...timing.interleave,steps:'3',drainStartV:'0.1',drainStopV:'-0.1'};
 assert.deepEqual(Array.from(m.interleavePlan(timing),x=>x.drainV),[0.1,0,-0.1]);
});

test('archive groups alternating SMU readings into one scan table without substituting programmed voltage',()=>{
 const data=modules.get('measurementData'),tables=[];
 const ctx={data:{model:{createTable:s=>({...s,kind:'data.table',rowCount:s.columns[0].values.length})},
  artifacts:{publish:t=>{tables.push(t);return {changed:true};}}}};
 const stamp='2026-12-21T14:30:00Z';
 const points=[{gate:-1,body:1,d:0.1,v:0.098,i:-2e-9},{gate:1,body:-1,d:0.1,v:0.099,i:3e-9}];
 const stageResults=points.map((point,i)=>({pageId:'page',routineId:'routine',pageName:'交错 · SMU 段后 '+(i+1),routineCycle:1,stageIndex:2*i+2,
  state:'completed',shutdown:'commands-sent',hybrid:{phase:'post-burst',interleaved:true,burst:i+1,pmuIdleObservedAtMs:Date.parse(stamp)},rows:1}));
 const rows=points.map((p,i)=>({pageId:'page',routineId:'routine',routineCycle:1,stageIndex:2*i+2,stageSequence:1,sequence:i+1,
  interleavePoint:i+1,programmedGatePmuV:p.gate,programmedBodyPmuV:p.body,programmedDrainSmuV:p.d,
  drainVoltageV:p.v,drainCurrentA:p.i,timeS:0.25,measurementStatus:'N',measurementCompleteness:'complete',source:'4200A-KXCI-TI',
  rawKxciResponse:'NC'+p.i}));
 const report=data.publishSequence(ctx,{runId:'interleaved',serial:'fixture',startedAt:stamp,runState:'completed',stageResults,rows});
 assert.deepEqual(Array.from(report.errors),[]);
 assert.equal(tables.length,1);assert.equal(tables[0].rowCount,2);
 const values=key=>Array.from(tables[0].columns.find(c=>c.key===key).values);
 assert.deepEqual(values('programmedGatePmuV'),[-1,1]);
 assert.deepEqual(values('programmedDrainSmuV'),[0.1,0.1]);
 assert.deepEqual(values('drainVoltageV'),[0.098,0.099]);
 assert.deepEqual(values('drainCurrentA'),[-2e-9,3e-9]);
 assert.equal(tables[0].metadata.dktsHybrid.timeOrigin,'host-observed-pmu-idle');
});

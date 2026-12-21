'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const modules=new Map(),window={DKDSPluginModules:{define:(_o,n,value)=>modules.set(n,value),require:(_o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities','measurement-plan','model','kxci-measurement','measurement-runtime'])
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

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {bench,frame}=require('./dkts-offline-replay.cjs');
for(const [template,x,p,points] of [['dc','D',null,11],['transfer','G',null,11],['output','D','G',33]]){
 test(template+': preview axes match a non-executable compile; explicit fixture data stays out of Data Center',()=>{
  const lab=bench(),state=lab.seed(template),old=JSON.stringify(state);
  const {shape,replay}=lab.compile(state,state.activeId,template);
  assert.deepEqual(shape.plan,{x,p,outputs:['Id'],preset:'optimized'});
  assert.equal(shape.mode,'offline-fixture');assert.equal(shape.synthetic,true);
  assert.equal(shape.x,11);assert.equal(shape.p,p?3:0);assert.equal(shape.expected,points);
  assert.equal(shape.hardwareVerified,false);assert.equal(shape.canExecute,false);
  assert.throws(()=>{shape.canExecute=true;},TypeError);
  const result=replay(frame(points));
  assert.equal(result.received,points);assert.equal(result.missing,0);assert.equal(result.coverage,'all-fixture-points');
  assert.deepEqual(result.samples.slice(0,3),[
   {index:1,timeS:0.01,fixtureIdA:1e-8,status:'N'},
   {index:2,timeS:0.02,fixtureIdA:2e-8,status:'C'},
   {index:3,timeS:0.03,fixtureIdA:3e-8,status:'unknown'}]);
  assert.doesNotMatch(JSON.stringify(result),/4200A-KXCI|rawKxci|measurementCompleteness|runId|planId|grantId|lease|token|setup|cleanup/);
  lab.rejectPublication(result);
  assert.equal(JSON.stringify(state),old);
 });
}
test('a new step stop recompiles from actual settings rather than a dormant points field or the previous run',()=>{
 const lab=bench();
 for(const [template,before,after] of [['dc',11,3],['transfer',11,3],['output',33,9]]){
  const original=lab.seed(template),changed=lab.seed(template,'0.2');
  const run=state=>lab.compile(state,state.activeId,template);
  const a=run(original),b=run(changed);
  assert.equal(a.shape.expected,before);assert.equal(b.shape.expected,after);
  assert.equal(b.replay(frame(after)).missing,0);assert.throws(()=>b.replay(frame(before)));
  assert.equal(a.replay(frame(after)).missing,before-after);
 }
});
test('a 3-point prefix stays partial, padded samples remain missing and a subsequent fixture is independent',()=>{
 const lab=bench(),s=lab.seed('transfer'),{replay}=lab.compile(s,s.activeId,'transfer');
 const prefix=replay(frame(3)),padded=replay({times:'0.01,0.02,0.03,0,0',values:'N1E-8,C2E-8,3E-8,0,0'});
 assert.deepEqual(padded,prefix);assert.equal(prefix.received,3);assert.equal(prefix.missing,8);
 assert.equal(prefix.coverage,'fixture-prefix');lab.rejectPublication(prefix);
 const next=replay({times:'0.5',values:'N-5E-8'});
 assert.deepEqual(next.samples,[{index:1,timeS:0.5,status:'N',fixtureIdA:-5e-8}]);
 assert.equal(next.missing,10);assert.equal(prefix.received,3);
});
test('invalid frames and oversize vectors fail closed rather than becoming complete data',()=>{
 const lab=bench(),s=lab.seed('dc'),{replay}=lab.compile(s,s.activeId,'dc');
 for(const [times,values] of [['0.01,0.02','N1E-8'],['0.02,0.01','N1E-8,C2E-8'],['0.01,0,0.03','N1E-8,C2E-8,N3E-8'],
  ['0,0','0,0'],['-1','N1E-8'],['0.01','UNAVAILABLE'],['0.01','bad'],['0.01','N9.91E37'],['0.01','N1E309'],
  ['0.01','N'+'0'.repeat(512)]])assert.throws(()=>replay({times,values}));
 assert.throws(()=>replay(frame(12)));
 assert.equal(replay(frame(11)).missing,0);
});
test('no topology, missing SMU, wrong object or unsupported family never falls back to a default test',()=>{
 const lab=bench(),s=lab.seed('transfer'),unsupported=lab.seed('pund');
 assert.throws(()=>lab.compile(s,s.activeId,'transfer',null),/KCon/);
 assert.throws(()=>lab.compile(s,s.activeId,'transfer',1),/SMU2/);
 assert.throws(()=>lab.compile(s,'page-123','transfer'),/not a supported/);
 assert.throws(()=>lab.compile(s,s.activeId,'dc'),/not a supported/);
 assert.throws(()=>lab.compile(unsupported,unsupported.activeId,'pund'),/not a supported/);
});
test('the serialized page must belong to the offline receipt and never supply a grant or repeat',()=>{
 const lab=bench(),s=lab.seed('transfer'),receipt={deviceId:s.activeDeviceId,routineId:s.activeRoutineId,
  pageId:s.activeId,templateId:'transfer',created:true,hardwareVerified:false,canExecute:false};
 assert.equal(lab.handoff(s,receipt).shape.expected,11);
 for(const change of [{deviceId:s.devices[0].id},{routineId:s.routines[0].id},{pageId:s.pages[0].id}])
  assert.throws(()=>lab.handoff(s,{...receipt,...change}),/ownership mismatch/);
 for(const change of [{canExecute:true},{created:false},{hardwareVerified:true}])
  assert.throws(()=>lab.handoff(s,{...receipt,...change}),/offline creation receipt/);
 assert.throws(()=>lab.handoff(s,{...receipt,unexpected:{grantId:'fixture-only'}}),/unexpected ticket/);
 s.routines.find(r=>r.id===s.activeRoutineId).loops='2';
 assert.throws(()=>lab.handoff(s,receipt),/repeated routine/);
});

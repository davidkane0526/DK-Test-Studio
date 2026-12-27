'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const modules=new Map(),window={DKDSPluginModules:{define:(_o,n,v)=>modules.set(n,v),require:(_o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities','measurement-plan','corun-wire','corun-task','model','kxci-measurement','measurement-runtime','measurement-data'])
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',file+'.js'),'utf8'),{window,console});
const h=modules.get('dkts-capabilities'),k=modules.get('dkts-kxci-measurement'),m=modules.get('model'),r=modules.get('measurementRuntime');
const inventory={physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[
 {family:'PMU',channel:1,type:'PMU',physicalType:'PMU',rpmCount:0,rpmChannels:[],physicalIdentityVerified:true,ratingsVerified:true},
 {family:'SMU',channel:3,type:'SMU',physicalType:'SMU',powerClass:'medium',preamplifier:false,physicalIdentityVerified:true,ratingsVerified:true}]};
const hw={inventory,capabilities:h},alias='pmu-smu-timeline',old=['pmu-smu-hybrid','pmu-smu-interleave','pmu-smu-corun'];
const page=s=>s.pages.find(x=>x.id===s.activeId);
function wired(template){
 let s=m.add(m.validate(m.initial()),template);
 s=m.edit(s,'D',{resource:'SMU3'});s=m.edit(s,'G',{resource:'PMU1-1'});s=m.edit(s,'B',{resource:'PMU1-2'});
 return s;
}
function compile(s){
 const p=page(s),v=p.timing,co=p.template==='pmu-smu-corun';
 const input={executionMode:co?'pmu-smu-corun':'pulse',settings:v,resource:'PMU1-1',wiringConfirmed:true,
  smuBias:[{channel:3,voltageV:Number(v.sequenceDrainBias.voltageV),complianceA:Number(v.sequenceDrainBias.complianceA),logical:'D'}],
  arbPartner:{settings:{...v,...v.arbPartner},resource:'PMU1-2',wiringConfirmed:true}};
 if(co){
  input.corunTopology={serial:'test',sessionId:'fixture',verified:true,pmuCard:1,channels:[{card:1,channel:1,rpm:false},{card:1,channel:2,rpm:false}],smu:3,smuDirect:true,rpmMappedSmu:[],rpmMappingComplete:true};
  return k.compileSweep(input,hw);
 }
 const scan=p.template==='pmu-smu-interleave'?m.interleavePlan(v):null;
 return k.compileSweep({executionMode:'routine',repeat:1,stages:r.planHybridStages(p,input,{pageName:'same fixture'},scan)},hw);
}
function signatures(compiled){
 if(compiled.corun)return JSON.stringify(compiled.corun.wireInput);
 return JSON.stringify(compiled.stages.map(x=>({phase:x.scope.hybrid.phase,burst:x.scope.hybrid.burst,point:x.scope.hybrid.interleaved?{g:x.scope.hybrid.gateV,b:x.scope.hybrid.bodyV,d:x.scope.hybrid.drainV}:null,pulse:x.compiled.pulse,channels:x.compiled.channels,userReads:x.compiled.userReads,plan:x.compiled.plan})));
}
test('one new entry and unchanged legacy saved snapshots/actual compiler route',()=>{
 const entries=m.testCategories([...m.KINDS.filter(x=>x.id!=='iv'&&!old.includes(x.id)),m.MIXED_TIMELINE_KIND]).flatMap(c=>[c.parentKind?.id,...c.kinds.map(x=>x.id)]);
 assert.equal(entries.filter(x=>x===alias).length,1);assert(!entries.some(x=>old.includes(x)));
 for(const route of old){
  const s=wired(route),p=page(s),before=JSON.stringify(s),legacyPlan=compile(s);
  assert.equal(m.displayTemplateOf(p),alias);
  m.stepsOf(p);m.stepIssue(p);assert.equal(JSON.stringify(s),before);
  assert.equal(signatures(compile(m.validate(s))),signatures(legacyPlan));
  const id=p.id,name=p.name,fromSettings=m.editPage(s,{kind:alias,name});
  assert.equal(page(fromSettings).id,id);assert.equal(page(fromSettings).template,route);
  assert.equal(signatures(compile(fromSettings)),signatures(legacyPlan));
 }
 const created=wired(alias);
 assert.equal(m.displayTemplateOf(page(created)),alias);assert.equal(page(created).template,'pmu-smu-hybrid');
 assert.deepEqual(Array.from(compile(created).stages,x=>x.scope.hybrid.phase),['burst','post-burst']);
});
const row=(us,G,B,D,read='')=>({durationUs:String(us),G:String(G),B:String(B),D:String(D),read:[...read].flatMap(k=>['I'+k.toLowerCase(),'V'+k.toLowerCase()]).join(', ')});
const table=(rows,extra={})=>{const s=m.editSteps(wired(alias),{rows,...extra});assert.equal(m.stepIssue(page(s)),null);return s;};
test('D ticked on a pulse step runs the verified CoRun wire with both channels continuous, never an after-pulse read',()=>{
 const s=table([row(200000,.5,.4,.1,'GD'),row(1000,0,0,.1)]);
 assert.equal(page(s).template,'pmu-smu-corun');
 const co=compile(s);assert(co.corun);assert.equal(co.stages,undefined);
 // One read that ends inside the 200 ms step; 20 ms tolerance.
 const [first,,pairs,grace]=co.corun.wireInput.opts.slice(2);
 assert.ok(first>0&&first+.0134+grace<=.2,first);assert.equal(pairs,1);assert.equal(grace,.02);
 const v=page(s).timing;
 for(const [arb,level] of [[v.arb,.5],[v.arbPartner.arb,.4]]){
  const seg=arb.blocks[0].segments;assert.equal(Number(seg[0].startV),0);assert.equal(Number(seg.at(-1).stopV),0);
  seg.forEach((item,i)=>{if(i)assert.equal(item.startV,seg[i-1].stopV);});assert.equal(Math.max(...seg.map(item=>Number(item.stopV))),level);
 }
});
test('D ticked on rest steps cuts the table into ordered bursts and reads, each with its own D',()=>{
 const s=table([row(1000,-.2,.3,.1,'G'),row(20000,0,0,.1,'D'),row(1000,.4,-.3,.1,'G'),row(20000,0,0,.2,'D')]);
 assert.equal(page(s).template,'pmu-smu-hybrid');
 const p=m.resolveSteps(page(s)),input={executionMode:'pulse',settings:p.timing,resource:'PMU1-1',wiringConfirmed:true,
  smuBias:[{channel:3,voltageV:.1,complianceA:Number(p.timing.sequenceDrainBias.complianceA),logical:'D'}],arbPartner:{settings:{...p.timing,...p.timing.arbPartner},resource:'PMU1-2',wiringConfirmed:true}};
 const c=k.compileSweep({executionMode:'routine',repeat:1,stages:r.planHybridStages(p,input,{pageName:'same fixture'},p.stepPlan.bursts)},hw);
 assert.equal(c.canExecute,true);
 assert.deepEqual(Array.from(c.stages,x=>x.scope.hybrid.phase),['burst','post-burst','burst','post-burst']);
 assert.deepEqual(Array.from(p.stepPlan.bursts,x=>[x.gateV,x.bodyV,x.drainV,x.readV,x.settleMs]),[[-.2,.3,.1,.1,20],[.4,-.3,.1,.2,20]]);
});
test('without a B port the same stages run on the G channel alone; no second-channel command is sent',()=>{
 for(const template of ['pmu-smu-hybrid','pmu-smu-interleave']){
  const both=wired(template),alone=m.edit(both,'B',{resource:'None'}),p=page(alone),v=p.timing;
  assert.equal(m.mixedSinglePmu(page(both)),false);assert.equal(m.mixedSinglePmu(p),true);
  const scan=template==='pmu-smu-interleave'?m.interleavePlan(v):null;
  const input={executionMode:'pulse',settings:v,resource:'PMU1-1',wiringConfirmed:true,singlePmu:true,
   smuBias:[{channel:3,voltageV:Number(v.sequenceDrainBias.voltageV),complianceA:Number(v.sequenceDrainBias.complianceA),logical:'D'}]};
  const c=k.compileSweep({executionMode:'routine',repeat:1,stages:r.planHybridStages(p,input,{pageName:'same fixture'},scan)},hw),pair=compile(both);
  assert.equal(c.canExecute,true);assert.equal(c.stages.length,pair.stages.length);
  c.stages.forEach((stage,i)=>{
   const pulse=stage.compiled.pulse;if(!pulse)return assert.deepEqual(stage.compiled.channels,pair.stages[i].compiled.channels);
   const other=pair.stages[i].compiled.pulse,commands=[...pulse.setup,...pulse.reads,...pulse.cleanup];
   // Channel 2 appears in no command, and every channel-1 command is the one of the two-channel plan.
   assert.ok(!commands.some(x=>/^:PMU:[A-Z:?]+ 2(,|$)/.test(x)),commands.find(x=>/^:PMU:[A-Z:?]+ 2(,|$)/.test(x)));
   for(const command of pulse.setup)assert.ok(other.setup.includes(command),command);
   assert.equal(pulse.drainRangeCommand,other.drainRangeCommand);assert.deepEqual(pulse.smuBias,other.smuBias);
   assert.equal(pulse.channels,undefined);assert.equal(pulse.role,'gate');
  });
 }
 // The co-run instrument module always drives two channels, so B stays required there.
 assert.equal(m.mixedSinglePmu(page(m.edit(wired('pmu-smu-corun'),'B',{resource:'None'}))),false);
 // A missing B still blocks the plan when the flag is absent: a two-channel plan is never thinned silently.
 const p=page(wired('pmu-smu-hybrid'));
 assert.throws(()=>r.planHybridStages(p,{settings:p.timing,smuBias:[{channel:3,voltageV:.1,complianceA:.001,logical:'D'}]},{}),/双 PMU/);
});
test('each saved record holds only the signals its terminal was asked for',()=>{
 const own=(us,G,B,D,read)=>({...row(us,G,B,D),read}),s=table([own(1000,.5,.5,.1,'Ig, Ib, Vb'),own(20000,0,0,.1,'Id')]);
 const p=m.resolveSteps(page(s)),input={executionMode:'pulse',settings:p.timing,resource:'PMU1-1',wiringConfirmed:true,
  smuBias:[{channel:3,voltageV:.1,complianceA:.001,logical:'D'}],arbPartner:{settings:{...p.timing,...p.timing.arbPartner},resource:'PMU1-2',wiringConfirmed:true}};
 const [burst,read]=r.planHybridStages(p,input,{savedColumns:['pulseVoltageV','pulseCurrentA','gateVoltageV','gateCurrentA','bodyVoltageV','bodyCurrentA','timeS']},p.stepPlan.bursts);
 assert.deepEqual(Array.from(read.scope.savedColumns),['timeS','drainCurrentA']);
 // Both are still measured, so nothing about the instrument commands changes.
 assert.deepEqual(Array.from(read.input.requestedOutputs),['Id','Vd']);
 const data=modules.get('measurementData'),saved=[];
 const ctx={data:{model:{createTable:spec=>({kind:'data.table',rowCount:spec.columns[0].values.length,...spec})},artifacts:{publish:x=>{saved.push(x);return {id:String(saved.length),...x};}}}};
 const sample=(n,resource,role)=>({sequence:n,rawKxciResponse:'0.5,1e-6',source:'4200A-KXCI-PMU',pulseResource:resource,timeS:n*1e-6,pulseVoltageV:.5,pulseCurrentA:1e-6,[role+'VoltageV']:.5,[role+'CurrentA']:1e-6,plannedXVoltageV:.5,cycle:1,point:n,measurementStatus:'N',measurementCompleteness:'complete'});
 const scope={...burst.scope,pulseTerminals:{'PMU1-1':'G','PMU1-2':'B'}};
 data.publishRun(ctx,{rows:[sample(1,'PMU1-1','gate'),sample(2,'PMU1-1','gate'),sample(3,'PMU1-2','body'),sample(4,'PMU1-2','body')],scope,runId:'t',serial:'test',startedAt:'2026-12-23T00:00:00Z',finishedAt:'2026-12-23T00:00:01Z',runState:'completed'});
 assert.equal(saved.length,2);
 const has=(i,key)=>saved[i].columns.some(column=>column.key===key);
 assert.deepEqual([has(0,'gateCurrentA')||has(0,'pulseCurrentA'),has(0,'gateVoltageV')||has(0,'pulseVoltageV')],[true,false],'G keeps Ig only');
 assert.deepEqual([has(1,'bodyCurrentA')||has(1,'pulseCurrentA'),has(1,'bodyVoltageV')||has(1,'pulseVoltageV')],[true,true],'B keeps Ib and Vb');
});
test('unmeasured long holds preserve the same actual mixed-route commands and co-run ABI as a manual subdivision',()=>{
 const source=()=>Array.from({length:127},()=>row(1000,.5,-.5,.1,'GB'));
 const hold=[row(5e6,.5,-.5,.1)],pieces=Array.from({length:5},()=>row(1e6,.5,-.5,.1));
 // In the first case D is read after the pulse; in the second D is read in
 // the final short plateau. The long hold itself requests no signal.
 for(const tail of [[row(20000,0,0,.1,'D')],[row(200000,.5,-.5,.1,'GBD')]]){
  const a=m.editSteps(wired(alias),{rows:[...source(),...hold,...tail],acquire:'spot',rateHz:'2000'});
  const b=m.editSteps(wired(alias),{rows:[...source(),...pieces,...tail],acquire:'spot',rateHz:'2000'});
  assert.equal(m.stepIssue(page(a)),null);assert.equal(m.stepIssue(page(b)),null);
  const qa=m.resolveSteps(page(a)),qb=m.resolveSteps(page(b));
  assert.deepEqual(JSON.parse(JSON.stringify(qa.timing.arb)),JSON.parse(JSON.stringify(qb.timing.arb)));
  assert.deepEqual(JSON.parse(JSON.stringify(qa.timing.corun)),JSON.parse(JSON.stringify(qb.timing.corun)));
  const x=compile(a),y=compile(b);assert.equal(signatures(x),signatures(y));
 }
});

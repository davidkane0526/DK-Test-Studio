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
  const ui=m.mixedTimelineView(p);
  assert.equal(ui.route,route);assert.equal(JSON.stringify(s),before);
  assert.equal(signatures(compile(m.validate(s))),signatures(legacyPlan));
  const id=p.id,name=p.name,fromSettings=m.editPage(s,{kind:alias,name});
  assert.equal(page(fromSettings).id,id);assert.equal(page(fromSettings).template,route);
  assert.equal(signatures(compile(fromSettings)),signatures(legacyPlan));
 }
 const created=wired(alias);
 assert.equal(m.displayTemplateOf(page(created)),alias);assert.equal(page(created).template,'pmu-smu-hybrid');
 assert.equal(signatures(compile(created)),signatures(compile(wired('pmu-smu-hybrid'))));
});
test('D read inside the waveform uses the same verified CoRun wire, not an idle-read fallback',()=>{
 const s=wired(alias),oldPage=page(wired('pmu-smu-corun')),v=oldPage.timing;
 const view=m.mixedTimelineView(oldPage);
 // All changes are supplied together to keep boundary/limit validation atomic.
 const converted=m.editMixedTimeline(s,{read:{anchor:'during',offsetMs:view.read.offsetMs,intervalMs:view.read.intervalMs,pairs:view.read.pairs,plc:view.read.plc,graceMs:view.read.graceMs},
  timingPatch:{mode:v.mode,rateHz:v.rateHz,arb:v.arb,arbPartner:v.arbPartner,sequenceDrainBias:v.sequenceDrainBias}});
 assert.equal(page(converted).id,page(s).id);
 assert.equal(page(converted).template,'pmu-smu-corun');
 assert.equal(signatures(compile(converted)),signatures(compile(wired('pmu-smu-corun'))));
 const co=compile(converted);assert(co.corun);assert.equal(co.pulse,undefined);
});
test('D after-point reads retain the ordered physical burst/idle plan and scan through zero',()=>{
 const s=wired('pmu-smu-interleave');
 const changed=m.editMixedTimeline(s,{read:{anchor:'after-point',offsetMs:'20'},scan:{steps:'3',gateStartV:'-0.2',gateStopV:'0.2',bodyStartV:'0.3',bodyStopV:'-0.3',drainStartV:'-0.1',drainStopV:'-0.1'}});
 const p=page(changed),c=compile(changed);
 assert.equal(p.template,'pmu-smu-interleave');
 assert.deepEqual(Array.from(c.stages,x=>x.scope.hybrid.phase),['burst','post-burst','burst','post-burst','burst','post-burst']);
 assert.deepEqual(Array.from(m.interleavePlan(p.timing),x=>[x.gateV,x.bodyV,x.drainV]),[[-0.2,0.3,-0.1],[0,0,-0.1],[0.2,-0.3,-0.1]]);
});

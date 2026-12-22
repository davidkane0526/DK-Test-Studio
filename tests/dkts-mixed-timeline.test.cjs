'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
const m=modules.get('model'),r=modules.get('measurementRuntime'),k=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
const json=x=>JSON.parse(JSON.stringify(x)),page=s=>s.pages.find(p=>p.id===s.activeId);
const H='pmu-smu-hybrid',I='pmu-smu-interleave',C='pmu-smu-corun',A='pmu-smu-timeline';
const fresh=id=>m.add(m.initial(),id);
const errorField=(expected)=>error=>error.field===expected;
const completeSingle=m=>({steps:'1',gateStopV:m.gateStartV,bodyStopV:m.bodyStartV,drainStopV:m.drainStartV});
const hw={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[
 {family:'SMU',channel:3,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false},
 {family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}]},capabilities:cap};
function input(p){
 const t=p.timing;
 return {executionMode:p.template===C?C:'pulse',settings:t,resource:'PMU1-1',wiringConfirmed:true,
  arbPartner:{settings:{...t,...t.arbPartner,arbPartner:null},resource:'PMU1-2',wiringConfirmed:true},
  smuBias:[{channel:3,logical:'D',voltageV:Number(t.sequenceDrainBias.voltageV),complianceA:Number(t.sequenceDrainBias.complianceA)}],
  corunTopology:{pmuCard:1,smu:3}};
}
test('one menu item, old templates and wave values are not rewritten merely by viewing',()=>{
 const ids=m.testCategories(m.KINDS).flatMap(x=>x.kinds.map(row=>row.id));
 assert.equal(ids.filter(x=>x===A).length,1);
 assert.equal(m.MIXED_TIMELINE_KIND.id,A);
 assert.ok(!m.KINDS.some(x=>x.id===A),'menu alias is not an offline persisted kind');
 assert.equal(page(m.addRoutine(m.initial(),undefined,A)).template,H);
 for(const [kind,anchor] of [[H,'after-group'],[I,'after-point'],[C,'during']]){
  const s=fresh(kind),before=JSON.stringify(s);
  const v=m.mixedTimelineView(page(s));
  assert.equal(v.route,kind);assert.equal(v.read.anchor,anchor);
  assert.equal(m.templateOf(page(s)),kind);assert.equal(m.displayTemplateOf(page(s)),A);
  assert.equal(m.parentOf(page(s)),'arb');assert.ok(m.isMixedTimelineTemplate(kind));
  v.read.offsetMs='999';if(v.scan)v.scan.steps='999';
  assert.equal(JSON.stringify(s),before);
  assert.equal(JSON.stringify(m.editPage(s,{kind:A})),before);
  assert.ok(!ids.includes(kind));
 }
 const s=fresh(A);
 assert.equal(page(s).template,H);assert.equal(page(s).name,'PMU / SMU 联合时序');
 assert.equal(page(m.add(s,A)).name,'PMU / SMU 联合时序 2');
 assert.equal(m.mixedTimelineView(page(fresh('pund'))),null);
 assert.throws(()=>m.validate({...s,pages:s.pages.map(p=>p.id===s.activeId?{...p,template:A}:p)}),errorField('template'));
});
test('after group changes only actual drain wait and preserves project data, page identity/ports and waveform',()=>{
 const s=json(fresh(A));
 s.offlineData={old:115};
 const p=page(s),v=m.editMixedTimeline(s,{read:{offsetMs:'17'}}),q=page(v);
 assert.equal(q.template,H);assert.equal(m.mixedTimelineView(q).read.offsetMs,'17');
 assert.equal(q.timing.sequenceDrainBias.postBurstDelayMs,'17');
 assert.deepEqual(json(q.timing.arb),p.timing.arb);
 assert.deepEqual(json(q.terminals),p.terminals);
 assert.deepEqual(json(v.offlineData),{old:115});assert.equal(q.id,p.id);assert.equal(q.name,p.name);
 const stages=r.planHybridStages({...q,terminals:q.terminals.map(t=>t.logical==='D'?{...t,resource:'SMU3'}:t)},input(q),{});
 assert.equal(stages[1].input.sweepProgram.xSweep.segments[0].delayMs,17);
 assert.throws(()=>m.editMixedTimeline(s,{read:{offsetMs:'2.5'}}),errorField('sequenceDrainBias.postBurstDelayMs'));
 assert.throws(()=>m.editMixedTimeline(s,{read:{pairs:'3'}}),errorField('mixedTimeline.read.anchor'));
});
test('after point evaluates real scan rows; multi-point conversion blocked unless explicit fixed one point',()=>{
 const base=fresh(I),p=page(base),v=m.mixedTimelineView(p);
 const s=m.editMixedTimeline(base,{scan:{gateStartV:'-0.1',gateStopV:'-0.5'},read:{offsetMs:'45'}});
 const q=page(s),steps=m.interleavePlan(q.timing);
 assert.equal(steps.length,5);assert.equal(steps[0].gateV,-.1);assert.equal(steps.at(-1).gateV,-.5);
 assert.ok(steps.every(x=>x.settleMs===45));
 assert.deepEqual(json(q.timing.arb),json(p.timing.arb));
 assert.throws(()=>m.editMixedTimeline(s,{read:{anchor:'after-group'}}),errorField('interleave.steps'));
 assert.throws(()=>m.editMixedTimeline(s,{read:{offsetMs:'1'},scan:{settleMs:'2'}}),errorField('interleave.settleMs'));
 const once=m.editMixedTimeline(s,{read:{anchor:'after-group'},scan:completeSingle(m.mixedTimelineView(q).scan)});
 const one=page(once);
 assert.equal(one.template,H);assert.equal(one.timing.sequenceDrainBias.postBurstDelayMs,'45');
 assert.equal(one.timing.arb.blocks.length,1);assert.equal(one.timing.arb.blocks[0].segments[1].startV,'-0.1');
 assert.equal(one.timing.arbPartner.arb.blocks[0].segments[1].startV,'0.1');
 assert.equal(one.id,q.id);
 const roundtrip=page(m.editMixedTimeline(once,{read:{anchor:'after-point'}}));
 assert.equal(roundtrip.template,I);assert.equal(roundtrip.timing.interleave.gateStartV,'-0.1');
 assert.equal(roundtrip.timing.interleave.settleMs,'45');
 assert.equal(v.scan.steps,'5');
});
test('default merged waveform can become one after-point scan without loss; arbitrary or multi-loop cannot',()=>{
 const base=fresh(A),p=page(base);
 const q=page(m.editMixedTimeline(base,{read:{anchor:'after-point',offsetMs:'12'}}));
 const points=m.interleavePlan(q.timing);
 assert.equal(q.template,I);assert.equal(points.length,1);assert.equal(points[0].settleMs,12);
 assert.deepEqual(json(points[0].gateBlock),json(p.timing.arb.blocks[0]));
 const mult=JSON.parse(JSON.stringify(base));page(mult).timing.arb.blocks[0].loops='2';
 page(mult).timing.arbPartner.arb.blocks[0].loops='2';
 assert.throws(()=>m.editMixedTimeline(mult,{read:{anchor:'after-point'}}),errorField('mixedTimeline.read.anchor'));
 const scan=fresh(I),set=m.editMixedTimeline(scan,{scan:{...completeSingle(m.mixedTimelineView(page(scan)).scan),drainStartV:'.2',drainStopV:'.2'}});
 assert.throws(()=>m.editMixedTimeline(set,{read:{anchor:'after-group'}}),errorField('sequenceDrainBias.voltageV'));
});
test('during actual co-run preserves waveform passes compiler, refuses incompatible cadence, range or shape',()=>{
 const base=fresh(C),p=page(base),s=m.editMixedTimeline(base,{read:{offsetMs:'60',pairs:'2',intervalMs:'70',plc:'0.1',graceMs:'7'}}),q=page(s);
 assert.equal(q.template,C);assert.equal(q.timing.corun.firstMs,'60');assert.equal(q.timing.corun.pairs,'2');
 assert.deepEqual(json(q.timing.arb),json(p.timing.arb));
 const compiled=k.compileSweep(input(q),hw);
 assert.deepEqual(json(compiled.corun.wireInput.opts.slice(2)),[.06,.07,2,.007]);
 assert.throws(()=>m.editMixedTimeline(base,{read:{offsetMs:'501',pairs:'1'}}),errorField('corun.firstMs'));
 assert.throws(()=>m.editMixedTimeline(base,{read:{offsetMs:'249',intervalMs:'2',graceMs:'0',pairs:'2'}}),errorField('corun.firstMs'));
 assert.throws(()=>m.editMixedTimeline(base,{read:{intervalMs:'2',graceMs:'2'}}),errorField('corun.graceMs'));
 assert.throws(()=>m.editMixedTimeline(base,{timingPatch:{sequenceDrainBias:{currentRangeA:'auto'}}}),errorField('sequenceDrainBias.currentRangeA'));
 assert.throws(()=>m.editMixedTimeline(base,{timingPatch:{sequenceDrainBias:{currentRangeA:'0.01'}}}),errorField('sequenceDrainBias.currentRangeA'));
 assert.throws(()=>m.editMixedTimeline(base,{timingPatch:{arbPartner:{channel:'1'}}}),errorField('arbPartner.channel'));
 const group=m.editMixedTimeline(base,{read:{anchor:'after-group',offsetMs:'11'}});
 assert.equal(page(group).template,H);assert.equal(page(group).timing.sequenceDrainBias.currentRangeA,'0.001');
 assert.deepEqual(json(page(group).timing.arb),json(p.timing.arb));
 assert.equal(page(m.editMixedTimeline(group,{read:{anchor:'during',offsetMs:'25',intervalMs:'20',pairs:'5'}})).template,C);
 assert.throws(()=>m.editMixedTimeline(fresh(A),{read:{anchor:'during'}}),errorField('sequenceDrainBias.currentRangeA'));
 assert.throws(()=>m.editMixedTimeline(base,{timingPatch:{unreviewed:1}}),errorField('timing'));
});

test('late first slot or short cadence compiles; instrument missed rows remain visibly partial',()=>{
 const base=fresh(C);
 const late=page(m.editMixedTimeline(base,{read:{offsetMs:'249',pairs:'1'}}));
 const one=k.compileSweep(input(late),hw);
 assert.equal(one.corun.wireInput.opts[2],.249);
 assert.equal(one.corun.wireInput.opts[4],1);
 const short=page(m.editMixedTimeline(base,{read:{intervalMs:'2',graceMs:'0',pairs:'2'}}));
 const two=k.compileSweep(input(short),hw);
 assert.deepEqual(json(two.corun.wireInput.opts.slice(3)),[.002,2,0]);
 // ABI kind 2 is a missed read, not a measured zero; kind 1 is bracketed.
 const rows=k.corunRows({pmuA:[],pmuB:[],smu:[[0,0,.05,.051,1,1,0,-2e-6,1],
  [0,1,.052,.052,-1,-1,0,1e22,2]],metadata:[]},two.corun);
 assert.equal(rows[0].measurementCompleteness,'complete');
 assert.equal(rows[0].drainCurrentA,-2e-6);
 assert.equal(rows[1].corunKind,2);
 assert.equal(rows[1].measurementCompleteness,'partial');
 assert.equal(rows[1].drainVoltageV,null);
});

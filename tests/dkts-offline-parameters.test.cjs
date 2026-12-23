'use strict';
// Exercise the actual 4200 plugin modules, not a port or an installed device.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const modules=new Map(),window={DKDSPluginModules:{define:(_,k,v)=>modules.set(k,v),require:(_,k)=>modules.get(k)}};
const root=path.resolve(__dirname,'../integrations/dkds-native');
const scripts=JSON.parse(fs.readFileSync(path.join(root,'plugin.json'),'utf8')).scripts;
for(const file of scripts.slice(0,scripts.indexOf('offline-routine.js')+1))
 vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),{window},{filename:file});
const m=modules.get('model'),params=modules.get('offlineParameters'),service=modules.get('offlineRoutine');
const page=s=>s.pages.at(-1),create=k=>m.add(m.initial(),k),plain=v=>JSON.parse(JSON.stringify(v));
const read=(obj,path)=>path.split('.').reduce((a,k)=>a?.[k],obj);
const byPath=(p,key)=>params.fields(m,p).find(f=>f.path===key);
function request(s,...rows){
 const before=JSON.stringify(s);
 const edits=rows.map(([path,value,unit])=>({path,value,...(unit?{unit}:{})}));
 const result=service.change(m,s,{kind:'offlineEdit',input:{pageId:page(s).id,edits}});
 assert.equal(JSON.stringify(s),before,'the editor must not mutate the original project');
 return result;
}
function commit(s,...rows){
 const result=request(s,...rows);
 assert.ok(result.next,JSON.stringify({rows,issue:result.issue}));
 assert.equal(result.receipt.edited,true);
 const reopened=m.validate(plain(result.next));
 assert.deepEqual(plain(reopened),plain(result.next),'saved project must reopen unchanged');
 for(const [key,v] of rows)assert.equal(byPath(page(reopened),key)?.inputValue,v,key);
 assert.deepEqual(plain(reopened.pages.slice(0,-1)),plain(s.pages.slice(0,-1)));
 assert.deepEqual(plain(reopened.portMapping),plain(s.portMapping));
 assert.equal(reopened.activeId,s.activeId);
 return reopened;
}
const d='dc.terminals.D.segments.0.',g='dc.terminals.G.segments.0.';
const examples={
 dc:[d+'stop',0.8,'V'],transfer:[g+'stop',0.8,'V'],output:[d+'stop',0.8,'V'],
 dualgate:[g+'stop',1.5,'V'],'dualgate-sync':[g+'stop',1.5,'V'],
 pund:['timing.pund.vp',2,'V'],endurance:['timing.endurance.vPlus',1.5,'V'],
 'prog-erase':['timing.endurance.vPlus',1.5,'V'],'pe-loop':['timing.peLoop.vMax',4,'V'],
 'pmu-smu-hybrid':['timing.sequenceDrainBias.postBurstDelayMs',125,'ms'],
 'pmu-smu-interleave':['timing.interleave.gateStartV',-0.75,'V'],
 'pmu-smu-corun':['timing.sequenceDrainBias.voltageV',0.2,'V'],
 arb:['timing.arb.blocks.0.loops',2,'count'],cv:['sweep.xSegments.0.stop',1,'V'],
 stress:['stress.points',5,'count'],bti:['stress.points',5,'count'],hci:['stress.points',5,'count'],
 time:['timing.cycles',2,'count'],retention:['timing.points',5,'count'],pulse:['timing.stop',0.8,'V']
};
if(m.KINDS.some(k=>k.id==='smu-list-pulse'))examples['smu-list-pulse']=['timing.segments.0.durationS',0.35,'s'];
test('the editor matrix equals every built-in template, not a hand-selected supported subset',()=>{
 assert.deepEqual(Object.keys(examples).sort(),Array.from(m.KINDS,k=>k.id).filter(k=>k!=='iv').sort());
});
for(const [kind,row] of Object.entries(examples))test('offline page transaction / '+kind+' / typed roundtrip, wrong unit and read-only rejection',()=>{
 const s=create(kind),base=page(s),fields=params.fields(m,base);
 assert.equal(new Set(fields.map(f=>f.path)).size,fields.length);
 const same=[];
 for(const f of fields){
  for(const key of ['path','type','unit','default','min','max','dependency','active','value','inputValue','storageType'])
   assert.ok(Object.hasOwn(f,key),kind+' '+f.path+' '+key);
  if(f.active)same.push([f.path,f.inputValue,f.unit]);
 }
 assert.equal(request(s,...same).issue.code,'UNCHANGED');
 const [path,value,unit]=row;
 const result=commit(s,row),current=page(result);
 assert.equal(read(current,path),String(value),path);
 assert.equal(request(s,[path,value,unit==='V'?'A':'V']).issue.code,'UNIT');
 assert.equal(request(s,[path,String(value),unit]).issue.code,'RANGE');
 assert.equal(request(s,row,row).issue.code,'FIELD');
 assert.equal(request(s,row,['id','page-99']).issue.code,'READ_ONLY');
 assert.equal(request(s,row,['terminals.0.resource','SMU9']).issue.code,'READ_ONLY');
 assert.equal(request(s,row,['__proto__.bad',0]).issue.code,'FIELD');
 assert.equal(request(s,row,['runtime.grant',true]).issue.code,'FIELD');
 if(base.dc)m.dcSummary(current);
 if(base.stress)assert.equal(m.stressCheck(current).steps.length,5);
 if(base.timing)m.timedSummary(current.kind,current.timing);
 const matches={pund:m.pundMatches,'pe-loop':m.peMatches,endurance:m.enduranceMatches,'prog-erase':m.enduranceMatches}[kind];
 if(matches){
  assert.ok(matches(current.timing));
  assert.notDeepEqual(plain(base.timing.arb),plain(current.timing.arb));
  assert.equal(request(s,['timing.pund.edgeTimeUs',3,'µs']).issue.code,'READ_ONLY');
 }
});
test('DC controls, bank swap, variable evaluation, signed units, parallel selector changes and linked segments',()=>{
 const s=create('dc');
 const custom=commit(s,[d+'range',0.01,'A'],['dc.preset','point-by-point'],['dc.strategy.markCompliance',true]);
 const original=commit(custom,['dc.preset','optimized']);
 assert.equal(page(original).dc.terminals.D.segments[0].range,'auto');
 assert.equal(page(original).dcAlternate.terminals.D.segments[0].range,'0.01');
 const two=commit(s,['dc.terminals.D.segments.1.start',1,'V'],['dc.terminals.D.segments.1.stop',1.5,'V'],
  ['dc.terminals.D.segments.length',2,'count']);
 assert.equal(byPath(page(two),'dc.strategy.direction').active,false);
 assert.equal(request(two,['dc.strategy.direction','bipolar']).issue.code,'DEPENDENCY');
 const amps=commit(s,[d+'stop',0.01,'A'],[d+'step',0.001,'A'],['dc.terminals.D.mode','current']);
 assert.equal(page(amps).dc.terminals.D.ref,'GND');
 assert.equal(byPath(page(amps),'dc.terminals.D.limitI').active,false);
 const expr=commit(s,[d+'stop','var1','V'],['variables.0.value',2,'V'],['variables.length',1,'count']);
 assert.equal(page(expr).variables[0].name,'var1');
 const log=commit(s,[d+'points',16,'count'],[d+'method','log'],[d+'start',0.01,'V']);
 assert.equal(byPath(page(log),d+'points').active,true);
 assert.equal(request(s,[d+'start',0.001,'V'],[d+'points',16,'count']).issue.code,'DEPENDENCY');
 assert.equal(request(s,['dc.strategy.markCompliance','true']).issue.code,'RANGE');
 assert.equal(request(s,['dc.terminals.D.limitI',0.5,'A'],[d+'stop',22,'V']).issue.code,'MODEL_CHECK');
});
test('programmed grids do not quantize stored coefficients, expressions or user precision',()=>{
 const exact=1.2345678901234567;
 let s=commit(create('dc'),[d+'points',6,'count'],[d+'stop',exact,'V'],[d+'method','points']);
 assert.equal(read(page(s),d+'stop'),'1.2345678901234567');
 s=commit(s,['dc.target.formula','set scaled = Id * 2'],['dc.target.y','scaled']);
 assert.equal(page(s).dc.target.formula,'set scaled = Id * 2');
 assert.equal(request(s,['dc.target.formula','not valid(']).issue.code,'MODEL_CHECK');
 const t=commit(create('pund'),['timing.pund.areaUm2',exact,'µm²'],['timing.pund.edgeRequest',0.01,'%']);
 const p=page(t).timing.pund;
 assert.equal(p.areaUm2,'1.2345678901234567');
 assert.equal(p.edgeRequest,'0.01');assert.ok(Number(p.edgePercent)>Number(p.edgeRequest));
 assert.ok(m.pundMatches(page(t).timing));
});
test('continuous resistance starts before unmeasured cycles on both channels, without adding extra cycles',()=>{
 const e='timing.endurance.';
 const single=commit(create('endurance'),[e+'readMode','continuous'],[e+'cycles',10,'count'],[e+'readSpacing','linear'],[e+'readCount',2,'count']);
 const paired=commit(single,['timing.arbPartner.enduranceBias.vRead',0.02,'V'],['timing.arbPartner.enabled',true]);
 assert.deepEqual(plain(m.enduranceCheckpoints(page(single).timing.endurance)),[5,10]);
 for(const t of [page(single).timing,page(paired).timing]){
  m.timedSummary('pulse',t);
  for(const plan of [t,t.arbPartner].filter(Boolean)){
   const blocks=plan.arb.blocks;
   assert.equal(blocks[0].segments[0].startV,'0');
   assert.equal(blocks.at(-1).segments.at(-1).stopV,'0');
   assert.equal(blocks.reduce((n,b)=>n+Number(b.loops),0),10);
   let end='0';
   for(const block of blocks){
    assert.ok(block.segments.length>=3);
    assert.equal(block.segments[0].startV,end);
    end=block.segments.at(-1).stopV;
   }
  }
 }
 const custom=commit(single,[e+'extraStages.0.voltageV',0.125,'V'],[e+'extraStages.length',1,'count']);
 assert.equal(page(custom).timing.arb.blocks.at(-1).segments[1].startV,'0.125');
 const pe=commit(create('prog-erase'),[e+'cycles',2,'count']);
 assert.equal(page(pe).timing.endurance.readCount,'2');
 assert.equal(page(pe).timing.endurance.readSpacing,'linear');
});
test('P-E method switches compile a matching waveform and reject wrong-mode parameters atomically',()=>{
 const p='timing.peLoop.',s=create('pe-loop');
 const pulse=commit(s,[p+'vRead',-1,'V'],[p+'method','pulse-read']);
 assert.equal(page(pulse).timing.mode,'spot');assert.ok(m.peMatches(page(pulse).timing));
 assert.equal(request(s,[p+'stepV',0.1,'V']).issue.code,'DEPENDENCY');
 assert.equal(request(pulse,[p+'stepV',0.3,'V']).issue.code,'MODEL_CHECK');
 const triangle=commit(pulse,[p+'method','triangle'],[p+'freqHz',2000,'Hz']);
 assert.equal(page(triangle).timing.mode,'waveform');assert.ok(m.peMatches(page(triangle).timing));
});
test('ARB adjacent boundaries, common duration and real model gate for invalid windows',()=>{
 const row='timing.arb.blocks.0.segments.',s=create('arb');
 const paired=commit(s,['timing.arbPartner.voltageFormula','getx()*0.5'],['timing.arbPartner.enabled',true]);
 const changed=commit(paired,[row+'1.durationUs',200,'µs'],[row+'1.stopV',0.75,'V']);
 const t=page(changed).timing;
 assert.equal(t.arb.blocks[0].segments[2].startV,'0.75');
 assert.equal(t.arb.blocks[0].segments[1].measureStopUs,'200');
 assert.equal(t.arbPartner.arb.blocks[0].segments[1].durationUs,'200');
 assert.equal(m.resolveTimingVoltages(t).arbPartner.arb.blocks[0].segments[1].stopV,'0.375');
 assert.equal(request(s,[row+'1.stopV',2,'V'],[row+'2.startV',3,'V']).issue.code,'DEPENDENCY');
 assert.equal(request(s,[row+'1.measureStopUs',101,'µs']).issue.code,'MODEL_CHECK');
 assert.equal(request(s,[row+'1.durationUs',1.234567,'µs']).issue.code,'MODEL_CHECK');
});
test('SMU, PMU, planned events and relation banks are reversible and keep native mode units',()=>{
 const s=create('time');
 const linked=commit(s,['timing.biasRelations.G.formula','getx()*2'],['timing.biasRelations.G.source','D'],['timing.segments.0.bias.D',0.4,'V']);
 assert.equal(Number(m.resolveTimeBias(page(linked).timing).segments[0].bias.G),0.8);
 const pmu=commit(linked,['timing.pmu.biasSteps.segments.1.biasV',1.5,'V'],['timing.mode','pmu-segmented']);
 const back=commit(pmu,['timing.mode','smu-timed']);
 assert.equal(page(back).timing.biasRelations.G.formula,'getx()*2');
 const current=commit(s,['timing.sourceModes.G','current'],['timing.voltageLimitsV.G',2,'V'],['timing.segments.0.currentBias.G',0.001,'A']);
 assert.equal(byPath(page(current),'timing.segments.0.bias.G').active,false);
 const planned=commit(s,['timing.events.0.points',5,'count'],['timing.mode','linear-step']);
 assert.equal(m.timedSummary('time',page(planned).timing).points,5);
 assert.equal(request(s,['timing.sampleStepS',0.0012,'s']).issue.code,'MODEL_CHECK');
});
test('pulse gate, segmented sweep, retention timeline, mixed C–V axes and input branches',()=>{
 const p=create('pulse');
 commit(p,['timing.testMode','smu-sweep'],['timing.smu.gateRole','condition'],['timing.smu.gateV',1,'V']);
 commit(p,['timing.secondary.enabled',true],['timing.secondary.conditionV',1,'V']);
 commit(p,['timing.xSegments.length',1,'count'],['timing.xSegments.0.stop',0.5,'V']);
 assert.equal(request(p,['timing.widthUs',600,'µs'],['timing.smu.onMs',10,'ms']).issue.code,'DEPENDENCY');
 const r=create('retention');
 commit(r,['timing.readType','timeline'],['timing.timeline.1.durationS',1,'s']);
 commit(r,['timing.sourceMode','current'],['timing.readA',0.002,'A']);
 commit(r,['timing.instrument','pmu'],['timing.pmuRateHz',5000,'Hz']);
 const cv=commit(create('cv'),['sweep.pEnabled',true],['terminals.1.role','P']);
 const current=commit(cv,['terminals.1.sourceMode','current'],['sweep.pSegments.0.stop',0.02,'A']);
 assert.equal(byPath(page(current),'sweep.pSegments.0.start').unit,'A');
 assert.equal(byPath(page(current),'sweep.xSegments.0.start').unit,'V');
 assert.equal(request(cv,['sweep.xSegments.0.stop',1.05,'V']).issue.code,'MODEL_CHECK');
});

test('fixed native schedules, shared averaging, minimum range and legacy list preserve the archived clock',()=>{
 const fixture=require('./fixtures/4200-legacy-106-project.json');
 const base=m.validate(plain(fixture.plugins['com.dkts.keithley-4200'].settings));
 const s=m.select(base,page(base).id);
 const same=commit(s,['timing.events.length',2,'count'],['timing.events.0.averageS',0.01,'s'],
  ['terminals.0.minimumRangeA',0.01,'A']);
 assert.equal(page(same).timing.events[1].averageS,'0.01');
 assert.equal(page(same).terminals[0].rangeMode,'limited-auto');
 const independent=commit(same,['timing.events.1.startS',0.2,'s']);
 assert.equal(page(independent).timing.events[0].startS,'0.1');
 assert.equal(request(independent,['timing.mode','native-list']).issue.code,'DEPENDENCY');
 const switched=commit(same,['timing.mode','native-list']);
 assert.equal(page(switched).timing.segments[0].listPoints,'9');
 const longer=commit(switched,['timing.segments.0.listPoints',12,'count']);
 const restored=commit(longer,['timing.mode','native-fixed']);
 assert.deepEqual(plain(page(restored).timing.events.map(e=>e.points)),['12','12']);
 assert.equal(request(restored,['timing.events.0.startS',0.0000001,'s']).issue.code,'MODEL_CHECK');
});
test('advanced PUND/PE segment editing detaches labels; rebuilding the preset restores model equivalence',()=>{
 for(const [kind,path,matches] of [['pund','timing.arb.segments.2.durationUs',m.pundMatches],
   ['pe-loop','timing.arb.blocks.0.segments.1.durationUs',m.peMatches]]){
  const base=create(kind);
  assert.equal(byPath(page(base),path).derived,true);
  const manual=commit(base,[path,200,'µs']);
  assert.equal(matches(page(manual).timing),false);
  assert.equal(request(manual,examples[kind],[path,300,'µs']).issue.code,'DEPENDENCY');
  const restored=commit(manual,examples[kind]);
  assert.equal(matches(page(restored).timing),true);
 }
 for(const kind of ['endurance','prog-erase'])
  assert.equal(request(create(kind),['timing.arb.blocks.0.segments.1.stopV',1,'V']).issue.code,'READ_ONLY');
});
test('native manual PMU edges, separate companion sampling, rate fitting and float windows',()=>{
 const prefix='timing.pmu.biasSteps.',s=commit(create('time'),['timing.mode','pmu-segmented']);
 const fitted=commit(s,[prefix+'edgeRequest',0.1,'%']);
 const steps=page(fitted).timing.pmu.biasSteps;
 assert.equal(steps.edgeRequest,'0.1');assert.equal(steps.edgePercent,'0.2');
 const manual=commit(fitted,[prefix+'edgeMode','manual']);
 assert.equal(page(manual).timing.pmu.biasSteps.segments[1].durationUs,'9.96');
 const back=commit(manual,[prefix+'edgeMode','auto']);
 assert.equal(page(back).timing.pmu.biasSteps.segments[1].durationUs,'10');
 const tuned=commit(manual,[prefix+'segments.1.edgeUs',0.1,'µs']);
 assert.equal(request(tuned,[prefix+'segments.1.edgeUs',0.001,'µs']).issue.code,'MODEL_CHECK');
 const peer=commit(s,['timing.pmu.biasPartner.mode','spot'],['timing.pmu.biasPartner.enabled',true]);
 assert.equal(page(peer).timing.pmu.mode,'waveform');
 const row='timing.arb.blocks.0.segments.1.';
 const arb=commit(create('arb'),[row+'measureStartUs',20,'µs'],[row+'measureStopUs',90,'µs']);
 const resized=commit(arb,[row+'durationUs',200,'µs']);
 assert.equal(read(page(resized),row+'measureStartUs'),'40.08');
 assert.equal(read(page(resized),row+'measureStopUs'),'180.36');
});
test('DC page loops + reference, linked CV return segments and independent overrides',()=>{
 const dc=commit(create('dc'),['dc.reference','G'],['sweep.loops',3,'count']);
 assert.equal(page(dc).dc.terminals.D.ref,'G');
 const overridden=commit(dc,['dc.terminals.D.ref','GND']);
 assert.equal(page(overridden).dc.reference,'G');
 const cv=commit(create('cv'),['sweep.xSegments.1.stop',0,'V'],['sweep.xSegments.1.step',-0.1,'V'],['sweep.xSegments.length',2,'count']);
 assert.equal(page(cv).sweep.xSegments[1].start,'2');
 const linked=commit(cv,['sweep.xSegments.0.stop',1.5,'V']);
 assert.equal(page(linked).sweep.xSegments[1].start,'1.5');
 assert.equal(request(cv,['sweep.xSegments.1.start',3,'V']).issue.code,'READ_ONLY');
 assert.equal(request(cv,['terminals.0.compliance',0.1,'A']).issue.code,'DEPENDENCY');
 commit(cv,['terminals.0.complianceMode','custom'],['terminals.0.compliance',0.01,'A']);
});

test('retention resets only legacy bias, covers current and follows native pulse segment links',()=>{
 const s=create('retention');
 page(s).timing.holdV='1';
 const clean=commit(s,['timing.legacyBiasCleared',true]);
 assert.equal(page(clean).timing.holdV,'0');
 const amps=commit(clean,['timing.smuRangeA',0.01,'A'],['timing.sourceMode','current'],['timing.readA',0.001,'A']);
 assert.equal(request(amps,['timing.smuRangeA',0.0001,'A']).issue.code,'DEPENDENCY');
 const pulse=commit(create('pulse'),['timing.xSegments.length',1,'count'],['timing.stop',0.8,'V']);
 assert.equal(page(pulse).timing.xSegments[0].start,'0.8');
 assert.equal(request(pulse,['timing.baseDelayUs',1,'µs']).issue.code,'RANGE');
});

test('interleaved template exposes signed axes and point timing, not fixed bias or either one-shot read mode',()=>{
 const p='timing.interleave.',d='timing.sequenceDrainBias.',s=create('pmu-smu-interleave');
 for(const key of ['voltageV','preTriggerSnapshot','postBurstDelayMs'])
  assert.equal(byPath(page(s),d+key),undefined);
 const changed=commit(s,[p+'gateStartV',-10,'V'],[p+'gateStopV',10,'V'],[p+'bodyStartV',5,'V'],
  [p+'bodyStopV',-5,'V'],[p+'drainStartV',-21,'V'],[p+'drainStopV',21,'V'],[p+'steps',3,'count'],
  [p+'edgeUs',0.1,'µs'],[p+'holdUs',500,'µs'],[p+'recoveryUs',0.5,'µs'],[p+'settleMs',19,'ms'],
  [d+'complianceA',0.008,'A'],[d+'currentRangeA',0.01,'A']);
 assert.deepEqual(plain(m.interleavePlan(page(changed).timing).map(x=>[x.gateV,x.bodyV,x.drainV,x.settleMs])),
  [[-10,5,-21,19],[0,0,0,19],[10,-5,21,19]]);
 for(const [key,value,unit] of [['gateStartV',-10.01,'V'],['bodyStopV',10.01,'V'],['drainStartV',-21.01,'V'],
  ['edgeUs',0.09,'µs'],['holdUs',0.99,'µs'],['recoveryUs',0.09,'µs'],['settleMs',0.25,'ms'],['steps',129,'count']])
  assert.equal(request(s,[p+key,value,unit]).issue.code,'RANGE',key);
 assert.equal(request(s,[p+'steps',1,'count']).issue.code,'MODEL_CHECK');
 const wider=commit(s,[p+'gateStartV',-20,'V'],['timing.rangeV',40,'V']);
 assert.equal(byPath(page(wider),p+'gateStopV').max,40);
 assert.equal(byPath(page(wider),p+'bodyStopV').max,10);
});
test('drain read fields follow hybrid and synchronous gate templates, enforce bounds and reopen',()=>{
 const d='timing.sequenceDrainBias.',s=create('pmu-smu-hybrid');
 const changed=commit(s,[d+'voltageV',-0.2,'V'],[d+'postBurstDelayMs',60000,'ms'],[d+'currentRangeA',0.01,'A']);
 commit(changed,[d+'currentRangeA','auto','A']);
 assert.equal(byPath(page(s),d+'preTriggerSnapshot'),undefined);
 for(const [key,value,unit] of [['postBurstDelayMs',-1,'ms'],['postBurstDelayMs',60001,'ms'],
  ['postBurstDelayMs',3.5,'ms'],['currentRangeA',0,'A'],['currentRangeA',0.11,'A'],['voltageV',-21.01,'V']])
  assert.equal(request(s,[d+key,value,unit]).issue.code,'RANGE',key);
 const sync=m.setIvType(create('dualgate-sync'),'pulse-sequence');
 assert.equal(byPath(page(sync),d+'postBurstDelayMs'),undefined);
 assert.equal(byPath(page(sync),d+'preTriggerSnapshot').inputValue,false);
 const on=commit(sync,[d+'preTriggerSnapshot',true],[d+'voltageV',-1,'V'],[d+'complianceA',0.01,'A']);
 assert.equal(request(on,[d+'voltageV',-1.01,'V']).issue.path,d+'preTriggerSnapshot');
 assert.equal(request(on,[d+'complianceA',0.01001,'A']).issue.code,'MODEL_CHECK');
 commit(on,[d+'preTriggerSnapshot',false],[d+'voltageV',-2,'V']);
});

'use strict';
// R-20261211-013: transfer, output and dual-gate templates carry a configured test for every I–V type.
// R-20261211-012: DC point by point runs a Generator (k × X + b) and the B terminal per point.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
function load(){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,a)=>modules.set(n,a),require:(_o,n)=>modules.get(n)}};
 for(const n of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-runtime.js','kxci-measurement.js'])
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',n),'utf8'),{window,console});
 return {m:modules.get('model'),r:modules.get('measurementRuntime'),k:modules.get('dkts-kxci-measurement'),cap:modules.get('dkts-capabilities')};
}
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware=cap=>({inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot).concat(
 [{family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}])},capabilities:cap});
// The runtime's pulse input, with the PMU ports already resolved.
function pulseInput(m,timing){
 const v=timing.testMode==='sweep'?m.pulseDualSettings(timing):timing;
 const input={executionMode:'pulse',settings:v,summary:m.timedSummary('pulse',v),resource:'PMU1-'+v.channel,wiringConfirmed:true};
 const other='PMU1-'+(v.secondary||v.arbPartner).channel;
 if(v.testMode==='sequence')input.arbPartner={settings:{...v,...v.arbPartner,rateHz:v.rateHz,arbPartner:null,secondary:null},resource:other,wiringConfirmed:true};
 if(v.secondary){const st=m.pulseSecondarySettings({...v,xSegments:[]});input.secondary={settings:st,summary:m.timedSummary('pulse',st),resource:other,wiringConfirmed:true};}
 return input;
}
const TYPES=['optimized','point-by-point','pulse','pulse-sequence'];
for(const kind of ['transfer','output'])test(kind+' is configured under every I–V type',()=>{
 const {m,r,k,cap}=load();
 for(const type of TYPES){
  let s=m.add(m.validate(m.initial()),kind);
  if(type!=='optimized')s=m.setIvType(s,type);
  const p=s.pages.find(x=>x.id===s.activeId);
  const compiled=p.kind==='dc'?k.compileSweep(r.pageToBasicProgram(p,m),hardware(cap)):k.compileSweep(pulseInput(m,p.timing),hardware(cap));
  assert.ok(compiled.plan,kind+' '+type);
  if(p.kind==='dc'){
   assert.equal(p.dc.preset,type);
   assert.equal(Object.values(p.dc.terminals).find(t=>t.role==='X')===p.dc.terminals[kind==='output'?'D':'G'],true,kind+' '+type);
  }else{
   const main=kind==='output'?'D':'G',other=main==='D'?'G':'D';
   assert.equal(p.timing.terminal,main);
   assert.equal((p.timing.secondary||p.timing.arbPartner).terminal,other);
   assert.equal(p.timing.testMode,type==='pulse'?'sweep':'sequence');
  }
 }
});

// R-20261211-019: a dual-gate test sweeps the back gate, which a pulse test cannot drive (two PMU channels:
// gate and drain). Both DC types run; the pulse types are listed but refused.
for(const kind of ['dualgate','dualgate-sync'])test(kind+' supports the correct DC and PMU modes',()=>{
 const {m,r,k,cap}=load();
 for(const type of ['optimized','point-by-point']){
  let s=m.add(m.validate(m.initial()),kind);
  if(type!=='optimized')s=m.setIvType(s,type);
  const p=s.pages.find(x=>x.id===s.activeId);
  assert.equal(p.dc.preset,type);
  assert.ok(k.compileSweep(r.pageToBasicProgram(p,m),hardware(cap)).plan,kind+' '+type);
 }
 const s=m.add(m.validate(m.initial()),kind),p=s.pages.find(x=>x.id===s.activeId);
 const blocked=kind==='dualgate'?['pulse','pulse-sequence']:['pulse'];
 assert.deepEqual(JSON.parse(JSON.stringify(m.ivTypeSupport(p))),{blocked,terminal:'B'});
 for(const type of blocked)assert.throws(()=>m.setIvType(s,type),/third terminal/);
});

test('switching types keeps each configuration',()=>{
 const {m}=load();
 let s=m.add(m.validate(m.initial()),'output');
 s=m.setIvType(s,'pulse');s=m.setIvType(s,'point-by-point');
 const p=s.pages.find(x=>x.id===s.activeId);
 assert.equal(p.dc.terminals.G.role,'P');
 assert.equal(p.ivAlternate.terminal,'D');
});

test('point by point Generator and B: body = k × Vg + b at each point, on its own range',()=>{
 const {m,r,k,cap}=load();
 const s=m.setIvType(m.add(m.validate(m.initial()),'dualgate-sync'),'point-by-point');
 const p=s.pages.find(x=>x.id===s.activeId);
 assert.equal(p.dc.terminals.B.segments[0].method,'generator');
 Object.assign(p.dc.terminals.B.segments[0],{formula:'0.5*getx()+1',range:'1e-7'});
 const program=r.pageToBasicProgram(p,m);
 assert.equal(program.executionMode,'user');
 assert.deepEqual(JSON.parse(JSON.stringify(program.sweepProgram.generators)),{body:{ratio:0.5,offset:1}});
 assert.equal(program.sweepProgram.portSettings.body.rangeA,'1e-7');
 const plan=k.compileSweep(program,hardware(cap)).plan,levels=[...k.points(plan)].map(point=>point.voltages);
 assert.equal(levels.length,81);
 for(const v of levels)assert.equal(v.body,Number((0.5*v.gate+1).toPrecision(12)));
 p.dc.terminals.B.segments[0].formula='getx()*getx()';
 // R-20261211-019: a non-linear Generator now works point by point, level by level.
 const squared=r.pageToBasicProgram(p,m);
 const squaredLevels=[...k.points(k.compileSweep(squared,hardware(cap)).plan)].map(point=>point.voltages);
 for(const v of squaredLevels)assert.ok(Math.abs(v.body-v.gate*v.gate)<=Math.abs(v.gate*v.gate)*1e-6+1e-12);
});

test('synchronous dual-gate ARB drives G and B and requires independent drain bias',()=>{
 const {m,k,cap}=load();
 let state=m.add(m.initial(),'dualgate-sync');
 const dc=state.pages.at(-1).dc;
 dc.terminals.B.segments[0].formula='0.5*getx()+1';
 dc.terminals.D.segments[0].value='0.12';
 state=m.setIvType(state,'pulse-sequence');
 state=m.edit(state,'G',{resource:'PMU1-1'});
 state=m.edit(state,'B',{resource:'PMU1-2'});
 assert.equal(state.portMapping.B,'PMU1-2');
 const timing=m.resolveTimingVoltages(state.pages.at(-1).timing);
 const ports=pulseInput(m,timing);
 assert.throws(()=>k.compileSweep(ports,hardware(cap)),/D 固定偏置/);
 const input={...ports,smuBias:[{channel:1,logical:'D',voltageV:0.12,complianceA:Number(timing.sequenceDrainBias.complianceA)}]};
 const compiled=k.compileSweep(input,hardware(cap));
 assert.equal(compiled.pulse.role,'gate');
 assert.equal(compiled.pulse.channels[1].role,'body');
 assert.ok(compiled.pulse.setup.includes(':PMU:SARB:SEQ:STOPV 2,1,0,2,0,1'));
 assert.equal(compiled.pulse.smuBias[0].voltageV,0.12);
 assert.match(compiled.pulse.smuBias[0].on,/^DV1,0,0\.12,/);
 assert.equal(compiled.pulse.smuBias[0].release,'DV1');
 assert.throws(()=>k.compileSweep({...input,smuBias:[{...input.smuBias[0],channel:7}]},hardware(cap)),/未核验/);
 const unsupported=m.add(m.initial(),'dualgate-sync');
 unsupported.pages.at(-1).dc.terminals.B.segments[0].formula='getx()*getx()';
 assert.throws(()=>m.setIvType(unsupported,'pulse-sequence'),/线性函数/);
});

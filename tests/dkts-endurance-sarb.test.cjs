'use strict';
// R-20261211-015: endurance runs as Segment ARB stress and read sequences, with two read modes
// (pulse: off between, a separate read; continuous: a running cycle sampled) and per-read analysis.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-data.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
const model=modules.get('model'),data=modules.get('measurementData'),k=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
const MODES=[['pulse','pund'],['pulse','resistance'],['continuous','pund'],['continuous','resistance']];
// A device whose switched charge falls with cycling (ferroelectric) or whose state follows the last pulse (resistive).
function simulate(timing,{Qs=c=>2e-10*(1-0.05*Math.log10(c+1)),C=1e-11,rLow=1e3,rHigh=1e5,gapless=false}={}){
 const rate=Number(timing.rateHz),dt=1/rate,rows=[];let t=0,cycles=0,state=-1,sample=0;
 const push=(v,i,x)=>{rows.push({source:'4200A-KXCI-PMU',sequence:rows.length+1,timeS:gapless?sample*dt:x,pulseVoltageV:v,pulseCurrentA:i,pulseResource:'PMU1-1',
  pulseMode:'waveform',pulseProgram:'segment-arb',measurementCompleteness:'complete',rawKxciResponse:v+','+i});sample++;};
 for(const block of timing.arb.blocks){
  const loops=Number(block.loops),duration=block.segments.reduce((n,s)=>n+Number(s.durationUs)*1e-6,0);
  if(!block.segments.some(s=>s.measure)){t+=loops*duration;cycles+=loops;state=-1;continue;}
  block.segments.forEach((s,i)=>{
   const a=Number(s.startV),b=Number(s.stopV),d=Number(s.durationUs)*1e-6,slope=(b-a)/d;
   const top=a===b&&Math.abs(a)>1&&i>0&&Number(block.segments[i-1].stopV)===a&&Number(block.segments[i-1].startV)!==a;
   const switching=top&&Math.sign(a)!==state;
   const q=switching?Qs(cycles)*Math.sign(a):0;
   if(top){state=Math.sign(a);if(Math.sign(a)<0)cycles+=0.5;else cycles+=0.5;}
   const from=t+Number(s.measureStartUs)*1e-6,to=t+Number(s.measureStopUs)*1e-6;
   if(s.measure)for(let x=Math.ceil(from/dt-1e-9)*dt;x<to-1e-12;x+=dt){
    const v=a+slope*(x-t);let i=C*slope+(switching?q/d:0);
    if(timing.endurance.readType==='resistance'&&Math.abs(v)<1)i=v/(state>0?rLow:rHigh);
    push(v,i,x);
   }
   t+=d;
  });
  cycles=Math.round(cycles);
 }
 return rows;
}
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot).concat(
 [{family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}])},capabilities:cap};
test('a new endurance test is an executable Segment ARB waveform in every read mode',()=>{
 for(const [readMode,readType] of MODES){
  let s=model.add(model.validate(model.initial()),'endurance');
  const page=s.pages.at(-1);
  assert.equal(page.kind,'pulse');assert.equal(page.name,'耐久性');
  page.timing=model.enduranceTiming({readMode,readType});
  s=model.validate(s);const p=s.pages.at(-1);
  assert.ok(model.enduranceMatches(p.timing),readMode+' '+readType);
  assert.equal(p.timing.testMode,'sequence');assert.equal(p.timing.mode,'waveform');
  const input={executionMode:'pulse',settings:p.timing,summary:model.timedSummary('pulse',p.timing),resource:'PMU1-'+p.timing.channel,wiringConfirmed:true};
  assert.ok(k.compileSweep(input,hardware).plan,readMode+' '+readType);
  assert.ok(input.summary.estimatedRecords<=50000,String(input.summary.estimatedRecords));
 }
});
test('reads are spaced per decade and the sequence stays inside the ARB limits',()=>{
 assert.deepEqual(Array.from(model.enduranceCheckpoints({})),[0,1,10,100,1000,10000,100000,1000000]);
 assert.deepEqual(Array.from(model.enduranceCheckpoints({readMode:'continuous',perDecade:'3',cycles:'100'})),[1,2,5,10,22,46,100]);
 const program=model.enduranceProgram({readMode:'continuous',readType:'resistance'});
 assert.equal(program.arb.blocks[0].segments[0].startV,'0');assert.equal(program.arb.blocks.at(-1).segments.at(-1).stopV,'0');
 for(const b of program.arb.blocks)if(Number(b.loops)>1)assert.equal(b.segments[0].startV,b.segments.at(-1).stopV);
 assert.throws(()=>model.enduranceProgram({perDecade:'10',cycles:'10000000000'}),e=>e.field==='endurance.perDecade');
 assert.throws(()=>model.enduranceProgram({vMinus:'1'}),e=>e.field==='endurance.vMinus');
 assert.equal(model.enduranceTiming({vPlus:'20',vMinus:'-20'}).rangeV,'40');
});
test('pulse-read PUND gives 2Pr and Pr at every read',()=>{
 const timing=model.enduranceTiming({areaUm2:'2500'}),e={...timing.endurance,rateHz:timing.rateHz,reads:model.enduranceProgram(timing.endurance).reads};
 const summary=data.enduranceSummary(simulate(timing),e);
 assert.equal(summary.method,'time-gap');assert.equal(summary.complete,true);
 assert.deepEqual(Array.from(summary.points,p=>p.cycles),[0,1,10,100,1000,10000,100000,1000000]);
 assert.ok(Math.abs(summary.points[0].twoPrC-2e-10)<2e-12,String(summary.points[0].twoPrC));
 assert.ok(summary.points.at(-1).twoPrC<summary.points[0].twoPrC*0.8);
 assert.ok(Math.abs(summary.points[0].prUcPerCm2-4)<0.05);
});
test('continuous reads give the switched charge of a running cycle and resistance at the read level',()=>{
 for(const [readMode,readType] of MODES.slice(1)){
  const timing=model.enduranceTiming({readMode,readType}),e={...timing.endurance,rateHz:timing.rateHz,reads:model.enduranceProgram(timing.endurance).reads};
  const summary=data.enduranceSummary(simulate(timing),e);
  assert.equal(summary.complete,true,readMode+' '+readType);
  if(readType==='resistance'){
   for(const p of summary.points){assert.ok(Math.abs(p.rAfterPlusOhm-1e3)<1,readMode);assert.ok(Math.abs(p.rAfterMinusOhm-1e5)<100,readMode);}
  }else{
   assert.ok(summary.points[0].twoPrC>1.8e-10&&summary.points[0].twoPrC<2.1e-10,String(summary.points[0].twoPrC));
  }
 }
 // Without time gaps the reads are split by their planned sample counts.
 const timing=model.enduranceTiming({readMode:'continuous'}),e={...timing.endurance,rateHz:timing.rateHz,reads:model.enduranceProgram(timing.endurance).reads};
 const summary=data.enduranceSummary(simulate(timing,{gapless:true}),e);
 assert.equal(summary.method,'sample-count');assert.equal(summary.points.length,7);
 assert.ok(summary.points[0].twoPrC>1.8e-10);
});
test('a saved plan-only endurance page and a type change both become the endurance waveform',()=>{
 const state=model.validate(model.initial()),legacy=JSON.parse(JSON.stringify(state));
 legacy.pages.push({...JSON.parse(JSON.stringify(legacy.pages[0])),id:'page-99',kind:'endurance',name:'耐久性',testType:'Cycle'});
 delete legacy.pages.at(-1).dc;delete legacy.pages.at(-1).timing;
 const migrated=model.validate(legacy).pages.find(p=>p.id==='page-99');
 assert.equal(migrated.kind,'pulse');assert.ok(model.enduranceMatches(migrated.timing));
 const changed=model.editPage(model.add(state,'time'),{kind:'endurance'}).pages.at(-1);
 assert.equal(changed.kind,'pulse');assert.ok(model.enduranceMatches(changed.timing));
});
test('an endurance record keeps the read cycle as a derived column and the reads in metadata',()=>{
 const timing=model.enduranceTiming(),rows=simulate(timing),published=[];
 const ctx={data:{model:{createTable:spec=>({kind:'data.table',rowCount:spec.columns[0].values.length,...spec})},
  artifacts:{publish:table=>{published.push(table);return {changed:true};}}},project:{capture:()=>{}}};
 data.publishRun(ctx,{runId:'run-end',serial:'1498377',startedAt:'2026-12-11T06:00:00Z',finishedAt:'2026-12-11T06:00:01Z',runState:'completed',rows,
  scope:{pageKind:'pulse',endurance:{...timing.endurance,rateHz:timing.rateHz,reads:model.enduranceProgram(timing.endurance).reads},
   savedColumns:['pulseVoltageV','pulseCurrentA','timeS','enduranceCycle']}});
 const table=published[0],cycle=table.columns.find(c=>c.key==='enduranceCycle');
 assert.equal(cycle.role,'derived');assert.equal(cycle.values[0],0);assert.equal(cycle.values.at(-1),1000000);
 assert.equal(table.metadata.endurance.points.length,8);assert.equal(table.metadata.endurance.cycleOf,undefined);
});

test('optional endurance phases are programmed after the generated readouts and do not move checkpoints',()=>{
 const baseline=model.enduranceTiming({cycles:'3',readCount:'2'});
 const timing=model.enduranceTiming({...baseline.endurance,extraStages:[{loops:'4',widthUs:'100',voltageV:'2',companionV:'1'}]});
 const phase=timing.arb.blocks.at(-1),companion=model.enduranceProgram(timing.endurance,{}).arb.blocks.at(-1);
 assert.equal(phase.loops,'4');
 assert.ok(phase.segments.every(segment=>!segment.measure));
 assert.equal(phase.segments.reduce((us,segment)=>us+Number(segment.durationUs),0),100);
 assert.equal(phase.segments[1].stopV,'2');
 assert.equal(companion.segments[1].stopV,'1');
 assert.equal(timing.arb.blocks.length,baseline.arb.blocks.length+1);
 assert.deepEqual(model.enduranceProgram(timing.endurance).reads,model.enduranceProgram(baseline.endurance).reads);
 assert.equal(model.enduranceMatches(timing),true);
});

test('an unverified endurance read retains its cycle and raw value, without invalidating other reads',()=>{
 for(const type of ['resistance','pund']){
  const timing=model.enduranceTiming({readMode:'pulse',readType:type,areaUm2:'2500'}),e={...timing.endurance,rateHz:timing.rateHz,reads:model.enduranceProgram(timing.endurance).reads};
  const rows=simulate(timing),clean=data.enduranceSummary(rows,e),suspect={...rows[1],pulseStatusRaw:'00065537',pulseCurrentA:.005};
  rows[1]=suspect;const result=data.enduranceSummary(rows,e);
  assert.equal(clean.complete,true);assert.equal(result.complete,false);
  assert.equal(result.cycleOf(suspect),result.points[0].cycles);assert.equal(suspect.pulseCurrentA,.005);assert.equal(suspect.pulseStatusRaw,'00065537');
  assert.deepEqual(JSON.parse(JSON.stringify(result.points.slice(1))),JSON.parse(JSON.stringify(clean.points.slice(1))));
  if(type==='resistance'){assert.equal(result.points[0].rAfterPlusOhm,null);assert.equal(result.points[0].rAfterMinusOhm,clean.points[0].rAfterMinusOhm);}
  else{assert.equal(result.points[0].prUcPerCm2,null);assert.equal(result.points[0].twoPrC,null);assert.ok(Object.values(result.points[0].chargeC).every(x=>x===null));}
 }
});

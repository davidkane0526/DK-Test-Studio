'use strict';
// R-20261211-016: ferroelectric P-E loop as a Segment ARB triangle waveform (negative pre-pulse, then a
// single triangle cycle or PUND-corrected DHM triangles), with Pr, Ps and Ec from the integrated current.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-data.js','measurement-runtime.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
const model=modules.get('model'),data=modules.get('measurementData'),k=modules.get('dkts-kxci-measurement'),cap=modules.get('dkts-capabilities');
// Hysteron capacitor: rising branch Ps·tanh((V−Vc)/w), falling Ps·tanh((V+Vc)/w), linear C and leakage G.
function simulate(timing,{Ps=5,Vc=1.5,w=0.5,C=2e-13,G=0}={}){
 const pe=model.peParams(timing.peLoop),A=pe.areaUm2*1e-8,rate=Number(timing.rateHz),dt=1/rate,rows=[];
 let P=-Ps,t=0;
 const step=(v,dir)=>{if(dir>0)P=Math.max(P,Ps*Math.tanh((v-Vc)/w));else if(dir<0)P=Math.min(P,Ps*Math.tanh((v+Vc)/w));return A*P*1e-6+C*v;};
 for(const block of timing.arb.blocks)for(let loop=0;loop<Math.min(Number(block.loops),3);loop++)for(const s of block.segments){
  const a=Number(s.startV),b=Number(s.stopV),d=Number(s.durationUs)*1e-6,dir=Math.sign(b-a);
  const n=Math.max(1,Math.round(d/dt));let q=step(a,dir);
  for(let i=0;i<n;i++){
   const v0=a+(b-a)*i/n,v1=a+(b-a)*(i+1)/n,q1=step(v1,dir),current=(q1-q)/(d/n)+G*(v0+v1)/2;q=q1;
   if(s.measure)rows.push({source:'4200A-KXCI-PMU',sequence:rows.length+1,timeS:t+i*d/n,pulseVoltageV:v0,pulseCurrentA:current,pulseResource:'PMU1-1',
    pulseMode:'waveform',pulseProgram:'segment-arb',measurementCompleteness:'complete',rawKxciResponse:v0+','+current});
  }
  t+=d;
 }
 return rows;
}
const scopeOf=timing=>({...timing.peLoop,windows:model.peProgram(timing.peLoop).windows});
const slot=c=>({family:'SMU',channel:c,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[1,2,3,4].map(slot).concat(
 [{family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}])},capabilities:cap};
test('a new P-E loop test is an executable triangle waveform in both methods',()=>{
 const s=model.add(model.validate(model.initial()),'pe-loop'),page=s.pages.at(-1);
 assert.equal(page.kind,'pulse');assert.equal(page.name,'P-E 回线');assert.ok(model.peMatches(page.timing));
 for(const method of ['dhm','triangle'])for(const wakeCycles of ['0','100']){
  const timing=model.peTiming({method,wakeCycles});
  const input={executionMode:'pulse',settings:timing,summary:model.timedSummary('pulse',timing),resource:'PMU1-1',wiringConfirmed:true};
  assert.ok(k.compileSweep(input,hardware).plan,method+wakeCycles);assert.ok(input.summary.estimatedRecords<=50000);
  assert.equal(timing.arb.blocks.length,wakeCycles==='0'?1:2);
 }
 // 1 kHz: each unipolar triangle rises in 250 µs; DHM samples P, U, N, D after the pre-pulse.
 const program=model.peProgram({});
 assert.equal(program.riseUs,250);
 assert.deepEqual(JSON.parse(JSON.stringify(program.windows.map(w=>[w.name,w.startUs,w.stopUs]))),[['P',1000,1500],['U',2500,3000],['N',4000,4500],['D',5500,6000]]);
 assert.equal(model.peTiming({vMax:'20'}).rangeV,'40');
 assert.throws(()=>model.peProgram({freqHz:'0'}),e=>e.field==='peLoop.freqHz');
});
test('PUND-corrected loop gives Pr and Ec without leakage, single cycle includes it',()=>{
 const Pr=5*Math.tanh(3),Ec=1.5/(50e-7)/1e3;
 const dhmTiming=model.peTiming({}),dhm=data.peLoopSummary(simulate(dhmTiming,{G:2e-8}),scopeOf(dhmTiming));
 assert.equal(dhm.complete,true);
 assert.ok(Math.abs(dhm.prUcPerCm2-Pr)/Pr<0.02,String(dhm.prUcPerCm2));
 assert.ok(Math.abs(dhm.ecPosKVcm-Ec)/Ec<0.05,String(dhm.ecPosKVcm));assert.ok(Math.abs(dhm.ecNegKVcm+Ec)/Ec<0.05,String(dhm.ecNegKVcm));
 const triTiming=model.peTiming({method:'triangle'});
 const clean=data.peLoopSummary(simulate(triTiming),scopeOf(triTiming));
 assert.ok(Math.abs(clean.prUcPerCm2-Pr)/Pr<0.02,String(clean.prUcPerCm2));
 const leaky=data.peLoopSummary(simulate(triTiming,{G:2e-8}),scopeOf(triTiming));
 assert.ok(Math.abs(leaky.prUcPerCm2-Pr)/Pr>0.05,String(leaky.prUcPerCm2));
});
test('a P-E record has E and P columns, loop values in metadata, and opens on P against E',()=>{
 const timing=model.peTiming({}),rows=simulate(timing),published=[];
 const ctx={data:{model:{createTable:spec=>({kind:'data.table',rowCount:spec.columns[0].values.length,...spec})},
  artifacts:{publish:table=>{published.push(table);return {changed:true};}}},project:{capture:()=>{}}};
 data.publishRun(ctx,{runId:'run-pe',serial:'1498377',startedAt:'2026-12-11T06:00:00Z',finishedAt:'2026-12-11T06:00:01Z',runState:'completed',rows,
  scope:{pageKind:'pulse',peLoop:scopeOf(timing),savedColumns:['pulseVoltageV','pulseCurrentA','timeS','peFieldKVcm','pePolarizationUCcm2']}});
 const table=published[0],E=table.columns.find(c=>c.key==='peFieldKVcm'),P=table.columns.find(c=>c.key==='pePolarizationUCcm2');
 assert.equal(E.unit,'kV/cm');assert.equal(P.role,'derived');
 assert.ok(P.values.some(Number.isFinite));assert.ok(P.values.some(v=>!Number.isFinite(v)));
 assert.ok(table.metadata.peLoop.prUcPerCm2>4);assert.equal(table.metadata.peLoop.polarizationOf,undefined);
 assert.ok(model.parseXyKind('xy|peFieldKVcm|pePolarizationUCcm2'));
});

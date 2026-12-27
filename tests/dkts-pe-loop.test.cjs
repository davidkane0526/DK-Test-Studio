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
// R-20261211-020: pulsed write–read loop as in Nat. Commun. 2024 Fig. 2: write staircase 0 → +12 → −12 → 0 V in
// 0.2 V steps, τ = 5 ms, each write read back at −2 V; G_read against V_write.
test('a pulsed write–read loop compiles within the segment limit and plots G against V write',()=>{
 assert.equal(model.PE_PULSE_READ.vMax,'2');
 const timing=model.peTiming({...model.PE_PULSE_READ,vMax:'12'});
 assert.equal(timing.mode,'spot');assert.equal(timing.rangeV,'40');
 const writes=model.peWriteLevels(timing.peLoop);
 assert.equal(writes.length,240);assert.equal(writes[59],12);assert.equal(writes[179],-12);assert.equal(writes.at(-1),0);
 assert.equal(model.peWriteLevels({...timing.peLoop,direction:'negative'})[59],-12);
 const segments=timing.arb.blocks[0].segments;
 assert.equal(segments.length,1921);
 assert.equal(segments.filter(s=>s.measure).length,240);
 assert.ok(segments.filter(s=>s.measure).every(s=>s.stopV==='-2'&&s.measureStartUs==='1000'&&s.measureStopUs==='5000'));
 const input={executionMode:'pulse',settings:timing,summary:model.timedSummary('pulse',timing),resource:'PMU1-1',wiringConfirmed:true};
 assert.ok(k.compileSweep(input,hardware).plan);
 assert.throws(()=>model.peProgram({...timing.peLoop,stepV:'0.1'}),e=>e.field==='peLoop.stepV');
 // A device whose conductance follows the last write (high after +, low after −) gives a loop with on/off 10.
 let g=1e-7;const rows=writes.map((v,i)=>{if(v>=8)g=1e-6;if(v<=-8)g=1e-7;
  return {source:'4200A-KXCI-PMU',sequence:i+1,timeS:i*0.02,pulseVoltageV:-2,pulseCurrentA:-2*g,pulseResource:'PMU1-1',pulseMode:'spot',pulseProgram:'segment-arb',measurementCompleteness:'complete',rawKxciResponse:'-2,'+(-2*g)};});
 const e=data.peLoopSummary(rows,scopeOf(timing));
 assert.equal(e.complete,true);assert.ok(Math.abs(e.onOff-10)<1e-9);
 assert.equal(e.writeOf(rows[59]),12);assert.ok(Math.abs(e.conductanceOf(rows[59])-1e-6)<1e-15);
 const published=[],ctx={data:{model:{createTable:spec=>({kind:'data.table',rowCount:spec.columns[0].values.length,...spec})},
  artifacts:{publish:table=>{published.push(table);return {changed:true};}}},project:{capture:()=>{}}};
 data.publishRun(ctx,{runId:'run-wr',serial:'1498377',startedAt:'2026-12-11T06:00:00Z',finishedAt:'2026-12-11T06:00:10Z',runState:'completed',rows,
  scope:{pageKind:'pulse',peLoop:scopeOf(timing),savedColumns:['pulseVoltageV','pulseCurrentA','timeS','peWriteV','peReadConductanceS']}});
 const G=published[0].columns.find(c=>c.key==='peReadConductanceS');
 assert.equal(G.unit,'S');assert.ok(G.values.every(Number.isFinite));
 assert.equal(published[0].metadata.peLoop.method,'pulse-read');assert.equal(published[0].metadata.peLoop.writeOf,undefined);
 assert.ok(model.parseXyKind('xy|peWriteV|peReadConductanceS'));
});

// Use the production KXCI text decoder and publication entry, but an isolated in-memory
// host. These records are test fixtures, not instrument captures. KXCI's nonzero S is
// not decoded as compliance or known bad hardware: only the dependent inference is held.
test('unverified P-E windows cannot publish a complete loop or a false Pr; raw fields and the other branch survive',()=>{
 const names=['P','U','N','D'],pe={method:'dhm',areaUm2:100,thicknessNm:50,rateHz:1e6,
  windows:names.map((name,i)=>({name,startUs:2+6*i,stopUs:5+6*i}))};
 const fields={resource:'PMU1-1',role:'gate',waveform:true,arb:true},p={data:{model:{createTable:s=>({kind:'data.table',rowCount:s.columns[0].values.length,...s})},artifacts:{publish:t=>{p.table=t;return {changed:true};}}},project:{capture(){}}};
 const waveform=(n,status,amp)=>k.parsePulseBlock(Array.from({length:25},(_,i)=>{
  const win=pe.windows.find(w=>i>=w.startUs&&i<=w.stopUs),sg=win?.name==='P'?1:win?.name==='N'?-1:0;
  return [sg, i===n?amp:sg*1e-6, i*1e-6, i===n?status:'0'].join(',');
 }).join(';'),fields,0);
 const pub=rows=>{
  data.publishRun(p,{runId:'pe-fixture',serial:'offline-fixture',startedAt:'2026-12-27T00:00:00Z',finishedAt:'2026-12-27T00:00:01Z',runState:'completed',rows,
   scope:{pageKind:'pulse',peLoop:pe,savedColumns:['timeS','pulseVoltageV','pulseCurrentA','peFieldKVcm','pePolarizationUCcm2','pulseStatusRaw','rawKxciResponse']}});
  return p.table;
 };
 const clean=pub(waveform(-1,'0',0)),raw=waveform(3,'00065537',.005),table=pub(raw),columns=data.originalRange(table),read=key=>columns.find(c=>c.key===key).values;
 assert.equal(clean.metadata.peLoop.complete,true);assert.ok(clean.metadata.peLoop.prUcPerCm2>0);
 assert.equal(table.rowCount,raw.length);assert.equal(read('rawKxciResponse')[3],raw[3].rawKxciResponse);
 assert.equal(read('pulseStatusRaw')[3],'00065537');assert.equal(read('pulseCurrentA')[3],.005);
 const e=table.metadata.peLoop;
 assert.equal(e.complete,false);assert.deepEqual(Array.from(e.incompleteWindows),['P']);
 assert.equal(e.prUcPerCm2,null);assert.equal(e.psUcPerCm2,null);assert.equal(e.ecPosKVcm,null);
 assert.equal(e.ecNegKVcm,clean.metadata.peLoop.ecNegKVcm);assert.ok(!Number.isFinite(read('pePolarizationUCcm2')[2]));assert.ok(Number.isFinite(read('pePolarizationUCcm2')[15]));
 for(const code of ['-','2']){const x=data.peLoopSummary(waveform(9,code,1e-5),pe);assert.deepEqual(Array.from(x.incompleteWindows),['U']);assert.equal(x.prUcPerCm2,null);}
 assert.equal(data.peLoopSummary(waveform(7,'1',.005),pe).prUcPerCm2,clean.metadata.peLoop.prUcPerCm2,'a status outside all computation windows cannot taint the loop');
 const partial=waveform(-1,'0',0);partial[16].measurementCompleteness='partial';assert.deepEqual(Array.from(data.peLoopSummary(partial,pe).incompleteWindows),['N']);
 const gap=waveform(-1,'0',0);gap.splice(3,1);assert.deepEqual(Array.from(data.peLoopSummary(gap,pe).incompleteWindows),['P']);
 const truncated=waveform(-1,'0',0).slice(0,22);assert.deepEqual(Array.from(data.peLoopSummary(truncated,pe).incompleteWindows),['D']);
});
test('triangle P must not be centred from only one verified half',()=>{
 const pe={method:'triangle',areaUm2:100,thicknessNm:50,rateHz:1e6,windows:[{name:'+',startUs:0,stopUs:3},{name:'-',startUs:3,stopUs:6}]};
 const rows=k.parsePulseBlock(Array.from({length:7},(_,i)=>[i<3?1:-1,i<3?.001:-.001,i*1e-6,'0'].join(',')).join(';'),{resource:'PMU1-1',role:'gate',waveform:true,arb:true},0);
 assert.equal(data.peLoopSummary(rows,pe).complete,true);
 rows[5].pulseStatusRaw='1';const x=data.peLoopSummary(rows,pe);
 assert.deepEqual(Array.from(x.incompleteWindows),['-']);for(const r of rows)assert.equal(x.polarizationOf(r),null);
 assert.equal(x.prUcPerCm2,null);assert.equal(x.ecPosKVcm,null);assert.equal(x.psUcPerCm2,null);
});

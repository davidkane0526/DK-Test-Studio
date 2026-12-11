'use strict';
// R-20261211-010: PUND runs as a Segment ARB preset (17 segments as Clarius nvm pundTest) and its
// P/U/N/D charges come from integrating the measured waveform current.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
function load(files){
 const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
 for(const file of files)vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}});
 return modules;
}
const modules=load(['hardware-capabilities.js','model.js','measurement-data.js']);
const model=modules.get('model'),data=modules.get('measurementData');
// A ferroelectric capacitor: linear current C·dV/dt plus a switching charge Qs on the top of P and of N.
function waveformRows(timing,{C=1e-11,Qs=2e-10,stopAtS=Infinity}={}){
 const bounds=[];let t=0;
 for(const s of timing.arb.segments){const d=Number(s.durationUs)*1e-6;bounds.push({from:t,to:t+d,a:Number(s.startV),b:Number(s.stopV)});t+=d;}
 const rows=[],dt=1/Number(timing.rateHz);
 for(let k=0;k*dt<t&&k*dt<stopAtS;k++){
  const at=k*dt,index=bounds.findIndex(b=>at>=b.from&&at<b.to),b=bounds[index],slope=(b.b-b.a)/(b.to-b.from);
  let current=C*slope;if(index===2)current+=Qs/(b.to-b.from);if(index===10)current-=Qs/(b.to-b.from);
  const v=b.a+slope*(at-b.from);
  rows.push({source:'4200A-KXCI-PMU',sequence:k+1,timeS:at+3e-6,pulseVoltageV:v,pulseCurrentA:current,pulseResource:'PMU1-1',pulseMode:'waveform',
   pulseProgram:'segment-arb',measurementCompleteness:'complete',rawKxciResponse:v+','+current});
 }
 return rows;
}
test('a new PUND test is an executable 17-segment Segment ARB waveform',()=>{
 const state=model.add(model.validate(model.initial()),'pund'),page=state.pages.at(-1);
 assert.equal(page.kind,'pulse');assert.equal(page.name,'PUND');
 assert.equal(page.timing.testMode,'sequence');assert.equal(page.timing.mode,'waveform');
 const segs=page.timing.arb.segments;assert.equal(segs.length,17);
 assert.deepEqual(Array.from(segs,s=>s.stopV),['0','3','3','0','0','3','3','0','0','-3','-3','0','0','-3','-3','0','0']);
 assert.ok(segs.every(s=>s.measure===true&&s.measureStartUs==='0'&&s.measureStopUs===s.durationUs));
 const summary=model.timedSummary('pulse',page.timing);
 assert.equal(summary.segments.length,17);assert.ok(summary.estimatedRecords<=50000);
 assert.ok(model.pundMatches(page.timing));
 assert.deepEqual(JSON.parse(JSON.stringify(model.pundWindows(page.timing.pund).map(w=>[w.name,w.startUs,w.stopUs]))),[['P',10,40],['U',50,80],['N',90,120],['D',130,160]]);
});
test('PUND parameters bound the sample count, voltage range and edits',()=>{
 const timing=model.pundTiming({vp:'20',riseUs:'100',widthUs:'1000',delayUs:'1000'});
 assert.equal(timing.rangeV,'40');
 const summary=model.timedSummary('pulse',timing);assert.ok(summary.estimatedRecords<=50000,String(summary.estimatedRecords));
 assert.throws(()=>model.pundArb({vp:'0'}),e=>e.field==='pund.vp');
 assert.throws(()=>model.pundArb({widthUs:''}),e=>e.field==='pund.widthUs');
 const edited=JSON.parse(JSON.stringify(timing));edited.arb.segments[2].durationUs='999';
 assert.equal(model.pundMatches(edited),false);
});
test('a saved plan-only PUND page and a type change both become the PUND waveform',()=>{
 const state=model.validate(model.initial());
 const legacy=JSON.parse(JSON.stringify(state));
 legacy.pages.push({...JSON.parse(JSON.stringify(legacy.pages[0])),id:'page-99',kind:'pund',name:'PUND',testType:'Pulse'});
 delete legacy.pages.at(-1).dc;delete legacy.pages.at(-1).timing;
 const migrated=model.validate(legacy).pages.find(p=>p.id==='page-99');
 assert.equal(migrated.kind,'pulse');assert.ok(model.pundMatches(migrated.timing));
 const changed=model.editPage(model.add(state,'time'),{kind:'pund'}).pages.at(-1);
 assert.equal(changed.kind,'pulse');assert.ok(model.pundMatches(changed.timing));
});
test('P, U, N, D charges and Pr come from the integrated waveform current',()=>{
 const timing=model.pundTiming({areaUm2:'2500'}),summary=data.pundSummary(waveformRows(timing),timing.pund);
 assert.ok(Math.abs(summary.chargeC.P-2e-10)<1e-12);assert.ok(Math.abs(summary.chargeC.U)<1e-13);
 assert.ok(Math.abs(summary.chargeC.N+2e-10)<1e-12);assert.ok(Math.abs(summary.chargeC.D)<1e-13);
 assert.ok(Math.abs(summary.qswPosC-2e-10)<1e-13);assert.ok(Math.abs(summary.qswNegC+2e-10)<1e-13);
 // 2e-10 C over 2500 µm² (2.5e-5 cm²) is 8 µC/cm² = 2Pr.
 assert.ok(Math.abs(summary.prUcPerCm2-4)<1e-6);assert.equal(summary.complete,true);
 const partial=data.pundSummary(waveformRows(timing,{stopAtS:100e-6}),timing.pund);
 assert.equal(partial.complete,false);assert.equal(partial.chargeC.N,null);assert.ok(partial.chargeC.P>1.9e-10);
});
test('a PUND record keeps the running charge as a derived column and the charges in metadata',()=>{
 const timing=model.pundTiming(),rows=waveformRows(timing),published=[];
 const ctx={data:{model:{createTable:spec=>({kind:'data.table',rowCount:spec.columns[0].values.length,...spec})},
  artifacts:{publish:table=>{published.push(table);return {changed:true};}}},project:{capture:()=>{}}};
 data.publishRun(ctx,{runId:'run-pund',serial:'1498377',startedAt:'2026-12-11T06:00:00Z',finishedAt:'2026-12-11T06:00:01Z',runState:'completed',rows,
  scope:{pageKind:'pulse',pund:timing.pund,savedColumns:['pulseVoltageV','pulseCurrentA','timeS','pundChargeC']}});
 const table=published[0],charge=table.columns.find(c=>c.key==='pundChargeC');
 assert.equal(charge.role,'derived');assert.equal(charge.unit,'C');assert.equal(charge.values[0],0);
 assert.ok(Math.abs(table.metadata.pund.chargeC.P-2e-10)<1e-12);assert.equal(table.metadata.pund.cumulative,undefined);
 data.publishRun(ctx,{runId:'run-arb',serial:'1498377',startedAt:'2026-12-11T06:00:00Z',finishedAt:'2026-12-11T06:00:01Z',runState:'completed',rows,scope:{pageKind:'pulse'}});
 assert.equal(published[1].columns.some(c=>c.key==='pundChargeC'),false);assert.equal(published[1].metadata.pund,undefined);
});

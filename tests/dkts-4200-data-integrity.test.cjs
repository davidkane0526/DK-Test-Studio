'use strict';
// Offline metrology regressions. Synthetic samples exercise the compiler and the publication
// boundary; they are not bench measurements or a calibration of any PMU firmware.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','measurement-data.js','kxci-measurement.js'])
 vm.runInNewContext(fs.readFileSync(dir+file,'utf8'),{window,console,globalThis:{}},{filename:file});
const model=modules.get('model'),data=modules.get('measurementData'),kxci=modules.get('dkts-kxci-measurement');
const hardware={capabilities:modules.get('dkts-capabilities'),inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[
 {family:'PMU',channel:1,type:'PMURPM',rpmCount:2,rpmChannels:[1,2],physicalIdentityVerified:true,ratingsVerified:true}]}};
const plain=value=>JSON.parse(JSON.stringify(value));
function collector(){
 const tables=[];
 const ctx={data:{model:{createTable:spec=>({...spec,kind:'data.table',rowCount:spec.columns[0].values.length})},
  artifacts:{publish:table=>{tables.push(table);return {changed:true};}}}};
 return {tables,ctx};
}
const run={runId:'fixture',serial:'mock',startedAt:'2026-12-13T00:00:00Z',runState:'completed'};
const total={vp:'3',widthUs:'10',riseUs:'1',edgeTimeUs:'1',delayUs:'10',totalPulseWidths:true,areaUm2:'2500'};
function samples(){
 return Array.from({length:91},(_,i)=>({timeS:(i+3)*1e-6,pulseCurrentA:[11,31,51,71].includes(i)?1e-6:0,
  pulseVoltageV:0,pulseStatusRaw:'0',measurementCompleteness:'complete'}));
}
function checkEqualPulses(result){
 assert.equal(result.complete,true,JSON.stringify(result.issues));
 for(const name of ['P','U','N','D'])assert.ok(Math.abs(result.chargeC[name]-1e-12)<1e-23,name+' must integrate to 1 pC');
 assert.ok(Math.abs(result.qswPosC)<1e-23);assert.ok(Math.abs(result.qswNegC)<1e-23);
 assert.ok(Math.abs(result.prUcPerCm2)<1e-12);
}
test('default total widths: compiled windows, preview and four isolated 1 pC impulses agree',()=>{
 const timing={...model.pundTiming(total),currentRangeA:'0.00001',loadOhms:'1000000'};
 const input={executionMode:'pulse',settings:timing,summary:model.timedSummary('pulse',timing),resource:'PMU1-1',wiringConfirmed:true};
 const {segments}=kxci.compileSweep(input,hardware).pulse;
 const windows=model.pundWindows(total,segments);
 assert.deepEqual(plain(windows),plain(model.pundWindows(total)));
 assert.deepEqual(plain(windows.map(w=>[w.name,w.startUs,w.stopUs])),[['P',10,20],['U',30,40],['N',50,60],['D',70,80]]);
 checkEqualPulses(data.pundSummary(samples(),{...total,windows,rateHz:1e6}));
 checkEqualPulses(data.pundSummary(samples(),total));
 checkEqualPulses(data.pundSummary(samples(),{...total,totalPulseWidths:false,widthUs:'8'}));
 // An edited page must not re-time a prior capture.
 checkEqualPulses(data.pundSummary(samples(),{...total,windows,widthUs:'40',delayUs:'100'}));
 const bad=plain(segments);bad[4].measure=false;
 const invalid=data.pundSummary(samples(),{...total,windows:model.pundWindows(total,bad)});
 assert.equal(invalid.complete,false);assert.equal(invalid.prUcPerCm2,null);assert.ok(invalid.issues.includes('invalid-windows'));
});
test('PUND does not bridge gaps, invent endpoint-only pulses, sort timestamps or accept suspect status',()=>{
 for(const corrupt of [
  rows=>rows.splice(31,1),rows=>{rows[31].timeS=rows[30].timeS;},rows=>{rows[31].timeS=rows[29].timeS;},
  rows=>{rows[31].pulseStatusRaw='7';},rows=>{rows[31].measurementCompleteness='partial';},
  rows=>{rows[31].pulseCurrentA=NaN;},rows=>{rows[31].timeS=Infinity;},rows=>rows.splice(31)
 ]){
  const rows=samples();corrupt(rows);const p=data.pundSummary(rows,{...total,rateHz:1e6});
  assert.equal(p.complete,false);assert.equal(p.prUcPerCm2,null);assert.equal(p.chargeC.U,null);
  assert.ok(Math.abs(p.chargeC.P-1e-12)<1e-23);assert.ok(p.issues.length>0);
  if(rows.length>32)assert.equal(p.cumulative(rows[32]),null);
 }
 const s=samples(),sparse=data.pundSummary([s[0],s.at(-1)],total);
 assert.equal(sparse.complete,false);assert.equal(sparse.chargeC.P,null);assert.equal(sparse.prUcPerCm2,null);
 const sparsePeriod=data.pundSummary(s.filter((_,i)=>i!==31),total);
 assert.equal(sparsePeriod.complete,false);assert.ok(sparsePeriod.issues.includes('sample-gap'));
});
test('trapezoids at fractional sample boundaries integrate interpolated current, not interpolated charge',()=>{
 const windows=model.pundWindows({...total,delayUs:'10.5',widthUs:'10.25'});
 const rows=samples().map((r,i)=>({...r,pulseCurrentA:i*1e-6}));
 const p=data.pundSummary(rows,{...total,windows,rateHz:1e6});
 assert.equal(p.complete,true);
 for(const w of windows)assert.ok(Math.abs(p.chargeC[w.name]-(w.stopUs**2-w.startUs**2)*0.5e-12)<1e-21);
});
const pe={method:'pulse-read',vRead:'2',windows:[{writeV:1},{writeV:-1},{writeV:2}]};
test('pulse-read uses measured voltage only and preserves invalid spot positions',()=>{
 for(const change of [{pulseVoltageV:0},{pulseVoltageV:null},{pulseVoltageV:NaN},{pulseCurrentA:null},
  {pulseStatusRaw:'7'},{measurementCompleteness:'partial'}]){
  const rows=[1,2,3].map(i=>({pulseVoltageV:1,pulseCurrentA:i*1e-6}));
  Object.assign(rows[1],change);
  const result=data.peLoopSummary(rows,pe);
  assert.equal(result.conductanceOf(rows[1]),null);assert.equal(result.writeOf(rows[1]),-1);
  assert.equal(result.writeOf(rows[2]),2);assert.equal(result.conductanceOf(rows[2]),3e-6);
  assert.deepEqual(plain(result.invalidReads),[2]);assert.equal(result.validReads,2);
  assert.equal(result.complete,false);assert.equal(result.onOff,null);
 }
 const rows=Array.from({length:4},()=>({pulseVoltageV:1,pulseCurrentA:1}));
 assert.equal(data.peLoopSummary(rows,pe).complete,false);assert.equal(data.peLoopSummary(rows.slice(0,2),pe).complete,false);
});
test('zero read voltage survives raw publication, with no derived conductance or inferred ON/OFF',()=>{
 const {ctx,tables}=collector();
 const rows=kxci.parsePulseBlock('1,1E-6,0,0;0,2E-6,0,0;1,3E-6,0,0',{role:'drain',resource:'PMU1-1',arb:true},0);
 data.publishRun(ctx,{...run,rows,scope:{pageKind:'pulse',peLoop:pe,savedColumns:['pulseCurrentA','peWriteV','peReadConductanceS']}});
 const t=tables[0];assert.equal(t.metadata.peLoop.complete,false);assert.equal(t.metadata.peLoop.onOff,null);
 assert.ok(Number.isNaN(t.columns.find(c=>c.key==='peReadConductanceS').values[1]));
 assert.equal(JSON.parse(t.metadata.dktsPmuRaw).rawKxciResponse[1],'0,2E-6,0,0');
 assert.deepEqual(Array.from(t.columns.find(c=>c.key==='peWriteV').values),[1,-1,2]);
});
test('dual PMU labels follow each resource, retain hidden raw/status and preserve Outputs',()=>{
 const {ctx,tables}=collector(),scope={pageId:'page',routineId:'routine',pageKind:'pulse',settings:{kind:'pulse',timing:{terminal:'D',secondary:{terminal:'G'}}},
  pulseTerminals:{'PMU1-1':'D','PMU1-2':'G'},savedColumns:['pulseCurrentA','pulseVoltageV']};
 const gate=kxci.parsePulseBlock('0.3,1E-9,0,7;0.4,2E-9,1E-6,0',{role:'gate',resource:'PMU1-2',waveform:true},0);
 const drain=kxci.parsePulseBlock('0.5,1E-8,0,0;0.6,2E-8,1E-6,0',{role:'drain',resource:'PMU1-1',waveform:true},0);
 const rows=[gate[0],drain[0],gate[1],drain[1]].map((r,i)=>({...r,sequence:i+1,pulseChannelSequence:r.sequence,pulseAutoLoadOhms:1000}));
 data.publishRun(ctx,{...run,rows,scope});assert.equal(tables.length,2);
 assert.deepEqual(Array.from(tables[0].columns,c=>c.name),['Vg real','Ig']);assert.deepEqual(Array.from(tables[1].columns,c=>c.name),['Vd real','Id']);
 const evidence=JSON.parse(tables[0].metadata.dktsPmuRaw);
 assert.deepEqual(plain(evidence.pulseStatusRaw),['7','0']);
 assert.deepEqual(plain(evidence.rawKxciResponse),Array.from(gate,r=>r.rawKxciResponse));
 assert.deepEqual(plain(evidence.pulseRunSequence),[1,3]);
 assert.deepEqual(plain(evidence.pulseAutoLoadOhms),[1000,1000]);
 assert.equal(tables[0].metadata.dktsScope.pulseTerminal,'G');assert.equal(tables[0].metadata.dktsSettings.timing.terminal,'D');
 assert.equal(scope.pulseTerminal,undefined);
 data.publishRun(ctx,{...run,rows,scope:{...scope,pulseTerminals:undefined}});
 assert.deepEqual(Array.from(tables[2].columns,c=>c.name),['Vg real','Ig']);
});
test('sequence/repeat preserves settings, plot scope and independent event grids like a single run',()=>{
 const {ctx,tables}=collector(),scope={pageName:'Time',pageId:'page',routineId:'routine',pageKind:'time',
  settings:{kind:'time',timing:{intervalS:'0.001'}},settingsSummary:'timing fixture',xColumn:'timeS',outputColumns:['drainCurrentA','gateCurrentA'],
  timeSignals:['Id','Ig'],savedColumns:['timeS','drainCurrentA','gateCurrentA'],timeEventGrid:4,
  timeEvents:[{terminal:'D',signal:'Id',quantity:'Current',offset:0,stride:1,points:4},{terminal:'G',signal:'Ig',quantity:'Current',offset:0,stride:2,points:2}]};
 const grid=Array.from({length:4},(_,i)=>({source:'4200A-KXCI-DO',sequence:i+1,timeS:i*.001,drainCurrentA:1e-6,gateCurrentA:2e-6,
  measurementStatus:'N',measurementCompleteness:'complete',rawKxciResponse:'N1E-6'}));
 data.publishRun(ctx,{...run,rows:grid,scope});
 const stageResults=[1,2].map(routineCycle=>({...scope,routineCycle,stageIndex:1,state:'completed',shutdown:'commands-sent',error:'',rows:4}));
 const rows=stageResults.flatMap(stage=>grid.map(row=>({...row,pageId:scope.pageId,stageIndex:1,routineCycle:stage.routineCycle,stageSequence:row.sequence,sequence:(stage.routineCycle-1)*4+row.sequence})));
 const result=data.publishSequence(ctx,{...run,rows,stageResults});
 assert.equal(result.errors.length,0);assert.equal(result.artifacts.length,4);assert.deepEqual(tables.map(t=>t.rowCount),[4,2,4,2,4,2]);
 for(const [i,table] of tables.slice(2).entries()){
  const single=tables[i%2],meta=table.metadata.dktsScope;
  assert.deepEqual(plain(table.columns),plain(single.columns));assert.deepEqual(plain(table.metadata.dktsSettings),scope.settings);
  for(const key of ['eventLabel','settingsSummary','timeEvents','timeSignals','timeEventGrid','outputColumns','xColumn'])assert.deepEqual(plain(meta[key]),plain(single.metadata.dktsScope[key]));
  assert.deepEqual(plain(table.metadata.dktsInstrumentSample),i%2?[1,3]:[1,2,3,4]);assert.equal(meta.routineRunId,'fixture');
  assert.equal(meta.state,undefined);assert.equal(meta.rows,undefined);assert.equal(meta.shutdown,undefined);
 }
});

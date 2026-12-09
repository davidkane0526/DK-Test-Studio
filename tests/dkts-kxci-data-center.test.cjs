'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../integrations/dkds-native');
const code=fs.readFileSync(root+'/measurement-data.js','utf8');
const api=(()=>{
 let definition;
 vm.runInNewContext(code,{window:{DKDSPluginModules:{define:(id,name,value)=>{
  assert.equal(id,'com.dkts.keithley-4200');
  assert.equal(name,'measurementData');definition=value;
 }}}},{filename:'measurement-data.js'});
 return definition;
})();
function frame(seq,overrides={}){
 return {source:'4200A-KXCI-TI',sequence:seq,timeS:seq*.1,
  drainVoltageV:seq*.05,drainCurrentA:seq*1e-9,
  gateVoltageV:0,gateCurrentA:null,sourceVoltageV:0,sourceCurrentA:null,
  cycle:1,xRepeat:1,xSegment:1,pRepeat:1,pSegment:1,
  measurementStatus:'N',measurementCompleteness:'partial',
  complianceRole:null,rawKxciResponse:'N'+seq+'.0E-9',
  rawKxciResponses:{drain:'N'+seq+'.0E-9'},
  measurementStatusByRole:{drain:'N'},measurementOrder:['drain'],...overrides};
}
function context(){
 const record={published:[],captures:0};
 const ctx={data:{
  model:{createTable:spec=>({kind:'data.table',rowCount:spec.columns[0].values.length,...spec})},
  artifacts:{publish:table=>{record.published.push(table);return {changed:true}}}
 },project:{capture:()=>record.captures++}};
 return {ctx,record};
}
const input=(rows,scope)=>({runId:'run-007',serial:'1498377',startedAt:'2026-11-11T07:00:00.000Z',
 finishedAt:'2026-11-11T07:00:01.000Z',runState:'stopped',rows,...(scope?{scope}:{})});
test('actual KXCI TI rows publish canonical full-resolution DataTable with raw status and original responses',()=>{
 const {ctx,record}=context(),rows=[frame(1),frame(2,{measurementStatus:'C',complianceRole:'gate'})];
 const result=api.publishRaw(ctx,input(rows,{markCompliance:true}));
 assert.equal(result.canonical,true);assert.equal(result.unprocessed,true);
 assert.equal(result.rows,2);assert.equal(record.published.length,1);
 const artifact=record.published[0];
 assert.equal(artifact.id,'dkts:kxci:run-007');assert.equal(artifact.semanticType,'science.transport.iv');
 assert.equal(artifact.metadata.acquisition.provenance,'source');
 assert.equal(artifact.metadata.dktsRun.runState,'stopped');
 assert.equal(artifact.metadata.dktsRun.finishedAt,'2026-11-11T07:00:01.000Z');
 assert.deepEqual(Array.from(artifact.metadata.dataAssignments),['com.dkts.keithley-4200']);
 const c=key=>artifact.columns.find(col=>col.key===key);
 assert.deepEqual(Array.from(c('drainVoltageV').values),[.05,.1]);
 assert.deepEqual(Array.from(c('drainCurrentA').values),[1e-9,2e-9]);
 assert.equal(c('rawKxciResponse').values[1],'N2.0E-9');
 assert.equal(JSON.parse(c('rawKxciResponses').values[0]).drain,'N1.0E-9');
 assert.equal(c('measurementStatus').values[1],'C');
 // An all-empty channel is omitted since R-20261201-007; it is never manufactured.
 {const gate=c('gateCurrentA');assert.ok(!gate||Number.isNaN(gate.values[0]),'missing channel is not manufactured');}
 assert.equal(record.captures,1);
});
test('no synthetic/planned/malformed/unfinished rows cross canonical store boundary',()=>{
 const bad=[
  input([frame(1,{source:'simulation'})]),
  input([frame(2)]),
  input([frame(1,{rawKxciResponse:''})]),
  {...input([frame(1)]),runState:'running'},
  {...input([frame(1)]),serial:''},
  input([]),
  input([frame(1,{measurementCompleteness:'invented'})])
 ];
 for(const payload of bad){const {ctx,record}=context();
  assert.throws(()=>api.publishRaw(ctx,payload));
  assert.equal(record.published.length,0);
 }
});

test('canonical KXCI column labels match independent I-V, transfer and I-t chart axes',()=>{
 const modelSource=fs.readFileSync(path.join(root,'model.js'),'utf8');
 let model;
 vm.runInNewContext(modelSource,{window:{DKDSPluginModules:{define:(id,key,value)=>{if(key==='model')model=value;}}}});
 const artifactId='dkts:kxci:run-007';
 const refs=[{artifactId,name:'KXCI 原始数据'}];
 const columns=[
  {id:'vd',key:'drainVoltageV',role:'x',length:3,values:[0,.1,.2]},
  {id:'vg',key:'gateVoltageV',role:'group',length:3,values:[-1,0,1]},
  {id:'t',key:'timeS',role:'index',length:3,values:[0,.1,.2]},
  {id:'id',key:'drainCurrentA',role:'y',length:3,values:[1e-9,2e-9,3e-9]}
 ];
 const store={columnMetadata:()=>columns.map(({values,...meta})=>meta),
  readColumnRange:(_id,key,{start,limit})=>{
   const col=columns.find(c=>c.id===key||c.key===key);
   return{values:col.values.slice(start,start+limit)};
  }};
 for(const [axis,x] of [['iv',.1],['transfer',0],['it',.1]]){
  const curves=model.curvesFromArtifacts(refs,store,{axis});
  assert.equal(curves.length,1,axis+' correct KXCI column detection');
  assert.equal(curves[0].points[1].x,x);
  assert.equal(curves[0].points[1].y,2e-9);
 }
});

test('R-20261208-014: a time plot keeps all cycles of one run as one continuous curve; an I-V plot still splits them',()=>{
 let model;const modelSource=fs.readFileSync(path.join(root,'model.js'),'utf8');
 vm.runInNewContext(modelSource,{window:{DKDSPluginModules:{define:(id,key,value)=>{if(key==='model')model=value;}}}});
 const refs=[{artifactId:'dkts:kxci:time-1',name:'时间扫描'}];
 const columns=[
  {id:'t',key:'timeS',role:'x',length:4,values:[0.017,0.117,0.217,0.317]},
  {id:'vd',key:'drainVoltageV',role:'raw',length:4,values:[2,2,0.1,0.1]},
  {id:'c',key:'cycle',role:'index',length:4,values:[1,1,2,2]},
  {id:'id',key:'drainCurrentA',role:'y',length:4,values:[3e-3,3e-3,7e-5,7e-5]}
 ];
 const store={columnMetadata:()=>columns.map(({values,...meta})=>meta),
  readColumnRange:(_id,key,{start,limit})=>({values:columns.find(c=>c.id===key||c.key===key).values.slice(start,start+limit)})};
 const time=model.curvesFromArtifacts(refs,store,{axis:'it'});
 assert.equal(time.length,1);
 assert.equal(time[0].points.length,4);
 assert.equal(model.curvesFromArtifacts(refs,store,{axis:'iv'}).length,2);
});

test('Rev F 5-2 per-point status letters become flat per-port columns, a compliance flag and a run summary',()=>{
 const {ctx,record}=context();
 const rows=[frame(1,{measurementStatusByRole:{drain:'N',gate:'N'}}),
  frame(2,{measurementStatus:'C',complianceRole:'gate',measurementStatusByRole:{drain:'N',gate:'C'}}),
  frame(3,{measurementStatus:'unknown',measurementStatusByRole:{drain:'X'}})];
 api.publishRaw(ctx,input(rows,{markCompliance:true}));
 const t=record.published[0],col=k=>t.columns.find(c=>c.key===k);
 assert.deepEqual(col('drainStatus').values,['N','N','unknown']);
 assert.deepEqual(col('gateStatus').values,['N','C','']);
 assert.deepEqual(col('complianceFlag').values.slice(0,2),[0,1]);
 assert.ok(Number.isNaN(col('complianceFlag').values[2]));
 assert.deepEqual(JSON.parse(JSON.stringify(t.metadata.pointStatus)),{compliancePoints:1,unknownPoints:1,complianceByRole:{gate:1},firstComplianceSequence:2});
 assert.deepEqual(JSON.parse(JSON.stringify(api.statusSummary(rows))),JSON.parse(JSON.stringify(t.metadata.pointStatus)));
});

test('R-20261201-013: one X axis per test kind, Psweep as group, FS-Pro record name',()=>{
 const col=(key,values,role='raw')=>({key,dtype:'float64',role,values});
 const dc=api.assignAxes([col('timeS',[0,1],'x'),col('drainVoltageV',[0,1],'x'),col('xVoltageV',[0,1],'x'),
  col('pVoltageV',[0,1],'group'),col('gateVoltageV',[0,0],'group'),col('drainCurrentA',[1e-9,2e-9],'y'),col('gateCurrentA',[NaN,NaN],'y')],{kind:'dc'});
 const role=(cols,key)=>cols.find(c=>c.key===key).role;
 assert.deepEqual(dc.filter(c=>c.role==='x').map(c=>c.key),['xVoltageV']);
 assert.equal(role(dc,'pVoltageV'),'group');assert.equal(role(dc,'gateVoltageV'),'raw');
 assert.equal(role(dc,'drainCurrentA'),'y');assert.equal(role(dc,'gateCurrentA'),'raw');
 const time=api.assignAxes([col('timeS',[0,1],'x'),col('xVoltageV',[0,1],'x'),col('drainCurrentA',[1,2],'y')],{kind:'time'});
 assert.deepEqual(time.filter(c=>c.role==='x').map(c=>c.key),['timeS']);
 const {ctx,record}=context();
 api.publishRaw(ctx,{...input([frame(1)]),scope:{pageId:'p',pageName:'DC 测试',pageKind:'dc',routineCycle:2}});
 assert.match(record.published[0].name,/^DC 测试 #2 · \d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
});

test('P1-04: independent time events take their own instants from one instrument grid',()=>{
 const modelSource=fs.readFileSync(path.join(root,'model.js'),'utf8');let model;
 vm.runInNewContext(modelSource,{window:{DKDSPluginModules:{define:(id,key,value)=>{if(key==='model')model=value;}}}});
 const events=[{terminal:'D',quantity:'Current',startS:'0.1',intervalS:'0.1',averageS:'0.02',points:'5'},
  {terminal:'G',quantity:'Current',startS:'0.2',intervalS:'0.3',averageS:'0.02',points:'3'},
  {terminal:'D',quantity:'Voltage',startS:'0.5',intervalS:'0.2',averageS:'0.02',points:'2'}];
 const s=model.timeEventSchedule(events);
 assert.equal(s.independent,true);assert.equal(s.intervalS,0.1);assert.equal(s.startS,0.1);assert.equal(s.count,8);
 assert.deepEqual(JSON.parse(JSON.stringify(s.events)),[{offset:0,stride:1,points:5},{offset:1,stride:3,points:3},{offset:4,stride:2,points:2}]);
 assert.equal(model.timeEventSchedule(events.map(e=>({...e,startS:'0',intervalS:'0.1',points:'4'}))).independent,false);
 assert.throws(()=>model.timeEventSchedule([events[0],{...events[1],averageS:'0.05'}]),/averaging window/);
 const {ctx,record}=context(),cycles=2,rows=Array.from({length:s.count*cycles},(_,i)=>frame(i+1));
 const scope={pageId:'t',routineId:'r',pageName:'时间扫描',pageKind:'time',timeEventGrid:s.count,timeEvents:s.events.map((e,i)=>({...e,terminal:events[i].terminal,quantity:events[i].quantity,signal:(events[i].quantity==='Voltage'?'V':'I')+events[i].terminal.toLowerCase()}))};
 const result=api.publishRun(ctx,{...input(rows),scope});
 assert.equal(result.artifacts.length,3);
 const samples=t=>Array.from(t.columns.find(c=>c.key==='instrumentSample').values);
 assert.deepEqual(samples(record.published[0]),[1,2,3,4,5,9,10,11,12,13]);
 assert.deepEqual(samples(record.published[1]),[2,5,8,10,13,16]);
 assert.deepEqual(samples(record.published[2]),[5,7,13,15]);
 assert.match(record.published[1].name,/^时间扫描 · G I · /);
 assert.deepEqual(Array.from(record.published[2].metadata.dktsScope.timeSignals),['Vd']);
});

test('R-20261209-006: without the compliance flag option no C columns appear; the raw responses keep the letters',()=>{
 const {ctx,record}=context();
 const rows=[frame(1,{measurementStatusByRole:{drain:'N'}}),frame(2,{measurementStatus:'C',complianceRole:'drain',measurementStatusByRole:{drain:'C'}})];
 api.publishRaw(ctx,input(rows));
 const keys=record.published[0].columns.map(c=>c.key);
 for(const key of ['complianceFlag','complianceRole','measurementStatus','drainStatus','measurementStatusByRole'])
  assert.ok(!keys.includes(key),key+' is not added unless asked for');
 assert.ok(keys.includes('rawKxciResponse')&&keys.includes('drainCurrentA'));
});

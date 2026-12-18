'use strict';
// Exercise real DKDS storage + CSV escaping and both DKTS UI export paths, without downloading
// a file or contacting an instrument. The history list uses the same public grouped-list hooks.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dkds=require('../tools/dkds-source.cjs'),dir=path.join(__dirname,'../integrations/dkds-native/');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
const sandbox=vm.createContext({window,console,structuredClone});
for(const file of [dkds.file('src/core/data/model.js'),dkds.file('src/core/host/io-runtime.js'),
 ...['model.js','measurement-data.js','panel-history.js'].map(name=>dir+name)])
 vm.runInContext(fs.readFileSync(file,'utf8'),sandbox,{filename:file});
const model=window.DKDSData,io=window.DKDSIO;
const raw=['+0.123456789,+1.000000042E-09,0,007','+0.200000000,-2.000000042E-09,1.0E-6,0'];
function stored(){
 const artifacts=model.createStore(),ctx={data:{model,artifacts}};
 const rows=raw.map((record,i)=>({sequence:i+1,timeS:i*1e-6,source:'4200A-KXCI-PMU',measurementCompleteness:'complete',
  rawKxciResponse:record,pulseStatusRaw:i?'0':'007',pulseMode:'waveform',pulseResource:'PMU1-2',
  pulseVoltageV:i?0.2:0.123456789,pulseCurrentA:i?-2.000000042e-9:1.000000042e-9,pulseAutoLoadOhms:1000}));
 modules.get('measurementData').publishRun(ctx,{runId:'raw-test',serial:'fixture',runState:'completed',rows,scope:{
  pageId:'page',routineId:'routine',pageKind:'pulse',pulseTerminals:{'PMU1-2':'G'},savedColumns:['pulseCurrentA']}});
 return model.restoreStore(JSON.parse(JSON.stringify(model.serializeStore(artifacts)))).list()[0];
}
function exportsFor(tables){
 const ids=tables.map(t=>t.id),saved=[],status=[],empty=()=>{};
 let openMenu,items;
 const body={addEventListener:(type,fn)=>{if(type==='contextmenu')openMenu=fn;}};
 const grouped={columns:()=>({}),column:empty,records:()=>({contains:()=>true}),list:()=>({}),record:empty};
 const units={panel:{create:()=>({body,header:{actionHost:{}}})},layout:{create:empty},action:{create:empty}};
 const ctx={workspace:{},status:{set:s=>status.push(s)},
  ui:{parts:{createGroupedList:()=>grouped,part:n=>n,attachBandSelect:empty},contextMenus:{open:menu=>{items=menu.items;}}},
  data:{artifacts:{get:id=>tables.find(t=>t.id===id),artifactRevision:()=>1}},
  io:{names:io.names,csv:io.csv,saveCsv:async csv=>{saved.push(csv);return true;}}};
 const app={units,actionPresentation:(action,preset)=>{assert.equal(preset,'shrink');return action;},model:modules.get('model'),historyChoices:new Map(),historyFilters:new Map()};
 const entries=tables.map(t=>({ref:{artifactId:t.id},run:{},meta:t}));
 const late={tr:(zh,en)=>en,scopeId:()=> 'page',state:()=>({}),sources:()=>[],selectedIds:()=>ids,
  scopedSource:i=>({artifactId:ids[i],name:'fixture'}),historyRuns:()=>[{name:'PMU',runs:[{name:'Test',cycles:1,entries}]}]};
 modules.get('historyPanel').attach({ctx,app,late,ws:{historyHost:{replaceChildren:empty},frameLayout:1,frameKinds:['iv']}});
 app.renderHistory({});
 openMenu({target:{closest:()=>({getAttribute:()=>ids.join('\n')})},preventDefault:empty,stopPropagation:empty});
 return {saved,status,plot:i=>app.exportOriginalCsv(i),history:mode=>items.find(item=>item.id==='history-export-'+mode).onInvoke()};
}
test('PMU evidence survives a DKDS store roundtrip and both full exports, not compact Outputs',async()=>{
 const table=stored(),before=JSON.stringify(table),job=exportsFor([table]);
 await job.history('data');await job.history('raw');await job.plot(0);
 assert.equal(job.saved.length,3,job.status.join(';'));
 const [compact,history,plot]=job.saved;
 assert.equal(compact.split('\n')[0],'Record,Ig(A)');assert.ok(!compact.includes('KXCI Raw'));
 for(const csv of [history,plot]){
  const [header,...lines]=csv.split('\n');
  assert.match(header,/Pulse Channel,Auto Load\(Ohm\),Pulse Status Raw,KXCI Raw$/);
  assert.equal(lines.length,2);
  assert.ok(header.includes('Time(s)'),header);
  assert.ok(lines[0].includes('1.000000042e-9'),lines[0]);
  for(const [i,line] of lines.entries())assert.ok(line.endsWith('PMU1-2,1000,'+(i?'0':'007')+',"'+raw[i]+'"'),line);
 }
 assert.equal(JSON.stringify(table),before,'export must not augment the actual DataTable');
});
test('mixed full export pads missing evidence and never duplicates existing raw fields',async()=>{
 const first=stored(),second={...first,id:'second',columns:first.columns.slice(),metadata:{dktsInstrumentSample:[3,5]}};
 first.columns.push({key:'pulseStatusRaw',name:'Pulse Status Raw',values:['007','0']});
 // Also read a sidecar materialized by an older host, without duplicating a visible field.
 first.metadata.dktsPmuRaw={...JSON.parse(first.metadata.dktsPmuRaw),pulseRunSequence:[2,4]};
 const job=exportsFor([first,second]);await job.history('raw');
 const [header,...lines]=job.saved[0].split('\n');
 assert.equal(header.split(',').filter(x=>x==='Pulse Status Raw').length,1);
 assert.match(header,/Pulse Channel,Task Index,Auto Load\(Ohm\),KXCI Raw,Instrument Sample$/);
 assert.equal(lines.length,4);
 assert.ok(lines[0].includes('PMU1-2,2,1000,"'+raw[0]+'",'));
 assert.ok(lines[1].includes('PMU1-2,4,1000,"'+raw[1]+'",'));
 assert.ok(lines[2].startsWith('2,')&&lines[2].endsWith(','.repeat(header.split(',').length-3)+'3'));
 assert.ok(lines[3].endsWith(','.repeat(header.split(',').length-3)+'5'));
});
test('damaged evidence fails closed for full CSV only, before saving any partial file',async()=>{
 for(const corrupt of [raw=>raw.pulseStatusRaw.pop(),raw=>{raw.version=99;},raw=>{raw.rawKxciResponse=null;}]){
  const table=stored(),evidence=JSON.parse(table.metadata.dktsPmuRaw);corrupt(evidence);
  table.metadata.dktsPmuRaw=JSON.stringify(evidence);const job=exportsFor([table]);
  await job.history('raw');assert.match(job.status.at(-1),/Raw evidence does not match/);
  await assert.rejects(job.plot(0),/Raw evidence does not match/);assert.equal(job.saved.length,0);
  await job.history('data');assert.equal(job.saved.length,1);
 }
 const broken=stored();broken.metadata.dktsPmuRaw='{';
 await assert.rejects(exportsFor([broken]).plot(0),/Raw evidence does not match/);
});

test('SMU Outputs do not round or discard hidden raw evidence, including across 256-row boundaries',async()=>{
 const artifacts=model.createStore(),ctx={data:{model,artifacts}},measurement=modules.get('measurementData');
 const rows=Array.from({length:258},(_,i)=>({
  sequence:i+1,timeS:i===256?0.25:i/100,source:'4200A-KXCI-TI',measurementCompleteness:'complete',
  rawKxciResponse:i===255?'C+1.2345678901234567E-09':'N+1.2345678901234567E-09',drainCurrentA:1.2345678901234567e-9,
  measurementStatus:i===255?'C':i===256?'?':'N',measurementStatusByRole:{drain:i===255?'C':i===256?'?':'N'},
  plannedDrainVoltageV:0.125,drainVoltageV:0.12500000125}));
 const opts={runId:'smu',serial:'fixture',runState:'completed',rows,scope:{pageId:'page',routineId:'routine',
  savedColumns:['drainCurrentA'],markCompliance:false}};
 for(const flag of [{synthetic:true},{rawInstrumentResponse:false}]){
  assert.throws(()=>measurement.publishRun(ctx,{...opts,rows:[{...rows[0],...flag}]}),/synthetic/);
 }
 measurement.publishRun(ctx,opts);
 const table=model.restoreStore(JSON.parse(JSON.stringify(model.serializeStore(artifacts)))).list()[0];
 const quality=table.metadata.dktsQuality;
 assert.equal(quality.received,258);assert.equal(quality.compliancePoints,1);assert.equal(quality.unknownPoints,1);
 assert.equal(quality.clockBacksteps,1);assert.equal(quality.receivedRowsComplete,true);
 const range=measurement.originalRange(table,255,2),values=key=>Array.from(range.find(x=>x.key===key).values);
 assert.deepEqual(values('drainStatus'),['C','unknown']);assert.deepEqual(values('measurementStatus'),['C','?']);
 assert.deepEqual(values('rawKxciResponse'),rows.slice(255,257).map(r=>r.rawKxciResponse));
 assert.deepEqual(values('timeS'),[2.55,0.25]);
 const task=exportsFor([table]);await task.history('data');await task.history('raw');await task.plot(0);
 assert.equal(task.saved.length,3);assert.ok(!task.saved[0].includes('KXCI Raw'));
 for(const csv of task.saved.slice(1)){
  const lines=csv.split('\n');assert.equal(lines.length,259);
  assert.ok(lines[256].includes(String(rows[0].drainCurrentA)));
  assert.ok(lines[256].includes('C+1.2345678901234567E-09'));assert.ok(lines[256].includes('0.12500000125'));
 }
 table.metadata.dktsOmittedColumns.blocks[1]='[]';
 assert.equal(measurement.originalRange(table,0,1)[0].values.length,1,'bounded reads do not eagerly unpack later blocks');
 assert.throws(()=>measurement.originalRange(table,255,2),/Raw evidence/);
 const damaged=exportsFor([table]);await assert.rejects(damaged.plot(0),/Raw evidence/);assert.equal(damaged.saved.length,0);
});

test('PMU large compact records retain bounded numeric, time and literal response access',()=>{
 const artifacts=model.createStore(),ctx={data:{model,artifacts}},measurement=modules.get('measurementData');
 const rows=Array.from({length:260},(_,i)=>({sequence:i+1,timeS:i*1e-6,source:'4200A-KXCI-PMU',measurementCompleteness:'complete',
  rawKxciResponse:'0.125,1.0000000004e-9,'+i+',007',pulseStatusRaw:'007',pulseMode:'waveform',pulseResource:'PMU1-2',
  pulseVoltageV:0.125,pulseCurrentA:1.0000000004e-9,pulseAutoLoadOhms:1000}));
 measurement.publishRun(ctx,{runId:'pulse',serial:'fixture',runState:'stopped',rows,
  scope:{pageId:'page',routineId:'routine',pageKind:'pulse',savedColumns:['pulseCurrentA']}});
 const meta=artifacts.listMetadata({kind:'data.table'})[0];
 assert.equal(meta.metadata.dktsPmuRaw,undefined);assert.equal(meta.metadata.dktsQuality.receivedRowsComplete,false);
 const range=measurement.originalRange(meta,255,4,(col,start,limit)=>artifacts.readColumnRange(meta.id,col.id,{start,limit}).values);
 for(const key of ['timeS','pulseVoltageV','pulseStatusRaw','pulseAutoLoadOhms','rawKxciResponse']){
  assert.deepEqual(Array.from(range.find(c=>c.key===key).values),rows.slice(255,259).map(row=>row[key]));
 }
});

test('dual-window spot preserves independent high/low original words, times, precision and missing values in real store + both CSV paths',async()=>{
 const k=require('../integrations/dkds-native/kxci-measurement.js'),measurement=modules.get('measurementData');
 const p={fields:'VH,IH,TH,SH,VL,IL,TL,SL',resource:'PMU1-2',role:'gate',waveform:false};
 for(const count of [2,258])for(const visible of [false,true]){
  const artifacts=model.createStore(),ctx={data:{model,artifacts}},rows=Array.from({length:count},(_,i)=>{
   const record='+.12345678901234567,+1.0000000000000003E-9,'+i+'e-6,00007,-1.0000000000000002,'+
    (i===count-1?'9.9E37':'-1.0000000000000003E-9')+','+(i+.25)+'e-6,0x0000000A';
   return k.parsePulseBlock(record,p,i)[0];});
  const savedColumns=visible?['pulseVoltageV','pulseCurrentA','timeS','pulseLowVoltageV','pulseLowCurrentA','pulseLowTimeS','pulseStatusRaw','pulseLowStatusRaw']:['pulseCurrentA'];
  measurement.publishRun(ctx,{runId:'dual-'+count+'-'+visible,serial:'simulated-readback',runState:'failed',rows,scope:{
   pageId:'page',routineId:'routine',pageKind:'pulse',savedColumns}});
  const table=model.restoreStore(JSON.parse(JSON.stringify(model.serializeStore(artifacts)))).list()[0];
  const off=count-2,range=measurement.originalRange(table,off,2);
  for(const key of ['pulseCurrentA','pulseVoltageV','timeS','pulseLowTimeS','pulseLowVoltageV','pulseLowCurrentA','pulseStatusRaw','pulseLowStatusRaw','rawKxciResponse']){
   const matches=range.filter(c=>c.key===key);assert.equal(matches.length,1,key);
   const values=Array.from(matches[0].values);for(const [j,v] of values.entries()){
    const wanted=rows[off+j][key];if(wanted===null)assert.ok(v===null||Number.isNaN(v),key+' never zero');
    else assert.equal(v,wanted,key+' '+j);
   }
  }
  const exp=exportsFor([table]);await exp.history('data');await exp.history('raw');await exp.plot(0);
  assert.equal(exp.saved.length,3,exp.status.join(';'));assert.equal(exp.saved[0].includes('Pulse Low Status Raw'),visible);
  for(const csv of exp.saved.slice(1)){const [header,...lines]=csv.split('\n');assert.equal(lines.length,count);
   for(const name of ['Pulse Low Status Raw','Pulse Status Raw','KXCI Raw'])assert.ok(header.includes(name),name);
   for(let i=0;i<lines.length;i++)assert.ok(lines[i].includes('"'+rows[i].rawKxciResponse+'"'),'raw record '+i);}
 }
});

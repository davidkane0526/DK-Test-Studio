'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const core=require('../tools/dkds-source.cjs'),bench=require('../integrations/dkds-native/bench-evidence.js');
const modules=new Map(),window={DKDSPluginModules:{define:(o,n,v)=>modules.set(n,v),require:(o,n)=>modules.get(n)}};
for(const file of [core.file('src/core/data/model.js'),core.file('src/core/host/io-runtime.js'),
 ...['measurement-data.js','panel-history.js'].map(f=>path.join(__dirname,'../integrations/dkds-native',f))])
 vm.runInNewContext(fs.readFileSync(file,'utf8'),{window,structuredClone,console});
const data=window.DKDSData,original=modules.get('measurementData'),reader={require:()=>original};
const example={sequence:1,timeS:0,source:'4200A-KXCI-PMU',measurementCompleteness:'complete',
 pulseMode:'spot',pulseResource:'PMU1-1',pulseVoltageV:.12345678901234567,pulseCurrentA:1.0000000000000003e-9,pulseStatusRaw:'0008',
 rawKxciResponse:'+.12345678901234567,+1.0000000000000003E-9,0,0008'};
function fixture({modern=true,count=515,second=false}={}){
 const artifacts=data.createStore(),result={data:{model:data,artifacts},modules:reader,io:{csv:window.DKDSIO.csv}};
 function raw(runId,benchRunId=runId){
  return original.publishRun(result,{runId,...(modern?{benchRunId}:{}),rows:Array.from({length:count},(_,i)=>({...example,sequence:i+1})),
   serial:'only-in-fixture',startedAt:'2026-12-18T00:00:00Z',runState:'completed',scope:{savedColumns:['pulseCurrentA']}}).artifactId;
 }
 const id=raw('legacy-maybe'),other=second?raw('other'):null;
 if(modern)bench.publish(result,{schema:bench.schema,runId:'legacy-maybe',run:{finishedAt:'2026-12-18T00:30:00Z',state:'completed'},
  diagnostics:bench.createRecorder().snapshot(),shutdown:{state:'commands-sent',physicalConfidence:'unknown'}},[id]);
 return {result,id,other};
}
test('history evidence action invokes the same local IO once; all 515 exact rows are read in bounded chunks and not mutated',async()=>{
 const {result,id}=fixture(),store=result.data.artifacts,saves=[],statuses=[],sizes=[],actions=[];
 // Use the real column reader; observe only the requested allocations.
 const read=store.readColumnRange;
 const ctx={...result,data:{...result.data,artifacts:{...store,readColumnRange:(id,k,range)=>{sizes.push(range.limit);return read(id,k,range);}}},
  status:{set:s=>statuses.push(s)},io:{...result.io,saveText:async p=>{saves.push(p);return true;}},
  workspace:{},ui:{parts:{part:n=>n,attachBandSelect:()=>{},createGroupedList:()=>({columns:()=>({}),column:()=>{},records:()=>({}),list:()=>({}),record:()=>{}})}}};
 const units={action:{create:(_,x)=>actions.push(x)},layout:{create:()=>({})},panel:{create:()=>({body:{},header:{actionHost:{}}})},note:{create:()=>{}}};
 const app={units,historyChoices:new Map(),historyFilters:new Map(),benchEvidence:bench,actionPresentation:x=>x};
 const entry={ref:{artifactId:id},run:{},meta:store.listMetadata({id})[0]};
 const late={tr:(zh,en)=>en,scopeId:()=>null,state:()=>({}),sources:()=>[],selectedIds:()=>[],
  historyRuns:()=>[{name:'fixture',runs:[{name:'fixture',entries:[entry]}]}]};
 modules.get('historyPanel').attach({ctx,app,late,ws:{historyHost:{replaceChildren:()=>{}},frameKinds:['iv'],frameLayout:1}});
 const revision=store.artifactRevision(id);
 app.renderHistory({});const action=actions.find(x=>x.id==='dkts-history-bench-evidence');assert.ok(action);assert.match(action.label,/latest/);
 await action.onInvoke();
 assert.equal(saves.length,1);assert.match(saves[0].defaultName,/_evidence\.json$/);
 const payload=JSON.parse(saves[0].content);
 assert.equal(payload.coverage.rowsExported,515);assert.equal(payload.tables[0].rawCsv.split('\n').length,516);
 assert.ok(payload.tables[0].rawCsv.split('\n').at(-1).endsWith('"'+example.rawKxciResponse+'"'));
 assert.match(statuses.at(-1),/515 raw rows/);assert.equal(store.artifactRevision(id),revision);
 assert.ok(sizes.includes(256)&&sizes.includes(3)&&sizes.every(n=>n<=256));
});
test('legacy original table still exports its rows with missing diagnostics, no mixing runs or silently skipping deleted files',()=>{
 const {result,id,other}=fixture({modern:false,second:true,count:2}),store=result.data.artifacts;
 assert.equal(bench.runForSelection(store,[id,other]),null);
 assert.throws(()=>bench.bundle(result,'legacy-maybe',{selected:[other]}),/do not belong/);
 const payload=bench.bundle(result,'legacy-maybe',{selected:[id]});
 assert.equal(payload.legacyEvidence,true);assert.equal(payload.coverage.diagnosticStatus,'legacy-or-unavailable');
 assert.equal(payload.diagnostics,null);assert.equal(payload.tables[0].rowCount,2);
 assert.equal(payload.shutdown.physicalConfidence,'unknown');
 const {result:current,id:removed}=fixture({count:2});current.data.artifacts.remove(removed);
 const gone=bench.bundle(current,'legacy-maybe');
 assert.deepEqual(gone.coverage.missingArtifacts,[removed]);assert.equal(gone.coverage.rowsExported,0);assert.equal(gone.coverage.captureStatus,'unknown');
});
test('diagnostic budgets admit critical beginnings and the last failure without presenting omitted bytes as full captures',()=>{
 const rec=bench.createRecorder({eventBudget:1,rawBudget:1,priorityBudget:128});
 for(let sequence=1;sequence<=141;sequence++){
  const command=sequence===141?':PMU:DATA:GET 1,0,1,V,I,T,S':'SP';
  rec.observe({sequence,command,sentAt:'2026-12-18T00:00:00Z',durationMs:1,wire:'//4AAA==',transport:'frame',byteCount:4});
  if(sequence===141)rec.rejectedReply(command,'pmu-data-parse',Error('bad frame'));
 }
 rec.stopRequested();rec.transition('unconfirmed');
 const out=rec.snapshot();
 assert.equal(out.observedExchanges,141);assert.equal(out.omittedExchanges,12);assert.equal(out.omittedBodies,128);
 assert.equal(out.complete,false);assert.equal(out.rejectedExchanges,1);assert.equal(out.stopRequests.length,1);
 assert.equal(out.entries.at(-1).responseBase64,'//4AAA==');assert.match(out.entries.at(-1).rejection.message,/bad frame/);
});

test('oversize detection is incremental, tells the user about full raw CSV, and never calls native save',async()=>{
 const {result,id}=fixture({count:2500}),real=result.data.artifacts,reads=[];
 const ctx={...result,data:{...result.data,artifacts:{...real,readColumnRange:(id,key,range)=>{
  reads.push(range.start);return real.readColumnRange(id,key,range);
 }}},io:{...result.io,saveText:()=>{assert.fail('Oversize must not invoke native save');}}};
 await assert.rejects(bench.save(ctx,'legacy-maybe',{selected:[id],maxBytes:4500}),/export full raw CSV separately/);
 assert.ok(reads.length>0);assert.equal(Math.max(...reads),0,'does not collect later CSV chunks or allocate a whole export');
 assert.equal(real.listMetadata({id})[0].rowCount,2500,'refusal does not touch original data');
});

test('native save cancellation returns no successful export receipt',async()=>{
 const {result,id}=fixture({count:1}),io={...result.io,saveText:()=>null};
 const info=await bench.save({...result,io},'legacy-maybe',{selected:[id]});
 assert.equal(info,null);
});

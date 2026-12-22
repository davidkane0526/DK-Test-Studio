'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
const core=require('../tools/dkds-source.cjs'),file=path.join(__dirname,'../integrations/dkds-native/measurement-data.js');
const dataWindow={};vm.runInNewContext(fs.readFileSync(core.file('src/core/data/model.js'),'utf8'),{window:dataWindow,queueMicrotask});
const data=dataWindow.DKDSData;
const groups={
 measured:'drainVoltageV drainCurrentA gateVoltageV gateCurrentA sourceVoltageV sourceCurrentA bodyVoltageV bodyCurrentA pulseVoltageV pulseCurrentA pulseLowVoltageV pulseLowCurrentA xVoltageV pVoltageV xCurrentA pCurrentA',
 timing:'timeS corunPmuTimeS corunHostBeginS corunHostEndS pulseLowTimeS retentionOffsetS',
 index:'sequence timeSegment routineSequence routineCycle stageIndex eventIndex cycle xRepeat pRepeat xSegment pSegment point pPoint instrumentSample corunSlot corunRunSequence interleavePoint pulseChannelSequence pulseRunSequence retentionRead',
 derived:'pundChargeC enduranceCycle peFieldKVcm pePolarizationUCcm2 peWriteV peReadConductanceS retentionMeanA retentionMeanV retentionMeanCount retentionMeanResistanceOhm retentionResistanceOhm'
};
const declared=Object.entries(groups).flatMap(([kind,keys])=>keys.split(' ').map(key=>[key,kind]));
const rejected=['rawKxciResponse','corunStatusRaw','plannedDrainVoltageV','sampleFlux','privateKey','serial','measurementStatus','complianceFlag','pulseStatusRaw'];
function publish(source,rows,extraScope={}){
 const modules=new Map(),window={DKDSPluginModules:{define:(_id,name,value)=>modules.set(name,value)}};
 vm.runInNewContext(source,{window,Date,Math,Array,Object,Number,Map,Set,RegExp,JSON,console});
 const api=modules.get('measurementData'),store=data.createStore();let table;
 const ctx={data:{model:data,artifacts:{publish(t){table=t;return store.publish(t,{},'dkts-kxci-publish')}}}};
 api.publishRaw(ctx,{runId:'fixture-public-science',serial:'LOCAL-SERIAL',scope:{...extraScope,settings:{token:'LOCAL-TOKEN',...extraScope.settings}},runState:'completed',rows});
 return {table,raw:JSON.stringify(api.originalRange(table))};
}
const kind=(table,key)=>table.columns.find(c=>c.key===key)?.metadata?.scientificOutput?.kind;
function rowsForAll(){
 const values=Object.fromEntries(declared.map(([key],i)=>[key,(i+1)/100]));
 return [
  {...values,source:'4200A-KXCI-TI',sequence:1,timeS:0,gateVoltageV:-.25,drainCurrentA:-2e-7,pundChargeC:-1e-12,rawKxciResponse:'LOCAL-RAW-NEG',corunStatusRaw:123,plannedDrainVoltageV:123,sampleFlux:123,privateKey:123,measurementCompleteness:'complete'},
  {...values,source:'4200A-KXCI-TI',sequence:2,timeS:.25,gateVoltageV:.25,drainCurrentA:3e-7,pundChargeC:1e-12,rawKxciResponse:'LOCAL-RAW-POS',corunStatusRaw:456,plannedDrainVoltageV:456,sampleFlux:456,privateKey:456,measurementCompleteness:'complete'}
 ];
}
function pulseRetentionRows(){
 const base=rowsForAll();
 return base.map((row,i)=>({...row,source:'4200A-KXCI-PMU',pulseResource:'PMU1-1',pulseMode:'waveform',pulseProgram:'fixture-waveform',pulseStatusRaw:0,pulseLowStatusRaw:0,pulseVoltageV:i?0.5:-0.5,pulseCurrentA:i?1e-6:-1e-6,pulseLowVoltageV:0,pulseLowCurrentA:i?0:null,pulseLowTimeS:i*.1,retentionRead:1,retentionOffsetS:i*.1,measurementStatus:'N'}));
}
const retentionScope={pageKind:'retention',settings:{timing:{resultMode:'mean',averageStartS:0,averageEndS:1}}};
const digest=raw=>crypto.createHash('sha256').update(raw).digest('hex');

test('only explicitly published numerical scientific field kinds are marked, with signed values retained',()=>{
 const {table}=publish(fs.readFileSync(file,'utf8'),rowsForAll());
 const cols=new Map(table.columns.map(c=>[c.key,c]));
 const observed=new Map(table.columns.filter(c=>c.metadata?.scientificOutput).map(c=>[c.key,c.metadata.scientificOutput.kind]));
 for(const [key,wanted] of declared)if(cols.has(key))assert.equal(kind(table,key),wanted,key);
 for(const [key,wanted] of observed){assert.equal(new Map(declared).get(key),wanted,key);assert.equal(cols.get(key).dtype,'float64');assert.equal(cols.get(key).metadata.scientificOutput.visibility,'public');}
 for(const [key,wanted] of [['gateVoltageV','measured'],['drainCurrentA','measured'],['timeS','timing'],['sequence','index'],['pundChargeC','derived']])assert.equal(kind(table,key),wanted,key);
 for(const key of rejected)assert.equal(kind(table,key),undefined,key);
 // Real generated field set must cover all four classes, and the field set
 // intentionally varies by test-specific constraints rather than adding fake columns.
 assert.deepEqual(new Set(observed.values()),new Set(['measured','timing','index','derived']));
 assert.deepEqual(Array.from(cols.get('gateVoltageV').data??cols.get('gateVoltageV').values),[-.25,.25]);
 assert.deepEqual(Array.from(cols.get('drainCurrentA').data??cols.get('drainCurrentA').values),[-2e-7,3e-7]);
});

test('actual PMU/retention table includes the full declared measurement registry; null stays null in raw evidence',()=>{
 const source=fs.readFileSync(file,'utf8');
 const ti=publish(source,rowsForAll()), retention=publish(source,pulseRetentionRows(),retentionScope);
 const tables=[ti.table,retention.table],expected=new Map(declared),observed=new Map();
 for(const t of tables)for(const col of t.columns){
   const m=col.metadata?.scientificOutput;
   if(m){assert.equal(m.kind,expected.get(col.key),col.key);assert.equal(m.visibility,'public');observed.set(col.key,m.kind);}
 }
 // Every declared key now appears in at least one actual publisher output.
 assert.deepEqual(Array.from(observed.keys()).sort(),Array.from(expected.keys()).sort());
 const r=JSON.parse(retention.raw);
 assert.deepEqual(r.find(c=>c.key==='pulseLowCurrentA')?.values,[null,0]);
});
test('raw export of the two fixed instrument-response fixtures matches the 0.8.256 golden digests',()=>{
 const source=fs.readFileSync(file,'utf8');
 assert.equal(digest(publish(source,rowsForAll()).raw),'be549f185bb4376b102db5fcde18636b73173b1c911c6499c37174a956dfa0e2');
 assert.equal(digest(publish(source,pulseRetentionRows(),retentionScope).raw),'9629a8faeb6406f8b1be2eab079ff2646502b855655abf57547d2b54ca155188');
});

if(process.env.DKTS_PUBLIC_METADATA_BASELINE){
 test('old and new native publishers export byte-identical original measurement data',()=>{
  const rows=rowsForAll(),before=publish(fs.readFileSync(process.env.DKTS_PUBLIC_METADATA_BASELINE,'utf8'),rows),after=publish(fs.readFileSync(file,'utf8'),rows);
  assert.equal(after.raw,before.raw);
  assert.deepEqual(Array.from(after.table.columns,c=>c.key),Array.from(before.table.columns,c=>c.key));
 });
}

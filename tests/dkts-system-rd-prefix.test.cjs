'use strict';
// R-20261214-003. Synthetic exchanges only. Use the real System Mode compiler, runner,
// publisher, DKDS store/project codec and plot reader, including replay after a restart.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dkds=require('../tools/dkds-source.cjs'),dir=path.join(__dirname,'../integrations/dkds-native/');
const kxci=require(dir+'kxci-measurement.js'),recovery=require(dir+'workspace-recovery.js').attach({});
const format=require(dkds.file('src/core/project/format.js'));
const modules=new Map([['dkts-kxci-measurement',kxci]]);
const window={DKDSPluginModules:{define:(o,k,v)=>modules.set(k,v),require:(o,k)=>modules.get(k)}};
const context=vm.createContext({window,console,structuredClone});
for(const f of [dkds.file('src/core/data/model.js'),dir+'model.js',dir+'measurement-data.js'])
 vm.runInContext(fs.readFileSync(f,'utf8'),context,{filename:f});
const model=window.DKDSData,publisher=modules.get('measurementData');
const fresh=()=>({data:{model,artifacts:model.createStore()}});
const cases=[
 ['Id','I1','drainCurrentA','it',['N0','N4E-9'],[0,4e-9]],
 ['Ig','I2','gateCurrentA','it',['N3E-9','N4E-9'],[3e-9,4e-9]],
 ['Vg','V2','gateVoltageV','vt',['N0.5','N0.6'],[0.5,0.6]]
];
async function run([signal,channel,key,axis,readings],mode){
 const setting={rangeMode:'auto',complianceA:.001};
 const plan={loops:2,xSweep:{terminal:'drain',repeats:1,delayMs:0,segments:[
   {startV:0,stopV:.2,stepV:.1,points:3,rangeA:'auto',delayMs:0}]},
  fixedVoltages:{drain:.1,gate:.5},portSettings:{drain:setting,gate:setting}};
 const program=kxci.compileSystemPlan({plan,channels:{drain:1,gate:2},active:['drain','gate']},
  {requestedOutputs:[signal]},{slots:[1,2].map(channel=>({family:'SMU',channel}))});
 assert.deepEqual(program.signals.map(s=>s.name),[channel]);
 let active=false,stop=false,lost=false,ready=false,cycle=0;
 const rows=[],commands=[];
 const result=await kxci.executeSystemTask(program,{cancelled:()=>stop,onBatch:r=>rows.push(...r),onPreview(){},wait:async()=>{},
  async command(cmd){
   commands.push(cmd);
   if(lost)throw Error('fixture disconnected');
   if(cmd==='ME1'){active=true;ready=false;cycle++;}
   if(cmd==='ME4')active=false;
   if(cmd==='SP'){if(active&&ready){active=false;return '1';}return active?'16':'0';}
   if(cmd==="RD 'CH1T',1")return '0.1';
   if(cmd==="RD 'CH1T',2")return '0.2';
   if(cmd==="RD '"+channel+"',1")return readings[0];
   if(cmd==="RD '"+channel+"',2")return readings[1];
   if(cmd==="RD 'CH1T',3"){
    if(mode==='success'||mode==='later'&&cycle===1){ready=true;return 'UNAVAILABLE';}
    if(mode==='cancel'){stop=true;return '0.3';}
    if(mode==='invalid')return 'not a timestamp';
    lost=mode==='disconnect';throw Error('fixture '+mode);
   }
   if(cmd==="DO 'CH1T'")return '0.01,0.02,0.03';
   if(cmd==="DO '"+channel+"'")return 'N1E-8,N2E-8,N3E-8';
   if(cmd===':ERROR:LAST:GET')return 'No error (0)';
   if(cmd===':ERROR:LAST:CLEAR'||program.setup.includes(cmd)||program.cleanup.includes(cmd)||cmd==='ME1')return 'ACK';
   throw Error('Unexpected synthetic request '+cmd);
  }
 });
 const scope={pageKind:'time',pageId:'t',routineId:'r',timeSignals:[signal],savedColumns:['timeS',key],
  settings:{terminals:[{logical:'D',resource:'SMU1'},{logical:'G',resource:'SMU2'}]}};
 const opts={serial:'synthetic',runId:signal+'-'+mode,startedAt:'2026-12-14T00:00:00Z',scope,rows,runState:result.state};
 return {opts,result,triggers:commands.filter(s=>s==='ME1').length};
}
function reopened(ctx){
 const bytes=Buffer.from(format.serializeProject({format:format.FORMAT,schemaVersion:format.SCHEMA_VERSION,
   dataModel:model.serializeStore(ctx.data.artifacts),host:{},plugins:{}}));
 return model.restoreStore(format.parseProjectBytes(bytes).project.dataModel);
}
for(const spec of cases)for(const mode of ['cancel','timeout','disconnect']){
 const [signal,channel,key,axis,readings,values]=spec;
 test('System Mode: interrupted '+signal+' ('+mode+') survives archive, recovery and plot',async()=>{
  const {opts,result,triggers}=await run(spec,mode);
  assert.equal(triggers,1);
  assert.equal(result.state,mode==='cancel'?'stopped':'failed',result.error);
  assert.equal(result.shutdown,mode==='disconnect'?'unconfirmed':'commands-sent');
  assert.deepEqual(opts.rows.map(r=>r.rawKxciResponse),readings);
  assert.ok(opts.rows.every(r=>r.measurementCompleteness==='partial'&&r.source==='4200A-KXCI-RD'));
  const live=fresh(),retry=fresh();
  assert.equal(publisher.publishRun(live,opts).rows,2);
  const recovered=recovery.recoveredResult(JSON.parse(JSON.stringify({...opts,final:{state:result.state}})));
  assert.equal(recovery.restoreTables(retry,publisher,recovered,{write:true}).inserted,1);
  assert.equal(recovery.restoreTables(retry,publisher,recovered,{write:true}).inserted,0);
  for(const ctx of [live,retry]){
   const store=reopened(ctx),[table]=store.list(),run=table.metadata.dktsRun;
   assert.equal(table.rowCount,2);assert.equal(run.runState,result.state);
   assert.deepEqual({...run.rdPrefix},{source:'4200A-KXCI-RD',measurementCompleteness:'partial',firstRow:1,rows:2,signal:channel});
   assert.deepEqual(Array.from(table.columns,c=>c.key),['timeS',key]);
   const refs=[{artifactId:table.id,timeSignals:table.metadata.dktsScope.timeSignals}];
   const [curve]=modules.get('model').curvesFromArtifacts(refs,store,{axis});
   assert.deepEqual(Array.from(curve.points,p=>[p.x,p.y]),[[.1,values[0]],[.2,values[1]]]);
  }
 });
}
test('final DO remains authoritative after RD; each completed loop contributes just its final points',async()=>{
 const {opts,result,triggers}=await run(cases[1],'success');
 assert.equal(result.state,'completed',result.error);assert.equal(triggers,2);
 assert.equal(opts.rows.length,6);assert.ok(opts.rows.every(row=>row.source==='4200A-KXCI-DO'));
 const live=fresh();publisher.publishRun(live,opts);
 const [table]=reopened(live).list();
 assert.equal(table.metadata.dktsRun.rdPrefix,undefined);
 assert.deepEqual(Array.from(table.columns.find(c=>c.key==='gateCurrentA').values),[1e-8,2e-8,3e-8,1e-8,2e-8,3e-8]);
});
test('interruption during a later cycle marks just its RD prefix after earlier DO rows',async()=>{
 const {opts,result,triggers}=await run(cases[1],'later');
 assert.equal(result.state,'failed');assert.equal(triggers,2);
 assert.deepEqual(opts.rows.map(r=>r.source.slice(-2)),['DO','DO','DO','RD','RD']);
 const live=fresh();publisher.publishRun(live,opts);
 const [table]=reopened(live).list();
 assert.equal(table.rowCount,5);assert.equal(table.metadata.dktsRun.rdPrefix.firstRow,4);
 assert.equal(table.metadata.dktsRun.rdPrefix.rows,2);
 assert.deepEqual(Array.from(table.columns.find(c=>c.key==='gateCurrentA').values),[1e-8,2e-8,3e-8,3e-9,4e-9]);
});
test('bad RD response never becomes a measured point; forged, missing or relabelled data remain rejected',async()=>{
 const {opts,result,triggers}=await run(cases[1],'invalid');
 assert.equal(result.state,'failed');assert.equal(triggers,1);assert.equal(opts.rows.length,2);
 const ctx=fresh(),[row]=opts.rows;
 assert.throws(()=>publisher.publishRun(ctx,{...opts,runState:'completed'}));
 for(const savedColumns of [undefined,[],['timeS'],['timeS','drainCurrentA'],['timeS','gateCurrentA','gateVoltageV']])
  assert.throws(()=>publisher.publishRun(ctx,{...opts,scope:{...opts.scope,savedColumns}}));
 assert.throws(()=>publisher.publishRun(ctx,{...opts,scope:{...opts.scope,settings:null}}));
 for(const corrupt of [{measurementCompleteness:'complete'},{rawKxciResponse:''},{gateCurrentA:null},{gateCurrentA:0},
    {measurementOrder:['I1']},{measurementOrder:[]},{rawKxciResponses:{timestamp:'0.1'}},
    {measurementOrder:['I1'],rawKxciResponses:{timestamp:'0.1',I1:'N3E-9'}},{measurementStatusByRole:{gate:'C'}},
    {timeS:0},{timeS:.5},{measurementStatus:'C'},{sequence:2},{rawKxciResponse:'N0',rawKxciResponses:{timestamp:'0.1',I2:'N0'}}])
  assert.throws(()=>publisher.publishRun(ctx,{...opts,rows:[{...row,...corrupt}]}));
 assert.equal(ctx.data.artifacts.size(),0);
});
test('existing two-signal DO publication is independent of the single-RD path',async()=>{
 const {opts}=await run(cases[0],'success');
 const scope={...opts.scope,savedColumns:['timeS','drainCurrentA','gateVoltageV'],timeSignals:['Id','Vg']};
 const rows=kxci.systemRows({count:2,timestamp:'CH1T',channels:{drain:1,gate:2},xRole:'drain',xValues:[0,.1],
  signals:[{role:'drain',quantity:'I',name:'I1'},{role:'gate',quantity:'V',name:'V2'}]},{
  CH1T:kxci.parseSystemValues('0,0.15'),I1:kxci.parseSystemValues('N0,C1E-9'),V2:kxci.parseSystemValues('N0,N0.1')},1,0);
 const live=fresh();publisher.publishRun(live,{...opts,scope,rows});
 const [table]=reopened(live).list();
 assert.equal(table.metadata.dktsRun.rdPrefix,undefined);assert.equal(table.metadata.dktsRun.runState,'completed');
 assert.deepEqual(Array.from(table.columns,c=>[c.key,...c.values]),
  [['timeS',0,.15],['drainCurrentA',0,1e-9],['gateVoltageV',0,.1]]);
});

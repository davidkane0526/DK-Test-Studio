'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'../integrations/dkds-native'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const manifest=JSON.parse(read('plugin.json')),source=read('plugin.js');
const id='com.dkts.keithley-4200',capability='dkts.paired-test-context';
const allowKinds=['iv','dc','transfer','output','dualgate','dualgate-sync','pund','endurance','pe-loop','prog-erase','retention','arb','pmu-smu-corun','pmu-smu-hybrid','pmu-smu-interleave','time','smu-list-pulse','pulse','cv','stress','bti','hci','pmu-smu-timeline'];
function setup(){
 const modules=new Map(),window={DKDSPluginModules:{define:(owner,name,value)=>{assert.equal(owner,id);modules.set(name,value);},require:(owner,name)=>modules.get(name)}};
 for(const file of ['hardware-capabilities.js','measurement-plan.js','model.js','paired-test-context.js'])vm.runInNewContext(read(file),{window},{filename:file});
 const model=modules.get('model');
 let value={connection:{phase:'connected',sessionId:'private-session',identity:{serial:'private-serial'},route:{host:'10.0.0.99',port:1225}},run:{runId:'different-internal-runner-id',state:'running',totalRows:7,totalPoints:11,rows:[{private:'sample'}],error:'private-error'},runId:'outer-application-run',activeProjectRun:true,runInfo:{kind:'test',name:'private-test',pageId:'secret-page',routineId:'secret-routine'},shutdownUnknown:false,execution:{authorization:'private-grant'}};
 let page={kind:'dc',template:'dualgate-sync',name:'private-title',id:'private-id'},staged=false,reads=0,activeReads=0,registration=null;
 const ctx={capabilities:{register(key,spec){assert.equal(registration,null);registration={key,spec};}},modules:{require:name=>modules.get(name)},runtime:{get hotUpdateStaged(){return typeof staged==='function'?staged():staged;}}};
 const measurementRuntime={status(opts){assert.equal(opts.summary,true);reads++;return typeof value==='function'?value():value;}};
 const active=()=>{activeReads++;return typeof page==='function'?page():page;};
 // Execute the exact production registration, not a duplicate test capability.
 const start=source.indexOf("  ctx.capabilities?.register?.('"+capability+"',"),
       end=source.indexOf('\n  // R-20261211-019:',start);
 assert.ok(start>=0&&end>start);
 vm.runInNewContext(source.slice(start,end),{ctx,manifest,measurementRuntime,active,model});
 const snapshot=()=>JSON.parse(JSON.stringify(registration.spec.methods.snapshot()));
 return {modules,model,registration,snapshot,reads:()=>reads,activeReads:()=>activeReads,setValue:v=>value=v,value:()=>value,setPage:p=>page=p,setStaged:s=>staged=s};
}
test('actual registration is local-only, single snapshot, exact manifest and fields',()=>{
 const f=setup(),embedded=JSON.parse(source.match(/const manifest=(\{.*\});\n/)[1]);
 assert.deepEqual(embedded,manifest);
 assert.equal(manifest.scripts.filter(name=>name==='paired-test-context.js').length,1);
 assert.ok(manifest.scripts.indexOf('paired-test-context.js')<manifest.scripts.indexOf('plugin.js'));
 assert.equal(f.registration.key,capability);assert.equal(f.registration.spec.version,manifest.version);assert.equal(f.registration.spec.remote,false);
 assert.deepEqual(Object.keys(f.registration.spec.methods),['snapshot']);
 assert.equal(f.reads(),0);assert.equal(f.activeReads(),0);
 const actual=f.registration.spec.methods.snapshot();
 assert(Object.isFrozen(actual));assert(Object.isFrozen(actual.activeRun));
 assert.deepEqual(JSON.parse(JSON.stringify(actual)),{schema:1,connection:'connected',selectedTestKind:'dualgate-sync',activeRun:{kind:'test',state:'running',rows:7,points:11},shutdownUnknown:false});
 assert.equal(f.reads(),1);assert.equal(f.activeReads(),1);
 assert.doesNotMatch(JSON.stringify(actual),/private|sample|10\.0\.0\.99|1225|secret|outer-application-run|internal-runner-id|authorization/i);
});
test('selected kind comes from actual model catalog, not user-defined name, ids or template guessing',()=>{
 const f=setup(),model=f.model;
 for(const kind of allowKinds.filter(kind=>kind!=='pmu-smu-timeline')){
  const saved=model.add(model.initial(),kind),page=saved.pages.find(row=>row.id===saved.activeId);
  assert.equal(model.catalogTemplateOf(page),kind,kind);
  f.setPage({...page,name:'private-custom-name',id:'my-id'});
  assert.equal(f.snapshot().selectedTestKind,kind,kind);
 }
 const A='pmu-smu-timeline';
 const page=s=>s.pages.find(row=>row.id===s.activeId);
 const wire=(s,ports)=>{for(const role of ['S','G','B','D'])s=model.edit(s,role,{resource:'None'});for(const [role,resource] of Object.entries({S:'GNDU',G:'None',B:'None',D:'None',...ports}))s=model.edit(s,role,{resource});return s;};
 for(const [ports,kind] of [[{G:'SMU1',B:'SMU2',D:'SMU3'},'smu-list-pulse'],[{G:'PMU1-1',B:'PMU1-2',D:'SMU3'},'pmu-smu-hybrid'],[{G:'PMU1-1',D:'PMU1-2'},A]]){
  const p=page(wire(model.add(model.initial(),A),ports));
  assert.equal(model.catalogTemplateOf(p),kind);
  f.setPage(p);assert.equal(f.snapshot().selectedTestKind,kind);
 }
 for(const p of [null,undefined,{kind:'private-unknown',template:'private-name',name:'dualgate'},{name:'PUND'}]){
  f.setPage(p);assert.equal(f.snapshot().selectedTestKind,null);
 }
});
test('four phases and all allowed current run states use strict finite counters; no raw samples',()=>{
 const f=setup();
 for(const connection of ['disconnected','connecting','connected','error']){
  f.value().connection.phase=connection;
  for(const shutdownUnknown of [true,false]){
   f.value().shutdownUnknown=shutdownUnknown;
   assert.equal(f.snapshot().connection,connection);assert.equal(f.snapshot().shutdownUnknown,shutdownUnknown);
  }
 }
 for(const kind of ['test','routine'])for(const state of ['running','stopping','completed','stopped','failed']){
  Object.assign(f.value().run,{state,totalRows:0,totalPoints:Number.MAX_SAFE_INTEGER});
  f.value().runInfo.kind=kind;
  assert.deepEqual(f.snapshot().activeRun,{kind,state,rows:0,points:Number.MAX_SAFE_INTEGER});
 }
 for(const points of [undefined,null,0]){f.value().run.totalPoints=points;assert.equal(f.snapshot().activeRun.points,points??null);}
});
test('foreign project, absent identity and idle never inspect other metadata, even malicious getters',()=>{
 const f=setup(),base=f.value();
 const hidden={...base,activeProjectRun:false};
 Object.defineProperties(hidden,{
  run:{get(){throw Error('foreign sample secret');}},
  runId:{get(){throw Error('foreign run identity');}},
  runInfo:{get(){throw Error('foreign user name');}}
 });
 f.setValue(hidden);assert.equal(f.snapshot().activeRun,null);
 f.setValue({...base,activeProjectRun:'true'});assert.equal(f.snapshot().activeRun,null);
 for(const runId of [null,undefined,'','  ',123]){
  const noId={...base,runId};Object.defineProperty(noId,'runInfo',{get(){throw Error('private');}});
  f.setValue(noId);assert.equal(f.snapshot().activeRun,null);
 }
 const idle={...base,run:{state:'idle'}};Object.defineProperty(idle,'runInfo',{get(){throw Error('private');}});
 f.setValue(idle);assert.equal(f.snapshot().activeRun,null);
});
test('malformed live state fails closed without echoing user-provided values or errors',()=>{
 const f=setup();
 const base=f.value();
 for(const phase of ['lost','private-serial',false,null,undefined]){
  f.setValue({...base,connection:{phase}});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);
 }
 for(const shutdownUnknown of [undefined,null,0,'false']){
  f.setValue({...base,shutdownUnknown});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);
 }
 for(const state of ['finished','secret',undefined,99,null]){
  f.setValue({...base,run:{...base.run,state}});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);
 }
 for(const kind of ['unknown','private-name',null,undefined]){
  f.setValue({...base,runInfo:{kind}});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);
 }
 for(const row of [undefined,null,NaN,Infinity,-1,0.5,'7',Number.MAX_SAFE_INTEGER+1]){
  f.setValue({...base,run:{...base.run,totalRows:row}});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);
 }
 for(const points of [NaN,Infinity,-1,0.5,'8',Number.MAX_SAFE_INTEGER+1]){
  f.setValue({...base,run:{...base.run,totalPoints:points}});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);
 }
 f.setValue(()=>{throw Error('secret IP 10.1.2.3');});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);
 f.setValue(base);f.setPage(()=>{throw Error('secret project name');});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);
});
test('staged update refuses before any snapshot reads, and rechecks before publishing',()=>{
 const f=setup();f.setStaged(true);
 assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);assert.equal(f.reads(),0);assert.equal(f.activeReads(),0);
 f.setStaged(()=>{throw Error('private staged error');});assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);assert.equal(f.reads(),0);
 let checks=0;f.setStaged(()=>++checks===2);assert.throws(()=>f.snapshot(),/^Error: Paired test context unavailable\.$/);assert.equal(f.reads(),1);assert.equal(f.activeReads(),1);
});

test('independent package source allowlist admits exactly the new read-only module before entry',()=>{
 const {validate,readSource}=require('../tools/native-plugin-source.cjs');
 const valid=readSource(path.join(__dirname,'..'));
 assert.equal(valid.files['paired-test-context.js'],read('paired-test-context.js'));
 const without=manifest.scripts.filter(name=>name!=='paired-test-context.js');
 assert.throws(()=>validate({...manifest,scripts:without}),/Missing or duplicate/);
 const before=without.slice();before.splice(before.indexOf('model.js'),0,'paired-test-context.js');
 assert.throws(()=>validate({...manifest,scripts:before}),/dependency order/);
});

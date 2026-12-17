'use strict';
// Production model, workflow registration and compiler; only the host clock,
// workspace save and separate analysis artifact store are local test doubles.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.join(__dirname,'../integrations/dkds-native'),copy=x=>JSON.parse(JSON.stringify(x));
const d='dc.terminals.D.segments.0.',g='dc.terminals.G.segments.0.';
const set=(path,value,unit='V')=>({path,value,unit});
function fixture(){
 const registry=new Map(),commands=new Map(),ticks=[],saved=[],effects=[],artifacts=[],clock={now:500};
 const window={DKDSPluginModules:{define:(id,key,v)=>registry.set(key,v),require:(id,key)=>registry.get(key)}};
 class Clock extends Date{static now(){return clock.now;}}
 for(const file of ['hardware-capabilities','measurement-plan','kxci-protocol','model','measurement-runtime','kxci-measurement','offline-routine','ai-workflow'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,file+'.js'),'utf8'),{window,Date:Clock},{filename:file});
 const model=registry.get('model'),project={id:'tab-A',history:{}},s={project,revision:1,state:model.validate(model.initial())};
 const forbidden=key=>()=>{effects.push(key);throw Error('Forbidden '+key);};
 const mock=(key,api={})=>new Proxy(api,{get:(o,k)=>k in o?o[k]:forbidden(key+'.'+String(k))()});
 let workflow,n=0;
 const ctx={
  state:{create:()=>({get:forbidden('journal'),patch:forbidden('journal')})},
  project:{current:()=>s.project,capture:forbidden('capture')},
  commands:{register:(id,handler,config)=>commands.set(id,{handler,config})},
  capabilities:{register:(id,c)=>{workflow=c.methods;},invoke:forbidden('provider')},
  modules:{require:key=>key==='measurementRuntime'?mock(key,{pageToSweepProgram:registry.get(key).pageToSweepProgram}):registry.get(key)},
  events:mock('event'),io:mock('IO'),ui:{dom:{timeout:(tick,ms)=>{
   if(clock.fail)throw Error('timer unavailable');
   const slot={tick,ms};ticks.push(slot);return ()=>{slot.cancelled=true;};
  }}},
  data:{model:{createAnalysisResult:v=>({...v,kind:'result.analysis'}),createTable:forbidden('measurement table')},
   artifacts:{listMetadata:({id})=>artifacts.filter(a=>!id||a.id===id),publish:v=>{assert.equal(v.kind,'result.analysis');artifacts.push(copy(v));}}}
 };
 const flow=registry.get('aiWorkflow').create(ctx,{model,offlineRoutine:registry.get('offlineRoutine'),
  runtime:mock('runtime',{status:()=>({connection:{phase:'disconnected'},run:{running:false},saving:false,closing:false,shutdownUnknown:false})}),
  state:()=>s.state,newTestKinds:model.KINDS.filter(k=>k.id!=='iv'),editRevision:()=>s.revision,
  save:(next,msg,id,flags)=>{
   if(flags.offlineChange)assert.deepEqual(copy(next),copy(registry.get('offlineRoutine').change(model,s.state,flags.offlineChange).next));
   assert.equal(flags.separate,true);saved.push(s.state);s.state=model.validate(next);s.revision++;flow.invalidateSimulation();
  }});
 const call=(name,args={},source='studio-mcp')=>{
  const id='dkts.'+name,cmd=commands.get(id);assert.ok(cmd,id);
  return cmd.handler(args,{source,executionId:'cmd-'+(++n)});
 };
 const cursor=()=>({tabId:s.project.id,revision:s.revision});
 const create=(templateId='output')=>call('device_create',{...cursor(),templateId,name:'Synthetic'});
 const run=(routineId,requestId,opts={})=>call('offline_routine_begin',{...cursor(),routineId,requestId,...opts});
 const ref=j=>({tabId:s.project.id,simulationId:j.simulationId});
 const status=j=>call('offline_routine_status',ref(j));
 const drain=()=>{let max=1100;while(ticks.length&&--max)ticks.shift().tick();assert.ok(max);};
 return {s,ctx,model,flow,commands,workflow,call,cursor,create,run,ref,status,drain,saved,effects,artifacts,clock,ticks};
}
test('discoverable Agent and MCP contract; device edits and test setup deletion share undo transactions',()=>{
 const {create,call,cursor,s,commands,workflow,effects,saved}=fixture();
 for(const [id,{config}] of commands){
  if(!/^dkts\.(device_edit|page_delete|offline_)/.test(id))continue;
  const spec=workflow.tools().find(t=>t.id===id),policy=config.domainCommand;
  assert.equal(spec.readOnly,!policy.destructive);assert.equal(spec.inputSchema.additionalProperties,false);
  assert.equal(policy.replayable,false);assert.deepEqual(spec.inputSchema,policy.inputSchema);
 }
 assert.match(workflow.guide(),/dkts_offline_routine_begin/);
 const a=create(),before=copy(s.state);
 const request={...cursor(),deviceId:a.deviceId,name:'Changed'};
 for(const name of ['','\n','MOSFET','Synthetic'])assert.throws(()=>call('device_edit',{...request,name}));
 assert.throws(()=>call('device_edit',request,'mcp-resource'));
 assert.equal(call('device_edit',request).previousName,'Synthetic');
 assert.throws(()=>call('device_edit',request),/revision/);
 assert.deepEqual(copy(s.state.pages),before.pages);
 const clone=call('page_clone',{...cursor(),pageId:a.pageId});
 const removed=call('page_delete',{...cursor(),pageId:clone.pageId},'studio-ai-agent');
 assert.equal(removed.deleted,true);assert.equal(removed.measurementsDeleted,false);
 assert.deepEqual(copy(s.state.pages),before.pages);assert.equal(saved.length,4);assert.deepEqual(effects,[]);
});
test('strict typed, unit-aware DC subset; dependencies checked after all values, no partial commits or live preparation',()=>{
 const {call,cursor,create,s,saved,effects}=fixture(),a=create('transfer'),pageId=a.pageId;
 const get=()=>call('offline_page_get',{...cursor(),pageId});
 const edit=edits=>call('offline_page_edit',{...cursor(),pageId,edits});
 const before=get(),original=JSON.stringify(s.state);
 assert.equal(before.validation.points,11);assert.equal(before.completeValidationSchema,false);
 assert.equal(before.fields.find(f=>f.path===g+'stop').unit,'V');
 assert.equal(before.fields.find(f=>f.path===g+'points').active,false);
 assert.equal(before.fields.find(f=>f.path===g+'stop').max,210);
 for(const [bad,code] of [[set(g+'stop',1,'A'),'UNIT'],[set(g+'stop',211),'RANGE'],[set(g+'step',0.3),'COMPILE_REJECTED'],
   [set(g+'stop','2'),'RANGE'],[set(g+'points',4,'count'),'DEPENDENCY'],[set(g+'bad',0),'FIELD'],
   [set('__proto__.x',1),'FIELD'],[set('dc.strategy.delay',1,'s'),'DEPENDENCY'],[set('dc.terminals.D.limitI',0,'A'),'RANGE']]){
  const result=edit([set(d+'value',0.2),bad]);assert.equal(result.edited,false);assert.equal(result.issue.code,code);
  assert.equal(JSON.stringify(s.state),original);
 }
 assert.equal(edit([set(g+'stop',22),set('dc.terminals.G.limitI',0.5,'A')]).issue.code,'MODEL_CHECK');
 const after=edit([set(g+'points',6,'count'),{path:g+'method',value:'points'},set('dc.strategy.delay',0.2,'s'),
  {path:'dc.strategy.mode',value:'local'},set('dc.strategy.hold',0.1,'s')]);
 assert.equal(after.edited,true);assert.equal(after.validation.points,6);assert.equal(saved.length,2);
 assert.equal(get().fields.find(f=>f.path===g+'step').active,false);
 const estimate=call('offline_routine_estimate',{...cursor(),routineId:a.routineId});
 assert.ok(Math.abs(estimate.configuredWaitS-1.3)<1e-10);assert.equal(estimate.estimatedRunTimeS,null);
 assert.equal(estimate.stages[0].x.points,6);assert.deepEqual(effects,[]);
});
test('I3: new project → complete multi-axis routine twice; read precise rows, retain originals, compare paired settings and archive once',()=>{
 const f=fixture(),{create,call,cursor,run,ref,status,drain,artifacts,effects}=f;
 const a=create('dc'),routine=call('routine_create',{...cursor(),deviceId:a.deviceId,templateId:'output',name:'Two-loop',loops:2});
 const {routineId,pageId}=routine;
 const b=call('page_create',{...cursor(),routineId,templateId:'transfer'});
 const original=run(routineId,'first',{seed:42});
 assert.equal(original.state,'running');assert.equal(original.expected,88);
 assert.deepEqual(copy(run(routineId,'first',{seed:42})),copy(original));
 assert.throws(()=>run(routineId,'first',{seed:99}),/requestId/);
 assert.throws(()=>run(routineId,'duplicate'));
 assert.throws(()=>call('offline_routine_status',ref(original),'studio-ai-agent'));
 assert.throws(()=>call('offline_routine_analyze',{...ref(original),stageIndex:1}));
 drain();assert.equal(status(original).complete,true);
 const read=(j,more={})=>call('offline_routine_read',{...ref(j),limit:128,...more});
 const raw=read(original,{settingsStage:1}),snapshot=JSON.stringify(raw);
 assert.equal(raw.rows.length,88);assert.deepEqual(copy(raw.rows.map(r=>r.index)),Array.from({length:88},(_,i)=>i+1));
 assert.equal(raw.rows[0].synthetic,true);assert.equal(raw.rows[10].setDV,1);
 assert.equal(raw.rows[11].setGV,0.5);assert.equal(raw.rows[33].pageId,b.pageId);
 assert.equal(raw.rows[44].loop,2);assert.equal(raw.rows[44].stageIndex,1);
 assert.equal(raw.rows[44].fixtureReadbackV,null);assert.equal(raw.stageSnapshot.settings.ports.D,'SMU1');
 assert.equal(raw.stageSnapshot.settings.dc.terminals.D.segments[0].stop,'1');assert.equal(raw.units.fixtureIdA,'A');
 raw.rows[0].fixtureIdA=123;raw.stageSnapshot.settings.dc.terminals.D.segments[0].stop='123';
 assert.equal(JSON.stringify(read(original,{settingsStage:1})),snapshot);
 const analysis=call('offline_routine_analyze',{...ref(original),stageIndex:1,loop:2,pIndex:2});
 assert.equal(analysis.sampleCount,11);assert.equal(analysis.models.length,2);assert.ok(analysis.models[1].rmseA<1e-11);
 assert.equal(analysis.models[1].slopeAperV>0,true);
 const same=run(routineId,'same-seed',{seed:42});drain();
 assert.deepEqual(copy(read(same).rows.map(r=>r.fixtureIdA)),copy(read(original).rows.map(r=>r.fixtureIdA)));
 const changed=call('offline_page_edit',{...cursor(),pageId,edits:[set(d+'stop',2)]});
 assert.equal(changed.validation.points,63);
 const next=run(routineId,'changed',{seed:42});drain();assert.equal(next.expected,148);
 const compare=call('offline_routine_analyze',{...ref(next),stageIndex:1,compareWith:original.simulationId});
 assert.equal(compare.comparison.paired,11);assert.equal(compare.comparison.previous.expected,11);assert.equal(compare.available,21);
 assert.equal(compare.comparison.maxAbsoluteDeltaA,0);
 assert.equal(JSON.stringify(read(original,{settingsStage:1})),snapshot);assert.equal(artifacts.length,0);
 const archive=call('offline_routine_archive',ref(next));
 assert.equal(archive.resultArtifactId,call('offline_routine_archive',ref(next)).resultArtifactId);
 assert.equal(artifacts.length,1);assert.equal(artifacts[0].metadata.synthetic,true);
 assert.equal(artifacts[0].metadata.rawInstrumentResponse,false);assert.equal(artifacts[0].tables[0].rows.length,148);
 const row=artifacts[0].tables[2].rows[0];
 assert.equal(row.index,1);
 assert.equal(row.residualA[1],artifacts[0].tables[0].rows[0].fixtureIdA-row.predictedA[1]);
 artifacts.pop();
 assert.throws(()=>call('offline_routine_archive',ref(next)),/移除/);
 assert.deepEqual(effects,[]);
});
test('I2: missing and parse errors stay null, irregular intervals, compliance, drift and jumps remain auditable',()=>{
 const {create,run,call,ref,drain,effects}=fixture(),job=run(create('dc').routineId,'quality',{scenario:'quality'});
 drain();
 const raw=call('offline_routine_read',ref(job));
 assert.equal(raw.state,'completed');assert.equal(raw.complete,false);assert.equal(raw.received,9);
 assert.deepEqual(copy(raw.quality),{normal:7,compliance:1,unknown:1,missing:1,parseErrors:1,intervalAnomalies:1});
 assert.equal(raw.rows[3].fixtureIdA,null);assert.equal(raw.rows[4].fixtureIdA,null);
 assert.equal(raw.rows[6].injectedOffsetA,4e-8);assert.ok(raw.rows[9].injectedDriftA>0);
 const fit=call('offline_routine_analyze',{...ref(job),stageIndex:1});
 assert.equal(fit.sampleCount,9);assert.equal(fit.deltaAt,7);assert.equal(fit.excludedNoNumericValue,2);
 assert.doesNotMatch(JSON.stringify(fit),/breakdown|击穿/i);
 assert.deepEqual(copy(call('offline_routine_read',ref(job))),copy(raw));assert.deepEqual(effects,[]);
});
test('I4: explicit sources, no fabricated conditions; incomplete or unverified hardware requests do not produce runs',()=>{
 const {create,cursor,run,ref,call,drain,saved}=fixture(),{pageId,routineId}=create('transfer');
 const check=conditions=>call('offline_literature_check',{...cursor(),pageId,conditions});
 const first=check([{...set(g+'stop',2),source:'Synthetic paper §2'}]);
 assert.equal(first.readyForFixture,false);assert.ok(first.missing.includes(g+'step'));assert.equal(first.sourceVerified,false);
 assert.equal(check([set(g+'stop',1)]).issue.code,'SOURCE');
 assert.equal(check([{...set('pmu.pulse',1),source:'Appendix'}]).issue.code,'FIELD');
 const conditions=call('offline_page_get',{...cursor(),pageId}).fields.filter(f=>f.active)
  .map(f=>({path:f.path,value:f.enum?f.value:f.path===g+'stop'?2:Number(f.value),...(f.unit?{unit:f.unit}:{}),source:'Synthetic paper §2'}));
 const report=check(conditions);assert.equal(report.readyForFixture,true);assert.equal(report.plan.points,21);
 assert.equal(report.hardwareMatch,'unknown');assert.equal(saved.length,1);
 const literature={pageId,conditions};
 assert.equal(run(routineId,'paper',{literature}).issue.code,'NOT_APPLIED');
 assert.equal(run(routineId,'paper',{literature:{pageId,conditions:[]}}).issue.code,'MISSING_CONDITIONS');
 call('offline_page_edit',{...cursor(),pageId,edits:report.edits});
 const job=run(routineId,'paper',{literature});drain();
 const read=call('offline_routine_read',ref(job));
 assert.equal(read.received,21);assert.equal(read.literature.known.find(t=>t.path===g+'stop').value,2);
 assert.equal(read.literature.sourceVerified,false);
 const unsupported=call('page_create',{...cursor(),routineId,templateId:'cv'});
 assert.equal(check(conditions).readyForFixture,true);
 assert.equal(call('offline_literature_check',{...cursor(),pageId:unsupported.pageId,conditions:[]}).issue.code,'UNSUPPORTED');
 assert.equal(run(routineId,'unsupported').state,'rejected');
});
test('I5: idempotence, late callbacks, cancellation, timeout, editing, tab isolation and interrupted prefixes',()=>{
 const {flow,create,call,s,run,ref,status,ticks,clock,cursor,drain,effects}=fixture(),a=create('output'),routineId=a.routineId;
 const edit=loops=>call('routine_edit',{...cursor(),routineId,loops});edit(100);
 const j=run(routineId,'later'),slot=ticks.shift();slot.tick();
 assert.equal(status(j).processed,64);slot.tick();assert.equal(status(j).processed,64);
 const consumed=ticks.shift(),cancel=()=>call('offline_routine_cancel',ref(j));
 const result=cancel();consumed.tick();assert.equal(result.state,'cancelled');assert.equal(result.notGenerated,3236);
 assert.deepEqual(copy(cancel()),copy(result));assert.deepEqual(copy(run(routineId,'later')),copy(result));
 const current=run(routineId,'next');ticks.shift().tick();consumed.tick();assert.equal(status(current).processed,64);
 const first=s.project;s.project={id:'tab-B',history:{}};flow.invalidateSimulation();drain();
 assert.throws(()=>status(current));assert.equal(call('offline_routine_list',{tabId:s.project.id}).length,0);
 s.project=first;s.revision++;
 assert.equal(status(current).state,'interrupted');assert.equal(status(current).processed,64);
 const edited=run(routineId,'change');ticks.shift().tick();edit(10);drain();
 assert.equal(status(edited).state,'interrupted');assert.equal(status(edited).processed,64);
 const long=run(routineId,'timeout');ticks.shift().tick();clock.now+=120001;drain();
 assert.equal(status(long).issue.code,'FIXTURE_TIMEOUT');assert.equal(status(long).processed,64);
 clock.fail=true;assert.equal(run(routineId,'timer').issue.code,'FIXTURE_TIMER');clock.fail=false;
 const last=run(routineId,'finish');drain();assert.equal(status(last).state,'completed');
 const batch=call('offline_routine_read',{...ref(last),offset:128,limit:128});assert.equal(batch.nextOffset,256);
 assert.equal(batch.rows[0].index,129);assert.equal(batch.rows.at(-1).index,256);
 assert.throws(()=>call('offline_routine_read',{...ref(last),offset:331}));assert.throws(()=>call('offline_routine_read',{...ref(last),limit:129}));
 assert.deepEqual(effects,[]);flow.disposeSimulation();assert.throws(()=>status(last));
});
test('unsupported scope or budgets reject the whole plan; insufficient samples never imply fit evidence',()=>{
 const {create,call,cursor,ref,run,drain,ticks}=fixture(),{routineId}=create();
 assert.throws(()=>run(routineId,'bad',{seed:-1}));assert.throws(()=>run(routineId,'bad',{grant:true}));
 assert.throws(()=>run(routineId,'bad',{scenario:'simulate-device'}));
 const early=run(routineId,'empty');call('offline_routine_cancel',ref(early));drain();
 const fit=call('offline_routine_analyze',{...ref(early),stageIndex:1});
 assert.equal(fit.meanA,null);assert.equal(fit.models.length,0);assert.equal(fit.available,0);
 call('routine_edit',{...cursor(),routineId,loops:2200});
 const reject=run(routineId,'budget');
 assert.equal(reject.state,'rejected');assert.equal(reject.issue.code,'FIXTURE_LIMIT');assert.equal(ticks.length,0);
});

test('command discovery exposes the typed subset without copying saved values; large chunk reads cover all points exactly once',()=>{
 const {model,s,call,create,cursor,run,status,ref,drain,effects}=fixture();
 const discovery=call('test_types').offlineRoutine;
 assert.deepEqual(copy(discovery.templates),['dc','transfer','output','time','retention','pulse']);assert.equal(discovery.canExecute,false);
 assert.equal(discovery.commands.results,'dkts.offline_routine_read');
 assert.ok(call('page_schema',{templateId:'time'}).offlineEditor.fields.some(f=>f.path==='timing.sampleStepS'));
 assert.equal(call('page_schema',{templateId:'cv'}).offlineEditor,null);
 const {pageId,routineId}=create('dc');
 const updated=call('offline_page_edit',{...cursor(),pageId,edits:[{path:d+'method',value:'points'},
  set(d+'points',256,'count'),set(d+'stop',1.2345678901234567)]});
 assert.equal(updated.edited,true);
 const get=call('page_schema',{pageId}).offlineEditor;
 assert.equal(get.fields.find(f=>f.path===d+'points').dependency.equals,'points');
 assert.ok(get.fields.every(f=>!('value' in f)));
 assert.doesNotMatch(JSON.stringify(get),/1\.23456789/);
 call('routine_edit',{...cursor(),routineId,loops:256});
 const job=run(routineId,'large');assert.equal(job.expected,65536);drain();
 assert.equal(status(job).received,65536);
 let offset=0,seen=0;
 do{
  const batch=call('offline_routine_read',{...ref(job),offset,limit:128});
  for(const row of batch.rows){
   assert.equal(row.index,++seen);
   if(row.xIndex===256)assert.equal(row.setDV,1.2345678901234567);
  }
  offset=batch.nextOffset;
 }while(offset!==null);
 assert.equal(seen,65536);assert.deepEqual(effects,[]);
});
test('scripted Agent provider: read-only rejects writes including indirect dispatch; full mode retries a lost completion without a duplicate fixture',async()=>{
 const f=fixture(),{cursor,create,commands,workflow,drain,effects,ref}=f,{routineId}=create('dc');
 const {file}=require('../tools/dkds-source.cjs');
 const runtime=require(file('src/core/plugins/kernel/modules/commands/domain.js')).createDomainCommandRuntime();
 let incoming=[],offered=[],results=[],drop=false;
 const window={DKDSCapabilities:{localProxy:id=>id==='studio.workflow'?workflow:null},
  DKDSPlugins:{commands:{run:(id,args,ctx)=>{
   const r=commands.get(id);
   return runtime.execute({id,handler:r.handler,meta:r.config,pluginId:'com.dkts.keithley-4200'},args,ctx);
  }}},
  electronAPI:{agentGetSecret:()=> 'synthetic-only',agentHttpJson:({body})=>{
   offered=Array.from(body.tools,t=>t.function.name);
   results=Array.from(body.messages.filter(m=>m.role==='tool'),r=>JSON.parse(r.content));
   if(drop&&results.length)throw Error('Synthetic provider interruption');
   const message=results.length?{content:'done'}:{tool_calls:incoming.map(([name,args],i)=>({
    type:'function',id:String(i),function:{name,arguments:JSON.stringify(args)}}))};
   return {ok:true,body:{choices:[{message}]}};
  }}};
 const kv=new Map(),localStorage={getItem:k=>kv.get(k),setItem:(k,v)=>kv.set(k,v)};
 for(const script of ['host/studio-kernel-runtime','services/connectivity-runtime']){
  const js=fs.readFileSync(file('src/core/'+script+'.js'),'utf8');
  vm.runInNewContext(js,{window,localStorage,structuredClone,performance},{filename:script});
 }
 const kernel=window.DKDSKernel,agent=window.DKDSConnectivity.agent;
 const run=(accessMode='full')=>agent.run('synthetic fixture',{accessMode,presetId:'custom',model:'fixture',
  endpoint:'https://fixture.invalid',maxToolRounds:2});
 const id='dkts.offline_routine_begin',payload={...cursor(),routineId,requestId:'retry'};
 incoming=[[kernel.get(id).mcpName,payload],[kernel.get('commands.run').mcpName,{id,payload}]];
 await run('read-only');
 assert.ok(!offered.includes('dkts_offline_routine_begin')&&offered.includes('dkts_offline_routine_read'));
 assert.equal(results.length,2);for(const x of results)assert.match(x.error,/只读/);
 assert.equal(runtime.history({commandId:id}).length,0);
 incoming=incoming.slice(0,1);drop=true;await assert.rejects(()=>run(),/Synthetic provider interruption/);
 const receipt=results[0];assert.equal(receipt.state,'running');drain();
 drop=false;await run();
 assert.equal(results[0].simulationId,receipt.simulationId);assert.equal(results[0].processed,11);
 incoming=[['dkts_offline_routine_list',{tabId:'tab-A'}],['dkts_offline_routine_read',ref(receipt)]];
 await run('read-only');
 assert.equal(results[0].length,1);assert.equal(results[1].rows.length,11);assert.deepEqual(effects,[]);
});

test('optional project device context stays with its ID and never supplies output limits, wiring or a grant',()=>{
 const {s,call,cursor,create,effects,artifacts,saved}=fixture(),{deviceId,routineId,pageId}=create();
 const original=copy(s.state),first=call('device_context',{deviceId});
 assert.equal(first.contextVersion,0);assert.deepEqual(copy(first.fields),{});
 const update=fields=>call('device_annotate',{...cursor(),deviceId,fields});
 for(const fields of [{},{authorized:true},{outputV:'1'},{geometry:1},{notes:'n'.repeat(2049)}])assert.throws(()=>update(fields));
 assert.deepEqual(copy(s.state),original);
 const receipt=update({material:'Sample A',structure:'FET',geometry:'L = 1 µm',wiring:'D → SMU1',
  notes:'Illustrative only',references:'Ref, Fig. 1',limitsNote:'User has not confirmed a stress limit'});
 assert.equal(receipt.contextVersion,1);assert.equal(receipt.canExecute,false);
 assert.deepEqual(copy(s.state.portMapping),original.portMapping);
 artifacts.push({id:'old',artifactRevision:123,rowCount:8,metadata:{rawInstrumentResponse:true,dktsScope:{routineId,pageId}}},
  {id:'other',metadata:{rawInstrumentResponse:true,dktsScope:{routineId:'other'}}},
  {id:'sim',metadata:{synthetic:true,dktsScope:{routineId}}});
 const context=call('device_context',{deviceId});
 assert.deepEqual(Array.from(context.measurements,x=>x.artifactId),['old']);
 assert.equal(context.fields.material,'Sample A');assert.equal(context.measurements[0].revision,123);
 assert.equal(context.wiringVerified,false);assert.equal(context.limitsAuthorized,false);
 update({material:'',notes:'Updated'});assert.equal(call('device_context',{deviceId}).contextVersion,2);
 assert.equal(call('device_context',{deviceId}).fields.material,undefined);
 s.state=saved.pop();assert.equal(call('device_context',{deviceId}).fields.material,'Sample A');
 assert.equal(call('device_context',{deviceId:original.devices[0].id}).contextVersion,0);
 assert.throws(()=>call('device_context',{deviceId:'missing'}),err=>err.path==='deviceId'&&err.canExecute===false);
 assert.deepEqual(effects,[]);
});

test('mixed DC, SMU time, scheduled retention and SMU pulse use separate programmed times and explicit synthetic values',()=>{
 const {s,create,cursor,call,run,ref,drain,status,effects,artifacts}=fixture();
 const {routineId}=create('dc'),add=templateId=>call('page_create',{...cursor(),templateId,routineId}).pageId;
 const time=add('time'),retention=add('retention'),pulse=add('pulse');
 const edit=(pageId,...edits)=>call('offline_page_edit',{...cursor(),pageId,edits});
 const read=pageId=>call('offline_page_get',{...cursor(),pageId});
 for(const id of [time,retention,pulse]){
  const r=read(id);assert.ok(r.supported);assert.ok(r.validation.compiled,JSON.stringify(r.validation));
  assert.equal(r.validation.canExecute,false);assert.equal(r.validation.instrumentCompiled,false);
 }
 const before=JSON.stringify(s.state);
 assert.equal(edit(time,set('timing.sampleStepS',0.1,'ms')).issue.code,'UNIT');
 assert.equal(edit(retention,set('timing.windowS',3,'s')).issue.code,'MODEL_CHECK');
 assert.equal(edit(pulse,set('timing.smu.onMs',1,'ms')).issue.code,'RANGE');
 assert.equal(JSON.stringify(s.state),before);
 const estimate=()=>call('offline_routine_estimate',{...cursor(),routineId});
 const plan=estimate();assert.ok(plan.compiled,JSON.stringify(plan.issue));
 assert.equal(plan.instrumentCompiled,false);
 assert.deepEqual(copy(plan.stages.slice(1).map(s=>s.points)),[10,20,10]);
 assert.ok(plan.stages.every(s=>!s.samples&&!s.settings));
 const runA=run(routineId,'mixed-A');drain();assert.equal(status(runA).processed,plan.totalPoints);
 const samples=call('offline_routine_read',{...ref(runA),limit:128,settingsStage:3});
 const points=id=>samples.rows.filter(r=>r.pageId===id);
 assert.equal(points(time)[0].plannedTimeS,plan.stages[1].profile.segments[0].firstReadMs/1000);
 assert.equal(points(retention)[0].plannedTimeS,1.05);assert.equal(points(retention)[1].plannedTimeS,1.05+1/10);
 assert.equal(points(pulse)[0].setDV,0.1);assert.equal(points(pulse).at(-1).setDV,1);
 assert.equal(points(pulse)[1].plannedTimeS,0.025);assert.equal(points(pulse)[1].setGV,null);
 assert.equal(samples.stageSnapshot.settings.timing.points,'10');assert.ok(!samples.stageSnapshot.samples);
 assert.ok(edit(time,set('timing.segments.0.bias.D',0.125),set('timing.sampleStepS',0.2,'s')).edited);
 assert.ok(edit(retention,set('timing.rateHz',20,'Hz')).edited);
 assert.ok(edit(pulse,set('timing.smu.onMs',8,'ms')).edited);
 const updated=estimate();assert.deepEqual(copy(updated.stages.slice(1).map(s=>s.points)),[5,40,10]);
 assert.equal(updated.stages[3].profile.onMs,8);
 const runB=run(routineId,'mixed-B');drain();
 const fit=call('offline_routine_analyze',{...ref(runB),stageIndex:2,compareWith:runA.simulationId});
 assert.equal(fit.xUnit,'s');assert.equal(fit.models.length,2);assert.ok(fit.models.every(m=>Number.isFinite(m.slopeAperS)&&!('slopeAperV'in m)));
 assert.equal(fit.comparison.matched,0,'different bias must not be silently paired');
 const history=call('offline_routine_read',{...ref(runA),limit:128,settingsStage:2});
 assert.equal(history.stageSnapshot.settings.timing.sampleStepS,'0.1');
 call('offline_routine_archive',ref(runB));assert.equal(artifacts.length,1);assert.ok(artifacts[0].metadata.synthetic);
 assert.ok(artifacts[0].tables[2].rows.every(r=>r.predictedA.every(Number.isFinite)));
 assert.deepEqual(effects,[]);
});

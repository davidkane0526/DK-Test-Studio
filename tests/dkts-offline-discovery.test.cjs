'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../integrations/dkds-native');
function fixture(){
 const registry=new Map(),commands=new Map(),effects=[];
 const window={DKDSPluginModules:{define:(id,name,m)=>registry.set(name,m),require:(id,name)=>registry.get(name)}};
 for(const file of ['hardware-capabilities','kxci-protocol','model','ai-workflow']){
  vm.runInNewContext(fs.readFileSync(path.join(dir,file+'.js'),'utf8'),{window,console,atob,btoa},{filename:file});
 }
 const model=registry.get('model'),protocol=registry.get('dkts-kxci');
 const memory={project:{id:'offline'},state:model.add(model.initial(),'time'),device:null,reads:0,hotUpdateHeld:false};
 const newTestKinds=model.KINDS.filter(k=>k.id!=='iv'),planOnlyKinds=new Set(['cv']);
 let methods=null;
 const forbidden=name=>()=>{effects.push(name);throw Error('Unexpected '+name);};
 const ctx={
  state:{create:()=>({get:()=>({}),patch:forbidden('journal')})},
  commands:{register:(id,handler,config)=>commands.set(id,{handler,config})},
  capabilities:{register:(id,entry)=>{methods=entry.methods;},invoke:forbidden('transport')},
  project:{current:()=>memory.project,capture:forbidden('save')},
  modules:{require:key=>registry.get(key)},events:{emit:forbidden('emit')}
 };
 const runtime=new Proxy({hotUpdateHeld:()=>memory.hotUpdateHeld,status:()=>{memory.reads++;return {connection:memory.device,shutdownUnknown:true};}},
  {get:(target,key)=>key in target?target[key]:forbidden('runtime.'+String(key))});
 const flow=registry.get('aiWorkflow').create(ctx,{model,runtime,state:()=>memory.state,
  newTestKinds,planOnlyKinds,save:forbidden('mutation'),refresh:forbidden('render')});
 const call=(id,input={})=>commands.get('dkts.'+id).handler(input,{source:'studio-mcp'});
 return {model,protocol,methods,commands,memory,newTestKinds,call,effects,flow};
}
test('discovery follows all built-in editor presets, not the legacy iv model or a grant',()=>{
 const {methods,commands,call,effects,flow,memory,newTestKinds}=fixture();
 const initial=JSON.stringify(memory.state),before=JSON.stringify(flow.grantStatus());
 for(const name of ['test_types','page_schema','preview','validate','hardware_capabilities']){
  const descriptor=methods.tools().find(t=>t.id==='dkts.'+name);
  assert.equal(descriptor.readOnly,true);
  assert.equal(descriptor.inputSchema.additionalProperties,false);
  const policy=commands.get(descriptor.id).config.domainCommand;
  assert.equal(policy.destructive,false);assert.equal(policy.replayable,false);
 }
 const {templates}=call('test_types');
 assert.deepEqual(Array.from(templates,x=>x.id).sort(),Array.from(newTestKinds,x=>x.id).sort());
 for(const id of ['pmu-smu-hybrid','pmu-smu-interleave'])assert.equal(templates.find(t=>t.id===id)?.groupId,'time');
 assert.equal(templates.find(t=>t.id==='pund').groupId,'arb');
 assert.equal(templates.find(t=>t.id==='cv').planOnly,true);
 assert.ok(!templates.some(t=>t.id==='iv'));
 for(const {id,planOnly} of templates){
  const input={templateId:id},row=call('preview',input);
  assert.equal(row.templateId,id);assert.equal(row.modelValid,!planOnly);
  assert.equal(row.hardwareVerified,false);assert.equal(row.canExecute,false);
  assert.equal(row.estimatedRunTimeS,null);assert.ok(!('planId' in row));
  assert.ok(call('page_schema',input).total>0);
  const validation=call('validate',input);
  assert.equal(validation.modelValid,!planOnly);assert.equal(validation.canExecute,false);
  assert.equal(validation.instrumentCompiled,false);assert.ok(validation.hardware.execution);
  assert.equal(validation.hardwareMatch,planOnly?'unavailable':'not-requested');
 }
 assert.equal(call('preview',{templateId:'cv'}).issue.code,'PLAN_ONLY');
 assert.equal(JSON.stringify(memory.state),initial);assert.equal(JSON.stringify(flow.grantStatus()),before);
 assert.equal(memory.reads,0);assert.deepEqual(effects,[]);
});
test('structural page schema is paged, distinguishes template defaults and exposes no saved values',()=>{
 const {call,memory,effects}=fixture(),page=memory.state.pages.at(-1);
 page.name='not a public template label';page.note='private-note-1001';
 const rows=[],input={templateId:'endurance',limit:128};
 let offset=0,total;
 do{
  const batch=call('page_schema',{...input,offset});
  assert.equal(batch.completeValidationSchema,false);assert.ok(batch.fields.length<=128);
  rows.push(...batch.fields);offset=batch.nextOffset;total=batch.total;
 }while(offset!==null);
 assert.ok(total>128);assert.equal(rows.length,total);assert.equal(new Set(rows.map(x=>x.path)).size,total);
 const template=call('page_schema',{templateId:'time',limit:128});
 const interval=template.fields.find(f=>f.path==='timing.sampleStepS');
 assert.equal(interval.storageType,'string');assert.equal(interval.unit,'s');assert.equal(interval.default,'0.1');
 const saved=call('page_schema',{pageId:page.id,limit:128});
 assert.equal(saved.source,'saved-page');assert.ok(saved.fields.every(f=>!('default' in f)&&!('value' in f)));
 assert.doesNotMatch(JSON.stringify(saved),/private-note-1001|not a public template label/);
 assert.deepEqual(effects,[]);
});
test('only model estimators are used; schedules are not raw points or real execution times',()=>{
 const {call,memory,model,effects}=fixture(),page=memory.state.pages.at(-1);
 const retention=call('preview',{templateId:'retention'}).plan;
 assert.equal(retention.readWindows,10);assert.equal(retention.scheduledSamples,20);
 const pund=call('preview',{templateId:'pund'}).plan;
 const p=model.add(model.initial(),'pund').pages.at(-1),actual=model.timedSummary(p.kind,p.timing);
 assert.equal(pund.estimatedRecords,actual.estimatedRecords);
 assert.equal(pund.durationTicksExact,actual.durationTicksExact);
 assert.equal(pund.segments,actual.segments.length);
 assert.equal(call('preview',{pageId:page.id}).plan.samplePoints,10);
 page.timing.sampleStepS='1E-';
 const issue=call('preview',{pageId:page.id});
 assert.equal(issue.modelValid,false);assert.equal(issue.canExecute,false);
 assert.equal(issue.issue.path,'timing.sampleStepS');assert.ok(issue.issue.reason&&issue.issue.suggestion);
 assert.equal(page.timing.sampleStepS,'1E-');assert.equal(memory.reads,0);assert.deepEqual(effects,[]);
});
test('invalid selectors, cross-project page IDs, actions and invalid pagination are refused',()=>{
 const {call,memory,effects}=fixture(),pageId=memory.state.activeId;
 for(const input of [{},{pageId,templateId:'dc'},{templateId:'iv'},{templateId:'other'},
  {pageId:'not-in-project'},{pageId,grant:true},{pageId,adjustments:{}},{pageId,continueOnFinish:true}]){
  for(const name of ['page_schema','preview'])assert.throws(()=>call(name,input));
 }
 for(const invalid of [{offset:-1},{offset:0.5},{limit:129},{limit:0}])assert.throws(()=>call('page_schema',{pageId,...invalid}));
 memory.project=null;
 for(const name of ['page_schema','preview'])assert.throws(()=>call(name,{pageId}),/工程/);
 assert.throws(()=>call('hardware_capabilities'),/工程/);
 assert.equal(memory.reads,0);assert.deepEqual(effects,[]);
});
test('cached inventory follows the real parser and port catalog without scanning or sharing identifiers',()=>{
 const {call,memory,protocol,effects}=fixture();
 const inventory=protocol.parseHardwareInventory('SMU1,PMU1',[
  'slotno:1,name:SMU1,model:KISMU4200,serialno:PRIVATEA,hwver:1,fwver:2',
  'slotno:2,name:PMU1,model:4225-PMU,serialno:PRIVATEB,hwver:1,fwver:3'
 ].join(','),'');
 const device={phase:'connected',identity:{serial:'PRIVATEUNIT',version:'V1.14'},inventory,sessionId:'SECRET'};
 memory.device=device;
 const row=call('hardware_capabilities');
 assert.equal(row.source,'session-cache');assert.equal(row.canExecute,false);assert.equal(row.available,true);
 assert.equal(row.shutdownUnknown,true);assert.equal(row.wiringVerified,null);assert.equal(row.deviceLimits,null);
 assert.equal(row.firmware,'V1.14');assert.equal(row.inventoryChecked,true);
 assert.equal(row.modules[0].rating.electrical.ratedMaxPowerW,2.1);
 assert.equal(row.modules[1].rating.measurement.maxSampleRateHz,200000000);
 assert.equal(row.modules[1].rating.deviceLimit,false);assert.equal(row.outputVerified,false);
 assert.deepEqual(Array.from(row.ports,p=>p.id),['SMU1','PMU1-1','PMU1-2']);
 assert.doesNotMatch(JSON.stringify(row),/PRIVATE|SECRET|serial|sessionId|slotno:/);
 for(const bad of [{inventoryPending:true},{verificationPending:true},{identity:null},
  {inventoryError:'PRIVATE'},{phase:'disconnected'},{inventory:null}]){
  memory.device={...device,...bad};
  const blocked=call('hardware_capabilities');
  assert.equal(blocked.available,false);assert.equal(blocked.ports.length,0);assert.equal(blocked.modules.length,0);
 }
 memory.device={...device,inventory:protocol.parseOptions('SMU1,PMU1')};
 const logical=call('hardware_capabilities');
 assert.equal(logical.inventoryChecked,false);assert.ok(logical.modules.every(m=>m.rating===null));assert.ok(logical.ports.every(p=>p.moduleVerified===false));
 assert.throws(()=>call('hardware_capabilities',{scan:true}));
 for(const input of [null,[],false]){
  for(const name of ['test_types','hardware_capabilities'])assert.throws(()=>call(name,input));
 }
 assert.equal(memory.reads,8);assert.deepEqual(effects,[]);
});

test('cache-only preflight distinguishes missing modules from candidates, never verifies the DUT',()=>{
 const {call,memory,protocol,effects,model}=fixture();
 const pageId=memory.state.activeId,probe=()=>call('validate',{pageId,compareHardware:true});
 assert.equal(probe().hardwareMatch,'unknown');
 assert.throws(()=>call('validate',{templateId:'pulse',compareHardware:true}),e=>e.code==='SAVED_PAGE_REQUIRED');
 const inventory=count=>protocol.parseHardwareInventory(Array.from({length:count},(_,i)=>'SMU'+(i+1)).join(','),
  Array.from({length:count},(_,i)=>'slotno:'+(i+1)+',name:SMU'+(i+1)+',model:KISMU4200,serialno:SENSITIVE'+i+',hwver:1,fwver:2').join(','),'');
 memory.device={phase:'connected',identity:{serial:'fixture',version:'V1.14'},inventory:inventory(1)};
 const missing=probe();assert.equal(missing.hardwareMatch,'unavailable');
 assert.equal(missing.requirements.find(r=>r.terminal==='G').reason,'MISSING_PORT_OR_ROUTE');
 memory.device.inventory=inventory(2);const matched=probe();
 assert.equal(matched.hardwareMatch,'module-candidates-only');
 assert.equal(matched.wiringVerified,false);assert.equal(matched.outputVerified,false);assert.equal(matched.canExecute,false);
 assert.doesNotMatch(JSON.stringify(matched),/SENSITIVE/);
 memory.state=model.add(memory.state,'pund');
 const pulse=call('validate',{pageId:memory.state.activeId,compareHardware:true});
 assert.equal(pulse.hardwareMatch,'unavailable');assert.equal(pulse.requirements[0].family,'PMU');
 assert.equal(pulse.instrumentCompiled,false);assert.deepEqual(effects,[]);
});

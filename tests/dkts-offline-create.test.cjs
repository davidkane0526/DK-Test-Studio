'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const plain=x=>JSON.parse(JSON.stringify(x));
const owner='com.dkts.keithley-4200';
const base=path.resolve(__dirname,'../integrations/dkds-native');
function fixture({withCompiler=false,unifiedKinds=false}={}){
 const modules=new Map(),commands=new Map(),effects=[],writes=[];
 const window={DKDSPluginModules:{define:(id,key,value)=>modules.set(key,value),require:(id,key)=>modules.get(key)}};
 const compiler=withCompiler?['measurement-plan','measurement-runtime','kxci-measurement']:[];
 for(const key of ['hardware-capabilities','kxci-protocol','model',...compiler,'ai-workflow'])
  vm.runInNewContext(fs.readFileSync(path.join(base,key+'.js'),'utf8'),{window,console,atob,btoa},{filename:key});
 const m=modules.get('model'),memory={tab:{id:'tab-A',history:{},projectId:'PRIVATE-DURABLE-ID'},revision:0,busy:false,hotUpdateHeld:false,
  state:m.validate(m.initial()),status:{connection:{phase:'disconnected',sessionId:'PRIVATE-SESSION'},run:{running:false},closing:false,saving:false,shutdownUnknown:false}};
 const forbidden=key=>()=>{effects.push(key);throw Error('Forbidden '+key);};
 let methods;
 const ctx={state:{create:()=>({get:forbidden('journal read'),patch:forbidden('journal write')})},
  project:{current:()=>memory.tab,capture:forbidden('direct capture')},
  commands:{register:(id,handler,meta)=>commands.set(id,{id,handler,meta,pluginId:owner})},
  capabilities:{register:(id,entry)=>{methods=entry.methods;},invoke:forbidden('I/O')},
  events:{emit:forbidden('event')},modules:{require:key=>modules.get(key)}};
 const runtime=new Proxy({hotUpdateHeld:()=>memory.hotUpdateHeld,status:()=>memory.status},{get:(obj,key)=>key in obj?obj[key]:forbidden('runtime.'+String(key))});
 const options={model:m,runtime,state:()=>memory.state,newTestKinds:unifiedKinds?[...m.KINDS.filter(t=>t.id!=='iv'&&!m.isMixedTimelineTemplate(t.id)),m.MIXED_TIMELINE_KIND]:m.KINDS.filter(t=>t.id!=='iv'),planOnlyKinds:new Set(['cv']),
  busy:()=>memory.busy,editRevision:()=>memory.revision,
  save:(value,message,pageId,flags)=>{assert.equal(flags?.separate,true);assert.equal(pageId,flags.renamePageId??flags.move?.pageId??value.activeId);
   assert.equal(flags.tabId,memory.tab.id);assert.equal(flags.revision,memory.revision);
   writes.push({message,pageId});memory.state=m.validate(value);memory.revision++;}};
 const flow=modules.get('aiWorkflow').create(ctx,options);
 const call=(key,args={})=>{
  const command=commands.get('dkts.'+key);assert.ok(command,'not registered: dkts.'+key);
  return plain(command.handler(args,{source:'studio-mcp',executionId:'cmd-fixture'}));
 };
 const basis=()=>{const {tabId,revision}=call('device_list');return {tabId,revision};};
 return {call,basis,m,memory,effects,writes,methods,commands,flow,options,ctx};
}
test('project-layout discovery and create descriptors share the non-replayable workflow registry',()=>{
 const {call,methods,commands,effects,writes,memory}=fixture();
 memory.state.pages[0].note='PRIVATE-NOTE';
 for(const name of ['device_list','device_create','routine_create','page_create']){
  const id='dkts.'+name,readOnly=name==='device_list';
  const spec=methods.tools().find(r=>r.id===id);assert.ok(spec,id);assert.equal(spec.readOnly,readOnly);
  const policy=commands.get(id).meta.domainCommand;
  assert.equal(policy.destructive,!readOnly);assert.equal(policy.replayable,false);
  assert.equal(policy.inputSchema.additionalProperties,false);
  assert.deepEqual(plain(policy.inputSchema),plain(spec.inputSchema));
  if(!readOnly){
   assert.deepEqual(plain(spec.inputSchema.properties.templateId.enum),call('test_types').templates.map(t=>t.id));
   for(const key of ['tabId','revision','templateId'])assert.ok(spec.inputSchema.required.includes(key));
  }
 }
 const snap=call('device_list');assert.equal(snap.tabId,'tab-A');assert.equal(snap.revision,0);
 assert.deepEqual(snap.ports,plain(memory.state.portMapping));assert.equal(snap.hardwareVerified,false);
 assert.equal(snap.canExecute,false);assert.equal(snap.routines[0].deviceId,snap.devices[0].id);
 assert.doesNotMatch(JSON.stringify(snap),/PRIVATE|sessionId|commandTrace|authorization/);
 assert.throws(()=>call('device_list',{scan:true}));assert.deepEqual(effects,[]);assert.deepEqual(writes,[]);
});
test('fresh project can create one device, one additional routine and one page, then preview and reopen without output',()=>{
 const {call,basis,m,memory,effects,writes,flow}=fixture(),original=plain(memory.state);
 const before=plain(flow.grantStatus());
 assert.deepEqual(original.pages.map(p=>p.kind),['dc','time']);
 const d=call('device_create',{...basis(),name:'样品 A',templateId:'transfer'});
 const r=call('routine_create',{...basis(),deviceId:d.deviceId,name:'读取',templateId:'pund',loops:3});
 const p=call('page_create',{...basis(),routineId:r.routineId,name:'延迟检查',templateId:'retention'});
 for(const row of [d,r,p]){
  assert.equal(row.created,true);assert.equal(row.canExecute,false);assert.equal(row.hardwareVerified,false);
  assert.equal(row.deviceId,d.deviceId);assert.doesNotMatch(JSON.stringify(row),/runId|planId|authorization|token|PRIVATE/);
  const preview=call('preview',{pageId:row.pageId});
  assert.equal(preview.templateId,row.templateId);assert.equal(preview.modelValid,true);assert.equal(preview.canExecute,false);
 }
 const saved=plain(memory.state),layout=call('device_list');
 assert.deepEqual(layout.devices.map(t=>t.name),['MOSFET','样品 A']);
 assert.deepEqual(saved.pages.slice(0,2),original.pages);assert.deepEqual(saved.portMapping,original.portMapping);
 assert.equal(layout.routines.length,3);assert.equal(layout.pages.length,5);
 assert.deepEqual(layout.pages.filter(t=>t.routineId===d.routineId).map(t=>t.templateId),['transfer']);
 assert.deepEqual(layout.pages.filter(t=>t.routineId===r.routineId).map(t=>t.templateId),['pund','retention']);
 assert.equal(saved.routines.at(-1).loops,'3');assert.equal(saved.routines.at(-1).name,'读取');
 assert.equal(saved.pages.at(-1).name,'延迟检查');
 assert.equal(saved.activeDeviceId,d.deviceId);assert.equal(saved.activeRoutineId,r.routineId);assert.equal(saved.activeId,p.pageId);
 assert.equal(layout.revision,3);assert.equal(writes.length,3);
 memory.state=m.validate(saved);assert.deepEqual(call('device_list'),layout);
 assert.deepEqual(plain(flow.grantStatus()),before);assert.deepEqual(effects,[]);
});
test('explicit IDs win over active selection; aliases, foreign IDs, stale requests and unreviewed fields fail before saving',()=>{
 const {call,basis,memory,writes,effects}=fixture(),first=basis(),request={...first,templateId:'dc',name:'B'};
 const d=call('device_create',request);
 assert.throws(()=>call('device_create',request),/revision/);
 const current=basis(),before=JSON.stringify(memory.state),good={...current,routineId:'routine-1',templateId:'time'};
 for(const args of [{...good,tabId:'tab-B'},{...good,revision:0},{...good,revision:'1'},{...good,templateId:'iv'},
  {...good,templateId:'other'},{...good,templateId:'constructor'},{...good,templateId:'__proto__'},
  {...good,routineId:''},{...good,routineId:'routine-other'},{...good,deviceId:d.deviceId},
  {...good,grant:true},{...good,run:true},{...good,adjustments:{}},{...good,continueOnFinish:true},
  {...good,portMapping:{}},{...good,name:' '},{...good,name:'M'.repeat(65)},{...good,name:'x\nY'},null,[]])
  assert.throws(()=>call('page_create',args));
 for(const loops of [0,-1,1.5,10001,'3',null])assert.throws(()=>call('routine_create',{...current,deviceId:d.deviceId,templateId:'time',name:'x',loops}));
 assert.throws(()=>call('routine_create',{...current,deviceId:'device-foreign',templateId:'time',name:'x'}));
 memory.tab={id:'tab-B',history:{}};assert.throws(()=>call('page_create',good));
 memory.tab=null;assert.throws(()=>call('device_list'));assert.throws(()=>call('page_create',good));
 assert.equal(writes.length,1);assert.equal(JSON.stringify(memory.state),before);
 memory.tab={id:'tab-A',history:{}};
 const created=call('page_create',good);
 assert.equal(created.deviceId,'device-1');assert.equal(created.routineId,'routine-1');
 assert.equal(memory.state.activeDeviceId,'device-1');assert.deepEqual(effects,[]);
});
test('creation still rejects busy, running, saving, closing, connecting and uncertain states',()=>{
 const {call,basis,memory,options,effects,writes}=fixture(),original=JSON.stringify(memory.state);
 const normal=memory.status,valid=basis(),action=()=>call('device_create',{...valid,templateId:'dc',name:'X'});
 for(const patch of [{run:{running:true}},{run:{}},{closing:true},{saving:true},{shutdownUnknown:true},{shutdownUnknown:undefined},
  {connection:{phase:'connecting'}},{connection:{}},{connection:null}]){
  memory.status={...normal,...patch};assert.throws(action);
 }
 memory.status=normal;memory.busy=true;assert.throws(action);memory.busy=false;
 const read=options.editRevision;options.editRevision=()=>null;assert.throws(action);
 options.editRevision=read;options.save=undefined;assert.throws(action);
 assert.equal(JSON.stringify(memory.state),original);assert.deepEqual(effects,[]);assert.deepEqual(writes,[]);
});
test('only a Studio write invocation can create; no direct, resource, stale or unconfirmed edits',()=>{
 const {call,commands,basis,memory,options,writes,effects}=fixture();
 const request={...basis(),name:'A',templateId:'dc'},cmd=commands.get('dkts.device_create');
 for(const execution of [undefined,{},...['script','mcp-resource','studio-mcp-resource','plugin'].map(source=>({source,executionId:'cmd-test'})),
  {source:'studio-mcp'},{source:'studio-ai-agent',executionId:''}])assert.throws(()=>cmd.handler(request,execution));
 const read=options.editRevision;
 let n=0;options.editRevision=()=>++n===1?memory.revision:memory.revision+1;
 assert.throws(()=>call('device_create',request),/revision/);options.editRevision=read;
 options.save=()=>{};assert.throws(()=>call('device_create',request),/dkts_device_list/);
 assert.deepEqual(writes,[]);assert.deepEqual(effects,[]);
});
test('explicit duplicate names are rejected within the same parent, not across unrelated parents',()=>{
 const {call,basis,writes,effects}=fixture(),s=call('device_list');
 assert.throws(()=>call('device_create',{...basis(),name:' '+s.devices[0].name+' ',templateId:'dc'}),/name/);
 assert.throws(()=>call('routine_create',{...basis(),name:s.routines[0].name,deviceId:s.devices[0].id,templateId:'dc'}),/name/);
 assert.throws(()=>call('page_create',{...basis(),name:s.pages[0].name,routineId:s.routines[0].id,templateId:'dc'}),/name/);
 const added=call('device_create',{...basis(),name:'B',templateId:'time'});
 call('page_create',{...basis(),name:s.pages[0].name,routineId:added.routineId,templateId:'dc'});
 assert.equal(writes.length,2);assert.deepEqual(effects,[]);
});
test('pinned Agent filters write tools and rejects forged calls in read-only mode, including commands.run',async()=>{
 // Real host dispatch with a scripted, in-memory conversation. The VM has no
 // fetch, socket, OS bridge, account, file picker or measurement capability.
 const {methods,basis,commands,m,memory,writes,effects}=fixture({withCompiler:true}),kv=new Map();
 const {file}=require('../tools/dkds-source.cjs');
 const {createDomainCommandRuntime}=require(file('src/core/plugins/kernel/modules/commands/domain.js'));
 const runtime=createDomainCommandRuntime();
 let calls,offered,answers;
 const window={DKDSCapabilities:{localProxy:id=>id==='studio.workflow'?methods:null},
  DKDSPlugins:{commands:{run:(id,args,ctx)=>runtime.execute(commands.get(id),args,ctx)}},
  electronAPI:{agentGetSecret:()=> 'fixture-only',agentHttpJson:({body})=>{
   const replies=body.messages.filter(m=>m.role==='tool');
   if(!replies.length)offered=Array.from(body.tools,t=>t.function.name);
   else answers=Array.from(replies,r=>JSON.parse(r.content));
   const message=replies.length?{content:'done'}:{tool_calls:calls.map(([name,args],i)=>({
    type:'function',id:String(i),function:{name,arguments:JSON.stringify(args)}}))};
   return {ok:true,body:{choices:[{message}]}};
  }}};
 const localStorage={getItem:k=>kv.get(k),setItem:(k,v)=>kv.set(k,v)};
 for(const script of ['host/automation-data-policy','host/studio-kernel-runtime','services/connectivity-runtime']){
  const js=fs.readFileSync(file('src/core/'+script+'.js'),'utf8');
  vm.runInNewContext(js,{window,localStorage,structuredClone,performance},{filename:script});
 }
 const command=window.DKDSKernel.get('commands.run').mcpName;
 const agent=window.DKDSConnectivity.agent,run=accessMode=>agent.run('offline',{accessMode,presetId:'custom',
  model:'fixture',endpoint:'https://fixture.invalid',maxToolRounds:2});
 const payload={...basis(),name:'Sample',templateId:'dc'};
 calls=[['dkts_device_list',{}],['dkts_device_create',payload],['dkts_routine_create',{...payload,deviceId:'device-1'}],
  ['dkts_page_create',{...payload,routineId:'routine-1'}],[command,{id:'dkts.device_create',payload}]];
 const read=await run('read-only');
 assert.ok(offered.includes('dkts_device_list'));
 for(const [name] of calls.slice(1))assert.ok(!offered.includes(name),name);
 assert.deepEqual(Array.from(read.audit,x=>x.ok),[true,false,false,false,false]);
 assert.equal(answers[0].devices.length,1);
 for(const denied of answers.slice(1))assert.match(denied.error,/只读/);
 assert.deepEqual(writes,[]);
 const begin={...basis(),pageId:'page-1'},cancel={...basis(),simulationId:'fixture-not-a-task'};
 calls=[['dkts_page_clone',begin],[command,{id:'dkts.page_clone',payload:begin}]];
 const deniedClones=await run('read-only');
 for(const [name] of calls)assert.ok(!offered.includes(name),name);
 assert.deepEqual(Array.from(deniedClones.audit,x=>x.ok),[false,false]);
 for(const answer of answers)assert.match(answer.error,/只读/);
 assert.equal(runtime.history({commandId:'dkts.page_clone'}).length,0);
 const renamePayload={...begin,name:'Gate 1'};
 calls=[['dkts_page_rename',renamePayload],[command,{id:'dkts.page_rename',payload:renamePayload}]];
 const deniedNames=await run('read-only');
 for(const [name] of calls)assert.ok(!offered.includes(name),name);
 assert.deepEqual(Array.from(deniedNames.audit,x=>x.ok),[false,false]);
 for(const answer of answers)assert.match(answer.error,/只读/);
 assert.equal(runtime.history({commandId:'dkts.page_rename'}).length,0);
 const movePayload={...begin,routineId:'routine-1',anchorPageId:'page-2',position:'after'};
 calls=[['dkts_routine_reorder',movePayload],[command,{id:'dkts.routine_reorder',payload:movePayload}]];
 const deniedMoves=await run('read-only');
 for(const [name] of calls)assert.ok(!offered.includes(name),name);
 assert.deepEqual(Array.from(deniedMoves.audit,x=>x.ok),[false,false]);
 for(const answer of answers)assert.match(answer.error,/只读/);
 assert.equal(runtime.history({commandId:'dkts.routine_reorder'}).length,0);
 const loopPayload={...basis(),routineId:'routine-1',loops:4};
 calls=[['dkts_routine_edit',loopPayload],[command,{id:'dkts.routine_edit',payload:loopPayload}]];
 const deniedLoops=await run('read-only');
 for(const [name] of calls)assert.ok(!offered.includes(name),name);
 assert.deepEqual(Array.from(deniedLoops.audit,x=>x.ok),[false,false]);
 for(const answer of answers)assert.match(answer.error,/只读/);
 assert.equal(runtime.history({commandId:'dkts.routine_edit'}).length,0);
 assert.deepEqual(writes,[]);assert.deepEqual(effects,[]);
 calls=[['dkts_offline_simulation_begin',begin],['dkts_offline_simulation_cancel',cancel],
  [command,{id:'dkts.offline_simulation_begin',payload:begin}],[command,{id:'dkts.offline_simulation_cancel',payload:cancel}]];
 const blocked=await run('read-only');
 assert.ok(offered.includes('dkts_offline_simulation_status'));
 for(const [name] of calls)assert.ok(!offered.includes(name),name);
 assert.deepEqual(Array.from(blocked.audit,x=>x.ok),[false,false,false,false]);
 for(const answer of answers)assert.match(answer.error,/只读/);
 for(const action of ['begin','cancel'])assert.equal(runtime.history({commandId:'dkts.offline_simulation_'+action}).length,0);
 assert.deepEqual(writes,[]);assert.deepEqual(effects,[]);
 calls=[['dkts_device_create',payload],['dkts_preview',{pageId:'page-3'}]];
 const write=await run('full');
 assert.ok(offered.includes('dkts_device_create'));
 assert.deepEqual(Array.from(write.audit,x=>x.ok),[true,true]);
 assert.equal(writes.length,1);assert.equal(answers[1].canExecute,false);assert.equal(answers[1].modelValid,true);
 const receipt=runtime.history({commandId:'dkts.device_create'})[0];
 assert.equal(receipt.executionId,answers[0].executionId);assert.equal(receipt.source,'studio-ai-agent');
 assert.deepEqual(plain(receipt.parameters),{tabId:'tab-A',revision:0,templateId:'dc',operation:'device_create',offline:true});
 assert.equal(receipt.destructive,true);assert.equal(receipt.replayable,false);
 const selected={...basis(),pageId:answers[0].pageId};
 calls=[['dkts_offline_routine_compile',{...basis(),routineId:answers[0].routineId}]];
 const planned=await run('read-only');
 assert.ok(offered.includes('dkts_offline_routine_compile'));
 assert.deepEqual(Array.from(planned.audit,x=>x.ok),[true]);
 assert.equal(answers[0].compiled,true);assert.equal(answers[0].totalPoints,11);assert.equal(answers[0].canExecute,false);
 assert.equal(writes.length,1);assert.deepEqual(effects,[]);

 const savedState=memory.state,savedRevision=memory.revision;
 memory.state=m.add(memory.state,'pund','routine-1');memory.revision++;
 const diagnostic={...basis(),routineId:'routine-1',diagnoseAll:true};
 calls=[['dkts_offline_routine_compile',diagnostic],['dkts_offline_routine_compile',{...diagnostic,diagnoseAll:'true'}]];
 const checked=await run('read-only');
 assert.deepEqual(Array.from(checked.audit,x=>x.ok),[true,false]);
 assert.equal(answers[0].compiled,false);assert.deepEqual(Array.from(answers[0].issues,x=>x.stageIndex),[2,3]);
 assert.ok(answers[0].issues.every(x=>x.code==='UNSUPPORTED'&&x.path==='templateId'));
 assert.deepEqual(plain(answers[0].issue),plain(answers[0].issues[0]));
 assert.ok(!Object.hasOwn(answers[0],'totalPoints')&&!Object.hasOwn(answers[0],'stages'));
 const event=runtime.history({commandId:'dkts.offline_routine_compile'}).find(row=>row.arguments.diagnoseAll===true);
 assert.equal(event.source,'studio-ai-agent');assert.equal(event.destructive,false);assert.equal(event.replayable,false);
 assert.equal(event.outputs.length,0);assert.equal(memory.revision,savedRevision+1);
 memory.state=savedState;memory.revision=savedRevision;
 assert.equal(writes.length,1);assert.deepEqual(effects,[]);
 calls=[['dkts_page_clone',selected]];
 const clone=await run('full');
 assert.ok(offered.includes('dkts_page_clone'));
 assert.deepEqual(Array.from(clone.audit,x=>x.ok),[true]);
 assert.equal(writes.length,2);assert.equal(answers[0].pageId,'page-4');assert.equal(answers[0].sourcePageId,'page-3');
 const cloned=runtime.history({commandId:'dkts.page_clone'})[0];
 assert.equal(cloned.executionId,answers[0].executionId);assert.equal(cloned.source,'studio-ai-agent');
 assert.deepEqual(plain(cloned.parameters),{...selected,operation:'page_clone',offline:true});
 assert.equal(cloned.destructive,true);assert.equal(cloned.replayable,false);
 const rename={...basis(),pageId:selected.pageId,name:'Gate A'};
 calls=[['dkts_page_rename',rename]];
 const renamed=await run('full');
 assert.ok(offered.includes('dkts_page_rename'));
 assert.deepEqual(Array.from(renamed.audit,x=>x.ok),[true]);assert.equal(writes.length,3);
 assert.equal(answers[0].pageId,selected.pageId);assert.equal(answers[0].name,rename.name);
 const changed=runtime.history({commandId:'dkts.page_rename'})[0];
 assert.equal(changed.executionId,answers[0].executionId);assert.equal(changed.source,'studio-ai-agent');
 assert.deepEqual(plain(changed.parameters),{tabId:rename.tabId,revision:rename.revision,pageId:rename.pageId,operation:'page_rename',offline:true});
 assert.equal(changed.destructive,true);assert.equal(changed.replayable,false);
 const move={...movePayload,...basis()};
 calls=[['dkts_routine_reorder',move]];
 const moved=await run('full');
 assert.ok(offered.includes('dkts_routine_reorder'));
 assert.deepEqual(Array.from(moved.audit,x=>x.ok),[true]);assert.equal(writes.length,4);
 assert.deepEqual(Array.from(answers[0].pageIds),['page-2','page-1']);
 const audit=runtime.history({commandId:'dkts.routine_reorder'})[0];
 assert.equal(audit.executionId,answers[0].executionId);assert.equal(audit.source,'studio-ai-agent');
 assert.deepEqual(plain(audit.parameters),{...move,operation:'routine_reorder',offline:true});
 assert.equal(audit.destructive,true);assert.equal(audit.replayable,false);
 const edit={...loopPayload,...basis()};
 calls=[['dkts_routine_edit',edit]];
 const edited=await run('full');
 assert.ok(offered.includes('dkts_routine_edit'));
 assert.deepEqual(Array.from(edited.audit,x=>x.ok),[true]);assert.equal(writes.length,5);
 assert.equal(answers[0].loops,4);assert.equal(answers[0].previousLoops,1);
 const loopReceipt=runtime.history({commandId:'dkts.routine_edit'})[0];
 assert.deepEqual(plain(loopReceipt.parameters),{...edit,operation:'routine_edit',offline:true});
 assert.equal(loopReceipt.executionId,answers[0].executionId);assert.equal(loopReceipt.source,'studio-ai-agent');
 assert.equal(loopReceipt.destructive,true);assert.equal(loopReceipt.replayable,false);
 assert.deepEqual(effects,[]);
});
test('domain audit parameters are captured before the first save; a capture failure cannot mutate state',async()=>{
 const {commands,writes,effects,basis,options}=fixture();
 const {file}=require('../tools/dkds-source.cjs');
 const {createDomainCommandRuntime}=require(file('src/core/plugins/kernel/modules/commands/domain.js'));
 const runtime=createDomainCommandRuntime(),row=commands.get('dkts.device_create');
 assert.ok(row,'not registered: dkts.device_create');
 const policy=row.meta.domainCommand;
 const request={...basis(),name:'Sample',templateId:'dc'},ctx={source:'studio-mcp'};
 const capture=policy.parameters,save=options.save,order=[];
 policy.parameters=()=>{throw Error('audit unavailable');};
 await assert.rejects(runtime.execute(row,request,ctx),/audit unavailable/);
 assert.equal(writes.length,0);
 policy.parameters=args=>{order.push('audit');return capture(args);};
 options.save=(...args)=>{order.push('save');return save(...args);};
 await runtime.execute(row,request,ctx);
 assert.deepEqual(order,['audit','save']);assert.equal(writes.length,1);assert.deepEqual(effects,[]);
});
test('template defaults match the UI for all built-in kinds, including derived families; shared ports cannot be remapped',()=>{
 const {call,basis,m,memory,writes,effects}=fixture(),first=JSON.stringify(memory.state);
 for(const id of ['dualgate','dualgate-sync']){
  for(const [key,parent] of [['device_create',{name:'new'}],['routine_create',{deviceId:'device-1',name:'new'}],['page_create',{routineId:'routine-1'}]])
   assert.throws(()=>call(key,{...basis(),...parent,templateId:id}),/portMapping/);
 }
 assert.equal(JSON.stringify(memory.state),first);assert.deepEqual(writes,[]);
 const mapped=m.editDcBody(memory.state,'SMU3');
 const all=call('test_types').templates;
 assert.deepEqual(plain(all.map(x=>x.id).sort()),plain(m.KINDS.filter(x=>x.id!=='iv').map(x=>x.id).sort()));
 for(const id of ['pmu-smu-hybrid','pmu-smu-interleave'])assert.ok(all.some(row=>row.id===id));
 for(const {id,planOnly} of all){
  memory.state=mapped;
  const page=call('page_create',{...basis(),routineId:'routine-1',templateId:id});
  assert.deepEqual(plain(memory.state),plain(m.add(mapped,id,'routine-1')));
  const expected=plain(memory.state.pages.at(-1));
  assert.equal(call('preview',{pageId:page.pageId}).canExecute,false);
  assert.equal(page.templateId,id);assert.equal(page.planOnly,planOnly);
  if(planOnly)assert.equal(call('preview',{pageId:page.pageId}).issue.code,'PLAN_ONLY');
  for(const [key,parent] of [['device_create',{}],['routine_create',{deviceId:'device-1'}]]){
   memory.state=mapped;
   const row=call(key,{...basis(),...parent,name:'Seed',templateId:id});
   const seeded=plain(memory.state.pages.at(-1));
   // The existing page of this kind can add a numeric suffix in routine-1.
   assert.deepEqual(seeded,{...expected,name:seeded.name,routineId:row.routineId});
   assert.equal(memory.state.pages.length,mapped.pages.length+1);
   assert.deepEqual(plain(memory.state.pages.slice(0,-1)),plain(mapped.pages));
   assert.equal(call('preview',{pageId:row.pageId}).templateId,id);
  }
 }
 assert.equal(writes.length,all.length*3);assert.deepEqual(effects,[]);
});
test('the last page slot supports exactly one requested seed; exceeding capacity leaves no orphan container',()=>{
 const {call,basis,m,memory,effects,writes}=fixture();
 const s=plain(memory.state);s.pages=Array.from({length:127},(_,i)=>({...s.pages[0],id:'page-'+(i+1),name:'T '+(i+1)}));
 s.sequence=127;memory.state=m.validate(s);
 const created=call('device_create',{...basis(),templateId:'dc',name:'last'});
 assert.equal(created.pageId,'page-128');assert.equal(memory.state.pages.length,128);
 const before=JSON.stringify(memory.state);
 assert.throws(()=>call('device_create',{...basis(),name:'overflow',templateId:'time'}));
 assert.throws(()=>call('routine_create',{...basis(),deviceId:created.deviceId,name:'overflow',templateId:'time'}));
 assert.throws(()=>call('page_create',{...basis(),routineId:created.routineId,templateId:'time'}));
 assert.equal(JSON.stringify(memory.state),before);assert.equal(writes.length,1);assert.deepEqual(effects,[]);
});
test('unchanged editor calls still seed both DC and time on new devices and routines',()=>{
 const {m}=fixture();
 for(const state of [m.addDevice(m.initial()),m.addRoutine(m.initial(),'device-1')]){
  assert.deepEqual(Array.from(state.pages,p=>p.kind),['dc','time','dc','time']);
  assert.equal(state.activeId,'page-3');assert.equal(state.activeRoutineId,'routine-2');
 }
});

test('Copy test and Copy routine retain each stored template and only canonical stress inputs',()=>{
 const {m}=fixture(),templates=m.KINDS.filter(k=>k.id!=='iv'),lost=[];
 for(const {id} of templates){
  let s=m.addDevice(m.initial(),id),page=s.pages.find(p=>p.id===s.activeId);
  if(page.stress)s=m.editStress(s,page.id,{...page.stress,bias:{G:'-1.7',S:'0',D:'0.25'},limitA:'1.5E-4',
   firstS:'1.25',lastS:'65',points:'5',spacing:'linear',initial:'off',monitor:'D',monitorPoints:'9'});
  page=s.pages.find(p=>p.id===s.activeId);
  const stored=plain(page),before=plain(s);
  for(const kind of ['test','routine']){
   const out=m.duplicateSetup(s,kind,kind==='test'?page.id:page.routineId,'1');
   const copy=out.pages.find(p=>p.id===out.activeId);
   assert.notEqual(copy.id,stored.id);assert.equal(out.pages.length,before.pages.length+1);
   assert.equal(copy.routineId===stored.routineId,kind==='test');
   if(m.templateOf(copy)!==id||JSON.stringify(copy.stress)!==JSON.stringify(stored.stress)){lost.push(kind+':'+id);continue;}
   const expected={...stored,id:copy.id,name:kind==='test'?stored.name+' (2)':stored.name,routineId:copy.routineId};
   assert.deepEqual(plain(copy),expected);
   if(copy.stress)copy.stress.bias.G='0';
   assert.deepEqual(plain(s),before);
  }
 }
 for(const id of ['pmu-smu-hybrid','pmu-smu-interleave'])assert.ok(templates.some(row=>row.id===id));
 assert.deepEqual(lost,[]);
});
test('page_clone adds one same-routine configuration after the saved source, without carrying runtime state',()=>{
 const {call,basis,m,memory,effects,writes}=fixture(),all=call('test_types').templates;
 for(const {id,planOnly} of all){
  const s=m.addDevice(m.initial(),id);
  const original=s.pages.find(p=>p.id===s.activeId),source=plain(original);
  // An inactive page in another device; the only argument is its saved ID and the current cursor.
  Object.assign(original,{runId:'private-run',grant:'private-grant',sessionId:'private-session',data:[123],handle:'private-handle'});
  memory.state=m.select(s,'page-1');
  const before=plain(memory.state),cursor=basis(),pageId=source.id;
  const copy=call('page_clone',{...cursor,pageId});
  assert.equal(copy.created,true);assert.equal(copy.sourcePageId,pageId);assert.notEqual(copy.pageId,pageId);
  assert.equal(copy.revision,cursor.revision+1);assert.equal(copy.tabId,cursor.tabId);
  assert.equal(copy.templateId,id);assert.equal(copy.planOnly,planOnly);assert.equal(copy.kind,source.kind);
  assert.equal(copy.canExecute,false);assert.equal(copy.hardwareVerified,false);
  assert.equal(copy.deviceId,s.activeDeviceId);assert.equal(copy.routineId,source.routineId);
  const p=memory.state.pages.at(-1);
  assert.deepEqual(plain(p),{...source,name:source.name+' (2)',id:copy.pageId});
  assert.deepEqual(plain(memory.state.pages.slice(0,-1)),before.pages);
  assert.deepEqual(plain(memory.state.portMapping),before.portMapping);
  assert.equal(JSON.stringify(copy).includes('private-'),false);
  assert.equal(call('preview',{pageId:copy.pageId}).templateId,id);
 }
 assert.deepEqual(plain(all.map(x=>x.id).sort()),plain(m.KINDS.filter(x=>x.id!=='iv').map(x=>x.id).sort()));
 assert.equal(writes.length,all.length);assert.deepEqual(effects,[]);
});
test('page_clone is a bounded, non-replayable Studio write, never an unconstrained page import',()=>{
 const {call,basis,memory,methods,commands,writes,effects,m}=fixture();
 const spec=methods.tools().find(t=>t.id==='dkts.page_clone'),cmd=commands.get('dkts.page_clone');
 assert.equal(spec?.readOnly,false);assert.deepEqual(plain(spec.inputSchema.required),['tabId','revision','pageId']);
 assert.equal(spec.inputSchema.additionalProperties,false);
 assert.equal(cmd.meta.domainCommand.replayable,false);assert.equal(cmd.meta.domainCommand.destructive,true);
 const req={...basis(),pageId:'page-1'},before=plain(memory.state);
 for(const args of [null,[],{},...['tabId','revision','pageId'].map(k=>Object.fromEntries(Object.entries(req).filter(([key])=>key!==k))),
   ...[{revision:'0'},{tabId:'different'},{pageId:'missing'},{pageId:1},{count:2},{name:'rename'},{templateId:'pulse'},
    {routineId:'routine-1'},{grant:true},{run:true},{ticket:'id'},{page:before.pages[0]}].map(extra=>({...req,...extra}))])
   assert.throws(()=>call('page_clone',args));
 for(const execution of [undefined,{source:'studio-mcp'},{source:'studio-mcp-resource',executionId:'id'},{source:'script',executionId:'id'}])
  assert.throws(()=>cmd.handler(req,execution));
 const normal=memory.status;
 for(const patch of [{shutdownUnknown:true},{run:{running:true}},{connection:{phase:'connected'}},{saving:true},{closing:true},{connection:{}}]){
  memory.status={...normal,...patch};assert.throws(()=>call('page_clone',req));
 }
 memory.status=normal;memory.busy=true;assert.throws(()=>call('page_clone',req));memory.busy=false;
 assert.deepEqual(plain(memory.state),before);assert.deepEqual(writes,[]);
 const a=call('page_clone',req);
 assert.throws(()=>call('page_clone',req),/revision/);
 const b=call('page_clone',{...basis(),pageId:req.pageId});
 assert.deepEqual(memory.state.pages.map(p=>p.id).join(','),['page-1',b.pageId,a.pageId,'page-2'].join(','));
 assert.equal(memory.state.pages[1].name,before.pages[0].name+' (3)');
 memory.state=m.duplicateSetup(memory.state,'test','page-1',124);
 assert.equal(memory.state.pages.length,128);
 assert.throws(()=>call('page_clone',{...basis(),pageId:req.pageId}),/128/);
 assert.equal(writes.length,2);assert.deepEqual(effects,[]);
});
test('page_rename preserves selection and every saved non-name field for all built-in templates',()=>{
 const {call,m,memory,basis,writes,effects}=fixture(),all=call('test_types').templates;
 for(const {id} of all){
  const original=m.addDevice(m.initial(),id),pageId=original.activeId;
  memory.state=m.validate(m.select(original,'page-2'));
  const expected=plain(memory.state),p=expected.pages.find(row=>row.id===pageId);
  const prev=p.name,name='应力 '+id+' 🧪',cursor=basis();
  const out=call('page_rename',{...cursor,pageId,name:' '+name+' '});
  assert.equal(out.renamed,true);assert.equal(out.name,name);assert.equal(out.pageId,pageId);
  assert.equal(out.revision,cursor.revision+1);assert.equal(out.tabId,cursor.tabId);
  assert.equal(out.routineId,p.routineId);assert.equal(out.deviceId,original.activeDeviceId);
  assert.equal(out.templateId,id);assert.equal(out.hardwareVerified,false);assert.equal(out.canExecute,false);
  assert.equal(out.created,undefined);assert.ok(!JSON.stringify(out).includes('PRIVATE-'));
  p.name=name;assert.deepEqual(plain(memory.state),expected);
  assert.equal(call('preview',{pageId}).templateId,id);
  assert.throws(()=>call('page_rename',{...cursor,pageId,name:prev}),/revision/);
 }
 assert.deepEqual(plain(all.map(x=>x.id).sort()),plain(m.KINDS.filter(x=>x.id!=='iv').map(x=>x.id).sort()));
 assert.equal(writes.length,all.length);assert.deepEqual(effects,[]);
});
test('page_rename refuses invalid cursors, unsupported fields, empty/no-op/duplicate names, busy and untrusted calls',()=>{
 const {m,memory,basis,call,commands,methods,writes,effects}=fixture(),op=commands.get('dkts.page_rename');
 const spec=methods.tools().find(t=>t.id==='dkts.page_rename');
 assert.equal(spec?.readOnly,false);assert.equal(spec.inputSchema.additionalProperties,false);
 assert.deepEqual(plain(spec.inputSchema.required),['tabId','revision','pageId','name']);
 assert.equal(op.meta.domainCommand.destructive,true);assert.equal(op.meta.domainCommand.replayable,false);
 const req={...basis(),pageId:'page-1',name:'Gate A'},before=plain(memory.state);
 for(const name of ['',null,{},false,1,'   ','A\nB','A\u0000','A\u2028B','A\u2029B','\ud800','x'.repeat(65),
  before.pages[0].name,' '+before.pages[1].name+' '])assert.throws(()=>call('page_rename',{...req,name}));
 for(const args of [null,[],{},...Object.keys(req).map(k=>Object.fromEntries(Object.entries(req).filter(([p])=>p!==k))),
  ...[{revision:'0'},{revision:1},{tabId:'other'},{pageId:'gone'},{pageId:1},{deviceId:'device-1'},
   {routineId:'routine-1'},{templateId:'dc'},{page:{}},{note:'x'},{run:true},{grant:true},{renamePageId:'page-2'}].map(extra=>({...req,...extra}))])
  assert.throws(()=>call('page_rename',args));
 for(const execution of [undefined,{source:'studio-mcp'},{source:'studio-mcp-resource',executionId:'id'},{source:'script',executionId:'id'}])
  assert.throws(()=>op.handler(req,execution));
 const normal=memory.status;
 for(const patch of [{shutdownUnknown:true},{run:{running:true}},{connection:{phase:'connected'}},{saving:true},{closing:true},{connection:{}}]){
  memory.status={...normal,...patch};assert.throws(()=>call('page_rename',req));
 }
 memory.status=normal;memory.busy=true;assert.throws(()=>call('page_rename',req));memory.busy=false;
 assert.deepEqual(plain(memory.state),before);assert.deepEqual(writes,[]);assert.deepEqual(effects,[]);
 // Same name in a different routine is allowed, including when no slot remains.
 memory.state=m.addDevice(memory.state,'dc');const pageId=memory.state.activeId;
 memory.state=m.duplicateSetup(memory.state,'test','page-1',125);
 assert.equal(memory.state.pages.length,128);
 const long='X'.repeat(64);
 assert.equal(call('page_rename',{...basis(),pageId,name:long}).name,long);
 assert.equal(call('page_rename',{...basis(),pageId,name:before.pages[0].name}).pageId,pageId);
 assert.equal(memory.state.pages.length,128);assert.equal(writes.length,2);assert.deepEqual(effects,[]);
});
test('numbered test/routine copies retain the longest complete Unicode prefix at 1/2/3 digit boundaries',()=>{
 const {m}=fixture(),failures=[];
 const prefix=(name,limit)=>{
  let text='';
  for(const codePoint of name){
   if(text.length+codePoint.length>limit)break;
   text+=codePoint;
  }
  return text;
 };
 for(const kind of ['test','routine']){
  for(const n of [2,10,100]){
   const end=64-(' ('+n+')').length,name='样'.repeat(end-1)+'🧪A';
   const s=m.remove(m.initial(),'page-2');
   const row=(kind==='test'?s.pages:s.routines)[0];
   row.name=name;
   const out=m.duplicateSetup(s,kind,row.id,n-1),items=kind==='test'?out.pages:out.routines;
   assert.equal(row.name,name);assert.equal(items.length,n);
   assert.equal(new Set(items.map(p=>p.name)).size,n);assert.equal(items[0].name,name);
   for(let i=1;i<n;i++){
    const suffix=' ('+(i+1)+')',expected=prefix(name,64-suffix.length)+suffix;
    if(items[i].name!==expected)failures.push(kind+':'+n+':'+(i+1));
    assert.ok(items[i].name.length<=64);
   }
   assert.deepEqual(plain(m.validate(plain(out))),plain(out));
  }
 }
 assert.deepEqual(failures,[]);
});
test('AI copies skip occupied shortened names without corrupting the stored original',()=>{
 const {call,memory,basis,writes,effects}=fixture(),name='X'.repeat(59)+'🧪';
 const source=call('page_create',{...basis(),routineId:'routine-1',templateId:'dc',name});
 const occupied=call('page_create',{...basis(),routineId:'routine-1',templateId:'time',name:'X'.repeat(59)+' (2)'});
 const copy=call('page_clone',{...basis(),pageId:source.pageId});
 const get=id=>memory.state.pages.find(p=>p.id===id).name;
 assert.equal(get(source.pageId),name);assert.equal(get(occupied.pageId),'X'.repeat(59)+' (2)');
 assert.equal(get(copy.pageId),'X'.repeat(59)+' (3)');
 assert.equal(writes.length,3);assert.deepEqual(effects,[]);
});

test('routine_reorder moves one saved page relative to another, preserving interleaved slots, loops, selection and all settings',()=>{
 const {call,basis,m,memory,effects,writes,flow}=fixture(),beforeAuth=plain(flow.grantStatus());
 let s=m.addDevice(m.initial(),'dc');
 s=m.add(s,'output','routine-1');s=m.add(s,'time','routine-2');s=m.add(s,'retention','routine-1');
 memory.state=m.validate(m.select(m.setRoutineLoops(s,'routine-1','7'),'page-3'));
 assert.deepEqual(plain(memory.state.pages).map(p=>p.id),['page-1','page-2','page-3','page-4','page-5','page-6']);
 const cases=[
  ['page-1','page-6','after',['page-2','page-4','page-6','page-1']],
  ['page-6','page-2','before',['page-6','page-2','page-4','page-1']],
  ['page-2','page-4','after',['page-6','page-4','page-2','page-1']],
  ['page-1','page-4','before',['page-6','page-1','page-4','page-2']]
 ];
 for(const [pageId,anchorPageId,position,pageIds] of cases){
  const cursor=basis(),request={...cursor,routineId:'routine-1',pageId,anchorPageId,position};
  const expected=m.reorderTests(memory.state,request.routineId,pageIds),original=plain(memory.state);
  const receipt=call('routine_reorder',request);
  assert.equal(receipt.reordered,true);assert.equal(receipt.futureRunsOnly,true);
  assert.equal(receipt.canExecute,false);assert.equal(receipt.hardwareVerified,false);
  assert.equal(receipt.revision,cursor.revision+1);assert.equal(receipt.tabId,cursor.tabId);
  assert.equal(receipt.deviceId,'device-1');assert.equal(receipt.routineId,'routine-1');
  assert.equal(receipt.pageId,pageId);assert.equal(receipt.anchorPageId,anchorPageId);assert.equal(receipt.position,position);
  assert.deepEqual(receipt.pageIds,pageIds);assert.doesNotMatch(JSON.stringify(receipt),/runId|planId|token|grant|PRIVATE/);
  const saved=plain(memory.state);
  assert.deepEqual(saved,plain(expected));assert.equal(receipt.started,false);
  const byId=new Map(original.pages.map(p=>[p.id,p]));
  let index=0;
  original.pages=original.pages.map(p=>p.routineId===request.routineId?byId.get(pageIds[index++]):p);
  assert.deepEqual(saved,original);
  assert.throws(()=>call('routine_reorder',request),/revision/);
 }
 assert.equal(writes.length,4);assert.deepEqual(plain(flow.grantStatus()),beforeAuth);assert.deepEqual(effects,[]);
});
test('routine_reorder rejects changes outside the saved routine, ineffective moves and stale or untrusted requests',()=>{
 const {m,memory,basis,call,commands,methods,writes,effects}=fixture(),op=commands.get('dkts.routine_reorder');
 const spec=methods.tools().find(t=>t.id==='dkts.routine_reorder');
 assert.equal(spec?.readOnly,false);assert.equal(spec.inputSchema.additionalProperties,false);
 assert.deepEqual(plain(spec.inputSchema.required),['tabId','revision','routineId','pageId','anchorPageId','position']);
 assert.equal(op.meta.domainCommand.destructive,true);assert.equal(op.meta.domainCommand.replayable,false);
 memory.state=m.addDevice(m.initial(),'transfer');
 const req={...basis(),routineId:'routine-1',pageId:'page-1',anchorPageId:'page-2',position:'after'},before=plain(memory.state);
 for(const args of [null,[],{},...Object.keys(req).map(k=>Object.fromEntries(Object.entries(req).filter(([p])=>p!==k))),
  ...[{revision:'0'},{revision:1},{tabId:'other'},{pageId:1},{pageId:'missing'},{pageId:'page-3'},{routineId:'routine-2'},
   {routineId:'missing'},{pageId:'page-2'},{anchorPageId:'missing'},{anchorPageId:'page-3'},{anchorPageId:1},
   {position:'before'},{position:'last'},{position:1},{order:['page-2','page-1']},{index:2},{delete:true},{loops:2},
   {deviceId:'device-2'},{name:'new'},{run:true},{grant:true},{ticket:'token'}].map(extra=>({...req,...extra}))])
  assert.throws(()=>call('routine_reorder',args));
 for(const execution of [undefined,{source:'studio-mcp'},{source:'studio-mcp-resource',executionId:'id'},{source:'script',executionId:'id'}])
  assert.throws(()=>op.handler(req,execution));
 const normal=memory.status;
 for(const patch of [{shutdownUnknown:true},{run:{running:true}},{connection:{phase:'connected'}},{saving:true},{closing:true},{connection:{}}]){
  memory.status={...normal,...patch};assert.throws(()=>call('routine_reorder',req));
 }
 memory.status=normal;memory.busy=true;assert.throws(()=>call('routine_reorder',req));memory.busy=false;
 assert.deepEqual(plain(memory.state),before);assert.deepEqual(writes,[]);assert.deepEqual(effects,[]);
 memory.state=m.duplicateSetup(m.initial(),'test','page-2',126);
 const last=memory.state.pages.at(-1).id;
 assert.equal(call('routine_reorder',{...req,anchorPageId:last}).pageIds.at(-1),'page-1');
 assert.equal(memory.state.pages.length,128);assert.equal(writes.length,1);assert.deepEqual(effects,[]);
});

test('routine_edit changes only the saved loop count via the same model as the menu and preserves inactive selections',()=>{
 const {call,basis,m,memory,commands,methods,effects,writes,flow}=fixture();
 const id='dkts.routine_edit',spec=methods.tools().find(r=>r.id===id),domain=commands.get(id)?.meta.domainCommand;
 assert.ok(spec,'missing routine_edit');assert.equal(spec.readOnly,false);
 assert.equal(domain.destructive,true);assert.equal(domain.replayable,false);
 assert.equal(spec.inputSchema.additionalProperties,false);
 assert.deepEqual(plain(spec.inputSchema.required),['tabId','revision','routineId','loops']);
 assert.deepEqual(plain(spec.inputSchema.properties.loops),{type:'integer',minimum:1,maximum:10000});
 assert.deepEqual(plain(domain.inputSchema),plain(spec.inputSchema));assert.match(methods.guide(),/dkts_routine_edit/);
 const original=m.addDevice(m.initial(),'transfer');memory.state=m.validate(original);
 assert.equal(memory.state.activeRoutineId,'routine-2');
 memory.state.routines[0].name='PRIVATE-Routine';memory.state.pages[0].note='PRIVATE-Note';
 const initial=plain(memory.state),grant=plain(flow.grantStatus());
 for(const loops of [3,10000,1]){
  const cursor=basis(),target={...cursor,routineId:'routine-1',loops},before=plain(memory.state);
  const previousLoops=Number(before.routines[0].loops),expected=m.setRoutineLoops(memory.state,target.routineId,String(loops));
  const result=call('routine_edit',target);
  assert.deepEqual(result,{...cursor,revision:cursor.revision+1,executionId:'cmd-fixture',deviceId:'device-1',
   routineId:target.routineId,previousLoops,loops,edited:true,futureRunsOnly:true,started:false,hardwareVerified:false,canExecute:false});
  assert.doesNotMatch(JSON.stringify(result),/runId|planId|grant|token|PRIVATE/);
  before.routines[0].loops=String(loops);
  assert.deepEqual(plain(memory.state),before);assert.deepEqual(before,plain(expected));
  assert.equal(call('device_list').routines[0].loops,String(loops));
  assert.throws(()=>call('routine_edit',target),/revision/);assert.deepEqual(plain(memory.state),before);
 }
 assert.deepEqual(plain(memory.state),initial);assert.deepEqual(plain(flow.grantStatus()),grant);
 assert.equal(writes.length,3);assert.deepEqual(effects,[]);
});
test('routine_edit refuses coercion, ineffective changes, stale cursors, concurrent hardware activity and arbitrary edits',()=>{
 const {call,basis,commands,memory,effects,writes,options}=fixture();
 const op=commands.get('dkts.routine_edit');assert.ok(op,'missing routine_edit');
 const req={...basis(),routineId:'routine-1',loops:4},before=plain(memory.state);
 for(const args of [null,[],{},...Object.keys(req).map(k=>Object.fromEntries(Object.entries(req).filter(([n])=>n!==k))),
   ...[1,0,-1,10001,1.2,'4',true,null,[],{},NaN,Infinity,undefined].map(loops=>({...req,loops})),
   ...[{tabId:'other'},{revision:'0'},{revision:1},{routineId:1},{routineId:''},{routineId:'other'},
    {run:true},{grant:true},{settings:{}},{pageId:'page-1'},{deviceId:'device-1'},{name:'other'},{order:[]}].map(extra=>({...req,...extra}))])
   assert.throws(()=>call('routine_edit',args));
 for(const execution of [undefined,{source:'studio-mcp'},{source:'studio-mcp-resource',executionId:'id'},{source:'script',executionId:'id'}])
  assert.throws(()=>op.handler(req,execution));
 const normal=memory.status;
 for(const patch of [{shutdownUnknown:true},{run:{running:true}},{saving:true},{closing:true},{connection:{phase:'connected'}},{connection:{}}]){
  memory.status={...normal,...patch};assert.throws(()=>call('routine_edit',req));
 }
 memory.status=normal;memory.busy=true;assert.throws(()=>call('routine_edit',req));memory.busy=false;
 let reads=0;options.editRevision=()=>reads++;
 assert.throws(()=>call('routine_edit',req),/revision/);
 options.editRevision=()=>0;options.save=()=>{};
 assert.throws(()=>call('routine_edit',req),/dkts_device_list/);
 assert.deepEqual(plain(memory.state),before);assert.deepEqual(writes,[]);assert.deepEqual(effects,[]);
});

test('a disconnected session never reports active output permission; a pending grant still blocks routine edits',()=>{
 const {call,basis,ctx,memory,effects,writes,flow}=fixture();
 const offline=memory.status.connection,emit=ctx.events.emit;
 memory.status.connection={phase:'connected',identity:{serial:'fixture'},sessionId:'fixture'};
 ctx.events.emit=()=>{};
 try{assert.equal(flow.authorize(1,null),true);}finally{memory.status.connection=offline;ctx.events.emit=emit;}
 const grant=plain(flow.grantStatus()),before=plain(memory.state);
 assert.equal(grant.active,false);assert.equal(grant.owned,true);
 assert.throws(()=>call('routine_edit',{...basis(),routineId:'routine-1',loops:2}),/授权/);
 assert.deepEqual(plain(flow.grantStatus()),grant);assert.deepEqual(plain(memory.state),before);
 assert.deepEqual(effects,[]);assert.deepEqual(writes,[]);
});

test('idle connected instrument and active consent do not have to be ended to create pages',()=>{
 const {call,basis,memory,ctx,writes,effects,flow}=fixture();
 memory.status.connection={phase:'connected',identity:{serial:'fixture'},sessionId:'fixture'};
 ctx.events.emit=()=>{};
 assert.equal(flow.authorize(null,null),true);
 const c=call('page_create',{...basis(),routineId:'routine-1',templateId:'dc',name:'在线连接时新建'});
 const r=call('routine_create',{...basis(),deviceId:'device-1',templateId:'dc',name:'新流程自带测试'});
 const d=call('device_create',{...basis(),templateId:'dc',name:'新器件自带测试'});
 for(const x of [c,r,d]){assert.equal(x.created,true);assert.equal(x.canExecute,false);}
 assert.equal(memory.status.connection.phase,'connected');
 assert.equal(flow.grantStatus().active,true);
 assert.deepEqual(effects,[]);assert.equal(writes.length,3);
});


test('unified timeline discovery and AI create preserve legacy executable template IDs without exposing three visible modes',()=>{
 const {m,memory,call,basis}=fixture({unifiedKinds:true});
 const id=m.MIXED_TIMELINE_KIND.id,old=['pmu-smu-hybrid','pmu-smu-interleave','pmu-smu-corun'];
 const types=call('test_types'),visible=types.templates.map(t=>t.id);
 assert.equal(visible.filter(x=>x===id).length,1);
 assert(!visible.some(x=>old.includes(x)));assert.deepEqual(types.compatibilityTemplateIds.slice().sort(),[...old.slice().sort(),'smu-list-pulse']);
 assert.deepEqual(types.templates.find(t=>t.id===id).hardware.families,['PMU','SMU']);
 const shape=call('page_schema',{templateId:id});assert.equal(shape.templateId,id);
 const created=call('page_create',{...basis(),routineId:memory.state.routines[0].id,templateId:id,name:'Unified timing fixture'});
 assert.equal(memory.state.pages.find(p=>p.id===created.pageId).template,'smu-list-pulse','the ports of the project decide the form');
 const legacy=call('page_create',{...basis(),routineId:memory.state.routines[0].id,templateId:'pmu-smu-corun',name:'Legacy timing fixture'});
 assert.equal(memory.state.pages.find(p=>p.id===legacy.pageId).template,'pmu-smu-corun');
 assert.deepEqual(memory.state.portMapping,m.validate(m.initial()).portMapping);
});

'use strict';
// R-20261216-008. No live TCP, scheduler, OS I/O, or instrument commands.
// The fixture came from the archived 0.8.106 model and DKDS project writer.
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const dir=path.join(__dirname,'../integrations/dkds-native'),owner='com.dkts.keithley-4200';
const source=require('./fixtures/4200-legacy-106-project.json');
const raw=()=>copy(source.plugins[owner].settings),copy=value=>JSON.parse(JSON.stringify(value));
function modules(){
 const result=new Map();
 const window={DKDSPluginModules:{define:(_o,n,a)=>result.set(n,a),require:(_o,n)=>result.get(n)}};
 for(const f of ['hardware-capabilities.js','kxci-protocol.js','identity-core.js','measurement-plan.js',
  'kxci-measurement.js','model.js','measurement-data.js','measurement-runtime.js','ai-workflow.js'])
  vm.runInNewContext(fs.readFileSync(path.join(dir,f),'utf8'),{window,console,Date,atob,btoa,TextEncoder,TextDecoder},{filename:f});
 return result;
}
const units=modules(),model=units.get('model'),rt=units.get('measurementRuntime'),k=units.get('dkts-kxci-measurement');
const slots=[1,2,3].map(channel=>({family:'SMU',channel,physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,
 powerClass:'medium',preamplifier:false}));
const hardware={inventory:{slots,physicalModelsVerified:true,hardwareLimitsVerified:true},capabilities:units.get('dkts-capabilities')};
const page=project=>project.pages.find(p=>p.kind==='time');
const dc=project=>project.pages.find(p=>p.kind==='dc');
const input=(p,integration='long')=>rt.pageToSweepProgram(p,model,integration);
const compile=program=>k.compileSweep(program,hardware);
const protect=program=>program.system.setup.find(cmd=>/^EC /.test(cmd));
function list(t){
 t.mode='native-list';t.listDelayS='0.125';
 t.segments[0].listPoints='3';
 t.segments.push({...copy(t.segments[0]),listPoints:'5'});
 t.segments[1].bias.D='0.1';
}

test('official saved shape round-trips legacy fields, effective default Stop and independent project data',()=>{
 const old=raw(),t=copy(page(old).timing),original=JSON.stringify(source);
 const updated=model.validate(old);
 const saved=copy({...source,plugins:{...source.plugins,[owner]:{settings:updated}}});
 const opened=model.validate(saved.plugins[owner].settings);
 assert.equal(JSON.stringify(source),original);
 assert.deepEqual(copy(page(opened).timing),t);
 assert.deepEqual(copy(opened),copy(updated),'a second save does not reinterpret the project');
 assert.deepEqual([opened.activeId,...Array.from(opened.pages,p=>[p.id,p.name,p.routineId])],
  [old.activeId,...old.pages.map(p=>[p.id,p.name,p.routineId])]);
 assert.deepEqual(saved.host,source.host);assert.deepEqual(saved.dataModel,source.dataModel);
 assert.deepEqual(saved.plugins['ext.demo'],source.plugins['ext.demo']);
 assert.equal(dc(opened).dc.strategy.onLimit,'stop');assert.equal(protect(compile(input(dc(opened)))),'EC 1');
 const bare=raw();delete dc(bare).dc;
 assert.equal(dc(model.validate(bare)).dc.strategy.onLimit,'stop','legacy initial workspace recognized by its native time page');
 const lone=raw();lone.pages=lone.pages.filter(p=>p.kind==='dc');
 assert.equal(dc(model.validate(lone)).dc.strategy.onLimit,'stop','pre-policy saved shape without the time page');
 const modern=model.validate(model.initial());
 assert.equal(page(modern).timing.mode,model.SMU_TIMED_MODE);
 assert.equal(dc(modern).dc.strategy.onLimit,'skip');
 const newlyAdded=model.add(opened,'dc');
 assert.equal(newlyAdded.pages.find(p=>p.id===newlyAdded.activeId).dc.strategy.onLimit,'skip',
  'adding a DC page to an old project does not inherit its pre-policy Stop');
 assert.equal(protect(compile(input(dc(modern)))),'EC 0');
});

test('keep explicit Stop; an earlier unsupported Continue stays archived and not executable',()=>{
 const explicit=raw(),p=dc(explicit);
 p.dc.strategy.limitPolicy=2;
 assert.equal(dc(model.validate(explicit)).dc.strategy.onLimit,'stop');
 p.dc.strategy.onLimit='hold';
 assert.equal(dc(model.validate(explicit)).dc.strategy.onLimit,'skip','transitional policy intentionally maps Hold');
 p.dc.strategy.onLimit='skip';delete p.dc.strategy.limitPolicy;
 const reviewed=dc(model.validate(copy(model.validate(explicit))));
 assert.equal(reviewed.dc.strategy.onLimit,'skip');
 assert.equal(model.legacyPlanIssue(reviewed)?.field,'onLimit');
 assert.throws(()=>input(reviewed),/继续.*无法确认/);
 reviewed.dc.strategy.limitPolicy=3;
 assert.equal(protect(compile(input(reviewed))),'EC 0','explicit current policy uses the current path');
});

test('system fixed clock uses actual earliest starting event, original windows and all raw signals',()=>{
 const state=raw(),p=page(state),t=p.timing;
 t.cycles='2';t.events=[
  {...t.events[0],startS:'0.2',intervalS:'0.15',averageS:'0.025',points:'3'},
  {...t.events[0],terminal:'G',startS:'0.15',intervalS:'0.1',averageS:'0.025',points:'4'},
 ];
 const restored=page(model.validate(state)),planned=input(restored);
 assert.equal(planned.executionMode,'system');
 assert.deepEqual(copy(planned.timeProgram),{durationS:0.55,cycles:2,startS:0.15,intervalS:0.05,windowS:0.025,count:8,integration:'IT3',
  events:[{terminal:'D',quantity:'Current',signal:'Id',offset:1,stride:3,points:3},{terminal:'G',quantity:'Current',signal:'Ig',offset:0,stride:2,points:4}]});
 const plan=model.legacyTimePlan(restored.timing);
 assert.equal(plan.points,16);
 // Nominal configured sample positions, not wall-clock measurements.
 const instants=event=>Array.from({length:event.points},(_,i)=>Math.round(1000*(plan.startS+(event.offset+i*event.stride)*plan.intervalS)));
 assert.deepEqual(instants(plan.events[0]),[200,350,500]);assert.deepEqual(instants(plan.events[1]),[150,250,350,450]);
 const compiled=compile(planned);
 assert.equal(protect(compiled),'EC 1');
 assert.equal(compiled.totalPoints,16);assert.equal(compiled.system.cycles,2);
 assert.deepEqual(copy(compiled.system.requestedOutputs),['Id','Ig']);
 assert.deepEqual(copy(compiled.system.signals.map(signal=>signal.name)),['V1','I1','V2','I2']);
 assert.deepEqual(copy(compiled.system.timing),copy(planned.timeProgram));
});

test('list preserves independent phase groups, DT, cycles and whole-routine repeat across export',()=>{
 const state=raw(),p=page(state);list(p.timing);p.timing.cycles='3';
 const reboot=model.validate(copy(model.validate(state))),t=page(reboot);
 assert.deepEqual(copy(t.timing),copy(p.timing));
 assert.deepEqual(copy(model.legacyTimePlan(t.timing)),{mode:'native-list',cycles:3,pointsPerCycle:8,points:24,settlingDelayS:0.125,groups:[3,5]});
 const a=compile(input(t));
 assert.equal(a.totalPoints,24);assert.equal(protect(a),'EC 1');
 assert.deepEqual(copy(a.system.timeList.segmentIndices),[1,1,1,2,2,2,2,2]);
 assert.deepEqual(copy(a.system.xValues),[0,0,0,0.1,0.1,0.1,0.1,0.1]);
 const items=[dc(reboot),t],repeat=2;
 const r=compile({executionMode:'routine',repeat,stages:items.map(page=>({scope:{pageId:page.id,routineId:page.routineId},input:input(page)}))});
 assert.equal(r.stages.length,2);assert.equal(r.repeat,2);assert.equal(r.totalPoints,2*(11+24));
 assert.deepEqual(copy(r.stages.map(s=>s.scope.pageId)),items.map(p=>p.id));
 assert.deepEqual(copy(r.stages[1].compiled.system.timeList.segmentIndices),[1,1,1,2,2,2,2,2]);
});

test('bad windows, bias mappings, omitted parameters and oversized legacy runs never produce a live plan',async()=>{
 const cases=[
  [p=>{const e=p.timing.events[0];p.timing.events=[e,{...e,terminal:'G',averageS:'0.03'}];},'events.1.averageS'],
  [p=>{p.timing.cycles='10000';p.timing.events[0].points='4096';},'cycles'],
  [p=>{delete p.timing.sourceModes;},'mode'],
  [p=>{p.timing.biasRelations={D:{source:'G',formula:'getx()'}};},'biasRelations'],
  [p=>{p.previousPortMapping={D:'SMU2',G:'SMU1',S:'GNDU',B:'None'};},'port.D'],
 ];
 for(const [change,field] of cases){
  const s=raw();change(page(s));const saved=page(s).timing;
  const checked=model.validate(s),opened=page(model.validate(copy(checked)));
  assert.deepEqual(copy(opened.timing),copy(saved));
  assert.equal(model.legacyPlanIssue(opened).field,field);
  assert.throws(()=>input(opened),e=>e.field===field);
  assert.throws(()=>rt.pageToBasicProgram(opened,model),e=>e.field===field);
  let transport=0;
  const runtime=rt.createRuntime({modules:{require:key=>units.get(key)},
   capabilities:{get:()=>null,invoke:()=>{transport++;throw Error('No instrument');}}});
  assert.equal(runtime.prepare(opened).canExecute,false);
  assert.equal(runtime.prepareRoutine([dc(checked),opened],2).canExecute,false);
  assert.throws(()=>runtime.start(opened,true));
  assert.throws(()=>runtime.startRoutine([dc(checked),opened],2,true));
  await runtime.dispose();
  assert.equal(transport,0);
 }
 const state=raw();delete state.portMapping;
 const b=page(state).terminals.find(t=>t.logical==='D');b.resource='SMU3';
 const migrated=model.validate(state),m=page(migrated);
 assert.equal(migrated.portMapping.D,'SMU1');
 assert.equal(m.previousPortMapping.D,'SMU3');
 assert.match(model.legacyPlanIssue(m).message,/端口.*不同/);
 const upper=raw();page(upper).timing.events[0].points='4096';
 assert.equal(compile(input(page(model.validate(upper)))).totalPoints,4096);
 const cap=raw(),proto=page(cap);
 cap.pages=Array.from({length:128},(_,i)=>({...copy(proto),id:'page-'+(i+1)}));
 assert.equal(model.validate(cap).pages.length,128);
 cap.pages.push({...copy(proto),id:'page-129'});
 assert.throws(()=>model.validate(cap),/Invalid DKTS project state/);
});

test('native transaction changes only the selected scalar, not dormant settings or a second page',()=>{
 const source=raw(),t=page(source);
 source.activeId=t.id;
 const other=copy(t);other.id='page-3';other.name='Other native plan';source.pages.push(other);
 source.sequence=3;
 t.timing.segments[0].currentBias.D='1E-7';
 t.timing.modeSettings={'linear-step':{opaque:'kept'}};
 const state=model.validate(source),snapshot=copy(state);
 const patch=copy(page(state).timing);patch.events[0].points='4';
 const next=model.applyLegacyTime(state,t.id,patch),saved=copy(next);
 assert.deepEqual(copy(state),snapshot,'the original was not mutated');
 snapshot.pages[1].timing.events[0].points='4';
 assert.deepEqual(saved,snapshot);
 assert.deepEqual(copy(model.validate(copy(next))),snapshot);
 assert.equal(compile(input(page(next))).totalPoints,4);
 const bias=copy(patch);bias.sourceModes.D='current';bias.voltageLimitsV.D='2';bias.segments[0].currentBias.D='2e-6';
 const current=model.applyLegacyTime(next,t.id,bias);
 assert.equal(page(current).timing.segments[0].bias.D,'0');
 assert.equal(protect(compile(input(page(current)))),'EC 1');
 assert.throws(()=>model.applyLegacyTime(state,other.id,patch),/旧版原生时序/);
});

test('native transaction rejects clamping, underflow, altered parked banks and ambiguous channel clocks',()=>{
 const source=raw();source.activeId=page(source).id;
 const state=model.validate(source),saved=copy(state),before=page(state).timing;
 const reject=(customize,field)=>{
  const draft=copy(before);customize(draft);
  assert.throws(()=>model.applyLegacyTime(state,state.activeId,draft),e=>e.field===field);
  assert.deepEqual(copy(state),saved);
 };
 reject(t=>{t.events[0].points='4097';},'events.0.points');
 reject(t=>{t.events[0].startS='0.0000000001';},'events.0.startS');
 reject(t=>{t.events[0].intervalS='1e-999';},'events.0.intervalS');
 reject(t=>{t.events[0].averageS='-0.1';},'events.0.averageS');
 reject(t=>{t.events.push({...t.events[0],terminal:'G',averageS:'0.03'});},'events.1.averageS');
 reject(t=>{t.events.push({...t.events[0]});},'events.1.quantity');
 reject(t=>{t.segments[0].bias.D='-1e-999';},'segments.0.bias.D');
 reject(t=>{t.segments[0].currentBias.D='1e-6';},'segments.0.currentBias.D');
 reject(t=>{t.segments[0].durationS='2';},'segments.0.durationS');
 reject(t=>{t.sampleStepS='0.9';},'sampleStepS');
 reject(t=>{list(t);t.listDelayS='6.554';},'listDelayS');
 reject(t=>{list(t);t.listDelayS='1e-999';},'listDelayS');
 reject(t=>{list(t);t.cycles='513';},'cycles');
 const zero=copy(before);zero.events[0].startS='0';zero.events[0].intervalS='0';
 const native=compile(input(page(model.applyLegacyTime(state,state.activeId,zero))));
 assert.ok(native.system.setup.includes('WT 0')&&native.system.setup.includes('IN 0'));
 assert.deepEqual(copy(native.system.signals.map(s=>s.name)),['V1','I1','V2','I2']);
 const withoutRef=copy(before);delete withoutRef.reference;list(withoutRef);withoutRef.listDelayS='0';
 const edited=page(model.applyLegacyTime(state,state.activeId,withoutRef));
 assert.equal(Object.hasOwn(edited.timing,'reference'),false);
 assert.equal(model.timeReference(edited),'S');
 assert.ok(compile(input(edited)).system.setup.includes('DT 0'));
});

test('generic edits cannot replace a native profile; newly added plans retain current controls',()=>{
 const s=raw();s.activeId=page(s).id;
 assert.throws(()=>model.editTiming(s,{sampleStepS:'0.2'}),/旧版原生时序/);
 assert.throws(()=>model.editPage(s,{kind:'dc'}),/旧版原生时序/);
 assert.throws(()=>model.switchTimeMode(page(s).timing,model.SMU_TIMED_MODE),/旧版原生时序/);
 const renamed=model.editPage(s,{name:'archived timing'});
 assert.equal(page(renamed).name,'archived timing');
 assert.deepEqual(copy(page(renamed).timing),copy(page(s).timing));
 const next=model.add(renamed,'time'),fresh=next.pages.find(p=>p.id===next.activeId);
 assert.equal(fresh.timing.mode,model.SMU_TIMED_MODE);
 assert.equal(page(model.editTiming(next,{sampleStepS:'0.2'})).timing.mode,'native-fixed');
 assert.throws(()=>model.editTiming(next,{mode:'native-fixed'}),/旧版原生时序/);
});


test('the real MCP/AI command path cannot alter, authorize or replay a blocked old schedule',async()=>{
 const project=raw(),p=page(project),hosts=new Map(units),commands=new Map();
 const session={phase:'connected',sessionId:'test-only',identity:{serial:'fixture-only'},inventory:hardware.inventory};
 let sent=0,captures=0,saves=0,stored,planState=model.validate(project);
 const forbidden=()=>{sent++;throw Error('Test forbids all transport.');};
 hosts.set('dkts-identity-core',{createIdentityController:()=>({status:()=>session,
  hotUpdateTransportProtected:()=>false,hotUpdateRetired:()=>false,dispose:async()=>{},measurementExchange:forbidden})});
 const ctx={modules:{require:name=>hosts.get(name)},capabilities:{get:()=>null,register(){},invoke:forbidden},
  state:{create:init=>{stored=copy(init);return {get:()=>stored,patch:value=>{stored={...stored,...value};}};}},
  commands:{register:(id,fn,meta)=>commands.set(id,{fn,meta})},
  project:{current:()=>({id:'fixture',title:'offline project'}),capture:()=>{captures++;}},
  events:{emit(){}},ui:{},status:{set(){}},data:{artifacts:{listMetadata:()=>[]}}};
 const runtime=rt.createRuntime(ctx);
 const ai=units.get('aiWorkflow').create(ctx,{model,runtime,state:()=>planState,save:value=>{saves++;planState=model.validate(value);}});
 const run=(id,args)=>commands.get('dkts.'+id).fn(args,{source:'studio-mcp'});
 try{
  const summary=run('preview',{pageId:p.id});
  assert.equal(summary.modelValid,true);
  assert.equal(summary.canExecute,false);assert.equal(summary.plan.points,9);
  assert.throws(()=>run('page_edit',{pageId:p.id,set:{'timing.mode':'smu-timed'}}),/旧版原生时序/);
  assert.throws(()=>run('plan',{pageId:p.id,adjustments:{sampleStepS:0.03}}),/旧版原生时序/);
  assert.equal(saves,0);
  const original=run('plan',{pageId:p.id});
  assert.ok(original.id);
  // Reopening another saved profile with the same page ID invalidates the
  // safe planning assumptions, even with a live grant and an old plan ID.
  p.timing.cycles='10000';
  planState=model.validate(project);
  ai.authorize(1,null);
  const large=run('preview',{pageId:p.id});
  assert.equal(large.issue.code,'LEGACY_REVIEW');
  assert.throws(()=>run('start',{planId:original.id}),/4096/);
  assert.throws(()=>run('start',{routineId:p.routineId}),/4096/);
  assert.equal(commands.get('dkts.start').meta.domainCommand.replayable,false);
  assert.equal(sent,0);assert.equal(saves,0);
  assert.ok(captures>0,'saving an informational plan is not an execution');
 }finally{ai.revoke(false);await runtime.dispose();}
});

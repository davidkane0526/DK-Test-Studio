'use strict';
// Drive the real panel contract with an in-memory view. No network or instrument.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const modules=new Map(),window={DKDSPluginModules:{define:(_,name,api)=>modules.set(name,api),require:(_,name)=>modules.get(name)}};
for(const name of ['hardware-capabilities','measurement-plan','model','measurement-runtime','kxci-measurement','panel-context','panel-fields','panel-plan-check','panel-run'])
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',name+'.js'),'utf8'),{window});
const m=modules.get('model'),runtime=modules.get('measurementRuntime'),kxci=modules.get('dkts-kxci-measurement');
const smu=channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[smu(1),smu(2),smu(3)]},capabilities:modules.get('dkts-capabilities')};
const initial=()=>m.validate(m.initial());
const dcPage=()=>initial().pages.find(p=>p.kind==='dc');

const compileDc=page=>kxci.compileSweep(runtime.pageToBasicProgram(page,m),hardware);
const element=(attrs={})=>({attrs:{...attrs},getAttribute(k){return this.attrs[k]??null;},setAttribute(k,v){this.attrs[k]=v;},
 removeAttribute(k){delete this.attrs[k];},focus(){this.focused=true;},select(){this.selected=true;},tagName:'INPUT'});
function panel(page,{english=true,defer=false,parts={}}={}){
 const {app,ws,late}=modules.get('panelContext').create();
 const fields=[],notes=[],dialogs=[],notices=[],callbacks=[],button=element(),autoLoad=element();
 autoLoad.value='auto';
 const status={connection:{phase:'connected',inventory:hardware.inventory},run:{running:false},activeProjectRun:true};
 const result={prepares:0,starts:0,stops:0,compiled:null,reason:'',status};
 const ctx={status:{set:message=>notices.push(message)},ui:{parts:{...parts,showCompactAlert:options=>dialogs.push(options)},
  dom:defer?{timeout:fn=>{callbacks.push(fn);}}:{},dialogs:{show:async spec=>{dialogs.push(spec);return {action:'dkts-execute',value:'1'};}}}};
 const editorRegion={querySelectorAll:selector=>selector.includes('pmu-load-')?[autoLoad]:
   selector.includes('number-error')?fields.filter(f=>f.getAttribute('data-dkts-number-error')||['invalid','draft'].includes(f.getAttribute('data-dkds-numeric-state'))):fields,
   querySelector:selector=>fields.find(f=>selector==='[data-dkts-parameter-path="'+f.getAttribute('data-dkts-parameter-path')+'"]')};
 const control={value:'typing Id, Ig',ownerDocument:{}};control.ownerDocument.activeElement=control;
 Object.assign(ws,{editorRegion,editorOpen:true,editorPageId:page.id,editorSection:'sweep',parameterOutputs:{control},
  planSummary:{isConnected:true},parameterStatus:element(),parameterIssueBox:element(),parameterJump:element()});
 Object.assign(app,{model:m,hardware:hardware.capabilities,measurementRuntimeModule:runtime,
  planOnlyKinds:new Set(),segmentDrafts:new Map(),timingDrafts:new Map(),timeDrafts:new Map(),dcDrafts:new Map(),
  fieldIssues:new Map(),runButtons:new Map([[page.id,button]]),state:()=>({activeId:page.id,pages:[page]}),
  tr:(zh,en)=>english?en:zh,t:s=>s,isSmu:term=>/^SMU[1-8]$/.test(term.resource),render:()=>{},openRunResults:()=>{},pulsePort:()=>({pmuVerified:false}),
  pulseCaptureChecks:()=>({x:[],p:[]}),measurementRuntime:{status:()=>status,
   pulseSweepPlan:(_page,settings)=>({settings}),pulseRouting:()=>({issues:[]}),
   prepare:current=>{
    result.prepares++;
    const compiled=result.compiled||compileDc(current);
    return {canExecute:!compiled.blockedReason&&!result.reason,reason:result.reason,compiled,pointCount:compiled.totalPoints,input:{}};
   },
   start:()=>{result.starts++;return {runId:'mock'};},stop:()=>{result.stops++;}},
  units:{note:{create:(_host,{text})=>{
   const node=Object.assign(element(),{text,remove(){notes.splice(notes.indexOf(this),1);}});notes.push(node);return node;
  }}},
  numberField:(_host,spec)=>{
   const input=Object.assign(element(spec.attributes),{value:spec.value,spec});fields.push(input);return {control:input};
  }});
 for(const key of ['fieldsPanel','planCheckPanel','runPanel'])modules.get(key).attach({ctx,app,late,ws});
 const refresh=()=>app.refreshParameterIssue(page);
 return Object.assign(result,{app,ws,refresh,fields,notes,dialogs,notices,callbacks,button,autoLoad,text:()=>notes.map(n=>n.text).join(' ')});
}
test('the compiled User and System signal lists, not the edited Outputs label, drive the plan',()=>{
 for(const preset of ['point-by-point','optimized']){
  const page=dcPage();Object.assign(page.dc,{preset,outputs:'Id'});
  const view=panel(page);
  view.refresh();
  assert.match(view.text(),/Planned reads: D\/SMU1 I · No per-point readback .*G\/SMU2/);
  assert.equal(view.ws.parameterOutputs.control.value,'typing Id, Ig');
  assert.ok(view.button.title.includes(view.text()));
  page.dc.outputs='Id, Vg';view.refresh();
  assert.equal(view.notes.length,1);
  assert.match(view.text(),/D\/SMU1 I, G\/SMU2 V/);
  assert.doesNotMatch(view.text(),/No per-point/);
  assert.equal(view.starts,0);
 }
});
test('while disconnected or refreshing inventory, do not compile, and never hide Stop',async()=>{
 const page=dcPage(),view=panel(page,{english:false});
 view.status.connection.phase='offline';view.refresh();
 assert.match(view.ws.parameterStatus.textContent,/离线/);assert.equal(view.button.title,'执行测试');assert.match(view.button.getAttribute('aria-description'),/离线/);
 view.status.connection.phase='connected';view.status.connection.inventoryPending=true;view.refresh();
 assert.match(view.ws.parameterStatus.textContent,/核验/);
 view.status.shutdownUnknown=true;view.refresh();
 assert.match(view.ws.parameterStatus.textContent,/关断未确认/);
 assert.equal(view.prepares,0);
 view.status.run.running=true;view.ws.runPageId=page.id;view.refresh();
 assert.equal(view.button.title,'停止测试');assert.equal(view.button.disabled,false);
 await view.app.openExecution(page);assert.equal(view.stops,1);assert.equal(view.starts,0);
});
test('debounced preflight ignores superseded requests and detached editors',()=>{
 const page=dcPage(),view=panel(page,{defer:true});
 view.refresh();view.refresh();view.callbacks.splice(0).forEach(fn=>fn());
 assert.equal(view.prepares,1);assert.equal(view.notes.length,1);
 view.refresh();view.ws.planSummary.isConnected=false;view.callbacks.splice(0).forEach(fn=>fn());
 assert.equal(view.prepares,1);assert.equal(view.notes.length,0);
});
test('planned auto load is reported and blocked without compiling a pulse program',async()=>{
 const page=m.add(initial(),'pulse').pages.at(-1);
 page.timing.loadOhms='auto';
 const view=panel(page);
 view.app.measurementRuntime.pulseRouting=()=>({resources:['PMU1-1'],issues:[]});
 view.refresh();
 assert.match(view.text(),/Configured PMU channels: D\/PMU1-1/);
 assert.match(view.text(),/10\/500\/10 µs, total 520 µs/);
 assert.match(view.ws.parameterStatus.textContent,/known load/);
 assert.equal(view.ws.parameterJump.hidden,false);view.app.jumpToParameter(view.ws.parameterIssuePath);assert.equal(view.autoLoad.focused,true);
 await view.app.openExecution(page);
 assert.equal(view.dialogs.length,1);assert.match(view.dialogs[0].message,/known load/);
 assert.equal(view.prepares,0);assert.equal(view.starts,0);
});
test('long interleaved pulse edits and the count dialog never generate KXCI commands',async()=>{
 const page=m.add(initial(),'pmu-smu-interleave').pages.at(-1);
 page.terminals.find(t=>t.logical==='D').resource='SMU3';
 page.terminals.find(t=>t.logical==='G').resource='PMU1-1';
 page.terminals.find(t=>t.logical==='B').resource='PMU1-2';
 page.timing.interleave={...page.timing.interleave,steps:'128',holdUs:'500000'};
 const view=panel(page);
 view.app.measurementRuntime.pulseRouting=()=>({resources:['PMU1-1','PMU1-2'],issues:[]});
 for(let i=0;i<4;i++)view.refresh();
 assert.equal(view.prepares,0);assert.equal(view.starts,0);
 assert.match(view.text(),/Instrument commands are built when the test starts/);
 await view.app.openExecution(page);
 assert.equal(view.prepares,0);assert.equal(view.starts,1);
 assert.equal(view.dialogs[0].title,'Number of runs');
});
test('PUND uses the planned four windows, not a nominal edge twice; a changed waveform removes the claim',()=>{
 const page=m.add(initial(),'pund').pages.at(-1),view=panel(page);
 view.status.connection.phase='offline';view.refresh();
 assert.match(view.text(),/0\.02\/9\.96\/0\.02 µs, total 10 µs/);
 assert.match(view.text(),/P 10–20, U 30–40, N 50–60, D 70–80/);
 const arb=page.timing.arb;(arb.blocks?.[0]||arb).segments[0].durationUs='11';view.refresh();
 assert.match(view.text(),/raw waveform only/);assert.doesNotMatch(view.text(),/Planned windows/);
});
test('invalid, unfinished and underflowing edits cannot commit on input, blur or Run; valid numeric and optional blank recover',async()=>{
 for(const live of [false,true]){
  const page=dcPage(),view=panel(page),commits=[];
  const field=view.app.scalarField({},'Limit','1',v=>commits.push(v),false,{'data-dkts-parameter-path':'D.limitI'},false,live).control;
  for(const raw of ['-','1E-','1mA','1,2','1E999','1E-999','']){
   field.value=raw;field.spec.onInput({target:field});field.spec.onBlur({target:field});
   assert.equal(field.value,raw);assert.equal(view.button.disabled,true);assert.equal(view.ws.parameterJump.hidden,false);
   await view.app.openExecution(page);assert.equal(field.focused,true);assert.equal(field.getAttribute('aria-invalid'),'true');
  }
  assert.deepEqual(commits,[]);assert.equal(view.starts,0);assert.equal(view.dialogs.length,0);
  field.value='−1.2E−3';field.spec.onInput({target:field});field.spec.onBlur({target:field});
  assert.deepEqual(commits,['-1.2E-3']);assert.equal(view.button.disabled,false);
  const area=view.app.scalarField({},'Area','123',v=>commits.push(v),false,{'data-dkts-parameter-path':'pund.areaUm2'}).control;
  assert.equal(area.spec.allowEmpty,true);area.value='';area.spec.onInput({target:area});area.spec.onBlur({target:area});
  assert.deepEqual(commits,['-1.2E-3','']);
 }
});
test('Core validator and scoped focus handle valid edits without a second save or a document-wide retry',()=>{
 const page=dcPage(),calls=[],commits=[],view=panel(page,{parts:{
  numericState:raw=>raw==='2'?'valid':'invalid',focusAfterRender:(...args)=>calls.push(args)}});
 const field=view.app.scalarField({},'Limit','1',v=>commits.push(v),false,{'data-dkts-parameter-path':'D.limitI'}).control;
 field.value='1';field.spec.onInput({target:field});field.spec.onBlur({target:field});assert.deepEqual(commits,[]);
 field.value='2';field.spec.onInput({target:field});field.spec.onCommit('2');field.spec.onBlur({target:field});assert.deepEqual(commits,['2']);
 view.app.focusParameter('D.limitI');assert.equal(calls.length,1);assert.equal(calls[0][0],view.ws.editorRegion);
 assert.equal(calls[0][1],'[data-dkts-parameter-path="D.limitI"]');assert.equal(calls[0][2].select,true);
});
test('the only start prompt remains the run count, and scheduled points are not reported as acquired',async()=>{
 const page=dcPage(),view=panel(page);
 await view.app.openExecution(page);
 assert.equal(view.dialogs.length,1);assert.equal(view.dialogs[0].title,'Number of runs');
 assert.equal(view.starts,1);assert.match(view.notices.at(-1),/Planned 11 points/);
});
test('a wrong PMU port jumps directly to its project selector or the folded mapping control',()=>{
 const page=m.add(initial(),'pund').pages.at(-1),view=panel(page);
 const select=element(),folded=element();let wide=true;
 select.getClientRects=()=>wide?[{}]:[];
 view.app.measurementRuntime.pulseRouting=()=>({issues:[{logical:'D',mapped:'SMU1',resource:'SMU1',code:'mapping'}]});
 view.ws.terminalRegion={querySelector:selector=>selector.includes('(D)')?select:selector.includes('mobile')?folded:null};
 view.refresh();
 assert.equal(view.ws.parameterJump.hidden,false);assert.equal(view.ws.parameterIssuePath,'port.D');
 view.app.jumpToParameter(view.ws.parameterIssuePath);assert.equal(select.focused,true);
 wide=false;view.app.jumpToParameter(view.ws.parameterIssuePath);assert.equal(folded.focused,true);
 assert.equal(view.dialogs.length,0);assert.equal(view.prepares,0);
});
test('the timed KULT plan reports Current as I and Voltage as V, not C and V',()=>{
 const page=m.add(initial(),'time').pages.at(-1),view=panel(page);
 page.timing.events.push({...page.timing.events[0],terminal:'G',quantity:'Voltage'});
 view.compiled=kxci.compileSweep(runtime.pageToSweepProgram(page,m),hardware);
 view.refresh();
 assert.match(view.text(),/Planned reads: D\/SMU1 I, G\/SMU2 V/);
 assert.doesNotMatch(view.text(),/SMU1 C/);
});
test('the timing test is checked on the terminals it runs; a wiring it cannot use points at the port to change',()=>{
 const wired=ports=>{let state=m.add(m.initial(),'pmu-smu-timeline');for(const [role,resource] of Object.entries({S:'GNDU',...ports}))state=m.edit(state,role,{resource});return state.pages.find(row=>row.id===state.activeId);};
 for(const ports of [{G:'SMU2',D:'SMU1'},{G:'None',D:'SMU1'},{G:'PMU1-1',D:'SMU1'},{G:'PMU1-1',D:'PMU1-2'}]){
  const page=wired(ports),view=panel(page);assert.equal(view.app.pageParameterIssue(page),null,JSON.stringify(ports));
 }
 const page=wired({G:'PMU1-1',B:'SMU2',D:'SMU1'}),found=panel(page).app.pageParameterIssue(page);
 assert.equal(found.path,'port.B');assert.match(found.message,/B 不能接 SMU/);
});

// The editor preflight contract must remain light for every PMU-based route,
// not merely the interleaving template. Keep the complete command builder in Run.
test('all PMU editor templates use structure-only preflight, never the execution compiler',()=>{
 const pulseTemplates=['pulse','arb','pund','pe-loop','endurance','prog-erase','pmu-smu-hybrid','pmu-smu-interleave','pmu-smu-corun'];
 const pages=pulseTemplates.map(template=>m.add(initial(),template).pages.at(-1));
 const time=m.add(initial(),'time').pages.at(-1);
 time.timing=m.switchTimeMode(time.timing,m.TIME_PMU_MODE);pages.push(time);
 const retention=m.add(initial(),'retention').pages.at(-1);
 retention.timing={...retention.timing,instrument:'pmu',readType:'scheduled'};pages.push(retention);
 for(const page of pages){
  const view=panel(page);
  view.app.measurementRuntime.pulseRouting=()=>({resources:['PMU1-1','PMU1-2'],issues:[]});
  const info=view.app.pulseEditorInfo(page);
  assert.equal(info?.deferredCompilation,true,page.template);
  assert.ok(info.parts.some(part=>part.includes('commands are built when the test starts')),page.template);
  for(let i=0;i<3;i++)view.refresh();
  assert.equal(view.prepares,0,page.template);assert.equal(view.starts,0,page.template);
 }
});

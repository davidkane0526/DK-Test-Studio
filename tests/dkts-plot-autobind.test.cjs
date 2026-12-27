'use strict';
// Mount the actual plot, rendered frame spec and data selection; no device, instrument
// responses, timers or history-click workaround. No test owns a mock axes algorithm.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../integrations/dkds-native');
const m={},win={DKDSPluginModules:{define:(_id,k,v)=>m[k]=v,require:(_id,k)=>m[k]}};
for(const file of ['hardware-capabilities','model','panel-context','panel-results','panel-plots'])new Function('window',fs.readFileSync(path.join(dir,file+'.js'),'utf8'))(win);
const model=m.model,plots={dc:['iv','transfer','target'],iv:['iv','it'],time:['it','vt'],pulse:['iv','it','vt'],retention:['rt','it','vt'],cv:[]};
const gate='xy|gateVoltageV|drainCurrentA',pulseXY='xy|plannedXVoltageV|pulseCurrentA';
const pulseCols={plannedXVoltageV:[-1,0,1],pulseVoltageV:[-.99,0,.99],pulseCurrentA:[-3e-9,0,3e-9],timeS:[0,0.1,0.2]};
function mount(kind,before=()=>{}){
 let s=model.add(model.initial(),kind),project={id:'project-A'},status={activeProjectRun:false,runId:null,run:{running:false,state:'idle'}};
 const page=()=>s.pages.find(p=>p.id===s.activeId);
 before(s,page());
 const tables=new Map(),{app,late,ws}=m.panelContext.create(), host={clientWidth:410,clientHeight:230};
 const unitNode=()=>({hidden:false,textContent:'',setAttribute(){},removeAttribute(){}});
 const units={layout:{create:unitNode},note:{create:unitNode},meter:{create:()=>({element:unitNode(),setValue(){}})},
  scientificPlot:{create:(_host,spec)=>({spec,requestRender(){},dispose(){}})}};

 Object.assign(ws,{plotScope:'page',frameKinds:[],frameSelections:[],frameTables:[],framePlotHosts:Array(4).fill(host),plots:[]});
 const acquisition=meta=>({...meta?.metadata?.acquisition,...meta?.metadata?.dktsRun,...meta?.metadata?.dktsScope});
 const scopeId=st=>ws.plotScope==='page'?st.activeId:st.activeRoutineId;
 const sources=()=>[...tables.values()].filter(t=>t.project===project&&(ws.plotScope==='page'?acquisition(t.meta).pageId===page().id:acquisition(t.meta).routineId===s.activeRoutineId));
 const data={artifactRevision:id=>tables.get(id)?.revision||0,
  columnMetadata:id=>Object.entries(tables.get(id)?.columns||{}).map(([key,a])=>({key,length:a.length})),
  readColumnRange:(id,k,{start,limit})=>({values:tables.get(id)?.columns[k]?.slice(start,start+limit)})};
 let writes=0;
 const ctx={project:{current:()=>project,capture(){}},data:{artifacts:data},ui:{settings:{define:()=>({get:()=>''})}}};
 Object.assign(app,{model,pagePlots:plots,historyChoices:new Map(),measurementRuntime:{status:()=>status},targetPlotKeys:[],
  units,
  tr:(_zh,en)=>en,xyName:key=>model.XY_SIGNALS[key][0],xyTitle:key=>model.XY_SIGNALS[key][0]+' ('+model.XY_SIGNALS[key][1]+')',
  isTargetPlot:k=>k==='target'||k==='target-h',sweepName:()=>'',state:()=>s,active:page,
  frameOptions:st=>[...new Set(st.pages.filter(p=>ws.plotScope==='routine'?p.routineId===st.activeRoutineId:p.id===st.activeId).flatMap(p=>plots[p.kind]||[]).concat('raw'))],
  scopeId,sources,artifactMetadata:id=>tables.get(id)?.meta,acquisition,
  applyFrameLayout(){},renderHistory(){},patchStore(next){s=next;writes++},persist(next){s=next;writes++;render();}});
 m.resultsPanel.attach({ctx,app,late,ws});m.plotsPanel.attach({ctx,app,late,ws});
 function render(){
  const old=ws.frameKinds.slice();app.syncGraphSettings();
  ws.frameKinds.forEach((k,i)=>{if(!ws.plots[i]||old[i]!==k)app.createFramePlot(i);});
 }
 function add(id,run,columns=pulseCols,p=page(),extra={}){
  const t={artifactId:id,name:id,project,revision:1,columns:Object.fromEntries(Object.entries(columns).map(([k,v])=>[k,Float64Array.from(v)])),
   meta:{id,metadata:{acquisition:{runId:run,timestamp:'2026-12-01T00:00:00Z'},dktsRun:{runState:'completed'},
    dktsScope:{pageId:p.id,pageKind:p.kind,routineId:p.routineId,pageName:p.name,...extra}}}};
  tables.set(id,t);return t;
 }
 function start(id,routine=false){
  status={activeProjectRun:true,runId:id,saving:false,run:{running:true,state:'running',liveRows:[]}};
  ws.runPageId=page().id;app.fitRunPlots();app.openRunResults(page(),id,routine);render();
 }
 function finish(ids,details={}){
  status={...status,saving:false,run:{...status.run,state:'completed',running:false,liveRows:[]}};
  if(app.finishRunPlots)app.finishRunPlots({...status,event:'measurement-finished',published:{artifacts:ids.map(artifactId=>({artifactId}))},...details});
  ws.runPageId=null;app.refreshData();render();
 }
 render();
 return {app,ws,page,state:()=>s,render,add,start,finish,project:()=>project,setProject:p=>{project=p;},setStatus:v=>status={...status,...v},
  writes:()=>writes,curves:(i=0)=>ws.plots[i].spec.getCurves(),ids:(i=0)=>app.frameSources(i).map(r=>r.artifactId),
  prefs:()=>s.ui.scopedGraphs[scopeId(s)],to(p){s=model.select(s,p.id);render();}};
}
function saved(s,p,kind,source=''){s.ui.scopedGraphs[p.id]={count:4,kinds:[kind,'it','vt','raw'],sources:[source,'','','']};}
test('on initial page activation the first plot uses the selected physical test, including derived Pulse templates and configured SMU events',()=>{
 for(const [name,axis] of [['dc','xy|plannedXVoltageV|drainCurrentA'],['transfer','xy|plannedXVoltageV|drainCurrentA'],['output','xy|plannedXVoltageV|drainCurrentA'],['pulse','iv'],['pund','it'],['arb','vt'],['pe-loop','xy|peFieldKVcm|pePolarizationUCcm2'],['endurance','it'],['retention','rt'],['time','it'],['cv','raw']]){
  const h=mount(name);assert.equal(h.ws.frameKinds[0],axis,name);assert.equal(h.writes(),0,'viewing a page does not modify its project');
 }
 const v=mount('time',(_s,p)=>{p.timing.events[0].quantity='Voltage';p.timing.events[0].terminal='G';});
 assert.equal(v.ws.frameKinds[0],'xy|timeS|gateVoltageV');
 const sweepWave=mount('pulse',(_s,p)=>{p.timing.mode='waveform';});assert.equal(sweepWave.ws.frameKinds[0],'iv','pulse sweep remains I–V in waveform sampling');
 const ro=mount('pulse',(_s,p)=>{p.timing.outputs='Vd';});
 assert.equal(ro.ws.frameKinds[0],'xy|plannedXVoltageV|pulseVoltageV');
});
test('no click: stale Id–Vg on Pulse switches automatically and both published PMU channels are displayed intact',()=>{
 const h=mount('pulse',(s,p)=>saved(s,p,gate));
 assert.equal(h.ws.frameKinds[0],'iv');const others=h.ws.frameKinds.slice(1);
 const old=h.add('old','older-PMU1-1');h.start('current');assert.deepEqual(h.ids(),[],'previous run is hidden immediately');
 h.setStatus({saving:true,run:{running:false,state:'completed'}});
 const a=h.add('a','current-PMU1-1');h.app.refreshData();assert.deepEqual(h.curves(),[],'no partly published group');
 h.finish(['a','b']);assert.deepEqual(h.curves(),[],'receipt before hydration waits for the second artifact');
 const b=h.add('b','current-PMU1-2');h.app.refreshData();
 assert.deepEqual(h.ids(),['a','b']);
 assert.deepEqual(h.curves().map(c=>[c.artifactId,c.points.map(p=>[p.x,p.y])]),[a,b].map(r=>[r.artifactId,[[-1,-3e-9],[0,0],[1,3e-9]]]));
 assert.deepEqual([...a.columns.pulseVoltageV],[-.99,0,.99]);assert.deepEqual([...old.columns.pulseCurrentA],[-3e-9,0,3e-9]);
 assert.deepEqual(h.ws.frameKinds.slice(1),others);assert.equal(h.prefs().kinds[0],gate,'the user setting is not erased');
});
test('manual axes persist when drawable; absent or nonfinite columns fall back using only the complete current group',()=>{
 const h=mount('pulse',(s,p)=>{saved(s,p,pulseXY,'latest\nreference');s.ui.scopedGraphs[p.id].sources[1]='reference';});
 h.add('reference','old',pulseCols);h.start('run1');
 h.add('good','run1-PMU1-1',pulseCols);h.finish(['good']);assert.equal(h.ws.frameKinds[0],pulseXY);
 assert.deepEqual(h.ids().sort(),['good','reference']);assert.deepEqual(h.ids(1),['reference']);
 h.start('run2');
 const legacy={pulseVoltageV:[2,3,4],pulseCurrentA:[1,2,3],timeS:[1,2,3]};h.add('legacy','run2-PMU1-1',legacy);h.finish(['legacy']);
 assert.equal(h.ws.frameKinds[0],'iv','a valid historical comparator must not hide a blank current run');
 assert.deepEqual(h.curves().find(c=>c.artifactId==='legacy').points.map(p=>p.x),[2,3,4]);assert.equal(h.prefs().kinds[0],pulseXY);
 assert.deepEqual(h.ids(1),['reference']);h.start('run3');assert.equal(h.ws.frameKinds[0],pulseXY,'next run retries the manual preference');
 const vert={...pulseCols,plannedXVoltageV:[0,0,0]};h.add('v','run3',vert);h.finish(['v']);assert.equal(h.ws.frameKinds[0],pulseXY,'real fixed-X measurements are not discarded');
});
test('routine follows the stage actually running, keeps cycles / PMU / independent-event grouping and ignores other projects or deferred older receipts',()=>{
 const h=mount('pulse');const first=h.page(),time=h.state().pages.find(p=>p.kind==='time'),outer=h.state().activeRoutineId;
 assert.ok(time);h.start('routine',true);assert.equal(h.ws.frameKinds[0],'iv');
 h.ws.runPageId=time.id;h.setStatus({run:{running:true,state:'running',currentStage:{pageId:time.id},liveRows:[]}});h.render();assert.equal(h.ws.frameKinds[0],'it');
 const other=h.project();h.setProject({id:'project-B'});h.setStatus({activeProjectRun:false});
 h.add('foreign','routine-c1-s2-e1',{timeS:[0,1],drainCurrentA:[8,8]},time,{routineRunId:'routine'});h.render();
 h.setProject(other);h.setStatus({activeProjectRun:true});h.render();
 h.add('a','routine-c1-s1-PMU1-1',pulseCols,first,{routineRunId:'routine',routineCycle:1,stageIndex:1});
 for(const [i,id] of ['b','c','d'].entries())h.add(id,'routine-c'+(1+(i>>1))+'-s2-e'+(1+i%2),{timeS:[0,1,2],drainCurrentA:[3,4,5]},time,
  {routineRunId:'routine',routineCycle:1+(i>>1),stageIndex:2,timeSignals:['Id']});
 h.finish(['a','b','c','d']);assert.equal(h.ws.frameKinds[0],'it');assert.deepEqual(h.ids().sort(),['a','b','c','d']);
 assert.deepEqual(h.curves().map(c=>c.artifactId).sort(),['a','b','c','d']);assert.ok(h.curves().every(c=>c.points.length===3));
 h.app.finishRunPlots?.({activeProjectRun:true,runId:'old',run:{state:'completed'},published:{artifactId:'foreign'}});h.app.refreshData();
 assert.equal(h.ws.foregroundRun.scope,outer);assert.deepEqual(h.ids().sort(),['a','b','c','d']);
});
test('a finished run follows its owner on return or catalog restore; unrelated view, deliberate raw and history-only sources are untouched',()=>{
 const h=mount('pulse',(s,p)=>saved(s,p,pulseXY));
 const owner=h.page(),other=h.state().pages.find(p=>p.id!==owner.id&&p.kind==='time');
 h.start('mine');h.to(other);
 h.add('partial','mine-PMU1-1',{pulseVoltageV:[-2,2],pulseCurrentA:[-1,1],timeS:[0,.1]},owner);
 h.finish(['partial']);assert.equal(h.ws.frameKinds[0],'it');assert.deepEqual(h.ids(),[]);
 h.to(owner);assert.equal(h.ws.frameKinds[0],'iv');assert.deepEqual(h.curves()[0].points.map(p=>p.x),[-2,2]);
 const reopened=mount('pulse',(s,p)=>saved(s,p,pulseXY));reopened.ws.historyLoading=true;
 reopened.add('latest','reopened-PMU1-2',{pulseVoltageV:[4,8],pulseCurrentA:[1,2]});reopened.app.refreshData();assert.deepEqual(reopened.curves(),[]);
 reopened.ws.historyLoading=false;reopened.app.refreshData();assert.equal(reopened.ws.frameKinds[0],'iv');assert.equal(reopened.curves()[0].points[1].x,8);
 for(const [kind,source] of [['raw',''],[pulseXY,'reference']]){
  const pinned=mount('pulse',(s,p)=>saved(s,p,kind,source));pinned.add('reference','historic',pulseCols);
  pinned.app.refreshData();assert.equal(pinned.ws.frameKinds[0],kind);
  if(source){pinned.add('latest','latest-PMU1-1',{pulseVoltageV:[0,1],pulseCurrentA:[1,2]});pinned.app.refreshData();assert.deepEqual(pinned.ids(),['reference']);}
  else {pinned.start('run');pinned.add('x','run-PMU1-1');pinned.finish(['x']);assert.equal(pinned.ws.frameKinds[0],'raw');}
 }
});
test('an I–t choice with only invalid current is repaired from actual finished columns without dropping voltage samples or inventing current',()=>{
 const h=mount('time',(s,p)=>saved(s,p,'it'));h.start('t');
 h.add('volt','t-e1',{timeS:[0,.2,.4],drainCurrentA:[NaN,NaN,NaN],drainVoltageV:[.1,.15,.2]},h.page(),{timeSignals:['Vd']});
 h.finish(['volt']);assert.equal(h.ws.frameKinds[0],'vt');
 assert.deepEqual(h.curves()[0].points,[{x:0,y:.1},{x:.2,y:.15},{x:.4,y:.2}]);assert.equal(h.prefs().kinds[0],'it');
});

test('derived P-E and write–read templates use raw timing axes during live acquisition, then restore their physical result axes',()=>{
 for(const [method,resultAxis,derived] of [['dhm','xy|peFieldKVcm|pePolarizationUCcm2',{peFieldKVcm:[-2,0,2],pePolarizationUCcm2:[-3,1,4]}],
  ['pulse-read','xy|peWriteV|peReadConductanceS',{peWriteV:[-2,0,2],peReadConductanceS:[1e-6,2e-6,3e-6]}]]){
  const h=mount('pe-loop',(_s,p)=>{p.timing=model.peTiming({method});});assert.equal(h.ws.frameKinds[0],resultAxis);
  h.start('pe-live');assert.equal(h.ws.frameKinds[0],'it');assert.equal(h.prefs().primaryAxis,'auto');
  h.setStatus({saving:true,run:{state:'completed',running:false,liveRows:[]}});h.render();assert.equal(h.ws.frameKinds[0],'it');
  h.add('result','pe-live-PMU1-1',derived);h.finish(['result']);assert.equal(h.ws.frameKinds[0],resultAxis);
  assert.equal(h.curves()[0].points.length,3);assert.equal(h.prefs().primaryAxis,'auto','temporary live axis must not rewrite a preference');
 }
});
test('deliberate manual axes and retained incomplete derived runs are never represented as complete P-E',()=>{
 const PE='xy|peFieldKVcm|pePolarizationUCcm2',manual=mount('pe-loop',(s,p)=>saved(s,p,PE));
 manual.start('manual-pe');assert.equal(manual.ws.frameKinds[0],PE);
 const h=mount('pe-loop');h.start('partial-pe');assert.equal(h.ws.frameKinds[0],'it');
 h.add('partial','partial-pe-PMU1-1',{timeS:[.1,.2],pulseCurrentA:[1,2]});
 h.finish(['partial'],{run:{state:'stopped',running:false,liveRows:[]}});
 assert.equal(h.ws.frameKinds[0],'it');assert.deepEqual(h.curves()[0].points.map(p=>p.y),[1,2]);
});

test('empty, ordinary and historical records retain their established axis policy during a derived-template run',()=>{
 const PE='xy|peFieldKVcm|pePolarizationUCcm2';
 for(const [template,kind] of [['dc','xy|plannedXVoltageV|drainCurrentA'],['pulse','iv'],['time','it'],['pund','it'],['arb','vt'],['retention','rt']]){
  const h=mount(template);h.start('ordinary');assert.equal(h.ws.frameKinds[0],kind,template);
 }
 const empty=mount('pe-loop');empty.start('empty-pe');assert.equal(empty.ws.frameKinds[0],'it');
 empty.finish([]);assert.equal(empty.ws.frameKinds[0],PE);assert.deepEqual(empty.curves(),[]);
 const old=mount('pe-loop',(s,p)=>saved(s,p,PE,'original'));
 old.add('original','history',{peFieldKVcm:[-1,1],pePolarizationUCcm2:[-2,2]});
 old.app.refreshData();assert.equal(old.ws.frameKinds[0],PE);assert.deepEqual(old.ids(),['original']);
 assert.deepEqual(old.curves()[0].points.map(p=>p.y),[-2,2]);
 const noDerived=mount('pe-loop');noDerived.start('no-derived');
 noDerived.add('raw-only','no-derived-PMU1-1',{timeS:[1,2],pulseCurrentA:[1,2],peFieldKVcm:[NaN,NaN],pePolarizationUCcm2:[NaN,NaN]});
 noDerived.finish(['raw-only']);assert.equal(noDerived.ws.frameKinds[0],'it');assert.deepEqual(noDerived.curves()[0].points.map(p=>p.y),[1,2]);
});

const CORUN_SMU='xy|corunHostBeginS|drainCurrentA,drainVoltageV',CORUN_PMU='xy|corunPmuTimeS|gateCurrentA,bodyCurrentA';
const coRunCols={host:{timeS:[.05,.06,.10,.11],corunHostBeginS:[.05,.06,.10,.11],corunHostEndS:[.055,.065,.105,.115],drainCurrentA:[-2e-6,NaN,3e-6,NaN],drainVoltageV:[NaN,-.1,NaN,-.11]},
 gate:{timeS:[.001,.002,.003],corunPmuTimeS:[.001,.002,.003],gateCurrentA:[-1e-9,-2e-9,3e-9],gateVoltageV:[.5,.4,.2]},
 body:{timeS:[.0015,.0045],corunPmuTimeS:[.0015,.0045],bodyCurrentA:[4e-9,5e-9],bodyVoltageV:[-.5,-.4]}};
function addCorun(h,id,run,channel,legacy=false){
 const role=channel==='D'?'host':channel==='PMU1-1'?'gate':'body',host=role==='host';
 const out=h.add(id,run+'-'+channel,coRunCols[role],h.page(),{...(legacy?{}:{corun:{independentTimebases:true}}),xColumn:host?'corunHostBeginS':'corunPmuTimeS',outputColumns:host?['drainCurrentA','drainVoltageV']:[role+'CurrentA',role+'VoltageV']});
 out.meta.metadata.timeOrigin=host?'smu-host-call-clock':'pmu-card-clock';
 return out;
}
test('co-run three-table receipt groups the independent D clock with both PMU channels without blending clocks',()=>{
 const h=mount('pmu-smu-corun');assert.equal(h.ws.frameKinds[0],CORUN_SMU);h.start('co');
 addCorun(h,'gate','co','PMU1-1');addCorun(h,'body','co','PMU1-2');h.finish(['gate','body','host']);assert.deepEqual(h.ids(),[]);
 const host=addCorun(h,'host','co','D',true);h.app.refreshData();assert.deepEqual(h.ids().sort(),['body','gate','host']);
 const pts=h.curves().map(c=>c.points);assert.deepEqual(pts,[[{x:.05,y:-2e-6},{x:.10,y:3e-6}],[{x:.06,y:-.1},{x:.11,y:-.11}]]);
 const refs=h.app.frameSources(0);assert.deepEqual(h.app.curves(CORUN_PMU,refs).map(c=>c.points.map(p=>p.x)),[[.001,.002,.003],[.0015,.0045]]);
 for(const kind of ['it','vt','iv','xy|timeS|drainCurrentA,gateCurrentA','xy|corunPmuTimeS|drainCurrentA','xy|corunHostBeginS|gateCurrentA'])assert.equal(h.app.plansFor(kind,refs).length,0,kind);
 assert.deepEqual(h.app.historyRuns().map(g=>g.runs.map(r=>r.entries.length)),[[3]]);
 assert.deepEqual([...host.columns.corunHostBeginS],coRunCols.host.corunHostBeginS);
 h.app.saveGraphSetting(0,'kind',CORUN_PMU);h.start('manual');addCorun(h,'next-host','manual','D');addCorun(h,'next-gate','manual','PMU1-1');h.finish(['next-host','next-gate']);assert.equal(h.ws.frameKinds[0],CORUN_PMU);
});
test('co-run partial return with no valid SMU samples chooses an actually drawable PMU axis, not a fictitious complete result',()=>{
 const h=mount('pmu-smu-corun');h.start('partial');addCorun(h,'gate','partial','PMU1-1');addCorun(h,'body','partial','PMU1-2');
 h.finish(['gate','body'],{run:{state:'stopped',running:false,liveRows:[]}});
 assert.equal(h.ws.foregroundRun.complete,false);assert.deepEqual(h.ids().sort(),['body','gate']);assert.match(h.ws.frameKinds[0],/^xy\|corunPmuTimeS\|/);assert.ok(h.curves().length>0);
 const restored=mount('pmu-smu-corun');addCorun(restored,'g','old','PMU1-1',true);addCorun(restored,'b','old','PMU1-2',true);addCorun(restored,'d','old','D',true);restored.app.refreshData();assert.equal(restored.ids().length,3);
});
test('an unrelated identifier ending with D is not merged into an ordinary two-channel pulse record',()=>{
 const h=mount('pulse');h.add('gate','ordinary-PMU1-1');h.add('body','ordinary-PMU1-2');h.add('unrelated','ordinary-D',pulseCols);
 assert.deepEqual(h.app.historyRuns().map(g=>g.runs.map(r=>r.entries.length).sort()),[[1,2]]);
});

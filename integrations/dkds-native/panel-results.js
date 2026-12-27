(()=>{
 'use strict';
 // Which records each plot shows, and the curves cached from them.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,isTargetPlot,frameOptions,state,active,persist,artifactMetadata,acquisition,scopeId,sources,
   createFramePlot,renderHistory,applyFrameLayout,patchStore}=late;
  const {model,historyChoices,measurementRuntime,pagePlots}=app;
  Object.assign(app,{runInScope,historyRuns,frameSources,openRunResults,curves,syncGraphSettings,
   saveGraphSetting,refreshRawTables,refreshData,fitRunPlots});
  // Frame sources: '' = automatic (frame 1 current run, others empty), 'latest'
  // = current run in any frame, otherwise newline-separated Artifact ids.
  const LATEST='latest';
  // R-20261208-013: a frame can follow the current run and show chosen records at once ('latest\nid…').
  const sourceParts=index=>String(ws.frameSelections[index]||'').split('\n').filter(Boolean);
  const selectedIds=index=>sourceParts(index).filter(id=>id!==LATEST);
  const followsRun=index=>sourceParts(index).includes(LATEST)||!ws.frameSelections[index]&&index===0;
  // The saved source for chosen records: a frame that follows the run keeps following it.
  function sourceWith(index,ids){
   const list=[...new Set(ids)].filter(id=>id&&id!==LATEST);
   // R-20261209-020: the frame shows exactly the chosen records; only a frame drawing the
   // live run right now keeps it next to them (R-20261208-013).
   const keepRun=followsRun(index)&&measurementRuntime.status({summary:true}).run.running;
   return (keepRun&&list.length?[LATEST,...list]:list).join('\n');
  }
  // Only the first automatic frame follows the selected test. Persisted manual axes
  // remain preferences; switching tests or showing an older run must not overwrite them.
  const PE='xy|peFieldKVcm|pePolarizationUCcm2',PE_READ='xy|peWriteV|peReadConductanceS';
  function recipe(page){
   if(page?.template==='pmu-smu-corun'){
    const kinds=model.CORUN_PLOT_KINDS;
    return {first:kinds[0],corun:true,kinds:new Set(kinds),cols:new Set(['corunPmuTimeS','corunHostBeginS','corunHostEndS',
     'drainCurrentA','drainVoltageV','gateCurrentA','gateVoltageV','bodyCurrentA','bodyVoltageV'])};
   }
   const t=page?.timing,pulse=page?.kind==='pulse'?t:page?.kind==='time'&&t?.mode===model.TIME_PMU_MODE?t.pmu:null;
   if(pulse){
    const {I,V}=model.pulseOutputQuantities(pulse),smu=pulse.testMode==='smu-sweep';
    const timeFirst=page.kind==='time'||pulse.testMode==='sequence',wave=timeFirst||pulse.mode==='waveform';
    const pe=pulse.peLoop&&(pulse.peLoop.method==='pulse-read'?PE_READ:PE);
    const y=smu?'drainVoltageV':'pulseVoltageV',measI=smu?'drainCurrentA':'pulseCurrentA';
    const cols=new Set([...(I?[measI]:[]),...(V?[y]:[]),smu?'plannedDrainVoltageV':'plannedXVoltageV',
     ...(wave||pulse.spotWindows==='both'?['timeS']:[]),...(pe?[model.parseXyKind(pe).x,...model.parseXyKind(pe).y]:[]),
     ...(pulse.sequenceDrainBias?['gate',...(model.mixedSinglePmu?.(page)?[]:['body'])].flatMap(role=>[...(V?[role+'VoltageV']:[]),...(I?[role+'CurrentA']:[])]):[])]);
    const first=pe||(timeFirst?(I&&(!V||page.kind==='time'||pulse.pund||pulse.endurance)?'it':'vt'):I?'iv':smu?'xy|plannedDrainVoltageV|drainVoltageV':'xy|plannedXVoltageV|pulseVoltageV');
    // P/E and write/read conductance are derived only from measured windows
    // at publication. While the cursor is still receiving raw samples, the
    // automatic frame can draw the actual current/time (or voltage/time) pairs.
    const liveFirst=pe?(I?'it':V?'vt':null):null;
    return {first,liveFirst,cols,kinds:new Set([first,...(I?['iv']:[]),...(wave||pulse.spotWindows==='both'?[...(I?['it']:[]),...(V?['vt']:[])]:[])])};
   }
   if(page?.kind==='time'){
    const signals=((page.template==='smu-list-pulse'?model.smuListTiming(page):t)?.events||[]).map(e=>(e.quantity==='Current'?'I':'V')+String(e.terminal).toLowerCase()),ys=signals.map(model.outputColumn).filter(Boolean);
    const kinds=[...(signals.some(i=>i[0]==='I')||!signals.length?['it']:[]),...(signals.some(i=>i[0]==='V')?['vt']:[])];
    const unique=[...new Set(ys)];
    const first=!unique.length||unique.length===1&&unique[0]==='drainCurrentA'?'it':
     unique.length===1&&unique[0]==='drainVoltageV'?'vt':'xy|timeS|'+unique.join(',');
    return {first,kinds:new Set([first,...kinds]),cols:new Set(['timeS',...ys])};
   }
   const kinds=pagePlots[page?.kind]||[],first=model.dcOutputsKind(page)||kinds[0]||'raw';
   // For DC/retention, non-Outputs can still be acquired. Resolve those manual axes
   // against the actual table, not a guess based on editable port settings.
   const cols=page?.kind==='dc'?new Set(Object.keys(model.XY_SIGNALS).filter(key=>!/^pulse|^pe[A-Z]|^retention|^corun/.test(key))):
    page?.kind==='retention'?new Set(Object.keys(model.XY_SIGNALS).filter(key=>/^(timeS|drain|pulse|retention)/.test(key))):null;
   return {first,kinds:new Set([first,...kinds]),cols};
  }
  function compatible(kind,r){
   if(kind==='raw'||r.kinds.has(kind))return true;
   const xy=model.parseXyKind(kind);return !!xy&&(!r.cols||r.cols.has(xy.x)&&xy.y.some(y=>r.cols.has(y)));
  }
  function scopePage(s){
   if(ws.plotScope==='page')return s.pages.find(p=>p.id===s.activeId);
   if(ws.plotScope!=='routine'||!ws.foregroundRun)return null;
   const f=ws.foregroundRun,status=measurementRuntime.status({summary:true});
   if(!status.activeProjectRun||status.runId!==f.id||f.scope!==scopeId(s))return null;
   return s.pages.find(p=>p.id===(ws.runPageId||f.pageId)&&p.routineId===s.activeRoutineId);
  }
  const autoSource=source=>!source||String(source).split('\n').includes(LATEST);
  let binding=null,catalogVersion=0,ivVoltage=null;
  const ivVoltageTitle=()=>ivVoltage;
  function manualPrimary(s,settings,r){
   return !!s.ui.scopedGraphs[scopeId(s)]&&settings.primaryAxis!=='auto'&&compatible(settings.kinds[0],r);
  }
  function primary(s,settings,page){
   const r=recipe(page);
   return manualPrimary(s,settings,r)?settings.kinds[0]:r.first;
  }
  // R-20261209-045: secondary frames retain their established opt-in behavior.
  function fitRunPlots(){
   const s=state(),options=frameOptions(s),allowed=new Set(options);
   const runKind=s.pages.find(page=>page.id===ws.runPageId)?.kind;
   const dcOnly=kind=>{const xy=model.parseXyKind(kind);return !!xy&&[xy.x,...xy.y].some(key=>/^plannedX/.test(key));};
   ws.frameKinds.forEach((kind,index)=>{
    if(index===0||!followsRun(index)||kind==='raw'||allowed.has(kind))return;
    if(model.parseXyKind(kind)&&!(runKind&&runKind!=='dc'&&dcOnly(kind)))return;
    const own=options.find(option=>option!=='raw'&&!isTargetPlot(option));
    if(own)saveGraphSetting(index,'kind',own);
   });
  }
  function runInScope(s=state()){
   if(!ws.runPageId)return false;
   if(ws.plotScope==='page')return s.activeId===ws.runPageId;
   const page=s.pages.find(item=>item.id===ws.runPageId);
   return ws.plotScope==='routine'?page?.routineId===s.activeRoutineId:
    s.routines.find(routine=>routine.id===page?.routineId)?.deviceId===s.activeDeviceId;
  }
  // PMU channels and time events of one run are published separately.
  const runKey=(run,meta)=>{
   const id=String(run?.runId||'');
   // D is the direct SMU table of a parallel run, not an arbitrary suffix
   // of unrelated imported or historical acquisitions. Older co-run tables
   // already record their separate clock origin even without the scope flag.
   const corun=run?.corun?.independentTimebases===true||meta?.metadata?.timeOrigin==='smu-host-call-clock';
   return id.replace(corun?/-(?:PMU\d+-[12]|e\d+|D)$/i:/-(?:PMU\d+-[12]|e\d+)$/i,'');
  };
  const baseRunId=(run,meta)=>run?.routineRunId||runKey(run,meta);
  // R-20261202-018: a record names only what its view cannot tell by itself. A device with
  // several routines names the routine; same-named tests of one routine get their tree position.
  function historyLabeler(s){
   const siblings=s.routines.filter(routine=>routine.deviceId===s.activeDeviceId),taken=new Set();
   const routineLabel=id=>{
    const at=siblings.findIndex(routine=>routine.id===id);
    if(at<0)return tr('其他流程','Other routine');
    const name=siblings[at].name.trim();
    const clear=/\d$/.test(name)&&siblings.filter(routine=>routine.name.trim()===name).length===1;
    return clear?name:tr('流程 ','Routine ')+(at+1)+' · '+name;
   };
   return run=>{
    const page=s.pages.find(item=>item.id===run.pageId);
    if(ws.plotScope==='page')return page?.name||run.pageName;
    let name=page?.name||run.pageName;
    if(page){
     const same=s.pages.filter(item=>item.routineId===page.routineId&&item.name.trim()===page.name.trim());
     if(same.length>1)name+=' ('+(same.indexOf(page)+1)+')';
    }
    let label=ws.plotScope!=='routine'&&siblings.length>1?routineLabel(run.routineId)+' › '+name:name;
    // Tests that left the tree must not look like one that is still there.
    for(let n=1,base=label;taken.has(label);n++)label=base+' · '+tr('其他','Other')+(n>1?' '+n:'');
    taken.add(label);
    return label;
   };
  }
  // Runs of every test, newest first; run #n counts up from the oldest.
  function historyRuns(available=sources()){
   const labelOf=historyLabeler(state());
   const entries=available.map(ref=>{const meta=ref.meta||artifactMetadata(ref.artifactId);return {ref,meta,run:acquisition(meta)};})
    .sort((a,b)=>String(b.run.timestamp||b.meta?.createdAt||'').localeCompare(String(a.run.timestamp||a.meta?.createdAt||'')));
   const groups=new Map();
   for(const entry of entries){
    const test=entry.run.pageId||entry.run.pageName||'',key=(entry.run.routineId||'')+'\n'+test;
    if(!groups.has(key))groups.set(key,{name:test?null:entry.ref.name||entry.ref.artifactId,run:entry.run,count:0,runs:new Map()});
    const group=groups.get(key),id=baseRunId(entry.run,entry.meta)||entry.ref.artifactId;group.count++;
    if(!group.runs.has(id))group.runs.set(id,[]);
    group.runs.get(id).push(entry);
   }
   // Tests still in the tree take their label first; routines stay together, newest first.
   const list=[...groups.values()],pages=new Set(state().pages.map(page=>page.id)),newest=[...new Set(list.map(group=>group.run.routineId))];
   for(const live of [true,false])for(const group of list)if(group.name===null&&pages.has(group.run.pageId)===live)group.name=labelOf(group.run);
   list.sort((a,b)=>newest.indexOf(a.run.routineId)-newest.indexOf(b.run.routineId));
   return list.map(group=>({name:group.name,count:group.count,runs:[...group.runs.values()].map((items,position)=>({
    name:items[0].run.pageName?group.name+' #'+(group.runs.size-position):items[0].ref.name||items[0].ref.artifactId,
    cycles:new Set(items.map(entry=>entry.run.routineCycle).filter(Boolean)).size,
    entries:items.slice().sort((a,b)=>(a.run.routineCycle||0)-(b.run.routineCycle||0))}))}));
  }
  function frameSources(index,available=sources()){
   const ids=selectedIds(index),picked=ids.length?available.filter(ref=>ids.includes(ref.artifactId)):[];
   if(!followsRun(index))return picked;
   return [...runSources(available).filter(ref=>!ids.includes(ref.artifactId)),...picked];
  }
  function runSources(available){
   // R-20261210-017: records being restored at startup are not shown one by one.
   const status=measurementRuntime.status({summary:true});
   // R-20261211-001: a measurement started while the history loads still shows its own data.
   if(ws.historyLoading&&!status.activeProjectRun)return [];
   // A new round hides the previous one as soon as it starts.
   const focused=ws.foregroundRun&&status.activeProjectRun&&status.runId===ws.foregroundRun.id&&
    (scopeId(state())===ws.foregroundRun.scope||status.run.running&&runInScope());
   const data=available.map(ref=>{const meta=ref.meta||artifactMetadata(ref.artifactId);return {ref,meta,run:acquisition(meta)};});
   const matching=focused?data.filter(({run,meta})=>run.routineRunId===ws.foregroundRun.id||runKey(run,meta)===ws.foregroundRun.id):data;
   // Publication registers PMU channels / routine steps serially. The terminal
   // event carries the full set of IDs; do not present just the first as a completed run.
   if(focused&&scopeId(state())===ws.foregroundRun.scope){
    const f=ws.foregroundRun;
    if(status.saving||f.awaiting&&!status.run.running)return [];
    if(f.expected?.length&&!f.hydrated){
     const present=new Set(matching.map(item=>item.ref.artifactId));
     if(f.expected.some(id=>!present.has(id)))return [];
     f.hydrated=true;
    }
   }
   const latest=matching.filter(({run})=>run.runId).sort((a,b)=>
    (Date.parse(b.run.timestamp)||0)-(Date.parse(a.run.timestamp)||0)||
    (b.run.routineCycle||0)-(a.run.routineCycle||0)||(b.run.stageIndex||0)-(a.run.stageIndex||0))[0];
   if(!latest)return focused?[]:available.length===1?available:[];
   // R-20261201-015: all cycles of one multi-count run stay together.
   const groupKey=item=>baseRunId(item.run,item.meta);
   return matching.filter(item=>groupKey(item)===groupKey(latest)).map(({ref})=>ref);
  }
  function openRunResults(page,runId,routine=false){
   ws.editorOpen=false;
   ws.plotScope=routine?'routine':'page';
   binding=null;
   ws.foregroundRun={id:runId,scope:routine?page.routineId:page.id,pageId:page.id,awaiting:true};
   const s=model.select(state(),page.id),settings=graphSettings(s);
   ws.foregroundRun.recipes=Object.fromEntries((routine?s.pages.filter(p=>p.routineId===page.routineId):[page]).map(p=>[p.id,recipe(p).first]));
   if(!s.ui.scopedGraphs[ws.foregroundRun.scope])settings.primaryAxis='auto';
   // Records the user chose to compare stay next to the new run (R-20261208-013).
   settings.sources=settings.sources.map((source,index)=>{
    const parts=String(source||'').split('\n'),kept=parts.filter(id=>id&&id!==LATEST);
    // R-20261209-020: plot 2 and later keep only the records chosen there.
    if(kept.length)return (index===0||parts.includes(LATEST)?[LATEST,...kept]:kept).join('\n');
    return index&&source?LATEST:'';
   });
   historyChoices.delete(ws.foregroundRun.scope);
   s.ui.scopedGraphs[ws.foregroundRun.scope]=settings;
   persist(s);
  }
  // Revision-aware caching prevents full column clones on plot repaints.
  // Four frames can revisit their last selections without retaining every history overlay.
  // These are display points only: eviction never drops a source column or changes decimation.
  const plotCache=new Map(),maxCachedPlots=8,maxCachedPoints=65536;
  const engine=app.plotLod?.engine(ctx,model);app.lodEngine=engine;
  const checks=new Map();let checkOwner,disposed=false;
  const projectKey=()=>{const p=ctx.project?.current?.();return p?.history??p?.id??p?.projectId??null;};
  function inputs(axis,rows){
   let target=null;if(isTargetPlot(axis)){try{target=model.targetForAxis(model.dcTargetColumns(active()),axis);}catch{return null;}}
   const available=target?.needsVector?rows.filter(row=>{const st=acquisition(row.meta||artifactMetadata(row.artifactId)).runState;return !st||st==='completed';}):rows;
   const refs=available.map(row=>{
    const meta=row.meta||artifactMetadata(row.artifactId);
    return {...row,meta,...(['it','vt'].includes(axis)?{timeSignals:acquisition(meta).timeSignals}:{})};
   });
   return {refs,axis:isTargetPlot(axis)?'target':axis,target};
  }
  app.plansFor=(axis,rows)=>{
   const source=inputs(axis,rows);return !source?[]:[...model.plotPlans(source.refs,ctx.data.artifacts,source)].map(p=>({...p,revision:ctx.data.artifacts.artifactRevision?.(p.id)}));
  };
  app.fullFrameRecords=(axis,rows)=>decorate(rows,app.plansFor(axis,rows).flatMap(p=>app.plotLod.exactRows(p,ctx.data.artifacts,model)));
  app.decorateFrameRecords=decorate;
  let cachedPoints=0;
  function clearPlotCache(){plotCache.clear();cachedPoints=0;}
  app.clearPlotCache=clearPlotCache;
  function curves(axis='iv',rows=sources()){
   let target=null;if(isTargetPlot(axis)){try{target=model.targetForAxis(model.dcTargetColumns(active()),axis);}catch{return [];}}
   const key=JSON.stringify([axis,target,...rows.map(row=>[row.artifactId,row.name,
    ctx.data.artifacts.artifactRevision?.(row.artifactId)||0])]);
   const cached=plotCache.get(key);
   if(cached){plotCache.delete(key);plotCache.set(key,cached);return cached.curves;}
   const input=inputs(axis,rows);if(!input)return [];
   let next=model.curvesFromArtifacts(input.refs,ctx.data.artifacts,input);
   next=decorate(rows,next);
   const points=next.reduce((count,curve)=>count+curve.points.length,0);
   if(points<=maxCachedPoints){
    while(plotCache.size>=maxCachedPlots||cachedPoints+points>maxCachedPoints){
     const oldest=plotCache.keys().next().value;
     cachedPoints-=plotCache.get(oldest).points;plotCache.delete(oldest);
    }
    plotCache.set(key,{curves:next,points});cachedPoints+=points;
   }
   return next;
  }
  function decorate(rows,next){
   // Curves of several routine cycles are told apart by their cycle number.
   const cycleOf=new Map(rows.map(row=>[row.artifactId,acquisition(row.meta||artifactMetadata(row.artifactId)).routineCycle]));
   if(new Set([...cycleOf.values()].filter(Boolean)).size>1)
    next=next.map(curve=>{const cycle=cycleOf.get(curve.artifactId);return cycle?{...curve,seriesCycle:cycle,label:curve.label+' · '+tr('循环 ','Cycle ')+cycle}:curve;});
   if(rows.length>1){
    const names=new Map();
    for(const group of historyRuns())for(const run of group.runs)for(const entry of run.entries)names.set(entry.ref.artifactId,run.name);
    if(new Set(rows.map(row=>names.get(row.artifactId))).size>1)
     next=next.map(curve=>names.has(curve.artifactId)?{...curve,seriesRun:ws.plotScope==='page'?names.get(curve.artifactId).match(/#\d+$/)?.[0]||names.get(curve.artifactId):names.get(curve.artifactId)}:curve);
   }
   return next;
  }
  function graphSettings(s){
   const scope=scopeId(s);
   return scope?s.ui.scopedGraphs[scope]||model.initial().ui.graphs:s.ui.graphs;
  }
  function syncGraphSettings(s=state()){
   const settings=graphSettings(s);
   ws.frameLayout=String(settings.count);
   const allowed=frameOptions(s);
   const scope=scopeId(s),page=s.pages.find(p=>p.id===scope);
   if(page?.kind==='time'&&!s.ui.scopedGraphs[scope]&&settings.kinds[0]==='iv')settings.kinds=['it',...settings.kinds.slice(1).filter(kind=>kind!=='it'),'iv'].slice(0,settings.kinds.length);
   const fallback=allowed.filter(kind=>!settings.kinds.includes(kind));
   ws.frameKinds=settings.kinds.map((kind,index)=>allowed.includes(kind)||model.parseXyKind(kind)?kind:fallback.shift()||allowed[index%allowed.length]);
   const current=scopePage(s),pmu=current?.kind==='pulse'&&current.timing?.testMode!=='smu-sweep'||current?.kind==='time'&&current.timing?.mode===model.TIME_PMU_MODE;
   ivVoltage=pmu&&autoSource(settings.sources[0])?(ws.plotScope==='page'&&!String(settings.sources[0]||'').split('\n').some(id=>id&&id!==LATEST)?
    tr('脉冲电压 (V)','Pulse voltage (V)'):tr('电压 (V)','Voltage (V)')):null;
   if(current&&autoSource(settings.sources[0])){
    ws.frameKinds[0]=resolvedPrimary(s,current,primary(s,settings,current));
   }
   ws.frameSelections=[...settings.sources];
   if(ws.layoutField?.control)ws.layoutField.control.value=ws.frameLayout;
  }
  function saveGraphSetting(index,field,value){
   const s=state(),settings=graphSettings(s),scope=scopeId(s);
   const original=settings.kinds[0],savePrimary=index===0&&field==='kind';
   if(!s.ui.scopedGraphs[scope]&&scope)settings.primaryAxis='auto';
   settings.kinds=[...ws.frameKinds];
   if(savePrimary){settings.primaryAxis='manual';binding=null;}
   else settings.kinds[0]=original;
   if(index<0)settings.count=Number(value);
   else if(field==='kind'){
    // R-20261209-033: choosing axes never adds data; plot 2 and later show only records put there.
    settings.kinds[index]=String(value);
   }
   else settings.sources[index]=String(value);
   if(scope)s.ui.scopedGraphs[scope]=settings;
   const next=model.validate(s);
   patchStore(next);
   ctx.project.capture?.();
   syncGraphSettings();
   applyFrameLayout();
   if(index>=0&&field==='kind')createFramePlot(index);
   refreshRawTables();
   renderHistory(next);
   for(const item of ws.plots)item?.requestRender?.('frame-setting');
  }
  function refreshRawTables(){
   const available=sources();
   for(let index=0;index<ws.frameTables.length;index++){
    const raw=ws.frameKinds[index]==='raw';
    // An empty raw table renders no rows and only stray column chrome; show the
    // same centred empty message the scientific plots use instead.
    const showTable=hasRows=>{
     if(ws.frameTableHosts[index]?.style)ws.frameTableHosts[index].style.display=raw&&hasRows?'':'none';
     const empty=ws.frameTableEmpty[index];
     if(empty){empty.textContent=tr('暂无可显示的数据','No data to display');if(empty.style)empty.style.display=raw&&!hasRows?'':'none';}
    };
    if(ws.framePlotHosts[index]?.style)ws.framePlotHosts[index].style.display=raw?'none':'';
    showTable(false);
    if(!raw)continue;
    const ref=frameSources(index,available)[0];
    if(!ref){ws.frameTables[index].setData([],[]);continue;}
    const cols=ctx.data.artifacts.columnMetadata(ref.artifactId);
    if(!Array.isArray(cols)||!cols.length){ws.frameTables[index].setData([],[]);continue;}
    const count=Math.min(200,...cols.map(col=>Number(col.length)||0));
    if(count<1){ws.frameTables[index].setData([],[]);continue;}
    showTable(true);
    const slices=cols.map(col=>ctx.data.artifacts.readColumnRange(ref.artifactId,
     col.id||col.key,{start:0,limit:count}));
    // Display only: columns that are empty in every shown row (e.g. routine
    // indices of a single test, stored as NaN in float64 buffers) are hidden,
    // and stray NaN cells show blank. The stored DataTable is unchanged.
    const blank=v=>v==null||v===''||(typeof v==='number'&&!Number.isFinite(v));
    const shown=cols.map((col,c)=>({col,values:slices[c]?.values})).filter(({values})=>
     Array.from({length:count},(_,i)=>values?.[i]).some(v=>!blank(v)));
    // R-20261210-021: every number in a column shows with the same length.
    const text=shown.map(({values})=>model.formatDataColumn(Array.from({length:count},(_,i)=>blank(values?.[i])?null:values[i])));
    const rows=Array.from({length:count},(_,i)=>Object.fromEntries(shown.map(({col},c)=>
     [col.key||col.id,text[c][i]===''?null:text[c][i]])));
    ws.frameTables[index].setData(shown.map(({col})=>({key:col.key||col.id,
     label:col.name||col.key||col.id})),rows);
   }
  }
  // This receipt belongs to the project/run which was started, not to an
  // older deferred publication or the scope the user happened to switch to.
  function finishRunPlots(update){
   const f=ws.foregroundRun;
   if(!f||!update.activeProjectRun||update.runId!==f.id)return;
   f.pageId=update.run?.currentStage?.pageId||ws.runPageId||f.pageId;
   if(update.publicationDeferred||update.publishError){
    // Failure may legitimately leave partial rows in history. They are never called complete.
    f.complete=false;f.awaiting=Boolean(update.publicationDeferred);f.expected=[];return;
   }
   f.awaiting=false;f.hydrated=false;f.expected=(update.published?.artifacts||[update.published]).map(row=>row?.artifactId).filter(Boolean);
   f.complete=update.run?.state==='completed'&&f.expected.length>0;
  }
  // Cheap on steady-state renders: catalogVersion changes only on a data notification.
  // The focused run is matched by owner + run ID; otherwise a reopened page may
  // repair from its own latest record, but never from another test's schema.
  function resolvedPrimary(s,page,base){
   if(base==='raw'||ws.historyLoading&&!ws.foregroundRun)return base;
   const f=ws.foregroundRun,status=measurementRuntime.status({summary:true}),scope=scopeId(s),r=recipe(page);
   const focused=f&&status.activeProjectRun&&status.runId===f.id&&scope===f.scope;
   const recipeMatches=!f?.recipes?.[page.id]||f.recipes[page.id]===r.first;
   // A failed/cancelled co-run may still return verified partial PMU or SMU
   // records. Resolve the best explicit clock axis only after the retained
   // artifact receipt, without re-labelling the run as complete.
   const corunReturned=r.corun&&recipeMatches&&!f?.awaiting&&f?.expected?.length&&!status.run.running&&!status.saving;
   if(focused&&(!f.complete||!recipeMatches)&&!corunReturned){
    // Never replace a deliberate manual axis, introduce a derived value
    // before its windows exist, or borrow another stage's source. Keep this
    // temporary raw axis while saving/awaiting and for any retained partial
    // acquisition; the complete current group's receipt restores its preset.
    if(recipeMatches&&r.liveFirst&&!manualPrimary(s,graphSettings(s),r)&&
       (status.run.running||status.saving||f.awaiting||f.expected?.length))return r.liveFirst;
    return base;
   }
   if(!focused&&ws.plotScope!=='page')return base;
   const project=ctx.project?.current?.(),owner=project?.history??project?.id??project?.projectId;
   if(binding&&binding.owner===owner&&binding.focus===(focused?f:null)&&binding.base===base&&binding.scope===scope&&
      binding.pageId===page.id&&binding.first===r.first&&binding.version===catalogVersion)return binding.kind;
   const group=runSources(sources(s));
   const current=group.filter(ref=>{
    const meta=ref.meta||artifactMetadata(ref.artifactId),run=acquisition(meta);
    if(run.pageId!==page.id||run.pageKind&&run.pageKind!==page.kind)return false;
    const saved=meta?.metadata?.dktsSettings;
    return !saved||recipe(saved).first===r.first;
   });
   let kind=base;
   if(current.length){
    // Deliberately do not include the frame's chosen historical comparisons here.
    // Manual vertical / one-point curves are valid. The projection cache supplies
    // the very same displayed curves to the next repaint; no raw store mutation.
    const opts=[base,...current.map(recordKind),r.first,...r.kinds,'it','vt','iv'];
    const candidates=[...new Set(opts.filter(k=>k&&k!=='raw'&&(!isTargetPlot(k)||k===base)))];
    kind=candidates.find(k=>axisPossible(k,current))||base;
   }
   binding={owner,focus:focused?f:null,base,scope,pageId:page.id,first:r.first,version:catalogVersion,kind};return kind;
  }
  // A hole in the old 65536-row preview cannot disqualify a legitimate manual
  // axis. Use the same full index as the plot and defer fallback while it builds.
  function axisPossible(k,refs){
   if(!engine)return curves(k,refs).some(c=>c.points.some(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
   const plans=app.plansFor(k,refs);if(!plans.length)return false;
   if(plans.reduce((n,p)=>n+p.total,0)<=768)return engine.smallPossible(plans);
   const owner=projectKey();if(checkOwner!==owner){checks.clear();checkOwner=owner;}
   const key=JSON.stringify([k,plans.map(p=>[p.id,p.revision,p.target,p.ref.plotSignal,p.total])]);
   if(checks.has(key))return checks.get(key)!==false;
   const ticket={};checks.set(key,ticket);const scope=scopeId(state()),focus=ws.foregroundRun;
   const current=()=>!disposed&&owner===projectKey()&&checks.get(key)===ticket&&scope===scopeId(state())&&focus===ws.foregroundRun;
   engine.possible(plans,current).then(yes=>{
    if(disposed||owner!==projectKey()||checks.get(key)!==ticket)return;checks.set(key,yes);
    // A completion from another tab/project must never switch the user's frame.
    binding=null;if(scope!==scopeId(state())||focus!==ws.foregroundRun||yes)return;
    if(followsRun(0))reselect();
   },()=>{if(checks.get(key)===ticket)checks.delete(key);});
   while(checks.size>32)checks.delete(checks.keys().next().value);
   return true;
  }
  app.closePlotQueries=()=>{disposed=true;checks.clear();engine?.dispose();};
  function reselect(){
   if(ws.frameKinds?.length&&followsRun(0)){
    const s=state(),p=scopePage(s);
    if(p){
     const kind=resolvedPrimary(s,p,primary(s,graphSettings(s),p));
     if(ws.frameKinds[0]!==kind){ws.frameKinds[0]=kind;createFramePlot(0);}
    }
   }
  }
  function invalidatePlotCatalog(){clearPlotCache();catalogVersion++;}
  app.invalidatePlotCatalog=invalidatePlotCatalog;
  function refreshData(){
   invalidatePlotCatalog();
   reselect();
   refreshRawTables();
   if(ws.historyHost)renderHistory(state());
   for(const item of ws.plots)item?.requestRender?.('data-artifacts');
  }
  // Put chosen records in a frame. A frame whose plot type cannot draw them (Id–Vg for a
  // drain-only sweep, R-20261208-013) switches to the first type that can.
  // R-20261209-039: the plot a record was made for — its Outputs against its sweep, or the
  // first plot of its test type.
  function recordKind(ref){
   const meta=ref.meta||artifactMetadata(ref.artifactId),scope=meta?.metadata?.dktsScope,run=acquisition(meta);
   if(Array.isArray(scope?.outputColumns)&&scope.outputColumns.length&&scope.xColumn){
    const kind='xy|'+scope.xColumn+'|'+scope.outputColumns.join(',');
    if(model.parseXyKind(kind))return kind;
   }
   const pageKind=scope?.pageKind||run.pageKind;
   if(pageKind==='dc'&&scope?.settings?.dc?.terminals?.G?.role==='X')return 'transfer';
   if(pageKind==='time')return 'it';
   return pagePlots[pageKind]?.[0]||null;
  }
  // A plot draws a selection only when a curve has a drawable point, and a curve of several
  // points spreads along X: an output record on Id–Vg is a vertical stack at one Vg, not a curve.
  const draws=(kind,refs)=>curves(kind,refs).some(curve=>{
   const xs=(curve.points||[]).filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)).map(p=>p.x);
   return xs.length===1||new Set(xs).size>1;
  });
  function showRecords(index,ids){
   saveGraphSetting(index,'source',sourceWith(index,ids));
   const kind=ws.frameKinds[index];
   if(!ids.length||kind==='raw')return true;
   const refs=sources().filter(ref=>ids.includes(ref.artifactId));
   if(!refs.length)return true;
   // R-20261209-039: the current plot stays when it draws them; otherwise their own plot.
   const own=[...new Set(refs.map(recordKind).filter(Boolean))];
   const candidates=[kind,...own,
    ...frameOptions(state()).filter(option=>option!=='raw'&&!isTargetPlot(option))];
   // A plot this view does not list is drawn as the same X / Y pair, which every view accepts.
   const allowed=new Set(frameOptions(state()));
   const AS_XY={iv:'xy|drainVoltageV|drainCurrentA',transfer:'xy|gateVoltageV|drainCurrentA',it:'xy|timeS|drainCurrentA',vt:'xy|timeS|drainVoltageV',rt:'xy|timeS|retentionResistanceOhm'};
   const usable=option=>allowed.has(option)||model.parseXyKind(option)?option:AS_XY[option]||null;
   const better=[...new Set(candidates.map(usable).filter(Boolean))].find(option=>draws(option,refs));
   if(!better)return false;
   if(better===kind)return true;
   saveGraphSetting(index,'kind',better);
   return better;
  }
  Object.assign(app,{finishRunPlots,ivVoltageTitle,LATEST,selectedIds,followsRun,sourceWith,showRecords});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','resultsPanel',Object.freeze({attach}),{replace:true});
})();

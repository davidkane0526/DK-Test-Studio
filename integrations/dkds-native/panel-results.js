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
   const keepRun=followsRun(index)&&measurementRuntime.status().run.running;
   return (keepRun&&list.length?[LATEST,...list]:list).join('\n');
  }
  // R-20261209-045: a plot that follows the run must be able to draw it. A test switched from DC to
  // Pulse I–V kept Ids–Vg, which skips PMU rows, so plot 1 waited forever; take this test's own plot.
  // A custom X / Y on the programmed DC sweep level (Outputs vs Xsweep) has no column in a
  // pulse or time run either, so it is replaced the same way.
  function fitRunPlots(){
   const s=state(),options=frameOptions(s),allowed=new Set(options);
   const runKind=s.pages.find(page=>page.id===ws.runPageId)?.kind;
   const dcOnly=kind=>{const xy=model.parseXyKind(kind);return !!xy&&[xy.x,...xy.y].some(key=>/^plannedX/.test(key));};
   ws.frameKinds.forEach((kind,index)=>{
    if(!followsRun(index)||kind==='raw'||allowed.has(kind))return;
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
  const baseRunId=run=>String(run?.routineRunId||run?.runId||'').replace(/-(?:PMU\d+-[12]|e\d+)$/i,'');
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
    const group=groups.get(key),id=baseRunId(entry.run)||entry.ref.artifactId;group.count++;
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
   const status=measurementRuntime.status();
   // R-20261211-001: a measurement started while the history loads still shows its own data.
   if(ws.historyLoading&&!status.activeProjectRun)return [];
   // A new round hides the previous one as soon as it starts.
   const focused=ws.foregroundRun&&status.activeProjectRun&&status.runId===ws.foregroundRun.id&&
    (scopeId(state())===ws.foregroundRun.scope||status.run.running&&runInScope());
   const data=available.map(ref=>({ref,run:acquisition(ref.meta||artifactMetadata(ref.artifactId))}));
   // PMU channels and P1-04 time events of one run are published separately.
   const runKey=run=>String(run.runId||'').replace(/-(?:PMU\d+-[12]|e\d+)$/i,'');
   const matching=focused?data.filter(({run})=>run.routineRunId===ws.foregroundRun.id||runKey(run)===ws.foregroundRun.id):data;
   const latest=matching.filter(({run})=>run.runId).sort((a,b)=>
    (Date.parse(b.run.timestamp)||0)-(Date.parse(a.run.timestamp)||0)||
    (b.run.routineCycle||0)-(a.run.routineCycle||0)||(b.run.stageIndex||0)-(a.run.stageIndex||0))[0];
   if(!latest)return focused?[]:available.length===1?available:[];
   // R-20261201-015: all cycles of one multi-count run stay together.
   const groupKey=run=>run.routineRunId||runKey(run);
   return matching.filter(({run})=>groupKey(run)===groupKey(latest.run)).map(({ref})=>ref);
  }
  function openRunResults(page,runId,routine=false){
   ws.editorOpen=false;
   ws.plotScope=routine?'routine':'page';
   ws.foregroundRun={id:runId,scope:routine?page.routineId:page.id};
   const s=model.select(state(),page.id),settings=graphSettings(s);
   const savedView=s.ui.scopedGraphs[ws.foregroundRun.scope];
   const preferred=page.kind==='dc'&&page.dc?.terminals?.G?.role==='X'?'transfer':
    page.kind==='time'?'it':pagePlots[page.kind]?.[0]||'raw';
   // R-20261209-004: a DC run shows its Outputs against the programmed Xsweep in plot 1.
   const outputs=model.dcOutputsKind(page);
   if(outputs)settings.kinds[0]=outputs;
   // R-20261209-018: a time sweep plots against time; the old Ids–Vds default is replaced.
   else if(page.kind==='time'&&settings.kinds[0]==='iv')settings.kinds[0]='it';
   // Keep axes the user chose for this view; drop every previous-round curve.
   else if(!savedView||!frameOptions(s).includes(settings.kinds[0])&&!model.parseXyKind(settings.kinds[0]))settings.kinds[0]=preferred;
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
  let cachedPoints=0;
  function clearPlotCache(){plotCache.clear();cachedPoints=0;}
  app.clearPlotCache=clearPlotCache;
  function curves(axis='iv',rows=sources()){
   let target=null;if(isTargetPlot(axis)){try{target=model.targetForAxis(model.dcTargetColumns(active()),axis);}catch{return [];}}
   const key=JSON.stringify([axis,target,...rows.map(row=>[row.artifactId,row.name,
    ctx.data.artifacts.artifactRevision?.(row.artifactId)||0])]);
   const cached=plotCache.get(key);
   if(cached){plotCache.delete(key);plotCache.set(key,cached);return cached.curves;}
   const available=target?.needsVector?rows.filter(row=>{const state=acquisition(row.meta||artifactMetadata(row.artifactId)).runState;return !state||state==='completed';}):rows;
   const refs=['it','vt'].includes(axis)?available.map(row=>({...row,
    timeSignals:acquisition(row.meta||artifactMetadata(row.artifactId)).timeSignals})):available;
   let next=model.curvesFromArtifacts(refs,ctx.data.artifacts,{axis:isTargetPlot(axis)?'target':axis,target});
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
   ws.frameSelections=[...settings.sources];
   if(ws.layoutField?.control)ws.layoutField.control.value=ws.frameLayout;
  }
  function saveGraphSetting(index,field,value){
   const s=state(),settings=graphSettings(s),scope=scopeId(s);
   settings.kinds=[...ws.frameKinds];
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
  function refreshData(){
   clearPlotCache();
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
  Object.assign(app,{LATEST,selectedIds,followsRun,sourceWith,showRecords});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','resultsPanel',Object.freeze({attach}),{replace:true});
})();

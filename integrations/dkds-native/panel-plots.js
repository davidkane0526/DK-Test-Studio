(()=>{
 'use strict';
 // Plot windows: curves, axes, zoom and image export.
 // This is an acquisition estimate, never a synthetic measurement or completion receipt.
 function plotProgress(run,model,tr,now=Date.now()){
  if(!run?.running||run.state!=='running'||run.stopRequestedAt)return null;
  const total=run.totalPoints,received=run.receivedRows??run.totalRows;
  if(Number.isSafeInteger(received)&&received>0&&Number.isSafeInteger(total)&&total>0){
   return received<total?{label:tr('正在接收数据','Receiving data'),detail:received.toLocaleString()+' / '+total.toLocaleString()+tr(' 点',' points'),value:Math.min(99,Math.floor(received/total*100))}:
    {label:tr('正在准备曲线','Preparing curves'),detail:tr('已接收数据，等待可绘制的读数','Data received; waiting for plottable readings'),value:null};
  }
  const timer=run.moduleTimer,at=model.smuPulseProgress(timer,now),duration=timer?.points*timer?.pointMs;
  if(at&&Number.isFinite(duration)&&duration>0&&Number.isFinite(timer.startedAt)){
   if(at.reading)return {label:tr('等待读回数据','Waiting for readback'),detail:tr('已到预计脉冲时长','Estimated pulse duration elapsed'),value:null};
   const value=Math.min(99,Math.max(0,Math.floor((now-timer.startedAt)/duration*100)));
   return {label:tr('SMU 脉冲 · 预计 ','SMU pulse · est. ')+value+'%',detail:tr('第 ','Segment ')+at.segment+'/'+at.segments+tr(' · 约剩 ',' · about ')+at.leftS+' s',value};
  }
  return {label:tr('正在采集数据','Acquiring data'),detail:tr('等待仪器返回读数','Waiting for instrument readings'),value:null};
 }
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,xyName,xyTitle,isTargetPlot,state,active,artifactMetadata,acquisition,sources,selectedIds,
   followsRun,sourceWith,runInScope,historyRuns,frameSources,curves,saveGraphSetting,exportOriginalCsv}=late;
  const {popoverWithBody,model,units,targetPlotKeys,measurementRuntime,LATEST}=app;
  Object.assign(app,{scopedSource,targetPlotKey,createFramePlot,requestLivePlotFrames,frameCsv,copyFrameText,openAxisPicker,
   exportFrameImage,frameDataMenu,refreshPlotProgress});
  const progressSurfaces=[];
  function progressSurface(index,host){
   if(progressSurfaces[index]?.host===host)return progressSurfaces[index];
   // A single persistent HTML status in the PlotView travels with the plot
   // to detached placements. Core Layout, Note and Meter own its appearance.
   const overlay=units.layout.create(host,{variant:'identity',className:'dkts-plot-progress',geometry:{position:'absolute',inset:'0'}});
   overlay.setAttribute('data-dkts-plot-progress',String(index+1));overlay.hidden=true;
   const center=units.layout.create(overlay,{variant:'overlay-center',className:'dkts-plot-progress-center',geometry:{position:'absolute',padding:'12px'}});
   const content=units.layout.create(center,{variant:'surface-header-stack',className:'dkts-plot-progress-content',geometry:{width:'100%',maxWidth:'190px'}});
   const title=units.note.create(content,{variant:'normal',text:''});
   const detail=units.note.create(content,{variant:'meta',text:''});
   const meter=units.meter.create(content,{variant:'thin',min:0,max:100,value:0,valueText:()=>title.textContent+' · '+detail.textContent});
   const obj={host,overlay,title,detail,meter,hasData:false,visible:false,lastKey:'',error:false};
   progressSurfaces[index]=obj;return obj;
  }
  function renderProgress(index,status=measurementRuntime.status({summary:true})){
   const surface=progressSurfaces[index];if(!surface)return;
   const active=status.activeProjectRun&&status.runId&&status.runId===ws.foregroundRun?.id&&
    !status.saving&&!status.shutdownUnknown&&ws.frameKinds[index]!=='raw'&&followsRun(index)&&runInScope();
   const value=active&&!surface.hasData&&!surface.error?plotProgress(status.run,model,tr):null;
   const key=value?JSON.stringify(value):'';
   if(key===surface.lastKey)return;
   surface.lastKey=key;surface.visible=!!value;overlayVisible(surface.overlay,surface.visible);
   if(!value)return;
   surface.title.textContent=value.label;surface.detail.textContent=value.detail;
   surface.meter.setValue(value.value??0);
   surface.meter.element.setAttribute('aria-label',value.label);
   if(value.value===null)surface.meter.element.removeAttribute('aria-valuenow');
   surface.meter.element.setAttribute('aria-valuetext',value.label+' · '+value.detail);
  }
  function overlayVisible(overlay,show){overlay.hidden=!show;}
  // Clock-only refresh: never rebuild curves or scan the measurement plan.
  function refreshPlotProgress(status=measurementRuntime.status({summary:true})){
   progressSurfaces.forEach((_,index)=>renderProgress(index,status));
  }
  // R-20261209-024: a plot window keeps the log / linear Y axis the user chose when it is redrawn
  // (another test type, page or plot kind).
  const axisPrefs=ctx.ui.settings.define('plot-axes',{defaults:{logY:''}});
  const logFrames=()=>new Set(String(axisPrefs.get('logY')||'').split(',').filter(Boolean));
  function rememberScale(index,type){
   const frames=logFrames();
   if(type==='log')frames.add(String(index));else frames.delete(String(index));
   axisPrefs.set({logY:[...frames].sort().join(',')});
  }
  // A progress event only changes the visible curves following this run. Settings,
  // final publication, resize and graph-visibility events have their own redraws.
  function requestLivePlotFrames(update){
   if(!update.activeProjectRun||ws.foregroundRun?.id!==update.runId||!runInScope())return;
   ws.plots.forEach((plot,index)=>{
    const card=ws.frameCards[index];
    if(card?.style?.display==='none'||ws.frameKinds[index]==='raw'||!followsRun(index))return;
    // Moving a PlotView outside its home area must not freeze it in editor mode.
    if(ws.editorOpen&&ws.plotRegion?.contains?.(card))return;
    plot?.requestRender?.('measurement-batch');
   });
  }
  function scopedSource(index){
   const rows=frameSources(index);
   return rows.length===1?rows[0]:null;
  }
  function targetPlotKey(page,kind){try{return JSON.stringify(model.targetForAxis(model.dcTargetColumns(page),kind));}catch{return 'null';}}
  // R-20261201-015: axis titles carry one SI prefix ("电流 (fA)") so ticks are
  // plain numbers; the view gets 5 % margin around the data. Display only — data untouched.
  const SI_PREFIXES=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f'],[1e-18,'a']];
  // Scan the existing display points directly; never concatenate all traces just to find limits.
  const extent=()=>({lo:Infinity,hi:-Infinity});
  function include(range,value){if(Number.isFinite(value)){range.lo=Math.min(range.lo,value);range.hi=Math.max(range.hi,value);}}
  function siScale(range){
   const max=range.lo<=range.hi?Math.max(Math.abs(range.lo),Math.abs(range.hi)):0;
   if(!max)return [1,''];
   return SI_PREFIXES.find(([k])=>max>=k*0.9995)||SI_PREFIXES.at(-1);
  }
  function prefixedTitle(title,prefix){
   return String(title).replace(/\((A|V|s|Ω)\)$/,(all,unit)=>'('+prefix+unit+')');
  }
  const baseUnit=title=>String(title).match(/\((A|V|s|Ω)\)$/)?.[1]||'';
  // R-20261209-017: on a log Y axis the title keeps the bare unit ("Ids (A)") and each
  // decade tick carries its own prefix ("100 pA", "1 nA", "1 µA").
  function prefixedTick(v,unit){
   const [k,p]=SI_PREFIXES.find(([k])=>Math.abs(v)>=k*0.9995)||SI_PREFIXES.at(-1);
   return Number((v/k).toPrecision(3))+' '+p+unit;
  }
  function scaledTickFormat(state,axis){
   return (value,index,nodes)=>{const v=Number(value);if(!Number.isFinite(v))return String(value);
    // Dense axes label every other tick, anchored at zero.
    if(Array.isArray(nodes)&&nodes.length>7&&Number.isInteger(index)){const zero=nodes.findIndex(node=>Number(node?.__data__)===0),anchor=zero>=0?zero:0;if(Math.abs(index-anchor)%2===1)return '';}
    if(v===0)return '0';
    if(axis!=='x'&&state.logY)return prefixedTick(v,state.units[axis]||'');
    // R-20261209-018: enough digits for the tick spacing, so a narrow range does not repeat "11.23".
    const ticks=Array.isArray(nodes)?nodes.map(node=>Number(node?.__data__)).filter(Number.isFinite):[];
    const step=ticks.length>1?Math.abs(ticks[1]-ticks[0])/state[axis]:0,x=v/state[axis];
    const digits=step>0?Math.min(12,Math.max(4,Math.floor(Math.log10(Math.abs(x)))-Math.floor(Math.log10(step))+2)):4;
    return String(Number(x.toPrecision(digits)));};
  }
  function paddedDomain({lo,hi},share=0.05){
   if(lo>hi)return null;
   const span=hi-lo||Math.abs(hi)||1;
   return [lo-span*share,hi+span*share];
  }
  function axisDomain(range,absolute,share,log){
   const linear=paddedDomain(range,share);
   if(!log||!linear||linear[0]>0||!(absolute.lo>0&&absolute.hi>=absolute.lo))return linear;
   const lo=Math.log10(absolute.lo),hi=Math.log10(absolute.hi),margin=Math.max(.08,(hi-lo)*share);
   return [10**Math.max(-323,lo-margin),10**Math.min(308,hi+margin)];
  }
  function createFramePlot(index){
   const host=ws.framePlotHosts[index];if(!host)return null;
   if(ws.lodSlots?.[index])app.lodEngine?.release(ws.lodSlots[index]);
   const slot=app.lodEngine?.slot();if(!ws.lodSlots)ws.lodSlots=[];ws.lodSlots[index]=slot;
   ws.plots[index]?.dispose?.();
   const progress=progressSurface(index,host);progress.hasData=false;progress.error=false;
   const kind=ws.frameKinds[index]||'iv';
   let target=null;if(isTargetPlot(kind)){try{target=model.targetForAxis(model.dcTargetColumns(active()),kind);}catch{}}
   const xy=model.parseXyKind(kind);
   const ivTitle=()=>index===0&&kind==='iv'&&app.ivVoltageTitle?.()||tr('漏极电压 (V)','Drain voltage (V)');
   const title=xy?xyTitle(xy.x):isTargetPlot(kind)?(target?target.x.signal+(target.x.unit?' ('+target.x.unit+')':''):'X'):['it','vt','rt'].includes(kind)?tr('时间 (s)','Time (s)'):kind==='transfer'?tr('栅极电压 (V)','Gate voltage (V)'):ivTitle();
   // Core keeps no view state of its own: getView/setView make zoom, pinch
   // and the toolbar +/−/home work; the default view is the padded data range.
   const scale={x:1,y:1,y2:1,logY:false,units:{}};let instance=null,padded={},userView=null,viewRun=null;
   const baseTitles={};
   // R-20261209-005: with two or more Y signals the first stays on the left axis and the rest
   // go to the DKDS right axis (own range and ticks), drawn dashed.
   const rightKeys=xy&&xy.y.length>1?xy.y.slice(1):[],rightNames=new Set(rightKeys.map(xyName));
   const onRight=curve=>rightNames.has(curve?.seriesSignal);
   const unitsOf=keys=>[...new Set(keys.map(key=>model.XY_SIGNALS[key][1]))];
   const curvesWithAxes=()=>{
    if(index===0&&kind==='iv')baseTitles.x=ivTitle();
    const following=followsRun(index),runKey=following?String(ws.foregroundRun?.id||''):'';
    if(following&&runKey!==viewRun){viewRun=runKey;userView=null;}
    const logY=(instance?.displayYAxisType||instance?.target?.dataset?.dkdsYScale)==='log';
    // CSS pixels, not total source rows, govern display resolution.
    const last=instance?.lastRender,fit=last?.width>0&&last?.innerW>0?last.width-last.innerW:62+(rightNames.size?80:24);
    const width=Math.max(1,Math.round((host.clientWidth||300)-fit));
    const plannedX=following&&xy&&/^plannedX/.test(xy.x)?model.dcXRange(active()):null;
    const viewport={width,xDomain:userView?.xDomain,plannedX,logY,slot,render:()=>{if(instance&&ws.plots[index]===instance)instance.requestRender?.('viewport-lod');}};
    const list=(frameCurves(index,viewport)||[]).map(curve=>onRight(curve)?{...curve,yAxis:'right',dash:curve.dash??'6 3',label:curve.label+tr('（右轴）',' (right axis)')}:curve);
    // Use the exact curves about to be drawn, not received-row counts or a
    // guessed readiness flag. Invalid/missing X/Y pairs do not hide progress.
    progress.hasData=list.some(curve=>curve.visible!==false&&curve.points?.some(point=>Number.isFinite(point?.x)&&Number.isFinite(point?.y)&&(!logY||point.y!==0)));
    progress.error=!!slot?.error;renderProgress(index);

    const xs=extent(),left=extent(),right=extent(),leftAbs=extent(),rightAbs=extent();
    let hasLeft=false,hasPoints=false;
    for(const curve of list){
     const rightAxis=onRight(curve),range=rightAxis?right:left,absolute=rightAxis?rightAbs:leftAbs;
     if(!rightAxis)hasLeft=true;
     const b=curve.bounds;
     if(b&&Number.isFinite(b.xMin)){hasPoints=true;include(xs,b.xMin);include(xs,b.xMax);include(range,b.yMin);include(range,b.yMax);if(logY){if(b.absMin>0)include(absolute,b.absMin);if(b.absMax>0)include(absolute,b.absMax);}}
     else for(const point of curve.points||[]){hasPoints=true;include(xs,point.x);include(range,point.y);if(logY&&point.y)include(absolute,Math.abs(point.y));}
    }
    const ys=hasLeft?left:right,y2s=hasLeft?right:extent();
    const leftUnits=rightNames.size?unitsOf(xy.y.slice(0,1)):xyUnits;
    const [sx,px]=siScale(xs),[sy,py]=leftUnits.length>1?[1,'']:siScale(ys),[sy2,py2]=unitsOf(rightKeys).length===1?siScale(y2s):[1,''];scale.x=sx;scale.y=sy;scale.y2=sy2;
    scale.logY=(instance?.displayYAxisType||instance?.target?.dataset?.dkdsYScale)==='log';scale.units={y:baseUnit(baseTitles.y),y2:baseUnit(baseTitles.y2||'')};
    if(instance?.spec){instance.spec.xTitle=prefixedTitle(baseTitles.x,px);instance.spec.yTitle=prefixedTitle(baseTitles.y,scale.logY?'':py);if(baseTitles.y2)instance.spec.y2Title=prefixedTitle(baseTitles.y2,scale.logY?'':py2);}
    // Same gap in pixels on both axes: a wide, low plot needs a larger Y share.
    const ratio=host.clientWidth&&host.clientHeight?(host.clientWidth-80)/Math.max(40,host.clientHeight-80):1,share=0.05*Math.min(3,Math.max(1.4,ratio));
    // R-20261209-022: a new run resets the view of the frames that follow it; an Xsweep
    // frame spans the programmed range from the first point.
    const plan=plannedX;
    if(plan&&hasPoints)for(const value of plan)include(xs,value);
    const xd=paddedDomain(xs),yd=axisDomain(ys,hasLeft?leftAbs:rightAbs,share,logY),y2d=axisDomain(y2s,rightAbs,share,logY);padded=xd&&yd?{xDomain:xd,yDomain:yd,...(y2d?{y2Domain:y2d}:{})}:{};
    return list;
   };
   const xyUnits=xy?unitsOf(xy.y):[];
   const axisTitle=keys=>{const units=unitsOf(keys);return keys.map(xyName).join(', ')+(units.length===1?' ('+units[0]+')':'');};
   if(rightKeys.length)baseTitles.y2=axisTitle(rightKeys);
   const yTitleText=xy?axisTitle(rightKeys.length?xy.y.slice(0,1):xy.y):isTargetPlot(kind)?(target?target.y.signal+(target.y.unit?' ('+target.y.unit+')':''):'Y'):kind==='vt'?tr('电压 (V)','Voltage (V)'):kind==='rt'?tr('电阻 (Ω)','Resistance (Ω)'):tr('电流 (A)','Current (A)');
   baseTitles.x=title;baseTitles.y=yTitleText;
   instance=units.scientificPlot.create(host,{variant:'curve',minHeight:120,margin:{left:62,bottom:app.PLOT_MARGIN_BOTTOM||58},
    legend:{placement:'top',maxRows:2},
    source:'dkts-native-frame-'+(index+1),xTickFormat:(app.spacedXTicks||(f=>f))(scaledTickFormat(scale,'x')),yTickFormat:scaledTickFormat(scale,'y'),y2TickFormat:scaledTickFormat(scale,'y2'),
    xTitle:title,yTitle:yTitleText,...(baseTitles.y2?{y2Title:baseTitles.y2}:{}),
    yScaleType:logFrames().has(String(index))?'log':'linear',onDisplayScaleChanged:({axis,type})=>{if(axis==='y')rememberScale(index,type);},
    emptyText:()=>progress.visible?'':slot?.error?tr('曲线读取失败：','Plot read failed: ')+slot.error:slot?.pending?tr('正在准备曲线…','Preparing curves…'):
     tr('暂无可显示的数据','No data to display'),
    getCurves:curvesWithAxes,getMarkers:()=>[],
    // R-20261210-010: hovering a point shows its number and its x and y with names and SI units.
    formatPointTooltip:({curve,point,index:at})=>{
     const part=text=>{const m=/^(.*?)\s*\(([^()]*)\)\s*$/.exec(String(text||''));
      return m?[m[1],m[2].replace(/^[GMkmµunpf](?=[AVΩsFS])/,'')]:[String(text||''),''];};
     const [xName,xUnit]=part(baseTitles.x||title),[yName,yUnit]=part(curve.yAxis==='right'&&baseTitles.y2?baseTitles.y2:baseTitles.y||yTitleText);
     return [...(curve.label?[curve.label]:[]),tr('序号 ','No. ')+((point?.raw?.rowIndex??point?.rowIndex??at)+1),
      xName+' = '+late.formatSi(point.x,xUnit),yName+' = '+late.formatSi(point.y,yUnit)];
    },
    // R-20261209-004: a box drawn on the plot (no other box action here) zooms to that box.
    onRangeSelect:selection=>{
     const xs=[selection?.xMin,selection?.xMax],ys=[selection?.yMin,selection?.yMax];
     if(![...xs,...ys].every(Number.isFinite)||xs[0]===xs[1]||ys[0]===ys[1])return;
     const y2s=[selection?.y2Min,selection?.y2Max];
     instance?.setView?.({xDomain:xs,yDomain:ys,...(y2s.every(Number.isFinite)&&y2s[0]!==y2s[1]?{y2Domain:y2s}:{})},{reason:'box-zoom'});
     (instance?.requestRender||instance?.render)?.call(instance,'box-zoom');
    },
    getView:()=>({...padded,...Object.fromEntries(Object.entries(userView||{}).filter(([,value])=>Array.isArray(value)))}),
    setView:(next,meta)=>{
     // Switching log/linear is not a zoom: it must not pin the X range.
     if(meta?.reason==='axis-scale-toggle'&&!userView?.xDomain){next={...next};delete next.xDomain;}
     const merged={...(userView||{}),...(next||{})};userView=Object.values(merged).some(Array.isArray)?merged:null;
     (instance?.requestRender||instance?.render)?.call(instance,'dkts-view');}
    });
   ws.plots[index]=instance;
   renderProgress(index);
   targetPlotKeys[index]=isTargetPlot(kind)?JSON.stringify(target):null;
   return instance;
  }
  // DKDS ScientificPlot colours the legend from the categorical series palette
  // but strokes uncoloured curves with its continuous colour scale, so every
  // series drew in one colour that matched no legend entry (bench 2026-12-01).
  // Give each curve an explicit palette colour; legend and line both use it.
  const SERIES_FALLBACK=['#3366cc','#dc3912','#109618','#ff9900','#0099c6','#990099','#66aa00','#dd4477','#22aa99','#994499','#316395','#b82e2e'];
  function curveLegend(curve){
   const condition=curve.seriesGroup?.split(' / ').flatMap(part=>{
    const [name,value]=part.split('=');
    if(name==='pPoint')return curve.seriesGroup.includes('pVoltageV=')?[]:['P'+value];
    if(name==='pVoltageV')return [late.sweepName('P')+' = '+value+' V'];
    if(name==='cycle'&&value!=='1')return [tr('循环 ','Cycle ')+value];
    if(['pRepeat','xRepeat','xSegment'].includes(name)&&value!=='1')return [name+' '+value];
    return [];
   })||[];
   return [curve.seriesRun,curve.seriesSignal,curve.seriesResource,curve.seriesCycle?tr('循环 ','Cycle ')+curve.seriesCycle:null,...condition].filter(Boolean).join(' · ');
  }
  function withSeriesColors(list){
   const themed=globalThis.DKDSTheme?.scientific?.()?.seriesPalette;
   const palette=Array.isArray(themed)&&themed.length>=2?themed:SERIES_FALLBACK;
   return list.map((curve,i)=>({...curve,label:curveLegend(curve)||tr('曲线 ','Series ')+(i+1),color:curve?.color||palette[i%palette.length]}));
  }
  function frameCurves(index,viewport){return withPointMarks(withSeriesColors(frameCurvesRaw(index,viewport)));}
  // Point-and-line plots: Core sizes the data points by the room there is.
  const MARKED_POINTS=8000;
  function withPointMarks(list){
   const total=list.reduce((n,curve)=>n+(curve.points?.length||0),0);
   return total>MARKED_POINTS?list:list.map(curve=>curve.lodDense?curve:({...curve,pointMarks:true}));
  }
  // Frame 「复制数据」/「导出 CSV」 (Core plot view): the curves are DKTS data, so
  // supply them as long-format rows (series, X, Y) of the points in the frame,
  // and report the copy outcome in the status bar.
  function frameCsv(index){
   const cell=value=>{const text=String(value??'');return /[",\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;};
   const rows=frameCurvesRaw(index,{full:true}).flatMap(curve=>(curve.points||[]).filter(point=>Number.isFinite(point?.x)&&Number.isFinite(point?.y))
    .map(point=>[curve.label,point.x,point.y].map(cell).join(',')));
   return rows.length?[[tr('曲线','Series'),'X','Y'].join(','),...rows].join('\n'):'';
  }
  async function copyFrameText(text){
   const write=ctx.io?.clipboard?.writeText;
   try{
    if(typeof write!=='function')throw Error(tr('当前环境不支持复制。','Copy is not supported here.'));
    await write(text);
    ctx.status.set(tr('已复制 ','Copied ')+Math.max(0,String(text).trim().split('\n').length-1)+tr(' 行数据到剪贴板。',' data rows to the clipboard.'));
   }catch(error){ctx.status.set(tr('复制失败：','Copy failed: ')+String(error?.message||error));throw error;}
  }
  function frameCurvesRaw(index,viewport={}){
   const kind=ws.frameKinds[index]||'iv',xy=model.parseXyKind(kind);
   if(kind==='raw')return [];
   const refs=frameSources(index);
   const list=viewport.slot&&app.lodEngine?app.decorateFrameRecords(refs,app.lodEngine.show(viewport.slot,app.plansFor(kind,refs),viewport,viewport.render)):
    !refs.length?[]:viewport.full&&app.fullFrameRecords?app.fullFrameRecords(kind,refs):curves(kind,refs).slice();
   return list.concat(app.liveFrameCurves?.(index,viewport)||[]);
  }
  // R-20261202-008 (4200A style): any recorded column as X, any others as Y.
  let axisPicker=null;
  function openAxisPicker(index,anchor){
   axisPicker?.close?.();
   const current=model.parseXyKind(ws.frameKinds[index]);
   const present=new Set();
   for(const ref of sources())for(const col of ctx.data.artifacts.columnMetadata(ref.artifactId)||[])
    if(model.XY_SIGNALS[col.key||col.id]&&Number(col.length))present.add(col.key||col.id);
   const keys=Object.keys(model.XY_SIGNALS).filter(key=>!present.size||present.has(key)||key===current?.x||current?.y.includes(key));
   if(keys.length<2){ctx.status.set(tr('当前范围没有可选的数据列。','No plottable columns in this view.'));return;}
   const legacy={transfer:['gateVoltageV','drainCurrentA'],it:['timeS','drainCurrentA'],vt:['timeS','drainVoltageV'],rt:['timeS','retentionResistanceOhm']}[ws.frameKinds[index]]||['drainVoltageV','drainCurrentA'];
   let x=current?.x||(keys.includes(legacy[0])?legacy[0]:keys[0]);
   const ys=new Set(current?.y||(keys.includes(legacy[1])?[legacy[1]]:[]));
   const pop=popoverWithBody(null,{variant:'picker',title:tr('图窗 ','Plot ')+(index+1)+' · X / Y',className:'dkts-axis-picker',
    role:'dialog',ariaLabel:tr('选择 X / Y 数据','Choose X / Y data'),anchor,placement:'bottom-end',offset:4,dismissOnOutside:true,
    onClose:()=>{if(axisPicker===pop)axisPicker=null;}},{display:'grid',gap:'10px',padding:'10px'},{stack:'foreground-picker'});
   axisPicker=pop;
   const grid=units.layout.create(pop.body,{variant:'identity',className:'dkts-axis-grid'});
   const column=(title,multiple)=>{
    const box=units.layout.create(grid,{variant:'identity',className:'dkts-axis-column'});
    units.note.create(box,{variant:'meta',className:'dkts-axis-title',text:title});
    return keys.map(key=>{
     const button=app.actionPresentation(units.action.create(box,{id:'axis-'+(multiple?'y-':'x-')+index+'-'+key,label:xyTitle(key),variant:'quiet',direct:true,onInvoke:()=>{
      if(!multiple){x=key;ys.delete(key);}
      else if(ys.has(key))ys.delete(key);
      else if(key!==x&&ys.size<8)ys.add(key);
      sync();
     }}),'choice-start').element;
     return [key,button];
    });
   };
   const xs=column('X',false),yList=column(tr('Y（可多选）','Y (multiple)'),true);
   const actions=units.layout.create(pop.body,{variant:'identity',className:'dkts-axis-actions'});
   const apply=units.action.create(actions,{id:'axis-apply-'+index,label:t('应用'),variant:'primary',direct:true,onInvoke:()=>{
    if(!ys.size)return;
    pop.close();saveGraphSetting(index,'kind','xy|'+x+'|'+[...ys].join(','));
   }}).element;
   function sync(){
    for(const [key,button] of xs)button?.setAttribute?.('aria-pressed',String(key===x));
    for(const [key,button] of yList){button?.setAttribute?.('aria-pressed',String(ys.has(key)));if(button)button.disabled=key===x;}
    if(apply)apply.disabled=!ys.size;
   }
   sync();pop.reposition?.();
  }
  function frameImage(index){
   const host=ws.framePlotHosts[index];
   // Draw now: a window that has just changed data may not have been redrawn yet.
   ws.plots[index]?.render?.('dkts-export');
   const image=ws.frameKinds[index]==='raw'?null:ctx.ui.parts.plotImage(host);
   if(!image)throw Error(tr('图窗里没有数据图','This window has no plot'));
   return image;
  }
  function exportFrameImage(index,format,stem){
   const node=frameImage(index);
   if(format==='svg')return ctx.io.svg.save(node,stem+'.svg');
   return ctx.io.svg.savePng(node,stem+'.png',{scale:3,background:ctx.ui.parts.pageColor()});
  }
  function frameDataMenu(index){
   const runs=historyRuns().flatMap(group=>group.runs),selected=selectedIds(index);
   const same=ids=>ids.length===selected.length&&ids.every(id=>selected.includes(id));
   const item=(id,label,ids)=>({id,label:(same(ids)?'✓ ':'')+label,onInvoke:()=>app.showRecords(index,ids)});
   // The DKDS Action Menu owns source choices and export instead of
   // squeezing two full-width fields into the mobile PlotView titlebar.
   return [
    {id:'source-all',label:(followsRun(index)?'✓ ':'')+tr('当前轮结果','Current run'),
     onInvoke:()=>saveGraphSetting(index,'source',index?LATEST:'')},
    ...(index?[{id:'source-none',label:tr('清空图窗','Clear plot'),onInvoke:()=>saveGraphSetting(index,'source','')}]:[]),
    ...runs.slice(0,30).flatMap((run,r)=>{
     const ids=run.entries.map(entry=>entry.ref.artifactId);
     return [...(ids.length>1?[item('source-run-'+r,run.name+(run.cycles>1?' · '+run.cycles+tr(' 个循环',' cycles'):''),ids)]:[]),
      ...run.entries.map((entry,i)=>item('source-'+r+'-'+i,(ids.length>1?'　':'')+[ids.length>1&&run.cycles>1?tr('循环 ','Cycle ')+entry.run.routineCycle:run.name,entry.run.eventLabel,entry.meta?.metadata?.pulseResource].filter(Boolean).join(' · '),[entry.ref.artifactId]))];
    }),
    ...(isTargetPlot(ws.frameKinds[index])?[{id:'export-target',label:tr('导出完整 Target 计算 CSV','Export full computed Target CSV'),onInvoke:()=>exportTargetCsv(index).catch(error=>ctx.status.set(String(error.message||error)))}]:[]),
    {id:'export-original',label:t('导出完整原始 CSV'),
     onInvoke:()=>exportOriginalCsv(index).catch(error=>
      ctx.status.set('导出失败：'+String(error.message||error)))}
   ];
  }
  async function exportTargetCsv(index){
   const ref=scopedSource(index);if(!ref)throw Error(tr('请先选择一个具体数据源','Select one data source first'));
   const target=model.dcTargetColumns(active()),id=ref.artifactId,rev=ctx.data.artifacts.artifactRevision(id),table=ctx.data.artifacts.get(id);
   if(!Number.isInteger(rev)||table?.kind!=='data.table'||!Number.isSafeInteger(table.rowCount)||table.rowCount>250000)throw Error('Target 导出需要可验证的完整 DataTable（最多 250000 行）');
   const rows=ctx.data.model.rows(table);if(!Array.isArray(rows)||rows.length!==table.rowCount)throw Error('原始数据行数不匹配');
   if(target.needsVector){const state=acquisition(artifactMetadata(id))?.runState;if(state&&state!=='completed')throw Error(tr('向量计算需要完整采集记录','Vector Target requires a completed acquisition'));}
   const output=model.targetExportRows(target,rows);if(!output.length)throw Error('P 筛选后没有可导出记录');if(ctx.data.artifacts.artifactRevision(id)!==rev)throw Error('数据源发生变化，请重试');
   const columns=Object.keys(output[0]).map(key=>({key,values:output.map(row=>row[key])}));
   const csv=ctx.io.csv.table({columns,rowCount:output.length});
   const name=ctx.io.names.safe(ref.name,'Measurement').slice(0,96);
   await ctx.io.saveCsv(csv,'DKTS_Target_'+name+'.csv');
   ctx.status.set(tr('已导出独立计算结果，原始数据未修改','Computed Target exported; raw data unchanged'));
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','plotsPanel',Object.freeze({attach,plotProgress}),{replace:true});
})();

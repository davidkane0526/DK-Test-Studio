(()=>{
 'use strict';
 // Plot windows: curves, axes, zoom and image export.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,xyName,xyTitle,isTargetPlot,state,active,artifactMetadata,acquisition,sources,selectedIds,
   followsRun,runInScope,historyRuns,frameSources,curves,saveGraphSetting,exportOriginalCsv}=late;
  const {model,units,targetPlotKeys,measurementRuntime,LATEST}=app;
  Object.assign(app,{scopedSource,targetPlotKey,createFramePlot,frameCsv,copyFrameText,openAxisPicker,
   exportFrameImage,frameDataMenu});
  function scopedSource(index){
   const rows=frameSources(index);
   return rows.length===1?rows[0]:null;
  }
  function targetPlotKey(page,kind){try{return JSON.stringify(model.targetForAxis(model.dcTargetColumns(page),kind));}catch{return 'null';}}
  // R-20261201-015: axis titles carry one SI prefix ("电流 (fA)") so ticks are
  // plain numbers; the view gets 5 % margin around the data; two-finger pinch
  // zooms (Core only offers box/wheel zoom). Display only — data untouched.
  const SI_PREFIXES=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p'],[1e-15,'f'],[1e-18,'a']];
  function siScale(values){
   const max=Math.max(0,...values.filter(Number.isFinite).map(Math.abs));
   if(!max)return [1,''];
   return SI_PREFIXES.find(([k])=>max>=k*0.9995)||SI_PREFIXES.at(-1);
  }
  function prefixedTitle(title,prefix){
   return String(title).replace(/\((A|V|s|Ω)\)$/,(all,unit)=>'('+prefix+unit+')');
  }
  function scaledTickFormat(state,axis){
   return (value,index,nodes)=>{const v=Number(value);if(!Number.isFinite(v))return String(value);
    // Dense axes label every other tick, anchored at zero.
    if(Array.isArray(nodes)&&nodes.length>7&&Number.isInteger(index)){const zero=nodes.findIndex(node=>Number(node?.__data__)===0),anchor=zero>=0?zero:0;if(Math.abs(index-anchor)%2===1)return '';}
    if(v===0)return '0';
    return String(Number((v/state[axis]).toPrecision(4)));};
  }
  function paddedDomain(values,share=0.05){
   const v=values.filter(Number.isFinite);if(!v.length)return null;
   let lo=Math.min(...v),hi=Math.max(...v);const span=hi-lo||Math.abs(hi)||1;
   return [lo-span*share,hi+span*share];
  }
  function attachPinchZoom(host,instance){
   if(!host?.addEventListener||!instance?.zoomBy)return;
   host.style.touchAction='pan-x pan-y';
   let last=0;
   const distance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
   host.addEventListener('touchstart',event=>{if(event.touches.length===2){last=distance(event.touches);event.preventDefault();}},{passive:false});
   host.addEventListener('touchmove',event=>{
    if(event.touches.length!==2||!last)return;
    event.preventDefault();
    const now=distance(event.touches);if(!now)return;
    const factor=last/now;
    if(Math.abs(factor-1)>0.02){instance.zoomBy(factor,{reason:'dkts-pinch'});last=now;}
   },{passive:false});
   host.addEventListener('touchend',event=>{if(event.touches.length<2)last=0;});
  }
  function createFramePlot(index){
   const host=ws.framePlotHosts[index];if(!host)return null;
   ws.plots[index]?.dispose?.();
   const kind=ws.frameKinds[index]||'iv';
   let target=null;if(isTargetPlot(kind)){try{target=model.targetForAxis(model.dcTargetColumns(active()),kind);}catch{}}
   const xy=model.parseXyKind(kind);
   const title=xy?xyTitle(xy.x):isTargetPlot(kind)?(target?target.x.signal+(target.x.unit?' ('+target.x.unit+')':''):'X'):['it','vt','rt'].includes(kind)?tr('时间 (s)','Time (s)'):kind==='transfer'?tr('栅极电压 (V)','Gate voltage (V)'):tr('漏极电压 (V)','Drain voltage (V)');
   // Core keeps no view state of its own: getView/setView make zoom, pinch
   // and the toolbar +/−/home work; the default view is the padded data range.
   const scale={x:1,y:1};let instance=null,padded={},userView=null;
   const baseTitles={};
   const curvesWithAxes=()=>{
    const list=frameCurves(index)||[];
    const xs=list.flatMap(curve=>(curve.points||[]).map(p=>p.x)),ys=list.flatMap(curve=>(curve.points||[]).map(p=>p.y));
    const [sx,px]=siScale(xs),[sy,py]=xyUnits.length>1?[1,'']:siScale(ys);scale.x=sx;scale.y=sy;
    if(instance?.spec){instance.spec.xTitle=prefixedTitle(baseTitles.x,px);instance.spec.yTitle=prefixedTitle(baseTitles.y,py);}
    // Same gap in pixels on both axes: a wide, low plot needs a larger Y share.
    const ratio=host.clientWidth&&host.clientHeight?(host.clientWidth-80)/Math.max(40,host.clientHeight-80):1;
    const xd=paddedDomain(xs),yd=paddedDomain(ys,0.05*Math.min(3,Math.max(1.4,ratio)));padded=xd&&yd?{xDomain:xd,yDomain:yd}:{};
    return list;
   };
   const xyUnits=xy?[...new Set(xy.y.map(key=>model.XY_SIGNALS[key][1]))]:[];
   const yTitleText=xy?xy.y.map(xyName).join(', ')+(xyUnits.length===1?' ('+xyUnits[0]+')':''):isTargetPlot(kind)?(target?target.y.signal+(target.y.unit?' ('+target.y.unit+')':''):'Y'):kind==='vt'?tr('电压 (V)','Voltage (V)'):kind==='rt'?tr('电阻 (Ω)','Resistance (Ω)'):tr('电流 (A)','Current (A)');
   baseTitles.x=title;baseTitles.y=yTitleText;
   instance=units.scientificPlot.create(host,{variant:'curve',minHeight:120,margin:{left:62,bottom:46},
    legend:{placement:'top',maxRows:1},
    source:'dkts-native-frame-'+(index+1),xTickFormat:scaledTickFormat(scale,'x'),yTickFormat:scaledTickFormat(scale,'y'),
    xTitle:title,yTitle:yTitleText,
    emptyText:()=>index===0&&measurementRuntime.status().activeProjectRun&&measurementRuntime.status().run.running?tr('等待本轮数据','Waiting for this run'):tr('暂无可显示的数据','No data to display'),
    getCurves:curvesWithAxes,getMarkers:()=>frameMarkers(index),
    getView:()=>({...padded,...Object.fromEntries(Object.entries(userView||{}).filter(([,value])=>Array.isArray(value)))}),
    setView:next=>{const merged={...(userView||{}),...(next||{})};userView=Object.values(merged).some(Array.isArray)?merged:null;
     (instance?.requestRender||instance?.render)?.call(instance,'dkts-view');}
    });
   attachPinchZoom(host,instance);
   ws.plots[index]=instance;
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
    if(name==='pVoltageV')return ['P = '+value+' V'];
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
  function frameCurves(index){return withSeriesColors(frameCurvesRaw(index));}
  // Point-and-line plots: Core curves draw lines only, so data points are
  // locked, series-coloured markers while a frame holds at most 600 points.
  // Frame 「复制数据」/「导出 CSV」 (Core plot view): the curves are DKTS data, so
  // supply them as long-format rows (series, X, Y) of the points in the frame,
  // and report the copy outcome in the status bar.
  function frameCsv(index){
   const cell=value=>{const text=String(value??'');return /[",\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;};
   const rows=frameCurvesRaw(index).flatMap(curve=>(curve.points||[]).filter(point=>Number.isFinite(point?.x)&&Number.isFinite(point?.y))
    .map(point=>[curve.label,point.x,point.y].map(cell).join(',')));
   return rows.length?[[tr('曲线','Series'),'X','Y'].join(','),...rows].join('\n'):'';
  }
  async function copyFrameText(text){
   const write=ctx.io?.clipboard?.writeText||window.DKDSIO?.clipboard?.writeText;
   try{
    if(typeof write!=='function')throw Error(tr('当前环境不支持复制。','Copy is not supported here.'));
    await write(text);
    ctx.status.set(tr('已复制 ','Copied ')+Math.max(0,String(text).trim().split('\n').length-1)+tr(' 行数据到剪贴板。',' data rows to the clipboard.'));
   }catch(error){ctx.status.set(tr('复制失败：','Copy failed: ')+String(error?.message||error));throw error;}
  }
  function frameMarkers(index){
   const list=frameCurves(index),total=list.reduce((n,curve)=>n+(curve.points?.length||0),0);
   if(!total||total>600)return [];
   return list.flatMap(curve=>(curve.points||[]).filter(point=>Number.isFinite(point?.x)&&Number.isFinite(point?.y))
    .map((point,i)=>({id:curve.id+'#'+i,curveId:curve.id,x:point.x,y:point.y,color:curve.color,locked:true,shape:'circle'})));
  }
  function frameCurvesRaw(index){
   const kind=ws.frameKinds[index]||'iv',xy=model.parseXyKind(kind);
   if(kind==='raw')return [];
   const refs=frameSources(index);
   const list=refs.length?curves(kind,refs).slice():[];
   if(!followsRun(index))return list;
   const {run,activeProjectRun}=measurementRuntime.status(),s=state();
   let target=null;if(isTargetPlot(kind)){try{target=model.targetForAxis(model.dcTargetColumns(active()),kind);}catch{return list;}}
   const scopeMatches=runInScope(s);
   if(activeProjectRun&&run.running&&scopeMatches&&ws.foregroundRun?.id===measurementRuntime.status().runId&&run.liveRows?.length&&!target?.needsVector){
    const groups=new Map(),signals=xy?xy.y.map(key=>({signal:xyName(key),key})):model.timePlotSignals(run.timeSignals,kind)||[null];
    for(const r of run.liveRows){
     if(r.source==='4200A-KXCI-PMU'&&kind==='transfer')continue;
     const loop=r.routineCycle||run.currentStage?.routineCycle;
     const segment=[loop,r.cycle,r.pPoint||1,r.pRepeat||1,r.xRepeat||1,...(r.pulseResource?[r.xSegment||1]:[])].join(':');
     for(const signal of signals){
      const key=[signal?.signal,r.pulseResource,segment].filter(Boolean).join(' · ');
      const x=xy?r[xy.x]:['it','vt','rt'].includes(kind)?r.timeS:kind==='transfer'?r.gateVoltageV:r.pulseVoltageV??r.drainVoltageV;
      const y=kind==='rt'?r.retentionResistanceOhm:signal?r[signal.key]:kind==='vt'?(r.pulseVoltageV??r.drainVoltageV):(r.pulseCurrentA??r.drainCurrentA);
      const point=isTargetPlot(kind)?model.evaluateTargetPoint(target,r):{x,y};
      if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))continue;
      if(!groups.has(key))groups.set(key,{points:[],seriesSignal:signal?.signal,seriesResource:r.pulseResource,seriesCycle:loop,seriesGroup:[r.pPoint?'pPoint='+r.pPoint:'',Number.isFinite(r.pVoltageV)?'pVoltageV='+r.pVoltageV:'',r.cycle?'cycle='+r.cycle:''].filter(Boolean).join(' / ')});
      groups.get(key).points.push(point);
     }
    }
    for(const [key,series] of groups)list.push({id:'dkts-live-'+run.runId+'-'+key,label:key,...series});
   }
   return list;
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
   const pop=units.popover.create(null,{variant:'picker',title:tr('图窗 ','Plot ')+(index+1)+' · X / Y',className:'dkts-axis-picker',
    role:'dialog',ariaLabel:tr('选择 X / Y 数据','Choose X / Y data'),anchor,placement:'bottom-end',offset:4,dismissOnOutside:true,
    onClose:()=>{if(axisPicker===pop)axisPicker=null;}});
   axisPicker=pop;
   const grid=units.layout.create(pop.body,{variant:'identity',className:'dkts-axis-grid'});
   const column=(title,multiple)=>{
    const box=units.layout.create(grid,{variant:'identity',className:'dkts-axis-column'});
    units.note.create(box,{variant:'meta',className:'dkts-axis-title',text:title});
    return keys.map(key=>{
     const button=units.action.create(box,{id:'axis-'+(multiple?'y-':'x-')+index+'-'+key,label:xyTitle(key),variant:'quiet',direct:true,onInvoke:()=>{
      if(!multiple){x=key;ys.delete(key);}
      else if(ys.has(key))ys.delete(key);
      else if(key!==x&&ys.size<8)ys.add(key);
      sync();
     }}).element;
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
  // Core's image export expects a chart-runtime plot. These windows are SVG
  // scientific plots with an HTML legend, so draw both into one SVG copy.
  function frameImage(index){
   const host=ws.framePlotHosts[index];
   // Draw now: a window that has just changed data may not have been redrawn yet.
   ws.plots[index]?.render?.('dkts-export');
   const svg=[...(host?.querySelectorAll?.('svg')||[])].sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];
   if(!svg||ws.frameKinds[index]==='raw'||!svg.clientWidth||svg.childElementCount<2)throw Error(tr('图窗里没有数据图','This window has no plot'));
   const width=svg.clientWidth,height=svg.clientHeight,top=30,space='http://www.w3.org/2000/svg';
   const copy=svg.cloneNode(true),from=[svg,...svg.querySelectorAll('*')],to=[copy,...copy.querySelectorAll('*')];
   const keep=['fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-dasharray','opacity','font-family','font-size','font-weight','text-anchor','dominant-baseline','display','visibility'];
   from.forEach((node,i)=>{const style=getComputedStyle(node);to[i].setAttribute('style',keep.map(key=>key+':'+style.getPropertyValue(key)).join(';'));});
   const root=document.createElementNS(space,'svg');
   const put=(name,values,text='')=>{const node=document.createElementNS(space,name);for(const [key,value] of Object.entries(values))node.setAttribute(key,value);node.textContent=text;root.appendChild(node);};
   for(const [key,value] of Object.entries({xmlns:space,width,height:height+top,viewBox:'0 0 '+width+' '+(height+top)}))root.setAttribute(key,value);
   const entries=[...host.querySelectorAll('.dkds-plot-legend-item')].map(item=>{
    const swatch=item.querySelector('.dkds-plot-legend-swatch');
    const label=item.textContent.trim();
    return {label,color:swatch?getComputedStyle(swatch).backgroundColor:'black',size:34+[...label].reduce((sum,char)=>sum+(char.charCodeAt(0)>255?12:7),0)};
   });
   let x=Math.max(8,(width-entries.reduce((sum,entry)=>sum+entry.size,0))/2);
   for(const entry of entries){
    put('line',{x1:x,x2:x+16,y1:15,y2:15,stroke:entry.color,'stroke-width':2.5});
    put('text',{x:x+21,y:19,'font-size':12,'font-family':'sans-serif',fill:getComputedStyle(host).color},entry.label);
    x+=entry.size;
   }
   for(const [key,value] of Object.entries({x:0,y:top,width,height}))copy.setAttribute(key,value);
   root.appendChild(copy);
   return root;
  }
  function exportFrameImage(index,format,stem){
   const node=frameImage(index);
   if(format==='svg')return ctx.io.svg.save(node,stem+'.svg');
   const paper=getComputedStyle(document.body).backgroundColor;
   return ctx.io.svg.savePng(node,stem+'.png',{scale:3,background:/^rgba(0, 0, 0, 0)$/.test(paper)?'white':paper});
  }
  function frameDataMenu(index){
   const runs=historyRuns().flatMap(group=>group.runs),selected=selectedIds(index);
   const same=ids=>ids.length===selected.length&&ids.every(id=>selected.includes(id));
   const item=(id,label,ids)=>({id,label:(same(ids)?'✓ ':'')+label,onInvoke:()=>saveGraphSetting(index,'source',ids.join('\n'))});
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
 window.DKDSPluginModules.define('com.dkts.keithley-4200','plotsPanel',Object.freeze({attach}),{replace:true});
})();

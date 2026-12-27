(()=>{
 'use strict';
 // Private 4200 plot adapter. The measurement runtime owns the only raw row
 // store. Keep a bounded read cursor and lightweight extrema for old blocks;
 // reading a project's data never copies its run or its protocol evidence.
 const OWNER='com.dkts.keithley-4200',BLOCK=256,READ=512,MAX_BLOCKS=1024,
  HOT_POINTS=4096,DETAIL_POINTS=8192,SLICE_ROWS=1024,SLICE_MS=4;
 const finite=Number.isFinite;
 const clock=()=>globalThis.performance?.now?.()??Date.now();
 const emptyBounds=()=>({xMin:Infinity,xMax:-Infinity,yMin:Infinity,yMax:-Infinity,absMin:Infinity,absMax:0});
 function include(b,p){
  b.xMin=Math.min(b.xMin,p.x);b.xMax=Math.max(b.xMax,p.x);b.yMin=Math.min(b.yMin,p.y);b.yMax=Math.max(b.yMax,p.y);
  const a=Math.abs(p.y);if(a>0)b.absMin=Math.min(b.absMin,a);b.absMax=Math.max(b.absMax,a);
 }
 function union(a,b){
  a.xMin=Math.min(a.xMin,b.xMin);a.xMax=Math.max(a.xMax,b.xMax);a.yMin=Math.min(a.yMin,b.yMin);a.yMax=Math.max(a.yMax,b.yMax);
  a.absMin=Math.min(a.absMin,b.absMin);a.absMax=Math.max(a.absMax,b.absMax);
 }
 function createSegment(p){return {first:p,last:p,xMin:p,xMax:p,yMin:p,yMax:p,absMin:p.y===0?null:p,absMax:p};}
 function extend(seg,p){
  seg.last=p;
  if(p.x<seg.xMin.x)seg.xMin=p;if(p.x>seg.xMax.x)seg.xMax=p;
  if(p.y<seg.yMin.y)seg.yMin=p;if(p.y>seg.yMax.y)seg.yMax=p;
  if(p.y!==0&&(!seg.absMin||Math.abs(p.y)<Math.abs(seg.absMin.y)))seg.absMin=p;
  if(Math.abs(p.y)>Math.abs(seg.absMax.y))seg.absMax=p;
 }
 const anchors=['first','last','xMin','xMax','yMin','yMax','absMin','absMax'];
 function representatives(seg){
  return seg.ordered||[...new Map(anchors.map(k=>seg[k]).filter(Boolean).map(p=>[p.rowIndex,p])).values()].sort((a,b)=>a.rowIndex-b.rowIndex);
 }
 function seal(seg){seg.ordered=representatives(seg);return seg;}
 function addGroup(map,meta,value,keep=false){
  let group=map.get(meta.id);
  if(!group){group={meta,bounds:emptyBounds(),headGap:false,tailGap:false,segments:[],count:0,...(keep?{points:[]}:{})};map.set(meta.id,group);}
  if(!value){
   if(!group.count)group.headGap=true;
   group.tailGap=true;return;
  }
  include(group.bounds,value);
  const split=group.tailGap;
  if(split||!group.count)group.segments.push(createSegment(value));
  else extend(group.segments.at(-1),value);
  group.points?.push(split&&group.count?{...value,breakBefore:true}:value);
  group.count++;group.tailGap=false;
 }
 function mergeGroup(a,b){
  const both={meta:a.meta,bounds:{...a.bounds},headGap:a.count?a.headGap:a.headGap||b.headGap,
   tailGap:b.count?b.tailGap:a.tailGap||b.headGap||b.tailGap,segments:a.segments.slice(),count:a.count+b.count};
  union(both.bounds,b.bounds);
  if(a.count&&b.count&&!a.tailGap&&!b.headGap){
   const {...last}=both.segments.at(-1);delete last.ordered;
   for(const p of representatives(b.segments[0]))extend(last,p);
   both.segments[both.segments.length-1]=seal(last);
   both.segments.push(...b.segments.slice(1));
  }else both.segments.push(...b.segments);
  return both;
 }
 function mergeExactGroups(a,b){
  if(!a||!b)return a||b;
  const row=mergeGroup(a,b),points=a.points.concat(b.points);
  if(a.count&&b.count&&(a.tailGap||b.headGap))points[a.points.length]={...points[a.points.length],breakBefore:true};
  return {...row,points};
 }
 // A magnified interval can already have its exact detail cached when incoming
 // data compacts its parent blocks. Transfer both complete caches to the new
 // identity; otherwise evict the retired caches/jobs and let the viewport ask
 // again. The point budget must describe *reachable* detail, not retired keys.
 function rebaseDetail(st,a,b,merged){
  const left=st.details.get(a),right=st.details.get(b);
  st.detailSkipped.delete(a);st.detailSkipped.delete(b);
  if(st.detailJob?.b===a||st.detailJob?.b===b)st.detailJob=null;
  if(left)st.details.delete(a);
  if(right)st.details.delete(b);
  if(left&&right){
   const by=new Map();
   for(const key of new Set([...left.by.keys(),...right.by.keys()]))by.set(key,mergeExactGroups(left.by.get(key),right.by.get(key)));
   st.details.set(merged,{by,count:left.count+right.count});
  }else st.detailPoints-=(left?.count||0)+(right?.count||0);
 }
 function mergeBlocks(a,b){
  const by=new Map();
  for(const key of new Set([...a.by.keys(),...b.by.keys()])){
   const first=a.by.get(key),last=b.by.get(key);
   by.set(key,first&&last?mergeGroup(first,last):first||last);
  }
  return {from:a.from,to:b.to,previewId:a.previewId,by,count:a.count+b.count};
 }
 const partition=(cursor=0)=>({cursor,tail:null,blocks:[],hot:new Map(),hotPoints:0});
 function commitTail(stream,st){
  const tail=stream.tail;if(!tail)return;
  const exact=tail.by,by=new Map();
  for(const [key,value] of exact){const {points,...summary}=value;for(const seg of summary.segments)seal(seg);by.set(key,summary);}
  const block={...tail,by};stream.blocks.push(block);
  if(tail.count<=HOT_POINTS){
   stream.hot.set(block,exact);stream.hotPoints+=tail.count;
   while(stream.hotPoints>HOT_POINTS){
    const first=stream.hot.keys().next().value;
    stream.hotPoints-=first.count;stream.hot.delete(first);
   }
  }
  stream.tail=null;
  if(stream.blocks.length>MAX_BLOCKS){
   // Compact the older half pairwise, keeping recent spatial resolution.
   // Raw evidence is never copied here. Transfer bounded projected detail only
   // for complete cached pairs; uncached zoom ranges can be read again.
   const compact=[];
   for(let i=0;i<MAX_BLOCKS/2;i+=2){
    const a=stream.blocks[i],b=stream.blocks[i+1];
    for(const x of [a,b])if(stream.hot.delete(x))stream.hotPoints-=x.count;
    const merged=mergeBlocks(a,b);rebaseDetail(st,a,b,merged);compact.push(merged);
   }
   stream.blocks=compact.concat(stream.blocks.slice(MAX_BLOCKS/2));
  }
 }
 function makeProjector({model,tr,xyName,isTargetPlot,active},kind,snapshot,scope){
  const xy=model.parseXyKind(kind);let target=null;
  if(isTargetPlot(kind)){try{target=model.targetForAxis(model.dcTargetColumns(active()),kind);}catch{return null;}}
  if(target?.needsVector)return null;
  const ownSignals=xy?.y.map(key=>({key,signal:xyName(key)})),timeKind=kind==='it'||kind==='vt',
   timeAxis=timeKind||kind==='rt'||xy?.x==='timeS',timeSignals=new Map(),labels=new Map();
  const fields=new Set(['cycle','pPoint','pVoltageV','pRepeat','xRepeat','xSegment','pulseChannelSequence']);
  if(target){
   for(const column of Object.values(target.inputs||{}))fields.add(column.key);
   if(target.pFilter)fields.add(target.pFilter.key);
  }else if(xy){
   fields.add(xy.x);xy.y.forEach(key=>fields.add(key));
  }else{
   const from=timeAxis?['timeS']:kind==='transfer'?['plannedGateVoltageV','gateVoltageV']:
    ['plannedXVoltageV','pulseVoltageV','plannedDrainVoltageV','drainVoltageV'];
   for(const key of from)fields.add(key);
   const to=kind==='rt'?['retentionMeanResistanceOhm','retentionResistanceOhm']:kind==='vt'?['retentionMeanV','pulseVoltageV','drainVoltageV']:
    ['retentionMeanA','pulseCurrentA','drainCurrentA'];
   for(const key of to)fields.add(key);
   if(timeKind)for(const role of ['drain','gate','source','body'])fields.add(role+(kind==='it'?'CurrentA':'VoltageV'));
  }
  function project(row,page,add){
   const pageId=row.pageId||snapshot.pageId,routineId=row.routineId||snapshot.routineId;
   if(scope.page?pageId!==scope.page:scope.routine?routineId!==scope.routine:!scope.routines.has(routineId))return;
   if(row.pulse&&kind==='transfer')return;
   let signals=ownSignals||[null];
   if(!ownSignals&&timeKind){
    const stage=row.stageIndex||0;
    if(!timeSignals.has(stage))timeSignals.set(stage,model.timePlotSignals(page.stageSignals?.[stage]||page.defaultSignals,kind)||[null]);
    signals=timeSignals.get(stage);
   }
   const loop=row.routineCycle,segment=[pageId||'',row.stageIndex||0,loop||0,timeAxis?1:row.cycle||1,row.pPoint||1,row.pRepeat||1,row.xRepeat||1,row.resource?row.xSegment||1:1].join(':');
   const p=target?model.evaluateTargetPoint(target,row):null;
   const x=target?p?.x:xy?row[xy.x]:timeAxis?row.timeS:kind==='transfer'?row.plannedGateVoltageV??row.gateVoltageV:
    row.resource?row.plannedXVoltageV??row.pulseVoltageV:row.plannedDrainVoltageV??row.drainVoltageV;
   for(const signal of signals){
    const y=target?p?.y:signal?row[signal.key]:kind==='rt'?row.retentionMeanResistanceOhm??row.retentionResistanceOhm:
     kind==='vt'?row.retentionMeanV??row.pulseVoltageV??row.drainVoltageV:row.retentionMeanA??row.pulseCurrentA??row.drainCurrentA;
    const id='dkts-live-'+snapshot.runId+'-'+[signal?.key||'',row.resource||'',segment].join('|');
    let meta=labels.get(id);
    if(!meta){
     meta={id,seriesSignal:signal?.signal,seriesResource:row.resource,seriesCycle:loop,
      seriesRun:row.stageIndex&&!scope.page?scope.pageNames.get(pageId)||tr('阶段 ','Stage ')+row.stageIndex:undefined,
      label:signal?.signal||row.resource||tr('实时','Live'),
      seriesGroup:[row.pPoint?'pPoint='+row.pPoint:'',finite(row.pVoltageV)?'pVoltageV='+row.pVoltageV:'',row.cycle?'cycle='+row.cycle:''].filter(Boolean).join(' / ')};
     labels.set(id,meta);
    }
    add(meta,finite(x)&&finite(y)?{x,y,rowIndex:row.rowIndex,...(row.preview?{provisional:true}:{})}:null);
   }
  }
  return {fields:[...fields],project,...(target?{key:JSON.stringify(target)}:{key:kind})};
 }
 function attach({app,late,ws}){
  const {model,measurementRuntime}=app,states=new Map();
  function selection(index){
   const runId=ws.foregroundRun?.id;
   if(!runId||!late.followsRun(index))return null;
   const snapshot=measurementRuntime.livePlotState?.(runId);if(!snapshot)return null;
   const kind=ws.frameKinds[index]||'iv';if(kind==='raw')return null;
   const s=late.state(),mode=ws.plotScope,id=mode==='page'?s.activeId:mode==='routine'?s.activeRoutineId:s.activeDeviceId;
   const scope=mode==='page'?{page:id}:mode==='routine'?{routine:id}:{routines:new Set(s.routines.filter(r=>r.deviceId===id).map(r=>r.id))};
   scope.pageNames=new Map(s.pages.map(page=>[page.id,page.name]));
   const projection=makeProjector({model,tr:late.tr,xyName:late.xyName,isTargetPlot:late.isTargetPlot,active:late.active},kind,snapshot,scope);
   return projection?{snapshot,projection,key:JSON.stringify([runId,snapshot.jobId,kind,mode,id,projection.key])}:null;
  }
  function read(sel,from,to,previewId){
   return measurementRuntime.readLivePlotRows(sel.snapshot.runId,{jobId:sel.snapshot.jobId,start:from,
    limit:Math.min(READ,to-from),previewId,fields:sel.projection.fields});
  }
  function addRows(sel,st,stream,end,previewId,budget){
   while(stream.cursor<end&&budget.rows>0&&clock()<budget.until){
    const page=read(sel,stream.cursor,Math.min(end,stream.cursor+budget.rows),previewId);
    if(!page||page.start!==stream.cursor||page.nextCursor<=stream.cursor)break;
    for(const row of page.rows){
     const tail=stream.tail??={from:stream.cursor,to:stream.cursor,previewId,by:new Map(),count:0};
     sel.projection.project(row,page,(meta,p)=>{addGroup(tail.by,meta,p,true);if(p)tail.count++;});
     tail.to=++stream.cursor;budget.rows--;
     if(tail.to-tail.from>=BLOCK)commitTail(stream,st);
    }
   }
  }
  function combine(destination,map,exact){
   for(const [id,src] of map){
    let row=destination.get(id);
    if(!row){row={...src.meta,bounds:emptyBounds(),points:[],gap:false};destination.set(id,row);}
    if(src.count){
     union(row.bounds,src.bounds);
     const append=(p,split)=>row.points.push((split||row.gap)&&row.points.length?{...p,breakBefore:true}:p);
     row.gap=row.gap||src.headGap;
     if(exact&&src.points){
      for(const p of src.points){append(p,p.breakBefore);row.gap=false;}
     }else for(const [i,seg] of src.segments.entries()){
      for(const [j,p] of representatives(seg).entries()){append(p,i>0&&j===0);row.gap=false;}
     }
    }
    row.gap=row.gap||src.tailGap;
   }
  }
  function full(sel){
   const out=new Map(),p=sel.snapshot.preview;
   for(const [from,to,id] of [[0,sel.snapshot.committed,null],...(p?[[p.start,p.end,p.id]]:[])]){
    let cursor=from;
    while(cursor<to){
     const pg=read(sel,cursor,to,id);if(!pg||pg.start!==cursor||pg.nextCursor<=cursor)throw Error(late.tr('运行数据已变化，请重试导出。','Live run changed; retry the export.'));
     const by=new Map();
     for(const row of pg.rows)sel.projection.project(row,pg,(meta,point)=>addGroup(by,meta,point,true));
     combine(out,by,true);cursor=pg.nextCursor;
    }
   }
   return [...out.values()].filter(r=>r.points.length).map(({gap,...row})=>row);
  }
  function intersects(by,[lo,hi]){
   for(const group of by.values())if(group.bounds.xMin<=hi&&group.bounds.xMax>=lo)return true;
   return false;
  }
  function detailAppend(job,meta,p){
   if(job.overflow)return;
   if(p&&job.count===job.limit){job.overflow=true;return;}
   if(p)job.count++;
   addGroup(job.by,meta,p,true);
  }
  // A formerly compacted block may contain many more rows than the detail
  // budget, even if a close zoom only intersects a few of them. Read the raw
  // cursor in bounded slices and retain the visible points plus the endpoints
  // of continuous off-screen runs. Never manufacture a point at the viewport
  // edge. Missing readings break a run before any compression.
  function detailOutsideFlush(job,out){
   if(out?.last){detailAppend(job,out.meta,out.last);out.last=null;}
  }
  function detailPoint(job,meta,p,domain){
   if(job.overflow)return;
   if(!job.partial){detailAppend(job,meta,p);return;}
   const out=job.outside.get(meta.id),side=!p?0:p.x<domain[0]?-1:p.x>domain[1]?1:0;
   if(out&&side===out.side){out.last=p;return;}
   if(out){detailOutsideFlush(job,out);job.outside.delete(meta.id);}
   detailAppend(job,meta,p);
   if(side&&!job.overflow)job.outside.set(meta.id,{meta,side,last:null});
  }
  function buildDetail(st,sel,series,domain,budget){
   if(!domain)return false;
   for(const stream of series){
    for(const b of stream.blocks){
     if(stream.hot.has(b)||st.details.has(b)||st.detailSkipped.has(b)||!intersects(b.by,domain))continue;
     let job=st.detailJob;
     if(!job){
      const available=DETAIL_POINTS-st.detailPoints;
      if(available<=0)continue;
      if(!budget.rows||clock()>=budget.until)return true;
      job=st.detailJob={b,cursor:b.from,by:new Map(),count:0,limit:available,
       partial:b.count>available,outside:new Map(),overflow:false};
     }else if(job.b!==b)continue;
     while(job.cursor<b.to&&budget.rows>0&&clock()<budget.until&&!job.overflow){
      const pg=read(sel,job.cursor,Math.min(b.to,job.cursor+budget.rows),b.previewId);
      if(!pg||pg.start!==job.cursor||pg.nextCursor<=job.cursor){st.detailJob=null;return false;}
      for(const row of pg.rows){
       sel.projection.project(row,pg,(meta,p)=>detailPoint(job,meta,p,domain));
       if(job.overflow)break;
      }
      budget.rows-=pg.nextCursor-job.cursor;job.cursor=pg.nextCursor;
     }
     if(!job.overflow&&job.cursor<b.to)return true;
     for(const out of job.outside.values())detailOutsideFlush(job,out);
     st.detailJob=null;
     if(job.overflow){st.detailSkipped.add(b);continue;}
     // Exact extrema for the home view and Y range still come from the full
     // original block; a temporarily clipped detail cache cannot narrow them.
     for(const [key,group] of job.by){const original=b.by.get(key);if(original)group.bounds=original.bounds;}
     st.details.set(b,{by:job.by,count:job.count});st.detailPoints+=job.count;
    }
   }
   return false;
  }
  function update(index,viewport={}){
   const sel=selection(index);
   if(!sel){states.delete(index);return [];}
   if(viewport.full)return full(sel);
   const {snapshot}=sel,p=snapshot.preview;
   let st=states.get(index);
   if(st?.key!==sel.key||st.committed.cursor>snapshot.committed){
    st={key:sel.key,committed:partition(),pending:partition(),previewKey:'',details:new Map(),detailSkipped:new Set(),detailPoints:0,domainKey:'',revision:0,result:null};
    states.set(index,st);
   }
   const previewKey=p?p.id+':'+p.start:'';
   const canMergePreview=st.committed.cursor===snapshot.committed;
   if(st.previewKey!==previewKey||!canMergePreview&&st.pending.cursor){
    st.pending=partition(p?.start||0);st.previewKey=previewKey;
    st.details.clear();st.detailSkipped.clear();st.detailJob=null;st.detailPoints=0;st.revision++;
   }
   const rawDomain=viewport.xDomain;
   const domain=Array.isArray(rawDomain)&&rawDomain.slice(0,2).length===2&&rawDomain.slice(0,2).every(finite)&&rawDomain[0]!==rawDomain[1]?
    [Math.min(rawDomain[0],rawDomain[1]),Math.max(rawDomain[0],rawDomain[1])]:null;
   const domainKey=JSON.stringify([domain,Math.round(Number(viewport.width)||0),!!viewport.logY]);
   if(st.domainKey!==domainKey){st.domainKey=domainKey;st.details.clear();st.detailSkipped.clear();st.detailJob=null;st.detailPoints=0;st.revision++;}
   const begin=clock(),budget={rows:SLICE_ROWS,until:begin+SLICE_MS};
   const before=st.committed.cursor+st.pending.cursor,detail=st.details.size;
   addRows(sel,st,st.committed,snapshot.committed,null,budget);
   if(p&&st.committed.cursor===snapshot.committed)addRows(sel,st,st.pending,p.end,p.id,budget);
   const streams=p&&st.committed.cursor===snapshot.committed?[st.committed,st.pending]:[st.committed];
   const moreDetail=buildDetail(st,sel,streams,domain,budget);
   if(st.committed.cursor<snapshot.committed||p&&st.pending.cursor<p.end||moreDetail)
    ws.plots[index]?.requestRender?.('live-plot-catch-up');
   if(st.committed.cursor+st.pending.cursor!==before||st.details.size!==detail)st.revision++;
   if(st.result?.revision===st.revision)return st.result.curves;
   const by=new Map();
   for(const stream of streams){
    for(const b of stream.blocks){
     const exact=stream.hot.get(b)||st.details.get(b)?.by;
     combine(by,exact||b.by,!!exact);
    }
    if(stream.tail)combine(by,stream.tail.by,true);
   }
   const curves=[...by.values()].filter(row=>row.points.length).map(({gap,...row})=>row);
   const reduced=app.plotLod?.reduceCurves?.(curves,{...viewport,xDomain:domain})||curves;
   st.result={revision:st.revision,curves:reduced};return reduced;
  }
  Object.assign(app,{liveFrameCurves:update,clearLivePlotData:()=>states.clear()});
 }
 const api=Object.freeze({attach});
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(typeof window!=='undefined')window.DKDSPluginModules.define(OWNER,'plotLive',api,{replace:true});
})();

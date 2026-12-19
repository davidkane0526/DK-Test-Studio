(()=>{
 'use strict';
 // 4200 acquisition-order projection. A tile index is independent of a view; it contains
 // real extrema, not a permanently decimated trace. The Data Center owns the only raw table.
 const TILE=256,READ=8192,BATCH=32768,CACHE_BYTES=12*1024*1024;
 const bounds=()=>({xMin:Infinity,xMax:-Infinity,yMin:Infinity,yMax:-Infinity,absMin:Infinity,absMax:-Infinity});
 const valid=v=>typeof v==='number'&&Number.isFinite(v);
 function extend(b,x,y){
  if(!valid(x)||!valid(y))return;
  if(x<b.xMin)b.xMin=x;if(x>b.xMax)b.xMax=x;if(y<b.yMin)b.yMin=y;if(y>b.yMax)b.yMax=y;
  const a=Math.abs(y);if(a>0&&a<b.absMin)b.absMin=a;if(a>b.absMax)b.absMax=a;
 }
 function merge(a,b){for(const k of ['xMin','yMin','absMin'])if(b[k]<a[k])a[k]=b[k];for(const k of ['xMax','yMax','absMax'])if(b[k]>a[k])a[k]=b[k];return a;}
 const widthOf=v=>Math.max(1,Math.min(8192,Math.round(Number(v)||1)));
 const ordered=d=>Array.isArray(d)&&d.length===2&&d.every(valid)&&d[0]!==d[1]?[Math.min(...d),Math.max(...d)]:null;
 const number=v=>v==null||v===''?NaN:Number(v);
 // Triples contain x/y and absolute immutable source-row number; NaN is a break, never zero.
 function summary(raw){
  const b=bounds(),p=new Set([0,raw.length-3]);let finite=0,hasGap=false,hasZero=false;
  let yLo=-1,yHi=-1,xLo=-1,xHi=-1,aLo=-1,aHi=-1;
  for(let i=0;i<raw.length;i+=3){
   const x=raw[i],y=raw[i+1],a=Math.abs(y);
   if(!valid(x)||!valid(y)){hasGap=true;continue;}
   if(x<b.xMin)xLo=i;if(x>b.xMax)xHi=i;if(y<b.yMin)yLo=i;if(y>b.yMax)yHi=i;
   if(a===0)hasZero=true;if(a>0&&a<b.absMin)aLo=i;if(a>b.absMax)aHi=i;
   extend(b,x,y);finite++;
  }
  for(const i of [xLo,xHi,yLo,yHi,aLo,aHi])if(i>=0)p.add(i);
  const envelope=[];for(const i of [...p].sort((a,b)=>a-b))if(i>=0)envelope.push(raw[i],raw[i+1],raw[i+2]);
  return {b,finite,hasGap,hasZero,envelope:Float64Array.from(envelope)};
 }
 // Rows are read in full within each block. Never reorder by X: consecutive visits to
 // the same column on *different* legs of a loop must not share an envelope.
 function indexBlock(input,model){
  const {start,count,columns,groupKeys,target,vectorMode}=input,tiles=[];
  const get=(k,i)=>columns[k]?.[i],keys=Object.keys(columns),groups=groupKeys.filter(k=>k!=='sequence');
  let vector=null,rawRows=null;
  if(vectorMode){
   rawRows=Array.from({length:count},(_,i)=>Object.fromEntries(keys.filter(k=>valid(get(k,i))).map(k=>[k,get(k,i)])));
   vector=model.targetVectorRows(target,rawRows);
  }
  for(let block=0;block<count;block+=TILE){
   const by=new Map(),end=Math.min(count,block+TILE);
   for(let i=block;i<end;i++){
    const group=groups.filter(k=>valid(get(k,i))).map(k=>k+'='+get(k,i)).join(' / ');
    let seq=by.get(group);if(!seq)by.set(group,seq=[]);
    let x,y;
    if(target){
     const p=vectorMode?vector[i]:model.evaluateTargetPoint(target,Object.fromEntries(keys.map(k=>[k,get(k,i)])));x=p?.x;y=p?.y;
    }else{x=get('__x',i);y=get('__y',i);}
    // Vector operations reset at missing sequence numbers, just like their full CSV.
    if(vectorMode&&i&&valid(get('sequence',i))&&valid(get('sequence',i-1))&&get('sequence',i)!==get('sequence',i-1)+1)seq.push(NaN,NaN,start+i);
    if(!valid(x)||!valid(y)){if(seq.length&&!valid(seq[seq.length-3]))continue;seq.push(NaN,NaN,start+i);}
    else seq.push(x,y,start+i);
   }
   const series=[];
   for(const [group,items] of by){
    const raw=Float64Array.from(items);
    series.push({group,raw,...summary(raw)});
   }
   tiles.push({start:start+block,count:end-block,series});
  }
  return tiles;
 }
 function domainOf(b,planned){
  if(!valid(b.xMin))return [0,1];const range=ordered(planned);
  const lo=range?Math.min(b.xMin,range[0]):b.xMin,hi=range?Math.max(b.xMax,range[1]):b.xMax;
  const pad=(hi-lo||Math.abs(hi)||1)*.05;return [lo-pad,hi+pad];
 }
 function bucket(x,domain,width){
  if(x<domain[0])return -1;if(x>domain[1])return width;
  return Math.min(width-1,Math.max(0,Math.floor((x-domain[0])/(domain[1]-domain[0])*width)));
 }
 function projector(view){
  const domain=view.xDomain,width=widthOf(view.width),log=view.logY,all=view.all===true,by=new Map();
  function add(group,raw){
   let s=by.get(group);if(!s){s={out:[],bin:null,gap:false,first:null,last:null,low:null,high:null};by.set(group,s);}
   const push=p=>{
    if(!p)return;if(s.out.length&&s.out.at(-1).rowIndex===p.rowIndex&&!s.gap)return;
    s.out.push(s.gap?{...p,breakBefore:true}:p);s.gap=false;
   };
   const flush=()=>{if(s.bin===null)return;
    const a=s.bin<0||s.bin>=width?[s.first,s.last]:[s.first,s.last,s.low,s.high];
    a.sort((a,b)=>a.rowIndex-b.rowIndex);for(const p of a)push(p);
    s.bin=null;};
   s.flush=flush;
   for(let i=0;i<raw.length;i+=3){
    const x=raw[i],y=raw[i+1],rowIndex=raw[i+2];
    if(!valid(x)||!valid(y)||log&&y===0){flush();s.gap=true;continue;}
    const b=bucket(x,domain,width),p={x,y,rowIndex};
    if(all&&b>=0&&b<width){flush();push(p);continue;}
    if(s.bin!==b){flush();s.bin=b;s.first=s.last=s.low=s.high=p;}
    else {s.last=p;const val=log?Math.abs(y):y;if(val<(log?Math.abs(s.low.y):s.low.y))s.low=p;if(val>(log?Math.abs(s.high.y):s.high.y))s.high=p;}
   }
  }
  function result(){const rows=[];for(const [group,s] of by){s.flush?.();rows.push({group,points:s.out,trailingGap:s.gap});}return rows;}
  return {add,result};
 }
 // Compact exact partials let very large or fragmented views be reduced in batches.
 function reduceBatch({view,items}){const r=projector(view);for(const {group,raw} of items)r.add(group,raw);return r.result();}
 function packed(points,trailingGap=false){
  const out=[];for(const p of points){if(p.breakBefore)out.push(NaN,NaN,p.rowIndex);out.push(p.x,p.y,p.rowIndex);}
  if(trailingGap)out.push(NaN,NaN,-1);return Float64Array.from(out);
 }
 function reduceCurves(list,{width=800,xDomain,logY=false}={}){
  return list.map(c=>{
   const b=c.bounds||bounds(),raw=[],provisional=new Set();
   for(let i=0;i<c.points.length;i++){
    const p=c.points[i]||{},x=number(p.x),y=number(p.y),index=Number.isInteger(p.rowIndex)?p.rowIndex:i;
    if(p.provisional===true)provisional.add(index);if(!c.bounds)extend(b,x,y);if(p.breakBefore)raw.push(NaN,NaN,index);raw.push(x,y,index);
   }
   const win=ordered(xDomain)||domainOf(b);let visible=0;
   for(let i=0;i<raw.length;i+=3)if(raw[i]>=win[0]&&raw[i]<=win[1])visible++;
   const view={width,xDomain:win,logY,all:visible<=widthOf(width)*2};
   const row=reduceBatch({view,items:[{group:'',raw}]}).at(0);
   const points=(row?.points||[]).map(p=>provisional.has(p.rowIndex)?{...p,provisional:true}:p);
   return {...c,bounds:b,points,lodOriginalCount:c.lodOriginalCount??c.points.length,lodDense:!view.all};
  });
 }
 const columnsOf=p=>({...p.groupCols,...(p.targetCols||{__x:p.x,__y:p.y})});
 function read(plan,start,count,store){
  const columns={},input=columnsOf(plan);
  for(const [name,col] of Object.entries(input)){
   const out=new Float64Array(count);columns[name]=out;
   for(let offset=0;offset<count;offset+=READ){
    const limit=Math.min(READ,count-offset),tmp=store.readColumnRange(plan.id,col.id||col.key,{start:start+offset,limit});
    if(!tmp||tmp.values?.length!==limit||(tmp.artifactRevision!=null&&plan.revision!=null&&tmp.artifactRevision!==plan.revision))throw Error('Plot source changed during read');
    for(let j=0;j<limit;j++)out[offset+j]=number(tmp.values[j]);
   }
  }
  return {start,count,columns,groupKeys:Object.keys(plan.groupCols),target:plan.target,vectorMode:plan.vectorMode};
 }
 function describe(p,group,nGroups){
  const signal=p.ref.plotSignal?.signal,id=(signal?p.id+':'+signal:p.id)+(nGroups>1?':'+group:'');
  return {id,artifactId:p.id,seriesSignal:signal,seriesResource:p.ref.meta?.metadata?.pulseResource,seriesGroup:nGroups>1?group:'',
   label:String(p.ref.name||p.id)+(signal?' · '+signal:'')+(nGroups>1?' · '+group:''),...(p.target?{target:{x:p.target.x,y:p.target.y}}:{})};
 }
 function exactRows(plan,store,model){
  // Explicit full-copy/export only; never source plotted coordinates from an already reduced row.
  const groups=new Map();
  for(let start=0;start<plan.total;){
   const count=plan.vectorMode?plan.total:Math.min(READ,plan.total-start);
   for(const tile of indexBlock(read(plan,start,count,store),model))for(const s of tile.series){
    let list=groups.get(s.group);if(!list)groups.set(s.group,list=[]);
    for(let i=0;i<s.raw.length;i+=3)if(valid(s.raw[i])&&valid(s.raw[i+1]))list.push({x:s.raw[i],y:s.raw[i+1],rowIndex:s.raw[i+2]});
   }
   start+=count;
  }
  const usable=[...groups].filter(([,points])=>points.length);
  return usable.map(([g,points])=>({...describe(plan,g,usable.length),points}));
 }
 const SMALL=768;
 function engine(ctx,model){
  const store=ctx.data.artifacts,indices=new Map(),rawCache=new Map(),states=new Set(),probes=new Set();
  let bytes=0,epoch=0,owner,workerOff=false,jobs=0;
  const alive=t=>!t.cancelled&&t.epoch===epoch;
  function check(t){if(t.indexKey&&!wanted(t.indexKey))stop(t);if(!alive(t))throw Object.assign(Error('Retired plot request'),{name:'AbortError'});}
  function rawKey(index,start,group){return JSON.stringify([index.key,start,group]);}
  function retain(k,v){
   if(rawCache.has(k)){bytes-=rawCache.get(k).byteLength;rawCache.delete(k);}
   rawCache.set(k,v);bytes+=v.byteLength;
   while(bytes>CACHE_BYTES){const first=rawCache.keys().next().value;bytes-=rawCache.get(first).byteLength;rawCache.delete(first);}
  }
  function take(k){const v=rawCache.get(k);if(v){rawCache.delete(k);rawCache.set(k,v);}return v;}
  function stop(t){if(t){t.cancelled=true;for(const job of t.jobs||[])job.cancel?.('view-replaced');}}
  function wanted(key){return [...states].some(s=>s.keys?.has(key))||[...probes].some(p=>p.keys.has(key)&&p.current());}
  function prune(){for(const [key,v] of indices)if(!v.done&&!wanted(key)){stop(v.token);indices.delete(key);}}
  function clear(){epoch++;probes.clear();for(const v of indices.values())stop(v.token);for(const s of states){stop(s.token);s.signature='';s.source='';s.keys?.clear();s.rows=[];s.pending=false;s.home=null;}indices.clear();rawCache.clear();bytes=0;}
  function ownerCheck(){const p=ctx.project?.current?.(),id=p?.history??p?.id??p?.projectId??null;if(owner!==id){clear();owner=id;}}
  const token=()=>({epoch,cancelled:false,jobs:new Set()});
  const signature=p=>JSON.stringify([p.id,p.revision,p.axis,p.target,p.ref.plotSignal,p.total,Object.keys(p.groupCols),p.x.id||p.x.key,p.y.id||p.y.key]);
  function pause(t){
   check(t);
   if(!ctx.ui?.dom?.timeout)throw Error('A scoped scheduler is required for a large viewport query.');
   return new Promise(resolve=>{
    let cancel;const wait={cancel(){if(typeof cancel==='function')cancel();done();}};
    function done(){t.jobs.delete(wait);resolve();}
    t.jobs.add(wait);cancel=ctx.ui.dom.timeout(done,0);
   });
  }
  async function run(type,input,t){
   check(t);
   if(ctx.tasks?.submit&&!workerOff){
    let job;try{job=ctx.tasks.submit('project-plot-rows',{type,input},{key:'plot-lod-'+(++jobs),latest:false});t.jobs.add(job);const r=await job.promise;check(t);return r;}
    catch(error){if(!alive(t)||error?.name==='AbortError')throw error;
     // The API may exist on a host which denies launching Blob Workers. Math errors
     // are not silently swallowed: they recur in the same pure fallback.
     workerOff=true;
    }finally{t.jobs.delete(job);}
   }
   if(type==='index'){
    if(input.vectorMode&&input.count>2048)throw Error('A Worker is required for this full vector plot.');
    const tiles=[];for(let off=0;off<input.count;off+=2048){
     await pause(t);check(t);const n=Math.min(2048,input.count-off);
     const cols=Object.fromEntries(Object.entries(input.columns).map(([k,v])=>[k,v.subarray(off,off+n)]));
     tiles.push(...indexBlock({...input,start:input.start+off,count:n,columns:cols},model));
    }return tiles;
   }
   const r=projector(input.view);let left=2048*3;
   for(const {group,raw} of input.items){for(let off=0;off<raw.length;){if(!left){await pause(t);check(t);left=2048*3;}
    const n=Math.min(raw.length-off,left);r.add(group,raw.subarray(off,off+n));off+=n;left-=n;}}
   return r.result();
  }
  function newIndex(plan){return {key:signature(plan),plan,tiles:[],groups:new Map(),b:bounds(),token:token()};}
  function tile(index,list){
   for(const a of list){
    for(const s of a.series){
     const k=rawKey(index,a.start,s.group);retain(k,s.raw);delete s.raw;
     let g=index.groups.get(s.group);if(!g)index.groups.set(s.group,g={b:bounds(),finite:0});
     merge(g.b,s.b);g.finite+=s.finite;merge(index.b,s.b);
    }
    index.tiles.push(a);
   }
  }
  async function getIndex(plan){
   const key=signature(plan);let index=indices.get(key);
   if(index){indices.delete(key);indices.set(key,index);return index.ready||index;}
   index=newIndex(plan);indices.set(key,index);
   // The revision-aware index stores only extrema per raw tile; the raw tile LRU
   // is independently byte-bounded. Active builds aren't evicted from underneath their readers.
   for(const [old,v] of indices){if(indices.size<=12)break;if(old!==key&&v.done)indices.delete(old);}
   const t=index.token;t.indexKey=key;
   index.ready=(async()=>{
    for(let start=0;start<plan.total;){
     check(t);const count=plan.vectorMode?plan.total:Math.min(BATCH,plan.total-start);
     const input=await readAsync(plan,start,count,t);tile(index,await run('index',input,t));start+=count;
    }
    index.done=true;return index;
   })().catch(e=>{if(indices.get(key)===index)indices.delete(key);throw e;});
   return index.ready;
  }
  function checkRevision(p,t){check(t);if(p.revision!=null&&store.artifactRevision?.(p.id)!==p.revision)throw Object.assign(Error('Plot source revision changed'),{name:'AbortError'});}
  async function readAsync(plan,start,count,t){
   const c=columnsOf(plan),columns=Object.fromEntries(Object.keys(c).map(k=>[k,new Float64Array(count)]));
   for(let off=0;off<count;off+=READ){
    checkRevision(plan,t);const n=Math.min(READ,count-off),r=read(plan,start+off,n,store);
    for(const k in columns)columns[k].set(r.columns[k],off);
    if(off+n<count)await pause(t);
   }
   return {start,count,columns,groupKeys:Object.keys(plan.groupCols),target:plan.target,vectorMode:plan.vectorMode};
  }
  function smallIndex(plan){
   const key=signature(plan);let index=indices.get(key);if(index?.done)return index;
   index=newIndex(plan);tile(index,indexBlock(read(plan,0,plan.total,store),model));index.done=true;indices.set(key,index);
   for(const [old,v] of indices){if(indices.size<=12)break;if(old!==key&&v.done)indices.delete(old);}
   return index;
  }
  function viewFor(index,view,domain){
   let upper=0;for(const tile of index.tiles)for(const s of tile.series)if(s.b.xMax>=domain[0]&&s.b.xMin<=domain[1])upper+=s.finite;
   return {...view,xDomain:domain,all:index.plan.total<=SMALL||upper<=2*widthOf(view.width)};
  }
  function simple(s,v){
   // A tile wholly within one physical screen bucket is exactly reducible using
   // its ordered extrema. Log Y needs the smallest *nonzero absolute* value too.
   const b=s.b,w=widthOf(v.width);if(!s.finite)return true;
   const lo=bucket(b.xMin,v.xDomain,w),hi=bucket(b.xMax,v.xDomain,w);
   return !s.hasGap&&!(v.logY&&s.hasZero)&&lo===hi&&(lo<0||lo>=w||!v.all);
  }
  function curvesOf(index,rows,v){
   const p=index.plan,num=[...index.groups.values()].filter(g=>g.finite).length;
   return rows.filter(r=>r.points.length).map(r=>{
    const g=index.groups.get(r.group);return {...describe(p,r.group,num),points:r.points,bounds:g.b,lodDense:!v.all,lodOriginalCount:g.finite,
     source:{artifactId:p.id,kind:'dkts-viewport-raw-rows',totalRows:p.total,readRows:p.total,displayRows:r.points.length,truncated:false,coverage:'all-rows'}};
   });
  }
  async function materialize(index,v,t){
   const p=index.plan,final=projector(v);
   let items=[],size=0,hydratedStart=-1,hydratedEnd=-1,hydrated=null;
   async function flush(){
    if(!items.length)return;const parts=await run('reduce',{view:v,items},t);
    for(const x of parts)final.add(x.group,packed(x.points,x.trailingGap));
    items=[];size=0;
   }
   for(let i=0;i<index.tiles.length;i++){
    checkRevision(p,t);const a=index.tiles[i];
    for(const s of a.series){
     let raw=s.envelope;
     if(!simple(s,v)){
      const key=rawKey(index,a.start,s.group);raw=take(key)||hydrated?.get(key);
      if(!raw){
       const from=p.vectorMode?0:a.start;
       // Contiguous source tiles only. A narrow zoom should not read an arbitrary
       // fixed-size slab when only one tile intersects its visible window.
       let end=a.start+a.count,j=i+1;
       while(!p.vectorMode&&j<index.tiles.length&&index.tiles[j].start===end&&end-from<BATCH&&
        index.tiles[j].series.some(x=>!simple(x,v)&&!rawCache.has(rawKey(index,index.tiles[j].start,x.group)))){end+=index.tiles[j].count;j++;}
       if(p.vectorMode)end=p.total;
       const blocks=await run('index',await readAsync(p,from,end-from,t),t);hydrated=new Map();hydratedStart=from;hydratedEnd=end;
       for(const d of blocks)for(const k of d.series){const id=rawKey(index,d.start,k.group);retain(id,k.raw);hydrated.set(id,k.raw);}
       raw=hydrated.get(key);if(!raw)throw Error('Viewport tile changed');
      }
     }
     size+=raw.length/3;items.push({group:s.group,raw});
     if(size>=BATCH)await flush();
    }
    if(hydratedStart>=0&&a.start+a.count>=hydratedEnd){hydrated=null;hydratedStart=-1;}
   }
   await flush();return curvesOf(index,final.result(),v);
  }
  function smallView(plan,v){
   const idx=smallIndex(plan),r=projector(v);let vector;
   for(const tile of idx.tiles)for(const s of tile.series){
    const k=rawKey(idx,tile.start,s.group);let raw=take(k);
    if(!raw){
     if(plan.vectorMode)vector||=indexBlock(read(plan,0,plan.total,store),model);
     const block=plan.vectorMode?vector.find(a=>a.start===tile.start):indexBlock(read(plan,tile.start,tile.count,store),model)[0];
     raw=block?.series.find(a=>a.group===s.group)?.raw||[];retain(k,raw);
    }
    r.add(s.group,raw);
   }
   return curvesOf(idx,r.result(),v);
  }
  function slot(){const s={token:null,signature:'',source:'',pending:false,rows:[],home:null,error:null};states.add(s);return s;}
  function release(s){stop(s?.token);states.delete(s);prune();}
  function show(s,plans,view,render){
   ownerCheck();const source=JSON.stringify(plans.map(p=>[signature(p),p.ref.name,p.ref.meta?.metadata?.pulseResource]));
   const width=widthOf(view.width),explicit=ordered(view.xDomain),logY=!!view.logY;
   const sig=JSON.stringify([source,width,explicit,view.plannedX,logY]);if(s.signature===sig)return s.rows;
   stop(s.token);s.keys=new Set(plans.map(signature));prune();s.signature=sig;s.error=null;s.pending=false;
   if(s.source!==source){s.rows=[];s.home=null;s.source=source;}
   if(s.home?.sig===sig){s.rows=s.home.rows;return s.rows;}
   if(!plans.length){s.rows=[];return s.rows;}
   if(plans.reduce((n,p)=>n+p.total,0)<=SMALL){
    const idx=plans.map(smallIndex),b=idx.reduce((a,i)=>merge(a,i.b),bounds()),domain=explicit||domainOf(b,view.plannedX);
    s.rows=plans.flatMap(p=>smallView(p,{width,logY,xDomain:domain,all:true}));return s.rows;
   }
   const t=token();s.token=t;s.pending=true;
   (async()=>{
    const idx=[];for(const p of plans){check(t);idx.push(await getIndex(p));}
    const b=idx.reduce((a,i)=>merge(a,i.b),bounds()),domain=explicit||domainOf(b,view.plannedX),rows=[];
    for(const index of idx){const v=viewFor(index,{width,logY},domain);rows.push(...await materialize(index,v,t));}
    check(t);s.rows=rows;s.pending=false;if(!explicit)s.home={sig,rows};render();
   })().catch(err=>{if(!alive(t))return;s.pending=false;s.error=String(err?.message||err);render();});
   return s.rows;
  }
  function smallPossible(plans){ownerCheck();return plans.some(p=>valid(smallIndex(p).b.xMin));}
  async function possible(plans,current=()=>true){ownerCheck();const holder={keys:new Set(plans.map(signature)),current};probes.add(holder);
   try{for(const p of plans){if(!current())return false;if(valid((await getIndex(p)).b.xMin))return true;}return false;}finally{probes.delete(holder);prune();}}
  return {slot,release,show,smallPossible,possible,clear,dispose(){clear();states.clear();},get bytes(){return bytes;},get workerEnabled(){return !workerOff&&!!ctx.tasks?.submit;}};
 }
 const api=Object.freeze({TILE,indexBlock,reduceBatch,reduceCurves,engine,exactRows,bounds,merge,read,describe,packed});
 if(typeof window==='undefined')globalThis.DKTSPlotWorkerProjection=api;
 else window.DKDSPluginModules.define('com.dkts.keithley-4200','plotLod',api,{replace:true});
})();

'use strict';
// Real Node threads adapting the Web Worker transport only. The app's SDK task
// runner, exact plugin task imports, Data Center, reducer and view engine are unmodified.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),wt=require('node:worker_threads'),{resolveObjectURL}=require('node:buffer'),perf=require('node:perf_hooks').performance;
const root=path.resolve(__dirname,'..'),plug=path.join(root,'integrations/dkds-native'),core=require('./dkds-source.cjs');globalThis.window=globalThis;globalThis.document={documentElement:{dataset:{dkdsHost:'desktop'}}};let started=0;
const read=n=>fs.readFileSync(path.join(plug,n),'utf8');
class RealWorker{
 constructor(u){this.closed=false;this.queued=[];resolveObjectURL(u).text().then(src=>{
  if(this.closed)return;
  this.w=new wt.Worker("const {parentPort}=require('node:worker_threads');globalThis.self=globalThis;self.postMessage=d=>parentPort.postMessage(d);parentPort.on('message',data=>self.onmessage({data}));\n"+src,{eval:true,resourceLimits:{maxOldGenerationSizeMb:48,maxYoungGenerationSizeMb:2}});
  started++;this.w.on('message',data=>this.onmessage?.({data}));this.w.on('error',e=>this.onerror?.({message:e.message}));for(const v of this.queued)this.w.postMessage(v);this.queued=[];
 }).catch(e=>this.onerror?.({message:e.message}));}
 postMessage(v){if(this.w)this.w.postMessage(v);else this.queued.push(v);}
 terminate(){this.closed=true;void this.w?.terminate();this.queued=[];}
}
globalThis.Worker=RealWorker;
require(core.file('src/core/data/model.js'));require(core.file('src/core/data/edit-memory.js'));require(core.file('src/core/execution/task-runtime.js'));
const mods={},ctxReg={define:(o,n,v)=>mods[n]=v};globalThis.DKDSPluginModules=ctxReg;
for(const f of ['model.js','plot-lod.js'])new Function(read(f))();
const manifest=JSON.parse(read('plugin.json')),defs=manifest.tasks.map(t=>({...t,source:read(t.entry),importSources:Object.fromEntries(t.imports.map(k=>[k,read(k)]))}));
const tasks=DKDSTasks.createScope(manifest.id,defs),store=DKDSData.createStore(),N=Number(process.argv[2]||131072),peak=65551,missing=65538;
if(N<65570)throw Error('Choose at least 65570 samples');
const xx=Float64Array.from({length:N},(_,i)=>i),yy=Float64Array.from(xx,i=>Math.sin(i*.77));yy[peak]=41;yy[missing]=NaN;
store.add(DKDSData.createTable({id:'synthetic',name:'offline',columns:[{key:'timeS',role:'x',values:xx},{key:'drainCurrentA',role:'y',values:yy}]}));
let scanned=0,maxSpan=0;const src={...store,readColumnRange:(id,k,r)=>{scanned+=r.limit;maxSpan=Math.max(maxSpan,r.limit);return store.readColumnRange(id,k,r);}};
const refs=[{artifactId:'synthetic',name:'offline'}],{model:m,plotLod:L}=mods;const beforeOld=perf.now(),legacy=m.curvesFromArtifacts(refs,src,{axis:'it'}),legacySyncMs=perf.now()-beforeOld;
const legacyPoints=legacy[0].points.length,legacyPeak=legacy[0].points.some(p=>p.y===41);
const e=L.engine({ui:{dom:{timeout:(f,ms)=>{const z=setTimeout(f,ms);return ()=>clearTimeout(z);}}},project:{current:()=>({id:'ephemeral'})},data:{artifacts:src},tasks},m),plans=[...m.plotPlans(refs,src,{axis:'it'})].map(p=>({...p,revision:src.artifactRevision(p.id)})),s=e.slot();const hits=[];
(async()=>{try{
 async function draw(view){let resolve;const done=new Promise(r=>resolve=r),start=perf.now();scanned=0;maxSpan=0;const rows=e.show(s,plans,{width:512,...view},resolve);const submitMs=perf.now()-start;if(s.pending)await done;if(s.error)throw Error(s.error);return {elapsedMs:+(perf.now()-start).toFixed(2),syncEntryMs:+submitMs.toFixed(2),rows:s.rows[0].points.length,rawValuesRead:scanned,maxReadSpan:maxSpan};}
 let prev=perf.now();const pulse=setInterval(()=>{const n=perf.now();hits.push(n-prev);prev=n;},10);
 const cold=await draw({}),home=s.rows[0];clearInterval(pulse);
 assert(home.points.some(p=>p.rowIndex===peak&&p.y===41));assert(home.points.some(p=>p.rowIndex===missing+1&&p.breakBefore));assert(home.points.length<=4*512+8);
 const zoom=await draw({xDomain:[65528,65564]}),q=s.rows[0].points.filter(p=>p.x>=65528&&p.x<=65564);
 assert.deepEqual(q.map(p=>p.x),Array.from({length:37},(_,i)=>i+65528).filter(i=>i!==missing));assert(q.every(p=>p.y===yy[p.rowIndex]));assert(zoom.rawValuesRead<=8192);
 const back=await draw({});assert.strictEqual(home,s.rows[0]);const snapshot=tasks.snapshot();assert(e.workerEnabled&&started>0&&snapshot.recent.some(j=>j.state==='completed'&&j.task==='project-plot-rows'));
 console.log(JSON.stringify({backend:'Node Worker threads, production SDK task + Data Center + plugin; no instrument / no browser paint',runtime:process.version,N,legacySyncMs:+legacySyncMs.toFixed(2),legacyPoints,legacyPeak,cold,zoom,zoomVisible:q.length,back,workerStarts:started,maxColdHeartbeatMs:+Math.max(0,...hits).toFixed(2),rawTileBytes:e.bytes,peak,gap:missing},null,2));
 }finally{e.dispose();tasks.dispose();}})().catch(e=>{console.error(e);process.exitCode=1;});

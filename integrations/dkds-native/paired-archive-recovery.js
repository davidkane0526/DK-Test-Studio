(()=>{
'use strict';
// Private, read-only original archive verification. It is not a measurement
// plan, restore/import action, authority grant or remotely exposed capability.
const DOMAIN='dkts.paired.original-archive-proof.v1';
const RAW_SCHEMA='dkts.raw-acquisition-chunks.v1';
const BLOCK=64*1024;
const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const nonempty=v=>typeof v==='string'&&v.length>0;
// Exact native original-owner contract is a nonempty UTF-8 project ID,
// never project title or an arbitrary long local path.
const durableProjectId=v=>nonempty(v)&&v.trim().length>0&&typeof TextEncoder==='function'&&new TextEncoder().encode(v).length<=256;
const stableRun=v=>typeof v==='string'&&/^dkts-routine-paired-[a-f0-9]{32}$/.test(v)&&!v.endsWith('0'.repeat(32));
const sameIds=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
const safeShutdown=new Set(['commands-sent','checked-on-instrument','not-started']);
const terminal=new Set(['completed','stopped','failed']);
const stageShutdown=new Set([...safeShutdown,'unconfirmed','unknown','failed']);
const refuse=()=>Error('Original paired archive unavailable.');
const seq=v=>Array.isArray(v)||ArrayBuffer.isView(v)&&Object.prototype.toString.call(v)!=='[object DataView]';
// Deterministic canonical data stream: typed tags, big-endian IEEE754
// numbers (explicit canonical NaN, -0 retained), UTF-16 code units, lengths,
// and sorted object keys. No JSON stringify or full duplicate allocation for
// long raw rows/columns. Arrays and typed columns share original equality.
function* canonicalBlocks(value,omitRootTimestamps=false){
 let buf=new Uint8Array(BLOCK),view=new DataView(buf.buffer),used=0;
 const stack=[{type:'value',value,root:true}],ancestors=new WeakSet();
 function reset(){buf=new Uint8Array(BLOCK);view=new DataView(buf.buffer);used=0;}
 function tag(n){buf[used++]=n;}
 function length(n){
  if(!count(n))throw refuse();
  view.setUint32(used,Math.floor(n/4294967296));view.setUint32(used+4,n>>>0);used+=8;
 }
 function number(v){
  tag(4);
  if(Number.isNaN(v)){view.setUint32(used,0x7ff80000);view.setUint32(used+4,0);}
  else view.setFloat64(used,v);
  used+=8;
 }
 while(stack.length){
  const frame=stack.pop(),v=frame.value;
  if(frame.type==='leave'){ancestors.delete(v);continue;}
  if(frame.type==='string'){
   let index=frame.index;
   if(used+2>BLOCK&&index<v.length){yield buf.subarray(0,used);reset();}
   const end=Math.min(v.length,index+Math.floor((BLOCK-used)/2));
   for(;index<end;index++){view.setUint16(used,v.charCodeAt(index));used+=2;}
   if(index<v.length)stack.push({...frame,index});
   continue;
  }
  if(frame.type==='sequence'){
   let index=frame.index;
   // A common numeric column can fill a block without millions of tiny
   // allocations/promises. Other values use the same tagged traversal.
   while(index<v.length&&typeof v[index]==='number'&&used+9<=BLOCK)number(v[index++]);
   if(index>=v.length)continue;
   if(typeof v[index]==='number'&&used+9>BLOCK){yield buf.subarray(0,used);reset();stack.push({...frame,index});}
   else{stack.push({...frame,index:index+1});stack.push({type:'value',value:v[index],root:false});}
   continue;
  }
  if(frame.type==='object'){
   if(frame.index>=frame.keys.length)continue;
   const key=frame.keys[frame.index];
   stack.push({...frame,index:frame.index+1},{type:'value',value:v[key],root:false},{type:'value',value:key,root:false});
   continue;
  }
  // Value header fits in a block. Block framing is independent of runtime
  // scheduling, while preserving exact canonical number/string encodings.
  if(BLOCK-used<9){yield buf.subarray(0,used);reset();}
  if(v===null){tag(0);continue;}
  if(v===undefined){tag(1);continue;}
  if(v===false){tag(2);continue;}
  if(v===true){tag(3);continue;}
  if(typeof v==='number'){number(v);continue;}
  if(typeof v==='string'){tag(5);length(v.length);stack.push({type:'string',value:v,index:0});continue;}
  if(seq(v)){if(ancestors.has(v))throw refuse();ancestors.add(v);tag(6);length(v.length);stack.push({type:'leave',value:v},{type:'sequence',value:v,index:0});continue;}
  if(Object.prototype.toString.call(v)!=='[object Object]')throw refuse();
  if(ancestors.has(v))throw refuse();ancestors.add(v);
  const keys=Object.keys(v).filter(k=>!frame.root||!omitRootTimestamps||!['createdAt','updatedAt'].includes(k)).sort();
  tag(7);length(keys.length);stack.push({type:'leave',value:v},{type:'object',value:v,keys,index:0});
 }
 if(used)yield buf.subarray(0,used);
}
async function createDigest(cryptoImpl,check){
 if(!cryptoImpl?.subtle||typeof cryptoImpl.subtle.digest!=='function'||typeof TextEncoder!=='function')throw refuse();
 const enc=new TextEncoder();
 let chain=new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',enc.encode(DOMAIN)));if(chain.length!==32)throw refuse();check();
 async function framed(kind,bytes){
  check();
  const framed=new Uint8Array(chain.length+5+bytes.length);
  framed.set(chain);framed[chain.length]=kind;
  new DataView(framed.buffer).setUint32(chain.length+1,bytes.length);
  framed.set(bytes,chain.length+5);
  chain=new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',framed));if(chain.length!==32)throw refuse();check();
 }
 return {
  async record(label,value,omitRootTimestamps=false){
   await framed(1,enc.encode(label));
   for(const block of canonicalBlocks(value,omitRootTimestamps))await framed(2,block);
   await framed(3,new Uint8Array(0));
  },
  hex:()=>Array.from(chain,b=>b.toString(16).padStart(2,'0')).join('')
 };
}
function readManifest(run,runId,projectId,bucket,timePolicy,parseSystemValues){
 if(!run||run.schema!==RAW_SCHEMA||run.projectId!==bucket||run.runId!==runId||
    run.ownerProjectId!==projectId||run.requireReceipt!==true||run.archived!==true||
    !Number.isFinite(Date.parse(run.startedAt))||!Number.isFinite(Date.parse(run.archivedAt))||
    !nonempty(run.serial)||!count(run.cursor)||!count(run.chunkCount)||
    !run.final||run.final.totalRows!==run.cursor||!terminal.has(run.final.state)||!safeShutdown.has(run.final.shutdown)||
    !Array.isArray(run.rows)||run.rows.length!==run.cursor||!Array.isArray(run.chunkRanges)||run.chunkRanges.length!==run.chunkCount||
    !Array.isArray(run.artifactIds)||new Set(run.artifactIds).size!==run.artifactIds.length||
    run.artifactIds.some(id=>!nonempty(id)||!id.startsWith('dkts:kxci:'+runId+'-'))||
    run.final.state==='completed'&&run.cursor===0||run.final.shutdown==='not-started'&&run.cursor!==0||
    run.scope?.routineSequence!==true||!nonempty(run.scope.routineId)||!Array.isArray(run.final.stageResults))
   throw refuse();
 // Exact original raw chunk lengths, not an inferred re-chunking.
 let cursor=0;
 for(const c of run.chunkRanges){
  if(!exact(c,['from','count'])||c.from!==cursor||!Number.isSafeInteger(c.count)||c.count<1||c.count>250)throw refuse();
  cursor+=c.count;
 }
 if(cursor!==run.cursor)throw refuse();
 // Only the original admitted ordinary DC or exact fixed-bias time stage
 // Check original final stage records; never synthesize missing final data
 // from the newly edited recipe or a fallback stage scope.
 const stages=new Map();
 for(const s of run.final.stageResults){
  if(!Number.isSafeInteger(s?.routineCycle)||s.routineCycle<1||!Number.isSafeInteger(s.stageIndex)||s.stageIndex<1||
     s.routineId!==run.scope.routineId||!nonempty(s.pageId)||!['dc','time'].includes(s.pageKind)||s.stress||s.hybrid||s.timeEvents||
     !terminal.has(s.state)||!stageShutdown.has(s.shutdown)||!count(s.rows))throw refuse();
  const key=s.routineCycle+':'+s.stageIndex;if(stages.has(key))throw refuse();
  const time=s.pageKind==='time'?timePolicy?.originalStageSpec?.(s,run.scope.stageScopes?.[s.stageIndex-1]):null;
  if(s.pageKind==='time'&&!time)throw refuse();
  stages.set(key,{s,seen:0,time,previous:null,partial:false});
 }
 for(const [i,row] of run.rows.entries()){
  if(row?.sequence!==i+1||row.routineId!==run.scope.routineId||
     !['4200A-KXCI-TI','4200A-KXCI-DO','4200A-KXCI-RD'].includes(row.source))throw refuse();
  const entry=stages.get(row.routineCycle+':'+row.stageIndex);
  if(!entry||entry.s.pageId!==row.pageId||row.stageSequence!==++entry.seen)throw refuse();
  if(entry.time){
   if(!timePolicy.originalRow(row,entry.time,parseSystemValues)||
      entry.previous&&entry.previous.cycle===row.cycle&&row.timeS<entry.previous.timeS||
      entry.partial&&(row.source!=='4200A-KXCI-RD'||row.cycle!==entry.previous.cycle)||
      row.source==='4200A-KXCI-RD'&&entry.s.state==='completed')throw refuse();
   entry.previous=row;entry.partial||=row.source==='4200A-KXCI-RD';
  }
 }
 for(const {s,seen} of stages.values())if(s.rows!==seen)throw refuse();
 if(run.cursor===0){
  const e=run.emptyTerminalReceipt;
  if(run.chunkCount!==0||run.artifactIds.length!==0||run.receipt!==undefined||
     !exact(e,['projectId','runId','totalRows','state','shutdown'])||e.projectId!==projectId||e.runId!==runId||
     e.totalRows!==0||e.state!==run.final.state||e.shutdown!==run.final.shutdown)throw refuse();
 }else{
  const receipt=run.receipt;
  if(run.emptyTerminalReceipt!==undefined||run.artifactIds.length===0||run.artifactIds.length>run.cursor||
     !exact(receipt,['projectId','runId','totalRows','tables'])||receipt.projectId!==projectId||receipt.runId!==runId||
     receipt.totalRows!==run.cursor||!Array.isArray(receipt.tables)||receipt.tables.length!==run.artifactIds.length)throw refuse();
  let sum=0;
  for(const [i,t] of receipt.tables.entries()){
   if(!exact(t,['id','rows'])||t.id!==run.artifactIds[i]||!Number.isSafeInteger(t.rows)||t.rows<1)throw refuse();
   sum+=t.rows;if(!Number.isSafeInteger(sum))throw refuse();
  }
  if(sum!==run.cursor)throw refuse();
 }
 return run;
}
function createOriginalArchiveVerifier({ctx,journal,bucket,data,recovery,timePolicy,parseSystemValues,cryptoImpl=globalThis.crypto}={}){
 // The only caller is the SDK's private, local, single-use native challenge.
 // A caller supplies one stable ID plus the actual locally captured owner.
 return async function verifyOriginalArchive(request,currentOwner){
  try{
   if(!exact(request,['runId'])||!stableRun(request.runId)||!currentOwner||
      !durableProjectId(currentOwner.projectId)||!nonempty(currentOwner.tabId)||!currentOwner.history||
      typeof currentOwner.stillCurrent!=='function'||!nonempty(bucket)||typeof journal?.recover!=='function'||
      typeof recovery?.recoveredResult!=='function'||typeof recovery?.restoreTables!=='function'||
      typeof data?.pairedRunId!=='function'||data.pairedRunId(request.runId)!==true)return null;
   const runId=request.runId,projectId=currentOwner.projectId,tab=ctx.project.current?.();
   const scope=Object.freeze({projectId,tabId:currentOwner.tabId,history:currentOwner.history});
   const check=()=>{
    if(currentOwner.stillCurrent()!==true||ctx.project.current?.()!==tab||!recovery.current(ctx.project,scope))throw refuse();
   };
   check();
   const run=readManifest(await journal.recover(bucket,runId,{includeChunkRanges:true}),runId,projectId,bucket,timePolicy,parseSystemValues);check();
   const store=ctx.data?.artifacts,versions=new Map();
   let recoveredMode=null;
   if(run.cursor>0){
    if(typeof store?.artifactRevision!=='function'||typeof store?.listMetadata!=='function'||typeof store?.get!=='function')throw refuse();
    for(const [i,id] of run.artifactIds.entries()){
     check();
     const revision=store.artifactRevision(id),meta=store.listMetadata({id})?.find(row=>row.id===id);
     if(!Number.isSafeInteger(revision)||revision<=0||meta?.kind!=='data.table'||meta.rowCount!==run.receipt.tables[i].rows)throw refuse();
     const provenance=meta.metadata?.dktsRun;
     if(!provenance||Object.hasOwn(provenance,'recovered')&&provenance.recovered!==true)throw refuse();
     const recovered=provenance.recovered===true;
     if(recoveredMode!==null&&recoveredMode!==recovered)throw refuse();
     recoveredMode=recovered;versions.set(id,revision);
    }
   }
   const digest=await createDigest(cryptoImpl,check);
   // The optional local pruning flag is later-added evidence, not original
   // acquisition content. Its addition cannot change a recovery proof.
   const {rows,chunkRanges,recoveryState,shutdown,pairedNativeArchiveAck,...manifest}=run;
   await digest.record('original-manifest',manifest);
   for(const c of chunkRanges){
    await digest.record('original-raw-chunk-range',c);
    // Acquisition chunks are already bounded (<=250); copying references
    // for one original range never duplicates the huge complete acquisition.
    await digest.record('original-raw-chunk-rows',rows.slice(c.from,c.from+c.count));
   }
   if(run.cursor>0){
    // Hashing original raw ranges yielded between blocks before expensive
    // reconstruction; refuse any source revision change in the meantime.
    for(const [id,version] of versions){check();if(store.artifactRevision(id)!==version)throw refuse();}
    // Reconstruct exactly the provenance actually stored: original live
    // publication has no recovered flag, recovered publications have true.
    // Same actual publisher/comparator, read-only streaming comparison of
    // each generated table; no all-table copy and no missing-table insertion.
    const result=recovery.recoveredResult(run);
    result.recovered=recoveredMode;
    const verified=recovery.restoreTables(ctx,data,result,{write:false,kind:'sequence',expectedArtifactIds:run.artifactIds,checkCurrent:check,streamReadOnly:true});
    check();
    const tables=verified?.published?.artifacts||[];
    if(verified?.inserted!==0||!sameIds(tables.map(t=>t.artifactId),run.artifactIds)||
       tables.some((t,i)=>t.rows!==run.receipt.tables[i].rows))throw refuse();
    for(const [id,version] of versions){check();if(store.artifactRevision(id)!==version)throw refuse();}
   }
   for(const id of run.artifactIds){
    check();if(store.artifactRevision(id)!==versions.get(id))throw refuse();
    const artifact=store.get(id);
    if(!artifact||artifact.id!==id)throw refuse();
    // Core semantic equality ignores only volatile root timestamps, not
    // original names, metadata, row values, signed zeros, units or lineage.
    await digest.record('verified-original-table',artifact,true);
    check();if(store.artifactRevision(id)!==versions.get(id))throw refuse();
   }
   for(const [id,version] of versions){check();if(store.artifactRevision(id)!==version)throw refuse();}
   check();
   return Object.freeze({schema:1,runId,projectId,rows:run.cursor,state:run.final.state,shutdown:run.final.shutdown,
    artifactCount:run.artifactIds.length,proofDigest:digest.hex()});
  }catch{return null;}
 };
}
// Host-facing adapter never registers a public command or includes a user
// supplied owner ID. Its AbortSignal is the fixed SDK's local mount guard.
function bindOriginalArchiveRecovery({ctx,verify,recovery,sdk}={}){
 if(typeof sdk?.bind!=='function'||typeof verify!=='function'||typeof recovery?.owner!=='function'||typeof ctx?.events?.on!=='function')return null;
 return sdk.bind(async challenge=>{
  let off=null,signal=null,cancel=null;
  try{
   if(!exact(challenge,['runId','signal'])||!stableRun(challenge.runId)||typeof AbortSignal==='undefined'||
      !(challenge.signal instanceof AbortSignal)||challenge.signal.aborted||ctx.runtime?.hotUpdateStaged===true)return null;
   signal=challenge.signal;
   const tab=ctx.project.current?.(),original=recovery.owner(ctx.project);
   if(!tab||!original.history)return null;
   // Core emits project:restored synchronously on every real project mount.
   // A new mount, even an ABA switch away and back to the same tab, must
   // permanently invalidate this specific single-use native challenge.
   let invalidated=false,resolveCanceled;
   const canceled=new Promise(resolve=>{resolveCanceled=resolve;});
   cancel=()=>{invalidated=true;resolveCanceled(null);};
   signal.addEventListener('abort',cancel,{once:true});
   off=ctx.events.on('project:restored',cancel);
   if(typeof off!=='function')return null;
   const stillCurrent=()=>!invalidated&&!signal.aborted&&ctx.runtime?.hotUpdateStaged!==true&&ctx.project.current?.()===tab;
   if(!stillCurrent())return null;
   const currentOwner=Object.freeze({...original,stillCurrent});
   // Return bounded refusal promptly even when a prior IDB read or WebCrypto
   // round is still pending. Its late continuation is guarded and only reads.
   const proof=await Promise.race([verify(Object.freeze({runId:challenge.runId}),currentOwner),canceled]);
   return stillCurrent()?proof:null;
  }catch{return null;}
  finally{try{if(signal&&cancel)signal.removeEventListener('abort',cancel);off?.();}catch{}}
 });
}
const api=Object.freeze({createOriginalArchiveVerifier,bindOriginalArchiveRecovery});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','pairedArchiveRecovery',api,{replace:true});
})();

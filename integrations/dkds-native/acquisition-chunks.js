/* Raw acquisition chunk store. Inject the host-owned IndexedDB factory. */
'use strict';
(() => {
 const schema='dkts.raw-acquisition-chunks.v1';
 const clone=v=>JSON.parse(JSON.stringify(v));
 const id=v=>typeof v==='string'&&v.trim()&&v.length<=256;
 const key=(p,r)=>{if(!id(p)||!id(r))throw Error('Stable project and run IDs required');return [p,r];};
 const validRow=(r,n)=>r&&r.sequence===n&&Number.isFinite(r.timeS)&&['4200A-KXCI-TI','4200A-KXCI-DO','4200A-KXCI-RD','4200A-KXCI-PMU','4200A-KXCI-SMU-PULSE','4200A-KXCI-SMU-TIMED','4200A-KXCI-PMU-SMU-CORUN'].includes(r.source)&&typeof r.rawKxciResponse==='string'&&r.rawKxciResponse.length>0&&['complete','partial'].includes(r.measurementCompleteness);
 const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 async function openChunkJournal(factory,name='dkts-raw-acquisition-v1'){
  if(!factory||typeof factory.open!=='function')throw Error('Host IndexedDB unavailable');
  const opening=factory.open(name,1);
  opening.onupgradeneeded=()=>{const db=opening.result;db.createObjectStore('runs',{keyPath:['projectId','runId']}).createIndex('project','projectId');db.createObjectStore('chunks',{keyPath:['projectId','runId','from']}).createIndex('run',['projectId','runId']);};
  const db=await req(opening);db.onversionchange=()=>db.close();
  async function transact(mode,fn){
   const t=mode==='readwrite'?db.transaction(['runs','chunks'],mode,{durability:'strict'}):db.transaction(['runs','chunks'],mode);
   const done=new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=()=>reject(t.error||Error('Acquisition transaction aborted'));});
   // Install rejection handler immediately, even if a request fails first.
   done.catch(()=>{});
   try{const value=await fn(t.objectStore('runs'),t.objectStore('chunks'));await done;return value;}
   catch(e){try{t.abort();}catch{}await done.catch(()=>{});throw e;}
  }
  function checked(m,p,r){if(!m||m.schema!==schema||m.projectId!==p||m.runId!==r||!Number.isSafeInteger(m.cursor)||m.cursor<0||!Number.isSafeInteger(m.chunkCount)||m.chunkCount<0)throw Error('Invalid acquisition manifest');return m;}
  async function begin(meta){const k=key(meta.projectId,meta.runId);if(!id(meta.serial)||!Number.isFinite(Date.parse(meta.startedAt)))throw Error('Invalid acquisition identity');const m={...clone(meta),schema,cursor:0,chunkCount:0,final:null,archived:false};return transact('readwrite',async runs=>{if(await req(runs.get(k)))throw Error('Run ID already exists');await req(runs.add(m));return m;});}
  async function append(p,r,from,rows){const k=key(p,r);if(!Number.isSafeInteger(from)||from<0||!Array.isArray(rows)||!rows.length||rows.length>250||rows.some((x,i)=>!validRow(x,from+i+1)))throw Error('Invalid raw acquisition batch');const batch={projectId:p,runId:r,from,rows:clone(rows)};
   return transact('readwrite',async(runs,chunks)=>{const m=checked(await req(runs.get(k)),p,r);if(from<m.cursor){const old=await req(chunks.get([...k,from]));if(old&&JSON.stringify(old.rows)===JSON.stringify(batch.rows))return m;throw Error('Conflicting acquisition replay');}if(m.final||m.archived)throw Error('Cannot append to finalized acquisition');if(from!==m.cursor)throw Error('Acquisition cursor gap');await req(chunks.add(batch));const next={...m,cursor:from+batch.rows.length,chunkCount:m.chunkCount+1};await req(runs.put(next));return next;});
  }
  async function finalize(p,r,final){const k=key(p,r);if(!final||!['completed','stopped','failed','interrupted'].includes(final.state)||!['commands-sent','not-started','unconfirmed','unknown'].includes(final.shutdown)||!Number.isSafeInteger(final.totalRows)||final.totalRows<0)throw Error('Invalid acquisition final state');const f=clone(final);return transact('readwrite',async runs=>{const m=checked(await req(runs.get(k)),p,r);if(m.final){if(JSON.stringify(m.final)===JSON.stringify(f))return m;throw Error('Conflicting final state');}if(m.cursor!==f.totalRows)throw Error('Uncommitted acquisition rows');const next={...m,final:f};await req(runs.put(next));return next;});}
  async function recover(p,r){const k=key(p,r);return transact('readonly',async(runs,chunks)=>{const m=checked(await req(runs.get(k)),p,r),batches=await req(chunks.index('run').getAll(k));let cursor=0;for(const b of batches){if(b.from!==cursor||!Array.isArray(b.rows)||!b.rows.length||b.rows.some((x,i)=>!validRow(x,cursor+i+1)))throw Error('Corrupt acquisition chunk');cursor+=b.rows.length;}if(cursor!==m.cursor||batches.length!==m.chunkCount)throw Error('Corrupt acquisition cursor');return {...m,rows:batches.flatMap(b=>b.rows),recoveryState:m.final?.state??'interrupted',shutdown:m.final?.shutdown??'unknown'};});}
  async function listPending(p){if(!id(p))throw Error('Stable project ID required');return transact('readonly',async runs=>(await req(runs.index('project').getAll(p))).filter(m=>!m.archived).map(m=>checked(m,p,m.runId)));}
  async function markArchived(p,r,artifactIds,receipt){
   const k=key(p,r);
   if(!Array.isArray(artifactIds)||!artifactIds.length||artifactIds.some(x=>!id(x))||new Set(artifactIds).size!==artifactIds.length)
    throw Error('Verified artifact IDs required');
   return transact('readwrite',async runs=>{
    const m=checked(await req(runs.get(k)),p,r);
    if(!m.final)throw Error('Cannot archive an unfinalized acquisition');
    if(m.requireReceipt||receipt){
     const manifest=receipt?.tables;
     if(receipt?.runId!==r||receipt.totalRows!==m.cursor||m.ownerProjectId&&receipt.projectId!==m.ownerProjectId||
       !Array.isArray(manifest)||manifest.length!==artifactIds.length||
       manifest.some((t,i)=>t?.id!==artifactIds[i]||!Number.isSafeInteger(t.rows)||t.rows<1))
      throw Error('Incomplete or mismatched archive receipt');
    }
    if(m.archived){
     if(JSON.stringify(m.artifactIds)!==JSON.stringify(artifactIds)||JSON.stringify(m.receipt)!==JSON.stringify(receipt))throw Error('Conflicting archive receipt');
     return m;
    }
    const next={...m,archived:true,artifactIds:clone(artifactIds),...(receipt?{receipt:clone(receipt)}:{}),archivedAt:new Date().toISOString()};
    await req(runs.put(next));return next;
   });
  }
  // Zero actual rows are not a fabricated measurement table. Persist a
  // separate exact owner/final-state receipt only for a finalized empty run
  // with software shutdown commands accepted or no output ever started.
  async function markEmptyTerminal(p,r,proof){
   const k=key(p,r);
   if(!proof||Object.keys(proof).length!==5||proof.runId!==r||!id(proof.projectId)||proof.totalRows!==0||
     !['completed','stopped','failed'].includes(proof.state)||!['commands-sent','not-started'].includes(proof.shutdown))
    throw Error('Verified empty terminal receipt required');
   return transact('readwrite',async(runs,chunks)=>{
    const m=checked(await req(runs.get(k)),p,r);
    if(!m.requireReceipt||m.ownerProjectId!==proof.projectId||m.cursor!==0||m.chunkCount!==0||
      !m.final||m.final.totalRows!==0||m.final.state!==proof.state||m.final.shutdown!==proof.shutdown||
      (await req(chunks.index('run').getAll(k))).length!==0)throw Error('Incomplete or mismatched empty terminal receipt');
    if(m.archived){
     if(JSON.stringify(m.artifactIds)!=='[]'||JSON.stringify(m.emptyTerminalReceipt)!==JSON.stringify(proof))
      throw Error('Conflicting empty terminal receipt');
     return m;
    }
    const next={...m,archived:true,artifactIds:[],emptyTerminalReceipt:clone(proof),archivedAt:new Date().toISOString()};
    await req(runs.put(next));return next;
   });
  }
  // R-20261211-008: archived runs are receipts for data already in a project; drop those archived before
  // the cutoff (manifest and chunks in one transaction) so the device store does not grow without end.
  async function pruneArchived(p,beforeMs){if(!id(p)||!Number.isFinite(beforeMs))throw Error('Stable project ID and cutoff required');return transact('readwrite',async(runs,chunks)=>{let removed=0;for(const m of await req(runs.index('project').getAll(p))){const at=Date.parse(m.archivedAt||'');if(!m.archived||!Number.isFinite(at)||at>=beforeMs)continue;for(const c of await req(chunks.index('run').getAll([p,m.runId])))await req(chunks.delete([p,m.runId,c.from]));await req(runs.delete([p,m.runId]));removed++;}return removed;});}
  return Object.freeze({begin,append,finalize,recover,listPending,markArchived,markEmptyTerminal,pruneArchived,close:()=>db.close()});
 }
 // Bridge reads only committed runner rows (not liveRows/previewRows). Calls
 // are coalesced; persistence never controls the instrument's timing loop.
 function createBatchPump(journal,meta,read){
  let cursor=0,dirty=false,closed=false,failure=null,task=null;
  let initialized=Promise.resolve().then(()=>journal.begin(meta));initialized.catch(e=>{failure=e;});
  const drain=async()=>{await initialized;do{dirty=false;for(;;){const b=read(cursor);if(!b||!Array.isArray(b.rows)||b.totalRows<cursor)throw Error('Invalid runner cursor');if(!b.rows.length){if(b.totalRows!==cursor)throw Error('Missing committed runner rows');break;}if(b.nextCursor!==cursor+b.rows.length||b.nextCursor>b.totalRows)throw Error('Invalid runner batch');await journal.append(meta.projectId,meta.runId,cursor,b.rows);cursor=b.nextCursor;}}while(dirty);};
  function kick(){if(closed||failure)return;dirty=true;if(!task){task=drain().catch(e=>{failure=e;}).finally(()=>{task=null;if(dirty&&!closed&&!failure)kick();});}}
  async function finish(final){closed=true;try{if(task)await task;if(failure)throw failure;await drain();if(cursor!==final.totalRows)throw Error('Uncommitted acquisition rows');return await journal.finalize(meta.projectId,meta.runId,final);}catch(e){failure=e;throw e;}}
  return Object.freeze({kick,finish,status:()=>({cursor,error:failure?String(failure.message||failure):'',closed})});
 }
 const api=Object.freeze({openChunkJournal,createBatchPump,schema});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','acquisitionChunks',api,{replace:true});
})();

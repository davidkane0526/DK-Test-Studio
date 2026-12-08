/* DKTS raw acquisition journal. Storage is injected; no UI or hardware access. */
'use strict';
(() => {
 const schema='dkts.raw-acquisition-journal.v1';
 const copy=v=>JSON.parse(JSON.stringify(v));
 const validId=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
 const validRow=(r,n)=>r&&r.sequence===n&&Number.isFinite(r.timeS)&&
  ['4200A-KXCI-TI','4200A-KXCI-DO','4200A-KXCI-RD','4200A-KXCI-PMU','4200A-KXCI-SMU-PULSE','4200A-KXCI-SMU-TIMED'].includes(r.source)&&
  typeof r.rawKxciResponse==='string'&&r.rawKxciResponse.length>0&&
  ['complete','partial'].includes(r.measurementCompleteness);
 // Adapter contract: transact(id, update) serializes read/modify/write for one
 // record and resolves ONLY after durable commit; read/list return snapshots.
 // This reference implementation stores one record per run. A production
 // backend should use a manifest + chunk records in a single transaction.
 function createJournal(storage){
  if(!storage||['transact','read','list'].some(k=>typeof storage[k]!=='function'))throw Error('Acquisition journal requires transactional storage');
  const idFor=(projectId,runId)=>{if(!validId(projectId)||!validId(runId))throw Error('Stable project and run IDs required');return JSON.stringify([projectId,runId]);};
  function checked(record,projectId,runId){
   if(!record||record.schema!==schema||record.projectId!==projectId||record.runId!==runId||!Array.isArray(record.batches)||!Number.isSafeInteger(record.cursor)||record.cursor<0)throw Error('Invalid acquisition journal record');
   let cursor=0;
   for(const batch of record.batches){
    if(batch.from!==cursor||!Array.isArray(batch.rows)||!batch.rows.length||batch.rows.some((r,i)=>!validRow(r,cursor+i+1)))throw Error('Corrupt acquisition journal batch');
    cursor+=batch.rows.length;
   }
   if(record.cursor!==cursor)throw Error('Corrupt acquisition journal cursor');
   return record;
  }
  async function begin({projectId,runId,serial,scope,startedAt}){
   const id=idFor(projectId,runId);
   if(!validId(serial)||typeof startedAt!=='string'||!Number.isFinite(Date.parse(startedAt)))throw Error('Instrument serial and acquisition start time required');
   return storage.transact(id,old=>{
    if(old)throw Error('Run ID already exists');
    return {schema,projectId,runId,serial,scope:copy(scope??null),startedAt,cursor:0,batches:[],final:null,archived:false};
   });
  }
  async function append(projectId,runId,from,rows){
   const id=idFor(projectId,runId);
   if(!Number.isSafeInteger(from)||from<0||!Array.isArray(rows)||!rows.length||rows.length>250||rows.some((r,i)=>!validRow(r,from+i+1)))throw Error('Invalid raw acquisition batch');
   const snapshot=copy(rows);
   return storage.transact(id,old=>{
    const r=checked(old,projectId,runId);
    // Accept an exact replay of a committed batch, but never overwrite data.
    if(from<r.cursor){const prev=r.batches.find(b=>b.from===from);if(prev&&JSON.stringify(prev.rows)===JSON.stringify(snapshot))return r;throw Error('Conflicting acquisition replay');}
    if(r.final||r.archived)throw Error('Cannot append to finalized acquisition');
    if(from!==r.cursor)throw Error('Acquisition cursor gap');
    return {...r,cursor:from+snapshot.length,batches:[...r.batches,{from,rows:snapshot}]};
   });
  }
  async function finalize(projectId,runId,final){
   const id=idFor(projectId,runId);
   if(!final||!['completed','stopped','failed','interrupted'].includes(final.state)||!['commands-sent','not-started','unconfirmed','unknown'].includes(final.shutdown)||!Number.isSafeInteger(final.totalRows)||final.totalRows<0)throw Error('Invalid acquisition final state');
   const snapshot=copy(final);
   return storage.transact(id,old=>{
    const r=checked(old,projectId,runId);
    if(r.final){if(JSON.stringify(r.final)===JSON.stringify(snapshot))return r;throw Error('Conflicting final state');}
    if(r.cursor!==snapshot.totalRows)throw Error('Uncommitted acquisition rows');
    return {...r,final:snapshot};
   });
  }
  async function recover(projectId,runId){
   const r=checked(await storage.read(idFor(projectId,runId)),projectId,runId);
   // Interrupted acquisition does not imply the output was shut down.
   return {...copy(r),rows:r.batches.flatMap(b=>copy(b.rows)),recoveryState:r.final?.state??'interrupted',shutdown:r.final?.shutdown??'unknown'};
  }
  async function listPending(projectId){
   if(!validId(projectId))throw Error('Stable project ID required');
   const all=await storage.list();
   return all.filter(r=>r.projectId===projectId&&!r.archived).map(r=>{checked(r,projectId,r.runId);return {projectId,runId:r.runId,cursor:r.cursor,final:copy(r.final)};});
  }
  async function markArchived(projectId,runId,artifactIds){
   if(!Array.isArray(artifactIds)||!artifactIds.length||artifactIds.some(x=>!validId(x)))throw Error('Verified artifact IDs required');
   const id=idFor(projectId,runId);
   return storage.transact(id,old=>{
    const r=checked(old,projectId,runId);
    if(!r.final)throw Error('Cannot archive an unfinalized acquisition');
    // Keep the raw journal; archive is a receipt, not a delete operation.
    if(r.archived&&JSON.stringify(r.artifactIds)!==JSON.stringify(artifactIds))throw Error('Conflicting archive receipt');
    return {...r,archived:true,artifactIds:copy(artifactIds)};
   });
  }
  return Object.freeze({begin,append,finalize,recover,listPending,markArchived});
 }
 const api=Object.freeze({createJournal,schema});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','acquisitionJournal',api,{replace:true});
})();

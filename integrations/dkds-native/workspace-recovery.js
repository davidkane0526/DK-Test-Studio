/* DKTS workspace recovery (R-20261201-006): what is kept for a 4200A project.
   The storage and the restore rules come from the host (ctx.recovery). */
'use strict';
(() => {
 const SCHEMA='dkts.workspace-recovery.v1';
 const validResult=result=>Array.isArray(result?.rows)&&result.rows.length>0;
 // Core's v1 recovery transport persists its `state` document unchanged.
 // Carry the optional, independent project slice inside that document rather
 // than adding a top-level field that older Core silently drops. The DKTS
 // model never consumes it as test settings. No raw table or live grant here.
 const AI_KEY='__dktsAiWorkflowRecoveryV1';
 const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
 function snapshotWithWorkflow(snapshot,slice){
  const {[AI_KEY]:_old,...settings}=snapshot.state;
  if(slice===null||slice===undefined)return {...snapshot,state:settings};
  if(typeof snapshot.projectId!=='string'||!snapshot.projectId.trim())throw Error('Workflow recovery requires original project identity');
  return {...snapshot,state:{...settings,[AI_KEY]:{schema:1,projectId:snapshot.projectId,slice}}};
 }
 function splitWorkflowSnapshot(saved){
  if(!saved?.state||typeof saved.state!=='object')throw Error('Invalid recovery snapshot');
  const {[AI_KEY]:record,...settings}=saved.state;
  if(!own(saved.state,AI_KEY))return {settings,workflow:null}; // legacy bytes unchanged
  if(!record||record.schema!==1||typeof saved.projectId!=='string'||!saved.projectId.trim()||
    record.projectId!==saved.projectId||Object.keys(record).length!==3||!own(record,'slice')||
    !record.slice||typeof record.slice!=='object'||Array.isArray(record.slice))throw Error('Invalid original workflow recovery receipt');
  return {settings,workflow:record.slice};
 }

 // R-20261209-041: a project closed without saving must not come back, but the
 // records of the projects still open must stay. Only the snapshot points at the
 // closed project: replace it with the open one, or drop it when nothing is open.
 // Its runs become unreferenced; load() skips them and prune() expires them.
 async function forgetProject(recovery,storage,current){
  if(current){await recovery.saveSnapshot(current);await recovery.prune();}
  else if(typeof recovery.forgetSnapshot==='function')await recovery.forgetSnapshot();
  else await storage.delete('snapshot');
 }

 // The user may reopen a saved project on another tab. Only projectId is durable;
 // the tab/history check is a local guard against a switch while awaiting I/O.
 function owner(project){
  const p=project?.current?.();
  return {projectId:typeof p?.projectId==='string'?p.projectId:'',tabId:p?.id,history:p?.history};
 }
 function current(project,expected){
  const p=owner(project);
  return p.projectId===expected.projectId&&p.tabId===expected.tabId&&(!expected.history||p.history===expected.history);
 }
 function pendingHere(run,status,sessionRuns){
  // The internal runner ID (e.g. kxci-1) is NOT the journal's run ID.
  return !run.archived&&run.cursor>0&&run.runId!==status?.runId&&!sessionRuns.has(run.runId);
 }
 function recoveredResult(run){
  const final=run.final,{stageScopes,...scope}=run.scope||{};
  let stageResults=final?.stageResults;
  if(scope.routineSequence){
   // Never reconstruct a lost stage from a currently edited or unrelated page.
   const stages=new Map((stageResults||[]).map(s=>[s.routineCycle+':'+s.stageIndex,s]));
   for(const row of run.rows){
    const key=row.routineCycle+':'+row.stageIndex;
    if(stages.has(key))continue;
    const s=stageScopes?.[row.stageIndex-1];
    if(s&&s.pageId!==row.pageId)throw Error('Journal stage belongs to a different page');
    stages.set(key,{...s,routineCycle:row.routineCycle,stageIndex:row.stageIndex,pageId:row.pageId,
     routineId:s?.routineId||scope.routineId,pageName:s?.pageName||row.pageId,state:'interrupted'});
   }
   stageResults=[...stages.values()];
  }
  return {runId:run.runId,rows:run.rows,serial:run.serial,startedAt:run.startedAt,finishedAt:final?.finishedAt||'',
   runState:final?.state||'interrupted',scope,source:run.source,stageResults,recovered:true,
   ...(final?.benchEvidence?{benchRunId:run.runId,benchEvidence:final.benchEvidence}:{})};
 }
 function receipt(ctx,result,published){
  if(published?.errors?.length)throw Error(published.errors.join('；'));
  const tables=published?.artifacts||[published],base='dkts:kxci:'+result.runId;
  if(!tables.length||!validResult(result)||published?.rows!==result.rows.length)throw Error('Incomplete measurement publication');
  const seen=new Set(),verified=[];
  for(const table of tables){
   const id=table?.artifactId;
   if(typeof id!=='string'||(id!==base&&!id.startsWith(base+'-'))||seen.has(id)||!Number.isSafeInteger(table.rows)||table.rows<1)throw Error('Invalid measurement table receipt');
   const meta=ctx.data.artifacts.listMetadata({id}).find(m=>m.id===id);
   if(meta?.kind!=='data.table'||meta.rowCount!==table.rows||meta.metadata?.instrumentSerial!==result.serial||
     meta.metadata?.acquisition?.runId!==id.slice('dkts:kxci:'.length)||
     meta.metadata?.acquisition?.timestamp!==result.startedAt)throw Error('Missing or conflicting measurement table: '+id);
   verified.push({id,rows:table.rows});seen.add(id);
  }
  // A time-event table can cover the entire grid even when another child is
  // missing. Verify each populated event against the recorded grid instead
  // of treating the sum of overlapping event rows as the raw sample count.
  const remaining=new Map(verified.map(t=>[t.id,t.rows]));
  let expected=result.rows.length;
  const multiple=s=>Array.isArray(s?.timeEvents)&&s.timeEvents.length>1;
  function checkEvents(scope,prefix,n){
   const grid=scope.timeEventGrid;
   if(!Number.isSafeInteger(grid)||grid<1)throw Error('Invalid time event grid');
   expected-=n;
   for(const [i,{offset,stride,points}] of scope.timeEvents.entries()){
    if(![offset,stride,points].every(Number.isSafeInteger)||offset<0||stride<1||points<1)throw Error('Invalid time event');
    const count=size=>Math.min(points,Math.max(0,Math.ceil((size-offset)/stride)));
    const rows=Math.floor(n/grid)*count(grid)+count(n%grid);
    if(!rows)continue; // stopped before the first sample for this event
    const id=prefix+'-e'+(i+1);
    if(remaining.get(id)!==rows)throw Error('Incomplete measurement table set: '+id);
    remaining.delete(id);
   }
  }
  if(multiple(result.scope))checkEvents(result.scope,base,expected);
  else if(result.scope?.routineSequence&&result.stageResults?.some(multiple)){
   const counts=new Map();
   for(const row of result.rows){
    const key=row.routineCycle+':'+row.stageIndex;
    counts.set(key,(counts.get(key)||0)+1);
   }
   for(const s of result.stageResults)if(multiple(s))checkEvents(s,base+'-c'+s.routineCycle+'-s'+s.stageIndex,
    counts.get(s.routineCycle+':'+s.stageIndex)||0);
  }
  if([...remaining.values()].reduce((n,rows)=>n+rows,0)!==expected)throw Error('Incomplete measurement table set');
  return {artifactIds:[...seen],tables:verified};
 }
 // Assemble all tables with the real publisher before touching Data Center. A
 // stage error, same-ID conflict, partial table or cancellation cannot replace
 // an existing measurement. A retry writes only missing child tables.
 function restoreTables(ctx,data,result,{write=false,kind,expectedArtifactIds,checkCurrent=()=>{},streamReadOnly=false}={}){
  const tables=new Map(),missing=[],paired=data.pairedRunId?.(result.runId)===true;
  const target=paired?data.appendOnlyContext(ctx,()=>{checkCurrent();return true;}):ctx;
  // Private original-archive verification uses the exact same publisher and
  // paired comparator but does not retain every full re-created DataTable
  // simultaneously. Only this explicitly read-only paired path compares at
  // creation time. Ordinary restore/import/write behavior stays unchanged.
  const streaming=streamReadOnly===true&&write===false&&paired;
  const stage={data:{model:ctx.data.model,artifacts:{publish(table){
   if(tables.has(table.id))throw Error('Duplicate recovery table: '+table.id);
   if(streaming){
    checkCurrent();
    const existing=ctx.data.artifacts.get(table.id);
    if(!existing)missing.push(table.id);
    else if(!data.sameAppendArtifact(existing,table))throw Error('Conflicting existing paired measurement; kept journal: '+table.id);
    tables.set(table.id,{rowCount:table.rowCount});
   }else tables.set(table.id,table);
   return {changed:false};
  }}}};
  const published=(kind==='sequence'||!kind&&result.scope?.routineSequence?data.publishSequence:data.publishRun)(stage,{...result,capture:false});
  if(published?.errors?.length)throw Error(published.errors.join('；'));
  const children=published?.artifacts||[published];
  if(!tables.size||tables.size!==children.length||children.some(a=>tables.get(a.artifactId)?.rowCount!==a.rows))throw Error('Incomplete recovery table set');
  if(expectedArtifactIds&&(new Set(expectedArtifactIds).size!==tables.size||expectedArtifactIds.some(id=>!tables.has(id))))
   throw Error('Recovery publication does not match its saved artifacts');
  if(streaming){
   if(missing.length)return null;
   checkCurrent();receipt(ctx,result,published);
   return {published,inserted:0};
  }

  for(const [id,table] of tables){
   const existing=ctx.data.artifacts.get(id);
   if(!existing){missing.push(table);continue;}
   const same=paired?data.sameAppendArtifact(existing,table):existing.rowCount===table.rowCount&&existing.metadata?.instrumentSerial===result.serial&&
    existing.metadata?.acquisition?.timestamp===result.startedAt&&existing.metadata?.acquisition?.runId===table.metadata?.acquisition?.runId&&
    existing.metadata?.dktsPmuRaw===table.metadata?.dktsPmuRaw&&
    JSON.stringify(existing.metadata?.dktsOmittedColumns)===JSON.stringify(table.metadata?.dktsOmittedColumns)&&
    table.columns.every(col=>{
     const found=existing.columns?.find(c=>c.key===col.key);
     return found&&found.unit===col.unit&&found.dtype===col.dtype&&found.values.length===col.values.length&&
      col.values.every((v,i)=>Object.is(v,found.values[i]));
    });
   if(!same)throw Error('Conflicting existing measurement; kept journal: '+id);
  }
  if(missing.length&&!write)return null;
  for(const table of missing){checkCurrent();target.data.artifacts.publish(table);}
  checkCurrent();receipt(ctx,result,published);
  return {published,inserted:missing.length};
 }
 // Exact comparison is intentional: a short fingerprint alone is not
 // enough to skip a same-ID table or bench annotation with different contents.
 function sameArtifact(a,b,root=true){
  if(Object.is(a,b))return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  if(Array.isArray(a)||ArrayBuffer.isView(a)||Array.isArray(b)||ArrayBuffer.isView(b)){
   return (Array.isArray(a)||ArrayBuffer.isView(a))&&(Array.isArray(b)||ArrayBuffer.isView(b))&&
    a.length===b.length&&Array.prototype.every.call(a,(value,i)=>sameArtifact(value,b[i],false));
  }
  const keys=o=>Object.keys(o).filter(k=>!root||!['createdAt','updatedAt'].includes(k)).sort();
  const ak=keys(a),bk=keys(b);
  return ak.length===bk.length&&ak.every((key,i)=>key===bk[i]&&sameArtifact(a[key],b[key],false));
 }
 function stageWorkspace(ctx){
  // Never materialize a raw row in the live project before all records,
  // provenance and annotations are ready, or expose it to a regular Save.
  const model=ctx.data.model,prepared=new Map();
  const staged={data:{model,artifacts:{
   get:id=>prepared.get(id)||null,
   listMetadata:({id}={})=>id?[prepared.get(id)].filter(Boolean):[...prepared.values()],
   publish(artifact){
    const previous=prepared.get(artifact.id);
    if(previous){
     if(!sameArtifact(previous,artifact))throw Error('Conflicting staged recovery artifact: '+artifact.id);
     return {changed:false};
    }
    const verified=model.validateArtifact(artifact);
    if(!verified.ok)throw Error(verified.errors.join(' '));
    // The existing publisher creates/normalizes this artifact. Keep the
    // staged object instead of allocating a second store backing/copy.
    prepared.set(artifact.id,artifact);
    return {changed:true};
   },
  }}};
  function commit({check,applyState,rollbackState,withIdentity=fn=>fn()}){
   const artifacts=[...prepared.values()];
   if(typeof ctx.data.artifacts.batch!=='function')throw Error('Recovery requires Core artifact batching');
   return ctx.data.artifacts.batch(live=>{
    check();
    if(!live?.get||!live.add||!live.remove)throw Error('Recovery requires append-only Core artifact access');
    const missing=artifacts.filter(artifact=>{
     const existing=live.get(artifact.id);
     if(!existing)return true;
     if(!sameArtifact(existing,artifact))throw Error('Conflicting existing recovery artifact: '+artifact.id);
     return false;
    });
    return withIdentity(()=>{
    const added=[];
    let patched=false;
    try{
     for(const artifact of missing){
      check();live.add(artifact,{replace:false});added.push(artifact.id);
     }
     check();patched=true;applyState();check();
     return true; // Core batch must not retry a falsy callback outside the batch.
    }catch(error){
     try{if(patched)rollbackState();}finally{
      for(const id of added.reverse())live.remove(id);
     }
     throw error;
    }
    });
   });
  }
  return Object.freeze({staged,commit});
 }
 // Completion is ordered: durable raw publication -> durable referencing
 // snapshot -> journal receipt. Neither a tab switch nor a storage exception
 // can turn a partial publication into a complete one.
 async function persist({ctx,recovery,journal,bucket,origin,result,kind,published,snapshot,interrupted=false}){
  const check=()=>{if(!current(ctx.project,origin))throw Error('Project switched; journal kept');};
  check();
  const proof=receipt(ctx,result,published);
  const {artifactIds}=proof,runId=result.runId,projectId=origin.projectId;
  if(!recovery)throw Error('Workspace recovery unavailable; journal kept');
  await recovery.savePublication({runId,kind,artifactIds,result,projectId});
  check();
  const saved=snapshot();
  if(!saved||saved.projectId!==projectId||!artifactIds.every(id=>saved.artifactIds.includes(id)))throw Error('Incomplete project snapshot; journal kept');
  await recovery.saveSnapshot(saved);
  check();
  if(journal){
   if(interrupted)await journal.finalize(bucket,runId,{state:'interrupted',shutdown:'unknown',totalRows:result.rows.length,finishedAt:'',stageResults:result.stageResults});
   check();
   await journal.markArchived(bucket,runId,artifactIds,{projectId,runId,totalRows:result.rows.length,tables:proof.tables});
  }
  return proof;
 }

 // For a truly empty paired run, the existing strict acquisition journal
 // is the durable terminal evidence: no new table or raw row is invented.
 // Original project must be current at receipt initiation; exact durable
 // owner cannot be swapped across awaiting the transaction.
 async function persistEmptyTerminal({ctx,journal,bucket,origin,runId,state,shutdown}){
  if(!origin?.projectId||!current(ctx.project,origin)||typeof journal?.markEmptyTerminal!=='function')
   throw Error('Original project or terminal journal unavailable');
  const proof={projectId:origin.projectId,runId,totalRows:0,state,shutdown};
  const archived=await journal.markEmptyTerminal(bucket,runId,proof);
  if(!archived?.archived||archived.ownerProjectId!==origin.projectId||
    archived.cursor!==0||JSON.stringify(archived.emptyTerminalReceipt)!==JSON.stringify(proof))
   throw Error('Empty terminal receipt unconfirmed');
  return {artifactIds:[],tables:[]};
 }

 // Undo history lives only in memory. A hot update replaces the page, so the old
 // page leaves its history in this window's session storage and the new page
 // takes it back. It is used only for the exact same project, tab and content.
 const EDITS_KEY='dkts.hot-update.edits.v1',EDITS_LIMIT=3*1024*1024;
 function carryEdits(storage,{projectId,tabId,content,past,future}){
  try{
   storage.removeItem(EDITS_KEY);
   if(!past.length&&!future.length)return true;
   // Keep the nearest steps when the whole history is too large.
   let room=EDITS_LIMIT-content.length;
   const nearest=rows=>{const kept=[];for(const row of [...rows].reverse()){const size=JSON.stringify(row).length;if(size>room)break;room-=size;kept.unshift(row);}return kept;};
   const kept={past:nearest(past),future:nearest(future)};
   storage.setItem(EDITS_KEY,JSON.stringify({projectId,tabId,content,...kept}));
   return kept.past.length===past.length&&kept.future.length===future.length;
  }catch{return false;}
 }
 function carriedEdits(storage,{projectId,tabId,content,validate}){
  try{
   const saved=JSON.parse(storage.getItem(EDITS_KEY)||'null');
   if(!saved||saved.projectId!==projectId||saved.tabId!==tabId||saved.content!==content)return null;
   // A step this version cannot read also makes every older step unreachable.
   const readable=rows=>{const kept=[];for(const row of [...rows].reverse()){try{kept.unshift({...row,state:validate(row.state)});}catch{break;}}return kept;};
   return {past:readable(saved.past),future:readable(saved.future)};
  }catch{return null;}
 }
 const dropCarriedEdits=storage=>{try{storage.removeItem(EDITS_KEY);}catch{}};

 const attach=host=>Object.freeze({SCHEMA,carryEdits,carriedEdits,dropCarriedEdits,forgetProject,owner,current,pendingHere,recoveredResult,restoreTables,stageWorkspace,persist,persistEmptyTerminal,snapshotWithWorkflow,splitWorkflowSnapshot,
  create:(storage,options={})=>host.create(storage,{...options,schema:SCHEMA,validResult}),
  memoryStorage:()=>host.memoryStorage(),
  indexedDbStorage:(factory,name='dkts-workspace-recovery-v1')=>host.indexedDbStorage(factory,name)});
 const api=Object.freeze({attach});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','workspaceRecovery',api,{replace:true});
})();

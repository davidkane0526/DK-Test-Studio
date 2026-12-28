'use strict';
// R-20261211-008: the device journal's lifecycle on a small in-memory IndexedDB stand-in (only the calls
// acquisition-chunks.js makes): begin → append → finalize → recover → archive → prune.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {openChunkJournal}=require('../integrations/dkds-native/acquisition-chunks.js');
function fakeIndexedDb(){
 const stores=new Map();let initialized=false,failPut=false;
 const keyOf=(path,v)=>JSON.stringify(Array.isArray(path)?path.map(k=>v[k]):v[path]);
 const done=(value)=>{const r={};queueMicrotask(()=>{r.result=value;r.onsuccess?.();});return r;};
 const fail=(error)=>{const r={};queueMicrotask(()=>{r.error=error;r.onerror?.();});return r;};
 function storeApi(s,tx){
  const touch=()=>tx.pending++,settle=()=>{tx.pending--;tx.check();};
  const wrap=fn=>{touch();const r=fn();queueMicrotask(()=>queueMicrotask(settle));return r;};
  return {
   get:k=>wrap(()=>done(structuredClone(s.rows.get(JSON.stringify(k))))),
   add:v=>wrap(()=>{const k=keyOf(s.keyPath,v);if(s.rows.has(k))return fail(Error('ConstraintError'));s.rows.set(k,structuredClone(v));return done(k);}),
   put:v=>wrap(()=>{if(failPut){failPut=false;return fail(Error('synthetic strict transaction write error'));}const k=keyOf(s.keyPath,v);s.rows.set(k,structuredClone(v));return done(k);}),
   delete:k=>wrap(()=>{s.rows.delete(JSON.stringify(k));return done(undefined);}),
   index:name=>({getAll:k=>wrap(()=>{const path=s.indexes.get(name);const want=JSON.stringify(k);
    return done([...s.rows.values()].filter(v=>keyOf(path,v)===want).sort((a,b)=>(a.from??0)-(b.from??0)).map(v=>structuredClone(v)));})}),
   createIndex:(name,path)=>{s.indexes.set(name,path);}
  };
 }
 const db={
  createObjectStore:(name,{keyPath})=>{const s={keyPath,rows:new Map(),indexes:new Map()};stores.set(name,s);return storeApi(s,{pending:0,check(){}});},
  transaction:()=>{const tx={pending:0,finished:false,check(){if(!tx.pending&&!tx.finished){tx.finished=true;queueMicrotask(()=>tx.oncomplete?.());}},
   objectStore:name=>storeApi(stores.get(name),tx),abort(){tx.finished=true;queueMicrotask(()=>tx.onabort?.());}};
   queueMicrotask(()=>queueMicrotask(()=>tx.check()));return tx;},
  close(){}
 };
 return {open(){const r={result:db};queueMicrotask(()=>{if(!initialized){initialized=true;r.onupgradeneeded?.();}r.onsuccess?.();});return r;},
  failNextPut(){failPut=true;},
  // Simulate corrupted durable metadata/chunk from an older store only in
  // this disposable fixture; no production path can mutate old measurements.
  tamperRun(p,r,patch){const key=JSON.stringify([p,r]),s=stores.get('runs');s.rows.set(key,{...s.rows.get(key),...patch});},
  tamperChunk(p,r,from,patch){const key=JSON.stringify([p,r,from]),s=stores.get('chunks');s.rows.set(key,{...s.rows.get(key),...patch});}};
}
const row=n=>({sequence:n,timeS:n*0.1,source:'4200A-KXCI-TI',rawKxciResponse:'N1.0E-3',measurementCompleteness:'complete'});
const meta={projectId:'dkts-device',runId:'dkts-kxci-1-1',serial:'4200A-1',startedAt:'2026-12-11T01:00:00Z',projectName:'MOSFET',scope:{pageName:'DC 测试'}};
test('an interrupted run comes back whole, then archives and prunes',async()=>{
 const j=await openChunkJournal(fakeIndexedDb());
 await j.begin(meta);
 await j.append('dkts-device',meta.runId,0,[row(1),row(2)]);
 await j.append('dkts-device',meta.runId,2,[row(3)]);
 const pending=await j.listPending('dkts-device');
 assert.equal(pending.length,1);assert.equal(pending[0].cursor,3);assert.equal(pending[0].projectName,'MOSFET');assert.equal(pending[0].final,null);
 const back=await j.recover('dkts-device',meta.runId);
 assert.deepEqual(back.rows.map(r=>r.sequence),[1,2,3]);
 assert.equal(back.recoveryState,'interrupted');assert.equal(back.shutdown,'unknown');
 await assert.rejects(j.markArchived('dkts-device',meta.runId,['dkts:kxci:x']),/unfinalized/);
 await j.finalize('dkts-device',meta.runId,{state:'interrupted',shutdown:'unknown',totalRows:3,finishedAt:''});
 const archived=await j.markArchived('dkts-device',meta.runId,['dkts:kxci:'+meta.runId]);
 assert.ok(Number.isFinite(Date.parse(archived.archivedAt)));
 assert.equal((await j.listPending('dkts-device')).length,0);
 // Archived just now: kept by a 7-day cutoff, dropped (manifest and chunks) by a cutoff in the future.
 assert.equal(await j.pruneArchived('dkts-device',Date.now()-7*864e5),0);
 assert.equal(await j.pruneArchived('dkts-device',Date.now()+1000),1);
 await assert.rejects(j.recover('dkts-device',meta.runId),/Invalid acquisition manifest/);
});
test('prune never touches a run that is not archived',async()=>{
 const j=await openChunkJournal(fakeIndexedDb());
 await j.begin(meta);await j.append('dkts-device',meta.runId,0,[row(1)]);
 assert.equal(await j.pruneArchived('dkts-device',Date.now()+1000),0);
 assert.equal((await j.recover('dkts-device',meta.runId)).rows.length,1);
});

test('a guarded device journal cannot archive without an exact owner/row/table receipt',async()=>{
 const j=await openChunkJournal(fakeIndexedDb()),p=meta.projectId,r=meta.runId;
 await j.begin({...meta,ownerProjectId:'projectA',requireReceipt:true});
 await j.append(p,r,0,[row(1)]);
 await j.finalize(p,r,{state:'completed',shutdown:'commands-sent',totalRows:1});
 const ids=['dkts:kxci:'+r],proof={runId:r,projectId:'projectA',totalRows:1,tables:[{id:ids[0],rows:1}]};
 await assert.rejects(j.markArchived(p,r,ids),/incomplete/i);
 for(const delta of [{projectId:'projectB'},{totalRows:2},{runId:'other'},{tables:[]},{tables:[{id:'wrong',rows:1}]}])
  await assert.rejects(j.markArchived(p,r,ids,{...proof,...delta}),/mismatched/);
 assert.equal((await j.listPending(p)).length,1);
 const first=await j.markArchived(p,r,ids,proof);
 assert.deepEqual(await j.markArchived(p,r,ids,proof),first);
 await assert.rejects(j.markArchived(p,r,ids,{...proof,tables:[{id:ids[0],rows:2}]}),/Conflicting/);
 assert.equal((await j.listPending(p)).length,0);
});

test('exact empty terminal journal receipt cannot fabricate archive for raw, unknown, unfinalized or other owner',async()=>{
 const j=await openChunkJournal(fakeIndexedDb()),p=meta.projectId,r=meta.runId;
 await j.begin({...meta,ownerProjectId:'projectA',requireReceipt:true});
 const proof={projectId:'projectA',runId:r,totalRows:0,state:'stopped',shutdown:'commands-sent'};
 await assert.rejects(j.markEmptyTerminal(p,r,proof),/mismatched/);
 await j.finalize(p,r,{state:'stopped',shutdown:'commands-sent',totalRows:0});
 for(const delta of [{projectId:'projectB'},{runId:'other'},{totalRows:1},{state:'failed'},{shutdown:'unknown'}])
  await assert.rejects(j.markEmptyTerminal(p,r,{...proof,...delta}),/receipt/);
 await assert.rejects(j.markArchived(p,r,[]),/artifact IDs/);
 const saved=await j.markEmptyTerminal(p,r,proof);
 assert.equal(saved.archived,true);assert.deepEqual(saved.artifactIds,[]);assert.deepEqual(saved.emptyTerminalReceipt,proof);
 assert.deepEqual(await j.markEmptyTerminal(p,r,proof),saved);
 assert.equal((await j.listPending(p)).length,0);
 for(const [id,rows,shutdown] of [['raw',1,'commands-sent'],['unknown',0,'unknown']]){
  await j.begin({...meta,runId:id,ownerProjectId:'projectA',requireReceipt:true});
  if(rows)await j.append(p,id,0,[row(1)]);
  await j.finalize(p,id,{state:'stopped',shutdown,totalRows:rows});
  await assert.rejects(j.markEmptyTerminal(p,id,{...proof,runId:id}),/mismatched/);
  assert.equal((await j.recover(p,id)).rows.length,rows);
 }
 assert.equal((await j.listPending(p)).length,2);
});

const pairedId=n=>'dkts-routine-paired-'+n.toString(16).padStart(32,'1');
async function archivedPaired(j,r,{owner='projectA',rows=3,state='completed',shutdown='commands-sent'}={}){
 const p=meta.projectId,artifactIds=rows?['dkts:kxci:'+r]:[];
 await j.begin({...meta,runId:r,ownerProjectId:owner,requireReceipt:true});
 if(rows)await j.append(p,r,0,Array.from({length:rows},(_,i)=>row(i+1)));
 await j.finalize(p,r,{state,shutdown,totalRows:rows});
 if(rows)await j.markArchived(p,r,artifactIds,{runId:r,projectId:owner,totalRows:rows,tables:[{id:artifactIds[0],rows}]});
 else await j.markEmptyTerminal(p,r,{projectId:owner,runId:r,totalRows:0,state,shutdown});
 return {runId:r,projectId:owner,rows,artifactIds,state,shutdown};
}
test('an archived paired stable run must survive a seven-day prune until its native archive ACK',async()=>{
 const j=await openChunkJournal(fakeIndexedDb()),p=meta.projectId,r=pairedId(1);
 await archivedPaired(j,r);
 const before=await j.recover(p,r);
 assert.equal(await j.pruneArchived(p,Date.now()+8*864e5),0);
 assert.deepEqual(await j.recover(p,r),before);
});


test('paired ACK requires exact stable run/current archive owner/size/artifacts/terminal and preserves raw; ordinary prune unchanged',async()=>{
 const db=fakeIndexedDb(),j=await openChunkJournal(db),p=meta.projectId,r=pairedId(2),missing=pairedId(3),zero=pairedId(4);
 const proof=await archivedPaired(j,r),left=await archivedPaired(j,missing),empty=await archivedPaired(j,zero,{rows:0,state:'stopped',shutdown:'not-started'});
 const before=await j.recover(p,r),unacknowledged=await j.recover(p,missing),emptyBefore=await j.recover(p,zero);
 // Same-cutoff ordinary archives continue their original behavior.
 await j.begin(meta);await j.append(p,meta.runId,0,[row(1)]);await j.finalize(p,meta.runId,{state:'completed',shutdown:'commands-sent',totalRows:1});
 await j.markArchived(p,meta.runId,['legacy-table']);
 assert.equal(await j.pruneArchived(p,Date.now()+8*864e5),1);
 await assert.rejects(j.recover(p,meta.runId),/Invalid acquisition manifest/);
 for(const delta of [{runId:missing},{projectId:'projectB'},{rows:2},{artifactIds:['other']},{state:'stopped'},{shutdown:'unknown'},{shutdown:'not-started'},{extra:true}]){
  await assert.rejects(j.markPairedArchiveAcknowledged(p,r,{...proof,...delta}),/receipt|ACK/i);
 }
 assert.deepEqual(await j.recover(p,r),before);
 assert.equal(await j.markPairedArchiveAcknowledged(p,r,proof),true);
 assert.equal(await j.markPairedArchiveAcknowledged(p,r,{shutdown:proof.shutdown,state:proof.state,artifactIds:proof.artifactIds,rows:proof.rows,projectId:proof.projectId,runId:proof.runId}),true);
 assert.equal(await j.markPairedArchiveAcknowledged(p,zero,empty),true);
 const acked=await j.recover(p,r),ackedEmpty=await j.recover(p,zero);
 assert.deepEqual(acked.pairedNativeArchiveAck,{schema:'dkts.paired-native-archive-ack.v1',...proof});
 const {pairedNativeArchiveAck:ack,...unchanged}=acked;assert.deepEqual(unchanged,before);
 const {pairedNativeArchiveAck:emptyAck,...unchangedEmpty}=ackedEmpty;assert.deepEqual(unchangedEmpty,emptyBefore);
 j.close();const reopened=await openChunkJournal(db);
 assert.deepEqual(await reopened.recover(p,r),acked);
 assert.deepEqual(await reopened.recover(p,zero),ackedEmpty);
 // Normal recent retention, then the same established cutoff only for exact ACK.
 assert.equal(await reopened.pruneArchived(p,Date.now()-7*864e5),0);
 assert.equal(await reopened.pruneArchived(p,Date.now()+8*864e5),2);
 await assert.rejects(reopened.recover(p,r),/Invalid acquisition manifest/);await assert.rejects(reopened.recover(p,zero),/Invalid acquisition manifest/);
 assert.deepEqual(await reopened.recover(p,missing),unacknowledged);
 assert.equal(left.runId,missing);
});

test('failed ACK write, invalid stable ID, legacy paired prefix, unknown shutdown and corrupt stored marker/chunk stay retained',async()=>{
 const db=fakeIndexedDb(),j=await openChunkJournal(db),p=meta.projectId;
 const r=pairedId(5),proof=await archivedPaired(j,r),before=await j.recover(p,r);
 db.failNextPut();await assert.rejects(j.markPairedArchiveAcknowledged(p,r,proof),/synthetic strict transaction write error/);
 j.close();const reopened=await openChunkJournal(db);
 assert.deepEqual(await reopened.recover(p,r),before,'failed ACK not durable');
 const badIds=['dkts-routine-paired-malformed','dkts-routine-paired-'+'0'.repeat(32)];
 for(const id of badIds){const value=await archivedPaired(reopened,id);await assert.rejects(reopened.markPairedArchiveAcknowledged(p,id,value),/ACK/i);}
 const unknown=pairedId(6),unknownProof=await archivedPaired(reopened,unknown,{shutdown:'unknown'});
 await assert.rejects(reopened.markPairedArchiveAcknowledged(p,unknown,unknownProof),/ACK/i);
 const weak=pairedId(7),weakProof=await archivedPaired(reopened,weak);
 assert.equal(await reopened.markPairedArchiveAcknowledged(p,weak,weakProof),true);
 db.tamperRun(p,weak,{pairedNativeArchiveAck:{schema:'dkts.paired-native-archive-ack.v1',...weakProof,projectId:'projectB'}});
 const damaged=pairedId(8),damagedProof=await archivedPaired(reopened,damaged);
 assert.equal(await reopened.markPairedArchiveAcknowledged(p,damaged,damagedProof),true);
 db.tamperChunk(p,damaged,0,{rows:[row(1)]});
 await assert.rejects(reopened.recover(p,damaged),/Corrupt/);
 await assert.rejects(reopened.begin({...meta,runId:pairedId(9),pairedNativeArchiveAck:{schema:'dkts.paired-native-archive-ack.v1',...before}}),/Invalid acquisition identity/);
 assert.equal(await reopened.pruneArchived(p,Date.now()+8*864e5),0);
 assert.deepEqual(await reopened.recover(p,r),before);
 for(const id of [...badIds,unknown,weak])assert.equal((await reopened.recover(p,id)).rows.length,3);
 await assert.rejects(reopened.recover(p,damaged),/Corrupt acquisition cursor/,'corrupt remains present, not deleted');
});

test('paired long routine archive exact ordered child IDs and complete table partition have no arbitrary table-count limit',async()=>{
 const j=await openChunkJournal(fakeIndexedDb()),p=meta.projectId;
 async function many(r,tableCount,short=false){
  const artifactIds=Array.from({length:tableCount},(_,i)=>'dkts:kxci:'+r+'-c'+(i+1)+'-s1');
  await j.begin({...meta,runId:r,ownerProjectId:'projectA',requireReceipt:true});
  await j.append(p,r,0,Array.from({length:tableCount},(_,i)=>row(i+1)));
  await j.finalize(p,r,{state:'completed',shutdown:'commands-sent',totalRows:tableCount});
  await j.markArchived(p,r,artifactIds,{projectId:'projectA',runId:r,totalRows:tableCount,
   tables:artifactIds.map((id,i)=>({id,rows:short&&i===0?2:1}))});
  return {runId:r,projectId:'projectA',rows:tableCount,artifactIds,state:'completed',shutdown:'commands-sent'};
 }
 const long=await many(pairedId(11),137),bad=await many(pairedId(12),137,true);
 await assert.rejects(j.markPairedArchiveAcknowledged(p,long.runId,{...long,artifactIds:[...long.artifactIds].reverse()}),/mismatch/);
 await assert.rejects(j.markPairedArchiveAcknowledged(p,bad.runId,bad),/mismatch/,'table sum differs from exact raw row count');
 assert.equal(await j.markPairedArchiveAcknowledged(p,long.runId,long),true);
 assert.equal((await j.recover(p,long.runId)).pairedNativeArchiveAck.artifactIds.length,137);
 assert.equal((await j.recover(p,bad.runId)).pairedNativeArchiveAck,undefined);
 assert.equal(await j.pruneArchived(p,Date.now()+8*864e5),1);
 assert.equal((await j.recover(p,bad.runId)).rows.length,137);
});

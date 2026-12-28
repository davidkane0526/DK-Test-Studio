'use strict';
// R-20261211-008: the device journal's lifecycle on a small in-memory IndexedDB stand-in (only the calls
// acquisition-chunks.js makes): begin → append → finalize → recover → archive → prune.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {openChunkJournal}=require('../integrations/dkds-native/acquisition-chunks.js');
function fakeIndexedDb(){
 const stores=new Map();
 const keyOf=(path,v)=>JSON.stringify(Array.isArray(path)?path.map(k=>v[k]):v[path]);
 const done=(value)=>{const r={};queueMicrotask(()=>{r.result=value;r.onsuccess?.();});return r;};
 const fail=(error)=>{const r={};queueMicrotask(()=>{r.error=error;r.onerror?.();});return r;};
 function storeApi(s,tx){
  const touch=()=>tx.pending++,settle=()=>{tx.pending--;tx.check();};
  const wrap=fn=>{touch();const r=fn();queueMicrotask(()=>queueMicrotask(settle));return r;};
  return {
   get:k=>wrap(()=>done(structuredClone(s.rows.get(JSON.stringify(k))))),
   add:v=>wrap(()=>{const k=keyOf(s.keyPath,v);if(s.rows.has(k))return fail(Error('ConstraintError'));s.rows.set(k,structuredClone(v));return done(k);}),
   put:v=>wrap(()=>{const k=keyOf(s.keyPath,v);s.rows.set(k,structuredClone(v));return done(k);}),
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
 return {open(){const r={result:db};queueMicrotask(()=>{r.onupgradeneeded?.();r.onsuccess?.();});return r;}};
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

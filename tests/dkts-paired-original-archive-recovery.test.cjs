'use strict';
// Exact product DataStore, measurement publisher and archive verifier. All
// records are synthetic. No network, actual instrument, project or writes
// from the verifier itself. Real browser IDB is checked separately.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{webcrypto}=require('node:crypto');
const base=path.join(__dirname,'../integrations/dkds-native'),pin=require('../tools/dkds-source.cjs');
const recovery=require(base+'/workspace-recovery.js').attach(require(pin.file('src/core/project/recovery-runtime.js')));
const {createOriginalArchiveVerifier,bindOriginalArchiveRecovery}=require(base+'/paired-archive-recovery.js');
let data;
const window={DKDSPluginModules:{define:(owner,name,api)=>{if(name==='measurementData')data=api;}}};
const sandbox=vm.createContext({window,console,structuredClone});
for(const f of [pin.file('src/core/data/model.js'),base+'/measurement-data.js'])vm.runInContext(fs.readFileSync(f,'utf8'),sandbox,{filename:f});
const model=window.DKDSData,stamp='2026-12-28T05:30:00.000Z',runId='dkts-routine-paired-'+'9'.repeat(32),projectId='durable-original',bucket='dkts-device';
const plain=x=>JSON.parse(JSON.stringify(x)),defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
function fixture({stageCount=2,points=3,recovered=false,empty=false,cryptoImpl=webcrypto}={}){
 const project={id:'tab-a',projectId,history:{}},other={id:'tab-b',projectId:'foreign',history:{}};
 let active=project,ownerEpoch=0,reads=0,deny=false,digestReads=0;
 const listeners=new Set(),rawRows=[],stages=[];
 for(let cycle=1;!empty&&cycle<=stageCount;cycle++){
  stages.push({routineId:'routine-a',pageId:'page-a',pageKind:'dc',pageName:'DC Original',settings:{kind:'dc',name:'fixed'},routineCycle:cycle,stageIndex:1,
    state:'completed',shutdown:'commands-sent',rows:points,savedColumns:['timeS','drainCurrentA','drainVoltageV','rawKxciResponse','point']});
  for(let i=1;i<=points;i++)rawRows.push({routineId:'routine-a',pageId:'page-a',routineCycle:cycle,stageIndex:1,stageSequence:i,
    sequence:rawRows.length+1,timeS:(rawRows.length+1)/1000,source:'4200A-KXCI-TI',rawKxciResponse:'NAI'+(i*1e-6),
    measurementCompleteness:'complete',drainCurrentA:i*1e-6,drainVoltageV:.1*i});
 }
 const run={schema:'dkts.raw-acquisition-chunks.v1',runId,projectId:bucket,ownerProjectId:projectId,requireReceipt:true,serial:'fixture',
  source:{name:'KI4200A fixture',model:'KI4200A',serial:'fixture',firmware:'fixture',transport:'KXCI TCP'},
  scope:{routineSequence:true,routineId:'routine-a',stageScopes:stages.slice(0,1).map(x=>({...x}))},startedAt:stamp,
  cursor:rawRows.length,chunkCount:Math.ceil(rawRows.length/250),rows:rawRows,chunkRanges:[],
  final:{state:empty?'stopped':'completed',shutdown:empty?'not-started':'commands-sent',finishedAt:stamp,totalRows:rawRows.length,stageResults:stages},
  archived:true,archivedAt:stamp,recoveryState:empty?'stopped':'completed',shutdown:empty?'not-started':'commands-sent',artifactIds:[]};
 for(let from=0;from<rawRows.length;from+=250)run.chunkRanges.push({from,count:Math.min(250,rawRows.length-from)});
 const artifacts=model.createStore(),ctx={data:{model,artifacts},project:{current:()=>active,capture:()=>{if(deny)throw Error('verifier capture forbidden');}},
  runtime:{hotUpdateStaged:false},events:{on:(name,fn)=>{assert.equal(name,'project:restored');listeners.add(fn);return ()=>listeners.delete(fn);}}};
 if(empty)run.emptyTerminalReceipt={projectId,runId,totalRows:0,state:'stopped',shutdown:'not-started'};
 else{
  const result=recovery.recoveredResult(run);result.recovered=recovered;
  const published=data.publishSequence(ctx,{...result,capture:false});
  assert.deepEqual(plain(published.errors),[]);run.artifactIds=plain(published.artifacts.map(a=>a.artifactId));
  run.receipt={projectId,runId,totalRows:rawRows.length,tables:plain(published.artifacts.map(a=>({id:a.artifactId,rows:a.rows})))};
 }
 // No mutation API may be invoked by this verifier, regardless of input.
 const readOnly=Object.create(artifacts);
 for(const name of ['publish','upsert','remove','add','clear','batch'])Object.defineProperty(readOnly,name,{value:()=>{throw Error('Read-only verifier forbids '+name);}});
 ctx.data={model,artifacts:readOnly};deny=true;
 const journal={async recover(p,r,options){reads++;assert.equal(p,bucket);assert.equal(r,runId);assert.deepEqual(options,{includeChunkRanges:true});return structuredClone(run);}};
 const verifier=createOriginalArchiveVerifier({ctx,journal,bucket,data,recovery,cryptoImpl});
 const currentOwner=()=>{const epoch=ownerEpoch;return {projectId,tabId:project.id,history:project.history,stillCurrent:()=>ownerEpoch===epoch};};
 const verify=(request={runId},owner=currentOwner())=>verifier(request,owner);
 const switchProject=p=>{active=p;ownerEpoch++;for(const fn of listeners)fn();};
 return {project,other,run,artifacts,ctx,journal,verifier,verify,currentOwner,listeners,switchProject,reads:()=>reads,digestReads:()=>digestReads};
}
const keys=['schema','runId','projectId','rows','state','shutdown','artifactCount','proofDigest'];
function valid(proof,run){
 assert.ok(proof);assert.deepEqual(Object.keys(proof),keys);assert.equal(proof.schema,1);assert.equal(proof.runId,runId);assert.equal(proof.projectId,projectId);
 assert.equal(proof.rows,run.cursor);assert.equal(proof.state,run.final.state);assert.equal(proof.shutdown,run.final.shutdown);
 assert.equal(proof.artifactCount,run.artifactIds.length);assert.match(proof.proofDigest,/^[a-f0-9]{64}$/);assert(Object.isFrozen(proof));
 assert(!JSON.stringify(proof).includes('rawKxciResponse'));assert(!JSON.stringify(proof).includes('dkts:kxci:'));
}
test('actual live original and actual recovered original are strictly reconstructed without writes; digest stable across exact re-read',async()=>{
 for(const recovered of [false,true]){
  const f=fixture({recovered}),before=f.artifacts.list(),p=await f.verify();valid(p,f.run);
  assert.deepEqual(await f.verify(),p);
  // A later local ACK is not part of original evidence and cannot change
  // recovery digest or native replay identity.
  f.run.pairedNativeArchiveAck={schema:'dkts.paired-native-archive-ack.v1',runId,projectId,rows:f.run.cursor,artifactIds:f.run.artifactIds,state:'completed',shutdown:'commands-sent'};
  assert.deepEqual(await f.verify(),p);
  assert.deepEqual(f.artifacts.list(),before);
 }
});
test('actual unknown/foreign/partial archive or mismatched final/chunks/tables strictly refuses',async()=>{
 for(const patch of [
  f=>{f.run.archived=false;},f=>{f.run.ownerProjectId='foreign';},f=>{f.run.requireReceipt=false;},
  f=>{f.run.final.state='interrupted';},f=>{f.run.final.shutdown='unknown';},f=>{f.run.final.shutdown='not-started';},
  f=>{f.run.final.totalRows++;},f=>{f.run.chunkRanges[0].from=1;},f=>{f.run.receipt.projectId='foreign';},
  f=>{f.run.receipt.tables[0].rows++;},f=>{f.run.artifactIds.reverse();f.run.receipt.tables.reverse();},
  f=>{f.run.final.stageResults.shift();},f=>{f.run.final.stageResults[0].rows++;},f=>{f.run.final.stageResults[0].pageKind='time';},
  f=>{f.run.rows[0].rawKxciResponse='different';},f=>{f.artifacts.remove(f.run.artifactIds[0]);},
  f=>{const a=f.artifacts.get(f.run.artifactIds[0]);a.columns.find(c=>c.key==='drainCurrentA').values[0]=123;f.artifacts.upsert(a);},
  f=>{const a=f.artifacts.get(f.run.artifactIds[0]);a.metadata.dktsRun.recovered=true;f.artifacts.upsert(a);},
  f=>{const a=f.artifacts.get(f.run.artifactIds[0]);a.metadata.userNote='user-edited evidence';f.artifacts.upsert(a);},
  f=>{f.run.final.cycle=f.run.final;},
 ]){
  const f=fixture();patch(f);const before=f.artifacts.list();
  assert.equal(await f.verify(),null);
  assert.deepEqual(f.artifacts.list(),before);
 }
 const f=fixture();assert.equal(await f.verify({runId:'dkts-routine-paired-'+'0'.repeat(32)}),null);
 assert.equal(await f.verify({runId,extra:1}),null);assert.equal(f.reads(),0);
 f.switchProject(f.other);assert.equal(await f.verify(),null);assert.equal(f.reads(),0);
 const g=fixture();g.journal.recover=async()=>{throw Error('not present');};assert.equal(await g.verify(),null);
});
test('actual exact empty stopped receipt only, never invent a table; completed/no-start or foreign/unsafe mismatches refuse',async()=>{
 const f=fixture({empty:true}),p=await f.verify();valid(p,f.run);assert.equal(p.artifactCount,0);assert.equal(p.rows,0);
 assert.equal(f.artifacts.list().length,0);
 for(const patch of [x=>{x.run.final.state='completed';x.run.emptyTerminalReceipt.state='completed';},x=>{x.run.emptyTerminalReceipt.projectId='foreign';},
  x=>{x.run.emptyTerminalReceipt=undefined;},x=>{x.run.final.shutdown='unconfirmed';x.run.emptyTerminalReceipt.shutdown='unconfirmed';},
  x=>{x.run.artifactIds=['dkts:kxci:'+runId+'-c1-s1'];}]){
   const g=fixture({empty:true});patch(g);assert.equal(await g.verify(),null);
 }
});
test('digest includes exact ordered chunk boundaries, raw evidence, and semantic table contents; 137 table routine has no arbitrary cap',async()=>{
 const f=fixture({stageCount:137,points:2}),before=f.artifacts.list(),p=await f.verify();valid(p,f.run);assert.equal(p.artifactCount,137);
 const g=fixture({stageCount:137,points:2});assert.deepEqual(await g.verify(),p);
 // Same original row order and same count, different exact persisted chunk
 // layout is a distinct evidence digest, not an ambiguous concatenation.
 g.run.chunkRanges=[{from:0,count:200},{from:200,count:74}];
 const q=await g.verify();valid(q,g.run);assert.notEqual(q.proofDigest,p.proofDigest);
 // Root Core creation/update timestamps are volatile by the original exact
 // sameAppendArtifact semantic equality rule; no other metadata is ignored.
 const id=f.run.artifactIds[0],table=f.artifacts.get(id);
 table.createdAt='2025-01-01T00:00:00.000Z';table.updatedAt='2025-01-02T00:00:00.000Z';f.artifacts.upsert(table);
 assert.deepEqual(await f.verify(),p);assert.equal(before.length,137);
});
test('actual artifact revision change during digest and mid-owner leave/return cancel precise proof, no data modifications',async()=>{
 let f,mutated=false;
 const cryptoImpl={subtle:{digest:async(...args)=>{
  if(!mutated){mutated=true;const t=f.artifacts.get(f.run.artifactIds[0]);t.metadata.userNote='user altered during hash';f.artifacts.upsert(t);}
  return webcrypto.subtle.digest(...args);
 }}};
 f=fixture({cryptoImpl});
 assert.equal(await f.verify(),null);assert.equal(f.artifacts.get(f.run.artifactIds[0]).metadata.userNote,'user altered during hash');
 const g=fixture(),wait=defer(),orig=g.journal.recover;
 g.journal.recover=async(...args)=>{const row=await orig(...args);await wait.promise;return row;};
 const pending=g.verify();g.switchProject(g.other);g.switchProject(g.project);wait.resolve();
 assert.equal(await pending,null);
});
test('optional private bind registers nothing on old host and no startup read, actual single challenge AbortSignal/ABA rejects',async()=>{
 const f=fixture();let registered=null,disposed=false;
 assert.equal(bindOriginalArchiveRecovery({ctx:f.ctx,verify:f.verifier,recovery,sdk:null}),null);assert.equal(f.reads(),0);
 const sdk={async bind(fn){registered=fn;return {dispose:()=>{disposed=true;registered=null;}};}};
 const binding=await bindOriginalArchiveRecovery({ctx:f.ctx,verify:f.verifier,recovery,sdk});assert.equal(f.reads(),0);
 const aborted=new AbortController();aborted.abort();assert.equal(await registered(Object.freeze({runId,signal:aborted.signal})),null);assert.equal(f.reads(),0);
 assert.equal(await registered({runId,signal:new AbortController().signal,extra:'not allowed'}),null);assert.equal(f.reads(),0);
 // Real local mount event invalidates even when user switches away and
 // back to the exact same object before the suspended IndexedDB read returns.
 const wait=defer(),orig=f.journal.recover;
 f.journal.recover=async(...args)=>{const row=await orig(...args);await wait.promise;return row;};
 const controller=new AbortController(),pending=registered(Object.freeze({runId,signal:controller.signal}));
 f.switchProject(f.other);f.switchProject(f.project);wait.resolve();
 assert.equal(await pending,null);assert.equal(f.listeners.size,0);
 f.journal.recover=orig;const proof=await registered(Object.freeze({runId,signal:new AbortController().signal}));valid(proof,f.run);
 assert.equal(f.listeners.size,0);await binding.dispose();assert.equal(disposed,true);
});

test('private native cancellation replies null while actual IDB await is unresolved, and late read cannot resume the same challenge',async()=>{
 const f=fixture(),wait=defer(),readStarted=defer(),original=f.journal.recover;
 f.journal.recover=async(...args)=>{const row=await original(...args);readStarted.resolve();await wait.promise;return row;};
 let bound;
 const sdk={bind:async verify=>{bound=verify;return {dispose(){}};}};
 await bindOriginalArchiveRecovery({ctx:f.ctx,verify:f.verifier,recovery,sdk});
 const controller=new AbortController(),request=bound(Object.freeze({runId,signal:controller.signal}));
 await readStarted.promise;controller.abort();
 // This deterministically resolves via the abort path, before IDB is fed.
 assert.equal(await request,null);assert.equal(f.listeners.size,0);
 wait.resolve();await new Promise(r=>setImmediate(r));
 assert.equal(f.reads(),1);assert.equal(f.artifacts.list().length,f.run.artifactIds.length);
});

test('compact projection follows exact native 256-byte project ID contract; digest includes unshown original raw evidence',async()=>{
 const f=fixture(),p=await f.verify();valid(p,f.run);
 console.log('SYNTHETIC_ORIGINAL_ARCHIVE_PROOF',JSON.stringify(p));
 const g=fixture();g.run.rows[0].fixtureOpaqueOriginalDiagnostic='opaque changed raw evidence';
 const q=await g.verify();valid(q,g.run);assert.notEqual(q.proofDigest,p.proofDigest);
 // Core local ID can be a string, but native owner hash contract counts UTF8
 // bytes rather than UTF16 chars; an invalid owner is refused before I/O.
 const bad=fixture(),o=bad.currentOwner();
 assert.equal(await bad.verify({runId},{...o,projectId:'中'.repeat(100)}),null);assert.equal(bad.reads(),0);
 const checked=fixture();
 // Actual final exact positive shutdown is supported; never infer it from
 // missing/unknown/wrong prior state (the existing journal producer only
 // writes the accepted final states that it can really establish).
 checked.run.final.shutdown='checked-on-instrument';const proof=await checked.verify();valid(proof,checked.run);
});

test('exact original archive verifier supports more than 4096 child tables with constant-sized private proof',async()=>{
 const f=fixture({stageCount:4097,points:1});
 const p=await f.verify();valid(p,f.run);assert.equal(p.artifactCount,4097);assert.equal(p.rows,4097);
 assert.ok(Buffer.byteLength(JSON.stringify(p),'utf8')<512);assert.equal(f.artifacts.listMetadata().length,4097);
});

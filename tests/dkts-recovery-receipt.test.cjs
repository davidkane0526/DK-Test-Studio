'use strict';
// Offline only: exercise DKTS's real publication/split code and the pinned
// DKDS DataStore. No network, instrument or output adapter is installed.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const pin=require('../tools/dkds-source.cjs');
const api=require('../integrations/dkds-native/workspace-recovery.js').attach(require(pin.file('src/core/project/recovery-runtime.js')));
const root=path.join(__dirname,'../integrations/dkds-native');
let data;
const window={DKDSPluginModules:{define:(owner,key,mod)=>{if(key==='measurementData')data=mod;}}};
const sandbox=vm.createContext({window,console,structuredClone});
for(const filename of [pin.file('src/core/data/model.js'),path.join(root,'measurement-data.js')])
 vm.runInContext(fs.readFileSync(filename,'utf8'),sandbox,{filename});
const model=window.DKDSData;
const stamp='2026-12-12T02:00:00.000Z';
const raw=n=>({sequence:n,timeS:n/1000,source:'4200A-KXCI-TI',measurementCompleteness:'complete',
 rawKxciResponse:'NAI1.2000E-6',drainCurrentA:1.2e-6,drainVoltageV:0.1});
function dual(){
 return {scope:{pageId:'a',routineId:'base',pageKind:'pulse'},runId:'dkts-kxci-18-1',startedAt:stamp,serial:'KI-1',
  rows:[1,2].map(n=>({...raw(n),source:'4200A-KXCI-PMU',pulseResource:'PMU1-'+n,pulseChannelSequence:1,
   pulseMode:'waveform',pulseProgram:'segment-arb',pulseVoltageV:n,pulseCurrentA:n*1e-6,pulseStatusRaw:'0',rawKxciResponse:n+','+n+'E-6,0,0'}))};
}
function fixture(run=dual()){
 let project={id:'tab',projectId:'projectA',title:'same',history:{}};
 const events=[],artifacts=model.createStore();
 const ctx={data:{model,artifacts},project:{current:()=>project}};
 const result=api.recoveredResult(run),journal={
  async finalize(p,r,meta){events.push('finalize');assert.equal(meta.shutdown,'unknown');assert.equal(meta.totalRows,result.rows.length);},
  async markArchived(p,r,ids,receipt){events.push('archive');assert.equal(p,'dkts-device');assert.equal(r,result.runId);
   assert.equal(receipt.projectId,project.projectId);assert.deepEqual(ids,receipt.tables.map(t=>t.id));}
 };
 const db=api.create(api.memoryStorage()),recovery={
  async savePublication(x){events.push('publication');await db.savePublication(x);},
  async saveSnapshot(x){events.push('snapshot');await db.saveSnapshot(x);}
 };
 const origin=api.owner(ctx.project);
 const snapshot=()=>({state:{pages:[{id:'a'}]},artifactIds:Array.from(artifacts.listMetadata(),x=>x.id),projectId:project.projectId});
 const replay=(write=true)=>api.restoreTables(ctx,data,result,{write});
 const persist=(published,extra={})=>api.persist({ctx,recovery,journal,bucket:'dkts-device',origin,result,
  kind:result.scope.routineSequence?'sequence':'run',published,snapshot,interrupted:!run.final,...extra});
 return {ctx,result,replay,persist,events,artifacts,recovery,journal,db,origin,snapshot,
  change:()=>{project={id:'tab2',projectId:'projectB',title:'same',history:{}};}};
}
test('journal excludes outer active ID and unflushed session runs even with a different runner ID',()=>{
 const entry={runId:'dkts-kxci-99-1',cursor:2},active={runId:entry.runId,run:{runId:'kxci-1'}};
 assert.equal(api.pendingHere(entry,active,new Set()),false);
 assert.equal(api.pendingHere(entry,{runId:'later'},new Set([entry.runId])),false);
 assert.equal(api.pendingHere(entry,{runId:'later'},new Set()),true);
 assert.equal(api.pendingHere({...entry,archived:true},null,new Set()),false);
});
test('two PMU tables: crash after one publish restores only the missing table; verified retry does not duplicate',async()=>{
 const f=fixture();
 assert.equal(f.replay(false),null);
 const first=f.replay(),[one,two]=first.published.artifacts;
 assert.equal(first.inserted,2);
 f.artifacts.remove(two.artifactId);
 const keep=f.artifacts.artifactRevision(one.artifactId);
 assert.equal(f.replay(false),null);
 await assert.rejects(f.persist(first.published),/Missing or conflicting/);
 assert.deepEqual(f.events,[]);
 const restored=f.replay();assert.equal(restored.inserted,1);
 assert.equal(f.artifacts.artifactRevision(one.artifactId),keep);
 assert.equal(f.replay(false).inserted,0);
 const proof=await f.persist(restored.published);
 assert.deepEqual(proof.artifactIds,[one.artifactId,two.artifactId]);
 assert.deepEqual(f.events,['publication','snapshot','finalize','archive']);
 assert.equal((await f.db.load()).runs[0].result.rows.length,2);
});
test('partial sequence receipt, conflicting point and missing project reference never archive',async()=>{
 const f=fixture(),{published}=f.replay(),first=published.artifacts[0];
 await assert.rejects(f.persist({...published,errors:['stage failed']}),/stage failed/);
 await assert.rejects(f.persist({...published,artifacts:[first]}),/Incomplete/);
 assert.deepEqual(f.events,[]);
 const table=f.artifacts.get(first.artifactId);
 table.columns.find(c=>c.key==='pulseCurrentA').values[0]=123;
 f.artifacts.upsert(table);
 assert.throws(()=>f.replay(),/Conflicting existing/);
 assert.equal(f.artifacts.get(first.artifactId).columns.find(c=>c.key==='pulseCurrentA').values[0],123);
 const g=fixture(),replay=g.replay();
 await assert.rejects(g.persist(replay.published,{snapshot:()=>({...g.snapshot(),artifactIds:[first.artifactId]})}),/Incomplete project/);
 assert.deepEqual(g.events,['publication']);
});
test('durability ordering: failed snapshot and same-name switch after raw write retain the journal',async()=>{
 for(const bad of ['snapshot','switch']){
  const f=fixture(),{published}=f.replay();
  const recovery={...f.recovery};
  if(bad==='snapshot')recovery.saveSnapshot=async()=>{throw Error('disk full');};
  else recovery.savePublication=async value=>{await f.recovery.savePublication(value);f.change();};
  await assert.rejects(f.persist(published,{recovery}),/disk full|Project switched/);
  assert.deepEqual(f.events,['publication']);
 }
});
test('interrupted routine uses the captured scopes; two stages recover independently, never from the editor',async()=>{
 const stageScopes=[1,2].map(n=>({pageId:'p'+n,routineId:'r',pageName:'original '+n,pageKind:'dc',settings:{kind:'dc'}}));
 const run={...dual(),scope:{routineSequence:true,routineId:'r',stageScopes},
  rows:[1,2].map(n=>({...raw(n),routineCycle:1,stageIndex:n,stageSequence:1,pageId:'p'+n}))};
 const f=fixture(run);assert.equal(f.result.scope.stageScopes,undefined);assert.equal(f.result.stageResults[1].pageName,'original 2');
 const {published}=f.replay();assert.equal(published.artifacts.length,2);
 f.artifacts.remove(published.artifacts[1].artifactId);
 assert.equal(f.replay().inserted,1);
 await f.persist(published);assert.equal(f.events.at(-1),'archive');
 const bad=structuredClone(run);bad.scope.stageScopes[0].pageId='other';
 assert.throws(()=>api.recoveredResult(bad),/different page/);
});
test('overlapping independent time events use table-specific row counts, not their sum',async()=>{
 const run={...dual(),scope:{pageId:'t',routineId:'r',pageKind:'time',timeEventGrid:4,timeEvents:[
  {terminal:'D',quantity:'Current',offset:0,stride:1,points:4},{terminal:'D',quantity:'Voltage',offset:0,stride:2,points:2}]},
  rows:[1,2,3,4].map(raw)};
 const f=fixture(run),{published}=f.replay();
 await assert.rejects(f.persist({...published,artifacts:[published.artifacts[0]]}),/Incomplete measurement/);
 assert.deepEqual(f.events,[]);
 const proof=await f.persist(published);
 assert.deepEqual(proof.tables.map(x=>x.rows),[4,2]);
 assert.equal((await f.db.load()).runs[0].result.rows.length,4);
});
test('partial routine checks each populated event across full and interrupted grids',async()=>{
 const events=[{terminal:'D',quantity:'Current',offset:0,stride:1,points:4},
  {terminal:'D',quantity:'Voltage',offset:2,stride:2,points:1}];
 const stageScopes=[{pageId:'p1',routineId:'r',pageKind:'time',timeEventGrid:4,timeEvents:events},
  {pageId:'p2',routineId:'r',pageKind:'dc'}];
 for(const n of [1,3,4,5,7,8]){
  const rows=Array.from({length:n+1},(_,i)=>({...raw(i+1),routineCycle:1,stageIndex:i===n?2:1,
   stageSequence:i===n?1:i+1,pageId:i===n?'p2':'p1'}));
  const f=fixture({...dual(),scope:{routineSequence:true,routineId:'r',stageScopes},rows});
  const {published}=f.replay();
  if(n>=3){
   const partial=published.artifacts.filter(t=>!t.artifactId.endsWith('-e2'));
   await assert.rejects(f.persist({...published,artifacts:partial}),/Incomplete measurement/);
   assert.deepEqual(f.events,[]);
  }
  const proof=await f.persist(published);
  assert.deepEqual(proof.tables.map(t=>t.rows),n<3?[n,1]:[n,n<7?1:2,1]);
 }
});
test('filtered PMU columns do not hide an existing raw evidence conflict',()=>{
 const run=dual();run.scope.savedColumns=['pulseCurrentA'];
 const f=fixture(run),{published}=f.replay();
 const id=published.artifacts[0].artifactId,table=f.artifacts.get(id);
 table.metadata.dktsPmuRaw='{"version":1,"rawKxciResponse":["different"]}';
 f.artifacts.upsert(table);
 assert.throws(()=>f.replay(),/Conflicting existing/);
 assert.match(f.artifacts.get(id).metadata.dktsPmuRaw,/different/);
});
test('closing the last tab uses Core’s queued snapshot deletion when present',async()=>{
 const calls=[];
 await api.forgetProject({forgetSnapshot:async()=>calls.push('queued')},{delete:async()=>calls.push('direct')},null);
 assert.deepEqual(calls,['queued']);
});

test('paired recovery same ID exact byte evidence is idempotent, different prior raw/metadata rejected without overwrite',async()=>{
 const run=dual();run.runId='dkts-routine-paired-'+'a'.repeat(32);
 const f=fixture(run),first=f.replay(),[one,two]=first.published.artifacts;
 assert.equal(first.inserted,2);
 const original=f.artifacts.get(one.artifactId),old=JSON.stringify(original),rev=f.artifacts.artifactRevision(one.artifactId);
 assert.equal(f.replay().inserted,0);assert.equal(JSON.stringify(f.artifacts.get(one.artifactId)),old);assert.equal(f.artifacts.artifactRevision(one.artifactId),rev);
 f.artifacts.remove(two.artifactId);
 const changed=f.artifacts.get(one.artifactId);changed.metadata.userNote='user original metadata';f.artifacts.upsert(changed);
 const before=JSON.stringify(f.artifacts.get(one.artifactId));assert.throws(()=>f.replay(),/Conflicting existing/);
 assert.equal(JSON.stringify(f.artifacts.get(one.artifactId)),before);assert.equal(f.artifacts.get(two.artifactId),null);
});
test('paired append-only result context stops on actual mid-publication owner switch or same-ID conflict',()=>{
 const run=dual();run.runId='dkts-routine-paired-'+'b'.repeat(32);const f=fixture(run);
 const target=data.appendOnlyContext(f.ctx,()=>api.current(f.ctx.project,f.origin));
 const a=model.createTable({id:'preserved-paired-collision',name:'old original',columns:[{key:'raw',dtype:'float64',values:[1,-0,NaN]}]});
 f.artifacts.publish(a);const before=JSON.stringify(f.artifacts.get(a.id)),rev=f.artifacts.artifactRevision(a.id);
 assert.equal(target.data.artifacts.publish(a).changed,false);
 const modified=f.artifacts.get(a.id);modified.columns[0].values[1]=0;
 assert.throws(()=>target.data.artifacts.publish(modified),/Conflicting existing paired/);
 assert.equal(JSON.stringify(f.artifacts.get(a.id)),before);assert.equal(f.artifacts.artifactRevision(a.id),rev);assert(Object.is(f.artifacts.get(a.id).columns[0].values[1],-0));
 const own=f.artifacts.publish.bind(f.artifacts);f.artifacts.publish=(table,opts)=>{const out=own(table,opts);f.change();return out;};
 assert.throws(()=>data.publishRun(target,f.result),/Original paired measurement project changed/);
 const children=f.artifacts.list().filter(a=>a.id.startsWith('dkts:kxci:'+run.runId));
 assert.equal(children.length,1);assert.equal(JSON.stringify(f.artifacts.get(a.id)),before);
 assert.throws(()=>target.data.artifacts.publish(model.createTable({id:'forbidden-new-project',columns:[{key:'x',values:[9]}]})),/Original paired/);
 assert.equal(f.artifacts.get('forbidden-new-project'),null);
});

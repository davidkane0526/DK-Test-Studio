'use strict';
// R-20261201-006: unsaved DKTS projects survive an app restart.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const recovery=require('../integrations/dkds-native/workspace-recovery.js').attach(require(require('../tools/dkds-source.cjs').file('src/core/project/recovery-runtime.js')));
const run=(runId,ids,t)=>({runId,kind:'run',artifactIds:ids,result:{runId,rows:[{sequence:1,source:'4200A-KXCI-DO',timeS:0,rawKxciResponse:'0.1'}],startedAt:'s'+t}});

test('restores the snapshot state and only the runs still in that project',async()=>{
 let t=1000;const r=recovery.create(recovery.memoryStorage(),{now:()=>t});
 await r.savePublication(run('a',['dkts:kxci:a'],1));t+=10;
 await r.savePublication(run('b',['dkts:kxci:b:PMU1-1','dkts:kxci:b:PMU1-2'],2));t+=10;
 await r.savePublication(run('gone',['dkts:kxci:gone'],3));
 await r.saveSnapshot({state:{pages:[{id:'page-1'}]},artifactIds:['dkts:kxci:a','dkts:kxci:b:PMU1-2']});
 const deferred=await r.loadDeferred();
 assert.deepEqual(deferred.state,{pages:[{id:'page-1'}]});
 assert.deepEqual((await deferred.loadHistory()).map(row=>row.runId),['a','b']);
 const loaded=await r.load();
 assert.deepEqual(loaded.state,{pages:[{id:'page-1'}]});
 assert.deepEqual(loaded.runs.map(x=>x.runId),['a','b']);
 assert.equal(loaded.runs[0].result.rows[0].rawKxciResponse,'0.1');
});

test('R-20261209-041: closing an unsaved project keeps the raw records of the project still open',async()=>{
 const storage=recovery.memoryStorage(),r=recovery.create(storage);
 await r.savePublication(run('closed',['dkts:kxci:closed'],1));
 await r.savePublication(run('open',['dkts:kxci:open'],2));
 await r.saveSnapshot({state:{pages:[{id:'closed'}]},artifactIds:['dkts:kxci:closed']});
 await recovery.forgetProject(r,storage,{state:{pages:[{id:'open'}]},artifactIds:['dkts:kxci:open']});
 const loaded=await r.load();
 assert.deepEqual(loaded.state,{pages:[{id:'open'}]});
 assert.deepEqual(loaded.runs.map(x=>x.runId),['open']);
 assert.equal(loaded.runs[0].result.rows[0].rawKxciResponse,'0.1');
 await recovery.forgetProject(r,storage,null);
 assert.equal(await r.load(),null,'nothing open: nothing comes back');
 assert.equal((await r.runs()).length,2,'raw records are only expired by prune');
});

test('no snapshot means nothing to restore; bad publications are rejected',async()=>{
 const r=recovery.create(recovery.memoryStorage());
 assert.equal(await r.load(),null);
 await assert.rejects(r.savePublication({runId:'x',artifactIds:[],result:{rows:[{}]}}),/artifact IDs/);
 await assert.rejects(r.savePublication({runId:'x',artifactIds:['a'],result:{rows:[]}}),/raw rows/);
 await assert.rejects(r.saveSnapshot({state:null,artifactIds:[]}),/state/);
});

test('prune keeps referenced runs, expires old unreferenced ones and caps the total',async()=>{
 let t=0;const day=24*3600e3,r=recovery.create(recovery.memoryStorage(),{now:()=>t,maxRuns:3,keepUnreferencedMs:7*day});
 await r.savePublication(run('keep',['k'],0));
 await r.savePublication(run('old',['o'],0));
 t=8*day;
 for(const id of ['n1','n2','n3'])await r.savePublication(run(id,[id],t)),t+=1;
 await r.saveSnapshot({state:{},artifactIds:['k']});
 assert.equal(await r.prune(),2);
 assert.deepEqual((await r.runs()).map(x=>x.runId),['keep','n2','n3']);
});

test('plugin restores only on a fresh project and never overwrites an unreadable snapshot',()=>{
 const js=require('./workbench-source.cjs').workbenchSource();
 assert.match(js,/const freshWorkspace=\(\)=>JSON\.stringify\(state\(\)\)===JSON\.stringify\(model\.validate\(model\.initial\(\)\)\)&&!dktsArtifactIds\(\)\.length/);
 assert.match(js,/const saved=!freshWorkspace\(\)&&!retry\?null:await/);
 assert.match(js,/if\(!freshWorkspace\(\)\)throw Error\('Project changed during recovery preview/);
 // An empty new project never replaces the last unsaved work.
 assert.match(js,/if\(freshWorkspace\(\)\)return;/);
 assert.match(js,/recoveryFailed=true;\s*recoveryLog\(error\);/);
 assert.match(js,/if\(!recovery\|\|!recoveryReady\|\|measurementRuntime\.hotUpdateHeld\(\)\)return;/);
 assert.match(js,/onPublished:entry=>recordPublication\(entry\)/);
 // Every state change goes through patchStore so the snapshot stays current.
 assert.equal(js.split('store.patch(').length-1,3);
 assert.match(js,/withIdentity:rebind,applyState:\(\)=>\{store\.patch\(restored\);if\(restoredWorkflow!==null\)aiWorkflow\.restoreRecoveryJournal\(restoredWorkflow\);\},\s*rollbackState:\(\)=>\{store\.patch\(before\);if\(beforeWorkflow!==null\)aiWorkflow\.restoreRecoveryJournal\(beforeWorkflow\);\}/);
 assert.match(js,/function patchStore\(value\)\{store\.patch\(value\);scheduleRecoverySave\(\);\}/);
 const runtime=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/measurement-runtime.js'),'utf8');
 assert.match(runtime,/options\.onPublished\?\.\(\{result,published,kind:/);
});

test('successful recovery drops old editor drafts before rendering the restored project (R-20261203-003)',()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../integrations/dkds-native/plugin.js'),'utf8').replace(/\r\n/g,'\n');
 const drop=source.slice(source.indexOf('function dropDrafts()'));
 assert.match(drop.slice(0,260),/dcDrafts,timeDrafts,timingDrafts,stressDrafts,fieldIssues,segmentDrafts\]\)drafts\.clear\(\);\s+ws\.sweepIssue=null;\s+ws\.editorPlan=null;/);
 const restore=source.slice(source.indexOf('async function restoreWorkspace(generation,retry)'),source.indexOf('function patchStore('));
 const commit=restore.indexOf('staged.commit(');
 const dropIndex=restore.indexOf('dropDrafts();',commit);
 const refresh=restore.indexOf('render();refreshData();',dropIndex);
 assert.ok(commit>=0&&dropIndex>commit&&refresh>dropIndex);
 assert.doesNotMatch(restore.slice(0,commit),/dropDrafts\(\)/,'failed recovery preserves editor drafts');
});

function journalFixture(){return {turns:[],plans:[],runs:[{id:'run-old',rows:3,artifactIds:['dkts:kxci:run-old'],state:'completed',trace:[{command:'fixture read'}]}],analyses:[],patches:[],inherited:[],checkpoint:'original context',startReceipts:[{requestId:'old-request',key:'old-key',source:'studio-mcp',id:'run-old',planId:null,state:'completed',publicationDeferred:false,rows:3,artifactCount:1}]};}
test('optional workflow crash journal is retained by the actual Core v1 serialized snapshot and stripped from measurement settings',async()=>{
 const r=recovery.create(recovery.memoryStorage()),settings={pages:[{id:'page-1'}]},projectId='project-original',base={state:settings,artifactIds:['dkts:kxci:a'],projectId};
 await r.savePublication({...run('a',base.artifactIds,1),projectId});
 const workflow=journalFixture(),old=recovery.snapshotWithWorkflow(base,null),next=recovery.snapshotWithWorkflow(base,workflow);
 assert.deepEqual(old,base);assert.notEqual(next.state,settings);
 const first=r.saveSnapshot(old),second=r.saveSnapshot(next);workflow.checkpoint='later edit in RAM';await Promise.all([first,second]);
 const loaded=await r.loadDeferred(),split=recovery.splitWorkflowSnapshot(loaded);
 assert.deepEqual(split.settings,settings);assert.equal(split.workflow.checkpoint,'original context');assert.equal(split.workflow.startReceipts[0].requestId,'old-request');
 assert.equal((await loaded.loadHistory())[0].result.rows[0].rawKxciResponse,'0.1');
 assert.throws(()=>recovery.splitWorkflowSnapshot({...loaded,projectId:'foreign'}),/original workflow/);
 assert.deepEqual(recovery.splitWorkflowSnapshot(old),{settings,workflow:null});
 assert.deepEqual(recovery.snapshotWithWorkflow(next,null),base);
});
test('production paired history save rejects foreign or inconsistent row and waits for actual strict snapshot result',async()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../integrations/dkds-native/plugin.js'),'utf8');
 const start=source.indexOf('  async function persistPairedHistory('),end=source.indexOf('  function pairedPublication(',start);
 assert.ok(start>=0&&end>start);
 const factory=new Function('ctx','recovery','recoveryModule','recoverySnapshot','owner','recoveryLog',`let recoveryReady=true,hotRecoveryWrites=0;${source.slice(start,end)};return persistPairedHistory;`);
 const original={projectId:'original'},foreign={projectId:'foreign'},row={id:'stable-original',source:'paired-selected-routine',publicationDeferred:false,artifactIds:['original-table'],rows:3};
 const full={...journalFixture(),runs:[row]};let mounted=original,saveCount=0,resolve,gate=new Promise(r=>resolve=r);
 const snapshot=recovery.snapshotWithWorkflow({state:{pages:[]},artifactIds:row.artifactIds,projectId:original.projectId},full);
 const persist=factory({project:{current:()=>mounted}},{async saveSnapshot(value){saveCount++;assert.deepEqual(value,snapshot);await gate;return {projectId:value.projectId,artifactIds:value.artifactIds};}},recovery,()=>snapshot,()=>mounted,()=>{});
 assert.equal(await persist({projectId:'foreign',owner:foreign,row}),false);
 assert.equal(await persist({projectId:'original',owner:original,row:{...row,rows:4}}),false);assert.equal(saveCount,0);
 let completed=false;const pending=persist({projectId:'original',owner:original,row}).then(v=>(completed=true,v));await Promise.resolve();assert.equal(saveCount,1);assert.equal(completed,false);
 mounted=foreign;resolve();assert.equal(await pending,true); // exact original already enqueued; no foreign write
 assert.equal(await persist({projectId:'original',owner:original,row}),false);assert.equal(saveCount,1);
 const fail=factory({project:{current:()=>original}},{async saveSnapshot(){throw Error('synthetic IDB abort');}},recovery,()=>snapshot,()=>original,()=>{});
 assert.equal(await fail({projectId:'original',owner:original,row}),false);
});

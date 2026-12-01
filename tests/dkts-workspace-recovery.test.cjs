'use strict';
// R-20261201-006: unsaved DKTS projects survive an app restart.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const recovery=require('../integrations/dkds-native/workspace-recovery.js');
const run=(runId,ids,t)=>({runId,kind:'run',artifactIds:ids,result:{runId,rows:[{sequence:1,source:'4200A-KXCI-DO',timeS:0,rawKxciResponse:'0.1'}],startedAt:'s'+t}});

test('restores the snapshot state and only the runs still in that project',async()=>{
 let t=1000;const r=recovery.create(recovery.memoryStorage(),{now:()=>t});
 await r.savePublication(run('a',['dkts:kxci:a'],1));t+=10;
 await r.savePublication(run('b',['dkts:kxci:b:PMU1-1','dkts:kxci:b:PMU1-2'],2));t+=10;
 await r.savePublication(run('gone',['dkts:kxci:gone'],3));
 await r.saveSnapshot({state:{pages:[{id:'page-1'}]},artifactIds:['dkts:kxci:a','dkts:kxci:b:PMU1-2']});
 const loaded=await r.load();
 assert.deepEqual(loaded.state,{pages:[{id:'page-1'}]});
 assert.deepEqual(loaded.runs.map(x=>x.runId),['a','b']);
 assert.equal(loaded.runs[0].result.rows[0].rawKxciResponse,'0.1');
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
 const js=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin.js'),'utf8');
 assert.match(js,/const freshWorkspace=\(\)=>JSON\.stringify\(state\(\)\)===JSON\.stringify\(model\.validate\(model\.initial\(\)\)\)&&!dktsArtifactIds\(\)\.length/);
 assert.match(js,/const fresh=freshWorkspace\(\);/);
 // An empty new project never replaces the last unsaved work.
 assert.match(js,/if\(freshWorkspace\(\)\)return;/);
 assert.match(js,/Leave recoveryReady false: never overwrite a snapshot we could not read/);
 assert.match(js,/onPublished:entry=>recordPublication\(entry\)/);
 // Every state change goes through patchStore so the snapshot stays current.
 assert.equal(js.split('store.patch(').length-1,2);
 assert.match(js,/function patchStore\(value\)\{store\.patch\(value\);scheduleRecoverySave\(\);\}/);
 const runtime=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/measurement-runtime.js'),'utf8');
 assert.match(runtime,/options\.onPublished\?\.\(\{result,published,kind:/);
});

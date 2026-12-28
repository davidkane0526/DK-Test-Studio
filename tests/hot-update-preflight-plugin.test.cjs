'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/plugin.js'),'utf8');
const start=source.indexOf('  function prepareMainHotUpdatePreflight(request){'),end=source.indexOf('  // Kept only',start);
assert.ok(start>=0&&end>start);
test('actual plugin preflight rechecks workspace readiness before native upgrade',()=>{
 const carried=[];
 let refusal=null,preflightCalls=0,upgradeCalls=[],released=0,held=false,retired=0,retire=true;
 const owner={pluginId:'com.dkts.keithley-4200',ownerId:'main',projectId:'p',tabId:'t',activityId:'4200',sessionId:'doc',documentGeneration:'generation',version:'0.8.264'};
 const runtime={
  prepareMainHotUpdatePreflight(request){preflightCalls++;held=true;return {ready:true,owner:request,preflightId:'exact-id',verify:()=>held,release:()=>{released++;held=false;return true;}};},
  prepareHotUpdate(request,id){upgradeCalls.push({request,id});return {ready:id==='exact-id',owner:request,preflightId:id};}
 };
 const hooks=new Function('hotUpdateRefusal','measurementRuntime','recoveryModule','hotSession','editScope','editHistory','aiWorkflow',source.slice(start,end)+'\nreturn {prepareMainHotUpdatePreflight,prepareHotUpdate};')(()=>refusal,runtime,{carryEdits:(_storage,row)=>carried.push(row)},()=>null,()=>({projectId:'p',tabId:'t',content:'{}'}),{past:['edit'],future:[]},{retireHotUpdateHistory:()=>{assert.equal(held,true);retired++;return retire;}});
 for(const reason of ['AI_SESSION','DIRTY_DRAFT','RECOVERY_LOADING','RECOVERY_WRITE_PENDING','INSTRUMENT_UI_BUSY','EDITOR_TRANSACTION']){
  refusal={ready:false,reason};assert.equal(hooks.prepareMainHotUpdatePreflight(owner).reason,reason);
 }
 assert.equal(preflightCalls,0);assert.equal(retired,0);refusal=null;
 retire=false;assert.equal(hooks.prepareMainHotUpdatePreflight(owner).reason,'AI_SESSION');assert.equal(held,false);assert.equal(released,1);retire=true;
 const lease=hooks.prepareMainHotUpdatePreflight(owner);assert.equal(lease.ready,true);assert.equal(lease.preflightId,'exact-id');assert.equal(lease.verify(),true);
 refusal={ready:false,reason:'DIRTY_DRAFT'};assert.equal(lease.verify(),false);
 assert.equal(hooks.prepareHotUpdate(owner,'exact-id').reason,'DIRTY_DRAFT');assert.equal(upgradeCalls.length,0);
 assert.equal(held,true);assert.equal(released,1);assert.equal(retired,2);
 refusal=null;assert.equal(lease.verify(),true);
 assert.equal(hooks.prepareHotUpdate(owner,'wrong-id').ready,false);assert.equal(carried.length,0);
 assert.equal(hooks.prepareHotUpdate(owner,'exact-id').ready,true);assert.deepEqual(carried,[{projectId:'p',tabId:'t',content:'{}',past:['edit'],future:[]}]);assert.deepEqual(upgradeCalls.map(call=>call.id),['wrong-id','exact-id']);assert.equal(retired,2);
});

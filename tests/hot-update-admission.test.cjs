// Isolated synthetic admission tests. No hardware, TCP, storage or project writes.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const path=require('node:path');
const source=readFileSync(path.resolve(__dirname,'../integrations/dkds-native/measurement-runtime.js'),'utf8');
let runtime;
vm.runInNewContext(source,{window:{DKDSPluginModules:{define(_owner,_name,api){runtime=api;}}}});
test('reservation defers on unsafe or in-flight work without cancelling it',async()=>{
 let idle=false,settle;
 const gate=runtime.createHotUpdateAdmission(()=>idle);
 const owner=Object.freeze({pluginId:'com.dkts.keithley-4200',version:'0.8.261'});
 assert.equal(gate.prepare(owner).ready,false);
 idle=true;
 const inFlight=gate.invoke(()=>new Promise(resolve=>{settle=resolve;}));
 assert.equal(gate.prepare(owner).ready,false);
 settle(42);
 assert.equal(await inFlight,42);
 const ticket=gate.prepare(owner);
 assert.equal(ticket.ready,true);
 assert.equal(ticket.owner,owner);
 let calls=0;
 assert.throws(()=>gate.invoke(()=>{calls++;}),/DKTS_PLUGIN_UPDATE_PENDING/);
 assert.equal(calls,0);
 assert.equal(gate.prepare(owner).ready,false);
 assert.equal(ticket.release(),true);
 const next=gate.prepare(owner);
 assert.equal(ticket.release(),false);
 assert.equal(gate.held(),true);
 assert.equal(next.release(),true);
 assert.equal(gate.invoke(()=>++calls),1);
});
test('thrown and rejected operations do not leak admission counters',async()=>{
 const gate=runtime.createHotUpdateAdmission(()=>true);
 assert.throws(()=>gate.invoke(()=>{throw Error('synthetic');}),/synthetic/);
 await assert.rejects(gate.invoke(()=>Promise.reject(Error('synthetic'))),/synthetic/);
 assert.equal(gate.prepare({}).ready,true);
});

test('staged candidate remains inhibited through local commit and publish until native ack',()=>{
 let published=false,calls=0,commits=0,publishes=0,fingerprint='restored settings and ai-workflow';
 const gate=runtime.createHotUpdateAdmission(()=>true,{staged:true,authorityPublished:()=>published});
 const owner=Object.freeze(Object.fromEntries(['pluginId','ownerId','projectId','tabId','activityId','sessionId','documentGeneration','version'].map(k=>[k,k])));
 const request={owner,checkpointReceipt:'old-checkpoint-receipt'};
 const candidate=runtime.createHotUpdateCandidate({
  read:()=>({ready:true,fingerprint}),
  commit:()=>{commits++;return gate.commitStage();},
  publishStage:()=>{publishes++;return gate.publishStage();},
  rollbackStage:()=>gate.rollbackStage()
 });
 const blocked=()=>{
  assert.equal(gate.held(),true);
  assert.equal(gate.staged(),true);
  assert.equal(gate.prepare(owner).ready,false);
  assert.throws(()=>gate.invoke(()=>{calls++;}),/DKTS_PLUGIN_UPDATE_PENDING/);
  assert.equal(calls,0);
 };
 blocked();
 assert.equal(candidate.commit(request),false);
 assert.equal(candidate.publish(request),false);
 assert.equal(candidate.ready(request),true);
 assert.equal(candidate.commit({...request,checkpointReceipt:'wrong'}),false);
 assert.equal(candidate.commit({...request,owner:{...owner,documentGeneration:'wrong'}}),false);
 fingerprint='changed';
 assert.equal(candidate.commit(request),false);
 blocked();
 fingerprint='restored settings and ai-workflow';
 assert.equal(candidate.commit(request),true);
 assert.equal(candidate.commit(request),true);
 assert.equal(commits,1);
 blocked();
 assert.equal(candidate.publish({...request,checkpointReceipt:'wrong'}),false);
 assert.equal(candidate.publish(request),true);
 assert.equal(candidate.publish(request),true);
 assert.equal(publishes,1);
 blocked();
 published=true;
 assert.equal(gate.held(),false);
 assert.equal(gate.staged(),false);
 assert.equal(candidate.rollback(request),false);
 assert.equal(gate.invoke(()=>++calls),1);
 assert.equal(candidate.commit(request),true); // exact lost ack after publish
 assert.equal(candidate.publish(request),true);
 assert.equal(commits,1);
 assert.equal(publishes,1);
});
test('rollback keeps hardware blocked before commit, after commit or after failed publish',()=>{
 const owner=Object.fromEntries(['pluginId','ownerId','projectId','tabId','activityId','sessionId','documentGeneration','version'].map(k=>[k,k]));
 const request={owner,checkpointReceipt:'receipt'};
 for(const phase of ['ready','committed','published']){
  let native=false,calls=0,rollbacks=0;
  const gate=runtime.createHotUpdateAdmission(()=>true,{staged:true,authorityPublished:()=>native});
  const candidate=runtime.createHotUpdateCandidate({
   read:()=>({ready:true,fingerprint:'state'}),
   commit:()=>gate.commitStage(),
   publishStage:()=>gate.publishStage(),
   rollbackStage:()=>{rollbacks++;return gate.rollbackStage();}
  });
  assert.equal(candidate.ready(request),true);
  if(phase!=='ready')assert.equal(candidate.commit(request),true);
  if(phase==='published')assert.equal(candidate.publish(request),true);
  assert.equal(candidate.rollback({...request,checkpointReceipt:'wrong'}),false);
  assert.equal(candidate.rollback(request),true);
  assert.equal(candidate.rollback(request),true);
  assert.equal(rollbacks,1);
  // Late authority signal after rollback cannot reopen the reservation.
  native=true;
  assert.equal(gate.held(),true);
  assert.equal(gate.staged(),true);
  assert.equal(candidate.commit(request),false);
  assert.equal(candidate.publish(request),false);
  assert.throws(()=>gate.invoke(()=>{calls++;}),/DKTS_PLUGIN_UPDATE_PENDING/);
  assert.equal(calls,0);
 }
});
test('lost or premature native publication cannot bypass either local phase',()=>{
 let native=false,calls=0;
 const gate=runtime.createHotUpdateAdmission(()=>true,{staged:true,authorityPublished:()=>native});
 native=true;
 assert.equal(gate.held(),true);
 assert.equal(gate.commitStage(),true);
 assert.equal(gate.held(),true);
 assert.throws(()=>gate.invoke(()=>{calls++;}),/DKTS_PLUGIN_UPDATE_PENDING/);
 assert.equal(calls,0);
 assert.equal(gate.publishStage(),true);
 assert.equal(gate.held(),false);
});

test('authenticated pre-Ready restore failure can abort without reading restored data',()=>{
 const owner=Object.freeze(Object.fromEntries(['pluginId','ownerId','projectId','tabId','activityId','sessionId','documentGeneration','version'].map(k=>[k,k])));
 const request={owner,checkpointReceipt:'exact-restore-failed'};
 let native=false,rollbacks=0,readCalls=0,calls=0;
 const gate=runtime.createHotUpdateAdmission(()=>true,{staged:true,authorityPublished:()=>native});
 const candidate=runtime.createHotUpdateCandidate({
  read:()=>{readCalls++;throw Error('strict restore did not succeed');},
  commit:()=>gate.commitStage(),
  publishStage:()=>gate.publishStage(),
  canBindRollback:actual=>actual===owner, // mock trusted native/Core staged identity
  rollbackStage:()=>{rollbacks++;return gate.rollbackStage();}
 });
 assert.equal(candidate.rollback({owner,checkpointReceipt:''}),false);
 assert.equal(candidate.rollback({...request,owner:{...owner,projectId:'other'}}),false);
 assert.equal(rollbacks,0);
 assert.equal(candidate.rollback(request),true);
 assert.equal(candidate.rollback(request),true);
 assert.equal(candidate.rollback({...request,checkpointReceipt:'wrong'}),false);
 assert.equal(rollbacks,1);
 assert.equal(readCalls,0);
 native=true; // even a delayed native signal cannot revive the aborted candidate
 assert.equal(candidate.ready(request),false);
 assert.equal(candidate.commit(request),false);
 assert.equal(candidate.publish(request),false);
 assert.equal(gate.staged(),true);
 assert.equal(gate.held(),true);
 assert.throws(()=>gate.invoke(()=>{calls++;}),/DKTS_PLUGIN_UPDATE_PENDING/);
 assert.equal(calls,0);
});

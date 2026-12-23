// Synthetic plugin integration only: no instrument, TCP commands or filesystem writes.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const test=require('node:test');
const path=require('node:path');
const source=readFileSync(path.resolve(__dirname,'../integrations/dkds-native/plugin.js'),'utf8');
const from=source.indexOf('  let boundConnectionAdoption=null,boundConnectionFingerprint=null;');
const to=source.indexOf('  const candidateAdmission=',from);
assert.ok(from>=0&&to>from,'private plugin adoption adapter available');
const helper=source.slice(from,to);
function fixture({phase='disconnected',sessionId='',receipt=null,accept=true}={}){
 let incoming=receipt,calls=0;
 const connection={phase,sessionId};
 const measurementRuntime={
  status:()=>({connection}),
  restoreConnectionAdoption(value){
   calls++;
   if(!accept)return false;
   connection.phase=value.state.phase;connection.sessionId=value.nativeGrant?.sessionId||'';
   return true;
  }
 };
 const readCandidate=()=>incoming;
 const restore=vm.runInNewContext(helper+'\nrestoreCandidateConnection',{measurementRuntime,connectionAdoptionHost:{readCandidate}});
 return {restore,setReceipt:value=>{incoming=value;},calls:()=>calls,connection};
}
const owner=Object.fromEntries(['pluginId','ownerId','projectId','tabId','activityId','sessionId','documentGeneration','version'].map(k=>[k,k]));
const receipt={schema:1,ticket:'native-ticket',owner,previousOwner:{...owner,version:'old'},checkpointReceipt:'checkpoint',
 leaseId:'source-lease',nativeGrant:{token:'private-native-token',sessionId:'existing-native-socket',claimedPluginId:owner.pluginId},state:{phase:'connected'}};
test('legacy host may stage disconnected but cannot invent a connected session',()=>{
 const offline=fixture();
 assert.equal(offline.restore(owner,'checkpoint'),true);
 assert.equal(offline.calls(),0);
 const connected=fixture({phase:'connected',sessionId:'legacy-socket'});
 assert.equal(connected.restore(owner,'checkpoint'),false);
 assert.equal(connected.connection.sessionId,'legacy-socket');
 assert.equal(connected.calls(),0);
});
test('exact authenticated candidate receipt adopts once and remains bound',()=>{
 const f=fixture({receipt});
 assert.equal(f.restore({...owner,documentGeneration:'wrong'},'checkpoint'),false);
 assert.equal(f.restore(owner,'wrong-checkpoint'),false);
 assert.equal(f.calls(),0);
 assert.equal(f.restore(owner,'checkpoint'),true);
 assert.equal(f.connection.sessionId,'existing-native-socket');
 assert.equal(f.restore(owner,'checkpoint'),true);
 f.setReceipt(Object.fromEntries(Object.entries(receipt).reverse()));
 assert.equal(f.restore(owner,'checkpoint'),true); // semantic canonical replay, not insertion order
 assert.equal(f.calls(),1);
 f.setReceipt({...receipt,nativeGrant:{...receipt.nativeGrant,sessionId:'different-socket'}});
 assert.equal(f.restore(owner,'checkpoint'),false);
 f.setReceipt(null);
 assert.equal(f.restore(owner,'checkpoint'),false);
 assert.equal(f.calls(),1);
});
test('native runtime verification failure is a deferral, not a reconnect',()=>{
 const f=fixture({receipt,accept:false});
 assert.equal(f.restore(owner,'checkpoint'),false);
 assert.equal(f.connection.phase,'disconnected');
 assert.equal(f.connection.sessionId,'');
 assert.equal(f.calls(),1);
});

test('lost native marker does not skip actual active-run emergency stop',()=>{
 const from=source.indexOf('  function beforeUnload(event){'),to=source.indexOf('  const EXIT_EVENTS=',from);
 assert.ok(from>=0&&to>from);
 let stopped=0,prevented=0,runId=null,running=false,unknown=false;
 const measurementRuntime={hotUpdateStaged:()=>true,hotUpdateTransportProtected:()=>true,
  status:()=>({run:{running},runId,saving:false,shutdownUnknown:unknown}),stop(){stopped++;}};
 const beforeUnload=vm.runInNewContext(source.slice(from,to)+'\nbeforeUnload',{measurementRuntime});
 const event={preventDefault(){prevented++;}};
 beforeUnload(event);assert.equal(stopped,0);assert.equal(prevented,0);
 runId='synthetic-active';running=true;beforeUnload(event);
 assert.equal(stopped,1);assert.equal(prevented,1);
 running=false;unknown=true;beforeUnload(event);
 assert.equal(stopped,2);assert.equal(prevented,2);
});

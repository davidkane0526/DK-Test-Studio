'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const {createIdentityController}=require('../integrations/dkds-native/identity-core.js');
const owner=(g='a',version='1.0.0')=>({pluginId:'com.dkts.keithley-4200',ownerId:'main',projectId:'p',tabId:'t',activityId:'4200',sessionId:'document-'+g,documentGeneration:g.repeat(48),version});
const protocol={IDN_REQUEST:'*IDN?\0',parseIdentity(raw,expected){assert.equal(raw,'SYNTHETIC,LOOPBACK,S-01');if(expected)assert.equal(expected,'S-01');return {model:'synthetic-loopback',serial:'S-01'};}};
async function fixture(t){
 let socket=null,opened=0,exchanges=0,closed=0,connections=0,releaseDelay=null,delayNext=false;
 const peers=new Set();
 const server=net.createServer(peer=>{
  connections++;peers.add(peer);peer.on('close',()=>peers.delete(peer));let pending=Buffer.alloc(0);
  peer.on('data',chunk=>{pending=Buffer.concat([pending,chunk]);while(pending.includes(0)){
    const end=pending.indexOf(0),cmd=pending.subarray(0,end).toString();pending=pending.subarray(end+1);
    assert.equal(cmd,'*IDN?');peer.write('SYNTHETIC,LOOPBACK,S-01\0');
  }});
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;
 t.after(async()=>{socket?.destroy();for(const peer of peers)peer.destroy();await new Promise(resolve=>server.close(resolve));});
 const id='native-loopback-session';
 const tcp={async open(input){opened++;assert.equal(input.host,'127.0.0.1');assert.equal(input.port,port);
   socket=net.createConnection({host:input.host,port:input.port});await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('error',reject);});
   return {sessionId:id,localAddress:socket.localAddress,remoteAddress:socket.remoteAddress,remotePort:socket.remotePort,interfaceName:'loopback',routeStrategy:'synthetic'};
  },
  async exchange(input){exchanges++;assert.equal(input.sessionId,id);assert.ok(socket&&!socket.destroyed);
   const answer=await new Promise((resolve,reject)=>{let bytes=Buffer.alloc(0);
    function read(chunk){bytes=Buffer.concat([bytes,chunk]);if(bytes.includes(0)){socket.off('data',read);resolve({base64:bytes.toString('base64')});}}
    socket.on('data',read);socket.once('error',reject);socket.write(Buffer.from(input.base64,'base64'));
   });
   if(delayNext){delayNext=false;await new Promise(resolve=>{releaseDelay=resolve;});}
   return answer;
  },
  async close(input){assert.equal(input.sessionId,id);closed++;socket?.destroy();return true;}
 };
 return {tcp,id,settings:{host:'127.0.0.1',port,expectedSerial:'S-01'},counts:()=>({opened,exchanges,closed,connections}),delay(){delayNext=true;},release(){releaseDelay?.();}};
}
const nativeGrant=(f,which='old')=>({token:'opaque-native-'+which,sessionId:f.id,claimedPluginId:'com.dkts.keithley-4200'});
function sourceHost(o,f){let abort=false,retire=false;return {host:{readOldOwner:()=>o,canLease:(x,id)=>x===o&&id===f.id?nativeGrant(f):JSON.stringify(x)===JSON.stringify(o)&&id===f.id?nativeGrant(f):null,
 nonce:()=> 'old-lease',canRelease:()=>abort,canRetire:()=>retire},abort(){abort=true;},retire(){retire=true;}};}
const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
function targetHost(receipt){let published=false;return {host:{staged:true,readCandidate:()=>receipt,isPublished:r=>published&&canonical(r)===canonical(receipt)},publish(){published=true;},revoke(){published=false;}};}
const descriptor=(lease,next,f,extra={})=>({schema:1,ticket:'candidate-ticket',owner:next,previousOwner:lease.owner,checkpointReceipt:'checkpoint',leaseId:lease.leaseId,
 nativeGrant:nativeGrant(f,'new'),state:lease.witness.state,...extra});
test('existing same real loopback socket is adopted with zero reconnect or IDN replay, old retired and new denied until native ACK',async t=>{
 const f=await fixture(t),old=owner(),next=owner('b','1.1.0'),host=sourceHost(old,f),source=createIdentityController(f.tcp,protocol,{connectionAdoptionHost:host.host});
 await source.connect(f.settings);assert.deepEqual(f.counts(),{opened:1,exchanges:1,closed:0,connections:1});
 const lease=source.prepareConnectionAdoption(old);assert.equal(lease.ready,true);assert.equal(source.verifyConnectionAdoption(lease.witness),true);
 assert.equal(source.hotUpdateTransportProtected(),true);assert.equal(await source.dispose(),false);await assert.rejects(source.verifyLiveConnection(),/PLUGIN_UPDATE_PENDING/);
 assert.equal(lease.release(),false);
 const receipt=descriptor(lease,next,f),native=targetHost(receipt),candidate=createIdentityController(f.tcp,protocol,{connectionAdoptionHost:native.host});
 assert.equal(candidate.restoreConnectionAdoption({...receipt,nativeGrant:{...receipt.nativeGrant,sessionId:'other'}}),false);
 assert.equal(candidate.restoreConnectionAdoption(receipt),true);assert.equal(candidate.restoreConnectionAdoption(receipt),true);
 assert.equal(candidate.status().sessionId,f.id);assert.equal(candidate.status().identity.serial,'S-01');
 assert.equal(candidate.acknowledgeConnectionAdoption(receipt),true);assert.equal(candidate.acknowledgeConnectionAdoption(receipt),true);
 await assert.rejects(candidate.verifyLiveConnection(),/PLUGIN_UPDATE_PENDING/);assert.equal(await candidate.dispose(),false);
 assert.deepEqual(f.counts(),{opened:1,exchanges:1,closed:0,connections:1});
 native.publish();host.retire();assert.equal(lease.release(),true);assert.equal(source.hotUpdateRetired(),true);assert.equal(await source.dispose(),false);
 // Explicit post-publication verification, not an automatic reconnect/replay.
 await candidate.verifyLiveConnection();assert.equal(candidate.status().sessionId,f.id);assert.deepEqual(f.counts(),{opened:1,exchanges:2,closed:0,connections:1});
 await candidate.dispose();assert.equal(f.counts().closed,1);
});
test('active exchange defers and exact abort resumes source without disconnect; legacy connected has no transferable grant',async t=>{
 const f=await fixture(t),old=owner(),host=sourceHost(old,f),source=createIdentityController(f.tcp,protocol,{connectionAdoptionHost:host.host});
 await source.connect(f.settings);f.delay();const pending=source.verifyLiveConnection();
 assert.equal(source.prepareConnectionAdoption(old).ready,false);
 while(!source.status().verificationPending)await new Promise(resolve=>setImmediate(resolve));
 // The actual TCP response is already framed; hold the JS response delivery.
 await new Promise(resolve=>setTimeout(resolve,30));f.release();await pending;
 const lease=source.prepareConnectionAdoption(old);assert.equal(lease.ready,true);host.abort();assert.equal(lease.release(),true);assert.equal(source.hotUpdateTransportProtected(),false);
 assert.deepEqual(f.counts(),{opened:1,exchanges:2,closed:0,connections:1});await source.disconnect();
 const legacy=createIdentityController(f.tcp,protocol);await legacy.connect(f.settings);assert.equal(legacy.prepareConnectionAdoption(old).ready,false);await legacy.dispose();
});
test('failed candidate drops local state only; fresh native rollback old version restores exact old identity and socket',async t=>{
 const f=await fixture(t),old=owner(),failed=owner('b','1.1.0'),restored=owner('c','1.0.0'),host=sourceHost(old,f),source=createIdentityController(f.tcp,protocol,{connectionAdoptionHost:host.host});
 await source.connect(f.settings);const lease=source.prepareConnectionAdoption(old),bad=descriptor(lease,failed,f),badHost=targetHost(bad),candidate=createIdentityController(f.tcp,protocol,{connectionAdoptionHost:badHost.host});
 assert.equal(candidate.restoreConnectionAdoption(bad),true);assert.equal(candidate.acknowledgeConnectionAdoption(bad),true);
 assert.equal(candidate.rollbackConnectionAdoption({...bad,ticket:'stale'}),false);assert.equal(candidate.rollbackConnectionAdoption(bad),true);assert.equal(candidate.rollbackConnectionAdoption(bad),true);
 assert.equal(candidate.status().phase,'disconnected');assert.equal(await candidate.dispose(),false);
 const rollback=descriptor(lease,restored,f,{ticket:'rollback-ticket',rollbackOfTicket:bad.ticket}),r=targetHost(rollback),oldVersion=createIdentityController(f.tcp,protocol,{connectionAdoptionHost:r.host});
 assert.equal(oldVersion.restoreConnectionAdoption(rollback),true);assert.equal(oldVersion.acknowledgeConnectionAdoption(rollback),true);
 r.publish();host.retire();assert.equal(lease.release(),true);assert.equal(oldVersion.status().identity.serial,'S-01');assert.equal(oldVersion.status().sessionId,f.id);
 assert.deepEqual(f.counts(),{opened:1,exchanges:1,closed:0,connections:1});await oldVersion.dispose();assert.equal(f.counts().closed,1);
});
test('disconnected staged legacy may open only after null publication marker; connected native receipt can never use null fallback',async t=>{
 const f=await fixture(t);let published=false,expected=null;
 const host={staged:true,readCandidate:()=>expected,isPublished:r=>published&&r===null};
 const disconnected=createIdentityController(f.tcp,protocol,{connectionAdoptionHost:host});
 await assert.rejects(disconnected.connect(f.settings),/PLUGIN_UPDATE_PENDING/);published=true;
 await disconnected.connect(f.settings);await disconnected.dispose();
 const wrong=createIdentityController(f.tcp,protocol,{connectionAdoptionHost:{staged:true,readCandidate:()=>({schema:1}),isPublished:r=>r===null}});
 await assert.rejects(wrong.connect(f.settings),/PLUGIN_UPDATE_PENDING/);assert.equal(await wrong.dispose(),false);
});

const fs=require('node:fs'),path=require('node:path');
function measurementApi(){
 let runtime=null;
 const window={DKDSPluginModules:{define(ownerId,name,value){if(name==='measurementRuntime')runtime=value;}}};
 const source=fs.readFileSync(path.join(__dirname,'../integrations/dkds-native/measurement-runtime.js'),'utf8');
 new Function('window',source)(window);assert.ok(runtime);return runtime;
}
function measurementContext(f){
 const calls=[];let running=false;
 const modules={
  'dkts-kxci':protocol,'dkts-identity-core':{createIdentityController},'dkts-capabilities':{},
  'dkts-plan':{createExecutionCoordinator:()=>({status:()=>({state:'idle'})})},
  'dkts-kxci-measurement':{createRunner:()=>({status:()=>({state:running?'running':'idle',running,shutdown:'confirmed'}),stop(){if(!running)throw Error('Synthetic idle runner must not stop');calls.push('runner-stop');running=false;return {state:'idle',running:false};},async dispose(){calls.push('runner-dispose');}})},
  measurementData:{},model:{}
 };
 return {calls,setRunning(){running=true;},ctx:{modules:{require:id=>{if(!modules[id])throw Error('Missing fixture module '+id);return modules[id];}},
  capabilities:{get:id=>['network.tcp','network.tcp.interactive'].includes(id)?{}:null,invoke:async(id,method,payload)=>{
    calls.push(method);assert.equal(id,'network.tcp.interactive');assert.equal(payload.owner,'com.dkts.keithley-4200');
    if(method==='open')return f.tcp.open(payload.settings);
    if(method==='exchange')return f.tcp.exchange(payload);
    if(method==='close')return f.tcp.close(payload);
    throw Error('Unexpected synthetic native operation '+method);
  }},project:{current:()=>({id:'t',projectId:'p',title:'synthetic'})}}};
}
test('measurement runtime combines exact identity+general admission, rebinds shared session without claim, and never disposes old-held runner',async t=>{
 const f=await fixture(t),o=owner(),next=owner('b','1.1.0'),sourceNative=sourceHost(o,f),api=measurementApi(),sourceCtx=measurementContext(f);
 const source=api.createRuntime(sourceCtx.ctx,{wait:async()=>{},connectionAdoptionHost:sourceNative.host});
 await source.connect(f.settings);const lease=source.prepareHotUpdate(o);assert.equal(lease.ready,true);assert.equal(lease.verify(),true);
 assert.equal(lease.connectionAdoption.state.connection.sessionId,f.id);assert.deepEqual(lease.connectionAdoption.runtimeState.sharedSessionIds,[f.id]);
 assert.equal(source.hotUpdateTransportProtected(),true);assert.equal(await source.prepareToClose(),true);assert.equal(await source.dispose(),true);
 assert.deepEqual(sourceCtx.calls,['open','exchange']);
 assert.throws(()=>source.checkConnection(),/PLUGIN_UPDATE_PENDING/);
 const receipt=descriptor({owner:lease.owner,leaseId:lease.connectionAdoption.leaseId,witness:lease.connectionAdoption},next,f,{runtimeState:lease.connectionAdoption.runtimeState});
 const native=targetHost(receipt),candidateCtx=measurementContext(f);let corePublished=false;
 const candidate=api.createRuntime(candidateCtx.ctx,{wait:async()=>{},hotUpdateStaged:true,hotUpdateAuthorityPublished:()=>corePublished,connectionAdoptionHost:native.host});
 assert.equal(candidate.restoreConnectionAdoption({...receipt,runtimeState:{...receipt.runtimeState,sharedSessionIds:['wrong']}}),false);
 assert.equal(candidate.restoreConnectionAdoption(receipt),true);assert.equal(candidate.restoreConnectionAdoption(receipt),true);
 assert.equal(candidate.status().connection.sessionId,f.id);assert.equal(candidate.commitHotUpdateStage(),true);
 assert.equal(candidate.acknowledgeConnectionAdoption(receipt),true);assert.equal(candidate.publishHotUpdateStage(),true);
 assert.equal(candidate.hotUpdateTransportProtected(),true);assert.throws(()=>candidate.checkConnection(),/PLUGIN_UPDATE_PENDING/);
 assert.equal(await candidate.dispose(),true);assert.deepEqual(candidateCtx.calls,[]);
 sourceNative.retire();assert.equal(lease.release(),true);assert.equal(source.hotUpdateRetired(),true);
 corePublished=true; // Core publish ack can precede final native provider authority
 assert.equal(candidate.hotUpdateHeld(),true);assert.throws(()=>candidate.checkConnection(),/PLUGIN_UPDATE_PENDING/);assert.deepEqual(candidateCtx.calls,[]);
 native.publish();
 await candidate.checkConnection();assert.deepEqual(candidateCtx.calls,['exchange']);assert.equal(f.counts().opened,1);assert.equal(f.counts().connections,1);
 native.revoke();candidateCtx.setRunning();
 // A lost marker after publication must not suppress active emergency stop.
 assert.equal(candidate.hotUpdateTransportProtected(),true);candidate.stop();
 assert.deepEqual(candidateCtx.calls,['exchange','runner-stop']);assert.equal(await candidate.dispose(),true);
 assert.equal(f.counts().closed,0);native.publish();await candidate.dispose();
 assert.deepEqual(candidateCtx.calls,['exchange','runner-stop','runner-dispose','close']);assert.equal(f.counts().closed,1);
});
test('runtime refuses unvalidated topology state instead of silently manufacturing wiring confirmation',async t=>{
 const f=await fixture(t),o=owner(),native=sourceHost(o,f),api=measurementApi(),ctx=measurementContext(f);
 const runtime=api.createRuntime(ctx.ctx,{wait:async()=>{},connectionAdoptionHost:native.host});
 await runtime.connect(f.settings);
 // No scanned/verified inventory means even a saved profile cannot be
 // accepted as an exact current connection topology witness.
 runtime.setTopologyProfile({serial:'S-01',signature:'stale',links:[]});
 assert.equal(runtime.prepareHotUpdate(o).ready,false);assert.equal(runtime.hotUpdateTransportProtected(),false);
 assert.equal(f.counts().closed,0);await runtime.dispose();assert.equal(f.counts().closed,1);
});

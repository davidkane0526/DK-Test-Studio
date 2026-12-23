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
 await source.connect(f.settings);const preflight=source.prepareMainHotUpdatePreflight(o);assert.equal(preflight.ready,true);assert.equal(preflight.verify(),true);const lease=source.prepareHotUpdate(o,preflight.preflightId);assert.equal(lease.ready,true);assert.equal(lease.preflightId,preflight.preflightId);assert.equal(lease.verify(),true);assert.equal(preflight.release(),false);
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
 assert.equal(runtime.prepareMainHotUpdatePreflight(o).ready,false);assert.equal(runtime.hotUpdateTransportProtected(),false);
 assert.equal(f.counts().closed,0);await runtime.dispose();assert.equal(f.counts().closed,1);
});

test('logical preflight rejects running work between exchanges; accepted lease blocks new starts before native reserve',async t=>{
 const f=await fixture(t),o=owner(),sourceNative=sourceHost(o,f),ctx=measurementContext(f),api=measurementApi();
 let nativeReserved=false,grantReads=0;
 const canLease=sourceNative.host.canLease;
 sourceNative.host.canLease=(...args)=>{grantReads++;return nativeReserved?canLease(...args):null;};
 const runtime=api.createRuntime(ctx.ctx,{wait:async()=>{},connectionAdoptionHost:sourceNative.host});
 await runtime.connect(f.settings);const before=f.counts();
 ctx.setRunning(); // synthetic run between instrument exchanges (broker idle)
 assert.equal(runtime.prepareMainHotUpdatePreflight(o).ready,false);
 assert.equal(runtime.hotUpdateHeld(),false);assert.equal(grantReads,0);
 assert.deepEqual(f.counts(),before);
 runtime.stop();assert.ok(ctx.calls.includes('runner-stop')); // active emergency stop remains callable
 assert.equal(runtime.prepareHotUpdate(o).ready,false); // no unsafe connected pause-first route
 const first=runtime.prepareMainHotUpdatePreflight(o);assert.equal(first.ready,true);assert.equal(first.verify(),true);
 assert.equal(grantReads,0);assert.deepEqual(f.counts(),before);
 assert.throws(()=>runtime.start(null,true),/PLUGIN_UPDATE_PENDING/);
 assert.throws(()=>runtime.connect(f.settings),/PLUGIN_UPDATE_PENDING/);
 assert.equal(runtime.prepareHotUpdate(o,'wrong-ticket').ready,false);
 assert.equal(runtime.prepareHotUpdate({...o,documentGeneration:'wrong'},first.preflightId).ready,false);
 assert.equal(first.verify(),true);
 assert.equal(first.release(),true);assert.equal(runtime.hotUpdateHeld(),false);
 const second=runtime.prepareMainHotUpdatePreflight(o);assert.equal(second.ready,true);assert.notEqual(first.preflightId,second.preflightId);
 assert.equal(first.release(),false);assert.equal(runtime.hotUpdateHeld(),true);
 assert.equal(runtime.prepareHotUpdate(o,first.preflightId).ready,false);
 assert.equal(runtime.prepareHotUpdate(o,second.preflightId).ready,false); // no native reserve yet
 assert.equal(second.verify(),true);nativeReserved=true;
 const upgraded=runtime.prepareHotUpdate(o,second.preflightId);assert.equal(upgraded.ready,true);
 assert.equal(upgraded.preflightId,second.preflightId);assert.equal(second.release(),false);
 assert.equal(upgraded.release(),false);sourceNative.abort();
 assert.equal(upgraded.release(),true);assert.equal(runtime.hotUpdateHeld(),false);
 assert.equal(f.counts().closed,0);await runtime.dispose();assert.equal(f.counts().closed,1);
});
test('published successor preflights exact second native transfer; abort restores prior authority and same socket survives .264-.266',async t=>{
 const f=await fixture(t),old=owner('a','0.8.264'),middle=owner('b','0.8.265'),next=owner('c','0.8.266'),api=measurementApi();
 const sourceNative=sourceHost(old,f),sourceCtx=measurementContext(f),source=api.createRuntime(sourceCtx.ctx,{wait:async()=>{},connectionAdoptionHost:sourceNative.host});
 await source.connect(f.settings);const p1=source.prepareMainHotUpdatePreflight(old),l1=source.prepareHotUpdate(old,p1.preflightId);assert.equal(l1.ready,true);
 const r1=descriptor({owner:l1.owner,leaseId:l1.connectionAdoption.leaseId,witness:l1.connectionAdoption},middle,f,{runtimeState:l1.connectionAdoption.runtimeState});
 const native1=targetHost(r1),ctx1=measurementContext(f);
 let secondReserve=false,secondAbort=false,secondRetire=false,grantReads=0;
 Object.assign(native1.host,{readOldOwner:()=>secondReserve?middle:null,canLease:(o,id)=>{grantReads++;return secondReserve&&canonical(o)===canonical(middle)&&id===f.id?nativeGrant(f,'middle-source'):null;},nonce:()=> 'middle-lease',canRelease:()=>secondAbort,canRetire:()=>secondRetire});
 const one=api.createRuntime(ctx1.ctx,{wait:async()=>{},hotUpdateStaged:true,hotUpdateAuthorityPublished:()=>true,connectionAdoptionHost:native1.host});
 assert.equal(one.restoreConnectionAdoption(r1),true);assert.equal(one.commitHotUpdateStage(),true);assert.equal(one.acknowledgeConnectionAdoption(r1),true);assert.equal(one.publishHotUpdateStage(),true);
 assert.equal(one.prepareMainHotUpdatePreflight(middle).ready,false); // still staged native authority
 sourceNative.retire();assert.equal(l1.release(),true);native1.publish();
 assert.equal(one.hotUpdateHeld(),false);const before=f.counts();assert.deepEqual(ctx1.calls,[]);
 native1.revoke();assert.equal(one.prepareMainHotUpdatePreflight(middle).ready,false);native1.publish();
 const p2=one.prepareMainHotUpdatePreflight(middle);assert.equal(p2.ready,true);assert.equal(p2.verify(),true);assert.equal(grantReads,0);
 secondReserve=true;native1.revoke(); // native changes current document to exact fresh source scope after local hold
 assert.equal(p2.verify(),true);const l2=one.prepareHotUpdate(middle,p2.preflightId);assert.equal(l2.ready,true);
 assert.equal(l2.connectionAdoption.nativeGrant.token,'opaque-native-middle-source');
 assert.equal(l2.release(),false);secondAbort=true;assert.equal(l2.release(),true);
 assert.equal(one.hotUpdateHeld(),true); // prior publication marker has NOT returned yet
 secondReserve=false;secondAbort=false;native1.publish();assert.equal(one.hotUpdateHeld(),false);
 const p3=one.prepareMainHotUpdatePreflight(middle);assert.equal(p3.ready,true);
 secondReserve=true;native1.revoke();const l3=one.prepareHotUpdate(middle,p3.preflightId);assert.equal(l3.ready,true);
 const r2=descriptor({owner:l3.owner,leaseId:l3.connectionAdoption.leaseId,witness:l3.connectionAdoption},next,f,{runtimeState:l3.connectionAdoption.runtimeState,nativeGrant:nativeGrant(f,'next')});
 const native2=targetHost(r2),ctx2=measurementContext(f),two=api.createRuntime(ctx2.ctx,{wait:async()=>{},hotUpdateStaged:true,hotUpdateAuthorityPublished:()=>true,connectionAdoptionHost:native2.host});
 assert.equal(two.restoreConnectionAdoption(r2),true);assert.equal(two.commitHotUpdateStage(),true);assert.equal(two.acknowledgeConnectionAdoption(r2),true);assert.equal(two.publishHotUpdateStage(),true);
 secondRetire=true;assert.equal(l3.release(),true);assert.equal(one.hotUpdateRetired(),true);native2.publish();
 assert.equal(two.hotUpdateHeld(),false);assert.equal(two.status().connection.sessionId,f.id);assert.deepEqual(f.counts(),before);
 assert.deepEqual(ctx1.calls,[]);assert.deepEqual(ctx2.calls,[]);assert.equal(await one.dispose(),true);assert.equal(f.counts().closed,0);
 await two.dispose();assert.equal(f.counts().closed,1);assert.equal(f.counts().connections,1);
});

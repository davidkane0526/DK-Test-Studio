(()=>{
'use strict';
// Candidate private native mailbox adapter; no generic capability, commands,
// network, instrument or Tauri dispatch. Only the optional verified main SDK
// provides six typed callbacks and a stable locally issued mount session.
const tok=v=>typeof v==='string'&&/^[0-9a-f]{32}$/.test(v)&&!/^0+$/.test(v);
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const count=v=>Number.isSafeInteger(v)&&v>=0;
const permitShape=v=>exact(v,['commitToken','runToken'])&&tok(v.commitToken)&&tok(v.runToken);
const err=()=>Error('Scoped native routine unavailable.');
const stepKinds=new Set(['dc-system','dc-point-by-point']);
const stepAllowed=(step,supportsSmuTimeSystem)=>stepKinds.has(step)||supportsSmuTimeSystem===true&&step==='smu-time-system';
const states=new Set(['reserved','committed','running','stopping','terminal','uncertain','rejected']);
const shutdown=new Set(['not-applicable','not-started','pending','commands-sent','confirmed','unknown','failed']);
const archives=new Set(['not-applicable','pending','archived','failed']);
const outcomes=new Set(['completed','stopped','failed']);
const receiptKeys=['state','outcome','runToken','rows','points','shutdown','archive','stopPending','stopRequested'];
function validReceipt(r){
 return exact(r,receiptKeys)&&states.has(r.state)&&(r.outcome===null||outcomes.has(r.outcome))&&
  (r.runToken===null||tok(r.runToken))&&(r.rows===null||count(r.rows))&&(r.points===null||count(r.points))&&
  shutdown.has(r.shutdown)&&archives.has(r.archive)&&typeof r.stopPending==='boolean'&&typeof r.stopRequested==='boolean'&&!(r.stopPending&&r.stopRequested)&&
  (r.state!=='rejected'||r.runToken===null&&r.rows===null&&r.points===null&&r.outcome===null&&r.shutdown==='not-applicable'&&r.archive==='not-applicable'&&!r.stopPending&&!r.stopRequested);
}
function validSelected(v,supportsSmuTimeSystem){
 return exact(v,['selectionToken','steps','loopCount','canStart','blocker','stopCapability'])&&tok(v.selectionToken)&&
  Array.isArray(v.steps)&&v.steps.length>0&&v.steps.length<=256&&v.steps.every(x=>stepAllowed(x,supportsSmuTimeSystem))&&
  Number.isInteger(v.loopCount)&&v.loopCount>=1&&v.loopCount<=10000&&typeof v.canStart==='boolean'&&
  typeof v.blocker==='string'&&['none','busy','unavailable','disconnected','authorization-required','shutdown-unknown','interlock','unsaved','unsupported','archive-pending','stale-selection'].includes(v.blocker)&&v.stopCapability==='owned-run-only';
}
function createBridge({enabled,session,native,createControl,supportsSmuTimeSystem=false,cryptoImpl=globalThis.crypto}={}){
 if(enabled!==true||!tok(session)||!cryptoImpl?.subtle||typeof createControl!=='function'||
  ['approve','claimStart','claimStop','record','complete','revokeLocal'].some(k=>typeof native?.[k]!=='function'))throw err();
 let lease=null,opening=null,disposed=false;
 const delivered=new Set(),requests=new Map();
 const utf8=new TextEncoder();
 async function hash(s){
  if(typeof s!=='string'||!s.length)throw err();
  const bytes=utf8.encode(s);if(bytes.length>16*1024*1024)throw err();
  const result=await cryptoImpl.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,'0')).join('');
 }
 async function hashes(p){
  const [recipe,binding]=await Promise.all([hash(p.recipeSignature),hash(JSON.stringify([p.binding,p.serial,p.session]))]);return {recipe,binding};
 }
 function request(p,kind){
  if(!lease||!exact(p,kind==='start'?['leaseToken','requestId','selectionToken','recipeSignature','binding','serial','session']:['leaseToken','requestId','runToken']))throw err();
  const r=requests.get(p.requestId);
  if(!r||r.kind!==kind||r.leaseToken!==p.leaseToken||r.leaseToken!==lease.leaseToken||r.key!==(kind==='start'?p.selectionToken:p.runToken)||r.claimed||!lease.live||disposed)throw err();
  return r;
 }
 function revokeLocal(leaseToken){
  if(!lease||leaseToken!==lease.leaseToken)return Promise.resolve(false);
  if(lease.nativeRevoked)return Promise.resolve(true);
  if(lease.retireRequested)return lease.retirePromise||Promise.resolve(false);
  lease.live=false;lease.retireRequested=true;
  lease.retirePromise=Promise.resolve(native.revokeLocal(Object.freeze({session,leaseToken}))).then(ok=>ok===true,()=>false);
  return lease.retirePromise;
 }
 const authority=Object.freeze({
  revokeLocal,
  async approve(p){
   if(!opening||opening.used||disposed||!exact(p,['tab','recipeSignature','binding','serial','session','routineId','steps','loops'])||
     !Array.isArray(p.steps)||!p.steps.length||p.steps.length>256||p.steps.some(x=>!stepAllowed(x,supportsSmuTimeSystem))||!Number.isInteger(p.loops)||p.loops<1||p.loops>10000)throw err();
   const o=opening;o.used=true;const hs=await hashes(p),ownerHint=await hash(JSON.stringify([p.tab,p.routineId]));
   if(disposed||opening!==o)throw err();
   // Only local hashes and bounded stage labels cross this internal IPC.
   // Actual native observed document/project/peer must be the authority.
   const result=await native.approve(Object.freeze({session,ticket:o.ticket,...hs,ownerHint,steps:Object.freeze([...p.steps]),loops:p.loops}));
   if(disposed||opening!==o||!exact(result,['leaseToken','selectionToken'])||!tok(result.leaseToken)||!tok(result.selectionToken))throw err();
   lease={...result,...hs,live:true,nativeRevoked:false,retireRequested:false};return {...result};
  },
  current(leaseToken){return !disposed&&lease?.live===true&&lease.leaseToken===leaseToken;},
  async claimStart(p){
   const r=request(p,'start'),hs=await hashes(p);
   if(disposed||!lease.live||hs.recipe!==lease.recipe||hs.binding!==lease.binding)return null;
   r.claimed=true;
   const permit=await native.claimStart(Object.freeze({session,ticket:r.ticket,leaseToken:p.leaseToken,requestId:p.requestId,selectionToken:p.selectionToken,...hs}));
   if(permit===null)return null;
   if(!permitShape(permit))throw err();r.runToken=permit.runToken;
   return {...permit};
  },
  async claimStop(p){
   const r=request(p,'stop');r.claimed=true;
   return await native.claimStop(Object.freeze({session,ticket:r.ticket,leaseToken:p.leaseToken,requestId:p.requestId,runToken:p.runToken}))===true;
  },
  async record(event){
   if(!exact(event,['leaseToken','requestId','receipt','localEvidence'])||!validReceipt(event.receipt)||!lease||event.leaseToken!==lease.leaseToken||!tok(event.requestId)||
     !exact(event.localEvidence,['runId','archiveReceipt'])||
     (event.localEvidence.runId!==null&&(typeof event.localEvidence.runId!=='string'||!event.localEvidence.runId||event.localEvidence.runId.length>256))||
     (event.localEvidence.archiveReceipt!==null&&(typeof event.localEvidence.archiveReceipt!=='string'||!event.localEvidence.archiveReceipt||event.localEvidence.archiveReceipt.length>65536)))return false;
   const r=requests.get(event.requestId);if(!r||r.leaseToken!==event.leaseToken)return false;
   const expected=r.kind==='stop'?r.key:r.runToken;
   if(event.receipt.runToken!==null&&event.receipt.runToken!==expected)return false;
   // Retired scope cannot start or claim. Exact original callback receipts are
   // still allowed to drain terminal and archival state after native revoke.
   const local=event.localEvidence;
   if(event.receipt.state==='running'&&!local.runId||event.receipt.archive==='archived'&&(!local.runId||!local.archiveReceipt))return false;
   const runFingerprint=local.runId===null?null:await hash(JSON.stringify([event.leaseToken,local.runId]));
   const archiveFingerprint=local.archiveReceipt===null?null:await hash(JSON.stringify([event.leaseToken,local.runId,local.archiveReceipt]));
   const payload=Object.freeze({session,ticket:r.ticket,leaseToken:r.leaseToken,requestId:event.requestId,receipt:Object.freeze({...event.receipt}),runFingerprint,archiveFingerprint});
   try{const ok=await native.record(payload)===true;if(!ok)lease.live=false;return ok;}catch{lease.live=false;return false;}
  }
 });
 const control=createControl(authority);
 if(['open','describe','start','stop','status','revoke','waitDurable','hotUpdateIdle'].some(k=>typeof control?.[k]!=='function'))throw err();
 async function completed(ticket,ok,value){
  // Do not transmit arbitrary exception text or private renderer state.
  const payload={session,ticket,ok,value:ok?value:null};
  return await native.complete(Object.freeze(payload))===true;
 }
 function admit(p){
  if(!tok(p?.ticket)||delivered.has(p.ticket)||disposed)throw err();
  const schema={
   open:['kind','ticket'],selected:['kind','ticket','leaseToken'],
   start:['kind','ticket','leaseToken','requestId','selectionToken'],
   stop:['kind','ticket','leaseToken','requestId','runToken'],
   status:['kind','ticket','leaseToken','startRequestId'],
   revoke:['kind','ticket','leaseToken']
  };
  const keys=Object.hasOwn(schema,p?.kind)?schema[p.kind]:null;
  if(!keys||!exact(p,keys))throw err();
  if(p.kind!=='open'&&(!lease||!tok(p.leaseToken)||p.leaseToken!==lease.leaseToken||(!lease.live&&p.kind!=='revoke')))throw err();
  if(p.kind==='start'||p.kind==='stop'){
   const key=p.kind==='start'?p.selectionToken:p.runToken;
   if(!tok(p.requestId)||!tok(key)||requests.has(p.requestId)||p.kind==='start'&&key!==lease.selectionToken)throw err();
   requests.set(p.requestId,{kind:p.kind,ticket:p.ticket,leaseToken:p.leaseToken,key,claimed:false,runToken:null});
  }
  if(p.kind==='status'&&!tok(p.startRequestId))throw err();
  delivered.add(p.ticket);
 }
 async function deliver(p){
  // A real native mailbox ticket can arrive just after local revoke.
  // The native broker alone authenticates it. Return a bounded failure
  // completion so an actual queued, never-claimed callback can retire;
  // do not re-ack an already admitted/replayed ticket.
  try{admit(p);}catch{
   if(tok(p?.ticket)&&!delivered.has(p.ticket))await completed(p.ticket,false,null).catch(()=>{});
   throw err();
  }
  let value;
  try{
   switch(p.kind){
    case 'open':
     if(opening||lease?.live||lease&&!control.hotUpdateIdle())throw err();
     requests.clear();opening={ticket:p.ticket,used:false};
     try{value=await control.open();if(!validSelected(value,supportsSmuTimeSystem)||value.selectionToken!==lease?.selectionToken)throw err();}
     finally{opening=null;}
     break;
    case 'selected':value=control.describe();if(!validSelected(value,supportsSmuTimeSystem)||value.selectionToken!==lease.selectionToken)throw err();break;
    case 'start':value=await control.start({requestId:p.requestId,selectionToken:p.selectionToken});if(!validReceipt(value))throw err();break;
    case 'stop':value=await control.stop({requestId:p.requestId,runToken:p.runToken});if(!validReceipt(value))throw err();break;
    case 'status':value=control.status({startRequestId:p.startRequestId});if(!validReceipt(value))throw err();break;
    case 'revoke':
     lease.live=false;lease.nativeRevoked=true;control.ackNativeRevoked?.(p.leaseToken);control.revoke();await control.waitDurable();value=Object.freeze({idle:control.hotUpdateIdle()===true});break;
    default:throw err();
   }
  }catch{
   // Native retains claim uncertainty on failed/lost responses. Do not
   // reissue local execution or manufacture a terminal receipt.
   await completed(p.ticket,false,null).catch(()=>{});throw err();
  }
  if(!await completed(p.ticket,true,value))throw err();
  return value;
 }
 return Object.freeze({
  deliver,
  // Explicit owner revocation invalidates before waiting for exact old callbacks.
  revokeLocal(){if(lease)void revokeLocal(lease.leaseToken);opening=null;control.revoke();},
  async dispose({nativeClosed=false}={}){
   if(lease){if(nativeClosed){lease.live=false;lease.nativeRevoked=true;control.ackNativeRevoked?.(lease.leaseToken);}else await revokeLocal(lease.leaseToken);}
   disposed=true;opening=null;control.revoke();await control.waitDurable();
   if(nativeClosed&&(control.hotUpdateIdle()!==true||control.retireForReplacement?.()!==true))throw err();
  },
  hotUpdateIdle:()=>control.hotUpdateIdle()===true
 });
}
window.DKDSPluginModules.define('com.dkts.keithley-4200','pairedRoutineBridge',Object.freeze({createBridge}),{replace:true});
})();

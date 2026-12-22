'use strict';
// Diagnostic only: no archive, signature, path, dynamic error or plugin text leaves this fixture.
const fs=require('node:fs');
const MAX_RECORD=30*1024*1024;
const id='com.dkts.keithley-4200';
const renderMarks=Object.freeze([
 'scan-enter','scan-native-missing','scan-native-enter','scan-native-error','scan-native-empty','scan-native-selected',
 'scan-native-fallback','load-enter','load-ok','load-failed','activate-enter','activate-active','activate-failed',
 'keep-enter','keep-ok','keep-failed','restore-enter','restore-ok','restore-failed',
 'top-click','top-route-native','top-route-embedded','top-resolved-native','top-resolved-other','top-rejected'
]);
const registryStates=Object.freeze(['absent','builtin-259-active','builtin-259-inactive','override-260-active','override-260-inactive','other']);
const nativeMarks=Object.freeze([
 'host-setup','tauri-builder-returned','fixture-official-mailbox-ready','fixture-official-witness-start-failed',
 'fixture-official-dispatch','fixture-official-generation-not-ready','fixture-official-document-rejected','fixture-official-document-ok','fixture-official-configured','fixture-official-configured-failed',
 'fixture-official-check-enter','fixture-official-check-catalog-failed','fixture-official-check-catalog-ok','fixture-official-check-core-ok',
 'fixture-official-install-enter','fixture-official-install-catalog-failed','fixture-official-install-catalog-ok',
 'fixture-official-archive-enter','fixture-official-consent-enter','fixture-official-dkts-archive-rejected','fixture-official-dkts-hold',
 'fixture-official-dkts-persisted','fixture-official-dkts-cancelled','fixture-official-dkts-stale-rejected','fixture-official-dkts-top-verified',
 'fixture-official-list-enter','fixture-official-list-read-ok','fixture-official-list-read-failed','fixture-official-list-selected',
 'fixture-official-list-none','fixture-official-list-verify-ok','fixture-official-list-verify-failed','fixture-official-list-top-ok',
 'fixture-official-list-top-failed','fixture-official-list-build-failed','fixture-official-list-loaded-trial',
 'fixture-official-list-loaded-kept','fixture-official-list-fallback-loaded','fixture-official-list-fallback',
 'fixture-official-settle-keep-enter','fixture-official-settle-restore-enter','fixture-official-settle-refused',
 'fixture-official-settle-keep-saved','fixture-official-settle-restore-saved',
 'fixture-top-enter','fixture-top-catalog-builtin','fixture-top-signed-grant','fixture-top-signed-refused','fixture-top-spec-ok','fixture-top-session-refused','fixture-top-child-built','fixture-top-child-build-failed','fixture-top-bootstrap','fixture-top-ready-mismatch','fixture-top-failed'
]);
function exactKeys(obj,keys){
 return !!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join(',')===keys;
}
function candidate(row,archive){
 if(!exactKeys(row,archive?'archive,index,signature':'index,signature')||typeof row.index!=='string'||row.index.length>21848||
    typeof row.signature!=='string'||!row.signature.length||row.signature.length>5464||
    (archive&&(typeof row.archive!=='string'||!row.archive.length)))return false;
 try{
  const raw=Buffer.from(row.index,'base64');
  if(raw.length<1||raw.length>16*1024||raw.toString('base64')!==row.index)return false;
  const idx=JSON.parse(raw.toString('utf8'));
  return idx?.id===id&&idx.version==='0.8.260';
 }catch{return false;}
}
function recordState(filename){
 let fd;
 try{
  const st=fs.lstatSync(filename);
  if(!st.isFile()||st.size<1||st.size>MAX_RECORD)return 'invalid';
  fd=fs.openSync(filename,'r');
  const s=fs.fstatSync(fd);
  if(!s.isFile()||s.size!==st.size||s.ino!==st.ino||s.dev!==st.dev)return 'invalid';
  const bytes=Buffer.alloc(s.size);
  let n=0;while(n<bytes.length){const c=fs.readSync(fd,bytes,n,bytes.length-n,null);if(c===0)return 'invalid';n+=c;}
  if(fs.readSync(fd,Buffer.alloc(1),0,1,null)!==0)return 'invalid';
  const row=JSON.parse(bytes.toString('utf8'));
  if(!exactKeys(row,'previous,selected,trial,watermark')||typeof row.trial!=='boolean'||
    row.previous!==null||(row.watermark!==null&&!candidate(row.watermark,false)))return 'invalid';
  if(row.selected===null)return row.trial?'invalid':'rolled-back';
  if(!candidate(row.selected,true))return 'invalid';
  if(row.trial)return 'trial-selected';
  return row.watermark?'kept-selected':'invalid';
 }catch(e){return e.code==='ENOENT'?'missing':'invalid';}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
function rendererState(value){
 if(!exactKeys(value,'phases,registry')||!Array.isArray(value.phases)||value.phases.length>renderMarks.length||
    !value.phases.every(mark=>renderMarks.includes(mark))||new Set(value.phases).size!==value.phases.length||
    !registryStates.includes(value.registry))return null;
 return {phases:value.phases,registry:value.registry};
}
function nativeState(trace){
 const actual=new Set(String(trace).split('\n').map(row=>row.split('\t',1)[0]));
 return nativeMarks.filter(mark=>actual.has(mark));
}
module.exports={recordState,rendererState,nativeState,renderMarks,registryStates};

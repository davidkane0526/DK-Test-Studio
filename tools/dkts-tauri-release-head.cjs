'use strict';
// Future-only metadata coordination for the Tauri publisher. The tested
// source/installer/tag remains the original workflow SHA. Only the distinct
// recovery plugin's request lane can advance the branch under this policy.
const crypto=require('node:crypto');
const requestPath='updates/plugin-recovery/request.json';
const ancestors=new Set(['updates','updates/plugin-recovery']);
const oid=/^[a-f0-9]{40}$/;
const releaseMarker='[dkts-plugin-recovery-publish]';
const maxDistance=8,maxEntries=20000,maxRequestBytes=4096;
const fail=reason=>{throw Error('Preview branch advanced outside the approved recovery-request-only lane: '+reason);};
function requireOid(value){if(typeof value!=='string'||!oid.test(value))fail('invalid Git object identity');return value;}
function checkedCommit(raw,expected){
 if(!raw||raw.sha!==expected||!Array.isArray(raw.parents))fail('commit response identity');
 return {tree:requireOid(raw.tree?.sha),parents:raw.parents,message:raw.message};
}
function completeTree(raw,expected){
 if(!raw||raw.sha!==expected||raw.truncated!==false||!Array.isArray(raw.tree)||raw.tree.length>maxEntries)fail('incomplete or oversized recursive Git tree');
 const result=new Map();
 for(const entry of raw.tree){
  const p=entry.path,valid=typeof p==='string'&&p.length>0&&p.length<=4096&&!/[\\\x00]/.test(p)&&
   p.split('/').every(part=>part&&part!=='.'&&part!=='..');
  if(!valid||result.has(p)||typeof entry.sha!=='string'||!oid.test(entry.sha))fail('invalid or duplicate tree entry');
  const key=entry.type+':'+entry.mode;
  if(!['tree:040000','blob:100644','blob:100755','blob:120000','commit:160000'].includes(key))fail('unexpected Git tree entry type or mode');
  result.set(p,{type:entry.type,mode:entry.mode,sha:entry.sha});
 }
 for(const p of result.keys()){
  const at=p.lastIndexOf('/');
  if(at!==-1&&result.get(p.slice(0,at))?.type!=='tree')fail('missing parent directory in full tree');
 }
 return result;
}
function recoveryOnlyChange(before,after){
 if(before.size!==after.size)fail('tree path inventory differs');
 const old=before.get(requestPath),next=after.get(requestPath);
 if(old?.type!=='blob'||next?.type!=='blob'||old.mode!=='100644'||next.mode!=='100644'||old.sha===next.sha)fail('request is missing, not ordinary, or unchanged');
 for(const [p,a] of before){
  const b=after.get(p);
  if(!b||a.type!==b.type||a.mode!==b.mode)fail('tree path/type/mode changed');
  if(p===requestPath)continue;
  if(ancestors.has(p)){
   if(a.type!=='tree'||a.sha===b.sha)fail('recovery directory tree identity is inconsistent');
  }else if(a.sha!==b.sha)fail('unexpected non-request object changed');
 }
 return next.sha;
}
function validRecoveryBlob(raw,expected){
 if(!raw||raw.sha!==expected||raw.encoding!=='base64'||typeof raw.content!=='string'||!Number.isSafeInteger(raw.size)||
   raw.size<1||raw.size>maxRequestBytes||raw.content.length>maxRequestBytes*2)fail('invalid recovery request object');
 const compact=raw.content.replace(/[\r\n]/g,'');
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(compact))fail('invalid recovery request encoding');
 const bytes=Buffer.from(compact,'base64');
 if(bytes.length!==raw.size||bytes.toString('base64')!==compact||
   crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==expected)fail('recovery request Git object identity');
 const text=bytes.toString('utf8');let row;
 try{row=JSON.parse(text);}catch{fail('invalid recovery request JSON');}
 if(!row||Array.isArray(row)||typeof row!=='object'||Object.keys(row).sort().join(',')!=='coreCommit,sourceCommit,version'||
  typeof row.sourceCommit!=='string'||typeof row.coreCommit!=='string'||typeof row.version!=='string'||
  !oid.test(row.sourceCommit)||!oid.test(row.coreCommit)||
  !/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(row.version||''))fail('recovery request schema');
 const version=row.version.split('.').map(Number);
 if(version[0]===0&&(version[1]<8||(version[1]===8&&version[2]<259)))fail('recovery request is below supported channel floor');
 // Exclude duplicate keys and hidden extra material while accepting the
 // current compact or standard two-space formatting, optional final LF.
 const forms=[JSON.stringify(row),JSON.stringify(row,null,2)];
 if(!forms.some(form=>text===form||text===form+'\n'))fail('recovery request encoding is noncanonical');
 return row;
}
async function resolveMetadataHead({expected,observed,readCommit,readTree,readBlob}){
 requireOid(expected);requireOid(observed);
 if(expected===observed)return observed;
 const chain=[],seen=new Set();let cursor=observed;
 while(cursor!==expected){
  if(chain.length>=maxDistance)fail('too many intervening commits');
  if(seen.has(cursor))fail('commit chain cycle');
  seen.add(cursor);
  const child=checkedCommit(await readCommit(cursor),cursor);
  if(child.parents.length!==1||typeof child.message!=='string'||
   child.message.split(releaseMarker).length!==2||
   /\[dkts-tauri-preview-/.test(child.message))fail('intervening commit is not a dedicated recovery request');
  chain.push(child);
  cursor=requireOid(child.parents[0]?.sha);
 }
 const base=checkedCommit(await readCommit(expected),expected);
 let before=completeTree(await readTree(base.tree),base.tree);
 // Every intervening commit, not just the endpoints, must be request-only.
 for(const step of chain.reverse()){
  const after=completeTree(await readTree(step.tree),step.tree);
  const requestSha=recoveryOnlyChange(before,after);
  validRecoveryBlob(await readBlob(requestSha),requestSha);
  before=after;
 }
 return observed;
}
module.exports={resolveMetadataHead,completeTree,recoveryOnlyChange,validRecoveryBlob,requestPath,maxDistance};

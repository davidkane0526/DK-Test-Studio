'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {resolveMetadataHead,completeTree,validRecoveryBlob,requestPath,maxDistance}=require('./dkts-tauri-release-head.cjs');
const id=n=>n.toString(16).padStart(40,'0');
const base=id(1),head=id(2),next=id(3),source=id(90);
const marker='Release independent plugin [dkts-plugin-recovery-publish]';
function blob(row){
 const text=typeof row==='string'?row:JSON.stringify(row,null,2)+'\n',bytes=Buffer.from(text);
 const sha=crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 return {sha,size:bytes.length,encoding:'base64',content:bytes.toString('base64')};
}
const request=version=>({sourceCommit:id(41),coreCommit:id(42),version});
const leaf=(path,sha,mode='100644',type='blob')=>({path,sha,mode,type});
const dir=(p,n)=>leaf(p,id(n),'040000','tree');
const constant=[dir('src',70),leaf('src/app.js',source),dir('updates/tauri-preview',71),
 leaf('updates/tauri-preview/latest.json',id(72)),leaf('updates/tauri-preview/release-request.json',id(73)),leaf('package.json',id(74))];
function fixture(){
 const blobs=new Map(),trees=new Map(),commits=new Map(),calls=[];
 const commit=(commitSha,parent,v,n,change=(entries)=>entries,msg=marker)=>{
  const b=blob(v);blobs.set(b.sha,b);
  const treeSha=id(n);
  const tree=change([...constant.map(e=>({...e})),dir('updates',n+100),dir('updates/plugin-recovery',n+200),leaf(requestPath,b.sha)]);
  trees.set(treeSha,{sha:treeSha,truncated:false,tree});
  commits.set(commitSha,{sha:commitSha,message:msg,parents:parent?[{sha:parent}]:[],tree:{sha:treeSha}});
 };
 commit(base,null,request('0.8.261'),11,undefined,'Tauri [dkts-tauri-preview-publish]');
 commit(head,base,request('0.8.262'),12);
 const read=(kind,map)=>async key=>{calls.push([kind,key]);assert.ok(map.has(key),kind+': missing fixture');return map.get(key);};
 const check=(observed=head)=>resolveMetadataHead({expected:base,observed,
   readCommit:read('commit',commits),readTree:read('tree',trees),readBlob:read('blob',blobs)});
 return {check,commit,blobs,trees,commits,calls};
}
test('unchanged exact SHA bypasses metadata lookup, preserves tested source identity',async()=>{
 const f=fixture();assert.equal(await f.check(base),base);assert.deepEqual(f.calls,[]);
});
test('single exact metadata-only request commit and linear repeated independent requests',async()=>{
 const f=fixture();assert.equal(await f.check(),head);
 f.commit(next,head,request('0.8.263'),13);
 assert.equal(await f.check(next),next);
 assert.ok(f.calls.some(([kind,key])=>kind==='commit'&&key===base));
});
test('reject source content, app release request, app index, executable mode, addition/deletion and unexpected subtree changes',async()=>{
 for(const change of [
  xs=>xs.map(x=>x.path==='src/app.js'?{...x,sha:id(89)}:x),
  xs=>xs.map(x=>x.path==='updates/tauri-preview/release-request.json'?{...x,sha:id(89)}:x),
  xs=>xs.map(x=>x.path==='updates/tauri-preview/latest.json'?{...x,sha:id(89)}:x),
  xs=>xs.map(x=>x.path==='src/app.js'?{...x,mode:'100755'}:x),
  xs=>[...xs,leaf('added',id(89))],xs=>xs.filter(x=>x.path!=='package.json'),
  xs=>xs.map(x=>x.path==='src'?{...x,sha:id(89)}:x),
  xs=>[...xs,dir('empty',79)],
  xs=>xs.map(x=>x.path===requestPath?{...x,mode:'120000'}:x),
  xs=>xs.filter(x=>x.path!==requestPath)
 ]){
  const f=fixture();f.commit(head,base,request('0.8.262'),12,change);
  await assert.rejects(f.check(),/approved recovery-request-only lane/);
 }
});
test('reject source mutation and restoration in intermediate commit even if final inventory is metadata-only',async()=>{
 const f=fixture();
 f.commit(head,base,request('0.8.262'),12,xs=>xs.map(x=>x.path==='src/app.js'?{...x,sha:id(89)}:x));
 f.commit(next,head,request('0.8.263'),13);
 await assert.rejects(f.check(next),/non-request object changed/);
});
test('reject unrelated source history, unexpected marker, merge, cycle, and excessive chain',async()=>{
 {
  const f=fixture();f.commit(head,base,request('0.8.262'),12,undefined,'Ordinary commit');
  await assert.rejects(f.check(),/not a dedicated/);
 }
 {
  const f=fixture();f.commit(head,base,request('0.8.262'),12,undefined,marker+' [dkts-tauri-preview-publish]');
  await assert.rejects(f.check(),/not a dedicated/);
 }
 {
  const f=fixture();f.commits.get(head).parents.push({sha:id(91)});
  await assert.rejects(f.check(),/not a dedicated/);
 }
 {
  const f=fixture();f.commits.get(head).parents=[{sha:head}];
  await assert.rejects(f.check(),/cycle/);
 }
 {
  const f=fixture();let prior=head;
  for(let i=0;i<maxDistance;i++){const commit=id(10+i);f.commit(commit,prior,request('0.8.'+(263+i)),30+i);prior=commit;}
  await assert.rejects(f.check(prior),/too many/);
 }
});
test('reject incomplete or inconsistent tree API response and duplicated paths',async()=>{
 for(const alter of [t=>{t.truncated=true;},t=>{delete t.truncated;},t=>{t.tree.push(t.tree[0]);},t=>{t.tree=t.tree.filter(e=>e.path!=='updates');},t=>{t.sha=id(91);}]){
  const f=fixture();alter(f.trees.get(id(12)));await assert.rejects(f.check(),/approved recovery-request-only lane/);
 }
});
test('request must be ordinary exact schema, canonical JSON and actual immutable Git blob bytes',async()=>{
 for(const invalid of [request('0.8.258'),{...request('0.8.262'),unexpected:true},{...request('0.8.262'),sourceCommit:[id(41)]},
  '{"sourceCommit":"'+id(41)+'","sourceCommit":"'+id(41)+'","coreCommit":"'+id(42)+'","version":"0.8.262"}', 'null','invalid JSON']){
  const f=fixture();f.commit(head,base,invalid,12);
  await assert.rejects(f.check(),/approved recovery-request-only lane/);
 }
 const b=blob(request('0.8.262'));assert.equal(validRecoveryBlob(b,b.sha).version,'0.8.262');
 assert.throws(()=>validRecoveryBlob({...b,content:blob(request('0.8.263')).content},b.sha),/Git object identity/);
});
test('publisher keeps source evidence and public tag on tested original SHA, uses verified current head only for index CAS, recovery strict',()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'dkts-tauri-preview-release.cjs'),'utf8');
 assert.match(source,/verifyBaseline\(directory,expected,latest,publicKeyFile,artifact,signatureFile,corePin\(\)\)/);
 assert.match(source,/target_commitish:expected/);
 assert.match(source,/verifyTag\(tag,expected\)/);
 assert.match(source,/const indexHead=allowRecoveryRequestAdvance\?await reviewedPublishHead\(expected\):expected/);
 assert.match(source,/expectedHeadOid:indexHead/);
 assert.match(source,/await commitIndex\(expected,latest,\{allowRecoveryRequestAdvance:true\}\)/);
 assert.match(source.split('async function recoverPublishedIndex')[1],/await commitIndex\(expected,latest\)/);
});

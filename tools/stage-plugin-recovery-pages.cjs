'use strict';
// Assemble the old and signed compatible channels into one Pages snapshot.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {sha,filename,compare,base,name,validDescriptor,verifiedDirectory}=require('./plugin-recovery-channel.cjs');
const ROOT='https://github.com/davidkane0526/DK-Test-Studio/releases/download/';
const legacy={version:'0.8.258',descriptorSha256:'4f156692c7bab80f6229853b4855db71fe7b90b2ba613b5ecc3f3a8624b2cb36',archiveSha256:'ace8a9a7f61923ab2a417f5101041772a52591ec42e3436acb32935c073a702f',bytes:1935618};
const dig=/^[a-f0-9]{64}$/,commit=/^[a-f0-9]{40}$/,ver=/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/;
const history='recovery-releases.json';
function validateLock(lock){
 if(!lock||Object.keys(lock).sort().join(',')!=='releases,schema'||lock.schema!==1||!Array.isArray(lock.releases)||lock.releases.length>200)throw Error('Invalid compatible release lock');
 let prior='0.8.258';for(const r of lock.releases){if(!r||Object.keys(r).sort().join(',')!=='archiveSha256,bytes,commit,descriptorSha256,signatureSha256,version'||!ver.test(r.version||'')||compare(r.version,prior)<=0||!commit.test(r.commit||'')||![r.archiveSha256,r.descriptorSha256,r.signatureSha256].every(x=>dig.test(x||''))||!Number.isSafeInteger(r.bytes)||r.bytes<1||r.bytes>10*1024*1024)throw Error('Invalid or nonmonotonic recovery release pin');prior=r.version;}
 return lock;
}
function assertHistory(prior,next){validateLock(prior);validateLock(next);if(prior.releases.length>next.releases.length)throw Error('Cannot remove published compatible releases');for(let i=0;i<prior.releases.length;i++)assert.deepEqual(next.releases[i],prior.releases[i],'Published recovery release pin is immutable');}
async function read(url,max,{allow404=false,release=false}={}){
 let res=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(90000),headers:{'Cache-Control':'no-cache'}});
 if(res.status===404&&allow404)return null;
 if(release&&[301,302,303,307,308].includes(res.status)){const to=new URL(res.headers.get('location'));if(to.protocol!=='https:'||to.hostname!=='release-assets.githubusercontent.com'||to.username||to.password||to.port||to.hash)throw Error('Unexpected artifact redirect');res=await fetch(to,{redirect:'error',signal:AbortSignal.timeout(90000)});}
 if(res.status!==200||!res.body)throw Error('Release or Pages asset unavailable: '+new URL(url).pathname);
 const chunks=[];let n=0;for await(const c of res.body){n+=c.length;if(n>max)throw Error('Release asset exceeds bound');chunks.push(c);}return Buffer.concat(chunks,n);
}
function check(data,digest,bytes){if(!data||sha(data)!==digest||(bytes!==undefined&&data.length!==bytes))throw Error('Pinned asset bytes differ');return data;}
async function recheck(checkpoint,fetchBytes=read){const prior=JSON.parse(fs.readFileSync(checkpoint,'utf8'));for(const [file,max,key] of [[history,131072,'history'],[name,16384,'index']]){const live=await fetchBytes(base+file,max,{allow404:true});if((live===null)!==(prior[key]===null)||(live&&sha(live)!==prior[key]))throw Error('Compatible channel changed before upload');}}
async function assemble({directory,core,lockPath,previousLegacy,checkpoint,fetchBytes=read,verifyDir=verifiedDirectory}){
 const lock=validateLock(JSON.parse(fs.readFileSync(lockPath,'utf8'))),old=check(fs.readFileSync(previousLegacy),legacy.descriptorSha256),legacyRow=JSON.parse(old);
 if(legacyRow.version!==legacy.version||legacyRow.file!==filename(legacy.version)||legacyRow.sha256!==legacy.archiveSha256||legacyRow.bytes!==legacy.bytes)throw Error('Legacy descriptor does not match fixed 0.8.258 archive');
 const priorHistory=await fetchBytes(base+history,131072,{allow404:true});const priorIndex=await fetchBytes(base+name,16384,{allow404:true});
 if(Boolean(priorHistory)!==Boolean(priorIndex))throw Error('Published recovery channel is incomplete; refusing replacement');
 const prior=priorHistory?validateLock(JSON.parse(priorHistory)):({schema:1,releases:[]});assertHistory(prior,lock);
 if(priorIndex){const last=prior.releases.at(-1);if(!last||sha(priorIndex)!==last.descriptorSha256)throw Error('Published recovery index differs from its lock');}
 const archive=check(await fetchBytes(base+filename(legacy.version),legacy.bytes),legacy.archiveSha256,legacy.bytes);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-pages-recovery-'));const list=[];
 try{
  fs.writeFileSync(path.join(tmp,'latest.json'),old,{flag:'wx'});fs.writeFileSync(path.join(tmp,filename(legacy.version)),archive,{flag:'wx'});
  const reader=require(path.resolve(core,'desktop/plugin-package-reader.js')).readPinnedPluginPackage;
  for(const r of lock.releases){const tag='dkts-plugin-recovery-v'+r.version,origin=ROOT+tag+'/',stage=fs.mkdtempSync(path.join(tmp,'signed-'));const basename=filename(r.version);
   const descriptor=check(await fetchBytes(origin+name,16384,{release:true}),r.descriptorSha256);const signature=check(await fetchBytes(origin+name+'.sig',4096,{release:true}),r.signatureSha256);const zip=check(await fetchBytes(origin+basename,r.bytes,{release:true}),r.archiveSha256,r.bytes);
   for(const [n,b] of [[name,descriptor],[name+'.sig',signature],[basename,zip]])fs.writeFileSync(path.join(stage,n),b,{flag:'wx'});
   const verified=verifyDir(stage,reader),row=verified.row;if(row.version!==r.version||row.commit!==r.commit||row.sha256!==r.archiveSha256||row.bytes!==r.bytes)throw Error('Signed descriptor does not match approved release pin');
   fs.writeFileSync(path.join(tmp,basename),zip,{flag:'wx'});list.push({descriptor,signature});
  }
  if(list.length){const latest=list.at(-1);fs.writeFileSync(path.join(tmp,name),latest.descriptor,{flag:'wx'});fs.writeFileSync(path.join(tmp,name+'.sig'),latest.signature,{flag:'wx'});fs.writeFileSync(path.join(tmp,history),JSON.stringify(lock,null,2)+'\n',{flag:'wx'});}
  // Ensure the previous live snapshot has not moved while fetching and verifying.
  const currentHistory=await fetchBytes(base+history,131072,{allow404:true});const currentIndex=await fetchBytes(base+name,16384,{allow404:true});
  if((priorHistory===null)!==(currentHistory===null)||(priorIndex===null)!==(currentIndex===null)||(priorHistory&&!priorHistory.equals(currentHistory))||(priorIndex&&!priorIndex.equals(currentIndex)))throw Error('Compatible channel changed while staging');
  if(checkpoint)fs.writeFileSync(checkpoint,JSON.stringify({history:priorHistory?sha(priorHistory):null,index:priorIndex?sha(priorIndex):null})+'\n',{flag:'wx'});
  fs.mkdirSync(directory,{recursive:true});for(const n of fs.readdirSync(tmp)){const p=path.join(tmp,n);if(fs.lstatSync(p).isFile())fs.copyFileSync(p,path.join(directory,n),fs.constants.COPYFILE_EXCL);}
  return {legacy:legacy.version,recovery:lock.releases.at(-1)?.version||null,versions:lock.releases.map(r=>r.version)};
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
if(require.main===module){const [directory,core,lockPath,previousLegacy,checkpoint]=process.argv.slice(2);const work=directory==='--recheck'?recheck(core):assemble({directory,core,lockPath,previousLegacy,checkpoint});work.then(result=>{if(result)console.log(JSON.stringify(result));else console.log('Recovery channel unchanged');}).catch(error=>{console.error(error.message);process.exitCode=1;});}
module.exports={validateLock,assertHistory,assemble,recheck,legacy,check};

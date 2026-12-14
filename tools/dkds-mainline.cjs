'use strict';
// A release tag or branch field alone is not proof. Resolve the full ancestry
// of the canonical upstream main independently of the local DKDS cache.
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const repo='davidkane0526/DK-Data-Studio';
const url='https://github.com/'+repo+'.git';
const sha=/^[0-9a-f]{40}$/;
function assertPin(pin){
 if(pin?.repository!==repo||pin.branch!=='main'||!sha.test(pin.commit))
  throw Error('DKTS requires a DKDS main pin from '+repo);
}
function git(cwd,...args){
 const env={...process.env,GIT_TERMINAL_PROMPT:'0',GIT_NO_REPLACE_OBJECTS:'1'};
 for(const k of ['GIT_DIR','GIT_WORK_TREE','GIT_COMMON_DIR','GIT_SHALLOW_FILE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES'])delete env[k];
 return execFileSync('git',args,{cwd,env,encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']}).trim();
}
function mainline(pin,tags=[]){
 assertPin(pin);
 if(tags.some(tag=>!/^v\d+\.\d+\.\d+$/.test(tag)))throw Error('Invalid DKDS version tag');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-main-'));
 try{
  git(tmp,'init','--bare','-q');
  // Commits only; no checkout, scripts, submodules, credentials or branch writes.
  git(tmp,'fetch','--quiet','--no-tags','--no-recurse-submodules','--filter=tree:0',url,'refs/heads/main');
  if(git(tmp,'rev-parse','--is-shallow-repository')!=='false')throw Error('Incomplete DKDS main history');
  const tip=git(tmp,'rev-parse','--verify','FETCH_HEAD^{commit}');
  const ancestry=new Set(git(tmp,'rev-list',tip).split(/\s+/));
  if(!sha.test(tip)||!ancestry.has(tip)||!ancestry.has(pin.commit))
   throw Error('Existing DKDS pin is not reachable from main');
  const refs=new Map();
  if(tags.length){
   const names=tags.flatMap(t=>['refs/tags/'+t,'refs/tags/'+t+'^{}']);
   const rows=git(tmp,'ls-remote','--tags',url,...names);
   for(const line of rows.split(/\r?\n/)){
    const [id,ref,extra]=line.split(/\s+/);
    if(!sha.test(id)||!names.includes(ref)||extra||refs.has(ref))throw Error('Cannot verify DKDS tag refs');
    refs.set(ref,id);
   }
  }
  return {tip,has:commit=>ancestry.has(commit),resolve(tag){
   const ref='refs/tags/'+tag;
   if(!refs.has(ref))throw Error('Cannot resolve DKDS tag '+tag);
   return refs.get(ref+'^{}')||refs.get(ref);
  }};
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
function verifyPin(pin){mainline(pin);return pin.commit;}
if(require.main===module){
 const held=process.argv[2];let pin;
 if(held){
  if(!sha.test(held))throw Error('Invalid held source SHA');
  // The caller checked out the full DKTS main history, not the held source.
  git(process.cwd(),'merge-base','--is-ancestor',held,'HEAD');
  pin=JSON.parse(git(process.cwd(),'show',held+':tools/dkds-pin.json'));
 }else pin=require('./dkds-pin.json');
 console.log('Verified upstream DKDS main ancestry: '+verifyPin(pin));
}
module.exports={mainline,verifyPin,assertPin};

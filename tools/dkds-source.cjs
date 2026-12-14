#!/usr/bin/env node
'use strict';
// The DKDS that DKTS is built from: one commit of DKDS main, recorded in dkds-pin.json.
// node tools/dkds-source.cjs           print the folder of that commit (fetched once, never edited)
// node tools/dkds-source.cjs update    move to the newest DKDS main (workflows read dkds-pin.json when they run)
// node tools/dkds-source.cjs update <commit>    move to that DKDS commit (used to follow a DKDS release)
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {committedDigest,checkSnapshot,ensureLocalOnly}=require('./core-source-integrity.cjs');
const {mainline,assertPin}=require('./dkds-mainline.cjs');
const verifiedArchives=new Set();
const ROOT=path.resolve(__dirname,'..'),PIN_FILE=path.join(__dirname,'dkds-pin.json');
const pin=JSON.parse(fs.readFileSync(PIN_FILE,'utf8'));
assertPin(pin);
const URL='https://github.com/'+pin.repository+'.git';
function git(args,cwd=ROOT){
 const result=spawnSync('git',args,{cwd,encoding:'utf8'});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('git '+args.join(' ')+' failed: '+result.stderr);
 return result.stdout.trim();
}
function sourceFor(selection){
 const override=selection===pin?String(process.env.DKTS_DKDS_SOURCE||'').trim():'';
 const folder=override?path.resolve(override):path.join(ROOT,'.dkts-cache/dkds-pinned',selection.commit);
 if(!override&&!fs.existsSync(path.join(folder,'package.json'))){
  const partial=folder+'.'+process.pid;
  fs.rmSync(partial,{recursive:true,force:true});fs.mkdirSync(partial,{recursive:true});
  git(['init','-q'],partial);git(['config','core.autocrlf','false'],partial);
  git(['fetch','-q','--depth=1',URL,selection.commit],partial);git(['checkout','-q','--detach','FETCH_HEAD'],partial);
  // Tests run in parallel: the first finished checkout wins.
  try{fs.renameSync(partial,folder);}catch(error){
   fs.rmSync(partial,{recursive:true,force:true});
   if(!fs.existsSync(path.join(folder,'package.json')))throw error;
  }
 }
 // Explicit local integration tests may use an edited Core. Never pass it
 // off as a pinned release input; staging independently checks its own copy.
 if(override&&process.env.DKTS_LOCAL_CORE_PREVIEW==='1'){ensureLocalOnly();return folder;}
 if(!fs.existsSync(path.join(folder,'.git'))){
  const key=selection.commit+'@'+folder;
  if(!verifiedArchives.has(key)){checkSnapshot(folder,selection);verifiedArchives.add(key);}
  return folder;
 }
 const head=git(['rev-parse','HEAD'],folder);
 if(head!==selection.commit)throw Error('DKDS source must be at '+selection.commit+', received '+head+' in '+folder);
 return folder;
}
const source=()=>sourceFor(pin);
const file=relative=>path.join(source(),relative);
function update(commit,expectedVersion){
 const main=mainline(pin);
 const next=commit===undefined?main.tip:commit;
 if(!main.has(next))throw Error('Refusing DKDS commit outside main: '+next);
 if(next===pin.commit)return 'Already at '+next;
 // Never use an editable preview or change the current pin for this check.
 const selected={...pin,commit:next};
 const folder=sourceFor(selected);
 selected.sourceTreeSha256=committedDigest(folder,next);
 selected.version=JSON.parse(git(['show',next+':package.json'],folder)).version;
 if(!/^\d+\.\d+\.\d+$/.test(selected.version)||
    (expectedVersion!==undefined&&selected.version!==expectedVersion))
  throw Error('DKDS package version does not match the selected release');
 fs.writeFileSync(PIN_FILE,JSON.stringify(selected,null,1)+'\n');
 return pin.commit+' -> '+next+' (V'+selected.version+')';
}
if(require.main===module){
 try{console.log(process.argv[2]==='update'?update(process.argv[3],process.argv[4]):source());}catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={pin,URL,source,file};

#!/usr/bin/env node
'use strict';
// The DKDS that DKTS is built from: one commit of DKDS main, recorded in dkds-pin.json.
// node tools/dkds-source.cjs           print the folder of that commit (fetched once, never edited)
// node tools/dkds-source.cjs update    move to the newest DKDS main, here and in the workflows
// node tools/dkds-source.cjs update <commit>    move to that DKDS commit (used to follow a DKDS release)
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..'),PIN_FILE=path.join(__dirname,'dkds-pin.json');
const pin=JSON.parse(fs.readFileSync(PIN_FILE,'utf8'));
const URL='https://github.com/'+pin.repository+'.git';
function git(args,cwd=ROOT){
 const result=spawnSync('git',args,{cwd,encoding:'utf8'});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('git '+args.join(' ')+' failed: '+result.stderr);
 return result.stdout.trim();
}
function source(){
 const override=String(process.env.DKTS_DKDS_SOURCE||'').trim();
 const folder=override?path.resolve(override):path.join(ROOT,'.dkts-cache/dkds-pinned',pin.commit);
 if(!override&&!fs.existsSync(path.join(folder,'package.json'))){
  const partial=folder+'.'+process.pid;
  fs.rmSync(partial,{recursive:true,force:true});fs.mkdirSync(partial,{recursive:true});
  git(['init','-q'],partial);git(['config','core.autocrlf','false'],partial);
  git(['fetch','-q','--depth=1',URL,pin.commit],partial);git(['checkout','-q','--detach','FETCH_HEAD'],partial);
  // Tests run in parallel: the first finished checkout wins.
  try{fs.renameSync(partial,folder);}catch(error){
   fs.rmSync(partial,{recursive:true,force:true});
   if(!fs.existsSync(path.join(folder,'package.json')))throw error;
  }
 }
 const head=git(['rev-parse','HEAD'],folder);
 if(head!==pin.commit)throw Error('DKDS source must be at '+pin.commit+', received '+head+' in '+folder);
 return folder;
}
const file=relative=>path.join(source(),relative);
function update(commit){
 const next=commit||git(['ls-remote',URL,'refs/heads/'+pin.branch]).split(/\s/)[0];
 if(!/^[0-9a-f]{40}$/.test(next))throw Error('Cannot read '+pin.branch+' of '+pin.repository);
 if(next===pin.commit)return 'Already at '+next;
 const folder=path.join(ROOT,'.github/workflows');
 for(const name of fs.readdirSync(folder)){
  const at=path.join(folder,name),text=fs.readFileSync(at,'utf8');
  if(text.includes(pin.commit))fs.writeFileSync(at,text.replaceAll(pin.commit,next).replaceAll(pin.commit.slice(0,7),next.slice(0,7)));
 }
 const previous=pin.commit;pin.commit=next;
 pin.version=JSON.parse(fs.readFileSync(file('package.json'),'utf8')).version;
 fs.writeFileSync(PIN_FILE,JSON.stringify(pin,null,1)+'\n');
 return previous+' -> '+next+' (V'+pin.version+')';
}
if(require.main===module){
 try{console.log(process.argv[2]==='update'?update(process.argv[3]):source());}catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={pin,URL,source,file};

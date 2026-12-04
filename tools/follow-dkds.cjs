#!/usr/bin/env node
'use strict';
// The lab edition follows DKDS releases. Used by .github/workflows/follow-dkds.yml.
// node tools/follow-dkds.cjs check           is there a DKDS release newer than the one DKTS uses?
// node tools/follow-dkds.cjs apply <commit>  use that DKDS commit and raise the DKTS version by one
// A DKDS release is a GitHub Release tagged vX.Y.Z that has both the Windows EXE and the Android APK.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..');
const pin=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'dkds-pin.json'),'utf8'));
const TAG=/^v(\d+)\.(\d+)\.(\d+)$/;
const ASSETS=['DK-Data-Studio-Windows-Portable.exe','DK-Data-Studio-Android-arm64.apk'];

function compare(a,b){
 const x=a.split('.').map(Number),y=b.split('.').map(Number);
 for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1;
 return 0;
}
// The newest DKDS release with both installers, or null.
function newestRelease(releases){
 let best=null;
 for(const release of releases){
  const match=TAG.exec(String(release.tag_name||''));
  if(!match||release.draft)continue;
  const names=new Set((release.assets||[]).map(asset=>asset.name));
  if(!ASSETS.every(name=>names.has(name)))continue;
  const version=match.slice(1).join('.');
  if(!best||compare(version,best.version)>0)best={tag:release.tag_name,version};
 }
 return best;
}
async function check(){
 const {repository,version}=pin();
 const headers={accept:'application/vnd.github+json','user-agent':'dkts-follow-dkds'};
 if(process.env.GH_TOKEN)headers.authorization='Bearer '+process.env.GH_TOKEN;
 const response=await fetch('https://api.github.com/repos/'+repository+'/releases?per_page=50',{headers});
 if(!response.ok)throw Error('Cannot read DKDS releases: HTTP '+response.status);
 const best=newestRelease(await response.json());
 if(!best||compare(best.version,version)<=0)return {newer:false,version:best?.version||'',pinned:version};
 const line=execFileSync('git',['ls-remote','https://github.com/'+repository+'.git','refs/tags/'+best.tag],{encoding:'utf8'});
 const commit=line.split(/\s/)[0];
 if(!/^[0-9a-f]{40}$/.test(commit))throw Error('Cannot read the commit of DKDS '+best.tag);
 return {newer:true,version:best.version,commit,pinned:version};
}

// Raise the DKTS version by one patch number and the Android versionCode by one.
function bump(){
 const read=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
 const write=(file,text)=>fs.writeFileSync(path.join(ROOT,file),text);
 const pkg=JSON.parse(read('package.json')),old=pkg.version;
 const [a,b,c]=old.split('.').map(Number),next=[a,b,c+1].join('.');
 pkg.version=next;write('package.json',JSON.stringify(pkg,null,2)+'\n');
 const gradle=read('android/app/build.gradle');
 const code=Number(/versionCode (\d+)/.exec(gradle)?.[1]);
 if(!code||!gradle.includes("versionName '"+old+"'"))throw Error('android/app/build.gradle does not match package.json');
 write('android/app/build.gradle',gradle.replace('versionCode '+code,'versionCode '+(code+1)).replace("versionName '"+old+"'","versionName '"+next+"'"));
 for(const file of ['.github/workflows/ui-update.yml','README.md','BUILD-INFO.md','web/index.html']){
  const text=read(file);
  if(!text.includes('V'+old))throw Error(file+' does not mention V'+old);
  write(file,text.replaceAll('V'+old,'V'+next));
 }
 return {from:old,to:next,versionCode:code+1};
}
function apply(commit){
 if(!/^[0-9a-f]{40}$/.test(String(commit||'')))throw Error('Usage: node tools/follow-dkds.cjs apply <40-character DKDS commit>');
 const moved=execFileSync(process.execPath,[path.join(__dirname,'dkds-source.cjs'),'update',commit],{cwd:ROOT,encoding:'utf8'}).trim();
 return {dkds:moved,dkts:bump()};
}
if(require.main===module){
 const [command,arg]=process.argv.slice(2);
 const run=command==='check'?check():command==='apply'?Promise.resolve(apply(arg)):Promise.reject(Error('Usage: node tools/follow-dkds.cjs check | apply <commit>'));
 run.then(result=>{
  if(command==='check')for(const [key,value] of Object.entries(result))console.log(key+'='+value);
  else console.log(JSON.stringify(result));
 },error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={compare,newestRelease,bump,check};

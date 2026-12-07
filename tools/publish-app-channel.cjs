'use strict';
// Copies the newest verified full release to the GitHub Pages update channel.
// The repository is private, so installed apps cannot read GitHub Releases.
// releases.json keeps the GitHub Releases shape that both updaters already parse.
// Usage (GH_TOKEN required): node tools/publish-app-channel.cjs <pages-app-dir>
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const REPO='davidkane0526/DK-Test-Studio';
const BASE='https://davidkane0526.github.io/DK-Test-Studio/app/';
const TAG=/^dkts-v(\d+)\.(\d+)\.(\d+)-a(\d+)$/;
const UI_BUNDLE='DKDS-UI-bundle.json',LIMIT=180*1024*1024;
// Releases before R-20261207-007 have no Setup package; it is listed when present.
function selectRelease(releases){
 const rows=[];
 for(const release of releases){
  const match=TAG.exec(String(release.tag_name||''));
  if(!match||release.draft)continue;
  const version=match.slice(1,4).join('.'),buildId='a'+match[4],notes=String(release.body||'');
  if(!notes.includes('Build identity: '+buildId)||!notes.includes('Android versionCode: '+(100000+Number(match[4]))))continue;
  const find=name=>(release.assets||[]).find(a=>a.name===name);
  const exe=find(`DKTS-Windows-V${version}-${buildId}.exe`),apk=find(`DKTS-Android-V${version}-${buildId}.apk`);
  if(!exe||!apk)continue;
  const assets=[exe,apk,find(`DKTS-Windows-Setup-V${version}-${buildId}.exe`),find(UI_BUNDLE)].filter(Boolean);
  if(assets.some(a=>!/^sha256:[a-f0-9]{64}$/i.test(a.digest||'')||!Number.isSafeInteger(a.size)||a.size<1||a.size>LIMIT))continue;
  rows.push({release,order:match.slice(1).map(Number),version,buildId,assets});
 }
 rows.sort((a,b)=>{
  const i=a.order.findIndex((n,k)=>n!==b.order[k]);
  return i<0?0:b.order[i]-a.order[i];
 });
 return rows[0]||null;
}
function publish(selected,download,outDir){
 const tag=selected.release.tag_name,folder=path.join(outDir,tag);
 fs.mkdirSync(folder,{recursive:true});
 const assets=selected.assets.map(asset=>{
  download(tag,asset.name,folder);
  const bytes=fs.readFileSync(path.join(folder,asset.name));
  const digest='sha256:'+crypto.createHash('sha256').update(bytes).digest('hex');
  if(bytes.length!==asset.size||digest!==asset.digest.toLowerCase())throw Error('Release asset check failed: '+asset.name);
  return {name:asset.name,size:bytes.length,digest,browser_download_url:BASE+tag+'/'+asset.name};
 });
 const row={tag_name:tag,draft:false,published_at:selected.release.published_at||'',
  body:`Build identity: ${selected.buildId}\nAndroid versionCode: ${100000+Number(selected.buildId.slice(1))}`,assets};
 fs.writeFileSync(path.join(outDir,'releases.json'),JSON.stringify([row],null,1)+'\n');
 return row;
}
function gh(args){
 const result=spawnSync('gh',args,{encoding:'utf8',maxBuffer:64*1024*1024});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('gh '+args.join(' ')+' failed: '+result.stderr);
 return result.stdout;
}
if(require.main===module){
 const outDir=process.argv[2];
 if(!outDir){console.error('usage: publish-app-channel.cjs <pages-app-dir>');process.exit(2);}
 const selected=selectRelease(JSON.parse(gh(['api',`repos/${REPO}/releases?per_page=100`])));
 // Fail instead of deploying a site that has lost its installers.
 if(!selected)throw Error('No verified full release to publish');
 const row=publish(selected,(tag,name,folder)=>gh(['release','download',tag,'--repo',REPO,'--pattern',name,'--dir',folder,'--clobber']),outDir);
 console.log(JSON.stringify(row));
}
module.exports={selectRelease,publish,BASE};

'use strict';
// Publishes the native plugin to the GitHub Pages update channel so the app can
// check for and download it (Pages sends Access-Control-Allow-Origin: *, unlike
// release asset downloads).
// Two addresses. Hosts from before the plugin/host split read
// /plugin/ and cannot load the current plugin, so that address always offers the
// last plugin made for them. Newer hosts read /plugin-2/.
// Usage: node tools/publish-plugin-channel.cjs <dist-dir> <pages-plugin-2-dir> [commit] [--with-format2] [--previous-channel <latest.json>]
//        Pages: append --retain-196-from <dir> --retain-197-from <dir>.
//        node tools/publish-plugin-channel.cjs --check-retained <site-root>
//        node tools/publish-plugin-channel.cjs --old-hosts <pages-plugin-dir>   (GH_TOKEN required)
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const REPO='davidkane0526/DK-Test-Studio';
const OLD_HOSTS=Object.freeze({tag:'dkts-v0.3.65-a304',version:'0.8.106',apiVersion:'1.19.0',
 file:'DKTS-4200A-native-v0.8.106.dkplugin',bytes:903469,
 sha256:'076927a026606e40984b591b86a8e0742b6d5ac31993a2c24d50ba6bc4e25b47',
 commit:'4b50b367c3325c0577ca2581cc7aa5b830c3ce7d',publishedAt:'2026-12-02T15:49:44.666Z'});
// These are the published bytes, NOT what a later source tree builds with
// its current manifest. Never choose a path or a trusted digest from the feed.
const A482_JSON={file:'DKTS-4200A-native-v0.8.195.dkplugin',bytes:1486686,
 sha256:'c2fe7c8d4e93567071af082b2f43bc9bd81c28f54e24c1fc385515aaafabbc6d'};
const PAIR_196=[
 {file:'DKTS-4200A-native-v0.8.196.dkplugin',bytes:1490559,
  sha256:'95311bdcd47c8f01f9e1e5c5a94c21c64803d22ccb8e9e08fa83c84952b607b2'},
 {file:'DKTS-4200A-native-v0.8.196-format2.dkplugin',bytes:1467722,
  sha256:'a14fcfdc574e5490bade012ad4f299c4da5d1df14ef84a7110805a87fc5dcb50'}
];
const PAIR_197=[
 {file:'DKTS-4200A-native-v0.8.197.dkplugin',bytes:1498155,
  sha256:'ac138af3466e946d31a900ea60e481ae7b36b1e0703067fb4c0e1212cce71f3c'},
 {file:'DKTS-4200A-native-v0.8.197-format2.dkplugin',bytes:1475209,
  sha256:'57b12a68741ae8a3ea319081963b0a48f06b09089f205a545c17c7594f12898a'}
];
function readRetained(dir,{file,bytes,sha256}){
 const target=path.join(dir,file),bad=()=>Error('Missing or changed retained plugin: '+file);
 if(!fs.lstatSync(dir).isDirectory())throw bad();
 const stat=fs.lstatSync(target);
 if(!stat.isFile()||stat.size!==bytes)throw bad();
 const body=fs.readFileSync(target);
 if(body.length!==bytes||crypto.createHash('sha256').update(body).digest('hex')!==sha256)throw bad();
 return body;
}
function checkRetained(site){
 for(const row of [A482_JSON,...PAIR_196,...PAIR_197])readRetained(path.join(site,'plugin-2'),row);
 readRetained(path.join(site,'plugin'),OLD_HOSTS);
}
// Explicit opt-in only. Use the selected DKDS SDK; the old pin has no codec.
// The primary file and v1 descriptor still describe the JSON bytes exactly.
function format2Companion(bytes,channel){
 const sdk=require('./dkds-source.cjs').file('tools/sdk/plugin-package-codec.js');
 if(!fs.existsSync(sdk))throw Error('This DKDS selection has no Format 2 SDK; cannot produce a paired channel.');
 const {writeFormat2,readPackage}=require(sdk);
 const {id,version,apiVersion}=channel;
 const input={id,version,apiVersion,bytes:channel.bytes,sha256:channel.sha256,packageFormat:1};
 const source=require('./native-plugin-source.cjs').readSource();
 const assert=require('node:assert/strict');
 assert.deepEqual(JSON.parse(bytes.toString('utf8')),source,'Plugin package differs from the current sources');
 const zip=writeFormat2(bytes,input);
 const info={packageFormat:2,id,version,apiVersion,file:'DKTS-4200A-native-v'+version+'-format2.dkplugin',
  bytes:zip.length,sha256:crypto.createHash('sha256').update(zip).digest('hex')};
 const view=readPackage(zip,{id,version,apiVersion,bytes:info.bytes,sha256:info.sha256,packageFormat:2});
 assert.equal(view.packageFormat,2);
 assert.deepEqual(JSON.parse(Buffer.from(view.schema1Bytes()).toString('utf8')),source,'Format 2 projection differs from the source');
 return {zip,info};
}
// A deployment directory can be rebuilt from scratch. Pass the trusted previous
// plugin-2/latest.json explicitly in that case; never fetch it here.
const semver=/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/;
function comparePrevious(file,next,retained){
 const invalid=()=>Error('Invalid previous plugin-2 descriptor: '+file);
 const stat=fs.lstatSync(file);
 if(!stat.isFile()||stat.size>16384)throw invalid();
 const row=JSON.parse(fs.readFileSync(file,'utf8'));
 const valid=(a,zip)=>a?.id===next.id&&a.version===row.version&&a.apiVersion===next.apiVersion&&
  a.file==='DKTS-4200A-native-v'+row.version+(zip?'-format2':'')+'.dkplugin'&&
  Number.isSafeInteger(a.bytes)&&a.bytes>0&&a.bytes<=10*1024*1024&&typeof a.sha256==='string'&&/^[a-f0-9]{64}$/.test(a.sha256);
 if(row?.schema!==next.schema||typeof row.version!=='string'||!semver.test(row.version)||row.version===OLD_HOSTS.version||
    typeof row.commit!=='string'||row.commit.length>40||typeof row.publishedAt!=='string'||row.publishedAt.length>40||!Number.isFinite(Date.parse(row.publishedAt))||
    !valid(row,false)||(row.packageFormat!==undefined&&row.packageFormat!==1)||
    (row.format2!==undefined&&(!valid(row.format2,true)||row.format2.packageFormat!==2||row.format2.sha256===row.sha256)))throw invalid();
 const prior=retained.get(row.version);
 if(prior&&prior.pair.some(({bytes,sha256},i)=>{
  const old=i?row.format2:row;
  return old?.bytes!==bytes||old.sha256!==sha256;
 }))throw invalid();
 const before=row.version.split('.').map(Number),after=next.version.split('.').map(Number);
 const diff=before.findIndex((x,i)=>x!==after[i]);
 if(diff>=0&&after[diff]<before[diff])throw Error('Refusing an older plugin version');
 if(row.format2&&!next.format2)throw Error('Refusing to drop the Format 2 companion');
 // Do not silently strand the next cached pair on another version bump.
 if(diff>=0&&retained.size&&row.format2&&!prior)throw Error('Missing retention rule for prior plugin: '+row.version);
 if(diff>=0)return false;
 const same=(a,b)=>a.bytes===b.bytes&&a.sha256===b.sha256;
 if(!same(row,next)||(row.format2&&!same(row.format2,next.format2)))throw Error('Plugin version is immutable: '+row.version);
 // The only additive change at the same version is a verified companion.
 if(!!row.format2!==!!next.format2)return false;
 next.commit=row.commit;next.publishedAt=row.publishedAt;
 return true;
}
function stageFiles(out,channel,files,previous,retain196From,retain197From){
 if(Buffer.byteLength(JSON.stringify(channel,null,1)+'\n')>16384||channel.commit.length>40||
    files.some(([,body])=>!body.length||body.length>10*1024*1024))throw Error('Plugin update exceeds channel limits');
 const retained=new Map();
 if(retain197From!==undefined){
  if(!retain196From)throw Error('Retaining 0.8.197 requires the 0.8.196 pair');
  retained.set('0.8.197',{pair:PAIR_197,dir:retain197From});
 }
 if(retain196From!==undefined)retained.set('0.8.196',{pair:PAIR_196,dir:retain196From});
 if(retained.size&&(!previous||!channel.format2))throw Error('Retaining pairs requires the previous channel and Format 2');
 if(previous!==undefined)comparePrevious(previous,channel,retained);
 // Validate all retained inputs before touching the staging tree. A clean
 // redeployment must preserve their bytes even after latest.json advances.
 for(const {pair,dir} of retained.values())for(const asset of pair){
  const body=readRetained(dir,asset),built=files.find(([name])=>name===asset.file);
  if(built&&!built[1].equals(body))throw Error('Plugin asset is immutable: '+asset.file);
  if(!built)files.push([asset.file,body]);
 }
 fs.mkdirSync(out,{recursive:true});
 const latest=path.join(out,'latest.json'),stage=path.join(out,'.dkts-channel-stage'),created=[];
 fs.mkdirSync(stage); // A second local writer must not interleave.
 try{
  const unchanged=fs.existsSync(latest)&&comparePrevious(latest,channel,retained);
  for(const [name,data] of files){
   const target=path.join(out,name);
   if(fs.existsSync(target)){
    const stat=fs.lstatSync(target);
    if(!stat.isFile()||stat.size!==data.length||!fs.readFileSync(target).equals(data))throw Error('Plugin asset is immutable: '+name);
    continue;
   }
   const tmp=path.join(stage,name);
   fs.writeFileSync(tmp,data,{flag:'wx'});fs.linkSync(tmp,target);created.push(target);
  }
  if(!unchanged){
   const tmp=path.join(stage,'latest.json');
   fs.writeFileSync(tmp,JSON.stringify(channel,null,1)+'\n',{flag:'wx'});
   fs.renameSync(tmp,latest); // The only replacement; all named assets exist.
  }
 }catch(error){
  for(const file of created)fs.unlinkSync(file);
  throw error;
 }finally{fs.rmSync(stage,{recursive:true,force:true});}
 return channel;
}
function publish(distDir,outDir,commit='',{withFormat2=false,previousChannel,retain196From,retain197From}={}){
 const manifest=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../integrations/dkds-native/plugin.json'),'utf8'));
 if(typeof manifest.version!=='string'||!semver.test(manifest.version))throw Error('Invalid plugin version');
 const file=`DKTS-4200A-native-v${manifest.version}.dkplugin`;
 const source=path.join(distDir,file);
 if(!fs.existsSync(source))throw Error('Plugin package not built: '+source);
 const bytes=fs.readFileSync(source);
 const pkg=JSON.parse(bytes.toString('utf8'));
 if(pkg?.manifest?.id!==manifest.id||pkg?.manifest?.version!==manifest.version)throw Error('Built package does not match plugin.json');
 const channel={schema:'dkts-plugin-channel-v1',id:manifest.id,version:manifest.version,apiVersion:manifest.apiVersion,
  file,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),
  commit:String(commit||''),publishedAt:new Date().toISOString()};
 const companion=withFormat2?format2Companion(bytes,channel):null;
 const files=[[file,bytes]];
 if(companion){channel.format2=companion.info;files.push([companion.info.file,companion.zip]);}
 return stageFiles(outDir,channel,files,previousChannel,retain196From,retain197From);
}
function downloadRelease(tag,file,folder){
 const result=spawnSync('gh',['release','download',tag,'--repo',REPO,'--pattern',file,'--dir',folder,'--clobber'],{encoding:'utf8'});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('gh release download failed: '+result.stderr);
}
function publishOldHosts(outDir,download=downloadRelease,row=OLD_HOSTS){
 const {tag,file,bytes,sha256}=row;
 fs.mkdirSync(outDir,{recursive:true});
 download(tag,file,outDir);
 const body=fs.readFileSync(path.join(outDir,file));
 if(body.length!==bytes||crypto.createHash('sha256').update(body).digest('hex')!==sha256)throw Error('Plugin for old hosts does not match its record: '+file);
 const {manifest}=JSON.parse(body.toString('utf8'));
 if(manifest?.version!==row.version)throw Error('Plugin for old hosts has another version: '+file);
 const channel={schema:'dkts-plugin-channel-v1',id:manifest.id,version:row.version,apiVersion:row.apiVersion,
  file,bytes,sha256,commit:row.commit,publishedAt:row.publishedAt};
 fs.writeFileSync(path.join(outDir,'latest.json'),JSON.stringify(channel,null,1)+'\n');
 return channel;
}
if(require.main===module){
 const [dist,out,...args]=process.argv.slice(2);
 if(dist==='--check-retained'){
  if(!out||args.length)throw Error('Expected a staged Pages directory');
  checkRetained(out);
  console.log('Verified legacy .106, .195 JSON and all .196/.197 pairs');
  return;
 }
 let previousChannel,retain196From,retain197From;
 if(args.at(-2)==='--retain-197-from'){
  retain197From=args.pop();args.pop();
  if(!retain197From||retain197From.startsWith('--'))throw Error('Expected retained 0.8.197 input directory');
 }
 if(args.at(-2)==='--retain-196-from'){
  retain196From=args.pop();args.pop();
  if(!retain196From||retain196From.startsWith('--'))throw Error('Expected retained 0.8.196 input directory');
 }
 if(args.at(-2)==='--previous-channel'){
  previousChannel=args.pop();args.pop();
  if(!previousChannel||previousChannel.startsWith('--'))throw Error('Expected previous plugin-2/latest.json');
 }
 const withFormat2=args.at(-1)==='--with-format2';
 if(withFormat2)args.pop();
 if(args.length>1||args[0]?.startsWith('--')||((withFormat2||previousChannel||retain196From||retain197From)&&dist==='--old-hosts'))throw Error('Invalid plugin channel option');
 const [commit]=args;
 if(!dist||!out){console.error('usage: publish-plugin-channel.cjs <dist-dir> <pages-plugin-dir> [commit]');process.exit(2);}
 console.log(JSON.stringify(dist==='--old-hosts'?publishOldHosts(out):publish(dist,out,commit,{withFormat2,previousChannel,retain196From,retain197From})));
}
module.exports={publish,publishOldHosts,OLD_HOSTS};

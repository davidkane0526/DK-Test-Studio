'use strict';
// Publishes the native plugin to the GitHub Pages update channel so the app can
// check for and download it (Pages sends Access-Control-Allow-Origin: *, unlike
// release asset downloads).
// Two addresses. Hosts from before the plugin/host split read
// /plugin/ and cannot load the current plugin, so that address always offers the
// last plugin made for them. Newer hosts read /plugin-2/.
// Usage: node tools/publish-plugin-channel.cjs <dist-dir> <pages-plugin-2-dir> [commit] [--with-format2] [--previous-channel <latest.json>]
//        Pages: append --retain-196-from <dir> --retain-197-from <dir> --retain-198-from <dir> --retain-201-from <dir> --retain-204-from <dir>.
//        node tools/publish-plugin-channel.cjs --archive-198-needed <previous-channel>
//        node tools/publish-plugin-channel.cjs --check-retained <site-root> [previous-channel]
//        node tools/publish-plugin-channel.cjs --old-hosts <pages-plugin-dir>   (GH_TOKEN required)
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const REPO='davidkane0526/DK-Test-Studio',SCHEMA='dkts-plugin-channel-v1';
const readManifest=()=>JSON.parse(fs.readFileSync(path.resolve(__dirname,'../integrations/dkds-native/plugin.json'),'utf8'));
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
// Known held .198 projection, not a claim that its Pages URLs are live.
// Only demand this pair after an authentic live channel advertises .198 or later.
const PAIR_198=[
 {file:'DKTS-4200A-native-v0.8.198.dkplugin',bytes:1499265,
  sha256:'87289813357b3323bd4135353e14bb51b0e4954995bef58631aec972f522b4fa'},
 {file:'DKTS-4200A-native-v0.8.198-format2.dkplugin',bytes:1476299,
  sha256:'08fd7363d8b7d2431f95e38b26463a2af19cef3b81cc3da083163144aebe3c4d'}
];
// The first Unit migration published on both channels. Preserve its original
// byte identities even when a cached .201 descriptor outlives a Pages swap.
const PAIR_201=[
 {file:'DKTS-4200A-native-v0.8.201.dkplugin',bytes:1502764,
  sha256:'eb3c27ccc24c5e8b4d2c70d33049d0de4266001432be8b304f5598dd9d82b84e'},
 {file:'DKTS-4200A-native-v0.8.201-format2.dkplugin',bytes:1479708,
  sha256:'3cdb33904684df547beb196545b831ca6e36dc0eb1365979b1f59cd48715f96e'}
];
// A cached .204 channel stays installable after the compatibility release.
const PAIR_204=[
 {file:'DKTS-4200A-native-v0.8.204.dkplugin',bytes:1502865,
  sha256:'3d3d12bfe64808a21e18b797b15cedb27580e1f92a91aa223895e31e3f54c32e'},
 {file:'DKTS-4200A-native-v0.8.204-format2.dkplugin',bytes:1479809,
  sha256:'3c5ddc5b5d85cd1585547dcb5a33ee6156b8f6660af197e3550f19af1b66d37d'}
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
function checkRetained(site,previous){
 const channelDir=path.join(site,'plugin-2');
 const {id,apiVersion}=readManifest(),identity={schema:SCHEMA,id,apiVersion};
 const current=readPrevious(path.join(channelDir,'latest.json'),identity);
 const prior=previous===undefined?current:readPrevious(previous,identity);
 if(versionOrder(current.version,prior.version)<0)throw Error('Refusing an older plugin version');
 for(const row of [A482_JSON,...PAIR_196,...PAIR_197])readRetained(channelDir,row);
 const verified=['.196','.197'];
 for(const [version,pair] of ARCHIVES){
  if(!requiresPair(prior,version,pair)&&versionOrder(current.version,version)>0)
   throw Error('Cannot stage a newer version without the original '+version+' archive');
  if(!requiresPair(current,version,pair))continue;
  for(const asset of pair)readRetained(channelDir,asset);
  verified.push(version.slice(3));
 }
 readRetained(path.join(site,'plugin'),OLD_HOSTS);
 return verified.join('/');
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
function readPrevious(file,next){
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
 return row;
}
function pairMatches(row,pair){
 return pair.every(({bytes,sha256},i)=>{
  const old=i?row.format2:row;
  return old?.bytes===bytes&&old.sha256===sha256;
 });
}
function versionOrder(a,b){
 const right=b.split('.').map(Number);
 return a.split('.').map((v,i)=>Number(v)-right[i]).find(Boolean)||0;
}
const ARCHIVES=new Map([['0.8.198',PAIR_198],['0.8.201',PAIR_201],['0.8.204',PAIR_204]]);
function requiresPair(row,version,pair){
 if(versionOrder(row.version,version)<0)return false;
 if(!row.format2||(row.version===version&&!pairMatches(row,pair)))
  throw Error('Invalid previous plugin-2 descriptor: expected the published '+version+' pair, or a later paired version');
 return true;
}
function archive198Needed(file){
 const {id,apiVersion}=readManifest();
 return requiresPair(readPrevious(file,{schema:SCHEMA,id,apiVersion}),'0.8.198',PAIR_198);
}
function comparePrevious(file,row,next,retained){
 const prior=retained.get(row.version);
 if(prior&&!pairMatches(row,prior.pair))throw Error('Invalid previous plugin-2 descriptor: '+file);
 const different=versionOrder(next.version,row.version);
 if(different<0)throw Error('Refusing an older plugin version');
 if(row.format2&&!next.format2)throw Error('Refusing to drop the Format 2 companion');
 // Do not silently strand the next cached pair on another version bump.
 if(different&&retained.size&&row.format2&&!prior)throw Error('Missing retention rule for prior plugin: '+row.version);
 if(different)return false;
 const same=(a,b)=>a.bytes===b.bytes&&a.sha256===b.sha256;
 if(!same(row,next)||(row.format2&&!same(row.format2,next.format2)))throw Error('Plugin version is immutable: '+row.version);
 // The only additive change at the same version is a verified companion.
 if(!!row.format2!==!!next.format2)return false;
 next.commit=row.commit;next.publishedAt=row.publishedAt;
 return true;
}
function stageFiles(out,channel,files,previous,retain196From,retain197From,retain198From,retain201From,retain204From){
 if(Buffer.byteLength(JSON.stringify(channel,null,1)+'\n')>16384||channel.commit.length>40||
    files.some(([,body])=>!body.length||body.length>10*1024*1024))throw Error('Plugin update exceeds channel limits');
 const retained=new Map();
 if(retain204From!==undefined){
  if(!retain201From)throw Error('Retaining 0.8.204 requires the older 0.8.201 pair');
  retained.set('0.8.204',{pair:PAIR_204,dir:retain204From});
 }
 if(retain201From!==undefined){
  if(!retain198From)throw Error('Retaining 0.8.201 requires the older 0.8.198 pair');
  retained.set('0.8.201',{pair:PAIR_201,dir:retain201From});
 }
 if(retain198From!==undefined){
  if(!retain197From||!retain196From)throw Error('Retaining 0.8.198 requires the older 0.8.196 and 0.8.197 pairs');
  retained.set('0.8.198',{pair:PAIR_198,dir:retain198From});
 }
 if(retain197From!==undefined){
  if(!retain196From)throw Error('Retaining 0.8.197 requires the 0.8.196 pair');
  retained.set('0.8.197',{pair:PAIR_197,dir:retain197From});
 }
 if(retain196From!==undefined)retained.set('0.8.196',{pair:PAIR_196,dir:retain196From});
 if(retained.size&&(!previous||!channel.format2))throw Error('Retaining pairs requires the previous channel and Format 2');
 if(retained.size&&ARCHIVES.has(channel.version)&&!pairMatches(channel,ARCHIVES.get(channel.version)))
  throw Error('The built '+channel.version+' pair differs from its held fingerprints; use a new version for changed bytes');
 if(previous!==undefined){
  const prior=readPrevious(previous,channel);
  if(!retained.size)comparePrevious(previous,prior,channel,retained);
  if(retained.size||versionOrder(prior.version,'0.8.201')>=0){
   for(const [version,pair] of ARCHIVES){
    const archive=requiresPair(prior,version,pair);
    if(archive!==retained.has(version))throw Error(archive?
     'Published channel requires both retained '+version+' packages':version+' is not yet advertised by the previous channel');
    if(!archive&&versionOrder(channel.version,version)>0)
     throw Error('Cannot advance beyond '+version+' before its original pair is advertised and retained');
   }
  }
  if(retained.size)comparePrevious(previous,prior,channel,retained);
 }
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
  const unchanged=fs.existsSync(latest)&&comparePrevious(latest,readPrevious(latest,channel),channel,retained);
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
function publish(distDir,outDir,commit='',{withFormat2=false,previousChannel,retain196From,retain197From,retain198From,retain201From,retain204From}={}){
 const manifest=readManifest();
 if(typeof manifest.version!=='string'||!semver.test(manifest.version))throw Error('Invalid plugin version');
 const file=`DKTS-4200A-native-v${manifest.version}.dkplugin`;
 const source=path.join(distDir,file);
 if(!fs.existsSync(source))throw Error('Plugin package not built: '+source);
 const bytes=fs.readFileSync(source);
 const pkg=JSON.parse(bytes.toString('utf8'));
 if(pkg?.manifest?.id!==manifest.id||pkg?.manifest?.version!==manifest.version)throw Error('Built package does not match plugin.json');
 const channel={schema:SCHEMA,id:manifest.id,version:manifest.version,apiVersion:manifest.apiVersion,
  file,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),
  commit:String(commit||''),publishedAt:new Date().toISOString()};
 const companion=withFormat2?format2Companion(bytes,channel):null;
 const files=[[file,bytes]];
 if(companion){channel.format2=companion.info;files.push([companion.info.file,companion.zip]);}
 return stageFiles(outDir,channel,files,previousChannel,retain196From,retain197From,retain198From,retain201From,retain204From);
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
 if(dist==='--archive-198-needed'){
  if(!out||args.length)throw Error('Expected previous plugin-2/latest.json');
  console.log(archive198Needed(out)?'yes':'no');
  return;
 }
 if(dist==='--check-retained'){
  if(!out||args.length>1)throw Error('Expected a staged Pages directory and optional previous channel');
  const verified=checkRetained(out,args[0]);
  console.log('Verified legacy .106, .195 JSON and all '+verified+' pairs');
  return;
 }
 let previousChannel,retain196From,retain197From,retain198From,retain201From,retain204From;
 if(args.at(-2)==='--retain-204-from'){
  retain204From=args.pop();args.pop();
  if(!retain204From||retain204From.startsWith('--'))throw Error('Expected retained 0.8.204 input directory');
 }
 if(args.at(-2)==='--retain-201-from'){
  retain201From=args.pop();args.pop();
  if(!retain201From||retain201From.startsWith('--'))throw Error('Expected retained 0.8.201 input directory');
 }
 if(args.at(-2)==='--retain-198-from'){
  retain198From=args.pop();args.pop();
  if(!retain198From||retain198From.startsWith('--'))throw Error('Expected retained 0.8.198 input directory');
 }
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
 if(args.length>1||args[0]?.startsWith('--')||((withFormat2||previousChannel||retain196From||retain197From||retain198From||retain201From||retain204From)&&dist==='--old-hosts'))throw Error('Invalid plugin channel option');
 const [commit]=args;
 if(!dist||!out){console.error('usage: publish-plugin-channel.cjs <dist-dir> <pages-plugin-dir> [commit]');process.exit(2);}
 console.log(JSON.stringify(dist==='--old-hosts'?publishOldHosts(out):publish(dist,out,commit,{withFormat2,previousChannel,retain196From,retain197From,retain198From,retain201From,retain204From})));
}
module.exports={publish,publishOldHosts,OLD_HOSTS,archive198Needed};

'use strict';
// One Pages descriptor and one .dkplugin (STORE ZIP) for every DKTS host.
// node tools/publish-plugin-channel.cjs <dist> <site/plugin-2> [commit] [previous/latest.json]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {readSource}=require('./native-plugin-source.cjs');
const {file:coreFile}=require('./dkds-source.cjs');
const schema='dkts-plugin-channel-v1';
const baseUrl='https://davidkane0526.github.io/DK-Test-Studio/plugin-2/';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

function publish(distDir,outDir,commit='',previousChannel){
 const source=readSource(),{id,version,apiVersion}=source.manifest;
 const file='DKTS-4200A-native-v'+version+'.dkplugin',archive=path.join(distDir,file);
 const body=fs.readFileSync(archive);
 const {readPinnedPluginPackage}=require(coreFile('desktop/plugin-package-reader.js'));
 const pin={id,version,apiVersion,packageFormat:2,bytes:body.length,sha256:sha(body)};
 assert.deepEqual(readPinnedPluginPackage(body,pin),source,'ZIP package differs from the current sources');
 const next={schema,...pin,file,url:baseUrl+file,commit,publishedAt:new Date().toISOString()};
 const index=path.join(outDir,'latest.json'),target=path.join(outDir,file);
 const {newerVersion}=require(coreFile('src/core/plugins/package-check-runtime.js'));
 for(const prior of new Set([previousChannel,fs.existsSync(index)?index:null])){
  if(!prior)continue;
  const old=JSON.parse(fs.readFileSync(prior,'utf8'));
  if(old.schema!==schema||old.id!==id||!/^\d+\.\d+\.\d+$/.test(old.version))throw Error('Invalid previous plugin descriptor');
  if(newerVersion(old.version,version))throw Error('Refusing an older plugin version');
  if(old.version===version){
   if(Object.keys(pin).concat('file').some(key=>old[key]!==next[key]))throw Error('Plugin version is immutable: '+version);
   next.commit=old.commit;next.publishedAt=old.publishedAt;
  }
 }
 fs.mkdirSync(outDir,{recursive:true});
 if(fs.existsSync(target)){
  if(!fs.readFileSync(target).equals(body))throw Error('Plugin asset is immutable: '+file);
 }else fs.writeFileSync(target,body,{flag:'wx'});
 const pending=index+'.'+process.pid+'.tmp';
 try{
  fs.writeFileSync(pending,JSON.stringify(next,null,2)+'\n');
  fs.renameSync(pending,index);
 }finally{fs.rmSync(pending,{force:true});}
 return next;
}
if(require.main===module){
 const [dist,out,commit,previous,...extra]=process.argv.slice(2);
 if(!dist||!out||extra.length||[dist,out,commit,previous].some(arg=>arg?.startsWith('--')))
  throw Error('Usage: publish-plugin-channel.cjs <dist> <site/plugin-2> [commit] [previous/latest.json]');
 console.log(JSON.stringify(publish(dist,out,commit,previous)));
}
module.exports={publish};
